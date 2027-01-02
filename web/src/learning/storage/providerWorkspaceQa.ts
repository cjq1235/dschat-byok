/**
 * 工作区问答 Provider 适配器：把活动 Provider / 设置注入 workspaceQa 的
 * 流式 deps 接缝，产出绑定好 deps 的 askWorkspaceQuestion。
 * 仅在组合根 / 消费方经此取用；学习规则层不直连 providers / settings。
 */

import { activeProvider, streamActiveMessage } from '../../services/providers/index.js'
import { useSettings } from '../../services/settings.js'
import type { CreateMessageRequest } from '../../services/api/types.js'
import {
  askWorkspaceQuestion as askWorkspaceQuestionWithDeps,
  type AskWorkspaceOptions,
  type WorkspaceQaStreamDeps,
} from '../services/workspaceQa.js'
import type { CardPort } from '../ports/cardPort.js'
import type { LearningQa } from '../ports/cardPort.js'

const streamDeps: WorkspaceQaStreamDeps = {
  model: () => activeProvider().config.model as CreateMessageRequest['model'],
  systemPrompt: () => useSettings.getState().systemPrompt,
  stream: streamActiveMessage,
}

/** 绑定活动 Provider 的工作区问答入口；签名与原 workspaceQa 版一致（deps 已内注）。 */
export function askWorkspaceQuestion(
  port: CardPort,
  workspaceId: string,
  question: string,
  options: AskWorkspaceOptions = {}
): Promise<LearningQa> {
  return askWorkspaceQuestionWithDeps(port, workspaceId, question, streamDeps, options)
}
