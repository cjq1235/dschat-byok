/**
 * C3 / C4：卡片快照图片条目解析与加载协调器（ADR-004 端口可测，不引 React / DOM 全局）。
 *
 * 解析口径与 `useCardImages` 保持一致：
 * - 0 字节 / 缺失 blob 走占位，`url=null`，不创建 objectURL，避免无效 URL 泄漏；
 * - 非空 blob 经 `createUrl` 工厂生成 blob URL；工厂默认在组件层注入 `URL.createObjectURL`，
 *   单测可注入替身以避开浏览器全局。
 *
 * C4 生命周期收口在 `createImageEntryCycle` 协调器内（`useCardImages` 直接复用）：
 * - 换卡先清空：新周期创建后 `entries` 为空数组，resolve 后才回填本周期结果；
 * - 旧周期晚 resolve 不回写：`dispose()` 后 `active=false`，晚到的结果不再覆盖快照；
 * - 本周期 URL 回收：`dispose()` 只 revoke 本周期解析出的 blob URL，不触碰其它周期 URL。
 */

import { isNonEmptyBlob } from '../../utils/blobPredicate.js'

/** 图片条目：`url` 为 null 表示占位（0 字节 / 缺失原件）。 */
export type ImageEntry = {
  fileId: string
  name: string
  url: string | null
}

/** 单个加载周期的状态协调器；一轮换卡 / 一次卸载对应一个周期实例。 */
export interface ImageEntryCycle {
  /** 本周期当前快照：未 resolve 前为空数组（换卡先清空）。 */
  readonly entries: ImageEntry[]
  /** 本周期是否仍有效；`dispose()` 后为 false，旧周期晚 resolve 不再回写。 */
  readonly active: boolean
  /** 本周期解析完成的 Promise。 */
  readonly pending: Promise<ImageEntry[]>
  /** 收口：失效并回收本周期创建的 blob URL；不触碰其它周期 URL。 */
  dispose: () => Promise<void>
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

/**
 * 创建一轮图片加载协调器。`revokeUrl` 注入 `URL.revokeObjectURL`，单测可记录回收调用。
 * 协调器不持有 React / DOM 全局，可在 Node 端口夹具下直测生命周期三件事。
 */
export function createImageEntryCycle(
  refs: ReadonlyArray<{ fileId: string; name: string }>,
  loadFile: (fileId: string) => Promise<Blob | null | undefined>,
  createUrl: (blob: Blob) => string,
  revokeUrl: (url: string) => void,
): ImageEntryCycle {
  let active = true
  let currentEntries: ImageEntry[] = []
  const pending = resolveImageEntries(refs, loadFile, createUrl).then((results) => {
    if (active) {
      currentEntries = results
    }
    return results
  })
  return {
    get entries(): ImageEntry[] {
      return currentEntries
    },
    get active(): boolean {
      return active
    },
    pending,
    async dispose() {
      active = false
      const results = await pending
      for (const result of results) {
        if (result.url?.startsWith('blob:')) {
          revokeUrl(result.url)
        }
      }
    },
  }
}
