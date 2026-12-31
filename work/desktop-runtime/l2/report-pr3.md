# P0 PR3 报告（Fake 集成层 / L2 探针）

- 分支：`feat/runtime-p0-pr3-fakes`
- 栈叠 parent：`5bc1d95faeed10b268d1ab74fa8e8beb33d8d046`（PR2 R3 最终已审 PASS head；上游 PR #13 OPEN 未合并）。PR3 分支经 merge `530971a` 合入该 PR2 head（复述门禁 ERR-4 补丁）；独立切片审核 diff 基线为 `5bc1d95..HEAD`。
- 代码 commit：A4=`98740befffb3fc426066673814bbf38acc64f5fc`（testedCodeCommitSha / implementationHeadSha 同 A4）；本报告为 B4。
- 审核状态：**PASS（PR3 R2 独立审核 PASS + P0 全局终审 Round 1 PASS）**。
- **P0 全局终审**：由未参与三片实现与切片审核的全新独立终审 Agent（`s_000HEpjqWDG`）在干净克隆对 `56ed6e918ed6623efd3bab4267a463ea6d1d4dc8`（代码 commit A4 `98740befffb3fc426066673814bbf38acc64f5fc`，相对 A4 仅审核归档与状态字段）做整体退出验收，结论 **VERDICT: PASS**：`pnpm test` 660 pass/0 fail、`test:runtime` 217 pass/39 文件、legacy 443 pass、type/lint/build 全 exit 0、基线链 443→493→612→616→660 逐锚点核实、三条 L2 链路与探针复现零 diff、130 FT 与 14 需求 trace 闭合、130/130 `evidencePath` 落盘、回退与红线核验通过；按测试函数块独立核实 47 码。归档：`docs/review/p0-global-final-review-r1.md`、`work/desktop-runtime/l2/review-global-r1.json`。终审 PASS 后仅归档这两份报告并更新本报告状态字段，代码/测试/scripts 零 diff；其非阻断备注（F-01～F-05）原样保留未擅改，详见 PR 正文披露。。R1 `request_changes`（1 Medium + 4 Low + 3 Info）8 条已全部关闭；R2 由同一独立审核员复审通过（被审 HEAD `985d7ec942d9bf3d199ca5d990acdfad036ea423`，代码 commit A4 `98740befffb3fc426066673814bbf38acc64f5fc`；干净临时克隆实测 `pnpm test` 660 pass / 0 fail、`test:runtime` 217 / 0 / 39 文件、legacy 443，探针与 meta 重跑零 diff）。R2 归档与报告：`docs/review/p0-pr3-code-review-r2.md`、`work/desktop-runtime/l2/review-pr3-r2.json`。R2 之后仅新增该两份审核报告并更新本报告审核状态字段，代码/测试零 diff。
- **R2 非阻断备注（如实移交全局终审）**：① R2-1（low）A15 已回收/非法游标复用闭集码 `SEQ_CONFLICT` 存在语义拉伸（闭集无专用陈旧游标码，已在 ERR-P3-4 登记）；② R2-2 覆盖索引生成器按文件级 grep 归因测试标题，粒度偏粗；③ R2-3 `EMPTY_TEXT` 信封级 `.code` 相等断言位于非 FT 辅助测试 `ft-e-admission.test.ts` L86–93，其 `ftRefs` 具名 FT-C02/FT-E09 断言的是契约层空字段拒绝，全局终审与 PR 正文按此分层如实陈述；④ R2-4 部分测试标题含 FT ID 子串引用（描述性引用，130 唯一具名覆盖已另核）。
- 授权：Owner 于 2026-12-31 明确指令推进 P0 PR1–PR3 实施；本阶段全部代码位于独立新目录且不接进既有聊天/学习主路径，不违反现行 AGENTS.md §4.6 无后端/无云同步边界。

## 提交序列（不可变，未 amend）

`A=1b556fa → A2=2c213a3 → B=d92632d（L2 证据初稿，位于 A2 与 A3 之间）→ A3=399c27c → 54e16d6（报告定稿，R1 被审 HEAD）→ b8297fb（R1 审核报告归档）→ 530971a（合入经 R3 审核的 PR2 head 5bc1d95）→ A4=98740be（本次 R1 返工）→ B4=本报告定稿`。A4..B4 仅 `report-pr3.json/.md` 两份报告文件，不含 web/ 代码或测试改动。R1 归档 `docs/review/p0-pr3-code-review-r1.md`、`work/desktop-runtime/l2/review-pr3-r1.json` 只读未改。

## 门禁结果（wt-p0-pr3/web/，日志 `/tmp/p0-pr3-r1-rework-gates/`）

| 命令 | exit | 结果 | 备注 |
| --- | --- | --- | --- |
| `pnpm install --frozen-lockfile` | 0 | lockfile 无 diff | `pnpm-lock.yaml` 未改 |
| `pnpm type` | 0 | 无类型错误 | tsc 退出 0 |
| `pnpm lint` | 0 | 356 文件，0 warning / 0 error | oxlint |
| `pnpm test` | 0 | 660 pass / 0 fail | 栈基线 616 + 本次净增 44 |
| `pnpm test:runtime` | 0 | 217 pass / 0 fail / 39 文件 | 栈基线 173 / 26 文件，净增 44、文件 +13 |
| legacy 根直跑 `test/*.test.ts` | 0 | 443 pass / 0 fail / 56 文件 | 零回归 |
| `pnpm build` | 0 | rspack 编译成功 | `dist/` 不提交 |
| `run-l2-probes.mts` / `build-l2-meta.mts` | 0 | 探针、meta 各重跑两次 sha256 零 diff | 确定性自检通过；脚本不改写报告与归档文件 |

动态公式：`final pnpm test pass = 616 + 本 PR 相对 5bc1d95 净增（616 + 44 = 660）`；`final test:runtime pass = 173 + 净增（173 + 44 = 217）`；`fail=0`；legacy 443 零回归。R1 初次开工旧基线（旧 PR2 head 4b03f174）为 test 612 / runtime 169·26 / legacy 443，仅作历史记录。

## 17 个 PR3 主归属 FT（真实具名测试）

| FT | 文件 |
| --- | --- |
| FT-A09 | `web/test/runtime/fakes/runtime-ft.test.ts` |
| FT-A10 | `web/test/runtime/fakes/runtime-ft.test.ts` |
| FT-A11 | `web/test/runtime/fakes/runtime-ft.test.ts` |
| FT-A12 | `web/test/runtime/fakes/runtime-ft.test.ts` |
| FT-A13 | `web/test/runtime/fakes/runtime-ft.test.ts` |
| FT-A14 | `web/test/runtime/fakes/runtime-ft.test.ts` |
| FT-A15 | `web/test/runtime/fakes/runtime-ft.test.ts` |
| FT-D15 | `web/test/runtime/fakes/card-ft.test.ts` |
| FT-H04 | `web/test/runtime/fakes/node-ft.test.ts` |
| FT-H05 | `web/test/runtime/fakes/node-ft.test.ts` |
| FT-H06 | `web/test/runtime/fakes/node-ft.test.ts` |
| FT-H07 | `web/test/runtime/fakes/node-ft.test.ts` |
| FT-H08 | `web/test/runtime/fakes/node-ft.test.ts` |
| FT-H11 | `web/test/runtime/fakes/node-ft.test.ts` |
| FT-H12 | `web/test/runtime/fakes/node-ft.test.ts` |
| FT-I03 | `web/test/runtime/fakes/backup-ft.test.ts` |
| FT-J06 | `web/test/runtime/fakes/card-ft.test.ts` |

## 归属门禁升级（唯一授权改动的 PR2 测试）

`web/test/runtime/rules/ft-ownership-map.test.ts` 由 PR2 阶段「PR3 ID 不得提前注册」升级为全三片累计门禁：标题首位唯一 FT ID 集合 = **130** 且与矩阵完全相等；按 ownerPr 分组 25 / 88 / 17 全覆盖；源码 FT token 全在 130 闭集，无游离 ID；同 FT 多点调用另计调用点。

## 错误码覆盖与 evidencePath 落盘核验

- 47/47 码均有真实行为或规则单测断言（`work/desktop-runtime/l2/error-code-coverage.json`），无 gap。L1 = PR1/PR2 既有规则/契约单测，L2 = PR3 Fake 本地探针；映射方法与逐码 tests 记录见该文件。覆盖表除 ftRefs 标题映射外，另扫描规则/探针测试源码对码字面量的直接相等断言；抽查 15 码确认测试体含 code 字面量断言，不使用宽 `includes` 多码。
- **evidencePath 130/130 目录存在**：冻结 map 全部 130 条 `evidencePath`（`web/test/runtime/` 25 条、`work/desktop-runtime/l1/pr2-rules/` 88 条、`work/desktop-runtime/l2/pr3-runtime/` 17 条）在磁盘存在；`l1/pr2-rules/index.json` 88 条、`l2/pr3-runtime/index.json` 17 条的 FT ID 集合与 map 按 ownerPr 过滤结果精确相等，每条 `testFile` 存在且源码含 `testTitle`，PR3 索引引用的证据文件真实存在（断言见 `web/test/runtime/integration/evidence-index.test.ts`）。

## 三条 L2 链路证据

- **walkthrough**（`work/desktop-runtime/l2/walkthrough/`）：两任务 completed、provenance 注入、Evidence text/view + webSources 哈希可复算、Checkpoint passed/teachable/封口。AI 卡真实两阶段迁移：先 `pending`（此阶段复习队列与同步包均不含该卡），批量整批原子提交后 `admitted`；`inbox-batch.json` 同时保留批量前 pending 快照（`stages.pending`）与放行后结果（`batchDecision:'admitted'`、`admittedIds`、`items[].decision/status='admitted'`）。事件按各自 `runId` 从 1 回流，`(runId, seq)` 唯一且按 run 分组递增，reader/executor 两 run 均有事件记录；`trackId→taskId→runId→event→evidenceId→draftId→admissionId` 双向可追溯，载荷无秘密。
- **chain-backup**（`work/desktop-runtime/l2/chain-backup/`）：BACKUP_FAILED 阻断且目标原状、POLICY_BLOCKED 门禁 fail-closed、重试 recorded + 预授权放行、配额耗尽不删在用副本、RESTORE_CONFLICT conflicted + `explicit_confirm` 闭集处置。
- **chain-node**（`work/desktop-runtime/l2/chain-node/`）：LEASE_EXPIRED 先真实进入 `expired` 瞬态再处置、租约状态迁移历史留痕；可重派 requeued 幂等去重；不可重派类 hold 且 Task 实体 `status='held'`、`TASK_NOT_RECLAIMABLE`，held 任务不被后续新租约抢占；坏指纹重连配对状态真实迁移 `pairing_rejected`；预授权备胎四环留痕；NODE_OFFLINE 拒派、孤儿 RUN_PROCESS_LOST 不续跑。

trace 矩阵：`work/desktop-runtime/l2/trace-matrix.json`（14 需求全出现；除 VLLM-01 外每个需求至少一个 FT；VLLM-01 无 P0 FT 待 L4/L5，GOOG-01 L1/L2 部分闭环、真实模型/CLI 留 L4）。

## PR2 遗留承接

- **R2-N1**（ERR-P3-1）：实测 FT-E06 各子条件精确分码——检查点缺失/无 id=`CHECKPOINT_MISSING`；gateStatus 非 passed=`GATE_DENIED`；teachable=false/证据断裂=`EVIDENCE_BROKEN`；未封口=`DRAFT_NOT_SEALED`；阶段 modeled/guided=`GATE_DENIED`；重复卡=`GATE_DENIED`。本分码映射与 PR2 ERR-4 一致。
- **R2-N2**（ERR-P3-2，**closed**）：复述门禁规则层由 PR2 R3 补齐（`retellState=pending → GATE_DENIED / RETELL_PENDING`），经 R3 复审 PASS，merge `530971a` 带入本分支。PR3 以 `web/test/runtime/integration/retell-gate-l2.test.ts` 完成 L2 集成断言：pending 复述稿零 admitted、corrected 放行；批量路径含 pending 稿整批原子回滚，不混入正式库。
- **ERR-P3-3**：PR1 R2 非阻断备注知悉（顶层消息带合法 `schemaVersion`；画像不构造含 `undefined` 数组）。
- **ERR-P3-4**：登记 `ft-coverage-map.json` A14/A15 `scenario` 短标签与 §9.3 行 1680–1681 场景漂移——A14 map 短标签为「待序缓冲回放一致性」，§9.3 另要求背压暂停/零丢小事件/超预算终止；A15 map 短标签为「快照与回放一致性」，§9.3 另要求 afterSeq 已回收显式错误。冻结 map 未改，测试在 FT-A14/A15 体内同时实现并断言两边场景，错误信封 code 精确相等断言。

勘误：`work/desktop-runtime/contracts/p0-pr3-errata.json / .md`（ERR-P3-1 / P3-2 / P3-3 / P3-4）。

## R1 返工要点映射（F1–F8）

- **F1（Medium）**：复述门禁 L2 集成收口，见上 R2-N2 / ERR-P3-2。
- **F2（Low）**：三处 `loader.mts` 笔误改为真实 `loader.mjs`，全仓无残留（归档报告除外）。
- **F3（Low）**：Fake Runtime 补有界缓冲背压（`bufferLimit` 缺省 1024，测试可注入更小上限；达上限 `paused`、已入队小事件零丢失、排空后按序恢复；超预算终止不无限缓冲）与已回收/非法游标受控错误（`recycledBeforeSeq` 水位；`CURSOR_RECYCLED`/`CURSOR_INVALID`，信封 code 复用闭集 `SEQ_CONFLICT`）；FT-A14/A15 双侧断言，见 ERR-P3-4。
- **F4（Low）**：47 码覆盖复核，直断言扫描挂入补充规则测试；抽查 15 码通过。
- **F5（Low）**：AI 卡两阶段准入由状态机真实迁移产生；事件按 runId 回流、两 run 追溯链闭合。
- **F6（Low）**：提交序列如实写明，见上。
- **F7（Low）**：lint 文件数按本次实测 356 填写。
- **F8（Info）**：坏指纹 `pairing_rejected` 状态迁移并留痕；H05 `expired` 瞬态先断言后处置、历史留痕；H08 Task 实体 `held` 不被抢占；J06 崩溃后新建独立 World 实例从持久化快照恢复，幂等重试不重复准入。

## 证据层级与未闭环项

- L1：PR1/PR2 规则/契约单测；L2：PR3 Fake 本地探针（纯内存、确定性虚拟时钟）。
- L3 真机 WebView 运行时、L4 真实模型/CLI/OAuth/vLLM/GPU、L5 端到端真人验收：均为 `null` + 原因，未取得真实模型/真机/GPU 验证证据，不虚标。

## 复现命令

```bash
node --import /opt/vm/preinstall/npm-global/lib/node_modules/tsx/dist/loader.mjs work/desktop-runtime/scripts/run-l2-probes.mts
node --import /opt/vm/preinstall/npm-global/lib/node_modules/tsx/dist/loader.mjs work/desktop-runtime/scripts/build-l2-meta.mts
```

## 回退

纯新增目录；删除 `web/src/runtime/fakes/`、`web/test/runtime/fakes/`、`web/test/runtime/integration/` 下 PR3 新增文件，还原归属测试到 PR2 版本，删除本 PR3 契约/勘误/L2 证据与脚本，回滚 AGENTS.md §2 追加行；PR1/PR2 栈叠不动。
