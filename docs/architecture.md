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
| `chat/store.ts` | 会话/消息/上传/历史编排入口；面向存储端口调用 | 编排（依赖端口） |
| `chat/backup.ts` | 导入/导出/清空串行队列 | 编排 |
| `chat/history/**` | 归档格式类型、schema 校验、本地模型互转、ZIP 读写、条目路径 | 纯函数 + 压缩适配 |
| `attachments.ts` | 附件选择/校验/上传编排与失败归因 | 编排（协议层归因规则） |
| `settings.ts` / `settings/apiKey.ts` | 本机设置状态与「校验 Key 通过后再保存」编排；KV 读写经端口 | 编排 |
| `location.ts` / `locationData.ts` | 地区/省市编码校验与数据表 | 纯函数 |
| `uploadExts.ts` | 允许上传的扩展名表 | 纯数据 |
| `storage/ports.ts` / `storage/memory.ts` | 存储端口接口与内存夹具（Node 单测复用） | 纯接口/夹具 |

### 2.2.1 学习域与 AI 成卡（learning）
- `learning/ports/cardPort.ts`：卡片、候选、连续组、工作区、来源与存储端口契约；聊天卡和学习卡使用不同来源锚点与幂等键空间。
- `learning/services/cardService.ts`：手动 / 半自动 / 自动成卡、候选确认、软删恢复、复习和导出编排。手动路径保留原文且不调用 AI；半自动先写候选，自动直接写正式卡。
- `learning/services/cardEvidence.ts`：从原始回复块归一化问答、引用、搜索与 read_url 来源，只保留 HTTP(S)；签名、密文、thinking 和工具错误载荷不进入 AI 输入。
- `learning/services/cardAiComposer.ts`：AI 成卡端口、受限提示词和完整 JSON 输出解析；不依赖具体 Provider，不直接发网络。
- `learning/storage/providerCardAiComposer.ts`：生产适配器，复用 `services/providers` 的活动通道与模型，负责 30 秒超时和错误归一；禁止跨 Provider 回退与自动重试。
- `learning/storage/serviceRoot.ts`：组合根，向同一个 `CardService` 注入共享 `CardPort` 与 Provider AI 适配器；UI 和聊天生命周期只经此入口取服务，测试可替换端口。

依赖方向为：展示层 / 聊天生命周期 → 学习组合根 → 学习服务 → `CardPort` / `CardAiComposer` 端口。仅 storage / composition-root 适配侧可以连接 `services/providers`；学习纯规则不得反向依赖 Provider、组件或浏览器存储。AI 失败零写入，只允许用户显式重试；AI 重写不改变原始来源哈希与幂等身份。

### 2.3 协议层（services/api）
- 目录：`client.ts`（请求构造、Files 上传、错误对象）、`parseEvent.ts`（工具/文本/思考事件归一）、`sse.ts`（SSE 解码）、`errors.ts`（HTTP 状态与失败归类）、`types.ts`（协议类型）、`speech.ts`（ASR 上传、TTS 取流协议）。
- 职责：请求构造、SSE 归集、工具事件归一（`server_tool_use` / `web_search_tool_result` / `web_fetch_tool_result` / `citations_delta`）、错误归一；不碰页面状态。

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
| `storage/indexedDbSession.ts` | IndexedDB/idb 读写（SessionPort 浏览器实现，委托 `chat/db.ts`） |
| `adapters/persistence.ts` | `visibilitychange` / `pagehide` 等 DOM 生命周期事件绑定与摘除 |
| `adapters/visibility.ts` | 页面可见性判断端口（`document.visibilityState` 读取收口到适配层） |
| `speech/recorder.ts` | 录音采集（MediaRecorder 副作用） |
| `speech/readAloud.ts` | 音频播放（AudioContext/播放副作用） |
| `speech/asr.ts` | ASR 适配编排：展示层经此调用协议层 `speech.ts` |
| `speech/tts.ts` | TTS 适配编排：展示层经此调用协议层 `speech.ts`，播放副作用留展示层 |
| `diagnostics/collector.ts` | 全局错误 / 未捕获拒绝 / React 边界错误与请求 origin+pathname 的脱敏采集；环形缓冲，不落盘、不记凭据 |
| `services/compat.ts` | 启动探测并补齐缺失的 ES2022 运行时方法（`Object.hasOwn` / `Array.prototype.at` / `Object.fromEntries`）；原生不覆盖、幂等安装 |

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

## 5. 外部依赖与边界
- 模型、检索、抓取、文件解析、语音均为 DeepSeek 线上 API，按其账户额度与单价计费；本工程不提供这些后端能力。
- 无账号、无云同步、无推送、无服务端留存；离线只能查看本地历史。
- `file://` 直开可能受限跨域/存储；打包后用受控 origin 或本地静态服务。

## 6. 参考对照
- 分层与抽象：对齐 vibe-learning `core/`（协议/存储/仓储）与 `app/`（交互）。
- 壳形态：对齐 horosa-android 的 WebView 薄壳与最小权限。
- 能力命名：参照 deepseek-harness 的 connector/context/session/credentials/storage/settings/attachment/speech。
- 协议事件事实：以 chat-demo `src/services/api/types.ts`、`parseEvent.ts` 为准。
