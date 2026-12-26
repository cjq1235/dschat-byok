# P3 复核返工 R-1 独立审核报告（第七轮）

- 复核对象根：`/home/user/Doubao/chats/729305557991426/chat-app/`
- 复核角色：独立审核 agent，只审不改；未修改 `web/` 产品源码、壳工程源码、`work/` 验收脚本与方案文档结论；未读取/打印/复述任何 Key 取值。
- 复核日期：2026-12-25
- 复核方式：L4 脚本独立复跑（运行前后 mtime/哈希留痕）；L1 按测试文件逐文件实跑计数；type/lint/build/test/verify/探针/泄漏扫描全部独立重跑；APK 解包与 `dist/` 逐文件 sha256 比对；文档计数与债登记逐条 grep 核对。
- 对照前序：`docs/review/p3-acceptance-review.md`（R-1 工单）、`p3-structure-review.md`；本轮进度见 `docs/progress.md`（2026-12-24 P3 复核返工 R-1 段）、`docs/plan.md` P3 段。

---

## 1. 总体结论

**REWORK（一处低严重度文档计数返工；R-1 脚本可复现性已闭环，产品代码与全部门禁通过）。**

一句话理由：R-1 工单所指的 `work/shots.mjs` 漏导入已修复，脚本可复跑、退出码 0、`L4_OK: PASS`，4 张未压缩 PNG 与 `manifest.json` 均基于最新 `dist/` 重生成；type/lint/build/test/verify/探针/泄漏/APK 一致性门禁全部独立复跑通过；唯一遗留是 L1 分组计数在进度/计划文档中被记为 parseEvent 8 / reply 7，而按测试文件实测为 parseEvent 5 / reply 10（总数 46 不变），记录口径需改正。

---

## 2. 按复核要点逐条判定

### 要点 1 — R-1 可复现：**PASS**

**脚本修复核对（源码静态）**

- `work/shots.mjs:5-13` 解构导入列表已补入 `repoRoot`：
  ```
  import {
    repoRoot,
    DEFAULT_DIST,
    readApiKey,
    startStaticServer,
    launchBrowser,
    measureOverflow,
    injectKey,
  } from './_lib.mjs'
  ```
- `repoRoot` 由 `work/_lib.mjs:10` 导出；`shots.mjs:16` 引用、`:22` 清空旧目录、`:23` 重建目录，链路完整。
- 导入/使用一致性核对：`smoke.mjs` 导入 `DEFAULT_DIST/readApiKey/startStaticServer/launchBrowser/measureOverflow/injectKey`，均在脚本内使用，不引用 `repoRoot`；`real-regression.mjs` 导入 `DEFAULT_DIST/readApiKey/startStaticServer/launchBrowser/injectKey`，不引用 `measureOverflow`/`repoRoot`；`shots.mjs` 导入项全部使用。三脚本无其他漏导入、无导入未用。

**实跑留痕（两次复跑，均退出码 0）**

- 运行前记录：`work/shots/` 5 个文件（4 PNG + manifest.json），mtime 与 sha256 留存于审核临时记录；第一次复跑后 `chat-thread.png` 哈希变化、其余静态视图哈希不变；随后本轮 `pnpm build` 重建 `dist/`，第二次复跑再次清空重生成，`chat-thread.png` 哈希再次变化，全部文件 mtime 刷新为 2026-12-25 01:06。
- 脚本清空逻辑依据：`shots.mjs:22` `fs.rmSync(shotsDir, { recursive: true, force: true })` → `:23` `fs.mkdirSync(shotsDir, { recursive: true })`；目录被先删后建，新文件 mtime 全部晚于运行前，证明旧图未被复用。
- 实跑输出（第二次，基于本轮重建后的 `dist/`）：
  ```
  home-welcome.png | 首页空态 | 780×1688 | overflow=false | 问候语 + 输入框
  sidebar-list.png | 侧栏会话列表 | 780×1688 | overflow=false | 移动端抽屉
  settings-open.png | 设置弹窗 | 780×1688 | overflow=false | 打开状态
  chat-thread.png | 对话页 | 780×1688 | overflow=false | 真实模型回流 outcome=done
  来源/搜索面板 | 基线未回源，面板不可达（非缺陷）
  pageerror: 0 consoleError: 0
  L4_OK: PASS
  ```
  退出码 `SHOTS_EXIT=0`。

**产物核对**

| 文件 | IHDR 尺寸 | 字节 | 人工抽看内容 | 横向溢出 |
|---|---|---|---|---|
| `home-welcome.png` | 780×1688 | 48,637 | 深色空态：居中问候语「今天有什么可以帮到你？」、底部输入框 + 深度思考/智能搜索/麦克风/附件/发送按钮 | 无 |
| `sidebar-list.png` | 780×1688 | 31,199 | 左侧抽屉：标题「API 使用 demo」、「开启新对话」按钮、底部「设置」入口，右侧遮罩 | 无 |
| `settings-open.png` | 780×1688 | 74,077 | 设置弹窗：通用设置/数据管理页签，主题（浅色/深色/跟随系统）、语言、朗读音色、位置信息分组可见 | 无 |
| `chat-thread.png` | 780×1688 | 111,864 | 对话页：标题「内存是什么」、用户提问气泡、助手两段回答、复制/朗读/重试图标、底部输入框 | 无 |

- `work/shots/` 仅上述 4 张 PNG + `manifest.json`，无残留旧图或多余文件；`manifest.json` 记录 4 条 `file` 条目 + 1 条 `file: null` 的面板不可达说明，`width/height` 均为 780×1688，`overflow: false`、`overflowDetail: []`，与磁盘文件名/尺寸一一对应。
- 780×1688 = 视口 390×844 × DSF 2（`_lib.mjs:65-73` `deviceScaleFactor` 传入）；PNG 未压缩。
- R-1 前序报告中「崩在清空旧图之前、无法重生成」的后果本轮不复现。

### 要点 2 — L1 分组计数：**FAIL（记录口径偏差；测试本体 46 例全过）**

**全量 `pnpm test` 实测**

- 输出：`# tests 46 / # pass 46 / # fail 0`，退出码 0。
- 逐文件实跑计数（`node --import tsx --test test/<file>`，统计 `^ok ` 用例行；无 `test.skip / test.only / describe` 嵌套子测试）：

| 测试文件 | 实测用例数 | 自述（返工后） | 判定 |
|---|---|---|---|
| `branches.test.ts` | 5 | 5 | 一致 |
| `errors.test.ts` | 6 | 6 | 一致 |
| `historySchema.test.ts` | 3 | 3 | 一致 |
| `parseEvent.test.ts` | **5** | 8 | **不一致** |
| `reply.test.ts` | **10** | 7 | **不一致** |
| `sse.test.ts` | 6 | 6 | 一致 |
| `storage.test.ts` | 3 | 3 | 一致 |
| `structure.test.ts` | 4 | 4 | 一致 |
| `utils.test.ts` | 4 | 4 | 一致 |
| 合计 | **46** | 46 | 总数一致 |

- 源码依据：`parseEvent.test.ts:5/20/39/47/56` 共 5 个 `test()` 块，仅导入 `api/parseEvent.js`；`reply.test.ts:38/71/112/129/143/155/172/202/216/230` 共 10 个 `test()` 块，仅导入 `chat/reply.js`（`reply.test.ts:5-13`）。全量 TAP 编号 15–19 为 parseEvent 5 条、20–29 为 reply 10 条，文件边界清晰，不存在跨文件归属的用例。
- 偏差来源：前序 `p3-acceptance-review.md:37` 按 TAP 编号段把 reply 的前 3 条 `applyEvent` 用例（编号 20–22）误划入 parseEvent 段（15–22 计 8 条），返工遂把文档改成 8/7；按测试文件口径，正确分布为 **parseEvent 5 / reply 10**。
- 文档残留核对：
  - 记为 8/7 的位置：`docs/plan.md:23`、`docs/progress.md:165`、`docs/progress.md:211`、`docs/progress.md:227`。
  - 旧 42 例阶段记录 `docs/progress.md:41/82/121` 与 `p1-review.md:38`、`p2-review.md:99` 均为 5/10，与源码一致；本轮未被改动，属历史流水，无需回填。
  - `docs/tech-debt.md` TD-001 仅记总数「46 例」，无分组细目，无旧计数残留。

### 要点 3 — 门禁、泄漏与 APK 一致性：**PASS**

**门禁独立重跑（`web/`）**

| 门禁 | 命令 | 实测 | 自述 | 判定 |
|---|---|---|---|---|
| 类型检查 | `pnpm type`（tsc） | 退出码 0，无类型报错 | type 0 | 一致 |
| 代码检查 | `pnpm lint`（oxlint） | 0 warning / 0 error，**140 文件** | 0/0，140 文件 | 一致 |
| 生产构建 | `pnpm build` | 退出码 0，Rspack compiled 9.39s；`dist/` **153 文件、4,431,955 字节** | 153 / 4,431,955 | 一致 |
| 单测 | `pnpm test` | 46 过 / 0 失败，退出码 0 | 46 过 | 一致 |
| 产物哈希 | `node work/verify-shell-web.mjs` | `dist 153 / assets 153`，`VERIFY_OK`，缺失/多出/不一致均 0 | VERIFY_OK | 一致 |
| 真实对话探针 | `node work/p0-real-turn.mjs` | `OUTCOME=done`，回流 95 字，200，`text/event-stream`，7,488 字节，120 事件帧，`JS_ERRORS=[]`，退出码 0 | done / 80 字 / 200 / 6,438 / 102 帧 / 空 | 闭环信号一致，字数/字节/帧随当次响应自然波动 |

**L2/L3 顺带复跑（本轮一并实跑，未改动脚本）**

- `node work/smoke.mjs`：6 视图 pageerror 0、consoleError 0、overflow 全部 false，`L2_OK: PASS`，退出码 0。
- `node work/real-regression.mjs`：T1「用三句话讲清楚什么是内存」done / 108 字 / 200 / text-event-stream / 8,076 字节 / 130 帧；T2「那它和硬盘有什么区别？」done / 268 字 / 200 / text-event-stream / 13,203 字节 / 218 帧；pageerror/console error 均 0，`L3_OK: PASS（沙箱 Chromium 内，真机 WebView 待验）`。两轮引用角标/来源卡片均为 0（模型当次未回源，脚本如实记录，未夸大为引用功能正常）。

**泄漏扫描**

- `web/dist/`：`/home/user`、`.claude`、`settings.json`、`ANTHROPIC_AUTH_TOKEN`、长串 `sk-`（≥16 字符）、`Bearer <令牌>` 均 **0 命中**。
- `sk-` 短命中全部为 CSS Module 类名前缀或 CSS 哈希片段：`sk-checkbox`、`sk-line`、`sk-list-item`、`sk-type`、`sk-ac14ac`、`sk-_4f2ab`、`sk-_85c1b` 等，分布于 `main.*.css` 与 async chunk，逐一甄别非 API Key。
- `work/` 脚本：无硬编码长密钥；`.claude/settings.json` 仅作为运行时按名读取的路径（`_lib.mjs:13`、`p0-real-turn.mjs:25`），Key 不落盘。
- 壳源码：`shell-android/app/src` 内 `/home/user`、`.claude`、长 `sk-` 0 命中；`addJavascriptInterface` **0 处**。

**APK 与 dist 一致性（支撑「沿用现有包」结论）**

- 解包 `deliver/chat-app-debug.apk`（2,072,732 字节，2026-12-24 22:42）：`assets/web` **153 文件**，与本轮重建后的 `web/dist/` 逐文件 sha256 比对，`diff` 为空，**字节级完全一致**；APK 内 `assets/` 同样无 `/home/user`、`.claude`、`ANTHROPIC_AUTH_TOKEN`、长 `sk-` 命中。
- 结论：现有 APK 打包的前端产物与当前 `dist/` 同源同内容，「未重出包、沿用现有 APK」成立；本轮返工仅改 `work/shots.mjs` 导入与文档计数，未动前端产品源码/壳业务逻辑/构建配置，与 `progress.md:231-232` 说明一致。

### 要点 4 — 债登记与拍板：**PASS**

- **TD-001**：`docs/tech-debt.md:7` 记纯函数/结构用例 **46 例**，组件层无 jsdom 仍不做组件单测，状态「部分闭环」，与本轮 `pnpm test` 46 过一致。
- **TD-016**：`docs/tech-debt.md:23` 在册，描述（运行时拼接模块名不可静态解析、当前基线动态加载仅外部包名 + domain→domain 相对路径）与结构测试实现一致。
- 其余 TD-002 ~ TD-015 均在册，无缺失。
- **5 项待拍板仍未决**（`docs/decisions.md:80-84`）：路线 A/B、目标平台、产品名/包名、OpenAI 兼容线、语音/附件/历史取舍；`ADR-001` 两个勾选框（`decisions.md:28-29`）均为 `- [ ]`，未替用户定稿。
- 真机/模拟器口径：`plan.md:8/9/20/25/27`、`progress.md:157/206` 均标 ⚠️/待点验/待验证（TD-003/004/004a），未把模拟器/真机运行时标为已通过；无夸大表述。

---

## 3. 返工 / 缺口清单

| # | 严重度 | 问题 | 位置 | 依据 | 建议动作 |
|---|---|---|---|---|---|
| R1-1 | 低 | L1 分组计数文档记为 parseEvent 8 / reply 7，与按测试文件实测的 5 / 10 不符；总数 46 正确，测试代码本身无缺陷，仅进度/计划记录口径错误 | `docs/plan.md:23`；`docs/progress.md:165`、`:211`、`:227` | 逐文件实跑：`parseEvent.test.ts` 5 个 `test()`（`:5/20/39/47/56`），`reply.test.ts` 10 个 `test()`（`:38/71/112/129/143/155/172/202/216/230`）；TAP 编号 15–19 属 parseEvent、20–29 属 reply | 将上述 4 处分组细目改回 `parseEvent 5、reply 10`；若坚持按模块语义分组（把 `applyEvent` 三条划入事件归一组），需在文档中写明分组规则后再计数；改后复核总数仍为 46。无需重跑产品门禁 |

**无 INCOMPLETE 级缺口**；除 R1-1 外未发现越层依赖、不可测原生栈进入主路径、凭据落盘、产物泄漏或文档夸大。

---

## 4. 待拍板项核对表

| # | 待拍板事项 | 当前状态 | 复核结论 |
|---|---|---|---|
| 1 | 技术路线：A 复用 chat-demo / B 原生重写（推荐 A） | 未决 | `decisions.md:28-29` 勾选框未勾，`:80` 汇总未定稿 ✅ |
| 2 | 目标平台：仅 Android APK / 同时 Web / 桌面 | 未决 | `decisions.md:81`，未替用户定稿 ✅ |
| 3 | 产品名与安卓包名（占位 `com.self.chatapp.placeholder` /「ChatApp（占位）」，TD-014） | 未决 | `decisions.md:82`，占位未视为定稿 ✅ |
| 4 | 协议通道：仅 Anthropic 兼容线 / 另加 OpenAI 兼容线 | 未决 | `decisions.md:83` ✅ |
| 5 | 功能取舍：语音 ASR/TTS、附件上传、历史 ZIP 导入导出（默认保留） | 未决 | `decisions.md:84` ✅ |

---

## 5. 观察项

- 静态视图截图（home-welcome/sidebar-list/settings-open）跨两次复跑哈希不变，渲染确定性良好；`chat-thread.png` 随模型当次回答文字变化而哈希不同，属正常波动，复核以闭环信号（done / 200 / text-event-stream / JS_ERRORS 空）为准。
- L2/L3 中来源/搜索面板因基线 `search=false`、模型当次未回源而不可达，脚本与文档均记为「非缺陷」；引用挂载能力需在后续回源场景或真机回归中复核。
- 探针字节数/事件帧数随模型响应自然波动（本轮探针 7,488 字节 / 120 帧；L3 两轮 8,076/130、13,203/218），不以固定值为门禁。
- 本地无 jsdom、无 KVM/模拟器，按既有 rubric 不计 FAIL；组件层单测（TD-001）、真机 WebView 差异（TD-004）、后台冻结续流（TD-004a）、`file://`/自定义 origin CORS 与本地存储（TD-003）仍随债册待外部环境闭环。
- 遗留待办（只登记未实现）：TD-009 第三方 LICENSE 聚合、TD-010 模型/系统提示/审核等级配置化评估、TD-011 rAF 调度端口、TD-015 探针响应片段留存。
- 本轮审核仅由脚本重新生成 `work/shots/` 下 4 张 PNG 与 `manifest.json`，未在工程内留下其他临时测试文件。
