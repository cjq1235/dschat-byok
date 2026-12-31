# DeepChat 桌面学习工作台 · 完整总计划（Master Plan）

> 文档日期：2026-12-31（Asia/Shanghai, UTC+8）
> 仓库：`cjq1235/dschat-byok`（本机工作目录 `chat-app/`）
> 分支：`docs/desktop-learning-workbench-plan`，基线提交 `4800fdd`
> 配套文档：六份调研（`docs/research/desktop-learning-workbench/`）；P0 执行计划：[`docs/2026-12-31-desktop-learning-workbench-p0-execution-plan.md`](2026-12-31-desktop-learning-workbench-p0-execution-plan.md)；新增 ADR（**ADR-014–024**）已在 `docs/decisions.md` 以 Proposed 状态起草，待 owner 批准对应阶段方案后生效。
> 口径分层：**P0 为施工级方案**（契约 / 纯函数 / Fake / 证据，以 P0 执行计划为唯一施工口径）；**P1 及以后仅为路线级预案**，各层开工前另出细化门槛与执行计划，不伪装施工级。真实 Windows 实机、395 节点、官方订阅账号、GPU 链路全部待实机验证，不在本计划写成已闭环。

---

## 0. 显著声明（置顶，先读）

1. **本文件仅为研究 / 设计 / 独立假契约设计文档。** 截至本文编制时：
   - **未编写任何 Tauri / Go / Runtime / 探针产品代码**；未新增任何 `web/` 业务实现；未写第二套制卡规则或第二套 SRS 调度。
   - **未做真机验证、未接真实账号 / 真实模型回归、未取得可用 GPU 验证证据、未接触真实 vLLM 服务**；未运行任何第三方仓库代码；未登录任何系统；未读取或打印任何凭据。**文档编制阶段**未做任何 git 写操作（无 add / commit / push / PR / 合并）；最终分支交付状态由组织者实测记录。
2. **落地前置条件（P0 / P1 分阶段闸门）**：当前仅为文档阶段；① owner 批准 P0 方案（契约 + fixtures + Fake Runtime + 能力/安全探针）后，才允许写 P0 契约 / fixtures / Fake Runtime 代码；② **P0 实施验收通过后**才进入 P1；③ 同事给出稳定修复基线。技术默认取舍已由本计划与 ADR 拍板，owner 不再对技术选型逐项拍板；**owner 仅剩两道闸门：批准施工、批准真实验证结论**。**非阻断小 bug（见 §3.3、§12.3）不阻塞本计划推进**，但相关行为不得在新设计中被写成已闭环。
3. 文中所有「可接入 / 可复用 / 可跑通」表述均为调研备忘或设计预案，**不构成立项批准，不代表本工程已验证闭环**；凡官方文档未证实或需目标机实测的项，一律标注 **「待 P0 契约探针验证」**。
4. 本计划不改写、不覆盖历史 ADR 原文；与旧决策的冲突只在新 ADR（ADR-014 起）中引用旧条号并标注 supersede 范围（见 §16）。
5. 本计划与既有工程硬约束一致：方案先审核再落地代码；可测才进主路径；分层单向依赖；凭据不下发；证据分层不伪造；不引后端（可选 E2EE 同步为有限复评，见 §10）。

---

## 1. 目标与非目标

### 1.1 目标（Goals）

- **G1 桌面学习工作台形态**：PC 端复用现有 Web UI（`web/` React 静态产物），外层套 **Tauri 2 薄壳**；另起一个**独立本地 Go Learning Runtime**，承担本地与远程编排执行：Git / worktree / PTY / CLI / WSL / Docker / SSH / 节点派发。
- **G2 学习域独占编排**：DeepChat / Web 学习域独占学习状态、Evidence / Checkpoint / Draft / Card 编排与 `CardPort` / `SessionPort`；规则纯函数（门槛、证据归一、分组、SRS、幂等、映射）以现有 TS 纯函数 + 单测为事实标准。
- **G3 证据链 + 双轨制卡**：新链路贯通 `RunEvent → Evidence → LearningCheckpoint → sealed CardDraft`，再按 **ADR-022 双轨准入**：`user_explicit`（受控 UI / 命令事件主动明确发起）在 sealed + 证据充分 + 净化 + 去重 + 幂等门禁全过后确定性准入 FlashCard，不弹二次确认；`ai_discovered`（AI 从代码执行 / 报错 / 调试 / 长文档挖掘）一律进 CardInbox，阶段结束批量原子放行 / 淘汰，**绝不直入复习库**。旧聊天域自动 / 半自动成卡策略仅作兼容事实单列，不外推到新链路。
- **G4 受控外部能力接入**：为 Claude Code / Codex CLI / agy（Antigravity CLI）/ Gemini CLI / DSH 各自预留独立 Adapter；文件 / Shell 归 Runtime；`web_search` / `read_url` 每会话唯一 owner，显式切换、无自动切换。**唯一例外**：同逻辑 Run 同角色的预授权 fallback（ADR-020）属用户预圈策略内回落，不构成 owner / Provider / 通道自动漂移。
- **G5 拓扑分工**：**Windows 为主前台**（`windows_primary`），双击安装、免用户手工配置运行环境；395（AMD Ryzen AI Max+395 / Radeon 8060S 40CU gfx1151，128GB 统一内存，任务给定未在本机核验）为远程执行节点（`remote_exec_node`），App 内一键配对，克隆 / 编译 / 压测等受控任务自动派发，前台合盖 / 离开不中断远程任务；Windows UI 可带轻量本地节点（`controller_and_node` / `local_sidecar`）。`role`（`controller` / `node` / `controller_and_node`）与 `deviceKind`（`windows_primary` / `remote_exec_node` / `local_sidecar` / `macos_air_m3`）**解耦登记**；MacBook Air M3 仅保留字段位标 `reserved`，不列当前验收范围、不写 macOS 专属能力结论。
- **G6 自治执行 + 备份兜底**：自动化选 **C 长链自动执行**（计划 → 备份前置 → 派发执行 → 结算回注全自动，用户最后看结果报告）+ **3E 先干后报告**（回滚兜得住的高风险动作不逐项弹窗）；四条硬规则不可打断。工作区外物理目标覆盖 / 删除前做单份滚动物理备份（含未跟踪私人文件），工作区代码走 Git 基线 / 轻量检查点 + 未跟踪文件清单；不可撤销外发动作自动收敛到私有落点并受预算 / TTL 兜底；**备份 / 检查点兜底未就位即 fail-closed 阻断**，不先干后报。
- **G7 编排 DAG 与跨 Runtime 边界**：Go Track Orchestrator **干净自研**，仅对标 CodePilot 公开架构思想（不复制其源码、不照搬源码常量；BSL 1.1 许可证边界另案复核）；`workflow_id` / `task_key` / `depends_on` 持久化，上游 durable `completed` 才带 provenance 注入下游；缺依赖 / 失败依赖 / 重复键 / 自依赖 / 间接环在启动 child 前 fail-closed；`logicalRunId` / `attemptId` 幂等，终态 `running/completed/partial/failed/cancelled/timed_out` 分离。跨 Runtime（Claude Code / Codex / agy 各自独立 Runtime）只持路由引用与交接快照，不复制其历史、线程状态或缓存；Go 内不建统一模型循环。
- **G8 vLLM 分层实验**：现行主路径 **A 本机机制 → B 395 主执行节点 → C 可选临时云 GPU**——A 本机免配源码机制小实验（极小模型 / 模拟负载，不追求吞吐）、B 395 真实模型压测（并发档 / 吞吐 / 延迟 / 前缀缓存命中 / 长上下文曲线）、C 可选临时云 NVIDIA GPU（学 CUDA Graph / FlashAttention / 多卡，预算上限 + TTL 自动销毁 + 证据回流；**远程 Linux GPU 归 C 层可选主机形态**，不再整体作为候选优先方向）。CPU / WSL 仅开发联调或最小模型冒烟；**当前未取得可用 GPU 验证证据，无 GPU 或无证据不宣称完整闭环**，CPU / llama.cpp 数字不得冒充 GPU 多并发证据。
- **G9 兼容既有 Android 闭环**：Android 端继续现有聊天与复习链路，既有卡片、复习进度、Anki 导出、ZIP v5 归档兼容不被破坏。
- **G10 可选加密同步（P5 再评估）**：E2EE 同步默认关闭；禁区明确（不同步 Token / 额外头 / 代码依赖 / 构建缓存 / 未封存瞬态 / 账号元数据）；落地前须独立 ADR 复评。

### 1.2 非目标（Non-Goals）

- **N1 不做普通聊天转发后端**：普通聊天 BYOK Provider 出站仍由现有 web Provider 门面（`services/providers/`）负责；Runtime **不读取聊天 Key、不缓存、不转发聊天凭据，不成为普通聊天的转发后端**。
- **N2 不移植第二套制卡 / SRS**：Runtime 不直接读写 IndexedDB；不另起第二套成卡规则、候选状态机、SM-2 调度或幂等体系。
- **N3 P0 不双写、不迁移既有 DB**：既有 IndexedDB（DB v12）数据不在 P0 迁移、不改写；跨进程只走新 `AgentRuntimePort` 纯数据契约；既有 ZIP v5 归档仅作**显式归档桥梁**。P1/P2 新实体只在内存 / fixtures，重启即失，不新增持久化文件或表；**新增实体持久化落点与 additive schema 迁移须另批方案**，不能永远无落库方案。
- **N4 不引自建账号体系 / 服务端留存**：现状无账号、无云同步、无推送、无服务端明文留存；账号中心只存元数据引用；可选同步是唯一复评例外，且默认关闭。
- **N5 不做 iOS 原生壳**；不在 WebView 内做完整 OAuth；**禁止自动换账号 / Provider / 工具 owner / 工具通道**。唯一例外为 ADR-020 同逻辑 Run 同角色预授权 fallback（用户预圈策略内回落）；未授权账号、聊天 BYOK Key/Token 仍禁止进入 Runtime 路由与同步链路。
- **N6 不在本轮引入 FSRS 参数集、不采用 Obsidian vault 文件形态 / 其插件数据结构**；教学法只吸收方法（teach-first / track / I-We-You-do / 费曼 / 项目扫描 / 卡片门禁）。
- **N7 DSH 不是核心依赖**；`dsh-go` 是桌面壳不是引擎 / SDK / 协议层，**不能作为出站 Adapter**。
- **N8 未取得可用 GPU 验证证据前不宣称 vLLM 完整闭环**；CPU / WSL 仅作轻量验证；社区补丁 / 工具箱 / 个案不写成官方兼容承诺。
- **N9 不在本计划内实施任何外部 CLI / 引擎的真机接入**；接入前必须过 P0 契约 / Fake 门禁与对应真实分层探针，探针未过对应 Adapter 禁用。
- **N10 凭据与本地模型边界**：每设备官方 CLI 登录 Token 仅存本机，**不跨设备同步**，不进同步包 / 备份正文；本地陪练模型默认 `disabled`，显式开启后才后台下载 / 校验（哈希 / 清单）并展示进度，未开启不阻塞主链路。

---

## 2. 已拍板方向与 owner 闸门

### 2.1 已确认方向（设计输入，非外部调研结论）

| # | 方向 | 口径 |
|---|---|---|
| C1 | 双端分工 | Android 继续现有聊天 / 复习；PC 复用现有 Web UI，外层 Tauri 2 薄壳 + 独立本地 Go Learning Runtime。 |
| C2 | Runtime 职责边界 | Runtime 执行 Git / worktree / PTY / CLI / WSL / Docker / SSH / 节点派发等本地与远程编排；文件、Shell 归 Runtime。 |
| C3 | 凭据与通道隔离 | 普通聊天 BYOK 凭据与学习 / Runtime 出站通道凭据、配置、缓存互相不读写；继承 ADR-005 决策 4 显式切换、凭据隔离、能力位短路、零自动重试纪律。 |
| C4 | 双轨制卡闸门 | 显式命令轨（`user_explicit`）门禁全过确定性准入 FlashCard；AI 发现轨（`ai_discovered`）一律进 CardInbox 批量原子处置；旧聊天自动 / 半自动策略不外推到新链路（ADR-022）。 |
| C5 | 学习域独占 | DeepChat/Web 独占学习状态与制卡编排；Runtime 不持有制卡编排、不直读直写 IndexedDB。 |
| C6 | 跨进程契约 | 跨进程只走新 `AgentRuntimePort` 纯数据契约；P0 不双写、不迁移既有 DB；ZIP v5 仅作显式归档桥梁。 |
| C7 | 工具单 owner | `web_search` / `read_url` 每会话唯一 owner（`deepchat_tool` / `runtime_native` / `offline`）；显式切换，切换前结算在途 run；无自动账号 / Provider / owner 切换（预授权 fallback 为唯一例外）。 |
| C8 | 可选同步默认关闭 | E2EE 同步为可选能力，P5 再评估；不同步 Token / 额外头 / 代码依赖 / 构建缓存 / 未封存瞬态 / 账号元数据。 |
| C9 | vLLM 口径 | 现行主路径 A 本机机制 → B 395 主执行节点 → C 可选临时云 GPU；远程 Linux GPU 归 C 层可选主机形态；目标机兼容 GPU 另案验证；CPU / WSL 只作轻量验证；未取得可用 GPU 验证证据不宣称完整闭环。 |
| C10 | 工程纪律 | 方案先审核后落地代码；规则纯函数可测；证据分层（代码 / 单测 / 无头 / 真实模型 / 构建 / 真机）分开标注；非阻断小 bug 不阻塞。 |
| C11 | 教学法吸收 | 只吸收 teach-first、track、I/We/You-do、费曼、项目扫描、卡片门禁等方法；调度沿用自有 SM-2 变体，不引 FSRS；材料用自有实体存储。 |
| C12 | 拓扑与配对 | Windows 主前台开箱即用；395 App 内一键配对，克隆 / 编译 / 压测自动派发，前台合盖 / 离开不中断；`role` 与 `deviceKind` 解耦；Mac M3 仅 `reserved`，不列验收（ADR-023）。 |
| C13 | 自治与备份 | C 长链自动执行 + 3E 先干后报告；四条硬规则不可打断；滚动物理备份 / 工作区检查点 / 不可撤销动作收敛；兜底未就位 fail-closed 阻断（ADR-021）。 |
| C14 | 编排 DAG | Go Orchestrator 干净自研，对标 CodePilot 公开架构思想；DAG 持久化、启动前 fail-closed、logicalRun/attempt 幂等；跨 Runtime 只持路由引用与交接快照（ADR-020）。 |
| C15 | 角色路由 | 读源码讲原理 → Claude Code；改代码跑测试 → Codex；长文档 / 多模态 → Google agy；requested 与 effective 路由不一致记 `ROUTE_MISMATCH` 终止 attempt；agy 内提供的 Claude 模型不自动成为 Claude 备胎（ADR-020）。 |
| C16 | Google 系主通道 | 个人免费 / Pro / Ultra 订阅归 agy（Antigravity CLI）；Gemini CLI 只保留企业 Code Assist / 遗留付费 API / Vertex 路径，不把个人订阅导向 Gemini CLI（runtime-capabilities §3A）。 |
| C17 | 节点 / Token 隔离 | 节点凭据、配对秘密、远程主机私钥独立存储；每设备官方登录 Token 仅存本机，不跨设备同步（ADR-015、ADR-023）。 |
| C18 | 本地陪练模型 | 默认 `disabled`；显式开启后才下载 / 校验 / 展示进度；未开启不阻塞主链路（ADR-023、LOCAL-01）。 |
| C19 | 备份配额默认值 | 外部滚动备份 20 GiB / TTL 30 天；工作区检查点 10 GiB / 最多 20 个 / TTL 30 天；初始值为 Fake 断言默认，真机水位可调，安全语义不变（ADR-021）。 |

### 2.2 owner 仅剩的闸门

技术默认取舍（形态、拓扑、角色路由、自治 / 备份口径、同步禁区、vLLM 分层、Adapter 边界）已由本计划与 ADR 拍板，**不再作为待 owner 逐项决策的开放问题**。owner 在本工程仅剩两道闸门：① **批准施工**（批准对应阶段 P0 方案后才允许写该阶段契约 / fixtures / Fake / 产品代码；上一阶段实施验收通过后才进入下一阶段）；② **批准真实验证结论**（真机 / 真实账号 / 真实模型 / GPU 等 L3+ 证据，未达层级不写成通过）。其余设计预案在闸门开放前不落地、不描述为已实施。

---

## 3. 当前基线（Baseline）

### 3.1 仓库与分支

- 基线提交：`4800fdd`（`git log --oneline -1` 实测；最新 `origin/main`）。
- 当前分支：`docs/desktop-learning-workbench-plan`（文档分支）。
- 合并状态：**PR #4–#10 已合并**入上游 `main`；本新分支基于 `origin/main` `4800fdd`，**不是叠放旧 #4 分支链**（早期 R1–R5 / R3 / R4 曾在独立 worktree 叠放旧基线施工，见 `docs/handoff.md` §R1–R5 段；本计划不继承那条叠放链）。
- 工作区状态（**文档编制起步快照**；后续新增计划 / ADR 后本描述可能过时，最终以组织者交付实测为准）：除未跟踪目录 `docs/research/`（六份调研）与 `web/.github/`（按入库纪律不得增删）外无改动；文档编制阶段未执行任何 git 写操作，最终分支交付状态由组织者实测记录。

### 3.2 既有可复用契约（基线事实，锚点见 `repo-baseline.md` §1）

| 层 | 既有锚点 | 复用口径 |
|---|---|---|
| 出站门面 | `services/providers/index.ts:30` `streamActiveMessage`；`:23` `activeProvider`；`:48` `verifyActiveCredential` | 上层只消费统一 `CreateMessageRequest`（`services/api/types.ts:175`）与 `MessageStreamEvent`（`services/api/types.ts:213`）；新链路出站归一沿用同一内部事件模型。 |
| 存储端口 | `KvPort`（`services/storage/ports.ts:9`）、`SessionPort`（`:22`）、`CardPort`（`learning/ports/cardPort.ts:220`） | 新实体继承既有锚点二分、软删可恢复、来源级联、幂等查重语义；Runtime 不经这些端口直接读写。 |
| 凭据隔离键 | `services/settings.ts:47` `KEYS`；`chat-demo:api-key-anthropic` / `:api-key-openai` | KvPort 隔离语义仅在现有 Web / 桌面 WebView 内继续遵循；**Go Runtime 禁止读取聊天 BYOK Key / 额外头 / 端点设置**，不得复用聊天凭据，也不得另立存储绕过隔离。 |
| 学习编排 | `learning/services/cardService.ts:234` `CardService`；`:115` `ConfirmedDraft`；`:245` `createDraftCards`；`:247` `confirmCandidate` | 确认前零写库口径沿用；新检查点 / 草稿是既有实体之前的新增上游环节，既有字段与调度字段不变。 |
| 门槛 / 证据 | `cardEligibility.ts`；`cardEvidence.ts:34` `collectWebSources`（仅 HTTP(S)） | 新门禁在其上游扩展证据充分性 / 检查点阶段 / 所有权合法判定；既有门槛结论不被绕过。 |
| SVG | `services/chat/svgPipeline.ts:101`；结构守卫 `svgSanitize.ts:75,101`；DOMPurify 3.5.2；`learning/services/visualRegistry.ts:26` | 不做 SVG→Mermaid；未知视图类型拒绝；净化等价性验收对照既有无头探针。 |
| 归档 / DB | `db.ts:13` `DB_VERSION = 12`；`history/format.ts:12` `EXPORT_FORMAT_VERSION = 5`（兼容 v3） | 新增实体本地落点与 DB 版本升级在落地设计稿登记；离线队列不进归档包。 |

### 3.3 既有技术债与待真机项（不阻塞，但不得写成已闭环）

- **待修复（中 severity）**：TD-030（`activeCards` 未排除 `candidate`，半自动 / 模式 A 整组判定疑点）；TD-031（独立卡 `gInterval=null` 时 easy 间隔语义）。
- **边界登记（未修复）**：TD-032（backText 转义边界）；TD-033（front 指纹同批碰撞，`point` 未纳入哈希）。
- **待真机验证（沙箱 / 无头部分闭环，不得外推）**：TD-003（自定义 origin / 存储留存）、TD-004（WebView fetch / 流 / 录音 / 播放）、TD-004a（后台冻结续流）、TD-021（旧库升级 / 软删 / 级联真机）、TD-022（ZIP 真机往返）、TD-027（真机 SVG 净化）、TD-029（真机事务失败恢复）、TD-020（vendor 现代语法）等。
- 台账中的单测计数、APK 哈希、真机结论均来自 `docs/handoff.md` / `docs/tech-debt.md`，本轮未复跑；引用时不得当作当前门禁基线。

---

## 4. 研究结论与一手来源（可追溯）

> 调研日期统一为 **2026-12-31（Asia/Shanghai）**；三分类：【官方事实】可在所列官方页面 / 仓库文件读到；【设计推论】基于官方事实对本工程接法的推断，非官方承诺；【未知】官方未说明，进入待 P0 探针清单。详细逐条证据见六份调研文档，本节为汇总与追溯索引；社区仓库 / 个案只作对标或记录，不写成官方兼容承诺。

### 4.1 调研文档索引

| 调研 | 路径 | 覆盖 |
|---|---|---|
| 仓库基线 | `docs/research/desktop-learning-workbench/repo-baseline.md` | 既有契约锚点、新旧接缝建议、概念映射、ADR 冲突复评范围、并行 / 阻塞项、集成闸门。 |
| Runtime 能力 | `docs/research/desktop-learning-workbench/runtime-capabilities.md` | Claude Code / Codex CLI / Gemini CLI / agy（Antigravity CLI）/ DSH / dsh-go / learn-everything 的官方一手能力、凭据边界、未证实清单。 |
| 壳 / vLLM 边界 | `docs/research/desktop-learning-workbench/desktop-vllm-capabilities.md` | Tauri 2 能力与授权边界、WSL / Docker / OpenSSH 边界、vLLM 官方能力与安装限制、395/ROCm 口径、A/B/C 分层实验与远程 GPU 实操路径。 |
| 学习闭环 / 同步 / 安全 | `docs/research/desktop-learning-workbench/learning-sync-security-design.md` | 实体契约、门禁链路、清洗规则、可选同步与冲突策略、工具仲裁、账号隔离、威胁模型、验收分层。 |
| 编排 / 节点对标 | `docs/research/desktop-learning-workbench/codepilot-orchestration-node-benchmark.md` | CodePilot 公开架构对标：四条运行路径、runtime 绑定、same-runtime≠same-provider、DAG 依赖持久化与 fail-closed、权限 / 深度 / 并发、logicalRun/attempt 幂等、settling 与 `ROUTE_MISMATCH`、跨 Runtime handoff 与 Broker 未落地状态、Scheduler 借鉴项。 |
| 自治执行 / 备份 | `docs/research/desktop-learning-workbench/autonomous-execution-backup-design.md` | 设备拓扑与 role/deviceKind 解耦、备份记录 / 工作区检查点 / 不可撤销动作策略 / 节点配对租约 / 恢复记录契约、动作分类 A0–A5 与前置门禁、双轨配额与淘汰、路径 / 符号链接防护、掉线与孤儿恢复。 |

### 4.2 外部官方一手来源（直接 URL + 访问日期）

**Tauri 2 边界**（来源：`desktop-vllm-capabilities.md` §1、§6）

| 编号 | 事实要点【官方事实】 | 最终 URL | 访问日期 |
|---|---|---|---|
| T-F1 | Capability 按窗口 / WebView 粒度授权，可按 `platforms` 限定；同属多 capability 合并安全边界。 | https://v2.tauri.app/security/capabilities/ | 2026-12-31 |
| T-F3 | 远程来源访问默认关闭；`remote.urls` 需显式放行；Linux / Android 无法区分内嵌 iframe 与窗口自身请求。 | https://v2.tauri.app/security/capabilities/ | 2026-12-31 |
| T-F5 | Scope `allow`/`deny`，deny 优先；配置层 scope 不是兜底边界，命令实现必须二次校验。 | https://v2.tauri.app/security/scope/ | 2026-12-31 |
| T-F7/T-F8 | Shell 插件 Win/Linux/macOS 完整支持，移动端仅 `open`；默认阻断危险命令，需显式放行 execute/spawn/kill/stdin-write。 | https://v2.tauri.app/plugin/shell/ | 2026-12-31 |
| T-F10/T-F11 | Sidecar 经 `bundle.externalBin` 声明，跨架构按 target triple 命名；放行需 `sidecar: true` 与最小命令集合。 | https://v2.tauri.app/develop/sidecar/ | 2026-12-31 |
| T-F14/T-F15 | FS 前端 API 阻止路径遍历；权限按命令 + base directory scope 组合，可 deny WebView / 凭据 / 密钥目录。 | https://v2.tauri.app/plugin/file-system/ | 2026-12-31 |
| T-F16 | 官方插件清单**无 PTY / 终端 / 伪终端插件**；终端能力仅社区插件，官方未背书。 | https://v2.tauri.app/plugin/ | 2026-12-31 |
| T-F17 | `localhost` 插件带来相当安全风险，不确定时用默认自定义协议。 | https://v2.tauri.app/plugin/localhost/ | 2026-12-31 |
| T-F18 | Windows 开发需 C++ Build Tools + WebView2；Linux 依赖 webkit2gtk-4.1；官方前提未把 WSL 列为打包 / 运行目标。 | https://v2.tauri.app/start/prerequisites/ | 2026-12-31 |

**WSL / Docker / OpenSSH**（来源：`desktop-vllm-capabilities.md` §2）

| 编号 | 事实要点【官方事实】 | 最终 URL | 访问日期 |
|---|---|---|---|
| W-F1 | WSL 在 Windows 上直接运行 GNU/Linux 环境。 | https://learn.microsoft.com/en-us/windows/wsl/ | 2026-12-31 |
| W-F2/W-F3 | Docker Desktop WSL2 后端在独立 `docker-desktop` 发行版；VMM 模式下发⾏版内无 Docker socket，SDK / Testcontainers / Dev Containers 直连 Engine API 不可用；前置 WSL ≥ 2.1.5。 | https://docs.docker.com/desktop/features/wsl/ | 2026-12-31 |
| W-F4 | Windows 内置 OpenSSH（ssh / sshd / ssh-keygen / ssh-agent / sftp / scp）。 | https://learn.microsoft.com/en-us/windows-server/administration/openssh/openssh_overview | 2026-12-31 |
| W-F5 | `ssh -p` / `-i`；主机公钥记 `known_hosts`；`StrictHostKeyChecking` 控制未知 / 变更主机行为；主机标识变更告警并禁用密码认证防中间人。 | https://man.openbsd.org/ssh | 2026-12-31 |

**vLLM**（来源：`desktop-vllm-capabilities.md` §3）

| 编号 | 事实要点【官方事实】 | 最终 URL | 访问日期 |
|---|---|---|---|
| V-F1 | Quickstart 前置：OS Linux；Python 3.11–3.14；macOS GPU 走 vLLM-Metal（MLX 后端）另案。 | https://docs.vllm.ai/en/latest/getting_started/quickstart/ | 2026-12-31 |
| V-F2 | vLLM **不原生支持 Windows**；Windows 可借 WSL 或社区 fork；NVIDIA compute capability ≥ 7.5；AMD ROCm 6.3+。 | https://docs.vllm.ai/en/latest/getting_started/installation/gpu/ | 2026-12-31 |
| V-F3 | CPU 后端：x86 基础推理（FP32/FP16/BF16）；定位轻量 / 兜底，不承担完整 GPU 推理闭环口径。 | https://docs.vllm.ai/en/latest/getting_started/installation/cpu/ | 2026-12-31 |
| V-F5 | 官方镜像 `vllm/vllm-openai`；NVIDIA runtime `--gpus all`；`HF_TOKEN` 环境变量传入；`-p 8000:8000`；`--ipc=host` 或 `--shm-size` 二选一。 | https://docs.vllm.ai/en/latest/deployment/docker/ | 2026-12-31 |
| V-F6 | 服务端 OpenAI 兼容 API；默认 `localhost:8000`；**单进程一次托管一个模型**；`--api-key` / `VLLM_API_KEY` 启用鉴权。 | https://docs.vllm.ai/en/latest/getting_started/quickstart/ | 2026-12-31 |
| V-F7 | 鉴权局限：`--api-key` 仅覆盖 `/v1`、`/v2`、`/inference`、`/cohere` 前缀；`/invocations` 等不鉴权；建议置于反向代理之后。 | https://docs.vllm.ai/en/latest/serving/online_serving/openai_compatible_server/ ；https://docs.vllm.ai/en/latest/usage/security/ | 2026-12-31 |
| V-F8 | 安全建议：专用隔离网络；多节点通信默认不加密；内部端口不得暴露公网；`--allowed-media-domains` 限制媒体域名防 SSRF。 | https://docs.vllm.ai/en/latest/usage/security/ | 2026-12-31 |
| V-F9/V-F10 | 镜像默认 root，可内置 `vllm` 用户（UID 2000, GID 0）非 root；CPU 镜像后缀 `-cpu`。 | https://docs.vllm.ai/en/latest/deployment/docker/ | 2026-12-31 |

**外部 CLI / 引擎**（来源：`runtime-capabilities.md` §1–§5）

| 编号 | 事实要点【官方事实】 | 最终 URL | 访问日期 |
|---|---|---|---|
| C-F1/C-F2 | Claude Code 支持订阅 OAuth / API 密钥 / 云厂商 / profile 等多类凭据；凭据 macOS 默认 Keychain，回退 `~/.claude/.credentials.json`（0600）；Linux / Windows 落对应配置文件。 | https://code.claude.com/docs/en/authentication ；https://code.claude.com/docs/en/setup | 2026-12-31 |
| C-F7/C-F8/C-F9 | `-p/--print` 非交互；`--bare` 跳过 hooks/skills/MCP/自动记忆；`--permission-mode` / `--allowedTools` / `--permission-prompts none` 控制无人值守权限。 | https://code.claude.com/docs/en/headless | 2026-12-31 |
| C-F11/C-F12/C-F13 | `-c/-r/--session-id` 会话恢复；`--output-format stream-json` 逐 token 事件；`--output-format json` + `--json-schema` 结构化输出。 | https://code.claude.com/docs/en/cli-reference ；https://code.claude.com/docs/en/headless | 2026-12-31 |
| C-F17/C-F18 | 按账号隔离：独立 `CLAUDE_CONFIG_DIR`；caveat：独立配置目录不能分开两个 Console 免密钥登录（凭据存在目录之外）。 | https://code.claude.com/docs/en/authentication | 2026-12-31 |
| O-F1/O-F2 | Codex：ChatGPT OAuth 或 API 密钥；令牌缓存 `~/.codex/auth.json`（`file` 存储口径 plaintext）或系统凭据存储；`CODEX_HOME` 改目录。 | https://developers.openai.com/codex/auth | 2026-12-31 |
| O-F3 | 无头：设备码授权（device code，beta）；兜底复制 `auth.json`；SSH 场景需 localhost:1455 端口转发。 | https://developers.openai.com/codex/auth | 2026-12-31 |
| O-F6/O-F7/O-F8 | 配置分层优先级；hooks 事件集（仅 command 处理器实际运行）；MCP STDIO / Streamable HTTP + OAuth。 | https://developers.openai.com/codex/config-basic ；https://developers.openai.com/codex/hooks ；https://developers.openai.com/codex/mcp | 2026-12-31 |
| G-F1/G-F2 | Gemini CLI：Google OAuth / `GEMINI_API_KEY` / Vertex 三凭据；Headless 无缓存凭据时必须用环境变量，否则退出报错。 | https://google-gemini.github.io/gemini-cli/docs/get-started/authentication.html | 2026-12-31 |
| G-F5/G-F6 | 非交互 `gemini --prompt/-p` / stdin；输出 `text`（默认）/ `json`（结果信封：response/stats/error）。 | https://google-gemini.github.io/gemini-cli/docs/cli/headless.html | 2026-12-31 |
| G-F8 | 会话恢复分**两套独立机制，不得混写**：① **手动会话存档**——`/chat save <tag>` 保存、`/chat resume <tag>` 恢复、`/chat list` 列标签、`/chat delete <tag>` 删除、`/chat share` 导出；存档目录 `~/.gemini/tmp/<project_hash>/`（Windows：`C:\Users\<user>\.gemini\tmp\<project_hash>\`）。② **自动 Checkpointing**——AI 工具改文件前自动存项目快照（shadow Git 仓库 `~/.gemini/history/<project_hash>` + 对话历史 + 工具调用），经 `/restore` 回退；由 `general.checkpointing.enabled`（默认 false）或 `--checkpointing` flag 控制。Headless 按 session ID 续接能力未文档化。 | https://google-gemini.github.io/gemini-cli/docs/cli/commands.html ；https://google-gemini.github.io/gemini-cli/docs/cli/checkpointing.html ；https://google-gemini.github.io/gemini-cli/docs/get-started/configuration.html | 2026-12-31 |
| G-F1b | Gemini CLI 现存适用路径为企业 Code Assist 许可 / Code Assist for GitHub、遗留付费 API key、Vertex 凭据；**个人免费 / Pro / Ultra（Google One）已于 2026-06-18 迁至 agy**，不再作为本 CLI 可接入凭据评估；legacy paid API 具体接受范围官方页未逐字展开，待探针。 | https://google-gemini.github.io/gemini-cli/ （npm README「Which Google CLI do you need?」） | 2026-12-31 |

**Antigravity CLI（`agy`，Google 系主通道候选；来源：`runtime-capabilities.md` §3A）**

| 编号 | 事实要点【官方事实】 | 最终 URL | 访问日期 |
|---|---|---|---|
| AG-F1/F2 | 个人免费 / Google AI Pro / Ultra 自 2026-06-18 迁至 agy；agy 承接免费 / Pro / Ultra 与 Google Cloud 交互式编码（CLI / IDE / SDK 同源账号体系）。 | https://antigravity.google/pricing/ ；https://antigravity.google/product/antigravity-cli | 2026-12-31 |
| AG-F10 | 本地静默 keyring 登录：先读 OS 原生安全 keyring（Apple Keychain / Linux Secret Service / Windows Credential Manager）；无缓存会话才启动默认浏览器 OAuth。 | https://antigravity.google/docs/cli/install | 2026-12-31 |
| AG-F12 | Gemini API key 路径须在 settings 置 `modelProvider: "gemini"` 并导出 `GEMINI_API_KEY`；CLI 只从环境变量读凭据，**不加载 `.env`**；API key 路径不建立账号会话，`/logout` 无效。 | https://antigravity.google/docs/cli/install | 2026-12-31 |
| AG-F21 | 无头无交互提示，工具动作按策略处理；无法审批的工具软拒绝（运行继续、退出 0、stderr 打印）；`--dangerously-skip-permissions` 自动批准全部工具调用，本工程不采用该开关。 | https://antigravity.google/docs/cli/headless | 2026-12-31 |
| D-F1/D-F2 | DSH 为 DeepSeek AI 开源 agent harness，**Developer preview**，存在破坏性变更；License MIT；线上 master `0.4.1-alpha.1`，Node engines `^24.22.3 || >=26.13.1`。 | https://github.com/deepseek-ai/deepseek-harness | 2026-12-31 |
| D-F6/D-F8 | 密钥只写：`$DSH_HOME/.credentials.yaml`，settings 只存 CredentialRef；内置第三方 anthropic/openai/moonshotai/zai；自定义四协议（openai-completions/responses、anthropic-messages、google-generative-ai）。 | https://deepseek-harness.github.io/deepseek-harness/guide/providers | 2026-12-31 |
| D-F12/D-F13 | headless profile `--json` 换行分隔 run 事件 + `--session-id` 恢复；Python/TS SDK 隔离 home，绝不静默读 `~/.dsh`。 | https://deepseek-harness.github.io/deepseek-harness/guide/python-sdk ；https://deepseek-harness.github.io/deepseek-harness/guide/session-control | 2026-12-31 |
| D-F11 | 会话日志贡献器默认上传未接受日志事件到 DeepSeek；可在 profile patch 关闭。 | https://deepseek-harness.github.io/deepseek-harness/guide/python-sdk | 2026-12-31 |
| G1-F1/G1-F3 | dsh-go（`itsharex/dsh-go`，nobu121 fork）：4 MB 原生窗口壳，**共享 `~/.dsh`**；发布 macOS 双架构 / Windows x64，未列 Linux 桌面构建。 | https://github.com/itsharex/dsh-go ；https://raw.githubusercontent.com/itsharex/dsh-go/master/README.md | 2026-12-31 |
| L-F1/L-F2 | learn-everything（`lilialla/learn-everything`）：alpha / MIT / Python stdlib 零依赖；可移植核心（FSRS 调度、掌握度、课程路径）为 stdlib，方法层 `methods/*.md` 是数据；MCP host 适配器可选。 | https://github.com/lilialla/learn-everything | 2026-12-31 |
| L-F3/L-F4 | 引擎 FSRS-6 行为验证、非逐位一致；唯一事实源 `tracks/` 本地文件夹；Obsidian 卡片格式兼容但插件可选，不依赖该插件。 | https://raw.githubusercontent.com/lilialla/learn-everything/main/README.md | 2026-12-31 |

**CodePilot 公开架构对标（来源：`codepilot-orchestration-node-benchmark.md`；【公开仓库记录】，非官方背书，本工程干净自研、不复制源码）**

| 编号 | 对标要点 | 最终 URL | 访问日期 |
|---|---|---|---|
| CP-F10/F16 | 同 Runtime ≠ 同 Provider；managed route 必须命中目标 `provider_id + model`；requested 与 effective 分离，拿不到 effective 不补假值；结构化 Provider error 不得归为 completed。 | https://github.com/op7418/CodePilot | 2026-12-31 |
| CP-F20/F21 | 依赖编排由共同 `workflow_id` + 唯一 `task_key` + `depends_on` 声明；上游 durable `completed` 且存在结果，才带 provenance 注入 child prompt。 | https://github.com/op7418/CodePilot/blob/main/src/lib/db.ts | 2026-12-31 |
| CP-F43/F44 | 每次 physical attempt 保留一行；复用 active/settling 的 logical run 不调 Provider、不记新 attempt；复用已 completed 的 logical run 直接返回既有结果。 | https://github.com/op7418/CodePilot | 2026-12-31 |
| CP-F46 | settling 屏障：Runtime 明确报告不同模型即 `ROUTE_MISMATCH` 终止 attempt，不接受 fallback 模型「完成」原任务。 | https://github.com/op7418/CodePilot | 2026-12-31 |
| CP-F53/F55 | 跨 Runtime Delegation Broker 是 Phase 3 规划目标；本轮目录树与源码未定位到 broker 实现，本工程不假设其存在。 | https://github.com/op7418/CodePilot | 2026-12-31 |
| CP-LIC | CodePilot 采用 BSL 1.1：个人 / 教育 / 非营利 / 评估用途不在 Commercial Purpose，对外收费或超 100 员工组织内部使用需商业授权；Change Date 2029-03-16 后转 Apache 2.0。转述不构成法律意见，引入任何其代码 / 派生件前另案复核许可证。 | https://github.com/op7418/CodePilot | 2026-12-31 |

### 4.3 【设计推论】与【未知】边界

- 【设计推论】DSH 可作为未来可选 Adapter 候选（headless / SDK / ACP seam），但**非核心依赖**；接入须独立 home、显式启用、凭据不回流、不触发自动换账号 / Provider / 工具。
- 【设计推论】dsh-go 是壳不是协议层，不能作 Adapter；其 `~/.dsh` 共享与本工程凭据隔离目标不一致。
- 【设计推论】learn-everything 的引擎 / 状态模型可作为学习工作台状态层参照；其 skill 教学层与宿主模型绑定，移植时须按本工程出站接缝重新对接，不复用普通聊天 Provider 门面。
- 【设计推论】agy 是 Google 系出站主通道候选；个人订阅账号归 agy，Gemini CLI 仅承接企业 / 遗留 / Vertex 路径；agy 内提供的 Claude 模型不自动成为 Claude 备胎。
- 【设计推论】CodePilot 的 DAG 持久化、fail-closed 依赖校验、logicalRun/attempt 幂等、终态分离、provenance 注入可作对标思想；本工程 Go Orchestrator 干净自研，不复制其源码、常量与数据库 schema；跨 Runtime broker 未落地，不假设其存在。
- 【设计推论】395 为 Strix Halo APU（非无 GPU），但其 gfx1151 上 vLLM 依赖社区工具箱 / 源码补丁且许可证多为非商用，定位为多并发 / 吞吐机制学习实验，不作为日常陪练默认路径；日常陪练主推成熟后端（llama.cpp / 其他）。
- 【未知 / 待 P0 探针验证】（不得推断）：Claude Code / Codex / agy / Gemini CLI 在本工程桌面壳内的无头拉起、授权回调、会话续接、增量流式、结构化输出真机表现；多账号同机 / 同配置根的安全隔离强度；DSH 线上 master 与本地快照协议 / 事件 / 凭据差异；Codex 非交互执行入口确切命令参数（官方页面本次不可达）；agy 当前版本号、npm 包名 / 发布渠道、ACP 与 `conversations` 字段边界；learn-everything 与 Anki / 既有 Obsidian 库的双向数据契约。

### 4.4 访问失败 / 不可达记录（如实记录，未用二手资料替代）

- Codex `/codex/non-interactive`、`/codex/exec`、`/codex/features`：`curl` 403、web_fetch crawl failed，未取得官方正文；相关能力转入未证实清单。
- DSH raw README / blob README：web_fetch 合规拦截，`curl` 200 可取；以 curl 正文为准。
- 详见 `runtime-capabilities.md` §7、`desktop-vllm-capabilities.md` §5。

---

## 5. 总体架构

### 5.1 角色与所有权拓扑

| 角色 | 职责域 | 允许直接做的事 | 禁止越界 |
|---|---|---|---|
| **DeepChat / Web 学习编排层**（`web/`） | 学习工作区、问答记录、检查点、草稿、卡片、复习调度、教学法状态判定、门禁编排；独占 `CardPort` / `SessionPort` | 经端口消费 Runtime 回注的扫描结果；经当前活动 Provider 通道发模型请求；本地存储学习实体 | 直读 / 直写文件系统；直接起 Shell / 子进程；直接发起原生工具执行；读写其他账号凭据；直读 IndexedDB 之外另立存储 |
| **Controller 侧 Runtime（独立本地 Go Learning Runtime）** | 编排 DAG 持久化、租约 / 配额 / 台账、配对登记、备份 / 检查点台账、文件读取与项目扫描、Shell / CLI、Git / worktree、PTY、远端编排（WSL / Docker / SSH）、Runtime 原生联网工具执行 | 按受控白名单执行本地操作；回注归一化摘录、路径引用、扫描元数据；持有自己的出站配置与凭据；持久化编排状态（DAG、租约、备份台账） | 编排制卡；修改卡片 / 调度 / 草稿；读取聊天 BYOK 凭据；把文件二进制或 Shell 原始输出灌进学习实体；直接读写 IndexedDB |
| **远程执行节点（395 等 `remote_exec_node` / 本地 `local_sidecar`）** | 承接克隆 / 编译 / 压测等受控任务；按 controller 派发的租约执行并回注结果 | 经受控端口接收任务；结果以摘录 / 路径引用回注；节点凭据与配对秘密独立存储 | 不持有制卡编排；不回注文件二进制与 Shell 原始输出；不直连学习存储；不越受控根 |
| **Tauri 2 薄壳** | 窗口、生命周期、文件对话框、落盘、系统集成；拉起 Go Runtime 侧车；Windows 主前台开箱即用 | 零业务规则；经显式端口接缝暴露原生能力 | 不承载聊天 / 学习规则；不做通道转发；不内置保活服务；不授予通用 shell 执行能力 |
| **账号中心（身份元数据层）** | 登记本地账号引用、别名、能力声明、登录方式与归属 owner | 提供「账号是否存在、具备什么能力」判定；秘密留在官方配置 / 钥匙串 | 存明文令牌 / 密码 / 私钥 / 自定义头值；把账号身份绑定到卡片内容；在同步包中携带秘密 |
| **同步层（可选，未批准复评）** | 设备间可选加密同步学习实体副本、墓碑与版本向量记录 | 按字段禁区过滤后端到端加密传输；按幂等键与 versionVector 因果裁决应用记录 | 同步秘密、依赖、缓存、内部队列；在服务端留存明文 |

### 5.2 分层与单向依赖

沿用 ADR-004 纪律并向新栈延伸：

1. **规则层（语言无关纯逻辑）**：成卡门槛、证据归一、组状态机、SRS 调度、幂等键、CSV / apkg 映射规则、门禁判定、owner 仲裁状态机、合并规则、脱敏规则——以现有 TS 纯函数 + 单测为事实标准，可在 Node 下单测。
2. **端口层（跨语言契约）**：现有 `KvPort / SessionPort / CardPort / CardAiComposer / InteractiveCardComposer / SqlitePort / SvgLayoutProbePort` 为契约起点；新增 `AgentRuntimePort`（运行时抽象：执行模型调用、事件回流、超时 / 取消、探测）及其纯数据契约。
3. **适配层（进程内副作用）**：浏览器 / WebView / 桌面壳 / Go Runtime 各自实现；Go Runtime 仅实现自身生命周期 / 审计 / 出站等自有适配，**不重建聊天 / 学习存储**，不复制聊天 / 学习实体持久化。
4. **壳层（Tauri 2）**：窗口、文件对话框、落盘、系统集成；零业务规则。

依赖方向：展示层 → 领域层 → 协议层；领域层不直连底层 HTTP / FS；学习域规则层不反向依赖 Provider、组件、浏览器存储或 Runtime 适配。

### 5.3 进程与通信形态（设计预案，待 P0 探针）

- **形态候选**：Tauri 2 壳加载本地打包 Web UI；Go Runtime 以 sidecar 二进制由壳最小命令集合拉起；Runtime 与 WebView 之间经 `AgentRuntimePort` 纯数据契约通信（stdio 管道 / localhost socket 选型待 P0 探针，见 §15）。
- **多节点拓扑（ADR-023）**：controller 持久化 DAG、租约与备份 / 检查点记录，重启后从持久化记录回放；节点掉线 / 心跳缺失转 `offline`，租约超时转孤儿判定；重连后重新登记身份、配对指纹与能力位，校验通过才回 `online`。配对 / 派发 / 回收全部经 App 内界面与受控端口；底层传输选型待探针，主机密钥指纹核验不可关闭原则保留。
- **既有浏览器 API 假设**：`document`、IndexedDB、localStorage、rAF、AudioContext、Blob、File 在新壳 WebView 的支持情况待 P0 探针逐项验证。
- **不做的事**：不为前端资产另开 localhost 服务（沿用 Tauri 默认自定义协议，T-F17）；不在壳内做通道转发；壳不内置保活服务。

### 5.4 架构口径红线（不可越界）

- **R1 聊天 Provider 门面不变**：普通聊天 BYOK 出站由现有 web Provider 门面负责；Runtime 不读取聊天 Key、不成为普通聊天转发后端。
- **R2 学习域独占**：Evidence / Checkpoint / Draft / Card 编排与 `CardPort` / `SessionPort` 归 DeepChat/Web；Runtime 不直接读写 IndexedDB、不移植第二套制卡 / SRS。
- **R3 P0 不双写、不迁移**：P0 阶段既有 DB 不迁移、不改写；跨进程只走 `AgentRuntimePort` 纯数据契约；ZIP v5 仅作显式归档桥梁。
- **R4 凭据隔离**：各账号 / 各通道凭据独立存储，不隐式继承、不跨通道复用；切换时 Key 不跨通道带出。
- **R5 无自动切换**：禁止自动换账号 / Provider / 工具 owner / 工具通道；401/403/超时/Provider 错误不触发降级重试链。**唯一例外**：ADR-020 同逻辑 Run 同角色预授权 fallback（用户预圈策略内 `same_role_alt` → `declared_cheap_api` → `local`（若显式开启）→ `skip` 回落），属策略内执行回落，不构成 owner / Provider / 通道漂移；未授权账号、聊天 BYOK Key/Token 仍禁止进入 Runtime。
- **R6 文件 / Shell 归 Runtime**：DeepChat 层不直连 Shell / FS；前端自由文本不进入命令拼接与路径拼接。

---

## 6. 数据与事件契约

> 本节为契约设计；字段表即落地时的 schema 候选。所有新实体带本地生成稳定 ID、`createdAt`、`updatedAt`、幂等键与修订号；本地存储落点、DB 版本升级在落地设计稿登记，本轮不写实现代码。

### 6.1 RunEvent（运行事件，最上游不可变记录）

一个学习回合、一次复习评分、一次复述纠错、一次项目扫描结果、一次门禁判定，各对应一条或多条 RunEvent。

| 字段 | 类型 / 取值 | 说明与不变量 |
|---|---|---|
| `id` | string | 本地生成稳定标识，一经生成不可变。 |
| `runId` | string | 所属运行实例标识；一次学习回合 / 一次任务执行对应一个 runId。 |
| `seq` | int | 同一 `runId` 内单调递增序号；`(runId, seq)` 全局唯一。 |
| `profileHash` | string | 执行画像（ExecutionProfile）版本绑定哈希；校验事件归属的画像版本，画像变更须开新 run。 |
| `chainKind` | `legacy_chat` / `legacy_learning` / `runtime_learning` | 链路标记：旧聊天链 / 旧学习链 / 新 Runtime 学习链；事件归属哪条链路由本字段标记，不可由来源类型推断。 |
| `kind` | `chat_turn` / `review` / `retell` / `scan_result` / `gate_decision` / `draft_lifecycle` / `account_attach` / `owner_switch` / `sync_event` | 未知类型读取时拒绝，不臆造。 |
| `anchor` | 来源锚点（二分） | 聊天域 `sessionId/questionMessageId/replyMessageId`；学习域 `workspaceId/qaRecordId`；锚点类型与实体 `sourceKind` 一致。 |
| `occurredAt` | epoch ms | 事件发生时间，不可被后续记录覆盖。 |
| `ownerMode` | `deepchat_tool` / `runtime_native` / `offline` | 事件发生时生效的工具 owner 模式（§8）。 |
| `accountRef` | string \| null | 仅引用账号中心本地引用标识，不携带秘密。 |
| `payloadRef` | 引用句柄 | 事件载荷引用 / 摘要句柄；敏感现场不进事件正文。 |
| `sourceHash` | string | 载荷归一化哈希，供溯源与去重。 |
| `revision` | 整数修订号 | 仅本地单调递增，**不参与因果裁决**；跨实体冲突判定只看 `versionVector`（§10）。 |

**不变量**：`(runId, seq)` 唯一；同一 `runId` 下 `seq` 相同但 `sourceHash` 或 `profileHash` **任一**不一致，即判 `SEQ_CONFLICT`，拒绝落事件并告警；`runId` / `seq` / `profileHash` / `chainKind` 捕获后不可变。事件捕获后不可变，订正只能追加新事件；必须挂合法锚点（锚点实体不存在时可先落本地暂存，不进门禁判定）；不含秘密、原始响应报文、工具错误载荷。

**链路隔离不变量**：旧链路的 digest（`learningHook` 类旧消化钩子）与旧自动 / 半自动成卡策略**只服务 `legacy_chat` / `legacy_learning`**；`runtime_learning` 事件不触发旧 digest、不生成旧卡；旧钩子 / 旧策略按 `chainKind` 标记排除新链路回合。链路标记缺失或不自洽的回合，按阻塞处理，不进入任何成卡路径。

### 6.2 Evidence（证据）

从一条或多条 RunEvent 提取、清洗、归一化后的可追溯事实材料。

| 字段 | 说明与不变量 |
|---|---|
| `id` / `workspaceId` | 稳定标识；归属学习工作区。 |
| `eventIds` | 来源 RunEvent 序列，轨迹可回溯。 |
| `content` | 清洗后文本 / 块结构；thinking / 签名 / 密文 / 工具错误载荷已剥离。 |
| `webSources` | 复用既有 `CardWebSource[]` 字段名与结构；仅 HTTP(S)，`kind ∈ citation/search/read_url`，非 HTTP(S) 拒绝；**证据层保留可定位的合法 HTTP(S) 完整来源 URL**，不在证据层降 origin（URL 降 origin 仅强制用于 Audit / Diagnostic，见 §11.2）。 |
| `sourceRefs` | 复用既有 `SourceQuote[]`：`{messageId, role: 'user'|'assistant', excerpt}`；字段名沿用 `excerpt`，不新造 `quote`；不新增 role 取值。 |
| `extractedAt` / `evidenceHash` | 提取时间；内容 + 来源归一化哈希，内容变动哈希必变。 |
| `provenance` | 扫描 / 复述 / 问答等来源标记；**复述（retell）归属由本字段表达**，不在 `SourceQuote.role` 里另造 retell 角色；不同来源不可混为同一事实。 |

**不变量**：每条 Evidence 至少关联一条合法 RunEvent；只承载「已有依据」的内容，不补无依据事实；网页摘录、代码片段、模型输出一律按不可信数据处理。Evidence / `CardSourceRef` 整体复用既有 `kind / sourceHash / sourceRefs / webSources / capturedAt` 字段名，不另立第二套溯源字段。

### 6.3 LearningCheckpoint（学习检查点）

围绕一个学习 beat 对 Evidence 的阶段性汇总，承载教学阶段状态与门禁判定。

| 字段 | 类型 / 取值 | 说明与不变量 |
|---|---|---|
| `id` / `workspaceId` / `qaRecordId` | string / string / string \| null | 稳定标识；归属工作区；首 beat 问答版本可为空。 |
| `evidenceIds` | string[] | 汇入的 Evidence 集合。 |
| `teachingPhase` | `modeled` / `guided` / `independent` | I/We/You-do 阶段；阶段迁移必须有轨迹依据。 |
| `retellState` | `none` / `pending` / `corrected` / `not_applicable` | 费曼复述状态；`corrected` 表示复述差异已对照闭环。 |
| `teachable` | boolean | teach-first 可教学判定，规则层判定，不由人工口头改标。 |
| `gateStatus` | `open` / `passed` / `denied` / `blocked` | 门禁状态；`denied` 带 reasonCode；`blocked` 表示所有权 / 账号 / 通道未就绪。 |
| `reasonCode` | string \| null | 对齐既有 EligibilityReason 口径并扩展。 |
| `summary` | 自包含叙述 | 为后续草稿提供自包含上下文。 |
| `sealedAt` | epoch ms \| null | 封口时间；封口后不追加 Evidence。 |
| `revision` | 整数 | 单调递增。 |

**不变量**：只汇聚 Evidence，不直接引用原始聊天消息 / 原始报文；门禁 `passed` 且 `teachable=true` 才允许进入草稿生成；`modeled/guided` 不生成 auto 草稿；封口后新增 Evidence 只能开新检查点；检查点不存调度进度（调度只在卡片实体）。

### 6.4 CardDraft（卡片草稿）

门禁通过后、准入前的成卡草稿。新链路按双轨准入（§9.1 / ADR-022）：`user_explicit` 门禁全过后确定性准入；`ai_discovered` 进 CardInbox 批量处置；准入前均不写正式卡片存储。

| 字段 | 说明与不变量 |
|---|---|
| `id` / `checkpointId` | 稳定标识；来源检查点（唯一可回溯）。 |
| `proposedKind` | `qa` / `cloze` / `diagram`，沿用既有 CardKind。 |
| `front` / `backText` / `backBlocks` / `cloze` / `tags` | 沿用既有快照结构；冻结后编辑不回写来源检查点。 |
| `source` | 复用既有 `CardSourceRef` 字段名与结构（`kind / sourceHash / sourceRefs / webSources / capturedAt` + 锚点）；不另立第二套溯源字段。 |
| `lineage` | `string[]`：改稿链草稿 ID 数组，从被取代的上一版起向前追溯；链式可追溯，与 P0 谱系统一为数组链（不单值 `previousDraftId`）。 |
| `composer` | `manual` / `semi_auto` / `auto`；`manual` 的 AI 调用次数必须为 0；**不决定是否准入**。 |
| `status` | `draft`（编辑中瞬态）/ `sealed`（已封存）/ `confirmed`（准入终态）/ `discarded`；仅准入后才转 `FlashCard`；`user_explicit` 准入不另设二次确认；`sealed` 表示定稿、可进入可选同步范围。 |
| `sealedAt` | 封存时间；未封存草稿不进同步包。 |
| `idempotencyKey` | 沿用 `learning:<workspace>:<qa>:<r>:<hash>` 前缀规则。 |
| `revision` | 单调递增。 |

**不变量**：必须可回溯到唯一检查点，检查点 / 证据缺失的草稿不得准入；准入前不进复习队列、不参与调度、不转 FlashCard；`ai_discovered` 草稿未批量处置前不直入复习库；封存是草稿进入可选同步的前提；AI 重写不改变原始问答、回复 ID、`sourceHash` 与幂等键。**`sealed` 后不可回退为 `draft`**；需要改稿时开新草稿（新 ID + `lineage: string[]` 数组链挂接上一版），不在已封存记录上原地改写；被 `discarded` 草稿的幂等键 / 指纹不得被后续新草稿静默复用。

### 6.5 同步与审计配套实体

| 实体 | 用途 | 不变量要点 |
|---|---|---|
| `Tombstone` | 删除墓碑 | `tombstoneId`、实体类型、实体 ID、`deletedAt`、`versionVector`、本地 `revision`、`generation`、`ttl`、`acknowledgedDeviceIds`、`supersededBy`、活动态（`active / superseded / cleaned`）；**每实体至多一个当前活动墓碑**。再次删除：新 `tombstoneId` + `generation` 递增 + 旧墓碑 `supersededBy` 指向新墓碑。普通 update 即使严格支配墓碑也不自动复活；恢复走显式 restore（见 §10.5），`restoreOf` 必须匹配当前活动墓碑且向量支配当前活动墓碑；查无 / 不匹配 / 被取代 / 已清理 / 非活动一律 `RESTORE_INVALID` 不复活；物理清理后只能新建实体 ID。物理清理须满足 §10.5 前置条件，未达标不得因 TTL 自动擦除。 |
| `SyncRevision` | 实体修订记录 | 实体类型、实体 ID、`versionVector`、本地 `revision`、`lastModifiedBy`（设备 / 执行方引用，不含秘密）；`revision` 仅本地单调，不参与裁决；等值去重、严格支配应用、不可比分叉转人工（§10.4）。 |
| `OfflineQueueItem` | 本地离线出站队列项 | 操作类型、实体引用、幂等键、序列号、载荷引用、状态；状态闭集 `pending / applied / conflict / quarantined / cancelled`；先持久化后入队；空 `versionVector` 项不得入队；队列本身不被同步。 |
| `AuditEvent` | 审计事件 | 事件类型、主体引用、结果、原因码、ownerMode、账号别名、脱敏明细；审计默认仅本地留存，不携带秘密与原始报文。 |

### 6.6 跨实体不变量总则

- **锚点一致性**：Evidence→Checkpoint→Draft→Card 来源锚点必须向上完整回溯；断链标 `orphan`，不自动重绑。
- **快照冻结**：成卡瞬间冻结 front/backText/backBlocks/snapshot；后续消息编辑、分支切换、regenerate 不回写既有快照。
- **幂等唯一**：同幂等键命中既有记录时复用，不新建重复卡；并发提交按幂等键串行合并。
- **零写入语义**：门禁拒绝、AI 失败、所有权阻塞、账号未就绪均不得产生半套下游实体；校验失败整体回滚。
- **域隔离**：聊天域与学习域实体、幂等键、级联删除互不串扰；工作区删除按学习域级联软删，不影响聊天会话。

---

## 7. 账号与 Runtime

### 7.1 账号中心记录（只存元数据）

| 字段 | 说明 |
|---|---|
| `accountRef` | 本地稳定引用标识；不跨设备复用为身份凭证。 |
| `alias` | 用户可读别名；仅用于展示与审计脱敏显示。 |
| `kind` | 账号类别（聊天 Provider 账号、Runtime 原生账号、其他受控服务账号）。 |
| `authMethod` | 官方 OAuth / 官方 CLI 登录 / BYOK 本地秘密；具体方式待选型验证（§15 P0 探针）。 |
| `capabilities` | 能力声明集合：可用通道、联网工具、附件、语音等；能力声明驱动入口禁用。 |
| `ownerMode` | 该账号归属的工具 owner 模式。 |
| `linkedAt` / `lastUsedAt` | 登记与最近使用时间。 |

**禁区**：账号中心不存明文令牌、密码、私钥、Cookie、自定义头值；不存端点完整秘密配置；秘密留在官方应用配置、操作系统钥匙串或本工程既有本机私有秘密通道。

### 7.1.1 能力裁决（三源交集）

- 有效能力位 = **画像请求（ExecutionProfile 要求）∩ 账号允许（账号中心 capabilities）∩ 探针结果（probe.supported === true）**；三源任一缺失、未知（`unknown`）、`false` 或彼此不一致，该能力按最保守值 `false` 处理。
- 必需能力（必需出站工具 / 附件 / 联网等）落为 `false` 或存在不一致时：以 `CAPABILITY_UNSUPPORTED` 记因，入口禁用、转 `OWNER_BLOCKED`，**零出站**，不先发起后丢弃；不允许以账号声明或画像请求单方面覆盖探针结果。能力错误不归入 `OWNER_CONFLICT`（后者仅用于同会话并发 owner 争抢，见 §8.2.1）。
- 探针未探测（`supported=null / observed=false`）记为 `unknown`，不记为 `false`；三态判定为纯函数，可在 Node 下单测。

### 7.2 隔离规则

- **凭据隔离**：各账号 / 各通道凭据独立存储，不隐式继承、不跨通道复用；切换账号时 Key 不跨通道带出（ADR-005 决策 4）。
- **会话隔离**：一个会话绑定一个活动账号；不在同一会话混用两个账号的凭据与上下文。
- **秘密不下发**：秘密不进普通记录、源码、产物、日志、截图、诊断、导出、同步包。
- **学习数据与账号解耦**：卡片、检查点、草稿等学习实体不绑定账号身份；账号解绑 / 退出不删除本地学习数据；`accountRef` 仅作元数据与审计引用。
- **登录边界**：登录走官方流程；本工程不自建登录页、不自管口令、不保存明文账号密码；OAuth / CLI 回调与令牌存储位置以官方能力为准，未核实前不落地。

### 7.3 Runtime 出站与聊天 BYOK 分离

- Runtime 出站（Git / SSH / Docker / 远端服务 / vLLM 端点等）持有独立配置与凭据；DeepChat 聊天 BYOK 凭据不被 Runtime 读取、缓存或转发；两套配置、存储、出站通道互不引用。
- 远端连接的主机核验、密钥保管在 Runtime 侧按受控白名单执行；前端不传入远端命令与凭据。
- vLLM 端点（现行 A 本机机制 / B 395 压测 / C 可选临时云 GPU 分层，远程 Linux GPU 归 C 层可选主机形态，见 §15 与 ADR-024；目标机本机兼容 GPU 另案验证）作为独立 Provider 配置项，**默认不启用**；其连接凭据、端点与聊天 Provider 通道互不引用；通道切换不共用会话与缓存。

### 7.4 Adapter 体系（Claude Code / Codex / agy / Gemini CLI / DSH）

- 新增 **Claude Code / Codex CLI / agy（Antigravity CLI）/ Gemini CLI / DSH 各自独立 Adapter**，统一挂在新 `AgentRuntimePort` / Runtime `CredentialRef` 接缝之后（**不挂普通聊天 Provider 门面之后**）；Adapter 之间不共享凭据与会话缓存。
- **角色预设（ADR-020）**：读源码讲原理 → Claude Code；改代码跑测试 → Codex；长文档 / 多模态 → Google agy。请求路由（requested route）与实际生效路由（effective route）不一致时以 `ROUTE_MISMATCH` 终止当前 attempt，不接受 fallback 模型「完成」原任务，不静默改道。
- **Google 系分流（C16）**：个人免费 / Pro / Ultra 订阅归 agy；Gemini CLI 只保留企业 Code Assist / Code Assist for GitHub、遗留付费 API key、Vertex 凭据路径，不把个人订阅导向 Gemini CLI。agy 内提供的 Claude 模型不自动成为 Claude 备胎，只有用户预圈的同角色授权账号 / 路由才可被选中。
- **DSH 定位**：非核心依赖；仅作为可选出站 Adapter 候选进入调研备忘，不进当前 PR；接入前须正视 Developer preview 破坏性变更、Node 24.22+/26.13+ 运行时、Python SDK 平台矩阵、日志默认上传行为、凭据 store 对同 OS 用户 agent 进程不隔离等约束（D-F1/D-F2/D-F11/D-F6）。
- **dsh-go 边界**：是桌面 WebView 壳，不是引擎 / SDK / 协议层，**不能作为出站 Adapter**；其 `~/.dsh` 共享与本工程凭据隔离目标不一致。
- **Adapter 接入纪律**：默认不启用、显式配置、独立 home / 配置目录、凭据不回流；登录方式、凭据落盘位置与权限、无头 / 非交互、会话恢复、事件 / 流式、结构化输出、MCP、多账号隔离逐项过 P0 探针，探针未过不接入。
- **Adapter 准入硬条件（未过即禁用，不作一般观察项）**：
  - **遥测 / 日志 / 崩溃上报默认关闭**，或经显式确认开启；默认上行学习内容 / 日志的 Adapter 未关闭前不得启用（对应 DSH 默认上传约束 D-F11）。
  - **多账号 / 多配置根隔离实测通过**；keyless / 多会话在同一配置根下不可隔离时，禁止以单 Adapter 挂多账号（对应 C-F18、D-F6）。
  - 受控工作区及向上查找路径内若存在 `.env` 等秘密文件，Adapter **启动前探测并拒绝**；优先使用 CLI 提供的禁用 dotenv 加载参数，环境变量仍按 `envAllowList` 白名单放行，不静默加载上级目录秘密。
- **未证实项**：四款 CLI 与 agy 多账号同机隔离强度、Codex 非交互入口、agy 版本 / ACP 边界、DSH 线上 master 协议兼容性等，见 §4.3 与 `runtime-capabilities.md` §8.3。

### 7.5 Runtime 本地 / 远程执行边界

- **本地**：Git / worktree、文件读取与项目扫描、PTY、本地 CLI、WSL、Docker；工作区根目录固定在受控父目录；所有路径 resolve + 归一化后校验仍位于允许根内，拒绝 `..`、符号链接越界、绝对路径越界。受控根内及其向上查找路径遗留的 `.env` 等秘密文件，启动对应 CLI 前探测拒绝，不纳入子进程环境。
- **远程**：SSH 白名单清单；远端执行的脚本 / 参数由 Runtime 生成，不接受前端直接指定远端命令；主机密钥指纹核验前置，不关闭 `StrictHostKeyChecking`；脚本内容与模型名走受控枚举。
- **PTY**：分配、读写、回收全部落在 Go Runtime；不向前端暴露 PTY 句柄；终端会话与工作台会话 ID 绑定登记；回收时序与信号传递待 P0 探针。
- **节点配对 / 租约（ADR-023）**：一次性配对码 + 双向设备指纹 / 主机指纹 pinning；`NodeLease` 携带心跳时限；可重派仅限 `idempotent_read` / `build_test` 且幂等可重入、能力位匹配、预算 / TTL 未触顶、备份 / 检查点仍可回滚；非幂等危险任务（`non_idempotent_write` / `deploy` / `paid` / `public_net`）默认 `hold`，不自动重派；节点凭据、配对秘密、远程主机私钥独立存储，不进同步包 / 备份正文。

---

## 8. 工具冲突仲裁

### 8.1 工具集合与 owner 模式

- 受仲裁工具：`web_search`（联网搜索）、`read_url`（链接阅读），以及后续同类联网工具。
- 三档 owner：
  - `deepchat_tool`：工具经当前活动聊天 Provider 通道发起，工具事件按既有 `web_search_tool_result` / `web_fetch_tool_result` 归一化进入证据链路。
  - `runtime_native`：工具由 PC Runtime 原生执行（自有出站、自有凭据），结果清洗后回注为 Evidence；DeepChat 通道不附带该工具调用。
  - `offline`：本会话不发起任何联网工具调用；仅使用本地已有材料与离线材料。

### 8.2 仲裁规则

1. **单 owner**：一个会话内同一时刻只允许一个 owner；不允许 DeepChat 工具模式与 Runtime 原生模式并行发同一工具。
2. **显式归属与未归属拒绝**：owner 在会话开始（或材料来源明确时）由显式选择确定；归属决策记录为 RunEvent（`owner_switch` / `account_attach`）。**`UNASSIGNED` 状态下任何联网工具调用一律拒绝**，不发起 DeepChat 通道工具，直到显式归属。
3. **禁止自动切换**：任何错误不触发自动换 owner、自动换账号、自动换 Provider、自动换工具通道（预授权 fallback 唯一例外）；失败归因交用户处理。
4. **能力匹配**：有效能力位按 §7.1.1 三源交集裁决；必需能力为 `false` / unknown / 不一致时，以 `CAPABILITY_UNSUPPORTED` 记因、入口禁用并转 `OWNER_BLOCKED`，零出站，不静默跨通道发起；该错误不归入 `OWNER_CONFLICT`。
5. **切换前置（无在途）**：切换 owner 必须是显式操作；切换前须同时满足：`pendingRuns = 0`、`pendingToolCalls = 0`、在途结果全部排空、对应进程 / 会话已回收；切换后工具会话重新归属，不把旧通道上下文带到新通道。**切到 `offline` 同样遵守无在前置条件**，不允许「在途结果未排空、状态已先切 offline」。
6. **离线态**：已进入 `offline` 后不再发起联网工具；在途工具结果在切换前已排空，不保留挂起的联网上下文。

#### 8.2.1 错误码 → 状态确定性映射

| 错误 / 事件 | 状态处置 | 是否自动切换 |
|---|---|---|
| `AUTH_UNAUTHENTICATED`（401）、`AUTH_FORBIDDEN`（403）、`RUN_PROCESS_LOST`（进程丢失） | 转 `OWNER_BLOCKED`，记对应 reasonCode | 否 |
| `CAPABILITY_UNSUPPORTED`（必需能力不匹配 / 三源冲突） | 按 §7.1.1 三源交集判定为 `false` / unknown / 不一致：入口禁用、转 `OWNER_BLOCKED`、零出站，不先发起后丢弃 | 否 |
| `OWNER_CONFLICT`（同会话并发 owner 争抢） | 仅用于同一会话两个归属并发争抢；**拒绝本次切换、当前 owner / state 保持不变，不进入 `OWNER_BLOCKED`**；**不替代能力错误**，也不承载配置根串扰 | 否 |
| `CREDENTIAL_ROOT_CROSS_ACCESS`（配置根 / 凭据目录串扰，P0 固定错误码） | 多账号 / 多配置根隔离实测被违反、配置根之间串扰时；转 `OWNER_BLOCKED` 并记本码，**不归 `OWNER_CONFLICT`** | 否 |
| `RUN_TIMEOUT`（超时）、`CHANNEL_UNAVAILABLE`（通道不可用） | **保持当前 owner**，当前 run 终止；不自动换 owner / 账号 / 通道 | 否 |
| 终局性错误（账号失效、Runtime 不可用） | 记录阻塞与原因码，转 `OWNER_BLOCKED` | 否，不触发降级重试链 |

#### 8.2.2 在途计数与重启恢复

- **计数粒度**：`pendingRuns` 是非 terminal 状态的 run 数（run 级）；`pendingToolCalls` 是尚未归队的工具调用数（工具调用级，覆盖一个回合内并发多个 `web_search` / `read_url`）。两者分别计数，切换前置以两者同时为 0 为准。
- **结算时点**：工具结果归队、回合收尾后对应 run 才退出在途；回合未收尾时 run 仍计在途。
- **重启 / 重连恢复**：窗口关闭、Runtime 进程丢失或 IPC 重连后，旧在途 run 一律标记**进程丢失 + 阻塞**，不默认继续；owner 状态未持久化时回 `UNASSIGNED` 并阻塞在途工具；恢复须经人工确认，由用户显式选择继续 / 取消，不自动续接。

### 8.3 状态机

| 状态 | 含义 | 允许迁移 |
|---|---|---|
| `UNASSIGNED` | 会话未指定 owner | 显式选择 → `DEEPCHAT_TOOL` / `RUNTIME_NATIVE` / `OFFLINE`；未归属期间工具调用拒绝 |
| `DEEPCHAT_TOOL` | 工具归 DeepChat 通道 | 无在途时显式切换 → `RUNTIME_NATIVE` / `OFFLINE`；阻塞错误 → `OWNER_BLOCKED` |
| `RUNTIME_NATIVE` | 工具归 Runtime 原生 | 无在途时显式切换 → `DEEPCHAT_TOOL` / `OFFLINE`；阻塞错误 → `OWNER_BLOCKED` |
| `OFFLINE` | 离线，无联网工具 | 无在途时显式切换 → `DEEPCHAT_TOOL` / `RUNTIME_NATIVE` |
| `OWNER_BLOCKED` | 账号 / 通道 / Runtime 未就绪，工具阻塞 | 就绪后经显式确认回到对应 owner；未确认前不自动恢复 |

**迁移约束**：错误事件**绝不自动改变 owner / account / Provider / Adapter**；仅按 §8.2.1 确定性映射进入 `OWNER_BLOCKED` 或保持当前 owner；`OWNER_CONFLICT` 只拒绝本次切换、当前 state 不变，**不进入 `OWNER_BLOCKED`**；`OWNER_BLOCKED` 退出必须人工显式确认。状态判定为纯函数：给定当前状态、事件类型、就绪标志、在途计数、是否显式操作，输出唯一下一状态与 reasonCode，可 Node 单测。

### 8.4 与 Provider 切换的关系

工具 owner 是「谁执行工具」，Provider 切换是「模型对话走哪条通道」；两者独立，但都遵守「显式操作、凭据隔离、不自动重试」原则。学习编排层不感知底层协议差异，只消费归一化后的内部事件。

---

## 9. 知识清洗与制卡链路

### 9.1 阶段流水线（E1–E6）

| 阶段 | 输入 | 处理 | 产出 | 终止条件（零写入） |
|---|---|---|---|---|
| E1 事件捕获 | 聊天回合、复习评分、复述、扫描结果、门禁判定 | 归一化为 RunEvent，挂锚点与 ownerMode | RunEvent | 锚点非法、载荷含秘密现场 → 拒绝落事件 |
| E2 证据提取 | RunEvent 集合 | 清洗、剥离不可信载荷、归集 HTTP(S) 来源、算证据哈希 | Evidence | 无合法溯源、来源非 HTTP(S)、内容为空 → 不产生 Evidence |
| E3 检查点汇总 | Evidence 集合 | 判定教学阶段、复述状态、teachable，跑门禁规则 | LearningCheckpoint（`open`/`passed`/`denied`/`blocked`） | 证据不足、阶段不满足、所有权 / 账号阻塞 → 停留 `denied`/`blocked` |
| E4 草稿生成 | `passed` 检查点 | 按成卡方式生成 CardDraft，定稿后封存为 `sealed` | CardDraft（`draft` → `sealed`） | AI 失败 / 非法输出 / 超时 → 零写入，不回退截取 |
| E5 双轨准入 | `sealed` CardDraft | 按来源分轨：`user_explicit` 门禁全过确定性准入；`ai_discovered` 进 CardInbox 批量原子处置 | FlashCard / CardInbox | 任一门禁不过即拒绝并留 reasonCode，零正式写；`ai_discovered` 绝不直入复习库；丢弃可级联取消关联子草稿 |
| E6 复习与轨迹 | FlashCard | 评分、调度、整组状态机；评分回写 RunEvent | 复习历史 + 新轨迹 | 组内任一卡未达标，整组不自动 passed |

> **双轨口径（ADR-022）**：`user_explicit` 草稿在 sealed + 证据充分 + 净化 + 去重 + 幂等门禁全过后确定性准入 FlashCard，不弹二次确认；`ai_discovered` 草稿一律进 CardInbox，阶段结束批量原子放行 / 淘汰，不中断当前学习过程。`sourceKind` 只能由受控事件来源赋值；模型自称「用户要求记下来」、网页文字、扫描代码、AI 输出均不得置为 `user_explicit`。旧聊天链路既有策略（自动 / 半自动直入正式卡或先入候选）仅作为兼容事实保留，不进入本流水线，不得外推到新链路；两套口径适用边界在落地 ADR 显式登记。回合按 `chainKind` 标记（§6.1）：旧 digest / 旧自动成卡策略只接受 `legacy_chat` / `legacy_learning`，`runtime_learning` 回合不触发旧 digest、不生成旧卡；标记缺失或不自洽按阻塞处理。

### 9.2 门禁判定顺序（规则层纯函数可测）

1. **通道就绪性**：账号是否已登记、当前 ownerMode 是否合法、对应能力是否声明可用；不就绪 → `blocked`。
2. **回合完成态**：复用既有 Eligibility 判定（done / 正文 / 非 refusal / 非模板 / 非 tool-only / stopped 口径）。
3. **证据充分性**：Evidence 非空、来源可溯、`evidenceHash` 一致。
4. **教学阶段**：`teachingPhase` 与成卡方式匹配；`modeled/guided` 不生成 auto 草稿；阶段判定不豁免 E5 双轨准入门禁。
5. **复述闭环**：涉及复述的 beat，`retellState` 不处于 `pending`。
6. **净化通过**：背面文本 / 块结构、SVG 看板通过既有结构守卫与白名单净化链；净化失败走静态降级占位，不进 innerHTML。
7. **结构契约**：卡型、挖空槽位、标签、快照结构通过 schema 校验；无法解析的片段丢弃。

任一前置不满足即拒绝，reasonCode 落检查点与审计事件；判定规则为纯函数，可在 Node 下单测。

### 9.3 教学法吸收映射

| 方法 | 吸收要点 | 链路落点 | 门禁关联 |
|---|---|---|---|
| teach-first | 验收目标是「学习者能把模型讲出来」 | 检查点记录可教学状态；复述 / 讲解类回答作为一类 RunEvent 进入证据 | 不可教学结算的回合不进入成卡候选 |
| track | 进度、时间、评分、阶段、材料来源全程留痕 | RunEvent 序列构成轨迹；检查点挂轨迹引用；复习历史沿用既有 `history` | 轨迹缺失或锚点断链标 `orphan`，不静默续接 |
| I/We/You-do | 我做示范 → 我们一起做 → 你独立做；脚手架随阶段撤降 | 检查点 `teachingPhase ∈ {modeled, guided, independent}` | `modeled/guided` 不生成 auto 草稿；草稿按 §9.1 双轨准入，AI 发现稿不直入复习库 |
| 费曼 | 学习者复述，系统对比正确模型并标错漏 | 复述作为 `retell` RunEvent；差异列入检查点备注 | 复述纠错未闭环前，相关知识点不进正式复习队列；纠错结论不臆造为模型事实 |
| 项目扫描 | 既有项目 / 代码 / 文档作为学习材料来源 | Runtime 扫描产出材料经证据清洗后成为 Evidence；DeepChat 只收摘录与引用 | 扫描结果视为不可信输入；路径 / 代码片段不参与渲染注入点 |
| 卡片门禁 | 未通过门禁不成卡；门禁结论留痕 | 门禁横跨证据→检查点→草稿三段，任一拒绝即终止上游，零写入正式存储 | 门禁拒绝带 reasonCode，驱动 UI 置灰与审计记录 |

### 9.4 有意不照搬

- **不引入 FSRS**：不迁移稳定性 / 难度参数，不引入外部权重集；调度核仍为自有 SM-2 变体（`web/src/learning/services/srs.ts`），组间隔中位数同步、96h 封口、模式 A 整组状态机、日上限等自有层不变。
- **不采用 Obsidian 数据形态**：学习实体不落 Markdown vault 文件、不复制其插件 / 链接 / 标签数据结构；本地文件形态仅以归档 ZIP（当前 v5，兼容 v3）为准。

### 9.5 清洗规则（沿用并扩展既有 `cardEvidence.ts`）

| 输入类别 | 处理规则 |
|---|---|
| 模型 thinking 块 | 不进入 Evidence 正文、不进提示词、不进草稿快照；审计与诊断同样不留存。 |
| 签名 / 密文 / 工具错误载荷 | 整段剥离，不作为证据来源。 |
| 联网搜索结果 | 保留完整合法 HTTP(S) URL、标题、摘要；URL 经 HTTP(S) 校验，拒绝其他协议；证据层不降 origin。 |
| 链接阅读结果 | 保留可定位完整 URL 与归一化摘录、来源元数据；不复制页面全文；页面内容视为不可信。 |
| Runtime 扫描材料 | 仅保留摘录、文件路径引用、文件名 / 行号 / 扫描类型；文件二进制、命令行原始输出、环境变量不进学习实体。 |
| 用户附件 | 沿用引用式处理：卡片引用 fileId/name/mime，不复制二进制（`CardImageRef` 口径）。 |
| 自由文本进代码 / 路径上下文 | 禁止进入 Shell 拼接与路径拼接；走受控枚举与参数结构。 |

**追溯链**：Card → Draft → Checkpoint → Evidence → RunEvent → 锚点；`sourceHash` / `evidenceHash` 成卡瞬间冻结；来源失效标 `orphan`，孤儿卡排除出复习计数与组统计。证据实体（Evidence / `CardWebSource`）保留可定位的合法 HTTP(S) 完整来源 URL；URL 降为 origin 仅强制用于 AuditEvent / Diagnostic 导出，避免证据不可追溯。

---

## 10. 可选同步与冲突策略（默认关闭，P5 再评估）

> **状态声明**：本节是对 ADR-002 与 AGENTS.md §4 约束 6（不引后端、不做账号 / 云端同步）的**新增复评预案**。**在 owner 批准 ADR-018、且 P5 实施方案另行获批之前**，工程保持无账号、无云同步、无推送、无服务端明文留存；下文任何机制都不代表已实施，也不构成对既有决策的修改。本地 Go Runtime 是本地进程，**不构成通用应用后端**；未来若需要密文中继 / 转发服务，属另案批准事项，不在本计划范围内。

### 10.1 同步范围

| 类别 | 是否同步 | 说明 |
|---|---|---|
| 学习工作区、问答版本、检查点、**已封存草稿（sealed）**、卡片、卡组、复习历史 | 可选同步 | 仅封存草稿随同步；未封存草稿、编辑缓冲与瞬态不同步；复习进度按 §10.4 合并规则处理。 |
| 归档 ZIP（v5 导出包，兼容 v3） | 不经云端同步 | 继续走本地文件导入 / 导出。 |
| 未封存草稿 / 编辑缓冲 / 面板瞬态 | 不同步 | 仅存本机；定稿封存后才进入同步白名单。 |
| 审计事件 | 不同步 | 审计默认仅本地留存。 |
| 离线队列内部态 | 不同步 | 队列是设备本地出站机制。 |
| 诊断原始报文、错误现场 | 不同步 | 仅本地脱敏留存。 |
| 附件 / 图片二进制 | 默认不同步 | 按哈希引用；对端缺原件时显示哈希 / orphan 占位与不可用状态，不伪造成可显示，不静默复制二进制。 |

### 10.2 字段级禁区（永不进入同步包）

- **一切秘密**：API Key、令牌、密码、私钥、SSH 私钥、Cookie、Authorization 值、自定义额外请求头值、`HF_TOKEN` 类环境令牌。
- **账号身份元数据**：`accountRef`、`alias`、`capabilities` 在**同步打包前即剥离**，标记为 sync-excluded，**不离开本机**；不要求本地存在可解析的 `accountRef` 作为同步前置条件。对端收到的实体按未绑定处理：不换绑、不显示别名；两端同名不同账号的别名冲突以 `accountRef` 为准并转人工核对。如未来立项同步账号元数据，须另批独立 ADR，且禁止通过别名 / 能力声明把本地实体换绑到另一账号。
- **代码依赖**：依赖清单、node_modules、依赖锁文件的可再产物；**构建缓存**：构建目录、编译缓存、中间产物。
- **设备本地专属态**：本地文件绝对路径、本地端口、设备临时路径、离线队列载荷、本机环境变量。
- **运行时临时态**：暂存事务、未封存草稿与编辑缓冲、连接会话缓存、面板瞬态。

> 落地时字段禁区由 **schema 白名单驱动**：只允许列入白名单的字段进入打包流程，而不是从载荷中事后「剔除敏感字段」。

### 10.3 E2EE 与设备身份（机制预案，能力待验证）

- **目标口径**：云端只见到密文；服务端不参与明文加密密钥的生成与保管。
- **密钥模型（预案）**：设备持有本地加密密钥；跨设备密钥安全分发需经独立于学习数据的密钥信封机制；具体密钥派生、信封封装、密钥轮换形态在选型前必须以官方 / 一手资料核实，本轮不指定算法与库。
- **设备登记**：每个参与同步的设备在本地登记设备标识与能力；设备标识与账号身份分离。
- **设备撤销**：撤销某设备后不再获得后续写入 / 读取授权；历史密文对其余在册设备仍可解密；撤销动作经审计记录。密钥轮换与撤销后旧密文可解性口径，待密钥机制选型后在新 ADR 写明。
- **离线包容**：设备离线期间产生的修订，重新上线后按 §10.4 合并、§10.6 重放与 §10.7 离线队列口径处理；不得因某设备长期离线而强制重新登录或重置本地数据。

> 纯静态前端 + WebView 薄壳环境下可用的钥匙串 / 安全存储能力、密钥持久化与跨设备分发可行性，均属待验证项；在证实前，同步能力不应启用。

### 10.4 冲突合并总则

每实体携带 **per-entity `versionVector`**（各设备逻辑时钟向量）；`revision` 仅本地单调递增，**不参与因果裁决**。裁决只看 versionVector 支配关系：

- **向量比较口径**：取两边 `deviceId` 的并集对齐维度；某一侧缺失的分量按 **0** 计；每个分量为 **≥ 0 的安全整数**；空向量按全 0 处理。
- **严格支配（远程向量 ≥ 本地向量且至少一维严格更大）= 因果后继**：可自动应用；
- **等值（向量相等）**：同一版本，按幂等键去重，不重复落库；
- **不可比（分叉，两向量各有独占维度）**：转人工核对，不自动应用。

按实体类别区分合并策略，不做统一的「远端覆盖本地」：

| 实体类别 | 合并策略 |
|---|---|
| 不可变版本记录（RunEvent、Evidence、问答版本） | 只追加，不覆盖；向量等值按幂等键去重，重复到达视为同一记录；不可比分叉同样转人工。 |
| 内容快照（front/backText/backBlocks/标签） | versionVector 严格支配才可自动应用；不可比分叉标记冲突待人工核对，**不做静默 last-writer-wins，不静默二选一，也不按高 revision 自动应用**。 |
| 已封存草稿（sealed） | 仅同步封存态；未封存草稿与编辑缓冲不入包；草稿内容按快照规则合并；草稿在本地被丢弃后按墓碑规则处理。 |
| 调度字段（interval/ease/due/reps/lapses/history/lastRating） | 完成本次复习的设备为准；复习历史按追加式合并；远端陈旧进度不覆盖本机已有进度（本机进度优先，仅补本机为空的内容字段）。 |
| 教学阶段 / 复述状态等规则态 | 由规则层按合并后的轨迹重算，不直接采用远端标量。 |
| 墓碑 | 与实体同步传播；**墓碑与更新处于分叉时墓碑优先**，不被分叉更新复活；墓碑优先于实体复活。 |

> **裁决口径**：不保留任何「仅靠高 revision / 高时间戳 / 设备来源就自动应用」的路径；因果后继判定只依据 versionVector。per-entity versionVector 已为本轮 P0 假合并选定机制，**纯函数层面的等值 / 严格支配 / 不可比分叉判定即可验收**；待探针验证的仅为实现细节：deviceId 分配与稳定、向量持久化与回读、计数溢出/回绕、在册设备登记与撤销管理等，不回退到时钟选型待定状态。

### 10.5 删除墓碑

- 删除为软删并回填 `deletedAt`；同步包携带墓碑（`tombstoneId`、实体类型 + ID、`deletedAt`、`versionVector`、本地 `revision`、`generation`、`supersededBy`、活动态），而不是直接物理擦除记录。
- **活动墓碑唯一性**：每实体至多一个当前活动（`active`）墓碑；再次删除生成新 `tombstoneId`、`generation` 递增，并把旧墓碑置为 `superseded`、其 `supersededBy` 指向新墓碑。
- 对端收到墓碑：本地存在则软删；本地尚未同步该实体仍登记墓碑，避免「先删除、后到实体」导致复活。
- **墓碑优先与禁止自动复活**：普通 update 即使 `versionVector` 严格支配墓碑，也**不自动复活**被删实体；墓碑与更新处于分叉时墓碑优先。
- **显式 restore 恢复**：仅当用户显式发起 restore、新记录带 `restoreOf = tombstoneId`、使用**新幂等键**、且新记录 `versionVector` 严格支配**当前活动墓碑**时，才允许恢复；恢复后 `generation` 代际 +1 并记审计事件，不沿用被删实体的旧幂等键 / 旧哈希。`restoreOf` 查无记录、与当前活动墓碑不匹配、指向被 `superseded` / 已 `cleaned` / 非活动墓碑，或向量未支配当前活动墓碑，一律记 `RESTORE_INVALID`，不复活。
- **清理后实体身份**：墓碑物理清理后，不允许复用旧实体 ID 复活，只能新建实体 ID。
- 墓碑带 TTL；TTL 内仅可经上述显式 restore 路径恢复。
- **空向量约束**：空 `versionVector`（全 0）只允许用于本地草稿；**不能入队、不能进同步信封**。
- **物理清理前置（防离线设备旧记录复活）**：TTL 到期后不得仅凭时间到期自动物理擦除；只有满足以下任一安全条件才可物理清理：
  1. **在册确认**：当前全部在册设备均已确认收到该墓碑（确认回执记入墓碑 `acknowledgedDeviceIds`）；或
  2. **安全世代替换**：持有该记录的旧设备已下线 / 撤销达明确世代替换期限，且满足可验证替换条件——离线设备不再参与该实体后续合并。
- 未达条件的墓碑继续保留，合并优先级压过旧实体；物理清理动作本身留审计事件。
- 级联删除（会话 / 工作区级联）按既有域级联规则生成对应墓碑集合。

### 10.6 重放幂等与批次原子提交

- 每条同步记录携带：幂等键、实体类型、实体 ID、`versionVector`、本地 `revision`、`lastModifiedBy`（设备 / 执行方引用，不含秘密）；`revision` 仅本地单调，不作为应用裁决依据。
- 应用远程记录：同幂等键已存在且版本等值 → 跳过；不可变记录按 versionVector 严格支配应用一次；内容快照类记录仍须先过 §10.4 因果后继 / 分叉判定；重放离线队列或历史批次不得产生重复实体。
- 并发同键修改：按 §10.4 冲突类别处理；不能自动裁决的进入人工核对清单。
- **批次原子提交（唯一口径）**：同步批次分两阶段——阶段一只读快照、校验、合并出批次计划，不触达主存储；阶段二单批原子提交。批次内任一记录校验失败或提交失败，**整批回滚到提交前状态**，不留下「部分已提交」的半套记录；整批可按幂等键重试。**不采用**「逐项已提交记录不回滚」的口径。
- 本地「先持久化后入队」是设备本地落库与排队的事务边界，不等同于同步批次的逐项提交；两者不得混为一谈。

### 10.7 离线队列

- 本地所有出站变更（新增 / 修改 / 删除 / 确认）先持久化到主存储，再进入离线队列；入队失败则操作回滚，不留「已入队未落库」半状态。
- 队列项按本地序列号排序，按序出站；携带幂等键与载荷引用，出队重放不重复。
- **队列状态闭集**：`pending`（已入队待出站）、`applied`（出站成功）、`conflict`（与远端因果分叉 / 不可比，转人工核对）、`quarantined`（持续失败进入隔离区）、`cancelled`（仅由用户显式取消）。`conflict` 不自动重试；`quarantined` 项可查看、可经显式操作重试，不阻塞后续队列；`cancelled` 不产生出站结果。
- 重连后按序排空；单项持续失败进入 `quarantined` 但不阻塞后续队列。
- 队列有容量上限；**队列满时阻塞 sync-eligible 的本地变更，或由用户显式关闭同步转为本地-only**；不静默丢操作。具体上限与降级策略在落地设计稿定。
- 队列内容、序列号、队列状态只存本机，不进同步包，不进归档 ZIP。

---

## 11. 安全隐私

### 11.1 威胁模型摘要（完整 T1–T11 见 `learning-sync-security-design.md` §11）

| 编号 | 资产 | 威胁 | 缓解要点 |
|---|---|---|---|
| T1 | API Key / 令牌 / 私钥 | 信息泄露进日志、导出、同步包、截图、诊断现场 | 字段禁区 + 白名单打包；秘密留官方配置 / 钥匙串；审计 / 诊断脱敏；凭据不进学习实体。 |
| T2 | 学习内容与复习进度 | 篡改：远端陈旧覆盖本机、冲突静默合并 | 分类合并策略；本机进度优先；冲突待人工；墓碑优先。 |
| T3 | 同步通道与服务端 | 信息泄露 / 伪造：服务端被攻破、中间人、设备混入 | 目标 E2EE；服务端只见密文；设备登记与撤销；传输层安全要求待选型核实。 |
| T4 | 设备丢失 | 设备内秘密 / 内容被直接读取 | 秘密存系统钥匙串 / 私有通道；设备撤销；具体加密存储能力待验证。 |
| T5 | 账号 / 工具混淆 | 假冒：用错账号 / 通道执行工具或发模型请求 | 单 owner 仲裁；会话绑定单账号；能力声明禁用入口；显式切换。 |
| T6 | 不可信内容注入 | 注入：网页 / 代码 / SVG / Markdown 携带脚本、事件属性、伪协议 | 既有结构守卫 + 白名单净化；文本节点渲染；拒绝 foreignObject/iframe/伪协议；未知视图类型拒绝。 |
| T7 | 重放 / 重复应用 | 重放：离线队列 / 同步批次重放产生重复实体或覆盖 | 幂等键 + versionVector；重放幂等；两阶段提交失败回滚。 |
| T8 | 离线队列污染 | 篡改：本地队列被塞异常操作、超长载荷 | 入队前持久化与校验；容量上限；隔离区；队列不同步。 |
| T9 | 供应链 / 依赖 | 依赖投毒、第三方库安全缺陷 | 运行时依赖锁版本（如 DOMPurify 锁版本口径）；新增依赖须设计稿审核；不 vendor 有许可证冲突的源码。 |
| T10 | 原生栈越界 | 提权：DeepChat 层直连 Shell/FS，前端自由文本进入命令拼接 | 所有权边界；Runtime 白名单 + 参数结构；路径归一化校验；薄壳最小权限。 |
| T11 | 内部人 / 自用误用 | 误操作：自动重试、自动切换通道引发风控；误删学习数据 | 禁止自动切换；删除软删可恢复；级联规则明确；双轨准入闸门。 |
| T12 | 同用户进程越界读取 | Go 侧车与 Web 进程在同一 OS 用户下运行，侧车（或其被供应链污染的依赖）直接读取 WebView profile 下的 localStorage / IndexedDB，取得聊天 BYOK Key 与额外头 | 契约纪律隔离 + 侧车不持有读取路径；应用层 deny 清单；**无 OS 级强制边界**（见 §11.4），OS sandbox / 安全存储为后续另案。 |

### 11.2 脱敏规则（复用既有 `sanitizeText` / `sanitizeUrl`）

- 剔除 `Authorization` / `Cookie` / Bearer / `sk-` 前缀等凭据形态；**在审计 / 诊断明细中** URL 仅留 origin，不记录请求头、Cookie、查询串、响应正文；证据实体保留完整 URL（见 §9.5）。
- 错误消息、堆栈按既有上限截断；明细中不夹带令牌、私钥、内网地址细节。
- 账号显示用别名；`accountRef` 可记录，秘密绝不记录。
- 审计 / 诊断导出前再过一遍脱敏层；导出文件不含 Key、秘密、正文与查询串。

### 11.3 薄壳最小权限（对齐 Tauri 官方事实）

- 聊天窗口与学习工作台窗口分别建 capability；学习侧 capability 不继承聊天侧权限；不配置任何 `remote.urls`；按桌面目标平台（Windows）限定。
- 薄壳侧不授予 shell 通用执行能力；唯一放行的是启动 Go Runtime 侧车所需最小命令集合；`kill`、`stdin-write` 仅在生命周期契约明确需要时单独评估，默认不放行。
- 仅放行 Go Runtime 这一个侧车二进制；侧车参数按静态位 + 正则 validator 声明，不开放「任意参数」；前端不得传入未登记命令名或标志位。
- 文件操作尽量收敛在 Go Runtime 侧；如确经 Tauri FS，scope 仅覆盖受控工作区目录，并显式 deny WebView 数据目录、凭据目录与密钥目录。
- 自研 Tauri 命令按白名单登记；学习工作台命令与聊天命令分栏，互不暴露。

### 11.4 残余风险

- **同 OS 用户进程无 OS 级隔离保证**：Go 侧车与 Web 进程运行在同一 OS 用户下，当前架构没有进程 / 用户 / 沙箱级强制边界；「Runtime 不读聊天 Key」目前是契约纪律 + 应用层缓解，不可强制保证。
- **应用层缓解的边界**：Runtime API 对 WebView 目录、凭据目录、密钥目录的 deny 只是应用层校验；**Tauri FS scope 只约束经 Tauri FS 插件的前端 API，不约束 Go 侧车自身的系统文件调用**；侧车系统调用层的路径拒绝覆盖属后续工作。
- **后续另案**：OS 级 sandbox（容器 / 受限服务 / 最小权限用户）、跨进程安全存储 / 钥匙串隔离为独立议题，须另立项并过探针验证；在此之前，隔离强度按残余风险登记，不写成已强制闭环。
- 纯静态前端 + WebView 环境下的本地存储安全强度受平台 WebView 约束；具体边界待真机验证。
- E2EE 跨设备密钥分发在纯静态形态下的可行形态尚未证实；证实前同步能力不启用。
- 无头 / 沙箱无法覆盖真机 WebView、后台冻结、存储升级与渲染净化；真机项一律标待验证。

---

## 12. 同事修复期间：并行 / 阻塞清单

### 12.1 可并行项（不依赖阻塞修复）

- 规则层契约梳理：门槛、证据归一、分组、SRS、幂等、CSV / apkg 映射的语言无关规格与现有单测对照（不碰产品代码）。
- 端口契约草案：把既有端口方法面整理成跨语言契约候选（字段、错误、取消、超时）。
- 新 ADR 草稿：桌面壳形态、Go 运行时可测纪律、冲突复评范围、可选 E2EE 同步有限复评（默认关闭、禁区与密钥门禁）。
- 参考工程对照：vibe-learning `core/` 分层与端口命名、`desktop/test/` 夹具模式（只读）。
- 探针设计：P0 契约探针清单（§15 P0），不含实现。
- 外部官方资料核对与来源表维护（URL / 访问日期 / 限制 / 未证实口径）。

### 12.2 阻塞 / 前置依赖

- 新壳 / 新 Runtime 落地代码前，必须先有 ADR 复评结论（桌面壳形态、凭据归属、存储边界）。
- 现有待修复 / 待真机项未闭环前，新设计不得把相关行为写成已验证。
- 跨进程存储通路默认禁止新 Runtime 直接读取现有 IndexedDB；只有显式 ZIP v5 桥梁或后续另批 additive schema 方案在获批立项后，才进入对应验证；迁移 / 双写一致性方案未获批前，不假设可直读、可迁移。
- 可选 E2EE 同步落地前，须先有独立 ADR 复评旧「无云同步」条款，明确同步禁区、密钥归属与敏感数据门禁；在此之前不实现同步链路。
- 真机 / 真实账号相关结论（TD-003/004/004a/021/022/027/029 等）在沙箱闭环阶段不得外推为通过。
- 外部 CLI / 引擎 Adapter 接入前，P0 契约探针必须逐项通过。

### 12.3 非阻断小 bug 处置原则

- TD-030 / TD-031 / TD-032 / TD-033 等局部问题不阻塞整体架构调研；新 Runtime 设计把它们作为「行为不确定面」隔离，不在契约草案中固化其可疑行为；待修复项收口后再以回归用例锁定。
- 新方案不扩大其触发面；未评估影响前不改动相关行为。

---

## 13. 稳定基线集成闸门

沿用现有分层门禁（`repo-baseline.md` §5.4），新栈对应补齐：

1. **规则层**：纯函数单测全绿 + 端口夹具对齐；等价映射有对照基准。
2. **适配层**：新端口实现注入测试，无直连浏览器 / 存储副作用。
3. **无头 / 桌面壳**：本地静态产物或本地进程冒烟，无 pageerror / 控制台错误；关键链路走通。
4. **真实模型**：有凭据时单独回归，标注证据等级，不顶替本地夹具。
5. **真机 / 桌面实机**：安装启动、存储留存、出站、后台续流、渲染逐项点验；未验项一律标待验证。
6. **哈希 / 产物一致性**：沿用现有壳同步哈希核验纪律；新壳产物清单与许可证归集口径对齐 TD-009。

**既有 Web 门禁口径**（`docs/2026-12-30-post-review-cleanup-plan.md` K3 / §8）：`pnpm type` exit 0；`pnpm lint` 0 warning / 0 error；`pnpm test` 动态基线 `fail===0` 且 `pass===baselinePass+addedTestCount`（不写死通过数）；`pnpm build` exit 0。台账单测计数 / APK 哈希本轮未复跑，数字以当次实测为准。

**新栈门禁（预案）**：Go 单测 → Go Runtime 无头探针 → 桌面壳冒烟 → 真实模型回归 → 真机 / 桌面实机；证据分层纪律沿用 ADR-011 决策 4。

---

## 13.5 验收分层（可测试断言，证据不顶替）

> 沿用工程既有纪律：纯函数单测 → 无头浏览器 / Runtime 探针 → 真实模型 / 真机；沙箱结论不顶替真机通过。断言细则对照 `learning-sync-security-design.md` §12；下列为总计划层面的分层验收项。

### A. 纯函数单测（Node 可闭环）

| 编号 | 验收项 | 可判定断言 |
|---|---|---|
| A1 | 门禁规则 | 给定回合完成态 / 证据充分性 / 教学阶段 / 复述状态 / 净化结果，输出唯一 `gateStatus` 与 reasonCode；既有 Eligibility 拒绝用例不被新门禁放宽。 |
| A2 | 所有权仲裁状态机 | 任意当前状态 + 事件 + 就绪标志 + 显式操作标志，迁移合法；错误事件不触发自动迁移；`OWNER_CONFLICT` 拒绝本次切换、当前 owner/state 不变且不进入 `OWNER_BLOCKED`；`OWNER_BLOCKED` 须显式确认退出。 |
| A3 | 证据清洗 | thinking / 签名 / 密文 / 工具错误载荷不出现在 Evidence；非 HTTP(S) 来源被拒绝；空内容不产生 Evidence。 |
| A4 | 合并规则与向量比较 | 不可变记录只追加；内容快照不可比分叉被标记、不静默择一；调度字段本机进度优先、只补空。向量比较取两边 `deviceId` 并集、缺失分量按 0、空向量按全 0、分量为 ≥0 安全整数；缺侧分量不得误判为严格支配或等值；空向量只作本地草稿，不入队、不进信封。每实体至多一个活动墓碑；再次删除新 `tombstoneId` + `generation` 递增 + 旧墓碑 `supersededBy` 指向新墓碑。普通 update 即使严格支配墓碑也不自动复活；仅显式 restore + `restoreOf` 匹配当前活动墓碑 + 新幂等键 + 向量支配当前活动墓碑才恢复，`generation` +1 并记审计；查无 / 不匹配 / 被取代 / 已清理 / 非活动均 `RESTORE_INVALID` 不复活；清理后只能新建实体 ID；未达物理清理前置条件的墓碑不被清除。 |
| A5 | 重放幂等与批次原子性 | 同幂等键版本等值重放跳过；严格支配版本应用一次；不可比分叉转人工；批次失败整批回滚、无半套记录；整批重试不产生重复实体；不存在「逐项已提交不回滚」路径。 |
| A6 | 脱敏规则 | 凭据形态、Cookie、Bearer、`sk-` 串、秘密头在审计 / 诊断明细中被剔除；审计 / 诊断明细中 URL 仅留 origin、无正文 / 查询串；证据实体完整 URL 不被降 origin。 |
| A7 | 禁区过滤 | 同步打包白名单不含秘密字段、依赖、缓存、本地路径、队列态、未封存草稿与编辑缓冲；`accountRef` / `alias` / `capabilities` 在打包前剥离、不离开本机，不要求可解析账号作为同步前置；禁区字段在 schema 层拒绝入包。 |
| A8 | 不变量 | 锚点断链标 orphan；草稿未确认不进复习队列；manual 草稿 AI 调用为 0；失败路径零写入。 |
| A9 | 双轨准入闸门 | `user_explicit` 草稿门禁全过后确定性准入 FlashCard；`ai_discovered` 草稿进 CardInbox，未批量处置前不进复习队列、不转 FlashCard；`sourceKind` 不可由模型自称 / 不可信内容赋值；旧聊天链路直入策略不外推到新链路。 |

### B. 无头浏览器 / Runtime 探针（Chromium + IndexedDB / 本地进程）

| 编号 | 验收项 | 可判定断言 |
|---|---|---|
| B1 | 实体落库与回读 | 工作区 / 问答 / 检查点 / 草稿 / 卡片按既有事务口径落库；导入往返同幂等键不重复建卡；仅 `sealed` 草稿进入同步候选。 |
| B2 | 归档兼容 | 新增实体不破坏 v5 ZIP 导出 / 导入与 v3 可读兼容；未知段被忽略。 |
| B3 | 净化链 | SVG / 文本 / 挖槽在无头环境走既有净化链；失败降级占位，无 innerHTML 注入。 |
| B4 | 离线队列 | 断网状态操作入队持久化；重连排空；重复重放不重复；状态仅取 `pending / applied / conflict / quarantined / cancelled` 闭集；`conflict` 不自动重试、`quarantined` 可查看并显式重试、`cancelled` 仅显式取消；隔离项不阻塞后续。 |
| B5 | 冲突演示 | 双 fixture 设备模型下，内容冲突进入人工核对清单，调度进度不被远端陈旧覆盖。 |
| B6 | 墓碑防复活 | 墓碑未获全部在册设备确认、也未达世代替换条件时不被物理清理；离线旧记录到达后不复活已删实体；普通 update 严格支配墓碑也不自动复活；每实体至多一个活动墓碑，再次删除 `supersededBy` 链衔接；显式 restore 四条件齐备且 `restoreOf` 指向当前活动墓碑、向量支配活动墓碑才恢复；其余情形 `RESTORE_INVALID` 不复活；清理后只能新建实体 ID；分叉墓碑优先。 |

### C. 真机 / 真实模型 / 真实 GPU（待验证，不顶替沙箱）

| 编号 | 验收项 | 可判定断言 |
|---|---|---|
| C1 | WebView 存储与升级 | 新实体 DB 升级在真机 WebView 下成功；旧数据不被迁移改写。 |
| C2 | 后台冻结续流 | 后台 / 锁屏后在途回合与队列行为符合预期；不丢队列项。 |
| C3 | 真实模型回归 | 真实 Provider 下门禁通过 / 拒绝路径与 reasonCode 符合规则；AI 失败零写入。 |
| C4 | 账号与工具归属 | 真机下 owner 切换显式生效；离线模式不发起联网工具；能力禁用入口不跨通道发起。 |
| C5 | 同步链路（若批准立项） | 端到端加密往返、设备登记 / 撤销、冲突与墓碑在真机双设备间验证通过；墓碑物理清理前置条件生效；服务端只见密文。 |
| C6 | vLLM（P4） | 按 A→B→C 分层验证：B 395 真实模型压测、C 可选临时云 GPU（含远程 Linux GPU 主机形态）上模型加载成功，`/v1/models`、`/v1/chat/completions` 真实返回；目标机若核实有兼容 GPU 可另案本机验证；网络隔离与端口暴露面核查通过；未取得可用 GPU 验证证据前仅有 CPU/WSL 轻量验证记录，不标闭环。 |

### 13.5.1 验收证据纪律

- 证据分层标注：代码完成 / 本地单测 / 无头测试 / 真实模型 / 构建 / 真机验证；未达层级不写成通过。
- 公开报告与截图证据必须脱敏；探针脚本与产物不进运行时产物（沿用既有 `work/` 口径）。
- 台账单测计数、APK 哈希、真机结论以当次实测为准，本轮未复跑不得引用为当前基线。

---

## 14. P0–P5 路线总览

> 阶段可在依赖满足后优化切入顺序，但**不得越过依赖**（如 P2 受控执行不得早于 P1 Runtime 生命周期；P3 证据链不得早于 P0 契约冻结；P4 不得早于 P2 出站 Adapter；P5 同步不得早于 P3 学习实体稳定）。

> **层级口径**：P0 为**施工级**方案，其契约 / 字段 / 错误码 / FT 唯一施工口径以 P0 执行计划为准，本计划不复制冲突字段；**P1 及以后仅为路线级预案**，每层开工前须另出细化执行计划与验收门槛，不伪装施工级。阶段可在依赖满足后优化切入顺序，但不得越过依赖。

| 阶段 | 目标 | 核心范围 | 出口闸门 | 前置依赖 |
|---|---|---|---|---|
| **P0** 契约 + 纯函数 + Fake + 证据 | 冻结纯数据契约与可测基准，不写真实产品栈代码、不触网、不读真实配置根 | `AgentRuntimePort` 契约；RunEvent / Evidence / Checkpoint / CardDraft / 双轨准入实体 Schema；错误码闭集与枚举；编排 / 路由 / 备份 / 节点 / 准入 / 仲裁 / 合并 / 脱敏纯函数；Fake Runtime / Node / Backup / CLI；L1 纯函数单测与 L2 Fake 探针证据。 | 契约评审 PASS；纯函数单测全绿；Fake 回注链路 Node 闭环；主链路 walkthrough 与两条异常链在 L2 Fake 闭环；14 需求 trace 矩阵闭合（§14）。 | owner 批准 P0 方案后才允许写 P0 契约 / fixtures / Fake 代码；稳定修复基线到位。 |
| **P1** Windows 壳 + 节点配对 | 壳 + 侧车进程最小闭环，节点可配对派发 | Tauri 2 最小窗口加载本地 Web 产物；Go Runtime sidecar 拉起 / 健康检查 / 退出回收；本地通信（stdio / localhost）选型落地；Windows 主前台开箱即用；395 等节点 App 内一键配对、双向指纹 pinning、`NodeLease` 骨架；能力位 / 命令白名单骨架。**新链路实体仅限内存 / fixtures，重启即失，不新增持久化文件或表。** | 壳冒烟无 pageerror；Runtime 生命周期闭环；配对 / 租约规则无头通过；命令白名单拦截探针通过；不承载业务规则。 | P0 实施验收通过；ADR-014、ADR-023 落地。 |
| **P2** 真实官方角色适配与长链 | 本地 / 远程受控执行 + 真实角色 Adapter 按序接入 + DAG 长链 | Git/worktree、文件扫描、PTY、WSL/Docker/SSH 白名单；Claude Code / Codex / agy / Gemini CLI / DSH Adapter 真实接入（独立 home、显式启用、凭据不回流）；角色路由与预授权备胎链；Track/Task DAG、依赖 provenance、logicalRun/attempt 幂等、终态分离；Runtime 原生工具 owner。**学习实体仍仅限内存 / fixtures；持久化落点与 additive schema 另批。** | 受控执行逃逸模糊测试通过；首个真实 Adapter 探针逐项 PASS；凭据隔离与聊天 BYOK 零读取实测；Adapter 遥测 / 多账号隔离 / `.env` 准入硬条件通过。 | P1 生命周期闭环；ADR-015、ADR-016、ADR-020 落地。 |
| **P3** 安全备份恢复演练 + 自治 + 证据链贯通 | 备份兜底可演练，自治可灰度，新链路证据链贯通并兼容既有复习 | 滚动物理备份 / 工作区检查点 / 不可撤销动作策略；恢复冲突处置；自治 C 长链 + 3E 灰度；RunEvent→Evidence→Checkpoint→sealed Draft→双轨准入→FlashCard；既有 CardPort / SessionPort 兼容；ZIP v5 归档桥梁；Android 复习链路回归；**旧记录不迁移**，新增实体持久化落点与 additive schema 迁移方案获批后落库。 | 备份 / 检查点无头与 Fake 闭环；恢复演练通过；双轨准入断言通过；既有卡片 / 调度 / Anki / 归档回归不破坏；真机项标待验证。 | P2 出站可控；ADR-017、ADR-021、ADR-022 落地。 |
| **P4** vLLM A/B/C 分层实验 | 分层推进自托管推理实验，证据达标前不闭环 | A 本机免配源码机制小实验；B 395 主执行节点真实模型压测（并发档 / 吞吐 / 延迟 / 前缀缓存 / 长上下文曲线）；C 可选临时云 NVIDIA GPU（含远程 Linux GPU 主机形态；预算上限 + TTL 自动销毁 + 证据回流）。 | 各层证据按口径回流并标注后端 / 并发档 / 模型 / 量化 / 上下文 / 时间戳；CPU / llama.cpp 数字不冒充 GPU 多并发证据；证据达标前不宣称闭环。 | P2 Adapter / 出站就绪；ADR-019（历史回指）、ADR-024 落地；远程主机与凭据由 owner 提供。 |
| **P5** 可选 E2EE 复评 + 发布硬化 | 可选同步立项后落地；交付硬化 | 同步白名单 schema、E2EE 密钥机制（一手依据核实）、设备登记 / 撤销、冲突合并 / 墓碑 / 离线队列；许可证归集、产物哈希、最小权限收口；发布预览包验收。 | 同步真机双设备验证通过（若立项）；安全验收分层全绿；残余风险登记；未立项则本阶段仅做硬化收口。 | P3 学习实体稳定；ADR-018 批准；E2EE 机制一手依据核实。 |

### 14.1 阶段出口的通用纪律

- 每个阶段交付独立执行计划（P0 执行计划：`docs/2026-12-31-desktop-learning-workbench-p0-execution-plan.md`）。
- **文档阶段与实施阶段分开**：当前 P0 仍为文档 / 契约设计阶段；P0 实施（契约 / fixtures / Fake Runtime 代码）须待 owner 批准 P0 方案后启动；P0 实施验收通过后才进入 P1，不把「批准 P0 方案」当作「允许写任何代码」。
- 证据分层标注：代码完成 / 本地单测 / 无头测试 / 真实模型 / 构建 / 真机验证；未达层级不写成通过。
- 探针脚本与产物不进运行时产物（沿用 `work/` 口径）。

### 14.2 R2 需求追踪矩阵

> 14 个固定需求 ID → ADR / P0 PR / 端口实体 / FT 组 / 证据章节映射。FT 编号与错误码以 P0 执行计划 §12.1 trace 矩阵为权威；下表为总计划口径索引，不复制冲突字段。

| 需求 ID | 需求要点 | 关联 ADR | P0 PR / 工作项 | 端口 / 实体 | 关键错误码（P0 闭集） | FT 组 | 证据章节 |
|---|---|---|---|---|---|---|---|
| **WIN-01** | Windows 主前台、开箱即用；可共置轻量本地节点 | ADR-014、ADR-023 | PR3 Fake UI 编排闭环 | `AgentRuntimePort`、`DeviceInfo` | — | FT-G01、FT-H01 | L2 Fake 闭环；真机待 P1 验证 |
| **NODE-01** | 节点配对 / 租约派发 / 掉线与孤儿任务恢复 | ADR-023 | PR2 节点规则；PR3 Fake Node | `ExecutionNode`、`NodePairing`、`NodeLease` | `NODE_OFFLINE`、`LEASE_EXPIRED`、`LEASE_CONFLICT`、`NODE_CAPABILITY_MISMATCH`、`TASK_NOT_RECLAIMABLE` | FT-H01～H12 | L2；节点掉线异常链（P0 §9.5） |
| **AUTO-01** | C 长链自动执行；回滚兜底不住先阻断 | ADR-021、ADR-020 | PR2 编排幂等与策略；PR3 集成 | `LogicalRun`、`Attempt`、`IrreversibleActionPolicy` | `POLICY_BLOCKED`、`RUN_PROCESS_LOST`、`LOGICAL_RUN_STILL_RUNNING`、`LOGICAL_RUN_ALREADY_COMPLETED` | FT-G10/G11、FT-I08/I10 | L2；自治异常链（P0 §9.5） |
| **BAK-01** | 单份滚动物理备份 / 检查点 / 恢复记录与冲突处置 | ADR-021 | PR2 备份规则；PR3 Fake Backup | `BackupRecord`、`WorkspaceCheckpoint`、`RecoveryRecord` | `BACKUP_FAILED`、`BACKUP_QUOTA_EXHAUSTED`、`RESTORE_CONFLICT`、`PATH_FORBIDDEN` | FT-I01～I13 | L2；备份失败异常链（P0 §9.5） |
| **SAFE-01** | 路径 / 命令 / 环境变量 / 秘密 / 凭据 / 脱敏禁区 | ADR-016、ADR-015 | PR1 禁区扫描；PR2 路径命令规则 | 契约禁区、`RunInput` | `PATH_FORBIDDEN`、`COMMAND_FORBIDDEN`、`INJECTION_REJECTED`、`SECRET_FIELD_FORBIDDEN`、`CREDENTIAL_ROOT_CROSS_ACCESS` | FT-C01～C11 | L1 / L2 |
| **CARD-01** | 双轨成卡：显式直入 vs AI 收件箱批量原子准入 | ADR-022、ADR-017 | PR2 双轨准入；PR3 收件箱集成 | `CardDraft`、`CardInboxItem`、`CardAdmission` | `DRAFT_NOT_SEALED`、`GATE_DENIED`、`EMPTY_TEXT`、`EVIDENCE_BROKEN` | FT-J01～J09、FT-B01～B07、FT-E01～E13 | L2；P0 §9.4 主链路 |
| **ROLE-01** | 角色与 Provider/Model/Runtime 分离；requested/effective；预授权备胎；路由不一致终止 | ADR-020、ADR-016 | PR2 路由 / 备胎规则 | `RoleRoute`、`RoleAssignment`、`FallbackAttempt` | `ROUTE_MISMATCH`、`OWNER_CONFLICT`、`CAPABILITY_UNSUPPORTED` | FT-G16、FT-D06/D08/D12/D13 | L1 |
| **ACCT-01** | 账号中心只存元数据；打包前剥离不出本机；不悬挂引用 | ADR-015、ADR-018 | PR1 元数据口径；PR2 打包剥离 | `AccountRefMetadata`、`SyncEnvelope` | `CONTRACT_FIELD_UNKNOWN` | FT-F06、FT-F11 | L1 |
| **CRED-01** | 凭据隔离：Runtime 不读聊天 BYOK；节点 / 配对秘密 / 主机私钥独立 | ADR-015 | PR1 秘密禁区；PR2 隔离规则 | 契约禁区 | `CREDENTIAL_ROOT_CROSS_ACCESS`、`SECRET_FIELD_FORBIDDEN` | FT-C06/C07/C10 | L1 / L2 |
| **LOCAL-01** | 本地陪练模型默认 disabled；显式开启才下载 / 校验 / 进度可见；未开启不阻塞主链路 | ADR-019、ADR-023 | PR2 本地模型开关裁决 | `CapabilityReport` | `CAPABILITY_UNSUPPORTED` | FT-I14 | L1；真机待 P3/P4 |
| **VLLM-01** | vLLM A/B/C 分层实验；证据达标前不闭环 | ADR-019、ADR-024 | §16 后续探针；P0 不推理 | — | — | 无 P0 用例（待 L4/L5） | 无 P0 证据，不得标注闭环 |
| **ORCH-01** | Track/Task DAG、依赖 provenance、logicalRun/attempt、取消传播、终态分离、幂等 | ADR-020 | PR2 DAG 规则；PR3 集成 | `Track`、`Task`、`LogicalRun`、`Attempt` | `DEPENDENCY_NOT_FOUND/FAILED/TIMEOUT`、`DUPLICATE_TASK_KEY`、`CYCLE_DETECTED`、`INVALID_DEPENDENCY_SPEC`、`LOGICAL_RUN_STILL_RUNNING/ALREADY_COMPLETED`、`SCHEDULE_LIMIT_EXCEEDED` | FT-G01～G17 | L1 / L2 |
| **GOOG-01** | Gemini CLI / agy 角色与凭据边界；个人订阅归 agy，不挂 Gemini CLI Adapter | ADR-015、ADR-020 | PR1 Adapter 接缝；§16 待验 | `AdapterId` | `AUTH_UNAUTHENTICATED`、`AUTH_FORBIDDEN` | FT-D01/D02（规则层）；真机待验 | L1；L4 留位 |
| **ARCH-01** | 本地多节点协作不建通用后端；单向依赖；不建第二套 SRS | ADR-014、ADR-023 | PR1/PR2 目录与单向依赖 | 目录 / import 边 | — | FT-C11 | L1 |

---

## 15. 待 P0 契约探针验证清单（汇总）

> 以下均未由官方一手来源证实或未在目标机实测；落地前逐项核实，不得以本计划表述为可行。

**平台与壳**
1. Tauri 2 侧车在目标 Windows 11 机器上 spawn、参数 validator 拦截、命令名白名单行为（本轮仅文档核对，未打包实测）。
2. Runtime 与 WebView 通信方式（stdio 管道 / localhost socket）、绑定地址与鉴权选型，及窗口关闭后的回收行为。
3. PTY 回收：异常退出、超时、断线重连后 PTY 与子进程回收是否干净，有无僵尸进程；信号传递时序。
4. 桌面壳 WebView 对现有浏览器 API 假设（`document`、IndexedDB、localStorage、rAF、AudioContext、Blob、File）的支持情况。
5. 跨进程端口序列化 / 错误 / 取消 / 超时语义在真实集成点的可行边界。

**存储与迁移**
6. 存储通路：**默认禁止**外部进程直读现有 DB v12；仅可验证两条受控通路——显式 ZIP v5 归档桥梁的完整性，或后续另批 additive schema 迁移方案（未立项前不假设可直读、可迁移）。
7. 新壳下 BYOK 凭据安全存储位置、隔离与脱敏口径。

**外部 Adapter**
8. Claude Code / Codex / agy / Gemini CLI 与 DSH 无头拉起、授权回调、会话续接、增量流式、结构化输出、MCP、多账号隔离真机表现。其中 Gemini 须分别核实两套机制：手动 `/chat save/resume` 存档目录与标签、自动 Checkpointing（`general.checkpointing.enabled` / `/restore`）；headless 按 ID 续接仍未证实，探针前不得假设可按 ID 自动恢复。agy 版本号、npm 包名 / 发布渠道、ACP 与 `conversations` 字段边界一并核实。
9. Go 运行时出站对 Anthropic / OpenAI 兼容线的事件归一、能力位短路与失败零重试等价性。
10. SVG 产物在非浏览器侧的净化等价物与验收口径（对照现有无头探针）。
11. 后台冻结 / 切回前台时事件续流与检查点恢复（对应 TD-004a，现有沙箱无法复现）。

**vLLM / 远程**
12. A 层本机机制小实验：CPU 后端可跑最小模型、数据类型与性能；WSL2 内容器化 vLLM 可行性与 GPU 直通限制；目标机后续若核实有兼容 GPU，本机验证路径另案评估。
13. B 层 395 压测：gfx1151（8060S 40CU）上社区工具箱 / 源码补丁的安装边界、许可证非商用限制、真实并发 / 吞吐 / 前缀缓存命中 / 长上下文曲线；C 层可选临时云 NVIDIA GPU（含远程 Linux GPU 主机形态）：预算上限、TTL 自动销毁、SSH 可达性与主机指纹核验、远端 Docker/NVIDIA runtime、模型加载成功、端点真实返回、端口暴露面与隔离实测。未取得可用 GPU 验证证据前仅有轻量验证记录，不标闭环。
14. 逃逸模糊测试：前端输入到后端命令行、文件路径、远端脚本参数的逃逸用例（`..`、符号链接、命令分隔符、超长参数）。
15. 社区 PTY / 终端插件若后续考虑，需单独审计维护状态、权限面与安全记录（官方清单未背书）。

**同步与账号（P5 议题，提前登记）**
16. 平台安全存储 / 加密密钥持久化与跨设备分发能力；OAuth 设备流 / 设备码；CLI 令牌存放与吊销；多账号真机存储隔离强度。
17. 同步服务归属、E2EE 密钥派生 / 信封 / 轮换 / 撤销、versionVector 实现细节（deviceId 稳定分配、向量持久化与回读、计数溢出/回绕、在册设备登记与撤销）、附件二进制哈希引用、墓碑物理清理前置可达性。

---

## 16. 与既有 ADR 的复评 / 编号规划

> 原则：不修改、不覆盖历史 ADR 原文；新方向与定稿 ADR 冲突时，新增 ADR 显式标注「复评 / supersede 哪些旧决策的哪些条款」，旧 ADR 保留存档。
> 现状：`docs/decisions.md` 已按 Proposed 状态起草 **ADR-014 至 ADR-024**（待 owner 批准对应阶段方案后生效）；本计划与其编号、主题一一对齐。各 ADR 结论在 owner 批准前均为设计预案，不构成已实施。

| ADR | 主题（与 decisions.md 草案一致） | 复评 / 关联旧 ADR | 要点 |
|---|---|---|---|
| ADR-014 | 桌面 Tauri 2 薄壳 + 本地 Go Learning Runtime：形态与边界 | 有限复评 ADR-005 决策 2 桌面条款（最直接冲突：明令不做桌面原生壳）、ADR-004 语言选型（仅对新增 Go Runtime 例外）；**对 ADR-002 仅作桌面形态有限复评（「不做通用应用后端」结论不变）**；**对 ADR-003 仅限定适用范围——Runtime 自持出站为学习新域，普通聊天仍浏览器 / WebView 直连，不把普通聊天改走 Runtime** | 壳零业务规则；Runtime 为本地进程不构成后端；所有权边界（学习域独占、Runtime 不直读写 IndexedDB、不建第二套 SRS、P0 不双写；旧记录不迁移，新增实体 additive 迁移方案另批）；最小权限口径；iOS 仍不做、Android/浏览器现状不变。 |
| ADR-015 | Runtime 账号 / Adapter / 凭据隔离 | 对齐并继承 ADR-005 决策 4、ADR-012 决策 2；不改变 ADR-003 | 账号中心只存元数据；秘密留官方配置 / 钥匙串；禁止自动换账号 / Provider / 工具；Claude Code / Codex / agy / Gemini CLI / DSH 分立 Adapter；DSH 非核心依赖；dsh-go 不作 Adapter；Runtime 凭据与聊天 BYOK 分库；学习数据与账号解耦；每设备官方登录 Token 仅存本机、不同步；探针未过不接入。 |
| ADR-016 | ExecutionProfile 与 ToolOwnership 仲裁 | 对齐 ADR-005 决策 4 能力位短路与显式切换；不另造协议通道 | 统一执行画像字段候选；`web_search`/`read_url` 单 owner 三态；仲裁规则（显式归属、禁止自动切换、能力三源交集匹配、切换前置无在途 run、`OWNER_BLOCKED` 显式确认；`OWNER_CONFLICT` 拒绝本次切换、当前 state 不变且不进 `OWNER_BLOCKED`）；状态机纯函数可测。 |
| ADR-017 | RunEvent → Evidence → Checkpoint → sealed Draft → 双轨准入学习链 | 继承 ADR-008/009/010/011/012；按 ADR-022 双轨口径收紧准入闸门 | 新链路实体顺序；`user_explicit` 门禁全过确定性准入、`ai_discovered` 进 CardInbox 批量处置；sealed 才进可选同步；门禁判定顺序与不变量；旧聊天链路兼容事实不外推；教学法吸收与不照搬 FSRS/Obsidian。 |
| ADR-018 | 可选 E2EE 同步（默认关闭，P5 复评） | 有限复评 ADR-002 / AGENTS.md §4 约束 6 中「无云同步」条款；其余「不引后端 / 无服务端留存 / 无账号」结论不变 | 同步默认关闭；白名单仅封存 / 已确认实体；字段禁区 schema 白名单驱动；E2EE 目标口径；per-entity versionVector 因果裁决（严格支配自动应用、等值去重、不可比分叉转人工，**不做静默 LWW、不按高 revision 自动应用**）、墓碑与更新分叉墓碑优先、重放幂等与批次原子提交；accountRef/alias/capabilities 打包前剥离、不出本机；独立门禁；未批准前不实现同步链路。 |
| ADR-019 | vLLM 实操路径（历史路径：远程 Linux GPU） | 新增（无直接旧 ADR 冲突）；纳入 ADR-015 隔离与 ADR-016 画像 / 仲裁；**历史回指，由 ADR-024 归 C 层可选实现，现行主路径 A 本机机制 → B 395 主执行节点 → C 可选临时云 GPU** | 历史回指：远程 Linux GPU 原为候选优先方向，现仅作 C 层可选主机形态；目标机核实有兼容 GPU 可另案本机验证；CPU/WSL2 仅轻量验证；鉴权局限、网络隔离、非 root、单进程单模型；SSH 主机核验不可关闭；未取得可用 GPU 验证证据不宣称完整闭环。 |
| ADR-020 | 角色路由与编排 DAG | 对齐 ADR-015 凭据隔离、ADR-016 仲裁；新增编排层 | `role` 与 `Provider/Model/Runtime` 分离；requested 与 effective 路由分离，不一致 `ROUTE_MISMATCH` 终止；预授权备胎链 `same_role_alt → declared_cheap_api → local（若显式开启）→ skip`；Track/Task 依赖持久化、启动 child 前 fail-closed；`logicalRunId/attemptId` 幂等；终态分离；跨 Runtime 只持路由引用与交接快照，不复制历史 / 线程 / 缓存。 |
| ADR-021 | 自治执行与物理备份兜底 | 纳入 ADR-014 边界、ADR-017 学习链 | C 长链自动执行 + 3E 先干后报告；四条硬规则不可打断；外部目标滚动物理备份（含未跟踪私人文件）+ 工作区 Git 基线 / 轻量检查点；不可撤销外发动作收敛私有落点并受预算 / TTL 兜底；备份 / 检查点兜底未就位 fail-closed 阻断；配额默认外部 20 GiB/30 天、检查点 10 GiB/20 个/30 天；节点掉线 / 孤儿租约恢复规则。 |
| ADR-022 | 双轨成卡准入 | 复评 ADR-017 人工闸门口径；对齐 ADR-008/009 | `user_explicit` 受控事件主动明确发起，门禁全过确定性准入 FlashCard；`ai_discovered` 进 CardInbox 阶段结束批量原子放行 / 淘汰；`sourceKind` 只能由受控事件来源赋值，模型自称 / 网页 / 扫描 / AI 输出不得置 `user_explicit`；旧 digest / 旧自动成卡只服务旧链，`runtime_learning` 不触发旧 digest / 旧卡。 |
| ADR-023 | 桌面多节点拓扑与角色登记 | 对齐 ADR-014 桌面形态；新增节点层 | Windows 为主前台、双击安装免手工环境；`role`（controller/node/controller_and_node）与 `deviceKind`（windows_primary/remote_exec_node/local_sidecar/macos_air_m3）解耦；一次性配对码 + 双向指纹 pinning；`NodeLease` 心跳时限；MacBook Air M3 仅 `reserved` 不列验收；本地陪练模型默认 `disabled`，显式开启才下载 / 校验 / 进度可见。 |
| ADR-024 | vLLM A/B/C 分层实验 | 细化 ADR-019；纳入 ADR-015/016 隔离与仲裁 | A 本机免配源码机制小实验；B 395 真实模型压测（并发档 / 吞吐 / 延迟 / 前缀缓存 / 长上下文曲线）；C 可选临时云 NVIDIA GPU（预算上限 + TTL 自动销毁 + 证据回流）；证据须标注后端 / 并发档 / 模型 / 量化 / 上下文 / 时间戳；CPU / llama.cpp 数字不冒充 GPU 多并发证据；证据达标前不闭环。 |

**复评纪律**：冲突项只在新 ADR 中引用旧条号并标注 supersede 范围；旧 ADR 文本、历史评审结论（`docs/review/` 等）不回改。可选同步、账号中心、Runtime 原生工具 owner 三项若推进立项，须各自 ADR 写明触发条件、范围、后端 / 服务边界、秘密保管方式、回退方案与取消同步后的数据处置；新 ADR 未经审核通过不进入主路径。

---

## 17. 风险与回退

### 17.1 主要风险

| 风险 | 影响 | 缓解 / 回退 |
|---|---|---|
| 桌面壳 WebView 对现有浏览器 API 假设不兼容 | Web UI 无法在壳内闭环 | P0 探针先行；不兼容项隔离到适配层；回退到浏览器 / 既有 Android 形态，不阻塞现有产品。 |
| Go Runtime 生命周期 / PTY 回收不干净 | 僵尸进程、资源泄漏 | P1 生命周期契约 + 回收探针；异常退出巡检；回收时序未验证前不进入 P2。 |
| 外部 CLI 授权回调 / 多账号隔离在壳内不可达 | Adapter 无法受控接入 | 探针未过不接入；回退到 `deepchat_tool` / `offline` owner；不在 WebView 内做完整 OAuth。 |
| 凭据跨通道 / 跨进程混用 | 账号风控、泄露 | 凭据隔离 + 字段禁区 + 脱敏；Runtime 零读取聊天 BYOK；审计留痕。 |
| 存储迁移 / 双写一致性方案未获批 | 既有学习数据损坏 | 默认禁止外部进程直读 DB；P0/P1/P2 不双写；ZIP v5 显式归档桥梁；新增实体 additive 迁移方案与并存 / 双写口径另立 ADR 批准，不能永远无落库方案。 |
| E2EE 密钥分发在纯静态形态不可行 | 同步无法安全落地 | 证实前同步不启用；P5 再评估；不立项则维持无云同步现状。 |
| vLLM 主机 / 网络条件不具备 | 推理闭环无法验证 | 未取得可用 GPU 验证证据仅标注轻量验证；不宣称完整闭环；P4 依赖 owner 提供主机与凭据。 |
| 第三方依赖投毒 / 供应链缺陷 | 运行时被攻破 | 依赖锁版本；新增依赖设计稿审核；许可证归集。 |
| 旧聊天链路自动成卡口径被误外推到新链路 | 绕过双轨准入闸门 | ADR 显式登记两套口径适用边界；双轨准入单测断言覆盖，AI 发现稿不直入复习库。 |
| 自治长链回滚兜底不就位 | 不可逆动作扩散、污染工作区 | 备份 / 检查点兜底未就位 fail-closed 阻断；不可撤销动作预算 / TTL 兜底；`policy_blocked` 留痕人工确认。 |
| 节点掉线 / 租约过期 / 孤儿任务 | 任务重复执行、结果错挂 | 租约心跳 + 能力位复核；非幂等危险任务 `hold` 不自动重派；重启旧在途 run 标进程丢失 + 阻塞，人工确认恢复。 |
| 395 gfx1151 社区补丁 / 非商用许可证风险 | 不可商用、供应链不确定 | 定位为机制学习实验，不作日常陪练默认路径；引入任何代码 / 派生件前另案复核许可证；证据分层标注。 |

### 17.2 回退总则

- 任一阶段探针未过，停留在上一阶段，不向下游传导不确定行为。
- 新栈任何部分失败，现有 Android / 浏览器链路不受影响（新代码独立于既有主路径）。
- 可选同步未立项或被撤回：工程回到无账号、无云同步、无推送、无服务端留存现状；本地数据不删除、不上云。
- Adapter 接入可逐个体检、逐个回退；单个 Adapter 不影响其他 Adapter 与聊天通道。

---

## 18. Owner 闸门与验收责任

> R2 技术取舍（形态、拓扑、角色路由、自治 / 备份口径、同步禁区、vLLM 分层、Adapter 边界、双轨准入）已由本计划与 ADR 拍板，**不再列为待 owner 逐项决策的开放问题**。owner 在本工程仅剩两道闸门。

### 18.1 闸门一：批准施工

- 按阶段批准：owner 批准对应阶段 P0/P1…方案后，才允许写该阶段契约 / fixtures / Fake / 产品代码；上一阶段实施验收通过后才进入下一阶段。
- 批准范围仅限施工边界、门禁与证据口径；技术选型、优先级、默认开关不在闸门内重新讨论，默认值见 §2.1。

### 18.2 闸门二：批准真实验证结论

- 真机（Windows / 395 节点）、真实官方订阅账号、真实模型、真实 GPU 链路的通过结论，须由 owner 基于对应分层证据（L3+）确认；沙箱 / 单测 / Fake 结论不顶替真机通过。
- 真实环境（主机、订阅账号、凭据、网络）是否具备是真实验证的前置条件，属资源就绪事项，不是开放技术问题；未就绪前相关结论保持「待验证」，不写成闭环。

### 18.3 仍需记录的环境前置（非开放技术问题）

- 真实 Windows 实机、395 节点可达性与配对指纹、各 Adapter 官方订阅账号、远程 / 云 GPU 主机与凭据，在对应阶段开工前由 owner 提供或确认不可得；不可得则该层标注待验证，不阻塞已就绪层级的推进。

---

## 19. 关联文档

- 调研（六份）：`docs/research/desktop-learning-workbench/repo-baseline.md`、`runtime-capabilities.md`、`desktop-vllm-capabilities.md`、`learning-sync-security-design.md`、`codepilot-orchestration-node-benchmark.md`、`autonomous-execution-backup-design.md`
- P0 执行计划：`docs/2026-12-31-desktop-learning-workbench-p0-execution-plan.md`
- 决策记录：`docs/decisions.md`（ADR-001–013 定稿；ADR-014–024 已以 Proposed 状态起草，待 owner 批准对应阶段方案后生效）
- 架构 / 台账：`docs/architecture.md`、`docs/handoff.md`、`docs/tech-debt.md`、`docs/2026-12-30-post-review-cleanup-plan.md`
- 工程入口与硬约束：`AGENTS.md`

### 19.1 P0 统计快照（以 P0 执行计划清单为权威）

- 错误码闭集：**47 个**（2026-12-31 P0 快照）；FT 用例：**130 条**（A–J 分组，2026-12-31 P0 快照）。
- 上述计数与分组编号以 P0 执行计划 §6（错误码）、§9.3（FT 分组）、§12.1（trace 矩阵）为权威；本计划不复制冲突字段，若 P0 清单后续调整，以 P0 为准。
- P0 工作项：PR1 端口 / 凭据禁区 / 角色接缝；PR2 编排 / 路由 / 备份 / 节点 / 准入规则；PR3 Fake Runtime / 集成 walkthrough / trace 矩阵闭合（详见 P0 §12.1）。
