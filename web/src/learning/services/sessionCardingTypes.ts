/**
 * 会话成卡共享内核：跨组接口/类型、候选/提议/决策深拷贝助手、旧库卡手动改过判定。
 * 纯函数，不碰 DOM / 网络 / IDB / 时钟随机全局；时间与 ID 生成一律由参数或注入工厂提供。
 */

import type { CardWebSource, FlashCard } from '../ports/cardPort.js'
import type {
  SessionCardingKind,
  SessionCardingSource,
  SessionTranscriptItem,
} from '../ports/sessionCardingComposer.js'
import type { SessionCardingTurnAnchor } from './sessionCardingTranscript.js'

// —— §5.1 活动候选模型 ——

/** 候选锚点快照：创建或 AI rewrite 时的 transcript 快照（供 quote 核验与来源锚点）。 */
export interface SessionCardingAnchorSnapshot {
  transcriptItems: SessionTranscriptItem[]
  transcriptDigest: string
  /** 本轮完整 done Q→A 锚点（相邻 user→assistant） */
  turnAnchors: SessionCardingTurnAnchor[]
  /** 代表真实 questionMessageId/replyMessageId（最后一个完整回合；无则空串） */
  questionMessageId: string
  replyMessageId: string
  branchPath: string[]
  capturedAt: number
  visibleTailMessageId?: string
  truncatedTranscriptCount: number
  /** 快照内 assistant 消息的 webSources（quote 核验通过后聚合来源用） */
  webSourcesByMessageId: Record<string, CardWebSource[]>
}

export interface SessionCardingActiveCandidate {
  candidateId: string
  /** 稳定随机标识：keep / 手动编辑 / AI rewrite / 回滚均保持；只进幂等指纹，不发给 AI */
  originToken: string
  source: SessionCardingSource
  targetOldCardId?: string
  point: string
  suggestedKind: SessionCardingKind
  draftFront: string
  draftBack: string
  quote: string
  quoteMessageId?: string
  sourceMessageIds?: string[]
  tags: string[]
  selected: boolean
  manualTouched: boolean
  anchorSnapshot: SessionCardingAnchorSnapshot
  /** derived 目标当前是否手动改过（展示提示用；最终以确认时实时库卡为准） */
  protectedOldTarget?: boolean
}

/** 受保护修改提议：AI 对 manualTouched 候选的 rewrite/remove 建议，用户接受才生效。 */
export interface ProtectedCardingProposal {
  proposalId: string
  kind: 'rewrite' | 'remove'
  targetCandidateId: string
  /** rewrite 提议的目标替换内容（生成时即构造好） */
  proposedCandidate?: SessionCardingActiveCandidate
  baseRevisionId: string | null
  at: number
}

export interface SessionCardingRevisionCounts {
  added: number
  kept: number
  rewritten: number
  removed: number
  protectedBlocked: number
  protectedPendingUserConfirm: number
}

/** UI 层替换 / 保护确认决策（selected 的唯一正本在候选上，本结构不存 selected）。 */
export interface SessionCardingConfirmDecisions {
  /** key = targetOldCardId；值为该替换组的决策 */
  groupDecisions: Record<string, 'create-only' | 'replace-old'>
  /** 手动改过的 replace-old 目标，弹层勾选暂存 */
  protectedConfirmedTargetIds: string[]
}
/** append-only 修订记录；回滚产生新 revision，不删历史。 */
export interface SessionCardingRevision {
  revisionId: string
  basedOnRevisionId: string | null
  restoredFromRevisionId?: string
  kind: 'ai' | 'manual-edit' | 'protected-accept' | 'rollback'
  instruction: string
  summary: string
  counts: SessionCardingRevisionCounts
  at: number
  candidatesSnapshot: SessionCardingActiveCandidate[]
  protectedProposalsSnapshot: ProtectedCardingProposal[]
  confirmDecisionsSnapshot: SessionCardingConfirmDecisions
  transcriptSnapshot: SessionTranscriptItem[]
  anchorSnapshot: SessionCardingAnchorSnapshot
  transcriptDigest: string
  visibleTailMessageId?: string
  truncatedTranscriptCount: number
}

export interface SessionCardingSessionState {
  activeCandidates: SessionCardingActiveCandidate[]
  protectedProposals: ProtectedCardingProposal[]
  revisions: SessionCardingRevision[]
  currentRevisionId: string | null
  confirmDecisions: SessionCardingConfirmDecisions
  transcriptItems: SessionTranscriptItem[]
  anchorSnapshot: SessionCardingAnchorSnapshot
  transcriptDigest: string
  visibleTailMessageId?: string
  droppedMessageCount: number
}

export interface SessionCardingIdFactories {
  createCandidateId: () => string
  createOriginToken: () => string
  createProposalId: () => string
  createRevisionId: () => string
}

// —— 共享深拷贝助手（candidates / revision / confirm 各组共用） ——

export const cloneCandidate = (candidate: SessionCardingActiveCandidate): SessionCardingActiveCandidate => ({
  ...candidate,
  tags: [...candidate.tags],
  sourceMessageIds: candidate.sourceMessageIds ? [...candidate.sourceMessageIds] : undefined,
  anchorSnapshot: {
    ...candidate.anchorSnapshot,
    transcriptItems: candidate.anchorSnapshot.transcriptItems.map((item) => ({ ...item })),
    turnAnchors: candidate.anchorSnapshot.turnAnchors.map((anchor) => ({ ...anchor })),
    branchPath: [...candidate.anchorSnapshot.branchPath],
    webSourcesByMessageId: Object.fromEntries(
      Object.entries(candidate.anchorSnapshot.webSourcesByMessageId).map(([k, v]) => [k, v.map((s) => ({ ...s }))])
    ),
  },
})

export const cloneCandidates = (list: readonly SessionCardingActiveCandidate[]): SessionCardingActiveCandidate[] =>
  list.map(cloneCandidate)

export const cloneProposals = (list: readonly ProtectedCardingProposal[]): ProtectedCardingProposal[] =>
  list.map((proposal) => ({
    ...proposal,
    proposedCandidate: proposal.proposedCandidate ? cloneCandidate(proposal.proposedCandidate) : undefined,
  }))

export const cloneDecisions = (decisions: SessionCardingConfirmDecisions): SessionCardingConfirmDecisions => ({
  groupDecisions: { ...decisions.groupDecisions },
  protectedConfirmedTargetIds: [...decisions.protectedConfirmedTargetIds],
})

// —— §5.3 旧库卡手动改过判定 ——

/**
 * `isManualTouchedCard`：manualEditedAt 优先；旧数据回退比较 front/backText 与 snapshot。
 * 纯函数，只读实体字段；tags-only 历史手工编辑漏判为已知边界（方案 E5）。
 */
export function isManualTouchedCard(card: FlashCard): boolean {
  if (card.manualEditedAt != null) {
    return true
  }
  const snapshot = card.snapshot
  if (!snapshot) {
    return false
  }
  return card.front !== snapshot.front || card.backText !== snapshot.backText
}
