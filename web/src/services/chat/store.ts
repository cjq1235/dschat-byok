/**
 * 聊天 store 公开入口：zustand 状态（经 sessionRuntime 持有）+ 会话生命周期动作。
 * 出站回复编排在 replyFlow.ts，经此 re-export 保持既有导入面不变。
 */

import { selectVersion } from './branches.js'
import { indexedDbSessionPort as sessionPort, reportStorageError } from '../storage/indexedDbSession.js'
import type { SvgIllustration, SessionSummary } from './types.js'
import type { LearningImportBatch } from '../../learning/ports/cardPort.js'
import { clearAllDrafts, clearDraft } from './drafts.js'
import { cascadeSessionCards } from './learningHook.js'
import { getCardService } from '../../learning/storage/serviceRoot.js'
import {
  deletionTasks,
  deletingSessions,
  ensureSessionLoaded,
  getSession,
  getStreamController,
  pendingFiles,
  persist,
  retrySaveSessions,
  runtime,
  sessionAccess,
  sessionLoads,
  sortSessions,
  touchSession,
  trimSessionCache,
  unsavedSessions,
  updateSession,
  useChatStore,
  waitForIdle,
  withSessionInCache,
} from './sessionRuntime.js'
import { cancelTitleRequest } from './replyFlow.js'

export {
  flushPendingSessions,
  retrySaveSessions,
  useChatStore,
  __setSchedulerForTest,
} from './sessionRuntime.js'
export {
  continueReply,
  editMessage,
  regenerateReply,
  retryReplyCardAi,
  retryUpload,
  sendMessage,
  stopReply,
} from './replyFlow.js'

const { getState: get, setState: set } = useChatStore

export const setSvgIllustration = (
  sessionId: string,
  messageId: string,
  illustration: SvgIllustration
): void => {
  withSessionInCache(sessionId, () => {
    updateSession(sessionId, (session) => ({
      ...session,
      messages: session.messages.map((message) =>
        message.id === messageId && message.role === 'assistant'
          ? { ...message, svgIllustration: illustration }
          : message
      ),
    }))
    persist(sessionId)
  })
}

/** 删除已放行图解：移除消息级 svgIllustration 字段并持久化。 */
export const clearSvgIllustration = (sessionId: string, messageId: string): void => {
  withSessionInCache(sessionId, () => {
    updateSession(sessionId, (session) => ({
      ...session,
      messages: session.messages.map((message) => {
        if (message.id !== messageId || message.role !== 'assistant') {
          return message
        }
        const next = { ...message }
        delete next.svgIllustration
        return next
      }),
    }))
    persist(sessionId)
  })
}

/** 读取本地附件原件（经 SessionPort 适配）；展示层经此入口取文件，不直连 idb。 */
export const loadStoredFile = (id: string) => sessionPort.loadFile(id)

export const initChat = (): Promise<void> => {
  if (get().ready) {
    return Promise.resolve()
  }
  if (runtime.initTask) {
    return runtime.initTask
  }
  const epoch = runtime.historyEpoch
  set({ initError: false })
  runtime.initTask = (async () => {
    try {
      const summaries = await sessionPort.loadSessionSummaries()
      if (epoch === runtime.historyEpoch) {
        set({ ready: true, sessions: sortSessions(summaries) })
      }
    } catch (error) {
      if (epoch === runtime.historyEpoch) {
        set({ initError: true })
        reportStorageError('read local sessions')(error)
      }
    } finally {
      if (epoch === runtime.historyEpoch) {
        runtime.initTask = undefined
      }
    }
  })()
  return runtime.initTask
}

/** 替换历史对话：暂存→原子替换，规则见 docs/architecture.md §2.2.2。 */
export const replaceHistory = async (
  write: () => Promise<LearningImportBatch | null | undefined>
): Promise<number> => {
  if (get().importingHistory) {
    throw new Error('History replacement is already in progress')
  }
  set({ importingHistory: true })
  try {
    for (const controller of Object.values(get().streaming)) {
      controller.abort()
    }
    // 已开始的单条删除先同步到内存，避免本次替换失败后列表残留已被删除的记录。
    await Promise.all(deletionTasks)
    runtime.historyEpoch += 1
    runtime.initTask = undefined
    sessionLoads.clear()
    await waitForIdle()
    await sessionPort.clearStaging()
    let summaries: SessionSummary[]
    try {
      const learningBatch = await write()
      // F3：保留现存卡与导入批次卡片引用的图片原件，避免替换历史时被清库误删。
      const preserveFileIds = new Set<string>(await getCardService().referencedImageFileIds())
      for (const card of learningBatch?.cards ?? []) {
        for (const img of card.images ?? []) {
          preserveFileIds.add(img.fileId)
        }
      }
      summaries = await sessionPort.commitStaging(learningBatch ?? undefined, preserveFileIds)
    } catch (error) {
      await sessionPort.clearStaging().catch(reportStorageError('clear unfinished history replacement'))
      throw error
    }
    sessionAccess.clear()
    unsavedSessions.clear()
    pendingFiles.clear()
    clearAllDrafts()
    set({
      ready: true,
      initError: false,
      sessions: sortSessions(summaries),
      sessionCache: {},
      sessionLoadErrors: {},
      sessionSaveErrors: {},
      activeId: null,
    })
    return summaries.length
  } finally {
    set({ importingHistory: false })
    retrySaveSessions()
    const { activeId, ready } = get()
    // 替换失败时恢复被取消的详情读取，原有记录继续可用。
    if (activeId !== null) {
      void ensureSessionLoaded(activeId)
    } else if (!ready) {
      void initChat()
    }
  }
}

export const newChat = () => {
  if (!get().importingHistory) {
    set({ activeId: null })
    trimSessionCache()
  }
}

export const selectSession = (id: string) => {
  if (!get().importingHistory && get().sessions.some((session) => session.id === id)) {
    touchSession(id)
    set({ activeId: id })
    void ensureSessionLoaded(id)
    trimSessionCache()
  }
}

export const renameSession = (id: string, title: string) => {
  if (get().importingHistory || deletingSessions.has(id)) {
    return
  }
  const controller = getStreamController(id)
  if (controller) {
    cancelTitleRequest(controller)
  }
  if (getSession(id)) {
    updateSession(id, (session) => ({ ...session, title }))
    persist(id)
  } else {
    set((state) => ({
      sessions: state.sessions.map((session) =>
        session.id === id ? { ...session, title } : session
      ),
    }))
    void sessionPort.renameSession(id, title).catch(reportStorageError('rename session'))
  }
}

/**
 * 删除会话；本地原件仅在没有其他会话引用时清理。远端文件不删：导入、编辑、重新生成都会复用同一个附件，
 * 同一服务端文件可能被多个会话引用，不维护引用计数。
 */
export const removeSession = (id: string): Promise<boolean> => {
  const task = removeSessionData(id).finally(() => deletionTasks.delete(task))
  deletionTasks.add(task)
  return task
}

const removeSessionData = async (id: string): Promise<boolean> => {
  if (get().importingHistory || deletingSessions.has(id)) {
    return false
  }
  const epoch = runtime.historyEpoch
  deletingSessions.add(id)
  try {
    getStreamController(id)?.abort()
    // 等本会话的流收尾，避免删除之后又被收尾保存写回来。
    await waitForIdle(id)
    if (epoch !== runtime.historyEpoch) {
      return false
    }
    // F3：被卡片引用的图片原件不计入会话级联清理，preserve 集随删会话传入。
    await sessionPort.deleteSession(id, await getCardService().referencedImageFileIds())
    // 会话删除级联：软删普通聊天衍生卡，学习域卡保留；端口内按来源隔离。
    await cascadeSessionCards(id)
    if (epoch !== runtime.historyEpoch) {
      return true
    }
    sessionLoads.delete(id)
    sessionAccess.delete(id)
    unsavedSessions.delete(id)
    pendingFiles.delete(id)
    clearDraft(id)
    set((state) => ({
      sessions: state.sessions.filter((session) => session.id !== id),
      sessionCache: Object.fromEntries(
        Object.entries(state.sessionCache).filter(([key]) => key !== id)
      ),
      sessionLoadErrors: Object.fromEntries(
        Object.entries(state.sessionLoadErrors).filter(([key]) => key !== id)
      ),
      sessionSaveErrors: Object.fromEntries(
        Object.entries(state.sessionSaveErrors).filter(([key]) => key !== id)
      ),
      activeId: state.activeId === id ? null : state.activeId,
    }))
    return true
  } catch (error) {
    reportStorageError('delete session')(error)
    return false
  } finally {
    deletingSessions.delete(id)
    // 删除失败时保留会话，并保存停止生成后的最新状态。
    if (getSession(id)) {
      if (get().importingHistory) {
        unsavedSessions.add(id)
      } else {
        persist(id)
      }
    }
  }
}

export const selectMessageVersion = (sessionId: string, messageId: string) => {
  if (get().importingHistory || deletingSessions.has(sessionId)) {
    return
  }
  if (getStreamController(sessionId)) {
    return
  }
  updateSession(sessionId, (session) => selectVersion(session, messageId))
  persist(sessionId)
}
