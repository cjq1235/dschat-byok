import test from 'node:test'
import assert from 'node:assert/strict'
import { createMemoryCardPort } from '../src/learning/storage/memoryCards.js'
import { makeCard, NOW } from './learningFixtures.js'

;(globalThis as Record<string, unknown>).__API_ORIGIN__ ??= 'https://api.deepseek.com'
// serviceRoot 组合根静态依赖 providers → api/client，需先注入 __API_ORIGIN__ 再动态导入。
const { __setCardPortForTest } = await import('../src/learning/storage/serviceRoot.js')
const { useCardsStore } = await import('../src/learning/state/cardsStore.js')

test('updateCard 只更新可编辑字段并同步持久化与视图状态', async (t) => {
  const port = createMemoryCardPort()
  t.after(__setCardPortForTest(port))
  const card = makeCard({ due: NOW + 60_000 })
  await port.saveCard(card)
  useCardsStore.setState({ cards: [card], candidates: [], dueCards: [] })

  await useCardsStore.getState().updateCard(card.id, {
    front: '**更新后的问题**',
    backText: '更新后的答案',
    tags: ['闭包', 'JavaScript'],
  })

  const saved = await port.getCard(card.id)
  assert.equal(saved?.front, '**更新后的问题**')
  assert.equal(saved?.backText, '更新后的答案')
  assert.deepEqual(saved?.tags, ['闭包', 'JavaScript'])
  assert.equal(saved?.due, card.due)
  assert.equal(saved?.interval, card.interval)
  assert.equal(saved?.status, card.status)
  assert.deepEqual(saved?.source, card.source)
  assert.deepEqual(saved?.snapshot, card.snapshot)
  assert.ok((saved?.updatedAt ?? 0) > card.updatedAt)
  assert.deepEqual(useCardsStore.getState().cards, [saved])
})

test('refreshDue 随当前时间重算到期队列并继续排除不可复习卡', (t) => {
  let now = NOW
  t.mock.method(Date, 'now', () => now)
  const due = makeCard({ id: 'due', due: NOW - 1 })
  const future = makeCard({ id: 'future', due: NOW + 60_000 })
  const candidate = makeCard({ id: 'candidate', status: 'candidate', due: NOW - 1 })
  const deleted = makeCard({ id: 'deleted', deletedAt: NOW, due: NOW - 1 })
  const suspended = makeCard({ id: 'suspended', status: 'suspended', due: NOW - 1 })
  const orphan = makeCard({ id: 'orphan', orphan: true, due: NOW - 1 })
  useCardsStore.setState({
    cards: [future, due, candidate, deleted, suspended, orphan],
    candidates: [],
    dueCards: [],
  })

  useCardsStore.getState().refreshDue()
  assert.deepEqual(useCardsStore.getState().dueCards.map((card) => card.id), ['due'])

  now += 60_001
  useCardsStore.getState().refreshDue()
  assert.deepEqual(useCardsStore.getState().dueCards.map((card) => card.id), ['due', 'future'])
})
