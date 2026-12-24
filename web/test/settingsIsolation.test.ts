import test from 'node:test'
import assert from 'node:assert/strict'
import { createMemoryKv } from '../src/services/storage/memory.js'
import { createSettingsStore } from '../src/services/settings.js'
import { DEFAULT_SYSTEM_PROMPT } from '../src/services/providers/config.js'

test('旧单键一次性迁移到 Anthropic 通道键，旧键清除', () => {
  const kv = createMemoryKv()
  kv.setItem('chat-demo:api-key', 'legacy-key')
  const store = createSettingsStore(kv)
  const state = store.useSettings.getState()
  assert.equal(state.anthropicApiKey, 'legacy-key')
  assert.equal(state.apiKey, 'legacy-key')
  assert.equal(kv.getItem('chat-demo:api-key'), null)
})

test('两通道 Key / 模型 / 地址 / 额外头隔离，互不覆盖', () => {
  const kv = createMemoryKv()
  const store = createSettingsStore(kv)
  store.setChannelApiKey('anthropic', 'anth-key')
  store.setChannelModel('anthropic', 'deepseek-v4-pro')
  store.setChannelBaseUrl('anthropic', 'https://anth.example')
  store.setChannelHeaders('anthropic', { 'X-Anth': 'a' })

  store.setChannelApiKey('openai', 'oai-key')
  store.setChannelModel('openai', 'deepseek-v4-pro')
  store.setChannelBaseUrl('openai', 'https://oai.example')
  store.setChannelHeaders('openai', { 'X-Oai': 'o' })

  let state = store.useSettings.getState()
  // 默认活动通道为 anthropic，apiKey 镜像当前通道
  assert.equal(state.provider, 'anthropic')
  assert.equal(state.apiKey, 'anth-key')
  assert.equal(state.anthropicApiKey, 'anth-key')
  assert.equal(state.openaiApiKey, 'oai-key')

  store.setProvider('openai')
  state = store.useSettings.getState()
  assert.equal(state.provider, 'openai')
  assert.equal(state.apiKey, 'oai-key')

  const anth = store.channelState(state, 'anthropic')
  const oai = store.channelState(state, 'openai')
  assert.equal(anth.baseUrl, 'https://anth.example')
  assert.equal(oai.baseUrl, 'https://oai.example')
  assert.deepEqual(anth.extraHeaders, { 'X-Anth': 'a' })
  assert.deepEqual(oai.extraHeaders, { 'X-Oai': 'o' })
})

test('默认值：Anthropic 通道、默认系统提示、high 审核、flash 模型与官方端点', () => {
  const store = createSettingsStore(createMemoryKv())
  const state = store.useSettings.getState()
  assert.equal(state.provider, 'anthropic')
  assert.equal(state.systemPrompt, DEFAULT_SYSTEM_PROMPT)
  assert.equal(state.safetyLevel, 'high')
  assert.equal(state.anthropicModel, 'deepseek-flash')
  assert.equal(state.openaiModel, 'deepseek-flash')
  assert.equal(state.anthropicBaseUrl, 'https://api.deepseek.com')
  assert.equal(state.openaiBaseUrl, 'https://api.deepseek.com')
})

test('显式切换：切换 Provider 只镜像对应通道 Key，不继承另一通道凭据', () => {
  const kv = createMemoryKv()
  const store = createSettingsStore(kv)
  store.setChannelApiKey('anthropic', 'anth-key')
  store.setChannelApiKey('openai', 'oai-key')
  store.setProvider('openai')
  let state = store.useSettings.getState()
  assert.equal(state.apiKey, 'oai-key')
  store.setProvider('anthropic')
  state = store.useSettings.getState()
  assert.equal(state.apiKey, 'anth-key')
})

test('调试诊断面板默认关闭，开启后持久化到 KV', () => {
  const kv = createMemoryKv()
  const store = createSettingsStore(kv)
  assert.equal(store.useSettings.getState().debugPanel, false)

  store.setDebugPanel(true)
  assert.equal(store.useSettings.getState().debugPanel, true)
  assert.equal(kv.getItem('chat-demo:debug-panel'), 'true')

  const reopened = createSettingsStore(kv)
  assert.equal(reopened.useSettings.getState().debugPanel, true)
})
