import test from 'node:test'
import assert from 'node:assert/strict'
import { zh } from '../src/i18n/zh.js'
import { en } from '../src/i18n/en.js'

test('C2：zh / en i18n 键集合完全对称', () => {
  const zhKeys = Object.keys(zh).sort()
  const enKeys = Object.keys(en).sort()
  assert.deepEqual(zhKeys, enKeys)
})

test('C2：缺图占位文案成对补键（cardsImageUnavailable）', () => {
  assert.ok('cardsImageUnavailable' in zh)
  assert.ok('cardsImageUnavailable' in en)
  assert.equal(zh.cardsImageUnavailable, '图片不可用')
  assert.equal(en.cardsImageUnavailable, 'Image unavailable')
})
