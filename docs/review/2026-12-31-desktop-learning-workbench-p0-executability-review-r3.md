# 桌面学习工作台 P0 执行方案 · 独立可执行性聚焦复审报告（R3）

## 0. 复审元信息与边界声明

| 项 | 内容 |
|---|---|
| 复审对象 | `docs/2026-12-31-desktop-learning-workbench-p0-execution-plan.md`（1379 行，下称「P0 方案」） |
| 对照文档 | `docs/2026-12-31-desktop-learning-workbench-master-plan.md`；`docs/decisions.md` ADR-014～019（均 Proposed）；`docs/research/desktop-learning-workbench/` 四份调研；`AGENTS.md`；R2 可执行性报告（`...-p0-executability-review-r2.md`）；R2 架构安全报告（`...-architecture-security-review-r2.md`） |
| 复审身份 | 独立 P0 契约/测试/可执行性审核者，未参与编制；只读复审：不改被审文档、不写产品/探针/Schema 实体代码、不登录、不读凭据、不运行第三方仓库代码、不做 git 写操作。本报告是本轮唯一写入文件 |
| 复审标准 | 「中等工程师按文档即可施工且无需猜测」；缺契约、不可判定测试、相互矛盾门禁、安全禁区不可执行任一项成立即 REWORK；本轮 Medium 及以上导致工程师猜测即 REWORK，Low 非阻断可列 |
| 核验方式 | 通读 P0 全文 1379 行；内存中重新解析全部 12 个 ```json 代码块（`json.loads`）；脚本核验用例计数、§6.1 自查表双向闭合、27 错误码闭集与矩阵引用；未落地任何实体文件 |
| 复审日期 | 2026-12-31（UTC+8） |

> 独立审核不等于 owner 批准；ADR-014～019 仍为 Proposed，方案「owner 批准后才落地」的口径本轮合规。

---

## 1. 覆盖矩阵

| 复核域 | 覆盖章节 / 用例 | 结论 |
|---|---|---|
| R2 可执行性 N1–N8 闭环 | §5.1.2、§5.9、§5.2.1、§5.3、§5.11、§6 E06/A15/E01/E13/D05–D07 | 8 项中 7 项 CLOSED，1 项 CLOSED（残留见 L4） |
| 架构 R2 N1–N5 闭环 | §5.11、FT-F13、FT-F14、FT-F11、FT-F10/F12、§5.1.5、附录 B.2 | N1–N4 CLOSED；N5 PARTIAL（一处笔误残留） |
| 任务点名专项 | RunInput、公共 `$defs`、learning anchor `qaRecordId`、九项账号能力、错误码/状态、`lineage`/`sealedAt`、Evidence 子集、`versionVector` 方向、四同步实体字段、固定上限、78 条测试、PR1 Fake 落点、fork 纪律、§11.5 挂账 | 全部通过；残留见 Low 清单 |
| 跨文档一致性 | master §6.5/§8.2.1/§10.4/§10.7、ADR-016、安全设计 §7.4/§7.5/§7.7 | 发现 1 处跨文档状态映射矛盾（M1）；其余对齐 |
| 安全禁区 / 阶段门禁 | §1.2、§7.1、§8.1、§8.5、§9.2/9.3、§10.2/10.3、§11 | 无登录探测、无真实账号/GPU 分层越界；人审闸门、fork 纪律合规 |

---

## 2. R2 可执行性 N1–N8 逐条闭环状态

状态定义：**CLOSED**（已闭环且本轮复核通过）；**PARTIAL**（主问题闭环，残留小口径见 L 项）；**OPEN**（未闭环）。

| R2 编号 | 问题 | 状态 | 本轮核验证据（P0 行号） | 残留 |
|---|---|---|---|---|
| N1 | 全局 `revision` 规则未豁免状态快照 / 请求消息 | **CLOSED** | 行 283：`revision` 仅追加型/实体型消息携带，ToolOwnership 状态快照、Cancel 等请求/回执豁免；行 564 补 ToolOwnership 单条豁免注记；行 770 Error 表注明请求/回执豁免；Cancel 表（行 794–800）无 `revision` 字段 | 无 |
| N2 | Error 标识前缀与 Audit 共享前缀空间 | **CLOSED** | 行 279 前缀表已加独立前缀 `err_`（Error id，不挂靠事件/回执），另补 `tomb_`（Tombstone）；行 748/762 Error 示例与字段表 `^err_[0-9A-Za-z]{8,}$`；Audit 仍为 `audit_` | 无 |
| N3 | 账号能力位与三源裁决九项口径未打通 | **CLOSED** | 行 473 `AccountRefMetadata.capabilities` 改为九项布尔允许位闭集（`tools/files/speech/headless/streaming/structuredOutput/mcp/hooks/sessionResume`）；行 499 画像示例九键齐全；行 521 画像 `capabilities` 九项；行 481 探针请求位同闭集；行 836 CapabilityReport 九项；与 `requiredCapabilities`（行 522）三处对齐 | 无 |
| N4 | Tombstone / SyncRevision 字段与 master §6.5 小差异 | **CLOSED** | P0 行 931–940 Tombstone 已补本地 `revision`（行 935，不参与跨端比较）；行 926–929 SyncRevision 为 `versionVector + revision + lastModifiedBy`；行 922/1283 注明跨端逻辑时钟即 `versionVector`、`revision` 仅本地单调；master 行 316–317 已对齐（Tombstone 含 `revision`，SyncRevision 同字段集） | 无 |
| N5 | FT-E06 两个子条件共用单一错误码 | **CLOSED** | 行 1056：检查点缺失 → `CHECKPOINT_MISSING`；证据断链 → `EVIDENCE_BROKEN`；两码不混用；自查表行 1105 已列「检查点缺失 vs 证据断链分码」 | 无 |
| N6 | Adapter 接缝 `RawError` 类型未定义 | **CLOSED** | 行 773：`RawError` 定为 Adapter 内部最小脱敏类型（不进跨进程契约），字段仅 `adapterId/nativeCode/exitCode/signal/sanitizedMessage/detailRef`，不含原始 stderr/stdout 回显、命令行全文；Adapter 内部归一为跨进程 `Error` 后才出边界；接缝签名行 890 引用一致 | 无 |
| N7 | OfflineQueueItem 幂等键格式未指定 | **CLOSED** | 行 949：`idempotencyKey` 格式 `sync:<deviceId>:<entityKind>:<entityId>:<versionVectorHash>`；重试不变；同键重放跳过；恢复必须用新键；行 959 SyncEnvelope 同格式 | 无 |
| N8 | 双码用例分层标注与 D05 字段映射表述 | **CLOSED** | 两层码已逐例标注触发层：A15 行 994「业务码 `EMPTY_TEXT` + 门禁码 `GATE_DENIED`」；E01 行 1051「业务码 `EVIDENCE_BROKEN` + 门禁码 `GATE_DENIED`」；E13 行 1063「业务码 `DRAFT_NOT_SEALED` + 门禁码 `GATE_DENIED`」；D05–D07 行 1034–1036 明确 `Error.code=OWNER_BLOCKED_ERROR`，原始触发码只记审计 `reasonCode`，Error 无 `reasonCode` 字段（行 772） | 无 |

---

## 3. 架构 R2 N1–N5 逐条闭环状态

| 架构编号 | 问题 | 状态 | 本轮核验证据 | 残留 |
|---|---|---|---|---|
| N1 | `versionVector` 缺失分量比较规则未冻结 | **CLOSED** | 行 908–909：比较取两端 `deviceId` 并集，任一端缺失分量一律按 `0` 计；空向量 `{}` 等价全 `0`；计数器 ≥0 安全整数；等值对齐口径行 912；新增 FT-F13（行 1081）覆盖缺新设备分量/撤销设备分量/等值/支配/分叉样本；安全设计 §7.4.1 行 306–321 同口径；master 行 540 同口径 | 无 |
| N2 | 墓碑与「删除后因果后继更新」合并顺序未定义 | **CLOSED** | 规则已冻结为确定口径：普通 `upsert` 即使向量严格支配墓碑也**不自动解除墓碑**，保持删除态、转冲突清单并记审计（行 917–918、920）；仅显式 `opType=restore` + `restoreOf=<tombstoneId>` + 新幂等键 + 向量严格支配墓碑才可恢复，成功后追加新 `generation` 并记审计（行 919）；FT-F14（行 1082）覆盖普通后继 update / 显式 restore / 分叉 update / 缺条件拒绝四类样本；master 行 563、安全设计 §7.5 行 338–340 同口径 | 无（采用「墓碑优先」口径，非 N2 建议的「后继更新自动解除」，但规则唯一可判定，无歧义分支） |
| N3 | 实体 `accountRef` 打包剥离口径与 schema 排除字段 | **CLOSED** | 行 957：信封实体为白名单过滤后本体；行 963–964 同步禁区显式列出 `accountRef/alias/本地 capabilities 允许位/本地队列态/秘密与本地绝对路径`；打包前剥离，信封夹带禁区字段即拒，码 `CONTRACT_FIELD_UNKNOWN`；FT-F11（行 1079）断言打包后实体无账号引用/别名/本地能力位、跨端按未绑定处理、不得按别名换绑 | 无 |
| N4 | 离线队列状态词表跨文档不一致（缺 `quarantined`） | **CLOSED** | 行 951 状态闭集 `pending/applied/conflict/quarantined/cancelled`；`conflict`=因果分叉，`quarantined`=持续失败隔离，两者均可查看并显式重试；`cancelled` 仅显式用户取消并记审计；FT-F10（行 1078）、FT-F12（行 1080）覆盖；master 行 583、安全设计行 362–364 词表与处置口径一致 | 无 |
| N5 | 正文与附录交叉引用编号笔误 | **PARTIAL** | ① §5.1.5 链路纪律行 423 已改为引用 FT-A17（原误写 FT-A14），与行 605、FT-A17 行 996 一致；② 附录 B.2 L5 行 1352 仍将 FT-F05 标为「快照分叉人工」，见 L4 | 残留 1 处附录编号映射笔误 |

---

## 4. Schema / JSON 内存解析结果

### 4.1 语法与结构解析

- 方案内 12 个 ```json 代码块全部 `json.loads` 通过，无语法错误；RunEvent Schema 的 `required`（12 项）全部落在 `properties`，无 required-not-in-props；顶层 `additionalProperties: false`；`extensions` 唯一例外透传。

| # | 实体 | 解析 | 结构核对 |
|---|---|---|---|
| 0 | 公共 `$defs`（common.schema.json） | 合法 | `$defs` 含 `schemaVersion/extensions/EpochMs/Sha256Hash/Anchor`；`Anchor` 带 `if/then/else` 条件必填与跨域禁配 |
| 1 | RunEvent Schema | 合法 | `required` 12 项全覆盖；15 个 properties；`additionalProperties:false`；`extensions` 可选 |
| 2 | ExecutionProfile 示例 | 合法 | 18 键与 §5.3 表一致；可选 `accountRef/outputSchemaRef`；九项能力键齐全 |
| 3 | ToolOwnership 示例 | 合法 | 10 键与 §5.4 表一致；无 `revision`（豁免） |
| 4 | RunEvent 示例 | 合法 | 14 键，与 Schema required 对齐 |
| 5 | Evidence 示例 | 合法 | 11 键；`sourceRefs` 沿用 `messageId/role/excerpt`；`content` 为空数组 |
| 6 | LearningCheckpoint 示例 | 合法 | 13 键 |
| 7 | CardDraft 示例 | 合法 | 17 键；`source` 为 `CardSourceRef` 全形；`lineage`/`sealedAt`/`idempotencyKey` 在位 |
| 8 | Error 示例 | 合法 | 10 键；`id` 用 `err_` 前缀；无 `reasonCode` 字段 |
| 9 | Cancel 示例 | 合法 | 6 键；`reasonCode` 单值枚举；无 `revision`（豁免） |
| 10 | CapabilityReport 示例 | 合法 | 8 键；九项能力位齐全，每项 `supported/observed` |
| 11 | Audit 示例 | 合法 | 13 键；标识字段 `id` |

### 4.2 枚举 / 闭集一致性复核

- 错误码闭集 27 个，脚本统计在 §6 矩阵均有 ≥1 处引用；矩阵出现的码均在闭集内，无闭集外码（脚本额外抽出的 `ANTHROPIC_API_KEY/OPENAI_API_KEY/HF_TOKEN/OWNER_BLOCKED/UNASSIGNED/USER_REQUEST` 分别为环境变量名、状态名、Cancel 枚举，非 Error 码，不构成越界）。
- 九项能力闭集在 `AccountRefMetadata.capabilities`、`ExecutionProfile.capabilities/requiredCapabilities`、`CapabilityProbeRequest.expectedCapabilities`、`CapabilityReport.capabilities` 四处一致。
- 状态名 `OWNER_BLOCKED` ≠ 错误码 `OWNER_BLOCKED_ERROR`；状态映射表（行 573–577）唯一口径，无二选一。
- CapabilityReport 三态：`supported: true/false/null` + `observed: boolean`；`observed=false ⇒ supported=null`（行 836），未探测不得写 `false`。

### 4.3 测试矩阵闭合脚本核验

- 用例总数 **78 条**：A 17 / B 7 / C 11 / D 16 / E 13 / F 14（R2 基线 76，本轮新增 FT-F13、FT-F14）。
- §6.1 自查表经区间展开（`B01 ~ B07`、`F01 ~ F14` 等）后，矩阵用例无遗漏；自查表无矩阵外用例；残留 3 条追溯映射缺列见 L1。
- 每条用例预期唯一可判定；双码用例均为「业务码 + 门禁码」两层且已标注触发层；FT-E06 两子条件分码；无含糊二选一、无缺错误码用例。

---

## 5. 任务点名专项核验

| 核验项 | 结论 | 证据（P0 行号） |
|---|---|---|
| `startRun` 的 `RunInput` | 通过 | §5.2.1 行 482–485：`profileHash`（必填）、`checkpointId`（可空）、`promptRef`（必填）、`toolInput`（可空，受控结构体，不允许 shell 拼接串）；签名行 432 |
| 公共 `$defs` 组合 | 通过 | 行 325–329、331–368：公共 `$defs` 仅标量类型/结构，不提供 `createdAt` 基类；实体 `$ref` 标量类型，对象子结构本地定义；各实体在自身 `required` 独立列出 id/时间/`revision` |
| learning anchor 严格 `qaRecordId` | 通过 | `Anchor` if/then：`kind=learning` 必填 `workspaceId/qaRecordId`（行 361–364）；行 370 注明 Runtime 学习事件更严约束，复用 `CardSourceRef` 的实体（CardDraft）不强制；跨域禁配行 372 |
| requiredCapabilities 九项 | 通过 | 行 481、522、836 三处闭集一致；闭集外拒绝；必需能力任一来源 unknown/false/不一致即阻塞（行 522、842） |
| 错误码 / 状态分离 | 通过 | 闭集 27 码（行 776–779）；`OWNER_BLOCKED` 仅状态名；`OWNER_BLOCKED_ERROR` 为阻塞转移类码；能力失败用 `CAPABILITY_UNSUPPORTED`，不用 `OWNER_BLOCKED_ERROR`（行 842、FT-D14 行 1043） |
| CardDraft `lineage` / `sealedAt` | 通过 | `lineage` 旧 draft ID 链、元素 `draft_` 前缀（行 732）；`sealedAt` 与状态绑定：`sealed/confirmed` 必填非 null、`draft` 必须为 null（行 731）；sealed 不可回退、改稿新 ID 经 lineage（行 738）；`discarded` 幂等键/指纹不得复用（行 739） |
| Evidence 子集 | 通过 | `content` 仅 `text/view` 变体，`thinking` 剥离/拒绝（行 633）；`webSources/sourceRefs` 复用既有结构（行 634–635）；`eventIds` 必填无默认、≥1（行 632）；至少关联一条合法 RunEvent（行 645） |
| `versionVector` 方向 | 通过 | 行 908–913：以到达方 `current` 对 `incoming` 裁决；严格支配应用、被支配跳过、等值去重、分叉转人工；缺项按 0；`revision` 不参与 LWW（行 914） |
| 四个同步实体字段 | 通过 | `SyncRevision`（行 926–930）、`Tombstone`（行 931–941）、`OfflineQueueItem`（行 942–951）、`SyncEnvelope`（行 952–961）字段/类型/必填/默认/规则齐全；`restoreOf` 仅 `restore` 必填、其余为 null（行 945、956） |
| 固定上限 | 通过 | 深度 32（行 290）、待序缓冲 1024（行 291）、离线队列 1024（行 309）、单条消息默认 2MB（行 291）；长度/数组上限表行 294–309；违例码 `CONTRACT_MALFORMED_JSON`（行 311） |
| 78 条测试唯一预期 | 通过 | 计数与闭合见 §4.3；新增 F13/F14 预期均唯一可判定，子条件拒绝路径明确 |
| PR1 Fake 落点 | 通过 | §10.2 PR1 范围含契约纯函数 + fixtures + Fake Runtime 与 §6 L2 用例随本 PR 交付（行 1227）；WP-3 行 174–187；规则层固定 TS/Node，Go 仅后续等价适配（行 169、906、1228） |
| fork 纪律 | 通过 | 行 1235：`origin=cjq1235/dschat-byok` 上游只读、`fork=ki0p-ec/dschat-byok` 可推；特性分支只推 fork，PR 到上游 main；不推 origin、不直推 main、不自行 merge；行 1220 重开分支口径一致 |
| §11.5 挂账项 | 基本通过 | 20（ADR-014–019 已存在并对齐）、21（调研残留 Go 口径已核，行 1282）、22（P0 不落库，行 1283）、23（master/调研因果口径已对齐，行 1284）底层均已落地；状态注记仍标「待 R3 复核」，见 L5 |
| 人审闸门 | 通过 | 所有 Draft（manual/semi_auto/auto）`sealed` 后仍须人工 `confirmed` 才转 FlashCard（行 82、730）；确认前零正式写、不进复习队列、不参与调度（FT-E05 行 1055）；旧链路直入策略不外推（行 101） |
| 无登录探测 / 后续真实账号-GPU 分层 | 通过 | §7.1 P-4/P-5 不在 P0 执行（行 1122–1123）；§9.3 真实 CLI/账号/实机/PTY/远程 vLLM/GPU/后台续流/同步端到端均列后续层级（行 1206）；无 Fake 顶替真实结论 |
| 同步假合并纯函数边界 | 通过 | §5.11 行 906：P0 仅纯函数 + 假内存队列，不落真实存储、不接对端；WP-8 行 233–245；批次失败整批回滚为假内存态（FT-F09 行 1077） |

---

## 6. 剩余 Findings

### 6.1 Medium

#### M1 `OWNER_CONFLICT` 状态处置在 master 与 P0/ADR 之间矛盾：转 `OWNER_BLOCKED` vs 拒绝切换、状态不变

- **位置**：
  - master `docs/2026-12-31-desktop-learning-workbench-master-plan.md` §8.2.1 行 412：`OWNER_CONFLICT`（同会话并发 owner 争抢）「仅用于同一会话两个归属并发争抢；**转 `OWNER_BLOCKED`**；不替代能力错误，也不承载配置根串扰」。
  - P0 §5.4 规则 3 行 570：切换前置任一不满足 → 「拒绝切换，码 `OWNER_CONFLICT`」；状态映射表（行 573–577）未将 `OWNER_CONFLICT` 列入阻塞转移行；FT-D03 行 1032「拒绝，码 `OWNER_CONFLICT`；**状态不变**」；FT-D04 行 1033「拒绝切换，码 `OWNER_CONFLICT`；须 run terminal、结果排空、子进程回收后才可切」。
  - ADR-016 `decisions.md` 行 419：`OWNER_CONFLICT` 仅用于同会话并发 owner 归属争抢；阻塞分类清单（行 417–418、441）不含 `OWNER_CONFLICT`。
- **为什么让工程师无法执行**：同一错误码在两份契约文档中对应两种互斥的终态——master 要求进入 `OWNER_BLOCKED`（阻塞态，须人工确认退出）；P0/ADR 要求拒绝本次切换、当前 owner 保持不变。状态机纯函数（WP-2 步骤 2、FT-D03/D04）实现者按哪份文档出码/出状态会得到不同的下一状态；契约冻结退出条件（WP-1「无待猜测字段」）不满足。此外 master 行 403 自身的切换前置口径与 P0 规则 3 一致，行 412 的阻塞映射与该前置口径在 master 内部亦有张力。
- **精确修复**：择一冻结并三处对齐（建议与 P0/ADR 一致）：
  1. master §8.2.1 行 412 改为：`OWNER_CONFLICT` 为切换前置不满足/并发争抢的拒绝码，**拒绝本次切换、当前状态不变**，不进入 `OWNER_BLOCKED`；退出阻塞/人工确认口径不适用本码。
  2. 若产品口径确为「并发争抢即转阻塞态」，则 P0 §5.4 规则 3、映射表、FT-D03/D04 与 ADR-016 同步改为转 `OWNER_BLOCKED`，并补阻塞态人工确认退出用例；同时明确该码与 `OWNER_BLOCKED_ERROR` 的边界。
  3. 修复后在 master/P0/ADR 三处核对状态机用例（D01–D04、D12）预期一致。

### 6.2 Low（非阻断，可在契约 PR 转写时一并澄清）

#### L1 自查表漏列 FT-D02 / FT-E08 / FT-E10 的追溯映射

- **位置**：§6.1 行 1100–1106；矩阵用例 FT-D02（显式合法迁移，行 1031）、FT-E08（manual 草稿 AI 调用为 0，行 1058）、FT-E10（失败路径零写入，行 1060）在自查表无对应覆盖行。
- **原因**：三条用例本身预期唯一、可判定；仅追溯映射表缺列，不影响施工。
- **修复**：自查表相应行补入 D02（合法迁移 + `owner_switch` 审计）、E08（manual 零 AI 调用）、E10（门禁拒绝/AI 失败/阻塞样本零半套写入）。

#### L2 全局锚点规则行把学习域 `qaRecordId` 标为可选，与 Runtime anchor Schema 严格必填不一致

- **位置**：§5.1.2 行 286：学习域 `workspaceId/qaRecordId?`；对照 §5.1.5 Schema 行 363（`kind=learning` 必填 `workspaceId/qaRecordId`）与行 370 注记。
- **原因**：`?` 记号与 Schema `required` 表面冲突；虽行 370 已说明「Runtime 学习事件更严、复用 CardSourceRef 实体不强制」，但行 286 未区分两套约束，转写 Schema 时可能误把 anchor 的 `qaRecordId` 写成可选。
- **修复**：行 286 学习域标注改为「`workspaceId`（必填）、`qaRecordId`（Runtime anchor 必填；复用 `CardSourceRef` 的实体可选）」，与行 370 对齐。

#### L3 `lineage` 字段形态：master 单值 `previousDraftId` vs P0 数组链

- **位置**：master 行 303（`previousDraftId?` 单值，链式可追溯）；P0 行 732（`lineage: string[]` 旧 draft ID 链，追加旧 ID）。
- **原因**：单值可经传递闭包重建链条，语义不冲突；但落地 Schema 的字段名与基数（单值/数组）两份文档未对齐。
- **修复**：统一为一种形态（建议 P0 数组链），或在 master 注明单值仅为链尾指针、数组为完整链。

#### L4 附录 B.2 L5 行用例编号映射笔误（架构 N5 残留项②）

- **位置**：附录 B.2 行 1352：「FT-F06 不可变只追加；FT-F04 向量分叉人工；FT-F05 快照分叉人工」。
- **原因**：FT-F05 为调度字段本机优先（行 1073），快照分叉人工用例为 FT-F04（行 1072）；「FT-F05 快照分叉人工」编号映射错误。
- **修复**：行 1352 末项改为「FT-F04 向量/快照分叉人工」，删除对 F05 的分叉标注。

#### L5 §11.5 状态注记仍标「待 R3 复核」，与本轮复核已完成的状态未同步

- **位置**：§11.5 行 1279（标题「R2 已完成；本轮契约澄清待 R3 聚焦复核」）、行 1284（「跨文档一致性留 R3 聚焦复核」）。
- **原因**：本轮 R3 即为该复核；除 M1 外其余挂账项已核对落地，文档状态注记未回写。
- **修复**：M1 关闭后，将 §11.5-23 及标题注记由「待 R3」改为已核对状态；不影响契约可执行性。

#### L6 行 308 上限表口径压缩表述可再展开

- **位置**：§5.1.3 行 308：「`envAllowList` / `requiredCapabilities` / 能力位 各 16 / 9 项」。
- **原因**：三列上限（envAllowList 16、requiredCapabilities 9、能力位 9）被压缩在一行，转写 `maxItems` 时需二次拆解。
- **修复**：拆为三行或补列注明各字段对应上限。

---

## 7. 门禁 / 阶段 / 安全一致性复核

- **文档阶段纪律**：行 3–4、1242 声明无产品代码/无实体 Schema 文件/未登录/未读凭据/未跑第三方代码/无 git 写操作；§9.2 项 6（行 1201）施工边界一致；本轮复核未创建任何实体文件。
- **P0 与后续层级**：真实 CLI/账号/实机/GPU/后台冻结续流/同步端到端均列 L3+ 待验（§9.3 行 1206；§7.1 行 1122–1123）；无 Fake 行为顶替真实结论；L2 证据不代表 OS 强制 sandbox（§8.5 行 1177–1181，FT-C09 行 1022 标注）。
- **安全禁区**：凭据不进载荷/事件/证据/检查点/草稿/审计/诊断/截图/导出/同步包/队列/fixture（§8.1 行 1153–1157）；禁区字段名清单与形态正则行 318；路径/命令/环境变量/配置根隔离断言均有 C 组用例覆盖。
- **人审闸门**：未 `confirmed` 草稿零正式写、不进调度（FT-E05/E07/E13）；`manual` AI 调用为 0（FT-E08）；失败零半套写入（FT-E10）。
- **PR 边界**：六档 PR 切分（行 1226–1231）；不叠他人未合并 PR head、不直推 main、不私合（行 1236）；WP 依赖链与 PR 顺序一致；新目录与既有 `web/src/`、`shell-android/` 隔离（§3 行 106–119）。
- **ADR 状态**：ADR-014～019 全部 Proposed（decisions.md 行 308/355/402/454/497/544）；实现须 owner 批准后进入主路径，本轮合规。

---

## 8. 结论概览

- R2 可执行性 N1–N8 全部 CLOSED；架构 R2 N1–N4 CLOSED，N5 PARTIAL（残留 L4 一处附录笔误）。
- 12 个 JSON 块语法有效；RunEvent Schema `required/properties/additionalProperties` 一致；27 错误码闭集与矩阵引用闭合；78 条用例与自查表基本闭合；字段表、DTO、同步实体、固定上限、fork 纪律、人审与禁区口径达到「中等工程师按 P0 方案可施工」标准。
- 发现 1 项 Medium（M1：`OWNER_CONFLICT` 状态处置跨文档矛盾，须在契约冻结前于 master/P0/ADR 三处择一对齐）；其余 L1–L6 为非阻断口径澄清。独立审核不等于 owner 批准。

VERDICT: REWORK
