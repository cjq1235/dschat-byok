# 学习域成卡与导出增强 执行计划（2026-12-29）

> 配套 spec：`docs/2026-12-29-cards-export-svg-spec.md`（v4）。本计划把 spec 细化到普通工程师可执行的程度：
> spec 中所有「R2/R3 先核实」项已用代码证据关闭（§2）；spec 未覆盖的执行细节已补齐（§3）；
> 每增量列出工作项、改动文件、类型签名、测试与门禁（§4–§8）。
> 状态：**已拍板（2026-12-29），R1 可开工，R3 可并行**。spec §10-1 由 owner 授权按 review 结论把握（D1–D17 摘要已另行提供过目，可随时逐条否决）；§10-3 = R1+R3 并行、R2/R4 串行；新增四项拍板记录见 §11。
> 前置不变：真机 P0 优先；每增量独立门禁（`pnpm type/test/lint` 全绿 + 无头探针）；本 spec 的真机验收经 owner 拍板**整体延后**（§3.1/§9），不设增量门禁。

## 1. Review 结论：spec 靠谱吗

**总体判断：靠谱，可作为开工依据。** v4 已经吸收了四轮对抗性复审，结构性风险（createManualCards 不可复用、
due 语义、归档严格映射、数组解析器）都在正确方向上。本次 review 逐条对照代码验证了 spec 的承重断言（§1.1），
另发现 **1 个中等缺口（真机二进制落盘）+ 4 个未定细节**（§1.2），全部在本计划中补齐，不需要回炉 spec。

### 1.1 已验证为正确的承重断言（证据）

| Spec 断言 | 代码证据 | 结论 |
|---|---|---|
| `createManualCards` 结构性不适用，须新写 draft 级入库 | `cardService.ts:236` `buildCard` 从 `input.reply.blocks` 重新 `extractSnapshot` + `classify` 产 front/back，N 个候选会产出同一张卡 | 正确，D13 成立 |
| `extractSnapshot` 看不到消息级 `svgIllustration`，须扩展 | `cardService.ts:109-141` 只扫 `blocks`（thinking/text/view），view 块 `kind` 缺省回 `'draw'` | 正确，R2 扩展必做 |
| 卡面 SVG 渲染现成，`raw-svg` 不会被拦 | `CardsPanel.tsx:312` `CardFace` 只判 `block.type==='view' && Boolean(block.svg)`，不看 kind；`visualRegistry.validate` **生产代码零调用点**（仅 `web/test/learningVisualRegistry.test.ts` 引用）；`blocks.ts:118` 的 `VIEW_KINDS` 过滤只作用于**模型输出解析**，不作用于已入库的 `backBlocks` | 正确，D9 可定案（见 §2.1） |
| 图片在 question 侧 `files`，不在 reply.blocks | `types.ts:24-28` `FileAttachment{id,serverId,name,size,isImage,mimeType}`；`store.ts:634-645` 用户消息组装；`learningHook.ts:51-55` 当前未透传 | 正确，D16 成立 |
| 归档是严格字段映射，须升 v5 | `format.ts:12` `EXPORT_FORMAT_VERSION=4`、`schema.ts:228-235` 版本窗口；`toArchive.ts`/`toLocal.ts` 逐字段映射 | 正确，D14 成立 |
| DOMPurify `FORBID_ATTR` 事件枚举不全 | `SafeSvg.tsx:13-18` 现配置枚举 `onload/onclick/onerror/onmouseover`；但 DOMPurify **默认即移除全部 `on*` 事件属性**（未用 `ADD_ATTR` 时非枚举依赖） | 基本正确，加固清单按 §3.4 精化 |
| 文本导出走原生桥 | `CardsPanel.tsx:154-159` `DeepChatDownload.saveTextFile`；真机 JSON/MD/CSV 通过（handoff.md:32） | 正确，但 apkg 是二进制，见 §3.1 |

### 1.2 发现的缺口（本计划补齐，不回炉 spec）

| # | 缺口 | 严重度 | 处置 |
|---|---|---|---|
| A | **apkg 真机落盘路径未闭环**：spec「Blob 下载（与历史 ZIP 导出同款）」——但该同款路径本身真机未验收（handoff.md:35/98「v4 ZIP 真机往返未验收」）；壳 `MainActivity.java` 只有 `saveTextFile`（`isAllowedTextDownload` 白名单仅 json/md/csv 三种 mime），**无 DownloadListener**，Android WebView 对 blob: URL 的 `<a download>` 默认无动作 | 中（真机白干风险） | **已拍板（2026-12-29）**：真机验收整体延后；R3 交付无头+浏览器路径，壳桥不做，见 §3.1 |
| B | **overdue review 卡 due 为负**：`due = floor((card.due - col.crt)/86400000)`，col.crt=导出时刻，逾期卡得负天数；负值虽在 Anki DB 合法，但 AnkiDroid 旧端队列解释未验证 | 低-中 | §3.2：clamp 到 0 |
| C | revlog `time` 列、learning 卡 `left` 列、revlog `id` 唯一性未定 | 低 | §3.3：`time=0`、`left=0`、revlog id 唯一毫秒 |
| D | svgSanitize/DOMPurify 加固清单可再精化（SMIL 标签进 DOMPurify `FORBID_TAGS` 比枚举事件更强；`<style>` 元素两道防线都该拒） | 低 | §3.4 |

## 2. 「先核实」项定案（已关闭，工程师直接照做）

### 2.1 D9：卡面 view 块 kind 用 `'raw-svg'`，不回退 `'draw'`

证据见 §1.1 第 3 行。定案：

- SVG 成卡时向 `backBlocks` 追加 `{ type: 'view'; kind: 'raw-svg'; svg }`。
- **不要**把 `'raw-svg'` 加进 `blocks.ts` 的 `VIEW_KINDS`（chat 侧模型输出解析不该认领该 kind；SVG 只走消息级 `svgIllustration` 通道）。
- **不要**动 `visualRegistry.ts`（生产无调用点，13 类注册表维持现状）。
- `CardFace` 现有查找 `backBlocks.find(b => b.type==='view' && b.svg)` 命中即渲染 SafeSvg，无需改 `CardsPanel.tsx`（R2 仅回归验证）。

### 2.2 D16 细化：`RoundMessage` 载体字段定案

spec D16 定的字段是 `imageCount/hasImages/svgContent`。但「成卡时快照 `images[]` 三元组」需要 fileId/name/mime，
计数/布尔无法承载。定案（对 D16 的落地细化；**owner 已认可 2026-12-29**，见 §11-2）：

```ts
// cardService.ts RoundMessage 追加两个可选字段（question 与 reply 共用同一接口）：
imageFiles?: { fileId: string; name: string; mime: string }[]  // learningHook 从 question.files 的 isImage 项构造
svgContent?: string                                            // learningHook 取 reply.svgIllustration?.svg；R1 恒 undefined
```

- `imageCount`/`hasImages` 不单独设字段——由 `imageFiles.length` 派生，消除冗余。
- `EligibilityInput`（cardEligibility.ts）追加 `hasImageContent: boolean`、`hasSvgContent: boolean`，由 cardService 组装时从 `imageFiles`/`svgContent` 派生（见 §4）。

### 2.3 svgJob 状态归属

任务跨会话存活 ⇒ **模块级 zustand store**（不挂在组件里）：新建 `web/src/services/chat/svgJobStore.ts`，
`Map<messageId, { sessionId; status: 'generating' | 'done' | 'failed'; controller?: AbortController }>`。
写回链路：chatStore 新增 action `setSvgIllustration(sessionId, messageId, illustration)`——更新 session 内 assistant
消息的 `svgIllustration` 字段并走既有 `saveSession` 持久化（`store.ts:216`）。组件卸载不 abort，仅显式取消/App 销毁终止。

### 2.4 归档 v5 字段位置

`svgIllustration` 挂在 **assistant 消息 fragment 顶层**（`format.ts` 的 assistant fragment 类型加可选字段），
命名沿用归档 snake_case：`svg_illustration?: { status: 'generating'|'done'|'failed'; svg?: string; generated_at: number }`。
版本窗口：`EXPORT_FORMAT_VERSION` 4→5，`MIN_EXPORT_FORMAT_VERSION` 保持 3（旧包字段缺省按无插图读取，读 v3/v4 不受影响）。

### 2.5 F2 组内 seq 循环结构

mode A 下 N 个 draft 共享一次 `resolveChatGroup` 结果，但**每张卡入库前后都要更新 seq 与组记录**：

```
group = resolveChatGroup(...)   // 一次
for (i, draft) of drafts:
  seq = (group.cardIds?.length ?? 0)      // 保存前取当前长度
  card = buildDraftCard(draft, source, group.id, seq, ...)
  await port.saveCard(card)
  group.cardIds = [...(group.cardIds ?? []), card.id]; await port.saveGroup(group)
```

### 2.6 sql.js 在壳内的可行性线索（利于排期，不改风险定级）

`MainActivity.java:76-80` 已开 `setAllowFileAccessFromFileURLs(true)` + `setAllowUniversalAccessFromFileURLs(true)`，
file:// 下 XHR/fetch wasm 有可行基础；但 minSdk 24 老 WebView 仍按 spec 风险 1/2 处理：能力探测 + 显式降级提示。
预研备胎（R3 不做、失败后再提 owner）：sql.js 发行包自带 `sql-asm.js`（纯 JS、无 wasm），可作为老 WebView 后备。
**已拍板（2026-12-29）：不预批**——owner 真机为安卓 11 主流机（WebView 版本未确认，Play 通常自动更新），
R3 运行时能力探测兜底；真机撞上 wasm 失败再拿证据批（§11-4）。

## 3. 执行细节定案（spec 未覆盖部分的补齐）

### 3.1 缺口 A：apkg 真机落盘（已拍板 2026-12-29：真机验收整体延后）

现状证据：壳桥 `saveTextFile` 白名单仅三种文本 mime（`MainActivity.java:149-157`）；无 DownloadListener；
历史 ZIP 的 blob 下载真机未验收。owner 拍板取舍：

- **R3 完成口径 = 无头 + 浏览器路径全绿**：下载实现为 blob anchor（与历史 ZIP 同款，浏览器环境可验）；
  WASM 探测失败禁用按钮 + 显式提示。真机项（blob spike、apkg 落盘/AnkiDroid 导入、壳内 wasm 加载）整体
  延后进 §9 待验证池，**不设增量门禁**，待真机时间集中补验，结果记 `handoff.md`；在此之前不得宣称真机可用。
- **壳 `saveBinaryFile` 桥本增量不做**；若届时真机 blob 死，回来提批，方案存档：
  `saveBinaryFile(fileName, mimeType, base64)`（`addJavascriptInterface` 同款白名单模式，文件名正则限
  `*.apkg`，MIME 用 `application/octet-stream` + 扩展名白名单），web 侧 Blob→base64（分块转防大字符串卡 UI）
  →桥保存，无桥环境回退 blob anchor。壳改动属容器能力、不承载业务逻辑，不违 ADR-002，届时需 owner 批准。

### 3.2 缺口 B：overdue review 卡 due 负数（已拍板 2026-12-29：clamp 0）

```ts
// review 卡：自 collection 创建日（= 导出时刻）起的天数；逾期卡 clamp 到 0（立即到期）
const days = Math.max(0, Math.floor((card.due - crtMs) / 86_400_000))
```

学习卡 due 仍按 epoch ms 直译（Anki legacy 学习队列语义），不 clamp；在导出结果摘要中不提示。
已知代价：Anki 旧调度器对迟到复习按迟到天数给的部分间隔加成会丢失，仅影响「导出时已逾期」的 review 卡
首刷间隔；真机 AnkiDroid 导入核验时补测此场景（§9）。

### 3.3 缺口 C：apkg 细节字段

- revlog `time` 列 = 0（DeepChat 未记录答题耗时）；revlog `id` = 唯一毫秒时间戳（`now + i` 防 same-ms 冲突）。
- learning 卡 `left` 列 = 0（genanki 同款；AnkiDroid 重学习时自推）。
- `csum` = sha1(剥 HTML 的小写 sfld) 前 8 hex 转 int（genanki 同款）；`sfld` = front 去标签纯文本。
- tags 里的 `deepchat:group:<id>`：id 做字符归一（非 `[A-Za-z0-9_:-]` 一律换 `_`），防 Anki 标签空格截断。

### 3.4 缺口 D：净化加固清单（R2 门禁项，替代 spec 的枚举式清单）

第一道 `svgSanitize.ts`（纯函数、Node 可测）新增/修正：

| 模式 | 处理 |
|---|---|
| XML 实体 | 先做一轮实体解码（`&lt;` `&#x3c;` 数字/命名实体）再匹配全部禁用模式 |
| `data:image/svg+xml` | 新增禁用模式 |
| SMIL | `/<animate\b/i`、`/<set\b/i`、`/<animateMotion\b/i`、`/<animateTransform\b/i` |
| `href`/`xlink:href` 协议 | `/href\s*=\s*["']\s*javascript:/i` 新增；保留现有 `href="#"` 拒绝 |
| CSS 载荷 | `/<style\b/i`、`/url\(/i` 新增 |
| `on*` 事件 | 现正则 `/\son\w+\s*=\s*["']/i` 去掉前置空白要求（`"><img onload=` 类贴着引号绕过） |

第二道 `SafeSvg.tsx` `PURIFY_CONFIG`：

- `FORBID_TAGS` 追加：`'animate', 'set', 'animateMotion', 'animateTransform', 'style'`（SMIL 全族 + style 元素，一刀切强于枚举事件）。
- `FORBID_ATTR` 维持 `['onload','onclick','onerror','onmouseover','href','style']` **不必扩**——DOMPurify 默认已移除全部
  `on*` 属性与 `javascript:` URI（未启用 `ADD_ATTR/ALLOW_ATTR` 前提下）；`xlink:href` 保持不禁，依赖 DOMPurify URI 校验 + 第一道协议检查双保险。
- **不要**给 `xlink:href` 放行任何新配置（现状即可用 `<use xlink:href="#id">`）。

表述口径沿用 spec：渲染侧 DOMPurify 为最终防线，不宣称首道守卫完备。

## 4. R1 工作清单：F3 门槛 + 存图 + 引用计数 + 复习渲染

**目标**：图片消息可成卡；图随卡走（引用式）；删会话/导历史不误清被卡引用的原图。

| # | 工作项 | 文件 | 内容 |
|---|---|---|---|
| 1 | 载体字段 | `web/src/learning/services/cardService.ts`（`RoundMessage`，行 72-79） | 加 `imageFiles?`、`svgContent?`（§2.2 定案形状） |
| 2 | 门槛规则 | `web/src/learning/services/cardEligibility.ts`（行 63-70） | `EligibilityInput` 加 `hasImageContent`/`hasSvgContent`；行 70 `empty_text` 判定改 `!input.text.trim() && !input.hasImageContent && !input.hasSvgContent` |
| 3 | 组装点 | `web/src/services/chat/learningHook.ts`（两处 RoundMessage 构造，行 43-55、97-109） | question 侧：`imageFiles = question.files.filter(f=>f.isImage).map(f=>({fileId:f.id,name:f.name,mime:f.mimeType}))`；reply 侧：`svgContent = reply.svgIllustration?.svg`（R1 恒 undefined） |
| 4 | 服务读入 | `cardService.ts` eligibility 调用点（行 214-228） | 组 `EligibilityInput` 时填两个布尔（`imageFiles.length>0` / `Boolean(svgContent)`） |
| 5 | 卡实体 | `web/src/learning/ports/cardPort.ts`（`FlashCard`，行 95 后） | 加 `images?: { fileId: string; name: string; mime: string }[]` |
| 6 | 成卡快照 | `cardService.ts` `buildCard`（手动路径即可：`createManualCard`/`createManualCards`；半自动/自动候选确认走 `confirmCandidate` 时从 question 侧补） | `images = input.question.imageFiles?.filter(存在性校验通过)`；存在性校验经新注入依赖 `loadImageRef?: (fileId)=>Promise<boolean>`（见 #7），失效条目跳过、不阻塞 |
| 7 | 存在性校验注入 | `web/src/learning/storage/serviceRoot.ts` | wire 时注入（内部用 `sessionPort.loadFile(id)` 判非空）；纯函数单测注入假实现 |
| 8 | 引用计数（会话删除） | `ports.ts:25`（StoragePort）、`db.ts:192-210 deleteSession`、`memory.ts:58` | `deleteSession(id, preserveFileIds?: ReadonlySet<string>)`：db.ts 行 202 判零处追加 `&& !preserveFileIds?.has(id)`；memory 镜像（本就不删文件，签名对齐即可） |
| 9 | 引用计数（历史导入替换） | `db.ts:297-350 commitStaging`、`backup.ts` `importHistory/replaceHistory` 流程 | 导入前经 cardService 收集 preserve 集，传给 commitStaging：`files` 清空改为「清空后先回写 preserve 集中仍存在的旧原件」；`commitStaging(learningBatch?, preserveFileIds?)` |
| 10 | 引用集合查询 | `cardPort.ts` + cardService | 新方法 `listImageFileIds(): Promise<Set<string>>`（扫全卡**含软删**——软删可恢复，保守保留）；cardService 暴露 `referencedImageFileIds()` 供备份/删除编排层调用（`backup.ts` 已有调用 cardService 的先例：`learningHook.ts`） |
| 11 | 复习渲染 | `web/src/components/learning/CardsPanel.tsx` `CardFace`（行 305 起） | 渲染 `card.images`：小 hook（`useEffect` + `sessionPort.loadFile` → `URL.createObjectURL`，卸载/换卡 revoke）按 `components/files/useFileView.ts` 同款生命周期写；blob 为空显示占位；不做 jsdom 组件测试（TD-001），走无头探针 |
| 12 | 存量兼容 | — | 旧卡无 `images` 字段 = 无图，渲染分支判空即可；DB 不动版本（可选字段不建索引） |

**R1 测试**：

- 单测（`web/test/`）：门槛（纯图/纯 SVG/图文混合不再 `empty_text` 拒绝；无旗标回归不变）；images 快照（存在/失效跳过）；`listImageFileIds` 含软删卡；`deleteSession`/`commitStaging` preserve 集（内存端口夹具）。
- 无头探针：图片消息 → 手动成卡 → 复习视图见图 → 删会话 → 卡与图仍可用 → 历史 ZIP 导出/导入往返后卡图仍可用。

**R1 门禁**：`pnpm type && pnpm test && pnpm lint` 全绿 + 无头探针通过；真机项归 §9。

## 5. R2 工作清单：F4 SVG MVP

> **2026-12-29 深夜更新**：R2 已升级为「运行时后台生成者 → 机器审查 + AI 审查者通过才放行上屏」闭环并新增 UI 审美门禁，**本节与 §13 冲突处以 §13 为准**（尤其“生成完即 setSvgIllustration(done)”的旧流程废止）。

| # | 工作项 | 文件 | 内容 |
|---|---|---|---|
| 1 | 消息字段 | `services/chat/types.ts`（AssistantMessage）+ chatStore action | `svgIllustration?: { status: 'generating'|'done'|'failed'; svg?: string; generatedAt: number }`；`setSvgIllustration(sessionId, messageId, illustration)` 更新消息 + `saveSession` |
| 2 | 提示词纯函数 | 新 `web/src/services/chat/svgPrompt.ts` | `buildSvgPrompt(history, svgs): string`——系统模板（固定 viewBox/最小字号/禁外部资源）+ 分支可见消息纯文本（14k 总上限，priorContext 每条 200 字符摘录，口径同 `learningHook.ts:40`）+ 已生成 SVG 原文注入（8k 上限，超限截断注明）+ 输出契约（仅完整 `<svg>…</svg>`）。点击瞬间快照语义由调用方保证（拼装时一次性取 history） |
| 3 | 结果解析纯函数 | 同上文件 | `parseSvgIllustration(text): { svg: string } | null`——trim 后须 `<svg` 开头 `</svg>` 结尾；≤256KB（字符数）超限判 failed 不写库；其余一律拒绝不修补 |
| 4 | 任务 store | 新 `web/src/services/chat/svgJobStore.ts` | §2.3 定案；动作：`start(sessionId, messageId)`、`abort(messageId)`、状态镜像 `statusOf(messageId)`；`start` 内部：buildSvgPrompt → provider 流式（for-await 收集，模板抄 `learning/storage/providerCardAiComposer.ts`；**超时/双预算池/墙钟口径以 §13.7 v2 定稿为准**）→ parse → `structuralSvgGuard`（加固版）→ 过 → chatStore.setSvgIllustration(done)；任一步失败 → setSvgIllustration(failed)。**不动 chat 流**（不占消息流、不触发自动成卡 hook 的 AI 评分——hook 只看 reply.blocks） |
| 5 | UI 入口与渲染 | `components/messages/`（消息操作区）+ assistant 消息组件 | 打勾按钮（生成中=abort；已完成删除需二次确认，D8）；`status !== 'done'`（streaming/pending/stopped/error）置灰禁用；消息下方按 `svgIllustration.status` 渲染 done=SafeSvg 卡、generating=进行中占位、failed=失败占位可重试；重进按 status 恢复 |
| 6 | `extractSnapshot` 扩展 | `cardService.ts:109` | 签名 `extractSnapshot(blocks, svgContent?: string)`；命中时向 `backBlocks` 追加 `{type:'view', kind:'raw-svg', svg}` 并置 `toolOnly=false`；三处调用点（行 236/404/412）传 `input.reply.svgContent` |
| 7 | 门槛 | cardEligibility + cardService | `hasSvgContent = Boolean(svgContent)` 接入（R1 已铺字段，R2 生效） |
| 8 | 净化加固 | `svgSanitize.ts` + `SafeSvg.tsx` | §3.4 清单；`svgSanitize` 单测入 Node，SafeSvg 配置改动走无头探针验证（DOMPurify 依赖 DOM，TD-001 无 jsdom） |
| 9 | 归档 v5 | `format.ts:12`（4→5）、assistant fragment 类型、`schema.ts` 校验、`toArchive.ts`、`toLocal.ts` | §2.4 定案；manifest 版本 5；MIN 保持 3 |

**R2 测试**：

- 单测：`buildSvgPrompt`（无 SVG/有 SVG/超限截断/空历史）；`parseSvgIllustration`（合规/前缀后缀脏/256KB 超限）；`svgSanitize` 全部新模式（实体编码 `&lt;script&gt;`、`data:image/svg+xml`、SMIL 四标签、`href="javascript:"`、`url(`、`<style`、贴引号 `on*`）；`extractSnapshot` 带(svg/不带)svgContent；归档 v5 往返（有/无 svgIllustration；读 v4 包字段缺省）；幂等/门槛回归。
- 无头探针：打勾 → 生成 → 消息下渲染 → 成卡（backBlocks 含 raw-svg）→ 复习渲染 → 归档导出 v5 → 导入回读不丢。

**R2 门禁**：单测 + 无头全绿；真机项归 §9。

## 6. R3 工作清单：F1 apkg MVP（new 态）

前置：已解除（2026-12-29 拍板真机整体延后，§3.1）；本增量交付口径 = 无头 + 浏览器路径。

| # | 工作项 | 文件 | 内容 |
|---|---|---|---|
| 1 | 依赖 | `web/package.json` | `sql.js` 精确锁版本 **已锁 `1.17.0`（`--save-exact`，实测 `pnpm view sql.js version`=1.17.0）**；仅此一个新运行时依赖（D2），不装 `@types/sql.js` / jszip / genanki |
| 2 | SqlitePort | 新 `web/src/learning/ports/sqlitePort.ts` | 最小接口：`init(): Promise<SqliteDb>`；`SqliteDb = { exec(sql): SqliteExecResult[]; run(sql, params?): void; export(): Uint8Array; close(): void }`（补 `export()` 取 SQLite 字节、`close()` 释放 wasm 内存）——assembler 只 import 端口，不 import sql.js 包 |
| 3 | 纯映射层 | 新 `web/src/learning/services/apkg/apkgMapping.ts` | `FlashCard[] → ApkgData{ notes; cards; revlog: []; media: [] }`（R3 只有 new 态：`type=0/queue=0/due=createdAt 序位/ivl=0/factor=2500/reps=0/lapses=0`）；过滤 `deletedAt==null && status!=='candidate'`；qa→Basic、cloze→Anki Cloze（`{{cN::}}` 每槽一卡）；标签降级 `deepchat:group:<id>`（字符归一 §3.3）；脱敏：`card.id/sessionId/messageId` 不进任何列、media 名 `media_<n>.<ext>`；diagram/含图卡按无图导出 + 计数返回（`skippedMediaCount`） |
| 4 | 组装层 | 新 `web/src/learning/services/apkg/apkgAssembler.ts` | 接收 `SqlitePort` 注入：DDL 常量（固化 `work/apkg-probe/ddl.sql`，**剔除 `sqlite_stat1/stat4` 两行**）→ 建 `collection.anki2` → 写 col 行（`crt=导出时刻秒`、`ver=11`、**`col.tags='{}'`**；Basic/Cloze 模型常量按 **§12.1 修正口径**，不再笼统取 probe `models.json` 的 Cloze；Deck id=1；`col.conf.curModel` 必须指向存在的 model id）→ notes/cards 插入 → zipWriter 打包（`collection.anki2` + JSON `media` 文件 `{}`）→ Blob |
| 5 | 浏览器适配 | 新 `web/src/learning/storage/sqlJsAdapter.ts` | 懒加载 `import('sql.js/dist/sql-wasm-browser.js')`（浏览器构建，不引 `node:crypto/fs`）；`locateFile` 返回 rspack asset/resource 产出的 wasm 显式 URL（`sql-wasm-browser.wasm`）；失败抛错走降级提示 |
| 6 | 构建配置 | `web/rspack.config.ts` | `{ test: /\.wasm$/, type: 'asset/resource' }` + publicPath 核对 |
| 7 | 导出入口 | `web/src/learning/state/cardsStore.ts`（行 68 旁）+ `CardsPanel.tsx:140` 导出区 | cardsStore 新 action `exportApkg(): Promise<Blob>`（mapping→assembler）；面板加「Anki apkg」按钮；下载实现 = blob anchor（真机延后，§3.1）；导出结果摘要含「N 张卡含图片未带入 apkg」提示；帮助弹窗文案补 apkg 段 + i18n key |
| 8 | 能力探测 | 同面板入口 | WASM 探测失败 → 按钮禁用 + 显式提示（TD-018 口径：不白屏不静默） |

**R3 测试**：

- 单测：apkgMapping（过滤集合、Basic/Cloze 字段、序位 due、标签归一、脱敏抽查「无 card.id/sessionId」、skippedMediaCount）；assembler 用假 SqlitePort 记录语句序列（断言 DDL 无 `sqlite_stat`、col 行 JSON 可解析、notes 先于 cards、media map 存在）。
- Node 解包核验（`work/apkg-probe/inspect.mjs` 可扩用）：真跑 sql.js Node 版组装 → 自解 zip → sqlite 读回行数/字段抽查。
- 无头：导出 → Blob 断言 + Node 解包核验。
- due 四 queue 抽查是 R5 门禁（R3 只有 new 态）。

**R3 门禁**：以上全绿（真机项按 2026-12-29 拍板整体延后，见 §3.1/§9）。

## 7. R4 工作清单：F2 对话成卡 MVP

| # | 工作项 | 文件 | 内容 |
|---|---|---|---|
| 1 | 解析器 | 新 `web/src/learning/services/interactiveCardParse.ts` | `parseInteractiveCardOutput(text): { candidates: InteractiveCandidate[]; truncated: boolean } | null`——只收顶层 JSON 数组（非数组整体拒绝）；每项恰含五字段 `{point, suggestedKind, draftFront, draftBack, quote}`，多余容忍、缺则该项 invalid；上限 12 条截断标注 |
| 2 | 端口 | 新 `web/src/learning/ports/interactiveComposer.ts` | `InteractiveCardComposer = { analyze(input: { replyContent: string; priorContext: string[] }): Promise<InteractiveCandidate[]> }`（30s 超时收口在适配器）；不改 `CardAiComposer` |
| 3 | 适配器 | 新 `web/src/learning/storage/providerInteractiveComposer.ts` | 模板抄 `providerCardAiComposer.ts`：for-await 收集（可抽 `collectStreamText` 共用助手）→ 解析器 → 抛带 reason 的错误 |
| 4 | draft 入库 | `cardService.ts` | 新 `createDraftCards(drafts: ConfirmedDraft[], source: ChatSourceAnchor): Promise<CreateOutcome[]>`。`ConfirmedDraft = { front; backText; kind; tags?; clozeText?; quote?; idempotencyDiscriminator? }`；`ChatSourceAnchor = { sessionId; questionMessageId; replyMessageId; questionExcerpt; replyExcerpt; branchPath; capturedAt; webSources }`。内部：每 draft 构 `CardSourceRef`（sourceRefs = question/reply 摘录 + draft.quote）、`sourceHash = hashContent([questionExcerpt, draft.backText, replyMessageId, discriminator])`、复用 `buildIdempotencyKey/checkSourceConsistency/port.saveCard`/调度初始化，跳过 `extractSnapshot/classify`（cloze 仍 `parseCloze`），组归属按 §2.5 循环；`discriminator = `${index}:${fnv1a32(规范化 point)}``（fnv1a32 若 `cardIdempotency.ts` 已有则复用，无则新写小函数） |
| 5 | 入参扩展 | `cardService.ts` `ChatRoundInput` | 加 `idempotencyDiscriminator?: string`（不传 = 现状，手动/半自动/自动零影响） |
| 6 | 面板 UI | 新 `web/src/components/learning/InteractiveCardPanel.tsx`（挂消息操作区） | 打开 → `analyze`（loading）→ 候选列表（确认/编辑/丢弃/单轮追问 R4；合并/拆分/换题型留 R5）→ 确认集 → `createDraftCards` → `CreateOutcome[]` 逐项回显（成功/复用/拒绝/AI 失败），非原子 |
| 7 | 候选内存态 | 面板组件本地 state | 关闭即弃、零写入（ADR-012 决策 2 自然成立；与持久化 `status='candidate'` 是两码事，UI 文案注意区分） |

**R4 测试**：

- 单测：解析器（数组契约/坏 JSON 拒绝/缺字段项/12 截断）；`createDraftCards` 幂等——同回复多 draft 键互异、无 discriminator 回归不变、组 seq 递增、discriminator 序列化；端口夹具超时/错误路径。
- 无头：长回复 → 入口 → 候选渲染 → 逐项确认 → 卡入库 → 结果回显；幂等重入不产重复卡。

## 8. R5 工作清单：增强

1. **F1 调度全量**（apkgMapping 扩展）：status→type/queue（learning 1/1、review 2/2、suspended -1 保留原 due 转换值）；due 四 queue 分形（new=序位 / learning=epoch ms 直译 / review=§3.2 clamp 公式 / suspended 沿用其 queue=-1 前的队列规则转换）；`interval→ivl`、`ease→factor×1000`、reps/lapses 直译；revlog 行（`ease=rating 1-4`、`usn=-1`、`type` 按评分时状态 learning→0/review→1/兜底 1、`ivl/lastIvl` 取 history 对应 interval、`factor` 同步、`time=0`、`id` 唯一毫秒）。门禁：**四 queue due 抽查核验**（Node 解包 + sqlite 读回对照输入），负数 clamp 用例必测。
2. **F1 diagram media**：diagram 卡 SVG 经 `structuralSvgGuard` 后入 media（`media_<n>.svg` + note flds 引 `<img src="media_<n>.svg">`）；R1 images 同通道带出；失效附件降级占位说明字段。
3. **F4 AI 成卡带 SVG**：R2 的 extractSnapshot 扩展已覆盖所有路径（半自动候选/自动卡确认时自动带 raw-svg 块）；R5 做回归 + 真 AnkiDroid SVG 渲染核验。
4. **F2 合并/拆分/换题型/多轮**：面板增强，纯前端操作 `InteractiveCandidate[]` 后仍走 `createDraftCards`。

## 9. 真机验收清单（独立标注，不顶替无头证据）

2026-12-29 拍板：R3 相关真机项**整体延后**，不设增量门禁，待真机时间集中补验，结果记 `handoff.md`；R2 SVG、R6 vision 两行不变。

| 项 | 增量 | 内容 |
|---|---|---|
| blob 下载 spike | 延后（原 R3 前置） | 历史 ZIP 导出真机落盘；死了再提批壳桥（§3.1 存档方案） |
| apkg 落盘 + AnkiDroid 导入 | 延后（原 R3/R5） | 文件入 Downloads；AnkiDroid 导入记录数/正反面/标签核对（对齐 ADR-012 决策 4 证据标准）；due clamp 0 场景必验；R5 调度全量后复验 |
| sql.js wasm | 延后（原 R3） | 壳内 file:// 下 wasm 加载（locateFile 显式 URL）；失败走降级提示不白屏；真机失败回 §11-4 提批 sql-asm |
| SVG 渲染 | R2 | 老 WebView 直渲（SMIL/defer 坑先例）；失败兜底占位 |
| vision | R6 | 真实链路（批准后） |

## 10. 分支与执行顺序建议

- **已拍板（2026-12-29，spec §10-3）：R1 与 R3 并行（各开独立 feature 分支），R2/R4 串行**。注意两分支都会改 `CardsPanel.tsx`（R1=CardFace 渲染区、R3=导出按钮区），后合入方 rebase；R2 依赖 R1 的门槛/字段铺垫，R2/R4 都动 cardService 与消息组件，串行省 rebase。
- 每增量收口：`pnpm type && pnpm test && pnpm lint` 退出码 0 + 无头探针产出证据（命令 + 输出落 `work/`）；commit 信息引用本计划条目号。
- 不做清单（防自作主张）：不动 CSV 契约；不动半自动/自动判定；不引 genanki/genanki-js/JSZip；不动 visualRegistry/VIEW_KINDS；不给 `xlink:href` 加 FORBID；不做 PNG 转换；不做组件 jsdom 测试；R6 各项未批不动。

## 11. 拍板记录（2026-12-29，owner 逐项确认）

1. **apkg 真机落盘**（§3.1）：选**「真机验收整体延后」**——R3 交付口径 = 无头+浏览器路径（blob anchor + WASM 探测降级）；不做 spike、不做壳桥；真机三项进 §9 待验证池，届时 blob 死再回来提批壳 `saveBinaryFile` 桥。
2. **D16 细化**（§2.2）：**认可** `imageCount/hasImages` 收敛为 `imageFiles`（fileId/name/mime 三元组）。
3. **due clamp**（§3.2）：**选 clamp 0**，不保留负数。
4. **sql-asm 预研**（§2.6）：**不预批**——真机（安卓 11 主流机）撞上 wasm 失败再拿证据批（体积代价 ~2-4MB JS）。
5. **spec §10 三项**：§10-1 owner 授权按 review 结论把握（D1–D17 摘要已提供过目，可逐条否决）；§10-2 D 复核通过；§10-3 选 R1+R3 并行、R2/R4 串行。**R1/R3 即刻可开工。**

---

## 12. 2026-12-29 晚固化增补：实测参数修正、消费端门禁与执行机制

> 本节由 owner 2026-12-29 晚指示「先把执行计划固化到执行文档」落盘；所有数据均为当晚会话内实测所得，不是推测。
> 优先级：**本节覆盖 §6、§10、§11-5 以及 `handoff.md` §0/§2 中与本节冲突的旧描述**（冲突处已同步回填注记）。

### 12.1 R3 apkg 两处参数修正（官方 Anki 内核实测证据）

实测环境：本机安装 PyPI 官方后端包 `anki 26.11`（Anki 桌面版所用官方 Rust 内核），提供 `Collection.import_anki_package` / `export_anki_package`。仅作测试消费端核验工具，不进入前端运行时，不违 ADR-002。

1. **`col.tags` 必须写 JSON `'{}'`，严禁空字符串 `''`**
   - 实测 `work/apkg-probe/gen.mjs` 生成的 `probe.apkg`（`col.tags=''`）交官方导入直接失败：
     `BackendError: JsonError { info: "EOF while parsing a value at line 1 column 0" }`。
   - 仅将 `col.tags` 改为 `'{}'` 后重测同一文件，官方导入成功：读回 **2 条 notes / 3 张 cards**。
2. **Cloze 必须用官方标准模型，不能用 probe 的 overlapping Cloze**
   - 核查 `work/apkg-probe/models.json`：第二个键 `1634287926890` 实为 **`Cloze (overlapping)`（23 个字段）**，不是标准 Cloze，直接复用会造成字段错位。
   - 定案常量：
     - **Basic**：`name='Basic', type=0`，字段 `Front`、`Back`，单模板 `{{Front}}`（`models.json['1634423632009']` 结构可作参考，须含完整模型字段）。
     - **Cloze**：`name='Cloze', type=1`，字段 `Text`、`Back Extra`，**仅 1 个模板** `qfmt={{cloze:Text}}`、`afmt={{cloze:Text}}<br>\n{{Back Extra}}`；每个槽位生成一张卡，`ord = 槽位编号 - 1`（官方实测：`c1`/`c2` 两槽在同一模板下生成 `ord=0` 与 `ord=1` 两张卡）。
     - `col.conf` 的 `curModel` 必须指向 `models` 字典中实际存在的模型 id；模型 id、note/card id 在单包内保证不冲突（`mod`/`crt` 按秒或整数约束遵循样本口径，id 本身按毫秒唯一值生成）。
3. **R3 工作项补充 #0（探针资产修复）**：同步修复 `work/apkg-probe/gen.mjs` 的 `col.tags='{}'`，使其自检产物先过官方导入，防止后续维护者再拿坏样本对照。

### 12.2 新增硬门禁：官方 Anki 后端消费端导入核验（R3 / R5 必过）

apkg 验收在原有「Node 解包 sqlite 核对」之上，**增加官方后端真实导入断言**，命令与结果写入证据摘要：

- 链路：浏览器 / Node 侧 assembler 产出 `.apkg` → Python 探针在临时目录新建 `Collection` → `import_anki_package(ImportAnkiPackageRequest(package_path=..., options=ImportAnkiPackageOptions(with_scheduling=True, with_deck_configs=True)))`。
- 断言：
  - 导入无 `BackendError`；
  - 笔记数、卡数与输入一致（过滤 `deletedAt==null && status!=='candidate'`；Cloze 每有效槽位一卡）；
  - 逐卡核对 Basic/Cloze 字段内容、正反面（用官方卡面渲染或 note.fields + card.ord 校验）、tags（含归一后的 `deepchat:group:<id>`）；
  - R3：new 态 `type=0, queue=0`、序位 `due`；R5：四种 queue 的 `due` 规则、`ivl/factor/reps/lapses` 与 `revlog` 列逐张对账（负数 clamp 0 用例必测）；
  - 脱敏：在导入前直接查 sqlite 全列文本及官方 `col` 各 JSON，断言不出现内部 `card.id / sessionId / messageId`；
  - 可选加强：官方 `export_anki_package(..., legacy=True)` 再导入新库一次，核对往返不丢。
- 表述边界：通过此门禁只证明「官方 Anki 后端能正确消费该 legacy1 文件与写入字段」，**不等于 AnkiDroid 实机已验证，也不宣称目标牌组开启 FSRS 后等价于原调度**（沿用 spec 3.1「写入无损、解释有损」）。

### 12.3 UI / 浏览器探针工具修正（覆盖“cdp-*.mjs 基建现成”的旧假设）

- 核实：`work/cdp-send.mjs` 等 `work/cdp-*.mjs` 连接 `127.0.0.1:9222`，**硬编码筛选 `url.includes('kimi.com')` 页面**，是外部网页脚本，不能用来驱动 DeepChat，也不得作为本工程 UI 验收证据。
- 定案工具：使用环境内已就位的 **Playwright + Chromium**（参考 `work/_lib.mjs`：`PLAYWRIGHT_PATH` 默认 `/opt/vm/preinstall/npm-global/lib/node_modules`、`CHROMIUM_PATH` 默认 `/usr/local/bin/chromium`）：
  - 本地静态服务托管最新 `web/dist`，视口 `390×844`；
  - 通过 `page.click / page.fill / page.keyboard.press` 等真实交互事件操作，**禁止用 JS `el.click()` / `Runtime.evaluate` 模拟点击冒充真实交互**；
  - 读取真实 IndexedDB 与 DOM 状态、下载的 Blob/文件字节，浏览器侧断言行后再交 Node / 官方 Anki 核验；
  - 截图与日志先存本地受控目录，含私人对话正文的不入公开 Git；公开仓库只提交脱敏后的报告、断言摘要、命令与退出码。

### 12.4 AI 生成类双环门禁（假流关功能 + 真模型回归）

- **功能环（必过、每次 PR）**：脚本假流覆盖流式收集、完整闭合解析、超时/异常时零写入、幂等重入、UI loading/done/failed 状态与重试。不得联网飘结果。
- **真实模型回归（单独标注）**：运行时 `source ~/.deepseek_env` 取 `DEEPSEEK_API_KEY`，端点 `https://api.deepseek.com`（OpenAI 兼容），模型 `deepseek-flash`（当晚最小请求实测 HTTP 200 正常应答）。Key 只存在内存/运行时环境变量，禁止写进源码、产物、日志或提交。结果标注「真实模型回归（有网络波动）」，不把模型偶发格式失败混同为代码 bug，也不把单次通过当作质量上限证明；生成内容质量由 owner 过目。

### 12.5 沙箱构建链门禁（2026-12-29 实测口径）

1. Web 四门禁在 `web/` 下必须退出码 0：
   - `pnpm type`（实测基线 0）；`pnpm lint`（实测基线 0 warning / 0 error）；
   - `pnpm test`（基线 **260 通过 / 0 失败**；各增量交付时须回写最新通过数且 `fail=0`，不得只减不增地删断言）；
   - `pnpm build`（基线成功）。
2. 壳同步与静态校验：执行 `bash work/sync-web-to-shell.sh`、`node work/verify-shell-web.mjs`、`node --test work/verify-android-webview.mjs` 全过。
3. Android 出包（JDK17 绿色目录 `/home/user/jdk17/jdk-17.0.21.1+2`，SDK `/home/user/android-sdk` 34）：
   - 用 `shell-android/tools/ensure-jdk17.sh` 导出 `JAVA_HOME` 后运行 `./gradlew :app:assembleDebug --no-daemon`（当晚实测 **exit 0**；`aapt` 核对包名 `com.selfdeep.chat.debug`、`apksigner verify` 通过）；
   - 产物为 `shell-android/app/build/outputs/apk/debug/app-debug.apk`，复制至 `deliver/chat-app-debug.apk`（`deliver/` 已被 `.gitignore` 排除，不进 Git；如覆盖旧基线文件先记录旧哈希）；
   - 任何代码/资产变化必须重算并记录新大小与 SHA-256，不复用 v0.2.7-preview 哈希。
   - **`lintDebug` 已修复并实测通过（2026-12-29 深夜更新，推翻当晚早些时候的“环境阻塞”说法）**：根因为网关 CA（`volcengine alb-outbound-gateway CA`）不在 JDK17 默认信任库。已通过 `work/android-build-env.sh` 在项目级导出独立信任库 `~/.config/dschat-android/cacerts.jks`（不改系统 JDK 全局 `cacerts`）解决；在 `env -i` 全新环境实测 `source work/android-build-env.sh` 后 `./gradlew :app:assembleDebug :app:lintDebug` **BUILD SUCCESSFUL（exit 0）**，lint 为 **0 error、1 个既有 Warning**（`SetJavaScriptEnabled`）。详见 `docs/device-environment.md` §8。

### 12.6 执行顺序、分支 / PR 与多 Agent 审核闭环（覆盖 §10、§11-5、handoff 旧推送约定）

1. **增量顺序**：`R1 → R3 → R2 → R4 → R5` **串行推进**（owner 已授权 MainAgent 判断增量顺序；目的：避免 R1/R3 同时改 `CardsPanel.tsx` 引发冲突，R1 先铺好 `imageFiles` / `svgContent` 门槛与字段供 R2/R4 使用）。如确需并行预研，只能各自独立 `git worktree`，正式落地仍按上述顺序。每完成一个增量，PR 由 owner 合并后再以最新 `origin/main` 开下一增量；若 owner 未即时合并且需继续，允许叠在已审核通过的前置分支上并在 PR 说明中注明，前置合并后 rebase。
2. **分支与 PR 路径（owner 已拍板）**：账号 `ki0p-ec` 对上游 `cjq1235/dschat-byok` 权限为 READ（禁止直接推上游 main），对 fork `ki0p-ec/dschat-byok` 为 ADMIN。因此覆盖 handoff 旧句「只推 origin」：**各增量推 fork feature 分支 → 用 gh 向上游 `cjq1235/main` 提 PR → owner 审查合并**。严禁助手自行 merge。保留根目录未跟踪文件 `web/.github/workflows/pages.yml`，不提交、不删除。
3. **执行与审核严格分离（owner 硬性要求）**：
   - 每个增量起**独立执行子 Agent**；完成后另起**未参与实现的独立审核子 Agent** 把关。
   - 审核者必须实跑本计划与第 12 节门禁、对照规格条目号与「不做清单」、核查凭据脱敏与证据真实性（禁止伪造输出/完成状态）。不得用执行者自述替代复跑。
   - 审核不通过 → 退回原执行子 Agent 按问题清单修改 → 再交独立审核复审，**循环直到审核通过**才允许 commit / push fork / 提 PR。遇需 owner 拍板的规格外取舍，停下上报，不自作主张扩范围。

### 12.7 闭环边界一句话口径

- **本环境可闭环（须给实测证据）**：纯函数单测、类型/lint、Web 生产构建、Playwright 真 DOM/IndexedDB 无头流程（含假流与可选真实模型回流）、官方 Anki 后端导入 `.apkg` 核验字段/标签/调度、壳静态校验、`assembleDebug` 出 APK 与 `aapt`/`apksigner` 核验、fork 推分支与向上游提 PR。
- **本环境不可闭环（一律标「待真机验证」，不得宣称可用）**：实体手机 WebView 运行时（壳内 `file://` wasm 加载、SVG 实机渲染）、blob 二进制落盘到 Downloads、AnkiDroid 实机导入、ADB 真实触控与 UI 观感、后台冻结/锁屏续流、录音/播放。（`lintDebug` 证书阻塞已于当晚会后修复，见 §12.5 更新）

---

## 13. 2026-12-29 深夜调整：SVG 教学「运行时后台执行者—审查者」闭环 + 前端审美门禁

> 本节按 owner 最新指示调整 F4（原 §5）：
> 「软件真正被用的时候出 SVG 教学必须后台发生；执行者做出来必须经审查者检查通过才放行到前端；不通过打回修改再审核；功能做出后 UI 前端审美也要把关。」
> 优先级：**本节覆盖 §5 中第 2、3、4、5、6、7、8、9 项与“生成完即 setSvgIllustration(done)”的旧口径**。同时区分两套「执行者—审查者」：**研发交付层**（执行 Agent 写码 ↔ 独立审核 Agent 审码/审 UI）与**软件运行时层**（SVG 生成者模型调用 ↔ 机器审查 + AI 审查者模型调用），二者都必须闭环。

### 13.1 运行时状态机与“后台发生”硬边界

- **显式触发，后台独立执行**：仅在用户点击 assistant 消息上的「生成教学图解（SVG）」按钮时启动；任务状态与 `AbortController` 存于**模块级 store**（沿用 §2.3 `svgJobStore` 跨会话/跨组件存活原则），不占聊天消息流、不触发聊天分支重生成、不阻塞用户继续对话。
- **两阶段后台流水线**：`idle → drafting(生成初稿) → reviewing(机器审查+AI 审查) → revising(带审查意见打回修订) → done(已放行)`；任一路径异常（网络/超时/取消）进入 `failed`。
- **未通过绝不上屏（fail-closed）**：
  - 前端组件**只订阅 `svgJobStore` 的状态/轮次进度**与 `chatStore` 中已放行的 `svgIllustration`；草稿 SVG **只存在于后台任务内存**，不写入消息正文、不写入 `backBlocks`、不渲染给 `<SafeSvg>`。
  - 只有「机器硬审查全过 **且** AI 审查者返回合法 `pass:true`」的最终版 SVG，才允许调用 `setSvgIllustration(sessionId, messageId, { status:'done', svg, generatedAt, reviewMeta })` 持久化并渲染。
  - 在途草稿仅向界面暴露脱敏进度（如「正在生成草图… / 审查中（第 2 轮）… / 审查未通过，正在修订（第 1/2 次）…」）。
  - **堵死成卡旁路（对 §5 #6 的补强）**：`learningHook` 给 `RoundMessage.svgContent` 赋值时**必须写成 `reply.svgIllustration?.status === 'done' ? reply.svgIllustration.svg : undefined`**；`generating` / 草稿 / `failed` 一律返回 `undefined`。自动/半自动/手动任何成卡路径都不可能抓到未放行草稿。既有自动/半自动判定规则本身不改。

### 13.2 审查者双层门禁（缺一层都不放行）

#### A. 机器硬审查（纯函数 + 端口注入渲染探测，确定性零模型成本）
分两层实现，遵守 ADR-004（纯函数不碰 DOM，DOM 原语走端口）与 TD-011：
1. **纯函数审查 `reviewSvgMarkup(text)`**（Node 单测全过）：
   - trim 后 `<svg` 开头、`</svg>` 结尾，长度 ≤ 256KB；非完整闭合直接拒绝（沿用 D12，不修补）。
   - 通过加固后的 `structuralSvgGuard`（沿用 §3.4 清单：实体解码后再匹配、`data:image/svg+xml`、SMIL 四标签、`<style>`、`url(`、`javascript:`、`href="#"`、无空白前缀要求的 `on*` 属性）。
   - 必须含非空 `viewBox`（4 个数，宽高均 >0，宽高比建议在 `0.5~2.4` 区间以防极端细长不可读）；禁止外部 `<image href="http...">`（内部 data 位图按规则处理或禁）。
2. **离屏真实渲染审查 `SvgLayoutProbePort`**（浏览器适配层用隐藏 offscreen `<div>`/DOM 渲染实现，Node 单测注入假端口）：
   - 非空：可见图形/文本元素数 ≥ 2，且整体包围盒面积 ≥ viewBox 面积的 15%（防空白图/单点）。
   - **手机等效字号可读性**：设最小 `<text>` 字号为 `minFontPx`，估算手机内容宽 `W_mobile ≈ 330px` 时的屏显字号 `minFontPx × (330 / viewBoxWidth)` 必须 **≥ 10px**（建议生成提示词直接约束 `viewBox` 宽 600~760、字号 ≥ 22px）。不达标进 `issues` 给出具体放大字号或收窄 viewBox 建议。
   - **不越界**：所有 `<text>` 与可见图形 bbox 超出 `viewBox` 容差 > 2px 判不过。
   - **不叠字**：`<text>` 两两包围盒相交面积超过较小文本框面积 **10%** 判不过（输出是哪两个标签文本重叠，供生成者精准修坐标）。
   - 内部引用完整：`<use href="#id">` / `url(#id)` 引用的 id 在文档内真实存在。

#### B. AI 审查者（独立模型调用，不与生成者共享自评上下文）
- **通道纪律（ADR-005）**：默认复用**当前同一 Provider / 模型 / Key**（严禁自动切换通道或模型），但使用**独立的审查者 System Prompt** 和全新消息上下文，输入只含：「用户问题与回复要点摘录 + 当轮 SVG 源码 + 审查评分表 + 上一轮问题清单（如有）」，不带生成者的推理过程，避免自我偏袒。
- **审查清单（写入 Prompt）**：是否准确表达当前回复的核心机制/几何/逻辑关系；图形元素与文字标注是否一一对应、方向/因果箭头是否画反；教学上是否缺关键步骤或误导性简化；布局层级是否清晰、配色是否克制、是否像随手涂鸦。
- **输出契约（严格 JSON，零修补）**：
  `{"pass": boolean, "score": number, "issues": string[], "fixHints": string}`。
  - 仅接受可 `JSON.parse` 且字段类型匹配的完整对象；额外字段忽略，`pass` 非布尔或 `fixHints` 缺失判审查失败（**fail-closed，绝不默认 pass**）。
  - 审查模型返回的 `fixHints` 做字符长度截断（如 ≤2000 字符）后再作为修订指令传给生成者。

### 13.3 打回修订循环、轮次上限与失败收口（兼顾用户要求与 ADR-005）

- **审查不通过的打回**：机器审查或 AI 审查任一不过 → 组装修订 Prompt（原始上下文 + 当前被否 SVG + 本轮全部 `issues` 与 `fixHints`）交给生成者重画 → 新版再完整跑「机器硬审查 + AI 审查」，如此循环。
- **三类事件严格分开（不违 ADR-005 失败零自动重试；超时/预算参数以 §13.7 v2 为准）**：
  1. **非超时接口/解析失败**（HTTP 非 2xx、Key 失效、网络错误、SSE 非超时中断、审查模型返回 JSON 非法/字段类型错）→ **零自动重试**，直接 `failed`（reason code 见 §13.7.5 映射表，不含 Key）；审查器坏 JSON **不进修订池打回生成者**（生成者无法修复审查器输出）。前端提供手动「重新生成」按钮。
  2. **超时类事件**（看门狗卡死、生成/审查阶段总时长到点）→ 仅当 `svgTimeoutResetEnabled` 开且超时重置池有余量时，按 §13.7 v2 递增超时自动重发；开关关或池耗尽则 fail-closed。
  3. **内容审查不通过**（模型正常产出但质量没过）→ 允许在同一显式任务内**有界自动修订重审**，受审查修订池约束。
- **有界上限（保护 API 额度）**：
  - 旧口径 `SVG_MAX_REVISIONS = 2`（初稿 + 最多 2 次打回修订）与旧 `2×N` 总调用硬顶**自 §13.7 v2 起作废**；双预算池（审查修订池 / 超时重置池）、全局墙钟硬顶、递增超时与开关默认值一律以 §13.7 v2 定稿为准（本条其余收口规则仍有效）。
  - 达到上限仍未通过：置 `status:'failed'`，reason code 按 §13.7.5 映射表（`review_rejected_exhausted` / `review_timeout_exhausted` / `stage_timeout` / `timeout_total`），**只展示对应失败分类与两个用户显式按钮**——「只重试审查（保留草稿，不重画）」（手动重入 reviewer，不触发 generator）与「放弃草稿，重新生成」（开启全新任务新预算）。用户点按钮属于显式动作，符合 ADR-005「显式用户动作不受限」。
- **组件卸载 / 会话切换 / App 退出**：组件卸载**不 abort**；切换会话只取消界面订阅；用户主动点「取消」或 App 销毁才 `abort()`，已落库的上一版 `done` 放行图不被清掉（重生成期间保留上一版已审通过图展示，新草稿审核通过后原子替换；首次生成中才显示进度占位）。若 owner 要求「重生成期间也只许看新版」，在 §13 实施评审时以「占位卡 + 不展示旧草稿」处理——默认采用「重生成保留旧已审图，首次生成显示进度」以减少闪烁，届时审核 Agent 核对与 owner 表述一致（owner 原话重点是“审查通过才放行”，不禁止展示上一版已审通过图）。

### 13.4 前端 UI 展示与审美门禁（审核者必须看图把关）

#### 界面展示规格
- **位置**：assistant 消息气泡正文下方的独立「SVG 教学图解」卡片，不打断正文 Markdown 阅读流；顶部一行简洁头部：图标/标题「教学图解」+ 状态小字（如「已通过审查」）+ 右侧操作（生成中显示「取消」；`done` 显示「重新生成」并二次确认、删除需二次确认沿用 D8）。
- **样式纪律（修旧教训）**：只引用项目已定义且存在的 CSS 变量（严禁未定义 `dsw-alias` 变量导致透明/塌样式，参考 `9989ab8` 教训）；圆角、边框、字号、按钮高度与同区域按钮一致；深浅主题下文字与背景对比清晰。
- **SVG 自适应容器**：外层 `width:100%; overflow:hidden; border-radius`；内层 `<svg width="100%" height="auto" preserveAspectRatio="xMidYMid meet">`，外层设 `max-height: 380px`（桌面可放宽），禁止撑出横向滚动（390×844 横向溢出容差 ≤ 2px）；需要看细节可点击卡片调用现有预览能力（无现成预览则保持自适应不引复杂新弹窗，避免超范围）。
- **状态视觉**：`generating/reviewing/revising` 展示简洁进度卡（骨架/细进度条 + 当前轮次文字），**绝不闪现未审 SVG 轮廓**；`failed` 展示简洁错误占位（失败分类按 §13.7.5 reason 映射表区分：阶段超时 / 总时长超时 / 审查未通过次数用尽 / 审查超时重试耗尽）+ 明确主按钮，不渲染报错 SVG 源码。

#### 审美验收 Checklist（独立审核 Agent 逐项打勾，不合格打回执行者）
1. **截图矩阵（必须真实 Playwright 截图并由审核者用读图工具查看 PNG）**：`390×844` 手机视口 + `1280×800` 桌面视口；覆盖 ① 首次生成中/审查中、② 修订中、③ 审查通过（放 2~3 个不同真实学科样例，如大气环流/水汽相变、数学几何、物理受力分析）、④ 审查未通过失败占位、⑤ 卡片复习页 `raw-svg` 面。
2. **版面**：卡片与正文间距清晰、不拥挤；标题/徽标/按钮对齐在同一基线；按钮文案不折行溢出；SVG 四周留白均匀，不顶边、不贴裁切线。
3. **可读性**：390px 手机下文字清晰可辨（对应 §13.2 等效字号 ≥10px）、线条 stroke 缩放后不断线、不糊成一团；没有明显元素遮挡箭头或文字互叠。
4. **配色与风格**：配色克制（主色 2~4 种）、箭头与节点层级分明，与 App 现有卡片质感一致，不出现刺眼默认彩虹色或低对比灰字。
5. **交互细节**：无横向滚动条、无 `pageerror` / console error；点「取消」立即停后台流且界面干净回到可重试状态；重进会话后 `done` 状态从存储恢复且无需重新消耗 API。

### 13.5 R2 工作清单按 §13 调整（替代 §5 中冲突行）
在 §5 原有端口/store 基础上，新增/调整以下模块边界（执行者实现前按此拆文件）：
- `web/src/services/chat/svgPrompt.ts`（或拆 `svgGeneratorPrompt.ts` / `svgReviewerPrompt.ts`）：
  - `buildSvgGeneratePrompt(history, priorDraft?, feedback?): string`（初次生成与打回修订共用，含固定 `viewBox`、最小字号、禁外部资源、教学图解要求与仅输出 `<svg>…</svg>` 契约）；
  - `buildSvgReviewPrompt(contextText, svg, prevIssues?): string`（独立审查者 System Prompt + 严格 JSON 输出契约）；
  - `parseSvgIllustration(text)`（沿用原规则：闭合、≤256KB、不修补）与 `parseSvgReviewResult(text)`（严格 JSON、`pass:boolean/score:number/issues:string[]/fixHints:string` 校验）。
- `web/src/learning/services/svgReview.ts`（纯函数）：`reviewSvgMarkup(text)` 做结构/尺寸/`viewBox`/守卫检查并返回 `{ pass: boolean; issues: string[]; fixHints: string }`（若纯函数之外还需渲染探测，组合器 `evaluateSvgDraft` 在 service 层编排：先纯函数 → 后调用注入的 `SvgLayoutProbePort` → 后调 `reviewSvgWithAi`）。
- 新端口 `SvgLayoutProbePort`（定义于 `web/src/services/chat/` 或对应 ports 目录）：`probe(svg): Promise<{ pass: boolean; issues: string[] }>`；浏览器实现在适配层做离屏真实渲染与 bbox/字号/引用检测；测试注入假端口，Node 侧不 import DOM。
- `svgJobStore` 任务流水线改造：
  `start(sessionId, messageId, mode: 'fresh' | 'continueReview')` 入口取一次 `readSvgLoopConfig()` 快照存入 `SvgJob.configSnapshot`（运行中改设置不影响在途任务，见 §13.7.1）→ 循环 `generate → reviewMarkup → probeLayout → reviewWithAi` → 全过才 `setSvgIllustration(done)` 写持久化；任一步机器/AI 审查不过且有修订预算 → 带 `issues/fixHints` 进下一轮；非超时接口/解析异常立即 `failed` 零重试；超时类事件按 §13.7 v2 双池 + 墙钟处理；预算耗尽 reason code 按 §13.7.5 映射表（`review_rejected_exhausted` / `review_timeout_exhausted` / `stage_timeout` / `timeout_total`）等用户显式选择。任务上下文记录 `genAttempt` / `reviewAttemptForCurrentDraft` / 已扣池数 / `startedAt` 供 UI 显示当前轮次与超时池余量。
- `chatStore.setSvgIllustration`：`svgIllustration` 类型追加可选 `reviewMeta?: { attempts: number; score?: number }`（归档 v5 同步增加该可选字段，`toArchive`/`toLocal` 往返单测覆盖；不升 schema 版本以外的额外动作，`MIN_EXPORT_FORMAT_VERSION` 保持 3）。
- `learningHook`：`svgContent` 只透传 `status==='done'` 的已放行 `svg`（单测断言 `generating` / 内存草稿不会出现在 `svgContent`）。

### 13.6 R2 测试与验收门禁（含独立审核循环）
- **单测（Node 全绿）**：`reviewSvgMarkup` 全禁用模式（含实体编码、SMIL、`<style>`、`url(`、`on*` 贴引号、`javascript:`）、viewBox 缺失/非法/极端比；`parseSvgReviewResult`（合法 pass/fail、坏 JSON、缺字段、pass 非布尔一律不通过）；流水线状态机（假生成器+假审查器：首轮通过 1 次调用；首轮打回第 2 轮通过→只写最终过审 SVG、中间草稿 0 次写 store；连续不过到上限→`failed(review_rejected_exhausted)` 且 `svgIllustration` 无草稿；非超时网络/解析异常第 1 次即停不重试；手动「只重试审查 / 放弃草稿重新生成」行为正确；取消 abort）；`learningHook` 只传 `done` SVG；归档 v5 带/不带 `reviewMeta` 往返。配置与流水线单测落地文件与用例全表见 §13.7.8（`learningSvgLoopConfig.test.ts` / `learningSvgReviewPipeline.test.ts`）。
- **Playwright 无头探针**：拦截/注入假流模拟「第 1 轮草稿故意带 `<script>` 或叠字/审查 `pass:false` → 第 2 轮修订后通过」全过程，断言：**第 1 轮草稿从未出现在页面 DOM 中**、轮次状态更新正确、第 2 轮放行后 `<SafeSvg>` 渲染、成卡 `backBlocks` 含该最终 SVG 且不含第 1 轮草稿；DOM 侧断言无 `on*`、无 SMIL、无 `<style>`、无外部 href。DOMPurify `SafeSvg` 第二道防线同步加固（§3.4 `FORBID_TAGS` 增加 SMIL/style）。
- **真模型回归（本地 Key `deepseek-flash`）**：跑 3 个真实教学问题（大气、数学、物理各一），跑通后台生成→审查（含故意触发的审查意见修订若自然发生）→放行落库，统计首轮通过率/平均轮次/耗时，保存脱敏样例供 owner 看。
- **独立审核与审美门禁**：执行 Agent 完成后，独立审核 Agent 复跑全部上述门禁 + 构建 + APK 静态门禁（`source work/android-build-env.sh` 后 `assembleDebug` 与 `lintDebug`），并**亲自查看截图矩阵 PNG** 按 §13.4 Checklist 审审美；代码或审美任一项不通过即打回执行者修改复审，循环至全过再提 fork → 上游 PR。

### 13.7 SVG 循环/双预算池/递增超时最终配置（§13.7 v2，owner 2026-12-29 定稿拍板）

> **本节替代 §13.7 v1 一切 60s 固定超时、`2×轮次` 总硬顶及超时重置默认 false 的旧稿；冲突处一律以本节为准。** v1 旧字段 `svgStageTimeoutSeconds`、旧 `2×N` 调用计数、旧 `1~20` 轮次区间、旧默认关的 `svgTimeoutResetEnabled` 均已废止；旧存储中的多余字段读取时忽略（见 §13.7.1 迁移规则）。
> 既有 30s 定案与本参数无关、不动：AI 整理成卡的 `CARD_AI_TIMEOUT_MS = 30_000`（`web/src/learning/services/cardAiComposer.ts:4`，ADR-012 决策 2），以及 R4 `InteractiveCardComposer` 适配器收口的 30s 超时（§7 #2，尚未落地）。

#### 13.7.1 配置接口、持久化落点、快照语义与旧字段迁移

**落点定案（已核对代码）**：现有 `GlobalPolicy`（`web/src/learning/services/cardPolicy.ts:13-22`）是卡片三层能力策略，SVG 循环/超时/轮次属运行时生成调参，**不塞进 `GlobalPolicy`**。定案为独立 `SvgLoopConfig` 接口，落 `cardPolicy.ts`（与 `GlobalPolicy` 同文件）；读写与归一落 `policySettings.ts`（与 `readGlobalPolicy / writeGlobalPolicy` 同一 `KvPort` 通道，默认 `localKv`；内存夹具复用 `web/src/services/storage/memory.ts` 的 `createMemoryKv()`）。

**`SvgLoopConfig` 字段清单（字段名 / 类型 / 默认值 / 施工定案区间 / 归一与 clamp 规则）**：

| 字段 | 类型 | 默认值 | 施工定案区间 | 归一 / clamp 规则 |
|---|---|---|---|---|
| `svgReviewLoopEnabled` | `boolean` | `true` | 布尔开关 | 非布尔回退默认 `true` |
| `svgTimeoutResetEnabled` | `boolean` | `true` | 布尔开关 | 非布尔回退默认 `true` |
| `svgMaxLoopRounds` | `number`（整数） | `3` | `1–10`（审查修订池，owner 给定） | `Number(raw)` → 非有限回退默认 3 → `Math.round` → clamp `[1,10]` |
| `svgMaxTimeoutResetsTotal` | `number`（整数） | `4` | `0–10`（超时重置池，owner 给定） | 同上，clamp `[0,10]` |
| `svgMaxTotalDurationSec` | `number`（整数） | `900` | `300–3600`（全局墙钟，owner 给定） | 同上，clamp `[300,3600]` |
| `svgStreamStallTimeoutSec` | `number`（整数） | `60` | `15–120`（流静默看门狗，owner 给定） | 同上，clamp `[15,120]` |
| `genBaseTimeoutSec` | `number`（整数） | `180` | `30–900`（生成首轮超时，秒；施工定案区间） | 同上，clamp `[30,900]` |
| `genTimeoutStepSec` | `number`（整数） | `60` | `0–300`（生成递增步长，秒；施工定案区间） | 同上，clamp `[0,300]` |
| `genMaxTimeoutSec` | `number`（整数） | `600` | `genBaseTimeoutSec–1800`（生成封顶，秒；施工定案区间） | 同上；保存时若 `< genBaseTimeoutSec` 自动修正为 `= genBaseTimeoutSec` |
| `reviewBaseTimeoutSec` | `number`（整数） | `120` | `30–900`（审查首轮超时，秒；施工定案区间） | 同上，clamp `[30,900]` |
| `reviewTimeoutStepSec` | `number`（整数） | `30` | `0–300`（审查递增步长，秒；施工定案区间） | 同上，clamp `[0,300]` |
| `reviewMaxTimeoutSec` | `number`（整数） | `240` | `reviewBaseTimeoutSec–1800`（审查封顶，秒；施工定案区间） | 同上；保存时若 `< reviewBaseTimeoutSec` 自动修正为 `= reviewBaseTimeoutSec` |

> 区间标注：除 owner 显式给定的 `svgMaxLoopRounds 1–10`、`svgMaxTimeoutResetsTotal 0–10`、`svgMaxTotalDurationSec 300–3600`、`svgStreamStallTimeoutSec 15–120` 外，生成/审查 base/step/cap 区间为**施工定案区间，owner 给定默认值不变**；后续调参只改默认常量，不改区间语义。

持久化 API（落 `policySettings.ts`）：

```ts
const SVG_LOOP_KEY = 'chat-demo:svg:loop' // 与 'chat-demo:cards:global' 前缀隔离

/** 读取 SVG 循环配置；非对象/数组/null 守卫复用既有 readJson 口径，缺字段/损坏 JSON 回退默认。 */
export function readSvgLoopConfig(kv: KvPort = localKv): SvgLoopConfig
/** 写入 SVG 循环配置；保存前跑 base/cap 自动修正（gen/review cap ≥ base）。 */
export function writeSvgLoopConfig(config: SvgLoopConfig, kv: KvPort = localKv): void
/** 纯函数归一：首行防御 raw == null || typeof raw !== 'object' || Array.isArray(raw) 直接返回默认；布尔按类型回退；数值走 Number → 非有限回退默认 → Math.round → clamp 管线。Node 可单测。 */
export function normalizeSvgLoopConfig(raw: unknown): SvgLoopConfig
```

**旧字段迁移 / 忽略规则**：
- 旧 v1 存储若含 `svgStageTimeoutSeconds`（固定单阶段秒数）等废止字段，`normalizeSvgLoopConfig` 读取时**忽略多余键**，不报错、不回退默认整组；缺字段逐项回退默认。
- 旧 `svgMaxLoopRounds` 若落在 `11–20`，归一 clamp 到 `10`。
- 本配置**不进历史对话归档 v5**：归档 assistant fragment `svg_illustration`（§2.4）不含本配置；`reviewMeta` 仍按 §13.5 为可选字段。

**快照语义**：任务 `start(...)` 入口取一次 `readSvgLoopConfig()` 快照存入 `SvgJob.configSnapshot`；**运行中改设置只影响下一次任务**，在途任务按启动时快照跑完。

#### 13.7.2 三种计时分离（看门狗 / 阶段总时长 / 全局墙钟）

1. **流静默看门狗 `svgStreamStallTimeoutSec`**（整数 15–120，默认 60）：
   - 语义：SSE 流中每收到任意 chunk / reasoning / 事件即重置看门狗；连续配置值秒数内无任何数据到达，判卡死超时。
   - **代码核实（只读，2026-12-29 实查）**：本仓库无 `web/src/lib` 目录；流式实现位于 `web/src/services/api/` 与 `web/src/services/providers/`：
     - `web/src/services/api/sse.ts:105` `readServerSentEvents(stream, signal?)` AsyncGenerator；`reader.read()` 在 `sse.ts:120`，解码 chunk 在 `sse.ts:127`。**当前无任何 `onActivity` / `onChunk` 回调**。
     - `web/src/services/api/client.ts:135` `streamMessage(apiKey, body, signal, options?)`；消费 reader 于 `client.ts:156`。
     - `web/src/services/providers/openai.ts:22` `streamOpenai(config, body, signal)`；消费 reader 于 `openai.ts:50`。
     - `web/src/services/providers/index.ts:30` `streamActiveMessage(body, signal)` 门面，按通道路由到上两者（`index.ts:36` / `index.ts:43`）。
     - 现有调用方：`web/src/services/chat/store.ts:1078`、`web/src/learning/storage/providerCardAiComposer.ts:19`、`web/src/learning/services/workspaceQa.ts:54`，均不传回调。
   - **定案：新增可选参数 `onActivity?: () => void`（默认 `undefined`，不影响现有调用方）**，由 fetch reader 每读到 chunk 调用一次：
     - `readServerSentEvents(stream, signal?, onActivity?)`：在 `sse.ts:120` 每次 `reader.read()` 返回非 `done` 的 `value` 后（含 `sse.ts:127` 解码 chunk 处）调用 `onActivity?.()`；reasoning / 事件帧经同一通道产出时同样命中。
     - `streamMessage` 与 `streamOpenai` 各自追加可选 `onActivity` 形参并透传到 `readServerSentEvents`；`streamActiveMessage(body, signal, onActivity?)` 门面第三参透传两条线。
     - 看门狗在 svgJobStore 流水线内经 `TimerPort`（§13.7.8）维护：每次 `onActivity` 触发重置看门狗计时器；持续喂活动则不误触发，静默超间隔才触发。
   - **不得改变 Provider / 模型 / Key 选择（ADR-005 决策 4）**：看门狗只重置计时，不触发通道切换、不换 Key。审核者必须核验：慢流持续出字时看门狗不误触发；死流静默时准确触发。
2. **阶段总时长上限**：生成与审查各自独立的总时长预算，公式见 §13.7.3 / §13.7.4；与看门狗并行生效，任一先到点者生效。
3. **全局墙钟硬顶**：见 §13.7.5。

#### 13.7.3 生成超时递增（genAttempt 递增）

- 按第几次发起生成调用 `genAttempt`（从 1 开始；**超时重发与审查打回重画都算一次新发起，`genAttempt` 递增**）：

```
genTimeoutSec = min(genMaxTimeoutSec, genBaseTimeoutSec + genTimeoutStepSec * (genAttempt - 1))
```

- 默认：`genBaseTimeoutSec=180`、`genTimeoutStepSec=60`、`genMaxTimeoutSec=600`（序列 180→240→300→…→600 封顶）。
- 保存修正：若 `genMaxTimeoutSec < genBaseTimeoutSec`，保存时自动修正为 `= genBaseTimeoutSec`（审查 cap 同理，见 §13.7.4）；UI 给出可见提示或失焦回写归一值。
- 生成阶段每次实际生效超时时长 = `min(该阶段公式算出的 genTimeoutSec, 剩余墙钟秒数)`（见 §13.7.5）。

#### 13.7.4 审查超时独立 + 只重审不重画

- 审查超时按**同一张草稿**的第几次审查调用 `reviewAttemptForCurrentDraft` 从 1 计：

```
reviewTimeoutSec = min(reviewMaxTimeoutSec, reviewBaseTimeoutSec + reviewTimeoutStepSec * (reviewAttemptForCurrentDraft - 1))
```

- 默认：`reviewBaseTimeoutSec=120`、`reviewTimeoutStepSec=30`、`reviewMaxTimeoutSec=240`（120→150→180→…→240 封顶）。**草稿重画更换后 `reviewAttemptForCurrentDraft` 重置为 1；只重审当前草稿时递增。**
- 保存修正：`reviewMaxTimeoutSec < reviewBaseTimeoutSec` 时保存自动修正为 `= reviewBaseTimeoutSec`。
- **审查超时自动重发时，草稿原封不动保留在后台任务内存，只重调 reviewer，绝不重新生成 SVG。**
- **审查超时重试预算耗尽后（fail-closed）**：转失败，草稿仍不上屏、不写入已放行 `svgIllustration.svg`，仅内存态保留供用户手动操作；**不持久化草稿到 IndexedDB 卡片 / 消息正文字段**（守 ADR-012）。UI 给两个显式按钮：
  - **「只重试审查（保留草稿，不重画）」**：手动重入 reviewer，不触发 generator；显式用户动作，开启新一轮手动预算；
  - **「放弃草稿，重新生成」**：开启全新任务、新预算。
- **页面刷新后内存草稿丢弃**，不残留。
- 区分两类重试：**手动按钮**（显式用户动作，开启新一轮预算 / 允许手动重审）与**任务内自动重发**（受超时池 + 墙钟约束）。
- 审查器返回非超时但内容坏 / JSON 非法：属「接口 / 解析失败」，**零自动重试转 `failed`**，不进修订池打回生成者（生成者无法修复审查器坏 JSON），reason 见 §13.7.5。

#### 13.7.5 双预算池分离 + 全局墙钟硬顶 + 失败 reason 口径

> **本节替代旧 `2×轮次` 总调用硬顶公式；旧公式作废。**

1. **审查修订池 `svgMaxLoopRounds`**（UI 名「最大审查轮次」，整数 1–10，默认 3）：
   - **仅在机器审查或 AI 审查明确判不通过打回时扣 1**；超时重发**不扣**此池。设 1 = 审 1 次不过即停。
2. **超时重置池 `svgMaxTimeoutResetsTotal`**（整数 0–10，默认 4）：整个任务共享，每次超时后自动重发（生成超时或审查超时）扣 1；**0 表示即使开关开着也不自动重发**。扣池发生在每次自动重发前。
3. **全局墙钟硬顶 `svgMaxTotalDurationSec`**（整数 300–3600，默认 900）：从任务 `startedAt` 起算。
   - 每次发起模型调用前检查剩余时间 `remaining = maxTotalMs - elapsedMs`；若 `remaining <= 0` 直接终止转 `failed(timeout_total)`。
   - 每次阶段实际生效超时时长 = `min(该阶段算出的超时秒数, 剩余墙钟秒数)`；看门狗与阶段总时长并行生效，任何单阶段触发最早到点者生效，保证任何情况绝不越过全局硬顶。
4. **失败 reason code ↔ UI 分类 / 文案映射表**（内部 code 字符串与 UI 展示一一对应）：

| 内部 reason code | 触发场景 | UI 展示分类 | 草稿处理 |
|---|---|---|---|
| `stage_timeout` | 看门狗卡死超时；或生成阶段总时长到点；或 `svgTimeoutResetEnabled=false` 时任何阶段超时；或生成侧超时重置池耗尽 | 「阶段超时（stage timeout）」 | 不上屏、不写 `svgIllustration.svg`，内存态保留 |
| `timeout_total` | 全局墙钟 `svgMaxTotalDurationSec` 到点（`remaining <= 0`） | 「总时长超时（total timeout）」 | 同上 |
| `review_rejected_exhausted` | 机器 / AI 审查判不过打回，审查修订池 `svgMaxLoopRounds` 耗尽 | 「审查未通过，次数用尽（review rejected exhausted）」 | 同上 |
| `review_timeout_exhausted` | 审查阶段超时，超时重置池已耗尽（仅审查侧） | 「审查超时，重试耗尽（review timeout exhausted）」 | 同上，草稿可经「只重试审查」手动保留重审 |
| `aborted` | 用户主动取消 / App 销毁（**不算 failed**） | 「已取消」 | 内存草稿丢弃 |

   - **旧 code 替换说明**：v1 `failed('timeout')` → `stage_timeout`；v1 `failed('review_exhausted')` → `review_rejected_exhausted`；v1 `timeout_budget_exhausted` 拆分——生成侧耗尽 → `stage_timeout`，审查侧耗尽 → `review_timeout_exhausted`。代码与测试中不得再出现旧 code 字符串。
   - **超时开关关闭时**：任何阶段超时 reason 一律 `stage_timeout`，零自动重试。
5. **非超时错误零重试（ADR-005 对齐）**：HTTP 非 2xx / Key 失效 / 网络错误 / SSE 非超时解析错误 / 审查 JSON 非法，**一律立即 `failed`，不扣超时池、不自动重发**；只有超时类事件（看门狗、阶段总时长）才走超时池。禁止把 HTTP 401 / 500 等错误当作超时重试。
6. **旧版已审图保留**：任务开始前已有过审旧版 `status:'done'` SVG，任务失败 / 超时时保留旧版不动；首次生成失败才显示失败态（与 §13.3「重生成保留旧已审图」一致）。
7. **与 ADR-005 关系**：`svgTimeoutResetEnabled` 默认 `true` 属 owner 明确拍板的配置策略（用户可关，关即零自动重试）；超时重发只发生在同一显式发起任务内，且受双预算池 + 墙钟硬顶约束，非接口错误的无界重试。

#### 13.7.6 两个开关默认值与行为边界

**① `svgReviewLoopEnabled: boolean`，默认 `true`，UI 文案「审核者把关循环」**

- **开**：走 §13 完整链路「生成 → 机器硬审查 + 布局探测 + AI 审查 → 不过带 `issues/fixHints` 打回修订 → 复审」，全过才 `setSvgIllustration(done)` 放行上屏。
- **关**：跳过 AI 审查与自动修订循环。**安全底线永不关闭**，关路径检查分两栏（与单测断言一致）：
  - **仍强制执行（安全 / 资源封锁，纯函数、不依赖 AI）**：
    - `parseSvgIllustration`：`<svg` 开头、`</svg>` 结尾闭合，长度 ≤256KB；
    - 加固后的 `structuralSvgGuard` 全部禁用模式（§3.4 清单：实体解码、`data:image/svg+xml`、SMIL 四标签、`<style>`、`url(`、`javascript:`、`href="#"`、无空白前缀要求的 `on*`）；
    - 外部资源拦截：外部 `<image href="http(s)://…">` / 外链位图与其他外部资源；`javascript:` URI 拦截同此层。外链检查纳入关路径也跑的安全守卫 / 纯函数，不留在仅开链路才执行的 `reviewSvgMarkup` 里。
  - **跳过（布局 / 审美 / AI 审查项）**：viewBox 存在性与宽高比审美项、`<use href="#id">` / `url(#id)` 引用完整性检查、`SvgLayoutProbePort` 离屏布局探测、字号 / 叠字 / 越界检查、`reviewSvgWithAi` AI 审查。
  - 过了上述安全过滤后直接放行上屏。UI 状态小字「仅安全过滤（未启用审查循环）」，开关旁附风险提示：跳过布局 / 审美把关，可能出现空白图、叠字、字号过小或内部引用缺失（悬空引用属已接受的审美风险，不在关路径阻断）。

**② `svgTimeoutResetEnabled: boolean`，默认 `true`，UI 文案「超时自动重置」**

- **关**：任何阶段超时（看门狗卡死、生成总时长、审查总时长）立即 `failed`（`stage_timeout`），不自动重试。
- **开**：按超时池 `svgMaxTimeoutResetsTotal` 自动重发，并用递增后的超时（扣池发生在每次自动重发前；池为 0 不重发）。

#### 13.7.7 设置 UI 与状态文案

- **挂载位置**：设置对话框 general 区（`web/src/components/settings/SettingsDialog.tsx:114` 现有 `<CardsPolicySetting />` 之后）新增紧凑分组。新组件 `web/src/components/learning/SvgLoopPolicySetting.tsx`，样式复用 `CardsPolicySetting.module.css` 的 `group / groupTitle / row` 体系；数字框必要时补 `SvgLoopPolicySetting.module.css`。沿用项目已定义且存在的 CSS 变量（light / dark 两套定义见 `web/src/app/theme.css`；禁止新造未定义 `dsw-alias` 变量）；390×844 下不横向溢出（容差 ≤2px）、标签不挤压。
- **默认可见 4 项**：
  1. 开关「审核者把关循环」（默认开）；
  2. 开关「超时自动重置」（默认开）；
  3. 数值「最大审查轮次」（默认 3，范围 1–10，hint「仅审查不通过打回时扣减，超时重发不扣」）；
  4. 数值「首轮生成超时（秒）」（默认 180）。
- **折叠区「高级超时参数」**（简洁 `<details>` / 折叠面板，贴合现有设置页风格）8 项，按顺序：
  1. 生成超时递增步长（60）；
  2. 单次生成超时封顶（600）；
  3. 审查首轮超时（120）；
  4. 审查超时递增步长（30）；
  5. 审查超时封顶（240）；
  6. 超时重置总次数上限（4，范围 0–10）；
  7. 流静默看门狗秒数（60，范围 15–120）；
  8. 全局任务最长时长秒（900，范围 300–3600）。
- 全部整数校验 / clamp 并给用户可见反馈（非法输入提示或失焦回写归一值）；base / cap 自动修正也要在保存时给出提示或即时回写。
- **后台 SVG 面板状态文案**：
  - 生成中（第 N 次尝试）；
  - 审查中；
  - 审查未通过修订中；
  - 超时重置中（超时池 m/上限，`m` = 已重置次数；格式如「超时重置中（已用 1/4）」）；
  - 失败：区分 `stage_timeout` / `timeout_total` / `review_rejected_exhausted` / `review_timeout_exhausted` 四类；
  - 已放行；审查循环关时放行态附小字「仅安全过滤（未启用审查循环）」。
  - 草稿审核期间继续不上屏。

**i18n 键表（`web/src/i18n/zh.ts` 与 `web/src/i18n/en.ts` 成对新增；`TranslationKey = keyof typeof zh`，缺一则类型门禁报错）**：

| 键名 | zh-CN | en-US（语义对齐即可） |
|---|---|---|
| `svgPolicyTitle` | SVG 教学图解（后台生成） | SVG illustration (background generation) |
| `svgPolicyReviewLoop` | 审核者把关循环 | Reviewer gate loop |
| `svgPolicyReviewLoopHint` | 仅安全过滤（未启用审查循环） | Safety filter only (review loop off) |
| `svgPolicyReviewLoopRisk` | 关闭后跳过布局/审美把关，可能出现空白、叠字、字号过小或引用缺失 | Layout/aesthetic review is skipped; blank art, overlaps, tiny text or broken references may occur |
| `svgPolicyTimeoutReset` | 超时自动重置 | Reset on timeout |
| `svgPolicyMaxRounds` | 最大审查轮次 | Max review rounds |
| `svgPolicyMaxRoundsHint` | 1–10，默认 3；仅审查不通过打回时扣减，超时重发不扣 | 1–10, default 3; decremented only on review rejection, not on timeout resets |
| `svgPolicyGenBaseTimeout` | 首轮生成超时（秒） | First-generation timeout (seconds) |
| `svgPolicyAdvanced` | 高级超时参数 | Advanced timeout parameters |
| `svgPolicyGenStep` | 生成超时递增步长（秒） | Generation timeout step (seconds) |
| `svgPolicyGenCap` | 单次生成超时封顶（秒） | Generation timeout cap (seconds) |
| `svgPolicyReviewBase` | 审查首轮超时（秒） | Review first-round timeout (seconds) |
| `svgPolicyReviewStep` | 审查超时递增步长（秒） | Review timeout step (seconds) |
| `svgPolicyReviewCap` | 审查超时封顶（秒） | Review timeout cap (seconds) |
| `svgPolicyTimeoutResets` | 超时重置总次数上限 | Max timeout resets |
| `svgPolicyTimeoutResetsHint` | 0–10，默认 4；0 表示不自动重发 | 0–10, default 4; 0 means no auto retry |
| `svgPolicyStallTimeout` | 流静默看门狗（秒） | Stream stall watchdog (seconds) |
| `svgPolicyStallTimeoutHint` | 15–120，默认 60；持续无数据到达即判卡死 | 15–120, default 60; triggers on silence |
| `svgPolicyMaxTotal` | 全局任务最长时长（秒） | Max total task duration (seconds) |
| `svgPolicyMaxTotalHint` | 300–3600，默认 900 | 300–3600, default 900 |
| `svgPolicyBaseCapFix` | 封顶值已按首轮超时自动调整 | Cap auto-adjusted to first-round timeout |
| `svgStatusGenerating` | 生成中（第 {n} 次尝试） | Generating (attempt {n}) |
| `svgStatusReviewing` | 审查中 | Reviewing |
| `svgStatusRevising` | 审查未通过，修订中 | Revision after review rejection |
| `svgStatusTimeoutReset` | 超时重置中（已用 {m}/{total}） | Resetting after timeout ({m}/{total} used) |
| `svgStatusFailedStageTimeout` | 阶段超时，请重试 | Stage timeout, please retry |
| `svgStatusFailedTotalTimeout` | 任务总时长超时 | Total task duration timeout |
| `svgStatusFailedReviewRejected` | 多次审查未通过 | Review rejected after exhausting rounds |
| `svgStatusFailedReviewTimeout` | 审查超时，重试耗尽 | Review timeout, retries exhausted |
| `svgStatusDoneFilterOnly` | 仅安全过滤（未启用审查循环） | Safety filter only (review loop off) |
| `svgActionRetryReviewKeepDraft` | 只重试审查（保留草稿，不重画） | Retry review only (keep draft, no regen) |
| `svgActionDiscardAndRegenerate` | 放弃草稿，重新生成 | Discard draft and regenerate |

- **截图矩阵（并入 §13.4）**：设置面板在 `390×844` 与 `1280×800` 下分别覆盖「默认 4 项收起态」「高级折叠展开态（含全部 8 项与开关状态）」「关审查循环风险提示」，共至少 4 张 PNG；审核 Agent 必须 Read 亲眼看审美，无横向溢出（容差 ≤2px）、标签不挤压。

#### 13.7.8 测试与门禁清单（替换 v1 §13.7.4，同步 §13.6）

**纯函数单测（假时钟 / `TimerPort` fake timers，沿用 v1 `TimerPort` 设计并补充看门狗所需能力）**，落地 `web/test/learningSvgLoopConfig.test.ts` 与 `web/test/learningSvgReviewPipeline.test.ts`（命名对齐现有 `learning*.test.ts` 与 `node:test` + `node:assert/strict` 风格；若并入既有 svgReview 测试文件，保持 `learning*.test.ts` 前缀）：

A. 配置纯函数（`learningSvgLoopConfig.test.ts`）：
- 默认值与旧存储回退：空 KV、部分字段缺失、损坏 JSON 均回退 `defaultSvgLoopConfig()`；
- 非对象 / 数组 / null 防御：JSON 数组 / 字符串 / 数字 / `null` 结果等于默认；
- 全部字段越界 clamp（按 §13.7.1 区间表）；旧 `svgStageTimeoutSeconds` 等多余字段读取时忽略；
- base > cap 保存自动修正：`genMaxTimeoutSec` 修正为 `genBaseTimeoutSec`、`reviewMaxTimeoutSec` 修正为 `reviewBaseTimeoutSec`；
- 递增与封顶公式：genAttempt 1→180、2→240、3→300…cap 600；genAttempt 在超时重发与打回重画时都递增；reviewAttemptForCurrentDraft 同草稿递增 120→150→180…cap 240，草稿重画后重置 1。

B. 流水线（`learningSvgReviewPipeline.test.ts`）：
- 双池扣减互不抢占：超时重发扣超时池、不扣审查轮次池；审查判不过打回扣审查轮次池、不扣超时池；`svgMaxLoopRounds=1` 审 1 次不过即停不打回；`svgMaxTimeoutResetsTotal=0` 即使开关开也不自动重发；
- 全局墙钟硬顶对阶段超时的裁剪：`min(阶段超时, 剩余墙钟)`；`remaining<=0` 或到点转 `failed(timeout_total)`；
- 审查超时只重审不重画：断言 generator 调用次数不变、reviewer 再调 1 次、草稿引用不变；审查超时耗尽转 `review_timeout_exhausted`，草稿不上屏、不写 `svgIllustration.svg`、不持久化草稿；
- 手动「只重试审查（保留草稿，不重画）」只调 reviewer 不调 generator；「放弃草稿，重新生成」开启新预算；刷新 / 内存清空后草稿不残留；
- `svgReviewLoopEnabled=false`：不调 reviewer、不自动打回，但 `parseSvgIllustration` / `structuralSvgGuard` / 外部 image 拦截仍拦截恶意 SVG；
- `svgTimeoutResetEnabled=false`：任何超时零自动重发（generator / reviewer 次数均为 1）；
- 运行中改设置不影响当前任务 `configSnapshot`：改 kv 后当前任务参数不变、下次任务用新值；
- 非超时错误（HTTP 401 / 500、审查 JSON 非法）零自动重发、不扣超时池；
- 慢流持续 `onActivity` 重置看门狗不触发卡死（假时钟下推进 < stall 间隔持续喂活动，再超 stall 间隔才触发）。

**`TimerPort` 定案**：现有 `SchedulerPort`（`web/src/services/adapters/scheduler.ts`）是 rAF / 帧节流端口，不承载超时与 Abort 计时，**不复用**。新增：

```ts
export interface TimerPort {
  now(): number
  setTimeout(fn: () => void, ms: number): number
  clearTimeout(handle: number): void
}
```

浏览器实现 `browserTimer`（`Date.now` / `setTimeout` / `clearTimeout`）落 `web/src/services/adapters/timer.ts`；Node 单测夹具 `createManualTimer()`（虚拟时钟 + 待触发回调表，可手动推进时间 / flush）落测试侧或适配层夹具目录；按 `serviceRoot.ts` 既有注入纪律由组合根注入。看门狗重置、阶段超时与墙钟判断均经该端口，不依赖真实 sleep。

**Playwright 浏览器探针**（假 SSE 服务可编程控制 chunk 间隔；假流功能门禁与真实模型分开标注）：
- 慢流持续出字不触发看门狗，但总时长超时触发（通过测试配置小超时 / 小墙钟或可控时间缩放；不在 UI 放开非法范围，仅内部依赖注入配置）；
- 死流静默触发看门狗；
- 审查超时只重审不重画且草稿不上屏（DOM 断言草稿 SVG 从未出现、generator 请求计数不变、reviewer 请求计数增加）；
- 预算耗尽后「只重试审查（保留草稿，不重画）」「放弃草稿，重新生成」两个手动按钮可用且行为正确；
- 设置面板默认 4 项 + 高级折叠展开态在 `390×844` 与 `1280×800` 下排版美观无溢出（截图交审核者亲眼看 PNG）。
