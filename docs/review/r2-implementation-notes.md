# R2（F4 SVG 教学图解：运行时后台生成者—机器+AI 双层审查—放行上屏 + §13.7 v2 双预算池/递增超时）实现说明与边界

> 执行分支：`feat/r2-svg-loop`，基线 `50c296a`（已含 R1 图片成卡、R3 apkg 导出，并合入 `docs/solidify-cards-export-plan`）。
> 本说明只记录实现映射、证据与取舍，**不构成自评 PASS**；独立审核 Agent 实跑门禁、跑探针并看图后再下结论。
> 纪律：未做 `git add / commit / push / PR`；只在 `wt-r2` 内施工，未触碰 `chat-app`、`wt-r1`、`wt-r3`。

## 1. 规格工作项映射（执行计划 §2.1–2.4、§3.4、§5、§12.3–12.7、§13 全部）

| # | 规格项 | 代码位置 |
|---|---|---|
| 1 | 消息字段 `AssistantMessage.svgIllustration?`；`setSvgIllustration` 走既有 `saveSession` 持久化；在途/草稿/失败不写 `svg` 持久化字段 | `web/src/services/chat/types.ts:46-52`；`web/src/services/chat/store.ts`（`setSvgIllustration` / `clearSvgIllustration`） |
| 2 | 模块级任务 store：跨会话/跨挂载存活，组件卸载不 abort，取消才 abort；`fresh` / `continueReview`；`abort` / `retryReviewKeepDraft` / `discardAndRegenerate` / `removeJob`；启动取配置快照 | `web/src/services/chat/svgJobStore.ts`；类型 `web/src/services/chat/svgJobTypes.ts` |
| 3 | 后台流水线：生成 → 机器硬审查 → 布局探测 → AI 审查；全过才落库 done；草稿只在内存；双池/递增超时/墙钟/看门狗；reason code | `web/src/services/chat/svgPipeline.ts` |
| 4 | 提示词与解析纯函数：生成/审查提示词、`parseSvgIllustration`、`parseSvgReviewResult`（fail-closed，坏 JSON/类型不符返回 null，绝不默认 pass） | `web/src/services/chat/svgPrompt.ts` |
| 5 | 机器审查纯函数：闭合/≤256KB/安全守卫/viewBox 存在性与宽高比；安全底线可被关循环路径复用 | `web/src/learning/services/svgReview.ts`；安全底线 `web/src/learning/services/svgSanitize.ts`（`securitySvgGuard` / `structuralSvgGuard` / 实体解码 / `extractViewBox`） |
| 6 | 布局探测端口 + 浏览器离屏实现 + Node 不碰 DOM（ADR-004 / TD-011） | 端口 `web/src/learning/ports/svgLayoutProbe.ts`；浏览器实现 `web/src/services/adapters/svgLayoutProbeBrowser.ts` |
| 7 | TimerPort 端口 + 浏览器实现；SSE 各层透传可选 `onActivity`（默认 undefined，向后兼容） | `web/src/services/adapters/timer.ts`；`web/src/services/api/sse.ts:105-139`；`client.ts` / `openai.ts` / `providers/index.ts` 透传 |
| 8 | 生成/审查端口：复用当前活动 Provider 同一通道/模型/Key，不自动切换（ADR-005）；for-await 收集 `text_delta` | `web/src/services/chat/svgPorts.ts` |
| 9 | 成卡链路：`learningHook` 只透传 `status==='done'` 的 svg；`extractSnapshot` 命中追加 `raw-svg` 视图块；门槛 `hasSvgContent`；未动半自动/自动判定、`visualRegistry`/`VIEW_KINDS` | `web/src/services/chat/learningHook.ts`（`svgIllustrationContent`）；`web/src/services/chat/svgContent.ts`；`web/src/learning/services/cardService.ts:121-157,269,438,446` |
| 10 | 归档 v5：`EXPORT_FORMAT_VERSION` 4→5（MIN 保持 3）；assistant fragment 加 `svg_illustration`（snake_case）；schema/toArchive/toLocal 映射；`SvgLoopConfig` 不进归档 | `web/src/services/chat/history/format.ts`、`schema.ts`、`toArchive.ts`、`toLocal.ts` |
| 11 | 净化/渲染加固：实体解码后匹配；禁 SMIL 四标签 / `<style>` / `data:image/svg+xml` / 外链 image / `url(` / `javascript:` / `on*`；内部 `<use href="#id">` / `xlink:href="#id">` 保留可用；`SafeSvg` `FORBID_TAGS` 加 SMIL+style | `web/src/components/learning/SafeSvg.tsx`；`svgSanitize.ts` |
| 12 | UI：入口按钮 + 独立「教学图解」卡片；在途骨架/进度条（绝不渲染草稿）；done 重新生成/删除二次确认；失败态按 reason 文案 + 可重审/放弃草稿重生成；设置面板默认 4 项 + 高级 8 项；i18n 成对 | `web/src/components/learning/SvgIllustrationCard.tsx` + `.module.css`；`web/src/components/learning/SvgLoopPolicySetting.tsx`；`web/src/components/messages/AssistantMessage.tsx`；`web/src/components/settings/SettingsDialog.tsx`；`i18n/zh.ts` / `en.ts` |
| 13 | 配置纯函数：默认/归一/clamp/旧字段忽略/旧 `svgMaxLoopRounds:15`→10/base>cap 自动修正/递增与封顶公式；KV 读写 | `web/src/learning/services/cardPolicy.ts`；`web/src/learning/services/policySettings.ts`（KV 键 `chat-demo:svg:loop`） |

## 2. 门禁证据（沙箱真实运行，退出码实测）

### 2.1 Web 门禁（`wt-r2/web/`）

| 命令 | 退出码 | 结果 |
|---|---|---|
| `pnpm type`（`tsc -p tsconfig.json`） | 0 | 无类型错误 |
| `pnpm lint`（oxlint） | 0 | 0 warning / 0 error（239 文件） |
| `pnpm test`（`node:test`，tsx loader） | 0 | **342 通过 / 0 失败**（基线 335；REWORK +5，第 2 轮再 +2：内部 `url(#id)` / `url (` 空格变体拦截正反例） |
| `pnpm build`（rspack + licenses 归集） | 0 | 编译成功，286 个产物文件 |

本轮 REWORK 新增/修改单测：
- `web/test/providersCodec.test.ts`：`buildOpenaiRequest` 携带 `thinking` 时线上 JSON 含该字段；`thinking: undefined` 时不附加（M1）。
- `web/test/svgLoopPure.test.ts`：`isSvgFilterOnly` 纯函数覆盖「无 job + 持久化 attempts=0」「job 覆盖」「非 done」分支（M2）；off-loop `reviewSvgSafetyMarkup` 放行无 viewBox 但安全的 SVG、开循环 `reviewSvgMarkup` 驳回；安全版仍拦截 script / 外链 image / 非闭合；`url(` blanket 拦截：外部 `url(http…)`、内部 `url(#id)`、`url (` 空格变体一律拦截（R2-M1，回到 §3.4 字面口径）。
- `web/test/learningSvgReviewPipeline.test.ts`：看门狗周期 `onActivity` 喂活动（间隔 < stall）多次推进不触发，停止喂活动后静默超 stall 才 `stage_timeout`（N3）。

### 2.2 壳门禁（`wt-r2`）

| 命令 | 退出码 | 结果 |
|---|---|---|
| `source work/android-build-env.sh && bash work/sync-web-to-shell.sh` | 0 | 286 文件同步，哈希清单一致 |
| `node work/verify-shell-web.mjs` | 0 | assets/web 与 web/dist 哈希一致；许可证随产物分发 |
| `node --test work/verify-android-webview.mjs` | 0 | 7 通过 / 0 失败 |
| `./gradlew :app:assembleDebug :app:lintDebug --no-daemon` | 0 | BUILD SUCCESSFUL；lint **0 error / 1 既有 Warning**（`SetJavaScriptEnabled`，`MainActivity.java:73`） |

APK 产物：`wt-r2/deliver/chat-app-debug.apk`
- 大小：`2880072` bytes
- sha256：`edcf92f75acdb14fdb2d906d517414ae5168f6a4ed96bdf376964b8c30584955`
- 本包基于本轮 REWORK 最新源码重出；`assets/web` 286 文件与 `web/dist` 哈希逐字节一致（`verify-shell-web.mjs` PASS），`verify-android-webview.mjs` 0 失败，`:app:lintDebug` BUILD SUCCESSFUL（0 error / 1 既有 Warning `SetJavaScriptEnabled`）。
- 未触碰主 checkout `chat-app/deliver/chat-app-debug.apk`。

### 2.3 假 SSE Playwright 探针（真实浏览器真实定时器）

脚本 `work/r2-svg-probe.mjs`：自起静态 server 指向 `web/dist`，第二个 node:http 假 OpenAI `/chat/completions` 流，按 system prompt 含「审查者」区分 generator / reviewer，维护 `genRequests` / `reviewRequests` 计数供断言；全部 UI 操作走真实 `page.click` / `page.fill` / `keyboard.press`，`page.evaluate` 仅用于种子数据 / 预置配置 / 只读计数断言；未用 `el.click()`、未用 `work/cdp-*.mjs`。小超时 / 小墙钟经 `svgJobStore` 单例 `configureTesting(partial)` 内部依赖注入口注入（合并覆写、不落盘、不放宽用户 UI 15–120s / 300–3600s 区间），定时器走浏览器真实 `setTimeout` 与 `TimerPort`，验证真实超时 abort 与看门狗（非假时钟单测）。

报告 `work/r2-evidence/probe-report.json`：**37 项断言全部 PASS**（第 2 轮新增终态失败两按钮可见断言、宽视口失败占位帧及其无横向溢出 / 无 pageerror 断言；此前新增卡片计算底色非透明、文字色已解析的样式断言），覆盖：
- ① 坏稿（含 `<script>`）→ 修订 → 过审：第 1 轮草稿源码全程未进 DOM；放行 `<SafeSvg>` 渲染；真实点击「存为卡片」后 `backBlocks` 含最终 `kind:'raw-svg'` 且不含草稿；复习页可见 SVG；归档 v5 导出 / 导入回读不丢；窄视口无横向溢出、无 pageerror / console error。
- ② 慢流持续出字不触发看门狗；③ 死流静默触发看门狗（关超时重置后 reason `stage_timeout`）。
- ④ 审查超时只重审不重画：generator 请求计数不变、reviewer +1、草稿不上屏。
- ⑤ 审查预算耗尽后「只重试审查（保留草稿，不重画）」与「放弃草稿，重新生成」两按钮真实点击：前者 generator 不重画、reviewer +1；放弃草稿后 generator 重新调用。
- ⑥ 取消立即停流、不置 failed、旧 done 图保留；⑦ 重进会话 `done` 从存储恢复、不重新请求模型；⑧ DOM 内 `<SafeSvg>` 无 `<script>` / SMIL / `<style>` / `on*` / 外链。

### 2.4 截图矩阵（`work/r2-evidence/shots/`）

两视口 390×844 与 1280×800；受控假流驱动 + 真实模型各一张。覆盖：生成中 / 审查中 / 修订中（「审查未通过，修订中」）/ 审查通过（数学相似三角形，浅色 + 深色主题）、审查未通过失败占位（含两手动按钮）、卡片复习 `raw-svg` 面；设置面板「默认收起态（4 项）」「高级展开态（8 项同框入画，标签 + 数值 + 默认值）」「关审查循环风险提示」两视口（`settings-risk-390.png` / `settings-risk-1280.png` 共 6 张设置态截图）。宽视口失败占位帧由假流探针 `shot-failure-actions-1280.png` 佐证（保留草稿两按钮可见）；真实模型失败样本重载后草稿不落盘、持久化记录仅单按钮，宽视口不再拍空卡片。每张已人工 Read 核对：无横向溢出（≤2px）、无文字重叠 / 裁切 / 按钮挤压折行、SVG 留白均匀。

### 2.5 真实模型回归（`deepseek-flash`，与假流分开标注）

脚本 `work/r2-real-model.mjs`（含 `R2_ONLY` / `R2_DEADLINE_MS` 手动重跑；`work/r2-real-restore-shot.mjs` 仅用已落盘 SVG 复现两视口恢复截图，不调模型）。凭据仅由进程环境变量 `DEEPSEEK_API_KEY` 注入，不打印、不落盘到代码 / 文档 / git，截图前关闭设置弹窗确保 Key 不入镜。端点 `https://api.deepseek.com`，模型 `deepseek-flash`。

结果落 `work/r2-evidence/real-samples/summary.json`，**真实结果如实记录（未以假流 SVG 冒充真模型）**。窗口 `R2_DEADLINE_MS=200000`（≥ 默认首轮生成超时 180s，覆盖完整 generate+review）；网络偶发失败手动重跑该样例，非应用自动重试。

**M1 根因更正（替代上一轮「模型偶发只回 reasoning」的错误归因）**：上一轮两题未闭环被误判为模型 / 端点侧只回 `reasoning_content`。审核者直连复测定位真因——OpenAI 兼容线 `openaiCodec.ts` 序列化时把请求体的 `thinking` 字段丢弃，`deepseek-flash` 未收到关闭思考链的指令，长思考链挤占首字与正文。复测对照：不带 `thinking` → reasoning 6072 tokens、首字 18.9s；`thinking:{type:'disabled'}` → reasoning 0、首字 0.21s、总 2.9s；`enable_thinking:false` 被端点忽略。修复后 codec 仅在 `body.thinking` 显式存在时透传该字段（Anthropic 通道行为不变），实测响应耗时回落到 9–19s 量级。

3 个教学问题（大气冷暖锋 / 气旋、数学相似三角形、物理斜面受力分解）回归结果：
- `2-math`：done，首轮通过，耗时 9.06s，AI 评分 88，轮次 1；脱敏 SVG 落 `real-samples/2-math.svg`，两视口 + 深色主题截图 `shots/real-2-math-390.png` / `real-2-math-1280.png` / `real-2-math-dark-390.png`，人工 Read 无乱码 / 叠字 / 空白。
- `1-meteo`：闭环到 `review_rejected_exhausted`（3 轮）。首轮一次返回非完整闭合 SVG（解析未过），后续稿被离屏布局探测判文本叠字；审查意见留存记录。
- `3-phys`：闭环到 `review_rejected_exhausted`（3 轮）。后续稿被 AI 审查按几何方向 / 法向 / 配对标识等教学准确性驳回；草稿 SVG 留存 `real-samples/3-phys-draft.svg`（已入 `.gitignore`，不入库）。
- 说明：无头离屏 `getBBox()` 叠字 / 越界 / 字号探测的稳定性在沙箱存在抖动，上述探测结论需真机 WebView 复核；未在生产侧改提示词或通道兜底。

## 3. 关键设计取舍

1. **用户取消与超时中止区分**：每个阶段独立 `AbortController`；阶段超时置 `stageTimedOut=true` 后 `abort()`，runStage 在 `signal.aborted` 前提下按 `stageTimedOut` 区分 `timeout` / `aborted`。任务级 `aborted` 不写 failed、不覆盖旧版 done；超时走对应 reason code，不会被误判成 `aborted`。
2. **`url(` 一刀切禁用与渐变处理**：严格按 §3.4 禁 `url(`，提示词明确不要渐变/滤镜，只用纯色填充与描边；内部 `url(#id)` 渐变引用不在放行范围。布局探测的内部引用完整性检查对 `<use href="#id">` / `xlink:href="#id">` 做存在性校验；`href` 普通属性从 `FORBID_ATTR` 移除以保留内部 `use`，外链/伪协议由第一道安全守卫拦截。
3. **审查重试预算细节**：`svgMaxLoopRounds`（审查修订池，1–10 默认 3）仅机器/AI 明确判不过打回扣 1，超时重发不扣；`svgMaxTimeoutResetsTotal`（超时重置池，0–10 默认 4）整任务共享，每次自动超时重发前扣 1，0 即开关开也不重发；两池互不抢占。审查超时只留在 review 阶段重审、不重画草稿；草稿重画后 `reviewAttemptForCurrentDraft` 重置 1。
4. **非超时错误零重试**：HTTP 4xx/5xx、网络错误、SSE 非超时异常、审查 JSON 非法或字段类型不符，一律不自动重试、不扣超时池、不进修订池，立即 failed。
5. **内部依赖注入测试口**：流水线/ store 全部端口化（generator/reviewer/probe/timer），Node 单测用假时钟 `createManualTimer()` + 假端口闭环；浏览器实现只在 `svgJobStore` 单例接线。测试专用小超时/小墙钟仅在单测内注入，未放宽用户 UI 的 15–120s / 300–3600s 区间。
6. **reason code 与 `provider_error` 审计结论**：规格 §13.7.5 五码为 `stage_timeout / timeout_total / review_rejected_exhausted / review_timeout_exhausted / aborted`。`svgPipeline.ts` 四处 `fail(job,'provider_error')`（生成阶段接口失败、解析无完整闭合 SVG、审查阶段接口失败、审查坏 JSON）均直接置 failed，**不调用 `rejectFlow` / `handleGenTimeout` / `handleReviewTimeout`，不扣审查修订池、不扣超时重置池、不进超时自动重发**；唯一通向 `review_rejected_exhausted` 的路径是 `rejectFlow` 递减审查池。`provider_error` 不会被误标为 `review_rejected_exhausted`，也不扣任何预算池。UI 非超时失败文案为「接口/生成失败（非超时），请重试」（en 成对），区别于超时类文案；不进入 §13.7.5 的超时自动重发逻辑。
7. **归档 `svg_illustration` 兼容核对**：`schema.ts` 读取 `svg_illustration` 时只取已知字段（status / svg / generated_at / review_meta.attempts / score），**额外字段 / 新字段在读取时丢弃、不写入类型化结果**；字段非法或缺失整体回退 `undefined`。v3 / v4 旧包无该键，缺失即缺省，兼容路径不冲突；既有 v3/v4 往返单测保持通过。`SvgIllustrationCard` 的 `filterOnly` 仅在 `illustration.status==='done'` 且无在途 job 时走安全过滤，不向归档写入额外字段。
8. **草稿内存隔离**：在途 `generating` / 失败草稿只存 `svgJobStore` 内存；`svgIllustration` 持久化字段只写 `status:'done'` 的最终放行版；`learningHook` 只把 done svg 透传给卡片，未通过审查的草稿不进 backBlocks。
9. **REWORK 轮修复记录（M1–M4 / N1–N10）**：
   - **M1 thinking 透传**：`buildOpenaiRequest` 构造 `payload`，仅当 `body.thinking` 存在时附加；`tools` / `safety_check` 仍按 ADR-005 不跨通道下发；Anthropic 通道不变。既有 AI 成卡 `providerCardAiComposer` 等调用方本就传 `thinking:{type:'disabled'}`，一并受益。
   - **M2 filterOnly 徽标持久化**：判定抽到纯函数 `isSvgFilterOnly` / `svgFilterOnlyAttempts`（`svgContent.ts`），attempts 取值顺序＝在途 job 快照覆盖 → 持久化 `illustration.reviewMeta.attempts` → 兜底 1；刷新 / 重进无内存 job 时 off-loop `attempts=0` 徽标仍显示。
   - **M3 未定义 CSS 变量**：清除 `--dsw-alias-bg-raised` / `--dsw-alias-text-primary` / `--dsw-alias-bg-hover`，改用 `theme.css` light/dark 双套已定义别名（卡片底 `bg-layer-2`、主文字 `label-primary`、骨架 `bg-skeleton`、悬停 `interactive-bg-hover`）。
   - **M4 设置分组 / 顺序**：默认 4 项＝审核者把关循环、超时自动重置、最大审查轮次(3)、首轮生成超时(180)；高级 `<details>` 8 项＝生成步长(60)→生成封顶(600)→审查首轮(120)→审查步长(30)→审查封顶(240)→超时重置总次数上限(4)→看门狗(60)→全局最长(900)。
   - **N1 在途状态实时刷新**：流水线补 `onUpdate` 回调，生成 / 审查 / 修订 / 轮次递增各阶段变更即 `emit`；`getSnapshot` 改为变更时换新引用、未变返回同一引用（满足 `useSyncExternalStore` 引用稳定要求），修复了在途 job 快照不随定时器刷新、DOM 停留在旧态的问题。`reviewing` / `revising` 文案与卡片 `data-status` 实测同步。
   - **N2 off-loop 安全底线**：新增 `reviewSvgSafetyMarkup`（仅闭合 + ≤256KB + 加固守卫），跳过 viewBox 存在性 / 宽高比审美项与引用 / 布局探测；流水线按 `svgReviewLoopEnabled` 二选一。
   - **N6 测试接缝收口**：`window.__svgJobs` 仅在 URL 带 `?svgE2e=1` 或 sessionStorage `svgE2e=1` 时挂出，普通生产加载不暴露注入口；探针脚本 goto 均带标记。
   - **N7 旧图同屏保留**：重生成 / 审查 / 修订中与失败态若有上一版已审 done 图，降透明度 0.4 同屏展示（`.bodyOld`，max-height 380px），顶部状态条指示当前阶段，不用骨架替换旧图；无旧图才走骨架 / 占位。
   - **N8 死键清理**：删除重复键 `svgStatusDoneFilterOnly`（zh/en 成对），off-loop 徽标改用定案表保留键 `svgPolicyReviewLoopHint`。
   - **R2-M1 `url(` blanket 拦截（第 2 轮回到 §3.4 字面口径）**：`url(...)` 规则恢复为 blanket `/url\s*\(/i`（含 `url (` 空格变体，覆盖规格 `/url\(/i` 字面模式）；模型产物本就禁止渐变 / 滤镜 / 标记引用，`url(#id)` 也一并拦截；`href` 内部 `<use href="#id">` / `xlink:href="#id">` 豁免保持现状不变。
   - **N10 入口按钮置灰口径**：「生成教学图解」入口按钮 `disabled` 与既有存卡按钮同一 `busy`（`streaming`）口径；非完成态（流式 / pending）置灰，完成态可点。

## 4. 边界与待真机项

- **假流探针 / 截图矩阵已闭环**（见 §2.3、§2.4）：37 项断言全 PASS，两视口截图落 `work/r2-evidence/shots/`；假流仅用于验证链路行为，不代表真实模型输出质量。
- **真实模型回归（如实记录）**：M1 修复后 `deepseek-flash` 首轮通过 1/3（数学，评分 88，两视口 + 深色截图 + 脱敏 SVG 已落盘）；大气、物理两题经机器 + AI 审查闭环到 `review_rejected_exhausted`，草稿与审查意见留存。无头离屏 `getBBox()` 探测抖动待真机复核；未在生产侧改提示词 / 通道兜底。后续若更换模型，需重跑本回归。
- **待真机项**：WebView `file://` 下 SVG 渲染 / 网络 / 成卡；后台冻结续流；真机交互与叠字 / 越界 / 字号核查。沙箱无头探针不能替代真机。

## 5. 不做清单（边界）

未动 R3 CSV/apkg 契约与调度映射（R3 测试保持全过）；未动半自动/自动判定规则、`visualRegistry`/`VIEW_KINDS`、壳 Java `saveBinaryFile`；无 jsdom 组件测试；R6 vision 不做；未新增任何 npm 运行时依赖；未换 Provider/模型/Key。
