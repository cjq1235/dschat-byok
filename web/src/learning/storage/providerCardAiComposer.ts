import {
  CARD_AI_TIMEOUT_MS,
  CardAiComposeError,
  buildCardAiPrompt,
  parseCardAiOutput,
  type CardAiComposer,
} from '../services/cardAiComposer.js'
import {
  collectStreamText,
  createTimedComposerSignal,
  resolveComposerDeps,
  type ProviderComposerDeps,
} from './providerComposerCore.js'

export function createProviderCardAiComposer(deps: ProviderComposerDeps = {}): CardAiComposer {
  const { getModel, stream, timeoutMs } = resolveComposerDeps(deps, CARD_AI_TIMEOUT_MS)
  return {
    async compose(input) {
      const prompt = buildCardAiPrompt(input)
      const timed = createTimedComposerSignal(timeoutMs)
      try {
        const events = stream({
          model: getModel(),
          system: prompt.system,
          messages: [{ role: 'user', content: prompt.user }],
          thinking: { type: 'disabled' },
          tools: [],
          safety_check: { level: 'high' },
        }, timed.signal)
        const output = await collectStreamText(events)
        return parseCardAiOutput(output)
      } catch (error) {
        if (timed.timedOut()) {
          throw new CardAiComposeError('timeout')
        }
        if (error instanceof CardAiComposeError) {
          throw error
        }
        throw new CardAiComposeError('provider_error', error instanceof Error ? error.message : String(error))
      } finally {
        timed.dispose()
      }
    },
  }
}
