# P0 PR2 任务契约（规则层）

- 分支：`feat/runtime-p0-pr2-rules`
- 栈叠 parent HEAD：`f3a1491708b4a5e1374368e2d6726f638e884312`（PR1 已审 PASS head；PR #12 已 OPEN 未合并）
- 上游 main 基线：`b7f87447d78435900afb75318f6fd3eb55deafec`
- 授权：Owner 于 2026-12-31 明确指令推进 P0 PR1–PR3 实施；本阶段全部代码位于独立新目录且不接进既有聊天/学习主路径，不违反现行 AGENTS.md §4.6 无后端/无云同步边界。

## 目标
按方案 §5.11、§6、§7.3 实现无副作用纯函数规则集（六子目录）：DAG 编排、角色路由与 Owner 仲裁、节点租约、备份策略、双轨准入、同步合并。零内部可变状态；零 DOM/fetch/WebSocket/存储适配/node:fs/node:path/node:crypto/网络库/React/Provider import；跨模块只允许 import PR1 `web/src/runtime/contracts` 纯函数/类型与规则目录内相对模块。

## 写路径白名单
- `web/src/runtime/rules/{dag,route,node,backup,admission,sync}/**`
- `web/test/runtime/*.test.ts`、`web/test/runtime/rules/**`（不在 `integration/` 写 PR3 集成测试）
- `AGENTS.md`（仅 §2 目录地图表在 PR1 新行后追加 1–2 行；§1/§3/§4/§5/§6 与六条硬约束逐字不动）
- `work/desktop-runtime/contracts/**`（仅 PR2 契约）、`work/desktop-runtime/l1/**`（仅 `report-pr2.*` / `pr2-*` / `review-pr2-*`，不覆盖 PR1 `report.json`/`report.md`/`review-r1.*`/`review-r2.*`）
- `docs/review/p0-pr2-code-*`（后续独立审核报告归档）

## 禁止修改
`contracts/runtime/v1/**`、`fixtures/runtime/v1/**`、`web/src/runtime/contracts/**`、`web/src/runtime/fakes/**`、PR1 已有测试文件、`web/package.json`、`pnpm-lock.yaml`、既有 `web/src/` 业务代码、`web/src/learning/ports/`、`.github`。

## 验收门禁（动态公式，不写死旧值）
- `pnpm type` exit 0；`pnpm lint` 0 warning / 0 error；`pnpm test` exit 0、fail=0，pass = 基线 493 + PR2 新增通过顶层 test 数；`pnpm test:runtime` 覆盖根直属与子目录全部文件；`pnpm build` exit 0（`web/dist/` 不提交）。
- 结构测试：`web/src/runtime/rules/` 零禁用 import、零模块可变状态、规则函数不 mutate 输入。

## 基线实测（未改代码前）
Node v22.24.0 / pnpm 11.7.0；install exit 0（lockfile 未改）；type 0；lint 282 文件 0/0；test 493 pass / 0 fail；test:runtime 50 pass / 0 fail / 13 文件；build 0。日志 `/tmp/p0-pr2-baseline/`。

## 停机与熔断
基线任一红即停工；同一失败指纹 + 同一改动集合连续无进展 3 次即熔断并报告，区分代码缺陷 / 瞬时环境 / 权限阻塞；不通过删改测试断言变绿。若发现必须改 PR1 冻结契约才能闭合规格的硬阻塞，停下报告，不擅改。

## 红线
不 push、不开/不改/不合 PR、不 merge/rebase；不碰主 checkout 与其他 worktree；不碰 `web/.github/`；不 `git add .`/`-A`；不装新依赖；不写 Tauri/Go/真实 CLI/网络/真机/DB 迁移/后端；不改既有业务代码与 `learning/ports`；不反向 import fakes/业务层；不改 ADR 状态；不复制 PR #11 docs。

## 回退
删除 `web/src/runtime/rules/`、`web/test/runtime/rules/` 与本 PR2 契约/证据文件，回滚 AGENTS.md §2 追加行；PR1 栈叠不动，既有链路无行为变化。
