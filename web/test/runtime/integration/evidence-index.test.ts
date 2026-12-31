/**
 * evidencePath 落盘存在性与索引一致性复核（非 FT 命名辅助测试，全局终审必查）。
 * - 冻结 map 全部 130 条 evidencePath 目录在磁盘存在；
 * - l1/pr2-rules/index.json 条目集合精确等于 ownerPr=2 的 88 个 FT；
 * - l2/pr3-runtime/index.json 条目集合精确等于 ownerPr=3 的 17 个 FT；
 * - 每条 testFile 文件存在且源码内含该 testTitle 具名测试；PR3 索引引用的证据文件真实存在。
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, existsSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const HERE = dirname(fileURLToPath(import.meta.url))
const ROOT = join(HERE, '../../../../')

const map = JSON.parse(readFileSync(join(ROOT, 'contracts/runtime/v1/ft-coverage-map.json'), 'utf8')) as {
  entries: Array<{ id: string; ownerPr: number; evidencePath: string }>
}

const pr2Index = JSON.parse(readFileSync(join(ROOT, 'work/desktop-runtime/l1/pr2-rules/index.json'), 'utf8')) as {
  total: number
  entries: Array<{ id: string; testFile: string; testTitle: string }>
}
const pr3Index = JSON.parse(readFileSync(join(ROOT, 'work/desktop-runtime/l2/pr3-runtime/index.json'), 'utf8')) as {
  total: number
  entries: Array<{ id: string; testFile: string; testTitle: string; evidenceRefs: string[] }>
}

test('130 条 map evidencePath 目录在磁盘全部存在', () => {
  const missing: string[] = []
  for (const e of map.entries) {
    const dir = join(ROOT, e.evidencePath.replace(/\/$/, ''))
    if (!existsSync(dir)) { missing.push(`${e.id} -> ${e.evidencePath}`) }
  }
  assert.deepEqual(missing, [])
  assert.equal(map.entries.length, 130)
})

test('PR2 L1 索引 88 条与 map ownerPr=2 集合精确相等，且 testFile/title 真实存在', () => {
  const expected2 = map.entries.filter((e) => e.ownerPr === 2).map((e) => e.id).sort()
  const actual2 = pr2Index.entries.map((e) => e.id).sort()
  assert.deepEqual(actual2, expected2)
  assert.equal(pr2Index.total, 88)
  for (const entry of pr2Index.entries) {
    const fileAbs = join(ROOT, entry.testFile)
    assert.ok(existsSync(fileAbs), `测试文件不存在: ${entry.testFile}`)
    const src = readFileSync(fileAbs, 'utf8')
    assert.ok(src.includes(entry.testTitle), `${entry.id} 标题未在 ${entry.testFile} 出现: ${entry.testTitle}`)
  }
})

test('PR3 L2 索引 17 条与 map ownerPr=3 集合精确相等，testFile/title/证据路径真实存在', () => {
  const expected3 = map.entries.filter((e) => e.ownerPr === 3).map((e) => e.id).sort()
  const actual3 = pr3Index.entries.map((e) => e.id).sort()
  assert.deepEqual(actual3, expected3)
  assert.equal(pr3Index.total, 17)
  for (const entry of pr3Index.entries) {
    const fileAbs = join(ROOT, entry.testFile)
    assert.ok(existsSync(fileAbs), `测试文件不存在: ${entry.testFile}`)
    const src = readFileSync(fileAbs, 'utf8')
    assert.ok(src.includes(entry.testTitle), `${entry.id} 标题未在 ${entry.testFile} 出现: ${entry.testTitle}`)
    for (const ref of entry.evidenceRefs) {
      assert.ok(existsSync(join(ROOT, ref)), `证据文件不存在: ${ref}`)
    }
  }
})
