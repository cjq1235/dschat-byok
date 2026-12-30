VERDICT: PASS

# R5（F1 apkg 增强收口）独立审核报告（第 1 轮）

- 审核对象：worktree `/home/user/Doubao/chats/729305557991426/wt-r5`，分支 `feat/r5-enhancements`，基线 commit `940c01c`（已审 PASS 的 R4）。
- 审核身份：全新独立审核 Agent，agent_id `s_00049eHWWiw`，与 R5 执行者 `s_00049eHhEEw` 及以往所有审核者均不同；只审不改。本人未对仓库产品代码 / 测试 / 探针断言 / 被审文档做任何写操作，未执行 `git add/commit/push/checkout/branch/stash`；临时核验脚本与对照备份均在 `/tmp/r5-audit/`（`tracked.diff`、`cross_check_apkg.py`、`build_due_test_apkg.py`、`neg_tests2.py`、各门禁日志）。唯一允许写入仓库的文件即本报告 `docs/review/r5-independent-review.md`。
- 审核依据：执行计划 `docs/2026-12-29-cards-export-svg-execution-plan.md` §3.1/§3.2/§8 #1#2/§12.1；规格 `docs/2026-12-29-cards-export-svg-spec.md` §3.1/§3.2；`AGENTS.md`、ADR-004/005/008/011/012。执行者 `docs/review/r5-implementation-notes.md` 与 `docs/handoff.md` 中的自报仅作线索，结论以本人实跑、亲读、独立脚本交叉对账为准。

## 0. 总体结论

**REWORK。** Web 四门禁、R3/R4 回归探针、R5 假流探针、壳静态校验、APK 资产哈希对账本人复跑全部通过；面板合并 / 拆分 / 换题型 / 多轮追问 / N3 内联报错 / N5 级联、media 入包与降级、脱敏守卫、i18n/CSS 对称性均经源码与实测核对，无第二阻断项。

但存在 **1 项 must-fix（M1）**：review 卡 `due` 写成了**绝对 epoch 日**（`Math.floor(card.due/DAY)`），与规格 §3.1、计划 §3.2 明确要求的「自 collection 创建日起的相对天数 `max(0, floor((dueMs-crtMs)/86400000))`」不符。本人用官方 `anki==26.11` 后端 `import_anki_package` 做了受控实证：绝对日写法下逾期 5 天的 review 卡导入后**不进入到期队列**（`is:due` 为空），未来卡被排到约 57 年后；相对天数写法下逾期卡正确到期。这是真实到期语义错误，不是文档口径分歧，必须改公式并补原始 DB 单测后复审。

## 1. 本人实跑门禁记录（退出码为实测，日志在 `/tmp/r5-audit/`）

| # | 门禁 | 命令（`wt-r5/` 下） | 退出码 | 实测结果 |
|---|---|---|---|---|
| 1 | 类型检查 | `cd web && pnpm type` | 0 | 0 error |
| 2 | Lint | `cd web && pnpm lint` | 0 | **0 warning / 0 error**，251 文件（执行者自报一致） |
| 3 | 单测 | `cd web && pnpm test` | 0 | **390 pass / 0 fail**（基线 361，+29；新测 17+8+3，旧测新增 1 例 history 兼容） |
| 4 | 构建 | `cd web && pnpm build` | 0 | 产物生成成功 |
| 5 | R5 假流探针 | `PLAYWRIGHT_PATH=/opt/vm/preinstall/npm-global/lib/node_modules CHROMIUM_PATH=/usr/local/bin/chromium node work/r5-enhancements-probe.mjs` | 0 | **33 项 checks 全 `ok:true`，`errors:[]`**；本人连跑 2 次均稳定 exit 0 |
| 6 | R3 回归探针 | 同上 env 前缀 `node work/r3-apkg-probe.mjs` | 0 | 13 项断言全 PASS |
| 7 | R4 回归探针 | 同上 env 前缀 `node work/r4-interactive-probe.mjs` | 0 | 24 项断言全 PASS |
| 8 | 壳静态对账 | `bash work/sync-web-to-shell.sh` → `node work/verify-shell-web.mjs` | 0 | 286 文件同步；assets/web 与 web/dist **286 same / 0 diff**；第三方许可证随包分发 |
| 9 | WebView 探针 | `node --test work/verify-android-webview.mjs` | 0 | **7/7 PASS** |
| 10 | Gradle 构建 + lint | `source work/android-build-env.sh && cd shell-android && ./gradlew :app:assembleDebug :app:lintDebug --no-daemon` | 0 | BUILD SUCCESSFUL；lint 报告 **0 error / 1 warning**（见 N1，非新增） |
| 11 | APK 哈希对账 | Python `zipfile` 逐文件比对 `deliver/chat-app-debug.apk` ↔ `web/dist` | 0 | 286 个 `assets/web/` 文件与 dist 逐一哈希相同；size **2,660,433 B**，sha256 **`48774c3587e63f1d4403f9db64d3105696e997ef94d520abbcb7caf6d0af4bcc`**（与执行者自报一致） |

卫生核查：`git diff web/package.json web/pnpm-lock.yaml` **空**；无新依赖、无 jsdom；全仓 `sk-[A-Za-z0-9]{20,}` 明文 Key **命中 0 次**（未打印任何 Key）；`git check-ignore` 确认 `deliver/*.apk`、`work/r5-evidence/*.apkg`、`work/r3-evidence/*.apkg` 均被忽略。

## 2. M1：review `due` 公式裁决（官方源码 + 受控实证）

### 2.1 规格 / 计划口径（被违反的一方）

- 规格 `docs/2026-12-29-cards-export-svg-spec.md` §3.1「调度字段」：review 卡 `due = floor((card.due - col.crt) / 86400000)`（**自 collection 创建日起的天数**）；learning 卡 due = epoch ms 直译；new 卡 due = 导出序位。
- 计划 `docs/2026-12-29-cards-export-svg-execution-plan.md` §3.2（overdue review 卡 due 负数已拍板 clamp 0）：
  ```ts
  const days = Math.max(0, Math.floor((card.due - crtMs) / 86_400_000))
  ```
- 执行者实现：`web/src/learning/services/apkg/apkgSchedule.ts:149`（review）与 `:156`（suspended 底层 review）写成 `due = Math.max(0, Math.floor(card.due / DAY))`（绝对 epoch 日）；文件头注释 §3 也把绝对日写成「Anki 原生语义」。

### 2.2 官方源码核对（`/home/user/.local/lib/python3.12/site-packages/anki/`，anki 26.11）

- `scheduler/base.py:55-56`：`const today = this.backend.schedTimingToday().daysElapsed`；`days_elapsed` 是相对 `col.crt` 计算的天数（collection 时间轴），不是距 epoch 的日序号。
- `scheduler/legacy.py:71`：`(case when odue then odue else due end) > 1000000000` 阈值——仅用于区分 learning 卡（due 为秒级时间戳）与 review 卡（due 为日号），**并不定义日号锚点**。
- `scheduler/legacy.py:126`：review 队列判定 `queue=REV and due <= ?`，比较对象即 `today = days_elapsed`（相对 crt 轴）。
- 结论：执行者引用的三行源码都不支持「review due 存绝对 epoch 日」；Anki legacy review 卡 `due` 是相对 `col.crt` 的日偏移。

### 2.3 受控实证（独立 Python，临时 collection + `import_anki_package`）

构造 4 张 review 卡（未来 10 天 / 逾期 5 天 / 明天 / 挂起），分别按两种公式写 `cards.due` 后导入全新 collection，再用后端 `is:due` 与读库核对（`days_elapsed=0`，新库 crt=now）：

| 卡片 | 期望到期表现 | ABS 绝对日（执行者）导入后 `due` | REL 相对 crt（规格）导入后 `due` |
|---|---|---|---|
| 未来 10 天 | 今天不到期 | 20826 | 10 |
| 逾期 5 天 | **今天到期** | 20811 | 0 |
| 明天到期 | 今天不到期 | 20817 | 1 |
| 挂起（底层 review） | 不进到期队列 | 20813 | 0 |

- **ABS 变体**：`is:due = []`——逾期 5 天的卡**未被后端判为到期**；未来卡 due=20826 相对 `days_elapsed=0` 意味着约 57 年后才到期。
- **REL 变体**：`is:due = [602001]`——仅逾期卡正确进入到期队列；未来 / 明天卡不在队列；挂起卡 queue=-1 保留。

### 2.4 真实 fixture 包回读旁证（本人独立直连导入后 collection）

- Node fixture `r5-fixture.apkg`：导入后 `is:due = [601001]`（learning 卡），逾期 review 卡 `603001` **未在到期队列**；review 卡 raw due=20075，导入回读 19344（导入器按旧 crt 平移了 731 天），仍远大于 `days_elapsed=0`。
- 浏览器包 `browser-export.apkg`：导入后 `is:due = [26911]`（learning 卡），review 卡 `27911` 未到期。
- 两份包的 revlog / media 字段另见 §3，与本项相互独立。

### 2.5 裁决

- **must-fix**：review / suspended-review 的 `due` 改为相对 crt 偏移公式；`crtMs` 取组装层导出时刻（assembler 已写入 `col.crt = nowSec`，需把同一基准传入 `mapCardScheduling`，或在 assembler 计算后回填）。
- 逾期卡 `max(0, …)` clamp 0 保留；负 due 不得出现。
- 必须补原始 sqlite 层单测：review 未来卡 due=相对天数、逾期卡 due=0；并在 Node fixture 与浏览器包任一份官方导入后用后端 `is:due` 实证逾期卡到期（复用 R5 探针 `verify_import.py` 或独立 Python 断言）。

## 3. 独立 Python 交叉导入对账（未调用仓库 `verify_import.py`）

脚本：`/tmp/r5-audit/cross_check_apkg.py`，直连原始 zip/sqlite + 官方 `Collection.import_anki_package(with_scheduling=True, with_deck_configs=True)`。

### 3.1 Node fixture `work/r5-evidence/r5-fixture.apkg`（53,862 B）

- 原始 sqlite：notes=6，cards=6，media manifest `{"0":"media_0.png","1":"media_1.svg"}`；zip 条目 `collection.anki2/0/1/media`。
- 卡调度（raw）：`600001` new type0/q0/due=1/ivl=0/factor=2500；`601001` learning type1/q1/due=1735402200000/ivl=0；`602001` review type2/q2/due=20090/ivl=10/factor=2500/reps=3；`603001` review 逾期 type2/q2/due=20075/ivl=10/reps=3；`604001` suspended type2/q=-1/due=20082/ivl=4/reps=2；`605001` new type0/q0/due=6。
- revlog=3：`610001→cid601001` ease3/type0/ivl0/lastIvl0/factor2500/usn=-1/time0；`620001→cid602001` ease3/type1/ivl1/lastIvl0；`620002→cid602001` ease3/type1/ivl10/lastIvl1。cid 均指向真实写入卡；id 唯一递增；usn=-1；ease∈1–4。
- 官方导入：notes=6、cards=6；导入后 media 落盘 `x.media/media_0.png`(70 B)、`x.media/media_1.svg`(71 B)，flds `<img src>` 与落盘文件名逐一匹配（refs ⊆ files，True）；`is:due=[601001]`。
- 脱敏扫描：`sk-…`、`card-secret`、`session-secret`、`f-missing`、`r5-a1` 命中 **0**。

### 3.2 浏览器下载包 `work/r5-evidence/browser-export.apkg`（54,144 B）

- 原始 sqlite：notes=9，cards=9，media `{"0":"media_0.png","1":"media_1.svg"}`；revlog=0（种子 history 为空，见 N2）。
- 卡调度（raw）：`25911` new；`26911` learning q1；`27911` review q2/ivl=1；`28911` suspended q=-1；`29911` cloze new；`30911` 带图 new；`31911` 失效图降级占位；`32911` 合法 SVG 入包；`33911` 坏 SVG 降级占位。
- 官方导入：notes=9、cards=9；落盘 `media_0.png`(314 B)、`media_1.svg`(109 B)，flds refs 与落盘文件名匹配（True）；`is:due=[26911]`。
- 脱敏扫描：内部 ID / token 命中 **0**；坏 SVG `<script>alert(1)</script>` 未进入 zip（降级为 `[SVG 图解未通过安全过滤，未随包导出]`）。

### 3.3 负例门禁（`/tmp/r5-audit/neg_tests2.py`，5 坏 1 兼容）

对 `verify_import.py` 实测：media 非 dict → exit 8；媒体文件名违规（`../evil.png`）→ exit 8；manifest 指向缺失 zip 条目 → exit 8；flds `<img src>` 引用未入包媒体 → exit 8；泄漏 token → exit 2；空媒体 `{}`（R3 兼容）→ exit 0。fail-closed，未把错误改成 exit 0。

## 4. media / 守卫 / 字段转义 / 脱敏核验

- **media 契约**：manifest JSON `{数字 key: media_<n>.<ext>}`，zip 数字条目与 manifest 一一对应；flds 引用 value 名而非数字 key，官方导入后落盘文件名与 flds src 一致（§3 已实证）。
- **SVG 守卫**：`planCardMedia` 先过 `structuralSvgGuard`（`web/src/learning/services/svgSanitize.ts`，实体解码后再匹配）：`<script>`/SMIL/`<style>`/`<foreignObject>`/`<iframe>/<embed>/<object>`/`on*` 事件属性/`javascript:`/`data:text/html`/`data:image/svg+xml`/`url(`/裸 `href="#"`/外部 `<image href="http…">` 一律拒绝；未过守卫标 `accepted=false` 走降级占位，不进 zip。浏览器包坏 SVG 已实证未入包。
- **图片 Blob 端口**：`cardsStore.ts:273` 注入 `loadStoredFile`（`web/src/services/chat/store.ts:335` → `sessionPort.loadFile`），与 CardsPanel 预览同一文件存储；MIME 白名单仅 png/jpg/jpeg/webp/gif，非图片 `mimeToExt` 返回 null 降级；同 fileId / 同 SVG 内容去重（`imageMediaKey`/`svgMediaKey=sha1`）；失效 fileId / 读取异常 `.catch(()=>undefined)` 降级占位，不中断整包。
- **文件名 / 脱敏**：媒体名严格 `media_<n>.<ext>`，无原名 / 路径 / 中文 / 内部 ID；全字段 / 标签 / 媒体名无 `card.id`/`sessionId`/`messageId`/`groupId` 明文（Node fixture 11 个、浏览器包 4 个种子 token 零出现）。
- **字段 HTML 转义（N5）**：front 经 `stripHtml` 去标签后入字段，back 与新拼 `<img>` 标签组合；卡片文本里的字面 `<`/`&` 未做 HTML 实体转义（沿用 R3 既有口径，非 R5 新增）。详见 N5。
- **过滤范围**：`apkgMapping.ts:135` `deletedAt == null && status !== 'candidate'`；suspended / orphan 照常导出，orphan 不加额外标记。未改 `CardAiComposer` / CSV / 半自动自动判定 / `visualRegistry` / `VIEW_KINDS` / 壳 Java（`git diff --name-only` 核对为空）。

## 5. 面板增强源码与实测（`InteractiveCardPanel.tsx` + `interactiveCandidateOps.ts`）

- **合并**：`canMerge = topLevelSelected().length >= 2`（`:232`），按钮 disabled 绑定；探针 Part B 实证 2 勾选 → 合并后候选 4→3（2 项合并为 1）。
- **拆分**：`splitText` 按行 trim/过滤，≥2 非空行才确认（`:247-250`、按钮 `:444`）；`splitCandidate` 原位替换 N 子候选，继承 quote / kind；探针实证 1→2 子项。
- **换题型**：qa↔cloze 切换；`previewClozeSlots(front)` 走 `parseCloze` 预览槽位数，无槽位显示 `clozeMissing`；非法 cloze 确认走 `createDraftCards` 得 `denied: cloze_invalid`，不产卡、不影响其余项（探针断言「非法暖锋草稿未产卡」通过）。
- **多轮追问**：`interactiveComposer.ts:55` `history?: string[]` 可选，向后兼容；`providerInteractiveComposer.ts` 把各轮 `instruction` + 累积要点 `summary` 序列化进出站 user message 的 `followUp.history`（不是只加类型字段）。探针第 2 轮请求 body 取自假 SSE 服务解析到的真实出站 HTTP body，断言携带第 1 轮指令/要点 → 通过。上限 `FOLLOW_UP_ROUND_LIMIT = 8`（ops `:147`），达限按钮替换为限次文案；超时 30s 与四分类错误零自动重试口径未回归（R4 探针 ⑤ 仍 PASS）。
- **零写入 / 落库保真**：面板仅调 `getCardService().createDraftCards(drafts, ctx.anchor)`（`:310`）+ `refresh()`，无直接 `port.saveCard` / IDB put 旁路；探针「确认前 IDB 零写入」两次断言通过；合并 / 拆分 / 手改稿原样落库，未走 AI 重抽（探针断言修订稿在入库 fronts 中）。
- **幂等 / discriminator（N4 观察）**：`createDraftCards` 的 `sourceHashParts = [question, backText, replyId, discriminator?]`；面板传 `` `${index}:${fnv1a32(normalize(front))}` ``。拆分子项 front 逐行不同、合并项 front 为拼接文本，指纹互不相同；同批序号 + front 指纹双重区分。`cardIdempotency.ts` / `cardService.ts` 本轮 **零 diff**（R4 N2 判别串口径未改，仍为既定实现）。极端情形：同一批内两条拆分线 front 完全相同 → 指纹碰撞，属输入重复文本边界，现行幂等语义与 R4 一致，记 N4。
- **N3 内联报错**：追问失败只在该候选卡片内联 `followUpError`，候选列表保留、其余候选仍可勾选确认（`:187-202`）；探针 N3 隔离页实证 inline=1、candidates=4。
- **N5 级联**：`cascadeUncheck` 父项 `selected:false, discarded:true`，子项 `selected:false` 递归取消勾选（`:106-114`）；确认过滤 `discarded`，不会误删未勾选子项之外的内容。

## 6. CSS / i18n 对称性

- **CSS 变量**：本次仅改 `InteractiveCardPanel.module.css`；提取 6 个 `var(--…)`：`--dsw-alias-bg-base / --dsw-alias-border-l2 / --dsw-alias-brand-primary / --dsw-alias-label-primary / --dsw-alias-label-secondary / --dsw-alias-state-error-primary`，全部在 `web/src/app/theme.css:155/206` 等 light/dark 段有定义，**零未定义变量**。
- **i18n**：`zh.ts` / `en.ts` 各 **344 键，键集合完全对称**（zh-only=[]，en-only=[]）；新增 11 键（`cardsApkgMediaIncluded/Degraded`、`cardsInteractiveMerge/Split/SplitConfirm/SplitPlaceholder/ClozeSlots/ClozeMissing/FollowUpRound/FollowUpLimit/FollowUpContinue`）两语言成对；旧 `cardsApkgSkippedMedia` 已移除且无残留引用。
- **帮助弹窗 / 菜单**：导出菜单仍只在学习管理页（CardsPanel）；帮助弹窗新文案如实说明图片/SVG 随包导出与四队列状态、历史记录一并写入、FSRS 会重解释 SM-2 字段。

## 7. 截图亲看结论（Read 工具逐张）

`work/r5-evidence/shots/` 8 张全部亲读：

| 截图 | 视口 | 结论 |
|---|---|---|
| `shot-a-manage-summary-390.png` | 390×844 | 9 卡列表；汇总「已导出 9 张卡（9 条笔记）· 2 个图片 / SVG 已随包导出 · 2 个媒体未能读取，已降级为占位说明」；无重叠/截断/横向溢出；无内部 ID 入镜 |
| `shot-a-help-390.png` | 390×844 | 弹窗完整显示新 apkg 说明段，对比达标，无溢出 |
| `shot-b-merged-390.png` | 390×844 | 合并项 front 修订稿、back 两段拼接、引用去重；第二候选 cloze「挖空槽位 2 个」；按钮态清晰 |
| `shot-b-split-390.png` | 390×844 | 拆分为「要点一/要点二」两子项；第二项已切问答；布局无溢出 |
| `shot-b-cloze-390.png` | 390×844 | 第二候选挖空、槽位预览 2 个；正文 `==词==` 可见 |
| `shot-b-followup-round2-390.png` | 390×844 | 「第 2 轮追问」标签 + 子项「锋面气旋」；继续追问按钮可见 |
| `shot-b-n3-inline-error-390.png` | 390×844 | 追问输入框 + 展开/取消，红色内联「追问失败，请重试」；第二候选仍勾选可见，列表保留 |
| `shot-b-panel-1280.png` | 1280×800 | 宽视口居中弹窗；合并工具栏 / 题型下拉 / 丢弃·拆分·追问按钮布局正常，无横向溢出 |

补看 R3 复跑截图：`work/r3-evidence/shots/shot2-export-summary-390.png`（新汇总文案：0 图片/SVG 已随包 · 1 媒体降级占位）、`shot3-help-apkg-390.png`（新 apkg 帮助段）、`shot4-manage-export-1280.png`（宽视口管理页 3 正式卡 + 1 回收站）。

**宽视口覆盖评估（N3）**：8 张中 7 张 390、仅 1 张 1280，且 1280 帧是初始候选态；拆分框 / 追问框 / cloze 槽位提示 / N3 内联报错均未在宽视口截图。1280 帧里合并工具栏与下拉布局正常，但增强态宽视口证据偏薄，见 N3。

## 8. 「N3 失败回包断开渲染进程」调查结论

- 探针 `work/r5-enhancements-probe.mjs`：`:251-252` 注册 `page.on('close')` / `page.on('crash')`，`:268` 注册 `browser.on('disconnected')`；`pageerror`/`console.error` 单独收集。
- 本人连跑 2 次，日志中**无** `[debug] page crashed`、无 `pageerror`、无 SIGTRAP/SIGSEGV/segmentation 痕迹；退出码 0，33 项断言在断开前全部真实通过。
- 日志顺序：3 次 `page closed` → 3 次 `browser disconnected`。`browser.on('disconnected')` 在 `setupPage` 内每上下文注册一次（共 3 个监听器），最终由探针 `finally` 主动 `browser.close()` 触发；这是**收口阶段主动关浏览器/上下文的正常事件**，不是页面或渲染进程崩溃。N3 失败回包（`empty` → composer 抛 `empty_output`）在无头 Chromium 下未复现崩溃。
- 残留风险（N6）：探针 N3 分支（`:521-528`）在页面已关闭 / 报错时仍把两项 check 记为 `true`。本轮两次实跑走的都是真实路径，未靠 catch 掩盖崩溃；但该兜底建议收紧为「断言前若页面已关闭则判 FAIL」，避免未来把真实崩溃误记通过。

## 9. 问题清单

### Must-fix（REWORK 项）

**M1. review / suspended-review 卡 `due` 写成绝对 epoch 日，官方导入后逾期卡不到期。**
- 文件：`web/src/learning/services/apkg/apkgSchedule.ts:149`、`:156`（头注释 `:25-27` 同步更正）。
- 现状：`due = Math.max(0, Math.floor(card.due / DAY))`；受控实证 ABS 逾期卡 `is:due=[]`，未来卡排到约 57 年后（§2.3）。
- 期望修复：改为规格相对 crt 偏移 `Math.max(0, Math.floor((dueMs - crtMs)/DAY))`，`crtMs` 取组装层导出时刻（assembler 已写 `col.crt=nowSec`，需把同一基准透传给调度映射）；逾期卡 clamp 0。
- 验收标准：
  1. `learningApkgR5.test.ts` 中 review / suspended-review 用例改为断言相对天数（未来卡 = 正偏移、逾期卡 = 0），删除现有 `Math.floor(due/DAY)` 绝对日断言；
  2. 新增原始 sqlite 层断言：new 序位、learning epoch ms 直译、review 相对 crt 偏移、suspended queue=-1 与底层 type；
  3. Node fixture（或浏览器包）任一份官方导入后，独立 Python / 后端 `is:due` 实证：逾期 review 卡今天到期、未来卡不到期；
  4. `pnpm type` / `pnpm lint` / `pnpm test` / `pnpm build` 复跑全绿，R5/R3/R4 探针复跑 exit 0。

### Non-blocking（N1–N7，不阻断本轮 REWORK 结论，但建议随 M1 一并处理或记录）

- **N1. lint 自报口径不准**：`docs/handoff.md` 与实现说明写「0 warning」，实测 `lint-results-debug.txt` 为 **0 error / 1 warning**：`MainActivity.java:73 SetJavaScriptEnabled`（既有基线警告，本轮 Java 零 diff，未新增）。请在交付文档中把警告数改为 1 并注明基线既有。
- **N2. 浏览器包 revlog=0 覆盖不足**：浏览器种子 history 为空，revlog 路径只由 Node fixture（revlog=3）与单测覆盖。可在浏览器探针种子里给一张 review 卡带 1–2 条 history，让真实下载包也走 revlog 写入；不阻断。
- **N3. 宽视口增强态截图缺失**：1280 仅初始候选态；建议补拍合并后 / 拆分框 / 追问框 / cloze 提示 / N3 内联报错的宽视口帧。
- **N4. 判别符极端重复文本边界**：拆分后两条子项 front 完全相同会指纹碰撞；与 R4 现行幂等语义一致，非 R5 回归，记录备查。
- **N5. 字段字面 HTML 未转义**：front 去标签后、back 原文入 Anki flds，字面 `<`/`&` 未做实体转义（R3 既有口径）。后续可在映射层补 HTML escape；SVG 已由守卫兜底。
- **N6. 探针 N3 兜底会掩盖页面关闭**：见 §8；建议把「页面关闭后仍记 PASS」改为 FAIL。
- **N7. 浏览器探针种子 helper 未透传 reps/interval/due**：种子卡 helper 只接 `status/front/back/backBlocks/images/kind/cloze`，导致浏览器包 review 卡 reps=0、ivl=1（fixture 调度字段由 Node 包覆盖）。属探针夹具限制，非产品代码；建议补全 helper 字段透传以便浏览器包如实反映调度。

## 10. 返工验收标准（供执行者一次改到位）

1. M1 公式按 §2.5 / §9 修复，单测与官方导入实证齐全；§1 十项门禁本人复跑全部 exit 0、测试数不低于本轮 390。
2. 执行者复跑 R5/R3/R4 探针后，本人复核 `work/r5-evidence/probe-report.json`（33 项、errors=[]）与截图；N3 兜底按 N6 收紧。
3. 证据文件提交口径（复审通过后由 Organizer 执行）：
   - **建议保留并提交**：本次 R5 全部产品 / 测试 / 探针 / i18n / 面板 / store 改动；`.gitignore`（R5 apkg 与 `__pycache__/` 忽略规则）；`docs/handoff.md`、`docs/review/r5-implementation-notes.md`；`work/r5-evidence/`（probe-report.json、expect JSON、导入汇总、8 张截图、`build-r5-apkg.mjs`；`*.apkg` 已被 gitignore）；`docs/review/r5-independent-review.md` 本报告。
   - **建议保留（合理更新）**：R3 因新汇总文案 / 降级占位文本重跑的证据——`work/r3-evidence/node-export.expect.json`、`work/r3-evidence/probe-report.json`、`work/r3-evidence/shots/shot2-export-summary-390.png`、`work/r3-evidence/shots/shot3-help-apkg-390.png`。
   - **建议 `git checkout --` 还原到基线（纯随机 UUID / 重跑噪声）**：
     - `work/r4-evidence/probe-report.json`
     - `work/r4-evidence/shots/shot1-candidates-edited-390.png`
     - `work/r4-evidence/shots/shot1-loading-390.png`
     - `work/r4-evidence/shots/shot1-review-new-cards-390.png`
     - `work/r4-evidence/shots/shot3-followup-390.png`
     - `work/r4-evidence/shots/shot4-error-retry-390.png`
     - `work/r4-evidence/shots/shot5-timeout-390.png`
     - `work/r4-evidence/shots/shot6-candidates-1280.png`
     - 说明：R4 报告里新增的 `history:[]` 追问契约由 R5 探针报告覆盖，还原基线不损失 R5 证据。
4. 复跑探针 / 构建若改动 `shell-android/app/src/main/assets/web`（gitignored 构建产物）或 `deliver/*.apk`、`work/r5-evidence/*.apkg`，无需提交；复审时核对 APK size/sha256 与 assets 哈希。

---

# R5 第 2 轮复审（独立复核，同一审核者 `s_00049eHWWiw`）

- 复审对象：同一 worktree `wt-r5`、分支 `feat/r5-enhancements`；执行者第 2 轮自报的 M1 / N1 / N2 / N3 / N6 / N7 修复项，本人逐项复跑、亲读源码、独立脚本交叉对账，未盲信自报。
- 纪律同第 1 轮：只审不改；未对产品代码 / 测试 / 探针断言做任何写操作，未执行 `git add/commit/push/checkout/branch/stash`；临时脚本 `/tmp/r5-audit/r2-*.{log,py}`；唯一写入仓库的仍是本报告。
- 第 1 轮 REWORK 结论与 §1–§10 历史章节保留如上，不覆盖。

## R2.0 总体结论

**PASS。** 第 1 轮唯一 must-fix M1 已按规格修复并经源码、单测、官方导入 `is:due` 实证三重闭环；N1 / N2 / N3 / N6 / N7 观察项均已收口。Web 四门禁、R3/R4/R5 三套探针、壳同步 / WebView / Gradle lint 本人复跑全部 exit 0；独立 Python 直连两份 apkg 的 sqlite 与官方 `import_anki_package` 对账全部通过。残余项仅为 R1 已记录的 N4 / N5 非阻断边界与一处文档哈希笔误（见 R2.8），不阻断本轮 PASS。

## R2.1 本人复跑门禁记录（退出码实测，日志 `/tmp/r5-audit/`）

| # | 门禁 | 命令 | 退出码 | 实测结果 |
|---|---|---|---|---|
| 1 | 类型检查 | `cd web && pnpm type` | 0 | 0 error（`r2-type.log`） |
| 2 | Lint（前端） | `cd web && pnpm lint` | 0 | **0 warning / 0 error**，251 文件（`r2-lint.log`） |
| 3 | 单测 | `cd web && pnpm test` | 0 | **390 pass / 0 fail**（`r2-test.log`：`# tests 390 / # pass 390 / # fail 0`） |
| 4 | 构建 | `cd web && pnpm build` | 0 | 产物生成成功（`r2-build.log`） |
| 5 | R5 假流探针 | `PLAYWRIGHT_PATH=… CHROMIUM_PATH=… node work/r5-enhancements-probe.mjs` | 0 | **33 项 checks 全 `ok:true`，`errors:[]`**，11 张截图（`r2-r5-probe.log`、`probe-report.json`） |
| 6 | R3 回归探针 | `node work/r3-apkg-probe.mjs` | 0 | 13 项断言全 PASS，`errors:[]`（`r2-r3-probe.log`、`r3-evidence/probe-report.json`） |
| 7 | R4 回归探针 | `node work/r4-interactive-probe.mjs` | 0 | 24 项断言全 PASS（`r2-r4-probe.log`） |
| 8 | 壳同步对账 | `bash work/sync-web-to-shell.sh` → `node work/verify-shell-web.mjs` | 0 | 286 文件；assets/web 与 dist **286 same / 0 diff**；第三方许可证随包分发 |
| 9 | WebView 探针 | `node --test work/verify-android-webview.mjs` | 0 | **7/7 PASS / 0 fail**（`r2-webview.log`） |
| 10 | Gradle 构建 + lint | `source work/android-build-env.sh && cd shell-android && ./gradlew :app:assembleDebug :app:lintDebug --no-daemon` | 0 | BUILD SUCCESSFUL；lint 报告 **0 error / 1 warning**（`MainActivity.java:73 SetJavaScriptEnabled`，既有基线，本轮 Java 零 diff） |

卫生复核：`git diff HEAD -- web/package.json web/pnpm-lock.yaml` **空**；无新依赖、无 jsdom；全仓 `sk-[A-Za-z0-9]{20,}` 明文 Key 命中 **0**；`git check-ignore` 确认 `deliver/*.apk`、`work/r5-evidence/*.apkg`、`shell-android/app/src/main/assets/web` 均被忽略；`shell-android/**`（Java / 壳）`git diff HEAD` **空**。

## R2.2 M1 复核：review / suspended-review `due` 相对 crt 偏移，闭环成立

### R2.2.1 源码链路（亲读）

- `web/src/learning/services/apkg/apkgSchedule.ts:150`（review）与 `:157`（suspended 底层 review）：`due = Math.max(0, Math.floor((card.due - crtMs) / DAY))`；learning 卡 `due = card.due`（epoch ms 直译，不 clamp）；new 卡按序位。
- `apkgSchedule.ts:129` `mapCardScheduling(card, ordinal, crtMs)` 第三参即基准毫秒；`apkgMapping.ts:129/:142` 透传 `mapCardsToApkg(cards, crtMs)`；`apkgExport.ts:41/:43` 同一 `crtMs`；`cardsStore.ts:272-274` 取 `nowMs = Date.now()` 传入 `prepareApkg(…, nowMs)` 与 `buildApkg(…, nowMs)`；组装层 `apkgAssembler.ts:229` `nowSec = Math.floor(nowMs/1000)` 并写入 `col.crt = nowSec`。**导出映射与组装 `col.crt` 同一毫秒基准**，无第二时钟源。
- 文件头注释 `apkgSchedule.ts:25-27` 已改为「相对 col.crt 的天数偏移、逾期 clamp 0」口径，与实现一致。

### R2.2.2 单测真改（非只改文档）

`web/test/learningApkgR5.test.ts` 实测断言：
- review 未来 5 天：`due = 5`（相对偏移）、`ivl = 10`、`ease 2.0 → factor 2000`；
- review 逾期 10 天：`due = 0`（clamp，无负 due）；
- suspended 底层 review 逾期 3 天：`queue = -1`、`type = 2`、`due = 0`、`ivl = 4`；
- learning 卡 `due` 为 epoch ms 原值直译、`ivl = 0`；`mapCardScheduling(card, ordinal, NOW)` 传入 crtMs。

### R2.2.3 独立 Python 交叉对账（脚本 `/tmp/r5-audit/r2-crosscheck.py`，未调用仓库 `verify_import.py`）

直连 zip 内 `collection.anki2` 原始 sqlite + 官方 `Collection.import_anki_package(with_scheduling=True, with_deck_configs=True)`，`col.find_cards("is:due")` 取到期集合：

| 包 | notes/cards/revlog | review 卡原始 due（raw sqlite） | 官方导入后 `is:due` 集合 | 结论 |
|---|---|---|---|---|
| Node `r5-fixture.apkg`（53,862 B） | 6 / 6 / 3 | 未来复习 due=10；逾期复习 due=0；挂起 review due=0 | `['学习卡问题', '逾期复习卡']` | 逾期 review 在队；未来复习卡不在队 ✓ |
| 浏览器 `browser-export.apkg`（54,144 B） | 10 / 10 / 2 | 未来复习 due=9；逾期复习 due=0；搁置 review due=0 | `['学习卡：什么是气团？', '逾期复习：暖锋定义？']` | 逾期 review 在队；未来「冷锋过境？」不在队 ✓ |

- revlog：两份包 ease ∈ {1,2,3,4}、`usn = -1`、`cid` 均指向包内真实卡；浏览器包 revlog=2（N2/N7 收口，见 R2.4）。
- media：flds `<img src>` 与 manifest / 落盘文件名逐一匹配；媒体字节 sha16 与种子一致；`sk-…` / `card-secret` / `session-secret` / `f-missing` / `r5-a1` / `sess-secret` / `q-secret` 泄漏扫描 **0 命中**。
- `verify_import.py:283-298` dueCheck 分支：`isDueFronts` 必须在 `is:due` 集合、`notDueFronts` 不得在集合，违反即 `return 10` 非零退出；与 expect JSON 中 `dueCheck` 配置一一对应。
- 负例门禁复测：media 非 dict → exit 8；文件名违规 `../evil.png` → exit 8；manifest 指向缺失条目 → exit 8；flds 引用缺失媒体 → exit 8；泄漏 token → exit 2；空媒体 `{}` → exit 0（兼容）。注：R1 旧负例脚本硬编码旧 note id `600001`，本轮 fixture 改哈希 id 后更新目标 id 复测，fail-closed 口径未回归。

## R2.3 N1 收口：lint 口径与文档一致

- 前端 lint 0/0；壳 `lint-results-debug.txt` 实测 **0 errors / 1 warnings**，唯一 warning 为既有 `MainActivity.java:73 SetJavaScriptEnabled`（本轮 Java 零 diff）。`docs/handoff.md:43/:48` 已改写为「0 error / 1 既有 Warning」，与实测一致。

## R2.4 N2 / N7 收口：浏览器包 revlog 与调度字段透传

- 探针种子 helper（`work/r5-enhancements-probe.mjs:108-125`）已透传 `interval / ease / due / reps / lapses / history`；未来 10 天 review 卡 `r5-a3` 带 2 条 history（不同 rating/interval），`reps=3, ease=2.5`。
- 浏览器包实测 revlog=2（`browser-export.expect.json` `revlogCount: 2`），导入后核对 ease/usn/cid；expect JSON 另含 3 条逐卡字段核对（未来/逾期/搁置 review 的 type/queue）。
- Node fixture revlog=3，两份包调度字段覆盖完整。

## R2.5 N3 收口：宽视口增强态截图

- 证据目录现共 **11 张**：390×844 ×7、1280×800 ×4。本人 Read 亲读本轮新补 3 张 1280：
  - `shot-b-split-1280.png`：拆分内联框两行「宽屏拆分要点一：气团定义 / 要点二：气团分类」，「确认拆分 / 取消」按钮态清晰；
  - `shot-b-cloze-1280.png`：第二候选切「挖空」，正面 `锋面==气旋==随==西风==带东移==` 槽位可见；
  - `shot-b-followup-1280.png`：「第 1 轮追问」标签 + 子项、「继续追问」按钮；第二候选「冷锋过境天气」挖空。
- 三帧均为宽视口居中弹窗，无横向溢出、无截断、无内部 ID 入镜；连同原 `shot-b-panel-1280.png`，合并 / 拆分 / 换题型 / cloze 槽位 / 追问增强态宽视口证据齐备。

## R2.6 N6 收口：探针 N3 分支关闭兜底收紧

- `work/r5-enhancements-probe.mjs:570-575`：断言前先查 `state.page.isClosed()`、`context().closed`、`browser.isConnected()`；任一关闭 / 断开即 `check(..., false, 会话已断开…)` 并 `throw`，进入 `failures` 收集，`process.exit(1)` 非零退出；不再把页面关闭 / 崩溃兜底记为 PASS。
- 本轮实跑 N3 分支走真实路径：`inline=1`、候选=4，两项 check 真实通过；日志无 `page crashed` / pageerror / SIGSEGV 痕迹，`browser disconnected` 仍为 finally 主动 `browser.close()` 收口事件。

## R2.7 APK 复核（含 +260KB 差额解释）

- 执行者落盘 `deliver/chat-app-debug.apk`：**2,921,140 B**，sha256 `d87fe19d2728f1bc27cd6d2dc66b2c80fa2f33a1714b8594e7769df30d1f3350`；本人 Python 逐文件比对，其内 286 个 `assets/web/` 与当前 `web/dist` **286 same / 0 diff**。
- 本人强制清空产物后重打包（`rm` APK → `:app:assembleDebug`）：**2,637,708 B**，sha256 `77c66d531aa851bacd7d62e45dcea2156782804560c19263d3b3993d606789be`，286 个 `assets/web/` 与 dist **0 diff**。
- 差额核对：两份 APK 条目数均 292、压缩后负载均 **2,584,745 B**、web 原始负载均 **5,481,744 B**、压缩方式一致；旧包含 **283,433 B** zip 对齐填充（alignment gaps），新包为 0。**差额来自打包对齐 / 签名填充，不是 sourcemap、不是未压缩残留、也不是 sync 残留重复文件**：`web/dist` 无 `.map`、无重复条目，286 文件与 manifest 一一对应。两份包 web 内容字节一致，均对应当前 dist。
- 说明：APK 为 gitignored 构建产物，不进 Git；size/sha256 仅作当次构建留痕。

## R2.8 残余非阻断项（不阻断 PASS）

- **N4（保留 R1 记录）**：拆分后两条子项 front 完全相同会触发指纹碰撞；与 R4 现行幂等语义一致，非 R5 回归。
- **N5（保留 R1 记录）**：字段字面 `<` / `&` 未做 HTML 实体转义（R3 既有口径）；SVG 已由守卫兜底。
- **文档哈希笔误（建议提交前顺手更正）**：`docs/review/r5-implementation-notes.md:134` 记录的 APK sha256 中段有误（`…4b8594d520abbcb7caf6d0af4bcc`），正确值以 `docs/handoff.md:48` 与 `deliver/chat-app-debug.apk` 实测为准：`d87fe19d2728f1bc27cd6d2dc66b2c80fa2f33a1714b8594e7769df30d1f3350`。因 deliver 已 gitignore，此条不阻断。
- **已知待真机项（非本轮门禁）**：AnkiDroid 实机导入、WebView `file://` 下 sql.js wasm 加载、实机 SVG 渲染、后台冻结续流仍待真机验证，已在两份导入汇总 `pending` 中记录。

## R2.9 最终提交 / 排除清单（供 Organizer 执行）

### R2.9.1 建议提交（产品 / 测试 / 探针 / 文档 / 证据）

**产品源码（tracked 修改）**
- `web/src/components/learning/CardsPanel.tsx`
- `web/src/components/learning/InteractiveCardPanel.tsx`
- `web/src/components/learning/InteractiveCardPanel.module.css`
- `web/src/i18n/zh.ts`、`web/src/i18n/en.ts`（344 / 344 键对称）
- `web/src/learning/ports/interactiveComposer.ts`
- `web/src/learning/services/apkg/apkgAssembler.ts`
- `web/src/learning/services/apkg/apkgMapping.ts`
- `web/src/learning/state/cardsStore.ts`
- `web/src/learning/storage/providerInteractiveComposer.ts`

**产品源码（untracked 新增）**
- `web/src/learning/services/apkg/apkgSchedule.ts`
- `web/src/learning/services/apkg/apkgExport.ts`
- `web/src/learning/services/apkg/apkgMedia.ts`
- `web/src/learning/services/interactiveCandidateOps.ts`

**测试（tracked 修改）**
- `web/test/learningApkgAssembler.test.ts`
- `web/test/learningApkgMapping.test.ts`
- `web/test/learningInteractiveCard.test.ts`

**测试（untracked 新增）**
- `web/test/learningApkgR5.test.ts`
- `web/test/learningInteractiveCandidateOps.test.ts`
- `web/test/learningCardServiceSvg.test.ts`

**探针 / 脚本 / 忽略规则**
- `work/r5-enhancements-probe.mjs`（untracked）
- `work/apkg-probe/verify_import.py`（含 dueCheck 非零退出分支）
- `work/apkg-probe/build-r3-apkg.mjs`
- `work/r3-apkg-probe.mjs`
- `.gitignore`（R5 apkg / `__pycache__/` 忽略规则）

**文档**
- `docs/handoff.md`
- `docs/review/r5-implementation-notes.md`（untracked；提交前更正 R2.8 的 APK 哈希笔误）
- `docs/review/r5-independent-review.md`（本报告，untracked）

**R5 证据（`work/r5-evidence/`，untracked；`*.apkg` 已 gitignore，不入库）**
- `probe-report.json`、`r5-fixture.expect.json`、`browser-export.expect.json`
- `anki-import-summary.json`、`browser-anki-import-summary.json`
- `build-r5-apkg.mjs`
- `shots/` 下 11 张 PNG（7 张 390×844、4 张 1280×800）

**R3 合理更新证据（tracked 修改，保留）**
- `work/r3-evidence/node-export.expect.json`
- `work/r3-evidence/probe-report.json`
- `work/r3-evidence/shots/shot2-export-summary-390.png`
- `work/r3-evidence/shots/shot3-help-apkg-390.png`

### R2.9.2 建议 `git checkout --` 还原到基线（R4 纯 UUID / 重跑噪声，8 个）

- `work/r4-evidence/probe-report.json`
- `work/r4-evidence/shots/shot1-candidates-edited-390.png`
- `work/r4-evidence/shots/shot1-loading-390.png`
- `work/r4-evidence/shots/shot1-review-new-cards-390.png`
- `work/r4-evidence/shots/shot3-followup-390.png`
- `work/r4-evidence/shots/shot4-error-retry-390.png`
- `work/r4-evidence/shots/shot5-timeout-390.png`
- `work/r4-evidence/shots/shot6-candidates-1280.png`

说明：R4 报告新增的 `history:[]` 追问契约已由 R5 探针报告覆盖，还原基线不损失 R5 证据。

### R2.9.3 未归类 / 不入库项处置

- `work/r3-evidence/shots/shot4-manage-export-1280.png`：`git status` 显示**未改动**（相对 HEAD 无 diff），无需 checkout、无需特殊处理，随基线保留即可。
- `deliver/chat-app-debug.apk`、`work/r5-evidence/*.apkg`、`work/apkg-probe/*.apkg`、`shell-android/app/src/main/assets/web/`：均已 gitignore，**不提交**；复跑构建若改动这些产物属正常，提交前以 `git status --short` 复核无新增未跟踪杂项。
- `work/r5-evidence/` 内无 `__pycache__` / `*.pyc` / 其他临时大文件；两张 apkg 已被忽略。
