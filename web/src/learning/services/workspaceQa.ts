/**
 * 学习工作区问答编排：复用现有 Provider 门面（streamActiveMessage），不另起第二套通道 / 协议。
 *
 * 学习域自持 QA 版本记录：每条 LearningQa 携带自生成的 question/reply 版本 ID，
 * 不引用聊天 Session/Message；历史 QA 作为本地上下文拼装，不静默发起二次模型补全。
 * 离线 / 通道错误时落一条 status='error' 记录并抛出，由 UI 显式错误态呈现。
 *
 * 分层：本模块只做编排，端口与 Provider 调用接缝由调用方注入，不直连 storage / api 适配。
 */

import { activeProvider, streamActiveMessage } from '../../services/providers/index.js'
import { useSettings } from '../../services/settings.js'
import { createId } from '../../utils/id.js'
import { hashContent } from './cardIdempotency.js'
import type { CardPort, LearningQa } from '../ports/cardPort.js'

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

  const settings = useSettings.getState()
  let text = ''
  let status: LearningQa['status'] = 'connecting'
  let errorMessage = ''

  try {
    const events = streamActiveMessage(
      {
        model: activeProvider().config.model as Parameters<typeof streamActiveMessage>[0]['model'],
        system: settings.systemPrompt,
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
