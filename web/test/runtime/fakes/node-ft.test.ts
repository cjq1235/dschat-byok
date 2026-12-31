/**
 * PR3 主归属 FT：Fake Node 配对 / 租约 / 心跳 / 到期 / 重派 / 孤儿（FT-H04/H05/H06/H07/H08/H11/H12）。
 * 裁决复用 PR2 rules/node 纯函数；断言规格期望与错误码。
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { makeWorld, type FakeWorld } from '../../../src/runtime/fakes/scenario/common.js'
import type { PairingFingerprints } from '../../../src/runtime/rules/node/pairing.js'

const FP: PairingFingerprints = {
  deviceFingerprint: 'fp_dev_aaaa',
  peerDeviceFingerprint: 'fp_peer_bbbb',
  hostKeyFingerprint: 'hk_0001',
}

function pairReady(world: FakeWorld, id: string): void {
  world.nodes.register({ id, alias: 'ctrl', deviceKind: 'windows_primary', role: 'controller' })
  world.nodes.sendPairing(id, FP)
  const confirm = world.nodes.confirmPairing(id, {
    deviceFingerprint: FP.peerDeviceFingerprint,
    peerDeviceFingerprint: FP.deviceFingerprint,
    hostKeyFingerprint: FP.hostKeyFingerprint,
  }, world.clock.now())
  assert.ok(confirm.ok, '配对应通过')
}

function dispatch(world: FakeWorld, id: string, over: Partial<{ taskClass: import('../../../src/runtime/contracts/enums.js').TaskClass; idempotencyKey: string; taskKey: string; logicalRunId: string }> = {}) {
  return world.nodes.dispatch(id, {
    logicalRunId: over.logicalRunId ?? 'lr_01',
    taskId: `task_${over.taskKey ?? 'reader'}`,
    taskKey: over.taskKey ?? 'reader',
    taskClass: over.taskClass ?? 'idempotent_read',
    idempotencyKey: over.idempotencyKey ?? 'idem_01',
    requiredNodeCaps: ['clone', 'build'],
    leaseTimeoutMs: 10_000,
    heartbeatIntervalMs: 1_000,
  })
}

test('FT-H04 租约派发 / 心跳在途：节点在线配对后派发，心跳维持在途租约', () => {
  const world = makeWorld()
  pairReady(world, 'node_h04')
  const d = dispatch(world, 'node_h04', { taskKey: 'reader' })
  assert.ok(d.ok)
  assert.equal(d.value.status, 'running')
  const node = world.nodes.describe('node_h04')
  assert.ok(node)
  assert.equal(node.activeLeaseCount, 1)
  const lease = node.leases[0]
  // 心跳续期：在超时前 beat，不判定丢失。
  const beat = world.nodes.beat('node_h04', lease.id, world.clock.now())
  assert.ok(beat.ok)
  assert.equal(lease.heartbeat.heartbeatIntervalMs, 1_000)
})

test('FT-H05 心跳丢失：LEASE_EXPIRED，先真实进入 expired 瞬态再处置，租约状态迁移留痕', () => {
  const world = makeWorld()
  pairReady(world, 'node_h05')
  const d = dispatch(world, 'node_h05', { taskKey: 'reader', idempotencyKey: 'idem_h05' })
  assert.ok(d.ok)
  world.clock.advance(15_000) // 超过 leaseTimeoutMs=10_000
  // 处置前先观察 expired 瞬态：租约真实进入 expired，历史时间线留痕。
  const snap = world.nodes.snapshotExpired('node_h05', world.clock.now())
  assert.ok(snap.ok)
  assert.equal(snap.value.status, 'expired')
  const nodeBefore = world.nodes.describe('node_h05')
  assert.ok(nodeBefore)
  assert.equal(nodeBefore.leases[0].status, 'expired')
  assert.ok(nodeBefore.leases[0].history.includes('expired'))
  // 随后处置：可重派任务 requeued，时间线补记 requeued。
  const expired = world.nodes.expireNode('node_h05', world.clock.now())
  assert.ok(expired.ok)
  assert.ok(world.audit.events().some((a) => a.reasonCode === 'LEASE_EXPIRED'))
  const node = world.nodes.describe('node_h05')
  assert.ok(node)
  assert.equal(node.leases[0].status, 'requeued')
  assert.ok(node.leases[0].history.includes('requeued'))
})

test('FT-H06 重连指纹一致性校验：配对通过回 online；不通过保持离线转重新配对', () => {
  const world = makeWorld()
  pairReady(world, 'node_h06')
  const node = world.nodes.describe('node_h06')
  assert.ok(node)
  node.status = 'offline'
  const okReconnect = world.nodes.reconnect('node_h06', true)
  assert.ok(okReconnect.ok)
  assert.equal(okReconnect.value.status, 'online')
  node.status = 'offline'
  const badReconnect = world.nodes.reconnect('node_h06', false)
  assert.ok(!badReconnect.ok)
  assert.equal(badReconnect.error.code, 'NODE_OFFLINE')
  assert.equal(node.status, 'offline')
  // 坏指纹重连：配对状态真实迁移到 pairing_rejected，不沿用旧凭据。
  assert.equal(node.pairingStatus, 'pairing_rejected')
  assert.equal(node.pairing?.status, 'pairing_rejected')
})

test('FT-H07 可回收重派：可重派类同幂等键新租约 requeued，结果按幂等键去重', () => {
  const world = makeWorld()
  pairReady(world, 'node_h07')
  const first = dispatch(world, 'node_h07', { taskKey: 'reader', idempotencyKey: 'idem_h07', logicalRunId: 'lr_h07' })
  assert.ok(first.ok)
  world.clock.advance(15_000)
  const expired = world.nodes.expireNode('node_h07', world.clock.now())
  assert.ok(expired.ok)
  assert.equal(expired.value.outcome, 'requeued')
  // 同幂等键新租约（幂等去重，不二次结算）。
  const second = dispatch(world, 'node_h07', { taskKey: 'reader', idempotencyKey: 'idem_h07', logicalRunId: 'lr_h07' })
  assert.ok(second.ok)
  assert.equal(second.value.status, 'running')
  const node = world.nodes.describe('node_h07')
  assert.ok(node)
  const active = node.leases.filter((l) => l.status === 'running')
  assert.equal(active.length, 1)
})

test('FT-H08 不可回收：TASK_NOT_RECLAIMABLE，租约 hold、人工介入，不自动重派', () => {
  const world = makeWorld()
  pairReady(world, 'node_h08')
  const first = dispatch(world, 'node_h08', { taskKey: 'executor', taskClass: 'non_idempotent_write', idempotencyKey: 'idem_h08', logicalRunId: 'lr_h08' })
  assert.ok(first.ok)
  world.clock.advance(15_000)
  const expired = world.nodes.expireNode('node_h08', world.clock.now())
  assert.ok(!expired.ok)
  assert.equal(expired.error.code, 'TASK_NOT_RECLAIMABLE')
  const node = world.nodes.describe('node_h08')
  assert.ok(node)
  assert.equal(node.leases[0].status, 'hold')
  // Task 实体真实落 held：状态 held，历史留痕；held 不被后续新租约抢占。
  const heldTask = world.nodes.describeTask('executor')
  assert.ok(heldTask)
  assert.equal(heldTask.status, 'held')
  assert.ok(heldTask.history.includes('held'))
  // 同 taskKey 再派：拒绝 TASK_NOT_RECLAIMABLE，任务仍 held。
  const rePeekHeld = world.nodes.dispatch('node_h08', {
    logicalRunId: 'lr_h08c', taskId: 'task_executor_re', taskKey: 'executor',
    taskClass: 'non_idempotent_write', idempotencyKey: 'idem_h08c',
    requiredNodeCaps: ['clone'], leaseTimeoutMs: 10_000, heartbeatIntervalMs: 1_000,
  })
  assert.ok(!rePeekHeld.ok)
  assert.equal(rePeekHeld.error.code, 'TASK_NOT_RECLAIMABLE')
  assert.equal(world.nodes.describeTask('executor')?.status, 'held')
  // 不同 taskKey 的可重派任务可另派；原 hold 租约与 held 任务不被抢占。
  const peek = world.nodes.dispatch('node_h08', {
    logicalRunId: 'lr_h08b', taskId: 'task_re', taskKey: 'reader',
    taskClass: 'idempotent_read', idempotencyKey: 'idem_h08b',
    requiredNodeCaps: ['clone'], leaseTimeoutMs: 10_000, heartbeatIntervalMs: 1_000,
  })
  assert.ok(peek.ok)
  assert.equal(node.leases[0].status, 'hold')
  assert.equal(world.nodes.describeTask('executor')?.status, 'held')
})

test('FT-H11 重启孤儿回收：在途 run RUN_PROCESS_LOST，不自动续跑', () => {
  const world = makeWorld()
  pairReady(world, 'node_h11')
  dispatch(world, 'node_h11', { taskKey: 'reader', idempotencyKey: 'idem_h11', logicalRunId: 'lr_h11' })
  const orphan = world.nodes.orphanReclaim('node_h11')
  assert.ok(orphan.ok)
  assert.equal(orphan.value.runLost, true)
  assert.ok(world.audit.events().some((a) => a.reasonCode === 'RUN_PROCESS_LOST' && a.outcome === 'failed'))
  const h11 = world.nodes.describe('node_h11')
  assert.ok(h11)
  assert.equal(h11.status, 'orphaned')
})

test('FT-H12 离线无新任务：掉线 / 孤儿节点拒派 NODE_OFFLINE', () => {
  const world = makeWorld()
  pairReady(world, 'node_h12')
  dispatch(world, 'node_h12', { taskKey: 'reader', idempotencyKey: 'idem_h12', logicalRunId: 'lr_h12' })
  world.nodes.orphanReclaim('node_h12')
  const offline = world.nodes.dispatch('node_h12', {
    logicalRunId: 'lr_h12b', taskId: 'task_new', taskKey: 'reviewer',
    taskClass: 'idempotent_read', idempotencyKey: 'idem_h12b',
    requiredNodeCaps: ['clone'], leaseTimeoutMs: 10_000, heartbeatIntervalMs: 1_000,
  })
  assert.ok(!offline.ok)
  assert.equal(offline.error.code, 'NODE_OFFLINE')
})
