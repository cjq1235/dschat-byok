# R1（F3 图片成卡）实现说明与边界（供审核核对）

> 执行分支：`feat/r1-card-images`，基线 `49fa130`（基于 `docs/solidify-cards-export-plan`）。
> 本说明只记录实现映射、证据与取舍，**不构成自评 PASS**；独立审核 Agent 实跑门禁并看图后再下结论。

## 1. 规格工作项映射（执行计划 §4 #1–#12）

| # | 规格项 | 代码位置 |
|---|---|---|
| 1 | `RoundMessage` 加 `imageFiles?` / `svgContent?`（形状按 §2.2） | `web/src/learning/services/cardService.ts:80-89`（`RoundImageFile`、`imageFiles`、`svgContent`） |
| 2 | `EligibilityInput` 加 `hasImageContent` / `hasSvgContent`；`empty_text` 判定放宽；service 调用点填旗标 | `web/src/learning/services/cardEligibility.ts:23-25,74`；`web/src/learning/services/cardService.ts:240-241` |
| 3 | `learningHook.ts` 三处 RoundMessage 构造：question 侧从 `UserMessage.files` 过滤 `isImage` 映射三元组；reply 侧 R1 `svgContent` 恒 undefined | `web/src/services/chat/learningHook.ts:18-22`（`imageFilesOf`），`:63 / :118 / :160` |
| 4 | `FlashCard` 加 `images?: CardImageRef[]`（`cardPort.ts`） | `web/src/learning/ports/cardPort.ts:51-55,145` |
| 5 | 成卡快照带 `images`，经存在性校验过滤（失效 fileId 跳过不阻塞）；存在性校验经新注入依赖 `loadImageRef`；serviceRoot 用 `sessionPort.loadFile` 判非空；默认/内存端口兼容 | `web/src/learning/services/cardService.ts:174,257-262,385`；`web/src/learning/storage/serviceRoot.ts:19` |
| 6 | 手动与候选确认路径：`buildCard` 统一快照；`confirmCandidate` 经 `...current` 保留既有 `images`（未改确认路径） | `cardService.ts:257-262,385`；`confirmCandidate` 逻辑未动 |
| 7 | 引用计数：`deleteSession(id, preserveFileIds?)` 端口签名对齐；db.ts 判零处追加 preserve 豁免；编排层删会话前经 `cardService.referencedImageFileIds()` 传 preserve 集 | `web/src/services/storage/ports.ts:28`；`web/src/services/chat/db.ts:194,206`；`web/src/services/chat/store.ts:537`；内存端口 `web/src/services/storage/memory.ts:53` |
| 8 | `commitStaging(learningBatch?, preserveFileIds?)`：导入替换前收集现存卡 + 导入批次卡片引用的 fileId；db.ts 清库前回写 preserve 集中仍存在的旧原件，暂存原件随后并入；内存夹具同语义 | `ports.ts:45`；`db.ts:303,357-371`；`memory.ts:93-108`；编排 `store.ts:438-444` |
| 9 | `CardPort.listImageFileIds()` 扫全卡**含软删**；两个实现（内存 / IndexedDB）对齐；`cardService.referencedImageFileIds()` 委托端口 | `cardPort.ts:259`；`memoryCards.ts:134-142`；`indexedDbCards.ts:169-179`；`cardService.ts:217,579-581` |
| 10 | 复习渲染：`CardFace` 渲染 `card.images`，`useEffect` + `loadStoredFile` → `createObjectURL`，卸载/换卡 `revokeObjectURL`；blob 为空显示占位；旧卡无 `images` 判空兼容；DB 不升版本、不建索引；只改 CardFace 渲染区 | `web/src/components/learning/CardsPanel.tsx:309-337,344,357-368`；样式 `CardsPanel.module.css`（`.cardImages/.cardImage/.cardImagePlaceholder`） |
| 11 | 不做清单：未动 CSV 契约、半自动/自动判定规则、`visualRegistry`/`VIEW_KINDS`、运行时依赖、PNG 转换、jsdom 组件测试、壳 `saveBinaryFile` 桥 | ——（无对应改动） |
| 12 | 测试与证据：Node 纯函数/端口单测；Playwright 无头探针；截图两视口；壳门禁 | 见第 2、3 节 |

## 2. 门禁证据（沙箱真实运行）

### 2.1 Web 门禁（`wt-r1/web/`）

| 命令 | 退出码 | 结果 |
|---|---|---|
| `pnpm type`（`tsc -p tsconfig.json`） | 0 | 无类型错误 |
| `pnpm lint`（oxlint） | 0 | 0 warning / 0 error（216 文件） |
| `pnpm test`（`node:test`） | 0 | **271 通过 / 0 失败**（基线 260；新增 11 例） |
| `pnpm build`（rspack + licenses 归集） | 0 | 编译成功 |

新增/修改单测：
- `web/test/learningEligibility.test.ts`：纯图 / 纯 SVG / 图文混合不被 `empty_text` 拒；无旗标回归不变；图片旗标不绕过工具块/进行中门槛。
- `web/test/learningCardImages.test.ts`：手动快照保留、失效 fileId 跳过不阻塞、未注入校验依赖时兼容保留、纯图问题过门槛、候选确认保留 `images`、`listImageFileIds` 含软删、`referencedImageFileIds` 委托、`commitStaging` preserve 回写与清理、`deleteSession` 签名对齐。

### 2.2 Playwright 无头探针（真实 Chromium IndexedDB）

- 脚本：`work/r1-image-probe.mjs`；报告：`work/r1-evidence/probe-report.json`；截图：`work/r1-evidence/shots/`（7 张，390×844 与 1280×800）。
- 环境变量：`PLAYWRIGHT_PATH=/opt/vm/preinstall/npm-global/lib/node_modules`、`CHROMIUM_PATH=/usr/local/bin/chromium`（沿用 `work/_lib.mjs` 默认）。
- 真实 UI 交互：会话点击、`button[aria-label="存为卡片"]` 点击、侧栏/面板按钮点击、ZIP 下载事件、`input[type=file]` 真实上传、导入确认弹窗点击；未用 `el.click()`、未用 evaluate 触发 DOM click、未用 `work/cdp-*.mjs`。
- 断言（17 项全 PASS）：消息图 naturalWidth=160；卡快照带 f1 引用；复习 CardFace 图片 naturalWidth>0；ZIP 导出下载成功；导入往返后会话恢复、图片仍渲染；删会话 A 后 f1 保留、卡记录与图片引用保留（级联软删 `deletedAt` 已置位）；对照 f2 随会话清理、f1 仍在；两视口无横向溢出、无 pageerror、无 console error。

### 2.3 壳门禁（`wt-r1` 根目录）

| 命令 | 退出码 | 结果 |
|---|---|---|
| `bash work/sync-web-to-shell.sh` | 0 | 284 个文件同步到 `shell-android/app/src/main/assets/web/` |
| `node work/verify-shell-web.mjs` | 0 | assets 与 `web/dist` 哈希一致；许可证随产物分发 |
| `node --test work/verify-android-webview.mjs` | 0 | 7 例通过 |
| `source work/android-build-env.sh && cd shell-android && ./gradlew :app:assembleDebug :app:lintDebug --no-daemon` | 0 | BUILD SUCCESSFUL；lint 0 error / 1 既有 Warning（`SetJavaScriptEnabled`） |

- APK：`deliver/chat-app-debug.apk`（`deliver/` 已 gitignore，不进 Git）；**2,216,628 字节**；SHA256 `16d18b5338f6009418b8510746e0c1109f15f76fa26fab38806d884d68ccb8b5`。
- `aapt` 核验：`package=com.selfdeep.chat.debug`，versionName `0.2.7`；`apksigner` 为 Android Debug 证书。

## 3. 已知边界与取舍

1. **reply 侧 `svgContent` R1 恒 undefined**：`AssistantMessage` 尚无 `svgIllustration` 状态机字段（R2 接入）；本轮按 §13.1 预留字段但不提前实现 R2 状态机。
2. **删会话级联行为未改**：既有 `cascadeSessionCards` 将聊天衍生卡软删（可回收站恢复）；删会话后复习页隐藏软删卡。探针已核验卡记录、`images` 引用与原图 blob 均保留；回收站恢复链路 UI 不在 R1 范围。
3. **存在性校验默认值**：未注入 `loadImageRef` 时（单测夹具 / 兼容默认）不做存在性校验，沿用入参快照；浏览器接线经 `indexedDbSessionPort.loadFile` 判非空。
4. **导入替换 preserve 语义**：现存卡引用 + 导入批次卡片引用的 fileId 一并进 preserve 集；暂存原件同 id 覆盖回写后的保留原件。IndexedDB 真行为经无头探针覆盖；db.ts 无 `fake-indexeddb` 单测基建（沿用既有测试方式）。
5. **未升 DB 版本、未建索引**：`images` 为卡记录内嵌可选数组，旧卡判空兼容。
6. **待真机验证**（沙箱无头探针不能替代）：真机 WebView 图片 blob 读取与渲染、删会话后图片持久化、壳内导入往返后的图片显示；真机项一律标「待真机验证」，不宣称真机通过。

## 4. 未触碰的相邻范围（供审核确认）

- CSV 导出/导入契约、卡片 AI 生成/挖空判定、`visualRegistry` / `VIEW_KINDS`、搜索来源卡片结构、学习工作区问答链路。
- R3 apkg 导出菜单（管理页）、R2 SVG 图解状态机与渲染、R4/R5 调度与后台执行者。
- 无新增运行时依赖；无新 i18n 文案（占位为空态容器，未引入新键）。
