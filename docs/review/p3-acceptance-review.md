# P3 四层验收独立复核报告（L1 单测 / L2 冒烟 / L3 真实回归 / L4 窄屏截图）

- 复核对象根：`/home/user/Doubao/chats/729305557991426/chat-app/`
- 复核角色：独立审核 agent，只审不改；未修改 `web/` 产品源码、壳工程源码、`work/` 验收脚本与方案文档结论；未读取/打印/复述任何 Key 取值。
- 复核日期：2026-12-24
- 复核方式：门禁在沙箱独立重跑（type/lint/build/test/verify/探针）；L2/L3/L4 脚本逐一实跑；截图 IHDR 尺寸与内容人工抽看；源码依赖方向与动态加载语句核对；泄漏扫描覆盖 `dist/` 与现有 APK。
- 对照前序：`docs/review/p3-structure-review.md`、`p2-review.md`；本轮进度见 `docs/progress.md`（P3 四层验收段）、`docs/plan.md` P3 段。

---

## 1. 总体结论

**REWORK（一处验收脚本不可复跑，修复后可进 P4）。**

一句话理由：L1 46 例单测、L2 六视图冒烟、L3 两轮真实模型回归与门禁/泄漏扫描均独立复跑通过；但 L4 截图脚本 `work/shots.mjs` 实跑即抛 `ReferenceError: repoRoot is not defined`（漏从 `_lib.mjs` 导入 `repoRoot`），无法清空旧图、无法基于最新构建重新生成截图证据，L4 门禁当前不可复现；现有 4 张 PNG 尺寸/内容合规，可在脚本修复重跑后复核闭环。

---

## 2. 按复核要点逐条判定

### 要点 1 — L1 单测：**PASS**

**全量 `pnpm test` 实测**

- 输出：`# tests 46 / # pass 46 / # fail 0`，退出码 0。
- 结构用例编号 39–42：
  - `ok 39 - 扫描集非空：源码目录变动后结构测试不空转绿灯`（本轮新增非空守卫）
  - `ok 40 - 协议层 services/api/** 不反向依赖领域层 / 展示层 / 入口`
  - `ok 41 - 展示层 components/** app/** 不直连协议层 services/api/**`
  - `ok 42 - 纯函数模块不直连 DOM / 网络 / 存储 / 导航副作用全局`
- 非空守卫实现（`web/test/structure.test.ts`）：`const allFiles = walkFiles(srcRoot)`，首条断言 `assert.ok(allFiles.length > 0, ...)`；扫描根被清空时该断言主动失败，不会空转绿灯。
- 动态边扫描：`dynamicImportRe = /\b(?:import|require)\(\s*['"]([^'"]+)['"]\s*\)/g`，覆盖字面量动态 `import()`/`require()`；相对路径经 `pushRelative` 解析，外部包名跳过。源码实测动态语句两类：`services/chat/backup.ts:37/49` 的 domain→domain 相对路径（`./history/exportArchive.js`、`./history/importArchive.js`），`services/markdown/highlight.ts` 的外部包名 `prismjs/...`；运行时拼接模块名边界已登记 **TD-016**。
- 剥离噪声/词边界/清单守卫与前轮复核一致；`PURE_MODULES` 22 项与 `architecture.md` §2.2/2.3 对齐。

**观察项**

- 自述分组分布为 branches5/errors6/historySchema3/parseEvent5/reply10/sse6/storage3/structure4/utils4；实测编号分布 parseEvent 段（15–22）8 条、reply 段（23–29）7 条，其余与自述一致，**总数 46 未变**，属分组内部计数口径小偏差，不影响结论。

### 要点 2 — L2 无头冒烟（非空转）：**PASS**

**实跑 `node work/smoke.mjs`（390×844，托管最新 dist）**

| 视图 | pageerror | consoleError | 溢出 | 实测备注 |
|---|---|---|---|---|
| home-welcome | 0 | 0 | false | 首页空态，问候语 + 输入框可达 |
| sidebar-list | 0 | 0 | false | 侧栏抽屉，会话分组条目 1 |
| settings-open | 0 | 0 | false | 设置弹窗，通用/数据分组可见 |
| settings-closed | 0 | 0 | false | 弹窗已关闭 |
| chat-thread | 0 | 0 | false | 真实模型回流 `outcome=done`，助手消息 1 条，93 字 |
| search-panel | 0 | 0 | false | 基线 `search=false` 未回源，来源面板不可达（非缺陷） |

- 脚本非空转依据：每页 `waitForSelector` 真实等待（`textarea`、`[class*="sider"]`、`[role="dialog"]`）；`record()` 每页调用 `measureOverflow(page, 2)` 实测溢出；`page.on('pageerror')` / `console` error 计数由 `_lib.mjs` 真实采集。
- 溢出测量（`_lib.mjs` `measureOverflow`）：`documentElement` 兜底 + 9 个子串选择器（frame/main/content/sider/listWrap/dialog/tabpanel/panel/container），`scrollWidth - clientWidth > tolerance(2px)` 记溢出；阈值 2px。
- 视图选择器与基线组件对应：侧栏 `[class*="sider"]`、弹窗 `[role="dialog"]`、助手消息 `.ds-assistant-message-main-content`，与 `components/` 实际类名一致。
- 退出码 0，`L2_OK: PASS`。

### 要点 3 — L3 真实模型回归：**PASS（沙箱 Chromium 内，真机待验）**

**实跑 `node work/real-regression.mjs`（两轮，search=true）**

| 轮次 | 提问 | outcome | 回流字数 | 引用角标 | 来源卡片 | 响应状态 / Content-Type / 字节 / 帧 |
|---|---|---|---|---|---|---|
| T1 | 用三句话讲清楚什么是内存 | done | 86 | 0 | 0 | 200 / text-event-stream / 6559 / 104 |
| T2 | 那它和硬盘有什么区别？ | done | 237 | 0 | 0 | 200 / text-event-stream / 12851 / 212 |

- 两轮均满足 `outcome=done` + 全部 200 + `text/event-stream` + 回流文本 >20 字；pageerror 0、consoleError 0；退出码 0，`L3_OK: PASS（沙箱 Chromium 内，真机 WebView 待验）`。
- 引用/来源角标 **0 挂载**：脚本以 `.ds-markdown-cite` 计数引用角标、`[class*="card"]` 计数来源卡片，当次模型未回源故为 0，结果如实记录，未被夸大为"引用功能正常"；脚本头注释与输出文案均标注"沙箱 Chromium 内，不顶替本地夹具"。
- 字数/字节/帧数与自述（90/6793/108、281/16115/268）存在自然波动，关键闭环信号全部满足，不记失败。

### 要点 4 — L4 窄屏截图：**FAIL（脚本不可复跑；现有产物合规但无法重生成）**

**现有产物核对（`work/shots/`）**

| 文件 | IHDR 尺寸 | 字节 | 人工抽看内容 | 横向溢出 |
|---|---|---|---|---|
| home-welcome.png | 780×1688 | 48,637 | 深色空态：左侧欢迎语、底部输入框、右侧侧栏/设置按钮 | 无 |
| sidebar-list.png | 780×1688 | 31,199 | 左侧抽屉：「今天」分组 + 一条「什么是内存」会话，右侧遮罩 | 无 |
| settings-open.png | 780×1688 | 74,077 | 设置弹窗：通用（主题/语言/智能搜索/深度思考/语音朗读）+ 数据分组 | 无 |
| chat-thread.png | 780×1688 | 113,673 | 对话回流：用户提问「什么是内存」+ 助手两段回答，底部输入框 | 无 |

- 尺寸 780×1688 = 视口 390×844 × DSF 2（`launchBrowser({ deviceScaleFactor: 2 })`）；PNG 未压缩；`manifest.json` 记录同尺寸与 `overflow: false`；来源面板条目 `file: null`，注明"基线未回源，面板不可达（非缺陷）"。

**脚本复跑失败（核心问题）**

- 实跑 `node work/shots.mjs` 直接退出码 1：
  ```
  ReferenceError: repoRoot is not defined
      at file:///.../work/shots.mjs:15:28
      const shotsDir = path.join(repoRoot, 'work', 'shots')
  ```
- 根因：`work/shots.mjs:3-11` 从 `_lib.mjs` 解构导入了 `DEFAULT_DIST/readApiKey/startStaticServer/launchBrowser/measureOverflow/injectKey`，**未导入 `repoRoot`**；`repoRoot` 在 `_lib.mjs:10` 已导出。第 15 行求值时 `repoRoot` 未定义。
- 后果：脚本崩在 `fs.rmSync(shotsDir, ...)`（清空旧图）之前，无法清空上一轮残留截图，也无法基于最新 `dist/` 重新生成；当前磁盘上的 4 张 PNG 与 `manifest.json` 为旧一次成功运行的残留，复核要点 4 所要求的"基于最新构建重生成、无旧图复用"无法由本脚本证明。
- 对比：`smoke.mjs`、`real-regression.mjs` 不引用 `repoRoot`，实跑均 PASS；`_lib.mjs` 仅导出方。

### 要点 5 — 门禁与泄漏、债登记与待拍板：**PASS**

**门禁独立重跑（`web/`）**

| 门禁 | 命令 | 实测 | 自述 | 判定 |
|---|---|---|---|---|
| 类型检查 | `pnpm type` | 退出码 0 | type 0 | 一致 |
| 代码检查 | `pnpm lint` | 0 warning / 0 error，140 文件 | 0/0，140 文件 | 一致 |
| 生产构建 | `pnpm build` | 退出码 0；`dist/` **153 文件、4,431,955 字节** | 153 / 4,431,955 | 一致 |
| 产物哈希 | `node work/verify-shell-web.mjs` | `dist 153 / assets 153`，VERIFY_OK | VERIFY_OK | 一致 |
| 真实对话探针 | `node work/p0-real-turn.mjs` | done / 88 字 / 200 / text-event-stream / 6,676 字节 / 106 帧 / `JS_ERRORS=[]` | done / 72 字 / 200 / 5,855 / 92 / 空 | 闭环信号一致，波动正常 |

**泄漏扫描**

- `web/dist/`：无 `/home/user`、`.claude`、`settings.json`、长 `sk-` 密钥串命中；`sk-` 原始命中 5 项均为 CSS 类名/哈希片段（`sk-ac14ac`、`sk-checkbox`、`sk-line`、`sk-list`、`sk-type`），非 API Key。
- 现有 `deliver/chat-app-debug.apk` 解包：`assets/web` 153 文件；`sk-` 长串、`/home/user`、`.claude`、`settings.json`、令牌取值 **0 命中**。

**债登记与文档一致性**

- **TD-001** 用例计数已更新为 **46 例**；**TD-016**（动态拼接模块名不可静态解析边界）已在册，描述与源码两类动态加载事实一致。
- `docs/plan.md` P3 段、`docs/progress.md` P3 段与磁盘现状一致；L3 标 ⚠️（沙箱内通过、真机待验），未把模拟器/真机运行时标为已通过。
- **5 项待拍板仍未决**（路线 A/B、目标平台、产品名/包名、协议通道、语音/附件/历史取舍），勾选框未替用户定稿。

---

## 3. 返工 / 缺口清单

| # | 严重度 | 问题 | 位置 | 依据 | 建议动作 |
|---|---|---|---|---|---|
| R-1 | 中 | L4 截图脚本漏导入 `repoRoot`，实跑 `ReferenceError: repoRoot is not defined` 退出码 1；无法清空旧图、无法基于最新构建重生成截图证据，L4 门禁不可复现 | `work/shots.mjs:3-15`（import 列表与第 15 行） | 实跑堆栈 `shots.mjs:15:28`；`repoRoot` 由 `_lib.mjs:10` 导出；`smoke.mjs`/`real-regression.mjs` 不引用该变量 | 在 `_lib.mjs` 解构列表补入 `repoRoot`；重跑 `node work/shots.mjs`，确认 `L4_OK: PASS`、旧图被清空后重生成 4 张 PNG、`manifest.json` 刷新尺寸/溢出记录；随后复核 L4 闭环 |

**无 INCOMPLETE 级缺口**；除 R-1 外未发现新的越层、不可测原生栈进入主路径、凭据落盘或产物泄漏。

---

## 4. 待拍板项核对表

| # | 待拍板事项 | 当前状态 | 复核结论 |
|---|---|---|---|
| 1 | 技术路线：A 复用 chat-demo / B 原生重写（推荐 A） | 未决 | `decisions.md` §待拍板汇总，勾选框未勾，未替用户定稿 ✅ |
| 2 | 目标平台：仅 Android APK / 同时 Web / 桌面 | 未决 | 同上 ✅ |
| 3 | 产品名与安卓包名（当前占位 `com.self.chatapp.placeholder` / "ChatApp（占位）"） | 未决 | 同上，TD-014 占位未视为定稿 ✅ |
| 4 | 协议通道：仅 Anthropic 兼容线 / 另加 OpenAI 兼容线 | 未决 | 同上 ✅ |
| 5 | 功能取舍：语音 ASR/TTS、附件上传、历史 ZIP 导入导出（默认保留） | 未决 | 同上 ✅ |

---

## 5. 观察项

- 现有 4 张截图 mtime 早于本轮 `pnpm build`；因 R-1 脚本不可复跑，无法由本轮重生成做哈希/画面比对。修复重跑后应确认截图与最新 `dist/` 一致。
- 来源/搜索面板在 L2/L4 均因基线 `search=false`、模型当次未回源而不可达，脚本与文档均如实记为"非缺陷"；引用挂载能力需在后续回源场景或真机回归中复核。
- 本地无 jsdom、无 KVM/模拟器，按既有 rubric 不计 FAIL；组件层单测、真机 WebView 差异、后台冻结续流仍随 TD-001/003/004/004a 待外部环境闭环。
- 探针字数/字节/帧数随模型当次响应自然波动，复核以闭环信号（done / 200 / text-event-stream / JS_ERRORS 空）为准。
