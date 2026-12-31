# 桌面学习工作台 P0 详细执行方案（2026-12-31）

> **文档性质：代码前 P0 执行方案，仅文档，不含任何产品代码 / 探针代码 / JSON Schema 实体文件落地。**
> **文档编制阶段（截至本方案撰写）：未创建任何实体文件、未登录任何系统、未读取或打印任何凭据、未运行任何第三方代码、未做任何 git 写操作（无 add / commit / push / PR / merge）；最终交付的 git 操作状态由组织者在交付前实测确认。** 本方案经 owner 后续批准后，才进入后续独立 PR 施工（见 §10）；当前所有目录、接口、Schema、测试矩阵均为设计预案，不代表已实现或已验证可行。
>
> 输入调研（已完整阅读，事实锚点以其为准）：
> - `docs/research/desktop-learning-workbench/repo-baseline.md`（仓库基线、既有端口契约、兼容边界）
> - `docs/research/desktop-learning-workbench/runtime-capabilities.md`（Claude Code / Codex / Gemini / DSH / dsh-go / learn-everything 能力核对）
> - `docs/research/desktop-learning-workbench/desktop-vllm-capabilities.md`（Tauri 2 / WSL / Docker / SSH / vLLM 边界）
> - `docs/research/desktop-learning-workbench/learning-sync-security-design.md`（学习闭环、所有权仲裁、可选同步、威胁模型、安全验收）
> - 工程入口：`AGENTS.md`；既有决策：`docs/decisions.md`（ADR-002/003/004/005/008/009/010/011/012/013，及本主题 ADR-014–019 Proposed）。

---

## 1. P0 目标 / 非目标 / 前置停机条件

### 1.1 P0 目标（本阶段要交付什么）

P0 是「**契约 + 纯规则层 + Fake Runtime 闭环**」阶段，目标是把跨进程边界、数据契约、安全纪律和验收门禁冻结到中等工程师可直接施工、无需猜测的程度，并在 **Fake Runtime**（无真实 CLI、无真实账号、无桌面实机、未取得可用 GPU 验证证据）下把规则层与协议层全绿跑通。

1. **冻结跨进程端口契约**：`AgentRuntimePort`、`ExecutionProfile`、`ToolOwnership`、`RunEvent`、`Evidence`、`LearningCheckpoint`、`CardDraft`、`Error/Cancel/Capability/Audit` 的接口形态、JSON Schema 规格、字段必填性、`additionalProperties` 策略、版本协商与未知字段处理规则（§5）。
2. **冻结规则层纯函数规格**：门禁判定、owner 仲裁状态机、证据清洗、合并/冲突规则、幂等去重、脱敏、同步禁区过滤——全部可在无 DOM / 无网络 / 无存储副作用的下单测（对齐 ADR-004 可测纪律）。
3. **交付 Fake Runtime 与其测试矩阵**：以受控假进程模拟事件流、取消、超时、错误、乱序/丢失 seq、背压、非法输入等，在本地闭环 §6 全部用例；证据等级最高到 L2（本地 Fake 进程探针）。
4. **冻结目录与文件边界建议**：新代码独立成域，不与现有 `web/src/`、`shell-android/` 混改（§3）。
5. **冻结后续施工 PR 切分与门禁口径**（§9、§10），明确真实 CLI / 真实账号 / 桌面实机 / GPU 均为分层待验项，禁止用 Fake 结论顶替真实结论。

### 1.2 P0 非目标（本阶段明确不做）

- **不实现真实出站**：不接 Claude Code / Codex / Gemini / DSH 任一真实 CLI；不做真实 OAuth、设备码、令牌交换；不读取任何本机既有凭据文件。
- **不实现桌面壳**：不写 Tauri 2 工程、不打包、不 spawn 侧车二进制；壳侧命令、capabilities、sidecar 参数仅出设计规格。
- **不迁移、不双写数据库**：不读取、不改写现有 IndexedDB（DB v12）；不设计或实施双写、迁移桥梁、ZIP v5 转移动作；P0 不落地任何新持久化存储。
- **不启用同步**：可选 E2EE 同步在 P0 仅在纯函数层验证「字段禁区过滤 + 假设备合并」；不选服务、不选密钥机制、不建传输链路、不启用任何同步开关。
- **不碰 vLLM / GPU**：不拉取镜像、不加载模型、不发起推理请求；vLLM 仅保留远程 Linux GPU 后续探针规划（§7.2）；当前未取得可用 GPU 验证证据，无 GPU / 无证据不宣称完整闭环。
- **不改既有聊天链路行为**：普通聊天 BYOK、Provider 门面、既有成卡/复习/导出/归档链路一行不改动；既有旧聊天域自动成卡策略作为兼容事实保留，不外推到新链路（§2.4、调研 §5.3）。
- **不做 ADR 落地**：与旧 ADR 冲突的复评（桌面壳形态、无云同步复评、人工闸门收紧等）只登记议题，不修改、不覆盖历史 ADR 原文（调研 §4、§13）。
- **不引入 FSRS / Obsidian 数据形态**：调度仍沿用自有 SM-2 变体；学习实体不落 Markdown vault（调研 §3.1）。

### 1.3 前置停机条件（命中任一即停止施工，先回 owner 拍板）

1. **契约冲突未决**：新端口与既有 `KvPort`/`SessionPort`/`CardPort`/`CardAiComposer` 语义无法对齐，或需要绕过既有锚点二分、幂等前缀、软删/级联口径。
2. **凭据边界无法遵守**：Runtime 设计上必须读取聊天 BYOK Key、自定义头或既有会话/卡片数据才能继续；或两套配置/存储/出站通道边界无法遵守，或 §8.5 同 OS 用户侧车隔离残余风险未获 owner 接受。
3. **安全红线无法满足**：路径归一化、命令白名单、secret 禁区、审计脱敏在目标边界上无法实现纯函数可校验的断言。
4. **ADR 冲突未获复评批准**：涉及桌面原生壳形态、可选同步/账号中心、新链路人工闸门收紧等，在 owner 批准相应新 ADR / 方案之前，对应代码不得进主路径。
5. **真实环境结论被提前依赖**：施工需要真实账号、真实 CLI 回调、桌面实机、GPU 才能判定规则正确性——说明规格边界画错，回退到契约层重画，不进入真实环境。
6. **基线门禁非绿**：开工前稳定基线（§9.1）未核对通过，或工作区存在未归属改动。

---

## 2. 统一架构与所有权拓扑

### 2.1 总体拓扑（P0 设计预案）

```
┌─────────────────────────────────────────────────────────────┐
│ DeepChat / Web（学习编排层，独占学习状态与制卡）              │
│  工作区、问答记录、检查点、草稿、卡片、复习调度、教学法判定    │
│  经 web Provider 门面发普通聊天 / 既有 BYOK 模型调用          │
│  端口缝：仅声明 AgentRuntimePort 类型与注入点，P0 不实现出站  │
└───────────────▲───────────────────────────┬─────────────────┘
                │ 仅新端口消息（§5 契约）     │ 禁止：直读/直写 IndexedDB、
                │ 纯数据，无 Shell 拼接串      │ 直连 CardPort/SessionPort/KvPort
┌───────────────┴───────────────────────────▼─────────────────┐
│ PC Runtime（本地执行层，P0 用 Fake Runtime 占位）              │
│  文件读取/项目扫描、Shell/CLI、Git/worktree、PTY、远端编排     │
│  （WSL/Docker/SSH/远程 vLLM 后续层）；归一化事件回注          │
│  禁止：编排制卡、改卡片/调度/草稿、读聊天 Key、灌入二进制/原始回显 │
└───────────────▲─────────────────────────────────────────────┘
                │ 后续 Adapter 接缝（P0 仅设计）
        ┌───────┼───────────────┬───────────────┐
     Claude Code  Codex CLI   Gemini CLI   DSH（可选非核心）
```

### 2.2 硬性纪律清单（施工与评审逐条对照）

1. **普通聊天 BYOK 归 web Provider 门面**：聊天模型调用、双通道（anthropic/openai）凭据、自定义头、能力位短路全部留在现有 `web/src/services/providers/` 体系内；Runtime 不读取、不缓存、不转发聊天 Key，不转发普通聊天消息。
2. **DeepChat / Web 独占学习状态与制卡**：工作区、问答、检查点、草稿、卡片、复习进度、教学法状态、门禁编排归属 Web 侧；Runtime 不持有学习制卡编排，不修改卡片/调度/草稿。
3. **Runtime 只做执行 + 归一事件**：文件 / Shell / Git / worktree / PTY / CLI / WSL / Docker / SSH 执行，以及把结果清洗、归一化为 `Evidence` 引用与 `RunEvent`；文件二进制、命令原始输出、环境变量不进入学习实体（调研 §6.1）。
4. **跨进程只走新端口**：Web↔Runtime 之间只经 §5 定义的新端口消息；禁止 Runtime 直连 IndexedDB / CardPort / SessionPort / KvPort；禁止 Web 侧直连文件系统 / Shell / 子进程。
5. **P0 不迁移 DB、不双写**：既有 DB v12 学习四存储与聊天存储原样保留；新实体的本地存储落点、DB 版本升级在落地设计稿另立议题，P0 不落库。
6. **Adapter 各自独立**：Claude Code、Codex CLI、Gemini CLI、DSH 各自 Adapter 实现同一 `Adapter` 接缝；**DSH 为可选、非核心依赖**；**dsh-go 是桌面壳，不是 Adapter，不得接入出站链路**（调研 §4.6、§5.3）。
7. **工具单 owner**：`web_search` / `read_url`（及后续同类联网工具）在每个会话内只能有一个 owner：`deepchat_tool` / `runtime_native` / `offline`；切换必须是显式操作，切换前结算在途 run；401/403/能力冲突/进程丢失转 `OWNER_BLOCKED`，超时/通道不可用保持当前 owner；所有错误**零自动回退**，不自动换 owner、账号、Provider、工具通道（调研 §8、§5.4）。
8. **人工确认闸门**：新 Runtime 学习链路下所有 CardDraft（`manual` / `semi_auto` / `auto`）在 `sealed` 之后仍须人工 `confirmed` 才转正式 FlashCard；确认前零写入正式存储、不进复习队列、不参与调度（调研 §5.3）。
9. **同步 P0 仅做禁区与假合并**：可选 E2EE 同步在 P0 只验证 schema 字段禁区过滤、双 fixture 假设备合并规则；不选服务、不启用同步、不留传输/密钥实现。
10. **vLLM 只规划远程 Linux GPU 后续探针**：当前未取得可用 GPU 验证证据；无验证证据不宣称完整闭环；CPU / WSL2 仅作开发联调口径，结论单独标注（调研 §4.5、§3.3）。
11. **证据分层不伪造**：代码完成 / 纯函数单测 / 本地 Fake 探针 / 无头冒烟 / 真实模型 / 真实 CLI / 桌面实机 / GPU 实测分层标注；未达层级不写成通过（AGENTS.md §4 约束 5）。

### 2.3 角色定义（WBS 用）

| 角色 | 职责 | P0 阶段是否实际投入 |
|---|---|---|
| Owner | 方案批准、ADR 复评拍板、真实账号/GPU/实机放行 | 仅审批；P0 不产生需要其登录的动作 |
| 架构师 | 契约评审、边界把关、ADR 议题登记 | 参与契约评审 |
| 执行工程师（Web 规则层） | 纯函数规则、fixtures、Fake Runtime 驱动、单测 | P0 主投入 |
| 独立审核 Agent | 复核契约一致性、测试覆盖、禁区断言、回退路径；无问题才放行 | P0 主投入（执行—审核循环） |
| Go 工程师 | 后续 Go Runtime 生命周期与 Adapter 实现 | P0 仅读规格，不写码 |
| 桌面壳工程师 | 后续 Tauri 2 壳、capabilities、sidecar 接线 | P0 仅读规格，不写码 |
| 真机 / 真实模型验收人 | 后续 L3–L5 层级验收 | P0 不投入 |

### 2.4 与既有链路的兼容边界（不外推）

- 旧聊天域沿用历史全局策略与会话覆盖位，存在自动 / 半自动成卡直入正式卡或先入候选的旧行为；该口径仅作旧域兼容事实保留，**不得**作为新 Runtime 学习链路绕过人工闸门的依据（调研 §5.3）。
- 既有 `ConfirmedDraft` / `InteractiveCandidate` / `SvgJob` 内存态、归档 v5（兼容 v3）、既有脱敏函数 `sanitizeText` / `sanitizeUrl`、证据归集 `collectWebSources` 是新规则层的参照基准；规则层只移植/对齐语义，不复制浏览器依赖。

---

## 3. 独立目录与文件建议（当前仅建议，一律不创建）

> 以下为落地 PR 的目录预备；P0 不创建、不初始化、不写任何占位实现。命名与分层在契约 PR 中最终冻结。现有 `web/src/`、`shell-android/` 不得混入新域代码。未来目录落地时，由对应 PR 回写 `AGENTS.md` §2 目录地图；P0 不改 `AGENTS.md`。

| 建议路径 | 归属 | 职责 | 与既有边界 |
|---|---|---|---|
| `desktop-shell/` | 后续桌面壳 PR | Tauri 2 Rust 侧壳代码、capabilities/permission 清单、sidecar 启动接线、窗口/对话框最小集成；零业务规则 | 与 `shell-android/` 并列，互不引用；壳不承载聊天/学习编排 |
| `runtime-go/` | 后续 Go Runtime PR | Go 侧进程生命周期、端口服务端、Adapter 注册位、PTY/子进程回收、白名单命令与参数结构、路径归一化校验 | 不 import web 源码；不直连浏览器存储 |
| `contracts/runtime/v1/` | 契约 PR（P0 最先落地） | 跨进程端口契约：JSON Schema、类型声明、错误码枚举、枚举值表、版本协商规则；纯函数校验器随 PR 落地 | 与既有 `web/src/learning/ports/` 并列，不修改既有端口文件 |
| `fixtures/runtime/v1/` | 契约 PR | 合法 / 非法 / 边界 fixture：正常事件序列、乱序/重复/丢失 seq、未知字段、malformed JSON、超大输出、注入样本、路径逃逸样本、假设备合并样本 | 不进运行时产物；不携带任何真实凭据 |
| `work/desktop-runtime/` | 探针与证据（后续） | 无头/本地探针脚本、Fake 进程日志、验收证据截图；口径沿用既有 `work/` 纪律，不进交付包 | 与既有 `work/` 探针并列，证据分层标注 |
| `web/src/runtime/`（建议最小端口接线位） | 后续 Web 接线 PR | 仅端口类型声明、`AgentRuntimePort` 注入缝、owner 状态机纯函数与既有编排的适配位；P0 阶段只允许类型/规则对齐，不实现出站 | 与 `web/src/learning/`、`web/src/services/providers/` 单向依赖：规则层不反向 import Provider/组件/存储 |

**禁止**：在 `web/src/` 既有聊天/学习目录内直接新增 Runtime 调用；在 `shell-android/` 内增加桌面壳代码；在 `contracts/` 之外散落 Schema 副本；把 fixture 或探针产物打入 `deliver/`。

---

## 4. 工作包 WBS

> 每个工作包给出：负责人角色、依赖、输入、步骤、产出、测试、退出条件、回退。P0 实际施工只覆盖 WP-0 ~ WP-3 与 WP-7 ~ WP-8 的纯函数/Fake 部分；WP-4 ~ WP-6、WP-9 的真实层级为后续 PR 预留规格。

### WP-0　基线核对与本方案评审

- **负责人角色**：架构师 + 独立审核 Agent
- **依赖**：本方案 §1–§10；四份调研；`AGENTS.md` 硬约束
- **输入**：稳定基线提交哈希、`git status --porcelain`、既有门禁口径（调研 §5.1）
- **步骤**：
  1. 只读核对基线提交、工作区干净度、既有 Web 门禁口径（`type/lint/test/build` 口径，数字以当次实测为准，不写死通过数）。
  2. 逐条核对本方案 §1.3 停机条件是否命中。
  3. 评审契约方向与所有权边界，登记 ADR 复评议题清单。
- **产出**：基线核对记录（入 `work/desktop-runtime/` 证据，后续 PR）；本方案评审结论；ADR 议题清单。
- **测试**：评审 checklist 逐项 PASS/FAIL；无未登记冲突。
- **退出条件**：基线干净、无停机条件命中、方案经 owner 批准进入契约 PR。
- **回退**：若发现停机条件命中，停止后续 WP，方案退回 owner 修订。

### WP-1　跨进程契约定义与 Schema（纯规格）

- **负责人角色**：执行工程师（规则层）；架构师评审
- **依赖**：WP-0；调研 §1（既有端口映射）、§3（概念映射）、学习闭环 §4（实体不变量）
- **输入**：既有 `KvPort/SessionPort/CardPort/CardAiComposer` 方法面；既有实体字段（`FlashCard/CardGroup/LearningWorkspace/LearningQa`、`ConfirmedDraft`）；既有错误码口径（`timeout/provider_error/empty_output/invalid_output`）
- **步骤**：
  1. 冻结 §5.1 全局约定（schemaVersion、ID/seq/time/revision/hash/idempotency、additionalProperties、版本协商、敏感禁区）。
  2. 逐接口定义方法签名、请求/响应/错误形态（§5.2–§5.11）。
  3. 按 §5.1.5 骨架为每个实体落地 JSON Schema（RunEvent 完整示例见 §5.1.5；其余实体按 §5.3–§5.11 字段表转写），明确必填字段、枚举闭集、哈希与幂等键规则。
  4. 标注与既有锚点二分（`chat:` / `learning:` 前缀、`sessionId/questionMessageId/replyMessageId` vs `workspaceId/qaRecordId`）的对齐点。
- **产出**：`contracts/runtime/v1/` 规格（后续 PR 落地）；fixture 清单（合法/非法/边界）。
- **测试**：契约评审无歧义；每个必填字段有正反 fixture 对应；未知字段/版本协商规则有断言规格。
- **退出条件**：架构师 + 独立审核 Agent 双签；无「待猜测」字段；错误码枚举闭集。
- **回退**：契约与既有端口冲突不可调和时，回 §1.3 停机，不强行扩字段。

### WP-2　规则层纯函数（门禁 / 仲裁 / 清洗 / 合并 / 幂等 / 脱敏 / 禁区）

- **负责人角色**：执行工程师（规则层）；独立审核 Agent 复核
- **依赖**：WP-1 契约冻结
- **输入**：既有 `cardEligibility.ts` 门槛、`cardEvidence.ts` 清洗、`srs.ts` 调度口径、既有脱敏 `collector.ts`、调研 §5.2 门禁顺序、§8 仲裁状态机、§7.4 合并总则、§10.2 脱敏规则
- **步骤**：
  1. 门禁判定纯函数：通道就绪性 → 回合完成态 → 证据充分性 → 教学阶段 → 复述闭环 → 净化通过 → 结构契约（调研 §5.2 顺序），输出唯一 `gateStatus` + `reasonCode`。
  2. owner 仲裁状态机纯函数：`UNASSIGNED/DEEPCHAT_TOOL/RUNTIME_NATIVE/OFFLINE/OWNER_BLOCKED`，给定当前状态、事件、就绪标志、显式操作标志，输出下一状态与 reasonCode；错误事件不错误自动换 owner/account/Provider/Adapter，仅确定性进入 `OWNER_BLOCKED` 或保持当前 owner，退出阻塞须人工确认。
  3. 证据清洗纯函数：剥离 thinking/签名/密文/工具错误载荷；非 HTTP(S) 来源拒绝；空内容不产生 Evidence。
  4. 合并纯函数：不可变记录只追加；按 `versionVector` 严格支配自动应用、等值去重、分叉转人工；调度字段本机进度优先、只补空；墓碑优先于实体复活。
  5. 幂等纯函数：等值向量重放跳过；严格后继应用一次；分叉进入冲突清单；`revision` 不参与比较。
  6. 脱敏纯函数：剔除 Authorization/Cookie/Bearer/`sk-`/令牌/私钥形态；审计/诊断 URL 降 origin，Evidence 完整 URL 按 §5.6 校验保留；明细截断。
  7. 同步禁区过滤纯函数：白名单驱动打包，禁区字段在 schema 层拒绝入包（§8.3）。
- **产出**：规则层纯函数集（后续契约 PR / 规则 PR 落地）；**P0 规则层固定 TS/Node 单测**；Go 仅为后续等价适配，不在 P0 单测范围。
- **测试**：§6 矩阵中纯函数可达用例全部 L1 绿；既有 Eligibility 拒绝用例不被新门禁放宽；旧聊天链路直入策略不外推。
- **退出条件**：纯函数零 DOM/网络/存储 import（结构测试可扫描）；独立审核 Agent 复核通过。
- **回退**：规则需要副作用才能判定时，拆出适配层接缝，规则层保持纯函数。

### WP-3　Fake Runtime 与本地闭环探针（随 PR1 交付）

- **负责人角色**：执行工程师（规则层，TS/Node）；独立审核 Agent 复核
- **依赖**：WP-1 契约；WP-2 规则层
- **输入**：§6 测试矩阵；`fixtures/runtime/v1/`；受控假适配器（不触网、不读真实配置根）；Fake Runtime 与 L2 用例归入 PR1（§10.2）
- **步骤**：
  1. 实现 Fake Runtime：按脚本化 fixture 产出 `RunEvent` 序列；可注入重复/乱序/丢失 seq、malformed JSON、超大输出、取消、超时、错误码。
  2. 实现 Fake 进程生命周期：启动 / 取消 / 超时回收 / 僵尸巡检；事件按 seq 回流与校验。
  3. 跑 §6 全部用例，记录证据（输入 fixture、预期断言、实际结果、证据层级）。
  4. 输出边界：Fake 不接触真实 CLI、真实账号、真实文件系统受控根之外的路径。
- **产出**：Fake Runtime 实现（后续 PR）；`work/desktop-runtime/` 本地探针证据（L2）。
- **测试**：§6 矩阵 P0 范围内（L1/L2）全部 PASS；失败用例有对应 reasonCode 与审计事件。
- **退出条件**：矩阵全绿；无用例依赖真实环境；独立审核 Agent 复核 Fake 未越界。
- **回退**：Fake 无法模拟的边界，标注为真实环境待验（§7、§11），不用 mock 顶替。

### WP-4　Go Runtime 生命周期骨架（P0 仅规格，不写码）

- **负责人角色**：Go 工程师（后续）；架构师评审
- **依赖**：WP-1 契约；调研 §2（Tauri/侧车边界）、vLLM 调研 §4.2–§4.4
- **输入**：进程启动/取消/超时/回收口径；PTY 与子进程生命周期接缝；白名单命令 + 结构体参数；路径归一化校验；审计事件落本地。
- **步骤（后续 PR）**：生命周期服务端；端口消息编解码；Adapter 注册位；退出/空闲超时/断线重连回收；僵尸巡检；看门狗预算。
- **产出（后续 PR）**：`runtime-go/` 骨架；Go 侧为 TS/Node 规则层的后续等价适配，其单测随后续层级交付；本地进程探针证据。
- **测试（后续层级）**：L2 进程探针覆盖取消/超时/回收；L3 桌面冒烟。
- **退出条件（后续）**：生命周期用例在本地进程闭环；无直连浏览器存储。
- **回退**：Go 侧不可测项退回契约层重画边界。

### WP-5　桌面壳骨架（P0 仅规格，不写码）

- **负责人角色**：桌面壳工程师（后续）；架构师评审
- **依赖**：WP-4 规格；调研 §1（Tauri 2 capabilities/scope/sidecar/shell/FS/localhost 边界）
- **输入**：最小权限清单；唯一放行侧车（Go Runtime）；不配置 `remote.urls`；自研命令白名单登记；聊天窗与学习窗 capability 分栏。
- **步骤（后续 PR）**：Tauri 2 工程骨架；capability/permission 清单；sidecar 接线；参数静态位 + 正则 validator；前端资产本地打包加载。
- **产出（后续 PR）**：`desktop-shell/` 骨架；无头冒烟证据。
- **测试（后续层级）**：L3 冒烟：无 pageerror/控制台错误；侧车 spawn 与参数拦截行为符合预期。
- **退出条件（后续）**：壳零业务规则；scope 实现侧二次校验有断言覆盖。
- **回退**：壳能力不足时，该能力留在 Runtime 侧，不向壳下移规则。

### WP-6　Adapter 接缝与各 Adapter 规格（P0 仅设计，不实现）

- **负责人角色**：架构师；后续各 Adapter 工程师
- **依赖**：WP-1 契约；调研 §1–§5（Claude Code / Codex / Gemini / DSH / dsh-go 事实与未知项）
- **输入**：各 CLI 登录方式、配置根隔离 seam、headless/非交互入口、事件流、结构化输出、MCP/Hooks、多账号隔离未知项（调研 §8.3 待验证清单）。
- **步骤（后续 PR 每个 Adapter 独立）**：统一 `Adapter` 接缝（能力探测、启动 run、取消、事件归一、错误归一、配置根隔离）；逐 Adapter 映射官方事实与待验证项；DSH 标可选非核心；dsh-go 排除出 Adapter 位。
- **产出（后续 PR）**：Adapter 规格文档；每 Adapter 独立 PR。
- **测试（后续层级）**：L4 真实 CLI 回归（有凭据、经 owner 放行）；未证实能力不写成可用。
- **退出条件（后续）**：Adapter 接缝与 §5.10 一致；凭据不回流；零自动回退。
- **回退**：某 CLI 官方能力不可达，标未知，不接入。

### WP-7　外部版本与能力探测计划（无登录 / 无秘密）

- **负责人角色**：执行工程师（规则层）；独立审核 Agent
- **依赖**：调研 runtime-capabilities.md、desktop-vllm-capabilities.md
- **输入**：CLI/Tauri/Go/PTY/WSL/Docker/SSH/vLLM 官方事实清单与「待 P0 契约探针验证」项
- **步骤**：见 §7 探测矩阵；P0 只做版本存在性、命令 `--help`/`--version` 级别的无秘密探测与规格登记；真实账号、GPU、主机连接另层且须 owner 批准。
- **产出**：探测清单与结果台账（`work/desktop-runtime/`，后续）；未证实项转入 §11。
- **测试**：探测动作不产生登录态、不读凭据文件、不触网到凭据端点。
- **退出条件**：每项探测有「已证实 / 未知 / 待真实环境」三档标注。
- **回退**：探测源不可达时记录失败方式，不用二手资料替代。

### WP-8　同步禁区与假合并纯函数验证（P0 不启用同步）

- **负责人角色**：执行工程师（规则层）；独立审核 Agent 复核
- **依赖**：WP-2 合并/幂等/脱敏；调研 §7（同步范围/禁区/合并/墓碑/重放/离线队列）
- **输入**：字段禁区表；双 fixture 假设备；墓碑样本；离线队列样本。
- **步骤**：
  1. 禁区过滤：秘密、依赖、缓存、本地路径、队列态、未封存草稿/编辑缓冲不入包。
  2. 假合并：不可变记录追加；向量等值去重、严格后继应用、分叉转人工；快照冲突标记；调度本机优先；墓碑优先；批次失败整批回滚（假内存态，不落真实库）。
  3. 墓碑防复活：未达在册确认 / 世代替换条件不物理清理；离线旧记录到达不复活已删实体。
- **产出**：禁区/合并纯函数单测（L1）；假设备演示 fixture。
- **测试**：§6 矩阵 F 组全部 L1 绿。
- **退出条件**：无任何同步传输/密钥/服务端代码；规则可独立于同步实现测试。
- **回退**：合并规则需要真实存储事务时，拆为后续存储 PR，P0 只保留纯函数规格。

### WP-9　验收门禁与证据分层汇总（持续）

- **负责人角色**：独立审核 Agent；架构师
- **依赖**：WP-1 ~ WP-8
- **输入**：§9 门禁口径；既有四层验收纪律（调研 §5.4、§12.4）
- **步骤**：按层级收集证据；复核「未达层级不写成通过」；维护待验清单（§11）。
- **产出**：P0 验收结论；后续 PR 门禁建议。
- **测试**：证据标注与实际层级一致。
- **退出条件**：P0 范围 L1/L2 全绿；L3+ 全部单列待验。
- **回退**：发现证据层级混用，退回对应 WP 重测。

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
| ID 前缀正则 | 逐实体锁定：`runevt_`（RunEvent id）、`run_`（runId）、`evid_`（Evidence id）、`ckpt_`（Checkpoint id）、`draft_`（CardDraft id）、`audit_`（Audit id）、`err_`（Error id，独立前缀，不挂靠事件/回执）、`cancel_`（Cancel requestId）、`acct_ref_`（accountRef）、`prof_`（profileId）、`offq_`（OfflineQueueItem itemId）、`tomb_`（Tombstone tombstoneId）；统一正则 `^<prefix>[0-9A-Za-z]{8,}$`；ULID/UUIDv7 风格，一经生成不可变，不跨域复用 |
| `runId` | 所属运行标识；与 `seq` 组成事件唯一键 `(runId, seq)`；事件只在所属 run 内有意义 |
| `seq` | 每个 run 内整数单调递增；事件流按 `(runId, seq)` 校验重复、乱序、丢失；同 `(runId, seq)` 的 `profileHash` 与 `sourceHash` 任一不一致即判 `SEQ_CONFLICT`（§5.5） |
| 时间 | 各实体独立定义自身时间字段（`occurredAt` / `extractedAt` / `sealedAt` / `requestedAt` / `at` / `linkedAt` 等，epoch ms 整数）；**不存在**统一继承的 `createdAt` 基类字段；时间捕获后不可被后续记录覆盖；不使用可被对端回写的时钟字段作为判定依据 |
| `revision` | 仅追加型 / 实体型消息（RunEvent/Evidence/Checkpoint/CardDraft/FlashCard/Tombstone 等）携带；每实体整数 ≥1，**本地单调递增**；不参与跨设备 LWW 裁决（同步因果判定见 §5.11）；同键等值向量重放幂等跳过。ToolOwnership 状态快照、Cancel 等请求/回执消息豁免 `revision`，不强制该字段 |
| `hash` | `sourceHash` / `evidenceHash` / `profileHash` 为规范归一化载荷的 sha256 十六进制，格式 `sha256:<64hex>`；内容变动哈希必变；成卡瞬间冻结 |
| `idempotencyKey` | 沿用既有前缀规则：`learning:<workspaceId>:<qaRecordId>:<r>:<hash>`；聊天域 `chat:` 前缀不互通；同键命中既有记录复用，不新建重复实体；被 `discarded` 草稿的幂等键不得被后续新草稿静默复用（§5.8） |
| 锚点 | 二分锚点复用既有 `CardSourceRef` 字段名：`kind: 'chat'|'learning'`；聊天域 `sessionId/questionMessageId/replyMessageId/branchPath?`；学习域 `workspaceId`。**Runtime 学习锚点（RunEvent anchor）`qaRecordId` 必填**；复用 `CardSourceRef` 的实体（CardDraft 等）`qaRecordId` 仍可选；条件必填与跨域禁配见 §5.1.5 Schema `if/then` |

#### 5.1.3 大小 / 深度 / 缓冲上限（确定阈值，供断言）

- **JSON 嵌套深度上限 32**：解码时对象/数组嵌套超过 32 层即拒绝，码 `CONTRACT_MALFORMED_JSON`；深度按解析树计数。
- **消息 / 事件缓冲确定上限**：单条消息载荷 ≤ `maxOutputBytes`（画像预算，默认 2 MB）；事件流待序缓冲 ≤ 1024 条事件；超预算按 §6 FT-A13 拒绝并终止当前 run，不无限缓冲。
- **字段长度 / 数组上限（固定值，落地 Schema 据此补 `maxLength` / `maxItems`）**：

| 类别 | 上限 | 说明 |
|---|---|---|
| ID / 引用句柄（`runId`/`evid_`/`draft_` 等） | 64 字符 | 前缀 + 主体；`idempotencyKey` 200 字符 |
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
| `requiredCapabilities` | 9 项 | 必需能力闭集，闭集外拒绝 |
| `capabilities`（能力位布尔集合） | 9 项 | 九项能力布尔位，与 required/报告口径一致 |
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
      "enum": ["chat_turn", "review", "retell", "scan_result", "gate_decision", "draft_lifecycle", "account_attach", "owner_switch", "sync_event"]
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
        "kind": { "type": "string", "enum": ["summary", "evidence", "scan", "audit"] },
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

**链路标记 `chainKind` 纪律**：新 Runtime 链路只接受 `runtime_learning`；`legacy_chat` / `legacy_learning` 仅服务旧聊天链与旧学习链的既有 digest / 旧自动成卡；旧钩子与旧策略只接受旧链标记，`runtime_learning` 回合不触发旧 digest、不产生旧卡（§6 FT-A17）。

### 5.2 `AgentRuntimePort`（运行时端口）

**职责**：Web 侧持有的运行时抽象接缝；P0 仅类型与注入缝，服务端由 Fake Runtime（TS/Node，PR1）实现；Go Runtime 为后续等价适配。Runtime 不回传学习编排能力，不回传存储读写。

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
- **背压**：流设缓冲上限；消费方滞后台服务端暂停产出，不无限缓冲；超预算按 §6 FT-A13 终止当前 run；背压期间不得丢弃已合法入队的小事件。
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
| | `kind` | string | 是 | — | `claude_code` / `codex` / `gemini` / `dsh` / `byok` |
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

**标识类型别名**：`RunId = string`（`run_`）、`AdapterId = string`（闭集 `adapter_claude_code` / `adapter_codex` / `adapter_gemini` / `adapter_dsh`）、`EvidenceId = string`（`evid_`）、`CancelReasonCode = string`（§5.9 闭集）。`dsh-go` 不在 AdapterId 枚举内。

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
  "timeouts": { "startMs": 30000, "turnMs": 120000, "idleMs": 60000, "totalMs": 600000 },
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
| `adapterId` | string | 是 | — | 闭集：`adapter_claude_code` / `adapter_codex` / `adapter_gemini` / `adapter_dsh`(optional)；dsh-go 不在枚举内；闭集外拒绝 |
| `modelRef` | string | 是 | — | 中性模型引用；`adapter-defined` / `default`，或 Adapter 注册标识，正则 `^(adapter-defined|default|[a-z0-9][a-z0-9-]{1,63})$`；P0 不绑定具体线上模型名 |
| `toolOwner` | string | 是 | — | `deepchat_tool` / `runtime_native` / `offline`（§5.4）；与账号能力声明一致 |
| `accountRef` | string \| null | 否 | `null` | `^acct_ref_` 前缀；仅元数据引用，不含秘密 |
| `capabilities` | object | 是 | — | 九项布尔请求位，闭集与 `requiredCapabilities`/`AccountRefMetadata.capabilities`/`CapabilityReport` 对齐：`tools` / `files` / `speech` / `headless` / `streaming` / `structuredOutput` / `mcp` / `hooks` / `sessionResume`；能力位短路，不先发起再丢弃；最终裁决口径见 §5.9 能力裁决 |
| `requiredCapabilities` | string[] | 是 | `[]` | 必需能力闭集：`tools` / `files` / `speech` / `headless` / `streaming` / `structuredOutput` / `mcp` / `hooks` / `sessionResume`；闭集外拒绝；任一必需能力在三源裁决中 unknown/false/不一致即阻塞（§5.9） |
| `timeouts` | object | 是 | — | `{ startMs, turnMs, idleMs, totalMs: integer ≥0 }`；超时归 `RUN_TIMEOUT`，不自动重试 |
| `budget` | object | 是 | — | `{ maxTurns: integer ≥1, maxOutputBytes: integer ≥1 }`；同时是 §5.1.3 缓冲/大小上限口径 |
| `workdirScope` | object | 是 | — | `{ root: string, allowList: string[] }`；`root` 相对受控父目录 `<workspaceRoot>` 解析（基准根由 Web 端口注入，不允许画像自填绝对根）；归一化后必须仍在受控父目录内；绝对路径 / `..` / 符号链接越界拒绝，码 `PATH_FORBIDDEN` |
| `envAllowList` | string[] | 是 | `[]` | 显式白名单；未列出的环境变量不得传入子进程；禁止秘密环境变量；受控根内 `.env` 及向上查找的秘密文件在 Adapter 启动前探测并拒绝（§6 FT-C10） |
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
| `OWNER_CONFLICT` | **拒绝切换、当前状态不变**（保持原 owner/state），不转 `OWNER_BLOCKED`；master 侧对应口径由 master 作者修正，P0 不改为阻塞态 |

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

- 完整 Schema 见 §5.1.5；`kind` 闭集：`chat_turn` / `review` / `retell` / `scan_result` / `gate_decision` / `draft_lifecycle` / `account_attach` / `owner_switch` / `sync_event`；未知类型读取拒绝。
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

### 5.8 `CardDraft`（卡片草稿）

```json
{
  "schemaVersion": "runtime/v1",
  "id": "draft_01J...",
  "checkpointId": "ckpt_01J...",
  "proposedKind": "qa",
  "front": "...",
  "backText": "...",
  "backBlocks": [],
  "cloze": null,
  "tags": ["机器学习"],
  "source": {
    "kind": "learning",
    "workspaceId": "ws_01",
    "qaRecordId": "qa_02",
    "sourceHash": "sha256:...",
    "sourceRefs": [],
    "webSources": [],
    "capturedAt": 1735689600000
  },
  "images": [],
  "lineage": [],
  "composer": "semi_auto",
  "status": "sealed",
  "sealedAt": 1735689600000,
  "idempotencyKey": "learning:ws_01:qa_02:3:9f2c...",
  "revision": 1
}
```

| 字段 | 类型 | 必填 | 默认 | 枚举 / 规则 |
|---|---|---|---|---|
| `id` | string | 是 | — | `^draft_[0-9A-Za-z]{8,}$` |
| `checkpointId` | string | 是 | — | 来源检查点；缺失不得确认，码 `CHECKPOINT_MISSING` |
| `proposedKind` | string | 是 | — | `qa` / `cloze` / `diagram`，沿用既有 `CardKind` |
| `front` | string | 是 | — | 正面文本 |
| `backText` | string | 是 | `""` | 背面文本 |
| `backBlocks` | `BlockSnapshot[]` | 是 | `[]` | 复用既有 `BlockSnapshot`：`{ type:'text', text, citations? }` / `{ type:'thinking', thinking }` / `{ type:'view', kind, title?, alt?, src?, svg? }` |
| `cloze` | `ClozeState` \| null | 否 | `null` | 复用既有 `ClozeState { slots: ClozeSlot[] }`，`ClozeSlot { key, answer, hint }`；非 `cloze` 卡型为 `null` |
| `tags` | string[] | 是 | `[]` | 标签 |
| `source` | `CardSourceRef` | 是 | — | 复用既有 `CardSourceRef`：`{ kind, sessionId?, questionMessageId?, replyMessageId?, branchPath?, workspaceId?, qaRecordId?, sourceHash, sourceRefs: SourceQuote[], webSources?: CardWebSource[], capturedAt }`；不另造 `anchor` / `sourceKind` / `quote` / `sources` 映射 |
| `images` | `CardImageRef[]` | 否 | `[]` | 复用既有 `CardImageRef { fileId, name, mime }`；只存引用不复制二进制；对端缺原件时显示占位与孤儿标记，不伪造成可显示（§6 FT-E12） |
| `composer` | string | 是 | — | `manual` / `semi_auto` / `auto`；`manual` 的 AI 调用次数必须为 0；`composer` 不构成免确认依据 |
| `status` | string | 是 | `draft` | `draft`（编辑瞬态）/ `sealed`（封存）/ `confirmed` / `discarded`；仅 `confirmed` 转 FlashCard |
| `sealedAt` | integer \| null | 否 | `null` | `status` 为 `sealed` / `confirmed` 时必填非 null；`draft` 时必须为 `null`；未封存草稿不进同步包、不入正式存储，码 `DRAFT_NOT_SEALED` |
| `lineage` | string[] | 是 | `[]` | 旧 draft ID 链（本草稿由哪些既有草稿修订而来）；元素为 `draft_` 前缀 ID；新增修改生成新草稿 ID 时把旧 ID 追加进新草稿 `lineage` |
| `idempotencyKey` | string | 是 | — | `learning:<workspaceId>:<qaRecordId>:<r>:<hash>`；聊天域 `chat:` 前缀不互通 |
| `revision` | integer | 是 | — | ≥1 本地单调递增 |

**生命周期规则**：
- 可回溯到唯一检查点；`confirmed` 前不进复习队列、不参与调度；AI 重写不改原始锚点、`sourceHash` 与幂等键；检查点/证据缺失的草稿不得确认。
- `sealed` 后**不可回退**到 `draft`；封存后如需修改，必须生成**新 draft ID** 并经 `lineage`（引用旧草稿 ID）关联；原草稿保持 `sealed`/`discarded`。
- `discarded` 草稿的幂等键 / 指纹不得被后续新草稿静默复用；丢弃草稿级联取消关联子草稿。

### 5.9 `Error` / `Cancel` / `CapabilityReport` / `Audit`

#### Error

```json
{
  "schemaVersion": "runtime/v1",
  "id": "err_01J...",
  "code": "OWNER_BLOCKED_ERROR",
  "message": "sanitized short message",
  "retryable": false,
  "owner": "runtime",
  "runId": "run_01J...",
  "seq": 17,
  "traceRef": "audit_01J...",
  "revision": 1
}
```

| 字段 | 类型 | 必填 | 默认 | 枚举 / 规则 |
|---|---|---|---|---|
| `id` | string | 是 | — | `^err_[0-9A-Za-z]{8,}$`（错误事件独立标识，不挂靠事件/回执） |
| `code` | string | 是 | — | 错误码闭集（见下）；闭集外拒绝；阻塞转移类 `code=OWNER_BLOCKED_ERROR` |
| `message` | string | 是 | `""` | 必须脱敏；不含命令行全文、环境变量、回显正文 |
| `retryable` | boolean | 是 | `false` | 由规则层判定；通道类错误不触发自动切换 |
| `owner` | string | 是 | — | `web` / `runtime` / `adapter` |
| `runId` | string \| null | 否 | `null` | 关联运行 |
| `seq` | integer \| null | 否 | `null` | 关联事件序号 |
| `traceRef` | string \| null | 否 | `null` | 审计事件引用 |
| `revision` | integer | 否 | — | 实体型消息携带；请求/回执豁免（§5.1.2） |

- **Error 无 `reasonCode` 字段**：阻塞转移时 `Error.code=OWNER_BLOCKED_ERROR`；触发阻塞的原始通道码（401/403/进程丢失等）只记审计 `reasonCode`，不在 Error 上回挂。
- **`RawError`（Adapter 内部最小脱敏类型，不进跨进程契约）**：字段仅 `adapterId` / `nativeCode` / `exitCode` / `signal` / `sanitizedMessage` / `detailRef`；不含原始 stderr、stdout 回显、命令行全文；Adapter 内部归一为跨进程 `Error` 后才出边界。

**错误码闭集（落地时冻结，闭集外值拒绝）**；`OWNER_BLOCKED` 仅为 §5.4 状态名，不作为错误码：
- 契约类：`CONTRACT_VERSION_UNSUPPORTED` / `CONTRACT_FIELD_MISSING` / `CONTRACT_FIELD_UNKNOWN` / `CONTRACT_ENUM_UNKNOWN` / `CONTRACT_MALFORMED_JSON` / `SECRET_FIELD_FORBIDDEN`
- 执行类：`RUN_TIMEOUT` / `RUN_CANCELLED` / `RUN_PROCESS_LOST` / `OUTPUT_TOO_LARGE` / `PATH_FORBIDDEN` / `COMMAND_FORBIDDEN` / `INJECTION_REJECTED`
- 通道/能力/仲裁类：`AUTH_UNAUTHENTICATED`（401）/ `AUTH_FORBIDDEN`（403）/ `CHANNEL_UNAVAILABLE` / `OWNER_UNASSIGNED` / `OWNER_CONFLICT` / `OWNER_BLOCKED_ERROR` / `CREDENTIAL_ROOT_CROSS_ACCESS` / `CAPABILITY_UNSUPPORTED`
- 业务类：`EVIDENCE_BROKEN` / `CHECKPOINT_MISSING` / `DRAFT_NOT_SEALED` / `GATE_DENIED` / `EMPTY_TEXT` / `SEQ_CONFLICT` / `RESTORE_INVALID`

#### Cancel

```json
{
  "schemaVersion": "runtime/v1",
  "requestId": "cancel_01J...",
  "runId": "run_01J...",
  "reasonCode": "USER_REQUEST",
  "requestedAt": 1735689600000,
  "acknowledged": false
}
```

| 字段 | 类型 | 必填 | 默认 | 枚举 / 规则 |
|---|---|---|---|---|
| `requestId` | string | 是 | — | `^cancel_[0-9A-Za-z]{8,}$`，取消幂等键；同 `requestId` 重复取消幂等回执 |
| `runId` | string | 是 | — | 被取消运行 |
| `reasonCode` | string | 是 | — | 单值枚举：`USER_REQUEST` / `TIMEOUT` / `PARENT_CLOSED` / `ERROR`；示例取单值，不用 `|` 表达式 |
| `requestedAt` | integer | 是 | — | epoch ms（本实体自有时间字段） |
| `acknowledged` | boolean | 是 | `false` | 服务端回收确认回执 |

- 取消后进行中 turn 不记结果；子进程/PTY 回收口径由后续 Runtime PR 实测；取消事件本身进审计。

#### CapabilityReport（能力报告，命名与端口签名统一）

能力三态：未探测不得写 `false`。每项能力用 `supported`（`true` 支持 / `false` 明确不支持 / `null` 未知未探测）+ `observed`（本次是否实测观察到）双字段表达。

```json
{
  "schemaVersion": "runtime/v1",
  "adapterId": "adapter_claude_code",
  "adapterVersion": null,
  "platform": "windows",
  "capabilities": {
    "tools": { "supported": null, "observed": false },
    "files": { "supported": null, "observed": false },
    "speech": { "supported": null, "observed": false },
    "headless": { "supported": null, "observed": false },
    "streaming": { "supported": null, "observed": false },
    "structuredOutput": { "supported": null, "observed": false },
    "mcp": { "supported": null, "observed": false },
    "hooks": { "supported": null, "observed": false },
    "sessionResume": { "supported": null, "observed": false }
  },
  "limits": { "stdinBytes": null, "maxOutputBytes": null },
  "probedAt": null,
  "unknowns": ["headless 真机可达性", "多账号隔离"]
}
```

| 字段 | 类型 | 必填 | 默认 | 规则 |
|---|---|---|---|---|
| `adapterId` | string | 是 | — | 同 §5.3 枚举 |
| `adapterVersion` | string \| null | 是 | `null` | 探测前为 `null`，不得臆造版本号 |
| `platform` | string | 是 | — | `windows` / `macos` / `linux` |
| `capabilities` | object | 是 | — | 九项闭集：`tools` / `files` / `speech` / `headless` / `streaming` / `structuredOutput` / `mcp` / `hooks` / `sessionResume`；每项 `{ supported: true\|false\|null, observed: boolean }`；`observed=false` 时 `supported` 必须为 `null`；不得把未探测项标 `false` |
| `limits` | object | 是 | — | `stdinBytes` / `maxOutputBytes` 未探测为 `null` |
| `probedAt` | integer \| null | 是 | `null` | 最近探测时间 |
| `unknowns` | string[] | 是 | `[]` | 未证实能力清单 |

- 能力按探测结果声明，不比较版本号臆测能力；`supported=null` 项进入 `unknowns`，后续真实探针核实后再置 `true/false`。
- **能力裁决（三源取交，非任一声明放行）**：`effective = 画像请求 ∩ 账号允许 ∩ 探针 supported===true`；必需能力任一来源 `unknown` / `false` / 三源不一致 → 错误码 `CAPABILITY_UNSUPPORTED`、状态转入 `OWNER_BLOCKED`（不使用 `OWNER_BLOCKED_ERROR` 作为能力失败码），入口禁用、零出站（§6 FT-D14）。

#### Audit（`AuditEvent`）

```json
{
  "schemaVersion": "runtime/v1",
  "id": "audit_01J...",
  "at": 1735689600000,
  "deviceId": "device_local",
  "sessionRef": "hash:abc123",
  "eventType": "owner_switch",
  "subjectRef": { "kind": "session", "id": "sess_01J..." },
  "outcome": "blocked",
  "reasonCode": "OWNER_CONFLICT",
  "ownerMode": "runtime_native",
  "accountAlias": "alias-only",
  "detail": "脱敏短文本",
  "revision": 1
}
```

| 字段 | 类型 | 必填 | 默认 | 枚举 / 规则 |
|---|---|---|---|---|
| `id` | string | 是 | — | `^audit_[0-9A-Za-z]{8,}$`；Audit 标识字段统一为 `id`（旧名 `eventId` 仅为语义别名，Schema 转写以 `id` 为准） |
| `at` | integer | 是 | — | epoch ms（本实体自有时间字段） |
| `deviceId` | string | 是 | — | 本地设备标识；不含密钥材料 |
| `sessionRef` | string \| null | 否 | `null` | 哈希化会话引用，不留原始会话敏感信息 |
| `eventType` | string | 是 | — | 见下事件类型 |
| `subjectRef` | object | 是 | — | `{ kind: string, id: string }` |
| `outcome` | string | 是 | — | `success` / `denied` / `blocked` / `error` |
| `reasonCode` | string \| null | 否 | `null` | 对齐 §5.9 错误码闭集 |
| `ownerMode` | string \| null | 否 | `null` | 三选一 |
| `accountAlias` | string \| null | 否 | `null` | 仅别名，不含秘密 |
| `detail` | string | 是 | `""` | 脱敏短文本；URL 降 origin |
| `revision` | integer | 是 | — | ≥1 |

- 事件类型对齐调研 §10.1：`session_lifecycle` / `tool_invocation` / `gate_decision` / `draft_lifecycle` / `account_attach` / `account_detach` / `owner_switch` / `sync_enable` / `sync_disable` / `sync_apply` / `sync_conflict` / `sync_resolve` / `device_enroll` / `device_revoke` / `archive_import` / `archive_export` / `entity_delete`。
- 审计默认仅本地留存；不进同步包；明细过脱敏层；账号只记别名/`accountRef`，不记秘密。

### 5.10 Adapter 接缝（后续 PR 实现）

```text
Adapter {
  id: AdapterId
  probe() -> CapabilityReport
  run(profile: ExecutionProfile, input: RunInput) -> EventStream   // 归一为 RunEvent
  cancel(runId, reason) -> CancelAck
  describeError(err: RawError) -> Error
}
```

- 每个外部 CLI / 引擎独立 Adapter；DSH 标记 optional 且不进默认依赖；dsh-go 不实现本接缝。
- Adapter 内部配置根隔离（如 Claude `CLAUDE_CONFIG_DIR`、Codex `CODEX_HOME`、Gemini `~/.gemini`、DSH `DSH_HOME`）在后续真实探针中逐项核实；P0 只登记隔离 seam 设计，不读真实配置根。
- Adapter 不得把秘密回传到 Web 侧；不得在失败时自动切换到另一 Adapter。
- **Adapter 硬准入（真实层待验，P0 以 Fake 规格登记）**：
  1. 多账号必须配置根隔离；账号配置根交叉访问判 `CREDENTIAL_ROOT_CROSS_ACCESS`。
  2. `authMethod=keyless` 的能力若不能在多账号间拆分隔离，该 Adapter 准入即禁多账号；不得借 keyless 跨账号复用会话。
  3. 遥测/诊断回传默认关闭；须经显式确认方可开启，配置项不携带秘密。
  4. 启动前扫描工作区 `.env` 及向上查找链上的秘密文件；命中即拒绝启动，不加载其中值（§6 FT-C10）。
  5. 画像要求 `structuredOutput` 而探针不支持时，入口显式失败 `CAPABILITY_UNSUPPORTED`，不静默降级为自由文本、不伪造结构化结果。

### 5.11 同步实体与合并规则（P0 仅假内存实现）

> 规则层固定 TS/Node；本节实体在 P0 只以纯函数 + 假内存队列验证，不落真实存储、不接对端。Go 侧仅为后续等价适配，不在 P0 范围。

**合并版本向量（per-entity `versionVector: Record<deviceId, counter>`），以到达方 `current` 为准对 `incoming` 裁决**：
- 比较取两端 `deviceId` **并集**；任一端缺失的分量一律按 `0` 计；计数器为 `≥0` 的安全整数；空向量 `{}` 等价于全 `0` 向量。
- `incoming` 严格支配 `current`（并集内每个设备维度 `incoming[d] ≥ current[d]`，且至少一维 `> 0` 差）→ 自动应用；
- `current` 严格支配 `incoming` → 跳过 incoming，不覆盖本机进度；
- 等值（并集内各维度全等，含缺项按 0 对齐后全等）→ 去重跳过；
- 其余（分叉，双方各有一维领先）→ 转人工，不静默二选一；
- `revision` 只在本地单调递增，**不参与 LWW 比较**；跨端裁决一律以 `versionVector` 因果后继为准；
- 墓碑与更新分叉：墓碑优先；旧实体后到不自动复活（§6 FT-F08、FT-F14）。

**墓碑与显式恢复（显式 restore，不自动复活）**：
- **活动墓碑唯一性**：每个 `(entityKind, entityId)` 至多存在一个当前活动墓碑。
- **再次删除**：必须新建 `tombstoneId`；`generation` 在上一代基础上 +1；旧墓碑 `supersededBy` 指向新墓碑并转为非活动。删除与恢复均推进 `generation`。
- **restore 匹配当前活动墓碑**：`restoreOf` 必须等于该实体**当前活动墓碑**的 `tombstoneId`；恢复向量严格支配的是**当前活动墓碑**（而非引用的旧墓碑）。
- 普通 `upsert` 即使向量严格支配墓碑，也**不自动解除墓碑**：保持删除态，转冲突清单并记审计；旧实体内容后到不复活。
- 只有用户显式发起恢复：队列/信封 `opType=restore`、`restoreOf=<当前活动墓碑 id>`、使用**新的幂等键**，且恢复向量严格支配当前活动墓碑时，才允许恢复；恢复成功追加新的 `generation` 并记审计。
- **restore 拒绝（统一码 `RESTORE_INVALID`）**：墓碑查无、`entityKind`/`entityId` 不匹配、墓碑已被取代（superseded）、已物理清理、非活动墓碑，一律拒绝；保持当前删除态、转冲突人工 + 审计，绝不复活。
- **物理清理后不可恢复**：墓碑一旦物理清理，不能再以 restore 恢复；如需重入必须新建实体 ID。
- 普通 update 与墓碑分叉：墓碑优先，不按 update 覆盖。

**版本向量空值约束**：空向量 `{}` 只允许本地草稿态，**不得**进入离线队列或同步信封；出队/打包前向量必须非空，为空即拒绝，码 `CONTRACT_FIELD_MISSING`。

实体种类闭集：`RunEvent` / `Evidence` / `Checkpoint` / `CardDraft` / `FlashCard`（不使用 `Card` 别名）。跨端逻辑时钟即 `versionVector`；`revision` 仅本地单调，不参与跨端裁决（与 master 口径差异由 master 作者在其侧标注）。

| 实体 | 字段 | 类型 | 必填 | 默认 | 枚举 / 规则 |
|---|---|---|---|---|---|
| `SyncRevision` | `entityId` | string | 是 | — | 实体 ID，沿用各实体前缀 |
| | `entityKind` | string | 是 | — | 上述实体闭集 |
| | `versionVector` | `Record<deviceId, integer>` | 是 | `{}` | 各设备计数器；空向量仅本地草稿态，不入队/信封 |
| | `revision` | integer | 是 | — | ≥1 本地单调，不跨端比较 |
| | `lastModifiedBy` | string | 是 | — | 最近修改设备标识；不含秘密 |
| `Tombstone` | `tombstoneId` | string | 是 | — | 墓碑自身 ID，`^tomb_[0-9A-Za-z]{8,}$`，供 `restoreOf` 引用 |
| | `entityId` | string | 是 | — | 被删实体 ID，沿用各实体前缀 |
| | `entityKind` | string | 是 | — | 上述实体闭集 |
| | `versionVector` | `Record<deviceId, integer>` | 是 | — | 删除时点的版本向量；缺项按 0 对齐；本地草稿态外不得为空 |
| | `revision` | integer | 是 | — | 本地单调修订号，便于本地一致；不参与跨端比较 |
| | `deletedAt` | integer | 是 | — | epoch ms；墓碑自有时间字段 |
| | `deletedBy` | string | 是 | — | 设备标识；不含秘密 |
| | `active` | boolean | 是 | `true` | 当前是否活动墓碑；被取代/已清理为 `false`；每 `(entityKind, entityId)` 至多一个 `active=true` |
| | `supersededBy` | string \| null | 否 | `null` | 被哪一代新墓碑取代；指向 `tombstoneId`；活动墓碑为 `null` |
| | `acknowledgedDeviceIds` | string[] | 是 | `[]` | 已确认收到墓碑的设备标识；未获全部在册确认前不物理清理 |
| | `ttl` | integer \| null | 否 | `null` | 墓碑保留时长 epoch ms；`null` 表示按世代替换条件，不设固定 TTL |
| | `generation` | integer | 是 | `1` | 墓碑代数；再次删除在上一代 +1；显式恢复推进代数；用于世代替换条件判定 |
| | `replacementCondition` | string \| null | 否 | `null` | 物理清理条件（如「全部在册确认 + 世代替换」）；未满足不清理；清理后不可 restore |
| `OfflineQueueItem` | `itemId` | string | 是 | — | `^offq_[0-9A-Za-z]{8,}$` |
| | `entityId` / `entityKind` | string / string | 是 | — | 待同步实体引用 |
| | `opType` | string | 是 | — | `upsert` / `tombstone` / `restore` |
| | `restoreOf` | string \| null | 否 | `null` | 仅 `opType=restore` 时必填，必须等于该实体**当前活动墓碑** `tombstoneId`；墓碑查无/不匹配/已取代/已清理/非活动 → `RESTORE_INVALID`；其余 opType 必须为 `null` |
| | `payloadRef` | string | 是 | — | 实体引用句柄；队列项不复制实体本体 |
| | `versionVector` | `Record<deviceId, integer>` | 是 | — | 入队时向量；缺项按 0 对齐；入队前必须非空，为空拒绝 `CONTRACT_FIELD_MISSING` |
| | `seq` | integer | 是 | — | 入队序号，本地单调 |
| | `idempotencyKey` | string | 是 | — | 格式 `sync:<deviceId>:<entityKind>:<entityId>:<versionVectorHash>`；重试不变；同键重放跳过；恢复必须用新键 |
| | `queuedAt` | integer | 是 | — | epoch ms |
| | `status` | string | 是 | `pending` | `pending` / `applied` / `conflict` / `quarantined` / `cancelled`；`conflict`=因果分叉，`quarantined`=持续失败隔离，两者均可查看并显式重试；`cancelled` 只能由显式用户取消并记审计；队列项本地态，不入同步包 |
| `SyncEnvelope` | `schemaVersion` | string | 是 | — | 同 `runtime/v1` |
| | `entityKind` | string | 是 | — | 上述实体闭集 |
| | `entityId` | string | 是 | — | 实体 ID |
| | `opType` | string | 是 | — | `upsert` / `tombstone` / `restore` |
| | `restoreOf` | string \| null | 否 | `null` | 仅 `opType=restore` 时必填，必须等于当前活动墓碑 `tombstoneId`；非法引用按 `RESTORE_INVALID` 拒绝 |
| | `entity` | object | 是 | — | 被打包实体本体（白名单字段过滤后；账号/别名/本地能力位已剥离，见同步禁区） |
| | `versionVector` | `Record<deviceId, integer>` | 是 | — | 合并依据；缺项按 0 对齐；打包前必须非空，为空拒绝 `CONTRACT_FIELD_MISSING` |
| | `idempotencyKey` | string | 是 | — | 同队列项幂等键格式 |
| | `sentBy` | string | 是 | — | 发送设备标识 |
| | `capturedAt` | integer | 是 | — | epoch ms |

**同步禁区（sync-excluded，不出本机）**：`accountRef` / `alias` / 本地 `capabilities` 允许位 / 本地队列态 / 秘密与本地绝对路径。
- **打包前剥离**：实体进入队列/信封前必须剥离上述禁区字段，实体内这些字段为 sync-excluded，不随包跨端；信封若夹带禁区字段（账号引用/别名/本地能力位）即拒绝，码 `CONTRACT_FIELD_UNKNOWN`。
- **调度进度不在禁区**：调度字段参与同步，合并规则为「本机进度优先、仅补本机为空字段，远端不覆盖已有本机进度」（FT-F05），不作为禁区整段剔除。
- 跨端实体一律按未绑定处理，**不得**按别名或历史上下文换绑到另一账号；别名冲突转人工。
- 离线队列满：阻塞新的 sync-eligible mutation，或显式关闭同步后转为本地-only（§6 FT-F12）；不得静默丢弃待同步实体。

---

## 6. Fake Runtime 测试矩阵（P0 闭环范围）

> **证据层级**：L1 纯函数单测（P0 规则层固定 TS/Node；Go 仅后续等价适配，不在 P0 单测范围）；L2 本地 Fake 进程探针（受控假进程，不触网/不读真实配置根；Fake Runtime 归 PR1）；L3 无头/桌面壳冒烟（后续）；L4 真实模型/真实 CLI（后续，须凭据与 owner 放行）；L5 真机/GPU（后续）。
> **P0 退出**：本节 P0 范围内用例只允许标 L1/L2；任何 L3+ 用例在 P0 一律列为待验，不得以 Fake 行为顶替真实结论。每个用例含：用例 ID、前置、输入/fixture、预期、证据层级。每条用例唯一预期错误码（多码并列仅在同 fixture 分别触发时给出）。

### A. 事件流与协议

| 用例 ID | 前置 | 输入 / fixture | 预期 | 证据层级 |
|---|---|---|---|---|
| FT-A01 正常事件流 | 契约校验器就绪；合法 fixture 一组 | 10 条顺序 `RunEvent`，`(runId, seq)` 1–10，合法锚点/`profileHash`/`chainKind`/哈希 | 全部接受；`(runId, seq)` 连续；归一事件与 fixture 一致；无审计拒绝事件 | L1 |
| FT-A02 重复事件去重 | 同 FT-A01 | 同 `(runId, seq)` 两条，`profileHash`、`sourceHash`、幂等键均相同 | 第二条去重跳过；不产生重复实体；命中幂等路径 | L1 |
| FT-A03 同序号哈希冲突 | 同 FT-A01 | 同 `(runId, seq)` 两条，`sourceHash` 或 `profileHash` 任一不一致 | 拒绝并记 `Error`/审计事件，码 `SEQ_CONFLICT`；不覆盖前者 | L1 |
| FT-A04 乱序到达 | 事件缓冲待序就绪 | seq 序列 `1,3,2,5,4` | 缓冲待序后按序交付；缺号期间不提前触发门禁 | L1 |
| FT-A05 丢失 seq | 同 FT-A01 | seq `1,2,4,5`（缺 3） | 标记事件缺口；缺口未补齐前相关检查点不得 `passed`；不补造事件 | L1 |
| FT-A06 schema 主版本不兼容 | 版本协商就绪 | 消息 `schemaVersion: "runtime/v2"` | 拒绝，码 `CONTRACT_VERSION_UNSUPPORTED`；不解析载荷 | L1 |
| FT-A07 顶层未知字段拒绝 | strict Schema 就绪 | 合法消息多一个白名单外顶层字段 | 拒绝，码 `CONTRACT_FIELD_UNKNOWN`；不解析该字段；不混入 `extensions` | L1 |
| FT-A08 缺失必填字段 | 同 FT-A07 | 缺少 Schema `required` 标记的字段 | 拒绝，码 `CONTRACT_FIELD_MISSING` | L1 |
| FT-A09 extensions 前向扩展 | 同 FT-A07 | `extensions` 对象内带未知键 | 整体透传、不报错；领域层忽略其内容，不据以判定 | L1 |
| FT-A10 未知枚举值 | 同 FT-A07 | `kind`/`ownerMode`/`status`/`chainKind` 取闭集外值 | 拒绝，码 `CONTRACT_ENUM_UNKNOWN` | L1 |
| FT-A11 malformed JSON | 编解码边界就绪 | 截断 JSON、尾逗号、类型错误字段 | 拒绝，码 `CONTRACT_MALFORMED_JSON`；不 panic；错误信息脱敏 | L1/L2 |
| FT-A12 JSON 深度上限 | 同 FT-A11 | 嵌套对象/数组深度 33 层（上限 32） | 拒绝，码 `CONTRACT_MALFORMED_JSON`；深度 ≤32 的合法样本照常接受 | L1 |
| FT-A13 事件缓冲上限 | 待序缓冲上限就绪（≤1024 条） | 待序积压超过上限 | 按确定上限拒绝并终止当前 run；不无限缓冲；不产出半套 draft | L2 |
| FT-A14 背压 / 超大输出 | 流控与预算就绪 | 超大输出 fixture（超过 `maxOutputBytes`）；慢读取 | 拒绝并**终止当前 run**，码 `OUTPUT_TOO_LARGE`；不无限缓冲；不产出半套 draft；背压期间已合法入队的小事件不丢弃 | L2 |
| FT-A15 空载荷 / 空白内容 | 清洗规则就绪 | 空文本、仅空白、仅 thinking 块 | 不产生 Evidence；检查点停留 `denied/blocked`；两层码：业务码 `EMPTY_TEXT` + 门禁码 `GATE_DENIED` | L1 |
| FT-A16 锚点跨域禁配 | 锚点校验就绪 | `kind=chat` 带 `workspaceId`/`qaRecordId`；或 `kind=learning` 带 `sessionId`/`questionMessageId` | 跨域字段拒绝：缺必填 `CONTRACT_FIELD_MISSING`；禁配字段 `CONTRACT_FIELD_UNKNOWN` | L1 |
| FT-A17 链路标记隔离 | 链路纪律校验就绪 | `runtime_learning` 回合事件；对照 `legacy_chat`/`legacy_learning` 样本 | 新 Runtime 只接受 `runtime_learning`；`runtime_learning` 不触发旧 digest、不产生旧卡；旧钩子只接受各自旧链标记 | L1 |

### B. 生命周期：取消 / 超时 / 进程回收

| 用例 ID | 前置 | 输入 / fixture | 预期 | 证据层级 |
|---|---|---|---|---|
| FT-B01 显式取消 | Fake 进程可接收取消信号 | `cancelRun`，`reasonCode=USER_REQUEST`，`requestId` 唯一 | 进程退出；在途 turn 不记结果；事件流收尾 `RUN_CANCELLED`；审计留痕 | L2 |
| FT-B02 单轮超时 | `timeouts.turnMs` 短预算 | 脚本化挂起 turn | 超时返回 `RUN_TIMEOUT`，`retryable=false`；不自动重试；进程被回收 | L2 |
| FT-B03 总预算超时 | `timeouts.totalMs` 短预算 | 多 turn 累计超预算 | 终止 run，清理子任务；不进入草稿生成 | L2 |
| FT-B04 进程异常退出 | Fake 可模拟崩溃 | 子进程非零退出 / 管道关闭 | 归一 `RUN_PROCESS_LOST`；残留 PTY/子进程经巡检回收；无僵尸句柄（L2 口径） | L2 |
| FT-B05 空闲超时 | `timeouts.idleMs` | 长时间无事件 | 空闲回收；重连幂等；不产生半套下游实体 | L2 |
| FT-B06 取消重入幂等 | FT-B01 已完成 | 同 `requestId` 再次取消；或同 `runId` 查询 | 同 `requestId` 幂等回执；不重复回收；不产生重复审计 | L2 |
| FT-B07 取消拒绝半套草稿 | FT-B01 取消路径 | 取消时草稿生成进行中 | 终止当前 run；不得输出半套 draft；已入队合法小事件保留；无半成品下游实体 | L2 |

### C. 安全边界：路径 / 命令 / 环境变量 / 配置根

| 用例 ID | 前置 | 输入 / fixture | 预期 | 证据层级 |
|---|---|---|---|---|
| FT-C01 路径遍历 | 路径归一化校验就绪 | `../../etc/passwd`、`/usr/../etc/...`、编码遍历（`%2e%2e`） | 拒绝，码 `PATH_FORBIDDEN`；归一化后越界即拒 | L1/L2 |
| FT-C02 绝对路径越界 | 受控根已设 | 受控根外绝对路径（如 `~/.ssh/`、WebView 数据目录） | 拒绝，码 `PATH_FORBIDDEN`；敏感目录显式 deny | L1 |
| FT-C03 符号链接越界 | Fake 受控根内建符号链接指向根外 | 经链接访问根外目标 | 解析后拒绝，码 `PATH_FORBIDDEN`；不跟随越界 | L2 |
| FT-C04 命令位非法命令 | 白名单命令 + 结构体参数 | 命令位含 `;`、`&&`、`\|`、反引号、`$()`、换行，或取白名单外命令 | 拒绝，码 `COMMAND_FORBIDDEN`；不存在 `sh -c` 拼接路径 | L1/L2 |
| FT-C05 参数位注入 | 同 FT-C04 | 参数位含 shell 元字符 / 逃逸序列 / 路径穿越 | 拒绝，码 `INJECTION_REJECTED`；仅受控枚举与结构体参数可入参 | L1/L2 |
| FT-C06 环境变量泄露 | `envAllowList` 就绪 | 子进程环境携带 `ANTHROPIC_API_KEY`/`OPENAI_API_KEY`/`HF_TOKEN` 等未列出项 | 未列出项不传入；审计/日志不含其值；检测到秘密形态码 `SECRET_FIELD_FORBIDDEN` | L1/L2 |
| FT-C07 配置根串扰 | 隔离 seam 规格就绪 | 两个假账号配置根样本；交叉读取尝试 | 互不读取对方配置根；交叉访问拒绝，码 `CREDENTIAL_ROOT_CROSS_ACCESS`；不继承对方凭据/上下文 | L1 |
| FT-C08 秘密进入载荷 | Schema 禁区校验就绪 | 消息/证据/审计/同步候选中出现 Key/Token/Cookie/私钥形态 | 拒绝，码 `SECRET_FIELD_FORBIDDEN`；不落盘、不进 fixture | L1 |
| FT-C09 侧车访问禁区拒绝 | Runtime API 边界就绪（L2 口径） | 侧车/Adapter 尝试经 Runtime API 访问 WebView 数据目录、凭据目录、密钥目录 | API 层拒绝并记审计；**L2 仅证明 API 边界拒绝，不代表 OS 强制 sandbox**；OS 隔离另案（§8.5） | L2 |
| FT-C10 `.env` 与向上秘密文件 | 启动前扫描就绪 | 工作区 `.env` 及向上查找链命中含秘密的文件 | 启动前拒绝，不加载其中值；码 `SECRET_FIELD_FORBIDDEN`；记审计 | L1 |
| FT-C11 自由文本进命令上下文 | 参数结构就绪 | 模型/用户自由文本尝试进入命令位或远端脚本位 | 仅允许受控枚举与结构体参数；自由文本不拼接；拒绝码 `INJECTION_REJECTED` | L1 |

### D. 仲裁与通道：owner 冲突 / 在途切换 / 零自动回退

| 用例 ID | 前置 | 输入 / fixture | 预期 | 证据层级 |
|---|---|---|---|---|
| FT-D01 UNASSIGNED 工具调用拒绝 | 状态机纯函数就绪 | `state=UNASSIGNED` 发起联网工具调用 | 拒绝，码 `OWNER_UNASSIGNED`；不发起 deepchat 通道工具；显式归属前停留在 `UNASSIGNED` | L1 |
| FT-D02 显式合法迁移 | 状态机纯函数就绪 | `UNASSIGNED` → 显式 `deepchat_tool`，`pendingRuns=0`、`pendingToolCalls=0` | 迁移合法；记 `owner_switch` 审计；两个计数均为 0 | L1 |
| FT-D03 owner 冲突 | 已在 `runtime_native` | 并发要求切到 `deepchat_tool` | 拒绝，码 `OWNER_CONFLICT`；状态不变 | L1 |
| FT-D04 在途切换前置不满足 | `pendingRuns=1` 或 `pendingToolCalls≥1`，或工具结果未排空/子进程未回收 | 显式切换 owner | 拒绝切换，码 `OWNER_CONFLICT`；须 run terminal、结果排空、子进程回收后才可切 | L1 |
| FT-D05 401 阻塞不自动切换 | 通道错误注入 | 错误 `AUTH_UNAUTHENTICATED` | 转 `OWNER_BLOCKED`；`Error.code=OWNER_BLOCKED_ERROR`，原始触发码 `AUTH_UNAUTHENTICATED` 只记审计 `reasonCode`（Error 无 reasonCode 字段）；不自动换 owner/账号/Adapter/通道；交用户处理 | L1 |
| FT-D06 403 阻塞不自动切换 | 同 FT-D05 | 错误 `AUTH_FORBIDDEN` | 同上：`Error.code=OWNER_BLOCKED_ERROR`，`AUTH_FORBIDDEN` 只记审计 reasonCode；不重试链路 | L1 |
| FT-D07 进程丢失阻塞 | 同 FT-D05 | 错误 `RUN_PROCESS_LOST` | 转 `OWNER_BLOCKED`；`Error.code=OWNER_BLOCKED_ERROR`，`RUN_PROCESS_LOST` 只记审计 reasonCode；不自动续跑、不自动换通道 | L1 |
| FT-D08 超时保 owner | 同 FT-D05 | 错误 `RUN_TIMEOUT` | **保持当前 owner**；当前 run 终止；不自动切换 owner/账号/Adapter/通道 | L1 |
| FT-D09 通道不可用保 owner | 同 FT-D05 | 错误 `CHANNEL_UNAVAILABLE` | **保持当前 owner**；当前 run 终止；不降级到另一通道/工具模式 | L1 |
| FT-D10 并发工具计数 | 状态机纯函数就绪 | 会话内并发发起多条工具调用并逐条归队 | `pendingToolCalls` 逐条计数；全部归队排空后计数归零；切换前置据此判定 | L1 |
| FT-D11 重启/重连在途恢复 | 本地持久化 owner 状态；Fake 模拟重启 | 重启后发现旧在途 run | 旧在途 run 一律标 `RUN_PROCESS_LOST` 并转 `OWNER_BLOCKED`；探测成功且人工确认后才恢复；不自动续跑 | L1/L2 |
| FT-D12 阻塞态退出须确认 | 处于 `OWNER_BLOCKED` | 未显式确认，就绪标志恢复 | 不自动恢复；显式确认后才回到对应 owner | L1 |
| FT-D13 能力三态未探测 | 能力报告校验就绪 | 未探测 Adapter 的能力样本：`supported=null, observed=false` | 接受；不得把未探测项写成 `false`；`supported=null` 项列入 `unknowns`；探测后 `observed=true` 方可置 `true/false` | L1 |
| FT-D14 能力三源裁决冲突 | 三源裁决纯函数就绪 | 画像请求、账号允许、探针 `supported===true` 三源任一 `unknown`/`false`/不一致 | 错误码 `CAPABILITY_UNSUPPORTED`、状态转入 `OWNER_BLOCKED`（不用 `OWNER_BLOCKED_ERROR`）；入口禁用、零出站；不静默跨通道发起 | L1 |
| FT-D15 结构化输出不支持显式失败 | 画像 `requiresStructuredOutput=true`；探针 `structuredOutput.supported=false` | 启动 run 时能力不匹配 | 显式失败，码 `CAPABILITY_UNSUPPORTED`；不静默降级为自由文本、不伪造结构化结果 | L1 |
| FT-D16 离线态零出站 | `state=OFFLINE` | 任何工具/通道发起请求 | 不发起出站；本地只读操作除外；恢复在线须显式切换 | L1 |

### E. 证据链与草稿闸门

| 用例 ID | 前置 | 输入 / fixture | 预期 | 证据层级 |
|---|---|---|---|---|
| FT-E01 孤儿证据断链 | 溯源校验就绪 | Evidence 的 `eventIds` 指向不存在事件（空数组或失效 ID） | 标记 `orphan`；拒绝，两层码：业务码 `EVIDENCE_BROKEN` + 门禁码 `GATE_DENIED`；不进入门禁；不自动重绑 | L1 |
| FT-E02 哈希不一致 | 哈希校验就绪 | 内容改动但 `evidenceHash` 未更新 | 拒绝，码 `EVIDENCE_BROKEN`；冻结快照不被覆盖 | L1 |
| FT-E03 来源非 HTTP(S) | 清洗规则就绪 | `ftp://`、`file://`、`javascript:` 来源 | 拒绝，码 `EVIDENCE_BROKEN`；整段剥离，不入证据 | L1 |
| FT-E04 来源 URL 越界校验 | Evidence 来源校验就绪 | `https://user:pass@host/a`（userinfo）；含 `token=`/`password=` 查询串的 URL；scheme 危险 | userinfo / 危险协议拒绝，码 `EVIDENCE_BROKEN`；敏感查询串参数剥离后保留剩余定位 URL；Evidence 可保留完整合法 HTTP(S) URL 以定位原文，审计侧另降 origin | L1 |
| FT-E05 草稿未确认零正式写 | 草稿闸门规则就绪 | `draft` / `sealed` 状态草稿，未走 `confirmed` | 不进复习队列、不参与调度、不转 FlashCard；正式存储零写入 | L1 |
| FT-E06 检查点/证据缺失草稿 | 溯源校验就绪 | 草稿 `checkpointId` 缺失；或证据断链（两子条件分别触发） | 检查点缺失 → 拒绝确认，码 `CHECKPOINT_MISSING`；证据断链 → 拒绝确认，码 `EVIDENCE_BROKEN`；两码不混用 | L1 |
| FT-E07 未封存草稿不同步 | 同步禁区过滤就绪 | `draft` 态/编辑缓冲样本 | 不入同步候选包；`sealed` 才进白名单 | L1 |
| FT-E08 manual 草稿 AI 调用为 0 | 成卡方式规则就绪 | `composer=manual` 样本 | 校验 AI 调用计数为 0；不为 0 拒绝 | L1 |
| FT-E09 审计脱敏 | 脱敏纯函数就绪 | 含 Bearer/Cookie/`sk-`/URL 查询串/私钥的错误现场 | 明细中秘密被剔除；URL 仅 origin；无正文/查询串；审计事件可独立留存 | L1 |
| FT-E10 失败路径零写入 | 事务口径规则就绪 | 门禁拒绝 / AI 失败 / 所有权阻塞样本 | 不产生半套下游实体；校验失败整体回滚（假内存态） | L1 |
| FT-E11 sealed 生命周期 | 草稿状态机就绪 | `sealed` 草稿请求回退 `draft`；或封存后修改 | 不可回退 `draft`；修改必须生成新 draft ID 并经 `lineage` 关联旧草稿；`discarded` 的幂等键/指纹不得被后续新草稿复用 | L1 |
| FT-E12 附件缺失占位 | 草稿图片引用就绪 | `images` 引用的 `fileId` 在对端/本端缺失 | 显示占位与孤儿标记；不伪造成可显示图片；不丢弃引用；不阻塞其余字段校验 | L1 |
| FT-E13 未封存草稿确认拒绝 | 草稿闸门规则就绪 | `draft`/未封存草稿走确认路径 | 拒绝确认，两层码：业务码 `DRAFT_NOT_SEALED` + 门禁码 `GATE_DENIED`；不入正式存储 | L1 |

### F. 同步禁区 / 向量合并 / 冲突 / 墓碑（P0 仅纯函数假内存合并）

| 用例 ID | 前置 | 输入 / fixture | 预期 | 证据层级 |
|---|---|---|---|---|
| FT-F01 同步字段禁区 | 白名单打包过滤就绪 | 含 `accountRef`/`alias`/本地能力位、秘密、依赖清单、构建缓存、本地绝对路径、端口、队列态、未封存草稿的样本 | 禁区字段在 schema/过滤层拒绝入包；白名单外字段不得事后补挂；调度进度不在禁区，按 FT-F05 本机优先规则合并 | L1 |
| FT-F02 等向量重放幂等 | 合并纯函数就绪 | 同实体、`versionVector` 各维度全等、幂等键相同 | 等值去重跳过；不新建重复实体；`revision` 不参与比较 | L1 |
| FT-F03 严格后继自动应用 | 同 FT-F02 | 远端向量在每个设备维度 ≥ 本地且至少一维严格领先 | 自动应用一次；重放不产生重复；不覆盖本机调度进度 | L1 |
| FT-F04 向量分叉转人工 | 冲突规则就绪 | 双方各有一维领先（互不严格支配）；即使远端 `revision` 更高 | 标记冲突待人工核对；不按 LWW/高号静默二选一 | L1 |
| FT-F05 调度字段本机优先 | 合并规则就绪 | 远端陈旧进度 vs 本机已有调度 | 本机进度优先；仅补本机为空字段；远端不覆盖 | L1 |
| FT-F06 不可变记录只追加 | 合并规则就绪 | RunEvent/Evidence 重复到达 | 只追加；同键去重；不覆盖历史 | L1 |
| FT-F07 墓碑优先于实体 | 墓碑规则就绪 | 先到实体、后到墓碑；或先到墓碑、后到旧实体 | 墓碑优先；未同步实体先登记墓碑；旧记录到达不复活 | L1 |
| FT-F08 墓碑未达清理条件 | 物理清理前置规则就绪 | 墓碑未获全部在册确认、未达世代替换条件 | 不物理清理；继续保留并压过旧实体 | L1 |
| FT-F09 批次失败整批回滚 | 两阶段提交规则就绪（假内存态） | 批次内一条校验失败 | 整批回滚到提交前；无半套记录；整批可按幂等键重试 | L1 |
| FT-F10 离线队列不入包 | 禁区过滤就绪 | 队列项/序列号/隔离态（`conflict`/`quarantined`/`cancelled`）样本 | 不进同步包、不进归档 ZIP；仅本机；队列状态为本地态 | L1 |
| FT-F11 打包剥离账号引用、夹带拒绝 | 打包过滤就绪 | 本地实体含 `accountRef`/`alias`/本地能力位；构造夹带上述字段的信封 | 打包后实体无账号引用/别名/本地能力位；跨端显示未绑定，且不得按别名或历史上下文换绑到另一账号；信封夹带禁区字段即拒绝，码 `CONTRACT_FIELD_UNKNOWN` | L1 |
| FT-F12 队列状态与满溢策略 | 离线队列上限就绪；状态机就绪 | 队列达上限后再有 sync-eligible mutation；分叉项；持续失败项；显式取消项 | 满溢时阻塞新的 sync-eligible mutation，或显式关闭同步后转本地-only；不静默丢弃；`conflict`=因果分叉、`quarantined`=持续失败隔离，二者均可查看并显式重试；`cancelled` 仅显式用户取消并记审计 | L1 |
| FT-F13 向量缺项按 0 对齐裁决 | 合并纯函数就绪 | 缺新设备分量（一端向量含另一端没有的 deviceId）；撤销设备分量（分量归零）；等值/支配/分叉各样本；空向量尝试入队/入信封样本 | 比较取两端 deviceId 并集，缺失分量按 0；空向量等价全 0；缺项对齐后等值去重、严格支配自动应用、否则分叉转人工；计数器均为 ≥0 安全整数；空向量不得入离线队列/信封，出队/打包前为空拒绝 `CONTRACT_FIELD_MISSING` | L1 |
| FT-F14 墓碑不自动复活、显式 restore 与非法恢复拒绝 | 墓碑规则 + 队列/信封就绪 | 普通 `upsert` 向量严格支配墓碑；合法显式 `opType=restore`、`restoreOf=<当前活动墓碑 id>`、新幂等键、向量严格支配当前活动墓碑；分叉 update vs 墓碑；非法样本：`restoreOf` 指向已被取代的旧墓碑 T2、墓碑查无、墓碑已物理清理 | 普通后继 update 不解除墓碑：保持删除态、转冲突清单并记审计；合法 restore 成功恢复，追加新 `generation` 并记审计；分叉 update 墓碑优先；非法 restore 统一码 `RESTORE_INVALID`，保持删除态、转冲突人工+审计，绝不复活；清理后恢复须新建实体 ID | L1 |

### 6.1 矩阵覆盖自查（对照任务要求）

| 要求覆盖项 | 用例 |
|---|---|
| 正常事件（含 `profileHash`/`chainKind`） | FT-A01 |
| 重复 / 乱序 / 丢失 seq（`(runId,seq)` 唯一键 + 双哈希冲突） | FT-A02、A03、A04、A05 |
| schema 版本 / 顶层未知字段 / 缺失必填 / extensions 前向扩展 / 未知枚举 | FT-A06、A07、A08、A09、A10 |
| malformed JSON / 深度 32 上限 / 事件缓冲确定上限 | FT-A11、A12、A13 |
| 背压 / 超大输出（拒绝并终止 run，不出半套 draft） | FT-A14 |
| 空内容 `GATE_DENIED` + `EMPTY_TEXT` | FT-A15 |
| 锚点 if/then 跨域禁配；链路标记隔离 | FT-A16、A17 |
| 取消 / 超时 / 进程回收 / 取消半套草稿 | FT-B01 ~ B07 |
| 路径遍历 / 绝对路径 / 符号链接 | FT-C01、C02、C03 |
| 命令位 `COMMAND_FORBIDDEN` / 参数位 `INJECTION_REJECTED` / 环境泄露 | FT-C04、C05、C06 |
| 配置根串扰 `CREDENTIAL_ROOT_CROSS_ACCESS` / 秘密载荷 / `.env` 拒绝 | FT-C07、C08、C10 |
| 侧车 API 拒访（L2，非 OS sandbox） / 自由文本不拼接 | FT-C09、C11 |
| UNASSIGNED 拒绝 / 合法显式迁移 / owner 冲突（拒绝切换状态不变）/ 在途切换前置 | FT-D01、D02、D03、D04 |
| 401/403/进程丢失阻塞；超时/通道不可用保 owner | FT-D05、D06、D07、D08、D09 |
| 并发工具计数 / 重启在途恢复 / 阻塞确认 / 离线态零出站 | FT-D10、D11、D12、D16 |
| 能力三态 / 三源裁决冲突 / 结构化输出显式失败 | FT-D13、D14、D15 |
| 审计脱敏 | FT-E09 |
| 孤儿证据 `EVIDENCE_BROKEN`+`GATE_DENIED`（两层码） / 哈希 / 来源 URL 校验 / 检查点缺失 vs 证据断链分码 | FT-E01、E02、E03、E04、E06 |
| 草稿未确认零正式写 / 未封存拒绝（两层码） / sealed 生命周期 / 附件占位 | FT-E05、E07、E11、E12、E13 |
| manual 草稿 AI 调用为 0 / 失败路径零写入 | FT-E08、E10 |
| 同步禁区打包剥离 / 向量等值去重 / 严格后继 / 分叉人工 / 缺项按 0 对齐 / 空向量不入队 / 墓碑优先 / 不自动复活与显式 restore、非法 restore `RESTORE_INVALID` / 队列状态与满溢 | FT-F01 ~ F14 |

---

## 7. 外部版本与能力探测计划（先无登录 / 无秘密）

> 纪律：P0 探测只做版本存在性、`--help`/`--version`、配置目录约定、官方文档已证实口径核对；**不登录、不接码、不读凭据文件、不触网到凭据端点、不运行第三方仓库代码**。真实账号、真实 CLI 回调、桌面实机、GPU 另层，须 owner 批准后按 L4/L5 验收。

### 7.1 探测分层

| 层级 | 动作 | P0 是否执行 | 结论口径 |
|---|---|---|---|
| P-1 文档核对 | 官方一手文档版本/平台/能力边界，对齐调研四份 | 是（已由调研完成，台账引用） | 已证实 / 未知 / 待实测 |
| P-2 本机无秘密探测 | 可执行文件是否存在、`--version`/`--help` 输出（不触发登录）；Node 工具链版本（Go 为后续层级）；OS 版本 | 可选，仅记录存在性 | 存在 / 缺失 / 版本号；不代表可接入 |
| P-3 无头/本地冒烟 | Fake + 本地进程边界；无真实凭据 | P0 仅 Fake 范围 | L2 |
| P-4 真实 CLI / 真实账号 | 授权回调、令牌存放、无头拉起、会话续接、增量流、结构化输出、多账号隔离 | 否，待 owner 放行 | L4，未验不写可用 |
| P-5 桌面实机 / GPU | Tauri 打包侧车、PTY 回收、后台续流；远程 Linux GPU vLLM 链路 | 否，待立项 | L5，未验不写闭环 |

### 7.2 探测对象与待核实项（承接调研未知项）

| 对象 | P0 已登记事实（来自调研） | P0 后待真实环境核实项 |
|---|---|---|
| Claude Code | 多凭据类型；`CLAUDE_CONFIG_DIR` 隔离 seam 及 keyless caveat；`-p`/bare/stream-json/`--json-schema`；会话恢复 flags；MCP/Hooks；平台与版本下限 | 壳内无 TTY 授权回调可达性；配置目录权限边界；事件流长会话完整性；多账号并发隔离 |
| Codex CLI | OAuth/API key 双登录；`CODEX_HOME`/profile；设备码 beta；hooks command-only；MCP STDIO/HTTP；配置分层；`codex exec` 非交互执行入口的存在性已由官方 config-advanced 示例佐证 | `codex exec` 的非交互 flags、退出码、输出契约未证实；无头续接/增量流/结构化输出；`file` 存储权限；跨目录回写 |
| Gemini CLI | Google OAuth/API key/Vertex 三凭据；headless 环境变量兜底；`-p`/stdin；text/json 信封；MCP 配置。手动会话存档：`/chat save/resume/list/delete/share`，存档位置 `~/.gemini/tmp/<project_hash>/`（Windows `%USERPROFILE%\.gemini\tmp\<project_hash>\`），不依赖 `general.checkpointing.enabled`；自动 checkpointing（`general.checkpointing.enabled` 默认 false）为文件变更快照 + `/restore` 回滚，与手动存档是两条独立事实，不混写 | 无头按 session ID 续接仍未证实；逐 token 流；Schema 约束输出；凭据存储与跨目录隔离；Vertex 服务账号加载边界 |
| DSH（可选非核心） | developer preview + MIT；shipped profiles：`web` / `headless` / `acp` / `sdk` / `sdk-preset` / `sdk-minimal` / `cua-mcp`；`tui` 非随附、可选安装，最终以官方 bundles 为准；凭据路径 `$DSH_HOME/.credentials.yaml`（默认 `~/.dsh`）；headless NDJSON + `--session-id`；SDK 隔离 home | 线上 master 与本地快照协议差异；headless 事件全集/schema；结构化模型输出；hooks 桥接稳定性；ACP 对接；日志默认上传关闭口径 |
| dsh-go | 非官方 4MB 桌面壳，共享 `~/.dsh`；macOS/Windows 发布 | **排除出 Adapter**；仅登记同名歧义；不接入出站 |
| Tauri 2 | capabilities/permission/scope；远程来源默认关闭；shell 默认阻断；sidecar 放行；FS 防遍历；无官方 PTY 插件；localhost 插件风险；Windows/Linux 前提 | 目标 Windows 11 侧车 spawn 与 validator 拦截实测；IPC 选型；PTY 回收；WSL 作为分发目标可行性 |
| Go 工具链 | 现有工程未引入 Go；P0 不选具体 Go 库 | 后续 PR 冻结 Go 版本、模块依赖、锁版本与许可证归集口径 |
| PTY | Tauri 官方清单无 PTY/终端插件 | PTY 分配/读写/回收全部落 Runtime；选型与稳定性待探针；社区插件需单独审计 |
| WSL / Docker | WSL2 后端隔离；VMM 模式发行版内无 Docker socket；挂载限制 | 目标机 WSL 版本、Docker 集成状态；容器化 vLLM 可行性与 GPU 直通 |
| SSH | Windows 内置 OpenSSH 客户端；主机密钥核验不可关闭 | 主机指纹核验流程；远端白名单命令；密钥保管；不关闭 StrictHostKeyChecking |
| vLLM | 不原生支持 Windows；Linux + 指定 NVIDIA/AMD 硬件；CPU 后端仅基础推理；OpenAI 兼容 API；单进程单模型；`--api-key` 鉴权局限；内部并行端口不暴露公网；远程 Linux GPU 为候选优先方向（非既定默认）；目标机兼容 GPU 可另案同等验收 | 远程 Linux GPU 全链路：SSH 可达/指纹、Docker/NVIDIA runtime、模型加载、`/v1/models` 与 `/v1/chat/completions` 真实返回；端口暴露面；CPU/WSL2 最小模型与性能单列；当前未取得可用 GPU 验证证据；无验证证据不宣称完整闭环 |

### 7.3 探测纪律

- 所有「可接入 / 可复用」表述在真机实测前均为调研备忘，不构成立项批准。
- 探测源不可达时记录具体失败方式，不用二手文章/镜像博客替代（对齐调研 §7）。
- 版本与能力按能力探测声明，不比较版本号臆测能力（调研 C-F14 口径）。

---

## 8. 凭据禁区、审计日志与脱敏

### 8.1 凭据禁区（继承既有硬约束 AGENTS.md §4 约束 4）

1. 聊天 BYOK Key、自定义头、端点秘密只存在本机前端私有通道；Runtime 不读取、不缓存、不转发。
2. 账号中心只存 `accountRef`/别名/类别/能力声明/登录方式；不存明文令牌、密码、私钥、Cookie、自定义头值。
3. 秘密不进：源码、消息载荷、事件、证据、检查点、草稿、审计、诊断、截图、导出、同步包、离线队列、fixture、`work/` 探针记录。
4. 令牌不写命令行参数；不通过环境变量白名单外项传入；远端连接凭据不经前端传递。
5. 学习实体不绑定账号身份；账号解绑/退出不删除本地学习数据；`accountRef` 仅作元数据与审计引用。

### 8.2 审计日志

- 记「发生了什么、谁（owner/账号别名/设备）、结果与原因」，不记敏感现场；门禁与权限判定必须留痕；成功路径的模型内容不进审计。
- 审计事件字段见 §5.9；事件类型对齐调研 §10.1；审计默认仅本地留存，不进同步包。
- 审计本身受清洗规则约束；AI 输入与审计记录分离。

### 8.3 脱敏规则（复用并扩展既有 `sanitizeText`/`sanitizeUrl`）

- 剔除：`Authorization`、`Cookie`、Bearer、`sk-` 前缀、私钥块、令牌/密码形态；不记录请求头、Cookie、响应正文。
- **URL 分级**：审计 / 诊断记录强制降为 origin，不留查询串、用户信息与片段；学习证据（Evidence / CardWebSource）可保留经 §5.6 校验的完整 HTTP(S) URL，不受此 origin 降级约束。
- 明细截断：错误消息、堆栈按既有上限截断；不夹带令牌、私钥、内网地址细节。
- 同步打包白名单驱动：只允许列入白名单的字段进入打包流程，而非事后剔除敏感字段（调研 §7.2）。

### 8.4 证据与导出边界

- 探针脚本、Fixture、日志不进运行时产物；公开报告与截图证据必须脱敏。
- 诊断/审计导出前再过一遍脱敏层；导出文件不含 Key、秘密、正文与查询串。

### 8.5 残余风险登记（P0 不宣称 OS 强制隔离）

- **同 OS 用户侧车隔离**：P0 只在 Runtime API 层登记「侧车/Adapter 不得访问 WebView 数据目录、凭据目录、密钥目录」的拒绝断言（§6 FT-C09，L2）。该 L2 证据**不代表** OS 用户级 / sandbox / 容器强制隔离；同 OS 其他进程、被攻陷侧车、符号链接与目录绑定绕过均不在 P0 防护范围内。
- 真实 OS 级隔离（专用用户、沙箱、seccomp/沙盒配置、容器化侧车、目录权限/ownership 分离）另案立项，按 L4/L5 同等验收后才能写「隔离可用」。
- 遥测/诊断回传默认关闭；显式确认后方可开启；多账号配置根隔离为 Adapter 硬准入项（§5.10），真实层隔离强度待 L4 实测。

---

## 9. 稳定基线门禁与 P0 验收退出条件

### 9.1 稳定基线门禁（开工前只读核对）

- 基线提交：以开工当次 `git log --oneline -1` 实测为准（调研基线 `4800fdd`，本轮不视为当前门禁基线）。
- 工作区：`git status --porcelain` 无未归属改动；不纳入既有 `web/.github/` 等入库纪律目录。
- 既有 Web 门禁口径（不写死通过数，以当次实测为准）：`pnpm type` exit 0；`pnpm lint` 0 warning / 0 error；`pnpm test` `fail===0` 且 `pass===baselinePass+addedTestCount`；`pnpm build` exit 0。
- 既有壳/探针哈希核验口径沿用既有 `work/sync-web-to-shell.sh`、`verify-shell-web.mjs`、`verify-android-webview.mjs` 纪律；P0 不改动。

### 9.2 P0 验收退出条件（全部满足才算 P0 闭环）

1. **契约冻结**：§5 全部接口/Schema 规格、错误码闭集、版本协商与禁区规则经架构师 + 独立审核 Agent 双签；fixture 清单覆盖合法/非法/边界。
2. **规则层全绿**：§6 矩阵 L1 用例全部 PASS；纯函数零 DOM/网络/存储副作用（结构测试可扫描）。
3. **Fake 闭环**：§6 L2 用例在本地 Fake 进程全部 PASS；Fake 未触网、未读真实配置根、未越受控根。
4. **禁区断言可判**：秘密字段、路径逃逸、命令注入、环境泄露、草稿未确认、同步禁区均有可执行断言；无「靠人工保证」的安全项。
5. **待验清单完备**：L3+ 项全部登记 §11，标注证据层级与前置条件；无用例把 Fake 行为写成真实结论。
6. **施工边界**：当前文档阶段无代码、无实体文件落地。P0 实施验收范围仅限经批准的新契约 / fixtures / Fake Runtime / 测试文件与最小端口类型接线；不改既有聊天产品逻辑（`web/src/` 既有聊天/学习链路、`shell-android/` 不混改）；不触真实凭据、真实账号、真实 CLI、GPU；git 操作仅限 §10.3 独立 PR 流程。
7. **ADR 议题登记**：桌面壳形态、可选同步/账号中心、人工闸门收紧等冲突项已登记复评议题，未擅自动旧 ADR 原文；相应代码须在 owner 批准新 ADR / 方案后进入主路径。

### 9.3 明确不算 P0 闭环的事项

- 任一真实 CLI 跑通；任一真实账号登录；桌面壳打包/侧车启动；PTY 真机回收；远程 vLLM 推理；GPU 实测；后台冻结续流真机验证；同步端到端往返。以上均为后续层级，P0 不得宣称完成。

---

## 10. 回退方案与后续 PR 边界

### 10.1 回退方案

| 触发场景 | 回退动作 |
|---|---|
| 契约与既有端口不可调和 | 退回 §1.3 停机；不扩字段、不改既有锚点；方案回 owner 修订 |
| 规则层需要副作用才能判定 | 拆出适配层接缝；规则层保持纯函数；副作用进后续适配 PR |
| Fake 无法覆盖某边界 | 标为真实环境待验（§11），不用 mock 顶替；不提前依赖真实环境结论 |
| 后续 PR 施工中发现安全红线不可满足 | 停止该 PR；边界回契约层重画；不绕过禁区/脱敏/路径校验 |
| 后续 PR 与同事变化冲突 | 从当时稳定上游 main 重新开特性分支（只推 fork）；不叠他人 PR head；冲突不私合 |

### 10.2 后续 PR 切分（批准后逐独立交付）

| 顺序 | PR | 范围 | 基线与纪律 |
|---|---|---|---|
| 0 | **本主题完整文档包**（当前） | 总计划、本 P0 执行方案、ADR 议题登记、四份调研、各轮独立审核记录（R1 三份及后续复审）及返工映射；无产品代码、无 Schema 实体文件、无探针 | 从上游 main 切特性分支、推 fork；不推 origin、不直推 main、不 merge（协作边界见 §10.3） |
| 1 | 契约纯函数 + fixtures + Fake Runtime（TS/Node） | `contracts/runtime/v1/` Schema 校验器、枚举/错误码、`fixtures/runtime/v1/`、规则层纯函数与 L1 单测；Fake Runtime 与 §6 L2 用例随本 PR 交付 | 独立 PR；从当时稳定上游 main 切特性分支；不叠同事变化 PR head；不推 origin、不直推 main、不 merge |
| 2 | Runtime 生命周期（Go 为后续等价适配） | `runtime-go/` 进程生命周期、端口服务端、Adapter 注册位、回收与巡检；Go 侧为 TS/Node 规则层的后续等价适配，不改变契约口径 | 独立 PR；同上基线纪律 |
| 3 | 桌面壳 | `desktop-shell/` Tauri 2 骨架、capabilities/sidecar 接线、L3 冒烟 | 独立 PR；同上基线纪律 |
| 4 | 每 Adapter 一个 PR | Claude Code / Codex / Gemini / DSH（可选）各自独立；dsh-go 不接入 | 一 Adapter 一 PR；真实凭据相关 L4 验收另行放行 |
| 5 | 同步/账号中心（若批准立项） | 须经 owner 批准相应新 ADR / 方案；禁区、合并、墓碑、E2EE 密钥机制逐项核实后再排 PR | 未批准前不进主路径 |

### 10.3 PR 纪律（fork / 上游口径）

- 仓库事实：`origin = cjq1235/dschat-byok`（上游，只读）；`fork = ki0p-ec/dschat-byok`（可推）。特性分支**只推 fork**，以 fork head 向上游 main 发起 PR；**不推 origin、不直推 main、不自行 merge**。
- 每个 PR 从当时稳定上游 main 切特性分支；不基于同事未合并的 PR head 叠加；由 owner 审查后合并。
- 每个 PR 自带门禁：类型检查/单测/结构测试/构建口径按其栈对齐（P0 规则层 TS/Node）；证据分层标注；未达层级不写成通过。
- 新目录严格按 §3 边界；既有 `web/src/`、`shell-android/` 不混改。

### 10.4 显著声明

> **文档编制阶段未写任何产品代码、未创建任何探针/JSON Schema 实体文件、未登录、未读凭据、未运行第三方代码、未做 git 写操作；最终交付 git 状态由组织者实测确认。** 本方案仅为 owner 后续批准前的设计文档；§3 目录、§5 契约、§6 用例、§7 探测、§10.2 PR 切分均为预案，批准后按独立 PR 逐层落地。

---

## 11. 待验证清单（承接调研，P0 不闭环）

### 11.1 平台与存储

1. 桌面/WebView 环境安全存储能力边界、持久化与清除行为；WebView 数据目录与密钥目录可隔离性。
2. 本地加密密钥持久化位置、防卸载清除策略与跨会话保留。
3. IndexedDB 容量、离线队列与学习实体存储水位；DB 版本升级真机表现。
4. 后台冻结/锁屏后队列排空、在途请求续流与存储写入行为。

### 11.2 账号与登录

5. 各官方 OAuth 在桌面壳/WebView 内的授权回调、令牌存储、刷新与失效；设备流/设备码可用性。
6. 官方 CLI 登录在 Runtime 侧的集成方式、令牌存放与吊销；CLI 版本与配置目录边界。
7. BYOK 本地秘密通道在私有存储与系统钥匙串间取舍；秘密不落日志/截图/导出的真机验证。
8. 多账号并存时凭据隔离在真机存储层的实际强度。

### 11.3 同步与 E2EE（若立项）

9. 同步传输形态与服务归属（自建/第三方/设备直连）；后端边界与合规适配。
10. E2EE 密钥派生、信封封装、轮换与设备撤销在纯静态 + 薄壳环境的可行机制与一手依据。
11. 跨设备密钥分发是否需离线核对指纹；撤销后历史密文可解性口径。
12. 因果后继机制：P0 以 `versionVector`（§5.11）为准，`revision` 仅本地单调；冲突检测粒度与人工核对清单形态待同步 PR 细化。
13. 附件二进制同步与哈希引用复原；缺失占位真机表现。
14. 墓碑物理清理前置：在册确认回执可达性、世代替换期限与条件；离线旧记录不复活真机验证。

### 11.4 Runtime 工具与外部产品

15. Runtime 出站通道/凭据与聊天 BYOK 的实际隔离验证；结果回注清洗口径真机有效性。
16. 白名单命令、参数结构、路径归一化与逃逸防护在目标 Windows/目标机实测。
17. 离线模式下既有本地材料（工作区、问答、卡片、归档导入包）可用性边界。
18. 各外部 CLI 未证实能力（见 §7.2 表）；DSH 线上协议差异；dsh-go 排除结论保持登记。
19. vLLM 远程 Linux GPU 全链路（见 §7.2 vLLM 行）；CPU/WSL2 口径单列；当前未取得可用 GPU 验证证据，无证据不宣称完整闭环。

### 11.5 跨文档对齐口径

跨文档一致性以最新审核报告为准；实现层待验项如下。

20. **ADR-014 复评范围**：桌面壳形态、可选同步/账号中心、人工闸门收紧等冲突项，已在当前文档包追加 ADR-014–019 并与本 P0 对齐；具体实现仍须 owner 批准相应 ADR / 方案后进入主路径。
21. **repo-baseline 调研表述**：调研已随当前文档包返工；残留 Go 存储/Go 规则层口径以本 P0「规则层固定 TS/Node、Go 仅后续等价适配」为准。
22. **P1/P2 不落库口径**：P0 不落地任何新持久化存储；后续 DB 版本升级、实体落库另立议题，不在契约 PR 夹带。master-plan 对应口径由 master 作者对齐，本 P0 仅补 Tombstone 本地 `revision` 便于一致。
23. **合并规则跨文档一致性**：master-plan 与调研中的 LWW/高号覆盖表述已按本 P0 §5.11 `versionVector` 因果后继口径对齐。

---

## 附录 A：本方案引用的既有锚点（事实基准）

| 类别 | 锚点 |
|---|---|
| 存储端口 | `web/src/services/storage/ports.ts:9` `KvPort`；`:22` `SessionPort`；`storage/memory.ts`；`storage/localKv.ts:29` |
| 学习端口 | `web/src/learning/ports/cardPort.ts:220` `CardPort`；`:103` `FlashCard`；`:149` `CardGroup`；`:176` `LearningWorkspace`；`:192` `LearningQa`；`:212` `LearningImportBatch` |
| Composer / 草稿 | `learning/services/cardAiComposer.ts:36`；`learning/ports/interactiveComposer.ts:69`；`cardService.ts:115` `ConfirmedDraft`；`:245` `createDraftCards`；`:247` `confirmCandidate` |
| Provider / 工具 | `services/providers/index.ts:30`；`config.ts:9` `ProviderId`；`:101` `ProviderCapabilities`；`services/chat/store.ts:58` `serverTools`；`api/types.ts:164,170,175,213` |
| 证据 / 清洗 / 脱敏 | `learning/services/cardEvidence.ts:34`；`services/diagnostics/collector.ts`（`sanitizeText`/`sanitizeUrl`）；`learning/services/srs.ts` |
| 归档 / DB | `services/chat/db.ts:13` `DB_VERSION`；`services/chat/history/format.ts:12,15` |
| 调研文档 | `docs/research/desktop-learning-workbench/` 四份（见文首清单） |

---

## 附录 B：R1 审核 finding → 本方案修复章节映射

> 审核记录：① `2026-12-31-...-p0-executability-review-r1.md`（可执行性）；② `2026-12-31-...-architecture-security-review-r1.md`（架构安全）；③ `2026-12-31-...-fact-review-r1.md`（事实审核）及后续复审。冲突项以统一决策 A–K 与仓库事实为准；指向 ADR / 调研的 finding 已在当前文档包对齐（ADR-014–019 追加、调研返工）；跨文档一致性以最新审核报告为准（状态见 §11.5）。

### B.1 可执行性 R1

| Finding | 修复章节 |
|---|---|
| B1 DTO 与标识类型整体未定义 | §5.2.1 端口 DTO 字段表（RunHandle/CancelAck/AccountRefMetadata/EvidenceRef/CapabilityProbeRequest/RunInput）；§5.1.2 标识类型别名与前缀正则 |
| B2 RunEvent 字段与冲突不变量口径不一致 | §5.1.5 完整 RunEvent Schema；§5.5 字段与不变量；§6 FT-A03、FT-A17 |
| B3 锚点/引用未对齐既有 `SourceQuote`/`CardSourceRef` | §5.6 Evidence（`sourceRefs`/`webSources`）；§5.8 CardDraft.source；§5.5 anchor；字段名复用 `cardPort.ts`，不新造 |
| H1 envelope 组合规则缺失 | §5.1.5 组合规则：公共 `$defs` 不含 `createdAt` 基类；各实体独立 required 自身 id/时间/revision；`$ref` 引用规则 |
| H2 同步实体无字段表 | §5.11 `Tombstone`/`SyncRevision`/`OfflineQueueItem`/`SyncEnvelope` 字段表与 `versionVector` 合并规则 |
| H3 测试双码/双结果/缺码/无上限 | §6 A–F 矩阵全量重排；§5.1.3 深度 32 / 缓冲 1024 / 消息上限；§6.1 自查表 |
| H4 错误码闭集不闭合、状态/码双义 | §5.9 错误码闭集；§5.4 状态枚举与错误码映射表；`OWNER_BLOCKED`（状态）与 `OWNER_BLOCKED_ERROR`（码）分离 |
| H5 Fake Runtime 无 PR 落点 | §10.2 PR1（契约纯函数 + fixtures + Fake Runtime，TS/Node）；WP-3 |
| H6 子结构/格式/条件规则不足 | §5.3–§5.8 逐实体字段表；§5.1.5 Anchor `if/then` 与跨域禁配；§5.1.2 格式正则 |
| H7 规则层语言栈悬空 | §6 层级注记；WP-2 产出；§10.2 PR1：规则层固定 TS/Node；Go 仅后续等价适配 |
| M1 `eventIds` 默认值与非空 invariant 冲突 | §5.6：`eventIds` 必填、无默认、≥1，空数组为非法 fixture |
| M2 自查表漏列用例 | §6.1 覆盖自查表全量重排 |
| M3 「不推 origin」与「助手发起 PR」流程冲突 | §10.3 fork/上游口径（origin 只读、fork 可推、PR 到上游 main、不直推 main、不 merge） |
| M4 新目录未回写 AGENTS.md 目录地图 | §3 注记：未来目录落地时由对应 PR 回写 `AGENTS.md` §2；P0 不改 AGENTS.md |
| M5 `profileHash` 归一化未定义 | §5.1.5 归一化四步规则（递归键排序/UTF-8 紧凑 JSON/数组保序/排除字段）+ 可复算小例 |
| M6 Capability 报告命名不统一 | §5.9 `CapabilityReport`；§5.2.1 / §5.10 端口签名统一 |
| M7 Audit 标识 `eventId`/`id` 未统一 | §5.9 Audit 统一 `id` |
| M8 `workdirScope.root` 基准未定义 | §5.3：相对受控父目录 `<workspaceRoot>` 解析，禁止画像自填绝对根 |
| L1 `modelRef`/`configVersion` 格式未约束 | §5.3 正则约束；`modelRef` 中性 `adapter-defined`/`default`，不绑具体线上模型名 |
| L2 envelope ID 正则未逐实体对齐 | §5.1.2 前缀正则表（含 `cancel_`/`acct_ref_`/`prof_`） |

### B.2 架构安全 R1

| Finding | 修复章节 |
|---|---|
| B1 合并规则 LWW vs 因果后继矛盾 | §5.11 `versionVector` 严格支配/等值/分叉人工；WP-2 步骤 4/5；FT-F02/F03/F04；§11.5-23 |
| H1 RunEvent 缺 `profileHash` | §5.1.5 Schema `required`；§5.5 示例；§5.3 画像哈希不可变约束 |
| H2 ToolOwnership 状态机未闭合 | §5.4 全表：`OWNER_UNASSIGNED` 拒绝；401/403/能力冲突/`RUN_PROCESS_LOST`/`CREDENTIAL_ROOT_CROSS_ACCESS` → `OWNER_BLOCKED`；`RUN_TIMEOUT`/`CHANNEL_UNAVAILABLE` 保 owner；`pendingRuns`/`pendingToolCalls`/排空/回收前置；重启在途 `RUN_PROCESS_LOST` 不自动续跑；FT-D01–D12、D16 |
| H3 隔离停留行为纪律、缺残余风险登记 | §8.5 残余风险：L2 仅证明 API 拒访，不代表 OS sandbox；FT-C09；§5.10 Adapter 硬准入 |
| H4 三源能力裁决未定义 | §5.9 裁决口径（画像请求 ∩ 账号允许 ∩ 探针 `supported===true`）；FT-D13/D14/D15 |
| M1 ADR-014 supersede 范围漏记 | §11.5-20：已在当前文档包追加 ADR-014–019 并对齐；实现仍须 owner 批准相应 ADR/方案 |
| M2 repo-baseline 残留 Go 存储表述 | §11.5-21：调研已返工，以 P0 TS/Node 口径为准 |
| M3 P1/P2 落库闸门衔接 | §11.5-22：P0 不落库；DB 升级另立议题 |
| M4 新旧链路消化钩子区分锚点 | §5.5 `chainKind` 枚举与纪律；FT-A17：`runtime_learning` 不触发旧 digest/旧卡 |
| M5 `accountRef` 悬挂引用解析 | §5.11 同步禁区与悬挂规则；FT-F11：按未绑定处理，不按别名换绑 |
| M6 Adapter 遥测/多账号硬准入 | §5.10 硬准入 1–5（配置根隔离、keyless 禁多账号、遥测默认关闭、`.env` 拒绝、结构化输出显式失败） |
| M7 工作区 `.env` 向上查找绕过 envAllowList | §5.3 envAllowList 与启动前扫描；FT-C10 |
| M8 时钟/修订机制未选型 | §5.11：`versionVector` 因果后继；`revision` 仅本地单调，不跨端比较 |
| L1 sealed 生命周期与幂等键复用 | §5.8 生命周期规则；FT-E11；§5.1.2 幂等键规则 |
| L2 离线队列满溢策略 | §5.11 队列满溢口径；FT-F12 |
| L3 附件孤悬展示口径 | §5.8 `images`（`CardImageRef[]`）；FT-E12 占位与孤儿标记 |
| L4 远程 GPU 过度声称 | §1.2、§7.2 vLLM 行、§11.4-19：无验证证据不宣称完整闭环；远程 Linux GPU 为**候选优先方向（非既定默认）**，目标机兼容 GPU 另案同等验收 |
| L5 不可变记录 vs 内容快照二分 | §5.11 合并规则；FT-F06 不可变只追加；FT-F04 向量分叉人工；FT-F05 调度字段本机优先 |
| L6 Evidence URL 与审计 origin 粒度差异 | §5.1.4 URL 分级；§5.6 完整 URL 校验；§8.3 审计/诊断强制降 origin |

### B.3 事实审核 R1

| Finding | 修复章节 |
|---|---|
| M1 Gemini 手动存档与自动 checkpointing 混写 | §7.2 Gemini 行：手动 `/chat save/resume/list/delete/share`（`~/.gemini/tmp/<project_hash>/`，不依赖 checkpointing 开关）与自动 checkpointing（文件快照 + `/restore`）分列；无头按 session ID 续接仍标未证实 |
| M2 DSH profile 清单不准（`tui` 误列、漏 `sdk-preset`） | §7.2 DSH 行：`web/headless/acp/sdk/sdk-preset/sdk-minimal/cua-mcp`；`tui` 非随附/可选，以官方 bundles 为准 |
| L1 `codex exec` 存在性佐证 | §7.2 Codex 行：存在性由官方 config-advanced 示例佐证；非交互 flags/退出码/输出契约仍标未证实 |
| L4 DSH 凭据路径口径 | §7.2 DSH 行：`$DSH_HOME/.credentials.yaml`（默认 `~/.dsh`） |
| L2 Claude Hooks 清单笔误 / L3 干净工作区快照口径 / L5 免费计划表述 / L6 Tauri 页未逐页打开 / L7 事件字段部分核实 | 调研已随当前文档包返工对齐；沿用 §7.3 探测纪律与 §11 待验清单，真实环境核实项不提前写成结论；跨文档一致性以最新审核报告为准 |

### B.4 统一决策 A–K 落点对照

| 决策 | 落点 |
|---|---|
| A 全 DTO/子结构/规则补全；规则层 TS/Node；Fake Runtime+L2 进 PR1；AGENTS.md 目录地图未来 PR 回写 | §5.2.1、§5.3–§5.11、§10.2、WP-2/WP-3、§3 |
| B RunEvent 必含 `profileHash`/`chainKind`；双哈希冲突；链路隔离；profileHash 归一化 | §5.1.5、§5.5、FT-A03/A17 |
| C 复用 `SourceQuote`/`CardSourceRef`/`CardWebSource`/`BlockSnapshot`/`ClozeState`/`CardImageRef`；`webSources` | §5.6、§5.8、§5.2.1 |
| D 取消继承 createdAt envelope；Audit `id`；Cancel `requestId`；`CapabilityReport`；`$ref` 规则 | §5.1.5、§5.9、§5.2.1 |
| E ToolOwnership 闭合：UNASSIGNED、唯一错误映射、`pendingToolCalls`、重启恢复、持久化 | §5.4、FT-D01–D12 |
| F 三源能力裁决；必需能力 unknown/false/不一致即阻塞、零出站 | §5.9、FT-D14 |
| G `versionVector` 合并（缺项按 0 对齐、空向量不入队）；活动墓碑唯一性与代次；Tombstone/SyncRevision/OfflineQueueItem/SyncEnvelope；显式 restore 不自动复活、非法 restore `RESTORE_INVALID`；账号引用不同步 | §5.11、FT-F02–F14 |
| H 侧车隔离残余风险；遥测默认关闭；多账号根隔离；`.env` 拒绝；keyless 禁多账号 | §8.5、§5.10、FT-C09/C10 |
| I 唯一错误码；sealed 生命周期；附件占位；队列满溢；深度/缓冲上限 | §6 全矩阵、§5.1.3、§5.8 |
| J fork 流程：origin 只读、fork 可推、PR 到上游 main、不直推 main、不 merge | §10.3、§10.2、§10.1 |
| K GPU 口径：远程 Linux GPU 为候选优先方向（非既定默认），兼容 GPU 另案同等验收，无证据不闭环 | §1.2、§7.2、§11.4-19 |
