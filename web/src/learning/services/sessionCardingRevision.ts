/**
 * 会话成卡 revision 组：transcript→锚点快照、append-only 修订记录、
 * 回滚（产生新 revision 不删历史）、AI 轮历史派生、确认决策空值。
 * 纯函数；深拷贝助手与共享类型来自 sessionCardingTypes。
 */

import type { CardWebSource } from '../ports/cardPort.js'
import type { SessionTranscriptItem } from '../ports/sessionCardingComposer.js'
import type { SessionCardingTurnAnchor } from './sessionCardingTranscript.js'
import {
  SESSION_CARDING_HISTORY_ITEM_CHARS,
  SESSION_CARDING_HISTORY_LIMIT,
} from './sessionCardingTranscript.js'
import {
  cloneCandidates,
  cloneDecisions,
  cloneProposals,
  type ProtectedCardingProposal,
  type SessionCardingActiveCandidate,
  type SessionCardingAnchorSnapshot,
  type SessionCardingConfirmDecisions,
  type SessionCardingIdFactories,
  type SessionCardingRevision,
  type SessionCardingRevisionCounts,
  type SessionCardingSessionState,
} from './sessionCardingTypes.js'

export const emptyConfirmDecisions = (): SessionCardingConfirmDecisions => ({
  groupDecisions: {},
  protectedConfirmedTargetIds: [],
})
// —— transcript → anchorSnapshot ——

/** 由 transcript 构建结果生成本轮锚点快照；代表锚点取最后一个完整 done Q→A 对。 */
export function captureAnchorSnapshot(
  transcript: {
    items: SessionTranscriptItem[]
    transcriptDigest: string
    visibleTailMessageId?: string
    droppedMessageCount: number
    completeTurnAnchors: SessionCardingTurnAnchor[]
    branchMessageIds: string[]
    webSourcesByMessageId: Record<string, CardWebSource[]>
  },
  capturedAt: number
): SessionCardingAnchorSnapshot {
  const last = transcript.completeTurnAnchors[transcript.completeTurnAnchors.length - 1]
  return {
    transcriptItems: transcript.items.map((item) => ({ ...item })),
    transcriptDigest: transcript.transcriptDigest,
    turnAnchors: transcript.completeTurnAnchors.map((anchor) => ({ ...anchor })),
    questionMessageId: last?.questionMessageId ?? '',
    replyMessageId: last?.replyMessageId ?? '',
    branchPath: transcript.branchMessageIds,
    capturedAt,
    visibleTailMessageId: transcript.visibleTailMessageId,
    truncatedTranscriptCount: transcript.droppedMessageCount,
    webSourcesByMessageId: Object.fromEntries(
      Object.entries(transcript.webSourcesByMessageId).map(([k, v]) => [k, v.map((s) => ({ ...s }))])
    ),
  }
}
// —— §5.4 revision ——

const ZERO_COUNTS: SessionCardingRevisionCounts = {
  added: 0,
  kept: 0,
  rewritten: 0,
  removed: 0,
  protectedBlocked: 0,
  protectedPendingUserConfirm: 0,
}

export interface AppendRevisionInput {
  kind: SessionCardingRevision['kind']
  instruction: string
  summary: string
  counts?: SessionCardingRevisionCounts
  at: number
  activeCandidates: SessionCardingActiveCandidate[]
  protectedProposals: ProtectedCardingProposal[]
  confirmDecisions: SessionCardingConfirmDecisions
  transcriptItems: SessionTranscriptItem[]
  anchorSnapshot: SessionCardingAnchorSnapshot
  transcriptDigest: string
  visibleTailMessageId?: string
  droppedMessageCount: number
  basedOnRevisionId: string | null
  restoredFromRevisionId?: string
}

/** 追加一条 revision（深拷贝快照，不可变）。 */
export function appendSessionRevision(
  revisions: readonly SessionCardingRevision[],
  input: AppendRevisionInput,
  factories: Pick<SessionCardingIdFactories, 'createRevisionId'>
): { revisions: SessionCardingRevision[]; revision: SessionCardingRevision } {
  const revision: SessionCardingRevision = {
    revisionId: factories.createRevisionId(),
    basedOnRevisionId: input.basedOnRevisionId,
    ...(input.restoredFromRevisionId ? { restoredFromRevisionId: input.restoredFromRevisionId } : {}),
    kind: input.kind,
    instruction: input.instruction,
    summary: input.summary,
    counts: { ...(input.counts ?? ZERO_COUNTS) },
    at: input.at,
    candidatesSnapshot: cloneCandidates(input.activeCandidates),
    protectedProposalsSnapshot: cloneProposals(input.protectedProposals),
    confirmDecisionsSnapshot: cloneDecisions(input.confirmDecisions),
    transcriptSnapshot: input.transcriptItems.map((item) => ({ ...item })),
    anchorSnapshot: {
      ...input.anchorSnapshot,
      transcriptItems: input.anchorSnapshot.transcriptItems.map((item) => ({ ...item })),
      turnAnchors: input.anchorSnapshot.turnAnchors.map((anchor) => ({ ...anchor })),
      branchPath: [...input.anchorSnapshot.branchPath],
      webSourcesByMessageId: Object.fromEntries(
        Object.entries(input.anchorSnapshot.webSourcesByMessageId).map(([k, v]) => [
          k,
          v.map((s) => ({ ...s })),
        ])
      ),
    },
    transcriptDigest: input.transcriptDigest,
    visibleTailMessageId: input.visibleTailMessageId,
    truncatedTranscriptCount: input.droppedMessageCount,
  }
  return { revisions: [...revisions, revision], revision }
}

/**
 * 回滚：以目标 revision 快照生成**新的** revision（basedOn=当前、restoredFrom=目标），
 * 不删历史；只恢复未入库草稿，绝不回滚 IndexedDB 或已软删库卡。
 */
export function rollbackSessionRevision(
  state: SessionCardingSessionState,
  targetRevisionId: string,
  factories: Pick<SessionCardingIdFactories, 'createRevisionId'>,
  now: number
): SessionCardingSessionState | null {
  const target = state.revisions.find((revision) => revision.revisionId === targetRevisionId)
  if (!target) {
    return null
  }
  const { revision } = appendSessionRevision(
    state.revisions,
    {
      kind: 'rollback',
      instruction: '',
      summary: `回滚到 ${target.summary || target.revisionId}`,
      counts: ZERO_COUNTS,
      at: now,
      activeCandidates: target.candidatesSnapshot,
      protectedProposals: target.protectedProposalsSnapshot,
      confirmDecisions: target.confirmDecisionsSnapshot,
      transcriptItems: target.transcriptSnapshot,
      anchorSnapshot: target.anchorSnapshot,
      transcriptDigest: target.transcriptDigest,
      visibleTailMessageId: target.visibleTailMessageId,
      droppedMessageCount: target.truncatedTranscriptCount,
      basedOnRevisionId: state.currentRevisionId,
      restoredFromRevisionId: target.revisionId,
    },
    factories
  )
  return {
    ...state,
    activeCandidates: cloneCandidates(target.candidatesSnapshot),
    protectedProposals: cloneProposals(target.protectedProposalsSnapshot),
    confirmDecisions: cloneDecisions(target.confirmDecisionsSnapshot),
    revisions: [...state.revisions, revision],
    currentRevisionId: revision.revisionId,
    transcriptItems: target.transcriptSnapshot.map((item) => ({ ...item })),
    anchorSnapshot: target.anchorSnapshot,
    transcriptDigest: target.transcriptDigest,
    visibleTailMessageId: target.visibleTailMessageId,
    droppedMessageCount: target.truncatedTranscriptCount,
  }
}

/** §3.3：history 由 AI 轮 revision 派生（旧→新，最近 8 轮）；manual-edit / 回滚不进。 */
export function deriveRevisionHistory(
  revisions: readonly SessionCardingRevision[]
): Array<{ instruction: string; summary: string }> {
  return revisions
    .filter((revision) => revision.kind === 'ai')
    .slice(-SESSION_CARDING_HISTORY_LIMIT)
    .map((revision) => ({
      instruction: revision.instruction.slice(0, SESSION_CARDING_HISTORY_ITEM_CHARS),
      summary: revision.summary.slice(0, SESSION_CARDING_HISTORY_ITEM_CHARS),
    }))
}
