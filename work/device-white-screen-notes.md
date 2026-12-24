# P0 真机白屏排查记录（2026-12-25）

> 现象：真机安装 GitHub 预发布 debug 包（`com.selfdeep.chat.debug`，v4 / 0.2.2，sha256 `36835a01…`）后，进入会话发送消息即白屏。
> 沙箱 Chromium 的 P0 探针 HTTP 200、`JS_ERRORS=[]`，L2 视图 PASS，未在沙箱复现白屏。本文按「已证实根因 / 高概率假设 / 仅防御性修复」分层记录，**未在真机复现前不写「已修复并真机验证」**。
> 独立诊断见 `docs/review/device-white-screen-diagnosis.md`；本文与其不一致处以本工程实跑与源码核对为准。
> **后续真机结论：** H1 已成立，CDP 实锤 `Object.hasOwn is not a function`，单变量垫片注入后真实 POST 200 且消息正常落屏；v0.2.3 修复后由用户确认真实对话恢复。详见 §8 与 `docs/device-debugging.md`。

## 1. 现象与边界

- 首屏欢迎页可见，发送消息后白屏；说明主包在该 WebView 下至少完成了首次解析与首屏渲染，不是主包一加载即语法崩溃。
- 白屏发生在「进入会话 / 首条回复回流渲染」链路，沙箱无头 Chromium 走同一份产物，未复现；真机 WebView 内核版本、`file://` 存储放行、后台冻结等差异沙箱不可替代。

## 2. 证据分层

### 2.1 已证实（产物静态扫描 / 代码核对得到）

1. **构建产物保留大量 ES2020+ 语法**。`work/feature-census.mjs` 普查：可选链 `?.`、空值合并 `??`、`Array.prototype.at`、`Object.hasOwn`、`Object.fromEntries`、`replaceAll`、`structuredClone` 均有分布；`?.`/`??` 主要来自打包进异步 chunk 的依赖（mermaid / cytoscape / d3 / katex / prismjs 等）。应用源码实测：
   - `Object.hasOwn` 13 处（App.tsx、ChatInput.tsx、attachments.ts、backup.ts、highlight.ts、i18n、store.ts 等）；
   - `.at()` 13 处（store.ts、view.ts、reply.ts、MessageList.tsx、ReplyArea.tsx、sessionGroups.ts、toArchive.ts 等）；
   - `Object.fromEntries` 7 处：`store.ts:164/224/526/529/532/1129`（含流式结束 `finally` 块 `:1129`）+ `attachments.ts:165`；
   - 应用源码**没有** `structuredClone` / `replaceAll` 使用；这两类只出现在 vendor chunk，风险留 TD-020。
2. **F1 已证伪：上游并未显式做产物降级**。本地基线 `chat-demo/rspack.config.ts` 同为 `chrome >= 105`，`output` 段未设 `environment`、未设 `target`；本工程与上游在降级轴上零差异，不能写成「上游有关闭项、照抄即可」。上游 `publicPath: 'auto'`（与本工程一致）。
3. **应用此前没有 React 错误边界**：`main.tsx` 直接 `render(<App/>)`，任一子组件渲染抛异常都会卸载整棵 React 树，视觉上即纯白屏，且页面无任何可见兜底或诊断入口。
4. **诊断采集缺失**：APK 无 JS console 抓取入口，真机只能看到白屏；`window.onerror` / `unhandledrejection` / React 边界错误均未被采集。
5. **资源路径与 Worker 核对**：`output.publicPath` 为 **`'auto'`**（不是显式 `'./'`）；auto 在运行时按主脚本地址推导资源基准，壳内 `file:///android_asset/web/index.html` 下异步 chunk、字体按相对位置解析。`index.html` 脚本 src 为相对 `static/js/main.<hash>.js`；源码与产物均无 `new Worker`、无 `import.meta`（F3 证伪）。
6. **F2 已证伪：正则 lookbehind 不是致命项**。产物中 lookbehind 仅 1 处，位于 vendor `async/4471` chunk，且包在 `try { return !!RegExp("(?<=1)(?<!1)") } catch { return false }` 能力探测里，探测失败返回布尔值，不致命。

### 2.2 高概率假设（需真机日志确认，当前未实锤）

- **H1 老内核方法缺失**：真机 WebView 内核较旧，首条消息进入会话视图时调用 `Object.hasOwn` / `.at()` / `Object.fromEntries` 等 ES2022 运行时方法抛 `TypeError`，未被边界兜住即整树卸载。
- **H2 异步 chunk 解析 / 加载失败**：首条回复渲染时按需加载 prism / katex / mermaid 等依赖 chunk；若其中依赖包保留老内核不支持的语法，或 `file://` 下 chunk 注入被拦，动态 `import()` reject 后沿渲染链上抛，导致白屏。
- **H3 真机数据形态触发空值/正则异常**：真实回复的块结构、工具步骤、来源字段在某分支下出现沙箱夹具未覆盖的空值组合，渲染取值抛异常。
- **H4 解析期语法失败（可信度低）**：主 bundle 若抛 `SyntaxError` 应启动即白屏，与「能进首页、发送后才白屏」矛盾；仍需真机 UA 与首屏控制台确认。

> 上述假设均不能在沙箱闭环定论；区分点在真机 `chrome://inspect` console 的具体报错（方法名 / 缺失属性 / chunk 文件名 / 加载状态）。

### 2.3 仅防御性修复（不预设根因，提升可观测与兜底韧性）

- 错误边界兜底、诊断面板、运行时方法垫片、构建环境显式降级。这些改动不依赖根因实锤，目标是：即使再次抛错，也不再纯白屏，且能把脱敏诊断复制回传。

## 3. 本轮改动

### 3.1 兼容性与构建降级

- `web/rspack.config.ts`
  - `output.environment` 显式关闭老内核不支持的运行时生成特性（箭头函数、`const`、解构、async/await、for-of、模块语法、可选链、模板字符串、BigInt 字面量），`document` 保留。
  - SWC / CSS 目标下调到保守基线 `chrome >= 80 / edge >= 80 / safari >= 14 / firefox >= 90`。
  - 说明：SWC 只转译应用源码；`node_modules` 依赖包未纳入转译（沿用既有配置），其语法保留情况见产物普查，属待真机项（TD-020）。
- `web/src/services/compat.ts`（新增）：启动时探测并补齐缺失的 `Object.hasOwn`、`Array.prototype.at`、`Object.fromEntries`；纯函数 `hasOwn` / `lastOf` 便于单测与降级路径使用。原生实现存在时不覆盖、幂等安装。

### 3.2 错误边界与兜底

- `web/src/components/base/ErrorBoundary.tsx`（新增）+ `ErrorBoundary.module.css`：
  - 根边界包裹整个应用；消息区边界按单条消息包裹，单条消息渲染失败不拖垮全局。
  - 兜底 UI 显示错误标题、截断消息、「复制诊断信息」「刷新重试」按钮；错误经采集器脱敏后入诊断缓冲。
- `web/src/components/messages/MessageList.tsx`：每条消息外包一层 `ErrorBoundary level="message"`。
- `web/src/main.tsx`：启动先装垫片、挂全局采集，再用根边界包裹 `App` 与诊断面板。

### 3.3 诊断采集与面板（默认关闭）

- `web/src/services/diagnostics/collector.ts`（新增）：
  - 采集 `window.onerror`、`unhandledrejection`、React 边界错误；内存环形缓冲（错误 20 / 请求 20），不落盘、不进产物。
  - 请求只记录 `origin + pathname`（`sanitizeUrl` 剥离查询串、哈希、用户名口令）；错误文本经 `sanitizeText` 整段脱敏（`Authorization` / `Cookie` 请求头、Bearer 令牌、`sk-` 长串、GitHub token 前缀替换为 `***`），不记录 Key、请求头值、Cookie 或正文。
  - 环境基线记录 UA、协议、语言、屏幕尺寸。
- `web/src/components/settings/DebugPanel.tsx`（新增）+ 样式：设置里打开后悬浮「诊断」入口，弹窗展示错误数、最近请求与脱敏诊断文本，支持复制 / 刷新 / 清空。
- `web/src/services/settings.ts`：新增 `debugPanel` 开关，按 KV 持久化（默认关闭）；设置页新增对应选择项。
- 壳层：`MainActivity.java` 仅在 `BuildConfig.DEBUG` 下 `WebView.setWebContentsDebuggingEnabled(true)`，release 不开；不接业务回调、不加原生桥。

### 3.4 测试

- `web/test/compat.test.ts`：`hasOwn` / `lastOf` / 三方法垫片幂等且不覆盖原生实现。
- `web/test/diagnostics.test.ts`：URL 脱敏、错误文本脱敏（含整段 Authorization/Cookie）、清空缓冲。
- `web/test/settingsIsolation.test.ts`：`debugPanel` 默认关闭、开启后持久化、重开仍在。
- 真实 Chromium 压测（不经 jsdom，产物编译到 `work/.tmp/`，不进正式 dist）：
  - `work/error-boundary-check.mjs`：根边界 / 消息边界抛错兜底断言、兄弟内容留存、复制诊断含 `react-boundary`/方法名且不含预埋假 Key、Authorization、Cookie、正文、查询串；
  - `work/compat-sim-check.mjs`：`addInitScript` 先删 `hasOwn`/`at`/`fromEntries`，加载真实 `dist` 后断言垫片补齐且行为正确、欢迎页无未捕获错误。
- 单测总数由 83 增至 **91**。

## 4. 沙箱门禁结果（2026-12-25 复跑，真实模型单独标注）

| 门禁 | 命令 | 结果 |
|---|---|---|
| 类型检查 | `pnpm type` | 退出码 0 |
| 代码检查 | `pnpm lint` | 0 warning / 0 error |
| 单测 | `pnpm test` | 91 例通过 / 0 失败 |
| 生产构建 | `pnpm build` | 退出码 0；`dist/` 284 文件（`du -sb` 5,150,441 字节含目录项；纯文件内容合计 4,589,289 字节） |
| 壳产物一致性 | `node work/verify-shell-web.mjs` | dist / assets 284 哈希一致，`VERIFY_OK`；NOTICE / 清单随包 |
| ErrorBoundary 压测 | `node work/error-boundary-check.mjs` | 真实 Chromium 全 PASS（根/消息边界文案、兄弟留存、脱敏复制） |
| 垫片模拟实跑 | `node work/compat-sim-check.mjs` | 真实 Chromium 全 PASS（三方法垫片补齐、欢迎页 pageerror=0） |
| P0 真实探针 | `node work/p0-real-turn.mjs` | `OUTCOME=done`，API 200 / `text/event-stream`，6,089 字节 / 96 事件帧，`JS_ERRORS=[]` |
| L2 冒烟 | `node work/smoke.mjs` | 6 视图全 PASS，pageerror 0 / consoleError 0 / 无横向溢出（chat-thread 104 字） |
| L4 窄屏截图 | `node work/shots.mjs` | 清空旧图重出 4 张 780×1688 PNG，无溢出，pageerror 0 / consoleError 0 |

## 5. 复现与压测说明（诚实边界）

- **已在真实 Chromium 验证**：错误边界兜底（根/消息两级）、兄弟内容留存、诊断脱敏复制；三方法垫片在删除原生实现后的补齐与行为。压测脚本 `work/error-boundary-check.mjs`、`work/compat-sim-check.mjs` 可复跑，临时产物落 `work/.tmp/` 并在结束清理。
- **仍未覆盖（沙箱不能替代真机）**：
  - `node_modules` vendor chunk 的现代语法整体降级（TD-020）；本脚本只验证应用源码用到的运行时方法垫片，不模拟旧内核的语法解析；
  - 老内核下异步 chunk 的 `import()` 求值、`file://` origin 存储、后台冻结续流、录音与播放；
  - 真机 WebView 内核版本与首屏 `SyntaxError` 排查。
- 真机首次回传：若复现白屏，先在设置打开诊断面板观察兜底文案与复制内容；`chrome://inspect` 抓 console 堆栈回填 H1–H4。

## 6. 待真机复核清单（随 `docs/device-test-plan.md` 执行）

1. 冷启动首屏无白屏；设置 → 通用 → 打开「调试诊断面板」，悬浮「诊断」入口可见。
2. 发送一轮对话：不再整树白屏；若某条消息渲染出错，消息区显示「消息渲染出错」兜底，全局会话其余内容仍可用。
3. 复现白屏时：打开诊断面板 → 复制诊断文本回传；文本应含 UA、协议、错误类型、消息、请求 origin+pathname，不含 Key / Authorization / Cookie / 正文 / 查询串。
4. 用 `chrome://inspect` 抓 console：记录具体报错方法名 / 缺失属性 / chunk 文件名，回填 H1–H4 中哪一条成立。
5. 复核 `file://` 下异步 chunk 加载、IndexedDB / localStorage 读写留存、录音与播放、后台冻结续流（TD-003/004/004a/012）。

## 7. 出包

- 旧 v4 包归档 `work/archive/chat-app-debug-v4-0.2.2.apk`（2,179,959 字节，sha256 `36835a0116fc82e13d476817be9d9fcd9459d654e4f704730557049435c44c2b`）。
- 本轮 debug APK：`deliver/chat-app-debug.apk`（v5 / 0.2.3，2,378,960 字节，sha256 `89ff87a82005eb19e08819b94a00935c87fc8d2aa1e7d8053fd6e0f96cc02fe7`）；权限仅 INTERNET / ACCESS_NETWORK_STATE，debug 包开 WebView 调试。
- 覆盖安装保留现有数据；**回传验收前不要卸载**，避免本地会话与草稿丢失。

## 8. 真机闭环与后续权限修复（2026-12-25）

- CDP 捕获 `TypeError: Object.hasOwn is not a function`，异常时网络请求尚未发出；H1 由此实锤，H2–H4 不是本次故障根因。
- 只注入 `Object.hasOwn` 垫片后，同一真机 POST 200、助手消息正常渲染、无新增异常。v0.2.3 固化三项垫片后，用户确认真实 DeepSeek 对话恢复。
- v0.2.4 补齐 SAF 文件选择与 WebView 音频授权。图片上传由用户确认真机可用。
- 麦克风在系统 `RECORD_AUDIO` 已授权后仍报 `NotReadableError`；logcat 明确要求 `MODIFY_AUDIO_SETTINGS and RECORD_AUDIO`。补充 `MODIFY_AUDIO_SETTINGS` 后探针成功，用户随后确认真实 ASR 可用。
- 上述 v0.2.4 功能验证使用独立 `.probe` 包；发布 `.debug` 包仍需单独核验版本、权限、资产与哈希。后台续流、TTS、OpenAI 真机线和完整存储重启矩阵不在本次闭环范围内。
