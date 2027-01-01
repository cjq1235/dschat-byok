# 会话级 AI 对话成卡（Session AI Carding）设计方案

> 状态：**设计稿，待 Owner 审核；本文档只新增设计与索引，不改产品代码。**
> 日期：2026-01-01
> 证据口径：文中代码事实均已按当前工作树核对并标注 `文件:行号`；所有未实现能力、真机/真实模型效果一律标「待验证」，不写成已通过。

## 0. Owner 原话要点与归纳

### 0.1 Owner 原话要点（逐条保留语义）

1. 「我 ai 对话成卡，微调大部分情况是——我表达在此次对话中关于什么内容我想记下来，哪些卡片想做问答，哪些卡片想拆分之类的。——并且我要能看到卡片，并且手动调整。如果我不想手动调整，我就通过 ai 对话，表达我的要求，ai 根据要求制卡」
   - 成卡单位是**一次会话/一段对话**，不是单条回复；AI 负责按自然语言要求成卡，用户保留看到卡片与手动调整的权利。
2. 「ai 对话成卡的窗口，也要设计为两个部分，一个是类似会话输入框一样在底部，一个是卡片在上部，能看到，能改动」
   - 面板形态为**上卡片、下指令输入**两段式；卡片区可见、可改。
3. 「同意：指令作用域——AI 一次返回整批新候选集 + revision 快照可回滚，不做局部 patch」
   - 每轮 AI 指令产出**完整候选集**；历史版本可回滚；不做逐字段局部 patch。
4. 「同意：手动改过的卡默认受保护，AI 指令明确点名才动」
   - 用户手动改过的卡默认不被 AI 静默改写/删除；只有指令明确指向时才允许触碰。
5. 「新旧卡按是否本次新制卡来算：仓库既有（包括之前制作的、因关联关系出现在此次制卡对话范围里的）都算旧卡；本轮新产出算新卡。覆盖关联面 = 本轮对话的所有相关内容。第一次成卡时与其他会话已做卡片重复的放旧卡区；第二次成卡时第一次的卡也变旧卡」
   - 旧卡 = 仓库中与本会话内容关联的既有卡；新卡 = 本轮新产出草稿；第二轮成卡时第一轮已入库卡也归入旧卡区。
6. 「检索过往卡片是否重复不是全量检索，标签很重要——标签自动生成产出，为更快、节省 token；标签抖动会造成部分相似卡片重复制卡（可接受），多标签只要一个命中就比对；标签数量不限，由既有标签库 + AI 按领域/内容特征判断」
   - 跨会话召回走 **tag OR 命中**，不做全量语义检索；标签由 AI 自动产出，数量不限；标签抖动导致的重复卡为可接受代价。
7. 「跨会话相关卡仍要出现（重新改卡会丢失进度，但没办法）」
   - 跨会话相关旧卡必须展示；改写旧卡会生成新卡并丢失原 SRS 进度，这是已接受代价。
8. 「手动成卡、半自动、自动成卡暂时不动、目前用的不多；会话成卡 + AI 对话微调更高效率」
   - 既有手动/半自动/自动链路不改；新链路是更高效的会话级入口。
9. 「相似内容不成卡避免多次会话聊到同一内容造成重复——另议，与 TD-033 关联」
   - 跨会话相似内容不成卡/去重是另一议题，与 TD-033 同族，本方案只登记边界不展开施工。

### 0.2 归纳后的需求模型

- **分析单元 = 会话级**：对整个 session 的可见对话内容做成卡；会话后续继续更新不改变已入库卡的锚点稳定性。
- **新卡/旧卡二分**：本轮 AI 新产出且未被旧卡覆盖的知识点 = 新卡候选；仓库中同会话精确关联卡 ∪ 跨会话 tag 命中卡 = 旧卡。
- **召回方式**：同会话 `sessionId` 精确匹配 ∪ 跨会话「任一 tag 命中即纳入」（OR）；个人库规模小，先全表扫 + 内存过滤，万级再建索引。
- **判重两层**：AI 生成时看相关旧卡摘要并遵守「已覆盖不产新卡」；前端用 front 指纹/相似度兜底。
- **输出契约**：AI 一次返回整批新候选集 + revision 快照可回滚；不做局部 patch。
- **保护规则**：手动改过的卡默认受保护，AI 指令明确点名才动。
- **UI**：上卡片可编辑审阅、下指令输入；修订日志可见 AI 每轮做了什么。
- **入库**：确认前零写入；确认时才把勾选候选入库；改旧卡推荐「新卡入库 + 旧卡软删」，进度不继承。
- **范围外**：手动/半自动/自动成卡策略链不动；跨会话相似内容不成卡与 TD-033 另议。

## 1. 背景与目标

现有「对话成卡」已支持从**单条 assistant 回复**提炼候选卡：解析器、Composer 端口、生产适配器、draft 级入库与面板均已落地（见 §2）。但 Owner 的真实使用场景是**会话级**：用户在一段多轮对话中表达「这段想记什么、哪些做问答、哪些拆分」，并希望看到整批卡片、手动调整，或继续用自然语言指挥 AI 重做整批候选。

本方案目标：

1. 新增会话级成卡入口与面板：上卡片、下指令，支持整批候选展示/编辑/勾选入库。
2. 引入旧卡召回：同会话精确关联 + 跨会话 tag OR 命中，旧卡只读展示，避免重复制卡。
3. 引入 revision 机制：每轮指令 + 整批候选快照可回滚，AI 不做局部 patch。
4. 保持既有纪律：确认前零写入、凭据不下发、证据分层、手动/半自动/自动链路不动。

非目标：

- 不改 `CardAiComposer.compose → AiCardDraft` 单卡契约，不改既有 `InteractiveCardComposer.analyze` 单回复契约。
- 不做账号/云同步/后端；不引入向量检索或外部数据库。
- 不在本方案闭环跨会话相似内容不成卡（与 TD-033 另议）。

## 2. 现状盘点（代码核对）

### 2.1 单回复对话成卡链路

- `InteractiveCandidate` 当前只有 `point / suggestedKind / draftFront / draftBack / quote` 五字段，**没有 `tags`**：`web/src/learning/ports/interactiveComposer.ts:14-25`。
- 单回复 Composer 超时为 `INTERACTIVE_COMPOSER_TIMEOUT_MS = 30_000`，失败分类为 `timeout / provider_error / empty_output / invalid_output`：`web/src/learning/ports/interactiveComposer.ts:27-43`。
- 单轮追问结构为 `InteractiveFollowUp{ point, instruction, history? }`，普通分析输入为 `{ replyContent, priorContext, followUp? }`：`web/src/learning/ports/interactiveComposer.ts:45-66`；端口方法为 `InteractiveCardComposer.analyze(input): Promise<InteractiveCandidate[]>`：`web/src/learning/ports/interactiveComposer.ts:68-72`。
- 生产适配器复用 `activeProvider()` / `streamActiveMessage`，请求带 `thinking:{type:'disabled'}`、`tools:[]`、`safety_check.level='high'`，30s `AbortController` 收口、零自动重试：`web/src/learning/storage/providerInteractiveComposer.ts:104-160`；提示词总预算 `PROMPT_MAX_CHARS=14_000`、`replyContent≤4000`、`priorContext≤4×200`：`web/src/learning/storage/providerInteractiveComposer.ts:23-26,63-84`。
- 解析器为严格顶层 JSON 数组口径，候选上限 `INTERACTIVE_CARD_LIMIT=12`，长度裁剪 point≤200/front≤1000/back≤8000/quote≤500：`web/src/learning/services/interactiveCardParse.ts:25-39,53-104`。
- 面板 `InteractiveCardPanel` 约 544 行：确认前所有候选只存组件本地 state，不写 `status='candidate'` 持久化卡、不建空组：`web/src/components/learning/InteractiveCardPanel.tsx:5-7,40-58`；打开即 `analyze`：`web/src/components/learning/InteractiveCardPanel.tsx:151-209,211-223`；候选支持勾选/编辑/丢弃/合并/拆分/换题型/单项追问：`web/src/components/learning/InteractiveCardPanel.tsx:231-286,340-489`；确认时才把 selected 非 discarded 项映射为 `ConfirmedDraft` 并调 `createDraftCards`：`web/src/components/learning/InteractiveCardPanel.tsx:288-324`。
- 候选树纯函数在 `interactiveCandidateOps.ts`：合并/拆分/换题型/追问历史与 `FOLLOW_UP_ROUND_LIMIT=8`：`web/src/learning/services/interactiveCandidateOps.ts:33-114,142-194`。

### 2.2 draft 入库、幂等与标签字段

- `ConfirmedDraft` 已支持 `tags?: string[]`、`clozeText`、`quote`、`idempotencyDiscriminator`：`web/src/learning/services/cardService.ts:115-126`。
- `ChatSourceAnchor` 仍是**单回合锚点**：`sessionId / questionMessageId / replyMessageId / questionExcerpt / replyExcerpt / branchPath / capturedAt / webSources? / mode?`：`web/src/learning/services/cardService.ts:129-140`。
- `CardService.createDraftCards` 契约明确「逐条门槛/幂等/来源一致性校验，单条失败不中断其余（**非原子**）」：`web/src/learning/services/cardService.ts:241-245`。
- `createDraftCards` 实现中：模式 A 整批共享一次 `resolveChatGroup`，模式 B `groupId=null`：`web/src/learning/services/cardService.ts:529-540`；`sourceHash = hashContent([questionExcerpt, backText, replyMessageId, discriminator])`：`web/src/learning/services/cardService.ts:570-586`；幂等键命中未删卡 `reused`、命中软删卡刷新内容后复活：`web/src/learning/services/cardService.ts:596-621`；新卡字段含 `tags: draft.tags ?? []`、`status:'new'`、`interval:0`、`sourceKind:'chat'`：`web/src/learning/services/cardService.ts:623-659`。
- `FlashCard.tags: string[]` 已存在：`web/src/learning/ports/cardPort.ts:116`；`FlashCard` 还有扁平化 `sourceKind/sessionId/replyMessageId` 与 `deletedAt/orphan`：`web/src/learning/ports/cardPort.ts:102-146`。
- 幂等原语：`fnv1a32`/`normalizeFingerprintText`/`hashContent`/`buildIdempotencyKey`/`checkSourceConsistency`：`web/src/learning/services/cardIdempotency.ts:14-73`；chat 来源一致性要求 `sessionId/questionMessageId/replyMessageId` 非空：`web/src/learning/services/cardIdempotency.ts:59-65`。
- `draftIdempotencyDiscriminator(front)` 仅由规范化 front 的 fnv1a32 决定，与批次位置/本地随机 id/勾选顺序无关：`web/src/learning/services/interactiveCandidateOps.ts:157-160`。
- 单卡 AI composer 的标签口径是 `TAG_MAX_CHARS=40`、`TAG_MAX_COUNT=6`：`web/src/learning/services/cardAiComposer.ts:8-9,71-83`；会话成卡按 Owner 口径**不沿用 6 个数量上限**，但可复用单标签长度/去重等工程上限。

### 2.3 存储、策略与事务先例

- IndexedDB `cards` store 及索引：`web/src/services/chat/db.ts:35-49,129`；索引含 `sourceKind/groupId/due/status/deletedAt/orphan/replyMessageId/workspaceId/idempotencyKey`，**无 tags/sessionId 专用索引**。
- `indexedDbCardPort.listCards` 目前是 `getAll('cards')` 后内存过滤，默认排除 `deletedAt != null`：`web/src/learning/storage/indexedDbCards.ts:53-57,42-49`；软删/恢复为回填/清空 `deletedAt`：`web/src/learning/storage/indexedDbCards.ts:69-79`；会话级联按 `card.sessionId === sessionId || card.source.sessionId === sessionId` 判断：`web/src/learning/storage/indexedDbCards.ts:104-112`。
- `commitLearningBatch` 是单批原子事务先例：端口契约 `web/src/learning/ports/cardPort.ts:255-256`，实现在一个 `cards/cardGroups/learningWorkspaces/learningQas` readwrite 事务中 `Promise.all` 写入并 `tx.abort()` 兜底：`web/src/learning/storage/indexedDbCards.ts:181-197`。
- 策略能力位：`GlobalPolicy.cardsEnabled/autoMemoryEnabled/manualCardAllowed/defaultStrategy`：`web/src/learning/services/cardPolicy.ts:12-22,198-205`；`resolvePolicy` 中 `cardsEnabled=false` 三列全 ×，`autoMemoryEnabled` 控制 auto/candidate，`manualCardAllowed` 控制 manual：`web/src/learning/services/cardPolicy.ts:222-250`；`MAX_GROUP_SIZE=30`、回收站窗口 `RECYCLE_BIN_MS=30d`：`web/src/learning/services/cardPolicy.ts:40-45`。
- 卡片管理 UI 的 `updateCard` 只改 `front/backText/tags` 并刷新 `updatedAt`，**不更新 `snapshot`，也没有 manualEdited 标记**：`web/src/learning/state/cardsStore.ts:60-64,172-192`；`confirmCandidate` 确认候选时会把编辑结果写入 `snapshot`：`web/src/learning/services/cardService.ts:664-709`。因此「手动改过」目前无法仅靠现有字段完全判定（front/back 可用 `snapshot` 比对，tags-only 编辑不可判），需要补充标记或接受已知缺口。
- 现有单回复成卡入口挂在 `AssistantMessage` 消息操作区，受 `capability.manual` 控制：`web/src/components/messages/AssistantMessage.tsx:274-291`；会话能力由 `useSessionCapability(sessionId) → resolvePolicy(policy, override)` 得出：`web/src/learning/state/cardsStore.ts:293-298`。

### 2.4 与本方案的差距

| 需求 | 现状 | 差距 |
|---|---|---|
| 会话级分析单元 | 现有链路以单条 `replyMessageId` 为锚点：`web/src/services/chat/learningHook.ts:147-184`、`web/src/learning/services/cardService.ts:129-140` | 需要会话级 transcript 摘录与会话级来源锚点/幂等口径 |
| 整批候选 + AI 指令重做 | 现有面板是单次 analyze + 单项 followUp：`InteractiveCardPanel.tsx:151-209,272-286`；候选上限 12：`interactiveCardParse.ts:31-35` | 需要整批 revision、回滚、候选上限提升至会话级口径 |
| 旧卡召回/展示 | 无旧卡区；`createDraftCards` 只做幂等复用/软删恢复：`cardService.ts:596-621` | 需要同会话精确召回 + 跨会话 tag OR 召回 + 只读旧卡区 |
| tags 召回 | `FlashCard.tags` 已存在但 interactive 候选无 tags：`cardPort.ts:116`、`interactiveComposer.ts:14-25` | 需要候选/卡片 tags 契约、标签库、召回纯函数 |
| 手动保护 | 无 manualEdited 标记：`cardsStore.ts:172-192` | 需要保护判定与 AI 输出 guard |
| 改旧卡入库 | `createDraftCards` 非原子：`cardService.ts:241-245` | 需要「新卡入库 + 旧卡软删」的事务/补偿口径 |
| 未确认候选延续 | 面板关闭即丢弃：`InteractiveCardPanel.tsx:5-7` | 需要会话成卡面板内 revision/未确认草稿上下文（存储位置待确认） |

## 3. 需求模型（已拍板 / 推荐待确认）

| # | 需求 | 状态 | 本方案口径 |
|---|---|---|---|
| 1 | 分析单元 = 会话级 | 已拍板 | 对 session 当前可见分支的完整 transcript 做成卡；后续会话更新不回写已入库卡锚点。 |
| 2 | 新卡/旧卡定义 | 已拍板 | 旧卡 = `deletedAt == null` 且（同会话 `sessionId/source.sessionId` 精确匹配 ∪ 跨会话 tag OR 命中）的仓库既有卡；新卡 = 本轮 AI 判定未被覆盖的知识点草稿。覆盖关联面 = 本轮对话所有相关内容。 |
| 3 | 标签召回 | 已拍板 | AI 为每卡产出 `tags[]`，数量不限；召回 = 同会话精确 ∪ 跨会话任一 tag 命中；先全表扫 + 内存过滤，万级再建索引；标签抖动漏召回导致重复卡为已接受代价。 |
| 4 | 两层判重 | 已拍板 | AI 生成时看相关旧卡摘要并「已覆盖不产新卡」；前端 front 指纹/相似度兜底。 |
| 5 | AI 输出契约 | 已拍板（契约细节为方案） | 整批新候选集 + revision 快照可回滚；不做局部 patch；删除意图必须显式表达（见 §5.1）。 |
| 6 | 手动保护 | 已拍板（判定细节为方案） | 手动改过的卡默认受保护；AI 指令明确点名才动；前端对「manual 卡被 AI 改写」在修订日志高亮（见 §5.6）。 |
| 7 | 改旧卡语义 | **推荐方案 a，待 Owner 确认** | 以旧卡内容为草稿生成新候选；确认入库为新卡（新 id、`interval=0`），旧卡软删（回收站可恢复）。 |
| 8 | 未确认候选归属 | **已拍板（2026-01-01）** | 上轮未确认候选并入「上轮未确认草稿」上下文，UI 并入旧卡区标「未入库」；存储位置 v1 推荐面板内存态，持久化方案另议（见 §5.4）。 |
| 9 | 重复草稿展示 | **已拍板（2026-01-01）** | 旧卡区默认显示库卡；AI 本轮产出 near-duplicate 时该卡标「本轮有相似草稿」可展开对比（判定为确定性启发式，见 §5.5）。 |
| 10 | 逐卡勾选入库 | **已拍板（2026-01-01，随三段式形态确认）** | 确认不再只能整批，支持勾选子集入库；derived-from-old 勾选项在同一提交中完成「新卡入库 + 旧卡软删」。 |
| 11 | 手动/半自动/自动不动 | 已拍板 | 三策略链不动；新链路复用 `autoMemoryEnabled` 能力位做总开关（见 §5.2、§8）。 |

## 4. UI 形态（三段式，已拍板）

```text
┌─────────────────────────┐
│ 会话成卡 · N 张候选       │  ← header：来源会话 + 数量 + 确认入库（可勾选）
│ ┌─────────────────────┐ │
│ │ 修订日志（slim）      │ │  ← 每轮一句话摘要：拆分/新增/删除/改写计数
│ ├─────────────────────┤ │
│ │ 新候选区（可编辑）     │ │  ← N1..Nn：编辑/合并/拆分/换题型/丢弃/勾选
│ │ 历史卡区（只读审阅）   │ │  ← C1..Cn：本会话旧卡+跨会话相关卡+未确认草稿；
│ │ 「改这张」→拷入候选区 │ │    点「改这张」以旧卡内容生成新候选（走统一管线）
│ └─────────────────────┘ │
│ [描述你想怎么调整这些卡…] │  ← 底部指令输入（作用域文案明确非继续对话）
│        [发送]            │
└─────────────────────────┘
```

设计要点：

- **单栏上卡下输入为手机端最优**：卡片审阅区占主要视觉面积，指令输入固定在底部，类似会话输入框但作用域文案必须明确「这是成卡指令，不是继续对话」。
- **AI 生成中旧候选保持展示 + busy 指示**：避免长等待时候选区空白；新候选集就绪后**原子替换**，不做局部 patch。
- **修订日志让用户知道 AI 做了什么**：每轮一句话摘要（新增/改写/删除/保留计数 + 指令摘要），支持回滚到历史 revision。
- **「两个聊天框」认知混淆用占位文案/标题化解**：底部输入框 placeholder 与标题均标明「调整卡片」，与会话聊天输入区分。
- **首屏空状态时底部输入框兼作首轮指令**：未产生候选前，用户可直接输入「把这次对话整理成记忆卡」触发首轮分析。
- **旧卡区只读审阅**：旧卡默认不可直接编辑；「改这张」把旧卡内容拷入新候选区，走统一候选编辑/入库管线，避免旁路写库。
- **未确认草稿并入旧卡区**：标「未入库」，与库卡视觉区分（已拍板）；是否跨面板关闭保留见 §5.4（存储方式待确认）。
- **勾选默认值（方案）**：`source='new'` 新候选默认勾选（对齐现有 interactive 全选习惯：`InteractiveCardPanel.tsx:67-82`）；`source='derived-from-old'` 候选默认不勾选，避免误触「新卡入库 + 旧卡软删」造成进度丢失。

## 5. 技术契约（建议设计，标「方案」）

### 5.1 Composer 输入 / 输出契约

**输入（建议）**：

```ts
interface SessionCardingComposerInput {
  sessionId: string
  transcript: SessionTranscriptExcerpt[] // 双侧同源摘录，见 §5.3
  currentCandidates: SessionCardingCandidateInput[] // 上轮活动候选 + 稳定 candidateId + protected 标记
  pendingDrafts: SessionCardingCandidateInput[]      // 未入库草稿（若启用，待确认）
  relatedOldCards: SessionOldCardSummary[]           // 召回旧卡摘要，含 protected/manualEdited 标记
  tagLibrary: string[]                               // 既有标签库（归一化、按频次排序、封顶）
  instruction: string
  history?: SessionCardingRevisionSummary[]          // 多轮指令摘要（旧→新）
}
```

- `transcript` 必须同时覆盖 user 与 assistant 消息，且对两侧使用同一摘录口径（见 §5.3）；不可信数据隔离声明与现有 interactive prompt 一致：`providerInteractiveComposer.ts:64-71`。
- `relatedOldCards` 摘要字段建议：`oldCardId / sessionId / front / backExcerpt / tags / status / interval / reps / protected / nearDuplicateCandidateIds?`；摘要只作判重与改写底稿，不含完整历史/调度明细，控制 token。
- `tagLibrary` 来自全库非删卡 tags 去重归一，按频次排序后封顶（建议 ≤200 个，超出截断并标注）；用于让 AI 优先复用既有标签。

**输出（推荐做法）**：严格 JSON 对象，**all-or-nothing 解析**（与现有 interactive 解析器「整体失败返回 null」口径一致：`interactiveCardParse.ts:53-65`；会话级因候选集权威，**不采用单项坏跳过**，避免坏项被误判为删除）：

```json
{
  "candidates": [
    {
      "candidateId": "cand_1",
      "source": "new",
      "status": "rewrite",
      "point": "知识点一句话概括",
      "suggestedKind": "qa",
      "draftFront": "正面问题",
      "draftBack": "背面答案",
      "quote": "摘自会话原文的引用",
      "tags": ["领域标签", "内容特征标签"]
    },
    {
      "candidateId": "cand_2",
      "source": "derived-from-old",
      "status": "rewrite",
      "targetOldCardId": "card_1",
      "explicitTarget": true,
      "point": "改写后的知识点",
      "suggestedKind": "cloze",
      "draftFront": "正面==挖空==",
      "draftBack": "背面答案",
      "quote": "摘自会话原文的引用",
      "tags": ["领域标签"]
    },
    {
      "candidateId": "cand_3",
      "source": "new",
      "status": "keep"
    }
  ],
  "removals": [
    {
      "status": "delete",
      "source": "new",
      "targetCandidateId": "cand_0",
      "reason": "上轮候选已不需要"
    },
    {
      "status": "delete",
      "source": "derived-from-old",
      "targetOldCardId": "card_2",
      "explicitTarget": true,
      "reason": "建议移除的旧卡"
    }
  ],
  "summary": "本轮把 X 拆成两张问答卡，并改写 1 张旧卡"
}
```

语义口径：

- `candidates` = **完整活动候选集**（权威）。`status='keep'` 表示与上轮一致的延续项：可只带 `candidateId/source/status`，内容字段与 UI 状态（`selected/manualTouched` 等）由前端按 `candidateId` 复用上轮值；若 `keep` 无法匹配上轮候选则判 `invalid_output`。`status='rewrite'` 表示新增或改写的活动候选，必须携带完整卡片字段；`source='new'` 表示非库卡替代候选（含延续未入库草稿）；`source='derived-from-old'` 表示以库中旧卡为底稿的替换候选，必须带 `targetOldCardId`。
- `removals` = **显式删除意图**，同样逐项携带 `source` + `status='delete'`。`targetCandidateId` 删除上轮未入库候选（`source='new'`）；`targetOldCardId` 表示 AI 建议移除库卡（`source='derived-from-old'`；UI 只标建议，实际软删需用户单独确认，不随候选入库自动发生）。
- 旧卡的 `keep` 是默认态：不进入 `candidates/removals` 即视为保留；`rewrite` 由 `derived-from-old` 候选表达；`delete` 由 `removals[targetOldCardId]` 表达。若后续要求 keep 也逐卡显式，可加 `keptOldCardIds[]`，本版不推荐（冗余）。
- 可选字段口径：`candidateId` 新产出可省略、由前端分配；`explicitTarget` 仅在触碰 protected 项时必填（见 §5.6）；`removals` 的 `targetCandidateId` / `targetOldCardId` 必须二选一且与 `source` 同侧。
- 本版不采用把 `status='delete'` tombstone 混入 `candidates` 的单数组形态：active 候选与删除意图的必填字段不同，混排会增加解析歧义；`removals[]` 已满足「完整候选集 + 显式删除意图」。
- 硬上限：`candidates.length ≤ 30`（对齐 `MAX_GROUP_SIZE=30`，`cardPolicy.ts:44-45`）；建议软目标 ≤20 控制 token。超过 30 判 `invalid_output`，**不静默截断**，避免权威候选集被截断后误删。
- 前端 diff 规则（纯函数，见 §5.8）：上轮候选若既不在 `candidates` 也不在 `removals`，且非 protected → 判 `invalid_output`（缺显式删除）；若 protected → 自动保留为 `keep` 并计入修订日志「保护保留」。
- 匹配规则：优先 `candidateId` 回显；缺失时用 `fnv1a32(normalizeFingerprintText(draftFront))`（复用 `cardIdempotency.ts:15-33` 与 `interactiveCandidateOps.ts:157-160` 口径）+ `point` 归一相似度兜底；匹配不到视为新候选。`removals.targetCandidateId` 必须精确命中上轮 id，不做模糊匹配。

### 5.2 端口、适配器与能力位

- **不改既有端口**：保留 `CardAiComposer.compose → AiCardDraft`（`cardAiComposer.ts:29-38`）与 `InteractiveCardComposer.analyze → InteractiveCandidate[]`（`interactiveComposer.ts:68-72`）。
- **新增端口（方案）**：`SessionCardingComposer.compose(input): Promise<SessionCardingOutput>`，错误类型建议复用四分类 `timeout/provider_error/empty_output/invalid_output`（可新建 `SessionCardingComposeError`，避免与 interactive 错误类耦合）。
- **生产适配器（方案）**：新增 `providerSessionCardingComposer.ts`，复用 `activeProvider()` / `streamActiveMessage`（同 `providerInteractiveComposer.ts:12,110-135`），不自动切换通道/模型/Key，失败零自动重试；组合根仿 `web/src/learning/storage/serviceRoot.ts:29-35` 增加单例与测试缝。
- **超时（方案）**：`SESSION_CARDING_TIMEOUT_MS = 120_000`（Owner 建议区间 60–120s 中取上限，因输入含整段 transcript + 旧卡摘要 + 当前候选）；独立于 `INTERACTIVE_COMPOSER_TIMEOUT_MS=30_000`（`interactiveComposer.ts:27-28`）与 SVG §13.7 双预算池。第一版用简单 `AbortController + setTimeout`，不做流式进度/看门狗。
- **能力位（已拍板）**：新链路以 `cardsEnabled && autoMemoryEnabled` 为总开关；`cardsEnabled=false` 时三列全 ×（`cardPolicy.ts:235-238`），`autoMemoryEnabled` 继续控制 auto/candidate（`cardPolicy.ts:222-250`）。会话成卡不复用 `manualCardAllowed`/会话 strategy 三列，因为它是 AI 辅助的候选整理链路；若 Owner 认为应并入 `manualCardAllowed`，需另行拍板（列入 §7 未决）。
- **入口位置（未决）**：候选位置为会话页按钮或消息菜单；现有单回复成卡入口在 `AssistantMessage` 操作区且受 `capability.manual` 控制（`AssistantMessage.tsx:274-291`），会话级入口不应挂在单条消息上，避免与单回复成卡混淆。

### 5.3 transcript 摘录预算（双侧同源）

沿用「双侧同源摘录」原则：现有 `buildInteractiveContext` 对 user 用 `excerpt(message.content)`、对 assistant 用 `excerpt(getReplyText(message))`，同一 200 字符口径：`web/src/services/chat/learningHook.ts:163-165,176-177`；provider 再按 `replyContent≤4000`、`priorContext≤4×200`、总 14k 截断：`providerInteractiveComposer.ts:23-26,63-84`。

会话级建议参数（方案）：

| 参数 | 建议值 | 说明 |
|---|---:|---|
| `SESSION_CARDING_MESSAGE_EXCERPT_CHARS` | 400 | user/assistant 同侧同长；长文按比例缩，不足 120 字时才丢消息 |
| `SESSION_CARDING_MAX_MESSAGES` | 80 | 超出先压缩单条摘录，再丢最旧消息；`truncated=true` 并在 UI 标注 |
| `SESSION_CARDING_TRANSCRIPT_MAX_CHARS` | 16_000 | transcript 子预算；超出按上述规则收敛 |
| `SESSION_CARDING_OLD_CARD_SUMMARY_LIMIT` | 30 | 与 `MAX_GROUP_SIZE=30` 对齐；同会话卡优先，其次 tag 命中数/最近更新 |
| `SESSION_CARDING_OLD_CARD_FRONT_CHARS` / `BACK_CHARS` | 160 / 240 | 旧卡摘要只保判重/改写所需信息 |
| `SESSION_CARDING_TAG_LIBRARY_LIMIT` | 200 | 既有标签库封顶，超出按频次截断并标注 |
| `SESSION_CARDING_PROMPT_MAX_CHARS` | 28_000 | 大于 interactive 14k（`providerInteractiveComposer.ts:23`），仍远小于模型上下文；超限时按 transcript→oldCards→candidates→history 顺序弹出并标注 |
| `SESSION_CARDING_CANDIDATE_LIMIT` | 30（硬）/ 20（软建议） | 超硬上限 `invalid_output`；软建议用于控制 token |

截断必须在 UI 标注（如「transcript 已截断，最旧 N 条仅保留摘要」），不得静默改变用户可见范围。

- **快照同源（方案）**：每轮 compose 记录当时使用的 transcript 摘录与「最后一个完整回合」锚点；确认入库使用该快照锚点，而不是确认时刻的最新消息，保证已产出候选锚点稳定。若面板打开期间会话新增消息，UI 提示「会话已有新消息」，用户可刷新 transcript 生成新 revision，或继续按旧快照确认（旧快照确认时在结果里标注 `capturedAt`）。

### 5.4 revision、回滚与未确认草稿存储

- **revision 模型（方案）**：面板内存维护 `revisions: SessionCardingRevision[]`，每项 `{ revisionId, instruction, candidatesSnapshot, removalsSnapshot, oldCardDecisionSnapshot?, summary, at, basedOnRevisionId? }`；`currentRevisionId` 指向当前生效快照。回滚 = 恢复对应 snapshot；为保留审计，建议 append-only + `basedOnRevisionId`，回滚后再发新指令产生新分支 revision，而不是删除历史。
- **不持久化到 IDB（方案）**：revision/候选在确认前保持零写入纪律（同 `InteractiveCardPanel.tsx:5-7`）；不写 `status='candidate'` 卡、不建空组。v1 推荐仅组件/zustand 内存态；面板关闭即丢弃，与现有 interactive 口径一致。
- **未确认候选存储（归属已拍板，存储待确认）**：上轮未确认候选并入「上轮未确认草稿」上下文（需求 8，已拍板）。v1 推荐**面板内存态**，理由：零写入、隐私最小留存、与现有面板关闭即清空一致；若 Owner 要求刷新/误关不丢，再评估 `KvPort` 键（如 `chat-demo:session-carding:draft:<sessionId>`）+ TTL/确认后清除，而不是写入 `cards` 存储。`sessionStorage` 可作备选但不跨标签页，优先级低于 KvPort。
- **修订日志（UI）**：每轮展示 `summary` + 计数（新增/改写/删除/保护保留/截断标记），支持「回滚到此版」；回滚本身也产生一条 revision 记录，避免历史不可追溯。

### 5.5 旧卡召回、标签库与 near-duplicate

- **召回输入**：`port.listCards({ sourceKind:'chat' })` 全表扫 + 内存过滤（`indexedDbCards.ts:53-57`）；默认 `deletedAt == null`（`indexedDbCards.ts:42-49`）。同会话匹配同时检查扁平 `card.sessionId` 与 `card.source.sessionId`（先例 `indexedDbCards.ts:104-112`）。跨会话仅纳入 `sourceKind='chat'`；学习域卡不进入会话成卡旧卡区（避免跨域改写，边界建议）。
- **查询 tag 来源（方案）**：首次成卡时没有候选 tags，采用两步可解释口径：① 归一化既有 `tagLibrary`，与 transcript 摘录做归一化包含匹配，命中 tag 作为 query tags；② 同会话旧卡自身 tags 也并入 query tags。后续 revision 轮把当前候选/未确认草稿 tags 并入 query tags，使标签随 AI 产出收敛。该口径是启发式，标签抖动漏召回导致重复卡为已接受代价（Owner 原话 6）。
- **召回规则（纯函数）**：`recallRelatedCards(cards, sessionId, queryTags)` = 同会话精确匹配 ∪ 跨会话「`card.tags` 归一化后与 queryTags 有任一交集」。多标签只要一个命中即纳入（OR）。不做全量语义检索/向量召回。
- **补充召回审计（方案）**：AI 输出候选 tags 后，前端用新 tags 再算一次 `missedRelatedCards`；若命中未进入 `relatedOldCards` 的库卡，旧卡区标「本轮新标签命中，未参与 AI 摘要」，计入修订日志；v1 不自动二次调用 Composer，用户可手动「让 AI 再看一次」触发新 revision（把补充摘要并入输入）。这在节省 token 与召回完整性之间取平衡。
- **near-duplicate（展示已拍板，启发式待确认）**：确定性启发式 v1 = 归一化 `draftFront` 完全相等（复用 `fnv1a32(normalizeFingerprintText)`，`cardIdempotency.ts:15-33`）或 `point` 归一相等且 tag 有交集；命中时旧卡标「本轮有相似草稿」可展开对比 front/back/tags。该判定不是语义相似度，误报/漏报由用户与 AI 摘要兜底。
- **标签归一（方案）**：新增纯函数 `normalizeSessionCardTag`，与 apkg 侧 `normalizeUserTag` 口径对齐（trim、空白折叠为 `_`，保留 Unicode：`apkgMapping.ts:55-59`）；召回比较前统一归一 + 去重。AI 输出 tags 仍做单标签 ≤40 字符、去空白去重（对齐 `cardAiComposer.ts:8,74-83`），但**不设数量上限**（Owner 原话 6）。

### 5.6 手动保护（manual protected）

- **判定（方案）**：新增纯函数 `isManualTouchedCard/cardCandidate`。库卡建议规则：若未来新增可选字段 `manualEditedAt`（FlashCard 为 schemaless object，IndexedDB 无需改 schema）优先用；否则回退 `card.front !== card.snapshot.front || card.backText !== card.snapshot.backText`（`snapshot` 成卡时冻结，`cardsStore.updateCard` 不更新它：`cardsStore.ts:172-192`）。已知缺口：tags-only 手工编辑在无 `manualEditedAt` 时不可判定，施工时建议在 `updateCard`/`confirmCandidate` 内容实际变化时写 `manualEditedAt`。
- **面板候选保护**：会话成卡面板候选增 `manualTouched` 标记；用户编辑 front/back/题型/tags、合并、拆分、换题型、丢弃重加均置位。AI 输出应用前由纯函数 `guardSessionCardingProtected` 处理：
  - protected 上轮候选未被 `candidates/removals` 覆盖 → 自动保留为 `keep`，计入「保护保留」；
  - protected 项被 rewrite/delete 但缺 `explicitTarget=true` 或未回显同一 `candidateId/targetOldCardId` → 该项拒绝应用，保留原状并在修订日志标「保护拦截」；
  - 允许触碰时仍要求 `explicitTarget=true`，UI 在修订日志高亮「AI 改写手动卡」。
- **库卡保护**：Composer 不直接改库卡；`derived-from-old` 或 `removals[targetOldCardId]` 命中 protected 旧卡时同样要求 `explicitTarget=true` + 明确 `targetOldCardId`，否则忽略该项。即使允许，库卡也只在用户最终确认时按 §5.7 软删/替换，Composer 阶段零写入。
- **诚实边界**：前端无法证明自然语言指令是否「明确点名」；工程口径 = AI 输出显式 target 字段 + prompt 禁令 + UI 高亮/确认 + revision 可回滚兜底。误判风险列入 §7。

### 5.7 改旧卡入库路径（推荐方案 a，待确认）

- **语义**：用户勾选 `source='derived-from-old'` 候选并确认时，以旧卡内容为底稿生成**新卡**（新 `id`、`interval=0`、`status='new'`），旧卡软删（`deletedAt=now`，回收站可恢复，窗口 `RECYCLE_BIN_MS=30d`：`cardPolicy.ts:42-43`；软删/恢复实现 `indexedDbCards.ts:69-79`）。SRS 进度不继承（Owner 原话 7 已接受）。
- **不推荐原地改卡**：会绕过「成卡瞬间冻结 snapshot」口径（`cardPort.ts:102`）、污染幂等指纹（TD-033 同族，`tech-debt.md:40`）并使调度历史失真；新卡+软删与 archiveImport 的「规划只读 + 单批提交」思路一致（`archiveImport.ts:4-13,135-139`）。
- **服务层（方案）**：新增 `confirmSessionCardingBatch`（不改 `createDraftCards` 既有契约 `cardService.ts:241-245`）。输入为 `SessionCardingConfirmedDraft[]`（扩展 `ConfirmedDraft`：新增 `candidateId/source/targetOldCardId?/replacesCardId?`；`tags/idempotencyDiscriminator` 已有：`cardService.ts:115-126`）+ 会话级 source anchor + 显式 removals。流程：先只读规划/校验（front/back 非空、cloze 解析、来源一致性、幂等预检、protected target 校验）→ 再提交。理想是新增窄 `CardPort.commitCardBatch` 在单个 `cards/cardGroups` readwrite 事务中写「新卡 put + 旧卡 deletedAt put」，对齐 `commitLearningBatch` 事务先例（`cardPort.ts:255-256`、`indexedDbCards.ts:181-197`）；若不新增端口，退化为顺序写 + 失败补偿（恢复旧卡 `deletedAt`），并在风险中标注非原子窗口。
- **幂等/指纹（方案）**：会话级锚点仍需满足 `checkSourceConsistency` 的 `sessionId/questionMessageId/replyMessageId`（`cardIdempotency.ts:59-65`）。v1 推荐锚点 = 当前可见分支最后一个完整 user→assistant 回合；`sourceHash` 成分在现有 `[questionExcerpt, backText, replyMessageId, discriminator]`（`cardService.ts:585`）基础上增加 `sessionTranscriptDigest`、`candidateId`、`replacesCardId`，避免与同回复单卡成卡或旧卡幂等键碰撞。`idempotencyDiscriminator` 建议为 `fnv1a32(normalizeFingerprintText(candidateId + '|' + front))`（即 candidateId 与规范化 front 拼接后取指纹），保证同 candidateId 内容变化产生新键、不同 candidateId 互异（tags 仍不进指纹，与现有 sourceHash 口径一致）；`replacesCardId` 进入指纹，防止 derived 新卡命中旧卡键被 `createDraftCards` 的软删恢复分支复活（`cardService.ts:596-621`）；同时建议 `FlashCard` 增可选 `replacesCardId` 记录替换关系（schemaless，不影响 apkg/导出）。
- **组归属（方案）**：会话成卡确认默认 `mode='B'` 独立卡（`groupId=null`，同 `cardService.ts:531-539,623-628`），不受会话 `groupModeFor` 影响；理由是整批覆盖整段会话，模式 A 连续组语义不匹配且易触 `MAX_GROUP_SIZE`。若 Owner 要求尊重会话模式，列为待确认。
- **库卡删除建议**：`removals[targetOldCardId]` 只产生「建议移除」徽标；用户需对每张或批量显式确认后走 `port.deleteCard` 软删，不并入候选入库事务，避免 AI 一次输出顺手清库。

### 5.8 纯函数与结构门禁

新增纯函数（建议集中在 `web/src/learning/services/sessionCardingOps.ts`，Node `node:test` 可直接测）：

- `normalizeSessionCardTag` / `collectSessionTagLibrary` / `recallRelatedCards`（tag OR 召回）
- `buildSessionCardingTranscript`（双侧同源摘录 + 预算收敛 + truncated 标记）
- `diffSessionCardingRevision`（上轮候选 vs `candidates/removals` 的 added/kept/rewritten/removed/protectedKept/protectedBlocked 计数）
- `applySessionCardingOutput`（all-or-nothing 应用，返回 next state 或 `invalid_output`）
- `guardSessionCardingProtected`（manualTouched 保护判定）
- `isNearDuplicateCardDraft`（front 指纹/point+tag 启发式）
- `planSessionCardingConfirm`（勾选子集 → ConfirmedDraft[] + replacements/removals 规划，不写存储）

门禁要求：上述模块登记进 `web/test/structure.test.ts` 的 `PURE_MODULES`（现清单 `web/test/structure.test.ts:181-222`，禁用全局 `document/window/localStorage/sessionStorage/fetch/navigator`：`structure.test.ts:224-254`）；单测放 `web/test/`，组件层仍不做 jsdom 单测（TD-001，`tech-debt.md:7`）。

## 6. 验收口径（证据分层）

### 6.1 本地单测（可闭环）

- 解析器：合法对象 / wrapper / 坏 JSON / 顶层数组误用 / candidates>30 / delete 项缺 target / derived-from-old 缺 `targetOldCardId` / `keep` 省略内容字段可复用、`keep` 无法匹配上轮候选判 `invalid_output` / tags 类型与长度。
- diff/apply：整批替换、keep/rewrite/delete 计数、上轮候选缺失且无 removal 判 `invalid_output`、protected 缺失自动 keep、protected rewrite/delete 缺 `explicitTarget` 拦截。
- revision：快照恢复、回滚后再发指令产生新分支、修订日志计数。
- 召回：同会话 `sessionId` 与 `source.sessionId` 双通道、跨会话 tag OR 命中、多标签任一命中、软删卡排除、tag 归一去重、queryTags 收敛（tagLibrary 命中 + 候选 tags）。
- manual 保护：`isManualTouchedCard` snapshot 回退、`manualEditedAt` 优先、面板 `manualTouched` 置位路径（纯函数部分）。
- 入库规划：勾选子集、derived-from-old 生成 `replacesCardId`、幂等键互异、旧卡软删与新卡 `interval=0` 的服务层集成（内存 CardPort 夹具）。

### 6.2 无头 Chromium（可闭环，假 SSE）

- 用固定假 SSE 驱动 `SessionCardingComposer`：打开面板 → 首轮生成 → 指令修订 → 修订日志计数 → 回滚 → 勾选子集入库 → IDB 只读核验（新卡存在、旧卡 `deletedAt` 非空、未确认候选零写入）。
- 断言零 pageerror/console error、窄视口无横向溢出、busy 态旧候选不清空、新候选集原子替换。
- 复用既有探针风格（真实 `page.click/fill`，`page.evaluate` 仅种子/只读断言），不引 jsdom。

### 6.3 真实模型 / 真机（待验证）

- 真实模型：整批候选质量、tags 质量、跨会话召回效果、token 成本、120s 超时命中率——**待验证**。
- 真机 WebView：面板滚动/软键盘/长 transcript 输入、SSE 后台冻结续流、IndexedDB 事务失败恢复——**待验证**，不自动外推到其他 WebView 组合。
- `.apkg` 导出/AnkiDroid 对 session 成卡新卡的兼容：复用既有 apkg 链路即可，真机导入仍**待验证**。

## 7. 风险与未决

### 7.1 风险

- **token 成本**：每轮发送整段 transcript 摘录 + 旧卡摘要 + 当前候选 + 标签库 + history；候选硬上限 30、软建议 20，prompt 总预算 28k。若实测成本过高，优先压缩 transcript 摘录与旧卡摘要，而不是改回局部 patch（Owner 已拍板整批）。
- **标签质量冷启动**：新领域首批卡 tag 少 → 跨会话召回弱 → 重复卡漏检；Owner 已接受标签抖动代价。补救是 §5.5 的「新标签命中审计」+ 手动「让 AI 再看一次」。
- **manual 保护语义边界**：前端无法证明自然语言是否「明确点名」；当前工程口径依赖 AI `explicitTarget` + UI 高亮/确认 + revision 回滚。若 Owner 要更强保证，需要引入结构化「点名选择」（如发送前勾选目标卡），列为待确认。
- **非原子窗口**：若不新增 `commitCardBatch` 端口，「新卡入库 + 旧卡软删」退化为顺序写 + 补偿，存在中途失败窗口；建议优先做单事务端口。
- **幂等键碰撞**：会话级锚点复用最后回合 `questionMessageId/replyMessageId`，必须靠 `sessionTranscriptDigest/candidateId/replacesCardId` 扩展 `sourceHash`，否则可能与单回复成卡或旧卡互相复用/复活（TD-033 同族边界）。
- **旧卡进度丢失**：改旧卡生成 `interval=0` 新卡，旧卡软删；回收站可恢复但 SRS 进度不继承（Owner 已接受）。UI 必须在「改这张」与确认处提示。
- **召回范围边界**：本版只召回 `sourceKind='chat'` 非删卡；学习域卡、`status='candidate'` 半自动候选是否进入旧卡区需明确（建议 candidate 卡展示但标「候选」，derived-from-old 默认只针对非 candidate 正式卡）。

### 7.2 未决项（集中）

1. **改旧卡方案 a**：新卡入库 + 旧卡软删（推荐）——待 Owner 确认。
2. **未确认候选存储方式**：归属已拍板（并入旧卡区标「未入库」）；面板内存态（推荐）vs KvPort/sessionStorage 持久化——待 Owner 确认。
3. **near-duplicate 启发式**：展示已拍板（库卡+相似草稿可展开对比）；front 指纹/point+tag 判定口径——待确认。
4. **逐卡勾选入库**：已拍板（随三段式形态确认）；derived-from-old 是否随勾选子集同事务软删旧卡——随方案 a 一并确认。
5. **跨会话去重/相似内容不成卡**：与 TD-033 合并立项，另议（`tech-debt.md:40`）。
6. **入口位置**：会话页按钮 vs 消息菜单——待确认；现有单回复入口在消息操作区（`AssistantMessage.tsx:283-291`），会话级入口建议不挂单条消息。
7. **能力位口径**：会话成卡用 `cardsEnabled && autoMemoryEnabled` 总开关（已按 Owner 口径写入 §5.2）；若需并入 `manualCardAllowed` 或会话 strategy，待确认。
8. **组归属**：会话成卡默认 `mode='B'` 独立卡（推荐）vs 尊重 `groupModeFor`——待确认。
9. **库卡删除建议**：`removals[targetOldCardId]` 是否允许 AI 建议删除库卡（本版只做建议+单独确认）——待确认。

## 8. 与既有功能的关系

- **单条回复成卡保留**：现有 `InteractiveCardPanel` 是轻量单回复路径（入口 `AssistantMessage.tsx:283-291`，面板 `InteractiveCardPanel.tsx:117-535`）；会话成卡是会话级入口，二者并存，互不替代。
- **手动/半自动/自动不动**：`digestRound/createManualCard/createManualCards` 与策略解析不改（`cardService.ts:235-268`、`cardPolicy.ts:235-250`）；新链路只新增 Composer/面板/服务方法，不改既有成卡判定。
- **能力位继续生效**：`cardsEnabled` 关闭时全能力 ×（`cardPolicy.ts:235-238`）；`autoMemoryEnabled` 作为会话成卡总开关（§5.2）；`manualCardAllowed`/会话 strategy 仍只管既有 manual/candidate/auto 三列。
- **幂等/指纹同族**：会话成卡扩展 `sourceHash`/`idempotencyDiscriminator` 时必须正视 TD-033（front 指纹不含 point 的边界登记，`tech-debt.md:40`）；跨会话相似内容不成卡与 TD-033 同族，建议合并立项，见 §7.2-5。
- **导出/回收站兼容**：新卡仍是普通 `FlashCard`，`tags` 已可导出（`apkgMapping.ts:66-80,209-235`）；旧卡软删走既有 `deletedAt` 口径，可恢复（`indexedDbCards.ts:69-79`），回收站窗口 `RECYCLE_BIN_MS`（`cardPolicy.ts:42-43`）。

---

## 附：施工建议清单（供审核后排期，非本次代码变更）

1. 端口/类型：新增 `sessionCardingComposer.ts` 端口与 `SessionCardingOps` 纯函数模块；不改 `interactiveComposer.ts`/`cardAiComposer.ts`。
2. 适配器：`providerSessionCardingComposer.ts` 复用 `streamActiveMessage`，120s 超时，零重试。
3. 服务层：`confirmSessionCardingBatch` + 可选 `CardPort.commitCardBatch` 单事务；`manualEditedAt` 可选字段与写入点。
4. UI：`SessionCardingPanel.tsx` 三段式 + 修订日志 + 旧卡区 + 底部指令输入；入口位置待确认。
5. 测试：`web/test/sessionCarding*.test.ts` + `structure.test.ts` 白名单登记；无头假 SSE 探针。
6. 文档：施工完成后回填 `docs/handoff.md`/`tech-debt.md` 状态，真实模型/真机项保持「待验证」直到实测。
