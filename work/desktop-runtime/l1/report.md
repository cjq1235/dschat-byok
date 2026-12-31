# P0 PR1 契约层证据报告（L1）

- 分支：`feat/runtime-p0-pr1-contracts`
- 基线 HEAD：`b7f87447d78435900afb75318f6fd3eb55deafec`
- 原实现 HEAD：`b7cefb4b4d569b52cdf4fe7e9a8c892a13682bac`
- R1 归档 HEAD：`7f00c6edb36a05b8610ca23e17cef9cc19c55df2`
- R1 返工 HEAD：`2c399c88a84b0457d5b1e9bf35f1421d93208f72`
- 审核状态：**R1 request_changes 已返工，待 R2 复审**
- 环境：Node v22.24.0，pnpm 11.7.0；未新增依赖。
- 授权：Owner 于 2026-12-31 明确指令推进 P0 PR1–PR3 实施；本阶段全部代码位于独立新目录且不接进既有聊天/学习主路径，不违反现行 AGENTS.md §4.6 无后端/无云同步边界。

## 门禁结果（返工后重跑，真实日志 `/tmp/p0-pr1-gates/`）

| 命令 | 基线 exit/耗时 | 返工后 exit/耗时 | 结果 |
|---|---|---|---|
| `pnpm install --frozen-lockfile` | 0 / 174.14s，lockfile 未改 | — | 基线绿 |
| `pnpm type` | 0 / 7.473s | 0 / 7.263s | 绿 |
| `pnpm lint` | 0 / 3.926s，259 文件 0/0 | 0 / 2.3s，282 文件 0 warning 0 error | 绿 |
| `pnpm test` | 0 / 31.137s，443 pass / 0 fail / 56 文件 | 0 / 29.978s，493 pass / 0 fail / 69 文件 | 绿；legacy 443（56 文件，单独复跑不变）+ runtime 50（13 文件）= 493 |
| `pnpm test:runtime` | — | 0 / 4.968s，50 pass / 0 fail / 13 文件 | 绿；根直属与 `integration/` 子目录探针均实跑 |
| `pnpm build` | 0 / 19.794s | 0 / 9.98s | 绿；`web/dist/` 未提交 |
| legacy 单独复跑 `node --import tsx --test test/*.test.ts` | — | 0 / 24.693s，443 pass / 0 fail / 56 文件 | 旧链路口径不变 |

runtime 测试增量：R1 前 42 条 → 本轮 50 条（+8：ft-b 空向量非法 1；profile-hash 纯 TS SHA-256 向量/非 BMP/extraExcluded 3；secret-scan 长令牌形态/URL 守卫/URL 查询串 3；registry 静态数据深度相等 1）。

## 契约覆盖

- Schema：37 个文件（36 实体 + `common.schema.json` 公共 defs），覆盖 §5.2–§5.11 全部 P0 DTO/实体。
- Fixture：合法样本 36；非法样本 67（契约层 26、规则层 41）；47 错误码逐码至少一条 fixture 覆盖。
- 错误码闭集：47 码全部 `retriable=false`；TS 常量与 Schema `ErrorCode` 枚举双向一致，测试反向校验通过。
- 枚举闭集：AdapterId、ownerMode、chainKind、RunEvent.kind、账号九项能力位、节点七项能力位、entityKind 六成员、ActionKind、29 类审计事件等均从规格提取，实现侧不自造。

## FT 归属（130 条唯一主归属）

- PR1：25 条；PR2：88 条；PR3：17 条。分组 A17 / B7 / C11 / D16 / E13 / F14 / G17 / H12 / I14 / J9。
- PR1 主归属：FT-A01、A02、A03、A04、A05、A06、A16、A17；FT-B01、B06；FT-C02、C07、C11；FT-E02、E09、E12、E13；FT-F06、F08、F11、F13；FT-H01；FT-I02、I09；FT-J09。
- 归属矩阵：`contracts/runtime/v1/ft-coverage-map.json`；完整性由 `web/test/runtime/ft-map.test.ts` 机械核对（ID 无缺无重、分组计数、14 需求闭集、47 码覆盖、ftRefs 双向一致）。

## R1 审核 17 项 findings 逐项处置

> 勘误说明：部分合法 fixture 与测试样本早期跟随了错误 Schema（`assign_`/`fallback_`/`queue_` 前缀、`ttlMs` 字段名、`inputRef` 可空等），本轮改为规格正确值。这是实现/fixture 对齐规格的勘误，**不是契约放宽**；Schema 口径与规格原表一致，断言只收紧未放宽。

| 编号 | 级别 | 规格依据 | 处置 |
|---|---|---|---|
| M1 | Medium | §5.1.2 行248；§5.10.3 行1151、1191 | RoleAssignment.id 与 Attempt.assignmentId 前缀改 `asgn_`，同步 fixture/断言。 |
| M2 | Medium | §5.1.2 行248；§5.10.3 行1163 | FallbackAttempt.id 前缀改 `fb_`。 |
| M3 | Medium | §5.1.2 行248；§5.11.2 行1240 | OfflineQueueItem.id 前缀改 `offq_`，同步 FT-F11/F13 样本。 |
| M4 | Medium | §5.10.3 行1124/1126/1127 | `dependsOn` 项改 taskKey 正则 `^[a-z0-9][a-z0-9_-]{1,40}$`；`inputRef` 提为必填非 null（string）；补缺键/null 非法 fixture。 |
| M5 | Medium | §5.6 行607；§5.8.3 行764；§5.8.1 行696 | 校验器实现 `minItems`（并补齐 `minLength` 等关键字）；eventIds / rejected.reasonCodes / ClozeState.slots 落实 `minItems:1`；空数组拒绝回归测试 + 非法 fixture。 |
| M6 | Medium | §5.1.4 行292；§5.6 行618 | 纯 TS URL 守卫：禁 userinfo、禁危险协议、host 非空；secretScan 拆分查询串套用令牌形态正则；Evidence 非敏感查询串保留；Audit 降 origin 属领域层打包前处理，契约层无 Audit URL 字段，两者不混淆。 |
| M7 | Medium | §5.1.4 行291 | 补裸 ≥32 位十六进制、含数字或 +/= 的 ≥40 位 Base64 令牌形态；`sha256:<64hex>` 不误杀；补裸 64hex/长 Base64 拒绝测试。 |
| M8 | Medium | §5.1.3 行281 | RoleRoute / Attempt 的 `fallbackChain` `maxItems` 改 50。 |
| M9 | Medium | §3/§8.2 浏览器可打包约束；§5.1.5 | 注册表去 `node:fs`：构建期脚本从磁盘 JSON 生成提交进仓库的静态 TS 注册表；profileHash 去 `node:crypto` 换纯 TS SHA-256；运行时源码零 `node:fs`/`node:crypto`/存储/DOM/网络 import；FT-C11 禁用清单收紧；集成测试回读磁盘 JSON 与静态数据深度相等。 |
| L1 | Low | §5.11.2 行1217 | Tombstone 字段名改回 `ttl`（integer|null 可选默认 null），移除 `ttlMs`。 |
| L2 | Low | §5.7 checkpoint 表；§5.1.3 行271 | `summary` 可选（默认 `""`）maxLength 500；`reasonCode` 在 denied/blocked 拒绝 null 与空串。 |
| L3 | Low | §5.1.5 行388 | 默认严格只排四键，去掉多排除的六类哈希键；自描述哈希由调用方经可选 `extraExcluded` 追加；补非 BMP 键排序测试（U+10000 vs U+E000 按 code point 序）。 |
| L4 | Low | §9.3 行1787；行1779 | FT-G13 改为「终态分离：partial/timed_out 不冒充 completed」，errorCodes 置空；ownerPr=2 不变；`DEPENDENCY_TIMEOUT` 仍由 FT-G05 承载。 |
| L5 | Low | §5.1.1 行237；§5.11.2 行1255；SyncRevision 表行1227-1233 | RunHandle/CancelAck/RunInput/ToolOwnership 补 `schemaVersion` required + properties；SyncRevision 为信封内嵌修订描述符，原表无该字段行，按内嵌子对象豁免（依据已记录）。 |
| L6 | Low | §5.10.3 行1197 | Attempt.`fallbackChain` items 改 `fb_` 前缀字符串 ID（string[]），不再引用实体 `$ref`。 |
| L7 | Low | §9.3 行1694；§5.8.1 行699 | 条件分支内 null-only 类型违例归 `CONTRACT_FIELD_UNKNOWN`；draft 带非 null sealedAt → FIELD_UNKNOWN；sealed/confirmed 缺 sealedAt → FIELD_MISSING；测试按精确码断言。 |
| L8 | Low | §5.10.2 行1093；ActionKind 闭集 | RecoveryRecord.source.ref 加 `bkr_`/`wchk_` 前缀约束；BackupRecord.triggeredBy.actionKind 复用 common `ActionKind` 闭集 enum（policy 同步 `$ref`）。 |

## 关键机制

- **profileHash**：默认排除 `profileHash`/`createdAt`/`revision`/`extensions` 四键；undefined 不参与；键按 Unicode code point 排序；数组保序；NaN/±Infinity 拒绝；-0 归一 0；UTF-8 紧凑 JSON；纯 TS SHA-256（与 `node:crypto` 已知向量交叉比对一致），`sha256:<64hex>`。实体自描述哈希字段经可选 `extraExcluded` 追加排除。
- **秘密扫描**：字段名闭集 + sk-/Bearer/PEM/长 hex/长 Base64 形态正则，递归拦截，未知字段位置同样命中；URL 查询串拆分扫描；合法 `sha256:<64hex>` 与纯字母长文本不误杀。
- **URL 守卫**：http/https 白名单；拒绝 userinfo、危险协议、空 host；非敏感查询串保留；审计/诊断 origin 降级由领域层处理。
- **校验优先级（唯一结论）**：malformed/超深度 → MALFORMED_JSON；秘密 → SECRET_FIELD_FORBIDDEN；版本 → VERSION_UNSUPPORTED；缺必填/条件必填/空向量 → FIELD_MISSING；未知/跨域禁配/条件分支 null-only 违例 → FIELD_UNKNOWN；枚举外 → ENUM_UNKNOWN；边界/pattern/长度/数值 → MALFORMED_JSON。

## 证据层级

- L1：done（50 条纯函数单测全绿，含 8 条本轮新增回归断言）。
- L2/L3/L4/L5：null + 原因——L2 Fake Runtime/事件流/租约/重启归 PR3；L3 无头浏览器/真机截图归 PR3；L4 395 真实并发压测不在 P0；L5 vLLM 真实 GPU 未取得数据，VLLM-01 不闭环。

## 测试 glob 勘误

原 `test` 脚本 `test/*.test.ts` 不展开 `**` 子目录；按 P0 §3.1 意图勘误为 `test/*.test.ts "test/runtime/**/*.test.ts"`，并新增 `test:runtime` 仅跑 quoted 递归 glob。实跑文件清单见 `report.json` 的 `runtimeTestFiles`（13 个，含根直属与 `integration/registry.test.ts`）。

## 回退

删除 `contracts/runtime/v1`、`fixtures/runtime/v1`、`web/src/runtime/contracts`、`web/test/runtime` 与本证据目录，还原 `web/package.json` 两条 scripts 与 `AGENTS.md` §2 两行；既有业务代码无行为变化，无 DB/归档迁移。

## 已知取舍（供 R2 复审重点核对）

1. 校验器为本 PR 自实现受限 JSON Schema 子集，未引入 ajv；不支持 fancy 关键字。
2. 静态注册表由构建期脚本 `generate-registry.mjs` 从磁盘 JSON 生成并提交；运行时源码零 `node:fs`/`node:crypto`；脚本仅开发/构建期执行，不进浏览器打包产物。
3. 41 个规则层业务码 fixture 为合法 Error 信封，契约层通过；实际映射归 PR2/PR3。
4. Anchor 跨域禁配在校验器按 §5.1.5 固化，Schema if/then 管条件必填，FT-A03/A16/J09 双重断言一致。
5. 同步 FT 中信封/实体闭集断言归 PR1，向量比较/合并/墓碑解除/队列状态机归 PR2；主归属唯一。
6. schemaVersion 豁免口径：Error 信封、AccountRefMetadata/EvidenceRef/CapabilityProbeRequest、内嵌 SyncRevision 按原表字段表未列该字段豁免；如 R2 复审要求统一，再按复审结论补。

独立审核状态：**R1 request_changes 已返工，待 R2 复审**（R1 归档报告 `docs/review/p0-pr1-code-review-r1.md`、`work/desktop-runtime/l1/review-r1.json` 未改动）。

## 独立审核最终结论（R2 PASS）

- R1：request_changes（9 Medium + 8 Low），报告 `docs/review/p0-pr1-code-review-r1.md`；实现者已完成 17 项返工。
- R2：独立审核者复跑全部门禁并逐项复核通过，verdict=pass，被审代码/证据 commit 为 `c2df1b49e5d1949a1d1f5a92b5d2400d09c56107`；本段与 R2 报告归档仅追加/更新审核记录文件，未改运行时代码或测试。
- R2 非阻断记录：F1 schemaVersion 字段表豁免歧义（若作顶层消息出站再补）；F2 数组内 undefined 序列化边界（当前无触发路径）。
