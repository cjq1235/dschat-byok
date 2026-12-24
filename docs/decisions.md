# 架构决策记录（ADR）

> 状态：P0–P4 沙箱闭环已独立复核；**ADR-005 已经独立复核 APPROVE（`docs/review/adr005-review.md`），五项路线定稿**。本轮（增量 A）已落地壳身份替换、Provider 端口抽象与可选 OpenAI 兼容线、设置配置化；真机/WebView 运行时边界仍标待验，沙箱结果不顶替真机通过。每条记录含结论、理由、备选、复评条件。

## ADR-001 技术路线：复用 chat-demo 基线 vs 原生重写

### 背景
成品前端有两条落地路径：直接复用官方 MIT 的 chat-demo（React 18 + TS + rspack + zustand），或按 vibe-learning C′ 约定用原生 JS 无构建链重写。

### 路线对比

| 维度 | A：复用 chat-demo 基线 | B：原生 JS 重写 |
|---|---|---|
| 出成品速度 | 快，协议事件归一/来源面板/语音/文件/历史 ZIP 已接线 | 慢，上述能力需逐项重写 |
| 协议风险 | 已被官方与线上验证 | 需自行对齐 SSE/工具事件，易错 |
| 技术栈 | 引入 React/TS/rspack/zustand，封闭在本工程内 | 原生 JS UMD、无构建链，与 vibe-learning 主线同源 |
| 可维护性 | 跟随官方升级；栈与主线不同 | 轻量、可控；但重复造轮子 |
| 测试兜底 | 基线缺自动化测试，需补关键用例 | 易按纯函数补单测 |

### 结论：已采纳路线 A（复用 chat-demo 基线）
- 状态：依据用户 2026-12-25 授权代为决策；ADR-005 已经独立复核 APPROVE（`docs/review/adr005-review.md`），**路线 A 已采纳，B 存档备选**。
- 理由：自用优先出可用成品；协议与 UI 已被官方与线上验证；React 栈封闭在本工程，不污染 vibe-learning 原生 JS 主线；P1/P4 已把规则抽成可 Node 单测的纯函数，基线缺测试的短板已补。
- 代价：接受一套独立前端技术栈；跟随官方升级时需评估基线裁剪与冲突。
- 复评条件：若后续要求与 vibe-learning 主线共用组件/规则层，或长期维护成本压倒出成品速度，再评估迁移到路线 B。

### 备选归档
- 路线 B（原生 JS 无构建链重写）**存档备选**，当前不投入；仅在上述复评条件触发时再启用。
- 若选 A：保留官方 MIT 头与第三方许可证声明（许可证归集步骤见 TD-009，后续落地）。

## ADR-002 形态：纯静态前端 + WebView 薄壳

- 结论：不做自建后端；前端纯静态，安卓用 WebView 薄壳套产物。
- 理由：自用、BYOK、无账号/计费需求；与 horosa/vibe-learning 壳形态一致。
- 备选：PWA 加到桌面；跨端壳（Capacitor/Tauri Mobile）——按需再议。

## ADR-003 出站通道：浏览器直连优先

- 结论：默认前端内 fetch + SSE 直连 API；不投入原生保活服务。
- 理由：协议落在可测 JS 层；原生保活经前序项目实证对 WebView 流无效。
- 待真机验证：WebView 内 fetch/流/存储/跨域表现。

## ADR-004 语言与架构：按"沙箱可闭环测试"反推选型

### 沙箱实测能力（2026-12-23 核对）
- 可运行时：Node v22.24（npm/pnpm/npx）、Chromium 146 + Playwright；全局含 react 19、typescript 6、tsx；registry 可达，可装依赖。
- 不可闭环：Android 原生/壳——JVM 为 11（非 17）、无 `/dev/kvm`、无模拟器系统镜像；真机 WebView/录音/音频硬件测不到。
- 既有已验证闭环路径：vibe-learning `desktop/test/core.test.mjs`（node:test + fixtures）+ Playwright 无头冒烟 + 真实模型回归。

### 可测边界矩阵

| 层 | 职责 | 语言/运行时 | 闭环手段 | 沙箱闭环 |
|---|---|---|---|---|
| 协议层 | URL/头/payload、SSE 事件归一、错误归一 | JS/TS 纯函数 | Node `node:test` + 夹具事件样本 | ✅ |
| 领域层 | 消息组装、分支、来源归集、引用挂载、历史格式 | JS/TS 纯函数 | Node 单测 | ✅ |
| 存储抽象 | KV / secret / 会话读写 | 接口 + 内存夹具 | Node 单测 | ✅ |
| 展示层 | 页面、组件、交互 | JS（React 或原生） | Chromium+Playwright 无头冒烟、真实模型回归 | ✅ 渲染/链路；❌ 真机差异 |
| 原生壳 | WebView 容器、生命周期、返回键 | Java/Kotlin | 无 JVM 安卓框架、无 kvm | ❌ 不可测，不承载业务 |

### 结论
- **语言：JavaScript 为主，核心纯函数可加 TypeScript 类型。** 沙箱唯一具备完整运行时与测试 harness 的就是 Node/Chromium；与 vibe-learning 已跑通的闭环路径同源。
- **架构：Provider / Storage / Repository 单向依赖，规则纯函数化。** 协议与领域规则不碰 DOM、不直接发网络；副作用收口到协议层与壳。可测责任全部落在 JS 层，原生壳零业务逻辑。
- **不可测的原生栈不进主路径**：壳只做容器；原生加固项待有可运行 harness 后再议。

### 两条路线的可测性对照

| 项 | A：复用 chat-demo（React18/TS7/rspack/zustand） | B：原生 JS 纯静态（C′ 风格） |
|---|---|---|
| 协议/规则单测 | 须把规则从组件抽出成纯函数模块；本地无 jsdom，组件单测需补环境 | 纯函数直接 Node 单测，最轻 |
| 构建链 | 须 `pnpm install` 装 react18/ts7/rspack 并验证构建（全局 react19/ts6 不通用） | 无构建链，直出静态文件 |
| 无头冒烟 | 可行（Chromium 加载构建产物） | 可行（直连静态文件） |
| 既有 harness 复用 | 部分 | 完全复用 vibe-learning 路径 |
| 出成品速度 | 快 | 慢（需重写） |

### 推荐
以"实现即可闭环"为硬约束：**核心可测层按 B 的纯函数纪律实现**；UI 先在 P0 验证 A 的构建链能否在沙箱跑通——跑通则复用基线并把规则抽成可单测模块，跑不通则走 B 原生静态前端。
> 落地结果：P0 已验证 A 构建链跑通，最终按路线 A 复用基线（见 ADR-001 结论与 ADR-005 决策 1，ADR-005 已经 adr005-review 复核通过）；本条"可测纪律"约束仍然有效，与选 A/B 无关。

## ADR-005 技术路线定稿（2026-12-25，已审核通过）

> **授权与状态：** 用户 2026-12-25 授权代为就下列 5 项技术路线定稿；草案经独立复核 agent 复核 **APPROVE**（`docs/review/adr005-review.md`，观察项 O1–O6 已在落地时回应）。下列推荐为定稿结论。增量 A（壳身份、Provider 端口、可选 OpenAI 兼容线、设置配置化）已在本轮落地；增量 B（TD-009/011/015/017、图搜图片墙、真机验收固化、最终交付出包）不在本轮范围。

### 决策 1 技术路线：定稿路线 A，B 存档备选
- **推荐：** A —— 复用 chat-demo React 18 / TS 7 / rspack / zustand 基线。
- **理由：** 自用优先出可用成品；协议事件归一、来源面板、语音、文件、历史 ZIP 已接线并经官方与线上验证；React 栈封闭在本工程，不污染 vibe-learning 原生 JS 主线；P1/P4 已把规则抽成可 Node 单测的纯函数，基线缺测试的短板已补。
- **影响：** 接受一套独立前端技术栈；跟随官方升级时需评估基线裁剪与冲突。
- **边界：** 路线 B（原生 JS 无构建链重写）仅存档备选；仅当后续要求与 vibe-learning 主线共用组件/规则层，或长期维护成本压倒出成品速度时，再复评迁移。联动 ADR-001 状态更新为"已采纳 A"。

### 决策 2 目标平台：Android APK 为主，同产物支持浏览器；不做原生桌面 / iOS 壳
- **推荐：** 以 Android debug/release APK 为主要交付形态；同一份静态构建产物在桌面与移动浏览器可直接访问。
- **理由：** 自用、BYOK、无账号/计费需求；与 horosa / vibe-learning 壳形态一致；单份静态产物双端复用。
- **边界（不得夸大）：**
  - 浏览器直连链路已在沙箱 Chromium 验证；**WebView 内 fetch / ReadableStream / 本地存储、`file://` 与 WebView 自定义 origin 下的 CORS 与存储放行仍待真机验证**（TD-003/004），不得表述为"所有 origin 已保证可直接打开"。
  - 不做 iOS 原生壳，不做桌面原生壳（Tauri / Capacitor 桌面端）；后续若有 PWA 需求另议。

### 决策 3 产品名 / 包名：DeepChat，`com.selfdeep.chat`
- **推荐：** 应用名 **DeepChat**；namespace / applicationId `com.selfdeep.chat`；debug 构建保留 `.debug` 后缀（最终包名 `com.selfdeep.chat.debug`）。
- **理由：** 简洁中性，与 DeepSeek 主体可区分；包名段自洽，去掉占位前缀。
- **影响：** 增量 A 已将 namespace/applicationId、Java 包目录、`app_name` 替换为 DeepChat / `com.selfdeep.chat`（返工后 versionCode 3、versionName `0.2.1`）；图标沿用现有矢量占位。**包名变更即新应用**：旧占位 debug 包不能覆盖安装，IndexedDB/localStorage 本地数据不自动迁移（审核报告易忽略点；如需保留历史应先走导出 ZIP）。
- **边界：** 产品名若审核认为有更优命名可论证替换；versionCode/versionName 占位策略不变；release 签名凭据仍外置 `deploy/signing.properties`，壳内不写口令/密钥。

#### 命名与安装身份速查（2026-12-25）

| 名称 | 当前值 | 用途与关系 |
|---|---|---|
| GitHub 仓库 | `cjq1235/dschat-byok` | 对外源码仓库；`dschat-byok` 只表示 DeepSeek 聊天 + BYOK，不是应用名 |
| 产品 / 应用名 | **DeepChat** | 启动器、界面与 Release 展示名称 |
| 本机工作目录 | 例如 `D:\deepchat` | 仅本地路径，可任意命名；不要求与 GitHub 仓库同名，也不影响 remote、分支或提交身份 |
| Web 包名 | `chat-demo` | 沿用上游前端包的内部 npm 名称，不是 Android 安装身份 |
| Android namespace / 基础 applicationId | `com.selfdeep.chat` | 壳源码与正式应用身份 |
| debug applicationId | `com.selfdeep.chat.debug` | 可安装调试包，开放 WebView 调试 |
| probe applicationId | `com.selfdeep.chat.probe` | 独立真机诊断包，与真实 debug 包共存，隔离本地数据 |

包名变更会被 Android 视为新应用，旧包的 IndexedDB/localStorage 不自动迁移。GitHub Release 的 APK 使用 `deepchat-debug-v<版本>.apk` 文件名，不改变包内 applicationId。

### 决策 4 协议通道：默认 DeepSeek Anthropic 兼容线；可选 OpenAI 兼容 Provider 切换
- **推荐：** 默认且仅默认走 DeepSeek Anthropic 兼容线（`/anthropic/v1/messages`、`/v1/models`、Files API）；后续在设置中增加可选 OpenAI `/v1/chat/completions` Provider 切换，默认仍是 Anthropic。
- **理由：** 现有实现与基线协议为 Anthropic 线；OpenAI 线作为 Provider 抽象层的可选扩展，不替换默认通道。
- **约束（风控优先）：**
  - Provider 切换必须是**显式用户操作**（设置内手动选择）；**禁止自动切换 Provider、自动换 Key、自动重试到另一通道**，避免账号风控。
  - 各 Provider 配置（端点 / Key / 额外请求头）隔离存储，**不得隐式继承或混用**其他通道凭据；切换 Provider 时 Key 不跨通道复用。
  - 新增 Provider 须经 Provider 抽象端口实现（对齐 ADR-004），协议规则保持纯函数可测，不在壳内做通道转发。
- **落地实现（增量 A，回应 O1/O2/O3）：**
  - 端口归属 `web/src/services/providers/`：`config.ts`（通道配置 schema、默认值、模型预设、能力声明，纯函数）、`openaiCodec.ts`（OpenAI 消息组装 / SSE 帧 → 内部事件归一，纯函数）、`openai.ts`（OpenAI 网络编排）、`index.ts`（门面，按活动通道路由 Anthropic / OpenAI）。上层 chat/store、reply 归集只消费统一内部 `CreateMessageRequest` 与 `MessageStreamEvent`，不感知协议差异。
  - 命名用通用"**OpenAI 兼容 Provider**"，不绑定单一厂商端点；默认 Anthropic 兼容线行为保持不变（复用现有 `api/client.ts` + `parseEvent.ts`）。
  - 凭据隔离键：`chat-demo:api-key-anthropic` / `chat-demo:api-key-openai`；端点、模型、额外请求头按通道分别持久化；旧 `chat-demo:api-key` 一次性迁移到 Anthropic 通道键后清除，不丢现有 Key。
  - 能力声明：Anthropic 线具备 files / speech / tools；OpenAI 兼容线三者关闭。Files 上传、ASR/TTS、联网工具在 OpenAI 通道下不静默跨通道发起；附件入口、语音入口、联网搜索开关均按能力声明禁用，附件编排与历史附件补传在服务层短路，不先向 Anthropic Files 端点发请求再丢弃结果。
  - 实测核实（2026-12-25，运行时读取本机 Key，未落盘）：DeepSeek OpenAI 兼容入口 `https://api.deepseek.com`，聊天端点 `/v1/chat/completions`，`/v1/models` 返回模型 `deepseek-flash`、`deepseek-v4-pro`（**无** `deepseek-chat` / `deepseek-reasoner`）；一轮最小流式对话 200 回流，用量字段为 `prompt_tokens` / `completion_tokens`。该探针仅核实 OpenAI 线可用，不顶替默认 Anthropic 主路径。
- **边界：** OpenAI 线本期工具调用仅做基本归一，不实现工具执行；自定义第三方 baseUrl 下附件/语音/联网能力不保证可用。

### 决策 5 功能取舍：保留 ASR/TTS、附件、历史 ZIP；图搜图片墙条件性补做
- **推荐：** 保留 ASR 录音转写、TTS 朗读、附件上传预览、历史 ZIP 导入导出（对齐基线）。
- **图搜图片墙**（TD-002 展示 `image_url`）：**建议补做**，但以实现成本与风险可控为前提；成本/风险不可控则维持文字 + 链接呈现。
- **正文 Markdown 图片：** 维持链接呈现，不内嵌 `<img>`（基线行为，本轮不改）。
- **边界：** 图搜图片墙（TD-002）、草稿持久化（TD-017）、TD-009 LICENSE 聚合、TD-011 rAF 端口、TD-015 探针片段留存列入增量 B，本轮不做。TD-010 配置项本轮部分落地：模型、系统提示、API 通道、分通道端点/额外头已配置化；审核等级仅接线 `high`，其余等级随后端契约后续补。

### 与既有 ADR 的一致性约束
- **对齐 ADR-003（出站通道）：** 浏览器/WebView 内 fetch + SSE 直连 API 优先；不投入原生保活服务；新增 Provider 不改变"直连"定位，不在壳内做网络转发。
- **对齐 ADR-004（语言与分层）：** Provider / Storage / Repository 单向依赖，规则纯函数化；存储与副作用分层不得被新 Provider 或后续清债破坏；壳零业务逻辑。
- **既有待验证边界不变：** TD-003/004/004a/013 仍标待真机，沙箱结果不顶替真机通过。

### 增量 B 待办（本轮不执行）
1. 条件性图搜图片墙（TD-002）；TD-009 第三方 LICENSE 聚合；TD-011 SchedulerPort（rAF 端口）；TD-015 响应片段留存；TD-017 草稿持久化评估。
2. 审核等级其余等级接线、OpenAI 线工具执行、自定义 baseUrl 下 Files 上传端点跟随。
3. 真机/模拟器验证：WebView fetch/流/存储、后台续流、`file://`/自定义 origin、安装启动（TD-003/004/004a/013）；最终 release 交付出包流程。

### 落地对照（增量 A，2026-12-25）
- 壳身份：DeepChat / `com.selfdeep.chat`，debug 包名 `com.selfdeep.chat.debug`，versionCode 3 / `0.2.1`。
- Provider 端口：Anthropic 默认线行为不变；OpenAI 兼容线可选、显式切换、凭据隔离、能力声明。
- 设置配置化：通道、模型、系统提示、审核等级、端点、额外请求头；配套纯函数单测。
- 真机/WebView 运行时仍属待验，沙箱 Chromium 与真实模型探针结果不顶替真机通过。

## 路线定稿汇总（ADR-005，已审核通过）

| # | 事项 | 定稿结论 | 增量 A 落地状态 |
|---|---|---|---|
| 1 | 技术路线 | A 复用 chat-demo 基线；B 存档备选 | 已采纳 A（基线未变） |
| 2 | 目标平台 | Android APK 为主 + 同产物浏览器；不做原生桌面/iOS 壳 | 形态不变；WebView/origin 待真机验 |
| 3 | 产品名 / 包名 | DeepChat / `com.selfdeep.chat`，debug 保留 `.debug` 后缀 | 已落地（壳源码 + debug APK） |
| 4 | 协议通道 | Anthropic 兼容线默认；可选 OpenAI 兼容 `/v1/chat/completions`，显式切换、凭据隔离 | 已落地（端口 + OpenAI 线 + 隔离） |
| 5 | 功能取舍 | 保留 ASR/TTS/附件/历史 ZIP；图搜图片墙条件性补做；正文图片维持链接 | ASR/TTS/附件/ZIP 保留；图搜墙留增量 B |
