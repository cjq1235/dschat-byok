# PR #4–#10 合并后真机验收报告（probe `4800fdd`）

> 日期：2026-12-30 启动，真机执行与收尾完成于设备时钟 2026-12-31 早间（执行期间系统时钟发生过跳变并跨过 Anki 凌晨 4:00 学习日边界，统计差异已用 sqlite 逐行归因，见 §5 A-18）。
> 代码基线：`main` = `4800fdd`（= 合并时 `origin/main`，含 PR #4–#10 与合并审查修复）。本轮验收与报告阶段**未修改任何产品代码**。
> 配套文档：
> - 验收方案：`docs/2026-12-30-pr4-10-device-validation-plan.md`
> - 断言台账：`work/device-validation/2026-12-30-pr4-10-r1/EXECUTION.md`（A-00～A-19 逐项证据路径）
> - 断点与状态卡：`work/device-validation/2026-12-30-pr4-10-r1/S19-CURRENT-STATE.md`、`STATE.md`、`recheck/FINDINGS.md`
> - 全部证据根目录：`work/device-validation/2026-12-30-pr4-10-r1/`（下文相对证据路径均相对此目录）

## 0. 总体结论（一句话版）

**本轮真机验收不能整体判 PASS，但收尾恢复与机主数据保护已全部闭环。** 在 probe 包 `4800fdd` 上：卡片成卡（含存卡幂等与对话成卡面板）、SVG 取消/重生成确认/删除确认/仅安全过滤渲染与 XSS 净化/自适应尺寸、复习评分（认识/忘记）、软删归档与恢复、JSON/Markdown/CSV 落盘与导出集合精确性，以及 O2 替代链路下 APKG 内容导入 AnkiDroid（四队列/revlog/media/原生 Cloze）均验证通过；**但有三个明确未达标或阻塞的产品/环境事实**：

1. **手机端 `.apkg` 导出落盘不可用（双因阻塞）**：
   - **A-03 FAIL（新定位根因）**：华为 WebView（12.1.2.326，UA Chrome/92）在 `file:///android_asset/` 页面下 `fetch(wasmUrl)` 抛 `TypeError: Failed to fetch`，sql.js 异步实例化与回退路径均只走 `fetch`，导致 `initSqlJs` 必失败，「Anki 包 (.apkg)」按钮恒 `disabled=true`。包内 wasm 文件本身完好（688,280 B，XHR 200，`WebAssembly.validate=true`）。
   - **A-14 未达成 / 阻塞（U1）**：除按钮因 A-03 禁用外，安卓壳本身没有 `DownloadListener`，也没有二进制 `saveBinaryFile` 桥，即使按钮可用，`blob:` `<a download>` 点击预期也不落盘。本轮按 owner 拍板执行 **O2 替代链路**验证 APKG 包内容与 AnkiDroid 导入，**O2 通过 ≠ 手机端 `.apkg` 导出落盘通过**。
2. **SVG 默认「审核者把关循环」在本机 3 次真实模型全新生成均未放行 done（A-04a）**：默认 `svgReviewLoopEnabled=true, svgMaxLoopRounds=3` 下 3 次 fresh 生成全部以 `review_rejected_exhausted` /「多次审查未通过」终态结束（fail-closed 生效：未把未过审稿当 done 上屏、底部入口恢复可用）。关闭审查循环走仅安全过滤（A-04b）后，24.3s 一次生成成功并完整渲染 `SafeSvg` 且 XSS 净化通过。默认审查循环的真实模型放行率是与沙箱 R2 回归（首轮 1/3 通过）一致的**产品可用性风险**，需 owner 决策是否调整审查提示词/判定阈值或默认轮次。
3. **TD-032（backText 不转义 `<>&`）真机观察完成，但仍未闭环**：本次带空格样本在卡片预览页字面显示正常、`<img src="media_0.svg">` 正常渲染出完整 SVG（证明不能一刀切全量转义），但数据库原字段仍保留裸 `<>&`，卡片浏览器列表摘要已把 `< b & c >` 剥成空白，无空格 `<tag>` 形态的 HTML 解析/注入面依然存在（`td032Closed=false`）。

其余边界结论：
- **「debug 基线未变」判据按 owner 22:59 拍板记 N/A**：原 `com.selfdeep.chat.debug`（签名 `1bb16b7`）在 21:20 后被外部卸载（非本轮脚本所为），本机两把 debug keystore（WSL `4ff490ae`、Windows `af28b2b6`）均不是原签名，本机无法重出同签名包；owner 明确放弃恢复原 debug。
- **A-15 CSV 导入本身验证 PASS（20/20 sqlite 断言），随后被本轮测试脚本误触「撤销导入」回滚**：回滚后机主数据核对无损；空测试牌组与 APKG 测试牌组均已在 A-18 删除。A-15 回滚属测试脚本选择器过宽（`contains:'导入'` 误中菜单首项「撤销导入」）造成的操作事故，**不是 CSV 导入功能失败，也侧面证实 AnkiDroid「撤销导入」功能本身生效**。
- **机主 AnkiDroid 资产受保护**：机主原有 deck id/名称/卡数/type-queue、全部既有 notes 字段与标签、原 348 行 revlog、98 个媒体文件 sha 多重集、机主旧下载文件 `cards.csv`（`_id=182994`，131 B）全部未变。测试期间未在机主牌组复习或评分。

## 1. 证据分层（严格区分，不跨层混用）

| 证据层 | 本轮状态与范围 |
|---|---|
| 代码完成 | PR #4–#10 与合并审查修复已合入 `main`（`4800fdd`）。本轮验收未改产品代码；仅产出测试脚本、验证脚本与文档。 |
| 本地单测 | 本报告撰写时未重跑 `pnpm test`。仓库交接基线：cleanup 提交实测 412 项通过 / 0 失败（见 `AGENTS.md`）；R5 交付记录 390/390（`handoff.md` §0.5），PR #4–#10 各增量门禁记录见 `handoff.md`。 |
| 无头测试 | 各增量沙箱内 Playwright/无头探针此前已留档（如 R5 33 项、R4 24 项、R2 37 项）。**无头 Chromium 通过不代表 `file://` 安卓 WebView 可用**：A-03 正是无头阶段未覆盖、真机才暴露的 `file:` fetch 差异。 |
| 真实模型 | probe 内已配置 API Key（仅核对存在性与长度 35，未读取/打印/截图明文）。实测真实 DeepSeek 对话生成（A-08 流式 3880 字采样）、真实 SVG 生成与审查循环（A-04a/b、A-05）、真实 AI 成卡与对话成卡面板（A-09、A-10）。 |
| APK 构建 | 验收载体 `00-build/chat-app-probe-4800fdd.apk`，sha256 `a109eb0695ff24f996eb3484024a70497c140ca77585076d1390d749128d720c`，versionCode 9 / `0.2.7`，包名 `com.selfdeep.chat.probe`（`BuildConfig.DEBUG=true`），签名哈希 `4ff490ae`。源码与 `4800fdd` 一致性已核：8 个改动文件逐字节一致、入口 JS `main.2d9933f3.js` 哈希一致（`recheck/FINDINGS.md` §0.3）。 |
| 真机验证 | 设备 `SNU0221326000041`（华为 LIO-AN00m，Android 10 / API 29，屏幕 1176×2206，WebView `com.huawei.webview 12.1.2.326`，AnkiDroid `2.18.4`）。交互全部使用真实 ADB `input tap/text/keyevent/swipe` 完成；CDP（本轮自建 `tcp:9234`）仅用于只读 DOM/坐标/IndexedDB/localStorage 非敏感字段断言。AnkiDroid 落库核对使用拷贝到临时目录再 pull 的 `collection.anki2` **sqlite 只读副本**（`mode=ro`），pull 后立即清理设备端临时副本，绝不直改原库。 |

## 2. 关键环境事实与 Owner 拍板记录

- **ADB 通道特性**：单次 `adb shell` 正常往返 21.8–24.2 秒，所有脚本超时 ≥90s，通过 `adb-safe.mjs` / `dv.mjs` 调用，全程未执行 `adb kill-server`，未抢占他人端口。
- **坐标换算（双向校准误差 <1px）**：`dpr=3.3375`，WebView 顶部物理偏移 `offsetY=72`；DOM `getBoundingClientRect()` 中心 `(cx,cy)` → `tapX=round(cx*3.3375)`，`tapY=round(cy*3.3375+72)`。
- **Owner 拍板汇总**：
  - 22:59 D-A：放弃恢复原 debug，「debug 基线未变」判据作废（N/A），以已装 probe 隔离验收。
  - 22:59 D-B（O2）：先实测手机 `.apkg` blob 下载；不落盘固定证据后，允许用 PC 同源预生成 `.apkg` push 验证 AnkiDroid 导入，报告中分开写「手机落盘」与「包内容/导入」结论；不擅自改 `MainActivity.java`。
  - D-C（k1 落实）：probe 内已录入 API Key（长度 35）。
  - D-D 收尾：保留 `com.selfdeep.chat.probe`（不卸载、不清数据）供复查；删除自建测试牌组与自建文件；恢复 `screen_off_timeout=600000`、`stay_on_while_plugged_in=0`；只移除本轮自建 forward `tcp:9234`。

## 3. 断言矩阵汇总（A-00～A-19）

详细证据 JSON 与截图文件名均已在 `EXECUTION.md` §5 逐项登记，此处列出结论与核心事实：

| ID | 验收点 | 结论 | 关键结果与证据锚点 |
|---|---|---|---|
| A-00 | probe 来源为 `4800fdd`、签名/版本核实 | **PASS** | `recheck/FINDINGS.md` §0.3；sha256 `a109eb06…128d720c` |
| A-01 | probe 独立隔离 / debug 基线 | **隔离 PASS；debug 基线 N/A** | `pm list packages -u selfdeep` 仅 probe；原 debug 外部卸载，owner 拍板 N/A |
| A-02 | probe Key 与成卡开关 | **PASS** | Key 存在且长度 35；`cardsEnabled=true`、`manualCardAllowed=true`（`a08-streaming-disabled-verify.json`） |
| A-03 | wasm 能力探测与 `.apkg` 按钮可用 | **FAIL** | `WebAssembly` 存在，但 `fetch(wasmUrl)` 在 `file:` 下失败 → `apkgSupported=false`、按钮 `disabled=true`、显示不支持文案（`03-features/a03-wasm.json`、`a03-wasm-diag.json`、`a03-xhr-check.json`、`a03-manage-wasm.png`） |
| A-04 | SVG 审查循环 done 与仅安全过滤渲染/XSS | **A-04a 未放行（3/3 `review_rejected_exhausted`）；A-04b PASS** | 默认循环 3 次 fresh 全 failed，底部入口恢复；关循环后 24.3s `generating→done`，徽标「仅安全过滤（未启用审查循环）」，`data-view-box="0 0 720 560"`，无禁用标签/事件属性/危险 href（`03-features/a04-done-xss-geom.json`、`a04-filter-only-fresh.json`、`a04-filter-only-done.png`） |
| A-05 | 在途取消 →「已取消，可重新生成」→ 重生成 | **PASS** | MutationObserver 记录 `generating→aborted`（中间无 failed），文案与按钮卸载符合预期；重生成再入 `reviewing` 并可再取消（`03-features/a05-abort-retest.json`、`a05-aborted-retest.png`） |
| A-06 | 重新生成弹窗取消（a）与删除弹窗取消/确认（b） | **PASS（a、b 均过）** | A-06a 取消后仍 `done` 且 viewBox 不变；A-06b 先取消保留卡片、再确认删除后 `doneCount=0`、`svgs720=0`（`a04-filter-only-fresh.json`、`03-features/a06b-svg-delete.json`） |
| A-07 | SVG 自适应尺寸与 viewport 口径 | **PASS（附事实边界）** | `svg 313.3×243.6` = 容器宽，高 ≤320，`canvas.right ≤ card.right`，无横向溢出；viewport 未禁缩放。**SafeSvg 无单独点击放大器**，双指 pinch 受 ADB 单指 `input` 限制未模拟 |
| A-08 | C1/K1 入口可用性（done 可用 / 流式不可用） | **PASS** | `stopGen=true` 且正文已 3880 字符的流式采样中，`存为卡片`/`对话成卡`/`生成教学图解（SVG）` 三者均未挂载（`AssistantMessage.tsx` `streaming ? null` 口径）；done 后三者恢复可用。refusal 消息未单独构造真机样本（代码 `!refused` 门控） |
| A-09 | 「存为卡片」与幂等提示 | **PASS** | 首点 toast「已存入卡片」正式卡 0→1（含 SVG `raw-svg` 块）；再点 toast「已存在该卡片」卡数仍 1（`03-features/a09-a10-cards.json`） |
| A-10 | R4 对话成卡面板 | **PASS** | 候选加载 9/12 张、合并 9→1、未确认零写库、关闭草稿清空（重开全新候选无残留勾选）、确认所选 9 条全部「已新建」（正式卡 13→22）（`03-features/a09-a10-cards.json`、`a10-confirm-finish.json`） |
| A-11 | 复习评分与 SRS/revlog | **PASS（已验「认识」「忘记」两键）** | 认识：22→21，`status=review`、interval 1d、history+1 rating=`good`；忘记：21→20，`status=learning`、interval 10m、lapses+1、ease 2.5→2.3、rating=`again`。「困难/轻松」未逐一点（共享 `schedule()` 分支），未触发 TD-031（`03-features/s18a-review.json`） |
| A-12 | 「归档」软删与「恢复」（SRS 不变） | **PASS** | 卡 A 归档 22→21/回收站 1，`deletedAt` 写入且其余字段 deepEqual；恢复后 21→22、剔除 `deletedAt` 整卡与归档前 deepStrictEqual（含 `due`/`history`/`interval`/`updatedAt`）；随后归档专用卡 B 供导出排除验证（`03-features/s18b-archive.json`） |
| A-13 | JSON / Markdown / CSV 落盘与导出集合精确性 | **PASS** | 三次均生成新媒体库 `_id`（未覆盖机主旧 `cards.csv`），系统截图确认原生 Toast「导出已保存」。导出全集 `E={deletedAt==null}` 为 21 张（`candidate=0`，软删卡 B 排除）；JSON ID 集、Markdown 问答计数与全文、CSV 21 行×3 列 RFC4180 三元组多重集均严格匹配，不含软删标记（`03-features/s18c-export.json`、三张 `05-exports/toast-*.png`） |
| A-14 | 手机端 `.apkg` 点击落盘（U1） | **未达成 / 阻塞（双因）** | A-03 使按钮恒 `disabled` 无法进入 `exportApkg()`；叠加壳无 `DownloadListener`/`saveBinaryFile`。按 O2 改走 PC 预生成包验证导入，不改壳 |
| A-15 | AnkiDroid CSV 导入核对 | **导入验证 PASS（后被测试脚本误触撤销）** | 向导分隔符逗号、HTML 勾选、问答题 Basic、映射 1/2/3；结果页「已导入 21 条新笔记」，sqlite 副本 **20/20 断言 true**（21 卡/21 独立 note、三元组多重集精确、9 处 `==挖空==` 保留未转原生 Cloze、无软删卡 B、revlog=0）。随后 `step4a-pick-apkg.mjs` 用 `contains:'导入'` 误点「撤销导入」使 CSV 牌组归零；撤销后机主基线 316/316/348 与 5 项保护断言全 true。空牌组已在 A-18 删除（`04-anki/post-csv-verify.json`、`check-after-undo-snapshot.json`） |
| A-16 | O2 `.apkg` 导入：四队列/due/revlog/media/Cloze | **PASS（替代链路，sqlite 28/28 硬断言通过）** | 见 §4.3 详述。「包内容与导入通过 ≠ 手机导出落盘通过」（`04-anki/post-apkg-verify.json`、`post-apkg-extra-inspect.json`、`a16c-import-result.json`） |
| A-17 | TD-032 边界真机观察 | **观察完成；TD-032 未闭环** | 见 §4.4；`04-anki/a17-td032-observation.json`（`td032Closed:false`） |
| A-18 | 清理测试牌组/文件并核对机主资产 | **PASS（附 2 项已归因字面偏差）** | 汇总核验 `pass=true`（`04-anki/a18-final-verdict.json`、`a18-cleanup-verify.json`、`a18-residue-and-rollover-proof.json`），详见 §5.1 |
| A-19 | 恢复电源设置、删自建 forward、回桌面、保留 probe | **PASS（10/10 断言 true）** | `05-restore/a19-restore.json`：`pass=true`，详见 §5.2 |

## 4. 关键问题与验证细节

### 4.1 A-03：为什么 PC/无头能导出 `.apkg`，本机 WebView 却引擎加载失败

证据链（全部落盘于 `03-features/a03-*`）：

1. `window.WebAssembly` 存在；APK 内 `static/media/sql-wasm-browser.68ea142d.wasm`（688,280 B）文件完好，用 **XHR** 请求返回 **200** 且 `WebAssembly.validate(bytes) === true`。
2. 页面运行在 `file:///android_asset/web/index.html` 下。在该 origin 下用 **`fetch(wasmUrl)`** 拉取 wasm 抛 `TypeError: Failed to fetch`（本机华为 WebView UA 为 Chrome/92，`file:` 页面 `fetch` 本地资源受限）。
3. `sql.js` chunk（`7780.61d79ab1.js`）无论是 `instantiateStreaming(fetch(...))` 主路径还是其内部回退函数，**全都经 `fetch` 获取 wasm，不走 XHR**。因此 `initSqlJs` 在本机必然 reject，`probeSqlWasm()` 返回 false，管理页按钮进入恒禁用分支并显示「当前环境不支持 Anki 包导出（缺少 WebAssembly 或引擎加载失败）」。
4. 这与前端 `apkgSupported === false` 时的兜底 UI 设计一致（无白屏、提示明确、其余 JSON/Markdown/CSV 导出不受影响），但功能本身在本机 WebView 不可用。

**给 owner 的后续选项（本轮未实施，须先审核方案再改代码）**：
- **wasm 加载修复方向**：为 `sqlJsAdapter` 增加 XHR `arraybuffer` 加载 wasm 字节再交给 sql.js `wasmBinary` 初始化的路径（真机已证明 XHR 200 且 `WebAssembly.validate=true`），或评估 `sql-asm` 后备（包体积增大，需权衡）。
- **落盘桥修复方向（原 U1 O1 方案）**：壳增加 `saveBinaryFile(fileName, mime, base64)`（文件名白名单限 `.apkg`/`.zip`、MIME 白名单、走 MediaStore `Downloads`、零新增存储权限），web 端在原生桥存在时优先调用、无桥保留 blob anchor。`.zip` 历史归档是否同批放开由 owner 明示。
- 上述两项修完后需重出 probe 包重测 A-03/A-14 与真机直接导出 `.apkg` 的 AnkiDroid 导入闭环。

### 4.2 A-04：SVG 审查循环默认配置 0/3 放行 vs 仅安全过滤 1 次成功

- **A-04a（默认审查循环开启）**：`svgReviewLoopEnabled=true, svgMaxLoopRounds=3` 下 3 次全新真实生成均走完 `generating → reviewing → revising → failed` 链路，终态 `failed`、reason `review_rejected_exhausted`、界面显示「多次审查未通过」。失败态没有泄漏坏稿到 done 卡位，底部「生成教学图解（SVG）」入口恢复可用（fail-closed 与入口恢复本身符合状态机契约）。
- **A-05 补充**：中途一次「取消」链路延迟导致任务在取消点击前已进入 `review_rejected_exhausted`（曾留下一张 failed 态截图 `a05-aborted.png`）；后改用设备端持久 shell 定时连点（`input tap` + `sleep 1.5` + 点取消）真实命中在途 `generating`，干净证明取消→`aborted`→重生成链路 PASS。测试/复跑时注意取消必须在在途窗口内触发。
- **A-04b（设置页真实 ADB 关闭「审核者把关循环」）**：点「放弃草稿，重新生成」后 24.3s 经 `generating → done`，显示徽标「仅安全过滤（未启用审查循环）」（attempts=0），`SafeSvg` 正常渲染，`data-view-box="0 0 720 560"`，XSS 净化断言全过。
- **注意**：probe 数据按 owner 拍板保留未清，**当前 probe 内 `chat-demo:svg:loop.svgReviewLoopEnabled` 仍为 `false`（审查循环处于关闭状态）**，owner 复查时如需默认审查循环请自行在设置页重新打开。

### 4.3 A-16：O2 `.apkg` 导入 AnkiDroid 精确核对结果

- **来源与性质**：用 PC 侧脚本基于手机导出的同源快照 `05-exports/s18c-exported-cards.json` 生成 `PR4-10.apkg`（69,396 B）并 push 到 `/sdcard/Download/`。**这是 O2 替代链路验证，不代表手机端导出落盘成功。**
- **导入参数**：AnkiDroid 新版导入选项页 `withScheduling` 默认是 `false`（若不改，学习进度与 revlog 会被剥离、22 张卡全变 new）。经 owner 同意，真实 ADB 勾选「导入所有学习进度信息」（`withScheduling=true`），保留「导入所有牌组预设配置」（`withDeckConfigs=true`），点击精确文案「导入」。结果页显示「已导入 21 条新笔记」。AnkiDroid 按包内牌组名自动新建牌组 **`DeepChat`**（did=`1798666405474`，并非预建测试名）。
- **四队列 / type / queue（22/22 匹配包内定义）**：21 notes / 22 cards（21 条非软删非候选卡导出，其中一条 note 对应多 card 口径或包内展开，以 sqlite 实读 21 notes / 22 cards 为准）；队列分布 `type/queue` 为 `0/0: 20`、`1/1: 1`、`2/2: 1`。包内无 suspended（`queue=-1`）样本（UI 未产生独立 suspended 非挂起复习态夹具），故 `queue=-1` 未在本轮导入样本中覆盖。
- **due（20/22 与包内数值一致，2 张差异均已定位为 AnkiDroid 导入器行为）**：
  1. `cid=410140`（review）：包内 `due=0`（相对包内 `col.crt=1798656410` 的偏移），导入后为 `due=1337`（AnkiDroid 按目标集合 `col.crt=1683144000` / 当前学习日重基准化；目标集合 `crt` 在导入前后未变）；`type=2, queue=2, ivl=1` 不变。
  2. `cid=411140`（learning）：包内 `due` 为 epoch ms 时间戳，导入后被归一化为 `due=0`、`ivl=0`（方案 §2 已预判 AnkiDroid 会对 learning due 归一化）。
- **revlog（2/2 精确匹配）**：恰 2 行，`usn=-1`、`time=0`：
  - `cid=410140`：`ease=3`（good）、`type=1`（Review 枚举）、`ivl=1`、`lastIvl=0`、`factor=2500`；
  - `cid=411140`：`ease=1`（again）、`type=0`（Learning 枚举）、`ivl=0`、`lastIvl=0`、`factor=2300`（对应卡 ease 2.3）。
- **笔记类型与媒体**：
  - Cloze 10 卡（原生标准 Cloze 模型 `Text/Back Extra`，`{{c1::…}}` 正常挖空）与 Basic 11 卡（两个独立 `mid`）。
  - tags 多重集与 manifest 21 条全匹配，不含软删卡标记 `ZZDELB7`。
  - `media_0.svg` 进入 `collection.media`（媒体数 98→99），卡片 Back Extra 含 `<img src="media_0.svg">`，媒体文件 sha256 与包内字节一致（`fd67fe81…60b`）；机主原 98 个媒体 sha 多重集完整保留。
  - 未启用 FSRS：目标 `config` 表 `schedVer='2'`、`sched2021=true`，`deck_config` 表仍只有 `id=1 系统默认`（protobuf 解析无 FSRS 启用字段），导入的 SM-2 字段未被 FSRS 重解释。
- **对机主集合的副作用边界**：机主 10 个既有 deck id/name/卡数/type-queue、全部既有 notes 的字段与 tags、原 348 行 revlog 均未变。Anki 导入器把 `withScheduling=true` / `withDeckConfigs=true` 写回 target `config` 表属 Anki 自身导入选项持久化行为（A-18 清理后仍保留该偏好键，特此如实披露）。

### 4.4 A-17 / TD-032：backText 转义边界观察事实（`td032Closed=false`）

全程只经卡片浏览器搜索 → 笔记详情 → 更多选项 →「预览」只读查看，未进复习、未评分、未保存编辑。

1. **Basic 特殊字符卡 `cid=414140`**：
   - DB 正面原字段：`TD032MK front a &gt; b &amp; c &lt; d` → 预览正面渲染为 `TD032MK front a > b & c < d`，证明 **C5 front 转义（`escapeAnkiField`）与 Anki HTML 解码闭环正常**，HTML 未被执行。
   - DB 背面原字段：`TD032 back a < b & c > d`（未转义）→ 预览背面渲染为 `TD032 back a < b & c > d`。未吞字的原因是该样本 `<` 与 `&` 后均紧跟空格（HTML5 不构成标签起始或字符引用），**不代表 backText 已安全**。
   - 残留实证问题：卡片浏览器列表的答案摘要列把该背面显示成了 `TD032 back a  d`（`< b & c >` 被摘要 HTML 剥标签逻辑吞掉）；若正文出现无空格 `<tag>` 形态，在预览模板中同样会被当 HTML 解析。
   - 截图：`04-anki/a17-td032mk-preview-front.png`、`a17-td032mk-preview-back.png`。
2. **媒体挖空卡 `cid=410140`**：
   - 正面 `{{c1::庄子更适合乙木}}` 按原生 Cloze 正常挖空与揭示。
   - `Back Extra` 中 `<img src="media_0.svg">` 在预览背面**完整渲染出四格 SVG 结构图**（文字与边框清晰、无裂图），证明 AnkiDroid 2.18.4 卡片 WebView 支持 `<img>` 加载 SVG 媒体，也证实 TD-032 里「不能对 backText 一刀切全量转义，否则破坏媒体标签」的判断成立。
   - 截图：`04-anki/a17-media-cloze-preview-front.png`、`a17-media-cloze-preview-back-top.png`、`a17-media-cloze-preview-back-bottom.png`。

结论：**TD-032 保持「边界登记（未修复，未闭环）」**。若后续要治理，方向是引入轻量 HTML 解析器对 backText 做字段级处理（仅放行 `<img src="media_...">` 等白名单标签、转义游离文本 `<>&`），须另立方案审核后施工。

## 5. 收尾、基线核对与设备最终状态

### 5.1 A-18 清理与机主资产核对（`pass=true`）

- **测试牌组**：仅通过 AnkiDroid UI 删除白名单牌组 `PR4-10-CSV-Test`（did=`1798661052810`，删除前已确认为空牌组）和 `DeepChat`（did=`1798666405474`，删除前核对不在机主 10 个既有 deck id 内）。清理后无任何测试牌组残留，机主 8 个业务牌组 + 系统默认牌组全部在。
- **媒体清理**：删牌组后查询剩余 notes 确认无引用 `media_0.svg`，且该文件 sha256 与测试导入件一致后，删除该单个孤儿媒体文件。`collection.media` 回到基线 **98 个**且基线 sha256 多重集 100% 一致。
- **Download 文件清理**：核对 MediaStore `_id` 后仅删除本轮 5 个自建文件（`_id` 183784–183788：`cards.json`、`cards.markdown`、`cards.csv (1)`、`PR4-10-test.csv`、`PR4-10.apkg`）。**机主旧文件 `/sdcard/Download/cards.csv`（`_id=182994`，131 B，2026-12-26 23:17）完好保留**，最终 `ls` 与 MediaStore 回读确认。
- **与字面基线的 2 点偏差（已用 sqlite 严格归因，绝不伪称全部字面相同）**：
  1. **revlog 总数 350 而非基线 348**：AnkiDroid 删除牌组不级联删除 revlog，留下 2 行孤儿记录 `id=410140`（cid=410140）与 `id=420140`（cid=411140，对应卡片已随牌组删除），这两行与 A-16 导入产生的 2 行测试 revlog 完全一致。**机主原 348 行 revlog 逐行 100% 未变**（基线自身原本就含 8 条历史孤儿行；清理前 `revlog` 增量恰为 +2）。按纪律未用脚本直改 sqlite 删行。这 2 条孤儿 revlog 不对应任何现存卡片，不会在 AnkiDroid 任何牌组复习中出现。
  2. **跨过 Anki 凌晨 4:00 学习日切换（dayIndex 1336 → 1337）**：清理后最终采集时学习日已切换（期间设备/系统时钟发生变化），sqlite 证实**新学习日 revlog=0**、**机主全部 cards 行（due/queue/type 等）在清理前后逐行未变**。学习日切换使「象棋」牌组 6 张原本 `due=1337` 的卡变为到期（rev 7→13），顶部总待复习副标题 137→143（恰 +6），「今日已学」从 22 张 / 11.4 分钟重置为 **0 张 / 0 分钟**。其余 7 个非象棋机主牌组 new/lrn/rev 与基线完全一致，全部机主牌组 new/lrn 与基线完全一致。可排除「测试在机主牌组复习或改动机主卡」。

### 5.2 A-19 恢复断言（`05-restore/a19-restore.json`，10/10 true）

脚本 `s19/a19-restore.mjs` 执行恢复并回读（幂等：运行前电源设置与 9234 移除已就位，脚本复核确认）：

- `screen_off_timeout = "600000"`（断言 `screenOffTimeoutRestored600000=true`；测试期间一度为 `1800000`）。
- `stay_on_while_plugged_in = "0"`（断言 `stayOnWhilePluggedInRestored0=true`；测试期间一度为 `7`）。
- 自建 `tcp:9234` 不在 forward 列表（`selfCreatedForward9234Removed=true`）；他人的 `tcp:9223 → webview_devtools_remote_938` 原样保留未动（`othersForward9223Untouched=true`）。`forwardBefore`/`forwardAfter` 快照中均只剩这一条 `tcp:9223`（`tcp:9222` 在收尾前已不在 forward 列表中，非本轮自建，未做处置）。
- 前台 Activity 为华为桌面 `com.huawei.android.launcher/.unihome.UniHomeLauncher`（`homeOnLauncher=true`）。
- `selfdeep` 包列表仅 `package:com.selfdeep.chat.probe`（`probeStillInstalledWithDataKept=true`，应用与测试数据保留未清；`debugNotInstalled=true`，未安装/覆盖/清除 debug）。
- 设备端无遗留临时文件（`.pr410-*` 等均不存在），Download 无自建测试文件残留，机主 `cards.csv` 仍在。

## 6. 未覆盖项与已知债务口径（不写成已验证）

1. **`.apkg` 手机端生成与落盘闭环**：因 A-03 + A-14 未达成；O1/loader 修复并重出包后需重测。
2. **SVG 默认审查循环产出 done**：A-04a 3/3 未放行；仅验证了安全过滤直通路径与审查循环的失败兜底/在途取消/修订状态流转，未在真机拿到「经审查循环放行」的 done 样本。
3. **复习四键只逐键实测了「认识」(good) 与「忘记」(again)**：「困难」(hard)、「轻松」(easy) 共享 `schedule()` 分支但未逐键真机断言；未触发 **TD-031**（新卡 easy 间隔可能为 0）。
4. **TD-030**（模式 A + 半自动下未确认 candidate 未排除影响组评分）未在本轮专门构造场景触发，保持原「待修复」状态。
5. **APKG `queue=-1`（suspended）队列**未产生独立测试样本（A-16 实测覆盖 `0/0`、`1/1`、`2/2`）；APKG 连续组关系与 seq 按设计不迁移。
6. **C1/K1 refusal 消息入口**：代码有 `!refused` 门控，真机未专门构造 refusal 回复样本；空正文流式与有正文流式同因动作栏不挂载而不可用。
7. **双指 pinch 整页缩放**：受 ADB 单指 `input` 限制未模拟（已验证 viewport meta 未禁缩放 + CSS 自适应不溢出；SafeSvg 本身无独立放大查看器）。
8. **后台冻结续流（TD-004a）、ZIP 历史完整学习进度往返（TD-022）**：不属于本轮 A-00～A-19 范围，仍按原债务状态跟踪。

## 7. 建议 Owner 后续拍板事项（仅供决策，本轮未动代码）

1. **`.apkg` 手机导出修复立项（高优先级）**：
   - 先修 sql.js wasm 加载：新增 XHR `arraybuffer` → `wasmBinary` 初始化分支（本机已实测 XHR 200 且 `WebAssembly.validate=true`，改动面小）或评估 `sql-asm` 后备。
   - 同步审核 U1 O1 `saveBinaryFile` 原生桥（明确是否同批放开 `.zip`）。两者齐备后重出 probe 包补测 A-03/A-14 真机闭环。
2. **SVG 审查循环放行率治理**：真机默认配置 3 次全 `review_rejected_exhausted`，沙箱 R2 首轮通过率也仅 1/3。建议调阅留存的审查意见与草稿，评估是审查提示词/评分阈值过严、生成提示词与审查标准不一致，还是审查轮次/超时配置问题，再决定是否调整默认参数。
3. **TD-032 治理与否**：维持现状（依赖 SVG 结构守卫 + DOMPurify + 媒体标签保留，接受列表摘要偶发吞字与理论注入面），或立项做 backText HTML 解析器字段级白名单转义。
4. **probe 留存数据**：当前按拍板保留 probe 全部测试数据（含 22 张测试卡、其中卡 B 处于软删状态、SVG 审查循环开关为关闭）。owner 复查完毕后若要彻底清理，可直接卸载 `com.selfdeep.chat.probe`（与 debug 完全隔离，不影响机主其他应用）。
