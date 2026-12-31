/**
 * Owner 状态 Fake（PR3 集成层）：包装 PR2 rules/route/owner 纯函数，闭包隔离会话/账号上下文。
 * 重启恢复：未持久化回 UNASSIGNED；在途 run 标 RUN_PROCESS_LOST 转 OWNER_BLOCKED，不自动续跑。
 * 零自动回退：401/403/超时/通道不可用不自动换 owner/账号/Provider/Adapter。
 */
import type { ErrorCode } from '../contracts/codes.js'
import {
  applyOwnerError,
  confirmBlockedExit,
  recoverAfterRestart,
  rejectSecondOwner,
  requestSwitchOwner,
  sessionIsolationHolds,
  type OwnershipState,
} from '../rules/route/owner.js'
import type { AuditInput } from '../rules/route/result.js'
import type { OwnerMode, OwnershipState as OwnershipStateEnum } from '../contracts/enums.js'
import type { IdFactory } from './clock.js'
import { makeError, type PortResult } from './errors.js'
import type { AuditCollector } from './audit.js'

export interface OwnerSnapshot {
  sessionId: string
  ownerMode: OwnerMode
  accountRef: string | null
  state: OwnershipStateEnum
  explicit: boolean
  pendingRuns: number
  pendingToolCalls: number
  reasonCode: string | null
}

export interface OwnerState {
  snapshot(): OwnerSnapshot
  applyError(code: ErrorCode, rawTrigger?: string, fallback?: { matched: boolean }): PortResult<OwnerSnapshot>
  requestSwitch(target: { ownerMode: OwnerMode; accountRef: string | null; explicit: boolean }): PortResult<OwnerSnapshot>
  confirmBlockedExit(explicitConfirm: boolean, target: { ownerMode: OwnerMode; accountRef: string | null }): PortResult<OwnerSnapshot>
  rejectSecond(proposed: { ownerMode: OwnerMode; accountRef: string | null }): PortResult<OwnerSnapshot>
  recoverAfterRestart(persisted: { ownerMode: OwnerMode; accountRef: string | null } | null, inProgressRuns: number): PortResult<OwnerSnapshot>
  isolationHolds(other: { sessionId: string; accountRef: string | null }): boolean
}

function toSnapshot(state: OwnershipState): OwnerSnapshot {
  return {
    sessionId: state.sessionId,
    ownerMode: state.ownerMode,
    accountRef: state.accountRef,
    state: state.state,
    explicit: state.explicit,
    pendingRuns: state.pendingRuns,
    pendingToolCalls: state.pendingToolCalls,
    reasonCode: state.reasonCode,
  }
}

export function makeOwnerState(
  ids: IdFactory,
  audit: AuditCollector,
  initial: OwnerSnapshot,
): OwnerState {
  let current: OwnershipState = { ...initial }

  function auditRule(result: { audit: AuditInput | null; audits?: AuditInput[] }) {
    const all = [result.audit, ...(result.audits ?? [])].filter((a): a is AuditInput => a !== null)
    for (const a of all) {
      audit.record({
        eventType: a.eventType,
        outcome: a.outcome,
        reasonCode: a.reasonCode ?? null,
        subjectRef: a.subjectRef ?? null,
        detail: a.detail ?? null,
        ownerMode: a.ownerMode ?? null,
      })
    }
  }

  function port(result: ReturnType<typeof applyOwnerError>): PortResult<OwnerSnapshot> {
    auditRule(result)
    current = result.state
    if (result.ok) {
      return { ok: true, value: toSnapshot(current) }
    }
    const code = result.code ?? 'OWNER_CONFLICT'
    const err = makeError(ids, code, result.audit?.detail ?? `owner 裁决失败: ${code}`, null)
    return { ok: false, error: err }
  }

  return {
    snapshot: () => toSnapshot(current),
    applyError: (code, rawTrigger, fallback) => port(applyOwnerError(current, code, rawTrigger, fallback)),
    requestSwitch: (target) => port(requestSwitchOwner(current, target)),
    confirmBlockedExit: (explicitConfirm, target) => port(confirmBlockedExit(current, explicitConfirm, target)),
    rejectSecond: (proposed) => port(rejectSecondOwner(current, proposed)),
    recoverAfterRestart: (persisted, inProgressRuns) => port(recoverAfterRestart({ persisted, inProgressRuns })),
    isolationHolds: (other) => sessionIsolationHolds(current, other),
  }
}
