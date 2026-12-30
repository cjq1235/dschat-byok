VERDICT: PASS

> 第 3 轮复审结论：**PASS**。第 2 轮两项 must-fix（R2-M1 `url(` 守卫口径、R2-M2 高级设置截图补全）均已复核到位，本轮实测门禁/探针/壳门禁/APK 全绿。历史记录：第 1 轮 REWORK（§1–§9）、第 2 轮 REWORK（§10）、第 3 轮 PASS（§11）。

# R2（F4 SVG 教学闭环 + §13.7 v2 双预算池/递增超时）独立审核报告

- 审核对象：worktree `/home/user/Doubao/chats/729305557991426/wt-r2`，分支 `feat/r2-svg-loop`（HEAD 未提交改动）。
- 审核身份：独立审核 Agent（全新 agent_id，未参与实现，与执行者 `s_0004vb625MX` 及以往审核者均不同）。未采信执行者自述，门禁/探针/单测/截图/APK 均由本人复跑或亲眼 Read；真实模型结论由本人直连 API 独立对照复测。
- 审核边界：只读代码/测试/探针，未修改产品代码、测试与探针断言；未执行 `git add`/`commit`/`git push`；未碰 `chat-app`、`wt-r1`、`wt-r3`。仅在本目录写审核报告，复跑门禁/探针自然更新 `work/r2-evidence/`。
- 审核依据：执行计划 `docs/2026-12-29-cards-export-svg-execution-plan.md` §2.1–2.4、§3.4、§5、§12.3–12.7、§13 全部（§13.1–§13.7.8）；`AGENTS.md`、`docs/decisions.md`（ADR-002/004/005/011/012，TD-001/TD-011）；spec `docs/2026-12-29-cards-export-svg-spec.md` SVG 相关部分。执行者 `docs/review/r2-implementation-notes.md` 仅作线索。

## 1. 门禁复跑记录（本人亲自执行，退出码为实测）

工作目录除注明外均在 `wt-r2`。复跑前已把 `work/r2-evidence/probe-report.json`、`real-samples/summary.json`、`real-run.log`、`real-rerun.log` 备份到 `/tmp/r2-backup/`，用于对照执行者自报真实性。

### 1.1 Web 四门禁（`wt-r2/web/`）

| 命令 | 退出码 | 实测结果 |
|---|---|---|
| `pnpm type`（`tsc -p tsconfig.json`） | **0** | 无类型错误 |
| `pnpm lint`（oxlint） | **0** | **0 warning / 0 error**，239 文件 |
| `pnpm test`（`node --test test/*.test.ts`） | **0** | **# tests 335 / # pass 335 / # fail 0**（执行者自报 335，一致；基线 284，新增 51 例） |
| `pnpm build`（rspack + licenses 归集） | **0** | Rspack compiled successfully；`web/dist` 286 个产物文件，许可证归集完成 |

### 1.2 假 SSE Playwright 无头探针（本人独立复跑）

- 环境：`PLAYWRIGHT_PATH=/opt/vm/preinstall/npm-global/lib/node_modules CHROMIUM_PATH=/usr/local/bin/chromium`。
- 命令：`PLAYWRIGHT_PATH=... CHROMIUM_PATH=... node work/r2-svg-probe.mjs` → **退出码 0**，stdout 末行「无头探针全部通过」。
- 复跑产出 `work/r2-evidence/probe-report.json`：**31 项 check 全部 `ok:true`，`errors: []`**；与执行者备份报告 `diff` 完全一致（check 数量、名称、结果均相同），证据可复现、未被篡改。
- 脚本真实性核查（详见 §4）：假 SSE 是本地 `node:http` 起的真实 OpenAI 兼容 `/v1/chat/completions` 服务，浏览器经真实 `fetch` 网络链路收发 SSE，并非 mock 内部函数；`page.evaluate` 仅用于种子 IDB、`configureTesting` 注入口、只读计数/断言；未使用 `el.click()`，UI 操作均为真实 `page.locator.click()`。

### 1.3 Android 壳门禁（`wt-r2` 根目录）

| 命令 | 退出码 | 实测结果 |
|---|---|---|
| `source work/android-build-env.sh && bash work/sync-web-to-shell.sh` | **0** | 286 个文件同步到 `shell-android/app/src/main/assets/web/`，生成哈希清单 |
| `node work/verify-shell-web.mjs` | **0** | dist 286 = assets 286，哈希逐文件一致；许可证随产物分发（NOTICE.md + licenses.json） |
| `node --test work/verify-android-webview.mjs` | **0** | **7 通过 / 0 失败** |
| `./gradlew :app:assembleDebug :app:lintDebug --no-daemon` | **0** | BUILD SUCCESSFUL；lint **0 error / 1 既有 Warning**（`SetJavaScriptEnabled`，`MainActivity.java:73`，R1 既有，非本轮新增） |

APK 复核：
- `shell-android/app/build/outputs/apk/debug/app-debug.apk`：**2,879,530 bytes**，sha256 `d97a1ae731d078ba2a3b4cdd0c285fb09f42d41af4e443d580acb3cf2ab0b107`，与执行者自报一致。
- `deliver/chat-app-debug.apk` 与构建产物哈希一致（同 sha256、同字节数）。
- 壳 Java `saveBinaryFile` 等本轮 **零改动**（`git diff shell-android/` 为空）。

## 2. 范围与提交卫生（清单 A）

### 2.1 改动面逐文件核对

- **无新增运行时依赖**：`web/package.json`、`web/pnpm-lock.yaml` 均无 diff。
- **R3 契约未动**：CSV/apkg 导出、调度映射相关文件零改动；`visualRegistry`、`VIEW_KINDS`（`web/src/services/chat/blocks.ts`，仍为 13 类）未动；半自动/自动判定规则未改；壳 Java 未动。
- **无 jsdom 组件测试**：3 个新测试文件均为 `node:test` 纯函数/流水线用例，不挂载组件。
- **无真实 Key/凭据入源码/测试/文档/证据**：`grep -rn "sk-" web/src web/test work/r2-evidence docs/review` 仅命中既有 sanitizer 测试的 `sk-test-fake-...` 占位与 R3 既有探针；R2 脚本使用 `probe-key`/`x` 假凭据；`real-samples/summary.json`、样例 SVG、zip 解包内容均无 Key/`Authorization`。
- `web/test/historySchema.test.ts`：断言由 manifest 4 扩展到 5、新增 6 的兼容用例，未删除/弱化既有断言，属合理扩展。
- `web/src/components/learning/CardsPolicySetting.module.css`：仅新增 `.hint/.risk/.numberInput/.advanced` 新类，既有规则未改；但新增 `.numberInput` 引用了未定义别名（见 M3）。

### 2.2 透传与快照纪律核对

- `learningHook.ts`：`svgContent` 仅在 `status === 'done'` 透传（`svgIllustrationContent`）；`extractSnapshot` 命中后追加 `{type:'view', kind:'raw-svg', svg}`，`toolOnly=false`；`kind:'raw-svg'` **未**加入 `VIEW_KINDS`（grep 确认）。
- `svgContent.ts` / `cardService.ts`：门槛 `hasSvgContent` 接线到位；在途/草稿/失败不进 `backBlocks`。
- 草稿隔离：`svgJobStore` 内存态保存草稿；`persistDone` 只写最终 done SVG；`persistFailed` 无旧 done 时仅写 `{status:'failed', generatedAt}`（无 `svg` 字段），不在 IDB 消息记录落草稿 SVG；刷新后内存草稿丢弃（探针 ⑥ 复跑验证 done 从存储恢复且不二次请求模型）。

### 2.3 建议提交/不提交清单

**应提交（源码/测试/脚本/脱敏证据）**：

- 源码（tracked 修改）：`web/src/services/chat/learningHook.ts`、`store.ts`、`types.ts`、`svgContent.ts`(新)、`svgJobStore.ts`(新)、`svgJobTypes.ts`(新)、`svgPipeline.ts`(新)、`svgPorts.ts`(新)、`svgPrompt.ts`(新)；文档 `docs/handoff.md`（进度说明，M1 修复后需同步归因表述，见 N5）；`web/src/services/api/sse.ts`、`client.ts`；`web/src/services/providers/openai.ts`、`index.ts`、`openaiCodec.ts`(无 diff，见 M1)；`web/src/learning/services/cardPolicy.ts`、`cardService.ts`、`policySettings.ts`、`svgReview.ts`(新)、`svgSanitize.ts`；`web/src/services/adapters/timer.ts`(新)、`svgLayoutProbeBrowser.ts`(新)；`web/src/learning/ports/svgLayoutProbe.ts`(新)；`web/src/components/learning/SvgIllustrationCard.tsx`(新)、`SvgIllustrationCard.module.css`(新)、`SvgLoopPolicySetting.tsx`(新)、`SafeSvg.tsx`、`CardsPolicySetting.module.css`；`web/src/components/messages/AssistantMessage.tsx`、`web/src/components/settings/SettingsDialog.tsx`；`web/src/i18n/zh.ts`、`en.ts`；归档 `history/format.ts`、`schema.ts`、`toArchive.ts`、`toLocal.ts`。
- 测试：`web/test/learningSvgLoopConfig.test.ts`、`learningSvgReviewPipeline.test.ts`、`svgLoopPure.test.ts`、`historySchema.test.ts`。
- 脚本：`work/r2-svg-probe.mjs`、`work/r2-shots.mjs`、`work/r2-real-model.mjs`、`work/r2-real-restore-shot.mjs`。
- 脱敏证据：`work/r2-evidence/probe-report.json`、`work/r2-evidence/real-samples/summary.json`、`work/r2-evidence/real-samples/2-math.svg`、`work/r2-evidence/shots/*.png`（21 张）。

**不应提交**：

- `work/r2-evidence/r2-roundtrip.zip`：探针导出往返的测试产物（虽已脱敏无 Key），属运行残留，建议不提交或加入 `.gitignore`。
- `work/r2-evidence/real-run.log`、`real-rerun.log`：已被既有 `.gitignore` 的 `*.log` 规则覆盖，不会入库；无 `debug.png` 等残留。

## 3. §13.7 v2 逐条核对（B 区，读源码 + 测试，不只看自报）

### 3.1 SSE `onActivity` 四层透传（§13.7.8 端口纪律）

- `sse.ts` `readServerSentEvents(stream, signal?, onActivity?)`：每次 `reader.read()` 非 done 值后先 `onActivity?.()` 再 `yield* decoder.push(...)`，reasoning/事件帧走同一通道；可选参数向后兼容。
- `client.ts` `streamMessage`、`openai.ts` `streamOpenai`、`providers/index.ts` `streamActiveMessage` 四层签名均追加可选 `onActivity?` 并透传；既有调用方（`workspaceQa.ts`、`providerCardAiComposer.ts`、`store.ts`）不传第三参，签名兼容；未改变 Provider/模型/Key 选择。
- 单测 `svgLoopPure.test.ts` 覆盖 SSE `onActivity` 可选向后兼容；流水线看门狗把 `resetWatchdog` 作为 `onActivity` 传入（`svgPipeline.ts`）。

### 3.2 配置与持久化（§13.7.1 / §13.7.2）

- `SvgLoopConfig` 在 `cardPolicy.ts`；`normalizeSvgLoopConfig`/`readSvgLoopConfig`/`writeSvgLoopConfig` 在 `policySettings.ts`；独立 KV 键 `'chat-demo:svg:loop'`。
- 默认值与 §13.7.1 一致：两开关 `true`、`svgMaxLoopRounds=3`、`svgMaxTimeoutResetsTotal=4`、`svgMaxTotalDurationSec=900`、`svgStreamStallTimeoutSec=60`、`genBase/Step/Cap=180/60/600`、`reviewBase/Step/Cap=120/30/240`。
- 区间 clamp：轮次 1–10、超时池 0–10、墙钟 300–3600、看门狗 15–120、生成/审查首轮 30–900、步长 0–300、封顶 30–1800；`genMaxTimeoutSec` 区间覆盖 `genBaseTimeoutSec–1800`，`fixSvgLoopBaseCap` 在 normalize 与 write 两处保证 `cap ≥ base`，read 不产生 `cap<base` 不一致。
- 防御：`null`/数组/字符串/非对象回退默认；布尔按类型回退；数值 `Number → 非有限回退 → round → clamp`；旧 `svgStageTimeoutSeconds` 键读取忽略；旧 `svgMaxLoopRounds=15` 被 clamp 到 10；配置不进归档 v5。
- `TimerPort` 落 `web/src/services/adapters/timer.ts`（`now/setTimeout/clearTimeout`），浏览器实现 `Date.now/setTimeout`。

### 3.3 双池 / 递增 / 墙钟 / 三计时（§13.7.3–§13.7.5）

- 递增超时：生成与审查均按 `min(cap, base + step*(attempt-1))`；`genAttempt` 超时重发与打回重画都递增；`reviewAttemptForCurrentDraft` 同草稿递增，草稿重画后重置 1，只重审不重画（审查超时自动重发只调 reviewer，不调 generator）。
- 双池互不抢占：`svgMaxLoopRounds` 仅在明确审查不通过打回时扣，超时重发不扣；`svgMaxTimeoutResetsTotal` 每次自动超时重发前扣，0 即不重发。
- 全局墙钟：从 `startedAt` 算，每次模型调用前查 `remaining`，阶段实际超时 `min(阶段超时, 剩余墙钟)`，到点 `timeout_total`。
- 看门狗：真实流式消费中每次 `onActivity` 重置；慢流持续出字不误触发、死流静默触发（探针 ② 双向验证）。
- reason code：`stage_timeout` / `timeout_total` / `review_rejected_exhausted` / `review_timeout_exhausted` / `aborted` 语义与 §13.7.5 表一致；grep 确认代码中**无**旧 code `'timeout'`/`'review_exhausted'`/`'timeout_budget_exhausted'` 作为失败 code。
- **表外 `provider_error`**：`svgPipeline.ts` 四处 `fail(job,'provider_error')`（生成接口失败、解析无闭合 SVG、审查接口失败、审查坏 JSON）均直接 failed，**不调** `rejectFlow`/`handleGenTimeout`/`handleReviewTimeout`，不扣审查修订池、不扣超时重置池、不触发 reviewer 打回 generator；HTTP 401/500/网络错误/审查 JSON 非法走零自动重试。该码属表外非超时错误码，UI 文案「接口/生成失败（非超时），请重试」与超时类文案可区分，**评估可接受**；但建议在规格/说明中补登该码，避免后续误归类。
- 非超时 HTTP 500 / 坏审查 JSON 单测：零重试、不扣池、直接 failed（`learningSvgReviewPipeline.test.ts`）。

### 3.4 审查循环关闭路径（§13.7.6）

- `svgReviewLoopEnabled=false`：不调 reviewer、不做审美修订；`securitySvgGuard` + `structuralSvgGuard` + 外部 `<image>`/外链/伪协议拦截仍强制执行；放行 `reviewMeta={attempts:0}`。
- 待确认（见 N2）：off-path 仍在 `reviewSvgMarkup` 强制 viewBox 存在性与宽高比，而 §13.7.6 把 viewBox 审美项列入 off-path 跳过范围，仅安全底线保留。
- 持久化一致性：`types.ts`/`schema.ts`/`toArchive.ts`/`toLocal.ts` 四处字段名一致（`reviewMeta` ↔ `review_meta`、`generatedAt` ↔ `generated_at`）；未向归档写 `filterOnly` 额外字段。UI 徽标读取缺陷见 M2。

### 3.5 取消 / 草稿 / 失败收口

- 取消 `aborted` 不算 failed、立即停流、不覆盖旧 done 图；任务失败/超时时旧 done 图在 store 保留（`persistFailed` 有旧 done 直接返回）；在途/失败草稿仅存内存，不落 IDB/消息 svg 字段。
- 注：旧 done 图在重生成/失败态 UI 上被进度骨架占位替代、未同屏展示（代码 `SvgIllustrationCard.tsx:189` 仅 `resolved.status==='done'` 渲染）；store 层未清除旧图，属 §13.3 允许的「占位卡 + 不展示旧草稿」变体，见 N7。

### 3.6 机器审查 / 净化 / 渲染加固（§13.2.A / §3.4）

- `reviewSvgMarkup` + `SvgLayoutProbePort` 覆盖 §13.2.A 全部 5 项：非空元素数与 ≥15% 面积、330px 等效字号 ≥10px、越界 >2px 容差、`<text>` 重叠 >10% 较小框、内部 `#id` 引用存在性。
- 加固模式（实体解码后匹配）：`script`/SMIL 四标签/`<set>`/`<style>`/`foreignObject`/`iframe`/`embed`/`object`、`on*=`、`javascript:`、`data:text/html`、`data:image/svg+xml`、`url(`、裸 `href="#"`；外部 `<image href=http…>` 独立正则拦截。
- `SafeSvg` `FORBID_TAGS` 含 SMIL 全族 + `style`；`FORBID_ATTR` 仅 `style`，**未**把 `xlink:href` 加禁；内部 `<use href="#id">`/`xlink:href="#id">` 可用，外链/javascript 被第一道守卫拦截。

### 3.7 UI / i18n / 归档 v5

- 入口按钮在非完成态置灰（`disabled={busy}`）；生成中有「取消」；done 的「重新生成」「删除」走 Modal 二次确认（D8）；审核期间不渲染草稿；卡片 `max-height:380px`、横向不溢出（探针两视口 `measureOverflow` 均无溢出）。
- i18n `zh.ts`/`en.ts` 成对，各 41 个 `svg*` 键、无缺漏；§13.7.7 定案键名与中文文案一致；组件内无残留硬编码中文（仅注释含中文）。
- 归档 v5：`EXPORT_FORMAT_VERSION=5`、`MIN=3`；fragment `svg_illustration`；兼容读 v3/v4（缺键缺省）；单测覆盖带/不带 `reviewMeta`、在途/失败不写 svg 的往返。
- 待修：设置面板分组/顺序与 §13.7.7 不符（M4）；三个未定义 CSS 别名（M3）。

### 3.8 测试真实性核查

- 3 个新测试文件已通读：配置归一/clamp/旧字段忽略/base-cap 修正；流水线双池/递增/墙钟/审查超时只重审/continueReview/off-loop/零重试/坏 JSON/看门狗；纯函数解析/审查/提示词/归档往返/SSE 透传。
- 假时钟 `createManualTimer` 的用例在定时器触发时刻 advance 后断言，非假触发；但「持续 `onActivity` 喂活动重置看门狗」缺直接用例（N3）。
- 未发现假测试、绕过关键分支或注释掉的断言。

## 4. 假流探针与脚本真实性核查

- 链路：`r2-svg-probe.mjs` 自起静态服务指向 `web/dist`，第二个 `node:http` 服务在 `127.0.0.1:0` 监听 `/v1/chat/completions`；按 system prompt 含「审查者」区分 generator/reviewer，分别维护 `genRequests`/`reviewRequests` 计数并断言。浏览器走真实 `fetch` + 真实 SSE 解码链路，不是内部函数 mock。
- 交互纪律：种子/配置/只读断言用 `page.evaluate`；无 `el.click()`；存为卡片、两手动按钮、取消、复习「显示答案」、导入等均为真实 locator click。
- `configureTesting` 注入口：仅在归一化配置上覆写小超时/小墙钟，不落盘、不放宽用户 UI 区间、不禁用任何安全守卫；生产路径不调用。接缝挂在 `window.__svgJobs`（见 N6）。
- 探针覆盖场景与 §13.7.8 用例映射：

| §13.7.8 用例 | 探针/单测 | 复核结论 |
|---|---|---|
| 首包即 done 不二次请求模型 | 探针 ⑥ 重进会话 done 恢复、`genRequests` 不增；归档往返单测 | ✅ 通过 |
| 慢流持续喂活动不触发看门狗；死流静默触发 | 探针 ② 慢流过审 + 死流看门狗 failed；流水线看门狗单测 | ✅ 通过（持续喂活动路径缺直接用例，N3） |
| 取消立即停流、不置 failed、旧 done 保留 | 探针 ⑤ | ✅ store 保留；UI 旧图同屏展示见 N7 |
| 机器/AI 打回后修订放行 | 探针 ① 坏稿→修订→过审；打回单测 | ✅ 通过 |
| 审查预算耗尽后两手动按钮 | 探针 ④ 只重审（generator 不重画、reviewer+1）/ 放弃草稿重生成 | ✅ 通过 |
| 审查超时只重审不重画 | 探针 ③ generator 计数不变、reviewer+1；单测 | ✅ 通过 |
| 归档 v5 导出/导入往返不丢 | 探针 ① 下载→导入→done 恢复；归档往返单测 | ✅ 通过 |
| DOM 无禁标/on*/外链 | 探针 ① banned/onAttrs/extHref 全 0 | ✅ 通过 |

## 5. 截图审美复核（本人逐张 Read）

两视口 390×844 / 1280×800，按 §13.4 Checklist（布局、留白、对齐、可读性、配色克制、无重叠/裁切/横向滚动、草稿未闪现）逐张核对：

| 截图 | 画面实际状态 | 审美结论 |
|---|---|---|
| `shot1-done-meteo-390.png` | done，冷暖锋两色块 + 箭头 | ✅ 布局居中、文字白字可读、2 色克制；卡片留白充足 |
| `shot2-review-back-390.png` | 复习卡背面，问题/答案 + SVG | ✅ SVG 完整可见，无叠字/裁切 |
| `shot3-review-timeout-math-390.png` | 审查超时重试后 done，两三角形 | ✅ 蓝/绿两色、标签清晰；probe 上下文文案与图形学科错位属测试数据，非产品问题 |
| `shot4-failure-actions-phys-390.png` | 审查耗尽失败占位 + 两按钮 | ✅ 草稿未上屏；窄视口标题/状态换行偏挤但按钮未折行；见 M3（背景/文字别名未定义） |
| `shot5-cancel-keeps-old-390.png` | 取消后进度骨架 | ⚠️ 文件名标注「旧图保留」，画面 body 为空骨架、旧 done SVG 未同屏（见 N7）；状态仍显「生成中」快照 |
| `shot6-restored-390.png` | 重进会话 done 恢复 | ✅ 同 shot1，渲染一致 |
| `shot7-done-meteo-1280.png` | 宽视口 done | ✅ 无横向溢出，卡片/按钮正常 |
| `state-generating-390.png` | 生成中骨架 + 第 1 次尝试 | ✅ 骨架/进度条可见；右侧方块为停止按钮图标（圆角方块填充），非残缺图标 |
| `state-reviewing-390.png` | **画面仍显「生成中（第 1 次尝试）」**，非「审查中」 | ⚠️ 文件名/状态不符（N1），需确认 reviewing 快照是否下发到卡片 |
| `done-math-390.png` | 受控放行数学两三角形 | ✅ 清晰可读 |
| `settings-default-390.png` / `settings-default-1280.png` | 设置默认收起态 | ⚠️ SVG 区块在折叠线以下，截图未拍到默认 4 项；分组问题见 M4 |
| `settings-advanced-390.png` / `settings-advanced-1280.png` | 高级展开 | ⚠️ 可见项与 §13.7.7 默认/高级分组不符（M4）；高级首项在窄视口底部被裁切 |
| `settings-risk-390.png` | 关审查循环风险提示 | ✅ 风险文案展示；关循环后仍显「超时自动重置」开关（互不耦合，符合规格） |
| `real-2-math-390.png` / `real-2-math-1280.png` | 真实模型放行数学图 | ✅ 三角形 + 边长比例 + 说明框，信息密度偏高但无叠字/越界；SVG 720×900 纵向比例在卡片内完整展示 |
| `real-1-meteo-failed-390.png` / `real-1-meteo-failed-1280.png` | 未闭环，进度骨架 | ⚠️ 截图时仍「生成中」；与 summary `genAttempts=2` 快照轮次不一致（N1 同类） |
| `real-3-phys-failed-390.png` / `real-3-phys-failed-1280.png` | 未闭环，进度骨架 | ⚠️ 同上，summary `genAttempts=3`；画面未体现重试轮次 |

整体：放行 SVG 配色克制、无重叠/裁切/横向滚动，草稿未在任何放行截图闪现；主要视觉问题集中在未定义 CSS 别名（M3）与设置分组（M4）。

## 6. 真实模型回归独立复核（含 `openai.ts` thinking 处理核查）

### 6.1 执行者证据盘点

`work/r2-evidence/real-samples/summary.json`：模型 `deepseek-flash`，端点 `https://api.deepseek.com`，3 题 done 1、首轮通过 1（`2-math`，66.7s，评分 86，1 轮，SVG 落 `2-math.svg`）；`1-meteo` 状态 `generating`（170.5s，`genAttempts=2`，1 次 `ERR_ABORTED`）；`3-phys` 状态 `reviewing`（170.0s，`genAttempts=3`，3 次 `ERR_ABORTED`）。`real-run.log` 首轮 90.3s/90.3s 未闭环，`real-rerun.log` 170.5s/170.0s 仍未闭环。Key 仅由 `DEEPSEEK_API_KEY` 环境变量注入，证据/脚本/截图无明文 Key。

### 6.2 本人直连 API 对照复测

用 `source ~/.deepseek_env` 后，`node` 直连 `https://api.deepseek.com/v1/chat/completions`，模型 `deepseek-flash`，system/user 仿照 `svgPrompt.ts` 教学 SVG 提示词，仅打印汇总字节数、content 前 100 字与 usage，不打印 Key：

| 请求体 | 耗时 | reasoning 字符 | content 字符 | 首字 content | reasoning_tokens | completion_tokens |
|---|---|---|---|---|---|---|
| A. **不带 `thinking` 字段**（应用 OpenAI 线现状） | 20,860 ms | 10,428 | 2,804 | 18,893 ms | 6,072 | 7,218 |
| B. `thinking:{type:'disabled'}`（应用本应发送） | 2,933 ms | 0 | 3,187 | 211 ms | 0 | 1,322 |
| C. `enable_thinking:false`（DeepSeek 另一常见字段） | 27,842 ms | 14,597 | 2,831 | 25,646 ms | 8,521 | 9,649 |

结论：
- 该 OpenAI 兼容端点**确实识别 `thinking:{type:'disabled'}`**：B 思考链归零、首字 211ms、总耗时 2.9s；A 不带字段时走长思考链（6,072 reasoning tokens，首字延后到 18.9s）；C 的 `enable_thinking:false` 被忽略。
- **根因定位**：`web/src/services/chat/svgPorts.ts:57` 请求体已带 `thinking:{type:'disabled'}`，Anthropic 通道 `client.ts:150` 经 `JSON.stringify({...body, stream:true})` 透传；但 **OpenAI 兼容通道 `web/src/services/providers/openaiCodec.ts:91-95` 的 `buildOpenaiRequest` 只序列化 `model/messages/stream`，把 `thinking`（连同 `tools`/`safety_check`）丢弃**。因此走 OpenAI 线的 deepseek-flash 未禁用思考链，长 reasoning 挤占首字时间与阶段预算，复杂 SVG 题在阶段/看门狗超时窗口内拿不到 content，触发 `ERR_ABORTED` 重发，与 `1-meteo`/`3-phys` 两轮未闭环现象一致。
- 这不是「模型偶发只回 reasoning_content」的纯端点问题：应用请求体本来就该禁用 thinking，而 OpenAI 序列化把该字段剥掉了。属真实可修的产品缺陷（M1）。
- 脚本窗口问题：`r2-real-model.mjs` 默认 `R2_DEADLINE_MS=90000`、重跑 170s，短于默认生成首轮 180s；M1 修复后需用不短于默认阶段超时的窗口重跑 3 样例（N5）。

## 7. 必须修复项（REWORK）

### M1（must-fix）OpenAI 兼容通道丢弃 `thinking`，未禁用 deepseek-flash 思考链，真实模型回归未闭环

- 位置：`web/src/services/providers/openaiCodec.ts:91-95`（`buildOpenaiRequest` 请求体仅 `model/messages/stream`）；请求来源 `web/src/services/chat/svgPorts.ts:57`。
- 现象：OpenAI 线 `thinking:{type:'disabled'}` 被序列化丢弃；直连复测 A 长思考链 6,072 reasoning tokens / 首字 18.9s，B 禁用后 0 reasoning / 首字 0.21s。R2 真实回归 3 题仅 1 题闭环，`1-meteo`/`3-phys` 停滞在思考链/超时重发，§13.6 真实模型验证门禁**未通过**。
- 修复要求：
  1. `buildOpenaiRequest` 在 `body.thinking` 存在时把该字段序列化进请求体（核对其他 OpenAI 兼容端对未知字段的容忍度，必要时按端点类型决定保留/剥离；`tools`/`safety_check` 按需）；保持 Anthropic 通道现有透传行为不变。
  2. 补一条单测：OpenAI 请求体携带 `thinking:{type:'disabled'}`，断言线上 JSON 含该字段。
  3. 修复后用不短于默认阶段超时的窗口重跑 `r2-real-model.mjs` 3 样例，更新 `summary.json` 与截图；首包通过率、轮次、评分如实落盘。
- 验收：3 题至少与受控假流一致的可闭环表现；deepseek-flash 请求体不含长 reasoning 挤占（usage `reasoning_tokens` 趋零或符合预期）。

### M2（must-fix）`filterOnly` 安全过滤徽标只取内存 job，刷新后丢失持久化状态

- 位置：`web/src/components/learning/SvgIllustrationCard.tsx:124`：`(job?.reviewMeta?.attempts ?? 1) === 0`。
- 问题：off-loop 放行图持久化 `reviewMeta.attempts=0`，但组件在无在途 job（刷新/重进会话）时 `job` 为 `undefined`，`?? 1` 判为非过滤态，「仅安全过滤（未启用审查循环）」徽标丢失。`types/schema/toArchive/toLocal` 已持久化 `reviewMeta`，UI 未读。
- 修复要求：以 `illustration?.reviewMeta?.attempts` 为准（在途 job 快照仅作覆盖），刷新后 off-loop 徽标仍在；补一条组件/纯函数级断言覆盖「无 job、illustration.reviewMeta.attempts=0」场景。

### M3（must-fix）三个未定义 CSS 别名，违反 §13.4「只引用已定义变量」

- 位置：
  - `web/src/components/learning/SvgIllustrationCard.module.css:11`（`--dsw-alias-bg-raised` 卡片背景）、`:84`（`--dsw-alias-bg-hover` 骨架）；
  - `web/src/components/learning/CardsPolicySetting.module.css:41-42`（`--dsw-alias-bg-raised`、`--dsw-alias-text-primary` 输入框背景/文字）。
- 核查：`theme.css` light/dark 与 `web/dist` 产物内均**无**这三个别名定义；`bg-raised`/`text-primary`/`bg-hover` 在全源码无定义。未定义变量落到 `background: transparent`、`color: inherit`、骨架透明，深色主题下有卡片穿透/文字对比度风险。
- 修复要求：映射到既有已定义别名（卡片背景 `--dsw-alias-bg-layer-2`、主文字 `--dsw-alias-label-primary`、骨架/悬停 `--dsw-alias-interactive-bg-hover`），或在 `theme.css` 补定义并同时核对 light/dark；修后两主题截图复核卡片底色、输入框文字、骨架条可见。

### M4（must-fix）设置面板默认/高级分组与 §13.7.7 定案不符

- 位置：`web/src/components/learning/SvgLoopPolicySetting.tsx:60-68`（`DEFAULT_NUMBERS` / `ADVANCED_NUMBERS`）。
- 问题：§13.7.7 默认可见 4 项为「审核者把关循环 / 超时自动重置 / 最大审查轮次 / 首轮生成超时（180）」；实现把「超时重置总次数上限」放进默认、「首轮生成超时」放进高级；高级 8 项顺序（墙钟→看门狗→生成首轮→生成步长→生成封顶→审查首轮→审查步长→审查封顶）也与定案顺序（生成步长→生成封顶→审查首轮→审查步长→审查封顶→超时重置→看门狗→全局最长）不一致。
- 修复要求：按 §13.7.7 重排默认 4 项与高级 8 项的归属与顺序；范围/默认值与 `cardPolicy.ts` 区间一致；更新 390/1280 两视口设置截图。

## 8. Nit（不阻塞，建议随 M 项一并处理）

- **N1** `state-reviewing-390.png` 画面状态为「生成中」而非「审查中」，文件名/状态不符；`real-1/3-phys` 失败截图也存在画面轮次与 summary `genAttempts` 不一致。请确认 reviewer 阶段快照 `status='reviewing'` 是否正确下发到卡片（`statusLabel` 已判断 reviewing，但截图未体现），并核对探针采样时机。
- **N2** 审查循环关闭路径仍在 `reviewSvgMarkup` 强制 viewBox 存在性/宽高比；§13.7.6 把 viewBox 审美项列入 off-path 跳过范围，仅安全底线/外链/外部 image 拦截保留。请确认是否有意收紧；若按规格 off-path 应跳过 viewBox 审美项，需相应调整。
- **N3** 看门狗「持续 `onActivity` 喂活动重置」缺直接假时钟用例：现有用例只喂一次后静默，建议补一条周期喂活动、推进 <stall 不触发、再超 stall 才触发的用例。
- **N4** `work/r2-evidence/r2-roundtrip.zip` 为探针导出往返残留（已脱敏），建议不提交或加入 `.gitignore`；`*.log` 已被忽略。
- **N5** 真实模型脚本 `R2_DEADLINE_MS` 默认 90s、重跑 170s，短于默认生成首轮 180s；M1 修复后用足够窗口重跑，避免把探针提前放弃误判成模型超时。`docs/handoff.md` §0.3 当前把两题未闭环归因于「模型/端点侧限制」，该归因与本次直连复测结论不符（根因是 OpenAI 序列化丢 `thinking`），修复后需同步改写该段。
- **N6** `window.__svgJobs` 测试接缝暴露在生产 `window`（`svgJobStore.ts:250-252`）；建议生产构建摘除或加 `import.meta.env` 守卫，避免注入口被页面内任意脚本调用。
- **N7** 旧 done 图在重生成/失败态仅 store 保留、UI 同屏隐藏；请确认 owner 选择的是 §13.3「占位卡 + 不展示旧草稿」变体，并在实现说明中写明；若要求重生成期间同屏保留旧图，需在卡片层补旧图兜底渲染。
- **N8** `svgPolicyReviewLoopHint` 键疑似未被组件使用（风险行用的是 `svgPolicyReviewLoopRisk`）；核对是否为死键，避免 i18n 冗余。
- **N9** `provider_error` 为 §13.7.5 五码之外的表外非超时错误码，行为已确认不扣池/不自动重发/不打回 generator；建议在规格或实现说明中补登该码与文案，防止后续归类混淆。
- **N10** SVG 入口按钮 `disabled={busy}`，`busy` 来自父级 `streaming`（`MessageList.tsx:199/209`），即仅流式中置灰；stopped/error/pending 非完成态未单独置灰，与既有存卡按钮约定一致。请确认 §13.4「非完成态置灰」是否要求覆盖这些状态；若需要，应按 `message.status` 补充禁用条件。

## 9. 未完成/遗留事项

- 真实模型回归在 M1 修复前**不能判通过**：当前 1/3 闭环，且根因是 OpenAI 序列化丢 `thinking`，需修复后重跑并更新证据。
- 真机项未在本次沙箱覆盖：WebView `file://` 下 SVG 渲染/网络/成卡、后台冻结续流、真机交互与叠字/越界核查（沿用既有待真机清单，沙箱无头探针不能替代真机）。

---

# 第 2 轮复审记录（2026-12-30，同一独立审核者本人复跑）

- 复审对象：同一 worktree `/home/user/Doubao/chats/729305557991426/wt-r2`，分支 `feat/r2-svg-loop`，未改动产品代码/测试/探针断言，未执行 `git add`/`commit`/`push`。
- 复跑前证据已备份在 `/tmp/r2-r2-backup/`（probe-report.json、summary.json、2-math.svg、3-phys-draft.svg、两个 log），用于对照执行者自报真实性。
- 复核口径：第 1 轮 M1–M4 逐条核验；执行者两处自行调整（`url(` 口径、off-loop 审查函数）与 N1/N7/N6 改动单独定性；门禁、探针、壳门禁、APK 哈希由本人重新执行；23 张截图逐张 Read。

## 10.1 门禁复跑实测（本人亲自执行，退出码实测）

### 10.1.1 Web 四门禁（`wt-r2/web/`）

| 命令 | 退出码 | 实测结果 |
|---|---|---|
| `pnpm type`（`tsc -p tsconfig.json`） | **0** | 无类型错误 |
| `pnpm lint`（oxlint） | **0** | **0 warning / 0 error**，239 文件 |
| `pnpm test`（`node --test test/*.test.ts`） | **0** | **# tests 340 / # pass 340 / # fail 0**（执行者自报 340，一致；较第 1 轮 335 新增 5 例） |
| `pnpm build`（rspack + licenses 归集） | **0** | Rspack compiled successfully；`web/dist` 286 个产物，许可证归集完成 |

### 10.1.2 假 SSE Playwright 无头探针

- 命令：`node work/r2-svg-probe.mjs`（PLAYWRIGHT/CHROMIUM 路径用 `_lib.mjs` 默认值）→ **退出码 0**，stdout 末行「无头探针全部通过」。
- 产出 `work/r2-evidence/probe-report.json`：**32 项 `checks` 全部 `ok:true`，`errors: []`，`screenshots: 7`**；与备份报告逐项 `diff` 完全一致（check 数量、名称、结果均相同），证据可复现、未被篡改。
- 探针断言与第 1 轮一致，未新增计算样式断言；既有「卡片计算底色非透明、文字色已解析」断言（`getComputedStyle` 读 `backgroundColor/color`，拒绝 `transparent`/`rgba(0,0,0,0)`）真实有效，正好覆盖 M3 未定义别名落透明底色的情形。

### 10.1.3 Android 壳门禁

| 命令 | 退出码 | 实测结果 |
|---|---|---|
| `source work/android-build-env.sh && bash work/sync-web-to-shell.sh` | **0** | 286 个文件同步到 `shell-android/app/src/main/assets/web/`，清单 286 |
| `node work/verify-shell-web.mjs` | **0** | dist 286 = assets 286，哈希逐文件一致；许可证随产物分发 |
| `node --test work/verify-android-webview.mjs` | **0** | **7 通过 / 0 失败** |
| `./gradlew :app:assembleDebug :app:lintDebug --no-daemon` | **0** | BUILD SUCCESSFUL；lint **0 error / 1 既有 Warning**（`SetJavaScriptEnabled`，`MainActivity.java:73`，R1 既有） |

APK 复核（本人重算）：
- `shell-android/app/build/outputs/apk/debug/app-debug.apk`：**2,880,084 bytes**，sha256 `9527bc3093788ca409d169e35e5e2b4653a446c0af76b0ec9da432bbc9584cd1`，与执行者自报一致。
- `deliver/chat-app-debug.apk` 与构建产物同哈希、同字节数。
- APK 内 `assets/web/index.html` 与主 bundle `static/js/main.98914dcf.js` 的 sha256 与 `web/dist`、`assets/web` 三方逐字节一致（已解压比对），APK 内嵌当前源码产物。
- 壳 Java `saveBinaryFile` 等本轮零改动；`web/package.json`、`web/pnpm-lock.yaml` 无 diff，无新增运行时依赖。

## 10.2 M1–M4 逐条复核结论

### M1（第 1 轮 must-fix）：**已修到位**

- `web/src/services/providers/openaiCodec.ts:89-96`：payload 仅序列化 `model/messages/stream`；**仅当 `body.thinking` 存在**时 `payload.thinking = body.thinking`；`tools`/`safety_check` 仍不跨通道下发（注释明示按 ADR-005）。
- 请求来源确为 disabled：`web/src/services/chat/svgPorts.ts:57` 与 `web/src/learning/storage/providerCardAiComposer.ts:36` 均带 `thinking:{type:'disabled'}`。
- Anthropic 线 `web/src/services/api/client.ts:150` 仍为 `JSON.stringify({ ...body, stream: true })` 原样透传，本轮未改。
- 单测 `web/test/providersCodec.test.ts`：① 携带 `thinking:{type:'disabled'}` 时请求体 JSON 含该字段；② `thinking: undefined` 时请求体不含该字段。两例均实跑通过。
- 遗留小项：现有断言未显式断言 `tools`/`safety_check` 不出现在 OpenAI payload（代码行为正确，缺一条反例断言，非阻塞）。

### M2（第 1 轮 must-fix）：**已修到位**

- 新增 `web/src/services/chat/svgContent.ts`：`svgFilterOnlyAttempts(illustration, liveAttempts)` 取值顺序为 `liveAttempts ?? illustration?.reviewMeta?.attempts ?? 1`；`isSvgFilterOnly` 仅在 `status==='done'` 且 attempts=0 时判安全过滤。
- `SvgIllustrationCard.tsx` 改为 `isSvgFilterOnly(illustration, job)`，在途 job 快照覆盖持久化值。
- 单测 `svgLoopPure.test.ts:162-173` 覆盖：无内存 job + 持久化 `attempts=0` → true；`attempts=1` → false；在途 job 快照覆盖；failed / done 无 reviewMeta → false。覆盖了「job undefined + 持久化 attempts=0」场景。

### M3（第 1 轮 must-fix）：**已修到位**

- 全 grep 确认旧别名 `--dsw-alias-bg-raised` / `--dsw-alias-text-primary` / `--dsw-alias-bg-hover` 在 `web/src` 与 `web/dist` 均**零匹配**。
- 新引用别名 `--dsw-alias-bg-layer-2`、`--dsw-alias-label-primary`、`--dsw-alias-label-secondary`、`--dsw-alias-border-l2`、`--dsw-alias-bg-skeleton`、`--dsw-alias-interactive-bg-hover` 均在 `web/src/app/theme.css` light（120–147 行段）/ dark（171–198 行段）双主题各有定义；学习组件引用的其余别名（`bg-base`/`brand-primary`/`brand-text`/`state-error-primary`）也均有双主题定义。
- 深色卡片截图 `real-2-math-dark-390.png`：卡片底色/文字色已解析，未见穿透或文字不可读（详见 §10.5）。

### M4（第 1 轮 must-fix）：**代码侧已修到位；截图证据不足（见 R2-M2）**

- `SvgLoopPolicySetting.tsx`：TOGGLES = [审核者把关循环, 超时自动重置]；DEFAULT_NUMBERS = [最大审查轮次, 首轮生成超时]；ADVANCED_NUMBERS 顺序 = 生成步长 → 生成封顶 → 审查首轮 → 审查步长 → 审查封顶 → 超时重置上限 → 流静默看门狗 → 全局最长时长，与 §13.7.7 默认 4 项 / 高级 8 项归属和顺序逐条一致。
- 默认值与区间与 `cardPolicy.ts` 一致：3 / 180 / 60 / 600 / 120 / 30 / 240 / 4 / 60 / 900；8 个高级 i18n 键在 `zh.ts`/`en.ts` 成对存在。
- **问题**：两张 `settings-advanced-*.png` 中折叠面板虽已展开，但高级 8 项只有第 1 行（生成超时递增步长 60）在弹窗底边露出，其余 7 项未入画；390/1280 两视口均如此（详见 §10.5、R2-M2）。

## 10.3 执行者自行调整核查

### 10.3.1 `url(` 守卫口径放宽（**偏离 §3.4 字面验收口径，判 must-fix R2-M1**）

- 现状：`web/src/learning/services/svgSanitize.ts:44` 正则由 blanket `/url\(/i` 改为 `/url\(\s*["']?\s*(?!#)/i`，放行内部 `url(#id)`，拦截非 `#` 开头的外部/伪协议 `url(...)`；`href` 同时由基线 `/href\s*=\s*["']\s*#/i` 收窄为仅拒绝裸 `href="#"`，放行 `<use href="#id">`/`xlink:href="#id">`。
- 规格对照：
  - §3.4 定案表（plan 行 138）：`CSS 载荷` 明确 `/<style\b/i`、`/url\(/i` 新增禁用；§13.6 行 432、§13.7.6 行 568 的单测/守卫清单仍把 `url(` 列为强制拦截模式。
  - 规格内部引用口径：行 382 把 `<use href="#id">`/`url(#id)` 列为「引用完整性检查」对象，行 570 把该存在性检查列入 off-loop 跳过项；spec 行 119 明确不全禁 `xlink:href` 以免误伤 `<use xlink:href="#id">`。即规格对 **href** 有明确内部引用豁免，但对 **url()** 未在定案表中给出同样的豁免字面。
- 绕过面实测（本人用 node 逐条验证）：
  - `url(#arrow)`、`url( "#arrow" )`、`url("#arrow")`、`url('#arrow')` 被放行；
  - `url(https://e.com/f.png)`、`url('javascript:alert(1)')`、`url(%23id)`（百分号编码）、`url(data:image/svg+xml;base64,...)` 均被拦截；
  - 实体在匹配前先解码（`&#x23;` 转 `#`）；`data:text/html`/`data:image/svg+xml` 模式仍在；外部 `<image href="http(s)://">` 由 `EXTERNAL_IMAGE_PATTERN` 独立拦截。
  - 残留空隙（与第 1 轮前版同款，非本轮新增）：`url (`（token 与括号间有空格）不被 `/url\(/` 命中；第二道 DOMPurify 仍在，但未对 presentation 属性 `fill="url(...)"` 做 URI 校验。
- 判定：**未发现直接的外部资源/伪协议绕过**，外部 url() 仍被拦截，安全风险等级低；但该收窄**偏离 §3.4/§13.6/§13.7.6 的字面验收口径**。且生成者提示词（`svgPrompt.ts:38-39`）已明确禁止 `url(…)`、渐变、滤镜引用，合法产物本就不需要 `url(#id)` 标记引用，豁免在本业务契约内无实际用途。处理要求见 R2-M1。

### 10.3.2 N2 off-loop 安全审查函数（**符合 §13.7.6**）

- `web/src/learning/services/svgReview.ts` 新增 `reviewSvgSafetyMarkup`：跑 `parseSvgIllustration` 闭合校验 + 256KB 上限 + `securitySvgGuard`（脚本/SMIL/`style`/事件属性/伪协议/外链图片全保留）；**跳过** viewBox 存在性、宽高比审美项与引用/布局探测。
- 开循环仍走 `reviewSvgMarkup`（含 viewBox 与 0.5–2.4 比例）；`svgPipeline.ts:209` 按 `cfg.svgReviewLoopEnabled` 分流。外部 `<image>`/外部资源底线在关路径仍强制拦截，符合 §13.7.6 两栏划分。
- 单测 `svgLoopPure.test.ts:106-115` 覆盖：无 viewBox 安全 SVG 在关路径放行、开路径拒绝；安全底线仍拦截脚本/外链/非闭合。

### 10.3.3 N1/N7 状态回调与旧图同屏（**未发现死循环/闭包陈旧问题，旧图透明度协调**）

- `svgPipeline.ts` 增 `onUpdate` 回调，状态/轮次/阶段变化时 emit；`svgJobStore.ts:128-131` 收到后仅 `emit()`，无多余状态写入。
- `svgJobStore.ts` 新增 `viewCache` + `snapshotEqual`：`getSnapshot(messageId)` 先按 34 字段构造快照，与缓存快照做等值比较（status/reason/startedAt/genAttempt/reviewAttempt/pools/timeoutResets/hasDraft/stageLabel/reviewMeta 引用/configSnapshot 引用），等值返回旧引用，不等值才落新缓存。`useSyncExternalStore` 要求的 getSnapshot 引用稳定性已满足；订阅回调闭包只捕获 `messageId`，无闭包陈旧问题；`removeJob` 同步清 `viewCache`。
- 旧图兜底：`SvgIllustrationCard.tsx` 在 generating/reviewing/revising 期间，若有上一版 done 图走 `styles.bodyOld`（`opacity: 0.4`，`max-height:380px`、`overflow:hidden`）同屏保留；无旧图才显骨架。截图 `shot5-cancel-keeps-old-390.png` 证实旧三角形以 0.4 透明度淡显，与进度条同屏协调，无旧图被骨架抹除问题。
- 状态文案三态已核：`statusLabel` 按 reviewing →「审查中」；非 reviewing 且 genAttempt>1 →「审查未通过，修订中」；否则「生成中（第 N 次尝试）」；超时重置单独显「超时重置中（已用 m/上限）」。

### 10.3.4 N6 `window.__svgJobs` 门控（**有效**）

- `svgJobStore.ts:276-282`：仅当 URL `search` 含 `svgE2e=1` 或 sessionStorage `svgE2e=1` 时才挂出 `window.__svgJobs`；普通加载不暴露。探针/截图脚本均经 `index.html?svgE2e=1` 进入（`r2-svg-probe.mjs:315`、`r2-shots.mjs:111/149/174`、`r2-real-model.mjs:134/206`）。普通新标签页无 sessionStorage 标记，不进入门控。

## 10.4 真实模型回归证据复核

### 10.4.1 summary.json 实测（`work/r2-evidence/real-samples/summary.json`，与备份 diff 一致）

模型 `deepseek-flash`，端点 `https://api.deepseek.com`；total 3 / done 1 / firstPass 1 / firstPassRate 0.33 / totalElapsedMs 40692ms。

| 样例 | 终态 | reason | 耗时 | genAttempts | reviewAttempts | score | 说明 |
|---|---|---|---|---|---|---|---|
| 1-meteo | failed | `review_rejected_exhausted` | 19.080s | 3 | 1 | null | 3 份草稿均被机器解析/守卫拒绝（issues：「非完整闭合 SVG 或超过 256KB」），**未进入 AI 审查**；`svgSaved=false`，无草稿落盘 |
| 2-math | done | — | 9.057s | 1 | 1 | 88 | 首轮通过，脱敏 SVG 落 `2-math.svg`，两视口 + 深色截图 |
| 3-phys | failed | `review_rejected_exhausted` | 12.555s | 3 | 1 | null | 8 条 AI 审查意见（斜面几何/力方向/摩擦力/配色等），打回至审查耗尽；`svgSaved=false`，草稿留存 `3-phys-draft.svg` |

- 终态 reason 均为 `review_rejected_exhausted`，**不是** `provider_error`/超时；`pageErrors` 为空。
- `netFailures` 均为 `https://api.deepseek.com/v1/chat/completions net::ERR_ABORTED`：对应流水线阶段 AbortController 在进入下一阶段/下一轮时中止前一在途请求；`2-math` 放行样本同样记录 3 条 aborted，属链路中止事件，非网络故障。该项仍建议真机复核后台续流与请求中止行为。

### 10.4.2 `reviewAttempts` 计数口径（口径说明，非统计 bug）

- 流水线 `job.reviewAttemptForCurrentDraft`：打回重画时 `rejectFlow` 重置为 1（`svgPipeline.ts:117`）；仅审查超时重审时 +1（:147）；`reviewMeta.attempts` 写入该值（:278）。
- `r2-real-model.mjs:174` 的 `reviewAttempts` 读取 `illustration.reviewMeta.attempts`，即**当前草稿的审查轮次**，不是 AI reviewer 累计调用次数。
- 故 `genAttempts=3 / reviewAttempts=1` 表示 3 份生成草稿、每份各被审查一次；1-meteo 的 3 份草稿在机器层即被拒、未产生 AI 调用。该字段名容易被误读为「AI 审查总次数」，建议在实现说明/文档中注明口径（非阻塞；若要反映总调用数，需在 pipeline 另存累计计数）。

### 10.4.3 是否满足 §13.6 真实回归门禁

- §13.6（行 435）：跑 3 个真实教学问题（大气/数学/物理各一），跑通后台生成→审查（自然发生的修订）→放行落库，统计首轮通过率/平均轮次/耗时，保存脱敏样例；plan 行 322 同时要求「不把模型偶发格式失败混同为代码 bug，也不把单次通过当质量上限，生成内容质量由 owner 过目」。
- 复核结论：3 个真实样本均真实走通「生成 → 机器/AI 审查 → 打回修订 → 终态」闭环，首轮通过率、逐样本耗时、逐样本轮次已落盘，1 份脱敏放行样例留存；2/3 被审查耗尽属于模型输出质量（非闭合 SVG、几何/受力方向偏差），流水线按设计正确收口到 `review_rejected_exhausted`。**据此判定：如实记录真实驳回已满足本轮「真实回归如实汇报」门禁，不要求在本轮补跑通过率**；但有两项如实记录的缺口：
  1. summary 未给「平均轮次」聚合字段（逐样本 `genAttempts` 已有，可推导），建议补聚合口径；
  2. 1-meteo 3 份草稿均未闭合，说明生成提示词对「完整闭合 SVG」的约束可再强化，留待后续提示词/几何引导优化，不作为本轮阻塞项。

### 10.4.4 草稿 SVG 提交纪律（精确排除清单）

- `work/r2-evidence/real-samples/3-phys-draft.svg` 为**未放行草稿**，**不得**作为放行样例提交 git；`1-meteo-draft.svg` 不存在（草稿未落盘）。建议在 `.gitignore` 增 `work/r2-evidence/real-samples/*-draft.svg`，或提交时显式排除。
- `2-math.svg` 已扫描：无 `url(`/`javascript:`/`<script`/`<style>`/`<animate`/`data:image` 命中。

## 10.5 截图矩阵复核（本人逐张 Read，23 张）

| 截图 | 实际画面 | 结论 |
|---|---|---|
| `state-generating-390.png` | 「生成中（第 1 次尝试）」骨架 + 进度条 | ✅ |
| `state-reviewing-390.png` | 卡片状态为「审查中」（不再是生成中） | ✅ N1 修复 |
| `state-revising-390.png` | 「审查未通过，修订中」 | ✅ 三态完整 |
| `real-2-math-390.png` | 两三角形 + 边长比例 + 三说明框，标签 A/B/C/D/E/F 清晰，无叠字/越界 | ✅ 可读，信息密度偏高但可接受 |
| `real-2-math-1280.png` | 宽视口完整，无横向溢出，对齐正常 | ✅ |
| `real-2-math-dark-390.png` | 深色卡片底色/文字已解析；SVG 自身白底矩形在深色卡内呈浅色内框，属模型输出固定底色，非 R2 代码缺陷，记录为已知观察 | ✅（观察项） |
| `real-1-meteo-failed-390.png` | 失败占位 + 「多次审查未通过」+「重新生成」单按钮（无有效草稿，不提供保留草稿重审） | ✅ 与 `hasDraft` 逻辑一致 |
| `real-3-phys-failed-390.png` | 失败占位 + 两按钮「只重试审查（保留草稿，不重画）」「放弃草稿，重新生成」 | ✅ |
| `real-1-meteo-failed-1280.png` / `real-3-phys-failed-1280.png` | **宽视口未渲染失败卡片**（仅消息正文 + 操作图标） | ⚠️ 见 10.5.1 |
| `settings-default-390.png` / `settings-default-1280.png` | 默认 4 项（两开关 + 最大审查轮次 3 + 首轮生成超时 180）同框可见，高级折叠 | ✅ |
| `settings-advanced-390.png` / `settings-advanced-1280.png` | 高级面板展开，但仅第 1 行（生成步长 60）露边，**其余 7 项未入画** | ⚠️ 证据不足，见 R2-M2 |
| `settings-risk-390.png` | 关审查循环风险文案显示；超时自动重置开关保持勾选，两开关互不耦合 | ✅ |
| `shot1-done-meteo-390.png` / `shot6-restored-390.png` | 放行两色块，重进会话恢复一致 | ✅ |
| `shot2-review-back-390.png` | 复习卡背面 raw-svg 面可见 SVG | ✅ |
| `shot3-review-timeout-math-390.png` | 审查超时重试后放行两三角形 | ✅ |
| `shot4-failure-actions-phys-390.png` | 采样停在「审查未通过，修订中」中间态骨架，失败两按钮未在本帧入画（探针 DOM 断言已证两按钮存在） | ⚠️ 中间态截图，非缺陷；建议补一张终态失败占位帧 |
| `shot5-cancel-keeps-old-390.png` | 取消后旧 done 图 0.4 透明度同屏保留，状态「已取消，可重新生成」 | ✅ N7 修复 |
| `shot7-done-meteo-1280.png` | 宽视口放行无溢出 | ✅ |
| `done-math-390.png` | 受控放行两三角形，清晰可读 | ✅ |

### 10.5.1 宽视口失败卡片缺失（脚本种子侧，非产品缺陷）

- 宽视口由 `r2-real-model.mjs` 新建 context、重新 seed IDB：`seedSession` 仅在 `priorSvg` 存在时写入 `svgIllustration`；失败样本无 svg，种子会话不带 failed 记录，重载后无在途 job、无持久化 illustration，卡片解析为 `none` 隐藏。真实 App 重载同一会话时，`persistFailed` 已把 `{status:'failed', generatedAt}` 落 IDB，失败态不丢。
- 定性：截图证据缺口（宽视口失败态未在 1280 帧体现），非产品代码缺陷；建议补跑时把 failed 记录一并 seed 进宽视口会话，或在报告中注明宽视口失败态仅由 390 帧佐证。

## 10.6 第 2 轮 must-fix

### R2-M1（must-fix）`url(` 守卫口径回到 §3.4 字面口径，或显式 ADR 豁免

- 现状：`svgSanitize.ts:44` 放行 `url(#id)` 内部引用，偏离 §3.4 行 138 `/url\(/i` 与 §13.6/§13.7.6 清单。
- 二选一：
  1. **回到 blanket 拦截**：正则恢复为 `/url\(/i`（实体解码后匹配），同步调整 `svgLoopPure.test.ts:92` 依赖内部 `url(#arrowRed)` 的放行用例（改为不含 `url()` 的合法 SVG）；外部/伪协议/外链 image 拦截保持不变；或
  2. **显式授权豁免**：在 `docs/decisions.md` 补一条 ADR，明确「守卫允许局部 `#id` 片段引用、仅拦截外部/伪协议 url()」，并把 §3.4 行 138、§13.6 行 432、§13.7.6 行 568 的字面表述同步改为该口径；单测补 `url(#id)` 放行、`url(https:…)`/`url('javascript:…')`/`url(%23id)` 拦截三组反例。
- 附带要求：评估 `url (`（token 与括号间空格）空隙，必要时正则允许 `\s*` 在 `url` 与 `(` 之间；不得放宽到放行外部协议。

### R2-M2（must-fix）高级设置截图补全：8 项 + 开关状态同框入画

- 现状：`settings-advanced-390.png` / `settings-advanced-1280.png` 只拍到高级第 1 行，违反 §13.7.7「高级折叠 8 项按顺序」的截图验收口径。
- 要求：调整 `r2-shots.mjs`（或等价截图步骤），展开「高级超时参数」后把弹窗内容滚动到底部（或对 `<details>` 元素做元素截图），使 390×844 与 1280×800 两视口下高级 8 项（生成步长/生成封顶/审查首轮/审查步长/审查封顶/超时重置上限/看门狗/全局最长）的标签、数值与默认值全部入画、无横向裁切；默认 4 项与高级首帧在同一张收起态截图中保持完整。
- 补充：`shot4-failure-actions-phys-390.png` 补采一张终态失败占位帧（两按钮可见）；宽视口失败样本按 10.5.1 把 failed 记录 seed 后重截 1280。

## 10.7 第 1 轮 N 项复核状态

| 项 | 第 2 轮状态 |
|---|---|
| N1 审查中状态未下发 | ✅ 已修（`state-reviewing` 帧确为「审查中」；`onUpdate` 快照到位） |
| N2 off-loop 仍强制 viewBox 审美项 | ✅ 已修（`reviewSvgSafetyMarkup` 跳过 viewBox/比例，安全底线保留） |
| N3 看门狗持续喂活动缺直接用例 | ✅ 已补（`learningSvgReviewPipeline.test.ts:419` 周期喂活动多次重置、停喂后超 stall 才触发） |
| N4 探针 zip 残留 | ✅ 已处理（`.gitignore` 增 `work/r2-evidence/*.zip`） |
| N5 脚本窗口 / handoff 归因 | ✅ 已修（handoff §0.3 已改写为 OpenAI 序列化丢 `thinking` 根因；真实回归窗口按本轮实际耗时跑通） |
| N6 `window.__svgJobs` 裸暴露 | ✅ 已修（`?svgE2e=1`/sessionStorage 门控） |
| N7 旧图同屏隐藏 | ✅ 已修（0.4 透明度 `bodyOld` 同屏保留） |
| N8 `svgPolicyReviewLoopHint` 死键 | ✅ 已消除（卡片 filterOnly 徽标使用该键） |
| N9 `provider_error` 表外码 | 非阻塞：行为已确认不扣池/不重发/不打回；建议在规格/实现说明补登该码与文案 |
| N10 入口按钮仅 streaming 置灰 | 遗留非阻塞：`disabled` 仍仅随 `busy`（streaming）；stopped/error/pending 未单独置灰，与既有存卡按钮约定一致，待 owner 确认是否需按 `message.status` 补条件 |

## 10.8 第 2 轮精确提交清单（供执行者提交时对照，审核者未执行 git add）

**应提交**：

- 源码（tracked 修改）：`.gitignore`、`docs/handoff.md`、`web/src/components/learning/CardsPolicySetting.module.css`、`SafeSvg.tsx`、`web/src/components/messages/AssistantMessage.tsx`、`web/src/components/settings/SettingsDialog.tsx`、`web/src/i18n/en.ts`、`zh.ts`、`web/src/learning/services/cardPolicy.ts`、`cardService.ts`、`policySettings.ts`、`svgSanitize.ts`、`web/src/services/api/client.ts`、`sse.ts`、`web/src/services/chat/history/format.ts`、`schema.ts`、`toArchive.ts`、`toLocal.ts`、`learningHook.ts`、`store.ts`、`types.ts`、`web/src/services/providers/index.ts`、`openai.ts`、`openaiCodec.ts`。
- 源码（新文件）：`web/src/components/learning/SvgIllustrationCard.tsx`、`SvgIllustrationCard.module.css`、`SvgLoopPolicySetting.tsx`、`web/src/learning/ports/svgLayoutProbe.ts`、`web/src/learning/services/svgReview.ts`、`web/src/services/adapters/svgLayoutProbeBrowser.ts`、`timer.ts`、`web/src/services/chat/svgContent.ts`、`svgJobStore.ts`、`svgJobTypes.ts`、`svgPipeline.ts`、`svgPorts.ts`、`svgPrompt.ts`。
- 测试：`web/test/historySchema.test.ts`、`providersCodec.test.ts`、`learningSvgLoopConfig.test.ts`、`learningSvgReviewPipeline.test.ts`、`svgLoopPure.test.ts`。
- 脚本：`work/r2-svg-probe.mjs`、`work/r2-shots.mjs`、`work/r2-real-model.mjs`、`work/r2-real-restore-shot.mjs`。
- 脱敏证据：`work/r2-evidence/probe-report.json`、`work/r2-evidence/real-samples/summary.json`、`work/r2-evidence/real-samples/2-math.svg`、`work/r2-evidence/shots/*.png`（23 张）。
- 文档：`docs/review/r2-implementation-notes.md`、本报告 `docs/review/r2-independent-review.md`。

**不应提交**：

- `work/r2-evidence/real-samples/3-phys-draft.svg`（未放行草稿，建议 `.gitignore` 增 `*-draft.svg`）；
- `work/r2-evidence/r2-roundtrip.zip`（已被 `*.zip` 忽略）；
- `work/r2-evidence/real-run.log`、`real-rerun.log`（已被 `*.log` 忽略）；
- 任何 `DEEPSEEK_API_KEY`/`Authorization`/`sk-` 凭据（已 grep 确认源码/证据/截图无明文 Key）。

## 10.9 遗留与待真机

- 本轮 R2-M1（url 口径）、R2-M2（高级截图补全）完成并复审通过后，R2 前端/沙箱门禁方可判 PASS；真机项（WebView `file://` SVG 渲染/网络/成卡、后台冻结续流、真机叠字/越界、请求中止与续流）仍不在沙箱覆盖范围，沙箱无头探针不能替代真机。

---

# 第 3 轮复审记录（2026-12-30，同一独立审核者本人复跑）

- 复审对象：同一 worktree `wt-r2`，分支 `feat/r2-svg-loop`；未改产品代码/测试/探针断言，未执行 `git add`/`commit`/`push`。
- 本轮范围：核验第 2 轮两项 must-fix（R2-M1 url 口径、R2-M2 高级截图补全）与草稿/zip gitignore 排除；门禁、探针、壳门禁、APK、截图全部本人复跑/亲看。

## 11.1 门禁复跑实测（退出码实测）

| 命令 | 退出码 | 实测结果 |
|---|---|---|
| `pnpm type` | **0** | 无类型错误 |
| `pnpm lint` | **0** | **0 warning / 0 error**，239 文件 |
| `pnpm test` | **0** | **# tests 342 / # pass 342 / # fail 0**（执行者自报 342，一致；较第 2 轮 340 +2） |
| `pnpm build` | **0** | Rspack compiled successfully；`web/dist` 286 产物，许可证归集完成 |
| `node work/r2-svg-probe.mjs` | **0** | **37 项 check 全部 `ok:true`，`errors: []`，截图 8 张**；新增 ④b 宽视口失败态断言（终态 failed、两按钮可见、无横向溢出、无 pageerror），断言真实有效 |
| `sync-web-to-shell.sh` | **0** | 286 文件同步，清单 286 |
| `verify-shell-web.mjs` | **0** | dist = assets 哈希逐文件一致；许可证随产物分发 |
| `verify-android-webview.mjs` | **0** | **7 通过 / 0 失败** |
| `gradlew :app:assembleDebug :app:lintDebug` | **0** | BUILD SUCCESSFUL；lint **0 error / 1 既有 Warning**（`SetJavaScriptEnabled`，R1 既有） |

APK 复核（本人重算）：
- `app-debug.apk`：**2,880,072 bytes**，sha256 `edcf92f75acdb14fdb2d906d517414ae5168f6a4ed96bdf376964b8c30584955`，与执行者自报一致；`deliver/chat-app-debug.apk` 同哈希同字节数。
- APK 内 `static/js/main.553e435a.js` 与 `web/dist` 主 bundle sha256 逐字节一致，APK 内嵌当前源码产物。
- `web/package.json` / `pnpm-lock.yaml` 无 diff，无新增运行时依赖；源码/证据/截图 grep 无明文 `sk-`/Key。

## 11.2 R2-M1 复核：`url` / `href` 守卫口径（**已符合 §3.4**）

- `web/src/learning/services/svgSanitize.ts:45`：url 正则恢复为 blanket `/url\s*\(/i`，**所有 `url(...)` 一律拦截**，含 `url(#id)`、`url (#id)` 空格变体、`url(https://…)`；实体在匹配前先解码（`decodeXmlEntities`）。
- `href` 正则 `:47` 仅拒绝裸 `href="#"`；内部 `<use href="#id">` / `xlink:href="#id">` 保留可用；`javascript:` 由 `/javascript\s*:/i` 拦截，外链位图由 `EXTERNAL_IMAGE_PATTERN` 拦截。
- 本人 node 实测逐条：`url(#arrow)`/`url (#arrow)`/`url(https://…)`/`url(#x)#y` 全部命中拦截；`href="#"` 拦截；`<use href="#arrowRed">`、`<use xlink:href="#arrowRed">` 放行；`<a href="javascript:…">` 拦截。
- 单测 `svgLoopPure.test.ts` rejectCases 13 条：外部 url()、内部 `url(#id)`、`url (` 空格变体均在拒绝清单；放行用例已移除内部 marker 引用，`GOOD_SVG` 不含 `url(`/`href`。
- 产物扫描：`real-samples/2-math.svg` `url(` 命中 **0**；探针三幅放行假 SVG（GOOD_METEO/GOOD_MATH/GOOD_PHYS）均无 `url(`/`href="#"`。
- 观察项（非阻塞，沿用第 2 轮口径）：首道守卫对非 `<image>` 标签上的裸外部 `href="https://…"` 未独立拦截，由第二道 DOMPurify URI 校验兜底；规格 §3.4 本轮只要求补 `javascript:` href 与裸 `#` 拒绝，未要求拦普通外链 anchor，维持现状。

## 11.3 R2-M2 复核：设置截图与失败态截图（**已补齐**）

- `settings-advanced-390.png` / `settings-advanced-1280.png`：高级折叠区 **8 项标签 + 数值全部同框可读**，顺序与 §13.7.7 一致——生成步长 60 / 生成封顶 600 / 审查首轮 120 / 审查步长 30 / 审查封顶 240 / 超时重置上限 4 / 看门狗 60 / 全局最长 900；无横向裁切（390 下看门狗/全局最长两行标签自然折行，未溢出）。
- `settings-default-390/1280.png`：默认 4 项（两开关 + 最大审查轮次 3 + 首轮生成超时 180）完整；`settings-risk-390/1280.png`：关审查循环风险文案两视口均可见，超时自动重置开关保持勾选。
- `shot4-failure-actions-phys-390.png` / `shot-failure-actions-1280.png`：失败卡片与两按钮「只重试审查（保留草稿，不重画）」「放弃草稿，重新生成」在 390 与 1280 均真实渲染、无溢出；探针 ④b 宽视口断言同步佐证。
- 已删除：`real-1-meteo-failed-1280.png`、`real-3-phys-failed-1280.png`（宽视口失败态改由探针 `shot-failure-actions-1280.png` 覆盖）；脚本/notes 中无残留引用。
- 其余回归截图复核：`state-reviewing-390.png` 显「审查中」；`shot5-cancel-keeps-old-390.png` 旧图 0.4 透明度同屏保留；`shot7-done-meteo-1280.png` 宽视口无溢出；`shot2-review-back-390.png` 复习背面 SVG 可见。

## 11.4 证据/提交纪律复核

- `.gitignore` 已覆盖：`work/r2-evidence/*.zip`、`work/r2-evidence/real-samples/*-draft.svg`、`*.log`；`git check-ignore` 确认 `3-phys-draft.svg`、`r2-roundtrip.zip`、`real-run.log` 均被忽略。
- `3-phys-draft.svg` 为未放行草稿，仅本地留证、不入库；`2-math.svg` 为唯一放行脱敏样例；`summary.json` 与第 2 轮备份一致（1/3 放行，首轮通过率 0.33，真实驳回如实记录）。

## 11.5 最终提交 / 排除清单（第 3 轮定稿，供执行者提交对照；审核者未执行 git add）

**应提交**：

- 源码（tracked 修改）：`.gitignore`、`docs/handoff.md`、`web/src/components/learning/CardsPolicySetting.module.css`、`SafeSvg.tsx`、`web/src/components/messages/AssistantMessage.tsx`、`web/src/components/settings/SettingsDialog.tsx`、`web/src/i18n/en.ts`、`zh.ts`、`web/src/learning/services/cardPolicy.ts`、`cardService.ts`、`policySettings.ts`、`svgSanitize.ts`、`web/src/services/api/client.ts`、`sse.ts`、`web/src/services/chat/history/format.ts`、`schema.ts`、`toArchive.ts`、`toLocal.ts`、`learningHook.ts`、`store.ts`、`types.ts`、`web/src/services/providers/index.ts`、`openai.ts`、`openaiCodec.ts`。
- 源码（新文件）：`web/src/components/learning/SvgIllustrationCard.tsx`、`SvgIllustrationCard.module.css`、`SvgLoopPolicySetting.tsx`、`web/src/learning/ports/svgLayoutProbe.ts`、`web/src/learning/services/svgReview.ts`、`web/src/services/adapters/svgLayoutProbeBrowser.ts`、`timer.ts`、`web/src/services/chat/svgContent.ts`、`svgJobStore.ts`、`svgJobTypes.ts`、`svgPipeline.ts`、`svgPorts.ts`、`svgPrompt.ts`。
- 测试：`web/test/historySchema.test.ts`、`providersCodec.test.ts`、`learningSvgLoopConfig.test.ts`、`learningSvgReviewPipeline.test.ts`、`svgLoopPure.test.ts`。
- 脚本：`work/r2-svg-probe.mjs`、`work/r2-shots.mjs`、`work/r2-real-model.mjs`、`work/r2-real-restore-shot.mjs`。
- 脱敏证据：`work/r2-evidence/probe-report.json`、`work/r2-evidence/real-samples/summary.json`、`work/r2-evidence/real-samples/2-math.svg`、`work/r2-evidence/shots/*.png`（23 张）。
- 文档：`docs/review/r2-implementation-notes.md`、本报告 `docs/review/r2-independent-review.md`。

**不应提交（均已被 gitignore 覆盖，提交时勿手动加入）**：

- `work/r2-evidence/real-samples/*-draft.svg`（未放行草稿，如 `3-phys-draft.svg`）；
- `work/r2-evidence/r2-roundtrip.zip`（探针往返残留）；
- `work/r2-evidence/real-run.log`、`real-rerun.log`；
- 任何 `DEEPSEEK_API_KEY` / `Authorization` / `sk-` 凭据。

## 11.6 遗留非阻塞项（不阻塞本轮 PASS）

- **N9**：`provider_error` 为 §13.7.5 五码之外的表外非超时码，行为已确认不扣池/不重发/不打回；建议在规格/实现说明补登该码与文案。
- **N10**：SVG 入口按钮 `disabled` 仍仅随 `busy`（streaming）；stopped/error/pending 未单独置灰，与既有存卡按钮约定一致，待 owner 确认是否按 `message.status` 补条件。
- **观察**：放行 SVG 模型自带白底矩形，深色卡片内呈浅色内框；属模型输出固定底色，非 R2 代码缺陷。
- **待真机**：WebView `file://` 下 SVG 渲染/网络/成卡、后台冻结续流、真机叠字/越界、请求中止与续流；沙箱无头探针不能替代真机。
