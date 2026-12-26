/**
 * 卡片策略解析：三层开关（全局总开关 → 全局能力位 / 默认策略 → 单会话覆盖）。
 * 纯函数：输入快照、输出能力集；不读 DOM / 存储。纳入 structure 门禁纯函数白名单。
 *
 * 关键区分（审核 N1）：`autoMemoryEnabled=false` 只关自动 / 候选，不锁手动；
 * `manualCardAllowed=false` 只锁手动入口，不阻止既有自动回合成卡；两独立位。
 * `off` 本窗口三列全 ×，不受全局 `manualCardAllowed=true` 兜底。
 */

import type { GroupMode, Strategy } from '../ports/cardPort.js'

/** 全局策略与能力位。 */
export interface GlobalPolicy {
  /** 全局模组总开关；关闭后所有能力位强制 false。 */
  cardsEnabled: boolean
  /** 自动记忆许可：控制 auto 是否自动入库、semi-auto 是否生成候选。 */
  autoMemoryEnabled: boolean
  /** 手动成卡许可：控制用户可否从聊天里主动选择问答成卡。 */
  manualCardAllowed: boolean
  /** 全局默认策略，供单会话 inherit 解析。 */
  defaultStrategy: 'manual' | 'semi-auto' | 'auto'
}

/** 解析后的能力集。 */
export interface Capability {
  /** 自动入库。 */
  auto: boolean
  /** 候选待确认。 */
  candidate: boolean
  /** 手动成卡。 */
  manual: boolean
}

// —— 默认决策（D1 / D6 / N6：初值锁定，调参走后续版本）——
export const DEFAULT_CARDS_ENABLED = true
export const DEFAULT_AUTO_MEMORY_ENABLED = true
export const DEFAULT_MANUAL_CARD_ALLOWED = true
export const DEFAULT_STRATEGY: Strategy = 'manual'

/** 候选保留期：7 天。 */
export const CANDIDATE_TTL_MS = 7 * 24 * 3600 * 1000
/** 回收站恢复窗口：30 天。 */
export const RECYCLE_BIN_MS = 30 * 24 * 3600 * 1000
/** 超大组软上限：30 卡 / 组；超出提示手动拆分，不静默截断。 */
export const MAX_GROUP_SIZE = 30
/** 模型背景填充开关默认关（D6）：本地规则拼装为默认。 */
export const MODEL_BACKGROUND_FILL_DEFAULT = false
/** 模式 B（拆分卡）auto 全自动默认关（D4）。 */
export const MODE_B_AUTO_DEFAULT = false
/** 会话卡组形态默认 B（拆分独立卡）；模式 A 连续组由会话显式开启。 */
export const DEFAULT_GROUP_MODE: GroupMode = 'B'

/** 策略覆盖值 KV 前缀（与草稿前缀 `chat-demo:draft:` 隔离，R8）。 */
export const CHAT_OVERRIDE_PREFIX = 'chat-demo:cards:session:'
export const LEARNING_OVERRIDE_PREFIX = 'learning:cards:workspace:'
/** 会话卡组形态覆盖 KV 前缀。 */
export const CHAT_MODE_PREFIX = 'chat-demo:cards:session-mode:'

export function defaultGlobalPolicy(): GlobalPolicy {
  return {
    cardsEnabled: DEFAULT_CARDS_ENABLED,
    autoMemoryEnabled: DEFAULT_AUTO_MEMORY_ENABLED,
    manualCardAllowed: DEFAULT_MANUAL_CARD_ALLOWED,
    defaultStrategy: 'manual',
  }
}

/** 按默认策略推能力集（再挂全局能力位约束）。 */
function capabilityForStrategy(
  strategy: 'manual' | 'semi-auto' | 'auto',
  global: GlobalPolicy
): Capability {
  switch (strategy) {
    case 'manual':
      return { auto: false, candidate: false, manual: global.manualCardAllowed }
    case 'semi-auto':
      return { auto: false, candidate: global.autoMemoryEnabled, manual: global.manualCardAllowed }
    case 'auto':
      return { auto: global.autoMemoryEnabled, candidate: false, manual: global.manualCardAllowed }
  }
}

/**
 * 策略 → 能力集解析。
 *
 * | override | auto | candidate | manual |
 * |---|---|---|---|
 * | off | × | × | ×（不被全局 manualCardAllowed 兜底） |
 * | inherit | 按 defaultStrategy | 按 defaultStrategy | 全局 manualCardAllowed |
 * | manual | × | × | 全局 manualCardAllowed |
 * | semi-auto | × | 全局 autoMemoryEnabled | 全局 manualCardAllowed |
 * | auto | 全局 autoMemoryEnabled | × | 全局 manualCardAllowed |
 *
 * `cardsEnabled === false` 时三列全 ×。
 */
export function resolvePolicy(global: GlobalPolicy, override: Strategy): Capability {
  if (!global.cardsEnabled) {
    return { auto: false, candidate: false, manual: false }
  }
  switch (override) {
    case 'off':
      return { auto: false, candidate: false, manual: false }
    case 'inherit':
      return capabilityForStrategy(global.defaultStrategy, global)
    case 'manual':
      return { auto: false, candidate: false, manual: global.manualCardAllowed }
    case 'semi-auto':
      return { auto: false, candidate: global.autoMemoryEnabled, manual: global.manualCardAllowed }
    case 'auto':
      return { auto: global.autoMemoryEnabled, candidate: false, manual: global.manualCardAllowed }
  }
}
