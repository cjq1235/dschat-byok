import DOMPurify, { type Config } from 'dompurify'

const RASTER_DATA_IMAGE = /^data:image\/(?:png|jpeg|gif|webp);/i

// 不覆写 ALLOWED_URI_REGEXP：DOMPurify 会把它套到所有非 URI 属性上，误杀 viewBox/width/font-size。
// 只在 href / xlink:href 上收紧协议白名单，几何与样式表现属性沿用 DOMPurify 默认校验。
if (typeof DOMPurify.addHook === 'function') {
  DOMPurify.addHook('uponSanitizeAttribute', (node, data) => {
    if (data.attrName !== 'href' && data.attrName !== 'xlink:href') {
      return
    }
    const value = data.attrValue.trim()
    const allowed =
      (value.startsWith('#') && value.length > 1) ||
      (node.nodeName.toLowerCase() === 'image' && RASTER_DATA_IMAGE.test(value))
    if (!allowed) {
      data.keepAttr = false
    }
  })
}

/**
 * 共享 DOMPurify SVG 白名单配置：上屏渲染与离屏布局探测必须使用同一份净化口径，
 * 避免探测阶段把未净化模型 SVG 塞进 innerHTML。
 */
export const SVG_PURIFY_CONFIG: Config = {
  USE_PROFILES: { svg: true },
  FORBID_TAGS: [
    'script',
    'foreignObject',
    'iframe',
    'object',
    'embed',
    'link',
    'meta',
    'a',
    'animate',
    'set',
    'animateMotion',
    'animateTransform',
    'style',
  ],
  FORBID_ATTR: ['style'],
  KEEP_CONTENT: true,
}

export function sanitizeSvgMarkup(svg: string): string | null {
  const purified = DOMPurify.sanitize(svg, SVG_PURIFY_CONFIG)
  return typeof purified === 'string' && purified.trim() ? purified : null
}
