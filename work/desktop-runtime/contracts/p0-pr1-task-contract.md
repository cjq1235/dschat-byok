# P0 PR1 任务契约（契约层）

- 分支：`feat/runtime-p0-pr1-contracts`
- 基线 HEAD：`b7f87447d78435900afb75318f6fd3eb55deafec`（origin/main）
- 授权：Owner 于 2026-12-31 明确指令推进 P0 PR1–PR3 实施；本阶段全部代码位于独立新目录且不接进既有聊天/学习主路径，不违反现行 AGENTS.md §4.6 无后端/无云同步边界。

## 目标
冻结 §5 全部 P0 DTO/实体 JSON Schema、47 错误码闭集与枚举闭集、profileHash 归一化、秘密禁区扫描、合法/非法/边界 fixture、130 条 FT 唯一主归属表；纯函数，零 DOM/网络/存储/Provider/React import。

## 写路径白名单
- `contracts/runtime/v1/**`、`fixtures/runtime/v1/**`
- `web/src/runtime/contracts/**`、`web/test/runtime/**`
- `web/package.json`（仅 scripts.test / scripts.test:runtime）
- `AGENTS.md`（仅 §2 目录地图表追加两行）
- `work/desktop-runtime/contracts/**`、`work/desktop-runtime/l1/**`
- `docs/review/p0-pr1-code-*`（独立审核报告归档）

## 验收门禁
`pnpm type` / `pnpm lint`（0 warning 0 error）/ `pnpm test`（fail=0，pass=443 基线 + PR1 新增）/ `pnpm test:runtime`（覆盖根直属与子目录）/ `pnpm build`（exit 0，`web/dist/` 不提交）。

## 停机与熔断
基线任一红即停工；同一失败指纹 + 同一改动集合连续无进展 3 次即熔断并报告，区分代码缺陷 / 瞬时环境 / 权限阻塞。

## 红线
不 push、不开/不改/不合 PR、不 merge/rebase；不碰主 checkout 与其他 worktree；不碰 `web/.github/`；不 `git add .`/`-A`；不装新依赖；不写 Tauri/Go/真实 CLI/网络/真机；不改既有 `web/src` 业务代码与 `learning/ports`；不写 `runtime/rules`、`runtime/fakes`；不复制 PR #11 docs；不改 ADR 状态。
