/**
 * 备份 / 恢复 / 策略规则输入类型（对齐 §5.10.10/11/12 与 PR1 冻结 schema 闭集）。
 */
import type { ActionClass as ActionClassEnum, BackupKind, BackupStatus, RecoveryStatus } from '../../contracts/enums.js'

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

export type ActionClass = ActionClassEnum

export interface BackupGateInput {
  recorded: boolean
  kind?: BackupKind
  /** 外部备份是否已把旧未跟踪清单纳入留痕（A2 要求）。 */
  untrackedIncluded?: boolean
}

export interface CheckpointGateInput {
  committed: boolean
  baselineManifestOk?: boolean
  oldUntrackedListOk?: boolean
  newListOk?: boolean
}

export interface PolicyInput {
  /** 外部动作 actionKind（PR1 ACTION_KINDS 七项闭集）；与 actionClass 二选一，优先按 kind 映射。 */
  actionKind?: string
  /** 规则输出动作分类 A0–A5；未给 actionKind 时由上层规则标注。 */
  actionClass?: ActionClassEnum
  backupGate?: BackupGateInput
  checkpointGate?: CheckpointGateInput
  preAuthorized: boolean
  /** A3：环境快照是否就位。 */
  envSnapshotReady?: boolean
  /** A3：是否存在静默改动宿主配置。 */
  hostConfigChangedSilently?: boolean
  /** A5：仓库 / 镜像白名单是否命中。 */
  whitelistMatched?: boolean
  exposure: { public: boolean; published: boolean }
  budget: { spendCapReached?: boolean; ttlExpired?: boolean; quotaAmount?: number } | null
  explicitAuthorizePublic: boolean
  /** 外发载荷（秘密扫描用）。 */
  payload?: unknown
  targetPath?: string
}

export interface PolicyGateCheck {
  gate: string
  required: boolean
  satisfied: boolean
  detail: string
}
