import test from 'node:test'
import assert from 'node:assert/strict'
import {
  sanitizeUrl,
  recordError,
  recordRequest,
  reportBoundaryError,
  formatDiagnostics,
  clearDiagnostics,
  getDiagnosticErrors,
  getDiagnosticRequests,
} from '../src/services/diagnostics/collector.js'

test('sanitizeUrl 保留 origin+pathname，丢弃查询/哈希/用户名口令', () => {
  assert.equal(
    sanitizeUrl('https://api.example.com/v1/messages?key=sk-secret&x=1#frag'),
    'https://api.example.com/v1/messages'
  )
  assert.equal(
    sanitizeUrl('https://user:pass@api.example.com/deepseek/v1/chat'),
    'https://api.example.com/deepseek/v1/chat'
  )
  assert.equal(sanitizeUrl(''), '<empty-url>')
  assert.equal(sanitizeUrl('not-a-url'), '<invalid-url>')
})

test('错误记录与格式化诊断不泄漏 Key、查询串或口令', () => {
  clearDiagnostics()
  const secret = 'sk-leaked-12345678901234567890'
  recordError('window.onerror', `failed: Authorization Bearer ${secret}`)
  recordRequest('https://api.example.com/v1/messages?token=' + secret)

  const text = formatDiagnostics()
  assert.ok(!text.includes(secret), '诊断文本不得包含密钥值')
  assert.ok(!text.includes('token='), '诊断文本不得包含查询串')
  assert.equal(getDiagnosticErrors().length, 1)
  assert.equal(getDiagnosticRequests().length, 1)
  assert.equal(getDiagnosticRequests()[0].url, 'https://api.example.com/v1/messages')
})

test('整段 Authorization/Cookie 头被脱敏，不残留头名或取值', () => {
  clearDiagnostics()
  recordError(
    'react-boundary',
    'Authorization: Bearer gho_fake1234567890abcdef; Cookie: session=secret-body-9f2'
  )
  const text = formatDiagnostics()
  assert.ok(!text.includes('Authorization'), '诊断不得残留 Authorization 头名')
  assert.ok(!text.includes('Cookie'), '诊断不得残留 Cookie 头名')
  assert.ok(!text.includes('gho_fake1234567890abcdef'), '诊断不得残留令牌值')
  assert.ok(!text.includes('secret-body-9f2'), '诊断不得残留正文片段')
})

test('reportBoundaryError：message/stack/componentStack 中的凭据片段脱敏为 ***', () => {
  clearDiagnostics()
  const secret = 'sk-boundary-1234567890abcdef'
  const cookie = 'session=boundary-cookie-secret'
  const skLong = `sk-${'x'.repeat(20)}`
  const error = new Error(
    `failed Authorization: Bearer ${secret}; Cookie: ${cookie}; token ${skLong}`
  )
  error.stack = `Error: ${secret}\n at Authorization: Bearer ${secret}\nCookie: ${cookie}\n${skLong}`
  reportBoundaryError(
    error,
    `at Boundary Authorization: Bearer ${secret} Cookie: ${cookie} ${skLong}`
  )

  const entry = getDiagnosticErrors().at(-1)
  assert.ok(entry)
  assert.equal(entry.kind, 'react-boundary')
  for (const text of [entry.message, entry.stack ?? '', entry.componentStack ?? '']) {
    assert.ok(text.includes('***'), '脱敏结果应保留 *** 占位')
    assert.ok(!text.includes(secret), '不得残留 sk 密钥')
    assert.ok(!text.includes(cookie), '不得残留 Cookie 值')
    assert.ok(!text.includes(skLong), '不得残留 sk- 长串')
    assert.ok(!text.includes('Authorization'), '不得残留 Authorization 头名')
    assert.ok(!text.includes('Cookie'), '不得残留 Cookie 头名')
    assert.ok(!text.includes('Bearer'), '不得残留 Bearer 关键字')
  }
})

test('clearDiagnostics 清空错误与请求记录', () => {
  recordError('react-boundary', 'boom')
  clearDiagnostics()
  assert.equal(getDiagnosticErrors().length, 0)
  assert.equal(getDiagnosticRequests().length, 0)
})
