import test from 'node:test'
import assert from 'node:assert/strict'
import { readMessageEvent } from '../src/services/api/parseEvent.js'

test('message_start 校验用量，缺记录时丢弃', () => {
  const ok = readMessageEvent({
    type: 'message_start',
    message: {
      id: 'msg-1',
      model: 'deepseek-flash',
      usage: { input_tokens: 1, cache_creation_input_tokens: 0, cache_read_input_tokens: 0, output_tokens: 2 },
    },
  })
  assert.equal(ok?.type, 'message_start')
  assert.equal(ok?.message.usage?.output_tokens, 2)

  assert.equal(readMessageEvent({ type: 'message_start' }), null)
})

test('content_block_start 识别文本块并过滤非法引用', () => {
  const ok = readMessageEvent({
    type: 'content_block_start',
    index: 0,
    content_block: {
      type: 'text',
      text: '正文',
      citations: [{ type: 'web_search_result_location', url: 'https://a.com', title: 'A' }],
    },
  })
  assert.equal(ok?.type, 'content_block_start')
  assert.equal(ok?.content_block.type, 'text')

  // 缺 index / 缺文本 / 未知类型均丢弃
  assert.equal(readMessageEvent({ type: 'content_block_start', content_block: { type: 'text', text: 'x' } }), null)
  assert.equal(readMessageEvent({ type: 'content_block_start', index: 0, content_block: { type: 'text' } }), null)
  assert.equal(readMessageEvent({ type: 'content_block_start', index: 0, content_block: { type: 'tool_use', id: 'x', name: 'x', input: {} } })?.type, 'content_block_start')
})

test('content_block_delta 识别文本/思考/签名/引用增量', () => {
  const text = readMessageEvent({ type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text: '增量' } })
  assert.equal(text?.type, 'content_block_delta')
  assert.equal((text as { delta: { type: string } }).delta.type, 'text_delta')
  const bad = readMessageEvent({ type: 'content_block_delta', index: 0, delta: { type: 'input_json_delta', partial_json: '{' } })
  assert.equal(bad, null)
})

test('message_delta 校验结束原因，非法状态丢弃', () => {
  const ok = readMessageEvent({
    type: 'message_delta',
    delta: { stop_reason: 'end_turn', stop_sequence: null },
  })
  assert.equal(ok?.type, 'message_delta')
  assert.equal(readMessageEvent({ type: 'message_delta', delta: { stop_reason: 'unknown' } }), null)
})

test('无法识别的载荷静默丢弃，不抛异常', () => {
  assert.equal(readMessageEvent(null), null)
  assert.equal(readMessageEvent('string'), null)
  assert.equal(readMessageEvent({ type: 'ping' }), null)
  assert.equal(readMessageEvent({ type: 'weird_event' }), null)
})
