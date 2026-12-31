# 桌面学习工作台 R2 批次 — 独立外部事实 / 引用审核报告（R1）

- **审核日期**：2026-12-31（Asia/Shanghai）
- **审核者身份**：独立事实 / 引用审核者，未参与本轮任何被审文档撰写；只读审核，未写 / 改被审文档，未运行第三方仓库代码，未登录，未读凭据，未做 git 写操作。
- **本报告性质**：事实与引用链审核，不构成 owner 对施工方案的批准；独立审核 ≠ owner 批准。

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

- `docs/decisions.md` ADR-014 ～ ADR-024（含新增 020–024）
- `docs/2026-12-31-desktop-learning-workbench-p0-execution-plan.md`（1912 行，通读；重点 §1.4 / §3.1 / §4.1 / §4.2 / §6.6 / §7.2 / §12.1 / 附录 A）
- `docs/2026-12-31-desktop-learning-workbench-master-plan.md`（935 行，本轮已补审 §1–§19）

### 1.2 方法

- 逐条抽取被审文档中的外部事实断言、URL、版本 / 平台限定、访问日期、未证实口径标注。
- 对重点外部来源重新打开官方 URL / 实际仓库源码抽查（README、LICENSE、guardrails 文档、`src/lib/*.ts`、官方文档页、AMD / vLLM / Tauri / Google 官方页），不轻信撰写摘要；curl / web_fetch 均记录 HTTP 状态。
- 核对本地基线锚点（DB 版本、归档版本、依赖版本、源码行号 / 符号、PR 并入状态）与磁盘现状。
- 分层检查：官方事实 / 社区仓库事实 / 本工程设计推论 / 未知待探针 是否混写；未证实能力是否被写成施工已可用；失败访问是否被当成通过；P0 DTO 是否被冒充外部事实。
- 复用前两轮（fact-review-r1 / r2）已实访且本轮复核未变的结论；本轮对新两份调研（CodePilot、backup-design）、`learning-sync-security-design.md`、新增 ADR-020–024、master plan delta 与 P0 受影响段做了新的抽查。

### 1.3 范围说明

- P0 计划正在按架构 / 可执行性审核返工，本报告基于 **2026-12-31 当前磁盘快照**；MAJ-1 涉及的 P0 §12.1 段需在返工落盘后复核。
- master plan 本轮已完成补审；ADR / 调研 / P0 之间的一致性问题见下节。
- 既有 `p0-executability-review`、`architecture-security-review` 批次覆盖的可执行性 / 安全架构问题不在本报告重复展开。

---

## 2. 实际访问来源与结果（本轮实访）

### 2.1 CodePilot 仓库（op7418/CodePilot，main）

| URL | 状态 | 抽查结果 |
|---|---|---|
| `https://github.com/op7418/CodePilot` | 200 | 仓库存在；README_CN 17+ Provider、SQLite WAL、macOS/Windows/Linux、Electron + Next.js 与调研一致 |
| `https://github.com/op7418/CodePilot/blob/main/LICENSE` | 200 | BUSL-1.1；Licensor `op7418`；©2025-2026；Commercial Purpose 定义（对外收费产品 / 服务、>100 员工组织内部使用）；个人 / 教育 / 非营利 / 评估用途不在 Commercial Purpose；Change Date **2029-03-16**；Change License Apache 2.0；联系方式 `https://x.com/op7418`。与 CP-LIC / CP-F68～F73 一致 |
| `README_CN.md`（raw main） | 200 | 17+ 服务商、订阅 / API Key / 套餐凭据 / 本地模型、并非所有组合通用，与 CP-F1/F2/F3 一致 |
| `docs/guardrails/Runtime.md`（raw main） | 200 | 四条运行时路径（Claude Code / CodePilot / Codex / Antigravity Runtime）；`runtime_pin` 绑定；handoff；`replay_context/in_session`；助理场景排除 env / `codex_account`、固定 `codepilot_runtime`、`AutomaticSessionRouteError('NO_CODEPILOT_PROVIDER')`、不回退；Antigravity 10 条合规边界，与 CP-F4～F9 一致 |
| `src/lib/subagent-orchestration.ts`（raw） | 200 | `workflow_id+task_key`；`depends_on` 字符串数组；`INVALID_DEPENDENCY_SPEC` / `DEPENDENCY_DECLARATION_REQUIRED` / `DEPENDENCY_NOT_FOUND` / `DEPENDENCY_TIMEOUT` / `DEPENDENCY_FAILED`；5s grace / 30min wait / 150ms poll；上游非 completed → `DEPENDENCY_FAILED`；空结果 → `DEPENDENCY_FAILED`；自依赖拒绝；`transitionToExecuting` `RUNTIME_ERROR`。与 CP-F24～F33 一致 |
| `src/lib/db.ts`（raw） | 200 | `subagent_runs` 列（workflow_id / task_key / dependencies_json / dispatch_state / status / logical_run_id / attempt_number / provider_id / requested_model / effective_provider_id / effective_model）；`subagent_run_events`；`DUPLICATE_TASK_KEY` / `SubagentLogicalRunConflictError`；`chat_session_handoffs`（source/target 唯一、payload_source、idempotency_key）；`scheduled_tasks` / `task_run_logs` 存在。与 CP-F22/F30/F51 一致 |
| `src/lib/task-scheduler.ts`（raw） | 200 | `setInterval` 10s；`recoverStaleRunningTasks`；退避 30s→1m→5m→15m；连续 10 次失败禁用；最大 2 并发；manual Run now 绕过并发上限；原子锁 `UPDATE ... last_status != running`，changes=0 判 already_running；`handleMissedTasks`；`CODEPILOT_RECOVERY_SAFE_MODE=1` / `NEXT_PHASE`；cron 4 年无匹配暂停；会话级 Map。与 CP-F57～F67 一致 |
| `src/lib/runtime/handoff-payload.ts`（raw） | 200 | 最近 16 条、18,000 字符上限；`attachments omitted`；"Runtime caches and native thread state were not transferred"。与 CP-F49/F50 一致 |
| `src/lib/subagent-status.ts`（raw） | 200 | running / completed / partial / failed / cancelled / timed_out 枚举，与 CP-F39 一致 |
| `docs/insights/same-runtime-multi-model-subagents.md`（raw） | 200 | depth 1 / 并发 2 为文档口径（源码常量未定位，CP-F37 已如实标注未证实）；权限继承 / full access；logicalRun / attempt 聚合；settling 屏障 / ROUTE_MISMATCH，与 CP-F35/F36/F43/F44/F46/F47 一致 |
| `docs/research/cross-runtime-...2026-07-22.md`（raw） | 200 | Broker 为 Phase 3 规划目标，与 CP-F53 一致 |
| `https://www.codepilot.sh/zh` | 200 | FAQ：个人 / 教育 / 非营利 / 评估免费；对外收费或 >100 员工内部使用需商业授权；模型订阅 / API 费用由服务商收取；并非所有组合通用。与 CP-F74/F3 一致 |

### 2.2 Google / agy / Gemini CLI

| URL | 状态 | 抽查结果 |
|---|---|---|
| `https://www.npmjs.com/package/@google/gemini-cli` | 200 | README：本 CLI 为 Enterprise Code Assist only；免费个人访问与 Google AI Pro / Ultra（Google One）**已于 2026-06-18 迁至 Antigravity CLI**；三 CLI 对比表（agy / gemini-api / gemini）；legacy paid API / Vertex keys 列入本 CLI 接受范围。与 G-F1b / AG-F1 一致 |
| `https://antigravity.google/pricing/` | 200 | Free $0；Pro **$19.99/月**；Ultra 起 **$99.99/月**；Free=Helium/Hydrogen；Pro/Ultra=Neon/Carbon/Helium/Hydrogen/Orchestrator + Claude Sonnet 5.5 / Opus 5.5（thinking，非试用 / 管理员开通 / 配额受限）；Ultra full access third-party partner models；Business 第三方默认关闭。与 AG-F2/F4/F5 一致 |
| `https://antigravity.google/docs/cli/install` | 200 | `modelProvider: "gemini"` + `GEMINI_API_KEY`；不加载 `.env`、`GOOGLE_API_KEY` 被忽略；API key 路径不建会话、`/logout` 无效；keyring（Apple Keychain / Linux Secret Service / Windows Credential Manager）；settings 路径 `~/.gemini/antigravity-cli/settings.json`；安装脚本 / 二进制路径。与 AG-F10/F12/F13 一致 |
| `https://antigravity.google/docs/cli/headless` | 200 | v1.5.7 起未设 `agentMode` 时 `agy -p` 可用处跑 `auto`、否则 `default`；`--mode` / settings 可固定；无法获得审批的工具软拒绝：运行继续、退出 0、stderr 打印工具名与放行方式；`permissions.allow` 规则（`command(git)`、`write_file(src/)` 等）；`--dangerously-skip-permissions` 自动批准全部工具调用（含写文件 / 命令执行）。与 AG-F21 一致 |
| `https://antigravity.google/docs/cli/gcli-migration` | 200 | `agy plugin import gemini`；GEMINI.md / AGENTS.md 沿用；MCP 全局 `~/.gemini/config/mcp_config.json`、工作区 `.agents/mcp_config.json`；全局 skills 与工作区 `.agents/skills/`；MCP remote key `url`/`httpUrl` → `serverUrl`。与 AG-F14 一致 |
| `https://antigravity.google/docs/cli/getting-started` `/install` `/headless` `/reference` `/gcli-migration`、`https://antigravity.google/product/antigravity-cli`、`https://antigravity.google/cli/install.sh`、`https://antigravity.google/schemas/v1/settings.json` | 200 | 可达 |
| Gemini CLI 文档：authentication / configuration / deployment / cli/ / cli/headless / cli/commands / cli/checkpointing | 200 | 手动存档（`~/.gemini/tmp/<project_hash>/`）与自动 checkpointing（影子 Git `~/.gemini/history/<project_hash>`、`/restore`、`general.checkpointing.enabled` 默认 false）两套机制分列，与 G-F8 / M1 闭环结论一致 |
| `https://developers.googleblog.com/an-important-update-transitioning-gemini-cli-to-antigravity-cli/` | 503 / site not supported | 不可达；runtime-capabilities.md §11.2 已如实登记，迁移日期 / 范围改以 npm README 为准，未用二手转述 |
| `https://google-gemini.github.io/gemini-cli/docs/llms.txt` | 404 | 已在 §11.2 如实登记，未使用 |

### 2.3 AMD / 395 / ROCm

| URL | 状态 | 抽查结果 |
|---|---|---|
| `https://www.amd.com/en/products/processors/laptop/ryzen/ai-300-series/amd-ryzen-ai-max-plus-395.html` | 200 | Ryzen AI Max+ 395，Strix Halo；16× Zen5 / 32 线程；256-bit LPDDR5x，最大 128GB；Radeon 8060S 40 cores @2900MHz；OS：Windows 11 64-Bit / RHEL x86 / Ubuntu x86。产品页未列 gfx1151（调研已如实注明）。与 A-F1 一致 |
| `https://rocm.docs.amd.com/en/docs-7.14.1/reference/gpu-specs.html` | 200 | Ryzen AI Max+ 395 / Radeon 8060S / RDNA3.5 / **gfx1151** / **40 CU** / Dynamic + carveout。与 A-F2 一致 |
| `https://rocm.docs.amd.com/projects/radeon-ryzen/en/latest/` | 200 | ROCm 7.2.1 引入 Ryzen APU（AI Max 300、部分 AI 400/300）支持，框架 PyTorch；Established Features（Radeon Linux）列 vLLM Full、llama.cpp；调研未把该清单外推到 APU 行，分层正确。与 A-F3 一致 |
| `https://rocm.docs.amd.com/en/latest/compatibility/compatibility-matrix.html?fam=ryzen&gfx=gfx1151` | 200 | APU 行：8060S / gfx1151 / Strix Halo；Ubuntu 26.04.1 / 24.04.5、Windows 11 25H2；AI 生态表含 vLLM 0.32 / Python 3.14（PyTorch 2.14.0）。调研已注明生态表未逐设备拆到 395 APU、vLLM 0.32 是否覆盖待探针，口径保留。与 A-F4 一致 |
| `https://rocm.docs.amd.com/projects/radeon-ryzen/en/latest/docs/install/installrad/wsl/howto_wsl.html` | 200 | ROCDXG：Adrenalin 26.2.2 + ROCm 7.2.1，Strix / Strix Halo 首个生产级 WSL 支持。与 A-F5 一致 |
| `https://github.com/kyuz0/amd-strix-halo-vllm-toolboxes`（README / LICENSE 线索） | 200 | Ubuntu 24.04、Docker/Podman/Toolbx、ROCm 10.0 + latest vLLM、TP=2 Ethernet/RDMA-RoCE、单机、业余业余时间、AITER/FP8 Triton 补丁、当前镜像无基准、面向多用户吞吐 vs 并发=1；stargazerCount 557（页面内嵌 JSON 实测）。与 C-F1 一致；fork / issue 计数未能从 HTML 复核（JS 渲染），列为低风险未核项 |
| `https://github.com/LucRoot/Strix-Halo-Linux-VLLm-ROCm_72`（README） | 200 | vLLM 0.22.1rc1.dev322+rocm722；Ubuntu 26.04 + ROCm 7.2.2 + Python 3.14；gfx1151 nightly torch；无稳定 wheel；FP8 慢 / 无原生 FP8；enforce-eager V1；llama.cpp batch-1 让位理由；PolyForm Noncommercial 1.0.0。与 C-F2 一致 |
| `https://www.bogdanvarlamov.com/blog/local-llms-strix-halo/` | 200 | 2026-02-07；llama.cpp 分 Vulkan / HIP 包；命令 `-p 4096 -n 512 -b 512 -ub 512 -t 16 -ngl 99 -sm row --flash-attn 1`；Qwen3-4B Q8_0 3.98 GiB、gpt-oss-20b MXFP4 11.27、120b MXFP4 59.02；prompt 432.83/852.58、439.06/1233.31、142.01/469.66；gen 41.24/44.57、65.35/68.45、35.53/40.07；Vulkan 快 2–3×；Ollama 20b 全 GPU 38.69 t/s、120b 81% GPU/19% CPU 17.04。与 C-F3 一致 |

### 2.4 vLLM / 其他官方来源

| URL | 状态 | 抽查结果 |
|---|---|---|
| `https://docs.vllm.ai/`、`/en/latest/getting_started/quickstart/`、`/installation/gpu/`、`/installation/cpu/`、`/deployment/docker/`、`/serving/online_serving/openai_compatible_server/`、`/usage/security/`、`/configuration/conserving_memory/`、`/models/supported_models/` | 200 | Linux + Python 3.11–3.14；不原生 Windows；NVIDIA CC≥7.5；AMD ROCm 6.3+；Apple Metal；CPU FP32/FP16/BF16/NEON、avx512f 推荐、avx2 受限、0.17.0 起 x86 预编译 wheel、Zen4/Genoa+、LD_PRELOAD Intel OpenMP、`VLLM_TARGET_DEVICE=cpu`；镜像 `vllm/vllm-openai`；`--gpus all` / `HF_TOKEN`；单进程单模型；`--api-key`/`VLLM_API_KEY`；非 root UID 2000/GID 0；CPU 镜像 `-cpu` 后缀。与 V-F1～V-F10/V-F13 一致 |
| `https://docs.vllm.ai/en/stable/examples/offline_inference/basic.html` | **404** | 引用链断裂，详见 MAJ-2 |
| `https://docs.vllm.ai/en/v0.11.0/examples/offline_inference/basic.html` | 200 | 版本镜像可达；脚本 basic/classify/embed/score/chat/generate；basic.py 默认 `facebook/opt-125m`，chat/generate 默认 `meta-llama/Llama-3.2-1B-Instruct`；GGUF；`--cpu-offload-gb` 虚拟扩容 GPU 显存且依赖快速 CPU-GPU 互联；采样 `max_tokens/temperature/top_p/top_k`。V-F11 事实经此镜像复核成立 |
| `https://github.com/vllm-project/vllm/blob/main/docs/getting_started/quickstart.md` | 200 | main 分支离线示例路径已迁 `examples/basic/offline_inference/basic.py`（旧 `examples/offline_inference/basic` 为旧布局） |
| DSH `https://github.com/deepseek-ai/deepseek-harness`、raw `package.json`、`packages/util/official-bundles/README.zh.md`、`/guide/providers`、`/guide/python-sdk`、`/guide/session-control` | 200 | master `0.4.1-alpha.1`；Node engines `^24.22.3 || >=26.13.1`；随附 profiles `web/headless/acp/sdk/sdk-preset/sdk-minimal/cua-mcp`，`tui` 非随附；凭据 `$DSH_HOME/.credentials.yaml` 默认 `~/.dsh`。与 D-F 系列一致 |
| dsh-go `https://github.com/itsharex/dsh-go` + raw README | 200 | 4MB 原生窗口壳；共享 `~/.dsh`；macOS arm/amd dmg + Windows amd64 zip；校验和在 nobu121 Releases + CNB；MIT；无 Linux 构建。与 G1-F1/F3 一致 |
| learn-everything `https://github.com/lilialla/learn-everything` + raw README / adapters / methods | 200 | alpha / MIT / Python stdlib 零依赖；FSRS-6 行为验证非逐位一致；`tracks/` 唯一事实源；Obsidian 兼容可选、不依赖插件。与 L-F1～F4 一致 |
| Tauri v2：`/security/capabilities/`、`/permissions/`、`/scope/`、`/plugin/shell/`、`/develop/sidecar/`、`/plugin/file-system/`、`/plugin/localhost/`、`/plugin/`、`/start/prerequisites/` | 200 | capabilities 与 permissions 清单；deny 优先；FS serde scope 类型；shell 桌面全功能 / 移动仅 open；sidecar externalBin triple 命名；FS 防遍历；localhost 插件有风险；官方清单无 PTY 插件。与 T-F 系列一致 |
| WSL `/`、Docker WSL、OpenSSH overview、`man.openbsd.org/ssh` | 200 | WSL2 / docker-desktop 独立发行版 / VMM 无 socket；SSH 主机核验口径，与 W-F / SSH-F 一致 |
| Codex `developers.openai.com/codex/auth` `/config-advanced` `/config-basic` `/hooks` `/mcp` | 200（web_fetch）/ 部分 403 | `codex exec --profile deep-review` 官方示例佐证 exec 子命令存在；flags / 退出码 / 输出契约未证实，文档保持待探针。`/codex/exec` `/non-interactive` `/features` `/subagents` 本轮仍 403 / crawl failed，未取得正文 |

### 2.5 本地基线锚点（磁盘核对）

- `DB_VERSION=12`：`web/src/services/chat/db.ts:13` ✅
- `EXPORT_FORMAT_VERSION=5` / `MIN_EXPORT_FORMAT_VERSION=3`：`web/src/services/chat/history/format.ts:12,15` ✅
- DOMPurify 3.5.2（`web/package.json`）✅；react 18.3.1 / zustand 4.4.7 / idb 8.0.3 / sql.js 1.17.0 / fflate 0.8.3 / typescript 7.0.2 / @babel/parser 8.1.9 ✅
- TD-030 / TD-031 / TD-032 / TD-033 在 `docs/tech-debt.md` 存在 ✅
- 基线提交 `4800fdd`（PR #5–#10 并入）；PR #4 `b71129d`、PR #10 `690c8e3` 已并入 `main`；当前 HEAD `16a5036c`（PR #11）✅
- 源码锚点符号核对：`providers/index.ts:23 activeProvider`、`:30 streamActiveMessage`、`:48 verifyActiveCredential`；`services/api/types.ts:175 CreateMessageRequest`、`:213 MessageStreamEvent`；`storage/ports.ts:9 KvPort`、`:22 SessionPort`；`learning/ports/cardPort.ts:220 CardPort`；`learning/services/cardService.ts:115 ConfirmedDraft`、`:234 CardService`、`:245 createDraftCards`、`:247 confirmCandidate`；`cardEvidence.ts:34 collectWebSources`；`services/chat/svgPipeline.ts:101 createSvgPipeline`；`svgSanitize.ts:75/101`；`learning/services/visualRegistry.ts:26 register`；`settings.ts:47 KEYS`。行号 / 符号一致，仅相对路径 imprecise（见 MIN-4）。

---

## 3. Finding 清单

### 3.1 Major

#### MAJ-1　P0 §12.1 trace 矩阵 ADR 编号未回填，与 decisions.md 定稿主题错位

- **文件 / 行号**：
  - `docs/2026-12-31-desktop-learning-workbench-p0-execution-plan.md`
    - :1864 `NODE-01` → `ADR-023、ADR-021`
    - :1865 `AUTO-01` → `ADR-024、ADR-021`
    - :1866 `BAK-01` → `ADR-024`
    - :1874 `ORCH-01` → `ADR-021、ADR-020`
    - :1873 `VLLM-01` → `ADR-019`（缺 ADR-024）
    - :1872 `LOCAL-01` → `ADR-019`（缺 ADR-023）
- **对照（decisions.md 定稿）**：
  - ADR-021 = 单份滚动物理备份 + 不可撤销安全替身（:636–653）
  - ADR-023 = Windows 主前台 + 395 执行节点 + Mac 预留（:723–731）
  - ADR-024 = vLLM A/B/C 分层实验路径（:762–766）
  - ADR-020 = 角色路由 + 编排 DAG（:605–616）
- **错误 / 风险**：§12.1 仍沿用旧草稿编号（021=编排 DAG / 节点租约、024=备份），与 decisions.md 定稿主题相反；同文件 §4.2（:201–205）已按定稿对齐，§12.1 未回填。施工级 trace 矩阵错挂 ADR 会误导后续门禁 / 责任回溯，且与 §4.2 自相矛盾。
- **建议返工**：§12.1 按 §4.2 + decisions.md 回填：
  - `NODE-01` → ADR-023
  - `AUTO-01` → ADR-021、ADR-020
  - `BAK-01` → ADR-021
  - `ORCH-01` → ADR-020
  - `VLLM-01` → ADR-019、ADR-024
  - `LOCAL-01` → ADR-019、ADR-023
- **证据**：`docs/decisions.md:605-616, 636-653, 723-731, 762-766`；P0 `:201-205, 1864-1874`。

#### MAJ-2　vLLM offline basic 示例引用链断裂，且访问状态被误记为成功

- **文件 / 行号**：
  - `docs/research/desktop-learning-workbench/desktop-vllm-capabilities.md`
    - :99 V-F11 来源 URL `https://docs.vllm.ai/en/stable/examples/offline_inference/basic.html`
    - :237 来源表 #17 同 URL
    - :260 备注「离线推理示例路径 `/en/stable/examples/offline_inference/basic.html` 访问成功；示例源码在 vLLM 仓库 `examples/offline_inference/basic`（main 分支），未克隆」
- **实测**：
  - stable 页当前 **404**（`/en/stable/examples/offline_inference/basic.html`、`/en/latest/examples/offline_inference/basic.html`、目录 `/examples/offline_inference/` 均 404）。
  - 可达版本镜像：`https://docs.vllm.ai/en/v0.11.0/examples/offline_inference/basic.html`（200）；main 分支 quickstart 已迁源码路径 `examples/basic/offline_inference/basic.py`。
  - V-F11 事实（脚本名 / 默认模型 / GGUF / `--cpu-offload-gb` / 采样参数）经 v0.11.0 镜像与 main quickstart.md 复核成立，**事实本身不成立为错**；错在引用 URL 失效、`:260` 把 404 路径记成「访问成功」、源码路径描述 stale。
- **错误 / 风险**：违反「失败访问不得当成通过」纪律；后续作者按 stable 锚点复核会拿到 404，引用链无法支撑 V-F11 结论。
- **建议返工**：
  1. 引用改为可达来源：v0.11.0 镜像页或 main 分支 `docs/getting_started/quickstart.md`（离线批次推理段）+ 源码 `examples/basic/offline_inference/`；
  2. :260 如实标注 stable 路径 404、事实经版本镜像 / 仓库 quickstart 复核；
  3. 更正源码路径为 main 现布局。
- **证据**：`https://docs.vllm.ai/en/stable/examples/offline_inference/basic.html`（404）；`https://docs.vllm.ai/en/v0.11.0/examples/offline_inference/basic.html`（200）；`https://github.com/vllm-project/vllm/blob/main/docs/getting_started/quickstart.md`。

### 3.2 Minor

#### MIN-1　runtime-capabilities.md §10 对 ADR / 命名现状的陈述过时，AdapterId 闭集漂移

- **文件 / 行号**：`docs/research/desktop-learning-workbench/runtime-capabilities.md`
  - :511「截至本次核对（2026-12-31），`docs/decisions.md` 最新条目为 **ADR-019**；**ADR-020 尚未落稿**；P0 执行计划 / 主计划中未出现『RoleRoute』命名」
  - :530「现有 AdapterId 闭集（`adapter_claude_code` / `adapter_codex` / `adapter_gemini` / `adapter_dsh`）」
- **对照**：decisions.md 已落稿 ADR-020～024；P0 `:456/:486/:1264` 与 master §8 已使用 `RoleRoute`，AdapterId 闭集含 `adapter_agy`（`adapter_claude_code / adapter_codex / adapter_gemini / adapter_agy / adapter_dsh`）。
- **风险**：调研备忘停留在早期状态，读者会误判 ADR-020 尚未存在、agy 未进 Adapter 枚举。
- **建议返工**：把 :511 更新为当前 ADR 状态；:530 闭集补 `adapter_agy`，或注明该闭集以 P0 契约为准。
- **证据**：`docs/decisions.md:605-766`；P0 `:456, 486, 1264`。

#### MIN-2　P0 本地模型 8 GiB 上限被挂到 ADR-023 结论 5，引用链不支撑

- **文件 / 行号**：`docs/2026-12-31-desktop-learning-workbench-p0-execution-plan.md` :1447（另见 :1443、:1811、:1918）
  - 「本地陪练模型权重上限 8 GiB（LOCAL-01，ADR-023 结论 5）」
- **对照**：decisions.md ADR-023 结论 5（:731）仅写「本地陪练模型默认关闭（`disabled`），显式开启后才后台下载、校验（哈希 / 清单）并展示进度，未开启不阻塞主链路」，**未给 8 GiB 数值**。8 GiB 为本工程 P0 设计值，不是 ADR 结论。
- **建议返工**：改为「P0 设计默认值（LOCAL-01，FT-I14）」，不挂 ADR-023 结论 5；若需 ADR 背书，应在 ADR-023 结论中补登该数值。
- **证据**：`docs/decisions.md:731`；P0 `:1447, 1811`。

#### MIN-3　master plan §14.2 NODE-01 行多挂 ADR-021

- **文件 / 行号**：`docs/2026-12-31-desktop-learning-workbench-master-plan.md:803`
  - `NODE-01` → `ADR-023、ADR-021`
- **对照**：ADR-021 为备份 / 不可撤销替身；节点配对 / 租约 / 孤儿回收归 ADR-023。
- **建议返工**：改为 `ADR-023`。
- **证据**：`docs/decisions.md:636-653, 723-731`；对照 P0 §4.2 `:204`。

#### MIN-4　master plan §3.2 内部锚点相对路径 imprecise（行号 / 符号本身正确）

- **文件 / 行号**：`docs/2026-12-31-desktop-learning-workbench-master-plan.md`
  - :98 `api/types.ts:175 / :213` → 实际 `web/src/services/api/types.ts`
  - :103 `svgPipeline.ts:101` → 实际 `web/src/services/chat/svgPipeline.ts`
  - :103 `visualRegistry.ts:26` → 实际 `web/src/learning/services/visualRegistry.ts`
- **风险**：按相对路径会找不到文件；行号与符号经磁盘核对一致，定位不受阻。
- **建议返工**：补全相对路径到 `services/` / `services/chat/` / `learning/services/`。
- **证据**：本地基线核对（§2.5）。

### 3.3 Non-blocking Low（不阻断，明示登记）

- **LOW-1　Codex 非交互契约未证实**：`developers.openai.com/codex/exec`、`/non-interactive`、`/features`、`/codex/subagents` 本轮仍 403 / crawl failed；P0 `:1467` 与 runtime O-F 系列保持「exec 存在性有 config-advanced 示例佐证、flags / 退出码 / 输出契约待探针」口径，未见把未证实项写成已可用。
- **LOW-2　DSH 快照口径**：线上 master `0.4.1-alpha.1` 与本地快照 v0.3.0-rc.4 协议 / 事件 / 凭据差异未探针；D-F7 / D-F16 / D-F18 已标快照口径，保持待探针。
- **LOW-3　CodePilot 未定位项如实标注**：CP-F37（depth 1 / 并发 2 源码常量未定位）、CP-F55（broker 实现未定位到）文档已标未证实；§10.2 上游参考（OpenAI Agents SDK / Claude sub-agents / xAI x-search / craft-agents-oss / codex app-server / opencode）本轮未重开原文，文档已标注。
- **LOW-4　失败来源已如实登记**：googleblog 迁移公告（503 / site not supported）、gemini-cli `llms.txt`（404）在 runtime-capabilities.md §11.2 登记，未用二手转述替代。
- **LOW-5　agy 官方事实复核一致**：AG-F10 / F12 / F13 / F14 / F21 经官方页复核一致；定价 AG-F2 / F4 / F5 未夸大（Pro / Ultra 额度与 partner 清单以官方页为准的注释保留）。
- **LOW-6　P0 §3.1 package.json 口径正确**：已显式声明本轮文档阶段不改 `web/package.json`，新脚本仅登记 PR1 实施项；附录 A 基线依赖 / 脚本与磁盘现状一致。
- **LOW-7　社区路线分层正确**：395 gfx1151 上 vLLM 依赖社区工具箱 / 源码补丁、许可证多为非商用；llama.cpp / 社区 fork 数字未被写成 GPU 多并发证据；CPU / WSL2 仅标轻量验证；vLLM 鉴权前缀、单进程单模型、非 root 口径未外推。
- **LOW-8　P0 DTO 分层正确**：§5 实体 / DTO / 错误码均标为本工程契约设计，未冒充外部事实；外部事实集中在 §7.2 且按「官方 / 社区 / 设计 / 待探针」分列。

---

## 4. 三层口径与待验证项总体检查

- **官方 / 社区 / 设计 / 未知分层**：六份调研与 ADR / P0 / master 主体保持分层；未发现把社区仓库结论写成官方兼容承诺，未发现把沙箱 / 文档核对写成真机 / 真实模型 / GPU 通过。
- **未证实能力**：Codex 契约、DSH 快照差异、多账号隔离 seam、agy ACP / conversations 边界、395 wheel / 依赖摩擦、远程 Linux GPU 链路、E2EE 密钥分发、真机 WebView / 后台冻结均进待探针清单，未被施工口径依赖。
- **ADR 状态**：ADR-014～024 在 decisions.md 均为 Proposed / 待批准；P0 / master 未写成已实施。
- **凭据 / 安全**：凭据不下发、诊断脱敏、零自动重试 / 自动换通道等纪律在调研与 ADR 中一致；未发现新链路读取聊天 BYOK 的设计断言。

## 5. 待复核事项（P0 返工落盘后）

1. P0 §12.1 trace 矩阵按 MAJ-1 回填后，复核 :1864–1874 与 §4.2、decisions.md 编号一致。
2. desktop-vllm-capabilities.md MAJ-2 引用 URL / 访问状态 / 源码路径修正后，复核 V-F11 来源可达。
3. MIN-1～MIN-4 为编辑级一致性修订，随本轮返工一并处理。

> 本报告基于 2026-12-31 当前磁盘快照；P0 返工完成前，上述 Major 项关闭后需复审，再出最终事实审核结论。独立审核不等于 owner 批准。

VERDICT: REWORK
