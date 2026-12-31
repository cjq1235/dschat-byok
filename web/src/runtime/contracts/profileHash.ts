/**
 * profileHash 规范归一化（规格 §5.1.5），可复算纯函数：
 * 1. 参与字段白名单：除 profileHash / createdAt / revision / extensions 外全部；undefined 不参与；
 * 2. 递归对象键按 Unicode code point 字典序排序，数组保序；
 * 3. 数值只允许 finite：NaN / Infinity / -Infinity 拒绝；-0 归一为 0；
 * 4. 序列化为 UTF-8 紧凑 JSON（无空白、无换行，标准 JSON 转义）；
 * 5. 对该串取纯 TS 实现的 sha256，加 `sha256:` 前缀（零 node:crypto 运行时依赖，浏览器可打包）。
 */

/** 规格 §5.1.5 明确排除的四键；默认哈希严格只排这四个，不多排其他哈希字段。 */
export const HASH_EXCLUDED_KEYS = ['profileHash', 'createdAt', 'revision', 'extensions'] as const

/** 按 Unicode code point 比较两个字符串。 */
function compareCodePoint(a: string, b: string): number {
  const ap = [...a]
  const bp = [...b]
  const len = Math.min(ap.length, bp.length)
  for (let i = 0; i < len; i += 1) {
    const ca = ap[i]?.codePointAt(0) ?? 0
    const cb = bp[i]?.codePointAt(0) ?? 0
    if (ca !== cb) {
      return ca < cb ? -1 : 1
    }
  }
  return ap.length - bp.length
}

/** 数值 finite 校验；-0 归一为 0；非 finite 抛错（画像非法，拒绝参与哈希）。 */
function normalizeNumber(value: number): number {
  if (!Number.isFinite(value)) {
    throw new Error('profileHash: non-finite number (NaN/Infinity) is not allowed')
  }
  return Object.is(value, -0) ? 0 : value
}

function normalize(value: unknown, extraExcluded: ReadonlySet<string>): unknown {
  if (value === undefined) {
    return undefined
  }
  if (value === null) {
    return null
  }
  if (typeof value === 'number') {
    return normalizeNumber(value)
  }
  if (typeof value === 'boolean' || typeof value === 'string') {
    return value
  }
  if (Array.isArray(value)) {
    return value.map((item) => normalize(item, extraExcluded))
  }
  if (typeof value === 'object') {
    const source = value as Record<string, unknown>
    const out: Record<string, unknown> = {}
    const keys = Object.keys(source).sort(compareCodePoint)
    for (const key of keys) {
      if ((HASH_EXCLUDED_KEYS as readonly string[]).includes(key) || extraExcluded.has(key)) {
        continue
      }
      const normalized = normalize(source[key], extraExcluded)
      if (normalized === undefined) {
        continue
      }
      out[key] = normalized
    }
    return out
  }
  throw new Error(`profileHash: unsupported value type ${typeof value}`)
}

/** 返回规范归一化后的紧凑 JSON 串（不含规格排除字段；extraExcluded 仅供自描述哈希调用方追加）。 */
export function canonicalNormalize(profile: Record<string, unknown>, extraExcluded?: readonly string[]): string {
  const extra = new Set(extraExcluded ?? [])
  return JSON.stringify(normalize(profile, extra))
}

/* ---------------- 纯 TS SHA-256（零 node:crypto 依赖） ---------------- */

const K: ReadonlyArray<number> = [
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
]

function utf8Bytes(text: string): number[] {
  const out: number[] = []
  for (const ch of text) {
    const cp = ch.codePointAt(0) ?? 0
    if (cp < 0x80) {
      out.push(cp)
    } else if (cp < 0x800) {
      out.push(0xc0 | (cp >> 6), 0x80 | (cp & 63))
    } else if (cp < 0x10000) {
      out.push(0xe0 | (cp >> 12), 0x80 | ((cp >> 6) & 63), 0x80 | (cp & 63))
    } else {
      out.push(0xf0 | (cp >> 18), 0x80 | ((cp >> 12) & 63), 0x80 | ((cp >> 6) & 63), 0x80 | (cp & 63))
    }
  }
  return out
}

function rotr(x: number, n: number): number {
  return ((x >>> n) | (x << (32 - n))) >>> 0
}

/** 对 UTF-8 字符串求 sha256，返回 64 位小写 hex。 */
export function sha256Hex(text: string): string {
  const bytes = utf8Bytes(text)
  const bitLen = bytes.length * 8
  const msg = [...bytes, 0x80]
  while (msg.length % 64 !== 56) {
    msg.push(0)
  }
  const hi = Math.floor(bitLen / 0x100000000)
  const lo = bitLen >>> 0
  msg.push(
    (hi >>> 24) & 255, (hi >>> 16) & 255, (hi >>> 8) & 255, hi & 255,
    (lo >>> 24) & 255, (lo >>> 16) & 255, (lo >>> 8) & 255, lo & 255,
  )

  let h0 = 0x6a09e667
  let h1 = 0xbb67ae85
  let h2 = 0x3c6ef372
  let h3 = 0xa54ff53a
  let h4 = 0x510e527f
  let h5 = 0x9b05688c
  let h6 = 0x1f83d9ab
  let h7 = 0x5be0cd19

  for (let chunk = 0; chunk < msg.length; chunk += 64) {
    const w = new Array<number>(64)
    for (let t = 0; t < 16; t += 1) {
      w[t] = ((msg[chunk + t * 4] ?? 0) << 24) |
        ((msg[chunk + t * 4 + 1] ?? 0) << 16) |
        ((msg[chunk + t * 4 + 2] ?? 0) << 8) |
        (msg[chunk + t * 4 + 3] ?? 0)
    }
    for (let t = 16; t < 64; t += 1) {
      const s0 = rotr(w[t - 15] ?? 0, 7) ^ rotr(w[t - 15] ?? 0, 18) ^ ((w[t - 15] ?? 0) >>> 3)
      const s1 = rotr(w[t - 2] ?? 0, 17) ^ rotr(w[t - 2] ?? 0, 19) ^ ((w[t - 2] ?? 0) >>> 10)
      w[t] = ((w[t - 16] ?? 0) + s0 + (w[t - 7] ?? 0) + s1) >>> 0
    }

    let [a, b, c, d, e, f, g, h] = [h0, h1, h2, h3, h4, h5, h6, h7]
    for (let t = 0; t < 64; t += 1) {
      const s1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25)
      const ch = (e & f) ^ (~e & g)
      const t1 = (h + s1 + ch + (K[t] ?? 0) + (w[t] ?? 0)) >>> 0
      const s0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22)
      const maj = (a & b) ^ (a & c) ^ (b & c)
      const t2 = (s0 + maj) >>> 0
      h = g
      g = f
      f = e
      e = (d + t1) >>> 0
      d = c
      c = b
      b = a
      a = (t1 + t2) >>> 0
    }

    h0 = (h0 + a) >>> 0
    h1 = (h1 + b) >>> 0
    h2 = (h2 + c) >>> 0
    h3 = (h3 + d) >>> 0
    h4 = (h4 + e) >>> 0
    h5 = (h5 + f) >>> 0
    h6 = (h6 + g) >>> 0
    h7 = (h7 + h) >>> 0
  }

  return [h0, h1, h2, h3, h4, h5, h6, h7]
    .map((x) => x.toString(16).padStart(8, '0'))
    .join('')
}

/** 计算 profileHash：`sha256:<64hex>`。 */
export function computeProfileHash(profile: Record<string, unknown>, extraExcluded?: readonly string[]): string {
  const canonical = canonicalNormalize(profile, extraExcluded)
  return `sha256:${sha256Hex(canonical)}`
}

/** 规格小例复算校验用：直接对给定归一化串求 sha256 前缀形式。 */
export function sha256Prefixed(canonicalJson: string): string {
  return `sha256:${sha256Hex(canonicalJson)}`
}
