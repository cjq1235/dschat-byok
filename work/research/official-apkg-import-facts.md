# 官方 .apkg 包结构与 AnkiDroid 导入源码核查

> 由子代理 4cac27a0 产出，2026-12-31 恢复落盘。基线：Anki commit fd8bcb4、AnkiDroid 2.18.4（AD18）。

以下结论均已对照本地源码核实。路径说明：Anki 侧相对路径均相对 `C:\Users\cjq\AppData\Local\Temp\deepchat-oss-research\anki`（commit `fd8bcb4`）；AnkiDroid 侧标注「AD18」的路径相对 `C:\Users\cjq\AppData\Local\Temp\anki-research\Anki-Android-2.18.4`。全程未修改任何文件。

## 1. `.apkg` 导出结构、`col` 与 `models` 结构、`cards` 列编码

**ZIP 条目与 `legacy` 的关系**
- Anki 的 `.apkg` 导出（`rslib/src/import_export/package/apkg/export.rs:39-43`）：`options.legacy=true` 用 `Meta::new_legacy()`（即 `Version::Legacy2`）；`legacy=false` 用 `Meta::new()`（`Version::Latest`）。AD18 的 `exportAnkiPackage` 默认 `legacy: Boolean = true`（AD18 `AnkiDroid/src/main/java/com/ichi2/libanki/BackendImportExport.kt:108-121`）。
- 文件名映射见 `rslib/src/import_export/package/meta.rs:23-31, 63-67`：
  - `Legacy1` → `collection.anki2`；`Legacy2` → `collection.anki21`（schema V11，未压缩 SQLite，见 `colpkg/export.rs:63-67, 167-174`）；`Latest` → `collection.anki21b`（schema V18，zstd 压缩 SQLite，`meta.rs:107-109`）。
  - 实际 ZIP 由 `rslib/src/import_export/package/colpkg/export.rs:126-150` 写出，包含：
    - `meta`：protobuf `PackageMetadata`（`:139-143`）。仅老版本 `Legacy1` 包可无 `meta`（`meta.rs:87-90`）。
    - 主库：`collection.anki21`（legacy）或 `collection.anki21b`（非 legacy）。
    - **附带一个 dummy `collection.anki2`**（`:145, 179-201`）：V11 schema、含 1 条“导出客户端版本过新”提示笔记的占位库，即使是 `collection.anki21b` 也会写。
    - `media`：legacy 为 JSON 映射，键是序号字符串、值是文件名（`:246-252` 构造 `HashMap<String,&str>` 后 `serde_json::to_vec`，形如 `{"0":"a.png","1":"b.jpg"}`）；非 legacy 为 protobuf `MediaEntries` 并做 zstd 压缩（`:253-267`，`meta.rs:111-117`）。
    - 媒体二进制条目名：`"0"`, `"1"`, …（`zip.start_file(index.to_string(), ...)`，`:271-290`）。

**`col` 表与关键字段**
- 建表列定义：`rslib/src/storage/schema11.sql:1-15`：`id, crt, mod, scm, ver, dty, usn, ls, conf, models, decks, dconf, tags`。
- 已核实的字段语义：
  - `crt`：集合创建时间的 **Unix 秒** 时间戳（`rslib/src/storage/collection_timestamps.rs:45-50` 返回 `TimestampSecs`；`rslib/src/scheduler/timing.rs:22` 注释 `creation_secs is a UNIX timestamp`）。天数以创建时刻（按创建时 UTC 偏移换算本地日期）和每天切换小时（rollover hour）为基准累计 `days_elapsed`（`timing.rs:34-54`）。
  - `mod`/`scm`/`ls`：分别为集合修改时间（`mod`）、schema 修改时间（`scm`）、最近同步时间（`ls`）毫秒时间戳（`collection_timestamps.rs:11-27` 查询 `mod, scm, ls`）。`ver` 为 schema 版本，`dty` 脏标记，`usn` 最近同步 USN。
  - `conf` 集合配置 JSON；`models` 牌型（notetype）JSON，键为牌型 id 字符串；`decks` 牌组 JSON；`dconf` 牌组配置 JSON；`tags` 标签统计 JSON。

**`models` JSON 键**
- 结构定义在 `rslib/src/notetype/schema11.rs:40-71`，键名白名单亦见 `:184-201` `RESERVED_NOTETYPE_KEYS`。
- 反序列化时**没有** `#[serde(default)]`、因而必须提供的键（`:41-56`）：`id`（字符串或数字，`:42`）、`name`、`type`（`0=Standard, 1=Cloze`，`:32-37, 45-46`）、`mod`、`usn`、`sortf`（排序字段序号）、`tmpls`（模板数组）、`flds`（字段数组）、`css`。`did` 可选。
- 有默认值的可选键（`:55-64`）：`latexPre`、`latexPost`（由 `rename_all="camelCase"` 映射 `latex_pre`/`latex_post`，`:40, 57-60`）、`latexsvg`、`req`（模板出卡条件）等。

**`cards` 表各列**
- 列清单：`rslib/src/storage/schema11.sql:31-50`；Rust 字段绑定顺序：`rslib/src/storage/card/mod.rs:140-160`。对应关系：
  - `nid` 笔记 id，`did` 牌组 id，`ord` 模板序号，`mod` 修改秒时间戳，`usn` 同步 USN。
  - `type` ← `ctype`：`New=0, Learn=1, Review=2, Relearn=3`（`rslib/src/card/mod.rs:42-49`）。
  - `queue` ← `queue`：`New=0, Learn=1, Review=2, DayLearn=3, PreviewRepeat=4, Suspended=-1, SchedBuried=-2, UserBuried=-3`（`card/mod.rs:52-68`）。
  - `due` ← `due`（i32）；`ivl` ← `interval`（**u32**）；`factor` ← `ease_factor`（u16，如 `2500` 表示 250%，`rslib/src/scheduler/answering/review.rs:21` 按 `ease*1000` 四舍五入，新卡为 0）；`reps` 复习次数；`lapses` 遗忘次数；`left` ← `remaining_steps`（剩余学习步数，u32）；`odue` ← `original_due`（原到期日/位置）；`odid` ← `original_deck_id`（过滤牌组原牌组 id，0 表示不在过滤牌组，见 `rslib/src/scheduler/filtered/card.rs:84-86`）；`flags` 颜色标记；`data` 卡片附加 JSON（`CardData`）。

## 2. `due` 单位与正负、`bury/suspend` 队列编码、`ivl` 正负

`CardQueue` 源码注释直接给出 `due` 单位（`rslib/src/card/mod.rs:53-63`）：
- `queue=0 (New)`：`due` 是新卡队列的**顺序号**（`rslib/src/scheduler/new.rs:50` `self.due = ... position as i32`）。
- `queue=1 (Learn)`：`due` 是 **Unix 秒时间戳**（非毫秒）。证明：`rslib/src/scheduler/answering/learning.rs:56-59` 设 `queue = CardQueue::Learn; due = fuzzed_next_learning_timestamp(secs)`，而 `:77-80` 该函数为 `TimestampSecs::now().0 as i32 + 带fuzz秒数`。重学卡同理（`relearning.rs:32-35`）。
- `queue=3 (DayLearn)`：`due` 是**天号** `days_elapsed + days`（`learning.rs:60-63`、`relearning.rs:36-38`）。
- `queue=2 (Review)` 或 `type=2 (ctype=Review)`：`due` 是**相对集合创建日的天数偏移**（天号），不是 Unix 时间戳。证明：`review.rs:19-20` `interval = scheduled_days; due = (timing.days_elapsed + scheduled_days) as i32`；导入平移判定 `due_in_days_since_collection_creation()` 在 `queue Review | DayLearn` 或 `ctype == Review` 时返回真（`rslib/src/import_export/package/apkg/import/cards.rs:180-192`）。导入时按源/目标库 `days_elapsed` 差值修正 `due`（`collection_delta`，`cards.rs:69-71, 180-186`）。
- `queue=4 (PreviewRepeat)`：`due` 为 Unix 秒时间戳（预览/提前复习失败卡，`card/mod.rs:61-63`）。

**bury / suspend 编码**
- 直接用 `queue` 负值：`-1` Suspended、`-2` SchedBuried（调度自动埋藏）、`-3` UserBuried（用户手动埋藏），赋值见 `rslib/src/scheduler/bury_and_suspend.rs:96-108`。
- 原队列不另存列；取消时调 `restore_queue_from_type()`（`bury_and_suspend.rs:18-27`）按 `ctype` 恢复：`New→0`，`Review→2`，`Learn/Relearn` 则看 `due` 是否像 Unix epoch 时间戳（`is_unix_epoch_timestamp`）决定 `queue=Learn(1)` 还是 `DayLearn(3)`（`rslib/src/scheduler/filtered/card.rs:11-25`）。

**`ivl` 正负约定（区分 `cards.ivl` 与 `revlog.ivl`）**
- `cards.ivl` 写入的是无符号整数 `card.interval`（u32，`card/mod.rs:90`、`storage/card/mod.rs:151`），复习卡为正天数（`review.rs:19`）；它不是负数秒。
- **负数秒编码在 `revlog.ivl` / `lastIvl`**：`rslib/src/revlog/mod.rs:44-49` 注释明确 `"Positive values are in days, negative values in seconds."`；转换函数 `rslib/src/scheduler/states/interval_kind.rs:32-36`：`InDays(days) => days as i32`，`InSecs(secs) => -secs`。单测例 `revlog/mod.rs:190`：`(-600, 600)` 注释 `learning step: 10 minutes`。

## 3. `revlog` 表与调度导出是否写 revlog

- 列定义：`rslib/src/storage/schema11.sql:51-61`（`id, cid, usn, ease, ivl, lastIvl, factor, time, type`）。
  - `cid` 卡片 id；`usn` 同步 USN；`id` 主键。
  - `ease`（`button_chosen`）：1–4 对应四档评分；注释指出 `0` 表示手动改期、V1 调度下学习卡的 easy 曾记为 3（`revlog/mod.rs:39-43`）。
  - `ivl` / `lastIvl`：正数=天、负数=秒（见上节）。
  - `factor`：作答后的难度系数千分比，如 `2500` = 250%（`revlog/mod.rs:50-54`、`rslib/src/scheduler/answering/revlog.rs:50`）；FSRS 开启时改存归一化难度 100–1100（同处注释）。
  - `time`：答题耗时毫秒（`revlog/mod.rs:55-57`）。
  - `type`：`RevlogReviewKind`（`revlog/mod.rs:62-76`）：
    ```rust
    Learning = 0, Review = 1, Relearning = 2, Filtered = 3, // 3 旧称 Cram/Early
    Manual = 4, Rescheduled = 5,
    ```
    其中 `type=3` 是提前复习或过滤牌组关闭重排程的作答；`type=3 且 factor=0` 才是 cramming，`type=4 且 factor=0` 是重置为新卡（`revlog/mod.rs:95-115`）。
- **导出/导入是否带 revlog**：由 `with_scheduling` 决定（`rslib/src/import_export/gather.rs:53-60`）：
  - `with_scheduling=true`：收集 `revlog`（`self.revlog = guard.col.gather_revlog()?`），卡片状态保留。
  - `with_scheduling=false`：不收集 revlog（`ExchangeData.revlog` 保持空 vec），并把所有卡重置为新卡。
  - 导入端也会按**导入时**的 `options.with_scheduling` 在临时源库上重新执行 `gather_data`（`rslib/src/import_export/package/apkg/import/mod.rs:83-91, 134-145`）。所以即使包里带调度，导入时不勾选调度同样不会导入 revlog；反过来包里本就没调度（导出时未勾选），导入时勾选也补不回来。导入 revlog 时只为本次新插入的卡写入（`cards.rs:110-118`）。

## 4. `notes.csum`、`sfld`、字段分隔符、`guid`

- **字段分隔符**：`\x1f`（0x1F）。`rslib/src/storage/note/mod.rs:18-24`：`fields.split('\x1f')` 与 `fields.join("\x1f")`。
- **`csum` 精确算法**：对**第 1 个字段**经 `strip_html_preserving_media_filenames()`（去 HTML、保留媒体文件名）后的文本做 **SHA-1**，取摘要**前 4 字节按大端序转 `u32`**（`rslib/src/notes/mod.rs:207-208, 319-326`）。等价于 SHA-1 hex 前 8 位转无符号十进制整数，不是截断前 N 字符后的哈希，也不是只做 strip HTML 的全部字段拼接。
- **`sfld`**：排序字段去 HTML 纯文本（`notes/mod.rs:209-219`）：当牌型 `sort_field_idx == 0`（默认）时是第 1 字段去 HTML 文本；若 `sortf` 非 0，则取 `sort_field_idx` 指向的那个字段去 HTML（`:211-217`），并非永远等于首字段。字段在写入前默认会做 NFC 规范化（`:203-205`）。
- **`guid`**：新笔记创建时生成 `base91_u64()`（`notes/mod.rs:143-147`）；实现为随机 `u64` 转 Anki 自定义 base91（`notes/mod.rs:328-338`）：`anki_base91(rand::random())`，字符表为 `a-zA-Z0-9` 加 `!#$%&()*+,-./:;<=>?@[]^_\`{|}~`（不含引号、撇号、反斜杠）。

## 5. AnkiDroid 2.18.4 导入 `.apkg` 的 `withScheduling` 默认值、导入范围与 learning `due` 归一化原因

**导入链路与默认值 = false 的确切位置**
- AD18 用 WebView 加载 Anki 的 Svelte 导入页：AD18 `AnkiDroid/src/main/java/com/ichi2/anki/pages/AnkiPackageImporterFragment.kt:29-33, 61-65`（`pageName = "import-anki-package"`，注入 `anki.setupImportAnkiPackagePage(...)`）。后端消息分发在 AD18 `pages/PostRequestHandler.kt:61, 63`（`importAnkiPackage` 与 `getImportAnkiPackagePresets`），经 `BackendImporting.kt:30-36` 调 `importAnkiPackageRaw` 进入 Rust。**Kotlin 层没有自己的 `withScheduling` 默认值逻辑**（`withScheduling` 字符串在 AD18 Kotlin 源码中只出现在导出相关代码）。
- 页面初始 options 来自后端预设：Anki `ts/routes/import-anki-package/index.ts:29-43`（`options = await getImportAnkiPackagePresets({})` 传给页面）；勾选开关 `ImportAnkiPackagePage.svelte:28-30, 84`：`<SwitchRow bind:value={options.withScheduling} defaultValue={false}>`（对应文案为“同时导入学习进度”，见 `:28-30`）。
- Rust 预设值：`rslib/src/import_export/service.rs:19-29` 返回 `with_scheduling: self.get_config_bool(BoolKey::WithScheduling)`。
- 该配置项默认 false：`rslib/src/config/bool.rs:9, 38`（`#[strum(serialize_all = "camelCase")]`，配置键名即 `"withScheduling"`），`:59-74` 的 `match` 中它**不在**默认 true 列表里，落到默认 false 分支。单测 `service.rs:196-203` 明确断言新集合 `!presets.with_scheduling`。
- 只有用户勾选过一次并执行导入后，才会在 `rslib/src/import_export/package/apkg/import/mod.rs:64-66` 把 `withScheduling` 写回集合 config，使下次预设变 true。另外 proto `with_scheduling` 本身是 proto3 `bool`（`proto/anki/import_export.proto:53-59` 第 4 字段），缺省即 false；请求无 options 时 `unwrap_or_default()`（`service.rs:15`）也是 false。

**用户不勾选（`with_scheduling=false`）时实际导入什么**
- 调用链：导入时在临时源库执行 `gather_data(..., options.with_scheduling, options.with_deck_configs)`（`import/mod.rs:83-91, 144`），再插入 notes/cards。
- **notes 正常导入**（新建笔记；已存在笔记仅在内容较新且满足更新条件时更新，见 `rslib/src/import_export/package/apkg/import/notes.rs:416-423`）。牌组也会导入（过滤牌组会被转为普通牌组，`gather.rs:67`）。
- **cards 只导入“笔记被导入且 `(note_id, ord)` 不存在于目标库”的新卡**，已存在的卡不更新（`rslib/src/import_export/package/apkg/import/cards.rs:100-108, 130-133`）。
- 所有被采集的卡执行 `schedule_as_new` 重置（`gather.rs:170-182` → `scheduler/new.rs:42-63`）：
  ```rust
  self.due = last_position.unwrap_or(position) as i32; // restore_position=true，恢复新卡序号
  self.ctype = CardType::New; self.queue = CardQueue::New;
  self.interval = 0; self.ease_factor = 0;
  if reset_counts { self.reps = 0; self.lapses = 0; }
  self.memory_state = None; // flags 也被清零（gather.rs:179）
  ```
  即 `type=0, queue=0, due=新卡顺序号, ivl=0, factor=0, reps=0, lapses=0, left=0, flags=0`；`reset_cards_and_notes` 同时移除系统标签（`gather.rs:93-95`）。
- **revlog 完全不导入**（采集结果为空）；牌组配置 `dconf` 仅在 `withDeckConfigs=true` 时导入（`gather.rs:62-66`，默认也是 false）。

**真机看到「learning 的 due 被归一化」的原因**
1. **主因在默认 `withScheduling=false` 路径**：在打包导入数据前的 `gather` 阶段（`gather.rs:53-60, 170-182`），学习卡被 `schedule_as_new` 直接重置为 `type=0, queue=0, due=新卡 position`（`scheduler/new.rs:50-54`），从“epoch 秒到期时间的学习卡”变成了“due 为整数序号的全新卡”，revlog 同时被丢弃。这不是单独的 `due` 四舍五入或时区换算，而是整卡调度状态被重置。
2. **若勾选 `withScheduling=true`**：源码在导入插入时**不会**把 `queue=1` 学习卡的 `due` 重算为当前时间或新步长——`add_card` 只做 id/deck/模板重映射与相对天数平移（`import/cards.rs:135-147, 180-192`），而平移函数 `shift_collection_relative_dates` 只动 `queue Review/DayLearn` 或 `ctype Review` 的 `due`/`odue`，明确跳过 `queue=1` 的秒时间戳。
3. 唯一与 learning 队列/`due` 形态重判相关的代码是取消 bury/suspend 时的 `restore_queue_from_type`（`scheduler/filtered/card.rs:11-25`）：按 `due` 是否满足 `is_unix_epoch_timestamp` 决定放回 `queue=1` 还是 `queue=3`。源码中**未找到**其它在导入阶段把 learning `due` 归一化为“当前时间+学习步长”的代码。
