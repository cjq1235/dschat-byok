# 四项治理方案与执行台账（防上下文循环锚点）

> 更新于 2026-12-31（固化完成节点）。Owner 最新有效指令：**「先把当前成果固化。然后把1、2项执行收尾吧」** = 第 1、2 项代码修复与单测（授权改产品代码，不 commit）。**当前成果已固化进 `docs/2026-12-31-td030-035-four-items-plan.md` §1–§3 与 `docs/README.md`。**
> 硬约束：不 commit / push、禁止 `git add .` 或 `-A`；严禁 ADB / 不碰真机；第 3、4 项**不改产品代码**（第 3 项方案 `local-item3.md` 已定稿待审，第 4 项官方片段在 `item4-official-snippets.md`、本地 `backText` 来源核对留精确待办于方案 §2.4）；证据分层标注（本地单测 / pnpm type / APK 构建 ≠ 真机验证）。
> 执行方式：单 agent 顺序逐个做，不用并行子代理；每完成一个里程碑立即更新本文件。

## 当前执行进度
- [x] **固化当前调研成果**：方案文档 `docs/2026-12-31-td030-035-four-items-plan.md` §1 勾选、§2 第 1–4 项唯一推荐方案全部回填、§3 进度日志更新；`docs/README.md` 索引描述同步更新。
- [x] **固化第 3 项已有核查成果**：已写入 `work/research/local-item3.md`（sql.js `wasmBinary` 跳过 fetch 机制 + XHR arraybuffer 优先推荐；`saveBinaryFile(fileName, mimeType, base64)` 薄桥 + `.zip` 同批放开唯一结论；apkg 字段 Bug：learning due 毫秒→秒否则 `row_to_card` i32 溢出静默归 0 = A-16 `1798653712338→0` 根因；review due `0→1337` 是 `collection_delta` 正常平移非 bug 但 `crt` 建议对齐本地 0 点；revlog `ivl/lastIvl` 亚日须负秒 `-600`、revlog.id 须用 `entry.at` epoch ms）。
- [x] **第 4 项已抓取的官方片段固化**：`work/research/item4-official-snippets.md`（Anki `HTML` 正则 `<.*?>` 非贪婪解释了 `a < b & c > d` → `a  d`；`decode_entities` 在 strip 后还原 `&lt;`；`HtmlUtils.escape = TextUtils.htmlEncode`）。
- [x] **第 1 项代码实施（已完成）**：TD-030 + TD-031 修复 + 单测已落地（`groupMachine.ts`、`srs.ts`、`learningGroupMachine.test.ts`、`learningSrs.test.ts`、`learningCardServiceRework.test.ts`）；目标单测 43 项全过、`pnpm type` 退出 0。
- [x] **第 2 项代码实施（已完成）**：TD-035 SVG 审查循环治理 + 单测已落地（`svgPrompt.ts`、`svgReview.ts`、`svgLayoutProbeBrowser.ts`、`svgPipeline.ts`、`svgJobTypes.ts`、`types.ts`、`svgJobStore.ts`、`SvgIllustrationCard.tsx`、`AssistantMessage.tsx`、`zh.ts`、`en.ts` 及 3 个 SVG 测试文件）；XSS 两层防线零改动，`'revising'` 按最小 diff 保留。
- [x] **收尾门禁与回填（已完成，2026-12-31 本机实测）**：全量单测 `pnpm dlx tsx@4.20.6 --test "test/*.test.ts"` **467 pass / 0 fail**；`pnpm type` 退出 0；lint 经 `pnpm dlx oxlint@1.63.0 src test rspack.config.ts` 实测 **0 warnings / 0 errors**（原生 `pnpm lint` 因本工作区 `node_modules` 源自 Linux 安装、缺 `.CMD` shim 与 `@oxlint/binding-win32-x64-msvc`，改用 `pnpm dlx` 同版本 oxlint 跑通）。APK 构建依赖 Linux/JDK17 隔离环境，本 Windows 环境未强行出包，APK 构建与真机验收统一标「待验证」。方案文档、`tech-debt.md`、`docs/README.md` 状态已回填；第 4 项 `backText` 来源核对精确待办留于方案 §2.4。全程未 `git add` / `commit` / `push`。

## 已完成的调研资产（均在 `work/research/`）
- `official-sm2-facts.md`：官方 SM-2 事实（新卡 Easy 固定毕业 4d、ease 2.5；Good 毕业 1d；learn steps [1,10]m；due 单位：queue1=Unix 秒、queue2/3=相对 crt 天数、queue0=序号；revlog.ivl 正天负秒）。
- `official-apkg-import-facts.md`：官方 `.apkg` / AD18 导入事实（`withScheduling` 默认 false → `schedule_as_new` 重置 type0/queue0/due=序号/ivl=0/factor=0 且不导 revlog；`shift_collection_relative_dates` 只动 Review/DayLearn/ctypeReview 的 due）。
- `local-item1.md`：第 1 项详细结论（TD-030 `groupMachine.ts:29-38` activeCards 缺 candidate 过滤；TD-031 新卡 easy 固定回退 4d 不引入 gEasyInterval；hard 新卡 1d 毕业；26 条单测清单）。
- `local-item2.md`：第 2 项详细结论（双侧 1000 字上下文同源；26k 提示词意见优先；20k 稿前置拦截+围栏剥离；viewBox 720+显式字号≥24；失败池分账；failInfo ≤4KB 落盘；XSS 两层防线零改动；真机验收 5 样本首轮≥3/5）。

## 本地命令（Windows PowerShell 环境）
- `cd d:\deepchat\web; pnpm type`；`pnpm test`；`pnpm lint`（Node 当前 v24.19.0）。
- 禁止触碰：`work/` 下的临时恢复脚本不必清理（除非交付前整理，删文件前先确认）；不要 `git commit` / `git add`。
