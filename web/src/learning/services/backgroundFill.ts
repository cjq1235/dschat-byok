/**
 * 背景补充（方案 §4.2 / §6.4）：本地规则拼装为默认，模型背景填充默认关（D6）。
 * 纯函数：只取「之前可见上下文」与 sourceRefs，不发起二次模型调用；模型适配器仅留接缝。
 * 不摘用户原话、不替用户作答；原话保留在 sourceRefs 与快照中。
 */

import { localKeywords } from './srs.js'
import { MODEL_BACKGROUND_FILL_DEFAULT } from './cardPolicy.js'
import type { SourceQuote } from '../ports/cardPort.js'

const CONTEXT_PRONOUNS = [
  '这', '那', '它', '他', '她', '这个', '那个', '这样', '那样', '上面', '前面', '之前', '继续', '还是', '呢', '它俩',
]

/** 短问句、指代词问句或缺乏可识别实体时，需要补背景。 */
export function needsContext(question: string, priorContext: readonly string[]): boolean {
  const q = (question ?? '').trim()
  if (!q) {return true}
  if (q.length < 12) {return true}
  if (CONTEXT_PRONOUNS.some((p) => q.startsWith(p) || q.includes(p))) {return true}
  const entities = localKeywords(`${q}\n${priorContext.join('\n')}`)
  return entities.length === 0
}

export interface LocalBackgroundInput {
  question: string
  /** 之前可见上下文摘要（仅取已有可见消息，不拉取被折叠 / 已切换分支内容）。 */
  priorContext: readonly string[]
  sourceRefs: SourceQuote[]
}

export interface BackgroundResult {
  /** 拼装后的卡面问题；原话保留。 */
  front: string
  sourceRefs: SourceQuote[]
  /** 本地规则拼装 / 无需拼装。模型填充留增量二接缝。 */
  filledBy: 'local' | 'none'
}

/** 本地背景拼装：仅用可见上下文 + 本地实体抽取；不调用模型。 */
export function localBackgroundFill(input: LocalBackgroundInput): BackgroundResult {
  const question = (input.question ?? '').trim()
  const refs = input.sourceRefs.slice()

  if (!needsContext(question, input.priorContext)) {
    return { front: question, sourceRefs: refs, filledBy: 'none' }
  }

  // 方案 §6.4：默认上一轮、最多两轮；只取相邻可见上下文，不拉折叠 / 已切换分支内容。
  const tail = input.priorContext.slice(-2).map((s) => s.trim()).filter(Boolean)
  const background = tail.join('；')
  const front = background ? `背景：${background}\n问题：${question}` : question
  return { front, sourceRefs: refs, filledBy: background ? 'local' : 'none' }
}

/** 模型背景填充适配器接缝（增量二接入；当前默认关闭，不参与本阶段链路）。 */
export interface BackgroundModelAdapter {
  fill(question: string, priorContext: readonly string[], refs: SourceQuote[]): Promise<BackgroundResult>
}

/** 是否允许模型背景填充；默认关（D6），仅显式传 true 时启用。 */
export function modelBackgroundFillEnabled(enabled: boolean | undefined): boolean {
  return enabled === true && !MODEL_BACKGROUND_FILL_DEFAULT
}
