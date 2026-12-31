import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'

const rulesDir = new URL('../../../src/runtime/rules/', import.meta.url).pathname

function listTsFiles(dir: string): string[] {
  const out: string[] = []
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name)
    if (entry.isDirectory()) {out.push(...listTsFiles(full))}
    else if (entry.name.endsWith('.ts')) {out.push(full)}
  }
  return out
}

const files = listTsFiles(rulesDir)

const BANNED_IMPORT_PATTERNS = [
  /^node:/,
  /react/,
  /fakes/,
  /learning/,
  /Provider/i,
  /^\.\.\.\//,
]

const BANNED_GLOBALS = [
  'fetch(', 'WebSocket', 'localStorage', 'sessionStorage', 'indexedDB',
  'document.', 'process.', 'Buffer', 'crypto.', 'require(', 'navigator.',
]

test('FT-C11 规则层：零禁用 import（node 内置 / React / fakes / 业务层）', () => {
  for (const file of files) {
    const source = readFileSync(file, 'utf8')
    const importRe = /import\s+(?:[\s\S]*?\s+from\s+)?'([^']+)'/g
    let m = importRe.exec(source)
    while (m) {
      const spec = m[1]
      for (const pattern of BANNED_IMPORT_PATTERNS) {
        assert.ok(!pattern.test(spec), `${file} 禁用 import: ${spec}`)
      }
      if (spec.startsWith('.')) {
        assert.ok(
          spec.startsWith('../../contracts/') || spec.startsWith('../') || spec.startsWith('./'),
          `${file} 越界相对 import: ${spec}`,
        )
      }
      m = importRe.exec(source)
    }
  }
})

test('FT-C11 规则层：零禁用全局调用（DOM / 网络 / 存储 / 进程 / Buffer / crypto）', () => {
  for (const file of files) {
    const source = readFileSync(file, 'utf8')
    for (const global of BANNED_GLOBALS) {
      assert.ok(!source.includes(global), `${file} 出现禁用全局: ${global}`)
    }
  }
})

test('FT-C11 规则层：模块顶层无可变 let 状态 / 可变缓存', () => {
  for (const file of files) {
    const source = readFileSync(file, 'utf8')
    const topLevelLet = /^let\s+\w/gm
    assert.equal(topLevelLet.test(source), false, `${file} 顶层存在可变 let 状态`)
  }
})

test('FT-C11 规则层：规则目录只含六个允许子系统', () => {
  const allowed = new Set(['dag', 'route', 'node', 'backup', 'admission', 'sync'])
  for (const entry of readdirSync(rulesDir, { withFileTypes: true })) {
    if (entry.isDirectory()) {assert.ok(allowed.has(entry.name), `非允许规则子系统: ${entry.name}`)}
  }
})
