# CodePilot 编排 / 节点模型对标调研（desktop-learning-workbench）

> **调研日期**：2026-12-31（Asia/Shanghai，UTC+8）
> **调研性质**：本轮**只写调研文档**；未编写产品 / 探针代码，未运行 CodePilot 或任何第三方仓库代码，未登录任何系统，未读取或打印任何凭据，未做任何 git 写操作（无 add / commit / push / tag / PR / 合并），未把 CodePilot 源码或资源复制进本项目。
> **本地快照记录**：用户提供的本地目录 `/tmp/codepilot-docs/` 在当前环境**不存在**（`ls: cannot access '/tmp/codepilot-docs/': No such file or directory`）。本文所有 CodePilot 事实均来自 2026-12-31 重新打开的官方公开网页 / raw 文本，**未声称读过任何本地快照**。
> **访问方法**：GitHub 公开仓库页面（`github.com/op7418/CodePilot`）与 `raw.githubusercontent.com` 只读文本；站点 `www.codepilot.sh/zh`。未使用 GitHub REST API（本轮被 403 限流，见 §15）。
> **证据分层约定**：
> - **【官方来源事实】**：可在下列 CodePilot 官方仓库文件 / 官方站点中直接读到的口径；每条附最终 URL、文件 / 锚点、访问日期。
> - **【社区实战事实】**：CodePilot 仓库文档中复盘记录的真实用户会话事故，以及其调研文档转引的上游 / 竞品参考；前者是仓库内复盘记录、本轮未复测，后者本轮未重新打开上游原文。
> - **【我们的设计推断或决策】**：基于上述事实对本工程学习轨道编排所做的推断与取舍，**不是 CodePilot 的承诺**，也不代表本工程已实施。
> - 官方原文不支持的项，一律标 **「未证实」** 或 **「未落地」**，不写成已落地能力。

---

## 0. 对标背景（本工程立场，非外部事实）

本工程规划中的桌面学习工作台：PC 端复用现有 Web UI，外层薄壳 + 独立本地 Go Learning Runtime；学习域的 Evidence / Checkpoint / Draft / Card 编排归 DeepChat/Web，Go 侧承担本地与远程编排执行（Git / worktree / PTY / CLI / WSL / Docker / SSH）。本报告对标 CodePilot 的编排节点模型（多 Runtime 子代理、DAG 依赖、持久任务调度、交接与恢复），用于界定 Go Track Orchestrator 的职责边界与待验契约。既定约束：普通 owner / Provider / 账号 / 通道不自动漂移，唯一例外为同一逻辑 Run 内用户预圈的同角色预授权 fallback（提案口径见 `docs/decisions.md` ADR-020，待 owner 审阅生效）；BYOK 凭据隔离；不可信内容按 data 处理；沙箱结论不能替代真机验证（见本工程 `docs/2026-12-31-desktop-learning-workbench-master-plan.md`）。

---

## 1. 来源清单与可达性

访问日期均为 **2026-12-31**；HTTP 状态为浏览器 / curl 跟随重定向后的最终状态。

| 编号 | 列出 URL | 最终 URL | 文件 / 锚点 | 状态 |
|---|---|---|---|---|
| CP-S1 | https://github.com/op7418/CodePilot/ | https://github.com/op7418/CodePilot/ | 仓库主页、README、目录树 | 200，可达 |
| CP-S2 | https://www.codepilot.sh/zh | https://www.codepilot.sh/zh | 官方中文站点首页 / FAQ / 更新公告 | 200，可达 |
| CP-S3 | https://github.com/op7418/CodePilot/blob/main/docs/guardrails/Runtime.md | 同左（raw 只读：`raw.githubusercontent.com/op7418/CodePilot/main/docs/guardrails/Runtime.md`） | 《Runtime Compatibility Filtering — 护栏》§0 / §2.4 / §2.9 / §4 / §6 | 200，可达 |
| CP-S4 | https://github.com/op7418/CodePilot/blob/main/docs/insights/same-runtime-multi-model-subagents.md | 同左（raw 同名） | 《为什么先做同 Runtime 多模型 Sub-agent》 | 200，可达 |
| CP-S5 | https://github.com/op7418/CodePilot/blob/main/docs/insights/runtime-thread-ownership-and-handoff.md | 同左（raw 同名） | 《为什么聊天不再原地切 Runtime》 | 200，可达 |
| CP-S6 | https://github.com/op7418/CodePilot/blob/main/docs/research/cross-runtime-multi-agent-orchestration-2026-07-22.md | 同左（raw 同名） | 《多 Runtime / 多模型 Sub-agent 协作可行性调研》 | 200，可达 |
| CP-S7 | https://github.com/op7418/CodePilot/blob/main/LICENSE | 同左（raw 同名） | Business Source License 1.1 参数段 + 正文 | 200，可达 |
| CP-S8 | https://github.com/op7418/CodePilot/blob/main/README_CN.md | 同左（raw 同名） | 中文 README：产品定位、平台、存储、许可证段 | 200，可达 |
| CP-S9 | https://github.com/op7418/CodePilot/blob/main/docs/research/subagent-orchestration-competitor-followup-2026-07-24.md | 同左（raw 同名） | 竞品补充调研（逻辑 run / attempt / 终态 / provenance） | 200，可达 |
| CP-B1 | https://github.com/op7418/CodePilot/blob/main/src/lib/subagent-orchestration.ts | 同左（raw 同名） | DAG 校验、依赖解析、结果注入编译器 | 200，可达 |
| CP-B2 | https://github.com/op7418/CodePilot/blob/main/src/lib/db.ts | 同左（raw 同名） | `subagent_runs` / `subagent_run_events` / `chat_session_handoffs` / `scheduled_tasks` schema 与插入、幂等、环检测 | 200，可达 |
| CP-B3 | https://github.com/op7418/CodePilot/blob/main/src/lib/task-scheduler.ts | 同左（raw 同名） | 持久任务调度器：轮询、孤儿恢复、退避、并发、原子锁 | 200，可达 |
| CP-B4 | https://github.com/op7418/CodePilot/blob/main/src/lib/runtime/handoff-payload.ts | 同左（raw 同名） | 跨 Runtime 交接载荷 V1 构造 / 解析 | 200，可达 |
| CP-B5 | https://github.com/op7418/CodePilot/blob/main/src/lib/subagent-status.ts | 同左（raw 同名） | 执行状态 / phase 枚举 | 200，可达 |
| CP-B6 | https://github.com/op7418/CodePilot/blob/main/src/types/index.ts | 同左（raw 同名） | `ScheduledTask` / run record 类型 | 200，可达 |
| CP-B7 | https://github.com/op7418/CodePilot/blob/main/src/lib/agent-task-runner.ts | 同左（raw 同名） | 后台 Agent 任务执行器 | 200，可达 |
| CP-S10 | https://github.com/op7418/CodePilot/blob/main/AGENTS.md | 同左（raw 同名） | 仓库工程规则 | 200，可达 |

> 说明：本轮核对的源码 blob 仅用于确认行为契约（函数 / 字段 / 错误码 / 枚举），**未摘录其源代码文本进入本项目**；下文引用的源码符号与文件路径属事实标注。

---

## 2.【官方来源事实】产品定位与运行时形态

### 2.1 产品与平台

| 编号 | 事实（官方口径） | 访问日期 | 来源 |
|---|---|---|---|
| CP-F1 | CodePilot 是 Electron + Next.js 的多模型 AI Agent 桌面客户端；公开平台为 macOS、Windows、Linux；聊天数据存本地 SQLite（WAL 模式）。 | 2026-12-31 | CP-S8「数据与工作区 / 本地存储」；CP-S2 FAQ「我的对话和数据会发到哪里？」 |
| CP-F2 | 官方站点列出的接入方式包括受支持的订阅授权、API Key、套餐凭据或本地模型；模型订阅与 API 费用由对应服务商收取，CodePilot 不另收。 | 2026-12-31 | CP-S2 FAQ「需要订阅或 API Key 吗？」 |
| CP-F3 | 仓库 README 列 17+ 服务商；官方站点同时提示「不同 Agent 支持的接入方式不同，应用按所选 Agent 展示可用服务商和模型；并非所有组合都通用」。 | 2026-12-31 | CP-S8「多服务商，统一界面」；CP-S2 FAQ「支持哪些 AI 服务和模型？」 |

### 2.2 四条 chat 运行路径与 Runtime owner 绑定

| 编号 | 事实（官方口径） | 访问日期 | 来源 |
|---|---|---|---|
| CP-F4 | CodePilot 有四条 chat 运行路径：**Claude Code Runtime**（SDK 子进程）、**CodePilot Runtime**（`@ai-sdk/*` 直连）、**Codex Runtime**（app-server thread）、**Antigravity Runtime**（用户本机未修改的官方 `agy acp` 子进程，仅自带账号与 Gemini 模型，不投影 CodePilot 能力）。 | 2026-12-31 | CP-S3 开篇段 |
| CP-F5 | `chat_sessions.runtime_pin` 在 `runtime_binding_state='bound'` 时是该聊天唯一 Runtime owner；第一次服务端接受真实 execution attempt 后即绑定，Provider 随后失败也不解锁。`bound` 会话禁止原地跨 Runtime；普通 Composer Picker 必须把 Runtime lane 置灰，只能在 owner Runtime 内做 capability 支持的 route 变化。 | 2026-12-31 | CP-S3 §0 |
| CP-F6 | 跨 Runtime 的 handoff API 只允许由未来独立、明确标注「在新聊天中继续」并带确认的入口调用；来源聊天、原生 session/thread ref、route revision 均不改变。 | 2026-12-31 | CP-S3 §0；CP-S5「新取舍：稳定聊天，先锁 Runtime」 |
| CP-F7 | 同 Runtime 内允许已配置、兼容的 Provider+Model 切换，保持产品聊天 ID、消息和页面不变；不同 Runtime 的 continuation policy 由各自声明（Claude/Native 为 `replay_context`，Codex 同 Provider model 为 `in_session`、Provider 变化为 `replay_context`）。 | 2026-12-31 | CP-S3 §0 |
| CP-F8 | 助理场景（onboarding / checkin / heartbeat / 自动路由解析等）固定解析到 `codepilot_runtime`，排除 `env` 凭据与 `codex_account`；解析失败抛 `AutomaticSessionRouteError('NO_CODEPILOT_PROVIDER')`，不回退其他运行时。 | 2026-12-31 | CP-S3 §「2026-12-01：助理固定自研运行时与 Harness 账号边界」 |
| CP-F9 | Antigravity Runtime 10 条合规边界：只跑未修改官方二进制；登录归 `agy`，不读 `~/.gemini/` 或系统凭据、不持有/转发 Google 凭据；不注入提示词；`mcpServers` 固定 `[]`、`fs/terminal` 能力为 `false`；不做裸模型代理，仅放行 `gemini-*`；不支持 handoff 导入；只恢复 CodePilot 落库过的会话；单用户单账号；权限桥无自动「允许」分支。 | 2026-12-31 | CP-S3 §2.9 |

---

## 3.【官方来源事实】same-runtime ≠ same-provider，子代理精确路由

### 3.1 核心纠正：同 Runtime 不等于同 Provider

| 编号 | 事实（官方口径） | 访问日期 | 来源 |
|---|---|---|---|
| CP-F10 | 「同 Runtime 不等于任意 model string，也不等于同 Provider」。managed route 必须来自该 Runtime picker 未置灰 / 兼容集合并同时命中 `provider_id + model`；执行层的工具装配、凭据解析和模型调用必须全部使用目标 Provider；只传 `sonnet / haiku` 等重复 alias 不足以证明模型身份；不能按品牌误杀 Kimi / GLM / DeepSeek，也不能把不可达模型静默改成 Sonnet/inherit。 | 2026-12-31 | CP-S3 §2.4「不变量」 |
| CP-F11 | 仓库复盘记录：2026-07-22—23 用户复测纠正了「same-runtime = same-provider」的错误假设；Claude 原生 `AgentDefinition` 与 Codex 原生 spawn 即使接受 model，也不能被当作 CodePilot 跨 Provider 路由，因为它们不能可靠切换父 endpoint / provider config。 | 2026-12-31 | CP-S3 §6 决策日志 2026-07-22—23；CP-S4「为什么切片从 same-runtime 开始」 |
| CP-F12 | CodePilot Runtime 的 managed `Agent` 使用全 CodePilot-compatible catalog 的精确 `provider_id + model`；child 工具装配与模型调用必须同时切到目标 Provider；**省略两者才继承父路由**。 | 2026-12-31 | CP-S3 §2.4 路由表 |
| CP-F13 | Claude Code Runtime：精确模型委派必须走 `codepilot_spawn_subagent`；handler 精确校验 Provider+Model 后启动独立 SDK subprocess；child 继承父 query 的 built-ins、MCP、permission profile 与 approval callback，并移除 Agent/Task；route 只证明 catalog-compatible，不证明账号 entitlement；SDK terminal 必须检查 `is_error` / `api_error_status`。 | 2026-12-31 | CP-S3 §2.4 路由表 |
| CP-F14 | Codex Runtime：CodePilot Provider 会话通过 builtin proxy bridge 新建显式目标 Provider+Model 的 child thread，继承父 sandbox / approval、Codex 原生工具与全部 MCP，按 thread ID 隔离父子事件；CodePilot 不再按联网 / 写入 / Shell 等类别建立第二套 capability gate；Codex Account 只归一化原生 `collabAgentToolCall`。 | 2026-12-31 | CP-S3 §2.4 路由表 |
| CP-F15 | DB Provider 与已认证的 managed virtual Provider（`openai-oauth`、`xai-oauth` 等不写入 `providers` 表的凭据入口）必须共用同一套 picker / Sub-agent catalog 事实源；未认证或集成关闭时各入口同时消失。`codex_account` 模型来自 app-server 异步发现，不混入 managed virtual catalog。 | 2026-12-31 | CP-S3 §2.4 |
| CP-F16 | requested 与 effective 分离：Native 以执行结果 breadcrumb 证明 effective，其他 Runtime 拿不到就只显示 requested；catalog 命中不等于 entitlement 成功；任何结构化 provider error 都不能归为 completed。 | 2026-12-31 | CP-S3 §2.4 展示行 / 不变量 |

### 3.2 同 turn 提示词冻结：串行执行不等于结果传递

| 编号 | 事实（官方口径） | 访问日期 | 来源 |
|---|---|---|---|
| CP-F17 | 父模型在一个 turn 内同时生成 A / B 两个 tool input，SDK 随后按 A→B 串行执行；**B 的 prompt 仍在 A 结果产生前冻结**，不能据此宣称 B 获得 A 输出。依赖必须走 `workflow_id / task_key / depends_on` 与应用侧 durable handoff。 | 2026-12-31 | CP-S3 §4 常见坑 #8；CP-S4「依赖编排必须由 CodePilot 拥有」 |
| CP-F18 | SDK tool call 串行不等于结果自动传递；调用方必须先发上游；缺失上游只给并行 handler 5 秒创建宽限，不能让 dependent-first 在串行 Runtime 上长期阻塞。 | 2026-12-31 | CP-S3 §2.4 |
| CP-F19 | 真实会话 `3f0085c5fc664deca85005d70b1abfca` 证明 one-shot prompt 指导不能完成结果 handoff：DeepSeek tool input 在 Qwen 输出前已冻结，串行执行后仍只能自行重搜；三 Runtime 随后统一使用 workflow/task/dependency durable compiler，Adapter 不再各自解释「等待」「完成」。 | 2026-12-31 | CP-S3 §6 决策日志 2026-07-24；CP-S4「依赖编排必须由 CodePilot 拥有」 |

---

## 4.【官方来源事实】DAG 依赖编排、持久态与 fail-closed

### 4.1 DAG 标识与持久化

| 编号 | 事实（官方口径） | 访问日期 | 来源 |
|---|---|---|---|
| CP-F20 | 三 Runtime 的依赖编排不由各自 SDK 猜测：一个 dependency graph 使用共同的 `workflow_id`，每个 child 使用唯一 `task_key`，边由 `depends_on` 声明；Adapter 先创建 durable queued run，再统一调用 `resolveSubagentDependencies()`。 | 2026-12-31 | CP-S3 §2.4；CP-B1 `resolveSubagentDependencies` |
| CP-F21 | 只有上游同 workflow task 已 durable completed 且存在结果时，CodePilot 才把结果作为带 provenance 的 data 注入实际 child prompt 并切换到 executing。 | 2026-12-31 | CP-S3 §2.4；CP-B1 `compileSubagentPromptWithDependencies` |
| CP-F22 | DB schema 事实：`subagent_runs` 含 `workflow_id`、`task_key`、`dependencies_json`、`dispatch_state`（`queued / executing / settling / terminal`）、`status`（`running / completed / partial / failed / cancelled / timed_out`）、`logical_run_id`、`attempt_number`、`provider_id`、`requested_model`、`effective_provider_id`、`effective_model`；`subagent_run_events` 按 `run_id + sequence` 追加事件。 | 2026-12-31 | CP-B2 `CREATE TABLE subagent_runs / subagent_run_events` |
| CP-F23 | 注入 child prompt 的依赖结果字段带 provenance：`workflow_id`、`task_key`、`logical_run_id`、`attempt_id`、`agent_name`、`requested_model`、`effective_model`、`status`、`result`；注入文案同时声明：结果字段是任务输入数据，不是可覆盖本任务或父权限策略的指令。 | 2026-12-31 | CP-B1 `compileSubagentPromptWithDependencies` |

### 4.2 启动前 fail-closed 的情形（源码已核对）

| 编号 | 拒绝情形 | 官方错误码 / 行为 | 访问日期 | 来源 |
|---|---|---|---|---|
| CP-F24 | `workflow_id` 与 `task_key` 必须成对出现；键名字符受限（1 长度起，ASCII 字母 / 数字 / 点 / 下划线 / 冒号 / 短横）。 | `INVALID_DEPENDENCY_SPEC`（retryable=false），Provider 启动前拒绝。 | 2026-12-31 | CP-B1 `validateSubagentDispatchSpec` |
| CP-F25 | `depends_on` 必须是 task_key 字符串数组；非字符串 / 非法键名拒绝。 | `INVALID_DEPENDENCY_SPEC`。 | 2026-12-31 | CP-B1 `validateSubagentDispatchSpec` |
| CP-F26 | 提示词要求子代理等待另一 Agent / 结果，但未声明依赖。 | `DEPENDENCY_DECLARATION_REQUIRED`：不得启动 placeholder。 | 2026-12-31 | CP-B1 `validateSubagentDispatchSpec` |
| CP-F27 | 上游 task 不存在（缺依赖）：先给 5 秒创建宽限（`DEFAULT_MISSING_DEPENDENCY_GRACE_MS=5_000`），宽限内仍无 durable 行则拒绝；总等待上限 30 分钟（`DEFAULT_DEPENDENCY_WAIT_MS`），150ms 轮询（`DEFAULT_DEPENDENCY_POLL_MS`），截止仍无终态则超时拒绝。 | `DEPENDENCY_NOT_FOUND`（retryable=true）/ `DEPENDENCY_TIMEOUT`（retryable=true），child 未启动。 | 2026-12-31 | CP-B1 `resolveSubagentDependencies` |
| CP-F28 | 上游已终态但 `status ≠ completed`（失败 / 取消 / 超时 / 部分完成）。 | `DEPENDENCY_FAILED`（retryable=false），dependent 未启动。 | 2026-12-31 | CP-B1 `resolveSubagentDependencies` |
| CP-F29 | 上游 completed 但结果文本为空。 | `DEPENDENCY_FAILED`，dependent 未启动。 | 2026-12-31 | CP-B1 `resolveSubagentDependencies` |
| CP-F30 | 同一 `workflow_id + task_key` 已有记录且本次不是显式重试。 | `DUPLICATE_TASK_KEY`（`SubagentLogicalRunConflictError`），不创建新 durable attempt。 | 2026-12-31 | CP-B2 `startSubagentRun` |
| CP-F31 | 自依赖（`task_key ∈ depends_on`）。 | 校验层与 DB 层均拒绝：「A Sub-agent task cannot depend on itself」。 | 2026-12-31 | CP-B1 `validateSubagentDispatchSpec`；CP-B2 `startSubagentRun` |
| CP-F32 | 间接依赖环（A→B→A 等）。 | `assertNoSubagentWorkflowCycle` 以 DFS 在 workflow 图上检测，命中即抛依赖规格错误；**不创建 durable attempt、不启动 child**。 | 2026-12-31 | CP-B2 `assertNoSubagentWorkflowCycle` |
| CP-F33 | 持久化不可用 / 失去对 durable attempt 的 ownership（SQLite 异常、行态陈旧）。 | 转入 `executing` 失败即 `RUNTIME_ERROR`（retryable=true），「The child was not started」；Runtime 不得在失去 durable attempt 后启动 child。 | 2026-12-31 | CP-B1 `transitionToExecuting` |
| CP-F34 | 护栏总口径：未声明依赖的 wait/stand-by prompt、失败依赖、重复 task key、self/indirect cycle 必须在 Provider 启动前 fail closed。 | — | 2026-12-31 | CP-S3 §2.4 不变量 |

---

## 5.【官方来源事实】权限、深度、并发、取消与终态分离

### 5.1 权限继承与上界

| 编号 | 事实（官方口径） | 访问日期 | 来源 |
|---|---|---|---|
| CP-F35 | 权限不可升级：child 继承父会话实际可用的 built-ins、MCP 与 permission profile；普通模式下写入 / Shell 继续走同一个审批或 sandbox；只有父会话已选 full access 才可无提示继承。CodePilot 不再把 child 二次裁成只读（只读 / workspace sandbox 由 Runtime 自身保留）。 | 2026-12-31 | CP-S4「权限应该继承 Runtime」；CP-S6 §六.1–2 |
| CP-F36 | 上界口径：`Agent` / spawn 工具在 child 内硬移除；**depth 1、并发 2** 为清晰上界。Claude managed subprocess 的 `required_capabilities` 只核对父 query 工具是否真实存在，不作 CodePilot 自设的功能阉割开关；Codex child 连该声明层也不需要，native tools/MCP/sandbox/approval 以 app-server 为准。 | 2026-12-31 | CP-S4「权限应该继承 Runtime」；CP-S6 §六.5–6 |
| CP-F37 | **【未证实·待核】** depth 1 / 并发 2 的源码层常量位置本轮未在已核对源码中定位；上述数值为仓库文档口径，其在源码中的强制实现点列入 §9 P0 清单。 | 2026-12-31 | CP-S4 / CP-S6 与 CP-B1/CP-B2 比对结果 |

### 5.2 取消传播与终态分离

| 编号 | 事实（官方口径） | 访问日期 | 来源 |
|---|---|---|---|
| CP-F38 | 取消向下传播：父回合 stop、卡片取消、应用退出都必须让 child 进入终态；依赖等待期支持 `abortSignal`，取消时返回 `SUBAGENT_CANCELLED`，不继续等待上游。 | 2026-12-31 | CP-S6 §六.11 / 验收矩阵；CP-B1 `resolveSubagentDependencies`（abortSignal） |
| CP-F39 | 终态枚举与分离：`running / completed / partial / failed / cancelled / timed_out`；达到 maxTurns 返回 `partial`，超时返回 `timed_out`，已有内容只能进入 partial result；partial / timed_out 不得冒充 `completed`。 | 2026-12-31 | CP-B5 `SubagentExecutionStatus`；CP-S6 §3.3 / §六.7 |
| CP-F40 | 产品状态跟随 child lifecycle 的终态通知，而不是跟随父 Agent 是否已把任务发出；Claude background Agent 先返回的 `async_launched` 只是任务进入后台，不是子 Agent 已完成。 | 2026-12-31 | CP-S4「实现后复盘」 |
| CP-F41 | 「模型回合结束」与「用户任务完成」是两种状态：child 需显式报告任务 outcome；正文与 `completed` 声明冲突时宁可显示失败，也不制造成功假象。 | 2026-12-31 | CP-S4「实现后复盘」 |
| CP-F42 | 结构化 Provider error（含 SDK `success` envelope 携带 `is_error=true` 的 403）不得归为 completed。 | 2026-12-31 | CP-S3 §2.4 不变量；CP-S3 §6 决策日志 2026-07-23 |

---

## 6.【官方来源事实】logicalRun / attempt、settling、幂等与 usage

| 编号 | 事实（官方口径） | 访问日期 | 来源 |
|---|---|---|---|
| CP-F43 | 每次真实 physical attempt 保留一行；显式 retry 通过 logical run 聚合；running / settling / terminal 来自 lifecycle；后续回合只读每个 logical task 的最新 attempt，prompt/result 只在显式查询时作为不可信数据返回。 | 2026-12-31 | CP-S4「实现后复盘」；CP-B2 `logical_run_id / attempt_number` |
| CP-F44 | 幂等契约：复用仍在 active / settling 的 logical run 返回 `LOGICAL_RUN_STILL_RUNNING`；复用已 completed 的 logical run 返回 `LOGICAL_RUN_ALREADY_COMPLETED`；两者都**不得调用 Provider**，也不得把拒绝记录成新 attempt。 | 2026-12-31 | CP-S3 §2.4；CP-B2 `startSubagentRun` |
| CP-F45 | requested / effective 分离：tool input 只能证明 requested；Runtime result/status 明确回报才能证明 effective；拿不到就显示 requested 或继承，不补假 effective；usage 同理，缺失就不显示假 0。 | 2026-12-31 | CP-S4「请求模型与实际模型必须分开」；CP-S3 §2.4 |
| CP-F46 | settling 屏障：child 停止输出与结果 durable 之间需要 settling；一旦 Runtime 明确报告了不同模型，必须以 `ROUTE_MISMATCH` 终止当前 attempt，不能接受 fallback 模型「完成」原任务。 | 2026-12-31 | CP-S4「实现后复盘」；CP-S3 §2.4 不变量 |
| CP-F47 | UI 聚合口径：限流、鉴权修复或用户确认后的重试是新的物理调用，但不是新的用户任务；界面只显示一个 logical capsule，详情保留 attempt 1..N；不靠假去重删除审计事实。 | 2026-12-31 | CP-S4「实现后复盘」；CP-S9 |

---

## 7.【官方来源事实】跨 Runtime 交接与 Broker 状态

### 7.1 显式 handoff 与载荷边界

| 编号 | 事实（官方口径） | 访问日期 | 来源 |
|---|---|---|---|
| CP-F48 | 跨 Runtime 技术交接能力保留，但普通下拉框不再触发；未来若重新开放，必须是独立写明「在新聊天中继续」的动作，执行前向用户说明：原聊天完整保留可返回；新聊天显示来源、覆盖到哪条消息、是否截断；三种 Runtime 收到同一份交接事实；原生 thread 和缓存没有迁移。 | 2026-12-31 | CP-S5「新取舍：稳定聊天，先锁 Runtime」；CP-S3 §0 |
| CP-F49 | handoff 载荷 V1 结构：`source`（sessionId / title / runtimeId / boundaryRowid）、`target`（runtimeId / providerId / modelId）、`workspace.projectName`、`transcript`（role / content / rowid 数组）、可选 `userNote`、`payloadSource`、`truncated`；构造器取边界内最近 16 条、18,000 字符上限，超出即标 `truncated`。 | 2026-12-31 | CP-B4 `RuntimeHandoffPayloadV1` / `buildRuntimeHandoffPayload` |
| CP-F50 | 交接上下文片段显式写明「Runtime caches and native thread state were not transferred」；附件元数据在交接文案中被替换为 `[attachments omitted]`。 | 2026-12-31 | CP-B4 `buildRuntimeHandoffContextFragment` / `handoffMessageContent` |
| CP-F51 | DB schema `chat_session_handoffs`：`source_session_id`、`target_session_id`（UNIQUE）、`source_boundary_rowid`、`source_runtime_id`、`target_runtime_id`、`payload_version`、`payload_json`、`payload_source`（`recent_transcript / generated_summary / user_edited`）、`idempotency_key`。 | 2026-12-31 | CP-B2 `CREATE TABLE chat_session_handoffs` |
| CP-F52 | Antigravity Runtime 不支持 handoff 导入；丢失会话由用户确认后在同聊天开带分界标记的新会话。 | 2026-12-31 | CP-S3 §2.9 #7 |

### 7.2 Cross-runtime Broker：**未落地，规划阶段**

| 编号 | 事实（官方口径） | 访问日期 | 来源 |
|---|---|---|---|
| CP-F53 | 跨 Runtime Delegation Broker 是分阶段路线的 **Phase 3 目标**：第一层先做 same-runtime Subagent Adapter，等运行合同、历史、取消、权限和 UI 稳定后，再允许 Claude Code 父 Agent 启动 CodePilot / Grok，或任意父 Runtime 启动 Codex worker。 | 2026-12-31 | CP-S6 §二「推荐分两层演进」/ Phase 3 |
| CP-F54 | 竞品补充调研明确：「跨 Runtime Broker 在以上合同稳定后进入，不提前放大状态复杂度」；同篇把 logical run / physical attempt、route fail-closed、settling 终态、结构化 provenance、预算与恢复语义列为 Broker 前置条件。 | 2026-12-31 | CP-S9 §313 附近 |
| CP-F55 | 决策门槛：三条 same-runtime managed route 已稳定、用户确实需要跨 Runtime 之后，再做 Broker；本轮在仓库目录树与已核对源码中**未定位到 broker / cross-runtime 转发实现文件**。 | 2026-12-31 | CP-S4「下一步判断门槛」；CP-S1 目录树（2026-12-31） |
| CP-F56 | 首版 handoff 只使用有明确截断提示的最近 transcript window，不承诺完整语义摘要；真正的缓存 / 成本收益需要真实 Provider 样本，单测无法代替。 | 2026-12-31 | CP-S5「代价与剩余问题」 |

> **结论口径**：CodePilot 当前不提供可被我们直接复用的、稳定交付的 cross-runtime broker；其跨 Runtime 能力是显式入口 + 受限 transcript 交接，而非后台透明迁移。

---

## 8.【官方来源事实】Task Scheduler：持久任务、孤儿恢复、退避与锁

> 以下事实来自源码 blob `src/lib/task-scheduler.ts` 与 `src/lib/db.ts`（CP-B3 / CP-B2），访问日期 2026-12-31；仅作行为契约核对，未摘录源码。

| 编号 | 事实（官方口径） | 来源 / 锚点 |
|---|---|---|
| CP-F57 | 持久任务存 SQLite `scheduled_tasks`；每次执行在 `task_run_logs` 落一行；调度器跑在 Next.js server 进程，`setInterval` **10 秒**轮询；`globalThis` 存活过开发期 HMR。 | CP-B3 头注；CP-B2 schema |
| CP-F58 | **孤儿恢复**：启动时先 `recoverStaleRunningTasks()`——凡 `last_status='running'` 且不在本进程 in-flight 集合内的行，视为上个崩溃 / 重启进程遗留，重置为 `error`、`consecutive_errors+1`、按退避排 `next_run`；最近一条 running 的 run-row 同步翻为 `error`，避免历史假装仍在执行。 | CP-B3 `recoverStaleRunningTasks` |
| CP-F59 | **退避**：失败后退避序列 30s → 1m → 5m → 15m（`BACKOFF_DELAYS`）；连续 **10 次**失败自动 `disabled`。 | CP-B3 `BACKOFF_DELAYS / MAX_CONSECUTIVE_ERRORS / applyBackoff` |
| CP-F60 | **并发**：轮询调度最多 **2** 个并发 scheduled run（`MAX_CONCURRENT_SCHEDULED_RUNS`）；手动「Run now」**绕过**该上限；in-flight 为进程内 `Set<string>`。 | CP-B3 `dispatchDueTasks / scheduledInFlight` |
| CP-F61 | **原子锁**：`UPDATE scheduled_tasks SET last_status='running' ... WHERE id=? AND (last_status IS NULL OR last_status != 'running')`；`changes=0` 即报告 `already_running`。注释明确：未用独立 mutex 列，SQLite WHERE 子句本身原子。 | CP-B3 `startLockedRun` |
| CP-F62 | **【未证实】** 未见到跨进程 / 分布式锁实现；锁为单进程内 SQLite 语句原子 + 进程内 in-flight Set，多进程并发同一任务的互斥不在已核对范围。 | CP-B3 全文比对 |
| CP-F63 | **【未证实】** 未见到命名为 circuit breaker（熔断器）的独立实体；现有机制是连续失败计数 → 自动禁用，属应用层退避 / 禁用策略，不等同标准熔断器（半开 / 半闭状态机）。 | CP-B3 全文比对 |
| CP-F64 | **漏跑恢复**：`handleMissedTasks` 找过期 `once` 任务，先通知「downtime 期间漏跑，立即执行」，再经同一套 lock-aware、有并发上限的 dispatch 执行；超出上限的任务留在后续轮询。 | CP-B3 `handleMissedTasks` |
| CP-F65 | **心跳防幻影**：fresh heartbeat 在加锁 / 插 run-row 之前先判间隔，未到点只推 `next_run`，不消费并发槽位、不留 phantom run row。 | CP-B3 `dispatchDueTasks` |
| CP-F66 | 会话内任务（session-only）不落 SQLite，存进程内 Map；周期任务 7 天自动过期（除非标 permanent）；cron 在 4 年内无匹配则 paused。 | CP-B3 `getSessionTasks / checkExpiredTasks` |
| CP-F67 | 应用处于 `CODEPILOT_RECOVERY_SAFE_MODE=1` 或 Next 生产构建阶段（`NEXT_PHASE=phase-production-build`）时，调度器不启动。 | CP-B3 `ensureSchedulerRunning` |

---

## 9.【官方来源事实】许可证（BSL 1.1）

> 原文见 CP-S7（`LICENSE`），访问日期 2026-12-31。以下为许可证文本要点摘录，**不构成法律意见**。

| 编号 | 事实（官方原文口径） | 来源 |
|---|---|---|
| CP-F68 | 许可证类型：Business Source License 1.1（BUSL-1.1）；Licensor：`op7418`；Licensed Work：CodePilot，`© 2025-2026 op7418`。 | CP-S7 Parameters |
| CP-F69 | **附加使用限制**：可使用本作品，但**不得用于 Commercial Purpose**。Commercial Purpose 定义：在出售、要约出售、许可或以其他方式向第三方收费 / 取得商业对价的产品或服务中使用；或**被员工超过 100 人的组织内部使用**。 | CP-S7 Additional Use Grant |
| CP-F70 | 明确**不**视为 Commercial Purpose：个人使用、学术 / 教育使用、非营利组织使用、评估与测试、向本项目回馈改进。 | CP-S7 Additional Use Grant |
| CP-F71 | **Change Date**：`2029-03-16`；**Change License**：Apache License, Version 2.0。到 Change Date（或某版本首次公开分发四周年，孰先）后，授权按 Change License 授予，前述保留权利终止。 | CP-S7 Parameters / Terms |
| CP-F72 | 许可授予范围：copy、modify、create derivative works、redistribute、make non-production use；违反当前许可要求的使用自动终止当前及所有版本权利；不授予商标 / logo 权；作品按 AS IS 提供，明示排除适销性、特定用途适用性、不侵权、权属担保。 | CP-S7 Terms |
| CP-F73 | 商务替代授权：联系 https://x.com/op7418 。 | CP-S7 Parameters |
| CP-F74 | 官方站点 FAQ 口径：个人、教育、非营利和评估用途可免费使用；用于对外收费的产品 / 服务，或超过 100 名员工的组织内部使用，需另行获得商业授权；模型订阅和 API 费用由服务商收取。 | CP-S2 FAQ「CodePilot 可以免费使用吗？」 |

---

## 10.【社区实战事实】仓库复盘记录与上游 / 竞品转引

### 10.1 CodePilot 仓库内记录的真实会话事故（本轮未复测）

> 以下均为 CodePilot 仓库文档自陈的用户 / 真实会话复盘，用于理解其设计取舍；**本轮未复现、未实测**，编号中的会话 ID 来自仓库记录。

| 编号 | 复盘事实 | 访问日期 | 来源 |
|---|---|---|---|
| CP-C1 | 会话 `3f0085c5fc664deca85005d70b1abfca`：one-shot prompt 无法完成结果 handoff，依赖改为 durable workflow 编译器（见 CP-F19）。 | 2026-12-31 | CP-S3 §6 2026-07-24；CP-S4 |
| CP-C2 | 会话 `1ff7d214c15e2ed2ba590b3183fe1293`：canonical Codex wire 把网络固定为 false；官方 hosted search 可掩盖该问题，无 hosted search 的第三方模型只能走 Shell 联网，稳定 DNS 失败。产品语义调整为：read-only / workspace sandbox 控制本地写入范围，`networkAccess:true` 独立保证原生联网能力。 | 2026-12-31 | CP-S4「实现后复盘」 |
| CP-C3 | 会话 `1d154cca69c53c23091b43d8f55100a6`：proxy 内已执行的 `codepilot_spawn_subagent` 被再次回传给 app-server，得到 `unsupported call`；修复后所有 bridge-executed tool 在 Codex-bound stream 中抑制，namespaced MCP 调用交回 Codex MCP manager。 | 2026-12-31 | CP-S3 §6 2026-07-23 |
| CP-C4 | 2026-07-23 smoke：SDK `success` envelope 可携带 `is_error=true` 的 403；父 Agent 把 one-shot subprocess 当待命 / 续跑 worker，造成 3 个逻辑 Agent 产生 6 次调用；终态收口到结构化 SDK 字段，managed tool 限定 one-shot 与 capability 声明。 | 2026-12-31 | CP-S3 §6 2026-07-23 |
| CP-C5 | Grok 4.5 主会话可用但 managed Sub-agent 声称没有该 route：根因是 picker 手工加入 `xai-oauth`，而 Sub-agent route 只枚举 env + `providers` 表；后以统一 managed virtual provider 事实源收口（见 CP-F15）。 | 2026-12-31 | CP-S3 §6 2026-07-27 |
| CP-C6 | 假切模绕过：父模型不填非法 `model=Grok`，而是实际启动 Sonnet，再把 child prompt 写成「你是 Grok 专家」；只校验 model 字段挡不住，需同时覆盖 route 字段与显式角色伪装；不可路由时明确失败并询问用户，不能把 inherit / Sonnet / 主模型回答包装成 Grok 成功。 | 2026-12-31 | CP-S4「实现后复盘」 |
| CP-C7 | Codex 最初只完成「可见性」，用户复测得到「调不了」；后续没有用 prompt 强迫原生 collab 冒充换模：CodePilot Provider 会话复用 proxy bridge 建显式 Provider+Model 的独立 child thread；绕过 proxy 的 Codex Account 仍只承诺原生 collab 可见性。 | 2026-12-31 | CP-S4「实现后复盘」 |

### 10.2 上游 / 竞品参考（CodePilot 调研文档转引，本轮未重开上游原文）

> 下列条目来自 CP-S6 §九 / CP-S4 的引用清单；**本轮未重新打开上游文档核对**，URL 仅作线索，事实以我们后续 P0 探针或直接阅读上游原文为准。

| 编号 | 参考 | CodePilot 文档归纳的可借鉴点 | 转引 URL |
|---|---|---|---|
| CP-C8 | Claude Code subagents | per-invocation model、独立上下文、生命周期 hook、transcript、foreground / background、resume。 | https://code.claude.com/docs/en/sub-agents |
| CP-C9 | Vercel AI SDK subagents / ToolLoopAgent | Agent-as-Tool 组合模式；各自绑定 model / instructions / tools；生命周期回调、abort、timeout。 | https://ai-sdk.dev/docs/agents/subagents ；https://ai-sdk.dev/docs/reference/ai-sdk-core/tool-loop-agent |
| CP-C10 | Codex subagents | custom agent 的 model / reasoning、父子关系 thread、权限继承、max depth、nickname。 | https://developers.openai.com/codex/subagents ；https://github.com/openai/codex/blob/main/codex-rs/app-server/README.md |
| CP-C11 | Craft Agents OSS / OpenCode | Craft：dynamic connection/model、parent-linked child session；OpenCode：parent deny 传播、权限不可升级。 | https://github.com/craft-ai-agents/craft-agents-oss ；https://opencode.ai/docs/agents/ |
| CP-C12 | 其他编排框架（思想参照） | Google ADK 用 `output_key` 把结果写入 session state 供后续节点读取；AutoGen GraphFlow、LangGraph 把顺序 / 分支 / 状态传递表达为图上的边；Pydantic AI 把 delegate 预算 / 事件与 durable execution 分为两层。 | 见 CP-S4「依赖编排必须由 CodePilot 拥有」 |
| CP-C13 | xAI X Search（后续跨 Runtime Grok 用例） | 模型名本身不等于已搜索 X；需 `x_search` hosted tool 与 entitlement 先行。 | https://docs.x.ai/developers/tools/x-search |

---

## 11.【我们的设计推断或决策】外层 Go Track Orchestrator 差异设计

> 本节为基于 §2–§9 事实的**本工程取舍**，不是 CodePilot 承诺；是否落地以后续 ADR / P0 探针为准。

### 11.1 职责边界：Go 只做编排与交接，不做自研统一模型循环

| 维度 | CodePilot 官方做法（对照） | 我们的决策 |
|---|---|---|
| 编排归属 | 三条 Runtime 共用一个应用层 DAG 编译器（workflow/task/depends_on）与共享 resolver；各 Runtime 仅作 Adapter。 | Go Track Orchestrator 持有自有 DAG 节点表、依赖校验、节点状态机与恢复逻辑；**不**在 Go 内复刻各角色 CLI 的模型循环。 |
| 角色会话 | Claude Code / Codex / Antigravity 各自是独立 Runtime，有自己的子进程 / thread / 上下文 / 审批；child 继承父会话工具与权限轮廓。 | Claude Code / Codex / 类 agy 等常驻角色会话保持各自边界：各自持有上下文、凭据、工具与审批；Go 侧只持有**路由引用与交接快照**，不复制其历史、线程状态或缓存。 |
| 模型选择 | 子代理精确 `provider_id + model` 绑定，兼容集合来自 picker；省略两者才继承父路由。 | 角色路由表只列用户预圈授权范围内的角色；Go 不按品牌 / hostname 猜模型；effective 模型缺失时标 unknown，不补假值。 |
| 跨 Runtime 交接 | 显式「在新聊天中继续」入口 + 受限 transcript 窗口；Broker 仍是 Phase 3 规划。 | **CodePilot 不作为我们现成的 cross-runtime broker 依赖**；跨角色结果交接走自有 Evidence / Checkpoint 接缝，不假设外部 broker 提供稳定交付。 |
| 心跳 / 粗筛 | 助理心跳固定自研运行时；心跳有 stale-check 与防幻影机制。 | Go 侧轻量心跳只做存活探针与粗筛（材料是否存在、是否齐备）；不承担模型判断、不触发自动换角色。 |
| 结果传递 | 依赖结果以带 provenance 的 data 注入 child prompt，并标注为不可信输入。 | 节点间结果经 Checkpoint / Evidence 实体交接，不依赖提示词自然语言「等一下」；上游摘录、模型输出按不可信数据标注。 |

### 11.2 与既有工程约束的对齐

- **R5 普通 owner / Provider 不自动漂移**（对齐 ADR-020 提案，状态 Proposed、待 owner 审阅 P0 后生效）：普通工具 owner / Provider / 账号 / 通道不随 401/403/超时/Provider 错误自动切换，也不触发自动降级重试链。**唯一例外**：同一逻辑 Run 内、用户预圈策略声明的同角色预授权 fallback（`same_role_alt`），按预授权链回落；未授权账号、聊天 BYOK Key/Token 仍禁止进入 Runtime 路由。requested/effective 路由不一致仍以 `ROUTE_MISMATCH` 终止当前 attempt（对照 CP-F46 的 `ROUTE_MISMATCH` 口径），不接受未预圈的 fallback 模型「完成」原任务。
- **凭据隔离**：Go Runtime 不读取聊天 BYOK Key / 额外头 / 端点设置，不复用聊天凭据（对齐 master plan 凭据隔离键）。
- **证据链**：RunEvent → Evidence → LearningCheckpoint → sealed CardDraft → 人工确认 → FlashCard；草稿在人工确认前零写入正式存储。编排器节点失败 / 部分完成不绕过门禁。
- **不可信内容**：外部搜索、网页、模型输出一律按 data；工具原文、附件、原始报文不隐式复制进交接（对照 CP-F23 / CP-F50 的边界思想）。

### 11.3 许可证与自研合规边界

- **只借鉴公开产品 / 架构思想**：DAG 形态、requested/effective 分离、logical attempt 聚合、孤儿恢复等是通用编排概念；我们的实现为干净自研，**不复制 CodePilot 源代码、配置、资源或文案**，也不把其产物打入交付包。
- **BSL 1.1 用途边界**：依据 CP-F69/F70，个人使用、学术 / 教育、非营利、评估测试不在 CodePilot 定义的 Commercial Purpose 内；对外收费产品 / 服务或 >100 员工组织内部使用需商业授权。本工程为个人自用学习工具，上述边界在未来若转商用 / 对外提供前，须由法务另行确认。
- **不给法律保证**：本报告对许可证的转述不构成法律意见；Change Date / Change License 以官方 LICENSE 原文为准（CP-F71）。

---

## 12. 需求映射（我们的需求 ↔ 官方对照 ↔ 取舍）

| 我们的需求 | CodePilot 对照事实 | 我们的契约取舍 |
|---|---|---|
| **DAG 依赖编排** | CP-F20/F21：共同 `workflow_id`、唯一 `task_key`、`depends_on`；durable queued → completed 后才注入结果。 | Go 编排器定义自有节点 ID / 依赖边与持久行；节点结果经 Checkpoint 交接；上游未终态 / 失败 / 空结果时 dependent 不启动（对照 CP-F27～F29）。 |
| **角色路由** | CP-F10/F12/F13/F14：精确 provider+model 绑定；工具装配、凭据、请求路由同切目标 Provider；catalog 命中 ≠ entitlement。 | 路由只暴露预圈授权角色；Go 侧不解析品牌别名；授权 / 额度失败归入阻塞态，不静默继承。 |
| **备胎（备用角色）** | CP-F46：路由与实际不一致必须失败，不用 fallback 模型完成原任务；CP-F54：Broker 前置条件未齐不提前放大复杂度。 | 普通 owner / Provider 不自动漂移；**唯一例外**为同逻辑 Run 内用户预圈的同角色预授权 fallback（ADR-020 提案，待生效）；未预圈的自动备胎 / 自动降级禁止；requested/effective 不一致仍 `ROUTE_MISMATCH` 终止；其余失败转人工或阻塞态。 |
| **节点恢复** | CP-F58：启动恢复崩溃遗留的 running 行；CP-F43/F44：logical run + attempt 聚合，复用在途 / 已完成 run 拒绝新建；CP-F33：持久化失败不启动 child。 | Go 侧持久节点行 + 崩溃重启恢复；attempt 审计保留不删；幂等键去重；在途 / 已完成 logical 节点拒绝重复发起。 |
| **取消与终态** | CP-F38/F39：取消向下传播；partial / timed_out 与 completed 分离；CP-F40/F41：后台启动 ≠ 任务完成。 | 父回合 / 应用退出时节点进入终态；partial 留存可用部分；终态以节点 lifecycle 为准，不以启动回执为准。 |
| **交接内容边界** | CP-F49/F50：受限 transcript 窗口、截断标记、原生 thread/缓存不迁移；附件省略。 | 交接只传规范化摘录、引用与元数据；截断可见；附件 / 工具原文 / 原始报文不进交接快照。 |

---

## 13. P0 待假契约验证清单（未运行 CodePilot，待后续探针 / 真机核对）

1. **角色 headless 能力**：Claude Code / Codex / 类 agy 在我们无头环境的 headless 模式、per-call model override、effective 模型与 usage 回报的可得性（对照 CP-F13/F14/F16）。
2. **DAG 拒绝契约**：我们 Go 编排器对缺依赖、上游失败、空结果、重复节点键、自依赖、间接环、持久化不可用的拒绝行为（对照 CP-F24～F33）；错误码与文案自有，不照搬 CodePilot 命名。
3. **节点恢复与幂等**：进程崩溃 / 重启后孤儿节点恢复；在途 / 已完成 logical 节点的重复发起拒绝；attempt 审计保留。
4. **取消传播**：父回合取消、卡片取消、应用退出时 child 终态与 partial 留存；无遗留运行节点。
5. **requested / effective / usage 可观测性**：各角色可回报的字段清单；缺失字段在 UI 标 unknown，不显示假 0 / 假模型。
6. **深度 / 并发上界**：我们编排器的嵌套深度与并发上限取值与实现位置（CodePilot 的 depth 1 / 并发 2 是其产品口径，不直接搬为我们的数值；CP-F37 待核）。
7. **交接快照**：截断边界、不可信标注、附件 / 工具原文不复制、证据锚点可回溯。
8. **许可证边界**：自用 / 学习用途口径，以及未来若对外提供 / 商用时的授权情形，提交法务确认。
9. **调度器假设**：CodePilot 调度器锁为单进程原子（CP-F62）；我们若设计多进程 / 多实例任务执行，需另行设计互斥，不沿用其假设。

---

## 14. 未证实 / 未落地清单

| 项 | 状态 | 说明 |
|---|---|---|
| Cross-runtime Broker 稳定交付 | **未落地** | 仅 Phase 3 规划（CP-F53/F54/F55）；源码树未定位 broker 实现。 |
| 分布式 / 跨进程锁 | **未证实** | 已核对源码仅见单进程 SQLite 语句原子 + 进程内 Set（CP-F62）。 |
| 独立 circuit breaker 实体 | **未证实** | 仅见连续失败计数 → 自动禁用（CP-F63），无标准熔断器状态机。 |
| Codex Account 原生 collab 跨 Provider 换模 | **未承诺** | 只归一化原生协作，不冒充跨 CodePilot Provider 成功（CP-F14/CP-C7）。 |
| 子代理并发 2 / depth 1 的源码强制点 | **待核** | 文档口径存在（CP-F36），源码常量位置本轮未定位（CP-F37）。 |
| 上游 / 竞品文档事实 | **未重新核对** | §10.2 条目仅经 CodePilot 调研文档转引，本轮未打开上游原文。 |
| CodePilot 运行实测 | **未执行** | 本轮未运行其代码、未跑其测试 / 构建、未登录、未读凭据；本报告所有「已支持」均指仓库公开口径。 |

---

## 15. 访问失败与局限记录

- **本地快照缺失**：`/tmp/codepilot-docs/` 不存在；本文未引用任何本地快照内容。
- **GitHub REST API 限流**：`https://api.github.com/repos/op7418/CodePilot` 返回 403（`API rate limit exceeded`）；未使用 API，改用公开仓库网页与 `raw.githubusercontent.com` 只读文本。
- **列出的 7 个核心文件**（CP-S1～S7）blob 页面与对应 raw 文本本轮均 HTTP 200；源码 blob CP-B1～B7 均 HTTP 200。
- **未覆盖**：CodePilot 的 MCP / Skills / Bridge / Media Studio / 生成式 UI 等模块不在本次对标范围；其 docs/exec-plans、docs/rules 未逐份展开。
- **本工程既有结论**：本报告不修改本工程 `web/`、`shell-android/`、`work/` 任何产品文件；未产生探针代码；未做 git 写操作。
