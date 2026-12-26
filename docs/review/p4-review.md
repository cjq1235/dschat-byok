# P4 功能完整性收口独立复核报告（第九轮）

- 复核对象根：`/home/user/Doubao/chats/729305557991426/chat-app/`
- 复核角色：独立审核 agent，只审不改；未修改 `web/` 产品源码、壳工程源码、`work/` 验收脚本与方案文档结论；未读取/打印/复述任何 Key 取值；反证样例临时改动后已还原，工程内无遗留临时文件。
- 复核日期：2026-12-25
- 复核方式：功能矩阵逐项对照源码接线与基线 diff；`pnpm test` 全量实跑 + 新增用例反证（临时改断言→失败→还原）；type/lint/build/verify/探针/L2/L3/L4 独立重跑；APK 解包与 `dist/` 逐文件 sha256 比对；文档计数、债登记、待拍板口径逐条核对。
- 对照前序：`docs/review/p3-r1-review.md`、`p3-r1-1-review.md`；本轮进度见 `docs/progress.md`（2026-12-25 P4 段、ADR-005 草案段）。

---

## 1. 总体结论

**APPROVE（P4 功能完整性收口放行；ADR-005 五项路线草案仍待本轮审核结论之外的定稿流程，不阻塞本轮 P4 收口）。**

一句话理由：功能矩阵标注与源码接线逐项核对一致、未把界面存在写成 E2E 通过；新增 `view.test.ts` 4 例真实有效（反证可失败、还原后 50 例全过）；type/lint/build/verify/探针/L2/L3/L4 门禁与泄漏扫描、APK 哈希一致性全部独立复跑通过；文档计数、债登记与待验口径一致，无越层、无凭据落盘、无夸大真机结论。

---

## 2. 按复核要点逐条判定

### 要点 1 — 功能矩阵真实性：**PASS（含 1 条观察项）**

**矩阵四态纪律核对**

- 图例口径（`feature-matrix.md:6-15`）：界面存在 / 事件已处理 / 服务端已支持 / 端到端验证；E2E 只认沙箱 Chromium 内真实链路，真机一律标待验。矩阵中 L2/L3/L4/探针未走到的路径均标 ❎ 或 ⚠️ 并注明「探针未走该路径」，未标记为 ✅ 通过。
- 抽查 E2E ✅ 项与既有证据对应：§1 新建会话（L2 首页/对话页走通）、§2 Markdown（探针回流成段显示）、§7 开关持久化/主题/语言/localStorage（L2/L4 可见 + 存储单测）；其余未触发链路（改名/删除/分支/附件/语音/导入导出/搜索挂载等）均标 ❎。

**源码接线抽查（矩阵引用位置逐一落地）**

| 矩阵条目 | 源码依据 | 判定 |
|---|---|---|
| 会话新建/切换/改名/删除/停止/续写/重生成/编辑 | `store.ts:442/449/458/483/541/620/646/690` `newChat/selectSession/renameSession/removeSession/stopReply/regenerateReply/continueReply/editMessage` | ✅ |
| 清空全部会话 | `backup.ts:55` `clearHistory()` → `replaceHistory` 空暂存 | ✅ |
| 草稿仅内存态 | `drafts.ts` `useDrafts` zustand `Map` 内存态，注释「草稿只保存在本次页面的内存中」 | ✅ 与 §1 草稿 ⚠️/❎ 一致 |
| 工具常开/搜索条件声明 | `store.ts:58-63` `serverTools`：`deepseek_read_url` 恒声明，`deepseek_web_search` 随 `search` 开关 | ✅ |
| 标题自动生成 | `store.ts:1025` `title: { enabled: true }` | ✅ |
| 事件种类/动作归一 | `parseEvent.ts:54/68/69/74/87/118`：`search/deep_search/read_link/image_search/deep_image_search`、`search/open_page/read_link/find_in_page` | ✅ |
| 附件 purpose 归类 | `attachments.ts:36-40` `getUploadPurpose`：`rich_layout_recognition` / `user_data` | ✅ |
| ASR/TTS 协议 | `api/speech.ts:25/56` `/v1/tools/asr`、`/v1/tools/tts` | ✅ |
| 设置项编排 | `settings.ts:93/97/102/106/114/118` `setLocale/setLocation/setThemePreference/setTtsVoice/setThinking/setSearch` | ✅ |
| 23 个被引用组件 | `Sider/SessionItem/MobileHeader/CollapsedSider/BranchSwitcher/UserMessage/AssistantMessage/ChatInput/VoiceButton/ReadAloudButton/FileCard/MessageFile/DraftAttachments/Spectrum/SourceCard/SearchPanel/CitationLink/Markdown/CodeBlock/MathFormula/MermaidDiagram/Link/ApiKeyField/ReplyArea` 全部落盘 | ✅ |
| 正文图片不内嵌 | `markdown/Link.tsx:49` `ImageAsLink` 仅渲染指向图片地址的链接文字，无 `<img>` | ✅ 与 §3 ⚠️ 一致 |
| 图搜图片裁剪 | `image_url` 仅保存不展示（TD-002），矩阵 §4 如实标注 | ✅ |

**基线比对**

- `diff -rq` 基线 `chat-demo/src` 与 `web/src`：**基线侧无「Only in」缺失文件**；当前侧新增仅 P1 收口模块（`services/adapters`、`services/settings`、`services/storage`、`speech/asr.ts`、`speech/tts.ts`）；改动文件即前序已复核的 P1 分层收口集合（errors 下沉、存储端口、TTS/ASR 编排、可见性适配、设置/附件/归档/Store 编排），与矩阵 §8.1「纯分层收口、未改变对外行为」一致。

**观察项**

- §7「思考/搜索开关持久化、主题、语言、localStorage」标 E2E ✅，其证据为存储层单测 + L2/L4 界面可见，未见专门的「写入→刷新→读回」持久化往返探针；标注可接受，后续如补持久化回归可把证据链收紧。

### 要点 2 — 新增 view.test.ts 有效性：**PASS**

**全量实跑**

- `pnpm test`：`# tests 50 / # pass 50 / # fail 0`，退出码 0。
- 逐文件 `test()` 块计数：branches 5、errors 6、historySchema 3、parseEvent 5、reply 10、sse 6、storage 3、structure 4、utils 4、**view 4**，合计 50，与自述一致。
- 无 `test.skip / test.only` 等跳过或独占标记。

**4 例与被测模块对应关系**

| 用例（`view.test.ts`） | 被测 `view.ts` 依据 | 判定 |
|---|---|---|
| 来源按首次出现编号、同 URL 只登记一次 | `SourceRegistry`（`view.ts:109-151`）`byUrl` 去重、`index = list.length + 1` | ✅ |
| 正文引用角标映射到来源编号 | `joinTextBlocks`（`:158-181`）`registry.add` → `[citation:N]` 注入 | ✅ |
| 非 http/https 链接不登记 | `registry.add` 先过 `isWebUrl`（`utils/url.ts` 仅放行 `http:/https:`）；`javascript:`/`file:` 返回 null | ✅ |
| 深度搜索/图搜种类归类 | `isDeepSearchKind`（`:33-34`）、`isImageSearchKind`（`:36-37`） | ✅ |

**反证（变异校验）**

- 临时把「非 http/https 链接」用例断言 `sources.length, 0` 改为 `1`，单跑 `view.test.ts`：`not ok 3`，`AssertionError expected: 1, actual: 0`，4 例中 3 过 1 败，退出码 1；确认断言非空转。
- 还原备份后复跑：4 例全过，退出码 0；`diff` 确认文件与备份一致，临时文件已清除。

### 要点 3 — 门禁与 APK 一致性：**PASS**

**门禁独立重跑**

| 门禁 | 命令 | 实测 | 自述 | 判定 |
|---|---|---|---|---|
| 类型检查 | `pnpm type` | 退出码 0，无类型报错 | type 0 | 一致 |
| 代码检查 | `pnpm lint` | 0 warning / 0 error，**141 文件** | 0/0，141 文件 | 一致 |
| 生产构建 | `pnpm build` | 退出码 0，Rspack 8.89s；`dist/` **153 文件、4,403,283 字节**（文件字节长之和；`du -sb` 块分配口径 4,431,955） | 153 / 4,403,283 | 一致 |
| 单测 | `pnpm test` | 50 过 / 0 失败，退出码 0 | 50 过 | 一致 |
| 壳产物一致性 | `node work/verify-shell-web.mjs` | `dist 153 / assets 153`，`VERIFY_OK`，缺失/多出/不一致均 0 | VERIFY_OK | 一致 |
| 真实对话探针 | `node work/p0-real-turn.mjs` | `OUTCOME=done`，98 字，200，`text/event-stream`，7,376 字节 / 118 帧，`JS_ERRORS=[]`，退出码 0 | done / 200 / 空错误 | 闭环信号一致，字数/字节/帧自然波动 |
| L2 冒烟 | `node work/smoke.mjs` | 6 视图 pageerror 0、consoleError 0、overflow 全 false，`L2_OK: PASS` | 6 视图 PASS | 一致 |
| L3 真实回归 | `node work/real-regression.mjs` | T1 82 字 / 200 / 6,555B / 104 帧；T2 231 字 / 200 / 12,730B / 210 帧；两轮 citations=0、sourceCards=0，`L3_OK: PASS（沙箱内，真机待验）` | 两轮 done/200 | 一致；未回源如实记 0 |
| L4 窄屏截图 | `node work/shots.mjs` | 4 张未压缩 PNG（780×1688，DSF=2），overflow 全 false，pageerror/console error 0，`L4_OK: PASS`；`manifest.json` 与文件名/尺寸对应 | 4 图无溢出 | 一致 |

**泄漏扫描**

- `web/dist/`：`/home/user`、`.claude`、`settings.json`、`ANTHROPIC_AUTH_TOKEN`、长串 `sk-`（≥16 字符）、`Bearer <令牌>` 均 **0 命中**；短 `sk-` 命中为 CSS Module 类名/哈希（`sk-checkbox/sk-line/sk-list-item/sk-type/sk-ac14ac/sk-_4f2ab/sk-_85c1b`），逐一甄别非 Key。
- 壳源码：长 `sk-`、`/home/user`、`.claude` 0 命中；`addJavascriptInterface` **0 处**。
- `work/` 脚本无硬编码令牌；`.claude/settings.json` 仅运行时按名读取，Key 不落盘。

**APK 一致性（支撑「沿用现有包、未重出包」）**

- 现有 `deliver/chat-app-debug.apk`：2,072,732 字节，sha256 `be840813d14fe7653e7c8b9c451dc9af00b8291e753bf31c8ff1b33f829a81b9`，与自述一致。
- 解包 `assets/web` **153 文件**，与本轮重建后的 `web/dist/` 逐文件 sha256 比对 `diff` 为空，**字节级完全一致**；APK 内同样无 `/home/user`、`.claude`、令牌、长 `sk-` 命中。
- 本轮 `web/src` 无产品源码改动（仅新增 `web/test/view.test.ts` 与文档），壳配置未动，沿用既有 APK 成立。

### 要点 4 — 文档与债登记：**PASS**

- **计数一致性**：`plan.md:13/23/32`、`progress.md` P4 段均记 50 例（view 4）；`tech-debt.md` TD-001 记「50 例」；历史流水行（P3 阶段 46 例）保留为历史记录，非当前状态误记。
- **债登记**：TD-009/010/011/015/016/017 均在册；**TD-017**（草稿仅内存 `useDrafts`，文本持久化属待拍板取舍，附件 `File` 不可序列化）描述与 `drafts.ts` 现状一致；TD-002（图搜图片墙条件性补做）、TD-006（技术栈）、TD-014（壳身份占位）已按 ADR-005 草案口径更新，均标注「草案待审核、壳代码尚未替换」。
- **待拍板口径**：ADR-005 五项（路线/平台/产品名包名/协议通道/功能取舍）全部标「草案待审核」；ADR-001「已采纳 A」结论旁注明随 ADR-005 提交审核、尚未独立复核通过；壳 `applicationId` 仍为 `com.self.chatapp.placeholder`、versionName `0.1.0-placeholder`，未落地新命名。
- **真机口径**：`plan.md`、`progress.md`、`feature-matrix.md` 中 TD-003/004/004a/013 均标待真机/待外部环境，沙箱结果未顶替真机通过；无夸大表述。

---

## 3. 返工 / 缺口清单

无返工项，无 INCOMPLETE 级缺口。本轮未发现越层依赖、不可测原生栈进入主路径、凭据落盘、产物泄漏或文档夸大。

---

## 4. 待拍板 / 待审核项核对表

| # | 事项 | 当前状态 | 复核结论 |
|---|---|---|---|
| 1 | 技术路线：A 复用 chat-demo / B 原生重写（草案推荐 A，B 存档备选） | 草案待审核 | `decisions.md` ADR-005 决策 1 + 汇总表「草案待审核」；未据此改壳代码 ✅ |
| 2 | 目标平台：Android APK 为主 + 同产物浏览器，不做原生桌面/iOS 壳 | 草案待审核 | ADR-005 决策 2；浏览器链路沙箱已验，WebView/CORS 仍标待真机 ✅ |
| 3 | 产品名 / 包名：DeepChat / `com.selfdeep.chat`，debug 保留 `.debug` 后缀 | 草案待审核（壳未替换） | ADR-005 决策 3；`build.gradle` 仍为 `com.self.chatapp.placeholder` ✅ |
| 4 | 协议通道：Anthropic 兼容线默认，可选 OpenAI `/v1/chat/completions` Provider，显式切换、凭据隔离 | 草案待审核；OpenAI 线本轮未实现 | ADR-005 决策 4；风控约束（禁自动切换/凭据不混用）已写明 ✅ |
| 5 | 功能取舍：保留 ASR/TTS/附件/历史 ZIP；图搜图片墙条件性补做；正文图片维持链接 | 草案待审核；本轮均不实现 | ADR-005 决策 5；TD-002/017 指向该取舍 ✅ |

---

## 5. 观察项

- L3 两轮 citations / 来源卡片均为 0（模型当次未回源），搜索面板、来源卡片、引用角标的端到端挂载仍需后续回源场景或真机回归复核；矩阵 §4 已如实标注。
- §7 设置持久化/主题/语言的 E2E ✅ 证据为存储单测 + L2/L4 界面可见，缺专门持久化往返探针（见要点 1 观察项）。
- 探针字数/字节/事件帧随模型当次响应自然波动，复核以闭环信号（done / 200 / text-event-stream / JS_ERRORS 空）为准。
- 遗留待办（只登记未实现）：TD-009 LICENSE 聚合、TD-010 模型/系统提示/审核等级配置化、TD-011 rAF 调度端口、TD-015 响应片段留存、TD-017 草稿持久化评估；ADR-005 后续实施清单（壳改名、Provider 扩展、图搜图片墙、真机方案）均未在本轮执行。
- 本地无 jsdom、无 KVM/模拟器，按既有 rubric 不计 FAIL；组件层单测（TD-001）、真机 WebView 差异（TD-004）、后台续流（TD-004a）、`file://`/自定义 origin CORS 与存储（TD-003）仍随债册待外部环境闭环。
- 本轮审核仅由脚本重新生成 `work/shots/` 4 张 PNG 与 `manifest.json`；反证变异在 `web/test/view.test.ts` 上临时进行并已还原，工程内无其他临时测试文件。
