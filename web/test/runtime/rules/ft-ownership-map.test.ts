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

function extractFtIds(source: string): string[] {
  const ids: string[] = []
  const re = /FT-[A-J]\d{2}/g
  let m = re.exec(source)
  while (m) {
    ids.push(m[0])
    m = re.exec(source)
  }
  return ids
}

const files = listTestFiles(testDir)
const registered = new Map<string, string>()
for (const file of files) {
  const source = readFileSync(file, 'utf8')
  for (const id of extractFtIds(source)) {
    registered.set(id, relative(testDir, file))
  }
}

const byOwner = { 1: new Set<string>(), 2: new Set<string>(), 3: new Set<string>() }
for (const e of map.entries) {byOwner[e.ownerPr].add(e.id)}

test('FT 归属：PR1+PR2 累计 113 个唯一顶层 FT test，无重复', () => {
  const allIds = [...registered.keys()]
  assert.equal(new Set(allIds).size, allIds.length, '存在重复注册的 FT 顶层 test')
  const expected = new Set([...byOwner[1], ...byOwner[2]])
  assert.equal(allIds.length, expected.size)
  for (const id of expected) {
    assert.ok(registered.has(id), `缺少归属 PR1/PR2 的 FT: ${id}`)
  }
})

test('FT 归属：PR2 切片 88 个 FT 全部由本规则层注册', () => {
  for (const id of byOwner[2]) {
    assert.ok(registered.has(id), `缺少 PR2 FT: ${id}`)
  }
})

test('FT 归属：17 个 ownerPr===3 的 FT 不在 PR2 注册', () => {
  for (const id of byOwner[3]) {
    assert.ok(!registered.has(id), `PR3 FT 被提前注册: ${id}`)
  }
})

test('FT 归属：注册 FT 均在 130 矩阵内，无游离 ID', () => {
  const matrix = new Set(map.entries.map((e) => e.id))
  for (const id of registered.keys()) {
    assert.ok(matrix.has(id), `矩阵外 FT: ${id}`)
  }
})
