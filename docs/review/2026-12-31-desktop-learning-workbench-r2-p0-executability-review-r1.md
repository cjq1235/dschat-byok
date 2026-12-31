# 桌面学习工作台 R2 · P0 契约/测试/可执行性独立审核报告（R1）

## 0. 审核元信息与边界声明

| 项 | 内容 |
|---|---|
| 被审文档 | `docs/2026-12-31-desktop-learning-workbench-p0-execution-plan.md`（1912 行，下称「P0 方案」） |
| 交叉依据 | `docs/decisions.md` ADR-014～019、ADR-020～024（均 Proposed）；`docs/research/desktop-learning-workbench/` 六份调研（repo-baseline / runtime-capabilities / desktop-vllm-capabilities / learning-sync-security-design / codepilot-orchestration-node-benchmark / autonomous-execution-backup-design）；`AGENTS.md` |
| 待补审 | 总计划 `docs/2026-12-31-desktop-learning-workbench-master-plan.md` 正在修订，其交叉链接本轮按任务要求标注「待补审」，不据此给总 PASS |
| 审核身份 | 独立 P0 契约/测试/可执行性审核者，未参与本轮撰写；只读审核：未改被审文档、未写产品/探针/Schema 实体代码、未登录、未读凭据、未运行第三方仓库、未做 git 写操作。本报告为唯一写入文件 |
| 验收标准 | 「未参与讨论的中等工程师按文档即可无歧义独立开工并闭环」；凡需口头补充字段、模块、命令、通过判据、回滚路径，或存在缺契约、不可判定测试、相互矛盾门禁、安全禁区不可执行，即 REWORK；P1+ 仅允许路线级 |
| 方法 | 通读 P0 全文；内存解析全部 ```json 代码块；脚本核对 FT 清单/错误码闭集/trace 双向；逐条 walkthrough 主链与两条异常链并抽查边界用例；对照 decisions.md 与调研闭集/字段/配额口径 |
| 审核日期 | 2026-12-31（UTC+8） |

> 独立审核不等于 owner 批准；ADR-020～024 均为 Proposed，规则预案在 ADR 落稿前不进主路径。

---

## 1. 覆盖矩阵

| 复核域 | 覆盖章节 / 用例 | 脚本/人工结论 |
|---|---|---|
| 基线 commit / PR / 目录 / 设备账号 Fake 替代 / 非目标 | §1.1、§1.2、§1.3、§1.4、§3、§8、§10 | 基线 commit `16a5036` 与当前 HEAD 一致；目录隔离、非目标、Fake 替代口径基本齐备（见 §5） |
| PR1–3 切片路径/依赖/输入输出/DoD/回滚 | §8.2–8.5、§10.4 | 三片单向依赖、DoD 与回退齐备；落点路径与规则归属见 §5 |
| DTO 必填/可选/默认/枚举/ID/schema/权限/迁移 | §5.1–5.12、§5.11 | 多数实体字段表齐备；节点/备份/角色/配额存在闭集与字段缺口（M1–M5） |
| 状态机 / 47 错误码闭集 | §5.4、§5.9.3、§6.1、§7.3 | 闭集 47 码脚本核验全部有 FT 引用；状态映射总体唯一；节点 hold 态缺落点（M5） |
| 命令可执行性 / 拟新增 script | §3.1、§8.5、附录 A | 既有 pnpm 脚本口径与 `test:runtime` 拟改脚本已登记 |
| L1/L2 证据路径/产物/判定；L3+ 单列未做 | §9.2、§9.4、§9.5、§11 | 证据层级与产物文件清单明确；L3+ 单列未伪造 |
| 130 FT 真实清单、每码/每 PR 覆盖、双向 trace | §9.3、§9.6、§12 | 130 条计数脚本闭合；47 码均有 FT；需求↔ADR 链存在 5 处断链（B1） |
| 主链 / 备份失败 / 节点掉线 walkthrough | §9.4、§9.5、§7.3 | 三条链均有场景、期望、产物、判定；详见 §2 |
| 边界抽查：缺依赖/环/限流/备胎尽/合盖重启/磁盘不足/恢复覆盖/坏卡重复卡/owner 首回合重连 | §6.1/6.2/6.3/6.5/6.4/5.4、FT-G/H/I/J/D/E/B 组 | 抽查用例均有对应码与判定；个别闭集映射错位见 m1/m2 |

---

## 2. 逐步走查记录

### 2.1 主链 walkthrough（§9.4，对应 FT-G01 / FT-J01/J02/J04）

1. **环境**：Fake Runtime / Fake Node / Fake Adapter 启动，无真实出站（§9.4-1）。
2. **编排**：`Track` 两 `Task`（reader → executor）；依赖满足后派发；路由裁决匹配预授权承接；租约 `active`（§9.4-2；实体 `Track/Task/NodeLease` 见 §5.10.3/5.10.1）。
3. **证据**：事件回流 → `Evidence`（仅 text/view，webSources 完整 URL）→ `LearningCheckpoint` `passed` + `teachable`（§9.4-3；§5.6/5.7）。
4. **成卡**：显式草稿门禁全过 → `admitted`；AI 草稿进收件箱，批量处置整批提交（§9.4-4；§5.8/6.4）。
5. **产物**：`work/desktop-runtime/l2/walkthrough/`：`track.json`、`events.jsonl`、`evidence.json`、`checkpoint.json`、`admissions.json`、`inbox-batch.json`、审计日志（§9.4-5）。
6. **通过判据**：两任务终态 `completed`；显式卡 `admitted`；AI 卡先 `pending` 后批量 `admitted`；无秘密入载荷；trace 双向可溯（§9.4-6）。
7. **走查结论**：主链输入→步骤→产物→判定闭合；但角色/节点枚举冻结问题（M1/M4）会在落 Schema 时阻塞，见 §3。

### 2.2 异常链 1：备份失败阻断（§9.5，对应 FT-I01/I03/I04）

1. **场景**：A2 本地不可逆动作前，Fake Backup 注入捕获失败（写失败 / 哈希不符）（§9.5 链 1）。
2. **期望**：`BACKUP_FAILED`；动作阻断；目标保持原状；不继续破坏性步骤；`backup_capture` 审计 `failed`；重试达 `recorded` 后才放行（§9.5 链 1；§6.5.1；§7.3 E-09）。
3. **产物**：`work/desktop-runtime/l2/chain-backup/`：`backup-records.json`、`policy-decision.json`、审计日志。
4. **走查结论**：阻断语义与 fail-closed 明确；备份状态枚举与配额字段存在缺口（M2/M3），失败态迁移断言无法按当前实体闭集完整落测。

### 2.3 异常链 2：节点掉线 + 备胎 / 幂等（§9.5，对应 FT-H05/H07/H08、FT-D12/D13）

1. **场景**：在途任务节点掉线；租约心跳丢失（§9.5 链 2）。
2. **期望**：`LEASE_EXPIRED`；可重派类（只读/可重复构建）复用幂等键新租约、结果去重；不可重派类（非幂等写/部署/付费/公网）`TASK_NOT_RECLAIMABLE` hold，人工介入；同角色预授权备胎按 §6.2 留痕切换；未授权不切（§9.5 链 2；§6.3；§7.3 E-06/E-07）。
3. **产物**：`work/desktop-runtime/l2/chain-node/`：`leases.json`、`fallbacks.json`、`node-events.json`、审计日志。
4. **走查结论**：可重派/不可重派分流与幂等键口径明确；但「hold」在 `Task.status` / `NodeLease.status` 枚举中无落点（M5），工程师无法为 hold 状态冻结合法状态机。

### 2.4 边界抽查记录

| 抽查项 | 用例 / 规则 | 结论 |
|---|---|---|
| 缺依赖 | FT-G02 `DEPENDENCY_NOT_FOUND`、FT-G03/G04 `DEPENDENCY_FAILED`、FT-G05 `DEPENDENCY_TIMEOUT` | 码与处置明确；上游非成功态含 partial/timed_out/skipped（§6.1.2） |
| 环 / 自依赖 | FT-G07 `INVALID_DEPENDENCY_SPEC`、FT-G08 `CYCLE_DETECTED`、FT-G09 规格非法 | fail-closed 明确 |
| 限流 | §7.3 E-04、FT-D03 `CHANNEL_UNAVAILABLE` / `AUTH_FORBIDDEN` | 按通道映射；未授权不切 |
| 备胎穷尽 | §7.3 E-05、FT-G16 `ROUTE_MISMATCH` | 转阻塞或 `skipped`；不回退未授权通道 |
| 合盖 / 重启 / 孤儿 | FT-A11/H11 `RUN_PROCESS_LOST`、FT-H05 `LEASE_EXPIRED`、§6.3 孤儿回收 | 不自动续接；人工确认后续接 |
| 磁盘 / 配额不足 | FT-I04 `BACKUP_QUOTA_EXHAUSTED`，不删在用副本 | 处置明确；配额数值字段缺口见 M3 |
| 恢复覆盖 | FT-I06 `RESTORE_CONFLICT`，差集保护 FT-I05 | 不静默覆盖；`overwritePolicy` 三态明确 |
| 坏卡 / 重复卡 | FT-B02 `EVIDENCE_BROKEN+GATE_DENIED`、FT-E10/J03 查重与来源真伪 | 不入复习库；AI 轨留收件箱 |
| owner 首回合 / 重连 | FT-D04 `OWNER_UNASSIGNED`；FT-D08 `OWNER_CONFLICT` 状态不变 | 与 §5.4 映射表一致；不转阻塞态 |

---

## 3. Findings

### 3.1 Blocker

#### B1 需求 ↔ ADR 编号—主题错位：5 条 trace 链断链，P0 §4.2 与 `decisions.md` 实际 ADR-020～024 主题不一致

- **位置**：P0 §4.2（行 201–205）；§12.1 正向矩阵（行 1849、1850、1851、1855、1857、1858、1859）；对照 `docs/decisions.md` 行 596/640/680/719/757。
- **实际 ADR 主题（decisions.md 为准）**：
  - ADR-020 = 学习轨道 DAG 与官方 Runtime 角色路由（行 596）；
  - ADR-021 = 单份滚动物理备份 + 不可撤销安全替身（行 640）；
  - ADR-022 = 显式命令 / AI 发现双轨卡（行 680）；
  - ADR-023 = Windows 主前台 + 395 执行节点 + Mac 预留（行 719）；
  - ADR-024 = vLLM A/B/C 分层实验路径（行 757）。
- **P0 错位对照**：
  | 需求 | P0 §12.1 映射 | decisions.md 应映射 | 问题 |
  |---|---|---|---|
  | NODE-01 | ADR-023、**ADR-021** | ADR-023、ADR-020（编排） | 021 是备份 ADR，不含节点租约/编排 |
  | AUTO-01 | **ADR-024**、ADR-021 | ADR-021、ADR-020 | 024 是 vLLM 分层，不含自治/备份 |
  | BAK-01 | **ADR-024** | ADR-021 | 备份/检查点/回滚挂到 vLLM ADR |
  | VLLM-01 | ADR-019 | ADR-024、ADR-019 | 漏挂 ADR-024 |
  | ORCH-01 | **ADR-021**、ADR-020 | ADR-020 | 021 是备份 ADR，不含 DAG/logicalRun |
  | LOCAL-01 | ADR-019 | ADR-019、ADR-023（结论 5 本地模型默认关闭） | 漏挂 023 本地模型口径 |
- **为什么让工程师无法执行**：§12.2 反向规则 1/5 要求「任一 ADR 必须反查到工作项与 FT，任一方向断链记缺口」。当前备份需求（BAK-01）在 decisions.md 中找不到对应 ADR 落点、vLLM 需求漏掉 024、编排需求错挂 021；按 P0 施工时无法判定「哪条规则受哪份 Proposed ADR 约束」，ADR 落稿前规则不进主路径的闸门无法机械执行。
- **精确修复**：
  1. 按上表重写 §4.2 行 202/204/205 的 ADR 主题行：ADR-021 改为备份/检查点/不可撤销动作回滚；ADR-023 改为 Windows 主前台 + 395 节点 + Mac 预留；ADR-024 改为 vLLM A/B/C 分层。
  2. 重写 §12.1 六行映射：NODE-01=023+020；AUTO-01=021+020；BAK-01=021；VLLM-01=024+019；ORCH-01=020；LOCAL-01=019+023。
  3. 跑 §12.4 自动核对脚本：14 需求行 ADR 非空且每份 ADR-014～024 均可反查到工作项与 FT。
  4. 总计划修订完成后补审交叉链接（本轮标注待补审）。

### 3.2 Major

#### M1 `ExecutionNode` 的 `role` / `deviceKind` 枚举与 ADR-023、调研闭集不一致，Schema 无法冻结

- **位置**：P0 §5.10.1 行 954–955；对照 decisions.md ADR-023 结论 2（行 728）；`autonomous-execution-backup-design.md` 行 78–79、187–188。
- **现状**：
  - P0 `role`：`controller / controller_and_node / executor`；
  - ADR-023 / 调研 `role`：`controller / node / controller_and_node`；
  - P0 `deviceKind`：`windows_front / remote_node / local_sidecar / macos_reserved`；
  - ADR-023 / 调研 `deviceKind`：`windows_primary / remote_exec_node / local_sidecar / macos_air_m3`。
- **为什么阻塞**：FT-H01（角色/设备交叉解耦）、FT-H10（节点能力位）需要按闭集断言；当前两套词表并存，工程师无法确定 `executor`/`node`、`windows_front`/`windows_primary` 哪套进 Schema `enum`，也无法判定样例是否合法。
- **精确修复**：以 ADR-023 + 调研闭集为准回填 P0 枚举：`role = controller / node / controller_and_node`；`deviceKind = windows_primary / remote_exec_node / local_sidecar / macos_air_m3`；同步 §1.2 行 38 的自然语言称谓；FT-H01 样本按新闭集补交叉用例。

#### M2 `BackupRecord.status` 状态枚举与调研备份状态机不一致，恢复态 / 淘汰态落点缺失

- **位置**：P0 §5.10.2 行 1004；§6.5.1 状态图（行 1325–1330）；对照 `autonomous-execution-backup-design.md` 行 113、283。
- **现状**：
  - P0 `status`：`capture / recorded / capture_failed / evicted`；
  - 调研状态机：`pending / capturing / recorded / capture_failed / restoring / restored / restore_failed / superseded / cleaned`；
  - P0 用 `evicted` 对应调研 `superseded / cleaned`，且未列恢复进行态 `restoring/restored/restore_failed`。
- **为什么阻塞**：FT-I11（非法迁移拒绝，如 `capture_failed→recorded`）与 §6.5.1 状态图需要完整合法迁移闭集；当前枚举缺恢复态与淘汰分态，迁移表无法闭合，恢复记录（`RecoveryRecord`）与备份记录的状态衔接也无规则。
- **精确修复**：按调研状态机补齐 `BackupRecord.status` 闭集（或在 P0 明确裁剪口径并说明哪些状态由 `RecoveryRecord` 承担）；补 `recorded → restoring → restored/restore_failed`、`recorded → superseded → cleaned` 迁移规则；淘汰态统一用词（`evicted` 或 `cleaned`），FT-I11 非法迁移样本按新闭集重列。

#### M3 备份 / 检查点配额字段与数值未冻结：`WorkspaceCheckpoint` 无配额字段，10 GiB / 20 个 / 8 GiB 无可断言落点

- **位置**：P0 §5.10.2 `BackupRecord.quota`（行 1011）、`WorkspaceCheckpoint` 字段表（行 1017–1024）；§6.5.1 行 1332；§6.5.3 行 1356；FT-I12 行 1722；对照 ADR-021 结论 6（行 653）；调研行 364–365、459、477、484。
- **现状**：
  - ADR-021 / 调研：外部滚动备份 20 GiB / TTL 30 天按 target 槽位滚动；工作区检查点 10 GiB / 最多 20 个 / TTL 30 天；本地陪练模型容量上限 8 GiB（属 LOCAL-01，不属备份配额）。
  - P0 `BackupRecord.quota` 仅 `{ maxBytes: 20GiB, maxAgeMs: 30d, retainedCount: 10 }`；`WorkspaceCheckpoint` 实体表无任何配额字段；`retainedCount=10` 既不同于调研「同一时刻一份有效滚动副本」，也覆盖不了检查点「20 个」口径。
  - FT-I12 断言「20 GiB / 30 天 / 10 GiB / 20 个 / 8 GiB」，但 10 GiB、20 个、8 GiB 在实体字段表中无对应字段可断言。
- **为什么阻塞**：配额纯函数（FT-I04 耗尽阻断、FT-I12 默认值固化）需要可复算的字段与常量；当前检查点配额无字段、本地模型 8 GiB 误挂备份句，工程师无法判断断言写在哪个实体上。
- **精确修复**：
  1. `WorkspaceCheckpoint` 补配额字段（或独立 `CheckpointQuota` 子结构）：`maxBytes 10 GiB / maxCount 20 / maxAgeMs 30d`；
  2. `BackupRecord.quota` 按 kind 分列：物理滚动备份 `20 GiB / 30 天`，滚动保留口径与调研对齐（默认一份有效副本 + 淘汰槽位规则），删除与调研不符的 `retainedCount=10`；
  3. 把「8 GiB」从 §6.5.3 / FT-I12 备份句移到 LOCAL-01（§6.6 / FT-I14）本地模型容量上限；
  4. FT-I12 断言项按实体配额字段重列，避免无字段可判。

#### M4 `Task.role` / `RoleRoute.role` 未冻结闭集：字段表写「等」，§6.2 三角色未回填为枚举

- **位置**：P0 §5.10.3 `Task.role` 行 1074（「`reader` / `executor` / `reviewer` 等，提案映射见 §6.2」）；`RoleRoute.role` 行 1088；对照 §6.2 行 1283–1285。
- **现状**：§6.2 给出 reader（Claude 方向）/ executor（Codex 方向）/ reviewer（agy 方向）三角色映射，但 DTO 字段表未把三角色锁为 `enum`，保留「等」开放口径。
- **为什么阻塞**：角色是路由裁决（FT-G16 `ROUTE_MISMATCH`）与备胎链（FT-D12）的主键；开放字符串意味着无法做未知角色拒绝断言，也无法冻结 Schema `enum`。
- **精确修复**：将 `role` 闭集冻结为 `reader / executor / reviewer`（或在调研/ADR 补第四角色后同步），回填 `Task.role`、`RoleRoute.role` 字段表 `enum`；`role` 与 AdapterId/accountRef 的正交关系在字段规则中注明；FT-G01 样本按三角色落 fixture。

#### M5 不可重派任务的 `hold` 状态在状态枚举中无落点

- **位置**：P0 §6.3 行 1303（不可重派类保持 `held`，人工介入，`TASK_NOT_RECLAIMABLE`）；`Task.status` 行 1078（`queued/blocked/dispatch/completed/partial/timed_out/failed/skipped`）；`NodeLease.status` 行 988（`active/expired/released/reclaimed`）；FT-H08 行 1701。
- **现状**：规则层要求不可重派掉线任务进入 `held`，但 `Task.status` 与 `NodeLease.status` 枚举均无 `held`（或等价 `blocked_hold`）取值；FT-H08 断言 hold + 人工介入，状态机无合法终态/中间态可落。
- **为什么阻塞**：纯函数状态机必须给定状态 + 事件输出唯一合法迁移；hold 无枚举落点时，工程师只能口头补一个状态值，违反「不许以后再补」。
- **精确修复**：在 `Task.status`（或独立 `TaskHoldState`）补 `held` 态，注明触发条件（`reclaimable=false` 掉线 / 租约过期）、前置态、人工介入后可迁移到的终态；`NodeLease.status` 同步补对应失效/占用态；FT-H08 断言 hold 态不可自动重派、不可被新租约抢占。

### 3.3 Minor

#### m1 错误码闭集表 FT 映射错位：`CREDENTIAL_ROOT_CROSS_ACCESS` 误挂 FT-C07，漏挂 FT-C10

- **位置**：P0 行 844（闭集表 #20）；对照 FT-C06（行 1603）、FT-C07（行 1604，`SECRET_FIELD_FORBIDDEN`）、FT-C10（行 1607，`CREDENTIAL_ROOT_CROSS_ACCESS` / `SECRET_FIELD_FORBIDDEN`）。
- **问题**：#20「对应 FT」列写 `FT-C06、FT-C07`，其中 C07 是秘密形态用例；凭据根越界用例应为 C06/C10。
- **修复**：#20 改为 `FT-C06、FT-C10`；#6 `SECRET_FIELD_FORBIDDEN` 补入 FT-C10 部分场景；保持每码 ≥1 FT 且矩阵引用不越闭集。

#### m2 FT-G15 使用 `RUN_PROCESS_LOST`，未回填闭集表 #9 的「对应 FT」列

- **位置**：P0 行 1269、FT-G15 行 1686；闭集表 #9 行 833（仅 FT-A11、FT-H11）。
- **问题**：反向 trace（§12.2 规则 3）要求码 ↔ FT 双向可溯；G15 已在矩阵引用该码，闭集表列未回填。
- **修复**：#9 对应 FT 补 `FT-G15`。

#### m3 本地模型 8 GiB 上限混入备份/检查点配额句（与 M3 联动）

- **位置**：P0 §6.5.3 行 1356；对照调研行 459、484（8 GiB 为本地陪练模型权重上限）。
- **修复**：8 GiB 迁入 §6.6 / FT-I14 本地模型口径；备份/检查点句只保留 20 GiB、30 天、10 GiB、20 个。

#### m4 `BackupRecord.quota.retainedCount=10` 与调研滚动副本口径不一致

- **位置**：P0 行 1011；调研行 114（按 target 同一时刻默认一份有效滚动副本）、行 364（触顶先清过期/非活动项）。
- **问题**：「10 份」既非 ADR/调研默认值，也未在淘汰规则中说明槽位含义。
- **修复**：与 M3 一并按调研滚动槽位口径冻结；若确需固定份数槽位，须补来源与淘汰规则。

#### m5 总计划交叉链接待补审（按任务标注）

- **位置**：`docs/2026-12-31-desktop-learning-workbench-master-plan.md` 正在修订；本轮未对其与 P0 的需求编号、ADR 映射、状态词表做闭合核对。
- **处置**：总计划定稿后另起交叉链接补审；本报告不对总计划给 PASS。

---

## 4. 脚本核验结果

| 核验项 | 结果 |
|---|---|
| ```json 代码块内存解析 | 15 块全部 `json.loads` 通过，无语法错误；RunEvent Schema `required` 与 `properties` 一致 |
| FT 清单计数 | 130 条：A17 / B7 / C11 / D16 / E13 / F14 / G17 / H12 / I14 / J9，与 §9.6 计数一致；组内编号连续无断号/重号 |
| 错误码闭集 | 47 个（契约 6 + 执行 7 + 通道仲裁 8 + 业务 7 + 编排路由 10 + 节点租约 5 + 备份策略 4）；脚本核验 47 码在矩阵均有 ≥1 FT 引用，无闭集外 Error 码（抽出的 `USER_REQUEST/RATE_LIMITED/UNAVAILABLE/AUTH_EXPIRED/ACTIVE` 为 Cancel 原因码/本地原因码/状态名，非 Error 码） |
| 需求 trace | §4.1 与 §12.1 各 14 个需求 ID 对齐；需求↔ADR 断链 6 行见 B1；需求↔工作项/端口/FT/证据路径其余行可追溯 |
| 证据层级 | L1 `web/test/runtime/` + `work/desktop-runtime/l1/`；L2 `work/desktop-runtime/l2/`；L3/L4/L5 留位不填证据（§9.2、§11） |
| 基线与门禁 | 上游 main `4800fdd…`、文档基线 `16a5036…` 与当前 HEAD 一致；`pnpm type/lint/test/build` 门禁口径与附录 A 既有 scripts 一致 |

---

## 5. 已通过项（无阻断）

- **目录隔离**：新域落在 `contracts/runtime/v1/`、`fixtures/runtime/v1/`、`web/src/runtime/{contracts,rules,fakes}/`、`web/test/runtime/`、`work/desktop-runtime/`；与既有 `web/src/`、`shell-android/`、`runtime-go/`（后续）并列，禁止混改（§3）。
- **PR 切片**：PR1 契约/DTO/Schema/fixtures/码纯函数 → PR2 规则纯函数 → PR3 Fake 集成探针；单向依赖，每片有模块路径、输入、输出、步骤、DoD、回退兼容（§8.2–8.4）；回退为纯新增域删除，既有链路无行为变化（§10.4）。
- **非目标边界**：不写 Tauri/Go Runtime/真实 Adapter/真实 OAuth；不触网、不读凭据；不迁 DB v12、不双写、不动 ZIP v5；不建第二 SRS；不启用同步；不拉模型/不推理；Mac 不验收（§1.4）。
- **端口契约**：`AgentRuntimePort` 七方法与 DTO（RunHandle/CancelAck/AccountRefMetadata/EvidenceRef/CapabilityProbeRequest/RunInput）字段表齐备；`(runId, seq)` 唯一、乱序缓冲、缺口不补造、背压上限、续读 `afterSeq` 语义明确（§5.2、§5.5）。
- **安全禁区**：秘密字段名清单 + 形态正则；URL 分级（证据完整 URL / 审计降 origin）；凭据不进载荷/审计/fixture/日志/同步包；规则层零 DOM/网络/存储 import 结构测试（§5.1.4、§2.2、FT-C11）。
- **双轨准入**：`user_explicit` 门禁全过确定性准入、`ai_discovered` 一律进收件箱；批量整批原子、崩溃重启幂等、`rejected` 键不复用；旧链策略不外推（§5.8、§6.4、FT-J 组）。
- **同步纯函数边界**：向量并集缺项按 0、严格支配/等值/分叉裁决；活动墓碑唯一性与 restore 校验；队列五态；账号元数据打包前剥离；空向量不入队/信封（§5.11、FT-F 组）。
- **异常决策表**：§7.3 18 条异常固定触发条件 → 错误码 → 安全状态 → 重试/回滚 → 审计事件，无「视情况」分支；L3+ 真机/账号/GPU 单列 §11，未伪造成已验证结论。

---

## 6. 结论

本轮复核发现 1 项 Blocker（需求↔ADR 编号—主题错位，5～6 条 trace 断链）、5 项 Major（节点 role/deviceKind 枚举、备份状态枚举、备份/检查点配额字段与数值、角色闭集、hold 态落点）、5 项 Minor（FT 映射错位 2 处、8 GiB 误挂、retainedCount 口径、总计划待补审）。

上述 Major 均属于「落 Schema / 状态机 / 配额纯函数前必须冻结，否则工程师需口头补充枚举值、字段或状态」的缺口；按验收标准不具备无歧义独立开工条件。总计划交叉链接待其修订完成后补审。

VERDICT: REWORK
