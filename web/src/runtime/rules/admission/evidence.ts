/**
 * 证据链与变体剥离纯函数（§5.10.8、FT-B02/B03/B04/B07）：
 * 孤儿证据判定、thinking/密文/工具错误载荷剥离、封口检查点不可追加、lineage 链校验。纯函数。
 */
import type { RuleResult, AuditInput } from '../route/result.js'
import { failRule, passRule } from '../route/result.js'

function audit(outcome: 'success' | 'denied', reasonCode: string | null, detail: string): AuditInput {
  return { eventType: 'draft_lifecycle', outcome, reasonCode, subjectRef: null, detail }
}

/** 孤儿证据：无合法事件链 / 证据缺失 → EVIDENCE_BROKEN + GATE_DENIED。 */
export function validateEvidenceChain(evidenceIds: string[], chainOk: boolean): RuleResult<{ orphan: boolean; rejectCodes: string[] }> {
  if (!chainOk || evidenceIds.length === 0) {
    return failRule(
      'EVIDENCE_BROKEN',
      { orphan: true, rejectCodes: ['EVIDENCE_BROKEN', 'GATE_DENIED'] },
      audit('denied', 'EVIDENCE_BROKEN', '孤儿证据：无合法事件链'),
    )
  }
  return passRule({ orphan: false, rejectCodes: [] }, audit('success', null, '证据链有效'))
}

const THINKING_BLOCK = /<thought>[\s\S]*?<\/thought>/g
const THINKING_LINE = /^\s*thinking:\s?.*$/gm
const TOOL_ERROR_LINE = /\[tool_error\][^\n]*/g
const CIPHER_PATTERN = /[A-Fa-f0-9]{40,}/g

export interface StripResult {
  cleaned: string | null
  stripped: boolean
}

/**
 * 剥离 thinking 变体 / 密文 / 工具错误载荷；剥离后为空或不可识别 → cleaned=null（EVIDENCE_BROKEN）。
 */
export function stripEvidenceVariants(text: string): StripResult {
  let cleaned = text
  let stripped = false
  if (THINKING_BLOCK.test(cleaned)) { cleaned = cleaned.replace(THINKING_BLOCK, ''); stripped = true }
  if (THINKING_LINE.test(cleaned)) { cleaned = cleaned.replace(THINKING_LINE, ''); stripped = true }
  if (TOOL_ERROR_LINE.test(cleaned)) { cleaned = cleaned.replace(TOOL_ERROR_LINE, ''); stripped = true }
  if (CIPHER_PATTERN.test(cleaned)) { cleaned = cleaned.replace(CIPHER_PATTERN, ''); stripped = true }
  cleaned = cleaned.trim()
  if (cleaned === '') {return { cleaned: null, stripped }}
  return { cleaned, stripped }
}

/** 封口检查点不可追加 Evidence（B04/E05）。 */
export function appendEvidenceAllowed(checkpointSealed: boolean): RuleResult<{ allowed: boolean }> {
  if (checkpointSealed) {
    return failRule(
      'EVIDENCE_BROKEN',
      { allowed: false },
      audit('denied', 'EVIDENCE_BROKEN', '封口检查点不可追加 Evidence'),
    )
  }
  return passRule({ allowed: true }, audit('success', null, '未封口检查点可追加 Evidence'))
}

/** lineage 链校验：当前草稿的上游 lineage 必须全部存在于既有草稿集合。 */
export function lineageValid(lineageIds: string[], priorDraftIds: string[]): boolean {
  const prior = new Set(priorDraftIds)
  return lineageIds.every((id) => prior.has(id))
}
