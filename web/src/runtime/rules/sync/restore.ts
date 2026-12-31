/**
 * 显式恢复规则（§5.11.4、FT-F07/F09/F10/F12/F14）：
 * 仅 restoreOf 指向当前活动墓碑且向量严格支配才允许恢复；其余唯一码 RESTORE_INVALID，
 * 保持删除态 + 冲突转人工 + 审计，绝不复活。纯函数。
 */
import type { RuleResult, AuditInput } from '../route/result.js'
import { failRule, passRule } from '../route/result.js'
import { strictlyDominates, type Vector } from './vector.js'
import { validateEntityKind, type TombstoneLike } from './tombstone.js'

export interface RestoreRequest {
  restoreOf: string
  entityKind: string
  entityId: string
  vector: Vector
}

export interface RestoreDecision {
  restored: boolean
  tombstone: TombstoneLike | null
  reason: string | null
}

function audit(outcome: 'success' | 'denied', reasonCode: string | null, detail: string): AuditInput {
  return { eventType: 'restore_attempt', outcome, reasonCode, subjectRef: null, detail }
}

export function evaluateRestore(req: RestoreRequest, tombstones: TombstoneLike[]): RuleResult<RestoreDecision> {
  if (!validateEntityKind(req.entityKind)) {
    return failRule('CONTRACT_ENUM_UNKNOWN', { restored: false, tombstone: null, reason: 'entity_closed' }, audit('denied', 'CONTRACT_ENUM_UNKNOWN', `实体类型闭集外: ${req.entityKind}`))
  }

  const tombstone = tombstones.find((t) => t.id === req.restoreOf)
  if (!tombstone) {
    return failRule('RESTORE_INVALID', { restored: false, tombstone: null, reason: 'tombstone_not_found' }, audit('denied', 'RESTORE_INVALID', 'restoreOf 查无墓碑'))
  }
  if (tombstone.entityKind !== req.entityKind || tombstone.entityId !== req.entityId) {
    return failRule('RESTORE_INVALID', { restored: false, tombstone, reason: 'type_mismatch' }, audit('denied', 'RESTORE_INVALID', '墓碑与恢复请求类型/实体不匹配'))
  }
  if (tombstone.status === 'superseded') {
    return failRule('RESTORE_INVALID', { restored: false, tombstone, reason: 'superseded' }, audit('denied', 'RESTORE_INVALID', '墓碑已被取代，不可恢复'))
  }
  if (tombstone.status === 'cleaned') {
    return failRule('RESTORE_INVALID', { restored: false, tombstone, reason: 'cleaned' }, audit('denied', 'RESTORE_INVALID', '墓碑已清理，须新建实体 ID'))
  }
  if (tombstone.status !== 'active') {
    return failRule('RESTORE_INVALID', { restored: false, tombstone, reason: 'inactive' }, audit('denied', 'RESTORE_INVALID', '非活动墓碑不可恢复'))
  }
  if (!strictlyDominates(req.vector, tombstone.vector)) {
    return failRule('RESTORE_INVALID', { restored: false, tombstone, reason: 'vector_not_dominant' }, audit('denied', 'RESTORE_INVALID', '恢复向量未严格支配墓碑向量'))
  }

  return passRule({ restored: true, tombstone, reason: null }, audit('success', null, '显式恢复满足前置'))
}
