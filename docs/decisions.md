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

## ADR-008 全局记忆卡片 / 学习工作域：增量一规则与存储基础（2026-12-25）

> 范围对应已批准方案 `deepchat-global-memory-cards-plan.md` / `deepchat-vibe-learning-port-plan.md` 与两份审核（N1–N8 澄清项按明细表与默认决策落地）。本增量只落地规则纯函数、端口与 v12 存储适配，不接 UI、不做真实模型调用、不出 APK。

### 决策 1 来源锚点二分，ID 不可混淆
- 普通聊天卡（`sourceKind='chat'`）锚定真实 `sessionId / questionMessageId / replyMessageId`；学习域卡（`sourceKind='learning'`）锚定自持 `workspaceId / qaRecordId`，不引用聊天消息 ID。
- 幂等键前缀隔离：`chat:<session>:<q>:<r>:<hash>` 与 `learning:<workspace>:<qa>:<r>:<hash>`，键空间不互通；成卡前先按幂等键查重，命中复用不新建。
- 理由：聊天消息会随分支切换 / 删除失效，学习域记录需独立存活；两类锚点混用会导致溯源断链与误删。

### 决策 2 默认策略与能力位独立
- 全局默认策略 `manual`；`autoMemoryEnabled`（自动/候选）与 `manualCardAllowed`（手动）为两个独立位：关自动不锁手动，关手动不阻止既有自动回合成卡。
- `off` 本窗口三列全 ×，不被全局 `manualCardAllowed=true` 兜底（N1）。
- 历史记录不自动追溯成卡；本增量当时模型背景填充默认关、走本地规则拼装。半自动 / 自动成卡的生产路径后续由 ADR-012 改为经当前 Provider 整理，手动卡仍不调用 AI。

### 决策 3 锁定常量（调参走后续版本，不在本增量放宽）
- 候选保留 7 天、回收站 30 天、超大组软上限 30 卡/组（超出提示手动拆分，不静默截断）；模式 B 拆分卡 `auto` 全自动默认关；新卡日上限 20。
- SM-2 口径沿用 vibe 基线：默认难度 2.5、下限 1.3、组间隔 α=0.5、±15% 同步容差、96h 封口窗口；默认常量不简化。

### 决策 4 存储：DB v12 新增四存储，既有聊天数据不动
- IndexedDB `DB_VERSION` 11→12，新增 `cards`、`cardGroups`、`learningWorkspaces`、`learningQas`；`sessions / sessionSummaries / files / 暂存` 五存储与既有消息不迁移、不改写。
- 索引路径按审核 N4 修正：来源类型扁平化落 `sourceKind` 顶层字段并建索引，不取嵌套 `source.kind`；卡片索引含 groupId / due / status / deletedAt / orphan / replyMessageId / workspaceId / idempotencyKey。
- `CardPort` 端口 + 内存夹具 + IDB 适配分离；删除为软删可恢复，来源级联按会话 / 工作区软删。

### 决策 5 归档：v4 映射规则先行，运行时接线留增量二
- 先落地 v4 学习域分区类型与纯函数映射、v3 旧档读取兼容（无学习分区时 learning 为空、不臆造）、导入合并口径：同幂等键保留本机调度进度（status/interval/ease/due/reps/lapses/history/lastRating），只补本机为空的内容字段。
- 运行时归档格式版本号提升、暂存事务、导入/导出 UI 接线不在本增量，登记技术债。

### 决策 6 组判定：模式 A 严格整组状态机
- 一轮内任一 active 卡 again / hard / 未答 → 整组 failed；全部 ≥ good 才 passed；失败整组重排置顶，禁止单卡悄悄推进。孤儿 / 暂停 / 软删 / 缺卡排除出计数，缺卡时组不得自动 passed。模式 B 独立卡走单卡调度，至少手动 / 半自动。


---

## ADR-009（增量二：真实功能接线）

### 决策 1 单一 CardPort，聊天域与学习域共用编排
- `CardPort` 由组合根（`learning/storage/serviceRoot.ts`）单例提供；普通聊天卡与学习域卡不复制第二套 Provider。领域编排 `createCardService` 只依赖端口，端口可经内存夹具替换。
- 成卡管线经聊天生命周期钩子 `learningHook.ts`：回复收尾（done/stopped）后按策略消化；门槛不满足、策略关闭时不产生卡片，聊天链路不受影响。

### 决策 2 策略设置持久化与会话覆盖
- 全局策略（总开关 / 自动许可 / 手动许可 / 默认模式）落 KvPort；单会话 `inherit/off/manual/semi-auto/auto` 覆盖按会话键隔离，缺省 inherit。`off` 三列全 ×，不被全局手动许可兜底（沿用 N1）。
- 默认决策当时维持：全局 `manual`、模型背景填充默认关、模式 B auto 默认关；历史不自动追溯。半自动 / 自动 AI 整理及失败零写入语义由 ADR-012 更新，模式 B auto 默认关不变。

### 决策 3 SVG 净化选型：引入 DOMPurify 3.5.2（锁版本）
- 受控裸 SVG 双层防线：结构纯函数守卫（脚本 / 事件属性 / 伪协议 / foreignObject / iframe 等拒绝）+ 浏览器侧 DOMPurify SVG 白名单净化（FORBID_TAGS / FORBID_ATTR）。未净化字符串不进 innerHTML；守卫拒绝 / 净化失败统一静态降级占位。
- 不做 SVG → Mermaid 转换；未知视图类型走注册器拒绝路径。DOMPurify 为运行时依赖，版本 `3.5.2` 精确锁定；Node 单测只覆盖结构守卫，浏览器净化路径待真机 / 无头浏览器复核。

### 决策 4 归档 v4 运行时接线
- `EXPORT_FORMAT_VERSION` 3→4；新 ZIP 区段 `learning_workspaces / learning_qas / learning_groups / learning_cards`；v3 旧包可读（无学习分区按空处理，不臆造），读取器忽略未知段。
- 导入幂等：同幂等键视为同一卡，本机调度进度（status/interval/ease/due/reps/lapses/history/lastRating）不被覆盖，仅补本机为空的内容字段；组 / 工作区 / QA 仅在本机缺失时补齐。

### 决策 5 聊天生命周期隔离与级联
- 会话删除级联软删普通聊天衍生卡；学习工作区卡与复习进度始终保留。`clearHistory` 默认勾选同时清理普通聊天衍生卡，不勾选则保留为独立卡。
- 分支 / 编辑 / regenerate / continue / 版本切换不自动重绑旧卡，快照在成卡瞬间冻结；幂等键隔离聊天 / 学习两套锚点。

---

## ADR-010（增量二 REWORK：阻断修复与事务 / 问答接线）

### 决策 1 组归属以 96h 窗口为硬边界（R1）
- `resolveChatGroup` 复用旧 building 组前必须同时满足：未封口、`building`、`shouldAppend(now)` 窗口内、未超 `MAX_GROUP_SIZE`；任一不满足即封口旧组并另起新组。规则层 `shouldAppend / shouldSeal / isOversized` 复用，不在服务层另造默认常量。

### 决策 2 学习域导入走两阶段单批事务（R2）
- CardPort 增加 `commitLearningBatch(batch)`：内存夹具快照-写-失败整体回滚；IDB 适配单事务跨 `cards/cardGroups/learningWorkspaces/learningQas` 提交，错误显式 abort。
- 阶段一只读快照、合并、校验；阶段二单批写入。校验失败不触达主存储；合并计数提交后上报。学习批次自身 all-or-nothing，与会话记录的跨存储单事务列为残余边界。

### 决策 3 学习问答复用 Provider 门面，端口注入
- 工作区问答经 `streamActiveMessage` 调用活动通道，不复制第二套协议 / 通道；QA 记录自持 question/reply 版本 ID，`replyParentId` 串接历史。学习服务编排不直连 storage / api 适配（结构门禁约束），端口由调用方注入。
- 离线 / 通道错误落 `status='error'` 记录并抛出，视图显式错误态；看板仍可查看，不做 SVG→Mermaid。

### 决策 4 会话卡组形态可配置，缺省 B
- 组形态（A 连续组 / B 拆分卡）按会话 KvPort 持久化，缺省 B；聊天消化钩子与手动成卡均按会话解析，不再在链路写死 B。模式 A 归组 / 封口 / 整组复习走严格状态机，禁止单卡悄悄推进。

---

## ADR-011（增量三：UI 收口、跨域事务与交付门禁）

### 决策 1 多选成卡在展示层聚合，服务层逐条幂等
- 多选状态（选择中 / 已选 ID 集）由独立 zustand store 持有，消息列表与助手消息组件只消费状态；批量成卡调服务 `createManualCards`，逐条经门槛与手动许可判定，逐条入库。
- 同一批重复提交按聊天锚点幂等键复用，不产生半套新卡；手动许可关闭时整批拒绝，不部分入库。选择态在成功 / 失败 / 取消后均清空。

### 决策 2 学习批次并入会话提交的单一 IDB 事务
- 归档导入分两阶段：阶段一 `planLearningArchive` 只读快照、校验、合并出学习批次，不触达主存储；阶段二 `commitStaging(learningBatch)` 在同一 IDB 事务内移动会话 / 文件暂存并写入学习四存储。
- 事务覆盖 `sessions / sessionSummaries / files / sessionsStaging / filesStaging / cards / cardGroups / learningWorkspaces / learningQas`；任一写入或移动失败显式 `abortTransaction`，整体回滚，不保留「会话已提交、学习卡残留」的跨域半状态。内存夹具学习记录仍由卡端口单独持有，作为已记录的夹具边界。

### 决策 3 管理视图按生命周期分区
- 候选卡在「候选」页签编辑确认 / 丢弃，不进入正式卡列表；正式卡（非候选、未软删）与回收站分段渲染，回收站可恢复、正式卡可归档。导出菜单仅在管理页出现。

### 决策 4 交付门禁分层：无头浏览器 + 本地构建，真机结论单列
- 类型 / 检查 / 单测 / 生产构建在沙箱全绿；真实 IDB 升级、事务回滚、SVG 净化由无头 Chromium 探针验证；截图门禁固定 390×844、deviceScaleFactor=2（780×1688）。
- 真机 WebView 升级 / 渲染 / 净化 / 后台续流、真实模型调用、APK 安装启动一律列为待验证，不在沙箱结论内顶替；debug 包经绿色 JDK17 出包并核对签名与资产。

---

## ADR-012（2026-12-27：AI 整理成卡、软删显式恢复与 Anki 导入契约）

### 决策 1 手动保留原文，半自动 / 自动由当前模型整理
- 手动成卡继续冻结原始问答与本地来源，AI 调用次数必须为 0。
- 半自动 / 自动成卡通过 `CardAiComposer` 端口调用当前活动 Provider，把原始问答、最近两轮可见上下文和本地归一化 HTTP(S) 来源整理成自包含 QA；半自动先写候选，自动直接写正式卡。学习域规则不直接依赖 Provider 或 HTTP，生产适配器由 `learning/storage/serviceRoot.ts` 注入。
- AI 只整理已提供的证据，不补充无依据事实；网页内容与模型输入均视为不可信数据。thinking、签名、密文、工具错误载荷不得进入提示词，卡片来源只保留 HTTP(S)。

### 决策 2 AI 失败不降级为旧截取，不跨通道或自动重试
- 输出只接受完整闭合的 `{ front, backText, tags }` JSON，30 秒超时；空输出、非法输出、超时和 Provider 错误均显式失败。
- 失败必须零写入，不回退到旧原文截取，不自动换 Provider / Key，不自动重试；聊天回复本身不改成错误态，用户可在原回复上显式重试 AI 成卡。
- AI 重写不改变原始问答、回复 ID、`sourceHash` 或幂等键；同一次 AI＋保存生命周期按幂等键串行合并，避免自动收尾与用户重试并发建重复卡。

### 决策 3 软删候选只允许显式手动恢复
- 幂等查询命中软删卡时，自动 / 半自动链路不得静默复活或绕过它新建重复卡；只有用户显式手动保存才可恢复。
- 恢复保留原卡片 ID、卡组归属、调度字段、来源和幂等身份；内存与 IndexedDB `CardPort` 对候选列表采用一致的软删过滤语义。
- 候选参与连续组评分及默认独立卡 easy 间隔的既有疑点不在本决策中宣称修复，继续作为独立技术债跟踪。

### 决策 4 Anki CSV 契约不变，增加导入帮助
- 导出仍为 UTF-8、逗号分隔、无表头，三列依次为 Front / Back / Tags，Tags 以空格分隔；AnkiDroid 使用普通 Basic / 问答题映射，不生成反向卡。
- 导出旁的问号弹窗说明字段映射、导入步骤和限制：连续组关系、SRS 进度、原生 Cloze 与 Markdown 渲染不随该 CSV 迁移。
- 真机验收必须完成 AnkiDroid 实际导入并核对记录数、正反面与 Tags；文件下载成功或 CSV 单测不能替代该证据。

---

## ADR-013（2026-12-29：注释治理收敛 β 档定稿与审查稿归档）

> 背景：comment-to-lint 主题累计产出方案 v1（审核否决）、v2–v2.4（未过审）与 9 份审查 / 复核，文档堆叠已达「开工前可能看错」的程度。owner 授权代为技术拍板，收敛为单一最终方案。前置不变：真机 P0 优先于本主题全部任务。

### 决策 1 治理形状定稿 β 档
- 一次性扫描 → 217 块含资产句清单 → 人工定去向 → 随重构删除；唯一永久件是 ports 契约守门（`@babel/parser` 直连 + 1 个 `node:test` 用例文件）。不引 ESLint 门禁、不建映射表。
- 理由：方向「裁剪」各审查多数同向；K1 探针经本地实跑坐实（变体 A 配置 214 文件 201 解析 fatal，`errors:0` 为假绿），ESLint 链成本不成立；v2.4 的逐句 ID + 双哈希 + 状态机 + 指令审计器体量与自用定位不符；ports 契约是各来源共同认可、可独立实施的最小交付（实测缺口仅 3 个导出缺 JSDoc）。
- α（纯一次性、零依赖）被否：放弃 ports 守门这一唯一对读代码者有直接帮助的永久件。γ（裁剪版 ESLint + 块级映射表）被否：4 个新增依赖 / 3 项永久测试税与收益不匹配。
- D2–D4：清单为一次性工作产物落 `work/comment-scan-probe/out/inventory.md`；T1 / T2 / T4 全做，T3 维持暂缓；接受「顺手删无强制力」，禁止模式不做，仅当多 AI 代理并行改动成为常态时再复议。

### 决策 2 承接项 T1 / T2 / T4 照做，符号以代码为准
- T1 `csvCell` 私有化（`learning/services/exportCards.ts`，测试改经 `toAnkiCsv`）、T4 错误边界脱敏测试（并入 `web/test/diagnostics.test.ts`；`sanitizeText` 脱敏实现已存在，只补测试）维持 v2.4 原意。
- T2 订正：v2 稿符号名 `CHAT_MODELS` 在代码库不存在；实际重复点是 `services/providers/config.ts` 的 `ANTHROPIC_MODELS` / `OPENAI_MODELS` 两份字面相同数组，合并为单一事实源、导出签名不变、消费方零改动。
- 唯一新增依赖：`@babel/parser`（devDependency，锁精确版本）。

### 决策 3 文档效力：最终方案唯一入口，12 份稿子归档
- 唯一开工入口：`docs/superpowers/plans/2026-12-29-comment-to-lint-final.md`。
- 归档至 `docs/archive/comment-to-lint/`（只作查证，不作开工依据）：方案 v1、方案 v2.4、v1 审查、v2 审查、Kimi 原审核、Kimi 对抗审查、价值评估、交接就绪度、就绪度对抗审查、同事意见对抗审查、复核的复核、开工导航。
- 此后凡引用上述文件中的编号结论（0/12、α/β/γ 三档、A1/B1/B2/B6-1、K1–K5 等），以归档目录中的文本为准；新工作不得从这些文件直接开工。

### 决策 4 明确不做（对 v2.4 的废弃清单）
- ESLint 9 + `@babel/eslint-parser` 门禁链（含 G 变体）；块级 / 句级映射表、持久 ID、双哈希、重关联、注释状态机；`rule:` / `why:` 前缀纪律与禁止模式；CI 工作流（仓库无 CI，证据最小格式 = 命令 + 退出码 + commit）。
- `docs/handoff.md` / `docs/progress.md` / `docs/tech-debt.md` 对本主题零引用，不新增技术债条目；AGENTS.md 单测计数随 ports 守门用例落地后按实数更新。

---

## ADR-014 桌面 Tauri 2 薄壳 + 本地 Go Learning Runtime：形态与边界（2026-12-31）

> **状态：Proposed / 待 owner 审阅 P0 后生效。** 本批 ADR（014–019）均为设计预案；独立评审通过不等于 owner 批准，亦不构成已实施。所有实际 Tauri / Go / Runtime / 探针代码，须待 owner 审阅并批准 P0 执行方案、且同事给出稳定修复基线后才允许落地；后续真实探针结论用于阶段放行/复评。调研依据：`research/desktop-learning-workbench/repo-baseline.md`、`research/desktop-learning-workbench/desktop-vllm-capabilities.md`。

### 背景
- 现状基线为「纯静态前端 `web/` + 安卓 WebView 薄壳 `shell-android/`」，无自建后端、无账号、无云同步、无服务端留存；学习编排、卡片、复习调度均在前端 web/ 内完成。
- 桌面学习工作台需要浏览器/WebView 无法提供的本地与原生能力：项目目录读取与扫描、Git/worktree、PTY、CLI 拉起、WSL/Docker/SSH 远端编排；现有 web/ 产物的浏览器 API 假设（`document`、IndexedDB、localStorage、rAF、AudioContext、Blob/File）在新壳下需逐项验证。

### 结论（提案，待批准）
1. PC 端复用现有 Web UI，外层为 **Tauri 2 薄壳**；另起一个 **独立本地 Go Learning Runtime**（以侧车方式由壳启动），承担文件读取/扫描、Shell/CLI、Git/worktree、PTY、远端编排等本地执行职责。
2. **壳零业务规则**：Tauri 壳只做窗口、生命周期、文件对话框、落盘与系统集成；不承载聊天/学习规则，不做通道转发，不内置保活服务。
3. **Runtime 是本地进程，不构成后端**：不引入账号体系、不做服务端明文留存；与普通聊天 BYOK 通道凭据、配置、缓存隔离，互不读写。
4. **所有权边界（统一决策）**：DeepChat/Web 独占学习状态与制卡（工作区、问答、检查点、草稿、卡片、复习进度）以及 `SessionPort` / `CardPort`；Runtime 不直接读写 IndexedDB，不建第二套 SRS；P0 阶段既有 DB v12 数据不迁移、不双写。
5. **Runtime 不读聊天 Key**，也不作为普通聊天的转发后端；普通聊天 BYOK 继续走浏览器/WebView 直连（ADR-003 现状不变）。
6. 最小权限口径（待 P0 探针验证）：聊天窗口与学习工作台窗口分别建 capability，学习侧不继承聊天侧权限；不配置任何 `remote.urls`；Shell 仅放行启动 Go Runtime 侧车所需的最小命令集合，`kill`/`stdin-write` 默认不放行；侧车参数按静态位 + 正则 validator 声明，不开放任意参数；PTY 分配/读写/回收全部落在 Runtime 侧（Tauri 官方插件清单无 PTY 插件）。

### 理由
- 本地编排能力只能由本地运行时提供；浏览器 WebView 无子进程/PTY/受控 FS 目录能力。
- 沿用既有壳纪律：壳只做容器、业务规则不进原生层（对齐 ADR-002 / ADR-004 分层方向）。
- 规则纯函数、端口注入、适配层隔离副作用的既有可测纪律，在 Go 侧按同口径延续（本地纯函数 → 本地 Runtime 探针 → 远端执行记录 → 真机/真实模型 四层证据）。

### 备选
- Capacitor 桌面壳；Electron；纯浏览器 + 手动启动本地服务；PWA。均存档备选，理由与缺口待 P0 探针与 owner 拍板时补充对照。

### 影响 / 兼容约束
- 既有 Android APK 为主、同产物支持浏览器的交付现状不变；iOS 仍不做。
- `web/` 既有门禁（type/lint/test/build、无头 Chromium 探针、390×844 截图门禁）继续约束 web/ 产物；Go 侧需另建对应四层验收，证据分层标注，沙箱结论不顶替真机通过。
- 现有 IndexedDB（DB v12）、归档 ZIP v5（兼容 v3）契约不改；跨进程存储迁移/并存策略在另立迁移 ADR 前，Runtime 不得假设可直接读取既有 IndexedDB。
- 任何新壳/Runtime 代码落地前须先有 owner 审阅并批准的 P0 执行方案、且同事给出稳定修复基线；P0 契约探针（侧车 spawn、IPC 选型、PTY 回收、WebView API 兼容、逃逸模糊测试）结论用于阶段放行与复评，不作为代码落地的前置批准门槛。

### 复评条件
- P0 契约探针结论返回：Tauri 2 侧车 spawn 与参数拦截、IPC（stdio 管道 / localhost socket）选型与窗口关闭回收、PTY/子进程回收是否干净、现有 web/ 产物浏览器 API 兼容面。
- 同事修复期间的稳定基线闭环（既有待真机/待修复项不被写成已验证）。
- 目标 Windows 实机与其他目标平台矩阵核实后再定打包范围。

### 回退
- 本 ADR 未批准前，可整体放弃桌面壳，维持 web/ 浏览器 + Android 壳现状。
- 已部分落地后，可停用壳与 Runtime；既有本地学习数据不经 Runtime 改写，回到纯前端本地存储与 ZIP 归档通路。

### 与旧 ADR 的关系
- **有限复评 ADR-005 决策 2**：该条「不做桌面原生壳（Tauri / Capacitor 桌面端）」的桌面壳形态条款，由本 ADR 提案有限 supersede（待 owner 批准后生效）；**iOS 仍不做**，Android APK 为主、同产物浏览器现状不变。
- **有限复评 ADR-004**：「JavaScript 为主」的语言选型仅对新增本地 Go Runtime 范围例外；web/ 规则层纯函数、可测、单向依赖纪律不变。
- **有限复评 ADR-002（形态条款）**：新增 Tauri 2 桌面壳是既有「WebView 薄壳」形态的扩展；「不做自建后端 / 不做服务端明文业务」结论不变，本 ADR 不引入通用应用后端。
- **有限复评 ADR-003（适用范围限定，非普通聊天改道）**：Runtime 自持出站属新域（学习工作台本地/远端编排），不属浏览器直连口径；普通聊天 BYOK 仍走浏览器/WebView 直连，ADR-003 对普通聊天的结论不变，Runtime 不作普通聊天转发后端。

---

## ADR-015 Runtime 账号 / Adapter / 凭据隔离（2026-12-31）

> **状态：Proposed / 待 owner 审阅 P0 后生效。** 独立评审不等于 owner 批准；下列账号与 Adapter 方案均未实施。调研依据：`research/desktop-learning-workbench/runtime-capabilities.md`、`research/desktop-learning-workbench/learning-sync-security-design.md` §9。

### 背景
Runtime 出站涉及 Git/SSH/Docker/远端 vLLM 及外部 CLI/引擎（Claude Code、OpenAI Codex CLI、Gemini CLI、DSH）。既有工程纪律为 Provider 显式切换、凭据按通道隔离、不隐式继承混用、能力位短路、零自动重试（ADR-005 决策 4；ADR-012 决策 2）。调研已核对各 CLI 官方登录方式、凭据落盘位置、隔离 seam 与未证实项；多账号同进程并发切换、部分 CLI 凭据存储加密细节仍属待 P0 探针验证。

### 结论（提案，待批准）
1. **账号中心只存元数据**：`accountRef`（本地稳定引用，不跨设备复用为身份凭证）、别名、kind、authMethod、capabilities、ownerMode、配置根引用、linkedAt/lastUsedAt。**不存**明文令牌、密码、私钥、SSH 私钥、Cookie、Authorization 值、自定义额外请求头值或端点完整秘密配置。
2. **秘密留官方配置或 OS 钥匙串**：登录走官方 OAuth 或官方 CLI 流程；本工程不自建登录页、不自管口令、不保存明文账号密码；不在 WebView 内做完整 OAuth；回调/令牌存储位置以官方能力为准，未核实前不落地。
3. **禁止自动换账号 / Provider / 工具**：401/403/超时/Provider 错误不触发自动换账号、自动换通道、自动重试到另一通道；切换必须是显式用户操作；失败归因交用户处理。
4. **Adapter 分立**：Claude Code、Codex、Gemini、DSH 各自独立 Adapter；DSH 仅为可选出站适配器候选、**非核心依赖**，当前不进主路径；**dsh-go 是桌面壳不是引擎/协议层**，不作 Adapter、非引擎，其与上游共享 `~/.dsh` 的形态与本工程凭据隔离目标不一致，接入前需另行评估。
5. **Runtime 凭据与聊天 BYOK 凭据分库存放**：互不引用、不读写；Runtime 不读取、不缓存、不转发聊天 BYOK 的 Key 与自定义头；vLLM 本地/远程端点作为独立 Provider 配置项，默认不启用。**残余风险（H3）**：Go 侧车与 Web 进程在同一 OS 用户下运行，进程之间无 OS 级隔离保证；Runtime 受控 API/执行路径必须拒绝 WebView 数据目录、凭据目录、密钥目录访问；但应用层 deny 不能拦截或证明侧车任意 OS 系统调用不可读——L2 探针只证明 API 层拒绝，不宣称 OS sandbox；Tauri capability/FS 与最小权限仅为应用层缓解，不构成跨进程强制边界。该隔离残余风险须由 owner 接受，真正强制边界待另案 OS sandbox / 安全存储方案；未加强前按契约纪律 + 探针用例（侧车受控路径读取聊天密钥键值/对应文件被拒）约束。
6. **学习数据与账号解耦**：卡片、检查点、草稿等学习实体不绑定账号身份；账号解绑/退出不删除本地学习数据；`accountRef` 仅作元数据与审计引用。
7. **接入门禁（硬准入）**：任一外部 CLI/引擎接入前先过 P0 契约/Fake 门禁，且对应真实 Adapter 分层探针未过不得启用；未过项对应 Adapter 禁用。准入项除登录方式、落盘位置与权限、无头/非交互、会话恢复、事件/流式、结构化输出、MCP、多账号隔离外，另含：
   - 默认遥测/日志/崩溃上报关闭，或经显式确认可接收；
   - 多账号/多配置根隔离实测通过；官方 keyless 多会话不可隔离时，禁止以单 Adapter 挂多账号；
   - 受控工作区根内及向上路径不得存在 `.env` 类秘密文件；Adapter 启动前探测并拒绝加载，CLI 支持的禁用 dotenv 加载参数纳入配置根。

### 理由
- 规避账号风控与凭据跨通道混用；延续既有「凭据不下发、诊断导出脱敏」硬约束。
- 各外部引擎协议/事件/凭据模型差异大，分立 Adapter 避免把聊天 Provider 门面与外部 CLI 会话耦合。
- 调研事实：官方 CLI 凭据多落官方配置目录或系统钥匙串；同 OS 用户进程对凭据 store 不构成隔离边界；多账号隔离强度多数未由官方文档证实。

### 备选
- 统一单凭据存储；把外部 CLI 会话并入聊天 Provider 通道；复用 dsh-go 桌面壳。均被否为方向：与凭据隔离目标和既有通道纪律冲突，存档备查。

### 影响 / 兼容约束
- 审计/诊断事件只记别名与 `accountRef`，不记秘密与原始报文；秘密不进源码、日志、截图、导出、同步包、交付包。
- 各 Adapter 凭据独立配置根；一个会话绑定一个活动账号，不在同一会话混用两个账号的凭据与上下文。
- 外部 CLI 版本/协议差异由 Adapter 边界吸收；学习编排层不感知底层协议差异。

### 复评条件
- P0 阶段仅过契约/Fake 门禁，不构成真机准入；真实 Adapter 分层探针（真机/真实账号）另过：各官方登录流程在桌面壳内可达性、凭据落盘权限边界、多账号隔离强度、无头拉起与会话恢复；硬准入项逐项过探针：默认遥测/日志/崩溃上报关闭或显式确认、多账号/多配置根/keyless 隔离实测、工作区及向上路径 `.env` 探测拒绝；侧车受控路径读取聊天密钥键值/对应文件被拒用例。
- 官方文档/协议更新；DSH 从 Developer preview 转稳定、破坏性变更收口后再评估其 Adapter 优先级。

### 回退
- 未接入前移除对应 Adapter 位；已接入的 Adapter 可显式禁用，秘密留在官方配置/钥匙串，不被工程读取或搬运。
- 放弃外部 CLI 路线，回到线上 API BYOK 现状。

### 与旧 ADR 的关系
- 对齐并继承 ADR-005 决策 4（显式切换、凭据隔离、能力位短路、零自动重试）与 ADR-012 决策 2（失败零写入、不跨通道/自动重试）。
- 不改变 ADR-003：普通聊天浏览器/WebView 直连 BYOK 继续适用；Runtime 出站不构成聊天通道转发。
- 不放宽 ADR-008/009/010/011 既有存储、事务、级联与归档口径。

---

## ADR-016 ExecutionProfile 与 ToolOwnership 仲裁（2026-12-31）

> **状态：Proposed / 待 owner 审阅 P0 后生效。** 独立评审不等于 owner 批准；执行画像与工具归属仲裁尚未实施。调研依据：`research/desktop-learning-workbench/repo-baseline.md` §3；`research/desktop-learning-workbench/learning-sync-security-design.md` §8；`research/desktop-learning-workbench/runtime-capabilities.md` §9。

### 背景
现有执行画像分散在 `ActiveProvider`、`ProviderCapabilities`、`CreateMessageRequest`、`SvgLoopConfig` 等处，超时口径不一（Composer 30s、SVG 双预算池、聊天流无固定墙钟）；服务端工具（`deepseek_web_search`/`deepseek_read_url`）与运行时自持产物（SVG 审查、apkg 打包、导出）之间缺显式工具归属表。仓库中不存在 `AgentRuntimePort`/`ExecutionProfile`/`ToolOwnership`/`RunEvent` 等既有符号，本批为新增概念提案。

### 结论（提案，待批准）
1. **ExecutionProfile（执行画像）**：统一画像字段集候选——通道/模型/能力位/thinking/tools/超时/预算池默认值与覆写规则；具体字段集与默认值待 P0 探针冻结。学习编排层只消费归一化内部事件，不感知协议差异。
2. **ToolOwnership（工具归属）**：`web_search`、`read_url` 及后续同类联网工具，在每个会话内**单 owner**，三选一：
   - `deepchat_tool`：经当前活动聊天 Provider 通道发起，工具事件按既有 `web_search_tool_result`/`web_fetch_tool_result` 归一进证据链路；
   - `runtime_native`：由 Runtime 自有出站与自有凭据执行，结果清洗后回注为 Evidence，DeepChat 通道不附带该工具调用；
   - `offline`：本会话不发起任何联网工具调用，仅用本地已有材料。
3. **仲裁规则**：
   - 单 owner：同一时刻不允许 DeepChat 工具模式与 Runtime 原生模式并行发同一工具；
   - 显式归属：owner 在会话开始或材料来源明确时由显式选择确定，归属决策记为 RunEvent（`owner_switch`/`account_attach`）；
   - **UNASSIGNED 拒绝工具**：会话处于 `UNASSIGNED` 时联网工具调用默认拒绝，不发起 deepchat 通道工具，直到显式归属；
   - 禁止自动换绑：错误事件不自动改变 owner/account/Provider/Adapter；仅允许确定性进入 `OWNER_BLOCKED` 或保持当前 owner，退出阻塞须人工确认；
   - **错误码确定性映射**：401/403、能力不匹配/三源冲突、`RUN_PROCESS_LOST` → `OWNER_BLOCKED`（阻塞原因码按上条归类）；超时、`CHANNEL_UNAVAILABLE` 保持当前 owner，对应 run 终止，不自动切换；
   - **原因码分类**：凭据/配置根目录串扰事件记 `CREDENTIAL_ROOT_CROSS_ACCESS`（阻塞、零出站），不归 `OWNER_CONFLICT`；`OWNER_CONFLICT` 仅用于同会话并发 owner 归属争抢，处置为拒绝本次切换、当前 owner/state 不变，**不进入 `OWNER_BLOCKED`**；必需能力不匹配/三源冲突一律记 `CAPABILITY_UNSUPPORTED`。
   - **能力有效值裁决**：有效能力 = ExecutionProfile 请求 ∩ 账号允许 ∩ 探针 `probe.supported === true`；任一必需能力 unknown/false/三源不一致即阻塞（`OWNER_BLOCKED`），零出站；
   - **在途计数与切换前置**：`pendingRuns` 为非 terminal run 数，另有 `pendingToolCalls` 计数；切换须双 0（`pendingRuns=0` 且 `pendingToolCalls=0`）+ 工具结果排空 + 进程回收完成；切换后不把旧通道上下文带到新通道；
   - **重启/重连恢复**：进程重启或 IPC 重连后，旧在途 run 标记丢失并阻塞，经人工恢复；owner 状态未持久化时回 `UNASSIGNED` 并阻塞在途工具；
   - `OWNER_BLOCKED`（账号/通道/Runtime 未就绪）退出必须显式确认，未确认前不自动恢复。
4. 状态机候选：`UNASSIGNED → DEEPCHAT_TOOL / RUNTIME_NATIVE / OFFLINE`；阻塞 → `OWNER_BLOCKED`；迁移由当前状态 + 事件类型 + 就绪标志 + 显式操作标志确定性输出；判定为纯函数，可 Node 单测。
5. 工具 owner（谁执行工具）与 Provider 切换（模型对话走哪条通道）相互独立，但都遵守显式操作、凭据隔离、不自动重试原则。

### 理由
- 补齐现有契约映射缺口：服务端声明工具与客户端自持产物需显式分界，工具结果以事件/证据回写。
- 防账号/工具混淆威胁；规则纯函数化对齐 ADR-004 可测纪律。

### 备选
- 并行双 owner；错误自动降级到另一 owner；离线自动降级。均被否：与单 owner、显式切换、零自动重试纪律冲突，存档备查。

### 影响 / 兼容约束
- 服务端工具结果不进入卡面；证据归一沿用 `collectWebSources`，只留 HTTP(S) 来源。
- 既有聊天域工具声明/归一行为不变；新仲裁只作用于新 Runtime 学习链路与会话级归属。
- 状态机与画像规则落纯函数；副作用（出站、回注清洗）收口到适配层。

### 复评条件
- P0 探针验证 Runtime 原生工具出站、凭据隔离与回注清洗口径；真机下 owner 显式切换、离线模式不发起联网工具、能力禁用入口不跨通道发起。
- 状态机闭合用例：UNASSIGNED 首回合拒绝工具；401/403/能力不匹配/三源冲突/`RUN_PROCESS_LOST` 阻塞、超时/`CHANNEL_UNAVAILABLE` 停留且 run 终止；双 0 + 结果排空 + 进程回收后才允许切换；重启/重连旧在途 run 标丢失并阻塞；能力不匹配/三源冲突记 `CAPABILITY_UNSUPPORTED` 并零出站；配置根/凭据目录串扰记 `CREDENTIAL_ROOT_CROSS_ACCESS`，不记 `OWNER_CONFLICT`；归属争抢记 `OWNER_CONFLICT`，拒绝本次切换、当前 owner/state 不变且不进入 `OWNER_BLOCKED`。

### 回退
- 放弃 `runtime_native` owner，工具仅保留 `deepchat_tool`/`offline`；状态机回退到现有聊天域工具策略，既有行为不受影响。

### 与旧 ADR 的关系
- 对齐 ADR-005 决策 4 能力位短路与显式切换纪律；对齐 ADR-012 决策 1（证据只保留已提供依据）与决策 2（失败零写入）。
- 不改变现有 Provider 门面与统一内部事件模型；本 ADR 新增的是归属与仲裁层，不另造协议通道。

---

## ADR-017 RunEvent → Evidence → Checkpoint → sealed Draft → 人工确认学习链（2026-12-31）

> **状态：Proposed / 待 owner 审阅 P0 后生效。** 独立评审不等于 owner 批准；新链路实体与人工闸门尚未实施。调研依据：`research/desktop-learning-workbench/learning-sync-security-design.md` §1–§6；`research/desktop-learning-workbench/repo-baseline.md` §1.5、§3。

### 背景
现有成卡链路：对话候选为面板内存态、确认前零写库；定稿经 `createDraftCards`/`confirmCandidate` 入库；SVG 草稿只在任务内存。新 Runtime 链路需要事件溯源、证据容器、检查点生命周期与封存草稿，以承载 teach-first、track、I/We/You-do、费曼复述、项目扫描与卡片门禁。

### 结论（提案，待批准）
1. **新链路实体顺序**：`RunEvent`（不可变运行事件）→ `Evidence`（清洗、归一化、可溯源证据）→ `LearningCheckpoint`（阶段汇总 + 门禁判定）→ `CardDraft`（`draft` → `sealed`）→ **人工确认** → `FlashCard`。
2. **强制人工闸门**：新 Runtime 学习链路产出的**全部** CardDraft（`manual` / `semi_auto` / `auto`）在 `confirmed` 之前均为草稿态：不进复习队列、不参与调度计算、不转 FlashCard；人工确认是转正唯一入口。`composer` 只标注生成方式，不构成免确认依据；`manual` 草稿 AI 调用次数必须为 0。
3. **封存（sealed）口径**：草稿定稿封存为 `sealed` 后才进入可选同步范围（见 ADR-018）；未封存草稿、编辑缓冲与面板瞬态只存本机，不同步。
4. **门禁判定顺序（规则层纯函数可测）**：通道就绪性 → 回合完成态（复用既有 Eligibility：done/正文/非 refusal/非模板/非 tool-only/stopped 口径）→ 证据充分性 → 教学阶段 → 复述闭环 → 净化通过 → 结构契约；任一前置不满足即拒绝，带 `reasonCode` 落检查点与审计事件。
5. **不变量**：锚点向上完整回溯，断链标 `orphan` 不自动重绑；成卡瞬间快照冻结；幂等唯一、并发按幂等键串行合并；门禁拒绝/AI 失败/所有权阻塞/账号未就绪均零写入，校验失败整体回滚；聊天域与学习域实体、幂等键、级联删除互不串扰；检查点封口后新增 Evidence 只能开新检查点；检查点不存调度进度，调度只存在于卡片实体。
6. **旧聊天链路兼容事实**：既有聊天域沿用历史全局策略与会话覆盖位（ADR-008 决策 2、ADR-009 决策 2），存在自动/半自动成卡直入正式卡或先入候选的旧行为。该口径仅限旧域，**不得外推**到新 Runtime 学习链路，也不构成绕过人工闸门的依据；两套适用边界在落地设计稿再次显式登记。
7. **教学法吸收**：teach-first（可教学判定）、track（轨迹留痕）、I/We/You-do（`teachingPhase ∈ {modeled, guided, independent}`）、费曼复述（`retellState`）、项目扫描（Runtime 扫描材料经证据清洗后入 Evidence）、卡片门禁（未过门禁不成卡）。**只吸收方法**：调度沿用自有 SM-2 变体（不引入 FSRS 参数集），学习材料用自有实体存储（不采用 Obsidian vault 文件格式或其插件数据结构）。
8. **链路标记隔离**：每个回合/QA 记录携带 `chainKind ∈ {legacy_chat, legacy_learning, runtime_learning}`；旧聊天 digest 钩子与旧自动/半自动成卡策略只接受旧链路标记，不得处理 `runtime_learning`；新链路回合不触发旧 digest、不产生旧卡，作为 sealed Draft → 人工确认闸门的旁路防护。
9. **草稿生命周期**：`sealed` 后不可回退 `draft` 改稿；确需改稿时生成新草稿 ID 并经 lineage 关联来源；`discarded` 草稿的幂等键/指纹不得被后续新草稿静默复用；丢弃草稿级联取消关联子草稿。

### 理由
- 既有候选/零写入口径在新链路上游收紧为事件溯源 + 检查点 + 封存草稿；参照 learn-everything 的卡片门禁与状态诚实口径（仅方法参照，不照搬其调度与数据源）。
- 证据清洗、来源追溯、不可信数据处置复用既有 `cardEvidence.ts`/`svgSanitize`/DOMPurify 链，不另造规则。

### 备选
- auto 草稿免确认直入正式卡；以检查点持久化替代人工确认闸门；引入 FSRS 参数集或 Obsidian 数据形态。均被否：与人工闸门、自有调度/存储边界冲突，存档备查。

### 影响 / 兼容约束
- 既有 `FlashCard`/`CardGroup`/`LearningWorkspace`/`LearningQa` 字段与调度字段语义不变；新实体本地存储落点、DB 版本升级在落地设计稿登记，本轮不写实现代码。
- 归档 ZIP v5（兼容 v3）契约不变；SVG 结构守卫 + DOMPurify 白名单、不做 SVG→Mermaid、未知视图类型拒绝等纪律不变。
- 门禁/仲裁/合并/脱敏规则落纯函数可 Node 单测；适配层隔离副作用。

### 复评条件
- P0 探针：实体落库与回读、导入往返同幂等键不重复建卡、仅 sealed 草稿进入同步候选、归档兼容（v5 往返/v3 可读）、净化链无头通过；真机 WebView 存储升级与旧数据不被迁移改写。
- 链路与生命周期用例：`runtime_learning` 回合不触发旧 digest、不产生旧卡；`sealed` 不可回 `draft`；改稿新 ID + lineage；`discarded` 草稿幂等键/指纹不被后续新草稿复用。

### 回退
- 未落地前不新增实体；已落地后新链可停在检查点/草稿态，不转正卡片；旧聊天域策略不受影响。

### 与旧 ADR 的关系
- 继承 ADR-008 决策 1（锚点二分）、决策 4（学习四存储）；ADR-009 决策 3（SVG 净化）、决策 4（归档幂等）；ADR-010 决策 2（两阶段事务）；ADR-011 决策 2（单一 IDB 事务）；ADR-012 决策 1（不补无依据事实）、决策 2（失败零写入）、决策 3（软删显式恢复）。
- **有限收紧**：新链路把人工闸门收紧为「所有草稿（含 auto）必须确认才转正」；旧聊天自动成卡策略按兼容事实单列，本 ADR 不废除旧域策略。

---

## ADR-018 可选 E2EE 同步（默认关闭，P5 复评）（2026-12-31）

> **状态：Proposed / 待 owner 审阅 P0 后生效。** 本 ADR 为对旧「无云同步」条款的**有限复评预案**，独立评审不等于 owner 批准；未批准/未实施前工程维持现状。调研依据：`research/desktop-learning-workbench/learning-sync-security-design.md` §7、§10、§11、§12；`research/desktop-learning-workbench/repo-baseline.md` §4。

### 背景
现状基线：无账号、无云同步、无推送、无服务端留存（ADR-002；AGENTS.md §4 约束 6）。设计方向包含可选端到端加密同步学习实体副本；该能力与旧条款存在有限冲突，其余「不引通用应用后端、不做服务端明文业务」结论不变。本地 Go Runtime 是本地进程，不构成通用应用后端；若未来同步链路选自建密文中继服务（仅转发/存储密文、不持有明文、不做服务端明文业务），该中继形态属于另案批准范围，不在本 ADR 默认落地范围。

### 结论（提案，待批准；默认关闭）
1. **可选 E2EE 同步默认关闭**；owner 批准本 ADR 且 P5 实施方案另行获批前，不实现任何同步链路。本 ADR 不构成立项批准。
2. **同步白名单（仅封存/已确认实体）**：学习工作区、问答版本、检查点、**sealed 草稿**、卡片、卡组、复习历史（按合并规则）；归档 ZIP 继续走本地文件导入/导出，不经云端。
3. **不同步项**：未封存草稿/编辑缓冲/面板瞬态；审计事件；离线队列内部态；诊断原始报文与错误现场；附件/图片二进制（默认按哈希引用，对端缺原件时保留 hash 引用并显示 orphan 占位/不可用状态，不伪造成可显示，不静默复制二进制）；`accountRef`/别名/能力声明在同步打包前剥离（默认不同步），未来如需同步另批批准，且禁止别名换绑（对端解析不到本地条目按未绑定处理，实体不换绑、不显示别名；别名冲突以 `accountRef` 为准转人工）。
4. **字段级禁区（schema 白名单驱动打包，而非事后剔除）**：
   - 一切秘密：API Key、令牌、密码、私钥、SSH 私钥、Cookie、Authorization 值、自定义额外请求头值、`HF_TOKEN` 类环境令牌；
   - 代码依赖（依赖清单、可再产物、锁文件）与构建缓存（构建目录、编译缓存、中间产物）；
   - 设备本地专属态（本地绝对路径、本地端口、临时路径、本机环境变量）；
   - 运行时临时态（暂存事务、未封存草稿、连接会话缓存、面板瞬态）。
5. **E2EE 目标口径**：云端只见密文；服务端不参与明文加密密钥的生成与保管。密钥派生、信封封装、轮换、设备撤销与跨设备分发形态，在选型前必须以官方/一手规范核实；本轮不指定算法与库；纯静态 + 薄壳环境下的钥匙串/安全存储能力属待验证项。
6. **冲突合并总则（per-entity versionVector）**：不可变版本记录（RunEvent/Evidence/问答版本）只追加、不覆盖；每实体携带版本向量（分量取参与设备 `deviceId` 并集，缺失分量按 0），**严格支配（happens-after，非分叉）才自动应用**；向量等值按幂等键去重；其余分叉（含修订号更高）必须标冲突待人工核对，不静默二选一、不做无条件 last-writer-wins；`revision` 仅本地单调递增，不参与跨设备胜负判定；调度字段以完成本次复习的设备为准、本机进度优先、只补本机为空；教学阶段/复述状态等规则态由规则层按合并后轨迹重算；墓碑与更新分叉时墓碑优先于实体复活。
7. **墓碑防复活**：软删回填 `deletedAt`，同步包携带墓碑（实体类型 + ID + 删除时间 + 版本向量/逻辑时钟）；对端未同步过该实体也登记墓碑。每实体至多一个当前活动墓碑；再次删除时生成新 `tombstoneId`、`generation` 递增，旧墓碑以 `supersededBy` 标记为已取代。普通 update 即使版本向量严格支配墓碑也不自动复活被删实体；仅用户显式 restore，且 `restoreOf` 匹配当前活动墓碑、新向量严格支配当前活动墓碑、携带新幂等键时才恢复，恢复记录新增 `generation` 并留审计；`restoreOf` 查无、不匹配、指向已取代/已清理/非活动墓碑的，记 `RESTORE_INVALID`，不复活；实体被物理清理后只能新建实体 ID，不能复用旧 ID。分叉场景墓碑优先于实体复活。空向量仅用于本地草稿，不得入队/信封。物理清理前置：① 当前全部在册设备均已确认收到墓碑（回执记入 `acknowledgedDeviceIds`），或 ② 持有该记录的旧设备已下线/撤销达明确世代替换期限且满足可验证替换条件；未达条件墓碑继续保留并压过旧实体复活；物理清理留审计事件。
8. **重放幂等与批次原子提交**：每条记录带幂等键、实体类型、实体 ID、版本向量/逻辑时钟、最后修改设备；同幂等键已存在且向量被本地支配、或非明确因果后继的重放跳过；严格支配、非分叉的修订应用一次；分叉修订即使修订号更高也不自动应用，转人工核对清单。同步批次两阶段：阶段一只读快照/校验/合并出计划不触达主存储；阶段二单批原子提交，任一失败整批回滚，不留「部分已提交」半状态；**不采用**逐项已提交不回滚口径。离线队列本地先持久化后入队、按序出站；队列状态统一为 `pending`/`applied`/`conflict`/`quarantined`/`cancelled`：`conflict` 为分叉待人工核对，`quarantined` 为持续失败隔离区，二者区分；隔离区可见可重试可丢弃。队列有容量上限，满时阻塞 sync-eligible mutation（显式拒绝/回滚并提示），或经显式操作关闭同步转本地-only，不静默丢操作；队列内容、序列号、隔离状态只存本机，不进同步包与归档 ZIP。
9. **独立门禁**：密钥模型、设备撤销、冲突合并、墓碑防复活、附件哈希复原均需独立门禁；未过不启用同步。

### 理由
- 多设备复习有可选需求，但必须以默认关闭、字段禁区、E2EE 目标与独立门禁约束；延续既有导入幂等口径（本机进度优先、只补空、不覆盖）。
- 威胁模型：凭据泄露（T1）、进度被远端陈旧覆盖（T2）、服务端/中间人（T3）、重放/重复应用（T7）、离线队列污染（T8）。

### 备选
- 自建密文中继服务（仅存/转密文、不做服务端明文业务，如选用属另案批准）；第三方同步服务；设备直连；纯本地 ZIP 归档（现状，继续为默认）。传输形态与服务归属在一手核实前不选型。

### 影响 / 兼容约束
- 服务端不留明文；审计默认仅本地留存；附件二进制默认不同步。
- 同步不流转普通聊天 BYOK 凭据；聊天域实体不进入学习同步白名单。
- 落地时字段禁区由 schema 白名单执行；禁区字段在 schema 层拒绝入包。

### 复评条件（P5）
- 先完成 P0–P4 与真机双设备验证；E2EE 密钥机制一手依据核实；版本向量/因果元数据字段与时钟选型在 P0 契约冻结，选型冻结前分叉合并用例不宣称可验收；安全验收 A1–A9（纯函数）、B1–B6（无头探针）、C5（真机双设备）分层通过后再立项。
- 传输形态/服务归属合规性与自用定位适配性核实后再定。

### 回退
- 取消同步后回到纯本地 + ZIP 归档；本地学习数据保留。已同步密文的处置（远端副本删除、密钥作废/轮换）在落地 ADR 中写明；离线设备旧记录不得在回退过程中复活本地实体。

### 与旧 ADR 的关系
- **有限复评旧「无云同步」条款**：仅由本 ADR 对可选 E2EE 同步做默认关闭的有限复评（对应 ADR-002 形态口径与 AGENTS.md §4 约束 6 中的云端同步部分）；**未批准/未实施前，无账号、无云同步、无推送、无服务端留存现状不变**。「不引通用应用后端、不做服务端明文业务」保留；自建密文中继（如未来选用）仅存/转密文、不持明文，其形态、安全边界与责任归属属另案批准，不构成本 ADR 默认放行。
- 不改变 ADR-008/009/011 既有存储、事务、级联与归档保护条款；同步不引入聊天 BYOK 凭据流转。

---

## ADR-019 远程 Linux GPU / vLLM 实操路径（2026-12-31）

> **状态：Proposed / 待 owner 审阅 P0 后生效。** 独立评审不等于 owner 批准；vLLM 链路尚未实测、未实施。调研依据：`research/desktop-learning-workbench/desktop-vllm-capabilities.md` §3、§4.5。

### 背景
vLLM 官方口径：Quickstart 前置 OS 为 Linux；不原生支持 Windows（WSL/社区 fork 不在官方保证范围）；GPU 后端需 Linux + 指定 compute capability；CPU 后端仅基础推理、定位轻量兜底。当前未取得可用 GPU 的验证证据；无 GPU 或无验证证据时不宣称完整闭环，本地 CPU/WSL 仅按开发联调口径看待。

### 结论（提案，待批准）
1. **vLLM 候选优先方向：远程 Linux GPU 主机**：SSH 接入 → 远端 Docker/NVIDIA runtime 部署官方镜像 `vllm/vllm-openai` → OpenAI 兼容 API 出站。在 SSH 可达与指纹核验、Docker/NVIDIA runtime 可用、模型加载成功、`/v1/models` 与 `/v1/chat/completions` 真实返回等证据达标前，不宣称完整闭环。目标机如后续核实具备兼容 GPU，可另案完成同等真实验收后宣称；当前无 GPU 或无验证证据，不宣称完整闭环。
2. **本地 CPU / WSL2 仅作开发联调或最小模型冒烟**，结论单独标注；无 GPU 或无可用 GPU 验证证据时不宣称完整 GPU 推理闭环，不以 CPU/WSL 结果顶替任一 GPU 路径的真实验收证据。
3. **安全与暴露面口径**：
   - 远端 vLLM 端点默认绑定内网/localhost，不直连公网；跨网访问经受控隧道或反向代理 + 鉴权；
   - `--api-key`/`VLLM_API_KEY` 不覆盖全部端点，不单独依赖该鉴权；`torch.distributed`、KV cache 等内部并行端口不暴露公网；
   - SSH 主机密钥指纹核验不可关闭（`known_hosts`/`StrictHostKeyChecking`），不关闭主机校验；
   - 远端容器优先非 root 口径；单服务进程单模型，多模型/多实例由 Runtime 进程编排，不在 vLLM 单进程内假设；
   - Runtime 不持久化远端主机口令；前端不传入远端命令与凭据。
4. **独立配置项**：vLLM 本地/远程端点作为 Runtime 独立 Provider 配置项，默认不启用；其连接凭据、端点与聊天 Provider 通道互不引用，通道切换不共用会话与缓存（纳入 ADR-015 凭据隔离、ADR-016 画像/仲裁）。
5. **证据边界**：本轮未接触任何远程 Linux GPU 主机、未拉取镜像、未加载模型、未发起推理请求；上述链路为官方文档口径，全部环节待 P0 契约探针验证。

### 理由
- 官方事实：V-F1（OS/Python 前置）、V-F2（GPU 后端 Linux、不原生支持 Windows）、V-F3（CPU 后端轻量兜底）、V-F6（OpenAI 兼容、单进程单模型）、V-F7（鉴权局限）、V-F8（网络隔离与安全建议）。
- 候选优先方向为远程 Linux GPU；SSH/Docker/模型加载/端点真实返回等证据达标前不宣称闭环；目标机如后续核实具备兼容 GPU，可另案完成同等真实验收后宣称；当前无 GPU 或无验证证据时不宣称完整闭环。

### 备选
- 本机/目标机 GPU（目标机如后续核实具备兼容 GPU，可另案完成同等真实验收后宣称，当前未核验）；WSL2 GPU 直通（官方不保证，待探针）；社区 Windows fork（成熟度不保证）；纯线上托管 API 模型（不经自托管 vLLM，回到 BYOK 现状）。

### 影响 / 兼容约束
- 远端执行命令走 SSH 白名单清单；远端脚本/参数由 Runtime 生成，不接受前端直接指定远端命令；脚本内容与模型名走受控枚举。
- 接入前完成逃逸模糊测试（路径 `..`、符号链接、命令分隔符、超长参数）。
- 本地/远程 GPU 路径执行证据均须记录：主机角色、OS、驱动/容器镜像、模型名、端点、时间戳、返回状态码与脱敏后关键日志。

### 复评条件
- P0 探针：SSH 可达性与主机指纹核验；远端 Docker/NVIDIA runtime 可用状态；模型权重下载与加载成功；`/v1/models`、`/v1/chat/completions` 真实返回；端口暴露面与网络隔离实测；远端资源实际可得性。
- 若改走目标机本地 GPU 路径，须完成与远程 Linux GPU 路径同等层级的真机/真实模型验收（模型加载、端点真实返回、性能与暴露面），未达同等验收前不得宣称完整闭环。

### 回退
- 放弃 vLLM 本地/远程自托管，回到线上 API BYOK 现状；远端主机、容器与模型缓存配置不写入工程交付包。

### 与旧 ADR 的关系
- 不改变 ADR-003：普通聊天浏览器/WebView 直连 BYOK 继续适用；远程 vLLM 不是聊天通道转发后端。
- 纳入 ADR-015 凭据隔离与 ADR-016 执行画像/工具仲裁；不放宽 ADR-005 决策 4 的双通道、显式切换、凭据隔离纪律。

---

### 本批 ADR 关联文档
- 总计划：[`2026-12-31-desktop-learning-workbench-master-plan.md`](2026-12-31-desktop-learning-workbench-master-plan.md)
- P0 执行计划：[`2026-12-31-desktop-learning-workbench-p0-execution-plan.md`](2026-12-31-desktop-learning-workbench-p0-execution-plan.md)
- 调研依据：[`repo-baseline.md`](research/desktop-learning-workbench/repo-baseline.md)、[`runtime-capabilities.md`](research/desktop-learning-workbench/runtime-capabilities.md)、[`desktop-vllm-capabilities.md`](research/desktop-learning-workbench/desktop-vllm-capabilities.md)、[`learning-sync-security-design.md`](research/desktop-learning-workbench/learning-sync-security-design.md)
