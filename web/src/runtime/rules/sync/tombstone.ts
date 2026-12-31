/**
 * 墓碑规则（§5.11.4、FT-F 组）：活动墓碑唯一；再次删除新 tombstoneId、generation+1、旧墓碑 supersededBy；
 * 普通 update 严格支配墓碑不自动解除；实体闭集与本地专属实体拒绝。纯函数。
 */
import type { RuleResult, AuditInput } from '../route/result.js'
import { failRule, passRule } from '../route/result.js'
import { isKnownEntityKind, LOCAL_EXCLUSIVE_ENTITIES } from './queue.js'
import { strictlyDominates, type Vector } from './vector.js'

export type TombstoneStatus = 'active' | 'superseded' | 'cleaned'

export interface TombstoneLike {
  id: string
  entityKind: string
  entityId: string
  generation: number
  status: TombstoneStatus
  supersededBy: string | null
  vector: Vector
}

export interface DeleteRequest {
  entityKind: string
  entityId: string
  vector: Vector
  tombstoneId: string
}

function audit(t: TombstoneLike | null, outcome: 'success' | 'denied', reasonCode: string | null, detail: string): AuditInput {
  return { eventType: 'entity_delete', outcome, reasonCode, subjectRef: t ? { kind: 'tombstone', id: t.id } : null, detail }
}

export function validateEntityKind(kind: string): boolean {
  return isKnownEntityKind(kind) && !LOCAL_EXCLUSIVE_ENTITIES.has(kind)
}

/**
 * 记录删除：已有活动墓碑 → 新墓碑 generation+1、旧墓碑 supersededBy 指向新 id 并置 superseded；
 * 否则新建活动墓碑。
 */
export function recordDelete(existing: TombstoneLike | null, req: DeleteRequest): RuleResult<{ next: TombstoneLike; superseded: TombstoneLike | null }> {
  if (!validateEntityKind(req.entityKind)) {
    return failRule('CONTRACT_ENUM_UNKNOWN', { next: null as unknown as TombstoneLike, superseded: null }, audit(null, 'denied', 'CONTRACT_ENUM_UNKNOWN', `实体类型闭集外: ${req.entityKind}`))
  }

  if (existing && existing.status === 'active') {
    const next: TombstoneLike = {
      id: req.tombstoneId,
      entityKind: req.entityKind,
      entityId: req.entityId,
      generation: existing.generation + 1,
      status: 'active',
      supersededBy: null,
      vector: { ...req.vector },
    }
    const superseded: TombstoneLike = { ...existing, status: 'superseded', supersededBy: next.id }
    return passRule({ next, superseded }, audit(existing, 'success', null, '再次删除：旧墓碑被取代'))
  }

  const next: TombstoneLike = {
    id: req.tombstoneId,
    entityKind: req.entityKind,
    entityId: req.entityId,
    generation: 1,
    status: 'active',
    supersededBy: null,
    vector: { ...req.vector },
  }
  return passRule({ next, superseded: existing }, audit(next, 'success', null, '新建活动墓碑'))
}

/**
 * 普通 update 与活动墓碑比较：即使 incoming 严格支配墓碑向量，也不自动解除删除态；
 * 保持删除 + 冲突转人工审计。返回 true 表示存在支配关系（不得自动复活）。
 */
export function updateDoesNotUnblock(tombstone: TombstoneLike, incomingVector: Vector): boolean {
  return strictlyDominates(incomingVector, tombstone.vector)
}

export function findActiveTombstone(tombstones: TombstoneLike[], entityId: string): TombstoneLike | undefined {
  return tombstones.find((t) => t.entityId === entityId && t.status === 'active')
}
