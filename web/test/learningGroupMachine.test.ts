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

test('TD-030：activeCards / evaluateRound 排除候选卡，缺评分与误传评分均不拖垮整组', () => {
  const group = makeGroup({ cardIds: ['c1', 'c2'] })
  const formal = makeCard({ id: 'c1', groupId: 'g1', status: 'review', interval: 10 * DAY, reps: 3 })
  const candidate = makeCard({ id: 'c2', groupId: 'g1', status: 'candidate' })
  const cards = [formal, candidate]

  assert.deepEqual(activeCards(group, cards).map((c) => c.id), ['c1'])

  const v1 = evaluateRound(group, cards, { c1: 'good' })
  assert.equal(v1.outcome, 'passed')
  assert.deepEqual(v1.failedIds, [])
  assert.deepEqual(v1.passedIds, ['c1'])
  assert.ok(v1.excludedIds.includes('c2'))
  assert.deepEqual(v1.missingIds, [])

  const v2 = evaluateRound(group, cards, { c1: 'good', c2: 'again' })
  assert.equal(v2.outcome, 'passed')
  assert.ok(!v2.failedIds.includes('c2'))
  assert.ok(!v2.passedIds.includes('c2'))
  assert.ok(v2.excludedIds.includes('c2'))
})

test('TD-030：applyRoundResult 在 passed / failed 轮对候选卡逐字段零写入', () => {
  const group = makeGroup({ cardIds: ['c1', 'c2'], state: 'reviewing' })
  const formal = makeCard({ id: 'c1', groupId: 'g1', status: 'review', interval: DAY, reps: 3 })
  const candidate = makeCard({ id: 'c2', groupId: 'g1', status: 'candidate' })
  const cards = [formal, candidate]

  const failedVerdict = evaluateRound(group, cards, { c1: 'again' })
  const failedRes = applyRoundResult(group, cards, failedVerdict, { c1: 'again' }, NOW)
  assert.deepEqual(failedRes.updatedCards.find((c) => c.id === 'c2'), candidate)
  assert.equal(failedRes.group.failedRounds, 1)
  assert.equal(failedRes.group.state, 'reviewing')
  const failedC1 = failedRes.updatedCards.find((c) => c.id === 'c1')
  assert.equal(failedC1?.interval, 600_000)
  assert.equal(failedC1?.status, 'learning')

  const passedVerdict = evaluateRound(group, cards, { c1: 'good' })
  const passedRes = applyRoundResult(group, cards, passedVerdict, { c1: 'good' }, NOW)
  assert.deepEqual(passedRes.updatedCards.find((c) => c.id === 'c2'), candidate)
  assert.equal(passedRes.group.state, 'passed')
  assert.equal(passedRes.updatedCards.find((c) => c.id === 'c1')?.status, 'review')
})

test('TD-030：全候选组 active 为空时按现状语义 passed；软删/恢复候选仍排除，确认后（new）纳入判定', () => {
  const candOnlyGroup = makeGroup({ cardIds: ['c2'] })
  const candOnly = makeCard({ id: 'c2', groupId: 'g1', status: 'candidate' })
  const v = evaluateRound(candOnlyGroup, [candOnly], {})
  assert.equal(v.outcome, 'passed')
  assert.deepEqual(v.passedIds, [])
  assert.deepEqual(v.excludedIds, ['c2'])

  const group = makeGroup({ cardIds: ['c1', 'deletedCand', 'restoredCand', 'confirmedCand'] })
  const cards = [
    makeCard({ id: 'c1', groupId: 'g1', status: 'review' }),
    makeCard({ id: 'deletedCand', groupId: 'g1', status: 'candidate', deletedAt: NOW }),
    makeCard({ id: 'restoredCand', groupId: 'g1', status: 'candidate', deletedAt: null }),
    makeCard({ id: 'confirmedCand', groupId: 'g1', status: 'new' }),
  ]
  assert.deepEqual(activeCards(group, cards).map((c) => c.id).sort(), ['c1', 'confirmedCand'])
  assert.equal(evaluateRound(group, cards, { c1: 'good' }).outcome, 'failed')
  assert.equal(evaluateRound(group, cards, { c1: 'good', confirmedCand: 'good' }).outcome, 'passed')
})

test('TD-030 附带修复：applyRoundResult 默认组主间隔只统计 active review 卡，排除软删 review 卡', () => {
  const group = makeGroup({ cardIds: ['c1', 'c2'], state: 'reviewing' })
  const cards = [
    makeCard({ id: 'c1', groupId: 'g1', status: 'review', interval: 10 * DAY, reps: 3 }),
    makeCard({ id: 'c2', groupId: 'g1', status: 'review', interval: 100 * DAY, reps: 3, deletedAt: NOW }),
  ]
  const verdict = evaluateRound(group, cards, { c1: 'good' })
  // 不传 gInterval：active 仅 1 张 review → groupInterval=null → c1 25D（若计入软删卡中位数 55D 会靠拢到 40D）。
  const { updatedCards } = applyRoundResult(group, cards, verdict, { c1: 'good' }, NOW)
  assert.equal(updatedCards.find((c) => c.id === 'c1')?.interval, 25 * DAY)
})

test('isOversized：软上限 30，31 张提示手动拆分，不静默截断', () => {
  assert.equal(isOversized(MAX_GROUP_SIZE), false)
  assert.equal(isOversized(MAX_GROUP_SIZE + 1), true)
})
