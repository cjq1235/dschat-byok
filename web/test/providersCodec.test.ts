import test from 'node:test'
import assert from 'node:assert/strict'
import type { CreateMessageRequest } from '../src/services/api/types.js'
import type { ProviderChannelConfig } from '../src/services/providers/config.js'
import {
  buildOpenaiRequest,
  initialDecodeState,
  mapFinishReason,
  openaiFrameToEvents,
  toOpenaiMessages,
} from '../src/services/providers/openaiCodec.js'

const config: ProviderChannelConfig = {
  apiKey: 'test-key',
  baseUrl: 'https://api.deepseek.com/',
  model: 'deepseek-flash',
  extraHeaders: { 'X-Custom': '1' },
}

const body: CreateMessageRequest = {
  model: 'deepseek-flash',
  system: '你是助手',
  messages: [
    { role: 'latest_reminder', content: '本轮提醒' },
    { role: 'user', content: '你好' },
    { role: 'assistant', content: [{ type: 'text', text: '回答' }] },
  ],
  thinking: { type: 'disabled' },
  tools: [],
  safety_check: { level: 'high' },
}

test('mapFinishReason 归一为内部 StopReason', () => {
  assert.equal(mapFinishReason('stop'), 'end_turn')
  assert.equal(mapFinishReason('length'), 'max_tokens')
  assert.equal(mapFinishReason('tool_calls'), 'tool_use')
  assert.equal(mapFinishReason(undefined), 'end_turn')
})

test('toOpenaiMessages：system 提示与 latest_reminder 转为 system 消息，文件块不落 OpenAI', () => {
  const messages = toOpenaiMessages(body)
  assert.deepEqual(messages, [
    { role: 'system', content: '你是助手' },
    { role: 'system', content: '本轮提醒' },
    { role: 'user', content: '你好' },
    { role: 'assistant', content: '回答' },
  ])
})

test('buildOpenaiRequest：端点、鉴权、模型与流开关正确，额外头透传', () => {
  const { url, init } = buildOpenaiRequest(config, body)
  assert.equal(url, 'https://api.deepseek.com/v1/chat/completions')
  const headers = (init as RequestInit).headers as Record<string, string>
  assert.equal(headers.Authorization, 'Bearer test-key')
  assert.equal(headers['X-Custom'], '1')
  const payload = JSON.parse(String((init as RequestInit).body))
  assert.equal(payload.model, 'deepseek-flash')
  assert.equal(payload.stream, true)
  assert.deepEqual(payload.messages, toOpenaiMessages(body))
  assert.deepEqual(payload.thinking, { type: 'disabled' })
})

test('buildOpenaiRequest：未携带 thinking 时请求体不附加该字段', () => {
  const bodyNoThinking = { ...body, thinking: undefined } as unknown as CreateMessageRequest
  const { init } = buildOpenaiRequest(config, bodyNoThinking)
  const payload = JSON.parse(String((init as RequestInit).body))
  assert.equal('thinking' in payload, false)
  assert.equal(payload.model, 'deepseek-flash')
})

test('openaiFrameToEvents：思考→正文→结束原因与用量归一', () => {
  const state = initialDecodeState()

  const reasoning = openaiFrameToEvents(
    { id: 'id1', model: 'deepseek-flash', choices: [{ delta: { reasoning_content: '思考中' }, finish_reason: null }] },
    state
  )
  assert.equal(reasoning[0].type, 'message_start')
  assert.equal(reasoning[1].type, 'content_block_start')
  assert.equal((reasoning[1] as { index: number }).index, 1)
  assert.equal(reasoning[2].type, 'content_block_delta')

  const text = openaiFrameToEvents(
    { choices: [{ delta: { content: '你好' }, finish_reason: null }] },
    state
  )
  assert.equal(text[0].type, 'content_block_start')
  assert.equal((text[0] as { index: number }).index, 0)
  assert.equal(text[1].type, 'content_block_delta')

  const done = openaiFrameToEvents(
    {
      choices: [{ finish_reason: 'stop' }],
      usage: { prompt_tokens: 10, completion_tokens: 3 },
    },
    state
  )
  const delta = done.find((event) => event.type === 'message_delta')
  assert.ok(delta && delta.type === 'message_delta')
  assert.equal(delta.delta.stop_reason, 'end_turn')
  assert.equal(delta.usage?.input_tokens, 10)
  assert.equal(delta.usage?.output_tokens, 3)
  assert.equal(done.at(-1)?.type, 'message_stop')
})

test('openaiFrameToEvents：帧内 error 对象抛出，交由网络层归为 ApiError', () => {
  const state = initialDecodeState()
  assert.throws(() => openaiFrameToEvents({ error: { message: 'boom' } }, state), /boom/)
})
