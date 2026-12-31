/**
 * 模式 A 连续卡组严格状态机（方案 §8.1–8.5 / D2）。纯函数；判定与迁移规则见
 * docs/architecture.md §2.2.1 与 docs/decisions.md ADR-008 决策6 / ADR-010。
 */

import type {
  CardGroup,
  FlashCard,
  GroupState,
  Rating,
} from '../ports/cardPort.js'
import { groupInterval, schedule, WINDOW_MS, type SrsCardResult } from './srs.js'
import { MAX_GROUP_SIZE } from './cardPolicy.js'

export type RoundOutcome = 'passed' | 'failed'

export interface RoundVerdict {
  outcome: RoundOutcome
  failedIds: string[]
  passedIds: string[]
  /** 排除出本轮计数的卡：孤儿 / 暂停 / 软删 / 候选 / 缺失。 */
  excludedIds: string[]
  /** 组登记了但当前记录缺失的卡。 */
  missingIds: string[]
  note: string
}

/** 本轮参与判定的 active 卡：未软删、非孤儿、非暂停、非待确认候选。 */
export function activeCards(group: CardGroup, cards: FlashCard[]): FlashCard[] {
  const ids = new Set(group.cardIds)
  return cards.filter(
    (c) =>
      ids.has(c.id) &&
      c.deletedAt == null &&
      !c.orphan &&
      c.status !== 'suspended' &&
      c.status !== 'candidate'
  )
}

/** 组登记了但本次传入记录中缺失的卡 ID。 */
export function missingCardIds(group: CardGroup, cards: FlashCard[]): string[] {
  const present = new Set(cards.map((c) => c.id))
  return group.cardIds.filter((id) => !present.has(id))
}

/** 超大组判定：超过软上限 30 提示手动拆分，不静默截断。 */
export function isOversized(cardCount: number, limit: number = MAX_GROUP_SIZE): boolean {
  return cardCount > limit
}

/** 是否到 96h 封口时点。 */
export function shouldSeal(group: CardGroup, now: number): boolean {
  return !group.sealed && now - group.firstAt > WINDOW_MS
}

/** 状态迁移合法性；非法迁移返回 false（调用方不得落库）。规则见 docs/architecture.md §2.2.1。 */
export function canTransition(from: GroupState, to: GroupState): boolean {
  switch (from) {
    case 'building':
      return to === 'reviewing' || to === 'suspended' || to === 'archived'
    case 'reviewing':
      return to === 'passed' || to === 'failed' || to === 'suspended'
    case 'failed':
      return to === 'reviewing' || to === 'suspended' || to === 'archived'
    case 'passed':
      return to === 'reviewing' || to === 'archived'
    case 'suspended':
      return to === 'reviewing' || to === 'archived'
    case 'archived':
      return false
  }
}

/**
 * 一轮组判定。ratings 缺项视为未答；缺卡时不允许自动 passed（规则见 docs/architecture.md §2.2.1）。
 */
export function evaluateRound(
  group: CardGroup,
  cards: FlashCard[],
  ratings: Readonly<Record<string, Rating>>
): RoundVerdict {
  const missing = missingCardIds(group, cards)
  const active = activeCards(group, cards)
  const excluded = cards.filter((c) => !active.some((a) => a.id === c.id)).map((c) => c.id)

  const failedIds: string[] = []
  const passedIds: string[] = []
  const unanswered: string[] = []

  for (const card of active) {
    const rating = ratings[card.id]
    if (!rating) {
      unanswered.push(card.id)
      failedIds.push(card.id)
      continue
    }
    if (rating === 'again' || rating === 'hard') {
      failedIds.push(card.id)
    } else {
      passedIds.push(card.id)
    }
  }

  let outcome: RoundOutcome = failedIds.length > 0 ? 'failed' : 'passed'
  let note =
    unanswered.length > 0
      ? `存在未答卡片 ${unanswered.length} 张，整组重排`
      : outcome === 'failed'
        ? '组内有 again / hard 卡片，整组重排'
        : '全部 active 卡评分 ≥ good'

  if (missing.length > 0) {
    outcome = 'failed'
    note = `组内缺失卡片 ${missing.length} 张，不得自动 passed；${note}`
  }

  return {
    outcome,
    failedIds: [...new Set(failedIds)],
    passedIds,
    excludedIds: [...new Set([...excluded, ...missing])],
    missingIds: missing,
    note,
  }
}

export interface ApplyResult {
  group: CardGroup
  updatedCards: FlashCard[]
}

/**
 * 落一轮判定结果（纯函数）：
 *  - passed：整组进入 passed，active 卡按组间隔靠拢；
 *  - failed：整组 failed、failedRounds +1，active 卡按本轮 again / hard 档位重排置顶，随后回到 reviewing；
 *    未答卡按 again 处理。
 * 单卡不在本函数内被悄悄推进；候选等非 active 卡原样保留；模式 B 独立卡走单卡调度。
 */
export function applyRoundResult(
  group: CardGroup,
  cards: FlashCard[],
  verdict: RoundVerdict,
  ratings: Readonly<Record<string, Rating>>,
  now: number,
  gInterval?: number | null
): ApplyResult {
  const active = activeCards(group, cards)
  // 默认组主间隔只统计 active 卡（排除软删/孤儿/暂停/候选），避免非 active 卡拉偏中位数。
  const resolvedGroupInterval = gInterval === undefined ? groupInterval(active) : gInterval
  const updatedCards = cards.map((card) => {
    if (!active.some((a) => a.id === card.id)) {return card}

    if (verdict.outcome === 'passed') {
      const scheduled = schedule(card, 'good', now, resolvedGroupInterval)
      return { ...card, ...scheduled } as FlashCard
    }

    // 失败卡：沿用本轮评分档位；未答 / 缺评分按 again 重排置顶。
    const failedRating: Rating = ratings[card.id] === 'hard' ? 'hard' : 'again'
    const scheduled = schedule(card, failedRating, now, resolvedGroupInterval)
    return { ...card, ...scheduled } as FlashCard
  })

  const nextGroup: CardGroup = {
    ...group,
    updatedAt: now,
    failedRounds: verdict.outcome === 'failed' ? group.failedRounds + 1 : group.failedRounds,
    state:
      verdict.outcome === 'passed'
        ? 'passed'
        : canTransition(group.state, 'failed')
          ? 'failed'
          : group.state,
  }

  // 失败重排后整组回到 reviewing 待下一轮；passed 后按组间隔再开下一轮。
  if (verdict.outcome === 'failed') {
    nextGroup.state = 'reviewing'
  }

  return { group: nextGroup, updatedCards }
}

/** 封口：96h 到点或手动封口，building → reviewing。 */
export function sealGroup(group: CardGroup, now: number): CardGroup {
  return {
    ...group,
    sealed: true,
    state: group.state === 'building' ? 'reviewing' : group.state,
    updatedAt: now,
  }
}

/** 合并单卡调度结果（供模式 B 与单卡复习复用；模式 A 组判定不走这里）。 */
export function scheduleSingle(
  card: FlashCard,
  rating: Rating,
  now: number,
  gInterval: number | null
): FlashCard {
  const scheduled: SrsCardResult = schedule(card, rating, now, gInterval)
  return { ...card, ...scheduled } as FlashCard
}
