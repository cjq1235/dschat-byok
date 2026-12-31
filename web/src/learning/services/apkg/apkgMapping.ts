/**
 * apkg 纯映射层（ADR-004 / spec §3.1 / 执行计划 §8 #1、#2、§12.1）。
 *
 * `FlashCard[]` → 组装层可消费的 ApkgNoteInput[]。本模块不碰 DOM / 存储 / 引擎，
 * 不直接读 `Date.now()`：序位、时间基准由调用方传入。
 *
 * R5 口径：
 * - 过滤 `deletedAt == null && status !== 'candidate'`（suspended / orphan 照常导出，orphan 不加额外标记）；
 * - 四队列调度 + revlog 映射见 `apkgSchedule.ts`；媒体规划见 `apkgMedia.ts`；
 * - qa / diagram → Basic（Front/Back）；cloze → 官方标准 Cloze（Text/Back Extra，每槽一卡）；
 * - 脱敏：`card.id / sessionId / messageId` 不进任何字段或标签；标签仅保留用户标签与 `deepchat:group:<id>`。
 */

import type { FlashCard } from '../../ports/cardPort.js'
import {
  mapCardScheduling,
  mapRevlogEntries,
  type CardScheduling,
  type RevlogEntry,
} from './apkgSchedule.js'
import { planCardMedia, type ApkgMediaRequest } from './apkgMedia.js'
import { sanitizeAnkiBackField } from './apkgBackSanitize.js'

/** 模型类型：与组装层 col.models 常量对应。 */
export type ApkgModelKind = 'qa' | 'cloze'

/** 单条笔记的映射结果（字段顺序固定：qa=[Front, Back]；cloze=[Text, Back Extra]）。 */
export interface ApkgNoteInput {
  modelKind: ApkgModelKind
  /** 字段数组；Anki `flds` 由组装层以 `\x1f` 连接。 */
  fields: string[]
  /** 排序字段纯文本（去 HTML 标签后的 front）。 */
  sfld: string
  /** 归一后的标签（不含内部 ID）。 */
  tags: string[]
  /** cloze 槽位序号（0 基）；qa/diagram 恒为 `[0]`，每个槽位在组装层生成一张卡。 */
  clozeSlotOrds: number[]
  /** 四队列调度字段（该笔记下所有卡共享）。 */
  scheduling: CardScheduling
  /** history 映射出的 revlog 行（cid / did / id 由组装层回填）。 */
  revlog: RevlogEntry[]
  /** 媒体请求（图片 / SVG）；Blob 解析与去重收口在 store / 组装层。 */
  media: ApkgMediaRequest[]
}

/** 映射结果：笔记 + 已规划媒体请求条数（实际入包数 / 降级数由组装层统计）。 */
export interface ApkgMappingResult {
  notes: ApkgNoteInput[]
  mediaRequestsCount: number
}

/** 组 id 合法字符；其余字符一律归一为 `_`（§3.3，仅用于 `deepchat:group:<id>`）。 */
const GROUP_ID_SAFE = /[^A-Za-z0-9_:-]/g

/** 用户标签：去空白，空白折叠为 `_`，保留 Unicode 文字（不破坏中文等标签内容）。 */
function normalizeUserTag(tag: string): string | null {
  const normalized = tag.trim().replace(/\s+/g, '_')
  return normalized.length > 0 ? normalized : null
}

/** 组降级标签：id 按严格字符集归一（§3.3）。 */
function normalizeGroupTag(groupId: string): string {
  return `deepchat:group:${groupId.trim().replace(GROUP_ID_SAFE, '_')}`
}

/** 收集卡片标签：用户标签 + 组降级标签 `deepchat:group:<id>`。 */
function collectTags(card: FlashCard): string[] {
  const tags: string[] = []
  for (const tag of card.tags ?? []) {
    const normalized = normalizeUserTag(tag)
    if (normalized) {
      tags.push(normalized)
    }
  }
  if (card.groupId) {
    tags.push(normalizeGroupTag(card.groupId))
  }
  // 去重保序。
  return [...new Set(tags)]
}

/** 去 HTML 标签纯文本（sfld 用；不做完整实体解码，仅折叠空白）。 */
function stripHtml(text: string): string {
  return text
    .replace(/<[^>]*>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

/**
 * C5：Anki 字段 HTML 分级转义纯函数。
 * 先转义 `&`，再 `<` / `>`；单次调用不二次转义（不产生 `&amp;lt;`）。
 * 仅作用于进入 `buildClozeText` 之前的纯文本片段；拼装后的 cloze 骨架 `{{cN::...}}` 不做全量替换。
 * backText 由 `sanitizeAnkiBackField`（apkgBackSanitize.ts，TD-032）在字段出口做白名单转义，
 * 不走本函数的全量转义（避免 `&amp;` 二次编码与破坏白名单标签）。
 */
export function escapeAnkiField(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
}

/**
 * 将 `==answer==` 显式标记转为 Anki `{{cN::answer}}`（兜底槽按原文区间匹配）。
 * 在原始题面上选取互不重叠的区间后一次性拼装，杜绝嵌套 `{{cN::{{cM::...}}}}` 与落入 `==...==` 内部；
 * 未命中 / 重叠被挤掉的槽位不生成卡，`cN` 按命中顺序连续编号。
 */
function buildClozeText(
  front: string,
  slots: readonly { answer: string }[]
): { text: string; ords: number[] } {
  const explicitIntervals: Array<{ start: number; end: number }> = []
  for (const match of front.matchAll(/==[^=]{1,20}==/g)) {
    const start = match.index ?? 0
    explicitIntervals.push({ start, end: start + match[0].length })
  }
  const claimed: Array<{ start: number; end: number }> = []
  const overlapsClaimed = (start: number, end: number) =>
    claimed.some((r) => start < r.end && end > r.start)

  const picked: Array<{ start: number; end: number; answer: string }> = []
  for (const slot of slots) {
    const answer = slot.answer.trim()
    if (!answer) {
      continue
    }
    const explicit = `==${answer}==`
    let found: { start: number; end: number } | undefined
    let from = 0
    while (true) {
      const idx = front.indexOf(explicit, from)
      if (idx < 0) {
        break
      }
      const start = idx
      const end = idx + explicit.length
      const partialExplicitOverlap = explicitIntervals.some(
        (iv) => start < iv.end && end > iv.start && !(start === iv.start && end === iv.end)
      )
      if (!overlapsClaimed(start, end) && !partialExplicitOverlap) {
        found = { start, end }
        break
      }
      from = idx + 1
    }
    if (!found) {
      from = 0
      while (true) {
        const pos = front.indexOf(answer, from)
        if (pos < 0) {
          break
        }
        const start = pos
        const end = pos + answer.length
        const inExplicit = explicitIntervals.some((iv) => start < iv.end && end > iv.start)
        if (!overlapsClaimed(start, end) && !inExplicit) {
          found = { start, end }
          break
        }
        from = pos + 1
      }
    }
    if (found) {
      claimed.push(found)
      picked.push({ ...found, answer })
    }
  }

  if (picked.length === 0) {
    return { text: front, ords: [] }
  }
  const byPos = [...picked].sort((a, b) => a.start - b.start)
  const ords = picked.map((_, index) => index)
  const markerByRange = new Map<string, string>()
  picked.forEach((item, index) => {
    markerByRange.set(`${item.start}:${item.end}`, `{{c${index + 1}::${item.answer}}}`)
  })
  let text = ''
  let cursor = 0
  for (const range of byPos) {
    text += front.slice(cursor, range.start)
    text += markerByRange.get(`${range.start}:${range.end}`) ?? ''
    cursor = range.end
  }
  text += front.slice(cursor)
  return { text, ords }
}

/**
 * 映射入口。`cards` 为全量卡片（含候选 / 软删），过滤与媒体计数在此完成。
 * 纯函数：除入参外不读任何外部状态。
 *
 * @param cards 全量卡片
 * @param crtMs 与组装层 `col.crt` 相同的毫秒基准（review 相对偏移用；缺省取 Date.now() 仅供单测兜底）
 */
export function mapCardsToApkg(cards: readonly FlashCard[], crtMs: number = Date.now()): ApkgMappingResult {
  const notes: ApkgNoteInput[] = []
  let mediaRequestsCount = 0

  // M1：过滤后先按 `createdAt` 升序稳定排序（同 createdAt 用 id 兜底防随机抖动），
  // 再依次分配 noteIndex / due 序位；IDB `getAll()` 按随机 UUID 主键顺序返回，与成卡时序无关。
  const eligible = [...cards]
    .filter((card) => card.deletedAt == null && card.status !== 'candidate')
    .sort((a, b) => a.createdAt - b.createdAt || a.id.localeCompare(b.id))

  eligible.forEach((card, ordinal) => {
    const tags = collectTags(card)
    const sfld = stripHtml(card.front)
    // C5：front 经 stripHtml 后由 escapeAnkiField 分级转义；sfld 仍纯文本不转义。
    // TD-032：backText 经 sanitizeAnkiBackField 字段级白名单转义（只在 apkg 出口收口，
    // card.backText 存储值与指纹不变；composeFieldsWithAttachments 追加的 <img> 在映射之后，不经本函数）。
    const safeFront = escapeAnkiField(stripHtml(card.front))
    const safeBack = sanitizeAnkiBackField(card.backText)
    const scheduling = mapCardScheduling(card, ordinal, crtMs)
    const revlog = mapRevlogEntries(card)
    const media = planCardMedia(card)
    mediaRequestsCount += media.length

    if (card.kind === 'cloze') {
      // 转义先作用于进入 buildClozeText 之前的纯文本片段（front 纯文本 + 各槽位 answer），
      // 拼装后的 {{cN::answer}} 骨架字符不参与替换。
      const safeSlots = card.cloze.slots.map((slot) => ({
        ...slot,
        answer: escapeAnkiField(slot.answer),
      }))
      const { text, ords } = buildClozeText(safeFront, safeSlots)
      // 槽位全部未命中时退化为 Basic 正面，避免生成无 cloze 标记的 Cloze 笔记。
      if (ords.length === 0) {
        notes.push({
          modelKind: 'qa',
          fields: [safeFront, safeBack],
          sfld,
          tags,
          clozeSlotOrds: [0],
          scheduling,
          revlog,
          media,
        })
        return
      }
      notes.push({
        modelKind: 'cloze',
        fields: [text, safeBack],
        sfld,
        tags,
        clozeSlotOrds: ords,
        scheduling,
        revlog,
        media,
      })
      return
    }

    // qa / diagram 均落 Basic。
    notes.push({
      modelKind: 'qa',
      fields: [safeFront, safeBack],
      sfld,
      tags,
      clozeSlotOrds: [0],
      scheduling,
      revlog,
      media,
    })
  })

  return { notes, mediaRequestsCount }
}
