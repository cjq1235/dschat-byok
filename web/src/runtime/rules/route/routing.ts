/**
 * 角色路由与预授权备胎链（§6.2、FT-G16/D12/D13）：
 * 角色与 Adapter/账号正交；requested/effective 失配 → ROUTE_MISMATCH 终止 attempt；
 * 备胎四环顺序 same_role_alt → declared_cheap_api → local → skip；未授权/跨角色不入链。
 * 纯函数。
 */
import type { RuleResult, AuditInput } from '../route/result.js'
import { failRule, passRule } from '../route/result.js'

export interface RouteAssignment {
  id: string
  adapterId: string
  accountRef: string | null
  modelRef: string
  nodeId?: string | null
  preAuthorized: boolean
  role?: string
}

export interface RouteTarget {
  adapterId?: string
  accountRef?: string | null
  modelRef?: string
}

export interface EffectiveTarget {
  adapterId: string
  accountRef: string | null
  modelRef: string
  nodeId?: string | null
}

/** 备胎四环冻结顺序（§6.2 / FT-I08）。 */
export const FALLBACK_RING_ORDER = ['same_role_alt', 'declared_cheap_api', 'local', 'skip'] as const
export type FallbackRing = (typeof FALLBACK_RING_ORDER)[number]

export interface FallbackChainEntry {
  kind: FallbackRing
  ref: string
  assignment?: RouteAssignment
}

export interface FallbackRecord {
  logicalRunId: string
  attemptId: string
  from: { adapterId: string; accountRef: string | null; reasonCode: string }
  to: { adapterId: string; accountRef: string | null; modelRef?: string }
  reasonCode: string
}

/** requested 与 effective 是否对齐（requested 显式指定的字段必须一致）。 */
export function requestedAligns(requested: RouteTarget, effective: EffectiveTarget): boolean {
  if (requested.adapterId !== undefined && requested.adapterId !== effective.adapterId) {return false}
  if (requested.accountRef !== undefined && requested.accountRef !== effective.accountRef) {return false}
  if (requested.modelRef !== undefined && requested.modelRef !== effective.modelRef) {return false}
  return true
}

export interface RouteDecision {
  status: 'matched' | 'mismatch' | 'exhausted'
  effective: EffectiveTarget | null
}

/**
 * 路由裁决：能力裁决未通过时由上层阻塞；本函数只处理 requested/effective 对齐。
 * 失配 → ROUTE_MISMATCH，终止本次 attempt，不静默换角色/账号冒充，记 route_mismatch 审计。
 */
export function resolveRoute(role: string, requested: RouteTarget, effective: EffectiveTarget | null): RuleResult<RouteDecision> {
  if (!effective) {
    return failRule(
      'ROUTE_MISMATCH',
      { status: 'exhausted', effective: null },
      { eventType: 'route_mismatch', outcome: 'denied', reasonCode: 'ROUTE_MISMATCH', subjectRef: { kind: 'role', id: role }, detail: '无有效承接' },
    )
  }
  if (!requestedAligns(requested, effective)) {
    return failRule(
      'ROUTE_MISMATCH',
      { status: 'mismatch', effective },
      { eventType: 'route_mismatch', outcome: 'denied', reasonCode: 'ROUTE_MISMATCH', subjectRef: { kind: 'role', id: role }, detail: 'requested 与 effective 无法对齐，终止 attempt' },
    )
  }
  return passRule({ status: 'matched', effective }, { eventType: 'route_mismatch', outcome: 'success', reasonCode: null, subjectRef: { kind: 'role', id: role }, detail: '路由匹配' })
}

/** 备胎授权校验：必须预授权且角色一致（跨角色拒绝，不入链）。 */
export function authorizeFallback(assignment: RouteAssignment, currentRole: string): { allowed: boolean; reason: string | null } {
  if (!assignment.preAuthorized) {
    return { allowed: false, reason: 'FALLBACK_NOT_AUTHORIZED' }
  }
  if (assignment.role !== undefined && assignment.role !== currentRole) {
    return { allowed: false, reason: 'FALLBACK_CROSS_ROLE' }
  }
  return { allowed: true, reason: null }
}

export interface FallbackSelection {
  ring: FallbackRing | null
  assignment: RouteAssignment | null
  exhausted: boolean
}

/**
 * 按四环顺序在预授权链中挑选可用备胎；未授权/跨角色条目跳过。
 * 链上全部不可用 → exhausted，不回退未授权通道。
 */
export function selectFallback(chain: FallbackChainEntry[], role: string): FallbackSelection {
  const byRing = new Map<FallbackRing, FallbackChainEntry[]>()
  for (const entry of chain) {
    const list = byRing.get(entry.kind) ?? []
    list.push(entry)
    byRing.set(entry.kind, list)
  }
  for (const ring of FALLBACK_RING_ORDER) {
    for (const entry of byRing.get(ring) ?? []) {
      if (entry.assignment) {
        const auth = authorizeFallback(entry.assignment, role)
        if (auth.allowed) {
          return { ring, assignment: entry.assignment, exhausted: false }
        }
      } else if (ring === 'skip') {
        return { ring: 'skip', assignment: null, exhausted: true }
      }
    }
  }
  return { ring: null, assignment: null, exhausted: true }
}

/** 构造 FallbackAttempt 留痕记录 + role_fallback 审计（D12）。 */
export function recordFallback(
  logicalRunId: string,
  attemptId: string,
  from: { adapterId: string; accountRef: string | null; reasonCode: string },
  to: { adapterId: string; accountRef: string | null; modelRef?: string },
  reasonCode: string,
): { record: FallbackRecord; audit: AuditInput } {
  const record: FallbackRecord = { logicalRunId, attemptId, from, to, reasonCode }
  const audit: AuditInput = {
    eventType: 'role_fallback',
    outcome: 'success',
    reasonCode,
    subjectRef: { kind: 'logicalRun', id: logicalRunId },
    detail: `备胎切换 ${from.adapterId} → ${to.adapterId}（${reasonCode}）`,
  }
  return { record, audit }
}
