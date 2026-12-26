# 增量三（UI 收口 / 跨域事务 / 截图门禁 / 本地 debug APK）实现说明

> 对应审核残余项见 `docs/review/learning-cards-m3-m6-review.md` §9.4。本文件记录本轮真实落地范围、门禁、截图与 APK 证据；不含真实凭据，不做真实模型调用，不宣称真机通过。

## 1. 落地模块

### 1.1 聊天消息多选成卡（TD-026 收口）
- `web/src/services/chat/messageSelection.ts`：新增多选 zustand store（`selecting / ids / enter / exit / toggle / clear`）。
- `web/src/components/messages/MessageList.tsx`：选择态顶部出现选择条（已选计数 / 批量存为卡片 / 取消选择）；批量成卡调 `saveRepliesAsCards(sessionId, selectedIds, messages)`，成功 toast 计数、失败兜底、`finally` 清空选择；向助手消息透传选择 props。
- `web/src/components/messages/AssistantMessage.tsx`：多选入口按钮（勾选图标）与选择态行首复选框；单条成卡 / 多选入口按会话能力位显隐；toast 文案走 i18n。
- 服务层 `createManualCards(inputs)` 逐条校验、逐条入库；重复提交按幂等键复用，不产生半套新卡；手动许可关闭时整批拒绝（见 §4 测试）。

### 1.2 会话级卡组形态（模式 A/B）入口（§9.4 第 3 条）
- `web/src/components/learning/CardsPanel.tsx`：当前会话上下文内，头部补会话策略 Select（继承/关闭/手动/半自动/自动）与卡组形态 Select（连续组 A / 独立卡 B），分别接 `setSessionOverride` / `setSessionGroupMode`；缺省 B。
- 组形态读写复用 `policySettings.ts` `readGroupMode / writeGroupMode`（KvPort 持久化），服务层 `groupModeFor` 解析；不再在链路写死 B。

### 1.3 跨域单事务原子性（TD-029 收口）
- `web/src/learning/services/archiveImport.ts`：拆分 `planLearningArchive(port, raw)`（只读规划 + 校验 + 合并，不写主存储）与保留的 `mergeLearningArchive`（plan 后调 `commitLearningBatch`，兼容旧路径）。
- `web/src/services/chat/history/importArchive.ts`：plan 阶段返回 `{ learningBatch }`，不再直写学习记录。
- `web/src/services/chat/store.ts` `replaceHistory(write)`：接收 write 返回的 `LearningImportBatch | null`，透传 `sessionPort.commitStaging(learningBatch)`。
- `web/src/services/chat/backup.ts`：`importHistory` 提取 `result.learningBatch` 入 `replaceHistory`；`clearHistory` 空 write 返回 `undefined` 匹配可选类型。
- `web/src/services/chat/db.ts` `commitStaging(learningBatch?)`：**单一 IDB 事务**覆盖 `sessions / sessionSummaries / files / sessionsStaging / filesStaging / cards / cardGroups / learningWorkspaces / learningQas` 九存储；学习批次写入同事务；任一错误显式 `abortTransaction(tx)` 整体回滚，不出现跨域半状态。
- `web/src/services/storage/ports.ts`：`SessionPort.commitStaging` 增加可选 `LearningImportBatch` 参数；内存夹具按接口省略参数。

### 1.4 管理视图分类收口
- `CardsPanel.tsx` `ManageView`：候选卡（`status === 'candidate'`）从正式卡列表剔除，只在「候选」页签编辑确认；正式卡 / 回收站两段清晰区分，回收站可恢复、正式卡可归档。

### 1.5 候选编辑器挖空 / 来源删除收口（返修）
- 服务层 `cardService.ts`：`confirmCandidate(cardId, edits?)` 新增 `CandidateEditInput`（`front / backText / tags / kind / clozeText / removeSourceRefs`）；确认时在服务层归一——类型切到 `cloze` 时用 `parseCloze(clozeText, tags)` 解析槽位，抽不到槽位则拒绝入库、保持候选态并由调用方提示；未编辑挖空题面时沿用既有槽位；`removeSourceRefs` 按下标过滤当前 `source.sourceRefs`；`snapshot` 同步刷新正反面；幂等键、调度、组归属保持不变，确认后 `status` 置 `new`。
- 状态层 `cardsStore.ts`：`confirmCandidate` 回传校验后的 `FlashCard | undefined`，刷新后返回结果供 UI 判定成功 / 失败。
- UI `CandidateView`：候选卡可编辑正反面、标签、类型（问答 / 挖空）；挖空类型显示完整 `clozeText` 文本域；每条来源引用带「移除来源」按钮，仅在草稿内标记删除，确认时随服务层过滤；确认失败 toast 提示挖空校验未通过。
- i18n：`zh / en` 同步补齐类型、挖空题面、移除来源、确认失败 6 个键，两语言键 parity 249 / 249。

### 1.6 既有链路未回归
- 普通聊天 Mermaid 渲染、双 Provider 通道、流式归集、附件、语音（ASR/TTS）、分支 / 版本切换、诊断面板均未改动主路径；本轮未自动切换 Key / 通道，未读取或打印真实凭据。

## 2. 浏览器探针（真实 Chromium，非静态阅读）

脚本：`work/learning-final/probe.mjs`；报告：`work/learning-final/probe-report.json`。
- 真实 IDB：先建 v11 旧库（既有会话存储），再以 v12 应用 schema 打开，校验四新存储与 `cards` 关键索引回读。
- 跨域事务回滚：同事务写会话暂存 + 学习卡后注入中途失败并 `tx.abort()`，重开校验两侧零残留。
- DOMPurify 3.5.2 净化：良性 SVG 保留；`script` / `onload` / `javascript:` href / `foreignObject` 剥离。

**探针结果：9 项全部 PASS。**

## 3. 截图门禁（390×844，deviceScaleFactor=2 → PNG 780×1688）

脚本：`work/learning-final/screenshots.mjs`；清单：`work/learning-final/screenshot-manifest.json`；证据目录：`work/learning-final/screenshots/`。
- 运行前清空旧截图；种子真实 IDB 后驱动真实 UI 出图；每张读取 PNG 头宽高，测量 `documentElement` 横向溢出，记录 pageerror。
- 全部 11 张均为 **780×1688**，`scrollWidth === clientWidth === 390`（无横向溢出），pageerror 0，无遗留 notes。

| 截图 | 覆盖范围 |
|---|---|
| 01-welcome.png | 空会话欢迎页 / 输入框基础态 |
| 02-review-group.png | 复习：连续组 A 卡组（正面 + 显示答案入口） |
| 03-candidate-editor.png | 候选卡编辑：类型（问答 / 挖空）/ 正反面 / 挖空题面 / 标签 / 来源引用移除按钮 / 确认丢弃 |
| 04-manage.png | 管理：正式卡列表（未软删，归档按钮）+ 导出菜单（JSON / Markdown / Anki CSV） |
| 05-trash.png | 管理：回收站区段（软删记录 + 恢复入口，与正式卡列表不同帧、非共用视图） |
| 06-workspace.png | 学习工作区问答列表（done 状态 + 正文） |
| 07-chat-session.png | 普通聊天会话：Mermaid 助手回复 + 操作入口（复制 / 朗读 / 成卡 / 再生） |
| 07b-session-policy.png | 会话策略：策略覆盖 Select + 卡组形态 A/B Select |
| 08-multi-select.png | 消息区多选：复选框 + 已选计数 + 批量存为卡片 / 取消选择 |
| 09-settings-policy.png | 全局设置：总开关 / 自动成卡 / 手动许可 / 默认模式 |
| 10-diagram-and-fallback.png | 良性 SVG 看板渲染 + 恶意 / 未知视图降级占位（已拦截不安全内容） |

未单独出图项：独立（拆分）卡复习与组复习共用同一 `ReviewView`，按 `groupId` 归组；单卡 `gradeSingle` 路径由服务层用例覆盖（见 §4）。回收站帧独立：管理列表顶部为正式卡（04），滚动到底部回收区段（05）呈现软删记录与恢复入口；种子内补延后到期的填充正式卡撑高列表，确保两段需要滚动区分，两帧 PNG 字节互不相同。

## 4. 门禁真实结果（2026-12-25 沙箱复跑，`chat-app/web/`）

| 项目 | 命令 | 结果 |
|---|---|---|
| 类型检查 | `npx tsc -p tsconfig.json` | 退出 0，无类型报错 |
| 代码检查 | `npx oxlint src test rspack.config.ts` | **0 warning / 0 error**，206 文件 |
| 纯函数单测 | `node --import tsx --test test/*.test.ts` | **216 通过 / 0 失败 / 0 跳过** |
| 生产构建 | `NODE_ENV=production ./node_modules/.bin/rspack build -c rspack.config.ts` + `collect-licenses.mjs` | 成功；`dist` 284 文件、89 JS、5,236,480 字节（含 129 个第三方包许可证条目） |

- 计数闭合：增量三 REWORK 终态 214；本轮返修新增 2 例（挖空题面解析落槽 / 来源删除 / 快照同步 1；非法挖空拒绝保持候选、问答卡槽位清空 1），终态 **216**。
- 既有普通聊天、Mermaid、双 Provider、流式、附件、语音、分支、诊断套件未删断言、未放宽，复跑全绿。

## 5. 本地 debug APK 证据

- 同步：`work/sync-web-to-shell.sh` 把最新 `web/dist` 清旧后同步到 `shell-android/app/src/main/assets/web`，生成 `work/shell-web-manifest.txt`（284 个文件 sha256 清单）。
- 出包：`bash shell-android/build-apk.sh`（绿色 JDK17 项目级隔离，未改全局 JAVA_HOME；AGP 8.5.2）。

| 项 | 值 |
|---|---|
| APK 路径 | `deliver/chat-app-debug.apk` |
| 大小 | 2,445,312 字节（约 2.33 MiB） |
| mtime | 2026-12-25 20:02:09 +0800 |
| sha256 | `5f314b0e3fc2fd0e31e4e9e28d187fdb428cb9df7dfa090628215feaa4afd5db` |
| package | `com.selfdeep.chat.debug` |
| versionCode / versionName | 6 / 0.2.4 |
| minSdk / targetSdk | 24 / 34（compileSdk 34） |
| 应用名 | DeepChat |
| 启动 Activity | `com.selfdeep.chat.MainActivity` |
| 签名 | Android Debug 证书；签名证书 SHA-256 `bd0f3c0516eef778ca0731b1d1aad30bc2479dbd613a6646b0f69522db8c0fe4`；`apksigner verify` 退出 0 |
| 包内前端资产 | 284 个 `assets/web/` 文件（89 JS，含 129 个第三方包许可证条目），与同步清单一致 |

## 6. 泄漏扫描

- 范围：`web/src`、`web/dist`、`work/` 脚本与证据、`shell-android/app/src/main/assets/web`、APK 解包文本（含 `resources.arsc` 之外的 JS/JSON/XML）。
- 模式：`sk-` 前缀长串、`Bearer` 令牌、占位测试 Key、`/home/user`、`/opt/vm`、`.claude/settings` 等敏感路径。
- 结果：**未命中**真实 Key、自定义请求头字面量、敏感绝对路径。占位 Key `probe-dummy-key-not-a-secret` 仅运行时注入，不落盘到源码 / dist / 包体。

## 7. 未闭环 / 待真机项（不得顶替真机结论）

- **真实模型调用**：本轮未触发任何线上 API；工作区问答、自动成卡、流式回流的真实通道表现待验。
- **真机 WebView**：真实旧库 v11→v12 升级后索引 / 软删恢复 / 级联 / 幂等查重、DOMPurify 净化与降级占位、ErrorBoundary 兜底、复杂渲染差异，需真机 WebView 复核（TD-021 / TD-027）。
- **后台冻结续流**：切后台 / 锁屏 / WebView 挂起时 SSE 续流与回流补齐，沙箱无法复现（TD-004a）。
- **APK 真机点验**：debug 包已在沙箱绿色 JDK17 出包并通过签名 / 资产核对；安装启动、WebView 运行时表现未在真机验证。
- 多工作区编排、旧 WebView 依赖转译（TD-020）不在本轮范围；候选挖空槽编辑、来源删除已在本轮返修收口。
