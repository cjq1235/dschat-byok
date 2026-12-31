/**
 * DAG 静态校验（§6.1.2 fail-closed）：
 * 重复键 / 依赖规格 / 自依赖 / 依赖存在性 / 间接环 / 深度并发上界 / 未声明依赖即等待。
 * 纯函数：不 mutate 入参，返回新任务集合。
 */
import type { ErrorCode } from '../../contracts/codes.js'
import type { RuleResult, AuditInput } from '../route/result.js'
import { failRule, passRule } from '../route/result.js'
import type { TaskLike, TrackLike } from './types.js'

export const TASK_KEY_RE = /^[a-z0-9][a-z0-9_-]{1,40}$/

/** P0 上界（§6.1.2）：DAG 深度 ≤1，并发在途任务 ≤2。 */
export const MAX_DAG_DEPTH = 1
export const MAX_CONCURRENT = 2

/** 非终结在途状态。 */
const ACTIVE_STATES = new Set(['queued', 'blocked', 'dispatch'])

export function taskKeyOk(key: string): boolean {
  return typeof key === 'string' && TASK_KEY_RE.test(key)
}

function auditFor(code: ErrorCode, taskKey: string | null, detail: string, outcome: 'denied' | 'failed'): AuditInput {
  return {
    eventType: code === 'CYCLE_DETECTED' || code === 'DUPLICATE_TASK_KEY' || code === 'INVALID_DEPENDENCY_SPEC' ? 'track_lifecycle' : 'task_lifecycle',
    outcome,
    reasonCode: code,
    subjectRef: taskKey ? { kind: 'task', id: taskKey } : null,
    detail,
  }
}

/** 自依赖检测。 */
function selfDepends(task: TaskLike): boolean {
  return task.dependsOn.includes(task.taskKey)
}

/** 环检测（DFS 三色染色）。 */
export function hasCycle(tasks: TaskLike[]): boolean {
  const byKey = new Map(tasks.map((t) => [t.taskKey, t]))
  const state = new Map<string, 1 | 2>() // 1=gray 2=black

  const dfs = (key: string): boolean => {
    const cur = state.get(key)
    if (cur === 1) {return true}
    if (cur === 2) {return false}
    const task = byKey.get(key)
    if (!task) {return false}
    state.set(key, 1)
    for (const dep of task.dependsOn) {
      if (byKey.has(dep) && dfs(dep)) {return true}
    }
    state.set(key, 2)
    return false
  }

  for (const t of tasks) {
    if (dfs(t.taskKey)) {return true}
  }
  return false
}

/** DAG 最大边数深度（无环前提下）。 */
export function maxDepth(tasks: TaskLike[]): number {
  const byKey = new Map(tasks.map((t) => [t.taskKey, t]))
  const memo = new Map<string, number>()
  const depth = (key: string, stack: Set<string>): number => {
    if (memo.has(key)) {return memo.get(key) ?? 0}
    if (stack.has(key)) {return 0}
    const task = byKey.get(key)
    if (!task) {return 0}
    stack.add(key)
    let d = 0
    for (const dep of task.dependsOn) {
      if (byKey.has(dep)) {d = Math.max(d, depth(dep, stack) + 1)}
    }
    stack.delete(key)
    memo.set(key, d)
    return d
  }
  return Math.max(0, ...tasks.map((t) => depth(t.taskKey, new Set())))
}

function activeCount(tasks: TaskLike[]): number {
  return tasks.filter((t) => ACTIVE_STATES.has(t.status)).length
}

/**
 * 校验整条 Track。返回首个命中的失败码（fail-closed）；通过时返回新任务数组拷贝。
 * 检查顺序：重复键 → 规格形态（非数组/键名非法）→ 自依赖 → 未声明等待 → 依赖存在性 → 环 → 深度/并发。
 */
export function validateTrack(track: TrackLike): RuleResult<TrackLike> {
  const tasks = track.tasks.map((t) => ({ ...t, dependsOn: [...t.dependsOn], implicitWaitRefs: t.implicitWaitRefs ? [...t.implicitWaitRefs] : undefined }))

  // 1. 重复 taskKey
  const seen = new Set<string>()
  for (const t of tasks) {
    if (seen.has(t.taskKey)) {
      const audit = auditFor('DUPLICATE_TASK_KEY', t.taskKey, `重复 taskKey: ${t.taskKey}`, 'failed')
      return failRule('DUPLICATE_TASK_KEY', { ...track, tasks }, audit)
    }
    seen.add(t.taskKey)
  }

  // 2. 依赖规格形态：dependsOn 必须是字符串数组，键名符合正则
  for (const t of tasks) {
    if (!Array.isArray(t.dependsOn)) {
      const audit = auditFor('INVALID_DEPENDENCY_SPEC', t.taskKey, 'dependsOn 非数组', 'failed')
      return failRule('INVALID_DEPENDENCY_SPEC', { ...track, tasks }, audit, 'DEPENDENCY_DECLARATION_REQUIRED')
    }
    for (const dep of t.dependsOn) {
      if (typeof dep !== 'string' || !taskKeyOk(dep)) {
        const audit = auditFor('INVALID_DEPENDENCY_SPEC', t.taskKey, `依赖键名非法: ${String(dep)}`, 'failed')
        return failRule('INVALID_DEPENDENCY_SPEC', { ...track, tasks }, audit, 'DEPENDENCY_DECLARATION_REQUIRED')
      }
    }
    if (!taskKeyOk(t.taskKey)) {
      const audit = auditFor('INVALID_DEPENDENCY_SPEC', t.taskKey, `taskKey 正则不符: ${t.taskKey}`, 'failed')
      return failRule('INVALID_DEPENDENCY_SPEC', { ...track, tasks }, audit, 'DEPENDENCY_DECLARATION_REQUIRED')
    }
  }

  // 3. 自依赖
  for (const t of tasks) {
    if (selfDepends(t)) {
      const audit = auditFor('INVALID_DEPENDENCY_SPEC', t.taskKey, '任务依赖自身', 'failed')
      return failRule('INVALID_DEPENDENCY_SPEC', { ...track, tasks }, audit)
    }
  }

  // 4. 未声明依赖即等待（自然语言隐含引用未进 dependsOn）
  for (const t of tasks) {
    for (const ref of t.implicitWaitRefs ?? []) {
      if (!t.dependsOn.includes(ref)) {
        const audit = auditFor('INVALID_DEPENDENCY_SPEC', t.taskKey, `隐含等待未声明为依赖: ${ref}`, 'failed')
        return failRule('INVALID_DEPENDENCY_SPEC', { ...track, tasks }, audit, 'DEPENDENCY_DECLARATION_REQUIRED')
      }
    }
  }

  const byKey = new Set(tasks.map((t) => t.taskKey))

  // 5. 依赖存在性
  for (const t of tasks) {
    for (const dep of t.dependsOn) {
      if (!byKey.has(dep)) {
        const audit = auditFor('DEPENDENCY_NOT_FOUND', t.taskKey, `依赖任务不存在: ${dep}`, 'denied')
        return failRule('DEPENDENCY_NOT_FOUND', { ...track, tasks }, audit)
      }
    }
  }

  // 6. 间接环
  if (hasCycle(tasks)) {
    const audit = auditFor('CYCLE_DETECTED', null, '依赖图存在环', 'failed')
    return failRule('CYCLE_DETECTED', { ...track, tasks }, audit)
  }

  // 7. 深度 / 并发上界
  if (maxDepth(tasks) > MAX_DAG_DEPTH) {
    const audit = auditFor('SCHEDULE_LIMIT_EXCEEDED', null, `DAG 深度超界（上界 ${MAX_DAG_DEPTH}）`, 'failed')
    return failRule('SCHEDULE_LIMIT_EXCEEDED', { ...track, tasks }, audit)
  }
  if (activeCount(tasks) > MAX_CONCURRENT) {
    const audit = auditFor('SCHEDULE_LIMIT_EXCEEDED', null, `并发在途超界（上界 ${MAX_CONCURRENT}）`, 'failed')
    return failRule('SCHEDULE_LIMIT_EXCEEDED', { ...track, tasks }, audit)
  }

  return passRule({ ...track, tasks })
}
