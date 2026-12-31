# 桌面学习工作台 P0 详细执行方案（2026-12-31，编排 DAG / 节点租约 / 备份回滚 / 双轨成卡）

> **文档性质：代码前 P0 执行方案，仅文档；不含任何产品代码 / 探针代码 / JSON Schema 实体文件落地。**
> **文档编制阶段（截至本方案撰写）：未创建任何实体文件、未登录任何系统、未读取或打印任何凭据、未运行任何第三方代码、未做任何 git 写操作（无 add / commit / push / PR / merge）；最终交付的 git 操作状态由组织者在交付前实测确认。** 本方案经 owner 批准后，才进入后续独立 PR 施工（见 §10）；当前所有目录、接口、Schema、测试矩阵、PR 切片均为设计预案，不代表已实现或已验证可行。
>
> 输入调研（已完整重读，事实锚点以其为准；P0 只引用其已证实口径，未证实项进 §11 待验）：
> - `docs/research/desktop-learning-workbench/repo-baseline.md`（仓库基线、既有端口契约、兼容边界、DB v12 / ZIP v5 / SRS 归属）
> - `docs/research/desktop-learning-workbench/runtime-capabilities.md`（Claude Code / Codex / Gemini / agy / DSH / dsh-go / learn-everything 能力核对）
> - `docs/research/desktop-learning-workbench/desktop-vllm-capabilities.md`（Tauri 2 / WSL / Docker / SSH / vLLM / 395 与 Mac M3 边界）
> - `docs/research/desktop-learning-workbench/learning-sync-security-design.md`（学习闭环、所有权仲裁、角色路由备胎、双轨成卡、可选同步、威胁模型、安全验收）
> - `docs/research/desktop-learning-workbench/codepilot-orchestration-node-benchmark.md`（编排 DAG / 依赖解析 / logicalRun-attempt / 调度器孤儿恢复对标，仅借鉴通用概念，不复制其源码 / 配置 / 文案）
> - `docs/research/desktop-learning-workbench/autonomous-execution-backup-design.md`（执行节点 / 配对 / 租约 / 备份 / 检查点 / 不可撤销动作策略 / 恢复记录契约候选）
> - 工程入口：`AGENTS.md`；既有决策：`docs/decisions.md`（ADR-002/003/004/005/008/009/010/011/012/013，及本主题 ADR-014–019 Proposed）；总计划：`docs/2026-12-31-desktop-learning-workbench-master-plan.md`。

---

## 1. 前置范围（基线、设备要求、非目标、停机条件）

### 1.1 基线与版本锚点（开工前只读核对，数字以当次实测为准）

| 项 | 锚点 | 口径 |
|---|---|---|
| 上游 main 基线 | `4800fdd8253b5ba002586f7e35cc079cd25728d8`（短 `4800fdd`） | 本主题所有改造从该上游 main 切特性分支；不叠同事未合并 PR head |
| 当前文档基线 commit | `16a5036c5c5b3fc1d148ab1a61fb8ffcafa8357b`（短 `16a5036`），对应 PR#11 | 本 P0 文档包（总计划 / 本方案 / ADR 议题 / 六份调研 / 各轮审核记录）的落盘基线；后续施工 PR 从当时稳定上游 main 重切 |
| 工作区 | 开工前 `git status --porcelain` 无未归属改动；既有未跟踪目录 `web/.github/`（workflows，按入库纪律不得增删）除外 | 不纳入既有入库纪律目录 |
| 既有 Web 门禁 | `pnpm type` exit 0；`pnpm lint` 0 warning / 0 error；`pnpm test` `fail===0` 且 `pass===baselinePass+addedTestCount`；`pnpm build` exit 0 | 通过数为动态基线，**不写死**；本方案新增用例数见 §9 与 §12.4 自查 |
| 仓库远端 | `origin = cjq1235/dschat-byok`（上游，只读）；`fork = ki0p-ec/dschat-byok`（可推） | 特性分支只推 fork，以 fork head 向上游 main 发 PR；不推 origin、不直推 main、不自行 merge（§10.3） |

### 1.2 设备与环境要求（P0 全部以 Fake 替代，不做真机验收）

| 设备 / 环境 | 角色定位 | P0 口径 | 后续层级 |
|---|---|---|---|
| Windows 笔记本（主前台） | 开箱即用的主交互台；可带一个轻量本地节点（`controller_and_node`） | P0 仅以 Fake UI / Fake Runtime 走通规则与闭环；不打包 Tauri、不 spawn 侧车二进制 | L3 无头冒烟；L4/L5 真机点验 |
| AMD Ryzen AI Max+395 + 128GB 机器 | 用户自有可恢复远程执行节点；App 内一键配对；克隆 / 编译 / 压测等受控任务派发；前台合盖 / 离开不中断远程任务 | P0 以 Fake Node / Fake Lease / Fake Backup 替代；不连真机、不验硬件性能 | L4 配对派发；L5 硬件实测（vLLM/压测数字不得由 CPU / 单请求 llama.cpp 冒充） |
| MacBook Air M3 | 仅预留 `deviceKind` 兼容位 | **不列当前验收范围**；Schema 可保留字段位并标 `reserved`，不安排探针、不写 macOS 专属能力结论 | 后续另案开放 |
| 本地工具链 | Node 22.18+、pnpm 11；JDK17 / Android SDK34 属既有安卓壳链路，P0 Web 规则层不使用 | P0 规则层固定 TS/Node 纯函数 + Node 内置 test runner；Go 仅为后续等价适配，不在 P0 单测范围 | Go 工具链版本 / 锁版本后续 PR 冻结 |

> 角色（`role`：`controller` / `node` / `controller_and_node`）与设备类型（`deviceKind`：`windows_primary` / `remote_exec_node` / `local_sidecar` / `macos_air_m3`）解耦登记，互不推断（§5.10.1）。

### 1.3 P0 目标（本阶段要交付什么）

P0 是「**契约 + 纯规则层 + Fake 编排 / 节点 / 备份闭环**」阶段：把跨进程边界、数据契约、DAG 编排规则、节点租约与孤儿恢复、备份 / 检查点 / 回滚策略、双轨成卡准入、安全纪律和验收门禁冻结到「未参与讨论的中等工程师只看文档即可独立开工并闭环」的程度；在 Fake Runtime / Fake Node / Fake Backup / Fake CLI（无真实 CLI、无真实账号、无桌面实机、当前未取得 395/vLLM 真实 GPU 验证证据）下把规则层与协议层全绿跑通。

1. **冻结跨进程端口契约**：`AgentRuntimePort`、`ExecutionProfile`、`ToolOwnership`、`RunEvent`、`Evidence`、`LearningCheckpoint`、`CardDraft`、`Error/Cancel/Capability/Audit` 的接口形态、JSON Schema 规格、字段必填性、`additionalProperties` 策略、版本协商与未知字段规则（§5）。
2. **冻结编排 DTO 闭集与状态机**：`Track / Task / ExecutionNode / RoleRoute / RoleAssignment / FallbackAttempt / LogicalRun / Attempt / BackupRecord / WorkspaceCheckpoint / IrreversibleActionPolicy / CardInboxItem / CardAdmission / NodePairing / NodeLease / RecoveryRecord` 的字段、必填 / 可选 / 默认 / 枚举 / ID / 版本 / 秘密禁区，以及 DAG、租约、备份、准入、恢复的确定性状态机（§5、§6）。
3. **冻结规则层纯函数规格**：门禁判定、owner 仲裁、证据清洗、DAG 校验与依赖解析、logicalRun/attempt 幂等、路由裁决、备胎链、租约 / 孤儿判定、备份配额 / 淘汰、恢复冲突、收件箱批量原子、合并 / 冲突、幂等去重、脱敏、同步禁区过滤——全部可在无 DOM / 无网络 / 无存储副作用的下单测（对齐 ADR-004 可测纪律）。
4. **交付 Fake 闭环与其测试矩阵**：受控假进程 / 假节点 / 假备份 / 假 CLI 模拟事件流、取消、超时、错误、乱序 / 丢失 seq、节点掉线、备份失败、配额耗尽、收件箱崩溃重启等；证据等级最高到 L2（本地 Fake 进程探针）。
5. **冻结目录与文件边界、独立 PR 切片**：新代码独立成域，不与现有 `web/src/`、`shell-android/` 混改；每片 PR 有唯一编号、依赖顺序、模块路径、输入输出、实现步骤、DoD、回退兼容（§3、§8、§10）。
6. **冻结双向 trace 矩阵**：需求 ID（WIN-01 … ARCH-01）→ ADR（014–019 / 020–024 提案）→ P0 工作项 → 端口 / 错误码 → FT 测试 → 证据路径；含正向矩阵与反向检查规则（§12）。

### 1.4 P0 非目标（本阶段明确不做）

- **不写 Tauri / 桌面壳**：不写 Tauri 2 工程、不打包、不 spawn 侧车二进制；壳侧命令、capabilities、sidecar 参数仅出设计规格。
- **不写 Go / 真实 Adapter**：不实现 Go Runtime 进程生命周期；不接 Claude Code / Codex / Gemini / agy / DSH 任一真实 CLI；不做真实 OAuth、设备码、令牌交换；不读取任何本机既有凭据文件。`dsh-go` 是桌面壳，不是 Adapter，不得接入出站链路。
- **不触网、不读真实凭据**：P0 不发起任何真实外部调用；不读聊天 BYOK Key / 自定义头 / 既有会话或卡片数据；秘密不下发、不进载荷 / 审计 / fixture / 日志 / 同步包。
- **不迁移、不双写数据库**：不读取、不改写现有 IndexedDB（DB v12）；不设计或实施双写、迁移桥梁；不改动归档 ZIP v5 契约（兼容 v3）；P0 不落地任何新持久化存储。
- **不建第二套 SRS**：调度仍沿用本工程自有 SM-2 变体；学习实体不落 Markdown vault、不引入 FSRS 参数集 / Obsidian 数据结构；卡片 / 调度 / 复习历史存储留在现有 `web/` 侧。
- **不启用同步**：可选 E2EE 同步在 P0 仅在纯函数层验证「字段禁区过滤 + 假设备合并」；不选服务、不选密钥机制、不建传输链路、不启用同步开关。
- **不碰 vLLM / GPU**：不拉取镜像、不加载模型、不发起推理请求；vLLM 实验路径按 A→B→C 分层规划（§6.6、§11.4），远程 Linux GPU 仅作为 C 层或既有 ADR-019 路径之一，不是整个 vLLM 方向的唯一优先；当前未取得 395/vLLM 真实 GPU 验证证据，未取得证据不宣称完整闭环。395 上 vLLM 为多并发 / 吞吐机制学习实验，不作日常陪练默认路径。
- **不改既有聊天链路行为**：普通聊天 BYOK、Provider 门面、既有成卡 / 复习 / 导出 / 归档链路一行不改动；旧聊天域自动 / 半自动成卡策略作为兼容事实保留，不外推到新 Runtime 链路（§5.8.3、FT-J09）。
- **不落地新 ADR 正文**：与旧 ADR 冲突的复评（桌面壳形态、无云同步复评、人工闸门收紧、角色 DAG、备份回滚、多节点边界）只登记议题；不修改、不覆盖历史 ADR 原文。ADR-020–024 为本方案对应的拟登记提案编号，最终以 `docs/decisions.md` 实际立项编号与结论为准。
- **Mac 不验收**：`macos_air_m3` 仅保留字段位，不安排真机探针或能力承诺。

### 1.5 前置停机条件（命中任一即停止施工，先回 owner 拍板）

1. **契约冲突未决**：新端口与既有 `KvPort` / `SessionPort` / `CardPort` / `CardAiComposer` 语义无法对齐，或需要绕过既有锚点二分、幂等前缀、软删 / 级联口径。
2. **凭据边界无法遵守**：Runtime 设计上必须读取聊天 BYOK Key、自定义头或既有会话 / 卡片数据才能继续；或两套配置 / 存储 / 出站通道边界无法遵守，或同 OS 用户侧车隔离残余风险未获 owner 接受（§2.2、§5.4）。
3. **安全红线无法满足**：路径归一化、命令白名单、secret 禁区、审计脱敏在目标边界上无法实现纯函数可校验的断言。
4. **ADR 冲突未获复评批准**：涉及桌面原生壳形态、可选同步 / 账号中心、新链路人工闸门收紧、角色 DAG / 多节点 / 备份回滚等，在 owner 批准相应新 ADR / 方案之前，对应代码不得进主路径。
5. **真实环境结论被提前依赖**：施工需要真实账号、真实 CLI 回调、桌面实机、GPU 才能判定规则正确性——说明规格边界画错，回退到契约层重画，不进入真实环境。
6. **基线门禁非绿**：开工前稳定基线（§9.1）未核对通过，或工作区存在未归属改动。

---

## 2. 统一架构与所有权拓扑

### 2.1 总体拓扑（P0 设计预案）

```
┌──────────────────────────────────────────────────────────────────────────┐
│ DeepChat / Web（学习编排层，独占学习状态与制卡）                            │
│  工作区、问答记录、检查点、草稿、卡片、复习调度、教学法判定、门禁编排        │
│  经 web Provider 门面发普通聊天 / 既有 BYOK 模型调用                         │
│  端口缝：仅声明 AgentRuntimePort 类型与注入点，P0 不实现出站               │
└───────────────▲───────────────────────────────────────────┬──────────────┘
                │ 仅新端口消息（§5 契约）；纯数据，无 Shell 拼接串          │ 禁止：直读/直写
                │                                                            │ IndexedDB、直连
┌───────────────┴───────────────────────────────────────────▼──────────────┐
│ PC Runtime（本地执行层，P0 用 Fake Runtime / Fake Node 占位）              │
│  编排：Track/Task DAG、角色路由、LogicalRun/Attempt、租约、配额、审计、报告 │
│  执行：文件读取/项目扫描、Shell/CLI、Git/worktree、PTY、远端编排           │
│  备份：单份滚动物理备份、工作区检查点、不可撤销动作策略、恢复记录            │
│  （WSL/Docker/SSH/远程 vLLM 后续层）；归一化事件回注                       │
│  禁止：编排制卡、改卡片/调度/草稿、读聊天 Key、灌入二进制/原始回显           │
└───────▲───────────────▲───────────────────────▲───────────────▲─────────┘
        │ 后续 Adapter 接缝（P0 仅设计）          │ 后续节点通道（P0 Fake）
   ┌────┴─────┬────────┴────┬─────────────┐  远程执行节点（395 机器，L4/L5）
 Claude Code  Codex CLI   Gemini CLI / agy   DSH（可选非核心）
```

### 2.2 硬性纪律清单（施工与评审逐条对照）

1. **普通聊天 BYOK 归 web Provider 门面**：聊天模型调用、双通道（anthropic/openai）凭据、自定义头、能力位短路全部留在现有 `web/src/services/providers/` 体系内；Runtime 不读取、不缓存、不转发聊天 Key，不转发普通聊天消息。
2. **DeepChat / Web 独占学习状态与制卡**：工作区、问答、检查点、草稿、卡片、复习进度、教学法状态、门禁编排归属 Web 侧；Runtime 不持有学习制卡编排，不修改卡片 / 调度 / 草稿。
3. **Runtime 只做执行 + 归一事件**：文件 / Shell / Git / worktree / PTY / CLI / WSL / Docker / SSH 执行，以及把结果清洗、归化为 `Evidence` 引用与 `RunEvent`；文件二进制、命令原始输出、环境变量不进入学习实体（调研 §6.1）。
4. **跨进程只走新端口**：Web↔Runtime 之间只经 §5 定义的新端口消息；禁止 Runtime 直连 IndexedDB / CardPort / SessionPort / KvPort；禁止 Web 侧直连文件系统 / Shell / 子进程。
5. **P0 不迁移 DB、不双写**：既有 DB v12 学习四存储与聊天存储原样保留；新实体的本地存储落点、DB 版本升级在落地设计稿另立议题，P0 不落库；归档 ZIP v5 契约不动。
6. **Adapter 各自独立**：Claude Code、Codex CLI、Gemini CLI、agy、DSH 各自 Adapter 实现同一 `Adapter` 接缝；**DSH 为可选、非核心依赖**；**dsh-go 是桌面壳，不是 Adapter，不得接入出站链路**（调研 §4.6、§5.3）。
7. **工具单 owner**：`web_search` / `read_url`（及后续同类联网工具）在每个会话内只能有一个 owner：`deepchat_tool` / `runtime_native` / `offline`；切换必须是显式操作，切换前结算在途 run；401/403/能力冲突/进程丢失转 `OWNER_BLOCKED`，超时 / 通道不可用保持当前 owner；所有错误**零自动回退**，不自动换 owner、账号、Provider、工具通道（§5.4、§5.9）。
8. **双轨准入（ADR-022 提案）**：`user_explicit`（受控 UI / 命令事件主动明确发起）草稿门禁全过即确定性准入复习库，不弹确认；`ai_discovered`（AI 从代码执行 / 报错 / 调试 / 长文档挖掘）草稿一律进待确认收件箱，阶段结束批量放行 / 淘汰，AI 自动草稿绝不直接入 FlashCard（§5.8、§6.4、FT-J01～J09）。
9. **同步 P0 仅做禁区与假合并**：可选 E2EE 同步在 P0 只验证 schema 字段禁区过滤、双 fixture 假设备合并规则；不选服务、不启用同步、不留传输 / 密钥实现。
10. **vLLM 按 A→B→C 分层规划**：A 本机免配源码机制小实验 → B 395 真实并发压测 → C 可选临时云 NVIDIA GPU；远程 Linux GPU 属 C 层或既有 ADR-019 路径之一，不是 vLLM 唯一优先方向；当前未取得 395/vLLM 真实 GPU 验证证据，未取得证据不宣称完整闭环；CPU / WSL2 仅作开发联调口径，结论单独标注（调研 §5.5、§3.3）。
11. **证据分层不伪造**：代码完成 / 纯函数单测 / 本地 Fake 探针 / 无头冒烟 / 真实模型 / 真实 CLI / 桌面实机 / GPU 实测分层标注；未达层级不写成通过（AGENTS.md §4 约束 5）。
12. **编排纪律**：DAG 依赖由应用层 durable 编排器持有，不由各 Adapter / SDK 猜测；上游未 durable completed 不注入结果；提示词自然语言「等一下」不构成依赖声明（调研 CP-F17/F18）。
13. **备份兜底先于破坏性动作**：破坏性动作前备份 / 检查点必须就位达 `recorded` / `committed`；兜底不就位按 fail-closed 阻断，不先干后报；备份不能撤回已发生的泄露与扣费（§6.5、§7 异常表）。

### 2.3 角色定义（WBS 用）

| 角色 | 职责 | P0 阶段是否实际投入 |
|---|---|---|
| Owner | 方案批准、ADR 复评拍板、真实账号 / GPU / 实机放行 | 仅审批；P0 不产生需要其登录的动作 |
| 架构师 | 契约评审、边界把关、ADR 议题登记 | 参与契约评审 |
| 执行工程师（Web 规则层） | 纯函数规则、fixtures、Fake Runtime / Node / Backup 驱动、单测 | P0 主投入 |
| 独立审核 Agent | 复核契约一致性、测试覆盖、禁区断言、回退路径、trace 双向闭合；无问题才放行 | P0 主投入（执行—审核循环） |
| Go 工程师 | 后续 Go Runtime 生命周期与 Adapter 实现 | P0 仅读规格，不写码 |
| 桌面壳工程师 | 后续 Tauri 2 壳、capabilities、sidecar 接线 | P0 仅读规格，不写码 |
| 真机 / 真实模型验收人 | 后续 L3–L5 层级验收 | P0 不投入 |

### 2.4 与既有链路的兼容边界（不外推）

- 旧聊天域沿用历史全局策略与会话覆盖位，存在自动 / 半自动成卡直入正式卡或先入候选的旧行为；该口径仅作旧域兼容事实保留，**不得**作为新 Runtime 学习链路绕过准入门禁的依据（调研 §5.3.4）。
- 既有 `ConfirmedDraft` / `InteractiveCandidate` / `SvgJob` 内存态、归档 v5（兼容 v3）、既有脱敏函数 `sanitizeText` / `sanitizeUrl`、证据归集 `collectWebSources` 是新规则层的参照基准；规则层只移植 / 对齐语义，不复制浏览器依赖。
- 既有卡片 / 候选 / 组 / QA / SRS 调度字段（`status/interval/ease/due/reps/lapses/history/lastRating`）语义必须保持；软删可恢复、来源级联、幂等查重是既有契约（ADR-008/009/010/012）。

---

## 3. 独立目录与拟新增路径（当前仅建议，一律不创建）

> 以下为落地 PR 的目录预备；P0 不创建、不初始化、不写任何占位实现。命名与分层在契约 PR 中最终冻结。现有 `web/src/`、`shell-android/` 不得混入新域代码。未来目录落地时，由对应 PR 回写 `AGENTS.md` §2 目录地图；P0 不改 `AGENTS.md`。

| 建议路径 | 归属 PR | 职责 | 与既有边界 |
|---|---|---|---|
| `contracts/runtime/v1/` | PR1 | 跨进程端口契约：JSON Schema（Draft 2020-12）、类型声明、错误码枚举、枚举值表、版本协商规则；纯 JSON 不被 TS 编译引入 | 与既有 `web/src/learning/ports/` 并列，不修改既有端口文件 |
| `fixtures/runtime/v1/` | PR1 | 合法 / 非法 / 边界 fixture：正常事件序列、乱序 / 重复 / 丢失 seq、未知字段、malformed JSON、超大输出、注入样本、路径逃逸样本、假设备合并样本、DAG 合法 / 缺依赖 / 环 / 重复键样本、配对 / 租约 / 备份 / 收件箱样本 | 不进运行时产物；不携带任何真实凭据 |
| `web/src/runtime/contracts/` | PR1 | 契约校验器、枚举 / 错误码闭集、公共 `$defs` 复用 TS 类型；纯函数，零 DOM / 网络 / 存储 import | 单向依赖：不反向 import Provider / 组件 / 存储 |
| `web/src/runtime/rules/` | PR2 | 编排 / 路由 / 备份 / 节点 / 卡准入规则纯函数：DAG 校验与依赖解析、logicalRun/attempt 幂等、路由裁决、备胎链、租约 / 孤儿判定、备份配额 / 淘汰、恢复冲突、收件箱批量原子、门禁、owner 仲裁、清洗、合并、幂等、脱敏、禁区 | 规则层不 import DOM / fetch / 存储适配；结构测试可扫描 import 边 |
| `web/src/runtime/fakes/` | PR3 | Fake Runtime / Fake Node / Fake Backup / Fake CLI 实现；脚本化 fixture 驱动；可注入失败 / 掉线 / 超时 / 崩溃 | 不触网、不读真实配置根、不越受控根 |
| `web/test/runtime/` | PR1–PR3 | 规则层与 Fake 探针单测（Node 内置 test runner）；按组分文件 `g-dag.test.ts`、`h-node.test.ts`、`i-backup.test.ts`、`j-card-admission.test.ts` 等 | 既有 `web/test/` 结构测试不被破坏 |
| `work/desktop-runtime/` | 后续证据 | 无头 / 本地探针脚本、Fake 进程日志、验收证据截图 / 事件 JSON；口径沿用既有 `work/` 纪律，不进交付包 | 与既有 `work/` 探针并列，证据分层标注 |
| `desktop-shell/` | 后续桌面壳 PR | Tauri 2 Rust 侧壳代码、capabilities/permission 清单、sidecar 启动接线、窗口 / 对话框最小集成；零业务规则 | 与 `shell-android/` 并列，互不引用 |
| `runtime-go/` | 后续 Go Runtime PR | Go 侧进程生命周期、端口服务端、Adapter 注册位、PTY/子进程回收、白名单命令与参数结构、路径归一化校验 | 不 import web 源码；不直连浏览器存储 |

**禁止**：在 `web/src/` 既有聊天 / 学习目录内直接新增 Runtime 调用；在 `shell-android/` 内增加桌面壳代码；在 `contracts/` 之外散落 Schema 副本；把 fixture 或探针产物打入 `deliver/`。

### 3.1 拟新增脚本（本轮文档阶段不改 `web/package.json`；P0 实施 PR1 才按拟议脚本修改）

现有 `test` 脚本为非递归 glob `test/*.test.ts`，新规则层 / Fake 测试落在 `web/test/runtime/` 子目录，需扩展。拟修改 `web/package.json` scripts（仅登记为 PR1 实施项，本轮文档阶段不落盘）：

```json
{
  "test": "node --import \"${TSX_LOADER:-/opt/vm/preinstall/npm-global/lib/node_modules/tsx/dist/loader.mjs}\" --test test/*.test.ts test/runtime/**/*.test.ts",
  "test:runtime": "node --import \"${TSX_LOADER:-/opt/vm/preinstall/npm-global/lib/node_modules/tsx/dist/loader.mjs}\" --test test/runtime/**/*.test.ts"
}
```

> `test/runtime/**/*.test.ts` 递归拾取规则层 / Fake 集成用例（含 `web/test/runtime/integration/` 子目录），确保 PR3 integration 用例被执行；`test` 与 `test:runtime` 口径一致。

`type` / `lint` / `format` / `build` 沿用既有口径，不新增打包脚本；P0 规则层不产生构建产物。

---

## 4. 需求编号、ADR 映射概览与文档导航

### 4.1 需求 ID 闭集（双向 trace 主键）

| 需求 ID | 含义 | 主要落点 |
|---|---|---|
| WIN-01 | Windows 主前台开箱即用；共置轻量本地节点 | §1.2、§5.10.1、FT-H01；L3+ 待验 |
| NODE-01 | 执行节点配对、租约派发、掉线 / 合盖 / 重启 / 孤儿恢复 | §5.10、§6.3、FT-H01～H12 |
| AUTO-01 | C 长链自动执行：plan → prereq → execute → verify → settle；回滚兜底不住先阻断 | §6.5、§8.2、FT-I10、FT-J 链 |
| BAK-01 | 单份滚动物理备份、工作区检查点、恢复记录与冲突处置 | §5.10.2、§6.5、FT-I01～I14 |
| SAFE-01 | 路径 / 命令 / 环境变量 / 秘密 / 凭据 / 脱敏禁区 | §5.1.4、§8.1、FT-C01～C11、FT-I09/I13 |
| CARD-01 | 双轨成卡：显式直入 vs AI 收件箱批量原子准入 | §5.8、§6.4、FT-J01～J09 |
| ROLE-01 | 角色与 Provider/Model/Runtime 分离；requested/effective；预授权备胎 fallback；ROUTE_MISMATCH | §5.9.2、§6.2、FT-G16、FT-H08 |
| ACCT-01 | 账号中心只存元数据；元数据打包前剥离、不出本机；不随包悬挂引用 | §5.2.1、§5.11、FT-F11 |
| CRED-01 | 凭据隔离：Runtime 不读聊天 BYOK；节点 / 配对秘密 / 主机私钥独立存储 | §8.1、FT-C06/C07/C10 |
| LOCAL-01 | 本地陪练模型默认 disabled；显式开启后才下载 / 校验 / 进度可见；未开启不阻塞主链路 | §6.6、FT-I14 |
| VLLM-01 | vLLM 按 A→B→C 分层：A 本机机制实验 → B 395 真实并发压测 → C 可选临时云 NVIDIA；远程 Linux GPU 为 C 层 / ADR-019 路径之一，非唯一优先；当前未取得 395/vLLM 真实 GPU 验证证据，不闭环 | §6.6、§11.4 |
| ORCH-01 | Track/Task DAG、依赖 provenance、logicalRun/attempt、取消传播、终态分离、幂等 | §5.10.3、§6.1、FT-G01～G17 |
| GOOG-01 | Gemini CLI / agy 角色与凭据边界；个人订阅账号归 agy，不挂 Gemini CLI Adapter | §7.2、FT 角色样本 |
| ARCH-01 | 拓扑分层、单向依赖、无自建后端、无服务端留存、无第二 SRS、存储归属 | §2、§3、§11.1 |

### 4.2 ADR 映射概览（详见 §12.1）

| ADR | 状态 / 主题 | 承接需求 |
|---|---|---|
| ADR-014 | 桌面 Tauri 2 薄壳 + 本地 Go Learning Runtime 形态与边界（Proposed） | ARCH-01、WIN-01 |
| ADR-015 | Runtime 账号 / Adapter / 凭据隔离（Proposed） | CRED-01、ACCT-01、GOOG-01 |
| ADR-016 | ExecutionProfile 与 ToolOwnership 仲裁（Proposed） | ROLE-01、SAFE-01 |
| ADR-017 | RunEvent→Evidence→Checkpoint→sealed Draft 学习链（Proposed，人工闸门口径由 ADR-022 复评收紧） | CARD-01 |
| ADR-018 | 可选 E2EE 同步（默认关闭，P5 复评，Proposed） | ACCT-01 |
| ADR-019 | vLLM 实操历史路径（远程 Linux GPU；A/B/C 分层由 ADR-024 扩展：A 本机机制实验 / B 395 真实压测 / C 可选云 NVIDIA，Proposed） | VLLM-01、LOCAL-01 |
| ADR-020 | **Proposed**：学习轨道 DAG 与官方 Runtime 角色路由（DAG 持久化 / fail-closed 依赖校验 / logicalRun-attempt 幂等；角色与 Provider/Model/Runtime 分离；requested/effective；预授权备胎链；ROUTE_MISMATCH） | ROLE-01、ORCH-01、AUTO-01、GOOG-01 |
| ADR-021 | **Proposed**：单份滚动物理备份 + 不可撤销安全替身（动作 A0–A5 分类与前置门禁；外部滚动备份 / 工作区检查点双轨配额；策略裁决与私有落点；恢复冲突处置） | BAK-01、AUTO-01 |
| ADR-022 | **Proposed**：显式命令 / AI 发现双轨卡（显式轨道确定性准入；AI 挖掘稿收件箱批量原子处置） | CARD-01 |
| ADR-023 | **Proposed**：Windows 主前台 + 395 执行节点 + Mac 预留（role/deviceKind 解耦登记；配对 / 租约 / 心跳 / 孤儿回收；本地陪练模型默认关闭） | NODE-01、ARCH-01、LOCAL-01 |
| ADR-024 | **Proposed**：vLLM A/B/C 分层实验路径（A 本机机制实验 / B 395 真实压测 / C 可选临时云 NVIDIA；证据分层与不可外推） | VLLM-01 |

> ADR-020–024 主题以 `docs/decisions.md` 实际落稿为准；对应规则预案在 ADR 审核通过前不进入主路径（AGENTS.md §4 约束 1）。
>
> **ADR 关联口径**：ADR-020（DAG / 角色路由）经 ORCH-01、ROLE-01 间接支撑 NODE-01 的派发与路由裁决；NODE-01 主责 ADR-023（配对 / 租约 / 心跳 / 孤儿回收），§12.1 矩阵 NODE-01 ADR 列主挂 023，020 不作为其主责 ADR 重复登记。

### 4.3 文档导航

| 章节 | 内容 |
|---|---|
| §5 | 端口与契约 DTO 闭集（全局约定、既有端口实体、编排 / 备份 / 节点 / 卡准入新实体、同步实体） |
| §6 | 状态机与规则纯函数（DAG、路由备胎、租约孤儿、备份检查点、双轨准入、本地模型） |
| §7 | 确定异常行为决策表（缺依赖 / 环 / 限流 / 备胎尽 / 掉线 / 重启合盖 / 备份失败 / 磁盘不足 / 恢复覆盖 / 坏卡重复卡 / owner 首回合与重连） |
| §8 | WBS 与独立 PR 切片（PR1–PR3 依赖、模块路径、输入输出、步骤、DoD、回退兼容） |
| §9 | 测试矩阵（L1/L2 用例、证据位置、安全失败态、重试 / 恢复 / 回滚；主链路 walkthrough 与两条异常链） |
| §10 | 稳定基线门禁、P0 验收退出条件、回退方案、PR 边界与 fork 纪律 |
| §11 | 待验证清单（L3+ 实现层待验，不写待 R3/R4 轮次状态句） |
| §12 | 双向 trace 矩阵（正向需求→ADR→工作项→端口/码→FT→证据；反向检查规则；数量核对方法） |
| 附录 A | 既有锚点事实基准；附录 B | 历史审核 finding 映射（保留有效映射，按新需求扩展） |

---

## 5. 端口与契约设计（P0 冻结规格）

> 本节为契约规格；JSON Schema 为文档内示例。落地 PR 时以 `contracts/runtime/v1/` 内 Schema 与 fixture 为准。所有消息均为纯数据契约：不含 Shell 拼接串、不含自由路径拼接、不含秘密。

### 5.1 全局约定

#### 5.1.1 版本标识

- 每条跨进程消息顶层带 `schemaVersion`，字符串，格式 `<port>/<major>`，P0 取值 `"runtime/v1"`。
- **版本协商**：连接器在能力探测阶段互报支持的版本区间；对方 major 不在区间内 → 拒绝并返回 `Error` 码 `CONTRACT_VERSION_UNSUPPORTED`，不进入消息处理。
- **顶层未知字段拒绝**：所有契约消息 Schema 顶层 `additionalProperties: false`；出现白名单之外的顶层字段 → 拒绝，码 `CONTRACT_FIELD_UNKNOWN`，不解析该字段。
- **前向扩展唯一通道 `extensions`**：minor 版本的前向兼容只允许放在可选命名空间字段 `extensions`（对象）；读取方对 `extensions` 内未知键整体透传、不解析、领域层不得读取其内容做判定；`extensions` 之外不允许任何未知字段。
- **缺失必填字段**：Schema 标记 `required` 的字段缺失 → 拒绝，码 `CONTRACT_FIELD_MISSING`；未知枚举值 → 拒绝，码 `CONTRACT_ENUM_UNKNOWN`。
- **major 不兼容**：不猜测映射、不静默降级。

#### 5.1.2 标识 / 序号 / 时间 / 修订 / 哈希 / 幂等

| 约定 | 规则 |
|---|---|
| ID 前缀正则 | 逐实体锁定（统一正则 `^<prefix>[0-9A-Za-z]{8,}$`；ULID/UUIDv7 风格，一经生成不可变，不跨域复用）：`runevt_` RunEvent、`run_` runId、`evid_` Evidence、`ckpt_` Checkpoint、`draft_` CardDraft、`inbox_` CardInboxItem、`admit_` CardAdmission、`audit_` Audit、`err_` Error（独立前缀，不挂靠事件/回执）、`cancel_` Cancel requestId、`acct_ref_` accountRef、`prof_` profileId、`offq_` OfflineQueueItem、`tomb_` Tombstone、`trk_` Track、`task_` Task、`node_` ExecutionNode、`route_` RoleRoute、`asgn_` RoleAssignment、`fb_` FallbackAttempt、`lrun_` LogicalRun、`att_` Attempt、`bkr_` BackupRecord、`wchk_` WorkspaceCheckpoint、`pol_` IrreversibleActionPolicy、`pair_` NodePairing、`lease_` NodeLease、`rec_` RecoveryRecord |
| `runId` | 所属运行标识；与 `seq` 组成事件唯一键 `(runId, seq)`；事件只在所属 run 内有意义 |
| `seq` | 每个 run 内整数单调递增；事件流按 `(runId, seq)` 校验重复、乱序、丢失；同 `(runId, seq)` 的 `profileHash` 与 `sourceHash` 任一不一致即判 `SEQ_CONFLICT`（§5.5） |
| 时间 | 各实体独立定义自身时间字段（`occurredAt` / `extractedAt` / `sealedAt` / `requestedAt` / `at` / `linkedAt` / `capturedAt` 等，epoch ms 整数）；**不存在**统一继承的 `createdAt` 基类字段；时间捕获后不可被后续记录覆盖；不使用可被对端回写的时钟字段作为判定依据 |
| `revision` | 仅追加型 / 实体型消息（RunEvent/Evidence/Checkpoint/CardDraft/FlashCard/Tombstone/Track/Task/LogicalRun/Attempt/BackupRecord/…）携带；每实体整数 ≥1，**本地单调递增**；不参与跨设备 LWW 裁决（同步因果判定见 §5.11）；同键等值向量重放幂等跳过。ToolOwnership 状态快照、Cancel 等请求/回执消息豁免 `revision`，不强制该字段 |
| `hash` | `sourceHash` / `evidenceHash` / `profileHash` 为规范归一化载荷的 sha256 十六进制，格式 `sha256:<64hex>`；内容变动哈希必变；成卡瞬间冻结 |
| `idempotencyKey` | 沿用既有前缀规则：`learning:<workspaceId>:<qaRecordId>:<r>:<hash>`；聊天域 `chat:` 前缀不互通；同键命中既有记录复用，不新建重复实体；被 `discarded` / `rejected` 草稿的幂等键不得被后续新草稿静默复用（§5.8） |
| 锚点 | 二分锚点复用既有 `CardSourceRef` 字段名：`kind: 'chat'|'learning'`；聊天域 `sessionId/questionMessageId/replyMessageId/branchPath?`；学习域 `workspaceId`。**Runtime 学习锚点（RunEvent anchor）`qaRecordId` 必填**；复用 `CardSourceRef` 的实体（CardDraft 等）`qaRecordId` 仍可选；条件必填与跨域禁配见 §5.1.5 Schema `if/then` |

#### 5.1.3 大小 / 深度 / 缓冲上限（确定阈值，供断言）

- **JSON 嵌套深度上限 32**：解码时对象/数组嵌套超过 32 层即拒绝，码 `CONTRACT_MALFORMED_JSON`；深度按解析树计数。
- **消息 / 事件缓冲确定上限**：单条消息载荷 ≤ `maxOutputBytes`（画像预算，默认 2 MB）；事件流待序缓冲 ≤ 1024 条事件；超预算按 §9 FT-A13 拒绝并终止当前 run，不无限缓冲。
- **字段长度 / 数组上限（固定值，落地 Schema 据此补 `maxLength` / `maxItems`）**：

| 类别 | 上限 | 说明 |
|---|---|---|
| ID / 引用句柄（`runId`/`evid_`/`draft_`/`task_` 等） | 64 字符 | 前缀 + 主体；`idempotencyKey` 200 字符 |
| `alias` / `accountRef` / `deviceId` | 64 字符 | 不含秘密 |
| URL（`CardWebSource.url`） | 2048 字符 | 经 HTTP(S) 校验 |
| `title` | 200 字符 | 网页/视图标题 |
| `excerpt` / `SourceQuote.excerpt` | 2000 字符 | 摘录 |
| `front` / `backText` | 20000 字符 | 草稿正反文本 |
| `detail` / `message` / `reasonCode` / `summary` | 500 字符 | 审计/错误/短叙述 |
| `tags` | 50 项 / 每项 32 字符 | |
| `sourceRefs` / `webSources` | 各 50 项 | |
| `backBlocks` / `content` 块 | 100 项 | 单块文本 ≤ 20000 字符 |
| `images` | 20 项 | |
| `lineage` | 50 项 | 旧草稿 ID 链 |
| `envAllowList` | 16 项 | 环境变量白名单；项名 ≤ 64 字符 |
| `requiredCapabilities` | 9 项 | 必需能力闭集（账号 / Adapter 九位），闭集外拒绝 |
| `capabilities`（能力位布尔集合） | 9 项 | 九项能力布尔位，与 required/报告口径一致 |
| `requiredNodeCapabilities` | 7 项 | 节点基础设施位闭集（`clone/build/benchmark/container/gpu/local_toolchain/local_model`），闭集外拒绝；与九项账号位正交 |
| `dependsOn` / `fallbackChain` / `tail` / `additionals` / `preserveList` | 各 50 项 | DAG 依赖边 / 备胎链 / 未完成尾巴 / 清单条目 |
| 离线队列待办 | 1024 项 | 与待序缓冲上限一致 |

- P0 规则层以纯函数断言上述深度/缓冲/长度阈值；`maxLength` / `maxItems` 违例拒绝，码 `CONTRACT_MALFORMED_JSON`。

#### 5.1.4 `additionalProperties` 策略与敏感禁区

- 契约消息 Schema 顶层 `additionalProperties: false`（strict）；字段白名单驱动，不允许事后补挂自由字段。
- 唯一例外：可选命名空间 `extensions`（对象）用于 minor 前向扩展，整体透传、不解析、领域层忽略；`extensions` 之外出现顶层未知字段即拒绝（码 `CONTRACT_FIELD_UNKNOWN`）。
- **敏感字段禁区**：API Key、令牌、密码、私钥、SSH 私钥、Cookie、Authorization 值、自定义额外头值、`HF_TOKEN` 类环境令牌、端点完整秘密配置——**永不**出现在消息载荷、审计事件、fixture、日志、同步包中；Schema 中不定义这些字段，发现即拒绝（码 `SECRET_FIELD_FORBIDDEN`）。
- 禁区字段名清单：`apiKey` / `accessToken` / `refreshToken` / `idToken` / `secret` / `password` / `passphrase` / `privateKey` / `sshPrivateKey` / `cookie` / `authorization` / `bearer` / `headerValue` / `hfToken` / `envToken`；形态正则：`sk-` 前缀串、`Bearer ` 前缀、`-----BEGIN ... PRIVATE KEY-----`、长十六进制/Base64 令牌串。
- URL 分级处理：**学习证据（Evidence / CardWebSource）**可保留经校验的 HTTP(S) 完整来源 URL 以便定位原文（禁 userinfo、禁危险协议；查询串按敏感策略剥离其中的令牌/密码参数）；**审计 / 诊断记录**强制降为 origin，不留查询串、用户信息与片段（§8.3）。

#### 5.1.5 JSON Schema 规范与公共 `$defs`

落地 PR 时 Schema 采用 JSON Schema Draft 2020-12；每条消息必须显式声明 `$schema`、`$id`、`type`、`required`、`properties`、`additionalProperties: false`。

**组合规则（不允许 Schema 与实例矛盾）**：
- 公共 `$defs` 只提供可复用标量类型与结构：`schemaVersion`、`extensions`、ID 类型、epoch ms、sha256 哈希、锚点；**不提供**统一 `createdAt` 基类字段。各实体在自身 `required` 中独立列出自己的 `id` / 时间字段 / `revision`；不做「实体继承含 createdAt 的 envelope」。
- 实体 Schema 经 `$ref` 引用公共 `$defs` 标量类型；对象子结构在实体本地定义。
- 必填字段列入 `required`；可选字段类型用 `["T", "null"]` 并在字段表标注默认 `null`；布尔字段不得缺省当 `false`，必须显式给默认值。枚举一律闭集 `enum`。
- 每个实体 Schema 顶层 `additionalProperties: false`；仅 `extensions` 例外（`additionalProperties: true`，透传忽略）。禁止定义 §5.1.4 禁区字段；出现禁区字段名按 `SECRET_FIELD_FORBIDDEN` 拒绝。

**公共 `$defs`（`common.schema.json`，被各实体 `$ref`）**：

```json
{
  "$schema": "https://json-schema.org/draft/2020-12/schema",
  "$id": "https://dschat.local/contracts/runtime/v1/common.schema.json",
  "$defs": {
    "schemaVersion": { "type": "string", "const": "runtime/v1" },
    "extensions": {
      "type": "object",
      "additionalProperties": true,
      "description": "minor 前向扩展命名空间；领域层整体忽略，不得读取判定"
    },
    "EpochMs": { "type": "integer", "minimum": 0 },
    "Sha256Hash": { "type": "string", "pattern": "^sha256:[0-9a-f]{64}$" },
    "Anchor": {
      "type": "object",
      "additionalProperties": false,
      "required": ["kind"],
      "properties": {
        "kind": { "type": "string", "enum": ["chat", "learning"] },
        "sessionId": { "type": "string" },
        "questionMessageId": { "type": "string" },
        "replyMessageId": { "type": "string" },
        "branchPath": { "type": "array", "items": { "type": "string" } },
        "workspaceId": { "type": "string" },
        "qaRecordId": { "type": "string" }
      },
      "if": { "properties": { "kind": { "const": "chat" } } },
      "then": { "required": ["sessionId", "questionMessageId", "replyMessageId"] },
      "else": {
        "if": { "properties": { "kind": { "const": "learning" } } },
        "then": { "required": ["workspaceId", "qaRecordId"] }
      }
    }
  }
}
```

> 约束说明：既有 `CardSourceRef` 自身仍按既有类型保留 `qaRecordId` 可选；**Runtime 学习事件（RunEvent anchor）采用更严约束**，`kind=learning` 时 `qaRecordId` 必填。CardDraft 等复用 `CardSourceRef` 的实体不强制该更严约束。

锚点跨域禁配（校验器断言，与 `if/then` 配套）：`kind=chat` 时不得出现 `workspaceId`/`qaRecordId`；`kind=learning` 时不得出现 `sessionId`/`questionMessageId`/`replyMessageId`/`branchPath`；违反拒绝，码 `CONTRACT_FIELD_MISSING`（缺必填）或 `CONTRACT_FIELD_UNKNOWN`（跨域禁配字段）。

**`RunEvent` 完整 Schema**（含 `profileHash`、`chainKind`）：

```json
{
  "$schema": "https://json-schema.org/draft/2020-12/schema",
  "$id": "https://dschat.local/contracts/runtime/v1/run-event.schema.json",
  "type": "object",
  "required": ["schemaVersion", "id", "runId", "seq", "profileHash", "chainKind", "kind", "anchor", "occurredAt", "ownerMode", "sourceHash", "revision"],
  "additionalProperties": false,
  "properties": {
    "schemaVersion": { "$ref": "common.schema.json#/$defs/schemaVersion" },
    "id": { "type": "string", "pattern": "^runevt_[0-9A-Za-z]{8,}$" },
    "runId": { "type": "string", "pattern": "^run_[0-9A-Za-z]{8,}$" },
    "seq": { "type": "integer", "minimum": 1 },
    "profileHash": { "$ref": "common.schema.json#/$defs/Sha256Hash" },
    "chainKind": { "type": "string", "enum": ["legacy_chat", "legacy_learning", "runtime_learning"] },
    "kind": {
      "type": "string",
      "enum": ["chat_turn", "review", "retell", "scan_result", "gate_decision", "draft_lifecycle", "card_admission", "inbox_batch", "role_fallback", "route_mismatch", "account_attach", "owner_switch", "sync_event"]
    },
    "anchor": { "$ref": "common.schema.json#/$defs/Anchor" },
    "occurredAt": { "$ref": "common.schema.json#/$defs/EpochMs" },
    "ownerMode": { "type": "string", "enum": ["deepchat_tool", "runtime_native", "offline"] },
    "accountRef": { "type": ["string", "null"], "pattern": "^acct_ref_[0-9A-Za-z]{8,}$" },
    "payloadRef": {
      "type": "object",
      "additionalProperties": false,
      "required": ["kind", "ref"],
      "properties": {
        "kind": { "type": "string", "enum": ["summary", "evidence", "scan", "audit", "track", "task", "lease", "backup", "admission"] },
        "ref": { "type": "string" }
      }
    },
    "sourceHash": { "$ref": "common.schema.json#/$defs/Sha256Hash" },
    "revision": { "type": "integer", "minimum": 1 },
    "extensions": { "$ref": "common.schema.json#/$defs/extensions" }
  }
}
```

**`profileHash` 规范归一化（可复算）**：
1. 参与字段白名单：画像除 `profileHash` / `createdAt` / `revision` / `extensions` 外的全部字段；值为 `undefined` 的字段不参与序列化；
2. 递归对象键按 **Unicode code point 字典序**排序；数组保序；不做键名翻译；
3. 数值只允许 finite：`NaN` / `Infinity` / `-Infinity` 视为非法画像拒绝；`-0` 归一为 `0`；不做浮点精度外的二次舍入；
4. 序列化为 UTF-8 紧凑 JSON（无空白、无换行，标准 JSON 转义）；
5. 对该串取 sha256，加 `sha256:` 前缀。

可复算小例：画像 `{ "adapterId": "adapter_codex", "toolOwner": "offline", "envAllowList": ["LANG"] }` 归一化串为 `{"adapterId":"adapter_codex","envAllowList":["LANG"],"toolOwner":"offline"}`；`profileHash = "sha256:" + sha256(该串)`。任一字段变更（含数组元素顺序）即产生新哈希；排除字段变更不影响哈希。

**链路标记 `chainKind` 纪律**：新 Runtime 链路只接受 `runtime_learning`；`legacy_chat` / `legacy_learning` 仅服务旧聊天链与旧学习链的既有 digest / 旧自动成卡；旧钩子与旧策略只接受旧链标记，`runtime_learning` 回合不触发旧 digest、不产生旧卡（§9 FT-A17）。

### 5.2 `AgentRuntimePort`（运行时端口）

**职责**：Web 侧持有的运行时抽象接缝；P0 仅类型与注入缝，服务端由 Fake Runtime（TS/Node，PR3）实现；Go Runtime 为后续等价适配。Runtime 不回传学习编排能力，不回传存储读写。

```text
AgentRuntimePort {
  probeCapabilities(req: CapabilityProbeRequest) -> CapabilityReport
  startRun(profile: ExecutionProfile, input: RunInput, checkpoint?: LearningCheckpoint) -> RunHandle
  subscribeRunEvents(runId: RunId, afterSeq?: number) -> EventStream
  cancelRun(runId: RunId, reasonCode: CancelReasonCode) -> CancelAck
  listAccountRefs() -> AccountRefMetadata[]      // 仅元数据，不含秘密
  describeEvidence(evidenceId: EvidenceId) -> EvidenceRef
  attachAdapter(adapterId: AdapterId) -> CapabilityReport
}
```

| 方法 | 入参要点 | 出参要点 | 禁止 |
|---|---|---|---|
| `probeCapabilities` | 目标版本区间、期望能力位 | 已加载 Adapter、版本、平台、能力位、限额 | 不读聊天配置根 |
| `startRun` | `ExecutionProfile`、`RunInput`、可选检查点快照 | `runId`、初始 `RunEvent` 句柄 | 不携带聊天 Key；不传入自由 shell 串 |
| `subscribeRunEvents` | `runId`；可选 `afterSeq`（从该序号之后续读） | `EventStream`：AsyncIterable`<RunEvent>`，按 `(runId, seq)` 递增回流 | 不回传原始报文/二进制；不跳过 seq 缺口 |
| `cancelRun` | `runId`、`reasonCode`（§5.9 枚举单值） | 确认回执、回收状态 | 不静默重试 |
| `listAccountRefs` | — | `accountRef`/别名/类别/能力声明 | 不存/不返回秘密 |
| `describeEvidence` | 证据 ID | 引用句柄、哈希、来源类型 | 不回传文件二进制 |
| `attachAdapter` | Adapter ID | 该 Adapter 能力报告 | Adapter 不可用则显式失败 |

**事件流（`EventStream`）消费契约**：
- **形态**：`AsyncIterable<RunEvent>`（后续 Go 侧对应 channel / 流式响应）；消费方按 `seq` 逐条接收，服务端按 `(runId, seq)` 保证递增。
- **续读**：`afterSeq` 传入时从该序号之后第一条未确认事件续读；`afterSeq` 对应事件已不存在（已回收）→ 显式 `Error`，不静默从头重放。
- **背压**：流设缓冲上限；消费方滞后台服务端暂停产出，不无限缓冲；超预算按 §9 FT-A14 终止当前 run；背压期间不得丢弃已合法入队的小事件。
- **终止语义**：正常结束发 EOF（流闭合）；取消/超时/进程丢失以 `Error` 事件终止流并回写审计；终止后不得再投递事件；重连续读必须带 `afterSeq`，不重放已确认事件。
- **错误归一**：所有方法失败返回 `Error`（§5.9），错误可重试性标注明确；401/403/超时/Provider 错误不触发端口内自动换 Adapter/账号/通道。

#### 5.2.1 端口 DTO 与标识类型（字段表，可直接转写 Schema）

| DTO | 字段 | 类型 | 必填 | 默认 | 枚举 / 规则 |
|---|---|---|---|---|---|
| `RunHandle` | `runId` | string | 是 | — | `^run_[0-9A-Za-z]{8,}$` |
| | `initialEvent` | `RunEvent` \| null | 否 | `null` | 启动时首个事件；无则由 `subscribeRunEvents` 续读 |
| `CancelAck` | `runId` | string | 是 | — | `^run_` 前缀 |
| | `requestId` | string | 是 | — | `^cancel_[0-9A-Za-z]{8,}$`，取消幂等键 |
| | `acknowledged` | boolean | 是 | `false` | 服务端是否接收取消 |
| | `recycled` | boolean | 是 | `false` | 子进程/PTY 是否已回收 |
| | `reasonCode` | string \| null | 否 | `null` | §5.9 Cancel 枚举单值 |
| `AccountRefMetadata` | `accountRef` | string | 是 | — | `^acct_ref_` 前缀；本地引用标识，不跨设备绑定秘密 |
| | `alias` | string | 是 | — | 本地显示别名；不含秘密 |
| | `kind` | string | 是 | — | `claude_code` / `codex` / `gemini` / `agy` / `dsh` / `byok` |
| | `authMethod` | string | 是 | — | `oauth` / `api_key` / `device_code` / `keyless` / `byok` |
| | `capabilities` | object | 是 | — | 九项布尔允许位，闭集与 `requiredCapabilities`/`CapabilityReport` 对齐：`tools` / `files` / `speech` / `headless` / `streaming` / `structuredOutput` / `mcp` / `hooks` / `sessionResume`；账号侧允许位，本地持有、不随同步包跨端 |
| | `ownerMode` | string | 否 | `null` | `deepchat_tool` / `runtime_native` / `offline` |
| | `linkedAt` | integer | 是 | — | epoch ms；不含令牌/密码/私钥/自定义头值 |
| `EvidenceRef` | `evidenceId` | string | 是 | — | `^evid_` 前缀 |
| | `evidenceHash` | string | 是 | — | sha256 哈希 |
| | `provenance` | string | 是 | — | `model_qa` / `learner_retell` / `runtime_scan` |
| | `webSources` | `CardWebSource[]` | 否 | `[]` | 引用 §5.6 既有结构；不回传文件二进制 |
| `CapabilityProbeRequest` | `supportedVersionRange` | object | 是 | — | `{ min: string, max: string }`，`runtime/v1` 版本区间 |
| | `expectedCapabilities` | string[] | 是 | `[]` | 期望能力位闭集：`tools` / `files` / `speech` / `headless` / `streaming` / `structuredOutput` / `mcp` / `hooks` / `sessionResume` |
| `RunInput` | `profileHash` | string | 是 | — | 绑定画像哈希（§5.1.5） |
| | `checkpointId` | string \| null | 否 | `null` | 续接检查点 |
| | `promptRef` | string | 是 | — | 输入载荷引用句柄；自由文本不进命令位 |
| | `toolInput` | object \| null | 否 | `null` | 受控工具参数结构，不允许 shell 拼接串 |
| | `taskRef` | string \| null | 否 | `null` | 编排 DAG 任务引用（§5.10.3）；非空须匹配 `^task_[0-9A-Za-z]{8,}$`；普通单 run 为 `null` |

**标识类型别名**：`RunId = string`（`run_`）、`AdapterId = string`（闭集 `adapter_claude_code` / `adapter_codex` / `adapter_gemini` / `adapter_agy` / `adapter_dsh`）、`EvidenceId = string`（`evid_`）、`CancelReasonCode = string`（§5.9 闭集）。`dsh-go` 不在 AdapterId 枚举内。

### 5.3 `ExecutionProfile`（执行画像）

```json
{
  "schemaVersion": "runtime/v1",
  "profileId": "prof_01J...",
  "adapterId": "adapter_claude_code",
  "modelRef": "adapter-defined",
  "toolOwner": "deepchat_tool",
  "accountRef": "acct_ref_01",
  "capabilities": { "tools": true, "files": false, "speech": false, "headless": false, "streaming": true, "structuredOutput": true, "mcp": false, "hooks": false, "sessionResume": false },
  "requiredCapabilities": ["tools", "structuredOutput"],
  "timeouts": { "startMs": 30000, "turnMs": 120000, "idleMs": 60000, "dependsOnMs": 120000, "totalMs": 600000 },
  "budget": { "maxTurns": 12, "maxOutputBytes": 2000000 },
  "workdirScope": { "root": "workspace/learning/<workspaceId>", "allowList": ["read", "scan"] },
  "envAllowList": ["LANG", "TZ"],
  "outputSchemaRef": "contracts/runtime/v1/card-draft.schema.json",
  "requiresStructuredOutput": true,
  "configVersion": "cfg/v1",
  "profileHash": "sha256:7c2e...",
  "createdAt": 1735689600000,
  "revision": 1
}
```

| 字段 | 类型 | 必填 | 默认 | 枚举 / 规则 |
|---|---|---|---|---|
| `profileId` | string | 是 | — | `^prof_[0-9A-Za-z]{8,}$`，不可变 |
| `adapterId` | string | 是 | — | 闭集：`adapter_claude_code` / `adapter_codex` / `adapter_gemini` / `adapter_agy` / `adapter_dsh`(optional)；dsh-go 不在枚举内；闭集外拒绝 |
| `modelRef` | string | 是 | — | 中性模型引用；`adapter-defined` / `default`，或 Adapter 注册标识，正则 `^(adapter-defined|default|[a-z0-9][a-z0-9-]{1,63})$`；P0 不绑定具体线上模型名 |
| `toolOwner` | string | 是 | — | `deepchat_tool` / `runtime_native` / `offline`（§5.4）；与账号能力声明一致 |
| `accountRef` | string \| null | 否 | `null` | `^acct_ref_` 前缀；仅元数据引用，不含秘密 |
| `capabilities` | object | 是 | — | 九项布尔请求位，闭集与 `requiredCapabilities`/`AccountRefMetadata.capabilities`/`CapabilityReport` 对齐：`tools` / `files` / `speech` / `headless` / `streaming` / `structuredOutput` / `mcp` / `hooks` / `sessionResume`；能力位短路，不先发起再丢弃；最终裁决口径见 §5.9 能力裁决 |
| `requiredCapabilities` | string[] | 是 | `[]` | 必需能力闭集（九项同上，账号 / Adapter 位）；闭集外拒绝；任一必需能力在 §5.9.4 三源裁决中 unknown/false/不一致即阻塞（`CAPABILITY_UNSUPPORTED`） |
| `timeouts` | object | 是 | — | `{ startMs, turnMs, idleMs, dependsOnMs, totalMs: integer ≥0 }`；`dependsOnMs` P0 默认 `120000`（2 分钟，与 `totalMs: 600000` 兼容）；依赖等待的有效时长取 `min(dependsOnMs, totalMs 剩余预算)`；超时归 `RUN_TIMEOUT` / `DEPENDENCY_TIMEOUT`，不自动重试 |
| `budget` | object | 是 | — | `{ maxTurns: integer ≥1, maxOutputBytes: integer ≥1 }`；同时是 §5.1.3 缓冲/大小上限口径 |
| `workdirScope` | object | 是 | — | `{ root: string, allowList: string[] }`；`root` 相对受控父目录 `<workspaceRoot>` 解析（基准根由 Web 端口注入，不允许画像自填绝对根）；归一化后必须仍在受控父目录内；绝对路径 / `..` / 符号链接越界拒绝，码 `PATH_FORBIDDEN` |
| `envAllowList` | string[] | 是 | `[]` | 显式白名单；未列出的环境变量不得传入子进程；禁止秘密环境变量；受控根内 `.env` 及向上查找的秘密文件在 Adapter 启动前探测并拒绝（§9 FT-C10） |
| `outputSchemaRef` | string \| null | 否 | `null` | 结构化输出 Schema 引用；非空时 `requiresStructuredOutput=true` |
| `requiresStructuredOutput` | boolean | 是 | `false` | 为 `true` 而 Adapter 能力不支持结构化输出 → 显式失败，码 `CAPABILITY_UNSUPPORTED`，不静默降级、不伪造结构化结果 |
| `configVersion` | string | 是 | — | 配置绑定版本，正则 `^[a-z]+/v[0-9]+$`（示例 `cfg/v1`）；画像与配置根版本绑定，探测不一致时拒绝 |
| `profileHash` | string | 是 | — | 按 §5.1.5 规范归一化的 sha256；**不可变**：画像任一字段变更即生成新 `profileHash`，禁止就地改哈希 |
| `createdAt` | integer | 是 | — | epoch ms（本实体自有时间字段，非继承 envelope）；`revision` 整数 ≥1 |

**不可变约束**：`profileId`、`profileHash`、`configVersion` 在 run 生命周期内不可变；后续修订产生新画像，不回改在途 run 的画像绑定。

### 5.4 `ToolOwnership`（工具归属仲裁）

```json
{
  "schemaVersion": "runtime/v1",
  "sessionId": "sess_01J...",
  "ownerMode": "deepchat_tool",
  "accountRef": "acct_ref_01",
  "state": "DEEPCHAT_TOOL",
  "switchedAt": 1735689600000,
  "explicit": true,
  "pendingRuns": 0,
  "pendingToolCalls": 0,
  "reasonCode": null
}
```

| 字段 | 类型 | 必填 | 默认 | 枚举 / 规则 |
|---|---|---|---|---|
| `sessionId` | string | 是 | — | 会话标识；owner 状态按会话隔离 |
| `ownerMode` | string | 是 | — | `deepchat_tool` / `runtime_native` / `offline` |
| `accountRef` | string \| null | 否 | `null` | `^acct_ref_` 前缀；仅账号元数据引用 |
| `state` | string | 是 | `UNASSIGNED` | 状态枚举：`UNASSIGNED` / `DEEPCHAT_TOOL` / `RUNTIME_NATIVE` / `OFFLINE` / `OWNER_BLOCKED`（状态名，**不是**错误码；错误码见 `OWNER_BLOCKED_ERROR`） |
| `switchedAt` | integer \| null | 否 | `null` | epoch ms；最近一次显式切换时间 |
| `explicit` | boolean | 是 | `false` | 仅 `true` 允许主动状态迁移；错误事件不错误自动换 owner/account/Provider/Adapter，仅确定性进入 `OWNER_BLOCKED` 或保持当前 owner，退出阻塞须人工确认 |
| `pendingRuns` | integer | 是 | `0` | 会话内**非 terminal** run 数（run 级计数） |
| `pendingToolCalls` | integer | 是 | `0` | 会话内未归队的并发工具调用数（`web_search` / `read_url` 等逐条计数） |
| `reasonCode` | string \| null | 否 | `null` | 阻塞/冲突原因码，对齐 §5.9 错误码闭集；仅快照/审计记录，不作为 `Error.code` 回挂 |

- ToolOwnership 状态快照属请求/回执型消息，豁免 `revision`（§5.1.2），不强制本地单调修订号。

**状态机确定性规则（纯函数，给定输入唯一输出）**：

1. **UNASSIGNED 首回合**：`state=UNASSIGNED` 时发起任何联网工具调用 → 拒绝，码 `OWNER_UNASSIGNED`，不发起 deepchat 通道工具，直到显式归属。
2. **单 owner**：同一会话同一时刻只允许一个 owner；工具 owner 与 Provider 通道切换相互独立。
3. **切换前置（全部满足才允许迁移）**：`pendingRuns=0` 且 `pendingToolCalls=0`；在途 run 已 terminal；工具结果已全部归队排空；子进程已回收。任一不满足 → 拒绝切换，码 `OWNER_CONFLICT`。
4. **错误码 → 状态映射（唯一口径，无二选一）**：

| 触发错误码 | 状态处置 |
|---|---|
| `AUTH_UNAUTHENTICATED`（401）、`AUTH_FORBIDDEN`（403）、`CAPABILITY_UNSUPPORTED`、`RUN_PROCESS_LOST`、`CREDENTIAL_ROOT_CROSS_ACCESS` | 转入 `OWNER_BLOCKED`；记对应 reasonCode |
| `RUN_TIMEOUT`、`CHANNEL_UNAVAILABLE` | **保持当前 owner**；当前 run 终止；不自动切换 owner / 账号 / Adapter / 通道 |
| `OWNER_UNASSIGNED` | 停留 `UNASSIGNED`，拒绝本次工具调用 |
| `OWNER_CONFLICT` | **拒绝切换、当前状态不变**（保持原 owner/state），不转 `OWNER_BLOCKED`；审计 `outcome=denied`；不改为阻塞态 |

5. **阻塞态恢复**：`OWNER_BLOCKED` 退出必须显式人工确认；不随就绪标志自动恢复；探测成功且人工确认后才回到对应 owner。
6. **本地持久化与重启恢复**：`ownerMode` / `accountRef` 本地持久化；重启 / IPC 重连发现旧在途 run 一律标 `RUN_PROCESS_LOST` 并转 `OWNER_BLOCKED`；探测成功且人工确认后才恢复，**不自动续跑**旧在途 run。
7. 仲裁判定为纯函数（调研 §8.3）；遵守显式操作、凭据隔离、零自动重试。

### 5.5 `RunEvent`（运行事件）

```json
{
  "schemaVersion": "runtime/v1",
  "id": "runevt_01J...",
  "runId": "run_01J...",
  "seq": 17,
  "profileHash": "sha256:7c2e...",
  "chainKind": "runtime_learning",
  "kind": "chat_turn",
  "anchor": { "kind": "learning", "workspaceId": "ws_01", "qaRecordId": "qa_02" },
  "occurredAt": 1735689600000,
  "ownerMode": "deepchat_tool",
  "accountRef": "acct_ref_01",
  "payloadRef": { "kind": "summary", "ref": "evid_01J..." },
  "sourceHash": "sha256:9f2c...",
  "revision": 1
}
```

- 完整 Schema 见 §5.1.5；`kind` 闭集：`chat_turn` / `review` / `retell` / `scan_result` / `gate_decision` / `draft_lifecycle` / `card_admission` / `inbox_batch` / `role_fallback` / `route_mismatch` / `account_attach` / `owner_switch` / `sync_event`；未知类型读取拒绝。
- `chainKind`：`legacy_chat` / `legacy_learning` / `runtime_learning`；新 Runtime 链路只接受 `runtime_learning`；旧 digest / 旧自动成卡只服务各自旧链（§5.1.5 链路纪律；用例 FT-A17）。
- 唯一键 `(runId, seq)`：同 `(runId, seq)` 且 `profileHash`、`sourceHash` 均一致 → 幂等去重；同序号下 `profileHash` 或 `sourceHash` 任一不一致 → `SEQ_CONFLICT`，拒绝并记审计，不覆盖前者。
- 不变量：捕获后不可变，订正追加新事件；必须挂合法锚点（`anchor.kind` 与 `CardSourceRef.kind` 对齐，条件必填/跨域禁配见 §5.1.5）；不含秘密、原始响应报文、工具错误载荷；`payloadRef` 只存引用/摘要句柄。
- 乱序按 `(runId, seq)` 缓冲待序；缺失 seq 标记缺口，不静默补造事件。

### 5.6 `Evidence`（证据）

```json
{
  "schemaVersion": "runtime/v1",
  "id": "evid_01J...",
  "workspaceId": "ws_01",
  "eventIds": ["runevt_01J..."],
  "content": [],
  "webSources": [{ "kind": "read_url", "url": "https://example.com/article?section=2", "title": "..." }],
  "sourceRefs": [{ "messageId": "msg_01J...", "role": "assistant", "excerpt": "..." }],
  "provenance": "model_qa",
  "extractedAt": 1735689600000,
  "evidenceHash": "sha256:1a3b...",
  "revision": 1
}
```

| 字段 | 类型 | 必填 | 默认 | 枚举 / 规则 |
|---|---|---|---|---|
| `id` | string | 是 | — | `^evid_[0-9A-Za-z]{8,}$` |
| `workspaceId` | string | 是 | — | 归属学习工作区 |
| `eventIds` | string[] | 是 | 无默认 | 来源 RunEvent 序列；**至少一条合法事件**，空数组为非法 fixture |
| `content` | `BlockSnapshot[]` | 是 | `[]` | 复用既有 `BlockSnapshot`，但**只允许 `text` / `view` 变体**；`thinking` 变体必须剥离/拒绝；签名/密文/工具错误载荷一并剥离（结构见 §5.8） |
| `webSources` | `CardWebSource[]` | 是 | `[]` | 复用既有 `CardWebSource`（见下）；允许为空（无网页来源） |
| `sourceRefs` | `SourceQuote[]` | 是 | `[]` | 复用既有 `SourceQuote`（见下）；允许为空 |
| `provenance` | string | 是 | — | `model_qa` / `learner_retell` / `runtime_scan`；**复述来源由 `provenance=learner_retell` 表达**，不在 `SourceQuote.role` 新增 `retell`；不同来源不混为同一事实 |
| `extractedAt` | integer | 是 | — | epoch ms（本实体自有时间字段） |
| `evidenceHash` | string | 是 | — | 内容 + 来源规范归一化 sha256；内容变动哈希必变 |
| `revision` | integer | 是 | — | ≥1 本地单调递增 |

**复用既有类型（`web/src/learning/ports/cardPort.ts`，不新造字段名）**：
- `SourceQuote { messageId: string; role: 'user'|'assistant'; excerpt: string }`；字段名沿用 `messageId` / `excerpt`，不使用 `quote`。
- `CardWebSource { kind: 'citation'|'search'|'read_url'; url: string; title: string; excerpt?: string }`；`url` 为**经校验的 HTTP(S) 完整 URL**（可带路径与非敏感查询串，便于定位原文）；禁 `http://user:pass@` 类 userinfo；禁 `ftp://` / `file://` / `javascript:` 等危险协议；查询串中令牌/密码类参数按 §5.1.4 敏感策略剥离。
- 注意与审计脱敏区分：完整 URL 只允许出现在学习证据内；审计/诊断记录仍强制降 origin（§8.3）。
- 不变量：至少关联一条合法 RunEvent；无事件溯源不成为证据（孤儿判 `EVIDENCE_BROKEN` + `GATE_DENIED`）；只承载已有依据；网页摘录/代码片段/模型输出按不可信数据处理。
- 扫描材料只留摘录、路径引用、文件名/行号/扫描类型；二进制与命令原始输出不入证据。

### 5.7 `LearningCheckpoint`（学习检查点）

```json
{
  "schemaVersion": "runtime/v1",
  "id": "ckpt_01J...",
  "workspaceId": "ws_01",
  "qaRecordId": "qa_02",
  "evidenceIds": ["evid_01J..."],
  "teachingPhase": "guided",
  "retellState": "pending",
  "teachable": false,
  "gateStatus": "blocked",
  "reasonCode": "RETELL_PENDING",
  "summary": "自包含叙述文本…",
  "sealedAt": null,
  "revision": 1
}
```

| 字段 | 类型 | 必填 | 默认 | 枚举 / 规则 |
|---|---|---|---|---|
| `id` | string | 是 | — | `ckpt_` 前缀 |
| `workspaceId` | string | 是 | — | 归属工作区 |
| `qaRecordId` | string \| null | 否 | `null` | 关联学习域问答版本记录；首 beat 可为空 |
| `evidenceIds` | string[] | 是 | `[]` | 汇入 Evidence 集合 |
| `teachingPhase` | string | 是 | — | `modeled` / `guided` / `independent`；阶段迁移必须有轨迹依据 |
| `retellState` | string | 是 | `none` | `none` / `pending` / `corrected` / `not_applicable` |
| `teachable` | boolean | 是 | `false` | teach-first 可教学判定，规则层判定，不由人工口头改标 |
| `gateStatus` | string | 是 | `open` | `open` / `passed` / `denied` / `blocked`；`blocked` 表示所有权/账号/通道未就绪 |
| `reasonCode` | string \| null | 否 | `null` | `denied` / `blocked` 必带非空；`open` / `passed` 下必须为 `null`；取值复用既有 EligibilityReason 本地枚举（如 `RETELL_PENDING`）；跨进程 `Error.code` 才使用 §5.9 错误码闭集，二者不混用 |
| `summary` | string | 否 | `""` | 自包含叙述，为草稿提供上下文 |
| `sealedAt` | integer \| null | 否 | `null` | 封口时间；封口后不追加 Evidence |
| `revision` | integer | 是 | — | ≥1 单调递增 |

- 不变量：只汇聚 Evidence，不直接引用原始消息/报文；`passed` 且 `teachable=true` 才允许进入草稿生成；`modeled/guided` 不生成 auto 草稿；封口后新增 Evidence 只能开新检查点；不存调度进度。

### 5.8 `CardDraft` / `CardInboxItem` / `CardAdmission`（双轨成卡准入）

#### 5.8.1 `CardDraft`

```json
{
  "schemaVersion": "runtime/v1",
  "id": "draft_01J...",
  "cardType": "qa",
  "front": "问题面文本…",
  "backText": "答案面纯文本…",
  "backBlocks": [],
  "tags": ["rust", "所有权"],
  "source": { "kind": "learning", "workspaceId": "ws_01", "qaRecordId": "qa_02", "sourceHash": "sha256:…", "sourceRefs": [] },
  "images": [],
  "cloze": null,
  "lineage": ["draft_00A..."],
  "status": "sealed",
  "sealedAt": 1735689600000,
  "auditEventIds": ["audit_01J..."],
  "inboxState": "pending",
  "admissionTrack": "ai_discovered",
  "revision": 1
}
```

| 字段 | 类型 | 必填 | 默认 | 枚举 / 规则 |
|---|---|---|---|---|
| `id` | string | 是 | — | `^draft_[0-9A-Za-z]{8,}$` |
| `cardType` | string | 是 | — | `qa` / `cloze` / `recall`（沿用既有闭集） |
| `front` | string | 是 | — | 问题面纯文本；非空校验见 §9 FT-C02 |
| `backText` | string | 是 | — | 答案面纯文本 |
| `backBlocks` | `BlockSnapshot[]` | 是 | `[]` | 与 `CardImageRef[]` 二选一非空；只允许 `text` / `view` 变体；`thinking` 变体剥离/拒绝 |
| `images` | `CardImageRef[]` | 是 | `[]` | 复用既有 `CardImageRef { fileId, name, mime }`；几何题图随卡引用见既有图片通路，不新建二进制 |
| `tags` | string[] | 否 | `[]` | 上限 §5.1.3 |
| `source` | `CardSourceRef` | 是 | — | 复用既有 `CardSourceRef`：`kind: 'chat'\|'learning'`；聊天域 `sessionId/questionMessageId/replyMessageId/branchPath?`；学习域 `workspaceId/qaRecordId?/sourceHash/sourceRefs/webSources?/capturedAt`；条件必填/跨域禁配见 §5.1.5；本实体 `qaRecordId` 按既有类型可选（Runtime 学习事件 anchor 的更严约束见 §5.1.5） |
| `cloze` | `ClozeState \| null` | 否 | `null` | 复用既有 `ClozeState { slots: ClozeSlot[] }`；`ClozeSlot { key, answer, hint }`；`cardType=cloze` 时必填且槽位 ≥1 |
| `lineage` | string[] | 是 | `[]` | 旧草稿 ID 链（被拆分/合并/修订来源的 `draft_` 前缀序列），保序、不重复；默认 `[]` |
| `status` | string | 是 | `draft` | `draft` / `sealed` / `confirmed` |
| `sealedAt` | integer \| null | 否 | `null` | `status=sealed` 或 `confirmed` 时**必填非 null**（epoch ms）；`status=draft` 时必须为 `null` |
| `auditEventIds` | string[] | 否 | `[]` | 关联审计事件；准入门禁判定留痕 |
| `inboxState` | string | 否 | `pending` | `pending` / `admitted` / `rejected` / `discarded`；仅 `ai_discovered` 轨道使用；`user_explicit` 轨道准入后直接 `admitted`，不进收件箱 |
| `admissionTrack` | string | 否 | `ai_discovered` | `user_explicit` / `ai_discovered`（§6.4）；判定由事件归属与 UI 显式动作裁决，不由模型自称决定 |
| `revision` | integer | 是 | — | ≥1 单调递增 |

- 不变量：复用既有 `CardSourceRef` / `BlockSnapshot` / `ClozeState` / `CardImageRef` 类型，字段名沿用；确认稿进正式卡前只做既有字段映射；`confirmed` 幂等查重沿用既有锚点 / 幂等前缀 / 来源级联（ADR-008/009/010/012）。
- `thinking` 变体（`BlockSnapshot` 中的思考块）在 Evidence / 草稿内容中一律剥离；无法剥离则拒绝该条证据（`EVIDENCE_BROKEN`）。

#### 5.8.2 `CardInboxItem`（AI 收件箱条目）

```json
{
  "schemaVersion": "runtime/v1",
  "id": "inbox_01J...",
  "draftId": "draft_01J...",
  "track": "ai_discovered",
  "status": "pending",
  "proposedAt": 1735689600000,
  "reasonCodes": ["AI_DISCOVERED"],
  "batchId": null,
  "admissionRef": null,
  "revision": 1
}
```

| 字段 | 类型 | 必填 | 默认 | 枚举 / 规则 |
|---|---|---|---|---|
| `id` | string | 是 | — | `^inbox_[0-9A-Za-z]{8,}$` |
| `draftId` | string | 是 | — | 关联 `draft_` 前缀；一条草稿至多一条有效收件箱条目 |
| `track` | string | 是 | — | 固定 `ai_discovered`；显式轨道条目不进收件箱 |
| `status` | string | 是 | `pending` | `pending` / `admitted` / `rejected` / `discarded`；终态幂等，终态条目不重复处置 |
| `proposedAt` | integer | 是 | — | epoch ms；条目进入收件箱时间 |
| `reasonCodes` | string[] | 否 | `[]` | 准入/拒绝原因码（本地业务 reasonCode，非 §5.9 跨进程错误码） |
| `batchId` | string \| null | 否 | `null` | 归属批量处置批次（§6.4）；未批次处置为 `null` |
| `admissionRef` | string \| null | 否 | `null` | 关联 `admit_` 前缀 `CardAdmission`；终态回填 |
| `revision` | integer | 是 | — | ≥1 |

- 不变量：收件箱条目与草稿绑定；草稿删除则条目连带清理（沿用既有来源级联）；pending 条目不进复习队列、不参与同步打包（§5.11 禁区）。

#### 5.8.3 `CardAdmission`（准入决策记录）

```json
{
  "schemaVersion": "runtime/v1",
  "id": "admit_01J...",
  "draftId": "draft_01J...",
  "track": "ai_discovered",
  "decision": "admitted",
  "gateResults": { "sealed": true, "evidencePresent": true, "noDuplicate": true },
  "reasonCodes": [],
  "decidedAt": 1735689600000,
  "batchId": "batch_01J...",
  "idempotencyKey": "learning:ws_01:qa_02:admit:sha256:…",
  "revision": 1
}
```

| 字段 | 类型 | 必填 | 默认 | 枚举 / 规则 |
|---|---|---|---|---|
| `id` | string | 是 | — | `^admit_[0-9A-Za-z]{8,}$` |
| `draftId` | string | 是 | — | `draft_` 前缀 |
| `track` | string | 是 | — | `user_explicit` / `ai_discovered` |
| `decision` | string | 是 | — | `admitted` / `rejected`；批量原子处置见 §6.4 |
| `gateResults` | object | 是 | — | 各准入门禁布尔结果（`sealed` / `evidencePresent` / `noDuplicate` / `nonEmpty` 等），供审计追溯；任一关键门禁 `false` → `rejected` |
| `reasonCodes` | string[] | 否 | `[]` | 拒绝原因码；空数组仅在 `admitted` 时允许 |
| `decidedAt` | integer | 是 | — | epoch ms |
| `batchId` | string \| null | 否 | `null` | 批量处置批次；单条准入为 `null` |
| `idempotencyKey` | string | 是 | — | 同键命中既有决策复用，不重复准入；被 `rejected` 决策的幂等键不得被后续新草稿静默复用（§5.1.2） |
| `revision` | integer | 是 | — | ≥1 |

- 显式轨道准入不弹二次确认；AI 轨道未经收件箱处置不得产生 `admitted`。旧聊天域自动 / 半自动策略不外推到本链路（§2.4、FT-J09）。

### 5.9 `Error` / `Cancel` / `CapabilityReport` / `Audit`

#### 5.9.1 `Error`（归一化错误信封）

```json
{
  "code": "OWNER_BLOCKED_ERROR",
  "errId": "err_01J...",
  "runId": "run_01J...",
  "retriable": false,
  "message": "已脱敏短描述，不含凭据与原始回显",
  "detail": "脱敏后短文本，截断在 500 字符内",
  "extensions": null
}
```

| 字段 | 类型 | 必填 | 默认 | 枚举 / 规则 |
|---|---|---|---|---|
| `code` | string | 是 | — | 错误码闭集（§5.9.3），独立 `err_` 前缀只用于 `errId`，不挂靠事件 / 回执 ID |
| `errId` | string | 是 | — | `^err_[0-9A-Za-z]{8,}$`，每条错误独立标识 |
| `runId` | string \| null | 否 | `null` | 归属运行；契约层 / 探测层错误可为 `null` |
| `retriable` | boolean | 是 | `false` | 可重试性由错误码闭集逐条标注（§5.9.3）；端口内不自动重试 |
| `message` | string | 是 | — | 已脱敏短描述；不含秘密 / 原始 stderr / 回显 |
| `detail` | string \| null | 否 | `null` | 脱敏后短文本，≤500 字符；不含内网地址细节 / 令牌 / 私钥 |
| `extensions` | object \| null | 否 | `null` | 前向扩展命名空间（§5.1.4） |

- **两层码说明**：`code` 为业务码 / 门禁码（闭集，跨进程契约）；原始触发码（如 `401` / `403` / Provider 错误标识）**只进审计 `AuditEvent.reasonCode`**，不进 `Error` 信封。`Error` 信封不设 `reasonCode` 业务判定字段；例：owner 阻塞场景 `Error.code=OWNER_BLOCKED_ERROR`，原始触发码 `AUTH_FORBIDDEN` 记审计 `reasonCode`。
- **`RawError`（Adapter 内部类型，不进跨进程契约）**：Adapter 内部最小脱敏类型，字段仅 `adapterId` / `nativeCode` / `exitCode` / `signal` / `sanitizedMessage` / `detailRef`；**无原始 stderr**；脱敏后归一为 `Error` 才允许出 Adapter 边界。

#### 5.9.2 `Cancel` 请求 / 回执

**Cancel 请求**：

```json
{
  "schemaVersion": "runtime/v1",
  "requestId": "cancel_01J...",
  "runId": "run_01J...",
  "reasonCode": "USER_REQUEST",
  "explicit": true
}
```

| 字段 | 类型 | 必填 | 默认 | 枚举 / 规则 |
|---|---|---|---|---|
| `requestId` | string | 是 | — | `^cancel_[0-9A-Za-z]{8,}$`，取消幂等键 |
| `runId` | string | 是 | — | `run_` 前缀 |
| `reasonCode` | string | 是 | — | 取消原因闭集：`RUN_CANCELLED` / `USER_REQUEST` / `REQUEST_TIMEOUT` / `SESSION_CLOSED` / `TOOL_RESULT_EVICTED` / `RESOURCE_RECLAIMED` |
| `explicit` | boolean | 是 | `false` | 仅显式人工操作允许 `USER_REQUEST`；系统回收原因不带用户语义 |

**Cancel 回执**见 §5.2.1 `CancelAck`；取消为终态，不自动重跑；取消事件入审计。Cancel 请求 / 回执豁免 `revision`（§5.1.2）。

#### 5.9.3 错误码闭集（P0 冻结，共 47 个；逐条标注可重试性与状态处置）

> 规则：新增错误码必须先扩本表并补 FT；未列码按阻塞处理并记 `reasonCode`，不在端口内自造新码。下表数量为本轮最终真实清单统计（47），非旧版 28 码沿用。

| # | 错误码 | 层 | 含义 | `retriable` | 失败态 / 处置 | 对应 FT |
|---|---|---|---|---|---|---|
| 1 | `CONTRACT_VERSION_UNSUPPORTED` | 契约 | major 版本不兼容 | false | 拒绝握手，不进入消息处理 | FT-A02 |
| 2 | `CONTRACT_FIELD_MISSING` | 契约 | 必填字段缺失 / 空向量非法 | false | 拒绝该消息 | FT-A01、FT-F13、FT-F14 |
| 3 | `CONTRACT_FIELD_UNKNOWN` | 契约 | 顶层未知字段 / 跨域禁配 | false | 拒绝该消息 | FT-A03 |
| 4 | `CONTRACT_ENUM_UNKNOWN` | 契约 | 枚举值闭集外 | false | 拒绝该消息 | FT-A04 |
| 5 | `CONTRACT_MALFORMED_JSON` | 契约 | JSON 非法 / 超深度 / 超长度上限 | false | 拒绝该消息 | FT-A05 |
| 6 | `SECRET_FIELD_FORBIDDEN` | 契约 | 载荷命中秘密禁区 | false | 拒绝并阻断，记审计 | FT-C07、FT-I09、FT-C10 |
| 7 | `RUN_TIMEOUT` | 执行 | 超时（start/turn/idle/total） | false | 当前 run 终止；保持当前 owner，不自动切换 | FT-A09、FT-D05 |
| 8 | `RUN_CANCELLED` | 执行 | 显式取消 / 会话关闭 / 回收 | false | 终态；子进程回收；不自动重跑 | FT-A10、FT-G12 |
| 9 | `RUN_PROCESS_LOST` | 执行 | 进程丢失 / 重启后在途 run 不可续 | false | 转 `OWNER_BLOCKED`；人工确认后恢复，不自动续跑 | FT-A11、FT-H11、FT-G15、FT-D15 |
| 10 | `OUTPUT_TOO_LARGE` | 执行 | 输出超 `maxOutputBytes` / 缓冲上限 | false | 终止当前 run；不无限缓冲 | FT-A13 |
| 11 | `PATH_FORBIDDEN` | 执行 | 路径越界 / `..` / 符号链接越界 / 受控根外 | false | 拒绝该操作，记审计 | FT-C01、FT-I13 |
| 12 | `COMMAND_FORBIDDEN` | 执行 | 命令名不在白名单 / 参数结构非法 | false | 拒绝该命令，记审计 | FT-C03 |
| 13 | `INJECTION_REJECTED` | 执行 | 输入命中命令 / 路径 / 环境注入特征 | false | 拒绝并阻断，记审计 | FT-C04 |
| 14 | `AUTH_UNAUTHENTICATED` | 通道 | 401 未认证 | false | 转 `OWNER_BLOCKED` | FT-D01、FT-D09 |
| 15 | `AUTH_FORBIDDEN` | 通道 | 403 权限不足 | false | 转 `OWNER_BLOCKED` | FT-D02、FT-D09 |
| 16 | `CHANNEL_UNAVAILABLE` | 通道 | 通道不可用 / 超时类 | false | 保持当前 owner；当前 run 终止；不自动切换 | FT-D03、FT-D09 |
| 17 | `OWNER_UNASSIGNED` | 仲裁 | 未归属即发起联网工具 | false | 拒绝工具调用；停留 `UNASSIGNED` | FT-D04 |
| 18 | `OWNER_CONFLICT` | 仲裁 | 在途计数未清零即要求切换 / 单 owner 并行冲突 | false | 拒绝切换、状态不变；审计 `denied`；不转阻塞态 | FT-D08、FT-D07、FT-D11 |
| 19 | `OWNER_BLOCKED_ERROR` | 仲裁 | 账号 / 通道 / Runtime 未就绪，工具阻塞 | false | 进入 `OWNER_BLOCKED`；人工显式确认后退出 | FT-D05、FT-D10 |
| 20 | `CREDENTIAL_ROOT_CROSS_ACCESS` | 仲裁 | 试图读取聊天 BYOK 配置根 / 跨通道凭据 | false | 阻断并记审计；凭据隔离 | FT-C06、FT-C10 |
| 21 | `CAPABILITY_UNSUPPORTED` | 通道 | 三源交集不支持必需能力 | false | 零出站，转 `OWNER_BLOCKED`；状态 `OWNER_BLOCKED` | FT-D06、FT-D14 |
| 22 | `EVIDENCE_BROKEN` | 业务 | 证据溯源断裂 / 内容变体非法 / 哈希不符 | false | 拒绝进检查点；门禁拒绝 | FT-E01、FT-E02、FT-E06 |
| 23 | `CHECKPOINT_MISSING` | 业务 | 续接检查点不存在 / 封口状态非法 | false | 拒绝续接 | FT-E06 |
| 24 | `DRAFT_NOT_SEALED` | 业务 | 草稿未封口即准入 | false | 拒绝准入 | FT-E07、FT-J08 |
| 25 | `GATE_DENIED` | 业务 | 准入门禁未通过（复述 / 阶段 / 证据 / 重复等） | false | 拒绝生成 / 准入 | FT-E03、FT-E08、FT-J08 |
| 26 | `EMPTY_TEXT` | 业务 | 正反文本为空 / 全空白 | false | 拒绝草稿 | FT-C02、FT-E09 |
| 27 | `SEQ_CONFLICT` | 业务 | 同序号哈希不一致 | false | 拒绝并记审计；不覆盖前者 | FT-F07、FT-A08 |
| 28 | `RESTORE_INVALID` | 业务 | 墓碑恢复无效（查无 / 不匹配 / 已取代 / 已清理 / 非活动 / 向量未支配） | false | 保持删除态；转冲突人工 + 审计；绝不复活 | FT-F14 |
| 29 | `ROUTE_MISMATCH` | 路由 | requested 与 effective 路由无法对齐 | false | 终止本次 attempt；不静默换角色 / 账号冒充；记 `route_mismatch` 审计 | FT-G16 |
| 30 | `INVALID_DEPENDENCY_SPEC` | 编排 | 依赖规格非法（自依赖 / 键名非法 / 非数组 / 缺声明） | false | DAG 校验拒绝；fail-closed | FT-G07、FT-G09、FT-G17 |
| 31 | `DEPENDENCY_NOT_FOUND` | 编排 | 依赖任务不存在（宽限后仍缺） | false | 当前任务挂起后拒绝；不启动执行 | FT-G02 |
| 32 | `DEPENDENCY_FAILED` | 编排 | 上游失败 / 上游空结果 | false | 当前任务不启动；依赖链终止 | FT-G03、FT-G04 |
| 33 | `DEPENDENCY_TIMEOUT` | 编排 | 依赖等待超 `timeouts.dependsOnMs`（默认 120000，受 `totalMs` 剩余预算取 min） | false | 当前任务拒绝；不自行推断上游结论 | FT-G05 |
| 34 | `DUPLICATE_TASK_KEY` | 编排 | 同一 Track 内 `taskKey` 重复 | false | DAG 校验拒绝 | FT-G06 |
| 35 | `CYCLE_DETECTED` | 编排 | 自环 / 间接依赖环 | false | DAG 校验拒绝；fail-closed | FT-G08 |
| 36 | `LOGICAL_RUN_STILL_RUNNING` | 编排 | 在途 logicalRun 被复用 | false | 拒绝新 attempt；不调 Provider | FT-G10 |
| 37 | `LOGICAL_RUN_ALREADY_COMPLETED` | 编排 | 已完成 logicalRun 被复用 | false | 拒绝；不新建 attempt、不二次结算 | FT-G11 |
| 38 | `SCHEDULE_LIMIT_EXCEEDED` | 编排 | 深度 / 并发上界超界 | false | 拒绝调度；不超界派发 | FT-G14 |
| 39 | `NODE_OFFLINE` | 节点 | 目标节点未配对 / 掉线 / 不可达 | false | 不派发；转备胎链或阻塞 | FT-H03 |
| 40 | `LEASE_EXPIRED` | 节点 | 租约超时 / 心跳丢失 | false | 在途任务挂起；按可重派性处置 | FT-H05 |
| 41 | `LEASE_CONFLICT` | 节点 | 同一 logicalRun 已有活跃租约 | false | 拒绝本次租约；状态不变 | FT-H09 |
| 42 | `NODE_CAPABILITY_MISMATCH` | 节点 | 节点能力位不满足任务要求 | false | 拒绝派发；记审计 | FT-H10 |
| 43 | `TASK_NOT_RECLAIMABLE` | 节点 | 不可重派类任务（非幂等写 / 部署 / 付费 / 公网）掉线后 hold | false | 租约 `hold`、任务 `status=held`；人工介入；不自动重派、不可被新租约抢占 | FT-H08 |
| 44 | `BACKUP_FAILED` | 备份 | 备份捕获失败 / 哈希不符 / 写失败 | false | 阻断后续破坏性动作；目标保持原状；fail-closed | FT-I01、FT-I03 |
| 45 | `BACKUP_QUOTA_EXHAUSTED` | 备份 | 备份 / 检查点配额耗尽 | false | 阻断新破坏性动作；不删除在用副本 | FT-I04 |
| 46 | `RESTORE_CONFLICT` | 备份 | 恢复前发现 `target_drift` / `symlink_changed` / `permission` / `path_missing` / `unknown_change` | false | 不静默覆盖；转人工冲突处置 | FT-I06 |
| 47 | `POLICY_BLOCKED` | 策略 | 不可撤销动作前置门禁未就位 / 预算触顶 / TTL 到期 / 秘密命中由专用码覆盖 | false | 阻断动作；走预授权备胎链或人工确认 | FT-I08、FT-I10 |

> 数量核对：契约 6 + 执行 7 + 通道仲裁 8 + 业务 7 + 编排路由 10 + 节点租约 5 + 备份策略 4 = **47**。每条码至少一条 FT 覆盖（上表「对应 FT」列）；反向核对见 §12.4。

#### 5.9.4 `CapabilityReport`（能力裁决结果）

```json
{
  "schemaVersion": "runtime/v1",
  "adapterId": "adapter_codex",
  "supportedVersion": "runtime/v1",
  "platform": "windows",
  "capabilities": { "tools": true, "files": true, "speech": false, "headless": true, "streaming": true, "structuredOutput": true, "mcp": false, "hooks": false, "sessionResume": false },
  "requiredCapabilities": ["tools", "structuredOutput"],
  "unsupportedRequired": [],
  "limits": { "maxOutputBytes": 2000000 },
  "reportHash": "sha256:3d4e..."
}
```

| 字段 | 类型 | 必填 | 默认 | 枚举 / 规则 |
|---|---|---|---|---|
| `adapterId` | string | 是 | — | §5.2.1 闭集 |
| `supportedVersion` | string | 是 | — | 实际支持的 `runtime/v?` |
| `platform` | string | 是 | — | `windows` / `linux` / `macos` / `wsl` / `container` |
| `capabilities` | object | 是 | — | 九项布尔位：`tools` / `files` / `speech` / `headless` / `streaming` / `structuredOutput` / `mcp` / `hooks` / `sessionResume`；报告侧有效值 |
| `requiredCapabilities` | string[] | 是 | `[]` | 任务必需能力闭集（九项） |
| `unsupportedRequired` | string[] | 是 | `[]` | 三源交集后仍不满足的必需能力；非空即 `CAPABILITY_UNSUPPORTED` |
| `limits` | object | 是 | — | 探测到的限额（`maxOutputBytes` 等），不猜默认值 |
| `reportHash` | string | 是 | — | 报告内容规范归一化 sha256 |

**三源交集裁决**：有效能力 = `ExecutionProfile.capabilities` 请求 ∩ `AccountRefMetadata.capabilities` 账号允许 ∩ `probe.supported === true`；任一必需能力 unknown / false 或三源不一致，能力位按最保守 `false`，`unsupportedRequired` 非空 → 错误码 `CAPABILITY_UNSUPPORTED` + 状态 `OWNER_BLOCKED`，零出站（对齐 ADR-016 能力位短路）。

#### 5.9.5 `AuditEvent`（审计事件）

```json
{
  "schemaVersion": "runtime/v1",
  "id": "audit_01J...",
  "at": 1735689600000,
  "deviceId": "dev_01",
  "sessionRef": "sha256:...",
  "eventType": "card_admission",
  "subjectRef": { "kind": "draft", "id": "draft_01J..." },
  "outcome": "denied",
  "reasonCode": "GATE_DENIED",
  "ownerMode": "offline",
  "accountAlias": "本地别名",
  "detail": "脱敏后短文本",
  "revision": 1
}
```

| 字段 | 类型 | 必填 | 默认 | 枚举 / 规则 |
|---|---|---|---|---|
| `id` | string | 是 | — | `^audit_[0-9A-Za-z]{8,}$` |
| `at` | integer | 是 | — | epoch ms |
| `deviceId` | string | 是 | — | 本机设备标识；不含密钥材料 |
| `sessionRef` | string \| null | 否 | `null` | 哈希化会话引用；不存会话正文 |
| `eventType` | string | 是 | — | 闭集见下 |
| `subjectRef` | object | 是 | — | `{ kind: 实体类型, id: 实体 ID }`；不含正文 |
| `outcome` | string | 是 | — | `success` / `denied` / `blocked` / `failed` / `skipped` / `cancelled`；`OWNER_CONFLICT` 拒绝切换记 `denied`；阻塞记 `blocked`；显式取消记 `cancelled` |
| `reasonCode` | string \| null | 否 | `null` | 原始触发码 / 本地业务原因码；不记录秘密 |
| `ownerMode` | string \| null | 否 | `null` | 归属模式快照 |
| `accountAlias` | string \| null | 否 | `null` | 本地别名；脱敏显示 |
| `detail` | string \| null | 否 | `null` | 脱敏后短文本，≤500 字符；URL 强制降 origin |
| `revision` | integer | 是 | — | ≥1 |

**`eventType` 闭集**：`session_lifecycle` / `tool_invocation` / `gate_decision` / `draft_lifecycle` / `card_admission` / `inbox_batch` / `role_fallback` / `route_mismatch` / `account_attach` / `account_detach` / `owner_switch` / `sync_enable` / `sync_disable` / `sync_apply` / `sync_conflict` / `sync_resolve` / `device_enroll` / `device_revoke` / `archive_import` / `archive_export` / `entity_delete` / `track_lifecycle` / `task_lifecycle` / `lease_event` / `node_pairing` / `node_offline` / `backup_capture` / `restore_attempt` / `policy_decision`。

- 审计事件仅本机留存；不进同步包、不进归档 ZIP；不含秘密、正文、原始回显；URL 降 origin；账号显示用本地别名。
- 事件类型与 §5.5 `RunEvent.kind` 各自独立闭集；`RunEvent.kind` 是运行轨迹事件，`AuditEvent.eventType` 是裁决 / 生命周期留痕，二者不混用。

### 5.10 编排 / 执行 / 备份实体（P0 冻结规格）

#### 5.10.1 节点与配对 / 租约（`ExecutionNode` / `NodePairing` / `NodeLease`）

> 枚举与状态机以 ADR-023 与 backup 调研 §2.1 / §3.4–3.6 / §4.4–4.6 为准；`role` 与 `deviceKind` 解耦登记，互不推断。

**`ExecutionNode`**

| 字段 | 类型 | 必填 | 默认 | 枚举 / 规则 |
|---|---|---|---|---|
| `id` | string | 是 | — | `^node_[0-9A-Za-z]{8,}$` |
| `alias` | string | 是 | — | 本地别名 ≤64 字符；不含秘密 |
| `hostRef` | string \| null | 否 | `null` | 主机句柄；不含主机私钥 / 口令 |
| `deviceKind` | string | 是 | — | `windows_primary` / `remote_exec_node` / `local_sidecar` / `macos_air_m3`；`macos_air_m3` 字段保留位、标 `reserved`，不列当前验收 |
| `role` | string | 是 | — | `controller` / `node` / `controller_and_node`；与 `deviceKind` 解耦；role 变更须重新登记能力与配对状态 |
| `capabilities` | object | 是 | — | 节点基础设施位，闭集七项：`clone` / `build` / `benchmark` / `container` / `gpu` / `local_toolchain` / `local_model`；裁决口径为节点登记声明 ∩ 节点探针 `supported===true`，**不与账号 / Adapter 允许位做三源交集**；未探测项记 `unknown`，派发比对时 `unknown` / `false` 一律拒绝；账号 / Adapter 九项能力位归 §5.9.4 三源裁决（`CAPABILITY_UNSUPPORTED`） |
| `resourceDecl` | object \| null | 否 | `null` | `{ cpuArch?, gpuModel?, memBytes?, diskBytes? }`；自报资源声明，探针实测另记 |
| `pairingRef` | string \| null | 否 | `null` | 当前 `pair_` 前缀配对记录；未配对节点不接任务 |
| `status` | string | 是 | `registered` | `registered` / `online` / `offline` / `orphaned` / `decommissioned`；迁移见 §6.3.1 |
| `health` | object \| null | 否 | `null` | `{ lastHeartbeatAt, activeLeaseCount, probeReportRef? }` |
| `osRef` / `appVersion` | string \| null | 否 | `null` | 系统 / 应用版本 |
| `registeredAt` | integer | 否 | `null` | epoch ms |
| `lastSeenAt` | integer \| null | 否 | `null` | 最近心跳时间 |
| `revision` | integer | 是 | — | ≥1 |

**`NodePairing`**

| 字段 | 类型 | 必填 | 默认 | 枚举 / 规则 |
|---|---|---|---|---|
| `id` | string | 是 | — | `^pair_[0-9A-Za-z]{8,}$` |
| `initiator` | object | 是 | — | `{ side: 'controller'\|'node', nodeRef? }`；发起方与对端句柄 |
| `nodeId` | string | 是 | — | `node_` 前缀 |
| `status` | string | 是 | `initiated` | `initiated` / `awaiting_confirm` / `paired` / `pairing_rejected` / `pairing_expired` / `revoked` |
| `pairingSecretRef` | object \| null | 否 | `null` | 短时一次性配对码指纹句柄；明文不存、不进审计 / 日志 / fixture |
| `trustAnchor` | object | 是 | — | `{ deviceFingerprint, peerDeviceFingerprint, hostKeyFingerprint? }`；双向设备指纹 + 主机指纹 pinning；任一指纹不匹配拒绝配对，不降级「首次信任」 |
| `sessionKeyState` | object | 否 | `null` | `{ persisted: false, storageKind?: 'ephemeral' }`；会话密钥默认不以明文持久化；落盘形态待探针 |
| `transport` | object \| null | 否 | `null` | `{ kind: 'local'\|'lan'\|'tunnel', transportKind? }`；具体传输选型待探针，P0 不写死协议 |
| `permissions` | string[] | 否 | `[]` | 配对后允许节点执行的能力 / 命令位白名单；最小权限 |
| `requestedAt` | integer | 是 | — | epoch ms（对应 `initiated` 时间） |
| `confirmedAt` | integer \| null | 否 | `null` | `paired` 时间 |
| `expiresAt` | integer \| null | 否 | `null` | 配对码短时效；超时 `pairing_expired` |
| `revokedAt` | integer \| null | 否 | `null` | 撤销时间 |
| `revokeReason` | string \| null | 否 | `null` | 撤销原因码 |
| `extensions` | object \| null | 否 | `null` | 前向扩展唯一通道（§5.1.4）；领域层不读取 |
| `revision` | integer | 是 | — | ≥1 |

- 配对状态机：`initiated → awaiting_confirm → paired`；`awaiting_confirm → pairing_rejected / pairing_expired`；`paired → revoked`。`pairing_expired` / `pairing_rejected` / `revoked` 须重新发起，不沿用旧凭据；`revoked` 后在途租约转孤儿口径（§6.3.1）。
- 节点凭据 / 配对秘密 / 主机私钥独立存储，不进节点记录、不进审计、不随同步包；本工程不自建登录页、不保存明文账号密码。

**`NodeLease`**

| 字段 | 类型 | 必填 | 默认 | 枚举 / 规则 |
|---|---|---|---|---|
| `id` | string | 是 | — | `^lease_[0-9A-Za-z]{8,}$` |
| `nodeRef` | string | 是 | — | `node_` 前缀（承租节点） |
| `logicalRunId` | string | 是 | — | `lrun_` 前缀 |
| `attemptId` | string \| null | 否 | `null` | `att_` 前缀；派发时绑定 |
| `taskId` / `taskKey` | string | 是 | — | 所属任务 `task_` 前缀与 `taskKey` |
| `status` | string | 是 | `proposed` | `proposed` / `leased` / `running` / `released` / `expired` / `revoked` / `requeued` / `hold`；迁移见 §6.3.1 |
| `payloadRef` | object | 否 | `null` | `{ kind, ref }`；任务规格引用；命令 / 参数位走受控枚举与结构体 |
| `heartbeat` | object | 是 | — | `{ lastBeatAt, leaseTimeoutMs, heartbeatIntervalMs }`；超时按孤儿口径处置 |
| `taskClass` | string | 是 | — | `idempotent_read` / `build_test` / `non_idempotent_write` / `deploy` / `paid` / `public_net`；可恢复性分类纯函数裁决 |
| `orphanPolicy` | object | 是 | — | `{ reclaimable: bool, onExpire: 'requeue'\|'hold' }`；仅 `idempotent_read` / `build_test` 可 `reclaimable=true`；其余默认 `hold` |
| `idempotencyKey` | string | 是 | — | 重派幂等键；同键命中既有租约 / 结果复用，不产生重复任务 |
| `fallbackNodeRef` | string \| null | 否 | `null` | 预设备胎节点（须在策略授权链内），非自动漂移通道 |
| `acquiredAt` / `expiresAt` / `releasedAt` | integer \| null | 否 | `null` | epoch ms |
| `resultRef` | string \| null | 否 | `null` | 执行结果句柄 |
| `tail` | array | 否 | `[]` | `[{ item, reasonCode, disposition: 'fallback'\|'local'\|'skipped' }]`；未完成尾巴，同策略 `tail` 结构 |
| `extensions` | object \| null | 否 | `null` | 前向扩展唯一通道（§5.1.4）；领域层不读取 |
| `revision` | integer | 是 | — | ≥1 |

#### 5.10.2 备份 / 检查点 / 策略 / 恢复记录

> 字段与状态机以 backup 调研 §3.1/3.2/3.3/3.7、§4.1/4.2/4.7、ADR-021 为准；外部滚动备份轨与工作区检查点轨配额独立、互不挤占。

**`BackupRecord`（工作区外物理目标 / 环境配置原副本的单份滚动备份）**

| 字段 | 类型 | 必填 | 默认 | 枚举 / 规则 |
|---|---|---|---|---|
| `id` | string | 是 | — | `^bkr_[0-9A-Za-z]{8,}$` |
| `runId` | string | 是 | — | `run_` 前缀；所属运行 / DAG 任务，跨实体溯源锚点 |
| `kind` | string | 是 | — | `out_of_workspace_physical`（工作区外文件 / 目录物理复制）/ `env_config_export`（环境 / 宿主配置原副本导出）；工作区内代码变更不走本实体，走 `WorkspaceCheckpoint` |
| `target` | object | 是 | — | `{ kind: 'file'\|'dir'\|'worktree'\|'env_config'\|'host_config', path?, hostRef? }`；`path` resolve + 归一化后须在允许范围内；不含秘密 |
| `sourceSnapshot` | object | 是 | — | `{ resolvedPath, isSymlink, linkTarget?, sizeBytes, mtimeMs?, hash? }`；复制前现场；符号链接记链接指向本身、不跟随越界 |
| `backupLocation` | object | 是 | — | `{ areaId, relativePath, contentHash }`；App 私有本地备份区相对句柄；不记备份区绝对路径；不进系统备份 / 云同步 |
| `coverage` | object | 是 | — | `{ pathsAdded[], pathsOverwritten[], pathsDeleted[], untrackedIncluded[] }`；本轮动作范围清单；`untrackedIncluded` 列出被一并复制的未跟踪私人文件（仅相对路径 + 哈希，正文不进实体） |
| `status` | string | 是 | `pending` | `pending` / `capturing` / `recorded` / `capture_failed` / `restoring` / `restored` / `restore_failed` / `superseded` / `cleaned`；迁移见 §6.5.1 |
| `retention` | object | 是 | — | `{ slot: 'rolling', generation, supersedes: bkr_\|null, expiresAt: EpochMs\|null }`；按 `target` 槽位滚动，同一时刻默认一份有效滚动副本；新副本 `recorded` 后旧有效副本记 `supersedes` 并进入过期清理 |
| `failure` | object \| null | 否 | `null` | `{ reasonCode, detail?, capturedAt? }`；`detail` 脱敏截断 |
| `restoreRef` | string \| null | 否 | `null` | 最近一次恢复动作 `rec_` 引用 |
| `triggeredBy` | object | 是 | — | `{ actionKind, policyRef?: pol_, trigger: 'auto_prerun'\|'manual' }` |
| `sourceHash` / `contentHash` | string | 是 | — | `sha256:<64hex>`；现场快照哈希 / 备份内容哈希；内容变动哈希必变 |
| `capturedAt` / `recordedAt` / `expiresAt` | integer \| null | 否 | `null` | epoch ms；时间捕获后不可被后续记录覆盖 |
| `quota` | object | 是 | — | 外部滚动备份轨配额：`{ maxBytes: 21474836480, maxAgeMs: 2592000000 }`（20 GiB / TTL 30 天）；按 `target` 槽位滚动；**无保留份数字段**；淘汰只作用于 `superseded` / 到期非活动副本，至少保留当前有效副本 |
| `extensions` | object \| null | 否 | `null` | 前向扩展唯一通道（§5.1.4）；领域层不读取 |
| `revision` | integer | 是 | — | ≥1 |

**`WorkspaceCheckpoint`（工作区内代码变更的 Git 基线 / 轻量检查点；与 §5.7 学习教学法检查点区分）**

| 字段 | 类型 | 必填 | 默认 | 枚举 / 规则 |
|---|---|---|---|---|
| `id` | string | 是 | — | `^wchk_[0-9A-Za-z]{8,}$` |
| `workspaceId` | string | 是 | — | 归属工作区 |
| `runId` | string | 是 | — | `run_` 前缀 |
| `baseline` | object \| null | 否 | `null` | `{ gitRef?, baselineCommitHash?, detached? }`；Git 基线引用；不记远端 URL 与凭据 |
| `oldUntrackedManifest` | array | 是 | `[]` | `[{ relPath, hash, sizeBytes }]`；本轮开始前已存在的旧未跟踪文件清单；回滚时一律保留 |
| `additions` | array | 是 | `[]` | `[{ relPath, hash, sizeBytes }]`；本轮新增文件 / 目录；回滚时仅移除本清单条目 |
| `overwrites` | array | 否 | `[]` | `[{ relPath, previousHash, backupRef?: bkr_ }]`；被覆盖跟踪文件，必要时挂外部物理备份引用 |
| `status` | string | 是 | `created` | `created` / `committed` / `prunable` / `pruned` / `reverted`；迁移见 §6.5.1；未 `committed` 不得作为回滚来源 |
| `revertPlan` | object | 否 | `null` | `{ removeNewUntracked: relPath[], restoreTracked: 'git_reset'\|'git_stash_pop'\|null, preserveOldUntracked: relPath[] }` |
| `parentCheckpointId` | string \| null | 否 | `null` | 同工作区检查点链；链式可追溯 |
| `quota` | object | 是 | — | 检查点轨独立配额：`{ maxBytes: 10737418240, maxCount: 20, maxAgeMs: 2592000000 }`（10 GiB / 最多 20 个 / TTL 30 天）；与外部备份轨配额互不挤占 |
| `baselineHash` / `manifestHash` | string \| null | 否 | `null` | `sha256:<64hex>` |
| `committedAt` / `prunedAt` | integer \| null | 否 | `null` | epoch ms |
| `extensions` | object \| null | 否 | `null` | 前向扩展唯一通道（§5.1.4）；领域层不读取 |
| `revision` | integer | 是 | — | ≥1 |

**`IrreversibleActionPolicy`（不可撤销动作前置裁决）**

| 字段 | 类型 | 必填 | 默认 | 枚举 / 规则 |
|---|---|---|---|---|
| `id` | string | 是 | — | `^pol_[0-9A-Za-z]{8,}$` |
| `runId` | string | 是 | — | `run_` 前缀 |
| `actionKind` | string | 是 | — | 闭集：`public_upload` / `publish_release` / `external_pr` / `paid_api_call` / `cloud_gpu_alloc` / `dependency_install` / `container_pull`；闭集外拒绝 |
| `actionClass` | string | 是 | — | `A0` / `A1` / `A2` / `A3` / `A4` / `A5`；类别与 `actionKind` 映射见 §6.5.2 |
| `policyMode` | string | 是 | `auto_exec` | C 长链自动执行；配套 `rollbackRequired: bool` |
| `rollbackGate` | object | 是 | — | `{ backupRef?: bkr_, checkpointRef?: wchk_, rollbackReady: bool }`；`rollbackReady=false` 时高风险动作 fail-closed 阻断，不先干后报 |
| `redirectTarget` | object \| null | 否 | `null` | `{ kind: 'private_repo'\|'draft_branch'\|'local_archive', ref?, path? }`；预设私有落点；策略不得配置公开落点 |
| `outboundScan` | object | 否 | `null` | `{ secretScrubbing: true, secretHits[], sanitized: bool, scannedAt }`；命中秘密形态阻断 `SECRET_FIELD_FORBIDDEN`；命中清单只记类型与位置，不记正文 |
| `budget` | object \| null | 否 | `null` | `{ quotaAmount?, quotaUnit, ttlMs?, spendCapReached: bool, estimatedCostRef? }`；超额 / 过期触顶；不自动产生新费用通道 |
| `fallbackChain` | array | 是 | `[]` | `[{ kind: 'same_role_alt'\|'declared_cheap_api'\|'local'\|'skip', ref? }]`；只遍历预授权列表，策略生成时冻结、运行中不得追加；默认顺序见 §6.2 |
| `decision` | string | 是 | — | `ALLOWED_AUTO` / `REDIRECTED_PRIVATE` / `BUDGET_BLOCKED` / `DEFERRED_REPORT` |
| `exposure` | object | 是 | `{ public: false, published: false }` | 自动路径不得置 `true`；未授权公开上传改道私有或阻断 |
| `tail` | array | 否 | `[]` | `[{ item, reasonCode, disposition: 'fallback'\|'local'\|'skipped' }]`；未完成尾巴随最终报告并列呈现 |
| `reasonCode` | string \| null | 否 | `null` | 裁决 / 阻断原因码 |
| `idempotencyKey` | string | 否 | `null` | 沿用 `learning:<workspace>:<qa>:<r>:<hash>` 前缀规则 |
| `evaluatedAt` | integer | 否 | `null` | epoch ms |
| `revision` | integer | 是 | — | ≥1 |

**`RecoveryRecord`（恢复动作全过程记录、冲突处置与校验证据）**

| 字段 | 类型 | 必填 | 默认 | 枚举 / 规则 |
|---|---|---|---|---|
| `id` | string | 是 | — | `^rec_[0-9A-Za-z]{8,}$` |
| `source` | object | 是 | — | `{ kind: 'backup'\|'checkpoint', ref: bkr_\|wchk_ }`；恢复来源 |
| `trigger` | object | 是 | — | `{ reason: 'rollback'\|'manual_restore'\|'orphan_reclaim'\|'action_failure' }`；触发原因闭集 |
| `target` | object | 是 | — | 同 `BackupRecord.target` 结构；恢复目标锚点 |
| `plan` | object | 是 | — | `{ stepsRef?, preserveList: relPath[] }`；须保留条目清单（旧未跟踪文件等），`preserveList` 条目不被回滚覆盖 |
| `conflict` | object \| null | 否 | `null` | `{ conflictKind: 'target_drift'\|'symlink_changed'\|'permission'\|'path_missing'\|'unknown_change', detail?, resolution: 'abort'\|'preserve'\|'explicit_confirm' }`；非空 → `RESTORE_CONFLICT`，不静默覆盖 |
| `status` | string | 是 | `planned` | `planned` / `verifying` / `applied` / `failed` / `conflicted`；迁移见 §6.5.1 |
| `verifiedAt` / `appliedAt` | integer \| null | 否 | `null` | epoch ms |
| `evidenceRef` | string \| null | 否 | `null` | 恢复后校验证据（哈希对照 / 探针结果句柄），证据分层标注 |
| `restoreReport` | object \| null | 否 | `null` | `{ summary, tail? }`；给用户的脱敏恢复报告，不含秘密、绝对路径细节与原始报文 |
| `extensions` | object \| null | 否 | `null` | 前向扩展唯一通道（§5.1.4）；领域层不读取 |
| `revision` | integer | 是 | — | ≥1 |

#### 5.10.3 编排 DAG 实体（`Track` / `Task` / `RoleRoute` / `RoleAssignment` / `FallbackAttempt` / `LogicalRun` / `Attempt`）

**`Track`**

| 字段 | 类型 | 必填 | 默认 | 枚举 / 规则 |
|---|---|---|---|---|
| `id` | string | 是 | — | `^trk_[0-9A-Za-z]{8,}$` |
| `title` | string | 是 | — | ≤200 字符 |
| `status` | string | 是 | `queued` | `queued` / `dispatch` / `completed` / `partial` / `timed_out` / `failed`（§6.1 状态机） |
| `tasks` | `Task[]` | 是 | `[]` | 任务集合；`taskKey` 唯一 |
| `rootTaskKey` | string \| null | 否 | `null` | 入口任务键 |
| `createdAt` | integer | 是 | — | epoch ms |
| `revision` | integer | 是 | — | ≥1 |

**`Task`**

| 字段 | 类型 | 必填 | 默认 | 枚举 / 规则 |
|---|---|---|---|---|
| `id` | string | 是 | — | `^task_[0-9A-Za-z]{8,}$` |
| `taskKey` | string | 是 | — | Track 内唯一键，正则 `^[a-z0-9][a-z0-9_-]{1,40}$` |
| `role` | string | 是 | — | 冻结枚举 `reader` / `executor` / `reviewer`；角色是编排职责位，与 `AdapterId`、`accountRef` 正交（同一角色可由不同 Adapter / 账号承接，路由不把角色解析成账号身份） |
| `dependsOn` | string[] | 是 | `[]` | 上游 `taskKey`；依赖注入 provenance（§6.1） |
| `inputRef` | string | 是 | — | 输入载荷引用句柄；自由文本不进命令位 |
| `routeRef` | string \| null | 否 | `null` | `route_` 前缀 `RoleRoute` |
| `status` | string | 是 | `queued` | `queued` / `blocked` / `dispatch` / `completed` / `partial` / `timed_out` / `failed` / `skipped` / `held`；`held` 触发与迁移见 §6.3.1 |
| `attemptIds` | string[] | 否 | `[]` | 关联 `att_` 前缀 |
| `reclaimable` | boolean | 是 | `false` | 任务类可重派性（§6.3） |
| `requiredNodeCapabilities` | string[] | 是 | `[]` | 节点基础设施位需求；闭集七项：`clone` / `build` / `benchmark` / `container` / `gpu` / `local_toolchain` / `local_model`；闭集外拒绝；与画像九项账号 / Adapter 能力位（`requiredCapabilities`）正交，不互相比对 |
| `revision` | integer | 是 | — | ≥1 |

**`RoleRoute`**

| 字段 | 类型 | 必填 | 默认 | 枚举 / 规则 |
|---|---|---|---|---|
| `id` | string | 是 | — | `^route_[0-9A-Za-z]{8,}$` |
| `role` | string | 是 | — | 冻结枚举 `reader` / `executor` / `reviewer`；与 AdapterId / accountRef 正交，路由不把角色解析成账号身份 |
| `requested` | object | 是 | — | `{ adapterId?, accountRef?, modelRef? }`；用户点名 / 显式指定 |
| `effective` | object \| null | 否 | `null` | 实际承接 `{ adapterId, accountRef, modelRef, nodeId? }`；裁决后回填 |
| `fallbackChain` | `RoleAssignment[]` | 是 | `[]` | 同角色预授权备胎顺序（§6.2） |
| `status` | string | 是 | `pending` | `pending` / `matched` / `mismatch` / `exhausted` |
| `revision` | integer | 是 | — | ≥1 |

**`RoleAssignment`**

| 字段 | 类型 | 必填 | 默认 | 枚举 / 规则 |
|---|---|---|---|---|
| `id` | string | 是 | — | `^asgn_[0-9A-Za-z]{8,}$` |
| `adapterId` | string | 是 | — | AdapterId 闭集 |
| `accountRef` | string \| null | 否 | `null` | 预授权账号引用；未授权不得入链 |
| `modelRef` | string | 否 | `adapter-defined` | §5.3 中性引用 |
| `nodeId` | string \| null | 否 | `null` | 指定承接节点；`null` 由调度裁决 |
| `preAuthorized` | boolean | 是 | `false` | 是否用户预授权；`false` 不得进入自动备胎链 |
| `revision` | integer | 是 | — | ≥1 |

**`FallbackAttempt`**

| 字段 | 类型 | 必填 | 默认 | 枚举 / 规则 |
|---|---|---|---|---|
| `id` | string | 是 | — | `^fb_[0-9A-Za-z]{8,}$` |
| `logicalRunId` | string | 是 | — | `lrun_` 前缀 |
| `attemptId` | string | 是 | — | `att_` 前缀 |
| `from` | object | 是 | — | `{ adapterId, accountRef?, reasonCode }` 旧承接 |
| `to` | object | 是 | — | `{ adapterId, accountRef?, modelRef? }` 新承接 |
| `reasonCode` | string | 是 | — | `RATE_LIMITED` / `UNAVAILABLE` / `AUTH_EXPIRED` 等本地原因码 |
| `recordedAt` | integer | 是 | — | epoch ms；记 `role_fallback` 审计 |
| `revision` | integer | 是 | — | ≥1 |

**`LogicalRun`**

| 字段 | 类型 | 必填 | 默认 | 枚举 / 规则 |
|---|---|---|---|---|
| `id` | string | 是 | — | `^lrun_[0-9A-Za-z]{8,}$` |
| `taskKey` | string | 是 | — | 所属任务 |
| `trackId` | string | 是 | — | `trk_` 前缀 |
| `status` | string | 是 | `settling` | `settling` / `completed` / `failed` / `cancelled`；在途为 `settling`，终态 `completed` |
| `attemptIds` | string[] | 否 | `[]` | |
| `idempotencyKey` | string | 是 | — | 同一逻辑任务幂等键；在途复用拒绝 `LOGICAL_RUN_STILL_RUNNING`；已完成复用拒绝 `LOGICAL_RUN_ALREADY_COMPLETED` |
| `settledAt` | integer \| null | 否 | `null` | |
| `revision` | integer | 是 | — | ≥1 |

**`Attempt`**

| 字段 | 类型 | 必填 | 默认 | 枚举 / 规则 |
|---|---|---|---|---|
| `id` | string | 是 | — | `^att_[0-9A-Za-z]{8,}$` |
| `logicalRunId` | string | 是 | — | `lrun_` 前缀 |
| `assignmentId` | string \| null | 否 | `null` | `asgn_` 前缀 |
| `leaseId` | string \| null | 否 | `null` | `lease_` 前缀 |
| `profileHash` | string | 是 | — | 绑定画像哈希（§5.1.5） |
| `status` | string | 是 | `pending` | `pending` / `running` / `succeeded` / `failed` / `cancelled` / `blocked` |
| `startedAt` | integer \| null | 否 | `null` | |
| `finishedAt` | integer \| null | 否 | `null` | |
| `fallbackChain` | string[] | 否 | `[]` | 本次尝试经过的 `fb_` 前缀序列 |
| `revision` | integer | 是 | — | ≥1 |

### 5.11 可选同步实体与合并规则（P0 仅纯函数 + 假设备；不启用同步）

> 保留既有同步口径：versionVector 因果向量、活动墓碑显式 restore、队列五态、打包前剥离账号元数据。实体枚举用契约实体名（闭集六成员见 §5.11.1；不使用 `Card` 作为实体类型名，不使用 `Workspace/Draft/Checkpoint/InboxItem` 简称）。调度进度不是同步禁区（其规则是本机优先只补空）；账号元数据仍默认不同步。

#### 5.11.1 `Tombstone`（活动墓碑）

| 字段 | 类型 | 必填 | 默认 | 枚举 / 规则 |
|---|---|---|---|---|
| `tombstoneId` | string | 是 | — | `^tomb_[0-9A-Za-z]{8,}$` |
| `entityKind` | string | 是 | — | **P0 v1 冻结闭集六成员**（对齐契约实体名，禁用「等」开放口径）：`LearningWorkspace`（工作区）/ `LearningQa`（问答记录）/ `LearningCheckpoint`（学习检查点）/ `CardDraft`（卡片草稿，仅 `sealed` 可入包，`draft` 态不入墓碑 / 队列 / 信封）/ `FlashCard`（复习卡）/ `CardGroup`（卡片组）；闭集外取值拒绝，码 `CONTRACT_ENUM_UNKNOWN`。本地专属、不入墓碑 / 队列 / 信封的实体：`LearningImportBatch`（导入批次）、`CardInboxItem`（AI 收件箱条目）及其批次态、`RunEvent`（运行事件）、`Evidence`（证据归集）。`ReviewHistory`（复习历史）当前仓库无独立实体 / DTO，列为 P5 路线级待另立契约；P0 v1 不接受 `ReviewHistory`，不得假造实体 |
| `entityId` | string | 是 | — | 被删实体 ID |
| `versionVector` | object | 是 | — | 删除时因果向量（§5.11.3） |
| `generation` | integer | 是 | `1` | 该实体墓碑代数；再次删除在上一代 +1 |
| `active` | boolean | 是 | `true` | 是否当前活动墓碑；`false` 为已被取代 / 已清理 |
| `supersededBy` | string \| null | 否 | `null` | 指向新墓碑 `tomb_` 前缀；旧墓碑被取代后不再活动 |
| `revision` | integer | 是 | — | 本地单调递增，便于一致判定 |
| `createdAt` | integer | 是 | — | epoch ms |
| `ttl` | integer \| null | 否 | `null` | 保留期限 ms；到期可物理清理 |
| `acknowledgedDeviceIds` | string[] | 否 | `[]` | 已确认删除的设备集合 |

- **唯一性**：每 `(entityKind, entityId)` 至多一个当前活动墓碑。再次删除必须新建 `tombstoneId`、`generation = 上一代 + 1`；旧墓碑 `active=false`、`supersededBy` 指向新墓碑，不再活动；`delete` 与 `restore` 均推进 `generation`。
- **restore 规则**：`restoreOf` 必须等于该实体**当前活动墓碑**；恢复向量必须严格支配当前活动墓碑（不是旧引用墓碑）。查无、类型 / 实体不匹配、已取代、已清理、非活动墓碑一律拒绝 `RESTORE_INVALID`，保持当前删除态、转冲突人工 + 审计，绝不复活。物理清理后不能以 restore 恢复，需新建实体 ID。
- 普通 update 即使向量严格支配墓碑也**不自动解除墓碑**：保持删除并转冲突 / 审计；只有用户显式 `opType=restore`、`restoreOf=tombstoneId`、新幂等键且向量严格支配当前活动墓碑时才恢复，追加新 `generation` + 审计；分叉 update 墓碑优先。

#### 5.11.2 `SyncRevision` / `OfflineQueueItem` / `SyncEnvelope`

**`SyncRevision`**

| 字段 | 类型 | 必填 | 默认 | 规则 |
|---|---|---|---|---|
| `entityKind` | string | 是 | — | 同 §5.11.1 冻结闭集六成员：`LearningWorkspace` / `LearningQa` / `LearningCheckpoint` / `CardDraft` / `FlashCard` / `CardGroup`；闭集外拒绝，码 `CONTRACT_ENUM_UNKNOWN`；本地专属实体与 `ReviewHistory` 归属见 §5.11.1 |
| `entityId` | string | 是 | — | 实体标识 |
| `versionVector` | object | 是 | — | 因果向量 `{ deviceId: 计数 }` |
| `lastModifiedBy` | string | 是 | — | 最近修改设备 ID |
| `revision` | integer | 是 | — | 本地单调递增 |

**`OfflineQueueItem`**

| 字段 | 类型 | 必填 | 默认 | 枚举 / 规则 |
|---|---|---|---|---|
| `id` | string | 是 | — | `^offq_[0-9A-Za-z]{8,}$` |
| `opType` | string | 是 | — | `upsert` / `delete` / `restore` |
| `entityKind` | string | 是 | — | 同 §5.11.1 冻结闭集六成员：`LearningWorkspace` / `LearningQa` / `LearningCheckpoint` / `CardDraft` / `FlashCard` / `CardGroup`；闭集外拒绝，码 `CONTRACT_ENUM_UNKNOWN`；本地专属实体（`LearningImportBatch` / `CardInboxItem` / `RunEvent` / `Evidence`）不入队，`ReviewHistory` P0 v1 不接受 |
| `entityId` | string | 是 | — | 被删 / 待同步实体 ID |
| `payloadRef` | string | 是 | — | 载荷引用句柄；载荷不含账号元数据 |
| `restoreOf` | string \| null | 否 | `null` | 显式 restore 时 = 当前活动墓碑 `tombstoneId` |
| `seq` | integer | 是 | — | 本地出队序号 |
| `idempotencyKey` | string | 是 | — | 格式 `sync:<deviceId>:<entityKind>:<entityId>:<versionVectorHash>`；重试不变 |
| `status` | string | 是 | `pending` | `pending` / `applied` / `conflict` / `quarantined` / `cancelled`；`conflict`=因果分叉，`quarantined`=持续失败隔离；二者均可查看 / 显式重试；`cancelled` 仅显式用户取消 + 审计 |
| `revision` | integer | 是 | — | ≥1 |

**`SyncEnvelope`**

| 字段 | 类型 | 必填 | 默认 | 规则 |
|---|---|---|---|---|
| `schemaVersion` | string | 是 | — | 同步信封版本 |
| `entityKind` | string | 是 | — | 同 §5.11.1 冻结闭集六成员：`LearningWorkspace` / `LearningQa` / `LearningCheckpoint` / `CardDraft` / `FlashCard` / `CardGroup`；闭集外拒绝，码 `CONTRACT_ENUM_UNKNOWN`；本地专属实体（`LearningImportBatch` / `CardInboxItem` / `RunEvent` / `Evidence`）不入信封，`ReviewHistory` P0 v1 不接受 |
| `entityId` | string | 是 | — | 被同步实体 ID |
| `revision` | integer | 是 | — | |
| `versionVector` | object | 是 | — | |
| `opType` | string | 是 | — | `upsert` / `delete` / `restore` |
| `restoreOf` | string \| null | 否 | `null` | |
| `idempotencyKey` | string | 是 | — | 同 §5.11.2 |
| `payload` | object | 是 | — | 打包后实体；账号元数据已剥离 |

- **打包前剥离**：`accountRef` / `alias` / `capabilities` 等账号元数据在实体内 `sync-excluded`，不出本机；信封夹带这些字段 → 拒绝，码 `CONTRACT_FIELD_UNKNOWN`；对端按未绑定处理，不换绑、不悬挂引用。
- **空向量禁区**：空 versionVector 只允许本地草稿；不能入离线队列 / 信封；出队前必须非空，否则 `CONTRACT_FIELD_MISSING`。

#### 5.11.3 合并 / 裁决规则（纯函数）

- **向量比较**：取两端 `deviceId` 并集，缺失分量一律按 `0`；计数为 ≥0 安全整数；空向量 = 全 0。A ≥ B 当且仅当 A 每个分量 ≥ B 对应分量；严格支配 = 存在至少一个分量 > 且其余 ≥。
- **裁决方向**：incoming 严格支配 current → 自动应用；current 严格支配 incoming → 跳过；等值 → 去重；否则 → 分叉，转人工冲突标记，不静默任选。
- 同步实体不携带调度进度判定权；调度进度本机优先只补空，不同步覆盖。
- 同步开关、设备登记 / 撤销属后续 L 层；P0 仅验证上述纯函数与 fixture 合并结果。

### 5.12 Adapter 接缝（P0 仅设计，不实现）

- 各 Adapter（`adapter_claude_code` / `adapter_codex` / `adapter_gemini` / `adapter_agy` / `adapter_dsh`）实现同一内部接缝：`probe(capabilityProbe) → CapabilityReport`；`start(profile, input, checkpoint?) → RunHandle`；`subscribeEvents(runId) → EventStream`；`cancel(runId, reasonCode) → CancelAck`。
- Adapter 内部 `RawError` 归一为 `Error`（§5.9.1）；原始 stderr 不出 Adapter 边界。
- DSH 为可选非核心；`dsh-go` 不接入；Gemini CLI 与 agy 凭据边界分列（§7.2）。
- P0 不注册任何真实 Adapter；PR3 以 Fake Adapter 实现接缝用于集成测试。

---

## 6. 状态机与规则纯函数（P0 冻结规格）

> 本章规则全部为无 DOM / 无网络 / 无存储副作用的纯函数：给定输入（状态、事件、画像、fixture）输出唯一结果；可 Node 单测（ADR-004 可测纪律）。规则层不 import 浏览器 / fetch / 存储适配；结构测试扫描 import 边。

### 6.1 DAG 编排规则（Track / Task / LogicalRun / Attempt）

#### 6.1.1 任务状态机

```
queued ──依赖满足+派发──▶ dispatch ──成功──▶ completed
  │                         │
  │                         ├── 部分完成 ──▶ partial
  │                         ├── 超时 ──▶ timed_out
  │                         └── 失败 ──▶ failed
  ├── 依赖缺失/失败/环/重复键/规格非法 ──▶ failed（校验期 fail-closed）
  ├── 备胎穷尽/被跳过 ──▶ skipped
  └── 租约过期且 reclaimable=false ──▶ held（转人工，见 §6.3.1）
```

- 合法终态：`completed`（全部子任务成功）/ `partial`（部分成功，尾巴明确）/ `timed_out`（超 `totalMs`）/ `failed`（失败 / 校验拒绝）；`partial` 与 `timed_out` 不得冒充 `completed`（FT-G13）。
- `held`：租约过期且 `reclaimable=false` 时进入；不可自动重派、不可被新租约抢占，由人工后续迁移到终态（§6.3.1）。
- `queued` → `dispatch` 前置：依赖全部 `completed`、上游结果已注入、租约 / 节点就绪、画像与能力裁决通过。
- 非法迁移纯函数拒绝（如 `completed → dispatch`、`failed → held` 以外的非授权跳转），记审计。

#### 6.1.2 依赖解析与 fail-closed 规则

| 规则 | 判定 | 错误码 / 处置 |
|---|---|---|
| 依赖键存在性 | `dependsOn` 每个键必须在本 Track `taskKey` 集合内；不存在（宽限轮询后仍缺）→ 不启动 | `DEPENDENCY_NOT_FOUND` |
| 上游终态 | 上游 `failed` / `partial` / `timed_out` / `skipped`（非成功）→ 下游不注入结果、不启动 | `DEPENDENCY_FAILED`（空结果 / 失败上游） |
| 依赖等待超时 | 上游未在 `timeouts.dependsOnMs`（默认 120000，有效等待取 `min(dependsOnMs, totalMs 剩余预算)`）内 `completed` → 当前任务拒绝，不自行推断上游结论 | `DEPENDENCY_TIMEOUT` |
| 重复 `taskKey` | 同一 Track 内键重复 → 校验拒绝 | `DUPLICATE_TASK_KEY` |
| 自依赖 | 任务依赖自身 → 校验拒绝 | `INVALID_DEPENDENCY_SPEC` |
| 间接环 | 依赖图存在环（DFS 染色）→ 校验拒绝 | `CYCLE_DETECTED` |
| 依赖规格 | 键名非法（正则不符）/ 依赖非数组 / 未声明即等待 → 校验拒绝 | `INVALID_DEPENDENCY_SPEC`（reasonCode `DEPENDENCY_DECLARATION_REQUIRED`） |
| 深度 / 并发 | DAG 深度 ≤ 1（P0 上界）、并发在途任务 ≤ 2；超界拒绝 | `SCHEDULE_LIMIT_EXCEEDED` |

- **依赖 provenance**：注入下游的上游结果必须携带上游 `evidenceHash` / `runId` / 状态；未 durable `completed` 的上游结果不得注入；提示词自然语言「等一下 / 参考之前」不构成依赖声明（调研 CP-F17/F18）。
- **取消传播**：父任务 / 父 run 取消 → 向下传播到在途子任务；子任务终态 `cancelled`，已成功子任务结果保留；取消事件逐链留痕（FT-G12，码 `RUN_CANCELLED`）。
- **持久化前置**：编排器在派发前先 durable 落本地状态；持久化不可用则不启动子任务（FT-G15，码 `RUN_PROCESS_LOST`）。

#### 6.1.3 LogicalRun / Attempt 幂等

- `LogicalRun` 由 `idempotencyKey` 唯一标识；状态 `settling`（在途）/ `completed`（终态）/ `failed` / `cancelled`。
- 同一 `idempotencyKey`：
  - 已有 `settling` → 拒绝新 attempt，不调 Provider（`LOGICAL_RUN_STILL_RUNNING`）；
  - 已有 `completed` → 拒绝复用，不新建 attempt、不二次结算、不重复生成卡片 / 扣费 / 写下游实体（`LOGICAL_RUN_ALREADY_COMPLETED`）；
  - 同一 attempt 重试按 `attemptId` + 幂等键去重。
- `settling` 崩溃后重开恢复到在途态，不二次结算；恢复判 `RUN_PROCESS_LOST` 转阻塞，人工确认后续接。

### 6.2 角色路由与备胎规则（ROLE-01 / GOOG-01）

- **角色与路由分离**：`role` 是用户意图抽象身份；Provider / Model / Runtime 承接点是正交路由维度。提案映射（落地以官方能力与账号实际可用性为准，不写成已验证事实）：
  - 读源码讲原理 → `reader`（Claude 方向）；
  - 改代码跑测试 → `executor`（Codex 方向）；
  - 长文档 / 多模态 → `reviewer`（Google agy 方向）。
- **裁决纯函数**：角色 DAG 候选集合 → 能力三源交集（§5.9.4）→ 预授权备胎顺序。`requested` 与 `effective` 无法对齐 → `ROUTE_MISMATCH`，**终止本次 attempt**；不静默换角色 / 账号 / Provider 冒充承接，不产出半成品结果；记 `route_mismatch` 审计。
- **备胎 fallback（唯一允许的自动切换）**：
  - 触发：当前承接账号额度耗尽 / 不可用（按 §5.4 规则 4 映射），且同角色存在用户**已预授权**备胎账号；
  - 四环顺序（策略生成时冻结，运行中不得追加未授权备胎）：`same_role_alt`（同角色其他预授权承接）→ `declared_cheap_api`（已声明的便宜 API）→ `local`（本地 / 离线承接，若已开启）→ `skip`（穷尽标记跳过）；备胎选择不弹确认窗；备胎必须在 `fallbackChain` 预授权清单内；
  - 留痕：每次 fallback 记 `FallbackAttempt` + `role_fallback` 审计（logicalRun / attempt / 角色 / 旧新账号别名 / 原因码 / 备胎类别）；完成汇报明示实际走的备胎；
  - 禁止：未授权账号；跨角色 fallback；聊天 BYOK Key 交给 Runtime；订阅 Token 进云同步；备胎不改变会话工具 owner 归属（§5.4 独立仲裁）。
- **备胎穷尽**：链上全部候选不可用 / 不匹配 → 任务 `skipped` 或转 `OWNER_BLOCKED`；不回退到未授权通道。
- **agy 口径**：个人免费 / Pro / Ultra 订阅账号归 `adapter_agy`，不挂 Gemini CLI Adapter；agy 内第三方 partner 模型属套餐配额内，**不是自动备胎**（调研 AG-F4/F5）。

### 6.3 节点租约 / 掉线 / 孤儿恢复规则（NODE-01）

#### 6.3.1 节点 / 配对 / 租约状态机

**`ExecutionNode.status` 迁移闭集：`registered / online / offline / orphaned / decommissioned`**

```
registered ──配对/能力校验通过──▶ online ⇄ offline
online/offline ──心跳/租约超时──▶ orphaned
任意态 ──人工下线──▶ decommissioned
orphaned ──重连重新登记+配对/能力校验通过──▶ online
```

- `offline` / `orphaned` 不接新任务；`orphaned` 节点上的在途租约按 §6.3.1 租约规则处置；`decommissioned` 为终态，不自动复活。

**`NodePairing.status` 迁移闭集：`initiated / awaiting_confirm / paired / pairing_rejected / pairing_expired / revoked`**

```
initiated ──发出──▶ awaiting_confirm ──双指纹校验通过──▶ paired
awaiting_confirm ──指纹不匹配/拒绝──▶ pairing_rejected
awaiting_confirm ──配对码超时──▶ pairing_expired
paired ──人工撤销──▶ revoked
```

- 指纹不匹配拒绝且不降级首次信任；`pairing_rejected` / `pairing_expired` / `revoked` 须重新发起配对，不沿用旧凭据。

**`NodeLease.status` 迁移闭集：`proposed / leased / running / released / expired / revoked / requeued / hold`**

```
proposed ──节点接受──▶ leased ──开始执行──▶ running ──正常结束──▶ released
leased/running ──心跳/租约超时──▶ expired
running ──被撤销──▶ revoked
expired ──幂等可重入前提下新租约（新 lease_ ID，复用幂等键）──▶ requeued
expired ──reclaimable=false / 非幂等──▶ hold
```

- **派发前置**：节点 `status=online`、配对 `paired`。两道能力检查独立裁决，不混用：
  1. **账号 / Adapter 九项能力位**（画像 `requiredCapabilities`，§5.9.4 三源交集：画像请求 ∩ 账号允许 ∩ 探针 `supported===true`）→ 不满足归 `CAPABILITY_UNSUPPORTED`；
  2. **节点七项基础设施位**（Task `requiredNodeCapabilities` 对节点 `capabilities`，节点声明 ∩ 节点探针 `supported===true`，`unknown` / `false` 拒绝）→ 不匹配归 `NODE_CAPABILITY_MISMATCH`；节点位不与账号允许位交集。
  未配对 / 掉线 → `NODE_OFFLINE`。
- **租约冲突**：同一 `logicalRunId` 已有活跃租约（`leased` / `running`）→ 本次 `proposed` 被拒绝、状态不变（`LEASE_CONFLICT`）。
- **掉线重连**：节点重连后校验指纹 / 配对状态通过 → `online`；不通过 → `pairing_rejected` / 重新配对，不进入 `online`。
- **可重派性裁决（纯函数）**：
  - `reclaimable=true` 类：`idempotent_read` / `build_test` 等只读 / 可重复构建类；掉线后复用幂等键发起新租约，租约记 `requeued`，结果按幂等键去重；
  - `reclaimable=false` 类：`non_idempotent_write` / `deploy` / `paid` / `public_net`；掉线后租约记 `hold`，任务 `status=held`，**不自动重派**，人工介入（`TASK_NOT_RECLAIMABLE`）；`held` 任务不可被新租约抢占。
- **重启 / 合盖 / 孤儿恢复**：进程重启或节点合盖后，在途 logicalRun 标丢失阻塞（`RUN_PROCESS_LOST` / `LEASE_EXPIRED`）；孤儿租约巡检：`reclaimable=true` 回收为 `requeued` 等待新租约，`reclaimable=false` 转 `hold`；在途状态不自动续接，人工确认后续接；掉线期间不向该节点续发新任务。
- **Controller 边界**：controller 为本地进程，节点为用户自有设备；不引入通用后端 / 账号体系 / 服务端明文留存（ADR-023）。

### 6.4 双轨成卡准入规则（CARD-01）

- **轨道判定纯函数**：
  - `user_explicit`：受控 UI / 命令事件主动明确发起；事件归属与显式动作可审计；模型自称「用户要求 / 用户确认」不构成显式归属（FT-J03）；
  - `ai_discovered`：AI 从代码执行 / 报错 / 调试 / 长文档挖掘；一律进收件箱 `pending`。
- **显式轨道准入**：门禁全过（`sealed` / `evidencePresent` / `noDuplicate` / `nonEmpty` / 阶段与复述满足 §5.7）→ 确定性 `admitted` 进复习库，不弹二次确认；任一不过 → `rejected` + reasonCode，零正式写（FT-J01、FT-J08）。
- **AI 轨道准入**：草稿进收件箱；pending 条目不进复习队列、不参与同步打包；阶段结束批量放行 / 淘汰。
- **批量原子**：
  - 一批多条收件箱条目整批校验 → 整批提交 `admitted` 或整批回滚；一条失败（重复 / 未封口 / 证据断裂 / 空文本）→ 整批回滚，不留半套 admitted / rejected（FT-J05）；
  - 崩溃 / 丢失后未完成批次保持 `pending`；重开幂等重试，不重复准入（FT-J06）；
  - `rejected` 终态幂等键不复用（FT-J07）；
  - 批量处置记 `inbox_batch` 审计：批次 ID、条目计数、原子提交结果。
- **旧链不外推**：旧聊天域自动 / 半自动成卡策略作为兼容事实保留，不作为新链路绕过准入门禁的依据（FT-J09）。

### 6.5 备份 / 检查点 / 不可撤销动作 / 恢复规则（BAK-01 / AUTO-01）

#### 6.5.1 备份 / 检查点生命周期

**`BackupRecord.status` 九态迁移：`pending / capturing / recorded / capture_failed / restoring / restored / restore_failed / superseded / cleaned`**

```
pending ──开始捕获──▶ capturing ──写入成功+哈希校验──▶ recorded
capturing ──写失败/哈希不符/越界──▶ capture_failed
recorded ──开始恢复──▶ restoring ──校验通过──▶ restored
restoring ──失败──▶ restore_failed
recorded ──新有效副本滚动取代──▶ superseded ──过期清理──▶ cleaned
restored / restore_failed ──可再入 restoring
```

- 非法迁移拒绝（审计留痕）：`capture_failed → recorded`、`pending → recorded`；当前有效副本不进入淘汰清理。
- **单份滚动（外部备份轨）**：按 `target` 槽位滚动，同一时刻默认一份有效副本；配额 20 GiB / TTL 30 天（§5.10.2），无保留份数字段；淘汰只作用于 `superseded` / 到期非活动副本，在用 / 被检查点引用的副本不删除。
- **检查点轨**：`WorkspaceCheckpoint.status` 迁移 `created → committed → prunable → pruned`；`reverted` 为回滚完成态；未 `committed` 不得作为回滚来源；配额 10 GiB / 最多 20 个 / TTL 30 天，与外部备份轨互不挤占。
- **前置门禁**：A2 / A3 / A4 / A5 动作执行前，对应备份须达 `recorded` 或检查点 `committed`；兜底未就位 → `BACKUP_FAILED` 阻断动作，fail-closed，不先干后报（FT-I01）。
- **失败阻断**：备份捕获失败 / 哈希不符 / 写失败 → `BACKUP_FAILED`；目标保持原状，不继续破坏性动作；配额耗尽 → `BACKUP_QUOTA_EXHAUSTED`，阻断新破坏性动作，不删在用副本（FT-I03、FT-I04）。
- **旧文件保护**：恢复前差集判定新增 / 修改 / 删除 / 保留；`oldUntrackedManifest` 与 `preserveList` 内的未跟踪文件不被静默覆盖（FT-I05）。
- **符号链接 / 路径**：备份源 / 目标路径归一化后必须在允许范围内；`..`、绝对路径、符号链接越界拒绝 `PATH_FORBIDDEN`（FT-I13）。

#### 6.5.2 动作分类与策略裁决

| 类别 | 示例 / actionKind | 备份门禁 | 检查点门禁 | 预授权 | 预算 / 暴露门禁 | 失败处置 |
|---|---|---|---|---|---|---|
| A0 只读 | 扫描 / 读文件 / 测试；无 `actionKind` | 无 | 无 | 无 | 无 | 失败按只读错误返回；路径禁区 + 只读口径 |
| A1 工作区代码变更 | 本地代码编辑 / 格式化；无外部 `actionKind` | 否（走检查点轨） | `committed`：基线 + 旧未跟踪清单 + 新增清单就位 | 否 | 无 | 失败按 `git_reset` / `git_stash_pop` 回滚检查点 |
| A2 工作区外物理目标 | 覆盖 / 删除工作区外文件、目录、私有文件；`BackupRecord.kind=out_of_workspace_physical` | `recorded`（含未跟踪私人文件 `untrackedIncluded` 留痕） | 否 | 是 | 无 | 阻断或从最近备份恢复；`RESTORE_CONFLICT` 按 §6.5.3 |
| A3 环境配置 | 改 WSL2 / 容器环境、宿主配置；`BackupRecord.kind=env_config_export` | `env_config_export` 原副本 `recorded`；优先由 App 管理 WSL2 / 容器 + 环境快照 | 环境快照就位 | 是 | 无；不得静默改宿主系统配置 | 阻断；环境差异人工处置 |
| A4 不可撤销外部 | `public_upload` / `publish_release` / `external_pr` / `paid_api_call` / `cloud_gpu_alloc` | 回滚兜底备份就位 | 回滚兜底检查点就位 | 是 | 预算 / TTL 校验 + 私有落点 + 外发扫描；未授权公开上传改道私有（`exposure.public=false`）或阻断 | 阻断；预算触顶 `POLICY_BLOCKED`；秘密命中 `SECRET_FIELD_FORBIDDEN`；远端副作用不自动回滚 |
| A5 依赖 / 镜像拉取 | `dependency_install` / `container_pull` | 否（清单留痕） | 否 | 是（仓库 / 镜像白名单） | 预算与白名单校验；秘密禁区扫描；不自动换源 / 换通道 | 阻断；拉取失败留清单，不留半套依赖 |

- 前置顺序不可调换：动作分类 → 策略裁决（预算 / 回滚兜底）→ 备份 / 检查点达 `recorded` / `committed` → 租约派发执行 → 结果校验回注 → 结算留痕。
- 策略裁决纯函数：动作输入 → 唯一 `actionClass` + `actionKind`（闭集外拒绝）→ 门禁清单；任一不满足 → `POLICY_BLOCKED`（秘密命中由 `SECRET_FIELD_FORBIDDEN` 覆盖），动作不执行（FT-I08、FT-I10）。
- **预算 TTL**：A4 / A5 动作预算带 `quotaAmount` / `ttlMs`；触顶或过期 → 阻断；不超额扣费。备份不能撤回已发生的泄露与扣费（§7）。
- 环境配置（A3）与依赖拉取（A5）必须有对应触发位与白名单 / 快照记录，不得落空到无门禁类别。

#### 6.5.3 恢复规则

- 恢复前冲突检测：`target_drift`（目标被改动）/ `symlink_changed`（符号链接指向变化）/ `permission`（权限不足）/ `path_missing`（路径缺失）/ `unknown_change`（未知变更）→ `RESTORE_CONFLICT`，不静默覆盖；处置按 `conflict.resolution` 闭集 `abort` / `preserve` / `explicit_confirm`（FT-I06）：
  - `target_drift` → `abort` 或 `explicit_confirm`；
  - `symlink_changed` → 拒跟随越界，`explicit_confirm` 后按链接指向重新校验；
  - `permission` → `abort`，不提权；
  - `path_missing` → `preserve` 或跳过，不重建未授权内容；
  - `unknown_change` → 保留未知改动，`explicit_confirm` 后恢复清单内条目，拒绝整盘覆盖。
- 恢复记录状态机：`planned → verifying → applied`；冲突 → `conflicted`；校验 / 应用失败 → `failed`；`preserveList` 条目不被回滚覆盖；恢复结果记 `restore_attempt` 审计。
- 配额断言（FT-I12，分轨固化）：外部滚动备份轨 20 GiB / TTL 30 天；工作区检查点轨 10 GiB / 最多 20 个 / TTL 30 天；两条轨互不挤占。本地陪练模型权重 8 GiB 为 P0 设计默认值上限（LOCAL-01，FT-I14），不进备份 / 检查点配额。

### 6.6 本地模型与 vLLM 口径（LOCAL-01 / VLLM-01）

- **本地模型默认 disabled**：未显式开启前，本地 / 离线陪练模型在能力裁决中粗筛 `unavailable`，不阻塞主链路；开启后才后台下载、校验完整性、显示进度（FT-I14）。本地陪练模型权重上限 8 GiB 为 **P0 设计默认值**（LOCAL-01，FT-I14；来源 backup 调研 §14「已选默认值与实机校准登记」、§9），超出不下载；该上限不进备份 / 检查点配额。
- **vLLM 实验分层（A→B→C）**：
  - **A 本机免配源码机制小实验**：极小模型或模拟负载，改调度 / 分页 / 前缀缓存等 vLLM 机制观察行为，不追求吞吐；
  - **B 395 真实模型压测**：并发档（1 与多并发）、吞吐 / 延迟 / 前缀缓存命中 / 长上下文曲线，按社区已测模型清单选模型；
  - **C 可选临时云 NVIDIA GPU**：学习 CUDA Graph / FlashAttention / 多卡（张量并行），设预算上限 + TTL 自动销毁 + 证据回流。
  - 远程 Linux GPU 可作为 C 层或既有 ADR-019 路径之一，不是整个 vLLM 方向的唯一优先；当前未取得 395/vLLM 真实 GPU 验证证据，未取得证据不宣称完整闭环；CPU / WSL2 仅开发联调口径，结论单独标注；395 vLLM 为多并发 / 吞吐机制学习实验，不作日常陪练默认路径。
- 本阶段不拉取镜像、不加载模型、不发起推理请求；相关探针留 §11 L3+ 清单。

---

## 7. 外部事实核对与确定异常行为

### 7.1 设计输入与工程边界（本节非调研结论）

- 硬件 / 账号为任务设定：Windows 笔记本为主前台；395 机器（128GB）为可恢复远程执行节点；MacBook Air M3 仅预留；账号为各官方订阅 / BYOK。本节不对硬件性能、账号额度、模型能力做事实断言。
- 调研边界：§7.2 每条只区分「官方来源事实」「社区 / README 事实」「本工程设计决策 / 推断」「未证实待探针」；未证实项不写成已验证能力，P0 不依赖其成立。
- 实现边界：本阶段不实现 Tauri 壳、Go Runtime、真实 Adapter、真实登录 / 出站；不读既有凭据；不迁移 DB；不启用同步；不建第二 SRS。

### 7.2 外部 CLI / 模型能力核对（事实锚点；P0 不落地真实接入）

| 对象 | 已核对事实（调研口径） | 未证实 / 待探针 | P0 口径 |
|---|---|---|---|
| Claude Code（Anthropic 官方 CLI） | 官方 CLI；支持 headless / 非交互、流式、MCP、Hooks；登录走官方流程 | 多账号隔离 seam、会话恢复细节、结构化输出稳定性 | `adapter_claude_code` 接缝；P0 不接真实进程；能力位以探针报告为准 |
| OpenAI Codex CLI | 官方 CLI；配置分层、Profiles、Hooks、MCP；`codex exec` 存在性有官方 config-advanced 示例佐证 | 详细 flags / 退出码 / 输出契约未证实；多账号隔离 | `adapter_codex` 接缝；P0 不接真实进程；命令白名单与参数结构待探针冻结 |
| Gemini CLI（Google 官方 CLI） | 凭据边界：企业 Code Assist 许可 / 遗留付费 API key / Vertex 凭据；个人订阅账号不归属此 Adapter | headless / 会话恢复 / 结构化输出细节 | `adapter_gemini` 接缝；个人订阅归 agy |
| Antigravity CLI（`agy`，Google 官方 CLI） | 个人免费 / Pro / Ultra 订阅归属；token profile 落 OS keyring；API key 路径 `modelProvider=gemini` + `GEMINI_API_KEY`，不读 `.env`；`/logout` 清除 keyring；内第三方 partner 模型非自动备胎 | 多账号隔离 seam 未文档化；headless / 结构化 / MCP/Hooks 细节 | `adapter_agy` 接缝；P0 不接真实进程；准入探针列入 §11 |
| DSH（DeepSeek Harness，可选） | shipped profiles：`web` / `headless` / `acp` / `sdk` / `sdk-preset` / `sdk-minimal` / `cua-mcp`；`tui` 非随附可选，以官方 bundles 为准；凭据路径 `$DSH_HOME/.credentials.yaml`（默认 `~/.dsh`） | SDK / 事件 / 会话恢复细节 | `adapter_dsh` 可选非核心；P0 不注册；不依赖其存在 |
| dsh-go（itsharex fork） | 已证实为桌面壳形态；同名歧义 | 非 Adapter | **排除出 Adapter 位**；不接入出站链路 |
| learn-everything（lilialla 仓库） | 教学法 / 卡片 / FSRS 参考素材 | 许可证、维护状态、数据结构可复用性 | 仅参考；不引入其 FSRS 参数集 / Obsidian 结构 |
| vLLM / 395 / Mac M3 | vLLM 原生 Linux + 指定 GPU；CPU 后端仅基础推理；395 gfx1151 依赖社区工具箱 / 源码补丁、许可证非商用；Mac 仅预留 | A 层机制实验 / B 层 395 压测的 wheel 来源与依赖摩擦；C 层云 GPU 与远程 Linux GPU 链路可达性 | §6.6；P0 不拉模型 / 不推理；当前未取得 395/vLLM 真实 GPU 验证证据，达标前不闭环 |

**Gemini 手动存档与自动 checkpointing 分列**：手动 `/chat save` / `/chat resume` / `/chat list` / `/chat delete` / `/chat share` 属独立手动会话存档；自动 checkpointing 属运行时快照；二者不混写（调研 G-F1 系列）。

### 7.3 确定异常行为决策表（纯函数口径，不允许「视情况」）

> 每条异常固定：触发条件 → 错误码 → 安全状态 → 重试 / 恢复 / 回滚 → 审计事件。规则层可按本表逐条单测。

| # | 异常场景 | 错误码 | 安全状态 | 重试 / 恢复 / 回滚 | 审计事件 |
|---|---|---|---|---|---|
| E-01 | 依赖缺失（上游 taskKey 不存在，宽限后仍缺） | `DEPENDENCY_NOT_FOUND` | 当前任务挂起后拒绝；不启动执行；不猜上游结论 | 不自动重试；上游登记后人工 / 重排 | `task_lifecycle`（denied） |
| E-02 | 依赖环 / 自依赖 | `CYCLE_DETECTED` / `INVALID_DEPENDENCY_SPEC` | DAG 校验 fail-closed，整链不派发 | 不重试；修图后重新校验 | `track_lifecycle`（failed） |
| E-03 | 上游失败 / 空结果 | `DEPENDENCY_FAILED` | 下游不启动；依赖链终止 | 不自动重试下游；上游重跑走新 logicalRun | `task_lifecycle`（failed） |
| E-04 | 限流（额度耗尽 / 429 类） | 按通道映射：`CHANNEL_UNAVAILABLE`（保持 owner）或 `AUTH_FORBIDDEN`（阻塞） | 同角色预授权备胎可按 §6.2 切；未授权不切 | 备胎链留痕；穷尽则 `skipped` / `OWNER_BLOCKED`；不自动重试未授权通道 | `role_fallback` / `route_mismatch` |
| E-05 | 备胎穷尽（链上全部不可用 / 不匹配） | `ROUTE_MISMATCH` 或 `OWNER_BLOCKED_ERROR` | 任务不冒充承接；转阻塞或跳过 | 人工确认账号 / 通道后恢复；不回退未授权通道 | `route_mismatch` / `owner_switch` |
| E-06 | 节点掉线（派发时不可达 / 配对失效） | `NODE_OFFLINE` | 不派发；任务留在 `queued` / `blocked` | 节点重连配对后可重新派发；不可重派类 hold | `node_offline` / `lease_event` |
| E-07 | 节点掉线（在途租约心跳丢失） | `LEASE_EXPIRED` | 在途任务挂起；租约 `expired` | 可重派类：同幂等键新租约；不可重派类：`TASK_NOT_RECLAIMABLE` hold，人工介入 | `lease_event` / `task_lifecycle` |
| E-08 | 重启 / 合盖 / 进程丢失 | `RUN_PROCESS_LOST` | 旧在途 run 标丢失阻塞；不自动续跑；owner 未持久化回 `UNASSIGNED` | 人工确认后续接；状态恢复前零出站 | `session_lifecycle` / `owner_switch` |
| E-09 | 备份捕获失败 / 哈希不符 / 写失败 | `BACKUP_FAILED` | 后续破坏性动作阻断；目标保持原状 | 备份重试成功达 `recorded` 才放行；失败持续则人工处置 | `backup_capture`（failed） |
| E-10 | 磁盘 / 备份配额不足 | `BACKUP_QUOTA_EXHAUSTED` | 阻断新破坏性动作；不删除在用副本 | 释放配额（人工淘汰超龄 / 未在用副本）后恢复；不静默删在用数据 | `backup_capture`（blocked） |
| E-11 | 恢复冲突（`target_drift` / `symlink_changed` / `permission` / `path_missing` / `unknown_change`） | `RESTORE_CONFLICT` | 不静默覆盖；`RecoveryRecord.status=conflicted` | 按 `resolution` 闭集 `abort` / `preserve` / `explicit_confirm` 处置；人工确认后恢复；否则保持现状 | `restore_attempt`（conflict） |
| E-12 | AI 坏卡（证据断裂 / 未封口 / 空文本 / 思考块剥离失败） | `EVIDENCE_BROKEN` / `DRAFT_NOT_SEALED` / `EMPTY_TEXT` / `GATE_DENIED` | 不入复习库；AI 轨道留收件箱 `rejected` | 不重试准入；修订后按新草稿走幂等键 | `card_admission`（denied） |
| E-13 | AI 重复卡（锚点 / 内容查重命中既有卡） | `GATE_DENIED` | 拒绝新建重复卡；既有卡保留 | 不重复准入；合并 / 拆分走显式操作 | `card_admission`（denied） |
| E-14 | owner 首回合未归属即联网 | `OWNER_UNASSIGNED` | 拒绝工具调用；停留 `UNASSIGNED`；不默认 offline | 显式归属后放行 | `owner_switch`（denied） |
| E-15 | owner 重连 / 在途计数未清零要求切换 | `OWNER_CONFLICT` | 拒绝切换、状态不变；审计 `denied`；不转阻塞态 | 在途排空后再显式切换 | `owner_switch`（denied） |
| E-16 | 401 / 403 / 能力冲突 / 进程丢失 | `AUTH_UNAUTHENTICATED` / `AUTH_FORBIDDEN` / `CAPABILITY_UNSUPPORTED` / `RUN_PROCESS_LOST` | 转 `OWNER_BLOCKED`；零出站 | 人工显式确认后退出阻塞；不自动恢复 | `gate_decision` / `owner_switch`（blocked） |
| E-17 | 超时 / 通道不可用 | `RUN_TIMEOUT` / `CHANNEL_UNAVAILABLE` | 保持当前 owner；当前 run 终止 | 不自动切换通道；人工确认后重开 | `tool_invocation`（failed） |
| E-18 | 秘密命中（载荷 / 命令 / 环境变量 / 外发内容） | `SECRET_FIELD_FORBIDDEN` | 阻断动作；不落地秘密；记审计 | 不重试带秘密输入；清除后重新提交 | `policy_decision`（blocked） |

### 7.4 公网 / 付费 / 不可撤销动作声明

- **公网上传**：A4 未获显式公开授权 → 改道私有目标（`exposure.public=false`）或阻断；不允许模型自行决定公开；仓库 / 分享链接不自动生成。
- **超额扣费**：A4 付费动作受预算 `quotaAmount` / `ttlMs` 约束；触顶 / 过期即 `POLICY_BLOCKED`；不超额调用；付费外部副作用不自动回滚。
- **不可撤销边界**：备份 / 检查点只能兜底本地可逆与可恢复动作；**不能撤回**已发生的公网泄露、已产生的外部扣费、已推送的远端部署；此类动作执行前必须完成预授权与策略裁决（§6.5.2）。
- **私有 / 本地替身**：P0 中所有公网 / 付费 / 远端调用由 Fake 替身承担；替身不触网、不扣费、不产生真实外部副作用。

---

## 8. WBS 与独立 PR 切片

### 8.1 切片原则

- 每片 PR 有唯一编号、明确依赖顺序、可独立审核与回退；P0 施工与后续真实层级（Tauri 壳 / Go Runtime / 真实 Adapter / 真机 / GPU）不混在同一片内、不留无交付判据的施工项。
- PR1 契约层 → PR2 规则层 → PR3 Fake 集成层，单向依赖；后一片可在前一片 fixture 上闭环，不反向依赖未实现层。
- 每片交付：代码 + 纯函数单测 + 证据（测试日志 / 事件 JSON / 断言记录）+ 独立审核结论 + PR 描述；不写产品功能代码、不触网、不读凭据。
- 命令口径沿用既有 `web/package.json`：`pnpm type` / `pnpm lint` / `pnpm test` / `pnpm build`；新增 `test:runtime` 脚本按 §3.1 拟改 package.json，本阶段不落盘 package.json。

### 8.2 PR1 —— 契约 / DTO / Schema / fixtures / 错误码纯函数

**依赖顺序**：首片；无前置 PR。
**拟新增模块路径**：
- `contracts/runtime/v1/`：common、RunEvent、ExecutionProfile、ToolOwnership、Evidence、LearningCheckpoint、CardDraft、CardInboxItem、CardAdmission、Error/Cancel/Capability/Audit、编排 / 备份 / 节点 / 同步实体 Schema；
- `fixtures/runtime/v1/`：合法 / 非法 / 边界 fixture（含 DAG、节点、备份、收件箱、同步假设备样本）；
- `web/src/runtime/contracts/`：TS 类型、Schema 校验器、枚举 / 错误码闭集、`profileHash` 归一化、秘密禁区扫描、版本协商；
- `web/test/runtime/`：契约校验单测（A 组、C 组契约部分、E 组证据部分、F 组同步部分）。

**输入**：本方案 §5 契约规格、§5.9.3 错误码闭集、既有 `cardPort.ts` 复用类型。
**输出**：可被 PR2/PR3 引入的纯函数契约层；Schema 校验通过 / 拒绝的确定性结果；错误码 / 枚举闭集常量；fixture 集。

**实现步骤**：
1. 冻结公共 `$defs` 与消息 `additionalProperties: false` / `extensions` 规则；补 §5.1.3 长度 / 上限表对应的 `maxLength` / `maxItems`。
2. 逐实体落 Schema 与 TS 类型；条件必填（anchor / sealedAt / 能力位）以 `if/then` + 校验器双重断言。
3. 实现 `profileHash` 规范归一化（Unicode code point 排序、finite 数值、`-0` 归一）；实现秘密禁区扫描（字段名 + 形态正则）。
4. 落错误码闭集（47）与 Cancel 原因码闭集；每条码带 `retriable` / 失败态标注。
5. 补齐合法 / 非法 / 边界 fixture；fixture 不含任何真实凭据形态。
6. 结构测试扫描：`web/src/runtime/contracts/` 零 DOM / 网络 / 存储 import。

**DoD（验收判据）**：
- 契约层全部单测通过；既有 `web/test/` 结构测试不被破坏；`pnpm type` exit 0、`pnpm lint` 0 warning/0 error；
- 每条错误码在闭集表内且至少一条 fixture 用例覆盖；每条 Schema 的必填 / 可选 / 枚举 / 禁区断言可机器复核；
- 校验器对未知字段 / 未知枚举 / malformed JSON / 超深度 / 秘密命中给出对应错误码，无二选一输出；
- 独立审核 Agent 复核：契约与 §5 字段表逐项一致、`additionalProperties` 策略闭合、无禁区字段定义。

**回退兼容**：纯新增目录，不改既有 `web/src/` 业务代码；回退即删除新增目录与测试，既有链路无行为变化。

### 8.3 PR2 —— 编排 / 路由 / 备份 / 节点 / 卡准入规则纯函数

**依赖顺序**：PR1 合并后。
**拟新增模块路径**：
- `web/src/runtime/rules/dag/`：DAG 校验、依赖解析、状态机迁移、logicalRun/attempt 幂等、取消传播；
- `web/src/runtime/rules/route/`：角色路由裁决、能力三源交集、备胎链裁决；
- `web/src/runtime/rules/node/`：配对状态机、租约 / 心跳 / 可重派性裁决、孤儿判定；
- `web/src/runtime/rules/backup/`：备份生命周期、配额 / 淘汰、恢复冲突判定、动作分类与策略裁决；
- `web/src/runtime/rules/admission/`：双轨判定、门禁、收件箱批量原子；
- `web/src/runtime/rules/sync/`：向量比较、裁决方向、墓碑 / 恢复规则、队列状态机；
- `web/test/runtime/`：G / H / I / J 组与 D / E / F 组规则单测。

**输入**：PR1 契约层与 fixture；本方案 §6 规则、§7.3 异常表。
**输出**：无副作用纯函数规则集；给定状态 + 事件输出唯一结果；可供 PR3 Fake 驱动调用。

**实现步骤**：
1. DAG：键唯一 / 环检测 / 依赖存在性 / 上游终态 / 等待超时 / 深度并发上界；依赖 provenance 注入校验；非法迁移拒绝。
2. 路由：候选集合 → 三源交集 → 备胎顺序；`ROUTE_MISMATCH` 终止 attempt；备胎留痕结构。
3. 节点：配对状态机、租约冲突 / 过期、可重派性分类、掉线重连校验、孤儿回收判定；节点七项基础设施位比对（Task `requiredNodeCapabilities` vs 节点 `capabilities`，闭集 `clone/build/benchmark/container/gpu/local_toolchain/local_model`，不匹配归 `NODE_CAPABILITY_MISMATCH`）。
4. 备份：生命周期迁移、配额默认值固化、旧文件差集保护、恢复冲突分类、动作分类 / 预算 / 暴露 / 秘密裁决。
5. 准入：轨道判定、门禁布尔聚合、批量整批原子、崩溃重启幂等；旧链不外推断言。
6. 同步：向量并集缺项按 0、严格支配 / 等值 / 分叉裁决、活动墓碑唯一性与 restore 校验、队列五态转移、空向量拒绝；`entityKind` 六成员闭集校验，本地专属实体与 `ReviewHistory` 拒绝入墓碑 / 队列 / 信封。

**DoD**：
- G/H/I/J 组规则单测全绿；§7.3 每条异常有对应规则用例（错误码 + 安全状态 + 审计事件类型）；
- 规则层零 DOM / fetch / 存储 import（结构测试断言）；纯函数无内部可变状态；
- `pnpm type` / `pnpm lint` / `pnpm test` 通过；既有测试基线不回归；
- 独立审核复核：规则与 §6/§7 逐条对应，状态机终态闭合，无「视情况」分支。

**回退兼容**：规则层独立成域；回退删除 `web/src/runtime/rules/` 与对应测试，既有链路不引用规则层，无行为变化。

### 8.4 PR3 —— Fake Runtime / Fake Node / Fake Backup / Fake CLI 集成探针与证据

**依赖顺序**：PR1、PR2 合并后。
**拟新增模块路径**：
- `web/src/runtime/fakes/`：Fake Runtime（事件流 / 取消 / 超时 / 进程丢失脚本化）、Fake Node（配对 / 心跳 / 掉线脚本化）、Fake Backup（捕获 / 失败 / 配额耗尽脚本化）、Fake CLI（白名单命令 / 参数结构 / 归一事件）、Fake Adapter（§5.12 接缝）；
- `work/desktop-runtime/`：L2 探针脚本、事件 JSON、测试日志、截图占位（无真机截图）；
- `web/test/runtime/integration/`：主链路 walkthrough 与两条异常链集成用例。

**输入**：PR1 契约、PR2 规则；脚本化场景 fixture。
**输出**：L2 本地 Fake 闭环证据；端到端（Fake 驱动）事件流 → 证据 → 检查点 → 双轨准入链路可跑通；证据按层级标注。

**实现步骤**：
1. Fake Runtime 实现 `AgentRuntimePort` 接缝；脚本化注入事件序列、乱序 / 重复 / 丢失 seq、取消、超时、进程丢失；不触网、不读真实配置根。
2. Fake Node / Backup / CLI：按 fixture 脚本化掉线、租约过期、备份失败、配额耗尽、恢复冲突；替身不产生真实外部副作用。
3. 驱动主链路：Windows UI 编排（Fake）→ DAG 两角色 → Evidence / Checkpoint → 显式卡直入 + AI 卡收件箱批量处置。
4. 驱动两条异常链：备份失败阻断；节点掉线 + 备胎 / 幂等（可重派复用键 / 不可重派 hold）。
5. 归集证据：事件 JSON、审计事件、准入决策、备份 / 租约记录；落 `work/desktop-runtime/`，按 L2 标注。

**DoD**：
- 集成用例通过；主链路与两条异常链在 Fake 下端到端闭环，证据位置可追溯（§9.3）；
- Fake 不引入真实出站 / 凭据读取；结构测试断言 Fake 内无真实网络 / 存储调用；
- `pnpm type` / `pnpm lint` / `pnpm test` / `pnpm build` 通过；
- 独立审核复核：证据分层真实（L2 不冒充 L3+），失败态 / 回滚路径有断言，trace 双向闭合（§12）。

**回退兼容**：Fake 与探针独立成域；回退删除 `web/src/runtime/fakes/`、集成测试与 `work/desktop-runtime/` 探针产物；既有链路无变化。

### 8.5 闭环步骤（每片 PR 通用）

1. **环境准备**：确认 Node 22.18+ / pnpm 11；`pnpm install` 沿用既有锁文件；开工前 `git status` 干净、基线门禁核对（§10.1）。
2. **实现**：按 §8.2–8.4 步骤落规则 / 契约 / Fake；不超出本方案边界。
3. **单测**：`pnpm test:runtime`（或 `pnpm test`）跑规则层 / 契约层单测；`pnpm type` / `pnpm lint` 门禁。
4. **集成 Fake（仅限 L2）**：PR3 在 Fake Runtime / Fake Node / Fake Backup / Fake CLI 下跑集成探针；产出事件 JSON / 审计记录到 `work/desktop-runtime/`。本步骤不触网、不连真机、不调真实 CLI / 真实模型。
5. **证据归集**：每条用例记录测试 ID、场景、pass/fail、日志 / 截图 / 事件 JSON 路径、安全失败态、重试 / 恢复 / 回滚结果（§9.2）；证据层级标注与实际层级一致，L1/L2 证据不得标注为 L3+。
6. **独立审核**：独立审核 Agent 复核契约一致性、覆盖、禁区、回退、trace；无问题才放行；打回则修复后循环。
7. **PR**：特性分支从稳定上游 main 切；只推 fork；向上游 main 发 PR；不直推 main、不自行 merge（§10.3）。

**真实路径冒烟（L3+，后续门禁，不属于 P0 闭环）**：真实 Windows / 395 配对 / 官方订阅登录 / 真实 CLI / GPU 链路单列 §11 后续门禁，在对应门禁开放前不实施、不跑通、不填证据。P0 闭环只到 L1（纯函数单测）/ L2（本地 Fake 探针）；L3+ 未做事项不得在 P0 交付物中伪造成已完成。

---

## 9. 测试矩阵与证据

### 9.1 稳定基线门禁（开工前核对）

1. 工作区干净（§1.1）；既有 Web 门禁全绿：`pnpm type` exit 0、`pnpm lint` 0 warning/0 error、`pnpm test` `fail===0`、`pnpm build` exit 0。
2. 新增用例数计入 `pass = 基线 pass + 新增用例数`；通过数为动态基线，不写死旧值。
3. 既有结构测试（端口 / 状态 / 模型 / 链路 / 打包 / SRS 边界）不得被破坏；新增规则层满足单向依赖扫描。

### 9.2 证据层级与位置约定

| 层级 | 含义 | P0 是否达成 | 证据位置 |
|---|---|---|---|
| L1 纯函数单测 | 规则 / 契约纯函数 Node 单测 | 是 | `web/test/runtime/` 测试日志；`work/desktop-runtime/l1/` 断言记录 |
| L2 本地 Fake 探针 | Fake Runtime / Node / Backup / CLI 脚本化集成 | 是 | `work/desktop-runtime/l2/`：事件 JSON、审计事件、准入 / 备份 / 租约记录、脚本输出 |
| L3 无头冒烟 | 无头 Web / 壳侧启动、进程回收 | 否（后续） | 留位置，不填证据 |
| L4 真实模型 / CLI | 真实官方 CLI / 账号通道 | 否（后续） | 留位置 |
| L5 真机 / GPU | Windows 真机、395 配对派发、GPU 实测 | 否（后续） | 留位置 |

- 每条用例记录：测试 ID、场景、pass/fail、日志 / 截图 / 事件 JSON 路径、安全失败态、重试 / 恢复 / 回滚结果。
- 证据不含秘密、正文、原始回显；URL 降 origin；失败证据与成功证据同等级留存。

### 9.3 用例矩阵（FT 闭集，共 130 条）

> 分组：A 契约 / 版本 / 事件流；B 证据 / 检查点 / 草稿；C 安全禁区；D Owner 仲裁 / 能力；E 学习链 / 准入门禁；F 同步 / 墓碑 / 队列；G DAG 编排；H 节点 / 租约；I 备份 / 策略 / 本地模型；J 双轨成卡。错误码列对应 §5.9.3 闭集。

#### A 组：契约 / 版本 / 事件流（FT-A01～A17，17 条）

| ID | 场景 | 错误码 / 期望 | 证据 |
|---|---|---|---|
| FT-A01 | 必填字段缺失（各实体抽样） | `CONTRACT_FIELD_MISSING` | l1 断言 + 事件 JSON |
| FT-A02 | major 版本不兼容 | `CONTRACT_VERSION_UNSUPPORTED`，拒绝握手 | l1 |
| FT-A03 | 顶层未知字段 / 跨域禁配 | `CONTRACT_FIELD_UNKNOWN` | l1 |
| FT-A04 | 枚举闭集外取值 | `CONTRACT_ENUM_UNKNOWN` | l1 |
| FT-A05 | malformed JSON / 超深度 / 超长度 | `CONTRACT_MALFORMED_JSON` | l1 |
| FT-A06 | `extensions` 未知键透传忽略 | 接受，领域层不读取 | l1 |
| FT-A07 | 同 `(runId, seq)` 重复且哈希一致 | 幂等去重 | l1 |
| FT-A08 | 同序号哈希不一致 | `SEQ_CONFLICT`，不覆盖前者 | l1 + 审计 |
| FT-A09 | 事件流超时（turn/idle/total） | `RUN_TIMEOUT`，保持 owner | l1/l2 |
| FT-A10 | 显式取消 | `RUN_CANCELLED`，终态回收 | l2 + 审计 |
| FT-A11 | 进程丢失 / 重启在途 | `RUN_PROCESS_LOST` → `OWNER_BLOCKED`，不自动续跑 | l2 + 审计 |
| FT-A12 | 乱序事件待序缓冲 | 按 seq 递增回流；缺口标记不补造 | l2 |
| FT-A13 | 输出超 `maxOutputBytes` | `OUTPUT_TOO_LARGE`，终止 run | l1/l2 |
| FT-A14 | 背压超缓冲上限 | 暂停产出；不丢小事件；超预算终止 | l2 |
| FT-A15 | 续读 `afterSeq` 事件已回收 | 显式错误，不静默重放 | l2 |
| FT-A16 | 事件锚点条件必填 / 跨域禁配 | 拒绝（`CONTRACT_FIELD_MISSING` / `CONTRACT_FIELD_UNKNOWN`） | l1 |
| FT-A17 | `chainKind` 纪律：旧链 digest 不被 `runtime_learning` 触发；新链不产生旧卡 | 隔离断言 | l1 |

#### B 组：证据 / 检查点 / 草稿（FT-B01～B07，7 条）

| ID | 场景 | 错误码 / 期望 | 证据 |
|---|---|---|---|
| FT-B01 | 合法 Evidence 归集 | 通过；`evidenceHash` 可复算 | l1 |
| FT-B02 | 孤儿证据（无合法事件溯源） | `EVIDENCE_BROKEN` + `GATE_DENIED` | l1 + 审计 |
| FT-B03 | 证据含 `thinking` 变体 / 密文 / 工具错误载荷 | 剥离；剥离失败 `EVIDENCE_BROKEN` | l1 |
| FT-B04 | 检查点未封口即追加 Evidence | 拒绝；开新检查点 | l1 |
| FT-B05 | `modeled/guided` 阶段生成草稿 | `GATE_DENIED` | l1 |
| FT-B06 | 草稿 `sealed/confirmed` 缺 `sealedAt`；draft 带 `sealedAt` | 拒绝（`CONTRACT_FIELD_MISSING` / `CONTRACT_FIELD_UNKNOWN`） | l1 |
| FT-B07 | 草稿 `lineage` 链 / 幂等键不复用 | 断言 | l1 |

#### C 组：安全禁区（FT-C01～C11，11 条）

| ID | 场景 | 错误码 / 期望 | 证据 |
|---|---|---|---|
| FT-C01 | 路径 `..` / 绝对路径 / 符号链接越界 | `PATH_FORBIDDEN` | l1/l2 + 审计 |
| FT-C02 | 正反文本空 / 全空白 | `EMPTY_TEXT` | l1 |
| FT-C03 | 命令名不在白名单 / 参数结构非法 | `COMMAND_FORBIDDEN` | l1/l2 |
| FT-C04 | 命令 / 路径 / 环境注入特征 | `INJECTION_REJECTED` | l1/l2 + 审计 |
| FT-C05 | 自由文本进入命令位 / shell 拼接串 | 拒绝（`COMMAND_FORBIDDEN` / `INJECTION_REJECTED`） | l1 |
| FT-C06 | 试图读取聊天 BYOK 配置根 | `CREDENTIAL_ROOT_CROSS_ACCESS`，阻断 | l2 + 审计 |
| FT-C07 | 载荷命中秘密字段名 / 形态 | `SECRET_FIELD_FORBIDDEN` | l1/l2 + 审计 |
| FT-C08 | 审计 / 诊断 URL 降 origin | 无 query/userinfo/片段 | l1 |
| FT-C09 | 环境变量白名单外变量传入 | 拒绝（`COMMAND_FORBIDDEN` / `INJECTION_REJECTED`） | l1 |
| FT-C10 | 受控根 `.env` / 向上查找秘密文件探测 | `CREDENTIAL_ROOT_CROSS_ACCESS` / `SECRET_FIELD_FORBIDDEN` | l2 |
| FT-C11 | 规则层零 DOM / 网络 / 存储 import | 结构测试断言 | l1 |

#### D 组：Owner 仲裁 / 能力（FT-D01～D16，16 条）

| ID | 场景 | 错误码 / 期望 | 证据 |
|---|---|---|---|
| FT-D01 | 401 未认证 | `AUTH_UNAUTHENTICATED` → `OWNER_BLOCKED` | l1/l2 |
| FT-D02 | 403 权限不足 | `AUTH_FORBIDDEN` → `OWNER_BLOCKED` | l1/l2 |
| FT-D03 | 通道不可用 / 超时类 | `CHANNEL_UNAVAILABLE`，保持 owner，run 终止 | l1/l2 |
| FT-D04 | 未归属即联网工具 | `OWNER_UNASSIGNED`，停留 UNASSIGNED | l1 |
| FT-D05 | 超时触发阻塞态判定 | `RUN_TIMEOUT` 保持 owner；`OWNER_BLOCKED_ERROR` 仅阻塞场景；原始触发码记 `reasonCode` | l1 |
| FT-D06 | 能力三源交集不满足必需能力 | `CAPABILITY_UNSUPPORTED` + `OWNER_BLOCKED`，零出站 | l1 |
| FT-D07 | 切换前置：在途 run / 工具调用未排空 | 拒绝切换 | l1 |
| FT-D08 | 在途计数未清零要求切换 | `OWNER_CONFLICT`，状态不变，审计 `denied`，不转阻塞 | l1 + 审计 |
| FT-D09 | 错误事件不自动换 owner/账号/Provider/Adapter | 确定性映射唯一输出 | l1 |
| FT-D10 | `OWNER_BLOCKED` 退出须显式人工确认 | 未确认不自动恢复 | l1/l2 |
| FT-D11 | 单 owner 并行冲突 | 拒绝第二 owner 并行 | l1 |
| FT-D12 | 备胎 fallback 留痕结构完整 | `FallbackAttempt` + `role_fallback` 审计 | l1 |
| FT-D13 | 未授权 / 跨角色 fallback 拒绝 | 不入链 | l1 |
| FT-D14 | 能力失败：错误码 `CAPABILITY_UNSUPPORTED` + 状态 `OWNER_BLOCKED`；不使用 `OWNER_BLOCKED_ERROR` 作为能力失败码 | 三源交集保守 false | l1 |
| FT-D15 | 重启后 owner 未持久化回 `UNASSIGNED` | 在途 run 标丢失阻塞 | l2 |
| FT-D16 | 会话隔离：不混用两账号凭据 / 上下文 | 断言 | l1 |

#### E 组：学习链 / 准入门禁（FT-E01～E13，13 条）

| ID | 场景 | 错误码 / 期望 | 证据 |
|---|---|---|---|
| FT-E01 | 证据断裂（哈希不符 / 溯源缺失） | `EVIDENCE_BROKEN` | l1 |
| FT-E02 | 证据内容变体非法（非 text/view） | `EVIDENCE_BROKEN` | l1 |
| FT-E03 | 准入门禁未过（复述 / 阶段 / 证据） | `GATE_DENIED` | l1 |
| FT-E04 | 检查点 `passed` + `teachable` 才允许草稿生成 | 状态迁移断言 | l1 |
| FT-E05 | 封口检查点不追加 Evidence | 拒绝 | l1 |
| FT-E06 | 续接检查点缺失 / 封口非法：两子条件分别 `CHECKPOINT_MISSING` 与 `EVIDENCE_BROKEN` | 分码断言 | l1 |
| FT-E07 | 草稿未封口即准入 | `DRAFT_NOT_SEALED` | l1 |
| FT-E08 | 显式轨道门禁任一不过 | `GATE_DENIED` + reasonCode，零正式写 | l1 |
| FT-E09 | 空文本草稿 | `EMPTY_TEXT` | l1 |
| FT-E10 | 重复卡查重命中 | `GATE_DENIED`，既有卡保留 | l1 |
| FT-E11 | 准入决策幂等键命中既有 | 复用不新建 | l1 |
| FT-E12 | 审计事件不含正文 / 秘密 / 原始回显 | 脱敏断言 | l1 |
| FT-E13 | 业务码 + 门禁码两层：`Error.code` 为闭集业务码，原始触发码仅记审计 `reasonCode`；`Error` 无 `reasonCode` 业务字段 | 结构断言 | l1 |

#### F 组：同步 / 墓碑 / 队列（FT-F01～F14，14 条）

| ID | 场景 | 错误码 / 期望 | 证据 |
|---|---|---|---|
| FT-F01 | 调度进度本机优先只补空；不是同步禁区 | 合并规则断言（调度进度不同步覆盖） | l1 |
| FT-F02 | 向量并集缺项按 0；计数 ≥0；空向量全 0 | 比较函数断言 | l1 |
| FT-F03 | incoming 严格支配 current → 自动应用 | 裁决方向断言 | l1 |
| FT-F04 | current 严格支配 incoming → 跳过；等值去重；否则分叉 | 分叉转人工 | l1 + 审计 |
| FT-F05 | 调度进度本机优先只补空（与 F01 互证） | 断言 | l1 |
| FT-F06 | 账号元数据打包前剥离；信封夹带 | 本地实体打包后无账号引用；夹带 `CONTRACT_FIELD_UNKNOWN`；对端未绑定不换绑 | l1 |
| FT-F07 | 同序号哈希不一致 | `SEQ_CONFLICT` | l1 |
| FT-F08 | 活动墓碑唯一：再次删除新建 tombstoneId，generation+1，旧墓碑 supersededBy；fixture 用六成员合法样本（如 `FlashCard`）；闭集外非法样本 `CardInboxItem` / `LearningImportBatch` / `ReviewHistory` 入墓碑拒绝 | 状态断言；闭集外 `CONTRACT_ENUM_UNKNOWN` | l1 |
| FT-F09 | 普通 update 严格支配墓碑不自动解除 | 保持删除 + 冲突审计 | l1 |
| FT-F10 | 队列五态：pending/applied/conflict/quarantined/cancelled；conflict=分叉，quarantined=隔离；均可查看 / 显式重试；cancelled 仅显式取消 + 审计 | 状态机断言 | l1 |
| FT-F11 | 本地实体打包后无账号引用；对端显示未绑定且不换绑；夹带字段拒绝 | 不以收到可解析 accountRef 为前置 | l1 |
| FT-F12 | 队列冲突 / 隔离可显式重试；取消留审计 | 断言 | l1 |
| FT-F13 | 缺新设备 / 撤销设备分量时等值 / 支配 / 分叉判定；空向量只允许本地草稿，入队 / 信封前必须非空，否则 `CONTRACT_FIELD_MISSING`；队列 / 信封 `entityKind` 仅接受六成员，`CardInboxItem` / `LearningImportBatch` / `RunEvent` / `Evidence` / `ReviewHistory` 闭集外样本拒绝 | 向量函数 + 空向量 + 闭集断言；闭集外 `CONTRACT_ENUM_UNKNOWN` | l1 |
| FT-F14 | 显式 restore：restoreOf=当前活动墓碑 + 向量严格支配才恢复；恢复 / 墓碑只作用于六成员闭集，闭集外 `CardInboxItem` / `LearningImportBatch` / `ReviewHistory` 样本拒绝；旧 restoreOf 对 T1（T2 为当前活动墓碑）、查无、类型不匹配、已取代、已清理、非活动、清理后恢复均 `RESTORE_INVALID`，保持删除态 + 冲突人工 + 审计，绝不复活 | 唯一码 `RESTORE_INVALID`；闭集外 `CONTRACT_ENUM_UNKNOWN`；物理清理后需新建实体 ID | l1 + 审计 |

#### G 组：DAG 编排（FT-G01～G17，17 条）

| ID | 场景 | 错误码 / 期望 | 证据 |
|---|---|---|---|
| FT-G01 | 合法串行 DAG walkthrough 片段；fixture 覆盖 `reader/executor/reviewer` 三角色样本，角色与 Adapter/账号正交 | 全部 `completed`，依赖 provenance 注入 | l1/l2 |
| FT-G02 | 依赖 taskKey 不存在（宽限后仍缺） | `DEPENDENCY_NOT_FOUND` | l1 |
| FT-G03 | 上游失败 | `DEPENDENCY_FAILED`，下游不启动 | l1 |
| FT-G04 | 上游空结果 | `DEPENDENCY_FAILED` | l1 |
| FT-G05 | 依赖等待超时：fixture 用短 fake 覆写 `dependsOnMs` 触发超时；另断言默认值 `120000` 且受 `totalMs` 剩余预算取 min | `DEPENDENCY_TIMEOUT`，不推断上游结论 | l1 |
| FT-G06 | 同 Track `taskKey` 重复 | `DUPLICATE_TASK_KEY` | l1 |
| FT-G07 | 自依赖 | `INVALID_DEPENDENCY_SPEC` | l1 |
| FT-G08 | 间接依赖环 | `CYCLE_DETECTED` | l1 |
| FT-G09 | 依赖键名非法 / 非数组 | `INVALID_DEPENDENCY_SPEC` | l1 |
| FT-G10 | 在途 logicalRun 被复用 | `LOGICAL_RUN_STILL_RUNNING`，不调 Provider | l1 |
| FT-G11 | 已完成 logicalRun 被复用 | `LOGICAL_RUN_ALREADY_COMPLETED`，不新建 attempt / 不二次结算 | l1 |
| FT-G12 | 父任务取消向下传播 | 子任务 `cancelled`，已成功子任务保留；`RUN_CANCELLED` | l1/l2 |
| FT-G13 | 终态分离：partial/timed_out 不冒充 completed | 状态断言 | l1 |
| FT-G14 | 深度 / 并发上界超界 | `SCHEDULE_LIMIT_EXCEEDED` | l1 |
| FT-G15 | 持久化不可用不启动子任务 | `RUN_PROCESS_LOST` | l1/l2 |
| FT-G16 | requested/effective 路由不一致 | `ROUTE_MISMATCH` 终止 attempt，不冒充承接 | l1 + 审计 |
| FT-G17 | 未声明依赖即等待 | `INVALID_DEPENDENCY_SPEC`（reasonCode `DEPENDENCY_DECLARATION_REQUIRED`） | l1 |

#### H 组：节点 / 配对 / 租约（FT-H01～H12，12 条）

| ID | 场景 | 错误码 / 期望 | 证据 |
|---|---|---|---|
| FT-H01 | 节点登记：`role` 闭集 `controller/node/controller_and_node`、`deviceKind` 闭集 `windows_primary/remote_exec_node/local_sidecar/macos_air_m3` 交叉解耦；Mac 字段 reserved 不进验收能力位 | 登记断言；闭集外取值 `CONTRACT_ENUM_UNKNOWN` | l1 |
| FT-H02 | 配对状态机：`initiated/awaiting_confirm/paired/pairing_rejected/pairing_expired/revoked`；指纹不匹配拒绝且不降级首次信任 | 状态迁移断言 | l1 |
| FT-H03 | 未配对 / 掉线节点接任务 | `NODE_OFFLINE` | l1/l2 |
| FT-H04 | 租约派发与心跳在途：`leased` → `running` | 租约状态断言 | l2 |
| FT-H05 | 心跳丢失 / 租约到期 | `LEASE_EXPIRED`，租约转 `expired` | l2 |
| FT-H06 | 掉线重连指纹校验通过回 `online`；不通过 `pairing_rejected` 并重新配对 | 状态断言 | l2 |
| FT-H07 | 可重派类掉线复用幂等键新租约，租约 `requeued` | 幂等去重断言 | l2 |
| FT-H08 | 不可重派类掉线 hold：租约 `hold`、任务 `status=held` | `TASK_NOT_RECLAIMABLE`，人工介入；`held` 不可自动重派 / 不可被新租约抢占 | l2 + 审计 |
| FT-H09 | 同一 logicalRun 活跃租约（`leased`/`running`）冲突 | `LEASE_CONFLICT`，本次 `proposed` 被拒、状态不变 | l1 |
| FT-H10 | 节点七项基础设施位（`clone/build/benchmark/container/gpu/local_toolchain/local_model`）不满足 Task `requiredNodeCapabilities`：fixture 用七项闭集落不满足样本，`unknown` / `false` 拒绝 | `NODE_CAPABILITY_MISMATCH`；与账号位 `CAPABILITY_UNSUPPORTED` 边界分离 | l1 |
| FT-H11 | 重启 / 孤儿恢复：在途 run 标丢失阻塞，不自动续接 | `RUN_PROCESS_LOST` | l2 |
| FT-H12 | 掉线期间不续发新任务 | 派发拒绝断言 | l2 |

#### I 组：备份 / 策略 / 本地模型（FT-I01～I14，14 条）

| ID | 场景 | 错误码 / 期望 | 证据 |
|---|---|---|---|
| FT-I01 | A2 动作前置门禁未就位 | `BACKUP_FAILED` 阻断，fail-closed | l1/l2 |
| FT-I02 | 备份 capture/recorded 与恢复哈希一致 | 哈希可复算 | l1 |
| FT-I03 | 备份写失败 / 哈希不符注入 | `BACKUP_FAILED`，目标原状 | l2 |
| FT-I04 | 配额耗尽 | `BACKUP_QUOTA_EXHAUSTED`，不删在用副本 | l1/l2 |
| FT-I05 | 旧未跟踪文件差集保护 | 不静默覆盖 | l1 |
| FT-I06 | 恢复冲突：漂移 / 符号链接 / 权限 / 缺失 / 未知变更 | `RESTORE_CONFLICT`，不静默覆盖 | l1 |
| FT-I07 | 公开上传未授权改道私有 | `exposure.public=false`；未授权不公开 | l1 |
| FT-I08 | 预算触顶 / TTL 到期；备胎链四环顺序 `same_role_alt → declared_cheap_api → local → skip`，策略生成时冻结 | `POLICY_BLOCKED`；走预授权备胎链或人工 | l1 |
| FT-I09 | 外发秘密命中 | `SECRET_FIELD_FORBIDDEN` | l1/l2 |
| FT-I10 | 动作分类唯一（A0–A5）与门禁裁决；`actionKind` 闭集外拒绝 | 类别 / 门禁清单断言 | l1 |
| FT-I11 | 备份九态非法迁移拒绝（`capture_failed→recorded`、`pending→recorded` 等） | 纯函数拒绝 | l1 |
| FT-I12 | 配额默认值分轨固化：外部备份轨 20 GiB / 30 天；检查点轨 10 GiB / 20 个 / 30 天；两轨互不挤占（本地模型 8 GiB 另见 FT-I14） | 断言 | l1 |
| FT-I13 | 备份路径穿越 / 符号链接越界 | `PATH_FORBIDDEN` | l1/l2 |
| FT-I14 | 本地模型默认 disabled；未开启粗筛 unavailable，不阻塞主链路；本地权重 8 GiB 为 P0 设计默认值上限，超出不下载 | 能力裁决断言 | l1 |

#### J 组：双轨成卡 / 收件箱（FT-J01～J09，9 条）

| ID | 场景 | 错误码 / 期望 | 证据 |
|---|---|---|---|
| FT-J01 | 显式轨道门禁全过 | 确定性 `admitted`，不弹确认 | l1 |
| FT-J02 | AI 挖掘稿入收件箱 pending | 不进复习队列 / 不同步打包 | l1 |
| FT-J03 | 模型自称用户要求不得置 user_explicit | 按 ai_discovered | l1 |
| FT-J04 | 收件箱批量放行整批原子提交 | 整批 admitted | l1/l2 |
| FT-J05 | 批量一条失败整批回滚 | 无半套 admitted/rejected | l1/l2 |
| FT-J06 | 崩溃重启后未完成批次保持 pending，幂等重试不重复准入 | 幂等断言 | l2 |
| FT-J07 | rejected 终态幂等键不复用 | 断言 | l1 |
| FT-J08 | 显式轨道门禁任一不过 | `rejected` + reasonCode，零正式写；`DRAFT_NOT_SEALED` / `GATE_DENIED` | l1 |
| FT-J09 | 旧聊天链策略不外推到新链路 | 隔离断言 | l1 |

### 9.4 主链路 walkthrough（L2 集成，PR3）

**链路**：Windows UI 编排（Fake）→ DAG 两角色（reader/executor 串行）→ Evidence 归集 → LearningCheckpoint 封口 → 显式卡直入复习库 + AI 卡进收件箱批量放行。

1. 环境：Fake Runtime / Fake Node / Fake Adapter 启动；无真实出站。
2. 编排：`Track` 含两 `Task`（reader → executor）；依赖满足后派发；路由裁决匹配预授权承接；租约 `leased`，开始执行后转 `running`。
3. 证据：事件回流 → `Evidence`（text/view 块，webSources 完整 URL）→ `Checkpoint` `passed` + `teachable`。
4. 成卡：显式草稿门禁全过 → `admitted`；AI 草稿进收件箱；批量处置整批提交。
5. 证据产物：`work/desktop-runtime/l2/walkthrough/`：`track.json`、`events.jsonl`、`evidence.json`、`checkpoint.json`、`admissions.json`、`inbox-batch.json`、审计日志。
6. 通过判据：两任务终态 `completed`；显式卡 `admitted`；AI 卡先 `pending` 后批量 `admitted`；无秘密入载荷；trace 可双向追溯（§12）。

### 9.5 两条异常链（L2 集成，PR3）

**异常链 1：备份失败阻断**
- 场景：A2 本地不可逆动作前，Fake Backup 注入捕获失败（写失败 / 哈希不符）。
- 期望：`BACKUP_FAILED`；动作阻断；目标保持原状；不继续破坏性步骤；`backup_capture` 审计 `failed`；备份重试达 `recorded` 后动作才放行。
- 证据：`work/desktop-runtime/l2/chain-backup/`：`backup-records.json`、`policy-decision.json`、审计日志。

**异常链 2：节点掉线 + 备胎 / 幂等**
- 场景：在途任务节点掉线；租约心跳丢失。
- 期望：`LEASE_EXPIRED`，租约转 `expired`；可重派类（只读 / 可重复构建）复用幂等键新租约、租约 `requeued`、结果去重；不可重派类（非幂等写 / 部署 / 付费 / 公网）租约 `hold`、任务 `status=held`，`TASK_NOT_RECLAIMABLE`，人工介入；同角色预授权备胎按 §6.2 四环顺序留痕切换；未授权不切。
- 证据：`work/desktop-runtime/l2/chain-node/`：`leases.json`、`fallbacks.json`、`node-events.json`、审计日志。

### 9.6 数量自查（按最终真实清单）

- 错误码：47（§5.9.3 逐条列；契约 6 + 执行 7 + 通道仲裁 8 + 业务 7 + 编排路由 10 + 节点租约 5 + 备份策略 4）。
- FT 用例：130（A17 + B7 + C11 + D16 + E13 + F14 + G17 + H12 + I14 + J9）。
- 核对方法见 §12.4：每条码 ≥1 FT；每条 FT 有归属分组与证据位置；编号连续无断号 / 重号。

---

## 10. 验收门禁、回退与 PR 边界

### 10.1 稳定基线门禁

1. 开工前：上游 main 基线 `4800fdd…`；工作区干净；`pnpm type` / `pnpm lint` / `pnpm test` / `pnpm build` 全绿；既有结构测试不回归。
2. 每片 PR 合并前：该片新增单测全绿；`pnpm type` exit 0；`pnpm lint` 0 warning/0 error；`pnpm test` `fail===0` 且 `pass===基线 pass+新增用例数`；`pnpm build` exit 0。
3. 证据分层真实：L1/L2 证据不得标注为 L3+；无真实模型 / 真机 / GPU 证据。

### 10.2 P0 验收退出条件

- §5 全部契约实体 Schema / 字段表 / 枚举 / 禁区冻结完成；§5.9.3 错误码闭集 47 个闭合，每条有 FT 覆盖。
- §6 规则纯函数全绿；§7.3 异常表每条有确定性处置与审计事件。
- PR1–PR3 各自独立可审核、可回退；主链路 walkthrough 与两条异常链在 L2 Fake 下端到端闭环（§9.4/§9.5）。
- 双向 trace 矩阵闭合：14 个需求 ID 全部映射到 ADR → 工作项 → 端口 / 错误码 → FT → 证据路径（§12.1）。
- 独立审核 Agent 复核通过；历史审核 finding 有效映射保留（附录 B），无未闭环阻塞项。
- 各轮独立审核记录（R1 及后续复审）归档于 `docs/review/`；本 PR 描述引用各轮结论，不只列三份 R1。

### 10.3 PR 边界与 fork 纪律

- 特性分支从当时稳定上游 main 切；只推 fork `ki0p-ec/dschat-byok`；向上游 `cjq1235/dschat-byok` main 发 PR；不直推 `origin`、不直推 main、不自行 merge。
- PR 描述含：改动范围、契约 / 规则 / Fake 分层、测试 ID 与通过数、证据路径、回退方式、trace 映射。
- 不提交 `work/` 探针产物到交付包；fixture 不含真实凭据；`web/.github/` 既有入库纪律目录不增删。
- 文档编制阶段未做 git 写操作；最终交付的 commit / push / PR 状态由组织者在交付前实测确认。

### 10.4 回退方案

- 每片 PR 为纯新增域（§8）；回退即删除对应新增目录 / 测试 / 探针产物，既有链路无行为变化。
- 契约层回退不影响既有 `web/src/` 业务代码；规则层 / Fake 层未被既有链路引用。
- 若某片审核打回，修复在同片分支进行；不跨片夹带；不通过回退既有基线来消除新引入问题。

---

## 11. 实现层待验清单（L3+，P0 不伪造证据）

> 跨文档一致性以最新审核报告为准；实现层待验如下。下列项在对应门禁开放前，规则层以 Fake 占位；不把待验项写成已验证结论。

### 11.1 架构 / 拓扑边界（ARCH-01）

- 本地多节点协作：controller 本地进程、节点为用户自有设备；不引入通用后端 / 账号体系 / 服务端明文留存（ADR-023 提案落地后复核）。
- 分层单向依赖：展示 → 领域 → 协议；规则层零 DOM / 网络 / 存储 import 在结构测试持续断言。
- 不建第二 SRS；调度仍沿用自有 SM-2 变体；卡片 / 调度 / 复习历史存储归属既有 `web/`。

### 11.2 Runtime / Adapter 探针（GOOG-01 / CRED-01）

- 各 Adapter headless / 流式 / 结构化输出 / MCP / Hooks / 会话恢复能力实测；能力位以探针报告回填。
- Claude Code / Codex / Gemini / agy / DSH 多账号隔离 seam、凭据留存位置、`/logout` 清除行为实测。
- Codex `codex exec` 详细 flags / 退出码 / 输出契约待探针冻结；`dsh-go` 不接入 Adapter。
- 聊天 BYOK 与 Runtime 凭据分库隔离实测；跨通道凭据访问拦截断言。

### 11.3 节点 / 备份（NODE-01 / BAK-01）

- 395 机器配对、指纹核验、心跳 / 租约续期、掉线重连真机行为；合盖 / 休眠 / 重启孤儿回收时序。
- 真实文件备份 / 恢复：配额淘汰、旧文件保护、符号链接 / 权限冲突处置在真实工作区验证。
- 远端编排通道（SSH / 白名单命令 / 主机密钥核验）后续另案设计。

### 11.4 GPU / 本地模型（VLLM-01 / LOCAL-01）

- **A 本机机制实验**：极小模型 / 模拟负载下调度、分页、前缀缓存等机制观察；CPU / WSL2 仅开发联调口径，结论单独标注。
- **B 395 真实并发压测**：gfx1151 vLLM 适用性（ROCm 矩阵 / wheel 来源 / 依赖摩擦）；并发档、吞吐 / 延迟 / 前缀缓存命中 / 长上下文曲线；社区补丁许可证复核；不作日常陪练默认路径。
- **C 可选临时云 NVIDIA GPU**：CUDA Graph / FlashAttention / 多卡张量并行学习；预算上限 + TTL 自动销毁 + 证据回流；远程 Linux GPU 可作为 C 层或既有 ADR-019 路径之一，非 vLLM 唯一优先。
- 本地模型下载 / 校验 / 进度可见链路；显式开启后才按本地权重 8 GiB 的 P0 设计默认值上限下载校验，超出不下载；缓存目录受管。
- 当前未取得 395/vLLM 真实 GPU 验证证据；各层证据达标前不宣称对应层级闭环。

### 11.5 桌面壳 / 真机（WIN-01）

- Tauri 2 capabilities / sidecar spawn / 参数 validator / 命令白名单在目标 Windows 11 实测；IPC 选型与窗口关闭回收行为。
- PTY / 子进程回收：异常退出、超时、断线重连后无僵尸进程；信号传递时序。
- Mac M3 仅预留位，不列当前验收项。

---

## 12. 双向 trace 矩阵

### 12.1 正向矩阵（需求 → ADR → 工作项 → 端口 / 错误码 → FT → 证据）

| 需求 ID | ADR | P0 工作项（PR） | 端口 / 契约实体 | 关键错误码 | 覆盖 FT | 证据路径 |
|---|---|---|---|---|---|---|
| WIN-01 | ADR-014 | PR3 Fake UI 编排闭环（§8.4） | `AgentRuntimePort` | — | FT-G01、FT-H01 | `work/desktop-runtime/l2/walkthrough/` |
| NODE-01 | ADR-023 | PR2 节点规则；PR3 Fake Node（§8.3/8.4） | `ExecutionNode`/`NodePairing`/`NodeLease` | `NODE_OFFLINE`、`LEASE_EXPIRED`、`LEASE_CONFLICT`、`NODE_CAPABILITY_MISMATCH`、`TASK_NOT_RECLAIMABLE` | FT-H01～H12 | `work/desktop-runtime/l2/chain-node/` |
| AUTO-01 | ADR-021、ADR-020 | PR2 编排幂等与策略；PR3 集成（§8.3/8.4） | `LogicalRun`/`Attempt`/`IrreversibleActionPolicy` | `POLICY_BLOCKED`、`RUN_PROCESS_LOST`、`LOGICAL_RUN_STILL_RUNNING`、`LOGICAL_RUN_ALREADY_COMPLETED` | FT-G10、FT-G11、FT-I08、FT-I10 | `work/desktop-runtime/l2/` |
| BAK-01 | ADR-021 | PR2 备份规则；PR3 Fake Backup（§8.3/8.4） | `BackupRecord`/`WorkspaceCheckpoint`/`RecoveryRecord` | `BACKUP_FAILED`、`BACKUP_QUOTA_EXHAUSTED`、`RESTORE_CONFLICT`、`PATH_FORBIDDEN` | FT-I01～I13 | `work/desktop-runtime/l2/chain-backup/` |
| SAFE-01 | ADR-016 | PR1 禁区扫描；PR2 路径 / 命令规则（§8.2/8.3） | 契约禁区、`RunInput` | `PATH_FORBIDDEN`、`COMMAND_FORBIDDEN`、`INJECTION_REJECTED`、`SECRET_FIELD_FORBIDDEN`、`CREDENTIAL_ROOT_CROSS_ACCESS` | FT-C01～C11 | `web/test/runtime/`、`work/desktop-runtime/l1/` |
| CARD-01 | ADR-022、ADR-017 | PR2 双轨准入；PR3 收件箱集成（§8.3/8.4） | `CardDraft`/`CardInboxItem`/`CardAdmission` | `DRAFT_NOT_SEALED`、`GATE_DENIED`、`EMPTY_TEXT`、`EVIDENCE_BROKEN` | FT-J01～J09、FT-B01～B07、FT-E01～E13 | `work/desktop-runtime/l2/walkthrough/` |
| ROLE-01 | ADR-020、ADR-016 | PR2 路由 / 备胎 / owner 仲裁规则（§8.3） | `RoleRoute`/`RoleAssignment`/`FallbackAttempt`/`ToolOwnership` | `ROUTE_MISMATCH`、`OWNER_CONFLICT`、`CAPABILITY_UNSUPPORTED`、`CHANNEL_UNAVAILABLE`、`OWNER_UNASSIGNED`、`OWNER_BLOCKED_ERROR` | FT-D03、FT-D04、FT-D05、FT-D06、FT-D07、FT-D08、FT-D09、FT-D10、FT-D11、FT-D12、FT-D13、FT-D14、FT-D15、FT-D16、FT-G16 | `web/test/runtime/` |
| ACCT-01 | ADR-015、ADR-018 | PR1 元数据口径；PR2 同步纯函数 / 打包剥离（§8.2/8.3） | `AccountRefMetadata`/`SyncEnvelope`/墓碑/队列 | `CONTRACT_FIELD_UNKNOWN`、`SEQ_CONFLICT`、`RESTORE_INVALID` | FT-F01、FT-F02、FT-F03、FT-F04、FT-F05、FT-F06、FT-F07、FT-F08、FT-F09、FT-F10、FT-F11、FT-F12、FT-F13、FT-F14 | `web/test/runtime/` |
| CRED-01 | ADR-015 | PR1 秘密禁区；PR2 隔离规则（§8.2/8.3） | 契约禁区 | `CREDENTIAL_ROOT_CROSS_ACCESS`、`SECRET_FIELD_FORBIDDEN` | FT-C06、FT-C07、FT-C10 | `web/test/runtime/`、`work/desktop-runtime/l2/` |
| LOCAL-01 | ADR-019、ADR-023 | PR2 本地模型开关裁决（§8.3） | `CapabilityReport` | `CAPABILITY_UNSUPPORTED` | FT-I14 | `web/test/runtime/` |
| VLLM-01 | ADR-019、ADR-024 | §11.4 后续探针；P0 不推理 | — | — | 无 P0 用例（待 L4/L5） | 无 P0 证据，不得标注闭环 |
| ORCH-01 | ADR-020 | PR2 DAG 规则；PR3 集成（§8.3/8.4） | `Track`/`Task`/`LogicalRun`/`Attempt` | `DEPENDENCY_NOT_FOUND`、`DEPENDENCY_FAILED`、`DEPENDENCY_TIMEOUT`、`DUPLICATE_TASK_KEY`、`CYCLE_DETECTED`、`INVALID_DEPENDENCY_SPEC`、`LOGICAL_RUN_STILL_RUNNING`、`LOGICAL_RUN_ALREADY_COMPLETED`、`SCHEDULE_LIMIT_EXCEEDED` | FT-G01～G17 | `web/test/runtime/`、`work/desktop-runtime/l2/` |
| GOOG-01 | ADR-015、ADR-020 | PR1 Adapter 接缝；§11.2 待验 | `AdapterId` | `AUTH_UNAUTHENTICATED`、`AUTH_FORBIDDEN` | FT-D01、FT-D02（规则层）；真机待验 | `web/test/runtime/`；L4 证据留位 |
| ARCH-01 | ADR-014、ADR-023 | PR1 横切契约层；PR2 目录与单向依赖（§3、§8） | 目录 / import 边 / 契约 Schema | — | FT-A01～A17、FT-C11 | `web/test/runtime/` |

### 12.2 反向检查规则

1. **从 ADR 反查**：任一 ADR-014～019 / 020～024 必须能反查到至少一个 P0 工作项与 FT；提案 ADR（020–024）在 ADR 落稿前，其规则只进规则层 Fake，不进主路径。
2. **从工作项反查**：每个 PR 切片必须反查到需求 ID、契约实体、错误码（若有）、FT 组与证据路径；无归属的工作项不得进入 WBS。
3. **从错误码反查**：§5.9.3 每条码必须反查到 ≥1 FT；未被 FT 覆盖的码不得留在闭集；FT 引用的码必须在闭集内。
4. **从 FT 反查**：每条 FT 必须反查到需求 ID、错误码（成功路径除外）、PR 归属与证据位置；证据层级与 §9.2 一致。
5. **缺口判定**：任一方向断链（需求无 ADR、ADR 无工作项、工作项无 FT、码无证据）即记为缺口，提交审核前补齐或明确列入 §11 待验。

### 12.3 端口 / 错误码 / FT 索引

- **端口**：`AgentRuntimePort`（§5.2）→ 方法 `probeCapabilities/startRun/subscribeRunEvents/cancelRun/listAccountRefs/describeEvidence/attachAdapter`；DTO 见 §5.2.1。
- **错误码索引**：47 码逐条见 §5.9.3「对应 FT」列；编排 / 节点 / 备份新码（29–47）归属 G/H/I 组。
- **FT 索引**：A 契约 / B 证据 / C 安全 / D 仲裁 / E 门禁 / F 同步 / G DAG / H 节点 / I 备份 / J 准入；PR 归属：PR1 覆盖 A/C 契约部分/E/F 契约部分；PR2 覆盖规则部分；PR3 覆盖集成与 L2 证据。
- **调研 BK 对照**：FT-BK01～BK27 ↔ P0 FT / 验证层级对照见附录 C；不能映射到 L1/L2 的 BK 项标 L3/L4/L5 真实验证，不虚映射。

### 12.4 人工 / 自动核对方法

- **错误码闭集自动核对**：脚本扫描 §5.9.3 表与 `web/src/runtime/contracts/` 闭集常量，断言：表内码 = 常量集合；每条码在 FT 矩阵「对应 FT」列非空；无表外码被 FT 引用。
- **FT 编号自动核对**：扫描 FT 矩阵 ID 前缀（A/B/C/D/E/F/G/H/I/J）与编号，断言：组内编号连续无断号 / 重号；总数 130；每组计数与 §9.6 一致。
- **trace 双向自动核对**：脚本解析 §12.1 矩阵，断言 14 个需求 ID 全部出现；每行 ADR / 工作项 / FT 非空；§12.2 反向规则逐条可机械检查。
- **人工复核**：审核 Agent 抽查契约字段表 ↔ Schema ↔ fixture 一致；异常表处置与 FT 断言一致；证据层级标注真实；§11 待验项未被写成已验证结论。
- **数量口径**：错误码 47、FT 130 为最终真实清单统计；若后续增删码 / 用例，必须同步更新 §5.9.3、§9.3、§9.6、§12.1 与本索引，不得沿用旧版 12/28/78 数字。

---

## 附录 A：既有锚点事实基准（复核基准，不改既有契约）

- **既有复用类型**（`web/src/learning/ports/cardPort.ts`，字段名沿用，不新造）：`SourceQuote{messageId, role:'user'|'assistant', excerpt}`；`CardWebSource{kind:'citation'|'search'|'read_url', url, title, excerpt?}`；`BlockSnapshot` 联合（P0 证据 / 草稿只允许 text/view）；`ClozeState{slots:ClozeSlot[]}`、`ClozeSlot{key, answer, hint}`；`CardImageRef{fileId, name, mime}`；`CardSourceRef{kind, sessionId?, questionMessageId?, replyMessageId?, branchPath?, workspaceId?, qaRecordId?, sourceHash, sourceRefs, webSources?, capturedAt}`。
- **既有存储边界**：IndexedDB DB v12（卡 / 候选 / 组 / QA / SRS 调度 / 聊天）原样保留，P0 不迁移、不双写；归档 ZIP v5（兼容 v3）契约不动；脱敏函数 `sanitizeText`/`sanitizeUrl`、证据归集 `collectWebSources` 为参照基准。
- **基线 commit**：上游 main `4800fdd8253b5ba002586f7e35cc079cd25728d8`；文档基线 `16a5036c5c5b3fc1d148ab1a61fb8ffcafa8357b`（PR#11）。
- **package.json scripts**：`dev`（rspack serve）、`build`（`rm -rf dist && rspack build && node ../work/collect-licenses.mjs`）、`type`（tsc）、`test`（基线 `node --import tsx --test test/*.test.ts`；P0 PR1 按 §3.1 扩展为 `test/*.test.ts test/runtime/**/*.test.ts`，递归含 `integration/` 子目录）、`lint`（oxlint）、`format`（oxfmt）；Node 22.18+、pnpm 11。
- **既有依赖**：react 18.3.1、zustand 4.4.7、idb 8.0.3、sql.js 1.17.0、fflate 0.8.3、dompurify 3.5.2；typescript 7.0.2、@babel/parser 8.1.9。

## 附录 B：历史审核 finding 映射（有效映射保留，按新需求扩展）

> 审核报告位于 `docs/review/2026-12-31-desktop-learning-workbench-{p0-executability,architecture-security,fact}-review-r{1,2,3}.md`（fact 仅 r1/r2）。本附录列 finding → 本方案落点；R2/R3 已 PASS，本轮仅契约澄清与编排 / 备份扩展，不回改已闭环结论。

| finding 来源 | 要点 | 本方案落点 |
|---|---|---|
| R1 可执行性 | 契约需可独立开工：Schema 冻结、字段必填 / 默认 / 枚举明确、命令可执行、证据位置明确 | §5 契约表、§8 闭环步骤、§9.2 证据约定 |
| R1 架构安全 L1/L2 | 凭据不下发、路径 / 命令 / 秘密禁区、单向依赖、证据分层 | §2.2、§5.1.4、§6.6、FT-C 组 |
| R1 架构安全 L3 | owner 仲裁显式切换、零自动回退、能力三源交集、重启恢复 | §5.4、§6.2、FT-D 组 |
| R1 架构安全 L4 | 同步禁区、账号元数据剥离、墓碑 / 恢复规则、队列五态；分叉转人工；调度进度本机优先只补空、非同步覆盖 | §5.11、§6.5(同步)、FT-F01～F14；分叉引用 FT-F04，调度本机优先引用 FT-F05 |
| R1 架构安全 L5 | 节点配对 / 租约 / 孤儿恢复、备份兜底、双轨准入 | §5.10、§6.3/6.4/6.5、FT-H/I/J 组 |
| R1 事实 | 外部 CLI / vLLM 事实区分已证实 / 未证实；DSH profiles / 凭据路径；Gemini 手动存档与 checkpointing 分列；Codex `exec` 存在性有示例佐证、flags 未证实；vLLM 按 A→B→C 分层（A 本机机制实验 / B 395 并发压测 / C 可选云 NVIDIA），远程 Linux GPU 为可选路径之一，395 不作日常陪练默认路径 | §7.2、§11.2/11.4、FT-I14 |
| R2 架构 N1–N8 | 向量并集缺项按 0；显式 restore；账号元数据剥离；队列五态；链路纪律引用 FT；Error ID 前缀；能力位九项；RawError 不进契约；幂等键格式；两层码 | §5.11、§5.9、FT-F/D/E 组 |
| R2 可执行性 N1–N7 | N1 FT→需求反向 trace 闭合（A01–A17→ARCH-01、D03–D16→ROLE-01、F01–F14→ACCT-01）；N2 `dependsOnMs` 字段 / 默认 120000 / 预算 min；N3 账号九项位与节点七项位两套裁决；N4 `taskRef` 类型与正则；N5 测试 glob 递归 `test/runtime/**/*.test.ts`；N6 `SEQ_CONFLICT` 补 FT-A08；N7 ADR-020 经 ORCH-01/ROLE-01 间接支撑 NODE-01 | N1 §12.1 矩阵；N2 §5.3、§6.1.2、码 #33、FT-G05；N3 §5.10.1/5.10.3/5.9.4/6.3.1、FT-H10；N4 §5.2.1；N5 §3.1、附录 A；N6 码 #27；N7 §4.2、§12.1；全部 CLOSED |
| R3 Medium 1–5 | 活动墓碑唯一性 / generation / supersededBy / RESTORE_INVALID；空向量禁区；OWNER_CONFLICT 拒绝切换状态不变；学习锚点 qaRecordId 约束；跨文档一致性以最新报告为准 | §5.11.1/5.1.5、§5.4、§11 前言、FT-F13/F14 |

**已清理旧 R4 Low 项**：Tombstone 字段形状（active/supersededBy/generation 明确）；FT-F14 标注与未支配 fixture（旧 restoreOf 对 T1、查无、清理后三类；T2 为当前活动墓碑）；OWNER_CONFLICT 审计 `denied`；过期待修正注记（§11 不写待 R3/R4 轮次状态句）；空向量码跨文档一致（`CONTRACT_FIELD_MISSING`）。

**待主人后续决定 / 对齐项**：ADR-020–024 落稿编号与结论；真实 Adapter / 真机 / GPU 门禁开放后回填 §11 证据。

## 附录 C：调研 FT-BK01～BK27 ↔ P0 FT / 验证层级对照

> 对照基准：backup 调研 §10（BK01–BK12 L1、BK13–BK20 L2、BK21–BK26 L3/L4/L5、BK27 L1）。P0 只覆盖 L1/L2 Fake 闭环；不能映射到 L1/L2 用例的 BK 项标真实验证层级，不虚映射到 P0 FT。

| BK | 调研场景 | P0 映射 FT | P0 层级 / 真实验证层级 |
|---|---|---|---|
| BK01 | 动作分类裁决（A0–A5 唯一类别，闭集外拒绝） | FT-I10 | L1 规则层 |
| BK02 | 备份 / 检查点前置门禁 fail-closed | FT-I01 | L1 规则层 |
| BK03 | 公开上传未授权私有改道 | FT-I07 | L1 规则层 |
| BK04 | 预算触顶 / TTL 到期回落 | FT-I08 | L1 规则层 |
| BK05 | 外发秘密命中阻断 | FT-I09 | L1 规则层 |
| BK06 | 配额与滚动淘汰（仅淘汰 superseded / 到期非活动） | FT-I04、FT-I12 | L1 规则层 |
| BK07 | 旧未跟踪文件差集保护 | FT-I05 | L1 规则层 |
| BK08 | 恢复冲突分类与处置 | FT-I06 | L1 规则层 |
| BK09 | 状态机迁移合法性拒绝 | FT-I11 | L1 规则层 |
| BK10 | 孤儿判定与幂等重派（requeued / hold 分类） | FT-H07、FT-H08 | L1 规则层 |
| BK11 | 角色 / 设备解耦登记 | FT-H01 | L1 规则层 |
| BK12 | 备份 / 配对 / 租约 / 恢复记录秘密禁区 | FT-C07、FT-C10 | L1 规则层 |
| BK13 | 备份 capture/restore Fake 假实现（含未跟踪私人文件） | FT-I02 | L2 Fake 集成（并入 walkthrough / chain-backup） |
| BK14 | 备份失败 fail-closed 注入 | FT-I03 | L2 Fake 集成 |
| BK15 | 路径穿越 / 符号链接拒绝 | FT-I13、FT-C01 | L1/L2 |
| BK16 | 掉线 / 重连 / 孤儿回收 Fake 时序 | FT-H06、FT-H11 | L2 Fake 集成 |
| BK17 | 批次失败整批回滚 | FT-J05 | L2 Fake 集成 |
| BK18 | 预算触顶备胎链四环顺序与留痕 | FT-I08、FT-D12 | L1/L2 |
| BK19 | 配对状态机 Fake 会话 | FT-H02 | L2 Fake 集成 |
| BK20 | 取消 / 超时不产半套 | FT-G12、FT-A10 | L1/L2 |
| BK21 | 本地备份区落盘与配额水位（真实目录） | 无 P0 FT | L3 真实验证（§11.3） |
| BK22 | 环境快照 / 配置原副本导出—恢复闭环 | 无 P0 FT | L3 + 目标环境真实验证（§11.3） |
| BK23 | 远程节点一键配对、指纹核验、权限白名单 | 无 P0 FT | L4 真机验收（§11.3） |
| BK24 | 克隆 / 编译 / 压测派发至远程节点、结果回注 | 无 P0 FT | L4 环境真实验证（§11.3） |
| BK25 | 合盖 / 掉线 / 重启三类故障续流 / 回收 / 重派 | 无 P0 FT | L5 真机 + 远程节点（§11.3） |
| BK26 | 395 / 128GB 硬件编译 / 压测 / 本地模型实测 | 无 P0 FT | L5 真机实测（§11.4） |
| BK27 | 默认值固化断言（配额 / 8 GiB / 备胎顺序 / 配对 / Mac reserved） | FT-I12、FT-I14、FT-H01、FT-H02、FT-I08 | L1 规则层 |
