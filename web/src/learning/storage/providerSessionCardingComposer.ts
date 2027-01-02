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
import {
  collectStreamText,
  createTimedComposerSignal,
  resolveComposerDeps,
  type ProviderComposerDeps,
} from './providerComposerCore.js'

/** 测试缝：单测 / 探针可注入更短超时；生产默认 120s。 */
let testingTimeoutMs: number | undefined

export function configureTestingSessionCardingComposer(options: { timeoutMs?: number }): void {
  testingTimeoutMs = options.timeoutMs
}

export function createProviderSessionCardingComposer(
  deps: ProviderComposerDeps = {}
): SessionCardingComposer {
  const { getModel, stream, timeoutMs } = resolveComposerDeps(
    deps,
    SESSION_CARDING_TIMEOUT_MS,
    testingTimeoutMs
  )

  return {
    async compose(input: SessionCardingComposerInput, signal?: AbortSignal): Promise<SessionCardingOutput> {
      // prompt 组装在联网前完成；预算不足抛 SessionCardingPromptBudgetError，不发请求。
      const prompt = buildSessionCardingPrompt(input)

      const timed = createTimedComposerSignal(timeoutMs, signal)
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
          timed.signal
        )
        const output = await collectStreamText(events, timed.signal)
        if (!output.trim()) {
          throw new SessionCardingComposeError('empty_output')
        }
        const parsed = parseSessionCardingOutput(output)
        if (!parsed) {
          throw new SessionCardingComposeError('invalid_output')
        }
        return parsed
      } catch (error) {
        if (timed.timedOut()) {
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
        timed.dispose()
      }
    },
  }
}
