/**
 * 卡片领域编排服务：把规则层纯函数 + CardPort 端口组合成可被 UI / 聊天生命周期调用的操作。
 * 普通聊天卡与学习域卡共用同一 CardPort；本模块不直连 idb / DOM / 网络，端口经工厂注入。
 *
 * 成卡口径（对照方案 §6 / §7 / §10）：
 *  - 门槛、策略、幂等、背景拼装、组归组均复用纯函数规则；
 *  - 快照在成卡瞬间冻结，后续消息编辑 / 重生成 / 续写不回写；
 *  - 自动 / 候选仅对启用后新完成回合生效；历史不自动追溯（D7）。
 */

import { createId } from '../../utils/id.js'
import type {
  BlockSnapshot,
  CardGroup,
  CardKind,
  CardSourceRef,
  CardStatus,
  CardWebSource,
  FlashCard,
  GroupMode,
  Rating,
  SourceQuote,
  Strategy,
} from '../ports/cardPort.js'

import {
  classify,
  parseCloze,
  shouldAppend,
  DEFAULT_EASE,
  type ClassifyResult,
} from './srs.js'
import { eligibleForCard, type EligibilityMode, type EligibilityResult } from './cardEligibility.js'
import {
  buildIdempotencyKey,
  checkSourceConsistency,
  fnv1a32,
  hashContent,
  normalizeFingerprintText,
} from './cardIdempotency.js'
import { localBackgroundFill } from './backgroundFill.js'
import {
  evaluateRound,
  applyRoundResult,
  scheduleSingle,
  activeCards,
  isOversized,
  sealGroup,
} from './groupMachine.js'
import {
  MODE_B_AUTO_DEFAULT,
  MAX_GROUP_SIZE,
  resolvePolicy,
  type Capability,
  type GlobalPolicy,
} from './cardPolicy.js'
import type { AiCardFailureReason, CardAiComposer } from './cardAiComposer.js'
import { collectWebSources } from './cardEvidence.js'
import { readGlobalPolicy, readGroupMode, readOverride } from './policySettings.js'
import type { KvPort } from '../../services/storage/ports.js'
import type { CardPort } from '../ports/cardPort.js'

/** 聊天回合快照（纯数据，由聊天层映射，避免学习域反向依赖会话类型）。 */
export interface RoundBlock {
  type?: string
  t?: string
  text?: string
  md?: string
  thinking?: string
  citations?: unknown[]
  isTemplate?: boolean
  kind?: string
  title?: string
  alt?: string
  src?: string
  svg?: string
}

/** 问题侧图片附件三元组快照（F3）；fileId 指向会话附件原件。 */
export interface RoundImageFile {
  fileId: string
  name: string
  mime: string
}

export interface RoundMessage {
  id: string
  role: 'user' | 'assistant'
  content: string
  blocks: RoundBlock[]
  status?: string
  stopReason?: string | null
  /** 问题侧图片附件（F3）；由聊天层从 `UserMessage.files` 的图片项构造。 */
  imageFiles?: RoundImageFile[]
  /** 回复侧已放行 SVG 图解（F4）；R2 接入，R1 恒 undefined。 */
  svgContent?: string
}

export interface ChatRoundInput {
  sessionId: string
  question: RoundMessage
  reply: RoundMessage
  /** 之前可见上下文摘录（最旧→最新）；不拉折叠 / 已切换分支内容。 */
  priorContext: string[]
  branchPath: string[]
  mode: GroupMode
  /**
   * R4 对话成卡可选判别串：不传时 `sourceHash` 计算与现状完全一致（手动 / 半自动 / 自动零影响）；
   * 传入后纳入 `sourceHash` 参与指纹，保证同回复多个不同 point 候选幂等键互异。
   */
  idempotencyDiscriminator?: string
}

/** 对话成卡确认后的定稿草稿（内容已由用户确认，服务层跳过 `extractSnapshot` / `classify` / AI 调用）。 */
export interface ConfirmedDraft {
  front: string
  backText: string
  kind: CardKind
  tags?: string[]
  /** 挖空题面（含 `==词==` 标记）；仅 kind=cloze 时参与 `parseCloze`。 */
  clozeText?: string
  /** 摘自回复原文的引用片段，追加到来源引用列表。 */
  quote?: string
  /** 幂等判别串；缺省由 `${index}:${fnv1a32(规范化 front)}` 派生。 */
  idempotencyDiscriminator?: string
}

/** 对话成卡来源锚点：与 `CardSourceRef` 字段对齐，由聊天层映射后传入。 */
export interface ChatSourceAnchor {
  sessionId: string
  questionMessageId: string
  replyMessageId: string
  questionExcerpt: string
  replyExcerpt: string
  branchPath: string[]
  capturedAt: number
  webSources?: CardWebSource[]
  /** 卡组形态；缺省 `'B'`（独立卡，ADR-010 决策 4）。 */
  mode?: GroupMode
}

export type CreateOutcome =
  | { outcome: 'created'; card: FlashCard; mode: EligibilityMode }
  | { outcome: 'reused'; card: FlashCard }
  | { outcome: 'denied'; reason: string }
  | { outcome: 'ai-failed'; reason: AiCardFailureReason }

const excerpt = (text: string, limit = 200): string => {
  const t = (text ?? '').trim()
  return t.length > limit ? `${t.slice(0, limit)}…` : t
}

interface ExtractedSnapshot {
  backText: string
  backBlocks: BlockSnapshot[]
  toolOnly: boolean
}

/** 从回复块提取可复习快照；服务端工具调用 / 结果块不落卡面。
 *  `svgContent` 为消息级已放行 SVG（F4）：命中时追加 `raw-svg` 视图块，不进正文文本。 */
function extractSnapshot(blocks: RoundBlock[], svgContent?: string): ExtractedSnapshot {
  const backBlocks: BlockSnapshot[] = []
  const textParts: string[] = []
  let toolOnly = true
  for (const raw of blocks ?? []) {
    const kind = raw.type ?? raw.t
    if (kind === 'thinking') {
      const thinking = raw.thinking ?? raw.text ?? ''
      if (thinking.trim()) {
        backBlocks.push({ type: 'thinking', thinking })
        toolOnly = false
      }
    } else if (kind === 'text') {
      const text = raw.md ?? raw.text ?? ''
      if (text.trim()) {
        toolOnly = false
        backBlocks.push({ type: 'text', text, citations: raw.citations })
        textParts.push(text)
      }
    } else if (kind === 'view') {
      backBlocks.push({
        type: 'view',
        kind: raw.kind ?? 'draw',
        title: raw.title,
        alt: raw.alt,
        src: raw.src,
        svg: raw.svg,
      })
      toolOnly = false
    }
    // ServerToolBlock 等工具运行态块：不进入卡面。
  }
  if (svgContent && svgContent.trim()) {
    backBlocks.push({ type: 'view', kind: 'raw-svg', svg: svgContent })
    toolOnly = false
  }
  return { backText: textParts.join('\n\n'), backBlocks, toolOnly }
}

const asStatus = (status: string | undefined): 'pending' | 'streaming' | 'done' | 'stopped' | 'error' =>
  status === 'streaming' || status === 'stopped' || status === 'error' || status === 'pending'
    ? status
    : 'done'

const AI_FAILURE_REASONS: readonly AiCardFailureReason[] = ['timeout', 'provider_error', 'empty_output', 'invalid_output']
const aiFailureReason = (error: unknown): AiCardFailureReason => {
  const reason = (error as { reason?: unknown } | null)?.reason
  return AI_FAILURE_REASONS.includes(reason as AiCardFailureReason) ? reason as AiCardFailureReason : 'provider_error'
}

export interface CardServiceDeps {
  port: CardPort
  kv?: KvPort
  aiComposer?: CardAiComposer
  /**
   * 图片原件存在性校验（F3）：返回 false 的失效附件在成卡快照时跳过、不阻塞成卡。
   * 缺省时不做存在性校验（单测夹具与兼容默认），沿用入参快照。
   */
  loadImageRef?: (fileId: string) => Promise<boolean>
}

/** 候选确认时的可编辑字段；挖空题面与来源删除在服务层归一校验后落卡。 */
export interface CandidateEditInput {
  front?: string
  backText?: string
  tags?: string[]
  kind?: CardKind
  /** 挖空题面（含 `==词==` 标记）；仅在 kind=cloze 时参与 parseCloze 解析。 */
  clozeText?: string
  /** 待删除来源引用在当前 sourceRefs 中的下标。 */
  removeSourceRefs?: number[]
}

export interface CardService {
  /** 按当前策略自动 / 候选消化一个回合；不满足门槛则返回 denied。 */
  digestRound(input: ChatRoundInput): Promise<CreateOutcome>
  /** 手动成卡：校验手动许可与门槛后入库。 */
  createManualCard(input: ChatRoundInput): Promise<CreateOutcome>
  /** 多选问答批量成卡：逐条独立校验 / 幂等，单条失败不中断其余。 */
  createManualCards(inputs: ChatRoundInput[]): Promise<CreateOutcome[]>
  /**
   * R4 对话成卡：定稿草稿级批量入库。跳过 `extractSnapshot` / `classify` / AI 调用；
   * 逐条门槛 / 幂等 / 来源一致性校验，单条失败不中断其余（非原子）。
   */
  createDraftCards(drafts: ConfirmedDraft[], source: ChatSourceAnchor): Promise<CreateOutcome[]>
  /** 确认候选入库：正反面 / 标签 / 类型 / 挖空 / 来源引用经服务层校验后落卡，快照同步刷新。 */
  confirmCandidate(cardId: string, edits?: CandidateEditInput): Promise<FlashCard | undefined>
  /** 丢弃候选（软删）。 */
  discardCandidate(cardId: string): Promise<void>
  /** 单卡评分（模式 B 独立卡 / 兜底）。 */
  gradeSingle(cardId: string, rating: Rating): Promise<FlashCard | undefined>
  /** 整组评分（模式 A 严格状态机）。 */
  gradeGroup(groupId: string, ratings: Record<string, Rating>): Promise<{ group: CardGroup; cards: FlashCard[] } | undefined>
  /** 统计绑定某会话的未删除卡数量。 */
  countCardsBySession(sessionId: string): Promise<number>
  /** 会话删除级联：软删普通聊天衍生卡，学习域卡不受影响。 */
  cascadeSession(sessionId: string): Promise<void>
  /** 工作区删除级联：软删学习域衍生卡。 */
  cascadeWorkspace(workspaceId: string): Promise<void>
  /** clearHistory 选项：includeChatCards 为 true 软删全部普通聊天卡；学习卡与进度保留。 */
  clearChatCards(includeChatCards: boolean): Promise<void>
  /** 读取当前全局策略与会话覆盖（供 UI 渲染入口）。 */
  resolvePolicyFor(sessionId: string): ResolvedPolicy
  /** 读取会话卡组形态（A 连续组 / B 拆分卡）。 */
  groupModeFor(sessionId: string): GroupMode
  /** 收集全卡（含软删）引用的附件 fileId 集合；供删会话 / 历史导入替换做引用计数保留。 */
  referencedImageFileIds(): Promise<ReadonlySet<string>>
}

export function createCardService(deps: CardServiceDeps): CardService {
  const port = deps.port
  const kv = deps.kv
  const aiComposer = deps.aiComposer
  const aiCompositions = new Map<string, Promise<CreateOutcome>>()

  const eligibility = (
    input: ChatRoundInput,
    extracted: ExtractedSnapshot,
    kind: string,
    mode: EligibilityMode
  ): EligibilityResult =>
    eligibleForCard(
      {
        status: asStatus(input.reply.status),
        text: extracted.backText,
        stopReason: input.reply.stopReason,
        isRefusal: input.reply.stopReason === 'refusal',
        isTemplate: (input.reply.blocks ?? []).some((b) => b.isTemplate),
        hasToolOnly: extracted.toolOnly,
        hasImageContent: (input.question.imageFiles?.length ?? 0) > 0,
        hasSvgContent: Boolean(input.reply.svgContent),
        proposedKind: kind as FlashCard['kind'],
        groupMode: input.mode,
        modeBAutoAllowed: MODE_B_AUTO_DEFAULT,
      },
      mode
    )

  const buildCard = async (
    input: ChatRoundInput,
    targetStatus: CardStatus,
    now: number,
    restoreDeleted: boolean,
    generation: 'manual' | 'ai'
  ): Promise<CreateOutcome> => {
    // F3：问题侧图片快照；失效原件（校验返回 false）跳过，不阻塞成卡。
    const images: FlashCard['images'] = []
    for (const ref of input.question.imageFiles ?? []) {
      const exists = deps.loadImageRef ? await deps.loadImageRef(ref.fileId) : true
      if (exists) {
        images.push({ fileId: ref.fileId, name: ref.name, mime: ref.mime })
      }
    }
    const extracted = extractSnapshot(input.reply.blocks, input.reply.svgContent)
    const classified = classify({ q: input.question.content, text: extracted.backText, blocks: input.reply.blocks })
    const proposedKind = generation === 'ai' ? 'qa' : classified.kind
    const eligibilityResult = eligibility(input, extracted, proposedKind, targetStatus === 'candidate' ? 'semi-auto' : generation === 'ai' ? 'auto' : 'manual')
    // 候选 / 自动路径在调用前已按对应模式判定；这里兜底二次校验。
    if (!eligibilityResult.eligible) {
      return { outcome: 'denied', reason: eligibilityResult.reason }
    }

    const bg = localBackgroundFill({
      question: input.question.content,
      priorContext: input.priorContext,
      sourceRefs: [
        { messageId: input.question.id, role: 'user', excerpt: excerpt(input.question.content) },
        { messageId: input.reply.id, role: 'assistant', excerpt: excerpt(extracted.backText) },
      ],
    })

    const sourceRefs = bg.sourceRefs
    // 不传 `idempotencyDiscriminator` 时参与哈希的部分与历史完全一致（零影响回归）；
    // 传入后才把判别串追加进指纹，保证同回复多候选键互异。
    const sourceHashParts = [input.question.content, extracted.backText, input.reply.id]
    if (input.idempotencyDiscriminator != null) {
      sourceHashParts.push(input.idempotencyDiscriminator)
    }
    const sourceHash = hashContent(sourceHashParts)
    const source: CardSourceRef = {
      kind: 'chat',
      sessionId: input.sessionId,
      questionMessageId: input.question.id,
      replyMessageId: input.reply.id,
      branchPath: input.branchPath,
      sourceHash,
      sourceRefs,
      webSources: collectWebSources(input.reply.blocks),
      capturedAt: now,
    }
    const consistency = checkSourceConsistency(source)
    if (!consistency.ok) {
      return { outcome: 'denied', reason: consistency.reason }
    }

    const idempotencyKey = buildIdempotencyKey(source)
    const existing = await port.findByIdempotencyKey(idempotencyKey)
    if (existing) {
      if (generation === 'manual' && restoreDeleted && existing.deletedAt != null) {
        const restored: FlashCard = {
          ...existing,
          status: targetStatus,
          deletedAt: null,
          updatedAt: now,
        }
        await port.saveCard(restored)
        return { outcome: 'created', card: restored, mode: 'manual' }
      }
      return { outcome: 'reused', card: existing }
    }

    const persist = async (): Promise<CreateOutcome> => {
      let kind = classified.kind
      let front = bg.front
      let backText = extracted.backText
      let backBlocks = extracted.backBlocks
      let tags = classified.keywords
      let cloze: FlashCard['cloze'] = { slots: [] }

      if (generation === 'ai') {
        if (!aiComposer) {
          return { outcome: 'ai-failed', reason: 'provider_error' }
        }
        try {
          const draft = await aiComposer.compose({
            question: input.question.content,
            answer: extracted.backText,
            priorContext: input.priorContext,
            blocks: input.reply.blocks,
          })
          kind = 'qa'
          front = draft.front
          backText = draft.backText
          backBlocks = [
            { type: 'text', text: draft.backText },
            ...extracted.backBlocks.filter((block) => block.type === 'view'),
          ]
          tags = draft.tags
        } catch (error) {
          return { outcome: 'ai-failed', reason: aiFailureReason(error) }
        }
      } else if (kind === 'cloze') {
        const parsed = parseCloze(front, classified.keywords)
        if (parsed) {
          cloze = { slots: parsed.slots }
        }
      }

      const groupId = input.mode === 'B' ? null : await resolveChatGroup(port, input, now)
      const group = groupId ? (await port.listGroups()).find((g) => g.id === groupId) : undefined
      const seq = group ? group.cardIds.length + 1 : 1

      const card: FlashCard = {
        id: createId(),
        source,
        groupId,
        seq,
        kind,
        front,
        backText,
        backBlocks,
        cloze,
        tags,
        snapshot: { front, backText },
        status: targetStatus,
        interval: 0,
        ease: DEFAULT_EASE,
        due: now,
        reps: 0,
        lapses: 0,
        lastRating: null,
        history: [],
        idempotencyKey,
        createdAt: now,
        updatedAt: now,
        deletedAt: null,
        orphan: false,
        sourceKind: 'chat',
        sessionId: input.sessionId,
        replyMessageId: input.reply.id,
        images,
      }
      await port.saveCard(card)

      if (group) {
        const nextGroup: CardGroup = {
          ...group,
          cardIds: [...group.cardIds, card.id],
          updatedAt: now,
        }
        await port.saveGroup(nextGroup)
      }
      const mode = generation === 'manual' ? 'manual' : targetStatus === 'candidate' ? 'semi-auto' : 'auto'
      return { outcome: 'created', card, mode }
    }

    if (generation === 'manual') {
      return persist()
    }
    const pending = aiCompositions.get(idempotencyKey)
    if (pending) {
      return pending
    }
    const flight = persist()
    aiCompositions.set(idempotencyKey, flight)
    try {
      return await flight
    } finally {
      if (aiCompositions.get(idempotencyKey) === flight) {
        aiCompositions.delete(idempotencyKey)
      }
    }
  }

  const resolvePolicyFor = (sessionId: string): ResolvedPolicy => {
    const global = readGlobalPolicy(kv)
    const override = readOverride('chat', sessionId, kv)
    const capability = resolvePolicy(global, override)
    return { global, capability, override }
  }

  const groupModeFor = (sessionId: string): GroupMode => readGroupMode(sessionId, kv)

  return {
    async digestRound(input) {
      const now = Date.now()
      const { capability } = resolvePolicyFor(input.sessionId)
      if (capability.candidate) {
        const extracted = extractSnapshot(input.reply.blocks, input.reply.svgContent)
        const gate = eligibility(input, extracted, 'qa', 'semi-auto')
        if (gate.eligible) {
          return buildCard(input, 'candidate', now, false, 'ai')
        }
        return { outcome: 'denied', reason: gate.reason }
      }
      if (capability.auto) {
        const extracted = extractSnapshot(input.reply.blocks, input.reply.svgContent)
        const gate = eligibility(input, extracted, 'qa', 'auto')
        if (gate.eligible) {
          return buildCard(input, 'new', now, false, 'ai')
        }
        return { outcome: 'denied', reason: gate.reason }
      }
      return { outcome: 'denied', reason: 'policy_off' }
    },

    async createManualCard(input) {
      const { capability } = resolvePolicyFor(input.sessionId)
      if (!capability.manual) {
        return { outcome: 'denied', reason: 'manual_not_allowed' }
      }
      return buildCard(input, 'new', Date.now(), true, 'manual')
    },

    async createManualCards(inputs) {
      const now = Date.now()
      const results: CreateOutcome[] = []
      for (const input of inputs) {
        const { capability } = resolvePolicyFor(input.sessionId)
        if (!capability.manual) {
          results.push({ outcome: 'denied', reason: 'manual_not_allowed' })
          continue
        }
        results.push(await buildCard(input, 'new', now, true, 'manual'))
      }
      return results
    },

    async createDraftCards(drafts, source) {
      const now = Date.now()
      const mode: GroupMode = source.mode ?? 'B'
      // 模式 A：整批 N 个草稿共享一次 `resolveChatGroup` 结果（§2.5 循环结构）；
      // 模式 B：各自独立卡，groupId=null。
      const groupId = mode === 'B' ? null : await resolveChatGroup(
        port,
        { sessionId: source.sessionId, branchPath: source.branchPath, mode },
        now
      )
      let group = groupId ? (await port.listGroups()).find((g) => g.id === groupId) : undefined
      const results: CreateOutcome[] = []

      for (let index = 0; index < drafts.length; index++) {
        const draft = drafts[index]
        const front = (draft.front ?? '').trim()
        const backText = (draft.backText ?? '').trim()
        if (!front || !backText) {
          results.push({ outcome: 'denied', reason: 'empty_draft' })
          continue
        }
        // R4 无 SVG 入参：diagram 草稿无 SVG 内容，安全降级为 qa，避免卡面无渲染内容。
        let kind: CardKind = draft.kind === 'diagram' ? 'qa' : draft.kind
        if (kind !== 'qa' && kind !== 'cloze') {
          kind = 'qa'
        }

        let cloze: FlashCard['cloze'] = { slots: [] }
        let finalFront = front
        if (kind === 'cloze') {
          const clozeText = (draft.clozeText ?? front).trim()
          const parsed = parseCloze(clozeText, draft.tags ?? [])
          // 挖空校验失败（抽不到槽位）不入库，不静默产坏卡；其余草稿不受影响。
          if (!parsed || parsed.slots.length === 0) {
            results.push({ outcome: 'denied', reason: 'cloze_invalid' })
            continue
          }
          cloze = { slots: parsed.slots }
          finalFront = clozeText
        }

        const discriminator = draft.idempotencyDiscriminator
          ?? `${index}:${fnv1a32(normalizeFingerprintText(front))}`
        const sourceRefs: SourceQuote[] = [
          { messageId: source.questionMessageId, role: 'user', excerpt: excerpt(source.questionExcerpt) },
          { messageId: source.replyMessageId, role: 'assistant', excerpt: excerpt(source.replyExcerpt) },
        ]
        if (draft.quote && draft.quote.trim()) {
          sourceRefs.push({ messageId: source.replyMessageId, role: 'assistant', excerpt: excerpt(draft.quote) })
        }
        const draftSource: CardSourceRef = {
          kind: 'chat',
          sessionId: source.sessionId,
          questionMessageId: source.questionMessageId,
          replyMessageId: source.replyMessageId,
          branchPath: source.branchPath,
          sourceHash: hashContent([source.questionExcerpt, backText, source.replyMessageId, discriminator]),
          sourceRefs,
          webSources: source.webSources ?? [],
          capturedAt: source.capturedAt ?? now,
        }
        const consistency = checkSourceConsistency(draftSource)
        if (!consistency.ok) {
          results.push({ outcome: 'denied', reason: consistency.reason })
          continue
        }

        const idempotencyKey = buildIdempotencyKey(draftSource)
        const existing = await port.findByIdempotencyKey(idempotencyKey)
        if (existing) {
          if (existing.deletedAt != null) {
            // 显式确认成卡视为手动恢复：刷新草稿内容与来源快照后复活（与手动链路 restoreDeleted 对齐）。
            const restored: FlashCard = {
              ...existing,
              status: 'new',
              deletedAt: null,
              kind,
              front: finalFront,
              backText,
              backBlocks: [{ type: 'text', text: backText }],
              cloze,
              tags: draft.tags ?? [],
              source: draftSource,
              snapshot: { front: finalFront, backText },
              updatedAt: now,
            }
            await port.saveCard(restored)
            results.push({ outcome: 'created', card: restored, mode: 'manual' })
          } else {
            results.push({ outcome: 'reused', card: existing })
          }
          continue
        }

        const seq = group ? (group.cardIds?.length ?? 0) + 1 : 1
        const card: FlashCard = {
          id: createId(),
          source: draftSource,
          groupId,
          seq,
          kind,
          front: finalFront,
          backText,
          backBlocks: [{ type: 'text', text: backText }],
          cloze,
          tags: draft.tags ?? [],
          snapshot: { front: finalFront, backText },
          status: 'new',
          interval: 0,
          ease: DEFAULT_EASE,
          due: now,
          reps: 0,
          lapses: 0,
          lastRating: null,
          history: [],
          idempotencyKey,
          createdAt: now,
          updatedAt: now,
          deletedAt: null,
          orphan: false,
          sourceKind: 'chat',
          sessionId: source.sessionId,
          replyMessageId: source.replyMessageId,
          images: [],
        }
        await port.saveCard(card)
        if (group) {
          group = { ...group, cardIds: [...(group.cardIds ?? []), card.id], updatedAt: now }
          await port.saveGroup(group)
        }
        results.push({ outcome: 'created', card, mode: 'manual' })
      }
      return results
    },

    async confirmCandidate(cardId, edits) {
      const current = await port.getCard(cardId)
      if (!current || current.status !== 'candidate') {
        return undefined
      }
      const e = edits ?? {}
      let front = e.front && e.front.trim() ? e.front : current.front
      const backText = e.backText ?? current.backText
      const tags = e.tags ?? current.tags
      const kind = e.kind ?? current.kind

      let cloze: FlashCard['cloze'] = { slots: [] }
      if (kind === 'cloze') {
        if (e.clozeText != null) {
          const clozeText = e.clozeText.trim()
          const parsed = parseCloze(clozeText, tags)
          // 挖空校验失败（抽不到槽位）不入库，保持候选态交由调用方提示。
          if (!parsed) {
            return undefined
          }
          cloze = { slots: parsed.slots }
          front = clozeText
        } else {
          // 未编辑挖空题面时沿用既有槽位，不重新解析。
          cloze = current.cloze
        }
      }

      const remove = new Set((e.removeSourceRefs ?? []).filter((n) => Number.isInteger(n)))
      const sourceRefs = current.source.sourceRefs.filter((_, index) => !remove.has(index))
      const source: CardSourceRef = { ...current.source, sourceRefs }

      // 会话成卡保护判定：确认时相对候选原值发生内容 / tags / kind / cloze 实际修改才写 manualEditedAt。
      const contentModified =
        front !== current.front ||
        backText !== current.backText ||
        kind !== current.kind ||
        JSON.stringify(tags) !== JSON.stringify(current.tags)

      const next: FlashCard = {
        ...current,
        front,
        backText,
        tags,
        kind,
        cloze,
        source,
        snapshot: { front, backText },
        status: 'new',
        updatedAt: Date.now(),
        ...(contentModified ? { manualEditedAt: Date.now() } : {}),
      }
      await port.saveCard(next)
      return next
    },

    async discardCandidate(cardId) {
      await port.deleteCard(cardId)
    },

    async gradeSingle(cardId, rating) {
      const current = await port.getCard(cardId)
      if (!current) {
        return undefined
      }
      const scheduled = scheduleSingle(current, rating, Date.now(), null)
      await port.saveCard(scheduled)
      return scheduled
    },

    async gradeGroup(groupId, ratings) {
      const groups = await port.listGroups()
      const group = groups.find((g) => g.id === groupId)
      if (!group) {
        return undefined
      }
      const cards = await port.cardsByGroup(groupId)
      const verdict = evaluateRound(group, cards, ratings)
      const now = Date.now()
      const { group: nextGroup, updatedCards } = applyRoundResult(group, cards, verdict, ratings, now)
      await port.saveGroup(nextGroup)
      for (const card of updatedCards) {
        await port.saveCard(card)
      }
      return { group: nextGroup, cards: updatedCards }
    },

    async countCardsBySession(sessionId) {
      const all = await port.listCards({ sourceKind: 'chat' })
      return all.filter((c) => c.sessionId === sessionId && c.deletedAt == null).length
    },

    async cascadeSession(sessionId) {
      await port.deleteCardsBySession(sessionId)
    },

    async cascadeWorkspace(workspaceId) {
      await port.deleteCardsByWorkspace(workspaceId)
    },

    async clearChatCards(includeChatCards) {
      if (!includeChatCards) {
        return
      }
      const all = await port.listCards({ sourceKind: 'chat' })
      for (const card of all) {
        if (card.deletedAt == null) {
          await port.deleteCard(card.id)
        }
      }
    },

    resolvePolicyFor,
    groupModeFor,
    async referencedImageFileIds() {
      return port.listImageFileIds()
    },
  }
}

/** 模式 A：挂到当前未封口、未超窗、未超上限的连续组；超窗 / 封口 / 超上限后新建组。 */
async function resolveChatGroup(
  port: CardPort,
  input: Pick<ChatRoundInput, 'sessionId' | 'branchPath' | 'mode'>,
  now: number
): Promise<string | null> {
  const groups = await port.listGroups()
  const open = groups.find(
    (g) =>
      g.sourceKind === 'chat' &&
      g.sessionId === input.sessionId &&
      !g.sealed &&
      g.state === 'building' &&
      shouldAppend(g, now) &&
      !isOversized(g.cardIds.length, MAX_GROUP_SIZE)
  )
  if (open) {
    return open.id
  }
  // 超窗 / 超上限的旧 building 组封口归档，避免遗留可被误复用的入口，再另起新组。
  const stale = groups.find(
    (g) => g.sourceKind === 'chat' && g.sessionId === input.sessionId && !g.sealed && g.state === 'building'
  )
  if (stale && (!shouldAppend(stale, now) || isOversized(stale.cardIds.length, MAX_GROUP_SIZE))) {
    await port.saveGroup(sealGroup(stale, now))
  }
  const group: CardGroup = {
    id: createId(),
    sourceKind: 'chat',
    sessionId: input.sessionId,
    firstAt: now,
    cardIds: [],
    mode: 'A',
    state: 'building',
    sealed: false,
    failedRounds: 0,
    createdAt: now,
    updatedAt: now,
  }
  await port.saveGroup(group)
  return group.id
}

export type ResolvedPolicy = { global: GlobalPolicy; capability: Capability; override: Strategy }

/** 供复习队列视图使用：未删除、非候选、非暂停卡。 */
export function reviewCandidates(cards: FlashCard[]): FlashCard[] {
  return cards.filter(
    (c) => c.deletedAt == null && c.status !== 'candidate' && c.status !== 'suspended' && !c.orphan
  )
}

/** 组内 active 卡计数（导出 / 诊断用）。 */
export function groupActiveCount(group: CardGroup, cards: FlashCard[]): number {
  return activeCards(group, cards).length
}

export type { ClassifyResult, SourceQuote }
