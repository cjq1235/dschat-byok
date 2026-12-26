# APPROVE（R2 最终复审通过；沙箱 / 无头范围，真实模型调用与真机 WebView / APK 点验列为待验证，未按假通过计入）

> 最终增量（增量三：UI 收口 / 跨域事务 / 截图门禁 / 本地 debug APK）独立验收。验收人未参与实现；只读产品源码 / 测试，未改产品代码、未出包、未 push、未读取凭据。复审证据可写于 `work/reviews/` 与本报告。
> 工程：`/home/user/Doubao/chats/729305557991426/chat-app/`；实现回执 `work/learning-final/implementation.md`；前序评审 `docs/review/learning-cards-m0-m2-review.md`、`learning-cards-m3-m6-review.md`。
> 验收日期：2026-12-25。

**一句话结论**：四项门禁实跑全绿，旧聊天 / Mermaid / Provider / 流式 / 附件 / 语音 / 分支链路无回归；跨域单事务、多选成卡、模式 A/B 入口、候选 / 复习 / 管理 / 回收站 / 工作区问答 / SVG 异常降级均已在源码与无头探针 / 截图中复核到位；APK 签名、badging、资产哈希独立核对通过。**无 P0 / P1 阻断**。真实模型通道、真机 WebView 升级与交互、APK 安装启动仍属待验证项（§7），不得在后续记录中按“真机已通过”引用。

---

## 1. 门禁实跑记录（独立复跑，未采信自述；`chat-app/web/`）

| 门禁 | 命令 | 真实结果 | 退出码 |
|---|---|---|---|
| 类型检查 | `pnpm type`（`tsc -p tsconfig.json`） | 无类型报错 | 0 |
| 代码检查 | `pnpm lint`（`oxlint src test rspack.config.ts`） | **0 warning / 0 error**，206 文件 | 0 |
| 单测 | `pnpm test`（node:test + tsx） | **214 通过 / 0 失败 / 0 跳过 / 0 取消**（duration ≈ 10.07s） | 0 |
| 生产构建 | `pnpm build`（rspack production + `collect-licenses.mjs`） | 编译成功；`dist` **284 文件 / 89 JS / 5,235,096 字节** | 0 |

### 1.1 测试计数与旧断言核对

- 测试文件 **37** 个；单测合计 **214** 例。
- 增量一遗留 18 个旧套件逐文件复跑，用例数与基线一致（attachmentsGate 5 / branches 5 / compat 3 / diagnostics 4 / draftsPersistence 5 / errors 6 / historySchema 3 / parseEvent 5 / providersCodec 5 / providersConfig 6 / reply 10 / scheduler 6 / settingsIsolation 5 / sse 6 / storage 3 / structure 7 / utils 4 / view 5，合计 93），未见旧断言删除或放宽。
- 本轮新增 / 加固：`learningCrossDomainImport.test.ts` 3 例（规划只读、校验零写入、批次并入提交幂等）；`learningCardService.test.ts` 8 例、`learningPolicySettings.test.ts` 4 例；增量二 REWORK 终态 209 → 本轮 214，计数闭合。
- `mermaidContract.test.ts` 4 例在列；Mermaid / 双 Provider / 流式 / 附件 / 语音 / 分支 / 诊断主路径未改。

### 1.2 既有探针复跑

| 探针 | 命令 | 结果 |
|---|---|---|
| 增量一反例探针 | `node --import <tsx-loader> ../work/reviews/increment1-probe.ts` | **8 组全部 PASS**：整组失败 good 卡一并回 learning、96h 封口、来源一致性 / 前缀隔离、级联域隔离、导入保进度、策略解析、stopped 门槛、端口幂等 |
| 增量二反例探针 | `node --import <tsx-loader> ../work/reviews/increment2-probe.ts` | A 组 96h 绕过 **false**（组数=2，不复用旧组）；B 导入合并 / v3 空包、C stopped 拒绝、D off 禁手动、E auto 启用后成卡，全 PASS |
| 最终增量无头探针 | `node work/learning-final/probe.mjs` | **9 项 PASS，退出码 0**（明细 §3.2） |

---

## 2. 已交付并核查通过的承诺项（源码:行号）

### 2.1 跨域单事务原子性（TD-029 收口）

- 端口接缝：`services/storage/ports.ts:41` `commitStaging(learningBatch?)`；`learning/ports/cardPort.ts:196/240` `LearningImportBatch` / `commitLearningBatch`。
- 单事务提交：`services/chat/db.ts:297-364` `commitStaging` 单一 IDB 事务覆盖 **9 存储**（`sessions / sessionSummaries / files / sessionsStaging / filesStaging / cards / cardGroups / learningWorkspaces / learningQas`）；学习批次 `learningWrites` 与会话移动同事务；任一错误 `abortTransaction(tx)` 整体回滚（`:345-349`、`:358-360`）。
- 规划 / 提交分离：`learning/services/archiveImport.ts:56-132` `planLearningArchive`（只读快照 + 合并 + 校验，不写主存储）；`:135-140` `mergeLearningArchive` 规划后单批提交，兼容独立调用路径。
- 导入编排：`services/chat/history/importArchive.ts:264-291` 先 flush 会话暂存，再 `planLearningArchive` 只读规划，返回 `{ learningBatch }`，不在此直写学习记录；`services/chat/store.ts:406-430` `replaceHistory` 取 `learningBatch` 透传 `commitStaging(learningBatch)`，catch 清暂存、主存储保留；`services/chat/backup.ts:48-56` `importHistory` 提取批次入 `replaceHistory`。
- 事务测试：`test/learningCrossDomainImport.test.ts` 3 例——规划阶段主存储零写入、校验失败前零写入、规划批次并入提交后重复导入不重复建卡。

### 2.2 聊天消息多选成卡（TD-026 收口）

- 选择态 store：`services/chat/messageSelection.ts`（`selecting / ids / enter / exit / toggle / clear`，仅存回复 ID，不写规则）。
- 选择条 / 批量调用：`components/messages/MessageList.tsx:129-143` `batchSaveCards` 调 `saveRepliesAsCards(session.id, selectedIds, messages)`，成功 toast 计数、失败兜底、`finally` 清空选择；`:177-189` 选择条（已选计数 / 批量存为卡片 / 取消选择）；`:212-214` 向助手消息透传选择 props。
- 消息行复选框 / 入口：`components/messages/AssistantMessage.tsx:174-182` 选择态行首复选框；`:185-193` 多选入口图标；单条成卡按钮 `:198-206` 按 `capability.manual` 显隐。
- 服务 / 钩子：`learning/services/cardService.ts:345-356` `createManualCards` 逐条策略校验 + `buildCard`（幂等在 buildCard 内），手动许可关闭逐条 `denied`；`services/chat/learningHook.ts:112-156` `saveRepliesAsCards` 批量映射。

### 2.3 会话级策略与卡组形态（模式 A/B）

- 头部双 Select：`components/learning/CardsPanel.tsx:63-81`——策略覆盖 Select（继承 / 关闭 / 手动 / 半自动 / 自动）与卡组形态 Select（连续组 A / 独立卡 B），仅在 `currentSessionId` 存在时渲染；分别接 `setSessionOverride` / `setSessionGroupMode`。
- 持久化 / 解析：`learning/services/policySettings.ts:79` `readGroupMode` / `:85` `writeGroupMode`（KvPort，缺省 B）；`cardService.ts:310` `groupModeFor`；`cardsStore.ts:156-160` 动作。
- 服务链路不再写死 B：`learningHook.ts:27 / :106 / :151` 均经 `groupModeFor(sessionId)` 解析形态。

### 2.4 策略门槛 / 生命周期 / 组判定

- 门槛纯函数：`learning/services/cardEligibility.ts:71-100`——`error / pending / streaming / refusal / template / 空正文 / 仅工具块` 全拒；`stopped` 有正文仅 `manual` 可成卡，auto / 候选拒（`stopped_not_complete`）；模式 B 挖空卡默认不 auto（`mode_b_cloze_not_auto`）。
- 模式 B auto 缺省关：`cardPolicy.ts:49` `MODE_B_AUTO_DEFAULT = false`；`cardService.ts:199` 透传。
- 策略解析：`cardPolicy.ts:92-108` `off` 三列全 ×，不被全局手动位兜底；`autoMemoryEnabled` / `manualCardAllowed` 两独立位。
- 自动不追溯：`cardService.ts` `digestRound` 只处理当前回合快照，不回扫历史消息；`auto / candidate` 按 capability 判定，门槛不满足返回 `denied`。
- 撤销 / 恢复 / 隔离：`cardService.ts:410-416` `cascadeSession` 仅软删 `sourceKind='chat'`、`cascadeWorkspace` 作用学习域；`:418-428` `clearChatCards` 只清聊天卡；`cardsStore.ts:137-143` `restoreCard / archiveCard`。
- 管理视图分类：`CardsPanel.tsx:316-347` `ManageView`——`active` 排除候选与软删，`trashed` 为回收站；正式卡可归档、回收站可恢复。
- 严格组复习：`cardService.ts:388-403` `gradeGroup` → `evaluateRound` + `applyRoundResult` 整组判定；`gradeSingle` 独立卡路径；`learningGroupMachine.test.ts` 12 例覆盖缺卡 / 孤儿排除 / 整组失败回 learning。
- 幂等键 / 不重绑：`learning/services/cardIdempotency.ts` `buildIdempotencyKey` 锚定 `replyMessageId`；`checkSourceConsistency` 禁止 chat / learning 标识混用。regenerate / 分支切换产生新回复 ID → 新幂等键，旧卡不被重绑。

### 2.5 学习工作区问答

- 复用现有 Provider 门面：`learning/services/workspaceQa.ts:28-96` 调 `streamActiveMessage` / `activeProvider()`，不复制第二套通道；自生成 `questionMessageId / replyMessageId`（`:38-39`），`replyParentId` 串接历史（`:82`）；历史 QA 仅作本地上下文，不静默二次调用；错误落 `status='error'` 记录后抛出（`:71-74 / :90 / :92-94`）。
- 视图：`CardsPanel.tsx:357-403` 输入框 / 提交按钮 / busy / 错误态 / QA 列表；`cardsStore.ts:167-202` `askWorkspace / workspaceBusy / workspaceError / qas`。

### 2.6 SVG 安全 / 视图注册表 / ZIP v4

- 受控渲染：`components/learning/SafeSvg.tsx:13-18` DOMPurify `USE_PROFILES:{svg:true}` + 标签 / 属性黑名单；结构守卫前置；降级占位；未净化字符串不进 `innerHTML`；`CardsPanel.tsx:87-92` 视图包 `ErrorBoundary level="message"`。
- 13 类视图：`learning/services/visualRegistry.ts:62-233` 注册 draw / steps / tree / web / flow / compare / cause / analogy / layers / instance / timeline / scale / formula；未知 kind 走拒绝降级。
- ZIP v4：`history/format.ts:12` `EXPORT_FORMAT_VERSION=4`、`:15` 最低兼容 3；`history/exportArchive.ts:54-65` 写四段学习分区；v3 旧包无学习分区时 `learningRaw` 为空，不臆造。

### 2.7 i18n

- `i18n/zh.ts` / `en.ts` 各 **243 键一一对应**（程序化比对 `miss=[] / extra=[]`）；新增多选 / 批次 / 模式 A/B 标签均有 zh/en 条目（如 `cardsSelectEntry / cardsBatchSave / cardsGroupModeA / cardsGroupModeB`）。
- 学习 / 消息组件源码内残留中文仅为注释，UI 文案经 `useTranslate()` 消费。

---

## 3. 无头探针与截图证据

### 3.1 截图门禁（`work/learning-final/screenshots.mjs` + `screenshot-manifest.json`）

- 视口 390×844、`deviceScaleFactor=2` → PNG 780×1688；脚本运行前清空旧截图，种子真实 IDB 后驱动真实 UI 出图；服务目录指向 `web/dist`。
- 复审人按当前 `dist` **重跑截图脚本**（退出码 0），清单复核：11 张全部 780×1688，`scrollWidth === clientWidth === 390`（无横向溢出），`pageerrors` 0，`notes=[]`。

| 截图 | 覆盖范围 | 看图结论 |
|---|---|---|
| `01-welcome.png` | 空会话欢迎页 / 输入框基础态 | 欢迎文案、输入框、深度思考 / 智能搜索 / 麦克风 / 附件 / 发送按钮可见，非空白 |
| `02-review-group.png` | 复习：连续组 A 卡组 | “待复习 6 张 · 连续组 4 张”，4 张卡 + 显示答案入口，四档评分按钮可见 |
| `03-candidate-editor.png` | 候选卡编辑 | 正反面编辑入口、标签、来源引用、确认成卡 / 丢弃按钮可见 |
| `04-manage.png` | 管理：正式卡列表 + 导出菜单 | 正式卡 6 条 + 归档按钮，JSON / Markdown / Anki CSV 导出，回收站 1 条 + 恢复按钮可见 |
| `05-trash.png` | 管理：回收站区段 | 回收站 1 条 + 恢复按钮可见（与 04 同源同帧，见 §6.1） |
| `06-workspace.png` | 学习工作区问答列表 | 提问输入框、QA 条目（问题 / 状态 done / 正文）可见，非占位 |
| `07-chat-session.png` | 普通聊天会话（图表 + 操作入口） | 问答两轮、图表卡片（闭包→词法作用域→外层变量）、复制 / 朗读 / 成卡 / 再生入口可见 |
| `07b-session-policy.png` | 会话策略 + 模式 A/B 选择 | 头部策略 Select（跟随全局）与形态 Select（独立卡）可见 |
| `08-multi-select.png` | 消息区多选 | “已选 1 条回复” + 批量存为卡片 / 取消选择，首条勾选、次条未勾选 |
| `09-settings-policy.png` | 全局设置策略 | 启用记忆卡片 / 允许自动成卡 / 允许手动存为卡片 / 默认模式（仅手动）可见；未渲染 API Key |
| `10-diagram-and-fallback.png` | 良性 SVG + 恶意 / 未知降级 | 恶意 SVG 显示“看板暂不可用（已拦截不安全内容）”；良性流程图（黑矩形 / 圆）正常渲染 |

### 3.2 浏览器探针（`work/learning-final/probe.mjs`，真实 Chromium）

探针报告 `probe-report.json`（复跑后回写），9 项断言全 PASS：

- **IDB v11→v12**：先建 v11 五存储旧库，再以 v12 打开；`stores` 含 `cards / cardGroups / learningWorkspaces / learningQas`；`cards` 索引含 `sourceKind / groupId / idempotencyKey` 等 9 项；`version=12`。
- **跨域事务回滚**：同事务写会话暂存 + 学习卡后注入中途失败并 `tx.abort()`，重开计数 `sessions / sessionsStaging / cards / cardGroups / learningWorkspaces / learningQas` 全部 **0**，`aborted=true`。
- **DOMPurify**：良性 SVG 保留；`script` / `onload` / `javascript:` href / `foreignObject` 剥离；`errors=[]`。

> 探针口径说明：IDB 升级与事务回滚使用探针内合成 schema；应用侧 `db.ts` 升级回调与 `commitStaging` 实现已在源码复核（§2.1），但探针未驱动应用真实旧库升级路径（§7 待验）。

---

## 4. APK 独立核对（`deliver/chat-app-debug.apk`）

| 项 | 实测值 | 回执自述 | 结论 |
|---|---|---|---|
| 路径 | `deliver/chat-app-debug.apk` | 同 | — |
| 大小 | 2,220,094 字节 | 2,220,094 | 一致 |
| mtime | 2026-12-25 19:38:19 +0800 | 2026-12-25 19:38:19 | 一致 |
| sha256 | `6b1968a6432afb5cbc5d0ab79fcd9661c3f739f641ca5a6db2b2fb3710160d8e` | 同 | 一致 |
| package | `com.selfdeep.chat.debug` | 同 | 一致 |
| versionCode / versionName | 6 / 0.2.4 | 6 / 0.2.4 | 一致 |
| minSdk / targetSdk / compileSdk | 24 / 34 / 34 | 24 / 34（compile 34） | 一致 |
| 应用名 | DeepChat | DeepChat | 一致 |
| 启动 Activity | `com.selfdeep.chat.MainActivity` | 同 | 一致 |
| 签名 | `apksigner verify` 退出 0；证书 SHA-256 `bd0f3c0516eef778ca0731b1d1aad30bc2479dbd613a6646b0f69522db8c0fe4`（Android Debug） | 同 | 一致 |
| 包内前端资产 | `assets/web/` **284** 文件 | 284 | 一致 |

- 资产一致性：解包 APK 与 `shell-android/app/src/main/assets/web` 逐文件 `diff -rq` **完全一致**；shell 资产与 `web/dist` 逐文件 `diff -rq` **完全一致**；`work/verify-shell-web.mjs` 输出 `VERIFY_OK: assets/web 与 web/dist 哈希一致`，许可证随产物分发（`licenses/NOTICE.md / licenses.json`）。
- 清单：`work/shell-web-manifest.txt` 284 条 sha256；抽核 `index.html`（`25e6b339…`）、`LICENSE`（`18895f3c…`）与盘上文件一致。
- 未沿用旧包：`deliver/remote-v0.2.4/deepchat-debug-v0.2.4.apk`（2,187,626 字节，sha256 `6179cb7b…`）为历史参考包，与当前 APK 哈希、大小均不同，当前包未复用旧 APK。
- 构建口径：`shell-android/build-apk.sh` 经项目级绿色 JDK17（`/home/user/jdk17/jdk-17.0.21.1+2`）隔离出包，未改全局 JAVA_HOME；AGP 8.5.2。

---

## 5. 泄漏扫描

- 范围：`web/src`、`web/dist`、`work/` 脚本与证据、`shell-android/app/src/main/assets/web`、APK 解包文本。
- 模式：`sk-` 前缀长串、`Bearer` 令牌、占位测试 Key、`/home/user`、`/opt/vm`、`.claude/settings` 等。
- 结果：**源码 / dist / shell 资产 / APK 内未命中真实 Key、真实 Bearer、敏感绝对路径或 `.claude` 配置**。
- 唯一命中：`work/harness-src/entry.tsx:20-23` 预埋假凭据 `gho_fake1234567890…`、`sk-test-fake-1234567890`，系脱敏演示夹具（注释标明非真实 Key），不落盘到产品源码 / dist / 包体。
- `work/*.mjs` 内 `/opt/vm/preinstall/...` 为本地工具链默认路径，属开发脚本，未进入产品运行时。

---

## 6. 非阻断观察项

1. **05-trash 与 04-manage 逐字节相同**（重跑后 md5 仍一致）：回收站区段在 04 中已可见，05 未产出独立的“仅回收站 / 恢复后”状态帧；不影响产品功能，建议后续补一张聚焦回收站或恢复动作后的截图。
2. **多选入口未按手动许可置灰**：`AssistantMessage.tsx:185-193` 多选入口图标未判 `capability.manual`；服务层 `createManualCards` 会对关闭手动的会话逐条 `denied`，不会落半套卡，但入口在手动关闭时仍可见。建议后续与单条成卡按钮一致加能力位显隐。
3. **技术债文档行内状态不一致**：`docs/tech-debt.md` 顶部 TD-025 / 026 / 028 主行仍标“待办”，其下方“状态更新（增量三 / REWORK）”行已记最新状态；建议后续同步主行状态，避免检索误读。
4. **无头探针未驱动应用真实旧库升级**：探针内合成 schema 验证 IDB API 与事务回滚；`db.ts` 真实 v11→v12 `ensureStore` 升级回调仅源码复核，未在无头 / 真机跑既有旧库迁移。
5. **截图清单未内嵌 dist 哈希**：截图溯源经 `shell==dist` 逐文件 diff 干净 + `verify-shell-web.mjs` 通过间接确认；建议后续在 `screenshot-manifest.json` 记录构建产物哈希 / 时间戳。
6. **07b 头部双 Select 与面板标题在 390px 下略显拥挤**；功能可用，属排版微调范畴。
7. **截图为 zh locale**：英文界面未出图；en 文案与键完整性已在源码 / i18n 比对中确认，英文渲染待后续 locale 截图复核。

---

## 7. 待验证项（沙箱 / 无头不可替代，不得按假通过引用）

- **真实模型调用**：工作区问答、自动 / 半自动成卡、流式回流的真实通道表现（双 API、额外请求头、离线 / 不可用错误态）本轮未触发任何线上 API。
- **真机 WebView**：真实旧库 v11→v12 升级后索引查询、软删 / 恢复 / 级联 / 幂等查重；DOMPurify 真实 SVG 注入净化与降级占位、ErrorBoundary 兜底；复杂布局与字体渲染差异（TD-021 / TD-027）。
- **后台冻结续流**：切后台 / 锁屏 / WebView 挂起时 SSE 续流与回流补齐，沙箱无法复现（TD-004a）。
- **APK 真机点验**：debug 包已在沙箱绿色 JDK17 出包并通过签名 / 资产核对；安装启动、WebView 运行时表现、多选 / 复习 / 管理完整交互未在真机验证。
- **不在本轮范围**：多工作区编排、旧 WebView 依赖转译（TD-020）。> 返修注记（2026-12-25）：候选编辑器挖空槽编辑与来源引用删除已在随后返修收口（服务层 `parseCloze` 校验、来源下标过滤、快照同步，新增服务用例 2 例；截图 03 复现可编辑态），见 `work/learning-final/implementation.md` §1.5。

---

## 8. 阻断清单

- **P0：无。**
- **P1：无。**

## 9. 证据路径

- 门禁 / 探针脚本：`work/reviews/increment1-probe.ts`、`work/reviews/increment2-probe.ts`、`work/learning-final/probe.mjs`、`work/learning-final/probe-report.json`、`work/learning-final/screenshots.mjs`、`work/learning-final/screenshot-manifest.json`、`work/learning-final/screenshots/`（11 张）。
- 同步 / 校验：`work/sync-web-to-shell.sh`、`work/shell-web-manifest.txt`、`work/verify-shell-web.mjs`。
- 构建脚本：`shell-android/build-apk.sh`；APK：`deliver/chat-app-debug.apk`；历史参考包：`deliver/remote-v0.2.4/deepchat-debug-v0.2.4.apk`。
- 源码关键定位：`web/src/services/chat/db.ts`、`store.ts`、`backup.ts`、`history/importArchive.ts`、`history/exportArchive.ts`、`messageSelection.ts`、`learningHook.ts`；`web/src/learning/services/archiveImport.ts`、`cardService.ts`、`cardEligibility.ts`、`cardPolicy.ts`、`cardIdempotency.ts`、`workspaceQa.ts`、`policySettings.ts`、`visualRegistry.ts`；`web/src/components/messages/MessageList.tsx`、`AssistantMessage.tsx`；`web/src/components/learning/CardsPanel.tsx`、`SafeSvg.tsx`。
- 测试：`web/test/learningCrossDomainImport.test.ts`、`learningEligibility.test.ts`、`learningGroupMachine.test.ts`、`learningCardService.test.ts`、`learningPolicySettings.test.ts`、`mermaidContract.test.ts` 等 37 个套件。

## 10. 只读约束说明

- 本轮仅读取源码、测试与既有规划 / 评审文档；未修改产品源码、测试与壳工程，未新增产品测试放行门禁。
- 复跑了既有探针与截图脚本（证据目录内回写报告 / 清单 / PNG）；未出包、未 push、未读取 / 打印 API Key、请求头或凭据。

---

## 11. R2 最终复审（2026-12-25，候选挖空 / 来源删除 / 回收站独立帧 / 重出 APK）

> 复审范围：候选编辑器挖空题面与类型切换、来源引用删除、confirmCandidate 无槽拒绝保持候选、快照 / 幂等 / 组归属不变；回收站独立截图帧；重出 APK 与最新 dist 一致性；复跑门禁、9 项浏览器探针与 11 张截图。复审人未参与返修实现，未采信实现者写入报告的注记；R2 改动源码经 mtime 限定为 `CardsPanel.tsx`、`i18n/zh.ts`、`i18n/en.ts`、`cardService.ts`、`cardsStore.ts`，测试仅 `learningCardService.test.ts`。

### 11.1 门禁复跑（独立实跑，`chat-app/web/`）

| 门禁 | 命令 | 真实结果 | 退出码 |
|---|---|---|---|
| 类型检查 | `pnpm type` | 无类型报错 | 0 |
| 代码检查 | `pnpm lint` | **0 warning / 0 error**，206 文件 | 0 |
| 单测 | `pnpm test` | **216 通过 / 0 失败 / 0 跳过 / 0 取消**（duration ≈ 10.05s） | 0 |
| 生产构建 | `pnpm build` | 成功；`dist` **284 文件 / 89 JS / 5,236,480 字节** | 0 |

- 计数闭合：上轮终态 214 → 本轮 **216**，新增 2 例在 `learningCardService.test.ts:191-236`；旧 18 个基线套件用例数与上轮一致，未见旧断言删除或放宽。
- 既有探针回归：`increment1-probe.ts` 8 组全 PASS；`increment2-probe.ts` A 组 96h 绕过 false，B/C/D/E 全 PASS。

### 11.2 候选挖空 / 来源删除源码核查（行号）

- 编辑输入类型：`learning/services/cardService.ts:152-160` `CandidateEditInput`（`front / backText / tags / kind / clozeText / removeSourceRefs`）。
- 服务确认：`cardService.ts:372-418` `confirmCandidate`——
  - 仅 `status==='candidate'` 可确认，非候选返回 `undefined`（`:374-376`）；
  - `kind=cloze` 且提供 `clozeText` 时 `parseCloze(clozeText, tags)` 解析，抽不到槽位返回 `null` → **拒绝入库、保持候选态**（`:385-391`）；未编辑挖空题面时沿用既有槽位（`:394-397`）；切到 `qa` 时槽位清空为 `{slots: []}`（`:383`）；
  - 来源引用按下标过滤（`:400-402`），`source` 其余锚点（sessionId / question / reply 锚点）经 `...current.source` 保留；
  - `snapshot` 同步刷新为 `{front, backText}`（`:412`）；确认后 `status='new'`（`:413`）；`idempotencyKey`、`groupId`、调度 / 历史经 `...current` 展开保留，未在确认时重绑。
- 状态层：`learning/state/cardsStore.ts:117-121` `confirmCandidate` 回传校验后的 `FlashCard | undefined`，刷新后交 UI 判定成功 / 失败。
- 编辑器 UI：`components/learning/CardsPanel.tsx:234-357` `CandidateView`——正反面 textarea、类型 Select（问答 / 挖空）、挖空题面 textarea（仅 `kind==='cloze'` 显示）、标签输入、来源引用逐条「移除来源」按钮（仅草稿内标记删除，确认时随服务层过滤）；确认返回 `undefined` 时 toast `cardsConfirmFail`（`:266-280`）。
- 挖空解析：`learning/services/srs.ts:174-195` `parseCloze`，显式 `==词==` 优先；无显式标记且无关键词命中返回 `null`。
- 新增测试断言：`learningCardService.test.ts:191-212`（落槽 1 个、槽答案「闭包」、来源 2→1 且剩余摘录正确、快照正反面同步、status new、卡数 1）；`:214-236`（非法挖空返回 undefined、仍为 candidate、槽位 0、卡数 1；转 qa 后槽位保持清空、快照 backText 更新）。

### 11.3 浏览器探针复跑

- `node work/learning-final/probe.mjs`：**9 项 PASS，退出码 0**；`probe-report.json` 复核：IDB v11→v12 九存储、cards 9 索引；跨域事务 abort 后六存储计数全 0、`aborted=true`；DOMPurify 良性保留 / script / onload / javascript: / foreignObject 剥离；`errors=[]`。

### 11.4 截图复跑与逐张核对

- 复跑 `node work/learning-final/screenshots.mjs`（退出码 0）：11 张全部 **780×1688**，`scrollWidth === clientWidth === 390`，`pageerrors=0`，`notes=[]`（`screenshot-manifest.json`）。
- 04 / 05 已不再相同：`04-manage.png` md5 `11659ff8599b6772134466a61930bfd2`，`05-trash.png` md5 `935ed05749c44fa9038ca1ea057ed0bd`，两帧字节不同（截图脚本每次渲染存在非确定性，以本轮复跑文件为准）。
  - 04 为管理列表顶部帧：「正式卡 14」+ 归档按钮 + 导出菜单；05 滚动至回收站帧：「回收站 1 · 回收站：此卡已软删，可恢复」+ 恢复按钮，两段由填充正式卡撑高、需滚动区分。
- 03 候选编辑器逐张看图：正面 `==闭包== 是函数与词法作用域的组合`、背面文本、类型 Select 为「挖空」、挖空题面 textarea 可见、标签「闭包」、两条来源引用各带「移除来源」按钮、确认成卡 / 丢弃按钮在位，可编辑挖空与移除来源入口真实可见，非占位。
- 其余 10 张逐张复核：01 欢迎页、02 连续组复习（待复习 6 张 · 连续组 4 张 + 四档评分）、06 工作区问答（done + 正文）、07 普通聊天（图表卡片 + 操作入口）、07b 策略 / 模式 A/B 双 Select、08 多选条（已选 1 条 + 复选框）、09 设置策略三开关 + 默认模式、10 恶意 SVG 降级占位 + 良性 SVG 看板，均非空白 / 调试占位，无横向溢出、无 pageerror。

### 11.5 重出 APK 独立核验

| 项 | 实测值 | 回执自述 | 结论 |
|---|---|---|---|
| 路径 | `deliver/chat-app-debug.apk` | 同 | — |
| 大小 | 2,445,312 字节 | 2,445,312 | 一致 |
| mtime | 2026-12-25 20:02:09 +0800 | 2026-12-25 20:02:09 | 一致 |
| sha256 | `5f314b0e3fc2fd0e31e4e9e28d187fdb428cb9df7dfa090628215feaa4afd5db` | 同 | 一致 |
| package / versionCode / versionName | `com.selfdeep.chat.debug` / 6 / 0.2.4 | 同 | 一致 |
| minSdk / targetSdk / compileSdk | 24 / 34 / 34 | 24 / 34（compile 34） | 一致 |
| 应用名 / 启动 Activity | DeepChat / `com.selfdeep.chat.MainActivity` | 同 | 一致 |
| 签名 | `apksigner verify` 退出 0；证书 SHA-256 `bd0f3c0516eef778ca0731b1d1aad30bc2479dbd613a6646b0f69522db8c0fe4`（Android Debug） | 同 | 一致 |
| 包内前端资产 | `assets/web/` **284** 文件，解包与 shell 资产 `diff -rq` 完全一致 | 284 | 一致 |

- 资产链一致性：`shell-android/app/src/main/assets/web` 与 `web/dist` `diff -rq` 干净；`work/verify-shell-web.mjs` 输出 `VERIFY_OK: assets/web 与 web/dist 哈希一致`，许可证随产物分发；`work/shell-web-manifest.txt` 284 条。
- 未沿用旧包：历史参考包 `deliver/remote-v0.2.4/...apk` sha256 `6179cb7b…`、上一版交付包 sha256 `6b1968a6…`，与当前 `5f314b0e…` 均不同。

### 11.6 泄漏扫描（R2 范围）

- `web/src`、`web/dist`、`shell-android/app/src/main/assets/web`、APK 解包文本：未命中 `sk-` 长串、真实 `Bearer` 令牌、`/home/user`、`.claude/settings`；`probe-dummy-key-not-a-secret` 仅运行时注入，未出现在源码 / dist / 包体。
- `work/` 内仅脱敏演示用假凭据（`gho_fake…`、`sk-test-fake…`），属开发脚本，不进入产品运行时。

### 11.7 R2 阻断结论

- **P0：无。P1：无。** 候选挖空 / 来源删除口径闭环，回收站独立帧与重出 APK 核验通过，未发现需返工的阻断问题。

### 11.8 R2 后仍保留的非阻断观察项

1. 05 为滚动到底的回收站帧，顶部正式卡列表在该帧边界被裁切；未单独出「恢复后」状态帧。
2. 03 截图覆盖显式 `==词==` 挖空路径；按关键词自动选槽的路径未在截图中呈现（服务层 `parseCloze` 两条分支均有纯函数逻辑）。
3. 多选入口图标仍未按 `capability.manual` 置灰（服务层会逐条 `denied`，不落半套卡；沿用 §6.2 观察项）。
4. 无头探针使用合成 schema；应用真实旧库 v11→v12 升级路径仅源码复核，未在无头 / 真机驱动（沿用 §6.4）。
5. `docs/tech-debt.md` 顶部 TD-025 / 026 / 028 主行状态与下方「状态更新」行不一致，建议后续同步文档。
6. 截图为 zh locale，英文界面渲染未出图；en 键完整性已在源码比对确认（249/249）。

### 11.9 待真机 / 真实模型项（与 §7 相同，沙箱不可替代）

- 真实模型调用：工作区问答、自动 / 半自动成卡、流式回流的真实通道表现。
- 真机 WebView：旧库升级、索引 / 软删恢复 / 级联 / 幂等查重、SVG 净化与降级、ErrorBoundary 兜底、后台冻结续流。
- APK 真机安装启动与完整交互；候选挖空 / 来源删除的真机操作手感。
- 多工作区编排、旧 WebView 依赖转译（TD-020）不在本轮范围。
