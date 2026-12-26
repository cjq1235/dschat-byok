# P1 独立复核报告（chat-app）

- 复核对象根：`/home/user/Doubao/chats/729305557991426/chat-app/`
- 复核角色：独立审核 agent，只审不改；未修改 `web/` 产品源码，未改动方案文档结论。
- 复核日期：2026-12-24
- 复核方式：不信任实现自述，门禁在沙箱独立重跑（type/build/test/lint）、复跑真实模型探针、泄漏扫描、dist 与基线清单比对、源码分层与依赖方向核对。
- 对照前序：P0 报告 `docs/review/p0-review.md`。

---

## 1. 总体结论

**APPROVE（可进入 P2）。**

一句话理由：P1 门禁（type/build/test/lint）在沙箱全部独立复跑通过，42 例纯函数单测真实有效，分层收口与错误下沉落地、组件层 api 直连已清零，真机边界与凭据保密未被突破；残余耦合与债登记缺口均为 P2 级，不阻塞进入 P2。

---

## 2. 按复核要点逐条判定

### 要点 1 — 门禁真实性：**PASS**

**独立重跑结果（本轮沙箱）**

| 门禁 | 命令 | 复核结果 | 自述 | 判定 |
|---|---|---|---|---|
| 类型检查 | `pnpm type`（`tsc -p tsconfig.json`） | 退出码 0，无类型报错（`TYPE_EXIT=0`） | 退出 0 | 一致 |
| 生产构建 | `pnpm build` | `Rspack compiled successfully in 9.51 s`，`BUILD_EXIT=0` | 成功，10.62s | 一致（秒数为波动） |
| 纯函数单测 | `pnpm test`（node:test + tsx） | `# tests 42 / # pass 42 / # fail 0`，`TEST_EXIT=0` | 42 例全过 | 一致 |
| 代码检查 | `pnpm lint`（oxlint） | `Found 0 warnings and 0 errors`，137 文件，`LINT_EXIT=0` | 0/0 | 一致 |
| 真实模型探针 | `node work/p0-real-turn.mjs` | `OUTCOME=done`、`CHARS 89`、`NOTICE (none)`、`JS_ERRORS []`、`PROBE_EXIT=0` | done / 86 字 | 一致（字数波动） |

**探针结构化证据（本轮采集）**

- API 响应：`status 200`、`contentType text/event-stream`（`API_RESPONSES` 唯一条目，url 已脱敏为 `https://api.deepseek.com`）。
- 页面内 fetch 包一层统计：`PROBE_BYTES 7022`、`PROBE_EVENTS 112`。
- 自述记载 `6789 字节 / 108 事件帧`；本轮 `7022 / 112`，属模型回流与帧计数正常波动，量级一致。字节/事件数不作为硬比对项，状态码 200 与 `text/event-stream` 已被独立证实。
- 单测用例分布与自述一致：branches 5、errors 6、historySchema 3、parseEvent 5、reply 10、sse 6、storage 3、utils 4（合计 42）。
- dist 复核：重跑前后均 **153 文件、4.6M**，清单与字节数 diff 为空；`index.html` 引用 `static/js/main.09bc6b37.js`、`static/css/main.f66e55d9.css` 均存在（OK ×2）。
- 未发现把失败 / 未跑通项标成完成；无 `test.skip / it.skip / test.only`（`NO_SKIP_ONLY`）。

**依据摘录**

- 测试断言密度：branches 14、errors 26、historySchema 10、parseEvent 17、reply 32、sse 11、storage 13、utils 19 处 `assert.*`，非空壳。

### 要点 2 — 架构合规（ADR-004）：**PASS（带观察项）**

**新增存储抽象与适配层（核对为纯函数/端口方向正确）**

- `services/storage/ports.ts`：仅 `KvPort` / `SessionPort` 接口类型与 `StoredFile` 类型，无运行时副作用 ✅。
- `services/storage/memory.ts`：内存 Map 夹具，不访问 localStorage / IndexedDB / DOM，供 Node 单测复用 ✅。
- `services/storage/localKv.ts`：localStorage 读写收口在适配层，带 `typeof globalThis` 防护 ✅。
- `services/storage/indexedDbSession.ts`：把 `db.ts` 的 idb 读写收拢成 `SessionPort`，是浏览器适配实现 ✅。
- `services/adapters/persistence.ts`：`visibilitychange` / `pagehide` 绑定与摘除只在此注册；领域 store 只提供 `onFlush` 回调，不再 `addEventListener` ✅。

**单向依赖与循环解除**

- `services/api/errors.ts`：`ApiError` / `ApiErrorKind` / `classifyStatus` / `classifyApiError` / `isRetryableApiError` / `getFileErrorCode` / `extractFileIds` / `getUploadErrorInfo` 全部纯函数，仅依赖 i18n 翻译查表；不 import `./client.js`（`errors does NOT import client`）✅。
- `services/api/client.ts:2` 改为 `import { ApiError } from './errors.js'`；方向为 client → errors，errors 不反向回 client，原循环解除 ✅。
- 组件层直连协议层：`grep` 命中为 **0**（components → `services/api` 清零）✅。
- 展示层改经领域/适配编排：
  - `components/settings/useApiKeyForm.ts:2` → `services/settings/apiKey.ts`（`verifyAndSaveApiKey` / `classifyApiKeyError` / `ApiError`）。
  - `components/chatInput/useVoiceInput.ts:3` → `services/speech/asr.ts`（`transcribeSpeech`）。
- `services/settings/apiKey.ts`：先调协议校验，通过后经 `setApiKey` 写端口；`services/speech/asr.ts`：ASR 协议封装留 `api/speech.ts`，展示层经适配编排调用 ✅。
- `services/settings.ts`：`createSettingsStore(kv: KvPort)` 注入端口，默认 `localKv`；测试可换内存 KvPort，不再直读 localStorage ✅。
- `services/chat/backup.ts:2` 与 `store.ts` 会话/附件读写改经 `sessionPort`（`initChat` / `ensureSessionLoaded` / `renameSession` / `loadStoredFile` 等）✅。
- 未引入不可在沙箱测试的原生栈：`grep` `addJavascriptInterface / AndroidBridge / window.Android / nativeBridge / startForeground` 无命中（`NO_NATIVE_STACK`）；`shell-android/`、`deliver/` 仍为空。

**观察项（P2 收敛，不构成 FAIL）**

- `services/chat/store.ts:1044` 流式回流 flush 节流处仍直接读 `document.visibilityState`（领域编排残留的 DOM 读取），未抽到端口或适配层。
- `services/speech/readAloud.ts:4,101` TTS 编排仍直连 `api/speech.ts` 的 `synthesize`，与 ASR 已抽 `speech/asr.ts` 不对称；架构文档 §2.4 将其归为适配层，但它同时承担协议调用。
- `store.ts:16` 仍 `import * as db from './db.js'`，用于 `db.StoredFile` 类型与 `db.reportStorageError`；会话数据读写已走端口，残余为类型与错误上报引用。

### 要点 3 — 重构安全性：**PASS**

- 基线源码零遗漏：原始 chat-demo 基线 `src` 159 个文件，与当前比对 `comm -23` 为空（无缺失）；当前 `src` 166 文件，新增恰为 7 个模块（`storage/`×4、`adapters/persistence.ts`、`settings/apiKey.ts`、`speech/asr.ts`），无多余删除。
- 被改动的交互链路经探针真实回流验证：一轮真实对话 done、89 字、200、`text/event-stream`、无 JS 异常（要点 1）。
- 类型检查 0 错、oxlint 0 warning/0 error、生产构建成功、dist 无 `.map` sourcemap（production `devtool: false`）。
- 未发现被改坏的产品交互；`useFileView.ts` 经 `store.loadStoredFile`（端口）取附件原件，未直连 idb。
- 残余直连 db 模块（自述已承认）：`services/attachments.ts:8`、`services/chat/history/importArchive.ts:1,116,126,132,254`、`services/chat/history/exportArchive.ts:1,27`；行为未变，仍走 db 适配，属下一轮收口范围。

### 要点 4 — 证据分层与保密：**PASS**

- 真机边界未夸大：`docs/progress.md`（P1 条目"未闭环 / 待真机"段）、`docs/tech-debt.md` TD-004 / TD-004a / TD-003 明确 Android WebView 差异、后台冻结续流、`file://` 与自定义 origin 均为沙箱不可替代、待真机点验；未宣称真机通过。
- 凭据扫描：源码 / docs / work / 配置（排除 dist、node_modules）收紧扫描（`sk-` 长串、`apiKey=` 长串赋值、`ANTHROPIC_AUTH_TOKEN=` 赋值）→ `NO_REAL_SECRET`。
- dist 扫描：`/home/user`、`.claude`、`settings.json`、会话 ID、探针文件名 → `DIST_NO_LEAK`；源码 `console.*` 无 Key/token/auth/header/body 日志（`NO_KEY_LOGGING`）。
- 探针与证据边界：`work/` 仅 `p0-real-turn.mjs`；探针、截图、日志不进 dist；`dist` 不含 `test/`、`node:test`、`assert/strict`（`dist_NO_TEST_LEAK`）。
- 探针 Key 仍在运行时从 `~/.claude/settings.json`（可由 `SETTINGS_JSON` 覆盖）读取，脚本内空值即退出 2；本轮未读取、打印、复述任何 Key 值。

### 要点 5 — 待拍板与债登记：**PASS（带观察项）**

- 5 项待拍板保持未决、未被擅自定稿：`docs/decisions.md` 文末汇总 1–5 项未变；ADR-001 加注"当前按路线 A 落位仅为沙箱内临时验证路径，正式 A/B 取舍仍待用户确认"，勾选框仍为未勾（`[ ]`）。
- 源码未新增 OpenAI 兼容端点、账号、云同步、推送、计费等后端能力（`grep` 无命中）。
- 已补登债项：TD-001（纯函数单测部分闭环，组件层无 jsdom 仍不测）、TD-004a（后台冻结 / 后台 SSE 续流）、TD-009（第三方 LICENSE 未聚合进 dist）、TD-010（MODEL/SYSTEM_PROMPT/SAFETY_CHECK 硬编码待评估）。
- **观察项（债登记缺口）**：`attachments.ts` / `importArchive.ts` / `exportArchive.ts` 残余直连 `db.ts` 仅在 `docs/progress.md:48` 未闭环段列出，`docs/tech-debt.md` 未单列编号条目（TD 表无对应项），建议补登以便后续收敛可追踪。

### 要点 6 — 文档回填一致性：**PASS（带观察项）**

- `AGENTS.md:11`、`README.md:5` 状态已由"方案待审核/未落位"回填为"P0 沙箱闭环已复核"，真机/后台/origin 待验措辞在位；命令补齐 `pnpm dev/type/build/test/lint/format`。
- `docs/plan.md` P0 四条回填 ✅/⚠️；P1 单测项标 ✅（42 例）；真机点验标 ⚠️。
- `docs/architecture.md` §2 补全 attachments/settings/location/locationData/uploadExts/markdown/speech 归属，新增 §2.4 适配层小节；§4 持久化标注经 KvPort / SessionPort 适配。
- **观察项**：
  - `docs/plan.md:15` "错误现场结构化"仍标 ⬜，但探针已采集 HTTP 状态码 / Content-Type / 字节数 / 事件帧数（`work/p0-real-turn.mjs`），勾选与进度存在轻微错位，建议回填对齐。
  - `AGENTS.md` / `README.md` 单测命令写 `node --import <tsx-loader> --test test/`，与 `package.json` 的 `test` 脚本（`--test test/*.test.ts`，tsx 路径取环境变量 `TSX_LOADER`）措辞略有出入；门禁可跑通，属文档措辞问题。

---

## 3. 返工 / 缺口清单（按严重度排序）

> 结论为 APPROVE，以下不阻塞进入 P2；P2 排期时优先处理 P2-1，其余择机补齐。当前无 P0/P1 级必须返工项。

### P2-1 存储收口残余未统一走 SessionPort
- **问题**：附件编排与历史导入/导出仍直接委托 `chat/db.ts`，未对齐本轮新建的 SessionPort 抽象。
- **位置**：
  - `web/src/services/attachments.ts:8`（`import { loadFile } from './chat/db.js'`）。
  - `web/src/services/chat/history/importArchive.ts:1,116,126,132,254`（`db.*` 暂存读写）。
  - `web/src/services/chat/history/exportArchive.ts:1,27`（`db.loadFile` 取原件）。
- **依据**：`grep` 直连 `db.ts` 的模块仅上述 4 个（含 `store.ts`、适配层 `indexedDbSession.ts`）；本轮 `backup.ts`、`store.ts` 数据读写已走 `sessionPort`，上述三处未跟上。
- **建议动作**：将这三处的 idb/文件读写改经 SessionPort 端口，保留 `db.ts` 仅作为浏览器适配实现；并在 `tech-debt.md` 补登该残余条目。

### P2-2 领域编排残留 DOM 读取与 TTS 编排不对称
- **问题**：`store.ts` 残留读 `document.visibilityState`；TTS 朗读仍直连协议层，未像 ASR 那样抽适配编排。
- **位置**：
  - `web/src/services/chat/store.ts:1044`（`document.visibilityState === 'hidden'` 控制 flush 节流）。
  - `web/src/services/speech/readAloud.ts:4,101`（直连 `api/speech.ts` `synthesize`）。
- **依据**：ADR-004 要求"协议与领域规则不碰 DOM、不直接发网络；副作用收口到协议层与壳"；现状两处为基线残留。
- **建议动作**：将 visibility 状态判断经端口/适配回调注入；为 TTS 补 `speech/tts.ts` 适配编排，使 ASR/TTS 结构对称。

### P2-3 债登记与 plan 勾选对齐
- **问题**：存储残余未进 tech-debt 编号表；plan"错误现场结构化"勾选滞后于探针已落地的采集能力。
- **位置**：`docs/tech-debt.md`（补残余条目）；`docs/plan.md:15`。
- **建议动作**：tech-debt 新增一条"存储收口残余（attachments/archive 直连 db）"；plan 第 15 项按探针已采集范围回填（状态码/Content-Type/字节/事件数已具备，响应片段留待后续）。

### P2-4 既有登记项保持（不返工，跟踪闭环）
- TD-009 第三方 LICENSE 聚合进 `dist/licenses/` 或 NOTICE；TD-010 模型/系统提示/审核等级可配置化评估；TD-002 图搜图片展示取舍；TD-003/004/004a 真机与 origin 待点验。
- **位置**：`docs/tech-debt.md` TD-002、TD-003、TD-004、TD-004a、TD-009、TD-010。

---

## 4. 待用户拍板项登记核对表

| # | 待拍板项 | 是否已登记 | 登记位置 | 是否被擅自定稿 |
|---|---|---|---|---|
| 1 | 技术路线：A 复用 chat-demo / B 原生重写（推荐 A） | ✅ 已登记 | `docs/decisions.md` ADR-001、文末汇总第 1 项；TD-006 | 否。ADR-001 注明 A 仅沙箱临时验证，勾选框未勾 |
| 2 | 目标平台：仅 Android APK，还是同时要 Web / 桌面版 | ✅ 已登记 | `docs/decisions.md` 汇总第 2 项 | 否。`shell-android/`、`deliver/` 为空，未越界实现 |
| 3 | 产品名与安卓包名 | ✅ 已登记 | `docs/decisions.md` 汇总第 3 项 | 否。源码/配置未写死包名 |
| 4 | 协议通道：仅 DeepSeek Anthropic 兼容线，或另加 OpenAI 兼容线 | ✅ 已登记 | `docs/decisions.md` 汇总第 4 项 | 否。源码仅 Anthropic 兼容线，`grep openai` 无命中 |
| 5 | 功能取舍：语音 ASR/TTS、附件上传、历史 ZIP 是否保留 | ✅ 已登记 | `docs/decisions.md` 汇总第 5 项；`docs/plan.md` 功能取舍段 | 否。基线默认保留，未在文档定稿取舍 |

补充：未发现账号体系、云同步、推送、计费、服务端留存等后端能力进入源码；与 ADR-002、AGENTS.md §6 边界一致。

---

## 5. 可保留的观察项

1. 单测运行依赖 tsx 加载器全局路径（`package.json` `test` 脚本 `TSX_LOADER` 可覆盖）；换机复跑前确认 tsx 可用，或后续将纯函数规则改造为不依赖 TS 加载器的 `.mjs`。
2. `storage/memory.ts` 内存夹具行为对齐浏览器适配；后续可补"同一端口接口在 memory 与 indexedDb 适配下的契约一致性"用例。
3. 探针字节/事件帧计数基于页面内 fetch 包一层与 `response.clone()`；流式被页面消费时 response 路径的 clone 读取会失败（脚本已 try/catch 兜底），字节/事件数以页面内统计为准，属已知实现限制。
4. `web/src/services/chat/history/**` 含 ZIP 读写与归档 schema，是后续历史导入导出单测与错误归因的高价值落点。
5. 本轮复核未改动任何产品源码与方案文档结论；除本报告外未产出其他文件。
