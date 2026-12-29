import test from 'node:test'
import assert from 'node:assert/strict'
import { mapCardsToApkg } from '../src/learning/services/apkg/apkgMapping.js'
import { makeCard } from './learningFixtures.js'


const map = (cards: Parameters<typeof mapCardsToApkg>[0]) => mapCardsToApkg(cards)

test('映射：过滤软删与候选卡，suspended / orphan 照常导出', () => {
  const active = makeCard({ id: 'active', front: '正式问题' })
  const trashed = makeCard({ id: 'trashed', front: '回收站问题', deletedAt: 1_700_000_000_001 })
  const candidate = makeCard({ id: 'cand', front: '候选问题', status: 'candidate' })
  const suspended = makeCard({ id: 'susp', front: '挂起问题', status: 'suspended' })
  const orphan = makeCard({ id: 'orph', front: '孤儿问题', orphan: true })

  const result = map([active, trashed, candidate, suspended, orphan])
  const fronts = result.notes.map((n) => n.fields[0])
  assert.ok(fronts.includes('正式问题'))
  assert.ok(fronts.includes('挂起问题'))
  assert.ok(fronts.includes('孤儿问题'))
  assert.ok(!fronts.includes('回收站问题'))
  assert.ok(!fronts.includes('候选问题'))
  assert.equal(result.notes.length, 3)
})

test('映射：qa 落 Basic（Front/Back，单卡 ord=0）', () => {
  const card = makeCard({ front: '什么是蒸发？', backText: '液态变为气态。' })
  const [note] = map([card]).notes
  assert.equal(note.modelKind, 'qa')
  assert.deepEqual(note.fields, ['什么是蒸发？', '液态变为气态。'])
  assert.deepEqual(note.clozeSlotOrds, [0])
  assert.equal(note.sfld, '什么是蒸发？')
})

test('映射：cloze 转 Anki {{cN::answer}}，每槽一卡， ord 0 基', () => {
  const card = makeCard({
    kind: 'cloze',
    front: 'SM-2 中 ==again== 会 ==重置间隔== 并增加 lapses',
    backText: 'again 评分拉低难度',
    cloze: {
      slots: [
        { key: 's0', answer: 'again', hint: '' },
        { key: 's1', answer: '重置间隔', hint: '' },
      ],
    },
  })
  const [note] = map([card]).notes
  assert.equal(note.modelKind, 'cloze')
  assert.equal(note.fields[0], 'SM-2 中 {{c1::again}} 会 {{c2::重置间隔}} 并增加 lapses')
  assert.equal(note.fields[1], 'again 评分拉低难度')
  assert.deepEqual(note.clozeSlotOrds, [0, 1])
})

test('映射：标签归一非法字符为 _，组标签降级为 deepchat:group:<id>', () => {
  const card = makeCard({ tags: ['A B', 'ok-tag', '基础'], groupId: 'g:x/y' })
  const [note] = map([card]).notes
  assert.deepEqual(note.tags, ['A_B', 'ok-tag', '基础', 'deepchat:group:g:x_y'])
})

test('映射：脱敏——输出不含内部 card.id / sessionId / messageId 原文', () => {
  const card = makeCard({
    id: 'card-secret-001',
    front: '公开问题',
    backText: '公开答案',
    source: {
      kind: 'chat',
      sessionId: 'session-secret-9',
      questionMessageId: 'q-secret-9',
      replyMessageId: 'r-secret-9',
      sourceHash: 'abc',
      sourceRefs: [],
      capturedAt: 1_700_000_000_000,
    },
    sessionId: 'session-secret-9',
    replyMessageId: 'r-secret-9',
  })
  const result = map([card])
  const serialized = JSON.stringify(result)
  assert.ok(!serialized.includes('card-secret-001'))
  assert.ok(!serialized.includes('session-secret-9'))
  assert.ok(!serialized.includes('q-secret-9'))
  assert.ok(!serialized.includes('r-secret-9'))
})

test('映射：含图卡 / diagram / 视图块计入 mediaRequestsCount，媒体请求随笔记保留', () => {
  const plain = makeCard({ id: 'plain', front: '纯文本' })
  const withImage = makeCard({
    id: 'img',
    front: '带图卡',
    images: [{ fileId: 'f1', name: 'a.png', mime: 'image/png' }],
  })
  const diagram = makeCard({ id: 'diag', front: '图解卡', kind: 'diagram' })
  const viewBlock = makeCard({
    id: 'view',
    front: '视图块卡',
    backBlocks: [{ type: 'view', kind: 'raw-svg', svg: '<svg viewBox="0 0 10 10"></svg>' }],
  })
  const result = map([plain, withImage, diagram, viewBlock])
  assert.equal(result.mediaRequestsCount, 2)
  assert.equal(result.notes.length, 4)
  // 含图卡仍落 Basic，不携带原始文件名。
  const imgNote = result.notes.find((n) => n.fields[0] === '带图卡')
  assert.equal(imgNote?.modelKind, 'qa')
  assert.ok(!JSON.stringify(result.notes).includes('a.png'))
})

test('映射：cloze 槽位全部未命中标记时退化为 Basic，不产无 cloze 标记的 Cloze 笔记', () => {
  const card = makeCard({
    kind: 'cloze',
    front: '没有显式标记的题面',
    cloze: { slots: [{ key: 's0', answer: '不存在的词', hint: '' }] },
  })
  const [note] = map([card]).notes
  assert.equal(note.modelKind, 'qa')
  assert.deepEqual(note.clozeSlotOrds, [0])
})

test('映射：due 序位跟随 createdAt 升序，而非入参/UUID 顺序（M1）', () => {
  const later = makeCard({ id: 'uuid-b', front: '晚成卡', createdAt: 2_000 })
  const earlier = makeCard({ id: 'uuid-a', front: '早成卡', createdAt: 1_000 })
  // 入参顺序：晚 → 早（与 createdAt 相反）；映射后序位必须按 createdAt 早 → 晚。
  const result = map([later, earlier])
  assert.deepEqual(
    result.notes.map((n) => n.fields[0]),
    ['早成卡', '晚成卡']
  )
})

test('映射：cloze 答案含 $ 特殊模式字符时逐字保留（M2）', () => {
  const answers = ["$'", '$`', '$$', '$&', '$1']
  const front = answers.map((a) => `==${a}==`).join(' 与 ')
  const card = makeCard({
    kind: 'cloze',
    front,
    cloze: { slots: answers.map((answer, i) => ({ key: `s${i}`, answer, hint: '' })) },
  })
  const [note] = map([card]).notes
  const expected = answers.map((a, i) => `{{c${i + 1}::${a}}}`).join(' 与 ')
  assert.equal(note.fields[0], expected)
  assert.deepEqual(note.clozeSlotOrds, [0, 1, 2, 3, 4])
})
