/**
 * 卡片 / 学习域存储组合根：普通聊天卡与学习域卡共用同一 CardPort 实例，不复制第二套 Provider。
 * 浏览器默认落到 IndexedDB v12 适配；Node 单测经 __setCardPortForTest 注入内存夹具。
 */

import type { CardPort } from '../ports/cardPort.js'
import { createIndexedDbCardPort } from './indexedDbCards.js'

let cardPort: CardPort | null = null

/** 取共享卡片端口；首次调用时惰性创建 IndexedDB 适配。 */
export function getCardPort(): CardPort {
  if (!cardPort) {
    cardPort = createIndexedDbCardPort()
  }
  return cardPort
}

/** 单测 / 装配替换：注入内存夹具或自定义端口，返回还原函数。 */
export function __setCardPortForTest(port: CardPort | null): () => void {
  const previous = cardPort
  cardPort = port
  return () => {
    cardPort = previous
  }
}
