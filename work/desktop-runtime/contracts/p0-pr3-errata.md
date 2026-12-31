# P0 PR3 勘误（承接 PR1/PR2 审核遗留）

> PR1 契约枚举/错误码闭集、PR2 规则源码均未改写；下列分码以 PR2 规则层实际分支为准，供独立审核与全局终审裁决。

## ERR-P3-1：FT-E06 续接检查点缺失 / 封口非法分码歧义（承接 PR2 R2-N1）

规格 §9.3 FT-E06 与 §5.9.3 码表 #23 把「续接检查点缺失」与「封口状态非法」并列到 `CHECKPOINT_MISSING`，未在子条件级别拆分。PR2 准入门禁规则（`rules/admission/gates.ts`）按「存在性 → gateStatus → teachable → 封口 → 证据 → 阶段 → 查重」有序短路，精确分码如下：

| 子条件 | 错误码 | 审计 | 断言位置 |
| --- | --- | --- | --- |
| `checkpoint=null` 或 `checkpoint.id=''` | `CHECKPOINT_MISSING` | denied / CHECKPOINT_MISSING | `admission-errata.test.ts` |
| `gateStatus` ∈ open / denied / blocked | `GATE_DENIED` | denied / GATE_DENIED | `admission-errata.test.ts` |
| `gateStatus=passed` 但 `teachable=false` | `EVIDENCE_BROKEN` | denied / EVIDENCE_BROKEN | `admission-errata.test.ts` |
| `evidencePresent=false` 或 `evidenceValid=false` | `EVIDENCE_BROKEN` | denied / EVIDENCE_BROKEN | `admission-errata.test.ts` |
| `sealed=false` | `DRAFT_NOT_SEALED` | denied / DRAFT_NOT_SEALED | `admission-errata.test.ts` |
| `teachingPhase=modeled` / `guided` | `GATE_DENIED` | denied / STAGE_NOT_ALLOWED | `admission-errata.test.ts` |
| `cardKey` 命中既有卡（重复卡） | `GATE_DENIED` | denied / DUPLICATE_CARD | `admission-errata.test.ts` |

**结论**：`CHECKPOINT_MISSING` 仅保留给检查点对象/标识缺失；gateStatus 非 passed 归 `GATE_DENIED`，teachable=false/证据断裂归 `EVIDENCE_BROKEN`，草稿未封口归 `DRAFT_NOT_SEALED`。若终审要求「封口状态非法」统一映射 `CHECKPOINT_MISSING`，需先扩 §5.9.3 码表与规则分支并补 FT，PR3 不擅改规则闭集。

## ERR-P3-2：门禁缺失路径 L2 复核承接（承接 PR2 R2-N2）

已在非 FT 辅助测试中复核并断言以下被拒路径 `ok=false`、`admitted=false`、零正式写入、既有卡不被覆盖：

- 缺检查点 `CHECKPOINT_MISSING`；未封口 `DRAFT_NOT_SEALED`；证据断裂 `EVIDENCE_BROKEN`；阶段非法 modeled/guided `GATE_DENIED`；重复卡 `GATE_DENIED`。

**未编码项**：复述未过（retellState 未通过）目前未作为 `DraftLike` 独立门禁分支编码进 PR2 规则层，PR3 不伪造该分支断言；需后续规则层补门禁字段与分支后再补 FT 与 L2 断言，当前以检查点封口/teachable 门禁兜底。

## ERR-P3-3：PR1 R2 非阻断备注知悉

- 非独立消息 DTO 的 `schemaVersion` 豁免：作为顶层消息出站时 Fake 主动带合法 `schemaVersion='runtime/v1'` 并通过 Schema 校验。
- `profileHash` 数组内 `undefined` 会被转 `null`，fixture 画像不构造含 `undefined` 数组。
