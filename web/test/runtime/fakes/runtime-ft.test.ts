/**
 * PR3 主归属 FT：Fake Runtime 执行/事件流（FT-A09/A10/A11/A12/A13/A14/A15）。
 * 真实驱动 fakes/runtime.ts 脚本化事件流，断言规格期望与契约 Error 信封。
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { makeWorld, makeProfile, makeRunInput, type FakeWorld } from '../../../src/runtime/fakes/scenario/common.js'
import type { RunEvent } from '../../../src/runtime/fakes/types.js'
import type { RunScript } from '../../../src/runtime/fakes/runtime.js'
import { FakeRuntimeError } from '../../../src/runtime/fakes/errors.js'

const anchor = { kind: 'learning' as const, workspaceId: 'ws_001', qaRecordId: 'qa_001' }

function script(events: RunScript['events'], terminal: RunScript['terminal'], deferredSeqs: number[] = [], bufferLimit?: number): RunScript {
  return { events, terminal, deferredSeqs, bufferLimit }
}

function ev(seq: number, kind: RunEvent['kind'], payloadRef: RunEvent['payloadRef']): RunScript['events'][number]['event'] {
  return {
    seq,
    profileHash: '',
    chainKind: 'runtime_learning',
    kind,
    anchor,
    ownerMode: 'runtime_native',
    accountRef: 'acct_ref_00000001',
    payloadRef,
  }
}

async function collect(world: FakeWorld, runId: string, afterSeq?: number): Promise<{ events: RunEvent[]; err: { code: string; retriable: boolean } | null }> {
  const events: RunEvent[] = []
  let err: { code: string; retriable: boolean } | null = null
  try {
    for await (const e of world.runtime.subscribeRunEvents(runId, afterSeq)) {
      events.push(e)
    }
  } catch (ex) {
    assert.ok(ex instanceof FakeRuntimeError, '流终止必须抛受控 FakeRuntimeError')
    err = { code: ex.envelope.code, retriable: ex.envelope.retriable }
  }
  return { events, err }
}

function startSeeded(world: FakeWorld, sc: RunScript, budgetOverride?: Partial<{ maxOutputBytes: number; maxTurns: number }>) {
  const profile = makeProfile({ budget: { maxTurns: 12, maxOutputBytes: 1_000_000, ...budgetOverride } })
  world.runtime.seedScript(profile.profileHash, sc)
  const input = makeRunInput(profile, 'prompt-runtime')
  const handle = world.runtime.startRun(profile, input)
  assert.ok(handle.ok, `startRun 应成功: ${handle.ok ? '' : handle.error.code}`)
  return handle.value
}

test('FT-A09 事件流超时：RUN_TIMEOUT，保持当前 owner 不自动切换', async () => {
  const world = makeWorld()
  const handle = startSeeded(world, script([
    { event: ev(1, 'chat_turn', { kind: 'task', ref: 'task_a' }), bytes: 128 },
  ], { kind: 'timed_out', code: 'RUN_TIMEOUT' }))
  const { events, err } = await collect(world, handle.runId)
  assert.equal(events.length, 1)
  assert.ok(err)
  assert.equal(err?.code, 'RUN_TIMEOUT')
  assert.equal(err?.retriable, false)
  // 保持当前 owner：不自动切换账号/Adapter。
  const refs = world.runtime.listAccountRefs()
  assert.ok(refs.ok)
  assert.equal(refs.value[0].accountRef, 'acct_ref_00000001')
  assert.ok(world.audit.events().some((a) => a.reasonCode === 'RUN_TIMEOUT'))
})

test('FT-A10 显式取消：RUN_CANCELLED，终态回收子进程', async () => {
  const world = makeWorld()
  const handle = startSeeded(world, script([
    { event: ev(1, 'chat_turn', { kind: 'task', ref: 'task_b' }), bytes: 128 },
  ], { kind: 'completed' }))
  const ack = world.runtime.cancelRun(handle.runId, 'USER_REQUEST')
  assert.ok(ack.ok)
  assert.equal(ack.value.acknowledged, true)
  assert.equal(ack.value.recycled, true)
  assert.equal(ack.value.reasonCode, 'USER_REQUEST')
  assert.equal(ack.value.runId, handle.runId)
  assert.ok(world.audit.events().some((a) => a.reasonCode === 'RUN_CANCELLED' && a.outcome === 'cancelled'))
  // 取消后再订阅：终态终止，不再投递新事件。
  const { events, err } = await collect(world, handle.runId)
  assert.equal(events.length, 1)
  assert.ok(err)
  assert.equal(err?.code, 'RUN_CANCELLED')
})

test('FT-A11 进程丢失 / 重启：RUN_PROCESS_LOST，转人工确认不自动续跑', async () => {
  const world = makeWorld()
  const handle = startSeeded(world, script([
    { event: ev(1, 'chat_turn', { kind: 'task', ref: 'task_c' }), bytes: 128 },
  ], { kind: 'lost', code: 'RUN_PROCESS_LOST' }))
  const { events, err } = await collect(world, handle.runId)
  assert.equal(events.length, 1)
  assert.ok(err)
  assert.equal(err?.code, 'RUN_PROCESS_LOST')
  assert.equal(err?.retriable, false)
  // 不存在 / 已回收 run 的订阅同样受控拒绝。
  const gone = await collect(world, 'run_deadbeef00')
  assert.ok(gone.err)
  assert.equal(gone.err?.code, 'RUN_PROCESS_LOST')
})

test('FT-A12 乱序事件：待序缓冲，缺口未补齐前不提前结算、不补造缺失事件', async () => {
  const world = makeWorld()
  const handle = startSeeded(world, script([
    { event: ev(1, 'chat_turn', { kind: 'task', ref: 'task_d1' }), bytes: 128 },
    { event: ev(3, 'chat_turn', { kind: 'task', ref: 'task_d3' }), bytes: 128 },
  ], { kind: 'completed' }, [2]))
  const { events, err } = await collect(world, handle.runId)
  // 缺口 seq=2 未补齐：只回流 seq=1，seq=3 不提前吐出。
  assert.deepEqual(events.map((e) => e.seq), [1])
  assert.equal(err, null)
  const seqs = events.map((e) => e.seq)
  for (let i = 1; i < seqs.length; i += 1) {
    assert.ok(seqs[i] > seqs[i - 1], '回流序列必须单调递增')
  }
  // 带 afterSeq 续读：缺口仍在，seq=3 依旧不补造。
  const resumed = await collect(world, handle.runId, 1)
  assert.deepEqual(resumed.events.map((e) => e.seq), [])
})

test('FT-A13 输出超 maxOutputBytes：OUTPUT_TOO_LARGE，终止当前 run', async () => {
  const world = makeWorld()
  const handle = startSeeded(world, script([
    { event: ev(1, 'chat_turn', { kind: 'task', ref: 'task_e' }), bytes: 200_000 },
  ], { kind: 'completed' }), { maxOutputBytes: 100_000 })
  const { err } = await collect(world, handle.runId)
  assert.ok(err)
  assert.equal(err?.code, 'OUTPUT_TOO_LARGE')
  assert.equal(err?.retriable, false)
  assert.ok(world.audit.events().some((a) => a.reasonCode === 'OUTPUT_TOO_LARGE' && a.outcome === 'blocked'))
})

test('FT-A14 重启前事件流续接：afterSeq 游标回放一致性，不重放已确认事件；背压暂停/零丢小事件；已回收游标显式错误', async () => {
  // map 短标签：待序缓冲回放一致性，afterSeq 不重放已确认事件。
  const world = makeWorld()
  const handle = startSeeded(world, script([
    { event: ev(1, 'chat_turn', { kind: 'task', ref: 'task_f1' }), bytes: 128 },
    { event: ev(2, 'chat_turn', { kind: 'task', ref: 'task_f2' }), bytes: 128 },
  ], { kind: 'completed' }))
  // 重启续接：已确认 seq=1，带 afterSeq=1 续读，只回放未确认的 seq=2，不重放 seq=1。
  const resumed = await collect(world, handle.runId, 1)
  assert.deepEqual(resumed.events.map((e) => e.seq), [2])
  // 不重放：再读 afterSeq=2 无事件。
  const tail = await collect(world, handle.runId, 2)
  assert.equal(tail.events.length, 0)

  // §9.3 背压：有界缓冲达上限暂停产出；已合法入队的小事件不丢弃；排空后继续按序产出。
  const bp = makeWorld()
  const hBp = startSeeded(bp, script([
    { event: ev(1, 'chat_turn', { kind: 'task', ref: 'task_b1' }), bytes: 128 },
    { event: ev(2, 'chat_turn', { kind: 'task', ref: 'task_b2' }), bytes: 128 },
    { event: ev(3, 'chat_turn', { kind: 'task', ref: 'task_b3' }), bytes: 128 },
  ], { kind: 'completed' }, [], 2))
  const pausedDesc = bp.runtime.describeRun(hBp.runId)
  assert.ok(pausedDesc)
  assert.equal(pausedDesc.paused, true)
  assert.equal(pausedDesc.pendingBuffer, 2)
  assert.deepEqual(pausedDesc.events, [1, 2])
  // 排空已缓冲事件后，泵恢复产出，第三条小事件零丢失、按序拿到。
  const drained = await collect(bp, hBp.runId)
  assert.deepEqual(drained.events.map((e) => e.seq), [1, 2])
  const pump = bp.runtime.pumpRun(hBp.runId)
  assert.ok(pump.ok)
  assert.equal(pump.value.paused, false)
  const after = await collect(bp, hBp.runId)
  assert.deepEqual(after.events.map((e) => e.seq), [3])

  // §9.3 afterSeq 已回收：游标指向已回收水位以下 → 显式受控错误，不静默从头重放。
  const recycled = bp.runtime.recycleBefore(hBp.runId, 2)
  assert.ok(recycled.ok)
  const recycledRead = await collect(bp, hBp.runId, 1)
  assert.ok(recycledRead.err)
  assert.equal(recycledRead.err.code, 'SEQ_CONFLICT')
  // 指向 live run 上明确不存在的未来/非法序号：同样显式错误，不假装正常 EOF。
  const invalid = await collect(bp, hBp.runId, 99)
  assert.ok(invalid.err)
  assert.equal(invalid.err.code, 'SEQ_CONFLICT')
})

test('FT-A15 事件流快照与回放一致性：同种子两次回放事件哈希与序列一致', async () => {
  const sc = script([
    { event: ev(1, 'chat_turn', { kind: 'task', ref: 'task_g1' }), bytes: 128 },
    { event: ev(2, 'chat_turn', { kind: 'task', ref: 'task_g2' }), bytes: 128 },
  ], { kind: 'completed' })
  const w1 = makeWorld()
  const h1 = startSeeded(w1, sc)
  const r1 = await collect(w1, h1.runId)
  const w2 = makeWorld()
  const h2 = startSeeded(w2, sc)
  const r2 = await collect(w2, h2.runId)
  assert.deepEqual(r1.events.map((e) => e.seq), r2.events.map((e) => e.seq))
  assert.deepEqual(r1.events.map((e) => e.kind), r2.events.map((e) => e.kind))
  assert.deepEqual(r1.events.map((e) => e.sourceHash), r2.events.map((e) => e.sourceHash))

  // §9.3 afterSeq 已回收：回收后游标指向已回收事件 → 显式受控错误，不静默重放。
  const w3 = makeWorld()
  const h3 = startSeeded(w3, sc)
  w3.runtime.recycleBefore(h3.runId, 1)
  const recycled = await collect(w3, h3.runId, 0)
  assert.ok(recycled.err)
  assert.equal(recycled.err.code, 'SEQ_CONFLICT')
})
