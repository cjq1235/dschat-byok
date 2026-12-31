/**
 * Task 状态机（§6.1.1）：合法迁移闭集、终态闭合、partial/timed_out 不得冒充 completed。
 * 纯函数：返回新 TaskLike，不 mutate 入参。
 */
import type { TaskStatus } from '../../contracts/enums.js'
import type { RuleResult, AuditInput } from '../route/result.js'
import { failRule, passRule } from '../route/result.js'
import type { TaskLike } from './types.js'

/** 合法迁移闭集（§6.1.1）。 */
const TRANSITIONS: Record<TaskStatus, readonly TaskStatus[]> = {
  queued: ['blocked', 'dispatch', 'failed', 'skipped', 'held'],
  blocked: ['dispatch', 'failed', 'skipped'],
  dispatch: ['completed', 'partial', 'timed_out', 'failed'],
  completed: [],
  partial: [],
  timed_out: [],
  failed: [],
  skipped: [],
  held: [],
}

/** 合法终态（§6.1.1）。 */
export const TERMINAL_TASK_STATES: ReadonlySet<TaskStatus> = new Set(['completed', 'partial', 'timed_out', 'failed', 'skipped', 'held'])

export function isTerminalTask(status: TaskStatus): boolean {
  return TERMINAL_TASK_STATES.has(status)
}

/** 终态分离：只有 completed 算全部成功；partial/timed_out 不得冒充 completed。 */
export function isFullyCompleted(status: TaskStatus): boolean {
  return status === 'completed'
}

function audit(taskKey: string, outcome: 'success' | 'denied', detail: string): AuditInput {
  return {
    eventType: 'task_lifecycle',
    outcome,
    reasonCode: null,
    subjectRef: { kind: 'task', id: taskKey },
    detail,
  }
}

export interface TransitionResult {
  task: TaskLike
  legal: boolean
}

/**
 * 尝试迁移任务状态。非法迁移拒绝，状态保持不变；审计留痕。
 * 非法迁移不占用 §5.9.3 契约错误码闭集（reasonCode 为本地原因码 ILLEGAL_TRANSITION）。
 */
export function transitionTask(current: TaskLike, to: TaskStatus, reason?: string): RuleResult<TransitionResult> {
  if (current.status === to) {
    return passRule({ task: current, legal: true })
  }
  const allowed = TRANSITIONS[current.status]
  if (!allowed.includes(to)) {
    const next: TaskLike = { ...current }
    return failRule(
      null,
      { task: next, legal: false },
      audit(current.taskKey, 'denied', `非法迁移 ${current.status} → ${to}${reason ? `（${reason}）` : ''}`),
      'ILLEGAL_TRANSITION',
    )
  }
  const next: TaskLike = { ...current, status: to }
  return passRule({ task: next, legal: true }, audit(current.taskKey, 'success', `迁移 ${current.status} → ${to}`))
}
