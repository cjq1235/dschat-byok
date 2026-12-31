# 桌面学习工作台 R2 批次 — 独立外部事实 / 引用复审报告（fact-review-r3，delta）

- **审核日期**：2026-12-31（Asia/Shanghai）
- **审核者身份**：独立事实 / 引用复审者，未参与本轮返工撰写；只读复核，未写 / 改任何被审文档，未运行第三方仓库代码，未登录，未读凭据，未做 git 写操作。
- **本报告性质**：事实与引用链 delta 复核，不构成 owner 对施工方案的批准；**独立审核 ≠ owner 批准**。
- **前置报告**：R1 `...-r2-fact-review-r1.md`（REWORK，MAJ-1/2、MIN-1～4、LOW-1～8）；R2 `...-r2-fact-review-r2.md`（PASS，MAJ-1/2、MIN-1～4 闭环，MIN-5 待对齐）。

## 1. 复核范围与方法

### 1.1 本轮 delta 范围

1. **MIN-5 闭环核销**：R2 登记的 master plan 7 处 vLLM「候选优先方向」旧措辞是否已按 ADR-024 最新口径（A→B→C、远程归 C 层可选）修复；残留命中是否仅限历史 / 否定语境。
2. **P0 §12.1 ADR 编号回归抽查**：P0 另有 trace / `dependsOnMs` 返工进行中（与外部事实无关），顺带核对 §12.1 正向矩阵 ADR 挂载未回退到 R1 错位状态。
3. **新错扫描**：P0 新增行（2041 → 2047）与 master 改动段是否引入新的外部能力断言、越界表述或引用链断裂。

### 1.2 被审文档（当前磁盘快照）

- `docs/2026-12-31-desktop-learning-workbench-p0-execution-plan.md`（2047 行）
- `docs/2026-12-31-desktop-learning-workbench-master-plan.md`（935 行）
- `docs/decisions.md`（799 行，ADR-014 ～ ADR-024，均 Proposed）
- 六份调研文档沿 R1 / R2 已核结论，本轮 delta 不重开未变来源。

### 1.3 方法

- 直接复核当前磁盘文本与行号；R1 / R2 已实访的外部 URL（vLLM 版本镜像 / quickstart / 源码、agy / Gemini CLI、AMD 395 / ROCm、Tauri、DSH / dsh-go / learn-everything、CodePilot LICENSE、WSL / Docker / SSH）证据复用前轮结论，本轮未变来源不重复打开。
- 分层检查：官方 / 社区 / 设计 / 未知是否混写；未证实能力是否被写成已可用；失败访问是否被记成通过；设计优先级措辞是否与定稿 ADR 一致。

## 2. 本轮复核结果

### 2.1 MIN-5 闭环核销 —— **已闭环**

R2 登记的 master plan 7 处旧「候选优先方向 / 候选优先路径」措辞，本轮逐处复核（当前 :34 / :67 / :406 / :764 / :786 / :842 / :864）：

| R2 位置 | 当前口径 | 判定 |
|---|---|---|
| :34（G8） | 现行主路径 A 本机机制 → B 395 主执行节点 → C 可选临时云 GPU；「远程 Linux GPU 归 C 层可选主机形态，**不再整体作为候选优先方向**」（否定语境） | ✅ |
| :67（C9） | 现行主路径 A→B→C；远程 Linux GPU 归 C 层可选主机形态；目标机兼容 GPU 另案验证 | ✅ |
| :406（vLLM 端点段） | A 本机机制 / B 395 压测 / C 可选临时云 GPU 分层，远程 Linux GPU 归 C 层可选主机形态，引 ADR-024 | ✅ |
| :764（C6） | 按 A→B→C 分层验证：B 395 压测、C 可选临时云 GPU（含远程 Linux GPU 主机形态） | ✅ |
| :786（P4 行） | C 可选临时云 NVIDIA GPU（含远程 Linux GPU 主机形态）；ADR-019 标注「历史回指」 | ✅ |
| :842（待验清单 13 项） | C 层可选临时云 NVIDIA GPU（含远程 Linux GPU 主机形态）；SSH / 容器 / 端点核验列入 C 层探针 | ✅ |
| :864（ADR-019 行） | 标注「历史路径：远程 Linux GPU」「历史回指，由 ADR-024 归 C 层可选实现」；旧标签仅出现在历史叙述「原为候选优先方向，现仅作 C 层可选主机形态」 | ✅ |

- **残留命中**：全文 `候选优先` 仅 2 处（:34 否定语境、:864 历史语境），均为允许保留的语境，无现行优先方向断言。
- **decisions.md 侧**：ADR-024（:762 / :767 / :769 / :783 / :792）维持 A→B→C、远程归 C 可选、不再作整体候选优先方向；ADR-019（:552 头部 note）已声明历史正文保留不改、整体口径以 024 为准，正文 :560 / :573 旧标签属有意存档，不另作返工要求（与 R2 结论一致）。
- **结论**：MIN-5 跨文档措辞不一致已消除；master 与 ADR-024 定稿口径一致。

### 2.2 P0 §12.1 ADR 编号回归抽查 —— **未回退**

P0 §12.1 正向矩阵当前挂载（:1943–1962）与 R2 复核结果一致，未见回退：

| 需求 ID | 当前挂载 | 定稿主题 | 判定 |
|---|---|---|---|
| NODE-01 | ADR-023 | 023 = Windows 主前台 + 395 节点 + Mac 预留 | ✅ |
| AUTO-01 | ADR-021、ADR-020 | 021 备份替身；020 角色路由 + DAG | ✅ |
| BAK-01 | ADR-021 | 021 备份 / 替身 | ✅ |
| ROLE-01 | ADR-020、ADR-016 | 020 路由 / 016 画像仲裁 | ✅ |
| ORCH-01 | ADR-020 | 020 DAG / 角色路由 | ✅ |
| VLLM-01 | ADR-019、ADR-024 | 019 历史远程路径；024 A/B/C 分层 | ✅ |
| LOCAL-01 | ADR-019、ADR-023 | 019 历史远程路径 + 023 本机 / 节点拓扑 | ✅ |
| GOOG-01 | ADR-015、ADR-020 | 015 凭据隔离；020 路由 | ✅ |
| ARCH-01 | ADR-014、ADR-023 | 014 壳 / Runtime 边界；023 拓扑 | ✅ |

- P0 §4.2（:198–206）ADR-019～024 主题与 §12.1 一致；`dependsOnMs` 等新增 DTO / 超时字段（:472 / :494 / :859 / :1311 / :1776）为本工程契约设计，未冒充外部事实。
- P0 新增段未引入新外部 URL；出现的 `dschat.local` / `example.com` / JSON Schema draft 等均为本地占位 / 示例，不构成外部能力断言。

### 2.3 新错扫描

- **越界表述**：P0 / master 未见「已实测 / 真机通过 / 保证兼容 / 生产可用」类把待探针项写成已验证的断言；既有「实测通过」表述均为门禁条件（同步链路若立项、真机探针），非既成事实。
- **三层口径**：官方 / 社区 / 设计 / 未知分层保持；社区 vLLM 工具箱、llama.cpp 个案数字未冒充 GPU 多并发证据；CPU / WSL2 仅标开发联调 / 轻量验证；vLLM 单进程单模型、鉴权局限、非 root 口径未外推到 APU。
- **未证实能力**：Codex 非交互契约、DSH 快照差异、agy 多账号隔离 seam、395 wheel / 依赖摩擦、远程 Linux GPU 链路、E2EE 密钥分发、真机 WebView / 后台冻结仍在待探针清单，未被 P0 施工口径依赖。
- **基线锚点**：DB v12（`web/src/services/chat/db.ts:13`）、归档 v5（`web/src/services/chat/history/format.ts:12,15`）与磁盘现状一致（沿 R1 / R2 复核）。

## 3. Finding 核销总表

| Finding | 级别 | R1 状态 | R2 状态 | 本轮（R3） | 残留 |
|---|---|---|---|---|---|
| MAJ-1 | Major | P0 §12.1 ADR 错位 | Closed | 维持 Closed；回归抽查未回退 | 无 |
| MAJ-2 | Major | vLLM 引用链断裂 + 状态误记 | Closed | 维持 Closed | 无 |
| MIN-1 | Minor | runtime ADR / RoleRoute / AdapterId 过时 | Closed | 维持 Closed | 无 |
| MIN-2 | Minor | 8 GiB 误挂 ADR-023 结论 5 | Closed | 维持 Closed | 无 |
| MIN-3 | Minor | master NODE-01 多挂 ADR-021 | Closed | 维持 Closed | 无 |
| MIN-4 | Minor | master 锚点相对路径 imprecise | Closed | 维持 Closed | 无 |
| MIN-5 | Minor | ADR-024 远程 GPU 优先级措辞跨文档对齐 | Open（待对齐） | **Closed** | 无 |

## 4. 非阻断 Low 项（沿用 R1 / R2 登记，不阻断结论）

- **LOW-1** Codex 非交互契约（`/codex/exec`、`/non-interactive`、`/features`、`/subagents`）403 / crawl failed，文档保持待探针口径。
- **LOW-2** DSH 线上 master 与本地快照 v0.3.0-rc.4 协议 / 事件 / 凭据差异未探针，保持快照口径。
- **LOW-3** CodePilot CP-F37（depth / 并发常量）、CP-F55（broker 实现）未定位项如实标注；§10.2 上游参考未重开原文。
- **LOW-4** googleblog 公告 503、gemini-cli `llms.txt` 404 已如实登记，未用二手转述替代。
- **LOW-5** agy 定价 / 模型清单未夸大，Pro / Ultra 额度与 partner 清单以官方页为准的注释保留。
- **LOW-6** P0 §3.1 package.json 口径：文档阶段不改 `web/package.json`，新脚本仅登记 PR1 实施项。
- **LOW-7** 社区路线分层正确：395 gfx1151 vLLM 依赖社区补丁 / 非商用许可；llama.cpp / 社区 fork 数字未写成 GPU 多并发证据。
- **LOW-8** P0 DTO 分层正确：契约实体 / 错误码标为本工程设计，外部事实集中 §7.2 并按四层分列。

## 5. 残留问题与说明

- 本轮 delta 未发现新的 Blocker / Major；R1 全部 Major、R1/R2 全部 Minor 已闭环，无需要返工的事实 / 引用错误。
- Low 项均为待探针或来源不可达类；后续 P0 真机 / 探针阶段按 P0 §11 待验清单逐项闭环。
- P0 的 trace / `dependsOnMs` 属可执行性 / 契约设计返工，归既有 executability 批次；本事实复审只确认其未引入外部事实错误，不替代其可执行性结论。
- 可执行性、安全架构、真机验收类问题归既有 executability / architecture-security 批次；本事实复审不替代其结论，也不替代 owner 批准。

> 本报告基于 2026-12-31 当前磁盘快照；独立审核不等于 owner 批准。

VERDICT: PASS
