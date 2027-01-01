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

## ADR-014（2026-01-01）：会话级 AI 对话成卡（Session AI Carding）定稿口径

> 状态：**已定稿（Owner 对审核推荐解回复「同意，固化下来」）；仅定架构与交互口径，产品代码尚未实现，真实模型与真机效果全部待验证。**
> 唯一施工方案：`docs/2026-01-01-session-ai-carding-design.md`（v2）；v1 审核与收口对照：`docs/review/session-ai-carding-design-review.md`。
> 与既有 ADR 关系：补充 ADR-008/009（来源一致性、策略能力位）、ADR-010/011（纯函数规划 + 原子事务）、ADR-012（AI 失败零写入、软删显式恢复），不推翻其既有链路。

### 决策 1 入口、两个主区域与能力位统一走 `capability.manual`
- 会话级入口放会话页顶部工具栏/「更多」菜单，不挂在单条 assistant 消息上；保留既有单回复 `InteractiveCardPanel` 与手动/半自动/自动成卡链路不动。
- UI 为**两个主区域**：上部可滚动卡片区（内嵌可折叠 slim 修订日志、新候选子区、旧卡子区），底部固定成卡指令输入区。
- 入口与服务双层受 `capability.manual`（`cardsEnabled && manualCardAllowed`，且会话 override 非 `off`）约束，不用 `autoMemoryEnabled`；确认服务在规划前与提交前各复核一次策略，拒绝时零写入。
- 打开面板只做本地旧卡召回，不自动调用模型；用户点「整理本次对话」或发送指令后才调 Composer。

### 决策 2 单一草稿正本、确认前零卡片库写入、整批输出 + revision 回滚
- 只维护一份 `activeCandidates`（全部未确认草稿唯一正本，在新候选区带「未入库」展示），删除 `pendingDrafts` 平行数组；v1 草稿只存按 `sessionId` 隔离的面板内存态，不写 `status='candidate'` 卡、不建空组、不写 `KvPort`。口径统一为「确认前零卡片库写入」。
- AI 每轮返回完整候选表达（`candidates` 的 `keep/rewrite` + `removals`）与 `summary`；不做局部 patch。revision 快照保存完整候选状态、保护提议、确认决策、`transcriptSnapshot` 与 `anchorSnapshot`；回滚通过追加新 revision 恢复历史快照，**只恢复未入库草稿，不回滚已入库卡、不恢复已软删库卡**。
- `removals` **只表示从活动草稿集移除草稿**，禁止携带 `targetOldCardId`；v1 不开放 AI 独立库卡删除建议。
- 解析职责两段分离：`parseSessionCardingOutput(text)` 只做单批 JSON/字段/长度与批内 ID 自洽校验（超限拒绝，不静默 `slice`）；跨轮完备性（上轮每个 `candidateId` 在 `candidates ∪ removals` 恰好出现一次，含 protected）、未知 ID、`source/targetOldCardId` 相对上轮不变与最终 ≤30 由 `applySessionCardingOutput` 校验，失败 all-or-nothing、`reason='invalid_output'`、state 不变。Prompt 预算超限时 `currentCandidates` 永不弹出，最小载荷超 28k 在联网前报错。

### 决策 3 手动保护双层确认：`explicitTarget` 不是授权凭证
- 草稿层：`manualTouched=true` 的受保护候选被 AI `rewrite/remove` 时，未带 `explicitTarget===true` 一律拦截保留；带 `explicitTarget=true` 也只生成「受保护修改待确认」提议（展示 diff、原草稿不动），用户点击接受后才合入；接受后仍保持 `manualTouched=true` 与稳定 `originToken`。普通 `rewrite` 保留原 `selected`，新 `new` 候选默认勾选，derived 候选默认不勾选。
- 库卡层：`FlashCard` 增加 `manualEditedAt?: number`，在 `cardsStore.updateCard` 与 `cardService.confirmCandidate` 实际内容/tags 变更时写入；`isManualTouchedCard` 以 `manualEditedAt` 优先、回退比较 `front/backText` 与 `snapshot`。`replace-old` 目标若受保护，须调用入参 `protectedConfirmedTargetIds` 显式包含目标 ID。

### 决策 4 新旧卡、替换组与跨会话来源规则（补充 ADR-008/009）
- 新卡/旧卡二分：本轮未入库草稿为新卡；仓库内同会话精确关联 ∪ 跨会话 tag OR 命中的非删、非 `candidate`、chat 来源正式卡为旧卡（旧卡区只读，derived 草稿只在新候选区）。标签库存展示值只 trim/折叠空白，比较键另做小写与空格转 `_`，不污染显示文本。
- `replace-old`（新卡入库 + 旧卡软删）仅允许作用于 `sourceKind='chat'`、`status!=='candidate'`、`deletedAt==null`、`groupId==null` 的目标；同一 `targetOldCardId` 的全部当前活动 derived 候选必须整组提交 `replace-old` 才允许软删该目标，部分勾选只能 `create-only`。v1 禁止跨不同 `targetOldCardId` 合并 derived；模式 A 组成员只能 `create-only` 另存独立卡，不在本面板软删。
- 新卡固定独立 B 卡（`groupId=null`，不调用 `resolveChatGroup`，`FlashCard` 无 `mode` 字段），新 ID、`status='new'`、`interval=0`、不继承旧卡 SRS 进度；`replacesCardId` 仅在 `replace-old` 实际软删目标时写入，`create-only` 不写。
- 跨会话 derived 新卡主 `source`（含 `sessionId/questionMessageId/replyMessageId`）与扁平 `sourceKind/sessionId/replyMessageId` 默认继承原旧卡来源（保留 `source.capturedAt`），并记 `derivedInSessionId` 为当前操作会话；已验证的当前会话引用追加到 `sourceRefs`，避免删除当前操作会话 S1 时级联误删来源属于 S2 的卡。`sourceHash` 不继承旧卡，按新卡内容重算。quote 核验不通过（非指定消息子串且全快照非唯一命中）不写入 `sourceRefs`；代表锚点来自候选自身 `anchorSnapshot` 的真实 done Q→A 对，无完整回合时禁生成与确认。

### 决策 5 必选单事务端口与保守软删冲突口径（收紧 ADR-012 在批量确认的行为）
- `CardPort` 新增**必选** `commitCardBatch(plan)`：在单个 `cards` readwrite 事务内先完成全部读校验（`expectedIdempotencyKeys[i]===cardsToPut[i].idempotencyKey` 且批内无重复、目标存在/未删/`updatedAt===expectedUpdatedAt`/未入组/非 candidate、幂等键无既有命中），再写入新卡并按事务内最新对象 `{...latest, deletedAt: plan.committedAt, updatedAt: plan.committedAt}` 软删目标。禁止「顺序写 + 补偿」降级；内存夹具同语义快照回滚。
- 任何 `idempotencyKey` 命中——**包括回收站已软删卡**——本批一律以 `idempotency_conflict` 整批失败、零写入，且绝不软删 `replace-old` 目标（防「旧卡已删、替代卡未建」净丢卡），也不在本批自动复活回收站卡或覆盖其 SRS 字段。显式恢复只能由用户去既有回收站入口操作（比 ADR-012 的显式恢复底线更保守：批量确认不顺带执行恢复）。
- 幂等键复用 `buildIdempotencyKey(source)` 计算并写入 `FlashCard.idempotencyKey` 与 `source.sourceHash`；`discriminator` 纳入候选稳定 `originToken`（非易变 `candidateId`）、`point`、`finalFront` 与 `effectiveTargetOldCardId`，使同 front 不同草稿/不同知识点互不撞键（本链路内规避 TD-033，跨会话语义级去重仍与 TD-033 另议）。
- near-duplicate 前端提示只用非空 `front` 归一指纹相等一条规则（`FlashCard` 无 `point` 字段，不用 `card.point`），仅打非阻断徽标。分层上 wire 类型放 `learning/ports/`（不 import `services/`），纯规则放 `learning/services/` 并纳入 `structure.test.ts` `PURE_MODULES`。
