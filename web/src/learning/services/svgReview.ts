/**
 * 机器硬审查纯函数（§13.2.A）：结构 / 尺寸 / viewBox / 安全底线检查；不碰 DOM。
 * 离屏布局探测（字号 / 叠字 / 越界 / 引用完整性）走注入的 `SvgLayoutProbePort`，
 * 编排组合器在 service 层（svgJobStore 流水线）调用。
 */

import { SVG_DRAFT_MAX_CHARS, SVG_MAX_CHARS, parseSvgIllustration } from '../../services/chat/svgPrompt.js'
import { securitySvgGuard } from './svgSanitize.js'

export interface SvgMarkupVerdict {
  pass: boolean
  issues: string[]
  fixHints: string
}

/** 手机探测等效字号常数（10px 阈值与 330px 宽口径不变）。 */
export const MOBILE_PROBE_WIDTH = 330
export const MIN_MOBILE_FONT_SIZE = 10
export const FALLBACK_FONT_SIZE = 16

/** 是否为合法的非负 font-size 属性值（如 "24"、"24px"）。 */
export function isValidFontSizeAttr(attr: string | null): boolean {
  if (attr === null || attr.trim() === '') {
    return false
  }
  const value = Number.parseFloat(attr)
  return Number.isFinite(value) && value >= 0
}

/** 解析 `<text>` 的 font-size 属性：缺失或非法时确定性按 16 计（不继承 body 字号）。 */
export function resolveSvgFontSize(attr: string | null): number {
  return isValidFontSizeAttr(attr) ? Number.parseFloat(attr as string) : FALLBACK_FONT_SIZE
}

/** 手机等效字号纯计算：minFont × (330 / viewBoxWidth)。 */
export function computeMobileFontSize(
  attrs: Array<string | null>,
  viewBoxWidth: number
): { minFont: number; mobileFont: number; pass: boolean } {
  const fontSizes = attrs.map((attr) => resolveSvgFontSize(attr))
  const minFont = fontSizes.length ? Math.min(...fontSizes) : FALLBACK_FONT_SIZE
  const mobileFont = viewBoxWidth > 0 ? (minFont * MOBILE_PROBE_WIDTH) / viewBoxWidth : 0
  return { minFont, mobileFont, pass: mobileFont >= MIN_MOBILE_FONT_SIZE }
}

/** 找出缺少显式 `font-size` 属性的 `<text>` 文本摘要。 */
export function findTextsMissingFontSize(svg: string): string[] {
  const missing: string[] = []
  const re = /<text\b([^>]*?)(?:\/>|>([\s\S]*?)<\/text\s*>)/gi
  for (const match of svg.matchAll(re)) {
    const attrs = match[1] ?? ''
    if (/(?:^|\s)font-size\s*=/.test(attrs)) {
      continue
    }
    const text = (match[2] ?? '').replace(/<[^>]+>/g, '').trim()
    missing.push(text ? text.slice(0, 40) : '（空文本 <text>）')
  }
  return missing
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
      '补充 viewBox="0 0 宽 高"，宽推荐取 720（允许 600–760）。'
    )
  }
  const ratio = viewBox.w / viewBox.h
  if (ratio < MIN_RATIO || ratio > MAX_RATIO) {
    return reject(
      [`viewBox 宽高比 ${ratio.toFixed(2)} 超出 ${MIN_RATIO}–${MAX_RATIO} 区间，画面会极端细长或扁平。`],
      `调整 viewBox 宽高比到 ${MIN_RATIO}–${MAX_RATIO} 之间。`
    )
  }
  if (svg.length > SVG_DRAFT_MAX_CHARS) {
    return reject(
      [
        `SVG 源码共 ${svg.length} 字，超过 20000 字上限（送审草稿上限 ${SVG_DRAFT_MAX_CHARS} 字），过长会被截断成半张图。`,
      ],
      `精简图形元素、合并重复文本或将 SVG 压缩到 ${SVG_DRAFT_MAX_CHARS} 字以内，同时保持完整闭合。`
    )
  }
  const missingFontTexts = findTextsMissingFontSize(svg)
  if (missingFontTexts.length > 0) {
    return reject(
      [
        `存在未显式标注 font-size 的 <text>（共 ${missingFontTexts.length} 个）：${missingFontTexts
          .map((text) => `「${text}」`)
          .join('、')}。`,
      ],
      '为每一个 <text> 显式添加 font-size="24"（或更大）属性，不要依赖默认继承字号。'
    )
  }
  return { pass: true, issues: [], fixHints: '' }
}

function extractViewBoxSafe(svg: string): string | null {
  const match = /viewBox\s*=\s*["']([^"']+)["']/i.exec(svg)
  return match ? match[1] : null
}
