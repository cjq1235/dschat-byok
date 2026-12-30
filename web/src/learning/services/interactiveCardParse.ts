/**
 * 对话成卡（F2 / R4）AI 候选输出解析器。纯函数，不访问存储 / 网络 / DOM，可在 Node 下单测。
 *
 * 解析口径（与 `cardAiComposer.parseCardAiOutput` 的严格口径一致，不复用显式拒绝数组的旧解析器）：
 *
 * 1. **整体拒绝（返回 `null`，零修补）**：原始文本为空 / 纯空白；`JSON.parse` 失败；
 *    顶层不是数组（wrapper 对象 `{cards:[...]}`、数字、`null`、字符串、布尔等一律拒绝）；
 *    带 Markdown 围栏、前后解释文字或其他非闭合 JSON 形态一律拒绝。
 * 2. **逐项校验（单项 invalid 跳过，不误杀其他合法项）**：元素必须是非数组对象；
 *    必须同时存在五个必填字段 `point` / `suggestedKind` / `draftFront` / `draftBack` / `quote`；
 *    - `point` / `draftFront` / `draftBack`：字符串，trim 后非空；
 *    - `quote`：字符串（允许空字符串，但字段必须存在）；
 *    - `suggestedKind`：必须 ∈ `'qa' | 'cloze' | 'diagram'`；
 *    - `draftBack` 为空字符串同样判该项 invalid。
 *    多余字段容忍忽略；缺字段 / 类型错 / 非法题型的元素被跳过，其余合法元素保留。
 * 3. **上限截断**：原始数组元素数 > 12 时 `truncated: true`，合法候选截断到前 12 条；
 *    （口径：先按原始数组长度判定 `truncated`，再逐项过滤并截取前 12 条，避免坏项挤占名额后误标未截断。）
 * 4. 长度上限裁剪（参考 `cardAiComposer` 的 1000 / 8000 口径；裁剪后仍合法，不拒绝）：
 *    point ≤ 200，draftFront ≤ 1000，draftBack ≤ 8000，quote ≤ 500。
 */

import type { CardKind } from '../ports/cardPort.js'
import type { InteractiveCandidate } from '../ports/interactiveComposer.js'

/** 单次分析返回：候选列表 + 是否触发 12 条上限截断。 */
export interface InteractiveParseResult {
  candidates: InteractiveCandidate[]
  truncated: boolean
}

/** 候选数硬上限（spec §3.2）。 */
export const INTERACTIVE_CARD_LIMIT = 12

const POINT_MAX_CHARS = 200
const FRONT_MAX_CHARS = 1_000
const BACK_MAX_CHARS = 8_000
const QUOTE_MAX_CHARS = 500

const VALID_KINDS: readonly CardKind[] = ['qa', 'cloze', 'diagram']

const clip = (value: unknown, max: number): string =>
  typeof value === 'string' ? value.trim().slice(0, max) : ''

const asRecord = (value: unknown): Record<string, unknown> | null =>
  value != null && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null

/**
 * 解析 AI 候选 JSON 数组。整体失败返回 `null`；单项 invalid 跳过该项。
 * 注意：与单卡 `parseCardAiOutput` 不同，本解析器**只收顶层 JSON 数组**。
 */
export function parseInteractiveCardOutput(text: string): InteractiveParseResult | null {
  if (typeof text !== 'string' || !text.trim()) {
    return null
  }
  let value: unknown
  try {
    value = JSON.parse(text)
  } catch {
    return null
  }
  if (!Array.isArray(value)) {
    return null
  }

  const truncated = value.length > INTERACTIVE_CARD_LIMIT
  const candidates: InteractiveCandidate[] = []
  for (const raw of value) {
    const item = asRecord(raw)
    if (!item) {
      continue
    }
    // 五个必填字段必须存在；quote 允许空字符串，但字段不能缺失 / 非字符串。
    if (!('point' in item) || !('suggestedKind' in item) || !('draftFront' in item) ||
        !('draftBack' in item) || !('quote' in item)) {
      continue
    }
    const point = clip(item.point, POINT_MAX_CHARS)
    const draftFront = clip(item.draftFront, FRONT_MAX_CHARS)
    const draftBack = clip(item.draftBack, BACK_MAX_CHARS)
    if (!point || !draftFront || !draftBack) {
      continue
    }
    if (typeof item.quote !== 'string') {
      continue
    }
    const suggestedKind = item.suggestedKind as CardKind
    if (!VALID_KINDS.includes(suggestedKind)) {
      continue
    }
    candidates.push({
      point,
      suggestedKind,
      draftFront,
      draftBack,
      quote: clip(item.quote, QUOTE_MAX_CHARS),
    })
    if (candidates.length === INTERACTIVE_CARD_LIMIT) {
      break
    }
  }
  return { candidates, truncated }
}
