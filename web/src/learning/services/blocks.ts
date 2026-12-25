/**
 * 模型原始输出 → 规范化 blocks。平移自 vibe-learning `core/blocks.js`，纯函数可在 Node 下单测。
 * 坏 JSON / 未知类型丢弃；空兜底为纯文本；流式修补语义保留。
 */

/** 13 类视图白名单（逐字保留）。 */
export const VIEW_KINDS: ReadonlySet<string> = new Set([
  'draw', 'steps', 'tree', 'web', 'flow', 'compare',
  'cause', 'analogy', 'layers', 'instance', 'timeline', 'scale', 'formula',
])

export const MAX_QS = 4
export const MAX_QS_LEN = 200

export const str = (v: unknown): string => (typeof v === 'string' ? v.trim() : '')
export const arr = <T>(v: unknown): T[] => (Array.isArray(v) ? (v as T[]) : [])

export interface ScannedObject {
  [key: string]: unknown
}

/** 扫描已闭合的顶层 JSON 对象；tail 为未闭合片段起始（无则 -1）。 */
export function scan(text: string): { objs: ScannedObject[]; tail: number } {
  const objs: ScannedObject[] = []
  let depth = 0
  let start = -1
  let inStr = false
  let escp = false
  for (let i = 0; i < text.length; i++) {
    const ch = text[i]
    if (inStr) {
      if (escp) {escp = false}
      else if (ch === '\\') {escp = true}
      else if (ch === '"') {inStr = false}
      continue
    }
    if (ch === '"') {
      if (depth > 0) {inStr = true}
      continue
    }
    if (ch === '{' || ch === '[') {
      if (depth === 0) {start = i}
      depth++
    } else if (ch === '}' || ch === ']') {
      if (depth > 0) {
        depth--
        if (depth === 0) {
          try {
            objs.push(JSON.parse(text.slice(start, i + 1)) as ScannedObject)
          } catch {
            /* 坏片段跳过 */
          }
          start = -1
        }
      }
    }
  }
  return { objs, tail: depth > 0 ? start : -1 }
}

export function parseObjects(text: string): ScannedObject[] {
  return scan(text).objs
}

/** 流式：把未写完的对象补引号 / 括号，尝试解析出已有部分；都失败返回 null。 */
export function repair(s: string): ScannedObject | null {
  const stack: string[] = []
  const cuts: [number, string][] = []
  let inStr = false
  let escp = false
  const closers = () => stack.slice().reverse().map((c) => (c === '{' ? '}' : ']')).join('')
  for (let i = 0; i < s.length; i++) {
    const ch = s[i]
    if (inStr) {
      if (escp) {escp = false}
      else if (ch === '\\') {escp = true}
      else if (ch === '"') {inStr = false}
      continue
    }
    if (ch === '"') {inStr = true}
    else if (ch === '{' || ch === '[') {stack.push(ch)}
    else if (ch === '}' || ch === ']') {
      stack.pop()
      cuts.push([i + 1, closers()])
    } else if (ch === ',') {cuts.push([i, closers()])}
  }
  const tries: string[] = [
    inStr
      ? s.slice(0, escp ? -1 : undefined).replace(/\\u[0-9a-fA-F]{0,3}$/, '') + '"' + closers()
      : s + closers(),
  ]
  for (let k = cuts.length - 1; k >= 0 && tries.length < 6; k--) {
    tries.push(s.slice(0, cuts[k][0]) + cuts[k][1])
  }
  for (const t of tries) {
    try {
      return JSON.parse(t) as ScannedObject
    } catch {
      /* 试下一个 */
    }
  }
  return null
}

export type NormalizedBlock =
  | { t: 'text'; md: string }
  | { t: 'view'; kind: string; [key: string]: unknown }
  | { t: 'saved'; path: string; note: string }
  | { t: 'next'; qs: string[] }

/** 规范化为 blocks：只认已知类型 / kind；坏 JSON、未知类型丢弃；空兜底纯文本。 */
export function toBlocks(objs: unknown[], raw: string): NormalizedBlock[] {
  const blocks: NormalizedBlock[] = []
  for (const o of arr<ScannedObject>(objs)) {
    if (!o || typeof o !== 'object') {continue}
    if (o.t === 'text' && str(o.md)) {
      blocks.push({ t: 'text', md: String(o.md) })
    } else if (o.t === 'view' && typeof o.kind === 'string' && VIEW_KINDS.has(o.kind)) {
      blocks.push(o as NormalizedBlock)
    } else if (o.t === 'saved' && str(o.path)) {
      blocks.push({ t: 'saved', path: String(o.path), note: String(o.note || '') })
    } else if (o.t === 'next' && arr<string>(o.qs).some(str)) {
      blocks.push({
        t: 'next',
        qs: arr<string>(o.qs).filter(str).map((x) => String(x).slice(0, MAX_QS_LEN)).slice(0, MAX_QS),
      })
    }
  }
  if (!blocks.length && str(raw)) {blocks.push({ t: 'text', md: String(raw).trim() })}
  return blocks
}

/** 一次性解析整段文本为 blocks（聚合 scan + toBlocks）。 */
export function parseBlocks(text: string): NormalizedBlock[] {
  const { objs } = scan(text)
  return toBlocks(objs, text)
}
