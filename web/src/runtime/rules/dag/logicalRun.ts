/**
 * LogicalRun / Attempt 幂等（§6.1.3）与取消传播（§6.1.2）。
 * 在途复用拒绝不调 Provider；已完成复用不新建 attempt、不二次结算。
 * 纯函数：返回新对象，不 mutate 入参。
 */
import type { RuleResult, AuditInput } from '../route/result.js'
import { failRule, passRule } from '../route/result.js'
import type { AttemptLike, LogicalRunLike, TaskLike } from './types.js'

function audit(outcome: 'denied' | 'cancelled', reasonCode: string, subjectKind: string, subjectId: string, detail: string): AuditInput {
  return {
    eventType: 'task_lifecycle',
    outcome,
    reasonCode,
    subjectRef: { kind: subjectKind, id: subjectId },
    detail,
  }
}

export interface ReuseOutcome {
  logicalRun: LogicalRunLike
  attempt: AttemptLike | null
  reused: boolean
}

/**
 * 按 idempotencyKey 裁决是否允许新建 attempt。
 * @param existing 同键既有 LogicalRun（无则 undefined）
 * @param candidate 候选 attempt（新建场景携带；复用场景可为 null）
 */
export function reuseLogicalRun(existing: LogicalRunLike | undefined, candidate: AttemptLike | null): RuleResult<ReuseOutcome> {
  if (!existing) {
    const fresh: LogicalRunLike = {
      id: candidate?.logicalRunId ?? '',
      taskKey: '',
      trackId: '',
      status: 'settling',
      idempotencyKey: '',
      attemptIds: candidate ? [candidate.id] : [],
    }
    return passRule({ logicalRun: fresh, attempt: candidate, reused: false })
  }

  if (existing.status === 'settling') {
    return failRule(
      'LOGICAL_RUN_STILL_RUNNING',
      { logicalRun: existing, attempt: null, reused: true },
      audit('denied', 'LOGICAL_RUN_STILL_RUNNING', 'logicalRun', existing.id, '在途 logicalRun 被复用，不调 Provider'),
    )
  }
  if (existing.status === 'completed') {
    return failRule(
      'LOGICAL_RUN_ALREADY_COMPLETED',
      { logicalRun: existing, attempt: null, reused: true },
      audit('denied', 'LOGICAL_RUN_ALREADY_COMPLETED', 'logicalRun', existing.id, '已完成 logicalRun 被复用，不新建 attempt、不二次结算'),
    )
  }
  // failed / cancelled 终态：允许新 logical 尝试（新 attempt），不二次结算旧结果。
  return passRule({ logicalRun: existing, attempt: candidate, reused: false })
}

/** 持久化不可用：不启动子任务，记 RUN_PROCESS_LOST（G15）。 */
export function persistenceLost(runId: string): RuleResult<{ runLost: boolean }> {
  return failRule(
    'RUN_PROCESS_LOST',
    { runLost: true },
    { eventType: 'task_lifecycle', outcome: 'failed', reasonCode: 'RUN_PROCESS_LOST', subjectRef: { kind: 'logicalRun', id: runId }, detail: '持久化不可用，不启动子任务' },
  )
}

/** 同 attemptId + 幂等键去重（重试不重复建 attempt）。 */
export function dedupAttempt(existing: AttemptLike[], attempt: AttemptLike): { attempts: AttemptLike[]; duplicate: boolean } {
  const duplicate = existing.some((a) => a.id === attempt.id)
  if (duplicate) {
    return { attempts: existing.map((a => ({ ...a }))), duplicate: true }
  }
  return { attempts: [...existing.map((a) => ({ ...a })), { ...attempt }], duplicate: false }
}

export interface CancelPropagation {
  canceledTaskKeys: string[]
  canceledLogicalRunIds: string[]
  canceledAttemptIds: string[]
  retainedTaskKeys: string[]
}

/**
 * 取消向下传播：在途子任务取消，已成功子任务结果保留；取消事件逐链留痕。
 * 返回新任务集合与取消清单；被取消任务标记 cancelledOutcome（Task 状态闭集不含 cancelled，
 * 终态以 LogicalRun/Attempt cancelled 表达，见 §5.10.3）。
 */
export function propagateCancel(
  tasks: TaskLike[],
  activeLogicalRuns: LogicalRunLike[],
  activeAttempts: AttemptLike[],
  reasonCode: 'RUN_CANCELLED' | 'USER_REQUEST' | 'SESSION_CLOSED' | 'RESOURCE_RECLAIMED',
): RuleResult<CancelPropagation> {
  const active = new Set(['queued', 'blocked', 'dispatch'])
  const retained: string[] = []
  const canceledTaskKeys: string[] = []
  const canceledLogicalRunIds: string[] = []
  const canceledAttemptIds: string[] = []

  for (const task of tasks) {
    if (task.status === 'completed') {
      retained.push(task.taskKey)
    } else if (active.has(task.status)) {
      canceledTaskKeys.push(task.taskKey)
    }
  }
  for (const run of activeLogicalRuns) {
    canceledLogicalRunIds.push(run.id)
  }
  for (const attempt of activeAttempts) {
    canceledAttemptIds.push(attempt.id)
  }

  const audit: AuditInput = {
    eventType: 'task_lifecycle',
    outcome: 'cancelled',
    reasonCode,
    subjectRef: null,
    detail: `取消传播：${canceledTaskKeys.length} 个在途任务，${retained.length} 个已成功任务保留`,
  }

  return passRule(
    { canceledTaskKeys, canceledLogicalRunIds, canceledAttemptIds, retainedTaskKeys: retained },
    audit,
  )
}
