# 桌面学习工作台：架构 / 账号工具冲突 / 同步安全 独立审核报告 R1

- 审核日期：2026-12-31（Asia/Shanghai）
- 审核身份：独立架构/账号工具冲突/同步安全审核者；未参与被审方案编制，不代表 owner 批准。
- 审核方式：只读阅读被审文档与基线源码锚点；**未改被审文档、未写代码、未登录、未读凭据、未运行第三方代码、未做 git 写操作**。
- 审核基线：`/home/user/Doubao/chats/729305557991426/chat-app/` 仓库只读核对。

## 1. 审核范围

### 1.1 已完整阅读的文档

| 文件 | 章节覆盖 |
|---|---|
| `docs/2026-12-31-desktop-learning-workbench-master-plan.md` | §0–§18 全文（目标/非目标、基线、架构、事件契约、账号与 Runtime、工具仲裁、制卡链路、同步策略、安全、路线、ADR 关系、回退、Owner 拍板项） |
| `docs/2026-12-31-desktop-learning-workbench-p0-execution-plan.md` | §1–§11 全文（P0 目标/停机条件、拓扑纪律、WBS、端口契约、Fake Runtime 矩阵、探测计划、凭据禁区、基线门禁、准入与排期） |
| `docs/decisions.md` | ADR-001–013 复核；ADR-014–019 逐条核对（重点 014–019） |
| `docs/research/desktop-learning-workbench/learning-sync-security-design.md` | §1–§11 全文（威胁模型、账号/凭据、工具仲裁、证据链、同步合并、墓碑、队列、审计、基线技术债） |
| `docs/research/desktop-learning-workbench/repo-baseline.md` | §1–§4 全文（源码锚点、边界盘点、ADR 复评关系表） |
| `docs/research/desktop-learning-workbench/runtime-capabilities.md` | §1–§6 全文（Claude / Codex / Gemini / DSH / dsh-go 官方能力与限制） |
| `docs/research/desktop-learning-workbench/desktop-vllm-capabilities.md` | §1–§6 全文（Tauri 2 边界、WSL/Docker/SSH、vLLM 能力与证据边界） |
| `AGENTS.md` | 硬约束、证据分层、凭据/秘密纪律、同步禁区基线 |

### 1.2 基线源码锚点只读核对结果（与 `repo-baseline.md` 描述相符）

- `web/src/services/storage/ports.ts:9` `KvPort`、`:22` `SessionPort`；`web/src/learning/ports/cardPort.ts:220` `CardPort`（`FlashCard`/`CardGroup`/`LearningWorkspace`/`LearningQa`/`LearningImportBatch` 类型存在，行号偏差 ≤1）。
- `web/src/learning/services/cardService.ts:115` `ConfirmedDraft`、`:234` `CardService`、`:245` `createDraftCards`、`:247` `confirmCandidate`；`web/src/services/chat/db.ts:13` `DB_VERSION = 12`；`web/src/services/chat/history/format.ts:12` `EXPORT_FORMAT_VERSION = 5`、`:15` `MIN_EXPORT_FORMAT_VERSION = 3`。
- `web/src/services/providers/index.ts:23` `activeProvider`、`:30` `streamActiveMessage`、`:48` `verifyActiveCredential`；`web/src/services/chat/store.ts:66/69` `deepseek_read_url` / `deepseek_web_search` 工具声明；`web/src/learning/services/cardEligibility.ts:34–41` 原因码枚举（`ok/error_reply/inflight/refusal/template/empty_text/tool_only/stopped_not_complete/mode_b_cloze_not_auto`）。
- 聊天 BYOK 秘密落点：`web/src/services/storage/localKv.ts:3–7` 为 localStorage 适配；与 `AGENTS.md` §1「Key 仅存本机前端私有存储」一致。
- `web/src/services/chat/learningHook.ts:9–12` 钩子注释「本钩子只接普通聊天回合」；`web/src/learning/services/workspaceQa.ts:2/54` 学习工作区问答复用 `streamActiveMessage` 门面。

### 1.3 审核重点

普通 BYOK 与 Go Runtime 隔离；DeepChat 独占学习/CardPort/SessionPort 与 Runtime 不直读 IndexedDB；账号中心 accountRef/别名/能力与官方凭据/OS 钥匙串边界；各 Adapter 分立且不自动换账号/Provider/工具；`web_search`/`read_url` 单 owner 在会话生命周期、在途 run、错误/离线/重连下的仲裁；RunEvent→Evidence→Checkpoint→sealed Draft→人工确认全链零绕写；E2EE 默认关闭、字段白名单、密钥/撤销、因果冲突、墓碑防复活、批次原子与本地队列一致性；旧 ADR 有限 supersede 准确性；P0–P5 依赖、基线、回退可落地性；远程 GPU 结论是否过度声称。

## 2. 威胁 / 不变量核对表

| # | 不变量 | 核对结果 | 依据 / 缺口位置 |
|---|---|---|---|
| I1 | 普通聊天 BYOK 与 Go Runtime 凭据/配置/缓存/出站通道分离，互不读写 | **部分缺口**：规则一致，但隔离为行为纪律，无进程级强制边界，见 H3 | 主计划 §7.3；P0 §8.1；ADR-015 结论 5 |
| I2 | DeepChat/Web 独占学习状态与 `SessionPort`/`CardPort`；Runtime 不直读/直写 IndexedDB、不建第二套 SRS、P0 不双写 | **一致**（除调研文档残留表述 M2） | 主计划 §5.1、ADR-014 结论 4；P0 §2.2.2、§3 目录表 |
| I3 | 账号中心只存元数据；秘密留官方配置/OS 钥匙串/既有私有秘密通道；不存明文令牌/私钥/自定义头值 | **一致** | 主计划 §7.1/§7.2；P0 §8.1；ADR-015 结论 1–2 |
| I4 | Claude / Codex / Gemini / DSH 各自 Adapter 接缝；不自动换账号/Provider/工具；零自动重试；dsh-go 不作 Adapter | **一致**（准入探针覆盖不全，见 M6） | 主计划 §7.4；P0 §5.10；ADR-015 结论 4/7；枚举闭集 |
| I5 | `web_search`/`read_url` 同一会话单 owner；仲裁纯函数、显式归属、阻塞态显式确认 | **部分缺口**：状态机存在未闭合分支，见 H2；能力位裁决缺口见 H4 | 主计划 §8.1–§8.4；P0 §5.4、FT-D01–D10 |
| I6 | RunEvent→Evidence→Checkpoint→sealed Draft→人工确认；确认是转正唯一入口；失败零半套写入 | **部分缺口**：契约字段缺失见 H1；新旧链路服务层锚点缺口见 M4 | 主计划 §6.1–§6.5、§9.1/§9.2；P0 §5.5–§5.8、FT-E01–E10；ADR-017 |
| I7 | E2EE 默认关闭；字段白名单驱动打包；秘密/代码依赖/构建缓存永不入同步包；墓碑防复活；批次原子提交与本地事务边界不混 | **一致**；合并规则与调研文档矛盾，见 B1 | 主计划 §10.1–§10.7；ADR-018；P0 §WP-8、FT-F01–F11 |
| I8 | 因果合并：仅因果后继（非分叉）自动应用；分叉转人工，不做静默 LWW、不静默二选一 | **矛盾**：调研文档 §7.4/§7.6 仍为 LWW/修订号更高即应用，见 B1 | 主计划 §10.4；ADR-018 结论 6；调研 §7.4:284、§7.6:305 |
| I9 | 旧 ADR 只做有限 supersede，旧文不回改；冲突条款在新 ADR 标注复评范围 | **部分缺口**：ADR-014 复评范围漏记 ADR-002 形态与 ADR-003 直连，见 M1 | decisions.md ADR-014 关系段；repo-baseline §4:209–210；主计划 §16:744 |
| I10 | P0–P5 依赖清晰；稳定基线前置；回退可落地；不把沙箱/调研结论写成真机闭环 | **基本一致**；P1/P2 持久化衔接缺口见 M3；GPU 措辞见 L4 | 主计划 §13、§14、§17；P0 §9、§10.1；ADR-019 |
| I11 | 远程 GPU 为候选路径；本机无 GPU 不宣称完整闭环；CPU/WSL2 仅开发冒烟 | **一致**；措辞仍有过度声称风险，见 L4 | desktop-vllm-capabilities §3.3/§4.5；主计划 N8；ADR-019 结论 5 |

## 3. Findings

### 3.1 Blocker

#### B1 同步合并规则两份文档口径矛盾（LWW vs 因果后继），可导致分叉修订静默覆盖本机已确认学习内容

- **位置**：
  - `docs/research/desktop-learning-workbench/learning-sync-security-design.md` §7.4 内容快照行（:284）：「按修订号 last-writer-wins；双方在互不覆盖期间都改过的，标记冲突待人工核对」；§7.6 重放规则（:305）：「修订号更高 → 应用一次」。
  - 对照 `docs/2026-12-31-desktop-learning-workbench-master-plan.md` §10.4（:505–519）：「仅当远程记录是本地版本的明确因果后继（非分叉）才可自动应用；分叉转人工，不静默 LWW」；`docs/decisions.md` ADR-018 结论 6（:430–431）：「分叉修订即使修订号更高也不自动应用，不得静默二选一」；P0 `FT-F05/F06`（:858 起）。
- **场景**：两台设备离线期间各自修改了同一张已确认卡片的 front/backText/backBlocks/标签；重连后本地合并纯函数执行快照合并。
- **攻击 / 失败路径**：后续 PR 或实施者以调研文档 §7.4/§7.6 为准（按修订号 LWW、修订号更高即应用），在双方互不覆盖期间都改过、且远程修订号更高的分叉快照被自动应用，覆盖本机已确认卡片内容；用户的人工核对冲突标记不会出现，已确认内容静默丢失。该口径与 ADR-018 结论 6、主计划 §10.4 直接冲突，属于可造成数据丢失的冲突性文档矛盾。
- **精确修复建议**：
  1. 调研 §7.4 内容快照行改写为：仅当远程记录是本地版本的明确因果后继（非分叉）才可自动应用；分叉修订即使修订号更高也转人工冲突，不静默二选一、不按修订号 LWW。
  2. 调研 §7.6 按主计划 §10.6 二分：不可变记录按幂等键去重、应用一次；内容快照先过因果后继判定；删除「修订号更高 → 应用一次」无条件表述。
  3. 三份文档（调研、主计划、ADR-018）合并规则逐字对齐；补 FT-F05/F06 分叉用例：本地先行、远程分叉且修订号更高时必须转人工，不得自动应用。

### 3.2 High

#### H1 RunEvent 契约缺 `profileHash` 字段，主计划画像版本冲突不变量无法编码

- **位置**：主计划 §6.1 字段表（:243）与不变量（:253）要求 RunEvent 携带 `profileHash`，且「同一 `runId` 下 `seq` 相同但 `profileHash` 不一致视为冲突，拒绝落事件并告警」；P0 §5.1.5 RunEvent schema（:327–343）`required`/`properties` 均无 `profileHash`；P0 §5.5 RunEvent 示例（:496–508）与去重规则（:511）只比对 `sourceHash`。
- **场景**：同一 `runId` 回放/重放事件期间执行画像已变更（画像任何字段变更生成新 `profileHash`，见 P0 §5.3:458），事件序号复用。
- **攻击 / 失败路径**：schema `additionalProperties: false`（P0 §5.1.5）会拒收 `profileHash`；冲突判定只比对 `sourceHash`，画像版本错配的事件被当作同序号去重或合法落库，主计划 §6.1 的画像版本绑定不变量落空，在途 run 与新画像事件混链，证据链归属不可信。
- **精确修复建议**：在 RunEvent schema `required`/`properties`、§5.5 字段表与示例中补 `profileHash`（string，`sha256:` 前缀，不可变）；同 `(runId, seq)` 下 `profileHash` 或 `sourceHash` 任一不一致即判 `SEQ_CONFLICT`；补探针用例：画像变更后在途 run 的旧画像事件被拒绝并记审计。

#### H2 ToolOwnership 仲裁状态机存在未闭合分支，纯函数「给定输入唯一输出」承诺不成立

- **位置**：主计划 §8.2（:383–391）、§8.3（:392–403）；P0 §5.4（:463–491）；FT-D01–D10（:828–842）。
- **缺口 a（UNASSIGNED 首回合行为未定义）**：规则 2 只规定显式选择迁移；会话处于 `UNASSIGNED` 时首回合即触发联网工具调用，文档未规定放行、阻塞还是默认 offline。
- **缺口 b（错误码 → 状态映射二选一标准缺失）**：FT-D04 `AUTH_UNAUTHENTICATED` 预期为「停留当前状态/转 `OWNER_BLOCKED`」，同一输入允许两种输出，未给判定标准；FT-D05 同口径。
- **缺口 c（进程丢失 / 重连恢复口径未定义）**：Runtime 进程丢失、窗口关闭重启、IPC 重连后，`ownerMode`、`accountRef`、`pendingRuns` 与在途 run 如何恢复/重置未定义；事件流重连续读只解决 `afterSeq`（主计划 §5.2），不解决 owner 状态恢复。
- **缺口 d（pendingRuns 计数粒度与结算时点未定义）**：未明确计数为 run 级还是工具调用级；一个回合内并发多个 `web_search`/`read_url` 如何计数；工具结果返回后、回合未收尾时 run 是否仍算在途；切换前置「结算在途 run」的结算时点未定义。
- **攻击 / 失败路径**：状态机纯函数在上述输入下输出不唯一，违反 P0 §5.4「仲裁判定为纯函数」与 FT-D 验收前提；实施者可能各自实现，出现未显式归属即发起通道工具、错误后自动恢复、在途计数不清导致并发双 owner 等行为。
- **精确修复建议**：
  1. P0 §5.4 补：`UNASSIGNED` 下工具调用默认拒绝，不发起 deepchat 通道工具，直到显式归属。
  2. 补错误码 → 状态确定性映射表：哪些错误码必转 `OWNER_BLOCKED`、哪些停留当前状态；reasonCode 闭集对齐 §5.9。
  3. 补进程/重连恢复状态机：owner 状态持久化口径；未持久化时回 `UNASSIGNED` 并阻塞在途工具；重连后在途 run 的处置（继续/取消/标记失效）明确。
  4. 明确 `pendingRuns` 计数粒度（run 级/工具调用级）与结算时点（回合收尾/工具结果归队）；补对应 FT-D 用例覆盖首回合、重连恢复、并发工具调用计数。

#### H3 聊天 BYOK 与 Go Runtime 的隔离停留在行为纪律，缺强制边界与残余风险登记

- **位置**：主计划 §7.3（:351–356）、§11.4（:582–589）；P0 §8.1（:937–943）；基线事实：聊天 BYOK 存 localStorage（`localKv.ts:3–7`；`AGENTS.md` §1）。
- **场景**：Go 侧车与 Web 进程在同一 OS 用户下运行；侧车进程（或其依赖被供应链污染）直接读取 WebView profile 目录下的 localStorage/IndexedDB，取得聊天 BYOK Key 与自定义额外请求头。
- **攻击 / 失败路径**：文档只规定「Runtime 不读取/不缓存/不转发」，无进程级边界；主计划 §11.3（:579）的 Tauri FS scope deny 只约束经 Tauri FS 插件的前端 API，不约束 Go 侧车自身的系统文件调用；§11.4 残余风险未登记此跨进程读取威胁；也无探针验证侧车进程不可访问聊天密钥目录。隔离承诺在当前架构下不可被强制保证。
- **精确修复建议**：
  1. 主计划 §11.4 与 ADR-015 显式登记残余风险：同用户进程之间无 OS 级隔离，跨进程隔离当前为契约纪律，待后续安全存储/沙箱方案加强。
  2. 补充强制缓解：侧车进程对 WebView 数据目录、凭据目录、密钥目录无文件访问；路径 deny 清单覆盖侧车系统调用层，而不仅是 Tauri FS 插件 scope。
  3. P0 探针增加「侧车进程尝试读取聊天密钥键值/对应文件被拒」用例（L1/L2 层级）；主计划 §18.2 Q3 明确 BYOK 秘密在 Web/桌面 WebView 层的可达边界，侧车不持有任何读取路径。

#### H4 三处能力声明（账号中心 / 探针报告 / ExecutionProfile.capabilities）优先级与冲突裁决未定义

- **位置**：主计划 §7.1（:329–342）、§7.4（:357–364）；P0 §5.3 `capabilities` 行（:451）、§5.9 Capability（:689–724）、§5.2 `AgentRuntimePort` 能力列表。
- **场景**：账号中心登记某账号 `tools=true`，但探针 observed `tools=false`；或 Profile 快照 `capabilities` 与账号声明、探针报告三者不一致。
- **攻击 / 失败路径**：入口禁用/能力位短路以哪份为准未规定；若以账号声明为准，探针失效的通道被开放，工具被先发起后丢弃（违反能力位短路纪律，对齐 ADR-005 决策 4）；若以探针为准，账号中心成为死数据。FT-D07/FT-D09 只覆盖单份声明与三态上报，未覆盖多源冲突。
- **精确修复建议**：定义裁决顺序——探针报告 > 账号声明 > 画像快照；任一来源缺失或不一致，能力位按最保守值（`false`）并转 `OWNER_BLOCKED`/降级；把 Capability 三态（supported/observed/unknown）与账号声明的映射表写入 P0 契约；补纯函数用例：三源不一致时入口禁用且不发起工具。

### 3.3 Medium

#### M1 ADR-014 有限 supersede 范围漏记 ADR-002 形态条款与 ADR-003 直连边界

- **位置**：`docs/decisions.md` ADR-014「与旧 ADR 的关系」（:346–349）；对照 `repo-baseline.md` §4 表行（:209 ADR-002、:210 ADR-003）；主计划 §16（:744）。
- **场景**：后续复核者按 ADR-014 关系段判断旧决策的失效范围。
- **失败路径**：repo-baseline §4 明确要求新 ADR「明确 supersede ADR-002 中『桌面不做原生壳』隐含口径，备选条目更新」，并复评 ADR-003 出站直连/保活边界；ADR-014 仅写「对齐 ADR-002、对齐 ADR-003」，未登记 supersede 范围。旧文条款是否被有限 supersede 存在歧义，未来实施或评审可能误判桌面壳形态、Runtime 出站直连边界与旧 ADR 的冲突关系。
- **精确修复建议**：ADR-014 关系段补：有限复评 ADR-002 形态条款（WebView 薄壳形态新增 Tauri 2 桌面壳；「不做自建后端」结论不变）；有限复评 ADR-003 出站边界（Runtime 自持出站不属浏览器直连口径；普通聊天 BYOK 仍走浏览器直连）；主计划 §16 同口径更新。旧 ADR 原文不回改。

#### M2 repo-baseline §2.1/§2.3 残留「Go 侧重建存储/IndexedDB 适配」表述，与收紧后端口独占口径矛盾

- **位置**：`repo-baseline.md` §2.1 表行（:140）「存储适配层（IndexedDB / 内存夹具）需在新进程重建」；§2.3 适配层（:155）「Go 侧需重建存储、出站、定时器 / 可见性等适配」；对照主计划 §5.1（:192–201）、ADR-014 结论 4（`decisions.md:333`）、P0 §2.2.2（:77）、§3 目录表 runtime-go 行（:112）。
- **场景**：实施者按基线调研为 Go 侧规划第二套学习存储适配。
- **失败路径**：该表述与「Runtime 不直读写 IndexedDB、不建第二套 SRS、`SessionPort`/`CardPort` 独占在 Web」直接冲突，可能诱导 Go 侧直连 DB v12 或另建学习库，违反 R2 与 P0 不双写纪律。
- **精确修复建议**：修订 repo-baseline 这两处表述：Go 侧仅重建自身执行/出站/生命周期适配；学习与会话存储适配不在 Go 侧重建；IndexedDB 读取/迁移在另立迁移 ADR 前禁止。研究文档属可更新文档（非历史 ADR/历史评审），可直接对齐收紧后口径。

#### M3 P1/P2 新实体持久化落点与 P3 落库闸门衔接未写明，存在私自落库风险

- **位置**：主计划 §14（:682–694）、§14.3 T12（:695 起）；P0 §1.3 非目标（:31）、§9.1（:79）。
- **场景**：P1 落地 RunEvent/Evidence、P2 落地 Checkpoint/Draft 实体。
- **失败路径**：文档只写 P0 不落库、P3 前落库方案另批；未写明 P1/P2 实体仅内存/夹具存活、重启即失，且不得在 P1/P2 引入本地持久化。实施者可能为调试方便先落库，形成未审批的 schema 落点与事实上的双写。
- **精确修复建议**：§14 阶段表补 P1/P2 持久化口径：实体生命周期限进程内存/测试夹具；持久化落点、DB 版本升级、additive 迁移方案为 P3 闸门前置议题；补退出条件：P1/P2 验收不含任何新持久化文件/表，`work/` 探针记录不进运行时产物。

#### M4 新学习链路与旧聊天成卡消化钩子的服务层区分锚点未定义，存在绕过 sealed Draft 闸门的旁路

- **位置**：主计划 §9.1（:412–424）、§9.2（:425–436）；P0 §2.4（:99–105）；基线：`learningHook.ts:9–12`、`workspaceQa.ts:2/54`。
- **场景**：Runtime 链路产生的 QA 回合在旧聊天 store 收尾时被旧钩子 `digestSettledReply` 消化，或被旧自动/半自动策略生成旧卡。
- **失败路径**：文档要求「编排入口分开」，但未定义服务层链路标记（sourceKind/链路锚点）如何在回合上标注、旧钩子如何按标记排除、回归用例如何锁定。若标记缺失，旧链路口径把新回合直出旧卡，绕过「sealed Draft → 人工确认」唯一转正入口（ADR-017 结论 2），形成证据链旁路。
- **精确修复建议**：契约中为回合/QA 记录加链路标记（旧 chat / 新 runtime 链路）；旧钩子与旧策略只接受旧链路标记；补纯函数/探针用例：新链路回合不触发旧 digest、不产生旧卡；ADR-017 补「链路标记隔离」不变量。

#### M5 accountRef/别名跨设备同步后的悬挂引用解析与冲突裁决未定义

- **位置**：主计划 §10.2（:485–494）、§7.1（:329–342）；ADR-015 结论 3（`decisions.md:359`）。
- **场景**：设备 A 同步了某 accountRef 的元数据；设备 B 本地无对应账号条目，后续实体回引该 accountRef。
- **失败路径**：文档规定「只同步本地引用与别名/能力、不跨设备绑定秘密」，但悬挂引用解析（视为未绑定/隐藏账号信息/等待重新绑定）、别名冲突（两端同名不同账号）裁决未规定；可能在 B 上错误关联到另一个本地账号，造成账号混用。
- **精确修复建议**：§10.2 补：accountRef 在对端解析不到本地条目时按未绑定处理，实体不换绑、不显示别名；别名冲突以 accountRef 为准并转人工；补对应合并纯函数用例。

#### M6 Adapter 准入探针清单未显式覆盖遥测/日志默认上传与多账号隔离硬条件

- **位置**：主计划 §7.4（:357–364）、§15；P0 §5.10（:763–780）、WP-6（:211–221）；调研 D-F11（DSH 日志默认上传）、D-F6（同用户进程凭据共享）、C-F18（两 Console keyless 会话不可分离）。
- **场景**：DSH/Claude Adapter 接入前探针只核 CLI 存在与出站事件形态。
- **失败路径**：调研已登记的默认上传/凭据共享/keyless 不可隔离限制，未列入 ADR-015 接入硬条件清单；探针未过项可能被当作一般观察项放行，造成学习内容/日志外传，或两账号凭据在同一配置根下混用。
- **精确修复建议**：P0 §5.10/WP-7 探针表补硬准入项：默认遥测/日志/崩溃上报关闭或显式确认；多账号/多配置根隔离实测通过；keyless 多会话不可隔离时禁止以单 Adapter 挂多账号；未过项对应 Adapter 禁用。

#### M7 工作区 `.env` 向上查找可能绕过 envAllowList 秘密管控

- **位置**：P0 §5.3 `envAllowList` 行（:453）、§5.10 配置根（:763–780）；调研 G-F3（Gemini CLI 从 cwd 向上查找 `.env`）。
- **场景**：受控工作区根内遗留 `.env`（含模型令牌/端点秘密），Gemini/其他 CLI 启动时自行加载。
- **失败路径**：`envAllowList` 只控制父进程传入子进程的环境变量；CLI 自身读取 cwd 向上 `.env` 的行为不受白名单约束；工作目录受控根内 `.env` 可带入秘密，且秘密可能进入进程环境快照或日志。
- **精确修复建议**：工作区根策略补：禁止在受控根内写入/保留 `.env` 类秘密文件；Adapter 启动前探测并拒绝；CLI 支持的禁用 dotenv 加载参数纳入配置根；探针用例覆盖工作区放置 `.env` 后秘密不进子进程环境快照。

#### M8 因果后继判定所依赖的时钟/修订机制未选型，P0 合并纯函数输入语义不完整

- **位置**：主计划 §14.3 待验证 12（:704 起）；P0 §6.4 FT-F05/F06（:858 起）；调研 §7.4/§7.6。
- **场景**：分叉合并判定需要因果关系记录。
- **失败路径**：规则要求「明确因果后继」，但判定依据（修订号/逻辑时钟/向量时钟/版本向量）未冻结；FT-F05/F06 纯函数的输入字段（因果上下文）未定义，P0 验收时合并规则可能退化为修订号比较（与 B1 同源风险）。
- **精确修复建议**：P0 契约冻结合并判定所需的因果元数据字段（前驱修订/时钟）；时钟选型列入 P0 探针议题；选型冻结前，FT-F05/F06 标记为规格就绪、不宣称可验收分叉合并。

### 3.4 Low

#### L1 sealed Draft 生命周期回流与丢弃后幂等键复用口径未定义

- **位置**：主计划 §6.4（:290–307）；ADR-017（`decisions.md:395–417`）；基线 ADR-012 决策 3 仅覆盖卡片软删。
- **修复建议**：明确 sealed 后禁止回 draft 改稿；丢弃草稿级联取消关联子草稿；被丢弃草稿的幂等键/指纹不得被后续新草稿静默复用；补状态迁移图与回归用例。

#### L2 离线队列满溢降级策略未定义

- **位置**：主计划 §10.7（:539–548）。
- **修复建议**：定义队列容量上限；满时新操作显式拒绝/回滚并提示，不静默丢操作；隔离项处置口径已有，补满溢口径。

#### L3 附件二进制孤悬（同步后对端无原件）展示口径未规定

- **位置**：主计划 §10.1 白名单（:473–484）、§6.2 附件引用（:255–270）。
- **修复建议**：明确对端缺原件时卡片题图/几何原图占位与不可用状态；hash 引用保留，不伪造成可显示。

#### L4 远程 GPU 结论措辞仍有过度声称风险

- **位置**：ADR-019 结论 1（`decisions.md:451`）；主计划 §4.2、N8（:60）；`desktop-vllm-capabilities.md` §3.3（:91–101）。
- **修复建议**：「默认/优先路径：远程 Linux GPU」改为「候选优先方向；SSH/Docker/模型加载/端点返回证据达标前不宣称闭环」；CPU/WSL2 仅开发冒烟口径保持。

#### L5 调研文档未对齐「不可变记录 vs 内容快照」二分

- **位置**：调研 §7.6（:305）；对照主计划 §10.6（:531–538）。
- **修复建议**：随 B1 一并修正：调研重放规则按二分改写，与主计划 §10.6 一致。

#### L6 Evidence 完整 URL 与审计 origin 两级脱敏粒度差异需显式说明

- **位置**：P0 §8.3（:951–957）、§5.6 示例（:518–554）；主计划 §9.5（:453–468）；FT-E04/E09。
- **修复建议**：明确 Evidence 保留非敏感 query（如 `section=2`），审计/诊断强制降 origin；token/password/会话类 query 两层一律剔除；补两层脱敏示例对照。

## 4. 已核对一致的关键结论（避免误报）

- 端口独占与 Runtime 不直读 IndexedDB：主计划 §5.1、ADR-014 结论 4、P0 §2.2.2/§3 目录表口径一致（M2 仅为调研文档残留表述）。
- 凭据禁区：秘密不进源码、消息载荷、事件、证据、检查点、草稿、审计、诊断、截图、导出、同步包、离线队列、fixture、`work/` 记录，三份文档一致（P0 §8.1:937–943；主计划 §7.2；ADR-015 结论 6）。
- Adapter 分立与零自动切换：枚举闭集（`adapter_claude_code/adapter_codex/adapter_gemini/adapter_dsh`，dsh-go 排除）、零自动重试、凭据不回流口径一致。
- 证据链顺序：E1–E6、人工确认唯一转正入口、旧链路兼容事实不外推，主计划/ADR-017/P0 FT-E 矩阵一致（M4 仅为服务层锚点缺口）。
- 同步安全基线：E2EE 默认关闭、字段白名单驱动打包、墓碑 TTL 防复活、批次原子提交与本地事务边界区分、审计默认仅本地留存，口径一致（B1 仅为合并规则矛盾）。
- 基线锚点、技术债登记（TD-030/031/032/033）与 `handoff.md` 实测门禁数字一致；未发现把沙箱/调研推论写成真机已验证闭环的表述。
- 远程 GPU 事实表（V-F1–F10、W-F1–F5、T-F1–F18）标注了访问日期与限制；证据边界声明（未接触真实 GPU/主机/镜像）与 AGENTS.md 证据分层纪律一致。

## 5. 审核结论

本次审核未发现已落地的越界绕过人工确认、凭据混用或工具双 owner 实现（P0 尚未写码）；但存在 1 项可导致已确认学习内容静默丢失的文档合并规则矛盾（B1），以及契约字段缺失、仲裁状态机未闭合、隔离缺强制边界、能力多源裁决缺失等 High 级缺口。上述项在修复并经复核前，不建议进入 P0 契约冻结后的施工阶段。

VERDICT: REWORK
