/**
 * 配对状态机（§6.3.1、FT-H02）：六态闭集；指纹不符拒绝且不降级首次信任（TOFU）；
 * rejected/expired/revoked 须重新发起，不沿用旧凭据。纯函数。
 */
import type { AuditOutcome, PairingStatus } from '../../contracts/enums.js'
import type { RuleResult, AuditInput } from '../route/result.js'
import { failRule, passRule } from '../route/result.js'

export interface PairingFingerprints {
  deviceFingerprint: string
  peerDeviceFingerprint: string
  hostKeyFingerprint?: string | null
}

export interface PairingState {
  id: string
  nodeId: string
  status: PairingStatus
  trustAnchor: PairingFingerprints | null
  expiresAt?: number | null
}

export type PairingAction = 'send' | 'confirm' | 'reject' | 'expire' | 'revoke'

const TRANSITIONS: Record<PairingStatus, readonly PairingStatus[]> = {
  initiated: ['awaiting_confirm'],
  awaiting_confirm: ['paired', 'pairing_rejected', 'pairing_expired'],
  paired: ['revoked'],
  pairing_rejected: [],
  pairing_expired: [],
  revoked: [],
}

function audit(state: PairingState, outcome: AuditOutcome, detail: string, reasonCode: string | null): AuditInput {
  return {
    eventType: 'node_pairing',
    outcome,
    reasonCode,
    subjectRef: { kind: 'node', id: state.nodeId },
    detail,
  }
}

function legal(current: PairingStatus, next: PairingStatus): boolean {
  return TRANSITIONS[current].includes(next)
}

/** 指纹双向核验：任一指纹不匹配即拒绝；缺失指纹不视为可信（不降级 TOFU）。 */
export function fingerprintsMatch(stored: PairingFingerprints, presented: PairingFingerprints): boolean {
  if (!presented.deviceFingerprint || !presented.peerDeviceFingerprint) {return false}
  if (stored.deviceFingerprint !== presented.peerDeviceFingerprint) {return false}
  if (stored.peerDeviceFingerprint !== presented.deviceFingerprint) {return false}
  if (stored.hostKeyFingerprint && stored.hostKeyFingerprint !== (presented.hostKeyFingerprint ?? '')) {return false}
  return true
}

export interface PairingEvent {
  action: PairingAction
  presented?: PairingFingerprints
  nowMs?: number
}

export function transitionPairing(current: PairingState, event: PairingEvent): RuleResult<PairingState> {
  const next: PairingState = { ...current, trustAnchor: current.trustAnchor ? { ...current.trustAnchor } : null }

  if (event.action === 'send') {
    if (!legal(current.status, 'awaiting_confirm')) {
      return failRule(null, current, audit(current, 'denied', `非法配对迁移 ${current.status} → awaiting_confirm`, 'ILLEGAL_STATE'))
    }
    next.status = 'awaiting_confirm'
    return passRule(next, audit(next, 'success', '已发出配对请求', null))
  }

  if (event.action === 'revoke') {
    if (!legal(current.status, 'revoked')) {
      return failRule(null, current, audit(current, 'denied', `非 paired 不可撤销: ${current.status}`, 'ILLEGAL_STATE'))
    }
    next.status = 'revoked'
    return passRule(next, audit(next, 'success', '人工撤销配对', null))
  }

  if (event.action === 'reject') {
    if (!legal(current.status, 'pairing_rejected')) {
      return failRule(null, current, audit(current, 'denied', `当前状态不可 reject: ${current.status}`, 'ILLEGAL_STATE'))
    }
    next.status = 'pairing_rejected'
    return passRule(next, audit(next, 'denied', '配对被拒绝', null))
  }
  if (event.action === 'expire') {
    if (!legal(current.status, 'pairing_expired')) {
      return failRule(null, current, audit(current, 'denied', `当前状态不可 expire: ${current.status}`, 'ILLEGAL_STATE'))
    }
    next.status = 'pairing_expired'
    return passRule(next, audit(next, 'denied', '配对码超时', null))
  }
  if (event.action === 'confirm') {
    if (!legal(current.status, 'paired')) {
      return failRule(null, current, audit(current, 'denied', `当前状态不可 confirm: ${current.status}`, 'ILLEGAL_STATE'))
    }
    if (!current.trustAnchor || !event.presented || !fingerprintsMatch(current.trustAnchor, event.presented)) {
      next.status = 'pairing_rejected'
      return failRule(null, next, audit(next, 'denied', '指纹不匹配，拒绝配对且不降级首次信任', 'FINGERPRINT_MISMATCH'))
    }
    if (current.expiresAt !== undefined && current.expiresAt !== null && (event.nowMs ?? 0) > current.expiresAt) {
      next.status = 'pairing_expired'
      return failRule(null, next, audit(next, 'denied', '确认时配对码已过期', 'PAIRING_EXPIRED'))
    }
    next.status = 'paired'
    return passRule(next, audit(next, 'success', '双指纹校验通过，配对成功', null))
  }

  return failRule(null, current, audit(current, 'denied', '未知配对动作', 'ILLEGAL_STATE'))
}
