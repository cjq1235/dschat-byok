# 《耦合重构与压缩方案》审核记录

日期：2026-01-02。审核对象：`docs/2026-01-02-coupling-refactor-plan.md`（v1 → v2）。

## 结论

v1 **有条件通过**；应 Owner「是否不够彻底」之问做了全量静态测量，结论为 **v1 是最小安全步、覆盖不全**，已将方案升级为 v2（极致彻底版），v1 审核发现的遗漏全部并入 v2 施工项。方案仍待 Owner 拍板后施工。

## v1 审核：证据核验（全部属实）

- R1–R4 四条 learning→chat 反向边：grep 实测与方案一致；`chat/db.ts` 消费方恰好 2 处、`zipWriter/Reader` 3 处、`svgPrompt` 3 处 src + 2 处 test、`loadStoredFile` 为 `sessionPort.loadFile` 纯转发（store.ts:349）。
- 文件行数 1620/1239/1133/986/452、composer 59/161/122 全部精确。
- `ChatDB` 仅 `db.ts` 内部引用，改名安全；路径重写论断（`./types.js`→`../chat/types.js` 等）实测正确。
- 基线实测：`pnpm test` 547 pass / 0 fail，`pnpm type`/`pnpm lint` 退出码 0。

## v1 审核发现的 5 处遗漏（已并入 v2）

1. `structure.test.ts` 的 `PURE_MODULES` 含 `services/chat/svgPrompt.ts` 硬编码，R3 后不改名则门禁直接变红；拆分四文件需加入清单保持纯度粒度。
2. `test/learningSvgReviewPipeline.test.ts`、`test/svgLoopPure.test.ts` 两处测试 import 漏列。
3. `work/verify-cleanup-anchors.mjs:255` 锚点引用旧 svgPrompt 路径，需同步。
4. 工作区脏树，Phase 0 前须先提交固化、子项独立 commit。
5. `collectStreamText` 仅存在于 2/3 composer（CardAi 为内联），表述已修正。

## v2 新增测量结论（v1 未覆盖）

- **N1** `learning/services/workspaceQa.ts` → `services/providers` + `services/settings`：规则层裸调 Provider 与设置存储，现有门禁抓不到。
- **N2** `learning/services/policySettings.ts` → `services/storage/localKv`：规则层直连适配器；chat 侧 `drafts`/`settings` 同类（决策点 D2）。
- **N3** `CardsPanel.tsx` → `learning/storage/imageEntries`：UI 生命周期协调器错位在适配层。
- **N4** 门禁正则空洞：「学习规则层」forbidden 正则不覆盖 `services/providers|settings|storage`；展示层→`learning/storage`（组合根除外）无断言。
- 枢纽实测：`services/chat/store` 被 15 个组件直接 import（全库最大扇入）；`cardService.ts` 841 行单工厂；`root.ts`/`serviceRoot.ts` 双组合根重复。

## 决策点拍板结果（2026-01-02 Owner 拍板，作为开工前提固化进方案 §4）

- **D1**：zip 两文件落 `utils/`（shared 层，入 PURE_MODULES），避免 `learning/services/apkg`→adapter 倒挂边。
- **D2**：chat 侧 `drafts.ts`/`settings.ts` 直连 localKv 祝福为「已知白名单」，不端口化。
- **D3**：`KvPort` 等 type-only 边豁免，门禁 `edgesOf` 记录 `import type` 标志后放行；ports.ts 不迁位。
- **D4**：store 不建 selector 访问层，Phase 1 只拆实现，扇入变化如实记录。

方案 §0 前置条件（先提交固化脏树、子项独立 commit）与上述拍板一并构成开工前提。

## 第二轮审核：可执行性压测（2026-01-02，「中等工程师可闭环」标准）

对 11 个 Phase 0 子项逐项做实测压测，发现 6 处歧义并已修进方案正文：

1. **拆分项「无互 import」字面不成立**：实测存在跨组类型引用（candidates→revision 类型、prompt→candidates 类型、confirm→revision 类型）与一处函数级依赖（confirm→`isManualTouchedCard`）。修法：新增 `sessionCardingTypes.ts` 收全部跨组类型；`isManualTouchedCard` 并入 confirm 组使函数级跨组 import 归零；barrel 保留 transcript/recall 两条既有 re-export。
2. **N2 机制写死**：policySettings 全函数已是 `kv: KvPort = localKv` 默认参数，唯一违规边是默认值 import；施工 = 删默认值 + `serviceRoot.getPolicyKv()`，调用方面已盘点（cardsStore 7 处 / CardsPanel 1 / SvgLoopPolicySetting 2 / svgJobStore 1），测试零改动（全部显式传 kv，已逐文件核实）。
3. **N1 接线写死**：deps 参数 + `providerWorkspaceQa.ts` + serviceRoot 绑定导出，cardsStore 仅改 import 来源；`listWorkspaceQas` 不动；workspaceQa 无直接单测。
4. **N3 补连带件**：`blobPredicate` 被 serviceRoot 引用，须随 imageEntries 一并迁出（blobPredicate → `utils/`），并补 `test/learningCardImages.test.ts` 两处 import（初稿漏列）。
5. **工具链同步具体化**：draft-rules.mjs 的 db 映射改 `services/storage/appDb.js`、豁免扩 `(serviceRoot|root).js`，fixtures 同步。
6. 交叉引用笔误（§5 D4 → §4 D4）与 §6 边计数口径已修正。

**判定：修订后方案达到「无歧义、可闭环」标准，可开工。**
