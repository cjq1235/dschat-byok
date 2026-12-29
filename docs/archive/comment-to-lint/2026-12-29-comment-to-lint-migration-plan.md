# 方案：注释清零 + ESLint 根因指引规则全量迁移（待审核）

> 状态：**已被 v2 取代**（`2026-12-29-comment-to-lint-migration-plan-v2.md`；2026-12-29 审核否决：TS 7 无 JS API 致 typescript-eslint 不可用；R3/R7/R8 与代码事实不符；JSDoc 保留范围仅覆盖 13/742）。本文保留作对照。
> 原目标：删除 `web/src` 中承载「注意事项」的注释，把可静态判定的约定改写为 ESLint 自定义规则（报错自带规则原文、依据文档、修复方法），不可判定的怪癖落档 docs，README 只留索引。
> 前置调研：`docs/reference/fsrs-anki-export-research.md` 无关；本方案独立成立。

## 1. 目标与非目标

**目标**
- `web/src` 注释清零（含 JSDoc）；唯一例外：`ports/`、`services/` 导出函数的单行契约 JSDoc（见 R6）。
- 所有「注意事项」有三去处之一：ESLint 规则报错 / 类型系统编译错误 / docs 文档锚点。
- `pnpm lint` 退出码语义不变，门禁地位不变。

**非目标**
- 不改业务逻辑、不改测试断言语义（测试注释也清，但测试名应自解释）。
- 不追求把浏览器怪癖（Safari 键盘、视口时序）变成 lint——物理上做不到，落 docs。
- 不引入 eslint-plugin-import-x 等重型生态，除非现有规则覆盖不了（见 §4 风险）。

## 2. 工具链决策：全量迁移 ESLint 9 flat config

- 移除 `oxlint` 依赖，`pnpm lint` 改为 `eslint .`（范围对齐现有：`src test rspack.config.ts`，另加 `eslint-rules/` 自身）。
- 依赖（全部精确锁版本，选发布 ≥7 天的稳定版）：
  - `eslint@9.x`
  - `typescript-eslint@8.x`（parser + 推荐规则集，替代 oxlint 的 typescript-plugin 覆盖）
  - `eslint-plugin-jsdoc`（R6 契约注释门禁）
- 自定义规则不发包：`eslint.config.mjs` 内 `plugins: { local: { rules: {...} } }`，规则实现在 `web/eslint-rules/*.mjs`，用 `RuleTester`（eslint 自带）做单测。
- **过渡保护**：迁移完成前，CI/本地先 `oxlint && eslint` 双跑一个版本周期，比较两边报错集合无遗漏后再删 oxlint——防止静默丢失 oxlint 已覆盖的规则（如 correctness 类）。此步写入验收清单，不省略。

## 3. 注释处置流水线

```
全量注释扫描 → docs/comment-rules-map.md → 三分类 → 执行
```

1. `work/scan-comments.mjs`（新建探针，不入运行时）：AST 级提取全部注释块，输出「文件:行 | 类型(A规则/B-JSDoc/C-怪癖/D-噪音) | 内容摘要」。
2. 人工过一遍映射表（本方案唯一人工密集环节），每条注释标注去向：`rule:Rn` / `type` / `doc:docs/xxx.md#锚点` / `delete`。
3. **未标注去向的注释不许删**——这是防丢规则。

## 4. 自定义规则目录（eslint-rules/）

统一报错格式（messageId 模板，`data` 注入具体文件/符号）：

```
[LOCAL/R1] components/ 与 app/ 不得 import services/api、learning/storage 的实现
规则：分层单向依赖（展示层→领域层→协议层）
依据：AGENTS.md §4.3、docs/decisions.md ADR-009
修复：经 learning/storage/serviceRoot.ts 端口注入，或上移到 services/ 编排层
```

| ID | 规则 | AST 检查 | 来源注释/约定 |
|---|---|---|---|
| R1 | `no-upward-import` | ImportDeclaration 路径边界矩阵 | AGENTS §4.3 分层 |
| R2 | `no-dom-in-domain` | `learning/services|protocol` 内 `document/window/fetch/indexedDB/localStorage` 标识符与 `*.tsx` 引用 | AGENTS §4.2 可测才进主路径 |
| R3 | `no-secret-in-export` | `diagnostics/`、`export*` 路径出现 `apiKey/Authorization/Cookie/x-api-key` 标识符或字符串字面量 | AGENTS §4.4 凭据不下发 |
| R4 | `no-bypass-card-export` | 除 `exportCards.ts` 外禁止拼 `Front/Back/Tags` CSV 结构（匹配 `join(',')`+三列字面量模式，兜底用 import 检查） | ADR-012 决策 4 CSV 契约 |
| R5 | `no-direct-http-in-learning` | `learning/` 内 `fetch(`/`XMLHttpRequest`/`EventSource` 调用 | ADR-012 端口注入 |
| R6 | `jsdoc/require-jsdoc`（插件规则，非 local） | 仅 `learning/ports/`、`services/api/` 导出函数强制单行 JSDoc | 防端口契约随注释消失 |
| R7 | `no-hardcoded-model-id` | 禁止字符串字面量 `'deepseek-chat'` 等模型 ID 出现在非 providers 配置文件 | providers 配置单一事实源 |
| R8 | `no-raw-idb` | `learning/` 外禁止直接 `indexedDB.open`（必须经 storage 端口） | ADR-008 决策 4 存储适配分离 |

每条规则配 `RuleTester` 用例（正例放行 + 反例报错 + messageId 断言），测试文件放 `web/test/eslint-rules/`。

## 5. 类型系统承接（lint 表达不了的）

- `Rating`/`CardStatus` 已是联合类型则保持；幂等键前缀收敛为 `const` 模板字面量类型或 branded type，错前缀直接编译报错。
- `sourceKind` 判别联合若未判别化，补 `kind` 字面量判别——「chat 卡误走 learning 锚点」变编译错误。
- 评估后写进映射表 `type:` 去向，不预设全做。

## 6. 执行顺序（分支 `chore/comment-to-lint`，不与功能混）

1. **骨架**：装 eslint 依赖、flat config、`eslint-rules/` 空插件、`pnpm lint` 双轨（oxlint && eslint）。验证 `pnpm lint` 双绿。
2. **扫描**：`scan-comments.mjs` 全量跑，产出 `docs/comment-rules-map.md` 初稿 → 提交审核。
3. **规则**：按 R1→R8 顺序实现，每条规则独立 commit（规则 + RuleTester + 文档锚点）。规则先对**现有代码**跑，预期零误报（否则先调规则再谈删注释）。
4. **删除**：按映射表分批删注释（components → services/chat → learning → app → test），每批过 `pnpm type && pnpm lint && pnpm test && pnpm build`。
5. **收口**：双轨对比无遗漏 → 删 oxlint → README 加「编码约定」索引节（规则 ID ↔ docs 锚点）→ 更新 AGENTS.md 命令说明（`pnpm lint` 语义不变但实现变了，值得注明）。

## 7. 验收清单

- [ ] `pnpm lint` 退出码 0 且覆盖 src/test/rspack.config.ts 与原 oxlint 范围等价
- [ ] 自定义规则报错实测三要素齐全（规则/依据/修复），抽查 ≥5 条
- [ ] 258+ 单测全绿，type/build 绿
- [ ] `docs/comment-rules-map.md` 每条注释有去向标注，无未标注残留
- [ ] oxlint 双轨对比：迁移前后可判定违规集合无净减少
- [ ] README 索引 + docs 锚点可从报错文案一步到达

## 8. 风险与回退

- **eslint 首次引入**：供应链面变大，版本精确锁定；typescript-eslint 对 TS 版本敏感，升级需联动。
- **性能**：eslint+tseslint 明显慢于 oxlint（212 文件预计数倍耗时）；可接受则保留，不可接受则回退方案 B（oxlint 主跑 + eslint 只跑 local 规则子集）。
- **规则误报**：自定义规则对现有代码必须零误报才允许删对应注释；误报规则先修规则。
- **回退**：全部改动在独立分支，任何一批门禁红即停；oxlint 删除是最后一步，之前随时可整体回退。

## 9. 待审核决策点

1. eslint 版本线：eslint 9 flat config（推荐，新项目标准）vs eslint 8 eslintrc——默认按 9 做。
2. R4（CSV 契约）是否值得做 AST 级检查，还是只做 import 边界检查 + 单测兜底——实现时定。
3. JSDoc 保留范围：仅 ports/services 导出函数（推荐）vs 全删。
4. `test/` 目录注释是否同标准清零（建议同标准，但测试名需先自解释审查）。
