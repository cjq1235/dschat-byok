/**
 * DOM 生命周期事件适配（ADR-004 副作用收口）：
 * 页面隐藏 / 关闭前触发一次待落盘保存。事件监听只在这里注册与摘除；
 * 领域编排（store.ts）只提供 onFlush 回调，不直接 addEventListener。
 */
export const bindPersistence = (onFlush: () => void): (() => void) => {
  const onVisibilityChange = () => {
    if (typeof document !== 'undefined' && document.visibilityState === 'hidden') {
      onFlush()
    }
  }
  const onPageHide = () => onFlush()

  if (typeof document !== 'undefined') {
    document.addEventListener('visibilitychange', onVisibilityChange)
  }
  if (typeof window !== 'undefined') {
    window.addEventListener('pagehide', onPageHide)
  }

  return () => {
    if (typeof document !== 'undefined') {
      document.removeEventListener('visibilitychange', onVisibilityChange)
    }
    if (typeof window !== 'undefined') {
      window.removeEventListener('pagehide', onPageHide)
    }
  }
}
