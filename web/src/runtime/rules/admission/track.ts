/**
 * 显式 / AI 轨道判定（§5.10.6、FT-J01/J02/J03）：
 * 模型自称用户要求不置显式授权；legacy_chat 成卡策略不外推到 runtime_learning。纯函数。
 */
import type { AdmissionTrack, ChainKind } from '../../contracts/enums.js'
import type { RuleResult } from '../route/result.js'
import { passRule } from '../route/result.js'

/** 轨道判定：ai_discovered 不因模型自称用户要求而升级为 user_explicit。 */
export function decideAdmissionTrack(source: AdmissionTrack, modelClaimsUserWants: boolean): RuleResult<{ track: AdmissionTrack }> {
  if (source === 'user_explicit') {
    return passRule({ track: 'user_explicit' })
  }
  return passRule({ track: 'ai_discovered' }, {
    eventType: 'card_admission',
    outcome: 'success',
    reasonCode: null,
    subjectRef: null,
    detail: modelClaimsUserWants ? '模型自称用户要求，仍按 ai_discovered 入待办收件箱' : 'AI 挖掘稿入待办收件箱',
  })
}

/**
 * 链路隔离：旧聊天链成卡策略不得外推到 runtime_learning。
 * 返回 true 表示该草稿链路可按 runtime_learning 规则评估；legacy_chat / legacy_learning 不外推。
 */
export function chainKindIsolation(chainKind: ChainKind): boolean {
  return chainKind === 'runtime_learning'
}
