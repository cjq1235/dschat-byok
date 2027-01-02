# SVG 教学图解展示增强 + 记忆卡片存卡链路 · 设计规格（v8）

> 日期：2027-01-03 · 基线：`origin/main` `dcf1f5f` · 配套视觉稿：[`mockup.html`](mockup.html) · [`preview-full.png`](preview-full.png)
> 状态：**方案待审核，本 PR 仅含设计文档与静态 mockup，未改任何产品代码**；施工须待 Owner 批准后另起实现—独立审核循环。
> 风格沿用现有 design token，不改既有交互模型与成卡数据契约。

## 0. 背景与范围

真机反馈集中在两条链路：

1. **聊天侧图解**：SVG 教学图解在手机窄屏被固定高度裁切、正文透叠、右侧出界，缺少放大查看手段。
2. **记忆卡片侧**：候选卡（对话成卡 / 会话成卡）问题与答案挤在小框内、锁 3 行 textarea 框内滚动；背景信息、图解、来源没有独立位置；深色模式下透明底图解对比不足；复习态图解被 `max-height` 压成小字。

本规格覆盖：消息气泡下排操作条、图解卡片标题行与全屏查看层、双层制卡入口范围区分、候选卡大框页面滚动版式、成卡面板底部 composer、复习卡窄屏竖版与跨设备自适应、深色模式浅色兜底、viewBox 比例探针口径。

**不在本范围**：手动 / 半自动 / 自动成卡策略的后续取舍；复习卡全屏入口；宽屏布局自动重排；后端 / 账号 / 云同步；Mermaid 替代 SVG。

## 1. 问题诊断（源码事实）

| # | 问题 | 位置（`origin/main`） |
|---|---|---|
| P1 | 下排 7 钮职责混杂：多选成卡、复制、朗读、一键存卡、对话成卡、生成图解、重新生成并列；其中「多选成卡」「一键存为卡片」本版入口先隐藏置灰 | `web/src/components/messages/AssistantMessage.tsx` L264–302 |
| P2 | 图解卡片在窄屏被固定高度裁切，标题 / 底部被截，正文文字与图解透叠；容器无独立看图手段 | `SvgIllustrationCard.tsx`、`SafeSvg.module.css` `.canvas`（svg `max-height:320px`） |
| P3 | 候选卡正面单行、背面固定 `rows=3` textarea，超出在框内滚动；背景引用、图解、来源无独立位置，窄屏拥挤 | `InteractiveCardPanel.tsx` L42–55（`LocalCandidate`）、L431–434（`backInput`） |
| P4 | 对话成卡面板（`InteractiveCardPanel`）无整板 composer；追问有独立 instruction 输入，但面板底部缺与会话面板一致的指令录入 + 语音 | `InteractiveCardPanel.tsx`（对比 `SessionCardingPanel.tsx` 已接 `useVoiceInput` / `VoiceButton` / `IconSendOutline16`） |
| P5 | 深色模式下 SVG 透明底透出深色背景，浅色描边 / 填充对比不足；`SafeSvg` 容器无浅色兜底背景 | `SafeSvg.module.css` `.canvas`（无 `background`） |
| P6 | 复习态图解随容器 `max-height:320px` 缩放，竖版分步内容被压成小字；无放开高度、随内容竖滚的版式 | `CardsPanel.tsx` L396–424（找 `raw-svg` 块 → `SafeSvg`） |
| P7 | viewBox 比例探针下限 0.5（高:宽 ≤ 2:1），单列竖版分步图解可能被误判「极端细长」打回 | `web/src/learning/services/svgReview.ts` L17–18（`MIN_RATIO=0.5` / `MAX_RATIO=2.4`） |
| P8 | 两个制卡入口范围易混：下排「对话成卡」只取本轮 / 本条回复；顶栏「会话成卡」取整会话全部消息、多轮各自图解 | `AssistantMessage.tsx`（`setInteractiveOpen`）、`SessionView.tsx` L27–63（`setCardingOpen` → `SessionCardingPanel`） |

## 2. 设计目标

- 390×844 手机视口下，图解可完整查看、可放大缩放；候选卡问题 / 答案 / 背景 / 图解 / 来源沿页面流纵向排布，整页上下滑动，不在卡内小框滚动。
- 保留既有能力与文案；仅调整本规格明确的入口可见性、版式与容器样式。
- 桌面端同一套 DOM，CSS 断点只调列宽与字号，不另起一套交互。
- 不破坏成卡快照、`raw-svg` 视图块、apkg 导出与安全白名单契约。
- 证据分层：纯函数进 Node 单测；组件交互靠无头 Chromium 探针截图；老 WebView 全屏层 / 缩放流畅度标「待真机验证」。

## 3. 方案

### 3.1 消息下排操作条（保留 / 置灰清单）

现状 7 钮按下列口径处置（图标最终以仓库 `base/icons.tsx` 组件与 i18n key 为准，mockup 中 emoji 仅为示意）：

| 钮 | i18n key / 行为 | 本版处置 |
|---|---|---|
| 复制 | `CopyButton`（`copyText`） | **保留** |
| 朗读 | `ReadAloudButton`（`messageId` + `responseText`） | **保留** |
| 对话成卡 | `cardsInteractiveEntry` → `setInteractiveOpen(true)`，打开 `InteractiveCardPanel`（本轮 / 本条回复，可多卡可单卡，本条 SVG 随快照带上） | **保留** |
| 生成图解 | `svgActionGenerate` → `SvgIllustrationEntryButton` | **保留** |
| 重新生成 | `regenerate`（先 `stopReadAloud`） | **保留** |
| 多选成卡 | `cardsSelectEntry` → `enterSelect`（多选勾选模式） | **置灰隐藏**：本版不露出；后续逐层评估是否并入对话成卡面板的单卡 / 多卡定稿 |
| 一键存为卡片 | `cardsSaveTooltip` → `onSaveCard`（manual 一键存卡） | **置灰隐藏**：同上，后续评估 |

- 置灰钮不删代码、不删 i18n key；仅按能力 / 本版口径控制可见态（复用既有 `capability.manual` 类门禁思路）。
- 顶栏右上「会话成卡」入口（`sessionCardingEntry` → `IconDataOutline16`，受 `capability.manual` 控制）**保留**。

### 3.2 双层制卡入口（范围不可混）

| 入口 | 面板 | 范围 | 候选粒度 |
|---|---|---|---|
| 下排 ▦ 对话成卡 | `InteractiveCardPanel(sessionId, replyMessageId)` | 只基于本轮 / 本条回复 | AI 分析后候选可多卡可单卡；逐项确认 / 编辑 / 丢弃 / 合并 / 拆分 / 换题型 / 追问后定稿入库；本条 SVG 随卡带上 |
| 顶栏 🗄 会话成卡 | `SessionCardingPanel(sessionId)` | 整会话全部消息、多轮问答 | 各轮各自 SVG 一并纳入；面板含修订日志 / 新候选 / 受保护修改 / 相关旧卡 + 成卡指令区 |

- 下排对话成卡**不扫历史消息**；顶栏会话成卡**不替代单轮精修**。两者并列存在。

### 3.3 图解卡片标题行与查看层

- **标题行**：`◈ 教学图解`（`svgCardTitle`）；右侧两件：
  - ↻ 重新生成图解（`IconRefreshOutline16`，`confirm='regenerate'`）；
  - 🗑 删除图解（`IconTrashOutline16`，`confirm='delete'`）。
- **确认弹窗**：点 🗑 弹 `Modal`，标题 `svgCardTitle`、正文 `svgConfirmDelete`，底部「取消 / 删除（primary `svgActionDelete`）」；删除仅移除本条消息图解并持久化，**不删对话正文**。重生成图解同样走确认弹窗。
- **全屏查看层**：点卡片进满屏层；← 返回；缩放条 `− / 适应宽度 / ＋ / ⟳ 重置缩放`；可拖动平移、双击放大 / 还原。
  - ⟳ 重置缩放与标题行 ↻ 重生成图解**语义不同，两者都保留**。
  - 缩放为外壳 CSS transform，双指捏合列后续；本层**无下载、无源码 / 代码视图切换、无复制源码钮**。
- 标题行 ↻ 与全屏层 ⟳ 不复用同一动作，文案 / tooltip 各自独立。

### 3.4 候选卡大框页面滚动版式

取消「小框内 3 行 textarea 滚动」，改为大框 + 页面级上下滑动：

- **正面区**：问题放大展示；**背景信息（`quote` / 上下文）与问题同区**排列，不再塞进独立小条。
- **背面区**：答案、教学图解（`raw-svg` 视图块）、来源引用沿页面流**纵向排列**；补充的答案信息（内容来源等）同样按此顺序纵向铺开。
- 不再锁 `rows=3`、不在卡内小滚动；面板 body 负责滚动，卡片自身高度随内容撑开。
- 候选头部保留：勾选态、`point` 知识点名、题型 pill（`qa / cloze / diagram`）；操作行保留丢弃 / 拆分 / 追问。
- 字段契约不变：`point / suggestedKind / draftFront / draftBack / quote / selected / discarded / children / followUp* / split* / outcome` 等沿用 `LocalCandidate`，本规格只调整呈现与排版，不改数据结构。

### 3.5 成卡面板底部 composer

- **会话成卡面板**：现状已接 `useVoiceInput` + `VoiceButton` + `IconSendOutline16`，保留。
- **对话成卡面板**：底部补齐同构 composer——多行指令输入 + 麦克风录音 + 发送图标按钮；录音中禁用发送与编辑（与主聊天 / 会话面板 `voice.status==='idle'` 门禁一致）；转写结果追加到指令末尾。
- composer 为成卡指令录入，不是继续聊天；空指令 / 录音中非 idle 态禁用发送；Ctrl/Cmd+Enter 发送（桌面）。

### 3.6 复习卡窄屏竖版 + 跨设备自适应

- **本版不加复习卡全屏入口**；制卡 / 入库时即优化成竖向可滚动布局，阅读靠上下滑动。
- 放开复习图解高度上限，竖版图解随内容上下滚动，不压成小字；生成侧模板面向窄屏竖版，单列纵向排布，栏宽按手机 ~330px 折算。
- **跨设备分层结论**：
  - **大小自适应（等比缩放）——可实现**：SVG 矢量 + `viewBox`，容器变宽整体等比放大、不变形；平板横屏两侧留浅灰空白。外壳 CSS 即可。
  - **比例自适应 / 布局重排（窄屏单列 ↔ 宽屏多栏）——二期**：纯 SVG 不会按屏幕宽度自动媒体查询重排；要宽屏自动换版式，需外壳 HTML 媒体查询切栏，或生成侧另出横版。

### 3.7 深色模式浅色兜底

- `SafeSvg` 容器（`.canvas`）加浅色（白 / 浅灰）背景兜底，与主题解耦；不改 SVG 内部颜色，不动安全白名单。
- 现状透明底透出深背景、浅色线条发虚的对照见 mockup「深色模式浅色兜底」格。

### 3.8 viewBox 比例探针口径（建议值，待 Owner 最终确认）

- 探针现口径 `ratio = viewBox 宽 / 高`，区间 `0.5 – 2.4`。
- **建议下限从 0.5 放宽到 0.35**（高:宽 ≈ 2.86:1），允许单列竖版分步图解通过机器审查；再窄（如 0.28，高:宽 ≈ 3.6:1）不建议——宽屏等比缩放后两侧留白过大、文字被压挤。
- 若采纳，探针常量 `MIN_RATIO` 同步下调，生成侧模板口径同步更新；否则竖长图只能改两栏或拆图。**具体数值待 Owner 拍板后固化**。

## 4. 视觉规范（沿用现有 token）

- 颜色 / 圆角 / 字号全部使用 `var(--dsw-*)` 现有 token，不新增色板。
- 触控目标 ≥44px（移动端）；发送图标按钮与会话面板 / 主聊天 `sendButton` 视觉对齐。
- `VoiceButton`、`SafeSvg` 守卫 + DOMPurify 净化、`showToast`、`IconButton / IconTooltip` 原样复用。
- 桌面端同一套 DOM，断点只调列宽与字号。

## 5. 数据契约与不可破边界

- 成卡快照 `extractSnapshot` 仍把 SVG 追加为独立视图块 `{ type:'view', kind:'raw-svg', svg }`，**不进 `backText` 正文**；复习页 `CardsPanel` 按 `raw-svg` 块找图复用 `SafeSvg`。
- apkg 导出：SVG 文本 → Blob → `media_N.svg`；`apkgBackSanitize` 只放行 `media_N.svg` 类 `img src`，口径不变。
- 安全底线：守卫拒绝脚本 / 动画 / 事件属性 / 伪协议 / 外链图片 / 外部资源；本规格不给 SVG 内部注入脚本。
- 凭据不下发；诊断与导出脱敏。

## 6. 代码改动面（预估，待批准后实施）

> 本 PR 不含以下改动；列出仅用于审核边界。

- `AssistantMessage.tsx`：下排钮可见态门禁（多选成卡 / 一键存卡置灰隐藏）；其余钮接线不变。
- `InteractiveCardPanel.tsx` + 样式：候选卡大框页面滚动版式（正面 / 背景同区，背面答案 / 图解 / 来源纵向排）；面板底部补齐 composer（语音 + 发送）。
- `SessionCardingPanel.tsx`：沿用现有 composer，仅核对与对话面板同构。
- `SvgIllustrationCard.tsx` / 样式：标题行 ↻ / 🗑 保留；全屏查看层（返回、缩放条、重置缩放、平移 / 双击）；删除确认弹窗沿用现有 `Modal`。
- `SafeSvg.module.css`：容器浅色兜底背景；复习图解放开高度上限（配合模板竖版）。
- `svgReview.ts`：`MIN_RATIO` 口径按 §3.8 拍板值调整（如采纳 0.35）。
- `i18n`：优先复用现有 key；新增文案另列 key，不覆盖既有 `svgCardTitle / svgConfirmDelete / svgActionDelete` 等。
- **不改**：成卡服务、快照 / 解析 / apply 逻辑、apkg 导出通道、`Modal` 基础组件、主聊天 `ChatInput`。

## 7. 验收清单（分层）

- [ ] 390×844：下排复制 / 朗读 / 对话成卡 / 生成图解 / 重新生成可见；多选成卡 / 一键存卡置灰隐藏且代码与 key 未删。
- [ ] 图解卡片完整可见、不被固定高度裁切；标题行 ↻ 重生成、🗑 删除均走确认弹窗；删除只删本条图解不删正文。
- [ ] 全屏层：← 返回；`− / 适应宽度 / ＋ / ⟳ 重置缩放` 可用；平移 / 双击还原；无下载 / 代码切换 / 复制源码。
- [ ] 对话成卡面板：候选卡大框页面滚动，正面问题 + 背景同区，背面答案 / 图解 / 来源纵向排；面板底部 composer 含麦克风 + 发送，录音态门禁正确。
- [ ] 双层入口范围正确：对话成卡只取本轮；会话成卡取整会话、各轮图解纳入。
- [ ] 深色模式：图解容器浅色兜底，浅色描边 / 填充对比清晰。
- [ ] 复习卡：竖版图解随内容竖滚、不压字；无全屏入口。
- [ ] 探针：比例口径与拍板值一致；超区间仍被拒；纯函数判定进 Node 单测。
- [ ] 无头 Chromium 探针截图：下排操作条、两个成卡面板候选版式、全屏层、深色兜底对照逐格通过。
- [ ] `pnpm type` / `pnpm test` / `pnpm lint` 门禁通过；真机全屏层 / 缩放流畅度标「待真机验证」。
- [ ] apkg 导出回归：`raw-svg` 块进 `media_N.svg`，`apkgBackSanitize` 白名单不破。

## 8. 已确认决策（v8）

1. 下排**保留**：复制、朗读、对话成卡、生成图解、重新生成；顶栏会话成卡保留。
2. 下排**置灰隐藏**：多选成卡、一键存为卡片；后续逐层评估是否并入对话成卡定稿。
3. 卡片标题行 ↻（重生成图解）与全屏层 ⟳（重置缩放）**语义不同，两者都留**；复制按钮保留。
4. 候选卡改**大框页面滚动**：正面问题 + 背景信息同区；背面答案 / 教学图解 / 来源纵向排列；取消小框内 3 行滚动。
5. 两个成卡面板底部 composer 均含麦克风录音 + 发送；对话面板补齐，会话面板沿用。
6. **复习卡不加全屏入口**；入库即竖向可滚动。
7. 跨设备：**等比缩放可实现**；宽屏布局重排列二期。
8. **深色模式加浅色底兜底**（已拍板），落在外壳容器背景，不改 SVG 内部颜色。
9. 比例下限**建议 0.35**（高:宽 ≈ 2.86:1），再窄不建议；**数值待 Owner 最终确认**。

## 9. 仍待评估 / 待验证

- 安全过滤是否补离屏越界 / 叠字探针。
- 竖长图放宽后，宽屏留白与横版配套策略（二期重排前置）。
- 老 WebView 全屏层、缩放流畅度、录音 / 播放、后台冻结续流：真机待验证。
- 多选成卡 / 一键存卡置灰后的去向：是否并入对话成卡面板单卡 / 多卡定稿，后续逐层评估。
