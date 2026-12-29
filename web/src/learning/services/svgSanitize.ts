/**
 * 裸 SVG 安全前置守卫（纯函数，可在 Node 单测运行）；双层防线选型见 docs/decisions.md ADR-009 决策3。
 */

const FORBID_PATTERNS: RegExp[] = [
  /<script\b/i,
  /\son\w+\s*=\s*["']/i,
  /javascript\s*:/i,
  /data\s*:\s*text\/html/i,
  /<foreignObject\b/i,
  /<iframe\b/i,
  /<embed\b/i,
  /<object\b/i,
  /href\s*=\s*["']\s*#/i,
]

export type SvgGuardResult = { ok: true } | { ok: false; reason: string }

/** 结构性检查：空 SVG 或命中任一禁用模式即拒绝。 */
export function structuralSvgGuard(svg: string | null | undefined): SvgGuardResult {
  if (!svg || !svg.trim()) {
    return { ok: false, reason: 'empty' }
  }
  for (const pattern of FORBID_PATTERNS) {
    if (pattern.test(svg)) {
      return { ok: false, reason: 'unsafe_pattern' }
    }
  }
  return { ok: true }
}

/** 提取 svg 根标签上的 viewBox，用于等比缩放；缺失返回 null。 */
export function extractViewBox(svg: string): string | null {
  const match = /viewBox\s*=\s*["']([^"']+)["']/i.exec(svg)
  return match ? match[1] : null
}
