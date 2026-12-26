# P0 真机白屏修复包（v5 / 0.2.3）独立复核报告（第十四轮）

- 复核对象根：`/home/user/Doubao/chats/729305557991426/chat-app/`（环境 vm，只读复核）
- 复核日期：2026-12-25
- 复核对象：PR #1 / commit `bd87880`，debug APK `deliver/chat-app-debug.apk`（versionCode 5 / versionName `0.2.3`，sha256 `89ff87a82005eb19e08819b94a00935c87fc8d2aa1e7d8053fd6e0f96cc02fe7`，2,378,960 字节）。
- 前序基线：`docs/review/device-white-screen-diagnosis.md`（第十三轮诊断）、`work/device-white-screen-notes.md`。
- 边界纪律：门禁全部本轮独立实跑；未修改产品源码与 APK，未重出包；临时解包目录验完已删。凭据未读取 / 打印 / 复述；沙箱（现代 Chromium）结果不顶替真机结论。

---

## 1. 总体结论

**APPROVE（放行 v5 / 0.2.3 覆盖安装真机实测；根因仍待真机堆栈定论，TD-020 依赖包降级保留待验）。**

一句话理由：三方法垫片安装早于应用渲染、覆盖应用源码全部调用点；根/消息两级 ErrorBoundary 经真实 Chromium 压测兜底生效且脱敏复制无泄漏；debug 构建才开 WebView 调试；91 例单测与 type/lint/build/verify/探针/L2/L4/两个专用压测全绿，APK 284 文件与 dist 哈希一致、无密钥泄漏；文档未把沙箱 PASS 写成真机已修复。

---

## 2. 按复核要点逐条判定

### 要点 1 — 垫片覆盖完整性与注入顺序：**PASS**

**证据**
- `web/src/services/compat.ts`：`installCompatPolyfills()` 补齐 `Object.hasOwn`、`Array.prototype.at`、`Object.fromEntries`；三处均先判 `typeof ... !== 'function'`，原生存在时不覆盖，幂等（`compat.ts:24-46`）。纯函数 `hasOwn` / `lastOf` 供降级路径使用（`:11-17`）。
- 注入顺序：`main.tsx:15` 先 `installCompatPolyfills()`，再 `attachGlobalListeners()`、`ensureKatex()`、`setupTheme()`，最后才 `createRoot(...).render(<ErrorBoundary>...)`（`main.tsx:15-26`）。
- 模块顶层调用排查：应用源码中 `Object.hasOwn` / `.at(` / `Object.fromEntries` 全部位于函数 / 选择器 / 事件回调体内（`App.tsx:41/50`、`ChatInput.tsx:52`、`MessageList.tsx:22/63`、`ReplyArea.tsx:127`、`store.ts:107/112/153/173/164/224/387/526/529/532/617/712/713/1129`、`attachments.ts:165/274`、`backup.ts:27`、`highlight.ts:100/101/105`、`view.ts:280/399`、`reply.ts:251`、`sessionGroups.ts:25`、`toArchive.ts:258`、`i18n/index.ts:15`）；`store.ts` 模块级初始状态为纯对象字面量（`store.ts:88-97`），无模块求值期方法调用，垫片晚于模块求值的风险不成立。
- 应用源码无 `structuredClone` / `replaceAll`（`grep` 源码为空）；上轮预警的 `structuredClone` 仅存在于 5 个 vendor 异步 chunk（`async/3909`、`4138`、`4471`、`5172`、`8821`），随 mermaid 图表懒加载，纯文本 / 普通回复链路不触达，见要点 5 与观察项 O3。
- `web/test/compat.test.ts` 3 例：`hasOwn` 原型链隔离、`lastOf` 空数组、垫片幂等且不覆盖原生（删除原生方法后重装补齐、行为断言正确，测完还原）。

### 要点 2 — ErrorBoundary 有效性：**PASS**

**证据**
- 两级边界：`main.tsx:21-26` 根边界包裹 `App` 与 `DebugPanel`；`MessageList.tsx:151` 每条消息外包 `ErrorBoundary level="message"`，key 为 `message.id`。
- 边界实现：`getDerivedStateFromError` 记错误态；`componentDidCatch` 经 `reportBoundaryError` 入采集器（`ErrorBoundary.tsx:24-36`）；兜底文案分「应用出现错误」/「消息渲染出错」，含复制诊断、刷新重试按钮（`:52-69`）。
- 专用压测 `work/error-boundary-check.mjs` 本轮实跑 **15 断言全 PASS**：根边界兜底非空、消息边界兜底后兄弟内容仍在；诊断含 `react-boundary` 与两侧方法名；复制文本不含预埋假 Key（`sk-test-fake-1234567890`）、GitHub 假 token、正文片段、`api_key=`、`Authorization`、`Cookie`。
- 刷新按钮为 `clearDiagnostics()` + `location.reload()`（`ErrorBoundary.tsx:40-45`）：非死循环；会话 / 草稿在 IDB / localStorage，整页刷新不丢已有数据（消息级边界的「刷新」同样整页 reload，见观察项 O4）。

### 要点 3 — 诊断采集脱敏：**PASS（含观察项 O1/O2）**

**证据**
- URL 脱敏：`sanitizeUrl` 解析后仅留 `protocol//host/pathname`，剥离查询串、哈希、URL 内嵌用户名口令（`collector.ts:56-66`）；请求经 `recordRequest` 入库（`:98-100`）。
- 文本脱敏：`REDACT_PATTERNS` 覆盖整段 `Authorization:`、`Cookie:`、`Bearer <令牌>`、`sk-` ≥10 位长串、GitHub `gho_/ghp_/github_pat_` 前缀（`collector.ts:35-41`）；记录截断：消息 500、堆栈 2000、组件栈 1000（`:85-93`）。
- 采集范围：`window.onerror`、`unhandledrejection`、React 边界错误；fetch 包裹只记录 URL，不改请求 / 响应内容（`:177-195`）；内存环形缓冲（错误 20 / 请求 20），不落盘、不进产物。
- 单测 `web/test/diagnostics.test.ts` 4 例：URL 查询串 / 哈希 / 口令剥离；错误记录与格式化输出不含密钥值与查询串；整段 Authorization/Cookie 头名与取值均不残留；`clearDiagnostics` 清空。
- 面板开关：`DebugPanel.tsx:23-25` 未开启时返回 `null`；`settings.ts:161` 默认 `'true' === read(...)` 即关闭，`settingsIsolation.test.ts:78/81/85` 覆盖默认关、开启持久化、重开仍在。

### 要点 4 — debug-only WebView 调试开关：**PASS**

**证据**
- `MainActivity.java:63-65`：`if (BuildConfig.DEBUG) { WebView.setWebContentsDebuggingEnabled(true); }`；`shell-android/app/build.gradle:52` `buildConfig = true`，`BuildConfig.DEBUG` 在 release 构建为 `false`，正式包不开启调试。
- 壳未注册原生桥、未接业务回调；`MainActivity.java` 出站仍为 WebView 内 fetch + SSE 直连。

### 要点 5 — 产物语法与门禁：**PASS（TD-020 观察项）**

**本轮实跑结果**
| 门禁 | 命令 | 结果 |
|---|---|---|
| 类型检查 | `pnpm type` | 退出码 0 |
| 代码检查 | `pnpm lint` | 0 warning / 0 error（159 文件） |
| 单测 | `pnpm test` | **91 过 / 0 败** |
| 生产构建 | `pnpm build` | dist **284 文件**；`du -sb` 5,150,441 字节；纯文件内容合计 **4,589,289 字节**；`licenses/` 131 文件（129 包 + NOTICE + 清单） |
| 壳产物一致性 | `node work/verify-shell-web.mjs` | dist / assets 284 哈希一致，许可证双端 `VERIFY_OK` |
| 边界压测 | `node work/error-boundary-check.mjs` | 15 断言 `EB_CHECK: PASS` |
| 垫片模拟 | `node work/compat-sim-check.mjs` | 5 断言 `COMPAT_SIM: PASS`（删除原生方法后垫片补齐、行为正确、欢迎页 pageerror=0） |
| 默认线探针 | `node work/p0-real-turn.mjs` | `OUTCOME=done`，200 / `text/event-stream`，5,973 字节 / 94 帧，`JS_ERRORS=[]` |
| L2 冒烟 | `node work/smoke.mjs` | 6 视图 PASS，pageerror 0 / consoleError 0 / 无溢出 |
| L4 截图 | `node work/shots.mjs` | 4 张 780×1688 PNG，无溢出，pageerror 0 / consoleError 0 |

**产物降级核对（主 bundle `main.6871412a.js`，与上一版对比）**
- 可选链 `?.` 155 → **3**（剩余 3 处为正则 / 类名片段，非代码调用）；空值赋值 `??=` 3 → **0**；`output.environment` 关闭箭头函数 / const / 解构 / async / for-of / 模块 / 可选链 / 模板字符串 / BigInt 运行时生成（`rspack.config.ts:41-52`）；SWC/CSS 目标下调 `chrome >= 80 / edge >= 80 / safari >= 14 / firefox >= 90`（`:10`）。
- 主 bundle 运行时方法调用：`hasOwn` 14、`.at` 11、`fromEntries` 7（由启动垫片兜底，见要点 1）。
- **未降级部分（TD-020，已登记待验证）**：vendor 异步 chunk 仍携带 `?.` / `??` / `structuredClone` / `replaceAll`（`async/4471` 等）；依赖包未纳入 SWC 转译，属已知边界，未在本轮强行重写。

### 要点 6 — APK 一致性与诚实口径：**PASS**

**APK 核验**
- aapt2 badging：`com.selfdeep.chat.debug`，versionCode **5**，versionName **0.2.3**，label `DeepChat`，启动 Activity `MainActivity`；权限仅 `INTERNET`、`ACCESS_NETWORK_STATE`。
- 解包比对：`assets/web` **284 文件**，与 `web/dist` 逐文件 sha256 **missing=0 / mismatch=0 / extra=0**；`licenses/` 131 文件。
- 泄漏扫描：APK 资产与 dex / manifest 无长串 `sk-`、无 `Bearer <长令牌>`、无 `/home/user`、无 `.claude` / `settings.json` 残留；短 `sk-` 命中均为 CSS 类名 / 哈希。
- 归档：旧 v4 包 `work/archive/chat-app-debug-v4-0.2.2.apk`（2,179,959 字节，sha `36835a01…`）与更早占位包、v3 包均在，未删未改。

**文档口径**
- `docs/progress.md:397/424/461-463`：明示根因未实锤、H1–H4 待真机 `chrome://inspect` 堆栈定论；垫片 / 边界 / 诊断为防御性兜底，不替代根因修复。
- `docs/tech-debt.md`：TD-018 / TD-019 标「部分闭环（沙箱兜底与降级已验，真机待验）」；TD-020 标「待验证」；TD-003/004/004a/013 仍待真机。
- `docs/feature-matrix.md:32` 诊断面板标 ⚠️ 真机回传链路待验；`docs/device-test-plan.md:3` 维持「尚未在真机执行」；未见把沙箱 PASS 写成真机修复已验的表述。

---

## 3. 返工 / 缺口清单

无阻断性返工项。本轮未发现 FAIL 项。

| 严重度 | 项 | 位置 | 说明 |
|---|---|---|---|
| 中（待真机闭环，非本轮阻断） | TD-020 依赖包语法未整体降级 | `node_modules`（mermaid/cytoscape/d3/katex/prismjs 等）；`async/4471` 等 chunk | vendor 仍含 `?.`/`??`/`structuredClone`/`replaceAll`；待真机报错定位具体依赖后再单独转译 / 替换；当前由错误边界 + 组件级 catch 兜底。 |
| 低 | 真机根因未定论 | H1–H4 | 沙箱现代 Chromium 无法复现；需覆盖安装 v5 后用诊断面板 / chrome://inspect 回传堆栈，确认是缺方法、渲染异常还是 chunk 失败。 |

---

## 4. 观察项

- **O1** 兜底界面展示的原始 `error.message` 未经 `sanitizeText` 处理（`ErrorBoundary.tsx:58`）；复制链路经 `formatDiagnostics` 脱敏，面板记录亦脱敏。若未来错误消息回显凭据或正文，界面文案存在可见泄露面；建议后续把兜底展示消息也过一遍 `sanitizeText`。
- **O2** 采集堆栈字符串仅经 `sanitizeText`，未单独剥离 URL 查询串；堆栈内嵌带 `?key=` 的链接时，查询串可能留在 stack 文本里。请求记录路径已用 `sanitizeUrl` 剥离；堆栈路径可在后续收紧。
- **O3** `structuredClone` 仅在 mermaid 图表渲染懒加载的 5 个 vendor chunk 中出现；纯文本 / 普通回复链路不触达。应用源码无 `structuredClone` / `replaceAll`。
- **O4** 消息级边界的「刷新重试」与根边界共用 `onReload`，为整页 `location.reload()`，不只是重置该条消息的边界状态；体验上可接受，后续可改为单条边界复位。
- **O5** OpenAI 兼容线本轮仍未保留独立探针复测，沿用增量 B 口径；能力门禁在代码与单测中保持生效，未发现绕过路径。
- **O6** 本轮探针实测 5,973 字节 / 94 帧 / 75 字，与自述 6,089B / 96 帧有回合波动；`done` / 200 / `JS_ERRORS=[]` 一致，属正常回合差异。
