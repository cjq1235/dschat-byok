# P0 PR2 规则层 R2 复审报告

- **VERDICT: PASS**
- **Round:** 2
- **Reviewed HEAD SHA (B):** `4f2ef41b8fff395a6a8bed35a0744afcbfd2aed8`
- **Code commit SHA (A):** `862cf36cf7420414464e22f757b6f93bf818334b`
- **Parent base SHA (PR1 PASS head):** `f3a1491708b4a5e1374368e2d6726f638e884312`
- **R1 被审 commit:** `79b2ff0b8df17edb39cd7fa179816442624fa83e`；R1 归档 commit `e392beb`
- **审核身份：** R2 独立审核者（未参与编写；仅写 `/tmp/p0-pr2-review-r2/`，未改 worktree 任何 tracked 文件，审完 `git status --porcelain` 为空）

## 1. 门禁实跑结果（独立执行，日志在 `/tmp/p0-pr2-review-r2/`）

| 门禁 | 命令 | 退出码 | 实测结果 | 日志 |
|---|---|---|---|---|
| install | `pnpm install --frozen-lockfile` | 0 | Already up to date，pnpm 11.7.0 | `install.log` |
| type | `pnpm type` | 0 | tsc 无错误 | `type.log` |
| lint | `pnpm lint` | 0 | 328 文件，0 warning / 0 error | `lint.log` |
| test 全量 | `pnpm test` | 0 | 612 / 612 pass，0 fail | `test-full.log` |
| test:runtime | `pnpm test:runtime` | 0 | 169 / 169 pass，26 文件 | `test-runtime.log` |
| legacy 根直跑 | `node --test test/*.test.ts` | 0 | 443 / 443 pass，0 fail | `test-legacy.log` |
| build | `pnpm build` | 0 | Rspack compiled successfully 9.77 s（dist 为 ignored） | `build.log` |

**动态公式核验：** legacy 443 + runtime 169 = 612 = `pnpm test` 总数，与 `report-pr2.json` 自报一致；runtime 13 基线 + 13 规则文件 = 26 文件。环境 node v22.24.0。

## 2. R1 15 条 findings 关闭情况

| 编号 | 级别 | 状态 | 核验证据 |
|---|---|---|---|
| M1 | medium | **closed** | `policy.ts` `KIND_TO_CLASS`：public_upload/publish_release/external_pr/paid_api_call/cloud_gpu_alloc→A4，dependency_install/container_pull→A5；`buildGates` 按类产出有序门禁 checklist（A1 checkpoint committed+三项清单；A2 backup recorded+kind=out_of_workspace_physical+untrackedIncluded+预授权；A3 env_config_export recorded+环境快照+预授权+不静默改宿主；A4 备份 recorded+checkpoint committed+预授权；A5 白名单+预授权），预算/暴露通用门禁参与裁决。七项 ACTION_KINDS 全映射，未知动作 CONTRACT_ENUM_UNKNOWN。术语映射登记 ERR-2，对齐 §6.5.2 表（行 1436–1448）。测试 `ft-i-backup.test.ts:67-81`。 |
| M2 | medium | **closed** | `quota.ts:26-28` 配额耗尽审计 backup_capture/blocked；coverage E-10 记录一致。 |
| M3 | medium | **closed** | `gates.ts:1`、`evidence.ts:9` 审计 eventType=card_admission；coverage E-12/E-13 一致。 |
| M4 | medium | **closed** | `policy.ts:37-39` 闭集外 actionKind→CONTRACT_ENUM_UNKNOWN，reasonCode=UNKNOWN_ACTION_KIND；`ft-i:79-80` 精确断言。 |
| M5 | medium | **closed** | `owner.ts:123-128` RUN_TIMEOUT→tool_invocation/failed；`:131-143` CHANNEL_UNAVAILABLE 按 fallback.matched 分流 role_fallback/success 或 route_mismatch/denied；`recoverAfterRestart` 两分支均 failRule(RUN_PROCESS_LOST)（:211-239），主审计 session_lifecycle 并经 `RuleResult.audits` 数组补发 owner_switch。`result.ts:30` 已加 `audits?: AuditInput[]` 类型；每条事件 eventType/outcome 均落 PR1 闭集，subjectRef 满足 AuditEvent Schema。 |
| M6 | medium | **closed** | `report-pr2.json` 三个 SHA 均为代码 A `862cf36…`；`862cf36..4f2ef41b` 仅两份证据文件，两步不可变提交记录正确。 |
| L1 | low | **closed** | `validate.ts:26` INVALID_DEPENDENCY_SPEC→track_lifecycle/failed；coverage E-02 一致。 |
| L2 | low | **closed** | `ft-e:50` 精确 EVIDENCE_BROKEN；`ft-j:59` 精确 DRAFT_NOT_SEALED；无宽 `.includes(r.code …)` 残留。 |
| L3 | low | **closed** | 新增 `immutability.test.ts` 5 条深冻结不可变断言；`ft-structure:64-76` 扫描模块级 Map/可变 Set；无可变缓存结构。 |
| L4 | low | **closed** | `ft-g:85-89` 断言 DEFAULT_DEPENDS_ON_MS=120_000、默认预算 120000。 |
| L5 | low | **closed** | `sync/restore.ts:29-31` 闭集外实体→CONTRACT_ENUM_UNKNOWN；`ft-f:96-97`。 |
| L6 | low | **closed** | `queue.ts:107` conflict→pending 放行；`track.ts:27` chainKindIsolation 三态测试 `ft-b:63-65`；cancelled retry 拒绝。 |
| L7 | low | **closed** | `security.ts:55-60` 相对 symlinkTarget 词法归一化后比对 root；`ft-c:24-29` 覆盖根内合法与两类 `..` 逃逸拒绝。 |
| L8 | low | **closed** | `admission/types.ts:4,19` 复用 PR1 TeachingPhase；无 `'resolved'` 非闭集值。 |
| L9 | low | **closed** | coverage E-11 emittedOutcome=failed，附 errataId=ERR-1，不再误记 conflict。 |

## 3. 勘误审核（`work/desktop-runtime/contracts/p0-pr2-errata.json/.md`）

| 勘误 | 结论 | 理由 |
|---|---|---|
| **ERR-1** E-11 outcome `conflict`→`failed` | **认可** | PR1 AUDIT_OUTCOMES 闭集确无 conflict；执行期前置失败用 failed 承载，冲突事实由 RecoveryRecord.status=conflicted + reasonCode=RESTORE_CONFLICT 显式落盘。未新增/改动枚举或 Schema，不掩盖违规。 |
| **ERR-2** 动作术语三层映射 | **认可** | 七项 ACTION_KINDS→A4/A5，A2→out_of_workspace_physical、A3→env_config_export，与 §6.5.2 表及 BACKUP_KINDS 闭集一致；与代码 `KIND_TO_CLASS` 一致。仅规则层术语登记。 |
| **ERR-3** E-04/E-17 审计边界 | **认可** | RUN_TIMEOUT→tool_invocation/failed（E-17）；CHANNEL_UNAVAILABLE 命中备胎→role_fallback/success，穷尽→route_mismatch/denied（E-04）。分流与代码、coverage 一致，未放宽 PR1 审计闭集。 |

**勘误总体结论：** 三条均合理、明确，未改动 PR1 枚举/Schema/ft-coverage-map，不掩盖违规，全部认可。

## 4. 边界复核

- **PR1 冻结文件零改动：** `contracts/`、`fixtures/`、`web/src/runtime/contracts/`、PR1 测试、`report.json/report.md/review-r1.*/review-r2.*` 相对 `f3a14917` 零改动（`git diff f3a14917..4f2ef41b` 逐项核对）。
- **R1 归档未篡改：** `docs/review/p0-pr2-code-review-r1.md`、`work/desktop-runtime/l1/review-pr2-r1.json` 相对 `e392beb` blob 哈希一致；其中历史引用的 `79b2ff0/65aaf17` 为 R1 原始记录，属正常归档。
- **配置/契约未改：** `web/package.json`、`pnpm-lock.yaml`、`ft-coverage-map.json`、`.github`、`docs/decisions.md` 零改动；AGENTS.md 仅 §2 表追加一行，§1/§3/§4/§5/§6 未动。
- **SHA 关系正确：** report 引用 implementationCommitSha=A，HEAD=B，A..B 仅两份证据文件。
- **违规 import/缓存扫描：** 规则层仅依赖 `../../contracts/*` 与 rules 内相对模块；无 node:fs/path/crypto、DOM、fetch、WebSocket、React、Provider、fakes、learning；无模块级可变 Map/Set（只读 const Set 白名单允许）。
- **FT 归属：** 88 个 PR2 FT 全部在 rules 测试目录注册，各一个顶层 test；累计 113 唯一 ID（rules 顶层 test 119 条 = 113 FT + 5 immutability 辅助断言）；17 个 PR3 FT（A09–A15、D15、H04–H08、H11、H12、I03、J06）未提前注册，无矩阵外 ID。

## 5. 非阻断备注（不影响 PASS）

- **R2-N1（low）** `gates.ts` FT-E06 第二分支分码口径：gateStatus 非 passed→GATE_DENIED、teachable=false→EVIDENCE_BROKEN、缺 checkpoint→CHECKPOINT_MISSING；规格 #23 将“封口状态非法”挂 CHECKPOINT_MISSING。实现者已在 openItems 自陈待复核，当前分码不违反闭集与 fail-closed。建议在勘误表补一条显式映射，避免 PR3 接入歧义。
- **R2-N2（info）** A1/A2/A3/A5 门禁 checklist 已由纯函数产出并参与阻断裁决，但缺“某一前置门禁缺失即拦截”的独立 FT 断言；纯函数口径下真实备份/检查点状态由上层 PR3 提供，分层可接受。建议 PR3 Fake 集成阶段补门禁缺失路径端到端断言。

## 6. 结论

R1 6 Medium + 9 Low 全部闭合；ERR-1/2/3 全部认可；冻结边界、SHA 链、依赖与 FT 归属复核通过；独立门禁全绿，动态公式核验一致。无阻断问题。

**VERDICT: PASS**
