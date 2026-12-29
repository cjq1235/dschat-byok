# R4（F2 对话成卡 interactive MVP）实现说明与边界（供审核核对）

> 执行分支：`feat/r4-interactive-cards`，基线 `1d9f079`（叠 R1 图片成卡、R2 SVG 教学闭环 + OpenAI `thinking` 透传、R3 apkg 导出、§13.7 v2 文档）。
> 本说明只记录实现映射、证据与取舍，**不构成自评 PASS**；独立审核 Agent 实跑门禁并看图后再下结论。
> 工作纪律：仅在 `wt-r4` 写码与跑门禁，未执行 `git add` / `commit` / `push` / 提 PR；未改 `package.json` / `pnpm-lock.yaml`，未新增运行时依赖；未写 jsdom 组件测试；确认成卡前不写持久化 `status='candidate'` 卡。

## 1. 规格工作项映射（执行计划 §7 #1–#7，spec §3.2）

| # | 规格项 | 代码位置 |
|---|---|---|
| 1 | 解析器：纯函数 `parseInteractiveCardOutput`，`InteractiveCandidate` / `{ candidates, truncated }` 类型；严格顶层 JSON 数组口径；12 条截断；逐项校验；长度裁剪 | `web/src/learning/services/interactiveCardParse.ts`（`InteractiveCandidate` 类型上移到 ports，避免 ports 依赖 services，满足结构门禁） |
| 2 | 端口：`INTERACTIVE_COMPOSER_TIMEOUT_MS = 30_000`；`InteractiveCardComposer.analyze`；`followUp` 可选；错误分类；不动 `CardAiComposer` 既有契约 | `web/src/learning/ports/interactiveComposer.ts` |
| 3 | 适配器：复用当前 Provider/模型/Key + `streamActiveMessage`；`thinking:{type:'disabled'}`、`tools:[]`；14k 总截断 + priorContext 200 字摘录；followUp 入参；30s `AbortController` 收口；零重试；错误四分类；解析 null / 空候选 → `invalid_output` | `web/src/learning/storage/providerInteractiveComposer.ts` |
| 4 | draft 级入库与幂等：`createDraftCards`；`ConfirmedDraft` / `ChatSourceAnchor`；`CardSourceRef` 构造与 `checkSourceConsistency`；`sourceHash` + discriminator；跳过 extractSnapshot/classify/AI；cloze 解析校验；diagram 降级；模式 A 一次 `resolveChatGroup` + 组内 seq 递增；模式 B 独立卡；`ChatRoundInput` 可选判别串零回归 | `web/src/learning/services/cardService.ts`；`web/src/learning/services/cardIdempotency.ts`（`normalizeFingerprintText`） |
| 5 | 组合根：`getInteractiveComposer()` 单例；测试缝仅 URL `?r4E2e=1` 挂出；reset 清超时覆写 | `web/src/learning/storage/serviceRoot.ts` |
| 6 | 会话锚点映射：纯函数 `buildInteractiveContext` 复用既有 excerpt / branchPath / webSources 口径，不读 store（避免 learningHook↔store 环依赖） | `web/src/services/chat/learningHook.ts` |
| 7 | UI 面板：入口按钮挂 `AssistantMessage` 消息操作区；loading / 候选列表 / 编辑 / 勾选丢弃 / 单项追问 / 确认回显；确认前零写库；i18n zh/en 成对键；模块 CSS 只用 theme 变量 | `web/src/components/learning/InteractiveCardPanel.tsx`、`InteractiveCardPanel.module.css`、`web/src/components/messages/AssistantMessage.tsx`、`web/src/i18n/zh.ts`、`web/src/i18n/en.ts` |

## 2. 解析器精确口径（`interactiveCardParse.ts`）

**整体口径（任一不满足 → 返回 `null`，零修补、不做围栏剥离 / 前缀后缀裁剪）：**

- 输入必须是可 `JSON.parse` 的文本；解析失败 → `null`。
- 顶层必须是 **JSON 数组**：wrapper 对象（如 `{cards:[...]}`）、数字、`null`、字符串、布尔 → `null`。
- Markdown 围栏（```json … ```）、前后解释文字、混排文本 → `null`（与 `cardAiComposer.ts` 严格 `JSON.parse` 口径一致；未复用旧的显式拒绝数组的 `parseCardAiOutput`）。

**逐项口径（单项坏只跳过该项，不误杀其他合法项）：**

- 每项必须是对象；必须存在五个字段：`point` / `suggestedKind` / `draftFront` / `draftBack` / `quote`。
- `point` / `draftFront` / `draftBack` 为 trim 后非空字符串；`quote` 必须是字符串（允许空字符串，但字段缺失 → 该项 invalid）。
- `suggestedKind` 必须 ∈ `'qa' | 'cloze' | 'diagram'`，否则该项 invalid；`draftBack` 为空字符串 → 该项 invalid。
- 多余字段容忍忽略。
- 长度裁剪（纯安全上限，注释已标注）：`point ≤ 200`、`draftFront ≤ 1000`、`draftBack ≤ 8000`、`quote ≤ 500`。

**截断口径：** 以**原始数组元素数**为准，`>12` 即标 `truncated: true` 并取前 12 条；`≤12` 不截断（`truncated: false`）。非法项在过滤后仍可能使有效候选少于 12，`truncated` 只反映原始数组是否超 12。

## 3. 端口与适配器口径

### 3.1 契约（`interactiveComposer.ts`）

- `INTERACTIVE_COMPOSER_TIMEOUT_MS = 30_000`：独立常量，不受 R2 SVG §13.7 预算池 / 递增超时参数影响。
- `InteractiveComposerInput = { replyContent: string; priorContext: string[]; followUp?: { point: string; instruction: string } }`。
- `InteractiveFailureReason = 'timeout' | 'provider_error' | 'empty_output' | 'invalid_output'`；`InteractiveComposeError` 携带 `reason`。
- `InteractiveCardComposer.analyze(input): Promise<InteractiveCandidate[]>`；普通调用不传 `followUp`。

### 3.2 适配器（`providerInteractiveComposer.ts`）

- **通道隔离（ADR-005）**：复用 `activeProvider()` 当前同一 Provider / 模型 / Key，走 `streamActiveMessage`；不自动切换通道 / 模型 / Key。请求体带 `thinking: { type: 'disabled' }`、`tools: []`（OpenAI codec 实际只透传 `thinking`，`tools`/`safety_check` 被 codec 忽略，与既有 `providerCardAiComposer.ts` 行为一致）。
- **上下文截断**：`PROMPT_MAX_CHARS = 14_000` 总上限；`priorContext` 最多 4 条、每条裁 200 字符；超限时先弹 priorContext 再按比例缩 `replyContent`。`followUp.point ≤ 200`、`followUp.instruction ≤ 500`。
- **提示词契约**：不可信数据隔离声明；1–12 条；五字段；`suggestedKind ∈ qa/cloze/diagram`；**cloze 的 `draftFront` 必须用 `==词==` 包裹槽位**（例：`冷气团温度==低==、密度==大==`），不得用下划线 / 空格占位；不要 wrapper / 围栏 / 解释文字。
- **超时与错误**：`AbortController` + `setTimeout` 30s 收口；`timedOut` 标志区分用户 / 内部取消与超时；到点 abort 后抛 `timeout`。原始空输出 → `empty_output`；解析器返回 `null` 或合法数组但候选为空 → `invalid_output`；其余 Provider 异常 → `provider_error`。**零自动重试**。
- **测试缝**：`configureTestingInteractiveComposer({ timeoutMs })` 模块级覆写，仅在探针 URL 带 `?r4E2e=1` 时由组合根挂到 `window.__interactiveComposerTest`；生产普通加载不暴露；默认常量断言仍为 `30_000`。

## 4. draft 级入库与幂等（`cardService.ts`）

### 4.1 类型

- `ConfirmedDraft = { front: string; backText: string; kind: CardKind; tags?: string[]; clozeText?: string; quote?: string; idempotencyDiscriminator?: string }`。
- `ChatSourceAnchor = { sessionId; questionMessageId; replyMessageId; questionExcerpt; replyExcerpt; branchPath; capturedAt; webSources?; mode? }`（`mode` 缺省 `'B'`）。

### 4.2 指纹与幂等

- `sourceHash = hashContent([source.questionExcerpt, backText, source.replyMessageId, discriminator])`。
- `discriminator = draft.idempotencyDiscriminator ?? \`${index}:${fnv1a32(normalizeFingerprintText(front))}\``；`normalizeFingerprintText` = trim + 折叠连续空白 + 小写（`cardIdempotency.ts` 新增纯函数；`fnv1a32` / `hashContent` / `buildIdempotencyKey` / `checkSourceConsistency` 全部复用既有导出，未重写 fnv1a）。
- `ChatRoundInput.idempotencyDiscriminator` 为**可选**：不传时 `sourceHash` 参与部分与历史逐字节一致（条件 push，不加第 4 段）；既有手动 / 半自动 / 自动路径均不传，回归单测断言哈希与旧口径完全一致。
- 命中既有未删卡 → `reused`；命中软删卡 → 刷新草稿内容与来源快照后复活（与手动链路 `restoreDeleted` 对齐），回显 `created`（manual）。

### 4.3 入库规则

- **跳过** `extractSnapshot` / `classify` 及一切 AI 调用：front/back 已由用户确认定稿；快照 `snapshot = { front: finalFront, backText }`。
- 门槛：`front` / `backText` trim 后非空，否则 `denied: empty_draft`；`checkSourceConsistency` 不过 → 按其 `reason` 返回 `denied`；`port.saveCard` 异常走逐项失败结果。**单条失败不影响同批其他条，整批非原子**。
- **cloze**：`clozeText = draft.clozeText ?? front`；`parseCloze(clozeText, draft.tags ?? [])` 结果不合法或 0 槽位 → `denied: cloze_invalid`，不静默产坏卡。
- **diagram**：R4 无 SVG 入参，draft 无 SVG 内容，安全降级为 `qa`（避免卡面无渲染内容）；非法 kind 同样回落 `qa`。
- 复用既有 `findByIdempotencyKey` / `saveCard` / `saveGroup` 与 FlashCard 默认结构（`status:'new'`、`interval:0`、`ease: DEFAULT_EASE`、`due: now`、`reps:0`、`lapses:0`、`history:[]`、`images:[]`、`sourceKind:'chat'` 等）。

### 4.4 组归属（§2.5）

- `source.mode === 'A'`：整批只调用 **一次** `resolveChatGroup(port, { sessionId, branchPath, mode }, now)`；循环内 `seq = (group.cardIds?.length ?? 0) + 1`，存卡后 `group.cardIds = [...group.cardIds, card.id]` 并 `saveGroup`；多次 draft 下 seq / cardIds 严格递增、不覆盖。
- `mode === 'B'`：`groupId = null`，不建组。
- `resolveChatGroup` 签名放宽为 `Pick<ChatRoundInput,'sessionId'|'branchPath'|'mode'>`，既有调用不传判别串，行为零影响。

## 5. UI 面板口径

- **入口**：`AssistantMessage` 既有手动存卡按钮旁新增 `IconDataOutline16` 按钮，`aria-label` / i18n 键 `cardsInteractiveEntry`；流式 / 非完成态禁用（口径与存卡按钮一致）；capability.manual 门槛同存卡按钮。ADR-011 限制的是导出菜单，对话成卡入口挂消息操作区为计划明确批准。
- **零写入纪律（硬约束）**：确认前所有候选（AI 原始返回、编辑后草稿、追问子项）只存组件本地 state（内存）；不调 `port.saveCard`、不写 `status='candidate'` 持久化卡、不建空组；关闭 / 取消即全部丢弃。帮助文案明确区分「面板内临时候选（关闭即清空）」与系统持久化候选卡概念。再次打开需重新分析。
- **流程**：打开即 `analyze` → loading 骨架「AI 正在整理知识点…」→ 候选列表（checkbox 默认全选、题型标签、正面 input、背面 textarea、引用小字、丢弃 / 追问展开）→ 单项追问（每候选最多一次；子项插在父项下，父项标「已追问」；追问中仅该项按钮禁用；追问失败只提示该项，不影响已有候选）→ 「确认所选（N）」调 `createDraftCards`，逐项回显 `created / reused / denied` 徽章。
- **确认入库**：`questionExcerpt` / `replyExcerpt` 从当前锚点会话截取 ≤200 字，`branchPath` / `capturedAt` / `webSources` 复用 `buildInteractiveContext` 既有口径；discriminator 用原候选下标 + `fnv1a32(规范化 point)`；提交期间按钮禁用防连点。
- **i18n / CSS**：`zh.ts` / `en.ts` 成对新增 23 个 `cardsInteractive*` 键 + `cardsKindDiagram`；面板样式 `InteractiveCardPanel.module.css`，只用 `theme.css` 别名变量；textarea `width:100%`，无横向滚动。合并 / 拆分 / 换题型按钮留 R5，本轮不放空按钮。

## 6. 门禁证据（沙箱真实运行）

### 6.1 Web 四门禁（`wt-r4/web/`）

| 命令 | 退出码 | 结果 |
|---|---|---|
| `pnpm type` | 0 | 无类型错误（tsconfig） |
| `pnpm lint` | 0 | 0 warning / 0 error（oxlint 244 文件） |
| `pnpm test` | 0 | **361 通过 / 0 失败**（基线 342，R4 新增 19 例，`web/test/learningInteractiveCard.test.ts`） |
| `pnpm build` | 0 | Rspack 编译成功 |

新增 19 例覆盖：解析器合法数组 / wrapper / 坏 JSON / 围栏 / 前后缀 / 单项缺字段 / 非法题型 / 空背面 / 12 条截断 / 长度裁剪；适配器流收集、默认 30s 常量 + 注入短超时 abort 映射 `timeout` 且零重试、四错误分类、14k 与 200 字截断、followUp 入 payload；`createDraftCards` 互异键 / 复用不增卡 / 判别串变化 / 非法 cloze 拒绝 / 空文本拒绝 / 模式 A 组 seq 递增 / 模式 B 独立 / 一致性拒绝 / diagram 降级 / 软删恢复 / 不传判别串哈希回归 / 测试缝默认常量。

### 6.2 Playwright 无头假流探针（`work/r4-interactive-probe.mjs`）

- 本地静态 server + 假 OpenAI SSE server；真实 `page.click` / `page.fill` / `keyboard.press`；`page.evaluate` 仅用于种子会话数据准备与只读 IDB 计数 / 字段断言；未用 `el.click()`，未用 `work/cdp-*.mjs`。
- **24 项断言全部 PASS，0 error**（报告 `work/r4-evidence/probe-report.json`）：
  1. 确认前 IDB 卡片 / 组数 = 0（零写入）；候选渲染 4 项；渲染后仍零写入；确认入库 3 张（模式 A 一组、`cardIds` 3 个、seq `[1,2,3]`）；正面保留编辑稿（未走回合抽取覆盖）；复习页可见；窄视口无溢出 / 无 pageerror / 无 console error。
  2. 重开重分析原样确认 4 张 → 全部 `reused`，卡片数不增；结果徽章回显。
  3. 追问请求携带 `point` / `instruction`；追问子项未确认即零写入。
  4. 围栏坏 JSON → 错误态 + 手动「重试」恢复合法数组；全程零写入；请求计数恰为 2（一次坏稿 + 一次重试）。
  5. 挂流经测试缝注入 200ms 超时 → 超时类错误；零自动重发（请求计数恰为 1）；零写入。
  6. 宽视口 1280×800 无横向溢出 / 无 pageerror / 无 console error。
- 截图（`work/r4-evidence/shots/`）：loading 态、候选编辑态 390、复习页新卡 390、追问展开态、错误重试态、超时态、候选列表 1280；已逐张 Read 复核：弹窗滚动自然、字体清晰、无重叠 / 截断 / 按钮挤压、对比达标。

### 6.3 真实模型回归（`work/r4-real-model.mjs`，脱敏落盘）

- 凭据仅由进程环境变量 `DEEPSEEK_API_KEY` 注入，**未打印 / 未落盘 / 未入截图 / 未入 git**；截图前 Key 输入框不在画面中。
- 端点 `https://api.deepseek.com`，模型 `deepseek-flash`，请求体带 `thinking:{type:'disabled'}`。浏览器真实 UI 端到端走「对话成卡」→ 候选整理 → 确认入库。
- **第 1 轮（提示词未要求 cloze `==` 标记）**：9 候选一次解析成功，耗时 2047ms；确认 3 项 → 2 张 `已新建`、1 张 `未入库：cloze_invalid`（模型用下划线 `____` 占位，不符合既有 `==词==` 槽位口径）。
- **提示词增补 cloze 槽位标记规则后第 2 轮**：9 候选一次解析成功，耗时 2027ms；确认 3 项 → **3 张全部 `已新建`**，IDB 卡数 `0 → 3`；无网络失败、无 pageerror。脱敏候选 JSON 与统计见 `work/r4-evidence/real-model/summary.json`；截图 `real-r4-candidates-390.png` / `real-r4-candidates-1280.png` / `real-r4-results-390.png`，已 Read 复核内容质量。
- 偶发格式失败处理：严格解析口径下模型若输出围栏 / wrapper 会被拒为 `invalid_output`，面板提供手动「重试」按钮（显式用户动作）；本轮两次真实调用均一次解析成功，未触发格式失败重试。

### 6.4 壳门禁（`wt-r4`）

| 命令 | 结果 |
|---|---|
| `source work/android-build-env.sh` | JDK17 绿色目录 + 本地信任库导出成功 |
| `bash work/sync-web-to-shell.sh` | 286 个文件同步到 `shell-android/app/src/main/assets/web` |
| `node work/verify-shell-web.mjs` | 哈希一致；第三方许可证随产物分发，退出码 0 |
| `node --test work/verify-android-webview.mjs` | **7/7 PASS，0 fail** |
| `./gradlew :app:assembleDebug :app:lintDebug --no-daemon` | BUILD SUCCESSFUL；**0 error / 1 既有 Warning**（`SetJavaScriptEnabled`，`MainActivity.java:73`，R1 起既有） |

- APK：`wt-r4/deliver/chat-app-debug.apk`，**2,634,480 字节**，sha256 `3990dacb314f67b09a3e663ccfee572da6e8340d732c6a7181089143102ad778`（`deliver/` 已 gitignore，未入 Git；未碰主 checkout `deliver/`）。

## 7. 设计取舍与已知限制

- **cloze 槽位口径**：复用既有 `parseCloze` 的 `==词==` 标记体系；提示词已要求模型用 `==` 包裹槽位。模型若仍输出下划线 / 空格占位，该项按 `cloze_invalid` 拒绝回显，不产坏卡；后续可在 R5 评估下划线槽位的兼容解析或 cloze 编辑器增强。
- **diagram 降级**：R4 无 SVG 入参，diagram 草稿无渲染内容，统一降级 `qa`；图卡真正的 SVG / 插图入面留后续增量。
- **追问范围**：单轮追问，每候选最多一次；追问子项与父项同批确认，不做跨轮记忆 / 多轮追问链。
- **零重试**：适配器对超时 / Provider 错误 / 空输出 / 坏稿均不自动重发；重试由用户在面板显式点击。
- **未做清单（留 R5 或后续）**：合并 / 拆分 / 换题型；半自动 / 自动判定规则改动；CSV 契约；`visualRegistry` / `VIEW_KINDS`；R2 SVG 流水线参数；壳 Java `saveBinaryFile`；npm 依赖；jsdom 组件测试。

## 8. 待真机项

- 真机 WebView 内 `streamActiveMessage` 长连接 / 后台冻结续流（沿用 R1/R2 真机待验项，沙箱无头探针不能替代真机）。
- 真机 Provider 设置下 `thinking:{type:'disabled'}` 透传与真实流式渲染；面板弹窗在真机小屏的滚动 / 输入框焦点 / 软键盘遮挡。
- 真机确认成卡后的复习 / 管理页卡片展示与组归属。

## 9. 变更文件清单（本地工作树，未提交）

**新增**

- `web/src/learning/services/interactiveCardParse.ts`
- `web/src/learning/ports/interactiveComposer.ts`
- `web/src/learning/storage/providerInteractiveComposer.ts`
- `web/src/components/learning/InteractiveCardPanel.tsx`
- `web/src/components/learning/InteractiveCardPanel.module.css`
- `web/test/learningInteractiveCard.test.ts`
- `work/r4-interactive-probe.mjs`
- `work/r4-real-model.mjs`

**修改**

- `web/src/learning/services/cardService.ts`（`createDraftCards`、`ChatRoundInput` 判别串、`resolveChatGroup` 签名放宽）
- `web/src/learning/services/cardIdempotency.ts`（`normalizeFingerprintText`）
- `web/src/learning/storage/serviceRoot.ts`（composer 单例、测试缝、reset）
- `web/src/services/chat/learningHook.ts`（`buildInteractiveContext`）
- `web/src/components/messages/AssistantMessage.tsx`（入口按钮 + 面板挂载）
- `web/src/i18n/zh.ts`、`web/src/i18n/en.ts`（成对 R4 键 + `cardsKindDiagram`）
- `.gitignore`（R4 探针临时二进制规则）
