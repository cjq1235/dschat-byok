# 增量一（规则与存储基础）实现说明

> 对应方案：`deepchat-global-memory-cards-plan.md`、`deepchat-vibe-learning-port-plan.md`；审核：两份 review。本文件只记录本轮落地范围、模块、门禁与缺口，不含凭据。

## 新增 / 修改模块

### `web/src/learning/ports/cardPort.ts`（类型 + 端口）
- 实体：`FlashCard`、`CardGroup`、`LearningWorkspace`、`LearningQa`、`CardSourceRef`、`SourceQuote`、`ClozeState`、`BlockSnapshot`。
- 枚举：`SourceKind`、`Strategy`、`CardKind`、`CardStatus`、`GroupState`、`GroupMode`、`Rating`。
- `CardPort`：卡片 / 组 / 工作区 / QA 记录读写、软删恢复、幂等键查重、按组 / 会话 / 工作区 / 回复查询、候选列表。

### `web/src/learning/services/`（纯函数规则层）
| 文件 | 职责 |
|---|---|
| `srs.ts` | classify、parseCloze、SM-2 schedule、groupInterval 中位数、96h shouldAppend、pickNewCards 日上限；常量 WINDOW_MS/ALPHA/SYNC_TOL/DEFAULT_EASE/MIN_EASE/MAX_NEW_PER_DAY |
| `blocks.ts` | 13 类 VIEW_KINDS、scan/repair/toBlocks/parseBlocks、next 追问截断上限 |
| `visualRegistry.ts` | 13 类视图 normalize/validate、REL_WHITELIST、未知 kind 降级 |
| `cardPolicy.ts` | 全局策略解析、能力位独立、锁定常量（候选 7d / 回收站 30d / 超大组 30 / 模型背景关 / 模式 B auto 关）、覆盖前缀 |
| `cardEligibility.ts` | 成卡门槛明细表判定、原因码与文案；不虚构 `incomplete` 状态 |
| `cardIdempotency.ts` | FNV-1a 内容指纹、幂等键生成、来源一致性校验（聊天 / 学习锚点不混用） |
| `backgroundFill.ts` | 本地背景拼装、needsContext 判定、模型适配器接缝（默认关） |
| `groupMachine.ts` | 模式 A 整组状态机：evaluateRound / applyRoundResult / canTransition / sealGroup / shouldSeal / isOversized / activeCards / missingCardIds |
| `exportCards.ts` | JSON / Markdown / Anki CSV 三格式映射、csvCell 转义 |
| `archiveMapping.ts` | v4 学习域分区类型与路径、v3 兼容判定、to/fromArchive、mergeImportedCard 保留本机进度 |

### `web/src/learning/protocol/diagramBlock.ts`
- 图卡块类型接缝；SVG 清洗与渲染留 M4。

### `web/src/learning/storage/`
- `memoryCards.ts`：内存夹具，Node 单测复用。
- `indexedDbCards.ts`：IDB 适配，经共享 DB 连接访问新四存储。

### `web/src/services/chat/db.ts`（既有存储扩展）
- `DB_VERSION` 11→12；新增 `cards / cardGroups / learningWorkspaces / learningQas` 存储与索引；导出 `getSharedDB()` 供适配复用；既有 `sessions / sessionSummaries / files / 暂存` 不迁移不改写。

## 新增测试（`web/test/`）
- `learningSrs / learningBlocks / learningVisualRegistry / learningPolicy / learningEligibility / learningIdempotency / learningBackgroundFill / learningGroupMachine / learningExport / learningArchive / learningCardPort` 共 11 个规则 / 端口夹具用例文件。
- `mermaidContract.test.ts`：Mermaid 普通聊天链路静态契约。
- `learningFixtures.ts`：测试卡片 / 组 / 工作区 / QA 工厂。
- `structure.test.ts`：扩展学习方向依赖约束与纯函数白名单。

## 门禁结果（沙箱实跑）
- `pnpm type`：退出 0。
- `pnpm lint`：0 warning / 0 error。
- `pnpm test`：181 通过 / 0 失败（基线 91 例保留，新增约 90 例）。
- `pnpm build`：成功；dist 284 文件、约 5.7M。
- 泄漏扫描：新源码 / 测试 / 工作证据 / dist 无 Key、Bearer、`.claude`、`settings.json`、`/home/user` 路径。

## 未闭环（留增量二及后续里程碑）
- 成卡管线、复习队列、工作区 / 组 / 候选管理与设置 UI、状态 store 接线。
- 真实 IndexedDB 升级与读写浏览器 / 真机复核。
- v4 归档运行时版本提升、暂存事务、ZIP 读写与导入 / 导出接线。
- SVG 清洗、组件渲染单测、真实模型背景填充与自动成卡链路。
- 本轮未重出 APK、未做真机点验。
