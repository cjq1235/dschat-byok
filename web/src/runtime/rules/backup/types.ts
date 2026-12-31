/**
 * 备份 / 恢复 / 策略规则输入类型（对齐 §5.10.10/11/12 与 PR1 冻结 schema 闭集）。
 */
import type { BackupKind, BackupStatus, RecoveryStatus } from '../../contracts/enums.js'

export type BackupTrack = 'external' | 'checkpoint'

export interface BackupQuota {
  track: BackupTrack
  usedBytes: number
  usedCount: number
  expiresAt: number | null
}

export interface BackupRecordLike {
  id: string
  runId: string
  kind: BackupKind
  status: BackupStatus
  sourceHash: string
  contentHash: string
  quota: BackupQuota
  /** 该副本当前是否被在途任务引用（在用副本不得因配额耗尽被删除）。 */
  inUse?: boolean
  capturedAt: number | null
}

export interface RestoreConflict {
  kind: 'target_drift' | 'symlink_changed' | 'permission' | 'path_missing' | 'unknown_change'
  detail: string
}

export type RestoreResolution = 'abort' | 'preserve' | 'explicit_confirm'

export interface RecoveryRecordLike {
  id: string
  source: { backupRef: string }
  target: { path: string }
  status: RecoveryStatus
  conflict: RestoreConflict | null
  resolution: RestoreResolution | null
}

export type ActionClass = 'A0' | 'A1' | 'A2' | 'A3' | 'A4' | 'A5'

export interface PolicyInput {
  actionKind: string
  rollbackGate: { rollbackReady: boolean; backupRef?: string; checkpointRef?: string | null }
  exposure: { public: boolean; published: boolean }
  budget: { spendCapReached?: boolean; ttlExpired?: boolean; quotaAmount?: number } | null
  explicitAuthorizePublic: boolean
  /** 外发载荷（秘密扫描用）。 */
  payload?: unknown
  targetPath?: string
}
