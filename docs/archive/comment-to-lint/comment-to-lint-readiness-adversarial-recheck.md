# 复核的复核：就绪度对抗审查的 owner 侧注记与 readiness 修订（2026-12-29）

> 审查对象：`comment-to-lint-handoff-readiness-adversarial.md`（同事原文 + owner 侧复核注记 4 条）、`comment-to-lint-handoff-readiness.md` 修订后版本（§0 / §8 / §9）、owner 转来的「当前全景」表述。
> 审查方式：逐条对照 `comment-to-lint-plan-kimi-review.md`（Kimi 原审核）、`comment-to-lint-kimi-review-adversarial.md`（Kimi 对抗审查）、`comment-to-lint-plan-v2-review.md`、`comment-to-lint-value-assessment.md`、v2.4 原文（grep）、`work/comment-scan-probe/eslint-smoke.mjs` 源码；eslint-smoke 本地实跑一次（只读 `web/`）。
> 本文件是审核意见，不构成实施授权；v2 §0.1 真机 P0 前置不变。

## 0. 结论

1. 同事原文的 3 处返工要求（0/12 落到可见证据、T2 自相矛盾、补 A1）成立或部分成立，readiness 修订方向正确。
2. **owner 侧注记第 3 条把文件名改错了**：A1 / B1 / B2 / B6-1 的标签与严重度逐字出自 `comment-to-lint-plan-kimi-review.md`（Kimi 原审核），不是注记写的 `comment-to-lint-kimi-review-adversarial.md`（后者只有 K1–K5）。
3. **「所有独立来源收敛到同一结论、裁剪是唯一合理路径」是过度归纳**：来源在「裁剪方向」上多数同向，在「砍到哪一档」上没有收敛；3 份明确保留 ESLint 条件路线。
4. 「readiness §6 给了 α/β/γ 三档」出处标错：三档表在 `comment-to-lint-colleague-opinion-adversarial.md` §4 D1；readiness §6 是六条路径，无分档。
5. readiness 修订后留 1 处自身冲突（§6「3 个代码改动」对 §0 只剩 T1 / T4）、1 处范围过度（§9「A1/A2 仍需处理」只对 γ 成立）。
6. 两位同事两次引用仓库里不存在的「F 节」——两套文档环境已分叉，需要一份清单钉住哪套是正本。
7. `eslint-smoke.mjs` 实跑：214 个文件 **201 个解析 fatal**，`errors:0` 是解析失败导致规则没跑的假绿；同事「266 文件 0 解析错误」在仓库脚本上不成立，0/12 坐实，这条不必留到 spike。

## 1. 对 owner 侧复核注记的核对表

| 注记主张 | 核对结果 | 依据 |
| --- | --- | --- |
| 「误报：kimi-review-adversarial.md 存在，K1 含 0/12 探针矩阵」 | **成立**。矩阵在 52–56 行（A–D 0/12、E–F 0/6、I–J `.tsx` 0/2、G 3/3）。同事「整个工作区不存在」是其环境问题 | kimi-review-adversarial.md L52–56 |
| 「0/12 适用范围应注明是方案 §3.1 字面配置」；readiness §8 补注「字面配置（`babelrc:false`+`configFile:false`+presets）」 | **方向对，措辞不准**。v2 全文对 `babelrc` / `configFile` / `parserOpts` / `babelOptions` 零处提及（grep 0 匹配）；「`babelrc:false`+`configFile:false`+presets」是对抗审查者对「字面」的一种重构，不是方案原文。准确表述：A–D 一族 0/12；所有走 preset 的已测变体（A–F、I–J）对 `.tsx` 全败；唯一 3/3 的 G 被 §3.1 第 93 行排除。同事「真实缺口是接线形态没写」这一点完全成立 | v2 grep；kimi-review-adversarial.md L52–56 |
| 「T2 自相矛盾成立，已修」 | **成立**。§0 已剔除 T2 并降级 | readiness §0 |
| 「文件名引错，实际文件名是 `comment-to-lint-kimi-review-adversarial.md`；A1 / B1 / B2 / B6-1 确为 Kimi 审核原文中的发现」 | **文件名改错**。四个标签及其严重度（A1 中、B1 高、B2 中、B6-1 注意点、A2 低～中、A3 低）逐字出自 `comment-to-lint-plan-kimi-review.md`；注记后半句自己也写「Kimi 审核原文」，前后矛盾。另：同事的「F 节实测 1,719 句」在 Kimi 原审核里不存在（只有 A–E 节；B3 写的是「注释行约 1,559 行」） | plan-kimi-review.md A1 / A2 / A3 / B1 / B2 / B6 |
| 「eslint-smoke.mjs 实跑成功 266 文件」→ 存疑待查，留 spike 复核 | **源码已核**：配置即变体 A（`requireConfigFile:false` + `babelOptions:{babelrc:false, configFile:false, presets:['@babel/preset-typescript']}`，L14–17）。按 K1 机制（快路径忽略 presets）应全数 fatal。脚本文件集是 `src` + `test` + `rspack.config.ts`，与 `comments.json` 同为 214 个文件，「266」对不上任何已知口径。**实跑：214 文件 201 fatal，见 §5** | eslint-smoke.mjs L12、L14–17 |

## 2. 对「当前全景」的核对

| 消息主张 | 核对结果 |
| --- | --- |
| 「四方审查」 | 实为 8 份：v1 审查、v2-review、Kimi 原审核、Kimi 对抗审查、价值评估、readiness、readiness 对抗审查、同事意见对抗审查（上轮） |
| 「所有独立来源收敛到同一结论：v2.4 不值得修到可交接」 | **过度归纳**，见下表 |
| 「裁剪（文件级/块级映射、砍状态机、砍禁止模式、保留 ports JSDoc 守门）是唯一合理路径」 | 「文件级/块级」并列表述掩盖了真实分歧：Kimi 原审核替代 1 与 v2-review 附记 2 要文件级；Kimi 对抗审查 K2 明确反对文件级、要块级或句级；上轮同事要文件级清单；β 不建表。「唯一」与 3 份保留 ESLint 条件路线的文档相抵触 |
| 「真机 P0 优先于一切」 | **成立**，8 份一致 |
| 「readiness §6 给了 α/β/γ 三档」 | 出处标错，见 §0 第 4 条 |

各来源对 v2.4 的实际结论：

| 来源 | 对 v2.4 | 对 ESLint 路线 | 映射粒度 |
| --- | --- | --- | --- |
| v2-review | 「修订后重审，整体路线无需推翻」；附记 2 建议裁剪令 | 保留 | 文件级（附记 2） |
| Kimi 原审核 | 先裁剪再修订（替代 1 推荐，替代 2 排最后） | 替代 1 保留 / 替代 2 不做 | 文件级 |
| Kimi 对抗审查 | §4 裁剪 + spike 闸门；K2 反对砍粒度 | 「跑通 → 可保留」，条件保留 | 块级或句级 |
| 价值评估 | 按「主要改动来自谁」分两支 | 多 AI 代理 → 裁剪版；owner 自改 → 只做 ports + T2 | 未定 |
| readiness | 不够；§6 六条路径，裁剪为第 1 条（owner 决策） | 第 2 条 spike 通过则保留 | 块级（§6 第 4 条建议） |
| readiness 对抗审查（本轮） | 「结论对、证据链有两处要修」 | 未表态 | 未表态 |
| 同事意见对抗审查（上轮） | α / β / γ 三选一，推荐 β | β 不引 ESLint | β 不建表 |

读法：方向（裁剪）多数同向；档位（α / β / γ）零收敛；ESLint 路线 3 份条件保留。owner 的 D1 拍板项没有被这轮消解。

## 3. readiness 修订后的残留问题

1. **§6 末句与 §0 冲突**：「可直接交接的部分从 3 个代码改动扩大到全部」——§0 已改为只有 T1 / T4 两个。违反 readiness 自己 §1 第 3 条「任意两节不冲突」和 §7 清单第 4 项。
2. **§9 范围过度**：「裁剪路径下 A1/A2 仍需处理（lint 命令变更必须同步文档）」只对 γ（引 ESLint）成立；α / β 不改 lint 命令，A1 整条消失。β 唯一的文档漂移是 AGENTS.md §1「Web 单测当前 258 项」变 259。
3. **§0 headline 仍无限定**：「0/12 通过」在 §0 没带适用范围；§8 的限定措辞本身有问题（§1 第 2 行）。
4. **跨文档陈旧**：kimi-review-adversarial §0 第 6 条「17 处需实施者自行拍板」、colleague-opinion-adversarial §3 第 4 条「T1 / T2 / T4 readiness 已判定可直接交接」，均随本轮修订过期。后者已同步修正。

## 4. 两套文档环境已分叉

- 上轮同事：「adversarial review F 节」含 1,719 / 85% / 249——仓库无任何文档有 F 节。
- 本轮同事：「adversarial-review-comment-to-lint-v2.md」含 A1–A3 / B1 / B2 / B6-1 / F 节 1,719 句——仓库无此文件名；A / B 标签与 Kimi 原审核吻合，但 Kimi 原审核无 F 节。
- 推断：同事侧有一份仓库里没有的「对抗审查」（含 F 节探针数据），且可能与 Kimi 原审核合订或改名。两边各缺对方有的文件，不是单向的「沙箱看不到仓库」。
- 后果：本轮注记的「误报」定性只对一半——0/12 的来源文件确实在仓库；同事引用的另一份（带 F 节的）仓库确实没有。
- 建议：在 `docs/handoff.md` 或 `docs/review/` 放一份「审查链清单」（文件名 + 行数或哈希）；下一轮给同事的材料以清单为准；凡引用不在清单内的文件名或节号，先核对再采信。

## 5. eslint-smoke.mjs 实跑

命令：在 `work/comment-scan-probe/` 执行 `node eslint-smoke.mjs`（node v24.19.0、eslint 9.39.5、@babel/eslint-parser 8.1.8、@babel/core 8.1.9、@babel/preset-typescript 8.1.8；只读 `web/`）。

| 轮次 | files | fatal | errors | warnings |
| --- | --- | --- | --- | --- |
| parse-only | 214 | **201** | 0 | 0 |
| layering-import (strict) | 214 | **201** | 0 | 0 |
| layering-import (allowTypeImports) | 214 | **201** | 0 | 0 |
| domain-purity | 214 | **201** | 0 | 0 |
| comment-policy report | 214 | **201** | 3 | 0 |

首 5 条 fatal：`rspack.config.ts 5:22`、`src/app/App.tsx 79:4`（requires enabling parser plugin "jsx","flow","typescript"）、`src/app/theme.ts 2:27`、`src/app/viewport.ts 6:27`、`src/components/base/anchored.ts 7:7`。

读法：

- **K1 的 0/12 坐实**。变体 A 配置在真实代码上 214 个文件 201 个解析失败，与 `_diag.mjs` 的机制结论一致（快路径忽略 presets）。
- **「0 解析错误」是假绿**。`errors:0` 是规则违规计数，解析 fatal 的文件规则根本没跑；只有 13 个不含 TS 特有语法的文件解析成功，`comment-policy report` 的 3 条 errors 全来自这 13 个（`src/components/sider` 1、`test` 2）。
- **「266 文件」对不上**。脚本文件集 214 个；同事侧若真跑出 266，用的是另一份脚本或另一份源码快照，不在仓库里——正是 §4 的分叉。
- 本条关闭：0/12 是本地实跑级证据，不需要「留作 spike 复核」；spike 要回答的只剩「G 变体（`parserOpts.plugins` 直连）写进方案时的精确版本与配置全文」。

## 6. 证据边界

- 静态阅读 + grep + 一次 eslint-smoke 实跑；未改 `web/`，未重跑 `_diag*.mjs`。
- §4 的「合订或改名」是推断，依据是标签吻合与 F 节不存在两点，未见同事侧文件本体。
- 本轮同事原文「85% 噪声」再次当作实测引用，与上轮同一问题（正则默认标签），owner 侧注记未处理；本文不重复展开，见 `comment-to-lint-colleague-opinion-adversarial.md` §1 第 1 行。
