/**
 * 同步队列纯函数（§5.11.2、§5.11.3、FT-F 组）：
 * 实体闭集 / 非空向量前置 / 账号元数据剥离 / 序号哈希一致 / 五态状态机。纯函数。
 */
import type { ErrorCode } from '../../contracts/codes.js'
import { QUEUE_OP_TYPES, SYNC_ENTITY_KINDS, type QueueOpType, type QueueStatus, type SyncEntityKind } from '../../contracts/enums.js'
import type { RuleResult, AuditInput } from '../route/result.js'
import { failRule, passRule } from '../route/result.js'
import { isNonEmptyVector, type Vector } from './vector.js'

export interface QueueItemLike {
  id: string
  entityKind: string
  entityId: string
  opType: QueueOpType
  vector: Vector
  seq: number
  seqHash: string
  accountRef?: string | null
  status: QueueStatus
  peerBound?: boolean
}

/** 本地专属实体闭集外清单（不参与墓碑 / 队列 / 信封）。 */
export const LOCAL_EXCLUSIVE_ENTITIES = new Set([
  'CardInboxItem',
  'LearningImportBatch',
  'RunEvent',
  'Evidence',
  'ReviewHistory',
])

export function isKnownEntityKind(kind: string): kind is SyncEntityKind {
  return (SYNC_ENTITY_KINDS as readonly string[]).includes(kind)
}

function audit(item: QueueItemLike, outcome: 'success' | 'denied' | 'blocked', reasonCode: string | null, detail: string, eventType: 'sync_apply' | 'sync_conflict' = 'sync_apply'): AuditInput {
  return { eventType, outcome, reasonCode, subjectRef: { kind: 'queueItem', id: item.id }, detail }
}

/** 入队 / 信封前置校验：实体闭集 + 非空向量 + 序号与哈希齐备。 */
export function validateEnqueue(item: QueueItemLike): RuleResult<QueueItemLike> {
  if (!isKnownEntityKind(item.entityKind) || LOCAL_EXCLUSIVE_ENTITIES.has(item.entityKind)) {
    return failRule(
      'CONTRACT_ENUM_UNKNOWN',
      item,
      audit(item, 'denied', 'CONTRACT_ENUM_UNKNOWN', `实体类型闭集外: ${item.entityKind}`),
    )
  }
  if (!isNonEmptyVector(item.vector)) {
    return failRule(
      'CONTRACT_FIELD_MISSING',
      item,
      audit(item, 'denied', 'CONTRACT_FIELD_MISSING', '入队/信封前向量必须非空'),
    )
  }
  if (typeof item.seq !== 'number' || item.seqHash === '') {
    return failRule(
      'CONTRACT_FIELD_MISSING',
      item,
      audit(item, 'denied', 'CONTRACT_FIELD_MISSING', '序号或序号哈希缺失'),
    )
  }
  if (!QUEUE_OP_TYPES.includes(item.opType)) {
    return failRule(
      'CONTRACT_ENUM_UNKNOWN',
      item,
      audit(item, 'denied', 'CONTRACT_ENUM_UNKNOWN', `opType 闭集外: ${item.opType}`),
    )
  }
  return passRule(item, audit(item, 'success', null, '入队前置通过'))
}

/** 打包前剥离账号元数据（accountRef 不作为收到即可解析为前置）。 */
export function stripAccountMetadata<T extends { accountRef?: string | null }>(envelope: T): Omit<T, 'accountRef'> {
  const rest = { ...envelope }
  delete (rest as Partial<typeof rest>).accountRef
  return rest
}

/** 对端未绑定时不换绑：本地账号与对端绑定状态一致才允许绑定。 */
export function rebindAllowed(localAccountRef: string | null, peerBound: boolean): boolean {
  return Boolean(localAccountRef) && peerBound
}

/** 同序号哈希不一致 → SEQ_CONFLICT。 */
export function checkSeqConflict(item: QueueItemLike, expectedHash: string): boolean {
  return item.seqHash !== expectedHash
}

export interface SequenceDedupResult {
  status: 'duplicate' | 'conflict' | 'new'
  existing: QueueItemLike | null
  /** 闭集业务码；冲突分支为 SEQ_CONFLICT，幂等/新条目为 null。 */
  code: ErrorCode | null
}

/**
 * 同 (runId, seq) 幂等判定：哈希一致 → 去重复用；哈希不一致 → SEQ_CONFLICT；无记录 → 新条目。
 */
export function dedupSequence(existing: QueueItemLike[], runId: string, seq: number, seqHash: string): SequenceDedupResult {
  const prior = existing.find((e) => e.id === runId && e.seq === seq)
  if (!prior) {return { status: 'new', existing: null, code: null }}
  if (prior.seqHash === seqHash) {return { status: 'duplicate', existing: prior, code: null }}
  return { status: 'conflict', existing: prior, code: 'SEQ_CONFLICT' }
}

const QUEUE_TRANSITIONS: Record<QueueStatus, readonly QueueStatus[]> = {
  pending: ['applied', 'conflict', 'quarantined', 'cancelled'],
  conflict: ['quarantined', 'pending', 'cancelled'],
  quarantined: ['pending', 'cancelled'],
  applied: [],
  cancelled: [],
}

export type QueueAction = 'apply' | 'mark_conflict' | 'quarantine' | 'cancel' | 'retry'

const ACTION_TARGET: Record<QueueAction, QueueStatus> = {
  apply: 'applied',
  mark_conflict: 'conflict',
  quarantine: 'quarantined',
  cancel: 'cancelled',
  retry: 'pending',
}

/** 队列五态迁移；conflict=分叉，quarantined=隔离；cancelled 仅显式取消 + 审计。 */
export function transitionQueue(item: QueueItemLike, action: QueueAction): RuleResult<QueueItemLike> {
  const target = ACTION_TARGET[action]
  if (!QUEUE_TRANSITIONS[item.status].includes(target)) {
    return failRule(
      null,
      { ...item },
      audit(item, 'denied', 'ILLEGAL_STATE', `非法队列迁移 ${item.status} → ${target}`, 'sync_conflict'),
      'ILLEGAL_STATE',
    )
  }
  const next: QueueItemLike = { ...item, status: target }
  return passRule(next, audit(next, 'success', null, `队列 ${item.status} → ${target}`, target === 'conflict' ? 'sync_conflict' : 'sync_apply'))
}
