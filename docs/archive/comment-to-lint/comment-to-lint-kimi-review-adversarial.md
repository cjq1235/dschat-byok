# 对抗审查：Kimi 外部审核《comment-to-lint-migration-plan-v2》（2026-12-29）

> 审查对象：`docs/review/comment-to-lint-plan-kimi-review.md`（Kimi 对 v2 方案的外部审核，含 C 节三个替代方案）。
> 审查方式：逐条对照 v2 方案原文、`web/package.json`、`web/test/structure.test.ts`、`docs/handoff.md`、`docs/decisions.md`；工具链断言用 `work/comment-scan-probe/` 隔离探针实跑（只读 `web/`，零改动）。
> 本文件是方案审核意见，不构成实施授权；v2 §0.1 前置条件（真机 P0 收口）优先级不变。

## 0. 结论

1. **Kimi 审核的事实层可靠**：抽查 24 项可核对断言，19 项属实、2 项表述不精确、3 项未能复核、0 项虚构。其 C 节「先裁剪再修订」的方向判断成立，建议 owner 采纳。
2. **但有一处高危遗漏**：Kimi 全文没有质疑 v2 的地基——工具链能否跑通。探针实测：按 v2 §3.1 字面配置（`@babel/eslint-parser` + `@babel/preset-typescript`），**`.ts` 与 `.tsx` 全部解析失败**；唯一跑通 3/3 的配置恰是 §3.1 第 93 行明文排除的 `@babel/parser` 直连。Kimi 的「替代 1」与「价值最高的 20%」（ports JSDoc 机械守门）都建立在这条未验证的地基上。
3. **替代 1 有回退风险**：「文件级映射 + 一个删除 PR」把粒度退回到 v1 被否决的水平，丢失「未标注去向不许删」的句子级保护与分批回滚。
4. 建议决策顺序：**先裁定裁剪 → 再过工具链闸门（30 分钟 spike，真实 `.tsx` 跑通才算）→ 最后叠加 v2-review 四条修订**。工具链跑不通时走本文 K1 的「替代 1.5」。
5. **关于「这次大改的意义 / 是否让后续加模块更容易」的独立评估**见 `docs/review/comment-to-lint-value-assessment.md`（2026-12-29 固化）：意义是让已有知识不腐烂，不是让加模块更快；架构护栏仍是 `structure.test.ts`，迁移对加模块零新增。
6. **关于「能否交给能力一般的工程师实施」的交接就绪度评估**见 `docs/review/comment-to-lint-handoff-readiness.md`（2026-12-29 固化）：结论是不够——v2.4 是审核级设计稿而非执行级运行手册，14 个新增产物 0 个有字面内容，17 处需实施者自行拍板，第 220 行的批次顺序照字面执行会迫使提前删除 `pending` 注释；裁剪是主要杠杆。

## 1. 事实核对表

| Kimi 断言 | 核对结果 | 依据 |
| --- | --- | --- |
| 方案 336 行 | 属实 | `2026-12-29-comment-to-lint-migration-plan-v2.md` 336 行 |
| `web/src` 171 个 ts/tsx | 属实 | 实数 171（`web/test` 42） |
| `structure.test.ts` 7 个用例、覆盖 type-only import | 属实（措辞见 K5） | 7 个 `test()`；第 52 行正则 `(?:type\s)?` 同时匹配 `import type` |
| 742 个 JSDoc 块只是正则上界 | 属实 | v2 第 334 行 |
| 逐句切分把换行当分隔符 | 属实 | v2 第 172 行「中文句号、英文句号、分号、换行」 |
| §3.1 要求「发布已满 7 天」 | 属实 | v2 第 92 行 |
| PR A 先改写两处 oxlint 指令 | 属实 | v2 第 36、123、246 行 |
| PR C 第 4 步才更新 README/AGENTS 并改「已实施」 | 属实 | v2 第 267 行 |
| 新增 `eslint-rules/`、`eslint.config.mjs`、`docs/comment-rules-map.md`、`docs/browser-quirks.md` | 属实 | v2 第 91、94、190、254、257 行 |
| 「PR A 第 1 步把 `pnpm lint` 改为双命令」 | **不精确**：出处在 §3.1 第 90 行，PR A 步骤本身未写；实质（A→C 存在文档漂移窗口）成立 | v2 第 90、245–247 行 |
| B6-1「初始映射基线方案未写明」 | **半对**：第 123 行已写改写「不计入注释删除量」，但确实未写映射基线时点 | v2 第 123 行 |
| handoff §8 文档口径 / §5 双维护者 | 属实 | `handoff.md` 第 59、113 行标题 |
| 唯一真机 LIO-AN00 / Android 10 / API 29；`D:\gaoji\adb.exe`；`/mnt/d/deepchat`、`/opt/android-sdk` | 属实 | `handoff.md` 第 65、89 行 |
| v11→v12 未验收；安装前 ZIP 备份未证实 | 属实 | `handoff.md` 第 154 行 |
| `C:Userscjq`（74M）与 `Microsoft/` 残留；同名分支分叉致提交「缺失」 | 属实 | `handoff.md` 第 20、143、165 行 |
| ADR-010 `commitLearningBatch` / ADR-011 `commitStaging` | 属实 | `decisions.md` 第 219–244 行 |
| v1 审查日期 2026-12-27、F1–F6 + S1–S4 结构 | 属实 | `comment-to-lint-plan-review.md` 首段 |
| 六类中 `rule:` 本期只能指向 `local/comment-policy` | 属实 | v2 §4.3 表第 1 行 |
| 注释行约 1,559 行 | 未复核 | 探针无落盘产物，无法对照 |
| 归档导入为覆盖式（architecture §4） | 未复核 | 本轮未读该节 |
| PR C 约 8 个目录批次 | 未复核 | 本轮未数 §4.4 |

## 2. Kimi 审核的实质缺陷

### K1（高）：未验证工具链可行性，推荐方案继承该风险

v2 因 `typescript@7.0.2` 无 JS API 而放弃 typescript-eslint（v2 第 54 行），改押 `@babel/core` + `@babel/eslint-parser` + `@babel/preset-typescript`。这是整份方案最大的单点赌注，也是 v1 被否决的同一类原因。Kimi 审核了 336 行设计，对这个赌注一字未提。

探针实测（`work/comment-scan-probe/`，`eslint 9.39.5`、`@babel/core 8.1.9`、`@babel/eslint-parser 8.1.8`、`@babel/preset-typescript 8.1.8`；样本 `src/app/theme.ts`、`src/app/App.tsx`、`rspack.config.ts`）：

| 传入方式 | 结果 | 脚本 |
| --- | --- | --- |
| A–D：`babelrc:false, configFile:false` + `presets`（字符串 / 加 cwd / 函数对象 / 带选项元组） | **0/12 通过**。报 `Unexpected token` 与 `requires enabling parser plugin "jsx","typescript"` | `_diag.mjs` |
| 机制 | eslint-parser 在 `babelrc:false && configFile:false` 时走快路径，直接调 `@babel/parser`，**`presets` 被整体忽略**，只认 `parserOpts` | `node_modules/@babel/eslint-parser/lib/index.js` 第 328–342 行 |
| E–F：真实 `babel.config.json` + `allExtensions/isTSX` | 0/6。`@babel/preset-typescript: The .allExtensions and .isTSX options have been removed.`（Babel 8 已移除这两个选项） | `_diag3.mjs` |
| I–J：`babel.config.json` 只含 preset（J 另加 `parserOpts.plugins:["jsx"]`） | `.ts` 2/2 通过，**`.tsx` 0/2**：`Type parameter list cannot be empty (79:4)` | `_diag4.mjs` |
| G：快路径 + `parserOpts.plugins:["typescript","jsx"]`，不用 preset | **3/3 通过** | `_diag3.mjs` |

结论与影响：

- v2 §3.1 第 93 行规定「与 ESLint 共用 Babel 配置和 preset，不直接依赖传递安装的 `@babel/parser`」。按字面执行，**TSX 目前没有已验证可用的配置**；唯一跑通的是该行明文排除的方式。v2 对 `babelrc` / `configFile` / 配置文件形态 / `parserOpts` 均 0 处提及，实施者会在 PR A 第 3 步「解析冒烟」才撞上，且撞上的形态容易被误判为「规则配置写错」。
- 此前探针的 `parse-smoke.mjs`、`scan-comments.mjs` 走 `@babel/parser` 直连，「0 解析错误」不能作为 ESLint 链路可行的证据。`eslint-smoke.mjs` 与 `ruletester-smoke.test.mjs` 用的是上表失败变体 A 的配置：若曾以它们的通过作为证据，那是**假绿**（RuleTester 的短代码片段不含 TS 语法时照样通过）。
- Kimi 的「替代 1」保留 ESLint + `comment-policy`，C1 把「ports 契约 JSDoc 机械守门」列为价值最高的 20%——两者都以这条链路能解析真实 TS/TSX 为前提。Kimi 的「替代 2」（不做 ESLint）是唯一免疫的，但 Kimi 把它排在最后。

修订要求：

1. 在 §0.1 之外增加第三个前置条件：**PR A 开工前，用锁定版本对真实 `.ts` + `.tsx` 跑通一条写进方案的 ESLint 配置**（明确 `babelrc` / `configFile` 取值与 TSX 处理），产出冒烟报告。跑不通则 ESLint 路线整体降级。
2. 补充「替代 1.5」：**`@babel/parser` 直连（1 个 devDependency）+ `node:test`** 实现 ports JSDoc 必填检查与指令审计，不引入 ESLint、不用 preset。它保住 Kimi 认定的最高价值 20%，又绕开 K1 的全部问题；探针变体 G 证明该解析方式对 `.ts`/`.tsx` 可用。

### K2（中）：替代 1 回退到 v1 被否决的粒度

「映射降为文件级（文件 → 处置 → 证据）」+「一个删除 PR」有两处代价未披露：

- 同一文件里复述句与承载外部事实的句子混排，文件级处置无法区分，删除时仍要逐句人工判断，只是**不再留记录**——这正是 v1 §3 的粒度，v1 审查 F2/F4 否决的就是它。
- 取消逐目录分批后，单个大 PR 难以审查与回滚，与 v1/v2 两份审查都坚持的「分批 + 每批门禁」相悖。

可行的中间态：**保留句子级或注释块级登记与分批，砍掉持久 ID、双哈希、复扫重关联引擎**（一次性迁移用行号 + 原文片段定位足够）。Kimi 把「砍机制」和「砍粒度」捆绑出售，前者该砍，后者不该。

### K3（中）：B1 定级过高；B4 与 B5 重复计分

- B1 标为「漏洞，高」。实际后果是：没有任何句子能走 `rule:`，于是它们停在 `pending`，按 v2 的安全默认**原样保留**，零删除风险。`ready` 还要求 dry-run 零误报 + 人工 approved 双门禁，Kimi 担心的「硬走」被现有门禁挡住。正确定级：**低（冗余类，建议本期删除以减状态面）**，不是高危漏洞。
- B4「`keep` 强制 `why:` 前缀」是 B5「禁止模式」的派生物：没有禁止模式，`why:` 就没有存在理由。Kimi 在结论第 3 条把 B4 列为独立「必修项」，属同一问题计两次。

### K4（低）：E 节「项目 Top 5 风险」超出审查范围且无评分依据

R1–R5 的每条事实都能在 `handoff.md` 找到出处（见第 1 节），没有新信息；「Top 5」排序未给出评分方法。放在方案审核里会稀释 owner 对方案本身的注意力。其中 R5（维护预算被稀释）是有效的元判断，建议只保留这一条。

### K5（低）：证据措辞与硬约束 §4.5 不符

Kimi 的输入是源码包 PDF，**无法执行任何代码**。因此「实测 `structure.test.ts` 确有 7 个用例」「抽查 171 个文件、约 1,559 行注释」只能是静态阅读或正则计数。数字本身可信（171 与实数一致），但「实测」一词在本工程有确定含义（本地单测实跑），应改标为「静态阅读」。

## 3. Kimi 审核中建议直接采纳的部分

- **B3**：换行作分隔符使 JSDoc 每行成「一句」，映射条目从百级膨胀到千级——属实，是 v2 真实缺陷，v2-review 未发现。
- **B5**：`src/**` 禁止模式把一次性资产保全升级为永久表达管制，误报结构性存在。方向正确。
- **A1 / A2**：文档漂移窗口期、目录地图（AGENTS §2）应在 PR A 同步更新。成立。
- **B7**：「发布已满 7 天」无自动校验，改为「锁定精确版本并记录解析日期」。成立。
- **D2 对 v2-review 的评价**：「修了正确性，未挑战必要性」。成立，本文第 2 节是对两份审查共同盲区（工具链）的补充。

## 4. 给 owner 的决策顺序

1. **裁剪裁定**（采纳 Kimi C 节方向，按 K2/K3 修正）：不做禁止模式；`rule:` 类删除；`keep` 不强制 `why:`；映射粒度保持注释块级、去掉持久 ID / 双哈希 / 重关联引擎；保留逐目录分批。
2. **工具链闸门**（本文新增）：按 K1 修订要求 1 做 30 分钟 spike。跑通 → 可保留 ESLint + `comment-policy`；跑不通或配置超过 1 个文件 → 走替代 1.5。
3. **叠加 v2-review 四条修订**（顺序冲突、PR C 第 4 步、RuleTester 分层、node:test 适配）。
4. 以上全部在真机 P0 收口之后进行（v2 §0.1 不变）。

## 5. 证据索引

- 探针目录：`work/comment-scan-probe/`（`package.json` 锁定版本见上表；只读 `web/`）。复现：在该目录执行 `node _diag.mjs`、`node _diag3.mjs`、`node _diag4.mjs`。临时 `babel.config.json` 已由脚本自删。
- 机制出处：`node_modules/@babel/eslint-parser/lib/index.js` 第 328–342 行（快路径）与第 347 行（`WorkerClient`，配置文件路径）。
- 未复核项（第 1 节）与 Babel 小版本偏斜（core 8.1.9 对 parser/preset 8.1.8）均已如实标注；后者未经同版本复测。
