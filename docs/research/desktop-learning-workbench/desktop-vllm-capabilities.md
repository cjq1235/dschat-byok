# 桌面学习工作台：Tauri 2 边界、本地 Runtime 边界与 vLLM 官方能力调研

> 调研日期：2026-12-31（Asia/Shanghai）
> 调研性质：仅做官方一手来源核对与设计建议；**未写代码、未运行第三方仓库代码、未真实登录任何系统、未读取或打印任何凭据、未做任何 git 写操作**。
> 证据口径：下文每条事实均标注访问日期、最终 URL、标题/锚点、适用范围与限制；未能由官方文档证实或需在目标机实测的项，一律标注 **「待 P0 契约探针验证」**。
> 未验证声明：本次未在本机实测 Tauri 2 打包/侧车行为、未实测 Go 独立 Runtime、当前未取得可用 GPU 验证证据、未接触真实 vLLM 服务；文档中任何“可跑通”表述均为官方文档口径，不代表本工程已验证闭环。
> R1 L6 复核记录（2026-12-31，Asia/Shanghai）：本轮重新访问 `https://v2.tauri.app/security/permissions/` 与 `https://v2.tauri.app/security/scope/`，复核 T-F4 / T-F5 / T-F15 的 deny 优先、identifier 形式、scope 组合与实现侧二次校验口径；T-F5 无错误，T-F4、T-F15 按原文补全细节（见对应行“适用范围与限制”列）。未改动其他文件。

## 0. 设计输入（来自任务设定，非调研结论）

- PC 端复用现有 Web UI；外层为 **Tauri 2 薄壳**；另起一个 **独立 Go Learning Runtime**，负责 Git / worktree / PTY / CLI / WSL / Docker / SSH 等本地与远程编排。
- 该 Runtime 与普通聊天的 BYOK Provider 通道**凭据与配置分离**，不互相读写。
- vLLM 候选优先方向为 **远程 Linux GPU**；目标机兼容 GPU 可另案同等真实验收；当前未取得可用 GPU 验证证据，无 GPU 或无证据**不宣称完整闭环**，证据达标前不闭环；CPU / WSL 仅作开发或轻量验证口径。

## 1. 事实调研：Tauri 2 能力与授权边界

### 1.1 Capabilities / Permissions / Scope 总览

| 编号 | 事实（官方文档口径） | 访问日期 | 来源 URL / 标题 / 锚点 | 适用范围与限制 |
|---|---|---|---|---|
| T-F1 | Capability 定义“哪些权限授予哪些 window/webview”；权限可按窗口或 WebView 粒度约束；同属多个 capability 的窗口会**合并**各 capability 的安全边界与权限。capability 文件位于 `src-tauri/capabilities`（JSON/TOML）。 | 2026-12-31 | https://v2.tauri.app/security/capabilities/ —《Capabilities \| Tauri》，锚点 `Overview` / `Security Boundaries` | Tauri 2 桌面与移动通用。文档同时明确：该边界**不**防范 Rust 侧恶意/不安全代码、过宽的 scope 配置、命令实现内错误的 scope 检查、Rust 代码主动绕过、系统 WebView 0day/1day、供应链或开发者机器被入侵。 |
| T-F2 | Capability 可通过 `platforms` 数组限定到 `linux` / `macOS` / `windows` / `iOS` / `android`；默认作用于全部目标平台。 | 2026-12-31 | https://v2.tauri.app/security/capabilities/ — 锚点 `Target Platform` | 同上。平台限定只是配置层收敛，不替代命令实现侧的校验。 |
| T-F3 | **远程来源访问默认关闭**：API 默认只允许随应用打包的代码调用；需在 capability 中用 `remote.urls` 显式放行特定来源。文档提示：在 Linux 与 Android 上，Tauri 无法区分来自内嵌 `<iframe>` 与窗口自身的请求，使用该能力需谨慎。 | 2026-12-31 | https://v2.tauri.app/security/capabilities/ — 锚点 `Remote API Access` | 本工程 Web UI 为本地打包产物，设计上不应配置任何 `remote.urls`。 |
| T-F4 | Permission 是命令显式特权的描述：可启用/拒绝命令、定义 scope，或两者组合；权限必须被 capability 引用后，才授予/拒绝到具体窗口或 WebView。标识符形式：`<name>:default`（插件/应用默认权限）、`<name>:<command-name>`（单命令）；`name` 为 crate 名去掉 `tauri-plugin-` 前缀，引用应用自身权限时无需前缀；标识符限 ASCII 小写 `[a-z]`、最长 116。多个权限可编组为 permission set（`[[set]]`），把命令相关与 scope 相关权限组合复用。 | 2026-12-31（R1 L6 复核重访） | https://v2.tauri.app/security/permissions/ —《Permissions \| Tauri》，锚点 `Overview` / `Permission Identifier` / `Configuration Files` / `Examples` | 应用开发者可扩展既有插件权限或为自身命令定义权限；插件权限由插件随包提供。格式限制：应用侧 permissions 只能用 TOML 定义，capability 文件可用 json/json5/toml。 |
| T-F5 | Scope 分 `allow` / `deny`，**deny 始终优先于 allow**（原文 "deny always supersedes the allow scope"）；scope 类型为任意 serde 可序列化类型，通常按插件而定（如 FS 插件为 glob 兼容路径字符串，HTTP 插件为 URL 过滤）；应用自实现的带 scope 命令，需由应用自行定义 scope 类型并在命令实现中强制；scope 传给命令后，处置与正确强制由命令自身完成。文档 Caution 明确：命令开发者须确保不存在 scope 绕过，scope 校验实现应经审计确认正确。**R1 L6 复核：本条与原文逐条比对无错误，补充 serde 类型与应用自定义命令口径。** | 2026-12-31（R1 L6 复核重访） | https://v2.tauri.app/security/scope/ —《Command Scopes \| Tauri》，锚点 `Overview` / `Caution` / `Examples` | 即：配置层 scope 不是兜底安全边界，后端命令实现必须二次校验。 |
| T-F6 | 应用用 `invoke_handler` 注册的命令，默认对所有窗口/WebView 可用；如需收敛，需通过构建清单（`AppManifest::commands`）显式登记命令集合。 | 2026-12-31 | https://v2.tauri.app/security/capabilities/ — 锚点 `Core Permissions` 段旁的命令默认口径 | 未登记收敛时，任一窗口被攻陷即可触达全部自研命令。 |

### 1.2 Shell 插件（子进程 / 外部命令）

| 编号 | 事实 | 访问日期 | 来源 URL / 标题 / 锚点 | 适用范围与限制 |
|---|---|---|---|---|
| T-F7 | Shell 插件用于访问系统 shell、spawn 子进程；Windows / Linux / macOS 完整支持，Android / iOS 仅允许通过 `open` 打开 URL。 | 2026-12-31 | https://v2.tauri.app/plugin/shell/ —《Shell \| Tauri》，锚点 `Supported Platforms` | 移动端不具备子进程能力。 |
| T-F8 | 插件默认**阻断所有潜在危险命令与 scope**，必须在 capability 中显式放行才可用。官方权限表包含：`shell:allow-execute` / `deny-execute`、`allow-kill` / `deny-kill`、`allow-open` / `deny-open`、`allow-spawn` / `deny-spawn`、`allow-stdin-write` / `deny-stdin-write`。 | 2026-12-31 | https://v2.tauri.app/plugin/shell/ — 锚点 `Permissions` | 放行示例中，allow 项可按 `name`（命令别名）、`cmd`、`args`（含正则 validator）、`sidecar` 等字段约束。 |
| T-F9 | 命令参数可分静态参数与动态参数：动态值用正则 validator 约束；`true` 允许任意参数，`false` 禁止全部参数；未指定时参数按精确顺序逐个声明。 | 2026-12-31 | https://v2.tauri.app/develop/sidecar/ —《Embedding External Binaries \| Tauri》，锚点 `Passing arguments` | 参数 validator 是配置层约束；命令侧仍需校验。 |

### 1.3 Sidecar（内嵌外部二进制）

| 编号 | 事实 | 访问日期 | 来源 URL / 标题 / 锚点 | 适用范围与限制 |
|---|---|---|---|---|
| T-F10 | 外部二进制通过 `tauri.conf.json` 的 `bundle.externalBin` 声明；跨架构需按 target triple 后缀命名（如 `my-sidecar-x86_64-unknown-linux-gnu`）。 | 2026-12-31 | https://v2.tauri.app/develop/sidecar/ — 锚点 `Overview` | 侧车二进制可为任意语言编写（文档举例 Python CLI、pyinstaller 打包的 API 服务器）。 |
| T-F11 | 运行侧车需在 capability 中放行：执行方式对应 `shell:allow-execute` 或 `shell:allow-spawn`，allow 项标记 `sidecar: true`；Rust 侧 `shell().sidecar(name)`，JS 侧 `Command.sidecar(...)`；传入 `Command.sidecar` 的字符串必须与 `externalBin` 声明一致。 | 2026-12-31 | https://v2.tauri.app/develop/sidecar/ — 锚点 `Running it from Rust` / `Running it from JavaScript` | 侧车名称按文件名而非路径引用；未放行 execute/spawn 时无法启动。 |
| T-F12 | 侧车同样受 T-F9 参数规则约束：静态参数按声明原样，动态参数正则校验，不应对侧车开放任意参数。 | 2026-12-31 | https://v2.tauri.app/develop/sidecar/ — 锚点 `Passing arguments` | 与 T-F8 一致，默认危险命令阻断。 |

### 1.4 文件系统插件（FS）

| 编号 | 事实 | 访问日期 | 来源 URL / 标题 / 锚点 | 适用范围与限制 |
|---|---|---|---|---|
| T-F13 | FS 插件提供前端文件操作 API；Rust 后端侧直接使用 `std::fs` / `tokio::fs` 等传统库即可，不经过前端 API。 | 2026-12-31 | https://v2.tauri.app/plugin/file-system/ —《File System \| Tauri》，概述段 | 后端原生文件能力不受前端 FS API 约束。 |
| T-F14 | FS 插件安全口径：**阻止路径遍历**，不允许使用父目录访问器（如 `/usr/path/to/../file`、`../path/to/file`）；经该 API 访问的路径必须相对某个 base directory，或使用 path API 构造。 | 2026-12-31 | https://v2.tauri.app/plugin/file-system/ — 锚点 `Security` | 路径遍历防护由插件提供；跨目录访问仍需配合 capability scope（glob allow/deny，deny 优先，见 T-F5）。 |
| T-F15 | 权限模型：FS 插件权限按命令（读/写/列目录/mkdir 等，见 permissions 示例 `read-files`、`allow-mkdir`）与基础目录 scope 组合；scope 为 glob 兼容路径字符串。官方 deny 示例按平台区分：Linux（`platforms = ["linux"]`）deny `$APPLOCALDATA/**`（WebView 数据与配置存于此）；Windows（`platforms = ["windows"]`）deny `$APPLOCALDATA/EBWebView/**` 子目录。组合顺序：deny scope 先并入 `deny-default` set，再与 allow scope（如 `scope-applocaldata-recursive`，allow `$APPLOCALDATA/**`）合并为新 set，最后可叠加命令权限；scope 可作用于插件全局，或在 permission 内与已启用命令组合、仅对选定命令生效。 | 2026-12-31（R1 L6 复核重访） | https://v2.tauri.app/security/permissions/ — 锚点 `Examples`；https://v2.tauri.app/security/scope/ — 锚点 `Examples`（`deny-webview-data.toml` / `deny-default.toml` / `scope-applocaldata-reasonable`） | 原表述方向正确，本轮按原文精确化 Linux/Windows deny 路径范围、平台限定与 set 合并顺序；deny 优先口径同 T-F5。 |

### 1.5 PTY / 终端 / Localhost 与其他边界

| 编号 | 事实 | 访问日期 | 来源 URL / 标题 / 锚点 | 适用范围与限制 |
|---|---|---|---|---|
| T-F16 | Tauri 官方插件清单（Official Features）包含 autostart、barcode-scanner、biometric、clipboard、cli、deep-linking、dialog、file-system、geolocation、global-shortcut、haptics、http-client、localhost、logging、nfc、notification、opener、os-info、persisted-scope、positioner、process、shell、single-instance、sql、store、stronghold、updater、upload、websocket、window-state 等；**清单中没有 PTY / 终端 / 伪终端插件**；终端类能力仅出现在社区插件区，属第三方未由官方背书。 | 2026-12-31 | https://v2.tauri.app/plugin/ —《Features & Recipes \| Tauri》，`Official Features` 列表与 `Support Table` | PTY 的分配、读写、回收不能依赖 Tauri 官方能力；需由独立 Runtime 侧实现，选型与稳定性 **待 P0 契约探针验证**。 |
| T-F17 | `localhost` 插件用于以 localhost 服务器暴露应用资产、替代默认自定义协议；官方明确警告该插件“带来相当大的安全风险，不确定时请使用默认自定义协议”。 | 2026-12-31 | https://v2.tauri.app/plugin/localhost/ —《Localhost \| Tauri》，概述段 | 本工程薄壳默认走 Tauri 默认自定义协议，不为前端资产另开 localhost 服务。 |
| T-F18 | Windows 开发前提：Microsoft C++ Build Tools（Desktop development with C++）+ Microsoft Edge WebView2；Linux 开发依赖 webkit2gtk-4.1 等系统库。官方前提文档未把 WSL 列为打包/运行目标环境。 | 2026-12-31 | https://v2.tauri.app/start/prerequisites/ —《Prerequisites \| Tauri》，锚点 `Windows` / `Linux` | Tauri 应用在 WSL 内作为分发目标的可行性，官方文档未提供口径，**待 P0 契约探针验证**；本工程设计以 Windows 原生壳为目标。 |

## 2. 事实调研：Windows / WSL / Docker / OpenSSH 边界（官方一手补充来源）

| 编号 | 事实 | 访问日期 | 来源 URL / 标题 / 锚点 | 适用范围与限制 |
|---|---|---|---|---|
| W-F1 | WSL 让开发者在 Windows 上直接运行 GNU/Linux 环境（含多数命令行工具、实用程序与应用），无需传统虚拟机或双系统。 | 2026-12-31 | https://learn.microsoft.com/en-us/windows/wsl/ —《Windows Subsystem for Linux Documentation \| Microsoft Learn》 | WSL1/WSL2 差异、GPU 直通等细节需另查 WSL 版本对比文档；本调研未展开实测。 |
| W-F2 | Docker Desktop 的 WSL 2 后端运行在独立的 `docker-desktop` WSL 发行版中，与其他发行版相互隔离；只有显式为某发行版启用 WSL 集成时，才允许从该发行版访问 Docker CLI。前置要求：WSL ≥ 2.1.5。 | 2026-12-31 | https://docs.docker.com/desktop/features/wsl/ —《Docker Desktop WSL 2 backend on Windows \| Docker Docs》，锚点 `WSL 2 security in Docker Desktop` / `Prerequisites` | WSL 文件系统可从 Windows 主机经 `\\wsl$` 访问；要求更严格隔离时，官方建议改用 Hyper-V / Docker VMM 后端或启用 Enhanced Container Isolation。 |
| W-F3 | Docker VMM 模式下，WSL 发行版内没有 Docker socket，SDK / Testcontainers / Dev Containers 等直连 Engine API 的工具不可用；发行版内只能绑定挂载 Windows 驱动器上的文件，发行版内 `/home`、`/tmp` 路径不能绑定挂载。 | 2026-12-31 | https://docs.docker.com/desktop/features/wsl/ — 锚点 `Use Docker from WSL distributions with Docker VMM` / `Limitations` | 该限制与 WSL 内能否跑容器化 vLLM 直接相关；当前未在本环境实测，**待 P0 契约探针验证**。 |
| W-F4 | Windows 内置 OpenSSH（自 2018 秋起包含于 Windows Server 与客户端）：`ssh`（客户端）、`sshd`（服务端）、`ssh-keygen`、`ssh-agent`、`ssh-add`、`ssh-keyscan`、`sftp`、`scp`；客户端-服务端架构。 | 2026-12-31 | https://learn.microsoft.com/en-us/windows-server/administration/openssh/openssh_overview —《OpenSSH for Windows overview \| Microsoft Learn》 | 仅证明 Windows 侧具备 SSH 客户端能力；密钥管理、主机核验策略需在 Runtime 侧落地。 |
| W-F5 | `ssh(1)` 支持 `-p port` 指定远端端口、`-i identity_file` 指定私钥；主机公钥记录在 `known_hosts`，`StrictHostKeyChecking` 控制未知/变更主机的行为；主机标识变更时 ssh 告警并禁用密码认证，以防服务器欺骗或中间人攻击。 | 2026-12-31 | https://man.openbsd.org/ssh —《ssh(1) - OpenBSD manual pages》，`SYNOPSIS` / `AUTHENTICATION` / `VERIFYING HOST KEYS` | 远端主机密钥指纹核验是接入前置条件；自动化连接应避免关闭主机密钥校验。 |

## 3. 事实调研：vLLM 官方能力、安装与功能限制

### 3.1 运行环境与硬件要求

| 编号 | 事实 | 访问日期 | 来源 URL / 标题 / 锚点 | 适用范围与限制 |
|---|---|---|---|---|
| V-F1 | Quickstart 前置：OS 为 Linux；Python 3.11–3.14。macOS 上的 GPU 加速走另案（vLLM-Metal，Apple Silicon，MLX 后端）。 | 2026-12-31 | https://docs.vllm.ai/en/latest/getting_started/quickstart/ —《Quickstart - vLLM》，锚点 `Prerequisites` | 通用口径；具体 GPU/CPU 后端见下。 |
| V-F2 | GPU 安装要求：OS Linux；Python 3.11–3.14；**vLLM 不原生支持 Windows**；在 Windows 上可借助兼容 Linux 发行版的 WSL，或使用社区维护 fork。NVIDIA GPU 要求 compute capability 7.5 及以上（举例 T4、RTX20xx、A100、L4、H100、B200 等）；AMD 要求 ROCm 6.3+；Apple Silicon 走 vLLM-Metal / MLX 优化模型。 | 2026-12-31 | https://docs.vllm.ai/en/latest/getting_started/installation/gpu/ —《GPU - vLLM》，锚点 `Requirements` | WSL 内 GPU 直通能力、社区 fork 成熟度不在官方保证范围；当前未取得可用 GPU 验证证据，未实测，**待 P0 契约探针验证**。 |
| V-F3 | CPU 后端：x86 提供基础模型推理与服务，数据类型 FP32 / FP16 / BF16；ARM 支持 NEON；x86 CPU flags 推荐 `avx512f`，`avx2` 仅有限特性；Apple Silicon CPU 为实验性且需源码构建；IBM Z s390x 同为实验性源码构建。 | 2026-12-31 | https://docs.vllm.ai/en/latest/getting_started/installation/cpu/ —《CPU - vLLM》，锚点 `Requirements` / 概述段 | CPU 后端定位为轻量/兜底，不承担完整闭环口径；当前未取得可用 GPU 验证证据，具体可跑模型与性能边界 **待 P0 契约探针验证**。 |
| V-F4 | 模型覆盖面：官方首页口径支持 200+ HuggingFace 模型架构，含 decoder-only LLM、MoE、混合/状态空间模型、多模态模型、embedding/retrieval、reward/classification 模型；完整清单以支持模型页为准。 | 2026-12-31 | https://docs.vllm.ai/ —《Welcome to vLLM》，概述段；模型清单 https://docs.vllm.ai/en/latest/models/supported_models/ | 单模型在具体后端（GPU/CPU/某厂商硬件）上的可用性需按清单与后端说明逐项核对。 |

### 3.2 部署与在线服务

| 编号 | 事实 | 访问日期 | 来源 URL / 标题 / 锚点 | 适用范围与限制 |
|---|---|---|---|---|
| V-F5 | 官方 Docker 镜像 `vllm/vllm-openai`（Docker Hub）；NVIDIA 示例命令：`docker run --runtime nvidia --gpus all`，挂载 HF 缓存、经 `HF_TOKEN` 环境变量传入令牌，`-p 8000:8000`，`--ipc=host`；镜像亦可用于 Podman。 | 2026-12-31 | https://docs.vllm.ai/en/latest/deployment/docker/ —《Using Docker - vLLM》，锚点 `Pre-built images` / `NVIDIA CUDA` | 文档注明：`--ipc=host` 或 `--shm-size` 二选一以提供共享内存（PyTorch 多进程/张量并行依赖）；可选依赖因许可证原因不打入镜像。 |
| V-F6 | vLLM 服务端实现 OpenAI 兼容 API；默认监听 `http://localhost:8000`，可用 `--host` / `--port` 指定；**一个服务端进程一次托管一个模型**；可用 `--api-key` 或环境变量 `VLLM_API_KEY` 启用鉴权。 | 2026-12-31 | https://docs.vllm.ai/en/latest/getting_started/quickstart/ — 锚点 `Online Serving` | 多模型/多实例需多进程编排，不在单进程口径内。 |
| V-F7 | **鉴权局限**：`--api-key` / `VLLM_API_KEY` 仅对 `/v1`、`/v2`、`/inference`、`/cohere` 前缀下的端点做鉴权；同服务器其他端点（ notably `/invocations`）不鉴权。官方明确：不要只依赖 `--api-key` 保护 vLLM，建议置于反向代理之后。 | 2026-12-31 | https://docs.vllm.ai/en/latest/serving/online_serving/openai_compatible_server/ —《OpenAI-Compatible Server - vLLM》，顶部鉴权警告；https://docs.vllm.ai/en/latest/usage/security/ —《Security - vLLM》，锚点 `API Key Authentication Limitations` | 暴露到不可信网络前必须叠加网络层隔离或反向代理+鉴权。 |
| V-F8 | 安全建议（官方）：部署节点置于专用隔离网络；多节点间通信（PyTorch Distributed、KV cache 传输、张量/流水线/数据并行）**默认不加密、不安全**；防火墙仅放行 API 服务端口，`torch.distributed` 与 KV cache 等内部端口不得暴露公网；可用 `--allowed-media-domains` 限制媒体 URL 域名以防 SSRF。 | 2026-12-31 | https://docs.vllm.ai/en/latest/usage/security/ — 锚点 `Inter-Node Communication` / `Security Recommendations` / `Security and Firewalls` / `4. Restrict Domains Access for Media URLs` | 单主机开发场景同样应按最小暴露面配置；缓存目录权限也在官方安全建议范围内（`Cache Directory Security`）。 |
| V-F9 | CUDA 镜像默认以 root 运行；官方提供内置 `vllm` 用户（UID 2000, GID 0）可非 root 运行；非 root 容器挂载模型/缓存卷时，可写路径需放在 `/home/vllm` 下并调整挂载权限。 | 2026-12-31 | https://docs.vllm.ai/en/latest/deployment/docker/ — 锚点 `Run as a non-root user` | 非 root 支持矩阵以官方文档为准；其他 UID 不在支持矩阵内。 |
| V-F10 | 镜像命名短名：除 `vllm/vllm-openai*` 外，发布版与 nightly 另以 `vllm/vllm:<tag>` 发布；CPU 变体后缀 `-cpu`（如 `vllm/vllm-openai-cpu` / `vllm/vllm:...-cpu`）。 | 2026-12-31 | https://docs.vllm.ai/en/latest/deployment/docker/ — 锚点 `Short image names` | CPU 镜像能力边界同 V-F3。 |

### 3.3 vLLM 实操路径（候选优先方向：远程 Linux GPU；文档可支撑的环节）

| 环节 | 官方文档可支撑的事实 | 来源 |
|---|---|---|
| 接入远程主机 | Windows 侧内置 OpenSSH 客户端；`ssh -p <port> -i <identity_file>`，主机密钥须经 `known_hosts` / 指纹核验，不关闭 StrictHostKeyChecking。 | W-F4、W-F5 |
| 远端环境 | vLLM 服务侧 OS 要求 Linux；GPU 后端见 V-F2，CPU 后端见 V-F3。 | V-F1、V-F2、V-F3 |
| 容器化部署 | 官方 Docker 镜像 `vllm/vllm-openai`，NVIDIA runtime + `--gpus all`，HF_TOKEN 经环境变量传入；端口映射与共享内存参数见 V-F5。 | V-F5 |
| 出站调用 | 服务端 OpenAI 兼容 API，默认 localhost:8000，`--host`/`--port` 可改；单进程单模型；鉴权与网络暴露面按 V-F7、V-F8 处理。 | V-F6、V-F7、V-F8 |
| 证据边界 | 当前未取得可用 GPU 验证证据：未接触任何 GPU 主机（远程或本地）、未拉取镜像、未加载模型、未发起推理请求；以上链路为官方文档口径，不构成闭环证据。 | 本调研方法声明 |

> 以下环节均 **待 P0 契约探针验证**：候选优先方向（远程 Linux GPU）链路——远程主机 SSH 可达性与主机指纹核验、远端 Docker / NVIDIA runtime 可用状态、模型权重下载与加载成功、端点 `/v1/models`、`/v1/chat/completions` 真实返回、网络隔离与端口暴露面实测；目标机兼容 GPU 链路按同等标准验收；CPU/WSL2 内可跑的最小模型与性能另案标注。

## 4. 设计建议（事实与建议分栏；建议为工程判断，非官方结论）

> 左栏：来自第 1–3 节的官方事实依据；右栏：落到本工程的建议。建议项在 P0 探针落地前均为设计预案，不视为已验证可行。

### 4.1 最小权限

| 官方事实依据 | 设计建议 |
|---|---|
| Capability 可按窗口标签拆分，支持 `platforms` 限定；远程来源默认关闭（T-F1、T-F2、T-F3）。 | 聊天窗口与学习工作台窗口分别建 capability；学习侧 capability 不继承聊天侧权限；不配置任何 `remote.urls`；按桌面目标平台（Windows）限定。 |
| Shell 插件默认阻断危险命令，放行需显式授权；权限粒度到 execute/spawn/kill/stdin-write（T-F7、T-F8）。 | 薄壳侧不授予 shell 通用执行能力；唯一需要放行的是启动 Go Runtime 侧车所需的最小命令集合；`kill`、`stdin-write` 仅在生命周期契约明确需要时单独评估，默认不放行。 |
| Sidecar 放行需 `sidecar: true`，参数静态/正则校验（T-F11、T-F12、T-F9）。 | 仅放行 Go Runtime 这一个侧车二进制；侧车参数按静态位 + 正则 validator 声明，不开放“任意参数”；前端不得传入未登记的命令名或标志位。 |
| FS 前端 API 受 base directory + glob scope 约束，deny 优先（T-F14、T-F15、T-F5）。 | 文件操作尽量收敛在 Go Runtime 侧；如确需经 Tauri FS，scope 仅覆盖受控工作区目录，并显式 deny WebView 数据目录、凭据目录与密钥目录。 |
| 自研命令默认对全部窗口可用，需清单登记收敛（T-F6）。 | 薄壳侧自研 Tauri 命令按白名单登记；学习工作台命令与聊天命令分栏，互不暴露。 |

### 4.2 防任意命令 / 路径逃逸

| 官方事实依据 | 设计建议 |
|---|---|
| Scope 配置层之外，命令实现必须自查不存在绕过并接受审计（T-F5）。 | Go Runtime 内部使用命令白名单 + 结构体参数（子命令、标志位、受控值），禁止 `sh -c "拼接串"`；前端自由文本不得进入远端 shell 拼接。 |
| FS 插件已防 `..` 路径遍历，但跨目录仍靠 scope（T-F14、T-F15）。 | 工作区 Git/worktree 根目录固定在受控父目录；所有路径经 resolve + 归一化后校验仍位于允许根内，拒绝 `..`、符号链接越界、绝对路径越界；远端路径同理在远端受控目录内操作。 |
| SSH 为受控远程通道；主机密钥核验不可关闭（W-F5）。 | 远程编排命令走 SSH 白名单清单；远端执行的脚本/参数由 Runtime 生成，不接受前端直接指定远端命令；脚本内容与模型名走受控枚举。 |

### 4.3 审计与脱敏

| 官方事实依据 | 设计建议 |
|---|---|
| 工程既有硬约束：凭据不下发，诊断与导出一律脱敏（仓库 `AGENTS.md` §4 第 4 条）。 | Runtime 日志、诊断导出、截图证据落盘前统一过脱敏层：剔除 API Key、Authorization、Cookie、`HF_TOKEN`、SSH 私钥/口令、密码；URL 仅留 origin；命令行、环境变量、远端回显截断后再留存。 |
| vLLM 侧环境变量传入 HF_TOKEN 等令牌（V-F5）；缓存目录权限属官方安全建议（V-F8）。 | Runtime 不把令牌写进命令行参数或日志；令牌与普通聊天 BYOK 凭据分库存放；远端容器挂载目录权限按 V-F9 的非 root 口径评估。 |
| 证据分层口径（仓库 `AGENTS.md` §4 第 5 条：代码完成/本地单测/无头/真实模型/APK/真机分开标注）。 | 学习 Runtime 证据同样分层：本地纯函数探针 → 本地 Runtime 探针 → 远端执行记录 → 真机/真实模型；未达层级不写成已闭环。 |

### 4.4 PTY 生命周期

| 官方事实依据 | 设计建议 |
|---|---|
| Tauri 官方插件清单无 PTY/终端插件（T-F16）。 | PTY 的分配、读写、回收全部落在 Go Runtime；不向前端暴露 PTY 句柄；终端会话与工作台会话 ID 绑定登记。 |
| Shell 插件提供 spawn/kill/stdin 粒度授权（T-F8），但无官方 PTY 封装。 | 生命周期契约覆盖：窗口关闭、应用退出、空闲超时、命令出错、断线重连等场景下回收子进程与 PTY；提供重连幂等与僵尸进程巡检；具体回收时序与信号传递 **待 P0 契约探针验证**。 |

### 4.5 执行环境证据边界（远程 Linux GPU 为候选优先方向）

| 官方事实依据 | 设计建议 |
|---|---|
| vLLM 不原生支持 Windows；GPU 口径为 Linux + 指定硬件；CPU 后端仅基础推理（V-F2、V-F3）。 | vLLM 候选优先方向为远程 Linux GPU，目标机兼容 GPU 可另案同等真实验收；当前未取得可用 GPU 验证证据，无 GPU 或无证据不宣称完整闭环，证据达标前不闭环；CPU / WSL2 仅用于开发联调或最小模型冒烟，结论单独标注。 |
| `--api-key` 不能覆盖全部端点，建议反向代理；内部并行端口不得暴露公网（V-F7、V-F8）。 | 远端 vLLM 端点默认绑定内网/localhost，不直连公网；跨网访问经受控隧道或反向代理 + 鉴权；学习 Runtime 不持久化远端主机口令。 |
| 单次服务进程单模型（V-F6）；镜像可非 root 运行（V-F9）。 | 多模型/多实例编排由 Runtime 按进程管理，不在 vLLM 单进程内假设；远端容器优先非 root 口径。 |
| SSH 客户端能力与主机核验要求（W-F4、W-F5）。 | 远端执行证据须记录：主机角色、OS、驱动/容器镜像、模型名、端点、时间戳、返回状态码与脱敏后的关键日志；接入前完成主机密钥指纹核验；凭据不经前端传递。 |

### 4.6 Runtime 与普通聊天 BYOK Provider 分离

| 官方事实依据 | 设计建议 |
|---|---|
| 现有工程为纯静态前端 + WebView 薄壳，Key 仅存本机前端私有存储（仓库 `AGENTS.md` §1、§4 第 4 条）。 | Go Learning Runtime 不读取、不缓存、不转发聊天 BYOK Provider 的 Key 与自定义头；两套配置、存储、出站通道隔离。 |
| 学习 Runtime 出站涉及 Git / SSH / Docker / 远端 vLLM 等独立通道（设计输入）。 | vLLM 本地/远程端点作为独立 Provider 配置项，默认不启用；其连接凭据、端点与聊天 Provider 通道互不引用；通道切换不共用会话与缓存。 |

## 5. 待 P0 契约探针验证清单

1. **Tauri 2 侧车实测**：在目标 Windows 11 机器上验证 Go Runtime 侧车 spawn、参数 validator 拦截、命令名白名单行为（本次仅文档核对，未打包实测）。
2. **IPC 选型**：Runtime 与 WebView 的通信方式（stdio 管道 / localhost socket）、绑定地址与鉴权选型，及其在窗口关闭后的回收行为。
3. **PTY 回收实测**：异常退出、超时、断线重连后 PTY 与子进程回收是否干净，有无僵尸进程；信号传递时序。
4. **可用 GPU 证据边界**：当前未取得可用 GPU 验证证据，无 GPU 或无证据不宣称完整闭环；CPU 后端可跑的最小模型、数据类型与性能；WSL2 内容器化 vLLM 的可行性与 GPU 直通限制（官方仅提示 WSL + 兼容 Linux 发行版口径，未实测），另案标注。
5. **候选优先方向链路（远程 Linux GPU；目标机兼容 GPU 同等验收）**：SSH 可达性与主机指纹核验、远端 Docker/NVIDIA runtime、模型加载成功、`/v1/models` 与 `/v1/chat/completions` 真实返回、端口暴露面与隔离实测；证据达标前不闭环。
6. **逃逸模糊测试**：前端输入到后端命令行、文件路径、远端脚本参数的逃逸用例（含 `..`、符号链接、命令分隔符、超长参数）。
7. **社区 PTY/终端插件**：若后续考虑 Tauri 社区插件，需单独审计其维护状态、权限面与安全记录，官方清单未背书（T-F16）。

## 6. 来源清单（均为官方一手来源，访问日期 2026-12-31）

| # | 标题 | 最终 URL |
|---|---|---|
| 1 | Capabilities | https://v2.tauri.app/security/capabilities/ |
| 2 | Permissions | https://v2.tauri.app/security/permissions/ |
| 3 | Command Scopes | https://v2.tauri.app/security/scope/ |
| 4 | Shell | https://v2.tauri.app/plugin/shell/ |
| 5 | Embedding External Binaries | https://v2.tauri.app/develop/sidecar/ |
| 6 | File System | https://v2.tauri.app/plugin/file-system/ |
| 7 | Features & Recipes（官方插件清单） | https://v2.tauri.app/plugin/ |
| 8 | Localhost | https://v2.tauri.app/plugin/localhost/ |
| 9 | Prerequisites | https://v2.tauri.app/start/prerequisites/ |
| 10 | Windows Subsystem for Linux Documentation | https://learn.microsoft.com/en-us/windows/wsl/ |
| 11 | Docker Desktop WSL 2 backend on Windows | https://docs.docker.com/desktop/features/wsl/ |
| 12 | OpenSSH for Windows overview | https://learn.microsoft.com/en-us/windows-server/administration/openssh/openssh_overview |
| 13 | ssh(1) - OpenBSD manual pages | https://man.openbsd.org/ssh |
| 14 | Quickstart - vLLM | https://docs.vllm.ai/en/latest/getting_started/quickstart/ |
| 15 | GPU - vLLM | https://docs.vllm.ai/en/latest/getting_started/installation/gpu/ |
| 16 | CPU - vLLM | https://docs.vllm.ai/en/latest/getting_started/installation/cpu/ |
| 17 | Using Docker - vLLM | https://docs.vllm.ai/en/latest/deployment/docker/ |
| 18 | OpenAI-Compatible Server - vLLM | https://docs.vllm.ai/en/latest/serving/online_serving/openai_compatible_server/ |
| 19 | Security - vLLM | https://docs.vllm.ai/en/latest/usage/security/ |
| 20 | Welcome to vLLM | https://docs.vllm.ai/ |
