# P0 PR3 R2 独立复审报告（Fake 集成层 / L2 探针）

**VERDICT: PASS**

- 审核轮次：R2（同一独立审核员，R1 审核人；未参与 PR3 返工实现）
- 被审 worktree：`/home/user/Doubao/chats/729305557991426/wt-p0-pr3`
- 分支：`feat/runtime-p0-pr3-fakes`
- reviewed_head_sha：`985d7ec942d9bf3d199ca5d990acdfad036ea423`
- 代码 commit（A4）：`98740befffb3fc426066673814bbf38acc64f5fc`
- 独立切片基线（slice_base_sha）：`5bc1d95faeed10b268d1ab74fa8e8beb33d8d046`（PR2 R3 PASS head）
- 隔离纪律：只读被审 worktree；门禁在 worktree `web/` 实跑；基线/干净复现克隆在 `/tmp/p0-pr3-review-r2/`；未修改 tracked/untracked 文件，未 commit/push/开改 PR。审毕 `git status --porcelain` 为空，HEAD = `985d7ec` 未变。

## 1. 门禁独立复跑结果（日志 `/tmp/p0-pr3-review-r2/logs/`）

| 命令 | exit | pass | fail | 文件数 | 结论 |
| --- | --- | --- | --- | --- | --- |
| `pnpm install --frozen-lockfile` | 0 | — | — | — | lockfile 无 diff |
| `pnpm type` | 0 | — | — | — | tsc 无类型错误 |
| `pnpm lint` | 0 | 0 warn | 0 err | **356** | oxlint 356 文件，与自报一致 |
| `pnpm test` | 0 | **660** | **0** | 93 | 616 + 44 = 660 |
| `pnpm test:runtime` | 0 | **217** | **0** | **39** | 173 + 44 = 217；文件 26 → 39 |
| legacy 根直跑 `node --import …/loader.mjs --test test/*.test.ts` | 0 | **443** | **0** | 56 | 零回归 |
| `pnpm build` | 0 | — | — | — | rspack 成功；`dist/` 未提交 |

**干净克隆复现（最强证据）**：`/tmp/p0-pr3-review-r2/clean-clone` checkout `985d7ec`，独立 `pnpm test` = **660 / 0**（日志 `clean-clone-test.log`），不依赖任何未提交本地文件；排除本地假绿。克隆内重跑 `run-l2-probes.mts` + `build-l2-meta.mts` 后，tracked 文件 git status/diff = **ZERO_DIFF**，产物确定性、可复现，meta 重写字节不变，不覆盖 `report-pr3` 与归档。

**基线独立核验**：`/tmp/p0-pr3-review-r2/base-clone` checkout `5bc1d95`，实测 runtime **173/0/26 文件**、legacy **443/0/56 文件**，全量 616。算术闭合：616 + 44 = 660、173 + 44 = 217、文件 26 → 39、legacy 443 = 443。测试 churn：**新增 13、修改 1、删除 0**；无删旧测试凑数，未发现 R1 已存在断言被放宽改写。

## 2. R1 八条 findings 关闭情况

| # | 级别 | 主题 | 状态 | 证据 |
| --- | --- | --- | --- | --- |
| F1 | medium | 复述门禁缺失 | **closed** | `rules/admission/gates.ts` L47-67 实现 retellState 分支（省略默认 none、闭集外 `CONTRACT_ENUM_UNKNOWN`、pending → `GATE_DENIED`/审计 `RETELL_PENDING`）；`types.ts` `CheckpointLike.retellState` 可选。L2 集成测试 `retell-gate-l2.test.ts`：pending 零 admitted、corrected 放行、混 pending 稿整批回滚 pending。ERR-P3-2 状态 `closed`；旧口径 grep 无残留。 |
| F2 | low | loader.mts 笔误 | **closed** | 脚本注释、`index.json` reproductionCommand、`report-pr3.md` 命令路径均为真实 `loader.mjs`；非归档文件无 `.mts` 命令路径残留（现存 `.mts` 字样仅在 R1 归档与历史叙述文本）。 |
| F3 | low | 背压与已回收/非法游标 + 双场景 | **closed（残余 low 见 R2-1）** | `runtime.ts` 有界 `bufferLimit`（缺省 1024，测试注入 2）、有限泵 `pump`/`paused`、`recycledBeforeSeq` 水位；达上限暂停、已入队小事件零丢失、排空后 `pumpRun` 恢复按序拿到 seq=3；超预算 `OUTPUT_TOO_LARGE` 精确终止；流程有限可终止。已回收/非法游标抛携带 ErrorEnvelope 的受控错误，合法 `afterSeq` 正确续读。FT-A14/A15 同时保留 map 短标签回放/快照一致性断言与 §9.3 背压、受控错误断言；ERR-P3-4 登记漂移。 |
| F4 | low | 47 码覆盖与直断言扫描 | **closed（残余 info 见 R2-2/R2-3）** | `SEQ_CONFLICT` 已在 FT-A08（`ft-a-seq.test.ts:22`）、FT-F07（`ft-f-sync.test.ts:50`）精确 `.code` 断言；47/47 covered、gap 空。 |
| F5 | low | walkthrough 两阶段与双 run 事件 | **closed** | `inbox-batch.json` 同时保留 pending 快照（`batchState=pending`、`pendingIds=[draft_ai_01]`、`admittedIds=[]`、`inReviewQueue=false`）与批量 admitted 结果；`events.jsonl` 两 run 各自 seq=1、`(runId,seq)` 唯一；evidence/trace 双向链闭合。 |
| F6 | info | commitDiscipline 文案 | **closed** | 报告序列 A=1b556fa → A2=2c213a3 → B=d92632d → A3=399c27c → 54e16d6 → b8297fb → 530971a → A4=98740be → B4=985d7ec，与 `git log --oneline` 逐条一致。 |
| F7 | info | lint 文件数 | **closed** | 实测 356 文件、0 warning / 0 error，与自报一致。 |
| F8 | info | 4 项 L2 补强 | **closed** | H06 坏指纹 `pairing_rejected` 真实迁移；H05 `expired` 瞬态处置前断言且 history 落痕；H08 Task 实体 `status=held`、history 落痕、新租约不抢占；J06 新建独立 `makeWorld` 实例从快照恢复、pending 幂等重试不重复准入。 |

## 3. FT 覆盖与 130 evidencePath

- 全仓 `test('FT-…')` 标题首位注册 **130** 个唯一 ID，与冻结 `ft-coverage-map.json` **精确相等**；分组 25 / 88 / 17，无矩阵外游离 ID。
- `ft-ownership-map.test.ts` 是唯一获准改动的 PR2 测试：标题集合 = 矩阵；源码 FT token 全在闭集（R2 强化的闭集检查，无放宽）。
- L1 索引 88 条 = ownerPr=2 集合；L2 索引 17 条 = ownerPr=3 集合；`testFile`/`testTitle`/`evidenceRefs` 磁盘全部存在。`evidence-index.test.ts` 在干净克隆 HEAD 下断言 130 个 `evidencePath` 目录全部存在，被索引证据文件均已提交。

## 4. 47 错误码覆盖真实性与两项裁决

- `codes.ts` 闭集 47 条；覆盖表 **47/47 covered、gap 空**，每码至少有测试引用。
- **SEQ_CONFLICT（R1 弱覆盖已修复）**：FT-A08/F07 均有精确 `.code` 断言，不再仅断言 status/audit reasonCode。
- **EMPTY_TEXT（分层如实说明）**：冻结 `ftRefs` 为 FT-C02/FT-E09，但这两个 FT 标题测试只断言 `blankTextField` 返回空字段名，**未断言信封 `Error.code='EMPTY_TEXT'`**；精确 `.code` 断言在非 FT 辅助测试 `ft-e-admission.test.ts` L86-93。映射自洽，但 47 码中 EMPTY_TEXT 的信封级断言不在其 ftRefs 具名 FT 内，终审/PR 正文需如实表述该分层，勿写成「47 码每条都在具名 FT 标题测试内断言信封码」。
- **游标码裁决（R2-1，low 非阻断）**：已回收/非法游标信封 code 复用 `SEQ_CONFLICT`。按 §5.9.3 #27，该码语义为**同序号哈希不一致**（FT-F07/A08），陈旧/非法游标并非哈希冲突，存在语义拉伸。`ErrorEnvelope` 按设计不携带业务 reasonCode（`reasonCode` 仅在 AuditEvent），调用方在信封上仅凭 code 无法区分二者，需读 message/detail；审计侧另有 `CURSOR_RECYCLED`/`CURSOR_INVALID`。FT-A15 规格仅要求「显式错误、不静默重放」，未指定唯一码；47 码闭集也无专用陈旧游标码，ERR-P3-4 已登记映射依据。**建议**：终审可先行接受；后续契约层可增列专用陈旧游标码，或将已回收→`RUN_PROCESS_LOST`、非法→`CONTRACT_MALFORMED_JSON`，保留本地 reasonCode。

## 5. 三条 L2 链路

- **walkthrough**：两任务 completed；executor 带 reader provenance；Evidence text/view + webSources（无 userinfo），哈希可复算；Checkpoint passed/teachable/sealed；显式卡 admitted；AI 卡两阶段 pending→admitted；两 run 事件回流、`(runId,seq)` 唯一；链闭合。
- **chain-backup**：`BACKUP_FAILED` 阻断 + 目标原状；`POLICY_BLOCKED` fail-closed；重试 recorded + 预授权放行；配额耗尽不删在用；`RESTORE_CONFLICT` → conflicted。
- **chain-node**：`LEASE_EXPIRED` 先入 expired 瞬态；可重派 requeued 幂等；不可重派 hold + Task held + `TASK_NOT_RECLAIMABLE`；备胎 `same_role_alt` 留痕；`NODE_OFFLINE` 拒派；孤儿 `RUN_PROCESS_LOST` 不续跑。
- 一致性自检在内存驱动器重算并与磁盘 JSON/JSONL deepEqual；干净克隆重跑产物与内存一致，非手编死数据。

## 6. 边界与保护复核

- 零改动：PR1 冻结 `contracts/`、`fixtures/`、`web/src/runtime/contracts/`、`web/src/runtime/rules/`、`package.json`、`pnpm-lock.yaml`、`AGENTS.md` §4（仅新增一行 PR3 目录登记）、`web/.github/`、`codes.ts`、`ft-coverage-map.json`。
- 切片 diff `5bc1d95..985d7ec` 只含 PR3 新增 fakes 源码/测试/集成测试/PR3 契约勘误/L2 证据/脚本/两个新索引目录 + 唯一改动的 PR2 测试；无 PR2 规则源码、无其他 PR2 测试、无原 PR2 L1 文件改动。
- `A4..B4` 仅 `report-pr3.json/.md` 两份；R1 归档（`p0-pr3-code-review-r1.md`、`review-pr3-r1.json`）相对 `b8297fb` 零改动。
- 报告 SHA：`implementationCommitSha`/`testedCodeCommitSha` = `98740be`，`stackParentSha` = `5bc1d95`；L3/L4/L5 均 null + 原因，无虚标。
- fakes 源码无 `process.env`/`fetch`/真实 URL/`child_process`/fs 访问，无秘密明文字面量；Adapter 闭集挂载，`dsh-go` 等闭集外标识拒绝 `CAPABILITY_UNSUPPORTED`。远端分支 `feat/runtime-p0-pr3-fakes` 仍未 push。

## 7. 遗留项（均非阻断）

| ID | 级别 | 说明 |
| --- | --- | --- |
| R2-1 | low | 游标信封 code 复用 `SEQ_CONFLICT` 语义拉伸；建议未来专用码或改映射，见 §4。 |
| R2-2 | info | 覆盖生成器为文件级 grep，标题归因到文件首标题；建议改函数体块解析。 |
| R2-3 | info | EMPTY_TEXT 信封级断言在非 FT 辅助测试；终审如实说明分层。 |
| R2-4 | info | evidence-index 标题匹配为子串包含，非标题首位精确匹配；健壮性备注。 |

**结论：PASS**，可进入全局终审。详细机读结论见同目录 `report.json`。
