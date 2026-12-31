import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { validateEntity } from '../../src/runtime/contracts/schemaRegistry.js'
import { blankTextField } from '../../src/runtime/contracts/textGuard.js'
import { scanSecrets } from '../../src/runtime/contracts/secretScan.js'

test('FT-C02 正反文本空 / 全空白：契约层 EMPTY_TEXT 判定命中', () => {
  assert.equal(blankTextField({ front: '   ', backText: '答案' }), 'front')
  assert.equal(blankTextField({ front: '题干', backText: '\n\t' }), 'backText')
  assert.equal(blankTextField({ front: '题干', backText: '答案' }), null)
})

test('FT-C07 载荷命中秘密字段名 / 形态：SECRET_FIELD_FORBIDDEN', () => {
  const secretPayload = {
    accountRef: 'acct_ref_aa11bb22',
    alias: 'x',
    kind: 'byok',
    authMethod: 'byok',
    capabilities: { tools: false, files: false, speech: false, headless: false, streaming: false, structuredOutput: false, mcp: false, hooks: false, sessionResume: false },
    linkedAt: 1767100800000,
    apiKey: 'sk-1234567890abcdef',
  }
  const hits = scanSecrets(secretPayload)
  assert.ok(hits.some((h) => h.kind === 'field' && h.match === 'apiKey'))
  const result = validateEntity('account-ref-metadata', secretPayload)
  assert.equal(result.ok, false)
  assert.equal(result.ok ? '' : result.code, 'SECRET_FIELD_FORBIDDEN')

  const bearer = scanSecrets({ note: 'Bearer abcdefghijklmnopqrstuvwxyz' })
  assert.ok(bearer.some((h) => h.kind === 'form'))
})

const BANNED_MODULE_SPECIFIERS = [
  /^react$/,
  /^react-dom$/,
  /^@tauri-apps\//,
  /^electron$/,
  /^node:fs$/,
  /^node:crypto$/,
]
const BANNED_GLOBALS = [
  /\bfetch\(/,
  /XMLHttpRequest/,
  /WebSocket/,
  /localStorage/,
  /sessionStorage/,
  /indexedDB/,
  /\bdocument\./,
  /\bwindow\./,
]

function listSourceFiles(dir: string): string[] {
  const entries = readdirSync(dir, { withFileTypes: true })
  const files: string[] = []
  for (const entry of entries) {
    const full = `${dir}/${entry.name}`
    if (entry.isDirectory()) {
      files.push(...listSourceFiles(full))
    } else if (entry.name.endsWith('.ts')) {
      files.push(full)
    }
  }
  return files
}

function importSpecifiers(text: string): string[] {
  const specifiers: string[] = []
  const pattern = /(?:from|import)\s+['"]([^'"]+)['"]/g
  let match: RegExpExecArray | null
  while ((match = pattern.exec(text)) !== null) {
    specifiers.push(match[1] ?? '')
  }
  return specifiers
}

test('FT-C11 契约层零 DOM / 网络 / 存储 / Provider / React import 结构扫描', () => {
  const srcDir = new URL('../../src/runtime/contracts/', import.meta.url)
  const files = listSourceFiles(srcDir.pathname)
  assert.ok(files.length > 0)
  for (const file of files) {
    const text = readFileSync(file, 'utf8')
    for (const specifier of importSpecifiers(text)) {
      for (const banned of BANNED_MODULE_SPECIFIERS) {
        assert.doesNotMatch(specifier, banned, `${file} 禁用模块 ${specifier}`)
      }
    }
    for (const pattern of BANNED_GLOBALS) {
      assert.doesNotMatch(text, pattern, `${file} 命中禁用全局 ${pattern}`)
    }
  }
})
