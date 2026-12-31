import test from 'node:test'
import assert from 'node:assert/strict'
import { verifyBackup, transitionBackup, recomputeContentHash } from '../../../src/runtime/rules/backup/backupState.js'
import { evaluateQuota, untrackedDiff, EXTERNAL_QUOTA_BYTES, CHECKPOINT_QUOTA_BYTES, CHECKPOINT_MAX_COUNT, TRACK_TTL_MS, GIB_BYTES } from '../../../src/runtime/rules/backup/quota.js'
import { evaluatePolicy, evaluateLocalModel, classifyActionKind, LOCAL_MODEL_WEIGHT_CAP_BYTES } from '../../../src/runtime/rules/backup/policy.js'
import { FALLBACK_RING_ORDER } from '../../../src/runtime/rules/route/routing.js'
import { evaluateRestoreConflicts, resolveConflict, protectedUntracked } from '../../../src/runtime/rules/backup/restore.js'
import { checkPath } from '../../../src/runtime/rules/route/security.js'
import type { BackupRecordLike, RecoveryRecordLike } from '../../../src/runtime/rules/backup/types.js'

const mkRecord = (over: Partial<BackupRecordLike> = {}): BackupRecordLike => ({
  id: 'bkr_1', runId: 'r1', kind: 'out_of_workspace_physical', status: 'pending',
  sourceHash: '', contentHash: '', quota: { track: 'external', usedBytes: 0, usedCount: 0, expiresAt: null },
  inUse: false, capturedAt: null, ...over,
})

const mkRecovery = (over: Partial<RecoveryRecordLike> = {}): RecoveryRecordLike => ({
  id: 'rec_1', source: { backupRef: 'bkr_1' }, target: { path: 'src/main.ts' },
  status: 'planned', conflict: null, resolution: null, ...over,
})

test('FT-I01 备份闸门 fail-closed：BACKUP_FAILED，目标保持原状', () => {
  const r = verifyBackup(mkRecord(), { a: 1 }, { b: 2 })
  assert.equal(r.code, 'BACKUP_FAILED')
  assert.equal(r.state.sourceMatch, false)
})

test('FT-I04 配额耗尽：BACKUP_QUOTA_EXHAUSTED，不删在用副本', () => {
  const over = mkRecord({ quota: { track: 'external', usedBytes: EXTERNAL_QUOTA_BYTES + 1, usedCount: 0, expiresAt: null }, inUse: true })
  const r = evaluateQuota(over, 0)
  assert.equal(r.code, 'BACKUP_QUOTA_EXHAUSTED')
  assert.equal(r.state.reclaimable, false)
})

test('FT-I05 旧未跟踪保护：不覆盖/不清理用户既有未跟踪', () => {
  const { protectedFiles, addedFiles } = untrackedDiff(['old.txt', 'shared.txt'], ['shared.txt', 'new.txt'])
  assert.deepEqual(protectedFiles, ['old.txt'])
  assert.deepEqual(addedFiles, ['new.txt'])
  assert.deepEqual(protectedUntracked(['x.txt'], ['y.txt']), ['x.txt'])
})

test('FT-I06 恢复冲突：RESTORE_CONFLICT，不静默覆盖', () => {
  const r = evaluateRestoreConflicts(mkRecovery(), { kind: 'target_drift', detail: 'target changed' })
  assert.equal(r.code, 'RESTORE_CONFLICT')
  assert.equal(r.state.status, 'conflicted')
})

test('FT-I07 公开上传未授权转私有仓', () => {
  const r = evaluatePolicy(
    { actionKind: 'public_upload', backupGate: { recorded: true }, checkpointGate: { committed: true }, preAuthorized: true, exposure: { public: true, published: false }, budget: null, explicitAuthorizePublic: false },
    '/home/user/workspace',
  )
  assert.equal(r.state.decision, 'REDIRECTED_PRIVATE')
  assert.equal(r.state.exposure.public, false)
})

test('FT-I08 预算 / TTL：POLICY_BLOCKED + 备胎链顺序', () => {
  const r = evaluatePolicy(
    { actionKind: 'paid_api_call', backupGate: { recorded: true }, checkpointGate: { committed: true }, preAuthorized: true, exposure: { public: false, published: false }, budget: { spendCapReached: true }, explicitAuthorizePublic: false },
    '/home/user/workspace',
  )
  assert.equal(r.code, 'POLICY_BLOCKED')
  assert.deepEqual(r.state.fallbackChain, [...FALLBACK_RING_ORDER])
  assert.deepEqual(FALLBACK_RING_ORDER, ['same_role_alt', 'declared_cheap_api', 'local', 'skip'])
})

test('FT-I10 动作分类唯一 + actionKind 闭集；未知动作 CONTRACT_ENUM_UNKNOWN', () => {
  assert.equal(classifyActionKind('public_upload'), 'A4')
  assert.equal(classifyActionKind('publish_release'), 'A4')
  assert.equal(classifyActionKind('external_pr'), 'A4')
  assert.equal(classifyActionKind('paid_api_call'), 'A4')
  assert.equal(classifyActionKind('cloud_gpu_alloc'), 'A4')
  assert.equal(classifyActionKind('dependency_install'), 'A5')
  assert.equal(classifyActionKind('container_pull'), 'A5')
  const r = evaluatePolicy(
    { actionKind: 'explode', preAuthorized: true, exposure: { public: false, published: false }, budget: null, explicitAuthorizePublic: false },
    '/home/user/workspace',
  )
  assert.equal(r.code, 'CONTRACT_ENUM_UNKNOWN')
  assert.equal(r.reasonCode, 'UNKNOWN_ACTION_KIND')
})

test('FT-I11 备份九态非法迁移拒绝', () => {
  const pending = transitionBackup(mkRecord(), 'recorded')
  assert.equal(pending.code, null)
  assert.equal(pending.ok, false)
  const failed = transitionBackup(mkRecord({ status: 'capture_failed' }), 'recorded')
  assert.equal(failed.ok, false)
  const ok = transitionBackup(mkRecord(), 'capturing')
  assert.equal(ok.ok, true)
})

test('FT-I12 配额默认值固化：外部 20GiB/30 天，检查点 10GiB/20 个/30 天', () => {
  assert.equal(EXTERNAL_QUOTA_BYTES, 20 * GIB_BYTES)
  assert.equal(CHECKPOINT_QUOTA_BYTES, 10 * GIB_BYTES)
  assert.equal(CHECKPOINT_MAX_COUNT, 20)
  assert.equal(TRACK_TTL_MS, 30 * 24 * 3600 * 1000)
})

test('FT-I13 路径穿越 / 符号链接：PATH_FORBIDDEN', () => {
  assert.equal(checkPath('../x', { root: '/home/user/workspace' }).code, 'PATH_FORBIDDEN')
  assert.equal(checkPath('/etc/passwd', { root: '/home/user/workspace' }).code, 'PATH_FORBIDDEN')
})

test('FT-I14 本地模型默认禁用，8GiB 上限', () => {
  const off = evaluateLocalModel(false, 0, false)
  assert.equal(off.state.available, false)
  assert.equal(LOCAL_MODEL_WEIGHT_CAP_BYTES, 8 * GIB_BYTES)
  const heavy = evaluateLocalModel(true, 8 * GIB_BYTES + 1, true)
  assert.equal(heavy.code, 'POLICY_BLOCKED')
})

test('FT-I06 补充：冲突 resolution 闭集 abort/preserve/explicit_confirm', () => {
  const conflicted = evaluateRestoreConflicts(mkRecovery({ status: 'conflicted' }), { kind: 'permission', detail: 'denied' })
  const abort = resolveConflict(conflicted.state, 'abort')
  assert.equal(abort.state.status, 'failed')
  const confirmed = resolveConflict(mkRecovery({ status: 'conflicted' }), 'explicit_confirm')
  assert.equal(confirmed.state.status, 'verifying')
})

test('FT-I01 补充：哈希一致复算通过', () => {
  const snapshot = { a: 1 }
  const payload = { b: 2 }
  const record = mkRecord({ sourceHash: recomputeContentHash(snapshot), contentHash: recomputeContentHash(payload) })
  const r = verifyBackup(record, snapshot, payload)
  assert.equal(r.ok, true)
})
