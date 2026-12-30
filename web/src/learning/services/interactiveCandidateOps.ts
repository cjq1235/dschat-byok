/**
 * 对话成卡候选纯数组变换（R5 / spec §3.2 F2 增强：合并 / 拆分 / 换题型 / 多轮上下文）。
 *
 * 全部为纯函数，不碰存储 / 网络 / DOM，可在 Node 单测直接调用。面板在确认前仍只持有
 * 内存态候选；这些变换只改本地草稿，确认时仍走 `createDraftCards`（ADR-012 零写入纪律不变）。
 */

import type { CardKind } from '../ports/cardPort.js'
import { parseCloze } from './srs.js'
import { fnv1a32, normalizeFingerprintText } from './cardIdempotency.js'

/** 面板本地候选的纯草稿形态（与 React state 解耦，便于纯函数单测）。 */
export interface CandidateDraft {
  id: string
  point: string
  suggestedKind: CardKind
  draftFront: string
  draftBack: string
  quote: string
  selected: boolean
  discarded: boolean
}

/** 合并分隔符：正面 / 背面多段拼接用换行，保留可编辑文本。 */
const JOIN = '\n'

/** 去空白后非空字符串列表。 */
function nonEmpty(values: readonly string[]): string[] {
  return values.map((v) => v.trim()).filter(Boolean)
}

/** 勾选且未丢弃的候选才参与合并。 */
export function canMerge(list: readonly CandidateDraft[], ids: readonly string[]): boolean {
  const targets = list.filter((c) => ids.includes(c.id) && !c.discarded)
  return targets.length >= 2
}

/**
 * 合并所选候选为一条：以首个候选为基准，point 取首点概括，front/back 分段拼接，
 * quote 去重拼接；其余候选移除，合并项置于原首项位置，保持可编辑与勾选态。
 * 非法（不足 2 项）时原样返回。
 */
export function mergeCandidates(
  list: readonly CandidateDraft[],
  ids: readonly string[]
): CandidateDraft[] {
  if (!canMerge(list, ids)) {
    return [...list]
  }
  const targets = list.filter((c) => ids.includes(c.id) && !c.discarded)
  const [base, ...rest] = targets
  const fronts = nonEmpty([base.draftFront, ...rest.map((c) => c.draftFront)])
  const backs = nonEmpty([base.draftBack, ...rest.map((c) => c.draftBack)])
  const quotes = [...new Set(nonEmpty([base.quote, ...rest.map((c) => c.quote)]))]

  const merged: CandidateDraft = {
    ...base,
    point: base.point,
    draftFront: fronts.join(JOIN),
    draftBack: backs.join(JOIN),
    quote: quotes.join('；'),
    selected: true,
    discarded: false,
  }

  const mergedIds = new Set(targets.map((c) => c.id))
  const out: CandidateDraft[] = []
  let inserted = false
  for (const item of list) {
    if (mergedIds.has(item.id)) {
      if (!inserted) {
        out.push(merged)
        inserted = true
      }
      continue
    }
    out.push(item)
  }
  return out
}

/**
 * 拆分单条候选为 N 条子候选：每条继承原 quote / suggestedKind；
 * `parts` 为拆分后的正面草稿列表（背面沿用原背面，可在面板再编辑）。
 * 子候选 point 取对应正面首句概括；原候选原位替换。parts 为空时原样返回。
 */
export function splitCandidate(
  list: readonly CandidateDraft[],
  id: string,
  parts: readonly string[]
): CandidateDraft[] {
  const index = list.findIndex((c) => c.id === id)
  if (index < 0) {
    return [...list]
  }
  const source = list[index]
  const cleanParts = nonEmpty(parts)
  if (cleanParts.length === 0) {
    return [...list]
  }

  const children: CandidateDraft[] = cleanParts.map((front, i) => ({
    id: `${source.id}#${i}`,
    point: front.split(/[。？?\n]/).filter(Boolean)[0]?.trim() ?? front,
    suggestedKind: source.suggestedKind,
    draftFront: front,
    draftBack: source.draftBack,
    quote: source.quote,
    selected: true,
    discarded: false,
  }))

  return [...list.slice(0, index), ...children, ...list.slice(index + 1)]
}

/** 按 id 递归局部更新候选树：未命中分支保持引用不变；update 支持局部补丁或函数式更新。 */
export function patchCandidateTree<T extends { id: string; children: T[] }>(
  list: readonly T[],
  id: string,
  update: Partial<T> | ((item: T) => T)
): T[] {
  let changed = false
  const next = list.map((item) => {
    if (item.id === id) {
      changed = true
      return typeof update === 'function' ? (update as (item: T) => T)(item) : { ...item, ...update }
    }
    const children = patchCandidateTree(item.children, id, update)
    if (children !== item.children) {
      changed = true
      return { ...item, children }
    }
    return item
  })
  return changed ? next : (list as T[])
}

/**
 * 按 id 拆分候选树中的目标项：仅原位替换该目标为 `createItem` 产出的新项，
 * 其余顶层项及其 children / followUpHistory 引用原样保留；parts 全空白时原样返回。
 */
export function splitCandidateTree<T extends CandidateDraft>(
  list: readonly T[],
  id: string,
  parts: readonly string[],
  createItem: (front: string, index: number) => T
): T[] {
  const index = list.findIndex((c) => c.id === id)
  const cleanParts = nonEmpty(parts)
  if (index < 0 || cleanParts.length === 0) {
    return [...list]
  }
  const fresh = cleanParts.map((front, i) => createItem(front, i))
  return [...list.slice(0, index), ...fresh, ...list.slice(index + 1)]
}

/** 草稿幂等判别子：仅由规范化正面内容决定，与批次位置、本地随机 id、勾选顺序无关。 */
export function draftIdempotencyDiscriminator(front: string): string {
  return fnv1a32(normalizeFingerprintText(front))
}

/** 切换候选题型；diagram 无 SVG 内容时由入库层安全降级 qa，这里仅更新草稿题型。 */
export function switchKind(candidate: CandidateDraft, kind: CardKind): CandidateDraft {
  return { ...candidate, suggestedKind: kind }
}

/** 统计题面中可识别的挖空槽位数（显式 `==词==` 优先；无则按关键词兜底为空）。 */
export function previewClozeSlots(front: string): number {
  const parsed = parseCloze(front, [])
  return parsed ? parsed.slots.length : 0
}

/** 单轮追问记录（供多轮上下文累积与面板展示轮次计数）。 */
export interface FollowUpTurn {
  instruction: string
  /** 该轮 AI 返回的候选要点（摘要，用于下一轮上下文）。 */
  summary: string
}

/**
 * 累积追问历史：在既有轮次后追加一轮。用于把前轮追问指令与回答要点一并送入下一轮
 * composer 上下文，避免多轮追问丢失前序上下文。
 */
export function appendFollowUpTurn(history: readonly FollowUpTurn[], turn: FollowUpTurn): FollowUpTurn[] {
  return [...history, { instruction: turn.instruction.trim(), summary: turn.summary.trim() }]
}

/** 由追问历史拼出下一轮上下文文本（每轮一条，旧 → 新）。 */
export function followUpContextLines(history: readonly FollowUpTurn[]): string[] {
  return history.map((turn, i) => `第 ${i + 1} 轮追问：${turn.instruction}；要点：${turn.summary}`.trim())
}

/** 多轮追问硬上限（spec 未设单轮硬顶，这里取保守上限防止上下文失控）。 */
export const FOLLOW_UP_ROUND_LIMIT = 8
