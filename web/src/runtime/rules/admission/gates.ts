/**
 * 准入门禁纯函数（§6.5.1、FT-E 组/B 组）：
 * 阶段 / 空文本 / 检查点存在性与教学资格 / 封口 / 证据完整 / 查重；幂等键复用与终态不复用。纯函数。
 */
import type { RuleResult, AuditInput } from '../route/result.js'
import { failRule, passRule } from '../route/result.js'
import { RETELL_STATES, TEACHING_PHASES } from '../../contracts/enums.js'
import type { DraftLike, ExistingCard, GateOutcome, PriorDecision } from './types.js'

function audit(outcome: 'success' | 'denied' | 'blocked', reasonCode: string | null, detail: string): AuditInput {
  return { eventType: 'card_admission', outcome, reasonCode, subjectRef: null, detail }
}

function blank(text: string): boolean {
  return typeof text !== 'string' || text.trim() === ''
}

/**
 * 显式门禁布尔聚合：逐项检查，任一不过 → rejected 并携带对应 reasonCode；
 * 全过 → admitted。顺序：阶段 → 空文本 → 检查点存在 → 教学资格/证据 → 封口 → 证据完整 → 查重。
 */
export function evaluateDraft(draft: DraftLike, existingCards: ExistingCard[]): RuleResult<GateOutcome> {
  const reasonCodes: string[] = []

  // 阶段门禁：阶段须落在 PR1 TEACHING_PHASES 闭集；modeled/guided 阶段不允许生成草稿。
  if (!TEACHING_PHASES.includes(draft.teachingPhase)) {
    reasonCodes.push('CONTRACT_ENUM_UNKNOWN')
    return failRule('CONTRACT_ENUM_UNKNOWN', { admitted: false, reasonCodes }, audit('denied', 'ILLEGAL_TEACHING_PHASE', `非法教学阶段: ${String(draft.teachingPhase)}`), 'ILLEGAL_TEACHING_PHASE')
  }
  if (draft.teachingPhase === 'modeled' || draft.teachingPhase === 'guided') {
    reasonCodes.push('GATE_DENIED')
    return failRule('GATE_DENIED', { admitted: false, reasonCodes }, audit('denied', 'STAGE_NOT_ALLOWED', '当前阶段不允许生成草稿'), 'STAGE_NOT_ALLOWED')
  }

  // 空文本。
  if (blank(draft.front) || blank(draft.backText)) {
    reasonCodes.push('EMPTY_TEXT')
    return failRule('EMPTY_TEXT', { admitted: false, reasonCodes }, audit('denied', 'EMPTY_TEXT', '正面或背面为空文本'))
  }

  // 检查点存在性：缺失检查点 CHECKPOINT_MISSING。
  if (!draft.checkpoint || !draft.checkpoint.id) {
    reasonCodes.push('CHECKPOINT_MISSING')
    return failRule('CHECKPOINT_MISSING', { admitted: false, reasonCodes }, audit('denied', 'CHECKPOINT_MISSING', '缺少对应学习检查点'))
  }

  // 复述门禁（§5.7/§6.4/FT-E03）：retellState 省略按默认 none；闭集外 → CONTRACT_ENUM_UNKNOWN；
  // pending 复述未达标 → GATE_DENIED，审计本地 reasonCode=RETELL_PENDING（Error.code 仍为闭集码 GATE_DENIED）。
  const retellState = draft.checkpoint.retellState ?? 'none'
  if (!RETELL_STATES.includes(retellState)) {
    reasonCodes.push('CONTRACT_ENUM_UNKNOWN')
    return failRule(
      'CONTRACT_ENUM_UNKNOWN',
      { admitted: false, reasonCodes },
      audit('denied', 'ILLEGAL_RETELL_STATE', `非法复述状态: ${String(retellState)}`),
      'ILLEGAL_RETELL_STATE',
    )
  }
  if (retellState === 'pending') {
    reasonCodes.push('GATE_DENIED')
    return failRule(
      'GATE_DENIED',
      { admitted: false, reasonCodes },
      audit('denied', 'RETELL_PENDING', '复述未达标（pending），拒绝准入'),
      'RETELL_PENDING',
    )
  }

  // 检查点门禁状态：未 passed → GATE_DENIED；不可教 → EVIDENCE_BROKEN。
  if (draft.checkpoint.gateStatus !== 'passed') {
    reasonCodes.push('GATE_DENIED')
    return failRule('GATE_DENIED', { admitted: false, reasonCodes }, audit('denied', 'GATE_DENIED', '检查点门禁未通过'))
  }
  if (!draft.checkpoint.teachable) {
    reasonCodes.push('EVIDENCE_BROKEN')
    return failRule('EVIDENCE_BROKEN', { admitted: false, reasonCodes }, audit('denied', 'EVIDENCE_BROKEN', '检查点不可教，证据链断裂'))
  }

  // 封口门禁：未封口草稿 DRAFT_NOT_SEALED。
  if (!draft.sealed) {
    reasonCodes.push('DRAFT_NOT_SEALED')
    return failRule('DRAFT_NOT_SEALED', { admitted: false, reasonCodes }, audit('denied', 'DRAFT_NOT_SEALED', '草稿未封口，拒绝准入'))
  }

  // 证据完整：证据缺失或非法变体 → EVIDENCE_BROKEN。
  if (!draft.evidencePresent || !draft.evidenceValid) {
    reasonCodes.push('EVIDENCE_BROKEN')
    return failRule('EVIDENCE_BROKEN', { admitted: false, reasonCodes }, audit('denied', 'EVIDENCE_BROKEN', '证据缺失或非法内容变体'))
  }

  // 查重：重复卡保留既有卡，新稿拒绝。
  if (existingCards.some((c) => c.cardKey === draft.cardKey)) {
    reasonCodes.push('GATE_DENIED')
    return failRule('GATE_DENIED', { admitted: false, reasonCodes }, audit('denied', 'DUPLICATE_CARD', '重复卡，保留既有卡'), 'DUPLICATE_CARD')
  }

  return passRule({ admitted: true, reasonCodes }, audit('success', null, '显式门禁全部通过'))
}

export interface IdempotencyDecision {
  reuse: boolean
  prior: PriorDecision | null
}

/**
 * 幂等键裁决：命中既有准入决策 → 复用；rejected 终态决策的键不复用（须重新准入）。
 */
export function reuseIdempotencyKey(draft: DraftLike, priorDecisions: PriorDecision[]): RuleResult<IdempotencyDecision> {
  const prior = priorDecisions.find((p) => p.idempotencyKey === draft.idempotencyKey)
  if (!prior) {
    return passRule({ reuse: false, prior: null })
  }
  if (prior.decision === 'rejected') {
    return failRule(
      'GATE_DENIED',
      { reuse: false, prior },
      audit('denied', 'IDEMPOTENCY_TERMINAL_REJECTED', '既有 rejected 终态决策，幂等键不复用'),
      'IDEMPOTENCY_TERMINAL_REJECTED',
    )
  }
  return passRule({ reuse: true, prior }, audit('success', null, '复用既有准入决策，不新建'))
}
