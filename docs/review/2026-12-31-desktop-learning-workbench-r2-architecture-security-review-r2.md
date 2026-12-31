# 桌面学习工作台 R2 独立架构与安全审核报告（r2，返工后复核）

- 审核日期：2026-12-31（Asia/Shanghai）
- 审核身份：独立架构 / 账号工具冲突 / 同步安全审核者；未参与本轮撰写，独立审核不等于 owner 批准。
- 审核纪律：只读复核；未修改任何被审文档、未写产品 / 探针代码、未运行第三方代码、未登录、未读凭据、未做 git 写操作。
- **总计划状态：`2026-12-31-desktop-learning-workbench-master-plan.md` 本轮已完成（935 行），纳入本次总审；R1 报告中「总计划 delta 待补审」项已关闭。**

## 1. 审核范围与被审文档

| 文档 | 行数（本轮实测） | 审核状态 |
|---|---|---|
| `docs/2026-12-31-desktop-learning-workbench-master-plan.md` | 935 | 已纳入总审，与 P0 / ADR-020–024 逐条对照 |
| `docs/2026-12-31-desktop-learning-workbench-p0-execution-plan.md` | 2041 | 已完整复核（R1 为 1912 行，本轮 +129 行） |
| `docs/decisions.md`（ADR-001–013 历史原文；ADR-014–019、020–024 Proposed） | 799 | 已复核 ADR-014–024 与 R2 修订说明 |
| `research/desktop-learning-workbench/repo-baseline.md` | 298 | 对照无漂移 |
| `research/desktop-learning-workbench/runtime-capabilities.md` | 532 | 已复核事实分层与 Adapter / DSH 边界 |
| `research/desktop-learning-workbench/desktop-vllm-capabilities.md` | 263 | 已复核 A/B/C 分层与证据边界 |
| `research/desktop-learning-workbench/learning-sync-security-design.md` | 737 | 已复核 |
| `research/desktop-learning-workbench/codepilot-orchestration-node-benchmark.md` | 328 | 已复核 DAG / 路由 / 孤儿对标边界 |
| `research/desktop-learning-workbench/autonomous-execution-backup-design.md` | 596 | 已复核节点 / 备份 / 不可撤销契约候选 |

复核基准：R1 报告 `2026-12-31-desktop-learning-workbench-r2-architecture-security-review-r1.md`（VERDICT: REWORK，6 Major M1–M6、6 Minor m1–m6）。

## 2. R1 Findings 逐条核销

### 2.1 Major（M1–M6）

#### M1 ADR-021 / ADR-024 编号互换、双向追踪断链 —— **CLOSED**

- **R1 问题**：P0 §4.2 概览与 §12.1 矩阵把 021（备份 / 不可撤销替身）与 024（vLLM A/B/C）标题 / 归属标反，NODE/AUTO/BAK/ORCH/VLLM 归属错位。
- **本轮核对**：
  - decisions.md 实际主题锚点：ADR-020 :596（DAG + 角色路由备胎）、ADR-021 :640（单份滚动物理备份 + 不可撤销替身）、ADR-022 :680（双轨卡）、ADR-023 :719（Windows 主前台 + 395 节点 + Mac 预留）、ADR-024 :757（vLLM A/B/C 分层）。
  - P0 §4.2 概览 :201–205 标题已与 decisions 对齐。
  - P0 §12.1 正向矩阵：:1943 NODE-01 → ADR-023；:1944 AUTO-01 → ADR-021、ADR-020；:1945 BAK-01 → ADR-021；:1953 ORCH-01 → ADR-020；:1952 VLLM-01 → ADR-019、ADR-024；:1951 LOCAL-01 → ADR-019、ADR-023。
  - master §12.1 需求行矩阵 :802–815 与 P0 同口径；ADR 双向 trace 规则见 P0 §12.2 :1958–1962（ADR 反查 / 工作项反查 / 错误码反查 / FT 反查 / 缺口判定）。
- **结论**：trace 双向闭合，备份契约归 021、vLLM 分层归 024、DAG 编排归 020，归属错位已消除。

#### M2 节点 / 设备枚举闭集不一致 —— **CLOSED**

- **R1 问题**：P0 用 `windows_front / remote_node / executor` 等旧枚举，与 ADR-023、backup §2.1、master G5 不符。
- **本轮核对**：P0 `ExecutionNode` :954 `deviceKind = windows_primary / remote_exec_node / local_sidecar / macos_air_m3`（`macos_air_m3` 标 `reserved`、不列当前验收）；:955 `role = controller / node / controller_and_node`，并注明 role 与 deviceKind 解耦、互不推断。与 ADR-023 结论 2 :728、backup §2.1 :79、master G5 :31 一致。
- **结论**：枚举闭集四文档一致，解耦纪律在字段层可机械校验。

#### M3 节点 / 配对 / 租约状态机漂移、孤儿 / hold 态无落点 —— **CLOSED**

- **R1 问题**：P0 缺 `orphaned / hold / requeued / revoked / awaiting_confirm` 等态，不可重派任务掉线后无状态可落。
- **本轮核对**：
  - `ExecutionNode.status` :962：`registered / online / offline / orphaned / decommissioned`；迁移闭集 §6.3.1 :1347–1356。
  - `NodePairing.status` :972：`initiated / awaiting_confirm / paired / pairing_rejected / pairing_expired / revoked`；迁移闭集 :1359–1367。
  - `NodeLease.status` :1002：`proposed / leased / running / released / expired / revoked / requeued / hold`；迁移闭集 :1369–1385。
  - 不可重派分类：`orphanPolicy` :1006 `{ reclaimable, onExpire: requeue|hold }`；仅 `idempotent_read / build_test` 可 `reclaimable=true`；Task `status` 枚举 :1124 已补 `held`；错误码 43 `TASK_NOT_RECLAIMABLE` :867（租约 `hold`、任务 `status=held`、人工介入、不自动重派、不可被新租约抢占）。
  - FT-H07 :1794（可重派类复用幂等键新租约、`requeued`）、FT-H08 :1795（不可重派类 `hold` + 人工）；重启 / 合盖 / 孤儿恢复口径 :1385（在途不自动续接，人工确认后续接，掉线期间不续发新任务）。
  - 配对秘密 / 主机私钥独立存储、不进节点记录 / 审计 / 同步包：:988 段尾注。
- **结论**：状态闭集与 backup §4.4/4.5/4.6、ADR-023 结论 3 对齐；孤儿回收与 hold 处置有落点、有断言。

#### M4 备份保留份数 / 检查点配额与 ADR-021 矛盾 —— **CLOSED**

- **R1 问题**：BackupRecord.quota 带 `retainedCount:10` 与「一份有效滚动副本」冲突；检查点配额「8 GiB」无来源；双轨配额未分离。
- **本轮核对**：
  - `BackupRecord.quota` :1037：`{ maxBytes: 21474836480, maxAgeMs: 2592000000 }`（20 GiB / TTL 30 天），**无保留份数字段**；按 `target` 槽位滚动，淘汰只作用于 `superseded` / 到期非活动副本，至少保留当前有效副本。
  - `WorkspaceCheckpoint.quota` :1055：`{ maxBytes: 10737418240, maxCount: 20, maxAgeMs: 2592000000 }`（10 GiB / 最多 20 个 / TTL 30 天），与外部备份轨配额互不挤占；:1017 头注明确两轨独立、互不挤占。
  - FT-I12 :1816 分轨固化：外部备份 20 GiB / 30 天、检查点 10 GiB / 20 个 / 30 天；本地陪练模型权重 8 GiB 单列 FT-I14 :1818，明确**不进备份 / 检查点配额**（:1450、:1454）。8 GiB 原属本地模型权重上限（backup §9/§14 :459/:484/:567/:585），不再被误记为检查点配额。
- **结论**：单份滚动口径、双轨配额分离、FT 断言数值均与 ADR-021 结论 2/6 :649/:653、backup §6.2 :364–365 一致。

#### M5 不可撤销动作 A0–A5 类别语义错位 —— **CLOSED**

- **R1 问题**：P0 类别名 `A2_local_irreversible / A3_deploy_remote / A4_paid_external / A5_public_network` 与 ADR-021 结论 1 及 backup §3.3 actionKind 闭集错位，环境配置 / 依赖拉取门禁可能落空。
- **本轮核对**：
  - `IrreversibleActionPolicy.actionKind` :1067 闭集：`public_upload / publish_release / external_pr / paid_api_call / cloud_gpu_alloc / dependency_install / container_pull`，闭集外拒绝。
  - `actionClass` :1068：`A0 / A1 / A2 / A3 / A4 / A5`；§6.5.2 裁决表 :1420–1429 与 ADR-021 结论 1 :648 对齐：
    - A0 只读（无 actionKind）；A1 工作区代码变更（走检查点轨）；A2 工作区外物理目标（`out_of_workspace_physical`）；A3 环境配置（`env_config_export`）；A4 不可撤销外部（公网上传 / 发布 / 外部 PR / 付费 API / 云 GPU）；A5 依赖 / 镜像拉取。
  - 逐类别固定备份 / 检查点 / 预授权 / 预算 / 暴露门禁清单；前置顺序 :1430（动作分类 → 策略裁决 → 兜底就位 → 租约派发 → 结果校验回注 → 结算留痕）；FT-I10 类别断言 :1810 区间。
- **结论**：环境配置变更（A3）有 `env_config_export` 原副本门禁；依赖 / 镜像拉取（A5）白名单 / 预算 / 扫密门禁；公网动作归 A4，改道私有 / 扫密兜底归属清晰。

#### M6 备份 / 检查点 / 恢复记录字段与状态机漂移 —— **CLOSED**

- **R1 问题**：BackupRecord.status/kind 与 backup §4.1/§3.1 不符；缺 runId / retention / coverage 等溯源字段；RecoveryRecord 状态 / 冲突类别 / 处置枚举两套口径。
- **本轮核对**：
  - `BackupRecord` :1023–1039：status 九态 `pending / capturing / recorded / capture_failed / restoring / restored / restore_failed / superseded / cleaned`（:1030，迁移图 §6.5.1 :1417–1420）；kind `out_of_workspace_physical / env_config_export`（:1025）；溯源字段 `runId` :1024、`coverage` :1029（added/overwritten/deleted/untrackedIncluded）、`retention` :1031（slot/generation/supersedes/expiresAt）、`restoreRef`、`triggeredBy`、`sourceHash/contentHash` 齐备。
  - `WorkspaceCheckpoint` :1045–1059：status `created / committed / prunable / pruned / reverted`（:1052，未 committed 不得作为回滚来源）；`oldUntrackedManifest` / `additions` / `overwrites` / `revertPlan` / `parentCheckpointId` 齐备。
  - `RecoveryRecord` :1087–1098：status `planned / verifying / applied / failed / conflicted`（:1093）；conflictKind `target_drift / symlink_changed / permission / path_missing / unknown_change`（:1092）；resolution `abort / preserve / explicit_confirm`（:1092）；trigger.reason `rollback / manual_restore / orphan_reclaim / action_failure`（:1089）；`plan.preserveList` :1091 条目不被回滚覆盖；§6.5.3 :1432–1437 逐类别处置口径与 backup §3.7 :261–263 一致。
- **结论**：恢复冲突分类、处置闭集、触发原因与保留清单均有落点；旧未跟踪文件保护断言（FT-I05）有数据依据。

### 2.2 Minor（m1–m6）

| 编号 | R1 问题 | 本轮核对 | 状态 |
|---|---|---|---|
| m1 | 备胎链首环 `same_role_alt` 在 P0 与 learning-sync 省略 | P0 §6.2 :1337 四环 `same_role_alt → declared_cheap_api → local（仅显式开启）→ skip`；FT-I08 :1812 覆盖四环；learning-sync §8.5 :494、不变量 A14 :621、B9 :635 同序；ADR-020 结论 5 :608、backup §3.3 :165 一致；策略生成时冻结、运行中不得追加未授权备胎 | **CLOSED** |
| m2 | FT-F14 墓碑编号 T1/T2 标注对调 | FT-F14 :1760 已改「旧 restoreOf 对 T1（T2 为当前活动墓碑）」；查无 / 类型不匹配 / 已取代 / 已清理 / 非活动 / 向量未支配统一 `RESTORE_INVALID`（码 28 :852） | **CLOSED** |
| m3 | LOCAL-01 缺挂 ADR-023 | P0 §12.1 :1951 LOCAL-01 → ADR-019、ADR-023；与 master C18 :76 一致 | **CLOSED** |
| m4 | P0 :547 遗留「master 侧由作者修正」过时注记 | P0 §5.4 规则 4 :547、错误码 18 :842、审计 outcome :932、异常表 E-15 :1507、FT-D08 :1715 口径均为「拒绝切换、状态不变、不转 OWNER_BLOCKED、审计 denied」；master §8.2.1 :449–460、§8.3 :479 同口径；过时注记已删除，全文无「待 R3/R4 轮次状态句」遗留（:219、:2005 为已闭环项说明） | **CLOSED** |
| m5 | backup FT-BK 与 P0 FT-I 编号映射未登记 | P0 附录 C :2009–2041 补 BK01–BK27 ↔ P0 FT / 验证层级对照；不能映射到 L1/L2 的 BK 项标 L3/L4/L5 真实验证，不虚映射（BK21–BK26 标「无 P0 FT」） | **CLOSED** |
| m6 | BackupRecord kind 未区分环境配置导出 | :1025 kind 闭集已补 `env_config_export`；A3 行 :1425 门禁挂 `env_config_export` 原副本 `recorded` | **CLOSED** |

## 3. 不变量回归核对（R1 V1–V15）

| # | 不变量 | 本轮结论 | 证据落点 |
|---|---|---|---|
| V1 | 普通聊天 BYOK 与 Runtime 凭据 / 配置 / 缓存 / 出站隔离；节点凭据 / 配对秘密 / 主机私钥独立存储 | 未回退 | P0 §5.2、:1339、FT-C06/C07/C10；master §7.3 :402–406；ADR-015；learning-sync §9.2/9.3；backup §6.4 |
| V2 | DeepChat/Web 独占学习状态与制卡；Runtime 不直读直写 IndexedDB、不建第二套 SRS、P0 不迁移不双写 | 未回退 | master N2/N3 :42；repo-baseline §1.5.4 :140/:153/:155；P0 §5.11 头注 :1196 |
| V3 | Claude Code / Codex / Gemini CLI / agy / DSH 各自独立 Adapter；dsh-go 排除；零自动换账号 / Provider / 通道 | 未回退 | P0 AdapterId 闭集 :456/:486/:1146/:1271；master §7.4 :408–421；runtime-capabilities §4；DSH 可选非核心 |
| V4 | 工具单 owner：显式切换；`OWNER_CONFLICT` 拒绝切换、状态不变、不进阻塞态；401/403/能力冲突 / 进程丢失转 `OWNER_BLOCKED`；超时 / 通道不可用保持当前 owner | 未回退 | P0 §5.4 :539–549；master §8.2.1/8.3 :449–478；FT-D01–D16；ADR-016 |
| V5 | 双轨卡反伪造：`sourceKind` 只由受控事件赋值；模型自称 / 网页 / 扫描 / AI 输出不得置 `user_explicit`；AI 稿一律进 Inbox；批量整批原子；删除级联；旧链不外推 | 未回退 | P0 §5.8、§6.4 :1387–1396；FT-J01–J09；ADR-022；master §9.1/9.4 :498；chainKind 三链隔离 :575 |
| V6 | LogicalRun/Attempt 幂等：在途复用拒绝、已完成复用拒绝、不二次结算 / 不重复扣费 / 不重复写下游；崩溃恢复在途态不二次结算 | 未回退 | P0 §6.1.3 :1179–1186；FT-G10/G11；ADR-020 结论 3；码 26/27 `LOGICAL_RUN_STILL_RUNNING / ALREADY_COMPLETED` |
| V7 | 公网上传 / 付费 / 不可撤销动作：未授权公开改道私有或阻断；预算 + TTL 触顶阻断；备胎仅预授权；备份不撤回已发生泄露与扣费 | 未回退 | P0 §6.5.2 :1420–1431、§7.4；FT-I07/I08；ADR-021 结论 5；backup §3.3 |
| V8 | 备份 / 检查点 fail-closed：兜底未就位阻断破坏性动作；配额耗尽不删在用副本；路径归一化 / 符号链接不跟随 / 秘密不入备份；未跟踪文件不静默覆盖 | 未回退 | P0 §6.5.1 :1422–1427；FT-I01/I03/I04/I05/I13；ADR-021 结论 4/6；backup §6.1–6.4 |
| V9 | E2EE 默认关闭；字段白名单打包；审计 / 队列态 / 未封存瞬态 / 附件二进制不同步；账号元数据打包前剥离；分叉人工、不静默 LWW | 未回退 | P0 §5.11 :1196–1265、FT-F06/F11；master §10.1/10.2/10.3 :548–579；ADR-018；learning-sync §7.1/7.2/7.4/7.5 |
| V10 | vLLM 证据层级：A 本机机制 / B 395 压测 / C 临时云；CPU / llama.cpp 单请求结果不得冒充 GPU 多并发证据；未取得真机证据不宣称闭环 | 未回退 | P0 §6.6 :1448–1455；master G8 :33、§14 P4 :786；ADR-019/024；desktop-vllm §0/§3.5/§5.7 |
| V11 | 旧 ADR 仅头部 R2 修订说明，历史结论未静默回改；supersede 范围有限 | 未回退 | decisions ADR-014 头注 :310、ADR-015 :359、ADR-016 :408、ADR-017 :462；ADR-022 有限拆分 017 闸门范围；repo-baseline 旧 ADR 复评表 :210–217 |
| V12 | fork / PR 纪律：origin 只读、fork 可推、特性分支只推 fork、不直推 main、不自行 merge、owner 审查后合并 | 未回退 | P0 §1.1 :27、§10.3；基线 commit :24；ADR-014 边界 |
| V13 | 证据分层不伪造：P0 最高 L2（本地 Fake 探针）；L3+ 真机 / 真实模型 / GPU 不写成通过 | 未回退 | P0 §9.2、§10.1.3、附录 C；master §13 门禁 :692–701；ADR-019 结论 5 |
| V14 | 依赖注入 provenance：上游 durable `completed` 才注入；自然语言「等一下」不构成依赖；DAG 缺依赖 / 失败 / 环 / 重复键 / 自依赖启动前 fail-closed | 未回退 | P0 §6.1.2 :1119–1121、:1170–1176；FT-G02–G09；ADR-020 结论 2；codepilot CP-F17/F18 |
| V15 | 深度 / 并发上界：P0 深度 ≤1、在途并发 ≤2，超界 `SCHEDULE_LIMIT_EXCEEDED`；数值为对标上界，不照搬外部常量 | 未回退 | P0 §6.1.2 :1171；FT-G14；codepilot CP-F36/F37（源码常量位置未证实，列入 §9 探针清单） |

## 4. 新回归检查（本轮 P0 +129 行、master 935 行）

1. **四环 fallback 与 owner 仲裁边界**：备胎链仅在同逻辑 Run 同角色预授权范围内；备胎不改变会话工具 owner 归属（P0 :1339）；跨角色 / 未授权候选不被选中；`ROUTE_MISMATCH` 终止 attempt、不冒充承接（P0 :1335；master §7.4 :411）。无新自动漂移通道。
2. **ADR 双向 trace**：§12.2 五向反查规则齐备；§12.4 自动核对（错误码闭集、FT 编号连续、trace 双向）可机械执行；实测错误码 47 条、FT 130 条（A17/B7/C11/D16/E13/F14/G17/H12/I14/J9），与 §12.4 :1974–1977 口径一致。
3. **BK→I 映射**：附录 C 27 条 BK 用例逐条映射 P0 FT 或标 L3/L4/L5 真实验证；BK21–BK26 不虚映射到 L1/L2。
4. **双轨卡与 BYOK/E2EE 不变量未回退**：见 §3 V5/V1/V9。chainKind 三链 `legacy_chat / legacy_learning / runtime_learning` 隔离（P0 :575、FT-A17）；旧 digest / 旧自动成卡不被 `runtime_learning` 触发。
5. **备份九态 / 单份滚动 / 检查点配额 / A0–A5 / Recovery 字段**：见 M4/M5/M6 核销；备份前置门禁 A2/A3/A4/A5 未就位 `BACKUP_FAILED` fail-closed（:1424）；配额耗尽 `BACKUP_QUOTA_EXHAUSTED` 不删在用副本（:1425）。
6. **同步规则**：versionVector 缺分量按 0（:1264）；incoming/current 严格支配 / 等值 / 不可比分叉方向无歧义（:1265）；活动墓碑唯一、普通 update 支配墓碑也不复活（:1215–1216、FT-F09 :1755）；队列五态 `pending / applied / conflict / quarantined / cancelled`（:1247）；空向量禁入队 / 信封（:1260）；账号元数据打包前剥离、信封夹带 `CONTRACT_FIELD_UNKNOWN`（:1259、FT-F06 :1752）。
7. **P0–P5 门禁与依赖**：master §14 :774–787 阶段依赖不得越序（P2 不早于 P1、P3 不早于 P0 契约、P4 不早于 P2、P5 不早于 P3）；P1/P2 新实体仅限内存 / fixtures、持久化落点与 additive schema 另批（N3 :42、:783–785）；回退兼容为纯新增目录、删除即回退（P0 §8.2/8.3 :1556/:1595）。
8. **远程 GPU 结论未过度声称**：全部文档明确「未取得 395/vLLM 真实 GPU 验证证据、证据达标前不宣称闭环」；CPU / WSL 仅开发联调口径；CPU / llama.cpp 数字不冒充 GPU 多并发证据（P0 :1448–1455；master G8 :33；desktop-vllm §0 :6/:110/:112；ADR-024 结论 4）。
9. **同 OS 残余风险不夸大**：master §11.4 :671–678 明确同 OS 用户进程无 OS 级强制隔离保证，应用层 deny 只是应用层缓解，Tauri FS scope 不约束 Go 侧车系统调用；OS 级 sandbox / 跨进程安全存储为后续另案，不写成已强制闭环。
10. **DSH / dsh-go 边界**：DSH 可选非核心、不进当前 PR；dsh-go 是 WebView 壳不是引擎 / SDK / 协议层，不能作出站 Adapter；Adapter 准入硬条件（遥测默认关闭、多账号隔离实测、`.env` 准入探测）未过即禁用（master §7.4 :415–420；P0 :456/:486）。

## 5. 剩余问题（Low，非阻断）

#### L1 vLLM 远程 Linux GPU 的分层归属 / 「优先 vs 补充」措辞跨文档不完全一致

- **位置**：
  - `research/desktop-learning-workbench/desktop-vllm-capabilities.md`：:14「远程 Linux GPU 归 C 层 / 旧 ADR 路径，不再作为唯一候选优先方向」；:108/:109/:112/:176/:199/:207 将 C 层定义为「临时云 NVIDIA / 远程 Linux GPU（旧 ADR 路径）」。
  - `decisions.md` ADR-024 结论 5 :771：「远程 Linux GPU 仍是候选优先方向；本机（B 层）与临时云（C 层）为补充路径，不替代、不删除远程路径」。
  - `docs/2026-12-31-desktop-learning-workbench-master-plan.md`：G8 :33「远程 Linux GPU 为候选优先方向（非既定默认承诺）」；§7.3 :406 同口径。
  - `docs/2026-12-31-desktop-learning-workbench-p0-execution-plan.md`：§6.6 :1450「远程 Linux GPU 可作为 C 层或既有 ADR-019 路径之一，不是整个 vLLM 方向的唯一优先」。
- **场景**：P4 阶段分层探针、预算 / TTL 兜底归属（ADR-021）与证据回流记录按层归类时，远程 Linux GPU 到底算独立于 A/B/C 的保留路径，还是并入 C 层可选远端路径，各文档标签不同。
- **失败路径**：不构成凭据混用、越权出站、数据丢失或伪闭环；安全语义（证据达标前不闭环、端口隔离、SSH 指纹核验、预算上限 + TTL 自动销毁）在各文档一致。风险仅限后续 P4 切片 / FT 归类时按不同标签归组，产生口径解释分歧。
- **精确修复建议**：在 ADR-024 结论 5 或 desktop-vllm §0 统一一句分层归属——二选一：① 明确远程 Linux GPU 与临时云 NVIDIA 同属 C 层「可选远端路径」，ADR-019 路径保留为 C 层子路径，「候选优先方向」仅指相对无 GPU 选项的候选地位，不意味着优先于 B 层；② 或明确远程 Linux GPU 独立于 A/B/C，作为 ADR-019 保留路径单列，vllm 调研侧 :108/:112/:199/:207 不再并入 C 层。统一后同步 P0 §6.6 :1450 与 master G8 :33 的措辞。

## 6. 本轮未发现项

- 无凭据混用、无人工确认 / 双轨准入绕过、无工具双 owner、无越权自动出站、无冲突合并导致数据丢失、无当前文档与未来实施闸门矛盾。
- 未发现旧 ADR 历史结论被静默回改；有限 supersede 范围均在头部修订说明中显式登记。
- R1 全部 6 Major、6 Minor 已闭环；剩余仅 1 项 Low 措辞统一项，不阻断架构 / 安全放行。

VERDICT: PASS
