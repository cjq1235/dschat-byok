import test from 'node:test'
import assert from 'node:assert/strict'
import { transitionPairing, fingerprintsMatch, type PairingState } from '../../../src/runtime/rules/node/pairing.js'
import {
  evaluateDispatch,
  hasActiveLeaseConflict,
  missingNodeCapabilities,
  advanceLease,
  heartbeatLost,
  expireLease,
  reclaimExpired,
  reconnectNode,
  type NodeLike,
  type LeaseLike,
} from '../../../src/runtime/rules/node/lease.js'
import { isValidRole, isValidDeviceKind } from '../../../src/runtime/rules/node/registration.js'
import type { NodeCapabilityKey } from '../../../src/runtime/contracts/enums.js'

const trust = { deviceFingerprint: 'dev_1', peerDeviceFingerprint: 'peer_1', hostKeyFingerprint: 'host_1' }
const mkPairing = (over: Partial<PairingState> = {}): PairingState => ({ id: 'p1', nodeId: 'n1', status: 'initiated', trustAnchor: { ...trust }, ...over })

const mkNode = (over: Partial<NodeLike> = {}): NodeLike => ({
  id: 'n1', status: 'online', pairingStatus: 'paired',
  capabilities: { clone: true, build: true, benchmark: true, container: true, gpu: true, local_toolchain: true, local_model: true },
  activeLeaseCount: 0, ...over,
})

const mkLease = (over: Partial<LeaseLike> = {}): LeaseLike => ({
  id: 'l1', nodeRef: 'n1', logicalRunId: 'lr_1', taskId: 't1', taskKey: 't1',
  status: 'proposed', taskClass: 'idempotent_read', reclaimable: true, idempotencyKey: 'k1',
  heartbeat: { lastBeatAt: 10_000, leaseTimeoutMs: 30_000, heartbeatIntervalMs: 5_000 }, ...over,
})

test('FT-H02 配对状态机：六态合法迁移断言', () => {
  const sent = transitionPairing(mkPairing(), { action: 'send' })
  assert.equal(sent.state.status, 'awaiting_confirm')
  const presented = { deviceFingerprint: 'peer_1', peerDeviceFingerprint: 'dev_1', hostKeyFingerprint: 'host_1' }
  const paired = transitionPairing(sent.state, { action: 'confirm', presented })
  assert.equal(paired.state.status, 'paired')
  const revoked = transitionPairing(paired.state, { action: 'revoke' })
  assert.equal(revoked.state.status, 'revoked')

  const rejected = transitionPairing(mkPairing({ status: 'awaiting_confirm' }), { action: 'reject' })
  assert.equal(rejected.state.status, 'pairing_rejected')
  const expired = transitionPairing(mkPairing({ status: 'awaiting_confirm' }), { action: 'expire' })
  assert.equal(expired.state.status, 'pairing_expired')
})

test('FT-H02 补充：指纹不符拒绝，不降级 TOFU', () => {
  const bad = transitionPairing(mkPairing({ status: 'awaiting_confirm' }), {
    action: 'confirm', presented: { deviceFingerprint: 'other', peerDeviceFingerprint: 'dev_1', hostKeyFingerprint: 'host_1' },
  })
  assert.equal(bad.state.status, 'pairing_rejected')
  assert.equal(fingerprintsMatch(trust, { deviceFingerprint: 'x', peerDeviceFingerprint: 'y' }), false)
})

test('FT-H03 NODE_OFFLINE：离线 / 未配对不派发，转备胎链或阻塞', () => {
  const offline = evaluateDispatch(mkNode({ status: 'offline' }), [], [], 'lr_1')
  assert.equal(offline.code, 'NODE_OFFLINE')
  const unpaired = evaluateDispatch(mkNode({ pairingStatus: 'awaiting_confirm' }), [], [], 'lr_1')
  assert.equal(unpaired.code, 'NODE_OFFLINE')
  const ok = evaluateDispatch(mkNode(), [], [], 'lr_1')
  assert.equal(ok.ok, true)
})

test('FT-H09 租约冲突：LEASE_CONFLICT，状态不变', () => {
  const active = [mkLease({ status: 'running' })]
  assert.equal(hasActiveLeaseConflict('lr_1', active), true)
  const conflict = evaluateDispatch(mkNode(), [], active, 'lr_1')
  assert.equal(conflict.code, 'LEASE_CONFLICT')
})

test('FT-H10 节点能力不匹配：NODE_CAPABILITY_MISMATCH，记审计', () => {
  const missing = missingNodeCapabilities(mkNode().capabilities, ['gpu'] as NodeCapabilityKey[])
  assert.equal(missing.length, 0)
  const weak = evaluateDispatch(mkNode({ capabilities: { gpu: false } }), ['gpu'] as NodeCapabilityKey[], [], 'lr_1')
  assert.equal(weak.code, 'NODE_CAPABILITY_MISMATCH')
  assert.equal(weak.audit?.eventType, 'lease_event')
})

test('FT-H03 补充：心跳丢失到期 LEASE_EXPIRED，可重派 requeued', () => {
  const lease = mkLease()
  assert.equal(heartbeatLost(lease, 10_000 + 30_001), true)
  const expired = expireLease(advanceLease(lease, 'accept').state)
  assert.equal(expired.state.status, 'expired')
  assert.equal(expired.audit?.reasonCode, 'LEASE_EXPIRED')
  const requeued = reclaimExpired(expired.state)
  assert.equal(requeued.state.lease.status, 'requeued')
})

test('FT-H10 补充：不可重派任务 hold + TASK_NOT_RECLAIMABLE', () => {
  const held = reclaimExpired(mkLease({ taskClass: 'deploy', reclaimable: false, status: 'expired' }))
  assert.equal(held.code, 'TASK_NOT_RECLAIMABLE')
  assert.equal(held.state.lease.status, 'hold')
})

test('FT-H02 补充：role/deviceKind 闭集校验', () => {
  assert.equal(isValidRole('controller'), true)
  assert.equal(isValidRole('hacker'), false)
  assert.equal(isValidDeviceKind('windows_primary'), true)
  assert.equal(isValidDeviceKind('android_phone'), false)
})

test('FT-H03 补充：重连指纹通过回 online，失败重新配对', () => {
  const ok = reconnectNode(mkNode(), true)
  assert.equal(ok.state.status, 'online')
  const fail = reconnectNode(mkNode(), false)
  assert.equal(fail.code, 'NODE_OFFLINE')
})
