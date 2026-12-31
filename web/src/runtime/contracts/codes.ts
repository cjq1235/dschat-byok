/**
 * P0 跨进程错误码闭集（规格 §5.9.3，共 47 个；本 PR 冻结，不增删）。
 * 全部 retriable=false：端口内不自动重试；新增错误码必须先扩规格表并补 FT。
 * 原始触发码（401/403/Provider 标识）只进审计 reasonCode，不进 Error 信封。
 */

export type ErrorCode =
  | 'CONTRACT_VERSION_UNSUPPORTED'
  | 'CONTRACT_FIELD_MISSING'
  | 'CONTRACT_FIELD_UNKNOWN'
  | 'CONTRACT_ENUM_UNKNOWN'
  | 'CONTRACT_MALFORMED_JSON'
  | 'SECRET_FIELD_FORBIDDEN'
  | 'RUN_TIMEOUT'
  | 'RUN_CANCELLED'
  | 'RUN_PROCESS_LOST'
  | 'OUTPUT_TOO_LARGE'
  | 'PATH_FORBIDDEN'
  | 'COMMAND_FORBIDDEN'
  | 'INJECTION_REJECTED'
  | 'AUTH_UNAUTHENTICATED'
  | 'AUTH_FORBIDDEN'
  | 'CHANNEL_UNAVAILABLE'
  | 'OWNER_UNASSIGNED'
  | 'OWNER_CONFLICT'
  | 'OWNER_BLOCKED_ERROR'
  | 'CREDENTIAL_ROOT_CROSS_ACCESS'
  | 'CAPABILITY_UNSUPPORTED'
  | 'EVIDENCE_BROKEN'
  | 'CHECKPOINT_MISSING'
  | 'DRAFT_NOT_SEALED'
  | 'GATE_DENIED'
  | 'EMPTY_TEXT'
  | 'SEQ_CONFLICT'
  | 'RESTORE_INVALID'
  | 'ROUTE_MISMATCH'
  | 'INVALID_DEPENDENCY_SPEC'
  | 'DEPENDENCY_NOT_FOUND'
  | 'DEPENDENCY_FAILED'
  | 'DEPENDENCY_TIMEOUT'
  | 'DUPLICATE_TASK_KEY'
  | 'CYCLE_DETECTED'
  | 'LOGICAL_RUN_STILL_RUNNING'
  | 'LOGICAL_RUN_ALREADY_COMPLETED'
  | 'SCHEDULE_LIMIT_EXCEEDED'
  | 'NODE_OFFLINE'
  | 'LEASE_EXPIRED'
  | 'LEASE_CONFLICT'
  | 'NODE_CAPABILITY_MISMATCH'
  | 'TASK_NOT_RECLAIMABLE'
  | 'BACKUP_FAILED'
  | 'BACKUP_QUOTA_EXHAUSTED'
  | 'RESTORE_CONFLICT'
  | 'POLICY_BLOCKED'

export interface ErrorCodeEntry {
  code: ErrorCode
  layer: '契约' | '执行' | '通道' | '仲裁' | '业务' | '路由' | '编排' | '节点' | '备份' | '策略'
  retriable: boolean
  disposition: string
  ftRefs: readonly string[]
}

/** §5.9.3 逐条冻结：码、层、可重试性、失败态/处置、对应 FT。 */
export const ERROR_CODES: readonly ErrorCodeEntry[] = [
  { code: 'CONTRACT_VERSION_UNSUPPORTED', layer: '契约', retriable: false, disposition: '拒绝握手，不进入消息处理', ftRefs: ['FT-A02'] },
  { code: 'CONTRACT_FIELD_MISSING', layer: '契约', retriable: false, disposition: '拒绝该消息', ftRefs: ['FT-A01', 'FT-F13', 'FT-F14'] },
  { code: 'CONTRACT_FIELD_UNKNOWN', layer: '契约', retriable: false, disposition: '拒绝该消息', ftRefs: ['FT-A03'] },
  { code: 'CONTRACT_ENUM_UNKNOWN', layer: '契约', retriable: false, disposition: '拒绝该消息', ftRefs: ['FT-A04'] },
  { code: 'CONTRACT_MALFORMED_JSON', layer: '契约', retriable: false, disposition: '拒绝该消息', ftRefs: ['FT-A05'] },
  { code: 'SECRET_FIELD_FORBIDDEN', layer: '契约', retriable: false, disposition: '拒绝并阻断，记审计', ftRefs: ['FT-C07', 'FT-I09', 'FT-C10'] },
  { code: 'RUN_TIMEOUT', layer: '执行', retriable: false, disposition: '当前 run 终止；保持当前 owner，不自动切换', ftRefs: ['FT-A09', 'FT-D05'] },
  { code: 'RUN_CANCELLED', layer: '执行', retriable: false, disposition: '终态；子进程回收；不自动重跑', ftRefs: ['FT-A10', 'FT-G12'] },
  { code: 'RUN_PROCESS_LOST', layer: '执行', retriable: false, disposition: '转 OWNER_BLOCKED；人工确认后恢复，不自动续跑', ftRefs: ['FT-A11', 'FT-H11', 'FT-G15', 'FT-D15'] },
  { code: 'OUTPUT_TOO_LARGE', layer: '执行', retriable: false, disposition: '终止当前 run；不无限缓冲', ftRefs: ['FT-A13'] },
  { code: 'PATH_FORBIDDEN', layer: '执行', retriable: false, disposition: '拒绝该操作，记审计', ftRefs: ['FT-C01', 'FT-I13'] },
  { code: 'COMMAND_FORBIDDEN', layer: '执行', retriable: false, disposition: '拒绝该命令，记审计', ftRefs: ['FT-C03'] },
  { code: 'INJECTION_REJECTED', layer: '执行', retriable: false, disposition: '拒绝并阻断，记审计', ftRefs: ['FT-C04'] },
  { code: 'AUTH_UNAUTHENTICATED', layer: '通道', retriable: false, disposition: '转 OWNER_BLOCKED', ftRefs: ['FT-D01', 'FT-D09'] },
  { code: 'AUTH_FORBIDDEN', layer: '通道', retriable: false, disposition: '转 OWNER_BLOCKED', ftRefs: ['FT-D02', 'FT-D09'] },
  { code: 'CHANNEL_UNAVAILABLE', layer: '通道', retriable: false, disposition: '保持当前 owner；当前 run 终止；不自动切换', ftRefs: ['FT-D03', 'FT-D09'] },
  { code: 'OWNER_UNASSIGNED', layer: '仲裁', retriable: false, disposition: '拒绝工具调用；停留 UNASSIGNED', ftRefs: ['FT-D04'] },
  { code: 'OWNER_CONFLICT', layer: '仲裁', retriable: false, disposition: '拒绝切换、状态不变；审计 denied；不转阻塞态', ftRefs: ['FT-D08', 'FT-D07', 'FT-D11'] },
  { code: 'OWNER_BLOCKED_ERROR', layer: '仲裁', retriable: false, disposition: '进入 OWNER_BLOCKED；人工显式确认后退出', ftRefs: ['FT-D05', 'FT-D10'] },
  { code: 'CREDENTIAL_ROOT_CROSS_ACCESS', layer: '仲裁', retriable: false, disposition: '阻断并记审计；凭据隔离', ftRefs: ['FT-C06', 'FT-C10'] },
  { code: 'CAPABILITY_UNSUPPORTED', layer: '通道', retriable: false, disposition: '零出站，转 OWNER_BLOCKED；状态 OWNER_BLOCKED', ftRefs: ['FT-D06', 'FT-D14'] },
  { code: 'EVIDENCE_BROKEN', layer: '业务', retriable: false, disposition: '拒绝进检查点；门禁拒绝', ftRefs: ['FT-E01', 'FT-E02', 'FT-E06'] },
  { code: 'CHECKPOINT_MISSING', layer: '业务', retriable: false, disposition: '拒绝续接', ftRefs: ['FT-E06'] },
  { code: 'DRAFT_NOT_SEALED', layer: '业务', retriable: false, disposition: '拒绝准入', ftRefs: ['FT-E07', 'FT-J08'] },
  { code: 'GATE_DENIED', layer: '业务', retriable: false, disposition: '拒绝生成 / 准入', ftRefs: ['FT-E03', 'FT-E08', 'FT-J08'] },
  { code: 'EMPTY_TEXT', layer: '业务', retriable: false, disposition: '拒绝草稿', ftRefs: ['FT-C02', 'FT-E09'] },
  { code: 'SEQ_CONFLICT', layer: '业务', retriable: false, disposition: '拒绝并记审计；不覆盖前者', ftRefs: ['FT-F07', 'FT-A08'] },
  { code: 'RESTORE_INVALID', layer: '业务', retriable: false, disposition: '保持删除态；转冲突人工 + 审计；绝不复活', ftRefs: ['FT-F14'] },
  { code: 'ROUTE_MISMATCH', layer: '路由', retriable: false, disposition: '终止本次 attempt；不静默换角色/账号冒充；记 route_mismatch 审计', ftRefs: ['FT-G16'] },
  { code: 'INVALID_DEPENDENCY_SPEC', layer: '编排', retriable: false, disposition: 'DAG 校验拒绝；fail-closed', ftRefs: ['FT-G07', 'FT-G09', 'FT-G17'] },
  { code: 'DEPENDENCY_NOT_FOUND', layer: '编排', retriable: false, disposition: '当前任务挂起后拒绝；不启动执行', ftRefs: ['FT-G02'] },
  { code: 'DEPENDENCY_FAILED', layer: '编排', retriable: false, disposition: '当前任务不启动；依赖链终止', ftRefs: ['FT-G03', 'FT-G04'] },
  { code: 'DEPENDENCY_TIMEOUT', layer: '编排', retriable: false, disposition: '当前任务拒绝；不自行推断上游结论', ftRefs: ['FT-G05'] },
  { code: 'DUPLICATE_TASK_KEY', layer: '编排', retriable: false, disposition: 'DAG 校验拒绝', ftRefs: ['FT-G06'] },
  { code: 'CYCLE_DETECTED', layer: '编排', retriable: false, disposition: 'DAG 校验拒绝；fail-closed', ftRefs: ['FT-G08'] },
  { code: 'LOGICAL_RUN_STILL_RUNNING', layer: '编排', retriable: false, disposition: '拒绝新 attempt；不调 Provider', ftRefs: ['FT-G10'] },
  { code: 'LOGICAL_RUN_ALREADY_COMPLETED', layer: '编排', retriable: false, disposition: '拒绝；不新建 attempt、不二次结算', ftRefs: ['FT-G11'] },
  { code: 'SCHEDULE_LIMIT_EXCEEDED', layer: '编排', retriable: false, disposition: '拒绝调度；不超界派发', ftRefs: ['FT-G14'] },
  { code: 'NODE_OFFLINE', layer: '节点', retriable: false, disposition: '不派发；转备胎链或阻塞', ftRefs: ['FT-H03'] },
  { code: 'LEASE_EXPIRED', layer: '节点', retriable: false, disposition: '在途任务挂起；按可重派性处置', ftRefs: ['FT-H05'] },
  { code: 'LEASE_CONFLICT', layer: '节点', retriable: false, disposition: '拒绝本次租约；状态不变', ftRefs: ['FT-H09'] },
  { code: 'NODE_CAPABILITY_MISMATCH', layer: '节点', retriable: false, disposition: '拒绝派发；记审计', ftRefs: ['FT-H10'] },
  { code: 'TASK_NOT_RECLAIMABLE', layer: '节点', retriable: false, disposition: '租约 hold、任务 status=held；人工介入；不自动重派、不可被新租约抢占', ftRefs: ['FT-H08'] },
  { code: 'BACKUP_FAILED', layer: '备份', retriable: false, disposition: '阻断后续破坏性动作；目标保持原状；fail-closed', ftRefs: ['FT-I01', 'FT-I03'] },
  { code: 'BACKUP_QUOTA_EXHAUSTED', layer: '备份', retriable: false, disposition: '阻断新破坏性动作；不删除在用副本', ftRefs: ['FT-I04'] },
  { code: 'RESTORE_CONFLICT', layer: '备份', retriable: false, disposition: '不静默覆盖；转人工冲突处置', ftRefs: ['FT-I06'] },
  { code: 'POLICY_BLOCKED', layer: '策略', retriable: false, disposition: '阻断动作；走预授权备胎链或人工确认', ftRefs: ['FT-I08', 'FT-I10'] },
]

export const ERROR_CODE_SET: ReadonlySet<string> = new Set(ERROR_CODES.map((e) => e.code))

/** 取消原因码闭集（§5.9.2）；与错误码闭集相互独立。 */
export const CANCEL_REASON_CODES = [
  'RUN_CANCELLED',
  'USER_REQUEST',
  'REQUEST_TIMEOUT',
  'SESSION_CLOSED',
  'TOOL_RESULT_EVICTED',
  'RESOURCE_RECLAIMED',
] as const

export type CancelReasonCode = (typeof CANCEL_REASON_CODES)[number]
