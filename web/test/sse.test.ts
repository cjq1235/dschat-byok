import test from 'node:test'
import assert from 'node:assert/strict'
import { ServerSentEventDecoder } from '../src/services/api/sse.js'

test('单事件派发，缺省 event 为 message', () => {
  const decoder = new ServerSentEventDecoder()
  const events = decoder.push('data: hello\n\n')
  assert.equal(events.length, 1)
  assert.equal(events[0].event, 'message')
  assert.equal(events[0].data, 'hello')
})

test('多行 data 以换行拼接', () => {
  const decoder = new ServerSentEventDecoder()
  const events = decoder.push('data: line1\ndata: line2\n\n')
  assert.equal(events[0].data, 'line1\nline2')
})

test('注释行忽略，不产生事件', () => {
  const decoder = new ServerSentEventDecoder()
  assert.equal(decoder.push(': keep-alive\n\n').length, 0)
})

test('event 字段覆盖默认事件名，id 透传', () => {
  const decoder = new ServerSentEventDecoder()
  const events = decoder.push('event: message_stop\nid: 42\ndata: {}\n\n')
  assert.equal(events[0].event, 'message_stop')
  assert.equal(events[0].lastEventId, '42')
})

test('跨分片拼接，空行才派发', () => {
  const decoder = new ServerSentEventDecoder()
  assert.equal(decoder.push('data: frag').length, 0)
  const events = decoder.push('ment\n\n')
  assert.equal(events.length, 1)
  assert.equal(events[0].data, 'fragment')
})

test('end() 丢弃未以空行结尾的残留事件', () => {
  const decoder = new ServerSentEventDecoder()
  decoder.push('data: incomplete')
  assert.equal(decoder.end().length, 0)
})
