/**
 * 浏览器离屏布局探测实现（§13.2.A）：隐藏离屏容器渲染 SVG，用元素 `getBBox()`
 * 做非空 / 等效字号 / 越界 / 叠字 / 内部引用完整性检测；渲染完清理 DOM，不影响页面布局。
 * 本模块依赖 DOM，Node 单测注入假端口，不被纯函数层 import（ADR-004 / TD-011）。
 */

import type { SvgLayoutProbePort, SvgLayoutProbeResult } from '../../learning/ports/svgLayoutProbe.js'
import { computeMobileFontSize, isValidFontSizeAttr, parseViewBox } from '../../learning/services/svgReview.js'
import { securitySvgGuard } from '../../learning/services/svgSanitize.js'
import { sanitizeSvgMarkup } from '../../learning/services/svgPurifyConfig.js'

const SHAPE_SELECTOR = 'circle,rect,line,path,polygon,polyline,ellipse,image,use'

interface Box {
  x: number
  y: number
  w: number
  h: number
}

const overlapRatio = (a: Box, b: Box): number => {
  const x1 = Math.max(a.x, b.x)
  const y1 = Math.max(a.y, b.y)
  const x2 = Math.min(a.x + a.w, b.x + b.w)
  const y2 = Math.min(a.y + a.h, b.y + b.h)
  if (x2 <= x1 || y2 <= y1) {
    return 0
  }
  const inter = (x2 - x1) * (y2 - y1)
  const smaller = Math.min(a.w * a.h, b.w * b.h)
  return smaller > 0 ? inter / smaller : 0
}

/** 收集文档内被引用的内部 id（`use href="#id"` / `xlink:href="#id"` / `url(#id)`）。 */
const collectBrokenRefs = (root: SVGSVGElement, svg: string): string[] => {
  const ids = new Set(Array.from(root.querySelectorAll('[id]')).map((el) => el.getAttribute('id') ?? ''))
  const refs: string[] = []
  root.querySelectorAll('use').forEach((use) => {
    const href = use.getAttribute('href') ?? use.getAttribute('xlink:href') ?? ''
    if (href.startsWith('#') && href.length > 1 && !ids.has(href.slice(1))) {
      refs.push(href)
    }
  })
  const urlRefs = svg.matchAll(/url\(\s*#([^)\s]+)\s*\)/g)
  for (const match of urlRefs) {
    if (!ids.has(match[1])) {
      refs.push(`#${match[1]}`)
    }
  }
  return refs
}

export const browserSvgLayoutProbe: SvgLayoutProbePort = {
  async probe(svg: string): Promise<SvgLayoutProbeResult> {
    const guard = securitySvgGuard(svg)
    if (!guard.ok) {
      return { pass: false, issues: [`SVG 安全底线守卫未通过（${guard.reason}），已拒绝离屏渲染。`] }
    }
    const clean = sanitizeSvgMarkup(svg)
    if (clean == null) {
      return { pass: false, issues: ['SVG 白名单净化后为空，已拒绝离屏渲染。'] }
    }
    const issues: string[] = []
    const container = document.createElement('div')
    container.style.position = 'absolute'
    container.style.left = '-9999px'
    container.style.top = '-9999px'
    container.style.width = '760px'
    container.style.height = '600px'
    document.body.appendChild(container)
    try {
      container.innerHTML = clean
      const root = container.querySelector('svg')
      if (!root) {
        return { pass: false, issues: ['未找到 SVG 根元素。'] }
      }
      const viewBox = parseViewBox(
        (root.getAttribute('viewBox') ?? '').trim() || null
      )
      const texts = Array.from(root.querySelectorAll('text'))
      const shapes = Array.from(root.querySelectorAll(SHAPE_SELECTOR))
      const visible = [...texts, ...shapes]

      if (visible.length < 2) {
        issues.push('可见图形 / 文本元素少于 2 个，画面可能为空或只剩单点。')
      }

      const boxes: Box[] = visible.map((el) => {
        try {
          const b = (el as SVGGraphicsElement).getBBox()
          return { x: b.x, y: b.y, w: b.width, h: b.height }
        } catch {
          return { x: 0, y: 0, w: 0, h: 0 }
        }
      })
      const union = boxes.reduce(
        (acc, box) => ({
          x: Math.min(acc.x, box.x),
          y: Math.min(acc.y, box.y),
          w: Math.max(acc.w, box.x + box.w),
          h: Math.max(acc.h, box.y + box.h),
        }),
        { x: Infinity, y: Infinity, w: -Infinity, h: -Infinity }
      )
      const unionArea = Math.max(0, union.w - union.x) * Math.max(0, union.h - union.y)
      if (viewBox) {
        const viewBoxArea = viewBox.w * viewBox.h
        if (viewBoxArea > 0 && unionArea / viewBoxArea < 0.15) {
          issues.push('图形包围盒面积不足 viewBox 的 15%，画面留白过多。')
        }
        // 越界检测（容差 2px）。
        const tolerance = 2
        const outOfBounds = boxes.some(
          (box) =>
            box.x < viewBox.x - tolerance ||
            box.y < viewBox.y - tolerance ||
            box.x + box.w > viewBox.x + viewBox.w + tolerance ||
            box.y + box.h > viewBox.y + viewBox.h + tolerance
        )
        if (outOfBounds) {
          issues.push('存在文本 / 图形超出 viewBox 边界（容差 2px）。')
        }
        // 手机等效字号：显式 font-size 属性优先，缺失 / 非法确定性按 16 计（不继承 body 14px）。
        const fontAttrs = texts.map((text) => text.getAttribute('font-size'))
        const fontCheck = computeMobileFontSize(fontAttrs, viewBox.w)
        if (!fontCheck.pass) {
          const missingTexts = texts
            .map((text, index) => ({ text, index }))
            .filter(({ text }) => !isValidFontSizeAttr(text.getAttribute('font-size')))
            .map(({ text, index }) => `第 ${index + 1} 个 <text>（「${(text.textContent ?? '').trim().slice(0, 20)}」）未写有效 font-size`)
          issues.push(
            `最小字号在 330px 手机宽度下约 ${fontCheck.mobileFont.toFixed(1)}px，小于 10px。` +
              (missingTexts.length ? `${missingTexts.join('；')}；` : '') +
              '请为所有 <text> 显式设置 font-size≥24，并将 viewBox 宽控制在 720 左右（≤760）。'
          )
        }
      }

      // 文本两两叠字：相交面积 > 较小框 10% 判不过。
      for (let i = 0; i < texts.length; i += 1) {
        for (let j = i + 1; j < texts.length; j += 1) {
          if (overlapRatio(boxes[i], boxes[j]) > 0.1) {
            issues.push(`文本叠字：“${texts[i].textContent ?? ''}”与“${texts[j].textContent ?? ''}”相交过多。`)
          }
        }
      }

      const broken = collectBrokenRefs(root, clean)
      if (broken.length) {
        issues.push(`存在悬空内部引用：${broken.join('、')}。`)
      }

      return { pass: issues.length === 0, issues }
    } finally {
      container.remove()
    }
  },
}
