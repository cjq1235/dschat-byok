/**
 * 聊天回合 → 卡片编排钩子（适配层）。聊天 store 在回复收尾后调用；
 * 门槛 / 策略 / 幂等 / 组归组全部由卡片服务与规则层决定，本模块只做消息映射，不写业务规则。
 * 学习域问答流复用同一服务；本钩子只接普通聊天回合。
 */

import { getReplyText } from './reply.js'
import { svgIllustrationContent } from './svgContent.js'
import { getCardService } from '../../learning/storage/serviceRoot.js'
import { collectWebSources } from '../../learning/services/cardEvidence.js'
import type {
  ChatSourceAnchor,
  CreateOutcome,
  RoundBlock,
  RoundImageFile,
  RoundMessage,
} from '../../learning/services/cardService.js'
import type { GroupMode } from '../../learning/ports/cardPort.js'
import type { AssistantMessage, Message, UserMessage } from './types.js'

const excerpt = (text: string, limit = 200): string => {
  const t = (text ?? '').trim()
  return t.length > limit ? `${t.slice(0, limit)}…` : t
}

/** 问题侧图片附件 → 成卡快照三元组（F3）；非图片附件不进入卡片引用。 */
const imageFilesOf = (question: UserMessage): RoundImageFile[] =>
  question.files
    .filter((file) => file.isImage)
    .map((file) => ({ fileId: file.id, name: file.name, mime: file.mimeType }))

export function applyCardAiOutcome(reply: AssistantMessage, outcome: CreateOutcome): AssistantMessage {
  if (outcome.outcome === 'ai-failed') {
    return { ...reply, cardAiError: outcome.reason }
  }
  if (reply.cardAiError === undefined) {
    return reply
  }
  const next = { ...reply }
  delete next.cardAiError
  return next
}

/** 收尾后按策略消化一个回合；门槛不满足、策略关闭时服务层返回 denied，不产生卡片。 */
export async function digestSettledReply(options: {
  sessionId: string
  question: UserMessage
  reply: AssistantMessage
  history: Message[]
  mode?: 'A' | 'B'
}): Promise<CreateOutcome> {
  const { sessionId, question, reply, history } = options
  // 卡组形态由会话策略解析（A 连续组 / B 拆分卡），不在聊天侧写死。
  const mode = getCardService().groupModeFor(sessionId)
  const priorContext = history.map((message) =>
    message.role === 'user' ? excerpt(message.content) : excerpt(getReplyText(message))
  )
  const replyMessage: RoundMessage = {
    id: reply.id,
    role: 'assistant',
    content: getReplyText(reply),
    blocks: reply.blocks as unknown as RoundMessage['blocks'],
    status: reply.status,
    stopReason: reply.stopReason ?? null,
    svgContent: svgIllustrationContent(reply.svgIllustration),
  }
  const questionMessage: RoundMessage = {
    id: question.id,
    role: 'user',
    content: question.content,
    blocks: [],
    status: 'done',
    imageFiles: imageFilesOf(question),
  }
  return getCardService().digestRound({
    sessionId,
    question: questionMessage,
    reply: replyMessage,
    priorContext,
    branchPath: [...history.map((message) => message.id), question.id],
    mode,
  })
}

/** 会话删除级联：软删绑定该会话的普通聊天卡；学习域卡不受影响。 */
export async function cascadeSessionCards(sessionId: string): Promise<void> {
  await getCardService().cascadeSession(sessionId)
}

/** 统计绑定某会话的未删除普通聊天卡数量（删除确认弹窗文案用）。 */
export async function countSessionCards(sessionId: string): Promise<number> {
  return getCardService().countCardsBySession(sessionId)
}

/** 手动把一条回复存为卡片；消息序列由调用方从聊天仓库传入，避免钩子反向依赖会话仓库。 */
export async function saveReplyAsCard(
  sessionId: string,
  replyId: string,
  messages: Message[]
): Promise<{ outcome: string }> {
  const replyIdx = messages.findIndex((message) => message.id === replyId)
  if (replyIdx < 1) {
    throw new Error('round_not_found')
  }
  const reply = messages[replyIdx]
  const question = messages[replyIdx - 1]
  if (question.role !== 'user' || reply.role !== 'assistant') {
    throw new Error('round_not_found')
  }
  const history = messages.slice(0, replyIdx - 1)
  const priorContext = history.map((message) =>
    message.role === 'user' ? excerpt(message.content) : excerpt(getReplyText(message))
  )
  const replyMessage: RoundMessage = {
    id: reply.id,
    role: 'assistant',
    content: getReplyText(reply),
    blocks: reply.blocks as unknown as RoundMessage['blocks'],
    status: reply.status,
    stopReason: reply.stopReason ?? null,
    svgContent: svgIllustrationContent(reply.svgIllustration),
  }
  const questionMessage: RoundMessage = {
    id: question.id,
    role: 'user',
    content: question.content,
    blocks: [],
    status: 'done',
    imageFiles: imageFilesOf(question),
  }
  const outcome = await getCardService().createManualCard({
    sessionId,
    question: questionMessage,
    reply: replyMessage,
    priorContext,
    branchPath: [...history.map((message) => message.id), question.id],
    mode: getCardService().groupModeFor(sessionId),
  })
  return { outcome: outcome.outcome }
}

/**
 * R4 对话成卡：定位回复所属回合，组装分析入参与入库来源锚点（纯映射，不读 store，避免环依赖）。
 * 复用现有消息映射口径（priorContext / branchPath / 摘录 / webSources），不写业务规则。
 * 定位不到回合（`replyIdx < 1` 或相邻消息角色不符）返回 null，由调用方提示。
 */
export function buildInteractiveContext(
  messages: Message[],
  sessionId: string,
  replyId: string,
  mode: GroupMode
): { analysis: { replyContent: string; priorContext: string[] }; anchor: ChatSourceAnchor } | null {
  const replyIdx = messages.findIndex((message) => message.id === replyId)
  if (replyIdx < 1) {
    return null
  }
  const reply = messages[replyIdx]
  const question = messages[replyIdx - 1]
  if (question.role !== 'user' || reply.role !== 'assistant') {
    return null
  }
  const history = messages.slice(0, replyIdx - 1)
  const priorContext = history.map((message) =>
    message.role === 'user' ? excerpt(message.content) : excerpt(getReplyText(message))
  )
  const replyBlocks = reply.blocks as unknown as RoundBlock[]
  return {
    analysis: {
      replyContent: getReplyText(reply),
      priorContext,
    },
    anchor: {
      sessionId,
      questionMessageId: question.id,
      replyMessageId: reply.id,
      questionExcerpt: excerpt(question.content),
      replyExcerpt: excerpt(getReplyText(reply)),
      branchPath: [...history.map((message) => message.id), question.id],
      capturedAt: Date.now(),
      webSources: collectWebSources(replyBlocks),
      mode,
    },
  }
}

/** 会话内多选问答批量成卡：逐条独立映射，服务层逐条校验 / 幂等。 */
export async function saveRepliesAsCards(
  sessionId: string,
  replyIds: string[],
  messages: Message[]
): Promise<{ outcome: string }[]> {
  const service = getCardService()
  const inputs = replyIds.map((replyId) => {
    const replyIdx = messages.findIndex((message) => message.id === replyId)
    if (replyIdx < 1) {
      throw new Error('round_not_found')
    }
    const reply = messages[replyIdx]
    const question = messages[replyIdx - 1]
    if (question.role !== 'user' || reply.role !== 'assistant') {
      throw new Error('round_not_found')
    }
    const history = messages.slice(0, replyIdx - 1)
    const priorContext = history.map((message) =>
      message.role === 'user' ? excerpt(message.content) : excerpt(getReplyText(message))
    )
    return {
      sessionId,
      question: {
        id: question.id,
        role: 'user' as const,
        content: question.content,
        blocks: [],
        status: 'done' as const,
        imageFiles: imageFilesOf(question),
      },
      reply: {
        id: reply.id,
        role: 'assistant' as const,
        content: getReplyText(reply),
        blocks: reply.blocks as unknown as RoundMessage['blocks'],
        status: reply.status,
        stopReason: reply.stopReason ?? null,
        svgContent: svgIllustrationContent(reply.svgIllustration),
      },
      priorContext,
      branchPath: [...history.map((message) => message.id), question.id],
      mode: service.groupModeFor(sessionId),
    }
  })
  const outcomes = await service.createManualCards(inputs)
  return outcomes.map((outcome) => ({ outcome: outcome.outcome }))
}
