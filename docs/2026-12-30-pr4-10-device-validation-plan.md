# PR #4–#10 合并后真机验收方案（v1 补充稿，已执行完毕并收尾）

> **【✅ 完结状态（最终回填）】A-00～A-19 全部真机验收、清理恢复与报告撰写已完成。** 最终报告见 **`docs/2026-12-30-pr4-10-device-validation-report.md`**，逐项断言与证据路径见 **`work/device-validation/2026-12-30-pr4-10-r1/EXECUTION.md`** §5。
> - **总体结论：不能整体判 PASS**（收尾恢复与机主数据保护已全部闭环）：
>   - **未通过/阻塞**：A-03 `FAIL`（华为 WebView 在 `file:` 下 `fetch(wasmUrl)` 失败 → sql.js 加载失败、`.apkg` 按钮恒禁用）；A-14 手机端 `.apkg` 落盘未达成（叠加壳无 `DownloadListener`/`saveBinaryFile`，按 **O2** 走 PC 同源预生成包验证导入）；A-04a 默认 SVG 审查循环 3 次全新真实生成均 `review_rejected_exhausted` 未放行（A-04b 关闭审查循环走安全过滤 PASS）；TD-032 观察完成但**未闭环**（front 转义正常，back 带空格样本预览未吞字但 DB 裸字符与列表摘要吞字仍在，`<img>` 媒体标签正常渲染 SVG）。
>   - **通过项**：A-00/A-01(隔离)/A-02/A-05/A-06(a,b)/A-07/A-08/A-09/A-10/A-11(认识、忘记两键)/A-12/A-13（JSON/MD/CSV 落盘与集合精确）PASS；A-15 CSV 导入时 sqlite 20/20 PASS（后被测试脚本误点「撤销导入」回滚，已如实披露）；A-16 O2 APKG 导入 sqlite 硬断言 28/28 PASS（`typeQueue` 全匹配、revlog 2 行、media sha 匹配、原生 Cloze、机主资产零变化）。
>   - **收尾（A-18 15/15、A-19 10/10 全 PASS）**：自建牌组与自建文件已删、媒体回 98 个；电源设置已恢复 `600000`/`0`、自建 forward `9234` 已删（他人 `9223` 未动）、已按 HOME；probe 与测试数据按拍板保留（注意 probe 内审查循环开关当前为 `false`），debug 未装。A-18 两点已 sqlite 归因偏差（2 行孤儿 revlog 残留、跨 4:00 学习日切换）详见报告 §5.1。

> **【22:59 owner 拍板记录（已执行完毕）】** PR #4–#10 已合入 `main`（`4800fdd` = `origin/main`）。owner 明确原 debug 是同事本地编译试用包，放弃恢复原 debug 与「debug 基线未变」判据（改 N/A），验收载体定为已装 probe（`com.selfdeep.chat.probe`）；`.apkg` 若实测不落盘（U1 B 分支）按 **O2** 用 PC 同源预生成 `.apkg` push 验证导入并分开写结论；收尾默认保留 probe 并恢复 `screen_off_timeout=600000` / `stay_on_while_plugged_in=0`。实时断言进度与自建资源台账见 `work/device-validation/2026-12-30-pr4-10-r1/EXECUTION.md`。

> 日期：2026-12-30（最近更新：2026-12-31 设备时钟 · 全部验收与收尾完结回填）
> 代码基线：`4800fdd`（`fix: 修复 PR #5-#10 合并审查发现的 XSS/外链/实体解析、APKG 与 SRS 边界、面板与 SVG 流水线缺陷`；已包含 PR #4–#10 与 cleanup）
> 配套现场状态卡：`work/device-validation/2026-12-30-pr4-10-r1/EXECUTION.md`（已完结台账）与 `S19-CURRENT-STATE.md` / `STATE.md`（均已加完结封条，旧断点仅留档，勿重跑）
> 状态：**已执行完毕（详见上方完结状态与最终报告）**。原前置异常记录（保留备查）：①debug 已被外部彻底卸载，其原签名 `[1bb16b7]` 不属于本机任何 debug keystore（本机 WSL root 为 `4ff490ae`、Windows 为 `af28b2b6`），D-A「重出 debug 且签名与原基线一致」本机不可达成 → owner 22:59 拍板判据作废（N/A）；②probe 签名 `4ff490ae`、源码已核实为 `4800fdd`，验收期间 Key 已配置（仅核长度 35）并完成真实模型测试。

## 0. 目标与对应关系（用户 5 步清单）

1. 并排安装 `com.selfdeep.chat.probe` 并确认 `com.selfdeep.chat.debug` 基线未变。
2. 梳理 PR #4–#10 真机验收点与测试素材（SVG、卡片、导出、软删除、wasm、后台恢复）。
3. 用真实 ADB 输入完成 wasm / 面板 / 复习评分 / 软删除恢复 / 导出落盘 / SVG 渲染缩放 / 后台恢复与小屏键盘验证（CDP 只读核对）。
4. 将导出的 APKG 与 CSV 导入 AnkiDroid，核对记录数 / 正反面 / 标签 / due / 四队列 / revlog / media / TD-032，并清理自有测试牌组。
5. 核对 `com.selfdeep.chat.debug` 与 AnkiDroid 既有牌组未被改动，恢复屏幕 / ADB 设置并撰写报告。

PR 与特性对照（来自 `git log`）：
- PR #4 → R1 图片成卡载体 / 资格 / 引用计数保留 / 复习渲染（`95d821d`）
- PR #5 → R2 SVG 教学图解生成者–审查者循环与预算池（`1d9f079`）+ cleanup C1/K1 入口对齐（`50fd0b8`）
- PR #6–#8 → R3 `.apkg` 导出 MVP（sql.js / WebAssembly，`50c296a`）、R4 对话成卡交互面板 MVP（`940c01c`）、R5 四队列 revlog media apkg 与交互增强（`78dd339`）
- PR #9–#10 → cleanup Round2（`06a3d72` 等）+ 合并审查修复 `4800fdd`（XSS/外链/实体解析、APKG 与 SRS 边界、面板与 SVG 流水线缺陷）。

## 1. 已核实的现场事实与阻塞/风险

### 1.1 设备、ADB 与包状态（22:45 最新核查）

- 当前设备：`SNU0221326000041`，型号 `LIO-AN00m`（华为，Android 10，API 29），当前 WebView：`com.huawei.webview 12.1.2.326`。屏幕分辨率 `1176×2206`（uiautomator bounds）。
- AnkiDroid 已安装：包名 `com.ichi2.anki`（22:45 `pm list packages anki` 确认）。
- ADB 不在 PATH；包装器 `work/device-validation/2026-12-30-pr4-10-r1/adb-safe.mjs`：
  - 默认 adb：`C:/Users/cjq/AppData/Local/Temp/codepilot-shadow-claude-2cjA7J/.android-platform-tools/platform-tools/adb.exe`（22:45 测试仍存在；若临时目录被清理需重新定位，不改全局 PATH）。
  - 默认 serial `SNU0221326000041`；`devices` / `version` 不加 `-s`，其余强制带 `-s`；超时只 `taskkill` 自己派生的 adb 子进程树，**禁止 `adb kill-server` / 重启共享 adb server**。
  - **默认超时已从 25s 改为 90s**（22:48 修改）。
  - 环境变量代理：`http_proxy` / `HTTP_PROXY` / `ADB_SERVER_SOCKET` 均为空。
- **ADB 延迟事实（再次实测确认）**：单次 `adb shell` 正常返回耗时 **21.8–24.2 秒**（`pm list packages -u selfdeep` 21.8s，组合命令 24.2s）。此前 20s 超时的 `getprop` / `pm list packages` 是误杀。**铁律：所有 shell 调用超时 ≥60s（推荐直接用默认 90s），合并多条只读命令进一次 shell 往返（用 `; echo MARK_n` 分隔），少做 `uiautomator dump`，多用 `adb forward` + CDP 读取 DOM/React 状态。**
- **【异常 A：debug 包已被外部卸载，22:45 复核仍存在】**：
  - 基线（21:20 前）`com.selfdeep.chat.debug` 存在：`versionCode=9 / 0.2.7`，`firstInstallTime=2026-12-30 09:09:17`，`lastUpdateTime=2026-12-30 17:56:06`，签名 `[1bb16b7]`。
  - probe 于 `21:20:45` 首次安装成功。之后 `dumpsys package com.selfdeep.chat.debug` 返回 `Unable to find package: com.selfdeep.chat.debug`（`Package Changes` 里 debug 有 seq=97 变更记录）。
  - 22:45 执行 `pm list packages -u selfdeep`（`-u` 含已卸载未清除数据包）**只返回 `package:com.selfdeep.chat.probe`**，确认 debug 包已彻底卸载且数据目录已清（非仅桌面隐藏）。本计划/本轮脚本从未执行 uninstall。**疑似并行会话或机主手动卸载。**
  - 当前前台 Activity 是华为桌面 `com.huawei.android.launcher/.unihome.UniHomeLauncher`，probe 在后台。
- **probe 包配置与数据隔离**：
  - `shell-android/app/build.gradle`：`buildTypes.probe { initWith debug; applicationIdSuffix ".probe" }`，`BuildConfig.DEBUG=true`（WebView 调试开启），包名 `com.selfdeep.chat.probe`。
  - **probe 与 debug 的 IndexedDB / localStorage 完全隔离，probe 内是全新空数据，不含 debug 的会话、卡片，也不含 debug 已保存的 API Key / 设置。**
  - 因此要在 probe 上跑真实模型（SVG 生成/审查、AI 成卡、追问、发送对话产生 assistant 回复），**必须先在 probe 设置里录入 API Key**（检查方式只看是否已填写/长度或 CDP 布尔值，**绝不打印、截图明文 Key**；输入框 `type=password` 或截图前确认脱敏）。未获 Key 前只能验离线项（wasm 探测本身、已有数据的复习/软删/导出等——但全新 probe 连初始卡片也没有，需靠 Key 生成或导入历史备份 ZIP 造离线夹具，并明确标注「离线备份导入夹具」）。
  - 设置页提供历史导入（`SettingsDialog.tsx` 的 `importHistory`），可在 owner 不愿在 probe 输 Key 时作为离线卡片素材来源（需 owner 提供备份 ZIP 路径）。
- probe APK：`work/device-validation/2026-12-30-pr4-10-r1/00-build/chat-app-probe-4800fdd.apk`，sha256 `a109eb0695ff24f996eb3484024a70497c140ca77585076d1390d749128d720c`。设备内路径 `/data/app/com.selfdeep.chat.probe-hxZIwCqY87Lg8dwaaU8O7g==/base.apk`。
  - 首次 `adb install` 曾被华为安装确认弹窗拒绝（`INSTALL_FAILED_ABORTED: User rejected permissions`），后续有人点确认后 `Success`。**任何 install / 重装都必须有人值守处理华为安装确认页，或提前 `settings` 确认（不得改全局安装权限设置）。**
  - probe 已启动过一次并停在设置页（`01-probe-init/home.xml` 可见「SVG 教学图解（后台生成）」「审核者把关循环」「超时自动重置」「最大审查轮次 3」等文案），证明 `4800fdd` 前端已在 probe 内运行。

### 1.2 屏幕 / ADB 基线（收尾恢复用）

- `00-baseline/power-settings-before.txt` 原始基线：`screen_off_timeout=600000`、`stay_on_while_plugged_in=0`。
- **22:45 实测 `screen_off_timeout` 当前值为 `1800000`**（比基线大，疑似某会话为防熄屏改过）。收尾恢复目标：显式恢复为基线 `screen_off_timeout=600000`、`stay_on_while_plugged_in=0`（若执行中临时改了 `stay_on_while_plugged_in` 也必须归 0）。不动亮度、不动其他 ADB 开关。

### 1.3 原生导出桥与 `.apkg` 落盘分支（已代码核实）

- 代码锚点：`shell-android/app/src/main/java/com/selfdeep/chat/MainActivity.java`
  - `DeepChatDownload.saveTextFile(fileName, mimeType, content)`：返回 void；文件名正则 `[A-Za-z0-9][A-Za-z0-9._-]{0,127}`（注意：**`cards.markdown` 合法**）。
  - MIME 白名单仅三种精确串：`application/json;charset=utf-8`、`text/markdown;charset=utf-8`、`text/csv;charset=utf-8`。Android 10（API 29）走 MediaStore `Downloads`（`IS_PENDING` 1→0），成功 Toast「导出已保存」，失败 Toast「导出失败」。
  - 壳**没有注册 `DownloadListener`**，也**没有 `saveBinaryFile` 接口**。
- 代码锚点：`web/src/components/learning/CardsPanel.tsx` `ExportMenu`（仅 `tab === 'manage'` 时挂载）：
  - `JSON` / `Markdown` / `Anki CSV` 按钮 → 有 `window.DeepChatDownload` 时调 `saveTextFile`，落盘文件名固定为 **`cards.json` / `cards.markdown` / `cards.csv`**（注意同名覆盖策略由 MediaStore 处理，可能生成 `cards (1).csv`，验收时以点击前后 Downloads 新增文件列表为准，不要只找固定单一名）。若同名已存在，先记录列表或提前记下时间戳。
  - `Anki 包 (.apkg)` 按钮 → `exportApkg()` 生成 Blob，`<a href=blob:... download="deepchat-cards-YYYYMMDD.apkg">` 直接 `.click()`，**不走原生桥**。无 DownloadListener 的 Android WebView 对 `blob:` 下载预期**无动作或失败**（U1 预设触发证据）。
  - 按钮禁用条件：`apkgBusy || apkgSupported === false || apkgSupported === null`。wasm 探测失败时禁用并显示「当前环境不支持 Anki 包导出（缺少 WebAssembly 或引擎加载失败）」；探测中显示「正在检测 Anki 导出能力…」；成功后按钮可用（`apkgSupported === true`）。导出成功页面摘要文案：`已导出 {cards} 张卡（{notes} 条笔记）`（可附 `· {count} 个图片 / SVG 已随包导出` / `· {count} 个媒体未能读取，已降级为占位说明`）；失败显示 `Anki 包导出失败：{message}`。
- **分支决策（U1 边界，不预批壳改动）**：
  - **A 分支：`.apkg` blob 点击后真实落盘成功**（若华为 WebView 有内建行为）→ 找到文件并核对 ZIP/SQLite 内容；记录「本机 WebView 自带 blob 下载行为，不可外推到其他 WebView」。
  - **B 分支：点击 `.apkg` 后 Downloads 无新增文件、无系统下载通知/界面**（高概率预期）→ 立即固定证据（CDP 记录点击前后 `apkgSummary`/`apkgError`、Downloads 列表与 MediaStore 查询对比、截图时间点），判「`.apkg` 真机落盘 = 未通过 / 阻塞于 U1」。**本轮测试执行者不得顺手改 `MainActivity.java` 或加 `DownloadListener` / `saveBinaryFile`**。交给 owner 二选一：
    1. **O1（推荐）**：批准按 U1 预研立项 `saveBinaryFile(fileName, mime, base64)`（文件名限 `.apkg`/`.zip`，MIME 白名单，零新增存储权限，web 端仅在原生桥存在时调用、无桥保留 blob anchor），另起增量施工 + 重出 probe 包 + 重测落盘与 AnkiDroid 导入。`.zip` 历史归档是否同批放开由 owner 明示。
    2. **O2**：本轮只完成其余真机项；`.apkg` 二进制文件若需验证 AnkiDroid 四队列/media/revlog 导入，owner 明确授权「用沙箱或同源数据在 PC 侧预生成的 `.apkg` 经 `adb push` 到设备导入 AnkiDroid」作为**替代链路验证**——报告中必须明确区分「AnkiDroid 导入与包内容验证通过」≠「手机端 `.apkg` 导出落盘通过」。未获 O2 授权则 AnkiDroid 的 APKG 导入项整体记「阻塞（待 U1）」，CSV 导入照常验收。

## 2. 四队列、Anki 映射与 TD-032 口径（已核实原文）

已核对 `web/src/learning/services/apkg/apkgSchedule.ts`、`apkgMapping.ts`：

- APKG 导出过滤：`deletedAt == null && status !== 'candidate'`（APKG 不导出软删卡与候选卡；**注意区分文本导出**：JSON/Markdown/CSV 的 `exportCards` 只过滤 `deletedAt == null`、不排除 candidate，详见 `EXECUTION.md` A-13）。挂起卡 `suspended`、孤儿卡 `orphan` 照常导出，orphan 不加额外标记。
- 四队列：
  - `new` → `type=0, queue=0, due=index+1`（按 `createdAt` 稳定升序的 0 基 ordinal），`ivl=0`。
  - `learning` → `type=1, queue=1, due=card.due`（epoch ms 直译），`ivl=round(interval/DAY)`。**AnkiDroid 导入器可能把 learning due 归一化（代码注释提示可能归 0），回读差异如实记录，不盲判失败。**
  - `review` → `type=2, queue=2, due=max(0, floor((card.due - crtMs)/DAY))`（相对 `col.crt` 天数偏移，逾期 clamp 0），`ivl=max(1, round(interval/DAY))`。
  - `suspended`（应用内挂起/非 candidate 的非活跃态，若界面只能通过其他途径产生则以实际数据为准）→ `queue=-1`，`type` 按 `baseType`（`reps===0` → 0；否则 `interval>=DAY` → 2，否则 1）推断，`due` 按底层 type 公式。
- revlog：每条 `history` 一行；`ease`：again(忘记)/hard(困难)/good(认识)/easy(轻松) → 1/2/3/4；`usn=-1`、`time=0`；`revlog.type`：`interval>=DAY ? 1 : 0`（**revlog 枚举 0=Learning、1=Review，与 cards.type 不同**）；`ivl` / `lastIvl` 按天换算（首条 `lastIvl=0`）；`factor=max(1000, round(ease*1000))`。
- 其他 apkg 口径：问答卡 Basic、挖空卡原生 Cloze（`==词==` 转 Anki `{{c1::词}}`）；图片与 SVG 入 media；**连续组关系与 seq 不迁移**；目标牌组若启用 FSRS 会重新解释 SM-2 字段。
- **TD-032 原文（`docs/tech-debt.md` 第 39 行）**：
  > **backText 转义边界（随 C5 登记，本轮未修复）**：C5 分级转义仅覆盖 front（`stripHtml` 后经 `escapeAnkiField` 转义 `<`/`>`/`&`）；backText 维持既有 HTML 块 + 文本混合串口径不转义，其中回填有 `<img src="media_<n>.<ext>">` 媒体标签，全量转义会破坏标签。残留渲染 / 注入风险由 SVG 结构守卫与既有 DOMPurify 净化兜底。验收要求：真机 AnkiDroid 导入后观察 backText 实际渲染；若出现未转义 `<`/`>`/`&` 导致的排版或注入问题，如实记录复现字段与截图；本条仅登记边界，**不得写成已闭环**。
  - 测试设计：造一张 front 含 `<b>` 或 `&` 字面文本、backText 含正文 `<` 比较符（如 `a < b & c > d`）+ 图片/SVG 媒体的卡，导出导入后在 AnkiDroid 卡片预览/复习页观察：front 应显示转义后文本而非被执行的 HTML；backText 中 `<img src="media_...">` 应正常显示为图片，而裸 `<`/`>` 若造成吞字/标签解析需记录为 TD-032 实证现象。
- 另注意两个已知「待修复」债务，不要误判为本次新引入回归：
  - **TD-030**：`activeCards` 未排除 `candidate`，模式 A + 半自动下未确认候选可能使整组评分判定 failed。
  - **TD-031**：默认独立卡 `gInterval=null` 时新卡评 easy 可能得到 `round(0 × ease × 1.3) = 0` 间隔。复习评分用例若触发该现象，对照 TD-031 记录而非宣称新 bug 或隐瞒。

### 2.1 AnkiDroid 既有牌组基线（`00-baseline/anki-decks-before.xml`）

当时 AnkiDroid 牌组页顶部可见「137 张卡片待复习」及前 8 个牌组（未滚动，底部可能有更多牌组）：

| 牌组名 | 新卡(new) | 学习(lrn) | 到期(rev) |
|---|---|---|---|
| 天气学原理和方法 | 20 | 9 | 21 |
| 天气学原理和方法2 | 1 | 0 | 0 |
| 数学 | 11 | 2 | 3 |
| 有效学习第二次整理：形成知识的二十条规则（Pw博士99年2月） | 0 | 0 | 17 |
| 有效学习：形成知识的二十条规则（Pw博士99年2月） | 20 | 0 | 0 |
| 测试 | 1 | 0 | 0 |
| 象棋 | 2 | 3 | 7 |
| 这段时间学到的要记忆对知识进行整理区分的 | 1 | 2 | 17 |

注意：该 XML 只是首屏快照，不是完整牌组清单。正式导入前必须再抓一次**完整牌组列表**（在牌组页滚到底或用「牌组概览/管理」全量列表）做基线，收尾清理自建测试牌组后逐项比对。
另外：AnkiDroid 学习记录今日统计在基线快照中显示「今天在 11.4 分内学习了 22 张卡片」——**测试导入的牌组不要点开复习评分**，避免污染机主 AnkiDroid 当日学习统计；只进牌组「预览/浏览」或导入预览核对卡片正反面与字段（浏览不进 revlog）。

## 3. 入口、精确按钮文案与逐项验收矩阵

### 3.1 精确入口与控件文案（全部从代码核实）

- **打开记忆卡片面板**：
  - 移动端（小屏）：左上角菜单按钮 `aria-label="打开边栏"`（`MobileHeader.tsx`）→ 侧边栏按钮「记忆卡片」（`Sider.tsx`，图标 + 文字「记忆卡片」）→ 默认落在「复习」标签并带入 `activeId`。
  - 面板标题「记忆卡片」，右上角关闭按钮 `aria-label="关闭"`（`t('close')` 需核对 zh.ts `close` 值，一般为「关闭」，实测以 `IconCloseOutline16` 按钮为准）。
  - 标签页（4 个）：「复习」「候选」「管理」「学习工作区」。
  - 面板顶部两个下拉（仅 `currentSessionId` 存在时）：会话成卡策略（aria `默认成卡模式`，选项「跟随全局 / 关闭 / 仅手动 / 半自动 / 自动」）与卡组形态（aria 对应 `cardsGroupModeAria`，选项「连续组」(A) /「独立卡」(B)）。
- **导出菜单（在「管理」标签页内）**：按钮文字精确为 `JSON`、`Markdown`、`Anki CSV`、`Anki 包 (.apkg)`，以及帮助图标 `aria-label="Anki 导入帮助"`（点开弹窗标题「导入 AnkiDroid」，含 CSV 三列说明、AnkiDroid 映射步骤与 `.apkg` 说明）。
- **复习标签页**：
  - 空态：`当前没有待复习卡片。`；有卡时顶部：`待复习 {count} 张` + ` · 连续组 {count} 张` 或 ` · 独立卡`。
  - 卡背按钮：`显示答案`（点击后才显示背面块：图片 / SVG `SafeSvg` / 正文 / 联网来源）。
  - 四评分按钮（顺序按 `RATINGS`，文字）：「忘记」(again=1)、「困难」(hard=2)、「认识」(good=3)、「轻松」(easy=4)。（顺序按 `RATINGS` 常量，实测时以 DOM 顺序核对。）
- **管理标签页与软删除/恢复（关键口径）**：
  - 标题 `正式卡 {count}`；回收站分组标题 `回收站 {count}`（仅 `trashed.length > 0` 时显示）。
  - **UI 上的软删除按钮文字是「归档」（`cardsArchive: '归档'`）**，调用 `archiveCard` → `getCardPort().deleteCard(id)`，实际写入 `deletedAt` 进入回收站（**不是仅改 status 的归档**）。回收站内按钮是「恢复」（`restoreCard` 清 `deletedAt`）。
  - 每行还有「编辑」→ 展开「正面」「背面」输入框、标签输入框（placeholder `标签，逗号分隔`）、「预览」/「保存」/「取消」。保存只改 `front/backText/tags`，不动 SRS 与来源（`cardsStore.ts` 注释确认）。
- **助手消息底部图标按钮（`AssistantMessage.tsx`）**（`tooltip` 属性在 `IconButton` 上，移动端 uiautomator 可能只显示 tooltip 文本或 content-desc，用 CDP DOM `button` 列表核对最稳）：
  - 存为卡片：`tooltip="存为卡片"`（条件：`capability.manual && responseText && !refused && !selecting`）→ toast「已存入卡片」或「已存在该卡片」或「当前回合不可成卡」。**前置条件：全局设置里「记忆卡片」已启用且允许手动成卡（`capability.manual`）。若 probe 是全新安装，需先去设置开启「启用记忆卡片」「允许手动成卡」。**
  - 对话成卡（交互面板）：`tooltip="对话成卡"` → 打开 `InteractiveCardPanel`，标题「对话成卡」，按钮「重试」「合并所选」「拆分」「确认拆分」「展开」「确认所选（{count}）」等，底部提示「面板内候选为临时草稿，关闭即清空；确认后才会存入卡片。」
  - 生成 SVG：`tooltip="生成教学图解（SVG）"`（图标与存卡同为 `IconBrowseOutline16`，只能靠 `aria-label`/tooltip 或按钮顺序区分，**点击前必须用 CDP 核对按钮 `aria-label`/title，避免误点「存为卡片」**）。
- **SVG 图解卡（`SvgIllustrationCard.tsx`）**：
  - 标题「教学图解」；入口状态文案：「生成中（第 {n} 次尝试）」「审查中」「审查未通过，修订中」「超时重置中（已用 {m}/{total}）」；完成态显示 `SafeSvg`。
  - 完成态右上按钮：「重新生成」（弹确认「重新生成将替换当前图解，确认继续？」）、「删除」（弹确认「删除这张教学图解？」，确认后清除 `svgIllustration` 并 `removeJob`）。
  - 在途按钮：「取消」（`svgJobs.abort`，**不加禁用**）→ 状态「已取消，可重新生成」。失败时可能有「只重试审查（保留草稿，不重画）」和「放弃草稿，重新生成」/「重新生成」。
- **SVG 缩放的真实代码口径（已核实 `SafeSvg.tsx` / `SafeSvg.module.css` / `index.html`）**：
  - `SafeSvg` **没有内置的点击放大弹窗、双指缩放局部放大或缩放滑块控件**（全文无 onClick/Modal/scale）。
  - CSS 行为：`.canvas { width:100%; overflow:hidden }`，`.canvas svg { max-width:100%; max-height:320px; height:auto }` —— 即 **SVG 自适应容器宽度等比缩小，最高 320px，超出被 `overflow:hidden` 裁切而非横向滚动**。
  - 页面 viewport：`<meta name="viewport" content="width=device-width,initial-scale=1" />`（未禁 `user-scalable`），理论上支持 WebView 整页双指缩放（`visualViewport.scale` 会变；注意 `viewport.ts` 在 `scale !== 1` 时跳过高修正）。
  - 因此「SVG 渲染缩放」验收口径定为两项并如实报告：**(a) 窄屏/面板内 SVG 自适应缩放不溢出卡片边界（量 `svg.getBoundingClientRect().width <= canvas.width` 且 `height <= 320`）**；**(b) WebView 双指/ADB pinch 整页缩放是否生效（`visualViewport.scale` 前后对比），并明确记录「无单独 SVG 放大查看器」这一事实，不伪称有点击放大功能。**

### 3.2 测试素材设计（先在 probe 准备，全部带统一标记便于清理）

- 统一标签前缀：`r1pr4`（或卡片 front 统一前缀 `[PR4-10-测]`），测试结束后通过「管理 → 归档」软删或直接清理 probe 应用数据（probe 是本轮专用测试包，收尾可 `pm clear com.selfdeep.chat.probe`？**注意：`pm clear` 会清掉测试证据，放在所有核对完成并导出证据后，且先确认 probe 内没有混入机主自己的数据——probe 是全新安装包，默认只含本轮测试数据，执行前仍需向 owner 确认再 clear**）。
- 需要的卡片矩阵（尽量通过真实模型/真实操作产生；无 Key 时明确标注替代来源）：
  1. 普通问答卡（qa）×2：用于复习评分（一张点「认识」、一张点「忘记」/「困难」，产生 revlog 与不同 queue/type）。
  2. 挖空卡（cloze）：正面含 `==关键词==` → 验证 apkg 原生 Cloze 映射与 CSV 不自动转 Cloze 的差异说明。
  3. 含特殊字符 `<`、`>`、`&` 与图片/SVG 媒体的卡：验证 TD-032、front 转义（C5）、media 导出与 AnkiDroid `<img>` 渲染。生成 SVG 后点消息「存为卡片」可带出 SVG `view` block（`learningHook.ts` 传 `svgContent`）。
  4. 挂起/非 new 卡：通过复习评分从 new → learning / review 状态迁移，覆盖四队列中的至少 new + learning + review（suspended 若 UI 无入口则如实说明未覆盖）。
  5. 软删卡 ×1：归档进回收站，导出前应被排除（`deletedAt != null` 不进导出）；随后「恢复」回正式卡，验证恢复后计数与 SRS 不变；再归档一张保持软删状态用于「导出不含软删卡」断言，测试结束前恢复或清理。
  6. 对话成卡交互面板素材：一条内容结构清晰的 assistant 回复（含 3 个以上并列要点），用于「对话成卡」面板加载候选 → 合并/拆分/追问（若 Key 可用）→ 确认所选 → 正式卡增加、面板内草稿关闭即清空。
  7. SVG 入口可用性（C1/K1）：正常完成的回复按钮可用；流式生成中 / 空正文 / refusal 消息不可用（若实测遇到流式，观察 `disabled` 状态）；点击取消在途任务后状态回「已取消，可重新生成」。

## 4. 分步执行脚本级方案

> 通用规则：
> - 所有 ADB 调用一律走 `node work/device-validation/2026-12-30-pr4-10-r1/adb-safe.mjs --timeout=90000 [--out=...] -- ...`，或在自写 Node 脚本里 `spawn(adb, args, {shell:false})` 并设超时 ≥90s、只 `taskkill` 自己的子进程。**严禁 PowerShell 双引号内嵌复杂 `node -e` 正则引号**（已踩坑两次：引号被吞导致 `SyntaxError` 和后台残留进程）。要跑复杂逻辑一律写成 `.mjs` 文件再 `node 文件.mjs`。
> - **绝不 `adb kill-server`、不重启共享 adb server、不碰其他包名。** 任何 `am force-stop` 只针对 `com.selfdeep.chat.probe` 或测试用的 AnkiDroid（AnkiDroid 若被 force-stop 后需重启回牌组页核对，谨慎使用；优先 HOME 键切后台）。
> - 所有证据写入 `work/device-validation/2026-12-30-pr4-10-r1/<阶段目录>/`，`.meta.json` 记录耗时/退出码。报告/日志不含 API Key、Authorization 头、自定义敏感头。

### 步骤 0：前置确认（需 owner 拍板，见 §5）
- 确认 debug 包被外部卸载的处置口径（见 §5 D-A）。
- 确认 `.apkg` 落盘若走 B 分支时选 O1 还是 O2（见 §5 D-B；可先跑步骤 1–3 到点击 `.apkg` 固定证据后再问 owner，无需提前卡住全部进度）。
- 确认 probe 内 API Key 来源：由 owner 在真机手动输入，或告知可用导入历史备份 ZIP 路径。

### 步骤 1：并排包基线与屏幕基线固定（`01-side-by-side/`）
1. 一次 shell 往返（超时 90s）：
   `pm list packages -u selfdeep; dumpsys package com.selfdeep.chat.probe | grep -E "versionCode|versionName|firstInstallTime|lastUpdateTime|installerPackageName|pkgFlags"; dumpsys package com.selfdeep.chat.debug | head -n 30; settings get system screen_off_timeout; settings get global stay_on_while_plugged_in; ls -l /sdcard/Download/`
   （同时用 `adb-safe` 保存原始输出，并查询 MediaStore Downloads：`content query --uri content://media/external/downloads --projection _display_name:_size:date_added` —— Android 10 `content` 命令若不支持 projection 参数则全量输出后本地过滤。）
2. 抓 AnkiDroid 完整牌组列表基线：启动 `com.ichi2.anki` 到牌组页，滚到底，`uiautomator dump` 分段保存（合并存文件），确保机主牌组名 + new/lrn/rev 计数全部留档（识别命名以 `PR4-10-` 或导入文件时间命名的测试牌组作为后续待清理对象）。完成后按 HOME 切回桌面（不要在 AnkiDroid 里点开始复习）。
3. 判定「debug 基线未变」：**因 debug 已被外部卸载（§1.1），严格结论只能写「未通过 / 前置被破坏（非本轮测试导致）」**，附上 21:20 基线 dumpsys 与 22:45 `pm list -u` 证据。probe 已并排安装成功。

### 步骤 2：启动 probe、开启 WebView CDP 只读通道（`02-cdp/`）
1. 启动 probe：`am start -n com.selfdeep.chat.probe/com.selfdeep.chat.MainActivity`（一次 shell 往返后等 3–5s）。截一张初始屏 `screencap -p`（先 `exec-out screencap -p` 或 `screencap -p /sdcard/...` 再 pull；用脚本写文件避免 PowerShell 二进制流污染）。
2. 拿 probe pid：`pidof com.selfdeep.chat.probe`。
3. 端口转发：`adb-safe` 执行 `forward tcp:9222 localabstract:webview_devtools_remote_<pid>`（先 `forward --list` 检查 9222 是否被别的会话占用；若占用，改用 `tcp:9233` 等空闲本地端口，**不要抢占已有 forward**）。记录本次使用的本地端口到 `STATE.md`。
4. 写本地 CDP 辅助脚本 `cdp-eval.mjs`（Node 原生 WebSocket 或现有 ws 依赖，连 `http://127.0.0.1:<port>/json` 找到 `file:///android_asset/` 目标页）：支持 `Runtime.evaluate` 只读表达式并返回 JSON。**只用于读取 DOM 文本、按钮 disabled、卡片计数、`visualViewport.scale`、`window.DeepChatDownload` 类型、IndexedDB/localStorage 只读快照核对；点击/输入/滑动/评分/恢复等交互一律用真实 ADB `input tap/swipe/text` 或 `input keyevent` 完成（用户清单要求真实 ADB 输入）。**
   - 从 DOM 读取按钮中心坐标（`getBoundingClientRect()` 转成屏幕物理像素：乘 `window.devicePixelRatio` 加 WebView 顶部偏移 `window.screenY`/可见区域偏移，需先用一个已知坐标的按钮做一次校准或直接用 uiautomator `bounds` 对照换算），再用 `adb shell input tap x y` 点击。滚动用 `input swipe`。
5. 检查 probe 是否已配置 API Key（CDP 只读返回布尔/长度，不返回字符串值）与记忆卡片策略开关状态（设置里「启用记忆卡片」「允许手动成卡」是否开启）；记录 `window.DeepChatDownload` 是否存在（应为 object）及 `WebAssembly` 是否可用。

### 步骤 3：功能逐项实测（真实 ADB 输入 + CDP 只读断言，截图留证）
建议顺序（减少重复往返，把状态读操作攒到 CDP）：
1. **wasm / 导出能力检测**：侧边栏 →「记忆卡片」→「管理」→ CDP 读「Anki 包 (.apkg)」按钮 `disabled` 是否变 `false`、是否无 `cardsApkgUnavailable` 提示。截图。
2. **SVG 生成、审查循环与 C1/K1 入口**（需 API Key）：
   - 在对话页发一条适合图解的问题（如「用一张结构图解释水循环的三个阶段」），等回复 `done`；CDP 核对「生成教学图解（SVG）」入口可用。
   - 点击生成 → 观察状态「生成中… / 审查中 / 审查未通过，修订中」；测试一次「取消」（在途 `取消` 按钮 ADB tap）→ 断言状态回「已取消，可重新生成」且旧 done 图保留逻辑正确；再重新生成等 done。
   - done 后截图 + CDP 测量 SVG 尺寸（`svg.getBoundingClientRect()` vs `.canvas` 宽度、`height<=320`、`data-view-box` 存在、DOM 中无 `<script>`/`onload=`/`javascript:` 属性——验证 `4800fdd` 的 XSS 净化）。
   - 测「SVG 缩放」：窄屏/面板内自适应宽度不溢出；用 `input swipe` 双指或两次不同坐标 pinch（若 `input` 不支持多点，可用 `adb shell input` 的 motionevent 或 CDP 只读记录 `visualViewport.scale` 并用 WebView 自带缩放验证；若 ADB 单指无法模拟双指，如实标注「双指手势受 ADB 单指 input 限制，已验证 viewport 未禁缩放 + CSS 自适应缩放」）。
   - 测「重新生成」弹窗「取消」与「确认」路径；测「删除」弹窗确认后 SVG 消失。
3. **成卡与对话成卡交互面板（R4）**：
   - 开启记忆卡片与手动成卡后，点助手消息「存为卡片」（确认 tooltip 是「存为卡片」再点）→ CDP 核对 toast「已存入卡片」→ 再点一次验证「已存在该卡片」（幂等）。
   - 点「对话成卡」打开 `InteractiveCardPanel` → 等候选加载 → 测「拆分」/「合并所选」/（有 Key 时）一轮「追问」→ 「确认所选（n）」→ 核对正式卡增加；不确认直接关闭面板再重开，验证临时草稿清空（面板帮助文案口径）。
   - 若 probe 无 Key：「对话成卡」面板在离线/无 Key 下应显式报错（`整理知识点失败：...` 或「通道错误」提示）而非崩溃白屏——这也是一条有效的错误兜底验证，如实记「错误路径通过，成功生成路径因无 Key 待验证」。
4. **复习评分（四键与 SRS/revlog）**：
   - 复习页记录当前 `待复习 N 张` 与卡片 front → 点「显示答案」→ CDP 确认答案区出现 → 点「认识」（或「困难」）→ CDP 断言待复习数变化/下一张切换。再对另一张点「忘记」。记录前后卡片 `due`/`history` 变化（通过导出 JSON 只读核对最直观：`cards.json` 里有 `history`/`due`/`status`/`interval`）。
   - 留意 TD-031（新卡 easy 间隔为 0）与 TD-030（模式 A 候选未确认）现象，按既有债务口径记录。
5. **软删除与恢复（管理页「归档」/「恢复」）**：
   - 管理页记录「正式卡 N」→ 对一张测试卡 ADB tap「归档」→ 断言「正式卡 N-1」且出现「回收站 M」→ 滚动到「回收站」点对应卡「恢复」→ 断言「正式卡 N」且「回收站」减少，卡片 `due`/history 未被重置（CDP/导出 JSON 核对 `restoreCard` 不改 SRS）。
   - 再归档一张测试卡 B 保持软删状态，供下一步导出排除验证；导出验证完再恢复或清理。
6. **导出落盘（JSON / Markdown / CSV / `.apkg`）**：
   - 每次点击前查一次 Downloads 列表，点击后等 3s 再查一次（每次合并进一次 shell 调用）并截图 Toast（Toast 约 2–3.5s 消失，点完立即截屏或录屏）。
   - 依次点 `JSON`、`Markdown`、`Anki CSV`：断言 Downloads 新增 `cards*.json`、`cards*.markdown`、`cards*.csv`（注意 MIME 白名单匹配成功，出现「导出已保存」Toast），pull 到 PC 校验内容：UTF-8 可读、JSON 可 parse、CSV 三列无表头且正确转义、**不含仍处软删状态的卡片 B、不含 candidate**。
   - 点 `Anki 包 (.apkg)`：点击前确认按钮非 disabled，CDP 监听点击后记录 `apkgSummary` / `apkgError` 文案 + 截图 + Downloads 前后对比 + 下拉通知栏（`adb shell cmd statusbar expand-notifications` 后 dump 截图再收起）查系统下载记录。按 A 分支或 B 分支记录；B 分支则触发 §5 D-B 问 owner（O1 / O2）。

### 步骤 4：AnkiDroid 导入核对（`04-anki/`）
1. **CSV 导入（不走 U1，必做）**：
   - 把导出的 CSV 文件名复制为带测试标识的名字（如 `PR4-10-test.csv` push 到 `/sdcard/Download/`），通过 AnkiDroid「更多选项 → 导入」或文件管理器打开导入。
   - 严格按应用内「导入 AnkiDroid」帮助口径设置：分隔符显式选逗号、选新建测试牌组（名称如 `PR4-10-CSV-Test`，避免碰机主既有牌组）、笔记类型选 Basic、映射 Front/Back/Tags、核对预览条数 = 导出 JSON 中（非软删非候选）卡数后再确认导入。
   - 用 AnkiDroid「浏览」查看测试牌组卡片：核对正反面文本、标签（CSV 多空格分隔标签在 AnkiDroid 中拆成多个 tag）、挖空卡文本保留 `==词==`（帮助文案已声明 CSV 不转原生 Cloze）。
   - 导入 CSV 的卡片 due 是新卡默认，核对记录数/正反面/标签即可；四队列/due/revlog 属于 APKG 专属验证。
2. **APKG 导入（取决于 D-B 拍板）**：
   - 若 `.apkg` 手机端落盘成功（A 分支或 O1 完成后）：直接在 AnkiDroid 导入该 `.apkg` 到测试牌组。
   - 若 owner 选 O2：把 PC 侧同源数据预生成的 `.apkg` `adb push` 到 `/sdcard/Download/` 导入（报告中明确标「替代链路：包内容与导入通过 ≠ 手机导出落盘通过」）。
   - **四队列 / due / revlog / media / 标签只读核对法（避免在 AnkiDroid 里复习污染机主统计）**：
     a. 确认测试牌组**已关闭 FSRS**（牌组选项里确认，因 FSRS 会重解释 SM-2 字段）且不在学习中点开卡片。
     b. 在 AnkiDroid 内进入测试牌组的「卡片浏览器/预览」抽查 2–3 张正反面与媒体显示（图片/SVG 是否显示为 `<img>` 媒体、挖空卡是否按 Cloze 挖空渲染、TD-032 的 backText 特殊字符渲染表现）。截图后**不评分**，按返回键退出。
     c. 回牌组列表后，先查 AnkiDroid 集合文件位置：`ls -l /sdcard/AnkiDroid/`（典型为 `/sdcard/AnkiDroid/collection.anki2` 与 `collection.media/`）。用只读方式拷贝副本到临时目录再 pull 到 PC（`cp /sdcard/AnkiDroid/collection.anki2 /data/local/tmp/col_check.anki2` 若权限不允许则 `cp` 到 `/sdcard/Download/col_check.anki2` 后 `adb pull`，pull 完**立即删除刚创建的临时副本**，绝不改动或删除原 `collection.anki2`）。
     d. PC 上用 Python `sqlite3`（标准库只读打开 `file:...?mode=ro`）对副本查询：
        - 按牌组 `col.decks` 找到测试牌组 `did`；
        - `cards` 表：统计各 `type`/`queue` 分布（核对 `queue=0/-1/1/2`、suspended `queue=-1`），抽查 `due`（review 相对天数偏移、new 为 1..n ordinal，learning 若被 AnkiDroid 导入器归一化如实记差异）；
        - `revlog` 表：按测试卡 `cid` 查记录数 = 导出 JSON `history` 长度，`ease` ∈ {1,2,3,4} 与评分对应、`usn=-1`、`type` 枚举口径（0=Learning/1=Review）；
        - `notes` 表 `tags` 与 `flds` 正反面内容、`models` 是否为 Basic / Cloze；
        - `collection.media` 目录：文件数与导出 `apkgSummary.mediaCount`（非降级部分）一致，`collection.media` 目录内同名文件能对应 media JSON 映射。
3. **清理测试牌组**：在 AnkiDroid 牌组列表长按/牌组选项删除所有本轮创建的 `PR4-10-*` 测试牌组（同时删除其卡片/笔记，确认弹窗看清牌组名再点确定！），删除 PC/设备上自建的临时副本文件与测试 CSV/APKG（**只删本轮明确创建的文件，绝不清空 `/sdcard/AnkiDroid` 或 `/sdcard/Download` 下其他文件**）。

### 步骤 5：收尾基线核对与设置恢复（`05-restore/`）
1. AnkiDroid 牌组页滚动全量抓屏/uiautomator dump，与步骤 1 的完整基线逐牌组比对名称与 new/lrn/rev 计数；今日学习统计文本（分钟数与 22 张卡片数）确认未被测试复习增加。
2. 恢复屏幕/电源设置（一次 shell）：
   `settings put system screen_off_timeout 600000; settings put global stay_on_while_plugged_in 0; settings get system screen_off_timeout; settings get global stay_on_while_plugged_in`
3. 清理 ADB forward（只移除本轮自己加的端口：`forward --remove tcp:<port>`，先看 `forward --list` 不动别人的）；按 HOME 退出 probe。
4. probe 应用本身与测试卡片数据是否卸载/清除：询问 owner（默认保留 probe 供 owner 复查，或经 owner 同意后 `pm uninstall com.selfdeep.chat.probe`；**绝不安装/覆盖/清除 `com.selfdeep.chat.debug`**，debug 的恢复与否由 owner 决定）。
5. 汇总报告写入 `docs/`（文件名建议 `2026-12-30-pr4-10-device-validation-report.md`），按硬约束分层标注：代码完成 / 本地单测 / 无头测试 / 真实模型 / APK 构建 / 真机验证；明确列出未通过项（debug 基线被外部卸载、`.apkg` U1 若走 B 分支等）、TD-032 观察结果与未覆盖项。

## 5. Owner 拍板事项与执行结果（D-A～D-D 均已拍板并执行完毕，无挂起点）

- **D-A（debug 基线已不存在）→ 已拍板（22:59）并执行**：
  - **拍板结果**：原 `com.selfdeep.chat.debug`（签名 `1bb16b7`）被外部卸载且本机 keystore 均无法重出同签名包；owner 确认原 debug 是同事本地试用包，放弃恢复原 debug，「debug 基线未变」判据作废记 **N/A**。
  - **执行结果**：全程以隔离包 `com.selfdeep.chat.probe`（`4800fdd`）验收；A-01 隔离验证 PASS；收尾未安装/覆盖 debug（`debugNotInstalled=true`）。
- **D-B（`.apkg` 落盘失败处置）→ 已拍板 O2 并执行**：
  - **拍板结果**：选 **O2**（本轮 `.apkg` 落盘记阻塞，授权 PC 预生成同源 `.apkg` push 验证 AnkiDroid 导入，分开写结论；不改壳代码）。
  - **执行结果**：A-03 `FAIL`（`file:` 下 `fetch(wasmUrl)` 失败导致按钮恒 `disabled`，无法真实点击 blob），叠加壳无 `DownloadListener`/`saveBinaryFile`，A-14 未达成（双因阻塞）已固定证据；按 O2 用同源导出快照在 PC 生成 `PR4-10.apkg` push 导入，A-16 sqlite 28/28 PASS（报告明确「包内容与导入通过 ≠ 手机导出落盘通过」）。
- **D-C（probe 的 API Key / 模型素材来源）→ 已落实 k1 并执行**：
  - **拍板/落实结果**：方案 k1，probe 设置内已配置 API Key（CDP 只读核实存在且长度 35，未读明文/截图密码框）；离线素材另由真实对话成卡与管理页编辑夹具补充。
  - **执行结果**：真实模型链路已实测（A-04 SVG 生成/审查、A-05 取消、A-08 流式 3880 字、A-09 存卡、A-10 对话成卡面板）。「无 Key 下离线兜底」未另测（因 Key 已配置）。
- **D-D（收尾 probe 去留）→ 已拍板保留并执行**：
  - **拍板结果**：保留 `com.selfdeep.chat.probe`（不卸载、不清数据）供复查。
  - **执行结果**：A-19 确认仅装 probe、应用与数据保留、电源恢复 `600000`/`0`、自建 forward `9234` 已删、回桌面；测试牌组与自建文件已删（A-18）。

### 5.1 验收后新增待 owner 决策事项（后续立项项，非本轮未完成项；本轮均未改代码）
1. **`.apkg` 手机导出修复立项**：① 为 `sqlJsAdapter` 增加 XHR `arraybuffer` 读 wasm 字节并以 `wasmBinary` 初始化 sql.js 的路径（真机已证 XHR 200 且 `WebAssembly.validate=true`）；② U1 O1 `saveBinaryFile(fileName, mime, base64)` 原生桥（`.apkg`/`.zip` 白名单与 MIME 白名单，`.zip` 历史归档是否同批放开须 owner 明示）。修后重出 probe 补测 A-03/A-14。
2. **SVG 默认审查循环放行率治理**：默认 3 轮下真机 3/3 `review_rejected_exhausted`（沙箱 R2 首轮通过率亦仅 1/3），需评估审查提示词/阈值、生成标准一致性或默认轮次配置。
3. **TD-032 是否治理**：维持现状或立项做 backText 字段级 HTML 白名单解析（仅放行 `<img src="media_...">` 等、转义游离 `<>&`）。
4. **probe 复查后清理**：当前保留 probe 全部测试数据（22 张测试卡含 1 张软删卡 B，`svgReviewLoopEnabled=false`）；复查完毕后由 owner 决定是否卸载 `com.selfdeep.chat.probe`。
