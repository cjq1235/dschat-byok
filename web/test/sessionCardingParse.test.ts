import test from 'node:test'
import assert from 'node:assert/strict'
import { parseSessionCardingOutput } from '../src/learning/services/sessionCardingParse.js'

const rewriteNew = (over: Record<string, unknown> = {}) => ({
  source: 'new',
  status: 'rewrite',
  point: '知识点',
  suggestedKind: 'qa',
  draftFront: '问题？',
  draftBack: '答案',
  quote: '引用',
  tags: ['标签A'],
  ...over,
})

const keep = (candidateId: string, over: Record<string, unknown> = {}) => ({
  candidateId,
  source: 'new',
  status: 'keep',
  ...over,
})

const wrap = (candidates: unknown[], removals: unknown[] = [], summary = '摘要') =>
  JSON.stringify({ candidates, removals, summary })

test('解析：合法对象（含空 candidates）', () => {
  const parsed = parseSessionCardingOutput(wrap([], [], '全部保留'))
  assert.ok(parsed)
  assert.equal(parsed.candidates.length, 0)
  assert.equal(parsed.summary, '全部保留')
})

test('解析：整体拒绝——空文本 / 坏 JSON / 围栏 / 顶层数组 / wrapper / 空 summary', () => {
  assert.equal(parseSessionCardingOutput(''), null)
  assert.equal(parseSessionCardingOutput('   '), null)
  assert.equal(parseSessionCardingOutput('{bad json'), null)
  assert.equal(parseSessionCardingOutput('```json\n{"candidates":[],"removals":[],"summary":"x"}\n```'), null)
  assert.equal(parseSessionCardingOutput('前缀 {"candidates":[]} 后缀'), null)
  assert.equal(parseSessionCardingOutput('[]'), null)
  assert.equal(parseSessionCardingOutput('{"candidates":{}}'), null)
  assert.equal(parseSessionCardingOutput(wrap([], [], '  ')), null)
  assert.equal(parseSessionCardingOutput(JSON.stringify({ candidates: [], removals: [] })), null)
})

test('解析：数量上限 candidates>30 / removals>30 拒绝', () => {
  const many = Array.from({ length: 31 }, () => rewriteNew())
  assert.equal(parseSessionCardingOutput(wrap(many)), null)
  const removals = Array.from({ length: 31 }, (_, i) => ({ candidateId: `c${i}`, status: 'delete' }))
  assert.equal(parseSessionCardingOutput(wrap([], removals)), null)
})

test('解析：字段超长一律拒绝不裁剪', () => {
  assert.equal(parseSessionCardingOutput(wrap([rewriteNew({ point: 'x'.repeat(201) })])), null)
  assert.equal(parseSessionCardingOutput(wrap([rewriteNew({ draftFront: 'x'.repeat(1001) })])), null)
  assert.equal(parseSessionCardingOutput(wrap([rewriteNew({ draftBack: 'x'.repeat(4001) })])), null)
  assert.equal(parseSessionCardingOutput(wrap([rewriteNew({ quote: 'x'.repeat(501) })])), null)
  assert.equal(parseSessionCardingOutput(wrap([], [], 'x'.repeat(301))), null)
  assert.equal(parseSessionCardingOutput(wrap([rewriteNew({ tags: ['x'.repeat(41)] })])), null)
  assert.equal(parseSessionCardingOutput(wrap([rewriteNew({ tags: ['  '] })])), null)
  assert.equal(parseSessionCardingOutput(wrap([rewriteNew({ tags: 'not-array' })])), null)
  assert.equal(parseSessionCardingOutput(wrap([rewriteNew({ sourceMessageIds: Array(9).fill('m') })])), null)
  assert.equal(parseSessionCardingOutput(wrap([rewriteNew({ sourceMessageIds: ['x'.repeat(101)] })])), null)
  assert.equal(parseSessionCardingOutput(wrap([rewriteNew({ explicitTarget: 'yes' })])), null)
})

test('解析：tags 归一去重保序，重复标签不判错', () => {
  const parsed = parseSessionCardingOutput(
    wrap([rewriteNew({ tags: [' Machine Learning ', 'machine_learning', 'Go', 'Go'] })])
  )
  assert.ok(parsed)
  assert.deepEqual(parsed.candidates[0].status === 'rewrite' ? (parsed.candidates[0] as { tags: string[] }).tags : [], [
    'Machine Learning',
    'Go',
  ])
})

test('解析：kind / cloze 标记 / quote 规则', () => {
  assert.equal(parseSessionCardingOutput(wrap([rewriteNew({ suggestedKind: 'diagram' })])), null)
  assert.equal(parseSessionCardingOutput(wrap([rewriteNew({ suggestedKind: 'cloze' })])), null) // 缺 == ==
  const ok = parseSessionCardingOutput(wrap([rewriteNew({ suggestedKind: 'cloze', draftFront: '值是==42==' })]))
  assert.ok(ok)
  const emptyQuote = parseSessionCardingOutput(wrap([rewriteNew({ quote: '' })]))
  assert.ok(emptyQuote)
})

test('解析：批内 ID 自洽——重复 / 交集 / keep 缺 ID / removals 目标字段', () => {
  assert.equal(parseSessionCardingOutput(wrap([keep('a'), keep('a')])), null)
  assert.equal(parseSessionCardingOutput(wrap([keep('a')], [{ candidateId: 'a', status: 'delete' }])), null)
  assert.equal(parseSessionCardingOutput(wrap([], [{ candidateId: 'a', status: 'delete' }, { candidateId: 'a', status: 'delete' }])), null)
  assert.equal(parseSessionCardingOutput(wrap([{ source: 'new', status: 'keep' }])), null)
  assert.equal(
    parseSessionCardingOutput(wrap([], [{ candidateId: 'a', status: 'delete', targetOldCardId: 'x' }])),
    null
  )
  assert.equal(
    parseSessionCardingOutput(wrap([], [{ candidateId: 'a', status: 'delete', targetCandidateId: 'b' }])),
    null
  )
  assert.equal(parseSessionCardingOutput(wrap([], [{ status: 'delete' }])), null)
})

test('解析：source/targetOldCardId 单条自洽', () => {
  assert.equal(parseSessionCardingOutput(wrap([rewriteNew({ source: 'derived-from-old' })])), null)
  assert.equal(
    parseSessionCardingOutput(wrap([rewriteNew({ source: 'derived-from-old', targetOldCardId: 'card-1' })])) !== null,
    true
  )
  assert.equal(parseSessionCardingOutput(wrap([rewriteNew({ targetOldCardId: 'card-1' })])), null)
  // keep 只回显 candidateId/source/status：derived keep 不要求 targetOldCardId（apply 复用本地正本）
  const derivedKeep = parseSessionCardingOutput(wrap([keep('a', { source: 'derived-from-old' })]))
  assert.ok(derivedKeep)
  assert.equal(derivedKeep.candidates[0].targetOldCardId, undefined)
  // keep 携带 targetOldCardId 时仍归一；new keep 禁止携带
  const keepWithTarget = parseSessionCardingOutput(
    wrap([keep('a', { source: 'derived-from-old', targetOldCardId: ' card-1 ' })])
  )
  assert.equal(keepWithTarget?.candidates[0].targetOldCardId, 'card-1')
  assert.equal(parseSessionCardingOutput(wrap([keep('a', { targetOldCardId: 'card-1' })])), null)
})

test('解析：candidateId 省略仅允许 rewrite 全新候选', () => {
  const parsed = parseSessionCardingOutput(wrap([rewriteNew()]))
  assert.ok(parsed)
  assert.equal(parsed.candidates[0].candidateId, undefined)
  // rewrite 带 candidateId 回显合法
  const echoed = parseSessionCardingOutput(wrap([keep('c1'), { ...rewriteNew(), candidateId: 'c2' }]))
  assert.ok(echoed)
})
