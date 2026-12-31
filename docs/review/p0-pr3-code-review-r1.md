# P0 PR3 R1 独立审核报告（Fake 集成层 / L2 探针）

**VERDICT: REQUEST_CHANGES**

- 审核轮次：R1（全新独立审核 Agent，未参与 PR1/PR2/PR3 实现或先前审核）
- 被审 worktree：`/home/user/Doubao/chats/729305557991426/wt-p0-pr3`
- 分支：`feat/runtime-p0-pr3-fakes`
- reviewed_head_sha：`54e16d644d1aa6a2be4c27cac279e061bdda8d60`
- 代码 commit：`399c27c9c2729445474fe607cdccbbc67274f2d6`（A3）
- 栈叠父基线：`4b03f174f4ff2a10a36539d527ef49f7ed3b32fe`
- 隔离纪律：只读被审 worktree；门禁在 worktree `web/` 实跑，复现与基线在 `/tmp/p0-pr3-review/base-clone`、`/tmp/p0-pr3-review/repro-clone` 隔离克隆完成；未修改/新增/删除被审 tracked/untracked 文件，未 commit/push/开改 PR。审毕 `git status --porcelain` 为空，HEAD 未变。

## 1. 门禁独立复跑结果（日志 `/tmp/p0-pr3-review/logs/`）

| 命令 | exit | pass | fail | 文件数 | 结论 |
| --- | --- | --- | --- | --- | --- |
| `pnpm install --frozen-lockfile` | 0 | — | — | — | lockfile 无 diff（584ms） |
| `pnpm type` | 0 | — | — | — | tsc 无类型错误 |
| `pnpm lint` | 0 | 0 warn | 0 err | 354 | oxlint 354 文件（2.1s） |
| `pnpm test` | 0 | **651** | **0** | 93 | 612 + 39 = 651 |
| `pnpm test:runtime` | 0 | **208** | **0** | **37** | 169 + 39 = 208；shell `find test/runtime -name '*.test.ts'` = 37 |
| legacy 根直跑 `node --import …/loader.mjs --test test/*.test.ts` | 0 | **443** | **0** | 56 | 零回归 |
| `pnpm build` | 0 | — | — | — | rspack 成功（9.6s）；`web/dist/` 未提交 |

基线在临时克隆 checkout `4b03f174` 独立实测：legacy 443/0/56、runtime 169/0/26、全量 612/0。算术闭合：612+39=651、169+39=208、legacy 443=443，与报告自报一致。

## 2. FT 覆盖核对（130 唯一 / 17 PR3 主归属）

- 全仓（含根直属 `test/*.test.ts`）`test('FT-…')` 标题首位注册 **130** 个唯一 ID，与 `ft-coverage-map.json` 矩阵 **完全相等**；分组 25 / 88 / 17，无矩阵外游离 ID、无漏注册。标题调用点 151 个，15 个 ID 多点注册（参数化/重复），未用于灌水唯一计数。
- 归属门禁升级文件 `web/test/runtime/rules/ft-ownership-map.test.ts` 是**唯一获准改动**的 PR2 测试：断言真实标题集合 = 矩阵、分组全覆盖、源码 token 全在闭集，非靠注释/字符串骗过扫描。
- 17 个 PR3 主归属 FT 逐个读断言核实（详见 report.json `ft_verification`）：均真实驱动 Fake + PR1/PR2 规则/契约裁决，未发现恒真断言、仅 `typeof` 检查、FT 名只在注释出现的假测试。关键覆盖：FT-A13 真实触发并断言 `OUTPUT_TOO_LARGE`；FT-I03 `BACKUP_FAILED` + 目标原状；FT-H05 `LEASE_EXPIRED`；FT-H08 `TASK_NOT_RECLAIMABLE`；FT-D15 重启 owner 未持久化 + 在途丢失；FT-J06 未完成批次重启保持 pending、幂等重试不重复准入。

## 3. 47 错误码覆盖真实性

- `codes.ts` 闭集 47 条唯一码；错误信封 `retriable:false`、无 `reasonCode` 业务字段、`err_` 前缀合规。
- 机检：每个声称覆盖的码在其映射 FT 测试块内是否字面出现该码；人工抽查任务书列出的弱覆盖项——`OUTPUT_TOO_LARGE`、`BACKUP_FAILED`、`LEASE_EXPIRED`、`TASK_NOT_RECLAIMABLE`、`POLICY_BLOCKED`、`OWNER_BLOCKED_ERROR`、`CAPABILITY_UNSUPPORTED`、`ROUTE_MISMATCH`、`OWNER_CONFLICT`、`CHANNEL_UNAVAILABLE`、`RESTORE_CONFLICT`、`CHECKPOINT_MISSING`——均为真实触发 + 码断言。
- **弱覆盖 2 码**：`EMPTY_TEXT`（FT-C02/FT-E09，仅断言空文本字段名）、`SEQ_CONFLICT`（FT-F07/FT-A08，仅断言 `status='conflict'`），未断言 `Error.code`。报告「47/47 均有真实行为或规则单测断言」对这 2 码偏乐观（F4）。

## 4. 三条 L2 链路与复现性

临时克隆 `/tmp/p0-pr3-review/repro-clone` checkout `54e16d6`，先后执行 `run-l2-probes.mts` 与 `build-l2-meta.mts`：**重跑后已追踪文件 git status/diff 为空，与跑前快照逐文件 diff = ZERO_DIFF**；无随机 UUID/墙钟、无重写 `reviewStatus`；`build-l2-meta.mts` 重写 coverage/trace/index 但字节不变，**不覆盖 `report-pr3`**。`l2-artifact-consistency.test.ts` 在内存驱动器重算并与磁盘 JSON/JSONL deepEqual（208 全绿），产物非手编死数据。

- **walkthrough**：两任务 completed；executor 带 reader provenance；Evidence text/view + webSources（无 userinfo）；`evidenceHash` 可复算；Checkpoint passed/teachable/封口；显式卡 admitted；AI 卡终态 pending。问题：executor 事件被缺口缓冲卡住（`events.jsonl` 仅 1 条 reader 事件），executor run 无 event 回流；产物未演示「批量整批 admitted」（F5）。
- **chain-backup**：`BACKUP_FAILED` 阻断 + 目标原状；`POLICY_BLOCKED` fail-closed；重试 recorded + 预授权放行；配额耗尽不删在用；`RESTORE_CONFLICT`/conflicted。文件齐全。
- **chain-node**：`LEASE_EXPIRED`、可重派 requeued 幂等去重、不可重派 hold + `TASK_NOT_RECLAIMABLE`、备胎 `same_role_alt` 留痕、`NODE_OFFLINE` 拒派、孤儿 `RUN_PROCESS_LOST` 不续跑。本地/skip 两环未在产物中演示。
- 层级：L1/L2 真实标注；L3/L4/L5 均 `null` + 原因，无虚标真机/真实模型/GPU。

## 5. 规格与勘误裁决

### 5.1 ERR-P3-1（FT-E06 分码口径）—— 自洽，通过

`admission-errata.test.ts` 逐子条件断言：检查点缺失/无 id→`CHECKPOINT_MISSING`；`gateStatus` 非 passed→`GATE_DENIED`；`teachable=false`/证据断裂→`EVIDENCE_BROKEN`；未封口→`DRAFT_NOT_SEALED`；modeled/guided→`GATE_DENIED`；重复卡→`GATE_DENIED`。与 `gates.ts` 短路顺序及 §9.3 FT-E06 / §5.9.3 #22–25 一致，未发现明文冲突。

### 5.2 ERR-P3-2（复述门禁缺失）—— **medium 阻断项，P0 闭环前必须处理**

**核实结论：规则层确实没有实现复述门禁，不是实现者没找到已有规则。**

- 规格要求：§5.7 `retellState`（none/pending/corrected/not_applicable，pending→blocked + `RETELL_PENDING`）；§6.4 L1402「阶段与复述满足 §5.7」；§9.3 FT-E03「准入门禁未过（复述/阶段/证据）→ `GATE_DENIED`」。
- 代码现状：`web/src/runtime/rules/admission/types.ts` 的 `CheckpointLike`（L6–11）未带 `retellState`；`gates.ts`（L22–76）无复述分支；全 `rules/` 目录 grep 不到 `retell/RETELL`；`FT-E03` 仅断言 `gateStatus=denied`。当前带 `retellState='pending'` 且 `gateStatus='passed'` 的检查点可通过准入，与 §5.7 示例相悖。
- 定性：这是**继承自 PR2 规则层的规格缺口**（PR2 R2 复核未捕获）；PR3 按写路径白名单未改 `rules/**`，Fake 层本身未违规。但 P0 退出条件 §10.2「§6 规则纯函数全绿 / 门禁闭合」不能据此判定达成，**不能因 651 全绿默认规格闭环**。
- 建议修复（规则层后续补丁，不得在 PR3 fakes 内夹带）：`CheckpointLike` 增加 `retellState` 字段；`gates.ts` 增加复述阻断分支（pending/未达标→`GATE_DENIED`，`RETELL_PENDING` 本地 reasonCode）；补 FT-E03 复述分支真实触发 + 码断言；重算 coverage/trace；终审报告把该项列为显式开放缺口，Owner 确认后再闭环。

### 5.3 ERR-P3-3（PR1 非阻断备注）—— 知悉项，无冲突。

## 6. 保护边界与纪律

- `contracts/`、`fixtures/`、`web/src/runtime/contracts/`、`web/src/runtime/rules/`、`web/package.json`、`pnpm-lock.yaml`、`.gitignore`、`web/.github/` 与基线 `4b03f174` **零 diff**；PR1 契约/fixtures/测试/`l1/report.*`/`review-r*` 未改；PR2 规则源码/证据/审核归档/契约 errata 未改，唯一改动测试为 `ft-ownership-map.test.ts`。
- `AGENTS.md` 仅 §2 追加 1 行索引；§4 六条硬约束逐字未动。
- `git ls-remote --heads git@github.com:ki0p-ec/dschat-byok.git feat/runtime-p0-pr3-fakes` 返回空，本地分支未 push。
- 提交序：`1b556fa`(A) → `2c213a3`(A2) → `d92632d`(B, L2 证据) → `399c27c`(A3) → `54e16d6`(报告定稿)；`399c27c..HEAD` 仅 `report-pr3.json/.md`。

## 7. Findings 明细（按严重程度）

| ID | 级别 | 文件:行 | 问题 | 建议修复 |
| --- | --- | --- | --- | --- |
| F1 | medium | `web/src/runtime/rules/admission/gates.ts:22` | 复述门禁未编码：`CheckpointLike` 缺 `retellState`、`gates.ts` 无复述分支，FT-E03 复述子条件无真实触发/断言；pending 复述检查点可放行。PR2 规则层继承缺口，PR3 未违规但 P0 闭环前必须补。 | 规则层补丁：补 `retellState` 字段 + 阻断分支（`GATE_DENIED`/`RETELL_PENDING`）+ FT-E03 复述断言；重算 coverage/trace；登记开放缺口经 Owner 确认。 |
| F2 | low | `work/desktop-runtime/l2/report-pr3.md:78`（另 `scripts/run-l2-probes.mts:8`、`scripts/build-l2-meta.mts:6`） | 复现命令 loader 误写为不存在的 `loader.mts`，真实为 `loader.mjs`（index.json/report json 已正确）。 | 3 处 `loader.mts` → `loader.mjs`。 |
| F3 | low | `contracts/runtime/v1/ft-coverage-map.json`（FT-A14/A15） | A14/A15 场景与计划 §9.3 漂移：背压缓冲上限/暂停产出、afterSeq 已回收显式错误未实现未断言；fakes 无背压机制，afterSeq 缺失/已回收 seq 静默无错（`runtime.ts:294-327`）。 | 二选一：补背压与 afterSeq 已回收显式错误 + FT；或矩阵/方案改口径并登记勘误。 |
| F4 | low | `web/test/runtime/rules/ft-f-sync.test.ts`（另 FT-C02/E09/A08） | `EMPTY_TEXT`、`SEQ_CONFLICT` 仅断言字段名/状态，未断言 `Error.code`。 | 补 `assert.equal(r.code, …)` 锁定分支。 |
| F5 | low | `work/desktop-runtime/l2/walkthrough/inbox-batch.json` | AI 卡终态 pending，未演示批量 admitted；executor run 无 event 回流，trace 环不闭合；报告口径高于产物。 | 驱动器按 run 内 seq 重编号使事件回流；补二批 admitted；或下调报告/index 口径。 |
| F6 | info | `work/desktop-runtime/l2/report-pr3.json`（commitDiscipline） | 文案未显式标注 B(`d92632d`) 在 A3(`399c27c`) 之前，顺序易误读；代码证据一致。 | 注明 A→A2→B→A3→报告定稿顺序。 |
| F7 | info | `work/desktop-runtime/l2/report-pr3.md:15` | lint 文件数自报 353，实测 354。 | 改为 354。 |
| F8 | info | `web/src/runtime/fakes/node.ts:213` | H06 坏重连未回退 `pairing_rejected`；H05 未断言 expired 瞬态；H08 无独立 Task `held` 实体；J06 重启为规则层状态透传。 | 后续 L2 补强：回退配对状态、断言瞬态、补 held 实体、注释重启口径。 |

## 8. 结论

PR3 Fake 集成层切片的工程实现、门禁、FT 注册、L2 证据可复现性与边界纪律整体干净，17 个 PR3 FT 与 130 累计 FT 覆盖属实，47 码闭集基本真实覆盖，三链路确定性零 diff。**唯一阻断项为 F1（复述规则门禁缺失）**：属 PR2 规则层继承缺口，需在 P0 终审前以规则层补丁 + FT 补强闭环并显式登记；其余 F2–F8 为低/信息级文档与口径修正。裁决 `request_changes`。
