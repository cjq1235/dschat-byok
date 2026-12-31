/**
 * 恢复冲突裁决（§5.10.12、§6.4.2、FT-I11/I12）：五类冲突 → RESTORE_CONFLICT + conflicted，
 * 不静默覆盖；resolution 闭集 abort/preserve/explicit_confirm；受保护旧未跟踪文件保留。纯函数。
 */
import type { RuleResult, AuditInput } from '../route/result.js'
import { failRule, passRule } from '../route/result.js'
import { untrackedDiff } from './quota.js'
import type { RecoveryRecordLike, RestoreConflict, RestoreResolution } from './types.js'

const RESOLUTIONS: ReadonlySet<RestoreResolution> = new Set(['abort', 'preserve', 'explicit_confirm'])

function audit(record: RecoveryRecordLike, outcome: 'success' | 'denied' | 'failed', reasonCode: string | null, detail: string): AuditInput {
  return { eventType: 'restore_attempt', outcome, reasonCode, subjectRef: { kind: 'recovery', id: record.id }, detail }
}

/**
 * 恢复前置冲突检测：命中任一冲突类 → RESTORE_CONFLICT，RecoveryRecord.status=conflicted，
 * 目标原状，等待人工 resolution。
 */
export function evaluateRestoreConflicts(record: RecoveryRecordLike, conflict: RestoreConflict | null): RuleResult<RecoveryRecordLike> {
  if (conflict) {
    const next: RecoveryRecordLike = { ...record, status: 'conflicted', conflict }
    return failRule(
      'RESTORE_CONFLICT',
      next,
      audit(next, 'failed', 'RESTORE_CONFLICT', `恢复冲突 ${conflict.kind}：${conflict.detail}`),
    )
  }
  return passRule({ ...record, conflict: null }, audit(record, 'success', null, '恢复前置无冲突'))
}

/**
 * 冲突解决：abort（中止，目标原状）/ preserve（保留既有目标）/ explicit_confirm（人工确认后继续）。
 * 闭集外 resolution 拒绝。
 */
export function resolveConflict(record: RecoveryRecordLike, resolution: RestoreResolution): RuleResult<RecoveryRecordLike> {
  if (!RESOLUTIONS.has(resolution)) {
    return failRule(
      null,
      { ...record },
      audit(record, 'denied', 'ILLEGAL_STATE', `未知 resolution: ${resolution}`),
      'ILLEGAL_STATE',
    )
  }
  if (record.status !== 'conflicted') {
    return failRule(null, { ...record }, audit(record, 'denied', 'ILLEGAL_STATE', '非 conflicted 状态不可解决冲突'), 'ILLEGAL_STATE')
  }
  const next: RecoveryRecordLike = { ...record, resolution }
  if (resolution === 'explicit_confirm') {
    next.status = 'verifying'
    return passRule(next, audit(next, 'success', null, '人工显式确认后进入验证'))
  }
  next.status = 'failed'
  return passRule(next, audit(next, 'denied', null, resolution === 'abort' ? '中止恢复，目标原状' : '保留既有目标，不覆盖'))
}

/** 旧未跟踪文件保护清单（恢复时不得静默覆盖/删除）。 */
export function protectedUntracked(existing: string[], planned: string[]): string[] {
  return untrackedDiff(existing, planned).protectedFiles
}
