/**
 * 备份记录状态机（§6.4.1、FT-I04/I05）：九态闭集迁移；capture_failed/pending 不得跳 recorded；
 * 写失败 / 哈希不符 → BACKUP_FAILED，目标保持原状。纯函数。
 */
import type { BackupStatus } from '../../contracts/enums.js'
import { sha256Hex } from '../../contracts/profileHash.js'
import type { RuleResult, AuditInput } from '../route/result.js'
import { failRule, passRule } from '../route/result.js'
import type { BackupRecordLike } from './types.js'

const TRANSITIONS: Record<BackupStatus, readonly BackupStatus[]> = {
  pending: ['capturing', 'capture_failed'],
  capturing: ['recorded', 'capture_failed'],
  capture_failed: ['pending', 'cleaned'],
  recorded: ['restoring', 'superseded', 'cleaned'],
  restoring: ['restored', 'restore_failed'],
  restore_failed: ['restoring', 'cleaned'],
  restored: ['superseded', 'cleaned'],
  superseded: ['cleaned'],
  cleaned: [],
}

function audit(record: BackupRecordLike, outcome: 'success' | 'denied' | 'failed', reasonCode: string | null, detail: string): AuditInput {
  return {
    eventType: 'backup_capture',
    outcome,
    reasonCode,
    subjectRef: { kind: 'backup', id: record.id },
    detail,
  }
}

export function transitionBackup(current: BackupRecordLike, to: BackupStatus): RuleResult<BackupRecordLike> {
  if (!TRANSITIONS[current.status].includes(to)) {
    return failRule(
      null,
      { ...current },
      audit(current, 'denied', 'ILLEGAL_STATE', `非法备份迁移 ${current.status} → ${to}`),
      'ILLEGAL_STATE',
    )
  }
  const next: BackupRecordLike = { ...current, status: to, quota: { ...current.quota } }
  return passRule(next, audit(next, 'success', null, `备份 ${current.status} → ${to}`))
}

/** 复算内容哈希（纯 TS 归一化 + sha256Hex，不读 fs）。 */
export function recomputeContentHash(source: Record<string, unknown>): string {
  const canonical = JSON.stringify(source, Object.keys(source).sort())
  return sha256Hex(canonical)
}

export interface HashVerification {
  sourceMatch: boolean
  contentMatch: boolean
}

/**
 * 复算并比对 sourceHash / contentHash；任一不符 → BACKUP_FAILED，记录保持原状。
 */
export function verifyBackup(record: BackupRecordLike, sourceSnapshot: Record<string, unknown>, contentPayload: Record<string, unknown>): RuleResult<HashVerification> {
  const sourceHash = recomputeContentHash(sourceSnapshot)
  const contentHash = recomputeContentHash(contentPayload)
  const sourceMatch = record.sourceHash === sourceHash
  const contentMatch = record.contentHash === contentHash
  if (!sourceMatch || !contentMatch) {
    return failRule(
      'BACKUP_FAILED',
      { sourceMatch, contentMatch },
      audit(record, 'failed', 'BACKUP_FAILED', '哈希复算不符，目标保持原状'),
    )
  }
  return passRule({ sourceMatch, contentMatch }, audit(record, 'success', null, '哈希复算一致'))
}
