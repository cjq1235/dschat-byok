# dschat-byok

**DeepChat** —— 自用 DeepSeek BYOK 聊天应用（应用名 **DeepChat**，Android 包名 `com.selfdeep.chat`）。

把 DeepSeek 官方开源的 [chat-demo](https://github.com/deepseek-ai/chat-demo) 包装成可独立安装运行的应用：用户自带 API Key（BYOK, Bring Your Own Key），请求直连 DeepSeek 官方 API，不经过任何第三方服务器。

## 项目目标

- 基于 DeepSeek 官方开源的 chat-demo 前端，打包为可独立安装运行的 App。
- 用户填写自己的 DeepSeek API Key，请求直连 DeepSeek 官方 API，不经过任何第三方服务器。
- 功能体验对齐官方 DeepSeek 服务。
自用 BYOK（Bring Your Own Key）聊天应用：**纯静态 React/TypeScript 前端 + Android WebView 薄壳**，无自建后端、无账号体系、无云同步、无推送、无计费。模型对话、联网搜索、链接阅读、附件解析、语音识别 / 合成等均由浏览器直接调用用户配置的线上 API。

## 当前能力

- **官方 DeepSeek Anthropic 兼容线（默认）**：联网搜索、读链接、附件上传、语音识别（ASR）、语音合成（TTS）、历史会话导出（ZIP）等均走线上 API。
- **可选 OpenAI 兼容线**：仅对接 `/v1/chat/completions` 的文本对话；在该线下工具调用、附件、语音能力禁用并提示切回 Anthropic 兼容线。**禁止自动切换通道、禁止自动更换 Key、禁止跨通道重试。**
- 可在设置中配置模型、系统提示词、审核等级（**审核等级当前仅支持 `high`**）。
- 图搜结果缩略图展示；草稿文本本地持久化；第三方开源许可证随包保留（聚合清单随前端构建生成，源端许可证见 `web/LICENSE`）。

## 技术栈与测试

- 前端：React 18 / TypeScript 7 / rspack / zustand。
- 测试：纯函数 `node:test` 单测 **91 例**（消息组装、事件归一、错误分类、历史 schema、SSE 解码、存储夹具、分层依赖方向、来源归并、OpenAI 编解码、Provider 配置、凭据隔离、调度端口、草稿持久化等），另含依赖方向结构测试。
- L1–L4 沙箱门禁（类型检查 / lint / 单测 / 结构方向）已通过。

## 快速开始

前置：Node 22.12+、pnpm；Android 出包需 Android SDK 34（`ANDROID_HOME`）与 JDK 17。

```bash
# 1. 前端依赖安装与生产构建
cd web
pnpm install
pnpm build

# 2. 回到仓库根，把构建产物同步进壳工程静态资产目录
cd ..
bash work/sync-web-to-shell.sh

# 3. 构建 Android debug APK
bash shell-android/build-apk.sh
```

- 出包脚本经 `shell-android/tools/ensure-jdk17.sh` 做项目级绿色 JDK17 隔离（不写系统 `/usr`、不永久修改全局 `JAVA_HOME`/`PATH`）；可通过环境变量 `JDK17_ROOT` 指定绿色 JDK 目录。
- 常用前端命令（在 `web/` 下）：`pnpm type`（类型检查）、`pnpm lint`（静态检查）、`pnpm test`（单测）。

### 探针与回归脚本

`work/` 下的探针与回归脚本（`p0-real-turn.mjs`、`real-regression.mjs`、`smoke.mjs`、`shots.mjs` 等）仅用于沙箱自检：

- Key **只在运行时**从本地 `~/.claude/settings.json` 的 `env.ANTHROPIC_AUTH_TOKEN` 读取，可用环境变量 `SETTINGS_JSON` 覆盖该文件路径；
- Key 不入库、不写入产物、不落盘到源码 / 日志 / 截图 / APK；脚本成功路径不记录响应内容，失败诊断仅保留脱敏、截断的片段。

## v0.2.3 白屏专项说明

v0.2.3 针对真机白屏加入兼容垫片（`Object.hasOwn` / `Array.prototype.at` / `Object.fromEntries`）、根与单条消息两级 ErrorBoundary 与脱敏调试诊断面板（默认关闭，支持一键复制诊断）。沙箱内已通过真实 Chromium 错误边界压测与缺方法模拟检查；**真机复核仍待用户实测确认，未把沙箱通过当作真机通过**。

## 真机边界

沙箱 Chromium 与 APK 构建 / 解包哈希已验证；以下项仍需在真机上验收，不可由沙箱替代：Android WebView 运行时表现、后台冻结续流、录音与播放、origin / CORS 表现。真机验收按 `docs/device-test-plan.md` 执行。

## 诚实标注

- 包名 `com.selfdeep.chat`；debug 构建加后缀 `.debug`（`com.selfdeep.chat.debug`）。
- 包名变更即新应用：**旧占位包的本地 IndexedDB / localStorage 数据不自动迁移**。
- release 签名凭据只从工程外 `deploy/signing.properties` 读取，文件与 keystore 均不入库；缺失时 release 保持未签名。

## 目录结构

- `web/` — 前端应用（协议 / 领域 / 展示）与纯函数单测 `web/test/`
- `shell-android/` — Android WebView 薄壳与出包脚本
- `docs/` — 架构、决策、路线图、进度、技术债、真机验收方案
- `work/` — 探针、回归脚本与截图证据（`work/shots/`）
## 上游与致谢

本项目衍生自 [deepseek-ai/chat-demo](https://github.com/deepseek-ai/chat-demo)，原项目采用 MIT 协议。按协议要求保留其版权声明与协议文本，感谢 DeepSeek 开源。

## License

[MIT](LICENSE)，包含上游 DeepSeek 的版权声明。