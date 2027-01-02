/**
 * 成卡回合快照：聊天层 → 学习域的纯数据契约 + 回复块快照提取。
 * 与 cardService 工厂分离：类型与纯函数可独立单测，不依赖 CardPort / KV / 网络。
 */

import type {
  BlockSnapshot,
  CardKind,
  CardWebSource,
  FlashCard,
  GroupMode,
} from '../ports/cardPort.js'
import type { EligibilityMode } from './cardEligibility.js'
import type { AiCardFailureReason } from './cardAiComposer.js'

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

export const excerpt = (text: string, limit = 200): string => {
  const t = (text ?? '').trim()
  return t.length > limit ? `${t.slice(0, limit)}…` : t
}

export interface ExtractedSnapshot {
  backText: string
  backBlocks: BlockSnapshot[]
  toolOnly: boolean
}

/** 从回复块提取可复习快照；服务端工具调用 / 结果块不落卡面。
 *  `svgContent` 为消息级已放行 SVG（F4）：命中时追加 `raw-svg` 视图块，不进正文文本。 */
export function extractSnapshot(blocks: RoundBlock[], svgContent?: string): ExtractedSnapshot {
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

export const asStatus = (status: string | undefined): 'pending' | 'streaming' | 'done' | 'stopped' | 'error' =>
  status === 'streaming' || status === 'stopped' || status === 'error' || status === 'pending'
    ? status
    : 'done'

const AI_FAILURE_REASONS: readonly AiCardFailureReason[] = ['timeout', 'provider_error', 'empty_output', 'invalid_output']
export const aiFailureReason = (error: unknown): AiCardFailureReason => {
  const reason = (error as { reason?: unknown } | null)?.reason
  return AI_FAILURE_REASONS.includes(reason as AiCardFailureReason) ? reason as AiCardFailureReason : 'provider_error'
}
