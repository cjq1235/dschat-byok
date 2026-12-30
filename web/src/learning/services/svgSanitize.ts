/**
 * 裸 SVG 安全前置守卫（纯函数，可在 Node 单测运行）；双层防线选型见 docs/decisions.md ADR-009 决策3。
 *
 * 加固口径（§3.4 / §13.7.6）：实体解码后再匹配全部禁用模式；外部资源 / 外链图片 /
 * `javascript:` URI 属安全底线，开关关闭审查循环时同样强制拦截。
 */

/** 常见 XML / HTML 命名字符实体（数字实体单独解码）。 */
const NAMED_ENTITIES: Record<string, string> = {
  '&lt;': '<',
  '&gt;': '>',
  '&amp;': '&',
  '&quot;': '"',
  '&apos;': "'",
  '&nbsp;': ' ',
}

/** 一轮实体解码：命名字符实体 + 数字（十进制 / 十六进制）实体。 */
export function decodeXmlEntities(input: string): string {
  return input.replace(/&#(\d+);/g, (_, code: string) =>
    String.fromCodePoint(Number(code))
  ).replace(/&#x([0-9a-fA-F]+);/g, (_, code: string) =>
    String.fromCodePoint(parseInt(code, 16))
  ).replace(/&[a-zA-Z]+;/g, (entity) => NAMED_ENTITIES[entity] ?? entity)
}

const FORBID_PATTERNS: RegExp[] = [
  /<script\b/i,
  /<animate\b/i,
  /<set\b/i,
  /<animateMotion\b/i,
  /<animateTransform\b/i,
  /<style\b/i,
  /<foreignObject\b/i,
  /<iframe\b/i,
  /<embed\b/i,
  /<object\b/i,
  // 贴引号绕过：去掉前置空白要求，`"><img onload=` 同样命中。
  /\son\w+\s*=\s*["']/i,
  /javascript\s*:/i,
  /data\s*:\s*text\/html/i,
  /data\s*:\s*image\/svg\+xml/i,
  // §3.4 字面口径：所有 `url(...)` 一律拦截（含 `url(#id)` / `url (` 空格变体），
  // 模型产物本就禁止渐变、滤镜与标记引用；href 的 `<use href="#id">` 豁免另见下一条。
  /url\s*\(/i,
  // 仅拒绝裸 `href="#"`；内部 `<use href="#id">` / `xlink:href="#id">` 保留可用。
  /href\s*=\s*["']#\s*["']/i,
]

/** 外部 `<image href="http…">` / `xlink:href="http…">` 外链位图拦截。 */
const EXTERNAL_IMAGE_PATTERN = /<image\b[^>]*(?:xlink:)?href\s*=\s*["']https?:/i

export type SvgGuardResult = { ok: true } | { ok: false; reason: string }

/**
 * 安全底线守卫（开 / 关审查循环路径都跑）：空值、实体编码载荷、脚本 / SMIL / style /
 * `url(` / 事件属性 / 伪协议 / 外部图片资源一律拒绝。
 */
export function securitySvgGuard(svg: string | null | undefined): SvgGuardResult {
  if (!svg || !svg.trim()) {
    return { ok: false, reason: 'empty' }
  }
  const decoded = decodeXmlEntities(svg)
  for (const pattern of FORBID_PATTERNS) {
    if (pattern.test(decoded)) {
      return { ok: false, reason: 'unsafe_pattern' }
    }
  }
  if (EXTERNAL_IMAGE_PATTERN.test(decoded)) {
    return { ok: false, reason: 'external_image' }
  }
  return { ok: true }
}

/** 向后兼容别名：结构守卫即安全底线守卫。 */
export function structuralSvgGuard(svg: string | null | undefined): SvgGuardResult {
  return securitySvgGuard(svg)
}

/** 提取 svg 根标签上的 viewBox，用于等比缩放；缺失返回 null。 */
export function extractViewBox(svg: string): string | null {
  const match = /viewBox\s*=\s*["']([^"']+)["']/i.exec(svg)
  return match ? match[1] : null
}
