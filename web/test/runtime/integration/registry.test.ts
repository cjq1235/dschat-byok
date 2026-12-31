import test from 'node:test'
import assert from 'node:assert/strict'
import { listEntities, validateEntity } from '../../../src/runtime/contracts/schemaRegistry.js'

/**
 * 子目录探针：证明 test/runtime/** 递归 glob 同时覆盖根直属与子目录测试文件。
 */
test('注册表：36 个实体 Schema 全部可加载，清单与契约一致', () => {
  const entities = listEntities()
  assert.equal(entities.length, 36)
  for (const entity of entities) {
    assert.match(entity, /^[a-z0-9-]+$/)
  }
})

test('注册表：实体名未知时返回 CONTRACT_MALFORMED_JSON，不抛异常', () => {
  const result = validateEntity('no-such-entity', {})
  assert.equal(result.ok, false)
  assert.equal(result.ok ? '' : result.code, 'CONTRACT_MALFORMED_JSON')
})
