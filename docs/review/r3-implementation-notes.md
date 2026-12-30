# R3（F1 apkg 导出 new 态 MVP）实现说明与边界（供审核核对）

> 执行分支：`feat/r3-apkg-new`，基线 `95d821d`（叠在已审核 R1 分支上，含 R1 `FlashCard.images`）。
> 本说明只记录实现映射、证据与取舍，**不构成自评 PASS**；独立审核 Agent 实跑门禁并看图后再下结论。

## 1. 规格工作项映射（执行计划 §6 #1–#8 + §12.1 #0）

| # | 规格项 | 代码位置 |
|---|---|---|
| 1 | 依赖：`sql.js@1.17.0 --save-exact` 唯一新增运行时依赖；不装 `@types/sql.js`/jszip/genanki | `web/package.json`；本地类型声明 `web/src/learning/storage/sqljs-adapter.d.ts` |
| 2 | SqlitePort：`init/exec/run/export/close`；assembler 只 import 端口 | `web/src/learning/ports/sqlitePort.ts` |
| 3 | 纯映射：过滤 `deletedAt==null && status!=='candidate'`；qa→Basic、cloze→官方 Cloze（`{{cN::}}` 每槽一卡）；标签归一 `deepchat:group:<id>`；脱敏；含图/diagram 按无图导出 + `skippedMediaCount` | `web/src/learning/services/apkg/apkgMapping.ts` |
| 4 | 组装：注入 SqlitePort；DDL 无 `sqlite_stat`；col 行 `tags='{}'`、Basic + 标准 Cloze 模型常量、`curModel` 指向存在模型；参数化插入 notes/cards；zipWriter 打包 `collection.anki2` + `media={}`；new 态调度字段 | `web/src/learning/services/apkg/apkgAssembler.ts`；指纹 `web/src/learning/services/apkg/apkgHash.ts` |
| 5 | 浏览器适配：懒加载 `sql-wasm-browser.js`；`locateFile` 返回 wasm asset 显式 URL；init 失败上抛；能力探测 `probeSqlWasm` | `web/src/learning/storage/sqlJsAdapter.ts` |
| 6 | 构建：`.wasm` asset/resource；publicPath 核对 | `web/rspack.config.ts` |
| 7 | 导出入口：store action `exportApkg()`；面板 Anki 按钮；blob anchor 下载（不引壳桥）；摘要 + 图片未带入提示；帮助弹窗 apkg 段 + i18n zh/en 成对键 | `web/src/learning/state/cardsStore.ts`；`web/src/components/learning/CardsPanel.tsx`；`web/src/i18n/zh.ts` / `en.ts` |
| 8 | 能力探测：WASM 不可用 → 按钮禁用 + 显式提示（TD-018，不白屏不静默） | `sqlJsAdapter.ts` `probeSqlWasm`；`CardsPanel.tsx` ExportMenu |
| 0 | 探针修正：`work/apkg-probe/gen.mjs` `col.tags='{}'`；官方导入自检通过 | `work/apkg-probe/gen.mjs`；`work/apkg-probe/verify_import.py` |

## 2. 关键口径与取舍

- **new 态**：所有导出卡片写 `type=0, queue=0, ivl=0, factor=2500, reps=0, lapses=0`，`due`=按 `createdAt` 升序稳定序位 1..N。learning/review/suspended 队列分形、revlog 留 R5。
- **模型**：Basic 字段 `Front/Back`；官方标准 Cloze 字段 `Text/Back Extra`，单模板 `qfmt={{cloze:Text}}`、`afmt={{cloze:Text}}<br>\n{{Back Extra}}`，每个槽位一张卡 `ord=槽位号-1`。模型 id 固定：Basic `1634423632009`、Cloze `1634423632010`，单包内不冲突。
- **脱敏**：`card.id / sessionId / messageId / 图片 fileId` 不进 notes/cards 任何列与 `flds`/`tags`；note `guid` 为内容+序号派生的 base91 风格 8 位串（不含内部 id 原文）；`sfld`=front 去标签纯文本，`csum`=sha1(小写 sfld) 前 8 hex 转整数。
- **标签**：用户标签仅空白归一为 `_`（保留中文等 Unicode 文字）；组 id 严格按 `[A-Za-z0-9_:-]` 归一，产出 `deepchat:group:<id>`。
- **含图卡 / diagram**：R3 不打包媒体，`media` 文件恒为 `{}`，计入 `skippedMediaCount`；视图块含 `svg/src` 同样计数。
- **cloze 兜底**：槽位在题面既无显式 `==answer==` 标记、也定位不到答案子串时，该槽不生成卡；全部未命中则该笔记退化为 Basic，避免产出无 cloze 标记的 Cloze 笔记。
- **未做清单**：未引 genanki/genanki-js/JSZip 进 web 运行时，ZIP 复用自写 `zipWriter`；未做壳 `saveBinaryFile` 桥、未做 media 入包、未做四队列调度。

## 2A. REWORK 第 1 轮修复记录（2026-12-30，对应独立审核报告 §8 / §9）

- **M1（due 序位未按 createdAt 排序）**：`apkgMapping.ts` 过滤后先 `[...eligible].sort((a, b) => a.createdAt - b.createdAt)` 做稳定升序，再依次分配 noteIndex / due；补单测 `映射：due 序位跟随 createdAt 升序，而非入参/UUID 顺序（M1）`（晚成卡 createdAt=2000、早成卡 createdAt=1000，入参晚→早，断言映射后序位早→晚）。
- **M2（Cloze 答案 `$` 特殊替换模式）**：`text.replace(explicit, …)` 替换串改为函数返回值 `text.replace(explicit, () => \`{{c${index+1}::${answer}}}\`)`，消除 `$'`/`` $` ``/` $$ `/`$&`/`$n` 替换模式解析；补单测 `映射：cloze 答案含 $ 特殊模式字符时逐字保留（M2）`，覆盖上述 5 类答案逐字保留。
- **N4（注释 / 类型声明对齐）**：`sqlJsAdapter.ts` 头部注释对齐为懒加载 `sql-wasm-browser.js`；`sqljs-adapter.d.ts` 清理为仅声明 `sql.js/dist/sql-wasm-browser.js`，移除未用的 `sql-wasm.js` / `sql.js` 模块声明。
- **N5（探针夹具 dangling curModel）**：`work/apkg-probe/gen.mjs` 解析样例 `conf` 后把 `curModel` 改为重建后真实存在的 Basic 模型 id `1634423632009`，重新生成 `probe.apkg`，`inspect.mjs` 自检 decks 仅 `['1']`、Cloze 标准 `Text/Back Extra`，`verify_import.py` 通过（2 notes / 3 cards）。
- **N7（verify_import.py 加固）**：① 断言 `log.log.found_notes == notesCount`；② 解压 zip 扫描 `media` 条目文本并核对 R3 `media` 契约为 `{}`；③ 每张 expected 卡片必须至少给 `fields` / `tags` 其一作为匹配键，否则非零退出。加固后两份 `.apkg` 仍 PASS。
- **N8（取舍注释显式化）**：`apkgMapping.ts` 入口注释写明 R3 对 suspended / orphan / 已学过卡统一写 new 态（`queue=0`），四队列分形、suspended `queue=-1`、revlog 与进度迁移留 R5。
- **`.gitignore`**：新增 `work/r3-evidence/*.apkg`，避免临时 apkg 二进制被误提交。
- **未做**：N1（Basic 前后端去 HTML 不对称）、N2（Cloze sfld 保留 `==标记==`）、N3（帮助弹窗标题 CSV 口径）、N6（assembler 字节精确切片）本轮未改，留后续轮次。

## 3. 门禁证据（沙箱真实运行）

### 3.1 Web 门禁（`wt-r3/web/`）

| 命令 | 退出码 | 结果 |
|---|---|---|
| `pnpm type` | 0 | 无类型错误 |
| `pnpm lint` | 0 | 0 warning / 0 error（224 文件） |
| `node --import tsx --test test/*.test.ts` | 0 | 284 通过 / 0 失败（基线 271；R3 首轮 +11，REWORK 第 1 轮再 +2：M1 due 序位排序、M2 Cloze `$` 替换模式） |
| `pnpm build` | 0 | Rspack 编译成功，wasm 作为 asset 产出 |

### 3.2 官方 Anki 后端导入门禁（`anki==26.11`）

| 产物 | 笔记 | 卡片 | 脱敏扫描 | 结果 |
|---|---|---|---|---|
| `work/r3-evidence/node-export.apkg`（Node 真 sql.js 组装） | 3 | 4 | 7 个 token 全列文本 + col JSON 无泄漏 | PASS（53,498 B，sha256 `22155e1cb06509440eff675453ae5112f791f1f2128193a810aaff8244354a8e`，确定性可复现） |
| `work/r3-evidence/browser-export.apkg`（Playwright 下载） | 3 | 4 | 9 个 token 无泄漏 | PASS（53,498 B，sha256 `1c9cd15509d643383980a9c6bf34baa5fb42085bb262722e32d1bcea49478540`） |

核验脚本：`work/apkg-probe/verify_import.py --apkg <path> --expect <expect.json>`；导入前原始 sqlite 全列文本 + zip `media` 条目扫描 + 导入后逐卡 `ord/type/queue/due/字段/标签` 核对；`found_notes == notesCount` 非空断言，expected 卡片必须至少给 `fields` / `tags` 其一作为匹配键。

### 3.3 无头探针与壳门禁

- Playwright 探针 `work/r3-apkg-probe.mjs`：13 项检查全过；截图 `work/r3-evidence/shots/`（390×844 管理导出区 / 导出摘要 / 帮助弹窗 / WASM 禁用态；1280×800 管理导出区）。
- 壳：`sync-web-to-shell.sh` → `verify-shell-web.mjs`（286 文件哈希一致，含 licenses）→ `verify-android-webview.mjs` 7 例通过 → `assembleDebug :app:lintDebug` BUILD SUCCESSFUL（0 error / 1 既有 Warning `SetJavaScriptEnabled`）。
- APK：`deliver/chat-app-debug.apk`，**2,855,278 字节**，sha256 **`c8b685df46e4851858b715243e15a4b7a5b6e7fdbd1d26a347b63d84f787ba65`**，内含 `assets/web/static/media/sql-wasm-browser.68ea142d.wasm`（688,280 B），286 个 `assets/web/` 条目与 `web/dist` 逐字节一致。

## 4. 待真机（不等于实机可用）

- 官方后端导入核验 + 无头 Chromium 探针**不等于 AnkiDroid 实机导入**；壳内 `file://` wasm 加载、blob 落 Downloads、WebView 下载回调整体延后待真机。
- 二进制 `.apkg` 与 `probe-report.json` 留本地 `work/r3-evidence/`，不随 Git 提交；提交的是探针脚本与脱敏 expect JSON。
