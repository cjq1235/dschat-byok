/**
 * 卡片服务单例组合根（适配层）：UI 与聊天生命周期经此入口取同一 CardService（同一 CardPort）。
 * 测试可经 __setCardPortForTest 替换端口；服务实例随之重建。
 */

import { createCardService, type CardService } from '../services/cardService.js'
import { createProviderCardAiComposer } from './providerCardAiComposer.js'
import { createProviderInteractiveComposer, configureTestingInteractiveComposer } from './providerInteractiveComposer.js'
import type { InteractiveCardComposer } from '../ports/interactiveComposer.js'
import { getCardPort } from './root.js'
import { indexedDbSessionPort } from '../../services/storage/indexedDbSession.js'
import { isNonEmptyBlob } from './blobPredicate.js'

let service: CardService | null = null
let interactiveComposer: InteractiveCardComposer | null = null

export function getCardService(): CardService {
  if (!service) {
    service = createCardService({
      port: getCardPort(),
      aiComposer: createProviderCardAiComposer(),
      // F3：经会话端口校验附件原件仍存在，失效图片不进卡片快照。
      loadImageRef: async (fileId) => isNonEmptyBlob(await indexedDbSessionPort.loadFile(fileId)),
    })
  }
  return service
}

/** 对话成卡（R4）Composer 单例：复用活动 Provider，不在组件层自建通道。 */
export function getInteractiveComposer(): InteractiveCardComposer {
  if (!interactiveComposer) {
    interactiveComposer = createProviderInteractiveComposer()
  }
  return interactiveComposer
}

/** 测试缝：重置 Composer 单例与超时覆写（单测 / 探针用，生产不调用）。 */
export function __resetCardServiceForTest(): void {
  service = null
  interactiveComposer = null
  configureTestingInteractiveComposer({ timeoutMs: undefined })
}

// 无头探针访问入口（内部测试接缝，不进入生产业务逻辑）。
// 仅当 URL 带 `?r4E2e=1` 时才挂出，生产普通加载不暴露注入口。
const exposeR4TestSeam =
  typeof window !== 'undefined' && window.location.search.includes('r4E2e=1')
if (exposeR4TestSeam) {
  ;(window as unknown as Record<string, unknown>).__interactiveComposerTest = {
    configureTesting: configureTestingInteractiveComposer,
  }
}
