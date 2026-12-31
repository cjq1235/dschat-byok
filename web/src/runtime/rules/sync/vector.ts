/**
 * 版本向量比较（§5.11.3、FT-F 组）：并集缺项按 0；计数 ≥0；空向量全 0；
 * 严格支配判定与方向裁决。纯函数。
 */

export type Vector = Record<string, number>

/** 并集取数，缺项按 0。 */
export function vectorValue(v: Vector, key: string): number {
  const n = v[key]
  return typeof n === 'number' && Number.isFinite(n) && n >= 0 ? n : 0
}

/** a 是否严格支配 b：a 每个分量 ≥ b，且至少一个分量 > b。 */
export function strictlyDominates(a: Vector, b: Vector): boolean {
  const keys = new Set([...Object.keys(a), ...Object.keys(b)])
  let hasGreater = false
  for (const k of keys) {
    const av = vectorValue(a, k)
    const bv = vectorValue(b, k)
    if (av < bv) {return false}
    if (av > bv) {hasGreater = true}
  }
  return hasGreater
}

export type VectorComparison = 'incoming_dominates' | 'current_dominates' | 'equal' | 'diverged'

export function compareVectors(current: Vector, incoming: Vector): VectorComparison {
  const keys = new Set([...Object.keys(current), ...Object.keys(incoming)])
  let incomingGreater = false
  let currentGreater = false
  for (const k of keys) {
    const c = vectorValue(current, k)
    const i = vectorValue(incoming, k)
    if (i > c) {incomingGreater = true}
    if (c > i) {currentGreater = true}
  }
  if (incomingGreater && currentGreater) {return 'diverged'}
  if (incomingGreater) {return 'incoming_dominates'}
  if (currentGreater) {return 'current_dominates'}
  return 'equal'
}

/** 非空向量：至少一个分量 >0（空对象 / 全 0 视为空）。 */
export function isNonEmptyVector(v: Vector): boolean {
  return Object.entries(v).some(([ , n]) => typeof n === 'number' && n > 0)
}
