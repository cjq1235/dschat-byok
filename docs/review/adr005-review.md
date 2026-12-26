# ADR-005 技术路线定稿草案独立复核报告（第十轮）

- 复核对象根：`/home/user/Doubao/chats/729305557991426/chat-app/`
- 复核角色：独立审核 agent，只审不改；未修改产品源码、壳配置、运行产物与方案文档结论；未读取/打印/复述任何 Key 取值。
- 复核日期：2026-12-25
- 复核方式：通读 `decisions.md` ADR-001/002/003/004/005、`architecture.md`、`tech-debt.md` TD-002/006/014、`plan.md`/`progress.md` 2026-12-25 段；对照 `web/src/services/api/client.ts`、`settings.ts`、`parseEvent.ts`、`speech.ts` 现状评估 Provider 抽象可行性；抽查源码/壳/产物 mtime 确认本轮仅改文档。

---

## 1. 总体结论

**APPROVE（草案可按所述边界进入清债与落地实施；OpenAI Provider、壳改名等具体实现另立实现 ADR/任务排期）。**

一句话理由：五项取舍与"自用 BYOK、无后端、可沙箱闭环测试"目标一致，与 ADR-001/002/003/004 及现有分层自洽；草案全程标注"待审核、壳代码未替换"，未写成已落地；现有协议耦合点集中在协议层 client.ts，Provider 端口抽象可行且不破坏单向依赖；风控约束（显式切换、禁自动换道、凭据隔离）方向正确，仅有若干实现层细节需在落地前补设计。

---

## 2. 按复核要点逐条判定

### 要点 1 — 方案合理性：**PASS（含 3 条观察项）**

**路线 A 定稿、B 存档备选（决策 1）**

- 依据：P0–P4 已在路线 A 基线上跑通构建链、50 例纯函数/结构单测、L2/L3/L4 无头与真实模型闭环（见 `p4-review.md`）；React/TS/rspack/zustand 栈封闭在本工程内，未污染 vibe-learning 原生 JS 主线；规则已抽到可 Node 单测的纯函数层。路线 B 仅存档、不投入，复评条件（跨线复用需求 / 维护成本压倒出成品速度）写明于 `decisions.md:86`。
- 判定：与自用、快出成品、可测目标一致 ✅。

**平台：Android APK 为主 + 同产物浏览器，不做原生桌面/iOS 壳（决策 2）**

- 依据：纯静态产物双端复用符合 ADR-002 形态；`decisions.md:92` 明确浏览器链路仅沙箱 Chromium 已验，WebView 内 fetch/流/存储、`file://`/自定义 origin CORS 仍待真机（TD-003/004），未表述为"所有 origin 已保证可打开"。
- 判定：边界如实，未夸大 ✅。

**产品名 / 包名 DeepChat、`com.selfdeep.chat`（决策 3）**

- 依据：debug 保留 `.debug` 后缀（`com.selfdeep.chat.debug`）；release 签名凭据仍外置 `deploy/signing.properties`，壳内不写口令；草案注明命名可论证替换、当前壳代码仍占位。
- 判定：命名与包名段自洽；自用阶段对外可见性影响低 ✅。

**协议：Anthropic 默认 + 可选 OpenAI 兼容 Provider（决策 4）**

- 现有耦合点盘点（`web/src/services/api/`）：
  - `client.ts:15/59-63/68/90/101/123`：Anthropic 基路径 `/anthropic/v1`、`x-api-key` 头、`/models` 校验、Files 上传/删除、`/messages` 流式请求；
  - `parseEvent.ts:28-200`：文本/思考/工具调用/搜索结果/抓取结果/引用增量/`message_start`/内容块等 Anthropic 事件归一；
  - `speech.ts:10/25/56`：ASR/TTS 走 DeepSeek `/v1/tools`，非标准 Anthropic/OpenAI 线路。
- 抽象可行性：端点/鉴权头/payload 构造/SSE 归一/错误归一/Files 能力声明均可收口为协议层 Provider 端口，领域层与展示层不感知通道差异；与 ADR-004「Provider/Storage/Repository 单向依赖、规则纯函数化、壳零业务」一致。
- 风控约束评估：显式用户切换、禁止自动切换 Provider/自动换 Key/跨通道重试、各通道端点/Key/额外头隔离存储且不隐式继承——方向足以规避"自动兜底换道触发风控"的主要风险 ✅。

**功能取舍（决策 5）**

- 保留 ASR/TTS/附件/历史 ZIP 对齐基线；图搜图片墙条件性补做（TD-002）；正文 Markdown 图片维持链接（`markdown/Link.tsx:49` `ImageAsLink` 无 `<img>`）。与基线行为和债册一致 ✅。

**观察项**

- O1：决策 4 未规定 Provider 选择与各通道配置在 KvPort 的键结构、非默认通道的 Key 校验走哪条端点；建议实现 ADR 先定端口接口与配置 schema，再写 OpenAI 适配。
- O2：OpenAI 兼容线在 SSE 事件名、工具调用 schema、思考块、Files 上传、语音工具上未必与 Anthropic 线对齐；映射层工作量与失败面需在实现 ADR 逐项评估，ASR/TTS 现为 DeepSeek `/v1/tools` 绑定，切通道后语音能力可能不可用，应在 Provider 能力声明中显式注明。
- O3：决策 4 称"OpenAI `/v1/chat/completions`"，建议落地时把抽象命名定为通用"OpenAI 兼容 Provider"，避免与某一厂商端点绑定。

### 要点 2 — 一致性：**PASS**

- **与 ADR-001**：决策 1 定稿 A、B 存档；ADR-001 结论旁注明"随 ADR-005 草案提交审核、尚未独立复核通过"（`decisions.md:21`），未把草案写成终局。
- **与 ADR-002**：纯静态 + WebView 薄壳、无后端；决策 2 不做原生桌面/iOS 壳，与形态结论一致。
- **与 ADR-003**：决策 4/一致性约束明确新增 Provider 不改变浏览器直连定位、不在壳内做网络转发、不投入原生保活（`decisions.md:117`）。
- **与 ADR-004**：Provider 端口化、规则纯函数可测、存储/副作用分层不得被新 Provider 破坏、壳零业务（`decisions.md:118`）；与 `architecture.md:29` 单向依赖（展示→领域→协议，领域只依赖存储端口）一致。
- **与 tech-debt**：TD-002 指向决策 5 条件性图搜墙；TD-006 标"待审核（ADR-005 草案）"；TD-014 注明壳身份尚未替换、不得视为已落地；三条交叉引用与草案口径一致。
- **草案状态口径**：文首状态行、ADR-005 授权段、汇总表五处均标"草案待审核"；`build.gradle`/`MainActivity.java` 仍为占位 `com.self.chatapp.placeholder`，未落地新命名；无"已落地/已替换"类表述。
- **授权口径**：ADR-005:80 与 ADR-001:21 均注明"依据用户 2026-12-25 授权代为决策"，草案性质与授权来源清晰。

### 要点 3 — 落地范围、风险点与先后顺序：**PASS**

**建议落地顺序（审核通过后）**

1. **壳身份替换（独立、不碰协议与链路）**：namespace/applicationId、Java 包目录、`app_name`、图标；debug 保留 `.debug` 后缀。该项与 Provider 抽象解耦，可先行。
2. **Provider 端口抽象先行**：协议层定义 Provider 端口（端点/鉴权头/payload 构造/SSE 归一/错误归一/Files 与语音能力声明），Anthropic 默认实现对齐现有 `client.ts` 行为并配纯函数单测；再接 OpenAI 兼容实现。
3. **清债项排期**：TD-009 LICENSE 聚合、TD-010 模型/系统提示/审核等级配置化、TD-011 SchedulerPort、TD-015 响应片段留存、TD-017 草稿持久化评估、条件性图搜图片墙。
4. **真机/模拟器验证最后闭环**：WebView fetch/流/存储、后台续流、`file://`/自定义 origin、安装启动（TD-003/004/004a/013），沙箱结果不顶替真机通过。

**需用户知悉的不可逆 / 易忽略点**

- **包名变更即新应用**：`applicationId` 从占位改为 `com.selfdeep.chat` 后，旧占位 debug 包不能覆盖安装，IndexedDB/localStorage 本地数据不自动迁移；自用数据量小可接受，替换前如需保留历史应先走导出 ZIP。
- **凭据隔离落地**：切 Provider 后 Key 不跨通道复用；若历史上存在混存，需在设置中手动清理，端口层不得隐式继承。
- **release 签名**：凭据始终外置 `deploy/signing.properties`，壳内不写口令/密钥；出包前确认签名文件存在且未入库。
- **语音/附件能力随通道**：ASR/TTS、Files 上传当前绑定 DeepSeek 线路；OpenAI 兼容 Provider 若不提供对应工具，相关能力应在该通道下隐藏或标注不可用，不做静默降级。

**风险点**

- OpenAI 兼容线协议映射差异（见 O2）；图搜墙依赖 `image_url` 字段与基线样式，成本/风险不可控时维持文字+链接（决策 5 已留退路）。

### 要点 4 — 文档现状（本轮仅改文档）：**PASS**

- `web/src` 最新改动时间为 2026-12-24 23:23（`utils/id.ts`）；ADR-005 草案段未触碰产品源码。
- 壳工程 Java/gradle 最新为 2026-12-24 23:16（`MainActivity.java`、`app/build.gradle`）；`app/src/main/assets/web` 为既有同步产物，本轮未重出包。
- `deliver/chat-app-debug.apk` 时间戳 2026-12-24 22:42、2,072,732 字节，未被本轮改动；`web/dist` 为前序门禁重建产物。
- 本轮变更集中在 `docs/`（decisions/plan/progress/tech-debt/architecture/feature-matrix）；工程内无新增临时测试文件。

---

## 3. 返工 / 缺口清单

无必须返工的方案点；无 INCOMPLETE 级缺口。

说明：决策 4 的 Provider 端口接口、配置 schema、非默认通道校验方式与 OpenAI 线协议映射属实现层设计，草案已明确"本轮不实现、后续另立 ADR 与实现项"，不在本路线审核范围内构成阻塞。

---

## 4. 观察项

- O1：Provider 端口键结构/配置 schema/Key 校验方式留待实现 ADR（见要点 1）。
- O2：OpenAI 兼容线事件/工具/文件/语音能力差异需逐项映射评估；ASR/TTS 与 Files 当前绑定 DeepSeek 线路，跨通道能力边界要显式声明（见要点 1）。
- O3：抽象命名建议用通用"OpenAI 兼容 Provider"，不绑定具体厂商端点（见要点 1）。
- O4：`architecture.md` §2.3 协议层尚未列 Provider 端口条目；落地 Provider 抽象时同步补登该职责与纯函数/可测边界。
- O5：`feature-matrix.md` §8.4 仍按旧"待拍板"列出 OpenAI 兼容线；ADR-005 审核通过后可回填为草案定稿口径。
- O6：TD-003/004/004a/013 真机边界不因路线定稿关闭；后续任何版本说明不得把沙箱 Chromium 结果表述为 WebView/真机已通过。
