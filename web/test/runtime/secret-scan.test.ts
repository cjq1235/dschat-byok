import test from 'node:test'
import assert from 'node:assert/strict'
import { scanSecrets } from '../../src/runtime/contracts/secretScan.js'
import { isValidHttpUrl, parseQueryParams } from '../../src/runtime/contracts/urlGuard.js'

test('秘密扫描：合法 sha256 哈希不误杀', () => {
  const hash = 'sha256:' + 'a'.repeat(64)
  assert.equal(scanSecrets({ note: hash, nested: { ref: hash } }).length, 0)
})

test('秘密扫描：sk- / Bearer / PEM 形态命中', () => {
  assert.ok(scanSecrets({ t: 'sk-1234567890abcdefABCDEF' }).some((h) => h.match === 'sk-prefix'))
  assert.ok(scanSecrets({ t: 'Bearer abcdefghijklmnop' }).some((h) => h.match === 'bearer-prefix'))
  assert.ok(scanSecrets({ t: '-----BEGIN OPENSSH PRIVATE KEY-----' }).some((h) => h.match === 'pem-private-key'))
})

test('秘密扫描：裸 64hex 与长 Base64 令牌串命中；合法哈希不误杀', () => {
  const bareHex = 'f'.repeat(64)
  assert.ok(scanSecrets({ t: bareHex }).some((h) => h.match === 'bare-hex-token'))
  const base64 = 'QmFzZTY0LXRva2VuLWZpeHR1cmUtc2VjcmV0LWFsbHl3YXk='
  assert.ok(scanSecrets({ t: base64 }).some((h) => h.match === 'long-base64-token'))
  // 32 位裸 hex 同样命中
  assert.ok(scanSecrets({ t: 'a'.repeat(32) }).some((h) => h.match === 'bare-hex-token'))
  // 普通长文本（纯字母）不误杀
  assert.equal(scanSecrets({ t: 'x'.repeat(200) }).length, 0)
})

test('秘密扫描：禁区字段名命中（含嵌套与未知字段位置）', () => {
  const hits = scanSecrets({ outer: { apiKey: 'x' }, cookie: 'y' })
  assert.ok(hits.some((h) => h.path === 'outer.apiKey'))
  assert.ok(hits.some((h) => h.path === 'cookie'))
  assert.equal(scanSecrets({ safe: { alias: 'byok-local', count: 3 } }).length, 0)
})

test('URL 守卫：http/https 合法；userinfo / 危险协议 / 空 host 拒绝', () => {
  assert.ok(isValidHttpUrl('https://example.com/article?section=2'))
  assert.ok(isValidHttpUrl('http://example.com/x'))
  assert.equal(isValidHttpUrl('https://user:pass@example.com/x'), false)
  assert.equal(isValidHttpUrl('ftp://example.com/x'), false)
  assert.equal(isValidHttpUrl('file:///etc/passwd'), false)
  assert.equal(isValidHttpUrl('javascript:alert(1)'), false)
  assert.equal(isValidHttpUrl('https:///x'), false)
})

test('秘密扫描：URL 查询串令牌参数命中；非敏感参数保留', () => {
  const tokenUrl = 'https://example.com/article?token=' + 'a'.repeat(32)
  const hits = scanSecrets({ url: tokenUrl })
  assert.ok(hits.some((h) => h.path === 'url?token'))

  const sensitiveUrl = 'https://example.com/article?apiKey=' + 'b'.repeat(32)
  assert.ok(scanSecrets({ url: sensitiveUrl }).some((h) => h.path === 'url?apiKey'))

  const cleanUrl = 'https://example.com/article?section=2&page=3'
  assert.equal(scanSecrets({ url: cleanUrl }).length, 0)

  const params = parseQueryParams(cleanUrl)
  assert.deepEqual(params, [
    { name: 'section', value: '2' },
    { name: 'page', value: '3' },
  ])
})
