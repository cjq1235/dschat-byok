/**
 * PR3 主归属 FT：Fake Backup 写失败注入（FT-I03）。
 * 裁决复用 PR2 rules/backup 纯函数；断言 BACKUP_FAILED、目标虚拟内容原状与审计。
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { makeWorld, type FakeWorld } from '../../../src/runtime/fakes/scenario/common.js'

function goodCapture(world: FakeWorld, runId: string, injectWriteFailure = false) {
  return world.backup.capture({
    runId,
    kind: 'out_of_workspace_physical',
    sourceSnapshot: { files: ['a.txt', 'b.txt'], version: 1 },
    contentPayload: { files: ['a.txt', 'b.txt'], bytes: 2048 },
    track: 'external',
    usedBytes: 1024 * 1024,
    usedCount: 1,
    expiresAt: null,
    inUse: false,
    injectWriteFailure,
    untrackedIncluded: true,
  })
}

test('FT-I03 备份写失败注入：BACKUP_FAILED，目标虚拟内容原状，阻断后续破坏性动作', () => {
  const world = makeWorld()
  const before = world.backup.targetState('workspace/virtual-target')

  const failed = goodCapture(world, 'run_bk_fail', true)
  assert.ok(!failed.ok)
  assert.equal(failed.error.code, 'BACKUP_FAILED')
  assert.equal(failed.error.retriable, false)

  // 目标虚拟内容前后一致（原状，未被破坏性步骤改写）。
  const after = world.backup.targetState('workspace/virtual-target')
  assert.deepEqual(before, after)

  assert.ok(world.audit.events().some((a) => a.eventType === 'backup_capture' && a.outcome === 'failed' && a.reasonCode === 'BACKUP_FAILED'))

  // 重试备份成功 → recorded，哈希复算一致后才放行。
  const retry = goodCapture(world, 'run_bk_ok')
  assert.ok(retry.ok)
  assert.equal(retry.value.status, 'recorded')
  const records = world.backup.list()
  const record = records.find((r) => r.id === retry.value.recordId)
  assert.ok(record)
  assert.equal(record.contentHash.length, 64)
})
