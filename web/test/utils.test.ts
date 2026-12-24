import test from 'node:test'
import assert from 'node:assert/strict'
import { formatDate, monthKey } from '../src/utils/format.js'
import { createId } from '../src/utils/id.js'
import { isWebUrl } from '../src/utils/url.js'
import { normalizeLocation } from '../src/services/location.js'

test('formatDate / monthKey 格式化日期，非法输入返回 null', () => {
  assert.equal(formatDate(new Date(2026, 11, 24)), '2026-12-24')
  assert.equal(formatDate(new Date(2026, 11, 24), '/'), '2026/12/24')
  assert.equal(monthKey(new Date(2026, 11, 24)), '2026-12')
  assert.equal(formatDate('not-a-date'), null)
  assert.equal(monthKey('not-a-date'), null)
})

test('createId 生成唯一标识', () => {
  const a = createId()
  const b = createId()
  assert.notEqual(a, b)
  assert.match(a, /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/)
})

test('isWebUrl 只放行 http/https，拒绝其他协议', () => {
  assert.equal(isWebUrl('https://example.com/path'), true)
  assert.equal(isWebUrl('http://example.com'), true)
  assert.equal(isWebUrl('file:///etc/passwd'), false)
  assert.equal(isWebUrl('javascript:alert(1)'), false)
  assert.equal(isWebUrl('not-a-url'), false)
})

test('normalizeLocation 校验地区与省市编码', () => {
  assert.deepEqual(normalizeLocation({ region: 'US' }), { region: 'US' })
  assert.deepEqual(normalizeLocation({ region: 'CN', province: '110000', city: '110100' }), {
    region: 'CN',
    province: '110000',
    city: '110100',
  })
  assert.deepEqual(normalizeLocation({ region: 'CN' }), { region: 'CN' })
  assert.equal(normalizeLocation({ region: 'CN', city: '110100' }), null)
  assert.equal(normalizeLocation({ region: 'ZZ' }), null)
  assert.equal(normalizeLocation(null), null)
  assert.equal(normalizeLocation('string'), null)
})
