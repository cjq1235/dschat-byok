/**
 * 合并决策纯函数（§5.11.3、FT-F01/F03/F04/F05）：
 * 调度进度本机优先只补空；incoming 严格支配自动应用；current 支配跳过；等值去重；分叉转冲突。纯函数。
 */
import { compareVectors, strictlyDominates, type Vector } from './vector.js'

/** 调度进度合并：本机非空值保留，incoming 只补本机缺失/空值，不覆盖。 */
export function mergeScheduleProgress(local: Record<string, number>, incoming: Record<string, number>): Record<string, number> {
  const merged: Record<string, number> = { ...local }
  for (const [key, value] of Object.entries(incoming)) {
    const existing = local[key]
    if (existing === undefined || existing === 0 || existing === null) {
      merged[key] = value
    }
  }
  return merged
}

export type MergeDecision = 'apply' | 'skip' | 'dedup' | 'conflict'

/** 版本向量合并动作裁决。 */
export function decideMerge(current: Vector, incoming: Vector): MergeDecision {
  const comparison = compareVectors(current, incoming)
  if (comparison === 'incoming_dominates') {return 'apply'}
  if (comparison === 'current_dominates') {return 'skip'}
  if (comparison === 'equal') {return 'dedup'}
  return 'conflict'
}

/** 显式：incoming 严格支配 current 才允许自动应用。 */
export function autoApplyAllowed(current: Vector, incoming: Vector): boolean {
  return strictlyDominates(incoming, current)
}
