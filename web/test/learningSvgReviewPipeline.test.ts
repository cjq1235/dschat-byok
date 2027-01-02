import test from 'node:test'
import assert from 'node:assert/strict'
import { defaultSvgLoopConfig, normalizeSvgLoopConfig, type SvgLoopConfig } from '../src/learning/services/cardPolicy.js'
import type { SvgLayoutProbeResult, SvgLayoutProbePort } from '../src/learning/ports/svgLayoutProbe.js'
import type { TimerPort } from '../src/services/adapters/timer.js'
import { createSvgPipeline, type SvgPipelineContext } from '../src/services/chat/svgPipeline.js'
import type { SvgJob } from '../src/services/chat/svgJobTypes.js'
import { SVG_MACHINE_POOL_MAX } from '../src/services/chat/svgJobTypes.js'
import type { SvgGeneratorPort, SvgReviewerPort } from '../src/services/chat/svgPorts.js'
import type { SvgReviewResult } from '../src/learning/services/svgPrompt.js'

const GOOD_SVG =
  '<svg viewBox="0 0 600 400" xmlns="http://www.w3.org/2000/svg"><rect x="10" y="10" width="200" height="120" fill="#3b82f6"/><text x="20" y="60" font-size="24">教学图解</text></svg>'
const SCRIPT_SVG =
  '<svg viewBox="0 0 600 400"><script>alert(1)</script><text x="20" y="60" font-size="24">x</text></svg>'
const EXTERNAL_IMAGE_SVG =
  '<svg viewBox="0 0 600 400"><image href="https://example.com/a.png" x="10" y="10" width="100" height="100"/></svg>'

const context: SvgPipelineContext = { question: '测试问题', answer: '测试要点', priorContext: [] }

const testConfig = (over: Partial<SvgLoopConfig> = {}): SvgLoopConfig =>
  normalizeSvgLoopConfig({
    ...defaultSvgLoopConfig(),
    genBaseTimeoutSec: 30,
    genTimeoutStepSec: 10,
    genMaxTimeoutSec: 60,
    reviewBaseTimeoutSec: 20,
    reviewTimeoutStepSec: 10,
    reviewMaxTimeoutSec: 40,
    svgStreamStallTimeoutSec: 15,
    ...over,
  })

const createManualTimer = () => {
  let nowMs = 0
  let handle = 1
  const pending = new Map<number, { fn: () => void; at: number }>()
  const timers = {
    now: () => nowMs,
    setTimeout: (fn: () => void, ms: number) => {
      const h = handle++
      pending.set(h, { fn, at: nowMs + ms })
      return h
    },
    clearTimeout: (h: number) => {
      pending.delete(h)
    },
    advance: (ms: number) => {
      const target = nowMs + ms
      for (;;) {
        let earliest: number | null = null
        for (const t of pending.values()) {
          if (earliest === null || t.at < earliest) {
            earliest = t.at
          }
        }
        if (earliest === null || earliest > target) {
          break
        }
        nowMs = earliest
        for (const [h, t] of pending) {
          if (t.at === earliest) {
            pending.delete(h)
            t.fn()
            break
          }
        }
      }
      nowMs = target
    },
  }
  return timers
}

const tick = (): Promise<void> => new Promise((resolve) => setImmediate(resolve))

const waitAbort = (signal: AbortSignal) =>
  new Promise<void>((_resolve, reject) => {
    if (signal.aborted) {
      reject(new Error('aborted'))
      return
    }
    signal.addEventListener('abort', () => reject(new Error('aborted')))
  })

interface GenStep {
  svg?: string
  throw?: unknown
  hang?: boolean
}

const makeGenerator = (steps: GenStep[]) => {
  const state = { calls: 0 }
  const port: SvgGeneratorPort = {
    async generate(_input, _draft, _feedback, signal, onActivity) {
      const step = steps[Math.min(state.calls, steps.length - 1)]
      state.calls += 1
      onActivity()
      if (step.hang) {
        await waitAbort(signal)
      }
      if (step.throw) {
        throw step.throw
      }
      return step.svg ?? ''
    },
  }
  return { state, port }
}

interface ReviewStep {
  result: SvgReviewResult | null
  hang?: boolean
}

const makeReviewer = (steps: ReviewStep[]) => {
  const state = { calls: 0 }
  const port: SvgReviewerPort = {
    async review(_ctx, _svg, _prev, signal, onActivity) {
      const step = steps[Math.min(state.calls, steps.length - 1)]
      state.calls += 1
      onActivity()
      if (step.hang) {
        await waitAbort(signal)
      }
      return step.result
    },
  }
  return { state, port }
}

const makeProbe = (pass = true, issues: string[] = []): SvgLayoutProbePort => ({
  async probe(): Promise<SvgLayoutProbeResult> {
    return { pass, issues }
  },
})

const makeJob = (
  config: SvgLoopConfig,
  timer: ReturnType<typeof createManualTimer>,
  mode: 'fresh' | 'continueReview' = 'fresh',
  draft?: string
): SvgJob => ({
  sessionId: 's',
  messageId: 'm',
  mode,
  status: 'generating',
  configSnapshot: { ...config },
  startedAt: timer.now(),
  genAttempt: 1,
  reviewAttemptForCurrentDraft: 1,
  reviewPoolLeft: config.svgMaxLoopRounds,
  machinePoolLeft: SVG_MACHINE_POOL_MAX,
  timeoutPoolLeft: config.svgMaxTimeoutResetsTotal,
  timeoutResetsUsed: 0,
  stageLabel: 'generating',
  controller: new AbortController(),
  timedOut: false,
  hasPriorDone: false,
  draft,
})

interface Settle {
  doneSvg: string | null
  reason: string | null
  reviewAttempts: number
}

const runPipeline = async (
  job: SvgJob,
  timer: TimerPort,
  generator: SvgGeneratorPort,
  reviewer: SvgReviewerPort,
  probe: SvgLayoutProbePort
) => {
  const settle: Settle = { doneSvg: null, reason: null, reviewAttempts: 0 }
  await createSvgPipeline({
    timer,
    generator,
    reviewer,
    probe,
    onDone: (j, svg) => {
      settle.doneSvg = svg
      settle.reviewAttempts = j.reviewMeta?.attempts ?? 0
    },
    onFailed: (_j, reason) => {
      settle.reason = reason
    },
  }).run(job, context)
  return settle
}

test('首轮通过：1 次生成 + 1 次审查，仅放行最终版落库', async () => {
  const timer = createManualTimer()
  const generator = makeGenerator([{ svg: GOOD_SVG }])
  const reviewer = makeReviewer([{ result: { pass: true, score: 90, issues: [], fixHints: '' } }])
  const job = makeJob(testConfig(), timer)
  const settle = await runPipeline(job, timer, generator.port, reviewer.port, makeProbe())
  assert.equal(settle.reason, null)
  assert.equal(settle.doneSvg, GOOD_SVG)
  assert.equal(generator.state.calls, 1)
  assert.equal(reviewer.state.calls, 1)
  assert.equal(settle.reviewAttempts, 1)
})

test('机器审查打回第 1 轮脚本 SVG，第 2 轮放行；草稿不上屏', async () => {
  const timer = createManualTimer()
  const generator = makeGenerator([{ svg: SCRIPT_SVG }, { svg: GOOD_SVG }])
  const reviewer = makeReviewer([{ result: { pass: true, score: 88, issues: [], fixHints: '' } }])
  const job = makeJob(testConfig(), timer)
  const settle = await runPipeline(job, timer, generator.port, reviewer.port, makeProbe())
  assert.equal(settle.reason, null)
  assert.equal(settle.doneSvg, GOOD_SVG)
  assert.equal(settle.doneSvg.includes('<script'), false)
  assert.equal(generator.state.calls, 2)
  assert.equal(reviewer.state.calls, 1)
  assert.equal(job.machinePoolLeft, 2)
  assert.equal(job.reviewPoolLeft, 3)
})

test('AI 审查打回第 1 轮，第 2 轮通过；审查池扣减、超时池不动', async () => {
  const timer = createManualTimer()
  const generator = makeGenerator([{ svg: GOOD_SVG }, { svg: GOOD_SVG }])
  const reviewer = makeReviewer([
    { result: { pass: false, score: 40, issues: ['箭头方向反了'], fixHints: '调整箭头' } },
    { result: { pass: true, score: 92, issues: [], fixHints: '' } },
  ])
  const job = makeJob(testConfig(), timer)
  const settle = await runPipeline(job, timer, generator.port, reviewer.port, makeProbe())
  assert.equal(settle.reason, null)
  assert.equal(settle.doneSvg, GOOD_SVG)
  assert.equal(generator.state.calls, 2)
  assert.equal(reviewer.state.calls, 2)
  assert.equal(job.reviewPoolLeft, 2)
  assert.equal(job.machinePoolLeft, 3)
  assert.equal(job.timeoutPoolLeft, 4)
})

test('svgMaxLoopRounds=1：审 1 次不过即停，不打回重画', async () => {
  const timer = createManualTimer()
  const generator = makeGenerator([{ svg: GOOD_SVG }, { svg: GOOD_SVG }])
  const reviewer = makeReviewer([{ result: { pass: false, score: 30, issues: ['误导'], fixHints: '' } }])
  const job = makeJob(testConfig({ svgMaxLoopRounds: 1 }), timer)
  const settle = await runPipeline(job, timer, generator.port, reviewer.port, makeProbe())
  assert.equal(settle.doneSvg, null)
  assert.equal(settle.reason, 'review_rejected_exhausted')
  assert.equal(generator.state.calls, 1)
  assert.equal(reviewer.state.calls, 1)
})

test('svgMaxTimeoutResetsTotal=0：开关开也不自动重发，生成侧超时 stage_timeout', async () => {
  const timer = createManualTimer()
  const generator = makeGenerator([{ hang: true }])
  const reviewer = makeReviewer([{ result: { pass: true, score: 90, issues: [], fixHints: '' } }])
  const job = makeJob(testConfig({ svgMaxTimeoutResetsTotal: 0 }), timer)
  const settlePromise = runPipeline(job, timer, generator.port, reviewer.port, makeProbe())
  await tick()
  timer.advance(60_000)
  await tick()
  const settle = await settlePromise
  assert.equal(settle.doneSvg, null)
  assert.equal(settle.reason, 'stage_timeout')
  assert.equal(generator.state.calls, 1)
  assert.equal(reviewer.state.calls, 0)
})

test('墙钟到点：remaining<=0 转 timeout_total', async () => {
  const timer = createManualTimer()
  const generator = makeGenerator([{ svg: GOOD_SVG }])
  const reviewer = makeReviewer([{ result: { pass: true, score: 90, issues: [], fixHints: '' } }])
  const job = makeJob(testConfig(), timer)
  job.startedAt = timer.now() - 999_999
  const settle = await runPipeline(job, timer, generator.port, reviewer.port, makeProbe())
  assert.equal(settle.doneSvg, null)
  assert.equal(settle.reason, 'timeout_total')
  assert.equal(generator.state.calls, 0)
})

test('审查超时只重审不重画：generator 次数不变、草稿引用不变、reviewer 递增', async () => {
  const timer = createManualTimer()
  const generator = makeGenerator([{ svg: GOOD_SVG }])
  const reviewer = makeReviewer([
    { result: null, hang: true },
    { result: { pass: true, score: 85, issues: [], fixHints: '' } },
  ])
  const job = makeJob(testConfig(), timer)
  const settlePromise = runPipeline(job, timer, generator.port, reviewer.port, makeProbe())
  await tick()
  timer.advance(20_000) // 首轮审查超时重审
  await tick()
  const settle = await settlePromise
  assert.equal(settle.reason, null)
  assert.equal(settle.doneSvg, GOOD_SVG)
  assert.equal(generator.state.calls, 1)
  assert.equal(reviewer.state.calls, 2)
  assert.equal(job.draft, GOOD_SVG)
  assert.equal(job.timeoutResetsUsed, 1)
})

test('审查超时耗尽：review_timeout_exhausted，草稿不上屏不写库', async () => {
  const timer = createManualTimer()
  const generator = makeGenerator([{ svg: GOOD_SVG }])
  const reviewer = makeReviewer([{ result: null, hang: true }, { result: null, hang: true }])
  const job = makeJob(testConfig({ svgMaxTimeoutResetsTotal: 1 }), timer)
  const settlePromise = runPipeline(job, timer, generator.port, reviewer.port, makeProbe())
  await tick()
  timer.advance(20_000)
  await tick()
  timer.advance(20_000)
  await tick()
  const settle = await settlePromise
  assert.equal(settle.doneSvg, null)
  assert.equal(settle.reason, 'review_timeout_exhausted')
  assert.equal(generator.state.calls, 1)
  assert.equal(reviewer.state.calls, 2)
})

test('只重试审查（continueReview）：只调 reviewer，不调 generator', async () => {
  const timer = createManualTimer()
  const generator = makeGenerator([{ svg: GOOD_SVG }])
  const reviewer = makeReviewer([{ result: { pass: true, score: 80, issues: [], fixHints: '' } }])
  const job = makeJob(testConfig(), timer, 'continueReview', GOOD_SVG)
  const settle = await runPipeline(job, timer, generator.port, reviewer.port, makeProbe())
  assert.equal(settle.reason, null)
  assert.equal(settle.doneSvg, GOOD_SVG)
  assert.equal(generator.state.calls, 0)
  assert.equal(reviewer.state.calls, 1)
})

test('关闭审查循环：不调 reviewer / probe，恶意外链 image 被机器安全底线拦截（扣机器池）', async () => {
  const timer = createManualTimer()
  const generator = makeGenerator([{ svg: EXTERNAL_IMAGE_SVG }])
  const reviewer = makeReviewer([{ result: { pass: true, score: 90, issues: [], fixHints: '' } }])
  const job = makeJob(testConfig({ svgReviewLoopEnabled: false, svgMaxLoopRounds: 1 }), timer)
  const settle = await runPipeline(job, timer, generator.port, reviewer.port, makeProbe())
  assert.equal(settle.doneSvg, null)
  assert.equal(reviewer.state.calls, 0)
  assert.equal(settle.reason, 'machine_rejected_exhausted')
  assert.equal(generator.state.calls, SVG_MACHINE_POOL_MAX)
  assert.equal(job.machinePoolLeft, 0)
  assert.equal(job.reviewPoolLeft, 1)
})

test('关闭审查循环：干净 SVG 仅安全过滤放行，标记 filterOnly', async () => {
  const timer = createManualTimer()
  const generator = makeGenerator([{ svg: GOOD_SVG }])
  const reviewer = makeReviewer([{ result: { pass: true, score: 90, issues: [], fixHints: '' } }])
  const job = makeJob(testConfig({ svgReviewLoopEnabled: false }), timer)
  const settle = await runPipeline(job, timer, generator.port, reviewer.port, makeProbe())
  assert.equal(settle.reason, null)
  assert.equal(settle.doneSvg, GOOD_SVG)
  assert.equal(reviewer.state.calls, 0)
  assert.equal(settle.reviewAttempts, 0)
})

test('关闭超时重置：任何超时零自动重发，generator / reviewer 次数均为 1', async () => {
  const timer = createManualTimer()
  const generator = makeGenerator([{ hang: true }])
  const reviewer = makeReviewer([{ result: { pass: true, score: 90, issues: [], fixHints: '' } }])
  const job = makeJob(testConfig({ svgTimeoutResetEnabled: false }), timer)
  const settlePromise = runPipeline(job, timer, generator.port, reviewer.port, makeProbe())
  await tick()
  timer.advance(60_000)
  await tick()
  const settle = await settlePromise
  assert.equal(settle.doneSvg, null)
  assert.equal(settle.reason, 'stage_timeout')
  assert.equal(generator.state.calls, 1)
  assert.equal(reviewer.state.calls, 0)
})

test('非超时错误：HTTP 500 零自动重试、不扣池', async () => {
  const timer = createManualTimer()
  const generator = makeGenerator([{ throw: new Error('HTTP 500') }])
  const reviewer = makeReviewer([{ result: { pass: true, score: 90, issues: [], fixHints: '' } }])
  const job = makeJob(testConfig(), timer)
  const settle = await runPipeline(job, timer, generator.port, reviewer.port, makeProbe())
  assert.equal(settle.doneSvg, null)
  assert.equal(settle.reason, 'provider_error')
  assert.equal(generator.state.calls, 1)
  assert.equal(job.timeoutPoolLeft, 4)
  assert.equal(job.reviewPoolLeft, 3)
})

test('审查坏 JSON（null）：零自动重试，provider_error', async () => {
  const timer = createManualTimer()
  const generator = makeGenerator([{ svg: GOOD_SVG }])
  const reviewer = makeReviewer([{ result: null }])
  const job = makeJob(testConfig(), timer)
  const settle = await runPipeline(job, timer, generator.port, reviewer.port, makeProbe())
  assert.equal(settle.doneSvg, null)
  assert.equal(settle.reason, 'provider_error')
  assert.equal(reviewer.state.calls, 1)
})

test('运行中改设置不影响在途任务快照', async () => {
  const timer = createManualTimer()
  const live = testConfig()
  const generator = makeGenerator([{ svg: GOOD_SVG }])
  const reviewer = makeReviewer([{ result: { pass: true, score: 90, issues: [], fixHints: '' } }])
  const job = makeJob(live, timer)
  live.svgMaxLoopRounds = 1
  live.genMaxTimeoutSec = 1
  const settle = await runPipeline(job, timer, generator.port, reviewer.port, makeProbe())
  assert.equal(settle.reason, null)
  assert.equal(job.configSnapshot.svgMaxLoopRounds, 3)
  assert.equal(job.configSnapshot.genMaxTimeoutSec, 60)
})

test('慢流持续活动不触发看门狗；静默超间隔才判卡死', async () => {
  const timer = createManualTimer()
  const generator = makeGenerator([{ hang: true }])
  const reviewer = makeReviewer([{ result: { pass: true, score: 90, issues: [], fixHints: '' } }])
  const job = makeJob(testConfig({ svgTimeoutResetEnabled: false }), timer)
  const settlePromise = runPipeline(job, timer, generator.port, reviewer.port, makeProbe())
  await tick()
  timer.advance(10_000) // 持续活动内，未到看门狗
  await tick()
  timer.advance(20_000) // 静默超过 15s 看门狗
  await tick()
  const settle = await settlePromise
  assert.equal(settle.reason, 'stage_timeout')
  assert.equal(generator.state.calls, 1)
})

test('看门狗：周期喂活动多次重置，停止喂活动后超 stall 才触发', async () => {
  const timer = createManualTimer()
  let feed: () => void = () => {}
  const generator: SvgGeneratorPort = {
    async generate(_input, _draft, _feedback, signal, onActivity) {
      feed = onActivity
      await waitAbort(signal)
      return GOOD_SVG
    },
  }
  const reviewer = makeReviewer([{ result: { pass: true, score: 90, issues: [], fixHints: '' } }])
  const job = makeJob(testConfig({ svgTimeoutResetEnabled: false }), timer)
  const settlePromise = runPipeline(job, timer, generator, reviewer.port, makeProbe())
  await tick()
  // 每 5s 喂一次活动（间隔 < 15s stall），推进假时钟多次均不触发看门狗。
  feed(); timer.advance(5_000); await tick()
  feed(); timer.advance(5_000); await tick()
  feed(); timer.advance(5_000); await tick()
  // 停止喂活动：静默超过 15s 看门狗才触发。
  timer.advance(16_000); await tick()
  const settle = await settlePromise
  assert.equal(settle.reason, 'stage_timeout')
})

test('布局探测期间任务被取消：后续审查不运行，终态 aborted', async () => {
  const timer = createManualTimer()
  const generator = makeGenerator([{ svg: GOOD_SVG }])
  const reviewer = makeReviewer([{ result: { pass: true, score: 90, issues: [], fixHints: '' } }])
  const job = makeJob(testConfig(), timer)
  const abortingProbe: SvgLayoutProbePort = {
    async probe() {
      job.controller.abort()
      return { pass: true, issues: [] }
    },
  }
  const settle = await runPipeline(job, timer, generator.port, reviewer.port, abortingProbe)
  assert.equal(settle.doneSvg, null)
  assert.equal(settle.reason, 'aborted')
  assert.equal(reviewer.state.calls, 0)
})

test('布局探测耗尽全局墙钟预算：审查阶段使用最新剩余预算并判 timeout_total', async () => {
  const timer = createManualTimer()
  const slowGenerator: SvgGeneratorPort = {
    async generate(_ctx, _draft, _fb, _signal, onActivity) {
      for (const stepMs of [50_000, 50_000, 50_000, 50_000, 50_000, 40_000]) {
        timer.advance(stepMs)
        onActivity?.()
      }
      return GOOD_SVG
    },
  }
  const slowProbe: SvgLayoutProbePort = {
    async probe() {
      timer.advance(20_000)
      return { pass: true, issues: [] }
    },
  }
  const reviewer = makeReviewer([{ result: { pass: true, score: 90, issues: [], fixHints: '' } }])
  const job = makeJob(testConfig({ svgMaxTotalDurationSec: 300, genBaseTimeoutSec: 400, genMaxTimeoutSec: 400, svgStreamStallTimeoutSec: 120 }), timer)
  const settle = await runPipeline(job, timer, slowGenerator, reviewer.port, slowProbe)
  assert.equal(settle.doneSvg, null)
  assert.equal(settle.reason, 'timeout_total')
  assert.equal(reviewer.state.calls, 0)
})

test('生成端口忽略取消信号返回结果时仍以取消收尾，不放行草稿', async () => {
  const timer = createManualTimer()
  const job = makeJob(testConfig(), timer)
  const generator: SvgGeneratorPort = {
    async generate() {
      job.controller.abort()
      return GOOD_SVG
    },
  }
  const reviewer = makeReviewer([{ result: { pass: true, score: 90, issues: [], fixHints: '' } }])
  const settle = await runPipeline(job, timer, generator, reviewer.port, makeProbe())
  assert.equal(settle.doneSvg, null)
  assert.equal(settle.reason, 'aborted')
  assert.equal(reviewer.state.calls, 0)
})

test('机器 markup 打回的坏稿不覆盖 job.draft；机器失败耗尽机器池不动审查池，后续只重试审查仍针对合规草稿', async () => {
  const timer = createManualTimer()
  const generator = makeGenerator([{ svg: GOOD_SVG }, { svg: SCRIPT_SVG }])
  const reviewer = makeReviewer([
    { result: { pass: false, score: 30, issues: ['构图失衡'], fixHints: '重排' } },
    { result: { pass: true, score: 90, issues: [], fixHints: '' } },
  ])
  const job = makeJob(testConfig({ svgMaxLoopRounds: 3 }), timer)
  const settle = await runPipeline(job, timer, generator.port, reviewer.port, makeProbe())
  assert.equal(settle.reason, 'machine_rejected_exhausted')
  assert.equal(reviewer.state.calls, 1)
  assert.equal(job.reviewPoolLeft, 2)
  assert.equal(job.machinePoolLeft, 0)
  assert.equal(job.draft, GOOD_SVG)
  assert.equal(job.failInfo?.reason, 'machine_rejected_exhausted')
  assert.equal(job.failInfo?.stage, 'markup')

  const retryJob = makeJob(testConfig(), timer, 'continueReview', job.draft)
  const retrySettle = await runPipeline(retryJob, timer, generator.port, reviewer.port, makeProbe())
  assert.equal(retrySettle.doneSvg, GOOD_SVG)
  assert.equal(reviewer.state.calls, 2)
})

// ---------- 双池分账（TD-035） ----------

test('池分账：解析失败 ×3 → machine_rejected_exhausted，reviewer 0 次，审查池不动，failInfo 带首尾 40 字', async () => {
  const timer = createManualTimer()
  const raw = '抱歉，我无法绘制此图：' + '解'.repeat(120)
  const generator = makeGenerator([{ svg: raw }])
  const reviewer = makeReviewer([{ result: { pass: true, score: 90, issues: [], fixHints: '' } }])
  const job = makeJob(testConfig(), timer)
  const settle = await runPipeline(job, timer, generator.port, reviewer.port, makeProbe())
  assert.equal(settle.reason, 'machine_rejected_exhausted')
  assert.equal(generator.state.calls, 3)
  assert.equal(reviewer.state.calls, 0)
  assert.equal(job.machinePoolLeft, 0)
  assert.equal(job.reviewPoolLeft, 3)
  assert.equal(job.failInfo?.stage, 'parse')
  assert.equal(job.failInfo?.machinePoolLeft, 0)
  assert.equal(job.failInfo?.reviewPoolLeft, 3)
  assert.equal(job.failInfo?.issues[0].includes(raw.slice(0, 40)), true)
  assert.equal(job.failInfo?.issues[0].includes(raw.slice(-40)), true)
  assert.equal(JSON.stringify(job.failInfo).includes(raw), false)
})

test('池分账：AI 打回 ×3 → review_rejected_exhausted，机器池不动', async () => {
  const timer = createManualTimer()
  const generator = makeGenerator([{ svg: GOOD_SVG }])
  const reviewer = makeReviewer([
    { result: { pass: false, score: 41, issues: ['核心逻辑缺失'], fixHints: '补充中间推导节点' } },
  ])
  const job = makeJob(testConfig(), timer)
  const settle = await runPipeline(job, timer, generator.port, reviewer.port, makeProbe())
  assert.equal(settle.reason, 'review_rejected_exhausted')
  assert.equal(generator.state.calls, 3)
  assert.equal(reviewer.state.calls, 3)
  assert.equal(job.reviewPoolLeft, 0)
  assert.equal(job.machinePoolLeft, SVG_MACHINE_POOL_MAX)
  assert.equal(job.failInfo?.stage, 'ai')
  assert.equal(job.failInfo?.score, 41)
  assert.deepEqual(job.failInfo?.issues, ['核心逻辑缺失'])
})

test('池分账：机器 2 次 + AI 2 次互不挤占，最终由审查池耗尽收尾', async () => {
  const timer = createManualTimer()
  const generator = makeGenerator([
    { svg: 'not-an-svg-output' },
    { svg: SCRIPT_SVG },
    { svg: GOOD_SVG },
  ])
  const reviewer = makeReviewer([
    { result: { pass: false, score: 50, issues: ['箭头画反'], fixHints: '翻转箭头方向' } },
  ])
  const job = makeJob(testConfig({ svgMaxLoopRounds: 2 }), timer)
  const settle = await runPipeline(job, timer, generator.port, reviewer.port, makeProbe())
  assert.equal(settle.reason, 'review_rejected_exhausted')
  assert.equal(generator.state.calls, 4)
  assert.equal(reviewer.state.calls, 2)
  assert.equal(job.machinePoolLeft, 1)
  assert.equal(job.reviewPoolLeft, 0)
})

test('池分账：布局探测失败扣机器池并给逐条可执行 fixHints；continueReview 探测打回维持 review_rejected_exhausted', async () => {
  const timer = createManualTimer()
  const overlapIssue = '文本叠字：“甲”与“乙”相交过多。'
  const failingProbe: SvgLayoutProbePort = {
    async probe() {
      return { pass: false, issues: [overlapIssue] }
    },
  }
  const generator = makeGenerator([{ svg: GOOD_SVG }])
  const reviewer = makeReviewer([{ result: { pass: true, score: 90, issues: [], fixHints: '' } }])
  const job = makeJob(testConfig(), timer)
  const settle = await runPipeline(job, timer, generator.port, reviewer.port, failingProbe)
  assert.equal(settle.reason, 'machine_rejected_exhausted')
  assert.equal(reviewer.state.calls, 0)
  assert.equal(job.machinePoolLeft, 0)
  assert.equal(job.reviewPoolLeft, 3)
  assert.equal(job.failInfo?.stage, 'probe')
  assert.equal(job.failInfo?.fixHints.includes('文字重叠'), true)
  assert.equal(job.failInfo?.fixHints.includes('y/x 坐标间距'), true)

  const continueJob = makeJob(testConfig(), timer, 'continueReview', GOOD_SVG)
  const continueSettle = await runPipeline(continueJob, timer, generator.port, reviewer.port, failingProbe)
  assert.equal(continueSettle.reason, 'review_rejected_exhausted')
  assert.equal(continueJob.machinePoolLeft, SVG_MACHINE_POOL_MAX)
})
