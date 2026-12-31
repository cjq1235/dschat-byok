import test from 'node:test'
import assert from 'node:assert/strict'
import { dedupSequence, type QueueItemLike } from '../../../src/runtime/rules/sync/queue.js'

const mkItem = (over: Partial<QueueItemLike> = {}): QueueItemLike => ({
  id: 'run_1', entityKind: 'LearningQa', entityId: 'qa_1', opType: 'upsert',
  vector: { n1: 1 }, seq: 1, seqHash: 'sha256:' + 'a'.repeat(64), status: 'pending', ...over,
})

test('FT-A07 同 (runId, seq) 重复且哈希一致：幂等去重', () => {
  const existing = [mkItem()]
  const r = dedupSequence(existing, 'run_1', 1, 'sha256:' + 'a'.repeat(64))
  assert.equal(r.status, 'duplicate')
  assert.equal(r.code, null)
  assert.equal(r.existing?.id, 'run_1')
})

test('FT-A08 同序号哈希不一致：拒绝并记审计，SEQ_CONFLICT', () => {
  const existing = [mkItem({ seqHash: 'sha256:' + 'a'.repeat(64) })]
  const r = dedupSequence(existing, 'run_1', 1, 'sha256:' + 'b'.repeat(64))
  assert.equal(r.status, 'conflict')
  assert.equal(r.code, 'SEQ_CONFLICT')
  assert.equal(r.existing?.seqHash, 'sha256:' + 'a'.repeat(64))
})
