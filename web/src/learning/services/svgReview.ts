/**
 * 机器硬审查纯函数（§13.2.A）：结构 / 尺寸 / viewBox / 安全底线检查；不碰 DOM。
 * 离屏布局探测（字号 / 叠字 / 越界 / 引用完整性）走注入的 `SvgLayoutProbePort`，
 * 编排组合器在 service 层（svgJobStore 流水线）调用。
 */

import { SVG_MAX_CHARS, parseSvgIllustration } from '../../services/chat/svgPrompt.js'
import { securitySvgGuard } from './svgSanitize.js'

export interface SvgMarkupVerdict {
  pass: boolean
  issues: string[]
  fixHints: string
}

/** viewBox 宽高比允许区间（§13.2.A）。 */
const MIN_RATIO = 0.5
const MAX_RATIO = 2.4

/** 解析 viewBox 四个数值；非法返回 null。 */
export function parseViewBox(viewBox: string | null): { x: number; y: number; w: number; h: number } | null {
  if (!viewBox) {
    return null
  }
  const parts = viewBox.trim().split(/[\s,]+/).filter(Boolean)
  if (parts.length !== 4) {
    return null
  }
  const nums = parts.map((part) => Number(part))
  if (nums.some((n) => !Number.isFinite(n))) {
    return null
  }
  const [x, y, w, h] = nums
  if (w <= 0 || h <= 0) {
    return null
  }
  return { x, y, w, h }
}

const reject = (issues: string[], fixHints: string): SvgMarkupVerdict => ({
  pass: false,
  issues,
  fixHints,
})

/**
 * 安全底线审查（关审查循环路径专用，§13.7.6）：闭合 / 尺寸 / 安全守卫；
 * 跳过 viewBox 存在性与宽高比等审美项，也不做引用 / 布局探测。
 */
export function reviewSvgSafetyMarkup(text: string | null | undefined): SvgMarkupVerdict {
  const svg = parseSvgIllustration(text)
  if (!svg) {
    return reject(
      ['非完整闭合 SVG 或超过 256KB：须以 `<svg` 开头、`</svg>` 结尾且字符数 ≤256KB。'],
      '输出一个完整闭合、未超长的 SVG 源码。'
    )
  }
  if (svg.length > SVG_MAX_CHARS) {
    return reject(['SVG 源码超过 256KB。'], '精简图形元素后重新输出。')
  }
  const guard = securitySvgGuard(svg)
  if (!guard.ok) {
    return reject(
      ['命中安全禁用模式：脚本、动画、样式、事件属性、伪协议或外部图片资源。'],
      '移除脚本 / 动画 / 样式 / 外部资源，只用纯色填充与描边。'
    )
  }
  return { pass: true, issues: [], fixHints: '' }
}

/**
 * 机器硬审查（开审查循环路径）：闭合 / 尺寸 / 安全守卫 / viewBox 存在性与宽高比。
 * 安全底线（脚本、SMIL、外链图片、伪协议等）在关审查循环路径同样拦截。
 */
export function reviewSvgMarkup(text: string | null | undefined): SvgMarkupVerdict {
  const svg = parseSvgIllustration(text)
  if (!svg) {
    return reject(
      ['非完整闭合 SVG 或超过 256KB：须以 `<svg` 开头、`</svg>` 结尾且字符数 ≤256KB。'],
      '输出一个完整闭合、未超长的 SVG 源码。'
    )
  }
  if (svg.length > SVG_MAX_CHARS) {
    return reject(['SVG 源码超过 256KB。'], '精简图形元素后重新输出。')
  }

  const guard = securitySvgGuard(svg)
  if (!guard.ok) {
    return reject(
      ['命中安全禁用模式：脚本、动画、样式、事件属性、伪协议或外部图片资源。'],
      '移除脚本 / 动画 / 样式 / 外部资源，只用纯色填充与描边。'
    )
  }

  const viewBox = parseViewBox(extractViewBoxSafe(svg))
  if (!viewBox) {
    return reject(
      ['缺少合法 viewBox：须提供四个数值且宽高均 >0。'],
      '补充 viewBox="0 0 宽 高"，宽取 600–760。'
    )
  }
  const ratio = viewBox.w / viewBox.h
  if (ratio < MIN_RATIO || ratio > MAX_RATIO) {
    return reject(
      [`viewBox 宽高比 ${ratio.toFixed(2)} 超出 ${MIN_RATIO}–${MAX_RATIO} 区间，画面会极端细长或扁平。`],
      `调整 viewBox 宽高比到 ${MIN_RATIO}–${MAX_RATIO} 之间。`
    )
  }
  return { pass: true, issues: [], fixHints: '' }
}

function extractViewBoxSafe(svg: string): string | null {
  const match = /viewBox\s*=\s*["']([^"']+)["']/i.exec(svg)
  return match ? match[1] : null
}
