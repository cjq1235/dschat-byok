/**
 * 学习工作区问答编排：流式 Provider 调用经注入 deps 接缝，不直连 providers / settings / api 适配。
 *
 * 学习域自持 QA 版本记录：每条 LearningQa 携带自生成的 question/reply 版本 ID，
 * 不引用聊天 Session/Message；历史 QA 作为本地上下文拼装，不静默发起二次模型补全。
 * 离线 / 通道错误时落一条 status='error' 记录并抛出，由 UI 显式错误态呈现。
 *
 * 分层：本模块只做编排，deps 由调用方（组合根 / 适配器）注入，保持纯函数可测。
 */

import type { CreateMessageRequest, MessageStreamEvent } from '../../services/api/types.js'
import { createId } from '../../utils/id.js'
import { hashContent } from './cardIdempotency.js'
import type { CardPort, LearningQa } from '../ports/cardPort.js'

/** 流式依赖接缝：全部惰性取值，与 composer 适配器同款注入形态。 */
export interface WorkspaceQaStreamDeps {
  /** 每次调用时读取当前活动 Provider 模型。 */
  model: () => CreateMessageRequest['model']
  /** 每次调用时读取当前系统提示词。 */
  systemPrompt: () => string
  stream: (
    body: CreateMessageRequest,
    signal: AbortSignal
  ) => AsyncGenerator<MessageStreamEvent>
}

export interface AskWorkspaceOptions {
  signal?: AbortSignal
}

/** 读取工作区历史 QA（最新在前由调用方展示），供面板回填上下文。 */
export async function listWorkspaceQas(port: CardPort, workspaceId: string): Promise<LearningQa[]> {
  const qas = await port.listQas(workspaceId)
  return [...qas].sort((a, b) => b.createdAt - a.createdAt)
}

/** 向活动通道提问并落一条 QA 版本记录；失败 / 中断均留痕，状态显式可辨。 */
export async function askWorkspaceQuestion(
  port: CardPort,
  workspaceId: string,
  question: string,
  deps: WorkspaceQaStreamDeps,
  options: AskWorkspaceOptions = {}
): Promise<LearningQa> {
  const now = Date.now()
  const history = await port.listQas(workspaceId)
  const previous = history[history.length - 1]

  const questionMessageId = createId()
  const replyMessageId = createId()

  const messages: { role: string; content: unknown }[] = []
  for (const item of history.slice(-10)) {
    messages.push({ role: 'user', content: item.q })
    messages.push({ role: 'assistant', content: [{ type: 'text', text: item.text }] })
  }
  messages.push({ role: 'user', content: question })

  let text = ''
  let status: LearningQa['status'] = 'connecting'
  let errorMessage = ''

  try {
    const events = deps.stream(
      {
        model: deps.model(),
        system: deps.systemPrompt(),
        messages: messages as never,
        thinking: { type: 'disabled' },
        tools: [],
        safety_check: { level: 'high' },
      },
      options.signal ?? new AbortController().signal
    )
    for await (const event of events) {
      if (event.type === 'content_block_delta' && event.delta.type === 'text_delta') {
        text += event.delta.text
      }
    }
    status = options.signal?.aborted ? 'stopped' : 'done'
  } catch (error) {
    status = 'error'
    errorMessage = error instanceof Error ? error.message : String(error)
  }

  const qa: LearningQa = {
    id: questionMessageId,
    workspaceId,
    sessionId: 'default',
    questionMessageId,
    replyMessageId,
    replyParentId: previous?.replyMessageId ?? null,
    q: question,
    text,
    blocks: [],
    status,
    sourceHash: hashContent([question, text]),
    createdAt: now,
  }
  await port.saveQa(qa)

  if (status === 'error') {
    throw new Error(errorMessage || 'workspace_qa_failed')
  }
  return qa
}
