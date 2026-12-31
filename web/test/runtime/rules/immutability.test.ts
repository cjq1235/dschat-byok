/**
 * 纯函数不可变断言（L3）：各规则函数接收 deepFrozen 入参后不得原地 mutate。
 * 非 FT 辅助测试；不注册 FT ID。
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { deepFreeze } from '../../../src/runtime/rules/route/result.js'
import { validateTrack, evaluateTaskDependencies, transitionTask, type TaskLike, type TrackLike } from '../../../src/runtime/rules/dag/index.js'
import { verifyBackup } from '../../../src/runtime/rules/backup/backupState.js'
import { evaluateQuota } from '../../../src/runtime/rules/backup/quota.js'
import { evaluatePolicy } from '../../../src/runtime/rules/backup/policy.js'
import { evaluateRestoreConflicts } from '../../../src/runtime/rules/backup/restore.js'
import { evaluateDraft, validateEvidenceChain, admitBatch } from '../../../src/runtime/rules/admission/index.js'
import { mergeScheduleProgress, recordDelete, evaluateRestore, transitionQueue, type QueueItemLike } from '../../../src/runtime/rules/sync/index.js'
import type { BackupRecordLike, RecoveryRecordLike } from '../../../src/runtime/rules/backup/types.js'
import type { DraftLike, ExistingCard, PriorDecision } from '../../../src/runtime/rules/admission/types.js'
import type { TombstoneLike } from '../../../src/runtime/rules/sync/tombstone.js'

const mkTask = (over: Partial<TaskLike> = {}): TaskLike => ({
  id: 'task-1', taskKey: 'task_1', role: 'executor', dependsOn: [], status: 'queued', ...over,
})

test('不可变：DAG 校验 / 依赖评估 / 任务迁移不 mutate 入参', () => {
  const upstream = mkTask({ id: 'u', taskKey: 'u', status: 'completed' })
  const down = mkTask({ dependsOn: ['u'] })
  const track: TrackLike = deepFreeze({ id: 't', title: 't', status: 'queued', tasks: [upstream, down] })
  validateTrack(track)
  assert.equal(track.tasks.length, 2)

  const byKey = new Map([['u', upstream]])
  const frozenDown = deepFreeze(down)
  evaluateTaskDependencies(frozenDown, byKey, new Map(), { totalMs: 60_000 }, 0)
  assert.equal(frozenDown.dependsOn.length, 1)

  const task = deepFreeze(mkTask())
  transitionTask(task, 'dispatch')
  assert.equal(task.status, 'queued')
})

test('不可变：备份校验 / 配额 / 策略裁决不 mutate 入参', () => {
  const record: BackupRecordLike = deepFreeze({
    id: 'bkr_1', runId: 'r1', kind: 'out_of_workspace_physical', status: 'pending',
    sourceHash: '', contentHash: '', quota: { track: 'external', usedBytes: 0, usedCount: 0, expiresAt: null },
    inUse: false, capturedAt: null,
  })
  verifyBackup(record, { a: 1 }, { b: 2 })
  evaluateQuota(record, 0)
  const policy = deepFreeze({
    actionKind: 'public_upload', backupGate: { recorded: true }, checkpointGate: { committed: true },
    preAuthorized: true, exposure: { public: false, published: false }, budget: null, explicitAuthorizePublic: false,
  })
  evaluatePolicy(policy, '/home/user/workspace')
  assert.equal(policy.exposure.public, false)
})

test('不可变：准入草稿 / 证据链 / 整批回滚不 mutate 入参', () => {
  const draft: DraftLike = deepFreeze({
    id: 'd1', cardKey: 'c1', front: 'front', backText: 'back', source: 'user_explicit',
    teachingPhase: 'independent', sealed: true, evidencePresent: true,
    checkpoint: { id: 'wchk_1', gateStatus: 'passed', teachable: true, sealed: true },
    evidenceValid: true, idempotencyKey: 'k1', chainKind: 'runtime_learning',
  })
  evaluateDraft(draft, [])
  validateEvidenceChain([], false)

  const drafts: DraftLike[] = deepFreeze([{ ...draft, id: 'd2', cardKey: 'c2', sealed: false, idempotencyKey: 'k2' }])
  const existing: ExistingCard[] = deepFreeze([])
  const prior: PriorDecision[] = deepFreeze([])
  const batch = admitBatch('b1', drafts, existing, prior)
  assert.equal(batch.state.admittedIds.length, 0)
  assert.equal(drafts.length, 1)
})

test('不可变：sync 合并 / 墓碑 / restore / 队列迁移不 mutate 入参', () => {
  const a = deepFreeze({ a: 5, b: 0 })
  const b = { a: 9, b: 3, c: 7 }
  mergeScheduleProgress(a, b)
  assert.equal(a.a, 5)

  const tomb: TombstoneLike = deepFreeze({
    id: 'tb_1', entityKind: 'FlashCard', entityId: 'c1', generation: 1, status: 'active',
    supersededBy: null, vector: { n1: 1 },
  })
  recordDelete(tomb, { entityKind: 'FlashCard', entityId: 'c1', vector: { n1: 2 }, tombstoneId: 'tb_2' })
  assert.equal(tomb.status, 'active')

  const restoreReq = deepFreeze({ restoreOf: 'tb_x', entityKind: 'FlashCard', entityId: 'c1', vector: { n1: 2 } })
  evaluateRestore(restoreReq, [tomb])
  assert.equal(restoreReq.entityKind, 'FlashCard')

  const item: QueueItemLike = deepFreeze({
    id: 'q1', entityKind: 'FlashCard', entityId: 'c1', opType: 'upsert',
    vector: { n1: 1 }, seq: 1, seqHash: 'h1', status: 'pending',
  })
  transitionQueue(item, 'mark_conflict')
  assert.equal(item.status, 'pending')
})

test('不可变：恢复冲突记录不 mutate 原 recovery 记录', () => {
  const recovery: RecoveryRecordLike = deepFreeze({
    id: 'rec_1', source: { backupRef: 'bkr_1' }, target: { path: 'src/main.ts' },
    status: 'planned', conflict: null, resolution: null,
  })
  evaluateRestoreConflicts(recovery, { kind: 'target_drift', detail: 'target changed' })
  assert.equal(recovery.status, 'planned')
})
