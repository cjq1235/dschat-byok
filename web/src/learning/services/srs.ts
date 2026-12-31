/**
 * 记忆卡片调度规则层：分型、挖空解析、SM-2 简化调度、组间隔中位数同步、96h 封口、新卡日上限。
 * 平移自 vibe-learning `core/srs.js`，规则口径与默认常量不简化、不改默认值（R7）。
 * 纯函数：不碰 DOM / 网络 / 存储，Node 下单测可直接调用。
 */

import type { Rating, CardKind, CardStatus } from '../ports/cardPort.js'

export const RATINGS: Record<'AGAIN' | 'HARD' | 'GOOD' | 'EASY', Rating> = {
  AGAIN: 'again',
  HARD: 'hard',
  GOOD: 'good',
  EASY: 'easy',
}

export const STATUSES: Record<'NEW' | 'LEARNING' | 'REVIEW' | 'SUSPENDED', CardStatus> = {
  NEW: 'new',
  LEARNING: 'learning',
  REVIEW: 'review',
  SUSPENDED: 'suspended',
}

export const DAY = 24 * 3600 * 1000
/** 新卡无组间隔时评 easy 的毕业间隔：固定 4 天（对齐官方 graduating_interval_easy=4）。 */
export const EASY_GRADUATE_INTERVAL = 4 * DAY
/** 同会话成组封口：距首条 96h 后不再追加。 */
export const WINDOW_MS = 96 * 3600 * 1000
/** 组间隔渐进收敛系数。 */
export const ALPHA = 0.5
/** ±15% 内视为已同步。 */
export const SYNC_TOL = 0.15
export const DEFAULT_EASE = 2.5
export const MIN_EASE = 1.3
/** 每日新卡上限。 */
export const MAX_NEW_PER_DAY = 20

const STOP_EN = new Set([
  'the', 'this', 'that', 'you', 'your', 'and', 'for', 'are', 'what',
  'with', 'from', 'have', 'has', 'was', 'will', 'use', 'used', 'like', 'into', 'than', 'then',
  'them', 'they', 'their', 'how', 'why', 'which', 'when', 'where', 'code', 'function', 'return',
])

const arr = (v: unknown): unknown[] => (Array.isArray(v) ? v : [])
const str = (v: unknown): string => (typeof v === 'string' ? v.trim() : '')

/** 调度输入（可只给部分字段）；调度结果为完整卡片调度字段。 */
export interface SrsCardInput {
  interval?: number
  ease?: number
  due?: number
  reps?: number
  lapses?: number
  status?: CardStatus
  history?: { at: number; rating: Rating; interval: number; due: number }[]
}

export interface SrsCardResult {
  interval: number
  ease: number
  due: number
  reps: number
  lapses: number
  status: CardStatus
  lastRating: Rating
  history: { at: number; rating: Rating; interval: number; due: number }[]
  updatedAt: number
  [key: string]: unknown
}

/** 中位数；空列表返回 null。 */
export function median(nums: unknown[]): number | null {
  const sorted = arr(nums)
    .map(Number)
    .filter((n) => Number.isFinite(n) && n > 0)
    .sort((a, b) => a - b)
  if (!sorted.length) {return null}
  const mid = Math.floor(sorted.length / 2)
  return sorted.length % 2 ? sorted[mid] : Math.round((sorted[mid - 1] + sorted[mid]) / 2)
}

/** 组内卡片调度输入（供组间隔计算）。 */
export interface GroupIntervalCard {
  status?: CardStatus
  interval?: number
}

/** 组主间隔：仅取 review 稳定卡 interval 中位数；不足 2 张返回 null。 */
export function groupInterval(cards: GroupIntervalCard[]): number | null {
  const stable = cards.filter(
    (c): c is GroupIntervalCard => !!c && c.status === STATUSES.REVIEW
  )
  if (stable.length < 2) {return null}
  return median(stable.map((c) => c.interval))
}

/** 本地关键词抽取：引号词 + 英文驼峰 / 下划线词，去停用词，取前 8。 */
export function localKeywords(text: string): string[] {
  const set = new Set<string>()
  const quoted = text.match(/[“"]([^”"]{2,20})[”"]/g) || []
  for (const x of quoted) {
    set.add(x.replace(/[“”"]/g, ''))
  }
  const en = text.match(/[A-Za-z][A-Za-z0-9_]{2,}/g) || []
  for (const w of en) {
    if (!STOP_EN.has(w.toLowerCase())) {set.add(w)}
  }
  return [...set].filter(Boolean).slice(0, 8)
}

interface SrsBlock {
  t?: string
  type?: string
  md?: string
  text?: string
  title?: string
  alt?: string
  kind?: string
}

function blocksToText(blocks: unknown[]): string {
  return blocks
    .map((b) => {
      if (!b) {return ''}
      const blk = b as SrsBlock
      const kind = blk.t ?? blk.type
      if (kind === 'text') {return blk.md ?? blk.text ?? ''}
      if (kind === 'view') {return blk.title || blk.alt || ''}
      return ''
    })
    .filter(Boolean)
    .join('\n')
}

/** 分型输入：问答 + 回复文本 + 块 + 可选模型附带关键词。 */
export interface ClassifyInput {
  q?: string
  text?: string
  blocks?: SrsBlock[]
  keywords?: string[]
}

export interface ClassifyResult {
  kind: CardKind
  keywords: string[]
}

/**
 * 规则分型：含 view/SVG → diagram；含方法/步骤/代码线索 → cloze；否则 qa。
 * keywords 优先取模型回答附带字段，否则本地轻量抽取。
 */
export function classify(answer: ClassifyInput): ClassifyResult {
  const source = answer || {}
  const blocks = arr(source.blocks) as unknown[]
  const text = `${str(source.q)}\n${str(source.text)}\n${blocksToText(blocks)}`
  const hasView = blocks.some((b) => {
    const blk = (b ?? {}) as SrsBlock
    return (blk.t ?? blk.type) === 'view'
  })
  let kind: CardKind = hasView ? 'diagram' : 'qa'
  if (!hasView && /步骤|方法|怎么|如何|实现|代码|函数|算法|思路|原理|为什么/.test(text)) {
    kind = 'cloze'
  }
  const attached = arr(source.keywords).map(str).filter(Boolean)
  const keywords = attached.length ? attached : localKeywords(text)
  return { kind, keywords }
}

export interface ParseClozeResult {
  slots: { key: string; answer: string; hint: string }[]
  masked: string
}

/**
 * 挖空解析：显式 `==词==` 优先；否则用候选关键词在题面中命中替换，≤3 槽；抽不到返回 null。
 */
export function parseCloze(front: string, keywords: string[]): ParseClozeResult | null {
  const f = str(front)
  if (!f) {return null}
  const slots: { key: string; answer: string; hint: string }[] = []
  let masked = f
  const explicit = f.match(/==([^=]{1,20})==/g) || []
  if (explicit.length) {
    explicit.forEach((m, i) => {
      const answer = m.slice(2, -2)
      slots.push({ key: `s${i}`, answer, hint: '' })
      masked = masked.replace(m, '＿＿')
    })
    return { slots, masked }
  }
  const candidates: string[] = []
  for (const k of arr(keywords)) {
    const word = String(k ?? '').trim()
    if (word && !candidates.includes(word) && f.includes(word)) {
      candidates.push(word)
    }
  }
  const ordered = candidates
    .map((word, index) => ({ word, index }))
    .sort((a, b) => b.word.length - a.word.length || a.index - b.index)
  const accepted: { word: string; start: number; end: number }[] = []
  for (const { word } of ordered) {
    if (accepted.some((item) => item.word.includes(word))) {
      continue
    }
    const ranges = [...accepted].sort((a, b) => a.start - b.start)
    let pos = f.indexOf(word)
    while (pos >= 0) {
      const end = pos + word.length
      if (!ranges.some((r) => pos < r.end && end > r.start)) {
        accepted.push({ word, start: pos, end })
        slots.push({ key: `s${slots.length}`, answer: word, hint: '' })
        break
      }
      pos = f.indexOf(word, pos + 1)
    }
    if (slots.length >= 3) {
      break
    }
  }
  if (!accepted.length) {return null}
  const spans = [...accepted].sort((a, b) => a.start - b.start)
  let cursor = 0
  masked = ''
  for (const span of spans) {
    masked += `${f.slice(cursor, span.start)}＿＿`
    cursor = span.end
  }
  masked += f.slice(cursor)
  return { slots, masked }
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v))

/**
 * 单卡调度：评分 → 新间隔 / 难度 / 到期；review 态按组主间隔渐进靠拢。
 * 四档 again/hard/good/easy；难度下限 1.3、初始 2.5；新卡起步 1d 或组间隔一半。
 */
export function schedule(
  card: SrsCardInput,
  rating: Rating,
  now: number | undefined,
  gInterval: number | null | undefined
): SrsCardResult {
  const time = Number(now) || Date.now()
  const c = Object.assign({}, card, { history: arr(card.history).slice() }) as SrsCardResult
  c.ease = Number(c.ease) || DEFAULT_EASE
  c.interval = Number(c.interval) || 0
  c.reps = Number(c.reps) || 0
  c.lapses = Number(c.lapses) || 0
  c.reps += 1
  c.lastRating = rating

  switch (rating) {
    case RATINGS.AGAIN:
      c.interval = 10 * 60 * 1000
      c.ease = Math.max(MIN_EASE, c.ease - 0.2)
      c.lapses += 1
      c.status = STATUSES.LEARNING
      break
    case RATINGS.HARD:
      c.interval = Math.max(DAY, Math.round(c.interval * 1.2))
      c.ease = Math.max(MIN_EASE, c.ease - 0.15)
      if (c.reps <= 1) {c.status = STATUSES.REVIEW}
      break
    case RATINGS.EASY:
      if (c.reps <= 1) {
        c.interval = gInterval ? Math.round(gInterval * 0.5) : EASY_GRADUATE_INTERVAL
      } else {
        c.interval = Math.max(DAY, Math.round(c.interval * c.ease * 1.3))
      }
      c.ease = c.ease + 0.15
      c.status = STATUSES.REVIEW
      break
    case RATINGS.GOOD:
    default:
      if (c.reps <= 1) {
        // 新卡起步：组内已有稳定卡时取组主间隔一半，否则 1 天。
        c.interval = gInterval ? clamp(Math.round(gInterval * 0.5), DAY, gInterval) : DAY
      } else {
        c.interval = Math.max(DAY, Math.round(c.interval * c.ease))
      }
      c.status = STATUSES.REVIEW
      break
  }

  // 组同步：仅 review 稳定卡，向组主间隔渐进靠拢。
  if (c.status === STATUSES.REVIEW && gInterval) {
    const dev = Math.abs(c.interval - gInterval) / gInterval
    if (dev > SYNC_TOL) {c.interval = Math.round(c.interval + (gInterval - c.interval) * ALPHA)}
  }

  c.due = time + c.interval
  c.history.push({ at: time, rating, interval: c.interval, due: c.due })
  c.updatedAt = time
  return c
}

/** 96h 封口：距组首条未超窗才可追加。 */
export function shouldAppend(thread: { firstAt?: number } | null | undefined, now: number | undefined): boolean {
  if (!thread || !thread.firstAt) {return false}
  return (Number(now) || Date.now()) - Number(thread.firstAt) <= WINDOW_MS
}

/** 每日新卡上限：按创建时间排序取前 N（默认 20）。 */
export function pickNewCards<T extends { status?: CardStatus; createdAt?: number }>(
  cards: T[],
  limit?: number
): T[] {
  const cap = Number(limit) > 0 ? Number(limit) : MAX_NEW_PER_DAY
  return cards
    .filter((c) => c.status === STATUSES.NEW)
    .sort((a, b) => Number(a.createdAt) - Number(b.createdAt))
    .slice(0, cap)
}
