import test from 'node:test'
import assert from 'node:assert/strict'
import type { TimerPort } from '../src/services/adapters/timer.js'
import type { SvgGeneratorPort } from '../src/services/chat/svgPorts.js'
import type { Session, SvgFailInfo, SvgIllustration } from '../src/services/chat/types.js'

;(globalThis as Record<string, unknown>).__API_ORIGIN__ = 'http://test.local'

const { createSvgJobStore } = await import('../src/services/chat/svgJobStore.js')
const { useChatStore, setSvgIllustration } = await import('../src/services/chat/store.js')
const { indexedDbSessionPort } = await import('../src/services/storage/indexedDbSession.js')
const { toSessionSummary } = await import('../src/services/chat/types.js')
const { defaultSvgLoopConfig } = await import('../src/learning/services/cardPolicy.js')

const GOOD_SVG =
  '<svg viewBox="0 0 600 400" xmlns="http://www.w3.org/2000/svg"><rect x="10" y="10" width="200" height="120" fill="#3b82f6"/><text x="20" y="60" font-size="24">教学图解</text></svg>'

const realTimer: TimerPort = {
  now: () => Date.now(),
  setTimeout: (fn, ms) => globalThis.setTimeout(fn, ms) as unknown as number,
  clearTimeout: (handle) => globalThis.clearTimeout(handle as unknown as ReturnType<typeof globalThis.setTimeout>),
}

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms))

const makeJobDeps = (
  generator: SvgGeneratorPort,
  over: Partial<{
    readConfig: ReturnType<typeof defaultSvgLoopConfig>
    hasPriorDone: () => boolean
    reviewPass: boolean
    probePass: boolean
  }> = {}
) => {
  const done: Array<{ sessionId: string; messageId: string; illustration: SvgIllustration }> = []
  const failed: Array<{
    sessionId: string
    messageId: string
    hadPriorDone: boolean
    failInfo?: SvgFailInfo
  }> = []
  return {
    done,
    failed,
    deps: {
      timer: realTimer,
      generator,
      reviewer: {
        async review() {
          return { pass: over.reviewPass ?? true, score: 90, issues: over.reviewPass === false ? ['AI 认为不准确'] : [], fixHints: '' }
        },
      },
      probe: {
        async probe() {
          return { pass: over.probePass ?? true, issues: over.probePass === false ? ['存在文本超出 viewBox 边界（容差 2px）。'] : [] }
        },
      },
      readConfig: () => ({
        ...defaultSvgLoopConfig(),
        svgReviewLoopEnabled: false,
        ...over.readConfig,
      }),
      hasPriorDone: over.hasPriorDone ?? (() => false),
      persistDone: (sessionId: string, messageId: string, illustration: SvgIllustration) => {
        done.push({ sessionId, messageId, illustration })
      },
      persistFailed: (
        sessionId: string,
        messageId: string,
        hadPriorDone: boolean,
        failInfo?: SvgFailInfo
      ) => {
        failed.push({ sessionId, messageId, hadPriorDone, failInfo })
      },
    },
  }
}

const context = { question: '问题', answer: '要点', priorContext: [] }

test('svgJobStore：任务已被 removeJob 移除后，在途生成晚到完成不写入放行图', async () => {
  const generator: SvgGeneratorPort = {
    async generate() {
      await sleep(20)
      return GOOD_SVG
    },
  }
  const { deps, done, failed } = makeJobDeps(generator)
  const store = createSvgJobStore(deps)
  store.start('s1', 'm1', 'fresh', context)
  store.removeJob('m1')
  await sleep(80)
  assert.equal(done.length, 0)
  assert.equal(failed.length, 0)
})

test('svgJobStore：旧任务被新任务取代后忽略取消晚到报错，不覆盖新任务结果', async () => {
  let calls = 0
  const generator: SvgGeneratorPort = {
    async generate() {
      calls += 1
      const mine = calls
      if (mine === 1) {
        await sleep(30)
        throw new Error('HTTP 500 stale')
      }
      await sleep(5)
      return GOOD_SVG
    },
  }
  const { deps, done, failed } = makeJobDeps(generator)
  const store = createSvgJobStore(deps)
  store.start('s1', 'm1', 'fresh', context)
  await sleep(5)
  store.start('s1', 'm1', 'fresh', context)
  await sleep(100)
  assert.equal(done.length, 1)
  assert.equal(done[0].illustration.svg, GOOD_SVG)
  assert.equal(failed.length, 0)
})

test('svgJobStore：当前在册任务真实非超时失败仍正常记录 failed', async () => {
  const generator: SvgGeneratorPort = {
    async generate() {
      throw new Error('HTTP 500 active')
    },
  }
  const { deps, done, failed } = makeJobDeps(generator)
  const store = createSvgJobStore(deps)
  store.start('s1', 'm1', 'fresh', context)
  await sleep(30)
  assert.equal(done.length, 0)
  assert.equal(failed.length, 1)
})

test('setSvgIllustration：目标会话已被 LRU 逐出 sessionCache 时重新加载并持久化，不丢更新', async () => {
  const originalLoad = indexedDbSessionPort.loadSession
  const originalSave = indexedDbSessionPort.saveSession
  const originalState = useChatStore.getState()

  const stored: Session = {
    id: 's-evicted',
    title: '被淘汰的会话',
    createdAt: 1,
    updatedAt: 2,
    rootMessageId: 'u1',
    messages: [
      { id: 'u1', role: 'user' as const, content: '什么是气团？', files: [], createdAt: 1 },
      {
        id: 'a1',
        role: 'assistant' as const,
        parentId: 'u1',
        createdAt: 2,
        model: null,
        prefix: false,
        status: 'done' as const,
        blocks: [],
      },
    ],
  }
  const saved: Array<typeof stored> = []
  indexedDbSessionPort.loadSession = async (id: string) => (id === 's-evicted' ? structuredClone(stored) : undefined)
  indexedDbSessionPort.saveSession = async (session) => {
    saved.push(structuredClone(session) as unknown as typeof stored)
  }

  try {
    useChatStore.setState({
      sessionCache: {},
      sessions: [toSessionSummary(stored)],
      sessionLoadErrors: {},
      activeId: null,
      streaming: {},
    })
    const illustration: SvgIllustration = { status: 'done', svg: GOOD_SVG, generatedAt: 123_456 }
    setSvgIllustration('s-evicted', 'a1', illustration)

    for (let i = 0; i < 40; i++) {
      const hit = saved.some((s) =>
        s.messages.some((m) => m.id === 'a1' && m.role === 'assistant' && m.svgIllustration?.svg === GOOD_SVG)
      )
      if (hit) {
        break
      }
      await sleep(5)
    }

    const persistedHit = saved.some((s) =>
      s.messages.some(
        (m) =>
          m.id === 'a1' &&
          m.role === 'assistant' &&
          m.svgIllustration?.status === 'done' &&
          m.svgIllustration.svg === GOOD_SVG
      )
    )
    assert.equal(persistedHit, true, `saveSession 未写入含放行 SVG 的会话，saved 次数=${saved.length}`)
  } finally {
    indexedDbSessionPort.loadSession = originalLoad
    indexedDbSessionPort.saveSession = originalSave
    useChatStore.setState({
      sessionCache: originalState.sessionCache,
      sessions: originalState.sessions,
      sessionLoadErrors: originalState.sessionLoadErrors,
      activeId: originalState.activeId,
      streaming: originalState.streaming,
    })
  }
})

const waitFor = async (cond: () => boolean, timeoutMs = 500) => {
  const start = Date.now()
  while (!cond() && Date.now() - start < timeoutMs) {
    await sleep(10)
  }
}

test('svgJobStore：机器解析失败扣 machinePool 耗尽后 failInfo 落盘且不含草稿 svg', async () => {
  const rawOutput = '抱歉，我无法绘制此图：' + '解'.repeat(120)
  const generator: SvgGeneratorPort = {
    async generate() {
      return rawOutput
    },
  }
  const persisted = new Map<string, SvgIllustration>()
  const { deps, failed } = makeJobDeps(generator, {
    readConfig: { ...defaultSvgLoopConfig(), svgReviewLoopEnabled: true, svgMaxLoopRounds: 5 },
  })
  const basePersistFailed = deps.persistFailed
  deps.persistFailed = (sessionId, messageId, hadPriorDone, failInfo) => {
    basePersistFailed(sessionId, messageId, hadPriorDone, failInfo)
    if (!hadPriorDone) {
      persisted.set(messageId, { status: 'failed', generatedAt: Date.now(), ...(failInfo ? { failInfo } : {}) })
    }
  }
  const store = createSvgJobStore(deps)
  store.start('s1', 'm1', 'fresh', context)
  await waitFor(() => failed.length === 1)

  assert.equal(failed.length, 1)
  assert.equal(failed[0].failInfo?.reason, 'machine_rejected_exhausted')
  assert.equal(failed[0].failInfo?.stage, 'parse')
  assert.equal(failed[0].failInfo?.machinePoolLeft, 0)
  assert.equal(store.getSnapshot('m1')?.machinePoolLeft, 0)
  assert.equal(store.getSnapshot('m1')?.reviewPoolLeft, 5)
  const record = persisted.get('m1')
  assert.equal(record?.status, 'failed')
  assert.equal(record?.failInfo?.reason, 'machine_rejected_exhausted')
  assert.equal('svg' in (record ?? {}), false)
  assert.equal(JSON.stringify(record).includes(rawOutput), false)
  assert.equal(JSON.stringify(record).includes('不是 SVG 输出'), false)
})

test('svgJobStore：done 路径写入的 illustration 不带 failInfo 字段', async () => {
  const generator: SvgGeneratorPort = {
    async generate() {
      return GOOD_SVG
    },
  }
  const { deps, done, failed } = makeJobDeps(generator)
  const store = createSvgJobStore(deps)
  store.start('s1', 'm1', 'fresh', context)
  await waitFor(() => done.length === 1)
  assert.equal(failed.length, 0)
  assert.equal('failInfo' in done[0].illustration, false)
  assert.equal(store.getSnapshot('m1')?.failInfo, undefined)
})

test('svgJobStore：hadPriorDone=true 失败不覆盖旧版放行图', async () => {
  const prior: SvgIllustration = { status: 'done', svg: GOOD_SVG, generatedAt: 111 }
  const persisted = new Map<string, SvgIllustration>([['m1', prior]])
  const generator: SvgGeneratorPort = {
    async generate() {
      return 'bad svg'
    },
  }
  const { deps, failed } = makeJobDeps(generator, {
    hasPriorDone: () => true,
    readConfig: { ...defaultSvgLoopConfig(), svgReviewLoopEnabled: true, svgMaxLoopRounds: 2 },
  })
  const basePersistFailed = deps.persistFailed
  deps.persistFailed = (sessionId, messageId, hadPriorDone, failInfo) => {
    basePersistFailed(sessionId, messageId, hadPriorDone, failInfo)
    if (hadPriorDone) {
      return
    }
    persisted.set(messageId, { status: 'failed', generatedAt: Date.now(), ...(failInfo ? { failInfo } : {}) })
  }
  const store = createSvgJobStore(deps)
  store.start('s1', 'm1', 'fresh', context)
  await waitFor(() => failed.length === 1)

  assert.equal(failed.length, 1)
  assert.equal(failed[0].hadPriorDone, true)
  assert.equal(persisted.get('m1'), prior)
  assert.equal(persisted.get('m1')?.svg, GOOD_SVG)
})
