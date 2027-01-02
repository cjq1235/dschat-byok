# P4 功能完整性矩阵

> 初次盘点：2026-12-25；学习域增补：2026-12-27。对象：`web/` 当前实现（路线 A 复用 chat-demo 基线 + 分层收口）。
> 第 1–8 节保留 P4 基线口径，其中早期“真机待验”是当时的证据状态；最新真机结论以 `docs/handoff.md` 和 `docs/device-test-plan.md` 为准。第 9 节单列记忆卡片 / 学习域的实现与证据等级，不把局部真机结果外推为全应用通过。

## 0. 状态口径与图例

| 列 | 含义 |
|---|---|
| 界面存在 | UI 入口/控件存在，且已接线到领域层（非孤立组件） |
| 事件已处理 | 协议事件 / 领域规则归一、编排逻辑已在源码实现 |
| 服务端已支持 | 对应 DeepSeek 线上 API 能力在协议类型/请求字段中有声明（以 `services/api/types.ts`、`store.ts` 请求构造为准） |
| 端到端验证 | 沙箱 Chromium 内真实链路已跑通并无 pageerror/console error；真机场景一律标待验 |

取值：✅ 是 / ⚠️ 部分或受限 / ❌ 未接入 / — 不适用（纯本地功能，无对端服务）。

> 本轮方法：先 `diff -rq` 比对基线 `chat-demo/src` 与 `web/src`，确认基线文件无缺失（仅 P1 新增的适配层/端口/编排模块，无产品文件被删）；再逐模块读源码核对接线。结论：**基线既有功能在当前实现中全部保留，未发现因收口导致的功能缺失回归**；下列 ⚠️/❌ 均为基线原本如此的裁剪、沙箱不可验证项，或已登记技术债/待拍板项。

## 1. 会话管理

| 功能 | 界面存在 | 事件已处理 | 服务端已支持 | 端到端验证 | 接线位置 / 限制说明 |
|---|---|---|---|---|---|
| 新建会话 | ✅ | ✅ | — | ✅ | `newChat()`（`services/chat/store.ts`）；侧栏「开启新对话」、移动端头部、折叠侧栏入口（`sider/Sider.tsx`、`session/MobileHeader.tsx`、`sider/CollapsedSider.tsx`）。L2 首页空态与对话页走通 |
| 切换会话 | ✅ | ✅ | — | ⚠️ | `selectSession()`（`store.ts`）；`sider/SessionItem.tsx` 点击切换，并发读取合并、切换后不被旧请求切回。探针内仅单会话，多会话切换未在无头环境复现 |
| 重命名 | ✅ | ✅ | — | ❎ | `renameSession()`（`store.ts`）；`SessionItem.tsx` 就地编辑。探针未走改名路径 |
| 删除会话 | ✅ | ✅ | — | ❎ | `removeSession()`（`store.ts`）；`Sider.tsx` 删除确认；本地原件仅在无其他引用时清理，远端文件不删（基线取舍）。探针未走删除路径 |
| 草稿（未发送文本/附件） | ✅ | ✅ | — | ❎ | `services/chat/drafts.ts`：草稿**文本**经 KvPort 按会话键持久化，刷新/重启惰性恢复；附件 `File` 对象不持久化（重启后需重选）。刷新恢复路径未在无头探针端到端触发 |
| 自动标题 | ✅ | ✅ | ✅ | ❎ | 新会话携带 `title: { enabled: true }`，`message_delta.title` 事件在 `store.ts` 回流时写入；手动改名后取消本轮标题写入。探针未断言标题事件 |
| 历史导入（ZIP） | ✅ | ✅ | — | ❎ | `backup.ts` `importHistory()` → `history/importArchive.ts`（格式/版本校验 + 暂存原子替换）；设置「数据管理」入口。探针未走导入路径 |
| 历史导出（ZIP） | ✅ | ✅ | — | ❎ | `backup.ts` `exportHistory()` → `history/exportArchive.ts`；导出不含 API Key 与非图片附件原件（基线边界）。探针未走导出路径 |
| 清空全部会话 | ✅ | ✅ | — | ❎ | `backup.ts` `clearHistory()` → `replaceHistory()` 空暂存；设置二次确认。探针未走清空路径；保留 API Key 与其他设置 |
| 调试诊断面板 | ✅ | ✅ | — | ⚠️ | `diagnostics/collector.ts` 脱敏采集错误/未捕获拒绝/请求 origin+pathname；`DebugPanel` 默认关闭、设置内开启，可一键复制。采集/脱敏经 Node 单测；错误边界兜底经 `work/error-boundary-check.mjs` 真实 Chromium 压测；真机回传链路待验（TD-019） |

## 2. 消息操作

| 功能 | 界面存在 | 事件已处理 | 服务端已支持 | 端到端验证 | 接线位置 / 限制说明 |
|---|---|---|---|---|---|
| 编辑提问 | ✅ | ✅ | — | ❎ | `editMessage()`（`store.ts`）；`messages/UserMessage.tsx` 编辑入口；新增同父版本，旧回答与后续对话可切回 |
| 重新生成 | ✅ | ✅ | — | ❎ | `regenerateReply()`（`store.ts`）；`messages/AssistantMessage.tsx` 刷新按钮；在原问题下新增版本，不覆盖旧回答 |
| 停止生成 | ✅ | ✅ | — | ❎ | `stopReply()`（`store.ts`）→ `AbortController.abort()`；`chatInput/ChatInput.tsx` 流式中显示停止按钮；中止后回复按 `stopped` 收尾 |
| 继续生成 | ✅ | ✅ | — | ❎ | `continueReply()`（`store.ts`）；`canContinueReply()`（`reply.ts`）判定仅 `stopped` 或 `done + max_tokens` 可续写，含工具调用/模板/拒绝的回复不可续写；按钮仅末条可用时显示 |
| 分支（版本切换） | ✅ | ✅ | — | ❎ | `appendBranch`/`selectVersion`（`chat/branches.ts`）；`messages/BranchSwitcher.tsx`、`MessageList.tsx`；历史只保留选中版本链，全部分支留存于本地 |

## 3. 内容渲染

| 功能 | 界面存在 | 事件已处理 | 服务端已支持 | 端到端验证 | 接线位置 / 限制说明 |
|---|---|---|---|---|---|
| Markdown | ✅ | ✅ | — | ✅ | `components/markdown/Markdown.tsx`、`MarkdownAstRenderer.tsx`（mdast，GFM 表格/列表/任务项/引用/加粗等）；对话页探针回流文本正常成段显示 |
| 代码高亮 | ✅ | ✅ | — | ❎ | `services/markdown/highlight.ts`（Prism，常用语言懒加载，未登记语言按纯文本）；`markdown/CodeBlock.tsx`。探针回复未含代码块 |
| KaTeX 公式 | ✅ | ✅ | — | ❎ | `services/markdown/katex.ts`、`markdown/MathFormula.tsx`（行内/块级）。探针回复未含公式 |
| Mermaid 图表 | ✅ | ✅ | — | ❎ | `services/markdown/mermaid.ts`（串行渲染、strict 安全等级、图片标签转义）、`markdown/MermaidDiagram.tsx`。探针回复未含图表 |
| 正文图片渲染 | ⚠️ | ✅ | — | ❎ | 正文 Markdown 图片在 `markdown/Link.tsx` `ImageAsLink` **只渲染为指向图片地址的链接文字**（基线行为，不内嵌 `<img>`）；附件图片见 §6 附件预览。是否内嵌渲染属基线取舍，本轮不改动 |

## 4. 联网能力

| 功能 | 界面存在 | 事件已处理 | 服务端已支持 | 端到端验证 | 接线位置 / 限制说明 |
|---|---|---|---|---|---|
| 智能搜索开关 | ✅ | ✅ | ✅ | ⚠️ | `setSearch()`（`settings.ts`）；`ChatInput.tsx` 地球图标开关；开关仅控制是否声明 `deepseek_web_search`，`deepseek_read_url` 始终声明（`store.ts` `serverTools`）。`tools=false` 通道（OpenAI 兼容线）下开关禁用并提示切回 Anthropic；请求侧能力不足时工具列表裁空。L3 注入 `search=true`，但本轮模型未回源 |
| 文字搜索 / 深度搜索 | ✅ | ✅ | ✅ | ❎ | `kind: search / deep_search` 在 `parseEvent.ts` 校验、`view.ts` 归并（普通搜索聚合、深度搜索按相邻同类合并）；`ReplyArea.tsx` 搜索行展示查询与结果。本轮未回源，面板/角标不可达 |
| 图搜 / 深度图搜 | ✅ | ✅ | ✅ | ❎ | `kind: image_search / deep_image_search` 事件已校验与归并（`parseEvent.ts`、`view.ts`）；图搜召回的 `image_url` 透传到来源卡片并出缩略图（懒加载、`no-referrer`、不内嵌追踪像素，TD-002）；缩略图加载失败回退，未在无头探针触发真实图搜回源 |
| 来源卡片 | ✅ | ✅ | ✅ | ❎ | `components/search/SourceCard.tsx`、`SearchPanel.tsx`；`view.ts` `SourceRegistry` 同 URL 去重、按首次出现编号。本轮未挂载 |
| 引用角标 | ✅ | ✅ | ✅ | ❎ | `citations_delta` 归并（`reply.ts`）、`[citation:N]` 注入（`view.ts` `joinTextBlocks`）、`CitationLink.tsx` 悬停预览 + 新标签打开。本轮探针角标计数为 0（模型未回源，非缺陷） |

> 说明：本轮 L3 两轮真实模型对话均未触发联网回源（角标 0、来源卡片 0），因此搜索/来源链路的 UI 仅由源码接线与既有单元用例佐证，端到端挂载留待真机或回源场景复核。

## 5. 网页读取（deepseek_read_url）

| 功能 | 界面存在 | 事件已处理 | 服务端已支持 | 端到端验证 | 接线位置 / 限制说明 |
|---|---|---|---|---|---|
| 读链接工具常开 | — | ✅ | ✅ | ❎ | 请求 `tools` 恒含 `deepseek_read_url`（`store.ts` `serverTools`），不受搜索开关影响 |
| 打开链接（open_page） | ✅ | ✅ | ✅ | ❎ | `action: open_page` 在 `parseEvent.ts` 校验、`view.ts` `OpenStep` 归并；`ReplyArea.tsx` `OpenRow` 展示最多 5 个页面 + 「查看全部」 |
| 页内查找（find_in_page） | ✅ | ✅ | ✅ | ❎ | `action: find_in_page` 校验、`view.ts` `FindStep` 归并；`ReplyArea.tsx` `FindRow` 展示关键词标签与失败态 |
| 上下文延续（read_link 回传） | — | ✅ | ✅ | ❎ | `reply.ts` `toAssistantParam`：历史轮次仅保留 `read_link` 工具块与结果，成功时原样保留 `signature`，供服务端解密恢复网页上下文；缺签名的调用与结果不回传 |

## 6. 多模态

| 功能 | 界面存在 | 事件已处理 | 服务端已支持 | 端到端验证 | 接线位置 / 限制说明 |
|---|---|---|---|---|---|
| 图片附件上传 | ✅ | ✅ | ✅ | ❎ | `services/attachments.ts`（白名单扩展名/大小/数量校验、并发上传、失败归因与重试）；`chatInput/ChatInput.tsx` 文件选择、粘贴、拖拽；`DraftAttachments.tsx`。`files=false` 通道（OpenAI 兼容线）下附件入口禁用，`addDraftFiles`/`retryDraftAttachment`/补传路径在服务层短路，不发起 Files 请求（M1 门禁）。探针未带附件 |
| 文档附件上传 | ✅ | ✅ | ✅ | ❎ | 同上；PDF/Word/PPT 走 `rich_layout_recognition`，其余文档走 `user_data`（`attachments.ts` `getUploadPurpose`）。`files=false` 通道同样门禁。探针未带附件 |
| 附件预览 | ✅ | ✅ | — | ❎ | `components/files/FileCard.tsx`、`messages/MessageFile.tsx`、`files/useFileView.ts`：图片缩略图（SVG 转 dataURL 隔离）、文件卡片；PDF/图片新标签打开，其余下载。探针未走预览 |
| ASR 录音转写 | ✅ | ✅ | ✅ | ❎（真机待验） | `speech/recorder.ts`（MediaRecorder）、`speech/asr.ts` 适配编排、`api/speech.ts` `/v1/tools/asr`；`chatInput/VoiceButton.tsx`、`useVoiceInput.ts`。录音/麦克风能力仅真机 WebView 可点验（TD-004） |
| TTS 朗读 | ✅ | ✅ | ✅ | ❎（真机待验） | `speech/readAloud.ts`（AudioContext 排程播放）、`speech/tts.ts` 适配、`api/speech.ts` `/v1/tools/tts`（裸 PCM 24kHz）；`messages/ReadAloudButton.tsx`。音频播放差异真机待验（TD-004/TD-012） |
| 音色切换 | ✅ | ✅ | ✅ | ❎ | `setTtsVoice()`（`settings.ts`），stella（海星/女声）/ tide（暗潮/男声）；设置「通用设置」下拉。真机播放待验 |
| 录音频谱 | ✅ | — | — | ❎（真机待验） | `chatInput/Spectrum.tsx`：录音中移动端以频谱替代输入框，`AnalyserNode` 对数分频段；仅录音态移动端显示 |

## 7. 设置与数据

| 功能 | 界面存在 | 事件已处理 | 服务端已支持 | 端到端验证 | 接线位置 / 限制说明 |
|---|---|---|---|---|---|
| API Key 校验保存 | ✅ | ✅ | ✅ | ⚠️ | `settings/apiKey.ts` `verifyAndSaveApiKey()`：先 `GET /models` 校验通过再 `setApiKey()` 落盘；`useApiKeyForm.ts` 错误分类透传；`ApiKeyField.tsx` 掩码 + 编辑态。探针直接向 localStorage 注入 Key，未触发 `/models` 校验路径 |
| API 通道选择 | ✅ | ✅ | — | ⚠️ | `settings.ts` `provider` + `setProvider()`；设置「API 通道」官方 Anthropic 兼容（默认）/ OpenAI 兼容。通道由用户显式切换，两通道 Key/端点/模型/额外头隔离存储，不自动换道、不自动换 Key、不跨通道重试（ADR-005 决策 4）。通道切换未在无头探针点验 |
| 分通道模型选择 | ✅ | ✅ | ✅ | ⚠️ | `setChannelModel()`；模型预设下拉，Anthropic/OpenAI 两通道各自预设。默认 `deepseek-flash`；OpenAI 线实测 `/v1/models` 返回 `deepseek-flash`、`deepseek-v4-pro`，不存在 `deepseek-chat`/`deepseek-reasoner`（未预填不存在模型名）。自定义模型名自由输入留后续 |
| 系统提示配置化 | ✅ | ✅ | — | ⚠️ | `setSystemPrompt()`；设置「系统提示」可编辑、可「恢复默认」；默认值保持现值（`该助手为DeepSeek，由深度求索公司创造。`），未因配置化悄悄改动 |
| 审核等级配置化 | ⚠️ | ✅ | — | ⚠️ | `setSafetyLevel()`；下拉当前仅 `high` 单项接线（TD-010 部分闭环），其余等级留后续 |
| 分通道接口地址 / 额外请求头 | ✅ | ✅ | — | ⚠️ | `setChannelBaseUrl()`/`setChannelHeaders()`；端点与 KV 额外请求头按通道隔离读写；OpenAI 线默认 `https://api.deepseek.com`。自定义 anthropic baseUrl 下 Files 上传端点跟随留后续 |
| 深度思考开关 | ✅ | ✅ | ✅ | ⚠️ | `setThinking()`；`ChatInput.tsx` 开关；请求体 `thinking.type`。L2/L4 首页可见控件 |
| 思考/搜索开关持久化 | ✅ | ✅ | — | ✅ | `settings.ts` 经 `KvPort`（`localKv.ts`）localStorage 读写；浏览器私有存储，卸载清除 |
| 主题 | ✅ | ✅ | — | ✅ | `setThemePreference()`（浅色/深色/跟随系统）；`app/theme.ts`；设置页三选块（L4 截图可见） |
| 语言 | ✅ | ✅ | — | ✅ | `setLocale()`（zh-CN / en-US）；`i18n/`；设置下拉。浏览器语言决定默认地区模式 |
| 位置 | ✅ | ✅ | — | ❎ | `setLocation()` + `services/location.ts` 校验（省/市/地区编码）；设置选择器。探针未操作 |
| localStorage 持久化（设置/Key/开关） | ✅ | ✅ | — | ✅ | `storage/localKv.ts`（KvPort 浏览器实现），隐私模式/禁用时静默退化为内存态；与基线一致 |
| IndexedDB 持久化（会话/消息/附件原件） | ✅ | ✅ | — | ❎ | `storage/indexedDbSession.ts`（SessionPort 浏览器实现，委托 `storage/appDb.ts` idb）；会话列表与详情探针可读取显示，附件原件读写未在无头环境复现 |
| ZIP 备份 / 恢复 | ✅ | ✅ | — | ❎ | 同 §1 导入导出；串行队列防交错（`backup.ts`）。探针未走备份/恢复 |

## 8. 本轮缺口清单与处置结论

### 8.1 本轮发现并处置
- **无产品缺陷需要修复**：`diff -rq` 比对基线，基线源码文件无缺失；P1 收口涉及的改动（错误对象下沉、存储端口、TTS/ASR 编排、可见性适配）经逐项 diff 确认为纯分层收口，未改变对外行为。
- **新增纯函数单测（L1）**：补 `web/test/view.test.ts` 4 例，锁定此前未覆盖的 `view.ts` 来源归并规则——同 URL 去重与编号、正文引用角标映射、非 http/https 链接不登记、深度搜索/图搜种类归类。本轮未改动业务规则，未为对齐新增产品功能。

### 8.2 保持未改的基线裁剪 / 已知边界（见 tech-debt）
| 项 | 状态 | 出处 |
|---|---|---|
| 图搜结果 `image_url` 展示缩略图 | 增量 B 已落地（懒加载 / no-referrer / 无追踪像素）；真机图片加载待验 | TD-002 |
| 搜索结果 `encrypted_content` 为服务端密文，前端不解 | 设计如此 | TD-007 |
| 草稿文本持久化、附件不持久化 | 增量 B 已落地：文本 KvPort 留存，附件 File 重启后需重选 | 见 §1 草稿 |
| 正文 Markdown 图片以链接呈现，不内嵌 | 基线行为 | 见 §3 正文图片 |
| 模型/系统提示/审核等级配置化 | **部分闭环**：通道、分通道模型、系统提示、端点、额外请求头已入设置；审核等级仅 `high` 接线，多档与自定义模型名留后续 | TD-010 |
| 第三方 LICENSE 聚合随包 | 增量 B 已落地：`dist/licenses/` + NOTICE/清单，带入 APK | TD-009 |
| 探针响应片段留存、rAF 调度端口、草稿持久化 | 增量 B 已闭环（TD-015 / TD-011 / TD-017）；动态拼接模块名边界仍为已知边界 | TD-016 |

### 8.3 沙箱不可替代、待真机点验（未宣称通过）
- Android WebView 内 fetch / ReadableStream / 录音 / 音频播放差异（TD-004）。
- 后台冻结、后台 SSE 续流与切回前台是否补齐（TD-004a）。
- `file://` 与 WebView 自定义 origin 下 CORS、本地存储放行（TD-003）。
- 模拟器/真机安装启动（本机无 `/dev/kvm`、无 emulator，TD-013）。

### 8.4 已定稿（ADR-005，adr005-review APPROVE）与增量 A 落地状态
- **已定稿**：路线 A（复用 chat-demo 基线，B 存档备选）；Android APK 为主、同产物支持浏览器，不做原生桌面/iOS 壳；产品名 DeepChat / 包名 `com.selfdeep.chat`（debug `com.selfdeep.chat.debug`）；Anthropic 兼容线默认，可选 OpenAI 兼容 Provider；保留 ASR/TTS/附件/历史 ZIP，图搜图片墙条件性补做，正文 Markdown 图片维持链接。
- **增量 A 已落地**：壳身份替换（DeepChat / `com.selfdeep.chat`，返工后 versionCode 3 / `0.2.1`）；Provider 端口抽象与可选 OpenAI 兼容线（显式切换、凭据隔离、能力声明）；设置配置化（通道、模型、系统提示、端点、额外请求头；审核等级仅 high 接线）。
- **增量 B 已落地（沙箱内）**：图搜图片墙（TD-002）、LICENSE 聚合（TD-009）、SchedulerPort（TD-011）、探针脱敏片段留存（TD-015）、草稿文本持久化（TD-017）；真机验收方案固化于 `docs/device-test-plan.md`。
- **仍待闭环（真机 / 后续）**：审核等级多档、OpenAI 线工具执行、自定义模型名自由输入；真机/WebView fetch/流/存储与后台续流、`file://`/自定义 origin、安装启动（TD-003/004/004a/013）。沙箱 Chromium 与真实模型探针结果不顶替真机通过。

## 9. 记忆卡片 / 学习域（2026-12-27 增补）

| 能力 | 当前实现 | 已有证据 | 未覆盖或已知边界 |
|---|---|---|---|
| 手动成卡 | 保留原始问答，不调用 AI；支持单条 / 多选与独立卡 / 连续组 | 服务与端口单测；AI R1 真机手动独立卡保留原文和 3 个本地 fixture HTTPS 来源 | fixture 来源不等于真实联网搜索或 URL 抓取 |
| 半自动 AI 成卡 | 当前 Provider 整理自包含 QA，先写 `candidate`，确认后同 ID 转正式卡 | AI composer / 聊天结果单测；真实回复、候选生成与确认经 ADB + CDP 核对 | 真机 AI 失败零写入、显式重试及半自动+A 尚未执行 |
| 自动 AI 成卡 | 当前 Provider 整理后直接写 `new` 正式卡，不自动跨通道或重试 | 自动化测试；AI R1 真机生成 1 张正式卡及 mode A `building` 连续组 | 自动+B、封组和整组复习未执行 |
| AI 输入与来源 | 原始问答、最近两轮可见上下文和本地 HTTP(S) 来源归一；排除密文、签名、thinking 与工具错误载荷 | `cardEvidence` / `cardAiComposer` 纯函数与适配器测试 | 真实 Web 搜索 / read_url 到 AI 成卡的端到端组合未执行 |
| 软删与幂等 | 软删候选只允许显式手动保存恢复，保留 ID、卡组、调度、来源和幂等身份；两套端口候选过滤一致 | 内存 / IndexedDB 端口与聊天结果回归测试 | 完整真机软删恢复组合未在本轮展开 |
| 复习与管理 | 候选编辑、复习队列、连续组 / 独立卡、回收站、工作区问答已接线 | 既有沙箱 / 无头与集中交互真机证据 | 候选计入 active 组卡导致整组失败、默认独立卡 easy 间隔为 0 的疑点已实跑确认但未修复（TD-030 / TD-031） |
| 导出与 Anki | JSON / Markdown / Anki CSV；CSV 为 UTF-8、逗号分隔、无表头、Front/Back/Tags，导出旁有导入帮助 | 三种格式真机落盘；AI R1 在 AnkiDroid 找到并导入 4/4，核对正反面与 Tags | 真机特殊字符转义、Anki 原生挖空和 Markdown 渲染未覆盖 |
| 持久化与归档 | 卡片、卡组、工作区、问答进入 IndexedDB v12；ZIP v4 学习区段与跨域事务已接线 | Node、真实 IndexedDB 无头升级 / 回滚探针及本轮真机局部读写 | 真机旧库升级、完整 v4 ZIP 往返与事务恢复仍需独立验收 |
