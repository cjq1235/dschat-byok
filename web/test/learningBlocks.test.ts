import test from 'node:test'
import assert from 'node:assert/strict'
import {
  MAX_QS,
  MAX_QS_LEN,
  VIEW_KINDS,
  parseBlocks,
  parseObjects,
  repair,
  scan,
  toBlocks,
} from '../src/learning/services/blocks.js'

test('13 类视图白名单逐字锁定', () => {
  assert.equal(VIEW_KINDS.size, 13)
  for (const kind of ['draw', 'steps', 'tree', 'web', 'flow', 'compare', 'cause', 'analogy', 'layers', 'instance', 'timeline', 'scale', 'formula']) {
    assert.ok(VIEW_KINDS.has(kind), `缺少 ${kind}`)
  }
})

test('toBlocks：已知类型保留，未知类型 / 坏块丢弃，空兜底纯文本', () => {
  const blocks = toBlocks(
    [
      { t: 'text', md: '正文' },
      { t: 'view', kind: 'flow', title: '流程图' },
      { t: 'saved', path: 'a.md', note: '笔记' },
      { t: 'next', qs: ['追问一', '  '] },
      { t: 'unknown', md: 'x' },
      { t: 'view', kind: 'not-a-kind' },
    ],
    ''
  )
  assert.equal(blocks.length, 4)
  assert.equal(blocks[0].t, 'text')
  assert.equal(blocks[1].t, 'view')
  assert.equal(blocks[2].t, 'saved')
  assert.equal(blocks[3].t, 'next')

  const fallback = toBlocks([], '原始兜底文本')
  assert.deepEqual(fallback, [{ t: 'text', md: '原始兜底文本' }])
})

test('next 追问：去空、截断长度、上限 4 条', () => {
  const long = 'x'.repeat(MAX_QS_LEN + 10)
  const blocks = toBlocks([{ t: 'next', qs: Array.from({ length: 6 }, () => long) }], '')
  const next = blocks[0]
  assert.ok(next.t === 'next')
  assert.equal(next.qs.length, MAX_QS)
  assert.ok(next.qs.every((q) => q.length <= MAX_QS_LEN))
})

test('scan：提取已闭合对象；未闭合片段返回 tail 起点，全闭合 tail 为 -1', () => {
  const { objs, tail } = scan('前缀 {"t":"text","md":"a"} 中段 {"t":"next"')
  assert.equal(objs.length, 1)
  assert.ok(tail >= 0)

  const closed = scan('{"t":"text","md":"a"}')
  assert.equal(closed.objs.length, 1)
  assert.equal(closed.tail, -1)

  const open = scan('{"t":"text","md":"a"},{"t":"next","qs":["x"')
  assert.equal(open.objs.length, 1)
  assert.ok(open.tail >= 0)
})

test('parseObjects：忽略坏 JSON 片段', () => {
  const objs = parseObjects('{"t":"text","md":"ok"} 坏串 {not json}')
  assert.equal(objs.length, 1)
})

test('repair：未写完对象补括号 / 引号后解析出已有部分', () => {
  const repaired = repair('{"t":"view","kind":"flow","title":"部分')
  assert.ok(repaired)
  assert.equal(repaired.t, 'view')
  assert.equal(repair('{无括号无引号'), null)
})

test('parseBlocks：整段文本聚合扫描 + 规范化', () => {
  const blocks = parseBlocks('{"t":"text","md":"第一段"}\n{"t":"text","md":"第二段"}')
  assert.equal(blocks.length, 2)
})
