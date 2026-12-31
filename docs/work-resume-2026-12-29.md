# 工作 Resume — 2026-12-29（本轮已复核）

> **已归档快照（2026-12-31 标注）**：本文件仅为 2026-12-29 当时交接快照，所述「注释→lint 待 owner 重审」已被 ADR-013（当日定稿并收尾）及后续 PR #4～#10 合并超越；当前状态请以 [`docs/handoff.md`](handoff.md) 为准，完整文档索引见 [`docs/README.md`](README.md)。

> 用途：交接快照，供直接续做。本轮已重新读取方案、原审查、`web/test/structure.test.ts` 及相关实现 / 测试。
> 标记：【已核实】本轮直接读到或执行核对；【待确认】本轮未展开，不据此宣称完成。

## 1. 一句话现状

v0.2.7-preview 已发布，`main` 与 `origin/main` 同步。当前在途任务是**注释→lint 迁移方案 v2.2**：五个审查缺口、结构测试重叠和前置承接实现路径已修订，状态为**待 owner 重审，零代码实施**。审核与三项决策未完成前，不安装依赖、不修改 `web/`、不删注释。

## 2. 仓库状态【已核实】

- 分支 `main`，HEAD `db1eb85 docs: publish v0.2.7 debug prerelease`。
- 已修改未提交：`docs/handoff.md`、`docs/progress.md`、`docs/tech-debt.md`，合计 +10 / −3。本轮逐行看过 diff，内容是学习卡片本地探针索引及 TD-021 / TD-030 / TD-031 追溯入口，没有产品代码改动。
- 本轮只修改 `docs/superpowers/plans/2026-12-29-comment-to-lint-migration-plan-v2.md`，并重写本 resume；`git diff --check` 无输出。
- 未跟踪文件按处置分类：

| 类别 | 文件 | 建议处置 |
|---|---|---|
| 迁移方案 | v1 / v2.4 与全部审查稿已归档至 `docs/archive/comment-to-lint/`（历史材料，只作查证）；**唯一开工入口为 `docs/superpowers/plans/2026-12-29-comment-to-lint-final.md`（定稿 β 档），决策索引见 `docs/decisions.md` ADR-013** | 审核收口后可逐项提交；不代 owner 决定提交 |
| 学习卡片探针索引 | `docs/review/learning-cards-local-probes.md` | 可审阅后提交；本地脚本不公开 |
| 本交接 | `docs/work-resume-2026-12-29.md` | 是否提交或并入 handoff 由 owner 定 |
| 研究 | `docs/reference/fsrs-anki-export-research.md`、`work/apkg-probe/` | 本轮未展开【待确认】 |
| 本地 / 垃圾 | `.claude/`、`work/device-validation/`、根目录 `nul`、旧探针目录 | **不提交**；不用 `git add .` |

## 3. 当前方案 v2.2 的已修订结论【已核实】

### 3.1 原审查 F1–F6 / S1–S4

- F1：取消 oxlint→ESLint 全量迁移；oxlint 原样保留，ESLint 只承接本地注释规则，不再需要双轨规则基线。
- F2：撤销重复的分层 / 纯函数规则；type-only import 继续由既有结构测试检查。本地规则仅允许带理由、逐 PR 审查的单行豁免，禁止文件级与无规则名豁免。
- F3：TS/TSX 与 `rspack.config.ts` 走 Babel AST；`.module.css`、`src/index.html` 进入同一映射表，不引 stylelint / HTML lint。
- F4：不做注释清零，以逐句映射、状态机、引用校验和最终复扫验收；`test/` 不开启禁止模式。
- F5：`rule:` 规则未验收不得删；`test:` / `type:` / `doc:` 承接未落地不得删；删除只能与同批或更晚于承接。
- F6：显式锚点与规则文案 / 映射表存在性测试。
- S2：默认排在全应用真机 P0 后；若另行批准并行，只能在独立分支，且 P0 前不合 `main`、不发布。
- S3：固定 A 工具链与规则骨架（零删除）→ B 前置承接、扫描器与映射表审核稿（零删除）→ C 分批删除与逐目录守门。
- S4：ports 文件顶部三行模块契约，加 20 个顶层导出各至少一行 JSDoc，覆盖 type / interface / const 箭头函数。
- 完整逐条响应位于 v2.2 §9。

### 3.2 与既有结构测试的边界

`web/test/structure.test.ts` 的 7 个测试继续唯一承接分层方向与纯函数边界，**不替代、不并存双写**。拟新增的 `local/layering-import`、`local/domain-purity` 已撤销；唯一新增 ESLint 规则为 `local/comment-policy`。相关注释可直接映射到既有测试，未覆盖时才先补测试。

### 3.3 前置承接的代码复核修正

- **T1 保留但改路径**：`learningExport.test.ts` 当前直接导入 `csvCell`。先把特殊字符断言改走 `toAnkiCsv` 公共入口，再私有化 helper；不能按原文“直接去掉 export + 跑现有测试”。
- **T2 保留但改依赖方向**：在 `services/api/types.ts` 定义只读 `CHAT_MODELS` 并派生 `ChatModel`，`services/providers/config.ts` 向下复用。不能让 api 引用 Provider 的 `ANTHROPIC_MODELS`，否则形成协议层反向依赖。
- **T3 暂缓**：现有失败注入只是内存 `CardPort.commitLearningBatch()`，Node 测试没有真实 IndexedDB 中途故障夹具，不能证明 `db.ts` 的 `move()` 完整回滚。原事务注释登记 `keep` 并保留，不新增 `fake-indexeddb` 等未批准依赖，不用 mock 自证。真实故障注入另案评审。
- **T4 收窄**：`recordError` / `recordRequest` 已有入口脱敏测试；只补 `reportBoundaryError` 的 Error / 非 Error 与 message / stack / componentStack 覆盖，不重复建设。

### 3.4 映射表执行口径

- 注释 ID 首次入表后持久化，行号只用于定位；前序删除引起行号变化不得换 ID，文本变化与歧义匹配转人工。
- 文件头注释也逐句人工判定，不再预设 `delete`；拿不准统一 `keep`。
- 每批只处理已选且为 `ready` 的删除项，`pending` 留在原处；最终收尾不得残留 `pending`。

## 4. 下一步（需要 owner）

1. 重审 `docs/superpowers/plans/2026-12-29-comment-to-lint-migration-plan-v2.md`，重点看 §0 前置条件、§5 前置承接、§9 审查响应和 §10 三个决策点。
2. 拍板：①“为什么”注释原地 `why:` 还是迁 docs；②A/B 可并行起草、按 A→B→C 合入，还是完全串行；③禁止模式是否按推荐排除 `test/`。
3. 同时明确是否批准方案，以及采用默认“真机 P0 后实施”还是另批“独立分支并行、不合 main”。未获明确批准前仍不实施。
4. 若批准，严格按三 PR 执行；PR B 的 `docs/comment-rules-map.md` 还需再次经 owner 审核，不能直接开 PR C。
5. 文档是否提交由 owner 定；逐项审阅，不纳入 `.claude/`、`work/device-validation/`、`nul` 或整批本地探针。

## 5. 其他未收口【待确认】

- `fsrs-anki-export-research.md` 与 `work/apkg-probe/` 本轮未展开，研究进度仍不据此推断。
- 全应用真机 P0 backlog 未完成；学习卡片局部 R1 不能外推为全应用通过。
- 本轮是方案与代码静态核对，没有安装依赖、修改产品代码或重跑 Web 门禁；不能把 `git diff --check` 写成测试通过。

## 6. 入口与环境

| 要看什么 | 去哪 |
|---|---|
| 唯一开工入口（定稿 β 档） | `docs/superpowers/plans/2026-12-29-comment-to-lint-final.md`；决策索引 `docs/decisions.md` ADR-013 |
| 历史材料（只作查证，含下表原 v2.2 送审稿与原审查） | `docs/archive/comment-to-lint/` |
| 分层 / 纯函数唯一机械守门 | `web/test/structure.test.ts` |
| 发布 / 真机 / 构建状态 | `docs/handoff.md` §1–6 |

完整门禁在 WSL Ubuntu 24.04 跑；Windows 的 `node_modules/.bin` 垫片及默认 tsx loader 含 Linux 路径。PowerShell 旧版用 `;` 串联命令；构建 / SDK 命令前清除代理环境变量。
