# 桌面学习工作台 R2 · P0 契约/测试/可执行性独立复审报告（R4 · 最终 delta + 回归）

## 0. 审核元信息与边界声明

| 项 | 内容 |
|---|---|
| 被审文档 | `docs/2026-12-31-desktop-learning-workbench-p0-execution-plan.md`（2051 行，下称「P0 方案」） |
| 上一轮报告 | `...-r2-p0-executability-review-r3.md`（结论 REWORK：Medium M1 + Low L1–L4） |
| 本轮任务 | 核销 R3 M1/L1–L4；delta + 回归：六成员逐字一致、130 FT 无孤立、47 码 / 15 JSON、三 walkthrough 与 master 交叉仍闭合；无影响开工问题才 PASS |
| 交叉依据 | `docs/2026-12-31-desktop-learning-workbench-master-plan.md` §14.2；`docs/decisions.md` ADR-014～024；`docs/research/desktop-learning-workbench/` 六份调研 |
| 审核身份 | 独立 P0 审核者，未参与本轮撰写；只读审核：未改被审文档、未写产品/探针/Schema 实体代码、未登录、未读凭据、未运行第三方仓库、未做 git 写操作。本报告为唯一新增文件 |
| 验收标准 | 中等工程师按文档即可无歧义独立开工闭环；Blocker/Major/影响开工的 Medium 未关闭即 REWORK；Low 非阻断可列；独立审核不等于 owner 批准 |
| 审核日期 | 2026-12-31（UTC+8） |

---

## 1. 回归脚本复核（本轮实测）

| 核验项 | 方法 | 结果 |
|---|---|---|
| JSON 代码块 | 全部 ```json 块内存 `json.loads` | **15 块全部合法**，无语法错误 |
| FT 总数与分组 | 扫描 §9.3 矩阵 | **130 条**：A17 / B7 / C11 / D16 / E13 / F14 / G17 / H12 / I14 / J9，与 §9.6 一致；编号连续无断号 / 重号 |
| 错误码闭集 | 扫描 §5.9.3 | **47 个**，无重复；分组 6+7+8+7+10+5+4=47 |
| 码 → FT 正向 | 闭集表 FT 列反查矩阵 | 闭集表 FT 全部存在于矩阵；矩阵引用的 Error 码全部在闭集内；无表外码 |
| FT → 需求反向 | 解析 §12.1（含区间展开）与矩阵差集 | **差集为空：130 条 FT 全部可反查到需求行**，无孤立 FT |
| 基线 | `git rev-parse HEAD` | `16a5036c5c5b3fc1d148ab1a61fb8ffcafa8357b`，与文档基线一致；未做写操作 |

---

## 2. R3 finding 逐条核销

### 2.1 Medium

#### M1 同步实体 `entityKind` 闭集未冻结 —— **CLOSED**

- **冻结六成员（逐字一致核验，行 1209 / 1230 / 1242 / 1256 四行）**：`LearningWorkspace`、`LearningQa`、`LearningCheckpoint`、`CardDraft`、`FlashCard`、`CardGroup`。脚本逐行比对：六成员在四处全部出现、无缺漏；其余反引号标识均为本地专属实体或 `ReviewHistory` 排除项，不构成第七成员。
- **本地专属（不入墓碑 / 队列 / 信封）**：`LearningImportBatch`、`CardInboxItem`（及其批次态）、`RunEvent`、`Evidence`，在 Tombstone / Queue / Envelope 三行规则中分别列明；`ReviewHistory` 当前仓库无独立实体 / DTO，列为 **P5 路线级待另立契约**，P0 v1 不接受、不得假造实体。
- **命名对齐契约实体**：六成员与 §5.7 `LearningCheckpoint`、§5.8 `CardDraft`、既有 `LearningWorkspace / LearningQa / FlashCard / CardGroup` 名称一致，消除上一轮 `Workspace/Draft/Checkpoint/InboxItem` 简称歧义。
- **闭集拒绝码**：四处规则均写明闭集外取值拒绝，码 `CONTRACT_ENUM_UNKNOWN`。
- **fixture 覆盖**：
  - FT-F08（行 1763）：六成员合法样本（如 `FlashCard`）+ 闭集外非法样本 `CardInboxItem / LearningImportBatch / ReviewHistory` 拒绝；
  - FT-F13（行 1768）：队列 / 信封 `entityKind` 仅接受六成员，`CardInboxItem / LearningImportBatch / RunEvent / Evidence / ReviewHistory` 闭集外样本拒绝；
  - FT-F14（行 1769）：恢复 / 墓碑只作用于六成员，闭集外样本拒绝；旧 restoreOf 对 T1、查无、类型不匹配、已取代、已清理、非活动、清理后恢复均 `RESTORE_INVALID`。
- **结论**：PR1 可据此冻结同步 Schema `enum` 与合法 / 非法 fixture，无口头补充；M1 关闭。

### 2.2 Low

| R3 编号 | 原问题 | 本轮核验 | 状态 |
|---|---|---|---|
| **L1** | §5.11.1 悬空引用 §5.11.4 | 行 1211 已改为「删除时因果向量（§5.11.3）」；向量并集 / 比较 / 裁决规则位于 §5.11.3（行 1268–1274），引用闭合 | **CLOSED** |
| **L2** | 闭集表 FT 列对称性：#9 缺 FT-D15；#18 缺 FT-D07/D11 | 行 838 #9 现为 `FT-A11、FT-H11、FT-G15、FT-D15`；行 847 #18 现为 `FT-D08、FT-D07、FT-D11`，处置说明补「在途计数未清零即要求切换 / 单 owner 并行冲突」；码均在闭集内，双向对称 | **CLOSED** |
| **L3** | 附录 B 未登记 R2 可执行性 N1–N7 映射 | 行 2012 新增「R2 可执行性 N1–N7」行：逐条对应 §12.1 / §5.3 / §6.3.1 / §5.2.1 / §3.1 / 码 #27 / §4.2，标注全部 CLOSED | **CLOSED** |
| **L4** | PR2 步骤 3 未点名节点七项位比对 | 行 1585 步骤 3 补入「节点七项基础设施位比对（Task `requiredNodeCapabilities` vs 节点 `capabilities`，闭集 `clone/build/benchmark/container/gpu/local_toolchain/local_model`，不匹配归 `NODE_CAPABILITY_MISMATCH`）」 | **CLOSED** |

---

## 3. 回归一致性核对

### 3.1 三条 walkthrough（§9.4 / §9.5，未回退）

- **主链**：Fake 环境 → Track 两角色（reader→executor）→ Evidence → Checkpoint `passed+teachable` → 显式卡 `admitted`、AI 卡进收件箱批量放行；产物 `work/desktop-runtime/l2/walkthrough/`；判据与审计留痕完整。
- **备份失败链**：Fake Backup 捕获失败 → `BACKUP_FAILED`、动作阻断、目标原状、`backup_capture` 审计 `failed`，重试达 `recorded` 才放行；产物 `chain-backup/`。
- **节点掉线链**：心跳丢失 → `LEASE_EXPIRED`；可重派类复用幂等键 `requeued` 去重；不可重派类 `hold` + 任务 `held` + `TASK_NOT_RECLAIMABLE`；备胎四环留痕、未授权不切；产物 `chain-node/`。
- 三链每步字段、状态、命令、判据、产物、回滚闭合；本轮改动未引入状态 / 码 / 产物回退。

### 3.2 跨文档核对

- **decisions.md**：ADR-020～024 标题（行 596/640/680/719/757）与 P0 §4.2 一致；020 DAG+路由、021 备份+替身、022 双轨卡、023 Windows+395+Mac、024 vLLM A/B/C；ADR 均 Proposed，落稿前规则只进规则层 Fake。
- **master plan §14.2**：14 需求 ID ↔ ADR ↔ 实体 ↔ 关键码方向与 P0 §12.1 一致；表头注明 FT 编号与错误码以 P0 §12.1 为权威，master 仅作口径索引，无冲突字段。
- **调研口径**：备份状态机 / 配额 / 本地模型 8 GiB / role·deviceKind / 节点七项位与 P0 现状一致；同步纯函数边界（向量、墓碑、队列、元数据剥离、空向量）与调研 §7.4/7.5 口径一致。
- **闭集回归**：#27 `SEQ_CONFLICT`=F07+A08；#33 `DEPENDENCY_TIMEOUT`=G05；#42 `NODE_CAPABILITY_MISMATCH`=H10；N2/N3 修复项未回退。
- **无开放枚举残留**：全文「等」字均为场景 / 前缀 / 门禁键名示例，非枚举声明；§5.11 四处 `entityKind` 已为冻结闭集。

### 3.3 其余已通过项（本轮复核未回退）

- PR1→PR2→PR3 单向依赖，路径 / 输入 / 输出 / DoD / 回退齐备；回退为纯新增域删除。
- 端口契约：`AgentRuntimePort` 七方法；`(runId, seq)` 唯一、乱序缓冲、缺口不补造、背压上限、`afterSeq` 续读。
- 安全边界：秘密字段 + 形态正则；URL 分级；凭据不进载荷 / 审计 / fixture / 日志 / 同步包；规则层零 DOM / 网络 / 存储 import；不登录、不读凭据、不跑第三方、无 git 写操作。
- 双轨准入、备份九态、节点租约八态、队列五态、异常决策表无「视情况」；L3/L4/L5 真机 / 账号 / GPU 单列 §11，未伪造成已验证结论。
- fork 纪律：只推 fork、向上游 main 发 PR、不直推 main、不自行 merge。

---

## 4. 本轮新发现问题

### 4.1 Low（非阻断）

#### L5 `CardDraft` 仅 `sealed` 可入包的规则，尚无对应 fixture / FT 断言

- **位置**：§5.11.1 行 1209：「`CardDraft`（卡片草稿，仅 `sealed` 可入包，`draft` 态不入墓碑 / 队列 / 信封）」；F 组 FT-F08/F13/F14 非法样本为本地专属实体 / `ReviewHistory`，未覆盖 `draft` 态 `CardDraft` 入包拒绝样本。
- **现状判断**：实体闭集六成员含 `CardDraft`；草稿状态门禁（`draft/sealed/confirmed`、`sealedAt` 必填）已由 FT-B06 覆盖；同步打包环节的「`draft` 态草稿不入包」裁决点未在 F 组用例中显式断言。
- **影响**：不阻断 PR1/PR2 开工；规则文字明确，纯函数实现可参照 §5.8 草稿状态机。
- **建议修复（非阻断）**：在 FT-F13 或 F08 补一条 `draft` 态 `CardDraft` 入队 / 信封 / 墓碑拒绝的 fixture，或在规则中写明该裁决点位于草稿准入 / 打包边界，与 §5.8 门禁共用状态判定。

---

## 5. 结论

R3 的 Medium M1 与 Low L1–L4 全部闭环；回归实测 15 JSON 合法、130 FT 无孤立、47 码双向闭合、三 walkthrough 与 master / ADR / 调研交叉一致。本轮仅余 1 项 Low（L5），属 fixture 覆盖补充，不构成开工猜测；未发现 Blocker / Major / 影响开工的 Medium。

VERDICT: PASS
