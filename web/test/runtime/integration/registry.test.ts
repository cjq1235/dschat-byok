import test from 'node:test'
import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { listEntities, validateEntity } from '../../../src/runtime/contracts/schemaRegistry.js'
import { SCHEMA_REGISTRY_DATA } from '../../../src/runtime/contracts/schemaRegistryData.js'

/** 磁盘契约 Schema 目录（唯一事实源）。 */
const SCHEMAS_DIR = new URL('../../../../contracts/runtime/v1/', import.meta.url)

/**
 * 子目录探针：证明 test/runtime/** 递归 glob 同时覆盖根直属与子目录测试文件。
 * 同时核对：提交进仓库的静态 TS 注册表数据与落盘 JSON Schema 深度相等，事实源不分叉。
 */
test('注册表：36 个实体 Schema 全部可加载，清单与契约一致', () => {
  const entities = listEntities()
  assert.equal(entities.length, 36)
  for (const entity of entities) {
    assert.match(entity, /^[a-z0-9-]+$/)
  }
})

test('注册表：静态内嵌 Schema 与磁盘 JSON 逐份深度相等（唯一事实源不分叉）', () => {
  const files = readdirSync(SCHEMAS_DIR).filter((name) => name.endsWith('.schema.json')).sort()
  assert.ok(files.length >= 37)
  for (const file of files) {
    const onDisk = JSON.parse(readFileSync(new URL(file, SCHEMAS_DIR), 'utf8'))
    const staticData = SCHEMA_REGISTRY_DATA[file]
    assert.ok(staticData, `静态注册表缺少 ${file}`)
    assert.deepEqual(staticData, onDisk, `静态数据与磁盘 Schema 不一致: ${file}`)
  }
})

test('注册表：实体名未知时返回 CONTRACT_MALFORMED_JSON，不抛异常', () => {
  const result = validateEntity('no-such-entity', {})
  assert.equal(result.ok, false)
  assert.equal(result.ok ? '' : result.code, 'CONTRACT_MALFORMED_JSON')
})
