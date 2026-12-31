/**
 * apkg 调度映射纯函数（R5 / spec §3.1 调度字段 / 执行计划 §8 #1、§12.2）。
 *
 * 本模块只做 `FlashCard` 调度字段 → Anki legacy1 `cards` / `revlog` 字段的确定性换算，
 * 不碰 DOM / 存储 / 引擎，不读 `Date.now()`（时间基准由调用方传入）。
 *
 * 精确转换公式（写入说明，审核对账口径）：
 *
 * 时间单位：本仓 `interval` / `due` / `history.interval` / `history.due` 均为 **epoch ms**；
 * `DAY = 24*3600*1000`。`col.crt` 由组装层写为 `Math.floor(crtMs/1000)`（秒）。
 *
 * 1. status → type / queue：
 *    - `new`        → type=0, queue=0
 *    - `learning`   → type=1, queue=1
 *    - `review`     → type=2, queue=2
 *    - `suspended`  → queue=-1；type 按底层队列推断（见下 `baseType`），保留原调度语义。
 *
 * 2. `baseType`（suspended 与历史 type 推断用）：`reps===0` → 0（new）；
 *    否则 `interval >= DAY` → 2（review），`interval < DAY` → 1（learning）。
 *
 * 3. `due` 按队列分形（spec §3.1 / 计划 §8 #1，对照官方 `import_anki_package` 源码）：
 *    - new：`due = index + 1`（`index` 为 createdAt 稳定升序后的 0 基序位）。
 *    - learning（含 suspended-learning）：`due = Math.floor(card.due / 1000)`（**Unix 秒**；
 *      官方 `queue=1` 的 due 是 `TimestampSecs` 约 1.8e9，写毫秒会超出 rusqlite i32 范围
 *      被 `row.get().ok().unwrap_or_default()` 静默归 0——即真机 A-16 `1798653712338→0` 根因）。
 *    - review：`due = Math.max(0, Math.floor((card.due - crtMs) / DAY))`（**自 collection 创建日
 *      `col.crt` 起的相对天数偏移**；`crtMs` 与写入 `col.crt` 的毫秒基准严格一致，避免边界 1ms 偏差；
 *      逾期 `dueMs < crtMs` clamp 到 0，不得出现负 due）。调用方传 `startOfLocalDay(nowMs)`
 *      使基准对齐本地 0 点，与官方 `days_elapsed` 口径边界误差最小。
 *    - suspended：沿用其底层 `baseType` 对应的 due 公式（new→序位 / learning→Unix 秒 / review→相对 crt 偏移）。
 *
 * 4. `ivl`（`cards.ivl`，天）：`intervalDays = Math.max(0, Math.round(intervalMs / DAY))`；
 *    review 卡再 `Math.max(1, intervalDays)`（复习卡至少 1 天）。learning / new 的亚日间隔
 *    四舍五入为 0 天。
 *
 * 5. `factor`：`ease * 1000` 千分比（下限 1000）；**从未评分的新卡（底层 type=NEW）写 0**
 *    对齐官方 `Card::default` / `schedule_as_new`（`ease_factor=0`）。
 *    `reps / lapses` 直译；`left=0`、`odue=0`、`odid=0`、`flags=0`、`data=''`。
 *
 * 6. revlog（每条 history 一行）：
 *    - `ease`：again→1, hard→2, good→3, easy→4（1–4 有效值）；
 *    - `usn=-1`（无同步）；`time=0`；
 *    - `type`：该条 `interval >= DAY` → 1（Review），否则 → 0（Learning）；
 *    - `ivl` / `lastIvl`：**正数=天、负数=秒**（官方 `IntervalKind::InSecs → -secs`，
 *      10 分钟学习步长 = `-600`）；`interval >= DAY` 写 `max(1, round(ms/DAY))` 天，
 *      亚日写 `-max(0, round(ms/1000))` 秒；`lastIvl` 首条无上一间隔写 0；
 *    - `factor`：沿用当前卡 ease 换算（history 未留存历史 ease）；
 *    - `id`：组装层用 `entry.at`（复习 epoch ms）作主键、冲突 `+1ms` 避让；
 *      `cid` 关联到该卡 `cards.id`；`did=DECK_ID`。
 */

import { DAY } from '../../services/srs.js'
import type { CardStatus, Rating } from '../../ports/cardPort.js'

/** 评分 → Anki 评分档位（1–4）。 */
export const RATING_EASE: Readonly<Record<Rating, number>> = {
  again: 1,
  hard: 2,
  good: 3,
  easy: 4,
}

/** Anki 卡片 type 常量。 */
export const CARD_TYPE_NEW = 0
export const CARD_TYPE_LEARNING = 1
export const CARD_TYPE_REVIEW = 2

/** Anki 卡片 queue 常量；挂起卡 queue=-1。 */
export const CARD_QUEUE_NEW = 0
export const CARD_QUEUE_LEARNING = 1
export const CARD_QUEUE_REVIEW = 2
export const CARD_QUEUE_SUSPENDED = -1

/** 调度输入（取自 FlashCard 的调度子集）。 */
export interface SchedulingInput {
  status: CardStatus
  interval: number
  ease: number
  due: number
  reps: number
  lapses: number
  createdAt: number
  history: { at: number; rating: Rating; interval: number; due: number }[]
}

/** 写入 `cards` 表的调度字段。 */
export interface CardScheduling {
  type: number
  queue: number
  due: number
  ivl: number
  factor: number
  reps: number
  lapses: number
  left: number
}

/** 写入 `revlog` 表的一行（cid / did / id 由组装层回填）。 */
export interface RevlogEntry {
  rating: Rating
  ease: number
  type: number
  ivl: number
  lastIvl: number
  factor: number
  at: number
}

/** interval ms → 天（四舍五入，下限 0）；`cards.ivl` 用。 */
export function intervalToDays(intervalMs: number): number {
  const ms = Number.isFinite(intervalMs) ? intervalMs : 0
  return Math.max(0, Math.round(ms / DAY))
}

/**
 * interval ms → revlog `ivl` / `lastIvl` 编码（官方 `IntervalKind`）：
 * `>= DAY` 写正天数（下限 1），亚日写**负秒**（10 分钟 → `-600`）；0 / 非有限 → 0。
 */
export function intervalToRevlogIvl(intervalMs: number): number {
  const ms = Number.isFinite(intervalMs) ? intervalMs : 0
  if (ms >= DAY) {
    return Math.max(1, Math.round(ms / DAY))
  }
  const secs = Math.max(0, Math.round(ms / 1000))
  return secs > 0 ? -secs : 0
}

/** 导出基准：本地 0 点（epoch ms）。`col.crt` 与 review `due` 相对偏移同源，消除时刻边界误差。 */
export function startOfLocalDay(ms: number): number {
  const date = new Date(Number.isFinite(ms) ? ms : 0)
  date.setHours(0, 0, 0, 0)
  return date.getTime()
}

/** 由 reps / interval 推断底层 type（suspended 保留原队列语义用）。 */
export function baseType(card: SchedulingInput): number {
  if (card.reps > 0) {
    return card.interval >= DAY ? CARD_TYPE_REVIEW : CARD_TYPE_LEARNING
  }
  return CARD_TYPE_NEW
}

/** 计算 factor（Anki 难度 ×1000，下限 1000）。 */
export function factorOf(ease: number): number {
  const safe = Number.isFinite(ease) && ease > 0 ? ease : 2.5
  return Math.max(1000, Math.round(safe * 1000))
}

/**
 * 计算一张卡的调度字段。
 * @param card 调度子集
 * @param ordinal 0 基 new 序位（仅 new / 作为新卡兜底的 suspended 使用）
 * @param crtMs 与组装层写入 `col.crt` 相同的毫秒基准（review / suspended-review 相对偏移用）
 */
export function mapCardScheduling(card: SchedulingInput, ordinal: number, crtMs: number): CardScheduling {
  const reps = card.reps ?? 0
  const lapses = card.lapses ?? 0
  const underlying = baseType(card)
  // 从未评分的新卡（底层 type=NEW）factor 写 0，对齐官方 Card::default / schedule_as_new。
  const factor = underlying === CARD_TYPE_NEW ? 0 : factorOf(card.ease)

  let type: number
  let queue: number
  let due: number
  let ivl: number

  switch (card.status) {
    case 'learning':
      type = CARD_TYPE_LEARNING
      queue = CARD_QUEUE_LEARNING
      // 官方 queue=1 的 due 是 Unix 秒（TimestampSecs）；写毫秒会超 i32 被静默归 0。
      due = Number.isFinite(card.due) ? Math.floor(card.due / 1000) : 0
      ivl = intervalToDays(card.interval)
      break
    case 'review':
      type = CARD_TYPE_REVIEW
      queue = CARD_QUEUE_REVIEW
      due = Math.max(0, Math.floor((card.due - crtMs) / DAY))
      ivl = Math.max(1, intervalToDays(card.interval))
      break
    case 'suspended':
      type = underlying
      queue = CARD_QUEUE_SUSPENDED
      if (underlying === CARD_TYPE_REVIEW) {
        due = Math.max(0, Math.floor((card.due - crtMs) / DAY))
        ivl = Math.max(1, intervalToDays(card.interval))
      } else if (underlying === CARD_TYPE_LEARNING) {
        due = Number.isFinite(card.due) ? Math.floor(card.due / 1000) : 0
        ivl = intervalToDays(card.interval)
      } else {
        due = ordinal + 1
        ivl = 0
      }
      break
    case 'new':
    case 'candidate':
    default:
      type = CARD_TYPE_NEW
      queue = CARD_QUEUE_NEW
      due = ordinal + 1
      ivl = 0
      break
  }

  return { type, queue, due, ivl, factor, reps, lapses, left: 0 }
}

/**
 * 把 history 映射为 revlog 行。无 history 返回空数组（new / 未学过卡不写 revlog）。
 * 注意：revlog.type 枚举与 cards.type 不同——Anki revlog：0=Learning，1=Review。
 */
export function mapRevlogEntries(card: SchedulingInput): RevlogEntry[] {
  const factor = factorOf(card.ease)
  let prevInterval = 0
  return (card.history ?? []).map((entry) => {
    const ease = RATING_EASE[entry.rating] ?? 3
    // revlog type：亚日间隔判为 Learning(0)，跨天判为 Review(1)。
    const type = entry.interval >= DAY ? 1 : 0
    const ivl = intervalToRevlogIvl(entry.interval)
    const lastIvl = intervalToRevlogIvl(prevInterval)
    prevInterval = entry.interval
    return {
      rating: entry.rating,
      ease,
      type,
      ivl,
      lastIvl,
      factor,
      at: Number.isFinite(entry.at) ? entry.at : 0,
    }
  })
}
