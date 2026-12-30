import { openDB, type DBSchema, type IDBPDatabase } from 'idb'
import type { StoredFile } from '../storage/ports.js'
import { toSessionSummary, type Session, type SessionSummary } from './types.js'
import type {
  CardGroup,
  FlashCard,
  LearningImportBatch,
  LearningQa,
  LearningWorkspace,
} from '../../learning/ports/cardPort.js'

/** IndexedDB 存储结构版本；新增或调整存储、索引时递增。11 → 12：新增卡片 / 组 / 学习域记录存储。 */
const DB_VERSION = 12


/** 文件引用留在摘要中，删除会话时通过索引判断原件是否仍被引用。 */
type StoredSessionSummary = SessionSummary & { fileIds: string[] }

interface ChatDB extends DBSchema {
  /** 当前使用的会话，界面读写都在这里 */
  sessions: { key: string; value: Session }
  sessionSummaries: {
    key: string
    value: StoredSessionSummary
    indexes: { fileIds: string }
  }
  /** 当前使用的文件原件 */
  files: { key: string; value: StoredFile }
  /**
   * 历史导入的暂存：导入过程中会话与原件只写入这两个存储，`sessions` / `files` 保持不变；
   * 全部校验通过后在一个事务中替换正式数据并清空暂存，失败时只清空暂存。
   */
  sessionsStaging: { key: string; value: Session }
  filesStaging: { key: string; value: StoredFile }
  /** 记忆卡片：普通聊天卡与学习域卡共用同一存储，按 sourceKind 区分。 */
  cards: {
    key: string
    value: FlashCard
    indexes: {
      sourceKind: string
      groupId: string
      due: number
      status: string
      deletedAt: number
      orphan: string
      replyMessageId: string
      workspaceId: string
      idempotencyKey: string
    }
  }
  /** 卡组：模式 A 连续卡组 / 模式 B 小子组。 */
  cardGroups: {
    key: string
    value: CardGroup
    indexes: {
      sourceKind: string
      sealed: string
      state: string
      workspaceId: string
      sessionId: string
    }
  }
  /** 学习工作区记录。 */
  learningWorkspaces: {
    key: string
    value: LearningWorkspace
    indexes: { archived: string; deletedAt: number }
  }
  /** 学习域问答版本记录。 */
  learningQas: {
    key: string
    value: LearningQa
    indexes: { workspaceId: string; replyMessageId: string }
  }
}

let dbPromise: Promise<IDBPDatabase<ChatDB>> | null = null

const storedSummary = (session: Session): StoredSessionSummary => ({
  ...toSessionSummary(session),
  fileIds: [
    ...new Set(
      session.messages.flatMap((message) =>
        message.role === 'user' ? message.files.map((file) => file.id) : []
      )
    ),
  ],
})

const abortTransaction = (tx: { abort(): void }) => {
  try {
    tx.abort()
  } catch {
    // 事务已因请求失败中止。
  }
}

// 每个操作拿到连接后立即创建事务；IndexedDB 按创建顺序执行范围重叠的事务，读取总能看到之前发起的写入。
const getDB = () =>
  (dbPromise ??= openDB<ChatDB>('chat-demo', DB_VERSION, {
    upgrade(db, _oldVersion, _newVersion, tx) {
      // 初始化当前格式需要的存储与索引，不迁移旧消息。
      for (const name of ['sessions', 'files', 'sessionsStaging', 'filesStaging'] as const) {
        if (!db.objectStoreNames.contains(name)) {
          db.createObjectStore(name, { keyPath: 'id' })
        }
      }
      const summaries = db.objectStoreNames.contains('sessionSummaries')
        ? tx.objectStore('sessionSummaries')
        : db.createObjectStore('sessionSummaries', { keyPath: 'id' })
      if (!summaries.indexNames.contains('fileIds')) {
        summaries.createIndex('fileIds', 'fileIds', { multiEntry: true })
      }

      // v12：卡片 / 组 / 学习域记录存储；仅补缺存储与索引，不动既有 sessions/files 数据。
      const ensureStore = (
        name: 'cards' | 'cardGroups' | 'learningWorkspaces' | 'learningQas',
        indexes: string[]
      ) => {
        const store = db.objectStoreNames.contains(name)
          ? tx.objectStore(name as 'cards')
          : db.createObjectStore(name as 'cards', { keyPath: 'id' })
        for (const index of indexes) {
          if (!store.indexNames.contains(index as never)) {
            store.createIndex(index as never, index)
          }
        }
      }
      ensureStore('cards', ['sourceKind', 'groupId', 'due', 'status', 'deletedAt', 'orphan', 'replyMessageId', 'workspaceId', 'idempotencyKey'])
      ensureStore('cardGroups', ['sourceKind', 'sealed', 'state', 'workspaceId', 'sessionId'])
      ensureStore('learningWorkspaces', ['archived', 'deletedAt'])
      ensureStore('learningQas', ['workspaceId', 'replyMessageId'])
    },
  }).catch((error: unknown) => {
    // 打开失败后允许界面重试，避免一直复用已拒绝的 Promise。
    dbPromise = null
    throw error
  }))

/** 共享 DB 连接访问器：供卡片 / 学习域存储适配复用同一 IndexedDB 连接。 */
export const getSharedDB = (): Promise<IDBPDatabase<ChatDB>> => getDB()

export const loadSessionSummaries = async (): Promise<SessionSummary[]> =>
  (await (await getDB()).getAll('sessionSummaries')).map(toSessionSummary)

export const loadSession = async (id: string): Promise<Session | undefined> =>
  (await getDB()).get('sessions', id)

export const saveSession = async (session: Session, files: StoredFile[] = []): Promise<void> => {
  const summary = storedSummary(session)
  const tx = (await getDB()).transaction(['sessions', 'sessionSummaries', 'files'], 'readwrite')
  await Promise.all([
    (async () => {
      try {
        for (const file of files) {
          await tx.objectStore('files').put(file)
        }
        await tx.objectStore('sessions').put(session)
        await tx.objectStore('sessionSummaries').put(summary)
      } catch (error) {
        abortTransaction(tx)
        throw error
      }
    })(),
    tx.done,
  ])
}

/** 未打开的会话也可重命名，只读取该会话，原子更新详情和列表。 */
export const renameSession = async (id: string, title: string): Promise<void> => {
  const tx = (await getDB()).transaction(['sessions', 'sessionSummaries'], 'readwrite')
  await Promise.all([
    (async () => {
      try {
        const sessions = tx.objectStore('sessions')
        const session = await sessions.get(id)
        if (session) {
          session.title = title
          await sessions.put(session)
          await tx.objectStore('sessionSummaries').put(storedSummary(session))
        }
      } catch (error) {
        abortTransaction(tx)
        throw error
      }
    })(),
    tx.done,
  ])
}

/** 删除会话，仅清理已无会话引用的本地原件；preserveFileIds 中的原件（卡片引用）保留。远端文件不删。 */
export const deleteSession = async (
  sessionId: string,
  preserveFileIds?: ReadonlySet<string>
): Promise<void> => {
  const tx = (await getDB()).transaction(['sessions', 'sessionSummaries', 'files'], 'readwrite')
  await Promise.all([
    (async () => {
      try {
        const summaries = tx.objectStore('sessionSummaries')
        const summary = await summaries.get(sessionId)
        await tx.objectStore('sessions').delete(sessionId)
        await summaries.delete(sessionId)
        for (const id of summary?.fileIds ?? []) {
          const unreferenced = (await summaries.index('fileIds').count(id)) === 0
          if (unreferenced && !preserveFileIds?.has(id)) {
            await tx.objectStore('files').delete(id)
          }
        }
      } catch (error) {
        abortTransaction(tx)
        throw error
      }
    })(),
    tx.done,
  ])
}

const putFiles = async (store: 'files' | 'filesStaging', files: StoredFile[]) => {
  if (!files.length) {
    return
  }
  const tx = (await getDB()).transaction(store, 'readwrite')
  await Promise.all([...files.map((file) => tx.store.put(file)), tx.done])
}

export const saveFiles = (files: StoredFile[]): Promise<void> => putFiles('files', files)

export const loadFile = async (id: string): Promise<Blob | undefined> =>
  (await (await getDB()).get('files', id))?.blob

/** 清空导入暂存：开始导入前清除上次中断（如关闭页面）遗留的数据，导入失败后清除本次写入。 */
export const clearStaging = async (): Promise<void> => {
  const tx = (await getDB()).transaction(['sessionsStaging', 'filesStaging'], 'readwrite')
  await Promise.all([
    tx.objectStore('sessionsStaging').clear(),
    tx.objectStore('filesStaging').clear(),
    tx.done,
  ])
}

export const addStagingSessions = async (sessions: Session[]): Promise<void> => {
  if (!sessions.length) {
    return
  }
  const tx = (await getDB()).transaction('sessionsStaging', 'readwrite')
  await Promise.all([...sessions.map((session) => tx.store.add(session)), tx.done])
}

export const saveStagingFiles = (files: StoredFile[]): Promise<void> =>
  putFiles('filesStaging', files)

/** 回填 MIME，保留归档中的 isImage 标识。 */
export const updateStagingFileTypes = async (
  types: ReadonlyMap<string, string>,
  sessionIds: ReadonlySet<string>
): Promise<void> => {
  if (sessionIds.size === 0) {
    return
  }
  const tx = (await getDB()).transaction('sessionsStaging', 'readwrite')
  await Promise.all([
    (async () => {
      try {
        for (const id of sessionIds) {
          const session = await tx.store.get(id)
          if (!session) {
            continue
          }
          let changed = false
          for (const message of session.messages) {
            if (message.role !== 'user') {
              continue
            }
            for (const file of message.files) {
              const type = types.get(file.id) ?? ''
              if (file.mimeType !== type) {
                file.mimeType = type
                changed = true
              }
            }
          }
          if (changed) {
            await tx.store.put(session)
          }
        }
      } catch (error) {
        abortTransaction(tx)
        throw error
      }
    })(),
    tx.done,
  ])
}

/**
 * 导入完成后用暂存替换正式数据：同一事务中替换会话、摘要和原件，并清空暂存；
 * 可选学习批次（卡片 / 组 / 工作区 / QA）并入同一事务提交，会话与学习记录同生共死。
 * 逐条游标复制，同一时间只读取一条记录；事务失败时整体回滚，正式数据不变。
 */
export const commitStaging = async (
  learningBatch?: LearningImportBatch,
  preserveFileIds?: ReadonlySet<string>
): Promise<SessionSummary[]> => {
  const summaries: SessionSummary[] = []
  const tx = (await getDB()).transaction(
    [
      'sessions',
      'sessionSummaries',
      'files',
      'sessionsStaging',
      'filesStaging',
      'cards',
      'cardGroups',
      'learningWorkspaces',
      'learningQas',
    ],
    'readwrite'
  )
  const learningWrites = learningBatch
    ? Promise.all([
        ...learningBatch.cards.map((card) => tx.objectStore('cards').put(card)),
        ...learningBatch.groups.map((group) => tx.objectStore('cardGroups').put(group)),
        ...learningBatch.workspaces.map((workspace) =>
          tx.objectStore('learningWorkspaces').put(workspace)
        ),
        ...learningBatch.qas.map((qa) => tx.objectStore('learningQas').put(qa)),
      ])
    : Promise.resolve()
  const moveSessions = async () => {
    try {
      const target = tx.objectStore('sessions')
      await target.clear()
      await tx.objectStore('sessionSummaries').clear()
      for (
        let cursor = await tx.objectStore('sessionsStaging').openCursor();
        cursor;
        cursor = await cursor.continue()
      ) {
        await target.put(cursor.value)
        const summary = storedSummary(cursor.value as Session)
        await tx.objectStore('sessionSummaries').put(summary)
        summaries.push(toSessionSummary(summary))
      }
      await tx.objectStore('sessionsStaging').clear()
    } catch (error) {
      // 同步抛出的错误不会让事务自动回滚，需显式中止，避免只提交清空和部分移入。
      abortTransaction(tx)
      throw error
    }
  }
  const moveFiles = async () => {
    try {
      const target = tx.objectStore('files')
      // F3：清库前读出被卡片引用、仍存在的旧原件，清库后回写；暂存原件随后并入并同 id 覆盖。
      const preserved: StoredFile[] = []
      if (preserveFileIds && preserveFileIds.size > 0) {
        for (
          let cursor = await tx.objectStore('files').openCursor();
          cursor;
          cursor = await cursor.continue()
        ) {
          const value = cursor.value as StoredFile
          if (preserveFileIds.has(value.id)) {
            preserved.push(value)
          }
        }
      }
      await target.clear()
      for (const file of preserved) {
        await target.put(file)
      }
      for (
        let cursor = await tx.objectStore('filesStaging').openCursor();
        cursor;
        cursor = await cursor.continue()
      ) {
        await target.put(cursor.value)
      }
      await tx.objectStore('filesStaging').clear()
    } catch (error) {
      abortTransaction(tx)
      throw error
    }
  }
  try {
    await Promise.all([moveSessions(), moveFiles(), learningWrites, tx.done])
  } catch (error) {
    abortTransaction(tx)
    throw error
  }
  // 直接返回本次提交的列表，调用方无需在替换成功后再发起可能失败的读取。
  return summaries
}

/** 本地存储失败不打断对话，只在控制台留痕 */
export const reportStorageError = (action: string) => (error: unknown) => {
  // eslint-disable-next-line no-console
  console.error(`[storage] ${action} failed`, error)
}
