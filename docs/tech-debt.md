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
| TD-014 | 壳身份 | 壳 `applicationId` / namespace / Java 包目录 / 应用名原为占位；现已替换为 DeepChat / `com.selfdeep.chat`（debug 包名 `com.selfdeep.chat.debug`，当前 versionCode 6 / `0.2.4`），图标沿用现有矢量。**包名变更即新应用**，旧占位包本地数据不自动迁移；新增 `.probe` 诊断身份与真实 debug 包共存 | 低 | 壳源码、真机安装启动与真实对话已验证；release 签名凭据仍外置 `deploy/signing.properties`；图标美化留后续 | 已闭环（命名与安装身份，图标仍为占位） |
| TD-015 | 可观测 | 探针 `work/p0-real-turn.mjs` 已采集 HTTP 状态码 / Content-Type / 响应字节 / SSE 事件数 / notice 文案；**响应片段留存仍缺**，出错现场无法回溯原始报文 | 低 | 增量 B 已新增 `work/diagnostics.mjs`：失败/异常时把脱敏（剔除 Authorization/x-api-key/Cookie 等敏感头、URL 仅留 origin）截断（≤4000 字）的响应头与片段落盘 `work/diagnostics/<时间戳>/`；成功路径不写响应内容；`_lib.mjs` 注入层同步保留响应片段 | 已闭环 |
| TD-016 | 测试 | 结构测试 `structure.test.ts` 的边扫描已覆盖静态 `import/export ... from` 与字面量字符串的动态 `import()`/`require()`；**运行时计算拼接的模块名（变量/表达式拼接）无法静态解析，不纳入**，漏检边不会被断言拦截 | 低 | 后续若引入变量拼接的动态加载，需在 `edgesOf` 补充可解析部分或人工登记；当前基线动态加载仅为外部包名（mermaid/katex/prismjs）与 domain→domain 相对路径 | 已知边界 |
| TD-017 | 持久化 | 未发送的草稿文本与附件仅存本次页面内存（`useDrafts` zustand），刷新或关闭后丢失；附件 `File` 对象本就不可序列化 | 低 | 增量 B 已按 KvPort 工厂化草稿 store：草稿文本按会话键持久化（`chat-demo:draft:<sessionId>`，新对话 `_new`），刷新/重启惰性恢复；附件 `File` 不持久化（重启后需重选）；补内存 KV 夹具用例覆盖写入、空文本清键、发送/删除/全清移除持久化文本 | 已闭环（附件不持久化为基线取舍） |
| TD-018 | 兼容/兜底 | 真机老 WebView 下任一渲染异常曾可导致整树卸载白屏；应用源码用到 `Object.hasOwn` / `.at()` / `Object.fromEntries` 等 ES2022 运行时方法，构建运行时环境此前未显式降级 | 中 | 真机 CDP 已实锤本次根因为 `Object.hasOwn is not a function`，且异常时请求未发出；单变量注入垫片后 POST 200、消息落屏。已固化 `compat.ts` 三方法垫片、根/消息区两级 ErrorBoundary、脱敏诊断与构建降级；v0.2.3 真实 DeepSeek 对话由用户确认恢复。vendor 现代语法风险继续由 TD-020 跟踪 | 已闭环（本次白屏根因与修复均经真机确认） |
| TD-019 | 可观测 | 真机无 JS console 抓取入口，白屏后无可见诊断；错误/未捕获拒绝/请求路径此前未采集 | 低 | 已有 `diagnostics/collector.ts` 与默认关闭的 `DebugPanel`；debug/probe 包开放 WebView 调试，CDP 已实际用于定位真机根因。诊断面板脱敏与复制经 Chromium 压测；面板本身的真机复制回传流程未单独验收 | 部分闭环（CDP 真机诊断已验，面板回传待验） |
| TD-020 | 兼容 | `node_modules` 依赖包（mermaid/cytoscape/d3/katex/prismjs 等）未纳入 SWC 转译，其保留的现代语法未在产物内整体降级；若真机内核过旧，依赖 chunk 仍可能解析失败 | 中 | 保持按需懒加载，单图失败已有组件级 catch；待真机报错定位具体依赖后再决定是否对该包单独转译 / 替换；当前先以错误边界与诊断面板兜底 | 待验证 |
| TD-021 | 持久化 | 记忆卡片 / 学习域 IDB 适配（`learning/storage/indexedDbCards.ts`）在 Node 单测中只由内存夹具覆盖；真实 IndexedDB 读写、索引查询、v12 升级路径未在浏览器 / WebView 实跑 | 中 | 内存夹具对齐端口语义；IDB 适配经共享 DB 连接访问新四存储。待增量二接 UI 时在浏览器与真机 WebView 复核升级、软删 / 恢复 / 级联 / 幂等查重 | 待验证 |
| TD-022 | 归档 | v4 学习域归档仅落地类型与纯函数映射、v3 兼容判定、导入合并规则；运行时归档格式版本号提升、暂存事务提交、ZIP 读写接线与导入 / 导出 UI 尚未接 | 中 | 映射与合并口径有单测锁定；接线随增量二在真实归档往返中验证，保留本机复习进度的合并路径需端到端复核 | 部分闭环 |
| TD-023 | 功能 | 卡片成卡管线、复习队列、工作区 / 组 / 候选管理 UI、设置入口、SVG 清洗（M4）、状态 store 接线均未在本增量实现；当前只有规则纯函数、端口与存储基础 | 中 | 规则层可独立单测；UI 与状态层按方案后续里程碑推进，本增量不提前铺开组件 | 待办 |
| TD-024 | 测试 | 学习域规则目前为 Node 纯函数 / 端口夹具单测；无 jsdom，未做组件渲染单测；真实模型背景填充、自动成卡触发链路未在本增量调用 | 低 | 结构门禁已把学习规则层纳入纯函数白名单与依赖方向约束；组件级测试随 UI 落地补 | 已知边界 |
| TD-025 | 功能 | 学习工作区问答尚未接入现有 Provider 门面：`WorkspaceView` 仅列出学习域卡片，提问 / 看板问答调用、离线显式错误态、QA 记录自持版本 ID 落库未接通；本轮按约束不做真实模型调用 | 中 | 后续里程碑把学习问答经 Provider 门面接入，复用双 API / 额外请求头；离线或不可用时在工作区视图显式报错，看板仍可查看 | 待办 |
| TD-026 | 功能 | 会话内多选问答成卡尚未实现：当前仅支持单条回复「存为卡片」；多选问答成卡、候选编辑器批量操作未接 UI | 低 | 后续在消息选择区补充多选问答成卡入口与批量候选确认 | 待办 |
| TD-027 | 兼容 | DOMPurify 3.5.2 浏览器侧净化路径未在无头浏览器 / 真机 WebView 实跑；结构守卫纯函数已有 Node 单测，SVG 白名单净化、降级占位与 ErrorBoundary 兜底需端到端复核 | 中 | 无头浏览器探针跑真实 SVG 注入（脚本 / 事件属性 / 伪协议），确认降级占位；真机 WebView 复核 | 待验证 |
| TD-028 | 国际化 | 新增卡片面板 / 策略设置组件暂用中文文案直写，未补 `zh-CN / en-US` 翻译键；en 文案与 i18n 键收口留增量三 | 低 | 增量三把新视图文案迁入翻译表，补 en 条目 | 待办 |
| TD-029 | 持久化 | 归档导入合并在本轮经 CardPort 主存储直写，未纳入会话 staging 暂存事务；导入中途失败的事务原子性、卡片与会话同事务提交未闭环 | 中 | 后续把学习域记录纳入 staging→校验→同事务提交；失败回滚口径在真实归档往返中验证 | 部分闭环 |
| TD-021 状态更新 | 持久化 | 增量二已接 UI 与服务编排；IDB 适配仍只由内存夹具覆盖，真实 IndexedDB v12 升级、索引查询、软删 / 恢复 / 级联 / 幂等查重未在浏览器 / WebView 实跑 | 中 | 无头浏览器或真机复核 IDB 升级路径与端口语义 | 待验证 |
| TD-022 状态更新 | 归档 | 增量二已把 v4 区段写入 / 读取与导入合并接入运行时；v3 兼容有单测；ZIP 端到端往返、保留本机进度的合并路径仍需浏览器 / 真机复核 | 中 | 真实导出→改进度→导入→核对本机进度保留 | 部分闭环 |
| TD-023 状态更新 | 功能 | 增量二已接：卡片面板（复习 / 候选 / 管理 / 工作区入口）、全局与会话策略、单条手动成卡、自动 / 候选消化钩子、级联与清理选项、导出；成卡自动链路真机表现、工作区问答、多选问答、完整管理交互未闭环 | 中 | 按 TD-025/026 与后续里程碑推进 | 部分闭环 |
| TD-021 状态更新（增量三） | 持久化 | 无头 Chromium 探针实跑真实 v11→v12 升级、四存储与 cards 关键索引回读；真机 WebView 升级、软删/恢复/级联/幂等查重仍待复核 | 中 | `work/learning-final/probe.mjs` 可复现；真机点验随设备方案 | 部分闭环（无头已验，真机待验） |
| TD-025 状态更新（REWORK） | 功能 | 学习工作区问答已接 Provider 门面，QA 自持版本 ID 落库、离线/错误显式态；未做真实模型调用，问答链路真机表现待验 | 中 | `workspaceQa.ts` 复用 `streamActiveMessage`；工作区视图错误态 | 部分闭环 |
| TD-026 状态更新（增量三） | 功能 | 消息区多选复选框、选择条、批量存为卡片与服务 `createManualCards` 逐条入库 / 幂等复用 / 整批拒绝已闭环；多选成卡服务层用例 1 例 | 低 | 无头截图 08 复现选择态；真机多选交互待验 | 已闭环（沙箱 / 无头，真机待验） |
| TD-026 状态更新（返修） | 功能 | 候选编辑器已可编辑正反面 / 标签 / 类型（问答 / 挖空）/ 完整 cloze 题面与来源引用删除；服务层 `parseCloze` 校验槽位、非法挖空拒绝保持候选，snapshot 与来源随确认同步；新增服务用例 2 例 | 低 | 无头截图 03 复现可编辑态；真机候选编辑交互待验 | 已闭环（沙箱 / 无头，真机待验） |
| TD-027 状态更新（增量三） | 兼容 | DOMPurify 3.5.2 无头探针验证良性保留、script/onload/javascript:/foreignObject 剥离，恶意/未知视图降级占位已出截图；真机 WebView 净化与降级占位、ErrorBoundary 兜底待复核 | 中 | `work/learning-final/probe.mjs` + 截图 10；真机复核 | 部分闭环（无头已验，真机待验） |
| TD-028 状态更新（REWORK） | 国际化 | 卡片面板 / 策略设置 / SafeSvg 文案已迁入 `zh-CN / en-US` 翻译表并经 `useTranslate` 消费；后续新增视图同步补键 | 低 | 结构门禁 + 组件渲染走 i18n | 已闭环 |
| TD-029 状态更新（增量三） | 持久化 | 学习批次与会话记录已并入覆盖九存储的单一 IDB 事务，失败显式 abort 整体回滚；规划只读、校验零写入、重复导入幂等有单测，探针验证事务 abort 两侧零残留 | 中 | `db.ts commitStaging` 单事务；`learningCrossDomainImport.test.ts` 3 例；无头探针回滚 2 项；真机 WebView 事务行为待验 | 已闭环（沙箱 / 无头，真机待验） |
