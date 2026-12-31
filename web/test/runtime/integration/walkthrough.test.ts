/**
 * L2 主链路 walkthrough 集成测试：DAG reader→executor 串行 → Evidence 归集 → Checkpoint 封口 →
 * 显式卡直入 + AI 卡收件箱批量放行。断言 §4 主链路口径与双向 trace。
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { makeWorld } from '../../../src/runtime/fakes/scenario/common.js'
import { runWalkthrough } from '../../../src/runtime/fakes/scenario/walkthrough.js'
import { hashCanonical } from '../../../src/runtime/fakes/clock.js'

test('L2 主链路：两任务 completed、provenance 注入、证据哈希可复算、检查点封口、卡片准入与 trace 双向可追溯', async () => {
  const world = makeWorld()
  const r = await runWalkthrough(world)

  // 两任务终态 completed，依赖 provenance 注入下游。
  assert.deepEqual(r.track.tasks.map((t) => t.status), ['completed', 'completed'])
  const reader = r.track.tasks[0]
  const executor = r.track.tasks[1]
  assert.ok(executor.provenance)
  assert.equal(executor.provenance?.runId, reader.runId)
  assert.equal(executor.provenance?.status, 'completed')
  assert.equal(executor.provenance?.evidenceHash, hashCanonical({ runId: reader.runId }))

  // Evidence 含 text/view 块与完整 webSources（无 userinfo），哈希可复算。
  assert.equal(r.evidence.content.length, 2)
  assert.ok(r.evidence.content.some((c) => c.type === 'text'))
  assert.ok(r.evidence.content.some((c) => c.type === 'view'))
  for (const src of r.evidence.webSources) {
    assert.ok(/^https?:\/\//.test(src.url))
    assert.ok(!src.url.includes('@'))
  }
  const recomputed = hashCanonical({ eventIds: r.evidence.eventIds, content: ['text', 'view'], webSources: r.evidence.webSources })
  assert.equal(r.evidence.evidenceHash, recomputed)

  // Checkpoint passed + teachable + 封口。
  assert.equal(r.checkpoint.gateStatus, 'passed')
  assert.equal(r.checkpoint.teachable, true)
  assert.notEqual(r.checkpoint.sealedAt, null)

  // 显式卡 admitted；AI 卡两阶段：先 pending（此阶段复习队列/同步包不含该卡），批量整批提交后 admitted。
  assert.equal(r.explicitAdmission.decision, 'admitted')
  assert.equal(r.inboxBatch.stages.pending.batchState, 'pending')
  assert.deepEqual(r.inboxBatch.stages.pending.pendingIds, ['draft_ai_01'])
  assert.deepEqual(r.inboxBatch.stages.pending.admittedIds, [])
  assert.equal(r.inboxBatch.stages.pending.inReviewQueue, false)
  assert.equal(r.inboxBatch.batchDecision, 'admitted')
  assert.equal(r.inboxBatch.batchState, 'admitted')
  assert.deepEqual(r.inboxBatch.admittedIds, ['draft_ai_01'])
  assert.deepEqual(r.inboxBatch.items, [{ draftId: 'draft_ai_01', decision: 'admitted', status: 'admitted' }])

  // 事件按 runId 分组回流：reader / executor 两个 run 均有事件，(runId, seq) 唯一且各组从 1 递增。
  const byRun = new Map<string, number[]>()
  for (const ev of r.events) {
    const list = byRun.get(ev.runId) ?? []
    list.push(ev.seq)
    byRun.set(ev.runId, list)
  }
  assert.equal(byRun.size, 2)
  for (const [runId, seqs] of byRun) {
    assert.deepEqual(seqs, [...seqs].sort((a, b) => a - b))
    assert.equal(seqs[0], 1)
    const seen = new Set(seqs)
    assert.equal(seen.size, seqs.length, `${runId} 内 (runId, seq) 唯一`)
  }

  // trace 双向可追溯：track→task→run→event→evidence→draft→admission。
  assert.equal(r.trace.trackId, r.track.trackId)
  assert.equal(r.trace.readerRunId, reader.runId)
  assert.equal(r.trace.executorRunId, executor.runId)
  assert.equal(r.trace.evidenceId, r.evidence.evidenceId)
  assert.equal(r.trace.explicitDraftId, r.explicitAdmission.draftId)
  assert.equal(r.trace.aiDraftId, r.inboxBatch.admittedIds[0])

  // 全链路载荷无秘密。
  const blob = JSON.stringify(r)
  assert.ok(!/sk-[A-Za-z0-9]/.test(blob))
  assert.ok(!/Bearer\s+/i.test(blob))
})
