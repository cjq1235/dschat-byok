# P0 独立审核报告（chat-app）

- 审核对象根：`/home/user/Doubao/chats/729305557991426/chat-app/`
- 审核角色：独立审核 agent，只审不改；未修改 `web/` 产品源码，未改动方案文档结论。
- 审核日期：2026-12-24
- 复核方式：通读文档与源码、对照只读参考工程、重跑类型检查与生产构建、复跑真实模型探针、密钥/路径泄漏扫描、dist 与基线清单比对。

---

## 1. 总体结论

**APPROVE（可进入 P1）。**

一句话理由：P0 在沙箱内的基线落位、构建链、真实模型回流闭环均可独立复现，未把沙箱 Chromium 结论夸大为 Android 真机通过，产物与落盘文件零凭据泄漏；遗留问题均为 P1/P2 级的文档状态同步、轻度越层耦合收敛与证据颗粒度，不阻塞进入 P1。

---

## 2. 按 rubric 逐条判定

### Rubric 1 — 架构合规：**PASS（带观察项）**

**判定依据**

- 分层与文档声称基本自洽：`src/services/api/`（协议层）、`src/services/chat/`（领域层）、`src/components/` + `src/app/`（展示层）、`src/utils/`（纯函数）与 `docs/architecture.md` §2.1–2.3 对应。
- 单向依赖方向正确：
  - 协议层 `services/api/` 不反向 import 领域层/组件层：`grep` 计数为 0（`services/api` → `services/chat` = 0；`services/api` → `components` = 0）。
  - 领域层可调协议层：`services/chat/store.ts:4-6`、`services/chat/reply.ts:8`、`services/chat/describe.ts:2`、`services/chat/types.ts:2`、`services/chat/view.ts:9` 相对引用 `../api/*`，方向符合"展示 → 领域 → 协议"。
  - 展示层主要经领域层：`components` → `services/chat` 共 36 处。
- 纯规则已存在且不碰 DOM/网络，具备直接 Node 单测条件：
  - `services/chat/reply.ts`（`applyEvent` / `settleReply` / `canContinueReply` / `getContextRounds` / `toRequestMessages` / `getReplyText`）：全文通读，无 `document/window/localStorage/fetch/navigator`；grep 命中仅为类型字面量 `'document'` 与注释。
  - `services/chat/branches.ts`、`services/chat/history/format.ts`、`services/chat/history/schema.ts`、`services/api/parseEvent.ts`、`services/api/errors.ts`、`utils/format.ts`、`utils/id.ts`：grep 无真实 DOM/网络引用。
  - `services/chat/latestReminder.ts`：仅用 `Intl.DateTimeFormat` 与可注入的 `now = new Date()`，无 DOM 依赖。
- 无不可在沙箱测试的原生栈进入主路径：`shell-android/`、`deliver/` 目录为空（`find shell-android deliver -type f` = 0），主路径为纯静态 React/JS，未引入原生桥、保活服务。
- 对照参考工程：desktop `core/`（纯函数 + `node:test` 夹具）与 `app/` 分离；chat-app 的 `services/chat`（规则编排）+ `services/api`（副作用收口）+ `components`（展示）方向与之对齐，分层约定合理。

**观察项（P1 收敛，不构成 FAIL）**

- 展示层有 3 处直连协议层，绕过领域层：
  - `components/chatInput/useVoiceInput.ts:3` → `transcribe`（`api/speech`，ASR）。
  - `components/settings/useApiKeyForm.ts:2` → `verifyApiKey`、`ApiError`（`api/client`）。
  - `components/settings/useApiKeyForm.ts:3` → `classifyApiError`（`api/errors`）。
  - 这些调用未自行拼 URL / 解析 SSE，越层程度轻；P1 抽领域编排时收口。
- 基线领域编排与存储副作用耦合，尚未按 ADR-004 纯函数纪律剥离：
  - `services/chat/store.ts` 的 `bindChatPersistence()` 直接绑定 `document.visibilitychange`、`window.pagehide`，并在模块内持有 zustand 状态与持久化编排。
  - `services/settings.ts` 的 `read/write` 直读直写 `localStorage`（`KEYS` 表 + `read()`/`write()`）。
  - 与 ADR-004"协议与领域规则不碰 DOM、不直接发网络；副作用收口到协议层与壳"存在差距，但属基线现状，ADR-004 已明确列为 P1 抽取目标。
- `architecture.md` §2 分层表未归类 `services/attachments.ts`、`services/settings.ts`、`services/location.ts`、`services/locationData.ts`、`services/markdown/*`、`services/speech/*`、`services/uploadExts.ts`，文档覆盖不全。

### Rubric 2 — 证据真实可复现：**PASS（带观察项）**

**构建/类型检查复跑（本轮在沙箱内重跑）**

- 环境：`node v22.24.0`、`pnpm 11.7.0`，与 ADR-004 记载一致。
- `pnpm type`（`tsc -p tsconfig.json`）：退出码 0，无类型报错。
- `pnpm build`：`Rspack compiled successfully in 9.88 s`，`BUILD_EXIT=0`（progress 记载 10.19s，量级一致，属正常波动）。
- dist 复跑前后清单比对：

  | 项 | 重跑前 | 重跑后 |
  |---|---|---|
  | 文件数 | 153 | 153 |
  | 体积 | 4.6M | 4.6M |
  | 清单 + 字节数 | `/tmp/dist-before.txt` | `/tmp/dist-after.txt` |

  `diff` 为空（路径与字节数完全一致），`dist/index.html` 引用的 `static/js/main.bc4374d4.js`、`static/css/main.f66e55d9.css` 均真实存在（`OK` ×2）。
- 落位文件数：`web/` 排除 `node_modules/`、`dist/` 共 **170** 个文件，与 progress "170 文件落位"一致。

**真实模型探针复跑**

- 脚本：`work/p0-real-turn.mjs`（390×844，thinking/search 关闭，本地静态服务托管 dist）。
- 复跑输出：`OUTCOME: done`、`CHARS: 72`、`JS_ERRORS: []`、`PROBE_EXIT=0`。与 progress 记载"一轮真实模型回流、done、`pageerror`/console error 为空"一致（72 字 vs 记载 76 字，属模型回流正常波动）。
- 探针 Key 来源：脚本运行时读取 `~/.claude/settings.json` 的 `env.ANTHROPIC_AUTH_TOKEN`（`work/p0-real-turn.mjs:11`），未硬编码、未写入落盘产物；本轮未读取、打印、复述任何 Key 值。

**真机结论边界**

- `docs/progress.md`（2026-12-24 条目）明确："以上仅为沙箱 Chromium 内结论；Android WebView 的 fetch/流/录音/音频播放差异、后台冻结与续流仍待真机点验，未宣称通过。" 未发现把沙箱 Chromium 结论夸大为真机通过。
- `docs/tech-debt.md` TD-003、TD-004 分别登记 origin/CORS 未验证与真机差异待验证。

**凭据/敏感信息泄漏扫描**

- 源码、docs、work、配置文件收紧扫描（`sk-` 长形态、`apiKey=` 长串赋值、`ANTHROPIC_AUTH_TOKEN=` 赋值）：`NO_REAL_SECRET`，无真实密钥命中。
- `web/dist/` 扫描 `/home/user`、`.claude`、`settings.json`、会话 ID：`DIST_NO_ABS_PATH_LEAK`。
- 源码 `console.*` 中无 Key/token/auth/header/body 日志：`NO_KEY_LOGGING`；`services/chat/db.ts:271` 唯一 `console.error` 仅记动作名与错误对象（`[storage] ${action} failed`），不含凭据。
- `.gitignore` 已忽略 `node_modules/`、`dist/`、`.env`、`.env.*`、`*.log`、`tmp/`。

**观察项**

- 探针未采集 HTTP 状态码、响应字节、事件数、内容类型；progress 记载的"HTTP 200、逐字回流"在脚本层面只通过"无 notice、文本增长后稳定、无 error"间接体现，证据颗粒度弱于 plan P1"错误现场结构化"目标。
- 本轮未重跑 `pnpm install`（`node_modules` 已存在）；`pnpm-lock.yaml` 与基线逐字节一致（见 Rubric 3），构建/类型检查复跑通过，install 可复现性以锁文件一致间接佐证。

### Rubric 3 — 工程完整性：**PASS**

**基线源码落位**

- `src/` 共 159 个文件，与只读基线 `/home/user/Doubao/chats/38459519500197634/chat-demo/src` 逐文件 `comm` 比对：基线缺失于应用侧 = 空；应用侧多出基线 = 空。无遗漏、无多余。
- 根级配置与基线一致：`package.json`、`pnpm-lock.yaml`、`rspack.config.ts`、`tsconfig.json`、`.oxlintrc.json`、`.oxfmtrc.json` 与基线 `diff` 无差异；`package.json` 依赖版本与 ADR-004 记载吻合（react 18.3.1、typescript 7.0.2、rspack 2.0.2、zustand 4.4.7）。
- `.github/workflows/pages.yml` 已随基线落位；`LICENSE`（MIT, Copyright (c) 2026 DeepSeek）保留，并经 `CopyRspackPlugin` 复制进 `dist/LICENSE`。

**dist 与源码对应 / 资产引用**

- `dist/index.html` 由 `src/index.html` 经 HtmlRspackPlugin 生成，主 js/css 引用均存在（见 Rubric 2）。
- KaTeX 字体（woff/woff2/ttf）、async chunk、CSS 均落位；未发现被引用而缺失的资产。
- `deliver/`、`shell-android/` 为空符合阶段划分（plan P2 才出壳与 APK）。

**观察项**

- 第三方库（katex、mermaid、prismjs、fflate、idb 等）的许可证/NOTICE 未见在产物侧单独归集；ADR-001 待确认项"是否保留官方 MIT 头与第三方许可证声明"尚未在代码侧闭环（当前仅保留基线 LICENSE）。

### Rubric 4 — 风险与债登记：**PASS（带观察项）**

**已登记核对**

| 待登记风险项 | 登记位置 | 状态 |
|---|---|---|
| 基线缺自动化测试 | `docs/tech-debt.md:7` TD-001 | ✅ 已登记（中，P1 补纯函数单测） |
| 图搜结果不渲染图片 | `docs/tech-debt.md:8` TD-002 | ✅ 已登记（低，按取舍） |
| 加密字段不解 | `docs/tech-debt.md:13` TD-007 | ✅ 已登记（低，设计如此） |
| 真机 WebView 差异 | `docs/tech-debt.md:10` TD-004 | ✅ 已登记（中，待装机点验） |
| origin/CORS/本地存储 | `docs/tech-debt.md:9` TD-003 | ✅ 已登记（中，待验证） |
| 计费边界 | `docs/tech-debt.md:11` TD-005 | ✅ 已登记 |
| 技术栈不同源 | `docs/tech-debt.md:12` TD-006 | ✅ 已登记（待决策） |
| 离线边界 | `docs/tech-debt.md:14` TD-008 | ✅ 已登记 |

**观察项（缺口）**

- **后台冻结 / 后台续流未单列**：`tech-debt.md:10` TD-004 文本仅覆盖"fetch/ReadableStream/录音/播放差异"，未显式包含"后台冻结、后台 SSE 续流"；而 `progress.md` 2026-12-24 条目将"后台冻结与续流"列为待真机点验项。建议在 TD-004 补登该子项，避免后续漏验。
- plan.md P0/P1/P2/P3 勾选状态（`docs/plan.md:6-26`）仍全部为 ⬜，未随 progress 回填。

### Rubric 5 — 可测闭环纪律：**PASS**

**可在 Node 纯函数层闭环（✅ 沙箱可测）**

- 协议归一：`services/api/parseEvent.ts`（`readMessageEvent`/`readBlock`/`readDelta`）、`services/api/errors.ts`。
- 领域规则：`services/chat/reply.ts`、`services/chat/branches.ts`、`services/chat/history/format.ts`、`services/chat/history/schema.ts`、`services/chat/latestReminder.ts`。
- 工具纯函数：`utils/url.ts`（`isWebUrl`）、`utils/id.ts`、`utils/format.ts`。
- 该层与 desktop `test/core.test.mjs` 的 `node:test` + `node:assert/strict` + 夹具范式同源，P1 单测路径成立。

**必须留真机 / 沙箱不可闭环（❌ 不进主路径断言）**

- 原生壳容器、生命周期、返回键：`shell-android/` 未建，符合"不可测原生栈不进主路径"。
- WebView 内 fetch/ReadableStream/录音/音频播放/后台冻结续流：TD-003/TD-004 标注待真机。

**P1 单测环境缺口（已被预见）**

- 仓库当前无任何测试文件（`find src -name '*.test.*'` = 0），`package.json` 无 jsdom / vitest / jest / testing-library 依赖。ADR-004 可测边界矩阵已注明"本地无 jsdom，组件单测需补环境"；纯规则可先用 Node `node:test`，组件层测试环境为已知缺口，与 TD-001 一致。
- 副作用模块清单（需经接口/内存夹具隔离后再测）：`services/api/client.ts`（fetch）、`services/api/sse.ts`（流读取）、`services/chat/db.ts`（IndexedDB/idb）、`services/settings.ts`（localStorage）、`services/speech/recorder.ts`、`services/speech/readAloud.ts`、`utils/clipboard.ts`、`utils/resizeUploadImage.ts`、`services/chat/history/zipReader.ts`（FileReader/Blob）。

---

## 3. 返工 / 缺口清单（按严重度排序）

> 结论为 APPROVE，以下不阻塞进入 P1；P1 排期时优先处理 P1 级，P2 级择机补齐。

### P1-1 文档状态滞后于磁盘现状
- **问题**：入口文档仍写"方案待审核 / 尚未复制源码 / 未装依赖 / 未出包"，与已落位源码、已装依赖、已出 dist 的现状不符。
- **位置**：`AGENTS.md:11`；`README.md:5`、`README.md:15`；`docs/plan.md:6-9`（P0 四条仍 ⬜）。
- **依据**：`web/src` 159 文件、`web/dist` 153 文件/4.6M 均已落盘；build/tsc/探针复跑通过（见 Rubric 2）。
- **建议动作**：回填 `plan.md` P0 四条勾选（已完成项标 ✅，真机/origin 项标 ⚠️ 待验证）；将 `AGENTS.md:11`、`README.md:5` 状态改为"P0 沙箱闭环已复核，待进入 P1"；`README.md:15` 补实际可用的开发/构建命令。

### P1-2 ADR-001 路线状态：文档待拍板 vs 实现已按 A 落地
- **问题**：`decisions.md:26` 勾选框"路线 A 是否采纳"未打勾，属待拍板；但实现已实际按路线 A（chat-demo React 基线）落地。文档状态与实现存在错位，需在用户正式拍板前后明确标注。
- **位置**：`docs/decisions.md:26-27`、`docs/decisions.md:76` 起待拍板汇总。
- **依据**：`web/package.json`、`web/src` 全为 chat-demo 基线；`progress.md` 2026-12-24 称"路线 A 构建链在沙箱可行"。
- **建议动作**：不擅自替用户定稿；在 progress/decisions 注明"路线 A 为沙箱内临时验证路径，正式 A/B 取舍仍待用户确认"，待拍板后再回填勾选框。

### P1-3 越层耦合与副作用上移
- **问题**：展示层直连协议层 3 处；领域 store/settings 直接绑 DOM 与 localStorage，与 ADR-004 纯函数/单向依赖纪律有差距。
- **位置**：`components/chatInput/useVoiceInput.ts:3`；`components/settings/useApiKeyForm.ts:2-3`；`services/chat/store.ts`（`bindChatPersistence`）；`services/settings.ts`（`read/write`）。
- **依据**：见 Rubric 1 观察项；纯规则层（reply/branches/parseEvent 等）已可直接单测，耦合点集中在编排与存储。
- **建议动作**：P1 抽取领域编排纯函数与存储抽象接口（KV/secret/会话读写 + 内存夹具），组件只调领域层；DOM 事件绑定与 localStorage 读写收口到协议/壳适配层。

### P2-1 技术债补登后台冻结 / 续流
- **问题**：TD-004 未显式登记后台冻结与后台 SSE 续流真机待验证项。
- **位置**：`docs/tech-debt.md:10`；对照 `docs/progress.md` 2026-12-24 条目。
- **建议动作**：在 TD-004 描述补"后台冻结 / 后台续流"子项，验证方式标注"装机点验"。

### P2-2 探针证据颗粒度与可移植性
- **问题**：探针未采集 HTTP 状态码、字节数、事件数、内容类型；脚本硬编码本机绝对路径与全局 playwright 路径。
- **位置**：`work/p0-real-turn.mjs:10-11`（DIST 绝对路径、settings.json 路径）；`work/p0-real-turn.mjs`（playwright `createRequire` 全局路径、chromium executablePath）。
- **建议动作**：探针增加状态码/字节/事件数/notice 文案采集并输出；路径改为环境变量或相对配置，便于换机复跑；探针及其证据不进运行时产物（当前已满足）。

### P2-3 架构分层文档归类与第三方许可证
- **问题**：`architecture.md` §2 未归类 attachments/settings/location/markdown/speech/uploadExts 等模块；第三方许可证声明未在产物侧归集。
- **位置**：`docs/architecture.md` §2；`web/LICENSE`、`web/dist/LICENSE`。
- **建议动作**：分层表补全上述模块归属；确认 katex/mermaid/prismjs 等第三方许可证随包保留方式，闭环 ADR-001 待确认项。

### P2-4 基线默认硬编码配置
- **问题**：模型、系统提示、安全审核等级在源码内固定（`services/chat/store.ts`：`MODEL='deepseek-flash'`、`SYSTEM_PROMPT`、`SAFETY_CHECK={level:'high'}`）。
- **位置**：`services/chat/store.ts` 顶部常量。
- **建议动作**：P1 评估是否纳入设置项可配置化；当前作为基线默认值保留，不影响 P0 闭环判定。

---

## 4. 待用户拍板项登记核对表

| # | 待拍板项 | 是否已登记 | 登记位置 | 是否被擅自拍板 |
|---|---|---|---|---|
| 1 | 技术路线：A 复用 chat-demo / B 原生重写（推荐 A） | ✅ 已登记 | `docs/decisions.md:26`、`docs/decisions.md:76` 汇总第 1 项；TD-006 | 否。代码暂按 A 做沙箱验证，文档勾选框仍为未决 |
| 2 | 目标平台：仅 Android APK，还是同时要 Web / 桌面版 | ✅ 已登记 | `docs/decisions.md:76` 汇总第 2 项 | 否。`shell-android/`、`deliver/` 为空，未越界实现 |
| 3 | 产品名与安卓包名 | ✅ 已登记 | `docs/decisions.md:76` 汇总第 3 项 | 否。源码/配置未写死包名 |
| 4 | 协议通道：仅 DeepSeek Anthropic 兼容线，或另加 OpenAI 兼容线 | ✅ 已登记 | `docs/decisions.md:76` 汇总第 4 项 | 否。源码仅 Anthropic 兼容线（`/anthropic/v1`），`grep openai` 无命中 |
| 5 | 功能取舍：语音 ASR/TTS、附件上传、历史 ZIP 导入导出是否保留 | ✅ 已登记 | `docs/decisions.md:76` 汇总第 5 项；`docs/plan.md` 功能取舍段 | 否。基线默认保留，未在文档中定稿取舍 |

补充：未发现账号体系、云同步、推送、计费、服务端留存等后端能力进入源码（`grep` 命中仅为 CSS 变量名 `--dsw-specific-login-input`），符合 ADR-002 与 AGENTS.md §6 边界。

---

## 5. 可保留的观察项

1. 基线 `services/api/speech.ts`（ASR/TTS）与 `services/speech/*`（录音/朗读）分置两层，P1 收口时注意归属：协议封装留在 api，录音/播放副作用留展示或适配层。
2. `web/src/services/chat/history/` 已含导入导出、归档格式、schema、ZIP 读写，是历史格式校验单测的高价值落点。
3. `web/.github/workflows/pages.yml` 为基线 GitHub Pages 发布流程；本工程为自用不上架，P1 可确认是否保留该 workflow。
4. 探针使用本地静态服务 + 127.0.0.1 origin，未覆盖 `file://` 与 WebView 自定义 origin；该差异已在 TD-003 登记，真机点验前不作为存储/CORS 已通过的证据。
5. 本轮审核未改动任何产品源码与方案文档结论；除本报告外未产出其他文件。
