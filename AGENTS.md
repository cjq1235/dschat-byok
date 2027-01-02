# AGENTS.md — 自用 DeepSeek 聊天 App 工程入口
本文件是目录地图（TOC）与硬约束。详细架构见 `docs/`，按需打开，不要一次性通读。
## 1. 这个工程是什么
自用的 DeepSeek API 聊天客户端：**BYOK（用户自带 Key）、纯静态前端 + WebView 薄壳，无自建后端、无账号体系、无云同步、无计费**。模型对话、联网搜索、链接阅读、文件解析、语音识别/合成均调用 DeepSeek 线上 API；前端只做声明、流式归集、展示与本地留存。
- 定位：个人自用，不上架商店；GitHub 仅分发 debug 预览包，不是正式生产 Release。
- 凭据：API Key 仅存本机前端私有存储，不进源码、不进日志、不进截图、不进交付包。
- 状态：公开预览 Release 为 v0.2.7-preview（versionName 0.2.7），已完成学习卡片集中交互及 AI 成卡 R1 真机验证，Web 单测数量以当次 `pnpm test` 实测为准（耦合重构 Phase 0 + 门禁假绿修复后实测 550 项，fail 0）。全应用 P0、后台冻结续流、完整存储与其他 Android/WebView 组合仍未完成；最新证据与发布 APK 哈希以 `docs/handoff.md` 为准。PR #4～#10 已合入 `main`（`4800fdd`），合并后真机验收报告见 `docs/2026-12-30-pr4-10-device-validation-report.md`（不能判整体 PASS；未闭环项见 `docs/tech-debt.md` TD-032/TD-034/TD-035）。
## 2. 仓库结构（规划）
| 角色 | 路径 | 职责 |
|---|---|---|
| 前端应用 | `web/` | 聊天界面、协议请求/SSE、会话与本地存储、设置、语音、Markdown 渲染 |
| 安卓薄壳 | `shell-android/` | WebView 容器、生命周期、返回键、最小权限；不承载业务逻辑 |
| 交付产物 | `deliver/` | 前端静态产物、debug APK |
| 探针与截图 | `work/` | 无头冒烟、真实模型回归、截图证据；不进运行时产物 |
| 知识库 | `docs/` | 架构、决策、路线图、进度、技术债；全部文档索引见 `docs/README.md` |
## 3. 参考工程（只读对照，不回写其源码树）
| 参考 | 借鉴点 | 路径 |
|---|---|---|
| vibe-learning desktop | core/app 分层、Provider/Storage/Repository 抽象、纯函数可测、AGENTS 目录地图、四层验收门禁 | `/home/user/Doubao/chats/729305557991426/desktop` |
| horosa-android | WebView 薄壳、`assets/web` 打包、`build-apk.sh`、权限最小化、docs 知识库写法 | `/home/user/Doubao/chats/38459519500197634/horosa-android` |
| deepseek-harness | 能力分层命名（llm / connector / context / session / credentials / storage / settings / attachment / speech） | `/home/user/Doubao/chats/38459519500197634/deepseek-harness` |
| chat-demo（官方 MIT 基线） | 协议事实：Anthropic Messages/Files、`deepseek_web_search`/`deepseek_read_url` 工具事件、ASR/TTS、历史 ZIP | `/home/user/Doubao/chats/38459519500197634/chat-demo` |
## 4. 硬约束
1. **方案先审核**：技术路线、目录结构、功能范围经确认后再落地代码；不擅自推进。
2. **可测才进主路径**：业务规则/协议归一写成可在 Node 下单测的纯函数；无法在沙箱闭环验证的原生栈改动不进主路径。
3. **分层单向依赖**：展示层 → 领域层 → 协议层；协议层不碰页面，领域层不直连底层 HTTP。
4. **凭据不下发**：Key/自定义头只走本机私有通道；诊断与导出一律脱敏。
5. **证据分层，不伪造**：代码完成 / 本地单测 / 无头 Chromium（Playwright）/ 安卓模拟器 WebView / 真实模型 / APK 构建 / 真机验证分开标注；未做真机时真机项标「待验证」。无头 Chromium 或模拟器 WebView 可以闭环 Web 侧与安卓 WebView 运行时验证，但不得写成「真机验证」，也不能自动外推到华为 WebView `12.1.2.326`（Chrome/92）等特定设备组合。
6. **不引后端**：不做账号、云端同步、推送、服务端留存；这些需要后端，超出本工程边界。
## 5. 本机命令
```bash
cd web
# 前端开发（rspack dev server）
pnpm dev
# 类型检查（tsc，门禁要求退出 0）
pnpm type
# 生产构建，产出 web/dist/
pnpm build
# 纯函数单测（node:test + tsx 加载 TS，门禁要求全部通过）
pnpm test
# 代码检查 / 格式化
pnpm lint
pnpm format

# 安卓 debug 出包（构建可沙箱闭环；真机按场景验收，当前证据见 docs/handoff.md）
bash shell-android/build-apk.sh
```
- Node 22.18+、pnpm 11；JDK17、Android SDK 34；构建/SDK 命令先 `unset http_proxy https_proxy HTTP_PROXY HTTPS_PROXY all_proxy ALL_PROXY`。
- 安卓构建统一先执行 `source work/android-build-env.sh`（隔离导出绿色 JDK17 `/home/user/jdk17/jdk-17.0.21.1+2`、SDK `/home/user/android-sdk` 与本地 Java SSL 信任库 `~/.config/dschat-android/cacerts.jks`，避免网关 CA 引起 `lintDebug` PKIX 失败；不修改全局 Java 配置，详见 `docs/device-environment.md` §8）。**本机 Windows + WSL 环境按 §5.1 覆盖 `ANDROID_HOME=/opt/android-sdk`。**
  （Node 底线 22.18 由 `@babel/parser@8.1.9` 的 engines 决定：ports 契约单测依赖它，低于 22.18 会触发引擎警告。）
- 纯函数单测只跑 `web/test/`；组件层无 jsdom 环境，不做组件单测（见 TD-001）。

### 5.1 本机 WSL 环境（2026-12-31 Windows 侧实测）
- 当前工作区在 Windows `d:\deepchat`，同时**已安装 WSL**：默认发行版 `Ubuntu-24.04`（WSL1，默认用户 `root`），WSL 内工程路径为 `/mnt/d/deepchat`。PowerShell 调用方式：`wsl.exe -d Ubuntu-24.04 -e bash -lc '<cmd>'`。
- WSL 内已具备工具链：OpenJDK 17（`JAVA_HOME=/usr/lib/jvm/java-17-openjdk-amd64`）、Node `v22.24.0`（`/usr/local/bin/node`）、pnpm `11.29.1`、Android SDK `/opt/android-sdk`（含 `platforms;android-34`、`build-tools;34.0.0`、`platform-tools/adb`、cmdline-tools 的 `sdkmanager` / `avdmanager`）。`web/node_modules` 为 Linux 依赖，适合在 WSL 内直接跑 `pnpm test` / `pnpm type` / 构建。
- **SDK 路径覆盖**：WSL 的 SDK 在 `/opt/android-sdk`，而 `shell-android/build-apk.sh` 与 `work/android-build-env.sh` 默认回退 `/home/user/android-sdk`（本 WSL 不存在）。在 WSL 构建或调 SDK 前必须先 `export ANDROID_HOME=/opt/android-sdk ANDROID_SDK_ROOT=/opt/android-sdk`（并按需 `unset http_proxy https_proxy HTTP_PROXY HTTPS_PROXY all_proxy ALL_PROXY`）；JDK17 会被 `ensure-jdk17.sh` 自动命中 `/usr/lib/jvm/java-17-openjdk-amd64`。`work/android-build-env.sh` 默认读取的 `/home/user/jdk17` 与 `docs/device-environment.md` 的 `/home/user/...` 路径属旧 Linux 沙箱环境，本 WSL 以本节实测路径为准。
- **模拟器现状与限制**：当前 WSL 为 WSL1（内核 4.4），**无 `/dev/kvm`**；SDK 内**尚未安装** `emulator`、系统镜像（`system-images`）与任何 AVD。要用 Android 模拟器 WebView 验收，需先安装 emulator + 对应 API 系统镜像并解决虚拟化加速（例如升级/改用支持 KVM 的 WSL2，或在 Windows 侧用 Hypervisor/WHPX 跑模拟器）。另外 D 盘剩余空间仅约 3.5 GB，安装系统镜像或跑 Gradle 前必须先检查磁盘空间。
- **真机测试产物集中存放**：uiautomator dump、导出文件等测试残留一律放 `/sdcard/DeepChat-TestArtifacts/`（2026-01-01 已归档 88 个历史文件，含 deepchat-*.xml / anki-*.xml / cards.csv / *.apkg），**不要再写 `/sdcard` 根目录或散落 `/sdcard/Download`**；清理时删该目录即可。App 私有数据只在 `/data/data/<pkg>` 沙箱内（卸载即清），不污染系统目录。

## 6. 决策入口（见 docs/decisions.md）
ADR-005 已定稿技术路线、平台、产品名 / 包名、双通道与语音 / 附件 / 历史取舍；学习域当前口径见 ADR-012（AI 整理成卡、软删显式恢复、Anki 导入契约）与 ADR-014（会话级 AI 对话成卡定稿口径）。新方案仍需先审核，不把历史待拍板清单当作未决状态。
- **会话级 AI 对话成卡（定稿方案 v2，Owner 已拍板「同意，固化下来」；已施工，T1–T7 落地、四门禁与无头探针全绿，真实模型/真机仍待验证）**：`docs/2026-01-01-session-ai-carding-design.md`（§11 待办已勾销，待探索/待验证清单保留），审核收口见 `docs/review/session-ai-carding-design-review.md`，架构决策见 ADR-014，施工证据见 `docs/handoff.md` 最新状态速览。
- **评审遗留收口与未做项分层执行方案（v3，已独立审核 PASS；C1–C7/K2/K3/D3 已随 PR #10 合入 main）**：`docs/2026-12-30-post-review-cleanup-plan.md`。含 C1（K1 SVG 入口可用性对齐）/C2–C7、K2 符号锚点自检、K3 动态单测基线门禁、全条目「能否闭环」三档标注及 U1–U8 分层（U1–U8 与 TD-030/031 仍按各自拍板边界执行）。
- **PR #4～#10 合并后真机验收（2026-12-30～31，probe `4800fdd`）**：方案与报告见 `docs/2026-12-30-pr4-10-device-validation-plan.md`、`docs/2026-12-30-pr4-10-device-validation-report.md`（手机 `.apkg` 导出双因阻塞、SVG 默认审查循环 0/3 放行、TD-032 未闭环；报告 §7 列有 4 项待拍板事项）。文档总索引见 `docs/README.md`。

## 验证闭环规则（必须遵守）

本项目启用了验证闭环运行时。以下规则对所有代码改动生效：

1. **改动完成后必须跑门禁**：执行 `.verify-loop/contract.yaml` 中 `gates` 列出的全部命令
2. **真实证据才算数**：必须贴命令的真实 exit code 和输出尾部；"应该过了""看起来没问题"不算数
3. **不过不许声称完成**：门禁失败时继续修复重试，或报告 ESCALATE（触达预算上限）
4. **不许作弊**：禁止修改测试断言、门禁命令、contract.yaml 来让检查通过；修代码，不修检查
5. **预算自觉**：达到 contract 的 max_turns/max_minutes 必须停止并报告，不许无限重试

### 可用 skills

| 说什么 | 触发什么 |
|---|---|
| "配环境" | env-setup |
| "帮我建验证契约" | contract-builder |
| "跑验证闭环：xxx" | verify-loop |
| "review 这个 diff" | code-review |
| "simplify" | simplify |
| "跑起来看看 xxx" | verify-app |
| "design 出个 xxx" | design |

### 推荐链路

env-setup（一次性）→ 接收任务 → code-review → simplify → verify-loop（含 verify-app 门禁）→ design（可选）
