# P0 PR3 任务契约（Fake 集成层 / L2 探针）

- 分支：`feat/runtime-p0-pr3-fakes`
- 栈叠 parent HEAD：`4b03f174f4ff2a10a36539d527ef49f7ed3b32fe`（PR2 最终已审 PASS head；PR #12/#13 OPEN 未合并）
- 授权：Owner 于 2026-12-31 明确指令推进 P0 PR1–PR3 实施；本阶段全部代码位于独立新目录且不接进既有聊天/学习主路径，不违反现行 AGENTS.md §4.6 无后端/无云同步边界。

## 目标
在 `web/src/runtime/fakes/` 定义并导出 `AgentRuntimePort` 接缝（方案 §5.2/§5.12），实现脚本化 Fake Runtime / Fake Adapter / Fake Node / Fake Backup / Fake CLI，裁决复用 PR2 `rules/` 纯函数；以确定性虚拟时钟与确定性 ID 在内存驱动器上跑三条 L2 链路（主链路、备份失败阻断、节点掉线+备胎/幂等），产出可复现 JSON/JSONL 证据；注册 17 个 `ownerPr===3` 主归属 FT 的真实具名测试，并把唯一授权的归属门禁测试升级为 130 全片累计口径。

## 失败返回约定（§5.2 / §5.9）
- 同步方法：统一 `{ ok: true; value: T } | { ok: false; error: ErrorEnvelope }`。`ErrorEnvelope` 符合 `error.schema.json`，`code` 取 47 闭集，`retriable:false`，`errId` 形如 `err_xxxxxxxx`，`message` ≤500 字符。
- 事件流：`subscribeRunEvents` 返回 `AsyncIterable<RunEvent>`；正常 EOF 闭合；取消/超时/进程丢失/超预算等异常终止以抛出携带 ErrorEnvelope 的受控 `FakeRuntimeError` 结束，并先写审计；终止后不再投递；续读必须带 `afterSeq`，不重放已确认事件。测试真实断言 `error.code`、`error.retriable===false` 与 Schema 合法。

## 写路径白名单
- `web/src/runtime/fakes/**`
- `web/test/runtime/fakes/**`、`web/test/runtime/integration/**`
- `web/test/runtime/rules/ft-ownership-map.test.ts`（唯一授权 PR2 测试单文件阶段升级，只加强不放宽）
- `work/desktop-runtime/contracts/p0-pr3-*`、`work/desktop-runtime/l2/**`、`work/desktop-runtime/scripts/{run-l2-probes,build-l2-meta}.mts`
- `AGENTS.md`：仅 §2 表格追加 PR3 索引行；§4 六条硬约束逐字不动。

## 禁止项
- 不 push、不开/改/合 PR、不 merge/rebase；不碰主 checkout、其他 worktree、`web/.github/`。
- 不改 `contracts/runtime/v1/**`、`fixtures/runtime/v1/**`、`web/src/runtime/contracts/**`、PR1 13 个根直属测试、PR2 `rules/**` 源码与测试（除归属测试单文件）、`web/package.json`、`pnpm-lock.yaml`。
- 不接真实 CLI/OAuth/账号/vLLM/GPU/Tauri/Go；不读真实 fs/配置根/凭据/`process.env`/`.env`；不写 IndexedDB/DB v12/归档 v5；不开真实网络；不 spawn 子进程；不引新依赖。
- `fakes/` 源码内禁用：`node:fs`/`node:fs/promises`/`node:path`/`node:child_process`/`node:http(s)`/`node:net`/`node:dgram`/`node:crypto`/`node:worker_threads`/`fetch`/`WebSocket`/`XMLHttpRequest`/`indexedDB`/`localStorage`/`document`/`window`/`process.env`/`React`/`idb`/`sql.js`。哈希复用 PR1 `profileHash.js` 的纯 TS `sha256Prefixed`/`sha256Hex`。

## 17 个 PR3 主归属 FT
`FT-A09`（事件流超时 RUN_TIMEOUT）、`FT-A10`（显式取消 RUN_CANCELLED）、`FT-A11`（进程丢失 RUN_PROCESS_LOST）、`FT-A12`（乱序待序缓冲）、`FT-A13`（超 maxOutputBytes OUTPUT_TOO_LARGE）、`FT-A14`（重启前事件流续接一致性）、`FT-A15`（快照与回放一致性）、`FT-D15`（重启 owner 未持久化回 UNASSIGNED）、`FT-H04`（租约派发/心跳在途）、`FT-H05`（心跳丢失 LEASE_EXPIRED）、`FT-H06`（重连指纹一致性）、`FT-H07`（可回收重派）、`FT-H08`（不可回收 TASK_NOT_RECLAIMABLE）、`FT-H11`（重启孤儿回收 RUN_PROCESS_LOST）、`FT-H12`（离线无新任务）、`FT-I03`（备份写失败 BACKUP_FAILED）、`FT-J06`（崩溃重启 pending 幂等）。

## 基线实测（未改代码前，日志 `/tmp/p0-pr3-baseline/`）
Node v22.24.0 / pnpm 11.7.0；install exit 0（lockfile 未改）；type 0；lint 0/0；`pnpm test` 612 pass / 0 fail；`pnpm test:runtime` 169 pass / 0 fail / 26 文件；legacy 根直跑 443 pass / 0 fail / 56 文件；build 0。

## 验收门禁（动态公式，不写死旧值）
- `pnpm install --frozen-lockfile` exit 0 且 lockfile 无 diff；`pnpm type` exit 0；`pnpm lint` 0 warning/0 error。
- `pnpm test` fail=0，pass = 基线 612 + PR3 新增通过测试数；`pnpm test:runtime` fail=0，记录 pass 数与实际文件数；legacy 443 零回归；`pnpm build` exit 0（`dist/` 不提交）。
- 复现命令跑通后 `git status --porcelain` 对已追踪文件无 diff。

## 停机与熔断
基线任一红即停工；同一失败指纹 + 同一改动集合连续无进展 3 次即熔断并报告阻塞，区分代码缺陷/瞬时环境/权限阻塞；不通过删改测试断言或放宽门禁变绿。若必须改 PR1 冻结契约才能闭合规格，停工报告，不擅改。

## 回退
删除 `web/src/runtime/fakes/`、`web/test/runtime/fakes/`、`web/test/runtime/integration/` 下 PR3 新增文件，还原归属测试到 PR2 版本，删除本 PR3 契约/勘误/L2 证据与脚本，回滚 AGENTS.md §2 追加行；PR1/PR2 栈叠不动，既有链路无行为变化。

## 提交纪律
两步不可变提交，禁止 amend：commit A = 契约/fakes 源码/测试/归属测试升级/勘误；commit B = L2 证据/索引/trace/错误码覆盖/`report-pr3`（`implementationCommitSha`/`testedCodeCommitSha` 写为 A）。A..B 只能是契约/证据报告/L2 生成产物，不含 `web/` 代码或测试改动。
