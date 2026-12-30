/**
 * SVG 后台流水线编排（§13.5 / §13.7）：生成 → 机器硬审查 → 布局探测 → AI 审查，
 * 全过才放行；草稿只在内存流转，不写库。双预算池、递增超时、全局墙钟与看门狗口径
 * 严格按 §13.7 v2。端口经依赖注入，Node 单测可用假时钟 / 假生成者 / 假审查者闭环。
 */

import {
  genTimeoutSec,
  reviewTimeoutSec,
  type SvgLoopConfig,
} from '../../learning/services/cardPolicy.js'
import { reviewSvgMarkup, reviewSvgSafetyMarkup } from '../../learning/services/svgReview.js'
import type { SvgLayoutProbePort } from '../../learning/ports/svgLayoutProbe.js'
import type { TimerPort } from '../adapters/timer.js'
import { parseSvgIllustration, type SvgReviewResult } from './svgPrompt.js'
import type { SvgFailReason, SvgJob } from './svgJobTypes.js'
import type { SvgGeneratorPort, SvgReviewerPort } from './svgPorts.js'

export interface SvgPipelineContext {
  question: string
  answer: string
  priorContext: string[]
}

export interface SvgPipelineDeps {
  timer: TimerPort
  generator: SvgGeneratorPort
  reviewer: SvgReviewerPort
  probe: SvgLayoutProbePort
  onDone: (job: SvgJob, svg: string) => void
  onFailed: (job: SvgJob, reason: SvgFailReason) => void
  /** 阶段/尝试轮次发生中间态变化时通知（用于 UI 实时刷新，区别于终态 onDone/onFailed）。 */
  onUpdate?: (job: SvgJob) => void
}

type StageResult<T> =
  | { kind: 'ok'; value: T }
  | { kind: 'aborted' }
  | { kind: 'timeout' }
  | { kind: 'error'; error: unknown }

/** 单阶段执行：看门狗 + 阶段总时长并行；区分用户取消与超时中止。 */
async function runStage<T>(
  job: SvgJob,
  stageMs: number,
  stallMs: number,
  timer: TimerPort,
  work: (signal: AbortSignal, onActivity: () => void) => Promise<T>
): Promise<StageResult<T>> {
  const stageController = new AbortController()
  const linkAbort = () => {
    if (job.controller.signal.aborted) {
      stageController.abort()
    }
  }
  job.controller.signal.addEventListener('abort', linkAbort)
  linkAbort()
  let stageTimedOut = false
  let watchdogHandle = 0
  let stageHandle = 0
  const onTimeout = () => {
    stageTimedOut = true
    stageController.abort()
  }
  const resetWatchdog = () => {
    if (watchdogHandle) {
      timer.clearTimeout(watchdogHandle)
    }
    watchdogHandle = timer.setTimeout(onTimeout, stallMs)
  }
  resetWatchdog()
  stageHandle = timer.setTimeout(onTimeout, stageMs)
  const abortResult = (): StageResult<T> => ({ kind: stageTimedOut ? 'timeout' : 'aborted' })
  try {
    if (stageController.signal.aborted) {
      return abortResult()
    }
    const value = await work(stageController.signal, resetWatchdog)
    if (stageController.signal.aborted) {
      return abortResult()
    }
    return { kind: 'ok', value }
  } catch (error) {
    if (stageController.signal.aborted) {
      if (stageTimedOut) {
        return { kind: 'timeout' }
      }
      return { kind: 'aborted' }
    }
    return { kind: 'error', error }
  } finally {
    job.controller.signal.removeEventListener('abort', linkAbort)
    timer.clearTimeout(watchdogHandle)
    timer.clearTimeout(stageHandle)
  }
}

const contextTextOf = (context: SvgPipelineContext): string =>
  [context.question, context.answer, ...context.priorContext].filter(Boolean).join('\n')

export function createSvgPipeline(deps: SvgPipelineDeps) {
  const fail = (job: SvgJob, reason: SvgFailReason) => {
    job.status = 'failed'
    job.reason = reason
    deps.onFailed(job, reason)
  }

  /** 审查打回：扣审查修订池；耗尽则 `review_rejected_exhausted`，否则准备下一轮重画。
   *  `continueReview` 手动保留草稿重审：不重画，打回即耗尽。 */
  const rejectFlow = (job: SvgJob, issues: string[], fixHints: string): boolean => {
    if (job.mode === 'continueReview') {
      job.draftIssues = issues
      job.draftFixHints = fixHints
      fail(job, 'review_rejected_exhausted')
      return false
    }
    job.reviewPoolLeft -= 1
    job.draftIssues = issues
    job.draftFixHints = fixHints
    if (job.reviewPoolLeft <= 0) {
      fail(job, 'review_rejected_exhausted')
      return false
    }
    job.genAttempt += 1
    job.reviewAttemptForCurrentDraft = 1
    deps.onUpdate?.(job)
    return true
  }

  /** 生成阶段超时重发：扣超时池；开关关或池耗尽 → `stage_timeout`。 */
  const handleGenTimeout = (job: SvgJob, cfg: SvgLoopConfig): boolean => {
    if (!cfg.svgTimeoutResetEnabled || job.timeoutPoolLeft <= 0) {
      fail(job, 'stage_timeout')
      return false
    }
    job.timeoutPoolLeft -= 1
    job.timeoutResetsUsed += 1
    job.genAttempt += 1
    deps.onUpdate?.(job)
    return true
  }

  /** 审查阶段超时重审：只重审不重画；开关关 → `stage_timeout`，池耗尽 → `review_timeout_exhausted`。 */
  const handleReviewTimeout = (job: SvgJob, cfg: SvgLoopConfig): boolean => {
    if (!cfg.svgTimeoutResetEnabled) {
      fail(job, 'stage_timeout')
      return false
    }
    if (job.timeoutPoolLeft <= 0) {
      fail(job, 'review_timeout_exhausted')
      return false
    }
    job.timeoutPoolLeft -= 1
    job.timeoutResetsUsed += 1
    job.reviewAttemptForCurrentDraft += 1
    deps.onUpdate?.(job)
    return true
  }

  const run = async (job: SvgJob, context: SvgPipelineContext): Promise<void> => {
    const cfg = job.configSnapshot
    let stage: 'gen' | 'review' = job.mode === 'continueReview' && job.draft ? 'review' : 'gen'
    for (;;) {
      if (job.controller.signal.aborted) {
        job.status = 'failed'
        job.reason = 'aborted'
        deps.onFailed(job, 'aborted')
        return
      }
      const remainingMs = cfg.svgMaxTotalDurationSec * 1000 - (deps.timer.now() - job.startedAt)
      if (remainingMs <= 0) {
        fail(job, 'timeout_total')
        return
      }

      let svg: string | undefined
      if (stage === 'gen') {
        // —— 生成阶段 ——
        job.status = 'generating'
        job.stageLabel = 'generating'
        deps.onUpdate?.(job)
        const genMs = Math.min(genTimeoutSec(cfg, job.genAttempt) * 1000, remainingMs)
        const genRes = await runStage(job, genMs, cfg.svgStreamStallTimeoutSec * 1000, deps.timer, (signal, onActivity) =>
          deps.generator.generate(
            context,
            job.draft,
            job.draftIssues ? { issues: job.draftIssues, fixHints: job.draftFixHints ?? '' } : undefined,
            signal,
            onActivity
          )
        )
        if (genRes.kind === 'aborted') {
          fail(job, 'aborted')
          return
        }
        if (genRes.kind === 'timeout') {
          // 生成超时：留在生成阶段重发（stage 不变）。
          if (!handleGenTimeout(job, cfg)) {
            return
          }
          continue
        }
        if (genRes.kind === 'error') {
          fail(job, 'provider_error')
          return
        }
        svg = parseSvgIllustration(genRes.value) as string
        if (!svg) {
          if (!rejectFlow(job, ['非完整闭合 SVG 或超过 256KB。'], '输出完整闭合、未超长的 SVG。')) {
            return
          }
          continue
        }
        // —— 机器硬审查：开循环跑 viewBox/比例审美项；关循环仅安全底线（§13.7.6）——
        const markup = cfg.svgReviewLoopEnabled ? reviewSvgMarkup(svg) : reviewSvgSafetyMarkup(svg)
        if (!markup.pass) {
          if (!rejectFlow(job, markup.issues, markup.fixHints)) {
            return
          }
          continue
        }
        job.draft = svg
        stage = 'review'
      } else {
        svg = job.draft
      }

      if (!svg) {
        fail(job, 'provider_error')
        return
      }

      if (cfg.svgReviewLoopEnabled) {
        // —— 离屏布局探测 ——
        const probeRes = await deps.probe.probe(svg)
        if (job.controller.signal.aborted) {
          fail(job, 'aborted')
          return
        }
        if (!probeRes.pass) {
          stage = 'gen'
          if (!rejectFlow(job, probeRes.issues, '按探测意见调整坐标 / 字号 / 布局。')) {
            return
          }
          continue
        }
        // —— AI 审查者 ——
        const remainingReviewMs = cfg.svgMaxTotalDurationSec * 1000 - (deps.timer.now() - job.startedAt)
        if (remainingReviewMs <= 0) {
          fail(job, 'timeout_total')
          return
        }
        job.status = 'reviewing'
        job.stageLabel = 'reviewing'
        deps.onUpdate?.(job)
        const reviewMs = Math.min(
          reviewTimeoutSec(cfg, job.reviewAttemptForCurrentDraft) * 1000,
          remainingReviewMs
        )
        const revRes = await runStage(job, reviewMs, cfg.svgStreamStallTimeoutSec * 1000, deps.timer, (signal, onActivity) =>
          deps.reviewer.review(contextTextOf(context), svg, job.draftIssues ?? [], signal, onActivity)
        )
        if (revRes.kind === 'aborted') {
          fail(job, 'aborted')
          return
        }
        if (revRes.kind === 'timeout') {
          // 审查超时：留在审查阶段只重审，不重画草稿。
          if (!handleReviewTimeout(job, cfg)) {
            return
          }
          continue
        }
        if (revRes.kind === 'error') {
          fail(job, 'provider_error')
          return
        }
        const review: SvgReviewResult | null = revRes.value
        if (!review) {
          // 审查器坏 JSON / 字段类型不符：非超时错误，零自动重试，不进修订池。
          fail(job, 'provider_error')
          return
        }
        job.reviewMeta = { attempts: job.reviewAttemptForCurrentDraft, score: review.score }
        if (!review.pass) {
          stage = 'gen'
          if (!rejectFlow(job, review.issues, review.fixHints)) {
            return
          }
          continue
        }
      } else {
        // 仅安全过滤：跳过布局探测与 AI 审查，不放行任何草稿 svg 之外的内容。
        job.reviewMeta = { attempts: 0 }
      }

      job.status = 'done'
      deps.onDone(job, svg)
      return
    }
  }

  return { run }
}
