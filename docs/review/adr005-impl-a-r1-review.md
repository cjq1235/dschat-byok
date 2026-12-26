# ADR-005 增量 A 返工复核报告（第十二轮）

- 复核对象根：`/home/user/Doubao/chats/729305557991426/chat-app/`
- 复核角色：独立审核 agent，只读不改；未修改产品源码、壳配置、运行产物与方案文档结论；未读取 / 打印 / 复述任何 Key 取值；反证样例验完已还原并 `diff` 校验，工程内未留临时文件。
- 复核日期：2026-12-25
- 复核范围：上一轮 `adr005-impl-a-review.md` 列出的 M1（OpenAI 通道附件阻断）、L1（搜索开关门禁）、L2（文档回填）。已 PASS 的主干项仅做必要回归，未全面重跑。
- 对照基线：`docs/review/adr005-impl-a-review.md` M1/L1/L2 返工项；`decisions.md` ADR-005、`architecture.md` §2.3.1、`tech-debt.md`、`progress.md` 2026-12-25 返工段。

---

## 1. 总体结论

**APPROVE（增量 A 放行，可进增量 B：清剩余技术债 + 真机方案固化 + 最终交付）。**

一句话理由：M1 附件阻断已在入口、编排、历史补传三层全部短路，粘贴/拖拽/补传路径均不触发 Files 编排，无"先请求后丢弃"；L1 搜索开关随 `tools` 能力禁用并有提示；71 例单测实跑通过且反证有效；APK 身份、哈希一致性与文档回填均复核通过，仅剩 1 处低severity累计计数待更新。

---

## 2. 按复核要点逐条判定

### 要点 1 — M1 附件阻断（入口 + 编排 + 补传双层短路）：**PASS**

**入口层（`ChatInput.tsx`）**
- `acceptFiles()`（`ChatInput.tsx:82-98`）：`!filesSupported` 时先弹 `attachmentsUnsupportedChannel` 提示并返回，早于 `ensureApiKey()` 与 `addDraftFiles()`，不进入上传编排。
- 纸夹按钮（`:261-268`）：`disabled={importingHistory || !filesSupported}`，tooltip 随能力切换；`onClick` 二次 `filesSupported &&` 守卫。
- 三条入口同漏斗：按钮选择（`:275-278`）、粘贴（`:205-211`）、拖拽（`:118` `useFileDrop(acceptFiles)`；`DragMask.tsx:36-43` drop 回传同一 `acceptFiles`），无第二条直传路径。
- 重试入口 `retryFile`（`:99-109`）：`!filesSupported` 直接返回，不调 `retryDraftAttachment`。

**编排层（`drafts.ts`）**
- `addDraftFiles()`（`drafts.ts:66-93`）：`filesSupported()`（`:62-63`，取 `capabilitiesFor(provider).files`）短路在 `validateFiles`、挂草稿、`upload()` 之前；返回 `attachmentsUnsupportedChannel`，不把附件写入草稿。
- `retryDraftAttachment()`（`:95-108`）：`filesSupported()` 短路在查找草稿附件与 `upload()` 之前，补传不触发编排。

**补传兜底（`store.ts`）**
- `ensureServerId()`（`store.ts:788-805`）：`!activeProvider().capabilities.files` 时返回 `null`，早于 `sessionPort.loadFile()` 与 `uploadAttachment()`；`prepareFiles()`（`:829-843`）能力不足时仅清空快照 `serverId` 并提前返回，不补传、不跨通道发文件请求。
- 全量 grep 确认 `addDraftFiles` / `retryDraftAttachment` / `uploadAttachment` 仅上述受控路径调用；`attachments.ts` 内 `enqueueUpload` 只能经 `uploadAttachment` 到达。
- 结论：OpenAI 线 `files=false` 下不存在"先发 Files 请求再丢弃"的路径；Anthropic 线 `files=true` 回归由单测锁定（见要点 2）✅。

### 要点 2 — 新增单测有效性：**PASS**

- 命令 `pnpm test`：`# tests 71 / # pass 71 / # fail 0`（4189ms）。逐文件计数：attachmentsGate 5、branches 5、errors 6、historySchema 3、parseEvent 5、providersCodec 5、providersConfig 6、reply 10、settingsIsolation 4、sse 6、storage 3、structure 5、utils 4、view 4，合计 71，与自述一致。
- `attachmentsGate.test.ts` 5 例：
  1. OpenAI 线 `addDraftFiles` 拒绝、草稿为空、`useUploads.tasks` 为空；
  2. 粘贴/拖拽同一漏斗（两文件）同样 0 次编排；
  3. 预置草稿附件后 `retryDraftAttachment` 补传短路，`tasks` 为空；
  4. Anthropic 线 `files=true` 回归：`addDraftFiles` 返回 `null`，注册 1 个 `uploading` 任务；
  5. 清理并恢复默认 Anthropic 通道。
- 接缝说明（`:15-20`）：`uploadAttachment` 是唯一向 `useUploads.tasks` 写 `uploading` 记录的地方，任务记录为空即证明编排 0 次调用、未进入 `enqueueUpload → uploadFile`；断言对照真实任务状态，非空转。
- 反证：临时把 `drafts.ts` 两处 `filesSupported()` 短路改为 `if (false)`，单跑预期失败——实测 `# pass 68 / # fail 3`（加入 ×2、补传 ×1）；还原后 `diff` 干净、`# pass 71 / # fail 0`。断言有效 ✅。

### 要点 3 — L1 搜索开关门禁：**PASS**

- 开关（`ChatInput.tsx:233-245`）：`disabled={!toolsSupported}`，`onClick={() => toolsSupported && setSearch(!search)}`；不支持通道 tooltip 为 `searchUnsupportedChannel`（`:233`），提示切回 Anthropic。
- 请求侧兜底：`store.ts:1040` `serverTools(initial.search ?? false, active.capabilities.tools)`；`serverTools()`（`store.ts:52-60`）`toolsEnabled=false` 时返回 `[]`，OpenAI 线请求体不携带联网/读链工具。
- 全量 grep `setSearch`：仅 `ChatInput.tsx:240` 写入，无其他绕过入口；i18n 双语文案 `zh.ts:185` / `en.ts:194` 已补齐 ✅。

### 要点 4 — APK 与文档回填：**PASS（1 处低severity计数观察项）**

**门禁实跑**
- `pnpm type` 退出码 0，无类型报错；`pnpm lint` `0 warnings / 0 errors（150 文件）`；`pnpm build` 成功，dist 153 文件、`du -sb` 4,444,326 字节；`verify-shell-web.mjs` `VERIFY_OK` 153/153；默认线探针 `OUTCOME: done`、94 字、200、`text/event-stream`、`JS_ERRORS: []`。
- L2 `smoke.mjs`：6 视图 `pageerror=0 / consoleError=0 / overflow=false`，`L2_OK: PASS`；L4 `shots.mjs`：4 张 PNG `780×1688`、`overflow=false`，`L4_OK: PASS`。

**APK 核验**
- `deliver/chat-app-debug.apk`：2,076,732 字节，`sha256 9619169146b743998ce6a8d67322ead349c26f3087706e2ef21d586abed91dac`。
- `aapt2 dump badging`：`com.selfdeep.chat.debug`，`versionCode 3`，`versionName 0.2.1`，`application-label:'DeepChat'`，`launchable-activity: com.selfdeep.chat.MainActivity`，权限仅 `INTERNET`、`ACCESS_NETWORK_STATE`。
- 解包比对：`assets/web` 153 文件，与 `web/dist` `missing=0 / mismatch=0 / extra=0`；泄漏扫描无 `sk-` 长串、无 `Bearer` 长令牌、无 `/home/user`、无 `.claude`、无 `settings.json` 命中。
- 旧占位包 `work/archive/chat-app-debug-placeholder-old.apk`（2,072,732 字节，`be840813…`）存在未动 ✅。

**文档回填**
- `feature-matrix.md`：§4 搜索开关补 `tools=false` 禁用提示；§6 附件两行补 M1 门禁说明（`:78-79`）；§7 补 API 通道、分通道模型、系统提示、审核等级、端点/额外头设置行（`:91-95`）；§8.2 TD-010 改为"部分闭环"（`:118`）。
- `plan.md:41-47` 补增量 A 落地段（71 例、Provider 端口、壳身份 v3/0.2.1、能力门禁）；`decisions.md:112`、`architecture.md:65` 对齐"入口 + 编排 + 补传短路，不先请求后丢弃"措辞；`progress.md:318-354` 返工段门禁/APK 记录与实跑一致；TD-010 部分闭环、TD-014 真机待验未夸大；TD-003/004/004a/013 仍标待真机。

---

## 3. 返工 / 缺口清单（按严重度排序）

本轮无中/高severity返工项。

### L1（低）TD-001 累计单测计数未同步
- 位置：`docs/tech-debt.md:7` TD-001 描述仍写"…等 66 例"，当前累计为 71 例（本轮新增 `attachmentsGate.test.ts` 5 例）。
- 建议：更新为 71 例；不影响产品行为与验收结论。

### 沿用前序边界（增量 B / 真机，非本轮缺口）
- 图搜图片墙（TD-002）、LICENSE 聚合（TD-009）、rAF/SchedulerPort（TD-011）、探针片段留存（TD-015）、草稿持久化评估（TD-017）；审核等级多档、OpenAI 线工具执行、自定义 baseUrl 下 Files 端点跟随、自定义模型名输入。
- 真机/WebView：fetch/ReadableStream/存储、录音与音频播放、后台冻结与 SSE 续流、`file://`/自定义 origin CORS、安装启动（TD-003/004/004a/013），沙箱结果不顶替真机通过。

---

## 4. 观察项

- **O1**：OpenAI 线 200 回流本轮仍未独立复跑（`work/` 无留存探针脚本）；编解码由 `providersCodec.test.ts` 覆盖。建议增量 B 补一条可复跑 OpenAI 最小探针并留脚本与结果记录。
- **O2**：`attachmentsGate` 第 4 例（Anthropic 回归）以任务记录 `uploading` 为编排接缝证据；Node 环境不发真实 Files 请求，占位 `__API_ORIGIN__` 不参与断言。
- **O3**：本轮复测由门禁脚本重新生成 `work/shots/` 4 张 PNG 与 manifest；未复用过期截图。
- **O4**：包名变更即新应用，旧占位包本地 IndexedDB/localStorage 不自动迁移（`decisions.md:98`、TD-014 已注明）；保留历史应先走导出 ZIP。
- **O5**：TD-010 部分闭环——审核等级下拉仅 `high` 单项接线，其余等级与自定义模型名留后续，文档未表述为已全量配置化。
