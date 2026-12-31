# P0 PR2 规则层 R3 定向复审报告

- **VERDICT: PASS**
- **Round:** 3
- **Reviewed HEAD SHA (B_r3):** `99444847b43e241fb00b2b7079a1c0a3685e16d5`
- **Code commit SHA (A_r3):** `f2e5233ee6b9e27b8ae1bcd7c5c78496a85768a7`
- **Delta base:** `4b03f174f4ff2a10a36539d527ef49f7ed3b32fe`（PR #13 OPEN 未合并）
- **父基线:** `f3a1491708b4a5e1374368e2d6726f638e884312`
- **审核身份：** R3 独立定向复审（未参与编写；仅写 `/tmp/p0-pr2-review-r3/`，未改 worktree tracked 文件，审完 `git status --porcelain` 为空）

## 1. 补丁范围核实

`4b03f174..99444847` 共 11 文件：7 源码/测试 + 2 勘误 + 2 证据报告，与实现者自报一致。

| 类别 | 文件 |
|---|---|
| 源码 | `admission/gates.ts`、`admission/types.ts`、`sync/queue.ts` |
| 测试 | `ft-a-seq.test.ts`、`ft-e-admission.test.ts`、`ft-f-sync.test.ts`、`ft-j-admission.test.ts` |
| 勘误 | `p0-pr2-errata.json`、`p0-pr2-errata.md` |
| 证据 | `report-pr2.json`、`report-pr2.md` |

`f2e5233..99444847` 仅含 `report-pr2.json/md` 两份证据文件，代码/测试/勘误全部在 A_r3，两步不可变提交核实通过。

## 2. 复述门禁核验

- **类型复用：** `CheckpointLike` 新增 `retellState?: RetellState`（types.ts:4,10），复用 PR1 `RETELL_STATES=['none','pending','corrected','not_applicable']` / `RetellState`，未新建本地枚举。
- **省略默认：** `draft.checkpoint.retellState ?? 'none'`（gates.ts:49），省略按 `none`。
- **分支顺序：** 复述分支在检查点存在性（:42-45）之后、`gateStatus` 判定（:70）之前，符合要求。
- **pending 裁决：** `retellState==='pending'` → `failRule(code='GATE_DENIED')`，审计 `eventType='card_admission'` / `outcome='denied'` / `reasonCode='RETELL_PENDING'`（:59-67）。`RETELL_PENDING` 为本地 reasonCode（自由串字段），Error.code 仍为闭集码 `GATE_DENIED`。
- **闭集校验：** `none/corrected/not_applicable` 放行；闭集外值 → `CONTRACT_ENUM_UNKNOWN`，reasonCode=`ILLEGAL_RETELL_STATE`（:50-58）。
- **批次不绕过：** `admitBatch → evaluateSingle`（batch.ts:37）复用 `evaluateDraft`，逐条经复述门禁；批次内一条 pending 整批回滚（ft-j 辅助测试：`batchState=pending`、`admittedIds=0`、`pendingIds=2`、`code=GATE_DENIED`、`eventType=card_admission`）。
- **FT-E03 保留 + 隔离断言：** 原 `gateStatus=denied → GATE_DENIED` 断言保留；新增 pending 隔离用例（`gateStatus='passed'`、`teachable=true`、`sealed=true`，仅 `retellState=pending`）仍被拦，`code=GATE_DENIED`、`reasonCode=RETELL_PENDING`、`eventType=card_admission`。
- **新增辅助测试（4 条，标题均无 `FT-` token）：** ①复述四态放行；②非法复述 `CONTRACT_ENUM_UNKNOWN`；③全空白 front/空 backText → `EMPTY_TEXT`；④批次复述 pending 整批回滚。
- **FT 注册：** 未新增顶层 FT- ID；全仓 FT 唯一 ID 仍 **113**（25 PR1 + 88 PR2），ownership 三条断言（113/88/17）保持不变且 runtime 套件通过；17 个 PR3 FT 未提前注册，无矩阵外 ID。

## 3. 精确码断言核验

- `SequenceDedupResult` 新增 `code: ErrorCode | null`（queue.ts:94）；冲突 → `'SEQ_CONFLICT'`，new/duplicate → `null`（:103-105）；类型取自 `contracts/codes.ts`，与现有调用兼容。
- **FT-A08：** conflict `code==='SEQ_CONFLICT'`；duplicate/new `code=null`。
- **FT-F07：** conflict `code==='SEQ_CONFLICT'`；dup `code===null`。
- **空文本：** front=`'   '`（全空白）→ `EMPTY_TEXT`、`audit.outcome=denied`、`reasonCode=EMPTY_TEXT`；backText=`''` → `EMPTY_TEXT`。`EMPTY_TEXT`/`SEQ_CONFLICT` 均在 codes.ts 闭集内。

## 4. 勘误审核

| 勘误 | 结论 | 核验 |
|---|---|---|
| **ERR-1** | 继续认可 | R3 仅追加 ERR-4，原文未被篡改/削弱；coverage E-11 仍 `restore_attempt/failed` + errataId=ERR-1。 |
| **ERR-2** | 继续认可 | 动作分类/术语映射原内容不变。 |
| **ERR-3** | 继续认可 | E-04/E-17 审计边界原内容不变。 |
| **ERR-4** | **认可** | 如实记录 §5.9.3 码 #23 与 §9.3 FT-E06 的规格内部张力（#23 把「封口状态非法」挂 CHECKPOINT_MISSING；FT-E06 把缺失/封口非法分别挂 CHECKPOINT_MISSING 与 EVIDENCE_BROKEN），未掩盖分歧。短路顺序与 `gates.ts` 逐条一致：阶段枚举→阶段 modeled/guided→EMPTY_TEXT→检查点存在性→复述 retellState（先于 gateStatus）→gateStatus→teachable→草稿封口→证据完整→查重。分码映射与行号对应：CHECKPOINT_MISSING:42-45；RETELL_PENDING:59-67；GATE_DENIED:70-73；EVIDENCE_BROKEN:74-77、86-89；DRAFT_NOT_SEALED:80-83；复述 pending 优先级先于 gateStatus 已明确登记。未改 PR1 枚举/Schema/ft-coverage-map。 |

**总体：** ERR-1/2/3 保持并继续认可，ERR-4 认可。

## 5. 边界复核

- **PR1 冻结零改动：** `contracts/`、`fixtures/`、`web/src/runtime/contracts/`、`web/src/runtime/fakes/`、PR1 测试、PR1 证据 `report.json/report.md/review-r1.*/review-r2.*` 相对 `f3a14917` 零改动。
- **归档未篡改：** R1/R2 审核报告（`docs/review/p0-pr2-code-review-r1.md`、`r2.md`、`review-pr2-r1.json`、`review-pr2-r2.json`）相对 `4b03f174` blob 哈希一致。
- **配置/地图未改：** `ft-ownership-map.test.ts`、`ft-coverage-map.json`、`web/package.json`、`pnpm-lock.yaml`、`AGENTS.md` 在 R3 delta 零改动。
- **SHA 一致：** `report-pr2.json` 三个 SHA 均指向 A_r3 `f2e5233…`；commitDiscipline 记录两步不可变提交，父提交 `4b03f174…`，与实测 HEAD 关系正确。
- **依赖/状态：** rules 源码无 node:fs/path/crypto、DOM、fetch、WebSocket、React、Provider、fakes、learning；无模块级可变 Map/Set 缓存。补丁未跨片夹带 PR3 代码。

## 6. 独立复跑门禁（日志 `/tmp/p0-pr2-review-r3/logs/`）

| 门禁 | 命令 | 退出码 | 实测结果 | 日志 |
|---|---|---|---|---|
| install | `pnpm install --frozen-lockfile` | 0 | lockfile 无 diff | `install.log` |
| type | `pnpm type` | 0 | tsc 无错误 | `type.log` |
| lint | `pnpm lint` | 0 | 328 文件，0 warning / 0 error | `lint.log` |
| test:runtime | `pnpm test:runtime` | 0 | **173 / 173 pass，0 fail，26 文件** | `test-runtime.log` |
| legacy | `node --test test/*.test.ts`（tsx loader） | 0 | **443 / 443 pass，0 fail** | `test-legacy.log` |
| test 全量 | `pnpm test` | 0 | **616 / 616 pass，0 fail** | `test-full.log` |
| build | `pnpm build` | 0 | Rspack compiled successfully 9.65 s | `build.log` |

**动态公式核验：** legacy 443 + runtime 173 = **616** = `pnpm test` 总数，与报告自报一致；runtime 13 基线 + 13 规则文件 = 26 文件；基线 612 + 4 条新增非 FT 辅助测试 = 616。全部实测通过。

## 7. 非阻断备注

- **R3-N1（info）** ERR-4 note 引用「PR3 R1 审核员已在 PR3 ERR-P3-1 审核中核实」属跨片旁证；R3 已独立对照 `gates.ts` 逐条复核短路顺序与分码映射，结论一致，不依赖该旁证。无需改动。

## 8. 结论

复述门禁缺口与精确码弱断言均已闭合；ERR-4 认可；冻结边界、SHA 链、依赖与 FT 归属复核通过；门禁全绿，公式核验一致。无阻断问题。

**VERDICT: PASS**
