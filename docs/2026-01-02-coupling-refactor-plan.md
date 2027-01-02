# 耦合重构与压缩方案（v2 极致彻底版，决策已拍板，待施工）

日期：2026-01-02。目标：把 chat ↔ learning 域间耦合、层间倒挂、超大文件、重复适配代码一次性测量清楚并分阶段清零，为后续功能开发降本。本文只做方案，不改代码；2026-01-02 审核收口（见 `docs/review/coupling-refactor-plan-review.md`），§4 决策点已由 Owner 拍板；按阶段施工，每阶段独立过门禁、独立 commit。

> v2 与 v1 差异：v1 只覆盖 4 条 learning→chat 反向边与 2 个文件拆分；v2 经全量静态测量后，把范围扩展到全部层间倒挂边（N1–N4）、门禁正则空洞、组合根重复与枢纽文件量化目标。v1 审核发现的 5 处遗漏（PURE_MODULES 改名、测试 import、锚点脚本同步、脏树前置、collectStreamText 表述）已并入对应施工项。

## 0. 前置条件（施工前必须满足）

1. 当前工作区为脏树（会话成卡改动未提交）。**先提交固化现有改动**，Phase 0 的每个子项（R1–R4、拆分、压缩、N1–N3、门禁）独立 commit，保证可逐项回退。
2. 基线确认（2026-01-02 实测）：`pnpm test` 550 pass / 0 fail（含门禁自证断言）；`pnpm type` / `pnpm lint` 退出码 0。~~本机 WSL 跑测试需 `TSX_LOADER` 覆盖~~（已修复：tsx 已入 devDependencies，test 脚本改 `node --import tsx`，跨环境免覆盖）。

## 1. 现状证据（2026-01-02 实测）

- `web/src` 约 3.3 万行 / 211 文件；62 个测试文件。
- 分层门禁 `web/test/structure.test.ts` 已固化 api / presentation / providers / 学习规则层部分方向，但**存在正则空洞**（见 §1.3 N4），且不约束 chat ↔ learning 域间边。

### 1.1 反向边清单 A：learning/** → services/chat/**（v1 原四条，保留）

| # | 边 | 实质 |
|---|---|---|
| R1 | `learning/storage/indexedDbCards.ts` → `chat/db.ts`（`getSharedDB`，22 处调用） | 两域共享的唯一 IndexedDB 连接/Schema（含 cards/cardGroups/learningWorkspaces/learningQas 四张学习表），名义归属错误。消费方实测仅 `indexedDbCards.ts`、`indexedDbSession.ts` 两处 |
| R2 | `learning/state/cardsStore.ts` → `chat/store.ts`（`loadStoredFile`） | 该函数是 `sessionPort.loadFile` 的纯转发（store.ts:349），learning 绕道 chat store 取文件 |
| R3 | `learning/services/svgReview.ts` → `chat/svgPrompt.ts` | SVG 提示词/解析纯函数被两域共用，物理位置在 chat 一侧。`svgPrompt.ts` 零 import，搬迁无连带 |
| R4 | `learning/services/apkg/apkgAssembler.ts` → `chat/history/zipWriter.ts` | fflate ZIP 编解码通用设施，仅依赖 fflate。消费方：`exportArchive`/`importArchive`/`apkgAssembler` |

合规方向对照（chat→learning，保留不动）：`learningHook`、`backup`、`exportArchive`/`importArchive`、`svgJobStore`/`svgPipeline`、`store.ts` 经 `serviceRoot`/`getCardPort` 组合根接入（实测 chat→learning 边 10 文件 / 23 条，方向符合架构）。

### 1.2 反向边清单 B：v2 实测新增（v1 遗漏）

| # | 边 | 实质 |
|---|---|---|
| N1 | `learning/services/workspaceQa.ts` → `services/providers/index.js`（`activeProvider`/`streamActiveMessage`）+ `services/settings.js`（`useSettings`） | **学习规则层裸调 Provider 适配与设置存储**，绕过了 composer 包装模式。消费方仅 `cardsStore.ts`，收口容易 |
| N2 | `learning/services/policySettings.ts` → `services/storage/localKv.js`（运行时） | 学习规则层直连 KV 适配器，未走端口注入。chat 侧同类：`services/chat/drafts.ts`、`services/settings.ts` 也直连 localKv（见 §4 决策点 D2） |
| N3 | `components/learning/CardsPanel.tsx` → `learning/storage/imageEntries.js` | 该模块是 blob URL 生命周期 UI 协调器（`createImageEntryCycle`，DOM 全局靠注入），放错了层；展示层 → 学习适配层直连 |
| — | `learning/services/cardService.ts`、`sessionCardingService.ts` → `services/storage/ports.js`（`KvPort`，type-only） | 类型级端口引用，可接受；但 ports.ts 物理位置在 adapter 目录，见决策点 D3 |

### 1.3 门禁空洞（N4）

`structure.test.ts`「学习规则层不反向依赖展示层/协议层/存储适配」的 forbidden 正则只覆盖 `components/ | app/ | services/api/ | learning/storage/`，**不覆盖** `services/providers/`、`services/settings/`、`services/storage/`——N1/N2 这类边永远不会被机械拦截。展示层 → `learning/storage/**`（组合根除外）也无断言。

### 1.4 超大文件与枢纽（实测 Top）

| 文件 | 行数 | 性质 / 处置 |
|---|---|---|
| `learning/services/sessionCardingOps.ts` | 1620 | ~20 导出纯函数混四类职责 → Phase 0 拆分 |
| `services/chat/store.ts` | 1239 | zustand store + 流式编排 + 会话生命周期 + 持久化调度 + SVG 动作；**被 15 个组件直接 import，全库最大扇入** → Phase 1 |
| `components/learning/SessionCardingPanel.tsx` | 1133 | 面板兼控制器 → Phase 2 |
| `learning/services/cardService.ts` | 841 | 单 `createCardService` 工厂（270–830 行）+ 2 纯函数；已依赖注入，是体积问题不是耦合问题 → Phase 2 |
| `components/learning/CardsPanel.tsx` | 835 | 可选，随功能开发顺带 |
| `services/uploadExts.ts` / `locationData.ts` / `base/icons.tsx` / `i18n/*` | 986 / 452 / 558 / ~410 | 纯数据表，**不动** |

### 1.5 组合根重复

`learning/storage/root.ts`（26 行，`getCardPort`）与 `learning/storage/serviceRoot.ts`（91 行，`getCardService`/composers）职责重叠，两个组合入口 → Phase 2 合并为一个。

### 1.6 重复代码

`learning/storage/provider{CardAi,Interactive,SessionCarding}Composer.ts`（59/161/122 行）共享同一骨架：120s 超时 AbortController、`streamActiveMessage` 调用、错误分类；其中 `collectStreamText` 在 Interactive/SessionCarding 两件中为显式函数，CardAi 为内联循环。可抽公共 stream 核。

## 2. 目标结构（Phase 0 完成后）

```
services/storage/appDb.ts        # 原 chat/db.ts 整体迁入：DB 连接 + 全量 Schema + reportStorageError
utils/zipWriter.ts               # 原 chat/history/zipWriter.ts（D1 已拍板：shared 层，入 PURE_MODULES）
utils/zipReader.ts               # 原 chat/history/zipReader.ts
learning/services/svgPrompt.ts   # 原 chat/svgPrompt.ts（chat 侧改从 learning 导入，方向合规）
services/chat/db.ts              # 删除
learning/services/workspaceQa.ts # 纯化：流式依赖改为注入
learning/storage/providerWorkspaceQa.ts  # 新增适配器（composer 同款模式）
```

## 3. 分阶段施工

### Phase 0：反向边清零 + 拆分 + 压缩 + 门禁（本轮）

均为搬运/注入式改写，行为零变化，四门禁兜底。每项独立 commit。

1. **R1**：`git mv services/chat/db.ts services/storage/appDb.ts`；`ChatDB`→`AppDB`；更新 `indexedDbCards.ts`、`indexedDbSession.ts` 两处 import。路径重写：`./types.js`→`../chat/types.js`、`../storage/ports.js`→`./ports.js`、`../../learning/...` 深度不变（已实测复核）。`indexedDbSession.ts` 的 `reportStorageError` re-export 不动（namespace import 自动适配，消费方 `chat/store.ts` 无感）。**登记残留边**：`appDb.ts` 运行时 import `toSessionSummary`（`chat/types.js`），形成 adapter→chat 领域类型边，属「适配层依赖领域类型」惯例，显式登记不拆。
2. **R2**：`cardsStore.ts` 改用 `indexedDbSessionPort.loadFile`（`services/storage/indexedDbSession.js` 已导出，实测确认），删除对 `chat/store.js` 的 import。
3. **R3**：`git mv services/chat/svgPrompt.ts learning/services/svgPrompt.ts`；更新 `chat/svgPipeline.ts`、`chat/svgPorts.ts`、`learning/services/svgReview.ts` **及两个测试文件** `test/learningSvgReviewPipeline.test.ts`、`test/svgLoopPure.test.ts` 的 import（v1 漏列）。
4. **R4**（按 D1 拍板落 `utils/`）：`git mv chat/history/zip{Writer,Reader}.ts` → `utils/`；更新 `exportArchive.ts`/`importArchive.ts`（`../../utils/zip{Writer,Reader}.js`）与 `apkgAssembler.ts`（`../../../utils/zipWriter.js`）三处 import；zip 两文件加入 `PURE_MODULES`。
5. **sessionCardingOps.ts 拆分**（barrel 保导出面，5 个消费点零改动：`SessionCardingPanel.tsx`、`sessionCardingService.ts`、`providerSessionCardingComposer.ts`、`test/sessionCardingOps.test.ts`、`test/sessionCardingConfirm.test.ts`）：
   - `sessionCardingTypes.ts`：**全部跨组共享接口/类型**（`SessionCardingAnchorSnapshot`、`SessionCardingActiveCandidate`、`ProtectedCardingProposal`、`SessionCardingRevisionCounts`、`SessionCardingConfirmDecisions`、`SessionCardingRevision`、`SessionCardingSessionState`、`SessionCardingIdFactories` 及各组 Input/Result 类型中被跨组引用者）。实测依据：`ApplySessionCardingInput` 引用 `SessionCardingAnchorSnapshot`、`candidatesToComposerInput` 引用 `SessionCardingActiveCandidate`、`planSessionCardingConfirm` 引用 candidates/revision 类型——**不设 types 文件则「无互 import」不可能成立**。
   - `sessionCardingPrompt.ts`：`buildSessionCardingSystemPrompt` / `buildSessionCardingPrompt` / `candidatesToComposerInput` / `oldCardToSummary` / `SessionCardingPromptBudgetError`（~500 行，只依赖 types 与 ports/recall/transcript）
   - `sessionCardingCandidates.ts`：`applySessionCardingOutput` / `acceptProtectedProposal` / `rejectProtectedProposal` / `patchSessionCandidate` / `sessionCandidateClozeOk` / `merge/split/remove/createDerived`（~450 行，只依赖 types）
   - `sessionCardingRevision.ts`：`captureAnchorSnapshot` / `appendSessionRevision` / `rollbackSessionRevision` / `deriveRevisionHistory` / `cloneCandidates` / `emptyConfirmDecisions`（~250 行，只依赖 types）
   - `sessionCardingConfirm.ts`：`planSessionCardingConfirm` + `isManualTouchedCard`（~220 行；`isManualTouchedCard` 是唯一的函数级跨组依赖——confirm 组调用它，并入 confirm 组后**函数级跨组 import 降为零**，它只依赖 `FlashCard` 类型）
   - `sessionCardingOps.ts` 保留为 re-export barrel，**必须保留现有 `export * from './sessionCardingTranscript.js'` 与 `export type { RecalledOldCard }` 两条 re-export**（confirm 测试经 barrel 取 `buildSessionCardingTranscript`）。依赖方向只允许：各组 → types；组间零 import；barrel → 全部。
6. **composer 压缩**：新增 `learning/storage/providerComposerCore.ts`，收流式归集 + 超时 signal + 错误归类（错误类由各 composer 工厂注入）；三个 composer 保留各自 prompt/解析/映射。
7. **N1**：`workspaceQa.ts` 的 `askWorkspaceQuestion` 增加 deps 参数（`stream` / `model` / `systemPrompt` 工厂，与 composer 同款惰性取值），删除对 `services/providers`、`services/settings` 的运行时 import（类型可留 type-only，按 D3 豁免）；新增 `learning/storage/providerWorkspaceQa.ts` 用 `streamActiveMessage`/`activeProvider`/`useSettings` 创建 deps；`serviceRoot` 暴露绑定好 deps 的 `askWorkspaceQuestion`，`cardsStore` 只把 import 来源从 `../services/workspaceQa.js` 改为 `../storage/serviceRoot.js`，**调用签名不变**。`listWorkspaceQas` 只依赖 `CardPort`，保持纯函数不动。workspaceQa 无直接单测、消费方仅 cardsStore，爆炸半径可控。
8. **N2**（实测后精确化）：`policySettings.ts` 所有函数**已经是** `kv: KvPort = localKv` 默认参数形态，唯一违规边就是第 20 行的 `import { localKv }` 默认值。施工 = 删除该 import 与全部默认值（`kv` 变必传），并在 `serviceRoot` 新增 `getPolicyKv(): KvPort`（返回 `localKv` 单例）。调用方改动面（已实测盘点）：`cardsStore.ts` 7 处、`CardsPanel.tsx` 1 处、`SvgLoopPolicySetting.tsx` 2 处、`svgJobStore.ts` 1 处——后三者经 `serviceRoot.getPolicyKv()` 取口（组合根豁免，门禁合规）；`cardService`/`sessionCardingService` 已注入 `deps.kv` 不动。**测试零改动**：`learningPolicySettings`/`learningCardGroup`/`learningCardService` 等测试均已显式传 kv。
9. **N3**（含连带件，实测盘点）：`imageEntries.ts` 唯一 import 是 `./blobPredicate.js`，而 `blobPredicate` 同时被 `learning/storage/serviceRoot.ts` 引用——若只迁 imageEntries，会再生一条展示层→适配层边。因此一并处理：`blobPredicate.ts` 迁 `utils/`（shared 层，入 `PURE_MODULES`），`imageEntries.ts` 迁 `components/learning/`；更新 `CardsPanel.tsx`、`serviceRoot.ts` 及 **`test/learningCardImages.test.ts` 两处 import**（v2 初稿漏列测试）。
10. **门禁固化（核心增量）**：
    - `structure.test.ts` 新增：「`learning/**` 不得 import `services/chat/**`」（静态可解析边，TD-016 同类边界）；
    - 「学习规则层」forbidden 正则扩展：`services/providers/`、`services/settings/`、`services/storage/`；按 D3 拍板**豁免 type-only 边**（`edgesOf` 需记录 `import type` 标志，正则已捕获 `type` 可选组，扩展时一并改），`KvPort` 等纯类型引用不判违规；
    - 新增：「展示层不得 import `learning/storage/**`（`root.js`/`serviceRoot.js` 组合根除外）」；
    - `PURE_MODULES` 清单维护：`services/chat/svgPrompt.ts` → `learning/services/svgPrompt.ts`（**不改则门禁直接变红**，v1 漏列）；新增拆分四文件与 `utils/zip{Writer,Reader}.ts` 入清单，保持纯度粒度。
11. **工具链同步**：`work/verify-cleanup-anchors.mjs` 中 `web/src/services/chat/svgPrompt.ts` 锚点改新路径（K2 锚点脚本不在 pnpm test 门禁内，但下次运行会误报）；`work/comment-scan-probe/draft-rules.mjs` 的 forbidden 映射 `src/services/chat/db.js` → `src/services/storage/appDb.js`、豁免 `serviceRoot.js` → `(serviceRoot|root).js`，`ruletester-smoke.test.mjs` fixtures 同步。`docs/architecture.md` 分层表注明 appDb/zip/svgPrompt/imageEntries/blobPredicate 新归属。

### Phase 1：store.ts 瘦身（另行立项，独立评审）

风险最高，流式 + abort + 分支版本是全应用最敏感路径，Phase 0 稳定一版后单独评审：

- 抽 `services/chat/replyFlow.ts`：sendMessage/regenerateReply/editMessage/continueReply/retryReplyCardAi/stopReply/streamReply/prepareFiles/ensureServerId/reuploadInvalidatedFiles/waitForRetry（~600 行出站编排）
- 抽 `services/chat/sessionRuntime.ts`：sessionLoads/LRU/persist/staging/deletion 跟踪等共享内部状态显式对象化
- `store.ts` 只留 zustand state + 薄 action，目标 ≤300 行
- 验收：四门禁 + `work/` 现有 SSE/流式无头探针回归 + 扇入复测（15 组件直连降到多少如实记录，不强行追求 selector 层，见 §4 D4）

### Phase 2：服务与组件编排下沉（独立评审）

- `SessionCardingPanel`（1133 行）transcript 组装 / compose 调用 / requestSeq 丢弃逻辑抽为 hook 或 `learning/services/` 编排函数，面板回归纯渲染+事件分发
- `cardService.ts`（841 行）按职责拆工厂内部方法分组（先盘点职责再定切法，拆后 barrel 保接口）
- 组合根合并：`root.ts` 并入 `serviceRoot.ts`，单入口
- `CardsPanel.tsx`（835 行）等组件按功能开发需要顺带做

## 4. 决策点（2026-01-02 Owner 已拍板，作为开工前提固化）

| # | 问题 | 拍板结论 |
|---|---|---|
| D1 | zip 两文件落点 | **`utils/`**（shared 层）：zip 为纯 fflate 编解码包装，放 `services/storage/` 会被 layerOf 判为 adapter、产生 `learning/services/apkg`→adapter 倒挂边；落 `utils/` 名副其实并加入 `PURE_MODULES` |
| D2 | chat 侧 `drafts.ts`/`settings.ts` 直连 localKv | **祝福为白名单**：localKv 是无状态叶适配器，端口化收益低；两处直连显式登记为「已知白名单」，不端口化、不加新断言 |
| D3 | `KvPort` type-only 引用（cardService/sessionCardingService → services/storage/ports.js） | **豁免 type-only 边**：门禁 `edgesOf` 记录 `import type` 标志，type-only 边不判违规；ports.ts 不迁位 |
| D4 | store 扇入 15 组件是否建 selector 层 | **不建**：zustand store 直读是本仓库既定模式，Phase 1 只拆实现不抽访问层，扇入变化如实记录 |

## 5. 风险与回退

| 风险 | 缓解 |
|---|---|
| 纯搬运误改 import 路径 | `pnpm type` + `structure.test` + 全量 547 单测；每项独立 commit 可逐文件回退 |
| barrel re-export 掩盖拆分后循环依赖 | 拆分文件保持单向；structure 测试不新增域间边 |
| N1/N2 注入式改写改变初始化时序（serviceRoot 懒加载） | 保持懒初始化语义，注入点在调用时不在模块加载时；单测覆盖 workspaceQa/policySettings 现有用例必须全绿 |
| 门禁正则扩展误伤存量合规边 | 扩展前先全量扫描列边，逐个归类后再加断言；豁免清单显式枚举 |
| Phase 1 store 拆分破坏流式时序 | 单独立项 + 无头探针回归；Phase 0 不触碰 |

## 6. 量化目标（Phase 0 + Phase 1 完成后实测核对）

| 指标 | 基线 | 目标 |
|---|---|---|
| learning/** → services/chat/** 边 | 4 | **0（门禁固化）** |
| learning/services → providers/settings/storage 运行时边 | 4 条 / 3 文件（N1 两条、N2 一条；type-only×2 按 D3 豁免不计） | **0（门禁固化）** |
| 展示层 → learning/storage（组合根除外） | 1（N3） | **0（门禁固化）** |
| 单文件行数（纯数据表除外） | 1620（sessionCardingOps） | ≤800；store.ts Phase 1 后 ≤300 |
| 单测数 | 547 | 只增不减 |

## 7. 明确不做（含更激进选项的否决理由）

- **不拆 pnpm workspaces 多包**：构建/工具链 churn 大，运行时无边界需求，静态门禁已足够
- **不拆 IndexedDB 为两个库**：迁移风险 > 收益，且破坏 commitStaging 单事务口径
- **不引 DI 容器**：组合根（serviceRoot）已是足够显式的注入点，容器只会隐藏依赖
- **不引 EventBus 解耦**：隐式事件流损害可追溯性，与「静态可解析边」门禁哲学冲突
- 不动 `uploadExts`/`locationData`/`icons`/`i18n` 等纯数据文件
- 不引入新依赖、不改 API/协议层、不动 `shell-android`
- 不做 Prettier/ESLint 规则变更

## 8. 验收口径

Phase 0 完成标准：清单 A+B 全部边清零（grep 可证）、三条新门禁断言绿、`PURE_MODULES` 清单同步、`pnpm test`（547 基线只增不减）/`type`/`lint`/`build` 全过、锚点脚本同步。真机项不涉及（纯前端模块搬运，无行为变化），按证据分层标注「本地单测 + 无头构建闭环」。Phase 1/2 各自立项时按 §3 补充验收项。
