/**
 * 卡片策略设置持久化：全局策略 + 单会话 / 工作区覆盖，走既有 KvPort（默认 localStorage）。
 * 服务层：不碰 DOM / 网络；键前缀与草稿前缀隔离（R8）。
 */

import {
  CHAT_MODE_PREFIX,
  CHAT_OVERRIDE_PREFIX,
  DEFAULT_GROUP_MODE,
  LEARNING_OVERRIDE_PREFIX,
  defaultGlobalPolicy,
  fixSvgLoopBaseCap,
  normalizeSvgLoopConfig,
  resolvePolicy,
  type Capability,
  type GlobalPolicy,
  type SvgLoopConfig,
} from './cardPolicy.js'
import type { GroupMode, Strategy } from '../ports/cardPort.js'
import { localKv } from '../../services/storage/localKv.js'
import type { KvPort } from '../../services/storage/ports.js'

const GLOBAL_KEY = 'chat-demo:cards:global'

const readJson = (key: string, kv: KvPort): Record<string, unknown> => {
  const raw = kv.getItem(key)
  if (!raw) {return {}}
  try {
    const parsed = JSON.parse(raw)
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : {}
  } catch {
    return {}
  }
}

/** 读取全局策略；缺失字段回退默认决策（D1 / N6）。 */
export function readGlobalPolicy(kv: KvPort = localKv): GlobalPolicy {
  const raw = readJson(GLOBAL_KEY, kv)
  const defaultPolicy = defaultGlobalPolicy()
  const boolean = (value: unknown, fallback: boolean): boolean =>
    typeof value === 'boolean' ? value : fallback
  const defaultStrategy = raw.defaultStrategy === 'semi-auto' || raw.defaultStrategy === 'auto'
    ? raw.defaultStrategy
    : 'manual'
  return {
    cardsEnabled: boolean(raw.cardsEnabled, defaultPolicy.cardsEnabled),
    autoMemoryEnabled: boolean(raw.autoMemoryEnabled, defaultPolicy.autoMemoryEnabled),
    manualCardAllowed: boolean(raw.manualCardAllowed, defaultPolicy.manualCardAllowed),
    defaultStrategy,
  }
}

/** 写入全局策略。 */
export function writeGlobalPolicy(policy: GlobalPolicy, kv: KvPort = localKv): void {
  kv.setItem(GLOBAL_KEY, JSON.stringify(policy))
}

/** 读取单会话 / 工作区策略覆盖；缺省 inherit。 */
export function readOverride(kind: 'chat' | 'learning', id: string, kv: KvPort = localKv): Strategy {
  const prefix = kind === 'chat' ? CHAT_OVERRIDE_PREFIX : LEARNING_OVERRIDE_PREFIX
  const raw = kv.getItem(`${prefix}${id}`)
  const valid: Strategy[] = ['inherit', 'off', 'manual', 'semi-auto', 'auto']
  return raw && (valid as string[]).includes(raw) ? (raw as Strategy) : 'inherit'
}

/** 写入单会话 / 工作区策略覆盖。 */
export function writeOverride(
  kind: 'chat' | 'learning',
  id: string,
  strategy: Strategy,
  kv: KvPort = localKv
): void {
  const prefix = kind === 'chat' ? CHAT_OVERRIDE_PREFIX : LEARNING_OVERRIDE_PREFIX
  if (strategy === 'inherit') {
    kv.removeItem(`${prefix}${id}`)
    return
  }
  kv.setItem(`${prefix}${id}`, strategy)
}

/** 读取会话卡组形态（A 连续组 / B 拆分卡）；缺省 B。 */
export function readGroupMode(sessionId: string, kv: KvPort = localKv): GroupMode {
  const raw = kv.getItem(`${CHAT_MODE_PREFIX}${sessionId}`)
  return raw === 'A' ? 'A' : DEFAULT_GROUP_MODE
}

/** 写入会话卡组形态；B 为缺省，写 B 即移除覆盖。 */
export function writeGroupMode(sessionId: string, mode: GroupMode, kv: KvPort = localKv): void {
  if (mode === 'B') {
    kv.removeItem(`${CHAT_MODE_PREFIX}${sessionId}`)
    return
  }
  kv.setItem(`${CHAT_MODE_PREFIX}${sessionId}`, mode)
}

/** 解析某来源在当前全局策略下的能力集（纯函数包装，便于 UI 与单测复用）。 */
export function resolveSessionPolicy(
  global: GlobalPolicy,
  override: Strategy
): Capability {
  return resolvePolicy(global, override)
}

// —— SVG 教学图解循环配置（§13.7 v2）——

const SVG_LOOP_KEY = 'chat-demo:svg:loop'

/** 读取 SVG 循环配置；非对象 / 损坏 JSON / 缺字段回退默认，旧 v1 多余键忽略。 */
export function readSvgLoopConfig(kv: KvPort = localKv): SvgLoopConfig {
  const raw = readJson(SVG_LOOP_KEY, kv)
  return normalizeSvgLoopConfig(Object.keys(raw).length ? raw : null)
}

/** 写入 SVG 循环配置；保存前跑 base/cap 自动修正（gen/review cap ≥ base），返回修正后配置。 */
export function writeSvgLoopConfig(config: SvgLoopConfig, kv: KvPort = localKv): SvgLoopConfig {
  const fixed = fixSvgLoopBaseCap(config)
  kv.setItem(SVG_LOOP_KEY, JSON.stringify(fixed))
  return fixed
}
