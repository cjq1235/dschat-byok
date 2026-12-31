/**
 * 异常链 2：节点掉线 + 备胎 / 幂等驱动器（PR3 L2）。
 * 在途任务掉线、心跳丢失 → LEASE_EXPIRED；可重派类同幂等键新租约 requeued 且结果去重；
 * 不可重派类 hold + 任务 held + TASK_NOT_RECLAIMABLE；预授权备胎按四环留痕切换，未授权不切；
 * 掉线期间新任务拒派 NODE_OFFLINE；重启孤儿在途 RUN_PROCESS_LOST。
 * 复用 PR2 rules/node、rules/route 纯函数；纯内存确定性。
 */
import type { FakeWorld } from './common.js'
import type { FallbackChainEntry } from '../../rules/route/routing.js'

export interface LeaseRecord {
  leaseId: string
  taskKey: string
  taskClass: string
  status: string
  idempotencyKey: string
  outcome: 'requeued' | 'hold' | 'active'
  history: string[]
}

export interface TaskRecord {
  taskId: string
  taskKey: string
  status: string
  history: string[]
}

export interface ChainNodeResult {
  paired: boolean
  leases: LeaseRecord[]
  tasks: TaskRecord[]
  fallback: { ring: string | null; toAdapter: string | null; exhausted: boolean; reasonCode: string }
  offlineDispatch: { code: string | null }
  orphan: { runLost: boolean; code: string | null }
  holdCode: string | null
  pairingRejected: { rejected: boolean; code: string | null }
}

const FP = {
  deviceFingerprint: 'fp_node_a_aaaa',
  peerDeviceFingerprint: 'fp_ctrl_b_bbbb',
  hostKeyFingerprint: 'hk_0001',
}

function pairNode(world: FakeWorld, id: string): boolean {
  world.nodes.register({ id, alias: id, deviceKind: 'windows_primary', role: 'controller' })
  world.nodes.sendPairing(id, FP)
  const confirm = world.nodes.confirmPairing(id, {
    deviceFingerprint: FP.peerDeviceFingerprint,
    peerDeviceFingerprint: FP.deviceFingerprint,
    hostKeyFingerprint: FP.hostKeyFingerprint,
  }, world.clock.now())
  return confirm.ok
}

function leaseHistory(world: FakeWorld, nodeId: string): string[] {
  const node = world.nodes.describe(nodeId)
  const last = node?.leases.at(-1)
  return last ? [...last.history] : []
}

export async function runChainNode(world: FakeWorld): Promise<ChainNodeResult> {
  const paired = pairNode(world, 'node_ctrl_01')
  const leases: LeaseRecord[] = []

  // 2. 可重派任务（idempotent_read）派发 → 心跳丢失 → requeued；同幂等键新租约去重。
  const reclaimable = world.nodes.dispatch('node_ctrl_01', {
    logicalRunId: 'lr_read_01',
    taskId: 'task_read_01',
    taskKey: 'reader',
    taskClass: 'idempotent_read',
    idempotencyKey: 'idem_read_01',
    requiredNodeCaps: ['clone', 'build'],
    leaseTimeoutMs: 10_000,
    heartbeatIntervalMs: 1_000,
  })
  if (reclaimable.ok) {
    leases.push({ leaseId: reclaimable.value.leaseId, taskKey: 'reader', taskClass: 'idempotent_read', status: reclaimable.value.status, idempotencyKey: 'idem_read_01', outcome: 'active', history: leaseHistory(world, 'node_ctrl_01') })
  }
  world.clock.advance(15_000)
  const expiredReclaim = world.nodes.expireNode('node_ctrl_01', world.clock.now())
  if (expiredReclaim.ok) {
    leases.push({ leaseId: expiredReclaim.value.leaseId, taskKey: 'reader', taskClass: 'idempotent_read', status: 'requeued', idempotencyKey: 'idem_read_01', outcome: 'requeued', history: leaseHistory(world, 'node_ctrl_01') })
    const redispatch = world.nodes.dispatch('node_ctrl_01', {
      logicalRunId: 'lr_read_01',
      taskId: 'task_read_01',
      taskKey: 'reader',
      taskClass: 'idempotent_read',
      idempotencyKey: 'idem_read_01',
      requiredNodeCaps: ['clone', 'build'],
      leaseTimeoutMs: 10_000,
      heartbeatIntervalMs: 1_000,
    })
    if (redispatch.ok) {
      leases.push({ leaseId: redispatch.value.leaseId, taskKey: 'reader', taskClass: 'idempotent_read', status: redispatch.value.status, idempotencyKey: 'idem_read_01', outcome: 'requeued', history: leaseHistory(world, 'node_ctrl_01') })
    }
  }

  // 3. 不可重派任务（独立节点）→ hold + TASK_NOT_RECLAIMABLE，任务 held，人工介入不自动重派。
  pairNode(world, 'node_ctrl_02')
  const nonReclaimable = world.nodes.dispatch('node_ctrl_02', {
    logicalRunId: 'lr_write_01',
    taskId: 'task_write_01',
    taskKey: 'executor',
    taskClass: 'non_idempotent_write',
    idempotencyKey: 'idem_write_01',
    requiredNodeCaps: ['clone', 'build'],
    leaseTimeoutMs: 10_000,
    heartbeatIntervalMs: 1_000,
  })
  let holdCode: string | null = null
  if (nonReclaimable.ok) {
    leases.push({ leaseId: nonReclaimable.value.leaseId, taskKey: 'executor', taskClass: 'non_idempotent_write', status: nonReclaimable.value.status, idempotencyKey: 'idem_write_01', outcome: 'active', history: leaseHistory(world, 'node_ctrl_02') })
  }
  world.clock.advance(15_000)
  const expiredHold = world.nodes.expireNode('node_ctrl_02', world.clock.now())
  if (!expiredHold.ok) {
    holdCode = expiredHold.error.code
    const node2 = world.nodes.describe('node_ctrl_02')
    const holdLease = node2?.leases[0]
    leases.push({ leaseId: holdLease?.id ?? '', taskKey: 'executor', taskClass: 'non_idempotent_write', status: holdLease?.status ?? 'hold', idempotencyKey: 'idem_write_01', outcome: 'hold', history: holdLease ? [...holdLease.history] : [] })
  }

  // 4. 备胎四环：same_role_alt 预授权命中；未授权条目跳过。
  const chain: FallbackChainEntry[] = [
    { kind: 'same_role_alt', ref: 'alt-reader', assignment: { id: 'asg_alt', adapterId: 'adapter_codex', accountRef: 'acct_ref_00000002', modelRef: 'default', preAuthorized: true, role: 'reader' } },
    { kind: 'declared_cheap_api', ref: 'cheap', assignment: { id: 'asg_cheap', adapterId: 'adapter_dsh', accountRef: 'acct_ref_00000003', modelRef: 'cheap', preAuthorized: false, role: 'reader' } },
  ]
  const sel = world.nodes.selectFallback(chain, 'reader')
  let fallbackReason = 'ROUTE_MISMATCH'
  let toAdapter: string | null = null
  if (sel.assignment) {
    const rec = world.nodes.recordFallback('lr_read_01', 'attempt_01', { adapterId: 'adapter_dsh', accountRef: 'acct_ref_00000001', reasonCode: 'CHANNEL_UNAVAILABLE' }, { adapterId: 'adapter_codex', accountRef: 'acct_ref_00000002', modelRef: 'default' }, 'CHANNEL_UNAVAILABLE')
    fallbackReason = rec.reasonCode
    toAdapter = rec.to.adapterId
  }

  // 5. 掉线期间新任务拒派 NODE_OFFLINE；坏指纹重连 → 配对真实迁移 pairing_rejected。
  const node = world.nodes.describe('node_ctrl_01')
  if (node) {
    node.status = 'offline'
  }
  const offlineDispatch = world.nodes.dispatch('node_ctrl_01', {
    logicalRunId: 'lr_offline_01',
    taskId: 'task_offline_01',
    taskKey: 'reviewer',
    taskClass: 'idempotent_read',
    idempotencyKey: 'idem_offline_01',
    requiredNodeCaps: ['clone'],
    leaseTimeoutMs: 10_000,
    heartbeatIntervalMs: 1_000,
  })
  const badReconnect = world.nodes.reconnect('node_ctrl_01', false)
  const pairingRejected = { rejected: !badReconnect.ok, code: badReconnect.ok ? null : badReconnect.error.code }

  // 6. 重启孤儿回收：在途 run RUN_PROCESS_LOST。
  const orphan = world.nodes.orphanReclaim('node_ctrl_01')

  const tasks: TaskRecord[] = world.nodes.listTasks().map((t) => ({ taskId: t.taskId, taskKey: t.taskKey, status: t.status, history: [...t.history] }))

  return {
    paired,
    leases,
    tasks,
    fallback: { ring: sel.ring, toAdapter, exhausted: sel.exhausted, reasonCode: fallbackReason },
    offlineDispatch: { code: offlineDispatch.ok ? null : offlineDispatch.error.code },
    orphan: { runLost: orphan.ok ? orphan.value.runLost : false, code: orphan.ok ? null : orphan.error.code },
    holdCode,
    pairingRejected,
  }
}
