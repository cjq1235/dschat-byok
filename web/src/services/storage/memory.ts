import type { Session, SessionSummary } from '../chat/types.js'
import type { KvPort, SessionPort } from './ports.js'
/**
 * 内存夹具实现：不访问 localStorage / IndexedDB / DOM，供 Node 单测直接复用。
 * 行为对齐浏览器适配：会话与附件按 id 隔离；暂存区在 commit 时整体替换正式数据。
 */
export function createMemoryKv(): KvPort {
  const map = new Map<string, string>()
  return {
    getItem: (key) => (map.has(key) ? (map.get(key) as string) : null),
    setItem: (key, value) => {
      map.set(key, String(value))
    },
    removeItem: (key) => {
      map.delete(key)
    },
  }
}

const summaryOf = (session: Session): SessionSummary => ({
  id: session.id,
  title: session.title,
  createdAt: session.createdAt,
  updatedAt: session.updatedAt,
})

export function createMemorySessionPort(): SessionPort {
  const sessions = new Map<string, Session>()
  const files = new Map<string, Blob>()
  const stagingSessions = new Map<string, Session>()
  const stagingFiles = new Map<string, Blob>()
  const byUpdatedAtDesc = (list: SessionSummary[]) =>
    [...list].sort((a, b) => b.updatedAt - a.updatedAt)

  return {
    async loadSessionSummaries() {
      return byUpdatedAtDesc([...sessions.values()].map(summaryOf))
    },
    async loadSession(id) {
      return sessions.get(id)
    },
    async saveSession(session, filesToSave = []) {
      sessions.set(session.id, session)
      for (const file of filesToSave) {
        files.set(file.id, file.blob)
      }
    },
    async renameSession(id, title) {
      const current = sessions.get(id)
      if (current) {
        sessions.set(id, { ...current, title })
      }
    },
    async deleteSession(id) {
      sessions.delete(id)
    },
    async loadFile(id) {
      return files.get(id)
    },
    async clearStaging() {
      stagingSessions.clear()
      stagingFiles.clear()
    },
    async addStagingSessions(list) {
      for (const session of list) {
        stagingSessions.set(session.id, session)
      }
    },
    async saveStagingFiles(list) {
      for (const file of list) {
        stagingFiles.set(file.id, file.blob)
      }
    },
    async updateStagingFileTypes(types, sessionIds) {
      for (const session of stagingSessions.values()) {
        if (!sessionIds.has(session.id)) {
          continue
        }
        for (const message of session.messages) {
          if (message.role !== 'user') {
            continue
          }
          for (const file of message.files) {
            const mime = types.get(file.id)
            if (mime !== undefined) {
              file.mimeType = mime
            }
          }
        }
      }
    },
    // 内存夹具中学习记录由记忆卡端口单独持有；学习写入走 cardPort.commitLearningBatch。
    async commitStaging() {
      sessions.clear()
      files.clear()
      for (const session of stagingSessions.values()) {
        sessions.set(session.id, session)
      }
      for (const [id, blob] of stagingFiles) {
        files.set(id, blob)
      }
      const summaries = byUpdatedAtDesc([...sessions.values()].map(summaryOf))
      stagingSessions.clear()
      stagingFiles.clear()
      return summaries
    },
  }
}

