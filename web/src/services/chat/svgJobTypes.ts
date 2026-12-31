/**
 * SVG 后台任务共享类型（§13.1 / §13.7.5）。
 * 草稿 SVG 只存在于任务内存，绝不写入消息持久化字段、正文或 backBlocks。
 */

import type { SvgLoopConfig } from '../../learning/services/cardPolicy.js'
import type { SvgFailInfo } from './types.js'

/** 固定机器修正池上限（解析 / 机器审查 / 布局探测失败专用，不加用户设置项）。 */
export const SVG_MACHINE_POOL_MAX = 3

/** 任务在途状态；done / failed 为终态（aborted 不算 failed）。 */
export type SvgJobStatus = 'generating' | 'reviewing' | 'revising' | 'done' | 'failed'

/**
 * 失败 / 终止原因码（§13.7.5 映射表 + 非超时错误桶）。
 * - `stage_timeout`：看门狗卡死 / 生成阶段到点 / 超时开关关闭 / 生成侧超时池耗尽；
 * - `timeout_total`：全局墙钟硬顶到点；
 * - `review_rejected_exhausted`：AI 审查修订池耗尽；
 * - `machine_rejected_exhausted`：机器修正池耗尽（解析 / 机器硬审查 / 布局探测失败）；
 * - `review_timeout_exhausted`：审查侧超时池耗尽；
 * - `aborted`：用户主动取消 / App 销毁（不算 failed）；
 * - `provider_error`：非超时错误（HTTP 4xx/5xx、网络错误、SSE 非超时异常、审查 JSON 非法），零自动重试。
 */
export type SvgFailReason =
  | 'stage_timeout'
  | 'timeout_total'
  | 'review_rejected_exhausted'
  | 'machine_rejected_exhausted'
  | 'review_timeout_exhausted'
  | 'aborted'
  | 'provider_error'

export type SvgReviewMeta = { attempts: number; score?: number }

/** 任务内存态（不持久化草稿；done 结果经 chatStore 落库）。 */
export interface SvgJob {
  sessionId: string
  messageId: string
  /** fresh = 全新任务；continueReview = 保留草稿只重审（手动按钮触发）。 */
  mode: 'fresh' | 'continueReview'
  status: SvgJobStatus
  reason?: SvgFailReason
  /** 启动时读取的配置快照；运行中改设置不影响在途任务（§13.7.1）。 */
  configSnapshot: SvgLoopConfig
  startedAt: number
  /** 第几次发起生成调用（超时重发与打回重画都递增）。 */
  genAttempt: number
  /** 同一草稿的第几次审查调用；草稿重画后重置为 1。 */
  reviewAttemptForCurrentDraft: number
  /** 审查修订池余量（仅 AI 审查打回扣减）。 */
  reviewPoolLeft: number
  /** 机器修正池余量（解析 / 机器审查 / 布局探测失败扣减）。 */
  machinePoolLeft: number
  /** 超时重置池余量。 */
  timeoutPoolLeft: number
  /** 已使用的超时重置次数（UI 展示）。 */
  timeoutResetsUsed: number
  /** 当前阶段文案（供 UI 进度展示）。 */
  stageLabel: string
  /** 内存草稿（绝不落库）。 */
  draft?: string
  draftIssues?: string[]
  draftFixHints?: string
  reviewMeta?: SvgReviewMeta
  failInfo?: SvgFailInfo
  controller: AbortController
  /** 本次阶段是否因超时中止（区分用户取消与超时）。 */
  timedOut: boolean
  /** 任务开始前是否已有上一版 done 放行图（失败 / 超时保留旧版不动）。 */
  hasPriorDone: boolean
}

/** 对外暴露的只读快照（不含草稿 SVG 源码）。 */
export type SvgJobSnapshot = Omit<SvgJob, 'controller' | 'draft' | 'draftIssues'> & {
  hasDraft: boolean
}
