import test from 'node:test'
import assert from 'node:assert/strict'
import {
  REL_WHITELIST,
  get,
  listKinds,
  normalize,
  validate,
} from '../src/learning/services/visualRegistry.js'

test('注册表注册 13 类视图', () => {
  assert.equal(listKinds().length, 13)
  for (const kind of listKinds()) {
    assert.ok(get(kind))
  }
})

test('未知 kind：validate 失败并标 unknown_kind，normalize 返回空对象', () => {
  const result = validate('nope', { x: 1 })
  assert.equal(result.ok, false)
  assert.deepEqual(result.issues, ['unknown_kind'])
  assert.deepEqual(normalize('nope', { a: 1 }), { a: 1 })
})

test('draw：内联 SVG 合法；缺 svg 报 missing_svg', () => {
  assert.equal(validate('draw', { svg: '<svg></svg>' }).ok, true)
  assert.deepEqual(validate('draw', {}).issues, ['missing_svg'])
})

test('steps：≥2 步合法；步数不足报 missing_steps', () => {
  assert.equal(validate('steps', { steps: [{ say: 'a' }, { say: 'b' }] }).ok, true)
  assert.deepEqual(validate('steps', { steps: [{ say: 'a' }] }).issues, ['missing_steps'])
})

test('tree：root 有名合法；缺名报 missing_root_name', () => {
  assert.equal(validate('tree', { root: { name: '根' } }).ok, true)
  assert.deepEqual(validate('tree', { root: {} }).issues, ['missing_root_name'])
})

test('web：center 与 links 齐全合法；缺失分别报错；rel 限白名单', () => {
  const ok = validate('web', { center: { name: '中' }, links: [{ rel: 'isa', node: '子' }] })
  assert.equal(ok.ok, true)
  assert.deepEqual(validate('web', { links: [] }).issues, ['missing_center', 'missing_links'])
  assert.ok(REL_WHITELIST.includes('isa'))
})

test('flow：actor 引用校验，未知 actor 报错', () => {
  const ok = validate('flow', {
    actors: [{ id: 'a', name: 'A' }, { id: 'b', name: 'B' }],
    steps: [{ title: 't', from: 'a', to: 'b' }],
  })
  assert.equal(ok.ok, true)
  const bad = validate('flow', {
    actors: [{ id: 'a' }],
    steps: [{ title: 't', from: 'a', to: 'ghost' }],
  })
  assert.ok(bad.issues.some((i) => i.includes('unknown_actor')))
})

test('compare：≥2 个条目；行内值数量不匹配报错', () => {
  assert.equal(
    validate('compare', { items: [{ name: 'X' }, { name: 'Y' }], rows: [{ aspect: 'a', values: ['1', '2'] }] }).ok,
    true
  )
  const bad = validate('compare', { items: [{ name: 'X' }, { name: 'Y' }], rows: [{ aspect: 'a', values: ['1'] }] })
  assert.ok(bad.issues.some((i) => i.includes('values_mismatch')))
})

test('cause：链路 ≥2 项；analogy：pairs 与 breaks 必备', () => {
  assert.equal(validate('cause', { chain: ['因', '果'] }).ok, true)
  assert.deepEqual(validate('cause', { chain: ['单'] }).issues, ['chain_lt_2'])
  assert.equal(validate('analogy', { pairs: [{ concept: 'c', analogy: 'a' }], breaks: 'b' }).ok, true)
  assert.ok(validate('analogy', { pairs: [], breaks: '' }).issues.length > 0)
})

test('layers：≥2 层；instance：code 或 rows 至少其一；timeline：events 必备', () => {
  assert.equal(validate('layers', { layers: [{ name: 'L1' }, { name: 'L2' }] }).ok, true)
  assert.equal(validate('instance', { code: 'x=1' }).ok, true)
  assert.equal(validate('instance', { rows: [{ label: 'k', value: 'v' }] }).ok, true)
  assert.deepEqual(validate('timeline', { events: [] }).issues, ['missing_events'])
})

test('scale：条目值为数值；非数值报 value_not_number；formula：tex 必备', () => {
  assert.equal(validate('scale', { items: [{ name: 'a', value: 3 }] }).ok, true)
  assert.ok(validate('scale', { items: [{ name: 'a', value: 'x' }] }).issues.includes('value_not_number'))
  assert.equal(validate('formula', { tex: 'E=mc²' }).ok, true)
  assert.deepEqual(validate('formula', {}).issues, ['missing_tex'])
})
