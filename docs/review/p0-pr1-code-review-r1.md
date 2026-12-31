# P0 PR1 契约层独立审核报告（Round 1）

- **reviewed_head_sha**：`2d244a918e3a99d826513073a091e8c233b796a0`（证据提交；实现提交 `b7cefb4b4d569b52cdf4fe7e9a8c892a13682bac`）
- **基线**：`b7f87447d78435900afb75318f6fd3eb55deafec`（origin/main@b7f8744）
- **分支 / worktree**：`feat/runtime-p0-pr1-contracts` / `/home/user/Doubao/chats/729305557991426/wt-p0-pr1`
- **审核方式**：只读审核，未修改/新增任何 tracked 源文件、测试或文档；未执行 git add/commit/push/merge/rebase；未触碰主 checkout、其他 worktree 与 `web/.github/`。
- **规格快照**：`/tmp/p0-execution-plan.md` 与 `docs/desktop-learning-workbench-plan:docs/2026-12-31-desktop-learning-workbench-p0-execution-plan.md` 逐字节一致。

## 1. 门禁独立实跑结果

| 命令 | exit | 耗时 | 结果 | 备注 |
|---|---|---|---|---|
| `pnpm install --frozen-lockfile` | 0 | 0.947s | 绿 | lockfile 与基线 diff 为空；dependencies/devDependencies 零改 |
| `pnpm type` | 0 | 7.338s | 绿 | tsc 无诊断 |
| `pnpm lint` | 0 | 3.461s | 绿 | 280 文件，0 warning / 0 error |
| `pnpm test` | 0 | 31.138s | 绿 | **485 tests / 485 pass / 0 fail**；公式 443（基线）+ 42（PR1 新增）= 485 |
| `pnpm test:runtime` | 0 | 4.923s | 绿 | **42 / 42 / 0**，13 个文件（12 根直属 + `integration/registry.test.ts`），递归 glob 引号勘误实跑生效 |
| `pnpm build` | 0 | 19.799s | 绿 | `web/dist/` 未提交 |
| 既有测试原命令 `node --import <tsx-loader> --test test/*.test.ts` | 0 | — | 绿 | **443 / 443 / 0**，与基线 `/tmp/p0-pr1-baseline/test.log` 一致，既有链路未破坏 |

实现者报告数字（type 6.954s、lint 280 文件 0/0、test 485、test:runtime 42/13 文件、build 19.860s）与本次独立复跑吻合；L2/L3/L4/L5 记 null + 原因，未假 0。

## 2. 审查范围结论

- 变更 66 个文件，全部落在任务契约白名单内：`contracts/runtime/v1/`（36 实体 Schema + common + 矩阵）、`fixtures/runtime/v1/manifest.json`、`web/src/runtime/contracts/`（8 个 TS）、`web/test/runtime/`（13 个测试）、`web/package.json`（仅 scripts.test / test:runtime）、`AGENTS.md`（仅 §2 追加两行，§4 硬约束逐字未动）、`work/desktop-runtime/` 证据目录。
- 既有 `web/src/` 业务代码、`learning/ports/cardPort.ts`、`runtime/rules`、`runtime/fakes`、`docs/`、`web/.github/` 零改动；无 PR #11 docs 混入、无 ADR 状态改动；lockfile 零改。
- 47 错误码 TS `codes.ts` 与 `common.schema.json` ErrorCode 枚举双向集合相等，`retriable` 全 false；130 条 FT ID 连续无缺无重，分组 17/7/11/16/13/14/17/12/14/9，ownerPr 25/88/17，14 需求闭集（VLLM-01 无 P0 FT），47 码每条至少一条 FT；规格 §5.9.3 列出的码-FT 关系全部成立（矩阵为超集，唯一错配见 L4）。
- 103 个 `$ref` 全部指向落盘文件与存在的公共 `$defs`；注册表真实 `readFileSync` 加载 36 实体，非 mock 自证；Schema 中未定义任何禁区秘密字段名；36 个合法 fixture 秘密扫描零命中，非法 fixture 中的 sk-/Bearer 为故意样本。
- 25 个 `ownerPr=1` FT 均有真实断言（非空断言、非自指相等）；41 个规则层业务码 fixture 诚实标注 `layer=rule`，契约层通过即止，未冒充 PR2 业务规则已验证。
- profileHash 实测：非 BMP 键按 code point 排序（U+E000 vs U+1F600 结果与 UTF-16 单元序不同，实现取 code point 序）；`-0`→0；NaN/±Infinity 拒绝；undefined 剔除；紧凑 JSON；`sha256:<64hex>`。

## 3. Findings（按严重程度）

### Medium

**M1. RoleAssignment 前缀冻结偏离 — `assign_` → `asgn_`**
`contracts/runtime/v1/role-assignment.schema.json:9`；`attempt.schema.json:11` assignmentId 同错。规格 §5.1.2/§5.10.3 冻结 `asgn_`。
修复：两处 pattern 改 `^asgn_[0-9A-Za-z]{8,}$`，同步 fixture/测试样本。

**M2. FallbackAttempt 前缀冻结偏离 — `fallback_` → `fb_`**
`contracts/runtime/v1/fallback-attempt.schema.json:9`。规格 §5.1.2/§5.10.3 冻结 `fb_`。
修复：pattern 改 `^fb_[0-9A-Za-z]{8,}$`，同步 fixture。

**M3. OfflineQueueItem 前缀冻结偏离 — `queue_` → `offq_`**
`contracts/runtime/v1/offline-queue-item.schema.json:9`；`ft-f-contract.test.ts` 样本 `queue_ww99xx00` 同改。规格 §5.11.2 冻结 `offq_`。
修复：pattern 改 `^offq_[0-9A-Za-z]{8,}$`。

**M4. Task dependsOn 正则与 inputRef 必填偏离**
`contracts/runtime/v1/task.schema.json:12` dependsOn 项用 Task ID 前缀 `task_`，规格 §5.10.3 明确引用上游 taskKey（`^[a-z0-9][a-z0-9_-]{1,40}$`）；`:13` inputRef 规格必填，实现为可选可空 `["string","null"]`。
修复：dependsOn items 改 taskKey 正则；inputRef 提必填并去 null（或按规格确认可空口径后显式标注）。

**M5. 校验器未实现 minItems，三处非空约束落空**
`web/src/runtime/contracts/schemaValidator.ts:151` 只处理 maxItems。实测空 `eventIds`、rejected 空 `reasonCodes`、空 `slots` 数组均通过校验。规格 §5.6（eventIds 至少一条）、§5.8.3（rejected reasonCodes ≥1）、§5.8.1（cloze slots ≥1）。
修复：实现 minItems 检查，空数组按规格口径拒 `CONTRACT_MALFORMED_JSON`/`CONTRACT_FIELD_MISSING`，补三条空数组非法 fixture。

**M6. Evidence URL userinfo / 查询串令牌未拦截**
`common.schema.json` CardWebSource.url 仅 `^https?://[^\s]+$`；实测 `https://user:pass@example.com/x` 与 `https://example.com/?token=ghp_<40hex>` 均通过；secretScan 未检查 query 参数。规格 §5.6/§5.1.4 禁 userinfo、查询串令牌按敏感策略剥离。
修复：URL 解析拒 userinfo；secretScan 拆 query 参数套令牌形态正则；补两条非法 URL fixture。

**M7. 秘密形态缺长十六进制/Base64 令牌正则**
`web/src/runtime/contracts/secretScan.ts:27-30` 仅 sk-/Bearer/PEM；规格 §5.1.4 列明长 hex/base64 令牌串。实测裸 64hex、长 base64 命中 0（`sha256:` 前缀哈希已有豁免，裸令牌漏网）。
修复：加长度阈值 hex/base64 形态正则，豁免合法哈希，补正/反例 fixture。

**M8. fallbackChain 上限 10 偏离规格 50**
`role-route.schema.json:31`、`attempt.schema.json:17`。规格 §5.1.3 fallbackChain 50 项。
修复：两处 maxItems 改 50。

**M9. 契约层运行时依赖 node:fs / node:crypto，结构扫描未拦截**
`schemaRegistry.ts:6` `readFileSync` 加载契约 JSON；`profileHash.ts:9` node:crypto。FT-C11 禁用清单（`ft-c-contract.test.ts:34-44`）仅 react/tauri/electron 与 DOM/网络/存储全局，未拦 node:fs/node:crypto。§3/§8.2 要求契约层零存储 import。
**判定：非阻断**——当前无 app 耦合、build 绿、Node 侧纯函数门禁可用；但前端 TS 层一旦引入本契约层，浏览器/Rspack 打包无法解析 node:fs，须在前端接入前拆除。
修复：(a) 构建期由 JSON 生成 TS 注册表（resolveJsonModule/代码生成）移除运行时 fs；或 (b) 组合根显式注入 schema 映射，注册表只留纯函数；hash 计算经可注入 seam 对接 WebCrypto。结构扫描禁用清单补 node:fs/node:crypto（或显式记录 Node-only 边界）。

### Low

**L1. Tombstone `ttl` 字段名/必填/可空偏离** — `tombstone.schema.json:5,21`：规格 `ttl`（integer|null，可选默认 null），实现 `ttlMs` required 非空 integer。改回 `ttl`、类型 `["integer","null"]`、移出 required。

**L2. Checkpoint summary 必填/长度偏离；reasonCode 非空未强制** — `learning-checkpoint.schema.json:5,18`：summary 规格可选默认 `""`、上限 500，实现 required + 2000；denied/blocked 分支 reasonCode required 但允许 null。修复：summary 移出 required、maxLength 500；denied/blocked reasonCode 收紧非空 string。

**L3. profileHash 排除键超规格** — `profileHash.ts:12-20`：除规格四键（profileHash/createdAt/revision/extensions）外多排 evidenceHash/sourceHash/reportHash/contentHash/baselineHash/manifestHash。自描述哈希排除合理，但应按实体作用域区分或回写规格口径，避免误排非自描述哈希。

**L4. FT-G13 错误码/场景错配** — `ft-coverage-map.json:1266`：误标 `DEPENDENCY_TIMEOUT` + G05 式场景；规格 G13 为终态分离状态断言，无错误码。errorCodes 置空，场景改回终态分离，`DEPENDENCY_TIMEOUT` 仅挂 G05。

**L5. 部分 DTO 缺 schemaVersion** — run-handle / cancel-ack / run-input / tool-ownership / sync-revision 未带 schemaVersion，与 §5.1.1 通用口径不一致（ToolOwnership 仅豁免 revision）。统一补 const 校验或显式记录豁免理由。

**L6. attempt.fallbackChain 形状偏离** — `attempt.schema.json:17`：规格 string[]（fb_ 前缀序列），实现为 fallback-attempt 实体 `$ref` 数组。items 改 string + `^fb_` pattern。

**L7. FT-B06 类型/null 违例错误码口径偏差** — `ft-b-contract.test.ts:60`：draft 带 sealedAt 拒为 `CONTRACT_MALFORMED_JSON`，规格列 MISSING/UNKNOWN。按规格映射或修订口径记录。

**L8. RecoveryRecord 句柄 pattern / actionKind 闭集未复用** — `recovery-record.schema.json` source.ref 未加 bkr_/wchk_ 前缀；`backup-record.schema.json` triggeredBy.actionKind 未复用 actionKind 七项闭集。

## 4. 证据与产物

- 独立实跑日志：`/tmp/p0-pr1-review/{install,type,lint,test,test-runtime,build,legacy-test}.log`
- 基线日志：`/tmp/p0-pr1-baseline/`
- 探针：`/tmp/p0-pr1-review/probe3/5/6.test.mjs`、`nonbmp2.test.mjs`、`fixture-secret.test.mjs`
- 实现者报告（已核对）：`work/desktop-runtime/l1/report.md`、`report.json`
- 结构化结论：`/tmp/p0-pr1-review/report.json`

## 5. 结论

门禁全绿、证据真实、既有链路未破坏、无安全门禁绕过；但契约 Schema/校验器/FT 映射存在 9 项 medium 符合性缺口与 8 项 low 口径瑕疵，合并 PR 前需按 findings 修正。

VERDICT: REQUEST_CHANGES
