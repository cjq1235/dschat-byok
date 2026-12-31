/**
 * ToolOwnership 仲裁纯函数（§5.4、§6.2、FT-D 组）：
 * 未归属拒绝 / 切换前置排空 / 错误码唯一映射 / 阻塞退出显式确认 / 重启恢复 / 单 owner 并行冲突 / 会话隔离。
 * 零自动回退：不自动换 owner/账号/Provider/Adapter。纯函数，不 mutate 入参。
 */
import type { ErrorCode } from '../../contracts/codes.js'
import type { AuditEventType, OwnershipState as OwnershipStateEnum, OwnerMode } from '../../contracts/enums.js'
import type { RuleResult, AuditInput } from '../route/result.js'
import { failRule, passRule } from '../route/result.js'

export interface OwnershipState {
  sessionId: string
  ownerMode: OwnerMode
  accountRef: string | null
  state: OwnershipStateEnum
  explicit: boolean
  pendingRuns: number
  pendingToolCalls: number
  reasonCode: string | null
}

/** 转入 OWNER_BLOCKED 的错误码（§5.4 规则 4）。 */
const BLOCKING_ERRORS: ReadonlySet<ErrorCode> = new Set([
  'AUTH_UNAUTHENTICATED',
  'AUTH_FORBIDDEN',
  'CAPABILITY_UNSUPPORTED',
  'RUN_PROCESS_LOST',
  'CREDENTIAL_ROOT_CROSS_ACCESS',
])

/** 保持当前 owner、当前 run 终止、不自动切换的错误码。 */
const KEEP_OWNER_ERRORS: ReadonlySet<ErrorCode> = new Set(['RUN_TIMEOUT', 'CHANNEL_UNAVAILABLE'])

function audit(state: OwnershipState, outcome: 'denied' | 'blocked' | 'failed' | 'success', reasonCode: string | null, detail: string, eventType: AuditEventType = 'owner_switch'): AuditInput {
  return {
    eventType,
    outcome,
    reasonCode,
    subjectRef: { kind: 'session', id: state.sessionId },
    detail,
    ownerMode: state.ownerMode,
  }
}

function clone(state: OwnershipState): OwnershipState {
  return { ...state }
}

/**
 * 未归属即发起联网工具调用：拒绝，停留 UNASSIGNED，不默认 offline。
 */
export function requestNetworkToolCall(state: OwnershipState): RuleResult<OwnershipState> {
  if (state.state === 'UNASSIGNED') {
    return failRule(
      'OWNER_UNASSIGNED',
      clone(state),
      audit(state, 'denied', 'OWNER_UNASSIGNED', '未归属即发起联网工具调用，拒绝'),
    )
  }
  return passRule(clone(state))
}

/**
 * 请求显式切换 owner。前置：pendingRuns=0 且 pendingToolCalls=0 且 explicit=true；
 * 任一不满足 → OWNER_CONFLICT，拒绝切换、状态不变、审计 denied，不转阻塞态。
 */
export function requestSwitchOwner(
  state: OwnershipState,
  target: { ownerMode: OwnerMode; accountRef: string | null; explicit: boolean },
): RuleResult<OwnershipState> {
  if (state.pendingRuns > 0 || state.pendingToolCalls > 0) {
    return failRule(
      'OWNER_CONFLICT',
      clone(state),
      audit(state, 'denied', 'OWNER_CONFLICT', `在途未排空：pendingRuns=${state.pendingRuns}, pendingToolCalls=${state.pendingToolCalls}`),
    )
  }
  if (!target.explicit) {
    return failRule(
      'OWNER_CONFLICT',
      clone(state),
      audit(state, 'denied', 'OWNER_CONFLICT', '非显式操作不允许切换'),
    )
  }
  const next: OwnershipState = {
    ...clone(state),
    ownerMode: target.ownerMode,
    accountRef: target.accountRef,
    state: mapStateFromMode(target.ownerMode),
    explicit: true,
    reasonCode: null,
  }
  return passRule(next, audit(state, 'success', null, `显式切换至 ${target.ownerMode}`))
}

function mapStateFromMode(mode: OwnerMode): OwnershipStateEnum {
  if (mode === 'deepchat_tool') {return 'DEEPCHAT_TOOL'}
  if (mode === 'runtime_native') {return 'RUNTIME_NATIVE'}
  return 'OFFLINE'
}

/**
 * 错误事件 → 状态映射（唯一口径，无二选一）。
 * 阻塞类：转 OWNER_BLOCKED，原始触发码只进审计 reasonCode；
 * 超时/通道不可用：保持当前 owner；OWNER_CONFLICT：拒绝且状态不变。
 */
export function applyOwnerError(
  state: OwnershipState,
  errorCode: ErrorCode,
  rawTrigger?: string,
  fallback?: { matched: boolean },
): RuleResult<OwnershipState> {
  if (BLOCKING_ERRORS.has(errorCode)) {
    const next: OwnershipState = { ...clone(state), state: 'OWNER_BLOCKED', reasonCode: errorCode }
    return failRule(
      errorCode,
      next,
      audit(state, 'blocked', rawTrigger ?? errorCode, `阻塞：${errorCode} → OWNER_BLOCKED`),
    )
  }
  if (KEEP_OWNER_ERRORS.has(errorCode)) {
    // E-17 超时：tool_invocation 终止当前 run。
    if (errorCode === 'RUN_TIMEOUT') {
      return failRule(
        errorCode,
        clone(state),
        { eventType: 'tool_invocation', outcome: 'failed', reasonCode: rawTrigger ?? errorCode, subjectRef: { kind: 'session', id: state.sessionId }, detail: `${errorCode} 保持当前 owner，当前 run 终止`, ownerMode: state.ownerMode },
      )
    }
    // E-04 限流 / 通道不可用：命中预授权备胎 → role_fallback；穷尽 / 无承接 → route_mismatch，保持 owner 不自动换通道。
    const hitFallback = fallback?.matched === true
    return failRule(
      errorCode,
      clone(state),
      {
        eventType: hitFallback ? 'role_fallback' : 'route_mismatch',
        outcome: hitFallback ? 'success' : 'denied',
        reasonCode: rawTrigger ?? errorCode,
        subjectRef: { kind: 'session', id: state.sessionId },
        detail: hitFallback ? '命中预授权备胎，按备胎链切换' : '备胎穷尽 / 无承接，终止 attempt，保持当前 owner',
        ownerMode: state.ownerMode,
      },
    )
  }
  if (errorCode === 'OWNER_UNASSIGNED') {
    return failRule(errorCode, clone(state), audit(state, 'denied', errorCode, '停留 UNASSIGNED'))
  }
  if (errorCode === 'OWNER_CONFLICT') {
    return failRule(errorCode, clone(state), audit(state, 'denied', errorCode, '拒绝切换，状态不变，不转阻塞态'))
  }
  // 其余错误码不改 owner 状态，原样回传。
  return passRule(clone(state))
}

/**
 * OWNER_BLOCKED 退出：必须显式人工确认；未确认不自动恢复。
 * 探测成功且人工确认后才回到目标 owner。
 */
export function confirmBlockedExit(
  state: OwnershipState,
  explicitConfirm: boolean,
  target: { ownerMode: OwnerMode; accountRef: string | null },
): RuleResult<OwnershipState> {
  if (state.state !== 'OWNER_BLOCKED') {
    return passRule(clone(state))
  }
  if (!explicitConfirm) {
    return failRule(
      'OWNER_BLOCKED_ERROR',
      clone(state),
      audit(state, 'blocked', 'OWNER_BLOCKED', '阻塞态未获显式人工确认，不自动恢复'),
    )
  }
  const next: OwnershipState = {
    ...clone(state),
    ownerMode: target.ownerMode,
    accountRef: target.accountRef,
    state: mapStateFromMode(target.ownerMode),
    explicit: true,
    reasonCode: null,
  }
  return passRule(next, audit(state, 'success', null, '人工确认后退出阻塞态'))
}

/**
 * 单 owner 并行冲突：同一会话已归属另一 owner 时，拒绝第二 owner 并行。
 */
export function rejectSecondOwner(state: OwnershipState, proposed: { ownerMode: OwnerMode; accountRef: string | null }): RuleResult<OwnershipState> {
  if (state.state !== 'UNASSIGNED' && state.state !== 'OWNER_BLOCKED') {
    if (state.ownerMode !== proposed.ownerMode || state.accountRef !== proposed.accountRef) {
      return failRule(
        'OWNER_CONFLICT',
        clone(state),
        audit(state, 'denied', 'OWNER_CONFLICT', '单 owner 并行冲突，拒绝第二 owner'),
      )
    }
  }
  return passRule(clone(state))
}

export interface RestartRecoveryInput {
  persisted: { ownerMode: OwnerMode; accountRef: string | null } | null
  inProgressRuns: number
}

/**
 * 重启 / IPC 重连恢复：owner 未持久化回 UNASSIGNED；在途 run 标 RUN_PROCESS_LOST 转阻塞，
 * 不自动续跑旧在途 run。
 */
export function recoverAfterRestart(input: RestartRecoveryInput): RuleResult<OwnershipState> {
  if (!input.persisted) {
    const state: OwnershipState = {
      sessionId: '',
      ownerMode: 'offline',
      accountRef: null,
      state: 'UNASSIGNED',
      explicit: false,
      pendingRuns: 0,
      pendingToolCalls: 0,
      reasonCode: 'RUN_PROCESS_LOST',
    }
    const sessionAudit: AuditInput = { eventType: 'session_lifecycle', outcome: 'denied', reasonCode: 'RUN_PROCESS_LOST', subjectRef: { kind: 'session', id: state.sessionId }, detail: '重启后进程状态丢失' }
    const ownerAudit: AuditInput = { eventType: 'owner_switch', outcome: 'denied', reasonCode: 'RUN_PROCESS_LOST', subjectRef: { kind: 'session', id: state.sessionId }, detail: 'owner 未持久化，回 UNASSIGNED', ownerMode: 'offline' }
    return failRule('RUN_PROCESS_LOST', state, sessionAudit, 'RUN_PROCESS_LOST', { audits: [ownerAudit] })
  }
  if (input.inProgressRuns > 0) {
    const state: OwnershipState = {
      sessionId: '',
      ownerMode: input.persisted.ownerMode,
      accountRef: input.persisted.accountRef,
      state: 'OWNER_BLOCKED',
      explicit: false,
      pendingRuns: input.inProgressRuns,
      pendingToolCalls: 0,
      reasonCode: 'RUN_PROCESS_LOST',
    }
    const sessionAudit: AuditInput = { eventType: 'session_lifecycle', outcome: 'blocked', reasonCode: 'RUN_PROCESS_LOST', subjectRef: { kind: 'session', id: state.sessionId }, detail: '重启后在途 run 不可续' }
    const ownerAudit: AuditInput = { eventType: 'owner_switch', outcome: 'blocked', reasonCode: 'RUN_PROCESS_LOST', subjectRef: { kind: 'session', id: state.sessionId }, detail: '在途 run 丢失，转阻塞待人工确认', ownerMode: state.ownerMode }
    return failRule('RUN_PROCESS_LOST', state, sessionAudit, 'RUN_PROCESS_LOST', { audits: [ownerAudit] })
  }
  const state: OwnershipState = {
    sessionId: '',
    ownerMode: input.persisted.ownerMode,
    accountRef: input.persisted.accountRef,
    state: mapStateFromMode(input.persisted.ownerMode),
    explicit: false,
    pendingRuns: 0,
    pendingToolCalls: 0,
    reasonCode: null,
  }
  return passRule(state)
}

/**
 * 会话隔离断言：本状态与另一会话/账号凭据上下文不可混用。
 * 返回 true 表示当前状态与给定会话/账号一致（隔离成立）。
 */
export function sessionIsolationHolds(state: OwnershipState, other: { sessionId: string; accountRef: string | null }): boolean {
  if (state.sessionId !== other.sessionId) {return false}
  if (state.accountRef !== other.accountRef) {return false}
  return true
}
