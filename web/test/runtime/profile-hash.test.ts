import test from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import {
  canonicalNormalize,
  computeProfileHash,
  sha256Hex,
  sha256Prefixed,
} from '../../src/runtime/contracts/profileHash.js'

test('profileHash：对象键按 code point 字典序排序，数组保序', () => {
  assert.equal(canonicalNormalize({ b: 2, a: 1 }), '{"a":1,"b":2}')
  assert.equal(canonicalNormalize({ 中文: 1, abc: 2 }), '{"abc":2,"中文":1}')
  assert.equal(canonicalNormalize({ list: [3, 1, 2] }), '{"list":[3,1,2]}')
})

test('profileHash：默认严格只排 profileHash/createdAt/revision/extensions；其他哈希字段参与归一化', () => {
  const normalized = canonicalNormalize({
    a: 1,
    profileHash: 'sha256:ignore',
    createdAt: 999,
    revision: 7,
    extensions: { x: 1 },
    omitted: undefined,
    evidenceHash: 'sha256:evidence',
    sourceHash: 'sha256:source',
    reportHash: 'sha256:report',
    contentHash: 'sha256:content',
    baselineHash: 'sha256:baseline',
    manifestHash: 'sha256:manifest',
  })
  assert.equal(
    normalized,
    '{"a":1,"baselineHash":"sha256:baseline","contentHash":"sha256:content","evidenceHash":"sha256:evidence","manifestHash":"sha256:manifest","reportHash":"sha256:report","sourceHash":"sha256:source"}',
  )
})

test('profileHash：-0 归一为 0；NaN/Infinity 拒绝', () => {
  assert.equal(canonicalNormalize({ v: -0 }), '{"v":0}')
  assert.throws(() => canonicalNormalize({ v: NaN }))
  assert.throws(() => canonicalNormalize({ v: Infinity }))
})

test('profileHash：纯 TS SHA-256 与 node:crypto 已知向量一致', () => {
  const vectors = ['', 'abc', 'The quick brown fox jumps over the lazy dog', '中文归一化串 🚀']
  for (const v of vectors) {
    const expected = createHash('sha256').update(v, 'utf8').digest('hex')
    assert.equal(sha256Hex(v), expected, `sha256(${v}) 不一致`)
    assert.equal(sha256Prefixed(v), `sha256:${expected}`)
  }
})

test('profileHash：非 BMP 键按 code point 排序（U+E000 先于 U+10000，区别于 UTF-16 单元序）', () => {
  // UTF-16 单元序：U+10000 代理对首单元 0xD800 < 0xE000，会排在前；code point 序则 U+E000 在前
  const byCodePoint = canonicalNormalize({ '𐀀': 1, '\uE000': 2 })
  assert.equal(byCodePoint, '{"\uE000":2,"𐀀":1}')
})

test('profileHash：规格小例可复算，sha256 前缀形式一致', () => {
  const profile = { z: [1, 2], a: { m: 3, k: 4 } }
  const expected = sha256Prefixed('{"a":{"k":4,"m":3},"z":[1,2]}')
  assert.equal(computeProfileHash(profile), expected)
  assert.match(computeProfileHash(profile), /^sha256:[0-9a-f]{64}$/)
})

test('profileHash：自描述哈希字段可经 extraExcluded 追加排除，默认行为不变', () => {
  const profile = { a: 1, evidenceHash: 'sha256:x' }
  const withoutExtra = canonicalNormalize(profile)
  assert.ok(withoutExtra.includes('evidenceHash'))
  const withExtra = canonicalNormalize(profile, ['evidenceHash'])
  assert.equal(withExtra, '{"a":1}')
})
