/**
 * 对话成卡（F2 / R4）Composer 端口。派生自现有 `CardAiComposer` 端口，
 * **不改 `CardAiComposer` 既有 `compose → AiCardDraft` 单卡契约**（spec §3.2 / v3 明确）。
 * 生产适配器复用活动 Provider（`streamActiveMessage`），不自动切换通道 / 模型 / Key（ADR-005）；
 * 30 秒超时收口在适配器内；失败零自动重试（ADR-012 决策 2）。
 */

import type { CardKind } from './cardPort.js'

/**
 * 对话成卡候选：AI 分析回复后给出的待确认知识点草稿。
 * 面板内只存本地 state，确认后才由 `createDraftCards` 定稿入库。
 */
export interface InteractiveCandidate {
  /** 知识点一句话概括（用于面板分组与幂等指纹）。 */
  point: string
  /** 建议题型；入库前用户可在面板调整。 */
  suggestedKind: CardKind
  /** 正面草稿（挖空题可含 `==词==` 标记）。 */
  draftFront: string
  /** 背面草稿（答案 / 解析）。 */
  draftBack: string
  /** 摘自回复原文的引用片段，可为空字符串。 */
  quote: string
}

/** 对话成卡分析超时：30s，独立于 R2 SVG §13.7 双预算池参数。 */
export const INTERACTIVE_COMPOSER_TIMEOUT_MS = 30_000

/** 失败原因口径（与 `CardAiComposeError` 对齐，便于 UI 分类回显）。 */
export type InteractiveFailureReason = 'timeout' | 'provider_error' | 'empty_output' | 'invalid_output'

/** 对话成卡 Composer 显式错误：携带失败原因，供面板按类别回显。 */
export class InteractiveComposeError extends Error {
  /** 失败原因枚举。 */
  readonly reason: InteractiveFailureReason

  constructor(reason: InteractiveFailureReason, message?: string) {
    super(message ?? reason)
    this.name = 'InteractiveComposeError'
    this.reason = reason
  }
}

/** 单轮追问：普通调用不传；追问时携带原候选 point 与一句追问指令。 */
export interface InteractiveFollowUp {
  /** 被追问的原候选知识点。 */
  point: string
  /** 用户一句追问指令（如「拆成更细的填空题」）。 */
  instruction: string
  /**
   * 多轮追问的历史上下文（旧 → 新，每轮一条「指令 + 要点」）。
   * 首轮追问不传；向后兼容：旧调用不传该字段不影响行为。
   */
  history?: string[]
}

/** 对话成卡分析入参（不可信数据，仅作为整理证据）。 */
export interface InteractiveComposerInput {
  /** 当前 assistant 回复正文。 */
  replyContent: string
  /** 之前可见上下文摘录（最旧→最新）；不拉折叠 / 已切换分支内容。 */
  priorContext: string[]
  /** R4 单轮追问；普通调用不传。 */
  followUp?: InteractiveFollowUp
}

/** 单卡 AI 拆分入参：原卡草稿 + 用户拆分要求（自然语言，如「拆成两张」「微调背面」）。 */
export interface InteractiveSplitInput {
  point: string
  suggestedKind: CardKind
  draftFront: string
  draftBack: string
  quote: string
  /** 用户拆分 / 微调要求原文。 */
  instruction: string
}

/** 对话成卡 Composer 端口：分析回复并返回候选；失败抛 `InteractiveComposeError`，零自动重试。 */
export interface InteractiveCardComposer {
  /** 分析回复并返回候选知识点；失败抛 `InteractiveComposeError`。 */
  analyze(input: InteractiveComposerInput): Promise<InteractiveCandidate[]>
  /** 按用户拆分要求把单卡草稿拆成 1–N 张候选；失败抛 `InteractiveComposeError`。 */
  splitCard(input: InteractiveSplitInput): Promise<InteractiveCandidate[]>
}
