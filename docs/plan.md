# 路线图（阶段与状态）

> **当前状态入口：`docs/handoff.md`（2026-12-27 复核）。** 本文件保留阶段路线图，早期阶段的版本号、测试计数和“待验证”描述是历史记录，不代表最新结论。公开预览 Release 为 v0.2.7-preview（versionName 0.2.7），已完成学习卡片集中交互及 AI 成卡 R1 真机验证，但全应用 P0 仍未完成，不得据下文历史 ✅ 推断全量验收通过。
> 状态标记：⬜ 未开始 / 🚧 进行中 / ✅ 完成 / ⚠️ 待真机验证。每条完成后回填 `progress.md`。

## P0 基线跑通（Web 可用）
- ✅ 复制 chat-demo 基线到 `web/`，保留 LICENSE 与第三方许可证声明（基线 MIT LICENSE 随包复制；第三方库许可证归集见 TD/P2-3）。
- ✅ `pnpm install` 成功；`pnpm build` 产出静态 `dist/`（沙箱内复跑通过，见 progress.md）。
- ⚠️ 浏览器填本机 Key，真实对话一轮：沙箱 Chromium 内已回流一轮、无 pageerror/console error；HTTP 状态码/字节/事件数结构化采集见 P2-2；真机 WebView 表现待点验。
- ⚠️ 核对 CORS / 本地存储在目标 origin 下可用：沙箱 127.0.0.1 origin 已用；`file://` 与 WebView 自定义 origin 待真机验证（TD-003）。

## P1 功能补齐与可测
- ✅ 对齐功能清单（逐项核对见 progress.md P1 收尾段）：会话管理、流式、深度思考、联网搜索、读链接、来源引用、附件、ASR/TTS、Markdown/高亮/KaTeX/Mermaid、主题/语言、历史导入导出均已接线；图搜图片按 TD-002 裁剪不展示。
- ✅ 补关键纯函数单测：消息组装、工具事件归一、历史格式校验、SSE 解码、错误归类、存储夹具、来源归并（`web/test/` 50 例，node:test，含结构方向用例）。
- ✅ 处理基线裁剪点：图搜结果图片不展示，按取舍登记 TD-002（来源以文字 + 链接呈现）。
- ⚠️ 错误现场结构化：探针已采集 HTTP 状态码 / Content-Type / 响应字节 / SSE 事件数 / notice 文案；响应片段留存仍缺，保留待补。

## P2 安卓薄壳
- ✅ `shell-android/` 骨架：WebView 容器、生命周期、返回键、最小权限；不注册原生桥主路径、不承载业务规则。
- ✅ `dist/` 纳入 `assets/web/`：`work/sync-web-to-shell.sh` 清旧复制并生成 sha256 清单，`work/verify-shell-web.mjs` 核验一致。
- ✅ `build-apk.sh` 本机绿色 JDK17 出 debug APK（AGP 8.5.2 需 JDK17，系统 Java11 不继承）；解包核验前端 153 文件哈希一致、versionCode/Name 占位。⚠️ 真机安装与 WebView 运行时表现待外部设备点验（TD-003/004/004a）。

## P3 验收门禁（对齐 vibe-learning 四层）
- ✅ L1 单测全过：50 例通过 / 0 失败（branches 5、errors 6、historySchema 3、parseEvent 5、reply 10、sse 6、storage 3、structure 4、utils 4、view 4；实测计数见 progress.md）。
- ✅ L2 无头浏览器冒烟：6 视图主链路走通，无 pageerror、无 console error、无超宽容差横向溢出（`work/smoke.mjs`）。
- ⚠️ L3 真实模型回归：两轮首问 + 追问均 done、HTTP 200、`text/event-stream`、成块回流；沙箱 Chromium 内通过，真机 WebView 待验（`work/real-regression.mjs`，不顶替本地夹具）。
- ✅ L4 390×844 窄屏截图回归：4 张未压缩 PNG（780×1688），逐视图复核无溢出（`work/shots.mjs`，清单见 progress.md）。
- ⚠️ 真机点验：WebView 内流式/存储/语音/后台表现，沙箱不可替代，装机后标注。

## P4 功能完整性收口
- ✅ 功能矩阵：逐项核对会话/消息/渲染/联网/读网页/多模态/设置数据四态，见 `docs/feature-matrix.md`（界面存在 / 事件已处理 / 服务端已支持 / 端到端验证）。
- ✅ 基线比对：`diff -rq` 确认基线源码无缺失，P1 收口为纯分层改动、无行为回归；未发现影响日常自用且风险可控的产品缺陷需要修复。
- ✅ L1 补强：新增 `web/test/view.test.ts` 4 例（来源去重编号、角标映射、非 http/https 过滤、搜索种类归类），单测合计 50 例。
- ✅ 门禁复跑：type 0 / lint 0-0 / test 50 过 / build 153 文件 / verify-shell-web 一致 / p0-real-turn done·200·JS_ERRORS=[]。
- ⚠️ 搜索/来源/附件/语音/导入导出等链路本轮未在无头探针触发，端到端挂载留待真机或回源场景复核；真机项仍标待验。

## 功能取舍（ADR-005 决策 5，已审核通过 adr005-review）
- 保留：多会话、分支、流式、思考、搜索、读链接、来源、附件、语音 ASR/TTS、Markdown 系、历史 ZIP。
- 不做：账号、云同步、推送、计费、服务端留存、自定义检索面板；正文 Markdown 图片维持链接呈现。
- 条件性补做：图搜图片墙（TD-002，成本/风险可控为准）。

## ADR-005 增量 A（落地 · 2026-12-25）
- ✅ 壳身份：DeepChat / `com.selfdeep.chat`（debug `com.selfdeep.chat.debug`），返工后 versionCode 3 / `0.2.1`；旧占位包归档 `work/archive/`，本地数据不自动迁移。
- ✅ Provider 端口抽象：统一内部请求/事件模型；Anthropic 兼容线默认复用现有 `client.ts` + `parseEvent.ts`，行为不变；可选 OpenAI 兼容线（显式切换、凭据隔离、禁自动换道/重试/回退）。
- ✅ 设置配置化：API 通道、分通道模型、系统提示（可编辑/恢复默认）、接口地址、额外请求头、审核等级（仅 `high` 接线，TD-010 部分闭环）。
- ✅ 能力门禁：Files/语音/工具随通道声明；OpenAI 线 `files=false`/`speech=false`/`tools=false`，附件入口、语音入口、搜索开关按能力禁用，编排与补传在服务层短路，不静默跨通道发起请求（M1 返工）。
- ✅ 单测：`web/test/` 合计 71 例（新增 providersCodec 5、providersConfig 6、settingsIsolation 4、attachmentsGate 5，structure 5）；门禁实测计数见 `progress.md`。
- ⚠️ 增量 B / 真机待闭环：图搜墙、LICENSE 聚合、rAF 端口、探针片段留存、草稿持久化；审核等级多档、OpenAI 线工具执行；真机/WebView 链路验收与最终 release 出包。沙箱结果不顶替真机通过。

## ADR-005 增量 B（落地 · 2026-12-25，沙箱内）
- ✅ TD-009 LICENSE 聚合：`work/collect-licenses.mjs` 构建后处理归集直接/可解析传递依赖 LICENSE 到 `dist/licenses/`（NOTICE.md + licenses.json），带入 APK `assets/web/licenses/`，核验脚本随产物检查。
- ✅ TD-011 SchedulerPort：`adapters/scheduler.ts` 端口 + 浏览器 rAF 实现 + Node 手动夹具 + 单帧节流；`store.ts` 节流改经端口；补可见/隐藏/flush/cancel 单测。
- ✅ TD-015 探针诊断：失败/异常脱敏截断落盘 `work/diagnostics/<时间戳>/`，成功路径不写响应内容。
- ✅ TD-017 草稿持久化：草稿文本经 KvPort 按会话键留存，刷新/重启恢复；附件 File 不持久化。
- ✅ TD-002 图片墙：`image_url` 透传来源卡片，懒加载缩略图、no-referrer、无追踪像素。
- ✅ 真机验收方案固化：`docs/device-test-plan.md`（前置、功能任务、后台专项、origin/存储专项、量化判据与分级排查），待真机执行。
- 单测合计 **83 例**；门禁实测计数与 APK 版本见 `progress.md` 增量 B 段。
- ⚠️ 仍待真机 / 后续：审核等级多档、OpenAI 线工具执行、自定义模型名自由输入；真机 WebView 链路、后台续流、origin/存储、安装启动（TD-003/004/004a/013）。

## 2026-12-25 P0 白屏专项（沙箱内）
- ✅ 错误边界：根 + 消息区两级 `ErrorBoundary`，渲染异常兜底可见文案，不再整树白屏。
- ✅ 诊断采集：`diagnostics/collector.ts` 脱敏采集错误/未捕获拒绝/请求 origin+pathname；`DebugPanel` 默认关闭，设置内开启，可一键复制。
- ✅ 兼容降级：`compat.ts` 补 `Object.hasOwn` / `.at()` 垫片；`output.environment` 显式声明；SWC/CSS 目标下调到 chrome 80 一带。
- 单测合计 **90 例**；产物普查与根因假设（H1–H3）见 `work/device-white-screen-notes.md`。
- ⚠️ 根因未实锤：需真机 `chrome://inspect` 报错定位；依赖包语法整体降级（TD-020）、组件级边界压测（TD-001）留后续。

## 2026-12-27 当前交接里程碑（覆盖上方早期“当前”口径）
- ✅ v0.2.7 已落地手动原文卡、半自动 / 自动 AI 整理成卡、软删候选显式恢复与 Anki 导入帮助；最近一次 Web 复验为 258 项单测通过，type / lint / build 成功。
- ✅ AI 成卡 R1 已在一台华为真机验证半自动真实回复与候选确认、自动 mode A `building` 连续组、Anki 帮助和 AnkiDroid 实际导入 4/4。
- ✅ 原真机候选已作为 `v0.2.7-preview` 公开预览 Release 分发，附件回下载后大小、SHA-256 与逐字节比较一致；当前 APK 哈希见 `docs/handoff.md`。
- 🚧 真实 Web 搜索 / read_url 到 AI 成卡、AI 故障注入、自动+B / 半自动+A、mode A 封组与整组复习仍未完成；候选评分与默认独立卡 easy 间隔疑点继续登记为技术债。
- 🚧 完整真机 P0 仍未完成：其他聊天链路、旧数据与凭据留存、存储、后台、窄屏、中英文和 v4 ZIP 往返不得提前标 ✅。
- 接手顺序、跨系统命令、证据边界和隐私门禁统一以 `docs/handoff.md` 为准；原始真机证据与本地探针不直接公开提交。

