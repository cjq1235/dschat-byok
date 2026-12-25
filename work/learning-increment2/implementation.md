# 增量二（真实功能接线）实现说明

> 对应方案与审核见 `docs/decisions.md` ADR-009、`docs/review/learning-cards-m0-m2-review.md`。本文件记录本轮落地范围、模块、门禁与缺口，不含凭据。

## 落地模块

### 领域编排与组合根
- `web/src/learning/services/cardService.ts`：成卡 / 候选 / 复习 / 级联编排；复用规则纯函数，端口注入。
- `web/src/learning/storage/root.ts`：共享 CardPort 组合根；`web/src/learning/storage/serviceRoot.ts`：共享 CardService 单例。
- `web/src/learning/services/policySettings.ts`：全局策略 + 会话覆盖 KvPort 持久化。
- `web/src/learning/services/archiveImport.ts`：v4 学习域导入合并（插入 / 合并 / 保留计数）。

### 聊天生命周期接线（适配层）
- `web/src/services/chat/learningHook.ts`：收尾回合消化、手动成卡、会话 / 工作区级联计数与软删。
- `web/src/services/chat/store.ts`：回复收尾后调用卡片消化钩子；会话删除级联。
- `web/src/services/chat/backup.ts`：`clearHistory(includeChatCards)` 普通聊天卡可选清理，学习卡与进度保留。

### 归档 v4 接线
- `history/format.ts`：`EXPORT_FORMAT_VERSION` 3→4；`MIN_EXPORT_FORMAT_VERSION=3`。
- `history/schema.ts`：manifest 接受 v3/v4，拒绝更新版本与过旧格式。
- `history/exportArchive.ts`：追加 `learning_workspaces / learning_qas / learning_groups / learning_cards` 四段。
- `history/importArchive.ts`：识别学习域条目，导入后经 `mergeLearningArchive` 幂等合并；未知段忽略。

### 状态与 UI
- `learning/state/cardsStore.ts`：卡片 / 组 / 候选 / 策略 / 复习队列状态仓库。
- `components/learning/CardsPanel.tsx`：复习 / 候选 / 管理 / 工作区四页签，会话策略选择器，导出菜单。
- `components/learning/CardsPolicySetting.tsx`：全局卡片策略设置（总开关 / 自动 / 手动 / 默认模式）。
- `components/learning/SafeSvg.tsx` + `svgSanitize.ts`：结构守卫 + DOMPurify 3.5.2 SVG 白名单净化与降级占位。
- `components/settings/SettingsDialog.tsx`：接入策略设置；删除确认增加「同时清理普通聊天衍生卡」勾选（默认勾选）。
- `components/messages/AssistantMessage.tsx`：手动「存为卡片」入口（按会话能力位显隐）。
- `components/sider/Sider.tsx`：记忆卡片面板入口。
- `app/App.tsx`：挂载 `CardsPanel`。

### 依赖
- `dompurify` `3.5.2`（精确锁定，运行时依赖）。

## 审核小问题修正
- O1：本地背景拼装最多取最近两轮可见上下文（`backgroundFill.ts` `slice(-2)`），测试同步锁定；不再取三轮。
- 基线计数口径：增量一基线 91 例、终态 181 例，证据保留在 `work/learning-increment1/`。

## 门禁真实结果（2026-12-25 沙箱复跑）
| 项目 | 结果 |
|---|---|
| `pnpm type` | 退出 0，无类型报错 |
| `pnpm lint` | 0 warning / 0 error（200 文件） |
| `pnpm test` | **194 通过 / 0 失败 / 0 跳过**（增量一 181 例保留，新增 13 例） |
| `pnpm build` | rspack 编译成功；`dist` 284 文件、约 5.22M（89 JS，含 licenses） |
| 泄漏扫描 | 新增源码 / 测试 / 工作证据 / `dist/` 无真实 Key / Bearer / `.claude` / `settings.json` / `/home/user` 命中；DOMPurify 已进产物 chunk |

## 未闭环（留后续里程碑，未宣称闭环）
- 学习工作区问答未接 Provider 门面；QA 记录自持版本 ID 落库、离线错误态、看板问答未接通（TD-025）。
- 会话内多选问答成卡未实现（TD-026）。
- DOMPurify 浏览器净化路径未做无头 / 真机复核（TD-027）；IDB v12 升级与端口语义未在真实浏览器 / WebView 实跑（TD-021）。
- 归档导入未纳入会话 staging 事务，事务原子性待闭环（TD-029）。
- 新视图文案未补 en i18n 键（TD-028）。
- 本轮未重出 APK、未做真机点验；未触发真实模型调用。
