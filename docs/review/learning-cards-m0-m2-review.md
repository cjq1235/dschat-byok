# APPROVE

> 增量一（规则与存储基础，M0–M2）独立验收报告。验收人未参与实现；只读产品源码 / 测试，未改产品代码、未出包、未 push、未读取/打印凭据。
> 工程：`/home/user/Doubao/chats/729305557991426/chat-app/`；实现说明 `work/learning-increment1/implementation.md`、基线 `work/learning-increment1/baseline.md`；设计基线根目录 `deepchat-global-memory-cards-plan.md` / `deepchat-global-memory-cards-review.md`。
> 验收日期：2026-12-25。

**一句话结论**：四项门禁（type / lint / test / build）实跑全绿，规则层、CardPort、IDB v12 四新 store、策略解析、成卡门槛、严格组状态机、幂等键、本地背景拼装与归档合并口径与设计基线一致；8 组独立反例探针全部通过，未发现阻断性缺陷，既有聊天链路零回归。

---

## 1. 门禁实跑记录（独立复跑，未采信实现自述）

| 门禁 | 命令（`chat-app/web/`） | 真实结果 | 退出码 |
|---|---|---|---|
| 类型检查 | `pnpm type`（`tsc -p tsconfig.json`） | 无类型报错 | 0 |
| 代码检查 | `pnpm lint`（`oxlint src test rspack.config.ts`） | **0 warning / 0 error**，186 文件 | 0 |
| 单测 | `pnpm test`（node:test + tsx，`test/*.test.ts`） | **181 通过 / 0 失败 / 0 跳过**（duration ≈ 8.46s） | 0 |
| 生产构建 | `pnpm build`（rspack production + licenses 归集） | 编译成功（10.35s）；`dist` **284 文件 / 5.7M**；licenses 131 条目 | 0 |

### 1.1 测试计数与旧断言核对

- 既有 18 个旧测试文件**全部保留**（`attachmentsGate / branches / compat / diagnostics / draftsPersistence / errors / historySchema / parseEvent / providersCodec / providersConfig / reply / scheduler / settingsIsolation / sse / storage / structure / utils / view`）。
- 除 `structure.test.ts` 外，其余旧测试文件 mtime 均为基线时刻（06:08），未被改动；抽查 `reply` 32 断言、`branches` 14、`sse` 11、`providersConfig` 23、`providersCodec` 24、`errors` 26、`storage` 13、`view` 18，断言密度健康。
- `structure.test.ts` 被扩展：原有 3 条方向规则断言（协议层反向依赖 / 展示层直连协议层 / Provider 域层反依赖展示）保留未删，新增 2 条学习域方向断言（`learning/services/` 不依赖展示/协议/存储适配；`learning/ports|protocol/` 不依赖规则实现/存储适配），并把新规则模块加入 `PURE_MODULES` 白名单（`test/structure.test.ts:150-183,189-227`）。
- 新增 12 个测试文件 + 夹具 `learningFixtures.ts`，实测计数：

| 新测试文件 | 用例数 |
|---|---|
| learningSrs | 13 |
| learningVisualRegistry | 11 |
| learningGroupMachine | 12 |
| learningPolicy | 8 |
| learningBlocks | 7 |
| learningEligibility | 6 |
| learningCardPort | 6 |
| learningArchive | 6 |
| learningBackgroundFill | 5 |
| learningExport | 5 |
| learningIdempotency | 5 |
| mermaidContract | 4 |

- 说明：`baseline.md` 分布表逐项相加为 90，与其自述 91 存在 1 例记账出入（基线文档问题，非产品缺陷）；本轮以全量实跑计数为准。

---

## 2. 源码核查（路径:行号）

### 2.1 IDB v11→v12 与四新存储

- `src/services/chat/db.ts:12` `DB_VERSION = 12`（基线 11）。
- 既有 5 个 store（`sessions / sessionSummaries / files / sessionsStaging / filesStaging`）结构与读写未改写；升级回调只补缺存储/索引，不迁移旧消息（`db.ts:100-112`）。
- 四新 store（`db.ts:35-73`）：
  - `cards`：索引 `sourceKind / groupId / due / status / deletedAt / orphan / replyMessageId / workspaceId / idempotencyKey`（`db.ts:38-48`）；
  - `cardGroups`：索引 `sourceKind / sealed / state / workspaceId / sessionId`（`db.ts:54-60`）；
  - `learningWorkspaces`：索引 `archived / deletedAt`（`db.ts:63-67`）；
  - `learningQas`：索引 `workspaceId / replyMessageId`（`db.ts:69-73`）。
- 升级回调 `ensureStore` 仅补缺，已存在则取事务内既有存储（`db.ts:115-131`）；`getSharedDB()` 供卡片适配复用同一连接（`db.ts:140`）。
- 旧会话 CRUD 函数（`saveSession / renameSession / deleteSession` 等）抽查未改语义；附件引用计数清理逻辑未动。

### 2.2 实体模型与 CardPort

- `src/learning/ports/cardPort.ts`：`SourceKind='chat'|'learning'`（:11）、`Strategy` 五值（:14）、`CardStatus` 含 `candidate`（:20）、`GroupState` 六态（:23-30）、`FlashCard`（:91）、`CardGroup`（:134）、`LearningWorkspace`（:160）、`LearningQa`（:176）。
- 扁平索引字段已落地：`FlashCard.sourceKind / sessionId / replyMessageId / workspaceId`（`cardPort.ts:127-130`），与 IDB keypath 对齐（上一轮审核 N4 已闭环）。
- `CardPort` 接口覆盖卡片/组/工作区/QA 记录读写、软删恢复、幂等键查重、按组/会话/工作区/回复查询、候选列表（`cardPort.ts:196-229`）。
- 内存夹具 `src/learning/storage/memoryCards.ts:38-132` 与 IDB 适配 `src/learning/storage/indexedDbCards.ts:50-166` 实现同一接口；IDB 适配经 `getSharedDB()` 访问 v12 库，不直连既有聊天 store。

### 2.3 策略解析（off / manual / semi-auto / auto）

- `src/learning/services/cardPolicy.ts:92-108` `resolvePolicy`：
  - `cardsEnabled=false` → 三列全 ×（:93-95）；
  - `off` → `{auto:false, candidate:false, manual:false}`，**不被全局 `manualCardAllowed=true` 兜底**（:97-98，上一轮 N1 已闭环）；
  - `inherit` 跟随 `defaultStrategy`；`manual` 仅手动列挂 `manualCardAllowed`；`semi-auto` 候选列挂 `autoMemoryEnabled`；`auto` 自动列挂 `autoMemoryEnabled`（:99-106）。
- 锁定常量（`cardPolicy.ts:35-49`）：候选 TTL 7 天、回收站 30 天、超大组 30、模型背景默认关、模式 B auto 默认关。覆盖前缀 `chat-demo:cards:session:` / `learning:cards:workspace:`（:52-53），与草稿前缀隔离。
- 单测 `learningPolicy.test.ts` 8 例覆盖：默认决策、总开关关闭、off 不兜底、inherit 两条路径、四策略手动位独立、`manualCardAllowed=false`、`autoMemoryEnabled=false`。

### 2.4 成卡门槛（含 stopped 口径）

- `src/learning/services/cardEligibility.ts:70-98`：`error / pending / streaming` 拒绝；`isRefusal / stopReason==='refusal'` 拒绝；模板拒绝；空正文拒绝；仅工具块拒绝；`stopped` 且有正文**仅 manual 可成卡**，auto/semi-auto 拒绝（:80-83）；`done` 后模式 B 挖空卡不自动（:88-95）。
- 未虚构 `incomplete` 枚举（:16，`ReplyStatus` 仅 `pending/streaming/done/stopped/error`）；原因码带文案（:53-63）。
- 单测 `learningEligibility.test.ts` 6 例覆盖 done 三方式、stopped 仅手动、error/pending/streaming、refusal/模板/空/工具块、D4 模式 B 挖空、原因码文案。

### 2.5 幂等键与来源一致性

- `src/learning/services/cardIdempotency.ts`：FNV-1a 32 位指纹（:15-22）；键 `chat:<sessionId>:<question>:<reply>:<hash>` / `learning:<workspace>:<qaRecord>:<reply>:<hash>`，前缀隔离（:31-49）；`checkSourceConsistency` 禁止聊天标识与学习域标识混用（:54-68）：chat 缺 sessionId/question/reply 拒绝、不得带 `qaRecordId`；learning 缺 workspace/qaRecord 拒绝、不得引用 chat sessionId/questionMessageId。
- 端口层 `findByIdempotencyKey` 按键查重（`memoryCards.ts:61-63`、`indexedDbCards.ts:80-82`）。

### 2.6 严格组状态机（模式 A）

- `src/learning/services/groupMachine.ts`：
  - `activeCards` 排除软删/孤儿/暂停卡（:34-43）；`missingCardIds` 登记组内缺失（:46-49）；
  - `evaluateRound`：任一 active 卡 again/hard/未答 → 整组 failed；缺卡（missingIds 非空）即使全好也**强制 failed**，不得自动 passed（:83-131，:118-121）；
  - `applyRoundResult`：passed 整组按组间隔靠拢；failed 整组 `failedRounds+1`、active 卡按失败档重排置顶后回 reviewing，未答按 again 处理；非 active 卡不被悄悄推进（:145-186）；
  - `canTransition` 非法迁移返回 false（:62-77）；`sealGroup` building→reviewing（:189-196）；`shouldSeal` 96h 到点判定（:57-59）；`isOversized` 30 卡软上限（:52-54）。
- SRS 规则平移自 vibe：96h 窗 `WINDOW_MS`（`srs.ts:25`）、α=0.5、±15%（:27-29）、ease 初值 2.5/下限 1.3（:30-31）、日新卡上限 20（:33）、组间隔中位数仅取 review 稳定卡 ≥2 张（:86-92）、分型（:149-164）、挖空（:174-195）、SM-2 四档（:203-257）、`shouldAppend`（:260-263）、`pickNewCards`（:266-275）。

### 2.7 本地背景拼装（无模型调用）

- `src/learning/services/backgroundFill.ts`：`needsContext` 短句/指代/无实体判定（:16-23）；`localBackgroundFill` 仅用可见上下文与 `sourceRefs` 拼装，不改写原话（:41-53）；模型适配器为接缝 `BackgroundModelAdapter`（:56-58），`modelBackgroundFillEnabled` 默认关（:61-63）。
- 全 `src/learning/` grep 无 `fetch / streamMessage / activeProvider / XMLHttpRequest / WebSocket / 动态 import(`，规则层零出站、零网络直连。

### 2.8 归档映射 v3→v4 与导入保进度

- `src/learning/services/archiveMapping.ts`：学习域分区版本 `LEARNING_ARCHIVE_FORMAT_VERSION = 4`（:17）；条目名 `learning_workspaces/qas/groups/cards.json`（:20-25）；`isV3Archive` ≤3 判旧版（:36-38）；`fromArchiveLearning` 宽松校验、损坏记录丢弃（:60-73）。
- `mergeImportedCard`（:88-116）：本机无记录 → `inserted`；本机已有 → 调度字段 `status/interval/ease/due/reps/lapses/lastRating/history` **以本机为准不覆盖**（:101-105），仅补本机为空的内容字段；内容齐全 → `kept`。
- 运行时 ZIP/暂存事务/格式号提升接线明确留增量二（`implementation.md:52`），本阶段 `history/format.ts` 仍为 v3，未提前改动既有聊天归档链路。

### 2.9 Mermaid 专项锁与既有聊天零回归

- 新增 `test/mermaidContract.test.ts` 4 例静态契约：围栏 `toLowerCase()==='mermaid'` 大小写不敏感（:17-20）；懒加载/strict/`startOnLoad:false`/抑制错误渲染/串行队列/图片标签转义（:22-31）；学习域不引入/复刻 mermaid（:33-50）；用户消息纯文本不渲染 Markdown（:52-55）。
- `mermaid.ts / MermaidDiagram.tsx / CodeBlock.tsx / UserMessage.tsx` mtime 均为基线时刻，触发与渲染语义未改；Provider 门面 `src/services/providers/index.ts:6-8` 禁自动切换/换 Key/跨通道重试约束未动；草稿前缀、附件引用计数、语音/SSE/分支树归一相关源码未改。

---

## 3. 独立反例探针（`work/reviews/increment1-probe.ts`，非产品测试，未并入 `web/test/`）

探针经 tsx 直连规则层/内存夹具执行，8 组反例全部通过：

| # | 反例构造 | 结果 |
|---|---|---|
| 1 | **模式 A 单卡悄悄推进**：3 张 review 卡，c1=good、c2=again、c3=good，整组 failed | PASS：c1/c3 虽评 good，仍随整组回 `learning`（again 档 10min），未留在 review 推进；`failedRounds=1`、组状态 `reviewing`；非 active 卡不被推进 |
| 2 | **96h 封口绕过**：窗口内追加 / 超窗追加 / 已封口 / null 组 | PASS：窗口内 `shouldAppend=true`，超窗 false；`shouldSeal` 超窗 true、窗口内 false、已封口 false；`shouldAppend(null)=false` |
| 3 | **跨会话伪造 / 重放**：chat 源带 `qaRecordId`；learning 源带 `sessionId/questionMessageId`；缺字段；同来源两次构造键 | PASS：混用锚点全部拒；chat/learning 键前缀隔离；重放键确定性稳定 |
| 4 | **clear 学习域与聊天域混淆**：会话级联 vs 工作区级联 | PASS：`deleteCardsBySession` 只软删聊天卡，不动学习卡；`deleteCardsByWorkspace` 反之；内存夹具域隔离成立 |
| 5 | **导入覆盖本机进度**：本机 review/interval 86400000/ease 2.1/reps 7/history 1 条，归档为 new/空调度 | PASS：合并后本机调度字段原样保留；空内容字段补齐为 `merged`；本机内容齐全 → `kept`；无本机记录 → `inserted` |
| 6 | **策略 off 兜底 / 总开关**：off 下全局手动位 true；总开关关闭；`autoMemoryEnabled=false` 的 semi-auto | PASS：off 三列全 ×；总开关关闭全 ×；候选关闭但手动列保留 |
| 7 | **stopped 门槛**：stopped+正文；error/pending/streaming；refusal/模板/空/工具块；模式 B 挖空 auto | PASS：stopped 仅 manual 可成卡；其余状态按明细表全拒；模式 B 挖空 auto 拒绝 |
| 8 | **端口幂等重放**：同幂等键重复 `saveCard` | PASS：`findByIdempotencyKey` 只返回一条，列表无重复卡 |

> 探针过程中修正了 3 处探针自身问题（被软删卡需 `includeDeleted:true` 才能查到；夹具覆盖 `source` 时需显式清掉 chat 锚点字段；merged/kept/inserted 三分支用例构造），均非产品代码缺陷。

---

## 4. 非阻断观察项（不构成本轮返工，建议增量二前落定）

- **O1 背景上下文轮数与设计基线有出入**：`backgroundFill.ts:49` 取 `priorContext.slice(-3)`（最多 3 轮），方案 §6.4 写「默认上 1 轮、最多 2 轮」；`learningBackgroundFill.test.ts:24` 当前锁定 3 轮。建议统一方案措辞或代码取值。
- **O2 IDB 级联未批量化**：`indexedDbCards.ts:103-121` 级联遍历全量卡片逐条 `put`，未用批量事务；增量一数据量小可接受，M3+ 接入真实会话删除时建议合并到事务。
- **O3 SVG 清洗/渲染留 M4**：`protocol/diagramBlock.ts` 仅固定类型接缝，图卡 SVG 白名单净化、渲染单测未落地（`implementation.md:53` 已列未闭环）；需在 M4 前补净化契约，避免新注入面绕过既有 Link/Mermaid/KaTeX 边界。
- **O4 夹具构造注意点**：`makeCard` 覆盖 `source` 时会与基础源字段合并；后续服务层构造学习卡时不得残留 chat 锚点字段（`checkSourceConsistency` 已在端口侧拦截）。
- **O5 归档运行时未接线**：`format.ts` 仍 v3，v4 分区读写、暂存事务、导入往返属增量二范围；本轮仅规则映射就位，未在真实 IDB/ZIP 路径上验证。
- **O6 真机/真实 IDB 未验证**：沙箱无浏览器/真机，v12 升级回调、老 WebView 兼容、复习队列滚动与离线查看留真机 TBD（与 `implementation.md:51` 一致）。
- **O7 合并口径细节**：`mergeImportedCard` 不显式合并入站 `deletedAt`/`orphan`（本机 orphan 保留）；增量二接导入前确认该口径符合预期。
- **O8 基线记账出入**：`baseline.md` 分布表相加 90 与自述 91 差 1 例，建议后续基线文档复核。

## 5. 阻断项（REWORK）

无。未发现数据丢失、重复成卡、跨域误删、来源伪造、安全注入或不可施工项；规则层单向依赖、纯函数白名单、Mermaid 契约、既有聊天链路回归红线均满足增量一（M0–M2）范围。

## 6. 只读约束说明

- 本轮仅读取三工程源码、测试与既有规划/评审文档；未修改任何产品源码、测试与壳工程，未新增产品测试来放行门禁。
- 未出包、未 push、未读取/打印任何 API Key、请求头或凭据；新规则/测试/夹具与 `dist` 产物中经 grep 无 Bearer/sk-/secret/口令/本机绝对路径泄漏。
- 独立探针证据留存于 `work/reviews/increment1-probe.ts`；临时调试脚本已清理。
