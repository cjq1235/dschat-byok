# 自主执行与备份回滚设计契约研究（桌面学习工作台 · 执行节点 / 配对 / 租约 / 备份 / 恢复）

> 调研日期：2026-12-31（Asia/Shanghai，UTC+8）
> 调研性质：**设计契约研究文档，不是实施方案，更不是已实施功能**。本轮未写产品代码、未写探针代码、未创建任何 JSON Schema 实体文件、未运行任何第三方仓库代码、未真实登录任何系统、未读取或打印任何凭据、未做任何 git 写操作（无 add / commit / push / PR / merge）；最终交付的 git 状态由组织者在交付前实测确认。
> 任务边界：本文只固化用户已拍板需求对应的 P0 契约候选（实体字段、状态机、动作分类、前置门禁、配额/清理/冲突、掉线与孤儿恢复、DAG 顺序、Fake 测试场景与证据分层）；不落地代码、不选型第三方运行时、不把任何待探针项写成已证实。
> 证据口径：本工程既有事实（实体、ADR、既有门禁、既有脱敏与路径纪律）以仓库内文件为准；凡涉及第三方平台能力、传输协议、快照/加密存储机制的内容，**没有官方一手来源支撑的一律不写成事实**，统一进入 §13「未知 / 待探针」清单。
> 措辞约定：
> - **【既有事实】**：仓库内已存在的实体、ADR 结论、既有门禁与纪律（锚点见 §1）。
> - **【我们的设计决策】**：本轮用户已拍板、待落地 ADR 与 P0 探针兑现的新口径；在对应 ADR 立项生效前均为预案。
> - **【未知 / 待探针】**：官方页面未说明或未在目标机实测，不得推断，列入 §13。

---

## 0. 设计输入（用户已拍板，非调研结论）

以下口径来自任务设定，约束本文全部契约；不来自外部官方文档，也不作为外部事实引用。

### 0.1 设备与角色

- **Windows 笔记本为主前台**：双击安装开箱即用，尽量不配环境、不敲命令。
- **AMD Ryzen AI Max+395 + 128GB 机器为可恢复远程执行节点**：App 内一键配对；克隆 / 编译 / 压测等任务自动派发；用户不敲 SSH；前台合盖 / 离开不中断。
- **MacBook Air M3 只预留 node / controller 兼容位**，不列当前验收范围。
- **角色与设备类型解耦**：Windows UI 可带一个轻量本地节点；同一设备可同时承担编排与执行。
- 本文不承诺远程节点的真实硬件表现；硬件相关能力在 L4/L5 真机验收前一律标待验证。

### 0.2 自动化口径

- 自动化选 **C 长链自动执行**：计划 → 备份前置 → 派发执行 → 结算回注全自动，用户最后看结果报告。
- **3E 口径**：只要回滚兜得住，高风险动作也先干后报告、不逐项弹窗；但 §0.3 四条硬规则不可打断。
- 「先干后报告」的成立前提是回滚兜底已就位（备份 / 检查点 + 恢复通路可用）；兜底不就位时按 fail-closed 阻断，而不是先干后报。

### 0.3 四条不可打断的硬规则

1. **破坏性动作前自动备份**：所有物理可恢复破坏动作前自动做单份滚动物理备份；工作区外覆盖 / 删除先物理复制目标（**含未跟踪私人文件**）到 App 私有备份区，默认只留一份有效滚动副本，支持一键原样恢复；工作区内代码用 Git 基线 / 轻量检查点 + 未跟踪文件清单，精准移除本轮新增、不误删旧未跟踪文件；环境 / 系统配置优先由 App 管理 WSL2 / 容器并做环境快照，确需改宿主先导出原副本。
2. **不可撤销外发动作自动收敛**：公网上传不可撤销，不弹窗；自动改走预设私有备份仓库 / 草稿分支 / 本地归档；外发扫描剔除密钥；不自动公开发布；超额扣费 / 云 GPU 按预设预算 + TTL 控制，触顶自动切已授权备胎 / 本地 / 跳过，并并列未完成尾巴。**备份不能撤回泄露 / 扣费**：已发生的外发与扣费不在回滚承诺内。
3. **配额 / 过期 / 冲突 / 安全边界**：单份外部滚动副本与工作区多轻量检查点不冲突；设计配额与过期清理；备份失败 fail-closed、不得破坏目标；防路径穿越 / 符号链接越界；秘密备份的访问 / 清理 / 加密边界单列；恢复须可演练。
4. **本地陪练模型默认不下载**：显式开启后才后台下载 / 校验 / 展示进度；可做洗日志粗筛等简单批量；未开启不阻塞主链路。

### 0.4 与既有计划的承接关系

- 承接 `docs/2026-12-31-desktop-learning-workbench-master-plan.md`（下称「Master Plan」）§5 拓扑、§7.5 本地 / 远程边界、§8 仲裁、§11 安全、§13.5 验收分层；
- 承接 `docs/2026-12-31-desktop-learning-workbench-p0-execution-plan.md`（下称「P0 方案」）§5.1 全局契约约定、§6 Fake 测试矩阵编号风格、§9 验收退出条件、§11 待验证清单；
- 本文新增实体与既有 `RunEvent / Evidence / LearningCheckpoint / CardDraft / AuditEvent` 同构：本地稳定 ID、epoch ms 时间、sha256 哈希、本地单调 `revision`、幂等键、`additionalProperties: false` 严格 Schema、唯一前向扩展位 `extensions`、秘密字段禁区。

### 0.5 默认值口径（助手权衡选定，实机可调）

- 本文涉及的配额、TTL、配对模型、重派范围、备胎顺序、容量上限等默认值，由助手按自用场景权衡选定，**不再作为开工阻塞项**；真机可按实测水位调整，但不改变安全语义（fail-closed、秘密禁区、私有落点、不自动公开发布、不自动漂移通道）。
- 所有默认值在 L1 Fake 测试中以断言固化（§10）：阈值可调，断言随默认值冻结，不得在测试中写成「视配置而定」。
- 具体模型、第三方产品与传输机制仍未选定，按 §13 待探针处理；本文不替其背书。

---

## 1. 既有事实锚点（本文复用，不另起炉灶）

| 既有事实 | 锚点位置 | 本文沿用方式 |
|---|---|---|
| 桌面形态：Tauri 2 薄壳 + 独立本地 Go Learning Runtime（侧车）；壳零业务规则；Runtime 是本地进程，不构成后端 | ADR-014 结论 1–3；Master Plan §5.1 | 多节点配对 / 租约 / 备份编排归 Runtime；壳仍只做窗口、生命周期与系统集成，不承载业务规则 |
| 凭据隔离：Runtime 不读聊天 BYOK Key；学习 / Runtime 出站凭据、配置、缓存与聊天通道互不读写；秘密留官方配置 / 钥匙串 | ADR-015；Master Plan §7.2；P0 方案 §8.1 | 节点凭据、配对秘密、远程主机私钥同属隔离边界；不读聊天凭据；不跨通道复用 |
| 工具 / 通道单 owner、显式归属、错误不自动迁移；401/403/进程丢失转 `OWNER_BLOCKED`；超时 / 通道不可用保 owner；退出阻塞须人工确认 | ADR-016；Master Plan §8 | 节点失败、租约孤儿回收与备胎切换不得构成对 owner / Provider / 通道的自动漂移；预设授权备胎链须显式登记 |
| 路径纪律：resolve + 归一化后校验仍在受控根内；拒绝 `..`、符号链接越界、绝对路径越界；命令白名单 + 结构体参数，无 `sh -c` 拼接 | Master Plan §7.5；P0 方案 FT-C01 ~ C05、C11 | 备份目标、恢复目标、节点任务参数全部复用同一套路径 / 命令校验 |
| 秘密禁区：Key / Token / 私钥 / Cookie / 额外头值永不进消息载荷、审计、fixture、日志、同步包；命中即拒 `SECRET_FIELD_FORBIDDEN` | P0 方案 §5.1.4、FT-C08 | 备份实体、配对记录、租约记录、恢复报告同口径脱敏；备份内容本身不进事件正文 |
| 契约通用约定：`schemaVersion`、ID 前缀正则、epoch ms、`sha256:<64hex>`、`revision≥1`、幂等键、深度 32 / 缓冲 / 长度上限、`extensions` 唯一扩展位 | P0 方案 §5.1.1 ~ §5.1.5 | 本文新实体直接沿用；ID 前缀见 §3 各实体 |
| 失败零写入 / 批次原子：门禁拒绝、AI 失败、所有权阻塞均不产生半套下游实体；批次失败整批回滚 | ADR-012 决策 2；P0 方案 FT-E10、FT-F09 | 备份 / 检查点未就位不产生执行记录；回滚批次不留半套状态 |
| 软删可恢复、来源级联、幂等查重 | 既有 `KvPort/SessionPort/CardPort` 锚点；ADR-008 | 备份区 / 检查点 / 恢复记录的删除走同一软删纪律，不物理直删 |
| 远程通道：SSH 白名单清单；主机密钥指纹核验不可关闭，不关闭 `StrictHostKeyChecking`；远端脚本 / 参数由 Runtime 生成，前端不指定远端命令；脚本内容与模型名走受控枚举 | ADR-019 结论 3；Master Plan §7.5 | 本文「App 内一键配对、不敲 SSH」是交互层封装；底层传输与主机核验原则待探针承接，不关闭主机校验 |
| 证据分层：代码完成 / 纯函数单测 / 本地 Fake 探针 / 无头冒烟 / 真实模型 / 真实 CLI / 桌面实机 / GPU 实测分开标注；沙箱不顶替真机 | AGENTS.md §4 约束 5；Master Plan §13.5；P0 方案 §6 层级 L1–L5 | 本文 §10 测试矩阵按同一分层编号 |

---

## 2. 设备拓扑与角色解耦（契约候选）

### 2.1 角色与设备类型分离

**【我们的设计决策】** 角色（role）描述「在编排中承担什么职责」，设备类型（deviceKind）描述「在哪种硬件 / 系统上」；两者独立登记，不互相推断。

| 维度 | 取值闭集（候选） | 说明 |
|---|---|---|
| `role` | `controller`（编排：配对登记、DAG、租约、配额、审计、报告）/ `node`（执行：克隆 / 编译 / 压测等受控任务）/ `controller_and_node`（同机共置：Windows 主前台带轻量本地节点） | 一台设备可同时是 controller 与 node；role 变更须重新登记能力与配对状态 |
| `deviceKind` | `windows_primary`（主前台）/ `remote_exec_node`（远程执行节点）/ `local_sidecar`（本机轻量节点，预留）/ `macos_air_m3`（仅预留兼容位，不列当前验收） | deviceKind 不决定 role；MacBook 条目只占字段位，不进 P0 验收用例 |

### 2.2 拓扑边界（承接 ADR-014 / ADR-015）

- 编排状态（DAG、租约、备份记录、配额台账）归 controller 侧 Runtime；学习实体编排（Evidence / Checkpoint / Draft / Card）仍独占于 DeepChat/Web 侧，节点不回注文件二进制与 Shell 原始输出。
- 节点之间不直连学习存储；节点回注仅限归一化摘录、路径引用与扫描元数据（沿用 Master Plan §5.1 Runtime 边界）。
- 远程节点是**用户自有设备**；本轮不引入自建服务端、中继云、账号体系或服务端留存（承接 ADR-002 / AGENTS.md §4 约束 6）。若未来需要跨网中继或云节点，属另案 ADR 批准范围，不在本设计默认落地。

### 2.3 角色解耦下的兼容位

- `macos_air_m3` 在 `ExecutionNode`（§3.4）中只保留 `deviceKind`、`role`、能力位与状态字段位，字段标 `reserved`；不写 macOS 专属能力结论，不安排真机验收。
- `local_sidecar` 为 Windows 主前台共置轻量节点预留；其能力位、资源声明与远程节点同构，便于后续替换。

---

## 3. 实体契约字段表（可直接转 P0 Schema）

> 通用约定沿用 P0 方案 §5.1：每条实体带 `schemaVersion`（候选 `"runtime/v1"`）；ID 前缀正则 `^<prefix>[0-9A-Za-z]{8,}$`；时间为 epoch ms 整数；哈希为 `sha256:<64hex>`；`revision≥1` 本地单调递增；可选秘密字段永不定义；顶层 `additionalProperties: false`，唯一例外为可选 `extensions`（整体透传、不解析、领域层忽略）。下列字段表中「引用」均为 ID 句柄，不携带正文。
>
> 本文新增 ID 前缀候选：`bkr_`（BackupRecord）、`wchk_`（WorkspaceCheckpoint）、`pol_`（IrreversibleActionPolicy）、`node_`（ExecutionNode）、`pair_`（NodePairing）、`lease_`（NodeLease）、`rec_`（RecoveryRecord）。

### 3.1 BackupRecord（物理滚动备份记录）

**用途**：工作区外覆盖 / 删除目标、环境 / 宿主配置变更前的物理备份；App 私有备份区内的单份滚动物理副本；一键原样恢复。

| 字段 | 类型 / 取值 | 说明与不变量 |
|---|---|---|
| `id` | `bkr_` 前缀 | 一经生成不可变。 |
| `runId` | `run_` 引用 | 所属运行 / DAG 任务；跨实体溯源锚点。 |
| `kind` | 闭集 `out_of_workspace_physical` / `env_config_export` | 前者为工作区外文件 / 目录物理复制；后者为环境 / 系统配置原副本导出。工作区内代码变更不走本实体（走 §3.2）。 |
| `target` | 对象 `{ kind: 'file'\|'dir'\|'worktree'\|'env_config'\|'host_config', path?, hostRef? }` | 目标锚点；`path` 须 resolve + 归一化后仍在允许范围内；不含秘密；`hostRef` 为节点引用句柄。 |
| `sourceSnapshot` | 对象 `{ resolvedPath, isSymlink, linkTarget?, sizeBytes, mtimeMs?, hash? }` | 复制前记录目标现场；符号链接记录链接指向本身，**不跟随越界**；`hash` 为目标内容或配置导出的归一化哈希。 |
| `backupLocation` | 对象 `{ areaId, relativePath, contentHash }` | App 私有**本地**备份区内相对句柄；默认不纳入系统备份 / 云同步（§6.4）；不记录备份区绝对路径；`contentHash` 供恢复后校验。 |
| `coverage` | 对象 `{ pathsAdded[], pathsOverwritten[], pathsDeleted[], untrackedIncluded[] }` | 本轮动作范围清单；`untrackedIncluded` 列出被一并复制的未跟踪私人文件（仅相对路径 + 哈希，正文不进实体）。 |
| `status` | 状态机枚举，见 §4.1 | `pending / capturing / recorded / capture_failed / restoring / restored / restore_failed / superseded / cleaned`。 |
| `retention` | 对象 `{ slot: 'rolling', generation, supersedes: bkr_\|null, expiresAt: EpochMs\|null }` | 滚动槽位；新副本 `recorded` 后旧有效副本记 `supersedes` 指向并进入过期清理；按 `target` 维度同一时刻有效滚动副本默认一份；配额与 TTL 默认值见 §6.2。 |
| `failure` | 对象 `{ reasonCode, detail?, capturedAt? }` \| null | 备份失败原因；`detail` 脱敏、截断（沿用 §11.2 脱敏口径）。 |
| `restoreRef` | `rec_` 引用 \| null | 最近一次恢复动作的 RecoveryRecord。 |
| `triggeredBy` | 对象 `{ actionKind, policyRef?: pol_, trigger: 'auto_prerun'\|'manual' }` | 备份触发来源；自动前置备份挂策略记录。 |
| `sourceHash` / `contentHash` | `Sha256Hash` | 现场快照哈希 / 备份内容哈希；内容变动哈希必变。 |
| `revision` | 整数 ≥1 | 本地单调。 |
| `capturedAt` / `recordedAt` / `expiresAt` | EpochMs \| null | 捕获 / 落盘 / 过期时间；时间捕获后不可被后续记录覆盖。 |
| `extensions` | 对象 | 前向扩展唯一通道。 |

**不变量**：
- 备份未达到 `recorded`（或 `capture_failed`）前，禁止执行对应破坏性动作；`capture_failed` 按 fail-closed 阻断动作，目标不被改动。
- 备份区位于 App 私有根内；任何目标路径 resolve 后越界、符号链接越界、`..` 穿越一律拒绝（沿用 FT-C01 ~ C03 错误码位）。
- 备份实体不存秘密、不存目标原始报文；备份内容访问边界见 §6.4。
- 滚动淘汰只作用于 `superseded` / `expiresAt` 到期的非活动副本；**至少保留当前有效副本**，不得为腾配额删除仍可恢复在用的副本；淘汰顺序、配额默认值与耗尽处置见 §6.2。

### 3.2 WorkspaceCheckpoint（工作区轻量检查点）

**用途**：工作区内代码变更的 Git 基线 / 轻量检查点 + 未跟踪文件清单；回滚时精准移除本轮新增，保留旧未跟踪文件。

| 字段 | 类型 / 取值 | 说明与不变量 |
|---|---|---|
| `id` | `wchk_` 前缀 | 一经生成不可变。 |
| `workspaceId` / `runId` | 字符串 / `run_` 引用 | 归属工作区与运行。 |
| `baseline` | 对象 `{ gitRef?, baselineCommitHash?, detached? }` | Git 基线引用（本地 ref / 提交哈希）；不记远端 URL 与凭据。 |
| `oldUntrackedManifest` | 数组 `[{ relPath, hash, sizeBytes }]` | 本轮开始前已存在的旧未跟踪文件清单；回滚时这些条目**一律保留**。 |
| `additions` | 数组 `[{ relPath, hash, sizeBytes }]` | 本轮新增文件 / 目录清单；回滚时仅移除本清单内条目。 |
| `overwrites` | 数组 `[{ relPath, previousHash, backupRef?: bkr_ }]` | 被覆盖的跟踪文件；必要时挂外部物理备份引用（跨实体）。 |
| `status` | 状态机枚举，见 §4.2 | `created / committed / prunable / pruned / reverted`。 |
| `revertPlan` | 对象 `{ removeNewUntracked: relPath[], restoreTracked: 'git_reset'\|'git_stash_pop'\|null, preserveOldUntracked: relPath[] }` | 回滚计划：移除本轮新增；跟踪文件回基线；旧未跟踪文件保留清单。 |
| `parentCheckpointId` | `wchk_` \| null | 同工作区检查点链；链式可追溯。 |
| `revision` / 哈希 / 时间 | 同通用约定 | `baselineHash`、`manifestHash`；`committedAt` / `prunedAt`。 |
| `extensions` | 对象 | 前向扩展唯一通道。 |

**不变量**：
- 回滚判定以 `additions` 与 `oldUntrackedManifest` 的差集为准；清单外条目（含旧未跟踪文件）不得被删除或覆盖。
- 检查点为轻量清单，不复制二进制内容；大产物 / 构建缓存不进清单哈希（容量实测水位待探针，§13）；份数 / 总量 / TTL 默认值见 §6.2。
- 工作区内检查点与 §3.1 外部滚动备份互不冲突：前者服务工作区代码精准回滚，后者服务工作区外物理目标与配置原副本（硬规则 3）。

### 3.3 IrreversibleActionPolicy（不可撤销动作策略裁决）

**用途**：公网上传 / 发布 / 付费 / 云 GPU 等不可撤销动作的前置裁决；默认收敛到预设私有落点；预算 + TTL 控制；触顶按预设授权备胎链处置；产出未完成尾巴。

| 字段 | 类型 / 取值 | 说明与不变量 |
|---|---|---|
| `id` | `pol_` 前缀 | 一经生成不可变。 |
| `runId` / `actionKind` | `run_` / 闭集枚举 | `actionKind` 候选：`public_upload` / `publish_release` / `external_pr` / `paid_api_call` / `cloud_gpu_alloc` / `dependency_install` / `container_pull`；闭集外拒绝。 |
| `policyMode` | 闭集 `auto_exec` | C 长链自动执行；配套 `rollbackRequired: bool`（回滚兜底是否就位）。 |
| `rollbackGate` | 对象 `{ backupRef?: bkr_, checkpointRef?: wchk_, rollbackReady: bool }` | 回滚兜底前置；`rollbackReady=false` 时高风险动作按 fail-closed 阻断，不先干后报。 |
| `redirectTarget` | 对象 `{ kind: 'private_repo'\|'draft_branch'\|'local_archive', ref?, path? }` | 预设私有落点；策略中不得配置公开落点；`ref` 为分支 / 归档句柄。 |
| `outboundScan` | 对象 `{ secretScrubbing: true, secretHits[], sanitized: bool, scannedAt }` | 外发前扫描记录；命中秘密形态即阻断（`SECRET_FIELD_FORBIDDEN`）；命中清单只记类型与位置，不记正文。 |
| `budget` | 对象 `{ quotaAmount?, quotaUnit, ttlMs?, spendCapReached: bool, estimatedCostRef? }` | 预设预算与 TTL；超额 / 过期即触顶；不自动产生新费用通道；额度与 TTL 由用户预授权项携带，本文不设通用扣费默认值。 |
| `fallbackChain` | 数组 `[{ kind: 'same_role_alt'\|'declared_cheap_api'\|'local'\|'skip', ref? }]` | **只遍历用户预授权列表**，运行中不得自动添加新备胎；默认顺序：同角色订阅备胎（`same_role_alt`）→ 已声明便宜 API（`declared_cheap_api`）→ 本地（`local`，若已开启）→ `skip`；触顶后按序处置，全部不可用则 `skip` 并入尾巴。 |
| `decision` | 闭集 `ALLOWED_AUTO` / `REDIRECTED_PRIVATE` / `BUDGET_BLOCKED` / `DEFERRED_REPORT` | 裁决结果；`REDIRECTED_PRIVATE` 表示公开上传被改道私有落点；`BUDGET_BLOCKED` 触顶阻断；`DEFERRED_REPORT` 转人工 / 尾巴报告。 |
| `exposure` | 对象 `{ public: false, published: false }` | 不变量：策略记录默认公开 / 发布位均为 false；自动路径不得置 true。 |
| `tail` | 数组 `[{ item, reasonCode, disposition: 'fallback'\|'local'\|'skipped' }]` | 未完成尾巴：被备胎替代、回落本地或跳过的项；随最终报告并列呈现。 |
| `reasonCode` | 字符串 \| null | 裁决 / 阻断原因码，对齐既有 Eligibility / 仲裁口径。 |
| `revision` / 幂等键 / 时间 | 同通用约定 | `idempotencyKey` 沿用 `learning:<workspace>:<qa>:<r>:<hash>` 前缀规则；`evaluatedAt`。 |
| `extensions` | 对象 | 前向扩展唯一通道。 |

**不变量**：
- 未在 `fallbackChain` / `redirectTarget` 中显式预设授权的公开落点、发布动作，不得自动执行；默认改道私有或阻断。
- `fallbackChain` 在策略生成时冻结，运行中不得追加未授权备胎；`local` 项仅在本地能力已开启时可达，否则跳下一项。
- 外发载荷命中秘密形态 → 阻断，不落盘、不进 fixture、不进日志。
- **备份不能撤回泄露 / 扣费**：本策略只承诺动作前收敛与预算兜底；已发生的不可撤销外发与扣费不在回滚范围内（硬规则 2）。
- 预算触顶后的备胎切换是**预设授权范围内**的回落，不构成对工具 owner / Provider / 通道的自动漂移（对齐 ADR-016，见 §12）。

### 3.4 ExecutionNode（执行节点登记）

**用途**：controller / node 角色登记、能力位、资源声明、在线与孤儿状态。

| 字段 | 类型 / 取值 | 说明与不变量 |
|---|---|---|
| `id` | `node_` 前缀 | 一经生成不可变。 |
| `deviceKind` | 闭集 `windows_primary` / `remote_exec_node` / `local_sidecar` / `macos_air_m3` | 见 §2.1；`macos_air_m3` 字段 reserved，不列当前验收。 |
| `role` | 闭集 `controller` / `node` / `controller_and_node` | 与 `deviceKind` 解耦；role 变更须重新登记。 |
| `alias` / `hostRef` | 字符串 \| null | 人读别名；不含秘密；主机句柄。 |
| `capabilities` | 布尔位集合 | 候选位：`clone` / `build` / `benchmark` / `container` / `gpu` / `local_toolchain` / `local_model`；三源交集裁决口径沿用 ADR-016（画像请求 ∩ 账号允许 ∩ 探针 `supported===true`）；未探测项记 `unknown`，不写成 `false`。 |
| `resourceDecl` | 对象 `{ cpuArch?, gpuModel?, memBytes?, diskBytes? }` | 节点自报资源声明；探针实测值另记，不覆盖声明。 |
| `pairingRef` | `pair_` 引用 \| null | 当前配对记录；未配对节点不接任务。 |
| `status` | 状态机枚举，见 §4.4 | `registered / online / offline / orphaned / decommissioned`。 |
| `health` | 对象 `{ lastHeartbeatAt, activeLeaseCount, probeReportRef? }` | 心跳与在途租约计数；探针报告引用句柄。 |
| `osRef` / `appVersion` / `schemaVersion` | 字符串 | 系统 / 应用版本 / 契约版本；版本协商沿用 P0 方案 §5.1.1。 |
| `revision` / 时间 | 同通用约定 | `registeredAt` / `lastSeenAt`。 |
| `extensions` | 对象 | 前向扩展唯一通道。 |

### 3.5 NodePairing（节点配对记录）

**用途**：App 内一键配对的一次性登记、信任锚与状态机；用户不敲 SSH、不手填主机凭据。

| 字段 | 类型 / 取值 | 说明与不变量 |
|---|---|---|
| `id` | `pair_` 前缀 | 一经生成不可变。 |
| `initiator` | 对象 `{ side: 'controller'\|'node', nodeRef? }` | 发起方与对端句柄。 |
| `status` | 状态机枚举，见 §4.5 | `initiated / awaiting_confirm / paired / pairing_rejected / pairing_expired / revoked`。 |
| `pairingSecretRef` | 对象 \| null | 短时一次性配对码的**指纹句柄**；配对码一次性、短时效，明文不存、不进审计 / 日志 / fixture（秘密禁区）。 |
| `trustAnchor` | 对象 `{ deviceFingerprint, peerDeviceFingerprint, hostKeyFingerprint? }` | 双向设备指纹 + 主机指纹 pinning：controller 与节点互记设备指纹，主机密钥指纹按 ADR-019 核验；任一指纹不匹配拒绝配对，不降级「首次信任」。 |
| `sessionKeyState` | 对象 `{ persisted: false, storageKind?: 'ephemeral' }` | 默认会话密钥**不以明文持久化**；落盘形态 / 密钥保管强度待探针（§13），证实前按残余风险登记。 |
| `transport` | 对象 `{ kind: 'local'\|'lan'\|'tunnel', transportKind? }` | 通道形态；**具体传输选型待探针**（§13），P0 不写死协议。 |
| `permissions` | 受控枚举白名单 | 配对后允许节点执行的能力 / 命令位闭集；最小权限原则。 |
| `expiresAt` / `pairedAt` / `confirmedAt` / `revokedAt` | EpochMs \| null | 配对码短时效过期 / 配对生效 / 确认 / 撤销时间；配对可显式撤销（§4.5）。 |
| `revokeReason` | 字符串 \| null | 撤销原因码。 |
| `revision` | 整数 ≥1 | 本地单调。 |
| `extensions` | 对象 | 前向扩展唯一通道。 |

**不变量**：
- 配对过程不读取、不转发聊天 BYOK 凭据；节点凭据独立存储，与聊天通道隔离（ADR-015）。
- 默认配对模型：短时一次性配对码 + 双向设备指纹 / 主机指纹 pinning；配对可显式撤销；会话密钥默认不以明文持久化。
- 配对会话超时未确认 → `pairing_expired`；须重新发起，不沿用旧凭据。
- 撤销后旧 `pairingRef` 立即失效；在途租约按 §4.6 / §7 孤儿口径处置。

### 3.6 NodeLease（节点租约）

**用途**：DAG 任务向节点的受控派发、租约期心跳、孤儿回收与幂等重派。

| 字段 | 类型 / 取值 | 说明与不变量 |
|---|---|---|
| `id` | `lease_` 前缀 | 一经生成不可变。 |
| `nodeRef` | `node_` 引用 | 承租节点。 |
| `dagId` / `runId` / `taskId` | 字符串 / `run_` 引用 | 所属 DAG、运行与任务。 |
| `status` | 状态机枚举，见 §4.6 | `proposed / leased / running / released / expired / revoked / requeued / hold`。 |
| `payloadRef` | 对象 `{ kind, ref }` | 任务规格引用；命令位 / 参数位走受控枚举与结构体，自由文本不进命令 / 路径拼接（沿用 FT-C04 / C05 / C11）。 |
| `heartbeat` | 对象 `{ lastBeatAt, leaseTimeoutMs, heartbeatIntervalMs }` | 心跳时限与间隔；超时按孤儿口径处置。 |
| `acquiredAt` / `expiresAt` / `releasedAt` | EpochMs \| null | 租约取得 / 到期 / 释放时间。 |
| `taskClass` | 闭集 `idempotent_read` / `build_test` / `non_idempotent_write` / `deploy` / `paid` / `public_net` | 任务可恢复性分类；分类裁决为纯函数（§10 FT-BK10）。 |
| `orphanPolicy` | 对象 `{ reclaimable: bool, onExpire: 'requeue'\|'hold' }` | 租约失效后是否可重派。**默认仅 `idempotent_read` / `build_test` 可 `reclaimable`**；`non_idempotent_write` / `deploy` / `paid` / `public_net` 默认 `hold`，不自动重派。 |
| `idempotencyKey` | 字符串 | 重派幂等键；同键命中既有租约 / 结果复用，不产生重复任务。 |
| `fallbackNodeRef` | `node_` \| null | 预设备胎节点（须在策略授权链内）；非自动漂移通道。 |
| `resultRef` / `tail` | 引用 / 数组 | 执行结果句柄；未完成尾巴（同 §3.3 `tail` 结构）。 |
| `revision` | 整数 ≥1 | 本地单调。 |
| `extensions` | 对象 | 前向扩展唯一通道。 |

**不变量**：
- 一 lease 一 node 一 run；同一 run 并发租约互斥（owner 仲裁扩展位，冲突拒绝本次派发、状态不变）。
- 节点掉线 / 租约超时 → `expired` / `orphaned`；任务仅在 `reclaimable=true` 且幂等可重入、能力匹配、预算内时重派；否则 `hold` 并入尾巴报告。
- `non_idempotent_write` / `deploy` / `paid` / `public_net` 类任务一律不进入自动重派，只 `hold`；重派范围不得在运行中放宽。
- 掉线期间不向该节点续发新任务。

### 3.7 RecoveryRecord（恢复动作记录）

**用途**：从备份 / 检查点回滚或手动恢复的全过程记录、冲突处置与恢复后校验证据。

| 字段 | 类型 / 取值 | 说明与不变量 |
|---|---|---|
| `id` | `rec_` 前缀 | 一经生成不可变。 |
| `source` | 对象 `{ kind: 'backup'\|'checkpoint', ref: bkr_\|wchk_ }` | 恢复来源。 |
| `trigger` | 对象 `{ reason: 'rollback'\|'manual_restore'\|'orphan_reclaim'\|'action_failure' }` | 触发原因闭集。 |
| `target` | 同 §3.1 `target` 结构 | 恢复目标锚点。 |
| `plan` | 对象 `{ stepsRef?, preserveList: relPath[] }` | 恢复步骤引用；须保留条目清单（旧未跟踪文件等）。 |
| `conflict` | 对象 `{ conflictKind: 'target_drift'\|'symlink_changed'\|'permission'\|'path_missing'\|'unknown_change', detail?, resolution: 'abort'\|'preserve'\|'explicit_confirm' }` \| null | 恢复冲突分类与处置；`unknown_change` 指目标现场存在快照外改动。 |
| `status` | 状态机枚举，见 §4.7 | `planned / verifying / applied / failed / conflicted`。 |
| `verifiedAt` / `appliedAt` | EpochMs \| null | 校验 / 落盘时间。 |
| `evidenceRef` | 引用 \| null | 恢复后校验证据（哈希对照 / 探针结果句柄）；证据分层标注。 |
| `restoreReport` | 对象 `{ summary, tail? }` | 给用户的脱敏恢复报告；不含秘密、绝对路径细节与原始报文。 |
| `revision` | 整数 ≥1 | 本地单调。 |
| `extensions` | 对象 | 前向扩展唯一通道。 |

**不变量**：
- 恢复前校验目标现场与快照哈希；漂移 / 未知改动不静默覆盖；冲突转 `explicit_confirm` 或 `abort`。
- 恢复动作本身追加 AuditEvent；恢复演练（手动 / 定期）单独留痕，证据分层标注。
- 恢复只动清单内目标；`preserveList` 条目不被回滚覆盖。

---

## 4. 状态机建议（纯函数可测）

> 与 ADR-016 仲裁状态机同口径：给定当前状态 + 事件类型 + 就绪标志 + 显式操作标志，输出唯一下一状态与 reasonCode；判定为纯函数，可在 Node 下单测。下列终态与迁移约束为契约候选，落地 Schema 时补 `if/then` 与闭集枚举。

### 4.1 BackupRecord

`pending → capturing → recorded`；`capturing → capture_failed`（终态，不产出可恢复副本）；`recorded → restoring → restored`；`restoring → restore_failed`；`recorded → superseded → cleaned`；`restored / restore_failed` 后可再入 `restoring`（新一次恢复动作）。

- `capture_failed` 不得触发对应破坏性动作（fail-closed）。
- `superseded` 副本在清理前仍可恢复；`cleaned` 后只能新建副本记录。
- 迁移拒绝：`capture_failed → recorded` 不允许；`pending → recorded` 不允许（必须经 `capturing`）。

### 4.2 WorkspaceCheckpoint

`created → committed → prunable → pruned`；`committed → reverted`（经 RecoveryRecord）；`reverted` 为终态语义，检查点本身留痕不删。

- 未 `committed` 的检查点不得作为回滚来源。
- `prunable` 进入配额淘汰候选；`pruned` 后清单内容不可恢复，只能新建检查点。

### 4.3 IrreversibleActionPolicy

`evaluated → ALLOWED_AUTO / REDIRECTED_PRIVATE / BUDGET_BLOCKED / DEFERRED_REPORT`；执行后追加 `executed / redirected / blocked / deferred / skipped` 结算态。

- 裁决在动作前一次性产出；执行结果不回写裁决 decision。
- `BUDGET_BLOCKED` 不自动切换付费通道；`DEFERRED_REPORT` 转人工或尾巴。

### 4.4 ExecutionNode

`registered → online ⇄ offline`；`offline → orphaned`（心跳 / 租约超时判定）；任意态 → `decommissioned`；`orphaned → online`（重连后重新登记 + 配对 / 能力校验通过）。

- `offline` 节点不接新任务；`orphaned` 节点在租约回收前不接新任务。
- 能力位三源裁决不一致 → 对应能力位禁用，节点转阻塞口径，不静默跨能力发起。

### 4.5 NodePairing

`initiated → awaiting_confirm → paired`；`awaiting_confirm → pairing_rejected / pairing_expired`；`paired → revoked`。

- `pairing_expired` / `pairing_rejected` 终态须重新发起；`revoked` 后在途租约转孤儿口径。
- 指纹不匹配 → 拒绝配对并记审计，不降级为「首次信任」。

### 4.6 NodeLease

`proposed → leased → running → released`；`leased / running → expired`；`running → revoked`；`expired → requeued / hold`。

- `requeued`：幂等可重入前提下重新派发新租约（新 `lease_` ID，复用幂等键）；`hold`：转人工 / 尾巴，不自动重跑。
- 同一 run 已有活跃租约时，新派发 `proposed` 被拒绝（冲突码位沿用 `OWNER_CONFLICT` 语义：拒绝本次、状态不变）。

### 4.7 RecoveryRecord

`planned → verifying → applied`；`verifying → conflicted`；`verifying → failed`；`conflicted → verifying`（显式确认后）。

- `failed` / `applied` 为终态；`conflicted` 未显式确认前不得落盘恢复。
- 恢复后校验未过 → `failed`，现场保持恢复前状态并记审计。

---

## 5. 动作分类与备份前置矩阵

**【我们的设计决策】** 动作按「影响面 + 可恢复性」分六类；每类绑定固定前置门禁。前置未就位不得进入执行。

| 类别 | 典型动作 | 前置门禁 | 失败处置 |
|---|---|---|---|
| A0 只读 | 项目扫描、文件读取、摘录归集、能力探测 | 无备份前置；遵守路径禁区与只读口径 | 失败记审计，不产生下游实体 |
| A1 工作区内代码变更 | Git/worktree 操作、工作区内文件增删改 | §3.2 WorkspaceCheckpoint：基线 + 旧未跟踪清单 + 新增清单 `committed` | 回滚到检查点；旧未跟踪文件保留 |
| A2 工作区外物理覆盖 / 删除 | 受控根外文件 / 目录覆盖、删除、迁移 | §3.1 BackupRecord `out_of_workspace_physical` 达到 `recorded`（含未跟踪私人文件） | `capture_failed` fail-closed 阻断动作；已执行动作按 BackupRecord 恢复 |
| A3 环境 / 系统配置变更 | WSL2 / 容器环境快照、宿主配置改写 | 优先 App 管理 WSL2 / 容器 + 环境快照；确需改宿主先 `env_config_export` 原副本导出并 `recorded` | 回滚到配置原副本；宿主改动不可回滚时列入尾巴并标记残余风险 |
| A4 不可撤销外部动作 | 上传、发布、外部 PR、付费调用、云 GPU 分配 | §3.3 策略裁决：回滚兜底就位 + 私有落点 + 外发扫描 + 预算/TTL 校验通过 | 阻断 / 改道私有 / 触顶备胎链；跳过项入尾巴；不承诺撤回泄露与扣费 |
| A5 依赖 / 镜像拉取 | 依赖安装、容器镜像拉取 | 预算与仓库白名单校验；清单留痕；秘密禁区扫描 | 失败入尾巴；不自动换源 / 换通道 |

**前置顺序（不可调换）**：动作分类 → 策略裁决（含预算、回滚兜底判定）→ 备份 / 检查点写入并达 `recorded` / `committed` → 租约派发执行 → 结果校验回注 → 结算留痕。

---

## 6. 原子性、配额、过期清理与恢复冲突

### 6.1 原子性

- 单动作：备份 / 检查点未就位不得执行；执行记录与下游实体零写入（沿用 ADR-012 决策 2）。
- 批次：批次内任一校验失败整批回滚，无半套记录；整批可按幂等键重试（沿用 P0 方案 FT-F09）。
- 回滚链路：工作区内优先检查点；工作区外物理目标与配置原副本走 BackupRecord；跨实体回滚顺序与 DAG 逆序一致（§8）。

### 6.2 磁盘配额与过期清理

**【我们的设计决策】** 双轨配额，互不挤占；初始默认值由助手按自用场景选定，真机可按实测水位调整，安全语义不变：

| 轨道 | 对象 | 初始配额（默认值，Fake 测试断言） | 淘汰 / 过期规则 |
|---|---|---|---|
| 外部滚动备份 | §3.1 BackupRecord | 总量 **20 GiB**；TTL **30 天**；按 `target` 槽位滚动 | 新副本 `recorded` 后旧副本转 `superseded`；触顶先清过期 / 非活动项（`superseded` + 到期）；至少保留当前有效副本 |
| 工作区检查点 | §3.2 WorkspaceCheckpoint | 总量 **10 GiB**；最多 **20 个**；TTL **30 天** | 达 `prunable` 后按配额淘汰最旧非活动项；`pruned` 不保留清单正文 |

- **淘汰顺序**：先清已过期且非活动副本 → 再清最旧 `superseded` 副本；被在途 RecoveryRecord 引用的副本不清理；当前有效副本不得为腾配额被删。
- **耗尽处置**：按上序清理后容量仍不足 → 新备份无法落盘，fail-closed 阻断对应破坏性动作 / 任务，不先干后报；不删除在用有效副本兜底。
- 清理动作本身走软删 / 可恢复纪律；清理前校验哈希与引用计数。
- 上述初始阈值为可调默认值；真实磁盘水位、淘汰行为待真机探针校准（§13 第 5 项），校准不改变 fail-closed 语义。

### 6.3 路径与符号链接防护

复用既有纪律（FT-C01 ~ C03）：所有备份 / 恢复目标路径 resolve + 归一化；拒绝 `..`、编码遍历、绝对路径越界、符号链接指向根外；符号链接在快照中记链接指向而非跟随。

### 6.4 秘密备份的访问 / 清理 / 加密边界

- 备份区为 **App 私有本地目录**；默认不纳入系统备份、不进云同步 / 可选同步包；备份正文不离开本机受控访问区。
- 备份内容仅恢复通路可读写；审计、诊断、导出、日志不可读备份正文；访问留审计。
- 备份区路径列入 deny 清单：WebView 数据目录、凭据目录、密钥目录不得被备份 / 恢复通路访问（沿用 Master Plan §11.3）。
- 静态加密能力（系统钥匙串 / 目录加密 / 密钥持久化）待探针；在能力证实前按残余风险登记，不写成已强制闭环（对齐 Master Plan §11.4）。
- 备份清单（`coverage` / manifest）只记相对路径 + 哈希，不复制秘密文件正文进入实体。

### 6.5 恢复冲突分类与处置

| `conflictKind` | 判定 | 处置（候选） |
|---|---|---|
| `target_drift` | 目标现场哈希与快照不符 | `abort` 或 `explicit_confirm`；不静默覆盖 |
| `symlink_changed` | 符号链接指向较快照变化 | 拒绝跟随越界；`explicit_confirm` 后按链接指向重新校验 |
| `permission` | 读 / 写权限不足 | `abort`，记原因码；不提权处理 |
| `path_missing` | 目标路径已不存在 | 记录现场；按策略 `preserve` 或跳过；不重建未授权内容 |
| `unknown_change` | 快照外的未知改动存在于目标 | 保留未知改动，`explicit_confirm` 后恢复清单内条目；拒绝整盘覆盖 |

- 恢复冲突一律记 RecoveryRecord + AuditEvent；恢复后校验证据按 §10 分层归档。
- 恢复演练：手动 / 定期触发假目标恢复，校验快照 → 恢复 → 哈希对照全链路；演练证据不得顶替真机恢复结论。

### 6.6 备份失败语义（fail-closed）

备份写失败、配额耗尽、内容哈希不符、路径 / 链接越界拒绝，均属 fail-closed：阻断对应破坏性动作，目标保持原状；失败原因进审计与最终报告。不存在「备份没做成也先执行」的路径。

---

## 7. 掉线、合盖、重启与节点孤儿任务恢复

### 7.1 心跳、租约与持久化

- 每个活跃租约携带心跳时限（§3.6）；controller 持久化 DAG、租约与备份 / 检查点记录，重启后从持久化记录恢复。
- 节点掉线 / 心跳缺失 → 节点 `offline`；租约超时 → `expired`，任务进入孤儿判定。

### 7.2 前台合盖 / 离开

**【我们的设计决策】** 长链执行派发给远程节点后，前台 Windows 合盖 / 离开不中断远程任务；前台窗口关闭 / 进程重启后的续流口径待探针（§13），契约口径为：
- 持久化 DAG 与租约记录可回放；
- 旧在途 run 重启后标记进程丢失 + 阻塞，**不自动续接**，经显式确认后按孤儿回收口径处置（对齐 Master Plan §8.2.2、P0 方案 FT-D11）。

### 7.3 节点重启 / 重连

- 节点重启后重连，重新登记身份、配对指纹与能力位；校验通过才回到 `online`。
- 重启前未释放的租约按孤儿口径回收；本地工作区状态回滚到最近检查点，再决定重派或 hold。

### 7.4 孤儿任务回收

- 可重派条件（须同时满足）：任务类属 `idempotent_read` / `build_test`（`orphanPolicy.reclaimable=true`）；幂等可重入；新节点能力位匹配；预算 / TTL 未触顶；备份 / 检查点仍可回滚。
- `non_idempotent_write` / `deploy` / `paid` / `public_net` 类任务默认 `hold`，不自动重派；不满足可重派条件的其余任务同样 `hold`。
- `hold` 任务并入尾巴报告；不自动换节点重跑、不自动漂移通道。
- 重派复用幂等键；新租约新 ID；重派过程与结果记 AuditEvent。

### 7.5 「不敲 SSH」的边界

- 交互层：配对、派发、回收全部经 App 内界面与受控端口，用户不手敲 SSH 命令、不手工维护 `known_hosts`。
- 通道层：底层传输选型待探针（§13）；主机密钥指纹核验不可关闭原则保留；远端命令 / 参数仍由 Runtime 生成、走受控枚举（沿用 ADR-019）。

---

## 8. 备份与任务 DAG 顺序

### 8.1 DAG 节点序（候选）

1. **plan**：动作分类、策略裁决、预算 / TTL 校验、回滚兜底判定。
2. **prereq**：写入 BackupRecord / WorkspaceCheckpoint 并达 `recorded` / `committed`；校验哈希与配额。
3. **execute**：租约派发至匹配节点；心跳在途；任务参数走结构体白名单。
4. **verify**：结果回注、证据归集、哈希 / 探针校验。
5. **settle**：尾巴结算、审计留痕、恢复报告 / 最终报告生成。

### 8.2 顺序不变量

- `prereq` 未完成不得进入 `execute`；`verify` 未过不得进入下游制卡 / 草稿链路（对齐人工确认闸门）。
- 备份记录与 RunEvent / AuditEvent 双向引用句柄；事件正文不携带备份内容。
- 回滚按 DAG 逆序：先回滚最近动作产物，再依检查点 / 备份恢复目标；跨实体回滚不留半套状态。
- 不可撤销动作前备份就位，但备份**不撤回**泄露与扣费（硬规则 2）；该残余风险在报告中显式标注。

---

## 9. 本地陪练模型开关（硬规则 4）

- 默认关闭（`disabled`）：不下载、不占带宽、不阻塞主链路。
- 显式开启后：后台下载 → 校验（哈希 / 清单）→ `ready`；进度可见；失败记原因码，可重试。
- 字段候选（挂在 ExecutionNode / 策略记录扩展位，P0 仅规格）：`localModelOptIn: bool`；`downloadState: disabled / downloading / verifying / ready / failed`；`progressRef`；`sizeBytes`；`modelHash`。
- **容量默认上限 8 GiB**；权重来源与许可须进入 P0 配置白名单后方可下载；具体模型本文不选定（§13 第 8 项）。
- 洗日志粗筛等简单批量为可选能力；未开启模型时该能力标记 `unavailable`，不报错、不阻塞学习主链路。

---

## 10. Fake 测试场景与真实设备证据分层

> 层级沿用 P0 方案 §6：**L1** 纯函数单测（TS/Node，零 DOM / 网络 / 存储副作用）；**L2** 本地 Fake 进程探针（受控假进程，不触网、不读真实配置根）；**L3** 无头 / 本地 Runtime 探针（真实临时目录 / 本地进程）；**L4** 真实 CLI / 真实节点（须凭据与实机验收放行）；**L5** 真机 / 真实 GPU。P0 范围内用例只允许标 L1/L2；L3+ 一律列待验，不得以 Fake 行为顶替真实结论。

### 10.1 L1 纯函数用例

| 用例 ID | 前置 | 输入 / fixture | 预期 | 层级 |
|---|---|---|---|---|
| FT-BK01 动作分类裁决 | 分类规则就绪 | A0–A5 各类样本动作 | 输出唯一类别与前置门禁；类别闭集外拒绝 | L1 |
| FT-BK02 备份前置门禁 | 门禁纯函数就绪 | 备份 / 检查点未就位即请求执行 A1/A2/A4 | 阻断，原因码对应；不产生执行记录；fail-closed | L1 |
| FT-BK03 策略裁决：私有改道 | 策略规则就绪 | 公开上传样本 + 预设私有落点 | `REDIRECTED_PRIVATE`；`exposure.public=false`；不自动发布 | L1 |
| FT-BK04 策略裁决：预算触顶 | 预算规则就绪 | 超预算 / TTL 到期样本 | `BUDGET_BLOCKED`；按 fallbackChain 回落；跳过项入 tail；不自动开新费用通道 | L1 |
| FT-BK05 外发秘密命中阻断 | 扫描规则就绪 | 载荷含 Key/Token/私钥形态 | 阻断 `SECRET_FIELD_FORBIDDEN`；不落盘、不进 fixture | L1 |
| FT-BK06 配额与滚动淘汰 | 配额纯函数就绪 | 超份数 / 超字节 / 到期副本样本 | 仅淘汰 `superseded` / 到期非活动副本；当前有效副本保留；在途引用副本保留；默认配额值（20 GiB / 10 GiB / 20 个 / 30 天）作为常量被断言 | L1 |
| FT-BK07 旧未跟踪文件保护 | 清单规则就绪 | additions vs oldUntrackedManifest 样本 | 回滚仅移除 additions；旧未跟踪条目保留；差集判定唯一 | L1 |
| FT-BK08 恢复冲突判定 | 冲突规则就绪 | drift / symlink / permission / missing / unknown_change 样本 | 输出唯一 `conflictKind` 与处置；未知改动不被静默覆盖 | L1 |
| FT-BK09 状态机迁移合法性 | 各实体状态机就绪 | 非法迁移样本（如 `capture_failed→recorded`、未 committed 作回滚源） | 拒绝迁移；原因码唯一；终态不可回退 | L1 |
| FT-BK10 孤儿判定与幂等重派 | 租约规则就绪 | 租约超时 / 心跳缺失样本；`idempotent_read` / `build_test` 与 `non_idempotent_write` / `deploy` / `paid` / `public_net` 各一 | 仅前两类可 `requeued` 复用幂等键；后四类一律 `hold` 入 tail；不自动换通道、不运行中放宽重派范围 | L1 |
| FT-BK11 角色 / 设备解耦 | 登记规则就绪 | role 与 deviceKind 交叉样本 | 互不推断；`macos_air_m3` 字段可进 Schema 但仅 reserved，不进验收能力位 | L1 |
| FT-BK12 秘密禁区 | Schema 校验就绪 | 备份 / 配对 / 租约 / 恢复记录夹带秘密字段 | 拒绝 `SECRET_FIELD_FORBIDDEN`；禁区字段名 / 形态正则沿用 P0 §5.1.4 | L1 |
| FT-BK27 默认值固化断言 | 规则层常量就绪 | 无外部输入 | 断言：备份 20 GiB / 30 天、检查点 10 GiB / 20 个 / 30 天；本地模型上限 8 GiB；备胎默认顺序；配对默认模型（短时一次性码 + 双向指纹 pinning）；`macos_air_m3` 字段仅 reserved 不进验收位。阈值为常量，不在测试中留「视配置而定」 | L1 |

### 10.2 L2 Fake 进程用例

| 用例 ID | 前置 | 输入 / fixture | 预期 | 层级 |
|---|---|---|---|---|
| FT-BK13 备份 capture / restore 假实现 | Fake 备份区就绪 | A2 样本目标（文件 / 目录 + 未跟踪私人文件） | `capturing→recorded`；恢复后内容哈希一致；未跟踪文件一并保留 | L2 |
| FT-BK14 备份失败 fail-closed | Fake 可注入写失败 / 哈希不符 | capture 阶段失败注入 | `capture_failed`；动作被阻断；目标原状；审计留痕 | L2 |
| FT-BK15 路径穿越 / 符号链接 | Fake 受控根就绪 | `..`、编码遍历、根外符号链接样本 | 拒绝 `PATH_FORBIDDEN`；快照记链接指向不跟随 | L2 |
| FT-BK16 掉线 / 重连 / 孤儿回收 | Fake 节点心跳可控 | 节点掉线 → 租约超时 → 重连 | 节点 `offline→orphaned`；租约 `expired`；重连校验通过回 `online`；在途任务按 §7.4 处置 | L2 |
| FT-BK17 批次失败整批回滚 | 假内存批次就绪 | 批次内一条校验失败 | 整批回滚；无半套实体；幂等键可整批重试 | L2 |
| FT-BK18 预算触顶备胎链 | Fake 预算 / 备胎就绪 | 触顶后按链回落本地 / 跳过 | disposition 与 tail 一致；备胎均为预授权项；默认顺序 `same_role_alt → declared_cheap_api → local → skip` 被断言；运行中不得追加备胎；无自动漂移 | L2 |
| FT-BK19 配对状态机 | Fake 配对会话就绪 | 确认 / 拒绝 / 超时 / 指纹不匹配样本 | 状态迁移唯一；过期须重新发起；指纹不匹配拒绝且不降级首次信任 | L2 |
| FT-BK20 取消 / 超时不产半套 | Fake 进程可取消 | 执行中取消 / 租约超时 | 无半成品下游实体；已入队合法小事件保留；事件流收尾留痕 | L2 |

### 10.3 L3 及以上（待验登记，P0 不宣称通过）

| 用例 ID | 验收项 | 前置条件 | 层级 |
|---|---|---|---|
| FT-BK21 本地备份区落盘与配额水位 | 真实临时目录备份区、检查点清单落盘、淘汰与恢复演练 | 本地 Runtime 探针 | L3 |
| FT-BK22 环境快照 / 配置原副本导出 | WSL2 / 容器快照或宿主配置导出—恢复闭环（能力待探针） | L3 + 目标环境 | L3 |
| FT-BK23 远程节点一键配对 | AMD 节点真实配对、指纹核验、权限白名单生效 | 实机验收放行 + 节点可达 | L4 |
| FT-BK24 克隆 / 编译 / 压测派发 | 任务经租约派发至远程节点；结果回注；预算 / TTL 生效 | L4 环境 | L4 |
| FT-BK25 合盖 / 掉线 / 重启恢复 | 前台合盖、节点掉线、节点重启三类故障下任务续流 / 回收 / 重派 | 真机 + 远程节点 | L5 |
| FT-BK26 远程节点硬件表现 | Ryzen AI Max+395 / 128GB 下编译 / 压测 / 本地模型实测 | 真机实测 | L5 |

> FT-BK22 ~ BK26 在官方能力证实与真机证据达标前，文档中一律标「待验证」；WSL2 / 容器快照、静态加密、跨网通道等机制见 §13 待探针清单。

---

## 11. 需求 → 测试映射建议

| 用户硬规则 / 决策 | 契约落点 | 规则 / 实体 | 测试用例 | 层级 |
|---|---|---|---|---|
| 破坏性动作前自动物理备份（含未跟踪私人文件） | §3.1 BackupRecord；§5 A2 | capture 前置门禁、coverage 清单、滚动副本 | FT-BK02、BK13、BK14、BK15 | L1/L2 |
| 工作区内 Git 基线 + 未跟踪清单精准回滚 | §3.2 WorkspaceCheckpoint；§5 A1 | oldUntrackedManifest / additions 差集 | FT-BK07、BK13（检查点口径） | L1/L2 |
| 环境 / 配置优先 App 管理快照，改宿主先导出原副本 | §3.1 `env_config_export`；§5 A3 | 配置原副本备份与恢复 | FT-BK02、BK22 | L1/L3 |
| 公网上传自动收敛私有、不外发密钥、不自动发布 | §3.3 IrreversibleActionPolicy | 私有落点、外发扫描、exposure 不变量 | FT-BK03、BK05、BK18 | L1/L2 |
| 超额扣费 / 云 GPU 预算 + TTL，触顶切备胎 / 本地 / 跳过并列尾巴 | §3.3 `budget` / `fallbackChain` / `tail` | 触顶裁决与预授权备胎链（默认顺序） | FT-BK04、BK18、BK27 | L1/L2 |
| 备份不能撤回泄露 / 扣费 | §3.3 不变量；§8.2 残余风险标注 | 回滚承诺边界 | FT-BK03、BK04（报告 tail 标注） | L1 |
| 单份外部滚动副本 + 多检查点配额 / 过期清理 | §3.1 `retention`；§6.2 | 双轨配额、淘汰规则、默认值固化 | FT-BK06、BK27 | L1 |
| 备份失败 fail-closed、不破坏目标 | §4.1；§6.6 | 阻断语义 | FT-BK02、BK14 | L1/L2 |
| 防路径穿越 / 符号链接 | §6.3；FT-C01~C03 复用 | 路径校验 | FT-BK15 | L1/L2 |
| 秘密备份访问 / 清理 / 加密边界 | §6.4 | 访问 deny、清单不存正文 | FT-BK12、BK21 | L1/L3 |
| 恢复可演练、冲突不静默覆盖 | §3.7 RecoveryRecord；§6.5 | 冲突分类与处置 | FT-BK08、BK21 | L1/L3 |
| App 内一键配对、不敲 SSH | §3.5 NodePairing；§7.5 | 配对状态机、双向指纹 pinning 信任锚 | FT-BK19、BK27、BK23 | L2/L4 |
| 克隆 / 编译 / 压测自动派发、合盖 / 离开不中断 | §3.6 NodeLease；§7.2 | 租约心跳、孤儿回收 | FT-BK10、BK16、BK24、BK25 | L1/L2/L4/L5 |
| 掉线 / 重启 / 孤儿任务恢复 | §7.3、§7.4 | 重连校验、任务类判定、hold | FT-BK10、BK16、BK25 | L1/L2/L5 |
| 角色与设备类型解耦；Windows 可带本地节点；MacBook 仅预留 | §2.1；§3.4 | role / deviceKind 交叉登记；M3 字段 reserved | FT-BK11、BK27 | L1 |
| 本地陪练模型默认不下载，开启后后台下载校验进度 | §9 | 开关状态机、8 GiB 上限、进度 / 校验 | FT-BK27 | L1 |
| C 长链自动执行、最后看结果；回滚兜底不住先阻断 | §0.2；§5 前置顺序 | rollbackGate、DAG 顺序 | FT-BK02、BK17、BK18 | L1/L2 |

---

## 12. 与旧 ADR / 既有口径的冲突点与承接建议

> 纪律（沿用 Master Plan §16）：不修改、不覆盖历史 ADR 原文；新方向与定稿 ADR 冲突时，由后续新 ADR 显式标注「复评 / supersede 哪些旧决策的哪些条款」，旧 ADR 保留存档。下表为冲突登记与承接建议，不替代 ADR 评审。

| 旧口径 | 冲突 / 张力点 | 承接建议（设计决策候选） |
|---|---|---|
| ADR-002：纯静态前端 + WebView 薄壳；无自建后端、无服务端留存 | 多节点配对、租约编排是否构成「后端」 | 节点为用户自有设备；controller 为本地进程，承接 ADR-014「Runtime 是本地进程，不构成后端」；不引入账号体系 / 服务端明文留存。本地多节点协作口径由 ADR-023 复评（见下行）；跨网中继、云节点不在本设计默认范围 |
| ADR-023（拟登记）：本地多节点协作复评 | 多节点配对 / 租约 / 备份编排与「无后端」「无服务端留存」条款的边界 | 由 ADR-023 复评本地多节点协作：controller 为本地进程、节点为用户自有设备，**不引入通用后端**、不建账号体系、不做服务端明文留存；本文为契约候选，不替代该 ADR 评审结论 |
| ADR-003：浏览器 / WebView 直连优先 | 节点间受控通道为新出站形态 | 限定适用范围：普通聊天 BYOK 仍浏览器 / WebView 直连；节点受控通道属学习新域，不构成聊天转发后端（承接 ADR-014 对 ADR-003 的限定口径） |
| ADR-005 决策 2：不做桌面原生壳 | 桌面壳 / 远程节点形态 | 已由 ADR-014 有限复评；本文承接其结论，不重复 supersede；iOS 仍不做、Android / 浏览器现状不变 |
| ADR-014：本地 Go Runtime、壳零业务规则 | 本文扩展为多节点配对 / 租约 / 备份编排 | 编排规则仍归 Runtime 规则层 / 适配层；壳不承载业务规则；新增实体落位与目录边界按后续 PR §3 纪律（P0 方案 §3）执行 |
| ADR-015：凭据隔离、不读聊天 BYOK | 节点凭据、配对秘密、远程主机私钥 | 纳入同一隔离边界：独立存储、不跨通道复用、不进日志 / 审计 / fixture；配对秘密只存指纹句柄 |
| ADR-016：错误不自动迁移 owner / 账号 / Provider / 通道 | 预算触顶备胎链、孤儿重派看似「自动切换」 | 严格区分：备胎链仅作用于**预设授权范围内**的执行回落；孤儿重派仅限租约回收口径；错误事件不自动漂移工具 owner / Provider / 通道；节点失败转阻塞 / hold，须显式确认后处置 |
| ADR-019：SSH 主机指纹核验不可关闭；远端命令受控枚举 | 「App 内配对、不敲 SSH」封装 | 交互层封装不改变底层核验原则；传输选型待探针；指纹不匹配拒绝；远端脚本 / 参数仍由 Runtime 生成、受控枚举；不关闭主机校验 |
| AGENTS.md §4 约束 6：不引后端；约束 4：凭据不下发 | 远程节点编排与备份区 | 维持不引后端；备份区为 App 私有本地目录；凭据不下发到学习实体 / 审计 / 导出包 |
| 既有软删 / 级联删除 / 幂等查重口径 | 备份区、检查点、恢复记录的删除与清理 | 复用同一软删可恢复纪律；清理走引用计数 + 审计；不物理直删；幂等键跨轨不互通 |
| Master Plan §8.2.2：重启后旧在途 run 标丢失阻塞，不自动续接 | 节点掉线 / 重启恢复口径 | 对齐：孤儿任务默认不自动续跑；可重派仅限 §7.4 条件；人工确认闸门保留 |

---

## 13. 未知 / 待探针清单（无官方来源或未实测，不得写成事实）

1. **配对 / 传输选型**：controller 与节点间通道形态（本地 / LAN / 隧道）、一次性配对凭据交换协议、重连鉴权机制；P0 仅留 `transport` 字段位。
2. **主机核验承接**：在新封装下主机密钥指纹核验的具体落地路径；核验不可关闭原则保留，实现待探针。
3. **环境快照能力**：WSL2 / 容器环境快照、宿主配置导出 / 恢复在目标 Windows 机器上的可行边界；能力证实前标待验证。
4. **备份区静态加密**：系统钥匙串 / 目录加密 / 密钥持久化在目标平台的可用强度；未证实前按残余风险登记。
5. **配额实测水位**：备份 / 检查点在真实磁盘上的容量占用与淘汰行为；§6.2 初始默认值已选定，真机按实测水位校准阈值，fail-closed 语义不变。
6. **前台合盖 / 离开后续流**：窗口关闭、进程重启后的 DAG 回放、在途 run 回收与续流行为（对齐 Master Plan §15 第 11 项后台冻结待验）。
7. **远程节点保活**：掉线检测、租约超时阈值、重连退避的实测时序。
8. **本地陪练模型**：权重来源与许可白名单、校验清单待探针；8 GiB 容量上限为已选默认值；具体模型未选定。M3 兼容字段仅 reserved，不安排验收。
9. **节点资源实测**：Ryzen AI Max+395 / 128GB 下编译 / 压测 / 本地模型表现，须 L5 真机证据；本文不写性能结论。
10. **逃逸模糊测试**：备份 / 恢复路径、远端脚本参数的逃逸用例（`..`、符号链接、命令分隔符、超长参数），承接 Master Plan §15 第 14 项，待探针执行。

---

## 14. 已选默认值与实机校准登记

> 下列默认值由助手权衡选定（§0.5）；真机可按实测水位调整，但不改变安全语义。默认值在 L1 Fake 测试中固化断言（FT-BK27），不在测试中留「视配置而定」。

| # | 事项 | 已选默认值 | 落点章节 | 实机校准口径 |
|---|---|---|---|---|
| 1 | 备份区位置 / 访问 / 同步归属 | App 私有本地备份区；默认不纳入系统备份 / 云同步；秘密正文只留本机受控访问区；静态加密未证实前按残余风险登记 | §3.1、§6.4 | 加密能力待 §13 探针 |
| 2 | 备份 / 检查点配额与 TTL | 外部滚动备份 20 GiB / 30 天；检查点 10 GiB / 最多 20 个 / 30 天；至少保留当前有效副本；触顶先清过期非活动项，仍不足则 fail-closed | §3.1、§3.2、§6.2 | 真机按磁盘水位调阈值，语义不变 |
| 3 | 配对信任模型 | 短时一次性配对码 + 双向设备指纹 / 主机指纹 pinning；配对可撤销；会话密钥默认不以明文持久化 | §3.5、§4.5 | 密钥落盘形态待 §13 探针 |
| 4 | 孤儿重派范围 | 仅 `idempotent_read` / `build_test` 可重派；`non_idempotent_write` / `deploy` / `paid` / `public_net` 一律 `hold`，不自动重派 | §3.6、§7.4 | 真机按任务稳定性复核分类 |
| 5 | 备胎链顺序 | 只遍历用户预授权列表；默认顺序：同角色订阅备胎 → 已声明便宜 API → 本地（若已开启）→ `skip`；运行中不得追加备胎 | §3.3、FT-BK18 | 授权项由用户在配置白名单登记 |
| 6 | 本地模型容量与可见性 | 默认关闭；容量上限 8 GiB；来源 / 许可进 P0 配置白名单，具体模型本文不选定；未开启时粗筛标记 `unavailable`，不阻塞 | §9 | 模型清单待后续评估 |
| 7 | MacBook M3 兼容位 | 字段可进 Schema 但仅 `reserved`；不列当前验收 | §2.1、§3.4、FT-BK11 | 后续需要时另案开放 |
| 8 | 多节点协作 ADR | 由 ADR-023 复评本地多节点协作；不引入通用后端 | §12 | 以 ADR-023 评审结论为准 |

---

## 15. 本文不做的事（边界声明）

- 不写产品代码、不写探针代码、不落地 JSON Schema 实体文件；
- 不运行第三方仓库 / 引擎 / CLI，不登录、不读凭据；
- 不做 git 写操作；不修改除本文件外的任何既有文档；
- 不把 §13 待探针项表述为已证实；不用 L1/L2 Fake 结论顶替 L3+ 真机结论；
- 不承诺备份可撤回已发生的泄露与扣费；不替代 ADR-023 等后续 ADR 的评审结论。
