# P0 PR2（规则层）L1 证据报告

- 分支：`feat/runtime-p0-pr2-rules`
- 上游 main 基线：`b7f87447d78435900afb75318f6fd3eb55deafec`
- 栈叠 parent HEAD（PR1 已审 PASS）：`f3a1491708b4a5e1374368e2d6726f638e884312`（PR #12 OPEN，未合并）
- R3 代码 commit A_r3（被测代码）：`f2e5233ee6b9e27b8ae1bcd7c5c78496a85768a7`（父提交 `4b03f174f4ff2a10a36539d527ef49f7ed3b32fe`）；本报告两份证据文件为 commit B_r3；slice 范围 `f3a14917..HEAD`，未 amend、未 push。
- 审核状态：**PASS（R3 复审通过，R1/R2/R3 均已归档）**。R3 补齐 `retellState` 复述门禁、`SEQ_CONFLICT`/`EMPTY_TEXT` 精确 `.code` 断言与 ERR-4 勘误；R3 被审代码 commit `f2e5233ee6b9e27b8ae1bcd7c5c78496a85768a7`，被审 HEAD `99444847b43e241fb00b2b7079a1c0a3685e16d5`。R3 之后仅归档 R3 审核报告并更新审核状态字段，代码/测试零 diff。详见 `docs/review/p0-pr2-code-review-r3.md`（及 JSON `work/desktop-runtime/l1/review-pr2-r3.json`）。
- R1 被审代码提交：`79b2ff0b8df17edb39cd7fa179816442624fa83e`（归档 `docs/review/p0-pr2-code-review-r1.md`）；R2 被审 HEAD：`4f2ef41b8fff395a6a8bed35a0744afcbfd2aed8`（代码 commit A `862cf36cf7420414464e22f757b6f93bf818334b`，`A..B` 仅证据报告；归档 `docs/review/p0-pr2-code-review-r2.md`）。
- R2 非阻断备注：② R2-N2 门禁缺失路径断言留 PR3 Fake 集成补；① R2-N1 已由 R3 勘误 ERR-4 闭合（FT-E06 子条件分码映射与规格内部张力）。
- **R3 补丁触发**：PR3 Fake 集成层 R1 独立审核抓出两处继承自 PR2 规则层的真实缺口——F1（medium）复述 `retellState` 门禁未编码；F4（low）`SEQ_CONFLICT`/`EMPTY_TEXT` 仅状态级弱断言。按 P0 §10.4 在 PR2 同片分支修复，不跨片夹带。
- **复述门禁补丁**：`CheckpointLike` 增加 `retellState?: RetellState`（省略按规格默认 `none`）；`evaluateDraft` 复述分支位于检查点存在性之后、`gateStatus` 判定之前。闭集外 → `CONTRACT_ENUM_UNKNOWN`（审计 reasonCode `ILLEGAL_RETELL_STATE`）；`pending` → `GATE_DENIED` / 审计 `card_admission·denied·reasonCode=RETELL_PENDING`；`none/corrected/not_applicable` 放行。
- **精确码断言补丁**：`dedupSequence` 返回值补 `code` 字段（冲突 `SEQ_CONFLICT`，新/幂等 `null`）；FT-A08、FT-F07 补 `code===SEQ_CONFLICT`；FT-E 辅助测试命中空文本分支并断言 `code===EMPTY_TEXT`、审计 `outcome=denied`、`reasonCode=EMPTY_TEXT`。
- **新增辅助测试 4 条**（均非 FT 命名、标题不含 `FT-` token）：复述四态放行、非法复述 `CONTRACT_ENUM_UNKNOWN`、`EMPTY_TEXT` 精确码、批次复述 pending 整批回滚；未新增顶层 FT- ID，累计 FT 仍 25(PR1)+88(PR2)=113。R3 正式审核结论由 organizer 后续归档。
- 授权口径：Owner 于 2026-12-31 明确指令推进 P0 PR1–PR3 实施；本阶段全部代码位于独立新目录且不接进既有聊天/学习主路径，不违反现行 AGENTS.md §4.6 无后端/无云同步边界。

## 1. 环境与基线

- Node `v22.24.0`，pnpm `11.7.0`；未新增依赖，`package.json` / `pnpm-lock.yaml` 未改。
- 基线（未改代码前，日志 `/tmp/p0-pr2-baseline/`）：`pnpm test` **493 pass / 0 fail**；`pnpm test:runtime` **50 pass / 0 fail / 13 文件**；type/lint/build 均 exit 0。

## 2. 门禁结果（R3 日志 `/tmp/p0-pr2-r3-gates/`）

| 命令 | exit | 耗时 | tests | pass | fail | 说明 |
|---|---|---|---|---|---|---|
| `pnpm install --frozen-lockfile` | 0 | 0.618s | — | — | — | lockfile 无 diff |
| `pnpm type` | 0 | 7s | — | — | — | tsc 无错误 |
| `pnpm lint` | 0 | 3s | 328 文件 | 0 warning / 0 error | — | oxlint 0/0 |
| `pnpm test` | 0 | 23s | 616 | 616 | 0 | legacy 443 + runtime 173 = 616；基线 612 + 新增非 FT 辅助 4 = 616 |
| `pnpm test:runtime` | 0 | 8s | 173 | 173 | 0 | 26 文件（PR1 根 13 + 规则 13，含 immutability 辅助测试） |
| legacy `node --test test/*.test.ts`（tsx loader） | 0 | 16s | 443 | 443 | 0 | 非 runtime 旧链路保持不变 |
| `pnpm build` | 0 | 18s | — | — | — | `web/dist/` 为 ignored 产物，未提交 |

非 runtime 旧链路 443 条保持不变（616 − 173 = 443）。

## 3. 规则模块（六子目录，33 个源文件）

- **dag/**：`types.ts` `validate.ts` `dependencies.ts` `taskState.ts` `logicalRun.ts` `index.ts` — 键唯一/正则、依赖存在/自依赖/非法规格/环、上游终态与失败/超时/未声明、Task 状态机终态分离、provenance 注入、LogicalRun/Attempt 幂等、取消传播、深度/并发上界、持久化丢失、路由失配终止。
- **route/**：`result.ts` `capability.ts` `routing.ts` `owner.ts` `security.ts` `index.ts` — 能力三源交集、备胎四环 `same_role_alt→declared_cheap_api→local→skip`、ROUTE_MISMATCH、Owner 仲裁（401/403/通道不可用/未归属/冲突/阻塞退出/重启恢复/会话隔离）、路径/命令/注入/凭据根/秘密/URL 降 origin 安全纯函数。
- **node/**：`registration.ts` `pairing.ts` `lease.ts` `index.ts` — role/deviceKind 闭集解耦、配对六态与指纹禁 TOFU、租约心跳、离线/掉线拒绝、到期、可重派/不可重派、租约冲突、节点七项能力位、重启/孤儿 `RUN_PROCESS_LOST`。
- **backup/**：`types.ts` `backupState.ts` `quota.ts` `policy.ts` `restore.ts` — 九态迁移与哈希复算、`BACKUP_FAILED`、A2 门禁 fail-closed、分轨配额（外部 20 GiB/30 天；检查点 10 GiB/20 个/30 天）、五类恢复冲突与 `abort/preserve/explicit_confirm`、A0–A5 动作门禁、公开上传改私有、`POLICY_BLOCKED`、本地模型默认 disabled 与 8 GiB 上限。
- **admission/**：`types.ts` `track.ts` `gates.ts` `batch.ts` `evidence.ts` `index.ts` — 显式/AI 轨道与链路隔离、门禁布尔聚合、AI 稿 pending 收件箱、复述/阶段/证据/封口/查重/空文本门禁、幂等键复用与终态不复用、整批原子与重启保持 pending、孤儿证据与变体剥离。
- **sync/**：`vector.ts` `queue.ts` `tombstone.ts` `restore.ts` `merge.ts` `index.ts` — 版本向量比较、本机优先只补空、账号元数据剥离、`SEQ_CONFLICT`、墓碑唯一与代次、update 不解除墓碑、队列五态、非空向量校验、实体闭集、`RESTORE_INVALID` 七类分支。

## 4. FT 覆盖（130 总数；PR1 25 / PR2 88 / PR3 17）

- PR2 主归属 **88** 条：A2、B5、C8、D15、E9、F10、G17、H4、I11、J7。归属扫描测试 `ft-ownership-map.test.ts` 断言累计 **113** 唯一无重、88 齐全、17 条 PR3 未提前注册、无矩阵外 ID。
- 留 PR3 的 17 条：FT-A09～A15、FT-D15、FT-H04～H08、FT-H11、FT-H12、FT-I03、FT-J06。
- 完整 ID 清单见 `report-pr2.json` `ftOwnership`。

## 5. §7.3 异常覆盖（E-01～E-18）

机器可核对表：`work/desktop-runtime/l1/pr2-exception-coverage.json`（18 行，含 trigger / 错误码与分支条件 / 安全状态 / 恢复 / 审计事件类型与 outcome / 测试 ID / 断言值）。每条异常分支均由真实规则函数调用测试断言错误码 + 安全状态 + 审计事件类型（及 outcome）。

- 审计枚举核对：§7.3 出现的审计事件名均在 PR1 冻结 `AUDIT_EVENT_TYPES` 闭集内；未改 PR1 Schema 或枚举。
- 已返工对齐：
  - E-04：`CHANNEL_UNAVAILABLE` 命中预授权备胎 → `role_fallback/success`，穷尽/无承接 → `route_mismatch/denied`；`RUN_TIMEOUT` 归 E-17 `tool_invocation/failed`。
  - E-08：主审计 `session_lifecycle`，owner 状态审计在 `audits` 补充 `owner_switch`；persisted=null 分支 `code=RUN_PROCESS_LOST`、state=UNASSIGNED。
  - E-11：规格 outcome `conflict` 不在 PR1 枚举，按 ERR-1 映射 `failed`，reasonCode `RESTORE_CONFLICT`。
- 勘误登记：`work/desktop-runtime/contracts/p0-pr2-errata.json`（ERR-1/2/3/4）。
- E-06 封口非法分码（ERR-4）：checkpoint 缺失 → `CHECKPOINT_MISSING`；gateStatus 非 passed → `GATE_DENIED`（`retellState=pending` 优先审计 `RETELL_PENDING`，Error code 同为 `GATE_DENIED`）；teachable=false 或证据 present/valid=false → `EVIDENCE_BROKEN`；未封口 → `DRAFT_NOT_SEALED`。

## 6. 47 错误码分布

- **PR2 L1 规则测试实测断言 42** 码。
- 5 条主归属不在 PR2 L1：`CONTRACT_VERSION_UNSUPPORTED` / `CONTRACT_FIELD_UNKNOWN` / `CONTRACT_MALFORMED_JSON`（PR1 契约层 FT-A02/A03/A05）；`OUTPUT_TOO_LARGE`（owner3 FT-A13，L2 留 PR3）；`EMPTY_TEXT`（规则已实现，主归属 PR1 FT-C02/E09；R3 另补一条 PR2 非 FT 辅助测试直接命中该分支并断言 `code===EMPTY_TEXT`）。
- `LEASE_EXPIRED` / `TASK_NOT_RECLAIMABLE` / `BACKUP_FAILED` 的纯函数在相邻 PR2 FT 旁路断言；主归属 FT-H05/H08/I03 为 owner3，L2 Fake 流程留 PR3。

## 6b. 对齐规格的测试勘误（未删测试、未放宽断言）

- **TE-1** FT-E08：`includes(['GATE_DENIED','EVIDENCE_BROKEN'])` 双码宽 or → 精确 `EVIDENCE_BROKEN`（evidencePresent=false），并断言 `card_admission`。
- **TE-2** FT-J08：`includes(['DRAFT_NOT_SEALED','GATE_DENIED'])` 双码宽 or → 精确 `DRAFT_NOT_SEALED`（未封口），并断言 `card_admission`。
- **TE-3** FT-I10：未知 actionKind 期望 `POLICY_BLOCKED` → 精确 `CONTRACT_ENUM_UNKNOWN`，reasonCode `UNKNOWN_ACTION_KIND`。
- **TE-4** FT-I07/I08/I10：内部标签 upload/call_model/delete 入参 → 改用 PR1 `ACTION_KINDS` 七项闭集值，并断言七项 → A4/A5 映射。
- **TE-5** FT-D03：`CHANNEL_UNAVAILABLE` 由 `tool_invocation/failed` → 无备胎 `route_mismatch/denied`、命中备胎 `role_fallback/success`。
- **TE-6** 重启恢复补充：persisted=null 补 `code=RUN_PROCESS_LOST`，主审计 `session_lifecycle`、补充 `owner_switch`。
- **TE-7** 测试夹具：`teachingPhase` 由已删除的本地 `'resolved'` 改为 PR1 `'independent'`；另补非法 `'resolved'` → `CONTRACT_ENUM_UNKNOWN` 拒绝测试。
- **TE-8** FT-F14：闭集外实体 restore 由 `RESTORE_INVALID` → `CONTRACT_ENUM_UNKNOWN`；`RESTORE_INVALID` 仅保留给合法实体上的七类恢复前置失败。

## 7. 证据层级

- L1：已取得（六子目录纯函数单测 119 条，含 88 条 PR2 主归属 FT + 归属映射/结构扫描/不可变辅助测试）。
- L2–L5：null + 原因——L2 Fake 闭环归 PR3；L3 浏览器/真机不在范围；L4 395 并发压测未取得数据；L5 vLLM/GPU 未取得数据，本 PR 不涉 GPU 路径。

## 8. 结构保证

规则层零内部可变状态（顶层无可变 `let`/Map/Set 缓存）、零 DOM/fetch/WebSocket/存储适配/`node:fs`/`node:path`/`node:crypto`/网络库/React/Provider import；不 mutate 入参；跨模块只 import PR1 `contracts` 与规则内相对模块。结构扫描见 `ft-structure.test.ts`。

## 9. 回退与纪律

- 回退：删除 `web/src/runtime/rules/`、`web/test/runtime/rules/` 及本 PR2 契约/证据文件，回退 AGENTS.md §2 追加行；栈叠 PR1 不动，既有业务代码无行为变化。
- 未 push、未建/改/合 PR、未 merge/rebase；仅显式路径 `git add`；PR1 契约/fixture/旧测试/`l1/report.json`/`report.md`/`review-r1.*`/`review-r2.*` 均未改动。
