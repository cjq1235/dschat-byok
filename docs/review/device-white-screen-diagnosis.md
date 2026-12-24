# 真机「发送消息即白屏」独立诊断报告（第十三轮并行诊断）

- 复核对象根：`/home/user/Doubao/chats/729305557991426/chat-app/`（环境 vm，只读诊断）
- 诊断日期：2026-12-25
- 现象基线：真机安装 GitHub 预发布 `com.selfdeep.chat.debug` v4 / versionName `0.2.2`（sha256 `36835a01…`）后，**发送消息页面白屏**；沙箱 P0 探针 200 done / `JS_ERRORS=[]`、L2 无头冒烟 PASS，未在沙箱捕获该问题。
- 边界纪律：本报告区分「沙箱证据」与「真机待验」；沙箱（现代 Chromium + http origin）结果不顶替 Android 真机结论。未读取 / 打印 / 复述任何 Key；诊断结论不回写产品源码，实现改动由实现 agent 并行落地，本报告不照抄其结论。
- 工作树状态提示：撰写时实现 agent 正在并行修复（`src/components/base/ErrorBoundary.tsx`、`src/services/compat.ts`、`src/services/diagnostics/collector.ts`、`src/components/settings/DebugPanel.tsx`、`main.tsx` 接线均为 2026-12-25 03:32 后新增）。**已装机的 v4/0.2.2 APK 与当前 `web/dist` 产物均不含这些兜底**；下述根因判定针对已发布状态，WIP 改动的有效性留待下一轮独立复核。

---

## 1. 总体结论

**最可能根因（按可能性排序）：H1 旧 WebView 缺失 ES2021+ 运行时方法，回复渲染 / 流式收尾阶段抛 `TypeError`，而已发布产物在 React 根与消息子树均无 ErrorBoundary，任一渲染异常导致整棵 React 树卸载成纯白屏。** 次因：回复路径组件对异常数据缺少顶层兜底（H2）；异步 chunk 在 file:// 下加载 / 求值失败未被业务兜底（H3）。语法解析失败（H4）与存储写失败（H5）可能性较低，但需真机 UA / 堆栈排除。

一句话理由：静态扫描确认产物保留了 `?.` / `??` / `??=` / `.at()` / `Object.hasOwn` / `Object.fromEntries` 等现代特性，构建基线写死 `chrome >= 105` 且未做任何产物降级；壳内又没有错误边界与任何错误回显链路，异常在真机上不可见、不可留存——这与「能进首页、发送后才白屏」的现象自洽。

---

## 2. 疑似根因排序（证据 + 可信度 + 真机验证方法）

### H1 — 旧 WebView 缺失运行时方法，回复路径调用抛错，无边界兜底整树卸载（可信度：中-高）

**证据（沙箱静态核验）**
- 构建基线：`web/rspack.config.ts:8` `targets = ['chrome >= 105', ...]`；`output.environment` 未配置；`target` 未设置；swc-loader 按同一 targets 转译（`rspack.config.ts:69`）。源码 ES2021+ 运行时方法不会被转译、也无运行时垫片（已发布产物）。
- 产物扫描（已发布 `dist/static/js/main.5f0c2bda.js`）：箭头函数 `=>` 1046、`let` 795、模板字符串 161、可选链 `?.` 155、空值合并 `??` 105、逻辑赋值 `??=` 3 / `||=` 5 / `&&=` 1、`async` 25；产物内运行时方法调用 `Object.hasOwn` 14 处、`Array.prototype.at` 11 处；源码口径 `Object.fromEntries` 7 处。
- 业务源码中这些方法全部落在发送 / 回复链路：
  - `Array.prototype.at(-1)`：`services/chat/store.ts:617`（appendBranch）、`store.ts:712/713`（分支切换）、`services/chat/view.ts:280/399`、`services/chat/reply.ts:251`、`components/messages/MessageList.tsx:22/63`、`components/messages/ReplyArea.tsx`、`services/chat/sessionGroups.ts:25`、`history/toArchive.ts:258`。
  - `Object.hasOwn`：`store.ts:107/112/153/173/387`，另有 `App.tsx`、`ChatInput.tsx`、`attachments.ts`、`backup.ts`、`highlight.ts`、`i18n/index.ts` 等。
  - `Object.fromEntries`：`store.ts:164/224/526/529/532/1129`（含流式结束 `finally` 块内 `:1129` 的 `streaming` 快照）+ `attachments.ts:165`。
- 已发布产物无应用级 ErrorBoundary：`main.tsx` 直接 `createRoot(...).render(<App />)`；全源码 `grep` 无 `componentDidCatch` / `getDerivedStateFromError` 应用层实现（产物中命中的 `getDerivedStateFromError` 仅为 React 18 内部代码）。任一组件渲染抛错即整树卸载，根节点留空 = 白屏。
- 壳层无错误回显：`shell-android/app/src/main/java/com/selfdeep/chat/MainActivity.java` 仅挂空 `WebChromeClient` / `WebViewClient`，未实现 `onConsoleMessage` / `onReceivedError`，未注册全局 `onerror` / `onunhandledrejection`，真机异常在页面上不可见。
- 沙箱旁证：在无头 Chromium 启动前剔除 `Object.hasOwn` / `Array.prototype.at` / `Object.fromEntries` / `structuredClone`，欢迎页仍正常渲染（临时探针，已删除），说明欢迎路径不依赖这些方法；首个失败点落在发送之后的回复链路——与真机「发送后白屏」现象一致。

**为什么会在发送后才触发**：欢迎页只渲染 `Welcome`，不经过 `MessageList` / `ReplyArea` / `buildReplyView` 与流式收尾快照；发送后这些组件挂载 / 状态更新才调用上述方法，旧内核缺方法即抛 `TypeError: ... is not a function`。

**真机验证方法**
1. 取真机 UA 与系统 WebView 版本（见 §4 清单）；若 WebView 内核 < Chrome 80（缺 `?.` / `??`）或 < Chrome 85（缺逻辑赋值），优先级上调；若在 Chrome 92–97 区间，则重点核对 `.at()` / `Object.fromEntries` / `Object.hasOwn`。
2. chrome://inspect（或壳内调试面板）复现发送，控制台堆栈应指向 `at` / `hasOwn` / `fromEntries` 调用帧；把堆栈（脱敏后）回传。

### H2 — 回复路径组件对异常数据缺少顶层兜底，单条消息渲染抛错拖垮全局（可信度：中）

**证据**
- `AssistantMessage.tsx` → `ReplyArea.tsx` → `Markdown.tsx` → `MarkdownAstRenderer.tsx` 链路直接读字段；`view.ts` 归并来源 / 步骤时虽有部分可选链，但 Markdown AST 解析（`toMdAst`）与 AST 渲染层没有顶层 try/catch。
- 已有内部兜底的环节：`MathFormula.tsx`（KaTeX 失败回退原文）、`MermaidDiagram.tsx`（`renderMermaid` 外层 try/catch，失败保留旧图或提示）、`CodeBlock.tsx`（语言包懒加载）；这些边界之外的抛错无人接管。
- 触发面：流式未完成片段、表格 / 列表 / 任务列表 / 公式 / 图搜来源卡片等任意一类返回异常结构，都可能在渲染帧抛出。

**真机验证方法**：用不同内容逐条试探（纯文本、代码块、公式、表格、流程图、带链接、联网搜索 / 图搜），记录哪一类内容触发白屏；inspect 堆栈定位到具体组件帧。

### H3 — 异步 chunk 在 file:// 下加载 / 求值失败，import promise 未兜底（可信度：中低）

**证据**
- 动态 import 遍布 `services/markdown/highlight.ts`（prism 各语言包）、`katex.ts`、`mermaid.ts`；chunk 按回复内容按需加载。
- 部分 vendor 异步 chunk 使用 `structuredClone`（Chrome 98+）：`async/3909`、`4138`、`4471`、`5172`、`8821`（4471 为图表布局类库）；旧内核求值这些 chunk 时可能抛 `ReferenceError: structuredClone is not defined`。
- 壳与业务层目前没有 chunk 加载失败监听 / 重试 / 降级文案；未捕获的 import rejection 进入 `unhandledrejection` 后渲染链路中断。
- 沙箱旁证：file:// 直解包目录加载欢迎页时，无头 Chromium 无失败请求（临时探针，已删除）；但异步 chunk 要到回复渲染时才请求，沙箱未触发，不能据此排除真机 file:// 下的 chunk 加载问题。

**真机验证方法**：inspect Network 面板看按需 chunk 是否 404 / 加载失败；控制台是否有 chunk-load / Failed to fetch / MIME 类错误；记录失败 chunk 文件名。

### H4 — 产物语法降级不足，旧内核解析主 bundle 即失败（可信度：低，与现象部分矛盾）

**证据**
- 主 bundle 保留 `??=` / `||=` / `&&=`（ES2021，Chrome 85+）、可选链 / 空值合并（ES2020，Chrome 80+）。
- 反证：若是解析期 `SyntaxError`，应用启动即白屏，不会等到发送；真机既然能进首页、能输入，主 bundle 大概率已被解析成功。仍需真机 UA 与首屏控制台确认。

**真机验证方法**：核对 UA 内 Chrome/WebView 版本号；启动阶段控制台是否有解析类 SyntaxError。

### H5 — file:// origin 下 IndexedDB / localStorage 写入失败，发送后状态更新抛错（可信度：低）

**证据**
- 会话经 idb 适配层 `storage/indexedDbSession.ts` 落盘；`initChat` 有 catch 落 `initError` 兜底界面，但发送 / 保存路径的业务 catch 覆盖不全。
- 壳 `MainActivity.java` 已开 `setAllowFileAccessFromFileURLs(true)` / `setAllowUniversalAccessFromFileURLs(true)`，file:// 存储放行配置方向正确。

**真机验证方法**：清应用数据 / 重装后是否复现；inspect 存储面板是否可读；堆栈是否落在 idb / 保存回调。

---

## 3. 被证伪的错误假设

| # | 假设 | 核验结果 | 证据 |
|---|---|---|---|
| F1 | 上游 chat-demo 配置已显式 `arrowFunction / const / destructuring: false` 做产物降级，本工程照抄即可 | **与本地上游副本不符**：`/home/user/Doubao/chats/38459519500197634/chat-demo/rspack.config.ts:8` 同为 `chrome >= 105`，`output` 段（:33-43）与本工程一样未设 `output.environment`，也未设 `target`。两条配置在降级轴上零差异，不能以上游为准。 | 两份 rspack.config.ts 逐段比对 |
| F2 | bundle 内正则 lookbehind `(?<=)` 导致旧内核解析失败白屏 | **证伪**：`async/4471` chunk 中 `RegExp("(?<=1)(?<!1)")` 包在 try/catch 能力探测里，探测失败返回布尔值，不致命；全产物 lookbehind 仅 1 处。 | `4471.b0874c8d.js` 上下文 `try{return!!RegExp("(?<=1)(?<!1)")}catch{return!1}` |
| F3 | Worker 或 `import.meta.url` 在 WebView 下不可用导致白屏 | **证伪**：`src/` 全量检索无 `new Worker`、无 `import.meta`；产物扫描亦无 Worker 注册。 | `grep -rn "new Worker\|import.meta" src/` |
| F4 | 沙箱 P0 探针 200 done / `JS_ERRORS=[]`、L2 PASS 即可排除真机问题 | **证伪**：探针跑现代 Chromium + http origin，既不模拟旧版 WebView 内核，也不模拟 file:// origin 与真机存储环境；沙箱绿不能顶替真机结论（对齐 AGENTS.md 证据分层约束）。 | `work/p0-real-turn.mjs`、`work/smoke.mjs` 运行环境 |

---

## 4. 最小真机信息回传清单（不能碰真机前，先按此取证）

请在目标设备上采集，脱敏后回传：

1. **环境基线**：设备型号、Android 版本；系统 WebView 版本（设置 → 应用 → Android System WebView / WebView 版本号）；UA 字符串（调试面板或 `navigator.userAgent`）；网络类型（Wi-Fi / 移动数据）。
2. **白屏时机**：启动即白 / 打开设置页白 / 点发送瞬间白 / 回流中途白 / 回答完成后白；首屏是否见过欢迎语与输入框。
3. **复现条件**：清应用数据 / 重装后是否复现；是否从旧会话恢复；发送消息是否带附件。
4. **触发内容**：纯文本 / 代码块 / 公式 / 表格 / 流程图 / 链接 / 联网搜索 / 图搜；使用的 Provider（Anthropic 兼容 / OpenAI 兼容）。
5. **控制台证据**：能否用 chrome://inspect 连接；复现时的 `pageerror` 消息与完整堆栈、`unhandledrejection`、Network 失败 chunk 文件名（URL 脱敏到 origin+pathname，不带查询串与 Key）。
6. **壳层状态**：白屏后退出重进是否恢复；消息是否实际已发出（API 侧是否收到请求）。

---

## 5. 沙箱可做的旁证（本轮已做 / 可继续做）

**本轮已完成（临时探针，验完已删，工程内无残留）**
- 产物静态特性扫描：主 bundle / 全部异步 chunk 的 `=>`、`const/let`、`class`、模板字符串、`?.`、`??`、逻辑赋值、`async`、lookbehind、`import.meta`、Worker、`structuredClone`、`hasOwn`、`.at`、`fromEntries` 计数与定位（见 §2）。
- file:// 与 http 双协议无头加载：现代 Chromium 下欢迎页无失败请求、无 pageerror；剔除 `hasOwn/at/fromEntries/structuredClone` 后欢迎页仍渲染，佐证首发失败点在发送后路径。

**下一轮可在沙箱继续**
- 在无头 Chromium 注入一条合成会话消息，走 `MessageList` / `ReplyArea` / `Markdown` 完整渲染帧；对比 http 与 file:// 下异步 chunk 请求与求值结果。
- 把 dist 各 bundle 送 esbuild / terser 按真机实测内核下限再降级，校验产物语法是否落在该下限之下。
- 人为在消息渲染路径抛错，验证 ErrorBoundary 是否兜底整树、兜底文案与复制内容是否不含 Key / 请求头 / 正文。

**沙箱不能做**：无 KVM / emulator，无法运行旧版 Android WebView；真机 file:// origin、后台冻结、语音与音频播放行为只能目标设备点验。

---

## 6. 给实现方的修复建议与验收判据

### 修复建议（按优先级）

1. **错误边界兜底（先止血，对应 H1/H2）**
   - 根边界包裹整个应用；消息列表 / 单条消息再加子树边界，单条消息渲染失败不拖垮全局；兜底可见提示 + 刷新重试 + 脱敏诊断复制。
   - 边界捕获的错误只记录类型、消息、堆栈、组件栈与请求 origin+pathname；不落请求头、Cookie、Authorization、查询串、响应正文、API Key（对齐 TD-015 脱敏纪律）。
2. **运行时兼容垫片 / 产物降级（对应 H1/H3/H4）**
   - 先取真机 UA 再定下限，避免过度降级；在该下限之上补齐业务源码用到的 `Object.hasOwn`、`Array.prototype.at`、`Object.fromEntries`（7 处），以及 vendor chunk 的 `structuredClone`（或改用等价实现）；缺失方法不覆盖原生实现、幂等安装。
   - 复核 swc `env.targets` 与 `output.environment`（`arrowFunction` / `const` / `destructuring` / `optionalChaining` / `nullish` 等按下限显式降级）；主 bundle 不得保留下限之上的语法。
3. **壳层可观测性（对应壳层不可见问题）**
   - 接入 `WebChromeClient.onConsoleMessage`、`WebViewClient.onReceivedError`，前端注册 `window.onerror` / `unhandledrejection` 采集；debug 包开启 `WebView.setWebContentsDebuggingEnabled`，保证可 chrome://inspect。
   - 异步 chunk 加载失败做兜底文案与一次重试；诊断信息可本地脱敏留存（与 TD-015 同一套口径）。
4. **先取证后动手**：若能先拿到真机堆栈 / UA，可直接定位是缺方法、渲染异常还是 chunk 失败；不要在无堆栈情况下同时改动渲染逻辑与垫片，增加回归面。

### 验收判据（下一轮独立复核逐条核对）

- **边界**：人为在消息渲染路径抛出异常时，边界捕获并显示兜底界面，整树不白；兜底文案 / 一键复制内容经扫描不含 Key、请求头、正文。
- **垫片**：按真机内核下限，在无头环境剔除对应方法后，欢迎页与一轮合成消息渲染不抛 `TypeError`；产物扫描无该下限之上未降级语法（`?.` / `??` / 逻辑赋值 / `at` / `hasOwn` / `fromEntries` / `structuredClone` 按清单核对）。
- **门禁**：`pnpm type` / `pnpm lint` / `pnpm test` / `pnpm build` / `verify-shell-web.mjs` 全部复跑通过；P0 默认线探针 done / 200 / `JS_ERRORS=[]`。
- **产物一致性**：APK 重出后解包 `assets/web` 与 `dist` 逐文件哈希一致；debug 包可 chrome://inspect；包内无密钥、`/home/user` 路径、`.claude` / `settings.json` 残留。
- **真机**：目标设备 F01–F03（发送、流式回流、历史会话恢复）通过；失败时可从界面或调试面板回传脱敏诊断。
