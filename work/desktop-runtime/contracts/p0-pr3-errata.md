# P0 PR3 勘误（承接 PR1/PR2 审核遗留）

> PR1 契约枚举/错误码闭集、PR2 规则源码均未改写；下列分码以 PR2 规则层实际分支为准，供独立审核与全局终审裁决。

## ERR-P3-1：FT-E06 续接检查点缺失 / 封口非法分码歧义（承接 PR2 R2-N1）

规格 §9.3 FT-E06 与 §5.9.3 码表 #23 把「续接检查点缺失」与「封口状态非法」并列到 `CHECKPOINT_MISSING`，未在子条件级别拆分。PR2 准入门禁规则（`rules/admission/gates.ts`）按「存在性 → 复述 retellState → gateStatus → teachable → 封口 → 证据 → 阶段 → 查重」有序短路，精确分码如下：

| 子条件 | 错误码 | 审计 | 断言位置 |
| --- | --- | --- | --- |
| `checkpoint=null` 或 `checkpoint.id=''` | `CHECKPOINT_MISSING` | denied / CHECKPOINT_MISSING | `admission-errata.test.ts` |
| `gateStatus` ∈ open / denied / blocked | `GATE_DENIED` | denied / GATE_DENIED | `admission-errata.test.ts` |
| `gateStatus=passed` 但 `teachable=false` | `EVIDENCE_BROKEN` | denied / EVIDENCE_BROKEN | `admission-errata.test.ts` |
| `evidencePresent=false` 或 `evidenceValid=false` | `EVIDENCE_BROKEN` | denied / EVIDENCE_BROKEN | `admission-errata.test.ts` |
| `sealed=false` | `DRAFT_NOT_SEALED` | denied / DRAFT_NOT_SEALED | `admission-errata.test.ts` |
| `teachingPhase=modeled` / `guided` | `GATE_DENIED` | denied / STAGE_NOT_ALLOWED | `admission-errata.test.ts` |
| `cardKey` 命中既有卡（重复卡） | `GATE_DENIED` | denied / DUPLICATE_CARD | `admission-errata.test.ts` |

**结论**：`CHECKPOINT_MISSING` 仅保留给检查点对象/标识缺失；gateStatus 非 passed 归 `GATE_DENIED`，teachable=false/证据断裂归 `EVIDENCE_BROKEN`，草稿未封口归 `DRAFT_NOT_SEALED`。本分码映射与 PR2 勘误 **ERR-4** 一致；复述 retellState 优先分支已由 PR2 R3 补齐，闭环见 ERR-P3-2。若终审要求「封口状态非法」统一映射 `CHECKPOINT_MISSING`，需先扩 §5.9.3 码表与规则分支并补 FT，PR3 不擅改规则闭集。

## ERR-P3-2：复述门禁（retellState pending）L2 复核 —— 已闭环

**状态**：closed。规则层复述门禁已由 PR2 原实现者在 PR2 分支补齐，经 PR2 原审核员 R3 复审 PASS；规则代码 commit `f2e5233e…`，分码登记于 PR2 ERR-4；经 organizer 合并 commit `530971a`（合入经 R3 审核的 PR2 head `5bc1d95f…`）进入 PR3 分支，`git diff 5bc1d95..HEAD` 仅含 PR3 侧文件。

规则层短路：检查点存在性之后、gateStatus 之前判定 `retellState`；省略按默认 `none`，闭集外 `CONTRACT_ENUM_UNKNOWN`，`pending` → `GATE_DENIED`，审计本地 `reasonCode=RETELL_PENDING`（Error.code 仍为闭集码 `GATE_DENIED`）。

L2 集成断言（`web/test/runtime/integration/retell-gate-l2.test.ts`，非 FT 命名）：

- `retellState=pending` 且 gateStatus=passed / teachable / sealed / 证据有效：`evaluateDraft` `ok=false`、`code=GATE_DENIED`、`audit.reasonCode=RETELL_PENDING`、`state.admitted=false`（零正式写入）；
- 对照 `retellState=corrected`：准入 `admitted=true`；
- 批量路径：含 pending 复述稿的批次整批原子回滚 pending，`admittedIds=[]`；全合规批次整批 admitted。

其余被拒路径（缺检查点 / 未封口 / 证据断裂 / 阶段非法 / 重复卡）仍由 `admission-errata.test.ts` 断言 `ok=false`、`admitted=false`、既有卡不被覆盖。

## ERR-P3-3：PR1 R2 非阻断备注知悉

- 非独立消息 DTO 的 `schemaVersion` 豁免：作为顶层消息出站时 Fake 主动带合法 `schemaVersion='runtime/v1'` 并通过 Schema 校验。
- `profileHash` 数组内 `undefined` 会被转 `null`，fixture 画像不构造含 `undefined` 数组。

## ERR-P3-4：FT-A14/A15 map 短标签与 §9.3 场景漂移（冻结 map 未改；测试双侧覆盖）

`ft-coverage-map.json` 为 PR1 冻结产物，本轮不改；漂移登记如下并由测试双侧实现并断言：

| FT | map 短标签 | §9.3 行 1680–1681 场景 | 实现/断言位置 |
| --- | --- | --- | --- |
| FT-A14 | 重启前事件流续接：待序缓冲回放一致性 | 背压超缓冲上限：暂停产出；不丢小事件；超预算终止 | `runtime.ts` 有限泵/有界缓冲上限/`paused` 背压态；`runtime-ft.test.ts` FT-A14 保留回放一致性断言，追加背压暂停、零丢小事件、排空按序恢复与超预算不无限缓冲 |
| FT-A15 | 事件流快照与回放一致性 | 续读 afterSeq 事件已回收：显式错误，不静默重放 | `runtime.ts` `recycledBeforeSeq` 已回收水位；`runtime-ft.test.ts` FT-A15 保留同种子回放哈希/序列一致，追加已回收/非法游标显式受控错误断言 |

**实现口径**：`web/src/runtime/fakes/runtime.ts` 确定性有限泵（禁无限缓冲）；afterSeq 指向已回收水位以下或 live run 上不存在的未来/非法序号时抛携带 ErrorEnvelope 的受控错误，审计本地 `reasonCode=CURSOR_RECYCLED` / `CURSOR_INVALID`，信封 code 复用闭集 `SEQ_CONFLICT`（47 码闭集无专用陈旧游标码）；错误信封 code 精确相等断言，不使用宽 `includes` 多码。
