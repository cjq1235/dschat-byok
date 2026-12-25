# 增量一（规则与存储基础）实施前基线核对

> 日期：2026-12-25。范围：`chat-app/web/`。本文件只记录基线实跑结果与方案核对，不含任何凭据、Key 或本机绝对路径取值（路径仅以仓库内相对路径引用）。

## 1. 基线门禁实跑（未改动任何产品源码前）

| 门禁 | 命令 | 真实结果 |
|---|---|---|
| 纯函数单测 | `pnpm test`（node:test + tsx，`test/*.test.ts`） | **91 通过 / 0 失败 / 0 跳过**；18 个 `.test.ts` 文件 |
| 类型检查 | `pnpm type`（`tsc -p tsconfig.json`） | 退出码 0，无类型报错 |
| 代码检查 | `pnpm lint`（oxlint） | 0 warning / 0 error，159 文件 |

### 单测分布（实测，沿用既有计数口径）
attachmentsGate 5、branches 5、compat 3、diagnostics 3、draftsPersistence 5、errors 6、historySchema 3、parseEvent 5、providersCodec 5、providersConfig 6、reply 10、scheduler 6、settingsIsolation 5、sse 6、storage 3、structure 5、utils 4、view 5。

## 2. 存储 / 归档版本核对

| 项 | 方案声称 | 源码实测 | 判定 |
|---|---|---|---|
| IndexedDB 版本 | `DB_VERSION = 11` | `src/services/chat/db.ts:6` 实测 `11` | ✅ 一致 |
| IDB 既有 store | `sessions / sessionSummaries / files / sessionsStaging / filesStaging` | `db.ts` ChatDB 接口 5 个 store，升级回调只补缺存储/索引、不迁移旧消息 | ✅ 一致 |
| 归档格式版本 | `EXPORT_FORMAT_VERSION = 3` | `src/services/chat/history/format.ts:12` 实测 `3` | ✅ 一致 |
| 归档结构 | `manifest.json / chat_sessions/<id>.json / chat_session_index.json / 附件原件` | `history/paths.ts` 路径规则一致 | ✅ 一致 |

## 3. Mermaid 普通聊天链路核对（增量一不改其语义）

- 触发：围栏代码块语言串 `toLowerCase() === 'mermaid'`，大小写不敏感；行内代码不命中；用户消息为纯文本不渲染 Markdown（`components/markdown/CodeBlock.tsx:82`、`MarkdownAstRenderer.tsx`、`messages/UserMessage.tsx`）。
- 渲染：`import('mermaid')` 懒加载 + 串行队列 + `securityLevel: 'strict'` + `startOnLoad:false` + `suppressErrorRendering:true`；`<img`/`<image` 标签转义；唯一 SVG 注入点在 `MermaidDiagram.tsx`。
- 流式/失败：流式阶段保留上次有效图、100ms 调度合并；片段失败裁末行重试，前缀也不完整则保留已有图；仅结束后仍失败才显式「渲染失败」；卸载丢弃在途结果。
- 现状缺口：`web/test/` 全目录 grep 无 `mermaid/Mermaid` 专项断言；Mermaid 行为当前不被单测锁定。增量一只补必要的纯函数 / 静态结构专项测试，不伪造组件单测（无 jsdom），不改 `mermaid.ts / MermaidDiagram.tsx / CodeBlock.tsx` 触发与渲染语义。

## 4. 其他基线事实

- 回复状态枚举 `ReplyStatus = 'pending' | 'streaming' | 'done' | 'stopped' | 'error'`（`services/chat/types.ts:74`），**无 `incomplete` 状态**；实现门槛函数时不虚构该枚举。
- 可成卡对照基线：`isUsableReply` 收 `done/stopped`、非 refusal、非模板、正文非空（`chat/reply.ts`）。
- 存储端口：`KvPort` / `SessionPort`（`storage/ports.ts`）；内存夹具 `storage/memory.ts`；IDB 适配 `storage/indexedDbSession.ts` 委托 `chat/db.ts`。
- 既有结构门禁 `test/structure.test.ts`：协议层不反向依赖领域/展示；展示层不直连协议；`PURE_MODULES` 显式白名单内纯函数模块不得出现 `document/window/localStorage/sessionStorage/fetch/navigator` 直连。

## 5. 基线漂移记录

- 未发现方案与当前源码的实质冲突。
- 待增量一落地后复核：`DB_VERSION` 11→12、归档映射 v4 规则就位但运行时版本号与事务接线留增量二；既有 91 断言不删不放宽。
