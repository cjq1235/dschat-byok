/**
 * Provider 门面：按当前活动通道把请求路由到 Anthropic 兼容线或 OpenAI 兼容线。
 * 上层（chat/store、reply 归集）只消费统一内部请求与内部事件，不感知协议差异。
 *
 * 约束（ADR-005 决策 4 / ADR-004 分层）：
 * - 通道由用户在设置里显式选择；禁止自动切换、自动换 Key、跨通道重试或回退；
 * - 各通道 Key / baseUrl / 额外请求头隔离存储，互不继承或混用；
 * - 能力边界（Files / 语音 / 工具）随通道声明，调用方据此裁剪请求，不静默跨通道发请求。
 */
import { streamMessage, verifyApiKey, type AnthropicEndpointOptions } from '../api/client.js'
import type { CreateMessageRequest, MessageStreamEvent } from '../api/types.js'
import { selectActiveChannelConfig, useSettings } from '../settings.js'
import {
  capabilitiesFor,
  type ProviderCapabilities,
  type ProviderChannelConfig,
  type ProviderId,
} from './config.js'
import { streamOpenai, verifyOpenai } from './openai.js'

export type ActiveProvider = {
  id: ProviderId
  config: ProviderChannelConfig
  capabilities: ProviderCapabilities
}

/** 读取当前活动通道（纯选择，不发请求）。 */
export function activeProvider(): ActiveProvider {
  const state = useSettings.getState()
  const config = selectActiveChannelConfig(state)
  return { id: state.provider, config, capabilities: capabilitiesFor(state.provider) }
}

/** 按活动通道发起流式对话；上层只拿到统一内部事件。 */
export async function* streamActiveMessage(
  body: CreateMessageRequest,
  signal: AbortSignal
): AsyncGenerator<MessageStreamEvent> {
  const { id, config } = activeProvider()
  if (id === 'openai') {
    yield* streamOpenai(config, body, signal)
    return
  }
  const options: AnthropicEndpointOptions = {
    baseUrl: config.baseUrl,
    extraHeaders: config.extraHeaders,
  }
  yield* streamMessage(config.apiKey, body, signal, options)
}

/** 校验活动通道凭据；不切换通道、不回退另一条线。 */
export async function verifyActiveCredential(signal?: AbortSignal): Promise<void> {
  const { id, config } = activeProvider()
  if (id === 'openai') {
    await verifyOpenai(config, signal)
    return
  }
  await verifyApiKey(config.apiKey, signal, {
    baseUrl: config.baseUrl,
    extraHeaders: config.extraHeaders,
  })
}

/**
 * 校验刚输入的凭据（活动通道的端点 / 额外头，Key 用输入值）；
 * 仅在显式保存时才写入，不切换通道、不回退另一条线。
 */
export async function verifyEnteredApiKey(enteredKey: string, signal?: AbortSignal): Promise<void> {
  const { id, config } = activeProvider()
  if (id === 'openai') {
    await verifyOpenai({ ...config, apiKey: enteredKey }, signal)
    return
  }
  await verifyApiKey(enteredKey, signal, {
    baseUrl: config.baseUrl,
    extraHeaders: config.extraHeaders,
  })
}

export {
  capabilitiesFor,
  ANTHROPIC_MODELS,
  OPENAI_MODELS,
  ANTHROPIC_CAPABILITIES,
  OPENAI_CAPABILITIES,
} from './config.js'
export type { ProviderId, ProviderChannelConfig, ProviderCapabilities } from './config.js'
