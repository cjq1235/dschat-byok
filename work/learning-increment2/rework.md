# 增量二 REWORK 记录（R1 / R2 阻断修复 + 缺口收口）

> 对应独立审核 `docs/review/learning-cards-m3-m6-review.md`。本文件记录阻断项修复、补完缺口、真实门禁结果与遗留边界；不含凭据。

## 阻断项修复

### R1 成卡服务层 96h 封口可被绕过（§4.1）
- 修复点：`web/src/learning/services/cardService.ts` `resolveChatGroup`。
- 复用旧 building 组前新增三重校验：`!sealed`、`state==='building'`、`shouldAppend(open, now)` 窗口内、`!isOversized(...)`；任一不满足即封口旧组并另起新组。
- 超窗 / 已封口 / 超软上限（30）旧组不再被复用；超窗旧组落 `sealed=true`、`state=reviewing`。
- 服务层反例测试：`test/learningCardGroup.test.ts`（窗口内追加、超窗另起并封口、已封口另起、超上限拆分、模式 B 不挂组、off 不兜底）。

### R2 归档学习域导入未纳入事务（§4.2 / TD-029）
- 端口接缝：`learning/ports/cardPort.ts` 新增 `LearningImportBatch` 与 `commitLearningBatch(batch)`；内存夹具（`memoryCards.ts`）快照-写-失败回滚；IDB 适配（`indexedDbCards.ts`）单事务跨四存储提交，错误显式 `tx.abort()`。
- 两阶段导入：`archiveImport.ts` 阶段一只读本机快照、按幂等键合并、逐条校验（缺 id / idempotencyKey / sourceKind / workspaceId 即抛错，不写主存储）；阶段二 `commitLearningBatch` 单批提交；合并计数在提交后上报。
- 失败注入与往返测试：`test/learningArchiveTransaction.test.ts`（提交中断本机零新增且既有进度不破坏、校验失败前零写入、v4 导出→新库导入→重复导入不重复建卡且进度保留）。

## 本轮补完缺口
- **学习工作区问答**：`learning/services/workspaceQa.ts` 复用现有 Provider 门面 `streamActiveMessage`（不复制第二套通道）；QA 记录自持 question/reply 版本 ID，`replyParentId` 串接历史；离线 / 通道错误落 `status='error'` 记录并抛出，工作区视图显式错误态，离线看板仍可查看。端口经函数参数注入，不直连 storage / api 适配（结构门禁通过）。
- **会话卡组形态持久化**：`readGroupMode/writeGroupMode`（KvPort，缺省 B）；聊天消化钩子与手动成卡按会话解析 A/B，不再写死 B。模式 A 走连续组归组 / 封口 / 整组复习；模式 B 独立卡。
- **多选问答批量成卡**：服务层 `createManualCards` 逐条独立校验 / 幂等；钩子 `saveRepliesAsCards` 批量映射。
- **en i18n**：卡片面板 / 策略设置 / SafeSvg 文案迁入 `zh.ts / en.ts`，组件经 `useTranslate` 消费。
- **加固服务测试**：`test/learningCardServiceRework.test.ts`（缺卡 / 孤儿排除、候选来源引用与快照保留、软删恢复 detached、组形态持久化、候选撤销后恢复）。

## 浏览器探针（真实 Chromium，非 Node 单测）
- 脚本：`work/learning-increment2/probe.mjs`（Playwright + 系统 Chromium）；页面：`probe.html`。
- 覆盖：真实 IndexedDB v12 升级、四存储 `cards/cardGroups/learningWorkspaces/learningQas` 与索引回读（幂等键 / groupId / workspaceId）；DOMPurify 3.5.2 净化良性 SVG 保留，脚本 / `onload` / `javascript:` 伪协议被剥离。
- 复跑：`node work/learning-increment2/probe.mjs`（退出码 0）。

## 门禁真实结果（2026-12-25 沙箱复跑）
| 项目 | 结果 |
|---|---|
| 类型检查 `tsc -p tsconfig.json` | 退出 0 |
| 代码检查 `oxlint` | 0 warning / 0 error（204 文件） |
| 纯函数 / 服务单测 `node --test test/*.test.ts` | **209 通过 / 0 失败 / 0 跳过** |
| 生产构建 `rspack build` | 成功；`dist` 284 文件、5,230,146 字节、89 JS |
| 浏览器探针 | IDB v12 3 项 + DOMPurify 4 项全部 PASS |
| 泄漏扫描 | 新增源码 / 测试 / 工作证据 / dist 无真实 Key、`.claude`、`settings.json`、`/home/user` 命中 |

## 遗留边界（不阻断，登记 TD）
- 会话内多选复选框 UI 入口尚未在聊天消息区铺开；服务批量成卡与钩子已就绪，选择器 / 批量候选确认留增量三（TD-026）。
- 学习域记录与会话记录的跨存储单事务原子性未闭环：学习批次自身 all-or-nothing，但与会话 staging 提交仍分处两个 IDB 事务（TD-029 残余）。
- 本轮未做真实模型调用、未宣称真机通过、未重出 APK；真机后台续流 / WebView 渲染差异随最终增量点验。
