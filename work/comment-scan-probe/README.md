# comment-scan-probe（注释治理探针）

本目录服务于 ADR-013《注释治理最终方案》（唯一有效入口：[`docs/superpowers/plans/2026-12-29-comment-to-lint-final.md`](../../docs/superpowers/plans/2026-12-29-comment-to-lint-final.md)）。该主题已于 2026-12-29 执行完毕并收尾（见定稿 §8）。

## 入库文件与运行方式

只入库以下 3 个文件，均只读 `web/`，不改动产品代码：

| 文件 | 用途 | 运行命令（仓库根目录） |
|---|---|---|
| `scan-comments.mjs` | 用 `@babel/parser` 扫描 `web/src`、`web/test`、`rspack.config.ts` 的注释并按句打启发式标签 | `node work/comment-scan-probe/scan-comments.mjs` |
| `ports-ast-check.mjs` | 核对 `web/src/learning/ports/cardPort.ts` 文件级与顶层导出 JSDoc（`web/test/portsContract.test.ts` 的单文件核对版） | `node work/comment-scan-probe/ports-ast-check.mjs` |

依赖解析顺序：先查本目录 `node_modules`，找不到再回退查 `../../web/package.json` 的依赖（`web/package.json` 已在 devDependencies 锁定 `@babel/parser@8.1.9`）。因此只要先在 `web/` 跑过 `pnpm install`，无需在本目录额外安装即可直接运行。

> 注意：`scan-comments.mjs` 会覆写本目录 `out/comments.json` 与 `out/summary.json`。其中 `out/summary.json` 和 `out/inventory.md` 是**已被 Git 跟踪的 2026-12-29 留档快照**，复扫后请用 `git diff work/comment-scan-probe/out/summary.json` 对比（对照基线见定稿 §8：总句数 1609、quirk+normative 资产句 26），核对完用 `git restore work/comment-scan-probe/out/summary.json` 还原，不要随手把新快照混进无关提交。

## 留本地不入库的文件（已加入 `.gitignore`）

- 废弃的 ESLint 门禁链验证件：`eslint-smoke.mjs`、`draft-rules.mjs`、`parse-smoke.mjs`、`ruletester-smoke.test.mjs`，以及本地 `package.json` / `pnpm-lock.yaml` / `node_modules/`。ADR-013 D1 已定稿「不引 ESLint」，这些脚本仅保留作历史负证据，正式方案里的数字记录以定稿 §2/§8 文字为准。
- 一次性诊断草稿：`_analyze*.mjs`、`_diag*.mjs`、`_inspect.mjs`。
- `out/comments.json`：含源码注释原文的逐句明细，由全局 `out/` 规则忽略，不入库；`out/inventory.md`（处置清单）与 `out/summary.json`（汇总快照）已跟踪留档。
