/**
 * apkg 媒体映射纯函数（R5 / spec §3.1 media 通道 / 执行计划 §8 #2）。
 *
 * 纯函数：只把卡片快照中的图片引用与 SVG 视图块整理为媒体请求，并在 Blob 已解析后
 * 把 `<img src="media_<n>.<ext>">` 或降级占位文本拼进笔记字段。Blob 读取属异步端口，
 * 收口在 store / 组装层，本模块不做读取、不碰 IndexedDB。
 *
 * 脱敏约束：
 * - 字段 / 标签 / 媒体文件名只出现 `media_<n>.<安全扩展名>`，不带原始文件名 / 路径 / 内部 ID；
 * - SVG 必须先过 `structuralSvgGuard`；未通过守卫或非法 SVG 不写入包，降级为纯文本占位；
 * - 同一 `fileId` / 同一 SVG 内容在单包内去重复用同一媒体编号。
 */

import { structuralSvgGuard } from '../../services/svgSanitize.js'
import { sha1Hex } from './apkgHash.js'
import type { FlashCard } from '../../ports/cardPort.js'

/** 图片媒体请求：fileId 指向 IndexedDB 附件原件，导出时读取 Blob。原始文件名不入映射输出（脱敏）。 */
export interface ImageMediaRequest {
  kind: 'image'
  fileId: string
  mime: string
}

/** SVG 媒体请求：accepted=false 表示未通过安全守卫，不入包、走降级占位。 */
export interface SvgMediaRequest {
  kind: 'svg'
  svg: string
  accepted: boolean
  reason?: string
}

export type ApkgMediaRequest = ImageMediaRequest | SvgMediaRequest

/** 已解析的媒体资产（key 用于去重，fileName 写入 zip 条目与字段）。 */
export interface ApkgAsset {
  key: string
  fileName: string
  /** 原始 Blob（image）；SVG 资产为文本 Blob，由组装层统一打包。 */
  blob: Blob
}

/** MIME → 安全扩展名白名单；非图片 MIME 返回 null（拒绝入包降级）。 */
const MIME_EXT: Readonly<Record<string, string>> = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/jpg': 'jpg',
  'image/webp': 'webp',
  'image/gif': 'gif',
}

/** 按 MIME 推导安全扩展名；不在白名单返回 null。 */
export function mimeToExt(mime: string | undefined): string | null {
  const normalized = (mime ?? '').toLowerCase().split(';')[0].trim()
  return MIME_EXT[normalized] ?? null
}

/** 图片媒体去重 key（同一 fileId 单包复用）。 */
export function imageMediaKey(fileId: string): string {
  return `img:${fileId}`
}

/** SVG 媒体去重 key（同内容复用，不泄露原始文本）。 */
export function svgMediaKey(svg: string): string {
  return `svg:${sha1Hex(svg)}`
}

/**
 * 整理一张卡携带的媒体请求：R1 `images` 引用 + backBlocks 中合法 SVG 视图块。
 * 坏 SVG / 未过守卫 SVG 标记为 accepted=false，交由字段拼接走降级占位。
 */
export function planCardMedia(card: FlashCard): ApkgMediaRequest[] {
  const requests: ApkgMediaRequest[] = []

  for (const image of card.images ?? []) {
    requests.push({ kind: 'image', fileId: image.fileId, mime: image.mime })
  }

  for (const block of card.backBlocks) {
    if (block.type !== 'view' || !block.svg || !block.svg.trim()) {
      continue
    }
    const guard = structuralSvgGuard(block.svg)
    if (guard.ok) {
      requests.push({ kind: 'svg', svg: block.svg, accepted: true })
    } else {
      requests.push({ kind: 'svg', svg: block.svg, accepted: false, reason: guard.reason })
    }
  }

  return requests
}

/** 单条媒体在字段中的最终挂载结果。 */
export interface AttachedAttachment {
  /** 已解析资产名（`media_<n>.<ext>`）；降级时为 undefined。 */
  fileName?: string
  degraded: boolean
  kind: 'image' | 'svg'
}

/** 降级占位文本（纯文本，不带媒体名 / 内部 ID）。 */
export const SVG_DEGRADED_PLACEHOLDER = '[SVG 图解未通过安全过滤，未随包导出]'
export const IMAGE_DEGRADED_PLACEHOLDER = '[图片附件无法读取，未随包导出]'

/**
 * 把一条媒体挂载结果转换为追加到背面的 HTML / 占位文本。
 * 已解析图片 / SVG 输出 `<img src="...">`；降级项输出纯文本占位。
 */
export function attachmentMarkup(att: AttachedAttachment): string {
  if (att.degraded || !att.fileName) {
    return att.kind === 'svg' ? SVG_DEGRADED_PLACEHOLDER : IMAGE_DEGRADED_PLACEHOLDER
  }
  return `<img src="${att.fileName}">`
}

/**
 * 把挂载结果拼进笔记字段（Basic 为 [Front, Back]，Cloze 为 [Text, Back Extra]）。
 * 媒体统一追加到第二个字段（背面 / 补充说明）；返回新字段数组与降级条数。
 */
export function composeFieldsWithAttachments(
  fields: readonly string[],
  attachments: readonly AttachedAttachment[]
): { fields: string[]; degradedCount: number } {
  const next = [...fields]
  const backIndex = Math.min(1, Math.max(0, next.length - 1))
  const marks: string[] = []
  let degradedCount = 0
  for (const att of attachments) {
    marks.push(attachmentMarkup(att))
    if (att.degraded) {
      degradedCount += 1
    }
  }
  if (marks.length > 0) {
    const existing = (next[backIndex] ?? '').trim()
    next[backIndex] = existing ? `${existing}\n${marks.join('\n')}` : marks.join('\n')
  }
  return { fields: next, degradedCount }
}
