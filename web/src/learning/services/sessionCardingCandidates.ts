/**
 * 会话成卡 candidates 组：AI 输出跨轮应用（all-or-nothing）、受保护提议
 * 接受/拒绝、候选手动操作（编辑/合并/拆分/移除/derived）。
 * 纯函数；共享类型与深拷贝助手来自 sessionCardingTypes。
 */

import type { CardKind, FlashCard } from '../ports/cardPort.js'
import type {
  SessionCardingKind,
  SessionCardingOutput,
  SessionCardingOutputRewrite,
  SessionCardingSource,
} from '../ports/sessionCardingComposer.js'
import { isSessionCardingClozeValid } from './sessionCardingParse.js'
import { normalizeTagList } from './sessionCardingRecall.js'
import {
  SESSION_CARDING_CANDIDATE_LIMIT,
  SESSION_CARDING_FRONT_MAX_CHARS,
  SESSION_CARDING_POINT_MAX_CHARS,
  SESSION_CARDING_SOURCE_MESSAGE_IDS_LIMIT,
} from './sessionCardingTranscript.js'
import {
  cloneCandidate,
  cloneProposals,
  isManualTouchedCard,
  type ProtectedCardingProposal,
  type SessionCardingActiveCandidate,
  type SessionCardingAnchorSnapshot,
  type SessionCardingIdFactories,
  type SessionCardingRevisionCounts,
} from './sessionCardingTypes.js'

// —— §5.2 applySessionCardingOutput（all-or-nothing） ——

export interface ApplySessionCardingInput {
  activeCandidates: SessionCardingActiveCandidate[]
  protectedProposals: ProtectedCardingProposal[]
  output: SessionCardingOutput
  /** 本轮 transcript 锚点快照（AI rewrite / 新产出候选采用） */
  anchorSnapshot: SessionCardingAnchorSnapshot
  baseRevisionId: string | null
  now: number
  factories: SessionCardingIdFactories
}

export type ApplySessionCardingResult =
  | {
      ok: true
      nextActiveCandidates: SessionCardingActiveCandidate[]
      nextProtectedProposals: ProtectedCardingProposal[]
      revisionSummary: SessionCardingRevisionCounts
      summary: string
    }
  | { ok: false; reason: 'invalid_output'; detail: string }

const invalid = (detail: string): ApplySessionCardingResult => ({ ok: false, reason: 'invalid_output', detail })

interface RewrittenContent {
  point: string
  suggestedKind: SessionCardingKind
  draftFront: string
  draftBack: string
  quote: string
  quoteMessageId?: string
  sourceMessageIds?: string[]
  tags: string[]
}

const contentOf = (item: SessionCardingOutputRewrite): RewrittenContent => ({
  point: item.point,
  suggestedKind: item.suggestedKind,
  draftFront: item.draftFront,
  draftBack: item.draftBack,
  quote: item.quote,
  ...(item.quoteMessageId ? { quoteMessageId: item.quoteMessageId } : {}),
  ...(item.sourceMessageIds ? { sourceMessageIds: [...item.sourceMessageIds] } : {}),
  tags: [...item.tags],
})

/** rewrite 应用：保留 candidateId/originToken/selected/manualTouched/source/target，更新内容与锚点。 */
const applyRewrite = (
  base: SessionCardingActiveCandidate,
  content: RewrittenContent,
  anchorSnapshot: SessionCardingAnchorSnapshot
): SessionCardingActiveCandidate => ({
  ...base,
  point: content.point,
  suggestedKind: content.suggestedKind,
  draftFront: content.draftFront,
  draftBack: content.draftBack,
  quote: content.quote,
  quoteMessageId: content.quoteMessageId,
  sourceMessageIds: content.sourceMessageIds,
  tags: content.tags,
  anchorSnapshot,
})

const sameSourceTarget = (a: SessionCardingActiveCandidate, b: { source: SessionCardingSource; targetOldCardId?: string }): boolean =>
  a.source === b.source && (a.targetOldCardId ?? '') === (b.targetOldCardId ?? '')

/**
 * 跨轮应用（§5.2）：第 1 步做解析器不做的跨轮完备性 / 未知 ID / source 一致性校验；
 * 任何失败整批拒绝，调用方 state 完全不变。
 */
export function applySessionCardingOutput(input: ApplySessionCardingInput): ApplySessionCardingResult {
  const oldById = new Map(input.activeCandidates.map((candidate) => [candidate.candidateId, candidate]))
  const { candidates: outputCandidates, removals } = input.output

  // —— 第 1 步：跨轮完备性与一致性 ——
  const covered = new Set<string>()
  const outputById = new Map<string, (typeof outputCandidates)[number]>()
  for (const item of outputCandidates) {
    if (item.candidateId !== undefined) {
      const existing = oldById.get(item.candidateId)
      if (!existing) {
        return invalid(`unknown_candidate_id:${item.candidateId}`)
      }
      if (item.status === 'rewrite' && !sameSourceTarget(existing, item)) {
        return invalid(`source_drift:${item.candidateId}`)
      }
      if (covered.has(item.candidateId)) {
        return invalid(`duplicate_candidate_id:${item.candidateId}`)
      }
      covered.add(item.candidateId)
      outputById.set(item.candidateId, item)
    }
  }
  const removalIds = new Set<string>()
  for (const removal of removals) {
    if (!oldById.has(removal.candidateId)) {
      return invalid(`unknown_removal_id:${removal.candidateId}`)
    }
    if (outputById.has(removal.candidateId) || removalIds.has(removal.candidateId)) {
      return invalid(`removal_conflict:${removal.candidateId}`)
    }
    removalIds.add(removal.candidateId)
    covered.add(removal.candidateId)
  }
  if (removals.length > input.activeCandidates.length) {
    return invalid('removals_exceed_active')
  }
  for (const candidate of input.activeCandidates) {
    if (!covered.has(candidate.candidateId)) {
      return invalid(`missing_candidate_id:${candidate.candidateId}`)
    }
  }

  // —— 第 2 步：按上轮顺序逐项计算 next 活动集 ——
  const nextActive: SessionCardingActiveCandidate[] = []
  const nextProposals: ProtectedCardingProposal[] = []
  const counts: SessionCardingRevisionCounts = {
    added: 0,
    kept: 0,
    rewritten: 0,
    removed: 0,
    protectedBlocked: 0,
    protectedPendingUserConfirm: 0,
  }
  const reproposedTargets = new Set<string>()

  for (const candidate of input.activeCandidates) {
    const item = outputById.get(candidate.candidateId)
    const removed = removalIds.has(candidate.candidateId)
    const protectedItem = candidate.manualTouched === true

    if (!protectedItem) {
      if (removed) {
        counts.removed += 1
        continue
      }
      if (item && item.status === 'keep') {
        nextActive.push(candidate)
        counts.kept += 1
        continue
      }
      if (item && item.status === 'rewrite') {
        const rewritten = applyRewrite(candidate, contentOf(item as SessionCardingOutputRewrite), input.anchorSnapshot)
        // cloze 完整校验：抽槽位失败整批拒绝。
        if (!isSessionCardingClozeValid(rewritten.suggestedKind, rewritten.draftFront, rewritten.tags)) {
          return invalid(`cloze_invalid:${candidate.candidateId}`)
        }
        nextActive.push(rewritten)
        counts.rewritten += 1
        continue
      }
      // 完备性已保证 item 必存在；防御性兜底按 keep 处理。
      nextActive.push(candidate)
      counts.kept += 1
      continue
    }

    // protected（manualTouched）：keep 原样；rewrite/remove 需 explicitTarget===true 才进待确认区。
    if (item && item.status === 'keep' && !removed) {
      nextActive.push(candidate)
      counts.kept += 1
      continue
    }
    const explicitTarget = item?.explicitTarget === true || (!item && false)
    const removalExplicit = (() => {
      const removal = removals.find((r) => r.candidateId === candidate.candidateId)
      return removal?.explicitTarget === true
    })()
    const approved = item?.status === 'rewrite' ? explicitTarget : removalExplicit
    if (!approved) {
      nextActive.push(candidate)
      counts.protectedBlocked += 1
      continue
    }
    nextActive.push(candidate)
    reproposedTargets.add(candidate.candidateId)
    counts.protectedPendingUserConfirm += 1
    if (item && item.status === 'rewrite') {
      const proposed = applyRewrite(candidate, contentOf(item as SessionCardingOutputRewrite), input.anchorSnapshot)
      if (!isSessionCardingClozeValid(proposed.suggestedKind, proposed.draftFront, proposed.tags)) {
        return invalid(`cloze_invalid:${candidate.candidateId}`)
      }
      nextProposals.push({
        proposalId: input.factories.createProposalId(),
        kind: 'rewrite',
        targetCandidateId: candidate.candidateId,
        proposedCandidate: { ...proposed, selected: candidate.selected, manualTouched: true },
        baseRevisionId: input.baseRevisionId,
        at: input.now,
      })
    } else {
      nextProposals.push({
        proposalId: input.factories.createProposalId(),
        kind: 'remove',
        targetCandidateId: candidate.candidateId,
        baseRevisionId: input.baseRevisionId,
        at: input.now,
      })
    }
  }

  // —— 第 3 步：追加全新候选（rewrite 且无 candidateId）——
  for (const item of outputCandidates) {
    if (item.candidateId !== undefined || item.status !== 'rewrite') {
      continue
    }
    const content = contentOf(item as SessionCardingOutputRewrite)
    const candidate: SessionCardingActiveCandidate = {
      candidateId: input.factories.createCandidateId(),
      originToken: input.factories.createOriginToken(),
      source: item.source,
      ...(item.targetOldCardId ? { targetOldCardId: item.targetOldCardId } : {}),
      point: content.point,
      suggestedKind: content.suggestedKind,
      draftFront: content.draftFront,
      draftBack: content.draftBack,
      quote: content.quote,
      ...(content.quoteMessageId ? { quoteMessageId: content.quoteMessageId } : {}),
      ...(content.sourceMessageIds ? { sourceMessageIds: content.sourceMessageIds } : {}),
      tags: content.tags,
      selected: item.source === 'new',
      manualTouched: false,
      anchorSnapshot: input.anchorSnapshot,
    }
    if (!isSessionCardingClozeValid(candidate.suggestedKind, candidate.draftFront, candidate.tags)) {
      return invalid('cloze_invalid:new_candidate')
    }
    nextActive.push(candidate)
    counts.added += 1
  }

  // —— 第 4 步：最终硬上限 ——
  if (nextActive.length > SESSION_CARDING_CANDIDATE_LIMIT) {
    return invalid('candidate_limit_exceeded')
  }

  // —— protectedProposals 清理：目标已不在活动集的失效提议移除；同目标新提议覆盖旧提议 ——
  const activeIds = new Set(nextActive.map((candidate) => candidate.candidateId))
  const carried = input.protectedProposals.filter(
    (proposal) => activeIds.has(proposal.targetCandidateId) && !reproposedTargets.has(proposal.targetCandidateId)
  )
  const nextProtectedProposals = [...cloneProposals(carried), ...nextProposals]

  return {
    ok: true,
    nextActiveCandidates: nextActive,
    nextProtectedProposals,
    revisionSummary: counts,
    summary: input.output.summary,
  }
}

// —— 受保护提议接受 / 拒绝（纯函数） ——

export interface ProtectedProposalResult {
  activeCandidates: SessionCardingActiveCandidate[]
  protectedProposals: ProtectedCardingProposal[]
  applied: boolean
}

/** 接受 rewrite 提议：同 ID 候选被 proposedCandidate 替换，selected 与 manualTouched 保持。 */
export function acceptProtectedProposal(
  state: { activeCandidates: SessionCardingActiveCandidate[]; protectedProposals: ProtectedCardingProposal[] },
  proposalId: string
): ProtectedProposalResult {
  const proposal = state.protectedProposals.find((item) => item.proposalId === proposalId)
  if (!proposal) {
    return { activeCandidates: state.activeCandidates, protectedProposals: state.protectedProposals, applied: false }
  }
  const proposals = state.protectedProposals.filter((item) => item.proposalId !== proposalId)
  if (proposal.kind === 'remove') {
    return {
      activeCandidates: state.activeCandidates.filter((c) => c.candidateId !== proposal.targetCandidateId),
      protectedProposals: proposals,
      applied: true,
    }
  }
  const proposed = proposal.proposedCandidate
  if (!proposed) {
    return { activeCandidates: state.activeCandidates, protectedProposals: proposals, applied: false }
  }
  const activeCandidates = state.activeCandidates.map((candidate) => {
    if (candidate.candidateId !== proposal.targetCandidateId) {
      return candidate
    }
    return { ...cloneCandidate(proposed), selected: candidate.selected, manualTouched: true }
  })
  return { activeCandidates, protectedProposals: proposals, applied: true }
}

/** 拒绝提议：只移除提议本身，活动候选不动。 */
export function rejectProtectedProposal(
  state: { activeCandidates: SessionCardingActiveCandidate[]; protectedProposals: ProtectedCardingProposal[] },
  proposalId: string
): ProtectedProposalResult {
  const proposal = state.protectedProposals.find((item) => item.proposalId === proposalId)
  if (!proposal) {
    return { activeCandidates: state.activeCandidates, protectedProposals: state.protectedProposals, applied: false }
  }
  return {
    activeCandidates: state.activeCandidates,
    protectedProposals: state.protectedProposals.filter((item) => item.proposalId !== proposalId),
    applied: true,
  }
}

// —— §5.3 候选手动操作 ——

export interface CandidateContentPatch {
  point?: string
  suggestedKind?: SessionCardingKind
  draftFront?: string
  draftBack?: string
  quote?: string
  tags?: string[]
}

/** 手动编辑候选内容：置 manualTouched=true，candidateId/originToken/selected/anchor 不变。 */
export function patchSessionCandidate(
  candidate: SessionCardingActiveCandidate,
  patch: CandidateContentPatch
): SessionCardingActiveCandidate {
  return {
    ...candidate,
    point: patch.point ?? candidate.point,
    suggestedKind: patch.suggestedKind ?? candidate.suggestedKind,
    draftFront: patch.draftFront ?? candidate.draftFront,
    draftBack: patch.draftBack ?? candidate.draftBack,
    quote: patch.quote ?? candidate.quote,
    tags: patch.tags ? normalizeTagList(patch.tags) : candidate.tags,
    manualTouched: true,
  }
}

/** cloze 候选编辑后完整校验（抽槽位）。 */
export function sessionCandidateClozeOk(candidate: SessionCardingActiveCandidate): boolean {
  return isSessionCardingClozeValid(candidate.suggestedKind, candidate.draftFront, candidate.tags)
}

export type MergeSessionCandidatesResult =
  | { ok: true; candidates: SessionCardingActiveCandidate[] }
  | { ok: false; reason: 'not_found' | 'merge_target_mismatch' | 'cloze_invalid' }

/**
 * 手动合并（§5.3）：仅允许 targetOldCardId 相同的 derived 互并，或纯 source='new' 互并；
 * 禁止不同 target 的 derived 合并。合并产物分配新 candidateId/originToken，manualTouched=true。
 */
export function mergeSessionCandidates(
  list: readonly SessionCardingActiveCandidate[],
  ids: readonly string[],
  factories: Pick<SessionCardingIdFactories, 'createCandidateId' | 'createOriginToken'>
): MergeSessionCandidatesResult {
  const idSet = new Set(ids)
  const items = list.filter((candidate) => idSet.has(candidate.candidateId))
  if (items.length !== idSet.size || items.length < 2) {
    return { ok: false, reason: 'not_found' }
  }
  const first = items[0]
  const allNew = items.every((item) => item.source === 'new')
  const sameDerivedTarget =
    !allNew &&
    items.every(
      (item) => item.source === 'derived-from-old' && (item.targetOldCardId ?? '') === (first.targetOldCardId ?? '')
    ) && Boolean(first.targetOldCardId)
  if (!allNew && !sameDerivedTarget) {
    return { ok: false, reason: 'merge_target_mismatch' }
  }
  const source: SessionCardingSource = allNew ? 'new' : 'derived-from-old'
  const kinds = new Set(items.map((item) => item.suggestedKind))
  const suggestedKind: SessionCardingKind = kinds.size === 1 ? items[0].suggestedKind : 'qa'
  const draftFront = items.map((item) => item.draftFront.trim()).filter(Boolean).join('\n')
  const draftBack = items.map((item) => item.draftBack.trim()).filter(Boolean).join('\n\n')
  const point = [...new Set(items.map((item) => item.point.trim()).filter(Boolean))].join('；').slice(0, SESSION_CARDING_POINT_MAX_CHARS)
  const tags = normalizeTagList(items.flatMap((item) => item.tags))
  const quote = items.map((item) => item.quote.trim()).find(Boolean) ?? ''
  const sourceMessageIds = [...new Set(items.flatMap((item) => item.sourceMessageIds ?? []))].slice(
    0,
    SESSION_CARDING_SOURCE_MESSAGE_IDS_LIMIT
  )
  const merged: SessionCardingActiveCandidate = {
    candidateId: factories.createCandidateId(),
    originToken: factories.createOriginToken(),
    source,
    ...(source === 'derived-from-old' ? { targetOldCardId: first.targetOldCardId } : {}),
    point,
    suggestedKind,
    draftFront,
    draftBack,
    quote,
    tags,
    selected: items.every((item) => item.selected),
    manualTouched: true,
    anchorSnapshot: first.anchorSnapshot,
    ...(sourceMessageIds.length ? { sourceMessageIds } : {}),
  }
  if (!sessionCandidateClozeOk(merged)) {
    return { ok: false, reason: 'cloze_invalid' }
  }
  const drop = new Set(ids)
  const candidates: SessionCardingActiveCandidate[] = []
  let inserted = false
  for (const candidate of list) {
    if (candidate.candidateId === first.candidateId) {
      candidates.push(merged)
      inserted = true
      continue
    }
    if (drop.has(candidate.candidateId)) {
      continue
    }
    candidates.push(candidate)
  }
  if (!inserted) {
    return { ok: false, reason: 'not_found' }
  }
  return { ok: true, candidates }
}

/**
 * 手动拆分：原位替换为 N 个新候选（新 candidateId/originToken，manualTouched=true），
 * 继承 source/targetOldCardId/kind/back/quote/anchor；derived 子项保留同一 target。
 */
export function splitSessionCandidate(
  list: readonly SessionCardingActiveCandidate[],
  candidateId: string,
  fronts: readonly string[],
  factories: Pick<SessionCardingIdFactories, 'createCandidateId' | 'createOriginToken'>
): { ok: true; candidates: SessionCardingActiveCandidate[] } | { ok: false; reason: 'not_found' | 'empty_parts' } {
  const target = list.find((candidate) => candidate.candidateId === candidateId)
  if (!target) {
    return { ok: false, reason: 'not_found' }
  }
  const parts = fronts.map((front) => front.trim()).filter(Boolean)
  if (parts.length < 2) {
    return { ok: false, reason: 'empty_parts' }
  }
  const children = parts.map((front) => {
    const pointSource = front.split(/[。？?\n]/).find((segment) => segment.trim()) ?? front
    return {
      candidateId: factories.createCandidateId(),
      originToken: factories.createOriginToken(),
      source: target.source,
      ...(target.targetOldCardId ? { targetOldCardId: target.targetOldCardId } : {}),
      point: pointSource.trim().slice(0, SESSION_CARDING_POINT_MAX_CHARS),
      suggestedKind: target.suggestedKind,
      draftFront: front.slice(0, SESSION_CARDING_FRONT_MAX_CHARS),
      draftBack: target.draftBack,
      quote: target.quote,
      ...(target.quoteMessageId ? { quoteMessageId: target.quoteMessageId } : {}),
      ...(target.sourceMessageIds ? { sourceMessageIds: [...target.sourceMessageIds] } : {}),
      tags: [...target.tags],
      selected: target.selected,
      manualTouched: true,
      anchorSnapshot: target.anchorSnapshot,
    } satisfies SessionCardingActiveCandidate
  })
  const candidates: SessionCardingActiveCandidate[] = []
  for (const candidate of list) {
    if (candidate.candidateId === candidateId) {
      candidates.push(...children)
    } else {
      candidates.push(candidate)
    }
  }
  return { ok: true, candidates }
}

/** AI 拆分产出的单卡草稿（与 InteractiveCandidate 同形，kind 在此收窄到会话口径）。 */
export interface SessionCandidateDraftItem {
  point: string
  suggestedKind: CardKind
  draftFront: string
  draftBack: string
  quote: string
}

/**
 * AI 拆分：原位替换为 N 个新候选（新 candidateId/originToken，manualTouched=true）。
 * 与手动拆分同构，但每条子项可携带 AI 给出的独立 front/back/kind/point/quote；
 * kind 收窄到 qa/cloze（diagram 回落 qa），空字段回退继承原卡。
 */
export function splitSessionCandidateByDrafts(
  list: readonly SessionCardingActiveCandidate[],
  candidateId: string,
  drafts: readonly SessionCandidateDraftItem[],
  factories: Pick<SessionCardingIdFactories, 'createCandidateId' | 'createOriginToken'>
): { ok: true; candidates: SessionCardingActiveCandidate[] } | { ok: false; reason: 'not_found' | 'empty_parts' } {
  const target = list.find((candidate) => candidate.candidateId === candidateId)
  if (!target) {
    return { ok: false, reason: 'not_found' }
  }
  const items = drafts
    .map((draft) => ({ ...draft, draftFront: draft.draftFront.trim(), draftBack: draft.draftBack.trim() }))
    .filter((draft) => draft.draftFront)
  if (items.length === 0) {
    return { ok: false, reason: 'empty_parts' }
  }
  const children = items.map((draft) => {
    const front = draft.draftFront.slice(0, SESSION_CARDING_FRONT_MAX_CHARS)
    const pointSource = (draft.point || front.split(/[。？?\n]/).find((s) => s.trim()) || front).trim()
    return {
      candidateId: factories.createCandidateId(),
      originToken: factories.createOriginToken(),
      source: target.source,
      ...(target.targetOldCardId ? { targetOldCardId: target.targetOldCardId } : {}),
      point: pointSource.slice(0, SESSION_CARDING_POINT_MAX_CHARS),
      suggestedKind: (draft.suggestedKind === 'cloze' ? 'cloze' : 'qa') as SessionCardingKind,
      draftFront: front,
      draftBack: draft.draftBack || target.draftBack,
      quote: draft.quote.trim() || target.quote,
      ...(target.quoteMessageId ? { quoteMessageId: target.quoteMessageId } : {}),
      ...(target.sourceMessageIds ? { sourceMessageIds: [...target.sourceMessageIds] } : {}),
      tags: [...target.tags],
      selected: target.selected,
      manualTouched: true,
      anchorSnapshot: target.anchorSnapshot,
    } satisfies SessionCardingActiveCandidate
  })
  const candidates: SessionCardingActiveCandidate[] = []
  for (const candidate of list) {
    if (candidate.candidateId === candidateId) {
      candidates.push(...children)
    } else {
      candidates.push(candidate)
    }
  }
  return { ok: true, candidates }
}

/** 手动移除草稿（仅活动集；不涉及库卡软删）。 */
export function removeSessionCandidate(
  list: readonly SessionCardingActiveCandidate[],
  candidateId: string
): SessionCardingActiveCandidate[] {
  return list.filter((candidate) => candidate.candidateId !== candidateId)
}

/** 「改这张」：把旧卡拷成 derived-from-old 候选，默认不勾选。 */
export function createDerivedCandidate(
  card: FlashCard,
  anchorSnapshot: SessionCardingAnchorSnapshot,
  factories: Pick<SessionCardingIdFactories, 'createCandidateId' | 'createOriginToken'>
): SessionCardingActiveCandidate {
  const kind: SessionCardingKind = card.kind === 'cloze' ? 'cloze' : 'qa'
  return {
    candidateId: factories.createCandidateId(),
    originToken: factories.createOriginToken(),
    source: 'derived-from-old',
    targetOldCardId: card.id,
    point: (card.front ?? '').slice(0, SESSION_CARDING_POINT_MAX_CHARS),
    suggestedKind: kind,
    draftFront: card.front ?? '',
    draftBack: card.backText ?? '',
    quote: '',
    tags: normalizeTagList(card.tags),
    selected: false,
    manualTouched: false,
    anchorSnapshot,
    protectedOldTarget: isManualTouchedCard(card),
  }
}
