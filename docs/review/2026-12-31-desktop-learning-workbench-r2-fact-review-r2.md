# 桌面学习工作台 R2 批次 — 独立外部事实 / 引用复审报告（fact-review-r2）

- **审核日期**：2026-12-31（Asia/Shanghai）
- **审核者身份**：独立事实 / 引用复审者，未参与本轮返工撰写；只读复核，未写 / 改任何被审文档，未运行第三方仓库代码，未登录，未读凭据，未做 git 写操作。
- **本报告性质**：事实与引用链复核，不构成 owner 对施工方案的批准；**独立审核 ≠ owner 批准**。
- **复审依据**：R1 报告 `docs/review/2026-12-31-desktop-learning-workbench-r2-fact-review-r1.md`（VERDICT: REWORK，MAJ-1/2、MIN-1～4、LOW-1～8）。

## 1. 审核范围与方法

### 1.1 被审文档（当前磁盘快照）

调研（`docs/research/desktop-learning-workbench/`）：

1. `repo-baseline.md`
2. `runtime-capabilities.md`
3. `desktop-vllm-capabilities.md`
4. `learning-sync-security-design.md`
5. `codepilot-orchestration-node-benchmark.md`
6. `autonomous-execution-backup-design.md`

决策与计划：

- `docs/decisions.md`（799 行，ADR-014 ～ ADR-024，均 Proposed）
- `docs/2026-12-31-desktop-learning-workbench-p0-execution-plan.md`（2041 行；重点 §1.4 / §3.1 / §4.1 / §4.2 / §6.6 / §7.2 / §11.4 / §12.1 / 附录 A）
- `docs/2026-12-31-desktop-learning-workbench-master-plan.md`（935 行；重点 §3.2 / §8 / §14.2 / §16）

### 1.2 方法

- 逐条核销 R1 的 MAJ-1/2 与 MIN-1～4：先定位 R1 指出的当前磁盘行号，比对返工后文本与 decisions.md 定稿主题。
- 对 MAJ-2 涉及的新旧 URL 本轮重新打开并记录 HTTP 状态；对 R1 已实访、本轮未变的来源（agy / Gemini CLI / AMD 395 / ROCm / Tauri / DSH / dsh-go / learn-everything / WSL / Docker / SSH）复用 R1 证据，仅对本轮重点复查项重开。
- 交叉抽查：ADR 标题与 P0 / master trace 矩阵映射一致；本地基线锚点（DB v12、归档 v5、依赖版本、源码行号 / 符号）与磁盘现状核对；扫描是否存在把未证实能力写成已可用、把失败访问记成通过、把社区 / 设计结论冒充官方事实的新错。
- 既有 `p0-executability-review`、`architecture-security-review` 批次覆盖的可执行性 / 安全架构问题不在本报告重复展开；P0 处于架构 / 可执行性返工背景中，本报告只做事实 / 引用层判定。

### 1.3 范围说明

- master plan 在本轮 R2 已完成外部事实 / 引用补审；本报告为 R1 finding 的闭环核销与新错抽查。
- 本轮未发现需要重开总计划 delta 的新增外部事实问题。

## 2. 本轮实际访问来源与结果（重开）

| URL | 状态 | 抽查结果 |
|---|---|---|
| `https://docs.vllm.ai/en/stable/examples/offline_inference/basic.html` | **404** | MAJ-2 旧路径，本轮仍 404，与文档 §7.3 登记一致 |
| `https://docs.vllm.ai/en/latest/examples/offline_inference/basic.html` | **404** | 同上，本轮仍 404 |
| `https://docs.vllm.ai/en/v0.11.0/examples/offline_inference/basic.html` | 200 | 版本镜像可达；V-F11 事实（脚本名 / 默认模型 / GGUF / `--cpu-offload-gb` / 采样参数）经此镜像复核 |
| `https://github.com/vllm-project/vllm/blob/main/docs/getting_started/quickstart.md` | 200 | main 分支离线示例段可达 |
| `https://raw.githubusercontent.com/vllm-project/vllm/main/examples/basic/offline_inference/basic.py` | 200 | main 现布局源码路径成立；`basic.py:19` 默认 `LLM(model="facebook/opt-125m")`，与 V-F11 一致 |
| `https://docs.vllm.ai/en/latest/getting_started/quickstart/`、`/installation/gpu/`、`/installation/cpu/`（stable）、`/deployment/docker/`、`/serving/online_serving/openai_compatible_server/`、`/usage/security/`、`/configuration/conserving_memory/`、`/models/supported_models/` | 200 | CPU / GPU / Docker / 鉴权 / 内存口径页面可达，与 V-F 系列一致 |
| `https://github.com/op7418/CodePilot/blob/main/LICENSE`（raw） | 200 | BUSL-1.1；Licensor `op7418`；©2025-2026；Change Date **2029-03-16**；Change License **Apache 2.0**，与 CP-F68～F73 一致 |
| `https://code.claude.com/docs/en/hooks`、`/setup`、`/authentication`；`https://docs.anthropic.com/en/docs/claude-code/hooks`、`/setup` | 200 | Claude hooks / 认证 / 平台页可达；`CLAUDE_CONFIG_DIR` 隔离与 keyless 不能跨目录隔离的 caveat 在 runtime §1.5 已如实分列 |
| `https://antigravity.google/docs/cli/gcli-migration`、`/getting-started`、`/headless`、`/install`、`/reference`、`/pricing/`、`/schemas/v1/settings.json` | 200 | agy 文档 / 定价 / settings 可达；定价 Free $0 / Pro $19.99 / Ultra from $99.99 与 AG-F2/F4/F5 一致，未夸大 |
| `https://google-gemini.github.io/gemini-cli/docs/cli/checkpointing.html` | 200 | 手动存档（`/chat save/resume/...`，`~/.gemini/tmp/<project_hash>/`）与自动 checkpointing（影子 Git `~/.gemini/history/<project_hash>`、`general.checkpointing.enabled` 默认 false、`/restore`）两套机制分列，与 G-F8 / G-F8b 一致 |
| `https://developers.openai.com/codex/exec`、`/non-interactive`、`/features` | 403 | 站点反爬拦截；runtime O-FAIL / 2.6 已如实登记为未取得正文，未把未证实契约写成已可用 |
| `https://developers.openai.com/codex/config-advanced` | 403（curl） | R1 经 web_fetch 可取正文；文档口径为「`codex exec` 子命令存在性由该页 Profiles 示例佐证；非交互 flags / 退出码 / 输出契约待探针」，登记方式与实际可达性一致 |
| `https://docs.vllm.ai/en/stable/getting_started/installation/cpu/` | 200 | CPU 后端页 stable 可达；与 V-F3 CPU 定位一致 |
| ROCm 规格 `https://rocm.docs.amd.com/en/docs-7.14.1/reference/gpu-specs.html` | 200 | gfx1151 / 40 CU / 8060S 条目与 A-F2 一致；AMD 产品页经 UA 重试 200（首连 000 为网络 / UA 瞬时，文档未记为不可达） |
| 社区仓库 `kyuz0/amd-strix-halo-vllm-toolboxes`、`LucRoot/Strix-Halo-Linux-VLLm-ROCm_72`、`bogdanvarlamov.com` 博客 | 200 | 社区个案与非商用许可证口径保留，未被写成 GPU 多并发 / vLLM 服务证据 |

### 2.1 本地基线锚点（磁盘复核，本轮重核）

- `DB_VERSION = 12`：`web/src/services/chat/db.ts:13` ✅
- `EXPORT_FORMAT_VERSION = 5` / `MIN_EXPORT_FORMAT_VERSION = 3`：`web/src/services/chat/history/format.ts:12,15` ✅
- 锚点文件存在性：`web/src/services/api/types.ts`、`web/src/services/chat/svgPipeline.ts:101`、`web/src/learning/services/visualRegistry.ts:26`、`web/src/learning/services/svgSanitize.ts:75/101`（`securitySvgGuard` / `structuralSvgGuard`）、`web/src/learning/services/cardEligibility.ts` ✅

## 3. R1 Finding 核销表

### 3.1 Major

#### MAJ-1　P0 §12.1 trace 矩阵 ADR 编号错位 —— **已闭环**

- **R1 问题**：P0 §12.1 沿用旧草稿编号，NODE-01 / AUTO-01 / BAK-01 / ORCH-01 / VLLM-01 / LOCAL-01 的 ADR 挂载与 decisions.md 定稿主题相反，且与同文件 §4.2 自相矛盾。
- **当前磁盘位置与复核证据**（P0 §12.1，行 1943–1955）：

| 需求 ID | 当前挂载 | 定稿主题（decisions.md） | 判定 |
|---|---|---|---|
| NODE-01 | ADR-023（:1945） | ADR-023 = Windows 主前台 + 395 节点 + Mac 预留（:719） | ✅ |
| AUTO-01 | ADR-021、ADR-020（:1946） | 021 = 滚动物理备份 + 不可撤销替身（:640）；020 = 角色路由 + 编排 DAG（:596） | ✅ |
| BAK-01 | ADR-021（:1947） | ADR-021 备份 / 替身 | ✅ |
| ORCH-01 | ADR-020（:1953） | ADR-020 DAG / 角色路由 | ✅ |
| VLLM-01 | ADR-019、ADR-024（:1952） | 019 = 历史远程 Linux GPU 路径（被 024 分层承接，:550）；024 = vLLM A/B/C 分层，A→B→C、远程归 C 可选（:757） | ✅ |
| LOCAL-01 | ADR-019、ADR-023（:1951） | 019 历史远程路径 + 023 本机 / 节点拓扑 | ✅ |

- 交叉一致：P0 §4.2（:201–205）ADR-020～024 主题与上表一致；master §14.2（:803–815）同口径。
- **结论**：编号回填到位，无残留错位；R1 建议返工项全部落实。

#### MAJ-2　vLLM offline basic 引用链断裂 + 访问状态误记 —— **已闭环**

- **R1 问题**：`desktop-vllm-capabilities.md` :99 / :237 / :260 引用 stable/latest 同名 404 页，并把 404 路径记成「访问成功」，源码路径 stale。
- **当前磁盘位置与复核证据**：
  - :99 V-F11 来源改引 v0.11.0 版本镜像 `https://docs.vllm.ai/en/v0.11.0/examples/offline_inference/basic.html`，辅引 main quickstart 与 main 现布局源码 `examples/basic/offline_inference/basic.py`；
  - :237 来源表 #17 同步换 v0.11.0 镜像，#17b 补 main quickstart；
  - :261 §7.3 如实记录 stable / latest 同名页本轮 404（目录 `/examples/offline_inference/` 亦 404），未记为访问成功；绕行到 v0.11.0 镜像（200）与 main quickstart（200），源码布局更正为 `examples/basic/offline_inference/basic.py`。
- **本轮 URL 实测**：stable / latest 404；v0.11.0 镜像 200；quickstart.md 200；`basic.py` 200 且默认 `facebook/opt-125m`。
- **结论**：引用链可达、访问状态登记真实、源码路径已更正；R1 三项返工建议全部落实。

### 3.2 Minor

#### MIN-1　runtime §10 ADR / RoleRoute / AdapterId 闭集过时 —— **已闭环**

- **R1 问题**：runtime :511 称最新 ADR-019、ADR-020 未落稿、未见 RoleRoute；:530 AdapterId 闭集缺 `adapter_agy`。
- **当前复核**（runtime §10，:511 块 / :530）：
  - :511 已更新为「`docs/decisions.md` 已落稿 ADR-014～024，均 Proposed；ADR-020《学习轨道 DAG 与官方 Runtime 角色路由》已落稿；P0 §5.10.3 与主计划 §8 已使用 `RoleRoute`」；
  - :530 闭集补入 `adapter_agy`：`adapter_claude_code / adapter_codex / adapter_gemini / adapter_agy / adapter_dsh`，`dsh-go` 不在枚举内。
- **交叉一致**：P0 §5.10.3（:1100 / :1129）确有 `RoleRoute`；master :808 ROLE-01 行一致；decisions.md ADR-020 结论 4 = 角色预设、结论 5 = 备胎链（:605–616），与 runtime §10.2 引用一致。
- **结论**：状态陈述与闭集均已对齐当前定稿。

#### MIN-2　P0 8 GiB 上限误挂 ADR-023 结论 5 —— **已闭环**

- **R1 问题**：P0 把本地模型权重 8 GiB 写成「ADR-023 结论 5」，但 ADR-023 结论 5 仅写默认关闭 / 下载校验进度，未给 8 GiB 数值。
- **当前复核**：
  - P0 :1450 / :1454 / :1816 / :1818 / :1925 均改为「8 GiB 为 **P0 设计默认值**上限（LOCAL-01，FT-I14）」，来源标注 backup 调研 §9 / §14；
  - backup-design §9:459、§14:567、:584、:484 确有 8 GiB 默认上限登记；
  - decisions.md ADR-023 结论 5（:731）仍只写默认关闭 / 校验进度 / 进度可见，**未出现 8 GiB 数值**，未被误挂。
- **结论**：数值来源链已改为工程设计值，不再冒充 ADR 结论。

#### MIN-3　master §14.2 NODE-01 多挂 ADR-021 —— **已闭环**

- **R1 问题**：master :803 NODE-01 → ADR-023、ADR-021；ADR-021 属备份 / 替身，节点配对 / 租约 / 孤儿回收归 ADR-023。
- **当前复核**：master :803 NODE-01 → **ADR-023**（单挂）；其余 AUTO-01 / BAK-01 / ORCH-01 / VLLM-01 / LOCAL-01 映射与 P0 §12.1、decisions.md 一致。
- **结论**：多挂已摘除。

#### MIN-4　master §3.2 内部锚点相对路径 imprecise —— **已闭环**

- **R1 问题**：:98 / :103 锚点只写文件名，按相对路径找不到文件；行号与符号本身正确。
- **当前复核**（master :96–103）：
  - `services/api/types.ts:175`（`CreateMessageRequest`）、`:213`（`MessageStreamEvent`）；
  - `services/chat/svgPipeline.ts:101`；
  - `learning/services/visualRegistry.ts:26`；
  - 磁盘文件全部存在，`svgSanitize.ts:75/101` 符号 `securitySvgGuard` / `structuralSvgGuard` 一致。
- **结论**：路径前缀已补全，定位不再受阻。

#### MIN-5　ADR-024 远程 GPU 优先级措辞跨文档对齐（本轮补核，Minor 待对齐）

- **背景**：架构复审 Low 指出 ADR-024 残留「远程 Linux GPU 为候选优先方向」旧优先级措辞；ADR 作者按 A→B→C、远程归 C 可选返工。
- **decisions.md 最新复核（2026-12-31 10:56 快照）**：
  - ADR-024 背景（:762）、结论 3（:767）、结论 5（现标题「路径分层与 ADR-019 关系」，:769）、复评条件 C（:783）、「与旧 ADR 的关系」（:791）已统一为：现行主路径 **A 本机机制 → B 395 主执行节点压测 → C 可选临时云 GPU**；ADR-019 记录的远程 Linux GPU 路径保留为历史存档、归 C 层可选实现之一，**不再作为整体候选优先方向**；证据达标前任一远程路径不宣称闭环。✅
  - ADR-019（:550）头部 R2 修订说明已声明「019 历史正文保留不改」、远程路径归 024 的 C 层可选实现；结论 1（:561）与理由（:571）正文旧「候选优先方向」标签属有意保留的历史存档，由头部 note 覆盖，不另作返工要求。
- **残留不一致（master plan 尚未对齐 ADR-024 最新口径）**，下列 7 处仍写旧「候选优先方向 / 候选优先路径」：
  - `docs/2026-12-31-desktop-learning-workbench-master-plan.md:34`（G8）、`:67`（C9）、`:406`（vLLM 端点段）、`:764`（C6）、`:786`（P4 行）、`:842`（待验清单第 13 项）、`:864`（ADR-019 行）。
- **已对齐侧**：P0（:59 / :112 / :186 / :1459 / :1924 / :2001）与 `desktop-vllm-capabilities.md`（:14 / :108 / :112 / :176 / :207）已写为「远程 Linux GPU 属 C 层 / 旧 ADR 路径之一，非唯一优先」，与 ADR-024 一致。
- **性质判定**：本项为设计优先级措辞的跨文档一致性问题，**不是外部事实错误**（远程 Linux GPU 链路的官方 / 社区证据口径未变）；P0 无 vLLM 工作项（VLLM-01 无 P0 用例，见 §12.1），不阻断当前 P0 事实口径。
- **建议返工**：master plan 上述 7 处按 ADR-024 最新口径改为「C 层可选 / 旧 ADR-019 路径之一，非整体候选优先方向」；ADR-019 正文旧标签为有意保留的历史存档，头部 note 已声明承接关系（可选补内联指针）。对齐前不得按旧「候选优先方向」排序 P4 探针。

### 3.3 闭环汇总

| Finding | 级别 | R1 状态 | 本轮状态 | 残留 |
|---|---|---|---|---|
| MAJ-1 | Major | P0 §12.1 ADR 错位 | **Closed** | 无 |
| MAJ-2 | Major | vLLM 引用链断裂 + 状态误记 | **Closed** | 无 |
| MIN-1 | Minor | runtime ADR / RoleRoute / AdapterId 过时 | **Closed** | 无 |
| MIN-2 | Minor | 8 GiB 误挂 ADR-023 结论 5 | **Closed** | 无 |
| MIN-3 | Minor | master NODE-01 多挂 ADR-021 | **Closed** | 无 |
| MIN-4 | Minor | master 锚点相对路径 imprecise | **Closed** | 无 |
| MIN-5 | Minor | ADR-024 远程 GPU 优先级措辞跨文档对齐 | **Open（待对齐，非阻断）** | master 7 处旧措辞；ADR-019 正文旧标签为历史存档、头部 note 已覆盖 |

## 4. 本轮新错抽查

- **越界表述扫描**：P0（2041 行）、master（935 行）、六份调研中未见「已实测 / 真机通过 / 保证兼容 / 生产可用」类把待探针项写成已验证的断言；出现的「实测通过」均为门禁条件（如同步链路 C5「若立项」、多账号隔离探针），非既成事实声明。
- **三层口径**：官方事实 / 社区仓库事实 / 本工程设计推论 / 未知待探针保持分层；社区 vLLM 工具箱、llama.cpp 个案数字未冒充 GPU 多并发证据；CPU / WSL2 仅标轻量开发联调口径；vLLM 单进程单模型、`--api-key` 前缀鉴权、非 root 口径未外推到 APU。
- **未证实能力登记**：Codex 非交互契约、DSH 线上 master 与本地快照 v0.3.0-rc.4 差异、agy 多账号隔离 seam、395 wheel / 依赖摩擦、远程 Linux GPU 链路、E2EE 密钥分发、真机 WebView / 后台冻结均在待探针清单，未被 P0 施工口径依赖。
- **ADR 状态**：ADR-014～024 均为 Proposed / 待批准；P0 / master 未写成已实施。
- **凭据 / 安全**：Runtime 不读聊天 BYOK Key / 额外头 / 端点、凭据不下发、诊断脱敏、零自动重试 / 自动换通道等纪律在调研与 ADR 中一致；未发现新链路读取聊天 BYOK 的设计断言。
- **E2EE / 同步**：`learning-sync-security-design.md` §14.5 / :737 明确本轮未新增外部事实引用，密钥机制待立项前以官方一手依据补来源表，未把未核实密码学机制写成可用结论。
- **基线锚点**：DB v12 / 归档 v5 / DOMPurify 3.5.2 等与磁盘现状一致；repo-baseline 引用的源码行号 / 符号经磁盘核对一致。
- **ADR-024 优先级措辞补核**：decisions.md ADR-024 已按 A→B→C、远程 Linux GPU 归 C 层可选返工到位（背景 / 结论 3 / 结论 5 / 旧 ADR 关系 / 复评条件 C 一致）；master plan 7 处旧「候选优先方向」措辞滞后于定稿，登记为 MIN-5（Minor，待对齐），详见 §3.2。未发现把远程链路官方 / 社区证据夸大为本工程已验证能力的表述。

## 5. 非阻断 Low 项（沿用 R1 登记，不阻断结论）

- **LOW-1　Codex 非交互契约未证实**：`/codex/exec`、`/non-interactive`、`/features`、`/subagents` 本轮仍 403 / crawl failed；文档保持「exec 存在性由 config-advanced 示例佐证、flags / 退出码 / 输出契约待探针」口径，未写成已可用。
- **LOW-2　DSH 快照口径**：线上 master `0.4.1-alpha.1` 与本地快照 v0.3.0-rc.4 的协议 / 事件 / 凭据差异未探针；D-F7 / D-F16 / D-F18 已标快照口径，保持待探针。
- **LOW-3　CodePilot 未定位项如实标注**：CP-F37（depth 1 / 并发 2 源码常量未定位）、CP-F55（broker 实现未定位到）已标未证实；§10.2 上游参考（OpenAI Agents SDK / Claude sub-agents / xAI x-search / craft-agents-oss / codex app-server / opencode）本轮未重开原文，文档已标注。
- **LOW-4　失败来源如实登记**：googleblog 迁移公告（503 / site not supported）、gemini-cli `llms.txt`（404）在 runtime §11.2 登记，未用二手转述替代。
- **LOW-5　agy 事实复核一致**：AG-F10 / F12 / F13 / F14 / F21 与定价 AG-F2 / F4 / F5 未夸大；Pro / Ultra 额度与 partner 清单以官方页为准的注释保留。
- **LOW-6　P0 §3.1 package.json 口径正确**：本轮文档阶段不改 `web/package.json`，新脚本仅登记为 PR1 实施项；附录 A 基线依赖 / 脚本与磁盘现状一致。
- **LOW-7　社区路线分层正确**：395 gfx1151 上 vLLM 依赖社区工具箱 / 源码补丁、许可证多为非商用；llama.cpp / 社区 fork 数字未写成 GPU 多并发证据；CPU / WSL2 仅标轻量验证。
- **LOW-8　P0 DTO 分层正确**：§5 实体 / DTO / 错误码均标为本工程契约设计，未冒充外部事实；外部事实集中在 §7.2 且按「官方 / 社区 / 设计 / 待探针」分列。

## 6. 残留问题与说明

- 本轮未发现新的 Blocker / Major；R1 的 MAJ-1/2、MIN-1～4 全部闭环。
- **MIN-5（Minor，待对齐，非阻断）**：master plan 7 处与 ADR-024 定稿不一致的旧「候选优先方向」措辞按 §3.2 建议返工；ADR-019 正文旧标签为有意保留的历史存档，头部 note 已覆盖。属设计优先级跨文档一致性对齐，不构成外部事实错误。对齐前不得按旧标签排序 P4 探针。
- Low 项均为待探针或来源不可达类，不影响当前设计预案的事实口径；后续 P0 真机 / 探针阶段须按 §11 待验清单逐项闭环。
- 可执行性、安全架构、真机验收类问题归既有 executability / architecture-security 批次；本事实复审不替代其结论，也不替代 owner 批准。

> 本报告基于 2026-12-31 当前磁盘快照；独立审核不等于 owner 批准。

VERDICT: PASS
