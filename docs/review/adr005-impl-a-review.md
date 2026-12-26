# ADR-005 增量 A 落地独立复核报告（第十一轮）

- 复核对象根：`/home/user/Doubao/chats/729305557991426/chat-app/`
- 复核角色：独立审核 agent，只读不改；未修改产品源码、壳配置、运行产物与方案文档结论；未读取 / 打印 / 复述任何 Key 取值；反证样例验完已还原并 `diff` 校验，工程内未留临时文件。
- 复核日期：2026-12-25
- 复核范围：增量 A —— 壳身份替换（DeepChat / `com.selfdeep.chat`）、Provider 端口抽象 + 可选 OpenAI 兼容线、设置配置化（TD-010 部分闭环）。门禁全部独立实跑，未采信自述。
- 对照基线：`docs/decisions.md` ADR-005、`docs/architecture.md` §2.3.1、`docs/tech-debt.md`、`docs/progress.md` 2026-12-25 增量 A 段；前序复核 `p4-review.md`、`adr005-review.md`。

---

## 1. 总体结论

**REWORK（增量 A 主干架构、凭据隔离、门禁、壳身份与 APK 一致性均通过；但 OpenAI 通道附件上传未在入口/发起层阻断，违反"files=false 不静默跨通道发起附件请求"边界，需返工后再进增量 B）。**

一句话理由：Provider 端口抽象、两通道凭据隔离、禁自动换道、66 例单测、壳身份与 APK 哈希一致性等主干项经实跑全部成立；唯一实质问题是 OpenAI 线 `files=false` 时附件入口未禁用、选文件即向 Anthropic Files 端点发起上传请求（语音、联网工具两条边界已正确收口），属明确边界缺口；另有若干文档回填不齐的低severity项。

---

## 2. 按复核要点逐条判定

### 要点 1 — Provider 抽象与默认线回归：**PASS（含 1 条观察项）**

**端口抽象**
- 依据：`web/src/services/providers/index.ts:35-49` 门面 `streamActiveMessage` 按活动通道分流，上层只消费统一内部 `CreateMessageRequest` / `MessageStreamEvent`；`index.ts:28-32` `activeProvider()` 纯选择，不发请求。
- 编解码纯函数收口在 `openaiCodec.ts`（请求组装 `toOpenaiMessages`/`buildOpenaiRequest`、帧归一 `openaiFrameToEvents`）；网络编排 `openai.ts:22-75`；不触碰 DOM/存储。结构测试 `structure.test.ts:132-147` 固化 `providers/` 不反向依赖 `components/`/`app/`。
- 默认 Anthropic 线复用现有 `api/client.ts` + `parseEvent.ts`：`client.ts:137-143` `streamMessage` 仅新增可选 `options`（baseUrl/extraHeaders），缺省仍走 `API_ORIGIN`，`x-api-key` 与 `/anthropic/v1/messages` 协议路径未变。

**默认线真实探针（独立复跑）**
- 命令 `node work/p0-real-turn.mjs`：`OUTCOME: done`，回流 88 字，API 200、`text/event-stream`，`JS_ERRORS: []`，无 notice。
- L2 `node work/smoke.mjs`：6 视图 `pageerror=0 / consoleError=0 / overflow=false`，`L2_OK: PASS`。
- L3 `node work/real-regression.mjs`：T1 89 字、T2 276 字，均 `done / 200 / text/event-stream`，`pageerror: 0 consoleError: 0`，`L3_OK: PASS（沙箱 Chromium 内，真机 WebView 待验）`。
- L4 `node work/shots.mjs`：4 张 PNG `780×1688`，`overflow=false`，`L4_OK: PASS`。
- 判定：默认主路径行为未被 OpenAI 线改动，回归成立 ✅。

**观察项 O1**：OpenAI 线"最小流式对话 200 回流"为自述记录（`decisions.md:113`），`work/` 未留存可复跑的 OpenAI 探针脚本，本轮未能独立复跑；OpenAI 帧编解码由 `providersCodec.test.ts` 5 例覆盖（见要点 4）。建议增量 B 补一条可复跑 OpenAI 最小探针并留脚本。

### 要点 2 — 凭据隔离与禁自动切换：**PASS**

- 隔离键：`web/src/services/settings.ts:45-66` 两通道独立键——`chat-demo:api-key-anthropic` / `chat-demo:api-key-openai`，端点、模型、额外头分别持久化；`channelState()`（`settings.ts:190-197`）按通道取配置，互不继承。
- 旧键迁移：`settings.ts:119-126` 旧 `chat-demo:api-key` 一次性迁入 Anthropic 通道键后清除，不丢现有 Key；Anthropic 键已存在时不覆盖。
- 显式切换：`setProvider()`（`settings.ts:199-209`）仅镜像当前通道 Key，不继承另一通道凭据；`setChannelApiKey/Model/BaseUrl/Headers`（`settings.ts:211-254`）按通道写入。
- 禁自动切换：`index.ts:39-48`、`52-62`、`68-78` 每条路由只走活动通道；全量 grep `fallback / retry / streamMessage / streamOpenai / verifyApiKey / verifyOpenai` 未见跨通道回退或重试分支（`retrySaveSessions`/`retryUpload` 为持久化/同通道上传重试，与通道切换无关）。
- 单测反证：`settingsIsolation.test.ts` 4 例覆盖迁移、四元组隔离、默认值、显式切换镜像；临时把 `state.apiKey` 断言改为 `WRONG-KEY` 后单跑预期失败（`# fail 2 / # pass 64`），还原后 `diff` 干净、`# pass 66 / # fail 0`。断言非空转 ✅。

### 要点 3 — 能力边界不静默降级：**FAIL（1 项中severity缺口，语音/工具已收口）**

**已正确收口**
- 语音（ASR/TTS）：`useVoiceInput.ts:101` 与 `:158` 按 `capabilities.speech` 门禁，VoiceButton `disabled={!voice.available}`；`readAloud.ts:91-94` 朗读前校验 `capabilities.speech`，不支持时返回 `protocol` 错误，不发 TTS 请求。
- 联网工具：`store.ts:1040` `serverTools(initial.search ?? false, active.capabilities.tools)`；`serverTools()`（`store.ts:52-60`）`toolsEnabled=false` 时返回 `[]`，OpenAI 线请求体不携带 `deepseek_web_search` / `deepseek_read_url`。
- 能力声明：`config.ts:106-124` Anthropic `{files,speech,tools}` 全 true，OpenAI 三者全 false；`capabilitiesFor()` 选择器无分支遗漏。

**缺口（M1）——附件上传未在入口/发起层阻断**
- 现象：OpenAI 线 `files=false` 时，文件选择入口仍可用，选中文件即触发 Files 上传，请求打到默认 Anthropic Files 端点，未按通道裁剪、未携带通道 baseUrl/额外头；发送时 `prepareFiles`（`store.ts:830-842`）虽把 `serverId` 清空使附件不进入请求，但上传请求在此之前已经发起。
- 调用链证据：
  - `ChatInput.tsx:77-82` `acceptFiles()` 仅校验非空 Key 与导入中，未读 `capabilities.files`；纸夹按钮 `disabled={importingHistory}`（`ChatInput.tsx:247`），未随能力禁用。
  - `drafts.ts:60-75` `addDraftFiles()` 校验后即 `added.forEach(upload(...))`；`drafts.ts:55-57` `upload()` → `uploadAttachment()`，全程无能力门禁。
  - `attachments.ts:124-141` `enqueueUpload()` → `uploadFile(apiKey, ...)` 未传 `options`；`client.ts:97-107` `uploadFile` 缺省走 `API_ORIGIN/anthropic/v1/files`，OpenAI 通道配置的 baseUrl/额外头被忽略。
  - 历史附件补传路径 `store.ts:800` 同样不带通道 options。
- 对照约束：`decisions.md:112`、`architecture.md:65` 写明"Files 上传…在 OpenAI 通道下不静默跨通道发起"；当前代码在发起层不满足该表述。
- 风险定性：不是自动换道、不是 Key 混用；但在用户配置第三方 OpenAI 兼容端点时，附件会被发到错误的 Files 端点，形成跨通道请求，与 ADR-005 决策 4 的风控边界不符。

**低severity（L1）——搜索开关 UI 未随能力禁用**
- 现象：OpenAI 线 `tools=false` 时，联网搜索开关在 `ChatInput.tsx:219-226` 仍可开启；请求侧已被 `serverTools` 裁空、无偷发，仅 UI 一致性问题。

### 要点 4 — 单测有效性：**PASS**

- 命令 `pnpm test`：`# tests 66 / # pass 66 / # fail 0`（duration 3524ms）。
- 逐文件计数（`grep -c "^test("`）：branches 5、errors 6、historySchema 3、parseEvent 5、providersCodec 5、providersConfig 6、reply 10、settingsIsolation 4、sse 6、storage 3、structure 5、utils 4、view 4，合计 66，与自述一致。
- 新增用例抽查：
  - `providersCodec.test.ts`：`mapFinishReason` 归一、`latest_reminder` 转 system 消息、请求端点/鉴权/额外头透传、思考(index 1)→正文(index 0)→结束原因与用量归一、帧内 error 抛出，断言均对照内部事件模型。
  - `providersConfig.test.ts`：`isProviderId` 白名单、`normalizeBaseUrl` 去尾斜杠/空值回退/拒非 http(s)、额外头注释空行与往返、模型预设不含 `deepseek-chat`/`deepseek-reasoner`、能力声明分组、默认端点。
  - `settingsIsolation.test.ts`：迁移不丢 Key、两通道 Key/模型/地址/额外头互不覆盖、默认值、切换只镜像对应通道。
  - `structure.test.ts:132-147` 新增 Provider 域方向断言；`:153-178` 纯函数清单纳入 `providers/config.ts`、`providers/openaiCodec.ts`，副作用全局扫描通过。
- 模型预设：`config.ts:25-33` 两通道均 `deepseek-flash`/`deepseek-v4-pro`，默认 `deepseek-flash`；与 `providersConfig.test.ts:41-51` 及 `decisions.md:113` 运行时 `/v1/models` 核实记录一致，未预填不存在的模型名 ✅。
- 反证已做（见要点 2），还原后 66 例全绿 ✅。

### 要点 5 — 壳身份与 APK 真实性：**PASS**

**壳源码**
- `shell-android/app/build.gradle`：`namespace "com.selfdeep.chat"`、`applicationId "com.selfdeep.chat"`、`versionCode 2`、`versionName "0.2.0"`，debug `applicationIdSuffix ".debug"`；`strings.xml` `app_name=DeepChat`；Java 目录 `app/src/main/java/com/selfdeep/chat/MainActivity.java`，旧占位包目录已删。
- 原生层无桥接/保活：`grep` `addJavascriptInterface / WakeLock / ForegroundService / startForeground / Notification / JobScheduler / AlarmManager / BroadcastReceiver / Service(` 在 `app/src/main/java/` 无命中；Manifest 仅 `INTERNET`、`ACCESS_NETWORK_STATE` 两条权限，无 Service/Receiver/通知声明。
- `MainActivity.java` 仅承载 WebView 容器、生命周期、返回键与最薄兜底，`file:///android_asset/web/index.html` 加载，无业务规则。

**APK 核验（aapt2 + 解包哈希比对）**
- 文件：`deliver/chat-app-debug.apk`，2,265,956 字节，`sha256 1420169bdae254166148397052be6a87e94fffef3eae07e0130dfcfeb89fefc8`。
- `aapt2 dump badging`：`package: name='com.selfdeep.chat.debug' versionCode='2' versionName='0.2.0'`，`application-label:'DeepChat'`，`launchable-activity: com.selfdeep.chat.MainActivity`，权限仅 `INTERNET`、`ACCESS_NETWORK_STATE`。
- 解包比对：`assets/web` 153 文件，与 `web/dist` 逐文件 sha256 比对 `missing=0 / mismatch=0 / extra=0`；`node work/verify-shell-web.mjs` 输出 `VERIFY_OK: assets/web 与 web/dist 哈希一致`。
- 旧占位包：`work/archive/chat-app-debug-placeholder-old.apk` 2,072,732 字节，`sha256 be840813d14fe7653e7c8b9c451dc9af00b8291e753bf31c8ff1b33f829a81b9`，存在且未误删。
- 泄漏扫描：APK 解包资产与 `web/src`、壳 Java 源码中无 `sk-` 长串（≥16）、无 `Bearer` 长令牌（≥20）、无 `/home/user`、无 `.claude`、无 `settings.json` 命中；短 `sk-` 命中仅为 CSS 类名 `sk-checkbox`/`sk-list`，非 Key。

### 要点 6 — 文档一致性：**PASS（含 3 条低severity回填缺口）**

- `decisions.md` ADR-005 标"已审核通过"（`:78`），落地实现段补齐端口归属、隔离键、能力声明、模型实测记录（`:108-113`）；未把草案写成已落地以外的超前结论；`:125` 明确 TD-003/004/004a/013 仍标待真机。
- `architecture.md:60-67` §2.3.1 补 Provider 端口契约、两通道边界、风控约束与依赖方向。
- `tech-debt.md`：TD-006 已采纳（路线 A）；TD-010 **部分闭环**（模型/系统提示/通道/端点/额外头已配置化，审核等级仅 high，未夸大）；TD-014 已闭环（源码 + debug 包，真机待验）；TD-003/004/004a/013 待验证/部分闭环；TD-017 待评估。
- 门禁实跑对照：type 退出码 0 无报错；lint `0 warnings / 0 errors（149 文件）`；test 66 过；build `Rspack compiled successfully`，dist 153 文件、`du -sb` 4,443,463 字节；verify 153/153；探针 done/200/`JS_ERRORS=[]`。

**文档回填缺口（L2）**
- `feature-matrix.md` §7 设置表未补增量 A 新增配置行：API 通道、分通道模型、系统提示、端点、额外请求头、审核等级。
- `feature-matrix.md:113` §8.2 TD-010 行仍写"模型/系统提示/审核等级硬编码，未入设置 / 待评估"，与 TD-010 部分闭环现状不符，需回填。
- `plan.md` 无增量 A 清单段，尾部仍按 P4 口径列"50 例 / structure 4"，未同步 66 例与 Provider 端口落地状态。
- `decisions.md:112` / `architecture.md:65` 关于"Files 上传不跨通道发起"的表述，在要点 3 缺口修复前与代码实际不符；修复后需对齐措辞。

---

## 3. 返工 / 缺口清单（按严重度排序）

### M1（中）OpenAI 通道附件上传未在入口/发起层阻断
- 位置：
  - `web/src/components/chatInput/ChatInput.tsx:77-82`（`acceptFiles`）、`:247`（纸夹按钮 disabled 条件）
  - `web/src/services/chat/drafts.ts:55-57`（`upload`）、`:60-75`（`addDraftFiles`）
  - `web/src/services/attachments.ts:124-141`（`enqueueUpload` → `uploadFile`）
  - `web/src/services/chat/store.ts:800`（历史附件补传）
  - `web/src/services/api/client.ts:97-107`（`uploadFile` 未携带通道 options）
- 要求：`files=false` 通道下禁用/隐藏附件入口（与 VoiceButton 语音门禁同构），`acceptFiles`/`addDraftFiles`/`retryDraftAttachment` 补能力短路；补传路径不得在不支持通道发起上传；如后续 OpenAI 线开放 Files，再让 `uploadFile` 携带通道 baseUrl/额外头。建议补一条单测锁定"files=false 通道不调用上传编排"。

### L1（低）联网搜索开关未随 tools 能力禁用
- 位置：`web/src/components/chatInput/ChatInput.tsx:219-226`；请求侧裁剪已在 `store.ts:1040`。
- 要求：`tools=false` 时开关禁用或隐藏，与语音/附件门禁保持一致的 UI 语义。

### L2（低）文档回填
- `feature-matrix.md` §7 补通道/模型/系统提示/端点/额外头/审核等级行；§8.2 TD-010 行改为部分闭环现状。
- `plan.md` 补增量 A 清单段，同步 66 例单测、Provider 端口、壳身份与 APK 状态。
- 要点 3 修复后，对齐 `decisions.md` 决策 4 落地段与 `architecture.md:65` 的 Files 边界措辞。

### 未纳入本轮返工（增量 B / 真机，沿用前序边界）
- TD-002 图搜图片墙、TD-009 LICENSE 聚合、TD-011 rAF/SchedulerPort、TD-015 探针片段留存、TD-017 草稿持久化评估；审核等级多档、OpenAI 线工具执行、自定义 baseUrl 下 Files 端点跟随。
- 真机/WebView：fetch/ReadableStream/存储、录音与音频播放、后台冻结与 SSE 续流、`file://`/自定义 origin CORS、安装启动（TD-003/004/004a/013），沙箱结果不顶替真机通过。

---

## 4. 待拍板项核对表

| 项 | 状态 | 依据 |
|---|---|---|
| 技术路线 A / B 备选 | 已定稿（ADR-005 决策 1，adr005-review APPROVE） | `decisions.md:82-86` |
| 目标平台（Android APK 为主 + 同产物浏览器，不做原生桌面/iOS） | 已定稿 | `decisions.md:88-93` |
| 产品名 / 包名（DeepChat / `com.selfdeep.chat`，debug `.debug`） | 已定稿并落地 | `decisions.md:95-99`；aapt2 核验通过 |
| 协议通道（Anthropic 默认 + 可选 OpenAI 兼容，显式切换、隔离、禁自动换道） | 已定稿并落地；边界缺口见 M1 | `decisions.md:101-114` |
| 功能取舍（保留 ASR/TTS/附件/历史 ZIP；图搜墙条件性补做；正文图片维持链接） | 已定稿；图搜墙随 TD-002 留增量 B | `decisions.md:116-120` |
| 草稿持久化（仅文本可评估 KvPort，附件不持久化） | 待评估，未拍板 | `tech-debt.md:24` TD-017 |
| 真机/WebView 链路验收 | 待外部设备点验，沙箱不可替代 | `tech-debt.md:9-11,20`；TD-003/004/004a/013 |

---

## 5. 观察项

- **O1**：OpenAI 线 200 回流本轮未独立复跑（`work/` 无探针脚本）；编解码由 `providersCodec.test.ts` 覆盖。建议增量 B 补可复跑 OpenAI 最小探针并留脚本与结果记录。
- **O2**：模型预设 `deepseek-flash` / `deepseek-v4-pro`，无 `deepseek-chat` / `deepseek-reasoner`，与单测及运行时 `/v1/models` 记录一致；默认值保持现值（flash、原系统提示、high），未被配置化悄悄改动。
- **O3**：审核等级下拉仅 `high` 单选项（`ChannelModelSettings.tsx:126`），其余等级留后续，TD-010 标注为部分闭环，未夸大。
- **O4**：包名变更即新应用，旧占位 debug 包不能覆盖安装，IndexedDB/localStorage 本地数据不自动迁移；`decisions.md:98` 与 TD-014 已注明，需保留历史应先走导出 ZIP。
- **O5**：`settings.ts:27` 兼容旧字段 `apiKey` 仅镜像活动通道 Key，供既有读取路径使用；新增通道凭据不经过该字段跨通道复用。
- **O6**：本轮复测由门禁脚本重新生成 `work/shots/` 4 张 PNG 与 manifest；旧截图已被脚本覆盖，未复用过期截图。
