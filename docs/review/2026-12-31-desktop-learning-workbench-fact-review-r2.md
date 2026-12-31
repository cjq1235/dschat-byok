# 桌面学习工作台 · 外部事实 / 引用链独立复审报告（R2）

> 审核角色：独立事实/引用审核者，未参与被审文档编制，未参与实现。
> 复审日期：2026-12-31（Asia/Shanghai，UTC+8）。
> 复审性质：只读复审。未修改任何被审文档、未写产品/探针代码、未登录、未读取或打印凭据、未运行第三方仓库代码、未做任何 git 写操作。
> **本报告为独立事实审核结论，不等于 owner 批准；ADR-014–019 在 owner 审阅放行前仍为 Proposed。**

## 1. 复审范围与方法

### 1.1 被审文件（当前基线，重新读取）

- `docs/research/desktop-learning-workbench/runtime-capabilities.md`
- `docs/research/desktop-learning-workbench/desktop-vllm-capabilities.md`
- `docs/research/desktop-learning-workbench/repo-baseline.md`
- `docs/2026-12-31-desktop-learning-workbench-master-plan.md`（§3–§4、§15）
- `docs/2026-12-31-desktop-learning-workbench-p0-execution-plan.md`（§7）
- `docs/decisions.md` ADR-014 至 ADR-019

### 1.2 方法

1. 逐条核对 R1 报告 M1/M2/L1–L7 的返工闭环状态，定位当前文件对应行号。
2. 对仍有疑义的官方来源重新打开官方 URL 抽查（Gemini checkpointing/commands/configuration、Claude hooks/headless、Codex config-advanced、Tauri permissions/scope、DSH bundle README、DSH package.json），不采信作者自述。
3. 复核返工是否引入新的无来源外部能力断言、事实/推论/未知混写、把失败访问当通过、GPU 等能力过度声称。
4. 沿用 R1 已实际访问且结论不变的证据；本轮重开的来源在 §3 单列。

## 2. R1 Finding 逐条闭环状态

| R1 编号 | R1 问题 | R2 状态 | 复核证据与当前位置 |
|---|---|---|---|
| **M1** | Gemini `/chat resume`（手动会话存档）与自动 checkpointing 混写，暗示手动 resume 受 `general.checkpointing.enabled` 门控 | **已闭环** | `runtime-capabilities.md` L175（G-F8 手动存档）/ L176（G-F8b 自动 checkpointing）已拆为两条独立事实；`master-plan.md` §15.1 L166 同步拆分；`p0-execution-plan.md` §7.2 L1112 同步拆分。官方来源复核：手动存档落 `~/.gemini/tmp/<project_hash>/`（Windows `%USERPROFILE%\.gemini\tmp\<project_hash>\`），与开关无关；自动快照影子 Git 仓库 `~/.gemini/history/<project_hash>`，对话历史/工具调用 JSON 存 `~/.gemini/tmp/<project_hash>/checkpoints`，默认关闭，可用 `--checkpointing` 或 `general.checkpointing.enabled` 开启，`/restore` 回滚。 |
| **M2** | DSH 随附 profile 清单误列非随附 `tui`、漏列 `sdk-preset` | **已闭环** | `runtime-capabilities.md` D-F5 L227；§8.1 L376；`p0-execution-plan.md` §7.2 L1113。官方 `PROFILE_TEMPLATES` 复核为 `web / headless / acp / sdk / sdk-preset / sdk-minimal / cua-mcp`；`tui` 不在模板内（README.zh 示例标注 "assuming the tui profile is installed"），文档已标为非随附/可选安装。 |
| **L1** | Codex `codex exec` 存在性在已可达的 config-advanced 已有佐证，报告整体标未证实 | **已闭环** | `runtime-capabilities.md` O-F12 L121；O-FAIL L101；§2.6 L138；§7 L364；§8.1 L374；§8.3 L391；`p0-execution-plan.md` §7.2 L1111。已区分：子命令存在性由可达官方示例佐证；非交互 flags/退出码/输出契约仍未证实并保留待探针。 |
| **L2** | Claude Hooks 事件清单 `PostCompact` 重复（笔误） | **已闭环** | `runtime-capabilities.md` C-F16 L64 清单已重写，`PostCompact` 仅出现一次；本轮逐事件对照官方 hooks 页，所列 25 个事件均在官方清单内，无新增虚构事件。 |
| **L3** | repo-baseline 干净工作区声明为快照口径，复核时点已不成立 | **已闭环** | `repo-baseline.md` 头注 L4 已改为「起步阶段只读基线快照」口径，并注明当前工作区状态以最终 `git status` 为准，不据此快照推断后续改动。 |
| **L4** | DSH 凭据路径应写 `$DSH_HOME/.credentials.yaml` 而非固定 `~/.dsh/...` | **已闭环** | `runtime-capabilities.md` D-F6 L233；`master-plan.md` §15.1 L168；`p0-execution-plan.md` §7.2 L1113 均为 `$DSH_HOME/.credentials.yaml`（默认 `~/.dsh`）。 |
| **L5** | C-F1「免费 Claude.ai 计划不含 Claude Code」未取得逐字官方表述 | **已闭环** | `runtime-capabilities.md` C-F1 L39 已软化为「免费 Claude.ai 档未列入官方支持的认证类型（官方页未逐字写明「免费档排除」）」。 |
| **L6** | Tauri Permissions / Scope 页本轮未逐页实访 | **已闭环** | 本轮重开 permissions / scope 官方页，T-F4（标识符 `<name>:default` / `<name>:<command-name>`、须被 capability 引用、ASCII 小写、最长 116、permission set）、T-F5（deny 始终优先 allow、scope 类型 serde 可序列化、命令实现须强制并审计无绕过）、T-F15（FS 基础目录 scope、deny EBWebView/WebView 数据目录）与原文逐条一致；`desktop-vllm-capabilities.md` T-F4/T-F5 L23/L24 已补 R1 复核标注。 |
| **L7** | `system/init` / `system/plugin_install` 事件字段仅部分核实 | **已闭环** | `runtime-capabilities.md` C-F14 L62 字段已展开；本轮重开 headless 官方页核对：init 含 model/tools/MCP servers/loaded plugins、可选 `capabilities` 字符串数组、`plugins`(name+path)、`plugin_errors`(plugin/type/message)、`mcp_servers`(name+status)、`mcp_server_errors`(name/type/message)；plugin_install 含 `type=system`、`subtype=plugin_install`、`status`(started/installed/failed/completed)、可选 `name`/`error`、`uuid`、`session_id`，且仅在 `CLAUDE_CODE_SYNC_PLUGIN_INSTALL` 置位时发出。与官方页一致。 |

## 3. 本轮实际重开的官方来源与结果

| 来源 | URL | 结果 | 核对要点 |
|---|---|---|---|
| Gemini Checkpointing | https://google-gemini.github.io/gemini-cli/docs/cli/checkpointing.html | 200 | 影子 Git `~/.gemini/history/<project_hash>`、不干扰项目 Git；文件+对话历史+待执行工具调用快照；JSON 于 `~/.gemini/tmp/<project_hash>/checkpoints`；默认关闭；`--checkpointing` / settings 开启；`/restore` 回滚文件、恢复历史、重新提议原工具调用 |
| Gemini Commands | https://google-gemini.github.io/gemini-cli/docs/cli/commands.html | 200 | `/chat save/resume/list/delete/share` 手动存档位置 `~/.gemini/tmp/<project_hash>/`；`/restore [tool_call_id]` 为官方命令语法（无 ID 时列出可用 checkpoint） |
| Gemini Configuration | https://google-gemini.github.io/gemini-cli/docs/get-started/configuration.html | 200 | `general.checkpointing.enabled (boolean) ... Default: false` |
| Claude Hooks | https://code.claude.com/docs/en/hooks | 200 | C-F16 所列事件逐项存在；处理器类型、matcher 与决策控制口径一致 |
| Claude Headless | https://code.claude.com/docs/en/headless | 200 | `system/init`、`system/plugin_install`、`system/api_retry` 字段与门禁变量核对一致 |
| Codex Advanced Config | https://developers.openai.com/codex/config-advanced | 200 | 官方示例含 `codex exec --profile deep-review "review this change"` 与 `codex --profile deep-review` 形式；profile 文件 0.134.0+ 行为 |
| Tauri Permissions | https://v2.tauri.app/security/permissions/ | 200 | 标识符、permission set、引用关系、格式限制 |
| Tauri Scope | https://v2.tauri.app/security/scope/ | 200 | deny 优先、serde scope 类型、命令实现强制与审计 Caution |
| DSH bundle README | https://raw.githubusercontent.com/deepseek-ai/deepseek-harness/master/packages/util/official-bundles/README.zh.md | 200（curl） | `PROFILE_TEMPLATES` 七项清单 |
| DSH CLI README.zh | https://raw.githubusercontent.com/deepseek-ai/deepseek-harness/master/apps/cli/README.zh.md | 200（curl） | `desktop` 保留给 Electron；`tui` 为假设已安装示例 |
| DSH package.json | https://raw.githubusercontent.com/deepseek-ai/deepseek-harness/master/package.json | 200（curl） | 线上 `0.4.1-alpha.1`；Node engines `^24.22.3 \|\| >=26.13.1`，与 D-F2 一致 |

## 4. 剩余问题

### 4.1 Blocker / High / Medium

无。

### 4.2 Low（非阻断，不影响实施判断）

1. **C-F16 事件清单为官方子集**：`runtime-capabilities.md` L64 所列事件均真实存在，但官方 hooks 页另有 `FileChanged`、`PreModelSwitch`、`PostModelSwitch`、`ConfigChange`、`CwdChanged`、`DirectoryAdded`、`InstructionsLoaded`、`ElicitationResult`、`WorktreeCreate`、`WorktreeRemove` 等未列入。文档已注明「完整入参/决策控制以官方 hooks 页为准」，子集省略不构成错误；后续若 Adapter 层需要全量事件，再按官方页补齐。
2. **快照口径条目维持待探针**：D-F7（凭据优先级）、D-F16（SDK 协议事件名）、D-F18（Cordis hook 与实验桥接包、结构化输出未证实）仍标注本地快照 v0.3.0-rc.4 口径，线上 0.4.1-alpha.1 可能变化，保留「待 P0 契约探针验证」标注，未当作线上事实。
3. **Codex 非交互契约仍属未证实**：`codex exec` 子命令存在性已佐证，但 flags、退出码、stdout/stderr 输出契约、无头续接、增量流、结构化输出仍在未证实清单；该处置方向保守，未过度断言。

### 4.3 专项复核结论

- **GPU / vLLM 未过度声称**：`desktop-vllm-capabilities.md` V-F1–F3、§3.3、§4.5、§5 与 ADR-019（L550/L574）一致——远程 Linux GPU 为候选优先方向；未取得可用 GPU 验证证据前不宣称完整闭环；CPU/WSL2 仅作开发联调或最小模型冒烟；CC 7.5+、ROCm 6.3+、不原生 Windows、CPU 后端轻量兜底等限定均保留。
- **失败访问未被当通过**：Codex `/codex/exec`、`/non-interactive`、`/features` 正文仍不可达，已在 §7 如实记录；未用二手资料替代。
- **引用链完整**：ADR-014–019 引用的 `learning-sync-security-design.md` §7/§8/§9/§10/§11/§12 章节存在；本地锚点（DB v12、归档 v5/min v3、端口与符号行号、能力位、模型预设、apkg/SVG 锚点）R1 已核，本轮无反向变更。
- **事实/推论/未知分栏**：返工段落未把设计推论写成官方承诺；未知项均保留待探针标注。

## 5. 结论

R1 的 2 项 Medium 与 7 项 Low 全部闭环；本轮未发现新的无来源外部能力断言、引用链断裂或能力过度声称；剩余 Low 项均为子集省略与既有快照待探针标注，不影响实施判断。

独立审核不等于 owner 批准。

VERDICT: PASS
