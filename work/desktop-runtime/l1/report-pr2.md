# P0 PR2（规则层）L1 证据报告

- 分支：`feat/runtime-p0-pr2-rules`
- 上游 main 基线：`b7f87447d78435900afb75318f6fd3eb55deafec`
- 栈叠 parent HEAD（PR1 已审 PASS）：`f3a1491708b4a5e1374368e2d6726f638e884312`（PR #12 OPEN，未合并）
- 实现 HEAD：`65aaf17e634d9c0749ecf331d619373099ed77d1`；slice 范围 `f3a14917..HEAD`
- 审核状态：pending（待独立审核 agent 复核）
- 授权口径：Owner 于 2026-12-31 明确指令推进 P0 PR1–PR3 实施；本阶段全部代码位于独立新目录且不接进既有聊天/学习主路径，不违反现行 AGENTS.md §4.6 无后端/无云同步边界。

## 1. 环境与基线

- Node `v22.24.0`，pnpm `11.7.0`；未新增依赖，`package.json` / `pnpm-lock.yaml` 未改。
- 基线（未改代码前，日志 `/tmp/p0-pr2-baseline/`）：`pnpm test` **493 pass / 0 fail**；`pnpm test:runtime` **50 pass / 0 fail / 13 文件**；type/lint/build 均 exit 0。

## 2. 门禁结果（日志 `/tmp/p0-pr2-gates/`）

| 命令 | exit | 耗时 | tests | pass | fail | 说明 |
|---|---|---|---|---|---|---|
| `pnpm type` | 0 | 6.702s | — | — | — | tsc 无错误 |
| `pnpm lint` | 0 | 1.6s | 327 文件 | 0 warning / 0 error | — | oxlint 0/0 |
| `pnpm test` | 0 | 22.153s | 604 | 604 | 0 | 493 + 新增 111 = 604 |
| `pnpm test:runtime` | 0 | 6.114s | 161 | 161 | 0 | 50（PR1/13 文件）+ 111（规则/12 文件）= 161，共 25 文件 |
| `pnpm build` | 0 | 9.77s | — | — | — | `web/dist/` 为 ignored 产物，未提交 |

非 runtime 旧链路 443 条保持不变（604 − 161 = 443）。

## 3. 规则模块（六子目录，33 个源文件）

- **dag/**：`types.ts` `validate.ts` `dependencies.ts` `taskState.ts` `logicalRun.ts` `index.ts` — 键唯一/正则、依赖存在/自依赖/非法规格/环、上游终态与失败/超时/未声明、Task 状态机终态分离、provenance 注入、LogicalRun/Attempt 幂等、取消传播、深度/并发上界、持久化丢失、路由失配终止。
- **route/**：`result.ts` `capability.ts` `routing.ts` `owner.ts` `security.ts` `index.ts` — 能力三源交集、备胎四环 `same_role_alt→declared_cheap_api→local→skip`、ROUTE_MISMATCH、Owner 仲裁（401/403/通道不可用/未归属/冲突/阻塞退出/重启恢复/会话隔离）、路径/命令/注入/凭据根/秘密/URL 降 origin 安全纯函数。
- **node/**：`registration.ts` `pairing.ts` `lease.ts` `index.ts` — role/deviceKind 闭集解耦、配对六态与指纹禁 TOFU、租约心跳、离线/掉线拒绝、到期、可重派/不可重派、租约冲突、节点七项能力位、重启/孤儿 `RUN_PROCESS_LOST`。
- **backup/**：`types.ts` `backupState.ts` `quota.ts` `policy.ts` `restore.ts` `index.ts` — 九态迁移与哈希复算、`BACKUP_FAILED`、A2 门禁 fail-closed、分轨配额（外部 20 GiB/30 天；检查点 10 GiB/20 个/30 天）、五类恢复冲突与 `abort/preserve/explicit_confirm`、A0–A5 动作门禁、公开上传改私有、`POLICY_BLOCKED`、本地模型默认 disabled 与 8 GiB 上限。
- **admission/**：`types.ts` `track.ts` `gates.ts` `batch.ts` `evidence.ts` `index.ts` — 显式/AI 轨道与链路隔离、门禁布尔聚合、AI 稿 pending 收件箱、复述/阶段/证据/封口/查重/空文本门禁、幂等键复用与终态不复用、整批原子与重启保持 pending、孤儿证据与变体剥离。
- **sync/**：`vector.ts` `queue.ts` `tombstone.ts` `restore.ts` `merge.ts` `index.ts` — 版本向量比较、本机优先只补空、账号元数据剥离、`SEQ_CONFLICT`、墓碑唯一与代次、update 不解除墓碑、队列五态、非空向量校验、实体闭集、`RESTORE_INVALID` 七类分支。

## 4. FT 覆盖（130 总数；PR1 25 / PR2 88 / PR3 17）

- PR2 主归属 **88** 条：A2、B5、C8、D15、E9、F10、G17、H4、I11、J7。归属扫描测试 `ft-ownership-map.test.ts` 断言累计 **113** 唯一无重、88 齐全、17 条 PR3 未提前注册、无矩阵外 ID。
- 留 PR3 的 17 条：FT-A09～A15、FT-D15、FT-H04～H08、FT-H11、FT-H12、FT-I03、FT-J06。
- 完整 ID 清单见 `report-pr2.json` `ftOwnership`。

## 5. §7.3 异常覆盖（E-01～E-18）

机器可核对表：`work/desktop-runtime/l1/pr2-exception-coverage.json`（18 行，含 trigger / 错误码与分支条件 / 安全状态 / 恢复 / 审计事件类型与 outcome / 测试 ID / 断言值）。每条异常分支均由真实规则函数调用测试断言错误码 + 安全状态 + 审计事件类型（及 outcome）。

- 审计枚举核对：§7.3 出现的审计事件名均在 PR1 冻结 `AUDIT_EVENT_TYPES` 闭集内；未改 PR1 Schema 或枚举。
- 局部口径偏差（供审核员裁决，未擅改契约）：
  - E-04/E-08/E-16：规格标注 `role_fallback`/`route_mismatch`/`session_lifecycle`，当前规则对保持 owner 与重启恢复分支输出 `tool_invocation(failed)` / `owner_switch(blocked)`。
  - E-06 封口非法分码：gateStatus 非 passed → `GATE_DENIED`，teachable=false → `EVIDENCE_BROKEN`。

## 6. 47 错误码分布

- **PR2 L1 规则测试实测断言 42** 码。
- 5 条不在 PR2 L1 断言：`CONTRACT_VERSION_UNSUPPORTED` / `CONTRACT_FIELD_UNKNOWN` / `CONTRACT_MALFORMED_JSON`（PR1 契约层 FT-A02/A03/A05）；`OUTPUT_TOO_LARGE`（owner3 FT-A13，L2 留 PR3）；`EMPTY_TEXT`（规则已实现，主归属 PR1 FT-C02/E09）。
- `LEASE_EXPIRED` / `TASK_NOT_RECLAIMABLE` / `BACKUP_FAILED` 的纯函数在相邻 PR2 FT 旁路断言；主归属 FT-H05/H08/I03 为 owner3，L2 Fake 流程留 PR3。

## 7. 证据层级

- L1：已取得（六子目录纯函数单测 111 条，含 88 条 PR2 主归属 FT + 归属映射/结构扫描元测试）。
- L2–L5：null + 原因——L2 Fake 闭环归 PR3；L3 浏览器/真机不在范围；L4 395 并发压测未取得数据；L5 vLLM/GPU 未取得数据，本 PR 不涉 GPU 路径。

## 8. 结构保证

规则层零内部可变状态（顶层无可变 `let`/Map/Set 缓存）、零 DOM/fetch/WebSocket/存储适配/`node:fs`/`node:path`/`node:crypto`/网络库/React/Provider import；不 mutate 入参；跨模块只 import PR1 `contracts` 与规则内相对模块。结构扫描见 `ft-structure.test.ts`。

## 9. 回退与纪律

- 回退：删除 `web/src/runtime/rules/`、`web/test/runtime/rules/` 及本 PR2 契约/证据文件，回退 AGENTS.md §2 追加行；栈叠 PR1 不动，既有业务代码无行为变化。
- 未 push、未建/改/合 PR、未 merge/rebase；仅显式路径 `git add`；PR1 契约/fixture/旧测试/`l1/report.json`/`report.md`/`review-r1.*`/`review-r2.*` 均未改动。
