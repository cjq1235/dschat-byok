/**
 * 卡片服务单例组合根（适配层）：UI 与聊天生命周期经此入口取同一 CardService（同一 CardPort）。
 * 测试可经 __setCardPortForTest 替换端口；服务实例随之重建。
 */

import { createCardService, type CardService } from '../services/cardService.js'
import { createProviderCardAiComposer } from './providerCardAiComposer.js'
import { createProviderInteractiveComposer, configureTestingInteractiveComposer } from './providerInteractiveComposer.js'
import type { InteractiveCardComposer } from '../ports/interactiveComposer.js'
import { createProviderSessionCardingComposer, configureTestingSessionCardingComposer } from './providerSessionCardingComposer.js'
import type { SessionCardingComposer } from '../ports/sessionCardingComposer.js'
import { createSessionCardingService, type SessionCardingService } from '../services/sessionCardingService.js'
import { createIndexedDbCardPort } from './indexedDbCards.js'
import type { CardPort } from '../ports/cardPort.js'
import { localKv } from '../../services/storage/localKv.js'
import type { KvPort } from '../../services/storage/ports.js'

// 工作区问答：绑定活动 Provider 的入口与纯函数列表查询统一经组合根暴露。
export { askWorkspaceQuestion } from './providerWorkspaceQa.js'
export { listWorkspaceQas } from '../services/workspaceQa.js'

/** 策略设置持久化 KV 口：生产恒为 localKv 单例；单测直接向 policySettings 函数传内存 KV。 */
export function getPolicyKv(): KvPort {
  return localKv
}
import { indexedDbSessionPort } from '../../services/storage/indexedDbSession.js'
import { isNonEmptyBlob } from '../../utils/blobPredicate.js'

// —— CardPort 组合根（原 root.ts 并入，单入口）——
// 普通聊天卡与学习域卡共用同一 CardPort 实例（ADR-009 决策1）；
// 浏览器默认 IndexedDB 适配，Node 单测经 __setCardPortForTest 注入内存夹具。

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

let service: CardService | null = null
let interactiveComposer: InteractiveCardComposer | null = null
let sessionCardingComposer: SessionCardingComposer | null = null
let sessionCardingService: SessionCardingService | null = null
/** 无头探针测试缝：confirm 提交前注入并发修改；生产恒为 null。 */
let sessionCardingBeforeCommit: (() => void | Promise<void>) | null = null

/** 测试缝：注入 / 清除 commitCardBatch 前的并发修改钩子（仅 r4E2e 探针使用）。 */
export function __setSessionCardingBeforeCommitForTest(fn: (() => void | Promise<void>) | null): void {
  sessionCardingBeforeCommit = fn
}

export function getCardService(): CardService {
  if (!service) {
    service = createCardService({
      port: getCardPort(),
      kv: getPolicyKv(),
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

/** 会话成卡（Session AI Carding）Composer 单例：复用活动 Provider，120s 超时零重试。 */
export function getSessionCardingComposer(): SessionCardingComposer {
  if (!sessionCardingComposer) {
    sessionCardingComposer = createProviderSessionCardingComposer()
  }
  return sessionCardingComposer
}

/** 会话成卡确认服务单例：capability.manual 双重复核 + commitCardBatch 原子提交。 */
export function getSessionCardingService(): SessionCardingService {
  if (!sessionCardingService) {
    sessionCardingService = createSessionCardingService({
      port: getCardPort(),
      kv: getPolicyKv(),
      beforeCommit: () => sessionCardingBeforeCommit?.(),
    })
  }
  return sessionCardingService
}

/** 测试缝：重置 Composer 单例与超时覆写（单测 / 探针用，生产不调用）。 */
export function __resetCardServiceForTest(): void {
  service = null
  interactiveComposer = null
  sessionCardingComposer = null
  sessionCardingService = null
  sessionCardingBeforeCommit = null
  configureTestingInteractiveComposer({ timeoutMs: undefined })
  configureTestingSessionCardingComposer({ timeoutMs: undefined })
}

// 无头探针访问入口（内部测试接缝，不进入生产业务逻辑）。
// 仅当 URL 带 `?r4E2e=1` 时才挂出，生产普通加载不暴露注入口。
const exposeR4TestSeam =
  typeof window !== 'undefined' && window.location.search.includes('r4E2e=1')
if (exposeR4TestSeam) {
  ;(window as unknown as Record<string, unknown>).__interactiveComposerTest = {
    configureTesting: configureTestingInteractiveComposer,
  }
  ;(window as unknown as Record<string, unknown>).__sessionCardingTest = {
    configureTesting: configureTestingSessionCardingComposer,
    setBeforeCommit: __setSessionCardingBeforeCommitForTest,
  }
}
