/**
 * 批量准入（§6.5.1、FT-J07/J08/E10/E11）：整批原子——全过整批 admitted；
 * 任一失败整批回滚，无半套 admitted/rejected；崩溃重启未完成批次保持 pending，幂等重试不重复准入。纯函数。
 */
import type { ErrorCode } from '../../contracts/codes.js'
import type { RuleResult, AuditInput } from '../route/result.js'
import { failRule, passRule } from '../route/result.js'
import { decideAdmissionTrack } from './track.js'
import { evaluateDraft, reuseIdempotencyKey } from './gates.js'
import type { DraftLike, ExistingCard, PriorDecision } from './types.js'

export interface BatchDecision {
  batchState: 'admitted' | 'pending' | 'rejected'
  admittedIds: string[]
  rejectedIds: string[]
  pendingIds: string[]
}

interface SingleOutcome {
  draft: DraftLike
  outcome: 'admitted' | 'rejected' | 'pending'
  reasonCode: string | null
}

function evaluateSingle(draft: DraftLike, existingCards: ExistingCard[], priorDecisions: PriorDecision[]): SingleOutcome {
  const track = decideAdmissionTrack(draft.source, false)
  if (track.state.track === 'ai_discovered') {
    return { draft, outcome: 'pending', reasonCode: null }
  }
  const reuse = reuseIdempotencyKey(draft, priorDecisions)
  if (reuse.ok && reuse.state.reuse) {
    return { draft, outcome: 'admitted', reasonCode: null }
  }
  if (!reuse.ok && reuse.state.prior) {
    return { draft, outcome: 'rejected', reasonCode: reuse.code }
  }
  const gate = evaluateDraft(draft, existingCards)
  if (gate.ok) {
    return { draft, outcome: 'admitted', reasonCode: null }
  }
  return { draft, outcome: 'rejected', reasonCode: gate.code }
}

/**
 * 整批准入裁决。原子语义：任一显式稿被拒 → 整批回滚（pending），不产生半套 admitted/rejected。
 */
export function admitBatch(
  batchId: string,
  drafts: DraftLike[],
  existingCards: ExistingCard[],
  priorDecisions: PriorDecision[],
): RuleResult<BatchDecision> {
  const outcomes = drafts.map((d) => evaluateSingle(d, existingCards, priorDecisions))
  const rejected = outcomes.filter((o) => o.outcome === 'rejected')

  if (rejected.length > 0) {
    const audit: AuditInput = {
      eventType: 'card_admission',
      outcome: 'denied',
      reasonCode: rejected[0].reasonCode,
      subjectRef: { kind: 'batch', id: batchId },
      detail: `整批回滚：${rejected.length} 篇被拒，无半套 admitted/rejected`,
    }
    return failRule(
      rejected[0].reasonCode as ErrorCode | null,
      { batchState: 'pending', admittedIds: [], rejectedIds: [], pendingIds: drafts.map((d) => d.id) },
      audit,
    )
  }

  const admittedIds = outcomes.filter((o) => o.outcome === 'admitted').map((o) => o.draft.id)
  const pendingIds = outcomes.filter((o) => o.outcome === 'pending').map((o) => o.draft.id)
  const batchState: BatchDecision['batchState'] = admittedIds.length > 0 && pendingIds.length === 0 ? 'admitted' : 'pending'

  return passRule(
    { batchState, admittedIds, rejectedIds: [], pendingIds },
    { eventType: 'card_admission', outcome: 'success', reasonCode: null, subjectRef: { kind: 'batch', id: batchId }, detail: '整批评估完成' },
  )
}

/** 崩溃重启：未完成批次保持 pending，重试时由幂等键裁决复用，不重复准入。 */
export function restartUnfinishedBatch(batchState: BatchDecision): BatchDecision {
  if (batchState.batchState === 'admitted') {return batchState}
  return { ...batchState, batchState: 'pending' }
}
