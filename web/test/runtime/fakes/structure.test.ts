/**
 * PR3 Fake 层结构与边界静态扫描：
 * - fakes 源码不得引入禁用 Node 内置 / 浏览器全局 / 存储 / 网络；
 * - 依赖只能指向 PR1 contracts 与 PR2 rules（不接既有聊天/学习主路径）；
 * - 工厂闭包隔离：两个 Fake 实例状态互不串扰；入参不被 mutate。
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'
import { makeWorld, makeProfile, makeRunInput } from '../../../src/runtime/fakes/scenario/common.js'

const FAKES_DIR = fileURLToPath(new URL('../../../src/runtime/fakes', import.meta.url))

function walk(dir: string): string[] {
  const out: string[] = []
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name)
    if (entry.isDirectory()) {
      out.push(...walk(full))
    } else if (entry.name.endsWith('.ts')) {
      out.push(full)
    }
  }
  return out
}

const FORBIDDEN = [
  'node:fs', 'node:fs/promises', 'node:path', 'node:child_process', 'node:http',
  'node:https', 'node:net', 'node:dgram', 'node:crypto', 'node:worker_threads',
  'fetch(', 'WebSocket', 'XMLHttpRequest', 'indexedDB', 'localStorage',
  'document.', 'window.', 'process.env', 'React', 'idb', 'sql.js',
]

function stripComments(source: string): string {
  return source
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/\/\/.*$/gm, '')
}

test('结构扫描：fakes 源码不含禁用内置 / 浏览器全局 / 存储 / 网络入口', () => {
  const files = walk(FAKES_DIR)
  assert.ok(files.length > 0)
  for (const file of files) {
    const code = stripComments(readFileSync(file, 'utf8'))
    for (const token of FORBIDDEN) {
      assert.ok(!code.includes(token), `${relative(FAKES_DIR, file)} 含禁用入口: ${token}`)
    }
  }
})

test('结构扫描：fakes 依赖仅指向 contracts / rules 或 fakes 内部，不接既有主路径', () => {
  const files = walk(FAKES_DIR)
  const internalModules = new Set(files.map((f) => f.split('/').pop()?.replace(/\.ts$/, '.js') ?? ''))
  for (const file of files) {
    const code = stripComments(readFileSync(file, 'utf8'))
    const imports = [...code.matchAll(/from\s+'([^']+)'/g)].map((m) => m[1])
    for (const imp of imports) {
      const isContract = imp.includes('/contracts/')
      const isRule = imp.includes('/rules/')
      const isSelf = imp.startsWith('./')
      const sibling = imp.split('/').pop() ?? ''
      const isInternalSibling = imp.startsWith('../') && internalModules.has(sibling)
      const ok = isContract || isRule || isSelf || isInternalSibling
      assert.ok(ok, `${relative(FAKES_DIR, file)} 越界依赖: ${imp}`)
    }
  }
})

test('闭包隔离：两个 Fake 世界审计事件与账号状态互不串扰', () => {
  const w1 = makeWorld()
  const w2 = makeWorld()
  const p = makeProfile()
  const rejected = w1.runtime.startRun(p, makeRunInput(p, 'q', { toolInput: { secret: 'sk-zzzzzzzzzzzzzzzz' } }))
  assert.ok(!rejected.ok)
  assert.equal(w1.audit.events().length, 1)
  assert.equal(w2.audit.events().length, 0)
})

test('入参不被 mutate：startRun 后画像与输入保持原形状', () => {
  const world = makeWorld()
  const profile = makeProfile()
  const input = makeRunInput(profile, 'q', { toolInput: { a: 1 } })
  const frozenProfile = { ...profile }
  const h = world.runtime.startRun(profile, input)
  assert.ok(h.ok)
  assert.deepEqual({ ...profile, capabilities: profile.capabilities }, frozenProfile)
  assert.equal(input.toolInput?.a, 1)
})
