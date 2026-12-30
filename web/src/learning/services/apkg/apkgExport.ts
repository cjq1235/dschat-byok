/**
 * apkg 导出收口服务（R5 / spec §3.1 media 通道）。
 *
 * 组合纯映射层与异步媒体解析：先 `mapCardsToApkg` 得到笔记与媒体规划，再经注入的
 * `loadImageBlob` 读取 IndexedDB 附件 Blob；SVG 文本直接转 Blob。同一 fileId / 同一 SVG
 * 内容去重复用媒体编号；失效图片 / 未过守卫 SVG 降级为占位文本，不中断整包导出。
 *
 * 端口纪律（ADR-004）：Blob 读取经可注入端口传入，本模块不直接依赖存储 / DOM。
 */

import { mapCardsToApkg } from './apkgMapping.js'
import {
  composeFieldsWithAttachments,
  imageMediaKey,
  mimeToExt,
  svgMediaKey,
  type ApkgAsset,
  type AttachedAttachment,
} from './apkgMedia.js'
import type { ApkgBuildInput } from './apkgAssembler.js'
import type { FlashCard } from '../../ports/cardPort.js'

/** 媒体解析依赖：读取附件原件 Blob；缺省（单测 / 兼容）视为无 Blob，全部降级。 */
export interface ApkgExportDeps {
  loadImageBlob?: (fileId: string) => Promise<Blob | undefined>
}

export interface PreparedApkg {
  input: ApkgBuildInput
}

/**
 * 把全量卡片整理为组装层输入：调度 / 字段 / 标签已映射，媒体已解析或降级。
 *
 * @param cards 全量卡片（过滤在映射层完成）
 * @param crtMs 与组装层 `col.crt` 相同的毫秒基准（review 相对偏移用）
 */
export async function prepareApkg(
  cards: readonly FlashCard[],
  deps: ApkgExportDeps = {},
  crtMs: number = Date.now()
): Promise<PreparedApkg> {
  const { notes, mediaRequestsCount } = mapCardsToApkg(cards, crtMs)

  const assets: ApkgAsset[] = []
  const assetByKey = new Map<string, ApkgAsset>()
  let degradedCount = 0

  for (const note of notes) {
    const attachments: AttachedAttachment[] = []
    for (const req of note.media) {
      if (req.kind === 'image') {
        const blob = deps.loadImageBlob
          ? await deps.loadImageBlob(req.fileId).catch(() => undefined)
          : undefined
        const ext = mimeToExt(blob?.type) ?? mimeToExt(req.mime)
        if (blob && ext) {
          const key = imageMediaKey(req.fileId)
          let asset = assetByKey.get(key)
          if (!asset) {
            asset = { key, fileName: `media_${assets.length}.${ext}`, blob }
            assetByKey.set(key, asset)
            assets.push(asset)
          }
          attachments.push({ fileName: asset.fileName, degraded: false, kind: 'image' })
        } else {
          attachments.push({ degraded: true, kind: 'image' })
        }
        continue
      }

      // SVG 媒体
      if (!req.accepted) {
        attachments.push({ degraded: true, kind: 'svg' })
        continue
      }
      const key = svgMediaKey(req.svg)
      let asset = assetByKey.get(key)
      if (!asset) {
        const blob = new Blob([req.svg], { type: 'image/svg+xml' })
        asset = { key, fileName: `media_${assets.length}.svg`, blob }
        assetByKey.set(key, asset)
        assets.push(asset)
      }
      attachments.push({ fileName: asset.fileName, degraded: false, kind: 'svg' })
    }

    const { fields, degradedCount: degradedHere } = composeFieldsWithAttachments(note.fields, attachments)
    note.fields = fields
    degradedCount += degradedHere
  }

  return {
    input: { notes, assets, degradedCount, mediaRequestsCount },
  }
}
