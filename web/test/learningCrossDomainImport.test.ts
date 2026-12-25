import test from 'node:test'
import assert from 'node:assert/strict'
import { createMemoryCardPort } from '../src/learning/storage/memoryCards.js'
import type { CardPort } from '../src/learning/ports/cardPort.js'
import { planLearningArchive } from '../src/learning/services/archiveImport.js'
import { makeCard, makeGroup, makeWorkspace, makeQa, NOW } from './learningFixtures.js'

test('跨域导入：规划阶段只读，不写主存储；批次计数正确', async () => {
  const port = createMemoryCardPort()
  const raw = {
    cards: [makeCard({ id: 'c1', idempotencyKey: 'chat:s1:q1:r1:h1' })],
    groups: [makeGroup({ id: 'g1' })],
    workspaces: [makeWorkspace({ id: 'w1' })],
    qas: [
      makeQa({
        id: 'qa1',
        workspaceId: 'w1',
        sessionId: 'default',
        questionMessageId: 'lq1',
        replyMessageId: 'lr1',
        replyParentId: null,
        q: '问题',
        text: '回答',
        blocks: [],
        status: 'done',
        sourceHash: '00000000',
        createdAt: NOW,
      }),
    ],
  }

  const planned = await planLearningArchive(port, raw)

  // 规划未触达主存储：卡 / 组 / 工作区 / QA 均仍为空。
  assert.equal((await port.listCards({ includeDeleted: true })).length, 0)
  assert.equal((await port.listGroups()).length, 0)
  assert.equal((await port.listWorkspaces()).length, 0)
  assert.equal((await port.listQas()).length, 0)

  assert.equal(planned.summary.cardsInserted, 1)
  assert.equal(planned.summary.groups, 1)
  assert.equal(planned.summary.workspaces, 1)
  assert.equal(planned.summary.qas, 1)
  assert.equal(planned.batch.cards.length, 1)
})

test('跨域导入：校验失败在提交前抛出，主存储零写入', async () => {
  const inner = createMemoryCardPort()
  const writes: string[] = []
  const port: CardPort = {
    ...inner,
    async commitLearningBatch() {
      writes.push('commit')
    },
  }

  const bad = {
    cards: [makeCard({ id: 'bad', idempotencyKey: '' })],
    groups: [],
    workspaces: [],
    qas: [],
  }
  await assert.rejects(() => planLearningArchive(port, bad), /idempotencyKey|invalid_record/)
  assert.deepEqual(writes, [])
  assert.equal((await inner.listCards()).length, 0)
})

test('跨域导入：规划出的批次可并入会话提交；重复导入不重复建卡', async () => {
  const source = createMemoryCardPort()
  await source.saveCard(
    makeCard({ id: 'c1', ease: 2.1, reps: 5, interval: 86_400_000, status: 'review' })
  )

  const target = createMemoryCardPort()
  const first = await planLearningArchive(target, {
    cards: await source.listCards({ includeDeleted: true }),
    groups: [],
    workspaces: [],
    qas: [],
  })
  await target.commitLearningBatch(first.batch)
  assert.equal(first.summary.cardsInserted, 1)

  const second = await planLearningArchive(target, {
    cards: await source.listCards({ includeDeleted: true }),
    groups: [],
    workspaces: [],
    qas: [],
  })
  await target.commitLearningBatch(second.batch)
  assert.equal(second.summary.cardsKept, 1)
  assert.equal((await target.listCards()).length, 1)
  const restored = await target.getCard('c1')
  assert.equal(restored?.ease, 2.1)
  assert.equal(restored?.reps, 5)
  assert.equal(restored?.interval, 86_400_000)
})
