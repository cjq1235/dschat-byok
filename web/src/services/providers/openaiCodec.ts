/**
 * OpenAI 兼容线的纯函数编解码：内部请求 ↔ OpenAI 消息、OpenAI SSE 帧 ↔ 内部事件。
 * 不触碰 DOM / 网络 / 本地存储，可在 Node 单测中直接复跑。
 */
import type {
  CreateMessageRequest,
  MessageParam,
  MessageStreamEvent,
  StopReason,
} from '../api/types.js'
import type { ProviderChannelConfig } from './config.js'

type OpenaiMessage = { role: 'system' | 'user' | 'assistant'; content: string }

type OpenaiDelta = { content?: string; reasoning_content?: string }

type OpenaiChoice = { delta?: OpenaiDelta; finish_reason?: string | null }

export type OpenaiFrame = {
  id?: string
  model?: string
  choices?: OpenaiChoice[]
  usage?: {
    prompt_tokens?: number
    completion_tokens?: number
    input_tokens?: number
    output_tokens?: number
  }
  error?: { message?: string; type?: string | null; code?: string | null }
}

/** OpenAI finish_reason → 内部 StopReason。 */
export function mapFinishReason(reason?: string | null): StopReason {
  switch (reason) {
    case 'length':
      return 'max_tokens'
    case 'tool_calls':
      return 'tool_use'
    case 'stop':
    case 'end_turn':
      return 'end_turn'
    default:
      return 'end_turn'
  }
}

/** 从内部消息块里抽取纯文本（OpenAI 兼容线不回传文件/工具块）。 */
const textFromParam = (message: MessageParam): string => {
  if (typeof message.content === 'string') {
    return message.content
  }
  return message.content
    .map((block) => (block.type === 'text' ? block.text : ''))
    .filter(Boolean)
    .join('\n\n')
}

/** 内部 messages → OpenAI messages；latest_reminder / system 提示转为 system 消息。 */
export function toOpenaiMessages(body: CreateMessageRequest): OpenaiMessage[] {
  const out: OpenaiMessage[] = []
  if (body.system.trim()) {
    out.push({ role: 'system', content: body.system })
  }
  for (const message of body.messages) {
    if (message.role === 'latest_reminder') {
      out.push({ role: 'system', content: message.content })
      continue
    }
    out.push({ role: message.role, content: textFromParam(message) })
  }
  return out
}

/** 构造 OpenAI 兼容请求（不含网络副作用）。 */
export function buildOpenaiRequest(
  config: ProviderChannelConfig,
  body: CreateMessageRequest
): { url: string; init: RequestInit } {
  const url = `${config.baseUrl.replace(/\/+$/, '')}/v1/chat/completions`
  const headers: Record<string, string> = {
    Authorization: `Bearer ${config.apiKey}`,
    'Content-Type': 'application/json',
    Accept: 'text/event-stream',
    ...config.extraHeaders,
  }
  // OpenAI 兼容线：`thinking` 仅在请求体显式携带时透传（DeepSeek OpenAI 兼容端点识别
  // `thinking:{type:'disabled'}` 以关闭思考链；其他兼容服务通常忽略未知字段）。
  // `tools` / `safety_check` 为 DeepSeek 扩展能力，本通道按 ADR-005 不跨通道下发。
  const payload: Record<string, unknown> = {
    model: config.model,
    messages: toOpenaiMessages(body),
    stream: true,
  }
  if (body.thinking) {
    payload.thinking = body.thinking
  }
  return {
    url,
    init: {
      method: 'POST',
      headers,
      body: JSON.stringify(payload),
    },
  }
}

export type DecodeState = {
  started: boolean
  textStarted: boolean
  thinkingStarted: boolean
  emittedStop: boolean
  id: string
  model: string
}

export const initialDecodeState = (): DecodeState => ({
  started: false,
  textStarted: false,
  thinkingStarted: false,
  emittedStop: false,
  id: '',
  model: '',
})

/**
 * 把一帧 OpenAI JSON 归一为内部事件（纯函数）。
 * 正文用 index 0，思考用 index 1，与 reply.ts 归一位图一致。
 * 帧内 error 对象抛出；调用方统一归为 ApiError。
 */
export function openaiFrameToEvents(frame: OpenaiFrame, state: DecodeState): MessageStreamEvent[] {
  const events: MessageStreamEvent[] = []
  if (frame.error?.message) {
    throw new Error(frame.error.message)
  }
  const choice = frame.choices?.[0]
  const delta = choice?.delta
  const reasoning = delta?.reasoning_content
  const content = delta?.content

  if (!state.started && (frame.id || frame.model || content || reasoning)) {
    state.started = true
    state.id = frame.id ?? ''
    state.model = frame.model ?? ''
    events.push({
      type: 'message_start',
      message: { id: state.id, model: state.model },
    })
  }

  if (reasoning) {
    if (!state.thinkingStarted) {
      state.thinkingStarted = true
      events.push({
        type: 'content_block_start',
        index: 1,
        content_block: { type: 'thinking', thinking: '', signature: '' },
      })
    }
    events.push({
      type: 'content_block_delta',
      index: 1,
      delta: { type: 'thinking_delta', thinking: reasoning },
    })
  }

  if (content) {
    if (!state.textStarted) {
      state.textStarted = true
      events.push({
        type: 'content_block_start',
        index: 0,
        content_block: { type: 'text', text: '' },
      })
    }
    events.push({
      type: 'content_block_delta',
      index: 0,
      delta: { type: 'text_delta', text: content },
    })
  }

  if (choice?.finish_reason) {
    state.emittedStop = true
    events.push({
      type: 'message_delta',
      delta: {
        stop_reason: mapFinishReason(choice.finish_reason),
        stop_sequence: null,
      },
      usage: frame.usage
        ? {
            input_tokens: frame.usage.prompt_tokens ?? frame.usage.input_tokens ?? 0,
            cache_creation_input_tokens: 0,
            cache_read_input_tokens: 0,
            output_tokens: frame.usage.completion_tokens ?? frame.usage.output_tokens ?? 0,
          }
        : undefined,
    })
    events.push({ type: 'message_stop' })
  }
  return events
}
