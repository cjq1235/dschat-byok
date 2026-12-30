import test from 'node:test'
import assert from 'node:assert/strict'
import { createMemoryCardPort } from '../src/learning/storage/memoryCards.js'
import { createMemorySessionPort } from '../src/services/storage/memory.js'
import type { KvPort } from '../src/services/storage/ports.js'
import { createCardService, type ChatRoundInput, type RoundImageFile } from '../src/learning/services/cardService.js'
import { writeGlobalPolicy } from '../src/learning/services/policySettings.js'
import type { CardAiComposer } from '../src/learning/services/cardAiComposer.js'
import { isNonEmptyBlob } from '../src/learning/storage/blobPredicate.js'
import { resolveImageEntries, createImageEntryCycle } from '../src/learning/storage/imageEntries.js'
import { makeCard } from './learningFixtures.js'

const makeKv = (): KvPort => {
  const map = new Map<string, string>()
  return {
    getItem: (k) => map.get(k) ?? null,
    setItem: (k, v) => void map.set(k, String(v)),
    removeItem: (k) => void map.delete(k),
  }
}

const f1: RoundImageFile = { fileId: 'f1', name: 'a.png', mime: 'image/png' }
const f2: RoundImageFile = { fileId: 'f2', name: 'b.png', mime: 'image/png' }

const round = (imageFiles?: RoundImageFile[], over: Partial<ChatRoundInput> = {}): ChatRoundInput => ({
  sessionId: 's1',
  question: { id: 'q1', role: 'user', content: '看图回答', blocks: [], status: 'done', imageFiles },
  reply: {
    id: 'r1',
    role: 'assistant',
    content: '这是答案。',
    blocks: [{ type: 'text', md: '这是答案。' }],
    status: 'done',
    stopReason: null,
  },
  priorContext: [],
  branchPath: ['q1'],
  mode: 'A',
  ...over,
})

const setup = (
  deps: { loadImageRef?: (fileId: string) => Promise<boolean>; aiComposer?: CardAiComposer } = {}
) => {
  const port = createMemoryCardPort()
  const kv = makeKv()
  writeGlobalPolicy(
    { cardsEnabled: true, autoMemoryEnabled: true, manualCardAllowed: true, defaultStrategy: 'semi-auto' },
    kv
  )
  const service = createCardService({ port, kv, ...deps })
  return { port, service }
}

test('手动成卡：问题侧图片快照随卡保留', async () => {
  const { port, service } = setup()
  const outcome = await service.createManualCard(round([f1, f2]))
  assert.equal(outcome.outcome, 'created')
  const card = (await port.listCards())[0]
  assert.deepEqual(card.images, [f1, f2])
})

test('失效附件经 loadImageRef 校验跳过，不阻塞成卡', async () => {
  const { port, service } = setup({ loadImageRef: async (fileId) => fileId !== 'f2' })
  const outcome = await service.createManualCard(round([f1, f2]))
  assert.equal(outcome.outcome, 'created')
  const card = (await port.listCards())[0]
  assert.deepEqual(card.images, [f1])
})

test('未注入校验依赖时兼容保留全部入参快照', async () => {
  const { port, service } = setup()
  const outcome = await service.createManualCard(round([f1, f2]))
  assert.equal(outcome.outcome, 'created')
  const card = (await port.listCards())[0]
  assert.deepEqual(card.images, [f1, f2])
})

test('纯图问题（无正文）手动成卡通过门槛', async () => {
  const { port, service } = setup()
  const outcome = await service.createManualCard(
    round([f1], {
      question: { id: 'q1', role: 'user', content: '', blocks: [], status: 'done', imageFiles: [f1] },
    })
  )
  assert.equal(outcome.outcome, 'created')
  const card = (await port.listCards())[0]
  assert.deepEqual(card.images, [f1])
})

test('候选确认：images 快照随候选卡保留到正式卡', async () => {
  const aiComposer: CardAiComposer = {
    compose: async () => ({ front: 'AI 问题', backText: 'AI 答案', tags: ['AI'] }),
  }
  const { port, service } = setup({ aiComposer })
  await service.digestRound(round([f1]))
  const candidate = (await port.listCandidates())[0]
  assert.ok(candidate)
  assert.deepEqual(candidate.images, [f1])

  const confirmed = await service.confirmCandidate(candidate.id)
  assert.ok(confirmed)
  assert.deepEqual(confirmed.images, candidate.images)
})

test('listImageFileIds 含软删卡；无图卡不贡献引用', async () => {
  const port = createMemoryCardPort()
  await port.saveCard(makeCard({ id: 'c1', images: [f1, f2] }))
  await port.saveCard(makeCard({ id: 'c2', images: [{ fileId: 'f3', name: 'c.png', mime: 'image/png' }] }))
  await port.deleteCard('c2')
  const ids = await port.listImageFileIds()
  assert.deepEqual([...ids].sort(), ['f1', 'f2', 'f3'])
})

test('referencedImageFileIds 委托端口收集，含软删卡引用', async () => {
  const { port, service } = setup()
  await port.saveCard(makeCard({ id: 'x', images: [{ fileId: 'f9', name: 'x.png', mime: 'image/png' }] }))
  await port.deleteCard('x')
  const refs = await service.referencedImageFileIds()
  assert.ok(refs.has('f9'))
})

test('commitStaging：preserve 集中的旧原件回写，其余旧原件清理；暂存原件并入', async () => {
  const sessionPort = createMemorySessionPort()
  const mkSession = (id: string, title: string, updatedAt = 200) => ({
    id,
    title,
    createdAt: 100,
    updatedAt,
    messages: [],
  })
  await sessionPort.saveSession(mkSession('old', '旧'), [
    { id: 'f1', blob: new Blob(['one']) },
    { id: 'f2', blob: new Blob(['two']) },
  ])
  await sessionPort.clearStaging()
  await sessionPort.addStagingSessions([mkSession('new', '新', 300)])
  await sessionPort.saveStagingFiles([{ id: 'f3', blob: new Blob(['three']) }])

  const summaries = await sessionPort.commitStaging(undefined, new Set(['f1']))
  assert.equal(summaries.length, 1)
  assert.equal(await (await sessionPort.loadFile('f1'))?.text(), 'one')
  assert.equal(await sessionPort.loadFile('f2'), undefined)
  assert.equal(await (await sessionPort.loadFile('f3'))?.text(), 'three')
})

test('deleteSession：preserve 集签名对齐，会话删除不报错', async () => {
  const sessionPort = createMemorySessionPort()
  await sessionPort.saveSession({ id: 's1', title: '会话', createdAt: 100, updatedAt: 200, messages: [] }, [
    { id: 'f1', blob: new Blob(['one']) },
  ])
  await sessionPort.deleteSession('s1', new Set(['f1']))
  assert.equal(await sessionPort.loadSession('s1'), undefined)
})

test('C3：isNonEmptyBlob 仅认非空 blob；null / undefined / 0 字节均判无效', () => {
  assert.equal(isNonEmptyBlob(null), false)
  assert.equal(isNonEmptyBlob(undefined), false)
  assert.equal(isNonEmptyBlob(new Blob([])), false)
  assert.equal(isNonEmptyBlob(new Blob([''])), false)
  const empty = new Blob(['x'])
  Object.defineProperty(empty, 'size', { value: 0 })
  assert.equal(isNonEmptyBlob(empty), false)
  assert.equal(isNonEmptyBlob(new Blob(['png-bytes'])), true)
})

test('C3：loadImageRef 端口夹具下只放行非空 blob（同源谓词口径）', async () => {
  const sessionPort = createMemorySessionPort()
  await sessionPort.saveSession({ id: 's-x', title: 'x', createdAt: 1, updatedAt: 1, messages: [] }, [
    { id: 'f1', blob: new Blob(['one']) },
  ])
  const loadImageRef = async (fileId: string) => isNonEmptyBlob(await sessionPort.loadFile(fileId))
  assert.equal(await loadImageRef('f1'), true)
  assert.equal(await loadImageRef('missing'), false)
})

test('C3/C4：resolveImageEntries 回填映射——非空产 URL，0 字节/缺失/加载失败占位不产 URL，顺序保持', async () => {
  const store = new Map<string, Blob | undefined>([
    ['f1', new Blob(['png-bytes'])],
    ['f2', new Blob([''])], // 0 字节空 blob
    // f3 缺失
  ])
  const loadFile = async (fileId: string) => {
    if (fileId === 'f4') {
      throw new Error('load failed')
    }
    return store.get(fileId)
  }
  const created: string[] = []
  const createUrl = (blob: Blob) => {
    const url = `blob:${blob.size}`
    created.push(url)
    return url
  }
  const refs = [
    { fileId: 'f1', name: 'a.png' },
    { fileId: 'f2', name: 'b.png' },
    { fileId: 'f3', name: 'c.png' },
    { fileId: 'f4', name: 'd.png' },
  ]
  const entries = await resolveImageEntries(refs, loadFile, createUrl)
  assert.equal(entries[0].fileId, 'f1')
  assert.ok(entries[0].url?.startsWith('blob:'))
  assert.equal(entries[1].url, null)
  assert.equal(entries[2].url, null)
  assert.equal(entries[3].url, null)
  // 仅非空 blob 触发 URL 工厂；空 / 缺失 / 失败条目不产生 objectURL。
  assert.equal(created.length, 1)
  assert.deepEqual(entries.map((e) => e.fileId), ['f1', 'f2', 'f3', 'f4'])
})

/** 可手动 resolve 的延迟加载夹具：用于控制「旧周期晚 resolve」时序。 */
function deferredLoadFile(store: Map<string, Blob | undefined>) {
  const slots = new Map<string, {
    promise: Promise<Blob | undefined | null>
    resolve: (v: Blob | undefined | null) => void
  }>()
  const loadFile = async (fileId: string) => {
    const slot = slots.get(fileId)
    return slot ? slot.promise : store.get(fileId)
  }
  const open = (fileId: string) => {
    let resolve: (v: Blob | undefined | null) => void = () => undefined
    const promise = new Promise<Blob | undefined | null>((r) => { resolve = r })
    slots.set(fileId, { promise, resolve })
    return { promise, resolve: () => resolve(store.get(fileId)) }
  }
  return { loadFile, open }
}

test('C4 协调器：新周期先清空（entries 为空），resolve 后回填本周期条目', async () => {
  const store = new Map<string, Blob | undefined>([['f1', new Blob(['png-bytes'])]])
  const { loadFile, open } = deferredLoadFile(store)
  const created: string[] = []
  const createUrl = (blob: Blob) => {
    const url = `blob:${blob.size}`
    created.push(url)
    return url
  }
  const revoked: string[] = []
  const cycle = createImageEntryCycle([{ fileId: 'f1', name: 'a.png' }], loadFile, createUrl, (u) => revoked.push(u))

  // resolve 前：换卡先清空，快照为空数组，周期仍有效。
  assert.deepEqual(cycle.entries, [])
  assert.equal(cycle.active, true)

  const slot = open('f1')
  slot.resolve()
  const results = await cycle.pending
  const entries = cycle.entries
  assert.equal(entries.length, 1)
  assert.ok(results[0]?.url?.startsWith('blob:'))
  assert.equal(created.length, 1)
  assert.deepEqual(revoked, [])
})

test('C4 协调器：旧周期 dispose 后晚 resolve，结果不回写快照', async () => {
  const store = new Map<string, Blob | undefined>([['f1', new Blob(['png-bytes'])]])
  const { loadFile, open } = deferredLoadFile(store)
  const createUrl = (blob: Blob) => `blob:${blob.size}`
  const cycle = createImageEntryCycle([{ fileId: 'f1', name: 'a.png' }], loadFile, createUrl, () => undefined)

  const slot = open('f1')
  // 先收口（卸载 / 换卡），再让旧请求晚到。
  const disposed = cycle.dispose()
  assert.equal(cycle.active, false)
  slot.resolve()
  await cycle.pending
  await disposed
  // 旧周期晚 resolve 不得覆盖快照；条目仍为空。
  assert.deepEqual(cycle.entries, [])
})

test('C4 协调器：dispose 只回收本周期 blob URL，不触碰其它周期 URL', async () => {
  const store = new Map<string, Blob | undefined>([
    ['f1', new Blob(['one'])],
    ['f2', new Blob(['two-two'])],
  ])
  const { loadFile, open } = deferredLoadFile(store)
  const createUrl = (blob: Blob) => `blob:${blob.size}`
  const revoked: string[] = []
  const cycleA = createImageEntryCycle([{ fileId: 'f1', name: 'a.png' }], loadFile, createUrl, (u) => revoked.push(u))
  const cycleB = createImageEntryCycle([{ fileId: 'f2', name: 'b.png' }], loadFile, createUrl, (u) => revoked.push(u))

  const slotA = open('f1')
  const slotB = open('f2')
  slotA.resolve()
  slotB.resolve()
  const resA = await cycleA.pending
  const resB = await cycleB.pending
  const urlA = resA[0]?.url
  const urlB = resB[0]?.url
  assert.ok(urlA && urlB && urlA !== urlB)

  await cycleA.dispose()
  // 只回收 A 周期 URL；B 周期 URL 未被 A 的收口触碰。
  assert.deepEqual(revoked, [urlA])
  await cycleB.dispose()
  assert.deepEqual(revoked, [urlA, urlB])
})
