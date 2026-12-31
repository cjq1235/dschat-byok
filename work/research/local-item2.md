# TD-035 调研报告：SVG 默认审查循环 0/3 放行的根因证据与唯一推荐治理方案（local-item2）

日期：2026-12-31。方式：只读代码调研 + 本地留存证据核对。全程未修改任何源码/设置，未执行 git 写操作、未联网、未触碰 ADB/真机。
所有代码引用为 `相对路径:行号`；所有真机数据均取自 `work/device-validation/2026-12-30-pr4-10-r1/` 已落盘 JSON，沙箱数据取自 `work/r2-evidence/`。

---

## 1. 五条线索逐条坐实 / 修正

### 1a. 生成上下文 200 字 vs 审查上下文 1000 字 —— 坐实，且比线索更严重（三级截断）

生成提示词单条上下文摘录上限 **200 字**：

```13:15:web/src/services/chat/svgPrompt.ts
const CONTEXT_EXCERPT_MAX = 200
/** 被否草稿注入长度上限。 */
const DRAFT_MAX_CHARS = 20_000
```

```58:59:web/src/services/chat/svgPrompt.ts
      question: clip(input.question, CONTEXT_EXCERPT_MAX),
      answer: clip(input.answer, CONTEXT_EXCERPT_MAX),
```

审查提示词上下文上限 **1000 字**（question + answer + priorContext 拼接后统一截 1000）：

```92:95:web/src/services/chat/svgPrompt.ts
  const user = JSON.stringify({
    context: clip(contextText, 1_000),
    svg: clip(svg, DRAFT_MAX_CHARS),
    prevIssues: (prevIssues ?? []).map((issue) => clip(issue, 300)),
```

拼接来源（answer 是 UI 传入的 500 字版，不是 200 字版）：

```98:99:web/src/services/chat/svgPipeline.ts
const contextTextOf = (context: SvgPipelineContext): string =>
  [context.question, context.answer, ...context.priorContext].filter(Boolean).join('\n')
```

UI 传参两处均为 **answer 截 500 字**：

```130:132:web/src/components/learning/SvgIllustrationCard.tsx
  const context = {
    question: questionContent,
    answer: answer.slice(0, 500),
```

`web/src/components/messages/AssistantMessage.tsx:128-132`（底部入口 `onGenerateSvg`）同样 `answer: responseText.slice(0, 500)`；`responseText` 为正文全文拼接（`AssistantMessage.tsx:120-123`），A-04 真机正文 3880 字符。

**净效果**：生成者只看到回复前 200 字，审查者看到前约 1000 字（question 占掉一部分）。长回复（如真机 3880 字）中，审查者掌握的"核心机制/关键步骤"远多于生成者 → 审查清单第①③条（准确性、缺关键步骤）天然容易打回，且生成者按 200 字信息重画多少轮也补不齐审查者看到的内容。**这是结构性不对称，不是模型偶发挑刺。**

`DRAFT_MAX_CHARS = 20_000` 坐实（`svgPrompt.ts:15`），但注意：**它不是生成输出上限**（生成输出上限 `SVG_MAX_CHARS = 256_000`，`svgPrompt.ts:7`），而是"被否草稿回注生成提示词"（`svgPrompt.ts:66`）与"草稿送审"（`svgPrompt.ts:94`）的截断上限。连锁问题：
- 生成者提示词总长硬顶 `PROMPT_MAX_CHARS = 14_000`（`svgPrompt.ts:11,73-76`）。修订轮 user = 上下文 JSON（约 600–900 字）+ 草稿 JSON（≤20000+ 字）+ 修订指令。**草稿一旦超约 13k 字，14k 硬截会把尾部的 issues/fixHints 和"按意见修正"指令整段切掉**——修订轮模型拿到的是"半张旧图、零意见"，等于盲重画。
- 20k–256k 字之间的合法 SVG：机器检查放行（≤256KB），但送审只给前 20k 字（非闭合片段），审查者面对残缺源码几乎必然打回。
- 另注：`stripFence`（剥 ``` 围栏）只用于审查者 JSON 解析（`svgPrompt.ts:127-136`），`parseSvgIllustration` 对生成输出**零修补**（`svgPrompt.ts:107-121`）——生成者若输出 ```svg 围栏或前后带解释文字，直接判"非完整闭合"，白耗一轮修订池（沙箱样本 1 疑似此因，见 §3.2）。

### 1b. 布局探测字号来源与「约 6.9px」 —— 坐实：先 attr，再 getComputedStyle（继承 body 14px），最后才 16

```123:132:web/src/services/adapters/svgLayoutProbeBrowser.ts
        // 手机等效字号：minFont × (330 / viewBoxWidth) ≥ 10。
        const fontSizes = texts.map((text) => {
          const attr = parseFloat(text.getAttribute('font-size') ?? '')
          const computed = parseFloat(getComputedStyle(text).fontSize)
          return Number.isFinite(attr) ? attr : Number.isFinite(computed) ? computed : 16
        })
        const minFont = fontSizes.length ? Math.min(...fontSizes) : 16
        const mobileFont = minFont * (330 / viewBox.w)
        if (mobileFont < 10) {
          issues.push(`最小字号在 330px 手机宽度下约 ${mobileFont.toFixed(1)}px，小于 10px。`)
        }
```

- 无 `font-size` 属性时**先取 `getComputedStyle`**，探测容器挂在 `document.body` 下（`svgLayoutProbeBrowser.ts:62-71`），继承全局 body 字号：

```15:15:web/src/app/theme.css
  --ds-font-size-m: 14px;
```

```17:18:web/src/app/global.css
  font-family: var(--dsw-font-family);
  font-size: var(--ds-font-size-m);
```

即兜底链是 **attr → computed(≈14px) → 16**。线索"直接 16"不成立；16 只在 computed 也解析失败时用。
- 「约 6.9px」的算术：**14 × 330 / 670 ≈ 6.90**；viewBox 宽在 **660–676** 区间时 `toFixed(1)` 均显示 6.9（660→7.0 边界、667→6.92、676→6.85）。即：**模型没写显式 `font-size`、viewBox 宽约 670** 时必报此错。若 viewBox 取契约推荐的 720：14×330/720≈6.4px；760→6.1px，都 <10。
- 阈值：**等效字号下限 10px**，硬编码在 `svgLayoutProbeBrowser.ts:131`（非配置项）。生成契约已要求"所有 `<text>` 字号 ≥22px"（`svgPrompt.ts:36`），但**机器不强制**——只要模型漏写任何一个 text 的 font-size，整图按 14px 判死。22px 在 viewBox 720 下等效 22×330/720≈10.1px，刚好过线；viewBox 760 下 22px→9.6px 反而不过线，契约"600–760 + ≥22px"本身在右端不自洽（760 宽需 ≥23.1px）。
- 真机实际显示宽度 313.3px（`03-features/a04-filter-only-fresh.json` `svgRect.w=313.3`，viewBox `0 0 720 560`，`SafeSvg.module.css:10-14` `max-width:100%; max-height:320px`），探测用的 330 是略偏乐观的常数：真实等效字号还要再乘 313.3/330≈0.95。

### 1c. 沙箱失败是"非完整闭合解析失败" vs "AI 挑刺" —— 两类都存在，各有实锤

`work/r2-evidence/real-samples/summary.json`（deepseek-flash，3 样本）：
- **1-meteo（冷锋暖锋）**：`reason=review_rejected_exhausted`，`reviewIssues=["非完整闭合 SVG 或超过 256KB。"]`，`genAttempts=3`。三次全卡在**机器解析**（`svgPipeline.ts:208-209` 的固定文案），从未进 AI 审查。结合 1a 的"生成侧零围栏剥离"，高度疑似模型带了 ```svg 围栏/解释文字被整段判死；每轮修订注入的意见只有"输出完整闭合、未超长的 SVG"这一句泛话，没有告诉模型"你带了围栏/前后缀"。
- **3-phys（斜面受力）**：同 reason，但 `reviewIssues` 是 8 条**AI 审查具体意见**（θ 角标位置错、G∥/G⊥/N/f 方向与斜面几何不平行不垂直、平衡关系无配对标识、物块未沿斜面摆放、配色 5 种高饱和过散等）——这是 AI 审查按坐标级精度挑几何错误，且意见相当专业、并非无脑挑刺；问题在于生成者只拿 200 字上下文 + 上一稿 ≤20k 字，很难按 8 条坐标级意见一次改对。
- **2-math（相似三角形）**：首轮过，score=88。

**结论**：0/3 与 1/3 是"解析层白耗池"与"审查层改不对"叠加，不是单一"审查过严"。

### 1d. 失败草稿/意见只在内存，落盘只有 `status:'failed'` —— 坐实

- 草稿与意见只存模块内存 Map：`svgJobStore.ts:55`（`const jobs = new Map<string, SvgJob>()`），字段 `draft/draftIssues/draftFixHints` 定义于 `svgJobTypes.ts:60-63`（注释"内存草稿（绝不落库）"）；调试读取仅 `peekDebug`（`svgJobStore.ts:217-220`）。
- 失败落盘：

```257:261:web/src/services/chat/svgJobStore.ts
  persistFailed: (sessionId, messageId, hadPriorDone) => {
    if (hadPriorDone) {
      return
    }
    setSvgIllustration(sessionId, messageId, { status: 'failed', generatedAt: Date.now() })
  },
```

**只写 status+时间戳；reason、reviewMeta、draftIssues、draft 全不落盘**（持久化类型 `web/src/services/chat/types.ts:47-52` 也没有 reason 字段）。刷新/重进会话后内存 job 消失，失败原因只剩 UI 文案，事后无法归因——TD-035 说"需调阅留存审查意见与草稿"，真机这 3 次失败的意见**已经不可调阅**（真机脚本只采 UI 文本，未调 peekDebug；沙箱 R2 脚本调了，见 §3.2）。

### 1e.（补充坐实）`status='revising'` 从未被赋值

`'revising'` 在类型（`svgJobTypes.ts:9`）与 UI（`SvgIllustrationCard.tsx:32,178,218`）中存在，但全 `web/src` 无任何 `status = 'revising'` 赋值；管线只设 `generating/reviewing/done/failed`（`svgPipeline.ts:179,253,297,103`）。UI 的「审查未通过，修订中」是由 `job.status==='generating' && genAttempt>1` 映射出来的：

```82:83:web/src/components/learning/SvgIllustrationCard.tsx
  if (job.genAttempt > 1) {
    return t('svgStatusRevising')
```

真机 trace 里 `"status":"generating","text":"审查未通过，修订中"` 与此完全吻合。属于死状态值（轻微债，不影响功能，但会误导按状态机读代码/写测试的人）。

---

## 2. 完整状态机、每步检查项、超时与池

编排：`web/src/services/chat/svgPipeline.ts` `createSvgPipeline().run`（159-302 行）。`svgMaxLoopRounds` 唯一消费点：`svgJobStore.ts:93` `reviewPoolLeft: config.svgMaxLoopRounds`（启动快照，运行中改设置不影响在途任务）。

### 2.1 顺序（开循环 `svgReviewLoopEnabled=true`）

1. **生成**（`svgPipeline.ts:178-206`）：`status='generating'`；流式收集 text_delta（`svgPorts.ts:36-47`），复用活动 Provider/模型/Key，`thinking:disabled`、`safety_check:high`（`svgPorts.ts:50-59`）。
2. **解析**（`svgPipeline.ts:207-213` → `parseSvgIllustration`，`svgPrompt.ts:107-121`）：trim 后须 `<svg` 开头、`</svg>` 结尾、≤256000 字符；**零修补零猜测**，失败走 `rejectFlow(['非完整闭合 SVG 或超过 256KB。'],…)` —— **同样扣修订池**。
3. **机器硬审查**（`svgPipeline.ts:214-220` → `reviewSvgMarkup`，`svgReview.ts:75-109`）：闭合/256KB → `securitySvgGuard`（安全底线）→ viewBox 存在且四数值合法 → 宽高比 0.5–2.4（`svgReview.ts:17-18`）。失败同样扣修订池。
4. **离屏布局探测**（`svgPipeline.ts:233-245` → `browserSvgLayoutProbe`）：先 `securitySvgGuard` + `sanitizeSvgMarkup` 再进离屏 DOM（`svgLayoutProbeBrowser.ts:55-60`，容器 760×600 挂 body 外 -9999px）。检查项与默认阈值（全部硬编码于该文件）：
   | 检查 | 阈值 | 行号 |
   |---|---|---|
   | 可见元素数（text+shape） | ≥2 | 84-86 |
   | 包围盒面积 / viewBox 面积 | ≥15% | 107-109 |
   | 越界（text/shape bbox） | 容差 2px | 111-121 |
   | 手机等效字号 minFont×330/viewBoxW | ≥10px | 123-133 |
   | 文本两两叠字（交面积/较小框） | ≤10% | 136-142 |
   | 悬空内部引用（use href / url(#id)） | 0 个 | 34-49,145-148 |
   **无对比度检查**（颜色对比不在探测项里）。失败 `stage='gen'` + 扣修订池，fixHints 是泛话「按探测意见调整坐标 / 字号 / 布局。」（`svgPipeline.ts:242`），issues 里带具体探测文案（含 6.9px 那条）。
5. **AI 审查**（`svgPipeline.ts:247-291`）：`status='reviewing'`；审查者独立 system（`svgPrompt.ts:85-91`，五项清单：准确性/图文对应/教学完整性/布局配色/可读性），输出 schema `{"pass":boolean,"score":number(0-100),"issues":string[],"fixHints":string}`，`parseSvgReviewResult` 严格校验（`svgPrompt.ts:143-181`），坏 JSON→null→`provider_error` 零重试。**通过条件只看 `pass` 布尔，score 不参与判定**（`svgPipeline.ts:284-289`），即没有可调的"评分阈值"——松紧全在审查提示词措辞。
6. **打回 = 带意见重画（revise），不是仅重审**：`rejectFlow`（`svgPipeline.ts:110-127`）扣 `reviewPoolLeft`，存 `draftIssues/draftFixHints`，`genAttempt+=1`、`reviewAttemptForCurrentDraft=1`，回生成阶段把 `rejectedDraft+issues+fixHints` 注入生成提示词（`svgPipeline.ts:186-192`、`svgPrompt.ts:63-71`）。**解析失败/机器审查失败/布局探测失败/AI 打回四类共用同一个 3 格修订池**。
7. **`review_rejected_exhausted` 触发**：`svgPipeline.ts:120-123`，`reviewPoolLeft<=0`（默认 3：第 3 次打回即终态；成功路径最多 1 次初稿 + 2 次修订）。手动「只重试审查」`continueReview` 模式任何打回**立即**耗尽（`svgPipeline.ts:111-115`）。
8. **done**：`svgPipeline.ts:297-298`，`persistDone` 落库 svg+reviewMeta（`svgJobStore.ts:110-118`）。

### 2.2 超时（默认值 `cardPolicy.ts:83-96`）

- 生成单阶段：`min(genMax 600, genBase 180 + step 60×(genAttempt-1))` 秒（`cardPolicy.ts:178-181`；genAttempt 含修订轮，故修订轮生成超时逐轮 +60s），再与全局剩余取 min（`svgPipeline.ts:182`）。
- 审查单阶段：`min(reviewMax 240, reviewBase 120 + step 30×(同稿审查次数-1))` 秒（`cardPolicy.ts:184-190`）。审查超时**只重审不重画**，扣超时池（`svgPipeline.ts:139-153`）。
- 流静默看门狗 60s（无任何 chunk 判卡死，`svgPipeline.ts:41-95` `runStage`）；全局墙钟 900s（`svgPipeline.ts:170-173,248-251`→`timeout_total`）；超时重置池 4（生成/审查共享；生成侧耗尽→`stage_timeout`，审查侧耗尽→`review_timeout_exhausted`）。
- 真机 3 次失败耗时 30–42s，**远未触任何超时**——TD-035 不是超时配置问题。

### 2.3 为什么 A-04b（仅安全过滤）24.3s 一次成功、且与 XSS 防线无关

关循环分支：`svgPipeline.ts:215` 走 `reviewSvgSafetyMarkup`（`svgReview.ts:50-70`：闭合/256KB/安全守卫，**跳过 viewBox 审美项**），然后 `svgPipeline.ts:292-294` **跳过布局探测与 AI 审查**，`reviewMeta={attempts:0}` 直接 done。一次生成调用即终态，故 24.3s。
**安全防线两条路径完全一致且始终在线**：
- 纯函数守卫 `securitySvgGuard`（`svgSanitize.ts:78-107`）：实体解码后拦 script/SMIL/style/foreignObject/iframe/a、on* 事件属性、`javascript:`、`data:text/html`、`data:image/svg+xml`、所有 `url(`、外链 image/use、非法实体。开/关循环、探测离屏渲染前都跑。
- 上屏 `SafeSvg`（`SafeSvg.tsx:16-40`）：守卫 + DOMPurify 白名单净化（`svgPurifyConfig.ts:26-49`，FORBID script/style/animate/a 等 + FORBID_ATTR style + href 只放行 `#id` 与位图 data URI）后才 `dangerouslySetInnerHTML`。
- 探测离屏渲染同样先守卫+同一份净化（`svgLayoutProbeBrowser.ts:55-60`、`svgPurifyConfig.ts:22-25` 注释明确共用口径）。
**因此提高放行率的任何改动都不需要也不允许触碰这两层**；A-04b 的 XSS 断言（badTags=[]、badAttrs=[]、hrefCount=0）验证的正是这两层，与循环放行率正交。

---

## 3. 本地留存证据核对（只读）

### 3.1 真机 A-04a 三次 fresh 失败（`work/device-validation/2026-12-30-pr4-10-r1/03-features/`）

| # | 证据文件 | 起→止（epoch ms） | 耗时 | 终态 | 阶段轨迹 |
|---|---|---|---|---|---|
| 1 | `a04-a05-svg-cycle.json` / `a04-a05-progress.json`（同一次任务两份记录） | 点击 1798645447646 → failed 采样 1798645486470 | ≤38.8s（首个采样 450060 已在 reviewing，生成 <2.4s 完成） | failed「多次审查未通过」 | reviewing→failed；点取消时已终态（`abortedOk=false`） |
| 2 | 同上文件 `tapped-svg-entry-2`/`job-failed` | 点击 1798645520414 → failed 采样 1798645559172 | 脚本记 `elapsedMs=42366`；采样粒度 6s：generating(45522836–534961)→reviewing(541028)→「审查未通过，修订中」(547044–553110)→failed(559172) | failed 同文案 | 至少走完 1 次审查打回 + 修订 |
| 3 | `a04-done-xss-geom.json` `generation` | 点击 1798646731712（entry-tapped 737786）→ failed 采样 1798646748320 | 脚本记 `elapsedMs=30243`；trace：generating(734582)→**修订中(737956，距生成仅 3.4s，疑解析/机器审查即打回**)→reviewing(740757)→修订中(744987)→failed(748320) | failed 同文案 | 3 格修订池在 ~14s 内烧完 |

另有 `a05-abort-cycle.json` 记录的一次 fresh（点击 1798645901855→failed 采样 1798645928556，≈26.7s，取消未命中在途窗口）——即实际失败次数 ≥4，报告口径取 3 次 fresh。UI 文案「多次审查未通过」对应 `review_rejected_exhausted`（`SvgIllustrationCard.tsx:34-41` 映射 `svgStatusFailedReviewRejected`）。
**单轮精确耗时不可复原**：真机脚本只留 6s 粒度 UI 采样，无阶段时间戳落盘。
**draftIssues/peekDebug：真机零留存**——`work/device-validation/` 全目录 Grep `peekDebug|draftIssues` 无命中；失败草稿与审查意见随内存 job 丢弃（1d）。截图留存：`a05-aborted.png`（failed 态）、`a04-settings-review-off.png`、`a04-filter-only-done.png`、`a05-aborted-retest.png` 等（目录实列确认存在）。
A-04b 证据：`a04-filter-only-fresh.json` `generation.elapsedMs=24297`、trace generating(1798648041044)→done(054550)，`dataViewBox="0 0 720 560"`、`xssPass=true`、`badTags=[]`、`svgRect 313.3×243.6`；设置关闭过程在 `a04-filter-only.json`/`part2`（首次脚本断言误报 fail，实际 loopRaw 已 `svgReviewLoopEnabled:false`，其余参数保持默认 3/4/900/60/180/60/600/120/30/240）。

### 3.2 沙箱 R2（`work/r2-evidence/real-samples/summary.json` + `work/r2-real-model.mjs`）

- `total:3, done:1, firstPassCount:1, firstPassRate:0.33`（**1/3 坐实**），model=deepseek-flash。
- 失败类别原文见 §1c：样本 1 = 机器解析「非完整闭合 SVG 或超过 256KB。」×3 轮；样本 3 = AI 审查 8 条几何/图文对应意见。两例 `genAttempts=3, reviewAttempts=1`，耗时 19.1s / 12.6s。
- 沙箱脚本**确实调了** `window.__svgJobs.peekDebug('r-a')` 取 `draftIssues`（`r2-real-model.mjs:96-97,177`），失败时把草稿写 `${id}-draft.svg`（`:189`）；但当前 `work/r2-evidence/real-samples/` 目录只留存 `2-math.svg` 与 `summary.json`，**1-meteo-draft.svg / 3-phys-draft.svg 已不在盘上**（summary note 说"留存于 *-draft.svg"与现状不符，草稿实物已缺失，意见文本仍在 summary.json 内）。
- `netFailures: net::ERR_ABORTED` 为阶段超时/任务结束 abort 请求的正常痕迹，非网络故障（pageErrors 均空）。
- 无头假端口回归 `work/r2-evidence/probe-report.json`：坏稿<script>从未进 DOM、审查超时只重审（gen 计数不变）、草稿不上屏等全部 ok——状态机契约本身在沙箱已闭环。

---

## 4. 唯一推荐治理方案（给 Owner：直接按此立项，无需再选参数）

**总原则：XSS 两层防线（securitySvgGuard + DOMPurify 白名单）一行不动；只修"信息不对称、机器误杀、池被白耗、失败不可归因"四件事。**

### 4.1 上下文对称 + 截断策略（修 svgPrompt.ts / AssistantMessage.tsx / SvgIllustrationCard.tsx）

- **统一上下文上限 1000 字**：`CONTEXT_EXCERPT_MAX` 200→**1000**，question 与 answer 各 1000；审查侧 `clip(contextText,1_000)` 改为**与生成侧同一份结构化摘录**（question≤1000 + answer≤1000，两边逐字节同源），彻底消除"审查者比生成者多知道 800 字"。UI 两处 `slice(0,500)` 同步改 `slice(0,1000)`。理由：1000 字已覆盖绝大多数回复的核心结论；再大增加 token 成本且稀释绘图指令。
- **修订轮提示词改为"意见优先"**：user 段顺序改为 上下文 → issues/fixHints → 修订指令 → rejectedDraft（草稿放最后），`PROMPT_MAX_CHARS` 14000→**26000**，保证 20k 草稿 + 2k 意见 + 1k 上下文完整装下，**任何截断只允许切草稿尾部，绝不允许切掉意见与指令**。
- **超大草稿前置拦截**：生成输出 >**20000 字**即在机器审查阶段新增一条明确 issue（"SVG 超过 20000 字上限，请精简元素/合并文本"）并打回，不再让 20k–256k 的稿子进"半张图送审"死路；`SVG_MAX_CHARS=256000` 保留为硬底线。教学图解正常 3–10k 字，20k 上限极宽裕。
- **生成输出容错一处**：`parseSvgIllustration` 前增加与审查侧相同的**最外层 ``` 围栏透明剥离**（仅剥最外层围栏，不做其他修补；剥后仍须 `<svg` 开头 `</svg>` 结尾）。消灭沙箱样本 1 那类"带围栏被三连杀"。

### 4.2 字号口径（修 svgPrompt.ts 契约 + svgLayoutProbeBrowser.ts）

- **探测兜底改为确定性 16px，去掉 getComputedStyle 继承**：attr 缺失→按 **16** 计（不再继承 body 14px），并把 issue 文案改成可执行指令："第 N 个 `<text>`（内容『…』）未写 font-size；请为所有 text 显式标注 font-size≥24"。理由：继承全局字号让判定随主题漂移，且模型无从知道"没写=14px"。
- **契约数值改自洽**：viewBox 宽统一推荐 **720**（允许 600–760），`<text>` 显式 `font-size ≥ 24px`（24×330/760≈10.4，右端也过线；720 下≈11px）。阈值 10px 维持不变。
- **机器前置检查显式 font-size**：机器硬审查新增"存在 `<text>` 无 font-size 属性"一条（纯函数可测），意见直接列出缺标注的文本内容，让修订一轮改对，而不是靠 6.9px 数字让模型猜。
- 探测常数 330 保留（与 313.3 实测差 5%，在 24px 契约余量内），不改渲染 CSS。

### 4.3 失败分类计池 + 修订注入精确错误 + 超时

- **池分账**：修订池（默认 3）只给 **AI 审查打回**；解析失败/机器审查失败/布局探测失败改扣**独立的"机器修正池"（默认 3）**，两类互不挤占；任一池耗尽分别报 `review_rejected_exhausted` / 新增 `machine_rejected_exhausted`（UI 文案「多次未通过格式/布局检查」）。实现上 `rejectFlow` 加 `kind:'machine'|'ai'` 参数即可，状态机骨架不动。
- **修订提示注入精确错误**：解析失败时附"输出以『{前 40 字}』开头、以『{后 40 字}』结尾"帮助模型定位围栏/前后缀；布局失败逐条已有文案（保留），fixHints 由泛话改为逐 issue 对应动作；AI 打回维持 issues+fixHints 原样注入。
- **超时不改默认值**：真机失败 30–42s，距 180s/120s/900s 极远，超时不是本债根因；仅把全局墙钟余量检查保持现状。

### 4.4 失败诊断落盘（修 svgJobStore.ts persistFailed + types.ts）

- `SvgIllustration` 失败态新增可选 `failInfo`：`{ reason, stage:'parse'|'markup'|'probe'|'ai', genAttempt, reviewPoolLeft, machinePoolLeft, issues(≤8 条、每条≤300 字), fixHints(≤2000 字), score?, at }`；**总上限 4KB**（超限先丢 fixHints 再截 issues）。**草稿 SVG 仍绝不落库**（维持既有隐私/库容口径）；issues 是模型生成的图形描述，不含 Key/账号，与既有 reviewMeta 同隐私级别。存 IndexedDB 既有消息字段，随 ZIP 导出自然带走（脱敏口径不变）。
- `peekDebug` 保留为测试接缝；落盘后真机验收可直接从只读 DB 副本取 failInfo，不再依赖内存。

### 4.5 验收：纯函数单测清单（沙箱可闭环）与真机标准（必须真机）

**沙箱闭环（node:test，加入既有 `web/test/svgLoopPure.test.ts` 等 6 个 SVG 测试文件旁）**：
1. 上下文对称：answer 1500 字 → 生成 prompt 与审查 prompt 中 answer 摘录**逐字节相等**且各 1000 字。
2. 围栏剥离：```svg\n<svg…</svg>\n``` → parse 成功；`前缀文字<svg…` → 仍 null；剥后非闭合 → null。
3. 超大稿：20001 字合法闭合 SVG → 机器审查 fail，issue 含"20000"；20000 字 → pass（其余项合规时）。
4. 修订完整性：20k 草稿 + 2k fixHints → user 段含完整 fixHints 与修订指令（断言尾部指令存在），总长 ≤26000。
5. 池分账（假 generator/reviewer/probe + 假时钟）：解析失败×3 → `machine_rejected_exhausted` 且 AI reviewer 调用数 0；AI 打回×3 → `review_rejected_exhausted`；机器失败 2 + AI 打回 2 → 第 2 次 AI 打回才耗尽（互不挤占）。
6. failInfo 落盘：假 persistFailed 收到 reason/stage/issues；issues 9 条→截 8；总长 >4KB→按序裁剪；done 路径无 failInfo；hadPriorDone=true 不覆盖旧图（回归）。
7. 字号纯函数（把 attr→16 兜底与 24px 契约校验抽成纯函数）：无 attr → 16；viewBox 760 + font 24 → 10.4 过；font 22 + viewBox 760 → 9.6 不过；缺 font-size 的 text → 机器审查 issue 列出该文本。
8. XSS 回归全量重跑：既有 `learningSvgReviewPipeline.test.ts` 等 XSS 向量（script/on*/外链/实体编码/伪协议）**100% 仍拦截**，净化配置零改动断言（SVG_PURIFY_CONFIG 快照）。
9. 修订状态展示：genAttempt>1 → UI 文案 key `svgStatusRevising`（顺手把死值 `'revising'` 从类型中移除或真正赋值，二选一，推荐移除）。

**真机验收（重出 probe 包后，不可沙箱替代）**：
- 固定 5 个提示样本（含长回复 ≥3000 字 1 个、几何类 1 个、流程类 2 个、概念对比 1 个），默认开循环：**首轮放行 ≥3/5，3 轮内总放行 ≥4/5**；每次失败必须能从落盘 failInfo 读出 stage+issues（可归因率 5/5）。
- XSS 真机断言重复 A-04b 口径：badTags/badAttrs/href 外链全 0（100% 拦截）。
- 循环失败后底部「生成教学图解（SVG）」入口恢复可用、在途取消→aborted→重生成链路不回归（复用 A-05 脚本口径）。
- 华为 WebView `getBBox`/离屏探测行为与无头 Chromium 一致性抽查（R2 note 已标注待真机复核）。

**边界**：单测/无头/构建可沙箱闭环；放行率、failInfo 真机落盘读取、入口恢复、WebView 探测一致性必须真机；本方案不改壳、不加权限、不引后端。

---

## 给方案汇总的 10 条以内要点

1. 根因坐实为四件事叠加：生成 200 字 vs 审查 1000 字上下文不对称；无 font-size 时继承 body 14px 被判等效 6.9px（viewBox≈670）；解析/机器/布局/AI 四类失败共用 3 格修订池被白耗；失败意见与草稿不落盘无法归因。
2. 生成输出零围栏剥离（审查侧却有），沙箱样本 1 三轮全死于「非完整闭合 SVG 或超过 256KB。」固定文案，属机器误杀而非 AI 挑刺；样本 3 才是 AI 几何级挑错（8 条坐标意见）。
3. 修订轮 14k 提示词硬截可把 issues/fixHints 整段切掉（20k 草稿在前），等于盲重画；20k–256k 字稿送审只给半张图。
4. `status='revising'` 是死状态值，UI「修订中」实为 generating+genAttempt>1 映射；超时配置与真机失败无关（30–42s ≪ 180s/900s）。
5. 唯一方案：上下文双侧统一 1000 字结构化同源；提示词上限 26k 且意见永不被截；>20k 字稿机器前置打回；生成侧仅加最外层围栏剥离。
6. 字号：探测兜底改确定性 16px（去 body 继承），契约改 viewBox 720 + 显式 font-size≥24px，机器新增"缺 font-size"检查并列出文本；10px 等效阈值不变。
7. 池分账：AI 打回扣修订池 3，解析/机器/布局扣新增机器修正池 3，新增 `machine_rejected_exhausted` 原因码；修订注入精确错误（含输出首尾 40 字定位）。
8. 失败落盘 failInfo（reason/stage/issues≤8×300 字/fixHints≤2000 字，总 ≤4KB），草稿 SVG 仍绝不落库；隐私与既有 reviewMeta 同级。
9. XSS 两层防线（securitySvgGuard + DOMPurify 白名单）零改动，A-04b 已证其与放行率正交；全部既有 XSS 单测必须 100% 通过。
10. 验收：9 组纯函数/假端口单测沙箱闭环；真机固定 5 样本默认开循环首轮 ≥3/5、3 轮 ≥4/5、失败可归因 5/5、XSS 全拦、失败后入口恢复；真机 3 次失败的 draftIssues 当时未留存（已不可调阅），治理后靠 failInfo 补上观测缺口。