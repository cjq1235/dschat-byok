/**
 * 记忆卡片 / 学习域内存夹具：不访问 IndexedDB / localStorage / DOM，供 Node 单测直接复用；
 * 行为对齐浏览器适配（见 docs/architecture.md §2.4）。
 */

import type {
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
  }
}
