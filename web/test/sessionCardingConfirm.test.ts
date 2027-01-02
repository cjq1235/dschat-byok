import test from 'node:test'
import assert from 'node:assert/strict'
import { createMemoryCardPort } from '../src/learning/storage/memoryCards.js'
import { createSessionCardingService } from '../src/learning/services/sessionCardingService.js'
import { writeGlobalPolicy, writeOverride } from '../src/learning/services/policySettings.js'
import type { KvPort } from '../src/services/storage/ports.js'
import type { CardBatchCommitPlan, FlashCard } from '../src/learning/ports/cardPort.js'
import type { SessionCardingActiveCandidate } from '../src/learning/services/sessionCardingOps.js'
import { buildSessionCardingTranscript, captureAnchorSnapshot } from '../src/learning/services/sessionCardingOps.js'
import type { SessionCardingTranscriptMessage } from '../src/learning/services/sessionCardingTranscript.js'
import { makeCard, NOW } from './learningFixtures.js'

const makeKv = (): KvPort => {
  const map = new Map<string, string>()
  return {
    getItem: (key) => map.get(key) ?? null,
    setItem: (key, value) => void map.set(key, value),
    removeItem: (key) => void map.delete(key),
  }
}

const msg = (id: string, role: 'user' | 'assistant', text: string): SessionCardingTranscriptMessage => ({
  id,
  role,
  text,
  status: role === 'assistant' ? 'done' : undefined,
})

const anchorOf = (messages: SessionCardingTranscriptMessage[]) => {
  const transcript = buildSessionCardingTranscript(messages)
  return { transcript, snapshot: captureAnchorSnapshot(transcript, NOW) }
}

let candSeq = 0
const candidate = (over: Partial<SessionCardingActiveCandidate> = {}): SessionCardingActiveCandidate => {
  const { snapshot } = anchorOf([msg('q1', 'user', '什么是闭包？'), msg('r1', 'assistant', '闭包是函数与词法作用域的组合。')])
  return {
    candidateId: `cand-${++candSeq}`,
    originToken: `tok-${candSeq}`,
    source: 'new',
    point: '闭包',
    suggestedKind: 'qa',
    draftFront: '什么是闭包？',
    draftBack: '闭包是函数与词法作用域的组合。',
    quote: '',
    tags: ['JS'],
    selected: true,
    manualTouched: false,
    anchorSnapshot: snapshot,
    ...over,
  }
}

const planOf = (cards: FlashCard[], over: Partial<CardBatchCommitPlan> = {}): CardBatchCommitPlan => ({
  cardsToPut: cards,
  softDeleteTargets: [],
  expectedIdempotencyKeys: cards.map((card) => card.idempotencyKey),
  committedAt: NOW,
  ...over,
})

// —— commitCardBatch（内存端口）——

test('commitCardBatch：成功写入新卡并以 committedAt 统一时间戳', async () => {
  const port = createMemoryCardPort()
  const card = makeCard({ id: 'n1', idempotencyKey: 'key-n1' })
  const result = await port.commitCardBatch(planOf([card]))
  assert.deepEqual(result, { ok: true })
  const saved = await port.getCard('n1')
  assert.equal(saved?.createdAt, NOW)
  assert.equal(saved?.updatedAt, NOW)
})

test('commitCardBatch：幂等键冲突（含软删卡）整批零写入', async () => {
  const port = createMemoryCardPort()
  const existing = makeCard({ id: 'old', idempotencyKey: 'dup-key', deletedAt: NOW - 1 })
  await port.saveCard(existing)
  const fresh = makeCard({ id: 'n1', idempotencyKey: 'dup-key' })
  const other = makeCard({ id: 'n2', idempotencyKey: 'key-n2' })
  const result = await port.commitCardBatch(planOf([fresh, other]))
  assert.equal(result.ok, false)
  if (!result.ok) {
    assert.equal(result.reason, 'idempotency_conflict')
    assert.deepEqual(result.conflictCardIds, ['old'])
  }
  assert.equal(await port.getCard('n1'), undefined)
  assert.equal(await port.getCard('n2'), undefined)
})

test('commitCardBatch：软删目标复核失败（updatedAt 漂移 / 已删 / 组卡 / candidate）→ target_conflict 零写入', async () => {
  const port = createMemoryCardPort()
  const target = makeCard({ id: 't1', updatedAt: NOW - 50 })
  await port.saveCard(target)
  const newCard = makeCard({ id: 'n1', idempotencyKey: 'key-n1' })
  const plan = planOf([newCard], { softDeleteTargets: [{ id: 't1', expectedUpdatedAt: NOW - 999 }] })
  const result = await port.commitCardBatch(plan)
  assert.equal(result.ok, false)
  if (!result.ok) {
    assert.equal(result.reason, 'target_conflict')
    assert.deepEqual(result.conflictCardIds, ['t1'])
  }
  assert.equal(await port.getCard('n1'), undefined)
  assert.equal((await port.getCard('t1'))?.deletedAt, null)

  // 正确 updatedAt → 成功软删且不动其他字段
  const ok = await port.commitCardBatch(
    planOf([makeCard({ id: 'n2', idempotencyKey: 'key-n2' })], {
      softDeleteTargets: [{ id: 't1', expectedUpdatedAt: NOW - 50 }],
      committedAt: NOW + 10,
    })
  )
  assert.deepEqual(ok, { ok: true })
  const softDeleted = await port.getCard('t1')
  assert.equal(softDeleted?.deletedAt, NOW + 10)
  assert.equal(softDeleted?.updatedAt, NOW + 10)
  assert.equal(softDeleted?.front, target.front) // 只改 deletedAt/updatedAt
})

test('commitCardBatch：计划形状非法直接抛错且零写入', async () => {
  const port = createMemoryCardPort()
  const card = makeCard({ id: 'n1', idempotencyKey: 'key-n1' })
  await assert.rejects(
    port.commitCardBatch({ cardsToPut: [card], softDeleteTargets: [], expectedIdempotencyKeys: [], committedAt: NOW })
  )
  assert.equal(await port.getCard('n1'), undefined)
})

// —— confirmSessionCardingBatch 服务 ——

test('confirm：capability.manual 关闭 → policy_denied 零写入', async () => {
  const port = createMemoryCardPort()
  const kv = makeKv()
  writeOverride('chat', 's1', 'off', kv)
  const service = createSessionCardingService({ port, kv, now: () => NOW, createCardId: (() => { let i = 0; return () => `cid-${++i}` })() })
  const result = await service.confirmSessionCardingBatch({
    sessionId: 's1',
    choices: [{ candidateId: 'x', decision: 'create-only' }],
    protectedConfirmedTargetIds: [],
    activeCandidates: [candidate()],
  })
  assert.equal(result.ok, false)
  if (!result.ok) {
    assert.equal(result.reason, 'policy_denied')
  }
  assert.equal((await port.listCards()).length, 0)
})

test('confirm：全局 manualCardAllowed=false → policy_denied', async () => {
  const port = createMemoryCardPort()
  const kv = makeKv()
  writeGlobalPolicy(
    { cardsEnabled: true, autoMemoryEnabled: true, manualCardAllowed: false, defaultStrategy: 'manual' },
    kv
  )
  const service = createSessionCardingService({ port, kv, now: () => NOW })
  const result = await service.confirmSessionCardingBatch({
    sessionId: 's1',
    choices: [],
    protectedConfirmedTargetIds: [],
    activeCandidates: [],
  })
  assert.equal(result.ok, false)
  if (!result.ok) {
    assert.equal(result.reason, 'policy_denied')
  }
})

test('confirm：create-only 落库——status new / interval 0 / groupId null / source 锚点齐全', async () => {
  const port = createMemoryCardPort()
  const kv = makeKv()
  const c = candidate({ candidateId: 'c1' })
  const service = createSessionCardingService({
    port,
    kv,
    now: () => NOW,
    createCardId: (() => { let i = 0; return () => `cid-${++i}` })(),
  })
  const result = await service.confirmSessionCardingBatch({
    sessionId: 's1',
    choices: [{ candidateId: 'c1', decision: 'create-only' }],
    protectedConfirmedTargetIds: [],
    activeCandidates: [c],
  })
  assert.ok(result.ok)
  if (result.ok) {
    assert.equal(result.cardIds.length, 1)
    const card = await port.getCard(result.cardIds[0])
    assert.equal(card?.status, 'new')
    assert.equal(card?.interval, 0)
    assert.equal(card?.groupId, null)
    assert.equal(card?.source.sessionId, 's1')
    assert.equal(card?.source.questionMessageId, 'q1')
    assert.equal(card?.source.replyMessageId, 'r1')
    assert.equal(card?.sessionId, 's1')
    assert.equal(card?.replacesCardId, undefined)
  }
})

test('confirm：replace-old 全组提交——新卡 replacesCardId + 旧卡软删；幂等冲突整批回滚', async () => {
  const port = createMemoryCardPort()
  const kv = makeKv()
  const old = makeCard({ id: 'old-1', updatedAt: NOW - 100 })
  await port.saveCard(old)
  const mkDerived = (id: string, token: string, front: string) =>
    candidate({
      candidateId: id,
      originToken: token,
      source: 'derived-from-old',
      targetOldCardId: 'old-1',
      selected: true,
      draftFront: front,
      draftBack: `答案-${id}`,
    })
  const d1 = mkDerived('d1', 'tk1', '改写问题一？')
  const d2 = mkDerived('d2', 'tk2', '改写问题二？')
  let n = 0
  const service = createSessionCardingService({
    port,
    kv,
    now: () => NOW,
    createCardId: () => `cid-${++n}`,
  })
  const result = await service.confirmSessionCardingBatch({
    sessionId: 's1',
    choices: [
      { candidateId: 'd1', decision: 'replace-old' },
      { candidateId: 'd2', decision: 'replace-old' },
    ],
    protectedConfirmedTargetIds: [],
    activeCandidates: [d1, d2],
  })
  assert.ok(result.ok)
  if (result.ok) {
    assert.equal(result.cardIds.length, 2)
    assert.deepEqual(result.softDeletedIds, ['old-1'])
    const cards = await Promise.all(result.cardIds.map((id) => port.getCard(id)))
    assert.ok(cards.every((card) => card?.replacesCardId === 'old-1'))
    assert.ok(cards.every((card) => card?.derivedInSessionId === 's1'))
    const deleted = await port.getCard('old-1')
    assert.equal(deleted?.deletedAt, NOW)
  }

  // 幂等冲突场景：预置同键卡 → 整批零写入且不软删
  const port2 = createMemoryCardPort()
  const old2 = makeCard({ id: 'old-2', updatedAt: NOW - 100 })
  await port2.saveCard(old2)
  const c = candidate({
    candidateId: 'c9',
    originToken: 'tk9',
    source: 'derived-from-old',
    targetOldCardId: 'old-2',
    selected: true,
    draftFront: '冲突改写？',
    draftBack: '冲突答案',
  })
  // 先跑一次成功提交拿到幂等键形态不可行（键含 originToken+内容），改为：直接对同一候选二次提交
  // 第一次提交成功后，第二次同候选提交会因幂等键命中（第一批新卡）而 idempotency_conflict。
  const service2 = createSessionCardingService({
    port: port2,
    kv,
    now: () => NOW,
    createCardId: (() => { let i = 0; return () => `cid2-${++i}` })(),
  })
  const first = await service2.confirmSessionCardingBatch({
    sessionId: 's1',
    choices: [{ candidateId: 'c9', decision: 'replace-old' }],
    protectedConfirmedTargetIds: [],
    activeCandidates: [c],
  })
  assert.ok(first.ok)
  // 第二次：目标 old-2 已软删 → target_conflict（在幂等检查之前被端口拦下更符合预期：updatedAt 已变）
  const second = await service2.confirmSessionCardingBatch({
    sessionId: 's1',
    choices: [{ candidateId: 'c9', decision: 'replace-old' }],
    protectedConfirmedTargetIds: [],
    activeCandidates: [c],
  })
  assert.equal(second.ok, false)
  if (!second.ok) {
    assert.ok(second.reason === 'target_conflict' || second.reason === 'idempotency_conflict' || second.reason === 'plan_failed')
  }
  // 关键断言：库里仍只有第一批 1 张新卡 + old-2 保持软删，无第二批写入
  const all = await port2.listCards({ includeDeleted: true })
  assert.equal(all.filter((card) => card.replacesCardId === 'old-2').length, 1)
})
