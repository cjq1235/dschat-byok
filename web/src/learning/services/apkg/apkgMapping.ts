/**
 * apkg 纯映射层（ADR-004 / spec §3.1 / 执行计划 §6 #3、§12.1）。
 *
 * `FlashCard[]` → 组装层可消费的 ApkgNoteInput[]。本模块不碰 DOM / 存储 / 引擎，
 * 不直接读 `Date.now()`：序位、时间基准由调用方/组装层传入。
 *
 * R3 口径（new 态 MVP）：
 * - 过滤 `deletedAt == null && status !== 'candidate'`（suspended / orphan 照常导出，调度分形留 R5）；
 * - 全部按 new 态写入：`type=0, queue=0, ivl=0, factor=2500, reps=0, lapses=0`，`due`=创建时序位；
 * - qa / diagram → Basic（Front/Back）；cloze → 官方标准 Cloze（Text/Back Extra，每槽一卡）；
 * - 含图卡（`images[]` 非空 / diagram 卡 / backBlocks 含 view 图）R3 按无图导出，计入 `skippedMediaCount`；
 * - 脱敏：`card.id / sessionId / messageId` 不进任何字段或标签；标签仅保留用户标签与 `deepchat:group:<id>`。
 */

import type { FlashCard } from '../../ports/cardPort.js'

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
}

/** 映射结果：笔记 + 被跳过的媒体计数（R3 无 media 通道）。 */
export interface ApkgMappingResult {
  notes: ApkgNoteInput[]
  skippedMediaCount: number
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

/** 卡片是否携带 R3 未带出的媒体（图片 / diagram 视图块）。 */
function hasSkippableMedia(card: FlashCard): boolean {
  if ((card.images ?? []).length > 0) {
    return true
  }
  if (card.kind === 'diagram') {
    return true
  }
  return card.backBlocks.some((block) => block.type === 'view' && Boolean(block.svg || block.src))
}

/**
 * 将 `==answer==` 显式标记转为 Anki `{{cN::answer}}`。
 * 返回 Cloze Text 与实际命中的槽位序号（0 基）；未在题面命中的槽位不生成卡。
 */
function buildClozeText(
  front: string,
  slots: readonly { answer: string }[]
): { text: string; ords: number[] } {
  let text = front
  const ords: number[] = []
  slots.forEach((slot, index) => {
    const answer = slot.answer.trim()
    if (!answer) {
      return
    }
    const explicit = `==${answer}==`
    if (text.includes(explicit)) {
      // 函数返回值替换：避免答案内 `$'`、`` $` ``、`$$`、`$n`、`$&` 被当替换模式解析（M2）。
      text = text.replace(explicit, () => `{{c${index + 1}::${answer}}}`)
      ords.push(index)
      return
    }
    // 关键词兜底槽：在纯题面中首次命中答案子串则包上挖空标记。
    const first = text.indexOf(answer)
    if (first >= 0) {
      text = `${text.slice(0, first)}{{c${index + 1}::${answer}}}${text.slice(first + answer.length)}`
      ords.push(index)
    }
  })
  return { text, ords }
}

/**
 * 映射入口。`cards` 为全量卡片（含候选/软删），过滤与媒体计数在此完成。
 * 纯函数：除入参外不读任何外部状态。
 *
 * R3 调度口径（N8，显式取舍）：eligible 集合内的 suspended / orphan / 已学过卡，
 * R3 一律统一写成 new 态（`type=0, queue=0`，由组装层落盘）；四队列分形、
 * suspended `queue=-1`、revlog 与复习进度迁移留 R5，本轮不实现。
 */
export function mapCardsToApkg(cards: readonly FlashCard[]): ApkgMappingResult {
  const notes: ApkgNoteInput[] = []
  let skippedMediaCount = 0

  // M1：过滤后先按 `createdAt` 升序做稳定排序，再依次分配 noteIndex / due 序位；
  // IDB `getAll()` 按随机 UUID 主键顺序返回，与成卡时序无关，不能依赖入参顺序。
  const eligible = [...cards]
    .filter((card) => card.deletedAt == null && card.status !== 'candidate')
    .sort((a, b) => a.createdAt - b.createdAt)

  for (const card of eligible) {
    const tags = collectTags(card)
    const sfld = stripHtml(card.front)

    if (hasSkippableMedia(card)) {
      skippedMediaCount += 1
    }

    if (card.kind === 'cloze') {
      const { text, ords } = buildClozeText(card.front, card.cloze.slots)
      // 槽位全部未命中时退化为 Basic 正面，避免生成无 cloze 标记的 Cloze 笔记。
      if (ords.length === 0) {
        notes.push({
          modelKind: 'qa',
          fields: [stripHtml(card.front), card.backText],
          sfld,
          tags,
          clozeSlotOrds: [0],
        })
        continue
      }
      notes.push({
        modelKind: 'cloze',
        fields: [text, card.backText],
        sfld,
        tags,
        clozeSlotOrds: ords,
      })
      continue
    }

    // qa / diagram 均落 Basic。
    notes.push({
      modelKind: 'qa',
      fields: [stripHtml(card.front), card.backText],
      sfld,
      tags,
      clozeSlotOrds: [0],
    })
  }

  return { notes, skippedMediaCount }
}
