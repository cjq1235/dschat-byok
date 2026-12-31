# 桌面学习工作台 R2 · P0 契约/测试/可执行性独立复审报告（R3 · 最终轮）

## 0. 审核元信息与边界声明

| 项 | 内容 |
|---|---|
| 被审文档 | `docs/2026-12-31-desktop-learning-workbench-p0-execution-plan.md`（2050 行，下称「P0 方案」） |
| 上一轮报告 | `...-r2-p0-executability-review-r2.md`（结论 REWORK：Major N1/N2、Medium N3、Low N4–N7） |
| 本轮任务 | 独立复审 R2 N1–N7 返工闭环；重读最新 P0 / master / decisions / 调研；脚本核 130 FT 需求反查、47 码、15 JSON；重走主链与两条异常链；确认中等工程师无口头补充即可开工闭环；总计划交叉链接一致性 |
| 交叉依据 | `docs/2026-12-31-desktop-learning-workbench-master-plan.md` §14.2；`docs/decisions.md` ADR-014～024；`docs/research/desktop-learning-workbench/` 六份调研 |
| 审核身份 | 独立 P0 审核者，未参与本轮撰写；只读审核：未改被审文档、未写产品/探针/Schema 实体代码、未登录、未读凭据、未运行第三方仓库、未做 git 写操作。本报告为唯一新增文件 |
| 验收标准 | 未参与讨论的中等工程师按文档即可无歧义独立开工并闭环；任何 Blocker/Major/影响开工的 Medium 未关闭即 REWORK；Low 非阻断可列；独立审核不等于 owner 批准 |
| 审核日期 | 2026-12-31（UTC+8） |

---

## 1. 脚本复核结果（本轮实测，非沿用旧计数）

| 核验项 | 方法 | 结果 |
|---|---|---|
| JSON 代码块解析 | 提取全部 ```json 块内存 `json.loads` | **15 块全部合法**，无语法错误 |
| FT 总数与分组 | 扫描 §9.3 矩阵 | **130 条**：A17 / B7 / C11 / D16 / E13 / F14 / G17 / H12 / I14 / J9，与 §9.6 计数一致；编号连续无断号 / 重号 |
| 错误码闭集 | 扫描 §5.9.3 表 | **47 个**，无重复；分组 6+7+8+7+10+5+4=47，与 §9.6 一致 |
| 码 → FT 正向 | 闭集表 FT 列反查矩阵 | 闭集表引用的 FT **全部存在于矩阵**；矩阵引用的 Error 码**全部在闭集内**（`OWNER_BLOCKED/UNASSIGNED` 为状态名，Cancel/本地原因码已剔除，未混入闭集） |
| FT → 需求反向 | 解析 §12.1 矩阵（含 `～`/`~` 区间展开），与矩阵 130 条差集 | **差集为空：130 条 FT 全部可反查到需求行**，无孤立 FT |
| FT 行完整性 | 逐行检查场景 / 期望 / 证据列 | 130 行无空期望、无二选一表述；证据层级仅 `l1` / `l2` / `l1/l2`，无 L3+ 伪标注 |
| 基线 | `git rev-parse HEAD` | `16a5036c5c5b3fc1d148ab1a61fb8ffcafa8357b`，与文档基线一致；未做任何写操作 |

---

## 2. R2 finding 逐条核销

### 2.1 Major / Medium 返工项

| R2 编号 | 原问题 | 本轮核验（行号为 P0 现状） | 状态 |
|---|---|---|---|
| **N1** | 39 条 FT 未挂 §12.1 需求行，反向 trace 断链 | A 组契约校验挂 **ARCH-01** 行（行 1967：`FT-A01～A17`，证据 `web/test/runtime/`）；D 组仲裁挂 **ROLE-01** 行（行 1957：D03–D16 全列）；F 组同步挂 **ACCT-01** 行（行 1958：F01–F14 全列）。脚本差集为空，§12.2(4) 与 §10.2 闭合条件可机械满足 | **CLOSED** |
| **N2** | `timeouts.dependsOnMs` 未在 DTO/示例声明，缺默认值 | 示例含 `"dependsOnMs": 120000`（行 475）；DTO 字段表补 `dependsOnMs: integer ≥0`，P0 默认 `120000`（2 分钟），有效等待取 `min(dependsOnMs, totalMs 剩余预算)`（行 497）；规则 §6.1.2（行 1314）、闭集表 #33 `DEPENDENCY_TIMEOUT`（行 862）、FT-G05（行 1779：短 fake 覆写触发超时 + 断言默认 120000 与 min 预算）四处口径一致 | **CLOSED** |
| **N3** | 节点七项能力位与账号九项 `requiredCapabilities` 派发裁决口径歧义 | 两道检查独立拆分（行 1386–1387）：① 账号/Adapter 九项位走 §5.9.4 三源交集 → `CAPABILITY_UNSUPPORTED`；② 节点七项基础设施位由 Task `requiredNodeCapabilities` 对节点 `capabilities`（节点声明 ∩ 节点探针 `supported===true`，unknown/false 拒绝）→ `NODE_CAPABILITY_MISMATCH`，节点位不与账号允许位交集。Task 表新增 `requiredNodeCapabilities`（行 1132，七项闭集）；ExecutionNode.capabilities 说明（行 964）不再做账号三源交集；FT-H10（行 1806）与账号位边界分离；限额表（行 280）分列 9 项 / 7 项 | **CLOSED** |

### 2.2 Low 返工项

| R2 编号 | 原问题 | 本轮核验 | 状态 |
|---|---|---|---|
| **N4** | `RunInput.taskRef` 类型笔误「`task_` \| null」 | 行 459：`string \| null`，非空须匹配 `^task_[0-9A-Za-z]{8,}$`，普通单 run 为 `null`，与其余句柄口径一致 | **CLOSED** |
| **N5** | 测试脚本 glob 不递归，PR3 `integration/` 用例漏跑 | 行 161–162：`test` 与 `test:runtime` 均改为 `test/runtime/**/*.test.ts`；行 166 注明递归拾取含 `web/test/runtime/integration/` 子目录，两脚本口径一致 | **CLOSED** |
| **N6** | 闭集表 #27 `SEQ_CONFLICT` 未回填 FT-A08 | 行 856：`FT-F07、FT-A08`，双向对称 | **CLOSED** |
| **N7** | NODE-01 未挂关联 ADR-020 的说明 | 行 211 口径说明：ADR-020 经 ORCH-01/ROLE-01 间接支撑 NODE-01 派发与路由裁决，NODE-01 主责 ADR-023，020 不作主责重复登记；§12.1 NODE-01 行主挂 023，与说明一致 | **CLOSED** |

---

## 3. 逐步走查记录（本轮重走）

### 3.1 主链（§9.4，FT-G01 / FT-J01/J02/J04）

1. 环境：Fake Runtime / Fake Node / Fake Adapter 启动，无真实出站。
2. 编排：`Track` 两 `Task`（reader → executor）；依赖满足后派发；路由裁决匹配预授权承接；租约 `leased` → `running`。
3. 证据：事件回流 → `Evidence`（text/view，webSources 完整 URL）→ `LearningCheckpoint` `passed` + `teachable`。
4. 成卡：显式草稿门禁全过 → `admitted`；AI 草稿进收件箱；批量整批提交。
5. 产物：`work/desktop-runtime/l2/walkthrough/`（track.json / events.jsonl / evidence.json / checkpoint.json / admissions.json / inbox-batch.json / 审计日志）。
6. 判据：两任务终态 `completed`；显式卡 `admitted`；AI 卡先 `pending` 后批量 `admitted`；无秘密入载荷；trace 双向可溯。
7. 结论：每步字段、状态、命令、判据、产物、回滚闭合，无需口头补充。

### 3.2 异常链 1：备份失败阻断（§9.5，FT-I01/I03/I04）

- 注入：A2 本地不可逆动作前 Fake Backup 捕获失败（写失败 / 哈希不符）。
- 期望：`BACKUP_FAILED`；动作阻断；目标保持原状；不继续破坏性步骤；`backup_capture` 审计 `failed`；备份重试达 `recorded` 后动作才放行。
- 产物：`work/desktop-runtime/l2/chain-backup/`（backup-records.json / policy-decision.json / 审计日志）。
- 结论：备份九态迁移、双轨配额（外部 20 GiB/30 天、检查点 10 GiB/20 个/30 天）、差集保护、恢复冲突分类均可按闭集落测。

### 3.3 异常链 2：节点掉线 + 备胎 / 幂等（§9.5，FT-H05/H07/H08、FT-D12/D13）

- 注入：在途任务节点掉线，租约心跳丢失。
- 期望：`LEASE_EXPIRED`，租约 `expired`；可重派类（`idempotent_read / build_test`）复用幂等键新租约、`requeued`、结果去重；不可重派类（`non_idempotent_write / deploy / paid / public_net`）租约 `hold`、任务 `held`、`TASK_NOT_RECLAIMABLE`，人工介入；备胎按 §6.2 四环 `same_role_alt → declared_cheap_api → local → skip` 留痕切换，未授权不切。
- 产物：`work/desktop-runtime/l2/chain-node/`（leases.json / fallbacks.json / node-events.json / 审计日志）。
- 结论：可重派 / 不可重派分流、幂等键、孤儿巡检、重启合盖口径均有合法状态落点；节点七项位与账号九项位检查在 §6.3.1 分列，失败码边界清晰。

### 3.4 边界抽查

| 抽查项 | 结论 |
|---|---|
| 缺依赖 / 环 / 规格非法 | FT-G02/G03/G04/G05/G07/G08/G09 与码一一对应；`dependsOnMs` 超时已有固定默认与预算 min 口径 |
| 限流 / 备胎穷尽 | §7.3 E-04/E-05 处置固定，不回退未授权通道 |
| 合盖 / 重启 / 孤儿 | A11/H11 `RUN_PROCESS_LOST`、H05 `LEASE_EXPIRED`、§6.3.1 孤儿回收；不自动续接 |
| 磁盘 / 配额不足 | I04 `BACKUP_QUOTA_EXHAUSTED`，不删在用副本 |
| 恢复覆盖 | I06 `RESTORE_CONFLICT`，差集保护 I05；不静默覆盖 |
| 坏卡 / 重复卡 | B02 `EVIDENCE_BROKEN+GATE_DENIED`；E10/J03 查重与来源真伪 |
| owner 首回合 / 重连 | D04 `OWNER_UNASSIGNED`；D08 `OWNER_CONFLICT` 拒绝切换状态不变 |

---

## 4. 跨文档一致性核对

### 4.1 decisions.md ADR-020–024

P0 §4.2 标题与 decisions.md 行 596/640/680/719/757 实际主题逐条一致：020 DAG+角色路由；021 备份+不可撤销替身；022 双轨卡；023 Windows+395+Mac 预留；024 vLLM A/B/C。ADR 状态均 Proposed，规则预案落稿前不进主路径（行 61/209）。ADR-016 能力三源交集、OWNER_CONFLICT 不转阻塞态、`CAPABILITY_UNSUPPORTED` 口径与 §5.4/§5.9.4 一致。

### 4.2 master plan §14.2

- 14 个需求 ID ↔ ADR ↔ 实体 ↔ 关键码映射与 P0 §12.1 方向一致（NODE=023、AUTO=021+020、BAK=021、LOCAL=019+023、VLLM=019+024、ORCH=020、GOOG=015+020、ARCH=014+023 等）。
- master 表头已注明「FT 编号与错误码以 P0 §12.1 trace 矩阵为权威；下表为总计划口径索引，不复制冲突字段」，故 master 矩阵只列关键 FT 不构成与 P0 的冲突；本轮核对未发现需求↔ADR 错位。
- **结论**：总计划交叉链接与 P0 一致，无断链；master 仍处修订期，其后续定稿不影响本轮 P0 可执行性判定。

### 4.3 调研口径

备份状态机（调研行 113/283）、配额（行 364–365）、本地模型 8 GiB（行 459/484）、role/deviceKind（行 78–79/187–188）、节点七项能力位（行 190/423）与 P0 现状一致；竞品 CodePilot BSL 1.1 仅对标不复制源码，P0 无源码搬运。

---

## 5. 本轮新发现问题

### 5.1 Medium（影响开工，阻断 PASS）

#### M1 同步实体 `entityKind` 闭集未冻结：成员不全、三行规则留空、既有实体归属未列清

- **位置**：
  - §5.11.1 Tombstone `entityKind`（行 1209）：`FlashCard / Workspace / Checkpoint / Draft / InboxItem 等闭集`；
  - §5.11.2 `SyncRevision.entityKind`（行 1230）：`实体类型闭集（FlashCard 等）`；
  - §5.11.2 `OfflineQueueItem.entityKind`（行 1242）：规则列**为空**；
  - §5.11.2 `SyncEnvelope.entityKind`（行 1256）：规则列**为空**。
- **现状问题**：
  1. 写「等」却标注闭集，成员未列全；P0 PR1 需逐实体落 Schema 与 `enum` 校验（§8.2 步骤 2），工程师无法冻结合法 / 非法 fixture 清单。
  2. 既有基线实体 `CardGroup` / `LearningWorkspace` / `LearningQa` / `LearningImportBatch`（repo-baseline 行 61/289）是否入同步墓碑 / 队列 / 信封白名单，文档未说明；新实体 `Evidence` / `LearningCheckpoint` / `CardDraft` / `CardInboxItem` 中哪些可同步也未逐一对应。
  3. 命名不一致：清单写 `Workspace`，既有实体名为 `LearningWorkspace`；清单写 `Draft` / `Checkpoint` / `InboxItem`，未对齐契约实体 `CardDraft` / `LearningCheckpoint` / `CardInboxItem`。
  4. 离线队列项与信封的 `entityKind` 未注明与 Tombstone 同一闭集，三行规则留空。
- **为什么影响开工**：PR1 冻结同步 Schema 时，`entityKind` 的 `enum` 成员、既有实体是否排除、命名口径均需口头补充；FT-F08（活动墓碑唯一性）、FT-F13/F14（restore 实体匹配）的合法 / 非法 fixture 无法据此判定闭集外拒绝。
- **精确修复**：
  1. 在 §5.11.1 冻结完整 `entityKind` 枚举成员清单（对齐契约实体名），明确既有 `CardGroup/LearningWorkspace/LearningQa/LearningImportBatch` 是否在 P0 同步白名单；若不在，注明「本地专属、不入墓碑/队列/信封」；
  2. §5.11.2 三处 `entityKind` 规则列补齐「同 §5.11.1 闭集，闭集外 `CONTRACT_ENUM_UNKNOWN` 拒绝」；
  3. 统一实体名（`LearningWorkspace` / `CardDraft` / `LearningCheckpoint` / `CardInboxItem` 或明确简称映射），消除 `Workspace/Draft/Checkpoint/InboxItem` 与契约实体名的歧义；
  4. FT-F08/F13/F14 fixture 按冻结后的枚举落合法样本与闭集外非法样本。

### 5.2 Low（非阻断，记录待修）

#### L1 交叉引用悬空：§5.11.1 引用「§5.11.4」，实际小节仅到 §5.11.3

- **位置**：行 1211（Tombstone `versionVector` 规则「删除时因果向量（§5.11.4）」）。
- **现状**：向量并集 / 比较 / 裁决规则实际位于 §5.11.3（行 1268–1274），无 §5.11.4。
- **修复**：引用改为 §5.11.3，或把向量规则独立成 §5.11.4。

#### L2 闭集表 FT 列对称性补全（码均在闭集内，非闭合违规）

- **位置**：
  - 行 838 #9 `RUN_PROCESS_LOST`：FT 列 `FT-A11、FT-H11、FT-G15`，未列 **FT-D15**（行 1731：重启后 owner 未持久化，在途 run 标丢失阻塞，归该码）；
  - 行 847 #18 `OWNER_CONFLICT`：FT 列仅 `FT-D08`，未列 **FT-D07**（行 1723：切换前置在途未排空，按 §5.4 行 544 归 `OWNER_CONFLICT`）与 **FT-D11**（行 1727：单 owner 并行冲突）。
- **说明**：对应码均已在闭集、矩阵未引用表外码，不违反 §12.2(3)；仅闭集表反向追溯对称性不足。
- **修复**：#9 补 FT-D15；#18 补 FT-D07、FT-D11。

#### L3 附录 B 未登记 R2 可执行性 N1–N7 闭环映射

- **位置**：附录 B（行 1999 起）；现有 R2 行仅「R2 架构 N1–N8」。
- **现状**：R2 可执行性 N1–N7 已全部闭环（见 §2），但附录 B 历史审核 finding 映射未补对应行；§10.2 要求「历史审核 finding 有效映射保留（附录 B）」。
- **修复**：补一行 R2 可执行性 N1–N7 映射，列出对应章节 / FT / 闭环状态。

#### L4 PR2 步骤 3 节点规则未点名七项基础设施位比对

- **位置**：§8.3 行 1585：「节点：配对状态机、租约冲突 / 过期、可重派性分类、掉线重连校验、孤儿回收判定」。
- **现状**：节点七项 `requiredNodeCapabilities` 比对规则已在 §6.3.1（行 1387）与 FT-H10 冻结，但 PR2 步骤文字未列出该规则项；按 §8 工作项反查时易漏实现。
- **修复**：步骤 3 补入「节点七项基础设施位比对（`requiredNodeCapabilities` vs 节点 `capabilities`，不匹配归 `NODE_CAPABILITY_MISMATCH`）」。

---

## 6. 已通过项（无阻断）

- **PR 切片**：PR1 契约 / DTO / Schema / fixtures / 码纯函数 → PR2 规则纯函数 → PR3 Fake 集成探针；单向依赖，每片路径、输入、输出、步骤、DoD、回退齐备；回退为纯新增域删除，既有链路无行为变化（§8.2–8.4、§10.4）。
- **端口契约**：`AgentRuntimePort` 七方法与 DTO 字段表齐备；`(runId, seq)` 唯一、乱序缓冲、缺口不补造、背压上限、续读 `afterSeq` 语义明确。
- **安全边界**：秘密字段名清单 + 形态正则；URL 分级（证据完整 URL / 审计降 origin）；凭据不进载荷 / 审计 / fixture / 日志 / 同步包；规则层零 DOM/网络/存储 import 结构测试；P0 不登录、不读凭据、不跑第三方代码、无 git 写操作。
- **双轨准入**：`user_explicit` 门禁全过确定性准入；`ai_discovered` 一律进收件箱；批量整批原子、崩溃重启幂等、`rejected` 键不复用；旧链策略不外推。
- **同步纯函数边界**：向量并集缺项按 0、严格支配 / 等值 / 分叉裁决；活动墓碑唯一性与显式 restore；队列五态；账号元数据打包前剥离；空向量不入队 / 信封；P0 不启用同步、不选服务 / 密钥 / 传输（除 M1 所列 `entityKind` 闭集外，其余规则闭合）。
- **异常决策表**：§7.3 各异常固定触发条件 → 错误码 → 安全状态 → 重试 / 回滚 → 审计事件，无「视情况」分支；L3/L4/L5 真机 / 账号 / GPU 单列 §11，未伪造成已验证结论。
- **fork 纪律**：特性分支从稳定上游 main 切；只推 fork `ki0p-ec/dschat-byok`；向上游 `cjq1235/dschat-byok` main 发 PR；不直推 origin、不直推 main、不自行 merge（§10.3）。
- **非目标**：不写 Tauri/Go Runtime/真实 Adapter/真实 OAuth；不触网、不读凭据；不迁 DB v12、不双写、不动 ZIP v5；不建第二 SRS；不启用同步；不拉模型 / 不推理；Mac 不验收（§1.4）。

---

## 7. 结论

R2 的 Major N1/N2、Medium N3、Low N4–N7 全部闭环，脚本复核 130 FT 反向 trace 差集为空、47 码双向闭合、15 JSON 合法，主链与两条异常链走查无口头补充缺口，master / ADR / 调研口径一致。

本轮新发现 1 项 Medium（M1：同步 `entityKind` 闭集成员未冻结、三行规则留空、既有实体归属与命名未列清），使 PR1 同步 Schema 无法无猜测冻结枚举；另有 L1–L4 四项 Low 非阻断。按验收标准，存在影响开工的 Medium 未关闭，本轮不具备全闭环条件。

VERDICT: REWORK
