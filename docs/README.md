# docs/README.md — docs 知识库全量索引

> **定位声明**：仓库根 [`../AGENTS.md`](../AGENTS.md) 是**目录地图 + 硬约束**（工程是什么、仓库结构、硬约束、本机命令、决策入口）；本 README 是 **`docs/` 全量索引**（文档分层、状态真源、阅读路线、维护约定）。两份文档职责不同：硬约束与红线以 `../AGENTS.md` 为准，文档盘点与去哪查以本 README 为准。
>
> 本文件为纯文档索引，不含产品/探针代码；索引覆盖 `git ls-files 'docs/**/*.md'` 的 95 篇非 README Markdown，加本 README 共 96 篇。分支 `docs/desktop-learning-workbench-plan`，桌面工作台方案 PR #11 当前 OPEN、未合并；本索引已合并 `origin/main@b7f8744` 的 PR #4～#10 真机验收文档与工作区文档整理方案。面向使用者的说明见根目录 [`README.md`](../README.md)；仓库硬约束与命令总入口在根目录 [`../AGENTS.md`](../AGENTS.md)。

---

## 1. 30 秒阅读路线

新工程师 / Agent 按下列顺序进入：

1. **先读根 [`../AGENTS.md`](../AGENTS.md)**：工程边界（BYOK、纯静态前端 + WebView 薄壳、无账号/无云同步/无后端/无计费）、仓库结构、六条硬约束、本机命令、决策入口。
2. **再读本 README（本文件）**：掌握 `docs/` 分层、哪份是当前状态真源、哪些是历史快照、哪些是未批准的 Proposed 方案。
3. **当前权威状态入口**：[`handoff.md`](handoff.md) —— 公开预览 Release、真机 R1 证据、未覆盖范围、环境差异的**唯一当前状态真源**；不要把 `plan.md` / `progress.md` 等历史计划当作当前发布状态。
4. **按自己关心的专题深入**：
   - 架构与链路 → [`architecture.md`](architecture.md)；决策史 → [`decisions.md`](decisions.md)；功能完整性 → [`feature-matrix.md`](feature-matrix.md)；技术债/待验证 → [`tech-debt.md`](tech-debt.md)。
   - 真机/构建环境 → [`device-environment.md`](device-environment.md)、[`device-debugging.md`](device-debugging.md)、[`device-test-plan.md`](device-test-plan.md)。
   - 学习域成卡/导出/SVG 契约 → [`2026-12-29-cards-export-svg-spec.md`](2026-12-29-cards-export-svg-spec.md)、[`2026-12-29-cards-export-svg-execution-plan.md`](2026-12-29-cards-export-svg-execution-plan.md)。
   - **桌面 AI 学习工作台（Proposed、未实施）** → 见本 README §3 专区；独立审核报告见 §3.4。

---

## 2. 权威状态真源表（根目录 20 篇）

下表逐项核对自各文档标题、引言与状态段落；标签含义：**当前生效**（口径现行有效）、**当前活跃台账/以实测更新**（记录状态随实测回填）、**历史快照**（时点记录，不代表最新结论）、**已完结方案**（方案已落地/已闭环）、**Proposed 未实施**（预案，未经批准、未编码）。

| 文档 | 真实职责 | 状态标签 | 依据（文件内口径） |
|---|---|---|---|
| [`handoff.md`](handoff.md) | **当前真机/发布状态权威入口**：公开预览 Release v0.2.7-preview、AI 成卡真机 R1 证据、未覆盖范围、Windows/WSL/真机环境差异、接手顺序、证据与隐私门禁。 | **当前权威状态真源** | 引言：「本文件是本地开发、真机回归与发布的当前状态入口」；§1 一句话结论；§3 按证据层级划分；§4 公开预览 APK。最新证据与发布 APK 哈希以本文件为准。 |
| [`architecture.md`](architecture.md) | 当前组件职责、总体拓扑、请求链路与持久化；学习域 AI 成卡见 §2.2.1。 | **当前生效** | 引言：「本文描述当前组件职责、拓扑、请求链路与持久化」；并注明真机证据按场景记录在 `handoff.md` 与 `device-test-plan.md`，局部通过不代表全应用 P0 完成。 |
| [`decisions.md`](decisions.md) | 架构决策记录 ADR-001–024：每条含结论、理由、备选、复评条件。ADR-001–013 已定稿/落地；ADR-014–024 为桌面工作台 Proposed 草案。 | **当前生效决策记录**（其中 014–024 为 Proposed） | 引言：「ADR-005 已经独立复核 APPROVE，五项路线定稿」；ADR-014–024 各条头注「状态：Proposed / 待 owner 审阅 P0 后生效」「独立评审不等于 owner 批准」。 |
| [`feature-matrix.md`](feature-matrix.md) | P4 功能完整性矩阵：界面存在/事件已处理/服务端已支持/端到端验证四列逐项核对；第 9 节单列记忆卡片/学习域实现与证据等级。 | **当前生效功能矩阵** | 引言：对象为 `web/` 当前实现；早期「真机待验」是当时证据状态，最新真机结论以 `handoff.md` / `device-test-plan.md` 为准，不把局部真机结果外推为全应用通过。 |
| [`tech-debt.md`](tech-debt.md) | 技术债与待验证项台账（TD-001 起编号，含领域、严重度、缓解/验证方式、状态）。 | **当前活跃台账/以实测更新** | 表内逐条标注「部分闭环 / 已闭环 / 已知边界 / 待验证」；TD-004a（后台冻结/后台 SSE 续流）仍为待验证；TD-030/031 为待 owner 拍板旧债。 |
| [`device-environment.md`](device-environment.md) | 本机可闭环的构建边界、JDK17 绿色目录隔离方案、Android SDK 现状与不可沙箱闭环的设备侧能力。 | **当前生效设备/构建环境台账** | 引言：「记录本机可闭环的构建边界、JDK17 绿色目录方案与不可沙箱闭环的设备侧能力」；§1 工具链现状为 2026-12-24 实测；真机 WebView 运行时表现沿用 TD-003/004/004a 待外部设备点验。 |
| [`device-debugging.md`](device-debugging.md) | v0.2.2–v0.2.4 在华为 LIO-AN00m（Android 10 / API 29）上的真机排查方法与可复用结论。 | **当前活跃经验沉淀**（单设备结论不推广全平台） | 引言：「把已有证据固化为可复用经验，不把单次设备结果推广为全平台保证」；§2 白屏根因为 `Object.hasOwn is not a function`。 |
| [`device-test-plan.md`](device-test-plan.md) | 真机验收任务与考核方案；已回填第一轮专项、v0.2.7 学习卡片集中交互及 AI 成卡 R1，完整验收仍未完成。 | **当前活跃真机验收台账/以实测更新** | 引言：「已执行第一轮专项、v0.2.7 学习卡片集中交互及 AI 成卡 R1；完整验收仍未完成」；沙箱通过≠真机通过，局部真机通过≠全应用 P0 通过；对应 TD-003/004/004a/012。 |
| [`2026-12-29-cards-export-svg-spec.md`](2026-12-29-cards-export-svg-spec.md) | 学习域成卡与导出增强 Spec（v4，D1–D17 已拍板）：F1 apkg 导出 / F2 对话成卡 / F3 图片成卡 / F4 SVG 插图的契约、非目标与加固清单。 | **已拍板规格（R1–R5 已按其施工）** | 注意：文件头注仍保留「v4 草案，待 owner 终审后开工」字样、未同步更新；D1–D17 拍板与 R1–R5 施工事实据执行计划 §11 与 [`handoff.md`](handoff.md)，最新状态仍以 handoff 为准。§5 非目标明确 legacy2/latest、PNG 兜底、vision 看图等不做；真机 P0 优先于本 spec 全部任务。 |
| [`2026-12-29-cards-export-svg-execution-plan.md`](2026-12-29-cards-export-svg-execution-plan.md) | 把 spec 细化到工作项/文件/签名/测试/门禁的执行计划；R1–R5 增量串行/并行口径、§13.7 v2 SVG 审查循环/双预算池/递增超时配置。 | **已拍板执行口径**（R1–R5 已按其施工；现状以 `handoff.md` 为准） | 引言：「已拍板（2026-12-29），R1 可开工，R3 可并行」；§1 总体判断「靠谱，可作为开工依据」；真机验收经拍板整体延后，不设增量门禁。 |
| [`2026-12-30-post-review-cleanup-plan.md`](2026-12-30-post-review-cleanup-plan.md) | 评审遗留收口 + 未做项分层决策执行方案 v3：C1–C7/K2/K3 清理批次、D1–D3 延后登记、U1–U8 未做项分层、TD-030/031 旧债口径。 | **部分已施工 + 余项分层登记（未闭环）** | 方案头注原为「待 owner 审阅的方案 v3、纯文档产出」；据 [`handoff.md`](handoff.md) §0a 与 [`../AGENTS.md`](../AGENTS.md) §6：**C1–C7/K2/K3/D3 已随 PR #10 施工，独立审核 Round 1 REWORK → 返工 → Round 2 PASS（must-fix=0）**。**U1–U8（延后/不做）、TD-030/031（待 owner 拍板，拍板前不动代码）、R1-N2（延后补 fake-indexeddb 单测）均未完成，不得误写成全部闭环**。三档闭环分类见方案 §1.4。 |
| [`2026-12-30-pr4-10-device-validation-report.md`](2026-12-30-pr4-10-device-validation-report.md) | **PR #4～#10 合并后真机验收报告（probe `4800fdd`）**：结论不能整体判 PASS（A-03 华为 WebView `file:` 下 `fetch(wasm)` 失败致 `.apkg` 按钮禁用、A-14 壳二进制落盘桥缺失、A-04a 默认 SVG 审查循环 0/3 放行、TD-032 未闭环）；收尾恢复与机主数据保护已全部闭环。 | **当前权威真机验收报告（历史时点结论，不回退）** | 引言 §0 总体结论：「本轮真机验收不能整体判 PASS，但收尾恢复与机主数据保护已全部闭环」；证据分层见报告 §1；未闭环项同步登记 `docs/tech-debt.md` TD-032/TD-034/TD-035。 |
| [`2026-12-30-pr4-10-device-validation-plan.md`](2026-12-30-pr4-10-device-validation-plan.md) | 上述真机验收的断言方案（A-00～A-19 判据、边界与现场事实/阻塞风险），已执行完毕并回填收尾结论。 | **已完结方案（执行完毕并收尾）** | 引言完结封条：「A-00～A-19 全部真机验收、清理恢复与报告撰写已完成」；最终结论以报告为准，方案本身不构成现行开工依据。 |
| [`2026-12-31-worktree-docs-tidy-plan.md`](2026-12-31-worktree-docs-tidy-plan.md) | 未跟踪文件与文档结构整理方案及执行记录：D1–D5 拍板口径（哪些 git 化、哪些本地保留）、`comment-scan-probe` 实际入库清单、`.gitignore` 与防孤儿自检口径。 | **已执行完毕的整理方案（事实锚点）** | 引言 Owner 拍板结果：D1 按推荐方案执行、D2 核心脚本入库、D3 维持本地未跟踪政策、D4/D5 快照留本地不删；执行进度记录文件已落地并按显式清单暂存。 |
| [`2026-12-29-cards-export-svg-spec-review.md`](2026-12-29-cards-export-svg-spec-review.md) | 对 spec v1 的对照代码评审：四轴打分，发现 1 个正确性缺口 + 6 个完整性/一致性问题。 | **已完结方案（历史评审记录，已闭环）** | 结论「有条件批准」；发现项全部并入 spec v2，v2 复审无遗留阻塞项，R1 可开工。后续规格演进以 v4 spec 为准。 |
| [`plan.md`](plan.md) | 阶段路线图（P0–P4 阶段与状态标记）。 | **历史快照（路线图骨架，非当前发布状态）** | 引言：「当前状态入口：`docs/handoff.md`」；「早期阶段的版本号、测试计数和『待验证』描述是历史记录，不代表最新结论」；不得据下文历史 ✅ 推断全量验收通过。 |
| [`progress.md`](progress.md) | 按日期的进度流水（完成项 / 阻塞待验证 / 下一步）。 | **历史快照** | 格式按日期回填完成项、阻塞/待验证与下一步；早期计数与结论为时点记录，当前进度以 `handoff.md` §3 为准。 |
| [`work-resume-2026-12-29.md`](work-resume-2026-12-29.md) | 2026-12-29 时点的交接快照：注释→lint 迁移方案 v2.2 状态、仓库状态、已修订结论、下一步所需 owner 决策。 | **历史快照** | 正文 §1：当时「在途任务是注释→lint 迁移方案 v2.2，待 owner 重审，零代码实施」；该时点已过。注释治理后续定稿与执行以 [`superpowers/plans/2026-12-29-comment-to-lint-final.md`](superpowers/plans/2026-12-29-comment-to-lint-final.md) 与 ADR-013 为准，本文件只作时点追溯。 |
| [`2026-12-31-desktop-learning-workbench-master-plan.md`](2026-12-31-desktop-learning-workbench-master-plan.md) | 桌面学习工作台完整总计划：目标、约束、拓扑、vLLM 分层、可选同步、P0/P1+ 口径分层。 | **Proposed 未实施**（详见 §3） | 引言：「P0 为施工级方案；P1 及以后仅为路线级预案」；§0 显著声明：未写任何 Tauri/Go/Runtime/探针产品代码，未真机验证、未接真实账号/模型，未取得 GPU 验证证据。 |
| [`2026-12-31-desktop-learning-workbench-p0-execution-plan.md`](2026-12-31-desktop-learning-workbench-p0-execution-plan.md) | 桌面工作台 P0 详细执行方案：编排 DAG、节点租约、备份回滚、双轨成卡、契约/Fake/测试矩阵/PR 切片。 | **Proposed 未实施**（批准闸门后才可施工，详见 §3） | 引言：「代码前 P0 执行方案，仅文档；不含任何产品代码/探针代码/Schema 实体文件落地」；「本方案经 owner 批准后，才进入后续独立 PR 施工」。 |

---

## 3. 桌面 AI 学习工作台（当前 Proposed、未实施）专区

> **总口径**：本专区全部文档是**研究 / 设计 / 独立假契约设计文档**，对应方案在 PR #11（OPEN、未合并）。**未编写任何 Tauri / Go / Runtime / 探针产品代码，未新增 `web/` 业务实现，未做真机验证、未接真实账号/真实模型回归、未取得可用 GPU 证据、未运行第三方仓库代码**。P0 已达施工级方案，但施工本身受 §4 批准闸门约束；P1+ 只是路线级预案。**独立审核 PASS ≠ 用户批准。**

### 3.1 推荐阅读顺序

1. [`2026-12-31-desktop-learning-workbench-master-plan.md`](2026-12-31-desktop-learning-workbench-master-plan.md) —— 总计划：目标、约束 C1–C12、拓扑 G5、vLLM 分层 G8、可选同步 G10、P0/P1+ 口径分层、待验清单。
2. [`2026-12-31-desktop-learning-workbench-p0-execution-plan.md`](2026-12-31-desktop-learning-workbench-p0-execution-plan.md) —— P0 唯一施工口径（契约 / 纯函数 / Fake / 证据 / 测试矩阵 / PR 切片）。
3. [`decisions.md`](decisions.md) 中 ADR-014–024（逐条见 §3.2）—— 决策草案；到该文档按标题查对应 ADR 正文。
4. `research/desktop-learning-workbench/` 六份调研底稿（见 §3.3）。
5. §3.4 独立审核演进报告。**当前 R2 方案最终 PASS（现行终审，对应 commit `6d35d58`）仅以下三篇**：事实/引用 [r2-fact-review-r3](review/2026-12-31-desktop-learning-workbench-r2-fact-review-r3.md)、架构/安全 [r2-architecture-security-review-r4](review/2026-12-31-desktop-learning-workbench-r2-architecture-security-review-r4.md)、P0 可执行性 [r2-p0-executability-review-r4](review/2026-12-31-desktop-learning-workbench-r2-p0-executability-review-r4.md)。第一批 10 篇审的是初版方案（commit `16a5036`），已被 `6d35d58` 修订取代，其 PASS 仅为历史复审结论，不作为现行终审（逐篇链接见 §3.4 表内）。

### 3.2 决策草案 ADR-014–024（Proposed，待 owner 批准后生效）

以下标题逐条核对自 [`decisions.md`](decisions.md) 实际 ADR 标题；链接指向该文档，到文档内查对应编号正文。各条头注均为「Proposed / 待 owner 审阅 P0 后生效」「独立评审不等于 owner 批准，亦不构成已实施」。

| ADR | 标题（据 decisions.md 原文） | 一句话职责 |
|---|---|---|
| ADR-014 | 桌面 Tauri 2 薄壳 + 本地 Go Learning Runtime：形态与边界（2026-12-31） | 桌面壳与本地 Runtime 的形态边界；有限 supersede ADR-005 决策 2 中「不做桌面原生壳」条款（待批准生效）；iOS 仍不做，Android APK 与浏览器现状不变。 |
| ADR-015 | Runtime 账号 / Adapter / 凭据隔离（2026-12-31） | Runtime 账号元数据剥离、Adapter 分立、聊天 BYOK Key/Token 不进入 Runtime、凭据不跨通道复用。 |
| ADR-016 | ExecutionProfile 与 ToolOwnership 仲裁（2026-12-31） | 执行画像与工具归属仲裁规则；错误事件到 owner 归属/安全状态的映射。 |
| ADR-017 | RunEvent → Evidence → Checkpoint → sealed Draft → 人工确认学习链（2026-12-31） | 事件链实体、证据留存、检查点、封存草稿与人工确认闸门；失败零写入。 |
| ADR-018 | 可选 E2EE 同步（默认关闭，P5 复评）（2026-12-31） | 对旧「无云同步」条款的有限复评预案；E2EE 同步默认关闭，P5 另行复评；未批准前工程维持现状。 |
| ADR-019 | 远程 Linux GPU / vLLM 实操路径（2026-12-31） | 远程 GPU/vLLM 链路的实操路径与待验边界；链路尚未实测、未实施。 |
| ADR-020 | 学习轨道 DAG 与官方 Runtime 角色路由（2026-12-31） | 学习轨道 DAG 编排、角色路由与预授权备胎链；由 ADR-015 扩展角色路由口径。 |
| ADR-021 | 单份滚动物理备份 + 不可撤销安全替身（2026-12-31） | 工作区外单份滚动物理备份、一键原样恢复、不可撤销动作的安全替身策略。 |
| ADR-022 | 显式命令 / AI 发现双轨卡（2026-12-31） | 双轨准入：显式命令轨门禁全过后确定性准入；AI 发现轨仍须人工批量处置；有限 supersede ADR-017 闸门范围。 |
| ADR-023 | Windows 主前台 + 395 执行节点 + Mac 预留（2026-12-31） | 拓扑分工：Windows 主前台开箱即用，395 为远程执行节点，Mac M3 仅保留 `reserved` 字段位、不列当前验收范围。 |
| ADR-024 | vLLM A/B/C 分层实验路径（2026-12-31） | vLLM 分层：A 本机机制 → B 395 主执行节点 → C 可选临时云 GPU；三层均未在真机/真实模型实测。 |

### 3.3 调研底稿（research/desktop-learning-workbench/，6 篇）

| 文档 | 一句话说明 |
|---|---|
| [`repo-baseline.md`](research/desktop-learning-workbench/repo-baseline.md) | 仓库基线与集成约束：既有端口契约、兼容边界、DB v12 / ZIP v5 / SRS 归属；静态读码核对，未真机验证、未重跑门禁。 |
| [`runtime-capabilities.md`](research/desktop-learning-workbench/runtime-capabilities.md) | 外部 CLI / 引擎 / 学习框架 Runtime 能力核对（Claude Code / Codex / Gemini / agy / DSH / dsh-go / learn-everything 等，官方一手来源）。 |
| [`desktop-vllm-capabilities.md`](research/desktop-learning-workbench/desktop-vllm-capabilities.md) | Tauri 2 边界、本地 Runtime 边界、vLLM 与 395 调研；官方事实 / 社区实战 / 设计推论三层分列，未在真实 395 机器实测 vLLM 链路。 |
| [`learning-sync-security-design.md`](research/desktop-learning-workbench/learning-sync-security-design.md) | 学习闭环、可选同步、账号/工具冲突与安全隐私设计研究；RunEvent→Evidence→Checkpoint→Draft→Card 链路、威胁模型、安全验收均为设计预案。 |
| [`codepilot-orchestration-node-benchmark.md`](research/desktop-learning-workbench/codepilot-orchestration-node-benchmark.md) | CodePilot 编排 / 节点模型对标：编排 DAG、依赖解析、logicalRun-attempt、调度器孤儿恢复；仅借鉴通用概念，不复制源码/配置/文案。 |
| [`autonomous-execution-backup-design.md`](research/desktop-learning-workbench/autonomous-execution-backup-design.md) | 自主执行与备份回滚设计契约研究：执行节点/配对/租约/备份/检查点/不可撤销动作/掉线与孤儿恢复/Fake 测试场景。 |

### 3.4 独立审核演进（R1–R4，两批共 21 篇）

演进口径：每类审核按 **REWORK → 返工 → 复审** 循环，直到该轮次 PASS；REWORK 轮次的发现项已在后续轮次闭环。**两批审核对象不同**：第一批 10 篇审的是初版方案（commit `16a5036`），该方案已被 `6d35d58` 修订取代，第一批报告仅作历史审核归档，其 PASS 不代表现行方案终审通过；第二批 11 篇审的是现行 R2 方案（commit `6d35d58`），其中三篇为现行终审 PASS。**所有 VERDICT 均为独立审核结论，不等于 owner 批准。**

#### 3.4.1 第一批（初版方案 commit `16a5036` 审核，10 篇，历史归档）

| 类别 | 轮次 | 文档 | VERDICT | 一句话说明 |
|---|---|---|---|---|
| 架构/安全 | R1 | [`2026-12-31-desktop-learning-workbench-architecture-security-review-r1.md`](review/2026-12-31-desktop-learning-workbench-architecture-security-review-r1.md) | REWORK | 架构/账号工具冲突/同步安全首审；要求补遥测默认关闭、多账号隔离、keyless 多会话隔离等硬准入项。 |
| 架构/安全 | R2 | [`2026-12-31-desktop-learning-workbench-architecture-security-review-r2.md`](review/2026-12-31-desktop-learning-workbench-architecture-security-review-r2.md) | PASS | 返工后复审：M6 等问题 CLOSED，错误事件归属映射通过。 |
| 架构/安全 | R3 | [`2026-12-31-desktop-learning-workbench-architecture-security-review-r3.md`](review/2026-12-31-desktop-learning-workbench-architecture-security-review-r3.md) | REWORK | 聚焦复核：BYOK 与 Runtime 凭据隔离、学习状态独占等专项再核，仍有需返工项。 |
| 架构/安全 | R4 | [`2026-12-31-desktop-learning-workbench-architecture-security-review-r4.md`](review/2026-12-31-desktop-learning-workbench-architecture-security-review-r4.md) | PASS | 初版方案历史复审通过：OWNER_CONFLICT 处置四文档一致，归责边界未混义；仅对应 commit `16a5036` 初版，非现行终审。 |
| 事实/引用 | R1 | [`2026-12-31-desktop-learning-workbench-fact-review-r1.md`](review/2026-12-31-desktop-learning-workbench-fact-review-r1.md) | REWORK | 外部事实/引用链首审：URL 可达性、访问日期、版本限定、官方/推论/未知分层核查。 |
| 事实/引用 | R2 | [`2026-12-31-desktop-learning-workbench-fact-review-r2.md`](review/2026-12-31-desktop-learning-workbench-fact-review-r2.md) | PASS | 返工后复审：无新的无来源断言，事实/推论/未知混写问题闭环。 |
| P0 可执行性 | R1 | [`2026-12-31-desktop-learning-workbench-p0-executability-review-r1.md`](review/2026-12-31-desktop-learning-workbench-p0-executability-review-r1.md) | REWORK | 契约/测试/可执行性首审：目录隔离、契约完备性、可判定测试核查。 |
| P0 可执行性 | R2 | [`2026-12-31-desktop-learning-workbench-p0-executability-review-r2.md`](review/2026-12-31-desktop-learning-workbench-p0-executability-review-r2.md) | PASS | 返工后复审：问题 CLOSED/PARTIAL，残留小口径列入 N 项。 |
| P0 可执行性 | R3 | [`2026-12-31-desktop-learning-workbench-p0-executability-review-r3.md`](review/2026-12-31-desktop-learning-workbench-p0-executability-review-r3.md) | REWORK | 聚焦复核：RunInput、公共 `$defs`、账号能力、错误码/状态、Evidence 子集等专项再核。 |
| P0 可执行性 | R4 | [`2026-12-31-desktop-learning-workbench-p0-executability-review-r4.md`](review/2026-12-31-desktop-learning-workbench-p0-executability-review-r4.md) | PASS | 初版方案历史复审通过：28 错误码、78 用例、12 JSON 块、九项能力、状态/码分离、人审闸门、fork 纪律闭合；仅对应 commit `16a5036` 初版，非现行终审。 |

#### 3.4.2 第二批（现行 R2 方案审核，commit `6d35d58`，11 篇）

| 类别 | 轮次 | 文档 | VERDICT | 一句话说明 |
|---|---|---|---|---|
| 架构/安全 | r1 | [`2026-12-31-desktop-learning-workbench-r2-architecture-security-review-r1.md`](review/2026-12-31-desktop-learning-workbench-r2-architecture-security-review-r1.md) | REWORK | 修订后架构安全首审；主计划 delta 尚未补审前不给总 PASS。 |
| 架构/安全 | r2 | [`2026-12-31-desktop-learning-workbench-r2-architecture-security-review-r2.md`](review/2026-12-31-desktop-learning-workbench-r2-architecture-security-review-r2.md) | PASS | 前一轮 r1 REWORK 的 6 Major M1–M6、6 Minor m1–m6 已闭环；证据分层 L2 上限未回退。 |
| 架构/安全 | r3 | [`2026-12-31-desktop-learning-workbench-r2-architecture-security-review-r3.md`](review/2026-12-31-desktop-learning-workbench-r2-architecture-security-review-r3.md) | PASS | 最小 delta 复核：决策层口径统一（B 主执行非补充、远程归 C 可选、不再整体优先），调研与 P0 契约跟随 ADR-024。 |
| 架构/安全 | r4 | [`2026-12-31-desktop-learning-workbench-r2-architecture-security-review-r4.md`](review/2026-12-31-desktop-learning-workbench-r2-architecture-security-review-r4.md) | **PASS（现行终审）** | 最终最小 delta 复核通过，现行 R2 方案架构/安全终审结论。 |
| 事实/引用 | r1 | [`2026-12-31-desktop-learning-workbench-r2-fact-review-r1.md`](review/2026-12-31-desktop-learning-workbench-r2-fact-review-r1.md) | REWORK | 修订后事实引用首审：官方/社区/设计/未知分层、P0 DTO 不冒充外部事实。 |
| 事实/引用 | r2 | [`2026-12-31-desktop-learning-workbench-r2-fact-review-r2.md`](review/2026-12-31-desktop-learning-workbench-r2-fact-review-r2.md) | PASS | 前一轮 r1 REWORK 的 MAJ-1/2、MIN-1～4、LOW-1～8 已闭环；MIN-5 留待 r3 对齐。 |
| 事实/引用 | r3 | [`2026-12-31-desktop-learning-workbench-r2-fact-review-r3.md`](review/2026-12-31-desktop-learning-workbench-r2-fact-review-r3.md) | **PASS（现行终审）** | delta 复核：分层无混写、未证实能力未写成已可用、失败访问未记成通过、优先级措辞与定稿 ADR 一致；现行 R2 方案事实/引用终审结论。 |
| P0 可执行性 | r1 | [`2026-12-31-desktop-learning-workbench-r2-p0-executability-review-r1.md`](review/2026-12-31-desktop-learning-workbench-r2-p0-executability-review-r1.md) | REWORK | 修订后契约/测试首审；总计划交叉链接标「待补审」，不据此给总 PASS。 |
| P0 可执行性 | r2 | [`2026-12-31-desktop-learning-workbench-r2-p0-executability-review-r2.md`](review/2026-12-31-desktop-learning-workbench-r2-p0-executability-review-r2.md) | REWORK | 复审：B1、M1–M5、m1–m5 待闭环。 |
| P0 可执行性 | r3 | [`2026-12-31-desktop-learning-workbench-r2-p0-executability-review-r3.md`](review/2026-12-31-desktop-learning-workbench-r2-p0-executability-review-r3.md) | REWORK | 最终轮前复审：Major N1/N2、Medium N3、Low N4–N7 待闭环。 |
| P0 可执行性 | r4 | [`2026-12-31-desktop-learning-workbench-r2-p0-executability-review-r4.md`](review/2026-12-31-desktop-learning-workbench-r2-p0-executability-review-r4.md) | **PASS（现行终审）** | 最终 delta + 回归：六成员逐字一致、130 FT 无孤立、47 码 / 15 JSON、三 walkthrough 与 master 交叉仍闭合；现行 R2 方案 P0 可执行性终审结论。 |

---

## 4. 边界与防误解声明

1. **当前 Android BYOK App 边界（现行有效，以 `../AGENTS.md` §1 与 §4 第 6 条为准）**：自用 DeepSeek API 聊天客户端，**BYOK、纯静态前端 + WebView 薄壳，无自建后端、无账号体系、无云同步、无计费、无推送、无服务端留存**；模型对话、联网搜索、链接阅读、文件解析、语音识别/合成均调用 DeepSeek 线上 API，前端只做声明、流式归集、展示与本地留存。
2. **桌面工作台方案是 Proposed 预案，未实施**：Go Learning Runtime、远程 395 执行节点、可选 E2EE 同步（ADR-018，**默认关闭、P5 再评估**）、Windows 主前台 + 395 + Mac 预留拓扑、vLLM A/B/C 分层等，均来自 §3 专区文档；PR #11 OPEN 未合并，ADR-014–024 未经用户批准，**不构成已实施能力，也不构成对既有决策的修改**。
3. **批准闸门**：正式编码前必须先取得用户（owner）明确批准；批准后须同步修订 `../AGENTS.md` 相关边界（尤其 §4 第 6 条「不引后端」）与旧 ADR 中与之冲突的条款（如 ADR-002「纯静态前端 + WebView 薄壳」、ADR-005 决策 2「不做桌面原生壳」；新 ADR 只在自身条号内标注有限 supersede 范围，不改旧 ADR 正文）。P0 已达施工级方案，但施工本身受此闸门约束；P1+ 只是路线级。Owner 若有针对 P0 纯 Fake 代码切片的临时授权，不代表 ADR-014–024 全部获批，也不代表该切片进入主路径。
4. **独立审核 PASS ≠ 用户批准**：§3.4 各轮 PASS 报告仅表示方案在契约/事实/安全/可执行性层面通过独立审核；owner 仅剩两道闸门：**批准施工、批准真实验证结论**。
5. **证据分层不伪造**：代码完成 / 本地单测 / 无头测试 / 真实模型 / APK 构建 / 真机验证分开标注；沙箱无 Android 运行时，真机项一律标「待验证」；沙箱 Chromium 通过不等于 Android WebView 结论，局部真机通过不等于全应用 P0 通过。
6. **历史文档口径**：`plan.md` / `progress.md` / `work-resume-2026-12-29.md` 为历史快照；cleanup 方案中 U1–U8、TD-030/031、R1-N2 为延后/待拍板/未闭环项，不得据历史方案表述误写成已完成。
7. **凭据纪律**：API Key 仅存本机前端私有存储，不进源码、日志、截图、交付包、探针报告；诊断与导出一律脱敏。

---

## 5. 全量分类索引（95 篇）

> 链接均为相对本 README 的仓库相对路径（不带 `docs/` 前缀）；文件名无空格，无需 URL 编码。以下按主题/时间/用途分组，每篇附一句话简介。

### 5.1 根目录核心台账（20 篇）

状态与依据详见 §2 真源表，此处保留索引与一句话定位。

| 文档 | 一句话说明 |
|---|---|
| [`handoff.md`](handoff.md) | 当前真机/发布状态权威真源：v0.2.7-preview、AI 成卡 R1 证据、未覆盖范围、环境差异与接手顺序。 |
| [`architecture.md`](architecture.md) | 当前组件职责、拓扑、请求链路与持久化架构说明。 |
| [`decisions.md`](decisions.md) | ADR-001–024 架构决策记录（001–013 定稿落地，014–024 Proposed）。 |
| [`feature-matrix.md`](feature-matrix.md) | P4 功能完整性矩阵：逐模块接线与证据等级核对。 |
| [`tech-debt.md`](tech-debt.md) | 技术债与待验证项台账（编号、严重度、缓解方式、闭环状态）。 |
| [`device-environment.md`](device-environment.md) | 本机工具链、JDK17 绿色目录隔离、SDK 现状与不可沙箱闭环边界。 |
| [`device-debugging.md`](device-debugging.md) | 华为真机 v0.2.2–v0.2.4 排查方法与可复用调试经验。 |
| [`device-test-plan.md`](device-test-plan.md) | 真机验收任务方案与已回填证据；完整验收仍未完成。 |
| [`2026-12-29-cards-export-svg-spec.md`](2026-12-29-cards-export-svg-spec.md) | 学习域 F1–F4 成卡/导出/SVG 规格 v4（契约、非目标、加固清单）。 |
| [`2026-12-29-cards-export-svg-execution-plan.md`](2026-12-29-cards-export-svg-execution-plan.md) | F1–F4 执行计划：工作项/文件落点/测试门禁/SVG 审查循环配置。 |
| [`2026-12-30-post-review-cleanup-plan.md`](2026-12-30-post-review-cleanup-plan.md) | 评审遗留收口与未做项分层 v3；cleanup 批次 C1–C7/K2/K3/D3 已随 PR #10 施工，U1–U8/TD-030/031 余项未闭环。 |
| [`2026-12-30-pr4-10-device-validation-report.md`](2026-12-30-pr4-10-device-validation-report.md) | PR #4～#10 合并后真机验收报告：不能整体判 PASS，收尾恢复与机主数据保护已闭环；未闭环项见 tech-debt。 |
| [`2026-12-30-pr4-10-device-validation-plan.md`](2026-12-30-pr4-10-device-validation-plan.md) | 上述验收的 A-00～A-19 断言方案与边界；已执行完毕并收尾。 |
| [`2026-12-31-worktree-docs-tidy-plan.md`](2026-12-31-worktree-docs-tidy-plan.md) | 未跟踪文件/文档结构整理方案与执行记录（D1–D5 口径、探针入库清单、防孤儿自检）。 |
| [`2026-12-29-cards-export-svg-spec-review.md`](2026-12-29-cards-export-svg-spec-review.md) | spec v1 评审记录：有条件批准，发现项已并入 v2。 |
| [`plan.md`](plan.md) | 阶段路线图（P0–P4）历史骨架；版本号/计数为历史记录。 |
| [`progress.md`](progress.md) | 按日期回填的进度流水历史记录。 |
| [`work-resume-2026-12-29.md`](work-resume-2026-12-29.md) | 2026-12-29 时点交接快照；注释治理后续以 final 方案与 ADR-013 为准。 |
| [`2026-12-31-desktop-learning-workbench-master-plan.md`](2026-12-31-desktop-learning-workbench-master-plan.md) | 桌面工作台总计划（Proposed，未实施）。 |
| [`2026-12-31-desktop-learning-workbench-p0-execution-plan.md`](2026-12-31-desktop-learning-workbench-p0-execution-plan.md) | 桌面工作台 P0 执行方案（Proposed，批准闸门后才可施工）。 |

### 5.2 调研 research（6 篇）

全部为桌面工作台专题调研，详见 §3.3。

| 文档 | 一句话说明 |
|---|---|
| [`repo-baseline.md`](research/desktop-learning-workbench/repo-baseline.md) | 仓库基线、既有端口契约与集成约束摸底。 |
| [`runtime-capabilities.md`](research/desktop-learning-workbench/runtime-capabilities.md) | 外部 CLI/引擎/学习框架 Runtime 官方能力核对。 |
| [`desktop-vllm-capabilities.md`](research/desktop-learning-workbench/desktop-vllm-capabilities.md) | Tauri 2 / 本地 Runtime / vLLM / 395 能力与边界调研。 |
| [`learning-sync-security-design.md`](research/desktop-learning-workbench/learning-sync-security-design.md) | 学习闭环、可选同步、账号冲突与安全隐私设计研究。 |
| [`codepilot-orchestration-node-benchmark.md`](research/desktop-learning-workbench/codepilot-orchestration-node-benchmark.md) | CodePilot 编排/节点/孤儿恢复模型对标调研。 |
| [`autonomous-execution-backup-design.md`](research/desktop-learning-workbench/autonomous-execution-backup-design.md) | 自主执行、租约、备份回滚与不可撤销动作契约研究。 |

### 5.3 外部参考 reference（3 篇）

| 文档 | 一句话说明 |
|---|---|
| [`fsrs-anki-export-research.md`](reference/fsrs-anki-export-research.md) | Anki .apkg 导出与 FSRS 调度升级调研 + 探针证据；未立项、未进主路径，真机导入/SRS 迁移效果待验证。 |
| [`harness-engineering.md`](reference/harness-engineering.md) | OpenAI 官方工程博客《Harness engineering — leveraging Codex in an agent-first world》原文存档（Ryan Lopopolo，2026-02-11）。 |
| [`harness-engineering-review.md`](reference/harness-engineering-review.md) | 对照评估：该文章主张与本工程分层/端口/纯函数/共置/审核循环的契合度与差距（CI、确定性 hooks、根级检查可发现性）。 |

### 5.4 独立审核归档 review（51 篇）

#### 5.4.1 桌面工作台审核（21 篇）

见 §3.4 两张演进表（第一批 10 篇 + 第二批 11 篇），逐篇链接与 VERDICT 已在该表给出，此处不再重复列示。

#### 5.4.2 ADR-005 路线与增量复核（4 篇）

| 文档 | 一句话说明 |
|---|---|
| [`adr005-review.md`](review/adr005-review.md) | ADR-005 技术路线定稿草案独立复核（第十轮）：方案合理性/一致性 PASS，附观察项。 |
| [`adr005-impl-a-review.md`](review/adr005-impl-a-review.md) | 增量 A 落地复核（第十一轮）：REWORK——主干架构/凭据隔离/门禁通过，但 OpenAI 通道附件上传未在入口层阻断。 |
| [`adr005-impl-a-r1-review.md`](review/adr005-impl-a-r1-review.md) | 增量 A 返工复核（第十二轮）：PASS——M1 附件阻断三层短路、L1 搜索开关门禁、71 例单测与 APK 一致性复核通过。 |
| [`adr005-impl-b-review.md`](review/adr005-impl-b-review.md) | 增量 B 独立复核（第十三轮）：PASS——83 例单测、SchedulerPort/草稿持久化/LICENSE 归集/探针脱敏/图搜缩略图落地与代码一致。 |

#### 5.4.3 学习卡片专题（5 篇）

| 文档 | 一句话说明 |
|---|---|
| [`learning-cards-conclusion-2026-12-26.md`](review/learning-cards-conclusion-2026-12-26.md) | 学习卡片结论汇总：沙箱复审无 P0/P1 阻断，集中交互修复已在 v0.2.7 候选 APK 真机复验；结论不外推全应用 P0。 |
| [`learning-cards-final-review.md`](review/learning-cards-final-review.md) | R2 最终复审 APPROVE（沙箱/无头范围）：门禁全绿、链路无回归；真实模型/真机 WebView/APK 安装启动列为待验证。 |
| [`learning-cards-local-probes.md`](review/learning-cards-local-probes.md) | 学习卡片本地审计探针索引；局部行为快照，不能仅凭旧运行输出宣称修复通过。 |
| [`learning-cards-m0-m2-review.md`](review/learning-cards-m0-m2-review.md) | M0–M2 复核 APPROVE：规则层/CardPort/IDB v12 四新 store/策略解析/成卡门槛/组状态机/幂等键/归档合并与基线一致，181 例单测通过。 |
| [`learning-cards-m3-m6-review.md`](review/learning-cards-m3-m6-review.md) | M3–M6 R1 复审 APPROVE：原两项 P1 阻断（96h 封口绕过、归档导入事务原子性）闭环；194 例单测通过，残余项按验收条件登记。 |

#### 5.4.4 P0–P4 阶段验收（9 篇）

| 文档 | 一句话说明 |
|---|---|
| [`p0-review.md`](review/p0-review.md) | P0 独立审核：沙箱基线落位/构建链/真实模型回流可独立复现，未夸大真机；遗留为 P1/P2 级，不阻塞进 P1。 |
| [`p1-review.md`](review/p1-review.md) | P1 独立复核：门禁沙箱复跑通过、42 例纯函数单测有效、分层收口与错误下沉落地，真机边界未突破。 |
| [`p1-final-review.md`](review/p1-final-review.md) | P1 收尾独立复核：门禁真实性与耦合收口均 PASS。 |
| [`p2-review.md`](review/p2-review.md) | P2 独立复核：出包真实性 PASS、壳合规 PASS（带观察项）。 |
| [`p3-acceptance-review.md`](review/p3-acceptance-review.md) | P3 四层验收复核：REWORK——L1/L2/L3 通过，但 L4 截图脚本漏导入 `repoRoot` 不可复跑，修复后再进 P4。 |
| [`p3-r1-review.md`](review/p3-r1-review.md) | P3 返工 R-1 复核：REWORK——脚本可复现性已闭环，但 L1 分组计数在文档中记录有误，需改正。 |
| [`p3-r1-1-review.md`](review/p3-r1-1-review.md) | P3 R1-1 文档计数修正确认复核（第八轮）：PASS，计数已更正。 |
| [`p3-structure-review.md`](review/p3-structure-review.md) | P2 遗留返工 + 依赖方向结构测试加固复核：结构测试有效性（非空守卫、全边扫描）PASS，防空转绿灯。 |
| [`p4-review.md`](review/p4-review.md) | P4 功能完整性收口复核（第九轮）：矩阵标注与源码接线一致、view 4 例反证有效、全部门禁与 APK 哈希一致性复跑通过。 |

#### 5.4.5 R1–R5 学习域增量（10 篇，每增量实现说明 + 独立审核各一篇）

| 文档 | 一句话说明 |
|---|---|
| [`r1-implementation-notes.md`](review/r1-implementation-notes.md) | R1（F3 图片成卡）实现说明与边界；不构成自评 PASS，独立结论见审核报告。 |
| [`r1-independent-review.md`](review/r1-independent-review.md) | R1 独立审核 VERDICT: PASS；无头探针退出码 0、全过。 |
| [`r2-implementation-notes.md`](review/r2-implementation-notes.md) | R2（F4 SVG 教学闭环：后台生成者—双层审查—放行上屏 + §13.7 v2 双预算池/递增超时）实现说明与边界。 |
| [`r2-independent-review.md`](review/r2-independent-review.md) | R2 独立审核 VERDICT: PASS；演进：第 1 轮 REWORK → 第 2 轮 REWORK → 第 3 轮 PASS，门禁/探针/壳门禁/APK 全绿。 |
| [`r3-implementation-notes.md`](review/r3-implementation-notes.md) | R3（F1 apkg 导出 new 态 MVP）实现说明与边界；官方导入自检通过。 |
| [`r3-independent-review.md`](review/r3-independent-review.md) | R3 独立审核第 2 轮复审 VERDICT: PASS（REWORK → PASS）。 |
| [`r4-implementation-notes.md`](review/r4-implementation-notes.md) | R4（F2 对话成卡 interactive MVP）实现说明与边界；361 例单测。 |
| [`r4-independent-review.md`](review/r4-independent-review.md) | R4 独立审核 VERDICT: PASS；四门禁/假流探针/壳静态校验/assembleDebug+lintDebug 复跑通过，残余 5 项低优先 nit 不阻断。 |
| [`r5-implementation-notes.md`](review/r5-implementation-notes.md) | R5（F1 apkg 增强收口）实现说明；不代表独立审核已通过。 |
| [`r5-independent-review.md`](review/r5-independent-review.md) | 最终轮（第 2 轮复审）VERDICT: PASS（第 1 轮 REWORK：must-fix M1 为 review 卡 due 写成绝对 epoch 日错误，返工后 R2.2 复核闭环通过）；报告顶部首行 `VERDICT: PASS` 为最终轮口径。 |

#### 5.4.6 真机白屏诊断与修复（2 篇）

| 文档 | 一句话说明 |
|---|---|
| [`device-white-screen-diagnosis.md`](review/device-white-screen-diagnosis.md) | 真机「发送消息即白屏」独立诊断（第十三轮并行）：根因 `Object.hasOwn` 缺失；证伪「沙箱绿即可排除真机问题」。 |
| [`white-screen-fix-review.md`](review/white-screen-fix-review.md) | v5/0.2.3 白屏修复包独立复核（第十四轮）：垫片注入顺序/覆盖完整、两级 ErrorBoundary 兜底脱敏、91 例单测与全门禁全绿，未把沙箱 PASS 写成真机已修复。 |

### 5.5 历史归档 archive（12 篇，均为注释治理 comment-to-lint 主题历史材料）

> 归档材料只作查证，不作开工依据；注释治理唯一有效入口见 §5.6 的 final 方案，决策史见 ADR-013。

| 文档 | 一句话说明 |
|---|---|
| [`comment-to-lint/2026-12-29-comment-to-lint-migration-plan.md`](archive/comment-to-lint/2026-12-29-comment-to-lint-migration-plan.md) | 方案 v1：注释清零 + ESLint 根因指引规则全量迁移；已被 v2 取代（审核否决 TS7 无 JS API 等），保留作对照。 |
| [`comment-to-lint/2026-12-29-comment-to-lint-migration-plan-v2.md`](archive/comment-to-lint/2026-12-29-comment-to-lint-migration-plan-v2.md) | 方案 v2.4：约束代码化与注释处置解耦；修订待重审、未实施；后续定稿见 superpowers final。 |
| [`comment-to-lint/comment-to-lint-entry.md`](archive/comment-to-lint/comment-to-lint-entry.md) | 开工导航：按哪份文档开工、怎么下指令；含提示词模板，不构成实施授权。 |
| [`comment-to-lint/comment-to-lint-plan-review.md`](archive/comment-to-lint/comment-to-lint-plan-review.md) | v1 方案审查：骨架可用但不得按现稿直接开工；F1–F6 阻断项、S1–S4 应补项。 |
| [`comment-to-lint/comment-to-lint-plan-v2-review.md`](archive/comment-to-lint/comment-to-lint-plan-v2-review.md) | v2.4 独立重审：全新上下文只读审查，不沿用旧结论。 |
| [`comment-to-lint/comment-to-lint-plan-kimi-review.md`](archive/comment-to-lint/comment-to-lint-plan-kimi-review.md) | Kimi 外部审核 v2 原文照录（含 C 节三个替代方案）；最小审查集口径。 |
| [`comment-to-lint/comment-to-lint-kimi-review-adversarial.md`](archive/comment-to-lint/comment-to-lint-kimi-review-adversarial.md) | 对 Kimi 外部审核的对抗性复核：对照 v2 原文/package.json/结构测试与隔离探针实跑。 |
| [`comment-to-lint/comment-to-lint-handoff-readiness.md`](archive/comment-to-lint/comment-to-lint-handoff-readiness.md) | 交接就绪度评估：v2.4 交给能力一般的工程师实施是否足够详细、无歧义、闭环。 |
| [`comment-to-lint/comment-to-lint-handoff-readiness-adversarial.md`](archive/comment-to-lint/comment-to-lint-handoff-readiness-adversarial.md) | 对同事「交接就绪度」意见的对抗性审查：原文照录 + owner 侧复核注记。 |
| [`comment-to-lint/comment-to-lint-colleague-opinion-adversarial.md`](archive/comment-to-lint/comment-to-lint-colleague-opinion-adversarial.md) | 对同事交接就绪度评估意见的对抗复核：逐条对照 Kimi 审核/对抗审查/readiness/价值评估与探针落盘产物。 |
| [`comment-to-lint/comment-to-lint-readiness-adversarial-recheck.md`](archive/comment-to-lint/comment-to-lint-readiness-adversarial-recheck.md) | 复核的复核：就绪度对抗审查的 owner 侧注记与 readiness 修订对照。 |
| [`comment-to-lint/comment-to-lint-value-assessment.md`](archive/comment-to-lint/comment-to-lint-value-assessment.md) | 价值评估：comment-to-lint 大改的意义与对后续加模块的影响（2026-12-29 固化）。 |

### 5.6 superpowers 计划 / 规格（3 篇）

| 文档 | 一句话说明 |
|---|---|
| [`plans/2026-12-25-debug-device-regression.md`](superpowers/plans/2026-12-25-debug-device-regression.md) | v0.2.4 正式 debug APK 核心真机回归 Implementation Plan（subagent-driven-development 任务卡）。 |
| [`specs/2026-12-25-debug-device-regression-design.md`](superpowers/specs/2026-12-25-debug-device-regression-design.md) | v0.2.4 真机回归设计：核心范围、混合验证方法、全量快照往返策略；已复核。 |
| [`plans/2026-12-29-comment-to-lint-final.md`](superpowers/plans/2026-12-29-comment-to-lint-final.md) | 注释治理最终方案（定稿 β 档，唯一有效入口）；§8 记录 2026-12-29 执行完毕与四门禁/变异验证/复扫基线。 |

- 探针目录说明：[`../work/comment-scan-probe/README.md`](../work/comment-scan-probe/README.md) —— 注释治理探针：核心扫描与 ports 核对脚本已入库，废弃 ESLint 链与诊断草稿留本地；处置清单留档 [`../work/comment-scan-probe/out/inventory.md`](../work/comment-scan-probe/out/inventory.md)（已跟踪快照）。

---

## 附：本地受控路径说明（克隆公开仓库不含这些文件）

以下路径被已入库文档引用，但因隐私或体积纪律**只保留在验收机本地**（`.gitignore` 已显式忽略）：

- `work/device-validation/`：原始真机截图、uiautomator XML、`collection.anki2` 副本、网络日志与本地脱敏汇总（如 `2026-12-26-ai-cards-r1/validation-report.md`）。公开结论以 `docs/` 内报告为准。
- `work/reviews/cards-flow-audit-probe.mts`、`work/reviews/cards_soft_delete_probe.py`：本地审计探针源码，登记见 [`review/learning-cards-local-probes.md`](review/learning-cards-local-probes.md)。
- `.claude/`、`work/deepchat-src.zip`、`work/deepchat-src.tar.gz`：本机工具配置与可再生的旧源码打包快照。

---

## 6. 知识库维护约定

1. **分层存放规则**
   - **根目录**：核心权威台账与现行方案——交接状态、架构、决策索引、功能矩阵、技术债、设备环境/调试/验收、当前生效规格与执行计划。
   - **`research/`**：按专题建子目录（如 `research/desktop-learning-workbench/`），存放只读调研、能力核对与设计契约研究；结论须分层标注官方/社区/设计/未知。
   - **`review/`**：按专题 + 日期 + 轮次命名（`YYYY-MM-DD-<专题>-<类别>-r<n>.md`），实现说明与独立审核报告成对出现；REWORK/PASS 演进如实记录。
   - **`decisions.md`**：新决策以追加 ADR 方式登记；旧决策正文不改写，被取代部分在新 ADR 内标注有限 supersede 范围。
   - **`reference/`**：外部官方/社区资料原文存档与对照评估；外部事实须附来源 URL、访问日期与版本限定。
   - **`archive/`**：被取代的历史方案、旧审查稿、作废预案，只作查证；**`superpowers/`**：执行计划任务卡（`plans/`）与设计规格（`specs/`）。
2. **索引同步义务**：新增、移动或重命名文档后，必须同步登记本 README（补链接、分组与一句话简介）；删除文档须同步移除索引条目。每次改文档的 PR 须同时更新本索引。
3. **决策记录纪律**：决策只追加或 supersede，不改旧正文；ADR 状态（已定稿 / Proposed / 已 supersede）在条目头注标明；独立审核通过不等于 owner 批准。
4. **证据分层，不伪造**：代码完成 / 本地单测 / 无头测试 / 真实模型 / APK 构建 / 真机验证分开标注；沙箱结论不顶替真机；官方来源 / 社区实战 / 本工程设计推断 / 未知待探针四类不混写；未证实能力不得写成施工已可用，失败访问不得记成通过。
5. **状态口径**：当前发布/真机状态只认 `handoff.md`；历史计划与流水不得当作当前状态；延后/待拍板/未闭环项必须显式标注，不得写成已完成。
6. **文档与代码边界**：纯文档 PR 不修改产品/探针代码；探针与原始证据落 `work/`（不进运行时产物）；公开报告须脱敏，凭据永不出现在文档、日志、截图与交付包。
