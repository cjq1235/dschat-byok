/**
 * SVG 流水线端口：生成者 / 审查者（复用当前活动 Provider，不换通道 / 模型 / Key，ADR-005）。
 * 端口接缝独立，Node 单测注入假实现；浏览器实现收口在本模块。
 */

import { activeProvider, streamActiveMessage } from '../providers/index.js'
import type { CreateMessageRequest, MessageStreamEvent } from '../api/types.js'
import type { SvgReviewResult, SvgGenerateInput, SvgReviewFeedback } from '../../learning/services/svgPrompt.js'
import {
  buildSvgGeneratePrompt,
  buildSvgReviewPrompt,
  parseSvgReviewResult,
} from '../../learning/services/svgPrompt.js'

export interface SvgGeneratorPort {
  generate(
    input: SvgGenerateInput,
    priorDraft: string | undefined,
    feedback: SvgReviewFeedback | undefined,
    signal: AbortSignal,
    onActivity: () => void
  ): Promise<string>
}

export interface SvgReviewerPort {
  review(
    context: SvgGenerateInput,
    svg: string,
    prevIssues: string[],
    signal: AbortSignal,
    onActivity: () => void
  ): Promise<SvgReviewResult | null>
}

const collectStream = async (
  body: CreateMessageRequest,
  signal: AbortSignal,
  onActivity: () => void
): Promise<string> => {
  let output = ''
  const events: AsyncGenerator<MessageStreamEvent> = streamActiveMessage(body, signal, onActivity)
  for await (const event of events) {
    if (event.type === 'content_block_delta' && event.delta.type === 'text_delta') {
      output += event.delta.text
    }
  }
  return output
}

const requestBody = (
  system: string,
  user: string
): CreateMessageRequest => ({
  model: activeProvider().config.model as CreateMessageRequest['model'],
  system,
  messages: [{ role: 'user', content: user }],
  thinking: { type: 'disabled' },
  tools: [],
  safety_check: { level: 'high' },
})

/** 浏览器生成者：复用活动通道，for-await 收集 text_delta。 */
export const browserSvgGenerator: SvgGeneratorPort = {
  async generate(input, priorDraft, feedback, signal, onActivity) {
    const prompt = buildSvgGeneratePrompt(input, priorDraft, feedback)
    return collectStream(requestBody(prompt.system, prompt.user), signal, onActivity)
  },
}

/** 浏览器审查者：独立 system prompt 与全新上下文；坏 JSON 返回 null（fail-closed）。 */
export const browserSvgReviewer: SvgReviewerPort = {
  async review(context, svg, prevIssues, signal, onActivity) {
    const prompt = buildSvgReviewPrompt(context, svg, prevIssues)
    const output = await collectStream(requestBody(prompt.system, prompt.user), signal, onActivity)
    return parseSvgReviewResult(output)
  },
}
