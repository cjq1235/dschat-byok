/**
 * 会话级 AI 对话成卡（Session AI Carding）Composer 端口与 wire 类型。
 * 定稿方案：docs/2026-01-01-session-ai-carding-design.md §4。
 *
 * 分层约束：本文件只放端口与共享输入/输出 wire 类型，**不得 import services**；
 * 严格解析器在 `learning/services/sessionCardingParse.ts`，跨轮应用在
 * `learning/services/sessionCardingOps.ts`。
 */

/** 会话成卡题型：只产 qa / cloze，不产 diagram。 */
export type SessionCardingKind = 'qa' | 'cloze'

/** 候选来源：本会话新产出 / 由旧卡派生。 */
export type SessionCardingSource = 'new' | 'derived-from-old'

/** transcript 中单条消息的可见文本摘录（预算截断已在上游完成）。 */
export interface SessionTranscriptItem {
  messageId: string
  role: 'user' | 'assistant'
  /** 已按 §6.1 预算生成的可见文本摘录 */
  excerpt: string
}

/** 送入 Composer 的当前候选紧凑表示；`status` 字段名避开 wire 输出的 keep/rewrite 语义。 */
export interface SessionCardingCandidateInput {
  candidateId: string
  source: SessionCardingSource
  /** source==='derived-from-old' 时必填，否则禁止出现 */
  targetOldCardId?: string
  point: string
  suggestedKind: SessionCardingKind
  /** cloze 时含 ==挖空== 标记 */
  draftFront: string
  draftBack: string
  quote: string
  tags: string[]
  /** 手动改过的受保护标记；true 时 AI 直改只进待确认区 */
  manualTouched: boolean
}

/** 送入 prompt 的旧卡摘要（≤30 条）；不含完整历史 / 调度明细。 */
export interface SessionOldCardSummary {
  oldCardId: string
  sessionId: string
  front: string
  backExcerpt: string
  tags: string[]
  status: string
  interval: number
  reps: number
  /** isManualTouchedCard 结果，供 AI 感知保护状态 */
  protected: boolean
  inSameSession: boolean
}

/** Composer 输入：transcript / 旧卡 / 候选均为不可信证据，instruction 是唯一可信指令。 */
export interface SessionCardingComposerInput {
  sessionId: string
  transcript: SessionTranscriptItem[]
  /** 唯一活动集（全部未确认草稿），无 pendingDrafts 平行数组 */
  currentCandidates: SessionCardingCandidateInput[]
  /** 实际送入本 prompt 的旧卡摘要（≤30） */
  relatedOldCards: SessionOldCardSummary[]
  /** 归一去重、按频次排序，≤200 */
  tagLibrary: string[]
  /** 用户本轮成卡意图（可信，单独成段） */
  instruction: string
  /** 旧 → 新，≤8 轮 */
  history?: Array<{ instruction: string; summary: string }>
}

// —— AI 输出 wire 契约（§4.3）——

/** candidates[] 项的状态：keep 复用本地正本 / rewrite 改写或全新。 */
export type SessionCardingOutputStatus = 'keep' | 'rewrite'

/** removals[] 项：仅表达「从活动候选集移除草稿」，绝不携带删库卡语义。 */
export interface SessionCardingRemoval {
  candidateId: string
  status: 'delete'
  source?: SessionCardingSource
  explicitTarget?: boolean
}

/** candidates[] 中 keep 项：内容字段可省略，应用时一律复用本地正本。 */
export interface SessionCardingOutputKeep {
  candidateId: string
  source: SessionCardingSource
  status: 'keep'
  targetOldCardId?: string
  explicitTarget?: boolean
}

/** candidates[] 中 rewrite 项：既有候选改写（带 candidateId）或全新候选（省略 candidateId）。 */
export interface SessionCardingOutputRewrite {
  candidateId?: string
  source: SessionCardingSource
  status: 'rewrite'
  targetOldCardId?: string
  explicitTarget?: boolean
  point: string
  suggestedKind: SessionCardingKind
  draftFront: string
  draftBack: string
  quote: string
  quoteMessageId?: string
  sourceMessageIds?: string[]
  tags: string[]
}

/** AI 输出 candidates[] 项的判别联合：keep 复用本地正本，rewrite 改写或全新候选。 */
export type SessionCardingOutputCandidate = SessionCardingOutputKeep | SessionCardingOutputRewrite

/** 顶层输出：完整闭合 JSON 对象；summary 必填。 */
export interface SessionCardingOutput {
  candidates: SessionCardingOutputCandidate[]
  removals: SessionCardingRemoval[]
  summary: string
}

/** 失败原因口径（与 InteractiveComposeError 对齐，UI 分类回显）。 */
export type SessionCardingFailureReason =
  | 'timeout'
  | 'provider_error'
  | 'empty_output'
  | 'invalid_output'

/** 会话成卡 Composer 显式错误：携带失败原因；不复用 InteractiveComposeError，避免 catch 混淆。 */
export class SessionCardingComposeError extends Error {
  readonly reason: SessionCardingFailureReason

  constructor(reason: SessionCardingFailureReason, message?: string) {
    super(message ?? reason)
    this.name = 'SessionCardingComposeError'
    this.reason = reason
  }
}

/** 单次成卡 / 调整指令的超时：120s，独立 AbortController，零自动重试。 */
export const SESSION_CARDING_TIMEOUT_MS = 120_000

/** 会话成卡 Composer 端口：返回整批权威候选集；解析 / 结构失败抛 SessionCardingComposeError。 */
export interface SessionCardingComposer {
  compose(input: SessionCardingComposerInput, signal?: AbortSignal): Promise<SessionCardingOutput>
}
