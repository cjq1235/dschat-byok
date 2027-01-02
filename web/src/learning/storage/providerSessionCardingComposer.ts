/**
 * 会话成卡 Composer 生产适配器（定稿方案 §4.4）：复用活动 Provider
 * （`streamActiveMessage`），不复制第二套通道 / 协议。
 *
 * 口径：
 *  - 只使用当前活动通道的 Provider / 模型 / Key，零自动重试、零自动切换；
 *  - 请求体固定 `thinking:{type:'disabled'}`、`tools:[]`、`safety_check.level='high'`；
 *  - 120s 超时（独立 AbortController + setTimeout），并合并外部取消 signal；
 *  - 空文本 → empty_output；单批 JSON/结构不合规 → invalid_output；
 *    其余网络/API/stream 异常 → provider_error；外部取消向上抛 AbortError。
 */

import { activeProvider, streamActiveMessage } from '../../services/providers/index.js'
import type { CreateMessageRequest, MessageStreamEvent } from '../../services/api/types.js'
import {
  SESSION_CARDING_TIMEOUT_MS,
  SessionCardingComposeError,
  type SessionCardingComposer,
  type SessionCardingComposerInput,
  type SessionCardingFailureReason,
  type SessionCardingOutput,
} from '../ports/sessionCardingComposer.js'
import { buildSessionCardingPrompt } from '../services/sessionCardingOps.js'
import { parseSessionCardingOutput } from '../services/sessionCardingParse.js'

/** 测试缝：单测 / 探针可注入更短超时；生产默认 120s。 */
let testingTimeoutMs: number | undefined

export function configureTestingSessionCardingComposer(options: { timeoutMs?: number }): void {
  testingTimeoutMs = options.timeoutMs
}

/** 收集流中的文本增量；thinking / signature / tool delta 不进入成卡证据。 */
async function collectStreamText(
  events: AsyncGenerator<MessageStreamEvent>,
  signal: AbortSignal
): Promise<string> {
  let output = ''
  for await (const event of events) {
    if (signal.aborted) {
      break
    }
    if (event.type === 'content_block_delta' && event.delta.type === 'text_delta') {
      output += event.delta.text
    }
  }
  return output
}

interface ProviderSessionCardingDeps {
  activeModel?: () => CreateMessageRequest['model']
  stream?: (body: CreateMessageRequest, signal: AbortSignal) => AsyncGenerator<MessageStreamEvent>
  timeoutMs?: number
}

export function createProviderSessionCardingComposer(
  deps: ProviderSessionCardingDeps = {}
): SessionCardingComposer {
  const getModel = deps.activeModel ?? (() => activeProvider().config.model as CreateMessageRequest['model'])
  const stream = deps.stream ?? streamActiveMessage
  const timeoutMs = deps.timeoutMs ?? testingTimeoutMs ?? SESSION_CARDING_TIMEOUT_MS

  return {
    async compose(input: SessionCardingComposerInput, signal?: AbortSignal): Promise<SessionCardingOutput> {
      // prompt 组装在联网前完成；预算不足抛 SessionCardingPromptBudgetError，不发请求。
      const prompt = buildSessionCardingPrompt(input)

      const controller = new AbortController()
      let timedOut = false
      const timer = setTimeout(() => {
        timedOut = true
        controller.abort()
      }, timeoutMs)
      const onExternalAbort = () => controller.abort()
      if (signal) {
        if (signal.aborted) {
          controller.abort()
        } else {
          signal.addEventListener('abort', onExternalAbort, { once: true })
        }
      }
      try {
        const events = stream(
          {
            model: getModel(),
            system: prompt.system,
            messages: [{ role: 'user', content: prompt.user }],
            thinking: { type: 'disabled' },
            tools: [],
            safety_check: { level: 'high' },
          },
          controller.signal
        )
        const output = await collectStreamText(events, controller.signal)
        if (!output.trim()) {
          throw new SessionCardingComposeError('empty_output')
        }
        const parsed = parseSessionCardingOutput(output)
        if (!parsed) {
          throw new SessionCardingComposeError('invalid_output')
        }
        return parsed
      } catch (error) {
        if (timedOut) {
          throw new SessionCardingComposeError('timeout')
        }
        // 外部取消：向上抛 AbortError，由面板按取消处理，不显示 provider_error。
        if (signal?.aborted) {
          throw new DOMException('Aborted', 'AbortError')
        }
        if (error instanceof SessionCardingComposeError) {
          throw error
        }
        const reason: SessionCardingFailureReason = 'provider_error'
        throw new SessionCardingComposeError(reason, error instanceof Error ? error.message : String(error))
      } finally {
        clearTimeout(timer)
        signal?.removeEventListener('abort', onExternalAbort)
      }
    },
  }
}
