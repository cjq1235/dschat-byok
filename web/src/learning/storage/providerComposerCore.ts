/**
 * Provider Composer 公共 stream 核：三个生产 composer 共享的
 * 活动 Provider 取值、流式文本归集、超时 AbortController 与外部取消合并。
 * 错误分类由各 composer 自行映射（错误类 / 原因枚举属各端口契约，不在此收口）。
 */

import { activeProvider, streamActiveMessage } from '../../services/providers/index.js'
import type { CreateMessageRequest, MessageStreamEvent } from '../../services/api/types.js'

export interface ProviderComposerDeps {
  activeModel?: () => CreateMessageRequest['model']
  stream?: (body: CreateMessageRequest, signal: AbortSignal) => AsyncGenerator<MessageStreamEvent>
  timeoutMs?: number
}

export interface ResolvedComposerDeps {
  getModel: () => CreateMessageRequest['model']
  stream: (body: CreateMessageRequest, signal: AbortSignal) => AsyncGenerator<MessageStreamEvent>
  timeoutMs: number
}

/** 依赖解析：测试可注入 model/stream/timeout；缺省走活动 Provider 与生产超时。 */
export const resolveComposerDeps = (
  deps: ProviderComposerDeps,
  defaultTimeoutMs: number,
  testingTimeoutMs?: number
): ResolvedComposerDeps => ({
  getModel: deps.activeModel ?? (() => activeProvider().config.model as CreateMessageRequest['model']),
  stream: deps.stream ?? streamActiveMessage,
  timeoutMs: deps.timeoutMs ?? testingTimeoutMs ?? defaultTimeoutMs,
})

/**
 * 收集流中的文本增量；thinking / signature / tool delta 不进入成卡证据。
 * 传入 signal 时在取消后提前跳出（不再消费剩余事件）；不传则耗尽流，
 * 与 CardAi 原内联循环语义一致。
 */
export async function collectStreamText(
  events: AsyncGenerator<MessageStreamEvent>,
  signal?: AbortSignal
): Promise<string> {
  let output = ''
  for await (const event of events) {
    if (signal?.aborted) {
      break
    }
    if (event.type === 'content_block_delta' && event.delta.type === 'text_delta') {
      output += event.delta.text
    }
  }
  return output
}

export interface TimedComposerSignal {
  signal: AbortSignal
  timedOut: () => boolean
  dispose: () => void
}

/** 超时定时器 + 可选外部取消合并为单一 AbortController；dispose 清定时器并解绑监听。 */
export function createTimedComposerSignal(
  timeoutMs: number,
  externalSignal?: AbortSignal
): TimedComposerSignal {
  const controller = new AbortController()
  let timedOut = false
  const timer = setTimeout(() => {
    timedOut = true
    controller.abort()
  }, timeoutMs)
  const onExternalAbort = () => controller.abort()
  if (externalSignal) {
    if (externalSignal.aborted) {
      controller.abort()
    } else {
      externalSignal.addEventListener('abort', onExternalAbort, { once: true })
    }
  }
  return {
    signal: controller.signal,
    timedOut: () => timedOut,
    dispose: () => {
      clearTimeout(timer)
      externalSignal?.removeEventListener('abort', onExternalAbort)
    },
  }
}
