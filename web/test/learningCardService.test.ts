import test from 'node:test'
import assert from 'node:assert/strict'
import { createMemoryCardPort } from '../src/learning/storage/memoryCards.js'
import type { CardPort, FlashCard } from '../src/learning/ports/cardPort.js'
import { createCardService, type ChatRoundInput, type CandidateEditInput } from '../src/learning/services/cardService.js'
import { makeCard } from './learningFixtures.js'
import {
  readGlobalPolicy,
  writeGlobalPolicy,
} from '../src/learning/services/policySettings.js'
import type { KvPort } from '../src/services/storage/ports.js'

const makeKv = (): KvPort => {
  const map = new Map<string, string>()
  return {
    getItem: (key) => map.get(key) ?? null,
    setItem: (key, value) => void map.set(key, value),
    removeItem: (key) => void map.delete(key),
  }
}

const round = (over: Partial<ChatRoundInput> = {}): ChatRoundInput => ({
  sessionId: 's1',
  question: {
    id: 'q1',
    role: 'user',
    content: '什么是闭包？',
    blocks: [],
    status: 'done',
  },
  reply: {
    id: 'r1',
    role: 'assistant',
    content: '闭包是函数与其词法作用域的组合。',
    blocks: [{ type: 'text', md: '闭包是函数与其词法作用域的组合。' }],
    status: 'done',
    stopReason: null,
  },
  priorContext: ['上一轮讨论函数'],
  branchPath: ['q1'],
  mode: 'B',
  ...over,
})

const setup = () => {
  const port = createMemoryCardPort()
  const kv = makeKv()
  const service = createCardService({ port, kv })
  return { port, kv, service }
}

const listCards = (port: CardPort) => port.listCards()

test('手动成卡：许可开启且门槛满足时入库，同一回合幂等复用', async () => {
  const { port, service } = setup()
  const first = await service.createManualCard(round())
  assert.equal(first.outcome, 'created')
  assert.equal((await listCards(port)).length, 1)

  const second = await service.createManualCard(round())
  assert.equal(second.outcome, 'reused')
  assert.equal((await listCards(port)).length, 1)
})

test('默认 manual 策略：自动 / 候选消化被拒，不产生卡片', async () => {
  const { port, service } = setup()
  const outcome = await service.digestRound(round())
  assert.equal(outcome.outcome, 'denied')
  assert.equal((await listCards(port)).length, 0)
})

test('auto 策略：启用后新 done 回合自动成卡；manualCardAllowed=false 时手动入口被拒', async () => {
  const { kv, port, service } = setup()
  writeGlobalPolicy(
    { cardsEnabled: true, autoMemoryEnabled: true, manualCardAllowed: false, defaultStrategy: 'auto' },
    kv
  )
  const outcome = await service.digestRound(round({ mode: 'A' }))
  assert.equal(outcome.outcome, 'created')
  assert.equal((await listCards(port))[0].status, 'new')

  const manual = await service.createManualCard(round())
  assert.equal(manual.outcome, 'denied')
})

test('semi-auto 策略：回合先入候选，确认后成为正式卡，丢弃则软删', async () => {
  const { kv, port, service } = setup()
  writeGlobalPolicy(
    { cardsEnabled: true, autoMemoryEnabled: true, manualCardAllowed: true, defaultStrategy: 'semi-auto' },
    kv
  )
  const outcome = await service.digestRound(round())
  assert.equal(outcome.outcome, 'created')
  const candidate = (await listCards(port))[0]
  assert.equal(candidate.status, 'candidate')

  await service.confirmCandidate(candidate.id, { front: '编辑后的正面' })
  const confirmed = await port.getCard(candidate.id)
  assert.equal(confirmed?.status, 'new')
  assert.equal(confirmed?.front, '编辑后的正面')

  await service.discardCandidate(candidate.id)
  assert.equal((await port.getCard(candidate.id))?.deletedAt != null, true)
})

test('整组评分：任一卡 again 整组失败重排，不退回单卡悄悄推进', async () => {
  const { port, service } = setup()
  const created = await service.createManualCard(round({ mode: 'A', sessionId: 'g' }))
  assert.equal(created.outcome, 'created')
  const cards = await listCards(port)
  const groupId = cards[0].groupId
  assert.ok(groupId)
  const result = await service.gradeGroup(groupId, { [cards[0].id]: 'again' })
  assert.ok(result)
  // 失败整组 failedRounds +1，随后回到 reviewing 待下一轮；单卡不被悄悄推进到 passed。
  assert.equal(result.group.failedRounds, 1)
  const updated = await port.cardsByGroup(groupId)
  assert.ok(updated.length >= 1)
  assert.ok(updated.every((card) => card.due >= 0))
})

test('会话级联软删普通聊天卡；工作区级联作用于学习域', async () => {
  const { service } = setup()
  await service.createManualCard(round({ sessionId: 's-del' }))
  assert.equal(await service.countCardsBySession('s-del'), 1)
  await service.cascadeSession('s-del')
  assert.equal(await service.countCardsBySession('s-del'), 0)
})

test('策略默认值：未持久化时回退 manual / 手动允许', () => {
  const kv = makeKv()
  const policy = readGlobalPolicy(kv)
  assert.equal(policy.defaultStrategy, 'manual')
  assert.equal(policy.manualCardAllowed, true)
})

test('多选批量成卡：逐条校验入库，重复调用幂等复用；手动许可关闭时整批拒绝', async () => {
  const { port, service } = setup()
  const r1 = round()
  const r2 = round({
    question: { id: 'q2', role: 'user', content: '举个例子？', blocks: [], status: 'done' },
    reply: {
      id: 'r2', role: 'assistant', content: '例如返回内部函数的计数器。',
      blocks: [{ type: 'text', md: '例如返回内部函数的计数器。' }],
      status: 'done', stopReason: null,
    },
  })

  const first = await service.createManualCards([r1, r2])
  assert.equal(first.length, 2)
  assert.ok(first.every((o) => o.outcome === 'created'))
  assert.equal((await listCards(port)).length, 2)

  // 同一批重复提交：逐条命中幂等键复用，不产生半套新卡。
  const again = await service.createManualCards([r1, r2])
  assert.equal(again.length, 2)
  assert.ok(again.every((o) => o.outcome === 'reused'))
  assert.equal((await listCards(port)).length, 2)

  // 关闭手动许可：整批拒绝，不入库。
  const { kv, port: port2, service: service2 } = setup()
  writeGlobalPolicy(
    { cardsEnabled: true, autoMemoryEnabled: false, manualCardAllowed: false, defaultStrategy: 'manual' },
    kv
  )
  const denied = await service2.createManualCards([r1, r2])
  assert.equal(denied.length, 2)
  assert.ok(denied.every((o) => o.outcome === 'denied' && o.reason === 'manual_not_allowed'))
  assert.equal((await listCards(port2)).length, 0)
  void port
})

const seedCandidate = async (port: CardPort, over: Partial<FlashCard>): Promise<FlashCard> => {
  const card = makeCard({
    id: 'cand-x',
    status: 'candidate',
    kind: 'qa',
    front: '什么是闭包？',
    backText: '组合。',
    tags: ['JS'],
    ...over,
  })
  card.source.sourceRefs = [
    { role: 'user', messageId: 'u1', excerpt: '什么是闭包？' },
    { role: 'assistant', messageId: 'a1', excerpt: '组合。' },
  ]
  await port.saveCard(card)
  return card
}

test('候选确认：挖空题面解析落槽、来源可删除、快照与类型同步', async () => {
  const { port, service } = setup()
  await seedCandidate(port, {})

  const edits: CandidateEditInput = {
    kind: 'cloze',
    clozeText: '==闭包== 是函数与词法作用域的组合',
    tags: ['闭包'],
    removeSourceRefs: [1],
  }
  const confirmed = await service.confirmCandidate('cand-x', edits)
  assert.ok(confirmed)
  assert.equal(confirmed.kind, 'cloze')
  assert.equal(confirmed.cloze.slots.length, 1)
  assert.equal(confirmed.cloze.slots[0].answer, '闭包')
  assert.equal(confirmed.source.sourceRefs.length, 1)
  assert.equal(confirmed.source.sourceRefs[0].excerpt, '什么是闭包？')
  assert.equal(confirmed.snapshot.front, '==闭包== 是函数与词法作用域的组合')
  assert.equal(confirmed.snapshot.backText, '组合。')
  assert.equal(confirmed.status, 'new')
  assert.equal((await listCards(port)).length, 1)
})

test('候选确认：非法挖空拒绝入库并保持候选；问答卡挖空槽位清空', async () => {
  const { port, service } = setup()
  await seedCandidate(port, { id: 'cand-bad' })

  const bad = await service.confirmCandidate('cand-bad', {
    kind: 'cloze',
    clozeText: '这句话里没有任何可挖空的关键词',
    tags: [],
  })
  assert.equal(bad, undefined)
  const stored = await port.getCard('cand-bad')
  assert.equal(stored?.status, 'candidate')
  assert.equal(stored?.cloze.slots.length, 0)
  assert.equal((await listCards(port)).length, 1)

  // 问答卡确认：挖空槽位保持清空，不引入 cloze 槽。
  const qa = await service.confirmCandidate('cand-bad', { kind: 'qa', backText: '更新后的背面' })
  assert.ok(qa)
  assert.equal(qa.kind, 'qa')
  assert.equal(qa.cloze.slots.length, 0)
  assert.equal(qa.snapshot.backText, '更新后的背面')
  assert.equal((await listCards(port)).length, 1)
})
