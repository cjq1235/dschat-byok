# 维护者交接与当前状态

> 最后核对：2026-12-26（v0.2.7 收尾）。
> 本文件是本地开发与真机回归的当前状态入口；公开 Release 仍为 v0.2.4。历史过程见 `docs/progress.md`，验收判据见 `docs/device-test-plan.md`。

## 1. 一句话结论

学习工作区与记忆卡片集中交互修复已在 v0.2.7 候选 APK 上完成真机复验；225 项前端单测和生产构建通过，Android 文本导出已落盘，修正版 Anki CSV 在 AnkiDroid 中真实导入 4/4。当前结论只覆盖第 3、4 节列出的场景，**不代表全应用 P0 或公开 Release 验收完成**。

## 2. Git 与交付状态

- 当前分支：`main`；本轮开始前基线为 `124cd3d`。v0.2.7 修复的准确收尾提交以 `git log` 为准，不在文档中绑定瞬态工作区状态。
- 本轮源码变更覆盖：候选与复习交互、管理卡编辑和自动刷新、Android 文本导出桥、Anki CSV 无表头修复及相应回归测试。
- 用户已授权本地提交本轮修复；未授权 push、创建 PR 或继续开发其他新功能。
- `work/device-validation/` 是本地证据目录，原始截图、XML 和导出正文不随源码一并公开提交。
- `deliver/` 被 `.gitignore` 排除，APK 不会随 Git 提交传递。交接 APK 时应单独提供文件，并同时核对第 4 节 SHA-256。

仅克隆公开仓库不会得到本机 APK 与原始真机证据；共享时必须区分源码提交、脱敏报告和受控原始证据。

> 2026-12-26 更新：本轮已收口——PR1（v0.2.2）、PR2（学习工作区，仅含同事 fork 提交 `ec22ff6`）、PR3（本机后续两个 commit）先后合入 `main`（`bacb548`）。教训：同名分支曾分叉于 `ki0p-ec` fork 与 `origin` 两处，PR 只合入了 fork 侧 head，造成本机提交短暂"缺失"；已通过补 PR 补齐。今后约定：功能分支只推 `origin`，fork 仅用于接收外部 PR。

## 3. 当前进度，按证据层级划分

| 项目 | 状态 | 可以继续依赖的结论 |
|---|---|---|
| 记忆卡片集中交互修复 | 本轮真机通过 | 候选操作区、textarea 自动撑高、Markdown 预览、管理编辑、复习 sticky 评分均已用真实 ADB 触控复验 |
| 待复习自动刷新 | 本轮真机通过 | 30 秒刷新及 10 分钟到期卡自动回到复习队列，未重复调度 |
| 前端类型 / lint / 单测 / 构建 | 已完成 | v0.2.7 收尾新鲜复跑：type 通过；lint 0/0；**225 通过、0 失败**；生产构建成功 |
| Android 静态 / assemble / lint | 已完成 | 284/284 资产与许可证检查通过；静态 **7 通过、0 失败**；`assembleDebug` / `lintDebug` 成功。lint 为 0 错误、1 个 WebView JavaScript 既有警告，不写成 0 警告 |
| v0.2.7 候选 APK | 已构建并安装 | 版本、大小和 SHA-256 见第 4 节；覆盖安装未卸载、未清数据 |
| Android JSON / Markdown / CSV 导出 | 本轮真机通过 | 三种格式真实落盘 Downloads；均排除回收站卡片 |
| AnkiDroid 真实导入 | 修复后通过 | 首版表头缺陷已按 RED→GREEN 修复；修正版找到 4 条、导入 4 条，字段和 Tags 逐张核对 |
| 测试数据清理 | 已核对范围 | 五个测试会话永久删除；正式卡 0；五张测试卡在回收站；九个导出文件与 Anki 隔离牌组已删除 |
| 其他聊天 / ZIP / 存储等全量场景 | 不在本轮通过范围 | 旧版部分结果不能外推为 v0.2.7 全应用验收 |
| 最终报告 | 已完成 | `work/device-validation/2026-12-26-v0.2.7/REPORT.md`；Web、Android 和 Git 检查结果已回填 |

本轮真机证据：`work/device-validation/2026-12-26-v0.2.7/`。旧目录只代表当时版本，不能与本轮结果合并成“全部通过”。

## 4. 当前 0.2.7 候选 APK

- 本地路径：`deliver/chat-app-debug.apk`。
- 包名：`com.selfdeep.chat.debug`。
- versionCode / versionName：`9 / 0.2.7`。
- 大小：2,447,343 字节。
- SHA-256：`4f11aa8be275c077573a0b36af87a309d26ec88fb1fb69108f4e2dcf4419b30c`。
- 覆盖安装后设备版本：9 / 0.2.7，lastUpdateTime 为 2026-12-26 18:10:34。
- 权限模型：未新增存储权限；Android 文本下载桥仅允许本地页面、白名单文件名与 JSON / Markdown / CSV MIME。
- 包内 `assets/web`：最终修复构建同步 284 个文件；许可证清单随包。

该 APK 是本轮真机验收候选包。门禁中的 `assembleDebug` 只验证编译，不替换 `deliver/` 中已安装并复验的候选文件；若产品代码或资产发生变化，必须重新同步、打包、核对哈希并复验，不能沿用本结论。

签名证书指纹不是私钥，可以记录；debug keystore 和口令不能提交到 Git。另一台机器自行生成的新 debug 签名通常不能覆盖升级这台手机上的既有应用。不得为绕过签名而卸载真实应用或清空数据。

## 5. 跨系统职责，避免两位维护者混用环境

### 构建环境

本轮完整构建门禁在 **WSL Ubuntu 24.04** 执行：Node.js 22、pnpm、JDK 17、Android SDK 34。Windows 用于 ADB、UI 转储和 CDP 证据采集。

`work/device-validation/build-apk-in-wsl.sh` 和 `inspect-apk.sh` 含 `/mnt/d/deepchat`、`/opt/android-sdk` 等**当前机器路径**，不是跨平台默认配置。`D:\gaoji\adb.exe` 同样只是当前 Windows 主机的 ADB 路径。另一位维护者应先替换为自己的仓库、SDK 和 ADB 路径，不要原样复制后把路径错误判为产品故障。

这些辅助脚本和原始证据目前也未被 Git 跟踪，仅克隆仓库不会得到它们；接续验收不依赖这些本机脚本，使用下面的通用命令和已共享的仓库脚本即可。若确需交接原始证据，应另行脱敏、打包并说明目录结构。

通用构建顺序如下，在 macOS / Linux / WSL 的 Bash 仓库根目录执行；Windows 维护者推荐使用同一 WSL 流程，或在 PowerShell 中采用 `README.md` 给出的前端等价命令：

```bash
cd web
pnpm install
pnpm type
pnpm lint
pnpm test
pnpm build
cd ..
bash work/sync-web-to-shell.sh
node work/verify-shell-web.mjs
node --test work/verify-android-webview.mjs
bash shell-android/build-apk.sh
```

Android 构建前确认 `JAVA_HOME` 指向 JDK 17，`ANDROID_HOME` 或 `ANDROID_SDK_ROOT` 指向 SDK 34；按项目约定清除代理环境变量。Windows 前端命令的已知 shell 差异及等价写法见 `README.md`，不要把 Unix loader 或 `NODE_ENV=...` 的解析失败写成测试失败。

### 真机环境

当前仅一台华为 LIO-AN00m，Android 10 / API 29。ADB 命令中的设备包名固定为 `com.selfdeep.chat.debug`；不要把独立诊断包 `.probe` 的结果冒充正式 debug 包结果。

同一时刻只由一方操作手机。继续测试前先确认没有另一位维护者或自动化任务正在输入、安装或清理数据。CDP 只读取非敏感状态、网络和异常；界面操作使用真实 ADB 输入，不用 JavaScript `.click()` 冒充真机操作。

## 6. 接手后的继续顺序

1. 阅读本文件第 1–5 节与 `work/device-validation/2026-12-26-v0.2.7/REPORT.md`，先核对候选 APK SHA-256。
2. 区分三类证据：`gate-web.log` / `gate-android.log` 是本地门禁，APK 安装信息是设备状态，截图与 XML 是真实交互证据；不可相互替代。
3. 若产品代码或 Web 资产有变化，重新执行同步、构建、安装和受影响场景的真机复验，不沿用旧哈希或旧截图。
4. 本轮未覆盖的聊天全链路、v4 ZIP 真机往返、存储安全、窄屏、中英文、后台与锁屏仍需按 `docs/device-test-plan.md` 独立验收。
5. 回收站永久清空、Anki 原生挖空、SRS 进度迁移和 Markdown 在 Anki 中的渲染均属于另行产品决策，不在本轮自动扩展范围。
6. 原始证据公开前先脱敏；只提交明确审阅过的源码、测试和文档，不使用 `git add .`。

## 7. 证据与隐私门禁

不要把整个 `work/` 或 `work/device-validation/` 直接 `git add` 后公开推送。原始 `uiautomator` XML、截图和 ZIP 可能含私人会话标题、正文、附件或其他本机信息，即使 API Key 被掩码也不等于可以公开。

共享前应当：

- 只选择必要的脱敏摘要、网络状态、异常类型、版本与哈希；不共享 Key、Authorization、Cookie、完整对话正文或未脱敏 ZIP。
- 将原始私密证据留在受控本地位置，公开仓库只放脱敏报告。
- 不提交 `deliver/`、`deploy/`、`local.properties`、keystore 或本机凭据。
- 不使用 `git add .` 一并收纳无关的本机目录；逐项审阅待提交文件。

## 8. 文档口径

- `README.md` 的 v0.2.4 是当前公开 Release，不与本地 0.2.7 候选冲突，并已链接到本交接入口。
- `docs/progress.md` 是历史流水，最新一条为 2026-12-26 中期记录；旧条目的 APK 哈希和版本只代表当时，不应覆盖本文件的当前候选信息。
- `docs/plan.md` 是阶段路线图，顶部已明确当前状态以本文件为准，不能把历史 ✅ 当作本轮全量验收结论。
- `docs/device-test-plan.md` 是判据与实测回填；方案存在不等于任务已执行，第二轮中期观察不等于完整通过。
- 本文件是当前交接快照。后续每完成一个可验证阶段，应更新第 1、3 节，并保留未通过项和证据边界。

## 9. 历史记录：2026-12-26 13:11 增量交接（乱码排查与当时未提交修复）

> 本节只保留 13:11 时点的排查记录。其中“未提交、未过门禁、未上机”、旧候选版本和授权描述均已被后续工作替代；当前事实以第 1–8 节及 v0.2.7 报告为准。本文件全文已做字节级核对：UTF-8 无损坏、无 BOM；此前 PowerShell 默认编码（GBK）读取 UTF-8 文件造成的乱码显示是采集侧假象，不是文件问题。后续读证据文件一律显式 `Get-Content -Encoding UTF8` 或用编辑器直接打开。

### 9.1 真机乱码问题与修复方向

- v0.2.5 冻结包装机后，验证学习工作区时发现记忆卡片面板显示异常。证据（均未跟踪，不入公开仓库）：
  - `work/device-validation/2026-12-26-v0.2.5/04-learning-garbled-sidebar.{png,xml}`（09:51）
  - `04-learning-garbled-panel.{png,xml}`（09:52）
  - `cards-garbled-before.png`（10:06）
  - `04-learning-garbled-current.png`（11:29）、`04-learning-garbled-awake.{png,xml}`（11:30）
  - `05-manual-report.png`（11:43；与 `04-learning-garbled-current.png` 字节数同为 11,090，疑为相同空白/占位截图，待确认）
- 根因方向（据修复代码反推，尚待图像复核确认）：卡片正反面此前用纯文本 div 直出，`==挖空==` 标记与 Markdown 语法按字面显示，观感即「乱码/脏版面」。注意区分两件事：真机 UI 显示问题 vs PowerShell 读 XML 时的终端乱码假象，后者与产品无关。
- 已写但**未提交、未过门禁、未上机**的修复（工作区未提交改动）：
  - `web/src/components/learning/CardsPanel.tsx`：卡片正反面改经 `Markdown` 组件渲染；挖空卡正面用 `formatClozeFront` 生成隐藏/揭示题面；空 `backText` 不再渲染空块。
  - `web/src/learning/services/clozeView.ts`（新文件）：纯函数 `formatClozeFront(front, slots, revealed)`，复用 `parseCloze`（`learning/services/srs.ts`）做掩码；揭示时只剥 `==…==` 标记，不改卡片快照。
  - `web/test/learningClozeView.test.ts`（新文件）：3 个用例——显式挖空、关键词挖空、无有效槽位兜底。
  - `web/src/components/learning/CardsPanel.module.css`：新增 `cardMarkdown` 等卡片 Markdown 视图样式。
- **规则冲突提示**：0.2.5 候选 APK 已冻结，本轮真机验收约定「不改产品代码、不重打包」。上述修复是冻结后写下的，属于下一版本（建议 versionCode 8 / 0.2.6）的改动，不能并入本轮验收结论；当前设备上仍是冻结版行为。

### 9.2 仓库卫生新发现

- git status 报告仓库根存在两个未跟踪杂项目录：名为 `C` + 私有区字符 U+F03A + `Userscjq` 的目录（疑似 `C:\Users\cjq` 路径在某次引号错误的写入中被当成相对目录名），以及 `Microsoft/`。本轮未核查内容；处理前先看内容再删除或归档，禁止 `git add`。
- `docs/superpowers/` 未跟踪，内容未核。
- `web/src/learning/services/clozeView.ts`、`web/test/learningClozeView.test.ts`、`docs/handoff.md`、`work/device-validation/` 均未跟踪。

## 10. 历史未决项（只用于追溯，勿当当前状态）

1. ~~真机「乱码」的准确形态~~ **部分结论（2026-12-26 增量）**：应用外壳中文经 uiautomator XML 确认无字符集乱码；冻结版卡片正反面纯文本直出 `==…==` 与 Markdown 标记，与假设 (a) 一致；但执行环境无法读图、复核时学习域四个 IndexedDB 存储均为空，图像级最终确认仍缺，已回填 `docs/device-test-plan.md` §2.1。
2. ~~`formatClozeFront` 边界~~ **已覆盖**：新增 3 用例（同答案多槽位、标记/未标记同词混合、>20 字符标记回退），现 6 例全过；逐槽位 `replace` 行为与 `parseCloze` 的 `masked.replace` 一致（均首个匹配），未改实现。
3. ~~门禁未复跑~~ **已复跑全绿**：type 0 / lint 0/0 / test 222 过 / build 成功（WSL，Node 22.24 + pnpm 11.29.1）。
4. `02-real-chat/events.jsonl` 完整事件分类未落档；本轮仅确认存在真实 POST、HTTP 200、`text/event-stream` 与一次 `ERR_FAILED`。
5. `05-manual-report.png` 内容未读。
6. 09:40 版遗留缺口依旧：安装前完整 ZIP 备份未证实；旧数据 v11→v12、停止/多轮/重生成/分支、学习 P0 全流程、存储/安全/窄屏/中英文/后台锁屏、v4 ZIP 往返均未验收。

## 11. 历史待办（0.2.5 / 0.2.6，非当前执行清单）

> 以下条目用于追溯当时状态。0.2.5 冻结收口、0.2.6 修复和版本授权均已被后续 v0.2.6 / v0.2.7 工作替代；当前状态只以第 1–6 节及 v0.2.7 报告为准，历史“待授权”文字不构成新的操作授权。

1. 【复核】~~以图片 + UTF-8 复核乱码形态~~ → 已部分完成，结论见 §10.1 与 `docs/device-test-plan.md` §2.1；图像级确认仍缺。
2. 【门禁】~~WSL 复跑~~ → 已在本机 WSL 完成：type 0 / lint 0/0 / test 222 / build 成功。
3. 【补测】~~边界用例~~ → 已补 3 例，clozeView 共 6 例全过。
4. 【收口本轮】按冻结规则结束 0.2.5 真机轮：保留证据、未完成项如实标注，不宣称通过。（文档口径已对齐，等用户确认后视为收口）
5. 【另开版本】确认修复方向后：升 versionCode 8 / 0.2.6，走完整门禁 + `work/sync-web-to-shell.sh` + APK 校验，新哈希入档，再装机复测乱码场景。**待授权**：升版本、重打包、覆盖安装均需用户明确同意。
6. 【卫生】已核查内容：`C:Userscjq/` 为误写路径产生的 nvm 缓存残留（74M，含 node tar.xz），`Microsoft/` 为 PowerShell ModuleAnalysisCache 残留（24K），均为垃圾可删但**删除前需用户确认**；`docs/superpowers/` 含两份正式 plan/spec 文档（68K），建议保留并择机提交，不是垃圾。
7. 【授权】向仓库所有者确认 `feat/learning-memory-cards` 的 commit / push / 合并授权（远端无此分支，仅克隆得不到本地功能提交 `ec22ff6`）。**待用户答复**。
8. 【文档】本节与第 3 节已按本轮实测更新。
