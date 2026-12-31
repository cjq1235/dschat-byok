/**
 * Fake Node 管理器（PR3 集成层）：裁决复用 PR2 rules/node、rules/dag、rules/route 纯函数。
 * 配对六态与指纹禁 TOFU；租约派发/心跳/到期/掉线；可重派类同幂等键新租约 requeued 去重；
 * 不可重派类 hold + 任务 held + TASK_NOT_RECLAIMABLE；掉线不续发新任务 NODE_OFFLINE；
 * 重启孤儿在途 RUN_PROCESS_LOST；七项基础设施能力位裁决；备胎四环留痕。
 */
import type {
  DeviceKind, NodeCapabilityKey, NodeRole, NodeStatus, PairingStatus, TaskClass,
} from '../contracts/enums.js'
import {
  registerNode,
} from '../rules/node/registration.js'
import {
  transitionPairing,
  fingerprintsMatch,
  type PairingFingerprints,
  type PairingState,
} from '../rules/node/pairing.js'
import {
  evaluateDispatch,
  advanceLease,
  expireLease,
  reclaimExpired,
  heartbeatLost,
  reconnectNode,
  reclaimableFor,
  type LeaseLike,
  type NodeLike,
} from '../rules/node/lease.js'
import {
  selectFallback,
  recordFallback,
  type FallbackChainEntry,
  type FallbackRecord,
} from '../rules/route/routing.js'
import type { DeterministicClock, IdFactory } from './clock.js'
import { makeError, ok, fail, type PortResult } from './errors.js'
import type { AuditCollector } from './audit.js'

export interface NodeRegistrationInput {
  id: string
  alias: string
  deviceKind: DeviceKind
  role: NodeRole
}

export interface LeaseDispatchRequest {
  logicalRunId: string
  taskId: string
  taskKey: string
  taskClass: TaskClass
  idempotencyKey: string
  requiredNodeCaps: NodeCapabilityKey[]
  leaseTimeoutMs: number
  heartbeatIntervalMs: number
}

interface TrackedLease extends LeaseLike {
  /** 租约状态迁移时间线（leased/running → expired → requeued/hold），供证据落盘复核。 */
  history: string[]
}

interface FakeTask {
  taskId: string
  taskKey: string
  status: 'dispatched' | 'held'
  history: string[]
}

interface FakeNodeState extends NodeLike {
  alias: string
  deviceKind: DeviceKind
  role: NodeRole
  pairing: PairingState | null
  leases: TrackedLease[]
}

export interface FakeNodeManager {
  register(input: NodeRegistrationInput): PortResult<{ nodeId: string }>
  sendPairing(nodeId: string, fingerprints: PairingFingerprints): PortResult<{ pairingStatus: PairingStatus }>
  confirmPairing(nodeId: string, presented: PairingFingerprints, nowMs: number): PortResult<{ pairingStatus: PairingStatus }>
  dispatch(nodeId: string, req: LeaseDispatchRequest): PortResult<{ leaseId: string; status: LeaseLike['status'] }>
  beat(nodeId: string, leaseId: string, nowMs: number): PortResult<{ leaseId: string }>
  snapshotExpired(nodeId: string, nowMs: number): PortResult<{ leaseId: string; status: LeaseLike['status'] }>
  expireNode(nodeId: string, nowMs: number): PortResult<{ leaseId: string; outcome: 'requeued' | 'hold' }>
  reconnect(nodeId: string, pairingPaired: boolean): PortResult<{ status: NodeStatus }>
  orphanReclaim(nodeId: string): PortResult<{ runLost: boolean }>
  selectFallback(chain: FallbackChainEntry[], role: string): { ring: string | null; assignment: { id: string } | null; exhausted: boolean }
  recordFallback(logicalRunId: string, attemptId: string, from: { adapterId: string; accountRef: string | null; reasonCode: string }, to: { adapterId: string; accountRef: string | null; modelRef?: string }, reasonCode: string): FallbackRecord
  describe(nodeId: string): FakeNodeState | null
  describeTask(taskKey: string): FakeTask | null
  listTasks(): FakeTask[]
}

export function makeNodeManager(
  clock: DeterministicClock,
  ids: IdFactory,
  audit: AuditCollector,
): FakeNodeManager {
  const nodes = new Map<string, FakeNodeState>()
  const tasks = new Map<string, FakeTask>()

  function toNodeLike(n: FakeNodeState): NodeLike {
    return { id: n.id, status: n.status, pairingStatus: n.pairingStatus, capabilities: n.capabilities, activeLeaseCount: n.activeLeaseCount }
  }

  function recordAudit(result: { audit: import('../rules/route/result.js').AuditInput | null }) {
    if (result.audit) {
      audit.record({
        eventType: result.audit.eventType,
        outcome: result.audit.outcome,
        reasonCode: result.audit.reasonCode ?? null,
        subjectRef: result.audit.subjectRef ?? null,
        detail: result.audit.detail ?? null,
        ownerMode: result.audit.ownerMode ?? null,
      })
    }
  }

  return {
    register(input) {
      const result = registerNode(input)
      recordAudit(result)
      if (!result.ok) {
        return fail(makeError(ids, result.code ?? 'CONTRACT_ENUM_UNKNOWN', '节点登记被拒', null))
      }
      const node: FakeNodeState = {
        id: input.id,
        alias: input.alias,
        deviceKind: input.deviceKind,
        role: input.role,
        status: 'registered',
        pairingStatus: null,
        capabilities: { clone: true, build: true, benchmark: true, container: true, gpu: false, local_toolchain: true, local_model: false },
        activeLeaseCount: 0,
        pairing: null,
        leases: [],
      }
      nodes.set(node.id, node)
      return ok({ nodeId: node.id })
    },

    sendPairing(nodeId, fingerprints) {
      const node = nodes.get(nodeId)
      if (!node) {return fail(makeError(ids, 'NODE_OFFLINE', '节点不存在', null))}
      const state: PairingState = { id: ids.next('pair'), nodeId, status: 'initiated', trustAnchor: fingerprints }
      const result = transitionPairing(state, { action: 'send' })
      recordAudit(result)
      if (!result.ok) {return fail(makeError(ids, result.code ?? 'OWNER_CONFLICT', '配对发起被拒', null))}
      node.pairing = result.state
      node.pairingStatus = result.state.status
      return ok({ pairingStatus: result.state.status })
    },

    confirmPairing(nodeId, presented, nowMs) {
      const node = nodes.get(nodeId)
      if (!node || !node.pairing) {return fail(makeError(ids, 'NODE_OFFLINE', '节点或配对不存在', null))}
      const result = transitionPairing(node.pairing, { action: 'confirm', presented, nowMs })
      recordAudit(result)
      if (!result.ok) {
        node.pairing = result.state
        node.pairingStatus = result.state.status
        return fail(makeError(ids, 'NODE_CAPABILITY_MISMATCH', '指纹不匹配，拒绝配对且不降级 TOFU', null, 'FINGERPRINT_MISMATCH'))
      }
      node.pairing = result.state
      node.pairingStatus = result.state.status
      node.status = 'online'
      return ok({ pairingStatus: result.state.status })
    },

    dispatch(nodeId, req) {
      const node = nodes.get(nodeId)
      if (!node) {return fail(makeError(ids, 'NODE_OFFLINE', '节点不存在', null))}
      // 已 held 的不可重派任务不被后续新租约抢占：拒绝再派，任务仍 held。
      const heldTask = tasks.get(req.taskKey)
      if (heldTask?.status === 'held') {
        return fail(makeError(ids, 'TASK_NOT_RECLAIMABLE', `任务 ${req.taskKey} 已 held，等待人工介入，不被新租约抢占`, null, req.taskKey))
      }
      const activeLeases = node.leases.filter((l) => l.status === 'leased' || l.status === 'running')
      const result = evaluateDispatch(toNodeLike(node), req.requiredNodeCaps, activeLeases, req.logicalRunId)
      recordAudit(result)
      if (!result.ok) {
        return fail(makeError(ids, result.code ?? 'NODE_OFFLINE', '派发前置未通过', null))
      }
      const lease: TrackedLease = {
        id: ids.next('lease'),
        nodeRef: nodeId,
        logicalRunId: req.logicalRunId,
        taskId: req.taskId,
        taskKey: req.taskKey,
        status: 'proposed',
        taskClass: req.taskClass,
        reclaimable: reclaimableFor(req.taskClass),
        idempotencyKey: req.idempotencyKey,
        heartbeat: { lastBeatAt: clock.now(), leaseTimeoutMs: req.leaseTimeoutMs, heartbeatIntervalMs: req.heartbeatIntervalMs },
        history: ['proposed'],
      }
      const accepted = advanceLease(lease, 'accept')
      recordAudit(accepted)
      const running = advanceLease(accepted.state, 'start')
      recordAudit(running)
      const tracked: TrackedLease = { ...running.state, history: [...lease.history, 'leased', 'running'] }
      node.leases.push(tracked)
      node.activeLeaseCount += 1
      tasks.set(req.taskKey, { taskId: req.taskId, taskKey: req.taskKey, status: 'dispatched', history: ['dispatched'] })
      return ok({ leaseId: tracked.id, status: tracked.status })
    },

    beat(nodeId, leaseId, nowMs) {
      const node = nodes.get(nodeId)
      const lease = node?.leases.find((l) => l.id === leaseId)
      if (!node || !lease) {return fail(makeError(ids, 'NODE_OFFLINE', '节点或租约不存在', null))}
      lease.heartbeat.lastBeatAt = nowMs
      return ok({ leaseId })
    },

    snapshotExpired(nodeId, nowMs) {
      const node = nodes.get(nodeId)
      if (!node) {return fail(makeError(ids, 'NODE_OFFLINE', '节点不存在', null))}
      const active = node.leases.find((l) => l.status === 'leased' || l.status === 'running')
      if (!active) {return fail(makeError(ids, 'LEASE_EXPIRED', '无在途租约', null))}
      if (!heartbeatLost(active, nowMs)) {
        return fail(makeError(ids, 'LEASE_EXPIRED', '心跳未丢失', null))
      }
      const expired = expireLease(active)
      recordAudit(expired)
      active.status = expired.state.status
      active.history.push('expired')
      return ok({ leaseId: active.id, status: active.status })
    },

    expireNode(nodeId, nowMs) {
      const node = nodes.get(nodeId)
      if (!node) {return fail(makeError(ids, 'NODE_OFFLINE', '节点不存在', null))}
      const active = node.leases.find((l) => l.status === 'leased' || l.status === 'running' || l.status === 'expired')
      if (!active) {return fail(makeError(ids, 'LEASE_EXPIRED', '无在途租约', null))}
      if (!heartbeatLost(active, nowMs)) {
        return fail(makeError(ids, 'LEASE_EXPIRED', '心跳未丢失', null))
      }
      if (active.status !== 'expired') {
        const expired = expireLease(active)
        recordAudit(expired)
        active.status = expired.state.status
        active.history.push('expired')
      }
      const reclaimed = reclaimExpired(active)
      recordAudit(reclaimed)
      active.status = reclaimed.state.lease.status
      active.history.push(reclaimed.state.outcome === 'hold' ? 'hold' : 'requeued')
      if (reclaimed.state.outcome === 'hold') {
        node.activeLeaseCount = Math.max(0, node.activeLeaseCount - 1)
        const task = tasks.get(active.taskKey)
        if (task) {
          task.status = 'held'
          task.history.push('held')
        } else {
          tasks.set(active.taskKey, { taskId: active.taskId, taskKey: active.taskKey, status: 'held', history: ['held'] })
        }
        return fail(makeError(ids, 'TASK_NOT_RECLAIMABLE', '不可重派任务 hold，等待人工介入', null, active.taskKey))
      }
      return ok({ leaseId: active.id, outcome: 'requeued' })
    },

    reconnect(nodeId, pairingPaired) {
      const node = nodes.get(nodeId)
      if (!node) {return fail(makeError(ids, 'NODE_OFFLINE', '节点不存在', null))}
      const result = reconnectNode(toNodeLike(node), pairingPaired)
      recordAudit(result)
      if (!result.ok) {
        node.status = result.state.status
        // 坏指纹重连：配对状态真实迁移到 pairing_rejected，不沿用旧凭据，须重新发起配对。
        if (node.pairing) {
          node.pairing = { ...node.pairing, status: 'pairing_rejected' }
        }
        node.pairingStatus = 'pairing_rejected'
        return fail(makeError(ids, 'NODE_OFFLINE', '重连指纹不通过，重新配对', null, 'FINGERPRINT_MISMATCH'))
      }
      node.status = result.state.status
      return ok({ status: result.state.status })
    },

    orphanReclaim(nodeId) {
      const node = nodes.get(nodeId)
      if (!node) {return fail(makeError(ids, 'NODE_OFFLINE', '节点不存在', null))}
      const active = node.leases.filter((l) => l.status === 'leased' || l.status === 'running')
      for (const lease of active) {
        audit.record({
          eventType: 'task_lifecycle',
          outcome: 'failed',
          reasonCode: 'RUN_PROCESS_LOST',
          subjectRef: { kind: 'lease', id: lease.id },
          detail: '重启孤儿在途 run，不可自动续跑',
        })
        lease.status = 'revoked'
      }
      node.activeLeaseCount = 0
      node.status = 'orphaned'
      return ok({ runLost: active.length > 0 })
    },

    selectFallback(chain, role) {
      const sel = selectFallback(chain, role)
      return { ring: sel.ring, assignment: sel.assignment ? { id: sel.assignment.id } : null, exhausted: sel.exhausted }
    },

    recordFallback(logicalRunId, attemptId, from, to, reasonCode) {
      const { record, audit: ruleAudit } = recordFallback(logicalRunId, attemptId, from, to, reasonCode)
      audit.record({
        eventType: ruleAudit.eventType,
        outcome: ruleAudit.outcome,
        reasonCode: ruleAudit.reasonCode ?? null,
        subjectRef: ruleAudit.subjectRef ?? null,
        detail: ruleAudit.detail ?? null,
        ownerMode: ruleAudit.ownerMode ?? null,
      })
      return record
    },

    describe(nodeId) {
      return nodes.get(nodeId) ?? null
    },

    describeTask(taskKey) {
      return tasks.get(taskKey) ?? null
    },

    listTasks() {
      return [...tasks.values()].map((t) => ({ ...t, history: [...t.history] }))
    },
  }
}

export { fingerprintsMatch }
