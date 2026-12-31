/**
 * 依赖解析与 fail-closed 规则（§6.1.2）：存在性 / 上游终态 / 等待超时 / provenance 注入。
 * 纯函数：不 mutate 入参；不自行推断上游结论。
 */
import type { ErrorCode } from '../../contracts/codes.js'
import type { RuleResult, AuditInput } from '../route/result.js'
import { failRule, passRule } from '../route/result.js'
import type { ProvenanceRecord, TaskLike, TimeoutContext } from './types.js'

export const DEFAULT_DEPENDS_ON_MS = 120_000

const NON_SUCCESS_UPSTREAM = new Set(['failed', 'partial', 'timed_out', 'skipped'])

/** 有效等待预算 = min(dependsOnMs 默认 120000, totalMs 剩余预算)。 */
export function effectiveWaitBudget(ctx: TimeoutContext): number {
  const dependsOnMs = ctx.dependsOnMs ?? DEFAULT_DEPENDS_ON_MS
  const remaining = ctx.totalMs === undefined ? Infinity : Math.max(0, ctx.totalMs - (ctx.elapsedMs ?? 0))
  return Math.min(dependsOnMs, Number.isFinite(remaining) ? remaining : Infinity)
}

function audit(code: ErrorCode, taskKey: string, detail: string, outcome: 'denied' | 'failed'): AuditInput {
  return {
    eventType: 'task_lifecycle',
    outcome,
    reasonCode: code,
    subjectRef: { kind: 'task', id: taskKey },
    detail,
  }
}

export interface DependencyEvaluation {
  ready: boolean
  missingDeps: string[]
  failedDeps: string[]
  timedOutDeps: string[]
}

/**
 * 评估任务依赖是否满足派发前置。
 * @param waitingMs 当前任务等待上游已流逝 ms
 */
export function evaluateTaskDependencies(
  task: TaskLike,
  tasksById: Map<string, TaskLike>,
  provenance: Map<string, ProvenanceRecord>,
  ctx: TimeoutContext,
  waitingMs: number,
): RuleResult<DependencyEvaluation> {
  const missing: string[] = []
  const failed: string[] = []
  const timedOut: string[] = []
  const result: DependencyEvaluation = { ready: false, missingDeps: [], failedDeps: [], timedOutDeps: [] }

  for (const dep of task.dependsOn) {
    const upstream = tasksById.get(dep)
    if (!upstream) {
      missing.push(dep)
      continue
    }
    if (NON_SUCCESS_UPSTREAM.has(upstream.status)) {
      failed.push(dep)
      continue
    }
    if (upstream.status !== 'completed') {
      const budget = effectiveWaitBudget(ctx)
      if (waitingMs > budget) {
        timedOut.push(dep)
      }
    }
  }

  result.missingDeps = [...missing]
  result.failedDeps = [...failed]
  result.timedOutDeps = [...timedOut]

  if (missing.length > 0) {
    return failRule('DEPENDENCY_NOT_FOUND', result, audit('DEPENDENCY_NOT_FOUND', task.taskKey, `上游缺失: ${missing.join(', ')}`, 'denied'))
  }
  if (failed.length > 0) {
    return failRule('DEPENDENCY_FAILED', result, audit('DEPENDENCY_FAILED', task.taskKey, `上游失败/空结果: ${failed.join(', ')}`, 'failed'))
  }
  if (timedOut.length > 0) {
    return failRule('DEPENDENCY_TIMEOUT', result, audit('DEPENDENCY_TIMEOUT', task.taskKey, `依赖等待超时: ${timedOut.join(', ')}`, 'failed'))
  }

  // provenance 完整性：durable completed 上游结果须携带 evidenceHash/runId 才可注入。
  for (const dep of task.dependsOn) {
    const prov = provenance.get(dep)
    if (!prov || !prov.evidenceHash || !prov.runId) {
      failed.push(dep)
      return failRule('DEPENDENCY_FAILED', { ...result, failedDeps: [...failed] }, audit('DEPENDENCY_FAILED', task.taskKey, `上游未 durable 完成，provenance 缺失: ${dep}`, 'failed'))
    }
  }

  result.ready = true
  return passRule(result)
}

/**
 * 仅在全部上游 completed 且 provenance 完整时，向下游注入上游 provenance 快照（新对象）。
 */
export function injectProvenance<T extends TaskLike>(
  task: T,
  tasksById: Map<string, TaskLike>,
  provenance: Map<string, ProvenanceRecord>,
): { task: T; injected: Map<string, ProvenanceRecord> } {
  const injected = new Map<string, ProvenanceRecord>()
  for (const dep of task.dependsOn) {
    const upstream = tasksById.get(dep)
    const prov = provenance.get(dep)
    if (upstream?.status === 'completed' && prov) {
      injected.set(dep, { ...prov })
    }
  }
  return { task: { ...task }, injected }
}
