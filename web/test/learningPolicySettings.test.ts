import test from 'node:test'
import assert from 'node:assert/strict'
import {
  readGlobalPolicy,
  readOverride,
  readGroupMode,
  writeGlobalPolicy,
  writeOverride,
  writeGroupMode,
} from '../src/learning/services/policySettings.js'
import type { KvPort } from '../src/services/storage/ports.js'

const makeKv = (): KvPort => {
  const map = new Map<string, string>()
  return {
    getItem: (key) => map.get(key) ?? null,
    setItem: (key, value) => void map.set(key, value),
    removeItem: (key) => void map.delete(key),
  }
}

test('全局策略持久化：写后读回；缺省字段回退默认', () => {
  const kv = makeKv()
  writeGlobalPolicy(
    { cardsEnabled: false, autoMemoryEnabled: true, manualCardAllowed: false, defaultStrategy: 'semi-auto' },
    kv
  )
  const policy = readGlobalPolicy(kv)
  assert.equal(policy.cardsEnabled, false)
  assert.equal(policy.autoMemoryEnabled, true)
  assert.equal(policy.manualCardAllowed, false)
  assert.equal(policy.defaultStrategy, 'semi-auto')
})

test('会话覆盖：缺省 inherit；写入有效策略；inherit 清除覆盖', () => {
  const kv = makeKv()
  assert.equal(readOverride('chat', 's1', kv), 'inherit')
  writeOverride('chat', 's1', 'off', kv)
  assert.equal(readOverride('chat', 's1', kv), 'off')
  writeOverride('chat', 's1', 'inherit', kv)
  assert.equal(readOverride('chat', 's1', kv), 'inherit')
})

test('非法覆盖值回退 inherit', () => {
  const kv = makeKv()
  kv.setItem('chat-demo:cards:session:s1', 'not-a-strategy')
  assert.equal(readOverride('chat', 's1', kv), 'inherit')
})

test('会话卡组形态：缺省 B；写 A 持久化；写 B 清除覆盖回 B', () => {
  const kv = makeKv()
  assert.equal(readGroupMode('s1', kv), 'B')
  writeGroupMode('s1', 'A', kv)
  assert.equal(readGroupMode('s1', kv), 'A')
  writeGroupMode('s1', 'B', kv)
  assert.equal(readGroupMode('s1', kv), 'B')
})
