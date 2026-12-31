# DeepChat probe 真机验收报告（华为 LIO-AN00m）

- 设备：HUAWEI LIO-AN00m，Android 10，WebView `com.huawei.webview` **12.1.2.326**（TD-034 问题机型），序列号 SNU0221326000041
- 包：`com.selfdeep.chat.probe`（最新 probe APK，含 TD-030/031/032/034/035 + 散文提取），页面 `file:///android_asset/web/index.html`
- 证据等级：全部为**真机验证（华为 LIO-AN00m / WebView 12.1.2.326 / Android 10）**
- 证据目录：`work/device-evidence-2026-01-01/`
- 备注：anthropic 通道已配置（localStorage 已有 key，本文不记录凭据）

## 结论总览

| 项 | 结论 | 关键数据 |
|---|---|---|
| TD-034 apkg 导出 / sql.js wasm | **PASS** | XHR arraybuffer→wasmBinary 加载成功；导出 69 卡/52 笔记；文件真实落盘 90554B |
| TD-035 SVG 审查循环 | **PASS（机制层面）/ 生成未放行** | 3/3 主题 `machine_rejected_exhausted`，provider_error=0，failInfo 正确落盘，安全拦截生效 |
| TD-030/031 复习四键调度 | **PASS** | again→10min learning、hard→1d、good→1d、easy→4d，均与规格一致 |
| TD-032 apkg Back 转义 | **PASS** | flds 实体转义正确、`<img src="media_N.svg">` 原样保留；AnkiDroid 导入 52 笔记/69 卡并正常渲染卡背 |
| TD-004a 后台 SSE | **PASS（宽松判定）** | HOME 32s 后回前台，流式回复完整无错误 |

## TD-034 — PASS

- 「管理」页点击 `Anki 包 (.apkg)` 按钮（未禁用，说明 `probeSqlWasm()` 已通过 → wasm 初始化成功）。
- 页面提示：`已导出 69 张卡（52 条笔记） · 2 个图片 / SVG 已随包导出`（无 apkgError）。
- 落盘核实：`/sdcard/Download/deepchat-cards-20261231.apkg`，90554 字节，时间戳 2027-01-01 03:26（设备时钟）；MediaStore `content://media/external/file/183801`。
- `adb pull` 回传（`deepchat-cards-20261231.apkg`），`unzip -l`：`collection.anki2`（SQLite 3.x，81920B）+ `media` 清单 `{"0":"media_0.svg","1":"media_1.svg"}` + 2 个 SVG 媒体文件，`file` 确认均为合法 SVG。
- 结论：华为 WebView `file://` 下 sql.js wasm 经 **XHR arraybuffer→wasmBinary** 路径加载成功，`saveBinaryFile` 桥落盘正常。TD-034 可关闭。

## TD-035 — PASS（机制验证），3 个主题均未放行（与 Windows 无头结论一致）

测试前已将 `chat-demo:svg:loop` 的 `svgReviewLoopEnabled` 由 `false` 改为 `true`（**原值已备份**：`{"svgReviewLoopEnabled":false,"svgTimeoutResetEnabled":true,"svgMaxLoopRounds":3,"svgMaxTimeoutResetsTotal":4,"svgMaxTotalDurationSec":900,"svgStreamStallTimeoutSec":60,"genBaseTimeoutSec":900,"genTimeoutStepSec":60,"genMaxTimeoutSec":900,"reviewBaseTimeoutSec":120,"reviewTimeoutStepSec":30,"reviewMaxTimeoutSec":240}`；验收结束后已恢复为 false）。通过 `window.__svgJobs.start(sessionId, messageId, 'fresh', {question, answer, priorContext:[]})` 触发真实模型生成。

| # | 会话/消息 | 主题 | 结果 | genAttempt | failInfo.stage | 备注 |
|---|---|---|---|---|---|---|
| 1 | 49dd435f / 3c362650 | GitHub BSL 许可 | failed `machine_rejected_exhausted` | 3 | probe | viewBox 越界（容差 2px） |
| 2 | 83adecf0 / bccc3d65 | 庄子/老子与乙木 | failed `machine_rejected_exhausted` | 3 | **markup** | 命中安全禁用模式（脚本/动画/样式/事件属性/伪协议/外部图片）→ XSS/安全拦截生效 |
| 3 | ed72b09d / 65959bc8 | Nitrogen cycle（英文长文） | failed `machine_rejected_exhausted` | 4 | probe | viewBox 越界 + 2 处文本叠字；reviewMeta score=72，reviewPoolLeft 3→2（AI 审查参与过） |

验证点逐项：
- **SSE 不截断**：3 个任务均完成多轮生成→机器审查流水线（每次生成数秒~数十秒即产出可解析 SVG 草稿），`provider_error` 原因出现 **0 次**。
- **failInfo 落盘**：3 条消息的 `svgIllustration.status='failed'` + 完整 `failInfo`（reason/stage/genAttempt/reviewPoolLeft/machinePoolLeft/issues/fixHints/at/score）已持久化到 IDB `sessions`（见 `svg-jobs.json` 的 `persisted` 段）。
- **XSS/安全拦截生效**：任务 2 在 markup 阶段命中禁用模式被拒，未放行。
- 目标是机制验证而非必须放行：全部 machine/probe 拒绝与 Windows 无头结论一致，属有效证据。

## TD-030/031 — PASS

复习页（待复习 33 张 · 独立卡）对 4 张 `status=new` 的卡分别评分，CDP 直读 IDB `cards` 验证：

| 评分按钮 | 卡（front 摘要） | 结果 status | interval | due | reps/lapses/lastRating |
|---|---|---|---|---|---|
| 忘记（again） | 背景：还有哪些事实判断… | `learning` | 600000（10min） | +10min | reps=1, lapses=1, again |
| 困难（hard） | 卡片4“看行为与结果”… | `review` | 86400000（1d） | +1d | reps=1, hard |
| 认识（good） | “对等条件”策略的边界… | `review` | 86400000（1d） | +1d | reps=1, good |
| 轻松（easy） | 总提醒中关于留痕… | `review` | 345600000（4d） | +4d | reps=1, easy |

四键映射与间隔全部符合规格（again→10min learning、hard→1d、good→1d、easy→4d）；history 逐条记录 rating/interval/due。待复习计数 33→32→31→30→29 正常递减。
- 未覆盖项：本批卡 `groupId` 全为 null，**候选混组/组判定拖累未实测**（造组成本高，按任务约定可只验四键+单组；如需补验需先造组）。

## TD-032 — PASS

- apkg 内 `notes.flds`（`\x1f` 分隔 front/back）扫描：back 中 `&gt;`/`&lt;`/`&amp;` 实体转义正确，全库 **0 处裸 `<`/`>`**（剔除 `<img>` 标签后）；专用测试卡 `TD032MK`（front `a > b & c < d` → flds `a &gt; b &amp; c &lt; d`）转义正确。
- `<img src="media_0.svg">` / `<img src="media_1.svg">` 在 flds 中原样保留，media 清单与文件一一对应。
- **AnkiDroid 实机导入验证**：`content://media/external/file/183801` VIEW intent → AnkiDroid（com.ichi2.anki）两步确认 → `已导入 52 条新笔记`；导入后 collection（含 WAL）核实：新增牌组 **DeepChat**（id 1798745566038），notes 316→368（+52），cards 316→385（+69，与导出摘要一致），`collection.media/` 新增 `media_0.svg`/`media_1.svg`。
- 卡背目检：AnkiDroid 学习界面显示答案渲染正常（「不能简单说庄子更适合乙木；取决于取乙木的哪一象…」，实体正确还原，无裸标签）。证据：`anki-ui11.xml`、`anki-card-back.png`。
- 注意：本次验收在用户 AnkiDroid 中留下了「DeepChat」牌组（52 笔记/69 卡），如需清理请在 AnkiDroid 内删除该牌组。

## TD-004a — PASS（宽松判定）

- 在欢迎页发送「用一句话解释什么是递归。」后立即 `input keyevent KEYCODE_HOME`，后台 32s，`monkey` 拉回前台。
- 现象：回复完整到达（「已思考（用时 1 秒）」+ 完整答案文本），无错误提示；无法区分是后台续流还是前台恢复，但按宽松标准判 PASS。
- 附带观察：App 退到后台后 CDP `Runtime.evaluate` 的异步表达式（IDB 读）会挂起不返回（`visible:false`），前台后恢复——属 WebView 后台节流的正常表现，记录备查。

## 证据文件

- `deepchat-cards-20261231.apkg` — 真机导出文件（adb pull）
- `apkg-ex/` — 解包内容（collection.anki2、media、0、1）
- `cards-before-review.json` / `cards-after-review.json` — 复习前后 IDB 卡状态
- `svg-jobs.json` — 3 个 SVG 任务 snapshot + IDB 持久化 failInfo
- `anki-collection-after-import2.anki2` + `anki-collection-wal.bin` — AnkiDroid 导入后 collection（需成对打开）
- `anki-ui*.xml` — AnkiDroid 各步 UI dump；`anki-card-back.png`、`anki-import-screen.png` — 截图
- `final-state.json` — 验收结束时 svg loop 配置（已恢复原值）

## tech-debt.md 建议状态更新（供人工修改，本报告不直接改）

- **TD-034**：建议标记「真机验证 PASS（华为 LIO-AN00m / WebView 12.1.2.326 / Android 10，2026-01-01）」，证据 `work/device-evidence-2026-01-01/`。
- **TD-035**：机制层面真机验证 PASS（SSE 无截断、failInfo 落盘、安全拦截生效）；3 主题全部 machine_rejected_exhausted 未放行，与无头结论一致。建议按既有口径更新验证记录。
- **TD-030/031**：四键调度真机 PASS；候选混组仍未覆盖，若该项要求组级验证需补造组用例。
- **TD-032**：真机验证 PASS（含 AnkiDroid 导入 + 卡背渲染目检）。
- **TD-004a**：后台 32s 回前台回复完整，宽松 PASS；是否升级为正式关闭由维护者按验收口径定。
