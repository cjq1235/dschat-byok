import test from 'node:test'
import assert from 'node:assert/strict'
import { scanSecrets } from '../../src/runtime/contracts/secretScan.js'

test('秘密扫描：合法 sha256 哈希不误杀', () => {
  const hash = 'sha256:' + 'a'.repeat(64)
  assert.equal(scanSecrets({ note: hash, nested: { ref: hash } }).length, 0)
})

test('秘密扫描：sk- / Bearer / PEM 形态命中', () => {
  assert.ok(scanSecrets({ t: 'sk-1234567890abcdefABCDEF' }).some((h) => h.match === 'sk-prefix'))
  assert.ok(scanSecrets({ t: 'Bearer abcdefghijklmnop' }).some((h) => h.match === 'bearer-prefix'))
  assert.ok(scanSecrets({ t: '-----BEGIN OPENSSH PRIVATE KEY-----' }).some((h) => h.match === 'pem-private-key'))
})

test('秘密扫描：禁区字段名命中（含嵌套与未知字段位置）', () => {
  const hits = scanSecrets({ outer: { apiKey: 'x' }, cookie: 'y' })
  assert.ok(hits.some((h) => h.path === 'outer.apiKey'))
  assert.ok(hits.some((h) => h.path === 'cookie'))
  assert.equal(scanSecrets({ safe: { alias: 'byok-local', count: 3 } }).length, 0)
})
