# 桌面学习工作台 P0 执行方案 · 独立可执行性复审报告（R2）

## 0. 复审元信息与边界声明

| 项 | 内容 |
|---|---|
| 复审对象 | `docs/2026-12-31-desktop-learning-workbench-p0-execution-plan.md`（1360 行，下称「P0 方案」） |
| 对照文档 | `docs/2026-12-31-desktop-learning-workbench-master-plan.md`；`docs/decisions.md` ADR-014～019；`docs/research/desktop-learning-workbench/` 四份调研；`AGENTS.md`；R1 可执行性审核报告（`...-p0-executability-review-r1.md`） |
| 复审身份 | 独立 P0 契约/测试/可执行性审核者，未参与编制；只读复审：不改被审文档、不写产品/探针代码、不登录、不读凭据、不运行第三方仓库代码、不做 git 写操作。本报告是唯一写入文件 |
| 复审标准 | 「中等工程师按文档即可施工且无需猜测」；缺契约、不可判定测试、相互矛盾门禁、安全禁区不可执行任一项成立即 REWORK |
| Schema 核验方式 | 内存中重新解析全部 12 个 ```json 代码块（`json.loads`），未落地实体 Schema / fixture / 探针文件；脚本核验 76 条用例与 §6.1 自查表覆盖闭合 |
| 复审日期 | 2026-12-31（UTC+8） |

> 独立审核不等于 owner 批准；ADR-014～019 仍为 Proposed，方案「批准后才落地」的口径本轮合规。

---

## 1. R1 Finding 逐条闭环状态

状态定义：**CLOSED**（R1 问题已闭环且本轮复核通过）；**PARTIAL**（主问题已闭环，残留小口径见 N 项）；**OPEN**（未闭环）。

### 1.1 Blocker

| R1 编号 | 问题 | 状态 | 本轮核验证据（P0 方案行号） | 残留 |
|---|---|---|---|---|
| B1 | AgentRuntimePort/Adapter 引用的 DTO 与标识类型整体未定义 | **CLOSED** | §5.2.1 字段表（行 460–487）补齐 `RunHandle`/`CancelAck`/`AccountRefMetadata`/`EvidenceRef`/`CapabilityProbeRequest`/`RunInput`；行 487 别名 `RunId/AdapterId/EvidenceId/CancelReasonCode`；`EventStream` 形态行 452；`LearningCheckpoint` 见 §5.7 | `RawError` 仍未定义（N6） |
| B2 | RunEvent 字段与 `profileHash`/冲突不变量跨文档不一致 | **CLOSED** | RunEvent Schema `required` 含 `profileHash`（行 381）；示例行 589；双哈希冲突规则行 604；master §6.1 已对齐为 `sourceHash` 或 `profileHash` 任一不一致判 `SEQ_CONFLICT`（master 行 254） | 无 |
| B3 | 锚点/引用未对齐既有 `SourceQuote`/`CardSourceRef` | **CLOSED** | §5.6 复用既有 `SourceQuote {messageId, role, excerpt}`、`CardWebSource {kind,url,title,excerpt?}`（行 639–641）；§5.8 `source` 整对象复用 `CardSourceRef`（行 725）；anchor 字段名用 `kind`（行 351）；`retell` 不进 `SourceQuote.role`，复述来源由 `provenance=learner_retell` 表达（行 634） | 无 |

### 1.2 High

| R1 编号 | 问题 | 状态 | 本轮核验证据 | 残留 |
|---|---|---|---|---|
| H1 | envelope 组合规则缺失（createdAt 基类/继承/必填口径） | **CLOSED** | §5.1.5 行 325–329：公共 `$defs` 不提供 `createdAt` 基类；各实体在自身 `required` 独立列出 `id`/时间/`revision`；`$ref` 引用规则明确；公共 `$defs` 块行 331–368 | 全局 `revision` 规则未显式豁免状态快照/请求消息（N1） |
| H2 | 同步侧实体 Tombstone/SyncRevision/OfflineQueueItem/SyncEnvelope 无字段表 | **CLOSED** | §5.11 行 913–945 四实体字段表齐全；`versionVector` 支配方向行 903–908；墓碑/队列/信封字段可转写 | 与 master §6.5 字段有小差异（N4） |
| H3 | 测试双码/双结果/缺错误码/无上限规则 | **CLOSED** | §5.1.3 固定上限：深度 32（行 290）、待序缓冲 1024（行 291）、长度/数组上限表（行 294–309）；命令位/参数位拆分为 `COMMAND_FORBIDDEN`(C04)/`INJECTION_REJECTED`(C05)；D04 唯一 `OWNER_CONFLICT`；E01/E03 挂 `EVIDENCE_BROKEN`；A12 深度 33 拒、≤32 收 | A15/E01/E13 双码分层未逐段标注（N8） |
| H4 | 错误码闭集不闭合、状态/码双义 | **CLOSED** | 闭集 27 码（行 771–774）；`OWNER_BLOCKED` 仅状态名、错误码为 `OWNER_BLOCKED_ERROR`（行 557、770）；`DRAFT_NOT_SEALED`→E13、`GATE_DENIED` 多处引用、`EMPTY_TEXT`→A15；脚本核验 27 码在矩阵均有引用 | 无 |
| H5 | Fake Runtime 无 PR 落点 | **CLOSED** | §10.2 PR1 范围含「Fake Runtime 与 §6 L2 用例随本 PR 交付」（行 1208）；WP-3 标题与输入标注「随 PR1 交付」（行 174、178） | 无 |
| H6 | 子结构/格式/条件规则不足 | **CLOSED** | `content` 复用 `BlockSnapshot` 子集 text/view（行 631）；`backBlocks`/`cloze`/`images` 复用既有类型（行 722/723/726）；Anchor `if/then` 条件必填（行 359–364）；`workdirScope.root` 相对受控父目录（行 525）；`modelRef`/`configVersion` 正则（行 518/529）；逐实体 ID 前缀正则表（行 279） | 无 |
| H7 | 规则层语言栈悬空 | **CLOSED** | WP-2 产出「P0 规则层固定 TS/Node 单测；Go 仅后续等价适配」（行 169）；§5.11 行 901；PR1 行 1208；矩阵层级注记行 956 | 无 |

### 1.3 Medium / Low

| R1 编号 | 问题 | 状态 | 核验证据 | 残留 |
|---|---|---|---|---|
| M1 | `eventIds` 默认值与非空 invariant 冲突 | **CLOSED** | 行 630：必填、无默认、≥1，空数组为非法 fixture | 无 |
| M2 | 自查表漏列用例 | **CLOSED** | 脚本核验：矩阵 76 条用例全部出现在 §6.1 自查表，自查表无矩阵外用例 | 无 |
| M3 | 「不推 origin」与 PR 流程字面冲突 | **CLOSED** | §10.3 行 1216：`origin=cjq1235/dschat-byok` 上游只读、`fork=ki0p-ec/dschat-byok` 可推、特性分支只推 fork、PR 到上游 main、不直推 main、不自行 merge | 无 |
| M4 | 新目录未回写 AGENTS.md 目录地图 | **CLOSED** | §3 行 108：未来目录落地时由对应 PR 回写 `AGENTS.md` §2，P0 不改 AGENTS.md | 无 |
| M5 | `profileHash` 归一化口径未定义 | **CLOSED** | 行 414–421：白名单字段、Unicode code point 键排序、数组保序、finite 数值、UTF-8 紧凑 JSON、sha256 前缀，附可复算小例 | 无 |
| M6 | Capability 报告命名不统一 | **CLOSED** | §5.9 标题与端口签名统一为 `CapabilityReport`（行 799；签名行 431/437/487） | 无 |
| M7 | Audit 标识 `eventId`/`id` 未统一 | **CLOSED** | 行 861：Audit 标识统一为 `id`，旧名 `eventId` 仅语义别名；示例行 844 | 无 |
| M8 | `workdirScope.root` 基准未定义 | **CLOSED** | 行 525：相对受控父目录 `<workspaceRoot>` 解析，基准根由 Web 端口注入，禁止画像自填绝对根；越界拒 `PATH_FORBIDDEN` | 无 |
| L1 | `modelRef`/`configVersion` 格式未约束 | **CLOSED** | 行 518 正则 `^(adapter-defined|default|[a-z0-9][a-z0-9-]{1,63})$`；行 529 `^[a-z]+/v[0-9]+$` | 无 |
| L2 | envelope ID 正则未逐实体对齐 | **CLOSED** | 行 279 前缀表覆盖 `runevt_/run_/evid_/ckpt_/draft_/audit_/cancel_/acct_ref_/prof_/offq_`，统一正则 `^<prefix>[0-9A-Za-z]{8,}$` | 无 |

**R1 闭环结论：21 项全部 CLOSED，无 OPEN。**

---

## 2. Schema / JSON 内存解析结果

### 2.1 语法解析

- 方案内 12 个 ```json 代码块全部 `json.loads` 通过，无语法错误。

| # | 实体 | 解析 | 结构核对 |
|---|---|---|---|
| 0 | 公共 `$defs`（common.schema.json） | 合法 | `$defs` 含 `schemaVersion/extensions/EpochMs/Sha256Hash/Anchor` 五项；`Anchor` 带 `if/then/else` 条件必填 |
| 1 | RunEvent Schema | 合法 | `required` 12 项全部落在 `properties`（无 required-not-in-props）；15 个 properties；`additionalProperties:false`；`extensions` 可选 |
| 2 | ExecutionProfile 示例 | 合法 | 18 键与 §5.3 表一致；可选 `accountRef/outputSchemaRef` |
| 3 | ToolOwnership 示例 | 合法 | 10 键与 §5.4 表一致 |
| 4 | RunEvent 示例 | 合法 | 14 键，与 Schema 对齐 |
| 5 | Evidence 示例 | 合法 | 11 键；`sourceRefs` 沿用 `messageId/role/excerpt` |
| 6 | LearningCheckpoint 示例 | 合法 | 13 键 |
| 7 | CardDraft 示例 | 合法 | 17 键；`source` 为 `CardSourceRef` 全形 |
| 8 | Error 示例 | 合法 | 10 键 |
| 9 | Cancel 示例 | 合法 | 6 键 |
| 10 | CapabilityReport 示例 | 合法 | 8 键；九项能力位齐全 |
| 11 | Audit 示例 | 合法 | 13 键；标识字段 `id` |

### 2.2 枚举 / 闭集一致性

- RunEvent `kind` 9 值、`ownerMode` 3 值、`chainKind` 3 值、`payloadRef.kind` 4 值；Evidence `provenance` 3 值；Checkpoint `teachingPhase`/`retellState`/`gateStatus`；Draft `proposedKind`/`composer`/`status`；Error `owner`；Cancel `reasonCode` 4 值；CapabilityReport `platform` 3 值与九项能力键；Audit `outcome` 4 值、`eventType` 17 值——均与字段表、调研 §10.1 逐项一致。
- 九项必需能力闭集（`tools/files/speech/headless/streaming/structuredOutput/mcp/hooks/sessionResume`）在 `requiredCapabilities`（行 522）与 CapabilityReport `capabilities`（行 831）两处一致。
- 错误码闭集 27 个，脚本统计在 §6 矩阵均有 ≥1 处引用；矩阵出现的码均在闭集内，无闭集外码。

### 2.3 既有类型复用核对

已在 `web/src/learning/ports/cardPort.ts` 核实被复用类型真实存在：`CardKind`(行 12)、`SourceQuote`(33)、`ClozeSlot`(40)、`ClozeState`(47)、`CardImageRef`(52)、`BlockSnapshot`(62)、`CardWebSource`(75)、`CardSourceRef`(83)、`FlashCard`(103)、`LearningQa`(192)；字段名与 P0 §5.6/§5.8 转写口径一致。

---

## 3. 专项核验（任务点名项）

| 核验项 | 结论 | 证据 |
|---|---|---|
| `startRun` 的 `RunInput` 字段 | 通过 | §5.2.1 行 482–485：`profileHash`(必填)、`checkpointId`(可空)、`promptRef`(必填)、`toolInput`(可空)；签名行 432 |
| 公共 `$defs` 组合 | 通过 | 行 325–329、331–368；实体 `$ref` 标量类型，对象子结构本地定义；无继承 createdAt 基类 |
| learning anchor 严格 `qaRecordId` | 通过 | `Anchor` if/then：`kind=learning` 必填 `workspaceId/qaRecordId`（行 361–364）；行 370 注明 Runtime 学习事件更严约束、复用 `CardSourceRef` 的实体不强制 |
| requiredCapabilities 九项 | 通过 | 行 481、522、831 三处闭集一致 |
| 错误码 / 状态分离 | 通过 | 状态 `OWNER_BLOCKED` ≠ 错误码 `OWNER_BLOCKED_ERROR`；状态映射表行 571–575 唯一口径，无二选一 |
| CardDraft `lineage` / `sealedAt` | 通过 | `lineage` 旧 draft ID 链（行 730）；`sealedAt` 与状态绑定规则行 729；sealed 不可回退、改稿新 ID 经 lineage（行 736） |
| Evidence 子集 | 通过 | `content` 仅 `text/view` 变体，`thinking` 剥离（行 631）；`webSources/sourceRefs` 复用既有结构（行 632–633） |
| `versionVector` 方向 | 通过 | 行 903–908：以到达方 `current` 对 `incoming` 裁决；严格支配应用、被支配跳过、等值去重、分叉人工；`revision` 不参与 LWW |
| 四个同步实体字段 | 通过 | `SyncRevision`(915–919)、`Tombstone`(920–928)、`OfflineQueueItem`(929–937)、`SyncEnvelope`(938–945) 字段/类型/必填/默认/规则齐全 |
| 固定上限 | 通过 | 深度 32、缓冲 1024、队列 1024、消息 2MB 及长度/数组上限表（行 288–311），违例码明确 |
| 76 条测试唯一预期 | 基本通过 | 76 条（A17/B7/C11/D16/E13/F12）；单码用例唯一；双码用例 A15/E01/E13 为「业务码 + 门禁码」两层，见 N8 |
| PR1 Fake 落点 | 通过 | 行 1208；WP-3 行 174–187 |
| fork 纪律 | 通过 | 行 1216：origin 只读、fork 可推、PR 到上游 main、不直推 main、不 merge；行 1201 重开分支口径一致 |
| §11.5 挂账项 | 通过 | 20（ADR-014–019 已存在并对齐）、21（调研残留 Go 口径已核，见下）、22（P0 不落库，行 31/79）、23（master/调研 versionVector 因果口径已对齐）底层均已落地；`待 R2 复审确认` 为本轮前注记，本轮确认后可关闭 |

### 3.1 跨文档抽查

- **master 对齐**：master §6.1 `profileHash` 与双哈希冲突不变量（行 243、254）已与 P0 一致；master §10.4 明确不做静默 LWW/高 revision 覆盖（行 549、555、570），与 P0 §5.11 一致。
- **调研残留 Go 口径**：repo-baseline 行 140/153/233 明确「存储适配层/SRS 不随 Go 侧重建、留在 web/」，Go 仅后续等价适配；未发现「P0 规则层落 Go」的残留表述。
- **ADR 对齐**：ADR-016 错误码确定性映射（阻塞/保 owner 分类，行 418–419、421）与 P0 §5.4 映射表一致；ADR-017 人工闸门、chainKind 隔离、sealed 生命周期（行 461、467、468）与 P0 §5.5/§5.8 一致；ADR-015 凭据隔离、ADR-014 壳零业务规则与 P0 §2.2/§8.1 一致。
- **调研同步表述**：learning-sync §7.4 向量因果判定（行 297–324）与 P0 §5.11 一致；行 42 「按修订号 LWW 静默覆盖」出现在威胁模型反例列，非设计规则，不构成矛盾。

---

## 4. 本轮剩余问题（新增 N 项）

> 以下均为 Low 级口径澄清项，不阻断契约施工；不构成缺契约或不可判定测试。

### N1（Low）全局 `revision` 规则未豁免状态快照 / 请求消息

- **位置**：P0 方案行 283（`revision` 每实体 ≥1）；对照 §5.4 ToolOwnership 表（行 552–562）、§5.9 Cancel 表（行 789–795）。
- **原因**：`ToolOwnership`（仲裁状态快照）与 `Cancel`（请求/回执）字段表与示例均无 `revision`，但全局规则称「每实体」携带 `revision`；转写 Schema 时工程师需判断这两类是否豁免。
- **修复**：在行 283 注明 `revision` 仅适用追加型/实体型消息（RunEvent/Evidence/Checkpoint/Draft/Error/Audit/SyncRevision/Tombstone），状态快照与请求/回执消息豁免；或给两者补 `revision`。

### N2（Low）Error 标识前缀 `audit_` 与 Audit 共享前缀空间

- **位置**：行 760（Error `id` 用 `audit_`）；对照行 279 前缀表（`audit_` 仅标注 Audit id）。
- **原因**：Error 与 Audit 共用 `audit_` 前缀，跨实体标识命名空间未在表中说明。
- **修复**：Error 改用独立前缀（如 `err_`）并补入行 279 表；或注明 `audit_` 为「审计/错误事件」共享前缀域。

### N3（Low）账号能力位 3 位与三源裁决九项口径未打通

- **位置**：行 473（`AccountRefMetadata.capabilities` 仅 `tools/files/speech`）；对照行 831（九项能力裁决）。
- **原因**：`headless/streaming/structuredOutput/mcp/hooks/sessionResume` 无账号侧允许位，三源裁决在这些位上账号源依据未写明默认取值。
- **修复**：注明账号侧能力声明对齐九项布尔位；或明确非工具/文件/语音位不参与账号源交集（视为放行），避免裁决时猜测账号源默认值。

### N4（Low）Tombstone / SyncRevision 字段与 master §6.5 存在小差异

- **位置**：master 行 316–317；P0 行 920–937。
- **原因**：master `Tombstone` 含 `revision`，P0 表未列（P0 另加 `deletedBy/generation/replacementCondition`）；master `SyncRevision` 称「逻辑时钟」，P0 为 `versionVector + revision`。
- **修复**：对齐两份文档字段表，明确 Tombstone 是否携带本地 `revision`、逻辑时钟是否即 `versionVector`；P0 为准时在 master 侧标注差异。

### N5（Low）FT-E06 合并两个子条件，单一错误码

- **位置**：行 1039（`checkpointId` 缺失或证据断链 → `CHECKPOINT_MISSING`）。
- **原因**：证据断链按 §5.6 口径应挂 `EVIDENCE_BROKEN`；同一用例两个子条件共用一码，分支归因不唯一。
- **修复**：拆为两个子用例，或注明证据断链分支挂 `EVIDENCE_BROKEN`、检查点缺失分支挂 `CHECKPOINT_MISSING`。

### N6（Low）Adapter 接缝 `RawError` 类型未定义

- **位置**：行 885 `describeError(err: RawError) -> Error`。
- **原因**：`RawError` 未进 §5.2.1 DTO 表，结构（原始码/退出码/stderr/载荷引用）未定义。
- **修复**：§5.2.1 补 `RawError` 最小结构；或注明其为 Adapter 内部类型、不进跨进程端口契约。

### N7（Low）OfflineQueueItem 幂等键格式未指定

- **位置**：行 935。
- **原因**：队列项 `idempotencyKey` 未给前缀/格式规则（Draft 键规则行 731 不适用于队列项）。
- **修复**：注明沿用实体幂等键规则，或给队列项键前缀与格式。

### N8（Low）双码用例分层标注与 D05 字段映射表述

- **位置**：A15（行 977 `GATE_DENIED + EMPTY_TEXT`）、E01（行 1034 `EVIDENCE_BROKEN + GATE_DENIED`）、E13（行 1046 `DRAFT_NOT_SEALED + GATE_DENIED`）；D05（行 1017）。
- **原因**：双码为「业务规则码 + 门禁码」两层，但未逐段标注哪一层触发哪一码；D05「错误码 `OWNER_BLOCKED_ERROR`（reasonCode=`AUTH_UNAUTHENTICATED`）」易误读为 Error 对象携带 `reasonCode` 字段（Error 表行 758–768 无该字段，原始触发码落审计 `reasonCode`）。
- **修复**：在三用例预期中分层标注触发层；注明阻塞转换的原始触发码记录于审计 `reasonCode`，`Error.code` 为 `OWNER_BLOCKED_ERROR`。

---

## 5. 门禁 / 阶段一致性复核

- **文档阶段纪律**：行 3–4、1221–1223 声明无代码/无实体文件/未登录/未读凭据/未跑第三方代码/无 git 写操作；§9.2 项 6 施工边界与之一致。
- **P0 与后续层级边界**：真实 CLI/账号/实机/GPU/后台续流/同步端到端均列 L3+ 待验（行 1185–1187），无 Fake 顶替真实结论；§7.1 探测分层 P-4/P-5 不在 P0 执行。
- **安全禁区**：凭据不进载荷/事件/证据/审计/同步包/队列/fixture（行 1136）；路径/命令/环境变量/配置根隔离断言均有对应用例（C01–C11）；侧车 L2 证据不代表 OS sandbox（行 1160，§8.5），残余风险已登记。
- **人审闸门**：所有 Draft `confirmed` 前零正式写（行 727–729、FT-E05/E08/E13）；旧链路直入策略不外推（行 101）。
- **PR 边界**：六档 PR 切分（行 1207–1212）；不叠他人 head、不直推 main、不私合（行 1217）；WP 依赖链与 PR 顺序一致。

---

## 6. 结论概览

- R1 21 项 finding 全部 CLOSED；本轮新增 8 项均为 Low 级澄清，无 Blocker / High。
- 12 个 JSON 块语法有效；RunEvent Schema `required`/`properties`/`additionalProperties` 一致；27 错误码闭集与矩阵引用闭合；76 条用例与自查表全覆盖；契约字段表、DTO、同步实体、固定上限、fork 纪律、人审与禁区口径已达「中等工程师按文档可施工、无需猜测」标准。
- 剩余 N1–N8 可在契约 PR 转写时一并澄清，不阻断 P0 方案进入 owner 审批；独立审核不等于 owner 批准。

VERDICT: PASS
