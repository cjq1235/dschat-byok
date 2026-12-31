# P0 PR1 契约层 R2 独立复审报告（round=2）

- **reviewed_head_sha**：`c2df1b49e5d1949a1d1f5a92b5d2400d09c56107`
- 实现 commit：`2c399c88a84b0457d5b1e9bf35f1421d93208f72`（R1 返工）
- 基线：`b7f87447d78435900afb75318f6fd3eb55deafec`（origin/main@b7f8744）
- 审核身份：独立审核者，未参与实现；只读，未修改任何 tracked 文件、未做 git 写操作。
- 结论：**PASS**（17 项 R1 findings 全部闭环；2 项 low 遗留观察，非阻塞）。

## 一、独立实跑门禁（web/ 下，本轮实跑）

| 命令 | exit | 耗时 | 结果 | 日志 |
|---|---|---|---|---|
| `pnpm install --frozen-lockfile` | 0 | 0.659s | Already up to date；lockfile 与基线 diff 为空，依赖零改 | `/tmp/p0-pr1-review-r2/install.log` |
| `pnpm type` | 0 | 6.630s | tsc 通过 | `/tmp/p0-pr1-review-r2/type.log` |
| `pnpm lint` | 0 | 2.792s | 282 文件，0 warning / 0 error | `/tmp/p0-pr1-review-r2/lint.log` |
| `pnpm test` | 0 | 20.311s | **493 pass / 0 fail**（443 legacy + 50 runtime） | `/tmp/p0-pr1-review-r2/test.log` |
| `pnpm test:runtime` | 0 | 3.649s | **50 pass / 0 fail**，13 文件（12 根直属 + `integration/registry.test.ts`） | `/tmp/p0-pr1-review-r2/test-runtime.log` |
| legacy 单独跑 `node --import tsx --test test/*.test.ts` | 0 | — | **443 pass / 0 fail**，基线不变 | `/tmp/p0-pr1-review-r2/legacy.log` |
| `pnpm build` | 0 | 17.674s | Rspack 构建通过，dist 为忽略产物未提交 | `/tmp/p0-pr1-review-r2/build.log` |

- 动态公式核对：443 + 50 = 493 ✓；on-disk `test()` 计数合计 50，与 runner 输出一致；`test/runtime/**/*.test.ts` 递归 glob 同时覆盖根直属与子目录，实证生效。
- 工作树门禁后 `git status --porcelain` 为空（0 条）。

## 二、R1 17 项 findings 闭环状态

| 编号 | 级别 | 状态 | 复核证据 |
|---|---|---|---|
| M1 | Medium | 已闭环 | `role-assignment.schema.json:9`、`attempt.schema.json:11` 前缀 `^asgn_`；fixture/FT 样本同步 |
| M2 | Medium | 已闭环 | `fallback-attempt.schema.json:9` 前缀 `^fb_` |
| M3 | Medium | 已闭环 | `offline-queue-item.schema.json:9` 前缀 `^offq_`；FT-F11/F13 样本同步 |
| M4 | Medium | 已闭环 | `task.schema.json:12` dependsOn 用 taskKey 正则；`:13` inputRef 为必填非空 string；缺键/null/坏 key 三条非法 fixture 齐全 |
| M5 | Medium | 已闭环 | 校验器实现 minItems（FIELD_MISSING）与 minLength（MALFORMED_JSON）；eventIds / rejected.reasonCodes / ClozeState.slots 均 minItems:1；空数组三条全拒，admitted 空 reasonCodes 仍通过 |
| M6 | Medium | 已闭环 | 新增 `urlGuard.ts`：拒 userinfo / 危险协议 / 空 host；secretScan 拆分查询串套形态正则；非敏感查询串保留；探针正反例 0 误判 |
| M7 | Medium | 已闭环 | 裸 ≥32 hex、含数字或 +/= 的 ≥40 Base64 正则；sha256:<64hex> 豁免；纯字母长文本/正常中文/普通 URL 不误杀 |
| M8 | Medium | 已闭环 | RoleRoute 与 Attempt 的 fallbackChain maxItems 50 |
| M9 | Medium | 已闭环 | 构建期 `generate-registry.mjs` 生成提交进仓库的静态注册表；运行时零 node:fs/node:crypto/存储/DOM/网络；FT-C11 禁用清单补 node:fs/node:crypto；集成测试回读磁盘 JSON 与静态数据 deepEqual |
| L1 | Low | 已闭环 | Tombstone 字段名 `ttl`（integer|null，可选）；`ttlMs` 仅存于非法 fixture 与 policy.budget（规格合法字段） |
| L2 | Low | 已闭环 | Checkpoint.summary 可选 maxLength 500；denied/blocked 分支 reasonCode 非空 string；open/passed null-only |
| L3 | Low | 已闭环 | 默认严格只排四键；自描述哈希经可选 `extraExcluded` 追加；探针确认默认归一化保留其余哈希字段；extraExcluded 仅 B01 显式调用方传入 |
| L4 | Low | 已闭环 | FT-G13 errorCodes 置空、场景改回终态分离；DEPENDENCY_TIMEOUT 仅挂 G05；47 码覆盖率不变 |
| L5 | Low | 已闭环（带观察 F1） | 四个顶层 DTO 补 schemaVersion；Error/AccountRefMetadata/EvidenceRef/CapabilityProbeRequest/SyncRevision 按字段表豁免 |
| L6 | Low | 已闭环 | Attempt.fallbackChain 为 string[] + `^fb_` pattern，不再引用实体 `$ref` |
| L7 | Low | 已闭环 | null-only 类型违例归 FIELD_UNKNOWN；FT-B06 三分支码值逐一精确断言 |
| L8 | Low | 已闭环 | RecoveryRecord.source.ref 加 `bkr_/wchk_` 前缀；BackupRecord/Policy actionKind 复用 common ActionKind 闭集 |

无旧前缀（`assign_`/`fallback_`/`queue_`）、无 `ttlMs` 残留于合法路径；fixture 与断言随收紧同步，未见放宽。

## 三、返工代码质量与规格一致性复核（独立探针）

- **静态注册表一致性**：37 份 Schema（36 实体 + common）静态内嵌数据与磁盘 JSON deepEqual，0 不匹配；在 /tmp 副本重跑生成器，提交版 `schemaRegistryData.ts` 与新生成物正文 0 差异，生成确定性。
- **纯 TS SHA-256**：空串 / abc / 55/56/63/64/65/119/120/121 字节填充边界 / UTF-8 多字节 / 非 BMP / JSON 小例，与 `node:crypto` 全部一致；非 BMP 键按 code point 排序（U+10000 vs U+E000）。
- **URL 守卫**：userinfo（含/不含密码）、ftp、file、javascript、data、空 host、mailto 全拒；合法 https（带查询/端口/子域）全收。
- **secretScan**：sk-/Bearer/PEM/裸 32hex/64hex/长 Base64 全命中；sha256 哈希、200 纯字母、中文摘录、普通 URL 不误杀；token/apiKey/password 查询串命中，section/page 保留。
- **运行时纯净性**：`web/src/runtime/contracts/` 源码 import 仅相对引用；零 node:fs/node:crypto/node:path/node:url/fetch/全局存储/DOM；FT-C11 结构扫描禁用清单已覆盖 node:fs/node:crypto 且实跑通过。
- **闭集核对**：130 FT（17/7/11/16/13/14/17/12/14/9），ownerPr 25/88/17；14 需求闭集、VLLM-01 无 P0 FT；47 码 codes.ts ↔ common ErrorCode 枚举双向集合相等；9 账号能力位、7 节点能力位、6 entityKind 闭集正确；Error 信封无 `reasonCode` 字段（原始触发码只进 Audit）。
- **25 个 PR1 FT**：全部在测试文件中找到真实场景与码值断言，无空断言、无自指；41 个规则层业务码 fixture 诚实标注为契约信封覆盖，未冒充 PR2 规则已验证。

## 四、范围与边界

- diff 全部落在白名单：`contracts/runtime/v1/**`、`fixtures/runtime/v1/**`、`web/src/runtime/contracts/**`、`web/test/runtime/**`、`work/desktop-runtime/**`、R1 归档 review 文档、`web/package.json`（仅 scripts）、`AGENTS.md`（仅 §2 两行）。
- 既有 `web/src/learning/`、`ports/cardPort.ts`、`runtime/rules`、fakes 零改动；无 ADR 改动、无 `web/.github/` 改动、无 PR #11 docs 混入。
- R1 归档两份文件（`docs/review/p0-pr1-code-review-r1.md`、`work/desktop-runtime/l1/review-r1.json`）自 `7f00c6e` 起 diff 为空，未被篡改。
- 证据报告 `report.json/.md`：R1 处置逐项如实记录；L1 done，L2/L3/L4/L5 记 null + 原因，未假 0；无真实凭据泄漏；报告门禁数字与本轮独立实跑的 exit code、pass/fail 计数吻合（耗时随机器负载有差异）。

## 五、遗留观察（low，非阻塞）

1. **F1 schemaVersion 豁免口径**：Error / AccountRefMetadata / EvidenceRef / CapabilityProbeRequest / SyncRevision 未带 schemaVersion，豁免依据为各自字段表未列该字段，与 §5.1.1 通用规则存在文本歧义。PR2/3 联调时若这些对象作为顶层独立消息出站，再补 schemaVersion；当前 PR1 无需改动。
2. **F2 数组 undefined 归一化**：对象层 undefined 已剔除，数组内 undefined 会被 JSON.stringify 转为 null；当前实体哈希字段无触发路径，如后续出现数组标量可空语义再统一口径。

## 六、证据产物

- 报告：`/tmp/p0-pr1-review-r2/report.json`、`/tmp/p0-pr1-review-r2/report.md`
- 探针：`/tmp/p0-pr1-review-r2/verify-registry.mjs`、`/tmp/p0-pr1-review-r2/verify-guards.mjs`
- 门禁日志：`/tmp/p0-pr1-review-r2/{install,type,lint,test,test-runtime,legacy,build}.log`
- 仓库证据：`work/desktop-runtime/l1/report.json`、`work/desktop-runtime/l1/report.md`、`contracts/runtime/v1/ft-coverage-map.json`、`web/src/runtime/contracts/schemaRegistryData.ts`

VERDICT: PASS
