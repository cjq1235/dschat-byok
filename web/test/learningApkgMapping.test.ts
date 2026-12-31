import test from 'node:test'
import assert from 'node:assert/strict'
import { escapeAnkiField, mapCardsToApkg } from '../src/learning/services/apkg/apkgMapping.js'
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

test('映射：兜底关键词重叠 / 重复槽位不生成嵌套 {{cN}}，ords 与实际命中一致', () => {
  const overlap = makeCard({
    kind: 'cloze',
    front: '如何比较光合作用与光合的区别？',
    cloze: {
      slots: [
        { key: 's0', answer: '光合作用', hint: '' },
        { key: 's1', answer: '光合', hint: '' },
      ],
    },
  })
  const [n1] = map([overlap]).notes
  assert.equal(n1.modelKind, 'cloze')
  assert.equal(n1.fields[0], '如何比较{{c1::光合作用}}与{{c2::光合}}的区别？')
  assert.deepEqual(n1.clozeSlotOrds, [0, 1])

  const dup = makeCard({
    kind: 'cloze',
    front: '水循环包括蒸发环节。',
    cloze: {
      slots: [
        { key: 's0', answer: '蒸发', hint: '' },
        { key: 's1', answer: '蒸发', hint: '' },
      ],
    },
  })
  const [n2] = map([dup]).notes
  assert.equal(n2.modelKind, 'cloze')
  assert.equal(n2.fields[0], '水循环包括{{c1::蒸发}}环节。')
  assert.deepEqual(n2.clozeSlotOrds, [0])

  const nestedOnly = makeCard({
    kind: 'cloze',
    front: '光合作用很重要',
    cloze: {
      slots: [
        { key: 's0', answer: '光合作用', hint: '' },
        { key: 's1', answer: '光合', hint: '' },
      ],
    },
  })
  const [n3] = map([nestedOnly]).notes
  assert.equal(n3.modelKind, 'cloze')
  assert.equal(n3.fields[0], '{{c1::光合作用}}很重要')
  assert.deepEqual(n3.clozeSlotOrds, [0])
})

test('映射：兜底槽不侵入显式 ==词== 区间内部', () => {
  const protectedOnly = makeCard({
    kind: 'cloze',
    front: '==闭包定义== 是重点',
    cloze: { slots: [{ key: 's0', answer: '闭包', hint: '' }] },
  })
  const [n1] = map([protectedOnly]).notes
  assert.equal(n1.modelKind, 'qa')
  assert.equal(n1.fields[0], '==闭包定义== 是重点')

  const mixed = makeCard({
    kind: 'cloze',
    front: '==闭包定义== 与闭包',
    cloze: {
      slots: [
        { key: 's0', answer: '闭包定义', hint: '' },
        { key: 's1', answer: '闭包', hint: '' },
      ],
    },
  })
  const [n2] = map([mixed]).notes
  assert.equal(n2.modelKind, 'cloze')
  assert.equal(n2.fields[0], '{{c1::闭包定义}} 与{{c2::闭包}}')
  assert.deepEqual(n2.clozeSlotOrds, [0, 1])
})

test('映射：SVG 含越界字符实体时不抛异常并标记 SVG 媒体降级', () => {
  const badEntitySvg = '<svg viewBox="0 0 600 400">&#x110000;</svg>'
  const card = makeCard({
    backBlocks: [{ type: 'view', kind: 'raw-svg', svg: badEntitySvg } as never],
  })
  let result: ReturnType<typeof mapCardsToApkg> | undefined
  assert.doesNotThrow(() => {
    result = map([card])
  })
  assert.ok(result)
  const [note] = result.notes
  const svgMedia = note.media.find((m) => m.kind === 'svg')
  assert.ok(svgMedia && svgMedia.kind === 'svg')
  assert.equal(svgMedia.accepted, false)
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
  // C5：槽位 answer 先经 escapeAnkiField 转义；`$&` 中的 `&` 落为 `&amp;`，其余 $' / $` / $$ / $1 逐字不变。
  // 期望值为转义后字面量（不调用生产 helper 计算期望），保留正则特殊模式字符保护意图。
  const expected = "{{c1::$'}} 与 {{c2::$`}} 与 {{c3::$$}} 与 {{c4::$&amp;}} 与 {{c5::$1}}"
  assert.equal(note.fields[0], expected)
  assert.deepEqual(note.clozeSlotOrds, [0, 1, 2, 3, 4])
})

test('C5：escapeAnkiField 先转义 &，再转义 < >，单次调用不二次转义', () => {
  assert.equal(escapeAnkiField('<b>雨</b>'), '&lt;b&gt;雨&lt;/b&gt;')
  assert.equal(escapeAnkiField('A & B'), 'A &amp; B')
  // `&amp;` 不会被再次转义成 `&amp;amp;`。
  assert.equal(escapeAnkiField('&amp;'), '&amp;amp;')
  assert.equal(escapeAnkiField('<script>alert(1)</script>'), '&lt;script&gt;alert(1)&lt;/script&gt;')
})

test('C5/TD-032：qa front 经 stripHtml 后转义 & / < / >；sfld 纯文本不转义；backText 经白名单转义（白名单 img 与普通文本不变）', () => {
  const card = makeCard({
    front: '雨 & 降温 < 5 度，alert(1)',
    backText: '<img src="media_1.png">保留媒体标签',
  })
  const [note] = map([card]).notes
  assert.equal(note.modelKind, 'qa')
  assert.equal(note.fields[0], '雨 &amp; 降温 &lt; 5 度，alert(1)')
  // sfld 维持 stripHtml 纯文本口径，不做实体转义。
  assert.equal(note.sfld, '雨 & 降温 < 5 度，alert(1)')
  // TD-032：backText 经 sanitizeAnkiBackField 白名单转义；白名单 img src 与普通文本逐字节不变。
  assert.equal(note.fields[1], '<img src="media_1.png">保留媒体标签')
})

test('C5：cloze 槽位含 < / &，骨架 {{cN::...}} 完好，无二次转义', () => {
  const card = makeCard({
    kind: 'cloze',
    front: '冷锋 ==大风 & 降温==，形成 ==A < B== 型气旋',
    backText: '背景知识',
    cloze: {
      slots: [
        { key: 's0', answer: '大风 & 降温', hint: '' },
        { key: 's1', answer: 'A < B', hint: '' },
      ],
    },
  })
  const [note] = map([card]).notes
  assert.equal(note.modelKind, 'cloze')
  // 骨架字符完好：前缀 `{{c1::` / `{{c2::` / 后缀 `}}` 未被转义或删除。
  assert.ok(note.fields[0].includes('{{c1::'))
  assert.ok(note.fields[0].includes('{{c2::'))
  assert.ok(/\}\}/.test(note.fields[0]))
  // 答案内容转义落槽内。
  assert.ok(note.fields[0].includes('大风 &amp; 降温'))
  assert.ok(note.fields[0].includes('A &lt; B'))
  // 反例：不出现 `&amp;lt;` / `&amp;gt;` 二次转义。
  assert.ok(!note.fields[0].includes('&amp;lt;'))
  assert.ok(!note.fields[0].includes('&amp;gt;'))
  assert.deepEqual(note.clozeSlotOrds, [0, 1])
})

test('C5：cloze 槽位全部未命中退化为 Basic，front 仍按转义后纯文本写入', () => {
  const card = makeCard({
    kind: 'cloze',
    front: '未命中题面 & 说明 < 5',
    cloze: { slots: [{ key: 's0', answer: '不存在的词', hint: '' }] },
  })
  const [note] = map([card]).notes
  assert.equal(note.modelKind, 'qa')
  assert.equal(note.fields[0], '未命中题面 &amp; 说明 &lt; 5')
})
