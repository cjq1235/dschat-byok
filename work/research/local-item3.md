# 第 3 项（TD-034 手机 `.apkg` 导出落盘）本地核对与推荐方案定稿

> 固化时间：2026-12-31 22:10（单 agent 顺序执行；本文件为**调研结论**，未改任何产品代码或原生壳代码）。
> 证据来源：本项目代码直接核对 + 官方源码已固化事实 `official-apkg-import-facts.md` + 官方源码片段 `verify-item3*.txt` + sql.js `sql-wasm-browser.js` 直接反汇编核查。
> 证据分层：以下为「代码核对 / 官方源码核对」，手机端真机落盘与导入仍标「待真机验证」。

## 1. 双因阻塞确认与根因闭环

### 因 1：`initSqlJs` 在 `file:///android_asset/` 下必走 `fetch`（本项目 `sqlJsAdapter.ts` 已核对）
- `web/src/learning/storage/sqlJsAdapter.ts` 的 `initEngine()` 只做：
  `initSqlJs({ locateFile: () => wasmUrl })`，**没有传 `wasmBinary`**。
- 直接核查包内 `work/apkg-probe/node_modules/sql.js/dist/sql-wasm-browser.js`（与产物同源构建）：
  1. 模块初始化：`k.wasmBinary && (Ca = k.wasmBinary)`。
  2. 异步加载函数 `Ua` 优先走 `WebAssembly.instantiateStreaming(fetch(b, ...))`，失败后回退 `Ta` → `Sa(a)`。
  3. **`Sa(a)` 第一行即 `if (!Ca)` 才尝试 fetch/XHR；只要 `Ca`（即 `wasmBinary`）非空，就完全跳过 fetch**，直接 `new Uint8Array(Ca)` 后 `WebAssembly.instantiate`。
  4. 注意 `xa`（非 worker 环境的网络读取函数）内部仍是 `fetch(a, {credentials:'same-origin'})`——所以即使 `instantiateStreaming` 失败回退到 `Ta`/`Sa`，在 `file://` 下 `fetch` 仍会抛 `TypeError: Failed to fetch`（与真机 A-03/A-14 报错一致）。
  5. sql.js 内置的同步 XHR 读取函数 `ya`（`b.open("GET", a, false); b.responseType="arraybuffer"; b.send(null)`）只在 `ya` 被显式导出/调用或 node 路径使用，浏览器 `Sa` 异步路径**不会**自动调用 XHR。
- 真机实测已证明：**XHR GET 该 `wasmUrl` 返回 200 且 `response` 为合法 ArrayBuffer，`WebAssembly.validate(bytes) === true`**（wasm 文件 688,280 B 完好）。因此用 XHR 读取字节并传入 `wasmBinary` 是确定性可行的最小修复，**不需要引入 sql-asm（约 1.2MB+ JS 增大包体且非必须）**。

**唯一推荐修复（wasm 加载）**：
- 在 `sqlJsAdapter.ts` 增加独立纯逻辑/可注入函数 `loadWasmBinary(url: string, fetchLike?, xhrFactory?): Promise<Uint8Array>`（默认实现在适配层内）：
  1. 优先用 **异步 `XMLHttpRequest`（`responseType = 'arraybuffer'`）** 请求 `locateFile` 得到的同一个 URL；仅当 `status >= 200 && status < 300`（`file://` 本地资源在部分 WebView 返回 `status === 0` 且 `response != null`，需兼容：`status === 0 && response.byteLength > 0` 也视为成功）且 `response` 非空时 resolve `new Uint8Array(response)`。
  2. XHR 失败时，回退尝试 `fetch(url)` → `arrayBuffer()`（保留在普通 https/PC 浏览器环境的兼容性兜底；顺序上 `file:` 协议可直接优先 XHR 省去一次必败的 fetch 报错噪音，非 `file:` 也可先 XHR 统一路径——推荐**统一先 XHR 后 fetch 兜底**，行为确定且简单）。
  3. 拿到 `Uint8Array` 后调用 `initSqlJs({ wasmBinary: bytes, locateFile: () => wasmUrl })`（同时保留 `locateFile` 以防万一）。传入 `wasmBinary` 后 `Sa` 不再触发任何 fetch。
  4. `probeSqlWasm()` 失败时不缓存失败态（现有逻辑已是 `probeCache = null`，保持不变）。

### 因 2：原生壳无 `DownloadListener`、无二进制保存桥（已核对 `MainActivity.java` 与 `CardsPanel.tsx`）
- 现状：
  - `MainActivity.java:85-95` 注册 `DeepChatDownload`，只有 `saveTextFile(fileName, mimeType, content)`。
  - `isAllowedTextDownload`（`:149-156`）仅放行文件名 `[A-Za-z0-9][A-Za-z0-9._-]{0,127}` 且 MIME 精确等于 `application/json;charset=utf-8` / `text/markdown;charset=utf-8` / `text/csv;charset=utf-8`。
  - `saveTextDownload` 走 MediaStore Downloads（API 29+ `IS_PENDING` 写完置 0）并弹原生 Toast「导出已保存」/「导出失败」——A-13 真机已证明 JSON/Markdown/CSV 此链路落盘成功。
  - `CardsPanel.tsx:191-200` 的 `.apkg` 导出永远走 `<a download="deepchat-cards-YYYYMMDD.apkg">` + `URL.createObjectURL(blob)`（`blob:` URL），不检查 `window.DeepChatDownload`；壳内 WebView 未设 `DownloadListener`，`blob:` 点击不触发下载落盘。
  - 历史备份 `.zip`（`web/src/services/chat/backup.ts` `exportHistory` → `exportArchive.ts` → `zipWriter.ts` 产出 `application/zip` Blob）同样是二进制 Blob，无法走 UTF-8 文本桥（base64 编码前不能直接当字符串写入）。查 `SettingsDialog` 导出历史调用处同样依赖网页下载，壳内 `.zip` 落盘也未打通。

**唯一推荐修复（二进制落盘桥，极薄原生层）**：
1. **Web 侧新增纯函数模块**（可 Node 单测，符合硬约束 2）：例如 `web/src/services/download/binaryDownload.ts`：
   - `APKG_MIME = 'application/octet-stream'`（扩展名 `.apkg`）、`ZIP_MIME = 'application/zip'`（扩展名 `.zip`）。
   - `prepareBinaryDownload(name, mime, bytes, bridge?)`：校验文件名白名单 `/^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/` 且扩展名与 MIME 配对（`.apkg`↔`application/octet-stream`，`.zip`↔`application/zip`）；大小上限推荐 **单文件 50 MB**（超限明确报错不截断）；把 `Uint8Array` **分块（0x8000 = 32768 字节/块）** 转 binary string 再 `btoa` 为 base64（杜绝 `String.fromCharCode(...largeArray)` 栈溢出），**先转 `Blob` 或分块读取避免大数组复制**，再 `bridge.saveBinaryFile(base64, mime, fileName)` 或按参数顺序 `(fileName, mimeType, base64)`（保持与 `saveTextFile(name, mime, content)` 参数顺序一致：**`saveBinaryFile(String fileName, String mimeType, String base64)`**）。
   - 若 `window.DeepChatDownload?.saveBinaryFile` 存在：调用桥保存（成功由原生弹 Toast；桥本身同步返回 `boolean` 或 `void` 均可，推荐 `boolean` 返回 saved 让 Web 能提示失败，或保持与 saveTextFile 一致由 Java 弹 Toast、Web 直接提示已提交——**唯一推荐：`@JavascriptInterface public boolean saveBinaryFile(...)` 同步执行写盘并返回 boolean，Java 侧统一弹 Toast，Web 侧按返回值显示结果，避免双 Toast**；注意 `@JavascriptInterface` 方法在 JavaBridge 线程执行，MediaStore 写盘本来就是后台线程，只需 `runOnUiThread` 弹 Toast，与现有 `saveTextFile` 一致）。
   - 若桥不存在（PC 浏览器 / 无壳环境）：回退现有 `<a download>` + `URL.createObjectURL` 路径（PC 浏览器落盘能力保留）。
2. **原生侧 `MainActivity.java`**：
   - 在现有 `DeepChatDownload` 匿名对象内新增 `@JavascriptInterface public boolean saveBinaryFile(String fileName, String mimeType, String base64)`（不加新类、不加 `DownloadListener`——有了显式二进制桥就不再需要 DownloadListener 猜 blob 行为）。
   - 原生校验（最小防御，不信任前端）：`localPage` 为真、`fileName` 匹配同一正则、`(fileName.endsWith(".apkg") && "application/octet-stream".equals(mimeType)) || (fileName.endsWith(".zip") && "application/zip".equals(mimeType))`、base64 非空且解码前字符串长度 ≤ 70,000,000（约 52MB）。
   - 用 `android.util.Base64.decode(base64, Base64.DEFAULT)` 解码为 `byte[]`（解码异常 `IllegalArgumentException` 捕获返回 false），解码后长度上限复核 50 MB；抽出现有 `saveTextDownload` 的 MediaStore 写入公共方法（输入改为 `byte[]` 或 `InputStream`/写入回调），`DISPLAY_NAME` / `MIME_TYPE` / `IS_PENDING` 流程完全复用，写完后 `Toast` 复用「导出已保存」/「导出失败」。
   - 原生能力验证边界：本地沙箱无 Android 运行时，原生桥部分只能做到 **APK 构建通过（`bash shell-android/build-apk.sh`）**，落盘功能标「待真机验证」；所有白名单/大小/参数配对规则在 Web 纯函数侧写足单测。

### `.zip` 是否同批放开：唯一结论 = **同批放开 `.zip` 的 `saveBinaryFile` 落盘**
- 理由：二进制桥与 `.apkg` 的写入、MediaStore、base64 解码、Toast 逻辑 100% 共用，增加 `.zip` 仅在白名单多一个分支（原生代码约 3 行）；能顺带打通历史 `.zip` 在手机端的导出落盘，消除 TD-022（ZIP v4 学习进度往返）「导出侧」的前置阻塞。
- 明确边界：`.zip` 同批放开**仅限落盘桥白名单放行 `application/zip`**；TD-022 的「修改进度→导入合并」合并逻辑与真机往返验收本身**不在本次范围**，不宣称 TD-022 闭环。同时确认 `SettingsDialog` 历史导出按钮与 `.apkg` 按钮一样走同一个 `saveBinaryOrDownload` 封装，避免只改一处漏另一处。

## 2. `.apkg` 包内字段核对（发现 3 处真实编码 Bug + 2 处口径偏差）

对照 `official-apkg-import-facts.md`（Anki `fd8bcb4` 源码事实）逐项核对 `apkgSchedule.ts` / `apkgAssembler.ts` / `apkgMapping.ts`：

### 已正确、无需改动的部分
- ZIP 用 Legacy1 结构：`collection.anki2`（schema V11 SQLite 未压缩）+ `media`（JSON 字符串序号→文件名映射）+ `"0","1"...` 媒体条目，**无 `meta` 文件对 Legacy1 是官方允许的**（`meta.rs:87-90` 允许 `Version::Legacy1` 无 `meta`）。真机 A-16 已实测 AnkiDroid 2.18.4 能成功打开并导入此结构（`withScheduling=true, withDeckConfigs=true` 下 sqlite 28/28 PASS），**不要改 `collection.anki21b` / zstd / protobuf `meta`**。
- `flds` 分隔符 `\x1f`（0x1F）正确。
- `models` 必需键 `id/name/type/mod/usn/sortf/tmpls/flds/css` 均已提供；`cloze` `type=1` 用 `{{cloze:Text}}` 正确。
- `csum`：`apkgHash.ts` 的 `csumOf` 需顺手核对是否 SHA1 前 4 字节大端 u32（本次 `csumOf(note.sfld)` 传入的是 `sfld` 即第 1 字段纯文本——sortf=0 时 `csum` 就是第 1 字段 `strip_html_preserving_media_filenames` 后的 SHA1 前 4 字节大端，口径一致；唯一细节是官方 `strip_html_preserving_media_filenames` 会保留 img 文件名而 `stripHtml` 直接删标签，若 front 含 `<img>`，csum 与 Anki 重建值略有差异，不阻塞导入，记录为低风险项）。
- `factor`：`Math.round(ease*1000)`（如 2500）正确（`ease*1000` 千分比）。
- `cards.ivl`：官方是 `u32` 天数，复习卡 `Math.max(1, ...)` 正确。

### Bug 3-A（严重，直接解释 A-16 `1798653712338 → 0`）：learning `due` 写成了 epoch 毫秒，被 i32 解码静默吞成 0
- 本项目 `apkgSchedule.ts:135`：`learning` 分支写 `due = card.due`（本仓 `card.due` 是 **epoch ms**，例如 `1798653712338`），注释误写「Anki 学习卡 due 为毫秒时间戳」。
- 官方事实（`official-apkg-import-facts.md` §2，`learning.rs:56-59, 77-80`）：`queue=1 (Learn)` 的 `due` 是 **Unix 秒时间戳**（`TimestampSecs`，约 `1.798e9`），**不是毫秒**。
- 官方读取端实锤（`verify-item3-out.txt` 的 `storage/card/mod.rs` `row_to_card`）：
  `due: row.get(8).ok().unwrap_or_default()` —— rusqlite `i32` 解码最大 `2,147,483,647`，`1.798e12` 超出 i32 范围 → `row.get` 返回 `Err` → `.ok().unwrap_or_default()` **静默变成 `0`**！
- 所以 A-16 的 `1798653712338 → 0` **不是时区换算也不是导入器调度归一化**，而是「毫秒写进 i32 列溢出 → 官方读取端兜底为 0」。同理 `suspended` 底层为 learning 的分支也有同样错误。
- **唯一修复**：learning（及 suspended-learning）`due = Math.floor(card.due / 1000)`（Unix 秒，非负有限数兜底 0）；修正注释。
- 注：A-16 若导入端未勾选「同时导入学习进度」（`withScheduling=false` 默认 false），官方 `schedule_as_new` 也会把所有卡重置为 `queue=0, due=新卡序号, ivl=0, factor=0` 且不导 revlog——这是官方预期行为，真机复验学习状态保留时**必须勾选 `withScheduling=true`** 才能验证 learning `due` 秒值是否原样保留（官方 `shift_collection_relative_dates` 明确跳过 `queue=1` 的 due）。

### Bug 3-B（严重）：`revlog.ivl` / `lastIvl` 亚日学习间隔被四舍五入成 `0` 天，丢失负秒编码；`revlog.id` 未用复习时间
- 官方约定（`official-apkg-import-facts.md` §2）：`revlog.ivl` 与 `lastIvl` **正数表示天、负数表示秒**（`InSecs(secs) => -secs`，例：10 分钟学习步长 = `-600`）。
- 本项目 `mapRevlogEntries` 对 `ivl` 和 `lastIvl` 直接调用 `intervalToDays()`（`Math.round(ms/DAY)` 下限 0），导致所有学习阶段间隔（10m、1m 等）都写成 `0` 而非 `-600`/`-60`；`ivl=0` 在 Anki 统计里无学习间隔意义。
- `revlog.id`：官方 `RevlogEntry.id` 是 **复习发生时刻的 epoch 毫秒**（`revlog_entry_to_proto` 用 `self.id.as_secs()` 换秒参与 `days_elapsed` 计算）。本项目 `apkgAssembler.ts:344` 写成 `seed + noteIndex*10_000 + revIndex + 1`（约几十万的小整数 = 1970-01-01 00:00 后几百毫秒），而 `RevlogEntry.at`（复习 epoch ms）虽然算出来了却**根本没写进 revlog**；`entry.at` 同时还是 revlog 的天然主键时间戳。若 `id` 落在 1970，Anki 按时间统计/FSRS 过滤会得出荒谬的复习时间（约 2 万天前），多条复习排序也失真。
- `revlog` 其他细节：`type` 按官方 `RevlogReviewKind`：学习/重学应为 `0`（Learning），已毕业复习卡为 `1`（Review）；当前用 `entry.interval >= DAY ? 1 : 0` 作为近似可接受，但更准的是按**前一条间隔**或状态推断（最小修复可保持现有近似并注释说明，或结合 `reps` 序号判定）。`time` 字段为答题耗时毫秒，无记录写 `0` 正确。`factor` 写作答后 ease×1000（无历史 ease 沿用当前卡 ease）已在注释声明，可保留。
- **唯一修复**：
  - `revlog.ivl` 与 `lastIvl` 换算改为：`intervalMs >= DAY ? Math.max(1, Math.round(intervalMs / DAY)) : -Math.max(0, Math.round(intervalMs / 1000))`（亚日学习间隔写成负秒，如 10m → `-600`；`lastIvl` 首条无上一间隔写 `0`）。
  - `revlog.id` 使用 `Math.round(entry.at)`（entry.at 有效时）；同一笔记或跨笔记同一毫秒复习可能撞主键，组装层维护 `Set<number>`，冲突时 `+1ms` 递增避让（保持同次复习顺序递增）；`entry.at <= 0` 时回退 `nowMs + revIndex`。

### 口径偏差 3-C（非崩溃但语义不精确）：`col.crt` / `cards.factor` / `notes.id` / `cards.id` / `left`
1. `col.crt` 与 `0 → 1337` 解释（回答 A-16 现象）：
   - `shift_collection_relative_dates(delta)` 源码实测为 `self.due -= delta`，而 `delta = source.days_elapsed - target.days_elapsed`（`cards.rs` `collection_delta`：`days_elapsed - self.timing_today()?.days_elapsed`）。
   - A-16 中：源包 `col.crt = nowSec`（导出当天），导入时源 `days_elapsed = 0`；目标库 `crt = 1683144000`（2023-05-04 前后），导入时目标 `days_elapsed = 1337` → `delta = 0 - 1337 = -1337` → `due_new = due_old - (-1337) = due_old + 1337`。所以包里的 `due = 0` 变成 `1337`。
   - **结论：`0 → 1337` 本身不是错误，而是官方「相对集合创建天数」按目标库创建日平移的正常结果**——目标库第 1337 天就是今天（或导出后对应天数），复习日历日期保持不变。我方用 `col.crt = nowSec` + `due = floor((card.due - crtMs)/DAY)` 在跨库导入时通过 `collection_delta` 能换算回正确日历日。
   - 但有一个边界误差：`days_elapsed` 官方按**本地日期跨午夜+rollover 小时（默认 4:00）**计整数天数，而我方 `due` 用精确毫秒差 `Math.floor((card.due - crtMs)/DAY)`。若导出时刻是晚上 20:00（非 0 点），`crt` 落在当天 20:00，第一天在官方 `days_elapsed` 里到次日 04:00 就算过 1 天，而我方 `crtMs` 到次日 20:00 才算 1 天，可能差 1 天。
   - **唯一推荐**：把组装层与 `mapCardsToApkg`/`prepareApkg` 传入的 `crtMs` 统一归一到**本地零点（或固定 UTC 零点且 `localOffset` 与之匹配）**，即 `crtDate = new Date(nowMs); crtDate.setHours(0,0,0,0)`（或保留 `col.crt = floor(crtMs/1000)` 与 `due = Math.max(0, Math.round((startOfDay(card.due) - crtDay0Ms)/DAY))`）。最小且稳妥的做法：`crtMs` 取导出日本地 `00:00`（`setHours(0,0,0,0)`），`col.crt = Math.floor(crtMs/1000)`，review `due = Math.max(0, Math.floor((card.due - crtMs)/DAY))` 改成基于本地日历日差或保持 floor 但基准对齐 0 点后边界误差消除（`card.due` 也是当天具体时刻，floor 在 0 点基准下与 `days_elapsed` 完全一致）。需同步改 `conf.localOffset`（当前硬编码 `-480` = UTC+8；国内自用可接受，或按 `-new Date(crtMs).getTimezoneOffset()` 动态计算更准）。
2. `new` 卡 `factor`：官方 `schedule_as_new` / `Card::default` 新卡 `ease_factor = 0`（未评分新卡无 ease）；我方 `mapCardScheduling` 对 `new` 也写了 `2500`。官方导入不读新卡 ease（新卡评第一个键时才写 ease），影响很小，但推荐对齐官方：`state === 'new'`（`type=0, queue=0`）时 `factor = 0`（或保持 2500 亦可导入，列为低优先级对齐项；推荐改 0 与官方一致）。`left`：官方学习卡 `left` 为剩余学习步数（>0），我方恒 0；Anki V2 调度读取学习卡时按 `left` 显示剩余次数，`left=0` 不影响队列归属，列为可选项（最小修复不动 `left` 结构，只记注）。
3. `notes.id` / `cards.id`：官方均为 epoch 毫秒主键。我方 `seed = nowMs % 1_000_000` 生成的小整数（约几万到百万）在 SQLite 内自洽、不撞目标库主键（导入时 `add_note` 会 remap 新 id），所以**不会导致导入失败**；但 `notes.id` 与 `mod`（nowSec）语义上不与时间对应。推荐顺手改为 `noteBase = nowMs - notes.length`（或 `nowMs + noteIndex`）并保证同包内 `cards.id`、`revlog.id` 唯一即可；非阻塞项，可在同一 PR 顺带做或保持不动（为控制 diff，**推荐只改 `revlog.id` 用 `entry.at`，notes/cards id 保持现有自洽生成不动**，因为导入时官方会重映射 nid/cid）。

## 3. 第 3 项推荐改动文件清单（供 Owner 审核立项后执行）
1. `web/src/learning/storage/sqlJsAdapter.ts`（或拆纯函数 helper）：XHR arraybuffer 优先 + fetch 兜底读取 wasm → `initSqlJs({ wasmBinary, locateFile })`。
2. `web/src/services/download/binaryDownload.ts`（新建纯函数）：文件名/MIME 配对校验、50MB 上限、分块 base64、桥存在走 `saveBinaryFile` 否则回退 `<a download>`。
3. `web/src/components/learning/CardsPanel.tsx`：`.apkg` 导出走 `saveBinaryOrDownload`，不再裸用 `<a download>`；文本导出保持不变。
4. `web/src/components/settings/SettingsDialog.tsx`（或 `backup.ts` 导出侧调用处）：历史 `.zip` 导出走同一个 `saveBinaryOrDownload` 封装（先核对其实际触发点再改最小一行调用）。
5. `shell-android/.../MainActivity.java`：新增 `saveBinaryFile` + 白名单 + base64 解码上限 + 复用 MediaStore 写盘与 Toast。
6. `web/src/learning/services/apkg/apkgSchedule.ts`：learning due `/1000` 改秒；revlog `ivl`/`lastIvl` 亚日写负秒。
7. `web/src/learning/services/apkg/apkgAssembler.ts`：`crt` 取本地 0 点基准（或调用方传 `crtDay0Ms` 与 `nowMs` 区分，推荐 `buildApkg` 内部 `col.crt` 仍与传入 `crtMs` 严格同源，调用处 `prepareApkg`/`cardsStore` 传同一 `crtDay0Ms`）；`revlog.id` 用 `entry.at` 加冲突避让；新卡 `factor=0`（同步检查现有单测期望）；注释修正。
8. 单测（`web/test/`）：XHR `wasmBinary` 注入与 `status=0` file:// 兼容、fetch 兜底；`saveBinaryFile` 参数配对/超限/分块 base64 与桥回退；learning due 秒值与 `i32` 范围断言；revlog 负秒（600s → -600）与 `id=entry.at`；review due 相对 0 点 `crt` 偏移。原生侧跑 `build-apk.sh` 验证编译（真机标待验证）。

---

## 附：第 4 项已顺手核到的官方片段（防丢失，供第 4 项调研直接引用）
见 `work/research/item4-official-snippets.md`。
