# 评审：学习域成卡与导出增强 Spec（2026-12-29）

> 评审对象：`docs/2026-12-29-cards-export-svg-spec.md`（v1，commit `bd491e1`）。
> 评审方式：对照 `web/src/` 现状代码逐条核对 spec 的既有断言，按「正确性 / 完整性 / 一致性 / 风险覆盖」四轴打分。
> 结论：**有条件批准**——方案方向与分层纪律成立，无架构级错误；发现 1 个会导致功能静默失效的正确性缺口（F-1）与 6 个需补规格的完整性/一致性问题。全部已并入 spec v2，v2 复审无遗留阻塞项，R1 可开工。

## 1. 逐项核对结论（spec 断言 vs 代码事实）

| spec 断言 | 核对结果 |
|---|---|
| `createManualCards` 批量管线可复用（§3.2） | ✅ 属实，`cardService.ts:179`，逐条独立校验、单条失败不中断 |
| `parseCardAiOutput` 闭合 JSON 契约可复用（§3.2） | ✅ 属实，`cardAiComposer.ts` |
| `EligibilityInput`/`empty_text` 门槛位置（§3.3） | ✅ 属实，`cardEligibility.ts:70` |
| `RoundBlock.svg` 字段已存在（§3.4） | ⚠️ spec 自己标注"待核实"，评审同意保留为 R2 开工第一核查项 |
| `svgSanitize` / `SafeSvg` 管线现成（§3.4） | ✅ 属实，`learning/services/svgSanitize.ts`、`components/learning/SafeSvg.tsx` |
| `streamActiveMessage` Provider 门面（§3.4） | ✅ 属实，`services/providers/index.ts` |
| `zipWriter.ts` 可复用（§3.1） | ✅ 属实，历史 ZIP 导出同款 |
| `visualRegistry` 13 类不动（§3.4） | ✅ 属实，`learning/services/visualRegistry.ts` |
| IndexedDB 加可选字段不动 DB 版本（§4） | ✅ 成立，对象存储无 schema 版本约束；归档 ZIP v4 字段属"读取器忽略未知字段"先例，建议 R2 探针实测往返 |
| ADR/TD 引用（§2） | ✅ 与 `docs/decisions.md` 口径一致，未发现误引 |

## 2. 发现的问题（按严重度）

### F-1【阻塞级·正确性】F2 批量成卡幂等键必然碰撞

`cardService.ts:255` 的 `sourceHash = hashContent([question.content, extracted.backText, reply.id])`，`buildIdempotencyKey`（`cardIdempotency.ts:42-48`）再拼 `sessionId/questionMessageId/replyMessageId`。同一回复的 N 个候选知识点这四元组**完全相同** → 同一幂等键 → `createManualCards` 除第一张外全部返回 `reused`，F2 批量写卡静默只成一张卡。

v1 spec 完全未覆盖此点。**已修复（v2 §3.2）**：`ChatRoundInput` 增加可选 `idempotencyDiscriminator` 混入 `sourceHash`，不传时零影响。

### F-2【一致性】媒体门槛字段命名自相矛盾

§3.3 用 `hasImageContent`，§3.4 用 `hasVisualContent`，语义重叠。**已修复（v2）**：统一为 `hasImageContent`/`hasSvgContent` 两个独立布尔。

### F-3【完整性】图片计数传参路径多余

v1 写"learningHook 把回合图片块计数传入"，但 `cardService.eligibility()` 本就持有 `input.reply.blocks`，`isTemplate`/`hasToolOnly` 均在此推导。经 learningHook 传参是多余的端口改动。**已修复（v2 §3.3）**：改为 service 内推导，`ChatRoundInput`/`learningHook` 零改动。

### F-4【完整性】svgJob 生命周期缺会话切换语义

v1 定义了 abort/并行/删除，但未定义：生成中切换会话、切换分支、页面重进时任务与 `svgIllustration` 状态如何表现。按现写法，实现者各自发挥必然分歧。**已修复（v2 §3.4）**：任务绑定 `(sessionId, messageId)`，切换不中断、重进按 status 恢复展示。

### F-5【完整性】apkg media 窗口期行为未定义

R1 落地 `images[]`、R3 apkg MVP 明确"无 media"——中间窗口内含图卡导出会静默丢图，v1 未规定。**已修复（v2 §3.1）**：无 media 期间按无图导出 + 结果摘要计数提示；R5 失效附件降级占位不阻塞。

### F-6【风险】sql.js wasm 定位在壳内资产基址下的解析未列入风险

§8 只覆盖"老 WebView 不支持 WASM"，未覆盖 wasm 文件本身能否被 WebView 按 `locateFile` 找到（壳内加载基址非标准 http）。**已修复（v2 §8 风险 2）**。

### F-7【完整性】SVG 体积无上限

`svgIllustration.svg` 直接落 IndexedDB 消息记录并进归档 ZIP，模型失控输出（如 5MB SVG）无防线。**已修复（v2 §3.4）**：单条 ≤256KB，超限判 failed。

### F-8【轻微】F2 候选数无上限

长回复可产出数十条候选，面板与 token 成本失控。**已修复（v2 §3.2）**：上限 12 条截断注明。

### F-9【轻微】批量部分失败 UX 未写明

`createManualCards` 返回 `CreateOutcome[]` 逐项结果，面板需逐项回显而非原子成败。**已修复（v2 §3.2）**。

## 3. 评审意见（非缺陷，供拍板参考）

1. **D5 引用式存图的边界**：`images[]` 引用 IndexedDB 附件原件，若用户删附件原件而卡片仍在，卡片显示占位——spec 已写"失效显示占位"，认可；建议 R1 实现时把"附件删除→卡片 images 失效标记"纳入无头探针用例。
2. **F4 `raw-svg` view 块**：不动 `visualRegistry` 的决定正确（自由 SVG 非结构化视图），但 `backBlocks` 新增 kind 值意味着旧版本读取器遇到未知 kind 的降级路径需在 R2 探针覆盖（读档不崩、显示占位即可）。
3. **分期顺序**：R1（F3）→ R2（F4）→ R3（F1 apkg）→ R4（F2）的排序合理——apkg 依赖 `images[]` 已稳定，F2 依赖幂等判别方案定稿。维持。
4. **§10 待确认项**：D1–D12 与 owner 拍板记录一致，未发现需回改的决策；分支策略（第 3 问）建议 R1–R4 各自独立分支，理由：R3 引入新依赖 sql.js、R2 动消息 schema，隔离回滚面更干净。

## 4. 复审结论（对 v2）

F-1～F-9 全部并入 spec v2，逐条可在代码中定位验证。v2 无新增架构风险，分层纪律（ADR-004 端口注入、ADR-012 零写入/闭合输出）在修订处仍然成立。**v2 可提交 owner 终审；批准后按 §6 从 R1 开工。**
