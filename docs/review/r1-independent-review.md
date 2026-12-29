VERDICT: PASS

# R1（F3 图片成卡）独立审核报告

- 审核对象：worktree `/home/user/Doubao/chats/729305557991426/wt-r1`，分支 `feat/r1-card-images`，基线 `49fa130`（HEAD 未提交改动）。
- 审核身份：独立审核 Agent（agent_id `s_0004ihaMcYO`），未参与实现；未采信执行者自述，所有门禁、探针、截图、APK 均由本人复跑 / 亲眼看图。
- 审核边界：只读代码与测试，未修改产品代码、测试、探针断言；未执行 `git add`/`commit`/`push`。
- 审核依据：执行计划 `docs/2026-12-29-cards-export-svg-execution-plan.md` §4（#1–#12）、§2.2、§10、§12；spec `docs/2026-12-29-cards-export-svg-spec.md` §3.3、§4、§5；`AGENTS.md`、`docs/decisions.md`（ADR-002/004/005/011/012）。

## 1. 门禁复跑记录（本人亲自执行，退出码为实测）

工作目录除注明外均在 `wt-r1`。

### 1.1 Web 四门禁（`wt-r1/web/`）

| 命令 | 退出码 | 实测结果 |
|---|---|---|
| `pnpm type`（`tsc -p tsconfig.json`） | **0** | 无类型错误 |
| `pnpm lint`（oxlint） | **0** | **0 warning / 0 error**，216 文件 |
| `pnpm test`（`node --test test/*.test.ts`） | **0** | **# tests 271 / # pass 271 / # fail 0**（基线 260，新增 11 例；新增：`learningCardImages.test.ts` 9 例 + `learningEligibility.test.ts` 2 例） |
| `pnpm build`（rspack + licenses 归集） | **0** | Rspack compiled successfully；129 包许可证归集完成 |

补充核对：
- 单独跑两个新增/改动测试文件：`# tests 17 / # pass 17 / # fail 0`，新断言真实可执行。
- `git diff -- web/test/learningEligibility.test.ts` 无任何 `-` 删除行：既有断言未被删除或弱化。
- 新增测试断言非假断言：快照保留 / 失效跳过 / 未注入校验保留 / 纯图过门槛 / 候选确认保留 images / `listImageFileIds` 含软删 / 委托 / commitStaging preserve 回写与清理 / deleteSession 签名对齐，均读到真实端口状态后断言。

### 1.2 Playwright 无头探针（本人独立复跑）

- 环境：`PLAYWRIGHT_PATH=/opt/vm/preinstall/npm-global/lib/node_modules CHROMIUM_PATH=/usr/local/bin/chromium`；脚本自起随机端口静态服务（`startStaticServer(DEFAULT_DIST)` 监听 `127.0.0.1:0`），不依赖残留进程；复跑前已把执行者 `probe-report.json` 备份至 `/tmp/r1-probe-report-exec-backup.json`，截图备份至 `/tmp/r1-shots-exec-backup/`。
- 命令：`node work/r1-image-probe.mjs` → **退出码 0**，stdout 末行「无头探针全部通过」。
- 复跑产出 `work/r1-evidence/probe-report.json`：**17 项 check 全部 `ok:true`，`errors: []`**；与执行者备份报告逐项比对：check 数量 17=17、名称集合一致、双方均无 not-ok。
- 复跑截图与执行者备份截图逐张 SHA-256 完全一致（7/7 同哈希、同字节数），证据确定性可复现、未被篡改。

### 1.3 Android 壳门禁（`wt-r1` 根目录）

| 命令 | 退出码 | 实测结果 |
|---|---|---|
| `bash work/sync-web-to-shell.sh` | **0** | 284 个文件同步到 `shell-android/app/src/main/assets/web/` |
| `node work/verify-shell-web.mjs` | **0** | dist 284 = assets 284；哈希一致；许可证随产物分发（NOTICE.md + licenses.json） |
| `node --test work/verify-android-webview.mjs` | **0** | **7 例通过 / 0 失败** |
| `source work/android-build-env.sh && cd shell-android && ./gradlew :app:assembleDebug :app:lintDebug --no-daemon` | **0** | **BUILD SUCCESSFUL in 35s**；lint **0 error / 1 既有 Warning**（`SetJavaScriptEnabled`，id 核对自 `lint-results-debug.xml`） |

APK 实测（`shell-android/app/build/outputs/apk/debug/app-debug.apk`，与 `deliver/chat-app-debug.apk` 同哈希）：

- 大小：**2,216,628 字节**（与执行者报告一致）。
- SHA-256：**`16d18b5338f6009418b8510746e0c1109f15f76fa26fab38806d884d68ccb8b5`**（与执行者报告一致）。
- `aapt2 dump badging`：`package=com.selfdeep.chat.debug`，`versionName=0.2.7`，label `DeepChat`；`apksigner` 签名为 **Android Debug** 证书（CN=Android Debug）。

## 2. 范围与越界检查

### 2.1 改动清单（`git status --short` / `git diff --stat`）

- 修改（15）：`docs/handoff.md`、`CardsPanel.module.css`、`CardsPanel.tsx`、`cardPort.ts`、`cardEligibility.ts`、`cardService.ts`、`indexedDbCards.ts`、`memoryCards.ts`、`serviceRoot.ts`、`db.ts`、`learningHook.ts`、`store.ts`、`memory.ts`、`ports.ts`、`learningEligibility.test.ts`。
- 新增（3）：`web/test/learningCardImages.test.ts`、`work/r1-image-probe.mjs`、`docs/review/r1-implementation-notes.md`；`work/r1-evidence/` 为探针运行产物。

### 2.2 边界核对（逐条）

| 检查项 | 结论 | 证据 |
|---|---|---|
| 未动 CSV 导出/导入契约 | PASS | `git diff` 无 CSV/`saveTextFile` 契约改动；`CardsPanel.tsx` 导出按钮区（141–185 行）无 hunk |
| 未动半自动/自动判定规则 | PASS | 仅 `cardEligibility.ts` 增加两个布尔旗标并放宽 `empty_text`；`digestRound`/`gradeSingle`/候选分型逻辑未改 |
| 未动 `visualRegistry` / `VIEW_KINDS` | PASS | diff 无引用；src 无新注册表/kind 改动 |
| 未加新运行时依赖 | PASS | `web/package.json`、`web/pnpm-lock.yaml` 均未改动（`git status` 无记录）；src 无新增 import 第三方包 |
| 未加 jsdom 组件测试 | PASS | 新测试仅纯函数/端口夹具（node:test）；无组件层 DOM 测试（TD-001 保持） |
| 未提前实现 R2 `svgIllustration` 状态机 | PASS | `types.ts` 未改；src 无 `svgJobStore`/`setSvgIllustration`/`svgPrompt`/`reviewSvgMarkup`；`learningHook` reply 侧 `svgContent` R1 恒 undefined |
| 未动壳 `MainActivity.java` / `saveBinaryFile` | PASS | `shell-android/` 无任何源码改动；diff 仅文档提及壳桥未预批 |
| 未做 PNG 转换 | PASS | 图片链路为 IndexedDB blob → `URL.createObjectURL`，无 canvas/PNG 管线 |
| `CardsPanel.tsx` 只改 CardFace 渲染区 | PASS | diff 三个 hunk：import、`useCardImages` hook（CardFace 前）、CardFace 体；导出/管理按钮区零改动 |
| 无真实 API Key / 私人数据入库 | PASS | R1 改动/新增文件 `sk-`（≥16）/`Bearer`（≥16）扫描为空；探针种子为合成会话标题与纯色 PNG，无真人照片/私人正文；测试无哨兵假 Key |

## 3. §4 #1–#12 逐条核对表

| # | 规格项 | 结论 | 代码位置与核对要点 |
|---|---|---|---|
| 1 | 载体字段：`RoundMessage` 加 `imageFiles?` / `svgContent?`，形状按 §2.2 | **PASS** | `cardService.ts:73` `RoundImageFile{fileId,name,mime}`；`:87` `imageFiles?: RoundImageFile[]`；`:89` `svgContent?: string`。形状与 §2.2 三元组一致，未设冗余 `imageCount/hasImages` |
| 2 | 门槛规则：`EligibilityInput` 加 `hasImageContent`/`hasSvgContent`；`empty_text` 放宽 | **PASS** | `cardEligibility.ts:23-25` 两可选布尔；`:74` 判定 `!input.text.trim() && !input.hasImageContent && !input.hasSvgContent`；其余 `tool_only`/`inflight`/`refusal`/`template` 顺序与既有回归不变 |
| 3 | 组装点：question 侧过滤 `isImage` 映射三元组；reply 侧 R1 不取 SVG | **PASS** | `learningHook.ts:18-22` `imageFilesOf`（`files.filter(f=>f.isImage).map({fileId:f.id,name:f.name,mime:f.mimeType})`）；三处 question 构造 `:63`、`:118`、`:160`；reply 侧未设 `svgContent`（R1 undefined）。`FileAttachment` 字段名核对自 `types.ts:18-28` |
| 4 | 服务读入：组 `EligibilityInput` 填两个布尔 | **PASS** | `cardService.ts:240` `hasImageContent: (input.question.imageFiles?.length ?? 0) > 0`；`:241` `hasSvgContent: Boolean(input.reply.svgContent)` |
| 5 | 卡实体：`FlashCard.images?` | **PASS** | `cardPort.ts:52` `CardImageRef`；`:145` `images?: CardImageRef[]`；可选字段，不建索引、不动 DB 版本 |
| 6 | 成卡快照：存在性校验过滤，失效跳过不阻塞 | **PASS** | `cardService.ts:257-263` 循环 `loadImageRef ? await deps.loadImageRef(fileId) : true`，false 即跳过；`:385` 写入 `images`。`loadImageRef` 依赖声明 `:170-174`。候选确认路径 `confirmCandidate`（`:473-519`）经 `...current` 保留既有 `images`；候选卡在创建时已过校验，确认时不再重复读原件（快照语义） |
| 7 | 存在性校验注入：serviceRoot 经会话端口判非空 | **PASS** | `serviceRoot.ts:19` `loadImageRef: async (fileId) => Boolean(await indexedDbSessionPort.loadFile(fileId))`。`indexedDbSessionPort` 与 `store.ts` 使用同一单例（`indexedDbSession.ts`），无双实例漏读。未注入时降级默认=保留全部快照（非破坏性），浏览器接线恒注入；单测覆盖注入/未注入两路 |
| 8 | 引用计数（会话删除）：`deleteSession(id, preserveFileIds?)` | **PASS** | 端口签名 `ports.ts:28`；真 IDB `db.ts:194` 签名、`:206` 豁免 `!preserveFileIds?.has(id)`；内存 `memory.ts:53` 签名对齐；编排 `store.ts:537` 删会话前传 `referencedImageFileIds()`。豁免仅作用于「零会话引用」文件，仍被其他会话引用的文件按原计数保留 |
| 9 | 引用计数（历史导入替换）：`commitStaging(learningBatch?, preserveFileIds?)` | **PASS** | 端口 `ports.ts:41-45`；真 IDB `db.ts:303` 签名、`:356-372` 清库前游标读出 preserve 集旧原件 → `clear()` → 回写保留件 → 并入 `filesStaging`；内存 `memory.ts:93-108` 同语义；编排 `store.ts:438-444` preserve = 现存卡引用 + 导入批次卡 images 引用。顺序正确：先读后清，保留件不丢；事务作用域含 `files`/`filesStaging` |
| 10 | 引用集合查询：`listImageFileIds()` 含软删；`referencedImageFileIds()` 委托 | **PASS** | 端口 `cardPort.ts:259`；内存 `memoryCards.ts:134-142`、IDB `indexedDbCards.ts:169-179` 均遍历全量记录（软删仅置 `deletedAt`、记录物理保留，已核对两实现 `deleteCard/deleteCardsBySession` 为软删）；服务 `cardService.ts:217`、`:579-581` 委托端口 |
| 11 | 复习渲染：`useEffect`+`loadFile`→`createObjectURL`，卸载/换卡 revoke；缺失占位；旧卡兼容 | **PASS** | `CardsPanel.tsx:309-337` `useCardImages`（active 标志 + `Promise.all(pending)` 清理段 revoke `blob:` URL，生命周期同 `useFileView.ts`）；`:344` 接入；`:356-366` 渲染 `<img>` / 占位框；`images ?? []` 判空，旧卡无字段不崩。样式 `CardsPanel.module.css` `.cardImages/.cardImage/.cardImagePlaceholder` |
| 12 | 存量兼容：旧卡无 `images` = 无图；DB 不升版本、不建索引 | **PASS** | `db.ts` `DB_VERSION=12` 未变、无新 `createIndex`；`images` 为内嵌可选数组；渲染分支判空 |

### 3.1 引用计数专项核查（任务重点）

- **preserve 集只保护确有卡引用的文件**：`referencedImageFileIds()` 仅汇总 `cards.images[].fileId`；编排层再并入 `learningBatch.cards[].images`。未被任何卡引用的旧原件不进 preserve 集——探针对照项「非引用图 f2 随会话清理」实测通过（复跑 check `!fileIds.includes('f2')`）。
- **未引用文件仍正常清理**：`deleteSession` 零引用且不在 preserve 集则删；`commitStaging` 清库后仅回写 preserve 集，其余旧原件随 `clear()` 清除。
- **软删卡保守保留**：`listImageFileIds` 含软删记录（可恢复），其图片不随会话/导入替换误清。
- **导入回写不丢图**：`db.ts` 先游标读保留件入内存数组 → 再 `target.clear()` → 逐条 `put` 回写 → 合并暂存；同一 id 暂存件覆盖保留件为有意行为。事务失败 `abortTransaction` 回滚，不留半状态。

### 3.2 生命周期与 CSS 变量核查

- `useCardImages`：`images` 换卡/卸载时 `active=false`，pending 任务 resolve 后在清理段 revoke；未创建 URL 的分支不产生泄漏。依赖数组 `[images]`，卡片对象引用稳定，无多余重取。
- CSS 变量 `--dsw-alias-border-l2`、`--dsw-alias-label-secondary` 均在 `web/src/app/theme.css` 浅色（`:126`、`:147`）与深色（`:177`、`:198`）双套定义；无未定义 `dsw-alias` 变量。

## 4. 探针真实性审查（evaluate 用法分类）

### 4.1 允许的 evaluate 用法

| 位置 | 用途 | 判定 |
|---|---|---|
| `seedIntoIdb`（脚本 `:73-190`，`page.evaluate` 于 `:249`） | 种子数据准备：直接写 IDB 的 `files`/`sessions`/`sessionSummaries` | 符合 §12.3「evaluate 仅用于种子数据准备」 |
| `idbState()`（`:192-217`，`page.evaluate`） | 读取断言：回读 `files`/`cards`/`sessions` 供 check 比对 | 只读断言，允许 |
| `img.evaluate(el => ({naturalWidth, currentSrc}))`（`:307`、`:339`） | 读取 DOM 属性做断言 | 只读，允许 |

### 4.2 真实 UI 交互（Playwright 事件，非 evaluate 冒充）

| 关键步骤 | 脚本位置 | 真实链路 |
|---|---|---|
| 会话切换 | `openSession` `:284-287` 点会话行 | 真实 click |
| 手动成卡 | `:345` 点 `button[aria-label="存为卡片"]` | 走 App 既有手动成卡处理器 → `saveReplyAsCard` → `createManualCard`；成卡后从 IDB 读到带 `images` 的卡记录（check #2） |
| 复习图读取 | `reviewCardImg` `:303-312` 读 `[class*="face"] img` | 真实 DOM 图元素 |
| ZIP 导出下载 | `:368-373` `waitForEvent('download')` + 点「下载」 | 真实下载事件，落 `r1-roundtrip.zip` |
| 导入替换 | `:375` `setInputFiles(zipPath)` 真实文件选择；`:376` 点「确认导入」 | 真实 `<input type=file>` + 确认按钮 |
| 删会话 | `deleteSessionViaUi` `:314-323`：hover 行 → 点「更多」→ 点 menuitem「删除」→ 点确认「删除」 | 真实菜单删除 + 二次确认 |

- 未发现 `el.click()`、未发现 evaluate 直接调内部 store/service 假装 UI 操作；未使用 `work/cdp-*.mjs`（§12.3 已排除）。
- 结论：探针关键链路（成卡/复习/导出/导入/删会话）均为真实 UI 事件；evaluate 仅限种子与读取，**不存在「谎称纯 UI」**。

## 5. 截图审美门禁（本人逐张 Read PNG）

截图目录 `work/r1-evidence/shots/`，尺寸实测：5 张 390×844、2 张 1280×800。

| 文件 | 视口 | 视觉评价 |
|---|---|---|
| `shot1-chat-message-390.png` | 390×844 | 用户气泡内蓝色测试图清晰、圆角、不变形；问答文本正常；无横向溢出、无裂图 |
| `shot2-review-front-390.png` | 390×844 | 复习正面：题文在上，蓝色图含于卡片内，`max-height` 约束未撑破；「显示答案」按钮居图下；底部「忘记/困难/认识/轻松」等距不折行；图清晰不拉伸 |
| `shot3-review-back-390.png` | 390×844 | 翻面后答案文本「这是图片答案。」可读，图片仍完整可见；无重叠、无占位空框 |
| `shot4-after-import-390.png` | 390×844 | 导入往返后复习卡图片仍正常渲染（naturalWidth=160），无裂图/空图区 |
| `shot5-after-session-delete-390.png` | 390×844 | 删会话后复习页空态「当前没有待复习卡片。」；软删卡按既有行为隐藏，无残留裂图/空占位；布局干净 |
| `shot6-chat-message-1280.png` | 1280×800 | 桌面视口用户气泡蓝色图清晰，问答文本正常；三栏布局无横向滚动 |
| `shot7-review-front-1280.png` | 1280×800 | 右侧复习卡：题文 + 蓝色图 + 「显示答案」+ 评分按钮；图片含于卡片、不变形；左栏聊天原图同屏可见；无溢出 |

### 5.1 审美 Checklist（逐项打勾）

- [x] 图片真实可见、清晰、不变形（`object-fit: contain`，比例保持）
- [x] 图片不撑破卡片边界，四周留白均匀
- [x] 390px 下无横向溢出（探针 `measureOverflow` 两视口 diff 为空；截图复核一致）
- [x] 卡片排版不拥挤、不重叠；按钮与正文对齐，评分按钮等距不折行
- [x] 无裂图 / 占位空图区 / 模糊糊团
- [x] 配色克制（纯色测试图 + 既有卡片质感），无刺眼默认彩虹色
- [x] 深浅主题变量均有定义，对比清晰
- [x] 无 `pageerror`、无 console error（探针两视口 check 通过）

## 6. handoff 与证据边界核查

- `docs/handoff.md` §0.1 如实记录：271/0 单测、四门禁沙箱真实运行、探针真实 Chromium+真实 UI、壳门禁结果与 APK 落点；明确「待真机验证」三项（真机 WebView 图片 blob 读取渲染、删会话后图片持久化、壳内往返导入图片显示），并注明沙箱无头探针不能替代真机。
- 未宣称真机可用；未把新 R1 debug 包冒充 v0.2.7-preview 已验哈希（§1 既有 v0.2.7 发布结论段未被改动）。
- §0.1 未在文档内记录 APK 大小/哈希；哈希见 `r1-implementation-notes.md` §2.3，本人实测与之一致。
- 未覆盖回收站恢复链路 UI（已在 notes §3.2 / handoff §0.1 标注，不属 R1 范围）。

## 7. 凭据与提交卫生

- R1 改动/新增源码、测试、探针、文档无真实 Key、无 Bearer 长令牌、无私人路径/私人正文。
- 探针种子为合成标题（「图片问答 A」「对照会话 B」）与程序生成纯色 PNG，不含真人照片。
- `deliver/` 已 gitignore，APK 不进 Git；`work/r1-evidence/` 为运行产物。
- 本审核未做任何 `git add`/`commit`/`push`。

## 8. Must-fix（阻塞项）

无。零 must-fix。

## 9. Nits（非阻塞，不影响 PASS，留待后续增量酌情处理）

- **N1**：`useCardImages` 清理段未重置 `entries` 状态；快速换卡时旧图可能短暂保留至新 blob URL resolve 后被替换（旧 URL 已 revoke）。属瞬时体验，非泄漏。
- **N2**：真 IDB `deleteSession`/`commitStaging` preserve 路径无 `fake-indexeddb` 单测（仅内存端口夹具）；该路径由无头探针在真实 Chromium IndexedDB 覆盖。与既有 TD-001 测试方式一致，spec §4 R1 测试清单亦只要求内存夹具。
- **N3**：blob 缺失时的占位框（120×80 虚线框）无文字标签，未引入新 i18n 键；当前探针链路 blob 均加载成功，占位未在截图出现。后续若补占位文案需成对加 zh/en 键。
- **N4**：`loadImageRef` 以 `Boolean(blob)` 判存在，0 字节空 Blob 仍会被视为存在；现状附件均为非空图，影响可忽略。
