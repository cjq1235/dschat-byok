# 文档地图（docs/ 总索引）

> 用途：给 `docs/` 下全部文档提供统一入口，避免专题方案、评审稿与归档稿成为「零入链孤儿」。
> 维护约定：新增或移动 `docs/` 下的 `.md` 文件时，必须在本文件对应分组补一条链接；历史评审与归档稿只加索引和顶部状态封条，不改写当时结论。
> 仓库硬约束与命令总入口在根目录 [`AGENTS.md`](../AGENTS.md)；面向使用者的说明见 [`README.md`](../README.md)。

## 1. 当前状态、决策与路线图（先读）

- [`handoff.md`](handoff.md) — **维护者交接与当前状态**：当前代码合并状态、公开预览 Release、真机验收结论、入库纪律与隐私门禁。
- [`tech-debt.md`](tech-debt.md) — **技术债与待验证项**（TD-001 起编号；未闭环项不写成已通过）。
- [`decisions.md`](decisions.md) — 架构决策记录（ADR），含 ADR-005 技术路线、ADR-012 学习域口径、ADR-013 注释治理、ADR-014 会话级 AI 对话成卡定稿口径等。
- [`progress.md`](progress.md) — 进度流水（历史过程记录，最新状态以 `handoff.md` 为准）。
- [`plan.md`](plan.md) — 阶段路线图。
- [`architecture.md`](architecture.md) — 架构说明（分层、端口、通道与领域边界）。
- [`feature-matrix.md`](feature-matrix.md) — 功能完整性矩阵。

## 2. PR #4–#10 合并、评审收口与合并后真机验收（2026-12-30～31）

- [`2026-12-30-pr4-10-device-validation-report.md`](2026-12-30-pr4-10-device-validation-report.md) — **PR #4–#10 合并后真机验收报告（probe `4800fdd`）**：结论为不能整体判 PASS（A-03 手机 WebView `fetch(wasm)` 失败致 `.apkg` 按钮禁用、A-14 壳二进制落盘桥缺失、A-04a 默认 SVG 审查循环 0/3 放行、TD-032 未闭环），收尾恢复与机主数据保护已闭环。
- [`2026-12-30-pr4-10-device-validation-plan.md`](2026-12-30-pr4-10-device-validation-plan.md) — 上述验收的断言方案（A-00～A-19 判据与边界）。
- [`2026-12-30-post-review-cleanup-plan.md`](2026-12-30-post-review-cleanup-plan.md) — 评审遗留收口与未做项分层执行方案 v3（C1–C7/K2/K3/D3 已随 PR #10 合入；U1–U8 与 TD-030/031 按各自边界执行）。
- [`2026-12-31-worktree-docs-tidy-plan.md`](2026-12-31-worktree-docs-tidy-plan.md) — 未跟踪文件与文档结构整理方案及执行记录（含「哪些 git 化、哪些本地保留」口径与防孤儿自检）。
- [`2026-12-31-td030-035-four-items-plan.md`](2026-12-31-td030-035-four-items-plan.md) — TD-030/031、TD-035、TD-034、TD-032 四项治理方案与执行台账（四项均已实施并经无头+华为真机验收；TD-035 放行率瓶颈=模型质量待 Owner 决策；含 Anki 官方源码依据）。
- [`2026-12-31-headless-item1-item2-validation.md`](2026-12-31-headless-item1-item2-validation.md) — 第 1、2 项无头 Chromium 验收报告（WSL/Windows 双环境、SSE 截断根因定位）与 2026-01-01 华为真机验收汇总（TD-030~035 + TD-004a）。

各增量实现说明与独立审核报告（`review/`）：

- R1 图片成卡：[`实现说明`](review/r1-implementation-notes.md) · [`独立审核 PASS`](review/r1-independent-review.md)
- R2 SVG 教学图解与审查循环：[`实现说明`](review/r2-implementation-notes.md) · [`独立审核 PASS`](review/r2-independent-review.md)
- R3 apkg 导出 new 态 MVP：[`实现说明`](review/r3-implementation-notes.md) · [`独立审核 PASS`](review/r3-independent-review.md)
- R4 对话成卡 interactive MVP：[`实现说明`](review/r4-implementation-notes.md) · [`独立审核 PASS`](review/r4-independent-review.md)
- R5 apkg 增强收口：[`实现说明`](review/r5-implementation-notes.md) · [`独立审核 PASS`](review/r5-independent-review.md)

## 3. 学习域成卡与导出增强 Spec（F1–F4 上游方案）

- [`2026-12-29-cards-export-svg-spec.md`](2026-12-29-cards-export-svg-spec.md) — 成卡与导出增强 Spec（v4，D1–D17 拍板）。
- [`2026-12-29-cards-export-svg-spec-review.md`](2026-12-29-cards-export-svg-spec-review.md) — 上述 Spec 评审记录。
- [`2026-12-29-cards-export-svg-execution-plan.md`](2026-12-29-cards-export-svg-execution-plan.md) — 执行计划（含 §13.7 v2 SVG 审查循环/双预算池/递增超时定稿）。
- [`2026-01-01-session-ai-carding-design.md`](2026-01-01-session-ai-carding-design.md) — 会话级 AI 对话成卡**定稿方案 v2**（Owner 已「同意，固化下来」，对应 ADR-014；两个主区域、`capability.manual`、单一活动草稿集 + 保护待确认、替换组 `create-only`/`replace-old`、跨会话来源保留、稳定 `originToken` 幂等与必选 `commitCardBatch` 单事务、解析器/apply 校验分工；含 §11 施工待办、待探索与待验证清单；未改产品代码）。
- [`review/session-ai-carding-design-review.md`](review/session-ai-carding-design-review.md) — 会话成卡 v1（`147f479`）审核记录（CONDITIONAL PASS，6 组阻断问题 + 4 项施工契约）、v1 §7.2 九项未决收口对照与 v2 自校修正台账（解析器 vs 跨轮完备性分工、无 `card.point` 的 near-duplicate、字段遗漏补齐）。
- [`design/2027-01-03-svg-viewer-redesign/spec.md`](design/2027-01-03-svg-viewer-redesign/spec.md) — **SVG 图解查看/交互重设计 + 成卡携带 SVG + 成卡入口收口设计规格 v9（独立审核 PASS，未改产品代码）**：下排操作条保留 / 置灰（disabled）清单、双层制卡入口范围对照、图解标题行全屏/重生成/删除三图标与全屏双入口、候选卡大框 auto-grow 版式与追问/拆分展开态、SVG 随卡入库（对话/会话两链路、单图/多图归属与 sourceRefs 全来源关联、快照隔离与新增删除联动）、策略选择入口只藏 UI（规则与 KV 保留）、复习卡多图竖排顺序、深色浅色兜底、viewBox 比例下限 0.35、跨设备等比与二期重排；配套静态稿 `design/2027-01-03-svg-viewer-redesign/mockup.html`。

## 4. 设备、构建与真机调试

- [`device-environment.md`](device-environment.md) — 设备与构建环境（WSL JDK17、Android SDK、Java SSL 信任库 §8 等本机实测）。
- [`device-debugging.md`](device-debugging.md) — Android 真机调试经验（ADB、CDP、包名隔离）。
- [`device-test-plan.md`](device-test-plan.md) — 真机验收任务与考核判据（含历史实测回填；方案存在不等于已通过）。
- [`superpowers/plans/2026-12-25-debug-device-regression.md`](superpowers/plans/2026-12-25-debug-device-regression.md) — v0.2.4 debug 包核心真机回归实施计划。
- [`superpowers/specs/2026-12-25-debug-device-regression-design.md`](superpowers/specs/2026-12-25-debug-device-regression-design.md) — 上述回归的设计稿。

## 5. 注释治理（ADR-013，已于 2026-12-29 执行收尾）

- [`superpowers/plans/2026-12-29-comment-to-lint-final.md`](superpowers/plans/2026-12-29-comment-to-lint-final.md) — **本主题唯一有效入口**：最终方案与 §8 收尾证据；守门用例为 `web/test/portsContract.test.ts`。
- 探针脚本目录说明：[`work/comment-scan-probe/README.md`](../work/comment-scan-probe/README.md)（核心扫描与 ports 核对脚本已入库；废弃 ESLint 链与诊断草稿留本地）。
- 处置清单留档：[`work/comment-scan-probe/out/inventory.md`](../work/comment-scan-probe/out/inventory.md)（已跟踪快照）。

历史方案与审查稿归档（`archive/comment-to-lint/`，**仅追溯用，勿据此开工**）：

- [`2026-12-29-comment-to-lint-migration-plan.md`](archive/comment-to-lint/2026-12-29-comment-to-lint-migration-plan.md) — 早期 v1 方案（注释清零 + ESLint 全量迁移，已作废）。
- [`2026-12-29-comment-to-lint-migration-plan-v2.md`](archive/comment-to-lint/2026-12-29-comment-to-lint-migration-plan-v2.md) — v2.4 修订稿（待重审状态，后由定稿取代）。
- [`comment-to-lint-entry.md`](archive/comment-to-lint/comment-to-lint-entry.md) — 当时开工导航（历史）。
- [`comment-to-lint-plan-review.md`](archive/comment-to-lint/comment-to-lint-plan-review.md) — v1 独立审查。
- [`comment-to-lint-plan-v2-review.md`](archive/comment-to-lint/comment-to-lint-plan-v2-review.md) — v2 独立重审。
- [`comment-to-lint-plan-kimi-review.md`](archive/comment-to-lint/comment-to-lint-plan-kimi-review.md) — Kimi 外部审核原文。
- [`comment-to-lint-kimi-review-adversarial.md`](archive/comment-to-lint/comment-to-lint-kimi-review-adversarial.md) — 对 Kimi 外部审核的对抗审查。
- [`comment-to-lint-value-assessment.md`](archive/comment-to-lint/comment-to-lint-value-assessment.md) — 迁移价值评估。
- [`comment-to-lint-handoff-readiness.md`](archive/comment-to-lint/comment-to-lint-handoff-readiness.md) — v2.4 交接就绪度评估。
- [`comment-to-lint-handoff-readiness-adversarial.md`](archive/comment-to-lint/comment-to-lint-handoff-readiness-adversarial.md) — 对交接就绪度的对抗审查。
- [`comment-to-lint-colleague-opinion-adversarial.md`](archive/comment-to-lint/comment-to-lint-colleague-opinion-adversarial.md) — 对同事意见的对抗审查（含 `summary.json` 数字口径辨析）。
- [`comment-to-lint-readiness-adversarial-recheck.md`](archive/comment-to-lint/comment-to-lint-readiness-adversarial-recheck.md) — 就绪度对抗审查复核与 owner 注记。

## 6. 评审与诊断记录（`review/` 其余部分）

学习卡片域：

- [`review/learning-cards-local-probes.md`](review/learning-cards-local-probes.md) — **本地审计探针索引**（登记 TD-030/031 与软删浏览器探针；源码按政策保持本地未跟踪，路径见文内）。
- [`review/learning-cards-conclusion-2026-12-26.md`](review/learning-cards-conclusion-2026-12-26.md) — 2026-12-26 学习卡片结论快照。
- [`review/learning-cards-m0-m2-review.md`](review/learning-cards-m0-m2-review.md) — M0–M2 审核（APPROVE）。
- [`review/learning-cards-m3-m6-review.md`](review/learning-cards-m3-m6-review.md) — M3–M6 R1 复审（APPROVE）。
- [`review/learning-cards-final-review.md`](review/learning-cards-final-review.md) — 学习卡片 R2 最终复审（APPROVE，沙箱/无头范围）。

真机白屏与 ADR-005 技术路线：

- [`review/device-white-screen-diagnosis.md`](review/device-white-screen-diagnosis.md) — 真机「发送消息即白屏」独立诊断（定位 `Object.hasOwn` 根因）。
- [`review/white-screen-fix-review.md`](review/white-screen-fix-review.md) — 白屏修复包（v0.2.3）独立复核。
- [`review/adr005-review.md`](review/adr005-review.md) — ADR-005 技术路线定稿草案复核（第十轮）。
- [`review/adr005-impl-a-review.md`](review/adr005-impl-a-review.md) — ADR-005 增量 A 落地复核（第十一轮）。
- [`review/adr005-impl-a-r1-review.md`](review/adr005-impl-a-r1-review.md) — 增量 A 返工复核（第十二轮）。
- [`review/adr005-impl-b-review.md`](review/adr005-impl-b-review.md) — ADR-005 增量 B 独立复核（第十三轮）。

P0–P4 阶段独立复核：

- [`review/p0-review.md`](review/p0-review.md) — P0 独立审核。
- [`review/p1-review.md`](review/p1-review.md) — P1 独立复核。
- [`review/p1-final-review.md`](review/p1-final-review.md) — P1 收尾复核。
- [`review/p2-review.md`](review/p2-review.md) — P2 独立复核。
- [`review/p3-structure-review.md`](review/p3-structure-review.md) — P3 结构方向与依赖测试加固复核。
- [`review/p3-r1-review.md`](review/p3-r1-review.md) — P3 R-1 返工复核（第七轮）。
- [`review/p3-r1-1-review.md`](review/p3-r1-1-review.md) — P3 R1-1 文档计数修正确认（第八轮）。
- [`review/p3-acceptance-review.md`](review/p3-acceptance-review.md) — P3 四层验收独立复核。
- [`review/p4-review.md`](review/p4-review.md) — P4 功能完整性收口复核（第九轮）。

## 7. 参考资料与历史快照

- [`reference/fsrs-anki-export-research.md`](reference/fsrs-anki-export-research.md) — Anki `.apkg` 格式与 FSRS 调度调研（legacy1 / schema 11 探针结论）。
- [`reference/harness-engineering.md`](reference/harness-engineering.md) — 参考存档：OpenAI《Harness engineering》原文资料。
- [`reference/harness-engineering-review.md`](reference/harness-engineering-review.md) — 对照《Harness engineering》评估本工程架构、流程与 Reins 工具边界。
- [`work-resume-2026-12-29.md`](work-resume-2026-12-29.md) — **已归档历史快照**（2026-12-29 当时交接状态，已被 ADR-013 收尾与 PR #4–#10 合并超越；当前状态以 `handoff.md` 为准）。

---

## 附：本地受控路径说明（克隆公开仓库不含这些文件）

以下路径被已入库文档引用，但因隐私或体积纪律**只保留在验收机本地**（`.gitignore` 已显式忽略）：

- `work/device-validation/`：原始真机截图、uiautomator XML、`collection.anki2` 副本、网络日志与本地脱敏汇总（如 `2026-12-26-ai-cards-r1/validation-report.md`）。公开结论以 `docs/` 内报告为准。
- `work/reviews/cards-flow-audit-probe.mts`、`work/reviews/cards_soft_delete_probe.py`：本地审计探针源码，登记见 [`review/learning-cards-local-probes.md`](review/learning-cards-local-probes.md)。
- `.claude/`、`work/deepchat-src.zip`、`work/deepchat-src.tar.gz`：本机工具配置与可再生的旧源码打包快照。
