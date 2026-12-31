/**
 * 分轨配额与 TTL（§5.10.10、FT-I06/I07）：外部轨 20 GiB / 30 天；检查点轨 10 GiB / 20 个 / 30 天；
 * 两轨互不挤占；在用副本不因配额耗尽被删除；旧未跟踪文件差集保护，不静默覆盖。纯函数。
 */
import type { RuleResult, AuditInput } from '../route/result.js'
import { failRule, passRule } from '../route/result.js'
import type { BackupRecordLike, BackupTrack } from './types.js'

export const GIB_BYTES = 1024 ** 3
export const EXTERNAL_QUOTA_BYTES = 20 * GIB_BYTES
export const CHECKPOINT_QUOTA_BYTES = 10 * GIB_BYTES
export const CHECKPOINT_MAX_COUNT = 20
export const TRACK_TTL_MS = 30 * 24 * 3600 * 1000

export interface QuotaDecision {
  exhausted: boolean
  expired: boolean
  reclaimable: boolean
  reason: string | null
}

function audit(record: BackupRecordLike, outcome: 'success' | 'denied', reasonCode: string | null, detail: string): AuditInput {
  return { eventType: 'policy_decision', outcome, reasonCode, subjectRef: { kind: 'backup', id: record.id }, detail }
}

function quotaExhaustedAudit(record: BackupRecordLike, detail: string): AuditInput {
  return { eventType: 'backup_capture', outcome: 'blocked', reasonCode: 'BACKUP_QUOTA_EXHAUSTED', subjectRef: { kind: 'backup', id: record.id }, detail }
}

/** 分轨配额 / TTL 裁决。 */
export function evaluateQuota(record: BackupRecordLike, nowMs: number): RuleResult<QuotaDecision> {
  const track: BackupTrack = record.quota.track
  const overBytes = track === 'external'
    ? record.quota.usedBytes > EXTERNAL_QUOTA_BYTES
    : record.quota.usedBytes > CHECKPOINT_QUOTA_BYTES
  const overCount = track === 'checkpoint' && record.quota.usedCount > CHECKPOINT_MAX_COUNT
  const exhausted = overBytes || overCount
  const expired = record.quota.expiresAt !== null && nowMs > record.quota.expiresAt
  const reclaimable = !record.inUse

  if (exhausted) {
    const decision: QuotaDecision = { exhausted, expired, reclaimable, reason: overCount ? '检查点数量超界' : '分轨字节配额超界' }
    return failRule('BACKUP_QUOTA_EXHAUSTED', decision, quotaExhaustedAudit(record, decision.reason ?? ''))
  }
  if (expired) {
    return passRule({ exhausted, expired, reclaimable, reason: 'TTL 到期' }, audit(record, 'denied', 'POLICY_BLOCKED', 'TTL 到期，触发策略阻断'))
  }
  return passRule({ exhausted: false, expired: false, reclaimable, reason: null }, audit(record, 'success', null, '配额与 TTL 未触顶'))
}

/**
 * 旧未跟踪文件差集：existing 中存在、planned 快照未覆盖的文件受保护，不静默删除/覆盖。
 * 返回受保护文件清单与本次新增清单。
 */
export function untrackedDiff(existing: string[], planned: string[]): { protectedFiles: string[]; addedFiles: string[] } {
  const plannedSet = new Set(planned)
  const existingSet = new Set(existing)
  const protectedFiles = existing.filter((f) => !plannedSet.has(f))
  const addedFiles = planned.filter((f) => !existingSet.has(f))
  return { protectedFiles, addedFiles }
}
