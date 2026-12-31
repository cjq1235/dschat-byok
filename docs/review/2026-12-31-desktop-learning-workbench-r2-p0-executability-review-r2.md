# 桌面学习工作台 R2 · P0 契约/测试/可执行性独立复审报告（R2）

## 0. 审核元信息与边界声明

| 项 | 内容 |
|---|---|
| 被审文档 | `docs/2026-12-31-desktop-learning-workbench-p0-execution-plan.md`（2041 行，下称「P0 方案」） |
| 上一轮报告 | `docs/review/2026-12-31-desktop-learning-workbench-r2-p0-executability-review-r1.md`（结论 REWORK：B1、M1–M5、m1–m5） |
| 交叉依据 | `docs/decisions.md` ADR-014～024（020–024 均 Proposed）；`docs/research/desktop-learning-workbench/` 六份调研；`docs/2026-12-31-desktop-learning-workbench-master-plan.md`（正在修订，本轮按任务要求其交叉链接标「待补审」，不据此给总 PASS）；`AGENTS.md` |
| 审核身份 | 独立 P0 契约/测试/可执行性审核者，未参与本轮撰写；只读审核：未改被审文档、未写产品/探针/Schema 实体代码、未登录、未读凭据、未运行第三方仓库、未做 git 写操作。本报告为唯一新增文件 |
| 验收标准 | 「未参与讨论的中等工程师按文档即可无歧义独立开工并闭环」；凡需口头补充字段、模块、命令、通过判据、回滚路径，或存在缺契约、不可判定测试、相互矛盾门禁、安全禁区不可执行，即 REWORK；P1+ 仅允许路线级 |
| 方法 | 通读 P0 全文；内存解析全部 ```json 代码块；脚本核对 FT 清单 / 错误码闭集 / trace 双向；逐条核销 R1 finding；重新 walkthrough 主链与两条异常链；对照 decisions.md 与调研闭集 / 字段 / 配额口径 |
| 审核日期 | 2026-12-31（UTC+8） |

> 独立审核不等于 owner 批准；ADR-020～024 均为 Proposed，规则预案在 ADR 落稿前不进主路径。

---

## 1. 覆盖矩阵（本轮复审）

| 复核域 | 覆盖章节 / 用例 | 脚本/人工结论 |
|---|---|---|
| R1 B1 需求↔ADR 编号—主题错位 | §4.2、§12.1；对照 decisions.md 行 596/640/680/719/757 | **CLOSED**（见 §2.1） |
| R1 M1–M5 枚举 / 状态 / 配额 / 角色 / hold 态 | §5.10.1、§5.10.2、§5.10.3、§6.3.1、§6.5.1、FT-H08/I11/I12 | **CLOSED**（见 §2.2） |
| R1 m1–m4 闭集映射 / 8 GiB / retainedCount | 闭集表 #6/#9/#20、§6.5.3、FT-I12/I14 | **CLOSED**（见 §2.3） |
| PR1–3 切片路径/依赖/输入输出/DoD/回滚 | §8.2–8.5、§10.4 | 三片单向依赖、DoD 与回退齐备；无新增缺口 |
| DTO 必填/可选/默认/枚举/ID/schema/迁移 | §5.1–5.11 | 除 N2（`dependsOnMs` 缺字段）、N3（能力位裁决口径）、N4（taskRef 类型笔误）外，其余字段表可直接转写 |
| 状态机 / 47 错误码闭集 | §5.4、§5.9.3、§6.1、§6.3.1、§6.5.1、§7.3 | 47 码脚本核验全部有 FT 引用；节点 / 备份 / 队列状态迁移闭集闭合；无闭集外 Error 码 |
| 命令可执行性 / 拟新增 script | §3.1、§8.5、附录 A | 既有 pnpm 脚本口径登记；Low N5：glob 不递归，PR3 integration 用例漏跑 |
| L1/L2 证据路径/产物/判定；L3+ 单列未做 | §9.2、§9.4、§9.5、§11 | 证据层级与产物文件清单明确；L3/L4/L5 留位不填证据 |
| 130 FT 真实清单、每码覆盖、双向 trace | §9.3、§9.6、§12 | 130 条计数闭合、码↔FT 正向闭合；**反向 FT→需求 ID 仍有 39 条断链（N1）** |
| 主链 / 备份失败 / 节点掉线 walkthrough | §9.4、§9.5、§7.3 | 三条链每步均有合法字段 / 状态 / 命令 / 判据 / 产物 / 回滚，无口头补充缺口（见 §3） |
| 边界抽查：缺依赖/环/限流/备胎尽/合盖重启/磁盘不足/恢复覆盖/坏卡重复卡/owner 首回合重连 | §6.1/6.2/6.3/6.5/6.4/5.4、FT-G/H/I/J/D/E/B 组 | 抽查用例均有对应码与判定；状态与处置跨文档一致 |

---

## 2. R1 finding 逐条核销

### 2.1 Blocker 核销

#### R1-B1 需求 ↔ ADR 编号—主题错位 —— **CLOSED**

- **R1 问题**：§4.2 / §12.1 把备份、vLLM、编排需求错挂到 ADR-021/024/023，6 条 trace 断链。
- **本轮核验**：
  - §4.2 行 201–207 主题已与 decisions.md 对齐：020=DAG+路由备胎；021=备份+不可撤销替身；022=双轨卡；023=Windows+395+Mac 预留；024=vLLM A/B/C。
  - §12.1 正向矩阵现状：WIN-01=014+023；NODE-01=023；AUTO-01=021+020；BAK-01=021；SAFE-01=016；CARD-01=022+017；ROLE-01=020+016；ACCT-01=015+018；CRED-01=015；LOCAL-01=019+023；VLLM-01=019+024；ORCH-01=020；GOOG-01=015+020；ARCH-01=014+023。
  - 与 decisions.md 实际主题逐条比对，6 条断链均已重挂；backup 需求落 021、vLLM 落 024、编排落 020，无错位。
- **残留（Low，见 N7）**：R1 建议 NODE-01=023+020，当前 NODE-01 仅挂 023；节点租约 / 孤儿回收主体属 023，020（DAG/角色路由）为关联 ADR，非必需，不阻断。

### 2.2 Major 核销

#### R1-M1 `ExecutionNode.role` / `deviceKind` 枚举不一致 —— **CLOSED**

- 现状 §5.10.1：`role = controller / node / controller_and_node`；`deviceKind = windows_primary / remote_exec_node / local_sidecar / macos_air_m3`，与 decisions.md ADR-023 结论 2、调研行 78–79/187–188 完全一致；FT-H01 按新闭集落交叉解耦断言。
- 节点侧另立七项能力位闭集 `clone / build / benchmark / container / gpu / local_toolchain / local_model`，未与九项账号能力位混写。

#### R1-M2 `BackupRecord.status` 缺恢复 / 淘汰态 —— **CLOSED**

- 现状 §5.10.2 + §6.5.1 九态：`pending / capturing / recorded / capture_failed / restoring / restored / restore_failed / superseded / cleaned`；迁移图含 `recorded→restoring→restored/restore_failed`、`recorded→superseded→cleaned`、`restored/restore_failed 可再入 restoring`；非法迁移拒绝（`capture_failed→recorded`、`pending→recorded`）审计留痕；FT-I11 覆盖非法迁移拒绝。与调研行 113/283 一致。

#### R1-M3 备份 / 检查点配额字段与数值未冻结 —— **CLOSED**

- `BackupRecord.quota = { maxBytes: 21474836480, maxAgeMs: 2592000000 }`（20 GiB / 30 天），无保留份数字段；`WorkspaceCheckpoint.quota = { maxBytes: 10737418240, maxCount: 20, maxAgeMs: 2592000000 }`（10 GiB / 20 个 / 30 天），两轨互不挤占（§5.10.2、§6.5.3、FT-I12）。
- 本地陪练模型 8 GiB 已移至 LOCAL-01 / FT-I14（§6.6、§11.4、附录 B BK27），不进备份 / 检查点配额；`retainedCount=10` 已删除。

#### R1-M4 `Task.role` / `RoleRoute.role` 未冻结闭集 —— **CLOSED**

- 现状两处均冻结枚举 `reader / executor / reviewer`，并注明与 AdapterId、accountRef 正交（§5.10.3 Task、RoleRoute）；FT-G01 fixture 覆盖三角色样本。

#### R1-M5 不可重派 `hold` 状态无落点 —— **CLOSED**

- `Task.status` 增 `held`；`NodeLease.status` 八态含 `hold`；`orphanPolicy = { reclaimable: bool, onExpire: 'requeue'|'hold' }`；仅 `idempotent_read / build_test` 可 `reclaimable=true`，其余默认 `hold`；§6.3.1 迁移闭集明确：`expired + reclaimable=false → hold`，`held` 不可自动重派、不可被新租约抢占；FT-H08 断言租约 `hold` + 任务 `held` + `TASK_NOT_RECLAIMABLE` + 人工介入。

### 2.3 Minor 核销

| 编号 | 原问题 | 本轮核验 | 状态 |
|---|---|---|---|
| R1-m1 | 闭集表 #20 误挂 C07、漏 C10；#6 未补 C10 | #20 现为 `FT-C06、FT-C10`；#6 现为 `FT-C07、FT-I09、FT-C10` | CLOSED |
| R1-m2 | #9 `RUN_PROCESS_LOST` 未回填 FT-G15 | #9 现为 `FT-A11、FT-H11、FT-G15` | CLOSED |
| R1-m3 | 8 GiB 混入备份 / 检查点配额句 | 8 GiB 仅见于 LOCAL-01 / FT-I14 / BK27，备份句只保留 20 GiB、30 天、10 GiB、20 个 | CLOSED |
| R1-m4 | `retainedCount=10` 口径不符 | 字段已删除，滚动口径按 target 槽位 + 一份有效副本 | CLOSED |
| R1-m5 | 总计划交叉链接待补审 | master 仍在修订；本轮未对其需求编号 / ADR / 状态词表做闭合核对，按任务要求不判 | 待补审 |

---

## 3. 逐步走查记录（本轮重走）

### 3.1 主链 walkthrough（§9.4，FT-G01 / FT-J01/J02/J04）

1. 环境：Fake Runtime / Fake Node / Fake Adapter 启动，无真实出站（§9.4-1）。
2. 编排：`Track` 两 `Task`（reader → executor）；依赖满足后派发；路由裁决匹配预授权承接；租约 `leased` → `running`（§9.4-2；§5.10.3/5.10.1、§6.1.1/6.3.1）。
3. 证据：事件回流 → `Evidence`（仅 text/view，webSources 完整 HTTP(S) URL）→ `LearningCheckpoint` `passed` + `teachable`（§9.4-3；§5.6/5.7）。
4. 成卡：显式草稿门禁全过 → `admitted`；AI 草稿进收件箱；批量处置整批提交（§9.4-4；§5.8/6.4）。
5. 产物：`work/desktop-runtime/l2/walkthrough/`：`track.json`、`events.jsonl`、`evidence.json`、`checkpoint.json`、`admissions.json`、`inbox-batch.json`、审计日志（§9.4-5）。
6. 通过判据：两任务终态 `completed`；显式卡 `admitted`；AI 卡先 `pending` 后批量 `admitted`；无秘密入载荷；trace 可双向追溯（§9.4-6）。
7. 结论：输入 → 步骤 → 产物 → 判定 → 回滚路径闭合，无口头补充缺口。

### 3.2 异常链 1：备份失败阻断（§9.5，FT-I01/I03/I04）

1. 场景：A2 本地不可逆动作前，Fake Backup 注入捕获失败（写失败 / 哈希不符）（§9.5 链 1）。
2. 期望：`BACKUP_FAILED`；动作阻断；目标保持原状；不继续破坏性步骤；`backup_capture` 审计 `failed`；备份重试达 `recorded` 后动作才放行（§9.5 链 1；§6.5.1；§7.3 E-09）。
3. 产物：`work/desktop-runtime/l2/chain-backup/`：`backup-records.json`、`policy-decision.json`、审计日志。
4. 结论：阻断语义与 fail-closed 明确；备份九态迁移、配额分轨、旧文件差集保护（FT-I05）、恢复冲突分类（FT-I06）均可按现实体闭集落测。

### 3.3 异常链 2：节点掉线 + 备胎 / 幂等（§9.5，FT-H05/H07/H08、FT-D12/D13）

1. 场景：在途任务节点掉线；租约心跳丢失（§9.5 链 2）。
2. 期望：`LEASE_EXPIRED`，租约转 `expired`；可重派类（`idempotent_read / build_test`）复用幂等键新租约、租约 `requeued`、结果去重；不可重派类（`non_idempotent_write / deploy / paid / public_net`）租约 `hold`、任务 `status=held`，`TASK_NOT_RECLAIMABLE`，人工介入；同角色预授权备胎按 §6.2 四环顺序留痕切换；未授权不切（§9.5 链 2；§6.3.1；§7.3 E-06/E-07）。
3. 产物：`work/desktop-runtime/l2/chain-node/`：`leases.json`、`fallbacks.json`、`node-events.json`、审计日志。
4. 结论：可重派 / 不可重派分流、幂等键、孤儿巡检、重启合盖口径均有合法状态落点；备胎四环 `same_role_alt → declared_cheap_api → local → skip` 策略生成时冻结。

### 3.4 边界抽查记录

| 抽查项 | 用例 / 规则 | 结论 |
|---|---|---|
| 缺依赖 | FT-G02 `DEPENDENCY_NOT_FOUND`、G03/G04 `DEPENDENCY_FAILED`、G05 `DEPENDENCY_TIMEOUT` | 码与处置明确；上游非成功态含 partial/timed_out/skipped（§6.1.2）。依赖等待超时时长字段缺口见 N2 |
| 环 / 自依赖 | G07 `INVALID_DEPENDENCY_SPEC`、G08 `CYCLE_DETECTED`、G09 规格非法 | fail-closed 明确 |
| 限流 | §7.3 E-04、D03 `CHANNEL_UNAVAILABLE` / `AUTH_FORBIDDEN` | 按通道映射；未授权不切 |
| 备胎穷尽 | §7.3 E-05、G16 `ROUTE_MISMATCH` | 转阻塞或 `skipped`；不回退未授权通道 |
| 合盖 / 重启 / 孤儿 | A11/H11 `RUN_PROCESS_LOST`、H05 `LEASE_EXPIRED`、§6.3.1 孤儿回收 | 不自动续接；人工确认后续接 |
| 磁盘 / 配额不足 | I04 `BACKUP_QUOTA_EXHAUSTED`，不删在用副本 | 处置明确；配额数值已固化到字段 |
| 恢复覆盖 | I06 `RESTORE_CONFLICT`，差集保护 I05 | 不静默覆盖；`resolution` 闭集 `abort/preserve/explicit_confirm` |
| 坏卡 / 重复卡 | B02 `EVIDENCE_BROKEN+GATE_DENIED`、E10/J03 查重与来源真伪 | 不入复习库；AI 轨留收件箱 |
| owner 首回合 / 重连 | D04 `OWNER_UNASSIGNED`；D08 `OWNER_CONFLICT` 状态不变 | 与 §5.4 映射表一致；不转阻塞态 |

---

## 4. Schema 与计数脚本核验结果

| 核验项 | 结果 |
|---|---|
| ```json 代码块内存解析 | 15 块全部 `json.loads` 通过，无语法错误；RunEvent / common `$defs` / Error / Cancel / 画像 / 审计 / 草稿 / 收件箱 / 准入 / 同步示例均有效 |
| Schema 一致性抽查 | 公共 `$defs` 仅提供标量类型；`additionalProperties: false` 顶层闭合，`extensions` 唯一例外；Anchor `if/then`：`kind=learning` 必填 `workspaceId+qaRecordId`，`kind=chat` 必填 `sessionId/questionMessageId/replyMessageId`，跨域禁配由校验器断言；`required` 与 `properties` 一致，无必填字段缺默认 |
| FT 清单计数 | 130 条：A17 / B7 / C11 / D16 / E13 / F14 / G17 / H12 / I14 / J9，与 §9.6 计数一致；组内编号连续无断号 / 重号 |
| 错误码闭集 | 47 个（契约 6 + 执行 7 + 通道仲裁 8 + 业务 7 + 编排路由 10 + 节点租约 5 + 备份策略 4）；47 行逐条带 `retriable` 与处置；闭集表引用的 FT 全部在矩阵中存在；矩阵引用的 Error 码全部在闭集内；抽出的 `USER_REQUEST/REQUEST_TIMEOUT/SESSION_CLOSED/TOOL_RESULT_EVICTED/RESOURCE_RECLAIMED` 为 Cancel 原因码，`RATE_LIMITED/UNAVAILABLE/AUTH_EXPIRED/DEPENDENCY_DECLARATION_REQUIRED` 为本地原因码，`OWNER_BLOCKED/UNASSIGNED` 为状态名，均非 Error 码，未混入闭集 |
| 证据层级 | L1 `web/test/runtime/` + `work/desktop-runtime/l1/`；L2 `work/desktop-runtime/l2/`；L3/L4/L5 留位不填证据（§9.2、§11） |
| 基线与门禁 | 上游 main `4800fdd8…`、文档基线 `16a5036c5c5b3fc1d148ab1a61fb8ffcafa8357b`；`git rev-parse HEAD = 16a5036…`，与文档基线一致；`pnpm type/lint/test/build` 门禁口径与附录 A 既有 scripts 一致 |
| 安全边界 | 秘密字段名清单 + 形态正则；URL 分级（证据完整 URL / 审计降 origin）；凭据不进载荷 / 审计 / fixture / 日志 / 同步包；规则层零 DOM / 网络 / 存储 import 结构测试；P0 不登录、不读凭据、不跑第三方代码、无 git 写操作 |

---

## 5. 本轮新发现问题（Finding）

### 5.1 Major

#### N1 FT → 需求 ID 反向 trace 断链：39 条 FT 未挂到任何 §12.1 需求行，§12.2(4) 与 §10.2 门禁无法机械闭合

- **位置**：P0 §12.1 正向矩阵（行 1937–1953）；反向规则 §12.2 规则 4（行 1958：「每条 FT 必须反查到需求 ID、错误码（成功路径除外）、PR 归属与证据位置」）；退出条件 §10.2（行 1882：「双向 trace 矩阵闭合」）。
- **现状（脚本实测）**：§12.1 各行 FT 覆盖为——SAFE-01=C01～C11；CARD-01=J01～J09/B01～B07/E01～E13；ROLE-01=D06/D08/D12/D13+G16；ACCT-01=F06/F11；GOOG-01=D01/D02；ORCH-01=G01～G17；NODE-01=H01～H12；BAK-01=I01～I13；WIN-01=G01/H01；CRED-01=C06/C07/C10；LOCAL-01=I14；ARCH-01=C11。以下 **39 条 FT 未出现在任何需求行**：
  - A 组：FT-A01～A17（17 条，契约 / 版本 / 事件流校验）；
  - D 组：FT-D03、D04、D05、D07、D09、D10、D11、D14、D15、D16（10 条，owner 仲裁 / 阻塞 / 重启 / 隔离）；
  - F 组：FT-F01、F02、F03、F04、F05、F07、F08、F09、F10、F12、F13、F14（12 条，同步向量 / 墓碑 / 队列 / restore）。
- **为什么让工程师无法执行 / 验收**：§12.2(4) 与 §10.2 要求每条 FT 可反查到需求 ID、PR 归属与证据位置；当前矩阵下，D04（首回合未归属）、F08（活动墓碑唯一性）、A08（同序号哈希冲突）等用例在 trace 矩阵中无需求归属，独立审核无法按规则 4 机械核对，§10.2「trace 闭合」退出条件不能判过。PR 归属与证据位置虽在 §12.3 / §9.3 可查，但需求 ID 一环缺失。
- **精确修复**：
  1. ROLE-01（ADR-016）行 FT 列补入 D03/D04/D05/D07/D09/D10/D11/D14/D15/D16（owner 仲裁主体归 016）；
  2. ACCT-01（ADR-018）行 FT 列补入 F01～F05/F07～F10/F12～F14（同步纯函数规则归 018/账号剥离需求）；
  3. A 组契约校验用例补一个横切归属行（或挂到 ARCH-01 / PR1 契约层，需求 ID 复用现有 ARCH-01 或新增 `CONTRACT-01`），证据位置 `web/test/runtime/`；
  4. 跑 §12.4 自动核对脚本：130 条 FT 每条在 §12.1 至少有一条需求行引用，无孤立 FT。

#### N2 `timeouts.dependsOnMs` 被规则与错误码引用，但未在 `ExecutionProfile` DTO / 示例中声明，缺固定默认值

- **位置**：规则 §6.1.2（行 1308）「上游未在 `timeouts.dependsOnMs` 内 `completed`」；闭集表 #33 `DEPENDENCY_TIMEOUT`（行 857）「依赖等待超 `timeouts.dependsOnMs`」；对照 DTO §5.3（行 492）`timeouts = { startMs, turnMs, idleMs, totalMs }`，JSON 示例（行 470）亦无该字段。
- **现状**：DAG 依赖等待超时规则与 `DEPENDENCY_TIMEOUT` 错误码都依赖 `dependsOnMs`，但画像时间戳字段表与示例均未声明该字段，无类型、无固定默认值、无单位口径；FT-G05 断言该超时。
- **为什么让工程师无法执行**：工程师落 DAG 纯函数时必须自行决定超时毫秒数与字段落点（画像 / Task / Track），属于「口头补充字段 + 默认值」，违反不许以后再补；不同实现可能给出不可判定的超时断言。
- **精确修复**：在 §5.3 `timeouts` 类型表与 JSON 示例中补 `dependsOnMs: integer ≥0`（与其余超时同口径 epoch ms），给定 P0 固定默认值（如 120000，需与调研 / 既有口径一致后冻结）；闭集表 #33 与 §6.1.2 引用同一字段；FT-G05 断言值与字段默认值一致。

### 5.2 Medium

#### N3 节点七项基础设施能力位与九项 `requiredCapabilities` 的派发裁决口径歧义，`NODE_CAPABILITY_MISMATCH` 判定对象不明

- **位置**：派发前置 §6.3.1（行 1379）「能力位满足任务 `requiredCapabilities`」；`ExecutionNode.capabilities` 七项节点位（行 959：`clone/build/benchmark/container/gpu/local_toolchain/local_model`）；`Task.requiredCapabilities` / `ExecutionProfile.requiredCapabilities` 九项账号位（行 491）；FT-H10 `NODE_CAPABILITY_MISMATCH`（行 1797）。
- **现状**：两套能力位服务不同裁决——九项账号 / Adapter 能力位由 §5.9.4 三源交集裁决（`CAPABILITY_UNSUPPORTED`）；七项节点基础设施位由节点登记 / 探针报告。但 §6.3.1 派发前置把「能力位满足任务 requiredCapabilities」写在节点派发处，未说明 `NODE_CAPABILITY_MISMATCH` 到底比对哪一套位；`ExecutionNode.capabilities` 说明又写「画像请求 ∩ 账号允许 ∩ 探针 supported===true」，把账号允许位并入节点位交集，口径交叉。
- **为什么让工程师无法执行**：实现节点派发校验与 FT-H10 时，无法判定「能力不匹配」应拒绝在节点层（七项位）还是 Adapter 层（九项位），也无法构造合法 / 非法 fixture；两类失败码边界不清。
- **精确修复**：在 §6.3.1 / §5.10.1 把两道检查写明：① 承接 Adapter / 账号九项能力位裁决归 §5.9.4，失败码 `CAPABILITY_UNSUPPORTED`；② 节点基础设施位（七项）按任务 `taskClass` / 角色要求匹配，失败码 `NODE_CAPABILITY_MISMATCH`；明确节点位不与账号允许位做三源交集，`ExecutionNode.capabilities` 三源措辞改为节点探针口径。FT-H10 fixture 按七项节点位落不满足样本。

### 5.3 Low（非阻断，记录待修）

#### N4 `RunInput.taskRef` 类型笔误

- **位置**：§5.2.1 RunInput 行（`taskRef` 行）：类型写「`task_` | null」，应为带前缀正则的字符串。
- **修复**：改为 `string | null`，规则 `^task_[0-9A-Za-z]{8,}$`，与其余引用句柄（`runId`/`evidenceId` 等）口径一致。

#### N5 拟新增测试脚本 glob 不递归，PR3 `test/runtime/integration/` 集成用例不会被 `test` / `test:runtime` 拾取

- **位置**：§3.1（行 173–178）拟改 package.json：`test` 与 `test:runtime` 均为 `--test test/runtime/*.test.ts`；PR3 集成用例落点 `web/test/runtime/integration/`（行 1595）。
- **问题**：Node test runner glob `test/runtime/*.test.ts` 不递归子目录，`integration/*.test.ts` 漏跑；§8.4 DoD 要求集成用例通过，但脚本口径覆盖不到。
- **修复**：glob 改为 `test/runtime/**/*.test.ts`（或并列 `test/runtime/*.test.ts` 与 `test/runtime/integration/*.test.ts` 两条）；`test:runtime` 与 `test` 口径一致。

#### N6 闭集表 #27 `SEQ_CONFLICT` 的 FT 列未回填 FT-A08（对称性，非闭合违规）

- **位置**：闭集表 #27（行 851）仅列 FT-F07；FT-A08（行 1665）同样引用 `SEQ_CONFLICT`。
- **说明**：码已在闭集内、矩阵引用未越界，不违反 §12.2(3)；仅闭集表 FT 列未回填 A08，双向追溯对称性不足。
- **修复**：#27 对应 FT 补 `FT-A08`。

#### N7 NODE-01 行未挂关联 ADR-020（R1 建议 023+020）

- **位置**：§12.1 NODE-01 行（行 1939）。
- **说明**：节点租约 / 孤儿回收主体属 023，020（DAG / 角色路由）为关联 ADR；不补不阻断派发与状态机。
- **修复（可选）**：NODE-01 ADR 列补 `ADR-020`，或在 §4.2 注明 020 经 ORCH-01 / ROLE-01 间接承接。

---

## 6. 已通过项（无阻断）

- **目录隔离**：新域落在 `contracts/runtime/v1/`、`fixtures/runtime/v1/`、`web/src/runtime/{contracts,rules,fakes}/`、`web/test/runtime/`、`work/desktop-runtime/`；与既有 `web/src/`、`shell-android/`、`runtime-go/`（后续）并列，禁止混改（§3）。
- **PR 切片**：PR1 契约/DTO/Schema/fixtures/码纯函数 → PR2 规则纯函数 → PR3 Fake 集成探针；单向依赖，每片有模块路径、输入、输出、步骤、DoD、回退兼容（§8.2–8.4）；回退为纯新增域删除，既有链路无行为变化（§10.4）。
- **非目标边界**：不写 Tauri/Go Runtime/真实 Adapter/真实 OAuth；不触网、不读凭据；不迁 DB v12、不双写、不动 ZIP v5；不建第二 SRS；不启用同步；不拉模型 / 不推理；Mac 不验收（§1.4）。
- **端口契约**：`AgentRuntimePort` 七方法与 DTO 字段表齐备；`(runId, seq)` 唯一、乱序缓冲、缺口不补造、背压上限、续读 `afterSeq` 语义明确（§5.2、§5.5）。
- **安全禁区**：秘密字段名清单 + 形态正则；URL 分级；凭据不进载荷 / 审计 / fixture / 日志 / 同步包；规则层零 DOM/网络/存储 import 结构测试（§5.1.4、§2.2、FT-C11）。
- **双轨准入**：`user_explicit` 门禁全过确定性准入、`ai_discovered` 一律进收件箱；批量整批原子、崩溃重启幂等、`rejected` 键不复用；旧链策略不外推（§5.8、§6.4、FT-J 组）。
- **同步纯函数边界**：向量并集缺项按 0、严格支配 / 等值 / 分叉裁决；活动墓碑唯一性与 restore 校验；队列五态；账号元数据打包前剥离；空向量不入队 / 信封（§5.11、FT-F 组）；P0 不启用同步、不选服务 / 密钥 / 传输（§2.2-9、§5.11 头注）。
- **异常决策表**：§7.3 18 条异常固定触发条件 → 错误码 → 安全状态 → 重试 / 回滚 → 审计事件，无「视情况」分支；L3+ 真机 / 账号 / GPU 单列 §11，未伪造成已验证结论。
- **fork 纪律**：特性分支从稳定上游 main 切；只推 fork `ki0p-ec/dschat-byok`；向上游 `cjq1235/dschat-byok` main 发 PR；不直推 origin、不直推 main、不自行 merge（§10.3）。
- **总计划交叉链接**：master 需求编号 / ADR 主题 / 状态词表与 P0 方向一致（行 802–815 与 P0 §12.1 对齐）；其修订定稿后的闭合核对按 R1-m5 另起补审，本报告不据此给总 PASS。

---

## 7. 结论

R1 的 1 项 Blocker、5 项 Major、4 项 Minor（m1–m4）已全部闭环；m5（总计划交叉链接）留待补审。本轮新发现 2 项 Major（N1 反向 trace 39 条 FT 断链；N2 `dependsOnMs` 字段与默认值缺失）、1 项 Medium（N3 节点位 / 账号位裁决口径歧义）、4 项 Low（N4–N7，非阻断）。

按验收标准，N1 使 §12.2(4) / §10.2 trace 闭合门禁无法机械判过，N2 使 DAG 超时纯函数缺可冻结字段与默认值，工程师需口头补充方可落测；当前不具备无歧义独立开工条件。

VERDICT: REWORK
