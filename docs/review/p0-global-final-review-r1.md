# P0 全局终审报告（独立终审 Agent）

**VERDICT: PASS**

- reviewer_id: `s_000HEpjqWDG`（全新 context，未参与 PR1/PR2/PR3 实现或切片审核）
- reviewed_head_sha: `56ed6e918ed6623efd3bab4267a463ea6d1d4dc8`
- reviewed_code_commit_sha: `98740befffb3fc426066673814bbf38acc64f5fc`（核实 985d7ec..56ed6e9 仅审核归档/状态字段，web/ 与 scripts/ 零 diff）
- stack_base_sha: `5bc1d95faeed10b268d1ab74fa8e8beb33d8d046`；upstream_main: `b7f87447d78435900afb75318f6fd3eb55deafec`
- 轮次: round 1

## 1. 独立性与纪律

全新全局终审 Agent，未参与 PR1/PR2/PR3 任何实现或切片审核；只读被审 worktree，未 commit/push/开改/合并 PR，未 merge/rebase；全部克隆、门禁、探针重跑在 /tmp/p0-global-review/clean-clone 独立克隆内执行，未改动被审 worktree；审毕被审 worktree git status --porcelain 为空、HEAD 未变。

## 2. 远端 PR 实测（gh api 只读）

| PR | 状态 | merged | head | 分支 | base |
| --- | --- | --- | --- | --- | --- |
| #11 | open | False | `63da04b39…` | (文档) | main |
| #12 | open | False | `f3a149170…` | feat/runtime-p0-pr1-contracts | main |
| #13 | open | False | `5bc1d95fa…` | feat/runtime-p0-pr2-rules | main |
| PR3 | 未开 PR | — | 本地 `56ed6e918…` | feat/runtime-p0-pr3-fakes | main；fork 上无此分支 |

## 3. 干净克隆全量门禁（`/tmp/p0-global-review/clean-clone` @ 56ed6e9）

| 命令 | exit | pass | fail | 文件数 | 结论 |
| --- | --- | --- | --- | --- | --- |
| `pnpm install --frozen-lockfile` | 0 | — | — | — | lockfile 零 diff；pnpm store 复用 |
| `pnpm type` | 0 | — | — | — | tsc 无类型错误 |
| `pnpm lint` | 0 | 0 | 0 | 356 | oxlint 0 warning / 0 error，356 文件，与自报一致 |
| `pnpm test` | 0 | 660 | 0 | 93 | 443 legacy + 217 runtime |
| `pnpm test:runtime` | 0 | 217 | 0 | 39 | test/runtime/**/*.test.ts 递归 glob |
| `node --import .../loader.mjs --test test/*.test.ts` | 0 | 443 | 0 | 56 | legacy 根直跑，零回归 |
| `pnpm build` | 0 | — | — | — | Rspack 编译成功；dist 为忽略产物未提交 |
| `run-l2-probes.mts` | 0 | — | — | — | 三链路确定性重跑，一致性自检通过 |
| `build-l2-meta.mts` | 0 | — | — | — | 14 需求 / 47 码 / 0 uncovered；重跑后 git status/diff 零变化，未改报告审核状态与归档 |

## 4. 基线链独立复跑（相邻增量均有新增测试支撑，fail 全程 0）

| 锚点 | SHA | legacy | runtime | 合计 | runtime 文件 | fail |
| --- | --- | --- | --- | --- | --- | --- |
| origin/main | `b7f87447d` | 443 | 0 | 443 | 0 | 0 |
| PR1 head | `f3a149170` | 443 | 50 | 493 | 13 | 0 |
| PR2 R2 | `4f2ef41b8` | 443 | 169 | 612 | 26 | 0 |
| PR2 R3 | `5bc1d95fa` | 443 | 173 | 616 | 26 | 0 |
| HEAD | `56ed6e918` | 443 | 217 | 660 | 39 | 0 |

算术闭合：443+217=660；443+173=616；443+169=612；443+50=493。

## 5. 47 错误码逐码核验（按 test 函数块边界独立解析，不采信覆盖文件标题归因）

- 闭集：codes.ts 47 == Schema enum 47；retriable 恒 false；ftRefs ↔ map errorCodes 双向一致；无表外码。
- 直接 `.code` 精确相等断言：**46/47**；无直断言：**LEASE_EXPIRED**。

| # | code | 层 | 触发规则/函数 | 测试文件 | 标题 | 断言行 | 直断言 | 备注 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | `CONTRACT_VERSION_UNSUPPORTED` | 契约 | validateEntity（契约握手版本校验） | ft-a-contract.test.ts | FT-A02 major 版本不兼容：CONTRACT_VERSION_UN | L29 | ✅ |  |
| 2 | `CONTRACT_FIELD_MISSING` | 契约 | validateEntity（必填字段校验） | ft-a-contract.test.ts | FT-A01 必填字段缺失：CONTRACT_FIELD_MISSING | L23 | ✅ |  |
| 3 | `CONTRACT_FIELD_UNKNOWN` | 契约 | validateEntity（未知字段/跨域禁配） | ft-a-contract.test.ts | FT-A03 顶层未知字段 / 跨域禁配：CONTRACT_FIELD_UN | L35 | ✅ |  |
| 4 | `CONTRACT_ENUM_UNKNOWN` | 契约 | validateEntity / classifyActionKind（枚举闭集校验） | ft-a-contract.test.ts | FT-A04 枚举闭集外取值：CONTRACT_ENUM_UNKNOWN | L55 | ✅ |  |
| 5 | `CONTRACT_MALFORMED_JSON` | 契约 | validateEntity（未知实体/非法载荷兜底） | ft-a-contract.test.ts | FT-A05 malformed JSON / 超深度：CONTRACT_M | L61 | ✅ |  |
| 6 | `SECRET_FIELD_FORBIDDEN` | 契约 | checkSecrets（载荷秘密禁区扫描） | security-l2.test.ts | L2 集成复核：凭据根跨访阻断（FT-C06）/ 外发秘密阻断（FT-C07 | L43 | ✅ |  |
| 7 | `RUN_TIMEOUT` | 执行 | FakeRuntime 脚本化终态 timed_out（端口方法） | runtime-ft.test.ts | FT-A09 事件流超时：RUN_TIMEOUT，保持当前 owner 不自 | L62 | ✅ |  |
| 8 | `RUN_CANCELLED` | 执行 | cancelRun / propagateCancel（显式取消传播） | runtime-ft.test.ts | FT-A10 显式取消：RUN_CANCELLED，终态回收子进程 | L87 | ✅ |  |
| 9 | `RUN_PROCESS_LOST` | 执行 | persistenceLost / orphanReclaim（重启孤儿回收） | card-ft.test.ts | FT-D15 重启后 owner 未持久化：回 UNASSIGNED，在途  | L33 | ✅ |  |
| 10 | `OUTPUT_TOO_LARGE` | 执行 | FakeRuntime 输出预算终态（端口方法） | runtime-ft.test.ts | FT-A13 输出超 maxOutputBytes：OUTPUT_TOO_L | L132 | ✅ |  |
| 11 | `PATH_FORBIDDEN` | 执行 | checkPath（路径禁区/词法归一化） | security-l2.test.ts | L2 集成复核：路径越界拒绝（FT-C01）/ 命令白名单拒绝（FT-C03 | L24 | ✅ |  |
| 12 | `COMMAND_FORBIDDEN` | 执行 | checkCommand（命令白名单） | security-l2.test.ts | L2 集成复核：路径越界拒绝（FT-C01）/ 命令白名单拒绝（FT-C03 | L28 | ✅ |  |
| 13 | `INJECTION_REJECTED` | 执行 | scanInjection/checkCommand（注入特征匹配） | security-l2.test.ts | L2 集成复核：路径越界拒绝（FT-C01）/ 命令白名单拒绝（FT-C03 | L32 | ✅ |  |
| 14 | `AUTH_UNAUTHENTICATED` | 通道 | applyOwnerError（401 路由） | ft-d-owner-route.test.ts | FT-D01 401 映射 AUTH_UNAUTHENTICATED → O | L32 | ✅ |  |
| 15 | `AUTH_FORBIDDEN` | 通道 | applyOwnerError（403 路由） | ft-d-owner-route.test.ts | FT-D02 403 映射 AUTH_FORBIDDEN → OWNER_B | L40 | ✅ |  |
| 16 | `CHANNEL_UNAVAILABLE` | 通道 | resolveRoute（通道不可用裁决） | ft-d-owner-route.test.ts | FT-D03 通道不可用：CHANNEL_UNAVAILABLE 保持 ow | L47 | ✅ |  |
| 17 | `OWNER_UNASSIGNED` | 仲裁 | requestNetworkToolCall（未归属拒绝联网） | ft-d-owner-route.test.ts | FT-D04 未归属即联网：OWNER_UNASSIGNED 拒绝工具调用 | L60 | ✅ |  |
| 18 | `OWNER_CONFLICT` | 仲裁 | requestSwitchOwner / rejectSecondOwner（切换前置冲突） | ft-d-owner-route.test.ts | FT-D07 切换前置未排空：拒绝切换 OWNER_CONFLICT | L87 | ✅ |  |
| 19 | `OWNER_BLOCKED_ERROR` | 仲裁 | confirmBlockedExit（阻塞态未确认拒绝退出） | security-l2.test.ts | L2 集成复核：阻塞态未显式确认不退出（FT-D10），确认后才回目标 ow | L92 | ✅ | FT-D10 直断言 error.code === OWNER_BLOCKED_ERROR（ft-d-owner-route L112 + security-l2 L92），区别于 OWNER_BLOCKED 状态；已核实为真码断言，非仅状态。 |
| 20 | `CREDENTIAL_ROOT_CROSS_ACCESS` | 仲裁 | checkCredentialRootAccess（凭据根跨访） | security-l2.test.ts | L2 集成复核：凭据根跨访阻断（FT-C06）/ 外发秘密阻断（FT-C07 | L39 | ✅ |  |
| 21 | `CAPABILITY_UNSUPPORTED` | 通道 | Adapter attach（Fake 端口）/ 能力三源交集裁决 | security-l2.test.ts | L2 集成复核：Adapter 闭集挂载，dsh-go 等闭集外标识拒绝（不 | L223 | ✅ |  |
| 22 | `EVIDENCE_BROKEN` | 业务 | evaluateDraft / appendEvidenceAllowed（证据/教学资格断裂） | ft-b-evidence.test.ts | FT-B02 孤儿证据：无合法事件链 → EVIDENCE_BROKEN + | L17 | ✅ |  |
| 23 | `CHECKPOINT_MISSING` | 业务 | evaluateDraft（检查点对象/标识缺失分支） | ft-e-admission.test.ts | FT-E06 续接检查点缺失 / 封口非法：CHECKPOINT_MISSI | L44 | ✅ |  |
| 24 | `DRAFT_NOT_SEALED` | 业务 | evaluateDraft（草稿未封口分支） | ft-e-admission.test.ts | FT-E07 草稿未封口即准入：DRAFT_NOT_SEALED | L51 | ✅ |  |
| 25 | `GATE_DENIED` | 业务 | evaluateDraft（gateStatus/retell/阶段/查重分支） | retell-gate-l2.test.ts | L2 复述门禁：pending 复述拒绝准入（GATE_DENIED / R | L34 | ✅ |  |
| 26 | `EMPTY_TEXT` | 业务 | evaluateDraft（文本空白/空串 textGuard 分支） | ft-e-admission.test.ts | 规则补充：正面全空白 / 背面空串 → EMPTY_TEXT 精确码断言 | L89 | ✅ | 精确 RuleResult.code 断言在非 FT 辅助测试 ft-e-admission L89/L93；ftRefs FT-C02/E09 仅断言空白判定谓词（blankTextField）。规则分支真实产出 EMPTY_TEXT，trace 应标注分层。INFO。 |
| 27 | `SEQ_CONFLICT` | 业务 | addRunEvent（同序异哈希）/ subscribeRunEvents（陈旧游标受控错误） | runtime-ft.test.ts | FT-A14 重启前事件流续接：afterSeq 游标回放一致性，不重放已确 | L177 | ✅ | 复用为 afterSeq 已回收/非法游标受控错误码（ERR-P3-4）；信封经 makeError validateEntity，CURSOR_RECYCLED/CURSOR_INVALID 落 audit.reasonCode 与信封 detail 字段，无非 Schema 字段。 |
| 28 | `RESTORE_INVALID` | 业务 | FakeBackup.restore（显式 restore 实体入队校验） | ft-f-sync.test.ts | FT-F14 显式 restore RESTORE_INVALID；闭集实体 | L94 | ✅ |  |
| 29 | `ROUTE_MISMATCH` | 路由 | resolveRoute / requestedAligns（请求/有效路由失配） | ft-d-owner-route.test.ts | FT-G16 补充：requested/effective 失配 ROUTE | L185 | ✅ |  |
| 30 | `INVALID_DEPENDENCY_SPEC` | 编排 | validateTrack（依赖规格自依赖/键名非法） | ft-g-dag.test.ts | FT-G07 依赖规格非法：自依赖 INVALID_DEPENDENCY_S | L104 | ✅ |  |
| 31 | `DEPENDENCY_NOT_FOUND` | 编排 | evaluateTaskDependencies（上游 taskKey 缺失） | ft-g-dag.test.ts | FT-G02 依赖未就绪：DEPENDENCY_NOT_FOUND | L56 | ✅ |  |
| 32 | `DEPENDENCY_FAILED` | 编排 | evaluateTaskDependencies（上游 failed/partial） | ft-g-dag.test.ts | FT-G03 依赖失败：DEPENDENCY_FAILED | L65 | ✅ |  |
| 33 | `DEPENDENCY_TIMEOUT` | 编排 | evaluateTaskDependencies（等待预算超时） | ft-g-dag.test.ts | FT-G05 依赖超时：DEPENDENCY_TIMEOUT，预算取 min | L91 | ✅ |  |
| 34 | `DUPLICATE_TASK_KEY` | 编排 | validateTrack（同任务键重复） | ft-g-dag.test.ts | FT-G06 同任务键：DUPLICATE_TASK_KEY | L98 | ✅ |  |
| 35 | `CYCLE_DETECTED` | 编排 | validateTrack / hasCycle（依赖成环） | ft-g-dag.test.ts | FT-G08 循环：CYCLE_DETECTED | L111 | ✅ |  |
| 36 | `LOGICAL_RUN_STILL_RUNNING` | 编排 | reuseLogicalRun（在跑 logicalRun） | ft-g-dag.test.ts | FT-G10 logical run 仍在跑：LOGICAL_RUN_STI | L125 | ✅ |  |
| 37 | `LOGICAL_RUN_ALREADY_COMPLETED` | 编排 | reuseLogicalRun（已完成 logicalRun） | ft-g-dag.test.ts | FT-G11 已完成：LOGICAL_RUN_ALREADY_COMPLET | L133 | ✅ |  |
| 38 | `SCHEDULE_LIMIT_EXCEEDED` | 编排 | validateTrack（maxDepth>1 / 并发>2） | ft-g-dag.test.ts | FT-G14 调度上限：深度 >1 / 并发 >2 → SCHEDULE_L | L167 | ✅ |  |
| 39 | `NODE_OFFLINE` | 节点 | evaluateDispatch / reconnectNode（离线/未配对/坏指纹） | node-ft.test.ts | FT-H06 重连指纹一致性校验：配对通过回 online；不通过保持离线转 | L92 | ✅ |  |
| 40 | `LEASE_EXPIRED` | 节点 | expireLease / heartbeatLost（心跳丢失；reasonCode 承载，无直断言） | ft-h-node.test.ts | FT-H03 补充：心跳丢失到期 LEASE_EXPIRED，可重派 req | L86 | ⚠️ | 无直接 ErrorEnvelope.code 断言：expireLease/reclaimExpired 为 pass 状态迁移，LEASE_EXPIRED 仅作 audit.reasonCode（ft-h-node L86 / node-ft H05 断言 expired 状态与 history）；fakes/node.ts 守卫失败分支复用该码信封但无直断言。LOW，非阻断。 |
| 41 | `LEASE_CONFLICT` | 节点 | evaluateDispatch / hasActiveLeaseConflict（同 logicalRun 活跃租约） | ft-h-node.test.ts | FT-H09 租约冲突：LEASE_CONFLICT，状态不变 | L70 | ✅ |  |
| 42 | `NODE_CAPABILITY_MISMATCH` | 节点 | evaluateDispatch / missingNodeCapabilities（能力位缺失） | ft-h-node.test.ts | FT-H10 节点能力不匹配：NODE_CAPABILITY_MISMATC | L77 | ✅ |  |
| 43 | `TASK_NOT_RECLAIMABLE` | 节点 | reclaimExpired（不可重派 hold） | node-ft.test.ts | FT-H08 不可回收：TASK_NOT_RECLAIMABLE，租约 ho | L126 | ✅ |  |
| 44 | `BACKUP_FAILED` | 备份 | verifyBackup / FakeBackup.capture（写失败/哈希不符） | backup-ft.test.ts | FT-I03 备份写失败注入：BACKUP_FAILED，目标虚拟内容原状， | L31 | ✅ |  |
| 45 | `BACKUP_QUOTA_EXHAUSTED` | 备份 | evaluateQuota（分轨配额耗尽，在用保留） | security-l2.test.ts | L2 集成复核：A2 备份未就位阻断动作（FT-I01），备份/恢复哈希一致 | L181 | ✅ |  |
| 46 | `RESTORE_CONFLICT` | 备份 | evaluateRestoreConflicts（目标漂移冲突） | ft-i-backup.test.ts | FT-I06 恢复冲突：RESTORE_CONFLICT，不静默覆盖 | L44 | ✅ |  |
| 47 | `POLICY_BLOCKED` | 策略 | evaluatePolicy / evaluateLocalModel（预算/曝光/本地模型禁用） | security-l2.test.ts | L2 集成复核：A2 备份未就位阻断动作（FT-I01），备份/恢复哈希一致 | L158 | ✅ |  |

### 重点高风险码裁决

- **OWNER_BLOCKED_ERROR**：FT-D10 直断言 `error.code === 'OWNER_BLOCKED_ERROR'`（ft-d-owner-route L112 + security-l2 L92），与 `OWNER_BLOCKED` 状态区分清楚，确认为真码断言。
- **A15 游标 `SEQ_CONFLICT`（ERR-P3-4）**：afterSeq 已回收/非法序号抛受控错误，信封 code 复用闭集 `SEQ_CONFLICT`；`CURSOR_RECYCLED/CURSOR_INVALID` 落在 audit.reasonCode 与信封 `detail` 字段。`ErrorEnvelope` 接口仅 code/errId/runId/retriable/message/detail/extensions，无 `reasonCode` 非 Schema 字段；`makeError` 构造后经 `validateEntity('error', …)`，schema 合规。裁决：**非阻断规格闭集缺口登记**，不影响错误信封合法性。
- **`EMPTY_TEXT` 分层**：精确 `RuleResult.code==='EMPTY_TEXT'` 断言在非 FT 辅助测试 ft-e-admission L89/L93；ftRefs FT-C02/E09 断言空白判定谓词（blankTextField）。规则分支真实产出该码，trace 应标注“契约谓词 FT + 规则码辅助测试”分层；冻结 codes.ts 无需改动。

## 6. 130 FT 与 14 需求双向 trace 闭合

- FT 总数 130；分组 A17/B7/C11/D16/E13/F14/G17/H12/I14/J9；归属 PR1=25 / PR2=88 / PR3=17；连续无断号/重号/矩阵外 ID。
- 130/130 均有具名 `test('FT-…')`；ft-coverage-map.json 自 PR1（f3a14917）起零改动。
- 14 需求 ADR→工作项→端口/错误码→FT→证据路径双向可反查；trace 与 map 的 FT/码集合一致；130 条 evidencePath 目录全部落盘存在。
- L1 索引 88 条 = ownerPr2 集合；L2 索引 17 条 = ownerPr3 集合；testFile/title/证据指针真实存在。
- 诚实边界：VLLM-01 无 P0 FT、level=null；GOOG-01 仅 L1/L2 部分闭环，真实 CLI/模型留 L4；BK21–BK26 等 L3–L5 调研项未映射为已验证；L3/L4/L5 证据字段均为 null 并附原因。

⚠️ 标注偏差：LOCAL-01 trace adrs=[ADR-019, ADR-024]，plan §12.1 为 [ADR-019, ADR-023]；ADR-024 属 VLLM-01。LOW（见 F-01）

## 7. 规则层与 §7.3 异常

- 规则纯函数层：无 node:fs/node:crypto/node:path/node:net/child_process/localStorage/document/window/fetch/require（仅注释提及 node:path）；无模块级可变状态；无 exported let/var；顶层均为 readonly 转换表/模式表。
- E-01～E-18 均有确定性错误码/安全状态/恢复回滚/审计事件，emitted eventType/outcome 与源码一致；抽查 E-02 CYCLE_DETECTED, E-04 CHANNEL_UNAVAILABLE, E-08 RUN_PROCESS_LOST, E-10 BACKUP_QUOTA_EXHAUSTED, E-11 RESTORE_CONFLICT, E-12 EVIDENCE_BROKEN/DRAFT_NOT_SEALED/EMPTY_TEXT/GATE_DENIED, E-13 GATE_DENIED, E-09 BACKUP_FAILED。
- 复述门禁：ERR-4 复述门禁已闭环：pending → GATE_DENIED / RETELL_PENDING，corrected 放行；批量混 pending 整回滚 pending。

## 8. 三条 L2 链路复核

### 8.1 主链路 walkthrough
- dir: work/desktop-runtime/l2/walkthrough
- files_present: ['track.json', 'events.jsonl', 'evidence.json', 'checkpoint.json', 'admissions.json', 'inbox-batch.json', 'audit-events.jsonl']
- two_tasks_completed: True
- provenance_reader_to_executor: True
- events_per_run_seq_unique: True
- evidence_text_view_plus_webSources: True
- evidence_hash_recomputable: True
- checkpoint_passed_teachable_sealed: True
- explicit_admitted: True
- ai_card_two_phase: pending 阶段 inReviewQueue=false、不进复习/同步；批量 submitted 后 admitted
- audit_complete_no_secret: True
- trace_bidirectional: True
### 8.2 异常链 1 chain-backup
- dir: work/desktop-runtime/l2/chain-backup
- files_present: ['backup-records.json', 'policy-decision.json', 'audit-events.jsonl']
- backup_failed: True
- action_blocked_target_unchanged: targetBefore/After 哈希一致（7c1b3400…）
- retry_recorded_then_allowed: True
- quota_keeps_in_use: True
- restore_conflict_conflicted: RESTORE_CONFLICT / status=conflicted / explicit_confirm
### 8.3 异常链 2 chain-node
- dir: work/desktop-runtime/l2/chain-node
- files_present: ['leases.json', 'fallbacks.json', 'node-events.json', 'audit-events.jsonl']
- lease_expired_expired_trace: True
- requeued_idempotent_dedup: True
- not_reclaimable_held: TASK_NOT_RECLAIMABLE，Task held，不被新租约抢占
- fallback_ring: same_role_alt → declared_cheap_api → local → skip（FT-I08 断言闭环顺序）；未授权不切
- offline_rejected: NODE_OFFLINE
- orphan_no_auto_resume: RUN_PROCESS_LOST
- L2 跨层场景：J05 批量一条失败整批回滚, G12 取消传播, A17 chainKind 隔离, C06/C10 凭据根跨访阻断, retell pending L2 阻断与批次回滚。
- l2-artifact-consistency.test.ts 用内存驱动器深比较磁盘 JSON/JSONL，通过
- 全目录 JSON/JSONL 无 sk-/Bearer/token/私钥；唯一 userinfo 命中为 R1 审核报告中引用的被拒样例 URL，非真实泄露。

## 9. 可回退性 / 切片边界 / 红线

- existing_business_code_zero_change: 除新增 runtime 域/测试/契约/夹具/工作产物/审核报告外，既有 web/src 业务文件零修改
- package_json_diff: 仅 scripts.test 与 scripts.test:runtime 增加双引号 glob "test/runtime/**/*.test.ts"；无 dependencies/devDependencies 改动
- lockfile_diff: zero
- decisions_md_unchanged: True
- docs_non_review_untouched: docs/ 下仅 docs/review/ 审核记录，无其他文档混入代码 PR
- agents_md_section4_byte_identical: True
- agents_md_change: 仅 §2 目录/证据索引行
- web_github_ci_untouched: True
- no_tauri_go_shell_or_credential_code: True
- main_checkout: /home/user/Doubao/chats/729305557991426/chat-app 仍为 docs/desktop-learning-workbench-plan 分支，HEAD e184975，仅原有未跟踪 web/.github/
- pr3_slice_boundary: 5bc1d95..56ed6e9：PR2 规则源码零修改；PR2 测试仅 ft-ownership-map.test.ts 一处 M；其余为新增 fakes/L2/索引/勘误/报告
- pr1_contracts_frozen_after_f3a14917: True

## 10. 审核归档链

- PR1：R1 request_changes (2d244a9)；R2 pass (c2df1b49)。
- PR2：R1 request_changes 6M+9L (79b2ff0b)；R2 pass (4f2ef41b)；R3 pass 复述门禁/精确码/ERR-4 补丁 (99444847)。
- PR3：R1 request_changes 1M+4L+3I (54e16d64)；R2 pass (985d7ec)。
- 7 个归档 reviewed_head_sha 全部为 56ed6e9 祖先（git merge-base --is-ancestor 全 OK）
- PASS 后 commit 仅审核归档/证据状态更新；PR2 R2→R3 跨片定向补丁已有 R3 报告闭环覆盖 99444847，99444847→5bc1d95 web/scripts 零 diff
- 985d7ec..56ed6e9 仅 4 文件：p0-pr3-code-review-r2.md、report-pr3.json/md、review-pr3-r2.json；web/ 与 scripts/ 零 diff
- 归档 JSON 未持久化 s_ 形式 agent_id；独立性以各轮报告自述 + R1 返工→R2/R3 PASS 链条佐证。

## 11. 勘误统一裁决

- ERR-1: E-11 恢复冲突审计 outcome 用 failed（闭集无 conflict），由 status=conflicted + reasonCode 承载；与 FT-I06 断言一致
- ERR-2: actionClass/actionKind/BackupRecord.kind 三类术语映射；与 policy.ts/classifyActionKind 一致
- ERR-3: E-04/E-17 审计事件边界：RUN_TIMEOUT→tool_invocation/failed；CHANNEL_UNAVAILABLE→role_fallback/route_mismatch；与 D03/D05 一致
- ERR-4: FT-E06 子条件分码短路顺序；与 gates.ts 及 ERR-P3-1 一致
- ERR-P3-1: E06 精确分码矩阵，与 admission-errata.test.ts 断言一致
- ERR-P3-2: 复述门禁 closed，规则层 PR2 R3 补齐，merge 530971a 入本分支；无旧“复述未实现”矛盾表述残留
- ERR-P3-3: PR1 R2 两项非阻断备注（schemaVersion 豁免 / 数组 undefined 归一化）知悉，无冲突
- ERR-P3-4: A14/A15 map 短标签与 §9.3 场景漂移；双侧场景由测试覆盖；SEQ_CONFLICT 复用为陈旧游标码，信封 schema 合规
- PR2 与 PR3 勘误互相一致；未发现旧矛盾表述；冻结 Schema/枚举未被改写。

## 12. Findings（非阻断遗留）

| ID | 级别 | 归属切片 | 文件 | 问题 | 建议 |
| --- | --- | --- | --- | --- | --- |
| F-01 | low | PR3 | work/desktop-runtime/l2/trace-matrix.json | LOCAL-01 的 adrs 误挂 ADR-024（VLLM-01 的 vLLM 分层 ADR），plan §12.1 应为 ADR-019、ADR-023；FT-I14 与错误码映射不受影响。 | 将 LOCAL-01 adrs 中 ADR-024 改为 ADR-023，保持与 §12.1 ADR 关联表一致。 |
| F-02 | low | PR3 | web/src/runtime/fakes/node.ts | LEASE_EXPIRED 无直接 ErrorEnvelope.code 断言：规则层 expireLease 为 pass 状态迁移，该码仅作 audit.reasonCode；fakes/node.ts 守卫失败分支（无在途租约/心跳未丢失）复用 LEASE_EXPIRED 信封亦无直断言。属证据分层标注缺口，非功能缺陷。 | 在 error-code-coverage/证据矩阵中标注 LEASE_EXPIRED 由审计 reasonCode + expired 状态承载；可选补一条 fakes 守卫失败路径的 error.code 直断言。 |
| F-03 | info | PR2 | web/test/runtime/rules/ft-e-admission.test.ts | EMPTY_TEXT 精确 RuleResult.code 断言在非 FT 辅助测试；ftRefs FT-C02/E09 仅断言空白判定谓词。规则分支真实产出 EMPTY_TEXT。 | 在 trace/覆盖索引中诚实标注“契约谓词 FT + 规则码辅助测试”分层；冻结 codes.ts 无需改动。 |
| F-04 | info | PR3 | work/desktop-runtime/l2/error-code-coverage.json | 覆盖生成器按文件/标题归因，存在同文件多测试张冠李戴风险（R2-2 已知）；本次独立按函数块复核 46/47 直断言成立，LEASE_EXPIRED 除外。 | 后续可将归因下沉到 test 函数块级；当前不阻断 P0 退出。 |
| F-05 | info | PR3 | web/src/runtime/fakes/runtime.ts | SEQ_CONFLICT 复用为 afterSeq 已回收/非法游标受控错误码（ERR-P3-4 已登记）；CURSOR_RECYCLED/CURSOR_INVALID 落 audit.reasonCode 与信封 detail 字段，信封无非 Schema 字段并经 makeError validateEntity，裁决合规。 | 保持现状；如后续新增专用陈旧游标码再回写闭集。 |

## 13. 结论

P0 §10.2 退出条件实质满足：47 码闭集与 Schema 枚举闭合、retriable 恒 false、ftRefs 与 map 双向一致；130 FT 分组/归属/连续号闭合，14 需求 ADR→工作项→端口/码→FT→证据路径双向可反查；规则层纯净、18 异常有确定性处置与审计；三条 L2 链路在纯内存 Fake 下端到端闭环且磁盘产物经内存驱动器深比较一致；干净克隆全量门禁全绿（660/0、217/0/39、443/0/56、lint 356 零警、build 成功），基线链零回归；证据层级诚实（VLLM-01/GOOG-01/L3-L5 不虚报）；纯新增可回退，既有业务零改动，审核归档链完整。遗留 1 low（trace ADR 标注）+ 1 low（LEASE_EXPIRED 直断言缺口）+ 3 info，均不阻断 P0 退出。

### 证据产物

- `logs/install.log`
- `logs/type.log`
- `logs/lint.log`
- `logs/test.log`
- `logs/test-runtime.log`
- `logs/legacy.log`
- `logs/build.log`
- `logs/l2-probes.log`
- `logs/l2-meta.log`
- `contracts/runtime/v1/ft-coverage-map.json`
- `work/desktop-runtime/l2/trace-matrix.json`
- `work/desktop-runtime/l2/error-code-coverage.json`
- `work/desktop-runtime/l1/pr2-exception-coverage.json`
- `work/desktop-runtime/l1/pr2-rules/index.json`
- `work/desktop-runtime/l2/pr3-runtime/index.json`
- `work/desktop-runtime/l2/walkthrough/`
- `work/desktop-runtime/l2/chain-backup/`
- `work/desktop-runtime/l2/chain-node/`