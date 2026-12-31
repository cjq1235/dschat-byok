# 桌面学习工作台 R2 独立架构与安全审核报告（r1）

- 审核日期：2026-12-31（Asia/Shanghai）
- 审核身份：独立架构 / 账号工具冲突 / 同步安全审核者；未参与本轮撰写，独立审核不等于 owner 批准。
- 审核纪律：只读复核；未修改任何被审文档、未写产品 / 探针代码、未运行第三方代码、未登录、未读凭据、未做 git 写操作。
- **总计划补审状态：`2026-12-31-desktop-learning-workbench-master-plan.md` 正在分块修订，其本轮 delta 尚未补审；本报告结论仅覆盖已审调研、decisions ADR-014–024、当前 1912 行 P0 与已落盘主计划既有章节。主计划 delta 补审完成前，不给总 PASS。**

## 1. 审核范围与被审文档

| 文档 | 行数 | 审核状态 |
|---|---|---|
| `docs/2026-12-31-desktop-learning-workbench-master-plan.md` | 919 | 既有章节已对照；本轮 delta 待补审 |
| `docs/2026-12-31-desktop-learning-workbench-p0-execution-plan.md` | 1912 | 已完整复核 |
| `docs/decisions.md`（ADR-001–013 历史原文；ADR-014–019、020–024 Proposed） | 799 | 已复核 ADR-014–024 与 R2 修订说明 |
| `research/desktop-learning-workbench/repo-baseline.md` | 298 | 对照无漂移 |
| `research/desktop-learning-workbench/runtime-capabilities.md` | 532 | 已复核事实分层标注 |
| `research/desktop-learning-workbench/desktop-vllm-capabilities.md` | 262 | 已复核 A/B/C 分层与证据边界 |
| `research/desktop-learning-workbench/learning-sync-security-design.md` | 737 | 已复核 |
| `research/desktop-learning-workbench/codepilot-orchestration-node-benchmark.md` | 328 | 已复核 DAG / 路由 / 孤儿对标边界 |
| `research/desktop-learning-workbench/autonomous-execution-backup-design.md` | 596 | 已复核节点 / 备份 / 不可撤销契约候选 |

## 2. 威胁 / 不变量核对表（已通过项）

| # | 不变量 | 结论 | 证据落点 |
|---|---|---|---|
| V1 | 普通聊天 BYOK 与 Runtime 凭据 / 配置 / 缓存 / 出站通道隔离；Runtime 不读不缓存不转发聊天 Key；节点凭据 / 配对秘密 / 主机私钥独立存储 | 通过 | P0 §2.2.1、§5.2、§5.9.3 码 20、FT-C06/C07/C10；ADR-015；learning-sync §9.2/9.3；backup §6.4 |
| V2 | DeepChat/Web 独占学习状态与制卡；Runtime 不直读直写 IndexedDB、不建第二套 SRS、P0 不迁移不双写 | 通过 | P0 §2.2.2/2.2.5、§1.4；ADR-014；repo-baseline |
| V3 | Claude Code / Codex / Gemini / agy / DSH 各自独立 Adapter；dsh-go 排除；零自动换账号 / Provider / 工具通道；DSH 可选非核心 | 通过 | P0 §2.2.6、§5.2.1 AdapterId 闭集、§7.2；ADR-015；runtime-capabilities §3A；learning-sync §9.3 |
| V4 | 工具单 owner：单会话单 owner；显式切换；`OWNER_CONFLICT` 拒绝切换、状态不变、不进阻塞态；401/403/能力冲突/进程丢失转 `OWNER_BLOCKED`；超时/通道不可用保持当前 owner | 通过 | P0 §5.4 规则 3/4、FT-D01–D16；ADR-016 结论与复评条件；learning-sync §8.2/8.3 |
| V5 | 双轨卡反伪造：`sourceKind` 只由受控事件赋值；模型自称用户要求不得置 `user_explicit`；AI 稿一律进 Inbox；批量整批原子；删除级联；旧聊天策略不外推 | 通过 | P0 §5.8、§6.4、FT-J01–J09；ADR-022；learning-sync §5.3 |
| V6 | LogicalRun/Attempt 幂等：在途复用拒绝、已完成复用拒绝、不二次结算 / 不重复扣费 / 不重复写下游；崩溃后恢复在途态不二次结算 | 通过 | P0 §6.1.3、FT-G10/G11；ADR-020 结论 3；learning-sync §8.5 |
| V7 | 公网上传 / 付费 / 不可撤销动作：未授权公开改道私有或阻断；预算 + TTL 触顶阻断；备胎仅预授权；备份不撤回已发生泄露与扣费 | 通过 | P0 §6.5.2、§7.4、FT-I07/I08；ADR-021 结论 5；backup §3.3 |
| V8 | 备份 / 检查点 fail-closed：兜底未就位阻断破坏性动作；配额耗尽不删在用副本；路径归一化、符号链接不跟随、秘密不入备份；未跟踪文件不静默覆盖 | 通过 | P0 §6.5.1、FT-I01/I03/I04/I05/I13；backup §6.1/6.2/6.3/6.4；ADR-021 结论 4/6 |
| V9 | E2EE 默认关闭；字段白名单打包；审计 / 队列态 / 未封存瞬态 / 附件二进制不同步；账号元数据打包前剥离；分叉人工、不静默 LWW | 通过 | P0 §5.11、§2.2.9；ADR-018；learning-sync §7.1/7.2/7.4/7.5 |
| V10 | vLLM 证据层级：A 本机机制 / B 395 压测 / C 临时云；CPU / llama.cpp 单请求结果不得冒充 GPU 多并发证据；未取得 395/vLLM 真机证据不宣称闭环 | 通过 | P0 §6.6、§11.4；ADR-019/024；desktop-vllm §3.5/§4/§5.5/5.7 |
| V11 | 旧 ADR 仅头部 R2 修订说明（017/019），历史结论未静默回改；supersede 仅 ADR-022 有限拆分 017 闸门范围 | 通过 | decisions.md ADR-017 头注 :462、ADR-019 头注 :554、ADR-022 结论 4 :693 |
| V12 | fork / PR 纪律：origin 只读、fork 可推、特性分支只推 fork、不直推 main、不自行 merge、owner 审查后合并 | 通过 | P0 §10.3；ADR-014 边界 |
| V13 | 证据分层不伪造：P0 最高 L2（本地 Fake 探针）；L3+ 真机 / 真实模型 / GPU 不写成通过 | 通过 | P0 §9.2、§10.1.3、§8.5；ADR-019 结论 5 |
| V14 | 依赖注入 provenance：上游 durable `completed` 才注入；自然语言「等一下」不构成依赖；DAG 缺依赖 / 失败 / 环 / 重复键 / 自依赖启动前 fail-closed | 通过 | P0 §6.1.2、FT-G02–G09；ADR-020 结论 2；codepilot CP-F17/F18 |
| V15 | 深度 / 并发上界：P0 深度 ≤1、在途并发 ≤2，超界 `SCHEDULE_LIMIT_EXCEEDED`；数值为对标上界，不照搬外部常量 | 通过 | P0 §6.1.2 :1265、FT-G14；ADR-020 结论 3；codepilot CP-F36/F37 |

## 3. Findings

### Blocker

无。

### Major

#### M1 ADR-021 / ADR-024 在 P0 概览与 trace 矩阵中编号互换，双向追踪断链

- **位置**：
  - `decisions.md` 实际主题：ADR-021 = 单份滚动物理备份 + 不可撤销安全替身（:640）；ADR-024 = vLLM A/B/C 分层实验路径（:757）。
  - P0 §4.2 概览：:202 把 ADR-021 标注为「编排 DAG、LogicalRun/Attempt、节点租约与孤儿回收」；:205 把 ADR-024 标注为「备份 / 检查点 / 不可撤销动作回滚契约」。
  - P0 §12.1 正向矩阵：NODE-01 → `ADR-023、ADR-021`（:1849）；AUTO-01 → `ADR-024、ADR-021`（:1850）；BAK-01 → `ADR-024`（:1851）；ORCH-01 → `ADR-021、ADR-020`（:1859）；VLLM-01 → 仅 `ADR-019`（:1858，缺 024）。
- **场景**：PR1–PR3 切片、错误码 / FT 反查、owner 审批闸门按矩阵归属 ADR；当前映射把备份契约挂到 vLLM 提案、把 DAG 编排挂到备份提案。
- **失败路径**：① §12.2 反向检查规则 1/5（ADR 反查工作项 / 断链判定）机械核对失败；② 备份 / 不可撤销门禁在 ADR 落稿时归错议题，复评条件与回退口径错位；③ vLLM A/B/C 分层（024）在 P0 矩阵无归属，其证据边界与预算 TTL 兜底找不到 P0 落点。
- **精确修复建议**：按 decisions.md 实际主题回填 §4.2 与 §12.1——ORCH-01 / DAG 编排 / LogicalRun-Attempt → ADR-020；NODE-01 节点租约 / 孤儿 → ADR-023；BAK-01 与 AUTO-01 备份 / 检查点 / 不可撤销替身 → ADR-021；VLLM-01 → ADR-019 + ADR-024；删除 §4.2 中 021/024 的互换标题。回填后跑 §12.4 双向 trace 自动核对，14 需求行 ADR 非空且反查闭合。

#### M2 节点 / 设备枚举闭集 P0 与 ADR-023、backup 调研、主计划不一致

- **位置**：
  - `deviceKind`：P0 :954 `windows_front / remote_node / local_sidecar / macos_reserved`；ADR-023 结论 2 :728、backup §2.1 :79、主计划 G5 :31 为 `windows_primary / remote_exec_node / local_sidecar / macos_air_m3`。
  - `role`：P0 :955 `controller / controller_and_node / executor`；ADR-023 :728、backup :79、主计划 :31 为 `controller / node / controller_and_node`。
- **场景**：ExecutionNode Schema 冻结闭集；Fake Node 登记 / 派发探针按闭集拒绝。
- **失败路径**：两套枚举并存时，按 ADR 方向产生的节点登记消息在 P0 契约下被 `CONTRACT_ENUM_UNKNOWN` 拒绝，或反之；role 与 deviceKind 解耦纪律（ADR-023 结论 2）在字段层无法机械校验。
- **精确修复建议**：以 ADR-023 / 主计划口径为准统一 P0 枚举值（`windows_primary / remote_exec_node / local_sidecar / macos_air_m3`；`controller / node / controller_and_node`）；若 P0 有意保留简化别名，须在字段表显式标注映射关系，不得静默二选一。同步复核 FT-H01 登记断言取值。

#### M3 节点 / 配对 / 租约状态机枚举 P0 与 backup 调研 §4 不一致，关键孤儿 / hold 态无落点

- **位置**：
  - ExecutionNode.status：P0 :956 `offline / pairing / online / blocked / revoked`；backup §4.4 :305 `registered / online / offline / orphaned / decommissioned`。
  - NodePairing.status：P0 :969 `pending / confirmed / rejected / expired / revoked`；backup §4.5 :312 `initiated / awaiting_confirm / paired / pairing_rejected / pairing_expired / revoked`。
  - NodeLease.status：P0 :988 `active / expired / released / reclaimed`；backup §4.6 :233/:319 `proposed / leased / running / released / expired / revoked / requeued / hold`。
- **场景**：掉线 / 合盖 / 重启后的孤儿判定与不可重派任务 hold 处置（FT-H05/H07/H08/H11）。
- **失败路径**：① P0 契约无 `orphaned` 态，孤儿租约巡检结果无状态可落；② 不可重派任务掉线后应处 `hold`（backup §3.6 :237、ADR-023 结论 3），P0 租约枚举无 `hold`，`TASK_NOT_RECLAIMABLE` 处置只能落到 `reclaimed` 之外的未定义态；③ 配对 `awaiting_confirm` 中间态与指纹不匹配拒绝口径在 P0 无对应值。
- **精确修复建议**：统一四文档状态闭集与迁移图；P0 至少补齐 `orphaned`、`hold`、`requeued`、`revoked` 语义落点（或在 backup 调研侧标注 P0 简化替代并说明差异理由）；FT-H 组每条断言的目标状态值必须与冻结枚举一致。

#### M4 备份保留份数与检查点配额与 ADR-021 结论 2 / backup §6.2 直接矛盾

- **位置**：
  - ADR-021 结论 2 :649：外部物理备份默认同一时刻保留一份有效滚动副本；backup §6.2 :364：外部备份 20 GiB / TTL 30 天按 `target` 槽位滚动、无保留份数；检查点 10 GiB / 最多 20 个 / TTL 30 天。
  - P0 BackupRecord.quota :1011 `{ maxBytes: 21474836480, maxAgeMs: 2592000000, retainedCount: 10 }`；§6.5.1 :1332「默认 10 份 / 20 GiB / 30 天」；FT-I12 :1722「20 GiB / 30 天 / 10 GiB / 20 个 / 8 GiB 检查点」。
- **场景**：备份淘汰策略与配额耗尽 fail-closed 断言基线。
- **失败路径**：① `retainedCount:10` 与「一份有效滚动副本」结论冲突，淘汰行为两套口径；② 检查点配额「8 GiB」在 ADR / 调研中均无来源，FT-I12 固化错误默认值；③ 双轨配额互不挤占纪律（backup §6.2）在 P0 单一 quota 对象中未分离。
- **精确修复建议**：BackupRecord 配额去除 `retainedCount:10`，改为按 `target` 槽位单份滚动口径；WorkspaceCheckpoint 配额独立落 10 GiB / 20 个 / 30 天；FT-I12 断言数值对齐；区分外部备份轨与检查点轨配额，互不挤占。

#### M5 不可撤销动作 A0–A5 类别语义 P0 与 ADR-021 / backup §3.3 错位，备份门禁触发类别可能落空

- **位置**：
  - P0 :1031 / §6.5.2 表 :1342–1347：`A2_local_irreversible / A3_deploy_remote / A4_paid_external / A5_public_network`。
  - ADR-021 结论 1 :648：A2 工作区外物理目标 / A3 环境配置 / A4 不可撤销外部 / A5 依赖镜像拉取；backup §3.3 :159 actionKind 闭集 `public_upload / publish_release / external_pr / paid_api_call / cloud_gpu_alloc / dependency_install / container_pull`。
- **场景**：策略裁决纯函数按类别勾选 requiresBackup / requiresCheckpoint / 预授权 / 预算 / 暴露授权。
- **失败路径**：① 环境 / 宿主配置变更（ADR 口径 A3）在 P0 类别中无对应项，其「先导出原副本」门禁无触发位；② 依赖 / 镜像拉取（ADR 口径 A5）在 P0 被归为公网类，门禁要求被抬高或放错；③ 公网上传在 P0 为 A5、在 ADR 口径散见 A4/A5，改道私有 / 扫密兜底的类别归属不清。
- **精确修复建议**：动作类别语义与 ADR-021 结论 1 对齐；actionKind 闭集落入 `IrreversibleActionPolicy` DTO；逐类别固定备份 / 检查点 / 预授权 / 预算 / 暴露门禁清单，FT-I10 类别断言与冻结枚举一致。

#### M6 备份 / 检查点 / 恢复记录字段与状态机 P0 与 backup §3.1/3.2/3.7/4.1/4.7 漂移

- **位置**：
  - BackupRecord.status：P0 :1004 `capture / recorded / capture_failed / evicted`；backup §4.1 :283 九态 `pending / capturing / recorded / capture_failed / restoring / restored / restore_failed / superseded / cleaned`。
  - BackupRecord.kind：P0 :1005 `physical_snapshot / workspace_checkpoint`；backup §3.1 :108 `out_of_workspace_physical / env_config_export`。
  - 溯源字段：P0 BackupRecord 缺 `runId` / `retention`（slot/generation/supersedes/expiresAt）/ `coverage`（added/overwritten/deleted/untrackedIncluded）/ `redirectTarget` 等调研 §3.1 字段；WorkspaceCheckpoint 缺状态机字段（backup §4.2 `created/committed/prunable/pruned/reverted`）。
  - RecoveryRecord：P0 :1047 `pending / confirmed / applied / conflict / rolled_back`；backup §4.7 :263 `planned / verifying / applied / failed / conflicted`；conflictKind P0 :1048 `drift / symlink / permission / missing / unknown_change` vs backup :262 `target_drift / symlink_changed / permission / path_missing / unknown_change`；overwritePolicy P0 :1049 `refuse / confirm_required / explicit_confirm` vs backup :261 `abort / preserve / explicit_confirm`。
- **场景**：恢复冲突处置、回滚记录留痕与 FT-I05/I06/I11 断言。
- **失败路径**：① 恢复中 / 已恢复 / 恢复失败 / 被取代 / 已清理等备份生命周期在 P0 无状态落点；② 未跟踪私人文件是否被纳入备份清单无字段承载，旧文件保护断言（FT-I05）无数据依据；③ 冲突类别名两套，RESTORE_CONFLICT 处置路径（abort / preserve / explicit_confirm）在 P0 无对应值。
- **精确修复建议**：以 backup §3/§4 候选契约为基准回填 P0 字段表、状态枚举与冲突分类；或在调研侧逐条标注 P0 简化替代及保留理由；恢复记录须保留触发原因（回滚 / 手动 / 孤儿回收 / 动作失败）与保留清单 `preserveList` 落点。

### Minor

#### m1 备胎链首环 `same_role_alt` 在 P0 与 learning-sync 顺序中省略

- **位置**：P0 §6.2 :1289「已声明的便宜 API → 本地 / 离线 → 标记跳过」；learning-sync §8.5 :489 同。
- **对照**：ADR-020 结论 5 :608、backup §3.3 :165 / FT-BK18 :495 顺序为 `same_role_alt → declared_cheap_api → local → skip`。
- **修复建议**：P0 与 learning-sync 补齐同角色预授权备胎首环，顺序与 ADR-020 一致；FT-D12/FT-I08 备胎链断言覆盖四环节点。

#### m2 FT-F14 墓碑编号 T1/T2 标注对调（沿用前轮未修）

- **位置**：P0 FT-F14 :1666「旧 restoreOf 对 T2」；按安全设计 B6 与规则，首次删除为 T1、再次删除 T2，被取代的旧墓碑是 T1。
- **修复建议**：改为「旧 restoreOf 对 T1（T2 为当前活动墓碑）」。

#### m3 LOCAL-01 的 ADR 归属缺 ADR-023

- **位置**：P0 §12.1 :1857 LOCAL-01 → ADR-019；ADR-023 结论 5 :731 含本地陪练模型默认关闭 / 显式开启后下载校验口径。
- **修复建议**：LOCAL-01 矩阵双挂 ADR-023（本地模型开关纪律），与主计划 C18 :76 口径对齐。

#### m4 P0 :547 遗留「master 侧由作者修正」过时注记

- **位置**：P0 §5.4 规则 4 `OWNER_CONFLICT` 行 :547；主计划 §8.2.1 已对齐「拒绝切换、状态不变、不转阻塞」口径。
- **修复建议**：删除该待修正注记，避免后续审核误判主计划仍有未对齐项。

#### m5 backup 调研 FT-BK 编号与 P0 FT-I 组的映射未在 trace 登记

- **位置**：backup §10 使用 FT-BK01–BK18；P0 §9.3 重编号为 FT-I01–I14。
- **修复建议**：在 §12.3 或附录 B 补 BK→I 编号对照，保证调研用例与 P0 矩阵可双向反查。

#### m6 P0 BackupRecord 未区分环境配置导出备份，与 ADR-021 结论 3 缺口径

- **位置**：P0 :1005 kind 闭集；ADR-021 结论 3 :650「受管 WSL2/容器环境做环境快照；确需改动宿主环境时，先导出原副本」。
- **修复建议**：备份 kind 闭集补 `env_config_export`（或明确该类回退走检查点 / 另案设计并在 §11.3 登记）。

## 4. 待补审与后续跟踪

1. **主计划 delta**：master 分块修订完成后，需补审其本轮新增章节（DAG / 节点 / 备份 / 拓扑口径）与 P0、ADR-020–024 的一致性；本报告结论不覆盖主计划未修订部分。
2. M1–M6 修复后，下一轮复核重点：trace 双向闭合、枚举 / 状态机四文档一致、配额默认值与 FT 断言对齐、动作类别门禁清单。
3. 本轮未发现凭据混用、人工确认绕过、工具双 owner、越权出站或伪闭环声称；V1–V15 不变量在已审范围内成立。

## 5. 审核结论

P0 契约冻结层与 ADR-021/023/024、backup 调研之间存在 6 项 Major 级矛盾：trace 矩阵 ADR 编号互换、节点 / 设备枚举与状态机漂移、备份保留份数与配额冲突、不可撤销动作类别错位、备份 / 恢复记录契约漂移。上述问题会导致 PR 切片归属错位、状态机无落点、备份 / 门禁断言基线不一致，属可导致返工的契约矛盾；按本轮判定口径，Major 未闭环前不予 PASS。

VERDICT: REWORK
