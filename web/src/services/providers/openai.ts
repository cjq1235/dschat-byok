/**
 * OpenAI 兼容 Provider 的网络编排：把统一内部请求发到 OpenAI `/v1/chat/completions`，
 * SSE 帧交给纯函数编解码（openaiCodec.ts）归一为内部事件。
 *
 * 边界（ADR-005 决策 4/5）：
 * - 本通道不接 Files API、不接 DeepSeek 语音工具（能力声明见 config.ts）；
 * - 不自动切换通道、不跨通道重试；Key / 端点 / 额外头按通道隔离；
 * - 工具调用本期只做基本归一，不静默把搜索/附件请求发到不支持的通道。
 */
import { ApiError } from '../api/errors.js'
import { readServerSentEvents } from '../api/sse.js'
import type { CreateMessageRequest, MessageStreamEvent } from '../api/types.js'
import type { ProviderChannelConfig } from './config.js'
import {
  buildOpenaiRequest,
  initialDecodeState,
  openaiFrameToEvents,
  type OpenaiFrame,
} from './openaiCodec.js'

/** 走 OpenAI 兼容流式通道；非 2xx / 非 SSE / 非 JSON 错误归一为 ApiError。 */
export async function* streamOpenai(
  config: ProviderChannelConfig,
  body: CreateMessageRequest,
  signal: AbortSignal,
  onActivity?: () => void
): AsyncGenerator<MessageStreamEvent> {
  const { url, init } = buildOpenaiRequest(config, body)
  let response: Response
  try {
    response = await fetch(url, { ...init, signal })
  } catch (error) {
    if (signal.aborted) {
      throw error
    }
    throw new ApiError('network', error instanceof Error ? error.message : String(error))
  }
  const contentType = response.headers.get('Content-Type') ?? ''
  if (!response.ok) {
    const text = await response.text().catch(() => '')
    throw new ApiError(
      'http',
      text || response.statusText,
      response.status
    )
  }
  if (!response.body || !contentType.includes('text/event-stream')) {
    throw new ApiError('protocol', 'OpenAI provider returned a non-stream response')
  }
  const state = initialDecodeState()
  for await (const { data } of readServerSentEvents(response.body, signal, onActivity)) {
    if (data === '[DONE]') {
      if (!state.emittedStop) {
        yield { type: 'message_stop' }
      }
      return
    }
    let payload: OpenaiFrame
    try {
      payload = JSON.parse(data)
    } catch {
      continue
    }
    try {
      yield* openaiFrameToEvents(payload, state)
    } catch (error) {
      throw new ApiError('stream', error instanceof Error ? error.message : String(error))
    }
    if (state.emittedStop) {
      return
    }
  }
  if (!state.emittedStop) {
    throw new ApiError('interrupted', '')
  }
}

/** 校验 OpenAI 通道凭据（GET /models）。 */
export async function verifyOpenai(
  config: ProviderChannelConfig,
  signal?: AbortSignal
): Promise<void> {
  const url = `${config.baseUrl.replace(/\/+$/, '')}/models`
  let response: Response
  try {
    response = await fetch(url, {
      method: 'GET',
      headers: { Authorization: `Bearer ${config.apiKey}`, ...config.extraHeaders },
      signal,
    })
  } catch (error) {
    if (signal?.aborted) {
      throw error
    }
    throw new ApiError('network', error instanceof Error ? error.message : String(error))
  }
  if (!response.ok) {
    const text = await response.text().catch(() => '')
    throw new ApiError(
      'http',
      text || response.statusText,
      response.status
    )
  }
}
