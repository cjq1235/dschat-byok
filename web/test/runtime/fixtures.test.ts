import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { validateEntity, validateRaw, listEntities } from '../../src/runtime/contracts/schemaRegistry.js'
import { ERROR_CODE_SET } from '../../src/runtime/contracts/codes.js'

interface FixtureManifest {
  legal: Record<string, unknown>
  illegal: Array<{
    id: string
    entity: string
    expectedCode: string
    layer: 'contract' | 'rule'
    note: string
    value?: unknown
    rawText?: string
  }>
  codeCoverage: Record<string, string[]>
}

const manifest = JSON.parse(
  readFileSync(new URL('../../../fixtures/runtime/v1/manifest.json', import.meta.url), 'utf8'),
) as FixtureManifest

test('fixtures：36 个合法实体样本全部通过契约校验', () => {
  const registered = new Set(listEntities())
  for (const [entity, value] of Object.entries(manifest.legal)) {
    assert.ok(registered.has(entity), `未登记实体 ${entity}`)
    const result = validateEntity(entity, value)
    assert.ok(result.ok, `legal ${entity} 应通过: ${result.ok ? '' : result.code}`)
  }
})

test('fixtures：契约层非法样本命中预期错误码；规则层样本契约层通过', () => {
  for (const fx of manifest.illegal) {
    const result = fx.rawText !== undefined ? validateRaw(fx.entity, fx.rawText) : validateEntity(fx.entity, fx.value)
    if (fx.layer === 'contract') {
      assert.equal(result.ok, false, `${fx.id} 应拒绝`)
      assert.equal(result.ok ? '' : result.code, fx.expectedCode, `${fx.id} 错误码不符`)
    } else {
      assert.ok(ERROR_CODE_SET.has(fx.expectedCode), `${fx.id} 预期码不在闭集`)
      assert.ok(result.ok, `${fx.id} 规则层样本契约层应通过: ${result.ok ? '' : result.code}`)
    }
  }
})

test('fixtures：47 个错误码每个至少有一条 fixture 覆盖', () => {
  for (const code of ERROR_CODE_SET) {
    assert.ok(manifest.codeCoverage[code]?.length >= 1, `码 ${code} 无 fixture`)
  }
  assert.equal(Object.keys(manifest.codeCoverage).length, 47)
})
