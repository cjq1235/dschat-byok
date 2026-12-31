import test from 'node:test'
import assert from 'node:assert/strict'
import {
  requestNetworkToolCall,
  requestSwitchOwner,
  applyOwnerError,
  confirmBlockedExit,
  rejectSecondOwner,
  recoverAfterRestart,
  sessionIsolationHolds,
  type OwnershipState,
} from '../../../src/runtime/rules/route/owner.js'
import { decideCapabilities, type CapabilityInputs } from '../../../src/runtime/rules/route/capability.js'
import {
  authorizeFallback,
  selectFallback,
  recordFallback,
  resolveRoute,
  type RouteAssignment,
  type FallbackChainEntry,
} from '../../../src/runtime/rules/route/routing.js'
import { deepFreeze } from '../../../src/runtime/rules/route/result.js'

const mkState = (over: Partial<OwnershipState> = {}): OwnershipState => ({
  sessionId: 's1', ownerMode: 'runtime_native', accountRef: 'acc_1', state: 'RUNTIME_NATIVE',
  explicit: true, pendingRuns: 0, pendingToolCalls: 0, reasonCode: null, ...over,
})

test('FT-D01 401 映射 AUTH_UNAUTHENTICATED → OWNER_BLOCKED', () => {
  const s = mkState()
  const r = applyOwnerError(deepFreeze(s), 'AUTH_UNAUTHENTICATED')
  assert.equal(r.code, 'AUTH_UNAUTHENTICATED')
  assert.equal(r.state.state, 'OWNER_BLOCKED')
  assert.equal(r.audit?.outcome, 'blocked')
})

test('FT-D02 403 映射 AUTH_FORBIDDEN → OWNER_BLOCKED', () => {
  const s = mkState()
  const r = applyOwnerError(deepFreeze(s), 'AUTH_FORBIDDEN')
  assert.equal(r.code, 'AUTH_FORBIDDEN')
  assert.equal(r.state.state, 'OWNER_BLOCKED')
})

test('FT-D03 通道不可用：CHANNEL_UNAVAILABLE 保持 owner，穷尽备胎记 route_mismatch', () => {
  const s = mkState()
  const r = applyOwnerError(deepFreeze(s), 'CHANNEL_UNAVAILABLE')
  assert.equal(r.code, 'CHANNEL_UNAVAILABLE')
  assert.equal(r.state.state, 'RUNTIME_NATIVE')
  assert.equal(r.state.ownerMode, 'runtime_native')
  assert.equal(r.audit?.eventType, 'route_mismatch')
  assert.equal(r.audit?.outcome, 'denied')
  const fallback = applyOwnerError(deepFreeze(s), 'CHANNEL_UNAVAILABLE', undefined, { matched: true })
  assert.equal(fallback.audit?.eventType, 'role_fallback')
  assert.equal(fallback.audit?.outcome, 'success')
})

test('FT-D04 未归属即联网：OWNER_UNASSIGNED 拒绝工具调用', () => {
  const s = mkState({ state: 'UNASSIGNED', ownerMode: 'offline', accountRef: null })
  const r = requestNetworkToolCall(deepFreeze(s))
  assert.equal(r.code, 'OWNER_UNASSIGNED')
  assert.equal(r.state.state, 'UNASSIGNED')
})

test('FT-D05 超时：RUN_TIMEOUT 保持当前 owner，不自动换 owner', () => {
  const s = mkState()
  const r = applyOwnerError(deepFreeze(s), 'RUN_TIMEOUT')
  assert.equal(r.code, 'RUN_TIMEOUT')
  assert.equal(r.state.state, 'RUNTIME_NATIVE')
  assert.equal(r.audit?.reasonCode, 'RUN_TIMEOUT')
})

test('FT-D06 能力三源交集不满足：CAPABILITY_UNSUPPORTED，零出站转阻塞', () => {
  const inputs: CapabilityInputs = {
    profile: { profileId: 'p1', capabilities: { tools: true }, requiredCapabilities: ['tools'], requiresStructuredOutput: false },
    account: { capabilities: { tools: true } },
    probe: { supported: { tools: false } },
  }
  const r = decideCapabilities(inputs)
  assert.equal(r.code, 'CAPABILITY_UNSUPPORTED')
  assert.equal(r.state.outbound, false)
  assert.equal(r.audit?.outcome, 'blocked')
})

test('FT-D07 切换前置未排空：拒绝切换 OWNER_CONFLICT', () => {
  const s = mkState({ pendingRuns: 2 })
  const r = requestSwitchOwner(deepFreeze(s), { ownerMode: 'deepchat_tool', accountRef: 'acc_2', explicit: true })
  assert.equal(r.code, 'OWNER_CONFLICT')
  assert.equal(r.state.state, 'RUNTIME_NATIVE')
})

test('FT-D08 OWNER_CONFLICT：状态不变，审计 denied，不转阻塞态', () => {
  const s = mkState({ pendingToolCalls: 1 })
  const r = requestSwitchOwner(deepFreeze(s), { ownerMode: 'offline', accountRef: null, explicit: true })
  assert.equal(r.code, 'OWNER_CONFLICT')
  assert.equal(r.state.state, 'RUNTIME_NATIVE')
  assert.equal(r.audit?.outcome, 'denied')
  assert.notEqual(r.state.state, 'OWNER_BLOCKED')
})

test('FT-D09 错误事件不自动换 owner：确定性映射后 owner/账号保持', () => {
  const s = mkState()
  for (const code of ['AUTH_UNAUTHENTICATED', 'AUTH_FORBIDDEN', 'CHANNEL_UNAVAILABLE'] as const) {
    const r = applyOwnerError(deepFreeze(s), code)
    assert.equal(r.state.accountRef, 'acc_1')
    assert.equal(r.state.ownerMode, 'runtime_native')
  }
})

test('FT-D10 OWNER_BLOCKED 退出须人工确认，未确认不恢复', () => {
  const s = mkState({ state: 'OWNER_BLOCKED' })
  const r = confirmBlockedExit(deepFreeze(s), false, { ownerMode: 'runtime_native', accountRef: 'acc_1' })
  assert.equal(r.code, 'OWNER_BLOCKED_ERROR')
  assert.equal(r.state.state, 'OWNER_BLOCKED')
  const ok = confirmBlockedExit(s, true, { ownerMode: 'runtime_native', accountRef: 'acc_1' })
  assert.equal(ok.ok, true)
  assert.equal(ok.state.state, 'RUNTIME_NATIVE')
})

test('FT-D11 单 owner 并行冲突：OWNER_CONFLICT', () => {
  const s = mkState()
  const r = rejectSecondOwner(deepFreeze(s), { ownerMode: 'deepchat_tool', accountRef: 'acc_2' })
  assert.equal(r.code, 'OWNER_CONFLICT')
})

test('FT-D12 备胎 fallback 留痕结构完整 + role_fallback 审计', () => {
  const { record, audit } = recordFallback(
    'lr_1', 'att_1',
    { adapterId: 'a1', accountRef: 'acc_1', reasonCode: 'CAPABILITY_UNSUPPORTED' },
    { adapterId: 'a2', accountRef: 'acc_2', modelRef: 'm2' },
    'CAPABILITY_UNSUPPORTED',
  )
  assert.equal(record.logicalRunId, 'lr_1')
  assert.equal(record.to.adapterId, 'a2')
  assert.equal(audit.eventType, 'role_fallback')
})

test('FT-D13 未授权 / 跨角色 fallback：拒绝不入链', () => {
  const un: RouteAssignment = { id: 'x1', adapterId: 'a1', accountRef: 'a', modelRef: 'm', preAuthorized: false, role: 'executor' }
  const cross: RouteAssignment = { id: 'x2', adapterId: 'a2', accountRef: 'a', modelRef: 'm', preAuthorized: true, role: 'reviewer' }
  assert.equal(authorizeFallback(un, 'executor').allowed, false)
  assert.equal(authorizeFallback(cross, 'executor').allowed, false)
  const chain: FallbackChainEntry[] = [
    { kind: 'same_role_alt', ref: 'x1', assignment: un },
    { kind: 'local', ref: 'x2', assignment: cross },
  ]
  const sel = selectFallback(chain, 'executor')
  assert.equal(sel.exhausted, true)
  assert.equal(sel.assignment, null)
})

test('FT-D14 能力失败错误码为 CAPABILITY_UNSUPPORTED（不用 OWNER_BLOCKED_ERROR），状态阻塞', () => {
  const inputs: CapabilityInputs = {
    profile: { profileId: 'p', capabilities: { tools: true }, requiredCapabilities: ['tools'] },
    account: null,
    probe: null,
  }
  const r = decideCapabilities(inputs)
  assert.equal(r.code, 'CAPABILITY_UNSUPPORTED')
  assert.notEqual(r.code, 'OWNER_BLOCKED_ERROR')
  assert.equal(r.state.outbound, false)
})

test('FT-D16 会话隔离：owner/账号/会话互不可见断言', () => {
  const s = mkState()
  assert.equal(sessionIsolationHolds(s, { sessionId: 's1', accountRef: 'acc_1' }), true)
  assert.equal(sessionIsolationHolds(s, { sessionId: 's2', accountRef: 'acc_1' }), false)
  assert.equal(sessionIsolationHolds(s, { sessionId: 's1', accountRef: 'acc_9' }), false)
})

test('FT-D03 补充：重启恢复未持久化回 UNASSIGNED；在途 RUN_PROCESS_LOST 阻塞', () => {
  const r1 = recoverAfterRestart({ persisted: null, inProgressRuns: 0 })
  assert.equal(r1.code, 'RUN_PROCESS_LOST')
  assert.equal(r1.state.state, 'UNASSIGNED')
  assert.equal(r1.audit?.eventType, 'session_lifecycle')
  assert.equal(r1.audits?.[0].eventType, 'owner_switch')
  const r2 = recoverAfterRestart({ persisted: { ownerMode: 'runtime_native', accountRef: 'acc_1' }, inProgressRuns: 3 })
  assert.equal(r2.code, 'RUN_PROCESS_LOST')
  assert.equal(r2.state.state, 'OWNER_BLOCKED')
  assert.equal(r2.audit?.eventType, 'session_lifecycle')
  assert.equal(r2.audits?.[0].eventType, 'owner_switch')
})

test('FT-G16 补充：requested/effective 失配 ROUTE_MISMATCH', () => {
  const r = resolveRoute('executor', { adapterId: 'a1' }, { adapterId: 'a2', accountRef: 'a', modelRef: 'm' })
  assert.equal(r.code, 'ROUTE_MISMATCH')
})
