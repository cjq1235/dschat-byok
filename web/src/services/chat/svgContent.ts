/**
 * 消息级 SVG 图解 → 成卡 / 上屏内容映射（F4）。
 * 仅 `status:'done'` 的放行版本透传 svg；在途、草稿、失败一律不进卡片正文，
 * 避免把未通过审查的草稿写进记忆卡。
 */

import type { SvgIllustration } from './types.js'

/** 非 done 状态（含 undefined）返回 undefined；done 但缺 svg 同样返回 undefined。 */
export function svgIllustrationContent(illustration: SvgIllustration | undefined): string | undefined {
  if (illustration?.status !== 'done') {
    return undefined
  }
  return illustration.svg
}

/**
 * 仅安全过滤（未启用审查循环）判定：以持久化 `illustration.reviewMeta.attempts` 为准，
 * 在途 job 快照的 `reviewMeta.attempts` 仅作覆盖；无信息时按 1（常规过审）兜底。
 * 刷新 / 重进会话后无内存 job，仍能从持久化记录恢复该徽标。
 */
export function svgFilterOnlyAttempts(
  illustration: SvgIllustration | undefined,
  liveAttempts?: number
): number {
  return liveAttempts ?? illustration?.reviewMeta?.attempts ?? 1
}

export function isSvgFilterOnly(
  illustration: SvgIllustration | undefined,
  liveJob?: { reviewMeta?: { attempts: number } }
): boolean {
  if (illustration?.status !== 'done') {
    return false
  }
  return svgFilterOnlyAttempts(illustration, liveJob?.reviewMeta?.attempts) === 0
}
