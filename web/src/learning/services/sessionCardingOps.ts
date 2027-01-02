/**
 * 会话成卡纯函数规则层（定稿方案 §5/§6/§7）——barrel 出口。
 * 实现已按职责拆分：sessionCardingTypes（共享类型/克隆/判定）、
 * sessionCardingCandidates（输出应用/提议/手动操作）、
 * sessionCardingRevision（锚点快照/修订/回滚/历史）、
 * sessionCardingPrompt（提示词组装/输入映射/旧卡摘要）、
 * sessionCardingConfirm（确认规划）。常量统一从 sessionCardingTranscript re-export。
 */

export * from './sessionCardingTranscript.js'
export {
  buildFirstRoundQueryTags,
  buildSessionTagLibrary,
  isNearDuplicateCardDraft,
  isRecallableOldCard,
  normalizeTagList,
  oldCardSummaryExcerpts,
  recallSessionOldCards,
  tagCompareKey,
  tagDisplayNormalize,
  tagSearchText,
  transcriptMatchesTag,
} from './sessionCardingRecall.js'
export type { RecalledOldCard } from './sessionCardingRecall.js'
export * from './sessionCardingTypes.js'
export * from './sessionCardingCandidates.js'
export * from './sessionCardingRevision.js'
export * from './sessionCardingPrompt.js'
export * from './sessionCardingConfirm.js'
