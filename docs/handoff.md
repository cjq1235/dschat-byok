# 维护者交接与当前状态

> 最后核对：2026-01-02（耦合重构 Phase 0 完成，见下方「耦合重构 Phase 0」小节）；2026-01-01（TD-030～035 四项治理 + TD-032/034 已实施并经华为真机验收，见「最新状态速览」）；2026-12-31（PR #4～#10 已合入 `main` `4800fdd` 并完成合并后真机验收）；2026-12-29 成卡与导出增强交接；2026-12-27 基线：v0.2.7-preview 发布与附件回下载校验。
> 本文件是本地开发、真机回归与发布的当前状态入口；公开预览 Release 为 **v0.2.7-preview**（versionName 0.2.7）。历史过程见 `docs/progress.md`，验收判据见 `docs/device-test-plan.md`。

## 耦合重构 Phase 0+1（2026-01-02，已落地本地 main，未 push）

- 方案：`docs/2026-01-02-coupling-refactor-plan.md`（v2，D1–D4 已拍板）；审核记录 `docs/review/coupling-refactor-plan-review.md`。
- **Phase 0**（纯搬运零行为变化，12 commits）：`1afb068` R1 `chat/db.ts`→`services/storage/appDb.ts`；`41c93f8` R2 `cardsStore` 改走 `SessionPort.loadFile`；`3d00a3e` R3 `svgPrompt`→`learning/services/`；`67b3272` R4 zip→`utils/`；`fbd9859` sessionCardingOps 拆分；`d68dc7a` providerComposerCore；`00c9bde` N1 workspaceQa 注入；`882a444` N2 policySettings 去默认 kv；`fb3a5b0` N3 imageEntries/blobPredicate 迁移；`82ca30a`+`e3b28f6` 门禁与清理。
- **Phase 1**（`ee397f3`，store.ts 1239→294 行三分拆）：`sessionRuntime.ts`（zustand 状态 + 共享内部状态对象化）、`replyFlow.ts`（出站编排 ~700 行）、`store.ts`（薄入口，导出面不变）。扇入不变（15 组件仍直连 store 门面，D4 不建 selector 层）。
- **Phase 2（部分落地）**：`8c4a7da` 组合根合并（`root.ts` 并入 `serviceRoot.ts` 单入口，structure.test 豁免收紧）；`ed13020` `cardService` 拆出 `cardRound.ts` 纯快照层（841→713 + 162，登记 PURE_MODULES）。`SessionCardingPanel`/`CardsPanel` 编排下沉未做（UI 编排重构，建议随下次成卡功能需求顺带评审）。
- 门禁证据：`pnpm test` 549 pass / 0 fail；`pnpm type`/`lint`/`build` exit 0（verify-loop run `20270102T084722Z`，证据 `.verify-loop/evidence/`）；Phase 1 另有 `session-carding-probe` 无头回归 **55/55 断言**。
- **真机冒烟（2026-01-02，华为 LIO-AN00m / WebView 12.1.2.326，probe APK 含全部重构代码）**：应用启动正常、存储完好；CDP 驱动真实 UI 发消息经真实 DeepSeek 流式回复渲染收尾、IDB 持久化 `status=done`——store 三分拆后核心链路真机无回归。证据 `.verify-loop/evidence/20270102T084722Z/report.md`。

## 最新状态速览（2026-01-01 会话级 AI 对话成卡施工完成，优先于下方全部历史小节）

- **会话级 AI 对话成卡（Session AI Carding）已按定稿方案全量施工**：方案 `docs/2026-01-01-session-ai-carding-design.md`（ADR-014），T1–T7 全部落地。
  - **端口/领域**：新增 `learning/ports/sessionCardingComposer.ts`；`cardPort.ts` 扩展 `FlashCard` 可选字段（`manualEditedAt`/`replacesCardId`/`derivedInSessionId`）与必选原子端口 `commitCardBatch`；IndexedDB 单事务 + 内存快照回滚双实现。
  - **纯函数**：`sessionCardingParse.ts`（严格单批解析）、`sessionCardingTranscript.ts`（transcript + §6.2 全部预算常量唯一出口）、`sessionCardingRecall.ts`（标签归一/召回/near-dup）、`sessionCardingOps.ts`（apply 状态机、保护提议、手动操作、revision、prompt 预算、确认规划），均已登记 `PURE_MODULES`。
  - **适配/服务/UI**：`providerSessionCardingComposer.ts`（120s 超时、外部 signal、零重试、四类错误映射）+ `sessionCardingService.ts`（`capability.manual` 双重复核）+ `SessionCardingPanel.tsx`（候选/保护提议/旧卡三区、busy 锁、修订回滚、替换组决策）+ 会话页「会话成卡」入口（`capability.manual` 门禁，桌面 header 与移动顶栏均接入）+ zh/en 各 53 键对称。
  - **测试缝**：`serviceRoot.ts` 在 `?r4E2e=1` 下暴露 `__sessionCardingTest`（composer 超时配置 + `setBeforeCommit` 并发修改注入），生产不暴露。
- **证据分层（全部实测，非推断）**：
  - Node 单测：`pnpm dlx tsx@4.20.6 --test "test/*.test.ts"` → **547 pass / 0 fail，exit 0**（新增 sessionCardingParse/Ops/Confirm 三个测试文件）。
  - contract 四门禁原样重跑：unit-test exit 0（`# fail 0`）、`pnpm type` exit 0、`pnpm lint` exit 0（0/0）、`pnpm build` exit 0（产出 `web/dist`）。
  - 无头 Chromium 探针：`work/session-carding-probe.mjs`（假 SSE + 真实 v12 IndexedDB + 真实 UI 点击）覆盖 §9.2 全部九条场景，**55 项断言全过、0 pageerror / 0 console error**；证据 `work/session-carding-evidence/`（probe-report.json + 截图）。探针运行环境：WSL1 + `chromium_headless_shell-1148`（`PLAYWRIGHT_PATH=/tmp/pw/node_modules`、`CHROMIUM_PATH=/tmp/pw-browsers/chromium_headless_shell-1148/chrome-linux/headless_shell`）。
  - **真机验证（2026-01-01，华为 LIO-AN00m / WebView 12.1.2.326，probe APK `com.selfdeep.chat.probe`，CDP 驱动 + 真实 DeepSeek `deepseek-flash`）**：主链路全闭环——入口/面板、真实成卡与跨轮修订（candidateId 完备回显成功）、create-only 与 replace-old 入库决策（`replacesCardId` + 旧卡软删 + interval=0）、invalid_output 整批拒绝且状态零污染、刚入库卡被召回为「相关旧卡」。证据与报告 `work/device-validation/2026-01-01-session-carding-r1/`（REPORT.md + 7 张截图 + 捕获的模型原始输出）。
  - **真机驱动修复两处真实缺陷**：① `SYSTEM_PROMPT` 补 candidateId 伪造禁令 + JSON 形状示例（模型曾把 oldCardId 抄进 candidateId 致 `unknown_candidate_id` 整批拒绝）；② `sessionCardingParse.ts` 修正 keep+derived 不再强制要求 targetOldCardId（对齐方案 §4.3 规则 4「keep 只回显 candidateId/source/status」，原实现与自身 prompt 矛盾，修订轮 invalid_output 率约 2/3）。修复后单测同步更新并全过。
- **仍「待验证」（不得写成已通过）**：模拟器 WebView（Owner 指示本轮不做）；真机边角项——软键盘与底部输入区滚动、关闭丢弃确认弹窗、120s 长任务切后台/回前台（TD-004a 边界不外推）、IDB 事务冲突与多标签并发、含 `replacesCardId` 新卡的 `.apkg`/CSV 导出与 AnkiDroid 实机导入；真实模型统计口径样本有限（单会话多轮），`explicitTarget` 中文命中率（E2）未充分覆盖。
- **公开仓库 v0.2.7-preview 发布包未变**；本轮改动尚未提交/合入，是否 push 与发 Release 另待 Owner 指令（方案 §10.2-7）。

## 历史状态速览（2026-01-01 TD-030～035 治理批次，优先于下方历史小节）

- **TD-030～035 四项治理全部实施并完成真机验收**（probe APK，华为 LIO-AN00m / Android 10 / WebView 12.1.2.326，CDP 驱动；证据 `work/device-evidence-2026-01-01/`，无头证据 `work/headless-evidence/`，方案与台账 `docs/2026-12-31-td030-035-four-items-plan.md`、`docs/tech-debt.md`）：
  - **TD-031 / TD-032 / TD-034 已闭环**：SRS 四键（easy→4d/hard→1d/good→1d/again→10min）真机实测全对；backText 字段级白名单转义（`apkgBackSanitize.ts`）+ AnkiDroid 实机导入渲染正常；手机 `.apkg` 导出双因阻塞修复（sql.js XHR→wasmBinary 回退 + 壳 `saveBinaryFile` 二进制桥 + due/revlog/crt 时区字段修正），真机导出 90KB 落盘 `/sdcard/Download/`。
  - **TD-030 部分闭环**：candidate 排除组判定本地+无头+真机四键已验；「混组含 candidate」真机复核未覆盖（卡 groupId 全 null）。
  - **TD-035 机制闭环、放行率待 Owner 决策**：治理（双侧 1000 字上下文、26k 意见优先、散文提取 `extractSvgBlock`、池分账、failInfo、字号兜底）在无头+真机全部正确归因；真实放行率 0/5 的瓶颈是 deepseek-flash SVG 内容质量（叠字/越界/禁用模式/字号），非治理缺陷。待拍板：接受现状 / 换更强模型 / 放宽 probe 阈值。
  - **TD-004a 已闭环（宽松）**：后台 32s 回前台 SSE 回复完整。
  - **环境结论**：WSL1 + headless_shell 会截断长 SSE 流（裸 fetch 复现，Node/curl 正常）——无头真实模型验收须走 Windows 侧 Playwright（配方见验证报告 §6）或真机。
- **待 Owner 拍板**：TD-035 放行率口径（同上）；probe 包（`com.selfdeep.chat.probe`，含测试卡与 AnkiDroid "DeepChat" 牌组 52 笔记）复查后是否卸载清理。
- **公开仓库 v0.2.7-preview 发布包未变**；本轮改动已全量验证（497 单测 / type / lint / build / assembleProbe）并真机验收。

## 历史状态速览（2026-12-31，优先于下方更早历史小节）

- **代码合并**：R1–R5 与 cleanup（C1–C7/K2/K3/D3）已随 PR #4～#10 合入 `main`（合并提交 `690c8e3`、`b71129d` 及审查修复后 `4800fdd`）。下方 §0～§0a 中「OPEN PR / 待合并 / 待实施」字样均为提 PR 或施工时点记录，不再代表当前合并状态。
- **合并后真机验收结论（probe `4800fdd`）：不能整体判 PASS，但收尾恢复与机主数据保护已闭环。**
  - 方案：[`2026-12-30-pr4-10-device-validation-plan.md`](2026-12-30-pr4-10-device-validation-plan.md)；脱敏报告：[`2026-12-30-pr4-10-device-validation-report.md`](2026-12-30-pr4-10-device-validation-report.md)（逐项判据、sqlite 对账与截图证据索引均在报告内）。
  - 三项核心未达标/未闭环：① 手机 `.apkg` 导出落盘双因阻塞（A-03 WebView `fetch(wasm)` 失败致按钮禁用 + A-14 壳无 `DownloadListener`/`saveBinaryFile` 桥，记 TD-034）；② SVG 默认审查循环真机 3 次 fresh 均 `review_rejected_exhausted`（A-04a 0/3 放行，记 TD-035；关循环仅安全过滤 A-04b PASS）；③ TD-032 backText 真机观察完成但未闭环。
  - 口径提醒：O2（PC 预生成 `.apkg` 导入 AnkiDroid）PASS ≠ 手机端导出落盘 PASS；A-15 CSV 导入本身 20/20 断言 PASS（后被脚本误触撤销导入）；原 debug 被外部卸载，「debug 基线未变」按 owner 拍板记 N/A。
- **待 owner 拍板的 4 项后续（报告 §7）**：① `.apkg` 手机导出修复立项（sql.js XHR `wasmBinary` 分支 + 壳二进制落盘桥审核）；② SVG 审查循环放行率治理（提示词/阈值/轮次）；③ TD-032 是否做字段级 HTML 白名单转义；④ 留存 probe（`com.selfdeep.chat.probe`，含 22 张测试卡且 SVG 审查循环开关为关闭）复查后是否卸载清理。
- **公开仓库 v0.2.7-preview 发布包未变**：第 4 节的 Release APK 仍是 2026-12-27 上传的预览包；本轮 probe 包只用于验收，未替换公开 Release。
- **文档地图**：`docs/` 全部文档统一索引见 [`README.md`](README.md)（本目录下的 `README.md`）。

## 0. 2026-12-29 交接增量：成卡与导出增强（R1～R5 与 cleanup 已合入 main；以下为施工期记录）

> **2026-12-30 进度与知识库更新**：R1/R3/R2/R4/R5 五个代码增量已各自独立审核 PASS 并向上游提 OPEN PR（原提 PR 顺序 #4 文档 → #5 R1 → #6 R3 → #7 R2 → #8 R4 → #9 R5，均为 fork `ki0p-ec/dschat-byok` 分支；**2026-12-30 已全部合入 `main`**，随后 cleanup PR #10 亦合入，合并后 `main` 至 `4800fdd`）。评审遗留收口与未做项分层执行方案 **v3**（独立审核 Round 1 REWORK → 返工 → Round 2 `VERDICT: PASS`）已入库 [`docs/2026-12-30-post-review-cleanup-plan.md`](2026-12-30-post-review-cleanup-plan.md)：**cleanup 批次已施工完成、独立审核 PASS，并已随 PR #10 合入 `main`**（见 §0a）；§13.7 v2 超时与双预算池规则保持不变。

学习域下一阶段四特性（F1 apkg 导出 / F2 对话成卡 / F3 图片成卡 / F4 SVG 插图）方案已定稿并经 owner 拍板，可开工：

- **spec（v4，D1–D17 已拍板）**：`docs/2026-12-29-cards-export-svg-spec.md`
- **执行计划（工作项到文件行号级；2026-12-29 拍板记录见其 §11）**：`docs/2026-12-29-cards-export-svg-execution-plan.md`
- **SVG 循环/双预算池/递增超时配置（执行计划 §13.7 v2，2026-12-29 定稿拍板）**：审查循环开关 `svgReviewLoopEnabled` 默认 true；超时重置开关 `svgTimeoutResetEnabled` 默认 true；最大审查轮次 `svgMaxLoopRounds` 整数 1–10 默认 3（**仅机器/AI 审查判不过打回扣减，超时重发不扣**）；超时重置池 `svgMaxTimeoutResetsTotal` 整数 0–10 默认 4（生成/审查超时自动重发共享，0 即不自动重发）；全局墙钟 `svgMaxTotalDurationSec` 整数 300–3600 默认 900s；生成超时 `180 + 60×(n−1)` 封顶 600s；审查超时 `120 + 30×(k−1)` 封顶 240s（同草稿递增，草稿重画重置 1）；流静默看门狗 `svgStreamStallTimeoutSec` 默认 60s、范围 15–120；**审查超时只重审不重画**（草稿保留内存、不重新生成 SVG、不持久化草稿）；任务启动取一次快照 `SvgJob.configSnapshot`，运行中改设置只影响下次任务；配置独立 `SvgLoopConfig` 键走 `policySettings.ts` + `KvPort`，不进归档 v5。失败 reason code：`stage_timeout` / `timeout_total` / `review_rejected_exhausted` / `review_timeout_exhausted` / `aborted`（映射见执行计划 §13.7.5）。
- **apkg 格式研究（legacy1 / schema 11 探针结论）**：`docs/reference/fsrs-anki-export-research.md`
- **R3 探针资产**：`work/apkg-probe/`（DDL 与 collection JSON 样本；R3 组装层直接固化其 `ddl.sql`；`gen.mjs` / `inspect.mjs` 可复跑自检）
- **浏览器探针脚本**：`work/cdp-*.mjs`（send / type / upload / scan / menu，配合已入库的 `work/_lib.mjs`）

执行口径（详见执行计划 §10 / §11 与 **§12 固化增补**；2026-12-29 晚实测后增补，冲突处以 §12 为准）：

- **最新顺序与推送路径（§12.6）**：按 **R1 → R3 → R2 → R4 → R5 串行**推进（owner 授权由 MainAgent 定顺序）。因 `ki0p-ec` 对上游 `cjq1235/dschat-byok` 仅有 READ 权限，owner 已拍板：**功能分支只推 fork `ki0p-ec/dschat-byok`，再从 fork 向上游 `main` 提 PR**，禁止直推/自行合并上游 main（覆盖下文第 2 节旧「只推 origin」约定）。
- 门禁：每增量 `pnpm type && pnpm test && pnpm lint` 全绿 + `pnpm build` + 壳同步校验 + 无头探针证据落 `work/`（公开报告须脱敏）；**R3/R5 额外加官方 Anki 内核 `import_anki_package` 导入读回门禁（§12.2）**。注意 R3 的 `col.tags` 必须为 `'{}'`、Cloze 用官方标准 `Text/Back Extra` 模型（不用 probe 的 23 字段 overlapping Cloze），见 §12.1。UI 无头探针用 Playwright 真交互；`work/cdp-*.mjs` 实际硬编码 `kimi.com` 页面，**不是本工程 UI 探针**（§12.3）。沙箱已实测可 `assembleDebug` + `lintDebug` 全绿（0 error / 1 既有 Warning，环境脚本 `source work/android-build-env.sh` 已解决 Java SSL 信任库问题，见执行计划 §12.5 与 `device-environment.md` §8）；每个增量要求独立执行 Agent + 独立审核 Agent 循环把关通过后才提 PR（§12.6）。**F4 SVG 方案已按 owner 要求升级为「运行时后台执行者生成 → 审查者审核通过才放行到前端，不通过打回重画复审」+ 前端 UI 审美门禁（执行计划 §13，覆盖 §5 冲突项）；循环轮次、超时、审查循环开关与超时重置的可配置参数见 §13.7**。
- 真机：R3 相关真机验收（WebView blob 落盘 / AnkiDroid 导入 / 壳内 wasm 加载）经 owner 拍板**整体延后**（计划 §3.1 / §9），补验通过前不得对外宣称真机可用；壳 `saveBinaryFile` 桥与 sql-asm 后备均未预批，届时凭真机失败证据再提 owner。
- 本节为文档级增量，未动产品代码；下文 v0.2.7 发布验收结论不受影响。

### 0.1 R1（F3 图片成卡）执行进度与证据边界（2026-12-29）

R1 增量在独立 worktree `wt-r1` 分支 `feat/r1-card-images` 施工，实现范围严格限于执行计划 §4 #1–#12（F3 图片成卡；不碰 CSV 契约、半自动/自动判定规则、visualRegistry/VIEW_KINDS、运行时依赖、PNG 转换、jsdom 组件测试、壳 `saveBinaryFile` 桥）。

- **已完成（无头 + 单测 + 门禁，均沙箱内真实运行）**：
  - 前端单测 271 通过 / 0 失败（基线 260，新增 11 例：门槛纯图/纯 SVG/混合、图片快照存在/失效跳过、`listImageFileIds` 含软删、preserve 集内存夹具）；`pnpm type`、`pnpm lint`（0 warning / 0 error）、`pnpm build` 退出码 0。
  - Playwright 无头探针（真实 Chromium IndexedDB + 真实 UI 点击/上传/导入）：图片消息渲染 → 手动成卡 → 复习 CardFace 图片 `<img>` naturalWidth>0 → ZIP 导出下载 / 导入替换往返后图片仍渲染 → 删会话保留被卡引用原图（f1），非引用图（f2）随会话清理；390×844 与 1280×800 两视口无横向溢出、无 pageerror / console error。脚本 `work/r1-image-probe.mjs`，报告与截图 `work/r1-evidence/`。
  - 壳门禁：`sync-web-to-shell.sh` → `verify-shell-web.mjs` 哈希一致 → `verify-android-webview.mjs` 7 例通过 → `assembleDebug :app:lintDebug` BUILD SUCCESSFUL（0 error / 1 既有 Warning `SetJavaScriptEnabled`）；APK 落 `deliver/chat-app-debug.apk`（deliver/ 已 gitignore，不进 Git）。
- **边界与待真机项**：
  - R1 reply 侧 `svgContent` 恒 undefined（R2 再接 `svgIllustration` 状态机；本轮未提前实现）。
  - 删会话既有级联将聊天衍生卡软删（行为不变，R1 未改）：复习页隐藏软删卡；探针已核验卡记录、图片引用与原图 blob 均保留（可回收站恢复），未覆盖回收站恢复链路 UI。
  - 真机项一律待验证：真机 WebView 图片 blob 读取与渲染、删会话后图片持久化、壳内往返导入后的图片显示；沙箱无头探针不能替代真机。
  - 详细文件:条目号映射与已知取舍见 `docs/review/r1-implementation-notes.md`。

### 0.2 R3（F1 apkg 导出 new 态 MVP）执行进度与证据边界（2026-12-29）

R3 增量在独立 worktree `wt-r3` 分支 `feat/r3-apkg-new`（基线 `95d821d`，叠在已审核 R1 分支上）施工，范围严格限于执行计划 §6 #1–#8 + §12.1 #0（apkg new 态导出；不做 R2/R4/R5：不做多队列调度、不做 revlog、不做 media 打包、不做 SVG/图片入包）。

- **已完成（沙箱内真实运行，命令 + 退出码见 §0 汇报）**：
  - 依赖：`sql.js@1.17.0 --save-exact` 为唯一新增运行时依赖；未装 `@types/sql.js` / jszip / genanki，TS 缺包由本地最小 `.d.ts` 声明。
  - 端口 / 纯映射 / 组装 / 适配 / 构建：`ports/sqlitePort.ts`（`exec/run/export/close`）、`services/apkg/apkgMapping.ts`、`apkgAssembler.ts`、`apkgHash.ts`、`storage/sqlJsAdapter.ts`（懒加载 `sql-wasm-browser.js` + wasm asset 显式 URL）；`rspack.config.ts` 加 `.wasm` asset/resource。
  - 门禁：前端单测 **284 通过 / 0 失败**（基线 271；R3 首轮 +11：映射过滤/Basic/Cloze 多槽 ord/标签归一/脱敏/媒体计数；组装 DDL 无 sqlite_stat、`col.tags='{}'`、模型与 curModel 校验、notes 先于 cards、new 态调度字段、zip 条目与 `media={}`；REWORK 第 1 轮 +2：M1 due 序位按 createdAt 稳定排序、M2 Cloze 答案 `$` 特殊替换模式改函数返回值）；`pnpm type`、`pnpm lint`（0 warning / 0 error）、`pnpm build` 退出码 0。
  - **官方 Anki 后端导入门禁（§12.2）双产物均 PASS**：`work/apkg-probe/verify_import.py`（stdlib + `anki==26.11`，`import_anki_package` + `with_scheduling/with_deck_configs=True`）。Node 真 sql.js 组装产物 `work/r3-evidence/node-export.apkg`：notes=3 / cards=4，7 个内部标识 token 全列文本 + col JSON 扫描无泄漏；浏览器 Playwright 下载产物 `work/r3-evidence/browser-export.apkg`：notes=3 / cards=4，9 个 token 无泄漏。逐卡核对 ord / type=0 / queue=0 / due 序位 / 字段 / 标签均通过。
  - Playwright 无头探针 `work/r3-apkg-probe.mjs`：管理页 Anki 包按钮 → 真实点击捕获下载 → 摘要「4 张卡（3 条笔记）· 1 张卡含图片未带入 apkg」→ 帮助弹窗 apkg 说明可见；390×844 与 1280×800 无横向溢出、无 pageerror / console error；WASM 不可用（注入禁用 `WebAssembly`）时按钮禁用 + 显式「不支持 Anki 包导出」提示，无白屏。报告与截图 `work/r3-evidence/`。
  - 壳门禁：`sync-web-to-shell.sh` → `verify-shell-web.mjs`（286 文件哈希一致）→ `verify-android-webview.mjs` 7 例通过 → `assembleDebug :app:lintDebug` BUILD SUCCESSFUL（0 error / 1 既有 Warning `SetJavaScriptEnabled`）。APK 落 `deliver/chat-app-debug.apk`：**2,855,278 字节，sha256 `c8b685df46e4851858b715243e15a4b7a5b6e7fdbd1d26a347b63d84f787ba65`**；APK 内已打包 `sql-wasm-browser.68ea142d.wasm`（688,280 B）资产，286 个 `assets/web/` 条目与 `web/dist` 逐字节一致。
- **边界与待真机项（不等于实机可用）**：
  - 本门禁为官方后端消费端导入核验 + 无头 Chromium 探针，**不等于 AnkiDroid 实机导入验证**；壳内 `file://` 下 wasm 加载、blob 落 Downloads、WebView 下载回调均整体延后待真机（§3.1 / §9）。
  - R3 只写 new 态（`type=0/queue=0/ivl=0/factor=2500/reps=0/lapses=0`，due=创建时序位 1..N）；learning/review/suspended 队列分形、revlog、media 图片/SVG 入包留 R5。含图卡 / diagram 卡按无图导出并计入 `skippedMediaCount`，不携带媒体名。
  - 映射表与已知取舍见 `docs/review/r3-implementation-notes.md`；未提交 `work/r3-evidence/*.apkg`（二进制留本地），提交的是探针脚本与脱敏 JSON / 摘要。

### 0.3 R2（F4 SVG 教学图解：运行时后台生成者—机器+AI 双层审查—放行上屏 + §13.7 v2 双预算池/递增超时）执行进度与证据边界（2026-12-30）

R2 增量在独立 worktree `wt-r2` 分支 `feat/r2-svg-loop`（基线 `50c296a`，已含 R1/R3 并合入 `docs/solidify-cards-export-plan`）施工，范围严格限于执行计划 §2.1–2.4、§3.4、§5、§12.3–12.7、§13 全部；未做 `git add/commit/push/PR`，未触碰 `chat-app`、`wt-r1`、`wt-r3`。

- **已完成（沙箱内真实运行，命令 + 退出码见 `docs/review/r2-implementation-notes.md` §2）**：
  - 流水线 / store / 端口 / 提示词解析 / 机器审查 / 布局探测端口 / 配置归一 / 成卡 done-only 透传 / 归档 v5 / 净化加固 / UI 卡片与设置面板 / i18n 成对，落点见 notes §1 表。
  - Web 门禁：`pnpm type` 0；`pnpm lint` 0 warning / 0 error；`pnpm test` **342 通过 / 0 失败**（基线 335，REWORK +5，第 2 轮再 +2：`url(` blanket 拦截正反例）；`pnpm build` 0（286 产物）。
  - 壳门禁：`sync-web-to-shell` 286 文件哈希一致；`verify-shell-web.mjs` PASS；`verify-android-webview.mjs` 0 失败；`assembleDebug :app:lintDebug` BUILD SUCCESSFUL，lint **0 error / 1 既有 Warning**（`SetJavaScriptEnabled`）。APK 落 `deliver/chat-app-debug.apk`：**2,880,072 字节，sha256 `edcf92f75acdb14fdb2d906d517414ae5168f6a4ed96bdf376964b8c30584955`**（基于本轮 REWORK 最新源码重出，assets/web 与 web/dist 逐字节一致）。
  - **假 SSE Playwright 探针已闭环**：`work/r2-svg-probe.mjs` 自起静态 server + 假 OpenAI 流，按 system prompt 区分 generator/reviewer，真实 `page.click` 交互、真实 `setTimeout`/TimerPort 超时，经 `configureTesting` 内部注入口注入小超时（不落盘、不放宽用户区间）；报告 `work/r2-evidence/probe-report.json` **37 项断言全 PASS**（坏稿未进 DOM、SafeSvg 放行、成卡 backBlocks raw-svg、复习可见、归档往返、慢/死流看门狗、审查超时只重审、预算耗尽两按钮、取消保留旧图、重进恢复、DOM 安全、卡片计算底色非透明、宽视口失败占位帧）。截图矩阵落 `work/r2-evidence/shots/`（390×844 / 1280×800，含生成中/审查中/修订中/放行浅色+深色/失败占位/复习 raw-svg/设置默认 4 项 + 高级 8 项同框 + 风险三态，设置态两视口共 6 张；宽视口失败两按钮帧由探针 `shot-failure-actions-1280.png` 佐证）。
  - **真实模型 `deepseek-flash` 回归如实记录**：脚本 `work/r2-real-model.mjs`（窗口 ≥200s），3 题（大气冷暖锋/气旋、数学相似三角形、物理斜面受力），首轮通过 **1/3**；数学题 done、9.06s、AI 评分 88，脱敏 SVG `real-samples/2-math.svg` + 两视口 + 深色截图落盘。**M1 根因**：上一轮「模型偶发只回 reasoning」为错误归因，真因是 OpenAI 线 `openaiCodec.ts` 丢弃 `thinking` 字段致思考链未关闭；修复后透传 `thinking:{type:'disabled'}`，响应回落 9–19s 量级。大气、物理两题经机器+AI 审查闭环到 `review_rejected_exhausted`，草稿与审查意见留存；无头离屏 getBBox 探测抖动待真机复核，未在生产侧改提示词/通道兜底。明细见 `work/r2-evidence/real-samples/summary.json`。
- **待真机（不等于真机可用）**：
  - 待真机：WebView `file://` 下 SVG 渲染/网络/成卡、后台冻结续流、真机叠字与越界核查；沙箱无头探针不能替代真机。
  - 实现取舍与核对结论（`provider_error` 不扣池/不进超时重发、归档 `svg_illustration` v3/v4 兼容、额外字段读取丢弃）见 `docs/review/r2-implementation-notes.md` §3、§4。

### 0.4 R4（F2 对话成卡 interactive MVP）执行进度与证据边界（2026-12-30）

R4 增量在独立 worktree `wt-r4` 分支 `feat/r4-interactive-cards`（基线 `1d9f079`，叠 R1/R2/R3）施工，范围严格限于执行计划 §7 #1–#7 + spec §3.2（F2 对话成卡；不做合并/拆分/换题型、不改 CardAiComposer 契约、不动半自动/自动判定规则/CSV 契约/visualRegistry/VIEW_KINDS/R2 SVG 参数/壳 `saveBinaryFile`，不加 npm 依赖，不写 jsdom 组件测试；确认成卡前不写持久化 `status='candidate'` 卡）。

- **已完成（无头 + 单测 + 门禁，均沙箱内真实运行）**：
  - 前端单测 **361 通过 / 0 失败**（基线 342，新增 19 例 `web/test/learningInteractiveCard.test.ts`：解析器全口径、适配器流收集/超时/四分类/截断/followUp、draft 入库互异键/复用/非法 cloze/组 seq/一致性拒绝/降级/软删恢复/不传判别串哈希回归）；`pnpm type`、`pnpm lint`（0 warning / 0 error，244 文件）、`pnpm build` 退出码 0。
  - Playwright 无头假流探针 `work/r4-interactive-probe.mjs`：**24 项断言全部 PASS，0 error**（确认前零写库/零建组、4 候选渲染、编辑稿保留未走抽取、模式 A 一组 seq `[1,2,3]`、重入 reused 不增卡、追问携带 point/instruction、坏稿手动重试恢复、超时零自动重发请求计数恰 1、两视口无溢出/无 pageerror/console error）；报告与截图 `work/r4-evidence/`。
  - 真实模型回归 `work/r4-real-model.mjs`（deepseek-flash，OpenAI 兼容，`thinking:{type:'disabled'}`，凭据仅进程环境变量注入不落盘/不入截图/git）：浏览器真实 UI 端到端 9 候选一次解析成功、2027ms，确认 3 项全部 `已新建`（卡数 0→3）；脱敏 JSON 与统计 `work/r4-evidence/real-model/summary.json`，截图 `work/r4-evidence/shots/real-r4-*`。首轮模型曾用下划线占位 cloze 被 `cloze_invalid` 拒绝，提示词增补 `==词==` 槽位规则后复跑通过。
  - 壳门禁：sync → `verify-shell-web.mjs` 哈希一致（286 文件）→ `verify-android-webview.mjs` 7/7 PASS → `assembleDebug :app:lintDebug` BUILD SUCCESSFUL（0 error / 1 既有 Warning `SetJavaScriptEnabled`）；APK 落 `deliver/chat-app-debug.apk`（2,634,480 B，sha256 `3990dacb314f67b09a3e663ccfee572da6e8340d732c6a7181089143102ad778`）。
- **边界与待真机项**：
  - diagram 草稿 R4 无 SVG 入参，安全降级 `qa`；图卡 SVG/插图入面留后续；cloze 仅认既有 `==词==` 标记，下划线占位项 `cloze_invalid` 拒绝（不产坏卡）。
  - 追问为单轮、每候选一次；合并/拆分/换题型留 R5。
  - 真机待验：WebView 长连接/后台冻结续流、`thinking` 透传与流式渲染、弹窗小屏滚动/焦点/软键盘遮挡、确认后复习/管理页展示与组归属；沙箱无头探针不能替代真机。
  - 详细口径、取舍与文件清单见 `docs/review/r4-implementation-notes.md`。

### 0.5 R5（F1 apkg 增强收口）交付摘要（2026-12-30，沙箱门禁全绿，待独立审核）

R5 增量在独立 worktree `wt-r5` 分支 `feat/r5-enhancements`（基线 `940c01c`，叠 R1/R2/R3/R4）施工。范围：① 四队列调度 + revlog 映射；② media 完整入包（R1 图片 + 合法 SVG，坏 SVG / 失效附件降级占位，去重）；③ AI 成卡 raw-svg 回归 + 官方 Anki 26.11 导入核验；④ R4 面板合并/拆分/换题型/多轮追问。

- **Web 门禁全绿**：`pnpm type` 0 error、`pnpm lint` 0 warning/0 error（251 文件）、`pnpm test` **390 通过 / 0 失败**（基线 361，R5 累计 29 例：17 apkg R5 + 8 ops + 3 service SVG + 1 composer history）、`pnpm build` 退出 0。
- **两份官方导入对账均通过**：Node fixture（notes=6 cards=6 media=2 revlog=3，11 个脱敏 token 零出现，媒体字节级比对通过）；浏览器管理页真实点击下载的 `browser-export.apkg`（notes=10 cards=10 media=2 revlog=2，4 个脱敏 token 零泄漏，PNG/SVG 字节比对一致，坏 SVG 未入包降级），均经 `import_anki_package(with_scheduling=True, with_deck_configs=True)` 核验。**dueCheck 官方 `is:due` 实证**：逾期 5 天复习卡今日到期（clamp 0）、未来 10 天复习卡未进今日到期集合；Node 与浏览器两份包结论一致。汇总 `work/r5-evidence/anki-import-summary.json`、`work/r5-evidence/browser-anki-import-summary.json`。
- **规则层与单测**：四队列 type/queue/due/ivl/factor/reps/lapses、revlog ease/usn/type/ivl/lastIvl/cid、媒体 MIME 白名单 / 守卫过滤 / 去重 / 降级 / 字段回指均有 Node 单测；service 级 SVG 透传（done 才入 raw-svg、非 done 不带、入媒体回填 `<img src>`）3 例；`verify_import.py` 升级 media 契约 + revlog 核验，无媒体时仍兼容 `{}`；R3 旧组装脚本 `build-r3-apkg.mjs` sql.js 改相对脚本位置解析后 exit 0，R3/R4 旧探针回归全绿。
- **④ 面板已接线**：合并（≥2 勾选可用）/ 拆分（≥2 非空行，原位 N 子候选）/ qa↔cloze 切换与槽位预览 / 多轮追问（上限 8 轮，历史指令要点回灌 `followUp.history`）/ N3 失败内联报错 / N5 父项丢弃级联取消子项勾选；确认仍走 `createDraftCards`，确认前 IndexedDB 零写入，合并/拆分/手改稿原样落库。i18n zh/en 成对 9 键，CSS 仅复用 theme 已有变量。
- **Playwright 假流探针**：`work/r5-enhancements-probe.mjs`，**33 项断言全过、`errors:[]`**；11 张两视口截图落 `work/r5-evidence/shots/`（390×844 ×7、1280×800 ×4），经 Read 逐张目检无重叠/截断/溢出。断言：初始 4 候选、确认前零写入、合并 2→1、拆分 1→2、cloze 槽位 2 个、第 2 轮请求携带第 1 轮历史、N3 内联报错且候选=4、确认后落库 3 张合法卡、非法 cloze 未产卡、修订稿未被重抽。N3 分支已收紧：断言前页面若已关闭/上下文断开，对应 check 记 FAIL 并非零退出，不兜底记 true。
- **壳 / APK 门禁全绿**：`sync-web-to-shell.sh` 286 文件同步；`verify-shell-web.mjs` assets/web 与 dist 哈希一致；`verify-android-webview.mjs` **7/7 PASS**；`./gradlew :app:assembleDebug :app:lintDebug` BUILD SUCCESSFUL，**0 error / 1 既有 Warning**（`MainActivity.java:73` `SetJavaScriptEnabled`）。产物 `deliver/chat-app-debug.apk`（独立审核者清空构建产物后净重建，已同步覆盖 deliver 副本）：size **2,637,708 bytes**，sha256 **`77c66d531aa851bacd7d62e45dcea2156782804560c19263d3b3993d606789be`**，APK 内 286 个 `assets/web` 文件与 dist 哈希 286 same / 0 diff。
- **待真机（不得宣称已验证）**：AnkiDroid 实机导入与媒体/SVG 渲染、WebView `file://` sql.js wasm、实机 SVG 内框底色、后台冻结续流、附件落 Downloads；沙箱无头探针不能替代真机。真实模型轻回归未跑（Key 仅进程环境变量注入，不落盘/不入截图/不入 Git）。
- 调度口径：review / suspended-review 写 `due = Math.max(0, Math.floor((card.due - crtMs) / 86400000))`，即**相对 `col.crt` 的偏移天数**（`crtMs` 与写入 `col.crt = Math.floor(crtMs/1000)` 的毫秒基准严格一致，避免 1ms 边界偏差）；learning 仍 epoch ms 直译，new 仍序位 1..N。官方 `is:due` 检索实证：逾期卡 clamp 0 今日到期、未来卡不到期。详见 `docs/review/r5-implementation-notes.md`。
- R1–R5 代码增量均经独立实现；各增量待 / 过独立审核，叠放 PR 链 #4/#5/#6/#7/#8 + R5 PR 待提。沙箱不替代真机验收；R6 vision 未批准不做。

## 0a. 2026-12-30 cleanup 批次：R5 产物对账、表外失败码口径与施工状态（独立审核 PASS，已提上游 PR）

> 状态：本轮 cleanup 代码在 fork 分支 `feat/post-review-cleanup` 完成本地提交并推 fork；独立审核 Round 1 REWORK → 返工 → Round 2 复审 **VERDICT: PASS（must-fix = 0）**。已提上游代码 cleanup PR：**[#10](https://github.com/cjq1235/dschat-byok/pull/10)**（base `main`，head `ki0p-ec:feat/post-review-cleanup`，head commit `06a3d72545fcc01a42427fcd8a820b46a165f740`，提 PR 时 state OPEN）。由 owner 审核合并，本批次不自行合并、不直推 `main`（**2026-12-31 注**：PR #10 现已合入 `main`，此处「OPEN」为提 PR 时点状态）。真机相关项一律标 **待真机验证**，沙箱无头探针与沙箱构建 APK 不能替代真机验收。
>
> 最终实测门禁结论（沙箱）：`pnpm type` exit 0；`pnpm lint` 0 warning / 0 error（256 文件）；显式 TAP 单测 **412 pass / 0 fail**（基线 390，+22，动态公式成立）；`pnpm build` exit 0；K2 锚点自检 pre 74/74、post 96/96，均 exit 0；无头探针 **62 checks 全 ok、`errors: []`**；Android WebView 校验 **7/7 PASS**，`assembleDebug` / `lintDebug` BUILD SUCCESSFUL（0 error / 1 既有 `SetJavaScriptEnabled` warning），tracked `*.java` 零 diff。本轮沙箱 APK size/sha256 与本节下方留痕核对一致。

### R5 净重建包对账（C7a，只读核对 `wt-r5`）

- R5 独立审核者清空构建产物后净重建包：size **2,637,708 字节**，sha256 **`77c66d531aa851bacd7d62e45dcea2156782804560c19263d3b3993d606789be`**；该值与 `wt-r5/docs/handoff.md:48`、`wt-r5/docs/review/r5-implementation-notes.md:134`、`wt-r5/deliver/chat-app-debug.apk` 三者一致。
- 双 APK 历史对齐说明：执行者落盘包 **2,921,140 字节 / `d87fe…`** 与审核者净重建包 **2,637,708 字节 / `77c66…`** 的大小差异来自增量打包 zip 对齐填充（R5 报告 R2.7），非产物内容缺失。主 checkout `chat-app/deliver/` 下 12-25 旧包 **2,445,312 字节 / `5f314b0e3fc2fd0e31e4e9e28d187fdb428cb9df7dfa090628215feaa4afd5db`** 仅为历史留痕，**不作 R5 对账基准**。
- 本轮 cleanup 沙箱构建留痕（非真机验收包）：`deliver/chat-app-debug.apk`，size **2,899,476 字节**，sha256 **`cc5a7187935a5ef70fc933f60d681d4c1f1b72ef79f6a29743c18366ea8b82a4`**；沙箱 `assembleDebug` / `lintDebug` 产物，**待真机验证**，不代表已装机复验。

### `provider_error` 表外非超时码口径（C7b，与 `docs/2026-12-29-cards-export-svg-spec.md` §3.4 后条目一致）

- 除 `stage_timeout` / `timeout_total` / `review_rejected_exhausted` / `review_timeout_exhausted` / `aborted` 五个既有码外，HTTP 4xx/5xx、网络错误、审查 JSON 非法等非超时错误统一落 **`provider_error`** 表外码。行为口径：**不扣审查修订池、不扣超时重置池、不自动重发、不打回 generator**，零自动重试；与既有「接口/生成失败（非超时），请重试」静态降级文案一致。

### 入库纪律（C7c，保持不入库）

- `web/.github/` 未跟踪目录、`wt-r1/work/r1-evidence/r1-roundtrip.zip` 永不入库；提交只逐项显式 `git add`，禁止 `git add .` / `-A`。

## 1. 一句话结论

v0.2.7 已作为 [GitHub prerelease](https://github.com/cjq1235/dschat-byok/releases/tag/v0.2.7-preview) 分发，包含半自动 / 自动 AI 整理成卡、软删候选显式恢复修复和 Anki 导入帮助；258 项前端单测（v0.2.7 历史时点数字）及 Web 门禁通过。真机 R1 已验证手动原文卡、半自动真实回复与候选确认、自动连续组 `building`、Anki 帮助和 CSV 在 AnkiDroid 中真实导入 4/4。发布附件已回下载并与真机 R1 文件逐字节核对一致。当前结论只覆盖第 3、4 节列出的场景，**公开预览不代表全应用 P0 或所有成卡组合验收完成**。

## 2. Git 与交付状态

- 本轮准确提交、合并与推送结果以 `git log`、`git status` 和远端核对为准，不在文档中绑定瞬态分支状态。
- 本轮源码变更覆盖：软删候选与两套 CardPort 行为一致性修复；手动原文 / 半自动候选 / 自动正式卡的 AI 整理链路；本地证据归一化、AI 失败零写入与用户显式重试；Anki 导入帮助及相应回归测试。
- GitHub Release `v0.2.7-preview` 指向源码提交 `192a61145b806b34ea2a5ea0cdf530e8652092ef`，附件为 `deepchat-debug-v0.2.7.apk`；上传源是已验收的 `deliver/chat-app-debug.apk`，未重新打包。
- `work/device-validation/` 是本地证据目录，原始截图、XML、网络日志和导出正文不随源码或 Release 一并公开；`.claude/` 与本地独立探针也不纳入提交。
- `deliver/` 被 `.gitignore` 排除，APK 不随 Git 提交传递，而是通过上述 Release 单独分发；下载后应核对第 4 节 SHA-256。

仅克隆公开仓库不会得到原始真机证据；共享时必须区分源码提交、Release APK、脱敏报告和受控原始证据。

> 2026-12-26 更新：本轮已收口——PR1（v0.2.2）、PR2（学习工作区，仅含同事 fork 提交 `ec22ff6`）、PR3（本机后续两个 commit）先后合入 `main`（`bacb548`）。教训：同名分支曾分叉于 `ki0p-ec` fork 与 `origin` 两处，PR 只合入了 fork 侧 head，造成本机提交短暂"缺失"；已通过补 PR 补齐。今后约定：功能分支只推 `origin`，fork 仅用于接收外部 PR。（**2026-12-31 注**：此条为 2026-12-26 旧约定，与 §0「功能分支只推 fork `ki0p-ec/dschat-byok`、向上游提 PR」口径冲突；后续推送目标以 owner 当次明确指令为准。）

## 3. 当前进度，按证据层级划分

| 项目 | 状态 | 可以继续依赖的结论 |
|---|---|---|
| 记忆卡片集中交互修复 | 前序真机通过 | 2026-12-26 已用真实 ADB 触控复验候选操作区、textarea 自动撑高、Markdown 预览、管理编辑、复习 sticky 评分与待复习自动刷新 |
| AI 成卡 R1 | 本轮真机通过 | 手动卡保留原文及 3 个本地 fixture HTTPS 来源；半自动消息经 Android Enter 提交，真实回复生成 1 张 AI 候选并在确认后同 ID 转正式卡；自动生成 1 张正式 AI 卡及 mode A `building` 连续组 |
| 软删与端口一致性 | 自动化回归通过 | 软删候选仅在显式手动保存时恢复；内存与 IndexedDB `listCandidates` 均过滤软删记录；完整真机恢复组合未在本轮展开 |
| 前端类型 / lint / 单测 / 构建 | 已完成 | AI 成卡收尾复跑：type 通过；lint 0/0；**258 通过、0 失败**（v0.2.7 历史时点数字）；生产构建成功 |
| Android 静态 / assemble / lint | 候选包门禁已完成 | 284/284 资产与许可证检查通过；静态 **7 通过、0 失败**；`assembleDebug` / `lintDebug` 成功。lint 为 0 错误、1 个 WebView JavaScript 既有警告，不写成 0 警告 |
| v0.2.7 公开预览 APK | 已构建、安装并发布 | 原真机候选已上传到 `v0.2.7-preview`；覆盖安装未卸载、未清数据，发布附件回下载后大小、SHA-256 与逐字节比较一致 |
| Android JSON / Markdown / CSV 导出 | 真机通过 | 前序三种格式真实落盘 Downloads；AI R1 的 CSV 为 4 行、无表头、每行 3 列，均排除回收站卡片 |
| AnkiDroid 真实导入 | AI R1 通过 | 找到 4 条、导入 4 条，正反面和 Tags 逐张核对；首行是此前软删验证卡，后三行为自动、半自动、手动卡 |
| AI R1 测试数据清理 | 已核对范围 | 专用 Anki 牌组与两份本轮导出副本已删除；其他用户牌组和预先存在的 CSV 保留，DeepChat 内 R1 会话与卡片保留供复查 |
| 其他聊天 / ZIP / 存储等全量场景 | 不在本轮通过范围 | 真实 Web 工具到 AI 成卡、AI 故障注入、策略/形态交叉组合、mode A 封组与整组复习，以及其他全应用场景不能由局部结果外推 |
| 报告 | 已完成 | 前序：`work/device-validation/2026-12-26-v0.2.7/REPORT.md`；AI R1：`work/device-validation/2026-12-26-ai-cards-r1/validation-report.md` |

原始证据分别位于上述两个本地目录，不直接公开提交。旧目录只代表当时版本，不能与本轮结果合并成“全部通过”。

两个本地独立探针不随仓库公开；其用途、运行命令、历史结果与证据边界统一登记在[学习卡片本地审计探针索引](review/learning-cards-local-probes.md)。成卡 / 调度探针对应 TD-030 / TD-031，软删浏览器探针只支撑无头 IndexedDB 证据，均不扩展本轮真机通过范围。

## 4. 当前 0.2.7 公开预览 APK（原真机候选）

- Release：[v0.2.7-preview](https://github.com/cjq1235/dschat-byok/releases/tag/v0.2.7-preview)。
- 发布附件：`deepchat-debug-v0.2.7.apk`；本地上传源：`deliver/chat-app-debug.apk`。
- 包名：`com.selfdeep.chat.debug`。
- versionCode / versionName：`9 / 0.2.7`。
- 大小：2,451,365 字节。
- SHA-256：`81247241a9ff6f8e8cfae41a3a3922f6ca40fc7825abf5b5c12580199da950a6`。
- 覆盖安装后设备版本：9 / 0.2.7；AI R1 已直接核对上述文件大小与哈希。
- 发布时已用 `aapt` 复核包名、版本与权限，并用 `apksigner` 验证 Android Debug 签名；GitHub 附件回下载后与原文件逐字节一致。
- 权限模型：未新增存储权限；Android 文本下载桥仅允许本地页面、白名单文件名与 JSON / Markdown / CSV MIME。
- 包内 `assets/web`：最终修复构建同步 284 个文件；许可证清单随包。

该 APK 是本轮真机验收候选的原文件，现作为 debug 预览包分发。门禁中的 `assembleDebug` 只验证编译，不替换 `deliver/` 中已安装并复验的候选文件；若产品代码或资产发生变化，必须重新同步、打包、核对哈希并复验，不能沿用本结论。

签名证书指纹不是私钥，可以记录；debug keystore 和口令不能提交到 Git。另一台机器自行生成的新 debug 签名通常不能覆盖升级这台手机上的既有应用。不得为绕过签名而卸载真实应用或清空数据。

## 5. 跨系统职责，避免两位维护者混用环境

### 构建环境

本轮完整构建门禁在 **WSL Ubuntu 24.04** 执行：Node.js 22、pnpm、JDK 17、Android SDK 34。Windows 用于 ADB、UI 转储和 CDP 证据采集。

`work/device-validation/build-apk-in-wsl.sh` 和 `inspect-apk.sh` 含 `/mnt/d/deepchat`、`/opt/android-sdk` 等**当前机器路径**，不是跨平台默认配置。`D:\gaoji\adb.exe` 同样只是当前 Windows 主机的 ADB 路径。另一位维护者应先替换为自己的仓库、SDK 和 ADB 路径，不要原样复制后把路径错误判为产品故障。

这些辅助脚本和原始证据目前也未被 Git 跟踪，仅克隆仓库不会得到它们；接续验收不依赖这些本机脚本，使用下面的通用命令和已共享的仓库脚本即可。若确需交接原始证据，应另行脱敏、打包并说明目录结构。

通用构建顺序如下，在 macOS / Linux / WSL 的 Bash 仓库根目录执行；Windows 维护者推荐使用同一 WSL 流程，或在 PowerShell 中采用 `README.md` 给出的前端等价命令：

```bash
cd web
pnpm install
pnpm type
pnpm lint
pnpm test
pnpm build
cd ..
bash work/sync-web-to-shell.sh
node work/verify-shell-web.mjs
node --test work/verify-android-webview.mjs
bash shell-android/build-apk.sh
```

Android 构建前确认 `JAVA_HOME` 指向 JDK 17，`ANDROID_HOME` 或 `ANDROID_SDK_ROOT` 指向 SDK 34；按项目约定清除代理环境变量。Windows 前端命令的已知 shell 差异及等价写法见 `README.md`，不要把 Unix loader 或 `NODE_ENV=...` 的解析失败写成测试失败。

### 真机环境

当前仅一台华为 LIO-AN00m，Android 10 / API 29。ADB 命令中的设备包名固定为 `com.selfdeep.chat.debug`；不要把独立诊断包 `.probe` 的结果冒充正式 debug 包结果。

同一时刻只由一方操作手机。继续测试前先确认没有另一位维护者或自动化任务正在输入、安装或清理数据。CDP 只读取非敏感状态、网络和异常；界面操作使用真实 ADB 输入，不用 JavaScript `.click()` 冒充真机操作。

## 6. 接手后的继续顺序

1. 阅读本文件第 1–5 节与 AI R1 的 `work/device-validation/2026-12-26-ai-cards-r1/validation-report.md`，先核对 Release 附件或当前候选 APK SHA-256；前序集中交互报告位于 `work/device-validation/2026-12-26-v0.2.7/REPORT.md`。
2. 区分三类证据：`gate-web.log` / `gate-android.log` 是本地门禁，APK 安装信息是设备状态，截图与 XML 是真实交互证据；Release 上传与回下载校验只证明分发一致，不能替代这些验收证据。
3. 若产品代码或 Web 资产有变化，重新执行同步、构建、安装和受影响场景的真机复验，不沿用旧哈希或旧截图。
4. 本轮未覆盖的聊天全链路、v4 ZIP 真机往返、存储安全、窄屏、中英文、后台与锁屏仍需按 `docs/device-test-plan.md` 独立验收。
5. 回收站永久清空、Anki 原生挖空、SRS 进度迁移和 Markdown 在 Anki 中的渲染均属于另行产品决策，不在本轮自动扩展范围。
6. 原始证据公开前先脱敏；只提交明确审阅过的源码、测试和文档，不使用 `git add .`。

## 7. 证据与隐私门禁

不要把整个 `work/` 或 `work/device-validation/` 直接 `git add` 后公开推送。原始 `uiautomator` XML、截图和 ZIP 可能含私人会话标题、正文、附件或其他本机信息，即使 API Key 被掩码也不等于可以公开。

共享前应当：

- 只选择必要的脱敏摘要、网络状态、异常类型、版本与哈希；不共享 Key、Authorization、Cookie、完整对话正文或未脱敏 ZIP。
- 将原始私密证据留在受控本地位置，公开仓库只放脱敏报告。
- 不提交 `deliver/`、`deploy/`、`local.properties`、keystore 或本机凭据。
- 不使用 `git add .` 一并收纳无关的本机目录；逐项审阅待提交文件。
- **本地受控路径统一口径（2026-12-31）**：本文件、`docs/device-test-plan.md` 与 `docs/progress.md` 中指向 `work/device-validation/` 的路径（含 2 份本地脱敏汇总 md）均为**验收机本地受控路径**，已加入 `.gitignore` 不入库；仅克隆公开仓库不会得到这些文件，结论以 `docs/` 内脱敏报告为准。`work/comment-scan-probe/` 仅 `scan-comments.mjs`、`ports-ast-check.mjs` 与 `README.md` 入库（`eslint-smoke.mjs` 等废弃链脚本和诊断草稿留本地）；`work/reviews/cards-*` 两个审计探针按[本地探针索引](review/learning-cards-local-probes.md)维持本地未跟踪；`.claude/` 与 `work/deepchat-src.*` 已忽略。

## 8. 文档口径

- [`docs/README.md`](README.md) 是 `docs/` 下全部文档的统一索引（本目录下的 `README.md`）；新增或移动文档时须同步补链，避免零入链孤儿。

- `README.md` 的 v0.2.7-preview 是当前公开预览 Release，下载附件名、大小和 SHA-256 已与本文件对齐。
- `docs/progress.md` 是历史流水，最新一条为 2026-12-30～31 PR #4～#10 合并与合并后真机验收（此前为 2026-12-27 v0.2.7-preview 分发与回下载校验）；旧条目的 APK 哈希和版本只代表当时，不应覆盖本文件的当前发布信息。
- `docs/plan.md` 是阶段路线图，顶部与当前里程碑已明确状态以本文件为准，不能把历史 ✅ 当作本轮全量验收结论。
- `docs/device-test-plan.md` 是判据与实测回填；方案存在不等于任务已执行，任一轮局部观察都不等于完整通过。
- 本文件是当前交接快照。后续每完成一个可验证阶段，应更新第 1、3 节，并保留未通过项和证据边界。

## 9. 历史记录：2026-12-26 13:11 增量交接（乱码排查与当时未提交修复）

> 本节只保留 13:11 时点的排查记录。其中“未提交、未过门禁、未上机”、旧候选版本和授权描述均已被后续工作替代；当前事实以第 1–8 节及 v0.2.7 报告为准。本文件全文已做字节级核对：UTF-8 无损坏、无 BOM；此前 PowerShell 默认编码（GBK）读取 UTF-8 文件造成的乱码显示是采集侧假象，不是文件问题。后续读证据文件一律显式 `Get-Content -Encoding UTF8` 或用编辑器直接打开。

### 9.1 真机乱码问题与修复方向

- v0.2.5 冻结包装机后，验证学习工作区时发现记忆卡片面板显示异常。证据（均未跟踪，不入公开仓库）：
  - `work/device-validation/2026-12-26-v0.2.5/04-learning-garbled-sidebar.{png,xml}`（09:51）
  - `04-learning-garbled-panel.{png,xml}`（09:52）
  - `cards-garbled-before.png`（10:06）
  - `04-learning-garbled-current.png`（11:29）、`04-learning-garbled-awake.{png,xml}`（11:30）
  - `05-manual-report.png`（11:43；与 `04-learning-garbled-current.png` 字节数同为 11,090，疑为相同空白/占位截图，待确认）
- 根因方向（据修复代码反推，尚待图像复核确认）：卡片正反面此前用纯文本 div 直出，`==挖空==` 标记与 Markdown 语法按字面显示，观感即「乱码/脏版面」。注意区分两件事：真机 UI 显示问题 vs PowerShell 读 XML 时的终端乱码假象，后者与产品无关。
- 已写但**未提交、未过门禁、未上机**的修复（工作区未提交改动）：
  - `web/src/components/learning/CardsPanel.tsx`：卡片正反面改经 `Markdown` 组件渲染；挖空卡正面用 `formatClozeFront` 生成隐藏/揭示题面；空 `backText` 不再渲染空块。
  - `web/src/learning/services/clozeView.ts`（新文件）：纯函数 `formatClozeFront(front, slots, revealed)`，复用 `parseCloze`（`learning/services/srs.ts`）做掩码；揭示时只剥 `==…==` 标记，不改卡片快照。
  - `web/test/learningClozeView.test.ts`（新文件）：3 个用例——显式挖空、关键词挖空、无有效槽位兜底。
  - `web/src/components/learning/CardsPanel.module.css`：新增 `cardMarkdown` 等卡片 Markdown 视图样式。
- **规则冲突提示**：0.2.5 候选 APK 已冻结，本轮真机验收约定「不改产品代码、不重打包」。上述修复是冻结后写下的，属于下一版本（建议 versionCode 8 / 0.2.6）的改动，不能并入本轮验收结论；当前设备上仍是冻结版行为。

### 9.2 仓库卫生新发现

- git status 报告仓库根存在两个未跟踪杂项目录：名为 `C` + 私有区字符 U+F03A + `Userscjq` 的目录（疑似 `C:\Users\cjq` 路径在某次引号错误的写入中被当成相对目录名），以及 `Microsoft/`。本轮未核查内容；处理前先看内容再删除或归档，禁止 `git add`。
- `docs/superpowers/` 未跟踪，内容未核。
- `web/src/learning/services/clozeView.ts`、`web/test/learningClozeView.test.ts`、`docs/handoff.md`、`work/device-validation/` 均未跟踪。

## 10. 历史未决项（只用于追溯，勿当当前状态）

1. ~~真机「乱码」的准确形态~~ **部分结论（2026-12-26 增量）**：应用外壳中文经 uiautomator XML 确认无字符集乱码；冻结版卡片正反面纯文本直出 `==…==` 与 Markdown 标记，与假设 (a) 一致；但执行环境无法读图、复核时学习域四个 IndexedDB 存储均为空，图像级最终确认仍缺，已回填 `docs/device-test-plan.md` §2.1。
2. ~~`formatClozeFront` 边界~~ **已覆盖**：新增 3 用例（同答案多槽位、标记/未标记同词混合、>20 字符标记回退），现 6 例全过；逐槽位 `replace` 行为与 `parseCloze` 的 `masked.replace` 一致（均首个匹配），未改实现。
3. ~~门禁未复跑~~ **已复跑全绿**：type 0 / lint 0/0 / test 222 过 / build 成功（WSL，Node 22.24 + pnpm 11.29.1）。
4. `02-real-chat/events.jsonl` 完整事件分类未落档；本轮仅确认存在真实 POST、HTTP 200、`text/event-stream` 与一次 `ERR_FAILED`。
5. `05-manual-report.png` 内容未读。
6. 09:40 版遗留缺口依旧：安装前完整 ZIP 备份未证实；旧数据 v11→v12、停止/多轮/重生成/分支、学习 P0 全流程、存储/安全/窄屏/中英文/后台锁屏、v4 ZIP 往返均未验收。

## 11. 历史待办（0.2.5 / 0.2.6，非当前执行清单）

> 以下条目用于追溯当时状态。0.2.5 冻结收口、0.2.6 修复和版本授权均已被后续 v0.2.6 / v0.2.7 工作替代；当前状态只以第 1–6 节及 v0.2.7 报告为准，历史“待授权”文字不构成新的操作授权。

1. 【复核】~~以图片 + UTF-8 复核乱码形态~~ → 已部分完成，结论见 §10.1 与 `docs/device-test-plan.md` §2.1；图像级确认仍缺。
2. 【门禁】~~WSL 复跑~~ → 已在本机 WSL 完成：type 0 / lint 0/0 / test 222 / build 成功。
3. 【补测】~~边界用例~~ → 已补 3 例，clozeView 共 6 例全过。
4. 【收口本轮】按冻结规则结束 0.2.5 真机轮：保留证据、未完成项如实标注，不宣称通过。（文档口径已对齐，等用户确认后视为收口）
5. 【另开版本】确认修复方向后：升 versionCode 8 / 0.2.6，走完整门禁 + `work/sync-web-to-shell.sh` + APK 校验，新哈希入档，再装机复测乱码场景。**待授权**：升版本、重打包、覆盖安装均需用户明确同意。
6. 【卫生】已核查内容：`C:Userscjq/` 为误写路径产生的 nvm 缓存残留（74M，含 node tar.xz），`Microsoft/` 为 PowerShell ModuleAnalysisCache 残留（24K），均为垃圾可删但**删除前需用户确认**；`docs/superpowers/` 含两份正式 plan/spec 文档（68K），建议保留并择机提交，不是垃圾。
7. 【授权】向仓库所有者确认 `feat/learning-memory-cards` 的 commit / push / 合并授权（远端无此分支，仅克隆得不到本地功能提交 `ec22ff6`）。**待用户答复**。
8. 【文档】本节与第 3 节已按本轮实测更新。
