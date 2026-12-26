import type { ClozeSlot } from '../ports/cardPort.js'
import { parseCloze } from './srs.js'

/**
 * 生成复习界面使用的挖空题面。
 * 隐藏时复用成卡解析规则；揭示时只移除显式标记，不重写卡片快照。
 */
export function formatClozeFront(front: string, slots: ClozeSlot[], revealed: boolean): string {
  const parsed = parseCloze(
    front,
    slots.map((slot) => slot.answer)
  )
  if (!parsed) {
    return front
  }
  if (!revealed) {
    return parsed.masked
  }

  let answer = front
  for (const slot of parsed.slots) {
    answer = answer.replace(`==${slot.answer}==`, slot.answer)
  }
  return answer
}
