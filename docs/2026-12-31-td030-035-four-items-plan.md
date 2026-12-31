# TD-030/031、TD-035、TD-034、TD-032 四项治理方案（调研与执行台账）

> 状态：**第 1、2 项已实施（本地单测/type 闭环，真机验证待验证）；第 3 项待审（不改代码）；第 4 项方案已定稿待审核（调研完成，本次不改代码）。**
> 当前执行范围拍板记录：Owner 指令「先把当前成果固化。然后把1、2项执行收尾吧」，经选项确认 `1、2 项` = 第 1 项（TD-030+TD-031）与第 2 项（TD-035）的代码修复与单测。第 3、4 项不在本次代码施工范围内。
> 日期：2026-12-31
> 代码基线：`main` = `b7f8744`（产品代码与 `4800fdd` 相同，仅多文档整理提交）。
> Owner 指令沿革：
> 1. 2026-12-31 12:17 Owner 在上一助手消息列出的编号清单（1. TD-030/TD-031，2. TD-035，3. TD-034，4. TD-032，另列 5. U6）中拍板「**1-4 都要做。具体实施、技术相关我不知道怎么拍板。但是 anki 是开源的，所以相关问题你可以调研一下 github 项目相关。先出方案**」。**范围锁定为下述四项，U6 不在本次范围内。**
> 2. 2026-12-31 12:56 Owner 要求及时把断言和计划固化到磁盘，避免上下文循环。
> 决策呈现原则：Owner 不负责拍技术参数。所有技术/语义参数均由本方案给出**唯一明确推荐值 + 依据（优先引用 Anki 官方开源仓库 `ankitects/anki` 与 `AnkiDroid/Anki-Android` 源码事实）**，Owner 只需整体批准或指出异议。
> 全程硬约束：不碰真机 ADB（TD-035 诊断只读本地留存文件）；不 commit / push；禁止 `git add .` / `-A`；证据分层标注（代码核对 / 本地单测 / 无头 / 真实模型 / APK 构建 / 真机验证不混写）。

## 0. 固化范围与已完成核对的断言（防上下文漂移锚点）

### 四项范围定义
| 编号 | 对应债务 | 一句话目标 | 已确认的真实证据基线 |
|---|---|---|---|
| 第 1 项 | TD-030 + TD-031 | 修复复习调度两个已实锤逻辑 Bug | TD-030：`activeCards` 未排除 `candidate`，模式 A + 半自动下未确认候选混入组状态判定致 `failed`（`docs/tech-debt.md` TD-030；`docs/review/learning-cards-local-probes.md`）。TD-031：默认独立卡 `gInterval=null` 时新卡评 `easy` 得 `round(0 × ease × 1.3) = 0` 间隔（同来源）。真机 A-11 只验了 `good`/`again`（认识→interval 1d；忘记→learning、interval 10m、ease 2.5→2.3）。 |
| 第 2 项 | TD-035 | 治理 SVG 默认审查循环 0/3 放行问题 | 默认 `svgReviewLoopEnabled=true, svgMaxLoopRounds=3` 下真机 3 次 fresh 全以 `review_rejected_exhausted` /「多次审查未通过」终态 failed（fail-closed 正常、底部入口恢复）。关闭循环走仅安全过滤 24.3s 一次成功且 XSS 净化通过（A-04a/b，验收报告 §4.2）。沙箱 R2 首轮通过率亦仅 1/3。真机 probe 用户级开关当前被测试关掉（非代码默认值改动）。 |
| 第 3 项 | TD-034 | 打通手机端 `.apkg` 导出落盘（含 `.zip` 联动决策） | 双因阻塞（TD-034 / 验收报告 §4.1）：① 华为 WebView 12.1.2.326（Chrome/92）在 `file:///android_asset/` 下 `fetch(wasmUrl)` 抛 `TypeError: Failed to fetch`，sql.js 主路径与回退都只走 `fetch` → `initSqlJs` 必失败、按钮恒 disabled；包内 wasm 完好（688,280 B），真机实测 **XHR 200 且 `WebAssembly.validate=true`**。② 安卓壳无 `DownloadListener`、无二进制 `saveBinaryFile` 桥。旁证：A-13 中 JSON / Markdown / CSV **已成功落盘 Downloads 并弹原生 Toast「导出已保存」**（说明项目里已存在可用的文本类落盘通道，待查代码确认桥接口）。O2（PC 预生成 `.apkg` 导入）通过 ≠ 手机导出通过；A-16 暴露 AnkiDroid 导入细节（learning `due` 被归一化、`withScheduling` 默认 false 等，待对照官方源码核查我方导出字段单位）。 |
| 第 4 项 | TD-032 | 治理导出 `backText` 裸 `<>&` 同时保留合法媒体/格式标签 | C5 分级转义只转义 `front`（`stripHtml` + `escapeAnkiField`），`backText` 保留 HTML 混合串不转义（TD-032）。真机 A-17：带空格样本 `a < b & c > d` 预览字面正常但卡片浏览器列表摘要吞成 `a  d`；`<img src="media_0.svg">` 在背面正常渲染 SVG（不能一刀切全量转义）；无空格 `<tag>` 仍会被当 HTML 解析（`td032Closed=false`）。 |

### 与四项相邻但不混入本次施工的事项
- `.zip` 历史归档落盘与 TD-022（ZIP v4 学习进度往返）：仅当第 3 项桥接设计同批覆盖 `.zip` 落盘时处理「落盘」这一前置；TD-022 的「修改进度→导入合并」真机验证本身仍留真机回归专场，不在本方案中伪称闭环。
- TD-004a（后台冻结续流）、TD-021、TD-025、TD-026、TD-033、TD-020、U6、U4/U5/U7/U8：本次不动，仅在最终验收清单里提示后续真机回归专场可顺带验的项（如复习四键 hard/easy）。

## 1. 调研计划（逐项完成后在本文件回填结论，并更新状态行）
1. [x] 第 1 项：核对 `activeCards` / 组评分状态机 / `schedule()` 与 `gInterval` 代码及本地探针；调研 `ankitects/anki` SM-2 调度器新卡 easy 间隔与学习步长参数（详见 `work/research/local-item1.md`、`official-sm2-facts.md`）。
2. [x] 第 2 项：核对 SVG 生成提示词、审查提示词、放行判定/阈值、轮次与超时实现；只读检索本地留存的审查意见与失败草稿（详见 `work/research/local-item2.md`）。
3. [x] 第 3 项：核对 `initSqlJs` 适配层、`.apkg` SQLite 写入与现有 JSON/CSV/zip 落盘代码、`MainActivity` 桥；对照官方导入源码核对字段单位/时间基准（详见 `work/research/local-item3.md`、`official-apkg-import-facts.md`）。
4. [x] 第 4 项：官方源码片段与本地 `backText` 生成来源 / 标签形态已核对完毕，字段级白名单转义方案已定稿（详见 §2.4），待 Owner 审核后另立施工。

## 2. 分项方案（唯一推荐参数口径；技术参数均给出确定值）

### 2.1 第 1 项：TD-030（candidate 混入组判定）+ TD-031（新卡 easy 零间隔）
> 实施状态：**已落地**（`groupMachine.ts`、`srs.ts` 及 3 个测试文件已改；本地单测/type 门禁通过，真机四键与组复习复核「待验证」，未 commit）。
**根因与证据（代码核对）**
- TD-030：半自动候选成卡即挂组并写进 `group.cardIds`（`cardService.ts:409-451`），但 UI 评分只覆盖到期队列卡（候选不进队列）；`groupMachine.ts:29-38` `activeCards` 只排除软删/孤儿/暂停，未排除 `candidate` → 候选被 `evaluateRound` 按未答计入 `failedIds` → 整组 `failed`；二次伤害是 `applyRoundResult` 对候选落调度（改成 learning/review），候选从 `listCandidates` 凭空消失，违反「candidate 状态不下发调度值」契约。
- TD-031：`cardService.ts:721` 单卡评分恒传 `gInterval=null`，新卡初始 `interval=0`，`srs.ts:263-264` EASY 分支落到 `round(0 × 2.5 × 1.3) = 0` → `status='review'` 且 `due=now`，立即复到期。
- 官方 SM-2 事实（`ankitects/anki` `fd8bcb46`）：新卡 Easy 固定毕业间隔 `graduating_interval_easy=4` 天（Good 毕业 1 天）。

**唯一推荐修复规则（纯函数层，Node 单测闭环）**
1. `activeCards` 过滤条件追加 `c.status !== 'candidate'`，同步更新注释；`evaluateRound`/`applyRoundResult`/`groupActiveCount` 自动收敛，候选落入 `excludedIds` 且逐字段原样保留。确认候选（`status→new`）、丢弃软删→恢复（仍回 candidate）流程不动。
2. 附带同域修复：`applyRoundResult` 默认组主间隔改为按 `active` 卡计算（`gInterval` 未传时取 `groupInterval(active)`），避免软删 review 卡污染中位数。
3. 全候选组（active 为空）保留与软删/孤儿一致的 `passed`（vacuous pass）语义并加测试锁定。
4. TD-031 `srs.ts` 调度规则（时间单位毫秒，不引入 `gEasyInterval` 配置项）：
   - 新增 `EASY_GRADUATE_INTERVAL = 4 * DAY`；EASY 分支：`reps<=1 && gInterval` 维持 `round(gInterval*0.5)`；`reps<=1 && !gInterval` 取 `4*DAY`；`reps>1` 取 `Math.max(DAY, round(interval*ease*1.3))`。
   - GOOD 分支 `reps>1` 补下限 `Math.max(DAY, round(interval*ease))`（同时消除 learning 10m 评 good 只得 25m 间隔与 0 间隔回归）。
   - HARD 分支 `reps<=1` 补 `status = review`（新卡 hard 以 1d 毕业；间隔已有 DAY 下限）；`reps>1` 不变。
   - AGAIN 分支（10m、ease−0.2、lapses+1、learning）与 easy `ease+0.15` 维持本项目已验口径不动（ease 与官方保持 2.5 的差异登记为既有简化）。
5. 单测：覆盖 T1–T11（activeCards 排除候选、缺评分/误传评分不拖垮整组、passed/failed 轮候选零写入、全候选组语义、软删/恢复/确认三态、默认组间隔排除软删、服务层混组集成与候选丢弃恢复）与 S1–S15（新卡 easy 4d、有组 20d→15d、hard 1d+review、good/easy 复习精确值与 1d clamp 等）。UI 组计数（`CardsPanel.tsx` `cardIds.length`）属展示偏差且组件层无 jsdom（TD-001），本次不改。

### 2.2 第 2 项：TD-035（SVG 默认审查循环 0/3 放行治理）
> 实施状态：**已落地**（本地单测/type/lint 门禁通过；APK 构建与真机 5 样本放行率、`failInfo` 落盘验收「待验证」，未 commit）。
> 已落地参数：上下文摘录 `CONTEXT_EXCERPT_MAX=1000`、审查上下文预算 `REVIEW_CONTEXT_MAX_CHARS=4_200`、提示词总预算 `PROMPT_MAX_CHARS=26_000`、修订草稿上限 `SVG_DRAFT_MAX_CHARS=20_000`、机器草稿打回阈值 `>20_000` 字、推荐 viewBox 宽 `720`（允许 600–760）+ 显式 `font-size≥24`、机器池 `SVG_MACHINE_POOL_MAX=3`（固定常量不加设置项）、新失败原因 `machine_rejected_exhausted`、`failInfo` ≤4KB 落盘（不含草稿 `svg`）。XSS 两层防线零改动；`'revising'` 按最小 diff 保留在 `SvgJobStatus`（`svgEntryRule.test.ts` 覆盖该值）。
**根因（代码核对 + 本地真机/沙箱留存核对）**
1. 上下文信息不对称：生成侧 `question`/`answer` 各截 200 字，审查侧 `contextText` 截 1000 字（UI 传 answer 500 字）；长回复下审查者比生成者多看到核心步骤，生成者按 200 字重画无法补齐。
2. 字号误杀：布局探测 `font-size` 兜底链为 `attr → getComputedStyle → 16`，缺 attr 时继承 body `14px`，viewBox≈670 时等效 `14×330/670≈6.9px < 10px` 必报；契约写 `font-size≥22` 与 viewBox 760 右端（需 ≥23.1px）不自洽。
3. 池被白耗与提示词截断：解析失败、机器审查失败、布局探测失败、AI 审查打回四类共用 3 格修订池；生成输出零围栏剥离（审查侧有），带 ```svg 围栏直接判「非完整闭合」；修订提示词 `PROMPT_MAX_CHARS=14_000` 且草稿在前，>13k 草稿会把尾部 issues/fixHints 与修订指令切掉；20k–256k 字稿送审只给前 20k（半张图）。
4. 失败不可归因：`persistFailed` 只落 `{status:'failed', generatedAt}`，draftIssues 仅存内存，真机 3 次失败意见已不可调阅。
5. 非根因项：超时（真机 30–42s 远低于 180s/120s/900s）；XSS 安全防线（A-04b 仅安全过滤 24.3s 成功且 XSS 净化通过，证明两层防线与放行率正交）。另 `status='revising'` 为死状态值（UI 修订中由 `generating && genAttempt>1` 映射）。

**唯一推荐治理规则（XSS 两层防线 `securitySvgGuard` + DOMPurify 白名单零改动）**
1. 上下文对称：生成与审查统一使用同一份结构化摘录 `question≤1000` + `answer≤1000`（`CONTEXT_EXCERPT_MAX=1000`）；UI 两处 `slice(0,500)` 改 `slice(0,1000)`。
2. 提示词意见优先与容错：修订轮 user 段顺序为「上下文 → issues/fixHints → 修订指令 → rejectedDraft（放最后）」，`PROMPT_MAX_CHARS=26_000`，截断只切草稿尾部；`parseSvgIllustration` 前仅做最外层 ``` 围栏透明剥离（其余前后缀不修补）。
3. 超大稿前置拦截：机器硬审查新增 `svg.length > 20_000` 打回（`SVG_MAX_CHARS=256_000` 仍作硬底线）；机器审查新增「存在无显式 `font-size` 属性的 `<text>`」检查并列出对应文本；生成契约改推荐 viewBox 宽 `720`（允许 600–760）+ 所有 `<text>` 显式 `font-size≥24`。
4. 字号探测兜底：抽纯函数，attr 缺失按确定性 `16` 计（去掉 `getComputedStyle` 继承），探测 issue 文案给出可执行指令；等效字号 10px 阈值与 330 宽度常数不变。
5. 失败池分账：修订池（`svgMaxLoopRounds`，默认 3）只扣 AI 审查打回；解析/机器/布局失败扣新增独立机器修正池（默认 3）；机器池耗尽报新原因码 `machine_rejected_exhausted`（UI 文案「多次未通过格式/布局检查」），AI 池耗尽仍报 `review_rejected_exhausted`。解析失败修订注入附输出首尾各 40 字片段定位。
6. 失败诊断落盘 `failInfo`：失败态新增可选 `failInfo`（`reason/stage('parse'|'markup'|'probe'|'ai')/genAttempt/reviewPoolLeft/machinePoolLeft/issues(≤8条×≤300字)/fixHints(≤2000字)/score?/at`），序列化总上限 4KB（超限先丢 fixHints 再截 issues）；**草稿 SVG 仍绝不落库**；`hadPriorDone=true` 不覆盖旧图。清理死状态 `'revising'`（类型移除或对齐，以最小 diff 为准）。
7. 验收分层：沙箱闭环 = §4.5 的 9 组纯函数/假端口单测 + 既有全部 SVG/XSS 单测 100% 通过 + `pnpm type`；真机验收（标「待验证」）= 固定 5 样本默认开循环首轮放行 ≥3/5、3 轮总放行 ≥4/5、失败可归因 5/5（读落盘 `failInfo`）、XSS 全拦、失败后底部入口恢复、WebView `getBBox` 一致性抽查。

### 2.3 第 3 项：TD-034（手机 `.apkg` 导出落盘）——调研已定稿，**本次不改代码，待 Owner 审核**
详细依据与改动清单见 `work/research/local-item3.md` 与 `official-apkg-import-facts.md`。核心结论：
- wasm 加载：`sqlJsAdapter.ts` 用异步 XHR `arraybuffer` 优先（兼容 `status===0 && response.byteLength>0`）、fetch 兜底读取 wasm 字节，传 `initSqlJs({ wasmBinary, locateFile })`（sql.js 源码 `Sa` 在 `wasmBinary` 非空时完全跳过 fetch）；不引 sql-asm。
- 二进制落盘桥：新增极薄桥 `@JavascriptInterface boolean saveBinaryFile(String fileName, String mimeType, String base64)`（参数顺序与 `saveTextFile` 一致），MediaStore `IS_PENDING` 写盘与 Toast 复用 `saveTextDownload`；Web 侧抽纯函数 `saveBinaryOrDownload`（文件名正则、`.apkg`↔`application/octet-stream` 与 `.zip`↔`application/zip` 配对、50MB 上限、0x8000 分块 base64、无桥回退 `<a download>`），`.apkg` 与历史 `.zip` **同批放开落盘**（TD-022 导入合并验证本身不在本项闭环范围）。
- 同批须修的 `.apkg` 字段 Bug（对照官方源码实锤）：
  - learning（含 suspended-learning）`due` 改为 Unix **秒** `Math.floor(card.due/1000)`（当前写毫秒超出官方 `row.get` 的 i32 范围被静默归 0，即 A-16 `1798653712338→0` 的根因）。
  - `revlog.ivl` / `lastIvl` 亚日间隔写**负秒**（`intervalMs>=DAY ? max(1,round(ms/DAY)) : -max(0,round(ms/1000))`，10m→`-600`）；`revlog.id` 用复习时刻 `entry.at`（epoch ms）并用 Set 冲突 `+1ms` 避让。
  - `col.crt` 对齐导出日本地 0 点（`setHours(0,0,0,0)`），`conf.localOffset` 用 `-getTimezoneOffset()`；A-16 `due 0→1337` 已核实是官方 `collection_delta`（源 days_elapsed 0 − 目标 1337）正常平移而非 bug。新卡 `factor=0` 对齐官方；Legacy1 包结构、`flds` `\x1f` 不改。
- 原生落盘与真机导入保留率标「待真机验证」（真机验证 `withScheduling=true` 才保留调度与 revlog）。

### 2.4 第 4 项：TD-032（导出 `backText` 裸 `<>&` 治理）——**方案已定稿，待 Owner 审核，本次不改代码**

#### 2.4.1 现状结构梳理（本地代码核对，文件:行号）

- **backText 来源**：`extractSnapshot`（`web/src/learning/services/cardService.ts:161-198`）把回复 `text` 块的**原始 Markdown 源码**（`raw.md ?? raw.text`）按 `\n\n` 拼接为 `backText`；`view`（含 SVG）/`thinking` 块不进文本，只进 `backBlocks`。AI 成卡路径的 `draftBack` 同样是纯文本（`cardAiComposer.ts` 契约 `backText` 字段，`web/src/learning/services/cardAiComposer.ts:13,63-84`）。即 **backText 是 Markdown 原文，不是渲染后 HTML**；其中可能出现模型/用户写入的裸 `<>&`、行内 HTML（如 `<b>`）、Markdown 图片 `![alt](url)`（后者在 Anki 里本就按字面显示，属既有口径，本方案不处理）。
- **导出映射**：`mapCardsToApkg`（`web/src/learning/services/apkg/apkgMapping.ts:196-265`）中 front 经 `escapeAnkiField(stripHtml(front))` 分级转义（`:210`），cloze 槽位 answer 同样转义（`:219-223`），但 `fields[1]`（Basic 的 Back、Cloze 的 Back Extra）三处均直接写 `card.backText` 原文（`:228, :240, :254`），注释明示「backText 本轮不转义」（`:209`）。`escapeAnkiField` 定义于 `:96-101`。
- **媒体标签注入点**：`prepareApkg`（`apkgExport.ts:38-96`）在映射之后调 `composeFieldsWithAttachments`（`apkgMedia.ts:121-140`），把 `<img src="media_<n>.<ext>">`（`attachmentMarkup`，`apkgMedia.ts:110-115`）以 `\n` 追加到第二个字段尾部；降级项追加纯文本占位（`apkgMedia.ts:103-104`）。媒体文件名形如 `media_0.svg`，扩展名白名单 `png/jpg/webp/gif/svg`（`apkgMedia.ts:44-56`），包内经 legacy1 `media` manifest 数字条目映射（`apkgAssembler.ts:365-376`）。**该 `<img>` 是我方可信生成、形状固定，绝不能被转义。**
- **DOMPurify 净化层位置**：`sanitizeSvgMarkup`/`SVG_PURIFY_CONFIG`（`web/src/learning/services/svgPurifyConfig.ts`）只作用于 **SVG 图解内容**（`SafeSvg.tsx` 渲染与离屏布局探测），**不作用于 backText 字段**。backText 目前没有任何净化层，残留面由「Anki 端 HTML 解析 + 我方不产出恶意标签」共同兜底——这正是 TD-032 登记的边界。
- **既有单测锚点**：`web/test/learningApkgMapping.test.ts:242-254` 断言「backText 逐字节不变」（样本恰为 `<img src="media_1.png">保留媒体标签`）；`:234-240` 锁定 `escapeAnkiField` 语义。

#### 2.4.2 Anki/apkg 对 back 字段的真实解析口径（官方源码 + 文档）

- **字段即 HTML**：Anki 字段以 HTML 存储，模板 `{{Field}}` 默认按 HTML 插入不转义，`{{text:Field}}` 才走 strip（Anki Manual「Field Replacements」；`ankitects/anki` `template.rs`，片段见 `work/research/item4-official-snippets.md` §2 与 `verify-out1.txt`）。
- **剥标签正则不校验标签合法性**：`text.rs` `HTML` 正则含 `(<.*?>)` 非贪婪匹配任意 `<...>`（不要求合法标签名），随后 `decode_entities` 解码——故 `a < b & c > d` 中 `< b & c >` 被整段当标签删掉（卡片浏览器摘要吞字根因），转义为 `&lt;/&gt;/&amp;` 后 strip 不删、decode 还原字面（官方片段 `item4-official-snippets.md` §1，已直接核对源码输出）。
- **媒体引用形态**：字段内媒体用 `<img src="文件名">`（Anki Manual「Media」；StackOverflow/genanki 实践一致）；apkg legacy1 由 `media` manifest 把数字条目名映射到规范化文件名。我方生成形状固定为 `<img src="media_<n>.<ext>">`。
- **必须原样保留的形态**：`<img>` 媒体标签（A-17 真机实证 `<img src="media_0.svg">` 在 AnkiDroid 2.18.4 背面完整渲染 SVG）；合法排版标签若存在亦应保留（但 backText 是 Markdown 原文，模型行内 HTML 属少数派，见威胁面 T3）。
- **必须转义的形态**：游离 `<`/`>`/`&`（无空格 `<tag>` 形态会被当 HTML 解析；带空格样本虽预览幸存但摘要已吞字）；非白名单标签（`<script>`、事件属性等注入面）。

#### 2.4.3 威胁面清单（对照真机 A-17 三个样本形态 + 推演）

| # | 形态 | 真机/代码证据 | 现状后果 | 本方案处理 |
|---|---|---|---|---|
| T1 | 带空格游离符 `a < b & c > d` | 报告 §4.4：预览字面正常、列表摘要吞成 `a  d`（`< b & c >` 被 `(<.*?>)` 剥掉） | 摘要丢字；DB 原字段裸 `<>&` | 文本节点转义 → `a &lt; b &amp; c &gt; d`，strip 不删、decode 还原 |
| T2 | 我方生成 `<img src="media_N.ext">` | 报告 §4.4：背面完整渲染 SVG；`apkgMedia.ts:114` | 不能全量转义 | 白名单放行；且该标签由 `composeFieldsWithAttachments` 在映射**之后**追加，本就不经 sanitize（双保险） |
| T3 | 无空格 `<tag>` 形态 / 行内 HTML（模型输出 `<b>`、`<script>`、`<img onerror=…>` 等） | 报告 §4.4：「无空格 `<tag>` 形态的 HTML 解析面仍在」；backText 为 Markdown 原文可含行内 HTML | 被当 HTML 解析/注入面 | 合法白名单标签放行（属性白名单化）；其余转义为字面文本 |
| T4 | 已有实体 `&amp;`/`&lt;`/`&#39;`/`&nbsp;` | `escapeAnkiField` 全量转义会产生 `&amp;amp;` 二次转义（`apkgMapping.ts:96-101` 注释自证该问题） | 若直接复用 `escapeAnkiField` 会二次编码 | 文本节点 `&` 仅在**不属于合法实体**时转义（见伪代码） |

#### 2.4.4 唯一推荐规则：字段级白名单转义（纯函数，新增 `apkgBackSanitize.ts` 或并入 `apkgMapping.ts`）

**作用点**：`mapCardsToApkg` 内对 `card.backText` 归一化后再写入 `fields[1]`（Basic Back / Cloze Back Extra 两处同规则；`:228/:240/:254` 三处统一走 helper）。在 `composeFieldsWithAttachments` **之前**生效，故我方 `<img>` 追加标记天然豁免。`card.backText` 存储值、幂等指纹（TD-033 派生自 backText）、文本导出（`exportCards.ts`）均不受影响——**只在 apkg 字段出口收口**。

**标签白名单（唯一推荐值）**：
- `img`：仅放行 `src` 一个属性，值必须匹配 `^media_\d+\.(png|jpe?g|webp|gif|svg)$`（与 `apkgMedia.ts:44-56` 扩展名白名单一致）；其余属性一律剥除。匹配失败的 `<img>` 按非白名单标签处理（转义为字面）。
- 无属性排版标签集（打开/闭合均放行、**全部属性剥除**）：`b strong i em u s sub sup br p div span ul ol li blockquote code pre`。选择依据：Anki 字段是 HTML，这些是无注入面的基础排版标签；backText 为 Markdown 原文，行内 HTML 出现率低，白名单外的一律转义不丢信息。
- `a`：**放行**（2026-12-31 Owner 授权代理决策，功能理由：卡背来源链接在 Anki 可点击）；仅放行 `href` 一个属性，值须匹配 `^(https?://|mailto:)`（大小写不敏感，前后空白 trim 后判定）；href 不匹配或缺失时整段按非白名单标签转义，其余属性一律剥除。
- 注释 `<!-- -->`、`<!DOCTYPE>`、`<?…?>`、`<![CDATA[` 一律按文本转义。

**伪代码**：
```
function sanitizeAnkiBackField(text): string
  out = ''
  i = 0
  while i < len(text):
    j = text.indexOf('<', i)
    if j < 0: out += escapeText(text[i:]); break
    out += escapeText(text[i:j])                    // 文本段
    tok = matchTagToken(text, j)                    // 尝试解析 <...>（含 </>、<name attrs>、<name/>）
    if tok == null:                                 // `<` 后非合法标签起始（如 `< b`、`<3`、行尾 `<`）
      out += '&lt;'; i = j + 1; continue
    name = lower(tok.tagName)
    if tok.closing && (name in ATTRLESS_TAGS || name == 'a'):
      out += `</${name}>`; i = tok.end; continue      // 白名单闭合标签原样
    if !tok.closing && name in ATTRLESS_TAGS:        // 排版白名单：剥全部属性
      out += `<${name}${tok.selfClose?'/':''}>`; i = tok.end; continue
    if !tok.closing && name == 'img' && validMediaSrc(tok.attrs.src):
      out += `<img src="${tok.attrs.src}">`; i = tok.end; continue
    if !tok.closing && name == 'a':
      href = tok.attrs.href?.trim()
      if href && /^(https?:\/\/|mailto:)/i.test(href):   // 协议白名单
        out += `<a href="${escapeAttr(href)}">`; i = tok.end; continue
    // 非白名单合法标签：整段按文本转义（保留字面可见性）
    out += escapeText(tok.raw); i = tok.end; continue

function escapeText(s): string                      // 文本节点三件套，实体感知
  return s.replace(/&(?!(?:#\d+|#x[0-9a-fA-F]+|[a-zA-Z][a-zA-Z0-9]+);)/g, '&amp;')
          .replace(/</g, '&lt;').replace(/>/g, '&gt;')
```
- `matchTagToken` 只做**词法级**识别：`<` + 可选 `/` + ASCII 字母标签名 + 属性段（按 `"…"`/`'…'`/无引号值扫描至未加引号 `>`）+ 可选 `/` + `>`；扫描到行尾/非法字符即判 `null`（该 `<` 按文本处理）。纯 TS 实现，无 DOM 依赖，Node `node:test` 可直接单测（符合「可测才进主路径」硬约束）。
- 单次调用幂等：输出中的 `&lt;`/`&amp;` 不再二次编码（escapeText 的实体感知 + 白名单标签原样输出）。
- `>` 单独出现（无配对 `<`）在文本段统一转 `&gt;`，与 `escapeAnkiField` 口径对齐；Anki `decode_entities` 会还原。

#### 2.4.5 对既有单测的影响

- `learningApkgMapping.test.ts:242`「backText 逐字节不变」：样本 `<img src="media_1.png">保留媒体标签` 中 img src 命中白名单、文本无特殊字符 → **断言值仍通过**，但用例名与注释需改为「backText 经白名单转义，白名单 img 与普通文本不变」，并补反例。
- 需新增用例（全部 Node 纯函数闭环）：T1 三形态转义断言；`<script>`/`<img onerror>`/`<a href="javascript:…">`/缺 href 的 `<a>` 转义断言；`<a href="https://…">`/`mailto:` 放行且剥除多余属性断言；`&amp;`/`&lt;`/`&#39;`/`&nbsp;` 保留断言；`< b`、`<3`、行尾 `<` 按文本断言；cloze Back Extra 同规则断言；`composeFieldsWithAttachments` 追加的 `<img>` 不被二次处理断言。
- 其余测试（`learningApkgR5.test.ts`、archive、composer）backText 均为纯文本，无 `<>&`，预期零影响（施工时全量 `pnpm test` 复核）。

#### 2.4.6 验收口径（证据分层）

- **本地可闭环**：新增 sanitize 纯函数单测 + 映射层集成断言；`pnpm test` 全绿、`pnpm type` 退出 0、`pnpm lint` 通过。
- **无头 Chromium 可验**：走既有 apkg 导出无头探针（`work/headless-item1-probe.mjs` 同类链路）解包核验 `notes.flds` 中 Back 字段字节形态（`&lt;`/`&amp;` 就位、`<img src="media_N…">` 原样、media manifest 完好）。
- **真机待验（标「待验证」）**：重出 probe 后复测 A-17 同款样本——`a < b & c > d` 卡片浏览器摘要应显示字面 `a < b & c > d`（不再吞成 `a  d`）；`<img src="media_0.svg">` 背面 SVG 仍完整渲染；注入样本（`<img src=x onerror=…>`、`<script>`）在 AnkiDroid 卡片 WebView 不执行。真机项不自动外推到其他 WebView 组合。

#### 2.4.7 风险与回退

- **行为变化（可接受，需 Owner 知悉）**：backText 中模型写出的合法行内 HTML（白名单外的自定义标签、`javascript:`/`data:` 等危险协议链接）将从「被渲染」变为「字面显示转义文本」；白名单内排版标签属性被剥除；`<a>` 仅保留 `https?://`/`mailto:` 链接。backText 本体是 Markdown 原文、行内 HTML 属少数派，风险低。
- **实体边界**：`&` 实体感知正则覆盖 `&#123;`/`&#x1F;`/`&name;` 三类；冷门实体名（如 `&CounterClockwiseContourIntegral;`）按合法实体保留与否取决于正则字符集——正则用 `[a-zA-Z][a-zA-Z0-9]+` 覆盖 HTML5 命名实体全集（均为字母数字），无遗漏；未知实体 Anki `decode_entities` 解不出时按字面显示，无害。
- **不碰存储与指纹**：sanitize 只在导出映射出口，`card.backText` 原值、TD-033 指纹、JSON/Markdown 导出、卡片面板渲染（`CardMarkdown`）全部不受影响；回退 = 还原 mapping 三处调用点即可，无数据迁移。
- **与 TD-034 的关系**：本项纯前端映射层改动，不依赖 wasm/落盘桥；可独立施工、独立验收。

已固化官方事实（`work/research/item4-official-snippets.md`）：
- Anki `text.rs` `HTML` 正则含 `(<.*?>)` 非贪婪匹配（不要求合法标签名），故 `a < b & c > d` 中 `< b & c >` 被当标签整段删除 → A-17 摘要变 `a  d` 的根因；先转义为 `&lt;`/`&gt;`/`&amp;` 后，`strip_html` 不会删且 `decode_entities` 还原字面。Anki 模板 `{{Field}}` 默认按 HTML 插入不转义；AnkiDroid `HtmlUtils.escape = TextUtils.htmlEncode`。
- 设计硬约束：不能对 `backText` 一刀切全量转义（会破坏 A-17 已验证正常渲染的 `<img src="media_0.svg">` 与合法排版标签）。
- ~~待补调研~~（2026-12-31 已补完）：本地 `backText` 生成来源（`extractSnapshot` Markdown 原文拼接）、`<img>` 注入点（`composeFieldsWithAttachments` 映射后追加）、DOMPurify 仅作用于 SVG 不作用于字段、白名单清单与转义伪代码均已回填 §2.4.1–2.4.7，方案定稿待审核。

## 3. 调研与执行进度日志
- 2026-12-31：确认「1-4」原始编号口径；读取验收报告、tech-debt；写入本骨架文档。
- 2026-12-31（固化节点）：完成第 1、2、3 项本地代码与官方 Anki/sql.js 源码核对，第 4 项完成官方剥标签/HTML 处理片段核对；将四项结论与唯一推荐参数回填 §1、§2。Owner 拍板本次只施工第 1、2 项（改产品代码 + 单测，不 commit）。
- 2026-12-31（第 1、2 项施工完成）：第 1 项 TD-030/TD-031 修复与第 2 项 TD-035 治理均已落地；新增池分账（机器池 3 格 vs AI 审查池）、解析最外层围栏剥离、机器 20k/缺 `font-size` 硬审查、字号确定性 16 兜底、`buildSvgFailInfo` ≤4KB 落盘与 UI/i18n 映射；XSS 两层防线（`securitySvgGuard`、`SVG_PURIFY_CONFIG`）零改动且相关单测 100% 通过。
  - 本机门禁实测：全量单测 `pnpm dlx tsx@4.20.6 --test "test/*.test.ts"` = **467 项，pass 467，fail 0**；`pnpm type`（tsc）退出 0；lint 用 `pnpm dlx oxlint@1.63.0 src test rspack.config.ts` 实测 **0 warnings / 0 errors**（原生 `pnpm lint` 因 `node_modules` 为 Linux 安装缺 Windows shim 与原生 binding 无法直接执行，未改 `package.json` / lockfile）。
  - 未做与待验证：Windows 本机未跑依赖 Linux/JDK17 隔离路径的 APK 构建；真机四键/组复习复核（第 1 项）与真机 5 样本放行率（首轮 ≥3/5、3 轮 ≥4/5）、`failInfo` 落盘归因（第 2 项）均标「**待验证**」。全程未 `git add` / `commit` / `push`，第 3、4 项产品代码零改动。
- 2026-12-31（第 4 项调研收口）：完成 `backText` 本地来源链路核对（`cardService.ts:161-198` Markdown 原文 → `apkgMapping.ts:228/240/254` 三处直写 → `apkgMedia.ts:114` `<img>` 映射后追加）、Anki 字段 HTML/`text.rs` 剥标签/媒体引用官方口径核对，字段级白名单转义方案定稿回填 §2.4，`tech-debt.md` TD-032 行同步标注「方案已定稿待审核」。本次仍零产品代码改动、未 `git add` / `commit` / `push`。
- 2026-12-31（TD-032 拍板收口）：Owner 授权代理按功能后果决策——`<a>` 放行但仅 `href` 且限 `https?://|mailto:`（卡背来源链接可点击）；13 个无属性排版标签全保留（AI 回答排版可读、无注入面）。§2.4.4 白名单与伪代码、§2.4.5 用例清单、§2.4.7 行为变化同步更新，转入施工。
- 2026-12-31（TD-032 施工完成，本地单测闭环）：新增纯函数 `web/src/learning/services/apkg/apkgBackSanitize.ts`（`sanitizeAnkiBackField`，词法级 `<...>` 扫描 + 白名单/实体感知转义，无 DOM）；`apkgMapping.ts` 三处 `fields[1]` 写入前统一过 sanitize（`composeFieldsWithAttachments` 追加 `<img>` 在映射后，不经本函数）；`structure.test.ts` PURE_MODULES 清单登记新模块；`learningApkgMapping.test.ts:242` 用例名/注释更新为白名单口径；新增 `learningApkgBackSanitize.test.ts` 10 项用例覆盖 §2.4.5 清单（T1 三形态、注入面、`a`/`img` 属性白名单、实体感知、非法 `<` 起始、cloze Back Extra、追加 `<img>` 不二次处理）。本机门禁实测：全量单测 `pnpm dlx tsx@4.20.6 --test "test/*.test.ts"` = **494 项，pass 494，fail 0**；`pnpm type`（tsc）退出 0；`pnpm lint`（oxlint）0 warnings / 0 errors。`tech-debt.md` TD-032 行状态更新为「已实施（本地单测闭环；无头解包核验与真机 A-17 复测待验证）」。未做：无头 Chromium 解包核验 `notes.flds` 字节形态、真机 A-17 复测（均标待验证）；全程未 `git add` / `commit` / `push`，`card.backText` 存储值、TD-033 指纹、JSON/Markdown 导出零改动。
- 2026-01-01（真机验收收口）：probe APK 装至华为 LIO-AN00m（Android 10 / WebView 12.1.2.326）CDP 验收——TD-034 PASS（wasm XHR 加载 + .apkg 落盘 90KB + 解包合法）、TD-032 PASS（flds 转义 + AnkiDroid 导入渲染）、TD-030/031 四键 PASS（混组候选未覆盖）、TD-035 机制 PASS（provider_error=0、failInfo 落盘、XSS 拦截；放行率瓶颈=模型质量）、TD-004a 宽松 PASS。证据 `work/device-evidence-2026-01-01/`。
