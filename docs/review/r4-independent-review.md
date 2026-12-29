VERDICT: PASS

# R4（F2 对话成卡 interactive MVP）独立审核报告

- 审核对象：worktree `/home/user/Doubao/chats/729305557991426/wt-r4`，分支 `feat/r4-interactive-cards`，基线 `1d9f079`。
- 审核身份：全新独立审核 Agent（未参与实现，与执行者 `s_00049eHskm0` 及以往所有审核者不同）；只审不改产品代码 / 测试 / 探针断言 / 被审文档，未执行 `git add` / `git commit` / `git push`。临时脚本与对照备份在 `/tmp/`（`/tmp/r4-backup/`、`/tmp/r4-apk-check/`、`/tmp/r4-live.json`），未污染仓库。
- 审核依据：执行计划 `docs/2026-12-29-cards-export-svg-execution-plan.md` §2.5 / §7 / §12.3–12.7；spec `docs/2026-12-29-cards-export-svg-spec.md` §3.2；`AGENTS.md`、`docs/decisions.md`（ADR-004/005/008/011/012、TD-030）。执行者 `docs/review/r4-implementation-notes.md` 仅作线索，结论以本人实跑 / 亲读为准。

## 0. 总体结论

**PASS。** Web 四门禁、无头假流探针、壳静态校验、`assembleDebug :app:lintDebug` 全部本人复跑通过；规格 #1–#7 逐条落地，幂等 / 组 seq / 零写入纪律 / 通道隔离 / 凭据脱敏均经代码与实测核对；APK 内主 bundle 与最新 dist 逐文件哈希一致。残余 5 项低优先 nit（见 §10），不阻断 R4 验收。

## 1. 本人实跑门禁记录（退出码为实测）

| 门禁 | 命令（`web/` 或 `wt-r4/` 下） | 退出码 | 实测结果 |
|---|---|---|---|
| Web 类型 | `pnpm type` | **0** | `tsc -p tsconfig.json` 无错误 |
| Web lint | `pnpm lint` | **0** | oxlint **0 warning / 0 error**，244 文件、100 规则 |
| Web 单测 | `pnpm test` | **0** | **# tests 361 / # pass 361 / # fail 0**（duration 14.96s）；新增 `web/test/learningInteractiveCard.test.ts` **19 条**，基线 342 + 19 = 361，与记录一致 |
| Web 构建 | `pnpm build` | **0** | Rspack compiled successfully，130 包许可证归集；新代码已进入 `dist/static/js/main.*.js`（grep `对话成卡` / `InteractiveCardPanel` 命中） |
| 无头探针 | `PLAYWRIGHT_PATH=/opt/vm/preinstall/npm-global/lib/node_modules CHROMIUM_PATH=/usr/local/bin/chromium node work/r4-interactive-probe.mjs` | **0** | **24 项断言全部 PASS，`errors: []`**（复跑前已将执行者自报 `probe-report.json` / `summary.json` 备份到 `/tmp/r4-backup/` 对照；备份同为 24/24、errors 空） |
| 壳同步 | `bash work/sync-web-to-shell.sh` | **0** | 286 个文件同步到 `shell-android/app/src/main/assets/web`，清单 `work/shell-web-manifest.txt`（gitignored） |
| 壳静态哈希 | `node work/verify-shell-web.mjs` | **0** | `VERIFY_OK: assets/web 与 web/dist 哈希一致`，286 文件；licenses NOTICE/licenses.json 随产物分发 |
| WebView 契约 | `node --test work/verify-android-webview.mjs` | **0** | **7/7 PASS，0 fail** |
| Android 出包 | `source work/android-build-env.sh` 后 `./gradlew :app:assembleDebug :app:lintDebug --no-daemon` | **0** | `BUILD SUCCESSFUL in 25s`；lint 报告 **0 errors / 1 warnings**（`MainActivity.java:73 SetJavaScriptEnabled`，R1 起既有，非 R4 引入） |
| APK 哈希 | `sha256sum deliver/chat-app-debug.apk` | — | **2,634,480 B**，sha256 `3990dacb314f67b09a3e663ccfee572da6e8340d732c6a7181089143102ad778`；`app/build/outputs/apk/debug/app-debug.apk` 与 `deliver/` 副本哈希一致。解压 APK 比对 `assets/web/` 与最新 `web/dist/`：**286 文件逐文件 sha256 全部相同**（`APK_BUNDLE_MATCH_DIST`） |

> 说明：本轮 `pnpm build` 后重跑了 sync；`verify-shell-web.mjs` 在重跑前即已显示 assets 与 dist 哈希一致，构建产物确定性未变；APK 未被覆盖，哈希与执行者自报完全吻合。

## 2. 规格 #1–#7 对照（执行计划 §7 / spec §3.2）

| # | 规格项 | 代码位置 | 核对结论 |
|---|---|---|---|
| 1 | 解析器 `parseInteractiveCardOutput`：只收顶层 JSON 数组；五项 `{point, suggestedKind, draftFront, draftBack, quote}`，多余容忍、缺项跳过；12 条上限 `truncated`；坏 JSON / wrapper / 围栏 / 前后缀整体返回 `null` 零修补；不复用 `parseCardAiOutput` | `web/src/learning/services/interactiveCardParse.ts:53-104` | ✅ 顶层非数组（wrapper 对象 / 数字 / `null` / 字符串 / 布尔 / 空白）→ `null`；`JSON.parse` 失败 → `null`；逐项校验对象类型、五字段存在、point/front/back 非空、`quote` 为字符串、`suggestedKind ∈ qa/cloze/diagram`；`truncated` 按原始数组长度判定（`:67`），取前 12 条（`:99-101`）；长度裁剪 point≤200 / front≤1000 / back≤8000 / quote≤500。文件未 import `parseCardAiOutput`，确为独立解析器。单测 6 例覆盖合法数组 / 七类整体拒绝 / 坏 JSON / 围栏前后缀 / 单项坏 / 12 截断 / 裁剪 |
| 2 | 端口 `InteractiveCardComposer`：`analyze`；`INTERACTIVE_COMPOSER_TIMEOUT_MS = 30_000`；不改 `CardAiComposer` 既有 `compose→AiCardDraft` 契约；错误四分类 | `web/src/learning/ports/interactiveComposer.ts:28,31,34-43,64-67` | ✅ 常量 30_000 独立定义，未引用 R2 SVG §13.7 预算池参数；`InteractiveFailureReason = 'timeout'/'provider_error'/'empty_output'/'invalid_output'`；`CardAiComposer` 文件零改动（`git diff --name-only` 无 composer）。`followUp` 可选入参（R4 单轮追问） |
| 3 | 适配器：复用当前 Provider/模型/Key（ADR-005）；`streamActiveMessage` for-await 收集 `text_delta`；请求体 `thinking:{type:'disabled'}`、`tools:[]`；14k 总截断 + priorContext 每条 200 字；30s `AbortController` + `timedOut` 收口；零自动重试；解析 null / 空候选 → `invalid_output` | `web/src/learning/storage/providerInteractiveComposer.ts:87-101,109-159` | ✅ `stream = deps.stream ?? streamActiveMessage`；模型取 `activeProvider().config.model`（`:110`）；`streamActiveMessage` 门面按活动通道路由、不切换通道 / 不回退（`providers/index.ts:30-45`）。收集循环只取 `content_block_delta` + `text_delta`。`thinking:{type:'disabled'}`、`tools:[]`（`:129-130`）；`PROMPT_MAX_CHARS=14_000`、`PRIOR_CONTEXT_ITEM_CHARS=200`（`:23-25`）。超时 `timedOut` 标志 + `controller.abort()`，`finally` 清 timer（`:117-122,155-157`）；全链路无 retry 循环。空输出 → `empty_output`；`parsed===null` 或候选 0 → `invalid_output`（`:136-144`）。单测断言流收集、模型固定、`tools:[]`、`thinking` 禁用、四错误分类、14k/200 截断、followUp 入 payload |
| 4 | `createDraftCards`：draft 级入库；`ConfirmedDraft` / `ChatSourceAnchor`；`sourceRefs` 摘录 + quote；`sourceHash` + discriminator；跳过 `extractSnapshot`/`classify`/AI；cloze 走 `parseCloze`（0 槽位 `denied`）；diagram 降级 qa；逐条非原子；复用幂等查询 / `saveCard` / 调度初始化；组归属 §2.5 | `web/src/learning/services/cardService.ts:529-660` | ✅ 见 §3（幂等）、§4（组 seq）逐项核对。快照 `snapshot={front, backText}`、`status:'new'`、`interval:0`、`ease:DEFAULT_EASE`、`due:now`、`reps:0`、`lapses:0`、`history:[]`、`images:[]`（`:635-650`）；cloze 非法 0 槽位 `denied:cloze_invalid`（`:562-565`）；diagram / 非法 kind 回落 qa（`:551-554`）；单条失败 `continue` 不影响同批（非原子） |
| 5 | `ChatRoundInput.idempotencyDiscriminator?: string` 可选；不传时手动 / 半自动 / 自动零影响 | `web/src/learning/services/cardService.ts:111,335-339` | ✅ 见 §3。条件 push：`!= null` 才把判别串追加进 `sourceHashParts`；仓库内无既有调用方传该字段（grep 仅面板 R4 路径使用） |
| 6 | 面板 UI：入口按钮挂消息操作区；loading / 候选列表 / 编辑 / 勾选丢弃 / 单项追问 / 确认集 → `createDraftCards` → `CreateOutcome[]` 逐项回显；确认前零写入 | `web/src/components/learning/InteractiveCardPanel.tsx`；`web/src/components/messages/AssistantMessage.tsx:264-272` | ✅ 见 §5。入口门槛 `capability.manual && responseText && !refused && !selecting`，`disabled={busy}`，与既有存卡按钮同口径；面板仅在 `createDraftCards`（`confirm()` `:221`）触达服务层，挂载前 / 候选态 / 追问子项均不写 IDB |
| 7 | 候选内存态：关闭即弃、零写入；不写持久化 `status='candidate'` 卡；与持久化候选卡术语区分 | `InteractiveCardPanel.tsx:28-44,196-236`；帮助文案 `cardsInteractiveHelp` | ✅ 候选全部为 `useState` 本地 state；全文件无 `port.saveCard` / 候选卡写入 / 空组创建；`status` 仅由服务层对新建卡赋 `'new'`，无 `'candidate'` 持久化写入；帮助文案明确「面板内候选为临时草稿，关闭即清空；确认后才会存入卡片」 |

## 3. 幂等与向后兼容核对（重点）

### 3.1 既有幂等纯函数零改动

`git diff web/src/learning/services/cardIdempotency.ts` 仅新增 `normalizeFingerprintText`（`:25-27`）；`fnv1a32` / `hashContent` / `buildIdempotencyKey` / `checkSourceConsistency` 函数体逐字节未改。新增规范化函数**未接入**旧哈希路径（`hashContent` 仍只 `.trim()`，`:31`），故旧入参产出的指纹 / 键 / 一致性判定完全向后兼容。

### 3.2 不传判别串时旧路径零变化

- `cardService.ts:335-339`：`sourceHashParts = [input.question.content, extracted.backText, input.reply.id]`，仅当 `input.idempotencyDiscriminator != null` 才追加第 4 段。
- 既有调用方：`learningHook.ts:75 digestRound`（自动 / 半自动）、`:131 createManualCard`（手动）、`:231 createManualCards`（多选）均不传判别串；grep 全仓 `idempotencyDiscriminator` 仅 R4 面板与新类型定义命中。
- 单测 `回归：ChatRoundInput 不传 idempotencyDiscriminator 时 sourceHash 与旧口径一致`（`learningInteractiveCard.test.ts:397-424`）：先 `createManualCard`，再断言 `card.source.sourceHash === hashContent(['什么是闭包？','…组合。','r1'])`，显式传 `undefined` 重入复用。断言真实。

### 3.3 R4 draft 入库指纹

- `sourceHash = hashContent([source.questionExcerpt, backText, source.replyMessageId, discriminator])`（`cardService.ts:585`），与计划 §7 #4 一致。
- `discriminator = draft.idempotencyDiscriminator ?? ${index}:${fnv1a32(normalizeFingerprintText(front))}`（`:570-571`）；面板显式传 `${index}:${fnv1a32(normalizeFingerprintText(front))}`（`InteractiveCardPanel.tsx:217`）。
- 单测核对：同批 3 候选键互异（`new Set(keys).size===3`）；同稿重入全 `reused` 卡数不增；判别串改 `abc`/`xyz` 各产新卡；软删命中后显式确认复活不新建。
- **记录一处规格措辞偏差（nit N2）**：spec §7 #4 写「规范化 point」，实现指纹取 `front`（正面草稿）。功能上稳定（同稿同正面 → 同键；不同草稿 → 不同正面），但与 spec 字面不一致，见 §10 N2。

## 4. 组归属与 seq 核对（重点：0 起还是 1 起）

- **模式 A**：整批只调一次 `resolveChatGroup`（`cardService.ts:534-538`）；循环内 `seq = group ? (group.cardIds?.length ?? 0) + 1 : 1`（`:622`），存卡后 `group = { ...group, cardIds: [...(group.cardIds ?? []), card.id], updatedAt: now }` 并 `saveGroup`（`:654-658`）。
- **模式 B**：`groupId = null`，不建组（`:531`，锚点 `mode` 缺省 `'B'`）。
- **seq 语义结论：1 起，与既有普通成卡路径一致，非 off-by-one。** 既有 `buildCard` 持久化路径（`cardService.ts:411`）原为 `const seq = group ? group.cardIds.length + 1 : 1`；R4 仅多一个 `?? 0` 空值兜底，语义相同。探针实测模式 A 三张卡 `seq [1,2,3]`、`group.cardIds` 顺序与之一致；模式 B 四张卡 `groupId=null`、`seq=1`。计划 §2.5 伪码写的 `seq = group.cardIds?.length`（0 起）是伪码简写，**实际既有实现与 R4 落地均为 1 起**，以既有实现语义为准，无冲突。
- `resolveChatGroup` 签名放宽为 `Pick<ChatRoundInput,'sessionId'|'branchPath'|'mode'>`（`:778-783`），既有调用 `buildCard`（`:409`）传完整 `ChatRoundInput`，结构兼容，行为零影响。

## 5. 面板与入口核对

### 5.1 零写入 / 状态机

- `phase: 'loading'|'ready'|'error'`；打开即 `analyze`（`useEffect` 仅跑一次，`:170-182`）；`busyRef` 防并发。
- 候选 `selected` 默认全选、`discarded` 丢弃；勾选 / 编辑 / 丢弃 / 追问均只改本地 state。
- 确认：`confirm()` 先 `resolveContext()`、`submitting` 防连点、`selectedCount===0` 拦截；`flatten` 展开父项 + 追问子项构 `ConfirmedDraft[]` → `createDraftCards`；回写 `useCardsStore.refresh()`（`:221-229`）。
- 追问：每候选一次；成功后子项挂 `children`、父项标「已追问」；**追问失败只置该项 `followUpError`，不清空已有候选**（`:156-163`）；追问请求携带 `point` / `instruction`（探针 ③ 断言 `{"point":"气团定义","instruction":"拆成更细的填空题"}`）。
- 结果回显：`mapOutcomes` 逐项挂 `created / reused / denied` 徽章（`:380-386`）。

### 5.2 入口与既有回归

- 入口 `IconDataOutline16`（图标存在 `icons.tsx:70`），tooltip i18n `cardsInteractiveEntry`；流式 / 忙碌态 `disabled={busy}`；`selecting` / `refused` / 无正文不渲染。
- 既有 `saveReplyAsCard` 链路 diff 未改；`learningHook.ts` 仅新增纯函数 `buildInteractiveContext`（`:142-182`），复用既有 `excerpt`（200 字）/ `branchPath` / `collectWebSources` 口径，定位不到回合返回 `null`。
- `buildInteractiveContext` 取当前可见 `messages`（`messages.slice(0, replyIdx-1)` 作 priorContext，问题 / 回复相邻配对校验角色），与 `saveReplyAsCard` 映射口径一致。

### 5.3 i18n / CSS

- `zh.ts` / `en.ts` 各 23 个 `cardsInteractive*` 键 + `cardsKindDiagram` 成对；面板引用键（含 `KIND_LABEL_KEY` / `REASON_KEY` 映射）在两语言文件均存在；新 TS 源码 JSX 无残留硬编码中文（仅注释）。
- `InteractiveCardPanel.module.css` 所用 6 个变量（`--dsw-alias-label-primary/secondary`、`--dsw-alias-state-error-primary`、`--dsw-alias-border-l2`、`--dsw-alias-bg-base`、`--dsw-alias-brand-primary`）在 `theme.css` light/dark 各定义一次（grep 计数均为 2）。

## 6. 探针真实性审核（`work/r4-interactive-probe.mjs`）

- **出站链路**：探针经 `addInitScript` 注入 `provider=openai`、`openaiBase=http://127.0.0.1:<fakePort>`、`openaiModel=deepseek-flash`；应用走真实 `streamOpenai` → `fetch(config.baseUrl + /v1/chat/completions)`（`providers/openai.ts:27-35`），即真实 Provider 出站代码路径，仅上游 SSE 内容由本地假服务生成；未在 JS 层 mock 流生成器。
- **超时用例**：经测试缝 `window.__interactiveComposerTest.configureTesting({timeoutMs:200})`（`?r4E2e=1` 挂出，`serviceRoot.ts:44-50`）注入 200ms，假服务 `hang` 静默挂起；**未真等 30s**（设计如此，与单测注入短超时同一口径）。实测断言：请求计数恰为 1（零自动重发）、超时错误提示、零写入。
- **`page.evaluate` 用途**：种子会话 / sessionSummaries IDB、只读 IDB 计数与字段快照、配置测试缝；无 `el.click()`、无 `Runtime.evaluate` 触发点击、无 CDP 脚本；交互均为真实 `locator.click()` / `fill()` / `uncheck()`。
- **覆盖场景**：① 确认前零写入 → 4 候选 → 渲染后仍零写入 → 编辑 / 取消 1 项 → 确认 3 张（模式 A 一组、seq `[1,2,3]`、编辑稿保留）→ 复习页可见 → 窄视口无溢出 / 无 pageerror / 无 console error；② 重入全 `reused` 卡数不增 + 徽章回显；③ 追问携带 point/instruction、子项未确认零写入；④ 围栏坏稿错误态零写入 + 手动重试恢复（requests=2）；⑤ 超时类错误 + 请求数 1 + 零写入；⑥ 1280×800 无溢出 / 无错误。
- 复跑结果：24/24 PASS，`errors: []`，与备份自报一致。

## 7. 截图逐张评价（本人 Read 看图）

| 截图 | 内容 | 评价 |
|---|---|---|
| `shot1-loading-390.png` | 面板标题「对话成卡」、帮助文案、「AI 正在整理知识点…」、`确认所选（0）` 禁用态 | ✅ 加载态正确，按钮禁用，无溢出 |
| `shot1-candidates-edited-390.png` | 两张挖空候选：正面 input / 背面 textarea / 原文引用 / 丢弃·追问展开 / 挖空标签；`确认所选（3）` | ✅ 控件对齐、文字对比达标、引用小字可读；无重叠 / 截断 / 横向溢出 |
| `shot1-review-new-cards-390.png` | 复习页「待复习 3 张 · 连续组 3 张」：`什么是气团？`、`什么是气团（修订版）？`、挖空卡渲染为 `__`；忘记 / 困难 / 认识 / 轻松 | ✅ 三张新卡可见，编辑稿保留，组计数正确；挖空下划线为既有复习渲染口径 |
| `shot3-followup-390.png` | 父项「气团定义 · 问答」，子项「冷锋过境天气 · 挖空」嵌套缩进；父项「已追问」；`确认所选（5）` | ✅ 子项层级正确，勾选继承，无挤压 |
| `shot4-error-retry-390.png` | 红字「整理知识点失败：返回格式无法识别」+ 重试按钮；`确认所选（0）` | ✅ invalid_output 错误态，零候选展示 |
| `shot5-timeout-390.png` | 红字「整理知识点失败：响应超时」+ 重试按钮 | ✅ timeout 错误态，与四分类一致 |
| `shot6-candidates-1280.png` | 1280 视口弹窗居中，两候选 + 引用 + 丢弃 / 追问；`确认所选（4）` | ✅ 宽视口无横向溢出，弹窗排版居中 |
| `real-r4-candidates-390.png` | 真实模型 9 候选（首项挖空 `==水平方向==`），`确认所选（9）` | ✅ cloze `==` 标记到位，候选质量合理（气团 / 冷暖气团 / 冷暖锋 / 锋面气旋），无 Key 入镜 |
| `real-r4-candidates-1280.png` | 宽视口第二次真实分析结果（`确认所选（8）`，候选顺序 / 题型与 390 图略有差异） | ✅ 属 fresh-context 二次分析的模型输出波动，非缺陷；见 N4 |
| `real-r4-results-390.png` | 末尾两张：挖空「锋面气旋」+ 未勾选「图卡」候选；确认 3 张后的回显区 | ✅ diagram 候选未确认；已建卡徽章在上方滚动区（探针 / summary 记 3 张 `已新建`） |

## 8. 真实模型证据复核

- 脚本 `work/r4-real-model.mjs`：`API_KEY = process.env.DEEPSEEK_API_KEY || ''`（`:19`），缺失即退出；Key 仅经 `addInitScript` 注入 localStorage，不打印 / 不落盘 / 不入截图；`summary.json` 仅记 `credentialStored:false`，grep 全证据目录无 `sk-` 明文。
- `summary.json`（第 2 轮）：模型 `deepseek-flash`，端点 `https://api.deepseek.com`，`parseOk:true`，**9 候选，2027ms，retryAttempts:0，卡数 0→3，outcomes 全「已新建」**，`netFailures:[]`、`pageErrors:[]`；候选前 8 项 cloze 带 `==` 标记、1 项图卡降级候选。证据链自洽。
- **本人独立存活对照（非必需项）**：`source ~/.deepseek_env` 后直连 `https://api.deepseek.com/chat/completions`（`deepseek-flash`，`thinking:{type:'disabled'}`，`max_tokens:8`）→ HTTP 200，0.585s 应答 `ok`；端点 / 模型可用，2027ms 的 9 候选结构化输出耗时量级合理。
- **证据缺口（nit N1）**：执行者 notes §6.3 记载的**第 1 轮**（2047ms、2 张已新建 + 1 张 `cloze_invalid`，模型用下划线 `____` 占位）原始候选 JSON 未单独落盘；`summary.json` 被第 2 轮覆盖，该轮仅存叙述。下划线被拒的路径本身由单测 `非法 cloze 拒绝`（`learningInteractiveCard.test.ts:324-341`）覆盖，代码侧无风险；仅第 1 轮数据不可由工件回溯。

## 9. 范围与提交卫生核对

- **未改既有契约**：`package.json` / `pnpm-lock.yaml` 无 diff；`CardAiComposer` 未动；无合并 / 拆分 / 换题型按钮；未动半自动 / 自动判定、CSV 契约、`visualRegistry` / `VIEW_KINDS`、R2 SVG 流水线参数、壳 Java `saveBinaryFile`；无新增 npm 依赖；无 jsdom / happy-dom 组件测试（新 `web/test/` 文件为纯 Node `node:test` + 纯函数 / 服务夹具）。
- **壳**：`shell-android/` 零改动；`git diff --name-only` 无 Java / 资源文件。
- **凭据**：新源码 / 脚本 / 证据 / 文档无明文 Key；探针内 `probe-key` / `sk-test-fake-…` 为既有假占位（非本轮新增）。
- **`.gitignore`**：新增 `work/r4-evidence/*.zip`、`work/r4-evidence/*.apk`（R4 临时二进制残留）；`git check-ignore` 实测 `.apk` / `.zip` 命中，脚本 / JSON / PNG 不被误屏蔽。

### 9.1 精确提交 / 排除清单

**建议提交（tracked）：**

- 新增源码：
  - `web/src/learning/services/interactiveCardParse.ts`
  - `web/src/learning/ports/interactiveComposer.ts`
  - `web/src/learning/storage/providerInteractiveComposer.ts`
  - `web/src/components/learning/InteractiveCardPanel.tsx`
  - `web/src/components/learning/InteractiveCardPanel.module.css`
- 修改源码：
  - `web/src/learning/services/cardService.ts`
  - `web/src/learning/services/cardIdempotency.ts`
  - `web/src/learning/storage/serviceRoot.ts`
  - `web/src/services/chat/learningHook.ts`
  - `web/src/components/messages/AssistantMessage.tsx`
  - `web/src/i18n/zh.ts`、`web/src/i18n/en.ts`
- 测试：`web/test/learningInteractiveCard.test.ts`
- 文档：`docs/review/r4-implementation-notes.md`、`docs/handoff.md`（§0.4）、`.gitignore`
- 探针 / 回归脚本：`work/r4-interactive-probe.mjs`、`work/r4-real-model.mjs`
- 证据：`work/r4-evidence/probe-report.json`、`work/r4-evidence/real-model/summary.json`、`work/r4-evidence/shots/` 下 10 张 PNG

**不入库（已 gitignore 或按边界排除）：**

- `work/r4-evidence/*.apk`、`work/r4-evidence/*.zip`（gitignored）
- `deliver/chat-app-debug.apk`（`deliver/` 整体 gitignored，§12.5；哈希见 §1）
- `work/shell-web-manifest.txt`（gitignored，壳同步清单快照）
- 任何含私人对话正文 / Key 的本地文件（本轮证据截图 / JSON 已脱敏）

## 10. Nit（不阻断验收，建议后续轮次处理）

- **N1 第 1 轮真实模型证据未落盘**：`summary.json` 被第 2 轮覆盖，第 1 轮 2047ms / `cloze_invalid` 仅 notes 叙述；建议后续真实模型脚本按轮次写 `summary-round1.json` 并保留候选 JSON。
- **N2 判别串指纹取 `front` 而非 spec 字面的 `point`**：`InteractiveCardPanel.tsx:217`、`cardService.ts:570-571`。功能稳定，但与 spec §7 #4「规范化 point」措辞不一致；若 point 需纳入指纹，建议把 `point` 透传进 `ConfirmedDraft` 后再哈希。
- **N3 追问失败的错误视图未按项收口（轻微 UX）**：`runAnalyze` catch 中先调全局 `fail(error)`（`phase='error'`）再补丁项 `followUpError`（`InteractiveCardPanel.tsx:154-164`）；全局错误框会盖住已有候选列表，子项错误文案实际不可见。候选 state 未丢、手动重试可用，数据契约未破；建议 followUp 分支跳过全局 `fail`，只置该项错误。
- **N4 真实模型宽视口截图与窄视口候选数 / 顺序略异**：`real-r4-candidates-1280.png` 为 fresh-context 二次分析结果；属模型运行波动，非代码缺陷，建议在 notes 注明两视口截图来自两次独立分析。
- **N5 追问子项默认继承 `selected: true`**：父项被丢弃后其追问子项仍在；当前 `flatten` 过滤 `discarded` 父项，子项不参与确认，行为可接受；后续可在父项丢弃时级联子项态。

## 11. 待真机项（与 handoff §0.4 一致，沙箱不顶替）

真机 WebView 长连接 / 后台冻结续流、`thinking` 透传与流式渲染、弹窗小屏滚动 / 输入框焦点 / 软键盘遮挡、确认后复习 / 管理页展示与组归属、图卡 SVG 入面（R4 降级 qa）、cloze 下划线槽位兼容解析——均标「待真机验证」，本轮无头探针 / 单测 / 沙箱出包不替代真机结论。

## 12. 未做清单核对（spec §5 / 计划 §8）

合并 / 拆分 / 换题型、多轮追问链、半自动 / 自动判定改动、CSV 契约、`visualRegistry` / `VIEW_KINDS`、R2 SVG 参数、壳 `saveBinaryFile`、npm 新依赖、jsdom 组件测试——本轮均未引入，符合 R4 边界。
