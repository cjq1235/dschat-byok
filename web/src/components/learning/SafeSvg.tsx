import { useMemo } from 'react'
import DOMPurify, { type Config } from 'dompurify'
import { structuralSvgGuard, extractViewBox } from '../../learning/services/svgSanitize.js'
import { useTranslate } from '../../i18n/index.js'
import styles from './SafeSvg.module.css'

/**
 * 受控裸 SVG 渲染：先过结构性守卫，再由 DOMPurify 按 SVG 白名单净化。
 * 守卫拒绝 / 净化失败统一降级为静态占位；不把未净化字符串交给 innerHTML。
 * 不做 SVG → Mermaid 转换；未知视图类型走注册器拒绝路径。
 */

const PURIFY_CONFIG: Config = {
  USE_PROFILES: { svg: true },
  // SMIL 全族 + style 元素一刀切（§3.4）；script / foreignObject / iframe 等保留既有禁令。
  FORBID_TAGS: [
    'script',
    'foreignObject',
    'iframe',
    'object',
    'embed',
    'link',
    'meta',
    'animate',
    'set',
    'animateMotion',
    'animateTransform',
    'style',
  ],
  // 不枚举 on*：DOMPurify 默认移除全部 on* 事件属性与 javascript: URI。
  // 保留内部 `<use href="#id">` / `xlink:href="#id">` 可用；外链 / 伪协议由第一道安全守卫拦截。
  FORBID_ATTR: ['style'],
  KEEP_CONTENT: true,
}

export const SafeSvg = ({ svg, alt }: { svg: string; alt?: string }) => {
  const t = useTranslate()
  const guard = structuralSvgGuard(svg)
  const clean = useMemo(() => {
    if (!guard.ok) {
      return null
    }
    const purified = DOMPurify.sanitize(svg, PURIFY_CONFIG)
    return typeof purified === 'string' && purified.trim() ? purified : null
  }, [svg, guard.ok])

  if (!guard.ok || clean == null) {
    return (
      <div className={styles.fallback} role="img" aria-label={alt ?? t('cardsSvgAlt')}>
        {t('cardsSvgFallback')}
      </div>
    )
  }

  const viewBox = extractViewBox(svg)
  return (
    <div
      className={styles.canvas}
      role="img"
      aria-label={alt ?? t('cardsSvgAlt')}
      data-view-box={viewBox ?? undefined}
      dangerouslySetInnerHTML={{ __html: clean }}
    />
  )
}
