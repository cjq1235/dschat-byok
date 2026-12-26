import test from 'node:test'
import assert from 'node:assert/strict'
import { createMemoryCardPort } from '../src/learning/storage/memoryCards.js'
import { mergeLearningArchive } from '../src/learning/services/archiveImport.js'
import { structuralSvgGuard } from '../src/learning/services/svgSanitize.js'
import { makeCard, NOW } from './learningFixtures.js'

test('导入合并：新卡插入；同幂等键保留本机复习进度，仅补缺失内容', async () => {
  const port = createMemoryCardPort()
  const local = makeCard({
    id: 'local-1',
    idempotencyKey: 'chat:s1:q1:r1:h1',
    ease: 2.0,
    due: NOW + 86_400_000,
    reps: 3,
    lastRating: 'good',
    backText: '',
  })
  await port.saveCard(local)

  const incoming = [
    makeCard({
      id: 'local-1',
      idempotencyKey: 'chat:s1:q1:r1:h1',
      front: '归档正面',
      backText: '归档补充的回答',
      ease: 1.3,
      due: NOW,
      reps: 0,
    }),
    makeCard({
      id: 'new-1',
      idempotencyKey: 'chat:s2:q2:r2:h2',
      front: '全新卡片',
    }),
  ]

  const summary = await mergeLearningArchive(port, { cards: incoming, groups: [], workspaces: [], qas: [] })
  assert.equal(summary.cardsInserted, 1)
  assert.equal(summary.cardsMerged, 1)

  const merged = await port.getCard('local-1')
  assert.equal(merged?.ease, 2.0)
  assert.equal(merged?.reps, 3)
  assert.equal(merged?.due, NOW + 86_400_000)
  assert.equal(merged?.backText, '归档补充的回答')
})

test('导入合并：空归档（v3 旧包）不产生卡片；非卡记录缺失时补齐', async () => {
  const port = createMemoryCardPort()
  const summary = await mergeLearningArchive(port, {})
  assert.equal(summary.cardsInserted, 0)
  assert.equal(summary.cardsMerged, 0)
  assert.equal(summary.cardsKept, 0)

  const withGroup = await mergeLearningArchive(port, {
    cards: [],
    groups: [{ id: 'g-x', sourceKind: 'chat', sessionId: 's', firstAt: NOW, cardIds: [], mode: 'A', state: 'building', sealed: false, failedRounds: 0, createdAt: NOW, updatedAt: NOW }],
    workspaces: [],
    qas: [],
  })
  assert.equal(withGroup.groups, 1)
})

test('结构性守卫：空 SVG / 脚本 / 事件属性 / 伪协议拒绝', () => {
  assert.equal(structuralSvgGuard('').ok, false)
  assert.equal(structuralSvgGuard('<script>alert(1)</script>').ok, false)
  assert.equal(structuralSvgGuard('<svg onload="x()"/>').ok, false)
  assert.equal(structuralSvgGuard('<a href="javascript:alert(1)"/>').ok, false)
  assert.equal(structuralSvgGuard('<svg viewBox="0 0 10 10"><circle/></svg>').ok, true)
})
