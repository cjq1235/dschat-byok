# 桌面学习工作台 · 外部事实 / 引用链独立审核报告（R1）

> 审核角色：独立事实/引用审核者，未参与被审文档编制，未参与实现。
> 审核日期：2026-12-31（Asia/Shanghai，UTC+8）。
> 审核性质：只读审核。本次未修改任何被审文档、未写产品/探针代码、未登录任何系统、未读取或打印任何凭据、未运行第三方仓库代码、未做任何 git 写操作（add/commit/push/PR/合并）。
> **本报告为独立事实审核结论，不等于 owner 批准；所有 ADR/计划在 owner 审阅放行前仍为 Proposed。**

## 1. 审核范围与方法

### 1.1 被审文件

- `docs/research/desktop-learning-workbench/runtime-capabilities.md`（Claude Code / Codex CLI / Gemini CLI / DSH / dsh-go / learn-everything 基线事实）
- `docs/research/desktop-learning-workbench/desktop-vllm-capabilities.md`（Tauri 2 / WSL·Docker·OpenSSH / vLLM 基线事实）
- `docs/research/desktop-learning-workbench/repo-baseline.md`（仓库基线、路径锚点、既有契约）
- `docs/2026-12-31-desktop-learning-workbench-master-plan.md` §3–§4、§15
- `docs/2026-12-31-desktop-learning-workbench-p0-execution-plan.md` §7
- `docs/decisions.md` ADR-014 至 ADR-019 中所有外部事实

### 1.2 方法

1. 先读仓库 `AGENTS.md` 约束，再逐条打开被审文档提取外部事实声明、URL、版本/平台限定与「待验证」标注。
2. 对关键外部声明**重新打开官方 URL / 实际仓库抽查**（web_fetch 与 curl 直连交叉；反爬 403 页面以 web_fetch 正文为准并记录直连失败），不采信作者自述。
3. 本地锚点逐一 grep / sed 核对行号、符号、版本号（DB v12、归档 v5、端口、能力位、模型预设、apkg/SVG 锚点、基线提交与 PR 合并状态、TD 编号）。
4. 核查：最终 URL 是否可达、访问日期、版本/平台限定是否标注、官方事实与设计推论/未知是否混写、失败访问是否被当成通过、引用章节是否真实存在。
5. 判定口径：存在会误导实施的事实错误、无来源外部能力断言、或引用链无法支撑关键结论 → REWORK；仅不影响实施的编辑建议 → PASS 并列非阻断项。

## 2. 实际访问来源与结果（抽查覆盖）

| # | 来源类别 | URL | 访问结果 | 核对要点 |
|---|---|---|---|---|
| 1 | Claude 认证 | https://code.claude.com/docs/en/authentication | 200 | 凭据落盘位置/0600/Windows ACL、CLAUDE_CONFIG_DIR、keyless caveat、setup-token、优先级顺序、订阅计划类型 |
| 2 | Claude Headless | https://code.claude.com/docs/en/headless | 200 | -p/bare/permission-prompts、--json-schema、SIGTERM 143、10 分钟后台等待与 env、system/api_retry、会话恢复 |
| 3 | Claude CLI Reference | https://code.claude.com/docs/en/cli-reference | 200 | -c/--continue、-r/--resume、--session-id、MCP flags |
| 4 | Claude Hooks | https://code.claude.com/docs/en/hooks | 200 | 事件清单（子集）、处理器类型 |
| 5 | Claude Setup | https://code.claude.com/docs/en/setup | 200 | 平台矩阵、内存下限 |
| 6 | Codex Auth | https://developers.openai.com/codex/auth | web_fetch 200；curl 403（反爬，已记录） | OAuth/API key、auth.json plaintext/keyring、CODEX_HOME、device code beta、1455、CLI/IDE 共享登录 |
| 7 | Codex Advanced Config | https://developers.openai.com/codex/config-advanced | 200 | profiles/CODEX_HOME/hooks/MCP/OTel/state files；含 `codex exec` 官方示例（见 L1） |
| 8 | Codex Hooks / MCP | https://developers.openai.com/codex/hooks ；https://developers.openai.com/codex/mcp | 200 | command-only 处理器、事件；STDIO/Streamable HTTP、Bearer/OAuth、`codex mcp login` |
| 9 | Codex 失败页 | https://developers.openai.com/codex/non-interactive ；/codex/exec ；/codex/features | curl 403、web_fetch crawl failed（已复现并如实记录） | 非交互正文未取得，转入未证实清单 |
| 10 | Gemini 认证 | https://google-gemini.github.io/gemini-cli/docs/get-started/authentication.html | 200 | 三凭据、headless 无缓存必须环境变量、.env 不合并 |
| 11 | Gemini 配置 | https://google-gemini.github.io/gemini-cli/docs/get-started/configuration.html | 200 | `general.checkpointing.enabled` 默认 false；配置分层；MCP 配置 |
| 12 | Gemini 命令 | https://google-gemini.github.io/gemini-cli/docs/cli/commands.html | 200 | `/chat save/resume/list/delete/share` 手动存档位置 `~/.gemini/tmp/<project_hash>/`（见 M1） |
| 13 | Gemini Headless | https://google-gemini.github.io/gemini-cli/docs/cli/headless.html | 200 | -p/stdin、text/json 信封 response/stats/error |
| 14 | DSH 仓库 README / package.json | https://github.com/deepseek-ai/deepseek-harness ；raw `README.md`、`package.json` | 200（curl） | Developer preview/MIT/Cordis、0.4.1-alpha.1、Node engines、npx web 3080/--no-open |
| 15 | DSH 文档站 | https://deepseek-harness.github.io/deepseek-harness/guide/python-sdk ；/guide/providers ；/guide/session-control | 200 | Python 3.10+/平台矩阵、SDK 隔离 home、providers 四协议、credentials.yaml、日志 8MiB、session_send_message 仅 web |
| 16 | DSH 配置/模板 | raw `packages/util/official-bundles/README.zh.md`；raw `apps/cli/README.zh.md`；raw `docs/cli-help.md` | 200（curl） | PROFILE_TEMPLATES 清单（见 M2）；headless flags；入口模式 |
| 17 | dsh-go 仓库 | https://github.com/itsharex/dsh-go ；raw README.md | 200 | fork 自 nobu121、4MB、共享 ~/.dsh、发布平台、checksum/CNB、单实例、MIT |
| 18 | learn-everything 仓库 | https://github.com/lilialla/learn-everything ；raw README/LICENSE/methods | 200 | alpha/MIT/stdlib、FSRS-6 口径、tracks/ 事实源、Obsidian 兼容、方法清单、隐私/摄入 |
| 19 | Tauri 能力/权限/范围 | https://v2.tauri.app/security/capabilities/ ；/permissions/ ；/scope/ | capabilities 200；permissions/scope 本轮未逐页展开（见 L6） | 合并边界、platforms、remote 默认关闭、invoke_handler 默认全窗、deny 优先 |
| 20 | Tauri Shell/Sidecar/FS/插件/localhost/前提 | https://v2.tauri.app/plugin/shell/ ；/develop/sidecar/ ；/plugin/file-system/ ；/plugin/ ；/plugin/localhost/ ；/start/prerequisites/ | 200 | 平台矩阵、权限表、externalBin/triple/sidecar:true、防遍历、官方清单无 PTY、localhost 风险、WebView2/webkit2gtk |
| 21 | vLLM 安装/部署/安全 | https://docs.vllm.ai/ ；/getting_started/quickstart/ ；/installation/gpu/ ；/installation/cpu/ ；/deployment/docker/ ；/serving/online_serving/openai_compatible_server/ ；/usage/security/ | 200 | OS/Python、无原生 Windows、CC7.5/ROCm6.3、CPU 后端、镜像/单模型/鉴权局限/非 root/短名/安全建议/200+ 架构 |
| 22 | WSL / Docker / OpenSSH | https://learn.microsoft.com/en-us/windows/wsl/ ；https://docs.docker.com/desktop/features/wsl/ ；https://learn.microsoft.com/en-us/windows-server/administration/openssh/openssh_overview ；https://man.openbsd.org/ssh | 200 | WSL 定位、docker-desktop 隔离发行版/VMM 无 socket/挂载限制、OpenSSH 2018 内置、ssh -p/-i/known_hosts/StrictHostKeyChecking |
| 23 | 本地仓库锚点 | 本地 `web/src/`、`docs/`、git 历史 | 只读核对 | DB v12、归档 v5/min v3、端口与符号行号、能力位、模型预设、DOMPurify 3.5.2、基线 4800fdd、PR #4–#10 并入 origin/main、TD-030–033、ADR 引用章节存在 |

## 3. Findings

### 3.1 Blocker

无。未发现「无来源外部能力断言」「关键结论所依证据链断裂」或会直接导致错误选型的阻断性事实错误。

### 3.2 High

无。

### 3.3 Medium

#### M1. Gemini `/chat resume`（手动会话存档）与自动 checkpointing 功能被混写

- **文件 / 位置**：
  - `runtime-capabilities.md` §3.3 G-F8，L173
  - `docs/2026-12-31-desktop-learning-workbench-p0-execution-plan.md` §7.2 L917（镜像同一表述）
  - `docs/2026-12-31-desktop-learning-workbench-master-plan.md` §15.1 对应 Gemini 行（"检查点功能默认关闭；无头按 ID 续接未文档化"）
- **错误 / 风险**：官方命令文档中，`/chat save|resume|list|delete|share` 是**手动会话状态存档**，落盘 `~/.gemini/tmp/<project_hash>/`（Windows `%USERPROFILE%\.gemini\tmp\<project_hash>\`），命令页明确这些是 "manually saving and resuming" 的 checkpoint；而 `general.checkpointing.enabled` 控制的是另一套**自动文件快照**机制（shadow git 仓库、`/restore` 回滚文件变更）。报告在同一行写成 "交互态 `/chat resume <tag>` 按保存的检查点恢复；…检查点功能由 `general.checkpointing.enabled` 控制（默认 false）"，暗示手动 resume 受该开关门控。后续实施若据此把手动续接挂到 checkpointing 开关下，或误判手动存档的独立性与存储位置，会产生接法偏差。
- **建议修复**：在 G-F8 拆成两条独立事实：
  1. `/chat save/resume/list/delete/share`：手动会话状态存档，位置 `~/.gemini/tmp/<project_hash>/`，不依赖 `general.checkpointing.enabled`；
  2. 自动 checkpointing（`general.checkpointing.enabled`，默认 false）：文件变更快照 + `/restore` 回滚；headless 按 session ID 续接仍维持「未证实」口径。
- **证据 URL**：
  - https://google-gemini.github.io/gemini-cli/docs/cli/commands.html （`/chat save/resume/list` 与 "Checkpoint Location"、`~/.gemini/tmp/<project_hash>/`）
  - https://google-gemini.github.io/gemini-cli/docs/get-started/configuration.html （`general.checkpointing.enabled (boolean): Enable session checkpointing for recovery. Default: false`）

#### M2. DSH 随附 profile 清单不准：列入未随附的 `tui`，漏列 `sdk-preset`

- **文件 / 位置**：
  - `runtime-capabilities.md` §4.2 D-F5，L224
  - `runtime-capabilities.md` §8.1 汇总，L373（去掉了 "以官方 bundles 为准" 的对冲）
  - `docs/2026-12-31-desktop-learning-workbench-p0-execution-plan.md` §7.2 L918（镜像清单）
- **错误 / 风险**：官方 `PROFILE_TEMPLATES` 清单为 `web / headless / acp / sdk / sdk-preset / sdk-minimal / cua-mcp`。`tui` 不在随附 profile 模板内（`apps/cli/README.zh.md` 示例对 tui 标注 "assuming the tui profile is installed"，即可选安装而非随附）。D-F5 虽有 "等（以官方 bundles 为准）" 对冲，但 §8.1 汇总与 P0 表去掉了对冲措辞。P0 探针若按现清单枚举 `tui` 会找不到 shipped profile；同时漏列 `sdk-preset`、`cua-mcp`。
- **建议修复**：按官方模板清单更正为 `web / headless / acp / sdk / sdk-preset / sdk-minimal / cua-mcp`；`tui` 标注为非随附 / 可选安装；保留 "以官方 bundles 为准" 的对冲到 §8.1 与 P0 表。
- **证据 URL**：
  - https://raw.githubusercontent.com/deepseek-ai/deepseek-harness/master/packages/util/official-bundles/README.zh.md （`PROFILE_TEMPLATES`）
  - https://raw.githubusercontent.com/deepseek-ai/deepseek-harness/master/apps/cli/README.zh.md （入口模式示例；tui 为假设已安装）

### 3.4 Low（非阻断编辑 / 口径修正项）

#### L1. Codex `codex exec` 存在性在已可达官方页面已有佐证，报告仍整体标 "未证实"

- **文件 / 位置**：`runtime-capabilities.md` §2.1 O-FAIL L101；§2.6 L137。
- **事实**：`/codex/exec`、`/codex/non-interactive`、`/codex/features` 正文确不可达（curl 403、web_fetch crawl failed，本轮已复现）；但已可达的 O-S2 `config-advanced` 官方示例含 `codex exec --profile deep-review "review this change"`，佐证 `codex exec` 子命令存在；其非交互 flag、退出码、输出契约仍未取得正文。报告方向偏保守（未过度断言），不构成无来源能力断言，但 "未证实" 表述不完整。
- **建议**：注明 exec 二进制已由 config-advanced 官方示例佐证存在，仅其非交互参数/退出/输出契约未证实。
- **证据 URL**：https://developers.openai.com/codex/config-advanced

#### L2. Claude Hooks 事件清单 `PostCompact` 重复出现（编辑笔误）

- **文件 / 位置**：`runtime-capabilities.md` §1.4 C-F16，L64。
- **建议**：去重；该清单已注明 "以官方 hooks 页清单为准"，不影响结论。
- **证据 URL**：https://code.claude.com/docs/en/hooks

#### L3. repo-baseline 干净工作区声明为快照口径，复核时点已不成立

- **文件 / 位置**：`repo-baseline.md` 基线头注 L4（"工作区除未跟踪目录 `web/.github/` 外无改动"）。
- **事实**：复核时点 `docs/decisions.md` 已修改，且新增计划 / 调研 / 本评审文档；`master-plan.md` §3.1 L78 已自注 "后续新增计划 / ADR 后本描述可能过时"。建议在 repo-baseline 头注补一句快照时点与复核时点差异说明，避免后续读者把干净树当成当前状态。
- **证据 URL**：本地 `git status --porcelain`（只读核对）。

#### L4. P0 表 DSH 凭据路径写为 `~/.dsh/.credentials.yaml`，与调研口径 `$DSH_HOME/.credentials.yaml` 不一致

- **文件 / 位置**：`docs/2026-12-31-desktop-learning-workbench-p0-execution-plan.md` §7.2 L918；对照 `runtime-capabilities.md` D-F6 L230。
- **事实**：默认 `DSH_HOME` 为 `~/.dsh`，默认值下两者一致；但调研口径保留了隔离 seam 语义（`$DSH_HOME` 可改目录）。建议统一写 `$DSH_HOME/.credentials.yaml`（默认 `~/.dsh`）。
- **证据 URL**：https://deepseek-harness.github.io/deepseek-harness/guide/providers

#### L5. C-F1 "免费 Claude.ai 计划不含 Claude Code" 未在官方页取得逐字表述

- **文件 / 位置**：`runtime-capabilities.md` §1.2 C-F1，L39。
- **事实**：authentication 页列出的可用类型为 Pro/Max/Ultra/Team/Enterprise、Console、Bedrock、Vertex、Foundry、apps gateway；未逐字写明 "免费档排除"。建议弱化为 "免费 Claude.ai 档未列入官方支持类型"，避免把未逐字证实的表述写成事实。
- **证据 URL**：https://code.claude.com/docs/en/authentication

#### L6. 残留覆盖说明：Tauri Permissions / Scope 页本轮未逐页打开

- **文件 / 位置**：`desktop-vllm-capabilities.md` T-F4、T-F5、T-F15。
- **事实**：deny 优先、权限标识符形式由 shell / FS 页面片段间接佐证；建议下轮补开 permissions.html、scope.html 逐条复核。
- **证据 URL**：https://v2.tauri.app/security/permissions/ ；https://v2.tauri.app/security/scope/

#### L7. C-F14 中 `system/init`、`system/plugin_install` 事件字段本轮仅部分核实

- **文件 / 位置**：`runtime-capabilities.md` §1.4 C-F14，L62。
- **事实**：`system/api_retry`（含 attempt/max_retries/retry_delay_ms/error 类别）已证实；`system/init` 的模型/工具/MCP/插件/capabilities 数组、`system/plugin_install` 字段未逐字段核对。建议下轮按 headless "Read session metadata" 段补核。
- **证据 URL**：https://code.claude.com/docs/en/headless

## 4. 已核实通过的关键事实（抽查无异议）

- **Claude Code**：凭据落盘位置与 0600 / Windows 目录继承 ACL；`CLAUDE_CONFIG_DIR` 隔离 seam 与 Console keyless 不被目录隔离的 caveat；setup-token 一年期 / 不落盘 / bare 不读；多凭据优先级顺序；`-p`、bare mode、`--permission-prompts none` v2.1.259+、`--json-schema`、SIGTERM 退出 143、后台 10 分钟等待与 `CLAUDE_CODE_PRINT_BG_WAIT_CEILING_MS`；会话恢复 flags；MCP 传输类型与 `--strict-mcp-config`；hooks 事件子集；平台矩阵（macOS 13.0+、Windows 10 1809+、Ubuntu 20.04+、Debian 10+、Alpine 3.19+、4GB+）。
- **Codex CLI**：OAuth / API key 双登录；`auth.json` plaintext / keyring / auto 与 `CODEX_HOME`；device code beta 与 1455 端口转发；`forced_login_method` / 自定义 provider；CLI 与 IDE 共享登录；profile 文件行为（0.134.0+）；hooks command-only 与配置位置；MCP STDIO / Streamable HTTP、Bearer / OAuth `codex mcp login`；OTel 事件、transcript 与 `history.jsonl`。
- **Gemini CLI**：Google OAuth / API key / Vertex 三凭据；headless 无缓存必须走环境变量；`.env` 不合并；`-p` / stdin；text / json 信封 `response / stats / error`；MCP 配置与同名工具消歧；配置分层。
- **DSH**：Developer preview / MIT / everything-is-a-plugin / Cordis；线上 `0.4.1-alpha.1` 与 Node engines；`npx @deepseek-ai/dsh web` 默认 127.0.0.1:3080 与 `--no-open`；Python SDK 3.10+ 与平台矩阵；内置第三方 Provider 与四种自定义协议；`$DSH_HOME/.credentials.yaml` 只写凭据；SDK 隔离 home、不静默读 `~/.dsh`；会话日志默认上传（8 MiB）可关闭；`session_send_message` 仅 web profile；headless flags；快照口径的 PKCE / `x-dsh-auth-token` / `platformOrigin` 默认值（文档已标注快照 v0.3.0-rc.4、待线上探针复核）。
- **dsh-go**：fork 自 nobu121/dsh-go；4 MB 原生窗口；共享 `~/.dsh`；macOS arm64/amd64 `.dmg` + Windows amd64 `.zip`；校验和在 GitHub Releases 与 CNB；单实例；客户端与运行时分别更新；MIT；无 Linux 桌面构建。
- **learn-everything（lilialla）**：alpha / MIT / Python stdlib 零依赖；FSRS-6 行为验证、非逐位数值一致；`tracks/` 唯一事实源、`registry.json` 可重建缓存；Obsidian 卡片格式兼容但插件可选；方法 / 模式清单；I-we-you-do、Feynman、project-retro 扫描、`session-check --strict`；隐私「数据非指令」与摄入适配器；`.obsidian/`、`.claudian/` gitignore。
- **Tauri 2**：capability 合并边界、`platforms` 限定、remote 默认关闭、Linux/Android iframe 不可区分、`invoke_handler` 默认对全窗可用；shell 桌面全功能 / 移动仅 open 与权限表；sidecar `externalBin` / triple 后缀 / `sidecar: true` 与参数规则；FS 防路径遍历；官方插件清单无 PTY / 终端插件；localhost 插件安全警告；Windows WebView2、Linux webkit2gtk-4.1 前提。
- **vLLM**：Linux / Python 3.11–3.14；不原生支持 Windows（WSL / 社区 fork）；NVIDIA CC 7.5+、AMD ROCm 6.3+、Apple Silicon vLLM-Metal；CPU 后端 FP32/FP16/BF16、NEON、avx 分级；Docker 镜像 `vllm/vllm-openai`、`--gpus all`、`HF_TOKEN`、`--ipc=host` / `--shm-size`；单进程单模型、默认 8000；`--api-key` 鉴权仅覆盖 `/v1 /v2 /inference /cohere`、`/invocations` 不鉴权；多节点通信默认不加密、`--allowed-media-domains` SSRF 限制；非 root UID 2000 / GID 0；短名与 `-cpu` 后缀；200+ 模型架构。
- **WSL / Docker / SSH**：Docker Desktop WSL2 后端运行于独立 `docker-desktop` 发行版、WSL ≥ 2.1.5；VMM 模式发行版内无 Docker socket、`/home` `/tmp` 不能绑定挂载；Windows 内置 OpenSSH（2018 秋起）；`ssh -p / -i`、`known_hosts`、`StrictHostKeyChecking`。
- **本地基线锚点**：`DB_VERSION = 12`；`EXPORT_FORMAT_VERSION = 5` / `MIN_EXPORT_FORMAT_VERSION = 3`；KvPort/SessionPort/CardPort 行号；`ProviderId` 与能力位（OpenAI 三 false）；模型预设 `deepseek-flash / deepseek-v4-pro`；DOMPurify 3.5.2；cardService / exportCards / apkg / svg 各锚点行号；基线提交 `4800fdd`；PR #4–#10 已并入 `origin/main`（本地 git 历史佐证）；TD-030/031/032/033 存在且描述一致；ADR-014–019 引用的 `learning-sync-security-design.md` §7/§8/§9/§10/§11/§12 章节均真实存在。

## 5. 失败访问与混写核查结论

- **失败访问未被当成通过**：§7 失败记录如实；Codex 三页 403 / crawl failed 已复现；Gemini `llms.txt` 404 已记录；DSH raw 页 web_fetch 合规拦截、改用 curl 已记录；不可达项均转入「未证实 / 待 P0 契约探针验证」清单。
- **事实 / 推论 / 未知分栏**：调研文档按【官方事实】/【设计推论】/【未知】标注，计划与 ADR 中建议项与官方事实分列；未发现把设计推论写成官方承诺的段落。
- **快照口径**：DSH 本地快照 v0.3.0-rc.4 与线上 0.4.1-alpha.1 的差异、快照来源凭据 / 协议字段，文档已标注待探针复核，未当作线上事实。

## 6. 复核要求

- 修正 M1（Gemini 手动会话存档 vs 自动 checkpointing 拆分表述）与 M2（DSH profile 清单更正）后，连同 L1–L7 一并复核；两处 Medium 均为基线事实更正，不改变 ADR 方向，也未发现 Blocker 级无来源断言。
- 本报告仅为独立事实 / 引用审核，不构成 owner 对 ADR-014–019 或任何实施方向的批准。

VERDICT: REWORK
