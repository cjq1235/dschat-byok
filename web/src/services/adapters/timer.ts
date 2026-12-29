/**
 * 计时端口（§13.7.8）：看门狗 / 阶段超时 / 全局墙钟判断均经该端口，不依赖真实 sleep。
 * 与既有 `SchedulerPort`（rAF / 帧节流）区分：本端口承载超时回调与时钟读数。
 */

export interface TimerPort {
  /** 当前时钟读数（ms，单调递增口径由实现保证）。 */
  now(): number
  /** 排程一次回调；返回可取消句柄（0 视为空句柄）。 */
  setTimeout(fn: () => void, ms: number): number
  /** 取消句柄对应的待执行回调。 */
  clearTimeout(handle: number): void
}

/** 浏览器实现：`Date.now` / `setTimeout` / `clearTimeout`。 */
export const browserTimer: TimerPort = {
  now: () => Date.now(),
  setTimeout: (fn, ms) => setTimeout(fn, ms) as unknown as number,
  clearTimeout: (handle) => {
    if (handle) {
      clearTimeout(handle)
    }
  },
}
