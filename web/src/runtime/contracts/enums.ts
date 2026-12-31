/**
 * P0 契约枚举闭集（规格 §5 各字段表）。闭集值一律从规格提取，实现侧不自造。
 * 数组与 JSON Schema 中的 enum 保持一致；测试双向断言。
 */

/** AdapterId 闭集（§5.2.1）；dsh-go 不在枚举内。 */
export const ADAPTER_IDS = ['adapter_claude_code', 'adapter_codex', 'adapter_gemini', 'adapter_agy', 'adapter_dsh'] as const
export type AdapterId = (typeof ADAPTER_IDS)[number]

/** ownerMode 三态（§5.3/§5.4）。 */
export const OWNER_MODES = ['deepchat_tool', 'runtime_native', 'offline'] as const
export type OwnerMode = (typeof OWNER_MODES)[number]

/** 链路标记 chainKind（§5.1.5）；新 Runtime 链路只接受 runtime_learning。 */
export const CHAIN_KINDS = ['legacy_chat', 'legacy_learning', 'runtime_learning'] as const
export type ChainKind = (typeof CHAIN_KINDS)[number]

/** RunEvent.kind 闭集（§5.5）。 */
export const RUN_EVENT_KINDS = [
  'chat_turn',
  'review',
  'retell',
  'scan_result',
  'gate_decision',
  'draft_lifecycle',
  'card_admission',
  'inbox_batch',
  'role_fallback',
  'route_mismatch',
  'account_attach',
  'owner_switch',
  'sync_event',
] as const
export type RunEventKind = (typeof RUN_EVENT_KINDS)[number]

/** AccountRefMetadata.kind 闭集（§5.2.1）。 */
export const ACCOUNT_KINDS = ['claude_code', 'codex', 'gemini', 'agy', 'dsh', 'byok'] as const
export type AccountKind = (typeof ACCOUNT_KINDS)[number]

/** AccountRefMetadata.authMethod 闭集（§5.2.1）。 */
export const AUTH_METHODS = ['oauth', 'api_key', 'device_code', 'keyless', 'byok'] as const
export type AuthMethod = (typeof AUTH_METHODS)[number]

/** Evidence.provenance 闭集（§5.6）。 */
export const PROVENANCES = ['model_qa', 'learner_retell', 'runtime_scan'] as const
export type Provenance = (typeof PROVENANCES)[number]

/** 账号 / Adapter 九项能力布尔位（§5.9.4；与 requiredCapabilities 对齐）。 */
export const ACCOUNT_CAPABILITY_KEYS = [
  'tools',
  'files',
  'speech',
  'headless',
  'streaming',
  'structuredOutput',
  'mcp',
  'hooks',
  'sessionResume',
] as const
export type AccountCapabilityKey = (typeof ACCOUNT_CAPABILITY_KEYS)[number]

/** 节点七项基础设施位（§5.10.1；与账号九位正交，不做三源交集）。 */
export const NODE_CAPABILITY_KEYS = [
  'clone',
  'build',
  'benchmark',
  'container',
  'gpu',
  'local_toolchain',
  'local_model',
] as const
export type NodeCapabilityKey = (typeof NODE_CAPABILITY_KEYS)[number]

/** ToolOwnership.state 闭集（§5.4；状态名，不是错误码）。 */
export const OWNERSHIP_STATES = ['UNASSIGNED', 'DEEPCHAT_TOOL', 'RUNTIME_NATIVE', 'OFFLINE', 'OWNER_BLOCKED'] as const
export type OwnershipState = (typeof OWNERSHIP_STATES)[number]

/** LearningCheckpoint.teachingPhase 闭集（§5.7）。 */
export const TEACHING_PHASES = ['modeled', 'guided', 'independent'] as const
export type TeachingPhase = (typeof TEACHING_PHASES)[number]

/** LearningCheckpoint.retellState 闭集（§5.7）。 */
export const RETELL_STATES = ['none', 'pending', 'corrected', 'not_applicable'] as const
export type RetellState = (typeof RETELL_STATES)[number]

/** LearningCheckpoint.gateStatus 闭集（§5.7）。 */
export const GATE_STATUSES = ['open', 'passed', 'denied', 'blocked'] as const
export type GateStatus = (typeof GATE_STATUSES)[number]

/** CardDraft.cardType 闭集（§5.8.1）。 */
export const CARD_TYPES = ['qa', 'cloze', 'recall'] as const
export type CardType = (typeof CARD_TYPES)[number]

/** CardDraft.status 闭集（§5.8.1）。 */
export const DRAFT_STATUSES = ['draft', 'sealed', 'confirmed'] as const
export type DraftStatus = (typeof DRAFT_STATUSES)[number]

/** 收件箱 / 草稿准入轨道状态闭集（§5.8.1/§5.8.2）。 */
export const INBOX_STATES = ['pending', 'admitted', 'rejected', 'discarded'] as const
export type InboxState = (typeof INBOX_STATES)[number]

/** admissionTrack 闭集（§5.8.1/§5.8.3）。 */
export const ADMISSION_TRACKS = ['user_explicit', 'ai_discovered'] as const
export type AdmissionTrack = (typeof ADMISSION_TRACKS)[number]

/** CardAdmission.decision 闭集（§5.8.3）。 */
export const ADMISSION_DECISIONS = ['admitted', 'rejected'] as const
export type AdmissionDecision = (typeof ADMISSION_DECISIONS)[number]

/** CapabilityReport.platform 闭集（§5.9.4）。 */
export const PLATFORMS = ['windows', 'linux', 'macos', 'wsl', 'container'] as const
export type Platform = (typeof PLATFORMS)[number]

/** AuditEvent.outcome 闭集（§5.9.5）。 */
export const AUDIT_OUTCOMES = ['success', 'denied', 'blocked', 'failed', 'skipped', 'cancelled'] as const
export type AuditOutcome = (typeof AUDIT_OUTCOMES)[number]

/** AuditEvent.eventType 闭集（§5.9.5；与 RunEvent.kind 各自独立闭集）。 */
export const AUDIT_EVENT_TYPES = [
  'session_lifecycle',
  'tool_invocation',
  'gate_decision',
  'draft_lifecycle',
  'card_admission',
  'inbox_batch',
  'role_fallback',
  'route_mismatch',
  'account_attach',
  'account_detach',
  'owner_switch',
  'sync_enable',
  'sync_disable',
  'sync_apply',
  'sync_conflict',
  'sync_resolve',
  'device_enroll',
  'device_revoke',
  'archive_import',
  'archive_export',
  'entity_delete',
  'track_lifecycle',
  'task_lifecycle',
  'lease_event',
  'node_pairing',
  'node_offline',
  'backup_capture',
  'restore_attempt',
  'policy_decision',
] as const
export type AuditEventType = (typeof AUDIT_EVENT_TYPES)[number]

/** ExecutionNode.deviceKind 闭集（§5.10.1；macos_air_m3 为保留位，不列当前验收）。 */
export const DEVICE_KINDS = ['windows_primary', 'remote_exec_node', 'local_sidecar', 'macos_air_m3'] as const
export type DeviceKind = (typeof DEVICE_KINDS)[number]

/** ExecutionNode.role 闭集（§5.10.1；与 deviceKind 解耦）。 */
export const NODE_ROLES = ['controller', 'node', 'controller_and_node'] as const
export type NodeRole = (typeof NODE_ROLES)[number]

/** ExecutionNode.status 闭集（§6.3.1）。 */
export const NODE_STATUSES = ['registered', 'online', 'offline', 'orphaned', 'decommissioned'] as const
export type NodeStatus = (typeof NODE_STATUSES)[number]

/** NodePairing.status 闭集（§6.3.1）。 */
export const PAIRING_STATUSES = [
  'initiated',
  'awaiting_confirm',
  'paired',
  'pairing_rejected',
  'pairing_expired',
  'revoked',
] as const
export type PairingStatus = (typeof PAIRING_STATUSES)[number]

/** NodeLease.status 闭集（§6.3.1）。 */
export const LEASE_STATUSES = ['proposed', 'leased', 'running', 'released', 'expired', 'revoked', 'requeued', 'hold'] as const
export type LeaseStatus = (typeof LEASE_STATUSES)[number]

/** NodeLease.taskClass 闭集（§5.10.1）。 */
export const TASK_CLASSES = ['idempotent_read', 'build_test', 'non_idempotent_write', 'deploy', 'paid', 'public_net'] as const
export type TaskClass = (typeof TASK_CLASSES)[number]

/** BackupRecord.kind 闭集（§5.10.2）。 */
export const BACKUP_KINDS = ['out_of_workspace_physical', 'env_config_export'] as const
export type BackupKind = (typeof BACKUP_KINDS)[number]

/** BackupRecord.status 九态闭集（§6.5.1）。 */
export const BACKUP_STATUSES = [
  'pending',
  'capturing',
  'recorded',
  'capture_failed',
  'restoring',
  'restored',
  'restore_failed',
  'superseded',
  'cleaned',
] as const
export type BackupStatus = (typeof BACKUP_STATUSES)[number]

/** WorkspaceCheckpoint.status 闭集（§6.5.1）。 */
export const CHECKPOINT_STATUSES = ['created', 'committed', 'prunable', 'pruned', 'reverted'] as const
export type CheckpointStatus = (typeof CHECKPOINT_STATUSES)[number]

/** IrreversibleActionPolicy.actionKind 闭集（§5.10.2）。 */
export const ACTION_KINDS = [
  'public_upload',
  'publish_release',
  'external_pr',
  'paid_api_call',
  'cloud_gpu_alloc',
  'dependency_install',
  'container_pull',
] as const
export type ActionKind = (typeof ACTION_KINDS)[number]

/** IrreversibleActionPolicy.actionClass 闭集（§6.5.2）。 */
export const ACTION_CLASSES = ['A0', 'A1', 'A2', 'A3', 'A4', 'A5'] as const
export type ActionClass = (typeof ACTION_CLASSES)[number]

/** IrreversibleActionPolicy.decision 闭集（§5.10.2）。 */
export const POLICY_DECISIONS = ['ALLOWED_AUTO', 'REDIRECTED_PRIVATE', 'BUDGET_BLOCKED', 'DEFERRED_REPORT'] as const
export type PolicyDecision = (typeof POLICY_DECISIONS)[number]

/** RecoveryRecord.trigger.reason 闭集（§5.10.2）。 */
export const RECOVERY_TRIGGER_REASONS = ['rollback', 'manual_restore', 'orphan_reclaim', 'action_failure'] as const
export type RecoveryTriggerReason = (typeof RECOVERY_TRIGGER_REASONS)[number]

/** RecoveryRecord.conflict.conflictKind 闭集（§5.10.2）。 */
export const CONFLICT_KINDS = ['target_drift', 'symlink_changed', 'permission', 'path_missing', 'unknown_change'] as const
export type ConflictKind = (typeof CONFLICT_KINDS)[number]

/** RecoveryRecord.conflict.resolution 闭集（§6.5.3）。 */
export const CONFLICT_RESOLUTIONS = ['abort', 'preserve', 'explicit_confirm'] as const
export type ConflictResolution = (typeof CONFLICT_RESOLUTIONS)[number]

/** RecoveryRecord.status 闭集（§5.10.2）。 */
export const RECOVERY_STATUSES = ['planned', 'verifying', 'applied', 'failed', 'conflicted'] as const
export type RecoveryStatus = (typeof RECOVERY_STATUSES)[number]

/** Track.status 闭集（§5.10.3）。 */
export const TRACK_STATUSES = ['queued', 'dispatch', 'completed', 'partial', 'timed_out', 'failed'] as const
export type TrackStatus = (typeof TRACK_STATUSES)[number]

/** Task.status 闭集（§5.10.3）。 */
export const TASK_STATUSES = [
  'queued',
  'blocked',
  'dispatch',
  'completed',
  'partial',
  'timed_out',
  'failed',
  'skipped',
  'held',
] as const
export type TaskStatus = (typeof TASK_STATUSES)[number]

/** Task/RoleRoute.role 闭集（§5.10.3；编排职责位，与 AdapterId/accountRef 正交）。 */
export const ROLES = ['reader', 'executor', 'reviewer'] as const
export type Role = (typeof ROLES)[number]

/** RoleRoute.status 闭集（§5.10.3）。 */
export const ROUTE_STATUSES = ['pending', 'matched', 'mismatch', 'exhausted'] as const
export type RouteStatus = (typeof ROUTE_STATUSES)[number]

/** LogicalRun.status 闭集（§5.10.3）。 */
export const LOGICAL_RUN_STATUSES = ['settling', 'completed', 'failed', 'cancelled'] as const
export type LogicalRunStatus = (typeof LOGICAL_RUN_STATUSES)[number]

/** Attempt.status 闭集（§5.10.3）。 */
export const ATTEMPT_STATUSES = ['pending', 'running', 'succeeded', 'failed', 'cancelled', 'blocked'] as const
export type AttemptStatus = (typeof ATTEMPT_STATUSES)[number]

/** 同步实体 entityKind 六成员冻结闭集（§5.11.1）。本地专属实体与 ReviewHistory 不接受。 */
export const SYNC_ENTITY_KINDS = [
  'LearningWorkspace',
  'LearningQa',
  'LearningCheckpoint',
  'CardDraft',
  'FlashCard',
  'CardGroup',
] as const
export type SyncEntityKind = (typeof SYNC_ENTITY_KINDS)[number]

/** OfflineQueueItem.opType 闭集（§5.11.2）。 */
export const QUEUE_OP_TYPES = ['upsert', 'delete', 'restore'] as const
export type QueueOpType = (typeof QUEUE_OP_TYPES)[number]

/** OfflineQueueItem.status 五态闭集（§5.11.2）。 */
export const QUEUE_STATUSES = ['pending', 'applied', 'conflict', 'quarantined', 'cancelled'] as const
export type QueueStatus = (typeof QUEUE_STATUSES)[number]
