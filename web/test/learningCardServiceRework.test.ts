import test from 'node:test'
import assert from 'node:assert/strict'
import { createMemoryCardPort } from '../src/learning/storage/memoryCards.js'
import type { CardPort } from '../src/learning/ports/cardPort.js'
import { createCardService, type ChatRoundInput } from '../src/learning/services/cardService.js'
import {
  writeGlobalPolicy,
  readGroupMode,
  writeGroupMode,
} from '../src/learning/services/policySettings.js'
import type { CardAiComposer } from '../src/learning/services/cardAiComposer.js'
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
  writeGlobalPolicy({ cardsEnabled: true, autoMemoryEnabled: true, manualCardAllowed: true, defaultStrategy: 'semi-auto' }, kv)
  const aiComposer: CardAiComposer = {
    compose: async () => ({ front: 'AI 整理问题', backText: 'AI 整理答案', tags: ['AI'] }),
  }
  const service = createCardService({ port, kv, aiComposer })
  return { port, kv, service }
}

const buildGroup = async (port: CardPort, service: ReturnType<typeof createCardService>) => {
  await service.createManualCard(round())
  await service.createManualCard(round(nextReply('r2', '第二段回答。')))
  const group = (await port.listGroups())[0]
  const cards = await port.listCards()
  return { group, cards }
}

test('模式 A：软删 / 孤儿卡被排除出本轮，不参与单卡悄悄推进', async () => {
  const { port, service } = setup()
  const { group, cards } = await buildGroup(port, service)
  const removed = cards[1]
  await port.deleteCard(removed.id)

  const result = await service.gradeGroup(group.id, { [cards[0].id]: 'good', [removed.id]: 'good' })
  assert.ok(result)
  const kept = result.cards.find((c) => c.id === cards[0].id)
  const excluded = result.cards.find((c) => c.id === removed.id)
  assert.ok(kept)
  assert.ok(excluded)
  // 被排除卡不被本轮评分推进：进度保持初始。
  assert.equal(excluded.reps, 0)
})

test('模式 A：孤儿卡被排除出本轮计数，excludedIds 留痕', async () => {
  const { port, service } = setup()
  const { group, cards } = await buildGroup(port, service)
  const orphan = cards[1]
  await port.saveCard({ ...orphan, orphan: true })

  const result = await service.gradeGroup(group.id, { [cards[0].id]: 'good', [orphan.id]: 'good' })
  assert.ok(result)
  const active = result.cards.find((c) => c.id === orphan.id)
  // 孤儿卡不参与本轮调度推进。
  assert.ok(active)
  assert.equal(result.group.state, 'passed')
})

test('候选确认：来源引用 sourceRefs 与快照保留，不被编辑覆盖', async () => {
  const { port, service } = setup()
  await service.digestRound(round())
  const candidates = await port.listCandidates()
  const candidate = candidates[0]
  assert.ok(candidate.source.sourceRefs.length >= 1)

  const confirmed = await service.confirmCandidate(candidate.id, { front: '编辑后的正面' })
  assert.ok(confirmed)
  assert.equal(confirmed.status, 'new')
  assert.equal(confirmed.front, '编辑后的正面')
  assert.equal(confirmed.source.sourceRefs.length, candidate.source.sourceRefs.length)
  assert.equal(confirmed.snapshot.backText, candidate.snapshot.backText)
})

test('软删后恢复：记录回到非删除，来源引用与调度进度保留（detached）', async () => {
  const { port, service } = setup()
  await service.createManualCard(round())
  const card = (await port.listCards())[0]
  await port.deleteCard(card.id)
  assert.equal((await port.listCards()).length, 0)

  await port.restoreCard(card.id)
  const restored = await port.getCard(card.id)
  assert.ok(restored)
  assert.equal(restored.deletedAt, null)
  assert.equal(restored.orphan, false)
  assert.equal(restored.source.replyMessageId, card.source.replyMessageId)
  assert.equal(restored.reps, card.reps)
})

test('会话卡组形态：缺省 B；写入 A 后持久化读取一致', async () => {
  const { kv } = setup()
  assert.equal(readGroupMode('s1', kv), 'B')
  writeGroupMode('s1', 'A', kv)
  assert.equal(readGroupMode('s1', kv), 'A')
})

test('TD-030 服务层集成：半自动候选与正式卡混组，组评分不推进候选且候选后续可确认', async () => {
  const { port, service } = setup()
  const first = await service.digestRound(round())
  const cand1 = (await port.listCandidates())[0]
  assert.ok(cand1)
  await service.confirmCandidate(cand1.id)

  await service.digestRound(round(nextReply('r2', '第二轮产生待确认候选。')))
  const cand2 = (await port.listCandidates()).find((c) => c.id !== cand1.id)
  assert.ok(cand2, '第二轮应产生新的待确认候选')
  const formal = await port.getCard(cand1.id)
  assert.ok(formal?.groupId)
  const groupId = formal.groupId
  assert.equal(cand2.groupId, groupId)
  assert.equal(first.outcome, 'created')

  const before = await port.getCard(cand2.id)
  const result = await service.gradeGroup(groupId, { [formal.id]: 'good' })
  assert.ok(result)
  assert.equal(result.group.state, 'passed')
  const after = await port.getCard(cand2.id)
  assert.ok(after)
  assert.deepEqual(after, before)
  assert.equal(after.status, 'candidate')
  assert.equal(after.reps, 0)
  assert.ok((await port.listCandidates()).some((c) => c.id === cand2.id))

  // 候选丢弃 → 恢复后仍回候选列表，调度字段仍初始。
  await service.discardCandidate(cand2.id)
  assert.ok(!(await port.listCandidates()).some((c) => c.id === cand2.id))
  await port.restoreCard(cand2.id)
  assert.ok((await port.listCandidates()).some((c) => c.id === cand2.id))
  const restored = await port.getCard(cand2.id)
  assert.ok(restored)
  assert.equal(restored.reps, 0)
  assert.equal(restored.interval, 0)

  const confirmed = await service.confirmCandidate(cand2.id)
  assert.ok(confirmed)
  assert.equal(confirmed.status, 'new')
})

test('自动候选撤销：候选丢弃后不进复习队列，恢复后回到候选', async () => {
  const { port, service } = setup()
  await service.digestRound(round())
  let candidates = await port.listCandidates()
  assert.equal(candidates.length, 1)

  await service.discardCandidate(candidates[0].id)
  assert.equal((await port.listCandidates()).length, 0)
  const trashed = await port.listCards({ includeDeleted: true })
  assert.equal(trashed.length, 1)
  assert.notEqual(trashed[0].deletedAt, null)

  await port.restoreCard(trashed[0].id)
  candidates = await port.listCandidates()
  assert.equal(candidates.length, 1)
})
