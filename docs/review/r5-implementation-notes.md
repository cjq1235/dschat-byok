# R5（F1 apkg 增强收口）实现说明

> 执行分支：`feat/r5-enhancements`，基线 `940c01c`（已审核 PASS 的 R4，叠 R1/R2/R3/R4 全部代码与 docs §13.7 v2）。
> 本文件是 R5 增量的实现记录，**不代表独立审核已通过**；独立结论由审核 Agent 给出。

## 0. 交付状态总览（诚实口径）

| 子项 | 规则层 / 单测 | 浏览器探针 | 官方 Anki 26.11 导入 | 壳 / APK |
|---|---|---|---|---|
| ① F1 四队列调度 + revlog | 已实现，Node 单测覆盖 | R5 探针 Part A 种子四队列卡走真实导出 | Node fixture + 浏览器下载包均导入回读对账 | 已同步、已打包 |
| ② F1 media 完整入包（SVG + R1 图片 + 降级） | 已实现，Node 单测覆盖 | 真实 Blob 图片卡 / 失效 fileId / 合法 SVG / 坏 SVG 入包核验 | 两份包媒体字节级比对通过 | 已同步、已打包 |
| ③ AI 成卡带 SVG 回归 + 导入核验 | 两条 AI 路径透传 raw-svg；service 级 Node 单测 3 例；Node fixture 覆盖 | 浏览器侧种子 done-SVG 卡入包核验 | 浏览器下载包通过 | 已同步、已打包 |
| ④ R4 面板增强（合并/拆分/换题型/多轮追问）+ nit 收口 | 纯函数 + React 面板均已接线，ops/composer 单测覆盖 | R5 探针 Part B 真实点击走完全流程 | — | 已同步、已打包 |

**本轮已真实跑通的沙箱门禁**：`pnpm type` 0 error、`pnpm lint` 0 warning / 0 error、`pnpm test` **390 通过 / 0 失败**、`pnpm build` 退出码 0；Python 官方 `anki==26.11` 对 Node fixture 与浏览器下载包两份 `import_anki_package(..., with_scheduling=True, with_deck_configs=True)` 退出码 0；R3 旧组装脚本 `work/apkg-probe/build-r3-apkg.mjs` 改为相对脚本位置解析 sql.js 后真实 exit 0；R4 / R3 旧探针回归全绿。
**本轮已产出**：Playwright 假流探针 `work/r5-enhancements-probe.mjs`（33 项断言全过，0 error）、11 张两视口截图、浏览器下载包官方导入汇总 `work/r5-evidence/browser-anki-import-summary.json`、`deliver/chat-app-debug.apk`（size / sha256 见 §5）。

## 1. 范围落点与文件清单

### 新增
- `web/src/learning/services/apkg/apkgSchedule.ts`：四队列调度 + revlog 纯映射（区间换算、factor、type/queue、due 公式）。
- `web/src/learning/services/apkg/apkgMedia.ts`：媒体规划（R1 images + 合法 SVG）、MIME→安全扩展名、去重 key、字段拼接与降级占位。
- `web/src/learning/services/apkg/apkgExport.ts`：异步收口服务（注入 `loadImageBlob`，Blob 解析 / 去重 / 降级 / 字段回填）。
- `web/src/learning/services/interactiveCandidateOps.ts`：候选合并 / 拆分 / 换题型 / 槽位预览 / 多轮追问上下文累积纯函数（已挂到 `InteractiveCardPanel` React state，见 §6）。
- `web/test/learningApkgR5.test.ts`：四队列 / revlog / media 映射 / 去重 / 降级 / 字段一致性（17 例）。
- `web/test/learningInteractiveCandidateOps.test.ts`：ops 纯函数全分支（8 例）。
- `web/test/learningCardServiceSvg.test.ts`：service 级 AI 成卡 SVG 透传 / 非 done 不带 svg / 入媒体回填（3 例）。
- `work/r5-evidence/build-r5-apkg.mjs`：Node 真 sql.js 产出四队列 + revlog + 媒体 fixture 与期望 JSON。
- `work/r5-evidence/anki-import-summary.json`：官方导入脱敏汇总。

### 修改
- `web/src/learning/services/apkg/apkgMapping.ts`：输出携带 scheduling / revlog / media；过滤与 createdAt 稳定排序不变；cloze 未命中退化为 Basic 不变。
- `web/src/learning/services/apkg/apkgAssembler.ts`：写 cards 调度字段、revlog 行、legacy1 media 清单 + 数字编号媒体条目；摘要改为 `mediaCount / degradedCount / mediaRequestsCount`。
- `web/src/learning/state/cardsStore.ts`：导出走 `prepareApkg` 注入 `loadStoredFile`，再交组装层。
- `web/src/components/learning/CardsPanel.tsx`：摘要展示媒体入包数 / 失效降级数；移除旧「图片未带入 apkg」提示。
- `web/src/i18n/zh.ts`、`en.ts`：成对新增 `cardsApkgMediaIncluded` / `cardsApkgMediaDegraded`，更新 `cardsApkgHelpNote`；移除旧 `cardsApkgSkippedMedia`（两语言键集严格一致）。
- `web/test/learningApkgMapping.test.ts`、`web/test/learningApkgAssembler.test.ts`：随新契约更新（new 态语义保持兼容）。
- `work/apkg-probe/verify_import.py`：media 契约升级（合法 dict / 文件名白名单 / 条目存在非空 / flds `img src` 引用回指 / 字节级比对）；新增 revlog 核验（行数、ease 1–4、usn=-1、cid 关联）；无媒体时仍允许 `{}`，R3 旧退出码语义不回归。
- `work/apkg-probe/build-r3-apkg.mjs`、`work/r3-apkg-probe.mjs`：适配新汇总字段与新导出口径。

## 2. 精确转换公式（写入口径，已在原始 sqlite 与官方导入回读双向对账）

时间基准：本仓 `interval / due / history.interval / history.due` 均为 **epoch ms**；`DAY = 24*3600*1000`；`col.crt = Math.floor(crtMs/1000)`（秒）。

### 2.1 status → type / queue
- `new` → `type=0, queue=0`
- `learning` → `type=1, queue=1`
- `review` → `type=2, queue=2`
- `suspended` → `queue=-1`；`type` 取底层 `baseType`：`reps===0 → 0`；`reps>0 && interval>=DAY → 2`；`reps>0 && interval<DAY → 1`。

### 2.2 due（按队列，Anki 原生语义，已经官方导入实测校准）
- **new**：`due = ordinal + 1`（`ordinal` 为 createdAt 稳定升序 0 基序位；同 createdAt 用 id 兜底）。
- **learning**：`due = card.due`（epoch ms 直译，不 clamp）。
- **review**：`due = Math.max(0, Math.floor((card.due - crtMs) / 86400000))`，即 **相对 `col.crt` 的偏移天数**（规格 §3.1 / 计划 §8 #1）。
  - `crtMs` 与写入 `col.crt = Math.floor(crtMs/1000)` 使用同一毫秒基准，避免边界 1ms 偏差；组装层 `prepareApkg(cards, deps, crtMs)` → `mapCardsToApkg(cards, crtMs)` → `mapCardScheduling(card, ordinal, crtMs)` 全程透传同一基准。
  - 未来 N 天卡 `due = N`；逾期卡 `due` clamp 为 0。
  - **官方源码依据（本机安装 anki Python 包，可独立复跑）**：
    - `/home/user/.local/lib/python3.12/site-packages/anki/scheduler/legacy.py:71`：`due > 1000000000` 判为时间戳（learning），否则为日序号（review）。
    - `/home/user/.local/lib/python3.12/site-packages/anki/scheduler/legacy.py:126`：review 待办选择条件 `due <= self.today`，`today` 为相对当前 crt 的日序号。
  - **官方 `is:due` 实证**：Node fixture 与浏览器下载包均用 `col.find_cards("is:due")` 取到期集合核对——逾期 5 天复习卡在集合内、未来 10 天复习卡不在集合内（见 §3 与两份 summary JSON）。
- **suspended**：沿用底层 `baseType` 对应公式（new→序位 / learning→epoch / review→相对 crt 偏移）。

### 2.3 ivl / factor / reps / lapses / left
- `intervalToDays(ms) = Math.max(0, Math.round(ms/DAY))`；review 卡再 `Math.max(1, intervalToDays)`；learning / new 亚日间隔四舍五入为 0 天。
- `factor = Math.max(1000, Math.round(ease*1000))`；默认 ease 2.5 → 2500。
- `reps / lapses` 直译；`left=0`、`odue=0`、`odid=0`、`flags=0`、`data=''`。

### 2.4 revlog（每条 history 一行；无 history 不写）
- `ease`：`again→1, hard→2, good→3, easy→4`（1–4 有效值）。
- `usn=-1`、`time=0`。
- `type`：`interval>=DAY → 1`（Review），否则 `0`（Learning）。注意 **revlog.type 枚举与 cards.type 不同**（revlog：0 Learning / 1 Review；cards：0 new / 1 learning / 2 review）。
- `ivl`：该条 interval 按 2.3 换算；`lastIvl`：前一条 interval 换算，首条为 0。
- `factor`：沿用当前卡 ease（history 未留存历史 ease）。
- `id`：组装层 `seed + noteIndex*10000 + revIndex + 1`，唯一递增；`cid` 关联该笔记首卡 `cards.id`；`did=DECK_ID`。

### 2.5 媒体
- 图片：`loadImageBlob(fileId)` 读 Blob；扩展名按 `blob.type ?? card.mime` 查白名单（png/jpeg→jpg/webp/gif），非图片 MIME 拒绝降级；同 `fileId` 去重。
- SVG：`backBlocks` 中 `type==='view'` 且有 svg，先过 `structuralSvgGuard`；通过才入包，未通过 / 非法不写入，降级为纯文本占位。同内容按 sha1 去重。
- 字段：媒体统一追加到第二字段（Basic=Back，Cloze=Back Extra）；已解析写 `<img src="media_<n>.<ext>">`，降级写占位文本。文件名只含 `media_<n>.<安全扩展名>`，不含原始文件名 / 路径 / 内部 ID。

## 3. 官方 `import_anki_package` 回读对账表（Node fixture，anki 26.11）

Fixture：6 张卡（new / learning / review future / review 逾期 / suspended review / 带图与 SVG），3 行 revlog，2 个媒体。导入参数 `with_scheduling=True, with_deck_configs=True`。

| 字段 | 我方写入（原始 sqlite） | 官方导入后回读 | 对账结论 |
|---|---|---|---|
| new type/queue | 0 / 0 | 0 / 0 | 一致，保留 |
| new due 序位 | 1..N | 1 | 保留 |
| learning type/queue | 1 / 1 | 1 / 1 | 一致 |
| learning due | epoch ms | 归一化为 0 | **导入器归一化**，回读不保留原值；我方写入值由 Node 单测在原始 sqlite 断言 |
| review type/queue | 2 / 2 | 2 / 2 | 一致 |
| review due（相对 crt 偏移） | `max(0, floor((dueMs-crtMs)/DAY))` | 经官方调度模型归一化；`is:due` 集合实证逾期卡在队、未来卡不在队 | type/queue 正确；exact due 在原始 sqlite 层由单测断言 |
| review 逾期 due | clamp 0 | 今日到期（`is:due` 命中） | 未出现负剩余；`is:due` 实证通过 |
| review 未来 due | N（整 DAY 倍数） | 未进今日到期集合 | `is:due` 实证未命中 |
| suspended queue | -1 | -1 | 保留 |
| suspended type | 2（底层 review） | 2 | 保留 |
| revlog ease | 1–4 | 1–4 | 核验通过 |
| revlog usn | -1 | -1 | 核验通过 |
| revlog cid | 首卡 id | 关联到真实卡 | 核验通过 |
| media | media_0.png / media_1.svg | 落盘存在，字节与原始一致 | 字节级比对通过 |
| 脱敏 | 无 card.id / sessionId / messageId / fileId / 原名 | 11 个 leak token 零出现 | 通过 |

> 说明：学习卡 / 复习卡 `due` 在官方导入后被其调度模型归一化，属导入器行为；本包不依赖导入后 exact due 做正确性判定，exact 公式由 Node 单测在未导入的临时 DB 上断言；到期/未到期正确性另以官方 `is:due` 检索集合双向实证。

## 4. 校验器与 UI 口径

- `verify_import.py`：缺省 / `media='{}'` 视为无媒体（R3 兼容）；非空时严格按 §2.5 契约校验，媒体文件名正则 `^media_\d+\.(png|jpg|jpeg|webp|gif|svg)$`；`flds` 内 `<img src>` 必须落在 manifest value 集合；`expect.mediaFiles` 做字节级比对；`expect.revlogCount` 核验行数与 ease/usn/cid。fail-closed 退出码体系不破坏（脱敏=2、media 契约=8、notes/cards=3/4、字段匹配=5/6 等保留）。
- 导出摘要：`cardsApkgSummary`（卡/笔记数）+ `cardsApkgMediaIncluded`（入包媒体数）+ `cardsApkgMediaDegraded`（降级数，若有）；帮助弹窗 `cardsApkgHelpNote` 如实说明四队列调度、图片与 SVG 随包导出、FSRS 不翻译、AnkiDroid 实机渲染仍建议真机核验。
- 未改动：CSV 契约、半自动/自动判定规则、`visualRegistry`/`VIEW_KINDS`、PNG 转换、jsdom 组件测试、R6 vision、壳 Java `saveBinaryFile` 桥；未新增 npm 依赖。

## 5. 门禁实测结果（本轮真实运行）

| 门禁 | 退出码 | 结果 |
|---|---|---|
| `pnpm type` | 0 | tsc 0 error |
| `pnpm lint` | 0 | 0 warning / 0 error（251 文件） |
| `pnpm test` | 0 | **390 通过 / 0 失败**（基线 361，R5 累计 29 例：17 apkg R5 + 8 ops + 3 service SVG + 1 composer history） |
| `pnpm build` | 0 | Rspack compiled successfully，LICENSE 归集 130 包 |
| `verify_import.py`（Node fixture） | 0 | notes=6 cards=6 media=2 revlog=3，11 leak token 核验通过；dueCheck：逾期卡在 `is:due`、未来卡不在 |
| `verify_import.py`（浏览器下载包） | 0 | notes=10 cards=10 media=2 revlog=2，4 leak token 零泄漏，PNG/SVG 字节比对通过；dueCheck 同 Node 包结论 |
| `work/apkg-probe/build-r3-apkg.mjs` | 0 | sql.js 改相对脚本位置解析后真实跑通：notes=3 cards=4 media=0 degraded=1 |
| `bash work/sync-web-to-shell.sh` | 0 | 286 文件同步，清单一致 |
| `node work/verify-shell-web.mjs` | 0 | assets/web 与 web/dist 哈希一致，许可证随产物分发 |
| `node --test work/verify-android-webview.mjs` | 0 | **7 / 7 PASS，0 fail** |
| `./gradlew :app:assembleDebug :app:lintDebug` | 0 | BUILD SUCCESSFUL，**0 error / 1 既有 Warning**（`MainActivity.java:73` `SetJavaScriptEnabled`） |

### Playwright 假流探针（`work/r5-enhancements-probe.mjs`，33 项断言全过，`errors:[]`）

- **Part A 浏览器导出**：种子 10 张卡（new / learning / review 未来 10 天带 2 条不同 rating/interval history / review 逾期 5 天 / suspended / cloze 两槽 / 真实 Blob 图片 / 失效 fileId / 合法 SVG / 坏 SVG）→ 管理页真实点击「导出 .apkg」下载 `browser-export.apkg`（54144 bytes）→ 官方 `import_anki_package(with_scheduling=True, with_deck_configs=True)` 通过：notes=10、cards=10、media=2（media_0.png、media_1.svg）、revlog=2（由种子 history 透传写入，导入后核对行数 >0）；PNG 字节与种子一致、合法 SVG 文本一致、坏 SVG（含 `<script>`）未入包降级；4 个脱敏 token（card.id / sessionId / messageId / fileId）零泄漏；dueCheck 用 `col.find_cards("is:due")` 实证逾期卡在队、未来卡不在队。汇总见 `work/r5-evidence/browser-anki-import-summary.json`。
- **Part B 面板交互**：本地假 OpenAI SSE 返回初始 4 候选；确认前 IDB 零写入（两次断言 cardCount=0）；真实点击合并 2 项 → 1 合并项并改稿；拆分 1 项成 2 子项；切 cloze 写合法 `==词==`，槽位预览「挖空槽位 2 个」；同一候选连续 2 轮追问，第 2 轮请求 body 的 `followUp.history[0]` 含第 1 轮指令「先拆成填空题」与要点；注入一次失败（空流 → empty_output），N3 红色内联报错可见（inline=1），候选列表保留（候选=4，其他仍可勾选）；确认所选后落库 3 张卡：拆分子项「要点一：气团定义」、合法 cloze「气团的==温度==和==湿度==较均匀」、追问子项「冷暖锋交汇形成什么？」；合并/拆分修订稿原样落库未被重抽；非法 cloze（无 `==词==`）未产卡。窄/宽两视口均无横向溢出、无 pageerror、无 console error。
- **截图矩阵（`work/r5-evidence/shots/`，11 张，均经 Read 逐张目检无重叠/截断/溢出，浅色深色可读）**：
  - 390×844：`shot-a-manage-summary-390.png`（导出汇总含媒体/降级数）、`shot-a-help-390.png`（帮助弹窗新文案）、`shot-b-merged-390.png`（合并编辑态）、`shot-b-split-390.png`（拆分编辑态）、`shot-b-cloze-390.png`（换题型槽位预览）、`shot-b-followup-round2-390.png`（多轮追问第 2 轮完成态）、`shot-b-n3-inline-error-390.png`（N3 内联报错态）。
  - 1280×800：`shot-b-panel-1280.png`（宽视口面板）、`shot-b-split-1280.png`（宽屏拆分内联输入框展开态）、`shot-b-cloze-1280.png`（宽屏换题型 + 槽位输入态）、`shot-b-followup-1280.png`（宽屏多轮追问第 1 轮返回子项态）。
- **APK 产物**：`deliver/chat-app-debug.apk`（采用独立审核者清空构建产物后的净重建版本并同步覆盖 deliver，消除增量打包 zip 对齐填充差异；修正此前 sha256 中段笔误），size **2,637,708 bytes**，sha256 **`77c66d531aa851bacd7d62e45dcea2156782804560c19263d3b3993d606789be`**；APK 内 `assets/web` 286 个文件与 `web/dist` 逐一哈希比对，286 same / 0 diff。
- **环境备注**：N3 分支已收紧——断言前若页面已关闭 / 上下文断开，对应 check 记 FAIL 并抛非零退出，不兜底记 true；此前观察到的 `browser disconnected` 仅为探针 `finally` 主动 `browser.close()` 触发的监听器，非渲染进程崩溃。AnkiDroid 实机导入、WebView wasm、实机 SVG 渲染仍待真机（见 §7）。

### service 级 SVG 回归单测（`web/test/learningCardServiceSvg.test.ts`，3 例）
- 手动/AI 共用 `buildCard`：回复 `svgContent` 为 done SVG 时，产卡 `backBlocks` 含 `view/raw-svg` 块且 svg 原样保留（`cardService.ts` `extractSnapshot(blocks, reply.svgContent)`；`learningHook.ts` 经 `svgIllustrationContent` 仅放行 `status==='done'`）。
- 回复无 `svgContent`（非 done）时不产 raw-svg 块。
- 带 raw-svg 的卡经 `prepareApkg` 入媒体清单，字段回填 `<img src="media_0.svg">`。
- 两条 AI 入口（`digestRound` 候选/自动）均收口到同一 `buildCard`，透传路径一致；service 级判定规则未改动。

## 6. ④ 面板增强接线落点（已落地）

- 纯函数落 `interactiveCandidateOps.ts`：`canMerge / mergeCandidates`（≥2 勾选、去重拼接、首项保留可编辑）、`splitCandidate`（原位替换 N 子候选、继承 quote/题型）、`switchKind`、`previewClozeSlots`（`parseCloze` 槽位预览）、`appendFollowUpTurn / followUpContextLines`（多轮上下文累积，上限 `FOLLOW_UP_ROUND_LIMIT=8`）。
- **React 面板已接线** `InteractiveCardPanel.tsx` + `.module.css`：
  - 顶栏「合并所选」按钮：勾选 ≥2 才可用（<2 disabled），合并后原位生成 1 个可编辑候选。
  - 「拆分」展开内联多行 textarea：≥2 非空行确认按钮才可用；原位替换为 N 个子候选，继承 quote/题型，各自可编辑。
  - qa ↔ cloze 下拉切换；cloze 时用 `parseCloze` 实时显示槽位数，0 槽位给补 `==词==` 提示；原 diagram 保留显示并按降级 qa 处理。
  - 多轮追问：上限 8 轮，显示「第 N 轮」；前几轮指令/要点经 `followUpContextLines` 累积进 `followUp.history`，由 `providerInteractiveComposer.buildInteractivePrompt` 裁 200 字/条、截 8 条并入 prompt；追问成功只更新该候选 draft，不覆盖其他候选。
  - N3：追问失败只在该候选卡片内联红色报错，候选列表保留、其他候选可继续勾选确认。
  - N5：父项被丢弃时 `cascadeUncheck` 级联取消其子项勾选。
  - 确认仍只走 `createDraftCards`，确认前 IndexedDB 卡/组零写入；手改/合并/拆分稿不被重抽。
- i18n：`zh.ts`/`en.ts` 成对新增 9 键（`cardsInteractiveMerge/Split/SplitConfirm/SplitPlaceholder/ClozeSlots/ClozeMissing/FollowUpRound/FollowUpLimit/FollowUpContinue`），两语言键集严格一致；CSS 仅复用 `theme.css` 已有 `--dsw-alias-*` 变量。
- N2：判别串按 `point` 生成，幂等键与对应单测同步；composer 多轮 `history` 字段为可选，旧调用不传保持向后兼容（`learningInteractiveCard.test.ts` 1 例成对入 payload + 旧调用 undefined 回归）。

## 7. 已知取舍与待真机清单

- 取舍：review / suspended-review due 采用相对 `col.crt` 的偏移天数公式（规格 §3.1 / 计划 §8 #1），逾期 clamp 0；learning 仍 epoch ms 直译、new 仍序位。learning/review due 在官方导入后被归一化，exact 对账以原始 sqlite 单测为准，到期正确性以官方 `is:due` 集合实证。
- 待真机（一律不得宣称已验证）：AnkiDroid 实机导入与媒体渲染、WebView `file://` 下 sql.js wasm 加载、实机 SVG 渲染与内框底色、后台冻结续流、附件落 Downloads；沙箱无头探针不能替代真机。
- R6 vision 未批准，未做。
