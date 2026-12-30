import test from 'node:test'
import assert from 'node:assert/strict'
import type { TimerPort } from '../src/services/adapters/timer.js'
import type { SvgGeneratorPort } from '../src/services/chat/svgPorts.js'
import type { Session, SvgIllustration } from '../src/services/chat/types.js'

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

const makeJobDeps = (generator: SvgGeneratorPort) => {
  const done: Array<{ sessionId: string; messageId: string; illustration: SvgIllustration }> = []
  const failed: Array<{ sessionId: string; messageId: string; hadPriorDone: boolean }> = []
  return {
    done,
    failed,
    deps: {
      timer: realTimer,
      generator,
      reviewer: {
        async review() {
          return { pass: true, score: 90, issues: [], fixHints: '' }
        },
      },
      probe: {
        async probe() {
          return { pass: true, issues: [] }
        },
      },
      readConfig: () => ({ ...defaultSvgLoopConfig(), svgReviewLoopEnabled: false }),
      hasPriorDone: () => false,
      persistDone: (sessionId: string, messageId: string, illustration: SvgIllustration) => {
        done.push({ sessionId, messageId, illustration })
      },
      persistFailed: (sessionId: string, messageId: string, hadPriorDone: boolean) => {
        failed.push({ sessionId, messageId, hadPriorDone })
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
