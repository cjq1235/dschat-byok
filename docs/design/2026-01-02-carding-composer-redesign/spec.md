# 会话成卡面板 · 指令输入区重设计方案（v3）

> 日期：2026-01-02 · 范围：`SessionCardingPanel`（会话级 AI 对话成卡）UI + AI 成卡 prompt 自包含加固 · 风格：沿用现有 design token，不改交互模型
> v2 修订（Owner 反馈）：① 删除「整理本次对话」按钮——打开面板本身已触发初步成卡；② 发送改为小图标按钮；③ 接入与主聊天一致的麦克风语音输入
> v3 修订（Owner 反馈）：④ 并入 prompt 自包含加固——简单问句必须补足语境/背景/限定条件，`point` 保留知识点名、`draftFront` 负责自包含

## 1. 问题诊断（源码事实）

| # | 问题 | 位置 |
|---|---|---|
| P1 | composer 是**单行 flex**：`取消(busy时)` + `整理本次对话` + `<input>` + `发送` 四件挤一行；390px 手机上输入框实际可用宽度约 130–160px | `SessionCardingPanel.tsx` L1098–1129 |
| P2 | `<input type=text>` **不能换行**，长指令看不全 | 同上 `instructionInput` |
| P3 | 字号 13px、行高约 34px，低于 44px 触控建议；移动端 <16px 还会触发 iOS 聚焦缩放 | `.instructionInput` |
| P4 | Enter=发送 ⇒ 移动端**无法换行** | `onKeyDown` |
| P5 | 「整理本次对话」是冗余入口：打开面板时 `send` 前的引导流程已做初步成卡，用户反馈该按钮没必要 | 同上 L1104–1111 |
| P6 | 无语音输入：长指令手输成本高，与主聊天输入框能力不一致 | — |
| P7 | Modal 固定 `width:380px` 居中弹窗，移动端无底部弹层形态 | `Modal.module.css` |
| P8 | **prompt 缺口**：会话级成卡与回答级 AI 成卡的 system prompt 均无「draftFront 自包含」约束；原文简单问句（省略主语/指代/简称）会被照搬为卡面，脱离对话后无法指向答案。对照：`cardAiComposer` 已有「正面包含必要背景和明确问题」 | `sessionCardingPrompt.ts` SYSTEM_PROMPT、`providerInteractiveComposer.ts` buildInteractivePrompt |

## 2. 设计目标

- 输入区在 360–430px 手机上达到**可舒适打字/说话**的尺寸（≥3 行可视高度、≥16px 字号、≥44px 触控目标）
- composer 与主聊天 `ChatInput` **同构**：多行输入 + 底部功能行（语音 + 发送图标），用户零学习成本
- 保留现有全部功能与文案；删除冗余快捷按钮
- 桌面端不变差：同一套 DOM，CSS 断点切换
- 只动 `SessionCardingPanel` composer 区 + 该 Modal 移动端形态；不动 Modal 基础组件与语音服务

## 3. 方案（v2）

### 3.1 composer 新结构 —— 对齐 ChatInput

```
┌─ composer 卡片（吸底、顶部分隔线）────────────────┐
│ ┌──────────────────────────────────────────┐      │
│ │ 多行 textarea（auto-grow 3→6 行，移动端）  │      │
│ │ font 16px / placeholder 不变               │      │
│ └──────────────────────────────────────────┘      │
│ 🎤 麦克风              [取消·仅busy]   [➤ 发送]   │
└──────────────────────────────────────────────────┘
```

- **textarea**：`<input>` → `<textarea>` auto-grow。移动端 `rows=3` 起、最大 6 行、字号 16px；桌面 `rows=1` 起、最大 4 行、14px。
- **「整理本次对话」按钮删除**：`send('整理本次对话')` 调用与按钮一并移除。快捷指令行整个取消——composer 回到两行结构（输入 + 功能行），比 v1 更省空间。
- **发送图标按钮**：复用 `IconSendOutline16`（ChatInput 同款），圆形/圆角 primary 按钮，`min 40×40px`（移动端视觉 44px 触控热区）；busy 时变为停止/禁用态或隐藏（发送中由「取消」接管中止）。
- **「取消」**：仅 `busy` 时出现，放功能行左侧，outlined sm。
- **换行**：Enter=换行；桌面 Ctrl/Cmd+Enter 发送；移动端按钮发送。

### 3.2 语音输入（复用现有链路）

- 复用 `chatInput/useVoiceInput.ts` + `VoiceButton.tsx`：idle→开始录音（MediaRecorder，需 HTTPS 否则禁用）、recording→计时+光圈再点停止、transcribing→点击取消。
- 转写结果**追加到指令末尾**（`setInstruction(prev => prev + transcript)`，比主聊天的光标插入更简单——成卡指令是单意图长文本，末尾追加足够；若要光标级插入可后续增强）。
- 移动端录音态：`Spectrum` 频谱组件可复用，但 composer 高度有限，**建议只显示 VoiceButton 自带的录音光圈+计时**，不替换 textarea（避免弹层内布局跳动）；此点列为实现时可调。
- 录音中禁用发送与 textarea 编辑（与主聊天 `voice.status==='idle'` 门禁一致）。
- 语音需要 API Key：`ensureApiKey()` 前置，与现有发送路径一致。

### 3.3 Modal 移动端形态

- 该 Modal 传 `className` 覆盖（不改 `Modal.tsx`/`Modal.module.css`）：移动端 `width:100%`、`max-height:92dvh`、底部弹层（overlay 底部对齐 + 顶部圆角 16px），与 SettingsDialog 移动端体验一致。
- `.scroll` 区域 `flex:1; overflow-y:auto`；composer `flex-shrink:0` 吸底常显。
- Modal footer「取消 / 确认入库（N）」保持吸底不变。

### 3.4 断点

| 断点 | composer 布局 |
|---|---|
| <640px（手机） | textarea(3行,16px) + 功能行：左🎤 / 右[取消·busy] [➤] |
| ≥640px | textarea(1–4行,14px) + 同一功能行；整体更紧凑 |

### 3.5 prompt 自包含加固（v3，并入本次范围）

现状核对（v3.1 补充）：`cardAiComposer` 原已有「正面包含必要背景和明确问题」，Owner 要求同标准加固 → 已改为显式自包含条款；`sessionCardingPrompt` 与 `buildInteractivePrompt` 补齐。三处 system 各加一行：

- `web/src/learning/services/sessionCardingPrompt.ts` SYSTEM_PROMPT 增加：
  > `卡片自包含要求：draftFront 必须能脱离对话独立成立——遇到省略主语/指代/前文简称的简单问句，结合 transcript 补足语境、背景与限定条件再写正面；point 只保留知识点名，不承担展开职责。`

- `web/src/learning/storage/providerInteractiveComposer.ts` `buildInteractivePrompt` system 增加：
  > `卡片自包含要求：draftFront 必须能脱离对话独立成立——对话中的简单问句（省略主语/指代/简称）结合 priorContext 与 replyContent 补足语境与背景；point 保留知识点名。`

- `web/src/learning/services/cardAiComposer.ts` system 第 2 行改写（自动/半自动成卡共用此 prompt）：
  > `只依据输入整理一张自包含问答卡：front 必须能脱离对话独立成立——遇到省略主语/指代/前文简称的简单问句，结合 question、priorContext 与 webSources 补足语境、背景与限定条件再写正面；背面压缩为准确答案，不补充无依据事实，不声称读取了未提供的网页全文。`
  （✅ 已落地）

约束：session system prompt 现 1590 字符、上限 2000（`sessionCardingOps.test.ts` 断言），各行 ~80 字符仍满足；不改解析/存储/预算逻辑。

## 4. 视觉规范（沿用现有 token）

- 颜色/圆角/字号全部用 `var(--dsw-*)` 现有 token
- 触控目标 ≥44px（移动端）；发送图标按钮与 ChatInput `sendButton` 视觉对齐
- VoiceButton 原样复用（含 tooltip、disabled 态、录音光圈动画）
- textarea focus 态沿用 `.instructionInput` 现有 border 色

## 5. 代码改动面（预估，待审核后实施）

- `SessionCardingPanel.tsx`：composer JSX 重构（删快捷按钮、input→textarea、加 VoiceButton+发送图标）；新增 `useVoiceInput` 接线；`send()`/`cancelInflight` 逻辑不变
- `SessionCardingPanel.module.css`：composer/composerMobile 样式 + 断点
- `learning/services/sessionCardingPrompt.ts`：SYSTEM_PROMPT 加一行自包含约束（§3.5）
- `learning/storage/providerInteractiveComposer.ts`：system 文案加一行自包含约束（§3.5）
- `learning/services/cardAiComposer.ts`：system 自包含条款显式化（§3.5，✅ 已改）
- 复用：`chatInput/useVoiceInput.ts`、`chatInput/VoiceButton.tsx`、`chatInput/Spectrum.tsx`（可选）、`base/icons.tsx` 的 `IconSendOutline16`
- `i18n`：复用 `voiceInput*`、`send`、`sessionCardingCancel` 等现有 key，预计 0–1 个新 key
- **不改**：`sessionCardingOps.ts`、成卡服务、确认/回滚逻辑、`Modal.tsx`、主聊天 ChatInput

## 6. 验收清单

- [ ] 390×844：指令框 ≥3 行可视、16px 字号、🎤/发送触控 ≥44px
- [ ] 长指令可换行、auto-grow 至 6 行封顶、超出内部滚动
- [ ] 语音：点麦克风→录音光圈+计时→停止→转写追加到指令框；转写中点按钮可取消；非 HTTPS 禁用
- [ ] busy 时「取消」可见可中止在途请求；发送中不可重复提交
- [ ] 「整理本次对话」按钮及相关 i18n key 清理（`sessionCardingQuickOrganize` 若无其他引用则移除）
- [ ] 桌面端布局不回退
- [ ] prompt：`buildSessionCardingPrompt` / `buildInteractivePrompt` 的 system 含自包含条款，且 `system.length <= 2000` 断言仍过
- [ ] 真实模型抽查（可选，标注证据等级）：简单问句「它为什么失败？」类输入产出的 `draftFront` 携带语境、不再是裸指代
- [ ] `pnpm type` / `pnpm test` / `pnpm lint` 门禁通过
- [ ] 无头 Chromium 冒烟：打开成卡面板→输入→发送→候选区更新

## 7. 已确认决策（v3）

1. ~~chips 行~~ → **取消**：删「整理本次对话」，composer 只留输入+功能行
2. ~~发送按钮~~ → **小图标**（IconSendOutline16 同款）
3. ~~语音~~ → **接入与主聊天一致的麦克风录入**（useVoiceInput + VoiceButton）
4. prompt 自包含加固 → **并入本次范围**，覆盖全部三条 AI 成卡链路（会话级 / 回答级 interactive / 单卡 auto·semi-auto 共用 cardAiComposer）；措辞按建议：知识点名与正面职责分离，`draftFront`/`front` 负责自包含展开（§3.5；cardAiComposer 已落地，其余两处待实施）
5. 移动端 Modal 底部弹层：**待确认**（建议沿用，若不需要可保持居中卡片只放大 composer）
