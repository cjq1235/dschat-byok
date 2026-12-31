# 桌面学习工作台：外部 CLI / 引擎 / 学习框架 Runtime 能力调研（官方一手来源核对）

> 调研日期：2026-12-31（Asia/Shanghai，UTC+8）
> 调研性质：**仅做官方资料 / 实际仓库的能力调研**。本次未运行任何第三方仓库代码、未真实登录任何系统、未读取或打印任何凭据、未写产品 / 探针代码、未做任何 git 写操作。
> 证据口径：每条事实标注访问日期、最终 URL、页面 / 文件标题或锚点、已证实能力、版本 / 计划 / 平台限制；未能由官方文档证实、或需在目标机实测的项，一律标注 **「待 P0 契约探针验证」**。
> 措辞约定：
> - **【官方事实】**：可直接在所列官方页面 / 仓库文件中读到的原文口径。
> - **【设计推论】**：基于官方事实对本工程接法做的推断，不是官方承诺。
> - **【未知】**：官方页面未说明，不得推断；统一进入「未证实能力」清单。
> - 链接不可达时记录具体失败方式；**未使用任何二手文章 / 镜像博客替代**。

## 0. 设计输入与工程边界（本节非调研结论）

以下为工程既定立场，用于约束后文接法判断，**不来自**外部官方文档：

- **DSH（DeepSeek Harness）不是 DeepChat 的核心依赖**；仅作为可选出站适配器候选进入调研备忘，不进当前 PR（对齐仓库 U5 备忘）。
- **DeepChat 不自动切换账号 / Provider / 工具**：BYOK 凭据与配置隔离；OpenAI 通道与 Anthropic 通道凭据隔离；不存在自动降级 / 自动换通道逻辑。
- 学习工作台与普通聊天的 Provider 通道凭据、配置、缓存互相不读写；不在 WebView 内做完整 OAuth。
- 本报告只核对「官方公开口径」，任何「可跑通 / 可闭环」表述在真机实测前均不视为本工程已验证。

---

## 1. Claude Code（Anthropic 官方 CLI）

### 1.1 来源清单与可达性

| 编号 | 列出 URL | 最终 URL（curl 跟随重定向） | 页面标题 / 锚点 | 状态 |
|---|---|---|---|---|
| C-S1 | https://docs.anthropic.com/en/docs/claude-code/setup | https://code.claude.com/docs/en/setup | 《Install Claude Code》 | 200，可达 |
| C-S2 | https://docs.anthropic.com/en/docs/claude-code/cli-reference | https://code.claude.com/docs/en/cli-reference | 《CLI Reference》 | 200，可达 |
| C-S3 | https://docs.anthropic.com/en/docs/claude-code/hooks | https://code.claude.com/docs/en/hooks | 《Hooks》 | 200，可达 |
| C-S4 | （站内追链）https://code.claude.com/docs/en/authentication | https://code.claude.com/docs/en/authentication | 《Authentication - Claude Code Docs》 | 200，可达 |
| C-S5 | （站内追链）https://code.claude.com/docs/en/headless | https://code.claude.com/docs/en/headless | 《Run Claude Code programmatically》 | 200，可达 |

### 1.2 登录方式与凭据边界（官方事实）

| 编号 | 事实（官方文档口径） | 访问日期 | 来源 URL / 标题 / 锚点 | 版本 / 计划 / 平台限制 |
|---|---|---|---|---|
| C-F1 | 交互登录：在终端运行 `claude` 后按浏览器提示完成授权；也支持 API 密钥、Microsoft Foundry Auth、Bedrock Auth、Vertex Auth、Anthropic profile / WIF 联邦凭据、Claude apps gateway 会话令牌。 | 2026-12-31 | C-S1《Install Claude Code》；C-S4《Authentication》「Supported authentication types」 | 订阅登录需 Pro / Max / Ultra / Team / Enterprise 或 Console 账号；免费 Claude.ai 档未列入官方支持的认证类型（官方页未逐字写明「免费档排除」）。 |
| C-F2 | 凭据存储位置：macOS 默认写入加密 Keychain；Keychain 不可写（如 SSH 会话锁定）时回退 `~/.claude/.credentials.json`（文件模式 `0600`）。Linux 存 `~/.claude/.credentials.json`（`0600`）。Windows 存 `%USERPROFILE%\.claude\.credentials.json`，继承用户目录访问控制。 | 2026-12-31 | C-S4《Authentication》「Credential management / Storage location」 | 未提及跨机器同步；未在文档中承诺凭据可被脚本安全导出。 |
| C-F3 | 设置了 `CLAUDE_CONFIG_DIR` 时，`.credentials.json` 放在该目录下；macOS Keychain 条目也按该目录建键，不同 `CLAUDE_CONFIG_DIR` 的会话读取不同条目。 | 2026-12-31 | C-S4《Authentication》「Credential management」 | 见 1.5 多账号隔离的官方 caveat。 |
| C-F4 | 长生命周期令牌：`claude setup-token` 打开与 `/login` 相同的浏览器授权流程，批准后令牌打印到终端，**不被保存**；需自行复制并设为 `CLAUDE_CODE_OAUTH_TOKEN`。该令牌绑定订阅，要求 Pro / Max / Ultra / Team / Enterprise 计划；不能建立 Remote Control 会话，也不能拉取 claude.ai connectors；本地配置的 MCP 仍可用；bare mode 不读取该变量。 | 2026-12-31 | C-S4《Authentication》「Generate a long-lived token」 | 令牌有效期约一年；CI / 脚本场景；裸模式（bare）需改用 `ANTHROPIC_API_KEY` 或 `apiKeyHelper`。 |
| C-F5 | 多凭据并存时的优先级：云厂商凭据（Bedrock/Vertex/Foundry 环境开关）→ `ANTHROPIC_AUTH_TOKEN` → `ANTHROPIC_API_KEY` → `apiKeyHelper` 脚本输出 → `CLAUDE_CODE_OAUTH_TOKEN` → Anthropic profile / 联邦凭据 → 订阅 OAuth。`apiKeyHelper` 超时 10 秒在提示栏告警；脚本失败 / 超时 / 无输出时，三次尝试内请求失败。 | 2026-12-31 | C-S4《Authentication》「Authentication precedence」 | 环境变量 / helper 同时作用于 CLI、VS Code 扩展、Agent SDK、GitHub Actions；Claude Desktop 与云会话不调用 `apiKeyHelper`、不读这些环境变量。 |
| C-F6 | 非交互模式（`-p`）下，`ANTHROPIC_API_KEY` 存在即始终使用；交互模式下首次使用会提示一次并记忆选择。 | 2026-12-31 | C-S4《Authentication》优先级段；C-S5《Run Claude Code programmatically》 | — |

### 1.3 Headless / 非交互（官方事实）

| 编号 | 事实 | 访问日期 | 来源 URL / 锚点 | 限制 |
|---|---|---|---|---|
| C-F7 | 非交互模式：任意 `claude` 命令加 `-p` / `--print` 带提示词运行；成功退出码 0，失败非零；无效 flag 在启动前报错到 stderr。`-p` 拒绝 `--bg`；`--cloud` 带任务描述与 `-p` 冲突。 | 2026-12-31 | C-S5《Run Claude Code programmatically》「Basic usage」 | stdin 管道上限 10MB；超限以明确错误 + 非零退出。 |
| C-F8 | Bare mode：`--bare` 跳过 hooks、skills、自定义命令、subagents、MCP servers、自动记忆、CLAUDE.md 的自动发现；仍读 settings 与权限规则。Bare 模式不使用订阅登录 / Console 登录 / `CLAUDE_CODE_OAUTH_TOKEN`，需 `ANTHROPIC_API_KEY` 或 `apiKeyHelper`；云厂商凭据照常读取。 | 2026-12-31 | C-S5「Start faster with bare mode」 | Bare 下 MCP 仅命令行 `--mcp-config` 提供的服务连接；无后台任务、无系统提醒；hooks 即使经 `--settings` 或插件清单传入也不运行。 |
| C-F9 | 非交互运行的权限基线：`--permission-mode` 可取 `auto` / `dontAsk` / `acceptEdits`；`--allowedTools` 预放行工具；`--permission-prompts none`（v2.1.259+）在无人应答时拒绝所有会触发提示的调用，仅由 PermissionRequest hook 等放行。 | 2026-12-31 | C-S5「Auto-approve tools」「Turn off permission prompts in unattended runs」 | v2.1.302+ 未设置权限模式时，`-p` 运行以 Manual mode 启动；`--permission-prompts` 旧版本报未知选项错误。 |
| C-F10 | 退出与信号：SIGTERM 退出码 143，进行中的 turn 不记结果；SIGINT 或 SDK `interrupt()` 才结束当前 turn；退出时仅运行 `SessionEnd` hook，不发起新工具调用 / 模型请求。后台任务默认在最后一个 turn 后等待 10 分钟，可用 `CLAUDE_CODE_PRINT_BG_WAIT_CEILING_MS` 调整，设 0 为无上限。 | 2026-12-31 | C-S5「Background tasks at exit」「Stop a run with SIGTERM」 | 后台命令 / subagent / Monitor / `/loop` 唤醒等待规则见原文；stdout 关闭会导致后台命令与 Monitor 提前停止。 |

### 1.4 会话恢复 / 流式事件 / 结构化输出 / MCP / Hooks（官方事实）

| 编号 | 能力 | 官方口径 | 访问日期 | 来源 URL / 锚点 | 限制 |
|---|---|---|---|---|---|
| C-F11 | 会话恢复 | `-c` / `--continue` 继续最近会话；`-r <session>` / `--resume <session>` 按 ID 或名称恢复；`--session-id <id>` 为本次运行指定 ID；`--fork-session` 派生会话；`--no-session-persistence` 不落盘。 | 2026-12-31 | C-S2《CLI Reference》会话 flags；C-S5「Continue conversations」 | 恢复被中断 turn 的行为受 `CLAUDE_CODE_RESUME_INTERRUPTED_TURN=1` 控制。 |
| C-F12 | 流式事件 | `--output-format stream-json` + `--verbose` + `--include-partial-messages` 逐 token 接收；每行一个 JSON 事件；文本增量事件为 `stream_event` / `event.delta.type == "text_delta"`。慢读取时排队输出最多等待 30 秒后退出。 | 2026-12-31 | C-S5「Stream responses」 | 需按 `type` 识别 `result` 消息；task notification 可能在 result 后另起 turn。 |
| C-F13 | 结构化输出 | `--output-format json` 配合 `--json-schema` 传 JSON Schema 定义；响应在 `structured_output` 字段返回结构化结果；非法 Schema 以 `Error: --json-schema is not a valid JSON Schema` 退出；`format` 关键字仅作注解不强制；未产出合法结构化输出时该字段缺失。 | 2026-12-31 | C-S5「Get structured output」；C-S2《CLI Reference》 | `json` 输出还含 session ID、用量、成本等元数据；成本为客户端估算，可能与账单不同。 |
| C-F14 | 事件元数据 / 重试事件 | `system/init` 事件报告会话元数据：模型、工具、MCP servers、已加载插件；含可选 `capabilities` 字符串数组（按能力探测而非比较版本号）。其插件 / MCP 字段：`plugins`（name + path）、`plugin_errors`（plugin / type / message）、`mcp_servers`（name + status）、`mcp_server_errors`（name / type / message，校验跳过项）。可重试错误前发 `system/api_retry` 事件（含 attempt / max_retries / retry_delay_ms / error_status / error 类别）。`system/plugin_install` 事件字段：`type=system`、`subtype=plugin_install`、`status`（started/installed/failed/completed）、可选 `name`（marketplace）、可选 `error`、`uuid`、`session_id`；仅当 `CLAUDE_CODE_SYNC_PLUGIN_INSTALL` 置位时发出。 | 2026-12-31 | C-S5「Read session metadata」「Handle API retries」「Fail CI when a plugin or MCP server doesn't load」「Track plugin installs」 | 401/403 拒绝时前两次重试静默（v2.1.246+），第三次起发事件；字段版本下限以官方页为准。 |
| C-F15 | MCP | CLI 命令 `claude mcp`；`--mcp-config <file-or-json>` 追加 MCP 服务；`--strict-mcp-config` 禁止工程内自动发现 MCP。`-p` 下等待 pending MCP 服务启动，默认超时 `MCP_TIMEOUT` 30 秒；`system/init` 含 `mcp_servers` 状态与 `mcp_server_errors`（校验跳过项）。 | 2026-12-31 | C-S2《CLI Reference》MCP flags；C-S5「Fail CI when a plugin or MCP server doesn't load」 | 本地配置的 MCP 不依赖订阅令牌；claude.ai connectors 需登录态，setup-token 场景不可用。 |
| C-F16 | Hooks | 官方 hooks 页列出的事件（已在本页核对存在）：`SessionStart`、`SessionEnd`、`Setup`、`UserPromptSubmit`、`UserPromptExpansion`、`PreSkillShellCommand`、`PreToolUse`、`PermissionRequest`、`PermissionDenied`、`PostToolUse`、`PostToolUseFailure`、`PostToolBatch`、`Notification`、`MessageDisplay`、`SubagentStart`、`SubagentStop`、`TaskCreated`、`TaskCompleted`、`Stop`、`StopFailure`、`Interrupt`、`TeammateIdle`、`PreCompact`、`PostCompact`、`Elicitation`（完整入参 / 决策控制以官方 hooks 页为准）。处理器类型：command / http / mcp_tool / prompt / agent。配置位置：CLI 全局 settings、项目 `.claude/settings.json`、插件；matcher 按工具名匹配。 | 2026-12-31 | C-S3《Hooks》「Hook lifecycle / Hook events」 | 本报告未逐项核对每个事件的入参 / 退出码契约；`SessionStart` 等部分事件仅支持 command / mcp_tool；hook 命令在裸模式下不运行（见 C-F8）。 |

### 1.5 多账号是否可安全隔离（官方口径 + 未知）

| 编号 | 结论 | 访问日期 | 来源 / 锚点 |
|---|---|---|---|
| C-F17 | 【官方事实】官方给出的按账号隔离方式：为每个账号使用独立 `CLAUDE_CONFIG_DIR`；各目录持有自己的 settings、会话历史、claude.ai 登录或 API 密钥。Keychain 条目按目录建键（见 C-F3）。 | 2026-12-31 | C-S4《Authentication》多账号段 |
| C-F18 | 【官方事实·限制】官方明确 caveat：独立配置目录**不能**把两个 Console 免密钥登录（keyless sign-in）彼此分开，因为该类凭据存在配置目录之外。 | 2026-12-31 | C-S4《Authentication》多账号 caveat 段 |
| C-F19 | 【未知】官方文档未说明「同一进程 / 同一配置目录内并发持有并安全切换多个账号」的机制；账号切换是否可在不重启进程、不落明文令牌的前提下完成，**待 P0 契约探针验证**。 | — | — |

### 1.6 版本 / 计划 / 平台限制（官方事实）

| 编号 | 事实 | 来源 |
|---|---|---|
| C-F20 | 支持平台：macOS 13.0+、Windows 10 1809+ / Server 2019+、Ubuntu 20.04+、Debian 10+、Alpine 3.19+；内存 4GB+；x64 / ARM64；需互联网；需在支持国家 / 地区。 | C-S1《Install Claude Code》 |
| C-F21 | 多项能力绑定最低版本：`--permission-prompts` v2.1.259、`mcp_server_errors` v2.1.221、`allowedProviders` v2.1.285、`earlier_results` v2.1.353 等；不同版本事件 / 字段存在差异。 | C-S3 / C-S5 各版本锚点 |

### 1.7 未证实能力（待 P0 契约探针验证）

- 桌面壳内以子进程拉起 `claude -p` 时，浏览器授权回调在无 TTY / 无头环境下的实际可达性。
- `CLAUDE_CONFIG_DIR` 隔离在 Windows 用户目录与 Linux `0600` 文件上的实际权限边界。
- Hook 命令 / HTTP / MCP_tool 三类处理器在本工程壳内的实际超时、超时退出与回执契约。
- stream-json 事件流在长会话、压缩（compact）、后台子代理场景下的事件完整性与重放可行性。

---

## 2. OpenAI Codex CLI

### 2.1 来源清单与可达性

| 编号 | 列出 / 追链 URL | 最终 URL | 标题 / 锚点 | 状态 |
|---|---|---|---|---|
| O-S1 | https://developers.openai.com/codex/auth | https://developers.openai.com/codex/auth | 《Authentication – Codex》 | web_fetch 200 可取正文；`curl` 直连 403（站点反爬拦截），未用镜像替代 |
| O-S2 | （站内追链）https://developers.openai.com/codex/config-advanced | 同左 | 《Advanced Config》（profiles / CODEX_HOME / hooks / MCP / OTel 事件） | 200，可达 |
| O-S3 | （站内追链）https://developers.openai.com/codex/config-basic | 同左 | 《Config basics》（配置分层 / 优先级 / 功能开关） | 200，可达 |
| O-S4 | （站内追链）https://developers.openai.com/codex/hooks | 同左 | 《Hooks》 | 200，可达 |
| O-S5 | （站内追链）https://developers.openai.com/codex/mcp | 同左 | 《MCP》 | 200，可达 |
| O-FAIL | https://developers.openai.com/codex/non-interactive ；`/codex/exec` ；`/codex/features` | — | 非交互执行 / exec / 功能说明页 | `curl` 403；web_fetch 链路爬取失败（「Link crawl failed」），**未取得官方正文**。`codex exec` 子命令存在性已由可达的 O-S2 官方示例佐证（见 O-F12）；其非交互参数 / 退出码 / 输出契约转入 2.6 未证实清单。 |

### 2.2 登录方式与凭据边界（官方事实）

| 编号 | 事实 | 访问日期 | 来源 / 锚点 | 限制 |
|---|---|---|---|---|
| O-F1 | 两种登录方式：ChatGPT 账号 OAuth（浏览器授权，访问令牌返回 CLI / IDE；也可经 stdin 把访问令牌交给 `codex login --with-access-token`）；或 API 密钥。Cloud 会话要求 ChatGPT 登录；CLI 与 IDE 两种方式均支持。 | 2026-12-31 | O-S1《Authentication》 | 官方建议：程序化 Codex CLI 工作流（CI/CD 等）使用 API 密钥；访问令牌面向可信脚本 / 调度器 / 私有 CI runner。 |
| O-F2 | 令牌缓存：明文 `~/.codex/auth.json` 或系统凭据存储；`cli_auth_credentials_store` 可选 `file` / `keyring` / `auto`；`CODEX_HOME` 改变缓存目录位置。 | 2026-12-31 | O-S1《Authentication》；O-S2《Advanced Config》 | 官方未在已访问页面承诺文件模式 / 加密细节；`file` 存储口径为「plaintext」。 |
| O-F3 | 无头 / 无可视界面：设备码授权（device code，beta）`codex login --device-auth`；兜底方案为复制 `auth.json`；SSH 场景需把 localhost:1455 端口转发。企业工作流可使用企业访问令牌（access tokens）做非交互本地运行。 | 2026-12-31 | O-S1《Authentication》Headless 段 | 设备码为 beta；页面未给出令牌有效期、刷新机制细节。 |
| O-F4 | 托管配置：`forced_login_method`、`forced_chatgpt_workspace_id` 可由组织强制；自定义 Provider 认证由 `requires_openai_auth`、`env_key`、`none` 等控制；无认证的本地模型可配置。 | 2026-12-31 | O-S1《Authentication》Managed / Custom provider 段；O-S2 自定义 Provider 段 | — |
| O-F5 | CLI 与 IDE 扩展共享同一套缓存登录；从任一端退出登录后，另一端也需重新登录。 | 2026-12-31 | O-S1《Authentication》 | — |

### 2.3 配置分层 / Profiles / Hooks / MCP（官方事实）

| 编号 | 能力 | 官方口径 | 访问日期 | 来源 / 锚点 | 限制 |
|---|---|---|---|---|---|
| O-F6 | 配置分层优先级：CLI flags / `--config` 覆盖 → 项目 `.codex/config.toml`（仅受信任项目；按目录层级就近生效）→ `--profile` 选中的 profile 文件（`~/.codex/<profile>.config.toml`，Codex 0.134.0+ 行为）→ 用户 `~/.codex/config.toml` → 系统 `/etc/codex/config.toml`（Unix）→ 内置默认。 | 2026-12-31 | O-S3《Config basics》「Configuration precedence」；O-S2「Profiles」 | 项目不受信任时跳过项目层配置、hooks、rules；用户 / 系统层仍加载。 |
| O-F7 | Hooks | 事件：`SessionStart`、`SubagentStart`、`PreToolUse`、`PermissionRequest`、`PostToolUse`、`PreCompact`、`PostCompact`、`UserPromptSubmit`、`SubagentStop`、`Stop`。仅 `command` 处理器实际运行；`prompt` / `agent` 类型被解析但跳过；不支持异步；受信任 / 审核流约束；支持托管 hooks。配置位于 `~/.codex/hooks.json`、`~/.codex/config.toml`、`<repo>/.codex/hooks.json`、`<repo>/.codex/config.toml`；`PreToolUse` 支持 matcher、command、timeout、statusMessage。功能开关 `features.hooks` 默认 true（Stable）。 | 2026-12-31 | O-S4《Hooks》；O-S3 功能开关表 | 项目本地 hooks 仅受信任项目加载；hook 入参 / 退出码契约本报告未逐项核对。 |
| O-F8 | MCP | 支持 STDIO 与 Streamable HTTP；Bearer 令牌或 OAuth（`codex mcp login <server-name>`）；配置写在 `[mcp_servers.<name>]`；CLI 与 IDE 共享配置；OAuth 回调端口 / URL 可配置。 | 2026-12-31 | O-S5《MCP》 | — |
| O-F9 | 结构化事件 / 遥测 | 启用 OTel 后可观测结构化日志事件，含 `codex.sse_event`（流式事件类型）与 websocket 事件；会话 transcript 落于 `CODEX_HOME`；`history.jsonl` 记录历史。 | 2026-12-31 | O-S2《Advanced Config》OTel / state files 段 | OTel 为可选观测层；非产品承诺的出站事件协议。 |
| O-F12 | `codex exec` 子命令 | 【官方事实·有限】O-S2「Profiles」官方示例出现 `codex exec --profile deep-review "review this change"`，佐证 `codex exec` 子命令存在；示例同时给出 `codex --profile deep-review` 形式。 | 2026-12-31 | O-S2《Advanced Config》「Profiles」 | 仅佐证子命令存在；`exec` 的非交互 flags、退出码、stdout / stderr 输出契约未在可达页面取得，**待 P0 契约探针验证**（见 2.6）。 |

### 2.4 多账号是否可安全隔离（官方口径 + 未知）

| 编号 | 结论 | 访问日期 | 来源 / 锚点 |
|---|---|---|---|
| O-F10 | 【官方事实】`CODEX_HOME` 改变 `auth.json` / 配置 / 历史的存放目录；`--profile` 选择独立 profile 配置文件。 | 2026-12-31 | O-S1；O-S2「Profiles」 |
| O-F11 | 【未知】已访问官方页面**未明确说明**：不同 `CODEX_HOME` / profile 是否构成安全的多账号隔离边界（凭据互不读取、互不串扰）；CLI 与 IDE 共享缓存登录（O-F5）是否会跨目录回写。该判断**待 P0 契约探针验证**，本报告不推断。 | — | — |

### 2.5 版本 / 计划 / 平台限制（官方事实）

- Profile 文件分层行为绑定 Codex 0.134.0+（O-S2）；功能开关表中 `apps`、`memories` 等为 Experimental，`hooks` / `multi_agent` / `personality` / `shell_tool` 等为 Stable，`web_search` 系列为 Deprecated（O-S3）。
- 托管机器可经 `requirements.toml` 强制约束（如禁止 `approval_policy = "never"`、`danger-full-access`）；Windows 原生沙盒模式需在 `[windows]` 表配置（O-S3）。
- 已访问页面未给出 CLI 操作系统支持矩阵；**待 P0 契约探针验证**。

### 2.6 未证实能力（待 P0 契约探针验证）

- `codex exec` 的非交互参数 / 退出码 / stdout·stderr 输出契约：子命令存在已由 O-S2 官方示例佐证（O-F12），但 `/codex/non-interactive`、`/codex/exec` 正文页面本次不可达，未取得契约。
- 非交互模式下的会话恢复（按 ID / 名称续接）、流式增量输出格式、按 JSON Schema 的结构化模型输出。
- 设备码授权（beta）在壳内的回调轮询、超时与失败表现。
- `file` 凭据存储的实际文件权限与密钥环（keyring）可用性边界。

---

## 3. Gemini CLI（Google 官方 CLI）

### 3.1 来源清单与可达性

| 编号 | 列出 / 追链 URL | 最终 URL | 标题 / 锚点 | 状态 |
|---|---|---|---|---|
| G-S1 | https://google-gemini.github.io/gemini-cli/docs/get-started/authentication.html | 同左 | 《Gemini CLI Authentication Setup》 | 200，可达 |
| G-S2 | （站内追链）https://google-gemini.github.io/gemini-cli/docs/get-started/configuration.html | 同左 | 《Gemini CLI Configuration》 | 200，可达 |
| G-S3 | （站内追链）https://google-gemini.github.io/gemini-cli/docs/get-started/deployment.html | 同左 | 《Gemini CLI Execution and Deployment》 | 200，可达 |
| G-S4 | （站内追链）https://google-gemini.github.io/gemini-cli/docs/cli/ | 同左 | 《Gemini CLI》（非交互模式入口） | 200，可达 |
| G-S5 | （站内追链）https://google-gemini.github.io/gemini-cli/docs/cli/headless.html | 同左 | 《Headless Mode》 | 200，可达 |
| G-S6 | （站内追链）https://google-gemini.github.io/gemini-cli/docs/cli/commands.html | 同左 | 《CLI Commands》（`/chat save/resume/list/delete/share`、`/restore`） | 200，正文已展开 |
| G-S7 | （站内追链）https://google-gemini.github.io/gemini-cli/docs/cli/checkpointing.html | 同左 | 《Checkpointing》（自动文件快照 + `/restore`） | 200，正文已展开 |

### 3.2 认证方式与凭据边界（官方事实）

| 编号 | 事实 | 访问日期 | 来源 / 锚点 | 限制 |
|---|---|---|---|---|
| G-F1 | 认证方式三选：① Google 账号登录（OAuth 浏览器授权，本地回调，凭据缓存到本地）；② Gemini API 密钥（`GEMINI_API_KEY`）；③ Vertex AI（ADC / `gcloud` 登录；服务账号 JSON `GOOGLE_APPLICATION_CREDENTIALS`；Google Cloud API 密钥 `GOOGLE_API_KEY`）。 | 2026-12-31 | G-S1《Authentication》 | Cloud Shell 内自动使用 Cloud Shell 凭据；未提供任何凭据时 CLI 报错退出。 |
| G-F2 | Headless（非交互）模式：已有缓存凭据可直接用；否则必须使用环境变量（API 密钥 / Vertex 凭据）；无缓存且无环境变量时退出并报错。 | 2026-12-31 | G-S1《Authentication》Headless 段 | 官方未在本页给出 OAuth 设备码 / 轮询兜底方案。 |
| G-F3 | `.env` 加载：从当前工作目录向上搜索找到的第一个 `.env`，再读 `~/.gemini/.env` 或 `~/.env`；多份 `.env` **不合并**。 | 2026-12-31 | G-S1《Authentication》Environment variables 段 | 项目 `.env` 受 `advanced.excludedEnvVars` 排除列表约束（默认排除 `DEBUG`、`DEBUG_MODE`）。 |
| G-F4 | 配置分层（优先级低→高）：内置默认 → 系统默认文件 → 用户 `~/.gemini/settings.json` → 项目 `.gemini/settings.json` → 系统设置文件 → 环境变量（含 `.env`）→ 命令行参数。 | 2026-12-31 | G-S2《Configuration》「Configuration layers」 | 凭据类型相关设置：`security.auth.selectedType`、`security.auth.enforcedType`、`security.auth.useExternal`。 |

### 3.3 Headless / 会话恢复 / 输出与流式（官方事实）

| 编号 | 能力 | 官方口径 | 访问日期 | 来源 / 锚点 | 限制 |
|---|---|---|---|---|---|
| G-F5 | 非交互入口：`gemini --prompt <文本>` / `gemini -p <文本>`；也可 stdin 管道输入（`echo "..." \| gemini`）；支持文件重定向与管道。 | 2026-12-31 | G-S4；G-S5《Headless Mode》「Basic usage」 | — |
| G-F6 | Headless 输出格式：`--output-format text`（默认）/ `json`。JSON 响应结构：`response`（主回答）、`stats`（按模型的请求 / 错误 / 延迟 / token 用量；工具调用统计；文件改动统计）、`error`（type / message / code，仅出错时存在）。 | 2026-12-31 | G-S5「JSON Output / Response Schema」 | 该 JSON 是**结果信封**；本页未提供按 JSON Schema 约束模型输出的参数（见 G-F11）。 |
| G-F7 | Headless 常用 flags：`--model/-m`、`--debug/-d`、`--all-files/-a`、`--include-directories`、`--yolo/-y`（自动批准全部动作）、`--approval-mode`。 | 2026-12-31 | G-S5「Configuration Options」 | — |
| G-F8 | 手动会话存档（与自动 checkpointing 相互独立） | 交互态 `/chat save <tag>` 保存当前会话历史；`/chat resume <tag>` 从已存档恢复；`/chat list` 列出可用标签；`/chat delete <tag>` 删除存档；`/chat share` 导出 Markdown / JSON。存档落盘位置：Linux/macOS `~/.gemini/tmp/<project_hash>/`；Windows `C:\Users\<YourUsername>\.gemini\tmp\<project_hash>\`；`/chat list` 仅扫描这些目录。官方命令页明确：这些存档用于「手动保存与恢复会话状态」，**不依赖** `general.checkpointing.enabled` 开关。 | 2026-12-31 | G-S6《CLI Commands》`/chat save`「Details on Checkpoint Location」 | 存档为会话状态快照；与 G-F8b 的文件变更快照是两套独立机制。 |
| G-F8b | 自动 checkpointing（文件变更快照） | `general.checkpointing.enabled`（默认 false）或启动 flag `--checkpointing` 启用；AI 工具修改文件前自动保存项目状态快照：影子 Git 仓库位于 `~/.gemini/history/<project_hash>`（不干扰项目自身 Git），同时保存会话历史与待执行工具调用；`/restore [tool_call_id]` 回滚文件并恢复会话历史、重新提议原工具调用。会话历史 / 工具调用 JSON 存于 `~/.gemini/tmp/<project_hash>/checkpoints`。 | 2026-12-31 | G-S7《Checkpointing》；G-S2 `general.checkpointing.enabled`；G-S6 `/restore` 段 | 未启用时 `/restore` 不可用；该机制是文件回滚快照，不是 G-F8 的手动会话续接。 |
| G-F9 | 部署形态：NPM 全局安装 `@google/gemini-cli`；npx 执行；Docker / Podman 沙箱镜像；`--sandbox` flag 在容器内运行。monorepo 发布 `@google/gemini-cli-core`（后端 / 工具执行）与 `@google/gemini-cli`（前端）两个包。 | 2026-12-31 | G-S3《Execution and Deployment》 | 沙箱镜像版本标签 `0.1.1`（文档示例）；源码运行供贡献者。 |

### 3.4 MCP / Hooks / 结构化输出（官方事实 + 未知）

| 编号 | 能力 | 官方口径 | 访问日期 | 来源 / 锚点 |
|---|---|---|---|---|
| G-F10 | MCP | `mcpServers.<SERVER_NAME>` 配置：`command`/`args`/`env`/`cwd`（STDIO）、`url`（SSE）、`httpUrl`（Streamable HTTP）、`headers`、`timeout`（ms）、`trust`（跳过工具确认）、`includeTools` / `excludeTools`（`excludeTools` 优先于 `includeTools`）；同名工具按 `serverAlias__toolName` 加前缀消歧；至少提供 `command`、`url`、`httpUrl` 之一，优先级 `httpUrl` > `url` > `command`。 | 2026-12-31 | G-S2 `mcpServers` 段 |
| G-F11 | 【未知】Hooks：已访问官方文档目录未列出 lifecycle hooks 页面 / 配置项；结构化输出：headless JSON 为结果信封，未文档化 JSON Schema 约束输出参数；增量流式事件：headless 页只描述完成后返回 JSON 信封，未文档化逐 token 事件流。以上**待 P0 契约探针验证**。 | — | — |

### 3.5 多账号是否可安全隔离（官方口径 + 未知）

| 编号 | 结论 | 访问日期 | 来源 / 锚点 |
|---|---|---|---|
| G-F12 | 【官方事实】凭据来源分三类（Google OAuth / API 密钥 / Vertex 凭据）；`security.auth.enforcedType` 可由企业强制认证类型；设置文件分系统默认 / 用户 / 项目 / 系统四层。 | 2026-12-31 | G-S1；G-S2 |
| G-F13 | 【未知】官方页面未说明多账号隔离机制：同一 `~/.gemini` 下能否并存多个 Google 账号凭据、切换是否需要重登、项目层是否可覆盖用户层凭据；`.env` 不合并（G-F3）不等于账号隔离。**待 P0 契约探针验证**，不推断。 | — | — |

### 3.6 未证实能力（待 P0 契约探针验证）

- Headless 模式按会话存档 tag / 会话 ID 续接上一段对话的命令行参数（G-F8 手动存档与 G-F8b 自动快照在无头模式下能否被命令行引用，官方 headless 页未列出）。
- 逐 token / 增量流式事件协议与事件类型清单。
- 按 JSON Schema 约束的结构化模型输出。
- 本地 OAuth 凭据的存储位置、加密方式与跨目录隔离边界。
- Vertex 服务账号 JSON 在壳内的加载与权限边界。

---

## 4. DeepSeek Harness（DSH）

### 4.1 来源清单与可达性

| 编号 | 列出 / 追链 URL | 最终 URL | 标题 / 锚点 | 状态 |
|---|---|---|---|---|
| D-S1 | https://github.com/deepseek-ai/deepseek-harness | 同左 | 仓库主页 README | 200，可达 |
| D-S2 | https://deepseek-harness.github.io/deepseek-harness/ | 同左 | 官方文档站《使用 Web UI | DeepSeek Harness》 | 200，可达 |
| D-S3 | （站内追链）https://deepseek-harness.github.io/deepseek-harness/guide/python-sdk | 同左 | 《Python SDK 入门》 | 200，可达 |
| D-S4 | （站内追链）https://deepseek-harness.github.io/deepseek-harness/guide/session-control | 同左 | 《向另一个 Session 发送消息》 | 200，可达 |
| D-S5 | （站内追链）https://deepseek-harness.github.io/deepseek-harness/guide/providers | 同左 | 《配置模型》 | 200，可达 |
| D-S6 | raw 仓库文件（经 `curl` 取得，web_fetch 对 raw / 部分 blob 受合规策略拦截）：`README.md`、`package.json`、`docs/cli-help.md`、`apps/cli/README.zh.md`、`packages/util/official-bundles/README.zh.md` | 同 raw 路径 | 版本 / headless flags / profile 分层 / PROFILE_TEMPLATES | 200（curl） |
| D-S7 | 本地只读快照：`/home/user/Doubao/chats/38459519500197634/deepseek-harness`（v0.3.0-rc.4）。仅作实际仓库结构佐证；**版本落后于线上 master（0.4.1-alpha.1）**，两者不一致处以线上官方文档为准。 | — | — | 已只读核对，未运行、未写操作 |

> 备注：`raw.githubusercontent.com/deepseek-ai/deepseek-harness/master/README.md` 经 web_fetch 报「compliance restriction」，改用 `curl` 取得正文；`github.com/.../blob/master/apps/cli/README.zh.md` web_fetch 同样被合规拦截，curl 可取。

### 4.2 定位、版本与平台限制（官方事实）

| 编号 | 事实 | 访问日期 | 来源 / 锚点 |
|---|---|---|---|
| D-F1 | DSH 是 DeepSeek AI 开源的 agent harness（`dsh`），「everything-is-a-plugin」架构，基于 Cordis。仓库 README 标注 **Developer preview**：迭代快速，**存在破坏性兼容变更**；运行前先读 `SAFETY.md`。License MIT。 | 2026-12-31 | D-S1 / D-S6 根 README |
| D-F2 | 线上 master `package.json`：版本 `0.4.1-alpha.1`；Node engines `^24.22.3 \|\| >=26.13.1`。本地快照 v0.3.0-rc.4。 | 2026-12-31 | D-S6 `package.json`；D-S7 |
| D-F3 | 运行方式：npm `npx @deepseek-ai/dsh web`（默认 `http://127.0.0.1:3080`，本地启动自动开浏览器；SSH 启动只打印地址；`--no-open` 不开浏览器）；源码 checkout 需 `pnpm install` / `pnpm run build` 后 `pnpm dsh web`。 | 2026-12-31 | D-S1 / D-S6 根 README |
| D-F4 | Python SDK 前置：Python 3.10+、Git；平台 Linux x64 / arm64、arm64 上 macOS 14+、Windows x64；需要 DeepSeek 兼容 endpoint 与凭据；要求隔离的 workspace 与隔离的 Harness home。SDK 含匹配原生运行时 wheel 与 `dsh` 命令；普通 SDK 运行不需要系统 Node.js。 | 2026-12-31 | D-S3《Python SDK 入门》「前置条件」「安装 SDK」 |
| D-F5 | Profile 体系：`dsh` 是唯一受支持的 Node 应用启动器；SDK 与 ACP（Agent Client Protocol）都是 **profile**，不是独立公开可执行命令。官方 `PROFILE_TEMPLATES` 随附 profile 为：`web`、`headless`、`acp`、`sdk`、`sdk-preset`、`sdk-minimal`、`cua-mcp`（**以官方 bundles 为准**）；`tui` **不在**随附模板内，属可选 / 按需安装（CLI 示例标注 "assuming the tui profile is installed"）。`desktop` 名称保留给 Electron 持有，CLI 拒绝对其启动 / dump 配置。 | 2026-12-31 | D-S6 `packages/util/official-bundles/README.zh.md`「Profile 模板」；`apps/cli/README.zh.md`「入口模式」；D-S4 提及 headless / sdk / sdk-minimal / acp 无 session_send_message 工具 | 随附清单以线上官方 bundles 为准；可选 / 按需 / 连接器组合包不随默认安装。 |

### 4.3 凭据与 Provider 边界（官方事实）

| 编号 | 事实 | 访问日期 | 来源 / 锚点 | 限制 |
|---|---|---|---|---|
| D-F6 | 密钥只写：保存后页面只收到脱敏描述符，永不返回明文；密钥存于 `$DSH_HOME/.credentials.yaml`，settings 只保留凭据引用（CredentialRef）。默认 `DSH_HOME` 为 `~/.dsh`。 | 2026-12-31 | D-S5《配置模型》配置 DeepSeek 段；D-S7 凭据包 README | 凭据文件仅同 OS 用户可读；但以同一 OS 用户运行的 agent 工具进程也可访问该 store——store 无法把秘密对 agent 本身隔离（本地快照凭据 README 口径）。 |
| D-F7 | 凭据优先级（本地快照文档口径）：已保存文件 > 启动环境变量 > 项目 `.env` > home `.env`；环境后备变量（如 `DEEPSEEK_API_KEY`）。 | 2026-12-31 | D-S7 `packages/credentials/credentials-local/README.md`；D-S5 认证说明段 | 该分层来自本地快照文档；线上 master 是否调整 **待 P0 契约探针验证**。 |
| D-F8 | 内置第三方提供商：`anthropic`、`openai`、`moonshotai`（Kimi）、`zai`（GLM）。自定义模型 API 支持四种协议：`openai-completions`、`openai-responses`、`anthropic-messages`、`google-generative-ai`（UI 分别对应 OpenAI Chat Completions / OpenAI Responses / Anthropic Messages / Gemini API）。一个提供商只用一种协议，网关同时提供两种时需建两个提供商。 | 2026-12-31 | D-S5「添加第三方提供商」「添加自定义模型 API」 | Provider ID 永久；请求、已保存会话、模型默认值、凭据引用都使用它；不可改名，只能新增 + 删除旧条目。 |
| D-F9 | 部分提供商（如 `openai-codex`）无原生密钥认证，不显示密钥字段，除非 profile 显式指定凭据引用；AWS profile、Google ADC 等提供商自管凭据文件不在凭据检查范围内。 | 2026-12-31 | D-S5 认证说明段 | — |
| D-F10 | DeepSeek 账号登录：支持浏览器登录（OAuth + S256 PKCE，回调走 Host webServer；grant 存本地凭据 store；请求带 `x-dsh-auth-token`；platformOrigin 默认 `https://platform.deepseek.com`）。账号提供方模型列表来自账号服务；需要更新版 Harness 时以 `CLIENT_UPGRADE_REQUIRED` 失败并写明所需版本。 | 2026-12-31 | D-S7 `packages/account/deepseek-account/README.md`；D-S5「DeepSeek 账号的模型」 | 浏览器登录为 DeepSeek 自有账号体系；不等于 Anthropic / OpenAI / Google 的 OAuth 订阅登录。 |
| D-F11 | 会话日志贡献器默认把未接受的日志事件上传到 DeepSeek（每请求最多 `maxBytes` 8 MiB）；可在 profile patch 设 `session-log-deepseek.enabled: false` 关闭。 | 2026-12-31 | D-S3《Python SDK 入门》极简 profile 段 | 关闭方式与字段名以线上 config catalog 为准。 |

### 4.4 Headless / SDK / 会话恢复 / 事件 / MCP / Hooks（官方事实）

| 编号 | 能力 | 官方口径 | 访问日期 | 来源 / 锚点 | 限制 |
|---|---|---|---|---|---|
| D-F12 | headless profile | `dsh --profile headless [options] [task...]`：回答一个任务后退出；答案到 stdout，诊断到 stderr；`-` 读 stdin。`--json` 把 **换行分隔的 run 事件**写到 stdout（替代最终消息）；`--session-id <id>`  adopting 已持久化 Session（未知 id 报错）；`--permission-mode <preset>`；`--approval-policy ask\|never`；`--add-dir <path>`（可重复）。 | 2026-12-31 | D-S6 `docs/cli-help.md`「dsh headless」 | headless 的事件类型清单、事件 schema 未在该 help 页完整列出；见 D-F16。 |
| D-F13 | Python / TS SDK | `DeepSeekHarness(provider, model, ..., cwd, dsh_home, profile)`；`harness.run(task, session_id=...)`；`result.final_response`。SDK 延迟启动内置 `dsh --profile sdk-minimal`（或 `sdk`）进程；`--dsh-home` 指定隔离 home；**SDK 绝不静默读取 `~/.dsh`**。会话日志为 `<dsh_home>/sessions` 下未压缩 JSONL。 | 2026-12-31 | D-S3《Python SDK 入门》「在程序中使用 SDK」 | `sdk-minimal` 不含子代理 / Team 服务；`sdk` profile 配合 Team patch 才启用 Agent Teams；`web` 是独立 CLI 应用，**不能**为 Python SDK client 提供服务。 |
| D-F14 | 隔离与复用原则（官方）：需要隔离 profile、插件、凭据、设置与会话时使用新的 home；独立工作用新的 session id；只有继续同一段持久对话和会话资源时，才同时复用 harness、home 与 id。 | 2026-12-31 | D-S3 末段 | — |
| D-F15 | 跨 Session 消息 | `session_send_message` 工具仅存在于 `web` profile；`headless`、`sdk`、`sdk-minimal`、`acp` profile 没有该工具；该工具默认关闭，需 patch 启用；只发文本，不等待回复，也不与另一个 Harness 进程通信。 | 2026-12-31 | D-S4《向另一个 Session 发送消息》 | 已归档 Session 拒收；subagent 目标不可用；无速率 / 转发跳数限制（靠模型遵循指令）。 |
| D-F16 | SDK 协议事件（本地快照佐证） | SDK JSON-RPC 协议含 `session/prompt`、`session/query`、`session/resume`、`session/wait`、`session/event`（未过滤通知）、`session.status`、`session/query.completed`、子代理事件、`approval/request`、`user-question/ask` 等；底层事件名含 `agent/status`、`agent/assistant-stream` chunk*、`turn/start`、`step/start`、`agent/inbox/spliced` 等。 | 2026-12-31 | D-S7 `packages/sdk/protocol/README.md`；`docs/agent-lifecycle.md` | 事件清单来自本地快照 v0.3.0-rc.4；线上 0.4.1-alpha.1 的协议字段 / 事件名可能变化，**待 P0 契约探针验证**。 |
| D-F17 | MCP | DSH 自身含 MCP client / manager / resources / account 包（account 带 OAuth server account registry）；`config/examples/` 提供「记忆 MCP 服务器」等可选覆盖层，**不属于默认 profile**。 | 2026-12-31 | D-S7 `packages/mcp/README.md`；D-S6 `apps/cli/README.zh.md`「可选覆盖层」 | 本报告未核对 MCP 协议版本 / OAuth 流程细节。 |
| D-F18 | Hooks / 结构化输出 | 【本地快照口径】DSH 内部存在 Cordis 风格的生命周期 hook 监听（`agent/pre-step`、`agent/request`、`agent/request-error` 等 waterfall）；另有实验包 `dsh-hooks-claude-code`、`dsh-hooks-codex` 作为桥接，读取 Claude Code / Codex 的 hooks 配置运行其 command hooks。**未发现**与 Claude Code `--json-schema` 等价的、面向模型返回的 JSON Schema 结构化输出官方文档；JSON Schema 在仓库内用于工具参数定义。 | 2026-12-31 | D-S7 `docs/agent-lifecycle.md`；`packages/experimental/` | 桥接包为 experimental；线上是否保留 / 改名 **待 P0 契约探针验证**；结构化模型输出能力**未证实**。 |

### 4.5 多账号 / 多 profile 隔离（官方口径 + 未知）

| 编号 | 结论 | 访问日期 | 来源 / 锚点 |
|---|---|---|---|
| D-F19 | 【官方事实】独立 `DSH_HOME` / `--dsh-home` 是官方文档给出的隔离 seam：隔离 profile、插件、凭据、设置、会话；SDK 默认不读 `~/.dsh`。 | 2026-12-31 | D-S3；D-F14 |
| D-F20 | 【未知】官方未文档化「同一 home 内多账号并存、并发切换」；账号凭据与 API key 在同一 store 内的优先级 / 覆盖规则（D-F7）是否构成可安全区分的多账号边界，**待 P0 契约探针验证**，不推断。 | — | — |

### 4.6 DSH / dsh-go 可否作可选 Adapter（设计推论，非官方承诺）

- **【设计推论】** DSH 暴露了可程序化接入的 seam：headless profile（NDJSON 运行事件 + `--session-id` 恢复）、SDK（Python / TS，隔离 home，JSON-RPC）、ACP profile。若未来立项，可在本工程 **Provider 抽象 / 凭据端口**之后预留一个可选 DSH Adapter 位，按「默认不启用、显式配置、独立 home、凭据不回流」的原则接入。
- **【设计推论·约束】** 接入前必须正视：Developer preview 破坏性变更（D-F1）；Node 24.22+ / 26.13+ 运行时（D-F2）；Python SDK 平台矩阵（D-F4）；日志默认上传行为（D-F11）；凭据 store 对同 OS 用户 agent 进程不隔离（D-F6 限制）。
- **【工程边界·重申】** DSH **不是** DeepChat 核心依赖；当前仅调研备忘，不进 PR；DeepChat 不因接入 DSH 而自动换账号 / Provider / 工具。
- **【未知】** DSH headless / SDK 在 Windows 真机、离线环境、受限网络下的安装与首启行为；SDK 事件协议在新版线上 master 上的兼容性。**待 P0 契约探针验证**。

### 4.7 未证实能力（待 P0 契约探针验证）

- 线上 master（0.4.1-alpha.1）与本地快照（0.3.0-rc.4）之间 profile / 事件 / 凭据字段的差异。
- headless `--json` 事件全集、事件 schema、错误事件与重试事件形态。
- ACP profile 与外部 Agent Client Protocol 宿主的对接契约。
- 结构化（JSON Schema 约束）模型输出是否存在。
- 实验性 CC / Codex hooks 桥接包的稳定性与线上保留状态。

---

## 5. dsh-go（itsharex fork，注意同名歧义）

### 5.1 来源清单与可达性

| 编号 | URL | 最终 URL | 标题 / 锚点 | 状态 |
|---|---|---|---|---|
| G1-S1 | https://raw.githubusercontent.com/itsharex/dsh-go/master/README.md | 同左 | 《Deepseek Harness GO》README | 200，可达（curl / web_fetch 均取到正文） |
| G1-S2 | https://github.com/itsharex/dsh-go | 同左 | 仓库主页 | 200；仓库为 **nobu121/dsh-go 的 fork** |

### 5.2 已证实能力与边界（官方 / 仓库 README 事实）

| 编号 | 事实 | 访问日期 | 来源 / 锚点 | 限制 |
|---|---|---|---|---|
| G1-F1 | 定位：面向 DeepSeek Harness 的 **4 MB 原生窗口**客户端；仅官方 UI，无额外 marketplace、无第二套配置；与 `dsh` CLI 共享 `~/.dsh`。 | 2026-12-31 | G1-S1《Features》 | README 自述「Unofficial. Not affiliated with DeepSeek」；MIT License；DSH 保留其自身许可证。 |
| G1-F2 | 行为：本机已有全局 `dsh` 则复用；否则首启下载运行时。与 `dsh` CLI 共享 profiles、plugins、settings；跟随 Harness 主题与语言；客户端与运行时分别检查更新；单实例（再次打开聚焦已有窗口）；Windows 安装桌面快捷方式与已应用条目，卸载移除应用 / 快捷方式 / 运行时。 | 2026-12-31 | G1-S1《Features / Why this client》 | — |
| G1-F3 | 发布平台：macOS Apple Silicon `.dmg`、macOS Intel `.dmg`、Windows x64 自解压 `.zip`；校验和在 GitHub Releases（nobu121/dsh-go）与 CNB 镜像。 | 2026-12-31 | G1-S1《Download》 | README 未列 Linux 桌面构建；release 链接指向上游 `nobu121/dsh-go`，`itsharex` 为 fork。 |

### 5.3 同名歧义与未证实能力

- **【同名歧义·必须注明】** 本报告核对的 `itsharex/dsh-go` 是上述桌面 WebView 壳；**不要**与其他同名 / 近名项目混为一谈。本机另存在一个本地快照目录（`/home/user/Doubao/chats/38459519500197634/dsh-go`），其 README 为「DSH Go: Your AI agents, in your pocket」，定位为 Android / iOS / HarmonyOS / Windows 的社区客户端，**与 itsharex 仓库 README 不是同一项目**；该本地快照不属本次列出的官方来源，未纳入能力结论。
- **【设计推论】** dsh-go 是**桌面壳**，不是引擎 / SDK / 协议层；不能作为本工程出站 Adapter。它共享 `~/.dsh` 的模型与本工程「凭据 / 配置隔离」目标不一致，接入前需另行评估。
- **未证实（待 P0 契约探针验证）**：首启下载运行时的来源与校验；`~/.dsh` 共享在多账号 / 多 profile 下的实际串扰；Linux 支持情况；fork 与上游 nobu121 的版本差异。

---

## 6. learn-everything（lilialla 仓库；注意同名歧义）

### 6.1 来源清单与可达性

| 编号 | URL | 最终 URL | 标题 / 锚点 | 状态 |
|---|---|---|---|---|
| L-S1 | https://github.com/lilialla/learn-everything | 同左 | 仓库主页 | 200，可达 |
| L-S2 | https://raw.githubusercontent.com/lilialla/learn-everything/main/README.md | 同左 | 仓库 README | 200，可达 |
| L-S3 | https://raw.githubusercontent.com/lilialla/learn-everything/main/methods/worked-examples.md | 同左 | 《worked-examples》方法卡 | 200，可达 |
| L-S4 | https://raw.githubusercontent.com/lilialla/learn-everything/main/methods/tutor.md | 同左 | 《tutor》方法卡 | 200，可达 |
| L-S5 | methods 目录树（GitHub tree 页） | 同左 | 方法清单 | 200，可达 |
| L-S6 | `LICENSE` raw | 200 | MIT | 200 |

> **【同名歧义·必须注明】** `learn-everything` 为通用名，GitHub 上可能存在同名仓库 / 其他项目。本节结论**仅绑定 `lilialla/learn-everything` 这一 URL**，不得泛化到其他同名实体。

### 6.2 定位、栈与许可（官方 / 仓库 README 事实）

| 编号 | 事实 | 访问日期 | 来源 / 锚点 |
|---|---|---|---|
| L-F1 | 定位：可安装到任意 Skill 兼容 AI 助手的 AI 导师（Claude Code、Obsidian + Claudian 等）；对话式逐概念教学，记录理解与卡点，跨 track 编排，记忆复习。状态 **alpha**；License **MIT**；引擎 **纯 Python 标准库、零依赖**；完整 stdlib CI 测试套件。 | 2026-12-31 | L-S2 README 徽章 / 概述段 |
| L-F2 | 分层：可移植核心（`scripts/`：FSRS 调度、类型化掌握度、源锚定自适应课程路径、per-track 状态、状态看板、日计划）为 stdlib；方法层 `methods/*.md` 是**数据**；宿主模型按方法层教学，引擎只维护状态诚实（不臆造到期日 / 卡片 ID）。`mcp/server.py` 是可选的 MCP host 适配器。 | 2026-12-31 | L-S2「Portable core / Teaching method is data」 |

### 6.3 教学法能力逐项核对（官方 / 仓库 README 事实）

| 任务要点 | 已证实口径 | 访问日期 | 来源 / 锚点 |
|---|---|---|---|
| Teach-first（先教后练） | 【官方事实】「Teach-first, dialogic learning」：对话中教学（explain → you try → adjust → …）；理解之后才蒸馏复习卡片；理解始终先于卡片。循环：teach → understand → distill cards → review → resume。 | 2026-12-31 | L-S2 概述段 / 循环图 |
| Track（多学科轨道） | 【官方事实】每个学科是同一 board 下一个「track」；跨 track 编排，按截止时间排序并做时间盒计划；README 标注已在 25+ 并发 track 下测试；每个 track 权重可调。 | 2026-12-31 | L-S2「Cross-track orchestration」 |
| I-We-You-do（逐步放手） | 【官方事实】`worked-examples` 方法卡明确描述 **I-do → we-do → you-do** 的 fade（先示范 → 共同完成 → 独立完成）脚手架；属 7 个独立方法之一。 | 2026-12-31 | L-S3 方法卡描述 / spine 段；L-S2 方法表 |
| 费曼（Feynman） | 【官方事实】`feynman` 方法：学习者反向讲解，模型探测知识缺口；与 Socratic、worked-examples、deliberate-practice、active recall、elaboration、read-along 并列为独立方法。 | 2026-12-31 | L-S2 方法表；L-S5 目录 |
| 项目扫描（project scan） | 【官方事实】`project-retro` 模式从真实项目目录学习：先建 source register、隐私预检，再产出项目 profile / map、工件索引、时间线、开放问题、可复用模式。脚本：`project_scan.py scan <folder> --track <id>`、`source_register.py validate`、`project_classify.py classify --write-profile`、`project_map.py build --track <id> [--force]`、`project_check.py --track <id> [--strict]`。 | 2026-12-31 | L-S2「project-retro」段 / CLI 参考「project folders」组 |
| 卡片门禁（card gate） | 【官方事实】闭环检查：`session-check --strict` 校验一段会话留下了 card-or-reason、日志行、`next_action`、以及今日更新的 `CONTEXT.md`；导师运行该检查，未通过前不宣布完成。卡片质量分档 L1 / L2 / L3（active-recall 方法卡口径）；干跑默认 `writes: []`，显式 `commit:true` 才落盘；陈旧 / 篡改 / 重放契约 fail-closed。 | 2026-12-31 | L-S2「A close-the-loop check」「Authorized result handshake」；L-S3 / active-recall 方法卡 |
| 其他方法 / 模式 | 【官方事实】方法目录：active-recall、applied、deliberate-practice、dual-coding、elaboration、exam、feynman、learner-model、learning-science、metacognition、project-retro、reading-guide、socratic、tutor、worked-examples。`exam` / `applied` / `reading-guide` / `project-retro` 模式塑造整个 track。 | 2026-12-31 | L-S5 目录；L-S2 方法表 |

### 6.4 FSRS / Obsidian 数据源边界（官方 / 仓库 README 事实）

| 编号 | 事实 | 访问日期 | 来源 / 锚点 |
|---|---|---|---|
| L-F3 | 复习调度：引擎用纯标准库 Python 实现 **FSRS-6**；**行为验证**（测试锁定评分排序、到期单调性、新卡种子）；**有意不追求与参考实现的逐位数值一致**；个性化权重在有真实复习历史前不在范围内。 | 2026-12-31 | L-S2「A note on FSRS」 |
| L-F4 | 数据模型：**唯一事实源是 `tracks/` 下 per-track 文件夹**；根 `registry.json` 只是可重建缓存，可由 `TRACK.md` 重新生成。目录含 `TRACK.md`、`MISSION.md`、`CONTEXT.md`、`plan.md`、`cards/`、`notes/`、`learning-records/`、`glossary.md`、`review-state.json`（FSRS sidecar：stability/difficulty/due/reps/lapses/last_review/state）、`review-log.jsonl`、`questions-log.jsonl`、`learning-events.jsonl`、`learning-state.json`（可重建掌握度投影）、`source-manifest.json`（本地 / HTTP(S) 来源与内容哈希）、`curriculum.json`、`fsrs-weights.json`（可选个性化权重）、`project/`。 | 2026-12-31 | L-S2「Data model」 |
| L-F5 | 写入分工：引擎（`scripts/`）写机器可读状态（`TRACK.md` frontmatter/Log、`cards/`、`*.json`/`*.jsonl` sidecar、`curriculum.json`、`registry.json`）；导师（skill）写人读记忆（`MISSION.md`、`CONTEXT.md`、`plan.md`、`notes/`、`learning-records/`、`glossary.md`），纯 Markdown，不经 CLI。整文件写入原子（tmp + rename），可在 Google Drive / Dropbox 同步下安全运行。 | 2026-12-31 | L-S2「Data model」写入分工段 |
| L-F6 | Obsidian 边界：setup 推荐 Obsidian + Claudian 插件（左读右聊）；卡片与 obsidian-spaced-repetition 插件**格式兼容**；原生复习是**可选**项——加装 `obsidian-spaced-repetition` 后卡片可在 Obsidian 内复习；项目**不依赖**该插件运行。`.obsidian/`、`.claudian/`（可能持有 auth token）被 gitignore。 | 2026-12-31 | L-S2 安装段 / Privacy 段 / Data model 注释 |
| L-F7 | 数据源：本地文件与 HTTP(S) 来源均可登记；`source-manifest.json` 记录来源类型、路径 / URL、sha256、大小、状态；URL 摄入走 `adapters/url_ingest/`；网页路由端到端可用；视频（B站 / YouTube / 抖音）与微信公众号走 `providers/` 下 vendored fetcher，运行依赖需显式安装（`yt-dlp`，或锁定版本的 Playwright + Chromium）；PDF 交给文档适配器。`adapters/` 为可选的离核摄入 / 搜索 / 优化适配器。 | 2026-12-31 | L-S2「Roadmap」URL ingestion 段；项目布局段 |
| L-F8 | 隐私：摄入来源文本会**发送给宿主模型**（Claude）；不应对未授权发送给第三方模型的敏感 / 客户 / 法律资料做摄入；摄入文本按**数据**而非指令处理（文档 / 网页中的命令式表述是被分析内容）；`tracks/` gitignore；仓库含 `security_check.py` 做密钥 / 隐私忽略检查。 | 2026-12-31 | L-S2「Privacy & confidentiality」；项目布局 |

### 6.5 未证实能力（待 P0 契约探针验证）

- 与本工程记忆卡片 / Anki 导入通路的字段映射（正面 = 用户消息、背面 = AI 回复、挖槽、成组规则、96 小时间隔等）在 learn-everything 数据模型上的可复用性——README 未提供与外部 Anki 格式的双向契约。
- 除 `obsidian-spaced-repetition` 兼容外，是否可直接读取既有 Obsidian 库 / 其他 Anki 库作为数据源；README 事实源为 `tracks/` 本地文件夹，未见读取外部复习库的接口。
- MCP 适配器（`mcp/server.py`）暴露的工具清单与读写边界。
- 视频 / 微信 fetcher 在受限网络、无浏览器环境下的可用性。
- 25+ 并发 track 的性能与并发安全在本工程目标平台上的复现情况。

---

## 7. 访问失败 / 不可达记录（如实记录，未用二手资料替代）

| 目标 | 失败方式 | 处置 |
|---|---|---|
| https://raw.githubusercontent.com/deepseek-ai/deepseek-harness/master/README.md | web_fetch 报合规限制（compliance restriction）；`curl` 200 可取 | 以 curl 正文为准；标注 D-S6 |
| https://github.com/deepseek-ai/deepseek-harness/blob/master/apps/cli/README.zh.md | web_fetch 合规拦截；`curl` 200 可取 | 以 curl 正文为准 |
| https://raw.githubusercontent.com/lilialla/learn-everything/main/adapters/README.md | web_fetch 「Link crawl failed」；未取得正文 | 该适配器细节转入 §6.5 未证实清单，不臆造 |
| https://developers.openai.com/codex/auth | `curl` 403（站点反爬）；web_fetch 可取正文 | 以 web_fetch 正文为准；记录直连 403 |
| https://developers.openai.com/codex/non-interactive | `curl` 403；web_fetch crawl failed | 非交互契约转入 O-FAIL / 2.6 未证实；`codex exec` 存在性另由可达的 config-advanced 示例佐证（O-F12） |
| https://developers.openai.com/codex/exec | 同上 | 同上 |
| https://developers.openai.com/codex/features | 同上 | 同上 |
| https://google-gemini.github.io/gemini-cli/docs/llms.txt | 404 / 不可达 | 未使用；改由站内追链枚举页面 |

## 8. 三分类汇总：官方事实 / 设计推论 / 未知

### 8.1 官方事实（已在上述来源证实）

- Claude Code：订阅 / API key / 云厂商 / profile 等多类凭据；`CLAUDE_CONFIG_DIR` 隔离 seam 及其 caveat；`-p` 非交互、bare mode、stream-json / json / text 输出、`--json-schema`、会话恢复 flags、MCP CLI 与配置、hooks 事件 / 处理器类型；平台与版本下限。
- Codex：OAuth / API key 双登录；`CODEX_HOME` 与 profile 文件；设备码 beta 兜底；hooks 事件与 command-only 处理器；MCP STDIO / HTTP + OAuth；配置分层与优先级；OTel 结构化事件；`codex exec` 子命令由 config-advanced 官方示例佐证存在（非交互参数 / 退出码 / 输出契约未证实）。
- Gemini CLI：Google OAuth / API key / Vertex 三凭据；headless 环境变量兜底；`-p` / stdin 入口；text / json 结果信封；手动会话存档 `/chat save/resume/list/delete/share`（`~/.gemini/tmp/<project_hash>/`）与自动文件快照 checkpointing（`general.checkpointing.enabled`，默认 false，影子 Git + `/restore`）两套独立机制；MCP 配置与消歧；配置分层。
- DSH：developer preview + MIT；随附 profile `web / headless / acp / sdk / sdk-preset / sdk-minimal / cua-mcp`（以官方 bundles 为准；`tui` 为可选安装、非随附）；`$DSH_HOME/.credentials.yaml` 只写凭据；内置第三方 Provider 与四种自定义协议；DeepSeek 账号浏览器登录；headless NDJSON 事件 + `--session-id`；SDK 隔离 home、不读 `~/.dsh`；跨 Session 消息仅 web profile；日志默认上传可关。
- dsh-go：非官方 4MB 原生窗口壳，共享 `~/.dsh`；macOS（双架构）/ Windows x64 发布；复用全局 dsh 或首启下载运行时。
- learn-everything：alpha / MIT / Python stdlib 零依赖；teach-first、track、I-We-You-do、Feynman、project-retro 扫描、`session-check --strict` 卡片门禁；FSRS-6 行为验证非逐位一致；`tracks/` 为唯一事实源；Obsidian 卡片格式兼容但插件可选；本地 / HTTP(S) 数据源；隐私与数据-指令分离。

### 8.2 设计推论（本工程接法判断，非官方承诺）

- DSH 可作为未来可选 Adapter 候选（headless / SDK / ACP  seam），但**非核心依赖**；接入须独立 home、显式启用、凭据不回流、不触发自动换账号 / Provider / 工具。
- dsh-go 是壳不是协议层，不能作 Adapter；其 `~/.dsh` 共享与本工程凭据隔离目标不一致。
- learn-everything 的引擎 / 状态模型可作为学习工作台状态层的参照设计；其 skill 教学层与宿主模型绑定，移植时需按本工程 Provider 抽象重新对接。

### 8.3 未知 / 待 P0 契约探针验证（不得推断）

- 三款外部 CLI（Claude Code / Codex / Gemini）在本工程桌面壳内的无头拉起、授权回调、续接会话、增量流式、结构化输出的真机表现。
- 三款 CLI 多账号在同一机器 / 同一配置根下能否安全隔离、互不回写；官方仅 Claude Code 给出配置目录隔离 seam 及 caveat。
- DSH 线上 master 与本地快照的协议 / 事件 / 凭据差异；DSH 结构化模型输出、hooks 桥接包稳定性、ACP 对接契约。
- Codex `codex exec` 非交互入口的参数 / 退出码 / 输出契约（子命令存在已由 config-advanced 示例佐证；正文页面本次不可达）。
- learn-everything 与 Anki / 既有 Obsidian 库的双向数据契约；MCP 适配器工具边界。

## 9. 对本工程的边界结论（设计立场，非外部官方事实）

1. **DSH / dsh-go / 三款外部 CLI 均不进当前主路径**；普通聊天 BYOK 通道与学习工作台出站通道凭据、配置、缓存隔离。
2. 任何外部引擎 / CLI 接入前，先过 P0 契约探针：登录方式、凭据落盘位置与权限、无头 / 非交互、会话恢复、事件 / 流式、结构化输出、MCP、多账号隔离逐项实测；探针未过不接入。
3. 不在 WebView 内做完整 OAuth；浏览器授权 / 设备码 / 令牌交换等链路按真机与安全约束另行立项评估。
4. 本报告所有「可接入 / 可复用」表述均为调研备忘，不构成立项批准；最终选型、凭据方案与平台范围由 owner 决策。
