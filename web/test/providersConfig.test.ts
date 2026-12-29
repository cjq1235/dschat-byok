import test from 'node:test'
import assert from 'node:assert/strict'
import {
  DEFAULT_ANTHROPIC_BASE_URL,
  DEFAULT_OPENAI_BASE_URL,
  ANTHROPIC_MODELS,
  OPENAI_MODELS,
  ANTHROPIC_CAPABILITIES,
  OPENAI_CAPABILITIES,
  isProviderId,
  isAnthropicModel,
  isOpenAiModel,
  normalizeBaseUrl,
  parseExtraHeaders,
  serializeExtraHeaders,
  capabilitiesFor,
} from '../src/services/providers/config.js'

test('isProviderId 仅识别 anthropic / openai', () => {
  assert.equal(isProviderId('anthropic'), true)
  assert.equal(isProviderId('openai'), true)
  assert.equal(isProviderId('openai-compatible'), false)
  assert.equal(isProviderId(null), false)
})

test('normalizeBaseUrl：去尾斜杠、空值回退默认、拒绝非 http(s)', () => {
  assert.equal(normalizeBaseUrl('https://a.com///', 'https://fallback'), 'https://a.com')
  assert.equal(normalizeBaseUrl('', 'https://fallback'), 'https://fallback')
  assert.equal(normalizeBaseUrl('file:///x', 'https://fallback'), 'https://fallback')
  assert.equal(normalizeBaseUrl('ftp://a', 'https://fallback'), 'https://fallback')
})

test('parse/serializeExtraHeaders：注释、空行、分隔符与往返一致', () => {
  const text = '# 注释行\nX-Custom: 1\nX-Token= abc\n\n  Empty: \n'
  const headers = parseExtraHeaders(text)
  assert.deepEqual(headers, { 'X-Custom': '1', 'X-Token': 'abc', Empty: '' })
  const back = serializeExtraHeaders(headers)
  assert.deepEqual(parseExtraHeaders(back), headers)
})

test('模型预设与默认值一致，OpenAI 线不含 deepseek-chat/reasoner', () => {
  const anthropic = ANTHROPIC_MODELS as readonly string[]
  const openai = OPENAI_MODELS as readonly string[]
  assert.ok(anthropic.includes('deepseek-flash'))
  assert.ok(openai.includes('deepseek-flash'))
  assert.equal(ANTHROPIC_MODELS, OPENAI_MODELS)
  assert.ok(!openai.includes('deepseek-chat'))
  assert.ok(!openai.includes('deepseek-reasoner'))
  assert.equal(isAnthropicModel('deepseek-flash'), true)
  assert.equal(isOpenAiModel('deepseek-v4-pro'), true)
  assert.equal(isAnthropicModel('nope'), false)
})

test('能力声明：Anthropic 具备文件/语音/工具，OpenAI 线三者关闭', () => {
  assert.deepEqual(ANTHROPIC_CAPABILITIES, { files: true, speech: true, tools: true })
  assert.deepEqual(OPENAI_CAPABILITIES, { files: false, speech: false, tools: false })
  assert.equal(capabilitiesFor('anthropic'), ANTHROPIC_CAPABILITIES)
  assert.equal(capabilitiesFor('openai'), OPENAI_CAPABILITIES)
})

test('默认端点常量为 DeepSeek 官方开放 API', () => {
  assert.equal(DEFAULT_ANTHROPIC_BASE_URL, 'https://api.deepseek.com')
  assert.equal(DEFAULT_OPENAI_BASE_URL, 'https://api.deepseek.com')
})
