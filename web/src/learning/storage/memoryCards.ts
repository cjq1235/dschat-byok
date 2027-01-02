/**
 * 记忆卡片 / 学习域内存夹具：不访问 IndexedDB / localStorage / DOM，供 Node 单测直接复用；
 * 行为对齐浏览器适配（见 docs/architecture.md §2.4）。
 */

import type {
  CardBatchCommitPlan,
  CardBatchCommitResult,
  CardGroup,
  CardPort,
  CardStatus,
  FlashCard,
  LearningImportBatch,
  LearningQa,
  LearningWorkspace,
  SourceKind,
} from '../ports/cardPort.js'

interface CardFilter {
  sourceKind?: SourceKind
  orphan?: boolean
  status?: CardStatus
  includeDeleted?: boolean
}

export function createMemoryCardPort(): CardPort {
  const cards = new Map<string, FlashCard>()
  const groups = new Map<string, CardGroup>()
  const workspaces = new Map<string, LearningWorkspace>()
  const qas = new Map<string, LearningQa>()

  const matches = (card: FlashCard, filter?: CardFilter): boolean => {
    if (card.deletedAt != null && (!filter || !filter.includeDeleted)) {return false}
    if (!filter) {return true}
    if (filter.sourceKind && card.sourceKind !== filter.sourceKind) {return false}
    if (filter.orphan != null && card.orphan !== filter.orphan) {return false}
    if (filter.status && card.status !== filter.status) {return false}
    return true
  }

  return {
    async listCards(filter) {
      return [...cards.values()].filter((c) => matches(c, filter))
    },

    async getCard(id) {
      return cards.get(id)
    },

    async saveCard(card) {
      cards.set(card.id, { ...card })
    },

    async deleteCard(id) {
      const current = cards.get(id)
      if (current) {cards.set(id, { ...current, deletedAt: Date.now() })}
    },

    async restoreCard(id) {
      const current = cards.get(id)
      if (current) {cards.set(id, { ...current, deletedAt: null })}
    },

    async findByIdempotencyKey(key) {
      return [...cards.values()].find((c) => c.idempotencyKey === key)
    },

    async listGroups() {
      return [...groups.values()]
    },

    async saveGroup(group) {
      groups.set(group.id, { ...group })
    },

    async deleteGroup(id) {
      groups.delete(id)
    },

    async cardsByGroup(groupId) {
      return [...cards.values()].filter((c) => c.groupId === groupId)
    },

    async deleteCardsBySession(sessionId) {
      for (const card of cards.values()) {
        if (card.sessionId === sessionId || card.source.sessionId === sessionId) {
          cards.set(card.id, { ...card, deletedAt: Date.now() })
        }
      }
    },

    async deleteCardsByWorkspace(workspaceId) {
      for (const card of cards.values()) {
        if (card.workspaceId === workspaceId || card.source.workspaceId === workspaceId) {
          cards.set(card.id, { ...card, deletedAt: Date.now() })
        }
      }
    },

    async listCandidates() {
      return [...cards.values()].filter((c) => c.status === 'candidate' && c.deletedAt == null)
    },

    async listWorkspaces() {
      return [...workspaces.values()]
    },

    async saveWorkspace(workspace) {
      workspaces.set(workspace.id, { ...workspace })
    },

    async deleteWorkspace(id) {
      workspaces.delete(id)
    },

    async listQas(workspaceId) {
      const all = [...qas.values()]
      return workspaceId ? all.filter((q) => q.workspaceId === workspaceId) : all
    },

    async saveQa(qa) {
      qas.set(qa.id, { ...qa })
    },

    async deleteQa(workspaceId, qaId) {
      const current = qas.get(qaId)
      if (current && current.workspaceId === workspaceId) {qas.delete(qaId)}
    },

    async cardsByAnswer(replyMessageId) {
      return [...cards.values()].filter(
        (c) => c.replyMessageId === replyMessageId || c.source.replyMessageId === replyMessageId
      )
    },

    async listImageFileIds() {
      const ids = new Set<string>()
      for (const card of cards.values()) {
        for (const img of card.images ?? []) {
          ids.add(img.fileId)
        }
      }
      return ids
    },

    async commitLearningBatch(batch: LearningImportBatch) {
      const snapshot = {
        cards: new Map(cards),
        groups: new Map(groups),
        workspaces: new Map(workspaces),
        qas: new Map(qas),
      }
      const restore = () => {
        cards.clear()
        groups.clear()
        workspaces.clear()
        qas.clear()
        for (const [k, v] of snapshot.cards) {cards.set(k, v)}
        for (const [k, v] of snapshot.groups) {groups.set(k, v)}
        for (const [k, v] of snapshot.workspaces) {workspaces.set(k, v)}
        for (const [k, v] of snapshot.qas) {qas.set(k, v)}
      }
      try {
        for (const card of batch.cards) {cards.set(card.id, { ...card })}
        for (const group of batch.groups) {groups.set(group.id, { ...group })}
        for (const workspace of batch.workspaces) {workspaces.set(workspace.id, { ...workspace })}
        for (const qa of batch.qas) {qas.set(qa.id, { ...qa })}
      } catch (error) {
        restore()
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

      // 读校验（全部在写入前完成）：软删目标复核 + 幂等键零命中（含软删卡）。
      const targetConflicts: string[] = []
      const latestTargets = new Map<string, FlashCard>()
      for (const target of plan.softDeleteTargets) {
        const latest = cards.get(target.id)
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
        return { ok: false, reason: 'target_conflict', conflictCardIds: targetConflicts }
      }
      const idemConflicts: string[] = []
      for (const key of plan.expectedIdempotencyKeys) {
        for (const existing of cards.values()) {
          if (existing.idempotencyKey === key) {
            idemConflicts.push(existing.id)
          }
        }
      }
      if (idemConflicts.length) {
        return { ok: false, reason: 'idempotency_conflict', conflictCardIds: idemConflicts }
      }

      // 全部检查通过才写入；快照回滚保证任一写失败整体恢复。
      const snapshot = new Map(cards)
      try {
        for (const card of plan.cardsToPut) {
          cards.set(card.id, { ...card, createdAt: plan.committedAt, updatedAt: plan.committedAt })
        }
        for (const [id, latest] of latestTargets) {
          cards.set(id, { ...latest, deletedAt: plan.committedAt, updatedAt: plan.committedAt })
        }
      } catch (error) {
        cards.clear()
        for (const [k, v] of snapshot) {cards.set(k, v)}
        throw error
      }
      return { ok: true }
    },
  }
}
