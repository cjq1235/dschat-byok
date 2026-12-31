/**
 * 租约 / 心跳 / 可重派性 / 冲突 / 节点能力裁决（§6.3.1、FT-H03/H09/H10/H08）。
 * 账号九项能力位归路由三源裁决；本模块只裁决节点七项基础设施位，二者正交。纯函数。
 */
import type {
  LeaseStatus,
  NodeCapabilityKey,
  NodeStatus,
  PairingStatus,
  TaskClass,
} from '../../contracts/enums.js'
import { NODE_CAPABILITY_KEYS } from '../../contracts/enums.js'
import type { RuleResult, AuditInput } from '../route/result.js'
import { failRule, passRule } from '../route/result.js'

export interface NodeLike {
  id: string
  status: NodeStatus
  pairingStatus: PairingStatus | null
  capabilities: Partial<Record<NodeCapabilityKey, boolean | 'unknown'>>
  activeLeaseCount: number
}

export interface Heartbeat {
  lastBeatAt: number
  leaseTimeoutMs: number
  heartbeatIntervalMs: number
}

export interface LeaseLike {
  id: string
  nodeRef: string
  logicalRunId: string
  taskId: string
  taskKey: string
  status: LeaseStatus
  taskClass: TaskClass
  reclaimable: boolean
  idempotencyKey: string
  heartbeat: Heartbeat
}

/** 可重派任务类（只读 / 可重复构建）；其余默认 hold。 */
export function reclaimableFor(taskClass: TaskClass): boolean {
  return taskClass === 'idempotent_read' || taskClass === 'build_test'
}

/** 节点七项基础设施位比对：unknown/false 一律拒绝，返回缺失位。 */
export function missingNodeCapabilities(
  nodeCaps: Partial<Record<NodeCapabilityKey, boolean | 'unknown'>>,
  required: NodeCapabilityKey[],
): NodeCapabilityKey[] {
  const missing: NodeCapabilityKey[] = []
  for (const cap of required) {
    if (!NODE_CAPABILITY_KEYS.includes(cap)) {
      missing.push(cap)
      continue
    }
    if (nodeCaps[cap] !== true) {missing.push(cap)}
  }
  return missing
}

/** 派发前置：节点 online 且 paired；节点能力位满足；无同 logicalRun 活跃租约冲突。 */
export function evaluateDispatch(node: NodeLike, requiredNodeCaps: NodeCapabilityKey[], activeLeases: LeaseLike[], logicalRunId: string): RuleResult<{ node: NodeLike }> {
  const base: AuditInput = { eventType: 'node_offline', outcome: 'denied', reasonCode: 'NODE_OFFLINE', subjectRef: { kind: 'node', id: node.id }, detail: null }

  if (node.status !== 'online') {
    return failRule('NODE_OFFLINE', { node }, { ...base, detail: `节点状态非 online: ${node.status}` })
  }
  if (node.pairingStatus !== 'paired') {
    return failRule('NODE_OFFLINE', { node }, { ...base, detail: `未配对: ${node.pairingStatus ?? 'null'}` })
  }

  const missing = missingNodeCapabilities(node.capabilities, requiredNodeCaps)
  if (missing.length > 0) {
    return failRule(
      'NODE_CAPABILITY_MISMATCH',
      { node },
      { eventType: 'lease_event', outcome: 'denied', reasonCode: 'NODE_CAPABILITY_MISMATCH', subjectRef: { kind: 'node', id: node.id }, detail: `节点能力位不满足: ${missing.join(',')}` },
    )
  }

  // 同 logicalRunId 已有活跃租约 → 冲突（FT-H09）。
  const conflict = hasActiveLeaseConflict(logicalRunId, activeLeases)
  if (conflict) {
    return failRule(
      'LEASE_CONFLICT',
      { node },
      { eventType: 'lease_event', outcome: 'denied', reasonCode: 'LEASE_CONFLICT', subjectRef: { kind: 'node', id: node.id }, detail: '同一 logicalRun 已有活跃租约' },
    )
  }

  return passRule({ node }, { eventType: 'lease_event', outcome: 'success', reasonCode: null, subjectRef: { kind: 'node', id: node.id }, detail: '派发前置通过' })
}

export type LeaseAction = 'accept' | 'start' | 'finish' | 'expire' | 'revoke' | 'requeue' | 'hold'

const LEASE_TRANSITIONS: Record<LeaseStatus, readonly LeaseStatus[]> = {
  proposed: ['leased'],
  leased: ['running', 'expired'],
  running: ['released', 'expired', 'revoked'],
  released: [],
  expired: ['requeued', 'hold'],
  revoked: [],
  requeued: [],
  hold: [],
}

/** 租约状态机迁移；非法迁移拒绝，状态不变。 */
export function advanceLease(lease: LeaseLike, action: LeaseAction): RuleResult<LeaseLike> {
  const nextStatus: Partial<Record<LeaseAction, LeaseStatus>> = {
    accept: 'leased',
    start: 'running',
    finish: 'released',
    expire: 'expired',
    revoke: 'revoked',
    requeue: 'requeued',
    hold: 'hold',
  }
  const target = nextStatus[action]
  if (!target) {
    return failRule(null, lease, { eventType: 'lease_event', outcome: 'denied', reasonCode: 'ILLEGAL_STATE', subjectRef: { kind: 'lease', id: lease.id }, detail: `未知租约动作 ${action}` })
  }
  if (!LEASE_TRANSITIONS[lease.status].includes(target)) {
    return failRule(
      null,
      lease,
      { eventType: 'lease_event', outcome: 'denied', reasonCode: 'ILLEGAL_STATE', subjectRef: { kind: 'lease', id: lease.id }, detail: `非法租约迁移 ${lease.status} → ${target}` },
      'ILLEGAL_STATE',
    )
  }
  const next: LeaseLike = { ...lease, status: target, heartbeat: { ...lease.heartbeat } }
  return passRule(next, { eventType: 'lease_event', outcome: 'success', reasonCode: null, subjectRef: { kind: 'lease', id: lease.id }, detail: `租约 ${lease.status} → ${target}` })
}

/** 同一 logicalRunId 活跃租约冲突检测。 */
export function hasActiveLeaseConflict(logicalRunId: string, activeLeases: LeaseLike[]): boolean {
  return activeLeases.some((l) => l.logicalRunId === logicalRunId && (l.status === 'leased' || l.status === 'running'))
}

export interface ExpiryDecision {
  lease: LeaseLike
  outcome: 'requeued' | 'hold'
}

/** 心跳是否丢失（nowMs - lastBeatAt > leaseTimeoutMs）。 */
export function heartbeatLost(lease: LeaseLike, nowMs: number): boolean {
  return nowMs - lease.heartbeat.lastBeatAt > lease.heartbeat.leaseTimeoutMs
}

/** 心跳丢失 / 租约到期：租约置 expired，记 LEASE_EXPIRED（FT-H03）。 */
export function expireLease(lease: LeaseLike): RuleResult<LeaseLike> {
  const next: LeaseLike = { ...lease, status: 'expired', heartbeat: { ...lease.heartbeat } }
  return passRule(
    next,
    { eventType: 'lease_event', outcome: 'denied', reasonCode: 'LEASE_EXPIRED', subjectRef: { kind: 'lease', id: lease.id }, detail: '心跳丢失 / 租约到期，租约 expired' },
  )
}

/**
 * 过期后可重派裁决：可重派类同幂等键新租约（requeued）；
 * 不可重派类 hold，任务 status=held，人工介入，不可被新租约抢占（FT-H09）。
 */
export function reclaimExpired(lease: LeaseLike): RuleResult<ExpiryDecision> {
  if (lease.reclaimable) {
    const next: LeaseLike = { ...lease, status: 'requeued', heartbeat: { ...lease.heartbeat } }
    return passRule(
      { lease: next, outcome: 'requeued' },
      { eventType: 'lease_event', outcome: 'success', reasonCode: 'LEASE_EXPIRED', subjectRef: { kind: 'lease', id: lease.id }, detail: '可重派任务，同幂等键新租约' },
    )
  }

  const held: LeaseLike = { ...lease, status: 'hold', heartbeat: { ...lease.heartbeat } }
  return failRule(
    'TASK_NOT_RECLAIMABLE',
    { lease: held, outcome: 'hold' },
    { eventType: 'task_lifecycle', outcome: 'denied', reasonCode: 'TASK_NOT_RECLAIMABLE', subjectRef: { kind: 'task', id: lease.taskKey }, detail: '不可重派任务 hold，任务 held，等待人工介入' },
  )
}

/** 掉线重连：配对通过回 online；不通过保持离线并转重新配对。 */
export function reconnectNode(node: NodeLike, pairingPaired: boolean): RuleResult<NodeLike> {
  if (pairingPaired) {
    return passRule({ ...node, status: 'online' }, { eventType: 'node_pairing', outcome: 'success', reasonCode: null, subjectRef: { kind: 'node', id: node.id }, detail: '重连校验通过，回 online' })
  }
  return failRule(
    'NODE_OFFLINE',
    { ...node, status: 'offline' },
    { eventType: 'node_pairing', outcome: 'denied', reasonCode: 'FINGERPRINT_MISMATCH', subjectRef: { kind: 'node', id: node.id }, detail: '重连指纹不通过，重新配对' },
  )
}
