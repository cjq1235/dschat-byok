import test from 'node:test'
import assert from 'node:assert/strict'
import { createMemoryCardPort } from '../src/learning/storage/memoryCards.js'
import type { CardPort, CardGroup, FlashCard } from '../src/learning/ports/cardPort.js'
import { createCardService, type ChatRoundInput } from '../src/learning/services/cardService.js'
import { WINDOW_MS } from '../src/learning/services/srs.js'
import { readGlobalPolicy, writeGlobalPolicy, writeOverride } from '../src/learning/services/policySettings.js'
import type { KvPort } from '../src/services/storage/ports.js'

const makeKv = (): KvPort => {
  const map = new Map<string, string>()
  return {
    getItem: (k) => map.get(k) ?? null,
    setItem: (k, v) => void map.set(k, v),
    removeItem: (k) => void map.delete(k),
  }
}

const round = (over: Partial<ChatRoundInput> = {}): ChatRoundInput => ({
  sessionId: 's1',
  question: { id: 'q1', role: 'user', content: '什么是闭包？', blocks: [], status: 'done' },
  reply: {
    id: 'r1',
    role: 'assistant',
    content: '闭包是函数与其词法作用域的组合。',
    blocks: [{ type: 'text', md: '闭包是函数与其词法作用域的组合。' }],
    status: 'done',
    stopReason: null,
  },
  priorContext: [],
  branchPath: ['q1'],
  mode: 'A',
  ...over,
})

const nextReply = (id: string, text: string): Partial<ChatRoundInput> => ({
  reply: {
    id,
    role: 'assistant',
    content: text,
    blocks: [{ type: 'text', md: text }],
    status: 'done',
    stopReason: null,
  },
  question: { id: `q-${id}`, role: 'user', content: `问题 ${id}`, blocks: [], status: 'done' },
})

const setup = () => {
  const port = createMemoryCardPort()
  const kv = makeKv()
  writeGlobalPolicy({ cardsEnabled: true, autoMemoryEnabled: false, manualCardAllowed: true, defaultStrategy: 'manual' }, kv)
  const service = createCardService({ port, kv })
  return { port, kv, service }
}

const onlyGroup = async (port: CardPort): Promise<CardGroup> => (await port.listGroups())[0]

const findCard = async (port: CardPort, replyId: string): Promise<FlashCard> => {
  const card = (await port.listCards()).find((c) => c.replyMessageId === replyId)
  assert.ok(card)
  return card as FlashCard
}

test('模式 A：窗口内新回合追加到同一连续组', async () => {
  const { port, service } = setup()
  const a = await service.createManualCard(round())
  const b = await service.createManualCard(round(nextReply('r2', '第二段回答。')))
  assert.equal(a.outcome, 'created')
  assert.equal(b.outcome, 'created')
  const groups = await port.listGroups()
  assert.equal(groups.length, 1)
  const cards = await port.listCards()
  assert.equal(cards[0].groupId, groups[0].id)
  assert.equal(cards[1].groupId, groups[0].id)
  assert.equal(groups[0].cardIds.length, 2)
})

test('模式 A：超 96h 的旧组不复用，另起新组并封口旧组（R1 反例）', async () => {
  const { port, service } = setup()
  await service.createManualCard(round())
  const old = await onlyGroup(port)
  // 把旧组首条时间拨到超窗，但未封口，验证服务层不会被绕过。
  await port.saveGroup({ ...old, firstAt: Date.now() - WINDOW_MS - 1000, sealed: false, state: 'building' })

  await service.createManualCard(round(nextReply('r2', '超窗后的回答。')))
  const groups = await port.listGroups()
  assert.equal(groups.length, 2)
  const second = await findCard(port, 'r2')
  const [sealedOld, fresh] = groups
  assert.notEqual(second.groupId, old.id)
  assert.equal(second.groupId, fresh.id)
  assert.equal(sealedOld.id, old.id)
  assert.equal(sealedOld.sealed, true)
})

test('模式 A：已封口的旧组不复用，另起新组', async () => {
  const { port, service } = setup()
  await service.createManualCard(round())
  const old = await onlyGroup(port)
  await port.saveGroup({ ...old, sealed: true, state: 'reviewing' })

  await service.createManualCard(round(nextReply('r2', '封口后的回答。')))
  const groups = await port.listGroups()
  assert.equal(groups.length, 2)
  const second = await findCard(port, 'r2')
  assert.equal(second.groupId, groups[1].id)
})

test('模式 A：超过软上限 30 的旧组不再追加，另起新组', async () => {
  const { port, service } = setup()
  await service.createManualCard(round())
  const old = await onlyGroup(port)
  // 31 张登记卡：超过软上限 30。
  await port.saveGroup({ ...old, cardIds: Array.from({ length: 31 }, (_, i) => `c${i}`) })

  await service.createManualCard(round(nextReply('r2', '超大组之后的回答。')))
  const groups = await port.listGroups()
  assert.equal(groups.length, 2)
  const second = await findCard(port, 'r2')
  assert.equal(second.groupId, groups[1].id)
})

test('模式 B：独立卡不挂组，groupId 为 null', async () => {
  const { port, service } = setup()
  await service.createManualCard(round({ mode: 'B' }))
  await service.createManualCard(round({ mode: 'B', ...nextReply('r2', '第二段。') }))
  assert.equal((await port.listGroups()).length, 0)
  for (const card of await port.listCards()) {
    assert.equal(card.groupId, null)
  }
})

test('off 覆盖：手动成卡被拒，不产生组或卡', async () => {
  const { port, kv, service } = setup()
  writeOverride('chat', 's1', 'off', kv)
  const out = await service.createManualCard(round())
  assert.equal(out.outcome, 'denied')
  assert.equal((await port.listCards()).length, 0)
  assert.equal((await port.listGroups()).length, 0)
  // 策略读取默认位不被覆盖污染。
  assert.equal(readGlobalPolicy(kv).defaultStrategy, 'manual')
})
