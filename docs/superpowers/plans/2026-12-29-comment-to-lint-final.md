# 注释治理最终方案（comment-to-lint，定稿 2026-12-29）

> 状态：**定稿，已执行完毕**（2026-12-29，收尾证据见 §8）。本文件是本主题**唯一有效**的入口。
> owner 授权代为技术拍板（原话：「技术性的选择我无法选择，你帮我选，出一个最终方案」）。
> v1 / v2–v2.4 与全部审查稿已转为历史材料，归档于 `docs/archive/comment-to-lint/`，决策史与作废索引见 `docs/decisions.md` ADR-013。**开工只读本文件。**
> 前置不变：真机 P0 优先于本方案全部任务（8 份审查一致），本方案排在其后。
> **探针文件入库范围注记（2026-12-31）**：`scan-comments.mjs`、`ports-ast-check.mjs`（及目录 `README.md`）已入 Git；下文历史基线提到的 `eslint-smoke.mjs` 属已废弃 ESLint 链，按决策不入库、仅留原执行机本地。复扫脚本依赖 `@babel/parser`（`web/package.json` 已锁定 8.1.9，可直接从仓库根 `node work/comment-scan-probe/scan-comments.mjs` 运行）。

## 1. 拍板结论

| # | 决策点 | 定稿 |
|---|---|---|
| D1 | 治理形状（α/β/γ 三档） | **β**：一次性扫描 → 217 块清单 → 人工定去向 → 随重构删除；外加 ports 契约守门。不引 ESLint、不建映射表 |
| D2 | 清单落点 | `work/comment-scan-probe/out/inventory.md`（一次性工作产物，随处置逐块勾选；主题完结后随探针目录留存，不进 `docs/`） |
| D3 | 承接项 | T1 / T2 / T4 全做；T3（真实 IDB 故障注入）维持暂缓 |
| D4 | 「顺手删」无强制力 | 接受。禁止模式不做；仅当多 AI 代理并行改动成为常态时再复议 |
| V-1 | v2 §10「why 注释去向」 | rationale 类原地保留，不引 `why:` 前缀纪律（无禁止模式则前缀无存在理由）；quirk / normative 共 100 块经清单逐块定去向 |
| V-2 | v2 §10「顺序」 | T1/T2/T4 三个独立小改动先行（可并行起草、分别验证）→ 扫描与清单 → 人工处置 → ports 守门收口 |
| V-3 | v2 §10「禁止模式范围」 | 作废（禁止模式整体不做） |

## 2. 事实基线（全部本地可复核）

- 扫描探针 `work/comment-scan-probe/scan-comments.mjs`，产物 `out/comments.json` + `out/summary.json`：1,719 句 / 1,041 块 / 214 文件（启发式标签，未人工逐条核对）；含资产句的块 217（涉及 86 文件）；quirk 44 + normative 56 = 100 块需外部载体；rationale 149 块多数原地留。
- ESLint 链实跑（`node work/comment-scan-probe/eslint-smoke.mjs`）：214 文件 201 解析 fatal（变体 A 快路径忽略 presets），`errors:0` 为解析失败导致的假绿。唯一可通的 G 变体（`parserOpts.plugins` 直连）本期不采用。
- ports 守门探针（`node work/comment-scan-probe/ports-ast-check.mjs`）对 `web/src/learning/ports/cardPort.ts` 实跑复现：文件头契约在，顶层导出 20 个，缺 JSDoc 3 个（`ClozeState`、`CardWebSource`、`LearningWorkspace`）。
- 环境：`web/` 无 `@babel/parser`（β 唯一新增依赖）；`pnpm test` glob 为单层 `test/*.test.ts`；`pnpm lint` = `oxlint src test rspack.config.ts`；单测基线 258 项；仓库无 CI（无 `.github/workflows`）；`typescript@7` 为 Go 原生版，typescript-eslint 路线不可用。
- 诊断脱敏已存在：`web/src/services/diagnostics/collector.ts` 的 `REDACT_PATTERNS` / `sanitizeText`（L34–48）已在 `recordError` 路径（L90–92）生效；T4 只补测试，不改实现。

## 3. 任务卡

### T1 `csvCell` 私有化
- 改动：`web/src/learning/services/exportCards.ts:11` 去掉 `export`；`web/test/learningExport.test.ts`（L4、L12–16）改为经 `toAnkiCsv` 断言转义行为（含逗号/引号/换行的卡片字段导出后的字面 CSV 结果）。
- 不改 `toAnkiCsv` 行为本身。
- 验收：`pnpm type` 退出 0；`pnpm test` 全过；grep 确认 `csvCell` 在 `web/` 仅剩 exportCards.ts 内部引用。

### T2 模型预设单一事实源（符号订正）
- v2 稿符号名 `CHAT_MODELS` 在代码库**不存在**；真实重复点是 `web/src/services/providers/config.ts` L25 / L30 的 `ANTHROPIC_MODELS` 与 `OPENAI_MODELS` 两份字面相同的数组。
- 改动：config.ts 内引入单一来源（如 `const DEEPSEEK_MODELS = ['deepseek-flash', 'deepseek-v4-pro'] as const`），`ANTHROPIC_MODELS` / `OPENAI_MODELS` 指向同一引用；导出签名不变，`providers/index.ts`、`ChannelModelSettings.tsx`、`providersConfig.test.ts` 零改动。
- 断言写法（消除 readiness C6 缺口）：`web/test/providersConfig.test.ts` 加 `assert.equal(ANTHROPIC_MODELS, OPENAI_MODELS)`（引用相等即证明单一事实源），既有 `isAnthropicModel` / `isOpenAiModel` 用例不动。
- 验收：type / test / lint 三绿；任何消费方 import 行不变。

### T4 错误边界脱敏测试
- 改动：只加测试，并入 `web/test/diagnostics.test.ts`。构造 message / stack / componentStack 含 `Authorization: Bearer sk-…`、Cookie、`sk-` 长串的假错误调 `reportBoundaryError`，断言采集结果中凭据片段为 `***` 且原文不出现。
- 验收：`pnpm test` 全过（计数 +1 起）。

### A. 一次性扫描与 217 块清单
- 步骤：`cd work/comment-scan-probe && node scan-comments.mjs` 重跑，与 2026-12-29 快照对比（含资产句块数偏差 >10% 触发 §6 停止条件）；从 `out/comments.json` 过滤含资产句块，生成 `out/inventory.md`，列：文件、行号、原文片段、建议去向（迁 docs / 原地留 / 删）、理由、处置状态。
- 人工定去向：quirk / normative 100 块逐块拍；rationale 149 块默认原地留；其余约 824 块不留记录、随重构顺手删。
- 完成判据：217 块全部有去向与处置状态。

### B. 处置执行
- 按 `inventory.md` 分批执行删除 / 迁移；每批后跑 `pnpm type && pnpm test && pnpm lint`。
- 迁 docs 的块并入对应主题的既有文档（学习域优先 `docs/` 现有文件），不新建「注释大全」式堆叠文件。

### C. ports 契约守门（β 的永久件）
- `web/` 新增 devDependency `@babel/parser`（锁精确版本；本方案唯一新增依赖）。
- 补 3 个缺失 JSDoc：`cardPort.ts` 的 `ClozeState`、`CardWebSource`、`LearningWorkspace`。
- 新增 `web/test/portsContract.test.ts`：遍历 `web/src/learning/ports/*.ts`，断言文件级 JSDoc 存在，且每个顶层导出（含 `export {}` 列表回查本地声明）有 JSDoc；实现照 `work/comment-scan-probe/ports-ast-check.mjs`（已实跑验证）。
- 验收：`pnpm test` 全过；AGENTS.md「Web 单测当前 258 项」更新为实际数。

## 4. 门禁与证据格式

- 每个任务独立验收：先 `unset http_proxy https_proxy HTTP_PROXY HTTPS_PROXY all_proxy ALL_PROXY`，再 `pnpm type`（退出 0）、`pnpm test`（全过）、`pnpm lint`（退出 0）。
- 无 CI：证据最小格式 = 命令 + 退出码 + commit。
- 完整门禁在 WSL Ubuntu 24.04 跑（Windows 的 `node_modules/.bin` 垫片含 Linux 路径）。

## 5. 明确不做（负面清单，即 v2.4 废弃部分）

- ESLint 9 + `@babel/eslint-parser` 门禁链（含 G 变体）：本期不引。
- 块级 / 句级映射表、持久 ID、双哈希、重关联、注释状态机。
- `rule:` / `why:` 前缀纪律、禁止模式、注释「已实施」状态登记、守门脚本自登记校验。
- CI 工作流（仓库无 CI）。
- 组件层单测（TD-001 维持）。

## 6. 停止条件（命中即停，问 owner）

1. 需要改动任务卡之外的生产代码（JSDoc 增补除外）。
2. 扫描重跑后含资产句块数与 217 偏差 >10%（说明代码已漂移，清单口径要重拍）。**仅适用于清单生成前与处置执行期间**；处置完成后 88 块已迁删，对照基线切换为 §8 的处置后复扫数，再与 217 比较必然误触发，不命中本条件。
3. `@babel/parser` 解析任一 `ports/*.ts` 失败。
4. T2 落地时发现消费方必须改 import（导出签名被破坏）。
5. 需要新增第 2 个依赖。

## 7. 文档效力与归档

- 本文件为唯一开工入口；决策史与作废索引：`docs/decisions.md` ADR-013。
- 历史材料 12 份归档于 `docs/archive/comment-to-lint/`（10 份审查 + 方案 v1 / v2.4），只作查证，不作开工依据。
- `docs/handoff.md` / `docs/progress.md` / `docs/tech-debt.md` 对本主题零引用（2026-12-29 grep 实测），无需同步；本主题不新增技术债条目（β 无永久流程件，ports 守门用例随测试套件存续）。

## 8. 收尾记录（2026-12-29 执行完毕，对抗审查后补验）

- 落地 commit：T1 `2dfa386`、T2 `dd881b7`、T4 `4aa62fa`、阶段 B `4b9f768`、阶段 C `de6964b`；归档与清单留档 `a90b32e` / `e1c0489`。
- 四门禁 WSL 重跑（Ubuntu 24.04，Node 22.24.0 / pnpm 11.29.1，先 `unset` 代理）：`pnpm type` 退出 0；`pnpm test` 退出 0（260 pass / 0 fail）；`pnpm lint` 退出 0（0 warnings / 0 errors，215 文件）；`pnpm build` 退出 0（rspack 编译成功）。
- 计数口径：清单记的 259 例为阶段 B 时点实数（T4 的 +1 用例当时未同步进 AGENTS.md）；portsContract +1 后 AGENTS.md 由 258 追平为 260，无缺失用例。
- 变异验证：删除 `cardPort.ts` 中 `Rating` 的 JSDoc 后单跑 `portsContract.test.ts` 变红，报错精确到 `cardPort.ts: export Rating`；随即 `git checkout` 恢复，工作区无残留。
- 处置后复扫（`node work/comment-scan-probe/scan-comments.mjs`）：总句数 1719→1609；quirk+normative 资产句 100→26，残留为清单「保留说明」点名保留原文的 `format.ts` / `attachments.ts` / `compat.ts` / `client.ts` 几处；`cardPort.ts` 顶层导出 20/20 带 JSDoc。**此后任何复扫以本组数字为对照基线，不再与 217 比较。**
- 防漂移边界：ports 守门之外的注释资产无自动报警，是 ADR-013 D4 的有意取舍；未来如需核对，以上一条的处置后基线人工复扫比对，不增设自动门禁（§5 负面清单不变）。
