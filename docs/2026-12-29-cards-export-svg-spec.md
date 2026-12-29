# 学习域成卡与导出增强 Spec（2026-12-29）

> 状态：**v2 草案，待 owner 终审后开工**。本文档是 F1–F4 四项功能的唯一开工依据。
> v2 变更：吸收自评审（`docs/2026-12-29-cards-export-svg-spec-review.md`）——F2 幂等键判别、媒体门槛字段统一与推导位置、svgJob 会话切换语义、apkg media 失败口径、wasm locateFile 风险、SVG 体积上限、批量部分失败 UX。
> 前置不变：真机 P0 优先于本 spec 全部任务；每增量独立门禁（`pnpm type/test/lint` 全绿 + 无头探针），真机项单列待验，沙箱结果不顶替。
> 调研底稿：`docs/reference/fsrs-anki-export-research.md`（apkg/FSRS）、`work/apkg-probe/`（gen.mjs 已自检通过）。

## 1. 背景与目标

现有学习域成卡与导出的四个缺口：

| # | 缺口 | 现状 | 目标 |
|---|---|---|---|
| F1 | Anki 导出只有 CSV | 丢挖空结构、调度进度、组关系；CSV 契约经真机验证（ADR-012 决策 4） | 新增 `.apkg` 导出，结构与调度字段可迁移 |
| F2 | 长回复只能整段成卡 | 半自动/自动是单轮单卡；长复杂回复成卡质量差 | 对话式逐知识点确认后批量成卡（手动范畴，与半自动/自动不冲突） |
| F3 | 带图片消息无法成卡 | `empty_text` 门槛只认文字块；卡片无处存图 | 图片消息可成卡，图随卡走 |
| F4 | 聊天学习无图形化 | 用户偏好图形交流；渲染/净化管线现成但无生成侧 | 消息级"打勾生成 SVG"，不阻塞对话、跨消息上下文复用；SVG 可成卡 |

## 2. 既有约束（不可违反，违反即停止问 owner）

1. **ADR-002**：纯静态前端 + 无自建后端。不引入 Python（genanki 本体据此否决）。
2. **ADR-004**：规则纯函数化、端口注入；副作用收口适配层。新依赖须经 owner 批准并精确锁版本。
3. **ADR-005 决策 4**：禁止自动切换 Provider/模型/Key；显式用户动作不受限；失败零自动重试、不跨通道降级。
4. **ADR-012 决策 2**：AI 失败零写入；只接受完整闭合输出，不修补。
5. **ADR-012 决策 4**：CSV 导出契约不变，apkg 为新增并存格式。
6. **ADR-011 决策 3**：导出菜单仅在管理页。
7. **TD-011 教训**：领域编排不直接依赖浏览器定时器/wasm，原语走端口。
8. **证据分层**（AGENTS.md §5）：单测/无头/真机分开标注；无 CI，证据 = 命令 + 退出码 + commit。

## 3. 功能规格

### 3.1 F1 apkg 导出

**路线决策（D1–D4，已拍板）**：自写生成器。genanki（Python，违 ADR-002）与 genanki-js（不支持调度字段注入——genanki 系定位是"造新卡"，全为 new 态）均不引入。`sql.js`（精确锁版本）为唯一新增运行时依赖，懒加载；ZIP 层复用既有自写 `zipWriter.ts`（历史备份同款），不引 JSZip。格式走 **legacy1**（`collection.anki2`，schema 11）：全客户端可导入（含旧 AnkiDroid），`work/apkg-probe/gen.mjs` 已自检通过。legacy2/latest（zstd+protobuf）不做。

**分层（ADR-004 端口纪律）**：

```
FlashCard[]
 → learning/services/apkgMapping.ts      纯函数：→ ApkgData{notes,cards,revlog,media[]}
 → apkgAssembler（接收 SqlitePort 注入，不 import sql.js）
 → 浏览器适配：懒加载 sql.js wasm（rspack asset 处理）
 → 管理页导出菜单 + Blob 下载（与历史 ZIP 导出同款）
```

- **DDL 固化**：`work/apkg-probe/ddl.sql` 固化为源码常量；`sqlite_stat1/stat4` 为 SQLite 内部统计表，不能手建，须过滤（探针踩坑已记录）。
- **media 失败口径**：`images[]` 卡在 R3–R4 窗口（media 未接入前）导出时**按无图导出并在结果摘要中计数提示**（"N 张卡含图片未带入 apkg"），不静默丢、不阻塞整包；R5 接入 media 后失效附件同样降级为占位说明，不中断导出。
- **三卡型映射**：qa→Basic；cloze→Anki Cloze（`{{cN::}}`，每槽一卡）；diagram→SVG 经 media 打包（必须过 `svgSanitize` 结构守卫）。组关系/模式 A 状态机/96h 封口/日上限**降级为标签**（`deepchat:group:<id>` 前缀），不承诺迁移。
- **调度字段**（R5 增量）：`status→type+queue`（new 0/0、learning 1/1、review 2/2、suspended -1）、`interval→ivl`、`ease→factor(×1000)`、`due`（review 卡 epoch ms）、`reps/lapses` 直译、`history→revlog` 行。**写入无损、解释有损**：目标牌组若启用 FSRS 会重解释 SM-2 字段，真机验证前一切表述限"字段写入无损"，不宣称等价。

### 3.2 F2 对话成卡（interactive）

**定位（D11，已拍板）**：手动成卡范畴的第四种入口，与半自动/自动**零语义冲突**——不改二者任何判定。

**流程**：

```
长回复消息 →「对话成卡」→ 对话面板（侧栏/弹窗）
 R1: AI 分析回复 → 候选知识点 JSON 数组
     [{ point, suggestedKind, draftFront, draftBack, quote }]
 用户逐项: 确认 / 编辑 / 丢弃 / 合并 / 追问展开 / 换题型
 确认集 → 批量走既有 createManualCards 管线（幂等键、candidate 策略全复用）
```

- **端口**：`CardAiComposer` 加 `composeInteractive`，或派生 `InteractiveCardComposer` 端口；生产适配器复用 `streamActiveMessage` Provider 门面与 `workspaceQa` 的 LearningQa 版本记录先例；上下文拼装复用 `learningHook` 的 priorContext 机制。
- **零写入**：确认前候选**纯内存态**（面板关闭即弃），确认才写卡——ADR-012 决策 2 自然成立，且避开 TD-030（候选卡污染组评分）雷区。
- **契约**：30s 超时；只接受完整闭合 JSON，拒绝修补（沿用 `parseCardAiOutput`）。候选数上限 **12 条**（超出截断并注明，防长回复爆炸式候选撑爆面板与 token）。
- **幂等键判别（v2 新增，必须项）**：`buildIdempotencyKey` 由 `sessionId+questionMessageId+replyMessageId+sourceHash` 构成，而 `sourceHash` 只含 `question.content + extracted.backText + reply.id`——同一回复的多个候选**哈希完全相同**，批量 `createManualCards` 会全部命中同一键、除第一张外全返回 `reused`。修法：`ChatRoundInput` 增加可选 `idempotencyDiscriminator`（取候选 point 的稳定标识，如数组下标+规范化 point 文本哈希），`cardService` 将其混入 `sourceHash` 输入；不传时行为与现状一致（手动/半自动/自动零影响）。
- **部分失败 UX**：`createManualCards` 已是逐条独立校验、单条失败不中断其余；面板须按 `CreateOutcome[]` 逐项回显成功/复用/拒绝/AI 失败，不把批量当原子操作。
- **分期**：R4 = 候选列表 + 逐项确认 + 批量写卡 + 单轮追问；R5 = 合并/拆分/题型切换多轮。

### 3.3 F3 图片成卡

**门槛修复（R1）**：`EligibilityInput` 加 `hasImageContent: boolean`；`empty_text` 判定放宽为 `!text.trim() && !hasImageContent`；图片块计数**由 `cardService.eligibility()` 从 `input.reply.blocks` 直接推导**（与既有 `isTemplate`/`hasToolOnly` 同款做法），`learningHook` 与 `ChatRoundInput` 均不改动。手动模式本就用户裁量，天然放行。

**存图（D5，已拍板，方案 A 引用式）**：`FlashCard` 加可选 `images: { fileId; name; mime }[]`，指向 IndexedDB 附件原件（与"附件原件在 IndexedDB"架构同构，卡片不复制数据）。成卡时校验附件存在，失效显示占位。apkg 导出时经 media 通道带出（F1 已预留）。不选内嵌 base64 快照（DB 体积永久膨胀）。

**复习渲染（R1）**：卡片视图渲染 images。AI 看图（R6 评估）：`deepseek-v4-flash-vision-exp`（2026-08-21 上线，实验性，base64/URL/Files API 三通道）**显式调用**——消息含图时成卡入口显式提示，失败显式报错、零写入、不降级（ADR-005/012）；图片传输复用 Files API 既有 serverId 管线。

### 3.4 F4 SVG 生成与成卡

**交互模型（状态机）**：

```
回复消息 b：[打勾☐] → svgJob: idle → generating ──→ done（消息下方渲染 SVG 卡）
                                             └──→ failed（占位，可重新打勾）
不阻塞：Promise 异步，不占聊天流；用户继续发 c、d 无影响
并行：b、d 同时打勾 = 两个任务并行；每消息一个 AbortController
取消：生成中再点 = abort；已完成删除需二次确认（D8）
```

**会话切换语义（v2 新增）**：svgJob 绑定 `(sessionId, messageId)`。切换会话/工作区**不中断**在途任务（结果仍写回原消息，回到该会话可见）；组件卸载不等于 abort，只有用户显式取消或 App 销毁才终止。面板/页面重进时按 `svgIllustration.status` 恢复展示态（generating 显示进行中占位，done 显示 SVG，failed 显示失败占位）。

**挂点（D7，已拍板）**：消息级附属字段 `svgIllustration?: { status: 'generating'|'done'|'failed'; svg?: string; generatedAt: number }`。**不扩展 ReplyBlock**（动块结构牵 reply 归集/describe/归档 schema）。渲染：`MessageItem` 正文下方多渲染 SafeSvg 卡片区。

**上下文拼装（D6，已拍板：点击瞬间快照，不随后续消息漂移；分支切换按可见分支重算）**：`buildSvgPrompt(history, svgs)` 纯函数——

```
提示词 = 系统模板（版式约束：固定 viewBox、最小字号、禁外部资源）
       + 当前分支可见消息纯文本（14k 字符上限，沿用 CardAiComposer 截断口径）
       + 分支中已生成 SVG 原文注入（8k 上限，超限截断注明）：
         "此前已为该对话生成 SVG 插图，请保持同一主题与风格：<svg>…</svg>"
       + 输出契约：只输出完整 <svg>…</svg>，无其他文字
```

**生成与渲染**：复用 Provider 门面 `streamActiveMessage` 完整收集（await 到流结束拼接，零新增协议代码）；30s 超时。解析：trim 后必须 `<svg` 开头、`</svg>` 结尾，否则 failed、不修补（ADR-012 口径）。结果过 `svgSanitize` 结构守卫；渲染走 `SafeSvg`（DOMPurify 二次净化）；拒绝/失败统一静态降级占位（管线全现成）。

**成卡（D9，已拍板）**：手动成卡先行，AI 自动成卡带 SVG 放 R5。
- 门槛：`hasSvgContent`（消息带 SVG 即放行），与 F3 同修法——`EligibilityInput` 统一为 `hasImageContent`/`hasSvgContent` 两个独立布尔，均由 `cardService.eligibility()` 从 `reply.blocks` 推导（见 §3.3）。
- **体积上限（v2 新增）**：`svgIllustration.svg` 单条 ≤ **256KB**（字符数），超限判 failed 不写库，防单条消息撑爆 IndexedDB 记录与归档 ZIP。
- 快照：`RoundBlock.svg` 字段已存在，核实 `extractSnapshot` 对 svg 块的识别，未处理则补（R2 唯一可能动学习域管线之处）。
- 卡片形态：SVG 作为 `backBlocks` 的 `{type:'view', kind:'raw-svg', svg}` 进卡；**不动 13 类 visualRegistry**（自由 SVG 非结构化视图）；卡型分类不变，SVG 与图片同层的卡面富媒体。
- 复习渲染：`CardsPanel.tsx` 渲染 backBlocks 时 view 块接 SafeSvg（R2）。
- **无 PNG 管线**：SVG→canvas→PNG 在老 WebView（TD-018 同款环境）兼容性风险高于 SVG 直渲；SafeSvg 净化失败→静态占位的降级链已够。若真机 SVG 渲染出问题，兜底是占位+保留原文，不是 PNG 转换。

**生成模型（D10，已拍板）**：默认走当前活动通道；SVG 为纯文本生成，不涉及视觉模型。

## 4. 数据与兼容性

| 面 | 变更 | 兼容口径 |
|---|---|---|
| IndexedDB 消息 | `svgIllustration` 可选字段 | 不动 DB 版本；旧数据无字段 = 无插图 |
| IndexedDB 卡片 | `images[]` 可选字段 | 旧卡无字段 = 无图；DB 版本不动 |
| 归档 ZIP | v4 消息 schema 加可选字段 | 沿用"读取器忽略未知字段"先例；旧包可读，新字段缺失按无插图 |
| apkg | legacy1 schema 11 | 全客户端可导入；写入端固定 DDL |
| CSV | 不变 | ADR-012 决策 4 |

## 5. 非目标（本 spec 明确不做）

- legacy2/latest apkg 格式（zstd+protobuf）；FSRS 调度核升级（维持 SM-2，仅评估见调研文档 §7）。
- PNG 兜底管线；模型主动建议出图（评估放 R6）。
- 改动半自动/自动成卡语义；组件层 jsdom 单测（TD-001 边界不变）。
- vision 看图成卡（R6 评估项，批准前不动）。

## 6. 分期实施（每增量独立门禁 + 真机待验标注）

| 增量 | 内容 | 关键门禁 |
|---|---|---|
| R1 缺陷修复 | F3 门槛 + `images[]` + 复习渲染 | 单测 + 无头端到端 |
| R2 SVG MVP | F4 任务编排 + 消息字段 + 聊天渲染 + 门槛 + extractSnapshot 核实 + 手动成卡带 SVG + 复习渲染 | 纯函数单测（prompt 拼装/契约解析）+ 无头端到端（打勾→生成→渲染→成卡→复习） |
| R3 apkg MVP | F1 mapping + assembler + 懒加载 + 管理页导出入口（new 态、qa+cloze、无 media） | Node 解包核验 zip/SQLite 结构 + 无头下载核验 |
| R4 对话成卡 MVP | F2 候选列表 + 逐项确认 + 批量写卡 | 端口夹具 + 无头端到端 |
| R5 增强 | F1 调度字段 + diagram media；F4 AI 成卡带 SVG；F2 合并/拆分/多轮 | 各带无头探针 |
| R6 评估 | vision 看图（F3）；模型主动建议出图（F4）；F1 legacy2 | 需 owner 逐项批准 |

## 7. 测试矩阵（按功能 × 层）

- **纯函数单测**：`buildSvgPrompt`（截断/注入/无图分支）；SVG 契约解析（拒绝修补/256KB 上限）；`apkgMapping`（三卡型、调度字段、标签降级、回收站过滤、含图卡无 media 降级计数）；F2 候选 JSON 解析（含 12 条上限）；`idempotencyDiscriminator` 混入后同回复多候选键互异、不传时与现状一致。
- **端口夹具**：svgJob 状态机（done/failed/abort/并发/会话切换不丢任务）；SqlitePort 注入；InteractiveCardComposer 超时/错误路径。
- **无头 Chromium**：F4 全链路端到端；F1 下载→解包核验；F2 面板交互。
- **真机待验（不顶替）**：AnkiDroid apkg 导入（记录数/正反面/标签，对齐 ADR-012 决策 4 证据标准）；调度字段解释；老 WebView wasm 能力（sql.js）与 SVG 渲染（SMIL/defer 坑先例）；vision 模型真实链路。

## 8. 风险与缓解

1. **老 WebView WASM 不支持**（R3，高）：minSdk 24 部分设备 WebView 过老。导出入口能力探测，不可用显式降级提示，不白屏不静默失败（TD-018 同源教训）。
2. **sql.js wasm 定位在壳内资产基址下失效**（R3，高）：WebView 加载基址非标准 http（assets/壳内 scheme），`sql.js` 的 `locateFile` 默认按脚本相对路径找 wasm，rspack asset publicPath 在壳内的表现必须无头验证；预案是 wasm 作为独立 asset 显式注入可解析 URL，解析失败走风险 1 的降级提示。
2. **生成质量参差**（F4，中）：版式崩坏无害但不美观——提示词版式约束 + 用户重新生成；不做自动重试。
3. **消息 schema 兼容**（F4，中）：附属字段方案已把侵入降到最低；归档往返进无头探针。
4. **调度字段语义**（F1，中）：FSRS 重解释，表述限"写入无损"，真机验证前不宣称等价。
5. **token 成本**（F4，低）：每次生成消耗分支全文+SVG 注入，显式动作可接受。
6. **vision 实验模型**（R6，中）：可用性/定价可能变化；批准前不动代码。

## 9. 决策记录（2026-12-29，与 owner 对齐）

| # | 决策 | 结论 |
|---|---|---|
| D1 | apkg 生成器 | 自写（sql.js + 自写 zipWriter）；否决 genanki（Python 违 ADR-002）与 genanki-js（不支持调度字段注入） |
| D2 | 新增依赖 | 仅 sql.js（精确锁版本、懒加载、wasm 资产 rspack 处理） |
| D3 | apkg 格式 | legacy1（schema 11）先行；legacy2/latest 不做 |
| D4 | CSV | 并存不替换（ADR-012 决策 4） |
| D5 | 存图 | 引用式 `images[]` → IndexedDB 原件；否决内嵌 base64 |
| D6 | SVG 上下文 | 点击瞬间快照；分支内复用含已生成 SVG 原文 |
| D7 | SVG 挂点 | 消息级附属字段；不动 ReplyBlock |
| D8 | SVG 删除 | 已完成删除需二次确认；生成中再点 = abort |
| D9 | SVG 成卡 | 手动先行；`raw-svg` view 块不动 visualRegistry；无 PNG 管线 |
| D10 | SVG 生成通道 | 默认当前活动通道（纯文本生成，不涉视觉模型） |
| D11 | 对话成卡定位 | 手动范畴第四入口，与半自动/自动零冲突；候选纯内存、确认才写卡 |
| D12 | 分期 | R1→R6 按 §6；R6 各项需 owner 逐项批准 |

## 10. 待 owner 确认

1. 本 spec 整体批准（批准后 R1 可开工；R6 各项届时逐项批）。
2. D1–D12 有无记错的拍板（尤其 D5 引用式、D6 快照、D11 内存态三项，之前的对话中是推荐口径）。
3. 分支策略：R1–R4 各自独立分支，还是单一 feature 分支分段合入。
