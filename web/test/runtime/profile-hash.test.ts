import test from 'node:test'
import assert from 'node:assert/strict'
import { canonicalNormalize, computeProfileHash, sha256Prefixed } from '../../src/runtime/contracts/profileHash.js'

test('profileHash：对象键按 code point 字典序排序，数组保序', () => {
  assert.equal(canonicalNormalize({ b: 2, a: 1 }), '{"a":1,"b":2}')
  assert.equal(canonicalNormalize({ 中文: 1, abc: 2 }), '{"abc":2,"中文":1}')
  assert.equal(canonicalNormalize({ list: [3, 1, 2] }), '{"list":[3,1,2]}')
})

test('profileHash：profileHash/createdAt/revision/extensions 与 undefined 不参与归一化', () => {
  const normalized = canonicalNormalize({
    a: 1,
    profileHash: 'sha256:ignore',
    createdAt: 999,
    revision: 7,
    extensions: { x: 1 },
    omitted: undefined,
  })
  assert.equal(normalized, '{"a":1}')
})

test('profileHash：-0 归一为 0；NaN/Infinity 拒绝', () => {
  assert.equal(canonicalNormalize({ v: -0 }), '{"v":0}')
  assert.throws(() => canonicalNormalize({ v: NaN }))
  assert.throws(() => canonicalNormalize({ v: Infinity }))
})

test('profileHash：规格小例可复算，sha256 前缀形式一致', () => {
  const profile = { z: [1, 2], a: { m: 3, k: 4 } }
  const expected = sha256Prefixed('{"a":{"k":4,"m":3},"z":[1,2]}')
  assert.equal(computeProfileHash(profile), expected)
  assert.match(computeProfileHash(profile), /^sha256:[0-9a-f]{64}$/)
})
