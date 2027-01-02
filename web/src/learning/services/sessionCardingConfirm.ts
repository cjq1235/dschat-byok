/**
 * 会话成卡 confirm 组：确认规划纯函数（§7.1/§7.3）——只读校验 +
 * 组装 CardBatchCommitPlan；任何校验失败返回 {ok:false}，零写入。
 * liveTargets 由服务层实时读取注入。
 */

import type {
  CardBatchCommitPlan,
  CardBatchSoftDeleteTarget,
  CardSourceRef,
  CardWebSource,
  FlashCard,
  SourceQuote,
} from '../ports/cardPort.js'
import type { SessionTranscriptItem } from '../ports/sessionCardingComposer.js'
import { buildIdempotencyKey, checkSourceConsistency, hashContent } from './cardIdempotency.js'
import { filterSafeWebSources } from './cardEvidence.js'
import { normalizeTagList } from './sessionCardingRecall.js'
import { DEFAULT_EASE, parseCloze } from './srs.js'
import {
  SESSION_CARDING_BACK_MAX_CHARS,
  SESSION_CARDING_FRONT_MAX_CHARS,
  SESSION_CARDING_WEB_SOURCES_LIMIT,
} from './sessionCardingTranscript.js'
import {
  isManualTouchedCard,
  type SessionCardingActiveCandidate,
  type SessionCardingAnchorSnapshot,
} from './sessionCardingTypes.js'

// —— §7 确认规划 ——

export interface SessionCardingConfirmChoice {
  candidateId: string
  decision: 'create-only' | 'replace-old'
}

export interface SessionCardingConfirmPlanInput {
  sessionId: string
  choices: SessionCardingConfirmChoice[]
  protectedConfirmedTargetIds: string[]
  activeCandidates: SessionCardingActiveCandidate[]
  /** targetOldCardId → 实时库卡（service 层经 port.getCard 填充；缺失为 undefined） */
  liveTargets: Record<string, FlashCard | undefined>
  now: number
  createCardId: () => string
}

export type SessionCardingPlanResult =
  | {
      ok: true
      plan: CardBatchCommitPlan
      /** 与 cardsToPut 同序的新卡 ID */
      cardIds: string[]
      softDeletedIds: string[]
      audit: { droppedUnverifiedQuoteCount: number; droppedSourceMessageIdCount: number }
    }
  | { ok: false; reason: string }

const normalizeQuote = (text: string): string => (text ?? '').trim().replace(/\s+/g, ' ')

interface QuoteResolution {
  ref?: SourceQuote
  unverified: boolean
  verifiedMessageId?: string
}

/** §7.2 C quote 归属核验：quoteMessageId 指定优先，失败则快照内唯一子串命中兜底。 */
function resolveCandidateQuote(candidate: SessionCardingActiveCandidate): QuoteResolution {
  const quote = (candidate.quote ?? '').trim()
  if (!quote) {
    return { unverified: false }
  }
  const needle = normalizeQuote(quote)
  const items = candidate.anchorSnapshot.transcriptItems
  const excerptOfItem = (item: SessionTranscriptItem) => normalizeQuote(item.excerpt)
  const toRef = (item: SessionTranscriptItem): SourceQuote => ({
    messageId: item.messageId,
    role: item.role,
    excerpt: quote.slice(0, 200),
  })
  if (candidate.quoteMessageId) {
    const target = items.find((item) => item.messageId === candidate.quoteMessageId)
    if (target && excerptOfItem(target).includes(needle)) {
      return { ref: toRef(target), unverified: false, verifiedMessageId: target.messageId }
    }
  }
  const hits = items.filter((item) => excerptOfItem(item).includes(needle))
  if (hits.length === 1) {
    return { ref: toRef(hits[0]), unverified: false, verifiedMessageId: hits[0].messageId }
  }
  // 0 条或多条命中均判未验证 quote：不写 sourceRefs，仅计审计。
  return { unverified: true, verifiedMessageId: undefined }
}

/** sourceMessageIds 过滤到候选快照 transcript 内，构造 SourceQuote 并按 messageId 去重。 */
function resolveSourceMessageRefs(candidate: SessionCardingActiveCandidate): { refs: SourceQuote[]; droppedCount: number } {
  const items = candidate.anchorSnapshot.transcriptItems
  const byId = new Map(items.map((item) => [item.messageId, item]))
  const out: SourceQuote[] = []
  const seen = new Set<string>()
  let droppedCount = 0
  for (const messageId of candidate.sourceMessageIds ?? []) {
    const item = byId.get(messageId)
    if (!item || seen.has(item.messageId)) {
      droppedCount += 1
      continue
    }
    seen.add(item.messageId)
    out.push({ messageId: item.messageId, role: item.role, excerpt: item.excerpt.slice(0, 200) })
  }
  return { refs: out, droppedCount }
}

/** 代表锚点 Q→A 对：优先覆盖已验证 quote / sourceMessage 的回合，否则取最后一个完整回合。 */
function resolveRepresentativePair(
  snapshot: SessionCardingAnchorSnapshot,
  preferredMessageIds: readonly string[]
): { questionMessageId: string; replyMessageId: string } | null {
  for (const preferred of preferredMessageIds) {
    const anchor = snapshot.turnAnchors.find(
      (item) => item.questionMessageId === preferred || item.replyMessageId === preferred
    )
    if (anchor) {
      return anchor
    }
  }
  const last = snapshot.turnAnchors[snapshot.turnAnchors.length - 1]
  return last ? { questionMessageId: last.questionMessageId, replyMessageId: last.replyMessageId } : null
}

/** 从 sourceRefs 涉及的 assistant 消息聚合 webSources：只留 HTTP(S)、按 URL 去重、封顶 12。 */
function collectVerifiedWebSources(
  snapshot: SessionCardingAnchorSnapshot,
  sourceRefs: readonly SourceQuote[],
  extra: readonly CardWebSource[] = []
): CardWebSource[] {
  const byUrl = new Map<string, CardWebSource>()
  const add = (sources: readonly CardWebSource[] | undefined) => {
    for (const source of filterSafeWebSources([...(sources ?? [])])) {
      if (!byUrl.has(source.url)) {
        byUrl.set(source.url, { ...source })
      }
    }
  }
  for (const ref of sourceRefs) {
    if (ref.role === 'assistant') {
      add(snapshot.webSourcesByMessageId[ref.messageId])
    }
  }
  add(extra)
  return [...byUrl.values()].slice(0, SESSION_CARDING_WEB_SOURCES_LIMIT)
}

const dedupeSourceRefs = (refs: readonly SourceQuote[]): SourceQuote[] => {
  const seen = new Set<string>()
  const out: SourceQuote[] = []
  for (const ref of refs) {
    if (!ref.messageId || seen.has(ref.messageId)) {
      continue
    }
    seen.add(ref.messageId)
    out.push(ref)
  }
  return out
}

/** 构造单卡 FlashCard 所需的 source（§7.2 A/B + §7.3 幂等指纹）。 */
function buildCandidateSource(input: {
  candidate: SessionCardingActiveCandidate
  sessionId: string
  liveTarget: FlashCard | undefined
  now: number
}): { source?: CardSourceRef; droppedUnverifiedQuote: boolean; droppedSourceMessageIdCount: number } {
  const { candidate, sessionId, liveTarget, now } = input
  const quoteResolution = resolveCandidateQuote(candidate)
  const sourceMessageResolution = resolveSourceMessageRefs(candidate)
  const snapshot = candidate.anchorSnapshot

  // 快照内消息 excerpt 映射（代表锚点 sourceRefs 用真实角色与摘录）。
  const itemById = new Map(snapshot.transcriptItems.map((item) => [item.messageId, item]))
  const refFor = (messageId: string, role: 'user' | 'assistant'): SourceQuote | null => {
    const item = itemById.get(messageId)
    if (!item) {
      return null
    }
    return { messageId, role: item.role ?? role, excerpt: item.excerpt.slice(0, 200) }
  }

  const preferredIds = [
    quoteResolution.verifiedMessageId,
    ...(candidate.sourceMessageIds ?? []).filter((id) => itemById.has(id)),
  ].filter((id): id is string => Boolean(id))

  let baseRefs: SourceQuote[]
  let questionMessageId: string
  let replyMessageId: string
  let branchPath: string[]
  let capturedAt: number
  let inherited: CardSourceRef | undefined

  if (candidate.source === 'derived-from-old' && liveTarget?.source) {
    // §7.2 B：主 source 默认继承目标旧卡来源标识字段。
    inherited = liveTarget.source
    questionMessageId = inherited.questionMessageId ?? ''
    replyMessageId = inherited.replyMessageId ?? ''
    branchPath = inherited.branchPath ?? []
    capturedAt = inherited.capturedAt ?? now
    baseRefs = [...(inherited.sourceRefs ?? [])]
  } else {
    // §7.2 A / derived 目标缺失兜底：用候选自身 anchorSnapshot 的代表锚点。
    const pair = resolveRepresentativePair(snapshot, preferredIds)
    if (!pair) {
      return {
        droppedUnverifiedQuote: quoteResolution.unverified,
        droppedSourceMessageIdCount: sourceMessageResolution.droppedCount,
      }
    }
    questionMessageId = pair.questionMessageId
    replyMessageId = pair.replyMessageId
    branchPath = snapshot.branchPath
    capturedAt = snapshot.capturedAt
    const qRef = refFor(pair.questionMessageId, 'user')
    const rRef = refFor(pair.replyMessageId, 'assistant')
    baseRefs = [qRef, rRef].filter((ref): ref is SourceQuote => ref != null)
  }

  // 追加已验证 quote 与 sourceMessageIds（派生卡也追加 S1 新引用）。
  const appended: SourceQuote[] = []
  if (quoteResolution.ref) {
    appended.push(quoteResolution.ref)
  }
  appended.push(...sourceMessageResolution.refs)
  const sourceRefs = dedupeSourceRefs([...baseRefs, ...appended])

  const source: CardSourceRef = {
    kind: 'chat',
    sessionId: inherited?.sessionId ?? sessionId,
    questionMessageId,
    replyMessageId,
    branchPath,
    sourceHash: '',
    sourceRefs,
    webSources: [],
    capturedAt,
  }
  const consistency = checkSourceConsistency(source)
  if (!consistency.ok) {
    return {
      droppedUnverifiedQuote: quoteResolution.unverified,
      droppedSourceMessageIdCount: sourceMessageResolution.droppedCount,
    }
  }

  return {
    source,
    droppedUnverifiedQuote: quoteResolution.unverified,
    droppedSourceMessageIdCount: sourceMessageResolution.droppedCount,
  }
}

/**
 * 确认规划纯函数（§7.1/§7.3）：只读校验 + 组装 CardBatchCommitPlan；
 * 任何校验失败返回 {ok:false}，零写入。liveTargets 由服务层实时读取注入。
 */
export function planSessionCardingConfirm(input: SessionCardingConfirmPlanInput): SessionCardingPlanResult {
  const fail = (reason: string): SessionCardingPlanResult => ({ ok: false, reason })
  const candidateById = new Map(input.activeCandidates.map((candidate) => [candidate.candidateId, candidate]))

  // choices 必须与 selected=true 候选一一对应。
  const selected = input.activeCandidates.filter((candidate) => candidate.selected)
  const choiceById = new Map<string, 'create-only' | 'replace-old'>()
  for (const choice of input.choices) {
    if (choiceById.has(choice.candidateId)) {
      return fail('duplicate_choice')
    }
    choiceById.set(choice.candidateId, choice.decision)
  }
  for (const candidate of selected) {
    if (!choiceById.has(candidate.candidateId)) {
      return fail(`missing_choice:${candidate.candidateId}`)
    }
  }
  for (const id of choiceById.keys()) {
    const candidate = candidateById.get(id)
    if (!candidate || !candidate.selected) {
      return fail(`invalid_choice:${id}`)
    }
  }
  for (const [id, decision] of choiceById) {
    const candidate = candidateById.get(id)
    if (!candidate) {
      return fail(`invalid_choice:${id}`)
    }
    if (candidate.source === 'new' && decision !== 'create-only') {
      return fail(`new_card_replace:${id}`)
    }
  }

  // replace-old 分组规则（§7.1 规则 3/5）：同 target 全部活动 derived 都须以 replace-old 提交。
  const replaceTargets = new Set<string>()
  for (const [id, decision] of choiceById) {
    if (decision === 'replace-old') {
      const target = candidateById.get(id)?.targetOldCardId
      if (!target) {
        return fail(`replace_without_target:${id}`)
      }
      replaceTargets.add(target)
    }
  }
  const softDeleteTargets: CardBatchSoftDeleteTarget[] = []
  const softDeleteIds = new Set<string>()
  const protectedConfirmed = new Set(input.protectedConfirmedTargetIds)
  for (const targetId of replaceTargets) {
    const group = input.activeCandidates.filter((candidate) => candidate.targetOldCardId === targetId)
    if (group.length === 0) {
      return fail(`replace_group_empty:${targetId}`)
    }
    for (const member of group) {
      if (!member.selected || choiceById.get(member.candidateId) !== 'replace-old') {
        return fail(`replace_group_incomplete:${targetId}`)
      }
    }
    const live = input.liveTargets[targetId]
    if (!live) {
      return fail(`replace_target_missing:${targetId}`)
    }
    if (
      live.sourceKind !== 'chat' ||
      live.status === 'candidate' ||
      live.deletedAt != null ||
      live.groupId != null
    ) {
      return fail(`replace_target_invalid:${targetId}`)
    }
    if (isManualTouchedCard(live) && !protectedConfirmed.has(targetId)) {
      return fail(`protected_target_unconfirmed:${targetId}`)
    }
    if (softDeleteIds.has(targetId)) {
      return fail(`duplicate_replace_target:${targetId}`)
    }
    softDeleteIds.add(targetId)
    softDeleteTargets.push({ id: targetId, expectedUpdatedAt: live.updatedAt })
  }

  // 逐候选组装新卡。
  const cardsToPut: FlashCard[] = []
  const cardIds: string[] = []
  const batchKeys = new Set<string>()
  let droppedUnverifiedQuoteCount = 0
  let droppedSourceMessageIdCount = 0

  for (const candidate of selected) {
    const decision = choiceById.get(candidate.candidateId)
    if (!decision) {
      return fail(`missing_choice:${candidate.candidateId}`)
    }
    const finalFront = candidate.draftFront.trim()
    const backText = candidate.draftBack.trim()
    if (!finalFront || !backText) {
      return fail(`empty_content:${candidate.candidateId}`)
    }
    if (finalFront.length > SESSION_CARDING_FRONT_MAX_CHARS || backText.length > SESSION_CARDING_BACK_MAX_CHARS) {
      return fail(`content_too_long:${candidate.candidateId}`)
    }
    const kind = candidate.suggestedKind
    let cloze: FlashCard['cloze'] = { slots: [] }
    if (kind === 'cloze') {
      const parsed = parseCloze(finalFront, candidate.tags)
      if (!parsed || parsed.slots.length === 0) {
        return fail(`cloze_invalid:${candidate.candidateId}`)
      }
      cloze = { slots: parsed.slots }
    }

    const isReplace = decision === 'replace-old'
    const effectiveTargetOldCardId = isReplace ? (candidate.targetOldCardId ?? '') : ''
    const liveTarget = candidate.targetOldCardId ? input.liveTargets[candidate.targetOldCardId] : undefined

    const built = buildCandidateSource({
      candidate,
      sessionId: input.sessionId,
      liveTarget: candidate.source === 'derived-from-old' ? liveTarget : undefined,
      now: input.now,
    })
    if (!built.source) {
      return fail(`source_invalid:${candidate.candidateId}`)
    }
    if (built.droppedUnverifiedQuote) {
      droppedUnverifiedQuoteCount += 1
    }
    droppedSourceMessageIdCount += built.droppedSourceMessageIdCount

    // 幂等指纹（§7.3）：originToken 稳定参与，内容成分变化则键变化。
    const discriminator = hashContent([
      candidate.originToken,
      candidate.point,
      finalFront,
      effectiveTargetOldCardId,
    ])
    const draftSource: CardSourceRef = { ...built.source }
    draftSource.sourceHash = hashContent([
      draftSource.sessionId ?? '',
      draftSource.questionMessageId ?? '',
      draftSource.replyMessageId ?? '',
      candidate.anchorSnapshot.transcriptDigest,
      kind,
      finalFront,
      backText,
      discriminator,
    ])
    draftSource.webSources = collectVerifiedWebSources(
      candidate.anchorSnapshot,
      draftSource.sourceRefs,
      candidate.source === 'derived-from-old' && liveTarget?.source?.webSources
        ? liveTarget.source.webSources
        : []
    )
    const consistency = checkSourceConsistency(draftSource)
    if (!consistency.ok) {
      return fail(`source_consistency:${candidate.candidateId}:${consistency.reason}`)
    }
    const idempotencyKey = buildIdempotencyKey(draftSource)
    if (batchKeys.has(idempotencyKey)) {
      return fail(`duplicate_idempotency_key:${candidate.candidateId}`)
    }
    batchKeys.add(idempotencyKey)

    const id = input.createCardId()
    cardIds.push(id)
    const card: FlashCard = {
      id,
      source: draftSource,
      groupId: null,
      seq: 1,
      kind,
      front: finalFront,
      backText,
      backBlocks: [{ type: 'text', text: backText }],
      cloze,
      tags: normalizeTagList(candidate.tags),
      snapshot: { front: finalFront, backText },
      status: 'new',
      interval: 0,
      ease: DEFAULT_EASE,
      due: input.now,
      reps: 0,
      lapses: 0,
      lastRating: null,
      history: [],
      idempotencyKey,
      createdAt: input.now,
      updatedAt: input.now,
      deletedAt: null,
      orphan: false,
      sourceKind: 'chat',
      sessionId: draftSource.sessionId,
      replyMessageId: draftSource.replyMessageId,
      images: [],
      ...(isReplace && candidate.targetOldCardId ? { replacesCardId: candidate.targetOldCardId } : {}),
      ...(candidate.source === 'derived-from-old' ? { derivedInSessionId: input.sessionId } : {}),
    }
    cardsToPut.push(card)
  }

  return {
    ok: true,
    plan: {
      cardsToPut,
      softDeleteTargets,
      expectedIdempotencyKeys: cardsToPut.map((card) => card.idempotencyKey),
      committedAt: input.now,
    },
    cardIds,
    softDeletedIds: softDeleteTargets.map((target) => target.id),
    audit: { droppedUnverifiedQuoteCount, droppedSourceMessageIdCount },
  }
}
