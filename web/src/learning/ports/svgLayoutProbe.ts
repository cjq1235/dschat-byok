/**
 * 离屏布局探测端口（§13.2.A / §13.5）：浏览器适配层用隐藏离屏容器渲染后调
 * SVG 元素 `getBBox()` 做字号 / 叠字 / 越界 / 引用完整性检测；Node 单测注入假端口。
 * 纯函数编排层不 import DOM，ADR-004 / TD-011。
 */

/** 布局探测结论：是否放行及待修改问题清单。 */
export interface SvgLayoutProbeResult {
  pass: boolean
  issues: string[]
}

/** 离屏布局探测端口接缝；浏览器实现与 Node 假夹具均实现该接口。 */
export interface SvgLayoutProbePort {
  probe(svg: string): Promise<SvgLayoutProbeResult>
}
