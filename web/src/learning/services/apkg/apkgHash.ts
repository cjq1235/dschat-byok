/**
 * apkg 导出用确定性哈希（纯 TS，Node / 浏览器均可运行，不依赖 node:crypto）。
 * - `csum`：sha1(小写 sfld) 前 8 位十六进制转整数（spec §3.3，对齐 genanki 口径）；
 * - `guid`：内容 + 序号派生的 base91 风格短串，不携带内部 ID 原文。
 *
 * 仅用于 Anki 笔记指纹 / 排序键，不做安全校验。
 */

// —— 紧凑 SHA-1（RFC 3174）——

function rol(value: number, bits: number): number {
  return (value << bits) | (value >>> (32 - bits))
}

/** 计算 UTF-8 文本的 SHA-1，返回 40 位小写十六进制串。 */
export function sha1Hex(message: string): string {
  const bytes = new TextEncoder().encode(message)
  const bitLen = bytes.length * 8

  // 补位：0x80 结尾，追加到 56 字节，再补 8 字节长度。
  const padded = new Uint8Array(((bytes.length + 8) >> 6) * 64 + 64)
  padded.set(bytes)
  padded[bytes.length] = 0x80
  const view = new DataView(padded.buffer)
  view.setUint32(padded.length - 8, Math.floor(bitLen / 0x100000000))
  view.setUint32(padded.length - 4, bitLen >>> 0)

  let h0 = 0x67452301
  let h1 = 0xefcdab89
  let h2 = 0x98badcfe
  let h3 = 0x10325476
  let h4 = 0xc3d2e1f0

  const w = new Uint32Array(80)
  for (let block = 0; block < padded.length; block += 64) {
    for (let i = 0; i < 16; i++) {
      w[i] = view.getUint32(block + i * 4)
    }
    for (let i = 16; i < 80; i++) {
      w[i] = rol(w[i - 3] ^ w[i - 8] ^ w[i - 14] ^ w[i - 16], 1)
    }
    let [a, b, c, d, e] = [h0, h1, h2, h3, h4]
    for (let i = 0; i < 80; i++) {
      let f = 0
      let k = 0
      if (i < 20) {
        f = (b & c) | (~b & d)
        k = 0x5a827999
      } else if (i < 40) {
        f = b ^ c ^ d
        k = 0x6ed9eba1
      } else if (i < 60) {
        f = (b & c) | (b & d) | (c & d)
        k = 0x8f1bbcdc
      } else {
        f = b ^ c ^ d
        k = 0xca62c1d6
      }
      const t = (rol(a, 5) + f + e + k + w[i]) >>> 0
      e = d
      d = c
      c = rol(b, 30)
      b = a
      a = t
    }
    h0 = (h0 + a) >>> 0
    h1 = (h1 + b) >>> 0
    h2 = (h2 + c) >>> 0
    h3 = (h3 + d) >>> 0
    h4 = (h4 + e) >>> 0
  }

  return [h0, h1, h2, h3, h4]
    .map((h) => h.toString(16).padStart(8, '0'))
    .join('')
}

/** 笔记排序 / 去重校验和（§3.3）。 */
export function csumOf(sfld: string): number {
  return parseInt(sha1Hex(sfld.toLowerCase()).slice(0, 8), 16)
}

// —— base91 guid ——

const BASE91 = '!#$%&()*+,-./0123456789:;<=>?@ABCDEFGHIJKLMNOPQRSTUVWXYZ^_abcdefghijklmnopqrstuvwxyz{}'
const BASE = BASE91.length

/** FNV-1a 32 位。 */
function fnv1a32(text: string): number {
  let hash = 0x811c9dc5
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i)
    hash = Math.imul(hash, 0x01000193)
  }
  return hash >>> 0
}

/** 由内容种子 + 序号生成 8 位 base91 guid；不暴露原始内部 ID。 */
export function guidOf(seed: string, index: number): string {
  const value = (fnv1a32(`${seed}#${index}`) + index * 2654435761) >>> 0
  let out = ''
  let rest = value
  for (let i = 0; i < 8; i++) {
    out = BASE91[rest % BASE] + out
    rest = Math.floor(rest / BASE)
  }
  return out
}
