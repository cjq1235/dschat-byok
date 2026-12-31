# 未跟踪文件与文档结构整理方案（2026-12-31）

> **Owner 拍板结果（2026-12-31 已确认）**：
> - D1/整体 = **按推荐方案执行**（两份验收文档 + 本方案纳入 Git 候选，补 `docs/README.md` 及 `handoff`/`progress`/`tech-debt`/`AGENTS` 回链与 TD-032/034/035 回填；`.claude/`、`work/device-validation/`、`deepchat-src` 压缩包加 `.gitignore` 并原样保留本地），**只改文件，暂不 `git commit`**。
> - D2/`comment-scan-probe` = **把定稿方案引用的核心脚本挑出来提交进 Git**，并更新引用说明（执行时记录实际入库清单）。
> - D3/`work/reviews/` = **维持本地未跟踪政策并加入 `.gitignore`**，不改 `learning-cards-local-probes.md` 的「本地未跟踪」口径。
> - D4/D5/快照与清理 = **`docs/work-resume-2026-12-29.md` 原地加「已归档快照」标注不移动**；`deepchat-src.zip/.tar.gz` **只忽略不删除**；不删任何本地证据文件。
>
> 执行进度：**文件修改已全部落地，并已按 14 文件显式清单执行 `git add` 暂存（未 commit、未 push）**。D2 实际入库清单为 `work/comment-scan-probe/` 下 `scan-comments.mjs`、`ports-ast-check.mjs`、`README.md` 共 3 个文件（`out/inventory.md` 与 `out/summary.json` 此前已被跟踪保留，复扫覆写提示见探针 README）；其余废弃链与诊断脚本均已 gitignore。文档回链、TD-034/035 登记与防孤儿自检均已完成。
> 本文同时充当「防上下文迷失」事实锚点：所有数字与路径均已实测核对，后续会话直接读本文件 + `git status` 即可续做，无需重新全盘扫描。
> 只读审计脚本：`work/repo-tidy/audit-untracked.mjs`（本地辅助工具，不入库）。

## 1. 已核实断言（事实基线）

1. **Git 基线**：分支 `main` = `origin/main` = `4800fdd8253b5ba002586f7e35cc079cd25728d8`（与 `origin/main` 完全同步，无领先/落后）。工作区**没有任何已跟踪文件被修改**（`git status -sb` 仅有 `??` 未跟踪项）。
   - PR #4～#10 代码已合入 `main`（合并提交 `690c8e3` 合入 PR #10 及叠放 #5–#9，`b71129d` 合入 PR #4，随后 `4800fdd` 审查修复）；逐个用 `git merge-base --is-ancestor` 验证 #4～#10 分支头提交均为 `origin/main` 祖先。
   - 异常备注：GitHub API（`gh pr list` / `gh pr view 4..10`）只返回 #1、#3，查不到 #2、#4～#10 的 PR 条目，但远端 `refs/pull/2/head`、`refs/pull/4/head`～`refs/pull/10/head` 仍存在。此异常仅影响网页/API 上的 PR 条目展示，不影响 `main` 代码完整性，本轮整理不处理该问题。
2. **未跟踪规模**：`git ls-files --others --exclude-standard` 共 **1,067 个文件，约 85.6 MB**（不含已忽略的 `node_modules/` 与 `work/comment-scan-probe/out/`）。
   - 按类型：`.png` 246 个 / **59.76 MB**；`.xml` 341 个 / 7.38 MB；`work/deepchat-src.zip`（6.70 MB）+ `work/deepchat-src.tar.gz`（3.03 MB）；`.anki2` **8 个**（2.66 MB，另含 6 组 `-shm`/`-wal`）；`.json` 136 个 / 3.56 MB；`.mjs` 151 个；`.py` 32 个。
3. **敏感与隐私核查**：
   - 对全部未跟踪文本类文件做凭据模式扫描（`sk-…`、`Bearer …`、`gho_…`、`x-api-key`），唯一命中是 `s19/_anki-upstream-tree.json` 中上游 Anki 测试文件名子串（`io-ma...` 路径片段）造成的**误报**；**未发现真实 API Key 或 token 落盘在未跟踪文本里**。本次未读取或截取任何 Key 截图。
   - `work/device-validation/2026-12-30-pr4-10-r1/` 内有多份从设备拉取的 AnkiDroid `collection.anki2`（含机主真实牌库与复习记录）、uiautomator XML、聊天/成卡截图，以及上游 Anki 源码 `.rs` 与仓库树 JSON（`_anki-gh-tree.json` 1.73 MB）。另有 12 个 0 字节文件（失败的 dump 或空 sqlite `-wal`）。
4. **仓库既有入库纪律（必须遵守，不能另起冲突口径）**：
   - `docs/handoff.md` §2 与 §7：「`work/device-validation/` 是本地证据目录，原始截图、XML、网络日志和导出正文不随源码或 Release 一并公开；`.claude/` 与本地独立探针也不纳入提交」「不要整个 `work/` 或 `work/device-validation/` 直接 `git add`……公开仓库只放脱敏报告」「逐项审阅，禁止 `git add .`」。
   - `docs/review/learning-cards-local-probes.md`：明确将 `work/reviews/cards-flow-audit-probe.mts` 与 `cards_soft_delete_probe.py` 登记为**有意本地未跟踪**的探针，由脱敏索引文档回链（该索引已被 `handoff.md`、`progress.md`、`tech-debt.md` 引用）。
   - `handoff.md` C7c：提交只逐项显式 `git add`，禁止 `git add .` / `-A`。
   - `work/` 已有 183 个文件被 Git 跟踪（`work/_lib.mjs`、`work/cleanup-evidence/*`、`work/apkg-probe/*` 等），即 **`work/` 不是整体忽略目录**，只是原始真机证据与本地私密产物不入库。
   - `work/` 下未跟踪 `.mjs`/`.py`/`.sh` 脚本中有 **75 个含本机绝对路径**（盘符或 `/home/`、`/mnt/`），直接公开入库可移植性差。
5. **反向引用现状（谁引用了未跟踪文件 / 谁引用新文档）**：
   - 已被入库文档直接引用全路径的未跟踪文件（共 12 个）：
     - `work/comment-scan-probe/eslint-smoke.mjs`、`ports-ast-check.mjs`、`scan-comments.mjs`：被已入库的 `docs/superpowers/plans/2026-12-29-comment-to-lint-final.md`（ADR-013 定稿的唯一开工入口）及 `docs/archive/comment-to-lint/` 引用。
     - `work/reviews/cards-flow-audit-probe.mts`、`work/reviews/cards_soft_delete_probe.py`：被 `learning-cards-local-probes.md` 等引用（按政策有意不公开）。
     - `work/device-validation/2026-12-26-ai-cards-r1/validation-report.md`（被 `device-test-plan.md`/`handoff.md`/`progress.md` 引用，原文已注明「脱敏汇总……原始证据不直接公开提交」）、`2026-12-26-v0.2.7/REPORT.md`（被 `handoff.md` 引用）、`build-apk-in-wsl.sh`（被 `handoff.md` 引用）、`adb-ui.mjs`、`cdp-read.mjs`、`2026-12-25-v0.2.4/env.sh`（被 `2026-12-25-debug-device-regression.md` 引用）。
   - **真孤儿风险**：`docs/2026-12-30-pr4-10-device-validation-plan.md` 和 `docs/2026-12-30-pr4-10-device-validation-report.md` **目前没有任何已跟踪文件引用它们**（`citedFiles=0`）。如果只 `git add` 这两份文件而不补索引回链，它们进库即成孤儿文档。
6. **`work/comment-scan-probe/` 性质**：磁盘上共 18 个非 `node_modules` 文件（15 个未跟踪 + `out/` 下 3 个已被全局 `out/` 规则忽略的文件：`comments.json` 541 KB、`inventory.md` 59.9 KB、`summary.json`）。
   - ADR-013 已定稿 β 档，且**尚未在代码中施工**（实测：`web/src` 中 `exportCards.ts` 的 `csvCell` 仍在原处；`web/test/diagnostics.test.ts` 尚无 `sanitizeText` 用例；`web/test/structure.test.ts` 尚无 `@babel/parser`/JSDoc 守门用例）。
   - ADR-013 决策 4 已明确废弃 ESLint 门禁链，但定稿方案仍引用本探针目录的扫描脚本与 `out/inventory.md` 作为后续施工输入。**因此该目录不能删，也不宜随本次整理悄悄入库；需 owner 决定「继续本地保留并 gitignore」还是「只挑定稿引用的脚本入库」。**
7. **`docs/` 目录与内容陈旧点**：
   - `docs/` 根目录现有 17 个已跟踪 `.md`（本次新增 2 个未跟踪共 19 个）+ 子目录 `archive/`（含 `comment-to-lint/`）、`reference/`、`review/`、`superpowers/`。目前没有 `docs/README.md` 总索引。已有日期前缀文件（如 `docs/2026-12-30-post-review-cleanup-plan.md`）直接放 `docs/` 根目录的惯例。
   - `docs/handoff.md` 陈旧/自相矛盾处：
     - 顶部「最后核对：2026-12-29」；§0 标题仍是「已批准，待实施」；§0 首段引用块仍写「R1/R3/R2/R4/R5 向上游提 OPEN PR……未合并前 `main` 不变」「已提上游 PR #10」，未反映已合并及 12-30 真机验收结果。
     - §0 子节顺序错乱：`0.4`、`0.5` 排在 `0.1`、`0.2`、`0.3` 前面（锚点未见其他文件以 `handoff.md#` 形式引用，0 处外链锚点）。
     - §2 末尾 2026-12-26 备注写「今后约定：功能分支只推 `origin`」，与 §0「只推 fork `ki0p-ec/dschat-byok`、禁止直推上游 main」口径冲突（需 owner 定当前有效口径，整理者只标注不擅自改策略）。
     - §8 写 `progress.md` 最新一条为 2026-12-27（实测确实停在 2026-12-27，缺 R1–R5、PR #4–#10 合并及真机验收流水）。
   - `docs/tech-debt.md`：最后一项为 `TD-033`。`TD-032`（backText 转义）状态仍写「待真机 AnkiDroid 导入观察 backText 实际渲染」——本轮真机已观察（见验收报告 §4.4：front 转义正常；back 裸 `<>&` DB 未转义、浏览器列表摘要吞字、预览未吞字；`<img src="media_0.svg">` 背面渲染正常），应回填观察事实但**保持未闭环**（`td032Closed=false`）。
   - `docs/work-resume-2026-12-29.md`：一次性交接快照，内容仍写「当前在途任务是注释→lint v2.2 待 owner 重审」，已被 ADR-013 和后续合并超越。**已核实没有任何其他已跟踪文件引用它**（仅文件自身命中）。

## 2. 核心判断：哪些有必要 git 化，哪些必须留在本地

**判断标准**：进 Git 的是「可公开、脱敏、跨机器可复用的知识资产（方案/报告/索引/小型通用脚本）」；留在本地的是「含私人牌库/聊天截图/XML/导出数据的原始证据、源码打包副本、本机工具配置」。把 `work/device-validation/` 整个提交进 Git 会永久把 ~60 MB 截图和机主私人 `.anki2` 写进公开仓库历史，违背 `handoff.md` §7，强烈不建议。

| 分组 | 规模 | 建议处置（推荐默认） | 理由与防孤儿措施 |
|---|---|---|---|
| `docs/2026-12-30-pr4-10-device-validation-plan.md`、`-report.md` | 2 个文件，~74 KB | **入库 Git** | 脱敏验收方案与报告，属知识库主产物；入库同时补 `handoff.md`、`AGENTS.md`、`docs/README.md`、`progress.md` 回链，避免孤儿 |
| 本计划 `docs/2026-12-31-worktree-docs-tidy-plan.md` | ~12 KB | **入库 Git**（或整理完成后决定保留在 `docs/`） | 记录本轮整理决策与口径 |
| 新增 `docs/README.md` 文档索引 | 1 个新文件 | **新建并入库** | 按主题给 `docs/` 全部已跟踪文档分组编目（含本批次专题），在 `AGENTS.md` §2 与 `handoff.md` §8 指向它 |
| `work/device-validation/` 全部（含历史 8 轮目录、根目录散落截图/脚本、r1 目录） | ~1,034 文件 / ~85.5 MB | **保持本地、不入库；`.gitignore` 显式忽略 `work/device-validation/`** | 对齐 `handoff.md` §2/§7 既定纪律；消除 `git status` 千条噪音。**不删除本地文件**（机主原始证据保留本地备查） |
| 已被入库文档引用的 `work/device-validation/` 内 8 个文件（2 个脱敏 md、几个脚本） | 8 个 | **随目录一起本地保留，不单独入库**（与既有「仅本地路径」注记一致） | 这些引用本就标注为本地证据路径；为防止克隆者误认断链，在 `handoff.md` §7 或 `docs/README.md` 统一说明「`work/device-validation/` 为本地受控证据路径，克隆仓库不含这些文件，结论以 `docs/` 内脱敏报告为准」。备选：若 owner 希望 2 份脱敏报告可随仓库分发，可另行脱敏审阅后 `git mv` 到 `docs/review/` 并改引用（非默认） |
| `work/deepchat-src.zip`（6.7 MB）、`work/deepchat-src.tar.gz`（3.03 MB） | 9.73 MB | **不入库；加入 `.gitignore`（如 `work/*.zip`、`work/*.tar.gz`）；可删除但需 owner 确认后才删** | 2026-12-29 打包的旧源码快照，可由 git 随时重新生成；保留本地也无害，忽略后不再污染状态 |
| `.claude/settings.local.json` | 414 B | **永不入库；`.gitignore` 加 `.claude/`** | 本地编辑器/代理权限配置，与工程源码无关 |
| `work/repo-tidy/`（本次审计临时脚本） | 1 个 `.mjs` | **不入库；整理收尾后可删，或临时加 ignore** | 一次性审计脚本；关键数据已全部固化进本文件 |
| `work/comment-scan-probe/`（15 个未跟踪文件） | ~78 KB | **推荐：本地保留 + `.gitignore` 忽略 `work/comment-scan-probe/`**（备选 B：只挑 ADR-013 引用的 3 个 `.mjs` 与清单脚本入库） | ADR-013 任务未施工，脚本与 `out/inventory.md` 是将来开工输入，不能删；`work-resume` 与 handoff 既定口径为「本地独立探针不纳入提交」。若选备选 B，需先剔除 `_diag*.mjs`/`_analyze*.mjs` 临时件与 ESLint 废弃链脚本，并改 `comment-to-lint-final.md` 引用说明 |
| `work/reviews/` 2 个探针（`.mts` + `.py`） | 21 KB | **推荐：维持现状（本地未跟踪，按 `learning-cards-local-probes.md` §4 不公开）**，或加 `.gitignore` 条目让状态干净 | 两者代码已核对为纯合成问答/合成会话，无真实 Key、无本机绝对路径依赖；若 owner 改主意想让克隆者可复现 TD-030/031，也可入库并更新 `learning-cards-local-probes.md` 顶部「本地未跟踪」说明。两者只能二选一，保持文档与文件状态一致 |

## 3. 文档结构与索引整理方案（最小破坏、不制造孤儿）

原则：**不做大规模目录搬家**（避免打断既有相对链接与搜索习惯），沿用 `docs/` 根目录放常青文档与带日期专题方案、子目录放 `archive/review/reference/superpowers` 的现有格局，用「1 个索引 + 顶部状态封条 + 双向链接」解决结构与孤儿问题。

1. **新建 `docs/README.md`（文档地图）**，分五组收录 `docs/` 下全部 `.md`（保证每个已跟踪 `.md` 都能从索引到达，消除孤儿）：
   - 当前状态与决策入口：`handoff.md`、`tech-debt.md`、`decisions.md`、`progress.md`、`plan.md`、`architecture.md`、`feature-matrix.md`（并指回根目录 `AGENTS.md`、`README.md`）。
   - 设备与环境：`device-environment.md`、`device-debugging.md`、`device-test-plan.md`。
   - 成卡与导出专题：`2026-12-29-cards-export-svg-spec.md`、`-spec-review.md`、`-execution-plan.md`、`reference/fsrs-anki-export-research.md`。
   - 评审收口与 PR #4–#10 真机验收专题：`2026-12-30-post-review-cleanup-plan.md`、**`2026-12-30-pr4-10-device-validation-plan.md`**、**`2026-12-30-pr4-10-device-validation-report.md`**、**`2026-12-31-worktree-docs-tidy-plan.md`**。
   - 审查记录与历史归档（目录级链接 + 说明，不逐条罗列 30 个 review 文件也可，或按子目录列出）：`review/`（含 `learning-cards-local-probes.md` 单独点名）、`archive/comment-to-lint/`、`superpowers/`（点名 ADR-013 唯一开工入口 `superpowers/plans/2026-12-29-comment-to-lint-final.md`）、`work-resume-2026-12-29.md`（标明已被超越的快照，或按 D4 归档后列到 archive）。`reference/harness-engineering*.md` 归入参考资料组。
2. **更新 `docs/handoff.md`（只改状态区，不改写历史事实）**：
   - 顶部「最后核对」更新为 2026-12-31，新增/改写顶部小节为「2026-12-30～31：PR #4～#10 已合并（`main=4800fdd`）+ 真机验收已执行完毕」：一句话结论（不能判整体 PASS；A-03 `.apkg` 导出 FAIL、A-04a 审查循环未放行、TD-032 未闭环；收尾与机主数据保护闭环）+ 指向两份验收文档的链接 + 4 项待 owner 拍板后续（导出修复立项 / SVG 审查循环治理 / TD-032 字段级转义 / probe 包清理与审查开关恢复）。
   - §0 标题去掉误导性的「待实施」或改为「历史施工记录（R1～R5 已随 PR #4–#10 合并）」；修正首段引用块中「OPEN PR、未合并前 main 不变」为已合并事实；把 `0.4`、`0.5` 块整体移到 `0.3` 之后，恢复 `0.1 → 0.5` 顺序（已核实无外部 `handoff.md#` 锚点链接）。
   - §7 补一句统一口径：本文与 `docs/device-test-plan.md` 中指向 `work/device-validation/` 的路径均为**本地受控原始证据**，按隐私纪律不入库；外部读者以 `docs/` 内脱敏报告为准。
   - §8 更新对 `progress.md` 最新条目、`docs/README.md` 的说明；§2 推流口径冲突只加「以 owner 最新指定为准」提示（具体推 fork 还是 origin 留给 owner 拍板，不擅改）。
3. **更新 `docs/progress.md`**：在末尾追加一节 `2026-12-30～31（PR #4～#10 合并与合并后真机验收）`，区分证据层级写清合并提交 `690c8e3`/`b71129d`/`4800fdd`、真机 PASS/FAIL 摘要、O2 绕过口径（PC 预生成 `.apkg` push 导入 ≠ 手机导出落盘通过）、A-15 误触撤销已披露、设备终态，以及指向验收报告/本机 `EXECUTION.md` 的索引。
4. **更新 `docs/tech-debt.md`**：
   - `TD-032` 行的「缓解/验证」列补真机观察事实（保持未闭环，关联验收报告 §4.4）。
   - `TD-027`（DOMPurify 真机 WebView 净化待复核）：可补注 probe 真机 A-04b 的 SVG XSS 净化用例结果（仍注明非全量 DOMPurify 场景，状态不擅自升级）。
   - 新增两条技术债（沿用最大编号递增，不撞号）：
     - `TD-034`（导出/WebView 兼容）：华为 WebView `12.1.2.326` 下 `file:///android_asset/` 内 `fetch(wasmUrl)` 抛 `Failed to fetch`（XHR 200、`WebAssembly.validate=true`），sql.js 只走 `fetch` 导致 `.apkg` 导出按钮恒 `disabled`；叠加壳无 `DownloadListener`/`saveBinaryFile`，A-14 手机导出落盘双因阻塞。验证方式：sql.js 改 XHR `arraybuffer`→`wasmBinary`（或评估 `sql-asm`）+ owner 审核 `saveBinaryFile` 后重出 probe 重测 A-03/A-14。状态：待修复（方案待审核立项）。
     - `TD-035`（SVG 生成/审查循环）：默认审查循环（3 轮）在真机 3 次 fresh 生成均 `review_rejected_exhausted`（0/3 放行；沙箱首轮 1/3），关闭审查仅安全过滤可 24.3s 出图且 XSS 净化通过。状态：待治理（方案待立项）。
5. **更新 `AGENTS.md`**（保持精简目录地图定位，只改 3 处短句）：
   - §1 状态段：补「PR #4～#10 已合入 `main`（`4800fdd`），合并后真机验收报告见 `docs/2026-12-30-pr4-10-device-validation-report.md`（不能判整体 PASS，未闭环项见 `docs/tech-debt.md` TD-032/034/035）」；单测数仍以当次实测为准（不在此虚填）。
   - §2 仓库结构表 `docs/` 行职责补「索引见 `docs/README.md`」。
   - §6 决策入口末尾补一行 PR #4～#10 真机验收报告入口；既有 ADR-012、cleanup v3 指针保留并标注 C1–C7/K2/K3/D3 已合并。
6. **`docs/work-resume-2026-12-29.md` 处置**（见 D4）：
   - 推荐 A（零破坏）：**不移动文件**，在文件顶部标题下加一段「> **已归档快照（2026-12-31 标注）**：本文件仅为 2026-12-29 当时交接快照，所述『注释→lint 待 owner 重审』已被 ADR-013 及后续合并超越；当前状态请以 `docs/handoff.md` 为准。」（保留原历史内容不改写）。
   - 备选 B：`git mv docs/work-resume-2026-12-29.md docs/archive/work-resume-2026-12-29.md`（已核实 0 处外部引用，移动无断链风险，同时加顶部标注）。
7. **`.gitignore` 增补（只加白名单式明确路径，不放宽 `*.zip` 全局规则以免误伤 `web` 测试 fixture）**：
   - `.claude/`、`work/device-validation/`、`work/deepchat-src.zip`、`work/deepchat-src.tar.gz`、`work/comment-scan-probe/`（按 D2）、`work/reviews/`（若 D3 选维持本地）、`work/repo-tidy/`。
   - 注意 `.gitignore` 已用 `*.apkg`、`*.apk` 忽略二进制，保留 `!work/apkg-probe/*.apkg` 例外顺序不动；编辑用 UTF-8 保留原中文注释。

## 4. 待 Owner 拍板决策（D1–D5）

- **D1（`.gitignore` 收口范围）**：是否同意把 `.claude/`、`work/device-validation/`、`work/deepchat-src.*` 加入 `.gitignore` 显式忽略（文件原样保留本地、绝不删除）？
  - 推荐：同意。这样 `git status` 只剩真正需要审阅的文档，原始证据全部留在本机。
- **D2（`work/comment-scan-probe/`）**：A. 本地保留 + gitignore（推荐，符合 handoff「本地独立探针不纳入提交」且 ADR-013 尚未施工）；B. 只把定稿引用的核心脚本摘出来入库；C. 维持未跟踪可见不处理。
- **D3（`work/reviews/` 两个探针）**：A. 维持「本地未跟踪 + 已入库脱敏索引回链」政策并加入 `.gitignore`（推荐，与 `learning-cards-local-probes.md` 完全一致）；B. 源码审阅后随库公开入库，并同步修改 `learning-cards-local-probes.md` 中「本地未跟踪、不公开源码」的描述。
- **D4（`docs/work-resume-2026-12-29.md`）**：A. 原地加「已归档快照」顶部标注（推荐，零路径变动）；B. `git mv` 到 `docs/archive/` 并加标注。
- **D5（是否顺手删除本地垃圾）**：`work/deepchat-src.zip`/`.tar.gz`（9.7 MB 旧源码包）与 `work/device-validation/` 里 12 个 0 字节空文件是否删除？**默认不删**（只忽略），除非 owner 明确要清理磁盘。
- **执行边界（所有选项通用）**：本轮整理只改文档与 `.gitignore`，**不改 `web/`、`shell-android/` 产品代码，不碰真机/ADB，不碰 `work/device-validation/` 内的证据文件内容，不执行 `git add .`，不擅自 `git commit`/`git push`**（如需提交推送由 owner 另行下令）。`docs/tech-debt.md` 新增 TD-034/TD-035 只登记已知事实与待验证状态，不代表立项施工修复。

## 5. 批准后的执行清单与验收自检（防迷失操作卡）

1. 按 D1–D5 结果编辑 `.gitignore`（StrReplace/Node UTF-8，保留原中文注释与 `!work/apkg-probe/*.apkg` 行位置）。
2. 写 `docs/README.md`（覆盖 `docs/` 全部已跟踪 `.md` + 本次新增 `.md`）；按 §3 修改 `docs/handoff.md`、`docs/progress.md`、`docs/tech-debt.md`、`AGENTS.md`、（按 D4）`docs/work-resume-2026-12-29.md`；如 D2/D3 选了入库分支，同步更新对应探针索引或定稿方案中的路径说明。
3. 自检脚本（写一次性 node 脚本执行，不提交）：
   - `git status --short`：确认无意外产品代码改动、无未解释的 `??` 残留（除明确允许保留可见项外，其余均已被 `.gitignore` 覆盖）。
   - 链接检查：扫描所有本次改动/新增 `.md` 中的相对 Markdown 链接 `[…](…)`，确认目标文件存在（忽略纯本地已声明路径与非文件锚点）；确认 `docs/` 下每个已跟踪+待入库 `.md` 都至少被 `docs/README.md` 或 `handoff.md` 链到（除纯归档历史稿，须被 archive 索引覆盖）。
   - 确认没有使用 `git add .`；如 owner 未下令 commit，则把精确的待 `git add` 文件清单列出交 owner。
