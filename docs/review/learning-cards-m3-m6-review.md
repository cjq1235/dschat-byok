# APPROVE（R1 复审：原 §4.1 / §4.2 两项 P1 阻断已闭环；残余项按 §9.4 登记可验收条件）

> 增量二（M3–M6 真实功能接线）独立验收报告。验收人未参与实现；只读产品源码 / 测试，未改产品代码、未出包、未 push、未读取/打印凭据。
> 工程：`/home/user/Doubao/chats/729305557991426/chat-app/`；实现回执 `work/learning-increment2/implementation.md`；设计基线 `docs/decisions.md` ADR-009、根目录 `deepchat-global-memory-cards-plan.md`、`docs/progress.md`。
> 验收日期：2026-12-25。

**一句话结论**：四项门禁实跑全绿、旧聊天链路无回归、候选/手动/策略/级联/严格组判定/归档 v4 映射等承诺项已接线并通过独立反例核查；但存在 **2 项承诺范围内未闭环的阻断问题**——成卡服务层 96h 封口可被绕过（超窗旧组继续接收新卡）、归档导入未纳入 staging 事务（存在半套卡片的原子性风险），须返工后再验收。

---

## 1. 门禁实跑记录（独立复跑，未采信实现自述）

| 门禁 | 命令（`chat-app/web/`） | 真实结果 | 退出码 |
|---|---|---|---|
| 类型检查 | `pnpm type`（`tsc -p tsconfig.json`） | 无类型报错 | 0 |
| 代码检查 | `pnpm lint`（`oxlint src test rspack.config.ts`） | **0 warning / 0 error**，200 文件 | 0 |
| 纯函数单测 | `pnpm test`（node:test + tsx） | **194 通过 / 0 失败 / 0 跳过**（duration ≈ 8.99s） | 0 |
| 生产构建 | `pnpm build`（rspack production + licenses 归集） | 编译成功；`dist` **284 文件 / 5.8M**，89 个 JS chunk | 0 |

### 1.1 测试计数与旧断言核对

- 测试文件共 **33** 个：增量一遗留 18 个旧套件 + 12 个增量一套件 + 3 个增量二套件（`learningArchiveImport` 3 例、`learningCardService` 7 例、`learningPolicySettings` 3 例）；新增合计 13 例，181 + 13 = 194，计数闭合。
- 18 个旧套件逐文件复跑，用例数与增量一终态完全一致（attachmentsGate 5 / branches 5 / compat 3 / diagnostics 4 / draftsPersistence 5 / errors 6 / historySchema 3 / parseEvent 5 / providersCodec 5 / providersConfig 6 / reply 10 / scheduler 6 / settingsIsolation 5 / sse 6 / storage 3 / structure 7 / utils 4 / view 5，合计 93），未见旧断言删除或放宽。
- `providers/`、Markdown 渲染、Mermaid、语音、附件、分支树、SSE、诊断相关源码 mtime 未变；既有聊天功能无回归。

---

## 2. 已交付并核查通过的承诺项（源码:行号）

### 2.1 策略与成卡门槛
- 策略解析：`learning/services/cardPolicy.ts:92-108`；`off` 三列全 ×，不被全局手动位兜底；`inherit` 跟随全局默认策略；`manualCardAllowed` / `autoMemoryEnabled` 两独立位。
- 策略持久化：`learning/services/policySettings.ts:18-74`，全局键 `chat-demo:cards:global`，会话/工作区覆盖按前缀隔离，缺省 `inherit`；`learningPolicySettings.test.ts` 3 例。
- 服务编排：`learning/services/cardService.ts:304-326` `digestRound` 先按 `capability.candidate / auto` 判定，门槛不满足返回 `denied`，不产生卡片；`createManualCard`（:328-334）先查 `capability.manual`。
- 门槛映射：`cardService.ts:176-195` 复用 `cardEligibility`；`stopped` 仅手动、自动/候选拒绝；`error/pending/streaming/refusal/模板/空正文/仅工具块` 全拒；模式 B 挖空卡不自动。
- 实测（探针 C/D/E，见 §3）：默认 manual 时 digest 被拒；auto 启用后新 done 回合自动成卡；`off` 覆盖下手动成卡被拒；stopped 回合 digest 拒绝且不落卡。

### 2.2 手动 / 候选 / 撤销
- 单条手动：`services/chat/learningHook.ts:65-108` `saveReplyAsCard` 按消息对定位问答；`AssistantMessage.tsx:171-179` 入口按 `capability.manual && responseText && !refused` 显隐；`learningHook.ts:18-53` `digestSettledReply` 收尾映射。
- 候选：`cardService.ts:336-353` `confirmCandidate`（可编辑正反面/标签后落 `new`）、`discardCandidate`（软删）；`CardsPanel.tsx:216-286` 候选预览 + 编辑 + 确认/丢弃 UI 闭环。
- 撤销/恢复：`cardsStore.ts:119-127` 归档=软删、`restoreCard` 经端口恢复；`ManageView`（`CardsPanel.tsx:288-317`）正式卡/回收站分组操作。

### 2.3 单一 CardPort 与级联
- 组合根：`learning/storage/root.ts` 共享单例 `getCardPort()`；`learning/storage/serviceRoot.ts` 共享 `getCardService()` 单例，聊天域与学习域不复制第二套端口。
- 级联：`cardService.ts:382-405` `cascadeSession` 只软删 `sourceKind='chat'` 卡；`cascadeWorkspace` 作用于学习域；`clearChatCards(includeChatCards)` 仅清聊天卡，学习卡与进度保留。
- 会话删除接线：`store.ts:518` 删除会话后 `cascadeSessionCards`；`backup.ts:59-65` `clearHistory(includeChatCards=true)` 先清聊天卡再 `replaceHistory`；学习工作区卡不被波及。

### 2.4 严格组复习（模式 A）
- 服务层：`cardService.ts:365-380` `gradeGroup` → `groupMachine.evaluateRound` + `applyRoundResult`；任一卡 again/hard/未答整组 failed，缺卡强制 failed，good 卡不留在 review 悄悄推进（`learningGroupMachine.test.ts` 12 例、`learningCardService.test.ts:105-119`）。
- UI 层：`CardsPanel.tsx:130-190` 按 `groupId` 分组，整组同一评分走 `gradeGroup`；独立卡走 `gradeSingle`；组元信息显示在册卡数。

### 2.5 归档 v4 映射 / 导入幂等
- 版本：`history/format.ts:12` `EXPORT_FORMAT_VERSION=4`；`:15` `MIN_EXPORT_FORMAT_VERSION=3`；`schema.ts:233-236` 拒绝更新版本与过旧格式。
- 导出四段：`history/exportArchive.ts:54-65` 写 `learning_workspaces / learning_qas / learning_groups / learning_cards.json`（`archiveMapping.ts:21-26`）。
- 导入合并：`history/importArchive.ts:22-26,184-186,263` 识别学习域条目并 `mergeLearningArchive`；未知段忽略；v3 旧包无学习分区时 `learningRaw` 为空，不臆造。
- 幂等保进度：`archiveImport.ts:23-58` 同幂等键/同 ID 合并，本机 `status/interval/ease/due/reps/lapses/lastRating/history` 不被覆盖，仅补空内容字段；组/工作区/QA 仅本机缺失时补齐；重复导入不重复建卡（探针 B 通过；`learningArchive.test.ts` 6 例、`learningArchiveImport.test.ts` 3 例）。

### 2.6 SVG 安全与依赖
- 结构守卫：`learning/services/svgSanitize.ts:22-32` 拒绝脚本/事件属性/伪协议/foreignObject/iframe/embed/object；`SafeSvg.tsx:12-17` DOMPurify 3.5.2 `USE_PROFILES:{svg:true}` + 标签/属性黑名单；守卫拒绝或净化失败统一静态降级占位；未净化字符串不进 `innerHTML`（`SafeSvg.tsx:44`）。
- 错误兜底：`CardsPanel.tsx:85-90` 四个视图统一包 `ErrorBoundary level="message"`。
- 13 类视图：`learning/services/blocks.ts:7-9` VIEW_KINDS（draw/steps/tree/web/flow/compare/cause/analogy/layers/instance/timeline/scale/formula）；`visualRegistry.ts` 注册器拒绝未知 kind。
- 依赖：`package.json` 运行时依赖 `dompurify 3.5.2` 精确锁定；`dist` 主 chunk 已含 DOMPurify 代码。

---

## 3. 独立反例探针结果（`work/reviews/increment2-probe.ts`，非产品测试）

| # | 反例构造 | 结果 |
|---|---|---|
| A | 96h 封口：把已建组置为超 96h 的未封口 building 组，再成第二张卡 | **FAIL（阻断）**：第二张卡复用旧组（`groupId` 相同），组数仍为 1，未另起新组——服务层 96h 封口被绕过，详见 §4.1 |
| B | 导入合并：本机 review/interval 86400000/ease 2.1/reps 7/history 1 条，归档为 new 空调度；再重复导入；v3 空包 | PASS：本机调度进度原样保留，空内容补齐为 `merged`；重复导入 `kept`，组/工作区/QA 不重复补；v3 空包零写入 |
| C | stopped 回合 digest（自动/候选路径） | PASS：返回 `denied`，不落卡 |
| D | 全局手动位允许、会话覆盖 `off` 时手动成卡 | PASS：`denied`，不被全局手动位兜底 |
| E | 默认 manual digest → 改 auto 策略后同一回合 digest | PASS：默认被拒；启用后 `created`，落卡 `status=new` |

---

## 4. 阻断返工项（REWORK，须给实现者可执行定位）

### 4.1 【P1】成卡服务层 96h 封口可被绕过，超窗旧组继续接收新卡

**现象**：`cardService.resolveChatGroup` 只要存在「未封口、state=building」的聊天组就复用，未校验该组是否仍在 96h 追加窗口内。探针 A 实测：超窗旧组被第二张卡复用，未另起新组，违反方案 §8.4（96h 封口后新回合另起新组）与 §10.4（分组/封口状态机）。

**现状补充**：当前聊天侧两个接线点（`learningHook.ts:104`、`store.ts:1144`）均传 `mode:'B'`，线上卡片暂走独立卡、组归属尚未触发；该缺口为服务层潜伏缺陷，模式 A 聊天侧分组接线前必须先补齐窗口判定，否则超窗分组会直接进入成卡链路。

**定位**
- `web/src/learning/services/cardService.ts:412-435` `resolveChatGroup`：复用条件仅 `!g.sealed && g.state==='building'`，未调 `shouldAppend` / `shouldSeal`。
- 关联：`cardService.ts:250-252` 组归属判定；`groupMachine.ts:57` `shouldSeal`、`srs.ts:260` `shouldAppend`、`srs.ts:25` `WINDOW_MS` 已在规则层就绪。

**修复清单**
1. `resolveChatGroup` 复用旧组前增加窗口判定：`open && !open.sealed && open.state==='building' && shouldAppend(open, now)` 才复用；`shouldAppend` 为 false（超窗/已封口）时新建组。
2. 新建组时落 `firstAt=now`、`state='building'`、`sealed=false`；沿用既有 `isOversized` 30 卡软上限校验。
3. 补单测：超窗未封口组不被复用（探针 A 场景）；窗口内组继续追加；已封口组另起新组；超上限拆分。
4. 回归：确认手动/半自动/自动三路径组归属一致。

### 4.2 【P1】归档导入未纳入 staging 事务，失败可留半套卡片（TD-029）

**现象**：学习域记录在聊天会话 staging 提交之后，由 `mergeLearningArchive` 直写主存储 CardPort；导入中途异常（部分卡已保存、后续条目失败/中断）时，已落卡无法随聊天会话整体回滚，存在半套卡片。方案 §10.5「导入事务：复用 staging 暂存→校验→同事务提交；校验失败整体回滚，不产生半套卡片」未闭环；`docs/progress.md:524` 已把暂存事务列入增量二范围。

**定位**
- `web/src/services/chat/history/importArchive.ts:263` `await mergeLearningArchive(getCardPort(), learningRaw)`：在 `flushSessions()` 会话 staging 提交之后执行，不在同一事务内。
- `web/src/learning/services/archiveImport.ts:20-59`：逐卡 `saveCard`、逐组/工作区/QA 补齐，无批量事务、无回滚钩子。
- 既有参照：`services/chat/db.ts:169-261` 会话 staging 暂存→校验→同事务提交/整体 abort 模式。

**修复清单**
1. 把学习域记录（卡/组/工作区/QA）纳入与聊天会话同一导入批次：先暂存到 staging 层（或同事务可回滚队列），校验全部通过后同事务提交；任一校验失败整体回滚，不留半套。
2. `CardPort` 增加事务/批量提交接缝（或在导入编排层提供 `begin/rollback/commit`），内存夹具与 IDB 适配分别实现；单测覆盖「中途失败 → 本机无新增/无改动」。
3. 导入合并计数（inserted/merged/kept/groups/workspaces/qas）在事务提交后再对外上报；重复导入幂等口径保持现状。
4. 补一条端到端往返用例：v4 导出 → 清历史 → 导入，重复导入不重复建卡、不覆盖进度；失败回滚不留残留。

---

## 5. 登记在案、本轮未闭环项（按 TD 编号复核，非静默非阻断）

> 以下各项在 `docs/tech-debt.md` / `implementation.md` 已声明留后续里程碑；本轮独立确认其现状与缺口，未计入 §4 阻断，但需在后续里程碑显式验收，不得在本增量验收记录中按「已闭环」引用。

- **TD-025 学习工作区问答未接 Provider 门面**：`CardsPanel.tsx:350-361` `WorkspaceView` 为纯占位文案，无提问输入、无看板问答调用、无离线错误态；`LearningQa` 模型自持逻辑消息/版本 ID（`cardPort.ts:176-186`）已就位，但无运行流写库。后续接入须复用双 API / 额外请求头，离线或不可用时视图显式报错。
- **TD-026 会话内多选问答成卡未实现**：当前仅单条「存为卡片」；无消息选择区、无多选批量候选/手动成卡 UI 与服务动作（方案 §6.2/§308-309）。
- **模式 A 聊天侧分组尚未接线**：`learningHook.ts:104`、`store.ts:1144` 均传 `mode:'B'`，线上卡片为独立卡；组归组/封口/连续组复习的聊天侧触发待模式 A 接入（与 §4.1 窗口判定一并收口）。
- **TD-027 / TD-021 浏览器侧未复核**：DOMPurify 浏览器净化路径、IDB v12 升级与索引查询/软删/恢复/级联/幂等查重，目前只由 Node 内存夹具覆盖；结构守卫有 Node 单测（`learningArchiveImport.test.ts:66-70`），真实浏览器 / WebView 行为待无头浏览器或真机复核。
- **TD-028 新视图 en i18n 未补**：`CardsPanel.tsx`（33 处中文行）、`CardsPolicySetting.tsx`（11 处）、`SafeSvg.tsx`（6 处）文案直写，未迁入 `i18n/zh.ts` / `en.ts` 键；英文界面当前会显示中文标签。
- **运行时 ZIP 端到端往返未在沙箱触发**：v4 四段读写由规则/编排单测覆盖，真实 fflate ZIP 装配与解析往返留无头/真机复核。

---

## 6. 非阻断观察项

1. `backup.ts:61-64` `clearHistory` 先软删聊天卡、后 `replaceHistory`；若 `replaceHistory` 失败，聊天卡已被软删而历史未替换，建议核对失败补偿顺序（与 §4.2 事务收口一并考虑）。
2. `cardService.resolveChatGroup` 未校验 `sealed` 之外的封口态（已由 `!g.sealed` 覆盖，随 §4.1 修复一并补断言）。
3. 复习组视图未展示缺卡/孤儿/暂停卡的排除状态；组元信息仅显示在册卡数，建议后续在管理/复习视图标注。
4. 实现回执称 `dist` 约 5.22M / 89 JS；实测 5.8M / 89 JS，体积口径不一致，不影响功能。
5. 候选编辑器仅支持正反面/标签编辑；挖空槽、来源引用预览在本增量未开放，留后续候选链路迭代。
6. `learningCardService.test.ts` 组评分用例只断言 `failedRounds` 与到期非负，未断言整组卡均回 `learning`；建议在 §4.1 返工补测时一并加固。

## 7. 剩余真机 / 未验证项（不得顶替真机结论）

- 浏览器 / WebView 内 IDB v12 升级路径、索引查询、软删/恢复/级联/幂等查重实测。
- DOMPurify 真实 SVG 注入（脚本/事件属性/伪协议/外链）净化与降级占位端到端表现。
- 自动/半自动成卡真机链路、工作区问答、多选成卡、完整管理交互、离线错误态。
- 本轮未重出 APK、未做真机点验、未触发真实模型调用。

## 8. 只读约束说明

- 本轮仅读取源码、测试与既有规划/评审文档；未修改产品源码、测试与壳工程，未新增产品测试放行门禁。
- 未出包、未 push、未读取/打印 API Key、请求头或凭据；新增源码/测试/工作证据经扫描无真实 Key、Bearer、`.claude`、`settings.json`、本机绝对路径命中。
- 独立探针留存于 `work/reviews/increment2-probe.ts`；临时调试脚本未留入产品目录。

---

## 9. R1 复审（2026-12-25，针对 §4.1 / §4.2 返工与缺口收口）

> 复审人未参与本轮实现；只读产品源码 / 测试，未改产品代码、未出包、未 push、未读取凭据。复审依据 `work/learning-increment2/rework.md`，结论以独立实跑与源码行号为准，不采信实现自述。
> 复审范围：两项 P1 阻断修复复核（服务层 96h 封口、学习域导入事务），以及工作区问答、模式 A 接线、批量成卡、i18n、浏览器探针、v4 往返 / 幂等保进度。

### 9.1 复审门禁实跑记录（独立复跑，`chat-app/web/`）

| 门禁 | 命令 | 真实结果 | 退出码 |
|---|---|---|---|
| 类型检查 | `pnpm type`（`tsc -p tsconfig.json`） | 无类型报错 | 0 |
| 代码检查 | `pnpm lint`（`oxlint src test rspack.config.ts`） | **0 warning / 0 error**，204 文件 | 0 |
| 单测 | `pnpm test`（node:test + tsx） | **209 通过 / 0 失败 / 0 跳过 / 0 取消**（duration ≈ 9.60s） | 0 |
| 生产构建 | `pnpm build`（rspack production + licenses 归集） | 编译成功；`dist` **284 文件 / 89 JS / 5,230,146 字节** | 0 |
| 自有反例探针 | `node --import <tsx-loader> ../work/reviews/increment2-probe.ts` | A 组 96h 绕过 **false**；B/C/D/E 全 PASS | 0 |
| 浏览器探针 | `node work/learning-increment2/probe.mjs`（Playwright + 系统 Chromium） | IDB v12 四存储 / 3 项索引回读 + DOMPurify 4 项全部 PASS，退出码 0 | 0 |

**测试计数闭合**：新增 3 个套件 15 例——`learningArchiveTransaction` 3、`learningCardGroup` 6、`learningCardServiceRework` 6；209 例与上轮 194 例口径衔接，旧 18 套件用例数未删未放宽（见 §1.1）。

### 9.2 原阻断项复核

#### 9.2.1 R1 96h 封口绕过（原 §4.1）——已闭环

- 复用判定：`learning/services/cardService.ts:436-472` `resolveChatGroup`，复用旧组条件同时满足 `!g.sealed`、`g.state==='building'`、`shouldAppend(g, now)`、`!isOversized(...)`；超窗 / 超上限旧组先 `sealGroup` 封口（`:451-456`），再另起新组。
- 窗口常量：`learning/services/srs.ts:25` `WINDOW_MS = 96*3600*1000`；`shouldAppend` `:260-263` 距组首条超窗返回 false；`isOversized` / `sealGroup` 在 `groupMachine.ts:52 / :189`。
- 回归测试：`test/learningCardGroup.test.ts:78-94`（超 96h 旧组不复用、另起新组且旧组 `sealed=true`，组数=2、新卡 `groupId` 不等于旧组）；另有已封口组不复用、超上限拆分、模式 B 不挂组、off 不兜底等用例。
- 自有探针 A 复跑：`firstAt = NOW - WINDOW_MS - 1000` 的未封口 building 组，第二张卡未复用（`bypass=false`，组数=2），上轮 FAIL 现象不再复现。
- 补充核查：`learningHook.ts:27 / :106 / :151` 均经 `groupModeFor(sessionId)` 解析形态，不再写死 B；服务层无 Provider / 模型调用（`learning/services/` 除 `workspaceQa.ts` 外无 `streamActiveMessage / activeProvider` 引用），本地规则拼装不触发后台模型调用。

#### 9.2.2 R2 学习域导入事务（原 §4.2 / TD-029）——学习批次自身已闭环，跨存储事务为残余项

- 端口接缝：`learning/ports/cardPort.ts:196` `LearningImportBatch`、`:240` `commitLearningBatch(batch)`。
- 内存夹具：`learning/storage/memoryCards.ts:134-160` 提交前快照四张 Map，写入抛错即 `restore()` 回滚并抛出。
- IDB 适配：`learning/storage/indexedDbCards.ts:168-184` 单事务跨 `cards / cardGroups / learningWorkspaces / learningQas` 四存储 `put`，catch 中显式 `tx.abort()` 后抛出。
- 两阶段编排：`learning/services/archiveImport.ts:48-122`——阶段一只读本机快照、按幂等键 / ID 合并、逐条校验（缺 `id / idempotencyKey / sourceKind / qa.workspaceId` 即抛错，零写入）；阶段二 `commitLearningBatch` 单批提交；合并计数提交后上报。
- 事务测试：`test/learningArchiveTransaction.test.ts` 3 例——
  1. 提交阶段注入失败（`failingCommitPort`）：本机零新增，既有卡 `ease 2.1 / reps 5 / interval 1234` 与进度不被破坏；
  2. 校验失败前零写入（`writes` 为空、主存储无残留）；
  3. v4 导出 → 新库导入 → 重复导入：进度保留（`ease 2.1 / reps 7 / interval 86400000 / history 1`），重复导入 `cardsKept=1`，组 / 工作区 / QA 不重复补齐（`learningArchiveTransaction.test.ts:100-122`）。
- **残余项（非本轮阻断，见 §9.4）**：学习批次自身 all-or-nothing；但 `services/chat/history/importArchive.ts:261-263` 仍先 `flushSessions()` 提交会话 staging，再 `mergeLearningArchive`，学习记录与会话记录分处两个 IDB 事务，跨存储单事务原子性未闭环（与 `docs/tech-debt.md:45` TD-029 残余口径一致）。

### 9.3 承诺缺口复核（源码:行号）

| 项 | 复核结论 | 证据 |
|---|---|---|
| TD-025 工作区问答 | **已接线，非占位**。输入框 / 提交按钮 / busy / 错误态 / QA 列表齐全；复用现有 Provider 门面，未另起通道；QA 自持 question/reply 版本 ID，`replyParentId` 串接历史；历史 QA 仅作本地上下文，不静默二次调用；错误落 `status='error'` 记录后抛出 | `learning/services/workspaceQa.ts:28-96`（`createId()` :38-39、`streamActiveMessage` :54-64、`replyParentId` :82、错误落库 :71-74/:90/:92-94）；`CardsPanel.tsx:357-403`；`learning/state/cardsStore.ts:167-202` `askWorkspace / workspaceBusy / workspaceError / qas`；端口经函数参数注入，不直连 storage / api 适配 |
| TD-026 会话内多选成卡 | **服务 / 钩子就绪，UI 入口留增量三**。批量逐条独立策略校验 + `buildCard` 幂等；当前聊天消息区仅有单条「存为卡片」入口，无多选复选框 / 批量候选确认 UI | 服务 `cardService.ts:345-356` `createManualCards`；钩子 `learningHook.ts:112-156` `saveRepliesAsCards`；单条入口 `AssistantMessage.tsx:171-179` 按 `capability.manual` 显隐；全仓无 `saveRepliesAsCards` 的 UI 调用方 |
| TD-027 浏览器 / SVG 净化 | **无头探针已跑通**；真机 WebView 待复核。探针覆盖 IDB v12 四存储 + 索引回读、良性 SVG 保留、`script / onload / javascript:` 剥离 | `work/learning-increment2/probe.mjs` 退出 0；`probe.html` 四存储与 `idempotencyKey / groupId / workspaceId` 索引查询；`SafeSvg.tsx:13-18` SVG 白名单 + 标签 / 属性黑名单；`CardsPanel.tsx:87-92` 视图包 `ErrorBoundary level="message"` |
| TD-028 en i18n | **已闭环**。zh / en 各 **227 键一一对应**，无缺键 / 多余键；组件经 `useTranslate()` 消费；学习组件源码内残留中文仅为注释 | `i18n/zh.ts` / `i18n/en.ts` 键集合程序化比对 `miss=[] / extra=[]`；`CardsPolicySetting.tsx`、`SafeSvg.tsx` 中文行均为文件头注释 |
| 模式 A 组形态持久化 | **服务 / 钩子 / 存储就绪**；会话级 A/B 选择 UI 入口未铺开（见 §9.4 观察项） | `policySettings.ts:79` `readGroupMode` / `:85` `writeGroupMode`（KvPort，缺省 B）；`cardService.ts:310` `groupModeFor`；`cardsStore.ts:156-160` `setSessionGroupMode / sessionGroupMode` |
| 13 类视图注册表 | 13 类已注册：draw / steps / tree / web / flow / compare / cause / analogy / layers / instance / timeline / scale / formula；未知 kind 走 `validate` 拒绝降级 | `learning/services/visualRegistry.ts:62-233` |
| ZIP v4 导出 / 导入 | 版本 4，兼容 v3；四段学习分区随包导出；v4 往返 + 重复导入保进度由事务测试覆盖 | `history/format.ts:12` `EXPORT_FORMAT_VERSION=4`、`:15` 最低兼容 3；`history/exportArchive.ts:54-65`；`archiveMapping.ts:21-26` 条目名 |
| 学习域 / 聊天域隔离 | `clearHistory` 仅软删 `sourceKind='chat'` 卡；学习工作区卡与复习进度始终保留 | `cardService.ts:418-428` `clearChatCards`；`backup.ts:59-65`；`cascadeSession` `:410-412`、`cascadeWorkspace` `:414-416` |
| IDB v11→v12 四存储 | `DB_VERSION=12`，`ensureStore` 升级回调建新存储与索引；`cards / cardGroups` 均有 `sourceKind` 索引 | `services/chat/db.ts:12`、`:104-131`；类型声明 `:36-70` |

### 9.4 残余项与可验收条件（留后续里程碑，不得在本增量按「已闭环」引用）

1. **TD-026 多选成卡 UI（低）**：服务 `createManualCards` + 钩子 `saveRepliesAsCards` 已就绪。
   - 可验收条件：聊天消息区提供多选复选框；批量候选确认 / 丢弃与批量手动成卡闭环；补一条端到端用例（多选 → 逐条校验 / 幂等 → 成卡或候选）；多选结果不落半套。
2. **TD-029 跨存储事务（中）**：学习批次内部已 all-or-nothing，但会话 staging 与学习批次仍是两个 IDB 事务。
   - 可验收条件：扩展会话提交事务覆盖学习四存储（或为学习记录设独立 staging），使会话 / 学习记录同事务提交或整体回滚；注入「会话已提交、学习批次失败」场景，验证无跨域半状态；真实 fflate ZIP 往返中复核回滚口径。
3. **模式 A 会话级选择入口（观察项）**：`setSessionGroupMode` 动作已存在，但无组件调用；当前所有会话缺省 B，模式 A 连续组在 UI 上不可选。
   - 可验收条件：卡片面板会话策略区补 A/B 形态 Select，写入 `writeGroupMode`，复习视图按整组呈现；与多选入口同批收口即可。
4. **TD-027 真机 WebView（中）**：无头探针用合成 schema 与独立 `dompurify/dist` 净化库，未在浏览器内跑应用真实 v11→v12 升级与 `SafeSvg` 配置端到端。
   - 可验收条件：真机 / WebView 复核恶意 SVG 注入（脚本 / 事件属性 / 伪协议 / 外链）净化与降级占位、ErrorBoundary 兜底；真实旧库升级到 v12 后四存储与索引可读。

### 9.5 非阻断观察项

1. 浏览器探针 `probe.html` 直接加载 `node_modules/dompurify/dist/purify.min.js`，未走应用打包产物；后续可改为在 `dist` 页面内复核，确认 `SafeSvg.tsx:13-18` 配置与打包后净化行为一致。
2. 工作区当前为单工作区（`DEFAULT_WORKSPACE_ID`）；多工作区编排不在本增量范围。
3. 实现回执称 `dist` 约 5.23M；实测 5,230,146 字节（`du -sh` 四舍五入显示 5.8M），口径差异不影响功能。
4. 候选编辑器仅支持正反面 / 标签；挖空槽、来源引用预览留后续候选链路迭代（沿用上轮 §6）。

### 9.6 沙箱未验证项（不得顶替真机结论）

- 未触发真实模型调用；工作区问答的真机 / 通道表现、后台续流未验。
- 未重出 APK、未做真机点验；浏览器 IDB 真实升级路径、WebView 渲染差异待 §9.4 第 4 条复核。
- 本轮仍未修改产品源码 / 测试 / 壳工程，未新增产品测试放行门禁；未出包、未 push、未读取 / 打印凭据。
