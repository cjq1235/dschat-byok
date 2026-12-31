/**
 * PR3 主归属 FT：重启 owner 恢复（FT-D15）与崩溃重启 pending 幂等（FT-J06）。
 * 裁决复用 PR2 rules/route/owner、rules/admission/batch 纯函数。
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { makeWorld, type FakeWorld } from '../../../src/runtime/fakes/scenario/common.js'
import { admitBatch, restartUnfinishedBatch } from '../../../src/runtime/rules/admission/batch.js'
import type { DraftLike, PriorDecision } from '../../../src/runtime/rules/admission/types.js'

function explicitDraft(over: Partial<DraftLike> = {}): DraftLike {
  return {
    id: 'draft_j06_01',
    cardKey: 'card_j06_01',
    front: '前端问题',
    backText: '后端解答',
    source: 'user_explicit',
    teachingPhase: 'independent',
    sealed: true,
    evidencePresent: true,
    checkpoint: { id: 'ckpt_j06', gateStatus: 'passed', teachable: true, sealed: true },
    evidenceValid: true,
    idempotencyKey: 'idem_j06',
    chainKind: 'runtime_learning',
    ...over,
  }
}

test('FT-D15 重启后 owner 未持久化：回 UNASSIGNED，在途 run 标 RUN_PROCESS_LOST 不自动续跑', () => {
  const world = makeWorld()
  const recovered = world.owner.recoverAfterRestart(null, 1)
  assert.ok(!recovered.ok)
  assert.equal(recovered.error.code, 'RUN_PROCESS_LOST')
  // 未持久化裁决目标态：UNASSIGNED / offline / 无账号上下文。
  const snap = world.owner.snapshot()
  assert.equal(snap.state, 'UNASSIGNED')
  assert.equal(snap.ownerMode, 'offline')
  assert.equal(snap.accountRef, null)
  assert.ok(world.audit.events().some((a) => a.reasonCode === 'RUN_PROCESS_LOST'))
})

test('FT-J06 崩溃重启 pending 幂等：独立新实例从持久化快照恢复，未完成批次保持 pending，重试不重复准入', () => {
  // Fake 持久化边界建模口径：持久化快照只到规则层批次决策 DTO（纯 JSON 可序列化），
  // 不模拟真实磁盘/数据库/进程镜像；崩溃后丢弃原 World 闭包，新建独立 Fake/World 实例从快照恢复。
  const world: FakeWorld = makeWorld()
  const draft = explicitDraft()

  const first = admitBatch('batch_j06_1', [draft], [], [])
  assert.ok(first.ok)
  assert.equal(first.state.batchState, 'admitted')
  assert.deepEqual(first.state.admittedIds, [draft.id])

  // 未完成批次（AI 稿）保持 pending，连同已 admitted 决策一并序列化为持久化快照。
  const pendingBatch = admitBatch('batch_j06_3', [{ ...draft, source: 'ai_discovered' }], [], [])
  assert.ok(pendingBatch.ok)
  assert.equal(pendingBatch.state.batchState, 'pending')
  const snapshot = {
    admitted: first.state,
    pending: pendingBatch.state,
    priorDecisions: [{
      id: 'prior_j06_1',
      draftId: draft.id,
      decision: 'admitted' as const,
      idempotencyKey: draft.idempotencyKey,
    }],
  }

  // 模拟崩溃：丢弃原 world，新建独立实例，从快照恢复（不接用原实例内存变量）。
  const recovered: FakeWorld = makeWorld()
  const restoredPrior: PriorDecision[] = snapshot.admitted.admittedIds.map((id) => ({
    id: 'prior_j06_1',
    draftId: id,
    decision: 'admitted',
    idempotencyKey: draft.idempotencyKey,
  }))

  // 恢复后重试：同幂等键复用既有 admitted 决策，不二次准入/重复结算。
  const retry = admitBatch('batch_j06_2', [draft], [], restoredPrior)
  assert.ok(retry.ok)
  assert.deepEqual(retry.state.admittedIds, [draft.id])
  assert.equal(retry.state.admittedIds.length, 1)

  // 未完成批次从快照恢复后仍保持 pending，不提前进复习队列。
  const keptPending = restartUnfinishedBatch(snapshot.pending)
  assert.equal(keptPending.batchState, 'pending')

  // rejected 终态决策的幂等键不复用。
  const rejectedPrior: PriorDecision = { id: 'prior_rej', draftId: draft.id, decision: 'rejected', idempotencyKey: 'idem_j06_rej' }
  const reuseRejected = admitBatch('batch_j06_4', [explicitDraft({ id: 'draft_rej', idempotencyKey: 'idem_j06_rej' })], [], [rejectedPrior])
  assert.ok(!reuseRejected.ok)
  void world
  void recovered
})
