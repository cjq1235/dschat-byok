# 维护者交接与当前状态

> 最后核对：2026-12-29（成卡与导出增强交接，文档级增量，未动产品代码；执行计划 §13.7 v2 SVG 循环/双预算池/递增超时配置已定稿）；2026-12-27 基线：v0.2.7-preview 发布与附件回下载校验。
> 本文件是本地开发、真机回归与发布的当前状态入口；公开预览 Release 为 **v0.2.7-preview**（versionName 0.2.7）。历史过程见 `docs/progress.md`，验收判据见 `docs/device-test-plan.md`。

## 0. 2026-12-29 交接增量：成卡与导出增强（已批准，待实施）

> **2026-12-30 进度与知识库更新**：R1/R3/R2/R4/R5 五个代码增量已各自独立审核 PASS 并向上游提 OPEN PR（合并顺序 #4 文档 → #5 R1 → #6 R3 → #7 R2 → #8 R4 → #9 R5，均为 fork `ki0p-ec/dschat-byok` 分支，未合并前 `main` 不变）。评审遗留收口与未做项分层执行方案 **v3**（独立审核 Round 1 REWORK → 返工 → Round 2 `VERDICT: PASS`）已入库 [`docs/2026-12-30-post-review-cleanup-plan.md`](2026-12-30-post-review-cleanup-plan.md)：**cleanup 批次已施工完成、独立审核 PASS，并已提上游 PR #10**（见 §0a）；§13.7 v2 超时与双预算池规则保持不变。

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

## 0a. 2026-12-30 cleanup 批次：R5 产物对账、表外失败码口径与施工状态（独立审核 PASS，已提上游 PR）

> 状态：本轮 cleanup 代码在 fork 分支 `feat/post-review-cleanup` 完成本地提交并推 fork；独立审核 Round 1 REWORK → 返工 → Round 2 复审 **VERDICT: PASS（must-fix = 0）**。已提上游代码 cleanup PR：**[#10](https://github.com/cjq1235/dschat-byok/pull/10)**（base `main`，head `ki0p-ec:feat/post-review-cleanup`，head commit `06a3d72545fcc01a42427fcd8a820b46a165f740`，state OPEN，当前未合并）。合并顺序排在 `#4 → #5 → #6 → #7 → #8 → #9` 之后，由 owner 审核合并，本批次不自行合并、不直推 `main`。真机相关项一律标 **待真机验证**，沙箱无头探针与沙箱构建 APK 不能替代真机验收。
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

> 2026-12-26 更新：本轮已收口——PR1（v0.2.2）、PR2（学习工作区，仅含同事 fork 提交 `ec22ff6`）、PR3（本机后续两个 commit）先后合入 `main`（`bacb548`）。教训：同名分支曾分叉于 `ki0p-ec` fork 与 `origin` 两处，PR 只合入了 fork 侧 head，造成本机提交短暂"缺失"；已通过补 PR 补齐。今后约定：功能分支只推 `origin`，fork 仅用于接收外部 PR。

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

## 8. 文档口径

- `README.md` 的 v0.2.7-preview 是当前公开预览 Release，下载附件名、大小和 SHA-256 已与本文件对齐。
- `docs/progress.md` 是历史流水，最新一条为 2026-12-27 v0.2.7-preview 分发与回下载校验；旧条目的 APK 哈希和版本只代表当时，不应覆盖本文件的当前发布信息。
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
