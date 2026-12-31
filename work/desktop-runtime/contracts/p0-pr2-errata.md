# P0 PR2 正式勘误登记（ERRATA）

> 配套机器可读文件：`p0-pr2-errata.json`。PR1 冻结契约（contracts/enums.ts、codes.ts、schemaRegistryData.ts）未改写。

## ERR-1：E-11 恢复冲突审计 `outcome=conflict` 与 PR1 枚举冲突

- **规格原文**：§7.3 E-11 / §6.5.3，恢复冲突（target_drift / symlink_changed / permission / path_missing / unknown_change）→ `RESTORE_CONFLICT`，`RecoveryRecord.status=conflicted`；规格表审计 outcome 标注 `conflict`。
- **冻结约束**：PR1 `AUDIT_OUTCOMES` 闭集仅 `success / denied / blocked / failed / skipped / cancelled`，无 `conflict`。
- **规则层口径**：`eventType=restore_attempt`、`outcome=failed`、`reasonCode=RESTORE_CONFLICT`；冲突状态由 `RecoveryRecord.status='conflicted'` 承载。
- **映射**：`specLabel 'conflict'` → `runtimeOutcome 'failed'`。选用 `failed` 而非 `denied`：恢复冲突是执行期前置失败，与 `CYCLE_DETECTED` / `DEPENDENCY_FAILED` 的 failed 口径一致。
- **证据**：FT-I06 断言码 `RESTORE_CONFLICT`、状态 `conflicted`、审计 `restore_attempt/failed`、reasonCode `RESTORE_CONFLICT`；coverage JSON E-11 `emittedOutcome=failed` 并附 `errataId=ERR-1`。

## ERR-2：`actionClass` / 七项 `actionKind` / `BackupRecord.kind` 术语映射（§6.5.2 表行 1436–1448）

三类名称分属不同层，规则层不得混用：

| 层 | 名称 | 取值 | 来源 |
|---|---|---|---|
| 规则层输出分类 | `actionClass` | A0 / A1 / A2 / A3 / A4 / A5 | PR1 `ACTION_CLASSES` |
| 外部动作闭集（七项） | `actionKind` | public_upload / publish_release / external_pr / paid_api_call / cloud_gpu_alloc / dependency_install / container_pull | PR1 `ACTION_KINDS`；闭集外拒绝 `CONTRACT_ENUM_UNKNOWN`，Audit.reasonCode 保留 `UNKNOWN_ACTION_KIND` |
| 备份实体类型闭集（两项） | `BackupRecord.kind` | out_of_workspace_physical / env_config_export | PR1 `BACKUP_KINDS` |

**分类映射与前置门禁**：

| 类别 | 外部 actionKind | BackupRecord.kind | 前置门禁 |
|---|---|---|---|
 A0 只读 | 无 | — | 无（仅路径禁区 + 只读口径） |
| A1 工作区代码变更 | 无 | — | 检查点 committed（基线 + 旧未跟踪清单 + 新增清单就位） |
| A2 工作区外物理目标 | 无 | out_of_workspace_physical | 外部备份 recorded（含 untrackedIncluded 留痕）+ 预授权 |
| A3 环境配置 | 无 | env_config_export | env_config_export 原副本 recorded + 环境快照就位 + 预授权 + 不静默改宿主配置 |
| A4 不可撤销外部 | public_upload / publish_release / external_pr / paid_api_call / cloud_gpu_alloc | out_of_workspace_physical | 回滚兜底备份 recorded + 检查点 committed + 预授权 + 预算/TTL + 私有落点/公开授权 + 外发秘密扫描 |
| A5 依赖/镜像拉取 | dependency_install / container_pull | — | 仓库/镜像白 + 预授权 + 预算 + 秘密扫描；不自动换源/通道 |

**前置顺序**：分类 → 策略裁决（预算/兜底/曝光）→ 备份/检查点状态核对 → 派发。纯函数裁决返回有序 gate checklist 与阻断码；任一不满足 `POLICY_BLOCKED`（秘密 `SECRET_FIELD_FORBIDDEN`、路径 `PATH_FORBIDDEN` 等专用码按表优先），动作不执行。

## ERR-3：E-04 / E-17 审计事件边界

- `RUN_TIMEOUT` → `tool_invocation/failed`（E-17）。
- `CHANNEL_UNAVAILABLE` 归 E-04：命中预授权备胎 → `role_fallback/success`；穷尽/无承接 → `route_mismatch/denied`，保持 owner。
- 两者不再统一走 `tool_invocation`。
- 证据：FT-D03（route_mismatch/denied、role_fallback/success）、FT-D05（RUN_TIMEOUT tool_invocation/failed）。

## ERR-4：FT-E06 检查点子条件分码映射

- **规格张力**：§5.9.3 码 #23 描述含「封口状态非法 → CHECKPOINT_MISSING」；§9.3 FT-E06 写明「续接检查点缺失 / 封口非法：两子条件分别 CHECKPOINT_MISSING 与 EVIDENCE_BROKEN」。
- **gates.ts 实际短路顺序**：阶段枚举 → 阶段 modeled/guided → 空文本 `EMPTY_TEXT` → 检查点存在性 → 复述 `retellState`（在 gateStatus 之前）→ gateStatus 非 passed → teachable=false → 草稿未封口 sealed → 证据 present/valid → 查重。
- **分码映射**：
  - checkpoint 为 null 或 id 为空 → `CHECKPOINT_MISSING`。
  - gateStatus 非 passed（open/denied/blocked，且无更具体复述 pending 触发）→ `GATE_DENIED`（审计本地 reasonCode 记录原始原因）。
  - `retellState=pending` 优先输出审计 `reasonCode=RETELL_PENDING`（Error code 同为 `GATE_DENIED`），先于 gateStatus 分支判定。
  - teachable=false 或 evidencePresent/evidenceValid=false → `EVIDENCE_BROKEN`。
  - 草稿未封口 → `DRAFT_NOT_SEALED`（未封口草稿在草稿门禁上先拦截，位于 teachable 判定之后、证据完整判定之前）。
- 本映射按「缺失检查点 → `CHECKPOINT_MISSING`、证据/教学资格断裂（teachable=false）→ `EVIDENCE_BROKEN`、门禁未过 → `GATE_DENIED`」分层，与 gates.ts 短路顺序自洽；PR3 R1 审核员已在 PR3 ERR-P3-1 审核中核实。
