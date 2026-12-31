# P0 PR3 报告（Fake 集成层 / L2 探针）

- 分支：`feat/runtime-p0-pr3-fakes`
- 栈叠 parent：`4b03f174f4ff2a10a36539d527ef49f7ed3b32fe`（PR2 最终已审 PASS head；上游 PR #12/#13 OPEN 未合并）
- 代码 commit：A=`1b556faf3ecf20c3d019e00bb9e82517cf26d01b`，A2=`2c213a354bb3ac3c547edf5944a66677b353bda9`，A3=`399c27c9c2729445474fe607cdccbbc67274f2d6`（testedCodeCommitSha 同 A3）
- 审核状态：**待 R1 独立审核**
- 授权：Owner 于 2026-12-31 明确指令推进 P0 PR1–PR3 实施；本阶段全部代码位于独立新目录且不接进既有聊天/学习主路径，不违反现行 AGENTS.md §4.6 无后端/无云同步边界。

## 门禁结果（wt-p0-pr3/web/，日志 `/tmp/p0-pr3-gates/`）

| 命令 | exit | 结果 | 备注 |
| --- | --- | --- | --- |
| `pnpm install --frozen-lockfile` | 0 | lockfile 无 diff | `pnpm-lock.yaml` 未改 |
| `pnpm type` | 0 | 无类型错误 | tsc 退出 0 |
| `pnpm lint` | 0 | 353 文件，0 warning / 0 error | oxlint |
| `pnpm test` | 0 | 651 pass / 0 fail | 基线 612 + 新增 39 |
| `pnpm test:runtime` | 0 | 208 pass / 0 fail / 37 文件 | 基线 169 / 26 文件，新增 39 |
| legacy 根直跑 `test/*.test.ts` | 0 | 443 pass / 0 fail / 56 文件 | 零回归 |
| `pnpm build` | 0 | rspack 编译成功 | `dist/` 不提交 |
| `run-l2-probes.mts` | 0 | 三链路产物回读逐字节一致，重跑哈希不变 | 确定性自检通过；另有一致性测试深比较磁盘产物 |

动态公式：`finalPass = baselinePass + addedPass`；`test` 612+39=651，`test:runtime` 169+39=208，`fail=0`，legacy 443 零回归。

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

## 错误码覆盖

47/47 码均有真实行为或规则单测断言（`work/desktop-runtime/l2/error-code-coverage.json`），无 gap。L1 = PR1/PR2 既有规则/契约单测，L2 = PR3 Fake 本地探针；映射方法与逐码 tests 记录见该文件。

## 三条 L2 链路证据

- **walkthrough**（`work/desktop-runtime/l2/walkthrough/`）：两任务 completed、provenance 注入、Evidence text/view + webSources 哈希可复算、Checkpoint passed/teachable/封口、显式卡 admitted、AI 卡 pending 批量放行、trace 双向可追溯、载荷无秘密。
- **chain-backup**（`work/desktop-runtime/l2/chain-backup/`）：BACKUP_FAILED 阻断且目标原状、POLICY_BLOCKED 门禁 fail-closed、重试 recorded + 预授权放行、配额耗尽不删在用副本、RESTORE_CONFLICT conflicted + `explicit_confirm` 闭集处置。
- **chain-node**（`work/desktop-runtime/l2/chain-node/`）：LEASE_EXPIRED、可重派 requeued 幂等去重、不可重派 hold + TASK_NOT_RECLAIMABLE、预授权备胎四环留痕、NODE_OFFLINE 拒派、孤儿 RUN_PROCESS_LOST 不续跑。

trace 矩阵：`work/desktop-runtime/l2/trace-matrix.json`（14 需求全出现；除 VLLM-01 外每个需求至少一个 FT；VLLM-01 无 P0 FT 待 L4/L5，GOOG-01 L1/L2 部分闭环、真实模型/CLI 留 L4）。

## PR2 遗留承接

- **R2-N1**（ERR-P3-1）：实测 FT-E06 各子条件精确分码——检查点缺失/无 id=`CHECKPOINT_MISSING`；gateStatus 非 passed=`GATE_DENIED`；teachable=false/证据断裂=`EVIDENCE_BROKEN`；未封口=`DRAFT_NOT_SEALED`；阶段 modeled/guided=`GATE_DENIED`；重复卡=`GATE_DENIED`。
- **R2-N2**（ERR-P3-2）：被拒分支 `ok=false`、`admitted=false`、零正式写入、既有卡不被覆盖；复述未过路径尚未编码进规则层，不伪造断言，列为后续补强项。
- **ERR-P3-3**：PR1 R2 非阻断备注知悉（顶层消息带合法 `schemaVersion`；画像不构造含 `undefined` 数组）。

勘误：`work/desktop-runtime/contracts/p0-pr3-errata.json / .md`（ERR-P3-1 / P3-2 / P3-3）。

## 证据层级与未闭环项

- L1：PR1/PR2 规则/契约单测；L2：PR3 Fake 本地探针（纯内存、确定性虚拟时钟）。
- L3 真机 WebView 运行时、L4 真实模型/CLI/OAuth/vLLM/GPU、L5 端到端真人验收：均为 `null` + 原因，未取得真实模型/真机/GPU 验证证据，不虚标。

## 复现命令

```bash
node --import /opt/vm/preinstall/npm-global/lib/node_modules/tsx/dist/loader.mts work/desktop-runtime/scripts/run-l2-probes.mts
node --import /opt/vm/preinstall/npm-global/lib/node_modules/tsx/dist/loader.mts work/desktop-runtime/scripts/build-l2-meta.mts
```

## 回退

纯新增目录；删除 `web/src/runtime/fakes/`、`web/test/runtime/fakes/`、`web/test/runtime/integration/` 下 PR3 新增文件，还原归属测试到 PR2 版本，删除本 PR3 契约/勘误/L2 证据与脚本，回滚 AGENTS.md §2 追加行；PR1/PR2 栈叠不动。
