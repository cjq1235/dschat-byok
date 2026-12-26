# P1 收尾独立复核报告（chat-app）

- 复核对象根：`/home/user/Doubao/chats/729305557991426/chat-app/`
- 复核角色：独立审核 agent，只审不改；未修改 `web/` 产品源码，未改动方案文档结论。
- 复核日期：2026-12-24
- 复核方式：门禁在沙箱独立重跑（type/lint/build/test）、复跑真实模型探针、泄漏扫描与 dist 甄别、源码依赖方向与收口点 grep 核实、基线文件清单比对。
- 对照前序：`docs/review/p0-review.md`、`docs/review/p1-review.md`。

---

## 1. 总体结论

**APPROVE（可进入 P2 壳骨架）。**

一句话理由：上轮 P1 复核遗留的三处残余耦合（db 直连、可见性 DOM 读取、TTS 直连协议层）本轮均已收口并经 grep 独立证实，门禁与探针在沙箱复跑全过、42 例单测未删改，无真机夸大与凭据泄漏；剩余为已登记的低优跟踪项，不阻塞进入 P2。

---

## 2. 按复核要点逐条判定

### 要点 1 — 门禁真实性：**PASS**

**独立重跑结果（本轮沙箱）**

| 门禁 | 命令 | 复核结果 | 自述 | 判定 |
|---|---|---|---|---|
| 类型检查 | `pnpm type`（`tsc -p tsconfig.json`） | 退出码 0，无类型报错（`TYPE_EXIT=0`） | 退出 0 | 一致 |
| 代码检查 | `pnpm lint`（oxlint） | `Found 0 warnings and 0 errors`，139 文件，`LINT_EXIT=0` | 0/0，139 文件 | 一致 |
| 纯函数单测 | `pnpm test`（node:test + tsx） | `# tests 42 / # pass 42 / # fail 0`，`TEST_EXIT=0` | 42 例全过、未增删 | 一致 |
| 生产构建 | `pnpm build` | `Rspack compiled successfully in 9.28 s`，`BUILD_EXIT=0` | 成功，9.59s | 一致（秒数波动） |
| 真实对话探针 | `node work/p0-real-turn.mjs` | `OUTCOME=done`、`CHARS 72`、`NOTICE (none)`、`JS_ERRORS []`、`PROBE_EXIT=0` | done / 87 字 | 一致（字数波动） |

**探针结构化证据（本轮采集）**

- API 响应：`status 200`、`contentType text/event-stream`（url 已脱敏为 `https://api.deepseek.com`）。
- 页面内 fetch 包一层统计：`PROBE_BYTES 5855`、`PROBE_EVENTS 92`。
- 自述记载 `6790 字节 / 108 帧`；本轮 `5855 / 92`，属模型回流与帧计数正常波动，量级一致；状态码 200 与 `text/event-stream` 已独立证实。
- dist 复核：重跑前后均 **153 文件、4.6M**，清单与字节数 diff 为空；`index.html` 引用 `static/js/main.f4c09154.js`、`static/css/main.f66e55d9.css` 均存在（OK ×2）；无 `.map` sourcemap（`map=0`）。
- 单测未被悄悄删改：8 个测试文件仍为 branches / errors / historySchema / parseEvent / reply / sse / storage / utils；无 `test.skip / it.skip / test.only`；42 例分布与上轮持平。
- 未发现把失败 / 未跑通项标成完成。

### 要点 2 — 耦合是否真收口：**PASS**

**db.ts 直连收口（核实）**

- `grep` 全 src 直接 import `db.ts` 的模块：仅 `services/storage/indexedDbSession.ts`（端口适配实现，应然）✅。
- `services/chat/store.ts:16` 改为 `import { indexedDbSessionPort as sessionPort, reportStorageError } from '../storage/indexedDbSession.js'`；`store.ts` 内已无 `db.*` 引用（`store_NO_db`）✅。
- `services/attachments.ts:8` 经 `sessionPort.loadFile` 取附件原件；`services/chat/history/importArchive.ts:1,117,133,255`、`exportArchive.ts:1,27` 均经 `sessionPort` 暂存/读取 ✅。
- `StoredFile` 类型收归 `storage/ports.ts`，db.ts 复用端口类型，消除重复定义。

**可见性 DOM 读取收口（核实）**

- 新增 `services/adapters/visibility.ts`：`VisibilityPort` 接口 + `browserVisibility.isHidden()`，无 document 环境默认不隐藏；薄封装、无业务逻辑 ✅。
- `services/chat/store.ts:18` import `browserVisibility`，`1045` 行 `browserVisibility.isHidden()`；store 不再直读 `document.visibilityState` ✅。
- 剩余 `document.visibilityState` / `addEventListener` 命中仅在：`adapters/persistence.ts`（持久化事件适配层，应然）、`adapters/visibility.ts`（新端口实现，应然）、`components/sider/Sider.tsx:38,43,47`（组件自身可见性交互，展示层允许持有自身 DOM，见 architecture §2.1）✅。

**TTS 编排对称收口（核实）**

- 新增 `services/speech/tts.ts`：`synthesizeSpeech` 透传协议层 `synthesize`，复用 `TTS_SAMPLE_RATE`；薄编排、无业务逻辑 ✅。
- `services/speech/readAloud.ts:4,101` 改经 `tts.ts` 的 `synthesizeSpeech`，不再直连 `api/speech.ts`；与 ASR `speech/asr.ts` 结构对称 ✅。
- `readAloud.ts:3` 仍引入 `api/errors.ts` 的 `ApiError/classifyApiError`（错误类型透传，与 `settings/apiKey.ts` 同模式，非协议调用）。

**单向依赖与原生栈**

- 组件层直连 `services/api`：0 命中 ✅；`services/api` 反向 import 领域/组件：0 命中 ✅。
- 未引入不可测原生栈：`addJavascriptInterface / AndroidBridge / window.Android / nativeBridge / startForeground` 无命中；`shell-android/`、`deliver/` 仍为空。
- `attachments.ts:5,139` 上传仍经 `api/client.uploadFile`（编排层 → 协议层，方向正确）。

### 要点 3 — 泄漏扫描重点：**PASS**

- 源码 / docs / work / 配置收紧扫描（`sk-` 长串、`apiKey=` 长串赋值、`ANTHROPIC_AUTH_TOKEN=` 赋值）：`NO_REAL_SECRET`。
- dist 内 `sk-` 命中逐一甄别，均非真实 API Key：
  - `sk-ac14ac`：实为 CSS Modules 局部哈希类名 `drawerMask-ac14ac`（`localIdentName=[local]-[hash:6]`），正则在分隔处误切；上下文 `drawerMask-ac14ac{...}`。
  - `sk-checkbox / sk-list / sk-line / sk-type`：分别来自 `task-checkbox / task-list / task-line / task-type` 等类名被正则切出尾部。
  - 真实密钥为 `sk-` 后长 base64 形态；上述命中后缀最长 6 字符或为单词，不构成密钥。
- dist 扫描 `/home/user`、`.claude`、`settings.json`、会话 ID、探针文件名：`DIST_NO_LEAK`。
- 源码 `console.*` 无 Key/token/auth/header/body 日志（`NO_KEY_LOGGING`）。
- 区分说明：`/home/user`、`.claude`、`settings.json` 字样仅出现在评审文档与 progress 流水的扫描描述中（非产物），不计为泄漏；探针 Key 仍在运行时从 settings.json 读取，本轮未读取、打印、复述任何 Key 值。

### 要点 4 — 债登记与拍板：**PASS（带观察项）**

**债登记核对**

| 债项 | 状态 | 位置 |
|---|---|---|
| TD-011 rAF 调度未抽 SchedulerPort | ✅ 已登记（低，待评估） | `tech-debt.md:18` |
| TD-012 AudioContext 保留副作用层 | ✅ 已登记（低，已知边界） | `tech-debt.md:19` |
| TD-009 第三方 LICENSE 未聚合进 dist | ✅ 已登记（待办） | `tech-debt.md` |
| TD-010 模型/提示词/审核等级硬编码 | ✅ 已登记（待评估） | `tech-debt.md` |
| TD-002 图搜图片不展示 | ✅ 已登记（待办） | `tech-debt.md` |
| TD-003 file:///WebView origin | ✅ 已登记（待验证） | `tech-debt.md` |
| TD-004 / TD-004a 真机差异 / 后台冻结续流 | ✅ 已登记（待验证） | `tech-debt.md` |

- 5 项待拍板保持未决：`decisions.md:28,29` 勾选框仍为 `[ ]`；文末汇总第 1–5 项未变；源码未新增 OpenAI 端点、账号、云同步、推送、计费（`grep` 无命中）。
- 功能清单接线抽查：会话/分支（`store.ts`、`sider/`、`SessionView`、`BranchSwitcher.tsx`）、搜索（`SearchPanel.tsx`、`SourceCard.tsx`）、来源（`CitationLink.tsx`、citations 归一）、附件（`attachments.ts`、`MessageFile.tsx`）、ASR/TTS（`recorder.ts`+`asr.ts`；`readAloud.ts`+`tts.ts`）、Markdown/KaTeX/Mermaid（`components/markdown/`）、历史 ZIP（`backup.ts`、`history/zipReader.ts`、`zipWriter.ts`）相关文件均存在且被引用。

**观察项**

- `architecture.md` §2.4 适配层表尚未补登本轮新增的 `adapters/visibility.ts` 与 `speech/tts.ts`（现仅列 persistence/localKv/indexedDbSession/recorder/readAloud/asr），文档归类小幅滞后。

### 要点 5 — 重构安全：**PASS**

- 基线源码零遗漏：原始 chat-demo 基线 159 个 `src` 文件，`comm` 比对缺失为空；当前 `src` 共 168 文件，新增恰为 9 个模块（`storage/`×4、`adapters/persistence.ts`、`adapters/visibility.ts`、`settings/apiKey.ts`、`speech/asr.ts`、`speech/tts.ts`），无多余删除。
- type 0 错、lint 0/0、42 例单测通过、生产构建成功；探针主链路真实回流 done、200、`text/event-stream`、无 JS 异常。
- dist 153 文件稳定、无 sourcemap；未发现被误删仍被引用的资产。
- `readAloud.ts` / `recorder.ts` 的 AudioContext / ScriptProcessorNode 属 TD-012 明确保留在副作用层的浏览器能力，未做纯函数化，与登记一致。

---

## 3. 返工 / 缺口清单（按严重度排序）

> 结论为 APPROVE，当前无 P0/P1 必须返工项；以下为 P2 跟踪项，不阻塞进入壳骨架。

### P2-1 架构文档补登新模块归类
- **问题**：`architecture.md` §2.4 未列 `adapters/visibility.ts`、`speech/tts.ts`。
- **位置**：`docs/architecture.md` §2.4（约 63–68 行）。
- **依据**：本轮已新增该两模块并接入主链路，但分层表未同步。
- **建议动作**：在适配层表补登 visibility 端口（可见性读取）与 tts 编排（TTS 适配），与实际代码对齐。

### P2-2 已登记债项按计划跟踪（不返工）
- TD-011：`store.ts:1048` `requestAnimationFrame` 节流原语待评估抽 `SchedulerPort`（rAF/setTimeout 双实现）；当前浏览器行为不变。
- TD-009：第三方 LICENSE 聚合进 `dist/licenses/` 或 NOTICE，分发前补。
- TD-010：`MODEL/SYSTEM_PROMPT/SAFETY_CHECK` 可配置化评估，纳入前需定 ADR 与默认值策略。
- TD-002：图搜图片是否展示按用户取舍。
- TD-003 / TD-004 / TD-004a：真机 WebView 流/存储/录音/播放、后台冻结续流、origin/CORS 待装机点验。
- 探针尚未留存响应片段（错误现场结构化剩余项，`plan.md` 标 ⚠️）。

---

## 4. 待用户拍板项登记核对表

| # | 待拍板项 | 是否已登记 | 登记位置 | 是否被擅自定稿 |
|---|---|---|---|---|
| 1 | 技术路线：A 复用 chat-demo / B 原生重写（推荐 A） | ✅ 已登记 | `decisions.md:28`、文末汇总第 1 项；TD-006 | 否。勾选框未勾，A 仅沙箱临时验证 |
| 2 | 目标平台：仅 Android APK，还是同时要 Web / 桌面版 | ✅ 已登记 | `decisions.md` 汇总第 2 项 | 否。`shell-android/`、`deliver/` 为空 |
| 3 | 产品名与安卓包名 | ✅ 已登记 | `decisions.md` 汇总第 3 项 | 否。未写死包名 |
| 4 | 协议通道：仅 Anthropic 兼容线，或另加 OpenAI 兼容线 | ✅ 已登记 | `decisions.md` 汇总第 4 项 | 否。源码无 OpenAI 端点 |
| 5 | 功能取舍：语音 ASR/TTS、附件、历史 ZIP | ✅ 已登记 | `decisions.md` 汇总第 5 项；`plan.md` 功能取舍段 | 否。基线默认保留，未定稿 |

补充：未发现账号、云同步、推送、计费、服务端留存等后端能力进入源码。

---

## 5. 可保留的观察项

1. 探针字节/事件帧计数基于页面内 fetch 包一层与 `response.clone()`；流式被消费时 response 路径 clone 读取可能失败（脚本已 try/catch 兜底），字节/事件数以页面内统计为准，属已知实现限制。
2. `storage/memory.ts` 夹具可在后续补充与 indexedDb 适配的契约一致性用例，进一步固化端口语义。
3. 历史导入导出（`history/` ZIP/schema/归档互转）是下一轮错误归因与导入回滚单测的高价值落点。
4. 进入 P2 壳骨架时，注意 ADR-003 浏览器直连优先、不投入原生保活；壳内不承载业务逻辑，TD-004a 后台续流策略留待真机点验后再议。
5. 本轮复核未改动任何产品源码与方案文档结论；除本报告外未产出其他文件。
