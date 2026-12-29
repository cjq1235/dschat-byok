/**
 * 旧版 WebView 运行时垫片（TD-004 兼容兜底）；背景、安装约束与构建基线见 docs/architecture.md §6。
 * 仅补充应用源码实际用到的方法，不改业务逻辑、不引入第三方 polyfill。
 */

/** 与 Object.hasOwn 等价的纯函数（不依赖内核是否实现该方法），便于单测与降级路径使用。 */
export const hasOwn = (obj: object, key: string | number | symbol): boolean =>
  Object.prototype.hasOwnProperty.call(obj, key)

/** 取数组最后一个元素；空数组返回 undefined，替代 ES2022 的 `arr.at(-1)`。 */
export const lastOf = <T>(arr: readonly T[]): T | undefined =>
  arr.length === 0 ? undefined : arr[arr.length - 1]

/**
 * 启动时安装缺失的运行时垫片。幂等：已存在原生实现时不覆盖。
 * 仅补充应用源码实际用到的方法，不引入第三方 polyfill。
 */
export const installCompatPolyfills = (): void => {
  if (typeof Object.hasOwn !== 'function') {
    Object.hasOwn = (obj: object, key: PropertyKey): boolean =>
      Object.prototype.hasOwnProperty.call(obj, key)
  }
  if (typeof Array.prototype.at !== 'function') {
    Array.prototype.at = function (this: unknown[], index: number): unknown {
      const length = this.length
      const i = Number(index)
      const relative = i < 0 ? length + i : i
      return relative >= 0 && relative < length ? this[relative] : undefined
    }
  }
  if (typeof Object.fromEntries !== 'function') {
    Object.fromEntries = (
      entries: Iterable<readonly [PropertyKey, unknown]>
    ): Record<string, unknown> => {
      const out: Record<string, unknown> = {}
      for (const entry of entries) {
        const [key, value] = entry
        out[String(key)] = value
      }
      return out
    }
  }
}
