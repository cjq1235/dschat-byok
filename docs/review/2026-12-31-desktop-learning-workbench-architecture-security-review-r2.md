# 桌面学习工作台：架构 / 账号工具冲突 / 同步安全 独立复审报告 R2

- 复审日期：2026-12-31（Asia/Shanghai）
- 复审身份：独立架构/账号工具冲突/同步安全审核者；未参与编制，独立审核不等于 owner 批准。
- 复审方式：只读重读返工后的全部被审文档与基线锚点；**未改被审文档、未写代码、未登录、未读凭据、未运行第三方代码、未做 git 写操作**。
- 上一轮：`docs/review/2026-12-31-desktop-learning-workbench-architecture-security-review-r1.md`（下称 R1）。
- 复审范围：逐条核对 R1 B1/H1–H4/M1–M8/L1–L6 闭环情况；并检查本轮新增回归：错误事件确定性阻塞/保 owner、能力失败码与状态分离、`chainKind` 三链隔离、同 OS 残余风险不夸大、`versionVector` incoming/current 方向与墓碑/队列/调度语义、账号元数据默认不同步、P0–P5 门禁与 fork 流程。

## 1. 本轮重读的文档

| 文件 | 版本状态 |
|---|---|
| `docs/2026-12-31-desktop-learning-workbench-master-plan.md`（868 行） | 返工后版本 |
| `docs/2026-12-31-desktop-learning-workbench-p0-execution-plan.md`（1360 行） | 返工后版本 |
| `docs/decisions.md`（589 行，ADR-001–013 原文未回改；ADR-014–019 Proposed） | 返工后版本 |
| `docs/research/desktop-learning-workbench/learning-sync-security-design.md`（618 行） | 返工后版本 |
| `docs/research/desktop-learning-workbench/repo-baseline.md`（298 行） | 返工后版本 |
| `docs/research/desktop-learning-workbench/runtime-capabilities.md`、`desktop-vllm-capabilities.md` | 抽查无新回归 |

基线锚点（`ports.ts`/`cardPort.ts`/`cardService.ts`/`db.ts`/`format.ts`/`providers/index.ts`/`store.ts`/`cardEligibility.ts`/`localKv.ts`/`learningHook.ts`/`workspaceQa.ts`）与 R1 核对一致，未发生漂移。

## 2. R1 Finding 逐条闭环核对

| R1 编号 | 状态 | 闭环证据（文件/章节/用例） | 残留 |
|---|---|---|---|
| **B1** 合并规则 LWW vs 因果后继矛盾，可致分叉覆盖本机已确认内容 | **CLOSED** | 合并口径统一为 per-entity `versionVector` 严格支配：主计划 §10.4 :536–555；ADR-018 结论 6（`decisions.md:512`）；安全设计 §7.4.1/§7.4.3/§7.6（:297–346）；P0 §5.11 :903–909、FT-F02/03/04（:1053–1055）。三处均明确：等值去重、严格支配自动应用、分叉（含远程 `revision` 更高）转人工，**不做静默 LWW、不按高 revision/时间戳/设备来源自动应用**。 | 见 N1（分量缺失比较规则未冻结）、N2（墓碑 vs 因果后继更新顺序未定义）。 |
| **H1** RunEvent 契约缺 `profileHash`，画像版本冲突不变量无法编码 | **CLOSED** | P0 §5.1.5 RunEvent schema `required` 含 `profileHash`（:381）、字段定义（:388）；§5.5 :589–604 同序号下 `profileHash` 或 `sourceHash` 任一不一致判 `SEQ_CONFLICT`；FT-A03（:965）；主计划 §6.1 :243/:254。 | 无。 |
| **H2** ToolOwnership 状态机未闭合（UNASSIGNED 首回合、错误映射二选一、重连恢复、计数粒度） | **CLOSED** | P0 §5.4 :535–577：UNASSIGNED 拒绝工具（`OWNER_UNASSIGNED`）；错误码→状态唯一映射表（:573–575）；`pendingRuns`（run 级）+ `pendingToolCalls`（逐条）双计数；重启/重连旧在途 run 标 `RUN_PROCESS_LOST` 阻塞、人工确认后才恢复、不自动续跑。FT-D01–D12、D16（:1011–1024）。ADR-016 结论 3（`decisions.md:416–422`）。 | 无。 |
| **H3** 隔离停留行为纪律、缺残余风险登记与强制边界声明 | **CLOSED** | 残余风险显式登记：主计划 §11.4 :620–626、威胁 T12 :599；P0 §8.5 :1158–1160；ADR-015 结论 5（`decisions.md:365`）。明确：L2 探针只证明 Runtime API 层拒访，**不代表 OS sandbox/容器强制隔离**；Tauri FS scope 不约束 Go 侧车系统调用；OS 隔离另案；该残余风险须 owner 接受（P0 §1.3 停机条件 2 :41）。FT-C09（:1005）。 | 无夸大表述；无。 |
| **H4** 三源能力裁决优先级/冲突未定义 | **CLOSED** | 有效能力 = 画像请求 ∩ 账号允许 ∩ 探针 `supported===true`；任一 unknown/false/不一致 → 最保守 `false`，`CAPABILITY_UNSUPPORTED`、转 `OWNER_BLOCKED`、零出站；能力错误不归 `OWNER_CONFLICT`。主计划 §7.1.1 :337–340；P0 :837、FT-D13/14/15（:1023–1025）；ADR-016 结论 3 :419。 | 无。 |
| **M1** ADR-014 supersede 范围漏记 ADR-002 形态、ADR-003 直连边界 | **CLOSED** | ADR-014「与旧 ADR 的关系」（`decisions.md:346–349`）已补：有限复评 ADR-005 决策 2 桌面条款、ADR-004 语言选型、ADR-002 形态条款（后端结论不变）、ADR-003 适用范围限定（Runtime 新域出站，普通聊天仍浏览器直连）。主计划 §16 :783。旧 ADR 原文未回改（ADR-005 决策 2 原文 :93 仍为「不做桌面原生壳」）。 | 无。 |
| **M2** repo-baseline 残留「Go 侧重建存储/IndexedDB 适配」表述 | **CLOSED** | 基线 §2.1 :140 改为「存储适配层（IndexedDB/内存夹具）**不随 Go 侧重建**」；§2.3 :153/:155 规则层不在 Go 重建存储/调度，Go 侧仅重建自身执行/出站/生命周期/审计适配，不碰 IndexedDB、不落地第二套 SRS；§3.3 缺口 6 :198。P0 §2.2.2/§3 目录表与之一致。 | 无。 |
| **M3** P1/P2 实体持久化落点与 P3 落库闸门衔接未写明 | **CLOSED** | 主计划 §14 表 P1/P2 行：新链路实体仅限内存/fixtures，重启即失，不新增持久化文件或表；持久化落点与 additive schema 留待 P3 闸门前置议题另行批准；P3 行明确「不接受永远无落库方案」。P0 §11.5-22 :1295。 | 无。 |
| **M4** 新旧链路消化钩子缺服务层区分锚点，存在绕过 sealed Draft 闸门旁路 | **CLOSED** | `chainKind ∈ {legacy_chat, legacy_learning, runtime_learning}` 三链枚举：P0 §5.1.5 :389、§5.5 :603；旧钩子/旧策略只接受旧链标记，`runtime_learning` 不触发旧 digest、不产生旧卡；标记缺失/不自洽按阻塞处理。FT-A17（:979）；ADR-017 结论 8（`decisions.md:467`）；安全设计 §4.1 :94。 | 见 N5（交叉引用编号笔误）。 |
| **M5** `accountRef` 悬挂引用解析与别名冲突裁决未定义 | **CLOSED** | 对端解析不到本地条目 → 按未绑定处理，实体不换绑、不显示别名；禁止按别名/历史上下文换绑到另一账号；同名别名冲突以 `accountRef` 为准转人工。主计划 §10.2 :519；P0 §5.11 :949、FT-F11（:1062）；安全设计 §7.2 :280、§9.2 :427；ADR-018 结论 3（`decisions.md:505`）。 | 见 N3（实体 `accountRef` 打包剥离口径待明确）。 |
| **M6** Adapter 遥测/多账号隔离未列硬准入 | **CLOSED** | 硬准入：遥测/日志/崩溃上报默认关闭或显式确认；多账号/多配置根隔离实测通过；keyless 多会话不可隔离时禁止单 Adapter 挂多账号。主计划 §7.4 :374–376；P0 §5.10 :893–897；ADR-015 结论 7（`decisions.md:367–370`）、复评条件 :386。 | 无。 |
| **M7** 工作区 `.env` 向上查找绕过 envAllowList | **CLOSED** | 受控根内及向上查找链 `.env` 秘密文件启动前扫描、命中即拒绝加载；禁用 dotenv 参数纳入配置根；环境变量按 `envAllowList` 白名单放行。主计划 §7.4 :376；P0 §5.3 :526、§5.10 :896、FT-C10（:1006）。 | 无。 |
| **M8** 因果时钟/修订机制未选型，合并纯函数输入语义不完整 | **CLOSED** | per-entity `versionVector` 已选定为 P0 假合并机制；`revision` 仅本地单调、不跨端比较；纯函数等值/严格支配/不可比分叉判定即可验收；待探针验证仅 deviceId 分配稳定、向量持久化回读、计数溢出/回绕、在册设备管理等实现细节。主计划 §10.4 :555；P0 §5.11 :908；ADR-018 复评条件（`decisions.md:530`）。 | 见 N1（分量缺失处理仍应在 P0 冻结为规则，而非实现细节）。 |
| **L1** sealed 生命周期回流与丢弃键复用口径未定义 | **CLOSED** | `sealed` 不可回退 `draft`；改稿生成新 draft ID + `lineage`；`discarded` 幂等键/指纹不被后续新草稿复用、不复活；级联取消子草稿。P0 §5.8 :730–733、FT-E11（:1044）；ADR-017 结论 9（`decisions.md:468`）；安全设计 §4.4 状态迁移表 :163–177。 | 无。 |
| **L2** 离线队列满溢降级策略未定义 | **CLOSED** | 队列有容量上限；满时阻塞新 sync-eligible mutation（显式拒绝/回滚并提示），或用户显式关闭同步转本地-only；不静默丢操作；不破坏批次原子边界。主计划 §10.7 :581；P0 §5.11 :950、FT-F12（:1063）；安全设计 §7.7 :356–359。 | 见 N4（队列状态词表跨文档不一致）。 |
| **L3** 附件孤悬展示口径未规定 | **CLOSED** | 对端缺原件显示 hash 引用的不可用占位/orphan 标记，不伪造成可显示、不生成占位图、不静默复制二进制。P0 §5.8 :726、FT-E12（:1045）；安全设计 §7.1 :275、B7（:527）。 | 无。 |
| **L4** 远程 GPU 结论过度声称 | **CLOSED** | 统一口径：远程 Linux GPU 为候选优先方向；SSH 指纹核验、Docker/NVIDIA runtime、模型加载、`/v1/models`、`/v1/chat/completions` 真实返回等证据达标前不宣称完整闭环；CPU/WSL2 仅开发联调/最小模型冒烟单列。ADR-019 结论 1/2/5（`decisions.md:550–559`）；主计划 §4.2、N8；P0 §7.2 vLLM 行；desktop-vllm §4.5 :145。 | 主计划 §16 ADR-019 要点行「优先/默认」措辞可再收紧为「候选优先方向」，不构成声称（见 N5 附注）。 |
| **L5** 不可变记录 vs 内容快照二分未对齐 | **CLOSED** | 不可变记录（RunEvent/Evidence/问答版本）只追加、按 ID/幂等键去重；内容快照先过因果判定；P0 FT-F06（不可变只追加）/FT-F04（快照分叉人工）；安全设计 §7.4.3 :323–324、§7.6 :345–346。 | 见 N5（附录用例编号映射笔误）。 |
| **L6** Evidence 完整 URL 与审计 origin 两级脱敏粒度差异未显式说明 | **CLOSED** | 两级分级：Evidence/CardWebSource 保留校验后完整 HTTP(S) URL（非敏感 query 可留，token/password/session 类 query 剔除）；审计/诊断强制降 origin，不留 query/userinfo/片段。P0 §5.1.4 :319、§8.3 :1149、FT-E04/E09（:1037/:1042）；主计划 §11.2 :605；安全设计 §10.2 :456。 | 无。 |

## 3. 本轮新增回归核对表

| # | 回归项 | 核对结论 | 证据 |
|---|---|---|---|
| R2-1 | 错误事件仅确定性阻塞或保 owner，无二选一 | **通过** | P0 §5.4 映射表 :573–575：401/403/`CAPABILITY_UNSUPPORTED`/`RUN_PROCESS_LOST`/`CREDENTIAL_ROOT_CROSS_ACCESS` → `OWNER_BLOCKED`；`RUN_TIMEOUT`/`CHANNEL_UNAVAILABLE` → 保持当前 owner、run 终止；`OWNER_UNASSIGNED` 停留 UNASSIGNED。FT-D05–D09。ADR-016 结论 3 :417–418。 |
| R2-2 | 能力失败码与状态分离 | **通过** | 状态枚举 `OWNER_BLOCKED`（状态名，非错误码）；能力失败码 `CAPABILITY_UNSUPPORTED`，不使用 `OWNER_BLOCKED_ERROR`；`CREDENTIAL_ROOT_CROSS_ACCESS` 不归 `OWNER_CONFLICT`。P0 §5.4 :556、:573、:837；FT-D14。 |
| R2-3 | `chainKind` 三链隔离 | **通过** | 三链枚举闭合；旧链消化只认旧链标记；`runtime_learning` 不触发旧 digest/旧卡；标记不自洽阻塞。P0 :389/:603、FT-A17；ADR-017 结论 8。 |
| R2-4 | 同 OS 残余风险不夸大 | **通过** | 文档明确无 OS 级强制边界，应用层 deny 不可强制保证，L2 证据不代表 OS sandbox；未把隔离写成已闭环。主计划 §11.4；P0 §8.5；ADR-015 结论 5；FT-C09。 |
| R2-5 | `versionVector` incoming/current 方向与墓碑/队列/调度语义 | **方向通过；两处语义留白见 N1/N2/N4** | 方向：以到达方 `current` 为准，`incoming` 严格支配 `current` → 自动应用；`current` 支配 `incoming` → 跳过；等值去重；分叉人工（P0 §5.11 :903–907）。墓碑：分叉时墓碑优先、旧实体后到不复活（FT-F07/F08）。队列：本地态不入包（FT-F10）。调度：本机进度优先、仅补空（FT-F05）。 |
| R2-6 | 账号元数据默认不同步 | **通过；实体 `accountRef` 剥离口径见 N3** | `accountRef`/`alias`/本地 capabilities 默认不同步；实体 `accountRef` 仅本地审计引用，不参与路由/换绑。主计划 §10.2 :519；P0 §5.11 :947；FT-F01/F11；ADR-018 结论 3；安全设计 §7.1/§7.2。 |
| R2-7 | P0–P5 门禁与 fork 流程 | **通过** | 闸门链：owner 批准 P0 方案才允许写 P0 代码；P0 验收通过才进 P1；P1→P2→P3→P4→P5 各有前置 ADR 与出口断言（主计划 §14 :729–737）。fork 纪律：`origin=cjq1235/dschat-byok` 只读、`fork=ki0p-ec/dschat-byok` 可推；特性分支只推 fork，PR 到上游 main；不推 origin、不直推 main、不自行 merge；由 owner 审查后合并（P0 §10.2 :1207–1208、§10.3 :1216–1217）。 |

## 4. R2 剩余 Findings（无 Blocker / High）

### 4.1 Medium

#### N1 `versionVector` 分量缺失的比较规则未冻结，纯函数存在未定义分支

- **位置**：P0 §5.11 :903–909、:917；安全设计 §7.4.1 :306–309；主计划 §10.4 :536–543。
- **场景**：一端向量含新设备分量 `D`，另一端向量无 `D` 键；或旧设备分量在某端缺失。
- **失败路径**：支配比较只写「每个分量 ≥ / 至少一维 >」，未定义缺省分量按 0 计还是按不可比处理；FT-F02/F03/F04 fixture 均为双端同分量样本。P0 假合并纯函数在缺分量输入下判定不唯一，实现者可能各自解释，出现误判支配（误覆盖本机）或误判分叉（误转人工）。R1 M8 把「分量缺失」列入实现细节待验证，但纯函数输入语义应在 P0 契约冻结。
- **精确修复建议**：
  1. 在 P0 §5.11/安全设计 §7.4.1 明确：向量中缺失的设备分量按 0 参与比较。
  2. 补 fixture：一端含新设备分量、另一端缺失；一端分量被撤销/缺失；分别断言支配/等值/分叉判定。
  3. 将「分量缺失处理」从 §14.3 实现细节清单上移为 P0 纯函数规则冻结项；计数溢出/回绕可保留实现待验证。

#### N2 墓碑与「删除后因果后继更新」的合并顺序未定义

- **位置**：主计划 §10.4 墓碑行 :552；ADR-018 结论 6（`decisions.md:512`）；P0 §5.11 :909；FT-F07（:1058）。
- **场景**：实体被软删并产生墓碑后，另一设备在删除时点之后、基于存活版本产生了因果后继更新（更新向量严格支配墓碑向量）。
- **失败路径**：现规则只定义「墓碑与更新分叉时墓碑优先」；删除之后的因果后继更新是自动应用（并相应解除/更新墓碑）还是被墓碑压过，未写。若实现一律墓碑优先，合法后继更新被丢弃（数据丢失）；若一律按向量支配应用，又可能绕过墓碑防复活。FT-F07 仅覆盖「先到实体后到墓碑 / 先到墓碑后到旧实体」，未覆盖删除后后继更新。
- **精确修复建议**：
  1. 补判定规则：更新向量严格支配墓碑向量（删除之后的明确因果后继）→ 应用更新并更新/解除墓碑；更新与墓碑不可比分叉 → 墓碑优先，不复活旧实体。
  2. 补 FT-F07 用例：删除后因果后继更新到达、分叉更新到达两类样本。
  3. 该规则属 P5 同步落地前必须冻结项；P0 假合并纯函数可先以规则占位。

### 4.2 Low

#### N3 实体 `accountRef` 打包剥离口径与 F11 悬挂场景存在概念张力，schema 层未标注排除字段

- **位置**：P0 §5.11 :947–949；FT-F01（:1052）；FT-F11（:1062）；`accountRef` 字段出现在 RunEvent/ExecutionProfile/Checkpoint/Draft  schema（P0 :397/:520/:556/:595）。
- **场景**：白名单打包过滤同步实体时，实体上留存的 `accountRef`/`alias`/本地 capabilities 是剥离，还是以不透明、不可路由的引用随包携带。
- **失败路径**：若随包携带则与「禁区不入包」矛盾；若打包前剥离，则对端无 `accountRef` 可解析，FT-F11 悬挂场景前置不成立。当前两种解释并存，落地过滤层可能退化为事后剔除敏感字段（违反 schema 白名单打包纪律）。
- **精确修复建议**：明确择一（建议打包前剥离 `accountRef`/`alias`/`capabilities`，账号引用仅作本机审计引用，不出本机）；在实体 schema 或打包过滤层显式列出 sync-excluded 字段清单；相应调整 FT-F11 前置（实体不含账号引用，账号中心记录本身不同步）。

#### N4 离线队列状态词表跨文档不一致（`conflict` 与 `quarantine` 未映射）

- **位置**：P0 §5.11 队列状态枚举 :937（`pending`/`applied`/`conflict`/`cancelled`）；主计划 §10.7 :578、安全设计 §7.7 :355（持续失败进入隔离区 `quarantine`，可见/可重试/可丢弃）。
- **失败路径**：隔离项在 P0 枚举中无对应状态；实现可能漏 quarantine 入口，或把 `conflict` 与隔离区混义，导致持续失败项阻塞后续队列或不可重试/不可丢弃。
- **精确修复建议**：P0 枚举补 `quarantined`，或显式映射 `conflict = quarantined` 并注明可见/可重试/可丢弃语义；三文档状态词表对齐。

#### N5 正文与附录交叉引用编号笔误

- **位置**：
  - P0 §5.1.5 链路纪律 :423 引用「§6 FT-A14」，链路隔离实际用例为 FT-A17（:979）；FT-A14 为背压/超大输出（:978）。
  - 附录 B.2 L5 行 :1333 将 FT-F05 标为「快照分叉人工」；FT-F05 为调度字段本机优先（:1056），快照分叉用例为 FT-F04（:1055）。
- **精确修复建议**：更正上述两处引用编号映射；附录 B.2 其余 R1 映射逐条复核编号一致性。

#### N6 附注：ADR-019 要点行「优先/默认远程 Linux GPU」措辞可再收紧

- **位置**：主计划 §16 ADR-019 要点行 :789；ADR-019 结论 1 正文（`decisions.md:550`）已为「候选优先方向 + 证据达标前不宣称闭环」。
- **说明**：正文门禁口径已克制；仅要点行「默认」措辞建议统一为「候选优先方向」，避免摘要行被误读为既定可行路径。无安全后果。

## 5. 已核对一致、无新增问题的关键结论

- 普通聊天 BYOK 与 Runtime 凭据/配置/缓存/出站通道分离；Runtime 不读、不缓存、不转发聊天 Key；两套配置互不引用（主计划 §7.3；P0 §2.2.1/§8.1；ADR-015 结论 5）。
- DeepChat/Web 独占学习状态、`SessionPort`/`CardPort`；Runtime 不直读直写 IndexedDB、不建第二套 SRS、P0 不双写、旧记录不迁移（主计划 §5.1；P0 §2.2.2/§2.2.5；ADR-014 结论 3/4）。
- Claude/Codex/Gemini/DSH 各自独立 Adapter；dsh-go 排除出 Adapter；零自动换账号/Provider/工具、零自动重试；DSH 可选非核心（主计划 §7.4；P0 §2.2.6/§5.10；ADR-015 结论 3/4）。
- 人工确认是新链路全部草稿（含 auto）转正唯一入口；确认前不进复习队列、不参与调度、不转 FlashCard；失败零半套写入（主计划 §6.4；P0 §5.8/FT-E 矩阵；ADR-017 结论 2）。
- E2EE 默认关闭；字段白名单驱动打包；审计/队列/诊断/未封存瞬态/附件二进制默认不同步；墓碑防复活；批次两阶段原子提交、整批回滚；本地事务边界与同步批次边界不混（主计划 §10.1–10.7；ADR-018；P0 §5.11/FT-F 矩阵）。
- 证据链锚点向上完整回溯、断链 orphan 不自动重绑；成卡瞬间快照冻结；幂等唯一、并发按幂等键串行合并（主计划 §6.5；安全设计 §4.6）。
- fork/PR 流程与既有 GitHub 协作边界一致：不直推 main、不自行 merge，PR 经 owner 审查合并；文档阶段无任何 git 写操作声明保留（P0 §10.3、§11.4）。
- 远程 GPU/CPU/WSL 口径未发现把沙箱或调研推论写成真机闭环；外部 CLI 可接入表述均为调研备忘，不构成立项批准。

## 6. 复审结论

R1 的 1 项 Blocker、4 项 High、8 项 Medium、6 项 Low 均已在当前文档包闭环；本轮新增回归项中，错误事件确定性、能力码/状态分离、三链隔离、同 OS 风险不夸大、向量方向、账号元数据默认不同步、门禁与 fork 流程均通过核对。剩余 N1–N5 为 P0 契约/纯函数规则层面的补全项（Medium 2 项、Low 3 项），未发现高危越界、人工确认被绕过、凭据混用、工具双 owner、数据丢失性矛盾或文档与实施闸门的冲突；建议 N1/N2 在 PR1 契约冻结前并入规则，N3/N4/N5 在落地实现前更正。

VERDICT: PASS
