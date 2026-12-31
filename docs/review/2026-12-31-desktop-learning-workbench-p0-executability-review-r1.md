# 桌面学习工作台 P0 执行方案 · 独立契约/测试/可执行性审核报告（R1）

## 0. 审核元信息与边界声明

| 项 | 内容 |
|---|---|
| 审核对象 | `docs/2026-12-31-desktop-learning-workbench-p0-execution-plan.md`（1070 行，下称「P0 方案」） |
| 对照文档 | `docs/2026-12-31-desktop-learning-workbench-master-plan.md`（下称「总计划」）；`docs/decisions.md` ADR-014～019；`docs/research/desktop-learning-workbench/` 四份调研（`repo-baseline.md`、`runtime-capabilities.md`、`desktop-vllm-capabilities.md`、`learning-sync-security-design.md`）；`AGENTS.md` |
| 审核身份 | 独立 P0 契约/测试/可执行性审核者，未参与方案编制；本轮为只读审核，不改被审文档、不写产品/探针代码、不登录、不读凭据、不运行第三方仓库代码、不做任何 git 写操作。报告是本人唯一写入仓库的文件 |
| 审核标准 | 「中等工程师按文档即可施工且无需猜测」；缺契约、不可判定测试、相互矛盾门禁、安全禁区不可执行任一项成立即 REWORK |
| Schema 核验方式 | 在内存中解析 P0 方案内 12 个 JSON 代码块（`json.loads`），未创建任何实体 Schema / fixture / 探针文件，未运行第三方代码 |
| 审核日期 | 2026-12-31（UTC+8） |

> 说明：本报告只对 P0 方案的契约完备性、测试可判定性、门禁一致性与边界纪律负责；独立审核不等于 owner 批准。ADR-014～019 均为 Proposed 状态，方案中「待 owner 批准后落地」的口径本身在本轮合规。

---

## 1. 覆盖矩阵

| # | 审核维度 | P0 方案章节 | 结论 | 备注 |
|---|---|---|---|---|
| 1 | WP 输入/步骤/产出/测试/退出/回退/依赖完整性 | §4 WP-0～WP-9 | PARTIAL | 10 个 WP 八要素齐全；但 WP-3 Fake Runtime 交付物在 §10.2 PR 切分表中无落点（见 H5）；WP-2/WP-3 规则层语言栈悬空（见 H7） |
| 2 | 建议目录与既有产品隔离 | §3 | PASS（附提示） | `contracts/`、`fixtures/`、`runtime-go/`、`desktop-shell/`、`web/src/runtime/` 均为尚未创建的新域；已核对磁盘现状，与 `web/src/learning/`、`web/src/services/providers/`、`shell-android/` 无重叠；新顶层目录未回写 AGENTS.md §2 TOC（M4） |
| 3 | JSON Schema 示例语法有效性 | §5.1.5、§5.3～§5.9 | PASS | 12 个 JSON 块全部 `json.loads` 通过；详见 §2 |
| 4 | required / properties / additionalProperties / extensions / 格式约束一致性 | §5.1.1～§5.1.5、§5.3～§5.9 | FAIL | envelope 与实体 Schema 组合规则缺失（H1）；RunEvent 与总计划字段/冲突不变量不一致（B2）；部分实体表未给可转写的子结构（H6） |
| 5 | 其余字段表足够转写为 Schema | §5.3～§5.9 | FAIL | 端口 DTO/标识类型未定义（B1）；既有 `SourceQuote`/`CardSourceRef` 字段名未对齐（B3）；同步侧实体无字段表（H2）；多个子结构/格式/正则未钉死（H6） |
| 6 | AgentRuntimePort 事件订阅/取消/背压/终止 | §5.2、§5.10 | PARTIAL | 事件流消费契约（AsyncIterable、afterSeq 续读、缓冲上限背压、EOF/Error 终止、终止后不投递、续读带 afterSeq）齐备；但接口引用的返回/参数 DTO 整体未定义（B1） |
| 7 | ExecutionProfile hash / 版本 / 模型引用 | §5.3 | PARTIAL | `profileHash`/`configVersion`/`modelRef` 字段在位；哈希归一化口径、`configVersion`/`modelRef` 格式未定义（M5、L1）；画像变更与 RunEvent 侧绑定字段断裂（B2） |
| 8 | RunEvent `(runId, seq)` 唯一与乱序/缺口 | §5.1.2、§5.5、FT-A01～A05 | PASS | 唯一键、同号同哈希去重、同号异哈希 `SEQ_CONFLICT`、缓冲待序、缺口标记、不补造事件均有规则与对应用例；冲突所比对的哈希口径与总计划不一致（B2） |
| 9 | Capability 三态 | §5.9 Capability、FT-D09 | PASS | `supported: true/false/null` + `observed: boolean`；`observed=false ⇒ supported=null`；未探测不写 false；`supported=null` 入 `unknowns`，规则与用例闭合 |
| 10 | Error / Cancel 枚举与测试引用一致 | §5.9、§6 矩阵 | FAIL | 闭集 24 码中 `DRAFT_NOT_SEALED`、`GATE_DENIED` 无用例；`OWNER_BLOCKED` 状态/错误码双义；FT-C04/D04/D07/E01/E03/A13/C06 存在双码/双结果/缺错误码（H3、H4） |
| 11 | Evidence 完整 URL / Audit 降 origin 分级 | §5.1.4、§5.6、§8.3、FT-E04/E09 | PASS | 证据层保留经校验 HTTP(S) 完整 URL（禁 userinfo/危险协议/剥离令牌查询串）；审计/诊断强制降 origin、无查询串/用户信息/片段；两处口径在方案内一致 |
| 12 | 全部 Draft 人审闸门 | §2.2 #8、§5.8、FT-E05/E08、ADR-017 | PASS | manual/semi_auto/auto 全部 `confirmed` 前零写正式存储、不进队列、不参与调度；`composer` 不免确认；`manual` AI 调用 0；旧链路直入策略不外推 |
| 13 | 同步假合并纯函数边界 | §1.2、WP-8、FT-F01～F11 | PARTIAL | 禁区过滤、双 fixture 假合并、墓碑优先、低号重放跳过、批次整批回滚均限定假内存态；但 Tombstone/SyncRevision/OfflineQueueItem 结构未在契约中定义（H2） |
| 14 | 无登录探测 / 真实账号 / GPU 分层 | §1.2、§7.1、§9.3、§11 | PASS | P0 探测仅版本存在性/`--help`/`--version`；真实账号、真实 CLI、桌面实机、GPU 全部列 L3+ 待验；未取得 GPU 证据不宣称闭环；无登录态/不读凭据/不触凭据端点 |
| 15 | 当前文档阶段与未来 P0 实施门禁一致性 | §1.3、§9.2、§10.2、§10.4、ADR-014 影响条 | PASS | 文档阶段无代码/无实体文件；owner 批准后才进契约 PR；P0 验收范围与 PR 切分、待验清单口径互相一致；ADR 冲突项仅登记不改旧文 |
| 16 | 后续 PR 边界（不推 origin / 不 merge） | §10.2、§10.3 | PARTIAL | 「不基于他人未合并 head 叠加、不自 merge」明确；「不推 origin」与「助手发起 PR（需推分支到 origin）」字面冲突，措辞需澄清（M3）；Fake Runtime 未进 PR 范围（H5） |
| 17 | 引用调研事实一致性 | §7.2、§2.4、§8、§10.1 等 | PASS | 抽查 DSH 可选非核心、dsh-go 排除出 Adapter、Codex 非交互入口不可达、Gemini headless 兜底、vLLM 远程 Linux GPU 口径、审计事件 17 类枚举，均与四份调研一致；调研章节引用可对上 |

---

## 2. Schema 解析结果（内存解析，未落地实体文件）

### 2.1 解析记录

方案内共 12 个 ```json 代码块，全部通过 JSON 语法解析：

| # | 位置 | 实体 | 解析 | 顶层键 |
|---|---|---|---|---|
| 0 | §5.1.5 | envelope `$defs` | 合法 | `$schema, $id, type, required, additionalProperties, properties` |
| 1 | §5.1.5 | RunEvent Schema | 合法 | 同上 + `$defs` |
| 2 | §5.3 | ExecutionProfile 示例 | 合法 | `schemaVersion, profileId, adapterId, modelRef, toolOwner, accountRef, capabilities, timeouts, budget, workdirScope, envAllowList, outputSchemaRef, requiresStructuredOutput, configVersion, profileHash, createdAt, revision` |
| 3 | §5.4 | ToolOwnership 示例 | 合法 | `schemaVersion, sessionId, ownerMode, accountRef, state, switchedAt, explicit, pendingRuns, reasonCode` |
| 4 | §5.5 | RunEvent 示例 | 合法 | `schemaVersion, id, runId, seq, kind, anchor, occurredAt, ownerMode, accountRef, payloadRef, sourceHash, revision` |
| 5 | §5.6 | Evidence 示例 | 合法 | `schemaVersion, id, workspaceId, eventIds, content, sources, sourceRefs, provenance, extractedAt, evidenceHash, revision` |
| 6 | §5.7 | LearningCheckpoint 示例 | 合法 | `schemaVersion, id, workspaceId, qaRecordId, evidenceIds, teachingPhase, retellState, teachable, gateStatus, reasonCode, summary, sealedAt, revision` |
| 7 | §5.8 | CardDraft 示例 | 合法 | `schemaVersion, id, checkpointId, proposedKind, front, backText, backBlocks, cloze, tags, source, composer, status, sealedAt, idempotencyKey, revision` |
| 8 | §5.9 | Error 示例 | 合法 | `schemaVersion, code, message, retryable, owner, runId, seq, traceRef, revision` |
| 9 | §5.9 | Cancel 示例 | 合法 | `schemaVersion, runId, reasonCode, requestedAt, acknowledged` |
| 10 | §5.9 | Capability 报告示例 | 合法 | `schemaVersion, adapterId, adapterVersion, platform, capabilities, limits, probedAt, unknowns` |
| 11 | §5.9 | Audit 示例 | 合法 | `schemaVersion, eventId, at, deviceId, sessionRef, eventType, subjectRef, outcome, reasonCode, ownerMode, accountAlias, detail, revision` |

### 2.2 结构一致性核对

**envelope（§5.1.5，行 306–325）**
- `required`：`schemaVersion, id, revision, createdAt`；`additionalProperties: false`；`extensions` 对象 `additionalProperties: true` 透传忽略。
- 问题：envelope 要求 `createdAt`，但除 ExecutionProfile 外，各实体时间字段为 `occurredAt`/`extractedAt`/`sealedAt`，且 Error/Cancel/Capability/ToolOwnership 表与示例根本不带 `id`/`revision`；RunEvent Schema 也未 `$ref` envelope。envelope 如何被各实体继承/覆盖未定义（详见 H1）。

**RunEvent Schema（§5.1.5，行 329–378）**
- `required`：`schemaVersion, id, runId, seq, kind, anchor, occurredAt, ownerMode, sourceHash, revision`；`additionalProperties: false`；`extensions` 可选。
- `id` 正则 `^runevt_[0-9A-Za-z]{8,}$`；`runId` 正则 `^run_[0-9A-Za-z]{8,}$`；`seq` 整数 ≥1；`sourceHash` 正则 `^sha256:[0-9a-f]{64}$`。
- `kind` 9 值闭集与 §5.5、调研 §4.1、总计划 §6.1 一致；`ownerMode` 三值闭集；`payloadRef.kind` 4 值闭集；`anchor.sourceKind` 两值闭集。
- 缺口：anchor 仅 `required: [sourceKind]`，未给出「chat 锚点必填 `sessionId/questionMessageId/replyMessageId`、learning 锚点必填 `workspaceId/qaRecordId`、跨域字段禁配」的条件校验规则（散文见 §5.1.2/§5.5，Schema 条件未给，见 H6）。

**ExecutionProfile（§5.3，行 421–441）**
- 示例 16 字段与字段表 16 项一一对应；`timeouts` 四子项 ≥0、`budget.maxTurns/maxOutputBytes` ≥1 规则在位；`adapterId` 闭集含 `adapter_dsh`(optional)，dsh-go 不在枚举；`requiresStructuredOutput=true` 且能力不支持 → `CAPABILITY_UNSUPPORTED` 规则在位。
- 缺口：`modelRef` 为开放串无 pattern；`configVersion` 格式未约束（示例 `cfg/v1`）；`workdirScope.root` 相对路径基准未定义；`profileHash` 归一化载荷口径未定义（M5/L1/H6）。

**ToolOwnership（§5.4，行 465–477）**
- `state` 五值闭集（`UNASSIGNED/DEEPCHAT_TOOL/RUNTIME_NATIVE/OFFLINE/OWNER_BLOCKED`）与调研 §8.3、总计划 §8.3 一致；`ownerMode` 三值闭集；`explicit`/`pendingRuns` 默认值与表一致；无 `id`/`revision`/`createdAt`，与 envelope 必填项冲突（并入 H1）。

**Evidence（§5.6，行 520–534）**
- 表 10 字段与示例一致；`provenance` 三值闭集；来源 `kind` 三值闭集；`sourceRefs.role` 三值闭集。
- 缺口：`eventIds` 默认列 `[]` 与「空数组拒绝」表述冲突；`sources` 空数组是否合法未说明；`content.blocks` 元素结构、来源项 `excerpt`/`title` 必填性、`sourceRefs` 项与既有 `SourceQuote` 的字段分歧未对齐（M1/B3/H6）。

**LearningCheckpoint（§5.7，行 557–572）**
- `teachingPhase`/`retellState`/`gateStatus` 枚举闭集与调研 §4.3、总计划 §6.3 一致；`reasonCode` 规则「denied/blocked 必带」未明确 `open/passed` 下是否必为 null（低风险，并入 H6）。

**CardDraft（§5.8，行 595–611）**
- `proposedKind`/`composer`/`status` 枚举闭集与调研 §4.4、ADR-017 一致；`source` 子对象字段名与既有 `CardSourceRef` 未对齐（B3）；`backBlocks` 元素结构、`cloze` 结构未给 Schema（H6）。

**Error（§5.9，行 637–648）**
- `owner` 三值闭集；`retryable` 默认 false；无 `id`（envelope 冲突见 H1）；错误码闭集清单 24 个，矩阵引用闭合情况见 H3/H4。

**Cancel（§5.9，行 670–677）**
- `reasonCode` 四值闭集 `USER_REQUEST/TIMEOUT/PARENT_CLOSED/ERROR`，与 §5.2 端口方法面一致；无 `id`/`revision`。

**Capability（§5.9，行 693–711）**
- 三态规则 `supported: true/false/null` + `observed: boolean`，`observed=false ⇒ supported=null`；`limits` 两项未探测为 null；`platform` 三值闭集；`unknowns` 字符串数组。命名上端口签名称 `CapabilityReport`、本节标题称 `Capability`，未统一（M6）。

**Audit（§5.9，行 727–742）**
- `eventType` 17 值闭集与调研 §10.1 清单逐项一致；`outcome` 四值闭集；`subjectRef {kind, id}`；`sessionRef` 哈希化；`detail` 降 origin。字段名 `eventId` 与 envelope `id` 口径未统一（M7）。

---

## 3. 具体核验明细

### 3.1 WP 结构与依赖（§4）

- WP-0～WP-9 均给出负责人角色、依赖、输入、步骤、产出、测试、退出条件、回退八要素；依赖链：WP-1←WP-0；WP-2←WP-1；WP-3←WP-1+WP-2；WP-4←WP-1；WP-5←WP-4；WP-6←WP-1；WP-8←WP-2；WP-9←WP-1～8，方向合理。
- WP-1 输入引用的既有端口/实体/错误码锚点已抽查落盘：`services/storage/ports.ts:9/22`、`learning/ports/cardPort.ts:220`、`services/providers/config.ts:101`、`services/chat/db.ts:13`、`history/format.ts:12/15` 行号与符号一致；`cardEvidence.ts`、`collector.ts`、`srs.ts`、`cardAiComposer.ts`、`cardService.ts` 文件均存在。
- 遗留问题：WP-2 产出写「对应 Node（或 Go，按后续 PR 分工）单测」，规则层落点未钉死（H7）；WP-3 Fake Runtime 未在 §10.2 PR 表列范围（H5）。

### 3.2 目录隔离（§3）

- 新域 `contracts/runtime/v1/`、`fixtures/runtime/v1/`、`runtime-go/`、`desktop-shell/`、`work/desktop-runtime/`、`web/src/runtime/` 与既有 `web/src/learning/`、`web/src/services/providers/`、`shell-android/` 互不引用；禁止项明确：不在既有聊天/学习目录新增 Runtime 调用、不在 `shell-android/` 写桌面壳、不在 `contracts/` 外散落 Schema 副本、fixture/探针不进 `deliver/`。
- 已核对磁盘：上述新目录当前均不存在；`web/src/runtime/` 单向依赖方向（规则层不反向 import Provider/组件/存储）已写明。

### 3.3 端口契约完整性（§5.2、§5.10）

- 方法面 7 个：`probeCapabilities / startRun / subscribeRunEvents / cancelRun / listAccountRefs / describeEvidence / attachAdapter`。
- 事件流消费契约齐备：`AsyncIterable<RunEvent>`；`afterSeq` 续读，已回收 → 显式 Error 不静默重放；缓冲上限背压，滞后台暂停产出，超预算按 FT-A12 终止 run，已合法入队小事件不丢弃；正常 EOF 闭合，取消/超时/进程丢失以 Error 终止流并回写审计，终止后不再投递，重连续读带 `afterSeq`；方法失败归一为 `Error`，401/403/超时/Provider 错误不触发端口内自动换 Adapter/账号/通道。
- 缺口：签名引用的 `RunHandle / CancelAck / AccountRefMetadata / EvidenceRef / CapabilityProbeRequest / RunInput / RunId / AdapterId / EvidenceId / CancelReasonCode` 全部未在 §5.3～§5.9 给字段表或 Schema；账号中心记录实体在 P0 契约中无字段表（B1）。

### 3.4 错误码 / 取消 / 状态枚举闭合（§5.9、§6）

- 闭集 24 码：契约 6、执行 7、通道/能力 6、业务 5。矩阵引用核对：
  - 已闭合：`CONTRACT_VERSION_UNSUPPORTED`(A06)、`CONTRACT_FIELD_MISSING`(A08)、`CONTRACT_FIELD_UNKNOWN`(A07)、`CONTRACT_ENUM_UNKNOWN`(A10)、`CONTRACT_MALFORMED_JSON`(A11)、`SECRET_FIELD_FORBIDDEN`(C05/C07)、`RUN_TIMEOUT`(B02)、`RUN_CANCELLED`(B01)、`RUN_PROCESS_LOST`(B04)、`OUTPUT_TOO_LARGE`(A12)、`PATH_FORBIDDEN`(C01/C02)、`AUTH_UNAUTHENTICATED`(D04)、`AUTH_FORBIDDEN`(D05)、`CHANNEL_UNAVAILABLE`(D06)、`OWNER_CONFLICT`(D02)、`CAPABILITY_UNSUPPORTED`(D10)、`EVIDENCE_BROKEN`(E02)、`CHECKPOINT_MISSING`(E06)、`SEQ_CONFLICT`(A03)。
  - 未闭合：`DRAFT_NOT_SEALED`、`GATE_DENIED` 仅出现在闭集清单，无对应用例；`OWNER_BLOCKED` 同时作为仲裁状态与错误码，语义未区分（H4）。
  - 双码/双结果/缺码用例：FT-C04（`COMMAND_FORBIDDEN`/`INJECTION_REJECTED` 二选一未映射）、FT-D04（停留当前状态/转 `OWNER_BLOCKED` 双结果）、FT-D07（入口禁用/拒绝双结果且无码）、FT-E01（orphan 无对应 Error 码/审计码）、FT-E03（非 HTTP(S) 剥离未挂码）、FT-A13（`denied/blocked` 双状态未钉 reasonCode）、FT-C06（配置根串扰拒绝未挂码）、FT-A11「深度嵌套超限」无深度上限规则（H3）。

### 3.5 证据 / 审计 URL 分级（§5.1.4、§5.6、§8.3）

- 证据层：HTTP(S) 完整 URL 可保留以定位原文；禁 `http://user:pass@` userinfo；禁 `ftp://`/`file://`/`javascript:`；令牌/密码类查询串参数剥离；审计/诊断强制降 origin，不留查询串、用户信息、片段。FT-E04/E09 断言与该分级一致；与调研 §6.2/§10.2、总计划 §9.5/§11.2 对齐。

### 3.6 门禁与人审（§2.2、§5.8、§9.2、ADR-017）

- 门禁顺序（通道就绪 → 回合完成态 → 证据充分性 → 教学阶段 → 复述闭环 → 净化 → 结构契约）与调研 §5.2、ADR-017 决策 4 一致；规则层纯函数、零 DOM/网络/存储 import 有结构测试扫描口径。
- 人审闸门：`draft/sealed/confirmed/discarded` 生命周期；仅 `confirmed` 转 FlashCard；确认前不进队列、不参与调度；`sealed` 才进可选同步；`manual` AI 调用 0；旧聊天链路直入策略仅作兼容事实保留。WP-2 步骤 1 输出唯一 `gateStatus` + `reasonCode`，与 A1 验收口径一致。

### 3.7 探测分层与禁区纪律（§7、§8、§11）

- P0 探测限 P-1 文档核对、P-2 存在性/`--version`/`--help`、P-3 Fake 本地进程；P-4 真实 CLI/账号、P-5 桌面实机/GPU 均标后续层级；§7.2 待核实项与调研 §8.3、desktop-vllm §5 清单对齐。
- 凭据禁区：秘密不进源码/载荷/事件/证据/检查点/草稿/审计/诊断/截图/导出/同步包/离线队列/fixture/`work/` 记录；令牌不写命令行参数；未列环境变量不传；学习实体不绑账号身份。与 AGENTS.md §4 约束 4、调研 §9.2 一致。

### 3.8 阶段门禁与 PR 边界（§9、§10）

- §9.1 基线口径（`type` exit 0、`lint` 0 warning/0 error、`test` `fail===0` 且 `pass===baselinePass+addedTestCount`、`build` exit 0）与 repo-baseline §5.1 一致；基线哈希以开工当次实测为准，`4800fdd` 不视为当前门禁基线。
- §9.2 P0 退出条件覆盖契约双签、L1 全绿、L2 Fake 闭环、禁区断言可判、待验清单完备、施工边界、ADR 议题登记；§9.3 明确不算闭环的事项（真实 CLI/账号/壳打包/PTY 真机/vLLM/GPU/后台续流/同步端到端）。
- §10.2 PR 切分 0～5；§10.3 不叠他人 head、不自 merge。遗留：PR1 范围文字未列 Fake Runtime（与 §9.2 项 6 矛盾，H5）；「不推 origin」措辞与 PR 流程字面冲突（M3）。

---

## 4. Findings

### Blocker（缺契约 / 不可施工，必须修复后复审）

#### B1. AgentRuntimePort / Adapter 接缝引用的 DTO 与标识类型整体未定义

- **位置**：P0 方案 §5.2（行 391–399）、§5.10（行 765–772）；对照字段表 §5.3～§5.9。
- **问题**：端口签名出现 `CapabilityProbeRequest`、`RunHandle`、`RunId`、`CancelReasonCode`、`CancelAck`、`AccountRefMetadata[]`、`EvidenceRef`、`EvidenceId`、`AdapterId`，Adapter 接缝出现 `RunInput`；这些类型在方案全文没有字段表、示例 Schema 或既有实体引用。账号中心记录（`accountRef/alias/kind/authMethod/capabilities/ownerMode/linkedAt/lastUsedAt`，调研 §9.1、总计划 §7.1）在 P0 契约中也没有对应实体表。
- **为何无法执行**：WP-1 交付物是「Schema + 校验器 + 枚举/错误码」，类型未定义意味着工程师必须自行发明 `RunHandle`（含哪些字段、是否携带初始 RunEvent）、`CancelAck`（回收状态字段）、`AccountRefMetadata`（哪些元数据位、哪些禁带）、`EvidenceRef`（id/哈希/来源类型如何回指）等结构，无法做到「无需猜测」；契约 PR 双签也无单一事实源。
- **精确修复**：在 §5.2 之后补一张端口 DTO 字段表（或小节），逐个给出类型/必填/默认/枚举/格式：① `RunHandle{runId: RunId, initialEvent?: RunEvent}`；② `CancelAck{runId, acknowledged: boolean, recycled: boolean, reasonCode?: CancelReasonCode}`；③ `AccountRefMetadata{accountRef, alias, kind, authMethod, capabilities, ownerMode}`（明确不含秘密）；④ `EvidenceRef{evidenceId, evidenceHash, provenance, sourceKind}`；⑤ `CapabilityProbeRequest{supportedVersionRange, expectedCapabilities}`；⑥ `RunInput` 字段集；⑦ `RunId/AdapterId/EvidenceId/CancelReasonCode` 给出前缀正则或闭集引用。能复用既有实体的，显式写「引用 §5.6 Evidence」而非新造。

#### B2. RunEvent 字段与冲突不变量在总计划/P0 方案/调研三处口径不一致

- **位置**：总计划 §6.1（行 243、253）；P0 方案 §5.1.5 RunEvent Schema（行 329–378）、§5.5（行 514）；调研 §4.1（行 76–91）。
- **问题**：总计划规定 RunEvent 含 `profileHash`（画像版本绑定哈希），且不变量为「同一 `runId` 下 `seq` 相同但 `profileHash` 不一致视为冲突，拒绝落事件并告警」；P0 方案 Schema 与示例均无 `profileHash`，冲突判定改用 `sourceHash` 异哈希判 `SEQ_CONFLICT`；调研 §4.1 连 `runId/seq` 都未列。三份设计文档的 RunEvent 字段集与冲突不变量未对齐。
- **为何无法执行**：WP-1 冻结 Schema 时，工程师无法判断 RunEvent 是否必须携带 `profileHash`、画像版本绑定在事件侧如何校验、同号冲突比对的是 `profileHash` 还是 `sourceHash`；FT-A03 的冲突断言口径随之悬空。
- **精确修复**：在 P0 方案中明确以哪份为准并收口其余两份：若沿用总计划口径，把 `profileHash` 加入 RunEvent Schema `required/properties`，`sourceHash` 与 `profileHash` 分工写清，FT-A03 补「同号异 `profileHash`」断言；若按 P0 现状以 `sourceHash` 冲突为准，在总计划 §6.1 标注该字段/不变量被 P0 方案取代，并在调研 §4.1 缺口注记。至少做到 P0 契约单文档自洽、且与总计划的差异逐条标注。

#### B3. 新实体来源锚点/引用结构与既有 `SourceQuote`/`CardSourceRef` 字段未对齐

- **位置**：P0 方案 §5.6（行 543）、§5.8（行 624）、§5.1.5 anchor（行 363–375）；既有端口 `web/src/learning/ports/cardPort.ts`（`SourceQuote` 行 33–36、`CardSourceRef` 行 67–90、`CardWebSource` 行 60–65）。
- **问题**：
  1. P0 `sourceRefs` 项写 `{ role: "user"|"assistant"|"retell", quote: string }`；既有 `SourceQuote` 为 `{ messageId: string, role: 'user'|'assistant', excerpt: string }`——字段名 `quote` vs `excerpt`、缺 `messageId`、新增 `retell` 角色，三处分歧未说明是复用既有类型还是新定义。
  2. P0 `Draft.source` 写 `{ anchor, sourceHash, sources?, sourceRefs? }`；既有 `CardSourceRef` 为 `{ kind, sessionId?, questionMessageId?, replyMessageId?, branchPath?, workspaceId?, qaRecordId?, sourceHash, sourceRefs, webSources?, capturedAt }`——锚点嵌套名 `anchor`、`webSources` 改名 `sources`、`capturedAt` 缺失、顶层 `kind` 与嵌套 `sourceKind` 命名不一致。
  3. RunEvent anchor 字段名 `sourceKind`，既有 `CardSourceRef.kind` 命名不一致。
- **为何无法执行**：转写 Schema 时无法判断字段名是沿用既有（`excerpt`/`webSources`/`kind`/`capturedAt`/`messageId`）还是按 P0 新名（`quote`/`sources`/`sourceKind`/`anchor`）；若新造字段而不声明，会与既有卡片溯源/归档链路产生第二套口径，违反 §2.4「规则层只移植/对齐语义」的兼容边界。
- **精确修复**：在 §5.6/§5.8 字段表逐项标注「复用既有 `SourceQuote`/`CardSourceRef` 字段名」或「新增字段及理由」：`sourceRefs` 要么保留 `messageId` 并把 `excerpt` 改名 `quote`（注明迁移），要么沿用 `excerpt` 并补 `retell` 角色；`Draft.source` 明确 `anchor.kind/sourceRefs/webSources/capturedAt` 与既有结构的对应关系；anchor 字段名与既有 `kind` 统一或显式注明新名映射。`retell` 角色如为新增，补进既有角色闭集并在调研/总计划同步。

### High（契约缺口 / 测试不可判定，影响施工或验收）

#### H1. envelope 组合规则缺失：哪些实体携带 `id/revision/createdAt`、时间字段如何继承未定义

- **位置**：P0 方案 §5.1.5（行 306–325）；对照 §5.4 ToolOwnership、§5.6 Evidence、§5.7 Checkpoint、§5.8 Draft、§5.9 Error/Cancel/Capability/Audit 字段表与示例。
- **问题**：envelope `required` 含 `id/revision/createdAt`，但 ToolOwnership/Error/Cancel/Capability 表与示例无 `id`/`revision`；各实体时间字段分散为 `occurredAt/extractedAt/sealedAt`，无 `createdAt`；RunEvent Schema 也未 `$ref` envelope。envelope 是基类被继承、还是逐实体复制、`createdAt` 由哪个时间字段替代，方案未说。
- **为何无法执行**：Schema 校验器无法确定每个实体的 `required` 集合；`eventId`（Audit）与 `id`（envelope）是否同物也无口径。
- **精确修复**：明确 envelope 组合方式（建议：envelope 提供 `id/revision/extensions` 基线，时间字段按实体定义并在各实体 Schema `required` 中列出；`createdAt` 移出 envelope 或改为每实体可选时间基字段）；给出 RunEvent 之外至少一个实体的 `$ref` 写法；统一标识字段命名（Audit `eventId` ↔ `id`）。

#### H2. 同步侧实体 Tombstone / SyncRevision / OfflineQueueItem 无字段表，但 FT-F08/F09/F11 直接消费其字段

- **位置**：P0 方案 §5（实体清单缺这三者）、WP-8（行 237–242）、FT-F08/F09/F11（行 869–872）；对照总计划 §6.5、调研 §7.5/§7.6/§7.7。
- **问题**：FT-F08 墓碑优先、FT-F09「未达在册确认/世代替换条件不物理清理」、FT-F11「队列项/序列号/隔离态不入包」依赖墓碑字段（实体类型、实体 ID、`deletedAt`、`revision`、`ttl`、`acknowledgedDeviceIds`）与队列项字段（操作类型、实体引用、幂等键、序列号、载荷引用、状态），但 P0 §5 未给这些实体的字段表/枚举/必填性。
- **为何无法执行**：WP-8 纯函数与 fixture 无法确定墓碑结构（确认回执集合、TTL、世代替换条件字段）和离线队列项结构，冲突/防复活用例的断言对象不完整。
- **精确修复**：在 §5 补最小同步实体字段表（P0 假内存态即可，不落库）：`Tombstone{entityType, entityId, deletedAt, revision, ttl, acknowledgedDeviceIds[]}`、`SyncRevision{entityType, entityId, revision, lastModifiedDevice, logicalClock}`、`OfflineQueueItem{opType, entityRef, idempotencyKey, seq, payloadRef, status}`；若 P0 不冻结这些实体，需在 WP-8 与 FT-F08/F09/F11 注明「结构为后续存储 PR 议题，P0 fixture 仅以最小占位字段集合验收」并列出占位字段。

#### H3. 测试用例存在双码/双结果/缺错误码/无上限规则，断言不可判定

- **位置**：§6 矩阵 FT-A11（行 800）、FT-C04（行 822）、FT-C06（行 824）、FT-D04（行 835）、FT-D07（行 838）、FT-E01（行 847）、FT-E03（行 849）、FT-A13（行 802）。
- **问题与不可判定点**：
  1. FT-C04：命令位/参数位注入「拒绝，码 `COMMAND_FORBIDDEN` / `INJECTION_REJECTED`」——两类输入分别挂哪个码未定义；
  2. FT-D04：「停留当前状态/转 `OWNER_BLOCKED`」两种可接受结果，状态迁移断言不唯一；
  3. FT-D07：「入口禁用/拒绝」双结果，未挂错误码；
  4. FT-E01：孤儿证据仅「标记 `orphan`」，无对应 Error 码或审计事件码；
  5. FT-E03：非 HTTP(S) 来源「整段剥离拒绝」，未挂错误码；
  6. FT-A13：检查点「停留 `denied/blocked`」双状态，reasonCode 未钉；
  7. FT-C06：配置根串扰「被拒并记审计」，未挂错误码；
  8. FT-A11「深度嵌套超限」：方案全文未定义 JSON 深度上限，超限断言依赖不存在的阈值。
- **为何无法执行**：审核/施工无法判断用例 PASS 的唯一标准；同类输入在两套码/两个状态间摇摆，单测断言只能二选一猜测。
- **精确修复**：逐用例钉死唯一结果与码：① 明确命令位违例→`COMMAND_FORBIDDEN`、参数位元字符/注入形态→`INJECTION_REJECTED`（或合并为单码并从闭集移除另一码）；② FT-D04 钉死状态迁移表（401 后停留原态并记 `AUTH_UNAUTHENTICATED`，转 `OWNER_BLOCKED` 的触发条件单列）；③ FT-D07 挂 `CAPABILITY_UNSUPPORTED` 或明确仅入口禁用不产生 Error；④ 为 orphan 证据/非 HTTP(S) 来源补错误码（或明确不产生 Error、仅标记 orphan/剥离，并写进审计事件类型）；⑤ FT-A13 钉死 gateStatus 与 reasonCode；⑥ FT-C06 挂串扰对应码（建议 `OWNER_CONFLICT` 或新增 `CREDENTIAL_ROOT_CROSS_ACCESS` 并登记闭集）；⑦ 在 §5.1.1 或 Schema 补 JSON 最大深度规则，FT-A11 按该阈值断言。

#### H4. 错误码闭集与矩阵覆盖不闭合；`OWNER_BLOCKED` 状态/错误码双义未区分

- **位置**：§5.9 错误码闭集（行 663–666）；§6 矩阵；§5.4 状态枚举（行 484）。
- **问题**：`DRAFT_NOT_SEALED`、`GATE_DENIED` 列入闭集但矩阵无对应用例；`OWNER_BLOCKED` 既是仲裁状态（§5.4）又是通道/能力类错误码（§5.9），两套语义未区分；FT-E05/E07（草稿未封存/不同步）未挂 `DRAFT_NOT_SEALED`，FT-E10 门禁拒绝未挂 `GATE_DENIED`。
- **为何无法执行**：闭集码无覆盖即意味着校验器对该码的产生路径无断言；状态名与错误码同名会让状态机纯函数与 Error 归一互相引用，单测边界不清。
- **精确修复**：二选一收口：① 为 `DRAFT_NOT_SEALED`（FT-E05/E07 未封存草稿入正式存储/同步包）、`GATE_DENIED`（FT-E10 门禁拒绝）补对应用例与断言；② 若暂不启用则从闭集移除。状态与错误码分层：`OWNER_BLOCKED` 保留为状态名，错误码改用 `OWNER_BLOCKED_ERROR` 之类单值，或注明错误码引用状态名的归一规则。

#### H5. WP-3 Fake Runtime 交付物在 §10.2 PR 切分表中无落点，与 §9.2 项 6 矛盾

- **位置**：§10.2（行 1007）、§9.2 项 6（行 981）、WP-3（行 174–187）。
- **问题**：§9.2 把「Fake Runtime / 测试文件」列入 P0 实施验收范围，但 §10.2 PR1 范围文字仅列「Schema 校验器、枚举/错误码、fixtures、规则层纯函数与 L1 单测」，Fake Runtime 实现与 L2 探针证据未进任何 PR 行；PR2 为真实 Go Runtime 生命周期，不能承载 Fake 闭环。
- **为何无法执行**：WP-3 产出（Fake Runtime 实现 + L2 本地探针证据）归属 PR 不清，可能出现契约 PR 不收 Fake、Go PR 只做真实生命周期的空档，L2 闭环无人落地。
- **精确修复**：PR1 范围补入「Fake Runtime 进程/事件脚本化驱动 + §6 L2 用例闭环探针（`work/desktop-runtime/` 证据）」；或新增独立 PR 行说明 Fake Runtime 随契约 PR 落地、Go 真实运行时随 PR2。

#### H6. 多个子结构 / 格式 / 条件校验规则未给足，字段表无法直接转写 Schema

- **位置**：§5.3（行 453、457、459）、§5.6（行 541–543）、§5.7（行 585）、§5.8（行 621–624）、§5.1.2（行 279–286）。
- **问题**：
  1. `Evidence.content` 块元素、`Draft.backBlocks` 元素（`text/thinking/view` 及 `raw-svg`）结构未给；`sources[]` 项 `excerpt`/`title` 必填性未列；`cloze` 卡槽位结构未给（对照既有 `ClozeSlot{key,answer,hint}`）；
  2. anchor 条件规则（chat 三字段必填、learning 两字段必填、跨域字段禁配）仅散文描述，未给 Schema 条件（`if/then`）或校验断言；
  3. `workdirScope.root` 为相对串（示例 `workspace/learning/<workspaceId>`），相对基准根未定义；`configVersion` 格式、`modelRef` 开放串无 pattern；
  4. 各实体 ID 仅给前缀名（`evid_/ckpt_/draft_/audit_`），未给逐实体正则（envelope 为泛化 `^[a-z]+_[0-9A-Za-z]{8,}$`，RunEvent 已锁 `runevt_`/`run_`，其余未锁）；
  5. Checkpoint `reasonCode` 在 `open/passed` 下是否必为 null 未写明。
- **为何无法执行**：子结构空缺会导致 Schema 转写时自由选字段/类型；相对基准与正则缺失会让路径校验、ID 校验规则出现第二套实现。
- **精确修复**：补各子对象字段表与可选/必填标注（对齐既有 `BlockSnapshot`/`ClozeSlot`/`CardWebSource`）；anchor 条件校验写成规则条目并在 Schema 草案给出 `if/then`；定义 `workdirScope.root` 相对基准与归一化拒绝规则；`configVersion`/`modelRef` 给格式或正则；逐实体补 ID 前缀正则；补 Checkpoint 各 gateStatus 下 reasonCode 取值规则。

#### H7. 规则层 / 单测语言栈悬空（Node 还是 Go），影响 PR1 选型与门禁口径

- **位置**：WP-2 产出（行 169）、WP-3（行 178）；§10.2 PR1。
- **问题**：WP-2 写「对应 Node（或 Go，按后续 PR 分工）单测」，但 P0 规则层落点未钉死：既有纯函数纪律在 `web/`（TS/Node，`pnpm test`），Go 纯函数按 §10.2 PR2 才随 Runtime 落地。
- **为何无法执行**：工程师无法决定规则层代码放 `web/src/runtime/`（TS）还是 `runtime-go/`（Go），对应门禁（`pnpm test` vs Go test）与目录归属都悬而未决。
- **精确修复**：明确 P0 规则层为 TS/Node 纯函数（对齐既有 web 纯函数 + 结构测试纪律），Go 侧等价物随 PR2 Runtime 生命周期落地；WP-2/WP-3 产出与 PR1 范围按此改写。

### Medium（表述/口径瑕疵，不阻断主路径但需收口）

#### M1. Evidence `eventIds` 默认值与非空 invariant 表述冲突

- **位置**：§5.6 表（行 540）；不变量行 552。
- **问题**：`eventIds` 默认列 `[]`，同表规则又写「至少一条合法事件，空数组拒绝」；`sources` 空数组是否合法未说明。
- **修复**：默认值列改为「必填、无默认（合法 Evidence ≥1）」；注明空 `eventIds` 为非法 fixture；明确 `sources` 允许为空（无网页来源）还是同样非空。

#### M2. §6.1 覆盖自查表漏列 FT-E03、FT-D07、FT-D08

- **位置**：§6.1（行 876–893）。
- **问题**：自查表未含 FT-A13（空载荷）、FT-C07（秘密进载荷）、FT-C08（自由文本进命令上下文）、FT-D07（能力不匹配）、FT-D08（阻塞态退出）、FT-E03（非 HTTP(S) 来源）；「证据断链 / URL 校验」行也未列 E03。
- **修复**：自查表补入上述用例编号，使覆盖矩阵与 §6 清单一一闭合。

#### M3. 「不推 origin」与「助手发起 PR」流程字面冲突

- **位置**：§10.2 行 1006、§10.3 行 1015。
- **问题**：PR 流程要求助手推特性分支到 origin 后由 owner 审查合并；「不推 origin」字面理解为禁止推送分支，与括号内「助手发起 PR，owner 审查后合并」矛盾。
- **修复**：改为「不直推 `main`、不自 merge；特性分支可推 origin 供发起 PR，合并权归 owner」；明确禁止项是直推主干与私合，而非分支推送。

#### M4. 新顶层目录未回写 AGENTS.md §2 仓库结构表

- **位置**：§3（行 110–119）；AGENTS.md §2。
- **问题**：`contracts/`、`fixtures/`、`runtime-go/`、`desktop-shell/` 为新增顶层角色目录，AGENTS.md §2 目录地图未登记；方案虽注明「命名与分层在契约 PR 最终冻结」，但未提示该回写动作。
- **修复**：在 WP-1/PR1 产出中补一条「同步更新 AGENTS.md §2 目录地图与职责边界」。

#### M5. `profileHash` 规范归一化口径未定义

- **位置**：§5.3 行 458、461。
- **问题**：仅写「规范归一化画像的 sha256」，未列参与哈希的字段集、字段顺序、序列化/空白/键排序规则；画像任何字段变更即换哈希的可判定性依赖该口径。
- **修复**：补归一化规则（参与字段白名单、键序、JSON 序列化形式、不含 `profileHash`/`createdAt`/`revision` 自身），并在 fixture 示例中给出可复算口径。

#### M6. Capability 报告命名不统一

- **位置**：§5.2 行 392/398 `CapabilityReport`；§5.9 标题 `Capability` 行 689。
- **修复**：统一类型名（建议 `CapabilityReport`），字段表标题与端口签名对齐。

#### M7. Audit 标识字段 `eventId` 与 envelope `id` 命名口径未统一

- **位置**：§5.9 行 730；envelope 行 311。
- **修复**：注明 Audit 标识字段即 envelope `id`（命名 `eventId` 仅为语义别名），或在 envelope 允许别名映射；同步 Schema 转写。

#### M8. `workdirScope.root` 相对路径基准未定义（与 H6 关联，单列跟踪）

- **位置**：§5.3 行 453。
- **修复**：明确 root 相对哪个受控父目录、归一化后越界即拒；示例相对串与 §5.3「绝对路径/`..`/符号链接越界拒绝」规则打通。

### Low（细节完善项）

#### L1. `modelRef` / `configVersion` 格式未约束

- **位置**：§5.3 行 447、457。
- **问题**：`modelRef` 为开放串（`adapter-defined`/`default`/Adapter 注册标识），`configVersion` 示例 `cfg/v1`，均无 pattern/闭集规则。
- **修复**：给格式正则或注明「Adapter 注册标识白名单，P0 不绑定具体线上模型名」；`configVersion` 版本格式对齐 §5.1.1 `<port>/<major>` 或单列规则。

#### L2. envelope ID 正则与 §5.1.2 前缀表未逐实体对齐

- **位置**：§5.1.2 行 279；envelope 行 315。
- **修复**：在各实体 Schema 示例中锁逐实体前缀正则（`evid_/ckpt_/draft_/audit_`），与 §5.1.2 前缀表一一对应。

---

## 5. 审核范围外 / 未决项（不构成本轮 finding）

- 真实 CLI/账号/桌面实机/GPU 可达性、E2EE 密钥机制、IPC 选型、PTY 回收时序、WebView 浏览器 API 兼容面：方案已正确列入 §11 待验清单与 L3+ 层级，本轮不判可行性。
- 既有 TD-030/031/032/033 等技术债：方案按「行为不确定面隔离、不外推」处理，未固化可疑行为，口径合规。
- ADR-014～019 尚 Proposed：方案未把设计预案写成已实施，未改旧 ADR 原文，符合 §1.3 停机条件与 ADR 复评纪律。
- 四份调研的外部一手 URL 与访问日期由调研文档自身承载；本轮抽查其结论与 P0 §7.2 转述一致，未重新联网核验官方页面。

## 6. 结论概览

- Blocker 3 项（B1 端口 DTO 未定义、B2 RunEvent 跨文档契约不一致、B3 既有溯源字段未对齐）；High 7 项（H1 envelope 组合、H2 同步侧实体缺表、H3 测试不可判定、H4 错误码不闭合、H5 Fake Runtime PR 落点、H6 子结构/格式缺口、H7 语言栈悬空）；Medium 8 项；Low 2 项。
- 安全禁区（凭据不下发、路径/命令/环境变量隔离、人审闸门、证据分层、无登录探测）在方案口径上合规；主要问题集中在契约字段未闭合、部分测试断言不可判定、PR 边界与规则层选型悬空。
- 按验收标准，存在缺契约与不可判定测试，本方案需修订后复审。

VERDICT: REWORK
