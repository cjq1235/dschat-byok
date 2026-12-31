import test from 'node:test'
import assert from 'node:assert/strict'
import { admitBatch, restartUnfinishedBatch } from '../../../src/runtime/rules/admission/batch.js'
import { decideAdmissionTrack } from '../../../src/runtime/rules/admission/track.js'
import { reuseIdempotencyKey } from '../../../src/runtime/rules/admission/gates.js'
import type { DraftLike, PriorDecision } from '../../../src/runtime/rules/admission/types.js'

let seq = 0
const mkDraft = (over: Partial<DraftLike> = {}): DraftLike => ({
  id: `d${++seq}`, cardKey: `c${seq}`, front: 'front', backText: 'back', source: 'user_explicit',
  teachingPhase: 'independent', sealed: true, evidencePresent: true,
  checkpoint: { id: 'wchk_1', gateStatus: 'passed', teachable: true, sealed: true },
  evidenceValid: true, idempotencyKey: `k${seq}`, chainKind: 'runtime_learning', ...over,
})

test('FT-J01 显式门禁通过 admitted', () => {
  const r = admitBatch('b1', [mkDraft()], [], [])
  assert.equal(r.state.batchState, 'admitted')
  assert.equal(r.state.admittedIds.length, 1)
})

test('FT-J02 AI 草稿收件箱 pending（不进复习队列、不同步打包）', () => {
  const r = admitBatch('b2', [mkDraft({ source: 'ai_discovered', idempotencyKey: 'ai1' })], [], [])
  assert.equal(r.state.pendingIds.length, 1)
  assert.equal(r.state.admittedIds.length, 0)
})

test('FT-J03 模型自称用户未确认：非 user_explicit', () => {
  const t = decideAdmissionTrack('ai_discovered', true)
  assert.equal(t.state.track, 'ai_discovered')
  const t2 = decideAdmissionTrack('user_explicit', false)
  assert.equal(t2.state.track, 'user_explicit')
})

test('FT-J04 批量发布原子性：全过整批 admitted', () => {
  const r = admitBatch('b3', [mkDraft(), mkDraft({ cardKey: 'c2', idempotencyKey: 'k2' })], [], [])
  assert.equal(r.state.batchState, 'admitted')
  assert.equal(r.state.admittedIds.length, 2)
  assert.equal(r.state.rejectedIds.length, 0)
})

test('FT-J05 批量一条失败整批回滚：无半套 admitted/rejected', () => {
  const r = admitBatch('b4', [mkDraft(), mkDraft({ sealed: false, idempotencyKey: 'k4' })], [], [])
  assert.equal(r.state.batchState, 'pending')
  assert.equal(r.state.admittedIds.length, 0)
  assert.equal(r.state.rejectedIds.length, 0)
  assert.equal(r.state.pendingIds.length, 2)
})

test('FT-J07 rejected 幂等键不复用', () => {
  const prior: PriorDecision[] = [{ id: 'ad_1', draftId: 'd_x', decision: 'rejected', idempotencyKey: 'k_x' }]
  const r = reuseIdempotencyKey(mkDraft({ idempotencyKey: 'k_x' }), prior)
  assert.equal(r.state.reuse, false)
})

test('FT-J08 显式门禁失败 rejected + DRAFT_NOT_SEALED / GATE_DENIED', () => {
  const unsealed = admitBatch('b5', [mkDraft({ sealed: false })], [], [])
  assert.equal(unsealed.state.batchState, 'pending')
  assert.equal(unsealed.code, 'DRAFT_NOT_SEALED')
  assert.equal(unsealed.audit?.eventType, 'card_admission')

  const duplicate = admitBatch('b6', [mkDraft({ cardKey: 'dup' })], [{ cardKey: 'dup' }], [])
  assert.equal(duplicate.code, 'GATE_DENIED')
})

test('FT-J05 补充：崩溃重启未完成批次保持 pending，重试幂等', () => {
  const r = admitBatch('b7', [mkDraft(), mkDraft({ sealed: false, idempotencyKey: 'k7' })], [], [])
  const restarted = restartUnfinishedBatch(r.state)
  assert.equal(restarted.batchState, 'pending')
})

test('规则补充：批次内一条复述 pending 触发整批回滚，无半 admitted', () => {
  const r = admitBatch('b8', [
    mkDraft(),
    mkDraft({ checkpoint: { id: 'wchk_1', gateStatus: 'passed', teachable: true, sealed: true, retellState: 'pending' }, idempotencyKey: 'k8' }),
  ], [], [])
  assert.equal(r.state.batchState, 'pending')
  assert.equal(r.state.admittedIds.length, 0)
  assert.equal(r.state.rejectedIds.length, 0)
  assert.equal(r.state.pendingIds.length, 2)
  assert.equal(r.code, 'GATE_DENIED')
  assert.equal(r.audit?.eventType, 'card_admission')
})
