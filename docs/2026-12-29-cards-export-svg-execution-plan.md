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

| # | 工作项 | 文件 | 内容 |
|---|---|---|---|
| 1 | 消息字段 | `services/chat/types.ts`（AssistantMessage）+ chatStore action | `svgIllustration?: { status: 'generating'|'done'|'failed'; svg?: string; generatedAt: number }`；`setSvgIllustration(sessionId, messageId, illustration)` 更新消息 + `saveSession` |
| 2 | 提示词纯函数 | 新 `web/src/services/chat/svgPrompt.ts` | `buildSvgPrompt(history, svgs): string`——系统模板（固定 viewBox/最小字号/禁外部资源）+ 分支可见消息纯文本（14k 总上限，priorContext 每条 200 字符摘录，口径同 `learningHook.ts:40`）+ 已生成 SVG 原文注入（8k 上限，超限截断注明）+ 输出契约（仅完整 `<svg>…</svg>`）。点击瞬间快照语义由调用方保证（拼装时一次性取 history） |
| 3 | 结果解析纯函数 | 同上文件 | `parseSvgIllustration(text): { svg: string } | null`——trim 后须 `<svg` 开头 `</svg>` 结尾；≤256KB（字符数）超限判 failed 不写库；其余一律拒绝不修补 |
| 4 | 任务 store | 新 `web/src/services/chat/svgJobStore.ts` | §2.3 定案；动作：`start(sessionId, messageId)`、`abort(messageId)`、状态镜像 `statusOf(messageId)`；`start` 内部：buildSvgPrompt → provider 流式（for-await 收集，模板抄 `learning/storage/providerCardAiComposer.ts`，30s 超时）→ parse → `structuralSvgGuard`（加固版）→ 过 → chatStore.setSvgIllustration(done)；任一步失败 → setSvgIllustration(failed)。**不动 chat 流**（不占消息流、不触发自动成卡 hook 的 AI 评分——hook 只看 reply.blocks） |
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
| 1 | 依赖 | `web/package.json` | `sql.js` 精确锁版本（安装时以 `pnpm` 解析结果回写本计划；当前 npm latest ~1.13.0）；仅此一个新依赖（D2） |
| 2 | SqlitePort | 新 `web/src/learning/ports/sqlitePort.ts` | 最小接口：`init(): Promise<SqliteDb>`；`SqliteDb = { exec(sql): void; run(sql, params: unknown[]): void }`——assembler 只 import 端口 |
| 3 | 纯映射层 | 新 `web/src/learning/services/apkg/apkgMapping.ts` | `FlashCard[] → ApkgData{ notes; cards; revlog: []; media: [] }`（R3 只有 new 态：`type=0/queue=0/due=createdAt 序位/ivl=0/factor=2500/reps=0/lapses=0`）；过滤 `deletedAt==null && status!=='candidate'`；qa→Basic、cloze→Anki Cloze（`{{cN::}}` 每槽一卡）；标签降级 `deepchat:group:<id>`（字符归一 §3.3）；脱敏：`card.id/sessionId/messageId` 不进任何列、media 名 `media_<n>.<ext>`；diagram/含图卡按无图导出 + 计数返回（`skippedMediaCount`） |
| 4 | 组装层 | 新 `web/src/learning/services/apkg/apkgAssembler.ts` | 接收 `SqlitePort` 注入：DDL 常量（固化 `work/apkg-probe/ddl.sql`，**剔除 `sqlite_stat1/stat4` 两行**）→ 建 `collection.anki2` → 写 col 行（`crt=导出时刻秒`、`ver=11`、**`col.tags='{}'`**；Basic/Cloze 模型常量按 **§12.1 修正口径**，不再笼统取 probe `models.json` 的 Cloze；Deck id=1；`col.conf.curModel` 必须指向存在的 model id）→ notes/cards 插入 → zipWriter 打包（`collection.anki2` + JSON `media` 文件 `{}`）→ Blob |
| 5 | 浏览器适配 | 新 `web/src/learning/storage/sqlJsAdapter.ts` | 懒加载 `import('sql.js/dist/sql-wasm.js')`；`locateFile` 显式 URL（rspack asset）；失败抛错走降级提示 |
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
   - **`lintDebug` 当前沙箱不可声称通过**：当晚实测拉取 `com.android.tools.lint:lint-gradle:31.5.2` 报 Java SSL `PKIX path building failed`，属工具链/证书缓存阻塞，与产品代码无关；标「环境阻塞待解」，修复后再补。

### 12.6 执行顺序、分支 / PR 与多 Agent 审核闭环（覆盖 §10、§11-5、handoff 旧推送约定）

1. **增量顺序**：`R1 → R3 → R2 → R4 → R5` **串行推进**（owner 已授权 MainAgent 判断增量顺序；目的：避免 R1/R3 同时改 `CardsPanel.tsx` 引发冲突，R1 先铺好 `imageFiles` / `svgContent` 门槛与字段供 R2/R4 使用）。如确需并行预研，只能各自独立 `git worktree`，正式落地仍按上述顺序。每完成一个增量，PR 由 owner 合并后再以最新 `origin/main` 开下一增量；若 owner 未即时合并且需继续，允许叠在已审核通过的前置分支上并在 PR 说明中注明，前置合并后 rebase。
2. **分支与 PR 路径（owner 已拍板）**：账号 `ki0p-ec` 对上游 `cjq1235/dschat-byok` 权限为 READ（禁止直接推上游 main），对 fork `ki0p-ec/dschat-byok` 为 ADMIN。因此覆盖 handoff 旧句「只推 origin」：**各增量推 fork feature 分支 → 用 gh 向上游 `cjq1235/main` 提 PR → owner 审查合并**。严禁助手自行 merge。保留根目录未跟踪文件 `web/.github/workflows/pages.yml`，不提交、不删除。
3. **执行与审核严格分离（owner 硬性要求）**：
   - 每个增量起**独立执行子 Agent**；完成后另起**未参与实现的独立审核子 Agent** 把关。
   - 审核者必须实跑本计划与第 12 节门禁、对照规格条目号与「不做清单」、核查凭据脱敏与证据真实性（禁止伪造输出/完成状态）。不得用执行者自述替代复跑。
   - 审核不通过 → 退回原执行子 Agent 按问题清单修改 → 再交独立审核复审，**循环直到审核通过**才允许 commit / push fork / 提 PR。遇需 owner 拍板的规格外取舍，停下上报，不自作主张扩范围。

### 12.7 闭环边界一句话口径

- **本环境可闭环（须给实测证据）**：纯函数单测、类型/lint、Web 生产构建、Playwright 真 DOM/IndexedDB 无头流程（含假流与可选真实模型回流）、官方 Anki 后端导入 `.apkg` 核验字段/标签/调度、壳静态校验、`assembleDebug` 出 APK 与 `aapt`/`apksigner` 核验、fork 推分支与向上游提 PR。
- **本环境不可闭环（一律标「待真机验证」，不得宣称可用）**：实体手机 WebView 运行时（壳内 `file://` wasm 加载、SVG 实机渲染）、blob 二进制落盘到 Downloads、AnkiDroid 实机导入、ADB 真实触控与 UI 观感、后台冻结/锁屏续流、录音/播放、`lintDebug`（当前环境证书缓存阻塞）。
