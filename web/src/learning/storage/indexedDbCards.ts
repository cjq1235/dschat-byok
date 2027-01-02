/**
 * 记忆卡片 / 学习域 IndexedDB 适配：把 CardPort 接口落到 v12 共享数据库。
 * 领域编排面向 CardPort；本文件仅做存储绑定，不写业务规则。
 * 既有 sessions / sessionSummaries / files / 暂存存储不在本适配范围内，读写互不影响。
 */

import { getSharedDB } from '../../services/storage/appDb.js'
import type {
  CardBatchCommitPlan,
  CardBatchCommitResult,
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

    async commitCardBatch(plan: CardBatchCommitPlan): Promise<CardBatchCommitResult> {
      // 计划形状校验：参数级错误直接抛出（不开写路径），保证零写入。
      if (plan.expectedIdempotencyKeys.length !== plan.cardsToPut.length) {
        throw new Error('commitCardBatch: expectedIdempotencyKeys 与 cardsToPut 数量不一致')
      }
      const batchKeys = new Set<string>()
      const putIds = new Set<string>()
      for (let i = 0; i < plan.cardsToPut.length; i++) {
        const card = plan.cardsToPut[i]
        if (plan.expectedIdempotencyKeys[i] !== card.idempotencyKey) {
          throw new Error('commitCardBatch: expectedIdempotencyKeys 与卡片键不一致')
        }
        if (batchKeys.has(card.idempotencyKey) || putIds.has(card.id)) {
          throw new Error('commitCardBatch: 批内重复 id / idempotencyKey')
        }
        batchKeys.add(card.idempotencyKey)
        putIds.add(card.id)
      }
      const deleteIds = new Set<string>()
      for (const target of plan.softDeleteTargets) {
        if (deleteIds.has(target.id) || putIds.has(target.id)) {
          throw new Error('commitCardBatch: 软删目标重复或与新卡 ID 重叠')
        }
        deleteIds.add(target.id)
      }

      const db = await getSharedDB()
      const tx = db.transaction('cards', 'readwrite')
      const store = tx.objectStore('cards')
      const abortAndSettle = async () => {
        try {
          tx.abort()
        } catch {
          // 事务已中止。
        }
        // 等待 tx.done 落定（abort 后必然 reject），避免未处理拒绝。
        await tx.done.then(
          () => undefined,
          () => undefined
        )
      }
      try {
        // 读校验全部在任何 put 之前完成（同一事务内）。
        const targetConflicts: string[] = []
        const latestTargets = new Map<string, FlashCard>()
        for (const target of plan.softDeleteTargets) {
          const latest = (await store.get(target.id)) as FlashCard | undefined
          if (
            !latest ||
            latest.deletedAt != null ||
            latest.updatedAt !== target.expectedUpdatedAt ||
            latest.groupId != null ||
            latest.sourceKind !== 'chat' ||
            latest.status === 'candidate'
          ) {
            targetConflicts.push(target.id)
          } else {
            latestTargets.set(target.id, latest)
          }
        }
        if (targetConflicts.length) {
          await abortAndSettle()
          return { ok: false, reason: 'target_conflict', conflictCardIds: targetConflicts }
        }
        const idemConflicts: string[] = []
        for (const key of plan.expectedIdempotencyKeys) {
          const hits = (await store.index('idempotencyKey').getAll(key)) as FlashCard[]
          for (const hit of hits) {
            idemConflicts.push(hit.id)
          }
        }
        if (idemConflicts.length) {
          await abortAndSettle()
          return { ok: false, reason: 'idempotency_conflict', conflictCardIds: idemConflicts }
        }
        for (const card of plan.cardsToPut) {
          await store.put({ ...card, createdAt: plan.committedAt, updatedAt: plan.committedAt })
        }
        for (const latest of latestTargets.values()) {
          // 用事务内刚读到的最新对象写回，只改 deletedAt/updatedAt，避免覆盖并发字段更新。
          await store.put({ ...latest, deletedAt: plan.committedAt, updatedAt: plan.committedAt })
        }
        await tx.done
        return { ok: true }
      } catch (error) {
        await abortAndSettle()
        throw error
      }
    },
  }
}
