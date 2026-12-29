import test from 'node:test'
import assert from 'node:assert/strict'
import {
  canMerge,
  mergeCandidates,
  splitCandidate,
  switchKind,
  previewClozeSlots,
  appendFollowUpTurn,
  followUpContextLines,
  FOLLOW_UP_ROUND_LIMIT,
  type CandidateDraft,
} from '../src/learning/services/interactiveCandidateOps.js'

const base = (over: Partial<CandidateDraft> = {}): CandidateDraft => ({
  id: 'c1',
  point: '闭包定义',
  suggestedKind: 'qa',
  draftFront: '什么是闭包？',
  draftBack: '函数与其词法作用域的组合。',
  quote: '闭包是函数',
  selected: true,
  discarded: false,
  ...over,
})

test('合并：不足 2 项不可合并，原样返回', () => {
  const list = [base({ id: 'c1' })]
  assert.equal(canMerge(list, ['c1']), false)
  assert.deepEqual(mergeCandidates(list, ['c1']), list)
})

test('合并：勾选 ≥2 项合并为一条，front/back/quote 拼接去重，序号保持', () => {
  const a = base({ id: 'a', point: 'A', draftFront: '问题 A', draftBack: '答案 A', quote: '引用 1' })
  const b = base({ id: 'b', point: 'B', draftFront: '问题 B', draftBack: '答案 B', quote: '引用 1' })
  const c = base({ id: 'c', point: 'C', draftFront: '问题 C', draftBack: '答案 C', quote: '引用 2' })
  const merged = mergeCandidates([a, b, c], ['a', 'b', 'c'])
  assert.equal(merged.length, 1)
  assert.equal(merged[0].point, 'A')
  assert.equal(merged[0].draftFront, '问题 A\n问题 B\n问题 C')
  assert.equal(merged[0].draftBack, '答案 A\n答案 B\n答案 C')
  assert.equal(merged[0].quote, '引用 1；引用 2')
  assert.equal(merged[0].selected, true)
})

test('合并：丢弃项不参与合并', () => {
  const a = base({ id: 'a' })
  const b = base({ id: 'b', discarded: true })
  assert.equal(canMerge([a, b], ['a', 'b']), false)
})

test('拆分：单条原位替换为 N 条子候选，继承 quote/题型', () => {
  const src = base({ id: 'src', suggestedKind: 'cloze', quote: '原引用', draftBack: '通用答案' })
  const list = [src]
  const out = splitCandidate(list, 'src', ['第一点：==闭包== 捕获作用域', '第二点：调用时访问外层'])
  assert.equal(out.length, 2)
  assert.equal(out[0].suggestedKind, 'cloze')
  assert.equal(out[0].quote, '原引用')
  assert.equal(out[0].draftBack, '通用答案')
  assert.equal(out[1].draftFront, '第二点：调用时访问外层')
  // 子候选可再编辑、默认勾选。
  assert.ok(out.every((x) => x.selected && !x.discarded))
})

test('拆分：parts 为空原样返回；id 不存在原样返回', () => {
  const list = [base()]
  assert.deepEqual(splitCandidate(list, 'c1', []), list)
  assert.deepEqual(splitCandidate(list, 'nope', ['x']), list)
})

test('换题型：候选题型切换，其余草稿保留', () => {
  const c = base()
  const cloze = switchKind(c, 'cloze')
  assert.equal(cloze.suggestedKind, 'cloze')
  assert.equal(cloze.draftFront, c.draftFront)
})

test('挖空槽位预览：显式 ==词== 计数', () => {
  assert.equal(previewClozeSlots('==闭包== 与 ==作用域== 的关系'), 2)
  assert.equal(previewClozeSlots('没有标记的题面'), 0)
})

test('多轮追问：累积轮次并生成上下文，上限为 8', () => {
  let history = appendFollowUpTurn([], { instruction: '拆细', summary: '要点一' })
  history = appendFollowUpTurn(history, { instruction: '改挖空', summary: '要点二' })
  assert.equal(history.length, 2)
  const lines = followUpContextLines(history)
  assert.equal(lines.length, 2)
  assert.ok(lines[0].includes('第 1 轮'))
  assert.ok(lines[1].includes('要点二'))
  assert.equal(FOLLOW_UP_ROUND_LIMIT, 8)
})
