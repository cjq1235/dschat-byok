/** 页面可见性端口：把 document.visibilityState 读取收口到适配层，领域规则不直接碰 document。 */
export interface VisibilityPort {
  /** 页面当前是否处于隐藏（后台标签页 / 锁屏 / 被切走）状态 */
  isHidden(): boolean
}
/** 浏览器实现：无 document 环境（SSR / 测试夹具）默认不隐藏。 */
export const browserVisibility: VisibilityPort = {
  isHidden: () => typeof document !== 'undefined' && document.visibilityState === 'hidden',
}
