# P2 独立复核报告（chat-app）

- 复核对象根：`/home/user/Doubao/chats/729305557991426/chat-app/`
- 复核角色：独立审核 agent，只审不改；未修改 `web/`、壳工程源码与方案文档结论。
- 复核日期：2026-12-24
- 复核方式：门禁在沙箱独立重跑（type/lint/build/test）、复跑真实模型探针、重跑壳出包脚本、解包 APK 逐项哈希与元信息核验、泄漏与原生桥扫描、环境实测、源码依赖方向核对。
- 对照前序：`docs/review/p0-review.md`、`p1-review.md`、`p1-final-review.md`。

---

## 1. 总体结论

**APPROVE（可进入 P3 验收门禁 + 结构测试加固）。**

一句话理由：debug APK 真实产出并经解包核验（153 个前端文件哈希与 `web/dist` 一致、包名/版本/权限/SDK 与自述相符、壳内无原生桥/保活/凭据），JDK17 绿色目录出包可复跑，web 侧 42 例单测与探针回归全过；剩余为已登记低优跟踪项与注释/文档滞后，不阻塞进入 P3。

---

## 2. 按复核要点逐条判定

### 要点 1 — 出包真实性：**PASS**

**APK 产物元信息（`aapt2 dump badging` 实测）**

| 项 | 实测值 | 自述 | 判定 |
|---|---|---|---|
| APK 路径/体积 | `deliver/chat-app-debug.apk`，2,072,732 字节（Zip/deflate） | 2,072,732 字节 | 一致 |
| package | `com.self.chatapp.placeholder.debug` | `com.self.chatapp.placeholder.debug` | 一致（debug 后缀 `.debug`） |
| versionCode / versionName | `1` / `0.1.0-placeholder` | 1 / `0.1.0-placeholder` | 一致 |
| minSdk / targetSdk / compileSdk | 24 / 34 / 34 | minSdk 24、compileSdk 34 | 一致 |
| 权限 | 仅 `INTERNET`、`ACCESS_NETWORK_STATE` | 仅两项 | 一致 |
| 应用名 | `ChatApp（占位）` | 占位 | 一致 |
| 启动 Activity | `com.self.chatapp.placeholder.MainActivity` | MainActivity | 一致 |

**assets/web 哈希核验（解包 APK 独立比对）**

- 解包 `deliver/chat-app-debug.apk` 到临时目录，`assets/web` 共 **153** 文件。
- 与 `web/dist` 逐文件 sha256 比对：**缺失 0、多出 0、哈希不一致 0**。
- `work/verify-shell-web.mjs`（assets 源目录 vs `web/dist`）：`dist 153 / assets 153`，`VERIFY_OK`，退出码 0。
- `work/shell-web-manifest.txt` 153 行（相对路径 + sha256），与同步脚本一致。

**APK 内泄漏/原生桥扫描（解包目录 + dex 字符串）**

- 长 `sk-` 密钥串、`ANTHROPIC_AUTH_TOKEN` 取值、`apiKey=` 长串：**0 命中**。
- `/home/user/...`、`.claude`、`settings.json`：dex 与 assets 内 **0 命中**。
- dex 字符串核查 `addJavascriptInterface / JavascriptInterface / AndroidBridge / WakeLock / PARTIAL_WAKE / startForeground / startService / Notification / getSystemService`：**0 命中**；dex 内仅 `MainActivity` 与 R 资源类。
- 前端 JS 内 `api-key":` 命中为 localStorage 键名，非凭据。

### 要点 2 — 壳合规：**PASS（带观察项）**

**MainActivity 职责边界（`app/src/main/java/com/self/chatapp/placeholder/MainActivity.java`）**

- 零业务逻辑：仅 WebView 容器、`WebSettings` 初始化、`onPause/onResume/onDestroy` 最薄生命周期、返回键处理；无对话/存储/鉴权/网络转发规则。
- 无原生桥：全文未注册 `addJavascriptInterface`（dex 字符串复核 0 命中）。
- 返回键：`onBackPressed()` 内 `webView.canGoBack() → webView.goBack()`，否则 `super.onBackPressed()`，符合历史回退语义。
- WebView 加载 `file:///android_asset/web/index.html`；JS/DOM Storage/Database 启用。

**JDK17 引导与出包脚本（`tools/ensure-jdk17.sh`、`build-apk.sh`）**

- `ensure-jdk17.sh`：探测 `JAVA_HOME` → `/usr/lib/jvm/java-17-openjdk-amd64` → `$JDK_ROOT` 候选，`major_version` 校验必须等于 17；非 17 跳过；缺失从 Adoptium Temurin 17 解压到绿色目录并复验主版本。
- 不写系统 `/usr`、不永久改全局；`--print-home`/`--export` 仅输出当前 shell 片段。
- `build-apk.sh`：捕获引导脚本 `JAVA_HOME` 后，构建前二次校验主版本=17，非 17 拒绝出包；`ANDROID_HOME` 默认 `/home/user/android-sdk`，缺失报错退出；缺前端产物报错退出。
- Release 签名凭据外置 `deploy/signing.properties`（工程内无 `deploy/` 目录，无口令/keystore 入库）；缺失时 release 未签名。

**观察项**

- `WebSettings` 开启 `allowFileAccessFromFileURLs(true)` 与 `allowUniversalAccessFromFileURLs(true)`，为加载 `file://` 本地素材所需，放宽了 file origin 同源策略；真机 origin/CORS 放行随 TD-003 待点验。
- 壳代码内注释滞后（见要点 5 与清单 P2-1）。

### 要点 3 — 构建可复现性：**PASS**

**环境实测（与 `docs/device-environment.md` 对照）**

| 项 | 实测 | 文档记载 | 判定 |
|---|---|---|---|
| 系统默认 Java | OpenJDK `11.0.33.1`（`/usr/bin/java`） | 11.0.33 | 一致 |
| JDK17 | `/home/user/jdk17/jdk-17.0.21.1+2`，Temurin `17.0.21.1+2` | 同路径 | 一致 |
| 引导脚本探测 | `JDK17 已命中：/home/user/jdk17/jdk-17.0.21.1+2` | 同 | 一致 |
| Android SDK | platform `android-34`、Build Tools `34.0.0` | android-34 / 34.0.0 | 一致 |
| 虚拟化 | 无 `/dev/kvm`、无 emulator/avdmanager/docker/podman | 同 | 一致 |

**复跑出包**

- `bash shell-android/build-apk.sh`：`BUILD SUCCESSFUL in 21s`，**33 actionable tasks**（与自述 33 tasks 一致），退出码 0。
- 复跑后 APK sha256 与复跑前一致（`be840813…a81b9`，2,072,732 字节），产物稳定。
- AGP 8.5.2（`build.gradle:1` plugins）、Gradle 8.7（`gradle-wrapper.properties`）、compileSdk 34 / minSdk 24 配置自洽；`sourceCompatibility/targetCompatibility = VERSION_17`。
- 说明：本轮重跑任务全部 `UP-TO-DATE`（增量缓存命中），未强制 clean 重建；产物哈希与原包一致，未发现被改坏。

### 要点 4 — web 回归：**PASS**

| 门禁 | 命令 | 复核结果 | 自述 | 判定 |
|---|---|---|---|---|
| 类型检查 | `pnpm type` | 退出 0，无类型报错 | 退出 0 | 一致 |
| 代码检查 | `pnpm lint` | `0 warnings / 0 errors`，139 文件 | 0/0 | 一致 |
| 纯函数单测 | `pnpm test` | `# tests 42 / # pass 42 / # fail 0` | 42 过、未增删 | 一致 |
| 生产构建 | `pnpm build` | 成功，`dist/` **153 文件 / 4.6M** | 153 / 4.6M | 一致 |
| 真实模型探针 | `node work/p0-real-turn.mjs` | `done`、80 字、`200`、`text/event-stream`、6093 字节、96 帧、`JS_ERRORS []` | 73 字 / 5856 字节 / 92 帧 | 状态码/类型/无报错一致；字节/帧为模型波动 |

- 42 例分布未变（branches 5、errors 6、historySchema 3、parseEvent 5、reply 10、sse 6、storage 3、utils 4）；无 skip/only。
- web build 重生成 dist 后，`verify-shell-web.mjs` 复跑仍 `VERIFY_OK`。

### 要点 5 — 文档一致性与证据分层：**PASS（带观察项）**

**债登记核对**

| 债项 | 状态 | 位置 |
|---|---|---|
| TD-013 JDK17 隔离与出包边界 | ✅ 已登记（部分闭环） | `tech-debt.md` TD-013 |
| TD-014 壳身份占位待拍板 | ✅ 已登记（待决策） | `tech-debt.md` TD-014 |
| TD-003 file:///origin | ✅ 待验证 | `tech-debt.md` TD-003 |
| TD-004 / TD-004a 真机差异 / 后台续流 | ✅ 待验证 | `tech-debt.md` TD-004 / TD-004a |
| TD-009 LICENSE 聚合 / TD-010 硬编码 / TD-011 rAF 端口 / TD-012 AudioContext | ✅ 在册 | `tech-debt.md` |

**证据分层**

- 文档明确区分：Gradle/AGP 构建本机可闭环；模拟器/真机运行时（WebView 渲染、录音/播放、后台冻结续流、`file://`/自定义 origin）不可沙箱闭环，待真机或具备 KVM 环境（`device-environment.md` §5.2、TD-013）。未把模拟器/真机运行时标为已通过。
- `plan.md` P2 三条回填 ✅；P3 仍 ⬜；`architecture.md` §2.4 已补 `adapters/visibility.ts`、`speech/tts.ts`。

**观察项（注释/文档滞后）**

- 壳代码注释仍写旧结论：`MainActivity.java:24-25` 称"本沙箱 JDK 11 不兼容…壳骨架未在沙箱执行 gradle 构建，出包待可用环境（TD-013）"；`shell-android/build.gradle:1` 称"本沙箱 JDK 11 不可构建，出包待可用环境"。与现状（绿色 JDK17 已出 debug APK）矛盾，需更新措辞。
- `AGENTS.md:45`、`README.md:8`、`README.md:26` 仍用"P2 阶段落位后 / P2 落位"措辞，与壳已落位现状轻微滞后。
- `shell-android/` 无 `.gitignore`（`app/build/` 11M、`.gradle/` 缓存未忽略）；`local.properties` 含本机 SDK 路径（非凭据，通常不入库分发），建议评估。

### 要点 6 — 参考文档核对：**PASS**

- `docs/reference/harness-engineering.md`：标注来源 OpenAI 官方博客、作者、日期与原文链接，为要点归档，结构完整。
- `docs/reference/harness-engineering-review.md` 现状判断与代码核对：
  - 分层单向、端口抽象、纯函数可测、知识库共置、审核循环等结论与前几轮代码核对一致。
  - §2.1 建议的"依赖方向结构测试"**尚未实现**：`web/test/` 无结构/分层方向测试文件（`NO_STRUCT_TEST`），属待办加固项，不计为 FAIL。
  - §3 边界校准（构建可沙箱闭环、运行时不可）与 TD-013 / device-environment 事实对齐。
- 5 项待拍板仍保持未决（见第 4 节），reference 文档未替其定稿。

---

## 3. 返工 / 缺口清单（按严重度排序）

> 结论为 APPROVE，当前无 P0/P1 必须返工项；以下为 P2 跟踪与文档对齐项，不阻塞进入 P3。

### P2-1 壳代码注释滞后于 JDK17 出包现状
- **问题**：MainActivity 与根 build.gradle 注释仍表述"JDK11 不可构建、未出包、待可用环境"，与已用绿色 JDK17 出 debug APK 的事实矛盾。
- **位置**：`shell-android/app/src/main/java/com/self/chatapp/placeholder/MainActivity.java:24-25`；`shell-android/build.gradle:1`。
- **依据**：TD-013 已标"部分闭环"；`build-apk.sh` 复跑 `BUILD SUCCESSFUL`、APK 解包核验通过；注释未同步更新。
- **建议动作**：把注释改为"本机绿色 JDK17 可出 debug APK；模拟器/真机运行时表现待外部设备点验（TD-003/004/004a）"，与 device-environment.md 口径一致。

### P2-2 入口文档"P2 落位"措辞回填
- **问题**：AGENTS/README 仍以"P2 阶段落位后"描述壳构建，滞后于壳已落位现状。
- **位置**：`AGENTS.md:45`；`README.md:8`、`README.md:26`。
- **建议动作**：回填为当前状态（壳骨架与 debug APK 已出包，真机运行时待验）。

### P2-3 壳工程整洁度与本地配置入库评估
- **问题**：`shell-android/` 缺 `.gitignore`，`app/build/`、`.gradle/` 缓存未忽略；`local.properties` 含本机 SDK 路径。
- **位置**：`shell-android/`；`shell-android/local.properties:2`。
- **依据**：`du -sh shell-android/app/build shell-android/.gradle` = 11M / 380K；local.properties 非凭据但属本机环境配置。
- **建议动作**：补 `.gitignore` 忽略 `app/build/`、`.gradle/`、`local.properties`；确认 SDK 路径在文档/脚本内可由 `ANDROID_HOME` 覆盖。

### P2-4 已登记债项按计划跟踪（不返工）
- TD-009 第三方 LICENSE 聚合进 `dist/licenses/` 或 NOTICE；TD-010 模型/提示词/审核等级可配置化评估；TD-011 rAF 调度端口；review §2.1 依赖方向结构测试加固；TD-003/004/004a 真机与 origin 点验；探针响应片段留存。

---

## 4. 待用户拍板项登记核对表

| # | 待拍板项 | 是否已登记 | 登记位置 | 是否被擅自定稿 |
|---|---|---|---|---|
| 1 | 技术路线：A 复用 chat-demo / B 原生重写（推荐 A） | ✅ 已登记 | `decisions.md:28`、汇总第 1 项；TD-006 | 否。勾选框未勾，A 仅沙箱临时验证 |
| 2 | 目标平台：仅 Android APK，还是同时要 Web / 桌面版 | ✅ 已登记 | `decisions.md` 汇总第 2 项；TD-014 | 否。壳为占位骨架 |
| 3 | 产品名与安卓包名 | ✅ 已登记 | `decisions.md` 汇总第 3 项；TD-014 | 否。`com.self.chatapp.placeholder` / "ChatApp（占位）" 为占位 |
| 4 | 协议通道：仅 Anthropic 兼容线，或另加 OpenAI 兼容线 | ✅ 已登记 | `decisions.md` 汇总第 4 项 | 否。源码无 OpenAI 端点 |
| 5 | 功能取舍：语音 ASR/TTS、附件、历史 ZIP | ✅ 已登记 | `decisions.md` 汇总第 5 项；`plan.md` 功能取舍段 | 否。基线默认保留，未定稿 |

补充：未发现账号、云同步、推送、计费、服务端留存等后端能力进入壳或前端；Release 签名凭据外置、未入库。

---

## 5. 可保留的观察项

1. 本轮壳构建复跑全 `UP-TO-DATE`（增量缓存）；若需更强可复现证据，P3 可补一次 `clean` 后全量 `assembleDebug`，记录任务数与产物哈希。
2. 壳 `allowFileAccessFromFileURLs` / `allowUniversalAccessFromFileURLs` 为 file:// 本地素材加载所必需；真机点验时重点复核该放宽与 TD-003 origin/CORS 行为。
3. `web/test/` 可补依赖方向结构测试（review §2.1）：静态扫描 import 边，断言 api 不反向依赖、components 不直连 api、领域纯函数不碰 DOM；纯静态、无需 jsdom，沙箱可闭环。
4. 探针字节/事件帧计数基于页面内 fetch 包一层与 `response.clone()`，流式被消费时 response 路径 clone 读取可能失败（脚本已 try/catch 兜底），属已知实现限制。
5. 本轮复核未改动任何产品源码与方案文档结论；除本报告外未产出其他文件。
