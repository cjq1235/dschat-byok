# 技术债与待验证项

> 编号 | 领域 | 描述 | 严重度 | 缓解/验证方式 | 状态

| 编号 | 领域 | 描述 | 严重度 | 缓解/验证 | 状态 |
|---|---|---|---|---|---|
| TD-001 | 测试 | chat-demo 基线无自动化测试，关键协议归一缺单测 | 中 | P1/P2/P4、增量 A 与增量 B、2026-12-25 白屏专项已补 `web/test/` 纯函数、端口夹具与结构方向 node:test 用例（消息组装、事件归一、错误分类、历史 schema、SSE 解码、存储夹具、分层依赖方向、来源归并、OpenAI 编解码、Provider 配置、凭据隔离、调度端口、草稿持久化、兼容垫片、诊断脱敏等 **91 例**）；组件层不引 jsdom，错误边界经 `work/error-boundary-check.mjs` 在真实 Chromium 压测，其余组件渲染单测仍不做 | 部分闭环 |
| TD-002 | 前端裁剪 | 图搜结果 `image_url` 仅保存、不展示图片 | 低 | 增量 B 已把 `image_url` 透传到来源数据并在来源卡片右侧出缩略图（懒加载、`referrerPolicy=no-referrer`、不内嵌追踪像素）；点击缩略图打开原站图片链，卡片其余区域打开来源页；无图或缺省回退 null | 已闭环（沙箱内，真机图片加载待验） |
| TD-003 | 跨域/origin | `file://` 与 WebView 自定义 origin 下 CORS、本地存储是否放行未验证 | 中 | 2026-12-25 华为真机已确认 `file://` 下默认 Anthropic 通道真实对话与流式渲染可用；自定义 origin、存储重启留存与禁用存储降级仍需按真机方案验证 | 部分闭环（默认通道真机通过，其余边界待验） |
| TD-004 | 真机 | Android WebView 内 fetch/ReadableStream/语音录音/音频播放与桌面 Chromium 差异，沙箱测不到 | 中 | 华为 Android 10 真机已确认默认通道对话、图片选择上传、麦克风录音与真实 ASR；TTS、复杂渲染及其他设备/WebView 组合继续按方案点验 | 部分闭环（对话/图片/ASR 真机通过） |
| TD-004a | 真机 | **后台冻结 / 后台 SSE 续流**：页面切后台、系统 WebView 被挂起时，进行中的流式响应是否继续回流、暂停后能否恢复，前台保活/续流策略是否生效，沙箱无法复现 | 中 | 真机后台切换、锁屏、切回前台实测；记录 SSE 是否中断、回流是否补齐；必要时评估原生出站/前台服务方案（参考 TD-004 与 ADR-004 边界） | 待验证 |
| TD-005 | 计费 | 搜索/抓取/语音/OCR 按次或按时长另计费，用量需自行留意 | 低 | 设置内不做计费统计；提示用户关注账户余额 | 已知边界 |
| TD-006 | 技术栈 | 路线 A 引入 React/TS/rspack，与 vibe-learning 原生 JS 主线不同源 | 低 | ADR-005 已经 adr005-review 复核 APPROVE，路线 A 采纳、B 存档备选；栈封闭在本工程；跨线复用前复评 ADR-001/005 | 已采纳（路线 A） |
| TD-007 | 加密字段 | 搜索结果 `encrypted_content` 为服务端密文，前端不解，仅用明文 snippet | 低 | 设计如此，不处理 | 已知边界 |
| TD-008 | 离线 | 无后端，离线仅能看本地历史；对话/检索/语音/文件均需联网 | 低 | 设计如此，README 注明 | 已知边界 |
| TD-009 | 合规 | katex / mermaid / prismjs / fflate（MIT）、idb（ISC）等第三方许可证文本仅在源码 `node_modules/` 内，构建产物 `dist/` 只保留根 LICENSE，未把各第三方 LICENSE 聚合随包保留 | 低 | 增量 B 已由 `work/collect-licenses.mjs` 在构建后处理归集直接依赖及可解析传递依赖的 LICENSE 到 `dist/licenses/`（含 `NOTICE.md` / `licenses.json`），经 `sync-web-to-shell.sh` 带入 APK `assets/web/licenses/`；`verify-shell-web.mjs` 核验 NOTICE 与清单随产物分发；微包缺独立 LICENSE 文件时落 SPDX 占位说明 | 已闭环（沙箱构建，真机包内复核随出包完成） |
| TD-010 | 配置 | 模型 / 系统提示 / 审核等级原为 `chat/store.ts` 硬编码常量；增量 A 已把模型、系统提示、API 通道、分通道端点与额外请求头纳入设置（默认值保持现值：deepseek-flash、原系统提示、high）；审核等级仅接线 `high`，其余等级随后端契约后续补 | 低 | 模型/系统提示/通道/端点/额外头经设置页配置并持久化；两通道模型预设分开；审核等级多档、自定义模型名输入留后续 | 部分闭环 |
| TD-011 | 分层 | `chat/store.ts` 增量节流仍直接调用浏览器 `requestAnimationFrame`（隐藏期直接 flush，可见期 rAF 排程）；可见性判断已收口到 `adapters/visibility.ts`，但 rAF 调度原语尚未抽成端口，领域编排仍依赖浏览器定时器/动画帧环境 | 低 | 增量 B 已抽 `adapters/scheduler.ts`：`SchedulerPort` 接口 + `browserScheduler`（rAF 优先，无 rAF 退化为 setTimeout）+ `createManualScheduler()` 夹具 + `createFrameThrottle` 单帧节流；`store.ts` 节流改经端口；Node 单测覆盖可见排程合并 / 隐藏立即 flush / flush 与 cancel 时机 | 已闭环 |
| TD-012 | 分层 | 录音（`speech/recorder.ts`）与朗读播放（`speech/readAloud.ts`）仍直接使用浏览器 `AudioContext` / `ScriptProcessorNode`，属 ADR-004 明确留在展示/副作用层的浏览器能力；协议层已收口到 `speech/asr.ts`、`speech/tts.ts`，领域规则不直连协议 | 低 | 不做纯函数化；WebView 录音/播放差异随 TD-004 真机点验 | 已知边界 |
| TD-013 | 出包环境 | AGP 8.5.2 强制 JDK17，系统默认 Java 11.0.33 不继承；已用绿色 Temurin JDK17 目录 `/home/user/jdk17/jdk-17.0.21.1+2` 经 `tools/ensure-jdk17.sh` 项目级隔离，本机可出 debug APK。剩余边界：无 `/dev/kvm`、无 emulator/avdmanager/docker，模拟器安装启动与真机冒烟不可在本机闭环 | 中 | 出包见 `docs/device-environment.md`；设备冒烟待真机或具备 KVM 的主机 / 外部设备农场 | 部分闭环 |
| TD-014 | 壳身份 | 壳 `applicationId` / namespace / Java 包目录 / 应用名原为占位；现已替换为 DeepChat / `com.selfdeep.chat`（debug 包名 `com.selfdeep.chat.debug`，公开预览 Release 为 versionCode 9 / `0.2.7`（`v0.2.7-preview`）），图标沿用现有矢量。**包名变更即新应用**，旧占位包本地数据不自动迁移；新增 `.probe` 诊断身份与真实 debug 包共存 | 低 | 壳源码、真机安装启动与真实对话已验证；release 签名凭据仍外置 `deploy/signing.properties`；图标美化留后续 | 已闭环（命名与安装身份，图标仍为占位） |
| TD-015 | 可观测 | 探针 `work/p0-real-turn.mjs` 已采集 HTTP 状态码 / Content-Type / 响应字节 / SSE 事件数 / notice 文案；**响应片段留存仍缺**，出错现场无法回溯原始报文 | 低 | 增量 B 已新增 `work/diagnostics.mjs`：失败/异常时把脱敏（剔除 Authorization/x-api-key/Cookie 等敏感头、URL 仅留 origin）截断（≤4000 字）的响应头与片段落盘 `work/diagnostics/<时间戳>/`；成功路径不写响应内容；`_lib.mjs` 注入层同步保留响应片段 | 已闭环 |
| TD-016 | 测试 | 结构测试 `structure.test.ts` 的边扫描已覆盖静态 `import/export ... from` 与字面量字符串的动态 `import()`/`require()`；**运行时计算拼接的模块名（变量/表达式拼接）无法静态解析，不纳入**，漏检边不会被断言拦截 | 低 | 后续若引入变量拼接的动态加载，需在 `edgesOf` 补充可解析部分或人工登记；当前基线动态加载仅为外部包名（mermaid/katex/prismjs）与 domain→domain 相对路径 | 已知边界 |
| TD-017 | 持久化 | 未发送的草稿文本与附件仅存本次页面内存（`useDrafts` zustand），刷新或关闭后丢失；附件 `File` 对象本就不可序列化 | 低 | 增量 B 已按 KvPort 工厂化草稿 store：草稿文本按会话键持久化（`chat-demo:draft:<sessionId>`，新对话 `_new`），刷新/重启惰性恢复；附件 `File` 不持久化（重启后需重选）；补内存 KV 夹具用例覆盖写入、空文本清键、发送/删除/全清移除持久化文本 | 已闭环（附件不持久化为基线取舍） |
| TD-018 | 兼容/兜底 | 真机老 WebView 下任一渲染异常曾可导致整树卸载白屏；应用源码用到 `Object.hasOwn` / `.at()` / `Object.fromEntries` 等 ES2022 运行时方法，构建运行时环境此前未显式降级 | 中 | 真机 CDP 已实锤本次根因为 `Object.hasOwn is not a function`，且异常时请求未发出；单变量注入垫片后 POST 200、消息落屏。已固化 `compat.ts` 三方法垫片、根/消息区两级 ErrorBoundary、脱敏诊断与构建降级；v0.2.3 真实 DeepSeek 对话由用户确认恢复。vendor 现代语法风险继续由 TD-020 跟踪 | 已闭环（本次白屏根因与修复均经真机确认） |
| TD-019 | 可观测 | 真机无 JS console 抓取入口，白屏后无可见诊断；错误/未捕获拒绝/请求路径此前未采集 | 低 | 已有 `diagnostics/collector.ts` 与默认关闭的 `DebugPanel`；debug/probe 包开放 WebView 调试，CDP 已实际用于定位真机根因。诊断面板脱敏与复制经 Chromium 压测；面板本身的真机复制回传流程未单独验收 | 部分闭环（CDP 真机诊断已验，面板回传待验） |
| TD-020 | 兼容 | `node_modules` 依赖包（mermaid/cytoscape/d3/katex/prismjs 等）未纳入 SWC 转译，其保留的现代语法未在产物内整体降级；若真机内核过旧，依赖 chunk 仍可能解析失败 | 中 | 保持按需懒加载，单图失败已有组件级 catch；待真机报错定位具体依赖后再决定是否对该包单独转译 / 替换；当前先以错误边界与诊断面板兜底 | 待验证 |
| TD-021 | 持久化 | 学习域 IndexedDB 适配已接 UI 与 AI 成卡；无头 Chromium 已实跑真实 v11→v12 升级、四存储和关键索引回读，两套 `CardPort` 的软删候选过滤已对齐 | 中 | 真机 WebView 旧库升级、软删恢复、级联与完整幂等查重仍需复核；不能用内存夹具或本轮局部读写代替。本地软删浏览器探针的用途、运行方式与证据边界见[探针索引](review/learning-cards-local-probes.md) | 部分闭环（无头已验，真机组合待验） |
| TD-022 | 归档 | ZIP v4 学习区段、v3 兼容与导入合并已接运行时；保留本机调度进度的完整真机往返仍未验收 | 中 | 真机执行导出→修改进度→导入→核对本机进度保留 | 部分闭环 |
| TD-023 | 功能 | 卡片面板、策略、手动 / 半自动 / 自动成卡、复习、工作区、级联与导出已接线；集中交互和 AI R1 只覆盖各自列出的场景 | 中 | 真实 Web 工具到 AI 成卡、故障注入、交叉组合、封组与完整管理交互按测试计划补验 | 部分闭环 |
| TD-024 | 测试 | 学习域仍以 Node 纯函数 / 端口测试为主，无 jsdom 组件单测；AI composer 有自动化测试，半自动 / 自动真实模型链路已在 AI R1 调用 | 低 | 保持组件测试边界；真机补 AI 失败零写入、显式重试及不同 Provider / 模型组合 | 部分闭环（组件单测不做） |
| TD-025 | 功能 | 学习工作区问答已接 Provider 门面，QA 自持版本 ID 落库并有离线 / 错误显式态；真实模型问答与真机链路未单独验收 | 中 | 通过 `workspaceQa.ts` 复用 `streamActiveMessage`，按真实模型与设备方案补验 | 部分闭环 |
| TD-026 | 功能 | 多选成卡与候选编辑器已实现，覆盖正反面、标签、类型、cloze 题面和来源删除；服务 / 无头及部分集中交互已有证据 | 低 | 真机多选交互与全部候选编辑组合仍需复核 | 部分闭环 |
| TD-027 | 兼容 | DOMPurify 3.5.2 无头探针已验证良性保留、危险标签 / 属性 / 伪协议剥离及降级截图；真机 WebView 净化和 ErrorBoundary 兜底待复核 | 中 | 真机注入与降级场景按设备方案补验 | 部分闭环（无头已验，真机待验） |
| TD-028 | 国际化 | 卡片面板、策略设置与 SafeSvg 文案已迁入 `zh-CN / en-US` 并经 `useTranslate` 消费 | 低 | 后续新增视图同步补键 | 已闭环 |
| TD-029 | 持久化 | 学习批次与会话记录已并入单一 IndexedDB 事务；只读规划、零写入、幂等和事务 abort 有单测 / 无头证据 | 中 | 真机 WebView 事务失败与恢复行为待验 | 已闭环（沙箱 / 无头，真机待验） |
| TD-030 | 复习调度 | [本地独立探针](review/learning-cards-local-probes.md)实跑确认：`activeCards` 未排除 `candidate`，模式 A + 半自动下未确认候选会使整组评分判定为 failed；本轮未修复 | 中 | 先明确候选是否参与组状态机，再以失败回归用例锁定并修复；不得把当前行为写成通过 | 待修复 |
| TD-031 | 复习调度 | [本地独立探针](review/learning-cards-local-probes.md)实跑确认：默认独立卡 `gInterval=null` 时，新卡评 easy 会得到 `round(0 × ease × 1.3) = 0`；本轮未修复 | 中 | 明确新卡最小间隔语义后补回归测试与修复；当前不宣称调度疑点闭环 | 待修复 |
| TD-032 | 导出/apkg | **backText 转义边界（随 C5 登记，本轮未修复）**：C5 分级转义仅覆盖 front（`stripHtml` 后经 `escapeAnkiField` 转义 `<`/`>`/`&`）；backText 维持既有 HTML 块 + 文本混合串口径不转义，其中回填有 `<img src="media_<n>.<ext>">` 媒体标签，全量转义会破坏标签。残留渲染 / 注入风险由 SVG 结构守卫与既有 DOMPurify 净化兜底 | 中 | 待真机 AnkiDroid 导入观察 backText 实际渲染；若出现未转义 `<`/`>`/`&` 导致的排版或注入问题，再评估引入 HTML 解析器做字段级转义；本条仅登记边界，不写成已闭环 | 边界登记（未修复，未闭环） |
| TD-033 | 幂等/指纹 | **front 指纹重复边界（随 D1 登记，本轮未修复）**：判别指纹现行由 front 摘录 + backText + replyMessageId + discriminator 派生；同批完全相同 front 会指纹碰撞。本轮未改 `ConfirmedDraft` 结构、幂等键前缀与查重流程 | 中 | 真实使用出现同 front 重复卡或导入 / 合并纠纷时，再把 `point` 透传进 `ConfirmedDraft` 纳入哈希，并先补同 front 不同 point 的互异键单测；本条仅登记边界，不写成已闭环 | 边界登记（未修复，未闭环） |
