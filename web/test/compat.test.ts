import test from 'node:test'
import assert from 'node:assert/strict'
import { hasOwn, lastOf, installCompatPolyfills } from '../src/services/compat.js'

test('hasOwn 只认自有属性，不沿原型链取值', () => {
  const obj = { a: 1 }
  assert.equal(hasOwn(obj, 'a'), true)
  assert.equal(hasOwn(obj, 'toString'), false)
  assert.equal(hasOwn(obj, 'missing'), false)
})

test('lastOf 取末元素，空数组返回 undefined', () => {
  assert.equal(lastOf([1, 2, 3]), 3)
  assert.equal(lastOf(['x']), 'x')
  assert.equal(lastOf([]), undefined)
})

test('installCompatPolyfills 幂等且不覆盖原生实现', () => {
  const nativeHasOwn = Object.hasOwn
  const nativeAt = Array.prototype.at
  const nativeFromEntries = Object.fromEntries
  installCompatPolyfills()
  assert.equal(Object.hasOwn, nativeHasOwn)
  assert.equal(Array.prototype.at, nativeAt)
  assert.equal(Object.fromEntries, nativeFromEntries)

  // 模拟内核缺失：删除后重装应补齐。
  // @ts-expect-error 测试构造：临时移除原生方法
  delete Object.hasOwn
  // @ts-expect-error 测试构造：临时移除原生方法
  delete Array.prototype.at
  // @ts-expect-error 测试构造：临时移除原生方法
  delete Object.fromEntries
  installCompatPolyfills()
  assert.equal(typeof Object.hasOwn, 'function')
  assert.equal(typeof Array.prototype.at, 'function')
  assert.equal(typeof Object.fromEntries, 'function')
  assert.equal(Object.hasOwn({ b: 2 }, 'b'), true)
  assert.equal([1, 2].at(-1), 2)
  const entries: Array<[string, number]> = [['a', 1], ['b', 2]]
  assert.deepEqual(Object.fromEntries(entries), { a: 1, b: 2 })
  // 还原
  Object.hasOwn = nativeHasOwn
  Array.prototype.at = nativeAt
  Object.fromEntries = nativeFromEntries
})
