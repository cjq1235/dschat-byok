# P0 PR1 契约层证据报告（L1）

- 分支：`feat/runtime-p0-pr1-contracts`
- 基线 HEAD：`b7f87447d78435900afb75318f6fd3eb55deafec`
- 实现 HEAD：`b7cefb4b4d569b52cdf4fe7e9a8c892a13682bac`
- 环境：Node v22.24.0，pnpm 11.7.0；未新增依赖。
- 授权：Owner 于 2026-12-31 明确指令推进 P0 PR1–PR3 实施；本阶段全部代码位于独立新目录且不接进既有聊天/学习主路径，不违反现行 AGENTS.md §4.6 无后端/无云同步边界。

## 门禁结果

| 命令 | 基线 exit/耗时 | 最终 exit/耗时 | 结果 |
|---|---|---|---|
| `pnpm install --frozen-lockfile` | 0 / 174.14s，lockfile 未改 | — | 基线绿 |
| `pnpm type` | 0 / 7.473s | 0 / 6.954s | 绿 |
| `pnpm lint` | 0 / 3.926s，259 文件 0/0 | 0 / 3.212s，280 文件 0 warning 0 error | 绿 |
| `pnpm test` | 0 / 31.137s，443 pass / 0 fail / 56 文件 | 0 / 31.161s，485 pass / 0 fail / 69 文件 | 绿；443 + 42 = 485 公式核对一致 |
| `pnpm test:runtime` | — | 0 / 5.848s，42 pass / 0 fail / 13 文件 | 绿；根直属与 `integration/` 子目录探针均实跑 |
| `pnpm build` | 0 / 19.794s | 0 / 19.860s | 绿；`web/dist/` 未提交 |

## 契约覆盖

- Schema：37 个文件（36 实体 + `common.schema.json` 公共 defs），覆盖 §5.2–§5.11 全部 P0 DTO/实体。
- Fixture：合法样本 36；非法样本 52（契约层 11、规则层 41）；47 错误码逐码至少一条 fixture 覆盖。
- 错误码闭集：47 码全部 `retriable=false`；TS 常量与 Schema `ErrorCode` 枚举双向一致，测试反向校验通过。
- 枚举闭集：AdapterId、ownerMode、chainKind、RunEvent.kind、账号九项能力位、节点七项能力位、entityKind 六成员、29 类审计事件等均从规格提取，实现侧不自造。

## FT 归属（130 条唯一主归属）

- PR1：25 条；PR2：88 条；PR3：17 条。分组 A17 / B7 / C11 / D16 / E13 / F14 / G17 / H12 / I14 / J9。
- PR1 主归属：FT-A01、A02、A03、A04、A05、A06、A16、A17；FT-B01、B06；FT-C02、C07、C11；FT-E02、E09、E12、E13；FT-F06、F08、F11、F13；FT-H01；FT-I02、I09；FT-J09。
- 归属矩阵：`contracts/runtime/v1/ft-coverage-map.json`；完整性由 `web/test/runtime/ft-map.test.ts` 机械核对（ID 无缺无重、分组计数、14 需求闭集、47 码覆盖、ftRefs 双向一致）。

## 关键机制

- **profileHash**：排除 profileHash/createdAt/revision/extensions 及各实体自描述哈希字段；undefined 不参与；键按 Unicode code point 排序；数组保序；NaN/±Infinity 拒绝；-0 归一 0；UTF-8 紧凑 JSON；`sha256:<64hex>`。
- **秘密扫描**：字段名闭集 + sk-/Bearer/PEM 形态正则，递归拦截，未知字段位置同样命中；合法 `sha256:<64hex>` 不误杀。
- **校验优先级（唯一结论）**：malformed/超深度 → CONTRACT_MALFORMED_JSON；秘密 → SECRET_FIELD_FORBIDDEN；版本 → CONTRACT_VERSION_UNSUPPORTED；缺必填/条件必填 → CONTRACT_FIELD_MISSING；未知/跨域禁配 → CONTRACT_FIELD_UNKNOWN；枚举外 → CONTRACT_ENUM_UNKNOWN；边界/pattern/长度/数值 → CONTRACT_MALFORMED_JSON。

## 证据层级

- L1：done（42 条纯函数单测全绿）。
- L2/L3/L4/L5：null + 原因——L2 Fake Runtime/事件流/租约/重启归 PR3；L3 无头浏览器/真机截图归 PR3；L4 395 真实并发压测不在 P0；L5 vLLM 真实 GPU 未取得数据，VLLM-01 不闭环。

## 测试 glob 勘误

原 `test` 脚本 `test/*.test.ts` 不展开 `**` 子目录；按 P0 §3.1 意图勘误为 `test/*.test.ts "test/runtime/**/*.test.ts"`，并新增 `test:runtime` 仅跑 quoted 递归 glob。实跑文件清单见 `report.json` 的 `runtimeTestFiles`（13 个，含根直属与 `integration/registry.test.ts`）。

## 回退

删除 `contracts/runtime/v1`、`fixtures/runtime/v1`、`web/src/runtime/contracts`、`web/test/runtime` 与本证据目录，还原 `web/package.json` 两条 scripts 与 `AGENTS.md` §2 两行；既有业务代码无行为变化，无 DB/归档迁移。

## 已知取舍（供审核重点核对）

1. 校验器为本 PR 自实现受限 JSON Schema 子集，未引入 ajv；不支持 fancy 关键字。
2. `schemaRegistry` 经 `node:fs` 读本地契约 JSON 作为唯一事实源，不触网、不读凭据；结构扫描白名单仅 `node:fs`/`node:crypto`。
3. 41 个规则层业务码 fixture 为合法 Error 信封，契约层通过；实际映射归 PR2/PR3。
4. Anchor 跨域禁配在校验器按 §5.1.5 固化，Schema if/then 管条件必填，FT-A03/A16/J09 双重断言一致。
5. 同步 FT 中信封/实体闭集断言归 PR1，向量比较/合并/墓碑解除/队列状态机归 PR2；主归属唯一。

独立审核状态：**pending**（结论由审核员写入 `docs/review/p0-pr1-code-*`）。
