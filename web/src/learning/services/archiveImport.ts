/**
 * 学习域 / 卡片归档导入合并（方案 §10.4 / §10.5 / TD-029）。
 *
 * 两阶段 + 单批事务：
 *  - 阶段一（规划 / 校验，只读）：读本机快照，按幂等键合并，校验每条记录；任一不合法直接抛错，不写主存储；
 *  - 阶段二（提交）：经 CardPort.commitLearningBatch 单批原子写入；中途失败整体回滚，主存储不留半套卡片。
 *
 * 跨域口径：规划结果可连同会话暂存一并交给会话提交事务（见 history/importArchive 与 db.commitStaging），
 * 会话记录与学习记录在同一 IndexedDB 事务提交；独立调用方仍走本模块的单批提交。
 *
 * 同幂等键视为同一卡：本机调度进度以本机为准不覆盖，仅补本机缺失的内容字段；
 * 非卡记录（组 / 工作区 / QA）仅在本机缺失时补齐，不覆盖本机已有记录。
 */

import type {
  CardGroup,
  CardPort,
  FlashCard,
  LearningImportBatch,
  LearningQa,
  LearningWorkspace,
} from '../ports/cardPort.js'
import { fromArchiveLearning, mergeImportedCard } from './archiveMapping.js'

export interface ImportSummary {
  cardsInserted: number
  cardsMerged: number
  cardsKept: number
  groups: number
  workspaces: number
  qas: number
}

const requireId = (record: { id?: string }, label: string): void => {
  if (!record.id) {
    throw new Error(`learning_import_invalid_record: ${label} 缺少 id`)
  }
}

const validateCard = (card: FlashCard): void => {
  requireId(card, 'card')
  if (!card.idempotencyKey) {
    throw new Error('learning_import_invalid_record: card 缺少 idempotencyKey')
  }
  if (card.sourceKind !== 'chat' && card.sourceKind !== 'learning') {
    throw new Error('learning_import_invalid_record: card sourceKind 非法')
  }
}

export interface PlannedLearningArchive {
  batch: LearningImportBatch
  summary: ImportSummary
}

/** 阶段一：只读规划 + 校验 + 合并，不写主存储；返回待提交批次与计数。 */
export async function planLearningArchive(
  port: CardPort,
  raw: unknown
): Promise<PlannedLearningArchive> {
  const data = fromArchiveLearning(raw)

  const existingCards = await port.listCards({ includeDeleted: true })
  const byKey = new Map(existingCards.map((c) => [c.idempotencyKey, c]))
  const byId = new Map(existingCards.map((c) => [c.id, c]))

  const batchCards: FlashCard[] = []
  let cardsInserted = 0
  let cardsMerged = 0
  let cardsKept = 0

  for (const incoming of data.cards) {
    const existing = byKey.get(incoming.idempotencyKey) ?? byId.get(incoming.id)
    const { card, action } = mergeImportedCard(existing, incoming)
    validateCard(card)
    batchCards.push(card)
    if (action === 'inserted') {
      cardsInserted += 1
    } else if (action === 'merged') {
      cardsMerged += 1
    } else {
      cardsKept += 1
    }
  }

  const existingGroups = await port.listGroups()
  const batchGroups: CardGroup[] = []
  for (const group of data.groups) {
    requireId(group, 'group')
    if (!existingGroups.some((g) => g.id === group.id)) {
      batchGroups.push(group)
    }
  }

  const existingWorkspaces = await port.listWorkspaces()
  const batchWorkspaces: LearningWorkspace[] = []
  for (const workspace of data.workspaces) {
    requireId(workspace, 'workspace')
    if (!existingWorkspaces.some((w) => w.id === workspace.id)) {
      batchWorkspaces.push(workspace)
    }
  }

  const existingQas = await port.listQas()
  const batchQas: LearningQa[] = []
  for (const qa of data.qas) {
    requireId(qa, 'qa')
    if (!qa.workspaceId) {
      throw new Error('learning_import_invalid_record: qa 缺少 workspaceId')
    }
    if (!existingQas.some((item) => item.id === qa.id)) {
      batchQas.push(qa)
    }
  }

  const batch: LearningImportBatch = {
    cards: batchCards,
    groups: batchGroups,
    workspaces: batchWorkspaces,
    qas: batchQas,
  }
  return {
    batch,
    summary: {
      cardsInserted,
      cardsMerged,
      cardsKept,
      groups: batchGroups.length,
      workspaces: batchWorkspaces.length,
      qas: batchQas.length,
    },
  }
}

/** 合并归档学习域数据；raw 为归档内 learning 分区聚合对象（v3 包传空）。 */
export async function mergeLearningArchive(port: CardPort, raw: unknown): Promise<ImportSummary> {
  const { batch, summary } = await planLearningArchive(port, raw)
  // 阶段二：单批原子提交；失败由端口实现整体回滚。
  await port.commitLearningBatch(batch)
  return summary
}
