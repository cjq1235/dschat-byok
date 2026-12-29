/**
 * 记忆卡片 / 学习域 IndexedDB 适配：把 CardPort 接口落到 v12 共享数据库。
 * 领域编排面向 CardPort；本文件仅做存储绑定，不写业务规则。
 * 既有 sessions / sessionSummaries / files / 暂存存储不在本适配范围内，读写互不影响。
 */

import { getSharedDB } from '../../services/chat/db.js'
import type {
  CardGroup,
  CardPort,
  FlashCard,
  LearningImportBatch,
  LearningQa,
  LearningWorkspace,
  SourceKind,
} from '../ports/cardPort.js'

interface CardFilter {
  sourceKind?: SourceKind
  orphan?: boolean
  status?: FlashCard['status']
  includeDeleted?: boolean
}

type CardStore = 'cards' | 'cardGroups' | 'learningWorkspaces' | 'learningQas'

/** 经 idb 数据库层索引方法读取；索引名与 schema 对齐。 */
async function indexGetAll(
  store: CardStore,
  index: string,
  query: IDBValidKey
): Promise<unknown[]> {
  const db = await getSharedDB()
  return db.getAllFromIndex(store, index as never, query as never)
}

async function indexGet(store: CardStore, index: string, query: IDBValidKey): Promise<unknown> {
  const db = await getSharedDB()
  return db.getFromIndex(store, index as never, query as never)
}

const matches = (card: FlashCard, filter?: CardFilter): boolean => {
  if (!filter) {return true}
  if (filter.sourceKind && card.sourceKind !== filter.sourceKind) {return false}
  if (filter.orphan != null && card.orphan !== filter.orphan) {return false}
  if (filter.status && card.status !== filter.status) {return false}
  if (!filter.includeDeleted && card.deletedAt != null) {return false}
  return true
}

export function createIndexedDbCardPort(): CardPort {
  return {
    async listCards(filter) {
      const db = await getSharedDB()
      const all = (await db.getAll('cards')) as FlashCard[]
      return all.filter((c) => matches(c, filter))
    },

    async getCard(id) {
      const db = await getSharedDB()
      return (await db.get('cards', id)) as FlashCard | undefined
    },

    async saveCard(card) {
      const db = await getSharedDB()
      await db.put('cards', card)
    },

    async deleteCard(id) {
      const db = await getSharedDB()
      const current = (await db.get('cards', id)) as FlashCard | undefined
      if (current) {await db.put('cards', { ...current, deletedAt: Date.now() })}
    },

    async restoreCard(id) {
      const db = await getSharedDB()
      const current = (await db.get('cards', id)) as FlashCard | undefined
      if (current) {await db.put('cards', { ...current, deletedAt: null })}
    },

    async findByIdempotencyKey(key) {
      return (await indexGet('cards', 'idempotencyKey', key)) as FlashCard | undefined
    },

    async listGroups() {
      const db = await getSharedDB()
      return (await db.getAll('cardGroups')) as CardGroup[]
    },

    async saveGroup(group) {
      const db = await getSharedDB()
      await db.put('cardGroups', group)
    },

    async deleteGroup(id) {
      const db = await getSharedDB()
      await db.delete('cardGroups', id)
    },

    async cardsByGroup(groupId) {
      return (await indexGetAll('cards', 'groupId', groupId)) as FlashCard[]
    },

    async deleteCardsBySession(sessionId) {
      const db = await getSharedDB()
      const all = (await db.getAll('cards')) as FlashCard[]
      for (const card of all) {
        if (card.sessionId === sessionId || card.source.sessionId === sessionId) {
          await db.put('cards', { ...card, deletedAt: Date.now() })
        }
      }
    },

    async deleteCardsByWorkspace(workspaceId) {
      const db = await getSharedDB()
      const all = (await db.getAll('cards')) as FlashCard[]
      for (const card of all) {
        if (card.workspaceId === workspaceId || card.source.workspaceId === workspaceId) {
          await db.put('cards', { ...card, deletedAt: Date.now() })
        }
      }
    },

    async listCandidates() {
      const candidates = (await indexGetAll('cards', 'status', 'candidate')) as FlashCard[]
      return candidates.filter((card) => card.deletedAt == null)
    },

    async listWorkspaces() {
      const db = await getSharedDB()
      return (await db.getAll('learningWorkspaces')) as LearningWorkspace[]
    },

    async saveWorkspace(workspace) {
      const db = await getSharedDB()
      await db.put('learningWorkspaces', workspace)
    },

    async deleteWorkspace(id) {
      const db = await getSharedDB()
      await db.delete('learningWorkspaces', id)
    },

    async listQas(workspaceId) {
      if (workspaceId) {
        return (await indexGetAll('learningQas', 'workspaceId', workspaceId)) as LearningQa[]
      }
      const db = await getSharedDB()
      return (await db.getAll('learningQas')) as LearningQa[]
    },

    async saveQa(qa) {
      const db = await getSharedDB()
      await db.put('learningQas', qa)
    },

    async deleteQa(workspaceId, qaId) {
      const db = await getSharedDB()
      const current = (await db.get('learningQas', qaId)) as LearningQa | undefined
      if (current && current.workspaceId === workspaceId) {
        await db.delete('learningQas', qaId)
      }
    },

    async cardsByAnswer(replyMessageId) {
      return (await indexGetAll('cards', 'replyMessageId', replyMessageId)) as FlashCard[]
    },

    async listImageFileIds() {
      const db = await getSharedDB()
      const all = (await db.getAll('cards')) as FlashCard[]
      const ids = new Set<string>()
      for (const card of all) {
        for (const img of card.images ?? []) {
          ids.add(img.fileId)
        }
      }
      return ids
    },

    async commitLearningBatch(batch: LearningImportBatch) {
      const db = await getSharedDB()
      const tx = db.transaction(['cards', 'cardGroups', 'learningWorkspaces', 'learningQas'], 'readwrite')
      try {
        await Promise.all([
          ...batch.cards.map((card) => tx.objectStore('cards').put(card)),
          ...batch.groups.map((group) => tx.objectStore('cardGroups').put(group)),
          ...batch.workspaces.map((workspace) => tx.objectStore('learningWorkspaces').put(workspace)),
          ...batch.qas.map((qa) => tx.objectStore('learningQas').put(qa)),
          tx.done,
        ])
      } catch (error) {
        // 同步错误不会让事务自动回滚，显式中止，避免主存储留下半套记录。
        tx.abort()
        throw error
      }
    },
  }
}
