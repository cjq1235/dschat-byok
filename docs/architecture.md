# 架构说明（自用 DeepSeek 聊天 App）

> 状态：本文描述当前组件职责、拓扑、请求链路与持久化；学习域 AI 成卡见 §2.2.1。真机证据按场景记录在 `docs/handoff.md` 与 `docs/device-test-plan.md`，局部通过不代表全应用 P0 完成；接口明细以 chat-demo 基线与官方 API 文档为准。

## 1. 总体拓扑
```text
┌─────────────────────────────────────────────────────────────┐
│ 自用设备（浏览器 / 安卓 APK, WebView 薄壳）                    │
│                                                               │
│  ┌───────────────────────────────────────────────────────┐  │
│  │ 前端静态产物 web/（会话/消息/输入/搜索面板/设置/语音）   │  │
│  │  ├─ 展示层 components：界面与交互                       │  │
│  │  ├─ 领域层 services/chat：会话、分支、本地库、草稿、附件 │  │
│  │  └─ 协议层 services/api：client、SSE、事件归一、类型     │  │
│  └───────────────────────────┬───────────────────────────┘  │
│  ┌───────────────────────────▼───────────────────────────┐  │
│  │ 安卓壳 shell-android（仅 WebView 容器/生命周期/返回键） │  │
│  └───────────────────────────┬───────────────────────────┘  │
└──────────────────────────────┼──────────────────────────────┘
                               │ HTTPS + SSE（浏览器直连，BYOK）
              ┌─────────────────▼──────────────────┐
              │ DeepSeek API（线上服务，非本工程）  │
              │ 模型对话 / web_search / read_url / │
              │ Files / ASR / TTS                  │
              └───────────────────────────────────┘
```

## 2. 分层职责
单向依赖：展示层 → 领域层 → 协议层；领域层只依赖存储端口接口，浏览器副作用收口到适配层。

### 2.1 展示层（components / app）
- 目录：`components/**`（base / chatInput / files / markdown / messages / search / session / settings / sider）、`app/**`（App、viewport、theme）。
- 职责：会话侧栏、消息列表、输入框、来源面板、设置弹窗、Markdown/公式/图表渲染与交互；只组合领域层能力与渲染，不自行拼 URL、解析 SSE、直连底层 HTTP。
- 展示层可持有本组件自身的 DOM 事件（滚动、拖拽、悬浮等）；跨层副作用（录音、播放、持久化事件）经领域/适配层触发。
- 展示层已知交互怪癖（多为 WebKit/Safari/iOS 实测约束，改动前先读）：
  - 输入框移动端不自动聚焦（避免一打开就弹出键盘）；首次点击手动 `focus({ preventScroll: true })`，避免 Safari 把整页滚到输入框位置（`chatInput/ChatInput.tsx`）。
  - 历史导入期间会话 ID 不变，不能靠组件卸载取消语音；改为订阅 `importingHistory` 起始沿触发 `voice.cancel()`，同时覆盖快速完成的导入（同文件）。
  - 锚定浮层（`components/base/anchored.ts`）打开期间需跟踪浮层/触发元素尺寸变化、窗口尺寸变化与任意滚动容器滚动，等价 @floating-ui `autoUpdate`；测量在绘制前同步完成，位置无实际变化时不更新状态、避免多余渲染。
  - 附件失败展示规则：`uploadFileStatusFailed` 只显示「上传失败」，具体原因另行展示——输入框内可重试时原因在重试图标下方、不可重试时贴底（`DraftAttachments.tsx`）；消息里图片上传中垫本地原件缩略图 + loading 蒙层（原件已在 IndexedDB），失败可重试 = 缩略图 + 红色描边 + 蒙层重试图标 + 底部原因，不可重试 = 缩略图 + 底部渐变原因（`MessageFile.tsx`）；文件走 `FileCard`，不可重试（过大/格式不支持）保留文件图标与红色删除按钮，输入框内失败描边标红，消息内不可重试文件保留普通边框与状态说明（`FileCard.tsx`）。
  - 「清空全部会话」始终保留学习工作区卡与复习进度；普通聊天衍生卡按 `includeChatCards` 勾选软删（`SettingsDialog.tsx` → `chat/backup.ts`）。

### 2.2 领域层（services/chat、services 下纯规则与编排）
| 模块 | 职责 | 纯/编排 |
|---|---|---|
| `chat/reply.ts` | 流式事件合并到回复、结束收尾、续写判定、上下文轮次、请求消息组装 | 纯函数 |
| `chat/branches.ts` | 消息树归一、当前分支可见消息、挂分支、切版本、版本分组 | 纯函数 |
| `chat/types.ts` | 会话/消息/附件类型定义 | 类型 |
| `chat/describe.ts` | 会话标题生成规则 | 纯函数 |
| `chat/drafts.ts` | 草稿暂存（KV 读写经调用方注入） | 纯规则 + 编排 |
| `chat/latestReminder.ts` | 最新提醒快照取值 | 纯函数 |
| `chat/sessionGroups.ts` | 会话按时间分组 | 纯函数 |
| `chat/view.ts` | 视图模型派生：步骤归并、来源登记去重编号、角标映射、思考用时 | 纯函数 |
| `chat/store.ts` | 会话生命周期动作薄入口（init/replaceHistory/CRUD/SVG/版本选择）；出站编排 re-export 自 replyFlow | 编排（依赖端口） |
| `chat/sessionRuntime.ts` | zustand 状态 + 会话缓存/LRU/持久化调度/删除跟踪共享内部状态（`runtime` 对象 + 显式导出集合） | 编排（依赖端口） |
| `chat/replyFlow.ts` | 出站回复编排：send/regenerate/edit/continue/retry → 附件补传 → streamReply 流式消费与收尾 | 编排（依赖端口） |
| `chat/backup.ts` | 导入/导出/清空串行队列 | 编排 |
| `chat/history/**` | 归档格式类型、schema 校验、本地模型互转、条目路径（ZIP 编解码在 `utils/zip{Reader,Writer}.ts`） | 纯函数 |
| `attachments.ts` | 附件选择/校验/上传编排与失败归因 | 编排（协议层归因规则） |
| `settings.ts` / `settings/apiKey.ts` | 本机设置状态与「校验 Key 通过后再保存」编排；KV 读写经端口 | 编排 |
| `location.ts` / `locationData.ts` | 地区/省市编码校验与数据表 | 纯函数 |
| `uploadExts.ts` | 允许上传的扩展名表 | 纯数据 |
| `storage/ports.ts` / `storage/memory.ts` | 存储端口接口与内存夹具（Node 单测复用） | 纯接口/夹具 |

### 2.2.1 学习域与 AI 成卡（learning）
- `learning/ports/cardPort.ts`：卡片、候选、连续组、工作区、来源与存储端口契约；聊天卡和学习卡使用不同来源锚点与幂等键空间。
- `learning/services/cardService.ts`：手动 / 半自动 / 自动成卡、候选确认、软删恢复、复习和导出编排（工厂编排）；回合契约与快照提取纯函数在 `cardRound.ts`。手动路径保留原文且不调用 AI；半自动先写候选，自动直接写正式卡。
- `learning/services/cardEvidence.ts`：从原始回复块归一化问答、引用、搜索与 read_url 来源，只保留 HTTP(S)；签名、密文、thinking 和工具错误载荷不进入 AI 输入。
- `learning/services/cardAiComposer.ts`：AI 成卡端口、受限提示词和完整 JSON 输出解析；不依赖具体 Provider，不直接发网络。
- `learning/storage/providerCardAiComposer.ts`：生产适配器，复用 `services/providers` 的活动通道与模型，负责 30 秒超时和错误归一；禁止跨 Provider 回退与自动重试。
- `learning/storage/serviceRoot.ts`：唯一组合根（原 `root.ts` 已并入），持有共享 `CardPort` 单例并向同一个 `CardService` / SessionCardingService 注入端口与 Provider 适配器；UI 和聊天生命周期只经此入口取服务，测试可替换端口。
- 成卡门槛（`learning/services/cardEligibility.ts`，对照方案 §6.1 明细表）：`done` 且正文非空、非 refusal、非纯模板、含可教学内容时 auto / semi-auto / manual 均可成卡；`stopped` 且有正文仅 manual 可成卡（用户明知未完成），auto / 候选不收；`error` / `pending` / `streaming` / `refusal` / 仅工具块 / 纯模板 / 空正文任何方式都不可成卡。
- 连续组状态机（`learning/services/groupMachine.ts`，ADR-008 决策 6 / ADR-010）：模式 A 一轮内任一 active 卡 again / hard / 未答 → 整组 failed，全部 ≥ good 才 passed；失败整组重排置顶，禁止单卡悄悄推进；孤儿 / 缺失 / 暂停 / 软删卡排除出计数，缺卡（missingIds 非空）时即使全好也不允许自动 passed，非法状态迁移返回 false、调用方不得落库；96h 为组归属硬边界（ADR-010 决策 1）。

依赖方向为：展示层 / 聊天生命周期 → 学习组合根 → 学习服务 → `CardPort` / `CardAiComposer` 端口。仅 storage / composition-root 适配侧可以连接 `services/providers`；学习纯规则不得反向依赖 Provider、组件或浏览器存储。AI 失败零写入，只允许用户显式重试；AI 重写不改变原始来源哈希与幂等身份。

域间边界（2026-01-02 耦合重构 Phase 0 后由 `structure.test.ts` 机械固化）：`learning/**` 不得 import `services/chat/**`（方向仅允许 chat→learning 集成点）；展示层（`components/`、`app/`）不得 import `learning/storage/**`，组合根 `learning/storage/serviceRoot.ts` 除外；学习规则层对 `services/providers|settings|storage` 的运行时边仅允许 type-only（`KvPort` 等端口类型）。

### 2.2.2 会话领域规则要点（自源码注释迁入）

- 流式归集（`chat/reply.ts` `applyEvent`）：只追加可识别内容块，按本次请求临时索引映射处理增量；跳过的块不占位；续写直接追加到已有内容之后，`message_delta` 更新结束原因与累计用量；客户端工具内容不保存，未完成的工具往返不能作为续写前缀。
- 结束收尾（`settleReply`）：未结束的思考块以当前时间收尾；`stop_reason: refusal` 时已下发的思考与正文不能撤回，按协议要求由客户端丢弃、只保留工具块。
- 续写判定（`canContinueReply`）：仅 `stopped` 或正常达到输出上限（`done + max_tokens`）可续写；报错、拒绝、客户端工具调用、本轮含服务端工具调用或结果（含 READ_LINK 与孤立结果块）的回复不可续写；服务端模板提示不能作为续写前缀；末条限制由调用方判断。
- 历史回传（`toAssistantParam`）：历史思考及其签名不回传；开启思考时续写只保留本轮非空白思考及其签名；文本块去掉 citations（服务端忽略），相邻文本直接拼接、被思考或工具隔开的文本用空行连接，省略历史思考后仍保留其前后正文的空行；工具调用与结果只保留 kind 为 `read_link` 的块，其他历史工具块不回传；缺有效签名的 read_link 调用与结果都不回传；read_link 结果原样回传并保留 signature，服务端解密后把页面拼回该轮提问末尾。
- 历史轮次取舍：提问后紧跟可用回答的轮次才进上下文；提问无文字且附件都无 serverId 时连同回答一起省略；无非空白正文或有效思考时直接重发原问题，避免服务端拒绝空 Prefill；续写保留本轮思考、历史轮次思考省略。
- 模板展示（`chat/view.ts`、`chat/describe.ts`）：服务端模板（过载 / 内容过滤 / 超长等 `isTemplate` 文本块）统一由 `describeReply` 展示，不混入模型正文或工具步骤前的说明文字；导入历史中 `status: error` 的回复优先展示归档模板，`refusal` 回复优先展示归档模板、否则用本地化拒绝文案，普通正文不可展示。
- 服务端工具声明（`store.ts` `serverTools`）：`deepseek_read_url` 仅在工具能力可用的通道恒声明，不受搜索开关影响；智能搜索开关才另行声明 `deepseek_web_search`（含边想边搜）；`tools=false` 通道下工具列表裁空，附件 / 语音 / 搜索入口按能力声明禁用。
- 附件补传（`store.ts` `prepareFiles` / `refreshRequest`）：发送前补齐附件 serverId——本轮提问附件并行补齐，任一失败整体失败、已成功照常写回、重试复用成功结果；历史轮次中无 serverId 的附件（多为导入图片）从最新消息往前逐张补传，失败静默跳过、不进本次请求、下次发送再试；服务端判定 file_id 失效会清掉会话内 serverId，补传前必须用会话最新消息刷新请求快照，否则快照旧 id 会被直接复用；`files=false` 通道不补传、不跨通道发文件请求，仅清快照 serverId（会话原件与已落盘记录不变）。
- 历史替换（`replaceHistory` / `backup.ts`）：先写暂存、成功后原子替换旧记录，学习批次与会话记录并入同一事务提交；写入为空即删除全部会话与附件；期间停止生成并禁止修改会话；失败清暂存、保留原记录；`clearHistory` 保留 API Key 与其他设置，`includeChatCards` 控制是否软删普通聊天衍生卡（学习工作区卡与复习进度始终保留）。
- 会话读取合并：读取期间可能已在列表重命名，保留最新元数据，不让旧读取覆盖；离开前先合并尚未绘制的增量（隐藏期浏览器可能暂停动画帧），DOM 事件绑定见 `adapters/persistence.ts`；节流刷新调度端口默认浏览器 rAF、单测可换手动夹具（TD-011）。
- 草稿（`drafts.ts`，TD-017）：草稿文本按会话键经 KvPort 持久化、刷新 / 重启后惰性恢复；附件 File 对象不可序列化、不持久化，重启后需重新选择；浏览器默认实例绑定 localKv。
- 提醒快照（`latestReminder.ts`）：模型约定五项信息，日期与星期使用浏览器本地时区，避免 UTC 日期跨日。
- 附件 MIME（`attachments.ts` `resolveMimeType`）：优先浏览器给出的类型，缺失时按扩展名推断。
- 设置（`settings.ts`）：调试面板开关只控制可见性，错误采集在边界 / 全局监听内始终进行；位置选择模式跟随浏览器语言（`navigator.language`），与应用内界面语言无关；设置 store 经 KvPort 注入，浏览器默认实例绑定 localStorage；旧单键一次性迁移到 Anthropic 通道键后清除旧键，避免两处凭据并存。
- 诊断采集（`diagnostics/collector.ts` `attachGlobalListeners`）：幂等挂载，非浏览器环境直接返回；包裹 fetch 只记录 URL，不修改请求 / 响应内容。
- 兼容垫片（`compat.ts`，TD-004）：`hasOwn` 为不依赖内核实现的等价纯函数；`installCompatPolyfills` 幂等安装、原生不覆盖、仅补应用实际用到的方法，背景与构建基线见 §6。

### 2.3 协议层（services/api）
- 目录：`client.ts`（请求构造、Files 上传、错误对象）、`parseEvent.ts`（工具/文本/思考事件归一）、`sse.ts`（SSE 解码）、`errors.ts`（HTTP 状态与失败归类）、`types.ts`（协议类型）、`speech.ts`（ASR 上传、TTS 取流协议）。
- 职责：请求构造、SSE 归集、工具事件归一（`server_tool_use` / `web_search_tool_result` / `web_fetch_tool_result` / `citations_delta`）、错误归一；不碰页面状态。
- Files 上传要点（`api/client.ts`）：引用 Files API 上传的图片、调用 Anthropic 兼容 Files API 时必须携带 `anthropic-beta: files-api-2025-04-14`；`POST /anthropic/v1/files` 不设过期时间（会话里的历史附件一直可用），`purpose` 为 null 时不传该字段（图片），multipart 字段顺序 `purpose` 必须排在 `file` 之前；服务端没有提供错误内容时保持为空，不推测断流原因。

#### 2.3.1 Provider 端口（services/providers）
- 目录：`config.ts`（通道配置 schema、默认值、模型预设、能力声明，纯函数）、`openaiCodec.ts`（OpenAI 消息组装与 SSE 帧 → 内部事件归一，纯函数）、`openai.ts`（OpenAI 网络编排）、`index.ts`（门面，按活动通道路由 Anthropic / OpenAI）。
- 端口契约：统一内部请求 `CreateMessageRequest` 与统一内部事件 `MessageStreamEvent`；上层 `chat/store`、reply 归集只消费内部模型，不感知 Anthropic / OpenAI 差异。
- 两通道边界：
  - **Anthropic 兼容线（默认）**：复用现有 `api/client.ts` + `parseEvent.ts`，行为保持不变；具备 files / speech / tools 能力。
  - **OpenAI 兼容线（可选）**：`/v1/chat/completions`，SSE `choices.delta.content` / `reasoning_content` / `finish_reason` / `usage` 归一为内部事件；files / speech / tools 能力关闭。附件、语音、联网搜索入口按能力声明禁用；附件编排与历史附件补传在服务层短路，不先向 Anthropic Files 端点发请求再丢弃结果，不静默跨通道发起附件、语音或联网请求。
- 风控约束：通道切换为显式用户操作；禁止自动切换 Provider、自动换 Key、跨通道重试或回退；两通道 Key / 端点 / 额外请求头隔离持久化，不隐式继承或混用。
- 依赖方向：`providers/` 可调用 `api/` 协议层与 `settings.ts` 配置；不反向依赖 `components/`、`app/`（结构测试 `structure.test.ts` 固化该方向）。

### 2.4 适配层（副作用收口）
| 模块 | 收口的副作用 |
|---|---|
| `storage/localKv.ts` | localStorage 读写（KvPort 浏览器实现） |
| `storage/appDb.ts` | 应用级 IndexedDB 连接与 schema（`AppDB`，会话表与学习卡片/工作区/QA 表共享同一库；2026-01-02 起自 `chat/db.ts` 迁入，消除 learning→chat 边） |
| `storage/indexedDbSession.ts` | IndexedDB/idb 读写（SessionPort 浏览器实现，委托 `storage/appDb.ts`） |
| `adapters/persistence.ts` | `visibilitychange` / `pagehide` 等 DOM 生命周期事件绑定与摘除 |
| `adapters/visibility.ts` | 页面可见性判断端口（`document.visibilityState` 读取收口到适配层） |
| `speech/recorder.ts` | 录音采集（MediaRecorder 副作用） |
| `speech/readAloud.ts` | 音频播放（AudioContext/播放副作用） |
| `speech/asr.ts` | ASR 适配编排：展示层经此调用协议层 `speech.ts` |
| `speech/tts.ts` | TTS 适配编排：展示层经此调用协议层 `speech.ts`，播放副作用留展示层 |
| `diagnostics/collector.ts` | 全局错误 / 未捕获拒绝 / React 边界错误与请求 origin+pathname 的脱敏采集；环形缓冲，不落盘、不记凭据 |
| `services/compat.ts` | 启动探测并补齐缺失的 ES2022 运行时方法（`Object.hasOwn` / `Array.prototype.at` / `Object.fromEntries`）；原生不覆盖、幂等安装 |

适配层要点：`adapters/scheduler.ts` 把 rAF / 定时器原语收口为 `SchedulerPort`（TD-011），浏览器实现 rAF 优先、无 rAF 环境退化 setTimeout 约一帧，Node 用手动调度夹具复现节流排程；`adapters/visibility.ts` 把 `document.visibilityState` 收口为 `VisibilityPort`，无 document 环境（SSR / 测试夹具）默认不隐藏；`storage/localKv.ts` 在存储不可用（隐私模式 / 禁用）时静默退化为内存态；`storage/memory.ts` 内存夹具不访问 localStorage / IndexedDB / DOM，行为对齐浏览器适配（会话与附件按 id 隔离、暂存区 commit 时整体替换正式数据），供 Node 单测复用；`storage/indexedDbSession.ts` 把 `storage/appDb.ts` 的 idb 读写收拢成 `SessionPort`，领域编排只面向端口调用。

### 2.5 安卓壳（shell-android）
- WebView 加载本地静态产物；开启 JS / DOM Storage；返回键优先 WebView 历史回退。
- 权限仅 `INTERNET`、`ACCESS_NETWORK_STATE`；不注册业务服务、不内置保活。
- 仅 `BuildConfig.DEBUG` 下 `WebView.setWebContentsDebuggingEnabled(true)`，release 不开；不接业务回调、不加原生桥。
- 业务逻辑一律不进原生层。

## 3. 请求链路
1. 冷启动 → 前端读取本地设置与 Key；无 Key 则引导到设置填写，不发起请求。
2. 用户提问 → 领域层组装消息与工具开关 → 协议层构造 Messages 请求（含 `tools` 声明）。
3. SSE 流式回流：文本增量、思考块、工具步骤、来源结果、引用角标逐段归一到消息视图。
4. 工具结果（搜索/读链接）挂到来源面板与正文引用；附件经 Files API 上传后纳入消息。
5. 语音：输入录音上传 ASR 转文字；回复经 TTS 取流朗读。

## 4. 持久化
| 数据 | 位置 | 说明 |
|---|---|---|
| API Key、设置、工具开关 | 前端 localStorage（经 `KvPort` 适配） | 应用私有；卸载清除 |
| 会话、消息、附件原件 | 前端 IndexedDB（经 `SessionPort` 适配） | 应用私有；发送时才上传 API |
| 卡片、候选、连续组、学习工作区与问答 | 前端 IndexedDB（经 `CardPort` 适配，DB v12 学习域存储） | 应用私有；AI 成卡只把归一化后的必要输入交给当前 Provider，失败零写入 |
| 历史备份 | ZIP v4 文件导入/导出（兼容 v3） | 覆盖式；导出不含 Key 与非图片附件原件，学习区段随归档读写 |

归档格式要点（`chat/history/`，自源码注释迁入）：
- 产物为 `deepseek_data-*.zip`；时间均为 UTC RFC 3339、Z 结尾，小数秒精度不固定；消息树按 id 排序和引用；可空字段用 null、可选字段允许缺省。
- `current_message_id` 是用户当前停留消息、线性化消息树的唯一依据；按 id 排序还原消息树要求父消息 id 更小、角色交替、根为提问；`current_message_id` 到根的路径为当前分支，其余节点默认选中 id 最大的子消息。
- `TEMPLATE_RESPONSE` 片段是服务端模板（过载 / 内容过滤 / 超长等），不能当正常回答放进上下文，导入端走模板展示（§2.2.2）。
- schema 校验按格式定义返回只含已定义字段的新对象：容器与元数据严格校验、无法解析的内容片段丢弃；可空字段必须显式 null，可选字段允许缺省但存在时严格校验；会话 ID 用于拼接条目名，拒绝 `/`、`\`、`.`、`..`；版本号用于兼容性校验，v3 无学习域分区按空卡片读取。
- 图片附件只能在本会话目录下，同一条目不能对应不同文件；条目名按 NFC 规范化比较。
- ZIP 读取只允许 method 0（STORE）/ 8（deflate）、data descriptor、UTF-8 标志及局部头选项位掩码 `0x80e`；ZIP64、分卷、加密一律拒绝；目录与同名文件不能互相覆盖，目录条目大小必须为 0；读完正文再检查 data descriptor，避免提前跳到条目末尾。
- ZIP 写入用 STORE 流式写入，与读取端保持相同路径规则，成品必须能再次导入；路径规范化 NFC，拒绝 `\`、NUL、盘符前缀、空 / `.` / `..` 段与孤立代理项（防编码替换为 U+FFFD 后改变附件关联路径）；条目名 UTF-8 不超过 0xffff 字节、条目数达到 ZIP64_COUNT 即拒绝。

## 5. 外部依赖与边界
- 模型、检索、抓取、文件解析、语音均为 DeepSeek 线上 API，按其账户额度与单价计费；本工程不提供这些后端能力。
- 无账号、无云同步、无推送、无服务端留存；离线只能查看本地历史。
- `file://` 直开可能受限跨域/存储；打包后用受控 origin 或本地静态服务。

## 6. WebView / 旧内核兼容基线与怪癖

构建基线：minSdk 24（Android 7.0）对应 WebView 内核可能滞后，rspack `targets` 按 Chrome 80 / Safari 14 取保守下限并与 CSS 转译目标一致；`output.environment` 显式关闭运行时对箭头函数 / const / 解构 / 可选链等现代语法的输出（否则 rspack 运行时与辅助函数按现代环境产出）；应用源码另由 SWC 按 targets 降级，依赖包语法见产物特征普查 `work/feature-census.mjs`（依赖包残留现代语法风险见 TD-020）。启动时 `services/compat.ts` 幂等补齐缺失的 ES2022 运行时方法（`Object.hasOwn` / `Array.prototype.at` / `Object.fromEntries`，原生实现不覆盖），先于 React 渲染执行（`main.tsx`）。

视口与主题（`app/viewport.ts`、`app/theme.ts`）：
- visualViewport `scale !== 1`（双指缩放）时由浏览器处理，保持当前布局尺寸，不写 `--app-viewport-*`。
- 输入框失焦后直接恢复 CSS 全高布局，不等 Safari 收键盘后的 resize。
- 键盘弹出时先同步 `update()` 跟上键盘动画，下一帧 rAF 再校准 Safari 延迟更新的视口读数；`focusout` 用 rAF 调度，避免按钮移动或切换输入框时短暂恢复全高。
- 主题背景色首次同步等 `document.readyState === 'complete'`（样式表加载完成后执行），适配 WebKit 的 defer 脚本执行顺序。
- `applyTheme` 同步页面主题类/属性、根画布背景与支持 `theme-color` 的浏览器栏；主题切换帧临时禁用过渡，使颜色同步更新。

动画与媒体怪癖：
- `ReadingBars.tsx`：playing 波形用 SMIL 同步改变 rect 的 height 与 y（保持圆角形状与竖直居中，ease-in-out 插值）；SVG 在两态间保持挂载使 SMIL 时间轴连续运行（覆盖 Chromium 容器启动延迟），挂载时显式 `unpauseAnimations()` 支持初始处于暂停状态的 WebKit；`prefers-reduced-motion` 启用时显示静态帧；`MediaQueryList.addListener` 兼容 iOS 12。
- `utils/resizeUploadImage.ts`：canvas `toBlob` 可能回退到 PNG，上传文件的后缀以实际编码 `blob.type` 为准。
- `speech/recorder.ts`：录音编码为 ASR 接受的 WAV（单声道、16-bit PCM、16kHz）；`AudioContext` 以 16kHz 创建、浏览器负责重采样，`ScriptProcessorNode` 采集 PCM 样本；频谱 `AnalyserNode` 必须串在录音链路中间且连到输出（原样透传，WebKit 不处理未连到输出的分析节点）；`ScriptProcessorNode` 只有连到输出才会持续回调（输出缓冲保持静音）；初始化可能只完成一部分，单个节点断开失败也不能阻止麦克风释放；`await getUserMedia` 之后创建的 AudioContext 在 iOS 上可能处于 suspended，需尝试 resume。
- `speech/readAloud.ts`：必须在点击事件中同步调用（AudioContext 需要用户手势才能出声）；同一条正在朗读时调用等于停止；语音能力随通道声明，不支持语音的通道不静默跨通道发 TTS 请求。

## 7. 参考对照
- 分层与抽象：对齐 vibe-learning `core/`（协议/存储/仓储）与 `app/`（交互）。
- 壳形态：对齐 horosa-android 的 WebView 薄壳与最小权限。
- 能力命名：参照 deepseek-harness 的 connector/context/session/credentials/storage/settings/attachment/speech。
- 协议事件事实：以 chat-demo `src/services/api/types.ts`、`parseEvent.ts` 为准。
