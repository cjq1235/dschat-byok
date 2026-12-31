/**
 * 二进制导出落盘纯函数（TD-034）。
 *
 * 背景：安卓壳 `file:///android_asset/` WebView 无 `DownloadListener`，`blob:` + `<a download>`
 * 不落盘；壳侧新增 `DeepChatDownload.saveBinaryFile(fileName, mimeType, base64)` 桥
 * （MediaStore Downloads + 原生 Toast，与 `saveTextFile` 同链路）。本模块负责：
 *
 * - 文件名白名单与 `.apkg`↔`application/octet-stream` / `.zip`↔`application/zip` 配对校验；
 * - 单文件 50MB 上限（超限明确报错，不截断）；
 * - `Uint8Array` 分块（0x8000）转 binary string 再 `btoa`，杜绝大数组 `fromCharCode` 栈溢出；
 * - 桥存在走 `saveBinaryFile`，否则回退 `<a download>` + `URL.createObjectURL`（PC 浏览器）。
 *
 * 端口纪律：桥与 DOM 下载回调均可注入，Node 单测不触 DOM。
 */

/** `.apkg`（Anki 包）MIME：无官方注册类型，按通用二进制处理。 */
export const APKG_MIME = 'application/octet-stream'
/** 历史备份 `.zip` MIME。 */
export const ZIP_MIME = 'application/zip'
/** 单文件上限：50MB（与原生侧解码后复核同口径）。 */
export const BINARY_DOWNLOAD_MAX_BYTES = 50 * 1024 * 1024
/** base64 文本长度上限（约 52MB 解码后），与原生侧入参防御一致。 */
export const BINARY_DOWNLOAD_MAX_BASE64_LENGTH = 70_000_000

const FILE_NAME_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/
const BINARY_MIME_BY_EXT: Readonly<Record<string, string>> = {
  '.apkg': APKG_MIME,
  '.zip': ZIP_MIME,
}
/** base64 分块大小：32KB/块，`String.fromCharCode(...)` 展开参数安全。 */
const BASE64_CHUNK = 0x8000

/** 壳侧二进制下载桥（`DeepChatDownload` 的子集；旧壳可能只有 saveTextFile）。 */
export interface BinaryDownloadBridge {
  saveBinaryFile?: (fileName: string, mimeType: string, base64: string) => boolean
}

/** 读取壳注入的 `DeepChatDownload`；无壳 / Node 环境返回 undefined。 */
export function nativeDownloadBridge(): BinaryDownloadBridge | undefined {
  return (globalThis as { DeepChatDownload?: BinaryDownloadBridge }).DeepChatDownload
}

/** 按扩展名取允许的二进制 MIME；不在白名单返回 null。 */
export function binaryMimeForFileName(fileName: string): string | null {
  const lower = fileName.toLowerCase()
  for (const [ext, mime] of Object.entries(BINARY_MIME_BY_EXT)) {
    if (lower.endsWith(ext)) {
      return mime
    }
  }
  return null
}

/** 文件名白名单 + 扩展名↔MIME 配对校验（与原生 `isAllowedBinaryDownload` 同口径）。 */
export function isAllowedBinaryDownload(fileName: string, mimeType: string): boolean {
  if (!FILE_NAME_PATTERN.test(fileName)) {
    return false
  }
  return binaryMimeForFileName(fileName) === mimeType
}

/** 分块转 base64：每块 0x8000 字节，避免 `String.fromCharCode(...bytes)` 大数组栈溢出。 */
export function bytesToBase64(bytes: Uint8Array): string {
  let binary = ''
  for (let offset = 0; offset < bytes.length; offset += BASE64_CHUNK) {
    binary += String.fromCharCode(...bytes.subarray(offset, offset + BASE64_CHUNK))
  }
  return btoa(binary)
}

export interface PreparedBinaryDownload {
  fileName: string
  mimeType: string
  base64: string
  /** 原始字节（浏览器回退路径重建 Blob 用）。 */
  bytes: Uint8Array
  sizeBytes: number
}

/**
 * 校验并编码为桥入参。任何不合法输入抛 `Error`（调用方决定提示文案），不静默截断。
 */
export function prepareBinaryDownload(
  fileName: string,
  mimeType: string,
  bytes: Uint8Array
): PreparedBinaryDownload {
  if (!isAllowedBinaryDownload(fileName, mimeType)) {
    throw new Error(`binary download rejected: ${fileName} / ${mimeType}`)
  }
  if (bytes.length > BINARY_DOWNLOAD_MAX_BYTES) {
    throw new Error(`binary download too large: ${bytes.length} bytes`)
  }
  const base64 = bytesToBase64(bytes)
  if (base64.length > BINARY_DOWNLOAD_MAX_BASE64_LENGTH) {
    throw new Error(`binary download base64 too large: ${base64.length}`)
  }
  return { fileName, mimeType, base64, bytes, sizeBytes: bytes.length }
}

export interface BinaryDownloadDeps {
  /** 显式注入桥；缺省读 `globalThis.DeepChatDownload`。传 `null` 可强制走浏览器回退。 */
  bridge?: BinaryDownloadBridge | null
  /** 浏览器回退下载实现；缺省用 DOM `<a download>`。 */
  downloadBlob?: (blob: Blob, fileName: string) => void
}

export type BinaryDownloadChannel = 'bridge' | 'browser'

function defaultDownloadBlob(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = fileName
  document.body.appendChild(link)
  link.click()
  link.remove()
  URL.revokeObjectURL(url)
}

function resolveBridge(deps: BinaryDownloadDeps): BinaryDownloadBridge | undefined {
  if (deps.bridge !== undefined) {
    return deps.bridge ?? undefined
  }
  return nativeDownloadBridge()
}

/**
 * 二进制落盘入口：桥存在走 `saveBinaryFile`（原生 MediaStore + Toast），否则回退浏览器下载。
 * @returns 实际走的通道，便于调用方 / 测试断言。
 */
export function saveBinaryOrDownload(
  fileName: string,
  mimeType: string,
  bytes: Uint8Array,
  deps: BinaryDownloadDeps = {}
): BinaryDownloadChannel {
  const prepared = prepareBinaryDownload(fileName, mimeType, bytes)
  const bridge = resolveBridge(deps)
  if (bridge && typeof bridge.saveBinaryFile === 'function') {
    bridge.saveBinaryFile(prepared.fileName, prepared.mimeType, prepared.base64)
    return 'bridge'
  }
  const blob = new Blob([prepared.bytes.slice().buffer as ArrayBuffer], { type: prepared.mimeType })
  ;(deps.downloadBlob ?? defaultDownloadBlob)(blob, prepared.fileName)
  return 'browser'
}
