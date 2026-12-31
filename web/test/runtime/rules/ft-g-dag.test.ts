import test from 'node:test'
import assert from 'node:assert/strict'
import {
  validateTrack,
  evaluateTaskDependencies,
  effectiveWaitBudget,
  transitionTask,
  reuseLogicalRun,
  dedupAttempt,
  DEFAULT_DEPENDS_ON_MS,
  propagateCancel,
  persistenceLost,
  injectProvenance,
  isFullyCompleted,
  type TaskLike,
  type LogicalRunLike,
  type AttemptLike,
  type TrackLike,
} from '../../../src/runtime/rules/dag/index.js'
import { deepFreeze } from '../../../src/runtime/rules/route/result.js'
import { resolveRoute } from '../../../src/runtime/rules/route/routing.js'
import type { ProvenanceRecord } from '../../../src/runtime/rules/dag/types.js'

const mkTask = (over: Partial<TaskLike> = {}): TaskLike => ({
  id: 'task-1', taskKey: 'task_1', role: 'executor', dependsOn: [], status: 'queued', ...over,
})

function trackOf(tasks: TaskLike[]): TrackLike {
  return { id: 'trk_1', title: 't', status: 'queued', tasks }
}

test('FT-G01 walkthrough 完整通过：DAG 编排全链路规则放行', () => {
  const upstream = mkTask({ id: 'task-a', taskKey: 'task_a', status: 'completed' })
  const down = mkTask({ id: 'task-b', taskKey: 'task_b', dependsOn: ['task_a'], status: 'queued' })
  const v = validateTrack(trackOf([upstream, down]))
  assert.equal(v.ok, true)

  const byKey = new Map([[upstream.taskKey, upstream], [down.taskKey, down]])
  const prov = new Map<string, ProvenanceRecord>([['task_a', { evidenceHash: 'sha256:' + 'e'.repeat(64), runId: 'run_a', status: 'completed' }]])
  const ev = evaluateTaskDependencies(down, byKey, prov, { totalMs: 600_000 }, 10_000)
  assert.equal(ev.ok, true)
  assert.equal(ev.state.ready, true)

  const dispatched = transitionTask(down, 'dispatch')
  assert.equal(dispatched.ok, true)
  const done = transitionTask(dispatched.state.task, 'completed')
  assert.equal(done.ok, true)
  assert.equal(done.state.task.status, 'completed')
})

test('FT-G02 依赖未就绪：DEPENDENCY_NOT_FOUND', () => {
  const down = mkTask({ dependsOn: ['ghost_key'] })
  const byKey = new Map<string, TaskLike>()
  const ev = evaluateTaskDependencies(deepFreeze(down), byKey, new Map(), {}, 0)
  assert.equal(ev.ok, false)
  assert.equal(ev.code, 'DEPENDENCY_NOT_FOUND')
  assert.equal(ev.audit?.outcome, 'denied')
})

test('FT-G03 依赖失败：DEPENDENCY_FAILED', () => {
  const upstream = mkTask({ id: 'task-a', taskKey: 'task_a', status: 'failed' })
  const down = mkTask({ dependsOn: ['task_a'] })
  const byKey = new Map([['task_a', upstream]])
  const ev = evaluateTaskDependencies(deepFreeze(down), byKey, new Map(), {}, 0)
  assert.equal(ev.code, 'DEPENDENCY_FAILED')
})

test('FT-G04 上游失败不启动下游：ready=false，DEPENDENCY_FAILED', () => {
  const upstream = mkTask({ id: 'task-a', taskKey: 'task_a', status: 'partial' })
  const down = mkTask({ dependsOn: ['task_a'] })
  const byKey = new Map([['task_a', upstream]])
  const ev = evaluateTaskDependencies(deepFreeze(down), byKey, new Map(), {}, 0)
  assert.equal(ev.ok, false)
  assert.equal(ev.state.ready, false)
  assert.equal(ev.code, 'DEPENDENCY_FAILED')
})

test('FT-G05 依赖超时：DEPENDENCY_TIMEOUT，预算取 min(dependsOnMs, 剩余 totalMs)', () => {
  const upstream = mkTask({ id: 'task-a', taskKey: 'task_a', status: 'dispatch' })
  const down = mkTask({ dependsOn: ['task_a'] })
  const byKey = new Map([['task_a', upstream]])
  const budget = effectiveWaitBudget({ dependsOnMs: 120_000, totalMs: 60_000, elapsedMs: 0 })
  assert.equal(budget, 60_000)
  // dependsOnMs 省略时取 DEFAULT_DEPENDS_ON_MS = 120000，且受 totalMs 剩余预算 min 约束。
  const omitted = effectiveWaitBudget({ totalMs: 60_000, elapsedMs: 0 })
  assert.equal(omitted, 60_000)
  const defaultBudget = effectiveWaitBudget({})
  assert.equal(DEFAULT_DEPENDS_ON_MS, 120_000)
  assert.equal(defaultBudget, 120_000)
  const ev = evaluateTaskDependencies(deepFreeze(down), byKey, new Map(), { totalMs: 60_000 }, 60_001)
  assert.equal(ev.code, 'DEPENDENCY_TIMEOUT')
})

test('FT-G06 同任务键：DUPLICATE_TASK_KEY', () => {
  const a = mkTask({ id: 'task-a', taskKey: 'same_key' })
  const b = mkTask({ id: 'task-b', taskKey: 'same_key' })
  const v = validateTrack(trackOf([a, b]))
  assert.equal(v.code, 'DUPLICATE_TASK_KEY')
})

test('FT-G07 依赖规格非法：自依赖 INVALID_DEPENDENCY_SPEC', () => {
  const t = mkTask({ taskKey: 'self_key', dependsOn: ['self_key'] })
  const v = validateTrack(trackOf([t]))
  assert.equal(v.code, 'INVALID_DEPENDENCY_SPEC')
})

test('FT-G08 循环：CYCLE_DETECTED', () => {
  const a = mkTask({ id: 'task-a', taskKey: 'key_a', dependsOn: ['key_b'] })
  const b = mkTask({ id: 'task-b', taskKey: 'key_b', dependsOn: ['key_a'] })
  const v = validateTrack(trackOf([a, b]))
  assert.equal(v.code, 'CYCLE_DETECTED')
})

test('FT-G09 依赖规格闭合校验：非数组 / 键名非法 INVALID_DEPENDENCY_SPEC', () => {
  const badArray = validateTrack(trackOf([mkTask({ dependsOn: 'x' as unknown as string[] })]))
  assert.equal(badArray.code, 'INVALID_DEPENDENCY_SPEC')
  const badKey = validateTrack(trackOf([mkTask({ dependsOn: ['Bad Key!'] })]))
  assert.equal(badKey.code, 'INVALID_DEPENDENCY_SPEC')
})

test('FT-G10 logical run 仍在跑：LOGICAL_RUN_STILL_RUNNING，不调 Provider', () => {
  const existing: LogicalRunLike = { id: 'lr_1', taskKey: 'task_a', trackId: 't', status: 'settling', idempotencyKey: 'k1', attemptIds: ['att_1'] }
  const candidate: AttemptLike = { id: 'att_2', logicalRunId: 'lr_1', profileHash: 'h', status: 'pending' }
  const r = reuseLogicalRun(deepFreeze(existing), candidate)
  assert.equal(r.code, 'LOGICAL_RUN_STILL_RUNNING')
  assert.equal(r.state.attempt, null)
})

test('FT-G11 已完成：LOGICAL_RUN_ALREADY_COMPLETED，不新建 attempt、不二次结算', () => {
  const existing: LogicalRunLike = { id: 'lr_1', taskKey: 'task_a', trackId: 't', status: 'completed', idempotencyKey: 'k1', attemptIds: ['att_1'] }
  const candidate: AttemptLike = { id: 'att_2', logicalRunId: 'lr_1', profileHash: 'h', status: 'pending' }
  const r = reuseLogicalRun(deepFreeze(existing), candidate)
  assert.equal(r.code, 'LOGICAL_RUN_ALREADY_COMPLETED')
  assert.equal(r.state.attempt, null)
})

test('FT-G12 取消沿依赖链传播：RUN_CANCELLED，已成功子任务保留', () => {
  const tasks = [
    mkTask({ id: 'task-ok', taskKey: 'task_ok', status: 'completed' }),
    mkTask({ id: 'task-run', taskKey: 'task_run', status: 'dispatch' }),
  ]
  const runs: LogicalRunLike[] = [{ id: 'lr_x', taskKey: 'task_run', trackId: 't', status: 'settling', idempotencyKey: 'k', attemptIds: ['a1'] }]
  const attempts: AttemptLike[] = [{ id: 'a1', logicalRunId: 'lr_x', profileHash: 'h', status: 'pending' }]
  const r = propagateCancel(deepFreeze(tasks), runs, attempts, 'RUN_CANCELLED')
  assert.equal(r.ok, true)
  assert.deepEqual(r.state.retainedTaskKeys, ['task_ok'])
  assert.deepEqual(r.state.canceledTaskKeys, ['task_run'])
  assert.deepEqual(r.state.canceledAttemptIds, ['a1'])
  assert.equal(r.audit?.outcome, 'cancelled')
  assert.equal(r.audit?.reasonCode, 'RUN_CANCELLED')
})

test('FT-G13 终态分离：partial/timed_out 不冒充 completed', () => {
  assert.equal(isFullyCompleted('completed'), true)
  assert.equal(isFullyCompleted('partial'), false)
  assert.equal(isFullyCompleted('timed_out'), false)
  const partial = transitionTask(mkTask({ status: 'dispatch' }), 'partial')
  assert.equal(partial.state.task.status, 'partial')
  assert.equal(isFullyCompleted(partial.state.task.status), false)
})

test('FT-G14 调度上限：深度 >1 / 并发 >2 → SCHEDULE_LIMIT_EXCEEDED', () => {
  const a = mkTask({ id: 'task-a', taskKey: 'depth_a' })
  const b = mkTask({ id: 'task-b', taskKey: 'depth_b', dependsOn: ['depth_a'] })
  const c = mkTask({ id: 'task-c', taskKey: 'depth_c', dependsOn: ['depth_b'] })
  const vDepth = validateTrack(trackOf([a, b, c]))
  assert.equal(vDepth.code, 'SCHEDULE_LIMIT_EXCEEDED')

  const active = [mkTask({ id: 'task-x1', taskKey: 'con_x1' }), mkTask({ id: 'task-x2', taskKey: 'con_x2' }), mkTask({ id: 'task-x3', taskKey: 'con_x3' })]
  const vConcurrent = validateTrack(trackOf(active))
  assert.equal(vConcurrent.code, 'SCHEDULE_LIMIT_EXCEEDED')
})

test('FT-G15 持久化不可用不启动子任务：RUN_PROCESS_LOST', () => {
  const r = persistenceLost('run_lost')
  assert.equal(r.code, 'RUN_PROCESS_LOST')
  assert.equal(r.state.runLost, true)
})

test('FT-G16 路由失配：ROUTE_MISMATCH 终止 attempt', () => {
  const r = resolveRoute('executor', { adapterId: 'adapter_a' }, { adapterId: 'adapter_b', accountRef: 'acc_1', modelRef: 'm1' })
  assert.equal(r.code, 'ROUTE_MISMATCH')
  assert.equal(r.audit?.eventType, 'route_mismatch')
})

test('FT-G17 DAG 合法样本通过；未声明依赖即等待 INVALID_DEPENDENCY_SPEC', () => {
  const a = mkTask({ id: 'task-a', taskKey: 'legal_a' })
  const b = mkTask({ id: 'task-b', taskKey: 'legal_b', dependsOn: ['legal_a'] })
  const ok = validateTrack(trackOf([a, b]))
  assert.equal(ok.ok, true)

  const implicit = mkTask({ id: 'task-c', taskKey: 'legal_c', dependsOn: [], implicitWaitRefs: ['legal_a'] })
  const bad = validateTrack(trackOf([a, implicit]))
  assert.equal(bad.code, 'INVALID_DEPENDENCY_SPEC')
  assert.equal(bad.reasonCode, 'DEPENDENCY_DECLARATION_REQUIRED')
})

test('FT-G01 补充：provenance 仅在上游 completed 时注入，不原地 mutate', () => {
  const upstream = mkTask({ id: 'task-a', taskKey: 'prov_a', status: 'completed' })
  const down = mkTask({ dependsOn: ['prov_a'] })
  const byKey = new Map([['prov_a', upstream]])
  const prov = new Map<string, ProvenanceRecord>([['prov_a', { evidenceHash: 'h', runId: 'r', status: 'completed' }]])
  const { injected } = injectProvenance(deepFreeze(down), byKey, prov)
  assert.ok(injected.has('prov_a'))
  assert.equal(down.dependsOn.length, 1)
})

test('FT-G11 补充：attempt 重复去重不重复建', () => {
  const existing: AttemptLike[] = [{ id: 'a1', logicalRunId: 'l', profileHash: 'h', status: 'pending' }]
  const dup = dedupAttempt(existing, existing[0])
  assert.equal(dup.duplicate, true)
  const fresh = dedupAttempt(existing, { id: 'a2', logicalRunId: 'l', profileHash: 'h', status: 'pending' })
  assert.equal(fresh.duplicate, false)
  assert.equal(fresh.attempts.length, 2)
})
