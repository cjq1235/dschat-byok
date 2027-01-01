# 会话级 AI 对话成卡方案 v1 审核记录与 v2 定稿收口对照

> 状态：**审核历史与收口台账（已定稿关闭文档审核轮次）**。本文不表示产品代码已实现，也不表示真实模型或真机已验证。
> 审核日期：2026-01-01
> 被审对象：`147f479` 中的 v1 `docs/2026-01-01-session-ai-carding-design.md`（「设计稿，待 Owner 审核」）。
> 审核结论：**修改后通过（CONDITIONAL PASS）**——整体方向与 Owner 核心需求可保留，但 v1 原文有 6 组必须修改的契约缺口，不宜直接按 `147f479` 开工。
> Owner 拍板：2026-01-01 对审核结论与推荐解回复「**同意，固化下来**」，并要求把自校发现与待办/待探索项一并写进文档、不在本轮实操代码或探针。
> 定稿入口：[`../2026-01-01-session-ai-carding-design.md`](../2026-01-01-session-ai-carding-design.md)（v2 定稿）；架构级补充见 `docs/decisions.md` ADR-014。
> 证据说明：审核阶段只读核对代码并在 WSL 跑过一次现有基线单测：`pnpm dlx tsx@4.20.6 --test "test/*.test.ts"` 退出码 `0`，尾部 `# tests 497`、`# pass 497`、`# fail 0`、`# duration_ms 9145.296`。该结果只证明 `147f479` 基线健康，不是新功能的验证证据。v2 固化仅改文档。

---

## 1. v1 审核发现的 6 组阻断问题（摘要）

1. **`removals` 双语义死锁**：v1 同时用 `removals` 表达「移除未入库草稿」和「建议软删库中旧卡」。第一轮产出 `derived-from-old` 候选 `cand_2`（目标旧卡 `card_1`），第二轮用户说「这张不用改了，保留原卡」时：AI 省略该项会撞权威全集 `invalid_output`；放进 `removals` 传 `targetCandidateId` 又被「与 `source` 同侧」规则拦截；传 `targetOldCardId` 又变成删除库卡。
   - **v2 收口**：`removals` 只允许 `{candidateId, status:'delete', source?, explicitTarget?}`，语义严格为「从活动草稿集移除草稿」，禁止携带 `targetOldCardId/targetCandidateId`；v1 直接删除 AI 独立删库卡字段 `oldCardDeletionSuggestions`。见 v2 §0.2-11、§4.3。
2. **Prompt 超预算弹出 `candidates` 与权威全集冲突**：v1 按 `transcript→oldCards→candidates→history` 顺序弹出。活动候选被弹出后模型无法回显其 ID，随后前端按全集缺项判 `invalid_output`，候选区一大就必败；且 v1 字段上限不齐、沿用静默 `slice` 会截坏题面/答案。
   - **v2 收口**：`currentCandidates` 永不弹出；缩减顺序改为 `history → tagLibrary → oldCards 摘要 → transcript` 并记录被弹旧卡 ID 审计；最小载荷仍超 28k 时联网前抛 `SessionCardingPromptBudgetError`；卡片正文字段超长判 `invalid_output` 不静默裁剪；`suggestedKind` 限定 `qa|cloze`；30 上限理由定为整批输出与 120s 超时预算（新卡固定 B、不进 `MAX_GROUP_SIZE` 组）。见 v2 §4.3、§6.2。
3. **旧卡替换的拆分勾选、原子事务与幂等未闭合**：
   - 1→N 拆分只勾一张就软删旧卡会导致其余拆分草稿指向已软删目标；跨 `targetOldCardId` 合并无法用单字段表达；模式 A 组卡软删后仍留在 `group.cardIds`（`groupMachine.ts:28-45`）。
   - 「顺序写 + 补偿」非原子；`idempotencyKey` 索引非唯一（`db.ts` `ensureStore('cards', [...])` 未设 `unique`），双击/并发可建同键卡。
   - 幂等键若放易变 `candidateId` 或确认时最新 transcript digest 会跨轮漂移；`createDraftCards` 命中软删卡会原地复活且 `status` 置 `'new'` 却保留旧 `interval/reps/due`（`cardService.ts:599-621`）。
   - **v2 收口**：同 `targetOldCardId` 全部活动 derived 候选被选择且按 `replace-old` 提交才软删目标；部分勾选只能 `create-only`；禁止跨不同 `targetOldCardId` 合并 derived；`replace-old` 只允许 `sourceKind='chat'`、非 `candidate`、未删、`groupId==null` 目标；新增**必选** `CardPort.commitCardBatch` 单事务（无顺序写降级），事务内按 `updatedAt` 复核目标并基于事务内最新对象只改 `deletedAt/updatedAt`；任何幂等键命中（含回收站软删卡）整批 `idempotency_conflict` 零写入，不自动复活；引入稳定 `originToken` + `point` 计算幂等键。见 v2 §0.2-4/5/10、§7.1–7.4。
4. **锚点与来源失真（跨会话归属、quote 错挂、分支混用）**：
   - v1 全批统一取「最后完整回合」锚点；`createDraftCards` 把 `draft.quote` 固定写到代表 `source.replyMessageId`（`cardService.ts:572-578`），非最后回合引用会错挂。
   - 跨会话在 S1 改 S2 的旧卡，若新卡主 `sessionId` 用 S1 并软删原卡，删除 S1 时 `deleteCardsBySession`（按 `card.sessionId/source.sessionId`）会级联软删实际源自 S2 的卡。
   - `Session.messages` 含全部分支（`web/src/services/chat/types.ts:140-148`），必须经 `getVisibleMessages(session)`（`web/src/services/chat/branches.ts:18-33`）取当前可见分支；既有 `InteractiveCardPanel.resolveContext` 直接读 `sessionCache[sessionId]?.messages` 的做法不可照搬。
   - **v2 收口**：每个候选持有自己的 `anchorSnapshot`（含完整 `transcriptItems` 与 `transcriptDigest`），创建/AI rewrite 时冻结、keep/手动编辑保留；`quote` 必须在 `quoteMessageId` 对应送入 AI 的 excerpt 中命中，否则全快照唯一命中才采纳，0/多条命中丢弃出 `sourceRefs` 并计数；derived 新卡主 `source` 继承原旧卡来源锚点（主 `sessionId` 仍为 S2）、另记 `derivedInSessionId` 与追加已验证 S1 `sourceRefs`；`webSources` 从已验证消息聚合 HTTP(S)；无完整 done Q→A 对时允许本地召回但禁 AI 生成与确认；transcript 构造函数只接 `getVisibleMessages` 结果。见 v2 §2.1、§3.3、§5.1、§6.1、§7.2。
5. **`explicitTarget` 由 AI 自报，单独放行不能保证手动保护**：模型误判或受 transcript 注入影响也可输出 `explicitTarget:true`；若改写后仍默认 `selected=true`，一张被误改的受保护卡可能随整批直接确认入库。`manualEditedAt` 若只依赖 IDB schemaless 而不进 TS 接口，且 `updateCard`/`confirmCandidate` 无写入点，`isManualTouchedCard` 无从判断。
   - **v2 收口**：`explicitTarget` 仅为提示不是授权凭证；受保护活动草稿的 `rewrite/remove` 只有 `explicitTarget===true` 才进入「受保护修改待确认」区展示 diff，用户点击接受后才生效，否则拦截记日志；`keep` 原样保留 `manualTouched`；库卡替换 `replace-old` 若 `isManualTouchedCard` 为 true 还需 `protectedConfirmedTargetIds` 显式包含目标；`FlashCard` 接口显式加 `manualEditedAt?: number` 并在 `updateCard`/`confirmCandidate` 实际内容/tags 变更时写入。见 v2 §5.2、§5.3、§7.1。
6. **能力位误用 `autoMemoryEnabled` 与「已拍板」标签失真**：
   - 会话成卡是用户主动发起、手动确认才入库的链路，用 `autoMemoryEnabled` 会把「关闭自动成卡」误伤为「手动会话成卡也不可用」，且只看全局开关会绕过会话 override `off`。
   - v1 把 Owner 原话「两个部分：底部输入、上部卡片」写成「三段式已拍板」；需求 8/9/10/11 标「已拍板」在 §0 引文里无出处，§7.2 又列为待确认。
   - **v2 收口**：UI 与确认服务双层统一用 `capability.manual`（`cardsEnabled && manualCardAllowed` 且会话 override 非 `off`）；UI 明确为**两个主区域**（修订日志为上部卡片区内 slim 可折叠条）；所有本轮拍板项集中写入 v2 §0.2，无出处标注已清理；v1 §7.2 九项全部定稿，不再悬空「待确认」。见 v2 §0.2、§3.1–3.2、§7.1。

---

## 2. 施工前契约补强（4 项）在 v2 的落点

| 审核项 | v1 风险 | v2 定稿落点 |
|---|---|---|
| 候选状态正本与确认后迁移 | `currentCandidates`、旧卡区「未入库」草稿、`pendingDrafts` 像多份平行数据；确认子集后若不清除会继续默认勾选导致重复确认 | 只维护一份 `activeCandidates`（新候选区唯一正本，带「未入库」徽标，删除 `pendingDrafts`）；v1 内存 store 按 `sessionId` 隔离，关闭有未确认项弹提示；确认成功的候选从活动集移除、未选项保留（v2 §0.2-6/7、§3.1、§3.3） |
| 120s busy 并发、编辑冲突与取消 | 等待期间改卡会被整批响应覆盖；切会话/关面板后慢响应写回新面板 | busy 期间锁定候选勾选/编辑/合并/拆分/换题型/丢弃，允许查看与取消；`requestSeq + AbortController + baseRevisionId` 管理在途请求，关闭/切会话 abort 并递增 seq，迟到响应丢弃；`instruction` 单独可信字段与不可信 transcript 分区（v2 §3.1、§3.3、§4.2、§6.2） |
| Revision 回滚边界与快照完整性 | 只存文本会丢 `selected/manualTouched/target`；回滚若被理解成撤销入库会误导 | 快照含候选全集状态、`protectedProposals`、确认决策、`transcriptSnapshot` 与 `anchorSnapshot`；回滚以追加新 revision 方式恢复、不改写历史；固定提示「回滚仅影响未入库草稿，不撤销已入库或软删」，回滚后再确认走实时 `commitCardBatch` 冲突校验（v2 §5.4） |
| 召回口径、标签归一、类型位置与 i18n | `status='candidate'` 半自动候选混入正式旧卡可被 derived 替换；库存 tag 空格被强行改 `_`；types 若放 services 违反 ports 单向依赖；新文案缺英文键 | 旧卡池排除 `deletedAt!=null` 与 `status==='candidate'` 与学习域卡；库存展示 tag 只 trim/折叠空白，比较键 `tagCompareKey`（小写、空格转 `_`）与自然文本 `tagSearchText` 分离；首轮 queryTags 加 instruction 命中标签，30 摘要截断与被 prompt 弹出卡全部审计展示；wire 类型放 `ports/sessionCardingComposer.ts`，纯函数放 `services` 并加入 `PURE_MODULES`；`replacesCardId/manualEditedAt/derivedInSessionId` 写入 `FlashCard` 接口；新增文案 `zh-CN`/`en-US` 对称（v2 §4.1、§4.2、§6.3、§8） |

---

## 3. v1 §7.2 九个未决项 → v2 定稿对照

| v1 §7.2 项 | v1 状态 | v2 定稿（Owner 已拍板） | v2 章节 |
|---|---|---|---|
| 1. 改旧卡方案 a | 待确认 | 采用 `replace-old`（新卡 `status='new'`、`interval=0` 不继承 SRS + 旧卡同事务软删，`replacesCardId`）与 `create-only` 两种显式决策；替换组须全选整组才能软删；`replace-old` 只开放独立卡；derived 主来源继承原旧卡 | §0.2-4/5、§7.1–7.2 |
| 2. 未确认候选存储 | 归属已拍板、存储待确认 | 面板内存 store（按 `sessionId` 隔离），不写 `status='candidate'` 卡、不建空组、不写 `KvPort`；关闭有未确认草稿弹提示 | §0.2-6/7、§3.3 |
| 3. near-duplicate 启发式 | 展示已拍板、规则待确认 | 非阻断徽标 + 展开 front/back/tags 对比；规则收敛为非空 `front` 归一指纹相等单规则（自校修正，见 §4） | §0.2-12、§6.4 |
| 4. 逐卡勾选与旧卡软删 | 随方案 a | 支持子集勾选确认；derived 软删严格遵守同 `targetOldCardId` 全组选择规则，所有选中写入放一个事务 | §0.2-4/5、§7.1、§7.4 |
| 5. 跨会话相似不成卡 | 与 TD-033 另议 | 继续与 TD-033 分开立项；本链路自身幂等键经 `discriminator` 纳入 `point` 与稳定 `originToken`，不新增同 front 碰撞 | §0.2-12、§7.3、§10.1 |
| 6. 入口位置 | 待确认 | 会话页顶部工具栏/「更多」菜单「会话成卡」，受 `capability.manual` 控制；不挂单条 assistant 消息，保留原单回复入口 | §0.2-2、§3.2 |
| 7. 能力位口径 | v1 写 `autoMemoryEnabled` | 改为 `capability.manual`（UI hook + 服务两次复核 `resolvePolicy`），尊重会话 `off` | §0.2-2、§3.2、§7.1 |
| 8. 组归属 | 待确认 | 新卡固定独立 B 卡（`groupId=null`、`seq=1`，`FlashCard` 无 `mode` 字段），不跟随 `groupModeFor`；不软删模式 A 组成员 | §7.3、§7.1 |
| 9. 库卡删除建议 | 待确认 | v1 不开放 AI 独立库卡删除建议；`removals` 只删未入库草稿；旧卡软删只来自用户 `replace-old` 确认或既有管理面板手动软删 | §0.2-11、§4.3 |

另：首轮触发方式定为打开面板先本地召回旧卡（0 次 AI 请求），用户点「整理本次对话」或发送首轮指令后才调 Composer（v2 §0.2-3）。

---

## 4. v2 定稿自校追加修正（本次固化一并写入）

1. **解析器与跨轮完备性职责分离**（自校发现 1）
   - 问题：`parseSessionCardingOutput(text: string)` 签名只拿文本、拿不到上轮 `currentCandidates`，若把「上轮每个 ID 恰好出现一次、未知 ID、相对上轮 `source/targetOldCardId` 不变」写成解析器职责，签名与单测都无法成立；原稿还把 `removals` 的 `source` 一致性、长度依赖上轮也混在解析规则里。
   - 定稿落点：解析器只做单批 JSON/字段类型与长度/单条字段自洽与批内 ID 冲突（含 `candidateId` 省略但 `status='keep'`、`removals` 带 `targetOldCardId/targetCandidateId` 拒绝）；跨轮完备性、未知/自造 `candidateId`、相对上轮的 `source/targetOldCardId` 一致性、`removals.length ≤ 上轮活动数`、apply 后 >30 全部在 `applySessionCardingOutput` 第 1 步/第 4 步执行，失败返回 `{ok:false, reason:'invalid_output', detail}` 且 state 不变。适配器只对单批解析失败抛 `SessionCardingComposeError('invalid_output')`。见 v2 §4.3-2/3/7/8/11、§4.4、§5.2、§8.1、§9.1-1/2。
2. **near-duplicate 不使用不存在的 `card.point`**（自校发现 2）
   - 问题：`FlashCard` 接口只有 `front/backText/tags/snapshot` 等字段，**没有 `point`**（`web/src/learning/ports/cardPort.ts:103-146`）。v2 初稿第二条 `card.point ?? ''` 判 point+tag 实际恒空，测试项「point+tag 命中」不可实现。
   - 定稿落点：删除第二条规则，只保留非空 `normalizeFingerprintText(card.front) === normalizeFingerprintText(draft.draftFront)`，非阻断徽标与展开对比不变；跨 front 语义判重留给 AI 参考旧卡摘要与 TD-033。见 v2 §6.4、§9.1-8。
3. **字段遗漏与接口对齐补齐**
   - `SessionCardingActiveCandidate` 显式补 `originToken: string`（指纹公式曾引用它但实体清单漏列，并清理原 §7.3 残留的分支犹豫草稿段落与 `originKey` 命名）、`quoteMessageId?: string`、`sourceMessageIds?: string[]`，`anchorSnapshot` 显式含 `transcriptItems`（否则 §7.2 C 无法在快照全部消息中唯一搜索 quote）。
   - wire `rewrite` 补 `sourceMessageIds` 规则（≤8 非空字符串、超限判 `invalid_output` 不静默 slice），`removals` 项补可选 `explicitTarget?: boolean`（protected remove 提议依赖它）。
   - `CardBatchCommitPlan` 补 `committedAt: number`（正文提到但接口漏列），并定稿软删写回使用 `plan.committedAt`；`expectedIdempotencyKeys` 明确逐项等于 `cardsToPut[i].idempotencyKey`。
   - 新卡实体明确写 `source.sourceHash` 与 `idempotencyKey = buildIdempotencyKey(source)`、扁平 `sourceKind='chat' / sessionId / replyMessageId`，通过 `checkSourceConsistency`；`commitCardBatch` 按 `idempotencyKey` 索引预检的正是 `FlashCard.idempotencyKey`（而非裸 `sourceHash`）。
   - 去掉不存在的 `FlashCard.mode` 字段表述（独立 B 卡以 `groupId=null` 表达）；`SessionCardingComposer` 签名统一为 `compose(input, signal?: AbortSignal)`；prompt 紧凑候选表示去掉易与 wire `status: keep|rewrite` 混淆的 `status` 键。

---

## 5. 遗留待办与待探索去向

全部代码施工待办（T1–T7）、待探索问题（E1–E9：跨轮完备性模型漏回显率、`explicitTarget` 中文命中/误报、28k 预算触发率、标签冷启动与符号标签边界、历史 tags-only 保护漏判、窄 near-duplicate 与 TD-033、回收站冲突路径、模式 A 替换诉求、回滚已确认草稿 UI 提示）与分层待验证证据清单，已集中登记在 v2 定稿文档 **§11**，本文件不另起平行清单。本轮按 Owner 要求不执行上述代码与探针事项。
