VERDICT: PASS

# R3（F1 apkg 导出 new 态 MVP）独立审核报告 — 第 2 轮复审

- 复审对象：worktree `/home/user/Doubao/chats/729305557991426/wt-r3`，分支 `feat/r3-apkg-new`，基线 `95d821d`。
- 复审身份：与第 1 轮同一独立审核 Agent（未参与实现）；本轮仍只审不改产品代码 / 测试 / 探针断言 / 被审文档，未执行 `git add`/`commit`/`push`。自写临时脚本在 `/tmp/`，未污染仓库。
- 复审起因：执行者已按第 1 轮报告修复 M1、M2 及 N4、N5、N7、N8 与 `.gitignore`；本轮逐条复核修复真实性，并亲自重跑全部门禁与官方导入核验。

## 0. 本轮复审结论（REWORK → PASS）

第 1 轮判 **REWORK**（2 项 must-fix + 6 项加固 nit）。第 2 轮复核结果：**M1、M2 已正确修复且新单测真实有效；N4/N5/N7/N8 与 `.gitignore` 加固落地且未引入新问题；Web / 官方 Anki 导入 / Playwright / 壳门禁全部本人复跑通过；截图重生成后无排版退化。** 残余 N1/N2/N3/N6 为第 1 轮已登记的低优先 nit，执行者本轮明确留后续轮次，不阻断 R3 验收。

### 0.1 Must-fix 复核（M1 / M2）

| 项 | 复核位置与证据 | 结论 |
|---|---|---|
| **M1** due 序位按 `createdAt` 稳定升序 | `apkgMapping.ts:135-137`：过滤后 `[...cards].filter(...).sort((a,b)=>a.createdAt-b.createdAt)`，JS 排序稳定，再依次分配 noteIndex / due。新增单测 `learningApkgMapping.test.ts:115-124`：入参 `[晚成卡 createdAt=2000, 早成卡 createdAt=1000]`，断言映射后 `[早成卡, 晚成卡]`；无排序实现时该断言会失败，确为可抓乱序 bug 的真实回归测试。 | ✅ 已修复 |
| **M2** Cloze 答案 `$` 替换模式 | `apkgMapping.ts:107`：`text.replace(explicit, () => \`{{c${index+1}::${answer}}}\`)` 函数返回值替换，消除 `$` 模式解析。新增单测 `:126-138` 覆盖 `$'`、`` $` ``、`$$`、`$&`、`$1` 五类答案逐字保留。第 1 轮 `/tmp/r3_dollar2.mjs` PoC 本轮重跑：`$'` → `{{c1::$'}}`、`` $` `` → `{{c1::$`}}`、`$$x` → `{{c1::$$x}}`，均逐字保留（第 1 轮分别塌缩为 `{{c1:: 结束}}`、`{{c1::标记 }}`、`$x`）。 | ✅ 已修复 |

### 0.2 加固项复核（N4 / N5 / N7 / N8 / `.gitignore`）

| 项 | 复核证据 | 结论 |
|---|---|---|
| **N4** 注释 / 类型声明对齐 | `sqlJsAdapter.ts:4` 注释已对齐 `sql-wasm-browser.js`；`sqljs-adapter.d.ts` 仅声明 `sql.js/dist/sql-wasm-browser.js`，移除未用入口。 | ✅ |
| **N5** 探针夹具 dangling curModel | `gen.mjs:46` `confRaw.curModel = basicModel.id`（`1634423632009`）。裸 sqlite 查再生 `probe.apkg`：`col.tags='{}'`，`curModel` 存在于 `models` 字典（keys `1634423632009` / `1798561263754`）；官方导入 2 notes / 3 cards 通过。 | ✅ |
| **N7** 核验脚本加固 | `verify_import.py`：① `:127-131` 断言 `log.log.found_notes == notesCount`；② `:107-111` 解压扫 `media` 条目并核对 R3 契约 `{}`；③ `:159-161` expected 卡必须至少给 `fields`/`tags` 其一作匹配键。实测 fail-closed：缺匹配键退出码 **7**；非 `{}` media 退出码 **8**。两份 expect JSON 每张卡均已补齐 `fields`+`tags`（含 ord=1 的第二张 Cloze）。 | ✅ |
| **N8** 取舍注释显式化 | `apkgMapping.ts:125-127` 注释写明 R3 对 suspended/orphan/已学过卡统一写 new 态，四队列分形、suspended `queue=-1`、revlog 与进度迁移留 R5。 | ✅ |
| **`.gitignore`** | 新增 `work/r3-evidence/*.apkg`；`git check-ignore` 实测两份 `.apkg` 均命中规则，二进制不会被误提交。 | ✅ |

### 0.3 本人复跑门禁记录（退出码为实测）

| 门禁 | 命令 | 退出码 | 实测结果 |
|---|---|---|---|
| Web 类型 | `pnpm type` | **0** | 无类型错误 |
| Web lint | `pnpm lint` | **0** | **0 warning / 0 error**，224 文件，100 规则 |
| Web 单测 | `pnpm test` | **0** | **# tests 284 / # pass 284 / # fail 0**（基线 271；R3 首轮 +11，REWORK 轮 +2：M1 序位排序、M2 `$` 模式）；两个 apkg 测试文件单独跑 **13 / 13 pass** |
| Web 构建 | `pnpm build` | **0** | Rspack compiled successfully，130 包许可证归集；`dist/static/media/sql-wasm-browser.68ea142d.wasm` 产出 |
| Node 组装 | `node --import tsx work/apkg-probe/build-r3-apkg.mjs` | **0** | `{"notesCount":3,"cardsCount":4,"skippedMediaCount":1}`；`node-export.apkg` 53,498 B，sha256 `22155e1cb06509440eff675453ae5112f791f1f2128193a810aaff8244354a8e`（确定性可复现，与第 1 轮一致） |
| 官方导入（Node 产物） | `verify_import.py --apkg node-export.apkg --expect node-export.expect.json` | **0** | `PASS: notes=3 cards=4 leakTokens=7 已核验`；独立脚本 `/tmp/r3_independent_check.py` 复核 **PASS**（`found_notes=3`，Basic/Cloze mid、ord、new 态、tags、无泄漏全部一致） |
| 官方导入（浏览器产物） | `verify_import.py --apkg browser-export.apkg --expect browser-export.expect.json` | **0** | `PASS: notes=3 cards=4 leakTokens=9 已核验`；独立脚本复核 **PASS**。浏览器 blob 嵌入时间戳种子，本轮重下产物 sha256 `94cc7a6eb7f19c7cf54a628fc58ec6c8224474bef57bf3af2dad3fb086c1c434`（53,498 B），与执行者记录的 `1c9cd155…` 仅种子/时间戳不同，字段/标签/ord/new 态经官方导入核对一致，内容等价 |
| Playwright 探针 | `PLAYWRIGHT_PATH=… CHROMIUM_PATH=… node work/r3-apkg-probe.mjs` | **0** | 13 项检查全过（按钮启用、真实下载、摘要、帮助弹窗、窄/宽视口无溢出无 pageerror、WASM 禁用态按钮禁用 + 显式提示 + 无白屏） |
| 壳同步 | `bash work/sync-web-to-shell.sh` | **0** | 286 文件同步 |
| 壳静态核验 | `node work/verify-shell-web.mjs` | **0** | 286 文件哈希一致，许可证随产物分发 |
| 壳 WebView 测试 | `node --test work/verify-android-webview.mjs` | **0** | **7 / 7 pass，0 fail** |
| 壳构建 + lint | `./gradlew :app:assembleDebug :app:lintDebug --no-daemon` | **0** | `BUILD SUCCESSFUL`；lint **0 error / 1 既有 Warning**（`SetJavaScriptEnabled`，MainActivity.java:73，基线既有） |

**最终 APK 实测（`shell-android/app/build/outputs/apk/debug/app-debug.apk` = `deliver/chat-app-debug.apk`）：**
- **2,855,278 字节**，sha256 **`c8b685df46e4851858b715243e15a4b7a5b6e7fdbd1d26a347b63d84f787ba65`**（与执行者记录一致）。
- 内含 `assets/web/static/media/sql-wasm-browser.68ea142d.wasm`（688,280 B）；286 个 `assets/web/` 条目与 `web/dist` 逐字节比对 **0 mismatch**。

### 0.4 截图复核（重生成后本人 Read）

5 张截图尺寸保持 390×844 ×4 / 1280×800 ×1；逐张核对：导出按钮对齐、摘要换行清晰、帮助弹窗 apkg 段可读无溢出、WASM 禁用态提示明确可读，深浅对比正常，无横向滚动 / 重叠 / 透明塌样式。**无排版退化。**

### 0.5 残余 nit（执行者本轮未改，留后续轮次，不阻断 R3）

- N1 Basic 正面去 HTML、背面保留原文的处理不对称；N2 Cloze `sfld` 保留 `==标记==`；N3 帮助弹窗标题仍为 CSV 口径；N6 assembler `bytes.slice().buffer` 字节切片边界。均与第 1 轮登记一致，影响面小，可在 R5 / 清理轮次处理。

### 0.6 范围卫生复核（第 2 轮未越界）

CSV 契约（`exportCards.ts`）、半自动/自动判定、`visualRegistry`/`VIEW_KINDS`、壳 Java `saveBinaryFile`、组件 jsdom 测试均未触碰；web 运行时无 jszip / genanki / `@types/sql.js`；ZIP 仍复用自写 `zipWriter`；`CardsPanel` 改动仅限导出区，R1 `CardFace`/`useCardImages` 无回归。

---

## 第 1 轮审核记录（历史存档，原判定 VERDICT: REWORK）

> 以下为第 1 轮独立审核原文，保留以备追溯；其中 M1/M2、N4/N5/N7/N8 已在第 2 轮复核通过（见 §0.1/0.2），N1/N2/N3/N6 仍为残余 nit。

### 1. 门禁复跑记录（第 1 轮实测）

工作目录除注明外均在 `wt-r3`。

#### 1.1 Web 四门禁（`wt-r3/web/`）

| 命令 | 退出码 | 实测结果 |
|---|---|---|
| `pnpm type`（`tsc -p tsconfig.json`） | **0** | 无类型错误 |
| `pnpm lint`（oxlint） | **0** | **0 warning / 0 error**，224 文件，100 规则 |
| `pnpm test`（`node --test test/*.test.ts`） | **0** | **# tests 282 / # pass 282 / # fail 0**（基线 271，新增 11） |
| `pnpm build`（rspack + licenses 归集） | **0** | Rspack compiled successfully，130 包许可证归集；`dist/static/media/sql-wasm-browser.68ea142d.wasm` 作为 asset/resource 产出 |

补充核对：
- 单独跑两个新增测试文件 `learningApkgMapping.test.ts`（7 例）+ `learningApkgAssembler.test.ts`（4 例）：`# tests 11 / # pass 11 / # fail 0`，断言真实可执行（过滤集合、Basic/Cloze 字段、槽位 ord、标签归一、脱敏抽查、媒体计数、DDL 无 `sqlite_stat`、`col.tags='{}'`、curModel 存在、notes 先于 cards、new 态调度字段、zip 条目与 `media={}`）。
- 新增 11 例非摆设：均读到假端口记录的真实 SQL/参数或解包真实 zip 后断言，未发现空断言 / 被弱化的既有断言。
- `web/package.json`：唯一新增运行时依赖 `"sql.js": "1.17.0"`（精确版本，无 `^`/`~`）；无 `@types/sql.js` / jszip / genanki。`web/src`、`web/test` 全量 grep 无 `jszip` / `genanki` import；`web/pnpm-lock.yaml` 仅新增 sql.js 条目。ZIP 复用既有 `web/src/services/chat/history/zipWriter.ts` 的 `writeArchive`（底层压缩原语为既有 `fflate`，非新引依赖）。

#### 1.2 Node 组装脚本 + 官方 Anki 后端导入门禁

- `anki` 版本实测：`python3 -c "import importlib.metadata as m; print(m.version('anki'))"` → **`26.11`**。
- 重跑 Node 真 sql.js 组装：`node --import <tsx-loader> work/apkg-probe/build-r3-apkg.mjs` → 退出码 **0**，输出 `{"notesCount":3,"cardsCount":4,"skippedMediaCount":1}`。
- 重生产物与备份逐字节一致（`node-export.apkg` sha256 `22155e1cb06509440eff675453ae5112f791f1f2128193a810aaff8244354a8e`，53,498 字节），确定性可复现。
- `python3 work/apkg-probe/verify_import.py --apkg work/r3-evidence/node-export.apkg --expect work/r3-evidence/node-export.expect.json` → 退出码 **0**，`PASS: notes=3 cards=4 leakTokens=7 已核验`。
- 浏览器产物（Playwright 重下，见 1.3）：`verify_import.py --apkg browser-export.apkg --expect browser-export.expect.json` → 退出码 **0**，`PASS: notes=3 cards=4 leakTokens=9 已核验`。

#### 1.3 Playwright 无头探针（本人独立复跑）

- 环境：`PLAYWRIGHT_PATH=/opt/vm/preinstall/npm-global/lib/node_modules CHROMIUM_PATH=/usr/local/bin/chromium`；`node work/r3-apkg-probe.mjs` 退出码 **0**，13 项检查全过（报告与备份 `probe-report.json` JSON 逐字段一致）。
- 脚本自起随机端口静态服务（`startStaticServer(DEFAULT_DIST)` = `web/dist`），不依赖残留进程；点击全部为 Playwright locator `.click()` 真实事件，`page.evaluate` 仅用于播种 IDB 测试夹具，无 `el.click()`、无 `cdp-*.mjs` 调用（已逐行 grep 核对，符合 §12.3）。
- 探针源码核对：真实 `waitForEvent('download')` 捕获浏览器下载 blob；WASM 禁用态经 `addInitScript` 把 `window.WebAssembly` 置 `undefined`，断言按钮 disabled + 显式提示文案可见、无 pageerror。

#### 1.4 壳门禁（`source work/android-build-env.sh` 后复跑）

| 命令 | 退出码 | 实测结果 |
|---|---|---|
| `bash work/sync-web-to-shell.sh` | **0** | 286 个文件同步到 `shell-android/app/src/main/assets/web/` |
| `node work/verify-shell-web.mjs` | **0** | `VERIFY_OK: assets/web 与 web/dist 哈希一致`（286 文件），许可证随产物分发 |
| `node --test work/verify-android-webview.mjs` | **0** | **7 / 7 pass，0 fail** |
| `./gradlew :app:assembleDebug :app:lintDebug --no-daemon` | **0** | `BUILD SUCCESSFUL`；lint **0 error / 1 既有 Warning**（`SetJavaScriptEnabled`，MainActivity.java:73，Security 类，基线既有） |

- 第 1 轮 APK：2,615,436 字节，sha256 `b88d1525076438829fd519d7c112a3840854f9a4802a143a4fe4c1fc25ca3c0f`（第 2 轮已被新构建 `c8b685df…` 取代）。
- `docs/handoff.md` §0 R3 小节如实标注「官方后端导入核验 + 无头探针 ≠ AnkiDroid 实机导入」，壳内 `file://` wasm / blob 落 Downloads / 下载回调整体延后待真机；未把本 APK 冒充 v0.2.7-preview 哈希。

### 2. 独立官方 Anki 交叉验证（第 1 轮）

自写 `/tmp/r3_independent_check.py`，直接调官方 `anki.collection.Collection.import_anki_package`（`with_scheduling=True, with_deck_configs=True`），对两份产物分别核验：

- 导入前裸 sqlite 扫描 `col/notes/cards/revlog/graves` 全部文本列 + zip `media` 条目，9/7 个内部标识 token **0 命中**；`col.tags` 严格等于 `'{}'`。
- 导入后 `found_notes == notesCount`，notes=3 / cards=4；逐卡核对 `ord/type/queue/due/fields/tags/mid`。
- 两份产物结果一致：
  - Basic（mid `1634423632009`）：ord 0，type 0，queue 0，due 1；
  - Cloze（mid `1634423632010`）：两槽 ord 0 / ord 1，type 0，queue 0，due 2，Text = `SM-2 中 {{c1::again}} 会 {{c2::重置间隔}} 并增加 lapses`，Back Extra = `again 评分拉低难度`，标签 `deepchat:group:g2`；
  - 第三张 Basic（含图卡）：ord 0，due 3，tags 空。
- 额外边界用例（`/tmp/r3_edge_case.mjs`，真实 sql.js 组装后官方导入）：双引号 / 单引号 / 换行 / HTML / CJK / 空格标签归一（`带 空格标签` → `带_空格标签`，中文保留）均经参数化写入无损；Cloze `{{c1::沸点}} {{c2::100°C}}` 正确生成 ord 0/1。
- 裸 sqlite 抽查：notes.guid 为内容+序号派生 FNV base91 串，不含 `card.id/sessionId/messageId/fileId/idempotencyKey/sourceHash/workspaceId` 原文；`csum` 独立复算 = sha1(小写 sfld) 前 8 hex 转 int，3 条全部一致；`col.conf.curModel=1634423632009` 存在于 `models` 字典；模型 id 包内不冲突；DDL 无 `sqlite_stat1/stat4`；`finally` 中 `db.close()` 释放句柄。

### 3. `verify_import.py` 严格性评价（第 1 轮，N7 部分已在第 2 轮落地）

**已具备的守门能力（本人实测）：**
- 真实走官方 `import_anki_package`，`with_scheduling/with_deck_configs=True`；导入抛 `BackendError` 未被捕获，进程非零退出（traceback），不会被吞成 PASS。
- notes/cards 计数核对有效：谎报 `cardsCount=5` 实测退出码 4 并报 `FAIL: cards 期望 5，实际 4`。
- 脱敏扫描有效：向 `notes.flds` 注入 `session-secret-9` 实测退出码 2，`FAIL: 原始包包含内部标识`。
- 卡片匹配循环**不存在同一张 actual card 重复匹配多条 expected 的漏洞**：`used` 集合跳过已匹配项；两条字段/标签完全相同的 Cloze 卡可被分别匹配（退出码 0）；谎报第二张 ord=0 实测退出码 6，证明 ord 确实被核对。
- 扫描覆盖 `col/notes/cards/revlog/graves` 全部字符串单元格（含 `conf/models/decks` JSON、`flds`、`tags`）。

**第 1 轮提出的加固项（N7，第 2 轮已落地）：**
- ~~未断言 `resp.log.found_notes == notesCount`~~（已补，第 2 轮实测）；
- ~~`scan_raw_leaks` 未扫 zip 内 `media` 条目文本~~（已补扫 + `{}` 契约核对，实测退出码 8）；
- 未核对导入卡的 `mid`（Basic/Cloze 模型归属）与 `sfld/csum`；模型字段名/模板未与 `models` 字典交叉比对（遗留 nit）；
- ~~卡片匹配在 expected 缺 `fields/tags` 时退化为按 ord/due 首条未用卡匹配~~（已强制至少其一，实测退出码 7）。

### 4. 规格对照表（§6 #1–#8 + §12.1 #0）

| # | 规格项 | 实现位置 | 第 1 轮结论 | 第 2 轮复核 |
|---|---|---|---|---|
| 1 | 唯一运行时依赖 sql.js 精确锁版本；不装 `@types/sql.js`/jszip/genanki | `web/package.json`、`web/pnpm-lock.yaml`、本地 `sqljs-adapter.d.ts` | ✅ 符合 | ✅ 维持 |
| 2 | SqlitePort 最小接口 `init/exec/run/export/close`，assembler 只依赖端口 | `web/src/learning/ports/sqlitePort.ts`；assembler 未 import sql.js 包 | ✅ 符合 | ✅ 维持 |
| 3 | 纯映射：过滤 `deletedAt==null && status!=='candidate'`；qa→Basic、cloze→标准 Cloze 每槽一卡；标签降级 `deepchat:group:<id>`；脱敏；含图/diagram/view-svg 计 `skippedMediaCount` | `apkgMapping.ts` | ⚠️ 过滤/卡型/标签/脱敏/计数符合；**due 序位未按 createdAt 排序（M1）**；Cloze 答案 `$` 替换串未转义（M2） | ✅ M1/M2 已修复 |
| 4 | 组装：注入 SqlitePort；DDL 无 `sqlite_stat`；`col.tags='{}'`；Basic/标准 Cloze 模型；`curModel` 指向存在模型；参数化插入；zipWriter 打包 `collection.anki2` + `media={}`；new 态字段 | `apkgAssembler.ts`、`apkgHash.ts` | ✅ 符合（new 态 `type=0/queue=0/ivl=0/factor=2500/reps=0/lapses=0`，due 序位 1..N） | ✅ 维持 |
| 5 | 浏览器懒加载 sql.js wasm；`locateFile` 显式 URL；init 失败上抛 | `sqlJsAdapter.ts` | ✅ 符合（异步 chunk 7780 单独拆分，主包无 `node:fs/crypto`；headless Chromium 实测导出 blob 成功） | ✅ 维持 |
| 6 | `.wasm` asset/resource + publicPath 核对 | `rspack.config.ts`（`publicPath:'auto'`，`{test:/\.wasm$/,type:'asset/resource'}`） | ✅ 符合；壳内 file:// 解析留待真机 | ✅ 维持 |
| 7 | store action `exportApkg()`；面板 Anki 按钮；blob anchor 下载；摘要 + 图片未带入提示；帮助弹窗 apkg 段；i18n zh/en 成对 | `cardsStore.ts`、`CardsPanel.tsx`、`CardsPanel.module.css`、`zh.ts/en.ts` | ✅ 符合（7 个新键成对，`en.ts` 经 `Record<keyof typeof zh,string>` 类型门禁约束；导出菜单仅 `manage` 页签渲染，守 ADR-011 决策 3） | ✅ 维持 |
| 8 | WASM 探测失败 → 按钮禁用 + 显式提示，不白屏不静默 | `sqlJsAdapter.probeSqlWasm`、`CardsPanel.tsx` | ✅ 符合（探针实测禁用态 + 文案可见 + 无 pageerror） | ✅ 维持 |
| 0 | 探针 `gen.mjs` `col.tags='{}'`，自检产物先过官方导入 | `work/apkg-probe/gen.mjs`、`probe.apkg` | ✅ 符合（裸 sqlite 确认 `tags='{}'`；官方导入 2 notes/3 cards 成功） | ✅ N5 已修复（curModel 指向存在模型） |

**范围与不做清单核对（§10）：** CSV 契约（`exportCards.ts`）未改；半自动/自动判定、`visualRegistry`/`VIEW_KINDS`、壳 Java `saveBinaryFile`、组件 jsdom 测试均未触碰；无 genanki/JSZip 进 web 运行时；未做 revlog / media 入包 / 四队列调度 / PNG 转换（留 R5，边界已在 handoff 与 notes 标注）。`CardsPanel.tsx` 全部改动 hunk 集中在 `ExportMenu`（139–249 行），R1 `CardFace`/`useCardImages`（358 行起）零改动，无回归。

### 5. 截图视觉评价（第 1 轮，第 2 轮重生成后复核无退化）

| 截图 | 尺寸 | 评价 |
|---|---|---|
| `shot1-manage-export-390.png` | 390×844 | 管理页签激活；JSON / Markdown / Anki CSV / `Anki 包 (.apkg)` 按钮同一基线对齐、间距一致；帮助图标在位；无横向滚动、无重叠；按钮可点态清晰。✅ |
| `shot2-export-summary-390.png` | 390×844 | 摘要「已导出 4 张卡（3 条笔记）· 1 张卡含图片未带入 apkg」整行换行到按钮下方，字号 12px、次级色对比清晰不拥挤；无溢出。✅ |
| `shot3-help-apkg-390.png` | 390×844 | 帮助弹窗居中、内容可滚动，末段 apkg 说明（Basic / 原生 Cloze / 不含图片 / 组关系与进度不迁移）完整可读；关闭按钮右上；无文字溢出或透明塌样式。✅（标题仍为 CSV 口径「导入 AnkiDroid」，见 N3） |
| `shot4-manage-export-1280.png` | 1280×800 | 宽视口面板右侧导出区排列正常，与左栏聊天区无重叠，无横向滚动。✅ |
| `shot5-wasm-fallback-390.png` | 390×844 | `Anki 包 (.apkg)` 置灰禁用；下方显式提示「当前环境不支持 Anki 包导出（缺少 WebAssembly 或引擎加载失败）」可读；无白屏、无 pageerror。✅ |

样式纪律：新增 `.exportHint` 使用已定义变量 `--dsw-alias-label-secondary`（theme.css light/dark 两套均存在），无未定义 `dsw-alias` 变量导致的透明塌样式；`.export` 加 `flex-wrap:wrap`，hint `flex-basis:100%` 换行正确。

### 6. 脱敏与凭据

- 新源码 / 探针 / 证据文件 grep 无 `sk-...` 形态 Key、无内置凭据；探针 IDB 夹具与 expect JSON 内均为合成标识（`card-secret-b1` 等），无真实会话 / 消息 / 文件 ID。
- 导出物不含内部 ID：独立官方导入前后双重扫描确认；`source.sourceHash`、`idempotencyKey`、`workspaceId`、`replyMessageId` 均未进 `flds/tags/col JSON`。
- 唯一有意保留的内部信息为降级标签 `deepchat:group:<id>`（spec §3.1 明示）。

### 7. 提交文件清单（第 2 轮确认）

**建议提交（源码 / 测试 / 探针 / 脱敏证据）：**
- `.gitignore`（新增 `work/r3-evidence/*.apkg`）
- `web/package.json`、`web/pnpm-lock.yaml`、`web/rspack.config.ts`
- `web/src/learning/ports/sqlitePort.ts`
- `web/src/learning/services/apkg/`（`apkgMapping.ts`、`apkgAssembler.ts`、`apkgHash.ts`）
- `web/src/learning/storage/sqlJsAdapter.ts`、`web/src/learning/storage/sqljs-adapter.d.ts`
- `web/src/learning/state/cardsStore.ts`
- `web/src/components/learning/CardsPanel.tsx`、`CardsPanel.module.css`
- `web/src/i18n/zh.ts`、`web/src/i18n/en.ts`
- `web/test/learningApkgMapping.test.ts`、`web/test/learningApkgAssembler.test.ts`
- `work/_lib.mjs`（`.wasm: 'application/wasm'` MIME）
- `work/apkg-probe/gen.mjs`（`col.tags='{}'` + curModel 修复）、`build-r3-apkg.mjs`、`verify_import.py`、`inspect.mjs`、`probe.apkg`（基线既有二进制夹具，随 gen.mjs 再生）
- `work/r3-apkg-probe.mjs`
- `work/r3-evidence/node-export.expect.json`、`work/r3-evidence/browser-export.expect.json`、`work/r3-evidence/shots/` 5 张 PNG
- `docs/2026-12-29-cards-export-svg-execution-plan.md`、`docs/handoff.md`、`docs/review/r3-implementation-notes.md`、本报告

**不应提交（二进制 / 构建产物 / 已 gitignore / 运行期报告）：**
- `work/r3-evidence/node-export.apkg`、`work/r3-evidence/browser-export.apkg`（已由 `.gitignore` 规则 `work/r3-evidence/*.apkg` 忽略，二进制留本地）
- `work/r3-evidence/probe-report.json`（运行期探针报告，按执行者口径留本地，不入库；入库的是探针脚本与脱敏 expect JSON）
- `work/apkg-probe/node_modules/`（已 gitignore）、`shell-android/app/src/main/assets/web/`（已 gitignore）、`deliver/`（已 gitignore）、`web/dist/`（已 gitignore）

### 8. 第 1 轮 Must-fix（第 2 轮已全部闭环）

#### M1 — 导出 due 序位未按 `createdAt` 升序排序（第 2 轮 ✅ 已修复）
- 原位置：`apkgMapping.ts` 过滤后直接进入 `for` 循环，无排序。
- 原问题：`listCards()` 经 IDB `getAll()` 按随机 UUID 主键顺序返回，与 `createdAt` 无关，映射层未排序，Anki 新卡队列序位不等于成卡时序。
- 第 2 轮修复：过滤后按 `createdAt` 升序稳定排序再分配 noteIndex / due；补乱序单测（见 §0.1）。

#### M2 — Cloze 答案 `$` 特殊替换模式（第 2 轮 ✅ 已修复）
- 原位置：`text.replace(explicit, \`{{c${index + 1}::${answer}}}\`)` 字符串替换串。
- 原问题：`$'`、`` $` ``、`$$`、`$n`、`$&` 被当替换模式解析，答案静默丢失。
- 第 2 轮修复：改函数返回值替换；补 5 类 `$` 答案逐字保留单测（见 §0.1）。

### 9. 残余 Nits（第 2 轮未改，留后续轮次）

- N1 `apkgMapping.ts:144/164`：Basic 正面 `stripHtml(card.front)` 去 HTML，背面 `card.backText` 保留原文，前后处理不对称；建议统一口径并注释理由。
- N2 Cloze 笔记 `sfld` 仍保留原始 `==answer==` 标记；仅影响排序字段，建议顺带清理。
- N3 帮助弹窗标题仍为 CSV 口径「导入 AnkiDroid」，apkg 段落以追加 `<p>` 呈现；建议标题/文案区分 CSV 与 apkg 两条路径。
- N6 `apkgAssembler.ts:304` `bytes.slice().buffer as ArrayBuffer`：若 `export()` 返回带偏移的 Uint8Array，`.buffer` 可能多拷尾部；建议显式按 `byteLength` 切 `ArrayBuffer`。
