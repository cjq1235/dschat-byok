import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { ERROR_CODES, ERROR_CODE_SET } from '../../src/runtime/contracts/codes.js'

interface FtEntry {
  id: string
  group: string
  ownerPr: 1 | 2 | 3
  level: 'L1' | 'L2'
  requirementIds: string[]
  errorCodes: string[]
  scenario: string
  evidencePath: string
}

interface FtMap {
  requirementClosure: string[]
  requirementsWithoutP0FT: string[]
  groupCounts: Record<string, number>
  ownerCounts: Record<string, number>
  entries: FtEntry[]
}

const mapUrl = new URL('../../../contracts/runtime/v1/ft-coverage-map.json', import.meta.url)
const map = JSON.parse(readFileSync(mapUrl, 'utf8')) as FtMap

const EXPECTED_GROUP_COUNTS = { A: 17, B: 7, C: 11, D: 16, E: 13, F: 14, G: 17, H: 12, I: 14, J: 9 }
const EXPECTED_OWNER_COUNTS = { 1: 25, 2: 88, 3: 17 }
const REQ_CLOSURE = new Set(map.requirementClosure)

test('FT 矩阵：130 个唯一 FT ID，分组计数与 §9.6 一致', () => {
  assert.equal(map.entries.length, 130)
  const ids = map.entries.map((e) => e.id)
  assert.equal(new Set(ids).size, 130)
  for (const id of ids) {
    assert.match(id, /^FT-[A-J]\d{2}$/)
  }
  for (const [group, count] of Object.entries(EXPECTED_GROUP_COUNTS)) {
    assert.equal(map.groupCounts[group], count, `group ${group} count`)
    const groupIds = map.entries.filter((e) => e.group === group).map((e) => e.id)
    for (let i = 1; i <= count; i += 1) {
      assert.ok(groupIds.includes(`FT-${group}${String(i).padStart(2, '0')}`), `missing FT-${group}${i}`)
    }
  }
})

test('FT 矩阵：主归属唯一，PR1/PR2/PR3 计数与 §8.2/§12.3 一致', () => {
  const counts = { 1: 0, 2: 0, 3: 0 }
  for (const e of map.entries) {
    assert.ok([1, 2, 3].includes(e.ownerPr), `bad ownerPr ${e.ownerPr}`)
    counts[e.ownerPr] += 1
    assert.ok(['L1', 'L2'].includes(e.level), `level 不得虚标 L3+: ${e.id}`)
  }
  assert.deepEqual(counts, EXPECTED_OWNER_COUNTS)
  assert.deepEqual(map.ownerCounts, EXPECTED_OWNER_COUNTS)
})

test('FT 矩阵：需求 ID 均在 §4.1 十四项闭集内；VLLM-01 无 P0 FT', () => {
  assert.equal(map.requirementClosure.length, 14)
  for (const e of map.entries) {
    for (const req of e.requirementIds) {
      assert.ok(REQ_CLOSURE.has(req), `${e.id} 未知需求 ${req}`)
    }
  }
  const usedReqs = new Set(map.entries.flatMap((e) => e.requirementIds))
  for (const without of map.requirementsWithoutP0FT) {
    assert.ok(!usedReqs.has(without), `${without} 不应出现在 FT 归属中`)
  }
  assert.deepEqual(map.requirementsWithoutP0FT, ['VLLM-01'])
})

test('FT 矩阵：errorCodes 均在 47 码闭集内；47 码每个至少被一条 FT 覆盖', () => {
  const covered = new Set<string>()
  for (const e of map.entries) {
    for (const code of e.errorCodes) {
      assert.ok(ERROR_CODE_SET.has(code), `${e.id} 未知错误码 ${code}`)
      covered.add(code)
    }
  }
  for (const entry of ERROR_CODES) {
    assert.ok(covered.has(entry.code), `错误码 ${entry.code} 未被任何 FT 覆盖`)
  }
  assert.equal(covered.size, 47)
})

test('FT 矩阵：codes.ts 的 ftRefs 反向可查且错误码双向一致', () => {
  const byId = new Map(map.entries.map((e) => [e.id, e]))
  for (const codeEntry of ERROR_CODES) {
    for (const ftId of codeEntry.ftRefs) {
      const entry = byId.get(ftId)
      assert.ok(entry, `ftRef ${ftId} 在矩阵中不存在`)
      assert.ok(entry.errorCodes.includes(codeEntry.code), `${ftId} 未映射回 ${codeEntry.code}`)
    }
  }
})
