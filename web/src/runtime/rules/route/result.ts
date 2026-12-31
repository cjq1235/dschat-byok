/**
 * P0 PR2 规则层共享结果信封与审计事件输入（纯函数，无副作用）。
 * 规则函数只返回新对象，不原地 mutate 入参；审计 eventType/outcome 复用 PR1 契约闭集。
 */
import type { ErrorCode } from '../../contracts/codes.js'
import type { AuditEventType, AuditOutcome } from '../../contracts/enums.js'

export interface AuditSubjectRef {
  kind: string
  id: string
}

/** 规则层输出的审计事件输入；落库前由上层补齐 id/at/deviceId 等契约字段。 */
export interface AuditInput {
  eventType: AuditEventType
  outcome: AuditOutcome
  reasonCode?: string | null
  subjectRef?: AuditSubjectRef | null
  detail?: string | null
  ownerMode?: string | null
}

/** 规则结果：ok=true 时 code 为 null；state 为新对象（不回写入参）。 */
export interface RuleResult<T = Record<string, unknown>> {
  ok: boolean
  code: ErrorCode | null
  state: T
  audit: AuditInput | null
  /** 一次裁决产生多条审计事件时的补充事件；主审计仍在 audit。 */
  audits?: AuditInput[]
  reasonCode?: string | null
}

export function passRule<T>(state: T, audit: AuditInput | null = null): RuleResult<T> {
  return { ok: true, code: null, state, audit }
}

export function failRule<T>(
  code: ErrorCode | null,
  state: T,
  audit: AuditInput,
  reasonCode: string | null = null,
  extra: { audits?: AuditInput[] } = {},
): RuleResult<T> {
  return { ok: false, code, state, audit, reasonCode, audits: extra.audits }
}

/** 深冻结输入（测试用）；规则实现不得依赖冻结副作用。 */
export function deepFreeze<T>(value: T): T {
  if (value === null || typeof value !== 'object') {
    return value
  }
  if (Array.isArray(value)) {
    for (const item of value) {
      deepFreeze(item)
    }
    return Object.freeze(value)
  }
  for (const key of Object.keys(value as Record<string, unknown>)) {
    deepFreeze((value as Record<string, unknown>)[key])
  }
  return Object.freeze(value)
}
