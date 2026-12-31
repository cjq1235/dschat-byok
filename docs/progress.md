# 进度流水

> 格式：日期 | 完成项 | 阻塞/待验证 | 下一步。

## 2026-12-23
- 盘点参考工程：vibe-learning desktop（core/app 分层 + 四层验收）、horosa-android（WebView 薄壳 + 最小权限）、deepseek-harness（能力分层命名）、chat-demo（官方 MIT 协议基线）。
- 新建工程骨架：`web/`、`shell-android/`、`deliver/`、`work/`、`docs/`。
- 产出方案：AGENTS.md、architecture.md、decisions.md、plan.md、tech-debt.md。
- 阻塞：技术路线与平台/协议/功能取舍待用户拍板（见 decisions.md）；尚未复制源码、未装依赖、未出包。
- 下一步：路线确认后进入 P0，复制基线并构建验证。

## 2026-12-24（P0 构建链 + 真实对话闭环，沙箱内）
- 基线落位：`web/` 复制 chat-demo 源码 170 文件（排除 node_modules/.git/dist）。
- 依赖：`pnpm install --no-frozen-lockfile` 成功（2m55s，项目内 react 18.3.1 / ts 7.0.2 / rspack 2.0.2 等）。
- 构建：`pnpm build` 成功（Rspack compiled 10.19s）；`dist/` 4.6M、153 文件，index.html 引用 main 哈希 js/css。
- 无头真实对话：`work/p0-real-turn.mjs`，本地静态服务托管 dist，注入本机 Key（不落盘产物），390×844，关闭 thinking/search；一轮真实模型回流 76 字，done，`pageerror` 与 console error 均为空。
- 排查：首轮出现的 404 为浏览器自动请求 `/favicon.ico`（产物未引用），测试脚本返 204 后归零，非产物缺陷。
- 证据分层：以上仅为沙箱 Chromium 内结论；Android WebView 的 fetch/流/录音/音频播放差异、后台冻结与续流仍待真机点验，未宣称通过。
- 结论：路线 A（复用 chat-demo React 基线）构建链在沙箱可行；待审核 agent 复核后进入 P1（规则抽纯函数 + 补单测）。
- 阻塞/待验证：路线 A/B、平台、产品名/包名、OpenAI 兼容线、语音/附件/历史取舍仍待用户拍板；基线无自动化测试，P1 需补。

## 2026-12-24（P1 分层收口 + 纯函数单测 + 探针增强，沙箱内）
### 完成项
- **P1-1 文档回填**：`AGENTS.md`/`README.md`/`docs/plan.md` 把「待审核/未落位/未出包」改为 P0 沙箱闭环已复核现状；plan.md P0 四条回填（沙箱已验 ✅，真机/origin 待验 ⚠️）；README/AGENTS 补实际命令 `pnpm dev` / `pnpm build` / `pnpm type` / `pnpm test` / `pnpm lint` / `pnpm format`。
- **P1-2 路线状态**：`decisions.md` 注明当前按路线 A 落位仅为沙箱内临时验证路径，正式 A/B 取舍仍待用户确认；5 项待拍板保持未决，未替用户定稿。
- **P1-3 分层收口（遵守 ADR-004，不改产品交互、不换技术栈）**：
  - 错误对象下沉：`ApiError`/`ApiErrorKind` 从 `api/client.ts` 移到纯模块 `api/errors.ts`，解除 errors↔client 循环，错误规则可在 Node 直接加载；client/speech/readAloud/types/store 改为从 errors 引入。
  - 存储抽象：新增 `storage/ports.ts`（`KvPort`/`SessionPort` 接口）、`storage/memory.ts`（内存 KV + 内存会话端口夹具）、`storage/localKv.ts`（localStorage 适配）、`storage/indexedDbSession.ts`（idb 适配，委托 `chat/db.ts`）。`settings.ts` 改为经 `KvPort` 读写，不再直接碰 localStorage；`store.ts`/`backup.ts` 会话与附件读写改经 `SessionPort`。
  - 副作用收口：`adapters/persistence.ts` 承接 `visibilitychange`/`pagehide` 绑定与摘除；`store.ts` 导出 `flushPendingSessions()` 供适配层回调，不再直接 `addEventListener`。
  - 展示层去直连：`settings/apiKey.ts`（校验通过后再保存编排 + 错误分类透传）、`speech/asr.ts`（ASR 适配编排）；`useApiKeyForm.ts`、`useVoiceInput.ts` 改经领域/适配层，不再直连 `api/client`、`api/speech`。
- **P2-1 技术债**：`tech-debt.md` 增 TD-004a「后台冻结 / 后台 SSE 续流」真机待验证子项；TD-001 标注纯函数单测部分闭环。
- **P2-2 探针增强**：`work/p0-real-turn.mjs` 采集 HTTP 状态码、Content-Type、响应字节数、SSE 事件帧数、notice 文案；DIST/settings.json/playwright/chromium/proxy/提问均可环境变量覆盖，DIST 默认相对探针文件解析；探针与证据仍留在 `work/`，不进入 `dist/`。
- **P2-3 架构文档**：`architecture.md` §2 补全 attachments/settings/location/locationData/uploadExts/markdown/speech 等模块归属，新增适配层小节；第三方许可证（katex/mermaid/prismjs/fflate MIT、idb ISC）随包保留未闭环，登记 TD-009。
- **P2-4 硬编码登记**：`store.ts` 顶部 `MODEL`/`SYSTEM_PROMPT`/`SAFETY_CHECK` 本轮未改默认值、未做可配置化，登记 TD-010 待评估是否纳入设置项。

### 门禁真实结果（2026-12-24 沙箱复跑）
| 门禁 | 命令 | 结果 |
|---|---|---|
| 类型检查 | `pnpm type`（`tsc -p tsconfig.json`） | 退出码 0，无类型报错 |
| 生产构建 | `pnpm build`（rspack 2.0.2） | 退出码 0，Rspack compiled 10.62s；`dist/` **153 个文件、4.6M** |
| 纯函数单测 | `pnpm test`（node:test + tsx 加载 TS） | **42 例通过 / 0 失败**（branches 5、errors 6、historySchema 3、parseEvent 5、reply 10、sse 6、storage 3、utils 4） |
| 真实对话探针 | `node work/p0-real-turn.mjs` | 退出码 0；`OUTCOME=done`；回流 86 字；API 状态 200、`text/event-stream`；克隆流 6789 字节、108 个事件帧；`JS_ERRORS=[]`；notice 无（字节/事件数随本次模型响应波动） |
| 泄漏扫描 | `sk-` 长串 / `/home/user/` / `.claude` / `settings.json` / `ANTHROPIC_AUTH_TOKEN` 取值 | 源码/docs/work/`dist/` 无真实密钥命中；`.claude`/`settings.json` 仅探针配置名与既有评审文档引用；`dist/` 无绝对路径与密钥 |
| 代码检查 | `pnpm lint`（oxlint） | 0 warning / 0 error（附加门禁，非硬要求） |

### 未闭环 / 待真机（沙箱不可替代，未宣称通过）
- Android WebView 内 fetch/ReadableStream/录音/音频播放与桌面 Chromium 差异（TD-004）；后台冻结、后台 SSE 续流与切回前台是否补齐（TD-004a）；`file://` 与 WebView 自定义 origin 下 CORS、本地存储放行（TD-003）。
- 第三方 LICENSE 文本未聚合进 `dist/`（TD-009）；模型/系统提示/审核等级是否入设置（TD-010）。
- 5 项拍板（路线 A/B、平台、产品名/包名、OpenAI 兼容线、语音/附件/历史取舍）仍待用户确认。
## 2026-12-24（P1 收尾：残余耦合收口 + 清单/错误现场对齐，沙箱内）
### 完成项
- **存储端口收口残余**：`services/attachments.ts`、`services/chat/history/importArchive.ts`、`services/chat/history/exportArchive.ts` 不再直连 `chat/db.ts`，一律改经 `SessionPort`（`storage/indexedDbSession.ts` 适配实现）；`chat/db.ts` 现仅作端口适配实现，领域层不再直接 import。`StoredFile` 类型统一收归 `storage/ports.ts`，db.ts 复用端口类型，消除重复定义。`reportStorageError` 由适配层 `indexedDbSession.ts` 导出，store.ts 不再引用 db 模块。
- **领域层 DOM 读取收口**：`chat/store.ts` 对 `document.visibilityState` 的直接读取改为经新增 `adapters/visibility.ts` 端口（`browserVisibility.isHidden()`），领域规则不直接碰 document；无 document 环境默认不隐藏。
- **TTS 编排对称收口**：参照 ASR `speech/asr.ts` 抽 `speech/tts.ts`（`synthesizeSpeech` + 复用 `TTS_SAMPLE_RATE`）；`speech/readAloud.ts` 不再直连 `api/speech.ts` 协议层，AudioContext 排程播放副作用仍留在展示/副作用层。
- **技术债补登**：TD-011（store 内 `requestAnimationFrame` 调度原语尚未抽端口）、TD-012（录音/朗读 AudioContext 为 ADR-004 明确保留在副作用层的浏览器能力，不做纯函数化）。
- **功能清单逐项核对**（对照 `web/src/components/`、`web/src/services/` 实际接线，未为对齐新增产品功能）：

| 清单功能 | 状态 | 接线位置 |
|---|---|---|
| 会话管理（多会话/切换/重命名/删除/分支） | 已接线 | `chat/store.ts`、`components/sider`、`components/session`、`messages/BranchSwitcher.tsx` |
| 流式回流 | 已接线 | `api/client.ts`（`streamMessage`）、`api/sse.ts`、`chat/reply.ts` |
| 深度思考 | 已接线 | `settings.thinking` 开关、思考块渲染（`messages/ReplyArea.tsx`、`thinking.markdown.css`） |
| 联网搜索 | 已接线 | `settings.search` 开关、`web_search` 事件、`components/search/SearchPanel.tsx`、`SourceCard.tsx` |
| 读链接 | 已接线 | `web_fetch` / `read_link` 工具块（`chat/reply.ts`） |
| 来源引用 | 已接线 | `citations` 归一、`components/search/CitationLink.tsx` |
| 附件 | 已接线 | `services/attachments.ts`、`messages/MessageFile.tsx`、`chat/types.ts` |
| ASR / TTS | 已接线 | `speech/recorder.ts`+`speech/asr.ts`；`speech/readAloud.ts`+`speech/tts.ts` |
| Markdown / 高亮 / KaTeX / Mermaid | 已接线 | `components/markdown/`（Markdown/CodeBlock/MathFormula/MermaidDiagram/Link） |
| 主题 / 语言 | 已接线 | `settings.themePreference`、`settings.locale`/`setLocale`、`i18n` |
| 历史导入导出 | 已接线 | `chat/backup.ts`、`chat/history/`（ZIP 读写）、`settings/SettingsDialog.tsx` data 区 |
| 图搜结果图片 | 裁剪（TD-002） | `api/types.ts` 仅存 `image_url` 字段，无图片渲染；来源以文字 + 链接呈现 |

- **错误现场 / 勾选对齐**：`plan.md` 回填功能清单 ✅、图搜裁剪点 ✅；错误现场结构化标 ⚠️（探针已采状态码/Content-Type/字节/事件数/notice，响应片段留存仍缺）；`AGENTS.md`/`README.md` 单测命令由原始 `node --import <tsx-loader> --test test/` 改为与 `package.json` 脚本一致的 `pnpm test`，并补 `pnpm lint`。
- **TD-002 现状复核**：基线现状未变，`image_url` 仍仅存不展示，条目保留有效，无需更新。

### 门禁真实结果（2026-12-24 沙箱复跑）
| 门禁 | 命令 | 结果 |
|---|---|---|
| 类型检查 | `pnpm type`（`tsc -p tsconfig.json`） | 退出码 0，无类型报错 |
| 代码检查 | `pnpm lint`（oxlint） | 0 warning / 0 error（139 文件） |
| 生产构建 | `pnpm build`（rspack 2.0.2） | 退出码 0，Rspack compiled 9.59s；`dist/` **153 个文件、4.6M** |
| 纯函数单测 | `pnpm test`（node:test + tsx 加载 TS） | **42 例通过 / 0 失败**（与上轮持平，本轮为分层收口未增删用例；分布：branches 5、errors 6、historySchema 3、parseEvent 5、reply 10、sse 6、storage 3、utils 4） |
| 真实对话探针 | `node work/p0-real-turn.mjs` | 退出码 0；`OUTCOME=done`；回流 87 字；API 状态 200、`text/event-stream`；6790 字节、108 个事件帧；`JS_ERRORS=[]`；notice 无 |
| 泄漏扫描 | `sk-` 长串 / `/home/user` / `.claude` / `settings.json` / 令牌取值 | `web/src` 0 命中；`web/dist` 无密钥/绝对路径/配置名命中（CSS/JS 内 `sk-` 为骨架屏类名与 CSS 哈希片段，非 API Key）；`/home/user`/`.claude`/`settings.json` 仅出现在评审文档与本进度流水的扫描描述中 |

### 未闭环 / 待真机（沙箱不可替代，未宣称通过）
- Android WebView 内 fetch/ReadableStream/录音/音频播放差异（TD-004）；后台冻结、后台 SSE 续流（TD-004a）；`file://` 与 WebView 自定义 origin 下 CORS、本地存储放行（TD-003）。
- 探针尚未留存响应片段（错误现场结构化剩余项）；第三方 LICENSE 聚合进 `dist/`（TD-009）；模型/系统提示/审核等级是否入设置（TD-010）；rAF 调度端口（TD-011）。
- 5 项拍板（路线 A/B、平台、产品名/包名、OpenAI 兼容线、语音/附件/历史取舍）仍待用户确认，源码与文档未替其定稿。
## 2026-12-24（P2 安卓 WebView 薄壳骨架 + 本机绿色 JDK17 出 debug APK）
### 完成项
- **壳骨架（壳零业务、无原生桥主路径）**：
  - `shell-android/settings.gradle` / `build.gradle` / `gradle.properties` / `gradle/wrapper/gradle-wrapper.properties`（Gradle 8.7，AGP 8.5.2，compileSdk 34，minSdk 24）。
  - `app/build.gradle`：namespace/applicationId 占位 `com.self.chatapp.placeholder`，versionCode 1、versionName `0.1.0-placeholder`；release 签名凭据外置 `deploy/signing.properties`（缺失则未签名，壳内不写口令/密钥）。
  - `app/src/main/AndroidManifest.xml`：仅 `INTERNET`、`ACCESS_NETWORK_STATE`；不申请保活/唤醒锁/前台服务/通知权限。
  - `app/src/main/java/com/self/chatapp/placeholder/MainActivity.java`：WebView 容器 + JS/DOM Storage 启用 + 返回键优先历史回退 + onPause/onResume/onDestroy 最薄生命周期；**未注册 `addJavascriptInterface`**，无对话/存储/鉴权/网络转发业务规则。
  - 占位资源：`res/values/strings.xml`（"ChatApp（占位）"）、`res/values/styles.xml`、`res/drawable/ic_launcher.xml`。
- **JDK17 绿色目录引导**：`shell-android/tools/ensure-jdk17.sh`（探测已有 JDK17 并校验主版本必须 17，缺失时从 Adoptium 下载解压到 `$JDK17_ROOT`，支持 `--print-home`/`--export`）；复制 gradle wrapper（`gradlew`/`gradlew.bat`/`gradle-wrapper.jar`）；`local.properties` 指向本机 SDK。
- **前端同步与核验脚本**：`work/sync-web-to-shell.sh`（清旧复制 `web/dist` → `app/src/main/assets/web`，生成 sha256 清单 `work/shell-web-manifest.txt`）；`work/verify-shell-web.mjs`（比对 assets/web 与 web/dist 哈希，输出缺失/多出/不一致，退出码反映一致性）。
- **出包脚本**：`shell-android/build-apk.sh` 捕获 `ensure-jdk17.sh --print-home` 导出 `JAVA_HOME`/`PATH`，拒绝继承系统 Java11；探测 `ANDROID_HOME`（默认 `/home/user/android-sdk`）；`./gradlew :app:assembleDebug --no-daemon`，产物落 `shell-android/deliver/`。
- **文档**：新建 `docs/device-environment.md`（JDK17 位置/版本/安装包/引导脚本/系统 Java11 现状、免安装隔离原则、可复现命令、卡壳信号、无 KVM/模拟器边界）；`architecture.md` §2.4 补登 `adapters/visibility.ts`、`speech/tts.ts`；`tech-debt.md` 增 TD-013（JDK17 隔离与出包边界）、TD-014（壳身份占位待拍板）；`plan.md` P2 回填。

### 出包真实结果（2026-12-24 本机绿色 JDK17）
| 项 | 结果 |
|---|---|
| 构建命令 | `shell-android/build-apk.sh`（JDK17 `/home/user/jdk17/jdk-17.0.21.1+2`，AGP 8.5.2，Gradle 8.7） |
| 构建结论 | **BUILD SUCCESSFUL**，33 tasks；退出码 0 |
| APK 路径 | `deliver/chat-app-debug.apk` |
| APK 体积 | 2,072,732 字节（约 2.0 MB） |
| 包名 / 版本 | `com.self.chatapp.placeholder.debug`，versionCode 1，versionName `0.1.0-placeholder`（占位，待拍板 TD-014） |
| Manifest 权限 | 仅 `INTERNET`、`ACCESS_NETWORK_STATE`；无 service / 唤醒锁 / 前台服务 / 通知 |
| 前端哈希核验 | 解包 `assets/web` 153 文件，与 `web/dist` 比对：缺失 0、多出 0、哈希不一致 0 |
| APK 泄漏扫描 | `sk-` 长串 / `/home/user` / `.claude` / `settings.json` / 令牌取值均 0 命中；`addJavascriptInterface` 0 处 |

### 门禁真实结果（2026-12-24 web 侧复跑）
| 门禁 | 命令 | 结果 |
|---|---|---|
| 类型检查 | `pnpm type` | 退出码 0，无类型报错 |
| 代码检查 | `pnpm lint` | 0 warning / 0 error |
| 生产构建 | `pnpm build` | 退出码 0，Rspack compiled 9.81s；`dist/` **153 个文件、4.6M** |
| 纯函数单测 | `pnpm test` | **42 例通过 / 0 失败**（分布：branches 5、errors 6、historySchema 3、parseEvent 5、reply 10、sse 6、storage 3、utils 4） |
| 真实对话探针 | `node work/p0-real-turn.mjs` | 退出码 0；`OUTCOME=done`；回流 73 字；API 200、`text/event-stream`；5856 字节、92 事件帧；`JS_ERRORS=[]`；notice 无 |
| 泄漏扫描 | 源码/docs/work/dist/壳工程 | `sk-` 长串 0、令牌取值 0；`/home/user` 仅命中本机 SDK/JDK 路径与评审/进度文档描述及 gradle 本地构建缓存（`app/build/`、`.gradle/`，不打包进 APK，APK 内复核 0 命中）；`.claude`/`settings.json` 仅探针按名读取与评审文档引用 |

### 未闭环 / 待外部环境（未宣称已通过）
- 模拟器/真机安装启动与 WebView 运行时表现：本机无 `/dev/kvm`、无 emulator/avdmanager/docker，不可沙箱闭环；待真机或具备 KVM 的主机/外部设备农场（TD-003/004/004a）。
- 壳 `applicationId`/产品名/目标平台为占位，待用户拍板（TD-014，decisions.md 待拍板事项）。
- 前端侧遗留：响应片段留存待补、第三方 LICENSE 聚合（TD-009）、模型/系统提示/审核等级可配置化评估（TD-010）、rAF 调度端口（TD-011）。
## 2026-12-24（P2 复核遗留小返工 + 依赖方向结构测试加固）
### 完成项
- **返工 1：壳代码注释口径回填**。`MainActivity.java`、`shell-android/build.gradle`、`app/build.gradle` 原"JDK11 不可构建 / 未出包待可用环境"旧结论，改为：系统默认 Java11 不继承，经 `tools/ensure-jdk17.sh` 取绿色 Temurin JDK17 隔离，本机已出 debug APK（TD-013 部分闭环）；模拟器/真机运行时仍待外部设备点验（TD-003/004/004a）。
- **返工 2：入口文档措辞回填**。`AGENTS.md`（状态行 + 出包命令注释）、`README.md`（状态行、目录、出包命令）由"P2 落位后可用/未出包"改为当前现状：壳骨架与 debug APK 已在沙箱绿色 JDK17 出包核验，真机运行时待验；与 `progress.md`/`plan.md` 一致。
- **返工 3：壳工程整洁度**。新增 `shell-android/.gitignore`，忽略 `app/build/`、`build/`、`.gradle/`、`local.properties`、`deploy/`、`*.keystore/*.jks/*.p12`、`deliver/`；`local.properties` 仅本机 SDK 路径、不入库；签名凭据仍外置不入库。
- **依赖方向结构测试**：新增 `web/test/structure.test.ts`（沿用 node:test + tsx，不引 jsdom/新框架），静态扫描 import 边，3 条用例：
  1. 协议层 `services/api/**` 不反向依赖 `services/chat/**`、`components/**`、`app/**`；
  2. 展示层 `components/**`、`app/**` 不直连 `services/api/**`（只经领域/适配层）；
  3. 指定纯函数模块不直连 `document`/`window`/`localStorage`/`sessionStorage`/`fetch`/`navigator`。
  - 扫描规则：兼容 TS/ESM 的 `.js` 后缀相对路径；副作用判定前先剥离字符串字面量与注释，`\b` 词边界匹配，避免把类型字面量 `'document'`、注释里的 `window.open`、局部变量 `fetchResult/window` 误报。
  - **现有代码越层判定**：扫描未发现真越层（api 无领域/展示/入口反向依赖；components/app 无 api 直连；清单内纯模块无副作用全局直连）。副作用模块（store/backup/db/import-export archive/recorder/readAloud/localKv/indexedDbSession/adapters/clipboard/resizeUploadImage 等）不纳入纯函数清单。
- **技术债核对**：TD-009（LICENSE 聚合）、TD-010（配置化）、TD-011（rAF 端口）在册；探针响应片段留存原未入册，补登 **TD-015**；TD-001 用例计数更新为 45。

### 门禁真实结果（2026-12-24 复跑）
| 门禁 | 命令 | 结果 |
|---|---|---|
| 类型检查 | `pnpm type` | 退出码 0，无类型报错 |
| 代码检查 | `pnpm lint` | 0 warning / 0 error（140 文件） |
| 生产构建 | `pnpm build` | 退出码 0，Rspack compiled 12.24s；`dist/` **153 个文件、4.6M** |
| 纯函数 + 结构单测 | `pnpm test` | **45 例通过 / 0 失败**（原 42 例 + 结构测试 3 例；结构用例：协议层反向依赖、展示层直连协议层、纯模块副作用全局） |
| 前端产物哈希核验 | `node work/verify-shell-web.mjs` | `dist 153 / assets 153`，VERIFY_OK，缺失/多出/不一致均 0 |
| 真实对话探针 | `node work/p0-real-turn.mjs` | 退出码 0；`OUTCOME=done`；回流 94 字；API 200、`text/event-stream`；7259 字节、116 事件帧；`JS_ERRORS=[]`；notice 无 |
| 泄漏扫描 | 源码/docs/work/dist/壳工程 | `sk-` 长串 0、令牌取值 0；`.claude`/`settings.json` 仅探针按名读取与评审文档引用；`/home/user` 仅本机 SDK/JDK 默认路径与文档描述；现有 APK 解包复核 0 命中 |

### 未重出 APK 的说明
本轮未改动前端产品源码与壳业务逻辑、构建配置；壳 `MainActivity.java`/gradle 仅做注释口径回填（不进编译产物），结构测试为静态门禁，不进运行时产物；现有 `deliver/chat-app-debug.apk` 解包后 `assets/web` 153 文件与当前 `web/dist` 哈希比对缺失 0、多出 0、不一致 0，故未重新出包。

### 仍留待办 / 待外部环境
- 模拟器/真机安装启动与 WebView 运行时表现（TD-003/004/004a）；壳身份占位待拍板（TD-014）。
- TD-009 LICENSE 聚合、TD-010 配置化评估、TD-011 rAF 端口、TD-015 响应片段留存；本轮均只登记，不实现。
## 2026-12-24（P3 四层验收门禁：L1 单测 / L2 无头冒烟 / L3 真实回归 / L4 窄屏截图，沙箱内）
### 复核观察项处理（p3-structure-review O-1/O-2/O-3）
- **O-1 动态边扫描**：`structure.test.ts` 边扫描已覆盖静态 `import/export ... from` 与字面量字符串的动态 `import()`/`require()`；运行时计算拼接的模块名（变量/表达式）无法静态解析，不纳入，登记 **TD-016**。基线动态加载仅为外部包名（mermaid/katex/prismjs）与 domain→domain 相对路径，无漏检越层。
- **O-2 非空兜底**：新增「扫描集非空」守卫用例（源码目录变动后结构测试不空转绿灯）；结构测试现 4 例。
- **O-3 口径对齐**：上轮「未重出 APK 说明」已改为「未改动前端产品源码与壳业务逻辑、构建配置；壳 Java/gradle 仅注释口径回填」，与壳注释/文档一致。
### L1 单测（`pnpm test`，node:test + tsx，未引 jsdom/新框架）
- **46 例通过 / 0 失败**，实测分布：branches 5、errors 6、historySchema 3、parseEvent 5、reply 10、sse 6、storage 3、structure 4、utils 4。
- 结构 4 例：协议层反向依赖、展示层直连协议层、纯函数模块副作用全局、扫描集非空兜底。
### L2 无头浏览器冒烟（`work/smoke.mjs`，390×844，托管最新 dist，运行时注入 Key 不落盘）
| 视图 | pageerror | console error | 横向溢出 | 备注 |
|---|---|---|---|---|
| home-welcome 首页空态 | 0 | 0 | 否 | 问候语 + 输入框可达 |
| sidebar-list 侧栏抽屉 | 0 | 0 | 否 | 移动端抽屉开合正常，分组/设置入口可见 |
| settings-open 设置弹窗 | 0 | 0 | 否 | 弹窗打开，通用/数据分组可见 |
| settings-closed 弹窗关闭 | 0 | 0 | 否 | 关闭后弹窗已卸载 |
| chat-thread 对话页 | 0 | 0 | 否 | 真实模型回流 done，助手消息 1 条、86 字 |
| search-panel 来源/搜索面板 | 0 | 0 | 否 | 基线 `search=false` 未回源，面板不可达（非缺陷） |
- 容差 2px；`documentElement` 与主要容器（frame/main/content/sider/listWrap/dialog/tabpanel/panel/container）均无超宽容差溢出；无 pageerror、无 console error。**L2 PASS**。
### L3 真实模型回归（`work/real-regression.mjs`，沙箱 Chromium 内，两轮首问 + 相关追问）
| 轮次 | 提问 | outcome | 回流字数 | 引用角标 | 来源卡片 | 响应状态 / Content-Type / 字节 / 事件帧 |
|---|---|---|---|---|---|---|
| T1 | 用三句话讲清楚什么是内存 | done | 90 | 0 | 0 | 200 / text/event-stream / 6793 字节 / 108 帧 |
| T2 | 那它和硬盘有什么区别？ | done | 281 | 0 | 0 | 200 / text/event-stream / 16115 字节 / 268 帧 |
- 两轮均 done、HTTP 200、`text/event-stream`、成块回流文本；pageerror/console error 均 0。
- **本轮模型未回源，引用/来源角标 0 挂载**（非门禁失败项，字数/帧/字节随当次响应自然波动，如实记录不凑固定值）；真实模型结果仅标注「沙箱 Chromium 内」，不顶替本地夹具，真机 WebView 待验。**L3 PASS（沙箱内，真机待验）**。
### L4 390×844 窄屏截图回归（`work/shots.mjs`，DSF=2，未压缩 PNG，先清空旧图重新生成）
| 截图文件 | 视图 | 尺寸 | 溢出结论 |
|---|---|---|---|
| `work/shots/home-welcome.png` | 首页空态 | 780×1688 | 无溢出 |
| `work/shots/sidebar-list.png` | 侧栏会话列表（抽屉） | 780×1688 | 无溢出 |
| `work/shots/settings-open.png` | 设置弹窗打开态 | 780×1688 | 无溢出 |
| `work/shots/chat-thread.png` | 对话页（真实模型回流） | 780×1688 | 无溢出 |
| 来源/搜索面板 | — | — | 基线未回源，面板不可达（非缺陷） |
- 逐图复核：首页/对话/弹窗/抽屉布局无错位、无横向溢出；无 pageerror、无 console error。**L4 PASS**。
### 门禁真实结果（2026-12-24 沙箱复跑）
| 门禁 | 命令 | 结果 |
|---|---|---|
| 类型检查 | `pnpm type`（tsc） | 退出码 0，无类型报错 |
| 代码检查 | `pnpm lint`（oxlint） | 0 warning / 0 error（140 文件） |
| 生产构建 | `pnpm build`（rspack 2.0.2） | 退出码 0，Rspack compiled 11.37s；`dist/` **153 个文件、4,431,955 字节（4.6M）** |
| 单测 | `pnpm test` | **46 例通过 / 0 失败**（分布见 L1） |
| 前端产物哈希 | `node work/verify-shell-web.mjs` | `dist 153 / assets 153`，VERIFY_OK，缺失/多出/不一致均 0 |
| 真实对话探针 | `node work/p0-real-turn.mjs` | 退出码 0；`OUTCOME=done`；回流 72 字；200、`text/event-stream`；5855 字节、92 事件帧；`JS_ERRORS=[]`；notice 无 |
| 泄漏扫描 | `sk-` 长串 / `/home/user` / `.claude` / `settings.json` / 令牌取值 | `web/dist` 0 命中；源码/docs/work/壳工程无真实密钥；`.claude`/`settings.json` 仅探针按名读取与评审文档引用；`/home/user` 仅文档描述与 gradle 本地构建缓存（不打包进 APK） |
### 未重出 APK 说明
本轮仅新增/调整 `work/` 验收脚本与 `web/test/` 静态结构门禁，未改动前端产品源码与壳业务逻辑、构建配置；`dist` 哈希与既有 `deliver/chat-app-debug.apk` 解包 `assets/web` 一致，故沿用现有 APK，未重新出包。
### 仍留待办 / 待外部环境（沙箱不可替代，未宣称通过）
- 真机安装启动、WebView 内流式/存储/语音录音播放、后台冻结与续流、`file://`/自定义 origin 下 CORS 与本地存储（TD-003/004/004a）；壳身份占位待拍板（TD-014）。
- TD-009 LICENSE 聚合、TD-010 配置化评估、TD-011 rAF 端口、TD-015 响应片段留存、TD-016 动态拼接模块名边界；本轮均只登记，不实现。
## 2026-12-24（P3 复核返工 R-1：L4 脚本可复跑修复 + L1 分组计数对齐，沙箱内）
### 返工项
- **R-1 L4 脚本漏导入修复**：`work/shots.mjs` 第 15 行引用 `repoRoot` 但未从 `work/_lib.mjs` 解构导入，实跑抛 `ReferenceError: repoRoot is not defined`、退出码 1，崩在清空旧图之前；已补全 `repoRoot` 导入。同步核对 `smoke.mjs` / `real-regression.mjs` / `shots.mjs` 三脚本对 `_lib.mjs` 导出的引用与导入一致，无其他同类漏导入。
- **L1 分组计数核对（2026-12-25 修正）**：`pnpm test` 实测为 parseEvent 5、reply 10（本段此前误记为 8/7，已更正），其余 branches 5、errors 6、historySchema 3、sse 6、storage 3、structure 4、utils 4；总数 **46 例通过 / 0 失败**。
### L4 重跑结果（`node work/shots.mjs`，先清空旧图、基于最新 `dist/` 重生成）
| 截图文件 | 视图 | 尺寸 | 横向溢出 |
|---|---|---|---|
| `work/shots/home-welcome.png` | 首页空态 | 780×1688 | 无 |
| `work/shots/sidebar-list.png` | 侧栏会话列表（抽屉） | 780×1688 | 无 |
| `work/shots/settings-open.png` | 设置弹窗打开态 | 780×1688 | 无溢出 |
| `work/shots/chat-thread.png` | 对话页（真实模型回流） | 780×1688 | 无 |
| 来源/搜索面板 | — | — | 基线未回源，不可达（非缺陷） |
- 4 张均为未压缩 PNG（DSF=2，390×844 视口 → 780×1688）；`manifest.json` 已刷新；pageerror 0、console error 0，无超宽容差溢出。**L4_OK: PASS，退出码 0**。
### 门禁复跑真实结果（2026-12-24）
| 门禁 | 命令 | 结果 |
|---|---|---|
| 类型检查 | `pnpm type`（tsc） | 退出码 0，无类型报错 |
| 代码检查 | `pnpm lint`（oxlint） | 0 warning / 0 error（140 文件） |
| 生产构建 | `pnpm build`（rspack） | 退出码 0，Rspack compiled 10.65s；`dist/` **153 个文件、4,431,955 字节（4.6M）** |
| 单测 | `pnpm test` | **46 例通过 / 0 失败**（实测分布：branches 5、errors 6、historySchema 3、parseEvent 5、reply 10、sse 6、storage 3、structure 4、utils 4） |
| 前端产物哈希 | `node work/verify-shell-web.mjs` | `dist 153 / assets 153`，VERIFY_OK，缺失/多出/不一致均 0 |
| 真实对话探针 | `node work/p0-real-turn.mjs` | 退出码 0；`OUTCOME=done`；回流 80 字；200、`text/event-stream`；6438 字节、102 事件帧；`JS_ERRORS=[]`；notice 无 |
| 泄漏扫描 | `sk-` 长串 / `/home/user` / `.claude` / `settings.json` / 令牌取值 | `web/dist` 0 命中；`work/` 脚本无硬编码令牌；`.claude`/`settings.json` 仅按名读取与评审文档引用 |
### 未重出 APK 说明
本轮仅修复 `work/shots.mjs` 漏导入并对齐文档分组计数，未改动前端产品源码与壳业务逻辑、构建配置；`dist` 哈希与既有 `deliver/chat-app-debug.apk` 解包 `assets/web` 一致，沿用现有 APK，未重新出包。

## 2026-12-25（文档计数修正 R1-1）
- 复跑 `cd web && pnpm test`：46 例通过 / 0 失败；逐文件核对 `test/*.test.ts` 实测分布为 branches 5、errors 6、historySchema 3、parseEvent 5、reply 10、sse 6、storage 3、structure 4、utils 4。上一轮误将 parseEvent / reply 写成 8 / 7，本次已更正 `plan.md` 与本文件最新状态描述（历史流水行已同步更正）；`tech-debt.md` TD-001 仅记总数 46，无误写。仅改文档计数，未动产品源码、测试代码、APK 与截图。

## 2026-12-25（P4 功能完整性收口，沙箱内）
### 完成项
- **功能矩阵**：新建 `docs/feature-matrix.md`，按「界面存在 / 事件已处理 / 服务端已支持 / 端到端验证」四态逐项核对会话管理、消息操作、内容渲染、联网、网页读取、多模态、设置与数据七组；部分实现写明限制（草稿内存态、正文图片链接化、图搜不展示、附件/语音/导入导出未在无头探针触发等）。
- **基线比对**：`diff -rq` 比对基线 `chat-demo/src` 与 `web/src`，基线源码文件无缺失（仅 P1 新增适配层/端口/编排模块）；逐项 diff P1 收口涉及的改动（错误对象、存储端口、TTS/ASR 编排、可见性适配）确认为纯分层收口，未改变对外行为。**本轮未发现影响日常自用且风险可控的产品缺陷需要修复**，未为对齐新增产品功能；5 项待拍板保持未决。
- **L1 补强（测试代码，未改业务规则）**：新增 `web/test/view.test.ts` 4 例——来源同 URL 去重与首次出现编号、正文引用角标映射到来源编号、非 http/https 链接不登记、深度搜索/图搜种类归类。单测合计 **50 例**。
- **技术债更新**：TD-001 计数 46→50；新增 TD-017（草稿仅内存态，是否持久化文本属待拍板取舍）。

### 门禁真实结果（2026-12-25 沙箱复跑）
| 门禁 | 命令 | 结果 |
|---|---|---|
| 类型检查 | `pnpm type`（`tsc -p tsconfig.json`） | 退出码 0，无类型报错 |
| 代码检查 | `pnpm lint`（oxlint） | 0 warning / 0 error（141 文件） |
| 纯函数单测 | `pnpm test`（node:test + tsx） | **50 例通过 / 0 失败**；分布 branches 5、errors 6、historySchema 3、parseEvent 5、reply 10、sse 6、storage 3、structure 4、utils 4、view 4 |
| 生产构建 | `pnpm build`（rspack 2.0.2） | 退出码 0，Rspack compiled 9.36s；`dist/` **153 个文件、4,403,283 字节（约 4.2M）** |
| 壳产物一致性 | `node work/verify-shell-web.mjs` | dist 153 / assets 153，`VERIFY_OK`：`assets/web` 与 `web/dist` 哈希一致 |
| 真实对话探针 | `node work/p0-real-turn.mjs` | 退出码 0；`OUTCOME=done`；回流 72 字；API 状态 200、`text/event-stream`；克隆流 5855 字节、92 事件帧；`JS_ERRORS=[]`；notice 无 |
| L2 冒烟 | `node work/smoke.mjs` | 6 视图全 PASS；pageerror 0、consoleError 0、无横向溢出；search-panel 基线未回源不可达（非缺陷） |
| L3 真实回归 | `node work/real-regression.mjs` | T1 106 字 / 200 / 8074B / 130 事件；T2 253 字 / 200 / 12615B / 208 事件；两轮 citations=0、sourceCards=0（模型本轮未回源，如实记录，非缺陷）；`pageerror` 0、`consoleError` 0，`L3_OK: PASS`（沙箱 Chromium 内） |
| L4 窄屏截图 | `node work/shots.mjs` | 4 张未压缩 PNG（780×1688，DSF=2），无横向溢出；首页/侧栏/设置/对话页人工复核无破损；来源面板基线未回源不可达 |
| 泄漏扫描 | `sk-` 长串 / 真实令牌 / `/home/user` / `.claude` / `settings.json` | `web/src`、`shell-android`、`dist/`、APK 解包资产均无命中；`work/` 内仅探针脚本按名读取 settings.json；无真实密钥落盘 |

### APK 处置
- 本轮**未改动前端运行产物与壳配置**（仅新增测试文件与文档），沿用既有 `deliver/chat-app-debug.apk`。
- 解包既有 APK 核对：`assets/web` 153 文件，逐文件 sha256 与本次 `web/dist` **全部一致**；APK 2,072,732 字节，sha256 `be840813d14fe7653e7c8b9c451dc9af00b8291e753bf31c8ff1b33f829a81b9`。本轮未重新出包。

### 未闭环 / 待真机（沙箱不可替代，未宣称通过）
- 搜索/来源/角标、附件上传预览、ASR/TTS、导入导出、清空、重命名/删除/编辑/分支/停止/继续等链路本轮未在无头探针触发，端到端挂载待真机或回源场景复核。
- Android WebView 内 fetch/ReadableStream/录音/音频播放差异（TD-004）；后台冻结与后台 SSE 续流（TD-004a）；`file://` / 自定义 origin 下 CORS 与本地存储放行（TD-003）；模拟器/真机安装启动（TD-013）。
- 第三方 LICENSE 聚合（TD-009）；模型/系统提示/审核等级入设置（TD-010）；草稿持久化取舍（TD-017）；5 项待拍板仍未替用户定稿。

## 2026-12-25（ADR-005 路线定稿草案，停下待审核）
- **本轮范围：仅文档，未动代码 / 壳配置 / 产物 / 门禁。** 用户 2026-12-25 授权代为就 5 项技术路线定稿；先交 ADR 草案供审核，审核无异议后再清债与实现。
- **decisions.md：**
  - ADR-001 状态更新为"已采纳 A"，路线 B 存档备选；同时注明随 ADR-005 草案提交审核、尚未独立复核通过。
  - 新增 **ADR-005 草案**：① 技术路线 A 定稿、B 备选；② 平台 Android APK 为主 + 同产物浏览器，不做原生桌面/iOS 壳；③ 产品名 DeepChat / 包名 `com.selfdeep.chat`，debug 保留 `.debug` 后缀；④ 默认 Anthropic 兼容线，可选 OpenAI `/v1/chat/completions` Provider，显式切换、配置隔离、凭据不混用；⑤ 保留 ASR/TTS/附件/历史 ZIP，图搜图片墙条件性补做，正文图片维持链接。
  - 一致性约束：对齐 ADR-003 直连优先、壳零业务；对齐 ADR-004 单向依赖与规则纯函数化，新增 Provider 不得破坏存储/副作用分层；TD-003/004/004a/013 真机边界不变。
  - 文末汇总表改为"路线定稿草案（ADR-005，待审核）"。
- **tech-debt.md：** TD-006 状态 → 待审核（ADR-005 草案）；TD-014 状态 → 待落地（ADR-005 草案待审核），明确壳身份尚未替换；TD-002 缓解项指向 ADR-005 决策 5 条件性补做。
- **未执行（按工单要求）：** TD-009/010/011/015/017、图搜图片墙、设置项、壳改名、出 APK、真机方案文档、门禁重跑均未做。
- **当前状态：已停下等待路线审核**，审核通过前不据此改动壳代码或产物。


## 2026-12-25（增量 A：壳身份 + Provider 端口 + OpenAI 兼容线 + 设置配置化，完成待审）

> ADR-005 已经独立复核 APPROVE（`docs/review/adr005-review.md`）。本轮只做增量 A；增量 B（TD-009 LICENSE 聚合、TD-011 rAF 端口、TD-015 探针片段、TD-017 草稿持久化、TD-002 图搜图片墙、真机验收方案固化、最终交付出包）未做。

### 落地范围
- **壳身份替换**：`applicationId`/namespace → `com.selfdeep.chat`，Java 包目录移到 `com/selfdeep/chat/`，`app_name` = DeepChat；versionCode 2、versionName `0.2.0`；图标沿用现有矢量占位。旧 `com/self/chatapp` 空目录已删。包名变更即新应用，旧占位包本地数据不自动迁移。
- **Provider 端口抽象**：新增 `web/src/services/providers/`（`config.ts` 纯函数 schema/默认/能力声明、`openaiCodec.ts` 纯函数编解码、`openai.ts` 网络编排、`index.ts` 门面）。上层 `chat/store`、reply 归集只消费统一内部 `CreateMessageRequest` / `MessageStreamEvent`。Anthropic 默认线复用现有 `api/client.ts` + `parseEvent.ts`，行为不变。
- **可选 OpenAI 兼容线**：`/v1/chat/completions`；`choices.delta.content` / `reasoning_content` / `finish_reason` / `usage`（`prompt_tokens`/`completion_tokens`）归一为内部事件；非 2xx、非 SSE、帧内 error 对象归为 ApiError；files/speech/tools 能力关闭，不静默跨通道发附件/语音/联网请求。
- **凭据隔离**：两通道 Key / 端点 / 模型 / 额外头分别持久化；旧 `chat-demo:api-key` 一次性迁移到 Anthropic 通道键后清除；切换 Provider 仅镜像对应通道 Key，不继承/混用；禁止自动换道、自动换 Key、跨通道重试。
- **设置配置化（TD-010 部分）**：设置页新增 API 通道、模型（分通道预设）、系统提示（可编辑、可恢复默认）、审核等级、端点、额外请求头；默认值保持现值（deepseek-flash、原系统提示、high）。审核等级仅接线 `high`，其余等级留后续。
- **语音能力门禁**：ASR/TTS 按通道能力声明在 OpenAI 线禁用，不静默跨通道发语音请求。

### 门禁真实结果（2026-12-25 沙箱复跑）
| 门禁 | 命令 | 结果 |
|---|---|---|
| 类型检查 | `pnpm type` | 退出码 0，无类型报错 |
| 代码检查 | `pnpm lint`（oxlint） | 0 warning / 0 error（149 文件） |
| 纯函数单测 | `pnpm test` | **66 例通过 / 0 失败**；新增 providersCodec 5、providersConfig 6、settingsIsolation 4；structure 新增 Provider 域层方向用例 1（原 4 → 5） |
| 生产构建 | `pnpm build` | 退出码 0，Rspack compiled 8.92s；`dist/` **153 个文件、4,443,463 字节** |
| 壳产物一致性 | `node work/verify-shell-web.mjs` | dist 153 / assets 153，`VERIFY_OK`：`assets/web` 与 `web/dist` 哈希一致 |
| 默认线真实探针 | `node work/p0-real-turn.mjs` | `OUTCOME=done`；回流 79 字；API 200、`text/event-stream`；克隆流 6322 字节、100 事件帧；`JS_ERRORS=[]`；notice 无（默认 Anthropic 主路径，未被 OpenAI 线顶替） |
| 泄漏扫描 | 真实令牌 / `Bearer <长串>` / `.claude` / `settings.json` | `web/src`、`shell-android/app/src`、`dist/`、APK 解包资产均无真实令牌命中；Key 仅运行时从 `~/.claude/settings.json` 读取 |

### OpenAI 线实测核实（2026-12-25，运行时读取本机 Key，未落盘）
- 端点：`https://api.deepseek.com`，聊天 `/v1/chat/completions`，模型列表 `/v1/models`。
- 可用模型：`deepseek-flash`、`deepseek-v4-pro`；**不存在** `deepseek-chat` / `deepseek-reasoner`（已据此设定两通道模型预设，未预填不存在的模型名）。
- 一轮最小流式对话 200 回流文本；用量字段为 `prompt_tokens` / `completion_tokens`。该探针仅核实 OpenAI 线可用，不顶替默认 Anthropic 主路径；未做 OpenAI 线自动 fallback。

### APK 处置
- 旧占位包已移入 `work/archive/chat-app-debug-placeholder-old.apk`（2,072,732 字节，sha256 `be840813d14fe7653e7c8b9c451dc9af00b8291e753bf31c8ff1b33f829a81b9`），未删除。
- 重出 debug APK：`deliver/chat-app-debug.apk`（2,265,956 字节，sha256 `1420169bdae254166148397052be6a87e94fffef3eae07e0130dfcfeb89fefc8`）。
- 解包核验（aapt2 dump badging）：包名 `com.selfdeep.chat.debug`，versionCode `2`，versionName `0.2.0`，应用名 `DeepChat`；权限仅 `INTERNET`、`ACCESS_NETWORK_STATE`；`assets/web` 153 文件逐文件 sha256 与本次 `web/dist` 一致（缺失 0 / 多出 0 / 不一致 0）。

### 未闭环 / 留增量 B（沙箱不可替代真机，未宣称通过）
- 图搜图片墙（TD-002）、LICENSE 聚合（TD-009）、rAF/Scheduler 端口（TD-011）、探针响应片段留存（TD-015）、草稿持久化（TD-017）；审核等级多档、OpenAI 线工具执行、自定义 baseUrl 下 Files 上传端点跟随。
- 真机/WebView：fetch/ReadableStream/存储、录音与音频播放、后台冻结与 SSE 续流、`file://`/自定义 origin CORS、安装启动（TD-003/004/004a/013）仍待外部设备点验。
- **当前状态：增量 A 已完成，停下等待审核；未执行增量 B 任何事项。**


## 2026-12-25（增量 A 返工：M1 附件上传门禁 + L1 搜索开关禁用 + L2 文档回填）

> 复核报告 `docs/review/adr005-impl-a-review.md` 结论 REWORK：主干架构、凭据隔离、门禁、壳身份与 APK 一致性通过；仅 M1（OpenAI 通道附件上传未在入口/发起层阻断）为 FAIL，另含 L1 搜索开关 UI、L2 文档回填低severity项。本轮只修这三项，未扩大范围。

### M1 修复点（附件上传能力门禁与短路）
- **入口门禁**：`ChatInput.tsx` 附件纸夹按钮随 `files` 能力禁用；`acceptFiles`（按钮选择 / 粘贴 / 拖拽同一漏斗）在不支持通道下直接提示 `attachmentsUnsupportedChannel` 并返回，不进入上传编排。
- **编排短路**：`services/chat/drafts.ts` `addDraftFiles` / `retryDraftAttachment` 在 `files=false` 通道下直接拒绝/短路，不把附件挂入草稿、不调用 `uploadAttachment`；`services/chat/store.ts` `ensureServerId` 补传路径同样兜底短路，不先向 Anthropic Files 端点发请求再丢弃结果。
- **能力来源**：复用 `providers/config.ts` `capabilitiesFor(provider)`；`drafts.ts` 仅依赖纯函数 config 与 settings，不引入网络门面。
- **回归保护**：单测覆盖 Anthropic 通道 `files=true` 仍正常进入上传编排（任务记录 `uploading`），默认线行为不回归。

### L1 修复点（搜索开关随 tools 能力禁用）
- `ChatInput.tsx` 智能搜索开关在 `tools=false` 通道（OpenAI 兼容线）下禁用，tooltip 提示切回 Anthropic；请求侧此前已由 `serverTools` 裁空工具列表，本轮补齐 UI 一致性，不新增偷发请求路径。

### L2 文档回填
- `feature-matrix.md` §7 补 API 通道、分通道模型、系统提示、审核等级、分通道端点/额外请求头设置行；§8.2 TD-010 更新为"部分闭环"；§4/§6 补能力门禁说明。
- `plan.md` 补增量 A 落地段（71 例单测、Provider 端口、壳身份与 APK 状态）；`decisions.md` / `architecture.md` 对齐 Files 边界措辞（入口 + 编排 + 补传短路）；`tech-debt.md` TD-010/TD-014 状态同步。

### 门禁真实结果（2026-12-25 沙箱复跑）
| 门禁 | 命令 | 结果 |
|---|---|---|
| 类型检查 | `pnpm type` | 退出码 0，无类型报错 |
| 代码检查 | `pnpm lint`（oxlint） | 0 warning / 0 error（150 文件） |
| 纯函数单测 | `pnpm test` | **71 例通过 / 0 失败**；新增 `attachmentsGate.test.ts` 5 例（OpenAI 线加入/粘贴/拖拽/补传 0 次编排、Anthropic 线回归） |
| 生产构建 | `pnpm build` | 退出码 0，Rspack compiled 10.07s；`dist/` **153 个文件、4,444,326 字节** |
| 壳产物一致性 | `node work/verify-shell-web.mjs` | dist 153 / assets 153，`VERIFY_OK`：`assets/web` 与 `web/dist` 哈希一致 |
| 默认线真实探针 | `node work/p0-real-turn.mjs` | `OUTCOME=done`；回流 94 字；API 200、`text/event-stream`；克隆流 7372 字节、118 事件帧；`JS_ERRORS=[]`；notice 无（默认 Anthropic 主路径，未被 OpenAI 线顶替） |
| 泄漏扫描 | 真实令牌 / `Bearer <长串>` / `sk-<长串>` / `.claude` / `settings.json` / `/home/user` | `web/src`、`web/dist`、`shell-android/app/src` 均无命中；Key 仅运行时从 `~/.claude/settings.json` 读取 |

### APK 处置（返工后重出）
- 旧占位包仍归档 `work/archive/chat-app-debug-placeholder-old.apk`（2,072,732 字节，sha256 `be840813d14fe7653e7c8b9c451dc9af00b8291e753bf31c8ff1b33f829a81b9`），未删除、未改动。
- 重出 debug APK：`deliver/chat-app-debug.apk`（**2,076,732 字节**，sha256 `9619169146b743998ce6a8d67322ead349c26f3087706e2ef21d586abed91dac`）。
- 解包核验（aapt2 dump badging）：包名 `com.selfdeep.chat.debug`，versionCode `3`，versionName `0.2.1`，应用名 `DeepChat`；权限仅 `INTERNET`、`ACCESS_NETWORK_STATE`；`assets/web` 153 文件逐文件 sha256 与本次 `web/dist` 一致（缺失 0 / 多出 0 / 不一致 0）。

### 未闭环 / 留增量 B（沿用前序边界，沙箱不可替代真机）
- 图搜图片墙（TD-002）、LICENSE 聚合（TD-009）、rAF/Scheduler 端口（TD-011）、探针响应片段留存（TD-015）、草稿持久化（TD-017）；审核等级多档、OpenAI 线工具执行、自定义 baseUrl 下 Files 上传端点跟随、自定义模型名自由输入。
- 真机/WebView：fetch/ReadableStream/存储、录音与音频播放、后台冻结与 SSE 续流、`file://`/自定义 origin CORS、安装启动（TD-003/004/004a/013）仍待外部设备点验。
- **当前状态：增量 A 返工完成，停下等待再次审核；未执行增量 B 任何事项。**

## 2026-12-25（增量 B：清剩余技术债 + 真机方案固化 + 最终回归出包，沙箱内）

> ADR-005 增量 A 已经第十二轮复核 APPROVE（`docs/review/adr005-impl-a-r1-review.md`）。本轮执行增量 B：TD-009 LICENSE 聚合、TD-011 SchedulerPort、TD-015 探针脱敏片段留存、TD-017 草稿文本持久化、TD-002 图搜图片墙，固化真机验收方案，全量回归并重出 debug APK。真机项一律标待验，方案文档不等于已执行。

### 落地范围
- **TD-009 LICENSE 聚合**：新增 `work/collect-licenses.mjs`，构建后处理归集直接依赖及可解析传递依赖的 LICENSE 到 `web/dist/licenses/`（`NOTICE.md` + `licenses.json` + 各包许可证文本/SPDX 占位）；挂入 `pnpm build` 后段，经 `sync-web-to-shell.sh` 带入 APK `assets/web/licenses/`；`verify-shell-web.mjs` 增加 NOTICE 与清单随产物分发核验。
- **TD-011 SchedulerPort**：新增 `web/src/services/adapters/scheduler.ts`——`SchedulerPort` 接口、`browserScheduler`（rAF 优先，无 rAF 退化为 setTimeout 16ms）、`createManualScheduler()` 夹具（pending/flushAll/flush/clear）、`createFrameThrottle` 单帧节流（可见期合并一帧、隐藏期立即 flush）；`chat/store.ts` 增量节流由原生 rAF 改为经端口，不再直连动画帧全局。
- **TD-015 探针诊断**：新增 `work/diagnostics.mjs`；`p0-real-turn.mjs` 失败/异常时把脱敏（剔除 Authorization/x-api-key/Cookie/set-cookie/proxy-authorization 等敏感头，URL 仅留 origin）、截断（≤4000 字）的响应头与片段落盘 `work/diagnostics/<时间戳>/`；成功路径不写任何响应内容。`_lib.mjs` 注入层同步保留响应片段。
- **TD-017 草稿持久化**：`drafts.ts` 改为 KvPort 工厂化（`createDraftStore(kv)`），草稿文本按会话键 `chat-demo:draft:<sessionId>`（新对话 `_new`）持久化，刷新/重启惰性恢复；附件 `File` 对象不持久化（重启后需重选）；`ChatInput.tsx` 读取时惰性恢复。
- **TD-002 图片墙**：`view.ts` 来源登记透传 `image_url`；`SourceCard.tsx` 右侧出 72×72 缩略图（`FallbackImage` 扩展 lazy 加载与 `referrerPolicy=no-referrer`，加载失败回退骨架/空兜底）；点击缩略图打开原站图片链，卡片其余区域打开来源页；不内嵌追踪像素。
- **真机方案**：新建 `docs/device-test-plan.md`（前置记录、功能任务 F01–F14、后台专项 B1–B5、origin/存储专项、量化阈值与 P0/观察项、失败分级排查流程）。

### 门禁真实结果（2026-12-25 沙箱复跑）
| 门禁 | 命令 | 结果 |
|---|---|---|
| 类型检查 | `pnpm type`（tsc） | 退出码 0，无类型报错 |
| 代码检查 | `pnpm lint`（oxlint） | 0 warning / 0 error（153 文件） |
| 纯函数 + 端口夹具单测 | `pnpm test` | **83 例通过 / 0 失败**；分布：attachmentsGate 5、branches 5、draftsPersistence 5、errors 6、historySchema 3、parseEvent 5、providersCodec 5、providersConfig 6、reply 10、scheduler 6、settingsIsolation 4、sse 6、storage 3、structure 5、utils 4、view 5 |
| 生产构建 | `pnpm build`（rspack 2.0.2 + collect-licenses） | 退出码 0；`dist/` **284 个文件**；`du -sb` 5,133,905 字节（含目录项），纯文件内容合计 **4,572,753 字节**（含 licenses 131 个文件：129 包目录 + NOTICE.md + licenses.json） |
| 壳产物一致性 | `node work/verify-shell-web.mjs` | dist 284 / assets 284，`VERIFY_OK` 哈希一致；`VERIFY_OK` 第三方许可证 NOTICE/清单随产物分发 |
| 默认线真实探针 | `node work/p0-real-turn.mjs` | `OUTCOME=done`；回流 88 字；API 200、`text/event-stream`；克隆流 7021 字节、112 事件帧；`JS_ERRORS=[]`；notice 无；成功路径未写诊断目录 |
| L2 无头冒烟 | `node work/smoke.mjs` | 6 视图全 PASS：home-welcome / sidebar-list / settings-open / settings-closed / chat-thread（85 字 done）/ search-panel（基线未回源不可达）；pageerror 0、consoleError 0、无横向溢出 |
| L4 窄屏截图 | `node work/shots.mjs` | 先清空旧图重出 4 张未压缩 PNG（780×1688，DSF=2）：home-welcome / sidebar-list / settings-open / chat-thread；无横向溢出；pageerror 0、consoleError 0 |
| 泄漏扫描 | 真实令牌 / `Bearer <长串>` / `sk-<长串>` / `.claude` / `settings.json` / `/home/user` | `web/src`、`web/dist`、`shell-android/app/src`、APK 解包资产均无真实令牌命中；`dist` 内 `sk-` 命中均为 `task-list`/`mask-`/`KeyMask` 类名与 CSS 哈希片段，非 Key；Key 仅运行时从 `~/.claude/settings.json` 读取 |

### OpenAI 线说明
- 本轮**未保留独立 OpenAI 探针脚本**，`work/` 下无 OpenAI 线探测入口，故本轮未重跑 OpenAI 兼容线；2026-12-25 增量 A 段记录的 OpenAI 线最小流式 200 回流结论仍为当时单次核实，不顶替本轮复测。OpenAI 线 `files/speech/tools=false` 能力门禁在代码与单测中保持生效。

### APK 处置（增量 B 重出）
- 旧 v3 包已归档保留：`work/archive/chat-app-debug-v3-0.2.1.apk`（2,076,732 字节，sha256 `9619169146b743998ce6a8d67322ead349c26f3087706e2ef21d586abed91dac`）；更早占位包 `work/archive/chat-app-debug-placeholder-old.apk`（2,072,732 字节，`be840813d14fe7653e7c8b9c451dc9af00b8291e753bf31c8ff1b33f829a81b9`）未删未改。
- 重出 debug APK：`deliver/chat-app-debug.apk`（**2,179,959 字节**，sha256 `36835a0116fc82e13d476817be9d9fcd9459d654e4f704730557049435c44c2b`）。
- aapt2 badging：包名 `com.selfdeep.chat.debug`，versionCode **4**，versionName `0.2.2`，应用名 `DeepChat`；权限仅 `INTERNET`、`ACCESS_NETWORK_STATE`。
- 解包核验：`assets/web` 284 文件逐文件 sha256 与本次 `web/dist` 一致（缺失 0 / 多出 0 / 不一致 0）；其中 `licenses/` 131 文件，`NOTICE.md`、`licenses.json` 均在包内。

### 未闭环 / 待真机（沙箱不可替代，未宣称通过）
- 真机/WebView：fetch/ReadableStream/存储读写与重启留存、录音与音频播放、后台冻结与 SSE 续流（B1–B5）、`file://`/自定义 origin CORS、安装启动（TD-003/004/004a/013）；按 `docs/device-test-plan.md` 执行并回填。
- 后续可选项：审核等级多档、OpenAI 线工具执行、自定义模型名自由输入、自定义 baseUrl 下 Files 端点跟随；图搜缩略图真机加载效果、草稿刷新恢复端到端链路待真机/回源场景复核。
- 本轮未引入账号、云同步、推送、计费后端；未自动换 Provider/Key/跨通道重试。

## 2026-12-25（P0 真机白屏专项：错误边界 + 诊断采集 + 兼容降级，沙箱内）

> 真机反馈：v4/0.2.2 包（sha256 `36835a01…`）进入会话发送消息后白屏；沙箱 Chromium 探针 HTTP 200、`JS_ERRORS=[]`、L2 PASS，未在沙箱复现。根因未实锤，本轮先交付兜底、诊断与兼容性改动，结论按「已证实 / 高概率假设 / 仅防御性修复」分层，见 `work/device-white-screen-notes.md`；不写「已修复并真机验证」。

### 落地范围
- **错误边界（TD-018）**：新增 `components/base/ErrorBoundary.tsx`，根边界包裹整个应用，消息区边界按单条消息包裹；渲染异常兜底为可见提示 + 复制诊断 + 刷新重试，避免整树卸载纯白屏。
- **诊断采集（TD-019）**：新增 `services/diagnostics/collector.ts`，采集 `window.onerror` / `unhandledrejection` / React 边界错误，请求只留 origin+pathname，错误文本与堆栈经 `sanitizeText` 脱敏（Bearer / `sk-` 长串 / GitHub token 前缀 → `***`），环形缓冲不落盘；新增 `components/settings/DebugPanel.tsx`，设置内开关（默认关闭），弹窗展示脱敏记录并可一键复制。
- **兼容降级（TD-018/TD-020）**：新增 `services/compat.ts`，启动探测并补齐缺失的 `Object.hasOwn`、`Array.prototype.at`；`rspack.config.ts` 显式 `output.environment`（关闭箭头函数/const/解构/async/for-of/模块/可选链/模板字符串/BigInt 运行时生成），SWC/CSS 目标下调到 `chrome >= 80 / edge >= 80 / safari >= 14 / firefox >= 90`；`node_modules` 依赖包未纳入转译，保留语法以产物普查为准。
- **测试**：新增 `compat.test.ts`、`diagnostics.test.ts`，`settingsIsolation.test.ts` 补 `debugPanel` 持久化用例；单测 83 → **90 例**。

### 门禁真实结果（2026-12-25 沙箱复跑）
| 门禁 | 命令 | 结果 |
|---|---|---|
| 类型检查 | `pnpm type`（tsc） | 退出码 0，无类型报错 |
| 代码检查 | `pnpm lint`（oxlint） | 0 warning / 0 error |
| 纯函数单测 | `pnpm test` | **90 例通过 / 0 失败**（compat 3、diagnostics 3、settingsIsolation 5 含新增 debugPanel 1，其余沿用增量 B 分布） |
| 生产构建 | `pnpm build`（rspack 2.0.2 + collect-licenses） | 退出码 0；`dist/` **284 个文件**；`du -sb` 5,150,265 字节（含目录项），纯文件内容合计 **4,589,113 字节** |
| 壳产物一致性 | `node work/verify-shell-web.mjs` | dist 284 / assets 284，`VERIFY_OK` 哈希一致；NOTICE / 清单随包 |
| 默认线真实探针 | `node work/p0-real-turn.mjs` | `OUTCOME=done`；回流 94 字；API 200、`text/event-stream`；克隆流 7,259 字节、116 事件帧；`JS_ERRORS=[]`；notice 无 |
| L2 无头冒烟 | `node work/smoke.mjs` | 6 视图全 PASS：home-welcome / sidebar-list / settings-open / settings-closed / chat-thread（76 字 done）/ search-panel；pageerror 0、consoleError 0、无横向溢出 |
| L4 窄屏截图 | `node work/shots.mjs` | 清空旧图重出 4 张 780×1688 PNG（home-welcome / sidebar-list / settings-open / chat-thread）；无溢出；pageerror 0、consoleError 0 |
| 泄漏扫描 | 真实令牌 / `Bearer <长串>` / `sk-<长串>` / GitHub token 前缀 / PRIVATE KEY | `web/src`、`web/dist`、APK 解包资产均无真实令牌命中；主包内 `gho_/ghp_/github_pat_` 前缀仅为采集器脱敏正则字面量，无尾随 token；Key 仅运行时从 `~/.claude/settings.json` 读取 |

### APK 处置（白屏专项重出 v5）
- 旧 v4 包归档：`work/archive/chat-app-debug-v4-0.2.2.apk`（2,179,959 字节，sha256 `36835a0116fc82e13d476817be9d9fcd9459d654e4f704730557049435c44c2b`）；更早 v3 / 占位包保留未改。
- 重出 debug APK：`deliver/chat-app-debug.apk`（**2,184,663 字节**，sha256 `feb7a2194adcf9b46f5fb7621cdb68f9d56a4f5230fd7416ee0a36d2392fbf9b`）。
- aapt badging：包名 `com.selfdeep.chat.debug`，versionCode **5**，versionName `0.2.3`，应用名 `DeepChat`；权限仅 `INTERNET`、`ACCESS_NETWORK_STATE`；`assets/web` 284 文件逐文件 sha256 与本次 `web/dist` 一致。

### 未闭环 / 待真机（沙箱不可替代，未宣称通过）
- 根因 H1（老内核 `Object.hasOwn`/`.at`/`Object.fromEntries` 缺失）、H2（异步 chunk 解析/加载失败）、H3（真机数据形态空值异常）、H4（解析期语法失败，可信度低）需真机 `chrome://inspect` 报错定论；垫片、边界、诊断为防御性兜底，不替代根因修复。
- 依赖包语法整体降级（TD-020）留后续；真机 WebView 运行时、后台冻结续流、录音播放、origin/CORS、存储留存按 `docs/device-test-plan.md` F01–F15 回填。
- 覆盖安装保留现有数据；验收前不要卸载，避免本地会话与草稿丢失。

## 2026-12-25（P0 返工：证据对齐 + fromEntries 垫片 + 真实 Chromium 边界/垫片压测 + 壳调试开关，沙箱内）

> 本轮为白屏专项小返工：核对独立诊断后修正证据口径，补齐 `Object.fromEntries` 垫片，用真实 Chromium（非 jsdom）压测错误边界与垫片，并在壳层按 debug 构建开放 WebView 调试。版本仍 v5 / 0.2.3，未递增。

### 落地范围（相对上一版增量）
- **证据对齐（`work/device-white-screen-notes.md`）**：F1 证伪——本地上游 `chat-demo` 同为 `chrome >= 105`、未设 `output.environment`、`publicPath: 'auto'`，两份配置在降级轴零差异，不能写成「上游已显式关闭项」；补 `Object.fromEntries` 7 处定位（`store.ts:164/224/526/529/532/1129`、`attachments.ts:165`）；F2 lookbehind 仅 1 处且在 vendor 能力探测 try/catch 内、F3 源码与产物均无 `new Worker`/`import.meta`；`publicPath` 为 `auto`（非显式 `./`）。
- **兼容垫片**：`compat.ts` 补 `Object.fromEntries`（原生不覆盖、幂等）；应用源码无 `structuredClone`/`replaceAll`，vendor 风险继续留 TD-020。
- **诊断脱敏增强**：`collector.ts` 整段脱敏 `Authorization`/`Cookie` 请求头及其取值，连同 Bearer/`sk-`/GitHub 前缀替换为 `***`；单测覆盖。
- **真实 Chromium 压测（不经 jsdom，临时产物落 `work/.tmp/`，不进正式 dist）**：
  - `work/error-boundary-check.mjs`：根边界/消息边界抛错兜底断言、兄弟内容留存、复制诊断含 `react-boundary`/方法名且不含预埋假 Key、Authorization、Cookie、正文、查询串；
  - `work/compat-sim-check.mjs`：`addInitScript` 先删 `hasOwn`/`at`/`fromEntries`，加载真实 `dist` 后断言垫片补齐且行为正确、欢迎页无未捕获错误。
- **壳调试入口**：`MainActivity.java` 仅 `BuildConfig.DEBUG` 下 `WebView.setWebContentsDebuggingEnabled(true)`，release 不开；`build.gradle` 开启 `buildFeatures.buildConfig`；不接业务回调、不加原生桥。
- **测试**：单测 90 → **91 例**（compat 增 fromEntries、diagnostics 增整段 Authorization/Cookie 脱敏）。

### 门禁真实结果（2026-12-25 返工复跑）
| 门禁 | 命令 | 结果 |
|---|---|---|
| 类型检查 | `pnpm type` | 退出码 0 |
| 代码检查 | `pnpm lint` | 0 warning / 0 error |
| 纯函数单测 | `pnpm test` | **91 例通过 / 0 失败** |
| 生产构建 | `pnpm build` | 退出码 0；`dist/` **284 个文件**；`du -sb` 5,150,441 字节（含目录项），纯文件内容合计 **4,589,289 字节** |
| 壳产物一致性 | `node work/verify-shell-web.mjs` | dist 284 / assets 284，`VERIFY_OK`；NOTICE / 清单随包 |
| ErrorBoundary 压测 | `node work/error-boundary-check.mjs` | 真实 Chromium 全 PASS：根边界「应用出现错误」非空、消息边界「消息渲染出错」、兄弟内容仍在、剪贴板诊断含 `react-boundary`/方法名、无假凭据/头名/正文/查询串 |
| 垫片模拟实跑 | `node work/compat-sim-check.mjs` | 真实 Chromium 全 PASS：三方法垫片补齐、行为正确、欢迎页 pageerror=0 |
| 默认线真实探针 | `node work/p0-real-turn.mjs` | `OUTCOME=done`；API 200、`text/event-stream`；克隆流 6,089 字节、96 事件帧；`JS_ERRORS=[]` |
| L2 无头冒烟 | `node work/smoke.mjs` | 6 视图全 PASS；pageerror 0、consoleError 0、无横向溢出（chat-thread 104 字 done） |
| L4 窄屏截图 | `node work/shots.mjs` | 清空旧图重出 4 张 780×1688 PNG；无溢出；pageerror 0、consoleError 0 |
| 泄漏扫描 | 真实令牌 / Bearer / `sk-<长串>` / GitHub token 前缀 / PRIVATE KEY | `web/src`、`web/dist`、APK 解包资产均无真实令牌命中；Key 仅运行时从 `~/.claude/settings.json` 读取 |

### APK 处置（返工重出 v5 / 0.2.3，旧 v4 归档不动）
- 重出 debug APK：`deliver/chat-app-debug.apk`（**2,378,960 字节**，sha256 `89ff87a82005eb19e08819b94a00935c87fc8d2aa1e7d8053fd6e0f96cc02fe7`）。
- aapt badging：包名 `com.selfdeep.chat.debug`，versionCode **5**，versionName `0.2.3`，应用名 `DeepChat`，`application-debuggable`；权限仅 `INTERNET`、`ACCESS_NETWORK_STATE`；`assets/web` 284 文件与本次 `web/dist` 哈希一致；dex 内含 `setWebContentsDebuggingEnabled` 调用。

### 仍未闭环（沙箱不能替代真机）
- 边界兜底与垫片已在真实 Chromium 压测通过；但 vendor chunk 现代语法整体降级（TD-020）、旧内核语法解析、`file://` 下 `import()` 求值、存储留存、后台冻结续流、录音/播放仍待真机点验。
- 真机堆栈回填 H1–H4 哪条成立；覆盖安装保留数据，验收前不要卸载。

## 2026-12-25（v0.2.4：真机文件上传与麦克风修复 + 对外发布整理）

### 修复与真机结论
- **白屏闭环**：CDP 实锤 `Object.hasOwn is not a function`，异常时请求尚未发出；单变量注入后真实 POST 200、消息落屏。v0.2.3 修复后用户确认 DeepSeek 对话恢复，TD-018 本次故障已闭环。
- **文件选择**：壳层补 `onShowFileChooser`，使用 SAF `ACTION_OPEN_DOCUMENT`、`*/*`、单选/多选与取消回传；用户确认 v0.2.4 probe 图片上传可用。
- **麦克风**：壳层补系统 `RECORD_AUDIO` 运行时申请与 WebView 纯音频授权。系统权限已授予但音频仍失败时，logcat 实锤还需 `MODIFY_AUDIO_SETTINGS`；补该正常安装权限后音轨 live，用户确认真机真实 ASR 可用。
- **诊断隔离**：新增 `com.selfdeep.chat.probe` 构建类型，与真实 `com.selfdeep.chat.debug` 共存，避免覆盖真实本地数据。版本升至 versionCode 6 / versionName `0.2.4`。
- **文档**：README 改为对外下载、配置、隐私、权限、构建与边界说明；命名关系收进 ADR-005；新增 `docs/device-debugging.md`；真机计划与技术债只回填已验证项。

### 门禁与正式 debug APK 核验
| 项目 | 结果 |
|---|---|
| 类型 / lint | `pnpm type` 通过；oxlint 0 warning / 0 error |
| 前端测试 | Windows 下 `pnpm dlx tsx --test web/test/*.test.ts`：91 通过 / 0 失败 |
| Android 静态回归 | `node --test work/verify-android-webview.mjs`：6 通过 / 0 失败 |
| 生产构建 / 资产 | Bash 等价执行 rspack + LICENSE 聚合；dist/assets 各 284 文件，逐文件哈希一致，NOTICE 与 licenses.json 随包 |
| Android 构建 | `:app:assembleDebug :app:lintDebug` 成功 |
| 正式 APK | `deliver/deepchat-debug-v0.2.4.apk`，2,187,626 字节，SHA-256 `6179cb7bb55974493ca8862c989c1f90f357432ff3794bff83b97225cb1ba644` |
| APK 元信息 | `com.selfdeep.chat.debug`，versionCode 6 / versionName `0.2.4`，minSdk 24 / targetSdk 34，DeepChat，debuggable |
| 权限 | INTERNET、ACCESS_NETWORK_STATE、RECORD_AUDIO、MODIFY_AUDIO_SETTINGS；无相机、存储或后台权限 |
| APK 内容 | 284 个 `assets/web` 文件与 `web/dist` 全部一致；许可证齐全；API Key/Bearer/私钥模式扫描 0 命中 |

Windows 的 `pnpm test` / `pnpm build` 默认脚本含 Unix 加载器路径或 `NODE_ENV=...` 内联语法；本轮分别使用 tsx CLI 与 Bash 等价命令完成验证，未把 shell 解析失败误记为产品失败。

### 未覆盖边界
- 真机功能结论来自独立 `.probe` 包；正式 `.debug` APK 已完成静态、元信息、资产与哈希核验，未重复安装执行同一套真机操作。
- 后台/锁屏 SSE、TTS 真机播放、OpenAI 通道真机对话、历史 ZIP 往返、完整存储重启矩阵及其他设备/WebView 组合仍待验证。

## 2026-12-25（记忆卡片 / 学习工作域 增量一：规则与存储基础，沙箱内）

### 基线核对（改动前实跑，证据 `work/learning-increment1/baseline.md`）
- 改动前 `pnpm test`：**91 通过 / 0 失败**（18 个测试文件）；`pnpm type` 退出 0；`pnpm lint` 0 warning / 0 error（159 文件）。
- 基线版本核对：`DB_VERSION=11`、`EXPORT_FORMAT_VERSION=3`、既有 5 个 IDB 存储；Mermaid 链路为大小写不敏感围栏触发 + 懒加载 + strict + 串行队列，`web/test/` 此前无 Mermaid 专项断言。
- 未发现方案与当前源码实质冲突；既有聊天 / 附件链路保持不变。

### 本轮完成范围（可审核、独立回滚）
- **学习域骨架** `web/src/learning/`：`ports/cardPort.ts` 实体与端口模型；`protocol/diagramBlock.ts` 图卡类型接缝；`services/` 规则层；`storage/` 内存夹具 + IDB 适配。
- **规则纯函数（vibe 规则 TS 重写，默认常量不简化）**：13 类 view/blocks 规范化与修补、卡型 classify、parseCloze、SM-2 调度、96h 封口、组中位数 α=0.5/±15% 同步、新卡日上限 20、三格式导出（JSON/Markdown/Anki CSV）。
- **全局策略与门槛**：`inherit/off/manual/semi-auto/auto` 解析、自动 / 手动独立许可、`eligibleForCard`（stopped 仅手动；不虚构 `incomplete` 枚举）、幂等键与来源一致性校验、本地背景拼装（只取可见上下文 + sourceRefs，无二次模型调用）。
- **模式 A 组状态机**：整组 passed/failed 判定、失败整组重排、孤儿/暂停/软删/缺卡排除与缺卡拦截、状态迁移合法性、96h 封口、超大组软上限；模式 B 独立卡走单卡调度。
- **存储端口**：`CardPort` + 内存实现 + IndexedDB v12 适配；新增 `cards / cardGroups / learningWorkspaces / learningQas`；`sourceKind` 扁平化索引（N4）；软删 / 恢复 / 来源级联 / 幂等查重 / 候选列表端口基础。
- **归档 v4 规则**：映射纯函数与类型、v3 兼容判定、导入合并保留本机进度；运行时版本提升与事务接线留增量二。
- **结构门禁**：`structure.test.ts` 扩展学习方向依赖约束与纯函数白名单；新增 Mermaid 静态契约测试（围栏大小写、strict、懒加载、队列、图片标签转义、用户消息纯文本、学习域不复刻 mermaid）。

### 门禁真实结果（2026-12-25 沙箱复跑）
| 项目 | 结果 |
|---|---|
| 类型检查 `pnpm type` | 退出 0，无类型报错 |
| 代码检查 `pnpm lint` | 0 warning / 0 error（186 文件） |
| 纯函数单测 `pnpm test` | **181 通过 / 0 失败 / 0 跳过**（30 个测试文件；基线 91 例未删未放宽，新增约 90 例） |
| 生产构建 `pnpm build` | rspack 编译成功；`dist` 284 文件、约 5.7M（含 licenses；构建脚本先 `rm -rf dist`，无改动前 dist 快照可对比） |
| 泄漏扫描 | 新增 `web/src/learning`、新增测试、`work/learning-increment1/`、`dist/` 无真实 Key / Bearer / `.claude` / `settings.json` / `/home/user` 路径命中 |

### 默认决策采用情况（N1–N8）
- 全局 `manual`；历史不自动追溯；模型背景填充默认关；候选 7 天 / 回收站 30 天 / 超大组 30；模式 B auto 默认关。策略解析、能力位独立、off 不兜底手动（N1）；门槛按明细表、不虚构 `incomplete`（N2）；成卡前幂等查重（N3）；`sourceKind` 扁平化索引（N4）；其余澄清项按方案默认值落地，详见 ADR-008。

### 已知缺口 / 待办（未宣称闭环）
- 未接任何 UI：成卡管线、复习队列、工作区 / 组 / 候选管理、设置入口、状态 store 接线均留后续里程碑（TD-023）。
- IDB 适配仅内存夹具覆盖，真实 IndexedDB / 升级路径待浏览器与真机 WebView 复核（TD-021）。
- v4 归档运行时版本提升、暂存事务、ZIP 读写与导入 / 导出 UI 接线待增量二（TD-022）。
- SVG 清洗（M4）、组件级渲染单测、真实模型背景填充与自动成卡链路未在本增量触发（TD-024）。
- 本轮未重出 APK、未做真机点验；真机项保持待验证。

---

## 2026-12-25 记忆卡片增量二（真实功能接线）

### 基线与保护
- 改动前增量一终态 **181 通过 / 0 失败**；本轮新增 13 例后 **194 通过 / 0 失败 / 0 跳过**，既有普通聊天 Mermaid、双 Provider、流式、附件、语音、分支、诊断用例未回归。
- 顺手修正审核 O1：本地背景拼装最多取最近两轮可见上下文（不再取三轮）；基线计数口径以增量一证据为准（91 → 181）。

### 完成范围
- **存储 / 编排**：单一 CardPort 组合根，聊天域与学习域共用；`createCardService` 成卡 / 候选 / 复习 / 级联编排；策略 KvPort 持久化 + 会话覆盖。
- **聊天生命周期**：回复收尾按策略消化（自动 / 候选 / 手动）；手动「存为卡片」入口；会话删除级联软删聊天衍生卡；`clearHistory` 可选清理聊天卡，学习卡与进度保留。
- **复习与管理**：复习队列（整组 / 独立卡）、候选确认 / 丢弃、正式卡 / 回收站恢复 / 归档、JSON / Markdown / Anki CSV 导出。
- **策略设置**：全局总开关 / 自动许可 / 手动许可 / 默认模式；会话 `inherit/off/manual/semi-auto/auto` 覆盖；off 不被手动兜底。
- **归档 v4**：版本 3→4，四段学习域 ZIP 区段；v3 旧包可读；导入幂等保留本机调度进度，仅补本机为空的内容字段。
- **SVG 安全**：结构纯函数守卫 + DOMPurify 3.5.2 白名单净化，降级占位；不做 SVG→Mermaid；ErrorBoundary 兜底。

### 门禁真实结果（2026-12-25 沙箱复跑）
| 项目 | 结果 |
|---|---|
| 类型检查 `pnpm type` | 退出 0 |
| 代码检查 `pnpm lint` | 0 warning / 0 error（200 文件） |
| 纯函数单测 `pnpm test` | **194 通过 / 0 失败 / 0 跳过** |
| 生产构建 `pnpm build` | 成功；`dist` 284 文件、约 5.22M（89 JS） |
| 泄漏扫描 | 新增源码 / 测试 / 工作证据 / dist 无真实 Key、`.claude`、`settings.json`、`/home/user` 命中 |

### 已知缺口 / 待办
- 学习工作区问答未接 Provider 门面、QA 自持版本 ID 落库与离线错误态未接通（TD-025）；多选问答成卡未实现（TD-026）。
- DOMPurify 浏览器净化路径与 IDB v12 升级 / 端口语义待无头浏览器或真机复核（TD-027 / TD-021）；归档导入事务原子性待闭环（TD-029）。
- 新视图 en i18n 键待补（TD-028）；本轮未重出 APK、未做真机点验、未触发真实模型调用。

---

## 2026-12-25 记忆卡片增量二 REWORK（R1/R2 阻断修复 + 缺口收口）

### 基线与保护
- 改动前增量二终态 **194 通过 / 0 失败 / 0 跳过**；本轮新增 15 例后 **209 通过 / 0 失败 / 0 跳过**，既有 18 个旧套件用例未删未放宽；普通聊天 Mermaid、双 Provider、流式、附件、语音、分支、诊断未回归。

### 阻断修复
- **R1（96h 封口绕过）**：`resolveChatGroup` 复用旧 building 组前校验 `shouldAppend` 窗口 / 封口 / 超上限；超窗、已封口、超软上限（30）旧组封口后另起新组。服务层反例测试 6 例。
- **R2（导入事务）**：CardPort 新增 `commitLearningBatch` 单批提交接缝；内存夹具快照回滚、IDB 单事务跨四存储并显式 abort。导入分「只读规划+校验」「单批提交」两阶段，中途失败本机零残留；失败注入、v4 往返、重复导入幂等测试 3 例。

### 补完缺口
- 学习工作区问答经现有 Provider 门面接通，QA 自持版本 ID、离线/错误显式态；会话卡组形态 A/B 持久化并接消化钩子，不再写死 B；多选问答批量成卡服务与钩子就绪；卡片面板 / 策略 / SafeSvg 文案补 zh/en i18n。
- 加固测试：缺卡 / 孤儿排除、候选来源引用与快照保留、软删恢复 detached、组形态持久化、候选撤销恢复。

### 门禁真实结果（2026-12-25 沙箱复跑）
| 项目 | 结果 |
|---|---|
| 类型检查 `tsc` | 退出 0 |
| 代码检查 `oxlint` | 0 warning / 0 error（204 文件） |
| 单测 `node --test test/*.test.ts` | **209 通过 / 0 失败 / 0 跳过** |
| 生产构建 `rspack build` | 成功；`dist` 284 文件、5,230,146 字节、89 JS |
| 浏览器探针 | 真实 IDB v12 升级 + 索引回读 3 项、DOMPurify 净化 4 项全部 PASS（`work/learning-increment2/probe.mjs`） |
| 泄漏扫描 | 新增源码 / 测试 / 工作证据 / dist 无真实 Key、`.claude`、`settings.json`、`/home/user` 命中 |

### 已知缺口 / 待办
- 聊天消息区多选复选框 UI 入口留增量三；服务批量成卡与钩子已就绪（TD-026）。
- 学习批次与会话记录跨存储单事务原子性未闭环（TD-029 残余）；IDB 升级 / 净化路径仍需真机 WebView 复核（TD-021 / TD-027）。
- 本轮未做真实模型调用、未宣称真机通过、未重出 APK。

---

## 2026-12-25 记忆卡片增量三（UI 收口 / 跨域事务 / 截图门禁 / 本地 debug APK）

### 基线与保护
- 改动前 REWORK 终态 **209 通过 / 0 失败 / 0 跳过**；本轮新增 5 例后 **214 通过 / 0 失败 / 0 跳过**。既有普通聊天 Mermaid、双 Provider、流式、附件、语音、分支、诊断套件未删断言、未放宽，复跑全绿。

### 完成范围
- **多选成卡 UI（TD-026）**：消息区多选 store + 选择条 + 行首复选框；批量存为卡片逐条校验入库、重复提交幂等复用、手动关闭整批拒绝；服务 `createManualCards` 与钩子 `saveRepliesAsCards` 闭环。
- **会话级模式 A/B 入口（§9.4 第 3 条）**：卡片面板头部补会话策略覆盖与卡组形态 Select（连续组 A / 独立卡 B，缺省 B），接 KvPort 持久化，不再写死 B。
- **跨域单事务（TD-029）**：归档导入拆「只读规划+校验」「单批提交」；学习批次与会话记录并入覆盖九存储的单一 IDB 事务，任一错误显式 abort 整体回滚；校验失败提交前零写入，重复导入不重复建卡、不覆盖本机复习进度。
- **管理视图分类**：候选卡不再混入正式卡列表；正式卡 / 候选 / 回收站三段区分，恢复 / 归档 / 导出可用。
- **浏览器探针**：真实 Chromium 跑 IDB v11→v12 升级与索引回读、跨域事务 abort 零残留、DOMPurify 净化 9 项 PASS（`work/learning-final/probe.mjs`）。
- **截图门禁**：390×844、deviceScaleFactor=2，11 张 PNG 全部 780×1688，无横向溢出、无 pageerror（`work/learning-final/screenshots/` + `screenshot-manifest.json`）。
- **本地 debug APK**：最新 dist 同步壳 assets 后绿色 JDK17 出包；`com.selfdeep.chat.debug` 6 / 0.2.4，minSdk 24 / target 34，`apksigner verify` 退出 0，包内 153 个前端资产。

### 门禁真实结果（2026-12-25 沙箱复跑）
| 项目 | 结果 |
|---|---|
| 类型检查 `tsc` | 退出 0 |
| 代码检查 `oxlint` | 0 warning / 0 error（206 文件） |
| 单测 `node --test test/*.test.ts` | **214 通过 / 0 失败 / 0 跳过** |
| 生产构建 `rspack build` + 许可证归集 | 成功；dist 284 文件、89 JS、5,235,096 字节（含许可证条目） |
| 浏览器探针 | 9 项 PASS（IDB 升级 / 事务回滚 / DOMPurify 净化） |
| 截图门禁 | 11 张 780×1688，无溢出、无 pageerror |
| 泄漏扫描 | 源码 / dist / 工作证据 / 壳 assets / APK 解包文本无真实 Key、自定义头字面量、敏感路径 |
| APK 证据 | `deliver/chat-app-debug.apk`，2,220,094 字节，sha256 `6b1968a6…160d8e`，签名 Android Debug 校验通过，包内 284 个前端资产（含许可证） |

### 未闭环 / 待真机项
- 未做真实模型调用；工作区问答、自动成卡、流式回流真实通道表现待验。
- 真机 WebView 旧库升级、软删/恢复/级联/幂等查重、净化与降级占位、ErrorBoundary、复杂渲染差异待复核（TD-021 / TD-027）；后台冻结续流待验（TD-004a）。
- debug 包已沙箱出包并核对签名 / 资产，安装启动与 WebView 运行时表现未在真机点验；未 push、未读取真实凭据。

---

## 2026-12-25 记忆卡片增量三返修（候选挖空 / 来源删除 + 回收站证据独立）

### 基线与保护
- 改动前增量三终态 **214 通过 / 0 失败 / 0 跳过**；本轮返修新增 2 例后 **216 通过 / 0 失败 / 0 跳过**。普通聊天 Mermaid、双 Provider、流式、附件、语音、分支、诊断链路未删断言、未放宽，复跑全绿。

### 收口范围
- **候选编辑器挖空 / 来源删除**：`confirmCandidate` 服务层归一（类型、正反面、标签、clozeText、来源下标删除）；`parseCloze` 校验槽位，抽不到槽位拒绝入库并保持候选；未编辑挖空题面沿用既有槽位；快照同步刷新，幂等键 / 调度 / 组归属不变。`cardsStore` 回传校验结果，UI 失败 toast。候选面板类型选择、挖空文本域、来源移除按钮均可真实编辑；`zh / en` 补 6 键，parity 249 / 249。
- **回收站证据独立**：04 帧为正式卡列表（归档按钮），05 帧滚动到回收区段呈现软删记录与恢复入口；种子补延后到期填充正式卡撑高列表，两帧 PNG 字节互不相同，不再共用同一视图截图。
- **浏览器探针**：IDB v11→v12 升级 / 索引回读 / 事务回滚 / DOMPurify 净化 9 项 PASS；截图门禁 11 张全部 780×1688，无横向溢出、无 pageerror。

### 门禁真实结果（2026-12-25 沙箱复跑）
| 项目 | 结果 |
|---|---|
| 类型检查 `tsc` | 退出 0 |
| 代码检查 `oxlint` | 0 warning / 0 error（206 文件） |
| 单测 `node --test test/*.test.ts` | **216 通过 / 0 失败 / 0 跳过** |
| 生产构建 `rspack build` + 许可证归集 | 成功；dist 284 文件、89 JS、5,236,480 字节 |
| 浏览器探针 | 9 项 PASS |
| 截图门禁 | 11 张 780×1688，无溢出、无 pageerror；04 / 05 字节不同 |
| 泄漏扫描 | 源码 / dist / 壳 assets / APK 解包文本无真实 Key、自定义头字面量、敏感路径 |
| APK 证据 | `deliver/chat-app-debug.apk`，2,445,312 字节，sha256 `5f314b0e…4afd5db`，签名 Android Debug 校验通过，包内 284 个前端资产（89 JS，含许可证） |

### 未闭环 / 待真机项
- 候选挖空编辑、来源删除的真机交互表现待验；未做真实模型调用、未宣称真机通过、未 push、未读取真实凭据。

---

## 2026-12-26（v0.2.5 候选包冻结与真机 P0 中期交接）

> 当前接手入口为 `docs/handoff.md`。本节只记录已经发生的构建、安装和中期观察，不是完整真机验收报告。

### 本地代码与构建门禁
- 学习工作区 / 记忆卡片功能已提交到本地 `feat/learning-memory-cards`，提交为 `ec22ff6fe59220d4655372326f438ef33c8f69f6`。
- WSL Ubuntu 24.04 构建门禁：type 退出 0；lint 0 warning / 0 error；216 项单测通过、0 失败、0 跳过；Web 生产构建成功。
- Android 静态回归 6 项通过；`:app:assembleDebug` 与 `:app:lintDebug` 均成功。原始输出位于 `work/device-validation/2026-12-26-learning-r1/00-build/`（本地证据目录，未跟踪）。
- versionCode / versionName 升为 `7 / 0.2.5`；对应 `shell-android/app/build.gradle` 与 `work/verify-android-webview.mjs` 修改在本次记录时尚未提交。

### 唯一候选 APK
- 文件：`deliver/chat-app-debug.apk`，2,250,930 字节，SHA-256 `6d8a54609c26403fa274f9b2edd867a3ca17ad2468cdcd7185b43715459a1e04`。
- 包名 `com.selfdeep.chat.debug`；签名证书 SHA-256 为 `a6d944797acaa7c4889b198f397d2a9aa48e53fd4025d01916d826f316b1e554`，与手机既有应用匹配。
- 权限为 INTERNET、ACCESS_NETWORK_STATE、RECORD_AUDIO、MODIFY_AUDIO_SETTINGS；包内 284 个前端资产与 `web/dist` 一致，许可证清单随包。
- 候选已冻结，本轮真机验收不再改代码、重打包或替换同名 APK。`deliver/` 被 Git 忽略，APK 需带哈希单独交接。

### 真机已执行与证据边界
- 华为 LIO-AN00m（Android 10 / API 29）已覆盖安装候选，设备显示 `7 / 0.2.5`；未卸载、未 `pm clear`。
- 默认 Anthropic 主链已观察真实 POST、HTTP 200 与 `text/event-stream`；日志同时包含主动取消和一次 `ERR_FAILED`，停止、多轮、重生成、分支等仍须按判据完成，不能写成主链全部通过。
- 安装前完整 ZIP 备份不能确认完成；旧数据 v11→v12、设置与凭据留存仍待逐项验收，不以“能启动”替代数据核验。
- 学习工作区 / 记忆卡片 P0、存储与安全、窄屏、中英文、后台与锁屏、v4 ZIP 全量往返尚未完成；后台有事件采集不等于场景通过。

### Git 与跨系统交接状态
- 本地分支未设置 upstream，远端未查到 `feat/learning-memory-cards`；另一位维护者现在仅克隆 GitHub 仓库，不会得到上述本地功能提交和 0.2.5 后续修改。
- 本轮文档修改与 `docs/handoff.md` 尚未提交；未获得明确授权前不自动 commit / push。
- 构建使用 WSL Ubuntu + JDK 17 + SDK 34，ADB / UI / CDP 采集使用 Windows。`work/device-validation/` 中脚本和证据是未跟踪的本机辅助材料，含 `/mnt/d/deepchat`、`/opt/android-sdk`、Windows ADB 等路径，不是跨平台默认命令，也不会随当前 Git 提交自动共享。
- 跨系统通用步骤以 `docs/handoff.md` 和 `README.md` 为准；Windows PowerShell 不直接照搬 Bash 的 `rm`、`NODE_ENV=...` 或 Unix loader 写法。

## 2026-12-27（AI 整理成卡、软删显式恢复、Anki 帮助与 Android R1）

### 产品与修复范围
- **AI 整理成卡**：半自动与自动策略通过当前活动 Provider，把原始问答、最近可见上下文及本地归一化 HTTP(S) 来源整理为一张自包含 QA；半自动先写 `candidate`，确认后同 ID 转正式卡，自动直接写 `new`。手动卡保留原始问答，AI 调用次数为 0。
- **失败与身份边界**：AI 输出只接受完整闭合 JSON；30 秒超时，失败零写入、不回退旧原文截取、不跨 Provider、不自动重试，仅提供用户显式重试。AI 重写不改变原始 `sourceHash` / 幂等身份；thinking、签名、密文和工具错误载荷不进入 AI 输入。
- **软删恢复**：修复软删候选命中幂等键后无法再次成卡，以及内存 / IndexedDB `listCandidates` 过滤不一致；只允许显式手动恢复，保留原卡组、调度与幂等字段，不因自动链路静默复活。
- **Anki 帮助**：CSV 导出旁新增问号弹窗，说明 UTF-8、逗号分隔、无表头、Front / Back / Tags、AnkiDroid 映射及连续组、SRS、Cloze、Markdown 限制；CSV 契约未改。

### Web 门禁与候选包
- WSL Node 22：type 退出 0；lint 0 warning / 0 error；**258 通过、0 失败、0 取消、0 跳过**；生产构建与许可证归集成功。
- 当前本地候选仍为 `com.selfdeep.chat.debug` 9 / 0.2.7，2,451,365 字节，SHA-256 `81247241a9ff6f8e8cfae41a3a3922f6ca40fc7825abf5b5c12580199da950a6`。本次 Web 门禁复验未重新生成或安装 APK，真机结论只对应此哈希。

### Android AI 成卡 R1 已执行项
- 设备华为 LIO-AN00m，Android 10 / API 29；界面使用真实 ADB 输入，CDP 只读取 IndexedDB、界面文本、网络和异常。
- 手动独立卡保留原文并保存 3 个本地 fixture 来源；半自动消息通过 Android Enter 真实提交，回复 `done`，生成 1 张非原文截取的 AI 候选，确认后同 ID 转 `new`，重复保存幂等。
- 自动策略真实回复后生成 1 张正式 AI 卡，并持久化 mode A、`building` 连续组及正确成员 ID；本轮未继续验证封组、整组复习或评分。
- Anki 帮助弹窗真实打开和关闭；CSV 为 UTF-8、无表头、4 行且每行 3 列。AnkiDroid 找到 4 条、导入 4 条，正反面和 AI Tags 逐张核对；第一行是此前软删验证卡，后三行是自动、半自动、手动卡。
- 专用 Anki 牌组及本轮两份导出副本已删除，其他既有牌组和预先存在的原 CSV 保留；DeepChat 内 R1 测试会话与卡片保留供复查，未宣称已清理。
- 脱敏汇总：`work/device-validation/2026-12-26-ai-cards-r1/validation-report.md`；原始证据目录保留在本机，不直接公开提交。

### 未覆盖与证据边界
- 半自动和自动网络日志均有 2 次 HTTP 200 SSE，随后各有 2 次 `ERR_ABORTED`；以持久化回复和卡片证明应用结果，不声称网络干净完成。
- 手动来源来自固定 fixture；真实 Web 搜索 / read_url 到 AI 成卡、AI 失败与显式重试的真机故障注入未执行。
- 自动+B、半自动+A 等交叉组合、mode A 封组与整组复习、真机 CSV 特殊字符转义仍未覆盖；候选评分和默认独立卡 easy 间隔疑点不在本轮修复范围。

### Reins 审核边界
- 2026-12-27 实测 `reins-cli@latest` 为 0.7.4，无本地旧 Skill 所述 `audit` / `evolve` 命令，因此未手工编造 0–24 分。根目录 doctor 为 3 pass / 4 warn / 0 fail；`web/` 为 2 pass / 3 warn / 1 fail（缺 `web/AGENTS.md`）。真实优先缺口是 CI、确定性 hooks 和根级检查入口，详见 `docs/reference/harness-engineering-review.md`。

## 2026-12-27（v0.2.7-preview APK 分发与回下载校验）
- 未重新打包：以 AI 成卡 R1 已安装并验收的 `deliver/chat-app-debug.apk` 原文件上传 GitHub Release `v0.2.7-preview`，附件名 `deepchat-debug-v0.2.7.apk`，目标源码提交 `192a61145b806b34ea2a5ea0cdf530e8652092ef`。
- 发布前用 `aapt` 复核包名 `com.selfdeep.chat.debug`、versionCode 9 / versionName 0.2.7 与四项既有权限；`apksigner verify --print-certs` 验证 Android Debug 签名。
- 本地及 GitHub 附件均为 2,451,365 字节，SHA-256 均为 `81247241a9ff6f8e8cfae41a3a3922f6ca40fc7825abf5b5c12580199da950a6`；附件回下载后 `cmp` 逐字节一致，GitHub 资产状态为 `uploaded`，服务端 digest 亦一致。
- Release 说明保留 R1 覆盖范围、未覆盖组合及 TD-030 / TD-031 未修复边界；公开预览不等于全应用 P0 或正式生产签名版本。
- README、AGENTS、handoff、plan 与 TD-014 的当前公开版本口径同步到 v0.2.7-preview；历史发布记录和历史评审快照不改写，原始真机证据与本地独立探针未公开提交。

## 2026-12-27（学习卡片本地探针脱敏索引）
- 新增 `docs/review/learning-cards-local-probes.md`，集中登记成卡 / 调度内存探针与软删候选 IndexedDB 浏览器探针的本地路径、用途、运行命令、历史结果和证据边界；原始探针继续保持本地未跟踪，不随索引公开。
- 修正 `cards-flow-audit-probe.mts` 头部运行命令的文件扩展名；TD-021 / TD-030 / TD-031 与 handoff 增加双向可追溯入口，历史评审快照不改写。
- 本轮只做文档登记，未重跑探针、未形成新产品验证证据；TD-030 / TD-031 仍为待修复，软删与 IndexedDB 的真机组合边界不变。

## 2026-12-29～31（ADR-013 收尾、PR #4～#10 合并与合并后真机验收）

> 本节为跨日汇总流水；当前状态总入口仍以 [`docs/handoff.md`](handoff.md) 为准，全部文档索引见 [`docs/README.md`](README.md)。

### ADR-013 注释治理收尾（2026-12-29）
- 定稿方案与 §8 收尾证据见 [`docs/superpowers/plans/2026-12-29-comment-to-lint-final.md`](superpowers/plans/2026-12-29-comment-to-lint-final.md)：采用 β 档（一次性人工处置 + ports 契约守门），不引 ESLint。
- 守门用例 `web/test/portsContract.test.ts` 已落地；复扫对照基线为 1,609 句、quirk+normative 资产句 26。

### PR #4～#10 代码合并（代码层事实）
- R1～R5 与 cleanup 经叠放 PR 链合入 `main`：合并提交 `690c8e3`（PR #10 及叠放 #5–#9）、`b71129d`（PR #4），随后合并审查修复至 `4800fdd`（`origin/main` 同步）。
- 各增量独立实现与审核记录见 `docs/review/r1..r5-implementation-notes.md` 与 `r1..r5-independent-review.md`；cleanup 方案见 [`2026-12-30-post-review-cleanup-plan.md`](2026-12-30-post-review-cleanup-plan.md)（C1–C7/K2/K3/D3 已合入）。

### 合并后真机验收（probe `4800fdd`，设备执行至 2026-12-31 早间）
- **结论：不能整体判 PASS；收尾恢复与机主数据保护已闭环。** 脱敏方案与报告：[`2026-12-30-pr4-10-device-validation-plan.md`](2026-12-30-pr4-10-device-validation-plan.md)、[`2026-12-30-pr4-10-device-validation-report.md`](2026-12-30-pr4-10-device-validation-report.md)。
- **真机通过项**：A-00/A-01（probe 隔离；原 debug 被外部卸载，「debug 基线未变」按 owner 拍板记 N/A）、A-02、A-04b（仅安全过滤 24.3s 出图 + XSS 净化）、A-05/A-06/A-07、A-08（C1/K1 流式不挂载、done 恢复）、A-09（存卡幂等）、A-10（对话成卡面板）、A-11（认识/忘记两键评分）、A-12（软删与恢复）、A-13（JSON/Markdown/CSV 落盘与导出集合精确）。
- **明确未达标/未闭环项**：
  - **A-03 FAIL + A-14 阻塞**：手机 WebView `file:` 下 `fetch(wasm)` 失败致 sql.js 初始化失败、apkg 按钮恒禁用（TD-034）；壳无 `DownloadListener`/`saveBinaryFile` 桥。O2（PC 同源预生成 `.apkg` push 后导入 AnkiDroid，sqlite 28/28 通过）只证明包内容与导入，**不等于手机导出落盘通过**。
  - **A-04a 未放行**：默认 SVG 审查循环 3 次真实模型 fresh 生成全部 `review_rejected_exhausted`（0/3），登记 TD-035。
  - **A-17 / TD-032**：真机观察完成但未闭环（front 转义正常；back 列表摘要吞字；`<img src="media_0.svg">` 正常渲染）。
  - **A-15**：CSV 导入本身 20/20 sqlite 断言 PASS，随后被测试脚本 `contains:'导入'` 误触「撤销导入」回滚（操作事故已披露，非 CSV 功能失败）。
- **清理与设备终态**：测试牌组与 5 个自建 Download 文件已删（媒体回到 98 个基线）；机主旧 `cards.csv`、348 行原 revlog、全部机主卡字段与标签未变（残留 2 行测试孤儿 revlog 与跨凌晨 4:00 学习日切换已用 sqlite 归因，见报告 §5.1）。电源设置已恢复、自建 forward `tcp:9234` 已移除（他人 `9234` 之外的 `9223` 未动）；按 owner 拍板保留 `com.selfdeep.chat.probe` 及其测试数据（22 张测试卡、SVG 审查循环开关关闭）供复查。原始证据全部留存本机 `work/device-validation/2026-12-30-pr4-10-r1/`（已加入 `.gitignore`），不入公开库。
