/**
 * C1 / K1：SVG 教学图解入口可用性纯函数规则（ADR-004 纯函数可测，不碰 DOM / 网络 / 存储）。
 *
 * 分层方向：本文件只从 chat 层类型引入 `ReplyStatus` / `SvgJobStatus`，不反向依赖学习域规则模块；
 * 内容判定语义与 `eligibleForCard` manual 分支对齐，差异见方案 §3 C1.4。
 *
 * 判定口径（方案 §3 C1.1 / C1.4）：
 * 1. 在途 job（`generating` / `reviewing` / `revising`）禁用；`done` / `failed` 终态或无快照视为非在途；
 * 2. 消息 `pending` / `streaming` / `error` 一律禁用，不看内容；
 * 3. `done` / `stopped` 再看「可用回复内容」：非拒绝、非模板、非纯工具块、文本非空；
 * 4. 取消在途 job 的动作不受本入口禁用影响（卡片内取消按钮保持可点）。
 */

import type { ReplyStatus } from './types.js'
import type { SvgJobStatus } from './svgJobTypes.js'

/** 最小 job 快照结构；仅消费状态，不引入完整草稿字段。 */
export type SvgJobLike = { status: SvgJobStatus }

/** 入口判定入参；字段推导口径见方案 §3 C1.4。 */
export type SvgEntryInput = {
  status: ReplyStatus
  /** `getReplyText(message)` 拼接的文本块。 */
  text: string
  stopReason?: string | null
  /** `message.stopReason === 'refusal'`。 */
  isRefusal: boolean
  /** 块序列中存在 `isTemplate` 文本块。 */
  isTemplate: boolean
  /** 块序列仅剩工具调用 / 结果块，无有效 thinking / text / view 块。 */
  hasToolOnly: boolean
}

/** 在途三态谓词：`generating` / `reviewing` / `revising` 为在途；`done` / `failed` 为终态。 */
export function inFlightSvgJob(job?: SvgJobLike): boolean {
  return !!job && job.status !== 'done' && job.status !== 'failed'
}

/** 可用回复内容判定：非拒绝、非模板、非纯工具块、文本非空。 */
export function hasUsableSvgReply(input: SvgEntryInput): boolean {
  return (
    !input.isRefusal &&
    input.stopReason !== 'refusal' &&
    !input.isTemplate &&
    !input.hasToolOnly &&
    input.text.trim() !== ''
  )
}

/**
 * 总判定：非在途 + 已收尾（`done` / `stopped`）+ 有可用回复内容 → 可点。
 * `stopped` 只代表流已停止收尾，正文可能完整也可能为空 / 半句，故必须再看内容非空。
 */
export function canStartSvgJob(input: SvgEntryInput, job?: SvgJobLike): boolean {
  return (
    !inFlightSvgJob(job) &&
    (input.status === 'done' || input.status === 'stopped') &&
    hasUsableSvgReply(input)
  )
}
