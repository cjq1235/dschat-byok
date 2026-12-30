/**
 * C3 / C4：卡片快照图片条目解析纯函数（ADR-004 端口可测，不引 React / DOM 全局）。
 *
 * 解析口径与 `useCardImages` 保持一致：
 * - 0 字节 / 缺失 blob 走占位，`url=null`，不创建 objectURL，避免无效 URL 泄漏；
 * - 非空 blob 经 `createUrl` 工厂生成 blob URL；工厂默认在组件层注入 `URL.createObjectURL`，
 *   单测可注入替身以避开浏览器全局。
 *
 * 生命周期（换卡先清空、旧周期晚 resolve 不回写、本周期 URL 回收）仍由 `useCardImages`
 * 内的 effect 收口；本模块只承担「refs → 条目」的可纯测映射。
 */

import { isNonEmptyBlob } from './blobPredicate.js'

/** 图片条目：`url` 为 null 表示占位（0 字节 / 缺失原件）。 */
export type ImageEntry = {
  fileId: string
  name: string
  url: string | null
}

/** 按 refs 顺序解析条目；单个原件加载失败按缺失占位处理，不阻断其余条目。 */
export async function resolveImageEntries(
  refs: ReadonlyArray<{ fileId: string; name: string }>,
  loadFile: (fileId: string) => Promise<Blob | null | undefined>,
  createUrl: (blob: Blob) => string,
): Promise<ImageEntry[]> {
  const pending = refs.map(async (img) => {
    const blob = await loadFile(img.fileId).catch(() => undefined)
    if (!isNonEmptyBlob(blob)) {
      return { fileId: img.fileId, name: img.name, url: null }
    }
    return { fileId: img.fileId, name: img.name, url: createUrl(blob) }
  })
  return Promise.all(pending)
}
