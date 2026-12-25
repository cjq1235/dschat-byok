import test from 'node:test'
import assert from 'node:assert/strict'
import { createMemoryCardPort } from '../src/learning/storage/memoryCards.js'
import type { CardPort, LearningImportBatch } from '../src/learning/ports/cardPort.js'
import { mergeLearningArchive } from '../src/learning/services/archiveImport.js'
import { toArchiveLearning } from '../src/learning/services/archiveMapping.js'
import { makeCard, makeGroup, makeWorkspace, NOW } from './learningFixtures.js'

/** 提交阶段强制失败的包装端口：模拟单批事务中途中断。 */
const failingCommitPort = (inner: CardPort): CardPort => ({
  ...inner,
  async commitLearningBatch(): Promise<void> {
    throw new Error('injected commit failure')
  },
})

test('R2：提交中途失败整体回滚，本机零新增 / 零改动', async () => {
  const inner = createMemoryCardPort()
  // 本机既有一张卡，导入不得破坏它。
  await inner.saveCard(makeCard({ id: 'local-1', ease: 2.1, reps: 5, interval: 1234 }))
  const port = failingCommitPort(inner)

  const incoming = {
    cards: [makeCard({ id: 'new-1', idempotencyKey: 'chat:s2:q2:r2:h2' })],
    groups: [makeGroup({ id: 'g-new' })],
    workspaces: [],
    qas: [],
  }

  await assert.rejects(() => mergeLearningArchive(port, incoming), /injected commit failure/)

  const cards = await inner.listCards({ includeDeleted: true })
  assert.equal(cards.length, 1)
  const local = cards[0]
  assert.equal(local.id, 'local-1')
  assert.equal(local.ease, 2.1)
  assert.equal(local.reps, 5)
  assert.equal(local.interval, 1234)
  assert.equal((await inner.listGroups()).length, 0)
})

test('R2：校验失败在写主存储前抛出，本机不留半套记录', async () => {
  const inner = createMemoryCardPort()
  const writes: string[] = []
  const port: CardPort = {
    ...inner,
    async commitLearningBatch(batch: LearningImportBatch): Promise<void> {
      writes.push('commit')
      return inner.commitLearningBatch(batch)
    },
  }
  // 缺 idempotencyKey：阶段一校验即拒绝。
  const bad = {
    cards: [makeCard({ id: 'bad-1', idempotencyKey: '' })],
    groups: [],
    workspaces: [],
    qas: [],
  }
  await assert.rejects(() => mergeLearningArchive(port, bad), /idempotencyKey|invalid_record/)
  assert.deepEqual(writes, [])
  assert.equal((await inner.listCards()).length, 0)
})

test('v4 往返：导出 → 新库导入 → 进度保留；重复导入不重复建卡', async () => {
  const source = createMemoryCardPort()
  const localCard = makeCard({
    id: 'c1',
    ease: 2.1,
    reps: 7,
    interval: 86_400_000,
    status: 'review',
    lastRating: 'good',
    history: [{ at: NOW - 1000, rating: 'good' as const, interval: 86_400_000, due: NOW }],
  })
  await source.saveCard(localCard)
  await source.saveGroup(makeGroup({ id: 'g1', cardIds: ['c1'] }))
  await source.saveWorkspace(makeWorkspace({ id: 'w1' }))
  await source.saveQa({
    id: 'qa1',
    workspaceId: 'w1',
    sessionId: 'default',
    questionMessageId: 'lq1',
    replyMessageId: 'lr1',
    replyParentId: null,
    q: '学习问题',
    text: '学习回答',
    blocks: [],
    status: 'done',
    sourceHash: '00000000',
    createdAt: NOW,
  })

  const archived = toArchiveLearning({
    cards: await source.listCards({ includeDeleted: true }),
    groups: await source.listGroups(),
    workspaces: await source.listWorkspaces(),
    qas: await source.listQas(),
  })

  const target = createMemoryCardPort()
  const first = await mergeLearningArchive(target, archived)
  assert.equal(first.cardsInserted, 1)
  assert.equal(first.groups, 1)
  assert.equal(first.workspaces, 1)
  assert.equal(first.qas, 1)

  const restored = await target.getCard('c1')
  assert.equal(restored?.ease, 2.1)
  assert.equal(restored?.reps, 7)
  assert.equal(restored?.interval, 86_400_000)
  assert.equal(restored?.history.length, 1)

  // 重复导入：卡 kept，组 / 工作区 / QA 不重复补齐。
  const second = await mergeLearningArchive(target, archived)
  assert.equal(second.cardsKept, 1)
  assert.equal(second.groups, 0)
  assert.equal(second.workspaces, 0)
  assert.equal(second.qas, 0)
  assert.equal((await target.listCards()).length, 1)
  assert.equal((await target.listGroups()).length, 1)
  assert.equal((await target.listWorkspaces()).length, 1)
  assert.equal((await target.listQas()).length, 1)
})
