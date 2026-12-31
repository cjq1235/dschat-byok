import test from 'node:test'
import assert from 'node:assert/strict'
import { mergeScheduleProgress, decideMerge, autoApplyAllowed } from '../../../src/runtime/rules/sync/merge.js'
import { compareVectors, strictlyDominates, isNonEmptyVector, type Vector } from '../../../src/runtime/rules/sync/vector.js'
import { dedupSequence, validateEnqueue, transitionQueue, type QueueItemLike } from '../../../src/runtime/rules/sync/queue.js'
import { recordDelete, updateDoesNotUnblock, type TombstoneLike } from '../../../src/runtime/rules/sync/tombstone.js'
import { evaluateRestore } from '../../../src/runtime/rules/sync/restore.js'

const mkItem = (over: Partial<QueueItemLike> = {}): QueueItemLike => ({
  id: 'q1', entityKind: 'FlashCard', entityId: 'c1', opType: 'upsert',
  vector: { n1: 1 }, seq: 1, seqHash: 'h1', status: 'pending', ...over,
})

test('FT-F01 调度进度本机优先只补空：本机非空保留，incoming 补空', () => {
  const merged = mergeScheduleProgress({ a: 5, b: 0 }, { a: 9, b: 3, c: 7 })
  assert.deepEqual(merged, { a: 5, b: 3, c: 7 })
})

test('FT-F02 向量并集缺项按 0：比较函数不抛错', () => {
  const a: Vector = { n1: 2 }
  const b: Vector = { n1: 2, n2: 1 }
  assert.equal(compareVectors(a, b), 'incoming_dominates')
  assert.equal(isNonEmptyVector({}), false)
  assert.equal(isNonEmptyVector({ n1: 0 }), false)
})

test('FT-F03 incoming 严格支配：自动应用', () => {
  const cur: Vector = { n1: 1, n2: 1 }
  const inc: Vector = { n1: 2, n2: 1 }
  assert.equal(decideMerge(cur, inc), 'apply')
  assert.equal(autoApplyAllowed(cur, inc), true)
})

test('FT-F04 current 支配跳过 / 等值去重 / 分叉冲突', () => {
  assert.equal(decideMerge({ n1: 2 }, { n1: 1 }), 'skip')
  assert.equal(decideMerge({ n1: 1 }, { n1: 1 }), 'dedup')
  assert.equal(decideMerge({ n1: 2, n2: 1 }, { n1: 1, n2: 2 }), 'conflict')
})

test('FT-F05 调度进度本机优先（互证）：本机值不被覆盖', () => {
  const merged = mergeScheduleProgress({ done: 12 }, { done: 3, open: 1 })
  assert.equal(merged.done, 12)
  assert.equal(merged.open, 1)
})

test('FT-F07 同序号哈希不一致：SEQ_CONFLICT', () => {
  const existing = [mkItem({ id: 'run_1', seq: 1, seqHash: 'h_old' })]
  const conflict = dedupSequence(existing, 'run_1', 1, 'h_new')
  assert.equal(conflict.status, 'conflict')
  assert.equal(conflict.code, 'SEQ_CONFLICT')
  const dup = dedupSequence(existing, 'run_1', 1, 'h_old')
  assert.equal(dup.code, null)
  assert.equal(dup.status, 'duplicate')
})

test('FT-F09 普通 update 严格支配墓碑：不自动解除', () => {
  const tomb: TombstoneLike = { id: 'tb_1', entityKind: 'FlashCard', entityId: 'c1', generation: 1, status: 'active', supersededBy: null, vector: { n1: 1 } }
  assert.equal(updateDoesNotUnblock(tomb, { n1: 2 }), true)
})

test('FT-F10 队列五态状态机断言', () => {
  const applied = transitionQueue(mkItem(), 'apply')
  assert.equal(applied.state.status, 'applied')
  const conflict = transitionQueue(mkItem(), 'mark_conflict')
  assert.equal(conflict.state.status, 'conflict')
  const quarantined = transitionQueue(mkItem(), 'quarantine')
  assert.equal(quarantined.state.status, 'quarantined')
  const cancelled = transitionQueue(mkItem(), 'cancel')
  assert.equal(cancelled.state.status, 'cancelled')
})

test('FT-F12 队列冲突 / 隔离可显式重试；取消仅显式取消 + 审计', () => {
  const conflict = transitionQueue(mkItem(), 'mark_conflict')
  const retryConflict = transitionQueue(conflict.state, 'retry')
  assert.equal(retryConflict.state.status, 'pending')

  const quarantined = transitionQueue(mkItem(), 'quarantine')
  const retryQuar = transitionQueue(quarantined.state, 'retry')
  assert.equal(retryQuar.state.status, 'pending')

  const re = transitionQueue(conflict.state, 'quarantine')
  assert.equal(re.state.status, 'quarantined')

  const cancel = transitionQueue(mkItem(), 'cancel')
  assert.equal(cancel.audit?.eventType, 'sync_apply')
  // cancelled 仅显式取消，不可自动或再次重试。
  const retryCancelled = transitionQueue(cancel.state, 'retry')
  assert.equal(retryCancelled.ok, false)
})

test('FT-F14 显式 restore RESTORE_INVALID；闭集实体拒绝入队', () => {
  const tomb: TombstoneLike = { id: 'tb_1', entityKind: 'FlashCard', entityId: 'c1', generation: 1, status: 'active', supersededBy: null, vector: { n1: 1 } }
  const r = evaluateRestore({ restoreOf: 'tb_missing', entityKind: 'FlashCard', entityId: 'c1', vector: { n1: 2 } }, [tomb])
  assert.equal(r.code, 'RESTORE_INVALID')

  const closed = validateEnqueue(mkItem({ entityKind: 'Evidence' }))
  assert.equal(closed.code, 'CONTRACT_ENUM_UNKNOWN')
  const restoreClosed = evaluateRestore({ restoreOf: 'tb_x', entityKind: 'Evidence', entityId: 'c1', vector: { n1: 2 } }, [tomb])
  assert.equal(restoreClosed.code, 'CONTRACT_ENUM_UNKNOWN')
  const emptyVec = validateEnqueue(mkItem({ vector: {} }))
  assert.equal(emptyVec.code, 'CONTRACT_FIELD_MISSING')
})

test('FT-F09 补充：再次删除新墓碑 generation+1，旧墓碑 supersededBy', () => {
  const existing: TombstoneLike = { id: 'tb_1', entityKind: 'FlashCard', entityId: 'c1', generation: 1, status: 'active', supersededBy: null, vector: { n1: 1 } }
  const r = recordDelete(existing, { entityKind: 'FlashCard', entityId: 'c1', vector: { n1: 2 }, tombstoneId: 'tb_2' })
  assert.equal(r.state.next.generation, 2)
  assert.equal(r.state.superseded?.status, 'superseded')
  assert.equal(r.state.superseded?.supersededBy, 'tb_2')
})

test('FT-F14 补充：strictlyDominates 方向正确', () => {
  assert.equal(strictlyDominates({ n1: 2 }, { n1: 1 }), true)
  assert.equal(strictlyDominates({ n1: 1 }, { n1: 2 }), false)
})
