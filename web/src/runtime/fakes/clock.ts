/**
 * 确定性虚拟时钟与 ID 工厂（PR3 Fake 层，纯内存）。
 * 不使用 Date.now() / Math.random() / 随机 UUID；每次工厂产出相互隔离的闭包状态。
 */
import { sha256Prefixed } from '../contracts/profileHash.js'
import { deepFreeze } from '../rules/route/result.js'

/** 固定起始 epoch ms（确定性锚点，不读系统时钟）。 */
export const FIXED_EPOCH_MS = 1767100800000

export interface DeterministicClock {
  now(): number
  advance(ms: number): number
  setNow(ms: number): number
}

export function makeClock(startMs: number = FIXED_EPOCH_MS): DeterministicClock {
  let current = startMs
  return {
    now: () => current,
    advance: (ms) => {
      current += ms
      return current
    },
    setNow: (ms) => {
      current = ms
      return current
    },
  }
}

/** 确定性 ID 工厂：按前缀自增计数器派生十六进制 ID，闭包内隔离。 */
export interface IdFactory {
  next(prefix: string): string
  /** 不推进计数器，返回下一序号预览（测试/快照用）。 */
  peek(prefix: string): string
  reset(): void
}

const PADDING = 10

export function makeIds(): IdFactory {
  const counters = new Map<string, number>()
  const derive = (prefix: string, n: number): string => `${prefix}_${n.toString(16).padStart(PADDING, '0')}`
  return {
    next(prefix) {
      const n = (counters.get(prefix) ?? 0) + 1
      counters.set(prefix, n)
      return derive(prefix, n)
    },
    peek(prefix) {
      return derive(prefix, (counters.get(prefix) ?? 0) + 1)
    },
    reset() {
      counters.clear()
    },
  }
}

/** 递归稳定序列化：对象键排序后输出，保证同构对象逐字节一致。 */
function stableStringify(value: unknown): string {
  if (value === null || typeof value !== 'object') {
    return JSON.stringify(value)
  }
  if (Array.isArray(value)) {
    return `[${value.map(stableStringify).join(',')}]`
  }
  const obj = value as Record<string, unknown>
  const keys = Object.keys(obj).sort()
  return `{${keys.map((k) => `${JSON.stringify(k)}:${stableStringify(obj[k])}`).join(',')}}`
}

/** 对可序列化对象做确定性归一化哈希：`sha256:<64hex>`（复用 PR1 纯 TS 实现）。 */
export function hashCanonical(value: unknown): string {
  return sha256Prefixed(stableStringify(value))
}

export { deepFreeze }
