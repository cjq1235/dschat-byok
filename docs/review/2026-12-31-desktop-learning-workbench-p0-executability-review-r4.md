# 桌面学习工作台 P0 执行方案 · 独立可执行性最终聚焦复核报告（R4）

## 0. 复审元信息与边界声明

| 项 | 内容 |
|---|---|
| 复审对象 | `docs/2026-12-31-desktop-learning-workbench-p0-execution-plan.md`（1394 行，下称「P0 方案」） |
| 对照文档 | `docs/2026-12-31-desktop-learning-workbench-master-plan.md`；`docs/decisions.md` ADR-014～019（均 Proposed）；`docs/research/desktop-learning-workbench/` 四份调研；`AGENTS.md`；R3 可执行性报告（`...-p0-executability-review-r3.md`）；R3 架构安全报告（`...-architecture-security-review-r3.md`） |
| 复审身份 | 独立 P0 契约/测试/可执行性审核者，未参与编制；只读复审：不改被审文档、不写产品/探针/Schema 实体代码、不登录、不读凭据、不运行第三方仓库代码、不做 git 写操作。本报告是本轮唯一写入文件 |
| 复审标准 | 「中等工程师按文档即可施工且无需猜测」；本轮 Medium 及以上导致工程师猜测即 REWORK，Low 非阻断可列；独立审核不等于 owner 批准 |
| 核验方式 | 通读当前 P0；内存重新解析全部 12 个 ```json 代码块（`json.loads`）；脚本核验用例计数、§6.1 自查表双向闭合、28 错误码闭集与矩阵引用；活动墓碑/restore/空向量规则跨 P0/master/ADR/调研四处对齐核对 |
| 复审日期 | 2026-12-31（UTC+8） |

> 独立审核不等于 owner 批准；ADR-014～019 全部 Proposed，实现须 owner 批准后进入主路径，本轮合规。

---

## 1. 覆盖矩阵

| 复核域 | 覆盖章节 / 用例 | 结论 |
|---|---|---|
| R3 可执行性 M1（OWNER_CONFLICT 状态处置） | P0 §5.4 规则 3 与映射表；FT-D03/D04；master §8.2.1；ADR-016 | CLOSED |
| R3 可执行性 L1–L6 | §6.1 自查表；§5.1.2 锚点；master `lineage`；附录 B.2 L5；§11.5；§5.1.3 上限表 | CLOSED |
| R3 架构 M1（restore 活动墓碑有效性匹配） | P0 §5.11 墓碑规则、`Tombstone`/`OfflineQueueItem`/`SyncEnvelope` 字段表；FT-F14；master §10.5；安全设计 §7.5；ADR-018 结论 7 | CLOSED（残留 L1 枚举完整性） |
| R3 架构 L1–L4 | 附录 B.2 L5；附录 B.2 L4；§11.5；空向量约束与 FT-F13 | CLOSED |
| 契约闭合 | 28 错误码、78 用例、12 JSON 块、九项能力、状态/码分离、人审闸门、fork 纪律 | 通过 |
| 跨文档一致性 | master §6.5/§8.2.1/§10.4/§10.5/§10.7；ADR-016/018；安全设计 §7.4/§7.5/§7.7 | 对齐；残留 L1 一处枚举分支 |

---

## 2. R3 可执行性 Finding 逐条闭环状态

状态定义：**CLOSED**（已闭环且本轮复核通过）；**PARTIAL**（主问题闭环，残留小口径见 L 项）；**OPEN**（未闭环）。

| R3 编号 | 问题 | 状态 | 本轮核验证据（P0 行号 / 跨文档位置） | 残留 |
|---|---|---|---|---|
| M1 | `OWNER_CONFLICT` 状态处置跨文档矛盾：master 写「转 `OWNER_BLOCKED`」，P0/ADR 为「拒绝切换、状态不变」 | **CLOSED** | P0 行 572（切换前置不满足 → 拒绝切换，码 `OWNER_CONFLICT`）；行 580 映射表行：拒绝切换、当前状态不变、不转 `OWNER_BLOCKED`；FT-D03 行 1044「状态不变」、FT-D04 行 1045；master 行 412 已改为「拒绝本次切换、当前 owner/state 保持不变，不进入 `OWNER_BLOCKED`」，master 行 433/691/794 同步；ADR-016 `decisions.md` 行 419/441 同步。四处口径一致 | 注记残留见 L3 |
| L1 | 自查表漏列 FT-D02 / FT-E08 / FT-E10 追溯映射 | **CLOSED** | 自查表行 1112 已列 D02（合法显式迁移）；行 1119 已列 E08（manual 零 AI 调用）/E10（失败路径零写入）；脚本核验 78 条用例无缺列、无矩阵外用例 | 无 |
| L2 | 锚点规则行把学习域 `qaRecordId` 标为可选，与 Runtime anchor Schema 必填不一致 | **CLOSED** | 行 286 已区分：Runtime 学习锚点（RunEvent anchor）`qaRecordId` 必填；复用 `CardSourceRef` 的实体（CardDraft 等）仍可选；与 Schema 行 365、注记行 372 一致 | 无 |
| L3 | `lineage` 字段形态：master 单值 vs P0 数组链 | **CLOSED** | P0 行 735 `lineage: string[]` 旧草稿 ID 链；master 行 303/310 已改为 `string[]` 数组链（不单值 `previousDraftId`），两处基数与字段名一致 | 无 |
| L4 | 附录 B.2 L5 行 FT-F05 用例映射笔误（架构 L1 同源） | **CLOSED** | 附录行 1367 已改为「FT-F06 不可变只追加；FT-F04 向量分叉人工；FT-F05 调度字段本机优先」，与矩阵行 1084/1085/1086 一致 | 无 |
| L5 | §11.5 状态注记停留在 R2/R3 时点 | **CLOSED** | 标题行 1292 改为「跨文档对齐口径」，行 1294 不再标「待 R3 复核」；条目 20–23 均为已落地口径 | 注记残留见 L4 |
| L6 | 上限表压缩表述（`envAllowList/requiredCapabilities/能力位 各 16/9 项`） | **CLOSED** | 行 307–310 已拆为三行：`envAllowList` 16 项、`requiredCapabilities` 9 项、`capabilities`（能力位布尔集合）9 项，基数与字段一一对应 | 无 |

---

## 3. R3 架构安全 Finding 逐条闭环状态

| 架构编号 | 问题 | 状态 | 本轮核验证据 | 残留 |
|---|---|---|---|---|
| M1 | restore 路径未校验「参照墓碑是否为当前活动墓碑」，旧 `restoreOf` 可绕过更新删除复活实体 | **CLOSED** | 活动墓碑唯一性：行 921 每 `(entityKind, entityId)` 至多一个当前活动墓碑；再次删除：新建 `tombstoneId`、`generation` +1、旧墓碑 `supersededBy` 指向新墓碑转非活动（行 922）；`Tombstone.active` 布尔 + `supersededBy` 字段（行 948–949）；`restoreOf` 必须等于当前活动墓碑 `tombstoneId`，恢复向量严格支配的是当前活动墓碑（行 923、925、957、968）；非法 restore 统一码 `RESTORE_INVALID`：查无/不匹配/已取代/已清理/非活动一律拒绝，保持删除态、转冲突人工 + 审计，绝不复活（行 926）；物理清理后不可恢复、重入须新建实体 ID（行 927）；FT-F14（行 1094）覆盖普通后继 update 不解墓碑、合法 restore、分叉 update 墓碑优先、旧墓碑被取代/查无/已清理三类非法样本；master 行 316/561/564、安全设计行 185/340/342/343、ADR-018 结论 7（`decisions.md` 行 513）四处对齐 | 向量未支配分支枚举见 L1 |
| L1 | 附录 B.2 L5 FT-F05 笔误 | **CLOSED** | 同可执行性 L4（行 1367） | 无 |
| L2 | 附录 B.2 L4 GPU 措辞未带「候选优先方向」限定 | **CLOSED** | 附录行 1366 已改为「候选优先方向（非既定默认）」；正文行 1152、决策 K 行 1394 同口径；无既定可行路径表述 | 无 |
| L3 | §11.5 状态注记停留 R2 时点 | **CLOSED** | 同可执行性 L5（行 1292–1299） | 无 |
| L4 | 空向量语义在「本地草稿态」与「跨端比较」两处表述需对齐 | **CLOSED** | 行 930：空向量 `{}` 只允许本地草稿态，不得进入离线队列或同步信封，出队/打包前为空即拒绝，码 `CONTRACT_FIELD_MISSING`；`SyncRevision.versionVector` 默认 `{}` 标注仅本地草稿态（行 938）；`Tombstone.versionVector` 本地草稿态外不得为空（行 944）；队列项/信封向量入队前必须非空（行 959、970）；FT-F13（行 1093）含空向量尝试入队/入信封样本并断言拒绝；master 行 567、安全设计行 520、ADR-018 结论 7 同口径 | 无 |

---

## 4. Schema / JSON 内存解析结果

### 4.1 语法与结构解析

- 方案内 12 个 ```json 代码块全部 `json.loads` 通过，无语法错误；RunEvent Schema 的 `required`（12 项）全部落在 `properties`，无 required-not-in-props；顶层 `additionalProperties: false`；`extensions` 唯一例外透传。

| # | 实体 | 解析 | 结构核对 |
|---|---|---|---|
| 0 | 公共 `$defs`（common.schema.json） | 合法 | `schemaVersion/extensions/EpochMs/Sha256Hash/Anchor`；Anchor `if/then/else` 条件必填 |
| 1 | RunEvent Schema | 合法 | `required` 全覆盖；`additionalProperties:false`；`extensions` 可选 |
| 2 | ExecutionProfile 示例 | 合法 | 18 键；九项能力键齐全；可选 `accountRef/outputSchemaRef` |
| 3 | ToolOwnership 示例 | 合法 | 10 键；无 `revision`（豁免） |
| 4 | RunEvent 示例 | 合法 | 14 键，与 Schema required 对齐 |
| 5 | Evidence 示例 | 合法 | 11 键；`sourceRefs` 沿用 `messageId/role/excerpt` |
| 6 | LearningCheckpoint 示例 | 合法 | 13 键 |
| 7 | CardDraft 示例 | 合法 | 17 键；`source` 为 `CardSourceRef` 全形；`lineage/sealedAt/idempotencyKey` 在位 |
| 8 | Error 示例 | 合法 | 10 键；`id` 用 `err_` 前缀；无 `reasonCode` 字段 |
| 9 | Cancel 示例 | 合法 | 6 键；`reasonCode` 单值枚举；无 `revision`（豁免） |
| 10 | CapabilityReport 示例 | 合法 | 8 键；九项能力位齐全，每项 `supported/observed` |
| 11 | Audit 示例 | 合法 | 13 键；标识字段 `id` |

### 4.2 枚举 / 闭集一致性脚本核验

- **错误码闭集 28 个**：契约类 6、执行类 7、通道/能力/仲裁类 8、业务类 7（新增 `RESTORE_INVALID`）。脚本核验：28 码在 §6 矩阵均有 ≥1 处引用；矩阵抽出的标识串除环境变量名（`ANTHROPIC_API_KEY/OPENAI_API_KEY/HF_TOKEN`）、状态名（`OWNER_BLOCKED/UNASSIGNED/OFFLINE`）、Cancel 枚举（`USER_REQUEST`）外，无闭集外 Error 码。
- 九项能力闭集（`tools/files/speech/headless/streaming/structuredOutput/mcp/hooks/sessionResume`）在 `AccountRefMetadata.capabilities`、`ExecutionProfile.capabilities/requiredCapabilities`、`CapabilityProbeRequest.expectedCapabilities`、`CapabilityReport.capabilities` 四处一致。
- 状态名 `OWNER_BLOCKED` ≠ 错误码 `OWNER_BLOCKED_ERROR`；`OWNER_CONFLICT` 不进阻塞态；能力失败用 `CAPABILITY_UNSUPPORTED`，不用 `OWNER_BLOCKED_ERROR`。
- CapabilityReport 三态：`supported: true/false/null` + `observed: boolean`；`observed=false ⇒ supported=null`。
- **用例 78 条**：A 17 / B 7 / C 11 / D 16 / E 13 / F 14；§6.1 自查表经区间展开后双向闭合，无缺列、无矩阵外用例。

### 4.3 跨文档规则对齐核对

| 规则 | P0 | master | 安全设计 | ADR-018 | 结论 |
|---|---|---|---|---|---|
| 缺分量按 0 对齐；空向量等价全 0 | 行 912、930 | 行 540、567 | 行 306–321、520 | 结论 6 | 一致 |
| 空向量不入队/信封，为空拒绝 `CONTRACT_FIELD_MISSING` | 行 930、959、970、FT-F13 | 行 567 | 行 520 | — | 一致 |
| 单活动墓碑；再次删除新 `tombstoneId` + `generation` +1 + `supersededBy` | 行 921–922、948–949 | 行 316、561 | 行 185、340 | 结论 7 | 一致 |
| restore 命中当前活动墓碑 + 新幂等键 + 向量支配当前活动墓碑 | 行 923、925、957、968 | 行 564 | 行 342 | 结论 7 | 一致 |
| 非法 restore `RESTORE_INVALID`，保持删除态、转人工审计 | 行 926、FT-F14 | 行 564、709 | 行 343、539 | 结论 7 | 基本一致（残留 L1） |
| 物理清理后不可 restore，重入须新建实体 ID | 行 927、FT-F14 | 行 564、709 | 行 338 | 结论 7 | 一致 |
| 普通 update 即使支配墓碑也不自动复活；分叉墓碑优先 | 行 918、924、928、FT-F14 | 行 563、709 | 行 338、492 | 结论 7 | 一致 |
| 队列五态 `pending/applied/conflict/quarantined/cancelled` | 行 963、FT-F10/F12 | 行 583–584 | 行 362–364 | 结论 8 | 一致 |
| 账号/别名/本地能力位打包前剥离，夹带拒 `CONTRACT_FIELD_UNKNOWN` | 行 975–976、FT-F11 | §10.2 | §7.1/§7.2 | 结论 3 | 一致 |

---

## 5. 专项核验（任务点名项）

| 核验项 | 结论 | 证据 |
|---|---|---|
| `startRun` 的 `RunInput` | 通过 | §5.2.1 行 482–485：`profileHash`（必填）、`checkpointId`（可空）、`promptRef`（必填）、`toolInput`（可空，受控结构体）；签名行 432 |
| 公共 `$defs` 组合 | 通过 | 行 325–329、331–368；无 `createdAt` 基类；实体 `$ref` 标量类型，子结构本地定义 |
| learning anchor 严格 `qaRecordId` | 通过 | Schema 行 365；行 286/372 注记区分 Runtime anchor 与 CardSourceRef 复用实体 |
| 九项账号能力 | 通过 | 行 473、499、521、836 四处闭集一致 |
| 错误码 / 状态分离 | 通过 | 闭集 28 码；映射表行 577–580 唯一口径；`OWNER_CONFLICT` 状态不变 |
| CardDraft `lineage` / `sealedAt` | 通过 | `lineage: string[]` 行 735；`sealedAt` 与状态绑定行 731；sealed 不可回退、改稿新 ID 经 lineage 行 741 |
| Evidence 子集 | 通过 | `content` 仅 `text/view`，`thinking` 剥离（行 633）；`eventIds` 必填 ≥1（行 632） |
| `versionVector` 方向 | 通过 | 行 911–917：以 `current` 对 `incoming` 裁决；严格支配应用、被支配跳过、等值去重、分叉人工；缺项按 0；`revision` 不参与 LWW |
| 四个同步实体字段 | 通过 | `SyncRevision` 行 936–940、`Tombstone` 行 941–953、`OfflineQueueItem` 行 954–963、`SyncEnvelope` 行 964–973；`restoreOf` 仅 `restore` 必填 |
| 固定上限 | 通过 | 深度 32、待序缓冲 1024、离线队列 1024、消息 2MB；长度/数组上限表行 307–310；违例码明确 |
| 78 条测试唯一预期 | 通过 | 计数与闭合见 §4.2；双码用例分层标注（A15/E01/E13）；E06 分码；F14 非法 restore 唯一码 `RESTORE_INVALID` |
| PR1 Fake 落点 | 通过 | §10.2 PR1 行 1240（契约纯函数 + fixtures + Fake Runtime，TS/Node）；WP-3 行 174–187 |
| fork 纪律 | 通过 | 行 1248：origin 只读、fork 可推、PR 到上游 main、不直推 main、不 merge；行 1233 重开分支口径一致 |
| 人审闸门 | 通过 | 所有 Draft `confirmed` 前零正式写（行 82、FT-E05/E07/E13）；`manual` AI 调用为 0（FT-E08）；失败零半套写入（FT-E10） |
| 无登录探测 / 后续真实账号-GPU 分层 | 通过 | §7.1 P-4/P-5 不在 P0 执行（行 1135–1136）；§9.3 真实 CLI/账号/实机/PTY/远程 vLLM/GPU/后台续流/同步端到端列后续层级（行 1219）；无 Fake 顶替真实结论 |
| 同步假合并纯函数边界 | 通过 | §5.11 行 909：纯函数 + 假内存队列，不落真实存储、不接对端；WP-8；批次失败整批回滚（FT-F09） |
| §11.5 挂账项 | 通过 | 条目 20–23 底层已落地；无待复核挂账表述 |

---

## 6. 剩余 Findings（均为 Low，非阻断）

### L1（Low）`RESTORE_INVALID` 枚举与 FT-F14 用例缺「恢复向量未严格支配当前活动墓碑」分支

- **位置**：P0 行 926（非法 restore 枚举：查无 / `entityKind`/`entityId` 不匹配 / 已取代 / 已清理 / 非活动）；FT-F14 行 1094（非法样本：指向被取代旧墓碑 T2、查无、已物理清理）。
- **对照**：master 行 564 与安全设计行 343 均把「恢复后向量未严格支配当前活动墓碑（或与当前活动墓碑分叉）」列入 `RESTORE_INVALID` 情形；P0 行 925 虽把「向量严格支配当前活动墓碑」列为允许前置条件，但 926 拒绝枚举与 F14 fixture 未显式覆盖该失败分支。
- **为什么不构成 Medium**：恢复前置条件已在 925 冻结，闭集内没有其他可承接 restore 失败的错误码，实现者映射到 `RESTORE_INVALID` 不致产生二义性；但枚举与用例应与 master/调研完全对齐，避免转写 Schema/断言时漏一条分支。
- **精确修复**：行 926 枚举补入「恢复向量未严格支配当前活动墓碑（含与活动墓碑分叉）」；FT-F14 补一条向量未支配活动墓碑的非法 fixture，断言 `RESTORE_INVALID`、保持删除态、转人工审计。

### L2（Low）Audit 示例 `outcome=blocked` 搭配 `reasonCode=OWNER_CONFLICT`，与状态不变口径存在表面张力

- **位置**：P0 行 856–859：示例 `eventType=owner_switch`、`outcome=blocked`、`reasonCode=OWNER_CONFLICT`。
- **原因**：按 §5.4 口径，`OWNER_CONFLICT` 拒绝切换、当前 state 不变、不进入 `OWNER_BLOCKED`；示例 `outcome=blocked` 容易被读成机器进入阻塞态。`outcome` 语义若为「请求被拒绝」，`denied` 更贴合；若为机器状态，应注明与状态机无关。
- **精确修复**：示例 `outcome` 改为 `denied`（或在 Audit 字段表注明 `outcome` 为请求结果，不等同 ToolOwnership 状态）；其余示例不动。

### L3（Low）行 580 残留「master 侧口径由 master 作者修正」流程注记

- **位置**：P0 行 580：「master 侧对应口径由 master 作者修正，P0 不改为阻塞态」。
- **原因**：master 行 412/433/691/794 已完成对齐，该过渡性注记已失效，保留易让后续读者误以为 master 仍待改。
- **精确修复**：删除「master 侧对应口径由 master 作者修正」半句，保留状态处置规则即可。

### L4（Low）§11.5-22 残留「master 口径由 master 作者对齐」注记

- **位置**：P0 行 1298：「master-plan 对应口径由 master 作者对齐，本 P0 仅补 Tombstone 本地 `revision` 便于一致」。
- **原因**：master §6.5 Tombstone/SyncRevision 字段已对齐（含本地 `revision`、`versionVector`），过渡注记可移除。
- **精确修复**：改为陈述式对齐结论；不影响契约。

### L5（Low）`Tombstone` 清理态表示与 master 活动态词表存在表示层差异

- **位置**：P0 行 948–949（`active` 布尔 + `supersededBy`，清理后记录移除）；master 行 316（活动态 `active/superseded/cleaned` 三态词表）。
- **原因**：P0 用布尔 + 字段链表达取代态，物理清理后记录不存在；`cleaned` 不是 P0 持久化字段。语义可互通，转写时需知道「清理 = 记录移除，`active=false` 仅用于被取代/待清理留痕期」。
- **精确修复**：在 `Tombstone` 表注记一行：`active=false` 覆盖被取代与已留痕待清理；物理清理后记录从墓碑存储移除，无 `cleaned` 持久化态。

---

## 7. 门禁 / 阶段 / 安全一致性复核

- **文档阶段纪律**：行 3–4、1255 声明无产品代码/无实体 Schema 文件/未登录/未读凭据/未跑第三方代码/无 git 写操作；§9.2 项 6（行 1214）施工边界一致；本轮复核未创建任何实体文件。
- **P0 与后续层级**：L3+ 待验项全部登记 §11；§8.5 明确 L2 仅证明 API 层拒访，不代表 OS sandbox（行 1192）；残余风险已登记。
- **安全禁区**：凭据不进载荷/事件/证据/检查点/草稿/审计/诊断/截图/导出/同步包/队列/fixture（行 1166–1170）；禁区字段名与形态正则行 318；C 组用例覆盖路径/命令/环境/配置根断言。
- **PR 边界**：六档 PR 切分（行 1239–1244）；不叠他人 head、不直推 main、不私合（行 1249）；新目录与既有 `web/src/`、`shell-android/` 隔离（§3）。
- **ADR 状态**：ADR-014～019 全部 Proposed；实现须 owner 批准后进入主路径，本轮合规。

---

## 8. 结论概览

- R3 可执行性 M1 与 L1–L6 全部 CLOSED；R3 架构 M1 与 L1–L4 全部 CLOSED（M1 恢复路径活动墓碑匹配规则已在 P0/master/ADR/调研四处对齐）。
- 12 个 JSON 块语法有效；Schema `required/properties/additionalProperties` 一致；28 错误码闭集与矩阵引用闭合；78 条用例与自查表双向闭合；活动墓碑唯一性、显式 restore 四条件、非法 restore `RESTORE_INVALID`、空向量不入队、队列五态、账号引用剥离等跨文档口径一致。
- 剩余 L1–L5 为非阻断的枚举补全、示例措辞与流程注记清理项，不构成缺契约、不可判定测试或相互矛盾门禁；未发现高危越界、人审被绕过、凭据混用、工具双归属或数据丢失性矛盾。独立审核不等于 owner 批准。

VERDICT: PASS
