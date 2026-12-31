# P0 PR2 规则层独立审核报告（round 1）

- reviewed_head_sha: `79b2ff0b8df17edb39cd7fa179816442624fa83e`
- parent/base: `f3a1491708b4a5e1374368e2d6726f638e884312`（PR1 已审 PASS head）
- branch: `feat/runtime-p0-pr2-rules`
- 审核口径：仅依据任务契约、P0 规格、切片 diff 与证据独立判断；未参与 PR1/PR2 编写；未改代码。

## 1. 独立实跑门禁（当前 HEAD）

| 门禁 | 结果 | 实测 |
|---|---|---|
| pnpm install --frozen-lockfile | exit 0 | Already up to date，pnpm 11.7.0 / node v22.24.0 |
| pnpm type | exit 0 | tsc 无报错 |
| pnpm lint | exit 0 | oxlint 327 文件，0 warning / 0 error |
| pnpm test | exit 0 | 604 pass / 0 fail |
| pnpm test:runtime | exit 0 | 161 pass / 0 fail，25 文件（13 基线 + 12 rules） |
| legacy `node --import tsx --test test/*.test.ts` | exit 0 | 443 pass / 0 fail |
| 基线 runtime（13 文件） | exit 0 | 50 pass / 0 fail |
| pnpm build | exit 0 | Rspack 编译成功，130 包 license 归集 |

动态公式（已用实际文件清单与测试输出核验）：
- 总量：493（443 legacy root + 50 基线 runtime）+ 111 新增顶层 test = **604** ✓
- runtime：50 + 111 = **161** ✓；rules 目录 12 个测试文件，顶层 test 共 111 条。

## 2. 切片范围与结构边界

- 改动 51 个文件（33 rules src + 12 rules test + 5 契约/证据 + AGENTS.md），全部在 PR2 白名单：`web/src/runtime/rules/{dag,route,node,backup,admission,sync}/**`、`web/test/runtime/rules/**`、AGENTS.md §2 新增行、PR2 契约/证据文件。
- PR1 冻结文件零改动：`contracts/`、`fixtures/`、`web/src/runtime/contracts/`、PR1 测试文件、`report.json/report.md/review-r1.*/review-r2.*`、`web/package.json`、`pnpm-lock.yaml`、既有 `web/src/`、`learning/ports/`、`.github`、`docs/decisions.md` 均无 diff；PR1 test/contracts 文件 sha256 与 f3a14917 全部一致。
- 边界：无 node:fs/path/crypto、DOM、fetch、WebSocket、React、Provider、fakes、learning import；import 仅指向 `../../contracts` 与 rules 内相对模块。无顶层 `let`，顶层仅两个只读 Set（非成功上游、在途状态），无 add/delete/clear 可变缓存，未发现跨调用持久状态。
- AGENTS.md 仅 §2 表追加一行，§1/§3/§4/§5/§6 与 PR1 §2 行未动。

## 3. FT 真实性核查

- 归属核对：map ownerPr 1=25、2=88、3=17，累计 113；PR2 88 个 FT 在 rules 测试目录全部有顶层 `test('FT-…')`；17 个 PR3（A09–A15、D15、H04–H08、H11、H12、I03、J06）无一提前注册；无矩阵外游离 ID。
- 断言抽查/全量：88 个 FT 均实际调用规则函数并核对码/状态/审计；未发现「构造后自证」「只测 happy path 无码断言」。两处宽 or 容忍多码：ft-e-admission.test.ts:50、ft-j-admission.test.ts:59。
- 两个 L2 FT（C06/C10）的 L1 规则路径（路径/凭据根判定）已断言，L2 Fake 留 PR3 合理。
- 证据层级标注正确：仅 L1，L2–L5 记 null + 原因，未虚标；无秘密泄漏。

## 4. §7.3 异常逐项一致性结论

| # | 一致性 | 说明 |
|---|---|---|
| E-01 | ✓ | DEPENDENCY_NOT_FOUND，task_lifecycle(denied) 一致 |
| E-02 | △ 部分 | CYCLE_DETECTED=track_lifecycle(failed)；INVALID_DEPENDENCY_SPEC 分支为 task_lifecycle(denied)，eventType/outcome 不符 |
| E-03 | ✓ | DEPENDENCY_FAILED，task_lifecycle(failed) |
| E-04 | ✗ | spec role_fallback/route_mismatch；代码 tool_invocation(failed)（实现者 openItem 已自报） |
| E-05 | ✓ | ROUTE_MISMATCH/OWNER_BLOCKED_ERROR，route_mismatch/owner_switch |
| E-06 | ✓ | NODE_OFFLINE，node_offline(denied) |
| E-07 | ✓ | LEASE_EXPIRED，lease_event + task_lifecycle(denied) |
| E-08 | △ 部分 | spec session_lifecycle/owner_switch；代码仅 owner_switch(denied)，缺 session_lifecycle；persisted=null 分支 RuleResult.code 为 null |
| E-09 | ✓ | BACKUP_FAILED，backup_capture(failed) |
| E-10 | ✗ | spec backup_capture(blocked)；代码 policy_decision(denied)；coverage json 自报 blocked 与代码不符 |
| E-11 | △ 部分 | restore_attempt 事件类型对；**规格内部冲突**：outcome=conflict 不在 PR1 AUDIT_OUTCOMES 枚举；代码实际 emit failed（合法映射），coverage json 误记 conflict |
| E-12 | △ 部分 | 码一致；spec card_admission(denied)，代码 gate_decision/draft_lifecycle |
| E-13 | △ 部分 | 码一致；spec card_admission(denied)，代码 gate_decision |
| E-14 | ✓ | OWNER_UNASSIGNED，owner_switch(denied) |
| E-15 | ✓ | OWNER_CONFLICT，owner_switch(denied) |
| E-16 | ✓ | gate_decision/owner_switch(blocked) |
| E-17 | ✓ | tool_invocation(failed) |
| E-18 | ✓ | SECRET_FIELD_FORBIDDEN，policy_decision(blocked) |

**规格内部冲突（需显式映射 + 勘误，不能静默放过）**
1. E-11 outcome `conflict`：§5.9.5 / contracts/enums.ts AUDIT_OUTCOMES 仅 success/denied/blocked/failed/skipped/cancelled，无 conflict。建议契约层显式映射 conflict→failed 或 denied，并出勘误。
2. 闭集表 #18 CONTRACT_ENUM_UNKNOWN：policy 未知 actionKind、sync/restore 闭集外实体两处错误码与闭集表不一致（见 M4/L5）。

## 5. Findings（按严重度）

### Medium
- **M1** `web/src/runtime/rules/backup/policy.ts:13-40,95-121`：动作分类词汇表与 §6.5.2 A0–A5 闭集不一致（内部标签 query/delete/upload/call_model/switch_… 非 ACTION_KINDS 闭集；upload/publish 应归 A4；call_model 不在闭集；switch_* 不应归 A5）；仅 A2 校验 rollbackReady，A1/A3/A4/A5 前置门禁未在规则层裁决。
- **M2** `web/src/runtime/rules/backup/quota.ts:23,37-40`：E-10 审计 eventType/outcome 偏差（应 backup_capture/blocked，现 policy_decision/denied）；coverage json 实际输出字段失实。
- **M3** `web/src/runtime/rules/admission/gates.ts:16`：E-12/E-13 审计 eventType 应为 card_admission，现 gate_decision/draft_lifecycle。
- **M4** `web/src/runtime/rules/backup/policy.ts:61-67`：未知 actionKind 应返回 CONTRACT_ENUM_UNKNOWN，现 POLICY_BLOCKED + UNKNOWN_ACTION_KIND；FT-I10 断言固化偏差。
- **M5** `web/src/runtime/rules/route/owner.ts:120,188-201`：E-04/E-08 审计事件偏差；persisted=null 分支缺 RUN_PROCESS_LOST 错误码。需按表对齐或提交正式契约勘误。
- **M6** `work/desktop-runtime/l1/report-pr2.json:10`（md:6）：实现 commit 记为 amend 前旧 SHA 65aaf17e…，当前 HEAD 79b2ff0b…，trace 指向失效 commit。

### Low
- **L1** `web/src/runtime/rules/dag/validate.ts:109-137`：INVALID_DEPENDENCY_SPEC 审计 track_lifecycle(failed) 偏差。
- **L2** `ft-e-admission.test.ts:50`、`ft-j-admission.test.ts:59`：includes/宽 or 容忍多码。
- **L3** `web/src/runtime/rules/backup/policy.ts:47-56`：批量入参 deepFreeze 不可变断言覆盖不全（仅 C/D 组）；结构扫描顶层可变集合偏窄。
- **L4** `ft-g-dag.test.ts:77-85`：G05 缺默认 120000 直接断言。
- **L5** `web/src/runtime/rules/sync/restore.ts:29-31`：闭集外实体应 CONTRACT_ENUM_UNKNOWN，现 RESTORE_INVALID，与 tombstone.recordDelete 口径不统一。
- **L6** `web/src/runtime/rules/sync/queue.ts:104-108`：conflict→pending 直接重试被拒；chainKindIsolation 无测试。
- **L7** `web/src/runtime/rules/route/security.ts:55-60`：相对 symlinkTarget 未做受控根越界比对。
- **L8** `web/src/runtime/rules/admission/types.ts:24`：teachingPhase 本地类型 'resolved' 遮蔽 PR1 枚举 independent。
- **L9** `work/desktop-runtime/l1/pr2-exception-coverage.json` E-11：emittedOutcome 记 conflict，与代码 failed 不符。

## 6. 证据路径

- 门禁日志：`/tmp/p0-pr2-review/{install,type,lint,test-full,test-runtime,test-legacy,build}.log`
- 契约/证据：`work/desktop-runtime/contracts/p0-pr2-task-contract.{json,md}`、`work/desktop-runtime/l1/report-pr2.{json,md}`、`work/desktop-runtime/l1/pr2-exception-coverage.json`、`contracts/runtime/v1/ft-coverage-map.json`
- 本机审核产物：`/tmp/p0-pr2-review/report.json`、`/tmp/p0-pr2-review/report.md`

VERDICT: REQUEST_CHANGES
