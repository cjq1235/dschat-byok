import clsx from 'clsx'
import type { Source } from '../../services/chat/view.js'
import { formatDate } from '../../utils/format.js'
import { SiteLogo } from './SiteLogo.js'
import { FallbackImage } from './FallbackImage.js'
import styles from './SourceCard.module.css'

/** 显示为 YYYY/MM/DD；无法解析的日期原样显示 */
const formatPublishedAt = (value: string | null) => (value ? (formatDate(value, '/') ?? value) : '')

/**
 * 搜索结果卡片：站点图标与名称、日期、标题、摘要；图搜结果在右侧展示原站缩略图。
 * 隐私取舍：缩略图懒加载、不带 Referer，不内嵌任何追踪像素；点击缩略图打开原站图片链接，
 * 卡片其余区域打开来源页面。元数据缺失时省略摘要，图标使用链接图标兜底。
 */
export const SourceCard = ({ source, className }: { source: Source; className?: string }) => {
  const date = formatPublishedAt(source.publishedAt)
  return (
    <div className={clsx(styles.row, className)}>
      <a className={styles.anchor} href={source.url} target="_blank" rel="noreferrer">
        <div className={styles.card}>
          <div className={styles.meta}>
            <SiteLogo url={source.siteIcon} className={styles.siteIcon} />
            {source.siteName ? <span className={styles.siteName}>{source.siteName}</span> : null}
            {source.siteName && date ? <span className={styles.divider} /> : null}
            {date ? <span className={styles.date}>{date}</span> : null}
          </div>
          <div className={styles.title}>{source.title}</div>
          {source.snippet ? <div className={styles.snippet}>{source.snippet}</div> : null}
        </div>
      </a>
      {source.imageUrl ? (
        <a
          className={styles.thumbAnchor}
          href={source.imageUrl}
          target="_blank"
          rel="noreferrer"
          aria-label={source.title}
        >
          <FallbackImage
            src={source.imageUrl}
            fallback={<div />}
            className={styles.thumb}
            imgClassName={styles.thumbImg}
            skeletonClassName={styles.thumbSkeleton}
            fallbackClassName={styles.thumbFallback}
            loading="lazy"
            referrerPolicy="no-referrer"
          />
        </a>
      ) : null}
    </div>
  )
}
