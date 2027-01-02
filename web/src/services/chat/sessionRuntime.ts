/**
 * 会话运行时底座：zustand 状态 + 会话缓存 / 持久化调度 / 删除跟踪等共享内部状态。
 * replyFlow（出站编排）与 store（会话生命周期动作）共同依赖本模块；
 * 共享可变集合显式对象化导出，跨模块读写同一份实例。
 */

import { create } from 'zustand'
import { toSessionSummary } from './types.js'
import type {
  AssistantMessage,
  Session,
  SessionSummary,
} from './types.js'
import { normalizeSession } from './branches.js'
import { settleReply } from './reply.js'
import { indexedDbSessionPort as sessionPort, reportStorageError } from '../storage/indexedDbSession.js'
import type { StoredFile } from '../storage/ports.js'
import type { CreateOutcome } from '../../learning/services/cardService.js'
import { applyCardAiOutcome } from './learningHook.js'
import { browserScheduler, type SchedulerPort } from '../adapters/scheduler.js'

/** 保留最近打开的详情；当前会话、生成中及尚未成功保存的会话不淘汰。 */
const SESSION_CACHE_LIMIT = 5

type ChatState = {
  ready: boolean
  initError: boolean
  /** 历史导入或全部删除期间锁定交互，提交成功前仍展示原有记录。 */
  importingHistory: boolean
  /** 仅列表元数据，按 updatedAt 降序；流式消息更新不会改变此数组。 */
  sessions: SessionSummary[]
  sessionCache: Record<string, Session>
  sessionLoadErrors: Record<string, boolean>
  sessionSaveErrors: Record<string, boolean>
  /** null 表示新对话（欢迎页） */
  activeId: string | null
  /** 正在生成回复的会话 */
  streaming: Record<string, AbortController>
}

export const useChatStore = create<ChatState>(() => ({
  ready: false,
  initError: false,
  importingHistory: false,
  sessions: [],
  sessionCache: {},
  sessionLoadErrors: {},
  sessionSaveErrors: {},
  activeId: null,
  streaming: {},
}))

export const sortSessions = (sessions: SessionSummary[]) =>
  [...sessions].sort((a, b) => b.updatedAt - a.updatedAt)

export const getSession = (id: string) => {
  const cache = useChatStore.getState().sessionCache
  return Object.hasOwn(cache, id) ? cache[id] : undefined
}

export const getStreamController = (id: string) => {
  const streams = useChatStore.getState().streaming
  return Object.hasOwn(streams, id) ? streams[id] : undefined
}

const sameSummary = (a: SessionSummary, b: SessionSummary) =>
  a.title === b.title && a.createdAt === b.createdAt && a.updatedAt === b.updatedAt

// —— 跨模块共享的可变运行时状态 ——

export const sessionAccess = new Map<string, number>()
export const unsavedSessions = new Set<string>()
/** 保存失败时保留原件，重试成功后才释放。 */
export const pendingFiles = new Map<string, StoredFile[]>()
export const deletingSessions = new Set<string>()
export const deletionTasks = new Set<Promise<boolean>>()
export const streamFlushes = new Map<string, () => void>()
export const sessionLoads = new Map<string, { promise: Promise<void> }>()

/** 显式运行时标量：序号 / 历史纪元 / 初始化任务 / 调度端口。 */
export const runtime = {
  accessSequence: 0,
  historyEpoch: 0,
  initTask: undefined as Promise<void> | undefined,
  /** 节流刷新调度端口（TD-011）。 */
  scheduler: browserScheduler as SchedulerPort,
}

/** 仅单测使用：替换调度端口并返回还原函数。 */
export const __setSchedulerForTest = (next: SchedulerPort): (() => void) => {
  const previous = runtime.scheduler
  runtime.scheduler = next
  return () => {
    runtime.scheduler = previous
  }
}

export const touchSession = (id: string) => sessionAccess.set(id, ++runtime.accessSequence)

export const trimSessionCache = () => {
  const state = useChatStore.getState()
  const ids = Object.keys(state.sessionCache)
  if (ids.length <= SESSION_CACHE_LIMIT) {
    return
  }
  const removable = ids
    .filter(
      (id) =>
        id !== state.activeId &&
        !Object.hasOwn(state.streaming, id) &&
        !unsavedSessions.has(id) &&
        !deletingSessions.has(id)
    )
    .sort((a, b) => (sessionAccess.get(a) ?? 0) - (sessionAccess.get(b) ?? 0))
  const evicted = new Set(removable.slice(0, ids.length - SESSION_CACHE_LIMIT))
  for (const id of evicted) {
    sessionAccess.delete(id)
  }
  if (evicted.size > 0) {
    useChatStore.setState({
      sessionCache: Object.fromEntries(
        Object.entries(state.sessionCache).filter(([id]) => !evicted.has(id))
      ),
    })
  }
}

export const updateSession = (id: string, update: (session: Session) => Session) =>
  useChatStore.setState((state) => {
    const previous = Object.hasOwn(state.sessionCache, id) ? state.sessionCache[id] : undefined
    if (!previous) {
      return state
    }
    const session = update(previous)
    if (session === previous) {
      return state
    }
    return {
      sessionCache: { ...state.sessionCache, [id]: session },
      sessions: sameSummary(previous, session)
        ? state.sessions
        : sortSessions(
            state.sessions.map((summary) =>
              summary.id === id ? toSessionSummary(session) : summary
            )
          ),
    }
  })

export const updateReply = (sessionId: string, reply: AssistantMessage) =>
  updateSession(sessionId, (session) => ({
    ...session,
    messages: session.messages.map((message) =>
      message.id === reply.id
        ? { ...reply, parentId: message.parentId, selectedChildId: message.selectedChildId }
        : message
    ),
  }))

export const persist = (sessionId: string) => {
  const session = getSession(sessionId)
  if (session) {
    unsavedSessions.add(sessionId)
    if (deletingSessions.has(sessionId)) {
      return
    }
    const epoch = runtime.historyEpoch
    const files = pendingFiles.get(sessionId)
    void sessionPort
      .saveSession(session, files)
      .then(() => {
        if (epoch !== runtime.historyEpoch || !getSession(sessionId)) {
          return
        }
        if (pendingFiles.get(sessionId) === files) {
          pendingFiles.delete(sessionId)
        }
        if (getSession(sessionId) === session) {
          unsavedSessions.delete(sessionId)
          useChatStore.setState((state) => ({
            sessionSaveErrors: Object.fromEntries(
              Object.entries(state.sessionSaveErrors).filter(([id]) => id !== sessionId)
            ),
          }))
          trimSessionCache()
        }
      })
      .catch((error: unknown) => {
        reportStorageError('save session')(error)
        if (epoch === runtime.historyEpoch && getSession(sessionId)) {
          useChatStore.setState((state) => ({
            sessionSaveErrors: { ...state.sessionSaveErrors, [sessionId]: true },
          }))
        }
      })
  }
}

export const persistCardAiOutcome = (sessionId: string, replyId: string, outcome: CreateOutcome) => {
  updateSession(sessionId, (session) => ({
    ...session,
    messages: session.messages.map((message) =>
      message.id === replyId && message.role === 'assistant'
        ? applyCardAiOutcome(message, outcome)
        : message
    ),
  }))
  persist(sessionId)
}

/**
 * 写入消息级 SVG 图解（F4）。仅 `done` 放行版带 svg；在途 / 失败态由调用方控制不写草稿 svg。
 * 更新会话内该消息字段并走既有 saveSession 持久化；会话被 LRU 逐出时先加载回缓存再落笔。
 */
export const withSessionInCache = (sessionId: string, apply: () => void): void => {
  if (getSession(sessionId)) {
    apply()
    return
  }
  void ensureSessionLoaded(sessionId).then(() => {
    apply()
  })
}

/** 仍在生成中的回复（页面关闭或导出时未结束）按「已停止」处理 */
const settleInterrupted = (session: Session): Session => {
  if (
    !session.messages.some(
      (m) => m.role === 'assistant' && (m.status === 'pending' || m.status === 'streaming')
    )
  ) {
    return session
  }
  return {
    ...session,
    messages: session.messages.map((m) =>
      m.role === 'assistant' && (m.status === 'pending' || m.status === 'streaming')
        ? settleReply(m, 'stopped', session.updatedAt)
        : m
    ),
  }
}

/** 同一会话合并并发读取；切换只改变 activeId，旧请求不会把界面切回去。 */
export const ensureSessionLoaded = (id: string): Promise<void> => {
  if (getSession(id)) {
    return Promise.resolve()
  }
  const pending = sessionLoads.get(id)
  if (pending) {
    return pending.promise
  }
  const epoch = runtime.historyEpoch
  useChatStore.setState((state) => ({
    sessionLoadErrors: { ...state.sessionLoadErrors, [id]: false },
  }))
  const load = { promise: Promise.resolve() }
  sessionLoads.set(id, load)
  load.promise = (async () => {
    try {
      const stored = await sessionPort.loadSession(id)
      if (epoch !== runtime.historyEpoch || sessionLoads.get(id) !== load) {
        return
      }
      const summary = useChatStore.getState().sessions.find((session) => session.id === id)
      if (!summary) {
        return
      }
      if (!stored) {
        throw new Error(`Session ${id} is missing from local storage`)
      }
      const settled = settleInterrupted(normalizeSession(stored))
      const session = sameSummary(settled, summary) ? settled : { ...settled, ...summary }
      touchSession(id)
      useChatStore.setState((state) => ({
        sessionCache: { ...state.sessionCache, [id]: session },
      }))
      if (session !== stored) {
        persist(id)
      }
      trimSessionCache()
    } catch (error) {
      if (epoch === runtime.historyEpoch && sessionLoads.get(id) === load) {
        useChatStore.setState((state) => ({
          sessionLoadErrors: { ...state.sessionLoadErrors, [id]: true },
        }))
        reportStorageError('read session')(error)
      }
    } finally {
      if (sessionLoads.get(id) === load) {
        sessionLoads.delete(id)
      }
    }
  })()
  return load.promise
}

export const retrySaveSessions = () => {
  if (!useChatStore.getState().importingHistory) {
    unsavedSessions.forEach(persist)
  }
}

/** 离开前合并未绘制增量；事件绑定见 adapters/persistence.ts。 */
export const flushPendingSessions = () => {
  if (useChatStore.getState().importingHistory) {
    return
  }
  for (const [id, flush] of streamFlushes) {
    flush()
    persist(id)
  }
  for (const id of unsavedSessions) {
    if (!streamFlushes.has(id)) {
      persist(id)
    }
  }
}

/** 等所有回复的收尾（落盘）完成 */
export const waitForIdle = (sessionId?: string) =>
  new Promise<void>((resolve) => {
    const isIdle = (state: ChatState) =>
      sessionId === undefined
        ? Object.keys(state.streaming).length === 0
        : !Object.hasOwn(state.streaming, sessionId)
    if (isIdle(useChatStore.getState())) {
      resolve()
      return
    }
    const unsubscribe = useChatStore.subscribe((state) => {
      if (isIdle(state)) {
        unsubscribe()
        resolve()
      }
    })
  })
