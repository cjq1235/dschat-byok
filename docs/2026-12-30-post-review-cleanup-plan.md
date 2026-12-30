# 评审遗留收口 + 未做项分层决策执行方案（v3，2026-12-30）

> **状态**：本文件为待 owner 审阅的方案文档 **v3**（前序 v2 为 435 行 PASS 版）。**本轮纯文档产出，不修改任何产品代码、不 git add/commit/push、不开 PR、不出新 APK**。代码 cleanup 分支待本方案审阅通过后另立，叠 R5 PR #9 head（`78dd339`）施工；本文只给结构完整、理由充分、可核验的收口计划，不落地实现。
>
> **v3 新增范围**（相对 v2 的增量）：
> 1. **K1（并入 C1，取代 v2 C1「仅 `done` 可用」的过时结论）**：SVG 入口可用性与消息状态机对齐——`done` 或 `stopped` 且有可用回复内容时允许手动触发，在途 job 三态继续禁用；纳入状态机赋值点清单、写死的纯函数落点、单测矩阵与端到端正/反向探针。
> 2. **K2（符号锚点定位 + Step 0 自检脚本）**：全部落点从裸行号改为「文件路径 + 导出符号名 + 基线参考行号」；新增可入库 Node 脚本 `work/verify-cleanup-anchors.mjs`，分 `pre` / `post` 两组锚点，开工前与提交前各跑一次。
> 3. **K3（门禁基线动态化 + AGENTS.md 陈旧数字修正）**：单测门禁按基线实测 `pass` 数动态对账，不写死通过数；`AGENTS.md` 散文里的陈旧「260 项」数字纳入本轮 cleanup 修正；提交卫生门禁强化（显式清单入库、两个永不入库路径）。
> 4. **全方案「能否闭环」三档标注**：§2 总览表新增专列，每个条目正文逐一体例标注，§1.4 给三档术语表、编号清单与数量统计（合计 = §2 数据行数）。
> 5. **TD-030 / TD-031 给出可拍板建议默认值、代码落点与回归用例**；仍明确「owner 拍板前不动代码，本轮 cleanup 不含这两项代码改动」。
>
> **对象工作树**：主 checkout `/home/user/Doubao/chats/729305557991426/chat-app`（docs 分支 `docs/solidify-cards-export-plan`，`b13f483`）；叠放工作树 `wt-r1`（`feat/r1-card-images` `95d821d`）、`wt-r3`（`feat/r3-apkg-new` `50c296a`）、`wt-r2`（`feat/r2-svg-loop` `1d9f079`）、`wt-r4`（`feat/r4-interactive-cards` `940c01c`）、`wt-r5`（`feat/r5-enhancements` `78dd339`，#9 head）。
>
> **选型边界**：已定稿决策包（C1–C7 / K2 / K3 / D1–D3 / U1–U8 / TD-030/031 / 维持不做清单）中的选型不改写；本方案职责是把选型落成文件级清单、纯函数单测与门禁口径，依据全部回读磁盘核对。

---

## 1. 背景与依据

### 1.1 本轮定位

> **PR 链消歧**：上游 PR 链中 **#4 为文档 PR**，不计入 R1/R3/R2/R4/R5 五个代码增量；**#5–#9** 才对应五个代码增量，顺序为 **#5 R1、#6 R3、#7 R2、#8 R4、#9 R5**（见 §7.1）。

R1–R5 五个增量（图片成卡 / apkg 导出 / SVG 教学图解后台闭环 / 对话成卡 MVP / 增强收口）已各自通过独立审核 Agent 复审，残留问题按性质分三类收口：

- **本轮清理批次（C1–C7、K2、K3）**：低风险、可在沙箱闭环的前端纯函数 / 展示层 / 探针卫生 / 文档台账修正 / 锚点自检与门禁基线，未来以一个代码 cleanup PR 叠 #9 head 合入；本轮只出方案，不实现。
- **延后登记项（D1–D3）**：不改代码，登记边界、触发条件与预研要点，证据到位再立项。
- **未做项分层（U1–U8）**：逐条给「做 / 延后 / 不做」结论、可证伪触发证据与预研要点；旧债 TD-030 / TD-031 单列口径，本轮只登记不改代码。

> **真机实测背景（Owner 已确认）**：正常回复完成后点 SVG 入口**当前可以成卡，功能可用**。K1 改造绝不能禁坏这条正常路径；本方案所有禁用规则只作用于「无在途 job 之外、状态或内容不满足」的分支。

### 1.2 依据材料（已在磁盘回读核对）

| 类别 | 路径（工作树前缀 `/home/user/Doubao/chats/729305557991426/`） | 核对结论与引用要点 |
|---|---|---|
| 审核报告 R1 | `wt-r1/docs/review/r1-independent-review.md` | VERDICT PASS，零 must-fix；N1（换卡未重置 entries 旧图瞬态）、N2（缺 fake-indexeddb preserve 路径单测，与 TD-001 口径一致）、N3（占位框无文字标签、缺成对 zh/en 键）、N4（`Boolean(blob)` 把 0 字节空 Blob 误判为存在） |
| 审核报告 R2 | `wt-r2/docs/review/r2-independent-review.md` | N1–N8 经第 2/3 轮复审关闭（见 10.7 状态表）；残留 **N9**：`provider_error` 表外非超时码，行为已确认不扣池 / 不重发 / 不打回 generator，需补登规格 / 说明；残留 **N10**：SVG 入口按钮 `disabled` 仅随 `busy`（streaming），stopped/error/pending 未单独置灰，待按消息状态与内容补条件（v3 由 K1 收口） |
| 审核报告 R4 | `wt-r4/docs/review/r4-independent-review.md` | PASS；N1（第 1 轮真实模型 `summary.json` 被第 2 轮覆盖，候选 JSON 未按轮落盘）、N2（判别指纹取 `front` 而非 spec 字面的 `point`，功能稳定但措辞偏差）、N3（追问失败全局错误框盖住候选列表，R5 已由内联 `followUpError` 收口）、N4（宽窄视口截图来自两次独立 fresh-context 分析，模型波动非缺陷）、N5（追问子项默认继承勾选，R5 已由 `cascadeUncheck` 级联收口） |
| 审核报告 R5 | `wt-r5/docs/review/r5-independent-review.md` | M1（due 公式）经 R2.2 闭环；N1/N2/N3/N6/N7 经 R2.3–R2.6 收口；残留 **N4**：拆分后两条子项 front 完全相同会指纹碰撞（与 R4 幂等语义一致，非回归）；残留 **N5**：字段字面 `<` / `&` 未做 HTML 实体转义（R3 既有口径），SVG 已由守卫兜底；R2.8 另记一处文档 APK 哈希笔误（见 C7a 实测差异） |
| 架构约束 | `chat-app/AGENTS.md` | §4 硬约束：方案先审核；可测才进主路径（纯函数 / 端口夹具）；分层单向依赖；凭据不下发；证据分层不伪造；不引后端 |
| 决策记录 | `chat-app/docs/decisions.md` | ADR-002（纯静态前端 + WebView 薄壳，无自建后端）、ADR-004（规则纯函数化、端口注入、不可测原生栈不进主路径）、ADR-005（路线 A 复用 React/TS/rspack 基线；Provider 抽象端口；禁止自动切通道 / 自动重试）、ADR-011（交付门禁分层：类型 / 检查 / 单测 / 构建沙箱全绿，真机结论单列）、ADR-012（AI 只整理已提供证据、不补无依据事实；失败零写入、不跨通道 / 不自动重试；CSV 契约不变，apkg 为并存格式） |
| 技术债 | `chat-app/docs/tech-debt.md` | TD-001（组件层不引 jsdom，纯函数 / 端口夹具单测）；TD-004a（后台冻结 / 后台 SSE 续流待真机）；TD-013（本机无 `/dev/kvm`、无 emulator/avdmanager/docker）；TD-030（`activeCards` 未排除 `candidate`，组状态机语义待定）；TD-031（独立卡 `gInterval=null` 时新卡 easy 得间隔 0，最小间隔语义待定） |
| 执行计划 | `chat-app/docs/2026-12-29-cards-export-svg-execution-plan.md` | §3.1（壳 `saveBinaryFile` 桥存档方案）、§3.2（due clamp 0）、§3.4（SVG 加固清单）、§9 真机验收清单（整体延后、不设增量门禁）、§10 不做清单；§2.6（sql-asm.js 纯 JS 后备，未预批） |
| 规格 | `chat-app/docs/2026-12-29-cards-export-svg-spec.md` | §5 非目标：legacy2/latest 不做、PNG 兜底管线不做、半自动/自动语义不动、组件 jsdom 不做、vision 看图 R6 批准前不动；§3.1（genanki / genanki-js / JSZip 均不引入，仅 sql.js 锁版本懒加载） |

### 1.3 磁盘实测差异（与任务书 / 报告口径不一致处，如实标注，不掩盖）

1. **`MessageList.tsx` busy 行号**：任务书记 `:199/:208 busy`。实测 `wt-r5/web/src/components/messages/MessageList.tsx`：
   - `:199` 为 `<UserMessage … busy={streaming}>`；
   - `:208` 为 `<AssistantMessage … streaming={streaming && index === lastIndex}>`；
   - `:209` 才是 `<AssistantMessage … busy={streaming}>`。
   即 `busy` 落在 `:209`，`:208` 是 `streaming` prop。C1/K1 落地按 `:209` 定位（符号锚点见 K2）。
2. **消息状态枚举无 `aborted`**：任务书 C1 写「streaming/pending/error/stopped/aborted 全部禁用」。实测 `web/src/services/chat/types.ts:83`（`ReplyStatus` 类型声明）：`ReplyStatus = 'pending' | 'streaming' | 'done' | 'stopped' | 'error'`，消息级**没有** `aborted`；`aborted` 是 SVG job 终态 reason（失败 reason 联合类型 `SvgFailReason` 在 `web/src/services/chat/svgJobTypes.ts:20-26`，注释行 `:17` `aborted`、`:18` `provider_error`；`SvgIllustrationCard.tsx:49-50`），不进消息 `status` 判断。C1/K1 禁用条件按消息五值写，`aborted` 仅指 SVG job 取消态。
3. **R5 文档 APK 哈希笔误现状**：R5 审核 R2.8 称 `wt-r5/docs/review/r5-implementation-notes.md:134` 记录的 sha256 中段有误（`…4b8594d520abbcb7caf6d0af4bcc`）。**现状哈希记录位置订正**：2,637,708 B / `77c66d531aa851bacd7d62e45dcea2156782804560c19263d3b3993d606789be`（审核者清空产物后净重建包）记录在 **`wt-r5/docs/handoff.md:48`**（R5 工作树副本），**不在**主台账 `chat-app/docs/handoff.md`——主台账 `:48` 为「Android 静态 / assemble / lint」表行，不含 APK size / sha256，全文 grep 不到 `77c66` / `2,637,708`。**R5 对账基准包为 `wt-r5/deliver/chat-app-debug.apk`**（实测 2,637,708 B / `77c66…`）；主 checkout `chat-app/deliver/chat-app-debug.apk` 是 12-25 旧包（2,445,312 B / `5f314b0e3fc2fd0e31e4e9e28d187fdb428cb9df7dfa090628215feaa4afd5db`），**不参与 R5 对账，避免误比**。实测当前磁盘：notes `:134`、`wt-r5/docs/handoff.md:48`、`wt-r5/deliver/chat-app-debug.apk` 三者一致为 **2,637,708 B / `77c66…`**；`d87fe19d…`（2,921,140 B，执行者落盘包）与 `4b8594…` 串在当前 notes / 两份 handoff 中均不出现。即笔误在当前工作树已不复现（或已被后续修正）；C7a 落地以 wt-r5 工作树 handoff 与 deliver 实测对账为准，若三者一致则不改数字，仅补记两份 APK 历史（2,921,140 B / `d87fe…` 执行者包 vs 2,637,708 B / `77c66…` 净重建包）及对齐填充差额说明（R5 报告 R2.7）；按 §7.2 政策，该 R5 哈希在 cleanup 落地时**补登主台账** `chat-app/docs/handoff.md`，而非以主台账当前某行为对账源。
4. **`work/apkg-probe/*.apkg` fixture 跟踪现状**：cleanup 施工基线 `.gitignore`（现状规则实测见 `wt-r5/.gitignore`，主 checkout `chat-app/.gitignore` 与叠放工作树副本不同，勿误查）当前含 `work/apkg-probe/*.apkg` 规则，但 `probe.apkg`、`sample-cloze.apkg` 两个 fixture **已被 git 跟踪**（gitignore 不取消已跟踪文件）。C7c 泛化 `*.apkg` / `*.apk` / `*.zip` 忽略时必须显式 `!work/apkg-probe/*.apkg` 否定规则，保留二者可继续入库；**否定行必须排在泛化规则之后**——gitignore 后出现的规则覆盖前面的规则，否定行若放在泛化规则之前，会被后面的泛化忽略重新吞掉（详见 C7c）。
5. **`AGENTS.md` 陈旧单测数字（v3 已排入本轮 cleanup，K3）**：`AGENTS.md:7`（`chat-app/AGENTS.md` 与 `wt-r5/AGENTS.md` 副本一致）散文写「Web 单测当前 260 项」；wt-r5 基线实跑为 390 项（**此 390 为历史背景实测值，不是门禁通过标准**，门禁口径见 K3 / §8.1 的动态基线公式）。v2 曾将该项列为「留 owner 决定、不擅自排入本轮」；v3 起 Owner 已批准把该陈旧数字修正纳入本轮 cleanup（K3 / C7 范围），§2 总览表、§7.2、§8.5 口径保持一致。

### 1.4 闭环三档术语表与统计口径

**计数口径**：以 §2 决策总览表的数据行为唯一计数单位（C7 按 C7a/C7b/C7c/C7d 四行，正文 C7a–d 子节与表格逐行对应）；K1 并入 C1，不单列行。

**档位定义（全方案统一用词）**：

1. **可沙箱全闭环**：无需手机 / 外部系统，在本 Linux VM 内用 Node 单测 + Playwright 假流 / 真 DOM 探针 + 官方 Anki `import_anki_package`（涉 apkg 时）+ `type / lint / test / build` 门禁即可闭环验收。本轮 C1–C7、K2、K3、D3 均属此档；**K1 额外注明：功能闭环可沙箱（假流夹具 + 受控 SVG 模型回复），真实模型出图审美 / 质量需人过目，不作为功能闭环阻断项**。
2. **部分闭环（需 owner 拍语义或人审质量）**：沙箱能跑测试，但前置语义 / 契约 / 审美需人拍板或真模型效果复核。TD-030、TD-031 归此档（附 owner 一键批准建议默认值，拍板前不动代码）；D2 标「提示词改动可沙箱，效果需真模型 / 人眼复核」；D1 归此档（理由见 §4 D1）。
3. **不可沙箱闭环（需真机 / 外部条件 / 新立项批准）**：U1、U2、U3、U4、U5、U6、U7、U8、R1-N2 均归此档。U6 注明「功能实现后 UI / 单测可沙箱闭环，但立项未批准，且外链跳转 / 真机体验需真机」。每条写清「缺哪一环证据、由谁在什么条件下闭环」。

**三档编号清单与数量（合计 = §2 数据行总数 26）**：

| 档位 | 编号清单 | 数量 |
|---|---|---|
| 可沙箱全闭环 | C1（K1 修订）、C2、C3、C4、C5、C6、C7a、C7b、C7c、C7d、K2、K3、D3 | 13 |
| 部分闭环（需 owner 拍语义或人审质量） | D1、D2、TD-030、TD-031 | 4 |
| 不可沙箱闭环（需真机 / 外部条件 / 新立项批准） | U1、U2、U3、U4、U5、U6、U7、U8、R1-N2 | 9 |
| **合计** | — | **26** |

> 未在任务书中显式指定的 D1、D3、R1-N2 归属理由：
> - **D1 → 部分闭环**：本轮边界登记与改法备忘可在沙箱文档闭环；但指纹入参属服务层契约变更，改不改、何时改需 owner 依据真实碰撞证据拍板，当前不进代码。
> - **D3 → 可沙箱全闭环**：仅探针注释与文档口径说明，无代码动作，注释 / 文档可在沙箱逐条核对。
> - **R1-N2 → 不可沙箱闭环**：补 fake-indexeddb 单测需新增测试依赖、待真实回归触发立项；本轮按 TD-001 测试口径接受边界，沙箱仅以内存 / 端口夹具覆盖，不承诺该项补测闭环。

---

## 2. 决策总览表

> 表格内代码状态枚举以「或」连接，不使用未转义的 `|`。「能否闭环」列取值见 §1.4 三档定义。

| 编号 | 类别 | 结论（一句话） | 能否闭环 | 理由追溯 | 主要影响文件（符号锚点见 §3 / 附录 A） | 风险 / 触发条件 |
|---|---|---|---|---|---|---|
| C1 | 本轮清理（K1 修订） | SVG 入口：在途 job（`generating/reviewing/revising` 三态）禁用；`pending/streaming/error` 禁用；`done` 或 `stopped` 且有可用回复文本时放行；纯图 / 纯旧 SVG 消息不放行 | 可沙箱全闭环（功能沙箱闭环，出图审美需人审） | R2 N10；Owner 真机实测正常路径可用；ADR-012 决策 1；ADR-004 纯函数可测；`resolveStatus` 口径；对齐 `eligibleForCard` manual 分支 | `MessageList.tsx`、`AssistantMessage.tsx`、`SvgIllustrationCard.tsx`、新增 `web/src/services/chat/svgEntryRule.ts`、`web/test/svgEntryRule.test.ts` | 低；误禁正常 done 路径或误放半成品；触发条件：状态 / 在途 / 内容判定口径与 store 快照或 `resolveStatus` 不一致 |
| C2 | 本轮清理 | 缺图占位框补「图片不可用 / Image unavailable」标签，zh/en 成对补键，尺寸维持 120×80 | 可沙箱全闭环 | R1 N3；TD-001 展示层不引 jsdom | `CardsPanel.tsx`、`CardsPanel.module.css`、`zh.ts`、`en.ts` | 低；纯展示层，不动存储与图片链路 |
| C3 | 本轮清理 | 图片加载结果判 `blob && blob.size > 0`，空 blob 走 `url=null` 占位、不建 objectURL；补空 blob 不产 URL / 不泄漏单测 | 可沙箱全闭环 | R1 N4；ADR-004 端口可测 | `CardsPanel.tsx`、`serviceRoot.ts`（`loadImageRef` 存在性校验同源口径）、`web/test/learningCardImages.test.ts` | 低；0 字节损坏附件被误当有效图 |
| C4 | 本轮清理 | `useCardImages` effect 开头先 `setEntries([])` 再异步加载；cleanup 只 revoke 本周期 URL | 可沙箱全闭环 | R1 N1 | `CardsPanel.tsx`、`web/test/learningCardImages.test.ts` | 低；快速换卡旧图瞬态 |
| C5 | 本轮清理（分级转义） | front 经 `stripHtml` 后由新纯函数 `escapeAnkiField` 转义 `<`/`>`/`&` 入 flds；sfld 仍纯文本不转义；**backText 本轮不改**，维持既有 HTML 口径并登记 TD 边界 | 可沙箱全闭环 | R5 N5；ADR-004 纯函数；ADR-012 决策 4 CSV 契约不变；SVG 守卫兜底既有口径 | `apkgMapping.ts`、`web/test/learningApkgMapping.test.ts` | 中；backText 含合法 `<img>` 媒体块，全量转义会破坏标签；解析器风险 / 收益不匹配 |
| C6 | 本轮清理 | R4 真实模型脚本每轮写 `summary-round{n}.json` + 该轮候选 JSON 快照，互不覆盖 | 可沙箱全闭环 | R4 N1；AGENTS.md §4「证据分层不伪造」 | `wt-r5/work/r4-real-model.mjs`（探针脚本，不入产品代码；cwd 为 wt-r5 仓库根） | 低；纯脚本卫生 |
| C7a | 本轮清理 | 更正 `r5-implementation-notes.md` APK 哈希笔误；对账源为 `wt-r5/docs/handoff.md` 与 `wt-r5/deliver/chat-app-debug.apk`，主台账 `chat-app/docs/handoff.md` 当前未录该 R5 哈希，cleanup 落地时补登 | 可沙箱全闭环 | R5 R2.8；R5 R2.7 双 APK 对账 | 现状对账：`wt-r5/docs/review/r5-implementation-notes.md`、`wt-r5/docs/handoff.md`；cleanup 补登：主台账 `chat-app/docs/handoff.md`（消歧见 §7.2） | 低；注意 1.3 实测差异 3：三者已一致则不改数字；勿误比主 checkout `chat-app/deliver/` 12-25 旧包 |
| C7b | 本轮清理 | 规格 / handoff 补登 `provider_error` 表外码口径：不扣审查池 / 不扣超时池 / 不自动重发 / 不打回 generator | 可沙箱全闭环 | R2 N9；`svgJobTypes.ts:18` 既有注释 | `2026-12-29-cards-export-svg-spec.md`、主台账 `chat-app/docs/handoff.md`（消歧见 §7.2）、`svgPipeline.ts` 周边说明（如需） | 低；防后续把表外码误归类为超时 |
| C7c | 本轮清理 | `.gitignore` 泛化 `work/r*-evidence/*.zip`、`*.apk`、`*.apkg`、`*-draft.svg`；显式保留 `work/apkg-probe/*.apkg` 两个 fixture 入库；否定行须排在泛化规则之后 | 可沙箱全闭环 | R2 N4 / 10.8 排除清单；R5 R2.9.3；1.3 实测差异 4 | cleanup 基线 `.gitignore`（现状实测 `wt-r5/.gitignore`，见 §3 C7c） | 低；新 fixture 误入库 / 既有 fixture 被误忽略 |
| C7d | 本轮清理 | `tech-debt.md` 登记两条边界：backText 转义边界（随 C5）、front 指纹重复边界（随 D1） | 可沙箱全闭环 | R5 N5 / N4；R4 N2 | `chat-app/docs/tech-debt.md` | 低；只登记不改契约 |
| K2 | 本轮清理（锚点体系） | 全部落点改为「文件路径 + 导出符号名 + 基线参考行号」；新增 Step 0 自检脚本 `work/verify-cleanup-anchors.mjs`，`--phase=pre/post` 双阶段锚点核对，缺失即 exit 1 | 可沙箱全闭环 | ADR-004 可追溯；AGENTS.md §4 证据分层 | `work/verify-cleanup-anchors.mjs`（新增入库）；§3 / 附录 A 锚点对照表 | 低；锚点改名 / 文件搬迁导致后续施工误定位 |
| K3 | 本轮清理（门禁基线） | 单测门禁按基线实测动态对账（`fail=0` 且 `pass=baselinePass+addedTestCount`），不写死通过数；`AGENTS.md` 陈旧「260 项」散文改为实测口径；提交卫生门禁强化 | 可沙箱全闭环 | ADR-011 门禁分层；AGENTS.md §4 证据不伪造 | `AGENTS.md:7`（cleanup 分支 wt-r5 副本；主 checkout 副本按 §7.2 另路同步）；证据文件 `work/cleanup-evidence/cleanup-test-baseline.json` | 中；基线未实跑就比对；回填陈旧数字；未跟踪二进制 / 草稿入库 |
| D1 | 延后登记 | 判别指纹维持 front，不改服务层契约；触发=真实使用出现同批完全相同 front 重复卡或合并纠纷 | 部分闭环（需 owner 拍语义或人审质量） | R4 N2；R5 N4 | 服务层指纹（`cardIdempotency.ts`、`cardService.ts`）、`ConfirmedDraft` | 中；改法备忘：point 透传进 `ConfirmedDraft` 再入哈希 |
| D2 | 延后登记 | 先在 svgPrompt 追加「背景透明、不绘白色 / 矩形背景块」约束，随真模型回归观察；二轮仍普遍白底再评估渲染层包裹 / 布局探测 | 部分闭环（提示词改动可沙箱，效果需真模型 / 人眼复核） | R2 审核观察项 `real-2-math-dark-390.png`（依据 `wt-r2/docs/review/r2-independent-review.md:390` 与 `:533`；图片 `wt-r5/work/r2-evidence/shots/real-2-math-dark-390.png`，模型输出固定底色，非 R2 代码缺陷；**非 R5 观察项**） | `svgPrompt.ts`、后续 `SafeSvg.tsx`（备选） | 中；渲染层改动需探针两视口回归 |
| D3 | 延后登记 | 宽 / 窄视口截图来自两次独立 fresh-context 分析，探针注释注明即可，无代码动作 | 可沙箱全闭环 | R4 N4 | 探针脚本注释 | 无；证据口径说明 |
| U1 | 延后 | 壳 `saveBinaryFile` 二进制桥延后；真机 blob 落 Downloads 失败证据出现后立项 | 不可沙箱闭环（需真机 / 外部条件 / 新立项批准） | 执行计划 §3.1；§9 真机清单；TD-004/004a | `MainActivity.java`（备选）；web 侧 Blob→base64 备忘 | 中；零新增存储权限；文件名正则限扩展名、MIME 白名单 apkg/zip |
| U2 | 延后 | sql-asm.js 纯 JS 后备延后；真机 wasm 加载失败证据触发 | 不可沙箱闭环（需真机 / 外部条件 / 新立项批准） | 执行计划 §2.6、§9；TD-013 | sql.js 懒加载适配层（备选） | 中；降级按钮禁用 + 提示现成 |
| U3 | 非开发任务 | 附真机回归勾选表（file:// wasm、apkg 落盘、AnkiDroid 四队列 / revlog / media、SVG 实机渲染缩放、后台冻结续流、小屏键盘焦点） | 不可沙箱闭环（需真机 / 外部条件 / 新立项批准） | 执行计划 §9；TD-004/004a | 真机清单文档（handoff / device-test-plan） | 非代码；沙箱不顶替真机 |
| U4 | 本轮不做 | R6 vision 识图不实现；预研备忘待立项，排期在 U6 之后 | 不可沙箱闭环（需真机 / 外部条件 / 新立项批准） | spec §5；执行计划 §9 | （备忘）Provider vision 边界、原图存 IDB 随卡、JSXGraph 分步几何优先 / 原图兜底、Mermaid 仅流程关系图 | 中；批准前不动代码 |
| U5 | 仅备忘 | DSH / dsh-go 引擎复用仅调研备忘，不进当前 PR | 不可沙箱闭环（需真机 / 外部条件 / 新立项批准） | ADR-005 决策 4（Provider 抽象端口）；ADR-004 分层 | （备忘）Provider 接缝复用、多模型登录 / OAuth 风险、不在 WebView 内做完整 OAuth | 中；OAuth 不进 WebView 硬约束 |
| U6 | 排期在后 | DeepSeek API Key 申请 / 充值引导弹窗为低风险小功能，cleanup 之后首个排期；本轮只登记范围 | 不可沙箱闭环（功能实现后 UI / 单测可沙箱闭环，但立项未批准，外链跳转 / 真机体验需真机） | 自用 BYOK 定位；ADR-002 无后端 | （备忘）纯前端引导：接码 → 申请 → 复制粘贴；不涉真实下单 / 支付 | 低；不接后端、不代填凭据 |
| U7 | 延后 | 后台 OkHttp 原生 SSE 出站随 TD-004a 跟踪；真机后台续流失败证据触发，本轮不立项 | 不可沙箱闭环（需真机 / 外部条件 / 新立项批准） | TD-004a；ADR-003 浏览器直连优先；ADR-004 原生栈不进主路径 | （备选）壳原生出站 / 前台服务 | 中；前台保活 / 续流策略真机实测后再评估 |
| U8 | 不做 | 无头 Android / emulator 不投入（本机无 KVM） | 不可沙箱闭环（需真机 / 外部条件 / 新立项批准） | TD-013；ADR-004 不可测原生栈 | — | 无；真机或外部设备农场 / 具备 KVM 主机再议 |
| R1-N2 | 延后（接受边界，不进本轮 cleanup） | 缺 fake-indexeddb 覆盖的 IDB preserve 路径单测，本轮接受该测试边界、延后补 fake-indexeddb；**不写成已闭环、不塞进本轮 C1–C7 代码 cleanup** | 不可沙箱闭环（需新立项批准；补测依赖新测试依赖与真实回归触发） | R1 N2（`wt-r1/docs/review/r1-independent-review.md:171`）；TD-001 测试方式口径；spec §4 R1 清单只要求内存夹具 / 端口夹具单测 | （延后）`web/test/` IDB preserve 路径单测（如需） | 低；触发条件：后续 preserve 合并逻辑出现真实回归且内存夹具无法覆盖时再立项 |
| TD-030 | 旧债单列（附建议默认值） | 候选卡是否参与整组状态机：建议在 `activeCards` 排除 `candidate`；owner 拍板前不动代码，本计划只登记不改 | 部分闭环（需 owner 拍语义；拍板后编码 + 单测可沙箱闭环） | TD-030；ADR-012 决策 3（软删显式恢复边界） | `groupMachine.ts`（`activeCards`）、`cardService.ts`（`activeCards` 调用点）、`web/test/learningGroupMachine.test.ts` | 中；候选未经确认入库，不应让整组判 failed；需失败回归用例锁定后再修 |
| TD-031 | 旧债单列（附建议默认值） | 新卡 easy 最小间隔：建议新卡 easy 最小间隔定为 `DAY`（1 天）；owner 拍板前不动代码，不宣称闭环 | 部分闭环（需 owner 拍语义；拍板后编码 + 单测可沙箱闭环） | TD-031 | `srs.ts`（`schedule` EASY 分支）、`web/test/learningSrs.test.ts` | 中；当前不写「已通过」；旧行为 0ms 回归断言不再出现 |

---

## 3. 本轮清理项 C1–C7、K2、K3（代码 cleanup PR，方案先行不实现）

> 施工基线：cleanup 分支叠 #9 head `78dd339`；下列文件路径均在 wt-r5 实测存在。每条含「结论 / 备选 / 思路与理由 / 影响文件 / 能否闭环 / 风险与触发条件」五要素。
>
> **落点写法约定（K2）**：正文一律写「文件路径 + 导出函数 / 组件 / 变量 / 符号名 + 基线参考行号」；行号仅作基线定位参考，施工者按符号锚点定位，禁止按死行号机械插入。完整锚点对照见附录 A。

### 施工顺序 Step 0（锚点自检，先于一切代码改动）

1. 开工前在 cleanup 分支基线 commit `78dd339` 跑：`node work/verify-cleanup-anchors.mjs --phase=pre`（脚本契约见 §3 K2），校验「持久 pre + pre-only」两组锚点；任一缺失 / 改名 / 文件不存在 → exit 1 并逐条打印缺失文件与锚点名；全过输出命中计数并 exit 0，结果记入 `work/cleanup-evidence/` 证据文件。
2. 编码与单测完成后、提交前跑：`node work/verify-cleanup-anchors.mjs --phase=post`，复核「持久 pre」组（pre-only 已被替换，post 阶段跳过，映射见附 A.1）+ 新增 `post` 组锚点；全过 exit 0。
3. Step 0 两次运行均须 exit 0；未跑或 exit 非 0 不得进入 §8 门禁。

### C1（K1 修订）SVG 入口可用性与消息状态机对齐

#### C1.1 结论

入口按钮可用条件（纯函数，见 C1.5）：

1. **在途 job 禁用**：`inFlight = !!job && job.status !== 'done' && job.status !== 'failed'`，即 `generating` / `reviewing` / `revising` 三态均属在途（与 `SvgIllustrationCard.tsx` `resolveStatus` 口径一致，基线 `:46`）；`done` / `failed` 终态（含 `failed` + reason `aborted`）或快照不存在时 `inFlight = false`。
2. **未结束 / 出错态禁用**：`status` 为 `pending` / `streaming` / `error` 一律禁用，不看内容。
3. **已收尾态按内容判定**：`status` 为 `done` 或 `stopped` 时，不凭 status 单独禁用，再看「可用回复内容」（C1.4）；有可用文本放行，无可用内容禁用。
4. **取消在途 job 的入口不受本禁用影响**：`SvgIllustrationCard` 内取消动作（`svgJobs.abort`）保持可点；既有「取消在途 job」按钮入口不变。

#### C1.2 消息状态机赋值点清单（回读 `store.ts` / `reply.ts` 核实）

| 文件（符号） | 基线行号 | 赋值 / 语义 |
|---|---|---|
| `store.ts` `createReply` | `:318-332`（`status` 赋值 `:329`） | 新建 assistant 消息，`status: 'pending'` |
| `store.ts` `continueReply` | `:782-818`（重置 `:809`） | 续写路径重置 `status: 'pending'`，清 `stopReason` / `error` |
| `store.ts` `retryUpload` | `:821-844`（重置 `:840`） | 附件补传失败重试路径重置 `status: 'pending'` |
| `reply.ts` `applyEvent` | `:69-133`（`:76`） | 首个事件把非 streaming 消息置 `status: 'streaming'` |
| `store.ts` `streamReply` 正常收尾 | `:1154` | `settleReply(reply, 'done', Date.now())` |
| `store.ts` `streamReply` abort / 中断收尾 | `:1158`、`:1178` | `controller.signal.aborted` → `settleReply(reply, 'stopped', …)` |
| `store.ts` `settleInterrupted` | `:338-353`（`:350`） | 页面关闭 / 导出时未结束的 `pending`/`streaming` 经 `settleReply(m, 'stopped', …)` 落 `stopped` |
| `store.ts` 错误收尾 | `:1162`（upload 失败）、`:1187`（`ApiError`）、`:1194`（protocol 其他） | `settleReply(reply, 'error', …)` |
| `store.ts` interrupted 带 stopReason | `:1183-1185` | `ApiError` 且 `kind==='interrupted'` 且已收到 `reply.stopReason` → 补 `done` |
| `reply.ts` `settleReply` | `:136-153`（refusal 剥离 `:146`） | refusal 时丢弃 thinking / text 块；其他块保留；未闭合 thinking 补 `endedAt` |
| `store.ts` digest 触发条件 | `:1214` | 仅 `done` 或 `stopped` 触发 `digestSettledReply`；`stopped` 只保证流已停止收尾，正文可能完整也可能为空 / 半句，所以入口判定必须再看内容非空 |
| `reply.ts` `getReplyText` | `:156-158` | 拼接 `type==='text'` 文本块，用于复制与是否有回答的判断 |
| `reply.ts` `isUsableReply` | `:185-191` | 口径：`done` 或 `stopped` + `stopReason!=='refusal'` + 无 `isTemplate` 文本 + `getReplyText` 非空（上下文回传口径，供 C1.4 对齐参考） |

> **`stopped` 含义说明**：`stopped` 是用户主动停止 / 页面关闭 / 中断落定的已生成证据，**不等于**半成品自动成卡；手动显式触发 SVG 由用户承担语义确认，这与 `eligibleForCard(..., 'manual')` 的 `:77-80` 分支一致（auto / 半自动不收 `stopped`，manual 收）。

#### C1.3 备选（已否掉）

- **v2 旧口径（已被 K1 取代）**：「仅 done 消息可点，其余非 done 态（含 stopped）即使无在途 job 也禁用」。否掉理由：与 Owner 真机实测「正常完成后可成卡」的手动触发语义不一致，且误伤用户主动停止后正文已完整、手动出图的合法场景；与 `eligibleForCard` manual 分支对 `stopped` 的放行口径冲突。
- **维持现状「仅 streaming 禁用」**：R2 N10 现状 `AssistantMessage.tsx` `SvgIllustrationEntryButton disabled={busy}`（基线 `:274`），`busy` 来自 `MessageList.tsx` `busy={streaming}`（基线 `:209`）；error / stopped / pending 未置灰。
- **仅认 `generating` 为在途**：漏 `reviewing` / `revising`，与 `resolveStatus` 矛盾，会把审查中 / 修订中误判为终态 / 无在途而放行按钮。
- **把 `aborted` 当消息态**：`aborted` 是 SVG job 失败 reason，非消息 `status`（1.3 实测差异 2）。

#### C1.4 可用回复内容判定（写死口径）

**输入**（`SvgEntryInput`）：`status`、`text`（= `getReplyText(message)` 拼接的文本块）、`stopReason`、`isRefusal`、`isTemplate`、`hasToolOnly`。字段推导：
- `isRefusal = message.stopReason === 'refusal'`；
- `isTemplate = message.blocks.some(b => b.type === 'text' && b.isTemplate)`；
- `hasToolOnly`：与 `cardService.ts` `extractSnapshot`（基线 `:161-197`）口径一致——块序列中没有有效 thinking / text / view 块，仅剩工具调用 / 结果块时为 `true`；
- `text` 即 `getReplyText(message)`（`reply.ts:156-158`）。

**判定式（`hasUsableSvgReply`）**：

```ts
!input.isRefusal &&
  input.stopReason !== 'refusal' &&
  !input.isTemplate &&
  !input.hasToolOnly &&
  input.text.trim() !== ''
```

**与 `cardEligibility` 的口径差异（必须写明，施工者不猜）**：
- `eligibleForCard` 允许 `hasImageContent`（问题侧图片附件）或 `hasSvgContent`（回复侧已放行 SVG）作为空正文兜底（`cardEligibility.ts:74`）；**SVG 入口不放行纯图 / 纯旧 SVG 消息**：SVG 生成管线上下文只消费文本字符串（`svgJobs.start` 入参 `question` / `answer` 均为字符串，`AssistantMessage.tsx:107-113` 喂 `questionContent` 与 `responseText.slice(0, 500)`），不消费图片附件；无文本可喂管线时放行只会得到空上下文请求。
- 既有旧 SVG（`message.svgIllustration` 已存在）的重新生成，走 `SvgIllustrationCard` 内 `startFresh` 路径，同入口口径判定；若消息正文已被拒绝 / 清空，不允许仅凭旧 SVG 重新生成。
- 组件现状：`AssistantMessage.tsx:273-275` 入口按钮本身只在 `responseText && !refused` 时渲染；K1 改造保留该渲染前提，禁用规则作用于已渲染出的按钮。

#### C1.5 纯函数落点（写死唯一文件路径）

- **新增文件**：`web/src/services/chat/svgEntryRule.ts`。
- **分层方向**：该文件**只从 `./types.js` 引 `ReplyStatus`、从 `./svgJobTypes.js` 引 `SvgJobStatus` 类型**，**不反向依赖** `learning/services` 下的 `cardEligibility` 等规则模块（避免 chat 层规则反向耦合学习域；内容判定语义与 `eligibleForCard` manual 分支对齐，差异在 C1.4 写明）。
- **导出符号（写死）**：
  - `inFlightSvgJob(job?: SvgJobLike): boolean`——在途三态谓词；
  - `hasUsableSvgReply(input: SvgEntryInput): boolean`——可用内容判定；
  - `canStartSvgJob(input: SvgEntryInput, job?: SvgJobLike): boolean`——总判定，返回 `!inFlightSvgJob(job) && (input.status === 'done' || input.status === 'stopped') && hasUsableSvgReply(input)`。
- 纯函数不碰 DOM / 网络 / 存储，Node 单测可直接调用，对齐 ADR-004。

#### C1.6 组件接线落点

- `AssistantMessage.tsx`：
  - 现状 `:107-113` `onGenerateSvg` 调 `svgJobs.start`；`:274` `SvgIllustrationEntryButton disabled={busy}`；
  - 接线：在组件内调用 `useSvgJob(message.id)`（与 `SvgIllustrationCard.tsx:108` 同源订阅，`useSvgJob` 来自 `svgJobStore.ts:285-290`）取 job 快照，构造 `SvgEntryInput` 后把 `disabled` 改为 `!canStartSvgJob(input, job)`；`busy`（流内并发）语义并入总判定，不再单独作为唯一禁用条件。
- `SvgIllustrationCard.tsx`：
  - 重生成 / 删除 / 重试按钮（基线 `:153` 重生成、`:160` 删除、`:181` 保留草稿重试、`:190` 丢弃重生成）现状 `disabled={disabled}`；改为与入口同一 `canStartSvgJob` 判定结果；
  - 取消按钮（基线 `:171` `svgJobs.abort(messageId)`）不受禁用影响，保持可点。
- `MessageList.tsx`：`streaming` / `busy` prop 透传（基线 `:208` / `:209`）保留；不在组件层叠加状态判断，判定全部下沉 `svgEntryRule.ts`。

#### C1.7 单测矩阵（新文件 `web/test/svgEntryRule.test.ts`，Node `node:test`）

必须覆盖：

1. `done` + 有文本 + 无在途 job → 可点；
2. `done` + 空正文（空 blocks / 纯 refusal）→ 不可点；
3. `stopped` + 有文本 → 可点；
4. `stopped` + 空正文 → 不可点；
5. `pending` / `streaming` / `error` → 均不可点（不论有无内容、有无在途）；
6. `done` / `stopped` 下 job 为 `generating` / `reviewing` / `revising` → 均不可点；
7. `done` / `stopped` 下 job 为 `done` 或 `failed`（含 `failed` + reason `aborted`）、且无其他在途 → 可点；
8. `isTemplate` / `hasToolOnly` / `isRefusal` / `stopReason==='refusal'` 任一命中 → 不可点；
9. 纯图消息（`text` 为空）即使有问题侧附件，入口判定为不可点（与 cardEligibility 差异回归用例）。

#### C1.8 探针门禁（正向 + 反向，详见 §8.2）

- 反向置灰帧：两视口（390×844、1280×800）补 `reviewing` / `revising` 在途帧与 `error` / `stopped` 空正文 / `pending` 态置灰帧；
- **正向 E2E**：正常完成回复（`done` 且有文本）→ 点击 SVG 入口 → SVG 管线放行启动（job 进入 `generating`）→ 受控 / mock SVG 模型回复完成 → 落 `done` 插画 → 成卡链路可用（Playwright 假流确定性 SSE 夹具 + 受控回复，不依赖真模型 Key；**沙箱功能闭环；真实模型出图质量另需人审**）；
- 正向帧：`stopped` 有正文消息入口可点击；反向帧：空内容 `done` / `stopped` 不可点；
- 核查：取消在途 job 按钮仍可点。

#### C1.9 影响文件与风险

- **影响文件**：`web/src/components/messages/AssistantMessage.tsx`、`web/src/components/messages/MessageList.tsx`、`web/src/components/learning/SvgIllustrationCard.tsx`、新增 `web/src/services/chat/svgEntryRule.ts`、新增 `web/test/svgEntryRule.test.ts`。
- **能否闭环**：**可沙箱全闭环**（功能沙箱闭环，出图审美需人审）——纯函数 Node 单测 + Playwright 假流 / 受控回复探针可在 VM 内闭环；真实模型出图审美 / 质量不阻断功能闭环，另行人审。
- **风险与触发条件**：低风险。风险点为 done / stopped 消息被误判在途或误禁，或半成品消息被误放行；触发条件 = 纯函数入参口径与 `svgJobStore` 快照 status 枚举、`resolveStatus` 口径或 `getReplyText` 口径不一致。在途三态禁用正好防止误打断 / 误重开：`svgJobStore.ts` `start`（基线 `:76-81`：`:76` `existing = jobs.get(messageId)`、`:77` `priorDraft = existing?.draft`、`:78-81` `if (existing) { existing.controller.abort(); jobs.delete(messageId) }`）会 abort 既有管线并删除旧任务重开，不是无害并发重复。

### C2 缺图占位文案

- **结论**：图片缺失 / 加载失败的占位框（`CardsPanel.tsx` `cardImagePlaceholder` 分支块，基线 `:408-416`，占位 div `:414`）补可见标签「图片不可用 / Image unavailable」；zh、en i18n 成对补键；占位尺寸维持 120×80（`CardsPanel.module.css` `.cardImagePlaceholder`，基线 `:117-125`，实测 `width:120px; height:80px`）。
- **备选（已否掉）**：占位留空无标签；或只补中文。否掉理由：R1 N3 指出虚线框无文字标签，可理解性 / 无障碍不足；i18n 必须成对（R2 §3.7 既有纪律：zh/en 成对、无缺漏）。
- **思路与理由**：纯展示层改动，不动存储、不动图片 blob 链路；文案键经 `useTranslate` 消费，对齐 TD-001 展示层边界（不引 jsdom 组件测试，走无头探针截图）。
- **影响文件**：
  - `web/src/components/learning/CardsPanel.tsx`（`cardImagePlaceholder` 分支块）；
  - `web/src/components/learning/CardsPanel.module.css`（占位框居中样式已存在，标签文字对齐复用）；
  - `web/src/i18n/zh.ts`、`web/src/i18n/en.ts`（成对补键，键名与既有 `cards*` 前缀约定一致）。
- **能否闭环**：**可沙箱全闭环**——类型约束 / 轻量键对称单测 + 两语两视口截图核对均可在沙箱完成。
- **风险与触发条件**：低风险。触发条件 = 两语言键不对称。对称兜底口径：**oxlint（`pnpm lint`）不做 i18n 键对称校验**，不得把它写成既有检查项；门禁组合——① `pnpm type`（tsc 类型校验，利用 zh/en 资源类型对齐约束；若现有类型定义不支持自动约束，以类型键类型为准，必要时补类型约束）；② 新增轻量纯 Node 单测，扫描 / 断言 zh/en 键集合对称；③ 人工双语截图核对占位文案（两视口、两语）。至少 tsc / 单测之一自动化 + 截图人工核对。

### C3 0 字节 blob 校验

- **结论**：图片加载结果判 `blob && blob.size > 0`；空 / 0 字节 blob 走 `url=null` 占位分支，**不创建 objectURL**；存在性校验同源口径（`serviceRoot.ts` `loadImageRef`，基线 `:22`）一并改为非空 + 非零尺寸判定。
- **备选（已否掉）**：沿用 `Boolean(blob)`。否掉理由：R1 N4 实测 0 字节空 Blob 仍被视为存在；0 字节是损坏附件，`Boolean(blob)` 误判有效，后续 `createObjectURL` 产出不可用图并产生泄漏面。
- **思路与理由**：
  1. 判定谓词抽纯函数（`isNonEmptyBlob(blob): blob is Blob`），端口可测，对齐 ADR-004。
  2. 空 blob 不调 `URL.createObjectURL`，cleanup 段不产生待 revoke 的无效 URL。
  3. 单测覆盖：空 blob / 0 字节 blob 不产生 URL、不泄漏；非空 blob 正常产 URL。
- **影响文件**：
  - `web/src/components/learning/CardsPanel.tsx`（`useCardImages` 内 `loadStoredFile` 加载、`createObjectURL` 分支，基线 `:367` / `:371`）；
  - `web/src/learning/storage/serviceRoot.ts:22`（`loadImageRef` 存在性校验）；
  - `web/test/learningCardImages.test.ts`（补空 blob 用例）。
- **能否闭环**：**可沙箱全闭环**——纯谓词 + 端口夹具单测可在沙箱闭环。
- **风险与触发条件**：低风险。触发条件 = 上游端口把非图片 blob 落库；谓词只认尺寸，不嗅探 MIME，MIME 合法性沿用既有附件链路。

### C4 换卡重置图片 entries

- **结论**：`useCardImages` effect 开头先 `setEntries([])` 再异步加载；cleanup 段只 revoke 本周期创建的 URL（现状 cleanup 已按 `active` + 本周期 `pending` 数组收口，保持该生命周期口径）。
- **备选（已否掉）**：不重置 entries（现状 `CardsPanel.tsx` `useCardImages`，基线 `:361-391`：换卡时旧 entries 保留至新 blob URL resolve 后整体替换，R1 N1 记录的旧图瞬态）。
- **思路与理由**：消除快速换卡时旧图短暂残留；不改变引用计数 / 快照语义；effect 依赖数组 `[images]` 不变，未创建 URL 的分支不产生泄漏。
- **影响文件**：
  - `web/src/components/learning/CardsPanel.tsx`（`useCardImages` hook，基线 `:361-391`）；
  - `web/test/learningCardImages.test.ts`（补换卡 entries 先清空再回填的断言，经端口夹具）。
- **能否闭环**：**可沙箱全闭环**——端口夹具单测可在沙箱闭环。
- **风险与触发条件**：低风险。触发条件 = 异步 resolve 晚于下次换卡；`active` 标志与本周期 pending 数组保证旧周期结果不回写、不 revoke 错周期 URL。

### C5 Anki 字段 HTML 转义（分级，不全量转义）

- **结论**：
  - **front**：经 `stripHtml`（`apkgMapping.ts`，基线 `:82-88`）后，由新纯函数 `escapeAnkiField` 转义 `<` / `>` / `&` 再入 flds；
  - **sfld**：仍为 `stripHtml` 纯文本，**不转义**（排序字段纯文本口径不变）；
  - **backText**：本轮**不改**，维持既有 HTML 块 + 文本混合串口径，登记 TD 边界（C7d）。
  - 三处 fields 落点：`mapCardsToApkg` 内 cloze 未命中退化 Basic（基线 `:153`）、cloze 正文 `text`（基线 `:165`）、普通 qa（基线 `:179`）。front 转义覆盖 `stripHtml(card.front)` 与 cloze 退化分支；`:165` 的 `text` 为 `buildClozeText`（基线 `:94`）产出的含 `{{cN::answer}}` 标记文本。
  - **cloze 转义顺序与标记保护（唯一落点）**：转义必须先作用于**进入 `buildClozeText` 之前的纯文本片段**（front 纯文本、各槽位 answer），片段经 `escapeAnkiField` 单次转义后，再由 `buildClozeText` 拼装 `{{cN::answer}}` 标记骨架；标记骨架字符（`{`、`}`、`::`、槽位序号 `cN`）不含待转义字符，不参与替换，天然保持完好。**不得**对拼装后的整段 cloze 文本做全量字符替换，否则会破坏 `{{cN::...}}` 槽位语法；也不得把已转义的 `&lt;` 再次转义成 `&amp;lt;`。
- **备选（已否掉）**：全量 HTML 转义 front + backText。否掉理由：backText 是合法 HTML 块与文本混合串，且 `apkgMedia.ts`（基线 `:114`）会向字段回填 `<img src="media_<n>.<ext>">` 媒体标签；只转义文本需要 HTML 解析器，风险 / 收益不匹配，且会破坏既有 `<img>` / 已净化块。残留风险由 SVG 结构守卫（`svgSanitize.ts` 实体解码后匹配）与既有 DOMPurify 净化兜底（R5 N5 记录口径）。
- **思路与理由**：
  1. `escapeAnkiField` 为纯函数（`<`→`&lt;`、`>`→`&gt;`、`&`→`&amp;`），**单次调用、`&` 最先转义**（先把 `&` 转为 `&amp;`，再转义 `<` / `>`），避免后续实体里的 `&` 被二次转义；Node 可测，对齐 ADR-004。
  2. 单测覆盖：front 纯文本含 `<script>`、`&`、`<b>` 等正确转义；sfld 仍为纯文本未转义；backText 输出与现状逐字节一致（回归快照）。**cloze 槽位答案补正反例**：
     - 正例：槽位答案含 `<b>` / `&`（如 `A & <b>B</b>`），转义后落入 `{{cN::...}}` 内为 `&lt;b&gt;` / `&amp;` 形式，`{{cN::` 前缀与 `}}` 后缀完好，Anki cloze 语法可解析；
     - 反例：断言不出现 `&amp;lt;` / `&amp;gt;` 二次转义，不出现标记骨架被破坏（`{` / `}` / `::` 被转义或删除）、不出现多余转义符。
     - 组合用例：front 含 HTML 标签 + 槽位答案含 `<` / `&`，同例覆盖 qa 分支 `stripHtml` 后转义与 cloze 分支拼装前转义两条路径的表现（`==answer==` 显式匹配与 `indexOf` 兜底均作用于同一转义后表示）。
  3. 契约不变：CSV 导出契约不动（ADR-012 决策 4）；apkg 为并存格式，本改动只影响 flds 写入内容的转义层。
- **影响文件**：
  - `web/src/learning/services/apkg/apkgMapping.ts`（`stripHtml`、`buildClozeText`、`mapCardsToApkg` 三处 fields 落点）；
  - `web/test/learningApkgMapping.test.ts`（front 转义正反例 + cloze 槽位答案含 `<` / `&` 正反例 + backText 不变回归）。
- **能否闭环**：**可沙箱全闭环**——纯函数单测 + Node 解包 apkg 回归可在沙箱闭环。
- **风险与触发条件**：中低风险。风险点：① 转义顺序错误导致 `&lt;` 二次转义为 `&amp;lt;`；② 对拼装后的整段 cloze 文本全量替换，破坏 `{{cN::answer}}` 槽位语法；触发条件 = 纯函数未按 `&` 优先转义，或转义落点未限定在 `buildClozeText` 拼装前的纯文本片段。backText 未转义的残留 XSS / 渲染风险已在 TD 登记，待真机 AnkiDroid 导入观察后再评估是否补 HTML 解析器路径。

### C6 探针证据按轮次落盘

- **结论**：R4 真实模型脚本（`wt-r5/work/r4-real-model.mjs`）每轮运行写 `summary-round{n}.json` + 该轮候选 JSON 快照，互不覆盖；现有单 `summary.json`（脚本基线 `:275` `fs.writeFileSync(...'summary.json')`）被下一轮覆盖的问题收口。
- **备选（已否掉）**：维持单 `summary.json` 覆盖写。否掉理由：R4 N1 记录第 1 轮（2047ms、`cloze_invalid` 下划线占位被拒）原始候选 JSON 不可由工件回溯；AGENTS.md §4 证据分层要求可回溯、不伪造。
- **思路与理由**：纯脚本卫生，不入产品代码；脱敏口径不变（不记录 Key / 不入截图 / 不落内部 ID）；候选 JSON 快照与 summary 同目录 `work/r4-evidence/real-model/`。
- **影响文件**：`wt-r5/work/r4-real-model.mjs`（探针脚本）；证据目录落盘规则。
- **能否闭环**：**可沙箱全闭环**——脚本两轮重跑、两份快照并存的断言可在沙箱核对。
- **风险与触发条件**：低风险。触发条件 = 多轮证据互相覆盖导致回归不可复核；门禁：重跑两轮后两份 `summary-round{n}.json` 与候选快照并存、互不覆盖。

### C7 文档 / 台账 / 忽略规则

#### C7a 更正 R5 APK 哈希笔误

- **结论**：`wt-r5/docs/review/r5-implementation-notes.md:134` APK 哈希以 **`wt-r5/docs/handoff.md:48`**（R5 工作树副本现状记录）与 **`wt-r5/deliver/chat-app-debug.apk`**（R5 基线对账包）实测为准对账更正；主台账 `chat-app/docs/handoff.md` 当前未录该 R5 净重建包哈希（其 `:48` 为 Android 静态 / assemble / lint 表行，无 size / sha256），按 §7.2 政策在 cleanup 落地时**补登**主台账。若 notes / wt-r5 handoff / wt-r5 deliver 三者已一致（1.3 实测差异 3：当前磁盘为 2,637,708 B / `77c66…`），不改数字，仅补记双 APK 历史（执行者落盘 2,921,140 B / `d87fe…` vs 审核者净重建 2,637,708 B / `77c66…`）与对齐填充差额解释（R5 R2.7）。
- **备选（已否掉）**：按报告引文直接改回 `d87fe…`。否掉理由：`wt-r5/deliver/chat-app-debug.apk` 实测已为净重建包，改回旧值会与磁盘产物不一致。
- **思路与理由**：证据口径以当次构建实测为准；哈希仅作当次构建留痕，APK 本身 gitignored 不入库。对账基准包限定在 `wt-r5` 工作树；主 checkout `chat-app/deliver/chat-app-debug.apk`（2,445,312 B / `5f314b0e…`，12-25 旧包）不参与 R5 对账，避免误比得出「notes 与 deliver 不一致」的错误结论。
- **影响文件**：现状对账源 `wt-r5/docs/review/r5-implementation-notes.md:134`、`wt-r5/docs/handoff.md:48`（R5 副本，只读核对不单独手改）；cleanup 补登主台账 `chat-app/docs/handoff.md`（docs 分支 `docs/solidify-cards-export-plan`；handoff 指向消歧见 §7.2）。
- **能否闭环**：**可沙箱全闭环**——哈希 / 大小比对与台账文字核对均可在沙箱完成。
- **风险与触发条件**：低风险。触发条件 = notes / wt-r5 handoff / wt-r5 deliver 三者实测不一致时，以 `wt-r5/deliver/` 实测为准反推 notes 订正；不得拿主 checkout `chat-app/deliver/` 旧包作 R5 对账基准。

#### C7b 补登 `provider_error` 表外码口径

- **结论**：在规格 / handoff 补登 `provider_error` 为 §13.7.5 五码（`stage_timeout` / `timeout_total` / `review_rejected_exhausted` / `review_timeout_exhausted` / `aborted`）之外的表外非超时错误码；行为口径：**不扣审查修订池、不扣超时重置池、不自动重发、不打回 generator**；HTTP 4xx/5xx、网络错误、审查 JSON 非法均走该码，零自动重试。
- **备选（已否掉）**：归入既有超时码。否掉理由：R2 N9 指出归类混淆风险；`svgJobTypes.ts:18` 已有同义注释，`svgPipeline.ts` `fail(job,'provider_error')` 四处（基线 `:196/222/259/265`）均直落 failed，不经 `rejectFlow` / 超时处理。
- **思路与理由**：文档台账补登，不改运行时行为；文案与 UI 既有「接口/生成失败（非超时），请重试」口径一致。
- **影响文件**：`2026-12-29-cards-export-svg-spec.md`、主台账 `chat-app/docs/handoff.md`（handoff 指向消歧见 §7.2）；`svgPipeline.ts` / `svgJobTypes.ts` 注释如需对齐再动。
- **能否闭环**：**可沙箱全闭环**——文档条目与代码注释 / 失败码枚举逐条 grep 核对即可。
- **风险与触发条件**：低风险。触发条件 = 后续新增失败码未同步登记规格表。

#### C7c `.gitignore` 泛化与 fixture 保留

- **结论**：忽略规则泛化：`work/r*-evidence/*.zip`、`*.apk`、`*.apkg`、`*-draft.svg`；**显式否定** `!work/apkg-probe/*.apkg`，保留 `probe.apkg`、`sample-cloze.apkg` 两个既有 fixture 可入库（1.3 实测差异 4：二者当前已被跟踪）。**否定行必须排在泛化 `*.apkg` / `*.apk` / `*.zip` 规则之后**：gitignore 后出现的规则覆盖前面的规则，否定行若放在泛化规则之前，会被后面的泛化忽略重新吞掉，fixture 仍被忽略。
- **备选（已否掉）**：`*.apkg` 全量忽略。否掉理由：R5 R2.9.3 与探针自检需要两份 fixture 随仓库可回溯；规则泛化后若无否定行，既有 fixture 虽仍被跟踪但新增 / 更换 fixture 会被挡住。
- **思路与理由**：对齐 R2 10.8 排除清单（未放行草稿 SVG、往返 zip、日志不入库）与 R5 证据纪律（脱敏 expect JSON / 截图 / 汇总入库，二进制不入库）。规则落点文件为 cleanup 基线的 `.gitignore`；现状规则实测见 `wt-r5/.gitignore`（主 checkout `chat-app/.gitignore` 与叠放工作树副本不同，勿误查，见 1.3 实测差异 4）。
- **影响文件**：cleanup 基线 `.gitignore`（现状实测规则见 `wt-r5/.gitignore`：`work/r3-evidence/*.apkg`、`work/r2-evidence/*.zip`、`work/r4-evidence/*.zip`、`work/r4-evidence/*.apk`、`work/r5-evidence/*.apkg`、`work/apkg-probe/*.apkg`、`*.log`）。
- **能否闭环**：**可沙箱全闭环**——`git check-ignore -v` 验证与 `git status --short` 复核可在沙箱完成。
- **风险与触发条件**：低风险。触发条件 = 否定行遗漏 / 位置靠前导致 fixture 被重新吞掉无法入库，或泛化规则误扫源码目录；门禁：`git status --short` 复核无新增未跟踪二进制 / 草稿；另用 `git check-ignore -v work/apkg-probe/probe.apkg` 验证该 fixture 未被忽略（返回非 0 / 无匹配忽略规则），并确认一个新的临时 `.apkg` 被泛化规则忽略。

#### C7d tech-debt 边界登记

- **结论**：`tech-debt.md` 新增两条边界条目（不修复、不改契约）：
  1. **backText 转义边界**（随 C5）：backText 维持 HTML 混合串口径未转义，残留渲染 / 注入风险由 SVG 守卫与既有净化兜底；待真机 AnkiDroid 导入观察后再评估解析器路径。
  2. **front 指纹重复边界**（随 D1）：判别指纹取 front，同批完全相同 front 会碰撞；触发条件与改法见 D1。
- **备选（已否掉）**：本轮顺手改指纹 / 转义 backText。否掉理由：二者均需契约层改动，证据未到位，列入延后登记。
- **影响文件**：`chat-app/docs/tech-debt.md`。
- **能否闭环**：**可沙箱全闭环**——台账条目文字核对即可。
- **风险与触发条件**：低风险；条目口径不得写成「已闭环」。

### K2 符号锚点定位 + Step 0 自检脚本

- **结论**：
  1. §3 全部 C1–C7（含 C7a–C7d）与 K1/K2/K3 的「影响文件 / 落点 / 结论中的代码落点」从裸 `:153` 改为「文件路径 + 导出函数 / 组件 / 变量 / 符号名 + 当前基线参考行号（仅定位参考）」；行号可保留但一律注明为基线参考，施工者按符号锚点定位，禁止按死行号机械插入。
  2. 新增可入库 Node 脚本 **`work/verify-cleanup-anchors.mjs`**（cleanup 分支内新建并入库；`.mjs` ESM，只用 `node:fs` / `node:path` 等内置模块，零新依赖，Node 22（≥22.18；本机 v22.24.0）直接 `node work/verify-cleanup-anchors.mjs` 可跑，不依赖 tsx / pnpm）。
- **脚本契约（写死）**：
  - **双根目录与路径解析（唯一规则，不留二选一）**：
    - `cleanupRoot` = cleanup 分支检出根；脚本以 `process.cwd()` 为默认 `cleanupRoot`，支持可选 `--root <dir>` 覆盖；调用命令为在 cleanup 检出根执行 `node work/verify-cleanup-anchors.mjs --phase=...`。`--phase=pre` 时 `cleanupRoot` 指向基线检出根（`wt-r5`，HEAD `78dd339`，或内容与之等同的新建 cleanup worktree 根）；`--phase=post` 时指向 cleanup 工作树根。
    - `workspaceRoot = path.dirname(cleanupRoot)`（多工作树共同父目录）。
    - `resolveTarget(relPath)` 唯一实现（可直接照抄进脚本）：
      ```js
      import path from 'node:path';
      function resolveTarget(relPath, cleanupRoot) {
        const workspaceRoot = path.dirname(path.resolve(cleanupRoot));
        if (relPath.startsWith('chat-app/')) return path.join(workspaceRoot, relPath);
        return path.join(cleanupRoot, relPath);
      }
      ```
    - 路径 notation 约定（与附 A 一致）：cleanup 目标文件一律写 `cleanupRoot` 下的仓库根相对路径（如 `.gitignore`、`docs/handoff.md`、`docs/review/r5-implementation-notes.md`、`work/r4-real-model.mjs`、`work/verify-cleanup-anchors.mjs`、`AGENTS.md`、`web/...`），**不带 `wt-r5/` 前缀**；仅指向主 checkout docs 分支的 3 个台账 / 文档保留 `chat-app/` 前缀（`chat-app/docs/handoff.md`、`chat-app/docs/tech-debt.md`、`chat-app/docs/2026-12-29-cards-export-svg-spec.md`），`resolveTarget` 解析到 `workspaceRoot/chat-app/...`。
  - **锚点类型与匹配方式（JS 原生，统一写死）**：内嵌清单按「仓库相对路径 → 锚点列表」组织，每条锚点标注类型：
    - `literal`：走 `content.includes(anchor)`，**不经过正则引擎**；
    - `regex`：走 `new RegExp(pattern, 'm').test(content)`；`m`（multiline）标志为必选——`^` / `$` 按行首 / 行尾匹配，否则 `$` 只匹配整串末尾导致行尾锚点漏判。正则只允许 JS `RegExp` 合法写法（`\s` / `\S` / `\d` 等），**禁止使用 POSIX 字符类**（如 `[[:space:]]`，JS 不支持，会被当作普通字符集合）。
    - 锚点覆盖 C1–C7 与 K1/K2/K3 全部目标文件与既有符号（清单见附录 A）。
  - 锚点分**三类**（附录 A 逐行标注「阶段类别」，不再用「除非明确替换外仍须在」这类含糊表述）：
    1. **持久 pre（`persistentPre`）**：基线已存在，本轮施工后仍保留，pre 与 post 两阶段都复核；
    2. **pre-only（`preOnly`）**：基线已存在，但本轮 cleanup 会被新实现替换 / 抹掉，**仅 `--phase=pre` 阶段复核**，`--phase=post` 跳过、不复核；其对应的 post 新锚点列入第 3 类；
    3. **post（`post`）**：本轮新增 / 变更的符号 / 文案 / 规则，仅 post 阶段检查。
  - CLI 行为：`node work/verify-cleanup-anchors.mjs --phase=pre` 检查「持久 pre + pre-only」全部锚点；`node work/verify-cleanup-anchors.mjs --phase=post` 只检查「持久 pre + post」两类，**不检查 pre-only**。任一锚点缺失 / 改名 / 文件不存在 → 非零退出（exit 1）并逐条打印缺失文件与锚点名；全过输出各阶段命中计数并 exit 0。
  - 附录 A 列出「文件 → 阶段类别 → pre 锚点（精确符号 / 字面量 / 正则）→ post 新锚点」对照表，并附 pre-only → post 替换映射表；每个持久 pre / pre-only 锚点均已在双检出基线（`wt-r5` 与主 checkout `chat-app`）按上述 `resolveTarget` 规则逐条用 Node 实测核对。
- **门禁**：Step 0 在 cleanup 分支开工前（`--phase=pre`）与提交前（`--phase=post`）各跑一次，均须 exit 0，输出记入证据文件（`work/cleanup-evidence/`）。
- **影响文件**：`work/verify-cleanup-anchors.mjs`（新增）；附录 A 对照表（本文件）。
- **能否闭环**：**可沙箱全闭环**——脚本本身零依赖、VM 内 Node 直跑。
- **风险与触发条件**：低风险；触发条件 = 锚点清单漏列某目标符号，或施工时符号改名未同步清单；post 阶段复核持久 pre 组可兜底发现误删既有符号。

### K3 门禁基线动态化 + AGENTS.md 陈旧数字修正

- **结论 1（单测门禁动态基线）**：
  - 开工前在基线 commit `#9 head 78dd339`（cleanup 分支起点）实跑 `pnpm test`（`web/` 下按 package.json 脚本：实测为 `node --import "${TSX_LOADER:-/opt/vm/preinstall/npm-global/lib/node_modules/tsx/dist/loader.mjs}" --test test/*.test.ts`），把完整输出、`pass`、`fail` 计数与基线 commit hash 记入证据文件（固定路径 `work/cleanup-evidence/cleanup-test-baseline.json`，脱敏 JSON / 报告随证据目录入库）。
  - **计数提取口径（可执行）**：`node --test` 默认输出 TAP 汇总；施工时显式 `--test-reporter=tap` 跑，解析 TAP 汇总行 `# pass (\d+)` 与 `# fail (\d+)` 得到 `baselinePass` / `baselineFail`（若 reporter 为 spec 则对应 `ℹ pass` / `ℹ fail` 汇总行）；原始完整输出一并归档进证据文件，禁止只手抄计数。
  - 完成门禁公式：**`fail === 0` 且 `pass === baselinePass + addedTestCount`**，其中 `addedTestCount > 0` 为本次新增用例数，由「逐文件新增 `test()` 计数」与「前后 pass 差值」双重对账确认；`pass > baselinePass` 由该公式保证。**禁止删除或弱化任何既有断言 / 用例**；若确有合并等价用例，须逐条列出等价替换映射并经审核者确认，默认禁止。
  - `pnpm type`、`pnpm lint`（0 warning / 0 error）、`pnpm build` 维持退出码 0；§8.1 表格同步为动态基线口径。
  - 全文清查「390 pass / 390 项 / 260 项」等硬编码通过口径：§1.3 历史背景实测值可保留，但须标注为历史背景，门禁处绝不写死 390。
- **结论 2（`AGENTS.md` 陈旧数字修正，纳入本轮 cleanup）**：
  - 位置：cleanup 分支根目录 `AGENTS.md:7`（cleanup 基于 #9 head `78dd339`，修改随 cleanup PR 进入；docs 分支主 checkout `chat-app/AGENTS.md` 若需同步，由 docs 分支另行同步，不在 wt-r5 副本重复改，与 §7.2 handoff 同策略）。
  - 句子锚点：`Web 单测当前 260 项`。
  - 修改后文案：「Web 单测数量以当次 `pnpm test` 实测为准（cleanup 提交时实测 N 项，fail 0）」，**N 由施工者在提交前实测填入真实整数，禁止回填 260**。
  - 同步更新 §1.3 第 5 条：v2 原写「本方案不擅自排入本轮」，v3 起 Owner 已批准排入本轮 cleanup（K3 / C7 范围）；§2 总览表、§7.2、§8.5 口径一致。
- **结论 3（提交卫生门禁，强化并写入 K3，详见 §8.4）**：
  - 严禁 `git add .` / `git add -A`，只能按显式文件清单 `git add <具体路径>`；
  - **`web/.github/workflows/pages.yml`**（`chat-app` 下未跟踪 `.github`）与 **`wt-r1/work/r1-evidence/r1-roundtrip.zip`** 绝不入库、绝不提交；
  - `git status --short` 复核无这两个路径及无未跟踪二进制 / 草稿。
- **影响文件**：`AGENTS.md:7`（wt-r5 cleanup 副本）；证据文件 `work/cleanup-evidence/cleanup-test-baseline.json`；§8.1 / §8.4 门禁口径。
- **能否闭环**：**可沙箱全闭环**——基线实跑、对账公式、`git status` 复核均在沙箱完成。
- **风险与触发条件**：中；触发条件 = 基线未实跑就比对、回填陈旧数字、未跟踪二进制 / 草稿入库、误把 `.github` 或 r1 往返 zip 提交。

---

## 4. 延后登记项 D1–D3（不改代码，写清边界与触发条件）

### D1 判别指纹维持 front

- **结论**：不改服务层指纹契约；现行 `sourceHash` 由 front 摘录 + backText + replyMessageId + discriminator 派生：`hashContent([source.questionExcerpt, backText, source.replyMessageId, discriminator])` 调用在 `cardService.ts`（`sourceHash` 落点，基线 `:585`）；其中 `discriminator` 兜底表达式在 `cardService.ts:570-571`（`:570` `draft.idempotencyDiscriminator`、`:571` `${index}:${fnv1a32(normalizeFingerprintText(front))}`；注意 `:570-571` 是 discriminator 兜底，不是 `hashContent` 调用行）；`fnv1a32` / `normalizeFingerprintText` / `hashContent` 见 `cardIdempotency.ts`。
- **边界**：不改 `ConfirmedDraft` 结构、不改幂等键前缀与查重流程；不传 discriminator 的既有调用方零影响（R4 §3.2 回归口径）。
- **触发条件（可证伪）**：真实使用出现同批完全相同 front 的重复卡，或导入 / 合并纠纷中证实 front 碰撞导致误复用 / 误新建。
- **预研要点（届时改法备忘）**：把 `point` 透传进 `ConfirmedDraft`，再纳入哈希；先补同 front 不同 point 的互异键单测，再动服务层。
- **能否闭环**：**部分闭环（需 owner 拍语义或人审质量）**——边界登记与备忘可沙箱文档闭环；契约变更待真实碰撞证据与 owner 拍板，本轮不进代码。
- **风险**：中；指纹入参变更属契约层改动，需幂等回归用例锁定。

### D2 SVG 白底内框

- **结论**：先在 `svgPrompt.ts` `buildSvgGeneratePrompt` 生成者提示词追加「背景透明、不绘制白色 / 矩形背景块」约束，随真实模型回归观察；二轮若仍普遍出白底，再评估渲染层方案。
- **边界**：本轮不强改 `SafeSvg.tsx` 包裹或布局探测。
- **触发条件（可证伪）**：约束追加后的真模型回归样本中，深色主题 / 浅色卡内仍普遍出现模型自绘白色矩形内框（**R2 审核观察项** `real-2-math-dark-390.png`：依据 `wt-r2/docs/review/r2-independent-review.md:390` 与 `:533`，图片 `wt-r5/work/r2-evidence/shots/real-2-math-dark-390.png`；模型输出固定底色，非 R2 代码缺陷；**非 R5 观察项**）。
- **预研要点（备选）**：SafeSvg 层 `background: transparent` 包裹；或布局探测把白底矩形记为审美扣分项（沿用 R2 机器审查 / AI 审查意见口径）。
- **能否闭环**：**部分闭环（提示词改动可沙箱，效果需真模型 / 人眼复核）**——提示词文案与纯函数单测可沙箱；白底是否消除需真模型回归 + 人眼复核。
- **风险**：中；渲染层改动需两视口 + 深色主题探针回归。

### D3 宽窄视口截图 fresh-context 口径

- **结论**：宽 / 窄视口截图来自两次独立 fresh-context 分析，候选数 / 顺序差异属模型运行波动，非代码缺陷；探针脚本注释注明即可，无代码动作。
- **边界**：不改探针重放 / 会话复用逻辑。
- **触发条件**：复核时若同上下文同帧两视口仍出现确定性差异，再排查种子 / 快照链路（R4 N4 定性）。
- **能否闭环**：**可沙箱全闭环**——仅注释与文档口径，沙箱逐条核对即可。
- **风险**：无代码风险；证据说明口径。

---

## 5. 未做项分层 U1–U8

> 分层口径：**做**（本轮排入 cleanup）/ **延后**（证据触发再立项）/ **不做**（本轮及可预见周期不投入）。每条给触发证据与预研要点，预研要点不构成本轮实现承诺。

### U1 壳 `saveBinaryFile` 二进制桥 —— **延后**

- **分层结论**：延后。R3 口径已拍板为无头 + 浏览器路径（blob anchor + WASM 探测降级），壳桥本增量不做（执行计划 §3.1、§9）。
- **触发证据（可证伪）**：真机实测 blob 落 Downloads 失败（历史 ZIP / apkg 下载无动作），拿到 WebView 无 DownloadListener、blob: URL 默认无动作的真机证据后立项。
- **预研要点**：接口备忘 `saveBinaryFile(fileName, mime, base64)`；沿用 `addJavascriptInterface` 同款白名单模式（`MainActivity.java` `saveTextFile`，基线 `:85-91`）；文件名正则限 `*.apkg` / `*.zip` 扩展名，MIME 白名单 `application/octet-stream` + 扩展名；web 侧 Blob→base64 分块转防大字符串卡 UI；零新增存储权限；无桥环境回退 blob anchor。壳改动属容器能力、不承载业务逻辑，不违 ADR-002，届时需 owner 批准。
- **边界**：本轮不写壳代码、不加 DownloadListener。
- **能否闭环**：**不可沙箱闭环（需真机 / 外部条件 / 新立项批准）**——缺真机 blob 落盘证据；由 owner 在真机拿到失败证据后批准立项。

### U2 sql-asm.js 纯 JS 后备 —— **延后**

- **分层结论**：延后。sql.js wasm 懒加载 + 探测降级提示已在 R3 落地；纯 JS 后备未预批（执行计划 §2.6）。
- **触发证据（可证伪）**：真机 `file://` 下 wasm 加载失败（locateFile 显式 URL 仍不可用），出现白屏 / 导出不可用证据。
- **预研要点**：懒加载失败 → sql-asm 兜底；按钮禁用 + 显式提示现成；选型备忘待触发后提 owner 批准。
- **边界**：本轮不打包 sql-asm 产物、不引入第二 sqlite 后端。
- **能否闭环**：**不可沙箱闭环（需真机 / 外部条件 / 新立项批准）**——缺真机 wasm 加载失败证据；本机无 KVM / emulator（TD-013），沙箱无法复现 file:// 原生加载路径。

### U3 真机验证清单 —— **非开发任务，附回归勾选表**

- **分层结论**：非开发任务；真机验收整体延后、不设增量门禁（执行计划 §9；ADR-011 决策 4 真机结论单列）。
- **回归勾选表（待真机时间集中补验，结果记 handoff）**：
  1. WebView `file://` 下 sql.js wasm 加载（locateFile 显式 URL）；
  2. apkg 落 Downloads + AnkiDroid 导入：记录数 / 正反面 / Tags 核对；due clamp 0 场景必验；R5 调度全量后复验四队列 / revlog / media；
  3. SVG 实机渲染缩放、叠字 / 越界、老 WebView 直渲（SMIL / defer 坑先例）；
  4. 后台冻结 / 切回前台续流（TD-004a）；
  5. 小屏键盘焦点、附件落盘、图片 blob 读取渲染；
  6. 历史 ZIP 真机往返（blob 下载链路，U1 前置观察项）。
- **边界**：沙箱无头探针不能替代真机；未验项不得在文档 / 回复中宣称已可用。
- **能否闭环**：**不可沙箱闭环（需真机 / 外部条件 / 新立项批准）**——逐条结论需真机执行；由真机测试人在设备上补验并回写 handoff。

### U4 R6 vision 识图 —— **本轮不实现**

- **分层结论**：本轮不实现；排期在 U6 之后，待 owner 逐项批准（spec §5、执行计划 §9）。
- **触发证据**：owner 批准 R6 立项 + Provider vision 能力 / 定价确认。
- **预研要点（备忘）**：Provider vision 边界（通道能力声明、凭据隔离沿用 ADR-005 决策 4）；原图存 IDB 随卡（复用 R1 引用式 `images[]` 口径）；几何题 JSXGraph 分步绘制优先、原图兜底；Mermaid 仅用于流程 / 关系图，不替代 SVG（维持不做清单）。
- **边界**：本轮不接 vision Provider、不做题图识题按钮。
- **能否闭环**：**不可沙箱闭环（需真机 / 外部条件 / 新立项批准）**——缺立项批准与 vision Provider 能力确认；批准后另立增量。

### U5 DSH / dsh-go 引擎复用 —— **仅调研备忘，不进当前 PR**

- **分层结论**：仅调研备忘；不进当前任何 PR。
- **触发证据**：现有 Provider 抽象接缝无法满足多模型登录 / 接入需求，且调研确认复用成本可控。
- **预研要点（备忘）**：复用 Provider 抽象端口与凭据端口接缝；多模型登录 / OAuth 风险评估；**不在 WebView 内做完整 OAuth**（凭据隔离、风控优先，对齐 ADR-005 决策 4）。
- **边界**：本轮不引入新引擎、不动 Provider 门面。
- **能否闭环**：**不可沙箱闭环（需真机 / 外部条件 / 新立项批准）**——涉及外部引擎选型、OAuth 方案与 owner 立项决策；当前仅备忘。

### U6 DeepSeek API Key 申请 / 充值引导弹窗 —— **低风险小功能，cleanup 之后首个排期**

- **分层结论**：本轮只登记范围，不实现；排在 cleanup 批次之后。
- **范围备忘**：纯前端引导——接码 → 申请 → 复制粘贴；不涉真实下单 / 支付，不接后端（ADR-002），不代填凭据。
- **触发证据**：cleanup 批次合入后 owner 排期。
- **边界**：本轮不做弹窗 UI、不做余额 / 用量统计。
- **能否闭环**：**不可沙箱闭环（功能实现后 UI / 单测可沙箱闭环，但立项未批准，外链跳转 / 真机体验需真机）**——缺 owner 排期批准；弹窗完成后其 UI 与单测部分可在沙箱闭环，外链跳转与真机填写体验需真机验证。

### U7 后台 OkHttp 原生 SSE 出站 —— **延后，随 TD-004a 跟踪**

- **分层结论**：延后；本轮不立项。前台保活 / 续流策略待真机实测后再评估原生出站（TD-004a）。
- **触发证据（可证伪）**：真机后台切换 / 锁屏 / 切回前台实测，进行中 SSE 中断且前台自愈 + 前台服务保活无效，拿到续流失败证据。
- **预研要点（备忘）**：壳原生出站 / 前台服务方案；对齐 ADR-003 浏览器直连优先、ADR-004 不可测原生栈不进主路径；届时需 owner 批准。
- **边界**：本轮不写壳原生网络代码、不加前台服务。
- **能否闭环**：**不可沙箱闭环（需真机 / 外部条件 / 新立项批准）**——缺真机后台续流失败证据；壳原生代码属容器层，沙箱无法闭环其保活行为。

### U8 无头 Android / emulator —— **不投入**

- **分层结论**：不做。本机无 `/dev/kvm`、无 emulator / avdmanager / docker（TD-013），模拟器安装启动与真机冒烟不可在本机闭环。
- **触发条件**：具备 KVM 的主机 / 外部设备农场可用后再议；当前真机项走 U3 清单。
- **边界**：本轮不搭模拟器环境、不补 AV 镜像。
- **能否闭环**：**不可沙箱闭环（需真机 / 外部条件 / 新立项批准）**——本机缺 KVM 与虚拟化环境；需外部设备农场或具备 KVM 主机再议。

### 审核残留项挂接补充：R1 N2（接受边界，延后补测）

- **分层结论**：延后 / 接受边界，**不进本轮 C1–C7 cleanup 承诺**。R1 N2：真 IDB `deleteSession` / `commitStaging` preserve 路径缺 `fake-indexeddb` 单测（仅内存端口夹具；`wt-r1/docs/review/r1-independent-review.md:171`）。
- **接受理由**：该测试方式口径与 TD-001 一致——组件 / 原生 IndexedDB 栈不强测，spec §4 R1 测试清单只要求内存夹具 / 端口夹具单测；preserve 路径由无头探针在真实 Chromium IndexedDB 覆盖。本轮不为此补 `fake-indexeddb` 依赖，也不把该项写成「已闭环」。
- **触发条件（可证伪）**：后续 preserve 合并逻辑出现真实回归，且内存夹具 / 端口夹具无法覆盖时，再立项补 `fake-indexeddb` preserve 路径单测。
- **边界**：本轮不新增测试依赖、不改 preserve 链路实现；与 §2 决策总览表 `R1-N2` 行口径一致。
- **能否闭环**：**不可沙箱闭环（需新立项批准；补测依赖新测试依赖与真实回归触发）**——沙箱仅以内存 / 端口夹具覆盖；补 fake-indexeddb 单测需后续立项。

---

## 6. 旧债 TD-030 / TD-031 口径（单列，本轮不改代码；附建议默认值）

> **边界（重申）**：本节给出的改法、代码落点、单测用例均已备好；**owner 拍板前不动代码，本轮 cleanup 仍不含这两项代码改动**。若 owner 后续勾选批准，才另立增量或并入后续批次，不得默认顺手改（§9 不做清单第 13 条同口径）。

### TD-030 候选卡是否参与整组状态机

- **现状（已回读核实）**：`groupMachine.ts` `activeCards`（基线 `:29-38`）过滤条件为 `ids.has(c.id) && c.deletedAt == null && !c.orphan && c.status !== 'suspended'`，**未排除 `'candidate'`**；`missingCardIds`（基线 `:41-44`）基于 `group.cardIds`；`evaluateRound`（基线 `:77` 起）消费 `activeCards`（调用点 `:83`）；`applyRoundResult`（基线 `:139` 起）第二处调用 `activeCards`（`:147`）；`cardService.ts:46` import、`:829` 调用 `activeCards` 计数。`CardStatus` 枚举含 `'candidate'`（`cardPort.ts:15`，注释：candidate 为半自动待确认候选，不进复习队列）。
- **建议默认值（可拍板）**：在 `activeCards` 过滤条件中**排除 `status === 'candidate'`**，即追加 `c.status !== 'candidate'`；函数注释同步改为「未软删、非孤儿、非暂停、非未确认候选」。
- **关联点处理**：
  - `missingCardIds`：候选卡已存在于 store（只是未确认），不属于「组登记但记录缺失」，**保持不变**；
  - `cardService.ts:829` 计数：随 `activeCards` 口径一并排除 candidate（候选不计入 active 卡数），无需另改谓词；
  - 理由：候选卡未经用户确认入库，不应让整组复习状态机判 failed；确认成正式卡（`status` 变 `new`）后再纳入。
- **回归测试用例（纯函数 `node:test`，落 `web/test/learningGroupMachine.test.ts`）**：
  1. 模式 A 组内含未评分 candidate 卡 + 已确认卡全 good → 组判 `passed`；candidate 不进入 `failedIds` / `unanswered`；
  2. candidate 即使被误评 `again` / `hard`，也不参与判定；
  3. candidate 确认后（`status` 变 `new`）纳入 `activeCards`，参与下一轮判定。
- **能否闭环**：**部分闭环（需 owner 拍语义；拍板后编码 + 单测可沙箱闭环）**——改法 / 落点 / 用例已备好；候选是否参与组状态机属语义决策，需 owner 拍板。
- **风险**：中；候选参与判定会使整组误判 failed。

### TD-031 新卡 easy 最小间隔

- **现状（已回读核实）**：`srs.ts` `DAY = 24*3600*1000`（基线 `:23`）、`WINDOW_MS = 96h`（`:25`）、`ALPHA = 0.5`（`:27`）、`SYNC_TOL = 0.15`（`:29`）、`schedule(card, rating, now, gInterval)`（`:203` 起）；`c.reps` 在 `:215` 已 `+=1`。EASY 分支（基线 `:229-234`）：`c.interval = c.reps <= 1 && gInterval ? Math.round(gInterval * 0.5) : Math.round(c.interval * c.ease * 1.3)`；新卡 `interval=0` 且 `gInterval=null` 时 easy 得 `0`。GOOD 分支（基线 `:235-244`）新卡：`gInterval ? clamp(Math.round(gInterval*0.5), DAY, gInterval) : DAY`；组同步在 `:248-251`（`c.status === REVIEW && gInterval`，`dev = |interval - gInterval|/gInterval > SYNC_TOL(0.15)` 时 `interval = Round(interval + (gInterval - interval) * ALPHA(0.5))`）。
- **建议默认值（可拍板）**：新卡 easy 最小间隔定为 **`DAY`（1 天 = 86,400,000 ms）**。
- **具体改法（写死一种）**：EASY 分支改为——

  ```ts
  case RATINGS.EASY:
    c.interval =
      c.reps <= 1
        ? (gInterval ? Math.max(DAY, Math.round(gInterval * 0.5)) : DAY)
        : Math.round(c.interval * c.ease * 1.3)
  ```

  说明：新卡判定沿用 `c.reps <= 1`（与 GOOD 分支 `:237` 口径一致，`reps` 在 `:215` 已 +1，首评时 `reps === 1`）；非新卡（`reps > 1`）维持既有 `Math.round(c.interval * c.ease * 1.3)`，**不另设 `interval === 0` 兜底分支**——非新卡 interval 为 0 属历史脏数据，不在本轮调度口径内扩展兜底。
- **组同步副作用（透明提示，写进用例断言与 owner 拍板说明）**：EASY 分支在 `:233` 已置 `status = REVIEW`，随后 `:248-251` 组同步必然参与最终间隔；带 `gInterval` 时断言必须以**组同步后**的 `interval` 为准，不能按 EASY 公式预同步值直接断言。组同步公式：`dev = |interval - gInterval|/gInterval > SYNC_TOL(0.15)` 时 `interval = Round(interval + (gInterval - interval) * ALPHA(0.5))`。
- **回归测试用例（落 `web/test/learningSrs.test.ts`）**：
  1. 独立卡 `gInterval=null`、`interval=0` 评 easy → 无组同步，`interval === DAY`、`due = now + DAY`、`status === 'review'`（保持不变）；
  2. `gInterval = 12h`（43,200,000 ms）：预同步 `max(DAY, 6h) = 1d`；`dev=1.0 > 0.15`，post 同步 = `Round(86,400,000 + (43,200,000-86,400,000)*0.5) = 64,800,000 ms（18h）`。断言：`interval === 64,800,000`（或区间双保险：`gInterval < interval < DAY`，且向 12h 组主间隔靠拢，比预同步 1d 更靠近 `gInterval`）；**不再断言「不低于 DAY」**（组同步后低于 DAY 属既有组同步口径，与既有 GOOD 测试 `:91-95` 只断言区间、不锁精确值的口径一致）；
  3. `gInterval = 4d`（345,600,000 ms）：预同步 `max(DAY, 2d) = 2d`；`dev=0.5 > 0.15`，post 同步 = `Round(172,800,000 + (345,600,000-172,800,000)*0.5) = 259,200,000 ms（3d）`。断言：`interval === 259,200,000`（或区间双保险：`gInterval/2 < interval < gInterval`，且向 4d 靠拢）；**不再断言「取 2d」**；
  4. 旧行为 0ms 间隔的回归断言不再出现。
- **可选下限方案（仅 owner 拍板时选择，默认不采用）**：组内存在较小 `gInterval`（如 12h）时，组同步阶段会把新卡预同步的 1d 最小间隔部分向 `gInterval` 拉低（12h 组拉到 18h）。若 owner 要求「任何情况下最终间隔也 ≥1d」，还需在组同步后加 `Math.max(DAY, …)` 下限。**默认建议值只改 EASY 分支、不动组同步**；是否再加组同步后下限，须 owner 拍板时一并选择，施工者不得自行二选一。
- **能否闭环**：**部分闭环（需 owner 拍语义；拍板后编码 + 单测可沙箱闭环）**——最小间隔语义属调度策略决策，需 owner 拍板；拍板后编码与单测可沙箱闭环。
- **风险**：中；当前不写「已通过」。

---

## 7. 分支 / PR / 多 Agent 闭环

### 7.1 上游 PR 链（现状核对）

- 上游 `cjq1235/dschat-byok` 六个 OPEN PR：**#4 docs、#5 R1、#6 R3、#7 R2、#8 R4、#9 R5**；合并顺序 `#4 → #5 → #6 → #7 → #8 → #9`（叠分支依据：`pr-body-r3.md` / `pr-body-r2.md` / `pr-body-r4.md` / `pr-body-r5.md` 依赖说明）。
- 推送路径：功能分支只推 fork `ki0p-ec/dschat-byok`，向上游 `main` 提 PR；**不直推 origin main、不自行 merge**（handoff §19、§12.6）。

### 7.2 本轮文档与代码 cleanup 分工

- **文档**：本方案及后续文档更新走主 checkout docs 分支 `docs/solidify-cards-export-plan`（`b13f483`），更新 PR #4；本轮不新开文档 PR。
- **handoff 台账指向消歧**：cleanup 落地时的 handoff 文档更新以**主 checkout docs 分支** `chat-app/docs/handoff.md` 为准；`wt-r5/docs/handoff.md` 是 R5 工作树副本（内容更长），**本轮只改主台账 `chat-app/docs/handoff.md`**，`wt-r5` 副本不在本轮 cleanup 单独手改，随 cleanup 分支 rebase / 合并自然对齐；如施工时确需同步副本，须在记录中说明原因，避免两份台账分叉。C7a / C7b 引用的 `docs/handoff.md` 均指主台账。
- **`AGENTS.md` 同步策略（K3）**：cleanup 代码分支修改 `wt-r5/AGENTS.md:7`（随 cleanup PR 进入）；主 checkout `chat-app/AGENTS.md` 的同句修正由 docs 分支另行同步，不在 wt-r5 副本重复改，与 handoff 同策略。
- **代码 cleanup**：待本方案 owner 审阅通过后，另立 cleanup 分支叠 #9 head `78dd339`；PR 基于 fork 提交，审核通过后由 owner 合并。本轮**不开分支、不提交、不 push、不出 APK**。
- **多 Agent 闭环**：cleanup 实现由独立执行 Agent 完成；独立审核 Agent 复跑门禁、回读源码与探针证据；打回则修改后复审，循环至审核通过。执行者不得自报门禁通过，结论以审核 Agent 实跑 / 亲看为准（AGENTS.md §4；执行计划 §12）。

### 7.3 叠放冲突提示

- R1 / R3 都改 `CardsPanel.tsx`（CardFace 渲染区 / 导出按钮区）；cleanup 改动集中在 `CardsPanel.tsx` `useCardImages` hook（基线 `:361-391`）与 `cardImagePlaceholder` 分支块（基线 `:408-416`，占位 div `:414`），rebase 时以 #9 head 为准核对未覆盖 R1/R3/R5 既有渲染与导出区。
- `apkgMapping.ts` 为 R3/R5 叠放文件，C5 转义函数落点避免改动调度 / revlog / media 既有口径。

---

## 8. 验收门禁（cleanup PR 落地时可执行、可证伪）

### 8.1 Web 四门禁（`wt-r5` 基线，cleanup 分支复跑，退出码须为 0）

| 门禁 | 命令 | 通过口径（动态基线，K3） |
|---|---|---|
| 类型 | `pnpm type`（`tsc -p tsconfig.json`） | 0 类型错误 |
| 检查 | `pnpm lint`（oxlint） | 0 warning / 0 error |
| 单测 | `pnpm test`（package.json 脚本：`node --import "${TSX_LOADER:-…tsx/dist/loader.mjs}" --test test/*.test.ts`；建议显式 `--test-reporter=tap`，解析 TAP `# pass (\d+)` / `# fail (\d+)` 汇总行取基线计数） | **动态基线**：`fail === 0` 且 `pass === baselinePass + addedTestCount`（`addedTestCount > 0`，逐文件 `test()` 计数与 pass 差值双对账）；既有断言无删除 / 弱化；基线计数记入 `work/cleanup-evidence/cleanup-test-baseline.json` |
| 构建 | `pnpm build`（rspack + licenses 归集） | 退出 0；许可证随产物分发 |

> 门禁通过口径不写死历史 390 / 260 数字；历史实测值仅作背景引用（§1.3 第 5 条）。

### 8.2 探针与截图门禁

- 无头探针复跑退出 0，`probe-report.json` 全 check `ok:true`、`errors: []`；截图落 `work/*-evidence/shots/`。
- 两视口截图亲看：**390×844** 与 **1280×800**；
  - **C1/K1**：
    - 反向置灰帧：`reviewing` / `revising` / `generating` 在途帧，以及 `error` / `stopped` 空正文 / `pending` 态置灰帧；
    - 正向 E2E：正常完成回复（`done` 且有文本）→ 点击 SVG 入口 → 管线放行启动（job `generating`）→ 受控回复完成 → 落 `done` 插画 → 成卡链路可用（假流 SSE 夹具 + 受控模型回复，不依赖真模型 Key；沙箱功能闭环，出图质量人审）；
    - 正向帧：`stopped` 有正文消息入口可点击；反向帧：空内容 `done` / `stopped` 不可点；
    - 核查：取消在途 job 按钮仍可点。
  - **C2**：占位文案帧（两语 / 两视口）；
  - **D2**：提示词改动后随真模型回归观察深色主题白底。
- 探针纪律：种子 / 配置 / 只读断言用 `page.evaluate`；成卡 / 导出 / 取消等关键链路走真实 locator 事件；无 `el.click()` 冒充、无 CDP 脚本假交互（R1 §4、R2 §4、R4 §6 复核口径）。

### 8.3 APK 哈希对账

- 壳同步 `sync-web-to-shell.sh` → `verify-shell-web.mjs` 逐文件哈希一致；`verify-android-webview.mjs` 7/7 PASS；`assembleDebug :app:lintDebug` 0 error / 1 既有 Warning（`MainActivity.java:73` SetJavaScriptEnabled，基线既有，本轮 Java 零 diff）。
- 当次 APK size / sha256 与 handoff 记录对账；R5 对账基准为 `wt-r5/deliver/chat-app-debug.apk`（与 `wt-r5/docs/handoff.md:48` 一致），主 checkout `chat-app/deliver/` 旧包不参与 R5 对账（C7a 口径）；APK 为 gitignored 构建产物，不进 Git；哈希仅作当次留痕。

### 8.4 提交卫生扫描（K3 强化）

- 无真实 API Key / Bearer 长令牌 / 私人路径 / 私人正文入库；`sk-`（≥16）、`Authorization`、`card-secret` / `session-secret` 等脱敏 token 扫描为空。
- **入库方式**：严禁 `git add .` / `git add -A`，只能按显式文件清单 `git add <具体路径>`。
- **永不入库路径**：`web/.github/workflows/pages.yml`（`chat-app` 下未跟踪 `.github`）；`wt-r1/work/r1-evidence/r1-roundtrip.zip`。
- 无未跟踪二进制 / 草稿 SVG / 往返 zip / 日志入库（C7c 规则 + `git status --short` 复核）；无 sourcemap / 重复条目入 `assets/web/`。
- 不提交 `work/*-evidence/` 二进制产物；脱敏 expect JSON / 截图 / 汇总报告保留入库。
- 提交前 `git status --short` 复核：无上述两个永不入库路径、无未跟踪二进制 / 草稿，方可提交。

### 8.5 文档门禁

- 本方案九节齐全；C1–C7、K2、K3、D1–D3、U1–U8、TD-030/031、维持不做清单逐条覆盖；ADR 追溯编号可回读；实测差异已在 §1.3 标注。
- 文档 PR #4 不含产品代码改动；台账条目（C7d）状态如实，不写「已闭环」。
- 三档标注一致性：§2 总览表「能否闭环」列、各条目正文标注、§1.4 统计清单三者编号与数量一致（13 / 4 / 9，合计 26）。

---

## 9. 维持不做清单（防范围蔓延，复述执行计划 §10 与 spec §5）

本轮 cleanup 及后续增量均**不得**擅自纳入以下项；任何一项要做，须先提 owner 拍板：

1. **CSV 导出契约不变**：UTF-8、逗号分隔、无表头、三列 Front / Back / Tags，Tags 空格分隔；apkg 为并存格式（ADR-012 决策 4）。
2. **不动半自动 / 自动判定规则**：门槛、候选分型、digestRound / gradeSingle 语义不改；手动卡 AI 调用次数保持 0。
3. **不动 `visualRegistry` / `VIEW_KINDS`**：`raw-svg` 不进 chat 侧视图注册表（执行计划 §2.1）。
4. **不给 `xlink:href` 加禁**：内部 `<use xlink:href="#id">` 维持可用，外链 / javascript 由首道守卫 + DOMPurify URI 校验双保险。
5. **不做 PNG 转换 / 兜底管线**：图片链路 IDB blob → objectURL，无 canvas / PNG 管线。
6. **不做组件层 jsdom 单测**：组件渲染走无头探针；纯函数 / 端口夹具单测（TD-001 边界不变）。
7. **不引入 genanki / genanki-js / JSZip 新依赖**：apkg 自写生成器，仅 sql.js 锁版本懒加载，ZIP 复用既有 `zipWriter.ts`。
8. **不用 Mermaid 替代 SVG**：教学图解走受控裸 SVG 双层防线；Mermaid 仅备忘中保留给流程 / 关系图场景（U4）。
9. **不做 legacy2 / latest apkg 格式**（zstd + protobuf）；不做 FSRS 调度核升级，维持 SM-2。
10. **vision 看图成卡（R6）、模型主动建议出图**：批准前不动代码。
11. **不做后端 / 账号 / 云同步 / 推送 / 服务端留存**（ADR-002）；不做原生桌面 / iOS 壳。
12. **壳 `saveBinaryFile` 桥、sql-asm 后备、后台原生 SSE、无头模拟器**：按 U1 / U2 / U7 / U8 分层触发条件推进，本轮不预批。
13. **TD-030 / TD-031 修复代码未获拍板前不进 cleanup PR**：两项旧债的改法与用例虽已备好（§6），owner 勾选批准前不得默认顺手改；批准后另立增量或并入后续批次，防范围蔓延。

---

## 附 A：锚点对照表（K2 Step 0 脚本清单来源）

> 说明：`pre` 锚点为基线 `78dd339` 已存在、开工前必须命中；`post` 锚点为本轮 cleanup 新增或变更的符号 / 文案，仅在 `--phase=post` 阶段检查。阶段类别：**持久 pre**（两阶段都复核）、**pre-only**（仅 pre 阶段复核，post 跳过，替换映射见 A.1）、**post**（仅 post 阶段检查）。路径按 §3 K2 契约的 `resolveTarget` 解析：不带前缀者相对 `cleanupRoot`（基线即 `wt-r5` 检出根）；仅 3 个台账 / 文档带 `chat-app/` 前缀，解析到主 checkout。所有持久 pre / pre-only 锚点已在双检出基线（`wt-r5` 与主 checkout `chat-app`）按 `resolveTarget` 规则逐条用 Node 实测核对。锚点匹配方式：未标注者为 `literal`（`content.includes(str)`）；标注 `regex` 者为 `new RegExp(pattern, 'm').test(content)`（行首锚定用于旧规则行这类子串仍残留在新行内的情形；多行 JSX 块用块匹配正则；正则只用 JS 合法写法，无 POSIX 字符类）。

| 文件（仓库相对路径） | 阶段类别 | pre 锚点（精确符号 / 字符串 / 正则） | post 锚点（新增 / 变更） |
|---|---|---|---|
| `web/src/components/messages/MessageList.tsx` | 持久 pre | `busy={streaming}`；`streaming={streaming && index === lastIndex}` | — |
| `web/src/components/messages/AssistantMessage.tsx` | 持久 pre | `onGenerateSvg`；`svgJobs.start`；`SvgIllustrationEntryButton`；`responseText`；`busy` prop 解构（其他按钮仍消费 `busy`） | `useSvgJob` 新调用点；`canStartSvgJob` 调用；`svgEntryRule` import |
| `web/src/components/messages/AssistantMessage.tsx` | pre-only | `SvgIllustrationEntryButton` 单行 `disabled={busy}`（`:274`，regex 行锚定 `^\s*<SvgIllustrationEntryButton disabled=\{busy\}`，`m` 标志）；`<SvgIllustrationCard>` 多行传参块内的 `disabled={busy}`（`:219`，regex 块匹配 `<SvgIllustrationCard[\s\S]{0,200}?disabled=\{busy\}`，标签 `:213`） | 两处 `disabled` 改为 `!canStartSvgJob(input, job)`（或等价规则结果） |
| `web/src/components/learning/SvgIllustrationCard.tsx` | 持久 pre | `resolveStatus`；`useSvgJob`；`startFresh`；`svgJobs.abort` | `canStartSvgJob` 判定结果传入重生成 / 删除 / 重试按钮 |
| `web/src/services/chat/svgEntryRule.ts` | post | —（基线不存在，post 阶段新增文件） | 文件存在；导出 `inFlightSvgJob`；`hasUsableSvgReply`；`canStartSvgJob` |
| `web/src/services/chat/svgJobStore.ts` | 持久 pre | `start`（`const start`）；`useSvgJob`；`jobs.delete` | — |
| `web/src/services/chat/svgJobTypes.ts` | 持久 pre | `SvgJobStatus`；`SvgFailReason`；`provider_error` | — |
| `web/src/services/chat/types.ts` | 持久 pre | `ReplyStatus` | — |
| `web/src/services/chat/store.ts` | 持久 pre | `createReply`；`continueReply`；`retryUpload`；`settleInterrupted`；`digestSettledReply` | — |
| `web/src/services/chat/reply.ts` | 持久 pre | `applyEvent`；`settleReply`；`getReplyText`；`isUsableReply` | — |
| `web/src/learning/services/cardEligibility.ts` | 持久 pre | `eligibleForCard`；`EligibilityInput` | — |
| `web/src/components/learning/CardsPanel.tsx` | 持久 pre | `useCardImages`；`CardFace`；`cardImagePlaceholder`；`loadStoredFile` | — |
| `web/src/learning/storage/serviceRoot.ts` | 持久 pre | `loadImageRef` | — |
| `web/src/learning/services/apkg/apkgMapping.ts` | 持久 pre | `mapCardsToApkg`；`buildClozeText`；`stripHtml` | `escapeAnkiField` 导出；front 转义落点 |
| `web/src/learning/services/apkg/apkgSchedule.ts` | 持久 pre | `mapCardScheduling` | — |
| `web/src/learning/services/groupMachine.ts` | 持久 pre | `activeCards`；`missingCardIds`；`evaluateRound`；`applyRoundResult` | —（TD-030 候选排除，拍板后再加） |
| `web/src/learning/services/srs.ts` | 持久 pre | `DAY`；`WINDOW_MS`；`schedule`（`export function schedule`） | —（TD-031 easy 最小间隔，拍板后再加） |
| `web/src/learning/services/cardService.ts` | 持久 pre | `hashContent`；`evaluateRound` / `activeCards` 调用 | — |
| `web/src/learning/services/cardIdempotency.ts` | 持久 pre | `fnv1a32`；`normalizeFingerprintText`；`hashContent` | — |
| `web/src/learning/ports/cardPort.ts` | 持久 pre | `CardStatus`；`candidate` | — |
| `web/src/services/chat/svgPrompt.ts` | 持久 pre | `buildSvgGeneratePrompt` | — |
| `web/src/learning/services/cardPolicy.ts` | 持久 pre | `candidate`（策略位） | — |
| `web/src/i18n/zh.ts` | 持久 pre | 文件存在；既有 i18n 键集合保留 | C2 占位文案新键 |
| `web/src/i18n/en.ts` | 持久 pre | 文件存在；既有 i18n 键集合保留 | C2 占位文案新键 |
| `.gitignore` | 持久 pre | `*.log`（regex 行锚定 `^\*\.log$`，`m` 标志） | 泛化规则 `*.apkg` / `*.apk` / `*.zip` |
| `.gitignore` | pre-only | 正向规则行 `work/apkg-probe/*.apkg`（regex 行首锚定 `^work/apkg-probe/\*\.apkg$`，`m` 标志；不用裸子串匹配，避免残留于否定行内误命中） | 否定行 `!work/apkg-probe/*.apkg`（regex `^!work/apkg-probe/\*\.apkg$`，`m` 标志），位于泛化规则之后 |
| `docs/handoff.md` | 持久 pre | `77c66d531aa851bacd7d62e45dcea2156782804560c19263d3b3993d606789be` | — |
| `docs/review/r5-implementation-notes.md` | 持久 pre | `2,637,708` | — |
| `chat-app/docs/tech-debt.md` | 持久 pre | `TD-030`；`TD-031` | backText 转义边界条目；front 指纹重复边界条目 |
| `chat-app/docs/2026-12-29-cards-export-svg-spec.md` | 持久 pre | 标题 `# 学习域成卡与导出增强 Spec（2026-12-29）`；小节 `### 3.4 F4 SVG 生成与成卡` | `provider_error` 表外码口径条目 |
| `chat-app/docs/handoff.md` | 持久 pre | literal `Android 静态 / assemble / lint`（主台账 `:48` 现有表行） | R5 净重建包 size / sha256 补登条目；`provider_error` 口径条目 |
| `work/r4-real-model.mjs` | pre-only | `summary.json`（基线 `:275` `fs.writeFileSync(...'summary.json')` 字面量） | `summary-round{n}.json` 落盘规则（post 锚点用字面量 `summary-round`；脚本内勿对 `{n}` 按正则元字符转义处理，匹配字面量前缀即可） |
| `work/verify-cleanup-anchors.mjs` | post | —（基线不存在） | 文件存在；`--phase=pre` / `--phase=post` CLI；持久 pre / pre-only / post 三组清单结构 |
| `AGENTS.md`（cleanup 检出根副本） | pre-only | 旧句锚点 `Web 单测当前 260 项`（literal 子串） | 新文案锚点 `Web 单测数量以当次`（post） |
| `web/test/learningCardImages.test.ts` | 持久 pre | 文件存在 | 空 blob / 换卡重置用例 |
| `web/test/learningApkgMapping.test.ts` | 持久 pre | 文件存在 | front 转义正反例 + cloze 槽位用例 |
| `web/test/learningGroupMachine.test.ts` | 持久 pre | 文件存在 | candidate 排除用例（TD-030 拍板后） |
| `web/test/learningSrs.test.ts` | 持久 pre | 文件存在 | easy 最小间隔用例（TD-031 拍板后） |
| `web/test/svgEntryRule.test.ts` | post | —（基线不存在） | 文件存在；C1.7 矩阵全用例 |

### A.1 pre-only → post 替换映射表

| # | 文件 | pre-only 旧锚点（基线） | post 新锚点（本轮替换后） | 触发条目 |
|---|---|---|---|---|
| 1 | `web/src/components/messages/AssistantMessage.tsx` | `SvgIllustrationEntryButton` 行 `disabled={busy}`（`:274`） | `disabled={!canStartSvgJob(input, job)}` | K1 / C1.6 |
| 2 | `web/src/components/messages/AssistantMessage.tsx` | `<SvgIllustrationCard>` 传参块 `disabled={busy}`（`:219`） | `disabled={!canStartSvgJob(input, job)}`（或等价规则结果） | K1 / C1.6 |
| 3 | `.gitignore`（cleanupRoot 相对路径） | 正向规则 `work/apkg-probe/*.apkg`（行首正则） | 否定行 `!work/apkg-probe/*.apkg`（行首正则），位于泛化规则之后 | C7c |
| 4 | `work/r4-real-model.mjs`（cleanupRoot 相对路径） | 单文件 `summary.json` 写目标（`:275`） | `summary-round{n}.json` 按轮落盘（字面量 `summary-round`） | C6 |
| 5 | `AGENTS.md`（cleanup 检出根副本） | 旧句 `Web 单测当前 260 项` | 新句 `Web 单测数量以当次 … 实测 N 项，fail 0` | K3 |

> 表内不带前缀的路径均相对 `cleanupRoot`（基线即 `wt-r5` 检出根 `78dd339`）；`chat-app/` 前缀条目解析到主 checkout docs 分支，规则见 §3 K2 `resolveTarget`。
---

## 附：本方案核对过的关键路径清单

**审核报告**
- `wt-r1/docs/review/r1-independent-review.md`（N1–N4）
- `wt-r2/docs/review/r2-independent-review.md`（N1–N10；10.7 状态表；残留 N9 / N10）
- `wt-r4/docs/review/r4-independent-review.md`（N1–N5）
- `wt-r5/docs/review/r5-independent-review.md`（N1–N7；R2.2–R2.8 收口与 R2.8 残余）

**约束与决策**
- `chat-app/AGENTS.md`
- `chat-app/docs/decisions.md`（ADR-002 / 004 / 005 / 011 / 012）
- `chat-app/docs/tech-debt.md`（TD-001 / 004 / 004a / 013 / 030 / 031）
- `chat-app/docs/2026-12-29-cards-export-svg-execution-plan.md`（§2.6 / §3.1 / §3.2 / §3.4 / §9 / §10）
- `chat-app/docs/2026-12-29-cards-export-svg-spec.md`（§3.1 / §5 / §9 决策记录）

**源码落点（wt-r5 实测）**
- `web/src/components/messages/MessageList.tsx`（`:199` UserMessage busy；`:208` streaming；`:209` AssistantMessage busy）
- `web/src/components/messages/AssistantMessage.tsx`（`:107-113` onGenerateSvg；`:274` SvgIllustrationEntryButton）
- `web/src/components/learning/CardsPanel.tsx`（`:361-391` useCardImages；`:367` loadStoredFile；`:371` createObjectURL；`:414` 占位 div，占位分支块 `:408-416`）
- `web/src/components/learning/CardsPanel.module.css`（`:117-125` 120×80 占位）
- `web/src/components/learning/SvgIllustrationCard.tsx:46`（`resolveStatus` 在途判定：`job.status !== 'done' && job.status !== 'failed'`）
- `web/src/learning/services/apkg/apkgMapping.ts`（`:82` stripHtml；`:94` buildClozeText；`:153 / :165 / :179` fields）
- `web/src/learning/services/cardService.ts`（`:585` `hashContent([...])` sourceHash 调用；`:570-571` discriminator 兜底表达式，非 hashContent 调用行）
- `web/src/learning/services/cardIdempotency.ts`（`fnv1a32` / `normalizeFingerprintText` / `hashContent`）
- `web/src/learning/storage/serviceRoot.ts:22`（`loadImageRef`）
- `web/src/services/chat/types.ts:83`（`ReplyStatus` 枚举：`pending | streaming | done | stopped | error`）
- `web/src/services/chat/svgJobTypes.ts:9`（`SvgJobStatus`：`generating | reviewing | revising | done | failed`）；`:20-26`（`SvgFailReason` 失败 reason 联合类型，含 `provider_error` / `aborted`；`:17` 为 `aborted` 条目注释行、`:18` 为 `provider_error` 条目注释行）
- `web/src/services/chat/svgPipeline.ts:196/222/259/265`（`provider_error` 四处）
- `web/src/services/chat/svgJobStore.ts:76-81`（`start` 中既有管线 `controller.abort()` + `jobs.delete(messageId)`）；`:285-290`（`useSvgJob` 快照钩子；在途口径与 `resolveStatus` 一致：非终态三态均属在途）
- `web/src/i18n/zh.ts`、`web/src/i18n/en.ts`
- `wt-r5/.gitignore`（cleanup 基线既有忽略规则实测；主 checkout `chat-app/.gitignore` 为另一副本）
- `shell-android/app/src/main/java/com/selfdeep/chat/MainActivity.java`（`:85-91` saveTextFile；`:149-155` 文本 MIME 白名单）
- `wt-r5/work/r4-real-model.mjs:275`（单 summary.json 覆盖写；脚本 cwd 为仓库根 `wt-r5/`）
- `wt-r5/docs/review/r5-implementation-notes.md:134`（APK 哈希记录：2,637,708 B / `77c66…`）
- `wt-r5/deliver/chat-app-debug.apk`（R5 基线对账包，2,637,708 B / `77c66…`；主 checkout `chat-app/deliver/` 为 12-25 旧包，不参与 R5 对账）
- `wt-r2/docs/review/r2-independent-review.md:390` / `:533`（R2 观察项 `real-2-math-dark-390.png`，图片 `wt-r5/work/r2-evidence/shots/real-2-math-dark-390.png`，`wt-r2/work/r2-evidence/shots/` 存同名副本；勿误查主 checkout）

**文档台账（handoff 指向消歧，见 §7.2）**
- `chat-app/docs/handoff.md`（主 checkout docs 分支主台账，cleanup 落地时以此为准；当前未录 R5 净重建包哈希，C7a 联动补登）
- `wt-r5/docs/handoff.md:48`（R5 工作树副本现状记录 2,637,708 B / `77c66…`；本轮不单独手改，随分支 rebase / 合并对齐）
