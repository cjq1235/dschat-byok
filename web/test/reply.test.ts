import test from 'node:test'
import assert from 'node:assert/strict'
import type { MessageStreamEvent } from '../src/services/api/types.js'
import type { AssistantMessage, Message, UserMessage } from '../src/services/chat/types.js'
import {
  applyEvent,
  canContinueReply,
  getContextRounds,
  getReplyText,
  getThinkingSeconds,
  settleReply,
  toRequestMessages,
} from '../src/services/chat/reply.js'

const baseReply = (over: Partial<AssistantMessage> = {}): AssistantMessage => ({
  id: 'reply-1',
  role: 'assistant',
  createdAt: 1_000,
  model: 'deepseek-flash',
  prefix: true,
  status: 'pending',
  blocks: [],
  ...over,
})

const textEvent = (index: number, text: string): MessageStreamEvent => ({
  type: 'content_block_start',
  index,
  content_block: { type: 'text', text },
})

const textDelta = (index: number, text: string): MessageStreamEvent => ({
  type: 'content_block_delta',
  index,
  delta: { type: 'text_delta', text },
})

test('applyEvent 累积文本增量并追加引用', () => {
  let reply = baseReply()
  const indexes = new Map<number, number>()
  reply = applyEvent(reply, textEvent(0, '你好'), 1_000, indexes)
  reply = applyEvent(reply, textDelta(0, '，世界'), 1_000, indexes)
  reply = applyEvent(
    reply,
    {
      type: 'content_block_delta',
      index: 0,
      delta: {
        type: 'citations_delta',
        citation: {
          type: 'web_search_result_location',
          url: 'https://example.com',
          title: '示例',
          cited_text: '你好',
          encrypted_index: '',
        },
      },
    },
    1_000,
    indexes
  )
  assert.equal(reply.status, 'streaming')
  assert.equal(reply.blocks.length, 1)
  const block = reply.blocks[0]
  assert.equal(block.type, 'text')
  assert.equal(block.text, '你好，世界')
  assert.equal(block.citations?.length, 1)
  assert.equal(block.citations[0].url, 'https://example.com')
})

test('applyEvent 累积思考增量与签名，结束时补上 endedAt', () => {
  let reply = baseReply()
  const indexes = new Map<number, number>()
  reply = applyEvent(
    reply,
    {
      type: 'content_block_start',
      index: 1,
      content_block: { type: 'thinking', thinking: '先估算', signature: '' },
    },
    1_000,
    indexes
  )
  reply = applyEvent(
    reply,
    {
      type: 'content_block_delta',
      index: 1,
      delta: { type: 'thinking_delta', thinking: '内存层级' },
    },
    1_000,
    indexes
  )
  reply = applyEvent(
    reply,
    {
      type: 'content_block_delta',
      index: 1,
      delta: { type: 'signature_delta', signature: 'sig-1' },
    },
    1_000,
    indexes
  )
  reply = applyEvent(reply, { type: 'content_block_stop', index: 1 }, 2_000, indexes)
  const block = reply.blocks[0]
  assert.equal(block.type, 'thinking')
  assert.equal(block.thinking, '先估算内存层级')
  assert.equal(block.signature, 'sig-1')
  assert.equal(block.endedAt, 2_000)
})

test('applyEvent message_delta 记录结束原因与用量', () => {
  let reply = baseReply()
  reply = applyEvent(reply, textEvent(0, 'x'), 1_000, new Map())
  reply = applyEvent(
    reply,
    {
      type: 'message_delta',
      delta: { stop_reason: 'max_tokens', stop_sequence: null },
      usage: { input_tokens: 10, cache_creation_input_tokens: 0, cache_read_input_tokens: 0, output_tokens: 5 },
    },
    1_000,
    new Map()
  )
  assert.equal(reply.stopReason, 'max_tokens')
  assert.equal(reply.usage?.output_tokens, 5)
})

test('settleReply 拒绝回复丢弃思考与正文，只留工具块', () => {
  const reply: AssistantMessage = {
    ...baseReply(),
    status: 'streaming',
    stopReason: 'refusal',
    blocks: [
      { type: 'thinking', thinking: '思考', startedAt: 1 },
      { type: 'text', text: '被拒绝的正文' },
    ],
  }
  const settled = settleReply(reply, 'done', 3_000)
  assert.equal(settled.blocks.length, 0)
})

test('settleReply 收尾未结束的思考块', () => {
  const reply: AssistantMessage = {
    ...baseReply(),
    status: 'streaming',
    blocks: [{ type: 'thinking', thinking: '未结束', startedAt: 1_000 }],
  }
  const settled = settleReply(reply, 'stopped', 2_000)
  const block = settled.blocks[0]
  assert.equal(block.type, 'thinking')
  assert.equal(block.endedAt, 2_000)
})

test('canContinueReply：停止或 max_tokens 完成可续写，其余不可', () => {
  assert.equal(canContinueReply(baseReply({ status: 'stopped' })), true)
  assert.equal(
    canContinueReply(baseReply({ status: 'done', stopReason: 'max_tokens' })),
    true
  )
  assert.equal(canContinueReply(baseReply({ status: 'error' })), false)
  assert.equal(
    canContinueReply(baseReply({ status: 'done', stopReason: 'refusal' })),
    false
  )
  assert.equal(
    canContinueReply(baseReply({ status: 'done', stopReason: 'tool_use' })),
    false
  )
})

test('getReplyText 只拼接正文文本块', () => {
  const reply = baseReply({
    blocks: [
      { type: 'thinking', thinking: '思考', startedAt: 1 },
      { type: 'text', text: '第一段' },
      { type: 'text', text: '第二段' },
    ],
  })
  assert.equal(getReplyText(reply), '第一段第二段')
})

const user = (id: string, content: string): UserMessage => ({
  id,
  role: 'user',
  content,
  files: [],
  createdAt: 1,
})

const assistant = (id: string, text: string, over: Partial<AssistantMessage> = {}): AssistantMessage => ({
  id,
  role: 'assistant',
  createdAt: 2,
  model: 'deepseek-flash',
  prefix: true,
  status: 'done',
  blocks: [{ type: 'text', text }],
  ...over,
})

test('getContextRounds 只保留成对且有可用回答的轮次', () => {
  const history: Message[] = [
    user('u1', '问题一'),
    assistant('a1', '回答一'),
    user('u2', '问题二'),
    assistant('a2', '空回答', { blocks: [] }),
    user('u3', '问题三'),
  ]
  const rounds = getContextRounds(history)
  assert.equal(rounds.length, 1)
  assert.equal(rounds[0][0].id, 'u1')
  assert.equal(rounds[0][1].id, 'a1')
})

test('toRequestMessages 组装历史轮次与本轮提问，省略空提问', () => {
  const history: Message[] = [user('u1', '历史问题'), assistant('a1', '历史回答')]
  const messages = toRequestMessages(history, user('u2', '本轮提问'))
  assert.equal(messages.length, 3)
  assert.equal(messages[0].role, 'user')
  assert.equal(messages[1].role, 'assistant')
  assert.equal(messages[2].role, 'user')

  const emptyHistory: Message[] = [user('u9', ''), assistant('a9', '回答')]
  const skipped = toRequestMessages(emptyHistory, user('u2', '本轮提问'))
  assert.equal(skipped.length, 1)
  assert.equal(skipped[0].role, 'user')
})

test('getThinkingSeconds 至少 1 秒并按毫秒换算', () => {
  assert.equal(getThinkingSeconds(1_000, 1_500), 1)
  assert.equal(getThinkingSeconds(1_000, 4_000), 3)
})
