/**
 * profileHash 规范归一化（规格 §5.1.5），可复算纯函数：
 * 1. 参与字段白名单：除 profileHash / createdAt / revision / extensions 外全部；undefined 不参与；
 * 2. 递归对象键按 Unicode code point 字典序排序，数组保序；
 * 3. 数值只允许 finite：NaN / Infinity / -Infinity 拒绝；-0 归一为 0；
 * 4. 序列化为 UTF-8 紧凑 JSON（无空白、无换行，标准 JSON 转义）；
 * 5. 对该串取 sha256，加 `sha256:` 前缀。
 */
import { createHash } from 'node:crypto'

/** 不参与哈希归一化的字段（§5.1.5；各实体自描述哈希字段同样排除）。 */
export const HASH_EXCLUDED_KEYS = [
  'profileHash',
  'createdAt',
  'revision',
  'extensions',
  'evidenceHash',
  'sourceHash',
  'reportHash',
  'contentHash',
  'baselineHash',
  'manifestHash',
] as const

/** 按 Unicode code point 比较两个字符串。 */
function compareCodePoint(a: string, b: string): number {
  const ap = [...a]
  const bp = [...b]
  const len = Math.min(ap.length, bp.length)
  for (let i = 0; i < len; i += 1) {
    const ca = ap[i].codePointAt(0) ?? 0
    const cb = bp[i].codePointAt(0) ?? 0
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

function normalize(value: unknown): unknown {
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
    return value.map((item) => normalize(item))
  }
  if (typeof value === 'object') {
    const source = value as Record<string, unknown>
    const out: Record<string, unknown> = {}
    const keys = Object.keys(source).sort(compareCodePoint)
    for (const key of keys) {
      if ((HASH_EXCLUDED_KEYS as readonly string[]).includes(key)) {
        continue
      }
      const normalized = normalize(source[key])
      if (normalized === undefined) {
        continue
      }
      out[key] = normalized
    }
    return out
  }
  throw new Error(`profileHash: unsupported value type ${typeof value}`)
}

/** 返回规范归一化后的紧凑 JSON 串（不含 excluded 字段）。 */
export function canonicalNormalize(profile: Record<string, unknown>): string {
  return JSON.stringify(normalize(profile))
}

/** 计算 profileHash：`sha256:<64hex>`。 */
export function computeProfileHash(profile: Record<string, unknown>): string {
  const canonical = canonicalNormalize(profile)
  const digest = createHash('sha256').update(canonical, 'utf8').digest('hex')
  return `sha256:${digest}`
}

/** 规格小例复算校验用：直接对给定归一化串求 sha256 前缀形式。 */
export function sha256Prefixed(canonicalJson: string): string {
  return `sha256:${createHash('sha256').update(canonicalJson, 'utf8').digest('hex')}`
}
