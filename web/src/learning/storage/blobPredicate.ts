/**
 * C3：图片 Blob 存在性纯谓词（ADR-004 端口可测）。
 *
 * 0 字节空 Blob 属损坏附件，不得视为有效图；空 / 缺失一律返回 false，调用方不创建 objectURL。
 * 谓词只认尺寸，不嗅探 MIME；MIME 合法性沿用既有附件链路。
 */

/** 判断 blob 非空（存在且 size > 0）；null / undefined / 0 字节均视为无效。 */
export function isNonEmptyBlob(blob: Blob | null | undefined): blob is Blob {
  return blob != null && blob.size > 0
}
