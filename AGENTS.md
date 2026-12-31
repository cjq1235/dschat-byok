# AGENTS.md — 自用 DeepSeek 聊天 App 工程入口
本文件是目录地图（TOC）与硬约束。详细架构见 `docs/`，按需打开，不要一次性通读。
## 1. 这个工程是什么
自用的 DeepSeek API 聊天客户端：**BYOK（用户自带 Key）、纯静态前端 + WebView 薄壳，无自建后端、无账号体系、无云同步、无计费**。模型对话、联网搜索、链接阅读、文件解析、语音识别/合成均调用 DeepSeek 线上 API；前端只做声明、流式归集、展示与本地留存。
- 定位：个人自用，不上架商店；GitHub 仅分发 debug 预览包，不是正式生产 Release。
- 凭据：API Key 仅存本机前端私有存储，不进源码、不进日志、不进截图、不进交付包。
- 状态：公开预览 Release 为 v0.2.7-preview（versionName 0.2.7），已完成学习卡片集中交互及 AI 成卡 R1 真机验证，Web 单测数量以当次 `pnpm test` 实测为准（cleanup 提交时实测 412 项，fail 0）。全应用 P0、后台冻结续流、完整存储与其他 Android/WebView 组合仍未完成；最新证据与发布 APK 哈希以 `docs/handoff.md` 为准。PR #4～#10 已合入 `main`（`4800fdd`），合并后真机验收报告见 `docs/2026-12-30-pr4-10-device-validation-report.md`（不能判整体 PASS；未闭环项见 `docs/tech-debt.md` TD-032/TD-034/TD-035）。
## 2. 仓库结构（规划）
| 角色 | 路径 | 职责 |
|---|---|---|
| 前端应用 | `web/` | 聊天界面、协议请求/SSE、会话与本地存储、设置、语音、Markdown 渲染 |
| 安卓薄壳 | `shell-android/` | WebView 容器、生命周期、返回键、最小权限；不承载业务逻辑 |
| 交付产物 | `deliver/` | 前端静态产物、debug APK |
| 探针与截图 | `work/` | 无头冒烟、真实模型回归、截图证据；不进运行时产物 |
| 知识库 | `docs/` | 架构、决策、路线图、进度、技术债；全部文档索引见 `docs/README.md` |
| P0 运行时契约 | `contracts/runtime/v1/`、`fixtures/runtime/v1/` | 跨进程 DTO JSON Schema、枚举/错误码闭集与合法/非法/边界 fixture（PR1 契约层） |
| P0 契约层代码 | `web/src/runtime/contracts/`、`web/test/runtime/` | 纯函数校验器、profileHash 归一化、秘密扫描与对应 FT 单测；零 DOM/网络/存储/Provider/React |
| P0 规则层代码 | `web/src/runtime/rules/{dag,route,node,backup,admission,sync}/`、`web/test/runtime/rules/` | PR2 无副作用纯函数规则集（DAG 编排 / 角色路由与 Owner 仲裁 / 节点租约 / 备份策略 / 双轨准入 / 同步合并）；零 DOM/网络/存储/可变状态，仅单向依赖 PR1 contracts 与规则内相对模块 |
| P0 Fake 集成层 / L2 探针 | `web/src/runtime/fakes/`、`web/test/runtime/fakes/`、`web/test/runtime/integration/`、`work/desktop-runtime/l2/`、`work/desktop-runtime/scripts/` | PR3 Fake Runtime/Adapter/Node/Backup/CLI 与 `AgentRuntimePort` 接缝；纯内存确定性虚拟时钟驱动器，三条 L2 链路证据与 trace/错误码覆盖索引；零真实 Provider/网络/存储/子进程，裁决复用 PR2 rules |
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
5. **证据分层，不伪造**：代码完成 / 本地单测 / 无头测试 / 真实模型 / APK 构建 / 真机验证分开标注；沙箱无 Android 运行时，真机项一律标「待验证」。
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
- 安卓构建统一先执行 `source work/android-build-env.sh`（隔离导出绿色 JDK17 `/home/user/jdk17/jdk-17.0.21.1+2`、SDK `/home/user/android-sdk` 与本地 Java SSL 信任库 `~/.config/dschat-android/cacerts.jks`，避免网关 CA 引起 `lintDebug` PKIX 失败；不修改全局 Java 配置，详见 `docs/device-environment.md` §8）。
  （Node 底线 22.18 由 `@babel/parser@8.1.9` 的 engines 决定：ports 契约单测依赖它，低于 22.18 会触发引擎警告。）
- 纯函数单测只跑 `web/test/`；组件层无 jsdom 环境，不做组件单测（见 TD-001）。
## 6. 决策入口（见 docs/decisions.md）
ADR-005 已定稿技术路线、平台、产品名 / 包名、双通道与语音 / 附件 / 历史取舍；学习域当前口径见 ADR-012（AI 整理成卡、软删显式恢复、Anki 导入契约）。新方案仍需先审核，不把历史待拍板清单当作未决状态。
- **评审遗留收口与未做项分层执行方案（v3，已独立审核 PASS；C1–C7/K2/K3/D3 已随 PR #10 合入 main）**：`docs/2026-12-30-post-review-cleanup-plan.md`。含 C1（K1 SVG 入口可用性对齐）/C2–C7、K2 符号锚点自检、K3 动态单测基线门禁、全条目「能否闭环」三档标注及 U1–U8 分层（U1–U8 与 TD-030/031 仍按各自拍板边界执行）。
- **PR #4～#10 合并后真机验收（2026-12-30～31，probe `4800fdd`）**：方案与报告见 `docs/2026-12-30-pr4-10-device-validation-plan.md`、`docs/2026-12-30-pr4-10-device-validation-report.md`（手机 `.apkg` 导出双因阻塞、SVG 默认审查循环 0/3 放行、TD-032 未闭环；报告 §7 列有 4 项待拍板事项）。文档总索引见 `docs/README.md`。
