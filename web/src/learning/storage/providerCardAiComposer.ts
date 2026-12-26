import { activeProvider, streamActiveMessage } from '../../services/providers/index.js'
import type { CreateMessageRequest, MessageStreamEvent } from '../../services/api/types.js'
import {
  CARD_AI_TIMEOUT_MS,
  CardAiComposeError,
  buildCardAiPrompt,
  parseCardAiOutput,
  type CardAiComposer,
} from '../services/cardAiComposer.js'

interface ProviderComposerDeps {
  activeModel?: () => CreateMessageRequest['model']
  stream?: (body: CreateMessageRequest, signal: AbortSignal) => AsyncGenerator<MessageStreamEvent>
  timeoutMs?: number
}

export function createProviderCardAiComposer(deps: ProviderComposerDeps = {}): CardAiComposer {
  const getModel = deps.activeModel ?? (() => activeProvider().config.model as CreateMessageRequest['model'])
  const stream = deps.stream ?? streamActiveMessage
  const timeoutMs = deps.timeoutMs ?? CARD_AI_TIMEOUT_MS
  return {
    async compose(input) {
      const prompt = buildCardAiPrompt(input)
      const controller = new AbortController()
      let timedOut = false
      const timer = setTimeout(() => {
        timedOut = true
        controller.abort()
      }, timeoutMs)
      try {
        let output = ''
        const events = stream({
          model: getModel(),
          system: prompt.system,
          messages: [{ role: 'user', content: prompt.user }],
          thinking: { type: 'disabled' },
          tools: [],
          safety_check: { level: 'high' },
        }, controller.signal)
        for await (const event of events) {
          if (event.type === 'content_block_delta' && event.delta.type === 'text_delta') {
            output += event.delta.text
          }
        }
        return parseCardAiOutput(output)
      } catch (error) {
        if (timedOut) {
          throw new CardAiComposeError('timeout')
        }
        if (error instanceof CardAiComposeError) {
          throw error
        }
        throw new CardAiComposeError('provider_error', error instanceof Error ? error.message : String(error))
      } finally {
        clearTimeout(timer)
      }
    },
  }
}
