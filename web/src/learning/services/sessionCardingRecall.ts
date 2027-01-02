/**
 * 会话成卡旧卡召回与标签归一（定稿方案 §6.3/§6.4）。纯函数，不碰存储。
 *
 * 标签双层表示（禁止混用）：
 *  - 库存/展示 tag：trim + 内部连续空白折叠为单空格 + 去重保序；不强行改 `_`；
 *  - 比较键 tagCompareKey：小写 + 空格→`_`（`Machine Learning` ≡ `machine_learning`）；
 *  - 自然文本检索词 tagSearchText：比较键的 `_` 还原为空格再小写。
 */

import { normalizeFingerprintText } from './cardIdempotency.js'
import type { FlashCard } from '../ports/cardPort.js'
import {
  SESSION_CARDING_OLD_CARD_BACK_CHARS,
  SESSION_CARDING_OLD_CARD_FRONT_CHARS,
  SESSION_CARDING_TAG_LIBRARY_LIMIT,
  excerptOf,
} from './sessionCardingTranscript.js'

/** 库存/展示 tag 归一：trim + 连续空白折叠单空格；空串返回 ''。 */
export function tagDisplayNormalize(tag: string): string {
  return (tag ?? '').trim().replace(/\s+/g, ' ')
}

/** 标签数组归一：逐项 display 归一、去空、去重保序。 */
export function normalizeTagList(tags: readonly string[] | undefined): string[] {
  const out: string[] = []
  for (const raw of tags ?? []) {
    const tag = tagDisplayNormalize(raw)
    if (tag && !out.includes(tag)) {
      out.push(tag)
    }
  }
  return out
}

/** tag-to-tag 比较键：display 归一 → 小写 → 空格替换 `_`。 */
export function tagCompareKey(tag: string): string {
  return tagDisplayNormalize(tag).toLowerCase().replace(/ /g, '_')
}

/** 自然文本检索词：比较键 `_` 还原空格（已小写）。 */
export function tagSearchText(tag: string): string {
  return tagCompareKey(tag).replace(/_/g, ' ')
}

const isAsciiAlnum = (ch: string | undefined): boolean => ch != null && /[A-Za-z0-9]/.test(ch)

/**
 * 自然文本匹配（§6.3）：
 *  - 中文 / 非纯 ASCII 字母数字标签：tagSearchText 子串匹配；
 *  - 纯 ASCII 短字母数字标签（≤3，如 AI/Go/R）：非字母数字边界匹配，
 *    不把 `ai` 匹配进 `said`、`go` 匹配进 `algorithm`；
 *  - 含符号标签（C++/C#）：左边界非字母数字 + 右侧可跟非字母数字（同双侧边界判定）。
 */
export function transcriptMatchesTag(text: string, tag: string): boolean {
  const haystack = (text ?? '').toLowerCase()
  const needle = tagSearchText(tag)
  if (!haystack || !needle) {
    return false
  }
  const pureShortAscii = /^[a-z0-9]{1,3}$/.test(needle)
  const hasSymbol = /[^a-z0-9 ]/.test(tagCompareKey(tag))
  if (!pureShortAscii && !hasSymbol) {
    return haystack.includes(needle)
  }
  let index = haystack.indexOf(needle)
  while (index >= 0) {
    const before = index === 0 ? undefined : haystack[index - 1]
    const after = index + needle.length >= haystack.length ? undefined : haystack[index + needle.length]
    if (!isAsciiAlnum(before) && !isAsciiAlnum(after)) {
      return true
    }
    index = haystack.indexOf(needle, index + 1)
  }
  return false
}

/** 召回资格过滤（§6.3 基础库池）：chat 来源、未软删、非 candidate。 */
export function isRecallableOldCard(card: FlashCard): boolean {
  return (
    card.sourceKind === 'chat' &&
    card.deletedAt == null &&
    card.status !== 'candidate'
  )
}

export interface RecalledOldCard {
  card: FlashCard
  inSameSession: boolean
  /** 命中的 query tag 比较键数量（跨会话排序用） */
  tagHitCount: number
}

const cardSessionIds = (card: FlashCard): string[] =>
  [card.sessionId, card.source?.sessionId].filter((v): v is string => Boolean(v))

/**
 * 召回相关旧卡：同会话精确关联 + 跨会话 tag OR 命中（任一标签命中即算）。
 * 返回排序：同会话优先，其后按 tag 命中数降序、updatedAt 降序。
 */
export function recallSessionOldCards(
  pool: readonly FlashCard[],
  sessionId: string,
  queryTags: readonly string[]
): RecalledOldCard[] {
  const queryKeys = new Set(queryTags.map(tagCompareKey).filter(Boolean))
  const out: RecalledOldCard[] = []
  for (const card of pool) {
    if (!isRecallableOldCard(card)) {
      continue
    }
    const inSameSession = cardSessionIds(card).includes(sessionId)
    if (inSameSession) {
      out.push({ card, inSameSession: true, tagHitCount: 0 })
      continue
    }
    if (!queryKeys.size) {
      continue
    }
    const cardKeys = new Set((card.tags ?? []).map(tagCompareKey))
    let hit = 0
    for (const key of queryKeys) {
      if (cardKeys.has(key)) {
        hit += 1
      }
    }
    if (hit > 0) {
      out.push({ card, inSameSession: false, tagHitCount: hit })
    }
  }
  return out.sort((a, b) => {
    if (a.inSameSession !== b.inSameSession) {
      return a.inSameSession ? -1 : 1
    }
    if (a.tagHitCount !== b.tagHitCount) {
      return b.tagHitCount - a.tagHitCount
    }
    return (b.card.updatedAt ?? 0) - (a.card.updatedAt ?? 0)
  })
}

/** 标签库：召回池内正式卡 tags 按频次排序，归一去重，截断 200。 */
export function buildSessionTagLibrary(pool: readonly FlashCard[]): string[] {
  const freq = new Map<string, { tag: string; count: number; first: number }>()
  let order = 0
  for (const card of pool) {
    if (!isRecallableOldCard(card)) {
      continue
    }
    for (const raw of card.tags ?? []) {
      const tag = tagDisplayNormalize(raw)
      if (!tag) {
        continue
      }
      const key = tagCompareKey(tag)
      const entry = freq.get(key)
      if (entry) {
        entry.count += 1
      } else {
        freq.set(key, { tag, count: 1, first: order++ })
      }
    }
  }
  return [...freq.values()]
    .sort((a, b) => b.count - a.count || a.first - b.first)
    .slice(0, SESSION_CARDING_TAG_LIBRARY_LIMIT)
    .map((entry) => entry.tag)
}

/** 首轮 queryTags（§6.3 三者并集）：tagLibrary 命中 transcript + 同会话旧卡 tags + instruction 命中 tagLibrary。 */
export function buildFirstRoundQueryTags(input: {
  transcriptText: string
  instruction: string
  sameSessionTags: readonly string[]
  tagLibrary: readonly string[]
}): string[] {
  const out: string[] = []
  const push = (tag: string) => {
    const key = tagCompareKey(tag)
    if (key && !out.some((t) => tagCompareKey(t) === key)) {
      out.push(tagDisplayNormalize(tag))
    }
  }
  for (const tag of input.tagLibrary) {
    if (transcriptMatchesTag(input.transcriptText, tag) || transcriptMatchesTag(input.instruction, tag)) {
      push(tag)
    }
  }
  for (const tag of input.sameSessionTags) {
    push(tag)
  }
  return out
}

/**
 * near-duplicate（§6.4）：只保留 front 归一指纹相等一条规则；
 * `FlashCard` 无 `point` 字段，禁止猜造；只打标不阻断。
 */
export function isNearDuplicateCardDraft(
  card: FlashCard,
  draft: { draftFront: string }
): boolean {
  const cardFp = normalizeFingerprintText(card.front ?? '')
  const draftFp = normalizeFingerprintText(draft.draftFront ?? '')
  return cardFp.length > 0 && cardFp === draftFp
}

const clip = (value: string, max: number): string => {
  const trimmed = (value ?? '').trim()
  return trimmed.length > max ? `${trimmed.slice(0, max)}…` : trimmed
}

/** 旧卡进 prompt / 展示的摘要 excerpt（§6.2 字段上限）。 */
export function oldCardSummaryExcerpts(card: FlashCard): { front: string; backExcerpt: string } {
  return {
    front: excerptOf(card.front ?? '', SESSION_CARDING_OLD_CARD_FRONT_CHARS),
    backExcerpt: excerptOf(card.backText ?? '', SESSION_CARDING_OLD_CARD_BACK_CHARS),
  }
}

export { clip as clipSessionCardingText }
