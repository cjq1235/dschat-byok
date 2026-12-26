/**
 * 图卡块协议类型（方案 §5.1）。SVG 清洗 / 渲染在 M4 落地；本阶段只固定类型接缝。
 * 纯类型定义，不含副作用代码。kind 取值与 services/blocks.ts 的 VIEW_KINDS 对齐。
 */

/** 13 类视图 kind 字面量（与 blocks.VIEW_KINDS 对齐；此处用 string 避免协议层反向依赖规则层）。 */
export type DiagramKind = string

export type DiagramBlock = {
  kind: DiagramKind
  title?: string
  alt?: string
  /** 内联 SVG 文本（落卡前需经 SVG 清洗，M4）。 */
  svg?: string
  /** 外部图地址；仅 http/https，不进自动成卡图片导出。 */
  src?: string
}
