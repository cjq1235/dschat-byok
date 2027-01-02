/**
 * SVG 后台任务模块级 store（§2.3 / §13.1）：任务与 AbortController 跨会话、跨组件挂载存活；
 * 组件卸载不 abort，切会话只退订；用户点「取消」或 App 销毁才 abort。草稿只存本模块内存，
 * 绝不写入消息持久化字段 / 正文 / backBlocks。
 *
 * 工厂 `createSvgJobStore` 接收端口 / 时钟 / 持久化回调，供 Node 单测注入假实现；
 * 模块级单例在浏览器侧接线真实 Provider 端口与 chatStore 落库。
 */

import { useSyncExternalStore } from 'react'
import { readSvgLoopConfig } from '../../learning/services/policySettings.js'
import { getPolicyKv } from '../../learning/storage/serviceRoot.js'
import type { SvgLoopConfig } from '../../learning/services/cardPolicy.js'
import type { SvgLayoutProbePort } from '../../learning/ports/svgLayoutProbe.js'
import { browserTimer, type TimerPort } from '../adapters/timer.js'
import { browserSvgLayoutProbe } from '../adapters/svgLayoutProbeBrowser.js'
import { setSvgIllustration, useChatStore } from './store.js'
import type { SvgFailInfo, SvgIllustration } from './types.js'
import { createSvgPipeline, type SvgPipelineContext } from './svgPipeline.js'
import { browserSvgGenerator, browserSvgReviewer, type SvgGeneratorPort, type SvgReviewerPort } from './svgPorts.js'
import {
  SVG_MACHINE_POOL_MAX,
  type SvgFailReason,
  type SvgJob,
  type SvgJobSnapshot,
} from './svgJobTypes.js'

export interface SvgStoreDeps {
  timer: TimerPort
  generator: SvgGeneratorPort
  reviewer: SvgReviewerPort
  probe: SvgLayoutProbePort
  readConfig: () => SvgLoopConfig
  /** 任务开始前该消息是否已有上一版 done 放行图（失败 / 超时保留旧版不动）。 */
  hasPriorDone: (sessionId: string, messageId: string) => boolean
  persistDone: (sessionId: string, messageId: string, illustration: SvgIllustration) => void
  persistFailed: (
    sessionId: string,
    messageId: string,
    hadPriorDone: boolean,
    failInfo?: SvgFailInfo
  ) => void
}

const toSnapshot = (job: SvgJob): SvgJobSnapshot => ({
  sessionId: job.sessionId,
  messageId: job.messageId,
  mode: job.mode,
  status: job.status,
  reason: job.reason,
  configSnapshot: job.configSnapshot,
  startedAt: job.startedAt,
  genAttempt: job.genAttempt,
  reviewAttemptForCurrentDraft: job.reviewAttemptForCurrentDraft,
  reviewPoolLeft: job.reviewPoolLeft,
  machinePoolLeft: job.machinePoolLeft,
  timeoutPoolLeft: job.timeoutPoolLeft,
  timeoutResetsUsed: job.timeoutResetsUsed,
  stageLabel: job.stageLabel,
  reviewMeta: job.reviewMeta,
  failInfo: job.failInfo,
  timedOut: job.timedOut,
  hasPriorDone: job.hasPriorDone,
  hasDraft: Boolean(job.draft),
})

export function createSvgJobStore(deps: SvgStoreDeps) {
  const jobs = new Map<string, SvgJob>()
  const contexts = new Map<string, SvgPipelineContext>()
  const listeners = new Set<() => void>()
  // useSyncExternalStore 要求 getSnapshot 返回引用稳定的快照；在缓存对象上就地复制字段，
  // 避免每次返回新对象导致 React 判定快照持续变化而触发无限渲染。
  const viewCache = new Map<string, SvgJobSnapshot>()

  const emit = () => {
    for (const listener of listeners) {
      listener()
    }
  }

  const getJob = (messageId: string): SvgJob | undefined => jobs.get(messageId)

  const start = (
    sessionId: string,
    messageId: string,
    mode: 'fresh' | 'continueReview',
    context: SvgPipelineContext
  ): void => {
    const existing = jobs.get(messageId)
    const priorDraft = existing?.draft
    if (existing) {
      existing.controller.abort()
      jobs.delete(messageId)
    }
    const config = deps.readConfig()
    const hadPriorDone = deps.hasPriorDone(sessionId, messageId)
    const job: SvgJob = {
      sessionId,
      messageId,
      mode: mode === 'continueReview' ? 'continueReview' : 'fresh',
      status: 'generating',
      configSnapshot: config,
      startedAt: deps.timer.now(),
      genAttempt: 1,
      reviewAttemptForCurrentDraft: 1,
      reviewPoolLeft: config.svgMaxLoopRounds,
      machinePoolLeft: SVG_MACHINE_POOL_MAX,
      timeoutPoolLeft: config.svgMaxTimeoutResetsTotal,
      timeoutResetsUsed: 0,
      stageLabel: 'generating',
      controller: new AbortController(),
      timedOut: false,
      hasPriorDone: hadPriorDone,
    }
    if (mode === 'continueReview' && priorDraft) {
      job.draft = priorDraft
      job.draftIssues = existing?.draftIssues
    }
    jobs.set(messageId, job)
    contexts.set(messageId, context)

    const pipeline = createSvgPipeline({
      timer: deps.timer,
      generator: deps.generator,
      reviewer: deps.reviewer,
      probe: deps.probe,
      onDone: (completedJob, svg) => {
        if (jobs.get(completedJob.messageId) === completedJob && !completedJob.controller.signal.aborted) {
          deps.persistDone(completedJob.sessionId, completedJob.messageId, {
            status: 'done',
            svg,
            generatedAt: completedJob.startedAt,
            reviewMeta: completedJob.reviewMeta,
          })
        }
        emit()
      },
      onFailed: (failedJob, reason: SvgFailReason) => {
        if (reason !== 'aborted' && jobs.get(failedJob.messageId) === failedJob && !failedJob.controller.signal.aborted) {
          deps.persistFailed(
            failedJob.sessionId,
            failedJob.messageId,
            failedJob.hasPriorDone,
            failedJob.failInfo
          )
        }
        emit()
      },
      onUpdate: (updatedJob) => {
        emit()
        void updatedJob
      },
    })
    void pipeline
      .run(job, context)
      .catch(() => {
        if (jobs.get(messageId) === job && !job.controller.signal.aborted) {
          job.status = 'failed'
          job.reason = 'provider_error'
          deps.persistFailed(job.sessionId, job.messageId, job.hasPriorDone)
        }
        emit()
      })
    emit()
  }

  const abort = (messageId: string): void => {
    const job = jobs.get(messageId)
    if (job && !job.controller.signal.aborted) {
      job.controller.abort()
    }
    emit()
  }

  const retryReviewKeepDraft = (messageId: string): void => {
    const job = jobs.get(messageId)
    const context = contexts.get(messageId)
    if (!job || !context || !job.draft) {
      return
    }
    start(job.sessionId, messageId, 'continueReview', context)
  }

  const discardAndRegenerate = (messageId: string): void => {
    const job = jobs.get(messageId)
    const context = contexts.get(messageId)
    if (!job || !context) {
      return
    }
    start(job.sessionId, messageId, 'fresh', context)
  }

  const removeJob = (messageId: string): void => {
    jobs.delete(messageId)
    contexts.delete(messageId)
    viewCache.delete(messageId)
    emit()
  }

  const subscribe = (listener: () => void): (() => void) => {
    listeners.add(listener)
    return () => {
      listeners.delete(listener)
    }
  }

  const snapshotEqual = (a: SvgJobSnapshot, b: SvgJobSnapshot): boolean =>
    a.status === b.status &&
    a.reason === b.reason &&
    a.startedAt === b.startedAt &&
    a.genAttempt === b.genAttempt &&
    a.reviewAttemptForCurrentDraft === b.reviewAttemptForCurrentDraft &&
    a.reviewPoolLeft === b.reviewPoolLeft &&
    a.machinePoolLeft === b.machinePoolLeft &&
    a.timeoutPoolLeft === b.timeoutPoolLeft &&
    a.timeoutResetsUsed === b.timeoutResetsUsed &&
    a.hasDraft === b.hasDraft &&
    a.stageLabel === b.stageLabel &&
    a.reviewMeta === b.reviewMeta &&
    a.failInfo === b.failInfo &&
    a.configSnapshot === b.configSnapshot

  const getSnapshot = (messageId: string): SvgJobSnapshot | undefined => {
    const job = jobs.get(messageId)
    if (!job) {
      viewCache.delete(messageId)
      return undefined
    }
    const fresh = toSnapshot(job)
    const prev = viewCache.get(messageId)
    if (prev && snapshotEqual(prev, fresh)) {
      return prev
    }
    viewCache.set(messageId, fresh)
    return fresh
  }

  const peekDebug = (messageId: string): { draft?: string; draftIssues?: string[]; draftFixHints?: string } => {
    const job = jobs.get(messageId)
    return job ? { draft: job.draft, draftIssues: job.draftIssues, draftFixHints: job.draftFixHints } : {}
  }

  return {
    start,
    abort,
    retryReviewKeepDraft,
    discardAndRegenerate,
    removeJob,
    subscribe,
    getSnapshot,
    getJob,
    peekDebug,
  }
}

/**
 * 浏览器侧单例：真实 Provider 端口 + chatStore 落库。
 * `configureTesting` 仅用于无头探针内部依赖注入：在归一化后的配置上覆写小超时，
 * 不放宽用户 UI 区间、不落盘、不影响真实通道；生产路径不调用（§13.7.8）。
 */
let testConfigOverride: Partial<SvgLoopConfig> | null = null

const baseStore = createSvgJobStore({
  timer: browserTimer,
  generator: browserSvgGenerator,
  reviewer: browserSvgReviewer,
  probe: browserSvgLayoutProbe,
  readConfig: () => {
    const base = readSvgLoopConfig(getPolicyKv())
    return testConfigOverride ? { ...base, ...testConfigOverride } : base
  },
  hasPriorDone: (sessionId, messageId) => {
    const session = useChatStore.getState().sessionCache[sessionId]
    const message = session?.messages.find((item) => item.id === messageId)
    return message?.role === 'assistant' && message.svgIllustration?.status === 'done'
  },
  persistDone: (sessionId, messageId, illustration) => setSvgIllustration(sessionId, messageId, illustration),
  persistFailed: (sessionId, messageId, hadPriorDone, failInfo) => {
    if (hadPriorDone) {
      return
    }
    setSvgIllustration(sessionId, messageId, {
      status: 'failed',
      generatedAt: Date.now(),
      ...(failInfo ? { failInfo } : {}),
    })
  },
})

/** 测试配置覆写（仅无头探针）：传入 null 恢复读取本地配置。 */
const svgJobStore = {
  ...baseStore,
  configureTesting: (partial: Partial<SvgLoopConfig> | null) => {
    testConfigOverride = partial ? { ...(testConfigOverride ?? {}), ...partial } : null
  },
}

export type SvgJobStore = typeof svgJobStore

// 无头探针访问入口（内部测试接缝，不进入生产业务逻辑）。
// 仅当 URL 带 `?svgE2e=1` 或 sessionStorage 显式标记 `svgE2e=1` 时才挂出，
// 生产普通加载不暴露注入口，避免页面内任意脚本调用 configureTesting。
const exposeTestSeam =
  typeof window !== 'undefined' &&
  (window.location.search.includes('svgE2e=1') ||
    window.sessionStorage.getItem('svgE2e') === '1')
if (exposeTestSeam) {
  ;(window as unknown as Record<string, unknown>).__svgJobs = svgJobStore
}

/** 订阅某条消息的 SVG 任务快照（不含草稿源码）。 */
export function useSvgJob(messageId: string): SvgJobSnapshot | undefined {
  return useSyncExternalStore(
    svgJobStore.subscribe,
    () => svgJobStore.getSnapshot(messageId)
  )
}

export const svgJobs = svgJobStore
