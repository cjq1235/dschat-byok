/**
 * 全局记忆卡片 / 学习工作域端口与实体模型（ADR-004/008）；来源锚点二分与幂等键规则见 docs/decisions.md。
 */

/** 来源锚点二分：普通聊天 / 学习工作区。 */
export type SourceKind = 'chat' | 'learning'

/** 单会话事前覆盖策略；inherit 跟随全局默认策略。 */
export type Strategy = 'inherit' | 'off' | 'manual' | 'semi-auto' | 'auto'

/** 三卡型：问答 / 挖空 / 图卡。 */
export type CardKind = 'qa' | 'cloze' | 'diagram'

/** 卡片调度状态；candidate 为半自动待确认候选，不进复习队列。 */
export type CardStatus = 'new' | 'learning' | 'review' | 'suspended' | 'candidate'

/** 模式 A 卡组状态机状态。 */
export type GroupState =
  | 'building'
  | 'reviewing'
  | 'passed'
  | 'failed'
  | 'suspended'
  | 'archived'

/** 卡组形态：A 连续卡组（整组回顾）/ B 拆分独立卡。 */
export type GroupMode = 'A' | 'B'

/** 四档评分。 */
export type Rating = 'again' | 'hard' | 'good' | 'easy'

/** 背景补充引用片段（非全文）。 */
export interface SourceQuote {
  messageId: string
  role: 'user' | 'assistant'
  excerpt: string
}

/** 挖空槽位。 */
export interface ClozeSlot {
  key: string
  answer: string
  hint: string
}

/** 挖空卡槽位集合；cloze 卡片的可复习空位状态。 */
export interface ClozeState {
  slots: ClozeSlot[]
}

/** 卡片快照的图片引用（F3，方案 D5 引用式）：fileId 指向会话附件原件，卡片不复制二进制。 */
export interface CardImageRef {
  fileId: string
  name: string
  mime: string
}

/**
 * 卡片背面块快照。服务端工具调用 / 结果块不落卡面；
 * 文本 / 思考 / 视图块在成卡时冻结为可复习快照。
 */
export type BlockSnapshot =
  | { type: 'text'; text: string; citations?: unknown[] }
  | { type: 'thinking'; thinking: string }
  | {
      type: 'view'
      kind: string
      title?: string
      alt?: string
      src?: string
      svg?: string
    }

/** 卡片可溯源的网页来源：引用 / 搜索 / 链接阅读结果的轻量快照。 */
export interface CardWebSource {
  kind: 'citation' | 'search' | 'read_url'
  url: string
  title: string
  excerpt?: string
}

/** 来源锚点：普通聊天引用 / 学习域版本记录，统一到 CardPort。 */
export interface CardSourceRef {
  kind: SourceKind
  // —— 普通聊天（kind='chat'）——
  sessionId?: string
  questionMessageId?: string
  replyMessageId?: string
  /** 可见分支路径上的消息 ID 序列，溯源用。 */
  branchPath?: string[]
  // —— 学习域（kind='learning'）——
  workspaceId?: string
  /** 学习域 LearningQa 版本记录 ID（自持标识，非聊天消息 ID）。 */
  qaRecordId?: string
  // —— 公共溯源 ——
  sourceHash: string
  sourceRefs: SourceQuote[]
  webSources?: CardWebSource[]
  capturedAt: number
}

/** 记忆卡片实体。成卡瞬间冻结 front/backText/backBlocks/snapshot，后续消息编辑不回写。 */
export interface FlashCard {
  id: string
  source: CardSourceRef
  /** 模式 A 卡组；模式 B 为 null。 */
  groupId: string | null
  /** 组内顺序（按聊天 / 问答时序）。 */
  seq: number

  kind: CardKind
  front: string
  backText: string
  backBlocks: BlockSnapshot[]
  cloze: ClozeState
  tags: string[]
  snapshot: { front: string; backText: string }

  // —— 调度（candidate 状态不下发调度值）——
  status: CardStatus
  interval: number
  ease: number
  due: number
  reps: number
  lapses: number
  lastRating: Rating | null
  history: { at: number; rating: Rating; interval: number; due: number }[]

  // —— 幂等 / 生命周期 ——
  idempotencyKey: string
  createdAt: number
  updatedAt: number
  /** 软删标记；null 表示未删除。 */
  deletedAt: number | null
  /** 来源失效标记（来源会话 / 记录不存在或版本路径已切换）。 */
  orphan: boolean

  // —— 扁平化索引字段（审核 N4：source.kind 同步落 sourceKind，避免索引 keypath 取嵌套字段）——
  sourceKind: SourceKind
  workspaceId?: string
  sessionId?: string
  replyMessageId?: string

  /** 成卡时快照的问题侧图片引用（F3）；旧卡无此字段 = 无图。 */
  images?: CardImageRef[]

  /** 最近一次手动内容编辑时间（front/backText/tags 实际变化时写入）；会话成卡保护判定用。 */
  manualEditedAt?: number
  /** 会话成卡 replace-old 审计字段：本卡替换（软删）了哪张旧卡；create-only 不写。 */
  replacesCardId?: string
  /** 会话成卡审计字段：derived-from-old 候选实际在本会话派生时记录会话 ID。 */
  derivedInSessionId?: string
}

/** `commitCardBatch` 软删目标：事务内按主键复核 updatedAt 防并发覆盖。 */
export interface CardBatchSoftDeleteTarget {
  id: string
  expectedUpdatedAt: number
}

/** `commitCardBatch` 提交计划：新卡写入 + 已全组校验的旧卡软删，单事务原子提交。 */
export interface CardBatchCommitPlan {
  /** 本批新卡（groupId 全为 null，idempotencyKey 已写入） */
  cardsToPut: FlashCard[]
  /** 仅已全组校验的 replace-old 目标 */
  softDeleteTargets: CardBatchSoftDeleteTarget[]
  /** 必须逐项等于 cardsToPut[i].idempotencyKey */
  expectedIdempotencyKeys: string[]
  /** 本批统一时间戳：新卡写入时间与旧卡 deletedAt/updatedAt 由端口统一使用 */
  committedAt: number
}

/** `commitCardBatch` 提交结果：成功或携带冲突卡 ID 的失败原因（供 UI 提示与上层决定回滚外的草稿状态）。 */
export type CardBatchCommitResult =
  | { ok: true }
  | {
      ok: false
      reason: 'target_conflict' | 'idempotency_conflict'
      conflictCardIds: string[]
    }

/** 卡组实体（模式 A 连续卡组 / 模式 B 小子组均可挂组）。 */
export interface CardGroup {
  id: string
  sourceKind: SourceKind
  sessionId?: string
  workspaceId?: string
  /** 组首条时间基准（96h 封口判定）。 */
  firstAt: number
  cardIds: string[]
  mode: GroupMode
  state: GroupState
  /** 96h 封口 / 手动封口。 */
  sealed: boolean
  /** 连续整组失败轮次（不自动降级为单卡调度）。 */
  failedRounds: number
  createdAt: number
  updatedAt: number
}

/** 学习路径步骤：标题、笔记、引导提问与可选来源。 */
export interface PathStep {
  title: string
  note: string
  ask: string
  src?: string
}

/** 学习工作区实体（学习域自持，与聊天 Session 无关）。 */
export interface LearningWorkspace {
  id: string
  title: string
  scope: string
  brief: string
  sources: unknown[]
  starters: string[]
  route: PathStep[]
  preparing: boolean
  createdAt: number
  updatedAt: number
  archived: boolean
  deletedAt: number | null
}

/** 学习域问答版本记录：每条 LearningQa 即一个不可变版本记录（锚点规则见 docs/decisions.md ADR-008 决策1）。 */
export interface LearningQa {
  id: string
  workspaceId: string
  /** 学习域内部会话标识，v1 缺省 'default'，非聊天 sessionId。 */
  sessionId: string
  /** 以下三个均为学习域生成的逻辑消息 / 版本标识，不引用聊天 Session/Message。 */
  questionMessageId: string
  replyMessageId: string
  /** 同工作区内上一条 LearningQa 的 replyMessageId 父锚点，首条为 null。 */
  replyParentId: string | null
  q: string
  text: string
  blocks: unknown[]
  route?: number
  status: 'connecting' | 'streaming' | 'done' | 'stopped' | 'error'
  sourceHash: string
  createdAt: number
}

/** 导入批次：同批提交，任一记录校验失败整体回滚，主存储不留半套卡片。 */
export interface LearningImportBatch {
  cards: FlashCard[]
  groups: CardGroup[]
  workspaces: LearningWorkspace[]
  qas: LearningQa[]
}

/** 卡片 / 组 / 学习域记录读写端口；领域编排面向此接口，不直连 idb / localStorage / DOM。 */
export interface CardPort {
  // —— 卡片 ——
  listCards(filter?: {
    sourceKind?: SourceKind
    orphan?: boolean
    status?: CardStatus
    includeDeleted?: boolean
  }): Promise<FlashCard[]>
  getCard(id: string): Promise<FlashCard | undefined>
  saveCard(card: FlashCard): Promise<void>
  /** 软删：回填 deletedAt，列表默认隐藏，可恢复。 */
  deleteCard(id: string): Promise<void>
  restoreCard(id: string): Promise<void>
  findByIdempotencyKey(key: string): Promise<FlashCard | undefined>

  // —— 组 ——
  listGroups(): Promise<CardGroup[]>
  saveGroup(group: CardGroup): Promise<void>
  deleteGroup(id: string): Promise<void>
  cardsByGroup(groupId: string): Promise<FlashCard[]>

  // —— 来源级联 ——
  deleteCardsBySession(sessionId: string): Promise<void>
  deleteCardsByWorkspace(workspaceId: string): Promise<void>
  listCandidates(): Promise<FlashCard[]>

  // —— 学习域记录 ——
  listWorkspaces(): Promise<LearningWorkspace[]>
  saveWorkspace(workspace: LearningWorkspace): Promise<void>
  deleteWorkspace(id: string): Promise<void>
  listQas(workspaceId?: string): Promise<LearningQa[]>
  saveQa(qa: LearningQa): Promise<void>
  deleteQa(workspaceId: string, qaId: string): Promise<void>
  cardsByAnswer(replyMessageId: string): Promise<FlashCard[]>

  /** 导入批次原子提交：内部以单个可回滚事务写入四类记录；失败时整体回滚到提交前状态。 */
  commitLearningBatch(batch: LearningImportBatch): Promise<void>

  /**
   * 会话成卡批次原子提交（必选）：单 `cards` readwrite 事务内先完成全部读校验
   * （幂等键零命中——含软删卡也算冲突、软删目标 updatedAt/groupId/status 复核），
   * 全部通过才 put 新卡并软删目标；任一失败 tx.abort() 零写入。
   */
  commitCardBatch(plan: CardBatchCommitPlan): Promise<CardBatchCommitResult>

  /** 扫全卡（含软删——软删可恢复，保守保留其图片引用）收集被引用的附件 fileId 集合。 */
  listImageFileIds(): Promise<ReadonlySet<string>>
}
