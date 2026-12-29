# 方案 v2.4：约束代码化与注释处置解耦（修订待重审）

> 状态：**修订待重审，未实施**。取代 `2026-12-29-comment-to-lint-migration-plan.md`（v1，审核否决）及本文件此前的 v2 / v2.1 / v2.2 / v2.3 草稿；v1 保留作对照。
> 一句话：已有结构测试继续唯一承接分层与纯函数约束，不重复造两套规则；ESLint 只承接注释守门。其余注释按**句**标注去向，进 rule / test / type / docs / 删除 / 原地保留。oxlint 不动，ESLint 仅作为本地规则引擎引入，用 Babel 解析链与 TS 版本解耦。

## 0. 前置条件与本次修订结论

### 0.1 两个实施前置条件（缺一不可）

1. 本方案经 owner 审核通过，且 §10 三个决策点已拍板。审核前**不安装依赖、不修改 `web/`、不删注释**。
2. 默认排在 `docs/handoff.md` §6 第 4 项所列未覆盖场景及相应**全应用真机 P0 验收完成之后**再开工。当前真机只完成了学习卡片局部 R1，不能把局部通过外推为 P0 完成。
   - 若 owner 另行批准并行，只能在独立分支实施，**不得合入 `main`、不得发布、不得占用真机验收环境**，直到 P0 收口；并行不是默认路径。

### 0.2 v2.2 的关键修订

| 事项 | v2.2 结论 |
|---|---|
| 与 `structure.test.ts` 重叠 | **撤销拟新增的 `local/layering-import`、`local/domain-purity`**。现有结构测试保留为唯一实现，不替代、不并存双写，也不削弱其对 type-only import 的检查 |
| lint 规则数量 | 只新增 `local/comment-policy`；分层 / 纯函数相关注释的去向是既有或新增**测试**，不是为了迁移而重复造 ESLint 规则 |
| F2 误报与白名单 | type-only import 的新规则误报问题随重复规则撤销而消解；本地规则若需例外，只允许带理由的单行 disable，逐条随 PR 审查，禁止文件级豁免 |
| F3 CSS / HTML / 构建配置 | TS/TSX 与 `rspack.config.ts` 走 Babel AST；`.module.css` 与 `src/index.html` 纳入同一映射表，用轻量注释提取器处理，不引 stylelint / HTML lint |
| F5 删除耦合 | 映射项只有 `ready` 才可删；`rule:` 对应规则未验收、`test:` / `type:` / `doc:` 对应承接未落地时一律 `pending`，禁止删除 |
| S3 PR 粒度 | 固定三 PR：A 工具链与注释规则骨架（零删除）；B 前置承接、扫描器与映射表审核稿（零删除）；C 分批删除与逐目录守门 |
| 前置承接的代码复核 | T1 改测公共 CSV 入口后再私有化 helper；T2 改为协议层持有模型 ID 单一事实源，Provider 向下复用；T4 只补真实缺口。T3 缺真实 IndexedDB 故障夹具，**暂缓且保留原注释**，不新增未批准依赖 |

沿用此前正确的原则：未标注去向不许删；默认 `keep`；独立分支、分批处置、每批全门禁；浏览器怪癖不 lint 化；规则对现有代码零误报才允许开启；每条新增 ESLint 规则配 RuleTester。

### 0.3 v2.3 送审前一致性复核

| 事项 | v2.3 修正 |
|---|---|
| 状态机 | 删除类去向走 `pending → ready → done`；`keep` 经人工审核后走 `pending → done`，不再要求先成为可删除的 `ready`。承接失效或匹配歧义会冻结并退回人工复核 |
| T4 去向 | T4 是诊断行为测试，归 `test:`，不再列为 `type:`；`type:` 仅承接 T1 / T2 或另经审核的类型 / API 小项 |
| 动态验收基线 | PR A 动工前记录目标基线的测试总数与结构用例；验收要求“基线 + 实际新增”，不把当前 258 项、7 个结构用例或 20 个 ports 导出写死为未来验收集合 |
| F5 摘要完整性 | `doc:` 与 `rule:` / `test:` / `type:` 一样，承接未落地不得删除 |
| 工具指令与 unused 检查 | 既有两处面向 oxlint 规则的 `eslint-disable-next-line` 若原样保留，会被未启用对应规则的 ESLint 判为 unused；PR A 先等价改写为 `oxlint-disable-next-line`，再对 ESLint 指令启用 unused 报错 |

### 0.4 v2.4 独立审查修订

| 审查发现 | v2.4 闭环方式 |
|---|---|
| 文件级 disable 会同时压住 `comment-policy` 自身 | 新增独立原始指令审计与 ESLint 集成测试；RuleTester 只验证规则语义，不把 linter 行为冒充规则行为 |
| `work/` 无法自然解析 `web/node_modules`，严格 TS 也未启用 `allowJs` | `work/` 以 `web/package.json` 锚定 `createRequire`；本地 `.mjs` 规则提供 `.d.mts`，`work/` 检查器由 TS 测试经子进程调用，禁止无说明 `@ts-ignore` |
| `ready` 缺验收证据，且字面 `delete` 检查可能漏掉其他删除类去向 | 增加门禁证据与人工语义复核字段；删除脚本接收显式 ID 清单，并检查五类所有拟移除项 |
| `keep` 加 `why:` 与文本变化冻结冲突 | 分离 `originalText/originalHash` 与 `currentText/currentHash`；审核批准的加前缀在同一处置中更新当前哈希，ID 不变 |
| A/B 并行的工具链依赖不明 | B 若并行只能基于 A 建 stacked branch，A 合入后 rebase；回滚范围相对 A，不把并行理解为从 main 独立起步 |
| PR C 可能自行扩张规则 | 本期 `rule:` 只允许 `local/comment-policy`；其他新规则必须重新经 owner 变更审核 |
| T1 防绕过措辞过度、状态更新过早 | T1 收窄为“公共入口覆盖转义契约、内部 helper 不暴露”；方案状态在全部门禁和回滚核对后最后更新 |

## 1. 已核实的事实基础

| 事实 | 证据与边界 |
|---|---|
| `typescript@7.0.2` 为 Go 原生版，无可供 typescript-eslint 使用的 TS 5.x JS API | `web/package.json` 与已安装的 `node_modules/typescript/package.json`；因此不采用 v1 的 typescript-eslint 路线 |
| 当前 `pnpm lint` 只运行 `oxlint src test rspack.config.ts`；`pnpm test` 的 glob 是单层 `test/*.test.ts` | `web/package.json` 的 scripts；RuleTester 测试必须平铺，不能放子目录 |
| oxlint 已启用 `import/no-cycle`、`import/no-default-export`、`react/exhaustive-deps` 等规则 | `web/.oxlintrc.json`；本期原样保留，不做双轨迁移或规则集合 diff |
| `web/test/structure.test.ts` 已有 7 个结构测试 | 覆盖扫描集非空、协议层不反向依赖、展示层不直连协议、Provider 不依赖展示、学习规则层不依赖展示/协议/存储、ports/protocol 不依赖实现、指定纯函数模块不碰副作用全局 |
| 既有结构测试把 `import type` 也纳入依赖边；纯函数清单覆盖 `services/chat/**`、`services/api/**`、`services/providers/**`、`utils/**` 与 `learning/**` | `structure.test.ts` 的 `importSpecRe`、`PURE_MODULES`；比此前 v2 两条拟新增规则范围更广，故不能用较窄规则替代 |
| 结构测试有明确已知边界 | 静态字符串形式的 `import()` / `require()` 已扫描；运行时拼接模块名不可解析，继续由 TD-016 跟踪，不在本期宣称解决 |
| `learning/ports/cardPort.ts` 有 20 个顶层导出，包含 type、interface，并非只有函数声明 | 文件逐条核对；ports 规则必须覆盖所有顶层导出形式 |
| `src/index.html` 当前无 HTML 注释；多个 `.module.css` 文件存在布局 / 响应式说明注释；`rspack.config.ts` 有构建与旧 WebView 兼容说明 | 本轮 grep / 逐文件核对；三者均纳入映射范围 |
| 全仓唯一 IDB 创建入口是 `services/chat/db.ts`；`learning/storage/indexedDbCards.ts` 经 `getSharedDB` 共享 | 既有代码扫描结论；不新增 `no-raw-idb` 重复规则 |
| `db.ts` 有 6 处显式事务中止；现有 Node 测试没有真实 IndexedDB 中途故障夹具，只有内存 `CardPort` 的提交失败注入 | 不用内存端口失败冒充真实 IDB 回滚证据；T3 暂缓，事务原注释保留，另案确定故障注入环境与验收 |
| CSV 构造单点在 `exportCards.ts`，但 `learningExport.test.ts` 直接导入 `csvCell` | T1 仍可将 helper 私有化，但必须先把转义断言改走 `toAnkiCsv` 公共入口并保留原有特殊字符覆盖 |
| `services/api/types.ts` 手写 `ChatModel` 联合，`services/providers/config.ts` 另有两份模型预设 | T2 在协议层定义只读模型 ID 常量并派生 `ChatModel`，Provider 配置向下复用；禁止让 `services/api/**` 反向依赖 `services/providers/**` |
| `recordError` / `recordRequest` 已有写入入口脱敏测试，`reportBoundaryError` 尚无直接覆盖 | T4 保留现有用例，只补错误边界的 Error / 非 Error、stack / componentStack 脱敏覆盖，不重复建设 |
| src 既有 171 个 ts/tsx、test 既有 41 个测试文件；ports + api 的导出函数 JSDoc 远少于全部注释 | 这是此前扫描基线，只用于规模估计；解析验收以执行时实际文件清单和计数为准，不写死“212 文件”而漏掉构建配置 |

## 2. 约束归属：结构测试唯一实现，ESLint 不重复守门

### 2.1 既有结构测试继续保留

`web/test/structure.test.ts` 是分层方向与纯函数边界的**唯一机械实现**：

- 不因本方案删除、放宽或跳过其中任何测试。
- 展示层对 `learning/storage/**`、`services/chat/db.ts` 等新增边界，以及 `indexedDB` / `XMLHttpRequest` / `EventSource` 等新增副作用标识，如映射表确有需要，优先**扩充结构测试及对应反例**，不再另写同义 ESLint 规则。
- `import type` 继续按现有口径纳入检查。此前拟新增 ESLint 规则时的“type-only import 是否豁免”不再存在；本方案不以类型擦除为由削弱架构依赖约束。
- 结构测试的报错与修复说明如需修改，路径、符号与文档锚点同样纳入 §3.4 的文案校验。

**不采用并存双写**：同一约束不得同时维护一份结构测试矩阵和一份 ESLint 矩阵。若未来确需编辑器内即时反馈，须另行评审“由共享边界数据生成两种检查”或完整替换方案，不能在本方案内顺手增加。

### 2.2 映射表如何使用既有测试

分层 / 纯函数相关注释优先标 `test:web/test/structure.test.ts#<现有用例名>`，直接复用现有承接，不伪造新规则产出。只有现有断言未覆盖该句约束时，才在 PR B 先补结构测试反例与实现，再把映射项置为 `ready`。

## 3. 轨道 A：注释守门（ESLint）

### 3.1 工具链

- `pnpm lint` 调整为 `oxlint src test rspack.config.ts && eslint src test rspack.config.ts eslint-rules eslint.config.mjs`。oxlint 配置原样不动；两者都成功才退出 0。
- flat config 显式声明 `files`：`src/**/*.{ts,tsx}`、`test/**/*.ts`、`rspack.config.ts`、`eslint-rules/**/*.mjs`、`eslint.config.mjs`。不能只靠 CLI 目录参数推定 TS/TSX 被展开；冒烟清单逐一核对实际文件、扩展名与数量。
- 仅新增 4 个 devDependencies，实施时选择发布已满 7 天的精确版本：`eslint@9`、`@babel/core`、`@babel/eslint-parser`、`@babel/preset-typescript`。**不引入** typescript-eslint、eslint-plugin-import、eslint-plugin-react、eslint-plugin-jsdoc、stylelint。
- 扫描器使用 `@babel/core` 的解析 API，与 ESLint 共用 Babel 配置和 preset，不直接依赖传递安装的 `@babel/parser`，避免“扫描器又引一套解析器”。`work/*.mjs` 通过以 `../web/package.json` 为锚的 `createRequire` 解析该 Web devDependency，不依赖仓库根目录偶然存在的 `node_modules`。
- 规则实现为 `web/eslint-rules/*.mjs`（纯 ESM、零运行时依赖），`eslint.config.mjs` 内联本地插件，不发包。供 strict TS 的 RuleTester 导入时，规则旁提供同名 `.d.mts` 类型声明；`work/` 检查器一律由 TS 测试通过 `child_process` 调用并校验结构化结果，不直接做无类型 import，也不用无说明 `@ts-ignore` 绕开。
- Babel parser 不启用 `project` / project service；`rspack.config.ts` 因而无需 tsconfig 特判，但必须在冒烟中实际解析。`src/**`、`.tsx`、`test/**`、`.mjs` 与构建配置均要覆盖。
- 在 flat config 的 `linterOptions` 中开启 `reportUnusedDisableDirectives: 'error'`，防止失效豁免长期残留；它是 ESLint linter 行为，不写成 `comment-policy` 自身的 RuleTester 能力。
- 冒烟验收：输出实际扫描文件清单与数量，目标文件零解析错误；`pnpm type` 不受 Babel 链影响。失败则停止，不进入删除阶段。

<a id="comment-policy-contract"></a>
### 3.2 唯一新增规则：`local/comment-policy`

| 模式 | 规则 | 初始范围 |
|---|---|---|
| 允许区 | `learning/ports/**` 的契约注释、工具指令注释、经审核的 `why:` 理由注释 | 全量启用 |
| ports 必填 | 文件顶部有模块契约；当前 20 个、实施时实际存在的全部顶层导出每个至少有 1 行 JSDoc，type / interface / 函数 / const 箭头函数都覆盖 | PR A 全量启用；缺失处只补文档，不删代码注释 |
| 禁止区 | 非 `learning/ports/**` 的 `src/**`，以及 `rspack.config.ts`；禁止复述代码、无去向的描述性注释 | PR C 按目录 dry-run 后分批开启 |
| 明确排除 | `test/**` 不开禁止模式；`eslint-rules/**`、`eslint.config.mjs` 只解析和跑常规 lint，不开注释禁止模式 | 全期不变 |

ports 模块契约采用三行模板，避免把 `require-jsdoc` 误写成只覆盖函数声明：

```ts
/**
 * 本模块的消费者、提供的端口 / 类型，以及所属架构层。
 * 关键输入 / 输出与不变量；纯类型模块明确写“仅类型契约”。
 * 副作用、生命周期与失败语义；无运行时副作用时明确写“无”。
 */
```

每个顶层导出另配至少一行语义说明；不要求机械重复 `@param` / `@returns`，只有导出函数确实需要时才补输入、输出与异常约束。

指令注释与本地规则豁免：

- `db.ts` 的 `eslint-disable-next-line no-console` 与 `rspack.config.ts` 的 `eslint-disable-next-line import/no-default-export` 实际都豁免 oxlint 规则；PR A 先将二者等价改写为 `oxlint-disable-next-line <原规则名>`，避免 ESLint 在未启用这些规则时把指令判为 unused。改写前后都用 oxlint 验证抑制语义不变，且不计入注释删除量。
- `@ts-*` 与 `oxlint-disable` 不当作普通描述注释删除；不得为 oxlint 规则新增 ESLint disable 指令。
- **禁止**文件级 `/* eslint-disable */`、无规则名的整段 disable，以及无理由的本地规则豁免。
- 如确需豁免本地规则，只允许 `// eslint-disable-next-line local/comment-policy -- <具体理由>`，必须在映射表登记为 `keep`，并在对应 PR 中由审查者逐条确认；不能用豁免把整批误报压绿。`comment-policy` 的普通内容优先用 `why:`，不以自豁免替代理由说明。
- 新增独立原始指令审计器 `work/check-lint-directives.mjs` 与平铺测试 `web/test/lint-directives.test.ts`。它直接检查 ESLint 目标文件的注释指令，拒绝文件级 / 区域级 disable、无规则名 disable、非 next-line 形式及无理由的本地规则豁免；即使有效 file-level disable 已让 `comment-policy` 完全不报，原始审计仍必须失败。
- `comment-policy` 的 RuleTester 只验证规则自身语义，包含无理由豁免报错与带理由单行豁免放行。另用加载实际 flat config 的 ESLint `Linter` / CLI 集成测试验证：unused disable 报 error、有效文件级 disable 被上述独立审计拒绝；不把这两种 linter / 审计行为写成规则自身的 invalid 用例。

报错文案模板：

```text
[LOCAL/comment-policy] 此处不允许描述性注释
规则：保留 ports 契约、工具指令或带具体理由的 why: 注释；其余先登记并完成承接或删除
依据：docs/superpowers/plans/2026-12-29-comment-to-lint-migration-plan-v2.md#comment-policy-contract
修复：复述代码→delete；行为约束→先落 test:；类型约束→先落 type:；外部事实→先落 doc:；必要理由→why:

[LOCAL/comment-policy] ports 缺少模块契约或顶层导出 JSDoc
规则：文件顶部三行模块契约；每个顶层导出至少一行语义说明
依据：docs/superpowers/plans/2026-12-29-comment-to-lint-migration-plan-v2.md#comment-policy-contract
修复：说明消费者、输入 / 输出、不变量、副作用与失败语义；纯类型明确标注无运行时副作用
```

### 3.3 验证“会报”与零误报门槛

- RuleTester 测试平铺在 `web/test/lint-*.test.ts`，不改 `pnpm test` glob；验收时核对输出确实包含这些文件。
- `comment-policy` 至少 4 个 valid、4 个 invalid 用例，覆盖块注释、行注释、JSX 注释、ports 的 type/interface/箭头函数导出、上述豁免形式；至少 2 个 invalid 取自真实代码形态。
- 禁止模式在某目录开启前，先对该目录 dry-run。任何误报都先修规则或保留注释，不得为了零报错删掉仍有价值的句子。

<a id="message-anchor-checks"></a>
### 3.4 文案与锚点校验

新增 `work/check-rule-messages.mjs` 与平铺测试 `web/test/lint-messages.test.ts`：

- 抽取本地规则文案中的文件路径、符号名、`docs/<file>#<anchor>`，逐一确认存在；本文使用显式锚点 `comment-policy-contract`、`comment-map-contract`、`message-anchor-checks`，防止标题改名造成死链。
- 对结构测试若新增 / 修改的修复指引采用同一校验。
- `test:` / `doc:` 的用例名和锚点由映射表校验脚本检查，不以“文档文件存在”代替“具体锚点存在”。

## 4. 轨道 B：注释扫描与逐句处置

### 4.1 扫描范围与解析方式

`work/scan-comments.mjs` 是探针，不进入运行时产物：

| 输入 | 解析方式 | 说明 |
|---|---|---|
| `src/**/*.ts`、`src/**/*.tsx`、`rspack.config.ts` | Babel AST comments | 不沿用旧探针的手写 TS 状态机，避免模板字符串 `${}` 误报 |
| `src/**/*.module.css` | 仅提取 `/* ... */` 的轻量扫描器 | 不引 stylelint；每条注释仍进入映射表，处置结果可复查 |
| `src/index.html` | 提取 `<!-- ... -->` | 当前基线为 0 条，扫描器必须报告扫描文件存在且为 0，不能因空集漏扫 |
| `test/**/*.ts` | Babel AST comments | 只登记与处置复述断言的注释；不开禁止模式 |

TS/TSX 每个注释节点按句切分（中文句号、英文句号、分号、换行；小数、URL、版本号与代码标识不得被机械切碎，可疑时人工合并）。每句在首次入表时分配持久 ID（如 `c000001`，只递增、不按行号重算），记录：不可变的 `originalText/originalHash`、随审核处置更新的 `currentText/currentHash`、当前文件 / 行号、注释类型、附着节点、启发式标签、去向、状态、门禁证据、人工语义复核与审核备注。**行号只用于定位，不是身份**。

复扫时依据既有映射的文件、`currentHash` 与附着节点重新关联；删除前文导致行号变化时 ID 不变，文本变化、重复句或关联歧义必须转人工，禁止静默当成“旧句删除 + 新句新增”。`keep` 的唯一合法文本转换是添加经审核的 `why:` 前缀或指令理由：ID 不变，并在同一处置中更新 `currentText/currentHash`，最终复扫按更新后的当前文本校验；其他文本变化仍冻结并转人工。删除类条目完成后以 `currentText/currentHash = null` 表示预期源码中不再存在，不能用原文复扫命中。启发式标签只辅助排序，**去向由人判定**。

### 4.2 CSS 与 HTML 的明确处置

- CSS 中描述选择器表面行为的复述句可 `delete`；响应式截断、点击穿透、旧内核兼容等理由优先 `test:`（确有可测行为时）、`doc:`（外部事实）或 `why:`（必须共位的理由）。
- HTML 当前无注释，不制造删除量；后续若扫描到注释，按同一六类映射，未登记不得删除。
- CSS / HTML 不做 lint 化，也不承诺清零。最终复扫时，只允许映射表中登记为 `keep` 且带 `why:` 的注释或工具指令残留；新增未登记注释会使映射校验失败。

<a id="comment-map-contract"></a>
### 4.3 六类去向与状态机

| 去向 | 适用 | 填写与验收要求 |
|---|---|---|
| `rule:local/comment-policy` | 规范性且该已批准规则确能判定 | 规则存在、RuleTester 与集成测试绿、目标目录 dry-run 经人工确认零误报；未满足前为 `pending`。本期不得指向其他规则，新增规则须重新经 owner 变更审核 |
| `type:<T编号>` | 可由类型或模块 API 承接 | 指向 §5 的 T1 / T2 或另经审核的小项；对应改动已落地且 `pnpm type` 绿才为 `ready`，不预写未来提交号 |
| `test:<文件>#<用例名>` | 行为、事务、分层、副作用或诊断脱敏约束 | 指向具体用例；T4 及新增用例必须先实现并通过，不能只写一个测试路径 |
| `doc:<路径>#<锚点>` | 浏览器怪癖、外部事实、模块职责 | 文档与具体锚点先存在；浏览器怪癖进入 `docs/browser-quirks.md` |
| `delete` | 复述代码、命名已自解释 | 人工确认无行为 / 历史 / 外部事实信息后才为 `ready` |
| `keep` | 必须共位的“为什么”或经审查的指令豁免 | 普通理由加 `why:` 前缀；本地规则豁免另带理由并接受 PR 审查 |

状态机按去向分流：

- `rule:` / `type:` / `test:` / `doc:` / `delete` 正常走 `pending → ready → done`，其中 `done` 表示对应句子已按审核结果删除，且本批门禁已通过。
- `keep` 经人工审核后走 `pending → done`，其中 `done` 表示处置完成，**原文或经批准的 `why:` 变体仍保留**，不经过表示“可删除”的 `ready`。
- 扫描初稿中所有句子的默认状态是 `pending`，未填写去向不得变成 `ready`。安全默认是保留：拿不准的句子留在原处且不参与删除；人工确认理由后才能登记为 `keep` 并完成处置。
- 承接目标失效、非批准文本变化或匹配歧义会立即冻结该项并退回人工复核；复核前不得删除。已删除项如需恢复，按正常代码审查回退对应 commit，不伪造新的状态跳转。

`ready` 的结构化验收证据与人工边界：

- 每项记录 `gateEvidence`（承接 PR / commit 与可复现的门禁报告路径或 CI 链接）及 `semanticReview`（`pending/approved`、复核人、备注）。不预写未来提交号；证据在承接完成后回填。纯 `delete` 无承接门禁，但必须先有人工“无行为 / 历史 / 外部事实信息”的 approved 复核。
- `rule:` 必须有 RuleTester / 集成测试与目标目录 dry-run 证据，人工 approved 明确确认零误报；`test:` 必须有测试通过证据，人工 approved 明确确认该用例覆盖原句语义；`type:` 必须有 `pnpm type` 与相关门禁证据，人工 approved 确认 API / 类型契约；`doc:` 必须锚点存在且人工 approved 确认内容承接完整。
- 脚本机械校验去向格式、目标存在、证据字段完整、状态合法与全门禁退出码；脚本**不能**自行证明测试语义覆盖或 dry-run 零误报，这两项必须由人工签署。缺任一必需证据或 approved 复核均不得为 `ready`。

删除硬门禁：

1. `rule:` 对应规则未按 §3 验收，句子不得删除。
2. `test:` / `type:` / `doc:` 的承接未落地，句子不得删除。
3. 删除批次必须与承接项同批或晚于承接项；禁止“先删注释，后续再补规则 / 测试”。
4. PR C 每批向脚本传入本批**显式 ID 清单**，脚本检查其中所有拟从源码移除的条目——`rule:`、`test:`、`type:`、`doc:`、`delete` 五类——均为 `ready` 且证据 / 人工签署完整。任一 `pending`、清单外删除或证据缺失即整批停止；不能只检查字面去向为 `delete` 的条目。

示例：`db.ts` 的“同步抛出的错误需显式中止，避免只提交部分移入”在 T3 暂缓期间登记为 `keep`，保留原文，不为了形成删除量而改标 `test:`。未来另案具备真实 IndexedDB 故障注入能力并验收后，才可把对应句子改为 `test:<文件>#<用例名>` 并进入删除评审。

### 4.4 分批与守门开启

建议目录顺序：`components` → `services/chat` → 其余 `services/*` → `learning` → `app` / `utils` / `i18n` → `rspack.config.ts` + CSS/HTML → `test`。

每批执行：复扫 → 人工核对映射 → 提交本批显式 ID 清单并由脚本证明五类拟删除项全部为 `ready` → 删除或加 `why:` → 同步更新 `currentText/currentHash` → 全门禁 → dry-run → 开启该目录 `comment-policy` 禁止模式（适用时）→ 将通过门禁的删除项置 `done` → 独立 commit。

- 批次按目录组织以便审查，但**不得跨承接项提前删除**；`pending` 项不进入本批删除集，留在原处并进入下一批评审，不能用“本批全部 ready”的措辞隐式把它改成可删。清单外出现删除、五类任一项证据不足或人工未签署，均整批停止。
- 文件头 JSDoc 同样逐句人工判定，**不预设 `delete`**；仅复述且命名已自解释的句子可标 `delete`，模块职责未被 `docs/architecture.md` 覆盖时先补 `doc:` 锚点再删，拿不准则 `keep`。
- `test/` 只删复述断言的句子，用例意图与约束说明保留；不开启禁止模式。
- 每批门禁：`pnpm type`、`pnpm lint`、`pnpm test`、`pnpm build`。任一项失败即停并回退本批，不把红门禁带入下一批。

## 5. 前置承接清单（PR B；行为不变；各自独立 commit）

| ID | 改动 | 承接对象与门禁 |
|---|---|---|
| T1 | 先把 `learningExport.test.ts` 的 `csvCell` 直测改为经 `toAnkiCsv` 断言逗号、引号、换行与普通值，再移除 `exportCards.ts` 中 `csvCell` 的 `export` | 公共入口已覆盖原有转义契约，内部 helper 不再暴露；特殊字符覆盖不得减少；`pnpm type` + 导出测试。此项不宣称阻止调用方另写 CSV 路径 |
| T2 | 在 `services/api/types.ts` 定义只读 `CHAT_MODELS`，令 `ChatModel = typeof CHAT_MODELS[number]`；`services/providers/config.ts` 的两通道预设复用该常量，并加精确类型等价断言；两个默认模型值显式受 `ChatModel` 约束 | 可用模型 ID 集合只在协议层定义一次，Provider 仍负责选择默认值，依赖方向为 Provider → api；`pnpm type` + Provider / 结构测试 |
| T4 | 保留 `recordError` / `recordRequest` 现有写入入口测试；补 `reportBoundaryError` 的 Error / 非 Error 及 message / stack / componentStack 脱敏用例 | 承接诊断脱敏注释；从 `formatDiagnostics()` 与读取接口断言，不只测脱敏 helper |

**T3 暂缓，不属于 PR B 验收项。** 现有 `learningArchiveTransaction.test.ts` 注入的是内存 `CardPort.commitLearningBatch()` 失败，不能证明 `db.ts` 内部 `move()` 在真实 IndexedDB 中途失败时 sessions / files / staging 全部不变。当前 Node 测试也没有真实 IndexedDB 故障夹具。本期不引入 `fake-indexeddb` 等未批准依赖，不用 mock 自证实现；事务注释按 §4.3 登记 `keep` 并保留。后续如需补证，另案评审真实浏览器 / 无头 Chromium 故障注入或其他可信环境，再核对完整不变性。

可选的 `withTx` 事务收口**默认不做**。若后续要做，另立方案；不在本迁移中扩大代码结构 diff。branded type、判别联合等同样不在本期。

## 6. 三 PR 执行计划

### PR A：工具链 + 注释规则骨架（零删除）

动工前先在目标基线运行完整门禁，记录 `pnpm test` 实际通过数、跳过数与 `structure.test.ts` 用例清单，作为本 PR 的防回退基线；当前文档中的 258 项与 7 个结构用例只代表现状，不替代这次记录。

1. 安装并锁定 §3.1 的 4 个依赖，完成含显式 `files` 与 `linterOptions` 的 flat config、Babel 配置与空本地插件。
2. 将 `db.ts` 与 `rspack.config.ts` 中两处面向 oxlint 规则的 ESLint 指令等价改写为 `oxlint-disable-next-line`；oxlint 验证通过，无其他注释删除。
3. 解析冒烟：实际列出 src / test / rspack / eslint 自身文件，零解析错误。
4. 实现 `comment-policy` 的允许区与 ports 必填模式；禁止模式实现但**不开启**。
5. 补齐 ports 模块契约与实施时全部顶层导出的缺失 JSDoc；不删既有注释。
6. 为本地 `.mjs` 规则补 `.d.mts`；完成 RuleTester、独立原始指令审计、实际 flat config 的 unused / file-level disable 集成测试、文案 / 锚点校验。基线中的结构用例全部保留并通过。
7. 全门禁通过后独立审查、可独立回滚。

### PR B：前置承接 + 扫描器 + 映射表审核稿（零删除）

1. 完成 T1 / T2 / T4，各自独立 commit；未完成项对应映射保持 `pending`。T3 已明确暂缓，其事务原注释登记 `keep`，不列为本 PR 交付或测试缺口。
2. 实现四类扫描输入、持久 ID、逐句切分、original/current 双文本哈希、跨行号变化的映射重关联与计数报告；歧义匹配必须失败并转人工，不得自动换 ID。
3. 新增 `docs/browser-quirks.md` 及必要的 docs 锚点；新增结构测试或其他行为测试时先落地反例与实现。
4. 产出 `docs/comment-rules-map.md`，覆盖 TS/TSX、CSS、HTML、rspack、test，包含门禁证据与人工语义复核字段；PR B 不执行任何来源注释删除，不仅限于字面 `delete` 项。
5. 新增 `work/check-comment-map.mjs` 与 `web/test/comment-map.test.ts`：TS 测试经子进程调用检查器并校验结构化结果；机械校验去向格式、引用存在、证据字段、状态合法，禁止缺证据或缺人工 approved 的承接标 `ready`，不声称机器能判定语义覆盖。
6. **映射表提交 owner 审核后才允许开 PR C**。

### PR C：分批删除 + 逐目录守门

1. 按 §4.4 分批，每批独立 commit；只处理 `ready` 项。
2. 若某批新增所需规则 / 测试 / 类型 / 文档，必须先完成并验收，再回到该批删除；否则保留。
3. 逐目录开启禁止模式；CSS / HTML 用最终复扫与映射校验守门。
4. README 增加“编码约定”索引，AGENTS §5 说明 `pnpm lint` 为 oxlint + ESLint 双命令；本方案状态改为“已实施”。
5. 收尾前逐项消化 `pending`：承接完成并验收后转 `ready`，或经人工复核改 `keep`；最终映射不得残留 `pending`，所有 `keep` 均保留原文并有理由。
6. 最终复扫、全门禁与三 PR 可回滚性核对。

轨道 A 的规则实现与轨道 B 的扫描 / 映射准备可按 §10 的决策并行起草，但**合入顺序固定 A → B → C**，映射审核与真机 P0 前置不因并行而绕过。

## 7. 验收清单

- [ ] 两个实施前置条件均有明确证据；审核前依赖、`web/` 零改动
- [ ] `pnpm lint` 中 oxlint 与 ESLint 均退出 0；解析冒烟报告实际文件清单与数量
- [ ] PR A 记录的基线结构用例全部保留并通过（当前为 7 项）；type-only import 未被豁免；未出现第二套分层 / 纯函数规则矩阵
- [ ] T1 的 CSV 转义断言全部经 `toAnkiCsv` 公共入口，`csvCell` 不再被测试或运行时外部导入；T2 依赖方向为 Provider → api，协议层未反向依赖 Provider
- [ ] T4 覆盖 `reportBoundaryError` 的 Error / 非 Error 及 message / stack / componentStack；既有 `recordError` / `recordRequest` 写入入口断言未削弱
- [ ] T3 未被内存端口或 mock 的失败注入冒充为真实 IndexedDB 回滚证据；其原注释保持 `keep`，未新增未批准的 IndexedDB 测试依赖
- [ ] `pnpm test` 输出含平铺的 `lint-*.test.ts` 与 `comment-map.test.ts`；通过数不低于 PR A 记录的目标基线 + 实际新增，跳过数不高于基线且新增用例无跳过
- [ ] `comment-policy` ≥4 valid / ≥4 invalid，覆盖 JSX、type/interface/const 导出与豁免；目标目录 dry-run 零误报
- [ ] 所有本地规则豁免均为带理由的单行形式并登记审核；无文件级 / 无规则名豁免；unused disable 会报错
- [ ] 映射表覆盖 TS/TSX、`.module.css`、`src/index.html`、`rspack.config.ts`、`test/`，每句有持久 ID、去向和状态；前序删除导致行号变化时 ID 不变，文本变化与歧义匹配会阻止自动复扫
- [ ] 所有被删句子删除前均为 `ready`；`rule:` / `test:` / `type:` / `doc:` 的具体目标已存在并通过相应门禁；收尾无 `pending`，`keep` 项原文和理由均在
- [ ] `test:` 用例名、`doc:` 锚点、规则文案中的路径 / 符号 / 锚点均经脚本核实
- [ ] CSS / HTML 未引入新 lint 生态；最终复扫无未登记注释
- [ ] 禁止模式仅覆盖批准的 src 目录与 rspack；`test/` 未开启
- [ ] `pnpm type`、`pnpm lint`、`pnpm test`、`pnpm build` 全绿；真机项不因沙箱结果而被标为通过

## 8. 风险与回退

- **Babel 解析失败**：停止 PR A；不删任何注释。可在独立修复解析配置后重试，不能退回手写 TS 状态机。
- **已有结构测试覆盖更广**：以结构测试为准，新增规则不得替代或收窄它；发现重叠即删重复实现，而非削弱测试。
- **删除导致信息丢失**：默认 `keep`、逐句映射、`pending` 禁止删、分批独立 commit；本批失败即回退。
- **禁止模式误报**：目录 dry-run 后才开启；误报先修规则或保留，不靠文件级豁免压绿。
- **映射表腐化**：持久 ID 与行号分离 + 原文哈希 / 附着节点重关联 + 用例 / 锚点校验 + 最终复扫；文本变化或歧义匹配转人工，新增未登记注释失败，收尾不允许 `pending`。
- **小重构改变行为**：T1 / T2 / T4 各自独立 commit 和门禁，可单独回退；T1 先改公共入口测试再私有化，T2 保持 Provider → api 单向依赖；可选 `withTx` 不进入本期。
- **事务证据失真**：T3 暂缓且原注释保留；内存 `CardPort` 失败只证明编排层传播错误，不证明真实 IndexedDB 部分写入已回滚。不得为通过验收新增 mock 断言或未经批准的依赖。
- **性能未知**：只跑一条本地语法规则，不承诺耗时数字；以 PR A 实测决定是否需要缩小 ESLint 文件集，不能牺牲覆盖范围。

## 9. 审查意见响应表

| 原审查项 | v2.2 / v2.3 响应 | 状态 |
|---|---|---|
| F1 双轨退出条件不可执行 | 取消 oxlint→ESLint 全量迁移；oxlint 原样保留，ESLint 只新增一条本地规则，无需规则基线 diff | 结构性消解 |
| F2 自定义规则误报面 / type-only / 白名单 | 删除 R3/R4/R8 及重复的分层、纯函数规则；现有结构测试继续检查 type-only。§3.2 写明唯一允许的本地规则单行豁免、禁止形式与审查责任 | 已回应 |
| F3 CSS / HTML / rspack 漏项 | §4.1–4.2 全覆盖；CSS/HTML 不引 lint；Babel 无 project service，rspack 必须过实际解析冒烟 | 已回应 |
| F4 清零不可度量 | 放弃清零目标；以逐句映射、状态机、引用校验和最终复扫度量，test 明确豁免禁止模式 | 已回应 |
| F5 删除与规则落地耦合 | §4.3 四条硬门禁：目标未验收不得删，删除不得早于承接；PR C 每批脚本先证 `ready` | 已回应 |
| F6 docs 锚点腐化 | 显式锚点 + 规则文案 / 映射表双重存在性测试 | 已回应 |
| S1 类型承接范围失控 | 前置承接仅 T1 / T2 / T4 三个窄项，其中类型 / API 承接只有 T1 / T2，T4 是行为测试；T2 由协议层向 Provider 提供可用模型 ID 集合的单一事实源；branded type、判别联合和 `withTx` 不做 | 已回应 |
| S2 真机 P0 时序 | §0.1 默认排在全应用真机 P0 后；并行须 owner 另批且不合 main | 已回应 |
| S3 PR 粒度 | §6 固定 A/B/C 三 PR，A/B 零删除，C 分批；每 PR 独立回滚 | 已回应 |
| S4 JSDoc 例外不完整 | ports 文件顶部三行模块契约 + 每个顶层导出至少一行；覆盖 type/interface/const 箭头函数，不依赖 require-jsdoc 插件 | 已回应 |
| 交接新增：结构测试重叠 | 撤销两条重复 ESLint 规则，结构测试唯一承接；不为编辑器反馈制造双维护 | 已回应 |
| 交接后代码复核：T1 / T2 实现路径 | T1 先把直测改到 `toAnkiCsv` 再私有化；T2 由 api 定义模型 ID、Provider 复用，避免测试断链和 api → Provider 反向依赖 | 已修正 |
| 交接后代码复核：T3 / T4 证据边界 | T3 因缺真实 IndexedDB 故障夹具而暂缓，原注释保留且不装新依赖；T4 承认现有两项入口覆盖，只补 `reportBoundaryError` | 已修正 |
| v2.2 送审前一致性复核 | v2.3 拆开 `keep` 与可删除项的状态路径；T4 改归 `test:`；测试与结构用例按 PR A 目标基线验收；F5 摘要补全 `doc:`；T2 明确可用集合单一事实源与默认值职责 | 已修正 |

## 10. 仍需 owner 拍板的三个决策点

1. **“为什么”类注释**：推荐原地保留并加 `why:` 前缀，保留共位性；备选是迁 docs 后删除。
2. **轨道顺序**：推荐 A/B 可并行起草、按 A → B → C 串行合入；备选是完全串行。无论哪种，`rule:` 句子在规则验收前不得删。
3. **禁止模式范围**：推荐 `src/**` + `rspack.config.ts`，明确不含 `test/`；备选是连 test 也开启，但不建议，因为“此用例守哪条约束”的注释仍有价值。

上述三项在 owner 明示拍板前只是推荐，不视为已批准；其余方案内容也不构成实施授权。

## 11. 尚未实测、不得提前宣称的事项

- ESLint + Babel 在本项目的实际耗时与解析完整性；依赖尚未安装。
- 当前 20 个 ports 顶层导出的 JSDoc 缺口数量；PR A 按实施时实际导出清单实测并补齐。
- 本机 Windows 的 `node_modules/.bin` 垫片及默认 tsx loader 是 Linux 路径；完整门禁在 WSL Ubuntu 24.04 执行，Windows 需使用已记录的等价环境，不能把 shell 差异写成产品失败。
- 映射表总句数与六类分布只有扫描器完成后才能得出；此前 742 个 JSDoc 块只是正则上界，不当作逐句总量。
- T3 的真实 IndexedDB 中途故障与完整回滚仍未验证；本期只保留原注释，不把内存端口失败或现有真机局部证据写成该不变量已闭环。
- 真机 P0 尚未完成；本方案全部沙箱门禁即使未来通过，也不替代真机验证。
