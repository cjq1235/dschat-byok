# SVG 教学图解查看/交互重设计 + 成卡携带 SVG + 成卡入口收口 · 设计规格（v9）

> 日期：2027-01-03 · 基线：`origin/main` `dcf1f5f` · 配套视觉稿：[`mockup.html`](mockup.html) · [`preview-full.png`](preview-full.png)
> 状态：**v9（独立审核 PASS）**；本 PR 仅含设计文档与静态 mockup，未改任何产品代码；施工须待 Owner 批准后另起实现—独立审核循环。
> 本版覆盖三块：① 聊天侧图解查看/交互重设计；② SVG 随卡入库（含归属、来源关联、快照隔离、删除联动）；③ 成卡入口收口（置灰策略与隐藏策略选择入口）。
> 源码事实均以 `origin/main`（`dcf1f5f`）为准；下文行号为该基线实测值，施工时若与本地分支有出入以源码为准。

## 0. 背景与范围

### 0.1 用户与场景

- **使用者**：Owner 自用，不上架商店；无账号体系、无云同步。
- **主要终端**：手机 390×844 竖屏（真机）看教学图解、刷复习卡；平板 / 电脑同套 DOM 查看；最终导出 `.apkg` 进 AnkiDroid / Anki 桌面复习。
- **典型场景**：
  1. 聊天中收到 AI 讲解，随消息挂一张教学图解（Mermaid 禁用，一律裸 SVG），需要在窄屏顺着读完、能放大看清；
  2. 把本轮 / 整会话的知识点定稿成记忆卡片，卡背面要带上对应教学图解，复习时不用回聊天记录翻；
  3. 复习卡按「答案文字 → 图解 → 来源引用」顺序竖滑阅读，后续导出 Anki。

### 0.2 痛点证据（真机截图反馈 + 源码核对）

1. **图解硬裁 / 透叠 / 出界**：聊天下 SVG 容器固定 `max-height:320px`（`SafeSvg.module.css` `.canvas :global(svg)`），窄屏竖版分步图被裁掉标题 / 尾部，正文文字与图解透叠，右侧内容出界；无放大查看手段。
2. **候选卡小框拥挤**：候选卡正面单行、背面固定 3 行 textarea，超出在框内滚动；背景引用、图解、来源没有独立位置，窄屏拥挤。
3. **深色透明底看不清**：`SafeSvg` 容器无背景兜底，深色模式下 SVG 透明底透出深背景，浅色描边 / 填充对比不足、发虚。
4. **成卡不带图**：对话成卡 / 会话成卡定稿后，卡背只落文本块，挂在消息上的已放行 SVG 不随快照入库，复习时图解丢失。
5. **干扰入口外露**：多选成卡、一键存卡等入口与主流程并列，自动 / 半自动 / 手动策略选择入口在本阶段暂不露出（但不删除代码与规则）。

### 0.3 业务目标

- 图解在窄屏可顺着读完、可放大缩放、可全屏查看；
- 成卡真正带上对应 SVG（单图 / 多图），复习页完整显示、顺序正确；
- 收起本阶段不使用的入口（置灰可见或隐藏），不连带误删保留入口；
- 所有改动保持可测：纯函数进 Node 单测，组件交互靠无头 Chromium 探针截图，老 WebView 行为标「待真机验证」。

### 0.4 术语 / 入口对照表（消除叫法混用）

> 用户口语中「右上角的对话成卡」存在叫法混用；本规格一律按下表命名，代码 key 与组件名以源码为准。

| 本规格统一叫法 | 代码 / i18n key | 组件 | 位置 | 范围 |
|---|---|---|---|---|
| **对话成卡**（消息级） | `cardsInteractiveEntry` | `InteractiveCardPanel` | 下排消息操作条 | 只基于本轮 / 本条回复，可多卡可单卡 |
| **会话成卡**（会话级） | `sessionCardingEntry` | `SessionCardingPanel` / `sessionCardingConfirm` | 顶栏右上 | 整会话全部消息、多轮问答 |
| 一键存卡 | `cardsSaveTooltip` | `onSaveCard` | 下排消息操作条 | 本版置灰可见、不可点 |
| 多选成卡 | `cardsSelectEntry` | `enterSelect` | 下排消息操作条 | 本版置灰可见、不可点 |
| 允许自动成卡开关 | `cardsPolicyAuto` / `autoMemoryEnabled` | `CardsPolicySetting` | 全局设置 | 本版隐藏 |
| 默认模式下拉 | `cardsPolicyDefaultMode` / `defaultStrategy` | `CardsPolicySetting` | 全局设置 | 本版隐藏 |
| 会话策略下拉 | `SESSION_STRATEGIES`（inherit/off/manual/semi-auto/auto） | `CardsPanel` | 卡片面板头部 | 本版隐藏 |

### 0.5 本版范围

- 消息下排操作条保留 / 置灰清单；双层制卡入口范围区分；
- 图解卡片标题行（⤢ 全屏 / ↻ 重生成 / 🗑 删除）、非 done 态状态按钮、全屏查看层；
- 候选卡大框页面滚动版式、auto-grow 可编辑框、拆分 / 追问展开态、底部批量区、面板底部 composer；
- SVG 随卡入库：定稿入参与组装映射、归属规则、来源关联、快照隔离、删除联动；
- 复习卡多图竖排、背面块顺序；跨设备等比缩放口径；深色模式浅色兜底；viewBox 比例下限固化。

### 0.6 不在本范围（明确不做）

- 手动 / 半自动 / 自动成卡策略的**后续是否全面取消**：本版只先把入口藏住，策略代码、规则、KV 值全部保留；是否全面取消列为后续评估项（见 §10）。
- 复习卡全屏入口；宽屏布局自动重排；后端 / 账号 / 云同步；Mermaid 替代 SVG；卡片层源码视图切换、图解下载、复制源码钮、图解卡片上的独立「存成记忆卡片」按钮。

## 1. 问题诊断（源码事实，基线 `dcf1f5f`）

| # | 问题 | 位置（`origin/main`） |
|---|---|---|
| P1 | 下排操作条：多选成卡（L262–268，`cardsSelectEntry` → `enterSelect`）、复制（L270 `CopyButton`）、朗读（L271–273 `ReadAloudButton`）、一键存卡（L274–281，`cardsSaveTooltip` → `onSaveCard`，受 `capability.manual` 控制）、对话成卡（L283–291，`cardsInteractiveEntry` → `setInteractiveOpen`，受 `capability.manual` 控制）、生成图解（L292–294 `SvgIllustrationEntryButton`）、重新生成（L295–304）并列 | `web/src/components/messages/AssistantMessage.tsx` |
| P2 | 顶栏会话成卡入口受 `capability.manual` 控制：`SessionView.tsx` L28 取 `useSessionCapability(session.id)`，L30–40 `capability.manual ? <IconButton sessionCardingEntry/> : null` | `web/src/components/session/SessionView.tsx` |
| P3 | 图解卡片窄屏被固定高度裁切、标题 / 尾部被截、与正文透叠；容器无独立看图手段 | `SvgIllustrationCard.tsx`、`SafeSvg.module.css` `.canvas`（svg `max-height:320px`，无背景） |
| P4 | 全局策略设置含：总开关 `cardsEnabled`（L47–51）、自动成卡开关 `autoMemoryEnabled`（L52–56，`cardsPolicyAuto`）、手动许可开关 `manualCardAllowed`（L57–61，`cardsPolicyManual`）、默认模式下拉 `defaultStrategy`（L62–70，manual/semi-auto/auto） | `web/src/components/learning/CardsPolicySetting.tsx` |
| P5 | 卡片面板头部：会话策略下拉 `SESSION_STRATEGIES`（定义 L34–40；下拉 L92–100，`setSessionOverride`）；旁边另有卡组形态 A/B 下拉（L102–111，`cardsGroupModeA/B`，**不属于策略模式选择，保留**） | `web/src/components/learning/CardsPanel.tsx` |
| P6 | 复习卡只取第一个 SVG 块：`card.backBlocks.find(...)`（L395–398）；渲染顺序为 backText → 单 SVG 块 → `CardWebSources`（L419–425）；多图卡其余图解漏显 | `CardsPanel.tsx` |
| P7 | 定稿草稿无 SVG 字段：`ConfirmedDraft`（`cardRound.ts` L68–79）仅 front / backText / kind / tags / clozeText / quote / idempotencyDiscriminator；`extractSnapshot`（L114–151）在 `svgContent` 存在时追加 `{type:'view',kind:'raw-svg',svg}` 块（L146–149）。**注意：AI 自动 / 半自动链路已经 `extractSnapshot` 把消息 SVG 透传进 `backBlocks`（`cardService.ts` L186 调用、L268 把 `extracted.backBlocks` 中 view 块并入），本版不得误伤或重复改造这条既有 AI 路径；需要补的是 R4 确认链路 `createDraftCards` 与会话链路 `sessionCardingConfirm`**（见 §4.8.1） | `web/src/learning/services/cardRound.ts`；`web/src/learning/services/cardService.ts` |
| P8 | 对话成卡入库 `createDraftCards`：`confirm()`（`InteractiveCardPanel.tsx` L331–351）只传 `{front, backText, kind, quote?, clozeText?, idempotencyDiscriminator}`；`cardService.ts` L422 注释「R4 无 SVG 入参：diagram 草稿无 SVG 内容，安全降级为 qa」，L423 `draft.kind==='diagram' ? 'qa' : draft.kind`；新卡 / 复活卡 `backBlocks` 均硬编码 `[{type:'text',text:backText}]`（L480、L504） | `cardService.ts`、`InteractiveCardPanel.tsx` |
| P9 | 会话成卡确认 `planSessionCardingConfirm`：`kind = candidate.suggestedKind`（L366），不走 cardService 的 diagram 降级分支；`backBlocks` 硬编码 `[{type:'text',text:backText}]`（L439）。端口类型 `SessionCardingKind = 'qa' / 'cloze'`（`sessionCardingComposer.ts` L12，注释「只产 qa / cloze，不产 diagram」） | `sessionCardingConfirm.ts`、`ports/sessionCardingComposer.ts` |
| P10 | 会话成卡来源锚点：代表 Q→A 对由 `resolveRepresentativePair`（L116–130）选出作主锚点 `questionMessageId/replyMessageId`；`buildCandidateSource`（L169–260）把代表对 `baseRefs`、已验证 quote `ref`、`sourceMessageResolution.refs`（来自模型 `candidate.sourceMessageIds`，L97–113）经 `dedupeSourceRefs`（L155–166）合并进 `sourceRefs`。真实缺口：主锚点仍是单一代表轮；`sourceMessageIds` 依赖模型输出、不保证覆盖所有实际参考轮；SVG 归属若只按主锚点取会漏 / 错配 | `sessionCardingConfirm.ts` |
| P11 | 幂等键：`buildIdempotencyKey`（`cardIdempotency.ts` L36–54）chat 口径 `chat:sessionId:questionMessageId:replyMessageId:sourceHash`；`checkSourceConsistency`（L59–73）要求 chat 锚点 sessionId / questionMessageId / replyMessageId 非空 | `cardIdempotency.ts` |
| P12 | 探针比例区间 `MIN_RATIO=0.5` / `MAX_RATIO=2.4`（`svgReview.ts` L62–63；判定 L147–151，`ratio = viewBox.w / viewBox.h`）；生成侧模板提示「viewBox 宽推荐 720（600–760）、宽高比 0.5–2.4」（`svgPrompt.ts` L65） | `svgReview.ts`、`svgPrompt.ts` |
| P13 | 删除联动现状：只有会话级 `cascadeSession` → `deleteCardsBySession` / `deleteCardsByWorkspace`（`cardService.ts` L628–633）；**没有单条消息 / 轮次删除自动删卡的现成机制** | `cardService.ts` |
| P14 | 消息级 SVG 只透传 done 态：`svgIllustrationContent`（`svgContent.ts`）仅 `status==='done'` 且有 `svg` 时返回；在途 / 草稿 / 失败不进卡片正文 | `services/chat/svgContent.ts`、`types.ts` L63–68 |

## 2. 设计目标

1. 390×844 视口下，图解完整可见、可缩放、可全屏；候选卡问题 / 答案 / 背景 / 图解 / 来源沿页面流纵向排布，整页上下滑动，不在卡内小框滚动。
2. 成卡定稿后 SVG 随快照入库：单图 / 多图都能在复习页按序完整显示；来源可追溯到全部来源轮次。
3. 保留既有能力与文案；仅调整本规格明确的入口可见性、版式、容器样式与定稿组装映射。
4. 桌面端同一套 DOM，CSS 断点只调列宽与字号，不另起一套交互。
5. 不破：存储块结构（`BlockSnapshot` 的 text / thinking / view 块结构本身）、apkg `media_N.svg` 导出与 `IMG_SRC_RE` 白名单、`svgSanitize` / DOMPurify 安全白名单。
6. 证据分层：纯函数进 Node 单测；组件交互靠无头 Chromium 探针截图；老 WebView 全屏层 / 缩放流畅度标「待真机验证」。

## 3. 功能总表（需求可追溯）

> 列：编号 | 功能点 | 需求来源（用户原话摘要） | 本版处置 | 验收判据。

| 编号 | 功能点 | 需求来源摘要 | 本版处置 | 验收判据 |
|---|---|---|---|---|
| F-01 | 下排「复制」 | 现有能力保留 | **保留** | 可见可点，行为不变 |
| F-02 | 下排「朗读」 | 现有能力保留 | **保留** | 可见可点，行为不变 |
| F-03 | 下排「对话成卡」（本轮） | 单轮精修收口 | **保留** | 受 `capability.manual` 控制，打开 `InteractiveCardPanel`，本轮 SVG 按 §4.8/4.9 归属 |
| F-04 | 下排「生成图解」 | 现有能力保留 | **保留** | 可见可点，行为不变 |
| F-05 | 下排「重新生成」 | 现有能力保留 | **保留** | 可见可点，先停朗读再重生成 |
| F-06 | 下排「多选成卡」 | 本阶段先收口 | **置灰可见、不可点击（disabled）**；代码与 i18n key 不删 | 淡灰 disabled 视觉；点击无反应；后续是否并入对话成卡面板再评估 |
| F-07 | 下排「一键存为卡片」 | 本阶段先收口 | **置灰可见、不可点击（disabled）**；代码与 key 不删 | 同 F-06 |
| F-08 | 顶栏「会话成卡」 | 整会话汇总 | **保留** | 受 `capability.manual` 控制，打开 `SessionCardingPanel` |
| F-09 | 图解卡片标题行三图标 | 交互收口 | **⤢ 全屏 + ↻ 重生成 + 🗑 删除** | 标题行右侧依次三个图标；tooltip / 文案各自独立 |
| F-10 | 全屏双入口 | 方便查看 | **点图解展示区** + **标题行 ⤢ 图标** 均可进全屏层 | 两条路径均能进满屏层；返回回到原位置 |
| F-11 | 全屏层能力 | 放大查看 | 返回、`− / 适应宽度 / ＋ / ⟳ 重置缩放`、拖动平移、双击放大 / 还原；无下载、无源码视图切换、无复制源码钮 | 缩放条四件可用；⟳ 与标题行 ↻ 语义不同；无下载 / 源码入口 |
| F-12 | 图解非 done 态按钮 | 现状保留 | generating/reviewing/revising：停止按钮；failed：保留草稿重审 / 丢弃重生成 两按钮 | 各状态按钮与现有 `svgActionCancel` / `svgActionRetryReviewKeepDraft` / `svgActionDiscardAndRegenerate` 口径一致 |
| F-13 | 「仅安全过滤」提示 | 现状保留 | `filterOnly` / `svgPolicyReviewLoopHint` 提示在 done 态图解下方保留 | 未启用审查循环时该提示可见；mockup 不得画丢 |
| F-14 | 候选卡大框版式 | 窄屏拥挤反馈 | **页面级纵向滚动**，取消小框内 3 行滚动；面板 body 滚动，卡片高度随内容撑开 | 正面 / 背景 / 背面 / 图解 / 来源沿页面流排；无卡内小滚动 |
| F-15 | 正面 / 背面可编辑框 | 候选定稿前可改 | 正面 `draftFront`、背面 `draftBack` 均为 **auto-grow 自适应高度 text**，高度随内容撑开、不锁行高、随面板整体滚动 | 输入增多时框体变高、不出卡内滚动条 |
| F-16 | 背景信息（quote） | 溯源展示 | **正面同区只读展示**（灰底只读框），不提供编辑入口 | 摘录原文不变形；后续如需编辑入口另起评估 |
| F-17 | 面板底部 composer（对话成卡） | 与会话面板对齐 | 补齐多行指令输入 + 麦克风录音 + 发送图标；录音非 idle 禁用发送 / 编辑；Ctrl/Cmd+Enter 发送 | 对话面板 composer 与会话面板同构；转写追加到指令末尾 |
| F-18 | 底部批量区 | 定稿操作 | **合并所选（勾选 ≥2 可用，`cardsInteractiveMerge`）+ 取消 + 确认入库（N）** | 勾选 <2 时合并按钮 disabled；确认按钮文案带计数 |
| F-19 | 拆分 / 追问展开态 | 候选细化 | 拆分输入框（`splitOpen/splitText/splitBusy`）、追问历史与输入框（`followUpHistory/followUpOpen/followUpBusy`，含轮数上限提示）在版式中有明确位置 | 展开面板内容完整画出；达上限显示 `cardsInteractiveFollowUpLimit` 提示 |
| F-20 | SVG 随卡入库（对话链路） | 成卡要带图 | `ConfirmedDraft` 增加可选 SVG 入参；`createDraftCards` 组装 `backBlocks` 时在 text 块后追加 `{type:'view',kind:'raw-svg',svg}` 块；仅当草稿携带合法 SVG 才保留 `kind==='diagram'`，否则维持降级 qa | diagram 带合法 SVG 不降级 qa；无合法 SVG 仍降级 qa；纯函数可单测 |
| F-21 | SVG 随卡入库（会话链路） | 成卡要带图 | `sessionCardingConfirm` 组装 `backBlocks` 同步追加对应 raw-svg 块（text → raw-svg(s)）；**会话成卡 kind 仍保持 qa/cloze，不放开 diagram** | 卡背附 raw-svg 块；kind 不出现 diagram；纯函数可单测 |
| F-22 | 复习页多图显示 | 多图不漏 | `CardsPanel` 由 `find` 改为 `filter` 全部 `raw-svg` 视图块，按序竖排渲染 | 一张卡 N 张图解全部显示，顺序与快照一致 |
| F-23 | 复习卡背面块顺序 | 阅读顺序 | **答案文字 backText → 全部教学图解（纵向排列）→ 来源引用（sourceRefs 摘录与 CardWebSources）** | 顺序与 §4.11 一致；复习卡仍不加全屏入口 |
| F-24 | 复习卡不加全屏 | 已拍板 | 入库即竖向可滚动，不做全屏入口 | 复习卡无全屏按钮 / 双入口 |
| F-25 | 深色模式浅色兜底 | 已拍板 | `SafeSvg` 容器（`.canvas`）加浅色（白 / 浅灰）底兜底，与主题解耦；不改 SVG 内部颜色；影响所有 SafeSvg 实例（聊天下图解卡、复习卡、候选卡预览） | 深色模式下浅色线条 / 填充对比清晰；SVG 内部颜色不变 |
| F-26 | viewBox 比例下限 | 竖版分步图放行 | **`MIN_RATIO=0.35`，上限 `MAX_RATIO=2.4` 不变**（高:宽 ≈ 2.86:1）；不再写「数值待拍板」 | 探针常量与判定口径一致；0.35–2.4 内通过，越界仍被拒；纯函数进单测 |
| F-27 | 生成侧模板比例口径 | 与探针对齐 | `svgPrompt.ts` L65 模板提示、`svgReview.ts` L150–151 打回提示中的区间同步更新；施工时一并核对这两处 | 模板 / 提示文案区间与 F-26 一致 |
| F-28 | 跨设备等比缩放 | 已拍板 | SVG 矢量 + viewBox，容器变宽整体等比放大、不变形；外壳 CSS 即可 | 平板横屏两侧留浅灰空白；不做媒体查询重排 |
| F-29 | 宽屏布局重排 | 二期 | 窄屏单列 ↔ 宽屏多栏自动重排列二期 | 本版不交付；见 §4.12 |
| F-30 | 策略入口隐藏（全局设置） | 只先藏住 | 隐藏：自动成卡开关 `autoMemoryEnabled`、默认模式下拉 `defaultStrategy`、手动许可开关 `manualCardAllowed`；**保留**：总开关 `cardsEnabled`。底层规则代码、已有 KV 策略值保留不擦除 | 隐藏后设置页无上述三件；原 KV 值仍被读取；规则解析逻辑不变 |
| F-31 | 策略入口隐藏（卡片面板） | 只先藏住 | 隐藏：会话策略下拉（inherit/off/manual/semi-auto/auto）；**保留**：卡组形态 A/B 下拉 | 面板头部无策略下拉；A/B 下拉可用 |
| F-32 | 策略硬边界 | 防误删入口 | **严禁**通过关 `manualCardAllowed` 或改 `capability.manual`（`useSessionCapability`）来隐藏策略入口；该许可位同时控制下排「对话成卡」（`AssistantMessage.tsx` L283）与顶栏「会话成卡」（`SessionView.tsx` L30），关许可位会把两个保留入口连带干掉 | 保留入口在策略入口隐藏后仍可见可用；`capability.manual` 口径不变 |
| F-33 | SVG 归属（消息级） | 图解跟消息 | SVG 跟产生它的那条 assistant 回复绑定；`RoundMessage.svgContent` 仅取已放行 done 态 | 未放行态图解不进卡快照 |
| F-34 | 对话成卡 SVG 归属 | 默认带图、可取消 | 每张入选候选卡默认带上本条回复的 SVG；候选卡提供「附带本条图解」勾选（**默认勾选**），可取消与图解无关的纯文字卡配图；**本条回复无已放行 done 态 SVG 时，该勾选框置灰禁用（disabled），不勾选、不产生 raw-svg 块** | 勾选态随草稿带入定稿；取消（或无图 disabled）则该卡 backBlocks 无 raw-svg 块 |
| F-35 | 会话成卡 SVG 归属 | 跨轮归属 | 单轮来源候选卡带来源那一轮的 SVG；跨多轮综合候选卡默认带主要来源轮 SVG；内容确实跨多轮图解则按来源轮次顺序附所涉各轮 SVG；面板显示该卡将带几张图、可取消 | 归属与 §4.9 规则一致；多图卡标注图数；可逐卡取消 |
| F-36 | sourceRefs 全来源记录 | 追溯不丢 | 以候选**实际来源轮集合**确定性生成 sourceRefs（模型 `sourceMessageIds` ∪ 文本命中轮次，去重），不只依赖模型 `sourceMessageIds`；主锚点 `questionMessageId/replyMessageId` 填主要来源轮，满足 `checkSourceConsistency` | 所有所涉轮次 messageId 进入 sourceRefs；主锚点非空；幂等键口径兼容（见 §4.10） |
| F-37 | 前置背景最小必要 | 卡面自包含 | 提炼为最小必要背景写进 `draftFront` 保证自包含；不把大段对话原文整段灌进卡面；完整上下文留在 sourceRefs 摘录里追溯 | 正面只含必要背景；sourceRefs 保留完整摘录 |
| F-38 | 快照隔离 | 图解不随原消息失效 | raw-svg 文本内嵌在卡片 `backBlocks` 快照里；原消息图解被删或重生成后，卡内快照图仍可读 | 原图解移除 / 替换后，已入库卡复习页图解仍显示 |
| F-39 | 删除联动（本版新增） | 对话删除则卡删除 | 新增纯函数按来源消息匹配卡（主锚点 + sourceRefs 全部 messageId）；在消息 / 轮次 / 分支删除处接入；软删口径沿用既有 `deletedAt`；derived-from-old 卡按自身来源锚点匹配；覆盖 sourceRefs 中全部来源 assistant 消息 | 纯函数有单测；删除消息后关联卡软删；不硬删；来源追溯字段不丢 |
| F-40 | 存储 / 导出 / 安全边界 | 不破契约 | 不改存储块结构；apkg 走 `media_N.svg` 通道；`IMG_SRC_RE` 白名单不破；`svgSanitize` / DOMPurify 白名单不变；不给 SVG 内部注入脚本 | apkg 带图回归通过；白名单放行规则不变 |
| F-41 | 离屏越界 / 叠字探针 | 比例放宽配套评估 | **二期**：本版先保留现有字号探针与比例硬检查；离屏越界 / 叠字 / 文本溢出的注入式 layout 探针随审查循环增强一并评估 | 决策理由见 §4.14；本版不新增探针 |

## 4. 方案

### 4.1 消息下排操作条（保留 / 置灰清单）

现状 7 钮按下列口径处置（图标最终以仓库 `base/icons.tsx` 组件与 i18n key 为准，mockup 中 emoji 仅为示意）：

| 钮 | i18n key / 行为 | 本版处置 |
|---|---|---|
| 复制 | `CopyButton`（`copyText`） | **保留** |
| 朗读 | `ReadAloudButton`（`messageId` + `responseText`） | **保留** |
| 对话成卡 | `cardsInteractiveEntry` → `setInteractiveOpen(true)`，打开 `InteractiveCardPanel`（本轮 / 本条回复，可多卡可单卡，本条 SVG 按 §4.8/4.9 归属） | **保留** |
| 生成图解 | `svgActionGenerate` → `SvgIllustrationEntryButton` | **保留** |
| 重新生成 | `regenerate`（先 `stopReadAloud`） | **保留** |
| 多选成卡 | `cardsSelectEntry` → `enterSelect`（多选勾选模式） | **置灰可见、不可点击（disabled）**：本版不露出交互；代码与 i18n key 不删；后续逐层评估是否并入对话成卡面板的单卡 / 多卡定稿 |
| 一键存为卡片 | `cardsSaveTooltip` → `onSaveCard`（manual 一键存卡） | **置灰可见、不可点击（disabled）**：同上，后续评估 |

- **统一口径**：F-06 / F-07 为「置灰可见、disabled」，不再写「隐藏 / 本版不露出」；视觉为淡灰、不可点击、不响应点击；代码、i18n key、底层调用全部保留。
- 顶栏右上「会话成卡」入口（`sessionCardingEntry` → `IconDataOutline16`，受 `capability.manual` 控制）**保留**。

### 4.2 双层制卡入口（范围不可混）

| 入口 | 面板 | 范围 | 候选粒度 |
|---|---|---|---|
| 下排 ▦ 对话成卡 | `InteractiveCardPanel(sessionId, replyMessageId)` | 只基于本轮 / 本条回复 | AI 分析后候选可多卡可单卡；逐项确认 / 编辑 / 丢弃 / 合并 / 拆分 / 换题型 / 追问后定稿入库；本条 SVG 按 §4.8/4.9 归属 |
| 顶栏 🗄 会话成卡 | `SessionCardingPanel(sessionId)` | 整会话全部消息、多轮问答 | 各轮各自 SVG 一并纳入；面板含修订日志 / 新候选 / 受保护修改 / 相关旧卡 + 成卡指令区 |

- 下排对话成卡**不扫历史消息**；顶栏会话成卡**不替代单轮精修**。两者并列存在。

### 4.3 策略入口隐藏（本版新增，只藏 UI 不动规则）

**藏两处策略模式选择 UI：**

1. **全局设置** `web/src/components/learning/CardsPolicySetting.tsx`：
   - 隐藏：允许自动成卡开关 `autoMemoryEnabled`（`cardsPolicyAuto`）；默认模式下拉 `defaultStrategy`（manual/semi-auto/auto）；手动许可开关 `manualCardAllowed`（`cardsPolicyManual`）。
   - 保留：卡片总开关 `cardsEnabled`（`cardsPolicyEnable`）——它是卡片功能开关，不是策略模式选择。
2. **卡片面板** `web/src/components/learning/CardsPanel.tsx` L92–100：隐藏会话策略下拉 `SESSION_STRATEGIES`（inherit/off/manual/semi-auto/auto）；旁边的卡组形态 A/B 下拉（L102–111，`cardsGroupModeA/B`）**保留**。

**硬边界（必须遵守）：**

- **严禁**通过关 `manualCardAllowed` 或改 `capability.manual`（`useSessionCapability`，`cardsStore.ts` L301–304）来隐藏策略入口。该许可位同时控制：
  - 下排「对话成卡」（`AssistantMessage.tsx` L283–291）；
  - 顶栏「会话成卡」（`SessionView.tsx` L30–40）。
  关掉许可位会把这两个保留入口连带干掉。
- **只隐藏策略选择 UI**：保留底层策略规则代码（`cardPolicy.ts` 解析）、已有 KV 策略值（全局键 `chat-demo:cards:global`、会话覆盖前缀见 `policySettings.ts` L22、L58–63）兼容读取；不擦除既有 KV，不删除 i18n key。
- **`manualCardAllowed` 只隐藏 Toggle 控件**：隐藏的仅是 `manualCardAllowed` 开关控件本身，其存储值保持既有缺省 / 已存 KV 不变；隐藏过程中**不得** `patch({ manualCardAllowed: false })`，缺省保持 `DEFAULT_MANUAL_CARD_ALLOWED`（`cardPolicy.ts` L37，值 `true`；缺省状态见 L202）。隐藏后该许可位底层按既有缺省 / 已存 KV 生效，保证保留的手动入口可用；后续是否全面取消自动 / 半自动 / 手动策略，列为后续评估项（§10）。

### 4.4 图解卡片标题行、状态态与全屏查看层

#### 4.4.1 标题行（三图标，顺序固定）

- 标题：`◈ 教学图解`（`svgCardTitle`）；右侧三件：
  1. **⤢ 全屏**（新增入口图标）；
  2. **↻ 重新生成图解**（`IconRefreshOutline16`，`svgActionRegenerate`，确认弹窗 `confirm='regenerate'`）；
  3. **🗑 删除图解**（`IconTrashOutline16`，`svgActionDelete`，确认弹窗 `confirm='delete'`）。
- 复制按钮（消息级复制）保留，不在图解卡片标题行。

#### 4.4.2 确认弹窗

- 点 🗑 弹 `Modal`：标题 `svgCardTitle`、正文 `svgConfirmDelete`，底部「取消 / 删除（primary `svgActionDelete`）」；删除仅移除本条消息图解并持久化，**不删对话正文**。重生成图解同样走确认弹窗（`svgConfirmRegenerate`）。

#### 4.4.3 全屏查看层（双入口）

- **进入**：点图解展示区，或点标题行 ⤢ 图标，两条路径都进满屏层。
- **层内**：← 返回；缩放条 `− / 适应宽度 / ＋ / ⟳ 重置缩放`；可拖动平移、双击放大 / 还原。
- ⟳ 重置缩放与标题行 ↻ 重生成图解**语义不同，两者都保留**；文案 / tooltip 各自独立。
- 缩放为外壳 CSS transform，双指捏合列后续；本层**无下载、无源码 / 代码视图切换、无复制源码钮**。

#### 4.4.4 非 done 态（现状按钮全部保留）

- `generating / reviewing / revising`：停止按钮（`IconStopFill16`，`svgActionCancel` → `svgJobs.abort`）；旧版已审 done 图按现有降透明度同屏展示口径保留。
- `failed`：保留草稿重审（`svgActionRetryReviewKeepDraft`，`retryReviewKeepDraft`）/ 丢弃重生成（`svgActionDiscardAndRegenerate` / `svgActionRegenerate`，`discardAndRegenerate`）两按钮。
- done 态：图解下方保留「仅安全过滤（未启用审查循环）」提示（`filterOnly`，`svgPolicyReviewLoopHint`）。

### 4.5 候选卡大框页面滚动版式

取消「小框内 3 行 textarea 滚动」，改为大框 + 页面级上下滑动：

- **正面区**：问题放大展示，为 auto-grow 可编辑 text（`draftFront`）；**背景信息（`quote` / 上下文）与问题同区**，灰底只读框展示，不提供编辑入口（F-16）。
- **背面区**：答案（`draftBack`，auto-grow 可编辑 text）、教学图解（`raw-svg` 视图块）、来源引用沿页面流**纵向排列**；补充的答案信息（内容来源等）同样按此顺序纵向铺开。
- 不再锁 `rows=3`、不在卡内小滚动；面板 body 负责滚动，卡片自身高度随内容撑开。
- 候选头部保留：勾选态、`point` 知识点名、题型 pill（`qa / cloze / diagram`）；操作行保留丢弃 / 拆分 / 追问。
- 字段契约：`point / suggestedKind / draftFront / draftBack / quote / selected / discarded / children / followUp* / split* / outcome` 等沿用 `LocalCandidate`；本版新增 SVG 关联字段（见 §4.8），不改既有字段语义。

### 4.6 候选卡展开态与底部批量区

- **拆分面板**（`splitOpen/splitText/splitBusy/splitError`）：展开后含拆分指令输入框、提交（`splitBusy` 时禁用）/ 取消；拆分产物原位成为可编辑子卡。
- **追问面板**（`followUpOpen/followUpHistory/followUpBusy/followUpInstruction/followUpError`）：展开后显示历史追问轮次列表、追问输入框、提交 / 取消；达到 `FOLLOW_UP_ROUND_LIMIT` 上限时显示 `cardsInteractiveFollowUpLimit` 提示，不再开放新追问。
- **底部批量区**：工具栏「合并所选」（`cardsInteractiveMerge`，勾选 ≥2 才可点，`canMerge = topLevelSelected().length >= 2`）；面板底部「取消（`cardsCancelEdit`）+ 确认入库（N）（`cardsInteractiveConfirm`，计数 `selectedCount`）」。
- mockup 至少示意一张卡的追问或拆分展开态，画出展开面板内容（历史轮次 + 输入框 + 按钮），不只画三个小按钮。

### 4.7 成卡面板底部 composer

- **会话成卡面板**：现状已接 `useVoiceInput` + `VoiceButton` + `IconSendOutline16`，保留。
- **对话成卡面板**：底部补齐同构 composer——多行指令输入 + 麦克风录音 + 发送图标按钮；录音中禁用发送与编辑（与主聊天 / 会话面板 `voice.status==='idle'` 门禁一致）；转写结果追加到指令末尾。
- composer 为成卡指令录入，不是继续聊天；空指令 / 录音中非 idle 态禁用发送；Ctrl/Cmd+Enter 发送（桌面）。

### 4.8 SVG 随卡入库（定稿入参与组装映射）

#### 4.8.1 现状证据（基线 `dcf1f5f`）

- `InteractiveCardPanel.confirm()`（L331–351）只传 `{front, backText, kind, quote?, clozeText?, idempotencyDiscriminator}`，无 SVG。
- `ConfirmedDraft`（`cardRound.ts` L68–79）无 SVG 字段。
- `cardService.ts` L422 注释「R4 无 SVG 入参：diagram 草稿无 SVG 内容，安全降级为 qa」；L423 diagram → qa 降级；新卡 / 复活卡 `backBlocks` 硬编码 `[{type:'text',text:backText}]`（L480、L504）。
- **既有 AI 自动 / 半自动路径不要重复改造**：该链路经 `extractSnapshot`（`cardService.ts` L186 调用；L268 把 `extracted.backBlocks` 中 view 块并入 `backBlocks`）已把消息 SVG 透传进快照；本版只补 R4 确认链路 `createDraftCards` 与会话链路 `sessionCardingConfirm`，不得改动 AI 路径现有透传逻辑，也不得在该处重复追加 view 块。
- `sessionCardingConfirm.ts` L439 只写 `backBlocks:[{type:'text',text:backText}]`；L366 `kind = candidate.suggestedKind`，不走 diagram 降级。

#### 4.8.2 改动面（纯函数可单测）

**对话成卡链路（`createDraftCards`，`cardService.ts`）：**

- `ConfirmedDraft` 增加可选 SVG 入参：`svgContents?: string[]`（合法 SVG 文本数组；空数组 / undefined 等价现状）。
- 组装 `backBlocks` 时：先放 text 块 `{type:'text',text:backText}`，随后在其后按序追加 `{type:'view',kind:'raw-svg',svg}` 块（每段合法 SVG 一块）。
- **diagram 保留条件**：仅当草稿携带至少一段合法 SVG 时才允许 `kind==='diagram'` 保留；否则维持降级 qa 的兜底（更新 L422–426 逻辑与注释：无合法 SVG 的 diagram 草稿安全降级 qa）。
- 复活卡路径（L471–488）的 `backBlocks` 同步按上述规则组装，不再只写 text 块。

**会话成卡链路（`planSessionCardingConfirm`，`sessionCardingConfirm.ts`）：**

- `backBlocks` 同步追加对应 raw-svg 块（顺序：text → raw-svg(s)）；**kind 保持 qa / cloze 不变**（`SessionCardingKind = 'qa'|'cloze'`，不放开 diagram）；不引入新的题型。
- 候选到 SVG 的映射由候选来源轮解析（§4.9），确认规划纯函数只做只读组装。

**不改存储结构**：仍用既有 `BlockSnapshot` view 块（`cardPort.ts` L62–74）；只扩展定稿入参与组装映射，不动块结构本身。

#### 4.8.3 合法性校验

- 进入 `svgContents` 的 SVG 必须先过既有 `structuralSvgGuard` + `sanitizeSvgMarkup`（`SafeSvg.tsx` 同口径）；不合法的段不落快照，按无 SVG 处理（对应 diagram 降级 qa）。
- 不把 SVG 文本写进 `backText` 正文；复习页 / 候选预览均经 `SafeSvg` 渲染。

### 4.9 SVG 随卡归属与「成卡—问题—前置背景—SVG」关联规则

#### 4.9.1 绑定总原则

- **SVG 跟产生它的那条 assistant 回复绑定**：消息级 `svgIllustration` → `RoundMessage.svgContent` 仅取已放行 done 态（`svgContent.ts`）；在途 / 草稿 / 失败图解不进卡快照。
- **成卡跟问题及提炼后的前置语境背景关联**：问题锚点 `questionMessageId`、问题摘录；背景按 §4.9.5 提炼。

#### 4.9.2 对话成卡（下排）

- 每张入选候选卡**默认带上本条回复的 SVG**；候选卡上提供「附带本条图解」勾选（**默认勾选**），允许用户取消与图解无关的纯文字卡的配图，避免每张卡背同一张大图造成干扰。
- **本条回复无已放行 done 态 SVG 时**：该勾选框置灰禁用（disabled），不勾选、不产生 raw-svg 块；不得在无图时仍渲染空图解占位或空 raw-svg 块。
- 取消勾选后，该卡 `backBlocks` 无 raw-svg 块；勾选态随草稿带入定稿。

#### 4.9.3 会话成卡（顶栏，跨多轮）

- **单轮来源候选卡**：带**来源那一轮**的 SVG。
- **跨多轮综合候选卡**：默认带**主要来源轮**的 SVG；若内容确实跨多轮图解，则按来源轮次顺序附所涉各轮 SVG。
- 面板上显示该卡将带几张图（「将带 N 张图」），允许逐卡取消配图。
- 主锚点 `questionMessageId/replyMessageId` 填**主要来源轮**，满足 `checkSourceConsistency`（chat 必须非空，`cardIdempotency.ts` L59–73）。

#### 4.9.4 sourceRefs 全来源记录（修复现状缺口）

- 现状：`buildCandidateSource` 已合并代表对 `baseRefs`、已验证 quote `ref`、模型 `sourceMessageIds` 对应的 refs（`sessionCardingConfirm.ts` L169–260）；缺口是主锚点仍为单一代表轮，且 `sourceMessageIds` 依赖模型输出、不保证覆盖所有实际参考轮。
- **改造点**：以候选**实际来源轮集合**确定性生成 sourceRefs：
  - 来源轮集合 = 模型 `candidate.sourceMessageIds` ∪ 文本命中轮次（quote / 背面摘录在 transcript excerpt 上做规范化子串命中），按 messageId 去重；
  - 每个所涉轮次的 user / assistant 消息都写入 `sourceRefs`（`SourceQuote: {messageId, role, excerpt}`）；
  - 主锚点仍为主要来源轮（quote 命中轮优先，否则最后一个完整回合，沿用 `resolveRepresentativePair` 口径）。
- 幂等键兼容：见 §4.10.1。

#### 4.9.5 前置语境背景

- 提炼为**最小必要背景**写进 `draftFront` 保证自包含（延续既有自包含 prompt 口径）；**不把大段对话原文整段灌进卡面**；完整上下文留在 `sourceRefs` 摘录里追溯。

### 4.10 快照隔离、幂等兼容与删除联动

#### 4.10.1 幂等键兼容策略

- **幂等键计算口径保持不变**：`buildIdempotencyKey` 仍为 `chat:sessionId:questionMessageId:replyMessageId:sourceHash`（`cardIdempotency.ts` L36–54）；`sourceHash` 输入不纳入 SVG 文本，也不纳入新增的 sourceRefs 全来源 messageId 集合。
- 既有卡复用 / 复活逻辑完全兼容：同一候选后续补 / 去 SVG 不产生新的幂等键冲突；会话成卡链路 discriminator（`originToken + point + finalFront + effectiveTargetOldCardId`，`sessionCardingConfirm.ts` L395–400）口径不变。
- 后续若要把「带不带图 / 来源轮集合」纳入指纹，另起评估，不在本版。

#### 4.10.2 快照隔离

- raw-svg 文本内嵌在卡片 `backBlocks` 快照里；原消息图解被删或重生成后，卡内快照图仍可读（隔离性），不反向依赖聊天消息实时状态。

#### 4.10.3 删除联动（本版新增纯函数 + 接入点）

- **现状**：只有会话级 `cascadeSession` → `deleteCardsBySession` / `deleteCardsByWorkspace`（`cardService.ts` L628–633）；**没有单条消息 / 轮次删除自动删卡的现成机制**。本规则是**新增**，不是改现状范围。
- **新增纯函数**：按来源消息匹配卡——匹配条件为卡片主锚点 `questionMessageId` / `replyMessageId`，或 `sourceRefs` 中任一 `messageId` 命中待删除消息（可叠加 sessionId 约束）；返回待删卡集合，进 Node 单测。
- **接入点**：单条消息 / 轮次 / 分支删除流程中调用该纯函数，对命中卡执行软删（沿用既有 `deletedAt` 软删口径，不硬删）；清理范围覆盖 `sourceRefs` 中所有来源 assistant 消息。
- **derived-from-old 卡**：按其自身来源锚点 / sourceRefs 匹配；继承自旧卡的来源标识不阻断匹配；替换关系（`replacesCardId`）不在本联动内硬删。
- 纯函数判定规则、软删 / 硬删边界、继承来源处理须有单测覆盖；接入点在聊天消息 / 分支删除处（施工时核对 `services/chat/store.ts`、`branches.ts` 现有删除路径）。

### 4.11 复习卡窄屏竖版 + 多图渲染

- **本版不加复习卡全屏入口**；制卡 / 入库时即优化成竖向可滚动布局，阅读靠上下滑动。
- 放开复习图解高度上限，竖版图解随内容上下滚动，不压成小字；生成侧模板面向窄屏竖版，单列纵向排布，栏宽按手机 ~330px 折算。
- **多图渲染**：`CardsPanel.tsx` L395–398 由 `find` 改为 `filter` 全部 `raw-svg` 视图块，按快照顺序竖排渲染。
- **复习卡背面顺序**：答案文字 `backText` → 全部教学图解（纵向排列）→ 来源引用（sourceRefs 摘录与 `CardWebSources`）；与候选卡背面顺序一致。

### 4.12 跨设备自适应

- **大小自适应（等比）——可实现（本版落地）**：SVG 矢量 + `viewBox`，容器变宽整体等比放大、不变形；平板横屏两侧留浅灰空白；外壳 CSS 即可。
- **比例自适应 / 布局重排（窄屏单列 ↔ 宽屏多栏）——二期**：纯 SVG 不会按屏幕宽度自动媒体查询重排；要宽屏自动换版式，需外壳 HTML 媒体查询切栏，或生成侧另出横版。

### 4.13 深色模式浅色兜底

- `SafeSvg` 容器（`.canvas`）加浅色（白 / 浅灰）背景兜底，与主题解耦；不改 SVG 内部颜色，不动安全白名单。
- 影响所有 SafeSvg 实例：聊天下图解卡、复习卡、候选卡预览。
- 现状透明底透出深背景、浅色线条发虚的对照见 mockup「深色模式浅色兜底」格。

### 4.14 viewBox 比例探针口径

- 探针现口径 `ratio = viewBox 宽 / 高`，区间 `0.5 – 2.4`（`svgReview.ts` L62–63、L147–151）。
- **固化下限 `MIN_RATIO=0.35`，上限 `MAX_RATIO=2.4` 不变**（高:宽 ≈ 2.86:1）：允许单列竖版分步图解通过机器审查；再窄（如 0.28，高:宽 ≈ 3.6:1）不建议——宽屏等比缩放后两侧留白过大、文字被压挤。
- 配套同步：`svgPrompt.ts` L65 生成侧模板提示（viewBox 宽 720 / 600–760、宽高比区间）；`svgReview.ts` L150–151 打回提示文案中的区间；施工时一并核对这两处。
- **离屏越界 / 叠字探针：二期**。现状已有字号探针（`computeMobileFontSize` 手机等效字号 ≥10px，`svgReview.ts` L35–44）与 viewBox 宽高比硬检查；离屏越界、叠字、文本溢出需要注入式 layout 探针（`SvgLayoutProbePort` 在 `svgReview.ts` 头注释已预留端口），属 DOM 层测量。决策理由：① 该探针工作量与审查循环编排耦合，独立于本版版式 / 入库改造；② 本版先以放宽比例下限 + 生成侧模板单列竖版约束缓解竖版拥挤；③ 探针接入后可在无头 Chromium 闭环，但需独立排期。故本版不新增离屏 / 叠字探针，随审查循环增强一并评估。

## 5. 方案权衡与已知坏处

1. **每卡都带图的坏处**：与图解无关的纯文字卡背一张大图，稀释注意力；复习竖滚变长；Anki 导出重复 img / media 冗余。**对冲**：默认带图 + 单卡可取消（对话成卡勾选、会话成卡图数标注可取消），把配图选择权交给定稿人；多图按轮次顺序而非全量堆图。
2. **多轮只锚代表轮的坏处**：其余来源轮追溯 / 删除联动丢失。**修复**：sourceRefs 全来源轮集合确定性记录（§4.9.4）；删除联动按主锚点 + sourceRefs 全部 messageId 匹配（§4.10.3）。
3. **大段背景塞正面的坏处**：卡面臃肿、遮挡答案、记忆提取线索过载。**取舍**：最小必要背景自包含写进正面，完整对话原文留 sourceRefs 摘录追溯（§4.9.5）。
4. **隐藏策略入口的坏处**：后续若要重新露出自动 / 半自动模式，需要回 UI 层恢复接线；**对冲**：规则代码与 KV 值原样保留，恢复只涉及可见态，不动规则解析。
5. **快照内嵌 SVG 的坏处**：图解后续修订不会同步到已入库卡（快照隔离的另一面）。**取舍**：复习卡以快照为准保证可追溯；如需最新图解，由重新成卡 / 替换旧卡流程处理，不在本版。

## 6. 数据契约与不可破边界

- 成卡快照 `extractSnapshot` 仍把 SVG 追加为独立视图块 `{type:'view',kind:'raw-svg',svg}`，**不进 `backText` 正文**；复习页 `CardsPanel` 按 `raw-svg` 块找图复用 `SafeSvg`。
- **不破**：存储块结构（`BlockSnapshot` 的 text / thinking / view 块结构本身）；apkg `media_N.svg` 导出与 `apkgBackSanitize` 的 `IMG_SRC_RE`（`/^media_\d+\.(png|jpe?g|webp|gif|svg)$/`，`apkgBackSanitize.ts` L44）白名单；`svgSanitize` / DOMPurify 安全白名单。
- **本版改造点（明确不是边界）**：定稿入参 `ConfirmedDraft` 增加可选 SVG 字段；`createDraftCards` / `planSessionCardingConfirm` 的 backBlocks 组装逻辑；sourceRefs 来源轮集合生成规则；删除联动纯函数与接入。删除「不改卡片服务 / 不改快照组装」这类冲突措辞——组装映射在本版改造范围内。
- 安全底线：守卫拒绝脚本 / 动画 / 事件属性 / 伪协议 / 外链图片 / 外部资源；本规格不给 SVG 内部注入脚本。
- 凭据不下发；诊断与导出脱敏。

## 7. 代码改动面（预估，待批准后实施）

> 本 PR 不含以下改动；列出仅用于审核边界。**本轮工作区仅改文档与静态 mockup，不修改 `web/src` 任何产品代码、测试、门禁配置。**

- `AssistantMessage.tsx`：下排多选成卡 / 一键存卡置灰 disabled（非隐藏）；其余钮接线不变。
- `CardsPolicySetting.tsx`：隐藏自动成卡开关、默认模式下拉、手动许可开关；总开关保留；不写规则分支。
- `CardsPanel.tsx`：隐藏会话策略下拉；A/B 卡组形态下拉保留；复习卡 SVG 由 `find` 改 `filter` 全量竖排。
- `cardRound.ts`：`ConfirmedDraft` 增加 `svgContents?: string[]`（或结构化视图块，取其一保持纯数据）。
- `cardService.ts` `createDraftCards`：text 块后追加 raw-svg 块；diagram 仅在有合法 SVG 时保留，否则降级 qa；复活卡 backBlocks 同步组装。
- `sessionCardingConfirm.ts`：backBlocks 追加 raw-svg 块；sourceRefs 按实际来源轮集合确定性生成；主锚点填主要来源轮；kind 保持 qa/cloze。
- 聊天消息 / 分支删除处：接入来源匹配纯函数 + 软删联动（新增纯函数优先落 `learning/services/`，可 Node 单测）。
- `InteractiveCardPanel.tsx` + 样式：候选卡大框页面滚动版式；正面 / 背面 auto-grow text；quote 只读；候选 SVG 勾选态与图数标注；面板底部 composer。
- `SessionCardingPanel.tsx`：沿用现有 composer；候选 SVG 归属与图数标注核对。
- `SvgIllustrationCard.tsx` / 样式：标题行新增 ⤢ 全屏图标；全屏层（返回、缩放条、重置缩放、平移 / 双击）；确认弹窗沿用现有 `Modal`。
- `SafeSvg.module.css`：容器浅色兜底背景；复习图解放开高度上限（配合模板竖版）。
- `svgReview.ts`：`MIN_RATIO=0.35`；`svgPrompt.ts` L65 模板区间提示同步。
- `i18n`：优先复用现有 key；新增文案（如「附带本条图解」「将带 N 张图」「⤢ 全屏」）另列 key，不覆盖既有 `svgCardTitle / svgConfirmDelete / svgActionDelete` 等。
- **不改**：apkg 导出通道、`Modal` 基础组件、主聊天 `ChatInput`、安全白名单、策略规则解析本体。

## 8. 验收清单（分层）

- [ ] 390×844：下排复制 / 朗读 / 对话成卡 / 生成图解 / 重新生成可见可用；多选成卡 / 一键存卡置灰可见、不可点，代码与 i18n key 未删。
- [ ] 策略入口隐藏后：全局设置无自动成卡开关 / 默认模式下拉 / 手动许可开关；面板头部无会话策略下拉；**对话成卡、会话成卡两个保留入口仍可见可用**；原策略 KV 不丢、仍被读取；A/B 卡组形态下拉保留可用。
- [ ] 图解卡片完整可见、不被固定高度裁切；标题行 ⤢ / ↻ / 🗑 三图标齐全；↻ 重生成、🗑 删除均走确认弹窗；删除只删本条图解不删正文。
- [ ] 全屏层：点图解区与点 ⤢ 双入口可进；← 返回；`− / 适应宽度 / ＋ / ⟳ 重置缩放` 可用；平移 / 双击还原；无下载 / 代码切换 / 复制源码。
- [ ] 非 done 态：在途有停止按钮；failed 有保留草稿重审 / 丢弃重生成；done 态「仅安全过滤」提示保留。
- [ ] 对话成卡面板：候选卡大框页面滚动；正面问题 + 背景只读同区；正面 / 背面 auto-grow 可编辑；背面答案 / 图解 / 来源纵向排；「附带本条图解」默认勾选、可取消；面板底部 composer 含麦克风 + 发送，录音态门禁正确。
- [ ] 会话成卡面板：单轮卡带来源轮 SVG；跨多轮卡带主要来源轮（或所涉各轮按序）；面板标注图数、可取消；来源轮全部进入 sourceRefs。
- [ ] 双层入口范围正确：对话成卡只取本轮；会话成卡取整会话、各轮图解纳入。
- [ ] **SVG 随卡入库**：对话链路 diagram 带合法 SVG 不降级 qa；无合法 SVG 的 diagram 降级 qa；会话链路 kind 保持 qa/cloze、卡背附 raw-svg 块；多图卡 backBlocks 含全部 raw-svg 块。
- [ ] **复习页多图**：一张卡 N 张图解全部显示、按序竖排；背面顺序为 backText → SVGs → 来源引用；复习卡无全屏入口。
- [ ] **apkg 带图回归**：raw-svg 块进 `media_N.svg`；`apkgBackSanitize` 白名单不破；重复 media 去重口径与现状一致。
- [ ] 深色模式：图解容器浅色兜底，浅色描边 / 填充对比清晰；聊天下图解卡 / 复习卡 / 候选预览三处生效；SVG 内部颜色不变。
- [ ] 探针：`MIN_RATIO=0.35 / MAX_RATIO=2.4`；0.35–2.4 内通过，越界仍被拒；生成侧模板提示区间同步；纯函数判定进 Node 单测。
- [ ] 快照隔离：原消息图解删除 / 重生成后，已入库卡复习页图解仍可读。
- [ ] 删除联动：纯函数按主锚点 + sourceRefs 全部 messageId 命中；删除消息后关联卡软删；derived-from-old 卡匹配规则正确；有单测覆盖。
- [ ] 无头 Chromium 探针截图：下排操作条、两个成卡面板候选版式（含展开态）、全屏层、深色兜底对照逐格通过。
- [ ] `pnpm type` / `pnpm test` / `pnpm lint` / `pnpm build` 门禁通过；真机全屏层 / 缩放流畅度、录音 / 播放、后台冻结续流标「待真机验证」。

## 9. 已确认决策（v9）

1. 下排**保留**：复制、朗读、对话成卡、生成图解、重新生成；顶栏会话成卡保留。
2. 下排**置灰可见、disabled**：多选成卡、一键存为卡片；代码与 key 不删；后续逐层评估是否并入对话成卡定稿。
3. 策略选择入口**只藏 UI**：全局设置隐藏自动成卡开关 / 默认模式下拉 / 手动许可开关（总开关保留）；面板隐藏会话策略下拉（A/B 卡组形态保留）；**不动** `capability.manual` 与 `manualCardAllowed` 许可位，避免连带干掉对话 / 会话两个保留入口；规则代码与 KV 值保留。`manualCardAllowed` 仅隐藏 Toggle 控件，存储值保持既有缺省 / 已存 KV 不变，隐藏时不得 `patch({ manualCardAllowed: false })`，缺省保持 `DEFAULT_MANUAL_CARD_ALLOWED`（`cardPolicy.ts` L37）。
4. 图解卡片标题行三图标：⤢ 全屏、↻ 重生成图解、🗑 删除；全屏双入口（图解区 + ⤢）。标题行 ↻ 与全屏层 ⟳ 语义不同，两者都留；复制按钮保留。
5. 候选卡**大框页面滚动**：正面问题（auto-grow 可编辑）+ 背景 quote 只读同区；背面答案（auto-grow 可编辑）/ 教学图解 / 来源纵向排列；取消小框内 3 行滚动。
6. 候选卡拆分 / 追问展开态、底部合并所选（≥2）+ 取消 + 确认入库（N）在版式中明确；两个成卡面板底部 composer 均含麦克风录音 + 发送；对话面板补齐，会话面板沿用。
7. **SVG 随卡入库为核心新功能**：对话链路 `ConfirmedDraft` 增加 SVG 入参、backBlocks 追加 raw-svg；会话链路 backBlocks 同步追加、kind 保持 qa/cloze；diagram 仅在有合法 SVG 时保留。
8. **复习卡不加全屏入口**；入库即竖向可滚动；多图 filter 全量竖排；背面顺序 text → SVGs → 来源引用。
9. 跨设备：**等比缩放可实现**；宽屏布局重排列二期。
10. **深色模式加浅色底兜底**（已拍板），落外壳容器背景，不改 SVG 内部颜色；覆盖所有 SafeSvg 实例。
11. 比例下限**固化 0.35**（高:宽 ≈ 2.86:1），上限 2.4 不变；生成侧模板与打回提示同步。
12. 幂等键口径不变：SVG 文本与新增 sourceRefs messageId 集合不进 sourceHash；既有卡复用 / 复活兼容。
13. 删除联动为**本版新增**纯函数 + 接入，软删口径；覆盖 sourceRefs 全部来源 assistant 消息。
14. 离屏越界 / 叠字探针放**二期**，理由见 §4.14。

## 10. 仍待评估 / 待验证

- 手动 / 半自动 / 自动成卡策略后续是否全面取消（本版仅藏入口）；多选成卡 / 一键存卡置灰后的去向。
- 宽屏留白与横版配套策略（二期重排前置）。
- 离屏越界 / 叠字 / 文本溢出 layout 探针（二期，随审查循环增强评估）。
- 老 WebView 全屏层、缩放流畅度、录音 / 播放、后台冻结续流：真机待验证。
- 后续是否把「带不带图 / 来源轮集合」纳入幂等指纹；是否为候选 quote 提供编辑入口；是否在候选卡预览直接渲染来源轮缩略图。

## 11. 明确不做清单

- 不做卡片层代码 / 源码视图切换；
- 不做图解下载入口；
- 不做复制源码钮；
- 不在图解卡片上设独立「存成记忆卡片」按钮（图解随对话卡快照走）；
- 复习卡不做全屏入口；
- 宽屏布局自动重排列二期；
- 手动 / 半自动 / 自动策略代码不删、只藏入口；
- 不放开会话成卡 diagram 题型；
- 不引入后端、账号、云同步；不用 Mermaid 替代 SVG。
