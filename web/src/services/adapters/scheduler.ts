/**
 * 调度端口（TD-011）：把浏览器动画帧 / 定时器原语收口到适配层，领域编排（chat/store）只依赖端口接口，
 * 不直接调用 `requestAnimationFrame` / `cancelAnimationFrame`。浏览器实现走 rAF；Node 夹具用手动调度，
 * 便于在无头环境复现节流刷新的排程与 flush 时机，不引入 jsdom。
 */

/** 节流刷新调度端口。句柄为不透明数值，由具体实现解释。 */
export interface SchedulerPort {
  /** 排程一次回调；返回可取消句柄。 */
  schedule(callback: () => void): number
  /** 取消句柄对应的待执行回调。 */
  cancel(handle: number): void
}

/** 浏览器实现：优先 rAF；无 rAF 环境（SSR / 极旧环境）退化为 setTimeout 约一帧。 */
export const browserScheduler: SchedulerPort = {
  schedule: (callback) => {
    if (typeof requestAnimationFrame === 'function') {
      return requestAnimationFrame(callback)
    }
    return setTimeout(callback, 16) as unknown as number
  },
  cancel: (handle) => {
    if (typeof cancelAnimationFrame === 'function') {
      cancelAnimationFrame(handle)
      return
    }
    clearTimeout(handle)
  },
}

export type ManualScheduler = SchedulerPort & {
  /** 当前待执行回调（句柄 → 回调），供断言排程与 flush 时机。 */
  pending: ReadonlyMap<number, () => void>
  /** 立即执行并清空全部待执行回调，返回执行数量。 */
  flushAll(): number
  /** 立即执行指定句柄对应的回调。 */
  flush(handle: number): void
  /** 清空全部待执行回调（不执行）。 */
  clear(): void
}

/** Node 单测夹具：手动调度。`schedule` 仅登记回调、不自动执行；`flushAll` 按登记顺序触发，
 * `cancel` / `clear` 移除登记。句柄从 1 递增，0 视为空句柄。 */
export function createManualScheduler(): ManualScheduler {
  let nextHandle = 0
  const pending = new Map<number, () => void>()
  return {
    pending,
    schedule(callback) {
      nextHandle += 1
      pending.set(nextHandle, callback)
      return nextHandle
    },
    cancel(handle) {
      pending.delete(handle)
    },
    flush(handle) {
      const callback = pending.get(handle)
      if (!callback) {
        return
      }
      pending.delete(handle)
      callback()
    },
    flushAll() {
      const callbacks = [...pending.values()]
      pending.clear()
      for (const callback of callbacks) {
        callback()
      }
      return callbacks.length
    },
    clear() {
      pending.clear()
    },
  }
}

/** 单帧节流刷新：可见期合并到一帧排程，隐藏期立即 flush；完成/停止时取消待执行帧。 */
export interface FrameThrottle {
  /** 可见时排程一次刷新；隐藏时立即执行。 */
  schedule(flush: () => void, hidden: boolean): void
  /** 立即执行并清空待执行帧。 */
  flush(flush: () => void): void
  /** 取消待执行帧（不执行）。 */
  cancel(): void
}

/** 基于调度端口构造单帧节流器；端口可替换为浏览器 rAF 或 Node 手动夹具。 */
export function createFrameThrottle(scheduler: SchedulerPort): FrameThrottle {
  let frame = 0
  const run = (flush: () => void) => {
    scheduler.cancel(frame)
    frame = 0
    flush()
  }
  return {
    schedule(flush, hidden) {
      if (hidden) {
        run(flush)
        return
      }
      // 已有待执行帧时不重复排程，合并到同一帧。
      if (!frame) {
        frame = scheduler.schedule(() => run(flush))
      }
    },
    flush(flush) {
      run(flush)
    },
    cancel() {
      scheduler.cancel(frame)
      frame = 0
    },
  }
}
