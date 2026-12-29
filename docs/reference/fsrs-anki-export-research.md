# 参考调研：Anki .apkg 导出与 FSRS 调度升级（2026-12-27）

> 状态：调研结论 + 探针证据，**未立项、未进主路径**。所有「真机导入」「SRS 迁移效果」均为待验证项，按证据分层规则不外推。
> 探针代码与产物在 `work/apkg-probe/`（不进运行时产物，是否入库另议）。

## 1. 背景问题

现有 Anki 导出只有 CSV（Front/Back/Tags 三列无表头），丢失挖空结构、调度进度、组关系。调研目标：评估 apkg（Anki 专有包格式）导出与 FSRS 调度升级的可行性。

## 2. .apkg 格式事实（已核实）

- `.apkg` = ZIP 包，内含 SQLite collection + 数字命名 media 文件 + media 映射表。
- **三代布局**（`meta` protobuf 的 `PackageMetadata.Version` 区分）：
  - LEGACY_1：`collection.anki2`，未压缩 SQLite（col.ver=11，models/decks 为 JSON）
  - LEGACY_2：`collection.anki21`，未压缩（Anki 2.1.50+，导出时勾 "Support older Anki versions" 产生）
  - LATEST：`collection.anki21b`，zstd 压缩 SQLite（schema 18，notetypes/decks 拆表 + protobuf blob）+ `meta` protobuf + protobuf `MediaEntries`（zstd）+ 各媒体文件 zstd
- **占位假库**：新版导出会写入一个只含一张 "This file requires a newer version of Anki." 卡片的 `collection.anki2`，防老客户端误读。实现在 `ankitects/anki` `pylib/anki/exporting.py` `_addDummyCollection()`。
- **字段分隔**：`notes.flds` 用 `0x1f`（ASCII Unit Separator）分隔各字段，非逗号。
- **核心表**：`col`（全局配置 + models/decks/dconf/conf JSON）、`notes`、`cards`（调度字段）、`revlog`（复习历史）、`graves`。
- **格式无官方规范文档**，但 `ankitects/anki`（GPLv3）`rslib/src/import_export/package/` 是官方参考实现；legacy1 已被 genanki 等工具沿用多年，全版本 Anki/AnkiDroid 可导入。
- 注意：不要 vendor Anki/genanki 源码进本项目（GPL/MIT 边界）；按格式自写生成器不受影响。

## 3. 探针结论（work/apkg-probe/）

- `gen.mjs`：Node + sql.js（SQLite→WASM）+ JSZip 生成 legacy1 apkg，**已自检通过**：`probe.apkg`（2.7KB）含 1 Basic QA + 1 Cloze（`{{c1::}}/{{c2::}}` 双槽位拆 2 卡），2 notes / 3 cards。
- 与 `web/` 运行时同构（纯 JS/WASM，浏览器可跑），**不需要 Python、不需要后端**——符合「纯静态前端 + 无自建后端」边界。
- 踩坑记录：`sqlite_stat1/stat4` 是 SQLite 内部统计表，DDL 不能手建，须过滤。
- 待办：把 review 态卡片（type=2/queue=2 + ivl/factor/due/reps/lapses + revlog 行）加进探针，验证调度字段被 Anki 正确解释。

## 4. 调度字段映射（字段级可无损，语义待验证）

| deepchat `srs.ts` | Anki `cards` 列 | 备注 |
|---|---|---|
| status | type + queue | new→0/0，learning→1/1，review→2/2，suspended→-1 |
| due | due | review 卡 epoch ms；new 卡是队列位置序号（语义不同） |
| interval | ivl | 天数，两边同单位 |
| ease | factor | Anki 存 ease×1000 |
| reps / lapses | reps / lapses | 直译 |
| history | revlog 表 | 每条评分可写一行 |

- 「写入无损、解释有损」：目标牌组若用 FSRS，Anki 会按 FSRS 重解释；SM-2 的 ease/interval 不是 FSRS 的 stability/difficulty，预期为「间隔近似迁移」而非严格等价，**待真机验证**。
- 我们的自有层（组间隔中位数同步、96h 封口、模式 A 整组状态机、日上限 20、挖空解析、分型）在 Anki 无对应物，导出时最多降级为标签，不应承诺迁移。

## 5. FSRS 生态事实（已核实，修正外部报告错误）

- FSRS = Free Spaced Repetition Scheduler，Jarrett Ye（`open-spaced-repetition` 组织）开发，论文公开。
- **参数数量修正**：外部报告称「9 个参数 w[0]~w[8]」有误——现行 **FSRS-4.5/5 为 17 权重（w[0]~w[16]）**，FSRS-6 为 21。接入前须钉死版本。
- 实现矩阵：`fsrs-rs`（Rust，Anki 内核用）、`ts-fsrs`（TypeScript，**本项目应选此**）、`py-fsrs`、`fsrs.js`、`fsrs-optimizer`（个性化参数训练）。许可证宽松（MIT 系），白皮书级文档在 `free-spaced-repetition-scheduler` 仓库。
- Anki 23.10+ 原生内置 FSRS，支持本地复习历史训练个性化参数。
- 「跟 Anki 行为完全一致」不成立：参数默认值一致 ≠ 行为一致，Anki 外层还有学习步长/封顶规则。

## 6. 与本项目的接口分析（未决）

`srs.ts` 实为两层：单卡调度核（`schedule()`，SM-2 变体）+ 自有层（组同步/封口/整组状态机/日上限/挖空/分型）。FSRS 只替换前者，后者必须保留。

- 存量卡迁移：SM-2 字段 → FSRS stability/difficulty 无直接映射，需产品口径（近似映射 or 重置为 new）。
- `learningSrs.test.ts` 等 SM-2 口径用例需按 FSRS 语义重写。
- 复习流属 P0，换调度核后需重走真机验收。
- 收益评估：自用单人场景下个性化训练数据不足，默认权重即可；主要收益是与 Anki 生态同构 + 算法先进性，非即时体验提升。

## 7. 待决策清单（进 ADR 前不动代码）

1. apkg 导出是否立项（legacy1 已验证可行；推荐先于 legacy2/latest，成本最低）。
2. 导出格式契约：在现有 CSV 旁新增 apkg，还是替换（CSV 已有真机验证，建议并存一个版本周期）。
3. SRS 调度核是否升级 FSRS（ts-fsrs）：立项做 / PoC 对比 / 维持 SM-2 / 仅调研。
4. 存量卡迁移口径（若做 FSRS）。
5. `probe.apkg` 真机导入验证（AnkiDroid），含 review 态卡片的调度解释验证。

## 8. 证据边界

- 已验证：格式结构、生成器可行性（Node/sql.js/JSZip）、schema 字段。
- 未验证：AnkiDroid 实际导入、调度字段语义解释、FSRS 迁移保真度、media 非空场景、legacy2/latest 格式细节。
- 参考来源：ankitects/anki 源码（exporting.py、import_export.proto）、docolin ankipack 格式文档、eggrain anki-schema 笔记、DeepWiki anki-apkg-parser、open-spaced-repetition 组织仓库。
