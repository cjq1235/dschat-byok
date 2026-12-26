import test from 'node:test'
import assert from 'node:assert/strict'
import type { AssistantMessage } from '../src/services/chat/types.js'
import type { CreateOutcome } from '../src/learning/services/cardService.js'

;(globalThis as Record<string, unknown>).__API_ORIGIN__ ??= 'https://api.deepseek.com'
const { applyCardAiOutcome } = await import('../src/services/chat/learningHook.js')

const reply = (): AssistantMessage => ({
  id: 'r1',
  role: 'assistant',
  createdAt: 1,
  model: null,
  prefix: true,
  status: 'done',
  blocks: [{ type: 'text', text: '原回答' }],
  error: { kind: 'protocol', message: '既有错误元数据不应被卡片流程覆盖' },
})

test('AI 成卡失败：只写 cardAiError，不改变原回复 status 或既有错误', () => {
  const original = reply()
  const next = applyCardAiOutcome(original, { outcome: 'ai-failed', reason: 'timeout' })

  assert.equal(next.status, 'done')
  assert.equal(next.cardAiError, 'timeout')
  assert.deepEqual(next.error, original.error)
  assert.equal(original.cardAiError, undefined)
})

test('AI 显式重试成功：清除 cardAiError，原回复仍保持 done', () => {
  const original = { ...reply(), cardAiError: 'timeout' as const }
  const outcome = { outcome: 'reused', card: { id: 'card-1' } } as CreateOutcome
  const next = applyCardAiOutcome(original, outcome)

  assert.equal(next.status, 'done')
  assert.equal(next.cardAiError, undefined)
  assert.deepEqual(next.blocks, original.blocks)
})
