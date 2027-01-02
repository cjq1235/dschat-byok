# DeepChat

基于 DeepSeek 官方开源 [chat-demo](https://github.com/deepseek-ai/chat-demo) 的 BYOK（Bring Your Own Key）聊天应用。提供纯静态 Web 前端和 Android WebView 薄壳，用户配置自己的 API Key 后，由设备直接请求所选的 API 服务，无需自建后端。

> 当前公开预览 Release：**[v0.2.8-preview](https://github.com/cjq1235/dschat-byok/releases/tag/v0.2.8-preview)**（versionName 0.2.8，versionCode 10）。这是一个独立开源项目，不是 DeepSeek 官方 App；API 可用能力、配额与费用由用户所用服务和账户决定。
>
> 维护者交接先读 [当前交接状态](docs/handoff.md)：其中记录公开预览包、AI 成卡真机证据、未覆盖范围和 Windows / WSL / 其他系统的环境差异。公开预览不代表已完成全应用真机验收。

## 下载与安装

1. 打开 [v0.2.8-preview Release](https://github.com/cjq1235/dschat-byok/releases/tag/v0.2.8-preview)，下载 `deepchat-debug-v0.2.8.apk`。
2. 在 Android 7.0 及以上设备安装；系统提示时允许安装未知来源应用。
3. 打开 **DeepChat**，进入设置，选择 API 通道并填入自己的 API Key。
4. 返回对话页即可使用。

当前发布的是 **debug 预发布包**，包名为 `com.selfdeep.chat.debug`，适合试用与真机验证，不等同于正式签名的生产版本。覆盖安装通常可保留本地数据；卸载应用会清除其本地数据，重要会话请先导出备份。

APK 大小为 2,668,567 字节，SHA-256 为 `50e84b9d1b26a69548c78a53ea56bad4a0e395be4d0069638d9d96a0777f7476`。本包包含会话级 AI 对话成卡（T1–T7）与耦合重构 Phase 0–2 的全部改动。

## 功能

- 多会话、流式回复、多轮上下文、停止生成、重新生成与消息分支。
- 深度思考、联网搜索、读链接、来源卡片与引用角标。
- Markdown、代码高亮、KaTeX 公式和 Mermaid 图表。
- 图片与文档附件、上传预览、语音转写和语音朗读。
- 草稿文本保存、历史会话 ZIP 导入导出、主题与中英文界面。
- 记忆卡片：单条 / 多选回复成卡；手动卡保留原文，半自动 / 自动卡由当前活动 Provider 整理为自包含 QA，半自动先进入候选、自动直接写正式卡。AI 失败零写入，不跨通道或自动重试，只允许用户显式重试。
- 学习管理：候选编辑（正反面 / 类型 / 挖空题面 / 标签 / 来源引用删除）、复习调度、连续组 / 独立卡、回收站、JSON / Markdown / Anki CSV 导出；Anki 导出旁提供导入说明，学习工作区问答复用当前活动通道。
- 默认使用 DeepSeek Anthropic 兼容接口；也可在设置中显式切换到 OpenAI 兼容接口。

OpenAI 兼容通道目前只提供文本对话，不启用附件、语音或联网工具。应用不会自动切换通道、复用另一通道的 Key 或跨通道重试。

## 隐私与权限

- **无自建后端**：网络请求由浏览器或 WebView 直接发往用户配置的 API 端点。
- **本地存储**：API Key 与设置保存在 localStorage；会话、消息与附件原件保存在 IndexedDB。数据位于浏览器或应用私有存储中，卸载应用会将其清除。
- **按需上传**：发送消息、上传附件或使用语音功能时，相应内容会提交给所选 API 服务。
- **密钥保护**：请勿把 API Key 写入截图、日志、Issue 或调试记录。debug 包开放 WebView 调试，只应在可信设备与调试环境中使用。

Android 权限保持最小化：

| 权限 | 用途 |
|---|---|
| 网络与网络状态 | 请求 API、上传附件和接收流式响应 |
| 录音 | 用户点击语音输入后申请系统运行时权限 |
| 修改音频设置 | 兼容部分 Android WebView 的麦克风初始化 |

不申请相机、外部存储、通知、唤醒锁或后台保活权限。

## 本地开发

### 环境要求

- Node.js 22.12+
- pnpm
- Android 出包：JDK 17、Android SDK 34 与 Build Tools 34.0.0

### 安装与检查

```bash
git clone https://github.com/cjq1235/dschat-byok.git
cd dschat-byok/web
pnpm install

pnpm type
pnpm lint
pnpm test
pnpm build
```

前端测试使用 `node:test`。如果 Windows 环境无法解析 `pnpm test` 中默认的 Unix tsx 加载器路径，可运行：

```bash
pnpm dlx tsx --test test/*.test.ts
```

如果 Windows `cmd` 也无法执行 `pnpm build` 中的 `NODE_ENV=production` 内联语法，可在 `web/` 下改用 Bash 执行等价步骤：

```bash
rm -rf dist
NODE_ENV=production pnpm exec rspack build -c rspack.config.ts
node ../work/collect-licenses.mjs
```

### 构建 Android debug APK

```bash
# 在仓库根目录执行；先完成上述前端生产构建
bash work/sync-web-to-shell.sh
node work/verify-shell-web.mjs
node --test work/verify-android-webview.mjs
bash shell-android/build-apk.sh
```

出包脚本会在项目级选择 JDK 17，并生成 `deliver/chat-app-debug.apk`。可通过 `JDK17_ROOT`、`JAVA_HOME` 和 `ANDROID_HOME` 指定本机工具链；不要把本机 SDK 路径、签名文件或 API Key 提交到仓库。

## 验证范围

当前 v0.2.8 公开预览包最近一次 Web 复验为 **550** 项 `node:test` 单测通过、0 失败，类型检查、代码检查与生产构建成功；Android debug 包 `assembleDebug` 构建成功（versionCode 10 / versionName 0.2.8）。无头 Chromium 探针覆盖真实 IndexedDB v11→v12 升级、跨域事务回滚与 DOMPurify 净化；390×844（780×1688）截图门禁覆盖聊天、设置、多选、候选、复习、管理、工作区与 SVG 降级等视图。候选 debug 包已核对包名、版本、包内前端资产与 SHA-256，当前哈希见 [维护者交接](docs/handoff.md)。

2026-12-27 的 AI 成卡 R1 已在一台华为 Android 10 设备上验证：手动卡保留原文，半自动消息通过真实 Android Enter 提交并生成、确认 AI 候选，自动生成正式卡与连续组 A `building`，Anki 导入帮助可打开关闭，CSV 在 AnkiDroid 中实际找到并导入 4/4。手动卡来源使用本地 fixture；真实 Web 搜索 / read_url 到 AI 成卡、AI 故障注入、策略与卡组交叉组合、mode A 封组和整组复习仍未执行。其他聊天全链路、后台或锁屏 SSE、TTS、OpenAI 通道、v4 历史 ZIP 往返及其他 Android/WebView 组合也不能据此外推为通过。判据见 [真机验收方案](docs/device-test-plan.md)。

## 项目结构

```text
web/                 React / TypeScript 前端与 node:test 测试
shell-android/       Android WebView 薄壳、Gradle 配置与出包脚本
docs/                架构、命名决策、功能矩阵、真机验收与技术债
work/                构建同步、静态回归、浏览器验证与排障记录
```

## 文档

- [维护者交接与当前状态](docs/handoff.md)
- [进度流水](docs/progress.md)
- [架构说明](docs/architecture.md)
- [命名与技术决策](docs/decisions.md)
- [真机调试经验](docs/device-debugging.md)
- [真机验收方案](docs/device-test-plan.md)
- [功能矩阵](docs/feature-matrix.md)
- [技术债与已知边界](docs/tech-debt.md)

## 上游与许可证

本项目衍生自 [deepseek-ai/chat-demo](https://github.com/deepseek-ai/chat-demo)，感谢 DeepSeek 开源。仓库采用 [MIT License](LICENSE)，保留上游 DeepSeek 的版权声明；前端构建还会把第三方依赖许可证聚合到 `dist/licenses/` 并随 APK 分发。
