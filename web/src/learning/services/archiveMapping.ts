/**
 * 归档 v4 学习域映射（方案 §10.5 / §10.6 / §11.3）。纯函数 + 类型；不读 ZIP、不碰事务。
 *
 * 本阶段只落地映射规则与导入合并口径；运行时格式版本号、暂存事务接线留增量二。
 *  - v3 归档无学习域分区：读取时 learning 数据为空，不报错、不臆造；
 *  - 导入幂等：同幂等键卡片保留本机复习进度，只补本机缺失的内容字段，不覆盖调度状态。
 */

import type {
  CardGroup,
  FlashCard,
  LearningQa,
  LearningWorkspace,
} from '../ports/cardPort.js'

/** 学习域分区对应的归档格式版本（运行时 chat 归档版本仍由 history/format.ts 管理）。 */
export const LEARNING_ARCHIVE_FORMAT_VERSION = 4

/** v4 ZIP 中学习域条目名（与会话分区并列，互不覆盖）。 */
export const LEARNING_PATHS = {
  workspaces: 'learning_workspaces.json',
  qas: 'learning_qas.json',
  groups: 'learning_groups.json',
  cards: 'learning_cards.json',
} as const

/** v4 归档内学习域分区载荷。 */
export interface ArchiveLearning {
  workspaces: LearningWorkspace[]
  qas: LearningQa[]
  groups: CardGroup[]
  cards: FlashCard[]
}

/** 判断归档是否为 v3（旧版，无学习域分区）。 */
export function isV3Archive(exportFormatVersion: number | undefined): boolean {
  return typeof exportFormatVersion === 'number' && exportFormatVersion <= 3
}

/** 归档序列化：直接取当前实体快照（导出不含账号 / 密钥 / 请求头）。 */
export function toArchiveLearning(parts: {
  workspaces: LearningWorkspace[]
  qas: LearningQa[]
  groups: CardGroup[]
  cards: FlashCard[]
}): ArchiveLearning {
  return {
    workspaces: parts.workspaces,
    qas: parts.qas,
    groups: parts.groups,
    cards: parts.cards,
  }
}

const isObject = (v: unknown): v is Record<string, unknown> =>
  v !== null && typeof v === 'object' && !Array.isArray(v)
const asString = (v: unknown): string => (typeof v === 'string' ? v : '')

/** 宽松校验：丢弃未知 / 结构损坏的记录，能识别的字段归一化。校验细节随增量二收紧。 */
export function fromArchiveLearning(raw: unknown): ArchiveLearning {
  const empty: ArchiveLearning = { workspaces: [], qas: [], groups: [], cards: [] }
  if (!isObject(raw)) {return empty}
  const list = (key: string): unknown[] =>
    Array.isArray(raw[key]) ? (raw[key] as unknown[]) : []
  return {
    workspaces: list('workspaces').filter(isObject) as unknown as LearningWorkspace[],
    qas: list('qas').filter(isObject) as unknown as LearningQa[],
    groups: list('groups').filter(isObject) as unknown as CardGroup[],
    cards: list('cards')
      .filter((c) => isObject(c) && asString(c.id))
      .map((c) => c as unknown as FlashCard),
  }
}

export type MergeAction = 'kept' | 'merged' | 'inserted'

export interface MergeResult {
  card: FlashCard
  action: MergeAction
}

/**
 * 导入合并：同幂等键视为同一卡片。
 *  - 本机无记录：插入 incoming；
 *  - 本机已有：保留本机调度字段（进度 / 难度 / 到期 / 历史），只补本机为空的内容字段；
 *  - 内容也无缺失：kept。
 */
export function mergeImportedCard(existing: FlashCard | undefined, incoming: FlashCard): MergeResult {
  if (!existing) {
    return { card: incoming, action: 'inserted' }
  }

  let changed = false
  const merged = { ...existing } as unknown as Record<string, unknown>

  const isEmpty = (value: unknown): boolean =>
    value == null ||
    (typeof value === 'string' && value === '') ||
    (Array.isArray(value) && value.length === 0)

  // 调度状态以本机为准，显式不覆盖：status / interval / ease / due / reps / lapses / lastRating / history。
  const contentFields: (keyof FlashCard)[] = [
    'front', 'backText', 'backBlocks', 'cloze', 'tags', 'snapshot', 'source',
    'kind', 'groupId', 'seq', 'sourceKind', 'orphan',
  ]
  for (const field of contentFields) {
    const local = existing[field]
    const remote = incoming[field]
    if (isEmpty(local) && !isEmpty(remote)) {
      merged[field] = remote
      changed = true
    }
  }

  return { card: merged as unknown as FlashCard, action: changed ? 'merged' : 'kept' }
}
