import test from 'node:test'
import assert from 'node:assert/strict'
import { validateEntity } from '../../src/runtime/contracts/schemaRegistry.js'

const nodeBase = {
  schemaVersion: 'runtime/v1',
  id: 'node_ss99tt00',
  alias: 'local-node',
  hostRef: 'host-local',
  deviceKind: 'local_sidecar',
  role: 'controller_and_node',
  capabilities: { clone: false, build: false, benchmark: false, container: false, gpu: false, local_toolchain: false, local_model: false },
  resourceDecl: null,
  pairingRef: null,
  status: 'online',
  health: { lastHeartbeatAt: 1767100800000, activeLeaseCount: 0, probeReportRef: null },
  osRef: 'linux',
  appVersion: '0.1.0',
  registeredAt: 1767100800000,
  lastSeenAt: 1767100800000,
  revision: 1,
}

test('FT-H01 节点登记：role 闭集、deviceKind 闭集交叉解耦；闭集外 CONTRACT_ENUM_UNKNOWN', () => {
  // 交叉解耦：local_sidecar 可任 controller_and_node；remote_exec_node 可任 node
  const decoupled = validateEntity('execution-node', { ...nodeBase, deviceKind: 'remote_exec_node', role: 'node' })
  assert.ok(decoupled.ok)

  const badRole = validateEntity('execution-node', { ...nodeBase, role: 'supervisor' })
  assert.equal(badRole.ok, false)
  assert.equal(badRole.ok ? '' : badRole.code, 'CONTRACT_ENUM_UNKNOWN')

  const badKind = validateEntity('execution-node', { ...nodeBase, deviceKind: 'mainframe' })
  assert.equal(badKind.ok, false)
  assert.equal(badKind.ok ? '' : badKind.code, 'CONTRACT_ENUM_UNKNOWN')
})
