import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { join, relative } from 'node:path'

interface FtEntry {
  id: string
  ownerPr: 1 | 2 | 3
}

const mapUrl = new URL('../../../../contracts/runtime/v1/ft-coverage-map.json', import.meta.url)
const map = JSON.parse(readFileSync(mapUrl, 'utf8')) as { entries: FtEntry[] }

const testDir = new URL('../', import.meta.url).pathname

function listTestFiles(dir: string): string[] {
  const out: string[] = []
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name)
    if (entry.isDirectory()) {out.push(...listTestFiles(full))}
    else if (entry.name.endsWith('.test.ts')) {out.push(full)}
  }
  return out
}

const FT_RE = /FT-[A-J]\d{2}/g

function extractAllTokens(source: string): string[] {
  const ids: string[] = []
  let m = FT_RE.exec(source)
  while (m) {
    ids.push(m[0])
    m = FT_RE.exec(source)
  }
  return ids
}

/** 只从真实 test(...) 标题首位提取 FT ID（标题以 'FT-' 或 "FT-" 开头）。 */
function extractTitleFtIds(source: string): string[] {
  const ids: string[] = []
  const titleRe = /test\(\s*['"`](FT-[A-J]\d{2})/g
  let m = titleRe.exec(source)
  while (m) {
    ids.push(m[1])
    m = titleRe.exec(source)
  }
  return ids
}

const files = listTestFiles(testDir)

// 标题首位注册的 FT ID → 首个出现文件；以及具名测试调用点计数。
const registeredByTitle = new Map<string, string>()
let titleCallSites = 0
// 源码中出现的全部 FT token（含跨层复核注释/消息引用），用于闭集检查。
const tokensByFile = new Map<string, string[]>()

for (const file of files) {
  const source = readFileSync(file, 'utf8')
  for (const id of extractTitleFtIds(source)) {
    titleCallSites += 1
    if (!registeredByTitle.has(id)) {
      registeredByTitle.set(id, relative(testDir, file))
    }
  }
  tokensByFile.set(file, extractAllTokens(source))
}

const byOwner = { 1: new Set<string>(), 2: new Set<string>(), 3: new Set<string>() }
for (const e of map.entries) {byOwner[e.ownerPr].add(e.id)}
const matrix = new Set(map.entries.map((e) => e.id))
const registered = new Set(registeredByTitle.keys())

test('FT 归属：P0 全三片累计 130 个唯一 FT 均由真实具名 test 标题注册', () => {
  assert.equal(registered.size, matrix.size, `唯一 FT 数不一致: 实际 ${registered.size} / 矩阵 ${matrix.size}`)
  for (const id of matrix) {
    assert.ok(registered.has(id), `缺少矩阵 FT 的具名测试: ${id}`)
  }
  for (const id of registered) {
    assert.ok(matrix.has(id), `矩阵外游离 FT: ${id}`)
  }
})

test('FT 归属：按 ownerPr 分组全覆盖（PR1=25 / PR2=88 / PR3=17）', () => {
  for (const [owner, expected] of Object.entries(byOwner)) {
    for (const id of expected) {
      assert.ok(registered.has(id), `缺少归属 PR${owner} 的 FT: ${id}`)
    }
  }
  assert.equal(byOwner[1].size, 25)
  assert.equal(byOwner[2].size, 88)
  assert.equal(byOwner[3].size, 17)
})

test('FT 归属：源码中所有 FT token 均在 130 矩阵闭集内，无游离 ID', () => {
  for (const [file, tokens] of tokensByFile) {
    for (const id of tokens) {
      assert.ok(matrix.has(id), `${relative(testDir, file)} 含矩阵外 FT: ${id}`)
    }
  }
})

test('FT 归属：具名测试调用点计数（同 FT 多实体样本可多点注册）', () => {
  assert.ok(titleCallSites >= registered.size, `调用点 ${titleCallSites} 少于唯一 FT ${registered.size}`)
})
