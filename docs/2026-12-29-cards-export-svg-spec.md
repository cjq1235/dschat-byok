# 学习域成卡与导出增强 Spec（2026-12-29）

> 状态：**v4 草案，待 owner 终审后开工**。本文档是 F1–F4 四项功能的唯一开工依据。
> v4 变更：第二轮对抗性复审——`parseCardAiOutput` 拒绝数组，F2 须新写数组解析器；`createDraftCards` 补签名/来源锚点/组归属设计；导出过滤与 `activeCards` 语义对齐说明；discriminator 序列化规则；svgSanitize 加固清单修正（xlink:href 不全禁、补 SMIL/CSS/javascript: 向量）；RoundMessage 字段 R1 一次到位消除分期矛盾；F2 JSON 契约细化。
> v3 变更：吸收 4 路独立对抗性审查（子代理复核 `web/src` 现状）——apkg due 队列感知映射与导出过滤/脱敏、F2 改 draft 级入库（`createManualCards` 结构性不适用）、图片信息改走 `RoundMessage` 可选字段、归档格式升 v5、`extractSnapshot` 扩展确认为必做、svgSanitize/DOMPurify 加固清单、streaming 中禁用打勾、F2 token 成本与 SVG 累计存储风险补录。
> v2 变更：吸收自评审（`docs/2026-12-29-cards-export-svg-spec-review.md`）——F2 幂等键判别、媒体门槛字段统一、svgJob 会话切换语义、apkg media 失败口径、wasm locateFile 风险、SVG 体积上限、批量部分失败 UX。
> 复审甄别说明：第二轮代理将"代码尚未实现"误报为规格错误（归档 v5、createDraftCards、svgSanitize 加固本就是 R2–R4 交付物，规格职责是定义契约而非断言现状）；有效发现已全部吸收，误报不改规格。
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

- **DDL 固化**：`work/apkg-probe/ddl.sql` 固化为源码常量；`sqlite_stat1/stat4` 为 SQLite 内部统计表，不能手建——固化时**直接剔除** ddl.sql 中这两条 CREATE TABLE 行（探针 `gen.mjs` 已按 `name NOT LIKE 'sqlite_stat%'` 过滤，源码常量化沿用同口径）。
- **media 失败口径**：`images[]` 卡在 R3–R4 窗口（media 未接入前）导出时**按无图导出并在结果摘要中计数提示**（"N 张卡含图片未带入 apkg"），不静默丢、不阻塞整包；R5 接入 media 后失效附件同样降级为占位说明，不中断导出。
- **导出范围与脱敏**：导出过滤 = `deletedAt==null && status!=='candidate'`（与 `activeCards` 的差异是有意的：activeCards 服务"评分激活"语义含 candidate、排除 suspended/orphan；导出服务"内容归档"语义——candidate 未确认不出包，**suspended/orphan 照常导出**，suspended 按 queue=-1 写、orphan 不加额外标记）。apkg 不落 deepchat 内部 ID（`card.id`/`sessionId`/`messageId` 不进 note/card/revlog 任何列）；`deepchat:*` 调度降级标签是唯一有意保留的内部信息。media 文件名规范化为 `media_<n>.<ext>`，不带原始文件名/路径。`col.crt` 由 assembler 写入固定值（导出时刻），due 天数转换以此为基准。
- **三卡型映射**：qa→Basic；cloze→Anki Cloze（`{{cN::}}`，每槽一卡）；diagram→SVG 经 media 打包（必须过 `svgSanitize` 结构守卫）。组关系/模式 A 状态机/96h 封口/日上限**降级为标签**（`deepchat:group:<id>` 前缀），不承诺迁移。
- **调度字段**（R5 增量，v3 修正 due 语义）：`status→type+queue`（new 0/0、learning 1/1、review 2/2、suspended -1）、`interval→ivl`（天）、`ease→factor(×1000)`、`reps/lapses` 直译。**`due` 按 queue 分形写入**（v1/v2 的"review 卡 epoch ms"是错的——Anki legacy `cards.due` 语义按队列不同）：new 卡 `due` = 导出序位（按 createdAt 排序的 ordinal）；learning 卡 `due` = epoch ms（DeepChat `due` 字段直译）；review 卡 `due` = `floor((card.due - col.crt) / 86400000)`（自 collection 创建日起的天数）；suspended 卡保留原 queue=-1 与转换后 due。revlog：`ease` = rating 映射 1–4（again/hard/good/easy）、`usn=-1`（无同步）、`type` 按评分时卡状态映射（learning→0、review→1、其余→1 兜底）、`ivl/lastIvl` 取 history 对应行 interval、`factor` 同 ease×1000。**写入无损、解释有损**：目标牌组若启用 FSRS 会重解释 SM-2 字段，真机验证前一切表述限"字段写入无损"，不宣称等价。

### 3.2 F2 对话成卡（interactive）

**定位（D11，已拍板）**：手动成卡范畴的第四种入口，与半自动/自动**零语义冲突**——不改二者任何判定。

**流程**：

```
长回复消息 →「对话成卡」→ 对话面板（侧栏/弹窗）
 R1: AI 分析回复 → 候选知识点 JSON 数组
     [{ point, suggestedKind, draftFront, draftBack, quote }]
 用户逐项: 确认 / 编辑 / 丢弃 / 合并 / 追问展开 / 换题型
 确认集 → draft 级批量入库（新服务方法，复用幂等键/端口/调度，跳过回合抽取）
```

- **端口**：**新派生 `InteractiveCardComposer` 端口**（v3 明确：不改 `CardAiComposer` 既有 `compose→AiCardDraft` 单卡契约），返回 `InteractiveCardDraft[]`；生产适配器复用 `streamActiveMessage` AsyncGenerator 的 for-await 收集范式（同 `providerCardAiComposer`/`workspaceQa` 现有用法，可抽 `collectStreamText` 助手）；上下文沿用 CardAiComposer 口径——`PROMPT_MAX_CHARS=14k` 总截断 + priorContext 每条 200 字符摘录。
- **零写入**：确认前候选**纯内存态**（面板关闭即弃），确认才写卡——ADR-012 决策 2 自然成立。注意术语：「对话候选」是面板内存态，**不同于** ADR-012 的持久化 `status='candidate'` 候选卡。TD-030（未确认候选污染组评分）由内存态规避；已确认卡与现有手动卡同等待遇，TD-030 本身另案修，不在本 spec 范围。
- **契约**：30s 超时；只接受**顶层 JSON 数组**（无 wrapper），每项恰含 `{point, suggestedKind, draftFront, draftBack, quote}` 五字段，多余字段容忍、缺字段判该项 invalid；非数组/闭合失败整体拒绝、不修补。**新写 `parseInteractiveCardOutput`**——`parseCardAiOutput` 显式拒绝数组（`Array.isArray` 即 invalid），不可复用（v4 修正）。候选数上限 **12 条**（解析后截断并注明）。
- **入库路径修正（v3，评审 blocker 级；v4 补设计）**：`createManualCards(ChatRoundInput[])` **不能**直接承载候选——`ChatRoundInput` 只描述来源回合，`buildCard` 从 question/reply 重新 `extractSnapshot`/`classify` 产出 front/back，N 个候选会产出同一张卡。改为服务层新增 **draft 级入库方法** `createDraftCards(drafts: ConfirmedDraft[], source: ChatSourceAnchor)`：
  - `ConfirmedDraft = { front; backText; kind; tags?; clozeText?; quote?; idempotencyDiscriminator }`；
  - `ChatSourceAnchor` = 现有 `CardSourceRef` 所需锚点（sessionId/questionMessageId/replyMessageId/branchPath/capturedAt），sourceRefs 由 question/reply 摘录 + 各 draft 的 `quote` 构造，webSources 沿用 `collectWebSources(reply.blocks)`；
  - 内部复用 `buildIdempotencyKey`/`checkSourceConsistency`/`port.saveCard`/调度初始化；**跳过** `extractSnapshot`/`classify`（内容已由用户确认定稿），cloze 仍走 `parseCloze`；
  - **组归属**：mode A 下同一回复的 N 个 draft **共享一次 `resolveChatGroup` 结果**（同组），mode B 各自独立卡；
  - 门槛以 draft 文本非空判定，用户确认即 manual 裁量放行；软删恢复/孤儿标记语义与现有手动卡一致。
- **幂等键判别（v2 保留，v4 明确序列化）**：`sourceHash = hashContent([question.content, extracted.backText, reply.id, discriminator])`，`hashContent` 接受 `readonly string[]` 故 discriminator 必须先序列化为字符串：`discriminator = `${index}:${fnv1a32(规范化 point)}``（index 为候选数组下标）；`idempotencyDiscriminator` 作为可选字段加入 `ConfirmedDraft`；`ChatRoundInput` 同步扩展该字段保持向后兼容（不传时行为与现状一致，手动/半自动/自动零影响）。
- **部分失败 UX**：批量结果按 `CreateOutcome[]` 逐项回显成功/复用/拒绝/AI 失败，不把批量当原子操作。
- **分期**：R4 = 候选列表 + 逐项确认 + draft 批量写卡 + 单轮追问；R5 = 合并/拆分/题型切换多轮。

### 3.3 F3 图片成卡

**门槛修复（R1）**：`EligibilityInput` 加 `hasImageContent: boolean`/`hasSvgContent: boolean`（布尔旗标）；`empty_text` 判定放宽为 `!text.trim() && !hasImageContent && !hasSvgContent`。**数据流（v4 修正字段归属与排期）**：图片**不在 reply.blocks**——用户图片是消息级 `FileAttachment[]`（question 侧 `UserMessage.files`），assistant 回复块只有 thinking/text/server_tool；reply 侧 SVG 走 `svgIllustration`（R2 才产生）。`RoundMessage`/`ChatRoundInput` 在 **R1 一次性**加齐可选字段 `imageCount?: number`、`hasImages?: boolean`、`svgContent?: string`（learningHook 组装 input 时填充——`imageCount`/`hasImages` 来自 `question.files` 的 `isImage` 计数，`svgContent` 取 `reply.svgIllustration.svg`，R1 时恒 undefined 无影响）；`cardService` 组 `EligibilityInput` 时读入。手动模式本就用户裁量，天然放行。R6 vision 若引入 reply 侧图片，届时另行定义 `AssistantMessage` 图片载体，不在本 spec。

**存图（D5，已拍板，方案 A 引用式）**：`FlashCard` 加可选 `images: { fileId; name; mime }[]`，指向 IndexedDB 附件原件（与"附件原件在 IndexedDB"架构同构，卡片不复制数据）。`files` 对象存储仅存 `{id, blob}`，name/mime 存于消息 `FileAttachment`——故三元组是**成卡时快照**（兼供 apkg media 命名），fileId 仍指原件。成卡时校验附件存在，失效显示占位。apkg 导出时经 media 通道带出（F1 已预留）。不选内嵌 base64 快照（DB 体积永久膨胀）。**引用计数（R1 必须项）**：会话删除级联清理附件时必须把卡片 `images[].fileId` 计入引用，否则删会话会误清仍被卡引用的图。

**复习渲染（R1）**：卡片视图渲染 images。AI 看图（R6 评估）：`deepseek-v4-flash-vision-exp`（2026-08-21 上线，实验性，base64/URL/Files API 三通道）**显式调用**——消息含图时成卡入口显式提示，失败显式报错、零写入、不降级（ADR-005/012）；图片传输复用 Files API 既有 serverId 管线。

### 3.4 F4 SVG 生成与成卡

**交互模型（状态机）**：

```
回复消息 b：[打勾☐] → svgJob: idle → generating ──→ done（消息下方渲染 SVG 卡）
                                             └──→ failed（占位，可重新打勾）
不阻塞：Promise 异步，不占聊天流；用户继续发 c、d 无影响
并行：b、d 同时打勾 = 两个任务并行；每消息一个 AbortController
取消：生成中再点 = abort；已完成删除需二次确认（D8）
流式中：目标消息 status≠'done' 时打勾置灰禁用（与 inflight 成卡门槛同口径），不对半截回复取快照
```

**会话切换语义（v2 新增）**：svgJob 绑定 `(sessionId, messageId)`。切换会话/工作区**不中断**在途任务（结果仍写回原消息，回到该会话可见）；组件卸载不等于 abort，只有用户显式取消或 App 销毁才终止。面板/页面重进时按 `svgIllustration.status` 恢复展示态（generating 显示进行中占位，done 显示 SVG，failed 显示失败占位）。

**挂点（D7，已拍板）**：消息级附属字段 `svgIllustration?: { status: 'generating'|'done'|'failed'; svg?: string; generatedAt: number }`。**不扩展 ReplyBlock**（动块结构牵 reply 归集/describe/归档 schema）。渲染：`MessageItem` 正文下方多渲染 SafeSvg 卡片区。

**上下文拼装（D6，已拍板：点击瞬间快照，不随后续消息漂移；分支切换按可见分支重算）**：`buildSvgPrompt(history, svgs)` 纯函数——

```
提示词 = 系统模板（版式约束：固定 viewBox、最小字号、禁外部资源）
       + 当前分支可见消息纯文本（14k 总上限；priorContext 每条 200 字符摘录，沿用 learningHook/CardAiComposer 口径）
       + 分支中已生成 SVG 原文注入（8k 上限，超限截断注明）：
         "此前已为该对话生成 SVG 插图，请保持同一主题与风格：<svg>…</svg>"
       + 输出契约：只输出完整 <svg>…</svg>，无其他文字
```

**生成与渲染**：复用 Provider 门面 `streamActiveMessage`（AsyncGenerator）的 for-await 收集范式——同 `providerCardAiComposer`/`workspaceQa` 现有用法，可抽 `collectStreamText` 助手；30s 超时。解析：trim 后必须 `<svg` 开头、`</svg>` 结尾，否则 failed、不修补（ADR-012 口径）。结果过 `svgSanitize` 结构守卫；渲染走 `SafeSvg`（DOMPurify 二次净化）；拒绝/失败统一静态降级占位（管线全现成）。

**失败码口径（`provider_error` 表外非超时错误，C7b 补登）**：除 `stage_timeout` / `timeout_total` / `review_rejected_exhausted` / `review_timeout_exhausted` / `aborted` 五个既有码外，HTTP 4xx/5xx、网络错误、审查 JSON 非法等非超时错误统一落 `provider_error` 表外码。行为口径：**不扣审查修订池、不扣超时重置池、不自动重发、不打回 generator**，零自动重试；与既有「接口/生成失败（非超时），请重试」静态降级文案一致。

**净化加固（v4 修正清单，R2 门禁项）**：现有 `svgSanitize` 正则可被 XML 实体编码（`&lt;script&gt;`）、`data:image/svg+xml`、SMIL 动画向量、`href="javascript:"` 绕过；`SafeSvg` 的 DOMPurify `FORBID_ATTR` 是白名单式枚举、`on*` 事件族列不全。R2 必须扩充（v4 修正：**不全禁 `xlink:href`**——会误伤 `<use xlink:href="#id">` 内部引用，DOMPurify 已做 URI 校验；改为仅禁外部/javascript 协议的 xlink:href）：
- `svgSanitize`：先做 XML 实体解码再匹配；补 `data:image/svg+xml`、`<animate`/`<set`（SMIL）、`href\s*=\s*["']\s*javascript:`、CSS `url(`；`on\w+` 事件族改无前置空格全量匹配（现正则要求 `on` 前有空格可被绕过）；
- `SafeSvg` DOMPurify：`FORBID_ATTR` 由枚举改 `on*` 前缀规则或补全事件族；`xlink:href` 不整体禁，依赖 DOMPurify URI 校验 + svgSanitize 协议检查双保险；
- 加固后仍以"渲染侧 DOMPurify 为最终防线"表述，不宣称首道守卫完备。

**成卡（D9，已拍板）**：手动成卡先行，AI 自动成卡带 SVG 放 R5。
- 门槛：`hasSvgContent`（消息带 SVG 即放行），与 F3 同修法——`EligibilityInput` 统一为 `hasImageContent`/`hasSvgContent` 两个独立布尔，由 `RoundMessage.svgContent`/`imageCount` 经 `cardService` 读入（见 §3.3）。
- **体积上限（v2 新增）**：`svgIllustration.svg` 单条 ≤ **256KB**（字符数），超限判 failed 不写库，防单条消息撑爆 IndexedDB 记录与归档 ZIP。
- **快照（v3 确认缺口，R2 必做）**：`extractSnapshot(blocks)` 只识别 blocks 内 `kind==='view'` 的 `svg` 字段，**看不到消息级 `svgIllustration`**——须扩展签名 `extractSnapshot(blocks, svgIllustration?)`，命中时向 `backBlocks` 追加 view 块；`ChatRoundInput` 经 `RoundMessage.svgContent` 传入。
- 卡片形态：SVG 作为 `backBlocks` 的 `{type:'view', kind:'raw-svg', svg}` 进卡；**不动 13 类 visualRegistry**（自由 SVG 非结构化视图）。`kind` 取值 R2 先核实 `visualRegistry.validate` 的实际调用点——若导入/处理路径会拦 `unknown_kind`，则改用 `'draw'`；`CardsPanel.tsx` 已按 `block.svg` 直渲 SafeSvg（已核实现成，R2 仅回归验证，不算新工作）。卡型分类不变，SVG 与图片同层的卡面富媒体。
- **无 PNG 管线**：SVG→canvas→PNG 在老 WebView（TD-018 同款环境）兼容性风险高于 SVG 直渲；SafeSvg 净化失败→静态占位的降级链已够。若真机 SVG 渲染出问题，兜底是占位+保留原文，不是 PNG 转换。

**生成模型（D10，已拍板）**：默认走当前活动通道；SVG 为纯文本生成，不涉及视觉模型。当前通道生成质量不保证——失败即 `failed` 显式占位，**不自动换通道**（ADR-005 决策 4），用户可手动切通道后重试。

## 4. 数据与兼容性

| 面 | 变更 | 兼容口径 |
|---|---|---|
| IndexedDB 消息 | `svgIllustration` 可选字段 | 对象存储无 schema 约束、新字段不建索引 → 不动 DB 版本；旧数据无字段 = 无插图 |
| IndexedDB 卡片 | `images[]` 可选字段 | 同上：普通字段不建索引，不动 DB 版本；旧卡无字段 = 无图 |
| 归档 ZIP | **新增 v5**：消息 schema 加 `svgIllustration` 可选字段 | `toArchive`/`toLocal`/`format.ts`/`schema.ts` 是**严格字段映射**而非"忽略未知字段"——不显式加字段往返即丢。v5 为 R2 新交付物（`EXPORT_FORMAT_VERSION` 4→5 + `MIN/MAX` 兼容窗口定义 + 双向映射 + 校验），v4 旧包可读（字段缺省按无插图）；卡片 `images[]` 不进聊天归档，经 apkg media 带出 |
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
| R1 缺陷修复 | F3 门槛（`RoundMessage` 可选 `imageCount`/`hasImages` + `EligibilityInput.hasImageContent`）+ `images[]` + 引用计数（会话级联）+ 复习渲染 | 单测 + 无头端到端 |
| R2 SVG MVP | F4 任务编排 + 消息字段 + 归档 **v5** 往返 + `extractSnapshot` 扩展（已核实必做）+ svgSanitize/DOMPurify 加固 + 聊天渲染 + 门槛 + 手动成卡带 SVG | 纯函数单测（prompt 拼装/契约解析/净化新模式）+ 无头端到端（打勾→生成→渲染→成卡→复习→归档往返） |
| R3 apkg MVP | F1 mapping + assembler + 懒加载（rspack `.wasm` 规则 + `locateFile` 显式 URL）+ 管理页导出入口（new 态、qa+cloze、无 media）+ 导出过滤（candidate/软删）+ due 队列感知映射 + media 命名规范化 | Node 解包核验 zip/SQLite 结构（含 due 各 queue 抽查）+ 无头下载核验 |
| R4 对话成卡 MVP | F2 `InteractiveCardComposer` + `parseInteractiveCardOutput`（数组契约）+ 候选列表 + 逐项确认 + `createDraftCards`（含组归属/来源锚点设计）+ `idempotencyDiscriminator` + 单轮追问 | 端口夹具 + 幂等互异单测 + 无头端到端 |
| R5 增强 | F1 调度字段全量 + diagram media；F4 AI 成卡带 SVG；F2 合并/拆分/多轮 | 各带无头探针 |
| R6 评估 | vision 看图（F3）；模型主动建议出图（F4）；F1 legacy2 | 需 owner 逐项批准 |

## 7. 测试矩阵（按功能 × 层）

- **纯函数单测**：`buildSvgPrompt`（截断/注入/无图分支）；SVG 契约解析（拒绝修补/256KB 上限）；`svgSanitize` 新模式（实体编码/`data:image/svg+xml`/`xlink:href`/全量 `on*`）；`apkgMapping`（三卡型、due 四 queue 分形、revlog 映射、标签降级、candidate/软删过滤、含图卡无 media 降级计数、脱敏无内部 ID）；F2 候选 JSON 解析（含 12 条上限）；`createDraftCards` 幂等——同回复多 draft 键互异、不传 discriminator 与现状一致；归档 v5 往返 `svgIllustration` 不丢。
- **端口夹具**：svgJob 状态机（done/failed/abort/并发/会话切换不丢任务/streaming 禁用）；SqlitePort 注入；InteractiveCardComposer 超时/错误路径。
- **无头 Chromium**：F4 全链路端到端（含归档导出→导入往返）；F1 下载→解包核验；F2 面板交互；附件引用计数（删会话不误清卡引用图）。
- **真机待验（不顶替）**：AnkiDroid apkg 导入（记录数/正反面/标签/due 解释，对齐 ADR-012 决策 4 证据标准）；调度字段解释；老 WebView wasm 能力（sql.js locateFile）与 SVG 渲染（SMIL/defer 坑先例）；vision 模型真实链路。

## 8. 风险与缓解

1. **老 WebView WASM 不支持**（R3，高）：minSdk 24 部分设备 WebView 过老。导出入口能力探测，不可用显式降级提示，不白屏不静默失败（TD-018 同源教训）。
2. **sql.js wasm 定位在壳内资产基址下失效**（R3，高）：WebView 加载基址非标准 http（assets/壳内 scheme），`sql.js` 的 `locateFile` 默认按脚本相对路径找 wasm，rspack asset publicPath 在壳内的表现必须无头验证；预案是 wasm 作为独立 asset 显式注入可解析 URL，解析失败走风险 1 的降级提示。R3 门禁含新增 `{test:/\.wasm$/}` asset 规则与 locateFile 显式 URL 的无头验证。
3. **生成质量参差**（F4，中）：版式崩坏无害但不美观——提示词版式约束 + 用户重新生成；不做自动重试。
4. **消息 schema 兼容**（F4，中）：归档已升 v5 显式映射（v3 修正）；IndexedDB 侧可选字段不建索引故不动版本；归档往返进无头探针。
5. **调度字段语义**（F1，中）：FSRS 重解释 + `due` 三分形转换依赖 `col.crt`，表述限"写入无损"，真机验证前不宣称等价；due 转换错误会导致 Anki 端复习日期整体漂移，R3 门禁必须含四 queue 抽查核验。
6. **token 成本**（F2+F4，中）：F4 每次生成消耗分支全文（≤14k）+SVG 注入（≤8k）；F2 每次分析同样量级上下文且产出 ≤12 候选——长回复单次交互 token 成本不低，但均为显式动作、单轮一次，可接受；不做自动重试天然限频。
7. **SVG 累计存储**（F4，低-中）：单条 ≤256KB 但无累计上限；重度使用会话 SVG 全量进归档 ZIP 致包体膨胀。缓解：不自动清理（用户数据主权），归档体积异常时在导出摘要提示；如真机反馈存储压力再评估。
8. **vision 实验模型**（R6，中）：可用性/定价可能变化；批准前不动代码。
9. **apkg 隐私**（F1，低）：导出物可能分享（AnkiWeb），已规定不落内部 ID、media 文件名规范化；`deepchat:*` 标签含 group id 属有意保留，风险自担已在决策中明示。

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
| D13 | F2 入库路径（v3 新增） | draft 级 `createDraftCards` 替代复用 `createManualCards`（后者从回合重抽取，结构性不适用）；复用幂等/端口/调度 |
| D14 | 归档格式（v3 修正） | 升 v5 显式加 `svgIllustration` 往返；v2"读取器忽略未知字段"假设错误 |
| D15 | apkg due 映射（v3 修正） | 按 queue 分形：new=序位、learning=epoch ms、review=自 col.crt 天数；v1/v2"review 卡 epoch ms"错误 |
| D16 | 图片/SVG 信息通道（v3 修正，v4 明确排期） | `RoundMessage`/`ChatRoundInput` 加可选 `imageCount`/`hasImages`/`svgContent`，R1 一次到位、learningHook 填充；图片不在 reply.blocks |
| D17 | F2 解析与入库细化（v4 新增） | 数组契约须新写 `parseInteractiveCardOutput`（`parseCardAiOutput` 拒数组）；`createDraftCards` 显式签名 + 同组归属 + discriminator 序列化 `${index}:${fnv(point)}` |

## 10. 待 owner 确认

1. 本 spec 整体批准（批准后 R1 可开工；R6 各项届时逐项批）。
2. D1–D16 有无记错的拍板（尤其 D5 引用式、D6 快照、D11 内存态、D13 draft 入库、D15 due 映射——v3 新增/修正项需 owner 过目）。
3. 分支策略：R1–R4 各自独立分支，还是单一 feature 分支分段合入。
