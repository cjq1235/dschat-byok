import test from 'node:test'
import assert from 'node:assert/strict'
import { createMemoryCardPort } from '../src/learning/storage/memoryCards.js'
import { makeCard, makeGroup, makeQa, makeWorkspace } from './learningFixtures.js'

test('CardPort 内存实现：保存 / 读取 / 列表 / 按幂等键查找', async () => {
  const port = createMemoryCardPort()
  const card = makeCard()
  await port.saveCard(card)
  assert.equal((await port.getCard(card.id))?.id, card.id)
  assert.equal((await port.findByIdempotencyKey(card.idempotencyKey))?.id, card.id)
  assert.equal((await port.listCards()).length, 1)
})

test('软删 / 恢复：删除后默认列表隐藏，可恢复', async () => {
  const port = createMemoryCardPort()
  const card = makeCard({ id: 'd1' })
  await port.saveCard(card)
  await port.deleteCard('d1')
  assert.equal((await port.listCards()).length, 0)
  assert.equal((await port.listCards({ includeDeleted: true })).length, 1)
  await port.restoreCard('d1')
  assert.equal((await port.listCards()).length, 1)
})

test('来源级联：按会话 / 工作区软删卡片；按回复查询返回记录（含软删，由调用方过滤）', async () => {
  const port = createMemoryCardPort()
  const chat = makeCard({ id: 'c1', sessionId: 's9', replyMessageId: 'r9' })
  const learning = makeCard({
    id: 'l1',
    sourceKind: 'learning',
    workspaceId: 'ws9',
    sessionId: undefined,
    replyMessageId: 'lr9',
    source: { kind: 'learning', workspaceId: 'ws9', qaRecordId: 'qa9', replyMessageId: 'lr9', sourceHash: 'h', sourceRefs: [], capturedAt: 1 },
  })
  await port.saveCard(chat)
  await port.saveCard(learning)

  await port.deleteCardsBySession('s9')
  const chatAfter = await port.listCards({ includeDeleted: true, sourceKind: 'chat' })
  assert.equal(chatAfter.length, 1)
  assert.ok(chatAfter[0].deletedAt != null)

  await port.deleteCardsByWorkspace('ws9')
  const all = await port.listCards({ includeDeleted: true })
  assert.ok(all.every((c) => c.deletedAt != null))

  const byAnswer = await port.cardsByAnswer('r9')
  assert.equal(byAnswer.length, 1)
  assert.ok(byAnswer[0].deletedAt != null)
})

test('候选列表：只返回 candidate 且未删除', async () => {
  const port = createMemoryCardPort()
  await port.saveCard(makeCard({ id: 'k1', status: 'candidate' }))
  await port.saveCard(makeCard({ id: 'k2', status: 'new' }))
  await port.saveCard(makeCard({ id: 'k3', status: 'candidate', deletedAt: 1 }))
  const candidates = await port.listCandidates()
  assert.deepEqual(candidates.map((c) => c.id), ['k1'])
})

test('幂等查询保留软删记录，供 digest 重放去重', async () => {
  const port = createMemoryCardPort()
  const card = makeCard({ id: 'soft-deleted', status: 'candidate', deletedAt: 1 })
  await port.saveCard(card)
  assert.equal((await port.findByIdempotencyKey(card.idempotencyKey))?.id, card.id)
})

test('组 / 工作区 / QA 记录读写', async () => {
  const port = createMemoryCardPort()
  const group = makeGroup()
  await port.saveGroup(group)
  assert.equal((await port.listGroups()).length, 1)
  await port.saveCard(makeCard({ id: 'g-card', groupId: group.id }))
  assert.equal((await port.cardsByGroup(group.id)).length, 1)

  const ws = makeWorkspace()
  await port.saveWorkspace(ws)
  assert.equal((await port.listWorkspaces()).length, 1)
  await port.deleteWorkspace(ws.id)
  assert.equal((await port.listWorkspaces()).length, 0)

  const qa = makeQa()
  await port.saveQa(qa)
  assert.equal((await port.listQas('ws1')).length, 1)
  await port.deleteQa('ws1', 'qa1')
  assert.equal((await port.listQas()).length, 0)
})

test('过滤：按 sourceKind / orphan / status 过滤', async () => {
  const port = createMemoryCardPort()
  await port.saveCard(makeCard({ id: 'x1', sourceKind: 'chat', orphan: true }))
  await port.saveCard(makeCard({ id: 'x2', sourceKind: 'learning', orphan: false, source: { kind: 'learning', workspaceId: 'w', qaRecordId: 'q', sourceHash: 'h', sourceRefs: [], capturedAt: 1 } }))
  assert.equal((await port.listCards({ sourceKind: 'learning' })).length, 1)
  assert.equal((await port.listCards({ orphan: true })).length, 1)
  assert.equal((await port.listCards({ status: 'new' })).length, 2)
})
