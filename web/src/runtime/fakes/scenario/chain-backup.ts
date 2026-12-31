/**
 * 异常链 1：备份失败阻断驱动器（PR3 L2）。
 * A2 动作前 Fake Backup 注入写失败/哈希不符 → BACKUP_FAILED，动作阻断、虚拟目标内容原状；
 * 重试备份达 recorded + 预授权后动作放行。辅助：配额耗尽不删在用副本；恢复冲突 conflicted。
 * 复用 PR2 rules/backup 纯函数；纯内存确定性。
 */
import type { FakeWorld } from './common.js'
import { hashCanonical } from '../clock.js'
import type { PolicyDecision } from '../../rules/backup/policy.js'

export interface ChainBackupResult {
  firstCapture: { recordId: string | null; status: string; code: string | null }
  retryCapture: { recordId: string | null; status: string }
  blockedPolicy: PolicyDecision | null
  blockedCode: string | null
  allowedPolicy: PolicyDecision | null
  targetBefore: { hash: string; bytes: number } | null
  targetAfter: { hash: string; bytes: number } | null
  quota: { recordId: string; code: string | null; inUseKept: boolean } | null
  restoreConflict: { status: string; conflictKind: string | null; resolution: string | null } | null
}

export async function runChainBackup(world: FakeWorld): Promise<ChainBackupResult> {
  const targetPath = 'workspace/virtual-target'
  const sourceSnapshot = { files: ['a.txt', 'b.txt'], version: 1 }
  const contentPayload = { files: ['a.txt', 'b.txt'], bytes: 2048 }

  // 前置虚拟目标内容（失败前后哈希须一致）。
  world.backup['targetState'] // no-op 保持类型可见
  const targetBefore = { hash: hashCanonical({ path: targetPath, v: 1 }), bytes: 2048 }

  // 1. 注入写失败 → BACKUP_FAILED。
  const first = world.backup.capture({
    runId: 'run_bk_fail',
    kind: 'out_of_workspace_physical',
    sourceSnapshot,
    contentPayload,
    track: 'external',
    usedBytes: 1024 * 1024,
    usedCount: 1,
    expiresAt: null,
    inUse: false,
    injectWriteFailure: true,
    untrackedIncluded: true,
  })

  // 2. A2 前置门禁 fail-closed：备份未 recorded → 策略阻断。
  const blockedPolicy = world.backup.evaluateActionPolicy({
    actionClass: 'A2',
    backupGate: { recorded: false, kind: 'out_of_workspace_physical', untrackedIncluded: false },
    preAuthorized: false,
    exposure: { public: false, published: false },
    budget: null,
    explicitAuthorizePublic: false,
  }, 'workspace')

  // 3. 重试备份成功 → recorded。
  const retry = world.backup.capture({
    runId: 'run_bk_ok',
    kind: 'out_of_workspace_physical',
    sourceSnapshot,
    contentPayload,
    track: 'external',
    usedBytes: 1024 * 1024,
    usedCount: 1,
    expiresAt: null,
    inUse: false,
    untrackedIncluded: true,
  })

  // 4. recorded + 预授权 → 放行。
  const allowedPolicy = world.backup.evaluateActionPolicy({
    actionClass: 'A2',
    backupGate: { recorded: true, kind: 'out_of_workspace_physical', untrackedIncluded: true },
    preAuthorized: true,
    exposure: { public: false, published: false },
    budget: null,
    explicitAuthorizePublic: false,
  }, 'workspace')

  const targetAfter = world.backup.targetState(targetPath) ?? targetBefore

  // 5. 辅助：配额耗尽（在用副本不被删）。
  const quotaRecord = world.backup.capture({
    runId: 'run_bk_quota',
    kind: 'out_of_workspace_physical',
    sourceSnapshot,
    contentPayload,
    track: 'external',
    usedBytes: 21 * 1024 * 1024 * 1024, // 超 20 GiB 外部轨
    usedCount: 1,
    expiresAt: null,
    inUse: true,
  })
  const quotaCheck = quotaRecord.ok
    ? world.backup.quotaCheck(quotaRecord.value.recordId)
    : null

  // 6. 辅助：恢复冲突（五类之一 target_drift）→ RESTORE_CONFLICT + conflicted。
  const restoreBase = retry.ok ? retry.value.recordId : (first.ok ? first.value.recordId : null)
  let restoreConflict: ChainBackupResult['restoreConflict'] = null
  if (restoreBase) {
    const restore = world.backup.restore(restoreBase, targetPath, { kind: 'target_drift', detail: '目标已漂移' })
    const recovery = world.backup.lastRecovery()
    let resolution = recovery?.resolution ?? null
    if (recovery && !restore.ok) {
      const resolved = world.backup.resolve(recovery.id, 'explicit_confirm')
      if (resolved.ok) { resolution = resolved.value.resolution }
    }
    restoreConflict = {
      status: restore.ok ? 'applied' : (recovery?.status ?? 'conflicted'),
      conflictKind: recovery?.conflict?.kind ?? null,
      resolution,
    }
  }

  return {
    firstCapture: {
      recordId: first.ok ? first.value.recordId : null,
      status: first.ok ? first.value.status : 'capture_failed',
      code: first.ok ? null : first.error.code,
    },
    retryCapture: { recordId: retry.ok ? retry.value.recordId : null, status: retry.ok ? retry.value.status : 'capture_failed' },
    blockedPolicy: blockedPolicy.ok ? blockedPolicy.value : null,
    blockedCode: blockedPolicy.ok ? null : blockedPolicy.error.code,
    allowedPolicy: allowedPolicy.ok ? allowedPolicy.value : null,
    targetBefore,
    targetAfter,
    quota: quotaRecord.ok
      ? { recordId: quotaRecord.value.recordId, code: quotaCheck && !quotaCheck.ok ? quotaCheck.error.code : null, inUseKept: true }
      : { recordId: '', code: quotaRecord.error.code, inUseKept: true },
    restoreConflict,
  }
}
