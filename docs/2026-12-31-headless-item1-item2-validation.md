# TD-030/031、TD-035 无头 Chromium 验收报告（WSL）

> 日期：2026-12-31/2027-01-01。证据等级：**无头 Chromium（Playwright headless_shell 131）+ IndexedDB 真实 UI 交互**；第 2 项真实模型段另加「真实模型（第三方中转 ai.xbmodel.cn:18443，deepseek-v4.1-flash-1214）」。
> **不得外推为真机验证**，不覆盖华为 WebView 12.1.2.326（Chrome/92）差异；真机复核仍待验证。
> 代码基线：`main` = `b7f8744` + 未提交的第 1、2 项修复；`web/dist` 已用该源码重新构建。

## 1. 环境

- WSL Ubuntu-24.04（WSL1），`/mnt/d/deepchat`；Node v22.24.0、pnpm 11.29.1。
- Playwright 1.49.1（`/tmp/pw/node_modules`），浏览器 `/tmp/pw-browsers/chromium_headless_shell-1148`（headless_shell，Chrome/131）。
- 模型端点：`https://ai.xbmodel.cn:18443`（OpenAI 兼容；应用自行拼 `/v1/chat/completions`，base 不带 `/v1`）。Key 仅运行时注入 localStorage，未落盘/打印/进报告。

## 2. 第 1 项（TD-030 candidate 混组 + TD-031 新卡 easy 零间隔）— PASS 20/20

探针 `work/headless-item1-probe.mjs`，证据 `work/headless-evidence/item1/report.json` + 5 截图。真实 UI 点击四键，IDB 读回断言。

- **单卡四键**：easy→interval 345600000(4d)/review/ease 2.65；hard→86400000(1d)/review；good→86400000(1d)/review；again→600000(10min)/learning/lapses+1/ease 2.3。`due=updatedAt+interval`、history 各 1 条，全部精确命中。
- **TD-030 组混 candidate**：组 cardIds=[c1,c2,cand1] 评「认识」→ `state='passed'`；c1/c2 按组间隔收敛调度（1512000000=17.5d，精确推导值）；**cand1 全字段原样**（candidate/interval 0/history 空），候选页签仍可见。修复前该组会被判 failed。
- **组失败路径**：评「忘记」→ failedRounds+1、active 卡 learning/10min，组回 reviewing。
- **组主间隔排除软删**：active 中位数 25d（若计软删 20d 卡会得污染值），实测 c5=25d、c6=62.5d 精确命中；软删卡未被调度。
- 全候选组 UI 不可达（candidate 不进 dueCards），语义由 `web/test/learningGroupMachine.test.ts` 单测覆盖。

## 3. 第 2 项（TD-035 SVG 审查循环治理）— 机制 PASS，真实模型放行率 0/20（网关截断所致）

探针 `work/headless-item2-probe.mjs`，证据 `work/headless-evidence/item2/report.json`、`report-round2.json` + 截图。

- **XSS（假 SSE 确定性场景）PASS**：恶意稿（`<script>`+`onload`）被机器池拦下重画（gen=2/review=1，machinePoolLeft 3→2），高频采样 marker 未入 DOM，终态无 script/SMIL/on*/外链。
- **failInfo 机制 PASS**：`machine_rejected_exhausted`（stage=parse）样本落盘 failInfo 字段齐全、≤4KB、无草稿 svg、issues 非空可归因。
- **真实模型 5 样本 × 4 轮（含手动重试，25 次样本级尝试）：首轮放行 0/20、三轮放行 0/20**。失败分布：`provider_error` ≈19/20（SSE 流 ~50–190KB 处无 `[DONE]` 截断或 NUL 填充尾，HTTP 200）；`machine_rejected_exhausted` 1–2/20（模型输出散文非纯 SVG）。
- **归因判定**：页面内原生 fetch A/B + curl 对照证明截断在 `ai.xbmodel.cn:18443` 网关传输层（curl 6/6 完整、浏览器 fetch 间歇截断，thinking 参数有无无关）；**非 TD-035 治理逻辑缺陷**。provider_error 按设计不落 failInfo（源码既定行为）。

## 4. 结论与待办

- 第 1 项：无头 Chromium 证据可视为功能闭环；真机四键/组复习复核仍「待验证」（尤其组 UI 在真机上的手感与华为 WebView 差异）。
- 第 2 项：治理机制（机器池/审查池分账、failInfo、XSS 双防线）在无头环境闭环；**放行率指标需换 DeepSeek 官方端点（api.deepseek.com）重测**或对 provider_error 加自动重试（产品决策）后才有信号；真机 5 样本验收仍「待验证」。
- 全程未 commit/push；探针与证据均在 `work/`（不进运行时产物）。

## 5. 追加：官方端点重测 + 截断根因定位（2026-12-31 深夜）

- **官方端点重测**：`api.deepseek.com` + `deepseek-flash`，探针新增 `ITEM2_BASE`/`ITEM2_MODEL` 环境变量（`work/headless-item2-probe.mjs:48-49`）。证据 `work/headless-evidence/item2/report-official.json`。结果：**首轮 0/5、三轮 0/5，与网关轮持平**；provider_error 仍大量出现（9 次真实请求 5 次 `hasDone=false`，截断点 461–672KB，完整流 634KB–1.03MB）。XSS 样本仍全拦；failInfo 仅 s4-bio 有效（`machine_rejected_exhausted`，模型输出纯散文）。
- **根因实锤（WSL1 环境问题，非应用/服务端缺陷）**：同一 headless_shell 内裸 `page.evaluate(fetch)` 复现——3 次同 prompt 流式请求，Node `fetch` 3/3 完整（~650–900KB，`[DONE]` 齐），curl 1/1 完整（3.55MB/25.6s），**Chromium 仅 1/3 完整，2/3 尾部 NUL 填充或半截 JSON 无 `[DONE]`**。`--disable-http2` 无效；完整 `chromium-1148/chrome` 在 WSL1 直接 SIGTRAP 无法启动。即 **WSL1 + headless_shell 的网络/渲染进程组合会截断长 SSE 流**，旧网关轮的「网关截断」归因需修正为同一环境根因。
- **影响与后续**：放行率指标在本 WSL 无头环境无法取信号；待选方案：① Windows 侧 Playwright 重跑探针（node v24.19.0 已在 Windows 可用，需下载 Windows chromium ~450MB，D 盘余量 ~3.5GB）；② 真机 probe 验收；③ Node 管线级 harness 近似放行率（不覆盖真实 WebView 网络栈）。

## 6. 追加：Windows 侧探针重跑（2026-12-31，最终口径）

- **环境**：Windows node v24.19.0 + playwright 1.49.1 + chromium-1148 完整版（`D:\pw-win` 仓库外；fnm npm 损坏改用 corepack pnpm；浏览器走 npmmirror）。探针 `_lib.mjs`/`headless-item2-probe.mjs` 仅做 `fileURLToPath` 跨平台兼容。证据 `work/headless-evidence/item2/report-windows.json`。
- **SSE 截断归零**：15/15 真实请求 `200 + hasDone`，provider_error 0（WSL 基线 4–5/5）。**确认截断为 WSL1 环境缺陷，与 API/模型/应用无关**。
- **真实放行率 0/5（首轮/三轮均 0）**，但失败性质改变：全部 `machine_rejected_exhausted`（stage=parse/markup），failInfo 归因 5/5。根因：`deepseek-flash` 每稿输出「以下是根据你的讲解要点生成的教学 SVG 图解……」等**散文包裹**，机器 parse 要求纯 `<svg>…</svg>` 闭合源码；fixHints 未能收敛；s3 另有 1 稿命中安全禁用模式。XSS 假 SSE 场景仍 PASS。
- **结论**：TD-035 治理机制（池分账/failInfo/XSS）在真实模型下全部正确归因；放行率瓶颈从「传输截断」转为「模型散文包裹不合规」。待办：散文剥离/提取治理规则（产品决策）或换模型重测。

## 7. 追加：散文提取治理 + Windows 复测 r2（2026-01-01）

- **治理改动**：`svgPrompt.ts` 新增 `extractSvgBlock`——模型输出含散文/围栏包裹时提取首个完整 `<svg>…</svg>` 块再走原有全部检查（安全不变：提取后仍过机器审查+安全守卫+DOMPurify）；单测纳入 `svgLoopPure.test.ts`，全量 **497/497**、type/lint 0，`web/dist` 已重建。
- **Windows 复测**（`report-windows-r2.json`，官方端点 deepseek-flash）：provider_error 仍 0；首轮/三轮放行率 **仍 0/5**，但失败性质再变——散文包裹已被提取消化，现存拒绝全部是**真实审查/探针判定**：s1/s2 probe 阶段文本叠字/越界、s3/s4 markup 命中安全禁用模式（animate/style/外链等）、s5 最小字号 8.3px<10px。failInfo 归因 5/5，XSS PASS。
- **结论修正**：TD-035 治理机制（提取/池分账/failInfo/安全拦截）在真实模型下全部按设计工作；放行率瓶颈已收敛为 **deepseek-flash 的 SVG 内容质量**（布局重叠、禁用模式、字号），属模型能力边界而非治理缺陷。验收口径 ≥3/5 在当前模型下不可达，需 Owner 决策：接受现状（审查循环默认开但产出率低）、换更强模型、或放宽 probe 阈值。
- **真机**：probe APK（含全部改动）已装到华为 LIO-AN00m（Android 10 / WebView 12.1.2.326），CDP 通道已验证，真机验收进行中。

## 8. 追加：华为真机验收（2026-01-01，LIO-AN00m / Android 10 / WebView 12.1.2.326）

probe APK（含 TD-030~035 全部改动）经 `pnpm build` → `sync-web-to-shell.sh` → `assembleProbe` 构建安装，CDP（`work/cdp-eval.mjs`）驱动验收。证据 `work/device-evidence-2026-01-01/`（report.md/json、apkg 文件与解包、AnkiDroid collection、截图）。

- **TD-034 PASS**：wasm XHR→wasmBinary 加载成功；`.apkg` 导出成功并真实落盘 `/sdcard/Download/deepchat-cards-20261231.apkg`（90554B，MediaStore id=183801）；解包合法（collection.anki2 + 2 SVG 媒体）。
- **TD-035 机制 PASS**：3 真实模型任务全部 `machine_rejected_exhausted`（probe 越界/叠字、markup 安全禁用模式——XSS 拦截生效），provider_error=0，failInfo 持久化 IDB；放行率瓶颈=模型内容质量，与无头结论一致。
- **TD-030/031 PASS**：四键实测 again→learning/10min、hard→1d、good→1d、easy→4d，调度字段全对；混组候选场景未覆盖（卡 groupId 全 null）。
- **TD-032 PASS**：apkg flds 转义正确（0 裸 `<>`、`<img src="media_N.svg">` 原样）；AnkiDroid 实机导入成功（52 笔记/69 卡 "DeepChat" 牌组，卡背渲染正常）。
- **TD-004a PASS（宽松）**：HOME 32s 后回前台回复完整；后台 CDP 挂起属 WebView 正常行为。
- 副作用：AnkiDroid 新增 "DeepChat" 牌组（如需清理手动删）；4 张卡被评分推进调度；`svg:loop` 开关已恢复原值 false。
- tech-debt.md 已同步：TD-004a/031/032/034 闭环，TD-030 部分闭环（混组候选待验），TD-035 机制闭环待 Owner 决策放行率口径。
