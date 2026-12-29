# comment-to-lint 开工导航：按哪份开工、怎么下指令（2026-12-29）

> 回答 owner 两个问题：文档库里按哪份开工；怎么提示工程师开始干活。
> 本文只做导航与提示词模板，不构成实施授权；v2 §0.1 真机 P0 前置不变。

## 0. 一句话

**现在没有一份能直接交给工程师开工的文档。** 现有 11 份（9 份审查 + 2 份方案）全是方案与审查，开工依据（运行手册）还没写；写它之前 owner 先拍 D1–D4。顺序固定：**拍板 → 写运行手册 → 审运行手册 → 工程师开工**，默认全部排在真机 P0 之后。

## 1. 文档地图

| 文件（`docs/review/` 下省略前缀 `comment-to-lint-`） | 角色 | 状态 |
|---|---|---|
| `docs/superpowers/plans/2026-12-29-comment-to-lint-migration-plan-v2.md` | 方案 v2.4（设计稿，336 行） | 修订待重审；§0.1 两个前置未满足；§10 三个决策未拍 |
| `docs/superpowers/plans/2026-12-29-comment-to-lint-migration-plan.md` | 方案 v1 | 审核否决，只作对照 |
| `plan-review.md` | v1 审查 | 历史 |
| `plan-v2-review.md` | v2 审查 | 历史 |
| `plan-kimi-review.md` | Kimi 原审核；A1 / B1 / B2 / B6-1 与 C 节替代方案出处 | 有效 |
| `kimi-review-adversarial.md` | Kimi 对抗审查；K1 的 0/12 探针矩阵出处 | 有效 |
| `value-assessment.md` | 价值评估 | 有效 |
| `handoff-readiness.md` | 交接就绪度：v2.4 不可交接的诊断、交接五标准、§7 清单 | 有效，§0 / §9 已修订 |
| `handoff-readiness-adversarial.md` | 对 readiness 的对抗审查 | 有效 |
| `colleague-opinion-adversarial.md` | 对同事意见的审查；**D1–D4 拍板项与 α / β / γ 三档表出处（§4）** | 有效 |
| `readiness-adversarial-recheck.md` | 复核的复核；eslint-smoke 实跑、文档分叉、残留问题 | 有效 |

读法：**方案看 v2.4，诊断看 readiness，拍板看 `colleague-opinion-adversarial.md` §4，核实看 recheck。开工不看其中任何一份，看尚未写出的运行手册。**

## 2. 为什么现在开不了工

1. 形状未定：α / β / γ 三档零收敛（recheck §2），D1 没拍，运行手册无从写起。
2. v2.4 自身锁死：§0.1 要求「owner 审核通过 + §10 拍板」且「真机 P0 完成后开工」，两条都没满足。
3. 硬交 v2.4 的后果已量化：readiness §0 清点 14 个新增产物 0 个有字面内容、17 处要实施者自行拍板；PR A 第 1–3 步按字面执行会撞 0/12 的 Babel 配置（recheck §5 实跑：214 文件 201 fatal）。
4. 真机 P0 未完成（`docs/handoff.md` §6 第 4 项）；全部审查一致认定它优先于注释工程。

## 3. 开工顺序

| 步 | 做什么 | 谁 | 产出 | 现在能否做 |
|---|---|---|---|---|
| 0 | 真机 P0 验收：`docs/handoff.md` §6 第 4 项 + `docs/device-test-plan.md` | 工程师 | 验收报告 | **能，且应最先做** |
| 1 | 拍 D1–D4 + 是否并行 | owner | 四个答案 + 一个是/否 | **能，一条消息** |
| 2 | 按拍板写运行手册（β 约 200–300 行；每步 = 命令 + 预期输出 + 停止条件） | 代理 | `docs/superpowers/plans/<日期>-comment-to-lint-runbook.md` | 需步 1 |
| 3 | 审运行手册：对照 readiness §7 七项清单 | owner 或代理 | 通过 / 返工 | 需步 2 |
| 4 | 工程师按运行手册开工 | 工程师 | PR | 需步 3；默认还需步 0 |

并行规则（v2.4 §0.1 第 2 项）：owner 批准步 1–4 与步 0 并行时，只能走独立分支，不合 `main`、不发布、不占真机环境。

## 4. 提示词模板

### 4.1 拍板（owner 填空后发给执行代理）

```
comment-to-lint 拍板结果，按 docs/review/comment-to-lint-colleague-opinion-adversarial.md §4：
D1 形状：α / β / γ → 选 ___
D2 一次性清单：进 docs/ / 留 work/ → 选 ___
D3 T1 / T2 / T4：T1 __、T2 __、T4 __（各填 做 / 不做）
D4 接受「顺手删」无强制力：是 / 否
与真机 P0 并行：批准（独立分支，不合 main）/ 不批准（P0 后再开工）
请据此写运行手册；写完先送审，不实施。
```

### 4.2 写运行手册（给代理）

```
目标：把 comment-to-lint 方案改写成能力一般的工程师能照做的运行手册。
输入：
- 拍板结果：D1=__ D2=__ D3=__ D4=__ 并行=__
- 方案原文：docs/superpowers/plans/2026-12-29-comment-to-lint-migration-plan-v2.md（只取与拍板形状一致的部分）
- 交接标准：docs/review/comment-to-lint-handoff-readiness.md §1 五条、§7 清单
- 已核实事实：docs/review/comment-to-lint-readiness-adversarial-recheck.md §5（Babel 变体 A 214 文件 201 fatal，不可用）
输出：docs/superpowers/plans/<日期>-comment-to-lint-runbook.md
硬要求：
1. 每个新增文件给字面内容，或写明「由实施者按 X 模板写」并附模板。
2. 每一步 = 命令 + 预期输出 + 停止条件，三要素缺一不算完成。
3. 全文搜索「人工」，每处写明是谁、能否按批。
4. 「必须停下来问 owner」的触发条件单独成节。
5. 不安装依赖、不改 web/、不删注释；写完对照 readiness §7 逐项自检，结果附文末。
```

### 4.3 工程师开工（运行手册过审后发）

```
任务：按 docs/superpowers/plans/<日期>-comment-to-lint-runbook.md 实施 comment-to-lint（形状 __）。
规则：
1. 只按运行手册做；手册没写的先问，不自行设计。方案 v2.4 只作背景，与手册冲突以手册为准。
2. 在独立分支 <branch> 做；不合 main、不发布。
3. 每步做完对照「预期输出」；对不上就停，按手册「停止条件」一节处理，不把门禁刷绿。
4. 触发手册「必须停下来问 owner」任一条件，立即停并报告。
5. 每个 PR 结束附：pnpm type / lint / test / build 四命令退出码、新增文件清单、与手册的偏离（应为 0 条，有则逐条列原因）。
报告格式：步号 / 做了什么 / 预期输出 / 实际输出 / 是否偏离 / 下一步。
```

### 4.4 真机 P0（现在就能发）

```
任务：按 docs/handoff.md §6 第 4 项与 docs/device-test-plan.md 执行未覆盖场景的真机验收。
前置：先读 handoff.md §1–5，核对候选 APK SHA-256 一致；不一致先停。
规则：
1. 每个场景按 device-test-plan.md 判据逐条回填，不外推：一个场景通过不等于全应用 P0 通过。
2. 证据三类分开标：本地门禁 / 设备状态 / 真实交互（截图 + XML）。
3. 原始证据留 work/device-validation/，不进公开仓库；脱敏按 handoff.md §7。
4. 任一场景失败：记录复现步骤与证据，不修产品代码，先报告。
产出：work/device-validation/<日期>-p0/validation-report.md，逐场景：通过 / 未通过 / 未执行 + 证据路径。
```

## 5. 证据边界

- 本文只做导航与模板；未改 `web/`、未跑门禁、未重跑探针。
- 「11 份」= `docs/review/comment-to-lint-*.md` 9 份 + `docs/superpowers/plans/` 2 份。「D1–D4 未拍」依据 owner 未回复。
- 4.4 的场景清单与判据未在本文展开，以 `docs/device-test-plan.md` 为准；本文未逐条核对该文件。
