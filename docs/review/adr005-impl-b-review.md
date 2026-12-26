# ADR-005 增量 B 独立复核报告（第十三轮）

- 复核对象根：`/home/user/Doubao/chats/729305557991426/chat-app/`
- 复核角色：独立审核 agent，只读不改；未修改产品源码、壳配置、运行产物与方案文档结论；未读取 / 打印 / 复述任何 Key 取值；反证样例验完已还原并 `cmp` 校验，工程内未留临时文件。
- 复核日期：2026-12-25
- 复核范围：增量 B（清剩余技术债 TD-001/002/009/011/015/017、真机验收方案固化、最终回归重出 debug APK）。增量 A 已放行（`docs/review/adr005-impl-a-r1-review.md`），其门禁仅做必要回归，未全面重跑。
- 对照基线：`docs/progress.md` 2026-12-25 增量 B 段、`docs/tech-debt.md`、`docs/device-test-plan.md`、`docs/feature-matrix.md`、`docs/plan.md`、`docs/decisions.md`。
- 门禁全部由本轮独立实跑，未采信实现自述；探针输出已滤除敏感头，报告不复述凭据。

---

## 1. 总体结论

**APPROVE（增量 B 放行，可进增量 B 收尾交付：剩余技术债收尾项随真机验收回填、最终 release 出包）。**

一句话理由：83 例单测实跑通过且反证有效，SchedulerPort / 草稿持久化 / LICENSE 归集 / 探针脱敏 / 图搜缩略图五项落地与代码一致，APK 284 文件与 dist 哈希逐文件一致、身份与权限核验无误，真机与 OpenAI 线复测等未闭环项均如实标注、未夸大通过。

---

## 2. 按复核要点逐条判定

### 要点 1 — 单测与调度 / 草稿真实有效：**PASS**

**实跑门禁**
- `pnpm test`：**83 过 / 0 败**（7336ms）。分组计数逐文件核对：attachmentsGate 5、branches 5、draftsPersistence 5、errors 6、historySchema 3、parseEvent 5、providersCodec 5、providersConfig 6、reply 10、scheduler 6、settingsIsolation 4、sse 6、storage 3、structure 5、utils 4、view 5，合计 83，与自述分布一致。

**SchedulerPort（TD-011）**
- 新增 `web/src/services/adapters/scheduler.ts`：`SchedulerPort` 接口；`browserScheduler`（rAF 优先，无 rAF 退化为 setTimeout 16ms，`scheduler.ts:18-21`）；`createManualScheduler()` 夹具（pending / flushAll / flush / clear）；`createFrameThrottle`（可见期合并一帧、隐藏期立即 flush、完成 / 停止 cancel）。
- 领域层经端口节流：`store.ts:126` 默认 `browserScheduler`，`:129` `__setSchedulerForTest` 测试注入；`:1017` `createFrameThrottle(scheduler)`，`:1073` 排程、`:1126` cancel 全走端口。
- `store.ts` 内无直调 `requestAnimationFrame`；唯一 `setTimeout`（`store.ts:995-1004`）为重传退避 `waitForRetry`，与帧节流无关，不构成绕过端口。
- `scheduler.test.ts` 6 例断言真实：手动登记顺序 / cancel / clear、可见路径合并同帧、隐藏路径立即 flush、flush 执行并清空 + cancel 不执行。

**草稿持久化（TD-017）**
- `drafts.ts` 工厂化为 `createDraftStore(kv)`；文本按会话键 `chat-demo:draft:<sessionId>`（新对话 `_new`）持久化，惰性恢复；附件 `File` 不持久化；`setDraftText` 写 KV，`clearSentDraft/clearDraft/clearAllDrafts` 移除持久化键。
- `draftsPersistence.test.ts` 5 例：跨 store 恢复、`_new` 键 + 空文本清键、发送 / 删除清键、全清清键、序列化透传；均用内存 KV 夹具，断言非空转（`draftsPersistence.test.ts:14-63`）。
- 边界：`drafts.ts` / `scheduler.ts` 无 `document` / `window` / `localStorage` / `fetch` 直接引用（`drafts.ts:226` 仅注释提及 localStorage）；无 jsdom 组件层，与 TD-001 现状登记一致。

**反证（负例）**
- 备份 `scheduler.test.ts` 后将 `:49` 断言 `pending.size, 1` 临时改为 `2`，单跑结果 **82 过 / 1 败**，证明断言真实生效；还原后复跑 **83 过 / 0 败**，`cmp` 比对一致，临时文件已删除。

### 要点 2 — LICENSE 聚合（TD-009）：**PASS**

- 归集脚本 `work/collect-licenses.mjs` 挂在 `pnpm build` 后段（`web/package.json` scripts.build：`rspack build && node ../work/collect-licenses.mjs`）。本轮**重跑 build 实测**：`dist/` **284 个文件**，`du -sb` 5,133,905 字节，纯文件内容合计 **4,572,753 字节**；`dist/licenses/` **131 文件**（129 包 + `NOTICE.md` + `licenses.json`）。
- 主要依赖许可证在位：react、react-dom、zustand、idb、katex、mermaid、prismjs、fflate、clsx 均在 `dist/licenses/`；无独立 LICENSE 的 micromark 等小包落 SPDX 占位说明（构建日志明示）。
- 核验脚本 `work/verify-shell-web.mjs:46-55` 校验 NOTICE 与清单在 dist 与 assets 双端存在；本轮实跑输出 `VERIFY_OK: assets/web 与 web/dist 哈希一致` + `VERIFY_OK: 第三方许可证已随产物分发`。

### 要点 3 — TD-015 探针脱敏留存：**PASS**

- 敏感头集合（`work/diagnostics.mjs:13-19`）：`authorization` / `x-api-key` / `api-key` / `cookie` / `set-cookie` / `proxy-authorization` / `x-authorization` 一律剔除；URL 仅保留 origin；响应片段 `MAX_BODY_CHARS = 4000`（`diagnostics.mjs:22`）截断。
- 落盘位置 `work/diagnostics/<时间戳>/`，不进 `dist`；本轮成功探针后 `work/diagnostics/` 为空，`dist/` 内无 diagnostics / response-body 文件。
- 写入条件：`p0-real-turn.mjs:217-224` 仅在 `!ok`（失败 / 异常）时 `writeDiagnostics`；成功路径不写任何响应正文（`p0-real-turn.mjs:212-216` `ok` 判定含 `outcome==='done'`、api 200、无 jsError）。

### 要点 4 — 图搜图片展示（TD-002）：**PASS**（真机加载为观察项）

- 数据透传：`view.ts:119-150` `image_url` → `imageUrl`，不覆盖已有元数据；`view.test.ts:106-118` 新增有图 / 无图透传用例。
- 渲染：`SourceCard.tsx:32-51` 右侧 72×72 缩略图独立锚点（`target="_blank"`、`rel="noreferrer"`），`FallbackImage` 传 `loading="lazy"`、`referrerPolicy="no-referrer"`；加载失败回退骨架 / 空兜底；主卡片锚点仍开来源页，不内嵌追踪像素。
- 布局：L2 六视图、L4 四张 780×1688 截图均 `overflow=false`；抽看 `chat-thread.png`（对话回流 + 底部输入栏）与 `settings-open.png`（设置弹窗）排布正常，无错位 / 横向溢出。
- 基线 `search=false`，无头环境未触发真实图搜回源；缩略图真机加载效果留待真机 / 回源场景复核（已在 feature-matrix 与 device-test-plan 标注）。

### 要点 5 — 真机方案质量与技术债状态：**PASS**

**真机方案 `docs/device-test-plan.md`（253 行）**
- 标题与首页明示"方案已固化，尚未在真机执行"，所有通过 / 失败结论需真机点验后回填，沙箱通过项不等同真机通过（`device-test-plan.md:1-3`）。
- 内容齐全：前置记录（设备 / 版本 / Key 纪律）、功能任务 F01–F14、后台 / 锁屏专项 B1–B5、origin / CORS 专项、localStorage / IndexedDB 重启留存表、首 token 量化阈值（Wi-Fi ≤8s、移动数据 ≤15s，`device-test-plan.md:64/229-230`）、P0 / 观察项分级、失败记录脱敏模板（不含 Key，截断片段）。

**技术债状态（`docs/tech-debt.md`）**
- TD-001 83 例部分闭环（无 jsdom，不做组件单测）；TD-002 已闭环（沙箱，真机图片待验）；TD-009 已闭环（沙箱构建，真机包内复核随出包）；TD-011 已闭环；TD-015 已闭环；TD-017 已闭环（附件不持久化为基线取舍）。
- TD-010 部分闭环（审核等级仅接线 high，自定义模型名输入留后续）；TD-013 部分闭环（无 KVM / 模拟器，设备冒烟待真机）；TD-003 / 004 / 004a 待验证。状态描述与代码、门禁一致，未把部分闭环写成已闭环。

### 要点 6 — APK 与最终门禁：**PASS**

**门禁实跑**
- `pnpm type`（tsc）退出码 0；`pnpm lint`（oxlint）**0 warning / 0 error（153 文件）**；`pnpm test` 83/0；`pnpm build` 284 文件；`verify-shell-web.mjs` 284/284 哈希一致 + 许可证双端 VERIFY_OK。
- 默认线真实探针：`OUTCOME=done`，200、`text/event-stream`，`JS_ERRORS=[]`，成功路径未写诊断目录（本轮实测回流 114 字 / 9117B / 148 帧，回合波动见观察项 O4）。
- L2 `smoke.mjs`：6 视图 pageerror=0 / consoleError=0 / 无溢出；L4 `shots.mjs`：4 张未压缩 PNG 780×1688，无溢出。

**APK 核验（`deliver/chat-app-debug.apk`）**
- 大小 **2,179,959 字节**；sha256 `36835a0116fc82e13d476817be9d9fcd9459d654e4f704730557049435c44c2b`，与自述一致。
- aapt2 badging：包名 `com.selfdeep.chat.debug`，versionCode **4**，versionName `0.2.2`，应用名 `DeepChat`，启动 Activity `com.selfdeep.chat.MainActivity`；权限仅 `INTERNET`、`ACCESS_NETWORK_STATE` 两项。
- 解包比对：`assets/web` **284 文件**，与 `web/dist` 逐文件 sha256 比对 **missing=0 / mismatch=0 / extra=0**；`licenses/` 131 文件，`NOTICE.md`、`licenses.json` 均在包内。

**泄漏与归档**
- APK 解包资产与 `web/dist` 扫描：无长串 `sk-`、无 `Bearer <长令牌>`、无 `/home/user`、无 `.claude`、无 `settings.json` 命中；短 `sk-` 命中均为 CSS 类名 / 哈希（`sk-list-item`、`sk-checkbox` 等），非 Key。Key 仅运行时读取，不落盘。
- 旧包归档在位未删未改：`work/archive/chat-app-debug-v3-0.2.1.apk`（2,076,732 字节，sha `96191691…`）、`work/archive/chat-app-debug-placeholder-old.apk`（2,072,732 字节，sha `be840813…`）。

---

## 3. 返工 / 缺口清单

无阻断性返工项。本轮未发现 FAIL 项。

| 严重度 | 项 | 位置 | 说明 |
|---|---|---|---|
| 低（观察项） | 展示层残留直调 rAF | `app/viewport.ts:79`、`ChatInput.tsx:128`、`chatInput/Spectrum.tsx` | 属展示层浏览器能力调用，不在 TD-011 领域端口收口范围；领域节流已全部走 SchedulerPort。 |
| 低（观察项） | OpenAI 线本轮未复测 | `work/` 无独立 OpenAI 探针入口 | 200 回流结论仍为增量 A 单次核实；代码与单测中 `files/speech/tools=false` 门禁保持生效（`drafts.ts:106/120/145`、`ChatInput.tsx:83/87`、`store.ts:57`），未发现绕过路径。 |
| 低（观察项） | 真机 / 回源链路未闭环 | TD-003/004/004a/013；图搜缩略图加载、草稿刷新恢复端到端 | 沙箱不可替代，方案已固化待真机执行；不得在真机验收前标记通过。 |

---

## 4. 观察项

- **O1** 探针回合波动：本轮探针实测 114 字 / 9117B / 148 事件帧，与 progress 记录的 88 字 / 7021B / 112 帧有差异；`outcome=done`、HTTP 200、`text/event-stream`、`JS_ERRORS=[]` 一致，属正常回合内容波动，不构成缺陷。
- **O2** 文档回填一致性：`plan.md:49-56`、`feature-matrix.md:27/59/114-120/131`、`progress.md` 增量 B 段、`tech-debt.md` 状态与实测计数（83 例 / 284 文件 / 4,572,753 字节 / licenses 131 / APK v4 `0.2.2`）一致；`decisions.md` 中"增量 B 本轮不做"为 ADR-005 定稿时点的历史快照，非现状状态，不构成回填错误。
- **O3** 源码改动范围：本轮 mtime 落在区间内的 providers / settings / i18n / speech 等文件，属增量 A 已放行范围，本轮未逐条重审；增量 B 新增 / 改动文件与自述清单（`scheduler.ts`、`drafts.ts`、`store.ts`、`view.ts`、`SourceCard.tsx`、`FallbackImage.tsx`、`SourceCard.module.css(.d.ts)`、`diagnostics.mjs`、`collect-licenses.mjs`、`scheduler.test.ts`、`draftsPersistence.test.ts`）一致。
- **O4** `/tmp/dschat-stage/` 为同期干净打包副本，位于工程目录之外，未纳入本轮审核，不影响工程目录本身结论。
