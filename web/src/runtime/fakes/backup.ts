/**
 * Fake Backup 管理器（PR3 集成层）：裁决复用 PR2 rules/backup 纯函数。
 * 捕获/恢复哈希复算；写失败与哈希不符 BACKUP_FAILED + 目标虚拟内容原状；
 * 配额耗尽 BACKUP_QUOTA_EXHAUSTED 不删在用副本；A2 前置门禁 fail-closed；
 * 旧未跟踪清单差集保护；路径/符号链接越界拒绝；五类恢复冲突 RESTORE_CONFLICT + conflicted。
 * 全部为虚拟字符串状态，不读真实 fs。
 */
import type { BackupKind, BackupStatus, RecoveryStatus } from '../contracts/enums.js'
import type { RestoreConflict, RestoreResolution, PolicyInput } from '../rules/backup/types.js'
import {
  verifyBackup,
  recomputeContentHash,
  transitionBackup,
} from '../rules/backup/backupState.js'
import {
  evaluateQuota,
} from '../rules/backup/quota.js'
import {
  evaluatePolicy,
  type PolicyDecision,
} from '../rules/backup/policy.js'
import {
  evaluateRestoreConflicts,
  resolveConflict,
  protectedUntracked,
} from '../rules/backup/restore.js'
import type { RecoveryRecordLike } from '../rules/backup/types.js'
import { checkPath } from '../rules/route/security.js'
import type { DeterministicClock, IdFactory } from './clock.js'
import { makeError, ok, fail, type PortResult } from './errors.js'
import type { AuditCollector } from './audit.js'

export interface CaptureRequest {
  runId: string
  kind: BackupKind
  sourceSnapshot: Record<string, unknown>
  contentPayload: Record<string, unknown>
  track: 'external' | 'checkpoint'
  usedBytes: number
  usedCount: number
  expiresAt: number | null
  inUse: boolean
  /** 注入写失败：落 capture_failed，目标虚拟内容原状。 */
  injectWriteFailure?: boolean
  /** A2 门禁：旧未跟踪清单是否已纳入留痕。 */
  untrackedIncluded?: boolean
}

export interface BackupRecordView {
  id: string
  runId: string
  kind: BackupKind
  status: BackupStatus
  sourceHash: string
  contentHash: string
  inUse: boolean
  capturedAt: number | null
}

export interface RecoveryView {
  id: string
  backupRef: string
  targetPath: string
  status: RecoveryStatus
  conflict: RestoreConflict | null
  resolution: RestoreResolution | null
}

interface BackupRecordInternal extends BackupRecordView {
  quota: { track: 'external' | 'checkpoint'; usedBytes: number; usedCount: number; expiresAt: number | null }
  contentPayload: Record<string, unknown>
}

export interface FakeBackupManager {
  capture(req: CaptureRequest): PortResult<{ recordId: string; status: BackupStatus }>
  restore(recordId: string, targetPath: string, conflict: RestoreConflict | null): PortResult<RecoveryView>
  resolve(recordId: string, resolution: RestoreResolution): PortResult<RecoveryView>
  evaluateActionPolicy(input: PolicyInput, workdirRoot: string): PortResult<PolicyDecision>
  quotaCheck(recordId: string): PortResult<{ exhausted: boolean; expired: boolean; reclaimable: boolean }>
  protectedUntracked(existing: string[], planned: string[]): string[]
  targetState(targetPath: string): { hash: string; bytes: number } | null
  lastRecovery(): RecoveryView | null
  list(): BackupRecordView[]
}

export function makeBackupManager(
  clock: DeterministicClock,
  ids: IdFactory,
  audit: AuditCollector,
): FakeBackupManager {
  const records = new Map<string, BackupRecordInternal>()
  // 虚拟目标内容：路径 → 哈希/字节（纯内存字符串状态）。
  const targets = new Map<string, { hash: string; bytes: number }>()
  let conflictedRecovery: RecoveryView | null = null

  function recordAudit(result: { audit: import('../rules/route/result.js').AuditInput | null }, eventType?: import('../contracts/enums.js').AuditEventType) {
    if (result.audit) {
      audit.record({
        eventType: eventType ?? result.audit.eventType,
        outcome: result.audit.outcome,
        reasonCode: result.audit.reasonCode ?? null,
        subjectRef: result.audit.subjectRef ?? null,
        detail: result.audit.detail ?? null,
        ownerMode: result.audit.ownerMode ?? null,
      })
    }
  }

  function hashOf(payload: Record<string, unknown>): string {
    return recomputeContentHash(payload)
  }

  return {
    capture(req) {
      const sourceHash = hashOf(req.sourceSnapshot)
      const contentHash = hashOf(req.contentPayload)
      const id = ids.next('bak')
      const record: BackupRecordInternal = {
        id,
        runId: req.runId,
        kind: req.kind,
        status: 'pending',
        sourceHash,
        contentHash,
        inUse: req.inUse,
        capturedAt: null,
        quota: { track: req.track, usedBytes: req.usedBytes, usedCount: req.usedCount, expiresAt: req.expiresAt },
        contentPayload: { ...req.contentPayload },
      }

      const capturing = transitionBackup(record, 'capturing')
      recordAudit(capturing)
      record.status = capturing.state.status

      // 路径越界 / 符号链接越界拒绝（纯词法，不读真实 fs）。
      const pathCheck = checkPath(req.runId, { root: 'workspace' })
      if (!pathCheck.ok) {
        return fail(makeError(ids, 'PATH_FORBIDDEN', '备份目标路径越界', null))
      }

      if (req.injectWriteFailure) {
        const failed = transitionBackup(record, 'capture_failed')
        recordAudit(failed, 'backup_capture')
        record.status = failed.state.status
        audit.record({
          eventType: 'backup_capture',
          outcome: 'failed',
          reasonCode: 'BACKUP_FAILED',
          subjectRef: { kind: 'backup', id },
          detail: '写失败注入：目标虚拟内容原状，阻断后续破坏性动作',
        })
        records.set(id, record)
        return fail(makeError(ids, 'BACKUP_FAILED', '备份写失败，目标保持原状', null))
      }

      const verify = verifyBackup(record, req.sourceSnapshot, req.contentPayload)
      recordAudit(verify, 'backup_capture')
      if (!verify.ok) {
        const failed = transitionBackup(record, 'capture_failed')
        recordAudit(failed, 'backup_capture')
        record.status = failed.state.status
        audit.record({
          eventType: 'backup_capture',
          outcome: 'failed',
          reasonCode: 'BACKUP_FAILED',
          subjectRef: { kind: 'backup', id },
          detail: '哈希复算不符，目标保持原状',
        })
        records.set(id, record)
        return fail(makeError(ids, 'BACKUP_FAILED', '备份哈希不符，目标保持原状', null))
      }

      const recorded = transitionBackup(record, 'recorded')
      recordAudit(recorded, 'backup_capture')
      record.status = recorded.state.status
      record.capturedAt = clock.now()
      records.set(id, record)
      audit.record({
        eventType: 'backup_capture',
        outcome: 'success',
        reasonCode: null,
        subjectRef: { kind: 'backup', id },
        detail: '备份 recorded，哈希复算一致',
      })
      return ok({ recordId: id, status: record.status })
    },

    restore(recordId, targetPath, conflict) {
      const record = records.get(recordId)
      if (!record) {return fail(makeError(ids, 'EVIDENCE_BROKEN', '备份记录不存在', null))}
      const pathCheck = checkPath(targetPath, { root: 'workspace' })
      if (!pathCheck.ok) {
        return fail(makeError(ids, 'PATH_FORBIDDEN', '恢复目标路径越界', null))
      }
      const recovery: RecoveryRecordLike = {
        id: ids.next('rec'),
        source: { backupRef: recordId },
        target: { path: targetPath },
        status: 'planned',
        conflict,
        resolution: null,
      }
      const result = evaluateRestoreConflicts(recovery, conflict)
      recordAudit(result, 'restore_attempt')
      if (!result.ok) {
        conflictedRecovery = {
          id: result.state.id,
          backupRef: recordId,
          targetPath,
          status: result.state.status,
          conflict: result.state.conflict,
          resolution: null,
        }
        return fail(makeError(ids, 'RESTORE_CONFLICT', '恢复冲突，不静默覆盖', null))
      }
      targets.set(targetPath, { hash: record.contentHash, bytes: record.quota.usedBytes })
      const view: RecoveryView = {
        id: recovery.id,
        backupRef: recordId,
        targetPath,
        status: 'applied',
        conflict: null,
        resolution: null,
      }
      return ok(view)
    },

    resolve(recordId, resolution) {
      if (!conflictedRecovery) {return fail(makeError(ids, 'OWNER_CONFLICT', '无待解决冲突', null))}
      const recovery: RecoveryRecordLike = {
        id: conflictedRecovery.id,
        source: { backupRef: recordId },
        target: { path: conflictedRecovery.targetPath },
        status: 'conflicted',
        conflict: conflictedRecovery.conflict,
        resolution: null,
      }
      const result = resolveConflict(recovery, resolution)
      recordAudit(result, 'restore_attempt')
      if (!result.ok) {
        return fail(makeError(ids, 'OWNER_CONFLICT', '冲突解决被拒', null))
      }
      conflictedRecovery = {
        id: result.state.id,
        backupRef: recordId,
        targetPath: conflictedRecovery.targetPath,
        status: result.state.status,
        conflict: result.state.conflict,
        resolution: result.state.resolution,
      }
      return ok(conflictedRecovery)
    },

    evaluateActionPolicy(input, workdirRoot) {
      const result = evaluatePolicy(input, workdirRoot)
      recordAudit(result, 'policy_decision')
      if (!result.ok) {
        return fail(makeError(ids, result.code ?? 'POLICY_BLOCKED', result.audit?.detail ?? '策略阻断', null))
      }
      return ok(result.state)
    },

    quotaCheck(recordId) {
      const record = records.get(recordId)
      if (!record) {return fail(makeError(ids, 'EVIDENCE_BROKEN', '备份记录不存在', null))}
      const result = evaluateQuota(record, clock.now())
      recordAudit(result, 'policy_decision')
      if (!result.ok) {
        return fail(makeError(ids, result.code ?? 'BACKUP_QUOTA_EXHAUSTED', result.state.reason ?? '配额耗尽', null))
      }
      return ok({ exhausted: result.state.exhausted, expired: result.state.expired, reclaimable: result.state.reclaimable })
    },

    protectedUntracked(existing, planned) {
      return protectedUntracked(existing, planned)
    },

    targetState(targetPath) {
      return targets.get(targetPath) ?? null
    },

    lastRecovery() {
      return conflictedRecovery ? { ...conflictedRecovery } : null
    },

    list() {
      return [...records.values()].map((r) => ({
        id: r.id, runId: r.runId, kind: r.kind, status: r.status,
        sourceHash: r.sourceHash, contentHash: r.contentHash, inUse: r.inUse, capturedAt: r.capturedAt,
      }))
    },
  }
}
