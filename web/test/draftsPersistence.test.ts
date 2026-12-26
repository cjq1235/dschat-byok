import test from 'node:test'
import assert from 'node:assert/strict'

// drafts → settings → providers/index → api/client 链路在 node:test 下需先注入 __API_ORIGIN__。
;(globalThis as Record<string, unknown>).__API_ORIGIN__ ??= 'https://api.deepseek.com'

const { createMemoryKv } = await import('../src/services/storage/memory.js')
const {
  createDraftStore,
  serializeDraftText,
  deserializeDraftText,
} = await import('../src/services/chat/drafts.js')

test('草稿文本写入后，基于同一 KV 的新 store 惰性恢复（刷新/重启路径）', () => {
  const kv = createMemoryKv()
  const first = createDraftStore(kv)
  first.setDraftText('sess-1', '  还没发送的草稿  ')
  assert.equal(kv.getItem('chat-demo:draft:sess-1'), '  还没发送的草稿  ')

  // 模拟重启：新 store、空内存，从 KV 恢复。
  const second = createDraftStore(kv)
  const restored = second.getDraft('sess-1')
  assert.equal(restored.text, '  还没发送的草稿  ')
  assert.deepEqual(restored.attachments, [])
})

test('空文本清除持久化键；新对话草稿使用 _new 键', () => {
  const kv = createMemoryKv()
  const store = createDraftStore(kv)
  store.setDraftText(null, '新对话里的草稿')
  assert.equal(kv.getItem('chat-demo:draft:_new'), '新对话里的草稿')
  store.setDraftText(null, '')
  assert.equal(kv.getItem('chat-demo:draft:_new'), null)
})

test('发送成功 / 删除草稿都会移除持久化文本', () => {
  const kv = createMemoryKv()
  const store = createDraftStore(kv)
  store.setDraftText('sess-2', '待发送')
  store.clearSentDraft('sess-2')
  assert.equal(kv.getItem('chat-demo:draft:sess-2'), null)

  store.setDraftText('sess-3', '另一份')
  store.clearDraft('sess-3')
  assert.equal(kv.getItem('chat-demo:draft:sess-3'), null)
})

test('clearAllDrafts 释放内存草稿并移除已知持久化键', () => {
  const kv = createMemoryKv()
  const store = createDraftStore(kv)
  store.setDraftText('sess-4', 'a')
  store.setDraftText('sess-5', 'b')
  store.clearAllDrafts()
  assert.equal(kv.getItem('chat-demo:draft:sess-4'), null)
  assert.equal(kv.getItem('chat-demo:draft:sess-5'), null)
  assert.equal(store.getDraft('sess-4').text, '')
})

test('文本序列化/反序列化直接透传，空值回退空串', () => {
  assert.equal(serializeDraftText('你好'), '你好')
  assert.equal(deserializeDraftText('你好'), '你好')
  assert.equal(deserializeDraftText(null), '')
})
