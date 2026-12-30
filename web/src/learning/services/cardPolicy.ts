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

// —— SVG 教学图解循环 / 双预算池 / 递增超时配置（§13.7 v2 定稿）——

/** SVG 后台生成—审查循环配置；独立于卡片三层能力策略，落独立 KV 键。 */
export interface SvgLoopConfig {
  /** 是否启用机器硬审查 + 布局探测 + AI 审查者把关循环；关闭时仅保留安全底线过滤。 */
  svgReviewLoopEnabled: boolean
  /** 超时后是否允许按超时池自动重发；关闭时任何阶段超时零自动重试。 */
  svgTimeoutResetEnabled: boolean
  /** 审查修订池：机器 / AI 明确判不过打回时扣 1；1–10，默认 3。 */
  svgMaxLoopRounds: number
  /** 超时重置池：整任务共享，每次超时自动重发前扣 1；0–10，默认 4。 */
  svgMaxTimeoutResetsTotal: number
  /** 全局墙钟硬顶（秒）；300–3600，默认 900。 */
  svgMaxTotalDurationSec: number
  /** 流静默看门狗（秒）；连续该值内无任何 chunk 到达判卡死；15–120，默认 60。 */
  svgStreamStallTimeoutSec: number
  /** 生成首轮超时（秒）；30–900，默认 180。 */
  genBaseTimeoutSec: number
  /** 生成超时递增步长（秒）；0–300，默认 60。 */
  genTimeoutStepSec: number
  /** 生成单次超时封顶（秒）；≥ genBaseTimeoutSec，默认 600。 */
  genMaxTimeoutSec: number
  /** 审查首轮超时（秒）；30–900，默认 120。 */
  reviewBaseTimeoutSec: number
  /** 审查超时递增步长（秒）；0–300，默认 30。 */
  reviewTimeoutStepSec: number
  /** 审查单次超时封顶（秒）；≥ reviewBaseTimeoutSec，默认 240。 */
  reviewMaxTimeoutSec: number
}

export const SVG_LOOP_DEFAULTS = {
  svgReviewLoopEnabled: true,
  svgTimeoutResetEnabled: true,
  svgMaxLoopRounds: 3,
  svgMaxTimeoutResetsTotal: 4,
  svgMaxTotalDurationSec: 900,
  svgStreamStallTimeoutSec: 60,
  genBaseTimeoutSec: 180,
  genTimeoutStepSec: 60,
  genMaxTimeoutSec: 600,
  reviewBaseTimeoutSec: 120,
  reviewTimeoutStepSec: 30,
  reviewMaxTimeoutSec: 240,
} as const

/** 施工定案区间（owner 给定区间除外，见 §13.7.1 区间表）。 */
const SVG_LOOP_RANGES = {
  svgMaxLoopRounds: [1, 10] as const,
  svgMaxTimeoutResetsTotal: [0, 10] as const,
  svgMaxTotalDurationSec: [300, 3600] as const,
  svgStreamStallTimeoutSec: [15, 120] as const,
  genBaseTimeoutSec: [30, 900] as const,
  genTimeoutStepSec: [0, 300] as const,
  genMaxTimeoutSec: [30, 1800] as const,
  reviewBaseTimeoutSec: [30, 900] as const,
  reviewTimeoutStepSec: [0, 300] as const,
  reviewMaxTimeoutSec: [30, 1800] as const,
} as const

/** 默认 SVG 循环配置。 */
export function defaultSvgLoopConfig(): SvgLoopConfig {
  return { ...SVG_LOOP_DEFAULTS }
}

const clampInt = (value: number, min: number, max: number, fallback: number): number => {
  if (!Number.isFinite(value)) {
    return fallback
  }
  const rounded = Math.round(value)
  return Math.min(max, Math.max(min, rounded))
}

const readNumber = (
  raw: Record<string, unknown>,
  key: keyof typeof SVG_LOOP_RANGES,
  fallback: number
): number => {
  const [min, max] = SVG_LOOP_RANGES[key]
  const value = Number(raw[key])
  return clampInt(value, min, max, fallback)
}

/**
 * 纯函数归一 SVG 循环配置：非对象 / 数组 / null 整体回退默认；布尔按类型回退；
 * 数值走 Number → 非有限回退默认 → Math.round → clamp 管线；旧 v1 多余键（如
 * `svgStageTimeoutSeconds`）读取时忽略，缺字段逐项回退默认。保存前的 base/cap 自动修正
 * 在 `normalizeSvgLoopConfig` 之后由 `writeSvgLoopConfig` 收口。
 */
export function normalizeSvgLoopConfig(raw: unknown): SvgLoopConfig {
  if (raw == null || typeof raw !== 'object' || Array.isArray(raw)) {
    return defaultSvgLoopConfig()
  }
  const record = raw as Record<string, unknown>
  const fallback = defaultSvgLoopConfig()
  const boolean = (key: 'svgReviewLoopEnabled' | 'svgTimeoutResetEnabled'): boolean => {
    const value = record[key]
    return typeof value === 'boolean' ? value : fallback[key]
  }
  const config: SvgLoopConfig = {
    svgReviewLoopEnabled: boolean('svgReviewLoopEnabled'),
    svgTimeoutResetEnabled: boolean('svgTimeoutResetEnabled'),
    svgMaxLoopRounds: readNumber(record, 'svgMaxLoopRounds', fallback.svgMaxLoopRounds),
    svgMaxTimeoutResetsTotal: readNumber(record, 'svgMaxTimeoutResetsTotal', fallback.svgMaxTimeoutResetsTotal),
    svgMaxTotalDurationSec: readNumber(record, 'svgMaxTotalDurationSec', fallback.svgMaxTotalDurationSec),
    svgStreamStallTimeoutSec: readNumber(record, 'svgStreamStallTimeoutSec', fallback.svgStreamStallTimeoutSec),
    genBaseTimeoutSec: readNumber(record, 'genBaseTimeoutSec', fallback.genBaseTimeoutSec),
    genTimeoutStepSec: readNumber(record, 'genTimeoutStepSec', fallback.genTimeoutStepSec),
    genMaxTimeoutSec: readNumber(record, 'genMaxTimeoutSec', fallback.genMaxTimeoutSec),
    reviewBaseTimeoutSec: readNumber(record, 'reviewBaseTimeoutSec', fallback.reviewBaseTimeoutSec),
    reviewTimeoutStepSec: readNumber(record, 'reviewTimeoutStepSec', fallback.reviewTimeoutStepSec),
    reviewMaxTimeoutSec: readNumber(record, 'reviewMaxTimeoutSec', fallback.reviewMaxTimeoutSec),
  }
  return fixSvgLoopBaseCap(config)
}

/** 保存 / 归一收口：cap < base 时 cap 自动修正为 base。 */
export function fixSvgLoopBaseCap(config: SvgLoopConfig): SvgLoopConfig {
  return {
    ...config,
    genMaxTimeoutSec: Math.max(config.genMaxTimeoutSec, config.genBaseTimeoutSec),
    reviewMaxTimeoutSec: Math.max(config.reviewMaxTimeoutSec, config.reviewBaseTimeoutSec),
  }
}

/** 生成阶段递增超时（§13.7.3）：`min(genMax, genBase + step*(attempt-1))`。 */
export function genTimeoutSec(config: SvgLoopConfig, genAttempt: number): number {
  const attempt = Math.max(1, genAttempt)
  return Math.min(config.genMaxTimeoutSec, config.genBaseTimeoutSec + config.genTimeoutStepSec * (attempt - 1))
}

/** 审查阶段递增超时（§13.7.4）：同草稿递增，草稿重画后重置为 1。 */
export function reviewTimeoutSec(config: SvgLoopConfig, reviewAttempt: number): number {
  const attempt = Math.max(1, reviewAttempt)
  return Math.min(
    config.reviewMaxTimeoutSec,
    config.reviewBaseTimeoutSec + config.reviewTimeoutStepSec * (attempt - 1)
  )
}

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
