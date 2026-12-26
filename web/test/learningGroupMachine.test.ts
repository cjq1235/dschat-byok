import test from 'node:test'
import assert from 'node:assert/strict'
import {
  activeCards,
  applyRoundResult,
  canTransition,
  evaluateRound,
  isOversized,
  missingCardIds,
  sealGroup,
  shouldSeal,
} from '../src/learning/services/groupMachine.js'
import { MAX_GROUP_SIZE } from '../src/learning/services/cardPolicy.js'
import { WINDOW_MS } from '../src/learning/services/srs.js'
import { makeCard, makeGroup, NOW } from './learningFixtures.js'
import type { CardGroup, FlashCard } from '../src/learning/ports/cardPort.js'

const cardsIn = (ids: string[], over: Partial<FlashCard> = {}): FlashCard[] =>
  ids.map((id) => makeCard({ id, groupId: 'g1', status: 'review', ...over }))

test('全部 ≥ good → 整组 passed', () => {
  const group = makeGroup({ cardIds: ['c1', 'c2'] })
  const cards = cardsIn(['c1', 'c2'])
  const verdict = evaluateRound(group, cards, { c1: 'good', c2: 'easy' })
  assert.equal(verdict.outcome, 'passed')
  assert.deepEqual(verdict.failedIds, [])
  assert.deepEqual(verdict.passedIds, ['c1', 'c2'])
})

test('任一 again → 整组 failed；失败卡入 failedIds', () => {
  const group = makeGroup({ cardIds: ['c1', 'c2', 'c3'] })
  const cards = cardsIn(['c1', 'c2', 'c3'])
  const verdict = evaluateRound(group, cards, { c1: 'good', c2: 'again', c3: 'good' })
  assert.equal(verdict.outcome, 'failed')
  assert.deepEqual(verdict.failedIds, ['c2'])
  assert.deepEqual(verdict.passedIds, ['c1', 'c3'])
})

test('任一 hard → 整组 failed', () => {
  const verdict = evaluateRound(makeGroup({ cardIds: ['c1', 'c2'] }), cardsIn(['c1', 'c2']), {
    c1: 'good',
    c2: 'hard',
  })
  assert.equal(verdict.outcome, 'failed')
})

test('未答（缺评分）→ 整组 failed，未答卡计入失败', () => {
  const group = makeGroup({ cardIds: ['c1', 'c2'] })
  const verdict = evaluateRound(group, cardsIn(['c1', 'c2']), { c1: 'good' })
  assert.equal(verdict.outcome, 'failed')
  assert.deepEqual(verdict.failedIds, ['c2'])
})

test('组登记了但记录缺失的卡：即使全好也不得自动 passed', () => {
  const group = makeGroup({ cardIds: ['c1', 'ghost'] })
  const cards = cardsIn(['c1'])
  const verdict = evaluateRound(group, cards, { c1: 'good' })
  assert.equal(verdict.outcome, 'failed')
  assert.deepEqual(verdict.missingIds, ['ghost'])
  assert.deepEqual(missingCardIds(group, cards), ['ghost'])
})

test('孤儿 / 暂停 / 软删卡排除出计数，不阻塞其余 active 卡通过', () => {
  const group = makeGroup({ cardIds: ['c1', 'orphan', 'susp', 'deleted'] })
  const cards = cardsIn(['c1', 'orphan', 'susp', 'deleted'])
  const marked = cards.map((c) => {
    if (c.id === 'orphan') {return { ...c, orphan: true }}
    if (c.id === 'susp') {return { ...c, status: 'suspended' as const }}
    if (c.id === 'deleted') {return { ...c, deletedAt: NOW }}
    return c
  })
  assert.equal(activeCards(group, marked).length, 1)
  const verdict = evaluateRound(group, marked, { c1: 'good' })
  assert.equal(verdict.outcome, 'passed')
  assert.ok(verdict.excludedIds.includes('orphan'))
})

test('applyRoundResult：passed → 组进入 passed，active 卡按 good 调度', () => {
  const group = makeGroup({ cardIds: ['c1', 'c2'] })
  const cards = cardsIn(['c1', 'c2'], { status: 'review', interval: DAY })
  const verdict = evaluateRound(group, cards, { c1: 'good', c2: 'good' })
  const { group: next, updatedCards } = applyRoundResult(group, cards, verdict, {}, NOW)
  assert.equal(next.state, 'passed')
  assert.equal(next.failedRounds, 0)
  assert.ok(updatedCards.every((c) => c.status === 'review'))
})

const DAY = 24 * 3600 * 1000

test('applyRoundResult：failed → failedRounds+1，失败卡重排置顶，组回到 reviewing', () => {
  const group: CardGroup = makeGroup({ cardIds: ['c1', 'c2'], state: 'reviewing' })
  const cards = cardsIn(['c1', 'c2'], { status: 'review', interval: DAY })
  const verdict = evaluateRound(group, cards, { c1: 'good', c2: 'again' })
  const { group: next, updatedCards } = applyRoundResult(group, cards, verdict, { c2: 'again' }, NOW)
  assert.equal(next.failedRounds, 1)
  assert.equal(next.state, 'reviewing')
  const failed = updatedCards.find((c) => c.id === 'c2')
  assert.equal(failed?.interval, 10 * 60 * 1000)
  assert.equal(failed?.status, 'learning')
})

test('canTransition：building→reviewing、reviewing→passed/failed、failed→reviewing 合法；archived 终态', () => {
  assert.equal(canTransition('building', 'reviewing'), true)
  assert.equal(canTransition('reviewing', 'passed'), true)
  assert.equal(canTransition('reviewing', 'failed'), true)
  assert.equal(canTransition('failed', 'reviewing'), true)
  assert.equal(canTransition('archived', 'reviewing'), false)
  assert.equal(canTransition('building', 'passed'), false)
})

test('shouldSeal：96h 到点封口；已封口不再触发；窗口内不封口', () => {
  const open = makeGroup({ firstAt: NOW - WINDOW_MS - 1000 })
  assert.equal(shouldSeal(open, NOW), true)
  const recent = makeGroup({ firstAt: NOW - WINDOW_MS + 1000 })
  assert.equal(shouldSeal(recent, NOW), false)
  const sealed = makeGroup({ sealed: true })
  assert.equal(shouldSeal(sealed, NOW), false)
})

test('sealGroup：building → reviewing 并置 sealed', () => {
  const sealed = sealGroup(makeGroup(), NOW)
  assert.equal(sealed.sealed, true)
  assert.equal(sealed.state, 'reviewing')
})

test('isOversized：软上限 30，31 张提示手动拆分，不静默截断', () => {
  assert.equal(isOversized(MAX_GROUP_SIZE), false)
  assert.equal(isOversized(MAX_GROUP_SIZE + 1), true)
})
