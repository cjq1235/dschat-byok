import test from 'node:test'
import assert from 'node:assert/strict'
import {
  fromArchiveLearning,
  isV3Archive,
  LEARNING_PATHS,
  mergeImportedCard,
  toArchiveLearning,
} from '../src/learning/services/archiveMapping.js'
import { makeCard, makeGroup, makeQa, makeWorkspace } from './learningFixtures.js'

test('isV3Archive：≤3 为旧版无学习分区；4 及以上不是；未知版本不臆判为 v3', () => {
  assert.equal(isV3Archive(3), true)
  assert.equal(isV3Archive(2), true)
  assert.equal(isV3Archive(4), false)
  assert.equal(isV3Archive(undefined), false)
})

test('归档条目名固定，不与会话分区冲突', () => {
  assert.equal(LEARNING_PATHS.cards, 'learning_cards.json')
  assert.equal(LEARNING_PATHS.groups, 'learning_groups.json')
  assert.equal(LEARNING_PATHS.workspaces, 'learning_workspaces.json')
  assert.equal(LEARNING_PATHS.qas, 'learning_qas.json')
})

test('toArchive / fromArchive 往返：记录保留；损坏记录被丢弃', () => {
  const parts = {
    workspaces: [makeWorkspace()],
    qas: [makeQa()],
    groups: [makeGroup()],
    cards: [makeCard()],
  }
  const archive = toArchiveLearning(parts)
  const back = fromArchiveLearning(archive)
  assert.equal(back.workspaces.length, 1)
  assert.equal(back.qas.length, 1)
  assert.equal(back.groups.length, 1)
  assert.equal(back.cards.length, 1)

  const dirty = fromArchiveLearning({ cards: [{ id: 'ok' }, { foo: 1 }], qas: 'not-array' })
  assert.equal(dirty.cards.length, 1)
  assert.equal(dirty.qas.length, 0)
  assert.deepEqual(fromArchiveLearning(null), { workspaces: [], qas: [], groups: [], cards: [] })
})

test('mergeImportedCard：无本机记录 → inserted', () => {
  const incoming = makeCard()
  const { card, action } = mergeImportedCard(undefined, incoming)
  assert.equal(action, 'inserted')
  assert.equal(card.id, incoming.id)
})

test('mergeImportedCard：本机调度进度保留，不被归档覆盖；缺失内容字段补齐 → merged', () => {
  const existing = makeCard({
    interval: 999,
    ease: 1.8,
    due: 555,
    reps: 7,
    lapses: 2,
    status: 'review',
    front: '',
    backText: '',
  })
  const incoming = makeCard({
    interval: 1,
    ease: 2.5,
    due: 1,
    reps: 0,
    lapses: 0,
    front: '归档问题',
    backText: '归档回答',
  })
  const { card, action } = mergeImportedCard(existing, incoming)
  assert.equal(action, 'merged')
  assert.equal(card.interval, 999)
  assert.equal(card.ease, 1.8)
  assert.equal(card.due, 555)
  assert.equal(card.reps, 7)
  assert.equal(card.lapses, 2)
  assert.equal(card.status, 'review')
  assert.equal(card.front, '归档问题')
  assert.equal(card.backText, '归档回答')
})

test('mergeImportedCard：本机内容齐全 → kept，不产生改动', () => {
  const existing = makeCard()
  const incoming = makeCard({ front: '不同', backText: '不同' })
  const { card, action } = mergeImportedCard(existing, incoming)
  assert.equal(action, 'kept')
  assert.equal(card.front, existing.front)
})
