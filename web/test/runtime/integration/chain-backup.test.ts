/**
 * L2 异常链 1：备份失败阻断。注入写失败/哈希不符 → BACKUP_FAILED，动作阻断、目标原状；
 * 重试 recorded + 预授权后放行；辅助配额耗尽不删在用、恢复冲突 conflicted。
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { makeWorld } from '../../../src/runtime/fakes/scenario/common.js'
import { runChainBackup } from '../../../src/runtime/fakes/scenario/chain-backup.js'

test('L2 备份失败链：BACKUP_FAILED 阻断、目标原状、重试 recorded 后放行；配额不删在用；恢复冲突 conflicted', async () => {
  const world = makeWorld()
  const r = await runChainBackup(world)

  // 写失败注入 → BACKUP_FAILED，目标虚拟内容前后哈希一致。
  assert.equal(r.firstCapture.code, 'BACKUP_FAILED')
  assert.equal(r.firstCapture.status, 'capture_failed')
  assert.deepEqual(r.targetBefore, r.targetAfter)

  // A2 前置门禁 fail-closed：备份未就位 → POLICY_BLOCKED，动作未执行。
  assert.equal(r.blockedCode, 'POLICY_BLOCKED')

  // 重试成功 recorded，预授权后才放行。
  assert.equal(r.retryCapture.status, 'recorded')
  assert.equal(r.allowedPolicy?.decision, 'ALLOWED_AUTO')

  // 配额耗尽：在用副本保留，不被删除。
  assert.ok(r.quota)
  assert.equal(r.quota.code, 'BACKUP_QUOTA_EXHAUSTED')
  assert.equal(r.quota.inUseKept, true)

  // 恢复冲突 → conflicted，不静默覆盖。
  assert.equal(r.restoreConflict?.status, 'conflicted')
  assert.ok(r.restoreConflict?.conflictKind)
})
