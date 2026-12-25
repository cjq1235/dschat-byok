/**
 * 成卡门槛判定（对照方案 §6.1 明细表）。纯函数：输入归一化回合快照，输出是否可成卡 + 原因码。
 *
 * 口径（以明细表为准，N2）：
 *  - `done` 且正文非空、非 refusal、非纯模板、含可教学内容：auto / semi-auto / manual 均可成卡；
 *  - `stopped` 且有正文：仅 manual 可成卡（用户明知未完成），auto / 候选不收；
 *  - `error` / `pending` / `streaming` / `refusal` / 仅工具块 / 纯模板 / 空正文：任何方式都不可成卡。
 *
 * 注意：当前 `ReplyStatus` 枚举无 `incomplete`，本模块不虚构该状态。
 */

import type { CardKind, GroupMode } from '../ports/cardPort.js'

export type EligibilityMode = 'auto' | 'semi-auto' | 'manual'

export type EligibilityStatus = 'pending' | 'streaming' | 'done' | 'stopped' | 'error'

export interface EligibilityInput {
  status: EligibilityStatus
  /** 回复正文（已剥离工具结果 / 思考块）。 */
  text: string
  stopReason?: string | null
  /** 安全拒绝（正文被剥离）。 */
  isRefusal?: boolean
  /** 服务端模板提示（过载 / 内容过滤 / 超长等）。 */
  isTemplate?: boolean
  /** 仅含工具调用 / 结果块，无可复习文本。 */
  hasToolOnly?: boolean
  /** 候选分型（D4：模式 B auto 不收挖空卡）。 */
  proposedKind?: CardKind
  /** 卡组形态；缺省按 A。 */
  groupMode?: GroupMode
  /** 模式 B 是否允许 auto（D4 默认关）。 */
  modeBAutoAllowed?: boolean
}

export type EligibilityReason =
  | 'ok'
  | 'error_reply'
  | 'inflight'
  | 'refusal'
  | 'template'
  | 'empty_text'
  | 'tool_only'
  | 'stopped_not_complete'
  | 'mode_b_cloze_not_auto'

export interface EligibilityResult {
  eligible: boolean
  reason: EligibilityReason
}

const REASON_MESSAGE: Record<EligibilityReason, string> = {
  ok: '可成卡',
  error_reply: '回复报错，暂不能成卡',
  inflight: '回合仍在进行，暂不能成卡',
  refusal: '安全拒绝，不可成卡',
  template: '模板提示，不可成卡',
  empty_text: '正文为空，暂不能成卡',
  tool_only: '仅工具块，无可复习内容',
  stopped_not_complete: '回复未完成，自动 / 候选不收，仅可手动成卡',
  mode_b_cloze_not_auto: '模式 B 挖空卡不自动成卡',
}

export function eligibilityMessage(reason: EligibilityReason): string {
  return REASON_MESSAGE[reason]
}

/** 回合是否满足成卡门槛；reason 驱动 UI 置灰与提示。 */
export function eligibleForCard(input: EligibilityInput, mode: EligibilityMode): EligibilityResult {
  const deny = (reason: EligibilityReason): EligibilityResult => ({ eligible: false, reason })

  if (input.status === 'error') {return deny('error_reply')}
  if (input.status === 'pending' || input.status === 'streaming') {return deny('inflight')}
  if (input.isRefusal || input.stopReason === 'refusal') {return deny('refusal')}
  if (input.isTemplate) {return deny('template')}
  if (!input.text.trim()) {return deny('empty_text')}
  if (input.hasToolOnly) {return deny('tool_only')}

  if (input.status === 'stopped') {
    // 明细表：stopped 且有正文，仅手动可成卡。
    return mode === 'manual' ? { eligible: true, reason: 'ok' } : deny('stopped_not_complete')
  }

  if (input.status !== 'done') {return deny('inflight')}

  // D4：模式 B 挖空卡不自动成卡（仅 qa / diagram 回合可对 auto 开放，且默认关）。
  if (
    mode === 'auto' &&
    input.groupMode === 'B' &&
    input.proposedKind === 'cloze' &&
    !input.modeBAutoAllowed
  ) {
    return deny('mode_b_cloze_not_auto')
  }

  return { eligible: true, reason: 'ok' }
}
