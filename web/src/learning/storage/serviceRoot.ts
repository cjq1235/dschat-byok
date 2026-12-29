/**
 * 卡片服务单例组合根（适配层）：UI 与聊天生命周期经此入口取同一 CardService（同一 CardPort）。
 * 测试可经 __setCardPortForTest 替换端口；服务实例随之重建。
 */

import { createCardService, type CardService } from '../services/cardService.js'
import { createProviderCardAiComposer } from './providerCardAiComposer.js'
import { getCardPort } from './root.js'
import { indexedDbSessionPort } from '../../services/storage/indexedDbSession.js'

let service: CardService | null = null

export function getCardService(): CardService {
  if (!service) {
    service = createCardService({
      port: getCardPort(),
      aiComposer: createProviderCardAiComposer(),
      // F3：经会话端口校验附件原件仍存在，失效图片不进卡片快照。
      loadImageRef: async (fileId) => Boolean(await indexedDbSessionPort.loadFile(fileId)),
    })
  }
  return service
}

/** 单测替换端口后调用，清除缓存服务实例。 */
export function __resetCardServiceForTest(): void {
  service = null
}
