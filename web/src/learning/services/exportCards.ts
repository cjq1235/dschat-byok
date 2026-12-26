/**
 * 三格式导出映射（方案 §11.4 / R4）：JSON / Markdown / Anki CSV。纯函数，不碰下载与剪贴板。
 * 导出只含卡面与快照，不含账号 / 密钥 / 请求头；附件原样不进文本导出。
 */

import type { FlashCard } from '../ports/cardPort.js'

export type ExportFormat = 'json' | 'markdown' | 'anki'

/** CSV 单元格转义：含逗号 / 引号 / 换行时加双引号，内部引号翻倍。 */
export function csvCell(value: unknown): string {
  const s = String(value ?? '')
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
}

/** JSON 导出结构：卡片快照数组 + 导出时间戳（ISO）。 */
export interface JsonExport {
  exportedAt: string
  cards: FlashCard[]
}

export function toJsonExport(cards: FlashCard[], now: number = Date.now()): JsonExport {
  return { exportedAt: new Date(now).toISOString(), cards }
}

/** Markdown：按组（groupId）分节，组内按 seq 排序。 */
export function toMarkdown(cards: FlashCard[], now: number = Date.now()): string {
  void now
  const groups = new Map<string | null, FlashCard[]>()
  for (const card of cards) {
    const list = groups.get(card.groupId) ?? []
    list.push(card)
    groups.set(card.groupId, list)
  }

  const lines: string[] = ['# 记忆卡片', '']
  for (const [groupId, list] of groups) {
    const sorted = [...list].sort((a, b) => a.seq - b.seq)
    const title = sorted[0]?.front || groupId || '对话组'
    if (groupId !== null) {lines.push(`## ${title}`, '')}
    for (const card of sorted) {
      lines.push(`**问：** ${card.front}`, '', `**答：** ${card.backText}`, '')
    }
  }
  return lines.join('\n')
}

/** Anki CSV：正面 / 背面 / 标签三列，不输出会被 Anki 当作笔记的表头；标签以空格连接。 */
export function toAnkiCsv(cards: FlashCard[]): string {
  const rows: string[][] = []
  for (const card of cards) {
    rows.push([card.front, card.backText, (card.tags ?? []).join(' ')])
  }
  return rows.map((row) => row.map(csvCell).join(',')).join('\n')
}

/** 统一导出入口；按格式返回文本，回收站卡片不进入用户导出。 */
export function exportCards(cards: FlashCard[], format: ExportFormat, now: number = Date.now()): string {
  const activeCards = cards.filter((card) => card.deletedAt == null)
  switch (format) {
    case 'json':
      return JSON.stringify(toJsonExport(activeCards, now), null, 2)
    case 'markdown':
      return toMarkdown(activeCards, now)
    case 'anki':
      return toAnkiCsv(activeCards)
  }
}
