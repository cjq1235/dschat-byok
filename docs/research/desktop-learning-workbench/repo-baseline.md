# 仓库基线与集成约束调研（desktop-learning-workbench）

> **调研性质**：本文件仅为只读调研 / 设计前置摸底，**未编写任何产品代码或探针代码，未修改任何共享产品文件，未执行任何 git 写操作**（无 add / commit / push / PR / 合并）。
> **基线**：分支 `docs/desktop-learning-workbench-plan`，基线提交 `4800fdd`（起步时 `git log --oneline -1` 实测）；下方「工作区无改动」是**起步阶段的只读基线快照**（起步时 `git status --porcelain` 实测，除既存未跟踪目录 `web/.github/`（`web/.github/workflows/`，按入库纪律不得增删）外无改动）。此后本主题新增的计划 / ADR / 调研 / 审核文档不属于产品代码改动，也不改变该只读基线；**当前工作区状态以组织者最终 `git status` 为准**，本文件不据此快照推断后续改动。
> **验证边界**：本轮为静态读码核对，**未做真机验证、未接真实账号 / 真实模型回归、未重跑 `pnpm type/lint/test/build` 门禁**。文档中引用的单测计数、APK 哈希、真机结论均来自 `docs/handoff.md` / `docs/tech-debt.md` 等既有台账，未在本轮复跑；凡源码未直接证实或需运行时验证的结论，均标注「待 P0 契约探针验证」。
> **事实支撑**：每条契约结论给出仓库相对路径、行号或符号锚点；行号以基线 `4800fdd` 磁盘快照为准。

---

## 0. 调研范围与方法

- 已完整 Read：`AGENTS.md`、`docs/architecture.md`、`docs/decisions.md`、`docs/handoff.md`、`docs/tech-debt.md`；按需核对 `web/src` 下会话 / 协议 / Provider / 学习域 / 存储 / SVG 流水线实现，以及 `docs/plan.md`、`docs/feature-matrix.md`、`docs/2026-12-29-cards-export-svg-spec.md`、`docs/2026-12-30-post-review-cleanup-plan.md` 的相关段落。
- 参考工程（只读对照，未回写）：vibe-learning `desktop/`（`core/` 规则 / 抽象层、`app/` 交互层，`/home/user/Doubao/chats/729305557991426/desktop/`）。
- 未覆盖：`shell-android/` 原生壳细节、`work/` 探针脚本与历史证据目录、`deliver/` 产物；这些与本调研的 PC 薄壳 + Go Learning Runtime 接缝设计只做边界引用。

---

## 1. 当前架构与必须保持兼容的契约

### 1.1 总体拓扑与分层（现状）

现状（基线 `4800fdd`）为「纯静态前端 `web/` + 安卓 WebView 薄壳 `shell-android/`」，无自建后端、无账号、无云同步、无服务端留存（`docs/architecture.md` §1、§5；`AGENTS.md` §4 硬约束 6）。该「无云同步」是当前基线事实，不是对提案方向的永久约束；提案中的可选 E2EE 加密同步属旧条款的有限复评范围，见 §4 末行，本轮调研不预断其落地结论。

单向依赖：展示层（`components/`、`app/`）→ 领域层（`services/chat`、`services/` 纯规则、`learning/services`）→ 协议层（`services/api`、`services/providers`）；副作用收口到适配层（`services/storage`、`services/adapters`、`speech`、`diagnostics`）。分层方向由结构测试 `web/test/structure.test.ts` 固化（纯静态扫描 import 边；已知边界见 TD-016，运行时拼接模块名不可静态解析）。

关键目录（`web/src/`）：

| 层 | 路径 | 代表符号 |
|---|---|---|
| 协议 / 出站门面 | `services/providers/` | `streamActiveMessage`、`activeProvider`、`verifyActiveCredential`（`services/providers/index.ts:30,23,48`） |
| 协议归一 | `services/api/` | `CreateMessageRequest`、`MessageStreamEvent`（`services/api/types.ts:175,213`）；`parseEvent.ts`、`sse.ts`、`client.ts` |
| 会话领域 | `services/chat/` | `store.ts`（编排入口）、`reply.ts`、`branches.ts`、`types.ts` |
| 学习领域 | `learning/services/` | `cardService.ts`、`cardAiComposer.ts`、`cardEvidence.ts`、`workspaceQa.ts`、`svgReview.ts`、`srs.ts` |
| 学习端口 | `learning/ports/` | `CardPort`、`InteractiveCardComposer`、`SqlitePort`、`SvgLayoutProbePort` |
| 存储端口 | `services/storage/` | `KvPort`、`SessionPort`（`services/storage/ports.ts:9,22`）；内存夹具 `storage/memory.ts` |
| 适配层 | `services/adapters/`、`services/storage/` | `SchedulerPort`（`adapters/scheduler.ts:6`）、`VisibilityPort`（`adapters/visibility.ts:2`）、`localKv`（`storage/localKv.ts:29`）、`indexedDbSession` |

### 1.2 必须保持兼容的存储端口：SessionPort / KvPort / CardPort

#### 1.2.1 KvPort（键值 / 凭据 / 设置）

- 锚点：`services/storage/ports.ts:9` `export interface KvPort { getItem; setItem; removeItem }`。
- 浏览器默认实现 `storage/localKv.ts:29` `localKv`；存储不可用时静默退化为内存态（`docs/architecture.md` §2.4）；内存夹具见 `storage/memory.ts`。
- 设置与凭据经 KvPort 持久化，键名常量集中在 `services/settings.ts:47` `KEYS`：
  - 凭据隔离键：`chat-demo:api-key-anthropic`（`:51`）、`chat-demo:api-key-openai`（`:54`）；旧 `chat-demo:api-key` 仅用于一次性迁移（`:49`）。
  - 通道 / 端点 / 模型 / 额外头键：`anthropicBaseUrl`、`anthropicModel`、`openaiApiKey`、`openaiBaseUrl`、`openaiModel`、`anthropicHeaders`、`openaiHeaders`（`:52,:53,:55,:56,:59,:60`）。
  - 其余：`systemPrompt`、`safetyLevel`、`thinking`、`search`、`locale`、`themePreference`、`ttsVoice`、`debugPanel` 等（`:57,:58,:65,:66,:61,:63,:64,:68`）。
- **兼容要点**：设置 / 凭据存储留在现有 `web/` 侧，沿用同一 KvPort 语义（键名、隔离、脱敏）；Go 运行时不另立凭据存储、不绕过隔离键，出站凭据经注入取得（ADR-005 决策 4 风控约束）。

#### 1.2.2 SessionPort（会话 / 消息 / 附件原件 / 导入暂存）

- 锚点：`services/storage/ports.ts:22` `export interface SessionPort`。
- 方法面：`loadSessionSummaries`、`loadSession`、`saveSession`、`renameSession`、`deleteSession(id, preserveFileIds?)`、`loadFile`、`clearStaging`、`addStagingSessions`、`saveStagingFiles`、`updateStagingFileTypes`、`commitStaging(learningBatch?, preserveFileIds?)`（`ports.ts:23–46`）。
- 浏览器适配 `storage/indexedDbSession.ts`（委托 `services/chat/db.ts`）；DB 版本 `DB_VERSION = 12`（`services/chat/db.ts:13`），会话 / 摘要 / 文件 / 暂存五存储与学习四存储共享该库（ADR-008 决策 4）。
- `commitStaging` 已支持把学习批次并入同一提交事务，失败整体回滚（`ports.ts:43–46`；ADR-011 决策 2）。
- **兼容要点**：会话原件是 Blob 引用式（`StoredFile { id, blob }`，`ports.ts:16–19`）；卡片图片引用计数经 `preserveFileIds` / `SessionPort.loadFile` 校验（`learning/storage/serviceRoot.ts:23`）。**存储归属边界**：会话 / 附件 / 卡片存储留在现有 `web/` 侧；Go Runtime 不重建会话 / 学习存储，不直读直写 IndexedDB。任何后续 additive schema、跨进程桥或 ZIP v5 归档桥梁须另批 ADR / 探针后再定，当前不作为直读理由。

#### 1.2.3 CardPort（卡片 / 候选 / 组 / 工作区 / QA）

- 锚点：`learning/ports/cardPort.ts:220` `export interface CardPort`。
- 实体模型（同文件）：`FlashCard`（`:103`）、`CardGroup`（`:149`）、`LearningWorkspace`（`:176`）、`LearningQa`（`:192`）、`LearningImportBatch`（`:212`）。
- 方法面：卡片 `listCards/getCard/saveCard/deleteCard/restoreCard/findByIdempotencyKey`；组 `listGroups/saveGroup/deleteGroup/cardsByGroup`；级联 `deleteCardsBySession/deleteCardsByWorkspace/listCandidates`；学习域 `listWorkspaces/saveWorkspace/deleteWorkspace/listQas/saveQa/deleteQa/cardsByAnswer`；批次 `commitLearningBatch(batch)`；图片引用 `listImageFileIds()`（`cardPort.ts:222–259`）。
- 来源锚点二分（ADR-008 决策 1）：`SourceKind = 'chat' | 'learning'`（`:6`）；聊天卡锚 `sessionId/questionMessageId/replyMessageId`，学习卡锚 `workspaceId/qaRecordId`；幂等键前缀 `chat:` / `learning:` 不互通（`cardPort.ts:83–100`；ADR-008 决策 1）。
- 生产适配 `learning/storage/indexedDbCards.ts`；组合根 `learning/storage/root.ts:12` `getCardPort()` 惰性单例；测试缝 `__setCardPortForTest`（`root.ts:20`）。
- **兼容要点**：新 Runtime 复用时，卡片 / 候选 / 组 / QA / 调度字段（`status/interval/ease/due/reps/lapses/history/lastRating`）语义必须保持；软删可恢复、来源级联、幂等查重是既有契约（ADR-008/009/010/012）。**卡片 / 候选 / 组 / QA / SRS 调度存储留在现有 `web/` 侧**；Go Runtime 默认不建第二套 SRS，也不落卡片调度副本。

### 1.3 Provider / BYOK 双通道契约

#### 1.3.1 门面与统一内部模型

- 门面：`services/providers/index.ts:30` `streamActiveMessage(body, signal, onActivity?)` 按活动通道路由；`activeProvider()`（`:23`）纯选择不发请求；`verifyActiveCredential`（`:48`）、`verifyEnteredApiKey`（`:64`）校验凭据但不切通道、不回退。
- 上层只消费统一 `CreateMessageRequest`（`api/types.ts:175`）与 `MessageStreamEvent`（`api/types.ts:213`），不感知 Anthropic / OpenAI 差异（`docs/architecture.md` §2.3.1）。

#### 1.3.2 双通道与能力声明

- 通道标识：`ProviderId = 'anthropic' | 'openai'`（`services/providers/config.ts:9`）。
- 能力位：`ProviderCapabilities { files, speech, tools }`（`config.ts:101–105`）；Anthropic 线三者全 true（`:108`），OpenAI 线三者全 false（`:118`）；`capabilitiesFor(provider)`（`:124`）。
- 风控约束（ADR-005 决策 4，代码落地于门面与设置层）：
  - 切换通道必须是显式用户操作；**禁止自动切 Provider、自动换 Key、跨通道重试 / 回退**（`docs/decisions.md:119–121`）。
  - 各通道端点 / Key / 额外头隔离持久化，不隐式继承或混用（`config.ts:12–18`；`services/settings.ts:29–34`）。
  - OpenAI 通道下附件 / 语音 / 联网入口按能力声明禁用，编排与补传在服务层短路，不先向 Anthropic Files 端点发请求再丢弃（`docs/architecture.md` §2.3.1；`store.ts` 附件补传短路规则见 §2.2.2）。
- 默认端点与模型：`DEFAULT_ANTHROPIC_BASE_URL` / `DEFAULT_OPENAI_BASE_URL`（`config.ts:21,22`）；模型预设 `ANTHROPIC_MODELS` / `OPENAI_MODELS` 同为 `['deepseek-flash', 'deepseek-v4-pro']`（`:24,27,32`）。
- **兼容要点**：普通聊天 BYOK 继续走浏览器 / WebView 直连，Runtime 不读聊天 Key、不作普通聊天转发后端；若 Runtime 在新域（学习工作台本地 / 远端编排）自持出站，须复用同一「Provider 抽象 + 显式切换 + 凭据隔离 + 能力位短路」纪律，出站凭据经注入取得、不另立秘密存储，能力位语义（files/speech/tools）与失败零自动重试口径需对齐（缺口见 §3）。

### 1.4 web_search / read_url 工具契约

- 请求工具声明：`services/chat/store.ts:58` `serverTools(search, toolsEnabled)`：
  - `toolsEnabled=false` 时返回 `[]`（`:62–64`）；
  - 恒声明 `deepseek_read_url`（`:65–67`）；`search=true` 时追加 `deepseek_web_search`（`:68–70`）。
- 协议类型：`DeepseekWebSearchTool`（`api/types.ts:164`）、`DeepseekReadUrlTool`（`api/types.ts:170`）；请求体 `tools` 字段（`api/types.ts:180`）。
- 归一事件：`server_tool_use`、`web_search_tool_result`、`web_fetch_tool_result`、`citations_delta`（`api/types.ts:213` 起；`parseEvent.ts:50,84,114`）。
- 历史回传口径：仅 `read_link` 块及其结果带有效签名才回传；其他历史工具块不回传（`docs/architecture.md` §2.2.2「历史回传」；`history/toLocal.ts:55,57,69`）。
- 卡片证据归一：`learning/services/cardEvidence.ts:34` `collectWebSources(blocks)` 只保留 HTTP(S) 来源，密文 / 签名 / thinking / 工具错误载荷不进 AI 输入；`:26` `filterSafeWebSources` 二次过滤。
- **兼容要点**：搜索 / 读链接是服务端工具，不是本地执行的工具；新 Runtime 的「工具归属」划分必须区分「服务端声明的工具（web_search/read_url，随通道能力位）」与「客户端 / 运行时自持的工具」（§3.2 ToolOwnership）。

### 1.5 卡片 / Anki / SVG 边界

#### 1.5.1 成卡与人工确认链路（现状）

- 服务编排：`learning/services/cardService.ts:234` `interface CardService`，方法 `digestRound`（自动 / 候选消化）、`createManualCard`、`createManualCards`、`createDraftCards(drafts, source)`（`:245`）、`confirmCandidate`、`discardCandidate`、`gradeSingle`、`gradeGroup`、级联与策略读取。
- 定稿草稿（人工确认后入库）：`ConfirmedDraft { front, backText, kind, tags?, clozeText?, quote?, idempotencyDiscriminator? }`（`cardService.ts:115–126`）；来源锚点 `ChatSourceAnchor`（`:129–140`）。
- 对话成卡候选（面板内存态，确认前零写库）：`InteractiveCandidate { point, suggestedKind, draftFront, draftBack, quote }`（`learning/ports/interactiveComposer.ts:14–25`）；`InteractiveCardComposer.analyze(input)`（`:69–71`）；确认仍走 `createDraftCards`。
- AI 整理端口：`CardAiComposer.compose(input)`（`learning/services/cardAiComposer.ts:36–38`），产出 `AiCardDraft { front, backText, tags }`（`:11–15`）；失败类型 `CardAiComposeError`（`:19–27`），30 秒超时 `CARD_AI_TIMEOUT_MS`（`:4`）；失败零写入、不跨通道、不自动重试（ADR-012 决策 2）。
- 聊天生命周期钩子：`services/chat/learningHook.ts:45` `digestSettledReply`（回复收尾后映射消息 → 服务层）；`applyCardAiOutcome`（`:32`）回写错误态。
- 门槛规则：`learning/services/cardEligibility.ts`（对照 ADR-008 / spec §6.1）；组状态机 `learning/services/groupMachine.ts`（ADR-008 决策 6 / ADR-010）；96h 组归属硬边界（ADR-010 决策 1）。

#### 1.5.2 Anki 导出边界

- CSV 契约（ADR-012 决策 4）：UTF-8、逗号分隔、无表头、三列 Front/Back/Tags，Tags 空格分隔；`learning/services/exportCards.ts:49` `toAnkiCsv(cards)`；`exportCards(format: 'json'|'markdown'|'anki')`（`:58`）。
- apkg（F1/R3/R5 新增并存格式，不替代 CSV）：端口 `learning/ports/sqlitePort.ts:27` `SqlitePort`；映射 `apkg/apkgMapping.ts:196` `mapCardsToApkg`；导出准备 `apkg/apkgExport.ts:38` `prepareApkg`；组装 `apkg/apkgAssembler.ts`；sql.js 适配器 `learning/storage/sqlJsAdapter.ts`（懒加载 wasm）。
- 导出过滤口径：`deletedAt==null && status!=='candidate'`；suspended/orphan 照常导出；apkg 不落内部 ID（`spec §3.1`，`docs/2026-12-29-cards-export-svg-spec.md:51`）。
- 已知边界（未修复，不阻断）：TD-032（backText 转义边界）、TD-033（front 指纹重复边界），见 §6。

#### 1.5.3 SVG 边界

- 消息级图解：`services/chat/types.ts:47` `SvgIllustration { status: 'generating'|'done'|'failed', svg?, generatedAt, reviewMeta? }`；**仅 `done` 持久化 `svg`，在途 / 草稿 / 失败不落库**。
- 后台任务类型：`services/chat/svgJobTypes.ts:9` `SvgJobStatus`；`SvgJob` 内存态（`:31–63`，草稿 SVG 只在内存，绝不落库）；失败原因码 `SvgFailReason`（`:20–26`：`stage_timeout/timeout_total/review_rejected_exhausted/review_timeout_exhausted/aborted/provider_error`）。
- 流水线编排：`services/chat/svgPipeline.ts:101` `createSvgPipeline(deps)`；布局探测端口 `learning/ports/svgLayoutProbe.ts:14` `SvgLayoutProbePort.probe(svg)`；机器 / 结构守卫 `learning/services/svgSanitize.ts:75,101`；DOMPurify 净化 `svgPurifyConfig.ts` + 组件 `components/learning/SafeSvg.tsx`。
- 视图注册表：`learning/services/visualRegistry.ts:26` `register(kind, def)`，已登记 `draw/steps/tree/web/flow/compare/cause/analogy/layers/instance/timeline/scale/formula`（`:62–243`）；**裸 SVG 不走注册表结构化视图，回 `raw-svg` 块**（`cardService.ts:193–195`；spec §3.4 D9）。
- 纪律：不做 SVG → Mermaid 转换（ADR-009 决策 3；`SafeSvg.tsx` 注释）；未知视图类型走注册器拒绝路径。
- 成卡携带 SVG：`backBlocks` 追加 `{ type:'view', kind:'raw-svg', svg }`（`cardService.ts:193–195`）；门槛旗标 `hasSvgContent`（spec §3.3）。

#### 1.5.4 归档 / 备份边界

- 归档格式 `EXPORT_FORMAT_VERSION = 5`（`services/chat/history/format.ts:12`），兼容 v3 旧档（`MIN_EXPORT_FORMAT_VERSION = 3`，`:15`）；导入合并保留本机调度进度（ADR-009 决策 4 / ADR-010 决策 2）。
- 学习批次与会话记录并入单一 IDB 事务（ADR-011 决策 2；TD-029 沙箱 / 无头已验，真机待验）。

---

## 2. 新增 PC Tauri 2 薄壳 + 独立 Go Learning Runtime：接缝建议（设计 only）

> 本节只给接缝方向与约束，**不写实现、不定包结构、不选具体 Go 库**；所有跨进程边界均为待 P0 契约探针验证项。

### 2.1 现状可复用 vs 必须新划边界

| 关注点 | 现状归属 | 建议接缝方向（待评审） |
|---|---|---|
| 聊天前端 UI / 会话交互 | `web/` React 静态产物 | Tauri 2 壳加载方式（内嵌 WebView 加载静态产物 vs 独立渲染）需先拍板；现有 `web/` 产物的浏览器 / WebView 运行时假设（`document`、IndexedDB、localStorage、rAF、AudioContext）需在新壳逐项验证 |
| 出站模型调用 | `services/providers` 门面 + 浏览器 fetch/SSE | 普通聊天 BYOK 留在浏览器 / WebView 直连，Runtime 不读聊天 Key、不作转发后端；Runtime 仅在新域自持出站时复刻 Provider 抽象等价物：统一请求 / 事件模型、显式切换、凭据隔离、能力位短路，凭据经注入取得；**不应**在壳内做通道转发（对齐 ADR-003 / ADR-005 决策 4） |
| 卡片 / 学习编排 | `learning/services` + `CardPort` | 规则纯函数（门槛、分组、调度、幂等、证据归一）与端口契约可作规则参照；**存储适配层（IndexedDB / 内存夹具）不随 Go 侧重建**——会话 / 学习存储留在 `web/` 侧，Go Runtime 不直读直写 IndexedDB、默认不建第二套 SRS |
| 凭据 / 设置 | KvPort + `settings.ts` 键集 | 凭据 / 设置存储留在现有 `web/` 侧；Go 运行时出站仅经注入取得当次所需凭据，不另立秘密存储；键名、隔离、脱敏、不落日志 / 截图 / 交付包的口径沿用既有纪律 |
| 附件 / 卡片图片 | SessionPort Blob 引用 | 附件原件与卡片图片引用留在现有 `web/` 存储侧；Go Runtime 不持有附件 Blob、不重建文件库；跨进程文件句柄 / 引用清单如需打通须另批后再定（D5 引用式、不复制二进制原则不变） |
| Anki / SVG 产物 | 浏览器侧 sql.js / DOMPurify | apkg / SVG 产物生成位置待 ADR 明确；apkg 纯映射规则可作规则参照，wasm / 浏览器依赖不随 Go 侧重建；产物导出不构成第二套存储 |
| 可选 E2EE 云同步（提案方向，本轮未实施） | 现状无任何同步能力 | 仅作为后续独立 ADR / 契约探针议题；默认关闭；同步对象白名单排除 Token（API Key / 额外头 / 凭据）、代码依赖、构建缓存；密钥与敏感数据不进明文云端；本地 Go Runtime 不构成后端（复评范围见 §4 末行） |

### 2.2 薄壳纪律（对齐现有壳约束）

- 现有安卓壳纪律：壳只做容器 / 生命周期 / 返回键 / 最小权限，业务逻辑不进原生层（`docs/architecture.md` §2.5；ADR-004「不可测的原生栈不进主路径」）。
- 建议 Tauri 2 壳沿用同一原则：壳不承载聊天 / 学习规则、不做通道转发、不内置保活服务；原生能力（文件选择 / 落盘 / 系统主题 / 通知）经显式端口接缝暴露。**该方向与 ADR-002 备选「跨端壳（Capacitor/Tauri Mobile）——按需再议」、ADR-005 决策 2「不做桌面原生壳」存在显式冲突，复评范围见 §4。**

### 2.3 推荐接缝分层（候选，待 ADR 评审）

1. **规则层（参照基准，不在 Go 侧重建存储 / 调度）**：成卡门槛、证据归一、组状态机、幂等键、CSV / apkg 映射规则可作语言无关参照；**SRS 调度规则仅作口径参照，Go Runtime 默认不落地第二套 SRS**，调度存储留在现有 `web/` 侧。
2. **端口层（按归属切分）**：会话 / 卡片 / 凭据存储端口（`KvPort/SessionPort/CardPort`、`SqlitePort`、内存夹具）留在现有 `web/` 侧，**不向 Go Runtime 暴露直读直写接缝**；Go Runtime 端口仅限出站调用、Composer 调用、生命周期 / 取消 / 超时 / 审计等执行侧接缝；现有 `CardAiComposer/InteractiveCardComposer/SvgLayoutProbePort/SchedulerPort` 为执行 / 探测侧参照。
3. **适配层（进程内副作用）**：浏览器 / WebView / 桌面壳各自实现；**Go 侧仅重建自身执行 / 出站 / 生命周期（定时器 / 取消 / 可见性）/ 审计适配**，不重建存储、不碰 IndexedDB、不落地第二套 SRS。
4. **壳层（Tauri 2）**：窗口、文件对话框、落盘、系统集成；零业务规则。

### 2.4 接缝处必须先回答的开放问题（不预设答案）

- Go Runtime 与 `web/` 前端是同一进程内调用、本地 IPC，还是两个独立进程？执行 / 出站侧接缝各自如何实现（存储端口归 `web/` 侧，见 §1.2）？
- Go Runtime 与现有 DB v12 的关系：**默认不直读 / 直写 IndexedDB、不建第二套 SRS 或卡片 / 会话存储副本**；是否需要任何 additive schema、跨进程桥或 ZIP v5 归档桥梁，须后续另批 ADR / 探针后再定，当前不作为直读理由。
- BYOK 凭据 / 设置存储留在现有 `web/` 侧，沿用现有 KvPort 键集与隔离 / 脱敏口径；Runtime 出站凭据经注入取得，不另立秘密存储（钥匙串 / 本地文件等新存储位置仅在后续另批时评估）。
- 学习域问答（`workspaceQa.ts` 复用 `streamActiveMessage`）归属 `web/` 侧；Runtime 不承接制卡 / QA 会话，其在新域编排所需的出站通道复用方式另定。
- 可选 E2EE 同步是否纳入桌面壳 / Go Runtime 范围；若纳入，需冻结同步对象白名单（排除 Token / 代码依赖 / 构建缓存）、密钥归属、密文边界与离线优先合并策略；该能力默认关闭，待 ADR 复评后再议。

---

## 3. 新 AgentRuntimePort / ExecutionProfile / ToolOwnership / RunEvent→Evidence→Checkpoint→CardDraft：现有契约映射与缺口

> 现状仓库中**不存在** `AgentRuntime` / `ExecutionProfile` / `ToolOwnership` / `RunEvent` / `LearningCheckpoint` / `RuntimePort` 等符号（全仓 `web/src/` 与 `docs/` grep 无命中）。下表是新概念向现有契约的候选映射，缺口均为待 P0 契约探针验证。

### 3.1 概念映射表

| 新概念（提案） | 现有最接近的锚点 | 映射说明 | 缺口 / 待验证 |
|---|---|---|---|
| **AgentRuntimePort**（运行时抽象：执行模型调用、事件回流、超时 / 取消、探测） | `CardAiComposer`（`cardAiComposer.ts:36`）、`InteractiveCardComposer`（`interactiveComposer.ts:69`）、`ProviderComposerDeps` 可注入 `stream`（`providerCardAiComposer.ts:11–15`）、`SvgLayoutProbePort`、`SchedulerPort`（`adapters/scheduler.ts:6`）；`SqlitePort` 属存储适配，不在运行时端口内 | 现有端口已把「出站流、探测、定时器」注入化；运行时端口可在此基础上聚合「一次成卡 / 一次 SVG 任务 / 一次工作区问答」的执行环境；存储类端口（`SessionPort/CardPort/SqlitePort`）不进入运行时端口面 | 缺统一运行时生命周期（启动 / 取消 / 超时预算 / 看门狗 / 失败桶）；现有 SVG 任务预算池（`svgJobTypes.ts:31–63`、`policySettings.ts:109` `readSvgLoopConfig`）是会话内实现，非通用运行时端口；多任务并发 / 后台冻结续流口径未定义（TD-004a） |
| **ExecutionProfile**（执行画像：模型 / 通道 / 能力位 / 超时 / 思考 / 工具开关） | `ActiveProvider`（`providers/index.ts:16–20`）、`ProviderCapabilities`（`config.ts:101`）、`CreateMessageRequest`（`api/types.ts:175`：model/system/messages/thinking/tools/safety_check）、`SvgLoopConfig`（`cardPolicy.ts` 经 `readSvgLoopConfig`） | 现有请求已携带通道模型、thinking、tools、safety_check；能力位决定可用功能；SVG 任务有独立超时 / 轮次 / 预算池配置；成卡 Composer / 工作区问答画像归 `web/` 侧 | 各调用点超时口径不一（Composer 30s、SVG 双预算池、聊天流无固定墙钟）；Runtime 新域执行需冻结自身画像字段集与默认值，不承接 web 侧聊天 / 成卡 / QA 画像 |
| **ToolOwnership**（工具归属：谁拥有声明 / 执行 / 结果落库） | 服务端工具：`serverTools`（`store.ts:58`）+ 能力位 `tools`；客户端产物：`svgJob`、apkg 组装、导出；本地规则：门槛 / 分组 / 调度 | 现有工具分两类：服务端工具（web_search/read_url，随通道能力位声明，结果经事件归一进消息 / 证据）；运行时侧产物（SVG 生成审查、apkg 打包、文件导出）落点待 ADR，产物不构成第二套存储 | 缺显式工具归属表；新 Runtime 需明确：哪些工具由 Go 运行时持有、哪些由前端持有、工具结果以何种事件 / 证据回写；存储 / 调度结果归属 `web/` 侧，Go 运行时不另存卡片 / 会话副本；服务端工具结果不得进入卡面（`cardService.ts:191` 注释），证据归一已有 `collectWebSources` |
| **RunEvent**（运行事件流：阶段 / 增量 / 状态 / 失败） | `MessageStreamEvent`（`api/types.ts:213`）、`SvgJobStatus` / `SvgReviewMeta`（`svgJobTypes.ts:9,28`）、`LearningQa.status`（`cardPort.ts:206`）、`CreateOutcome`（`cardService.ts:142–146`） | 现有事件模型覆盖模型流增量、SVG 任务状态、QA 落库状态、成卡结果（created/reused/denied/ai-failed） | 缺跨运行时的统一事件枚举（阶段 / 进度 / 审查意见 / 预算余量 / 取消原因）；现有事件与视图状态耦合较深；跨进程事件序列化格式待定义 |
| **Evidence**（证据集：问答原文 / 上下文 / 来源 / 图片 / SVG 引用） | `RoundBlock` / `RoundMessage`（`cardService.ts:64–97`）、`ChatRoundInput`（`:99–112`）、`CardWebSource`（`cardPort.ts:75–80`）、`collectWebSources`（`cardEvidence.ts:34`）、`images: CardImageRef[]`（`cardPort.ts:52–56,145`） | 证据在成卡瞬间快照冻结；来源只留 HTTP(S)；思考 / 签名 / 密文 / 工具错误载荷不进 AI 输入；图片引用原件 fileId；持久化证据归 `web/` 侧 | 缺与「运行任务」绑定的在途证据容器（现有证据挂在聊天回合 / QA 记录上）；Runtime 侧在途证据的保留窗口、脱敏范围、回传后 web 侧可溯源锚点规则需对齐 ADR-012 决策 1，Runtime 不另存证据库 |
| **LearningCheckpoint**（检查点：运行结果待人工确认前的快照 / 状态） | `InteractiveCandidate`（面板内存态，确认前零写库，`interactiveComposer.ts:14`）、`SvgJob.draft/draftIssues`（内存不落库，`svgJobTypes.ts:54–56`）、`status:'candidate'` 卡（`cardPort.ts:15`） | 现有「草稿 / 候选」不落正式存储，人工确认后才经 `createDraftCards` / `confirmCandidate` 入库；SVG 草稿同理只在任务内存；候选 / 卡片检查点持久化留在 `web/` 侧 | 缺通用在途任务态的生命周期口径（现有候选随面板 / 会话内存存活）；Go Runtime 只持有在途任务内存态，不另建检查点存储；重启恢复 / 超时清理口径待定义；候选不进复习队列（TD-030 疑点见 §6） |
| **人工确认 CardDraft**（人审后定稿） | `ConfirmedDraft` + `createDraftCards`（`cardService.ts:115,245`）、`confirmCandidate`（`:247`）、`CandidateEditInput`（`:223–232`） | 确认前跳过快照提取 / 分类 / AI 调用；逐条幂等 / 门槛 / 一致性校验，单条失败不中断其余（非原子）；AI 重写不改原始来源哈希与幂等身份（ADR-012 决策 2）；**定稿入库归 `web/` 侧**，Runtime 最多回传在途候选产物，由 web 侧经既有 `createDraftCards` 入库 | 若 Runtime 侧产出候选草稿，其字段集与既有 `ConfirmedDraft` 的映射、回传后 web 侧入库事务边界（对照 `commitStaging` / `commitLearningBatch`）待定义；Runtime 不直写卡片存储 |

### 3.2 现有可直接复用的契约事实

- 统一出站事件：`MessageStreamEvent` 是唯一内部事件模型（`api/types.ts:213`）；Composer / 工作区问答 / SVG 生成都消费它。
- 错误归一：`AiCardFailureReason` / `InteractiveFailureReason`（`cardAiComposer.ts:17`、`interactiveComposer.ts:31`）= `timeout | provider_error | empty_output | invalid_output`；SVG 失败码见 `svgJobTypes.ts:20–26`。
- 注入式依赖：`CardServiceDeps`（`cardService.ts:211–220`）、`ProviderComposerDeps`（`providerCardAiComposer.ts:11–15`）、`SvgPipelineDeps`（`svgPipeline.ts:25`）已预留测试缝 / 运行时替换点。
- 纯规则与副作用分离：门槛、分组、SRS、幂等、证据归一、SVG 守卫 / 注册表均不 import DOM / fetch（结构测试门禁）；其中 SRS 调度存储留在 `web/` 侧，Go 不落地第二套 SRS。

### 3.3 缺口清单（建议进入 P0 契约探针）

1. 跨进程端口契约：方法签名、序列化、错误类型、取消语义、超时与预算口径。
2. 统一执行画像：通道 / 模型 / 能力位 / 思考 / 工具 / 超时 / 预算池默认值与覆写规则。
3. 运行事件枚举与回写路径：阶段、增量、审查意见、失败码、取消原因。
4. 证据容器与在途任务态生命周期：运行时内存态的重启恢复、保留窗口、脱敏与溯源；卡片 / 候选检查点持久化仍归 `web/` 侧。
5. 凭据归属与安全存储：Key / 额外头 / 端点的存储留在现有 `web/` 侧；Go 运行时出站仅经注入取得当次凭据，不另立秘密存储；隔离键、脱敏与日志禁出口径沿用既有纪律。
6. 存储归属边界：会话 / 卡片 / 凭据存储留在 `web/` 侧，Go Runtime 禁直读直写 IndexedDB、默认不建第二套 SRS；任何 additive schema 或 ZIP v5 桥梁须另批，当前不设计直读 / 双写链路。
7. 可选 E2EE 同步契约：同步对象白名单（排除 Token / 代码依赖 / 构建缓存）、端到端加密密钥归属、密文边界、冲突合并与离线优先口径；能力默认关闭，经 P0 探针与独立 ADR 复评后才实施。

---

## 4. 与旧 ADR 的冲突复评 / Supersede 范围（不篡旧 ADR）

> 原则：**不修改、不覆盖历史 ADR 原文**；新方向如与定稿 ADR 冲突，须新增 ADR 显式标注「复评 / supersede 哪些旧决策的哪些条款」，旧 ADR 保留存档。下表逐条核对 `docs/decisions.md` 基线原文。

| 旧 ADR | 原文锚点（`docs/decisions.md`） | 现状结论 | 与新方向（PC Tauri 2 壳 + Go Learning Runtime）的冲突 | 建议动作（待 owner 拍板，不在本轮执行） |
|---|---|---|---|---|
| ADR-002 形态：纯静态前端 + WebView 薄壳 | `:30–34`；备选「PWA 加到桌面；跨端壳（Capacitor/Tauri Mobile）——按需再议」 | 不做自建后端；前端纯静态，安卓 WebView 薄壳 | 新增桌面原生壳（Tauri 2）超出「WebView 薄壳」既定形态；备选里的 Tauri 仅指 Mobile 且「按需再议」，未含桌面 Tauri 2 | 新增 ADR 复评：桌面壳是否引入、壳边界（零业务规则）、与现有安卓壳的关系；明确 supersede ADR-002 中「桌面不做原生壳」的隐含口径，备选条目更新 |
| ADR-003 出站通道：浏览器直连优先 | `:37–40` | 前端内 fetch + SSE 直连；不投入原生保活服务；待真机验证 WebView 流 / 存储 / 跨域 | 普通聊天 BYOK 仍走浏览器 / WebView 直连；Runtime 自持出站仅限新域（学习工作台本地 / 远端编排），不读聊天 Key、不作转发后端；新域出站是否仍属「直连」、后台续流口径需重定 | 新增 ADR 限定复评范围：仅新域 Runtime 出站的直连边界、禁止壳内通道转发、后台续流策略；不改动 ADR-003 对普通聊天 / 安卓 / 浏览器的既有结论 |
| ADR-004 语言与架构：沙箱可闭环反推 | `:42–62`；结论「JS 为主，核心纯函数可加 TS 类型」「不可测的原生栈不进主路径」 | 规则纯函数化 + 端口注入；原生壳零业务逻辑 | Go 语言运行时与现有「JS 为主」选型不同；新 Runtime 可测性（Go 单测 / 无头探针 / 真实模型分层）需重新对齐四层验收纪律 | 新增 ADR 记录：Go 运行时的可测纪律、纯规则 / 端口 / 适配分层；说明不 supersede ADR-004 对现有 `web/` 栈的约束 |
| ADR-005 决策 2 目标平台：Android APK 为主，不做原生桌面 / iOS 壳 | `:88–93`；明确「不做 iOS 原生壳，不做桌面原生壳（Tauri / Capacitor 桌面端）；后续若有 PWA 需求另议」 | 同 ADR 原文 | **最直接冲突**：提案的 PC Tauri 2 桌面壳正属该条明令「不做」的桌面原生壳 | 新增 ADR 必须显式复评决策 2 的桌面条款：若采纳桌面壳，写明 supersede 范围（仅桌面壳形态，iOS 仍不做、浏览器 / APK 现状不变）；给出新壳目标平台与交付形态 |
| ADR-005 决策 4 协议通道 | `:115–128` | Anthropic 默认线；可选 OpenAI 兼容；显式切换、凭据隔离、能力位短路、零自动重试 | Go 侧新域出站适配需继承同一风控纪律；Runtime 不持有聊天凭据、不引入自动回退 / 跨通道重试 | 新 ADR 引用并对齐决策 4；如 Go 侧通道模型不同，单列差异与补偿约束；凭据存储仍归 `web/` 侧 |
| ADR-008 决策 4 存储：DB v12 四存储 | `:180–183` | IndexedDB 既有聊天数据不迁移不改写 | Go Runtime 不持有会话 / 学习存储、不直读直写 DB v12，默认不建第二套 SRS 或调度副本；现有软删 / 级联 / 幂等语义由 `web/` 侧 `CardPort` 维持 | 新 ADR 明确存储归属：Go 侧不重建存储；任何 additive schema、跨进程桥或 ZIP v5 桥梁须另立迁移 ADR 审批，当前不预留直读 / 双写链路；不改动 ADR-008 决策 4 对现有数据的保护条款 |
| ADR-009 决策 3 SVG 净化选型 | `:205–207` | DOMPurify 3.5.2 + 结构守卫；不做 SVG→Mermaid | 若 SVG 生成 / 净化移到 Go 运行时，浏览器侧 DOMPurify 不再可用，需新的净化等价物与守卫口径 | 新 ADR 评估 SVG 产物归属；净化等价性验收标准（对照现有无头探针），不废除「不转 Mermaid」纪律 |
| ADR-011 决策 4 交付门禁分层 | `:250–252` | 类型 / 检查 / 单测 / 生产构建沙箱全绿；无头 Chromium 探针；真机结论单列 | Go 运行时需要对应的分层门禁（Go 单测 / 无头 / 真实模型 / 桌面壳真机），证据分层纪律沿用 | 新 ADR 定义 Go 侧四层验收；明确现有 Web 门禁继续约束 `web/` 产物 |
| ADR-002 / AGENTS §4 无后端、无云同步 | `docs/decisions.md:32`；`AGENTS.md` §4 硬约束 6；`docs/architecture.md` §5 | 现状基线：无账号、无云同步、无推送、无服务端留存；离线仅看本地历史 | 本地 Go Runtime 是本地进程，本身不构成后端、不引入账号体系或服务端明文留存；但已确认的设计方向包含「云端仅作可选加密同步」，与旧「无云同步」条款存在**有限冲突**（其余「不引后端 / 无服务端留存 / 无账号」结论不变） | 新增 ADR 对旧「无云同步」条款做**显式复评 / 有限 supersede**，旧 ADR 原文保留不改：① 可选 E2EE（端到端加密）同步**默认关闭**，实施前须经 owner 审阅 P0 契约探针与本 ADR 后才落地；② **同步禁区**：不同步 Token（API Key / 额外请求头 / 凭据）、代码依赖、构建缓存；③ 同步密钥归属、密文边界、脱敏与敏感数据禁区另立独立门禁；④ Go Runtime 仍为本地进程，云端只承担端到端加密的可选数据同步，不做服务端明文留存、不引入账号体系；⑤ 本轮调研不实现该能力，落地范围与禁区以后续 ADR 为准 |

**复评纪律**：冲突项只在新 ADR 中引用旧条号并标注 supersede 范围；旧 ADR 文本、历史评审结论（`docs/review/adr005-review.md` 等）不回改。

---

## 5. 同事修复期间可并行 / 阻塞项与稳定基线集成闸门

### 5.1 当前稳定基线（只读核对自台账）

- 基线提交 `4800fdd`；Web 门禁口径（`docs/2026-12-30-post-review-cleanup-plan.md` K3 / §8）：`pnpm type` exit 0；`pnpm lint` 0 warning / 0 error；`pnpm test` 动态基线 `fail===0` 且 `pass===baselinePass+addedTestCount`（不写死通过数）；`pnpm build` exit 0。
- 既有壳门禁：`work/sync-web-to-shell.sh` → `work/verify-shell-web.mjs` 哈希一致 → `work/verify-android-webview.mjs` 7/7 → `assembleDebug` / `lintDebug`（0 error / 1 既有 `SetJavaScriptEnabled` warning，见 `docs/handoff.md` §0a、§4）。
- 台账记录的沙箱证据：cleanup 批次 412 pass / 0 fail、探针 62 checks ok（`docs/handoff.md` §0a）；**本轮未复跑，数字以当次实测为准，引用时不得当作当前门禁基线。**

### 5.2 可并行项（不依赖阻塞修复）

- 规则层契约梳理：门槛、证据归一、分组、幂等、CSV/apkg 映射的语言无关规格与现有单测对照（SRS 调度口径仅作参照，不规划 Go 侧第二套 SRS；不碰产品代码）。
- 端口契约草案：只整理执行 / 出站 / 生命周期 / 审计侧接缝的方法面候选（字段、错误、取消、超时）；会话 / 卡片 / 凭据存储端口不纳入跨语言直连契约。
- 新 ADR 草稿：§4 冲突复评范围、桌面壳形态、Go 运行时可测纪律，以及可选 E2EE 同步的有限复评（默认关闭、禁区与密钥门禁，见 §4 末行）。
- 参考工程对照：vibe-learning `core/` 分层与端口命名、`desktop/test/` 夹具模式（只读）。
- 探针设计：P0 契约探针清单（§3.3），不含实现。

### 5.3 阻塞 / 前置依赖

- 新壳 / 新 Runtime 的落地代码前，必须先有 ADR 复评结论（§4），尤其是桌面壳形态、凭据归属、存储边界。
- 现有待修复 / 待真机项未闭环前，新设计不得把相关行为写成已验证（见 §6 与 `docs/tech-debt.md`）。
- Go Runtime 禁直读 / 直写现有 IndexedDB，默认不建第二套 SRS 或会话 / 卡片存储副本；任何 additive schema、跨进程桥或 ZIP v5 桥梁须另批 ADR 后才设计，当前不预留直读 / 双写链路。
- 可选 E2EE 同步能力落地前，须先有独立 ADR 复评旧「无云同步」条款（§4 末行），明确同步禁区（Token / 依赖 / 构建缓存）、密钥归属与敏感数据门禁；在此之前不实现同步链路。
- 真机 / 真实账号相关结论（TD-003/004/004a/021/022/027/029 等）在沙箱闭环阶段不得外推为通过。

### 5.4 集成闸门建议（候选，沿用现有分层）

1. **规则层**：纯函数单测全绿 + 端口夹具对齐；等价映射有对照基准。
2. **执行 / 出站适配**：新端口实现注入测试；Go 侧不直连浏览器 / IndexedDB / 既有存储，无存储副作用。
3. **无头 / 桌面壳**：本地静态产物或本地进程冒烟，无 pageerror / 控制台错误；关键链路走通。
4. **真实模型**：有凭据时单独回归，标注证据等级，不顶替本地夹具。
5. **真机 / 桌面实机**：安装启动、存储留存、出站、后台续流、渲染逐项点验；未验项一律标待验证。
6. **哈希 / 产物一致性**：沿用现有壳同步哈希核验纪律；新壳产物清单与许可证归集口径对齐 TD-009。

---

## 6. 非阻断小 bug / 已知边界：不阻塞后续的原则

- 现有技术债按「已知边界 / 待修复 / 待真机」分层登记于 `docs/tech-debt.md`；以下条目**不阻塞**桌面壳 / Runtime 的设计调研，但新方案不得把它们写成已闭环，也不得在未评估影响前扩大其触发面。
- **待修复（中 severity，未修复）**：
  - TD-030：`activeCards` 未排除 `candidate`，模式 A + 半自动下未确认候选会使整组判 failed（`tech-debt.md:37`）；候选是否参与组状态机待明确后补回归用例。
  - TD-031：默认独立卡 `gInterval=null` 时新卡评 easy 得 `round(0×ease×1.3)=0`（`tech-debt.md:38`）；最小间隔语义待明确。
- **边界登记（未修复，未闭环）**：
  - TD-032：backText 转义边界，HTML 块 + 媒体标签混合串不做全量转义，残留渲染 / 注入风险由 SVG 守卫与 DOMPurify 兜底（`tech-debt.md:39`）。
  - TD-033：front 指纹在同批完全相同 front 时可能碰撞；`point` 尚未纳入哈希（`tech-debt.md:40`）。
- **待真机验证（沙箱 / 无头已部分闭环，不得外推）**：TD-003（自定义 origin / 存储留存）、TD-004（WebView fetch / 流 / 录音 / 播放）、TD-004a（后台冻结续流）、TD-021（旧库升级 / 软删 / 级联真机）、TD-022（ZIP 真机往返）、TD-027（真机 SVG 净化）、TD-029（真机事务失败恢复）、TD-020（vendor 现代语法）等。
- **原则**：局部修复不阻塞整体架构调研；新 Runtime 设计应把上述条目作为「行为不确定面」隔离，不在契约草案中固化其可疑行为；待修复项收口后再以回归用例锁定。

---

## 7. 待 P0 契约探针验证清单（本轮未验证）

1. 桌面壳（Tauri 2 WebView / 内嵌产物）对现有浏览器 API 假设（`document`、IndexedDB、localStorage、rAF、AudioContext、Blob、File）的支持情况。
2. 跨进程端口序列化 / 错误 / 取消 / 超时语义在真实集成点的可行边界。
3. 核实 Go Runtime 不直读直写 DB v12 / IndexedDB；任何后续 additive schema 或 ZIP v5 桥梁的可行性、完整性仅作备选议题，须另批后再探，当前不作为直读依据。
4. BYOK 凭据存储留在现有 `web/` 侧的隔离与脱敏口径；Go 运行时出站仅经注入取得当次凭据，不另立秘密存储。
5. Go 运行时在新域出站对 Anthropic / OpenAI 兼容线的事件归一、能力位短路与失败零重试等价性（普通聊天 BYOK 不在此范围）。
6. SVG 产物在非浏览器侧的净化等价物与验收口径（对照 `structuralSvgGuard` + DOMPurify 现有无头探针）。
7. 后台冻结 / 切回前台时的事件续流与检查点恢复（对应 TD-004a，现有沙箱无法复现）。
8. 现有存档中所有单测计数、APK 哈希、真机结论的当次复跑核对（本轮未执行门禁与真机回归）。
9. 可选 E2EE 同步边界：同步对象白名单（Token / 依赖 / 构建缓存排除）、密钥存储与归属、密文不落服务端明文、冲突合并与离线优先行为；能力默认关闭，探针结论不预断 ADR 落地。

## 附录 A：主要锚点索引

| 类别 | 锚点 |
|---|---|
| 存储端口 | `services/storage/ports.ts:9` `KvPort`；`:22` `SessionPort`；`storage/memory.ts`；`storage/localKv.ts:29`；`storage/indexedDbSession.ts` |
| 学习端口 | `learning/ports/cardPort.ts:220` `CardPort`；`:103` `FlashCard`；`:149` `CardGroup`；`:176` `LearningWorkspace`；`:192` `LearningQa`；`:212` `LearningImportBatch` |
| Composer 端口 | `learning/services/cardAiComposer.ts:36` `CardAiComposer`；`learning/ports/interactiveComposer.ts:69` `InteractiveCardComposer`；`learning/storage/providerCardAiComposer.ts:17`；`providerInteractiveComposer.ts:110` |
| 编排 / 草稿 | `learning/services/cardService.ts:234` `CardService`；`:115` `ConfirmedDraft`；`:245` `createDraftCards`；`:142` `CreateOutcome`；`services/chat/learningHook.ts:45` `digestSettledReply` |
| Provider | `services/providers/index.ts:30` `streamActiveMessage`；`services/providers/config.ts:9` `ProviderId`；`:101` `ProviderCapabilities`；`services/settings.ts:47` `KEYS` |
| 工具 / 协议 | `services/chat/store.ts:58` `serverTools`；`services/api/types.ts:164,170,175,213` |
| 证据 / 导出 | `learning/services/cardEvidence.ts:34` `collectWebSources`；`exportCards.ts:49` `toAnkiCsv`；`apkg/apkgMapping.ts:196`；`apkg/apkgExport.ts:38`；`ports/sqlitePort.ts:27` |
| SVG | `services/chat/types.ts:47` `SvgIllustration`；`services/chat/svgJobTypes.ts:9,20,31`；`services/chat/svgPipeline.ts:101`；`learning/ports/svgLayoutProbe.ts:14`；`learning/services/svgSanitize.ts:75,101`；`learning/services/visualRegistry.ts:26`；`components/learning/SafeSvg.tsx` |
| 归档 / DB | `services/chat/db.ts:13` `DB_VERSION`；`services/chat/history/format.ts:12` `EXPORT_FORMAT_VERSION` |
| 既有决策 | `docs/decisions.md` ADR-002 `:30`；ADR-003 `:37`；ADR-004 `:42`；ADR-005 决策 2 `:88`、决策 4 `:115`；ADR-008 `:162`；ADR-009 `:195`；ADR-011 `:237`；ADR-012 `:256` |
| 技术债 | `docs/tech-debt.md` TD-030 `:37`；TD-031 `:38`；TD-032 `:39`；TD-033 `:40` |
