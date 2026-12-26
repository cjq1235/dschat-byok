import test from 'node:test'
import assert from 'node:assert/strict'
import {
  csvCell,
  exportCards,
  toAnkiCsv,
  toJsonExport,
  toMarkdown,
} from '../src/learning/services/exportCards.js'
import { makeCard } from './learningFixtures.js'

test('csvCell：含逗号 / 引号 / 换行加双引号，内部引号翻倍；普通值原样', () => {
  assert.equal(csvCell('普通'), '普通')
  assert.equal(csvCell('a,b'), '"a,b"')
  assert.equal(csvCell('说"你好"'), '"说""你好"""')
  assert.equal(csvCell('行\n换行'), '"行\n换行"')
})

test('toJsonExport：带导出时间戳与卡片数组', () => {
  const card = makeCard()
  const data = toJsonExport([card], 1_700_000_000_000)
  assert.equal(data.exportedAt, new Date(1_700_000_000_000).toISOString())
  assert.equal(data.cards.length, 1)
})

test('toMarkdown：按组分节，组内按 seq 排序', () => {
  const a = makeCard({ id: 'a', groupId: 'g1', seq: 2, front: '后问', backText: '后答' })
  const b = makeCard({ id: 'b', groupId: 'g1', seq: 1, front: '先问', backText: '先答' })
  const c = makeCard({ id: 'c', groupId: 'g2', seq: 1, front: '另组', backText: '另答' })
  const md = toMarkdown([a, b, c])
  const first = md.indexOf('先问')
  const second = md.indexOf('后问')
  assert.ok(first < second)
  assert.ok(md.includes('另组'))
})

test('toAnkiCsv：不输出表头，首行直接是卡片，标签空格连接', () => {
  const card = makeCard({ tags: ['闭包', '作用域'] })
  const csv = toAnkiCsv([card])
  assert.equal(csv.split('\n').length, 1)
  assert.ok(!csv.includes('正面,背面,标签'))
  assert.ok(csv.includes('闭包 作用域'))
  assert.ok(csv.includes('什么是闭包？'))
})

test('exportCards：三种格式返回对应文本，JSON 可解析回结构', () => {
  const card = makeCard()
  const json = exportCards([card], 'json', 1_700_000_000_000)
  const parsed = JSON.parse(json) as { cards: unknown[] }
  assert.equal(parsed.cards.length, 1)
  assert.ok(exportCards([card], 'markdown').includes('**问：**'))
  assert.ok(!exportCards([card], 'anki').includes('正面,背面,标签'))
})

test('exportCards：三种格式均排除回收站卡片', () => {
  const active = makeCard({ id: 'active', front: '保留问题', backText: '保留答案' })
  const deleted = makeCard({
    id: 'deleted',
    front: '回收站问题',
    backText: '回收站答案',
    deletedAt: 1_700_000_000_001,
  })
  for (const format of ['json', 'markdown', 'anki'] as const) {
    const text = exportCards([active, deleted], format)
    assert.ok(text.includes('保留问题'), `${format} 应导出有效卡`)
    assert.ok(!text.includes('回收站问题'), `${format} 不应导出回收站卡`)
    assert.ok(!text.includes('回收站答案'), `${format} 不应导出回收站卡答案`)
  }
})
