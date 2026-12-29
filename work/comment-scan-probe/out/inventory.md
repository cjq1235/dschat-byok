# 注释资产清单（一次性工作产物）

> 生成：work/comment-scan-probe/out/inventory.md；数据源 out/comments.json。
> 含资产句块：217（文件 86）；建议去向统计：迁 docs=88，原地留=129。

| 文件 | 行号 | 原文片段 | 建议去向 | 理由 | 处置状态 |
|---|---:|---|---|---|---|
| rspack.config.ts | 8 | 兼容基线：minSdk 24（Android 7.0）对应 WebView 内核可能滞后，按 Chrome 80 一带取保守下限， | 迁 docs | 含 quirk/normative 资产句，需外部载体或人工确认后删除 | 已处置-迁 docs |
| rspack.config.ts | 9 | 与 CSS 转译目标保持一致； / 应用源码经 SWC 按该目标降级，依赖包语法见产物特征普查（work/feature-census.mjs）。 | 原地留 | rationale 类默认原地保留 | 已处置-原地留 |
| rspack.config.ts | 39 | 显式声明运行时代码生成环境：关闭老内核不支持的现代语法，避免 rspack 运行时/辅助函数 | 迁 docs | 含 quirk/normative 资产句，需外部载体或人工确认后删除 | 已处置-迁 docs |
| rspack.config.ts | 40 | 按默认现代环境输出箭头函数/const/解构/可选链等。 / 应用源码另由 SWC 按 targets 降级。 | 原地留 | rationale 类默认原地保留 | 已处置-原地留 |
| src/app/App.tsx | 61 | 文件数、存储空间达到上限时，附件上只显示「上传失败」，原因用 toast 说明 | 原地留 | rationale 类默认原地保留 | 已处置-原地留 |
| src/app/theme.ts | 31 | 同步页面主题、根画布背景和支持 theme-color 的浏览器栏。 | 迁 docs | 含 quirk/normative 资产句，需外部载体或人工确认后删除 | 已处置-迁 docs |
| src/app/theme.ts | 44 | 首次背景色同步在样式表加载完成后执行，适配 WebKit 的 defer 脚本执行顺序。 | 迁 docs | 含 quirk/normative 资产句，需外部载体或人工确认后删除 | 已处置-迁 docs |
| src/app/viewport.ts | 62 | 双指缩放由浏览器处理，保持当前布局尺寸。 | 迁 docs | 含 quirk/normative 资产句，需外部载体或人工确认后删除 | 已处置-迁 docs |
| src/app/viewport.ts | 66 | 失焦后直接恢复 CSS 的全高布局，不等 Safari 收键盘后的 resize。 | 迁 docs | 含 quirk/normative 资产句，需外部载体或人工确认后删除 | 已处置-迁 docs |
| src/app/viewport.ts | 82 | 先同步跟上键盘动画，下一帧再校准 Safari 延迟更新的视口读数。 | 迁 docs | 含 quirk/normative 资产句，需外部载体或人工确认后删除 | 已处置-迁 docs |
| src/app/viewport.ts | 97 | 等点击和焦点切换完成，避免按钮移动、或切换输入框时短暂恢复全高。 | 原地留 | rationale 类默认原地保留 | 已处置-原地留 |
| src/components/base/anchored.ts | 102 | 位置没有实际变化时不更新状态，避免重新测量引起多余渲染 | 原地留 | rationale 类默认原地保留 | 已处置-原地留 |
| src/components/base/anchored.ts | 147 | 内容比可用空间小时按内容收口，避免浮层留出多余空白 | 原地留 | rationale 类默认原地保留 | 已处置-原地留 |
| src/components/base/anchored.ts | 159 | 打开时与内容变化时同步测量，必须在绘制前完成 | 迁 docs | 含 quirk/normative 资产句，需外部载体或人工确认后删除 | 已处置-迁 docs |
| src/components/base/anchored.ts | 166 | 打开期间跟踪渲染时无法预知的位置来源：浮层或触发元素尺寸变化、窗口尺寸变化、 / 任意滚动容器滚动。 / 对应 @floating-ui 的 autoUpdate，避免浮层停在旧位置。 | 原地留 | rationale 类默认原地保留 | 已处置-原地留 |
| src/components/base/ErrorBoundary.tsx | 13 | React 错误边界：子树任一渲染抛出异常时兜底为可见提示，避免整棵树卸载成纯白屏。 / 错误信息与脱敏诊断可一键复制； / 不持久化正文或凭据。 / 根边界包裹整个应用； / 消息区边界包裹单会话列表，单条消息渲染失败不拖垮全局。 | 原地留 | rationale 类默认原地保留 | 已处置-原地留 |
| src/components/chatInput/ChatInput.tsx | 134 | 欢迎页导入后会话 ID 不变，不能依赖卸载取消语音； / 订阅开始事件也覆盖快速完成的导入。 | 迁 docs | 含 quirk/normative 资产句，需外部载体或人工确认后删除 | 已处置-迁 docs |
| src/components/chatInput/ChatInput.tsx | 188 | 移动端不自动聚焦，避免一打开就弹出键盘 | 原地留 | rationale 类默认原地保留 | 已处置-原地留 |
| src/components/chatInput/ChatInput.tsx | 194 | 首次点击时手动聚焦，避免 Safari 把整个页面滚到输入框位置。 | 迁 docs | 含 quirk/normative 资产句，需外部载体或人工确认后删除 | 已处置-迁 docs |
| src/components/chatInput/DraftAttachments.tsx | 56 | 过大、格式不支持等重试无效的失败只提示原因，需删除后再发送 | 原地留 | rationale 类默认原地保留 | 已处置-原地留 |
| src/components/chatInput/DraftAttachments.tsx | 60 | 「上传失败」只显示重试图标，其余原因写在图片上：可重试时在图标下方，不可重试时贴底 | 迁 docs | 含 quirk/normative 资产句，需外部载体或人工确认后删除 | 已处置-迁 docs |
| src/components/chatInput/Spectrum.tsx | 13 | 低于底噪不起跳，避免环境噪声让柱子常亮 | 原地留 | rationale 类默认原地保留 | 已处置-原地留 |
| src/components/chatInput/Spectrum.tsx | 17 | 人声高频能量自然衰减，按倍频程补偿，避免右侧常年贴底 | 原地留 | rationale 类默认原地保留 | 已处置-原地留 |
| src/components/chatInput/Spectrum.tsx | 79 | 频段窄于一个 bin：在相邻 bin 之间线性插值，避免低频几根柱子完全同步 | 原地留 | rationale 类默认原地保留 | 已处置-原地留 |
| src/components/chatInput/Spectrum.tsx | 98 | 起几乎即时，落稍缓，避免闪烁又不拖尾 | 原地留 | rationale 类默认原地保留 | 已处置-原地留 |
| src/components/chatInput/useVoiceInput.ts | 11 | 录音依赖 getUserMedia，只在安全上下文可用（HTTPS、localhost、file://）。 / 普通 HTTP 页面上直接禁用入口，避免点击后必然失败。 | 原地留 | rationale 类默认原地保留 | 已处置-原地留 |
| src/components/files/FileCard.tsx | 9 | 文档文件卡片：图标 + 文件名 + 「扩展名 大小」或状态文案。 / 输入框内失败时描边和说明标红； / 可重试时显示刷新图标，不可重试时常显红色删除按钮。 / 消息里的不可重试文件保留普通边框和状态说明。 | 迁 docs | 含 quirk/normative 资产句，需外部载体或人工确认后删除 | 已处置-迁 docs |
| src/components/files/FileCard.tsx | 39 | 不可重试（过大、格式不支持）时保留文件图标并显示原因 | 迁 docs | 含 quirk/normative 资产句，需外部载体或人工确认后删除 | 已处置-迁 docs |
| src/components/learning/SafeSvg.tsx | 7 | 受控裸 SVG 渲染：先过结构性守卫，再由 DOMPurify 按 SVG 白名单净化。 / 守卫拒绝 / 净化失败统一降级为静态占位； / 不把未净化字符串交给 innerHTML。 / 不做 SVG → Mermaid 转换； / 未知视图类型走注册器拒绝路径。 | 原地留 | rationale 类默认原地保留 | 已处置-原地留 |
| src/components/markdown/MermaidDiagram.tsx | 19 | 流式阶段从 ref 取最新文本，避免每个片段都取消绘制； / 结束后立即绘制完整内容。 | 原地留 | rationale 类默认原地保留 | 已处置-原地留 |
| src/components/messages/MessageFile.tsx | 12 | 历史或失效附件的补传状态：只在还没有 serverId 时显示 | 原地留 | rationale 类默认原地保留 | 已处置-原地留 |
| src/components/messages/MessageFile.tsx | 22 | 消息里的附件： / - 图片：纯图片显示 120×120 缩略图，与文件混排时为 64×64； / 上传中显示 loading 蒙层， / 上传失败显示品牌色描边 + 中心重试图标（可重试）或 photo-error 图标（不可重试）。 / - 文件：显示文件卡片。 | 迁 docs | 含 quirk/normative 资产句，需外部载体或人工确认后删除 | 已处置-迁 docs |
| src/components/messages/MessageFile.tsx | 58 | 上传中：本地原件已在 IndexedDB，先垫在蒙层下显示，避免只有一块灰色占位 | 原地留 | rationale 类默认原地保留 | 已处置-原地留 |
| src/components/messages/MessageFile.tsx | 70 | 「上传失败」只显示状态，其余原因写在图片底部的渐变上 | 原地留 | rationale 类默认原地保留 | 已处置-原地留 |
| src/components/messages/MessageFile.tsx | 76 | 上传失败不可重试：保留缩略图，底部渐变显示原因 | 迁 docs | 含 quirk/normative 资产句，需外部载体或人工确认后删除 | 已处置-迁 docs |
| src/components/messages/MessageFile.tsx | 94 | 上传失败可重试：缩略图 + 红色描边 + 蒙层重试图标，原因在底部 | 原地留 | rationale 类默认原地保留 | 已处置-原地留 |
| src/components/messages/MessageList.tsx | 22 | 会话共用可重试的附件上传失败入口，覆盖当前提问与历史消息中的附件。 / 点击后按失败的回答重新补传附件并请求。 | 原地留 | rationale 类默认原地保留 | 已处置-原地留 |
| src/components/messages/MessageList.tsx | 96 | 切换版本后将选择器留在原位置，避免回答长短变化导致操作区跳出视口。 | 原地留 | rationale 类默认原地保留 | 已处置-原地留 |
| src/components/messages/ReadingBars.tsx | 1 | 朗读按钮 loading / playing 两态的动画竖条（4 根，SVG 绘制，随 mode 换动画与颜色）。 / playing 波形通过 SMIL 同步改变 rect 的 height 与 y，保持圆角形状和竖直居中。 / 两个高度极值之间使用 ease-in-out 插值； / prefers-reduced-motion 启用时显示静态帧。... | 迁 docs | 含 quirk/normative 资产句，需外部载体或人工确认后删除 | 已处置-迁 docs |
| src/components/messages/ReadingBars.tsx | 38 | 显式启动 SMIL 时间轴，支持容器初始处于暂停状态的 WebKit。 | 迁 docs | 含 quirk/normative 资产句，需外部载体或人工确认后删除 | 已处置-迁 docs |
| src/components/messages/ReadingBars.tsx | 108 | addListener 支持 iOS 12 的 MediaQueryList。 | 迁 docs | 含 quirk/normative 资产句，需外部载体或人工确认后删除 | 已处置-迁 docs |
| src/components/messages/useReplyView.ts | 15 | 将助手消息转换为界面渲染所需的回复视图数据：步骤时间线、正文、引用来源和搜索结果。 / 来源内容未变时复用 sources 数组，避免流式文本更新绕过 Markdown 的解析节流。 | 原地留 | rationale 类默认原地保留 | 已处置-原地留 |
| src/components/settings/ChannelModelSettings.tsx | 25 | 通道 / 模型 / 系统提示 / 审核等级 / 端点配置。 / 通道由用户显式选择； / 各通道 Key、地址、额外头隔离保存，不自动切换或回退。 | 原地留 | rationale 类默认原地保留 | 已处置-原地留 |
| src/components/settings/SettingsDialog.tsx | 205 | 学习工作区卡与复习进度始终保留； / 普通聊天衍生卡按勾选软删。 | 迁 docs | 含 quirk/normative 资产句，需外部载体或人工确认后删除 | 已处置-迁 docs |
| src/components/settings/SettingsDialog.tsx | 443 | `reason` 为失败原因的文案 key，展示时按当前语言翻译后填入 `message` 参数。 | 原地留 | rationale 类默认原地保留 | 已处置-原地留 |
| src/components/settings/SettingsDialog.tsx | 446 | 导出失败附带原因：预期的错误用对应文案作原因，其他错误用错误信息。 | 原地留 | rationale 类默认原地保留 | 已处置-原地留 |
| src/learning/ports/cardPort.ts | 1 | 全局记忆卡片 / 学习工作域端口与实体模型（ADR-004 单向依赖）。 / 领域编排只依赖本接口； / 浏览器 IndexedDB 适配与内存夹具分别实现。 / 来源锚点二分，不可混淆： / - 普通聊天卡（kind='chat'）引用真实 Session/Message ID； / - 学习域卡（kind='learning'）引用学习域自持的 Q... | 迁 docs | 含 quirk/normative 资产句，需外部载体或人工确认后删除 | 已处置-迁 docs |
| src/learning/ports/cardPort.ts | 134 | —— 扁平化索引字段（审核 N4：source.kind 同步落 sourceKind，避免索引 keypath 取嵌套字段）—— | 原地留 | rationale 类默认原地保留 | 已处置-原地留 |
| src/learning/ports/cardPort.ts | 154 | 连续整组失败轮次（不自动降级为单卡调度）。 | 原地留 | rationale 类默认原地保留 | 已处置-原地留 |
| src/learning/ports/cardPort.ts | 183 | 学习域问答版本记录：每条 LearningQa 即一个不可变版本记录。 | 迁 docs | 含 quirk/normative 资产句，需外部载体或人工确认后删除 | 已处置-迁 docs |
| src/learning/protocol/diagramBlock.ts | 6 | 13 类视图 kind 字面量（与 blocks.VIEW_KINDS 对齐； / 此处用 string 避免协议层反向依赖规则层）。 | 原地留 | rationale 类默认原地保留 | 已处置-原地留 |
| src/learning/services/archiveMapping.ts | 82 | 导入合并：同幂等键视为同一卡片。 / - 本机无记录：插入 incoming； / - 本机已有：保留本机调度字段（进度 / 难度 / 到期 / 历史），只补本机为空的内容字段； / - 内容也无缺失：kept。 | 原地留 | rationale 类默认原地保留 | 已处置-原地留 |
| src/learning/services/archiveMapping.ts | 101 | 调度状态以本机为准，显式不覆盖：status / interval / ease / due / reps / lapses / lastRating / history。 | 原地留 | rationale 类默认原地保留 | 已处置-原地留 |
| src/learning/services/backgroundFill.ts | 61 | 是否允许模型背景填充； / 默认关（D6），仅显式传 true 时启用。 | 原地留 | rationale 类默认原地保留 | 已处置-原地留 |
| src/learning/services/cardEligibility.ts | 1 | 成卡门槛判定（对照方案 §6.1 明细表）。 / 纯函数：输入归一化回合快照，输出是否可成卡 + 原因码。 / 口径（以明细表为准，N2）： / - `done` 且正文非空、非 refusal、非纯模板、含可教学内容：auto / semi-auto / manual 均可成卡； / - `stopped` 且有正文：仅 manual 可成卡（用户明... | 迁 docs | 含 quirk/normative 资产句，需外部载体或人工确认后删除 | 已处置-迁 docs |
| src/learning/services/cardIdempotency.ts | 1 | 幂等键与来源一致性校验。 / 纯函数，不访问存储。 / 幂等键在成卡前由「来源锚点 + 内容摘要」确定性生成； / 同一会话同一回复重复成卡命中同一键， / 检索到既有卡直接复用，不新建（N3：成卡前先查键，避免一键多卡）。 / 来源二分（R1 / 审核 §6.1）： / - chat：锚点真实 sessionId / questionMessageI... | 原地留 | rationale 类默认原地保留 | 已处置-原地留 |
| src/learning/services/cardIdempotency.ts | 53 | 校验来源锚点与 kind 一致，禁止聊天标识与学习域标识混用。 | 迁 docs | 含 quirk/normative 资产句，需外部载体或人工确认后删除 | 已处置-迁 docs |
| src/learning/services/cardPolicy.ts | 44 | 超大组软上限：30 卡 / 组； / 超出提示手动拆分，不静默截断。 | 原地留 | rationale 类默认原地保留 | 已处置-原地留 |
| src/learning/services/cardPolicy.ts | 50 | 会话卡组形态默认 B（拆分独立卡）； / 模式 A 连续组由会话显式开启。 | 原地留 | rationale 类默认原地保留 | 已处置-原地留 |
| src/learning/services/cardService.ts | 1 | 卡片领域编排服务：把规则层纯函数 + CardPort 端口组合成可被 UI / 聊天生命周期调用的操作。 / 普通聊天卡与学习域卡共用同一 CardPort； / 本模块不直连 idb / DOM / 网络，端口经工厂注入。 / 成卡口径（对照方案 §6 / §7 / §10）： / - 门槛、策略、幂等、背景拼装、组归组均复用纯函数规则； / - ... | 原地留 | rationale 类默认原地保留 | 已处置-原地留 |
| src/learning/services/cardService.ts | 56 | 聊天回合快照（纯数据，由聊天层映射，避免学习域反向依赖会话类型）。 | 原地留 | rationale 类默认原地保留 | 已处置-原地留 |
| src/learning/services/cardService.ts | 568 | 超窗 / 超上限的旧 building 组封口归档，避免遗留可被误复用的入口，再另起新组。 | 原地留 | rationale 类默认原地保留 | 已处置-原地留 |
| src/learning/services/clozeView.ts | 4 | 生成复习界面使用的挖空题面。 / 隐藏时复用成卡解析规则； / 揭示时只移除显式标记，不重写卡片快照。 | 原地留 | rationale 类默认原地保留 | 已处置-原地留 |
| src/learning/services/groupMachine.ts | 1 | 模式 A 连续卡组严格状态机（方案 §8.1–8.5 / D2）。 / 纯函数。 / 一轮判定：组内任一 active 卡 again / hard / 未答 → 整组 failed； / 全部 active 卡评分 ≥ good 才 passed。 / 失败整组重排、置顶重学，禁止单卡悄悄推进； / 孤儿 / 缺失 / 暂停 / 软删卡排除出计数，但... | 迁 docs | 含 quirk/normative 资产句，需外部载体或人工确认后删除 | 已处置-迁 docs |
| src/learning/services/groupMachine.ts | 51 | 超大组判定：超过软上限 30 提示手动拆分，不静默截断。 | 原地留 | rationale 类默认原地保留 | 已处置-原地留 |
| src/learning/services/groupMachine.ts | 61 | 状态迁移合法性； / 非法迁移返回 false（调用方不得落库）。 | 迁 docs | 含 quirk/normative 资产句，需外部载体或人工确认后删除 | 已处置-迁 docs |
| src/learning/services/groupMachine.ts | 79 | 一轮组判定。 / ratings 缺项视为未答。 / 缺卡（missingIds 非空）时即使全好也不允许自动 passed（note 标注，调用方需先补齐 / 处理孤儿）。 | 迁 docs | 含 quirk/normative 资产句，需外部载体或人工确认后删除 | 已处置-迁 docs |
| src/learning/services/policySettings.ts | 33 | 读取全局策略； / 缺失字段回退默认决策（D1 / N6）。 | 原地留 | rationale 类默认原地保留 | 已处置-原地留 |
| src/learning/services/srs.ts | 145 | 规则分型：含 view/SVG → diagram； / 含方法/步骤/代码线索 → cloze； / 否则 qa。 / keywords 优先取模型回答附带字段，否则本地轻量抽取。 | 原地留 | rationale 类默认原地保留 | 已处置-原地留 |
| src/learning/services/srs.ts | 171 | 挖空解析：显式 `==词==` 优先； / 否则用候选关键词在题面中命中替换，≤3 槽； / 抽不到返回 null。 | 原地留 | rationale 类默认原地保留 | 已处置-原地留 |
| src/learning/services/srs.ts | 238 | 新卡起步：组内已有稳定卡时取组主间隔一半，否则 1 天。 | 原地留 | rationale 类默认原地保留 | 已处置-原地留 |
| src/learning/services/svgSanitize.ts | 1 | 裸 SVG 安全前置守卫（纯函数，可在 Node 单测运行）。 / 这是 DOMPurify 运行时净化之外的结构性兜底：显式拒绝脚本、事件属性、伪协议与外来嵌入。 / 真正的标签 / 属性白名单净化由浏览器侧 SafeSvg 组件内 DOMPurify 完成，本模块不替代净化器。 | 迁 docs | 含 quirk/normative 资产句，需外部载体或人工确认后删除 | 已处置-迁 docs |
| src/learning/services/visualRegistry.ts | 1 | 可视化注册表：kind → normalize / validate。 / 平移自 vibe-learning `core/visual.js`。 / 纯数据规整与校验，不碰 DOM； / 非法契约降级到 generic，不抛崩溃。 / 各数组截断上限、actor 引用校验、数值校验逐类平移； / rel 白名单补校验（接收侧增强项）。 | 原地留 | rationale 类默认原地保留 | 已处置-原地留 |
| src/learning/services/workspaceQa.ts | 1 | 学习工作区问答编排：复用现有 Provider 门面（streamActiveMessage），不另起第二套通道 / 协议。 / 学习域自持 QA 版本记录：每条 LearningQa 携带自生成的 question/reply 版本 ID， / 不引用聊天 Session/Message； / 历史 QA 作为本地上下文拼装，不静默发起二次模型补全。... | 原地留 | rationale 类默认原地保留 | 已处置-原地留 |
| src/learning/services/workspaceQa.ts | 21 | 读取工作区历史 QA（最新在前由调用方展示），供面板回填上下文。 | 原地留 | rationale 类默认原地保留 | 已处置-原地留 |
| src/learning/services/workspaceQa.ts | 27 | 向活动通道提问并落一条 QA 版本记录； / 失败 / 中断均留痕，状态显式可辨。 | 原地留 | rationale 类默认原地保留 | 已处置-原地留 |
| src/learning/state/cardsStore.ts | 208 | v1 单工作区：缺省工作区记录不存在时补建，避免 QA 游离于工作区之外。 | 原地留 | rationale 类默认原地保留 | 已处置-原地留 |
| src/learning/storage/indexedDbCards.ts | 181 | 同步错误不会让事务自动回滚，显式中止，避免主存储留下半套记录。 | 原地留 | rationale 类默认原地保留 | 已处置-原地留 |
| src/learning/storage/memoryCards.ts | 1 | 记忆卡片 / 学习域内存夹具：不访问 IndexedDB / localStorage / DOM，供 Node 单测直接复用。 / 行为对齐浏览器适配：按 id 隔离； / 删除为软删，可恢复。 | 迁 docs | 含 quirk/normative 资产句，需外部载体或人工确认后删除 | 已处置-迁 docs |
| src/learning/storage/root.ts | 1 | 卡片 / 学习域存储组合根：普通聊天卡与学习域卡共用同一 CardPort 实例，不复制第二套 Provider。 / 浏览器默认落到 IndexedDB v12 适配； / Node 单测经 __setCardPortForTest 注入内存夹具。 | 迁 docs | 含 quirk/normative 资产句，需外部载体或人工确认后删除 | 已处置-迁 docs |
| src/main.tsx | 12 | 旧版 WebView 缺失的运行时方法先补齐，再启动应用。 | 迁 docs | 含 quirk/normative 资产句，需外部载体或人工确认后删除 | 已处置-迁 docs |
| src/services/adapters/scheduler.ts | 1 | 调度端口（TD-011）：把浏览器动画帧 / 定时器原语收口到适配层，领域编排（chat/store）只依赖端口接口， / 不直接调用 `requestAnimationFrame` / `cancelAnimationFrame`。 / 浏览器实现走 rAF； / Node 夹具用手动调度， / 便于在无头环境复现节流刷新的排程与 flush 时机，... | 迁 docs | 含 quirk/normative 资产句，需外部载体或人工确认后删除 | 已处置-迁 docs |
| src/services/adapters/scheduler.ts | 15 | 浏览器实现：优先 rAF； / 无 rAF 环境（SSR / 极旧环境）退化为 setTimeout 约一帧。 | 迁 docs | 含 quirk/normative 资产句，需外部载体或人工确认后删除 | 已处置-迁 docs |
| src/services/adapters/scheduler.ts | 90 | 基于调度端口构造单帧节流器； / 端口可替换为浏览器 rAF 或 Node 手动夹具。 | 迁 docs | 含 quirk/normative 资产句，需外部载体或人工确认后删除 | 已处置-迁 docs |
| src/services/adapters/visibility.ts | 6 | 浏览器实现：无 document 环境（SSR / 测试夹具）默认不隐藏。 | 迁 docs | 含 quirk/normative 资产句，需外部载体或人工确认后删除 | 已处置-迁 docs |
| src/services/api/client.ts | 14 | Anthropic 兼容接口的前缀 | 原地留 | rationale 类默认原地保留 | 已处置-原地留 |
| src/services/api/client.ts | 15 | 引用 Files API 上传的图片、调用 Anthropic 兼容 Files API 时必须携带 | 迁 docs | 含 quirk/normative 资产句，需外部载体或人工确认后删除 | 已处置-迁 docs |
| src/services/api/client.ts | 68 | DeepSeek 兼容接口的鉴权方式，也可使用 Authorization: Bearer。 | 原地留 | rationale 类默认原地保留 | 已处置-原地留 |
| src/services/api/client.ts | 88 | POST /anthropic/v1/files 上传附件（不设过期时间，会话里的历史附件一直可用）。 / purpose 为 null 时不传该字段（图片）； / purpose 必须排在 file 之前。 | 迁 docs | 含 quirk/normative 资产句，需外部载体或人工确认后删除 | 已处置-迁 docs |
| src/services/api/client.ts | 181 | 服务端没有提供错误内容时保持为空，不推测断流原因。 | 原地留 | rationale 类默认原地保留 | 已处置-原地留 |
| src/services/api/errors.ts | 101 | 上传失败里能识别出具体原因的情况； / 其余统一按「上传失败」处理 | 原地留 | rationale 类默认原地保留 | 已处置-原地留 |
| src/services/api/types.ts | 1 | Messages API（Anthropic 兼容格式）协议类型，只取本应用用到的部分。 / 文档：https://api-docs.deepseek.com/zh-cn/api/create-message / 声明 deepseek_web_search / deepseek_read_url 或设置 safety_check.level 为 hi... | 原地留 | rationale 类默认原地保留 | 已处置-原地留 |
| src/services/api/types.ts | 137 | 接口接受的调用块； / 历史只回传 kind 为 read_link 的调用 | 原地留 | rationale 类默认原地保留 | 已处置-原地留 |
| src/services/api/types.ts | 143 | 接口接受的搜索结果块； / 历史搜索结果不回传 | 原地留 | rationale 类默认原地保留 | 已处置-原地留 |
| src/services/attachments.ts | 64 | 上传失败在附件上显示的文案：与设计稿状态对应的用具体原因，其余统一「上传失败」。 / 服务端原文多为英文且较长，不直接展示。 | 原地留 | rationale 类默认原地保留 | 已处置-原地留 |
| src/services/attachments.ts | 92 | 文件数或存储空间达到上限：附件上只放得下「上传失败」，原因另用 toast 说明并引导删除旧文件 | 原地留 | rationale 类默认原地保留 | 已处置-原地留 |
| src/services/attachments.ts | 147 | 上传任务按附件的本地 id 登记：输入框选中即开始上传，全部成功后携带 serverId 发送， / 不会重复上传； / 导入的历史附件没有任务，发送前按本地原件补传。 / 任务只在内存里，历史附件补传未完成时，刷新后会在下次请求前重新上传。 | 原地留 | rationale 类默认原地保留 | 已处置-原地留 |
| src/services/attachments.ts | 277 | 取文件的 MIME：优先用浏览器给出的类型，缺失时按扩展名推断 | 迁 docs | 含 quirk/normative 资产句，需外部载体或人工确认后删除 | 已处置-迁 docs |
| src/services/chat/backup.ts | 10 | 导入、导出与全部删除串行处理，避免读取归档时数据被清空或两个替换事务交错。 | 原地留 | rationale 类默认原地保留 | 已处置-原地留 |
| src/services/chat/backup.ts | 21 | 导出为历史会话导出格式的 ZIP，可再次导入。 | 原地留 | rationale 类默认原地保留 | 已处置-原地留 |
| src/services/chat/backup.ts | 58 | 确认删除后调用：以空历史原子替换全部本地会话与附件，保留 API Key 和其他设置。 / includeChatCards 为 true 时同时软删普通聊天衍生卡； / 学习工作区卡与复习进度始终保留。 | 迁 docs | 含 quirk/normative 资产句，需外部载体或人工确认后删除 | 已处置-迁 docs |
| src/services/chat/branches.ts | 39 | 一次遍历收集兄弟版本； / 版本列表未变化时复用旧对象与索引，避免流式正文更新重绘历史消息。 | 原地留 | rationale 类默认原地保留 | 已处置-原地留 |
| src/services/chat/db.ts | 29 | 历史导入的暂存：导入过程中会话与原件只写入这两个存储，`sessions` / `files` 保持不变； / 全部校验通过后在一个事务中替换正式数据并清空暂存，失败时只清空暂存。 | 原地留 | rationale 类默认原地保留 | 已处置-原地留 |
| src/services/chat/db.ts | 135 | 打开失败后允许界面重试，避免一直复用已拒绝的 Promise。 | 原地留 | rationale 类默认原地保留 | 已处置-原地留 |
| src/services/chat/db.ts | 346 | 同步抛出的错误不会让事务自动回滚，需显式中止，避免只提交清空和部分移入。 | 原地留 | rationale 类默认原地保留 | 已处置-原地留 |
| src/services/chat/describe.ts | 22 | 导入的历史可能来自不同版本； / 不识别的文案沿用保存时的原文。 | 原地留 | rationale 类默认原地保留 | 已处置-原地留 |
| src/services/chat/describe.ts | 27 | 历史补传错误刷新后仍需说明原因，恢复沿用附件卡片或重新生成。 | 原地留 | rationale 类默认原地保留 | 已处置-原地留 |
| src/services/chat/describe.ts | 53 | 导入的拒绝回复优先展示归档中的模板，普通正文仍不可展示。 | 迁 docs | 含 quirk/normative 资产句，需外部载体或人工确认后删除 | 已处置-迁 docs |
| src/services/chat/drafts.ts | 32 | 草稿文本序列化（TD-017）：文本本身可直接入库，这里保留收口函数便于后续加转义/版本号。 / 附件 File 对象不可序列化，不持久化； / 刷新/重启后附件需重新选择。 | 迁 docs | 含 quirk/normative 资产句，需外部载体或人工确认后删除 | 已处置-迁 docs |
| src/services/chat/drafts.ts | 41 | 按 KV 端口构造草稿 store：草稿文本按会话键持久化，刷新/重启后惰性恢复； / 附件仅存内存。 / 浏览器默认实例绑定 localKv； / 单测可注入内存 KvPort 复跑写入与恢复规则。 | 迁 docs | 含 quirk/normative 资产句，需外部载体或人工确认后删除 | 已处置-迁 docs |
| src/services/chat/drafts.ts | 119 | 避免在第三方 OpenAI 兼容端点下把附件跨通道发到错误的 Files 端点（ADR-005 决策 4）。 | 原地留 | rationale 类默认原地保留 | 已处置-原地留 |
| src/services/chat/drafts.ts | 197 | 删除会话或替换历史成功后，释放尚未发送的草稿及上传任务，并清除持久化文本。 | 原地留 | rationale 类默认原地保留 | 已处置-原地留 |
| src/services/chat/drafts.ts | 226 | 浏览器默认实例：KV 端口绑定 localStorage。 | 迁 docs | 含 quirk/normative 资产句，需外部载体或人工确认后删除 | 已处置-迁 docs |
| src/services/chat/history/errors.ts | 3 | 导入导出失败的原因，key 对应界面提示文案。 | 原地留 | rationale 类默认原地保留 | 已处置-原地留 |
| src/services/chat/history/format.ts | 1 | 历史会话导出产物（deepseek_data-*.zip）的类型定义。 / - 时间均为 UTC RFC 3339、Z 结尾，小数秒精度不固定； / - 消息树按 id 排序和引用； / - 可空字段用 null 表示； / 可选字段允许缺省。 | 原地留 | rationale 类默认原地保留 | 已处置-原地留 |
| src/services/chat/history/format.ts | 35 | 用户当前停留的消息，线性化消息树的唯一依据 | 迁 docs | 含 quirk/normative 资产句，需外部载体或人工确认后删除 | 已处置-迁 docs |
| src/services/chat/history/format.ts | 83 | 服务端模板（过载、内容过滤、超长等），不能当正常回答放进上下文 | 迁 docs | 含 quirk/normative 资产句，需外部载体或人工确认后删除 | 已处置-迁 docs |
| src/services/chat/history/format.ts | 168 | 图片导出成功时为 ZIP 条目名，否则为 null； / 条目也可能不存在 | 原地留 | rationale 类默认原地保留 | 已处置-原地留 |
| src/services/chat/history/importArchive.ts | 266 | 批次不在此直写主存储，交回会话提交事务与会话记录同事务提交，避免跨域半状态。 | 原地留 | rationale 类默认原地保留 | 已处置-原地留 |
| src/services/chat/history/schema.ts | 13 | 按格式定义校验，返回只含已定义字段的新对象：容器与元数据严格校验，无法解析的内容片段丢弃。 / 可空字段必须显式为 null； / 可选字段允许缺省，存在时严格校验。 | 迁 docs | 含 quirk/normative 资产句，需外部载体或人工确认后删除 | 已处置-迁 docs |
| src/services/chat/history/schema.ts | 46 | Date 只保留毫秒； / 校验时补齐/截断精度，返回时保留原文，避免丢失微秒或纳秒。 | 原地留 | rationale 类默认原地保留 | 已处置-原地留 |
| src/services/chat/history/schema.ts | 189 | 单个内容片段不兼容不影响其余消息； / 容器、元数据和后续消息树校验仍严格执行。 | 原地留 | rationale 类默认原地保留 | 已处置-原地留 |
| src/services/chat/history/schema.ts | 224 | 会话 ID 用于拼接条目名，不能含路径分隔符 | 迁 docs | 含 quirk/normative 资产句，需外部载体或人工确认后删除 | 已处置-迁 docs |
| src/services/chat/history/schema.ts | 230 | 版本号用于校验归档格式兼容性； / v3 无学习域分区按空卡片读取，字段结构由各字段校验函数保证。 | 原地留 | rationale 类默认原地保留 | 已处置-原地留 |
| src/services/chat/history/toArchive.ts | 170 | 已有的模板直接沿用，避免反复导入导出时重复追加提示。 | 原地留 | rationale 类默认原地保留 | 已处置-原地留 |
| src/services/chat/history/toLocal.ts | 234 | 按 id 排序还原消息树：父消息的 id 必须更小、角色交替、根为提问。 / current_message_id 到根的路径为当前分支； / 其余节点默认选中 id 最大的子消息。 | 迁 docs | 含 quirk/normative 资产句，需外部载体或人工确认后删除 | 已处置-迁 docs |
| src/services/chat/history/toLocal.ts | 298 | 图片只能在本会话目录下，同一条目不能对应不同文件。 | 迁 docs | 含 quirk/normative 资产句，需外部载体或人工确认后删除 | 已处置-迁 docs |
| src/services/chat/history/zipReader.ts | 94 | ZIP64、分卷与加密文件不属于导出格式，一律拒绝。 | 迁 docs | 含 quirk/normative 资产句，需外部载体或人工确认后删除 | 已处置-迁 docs |
| src/services/chat/history/zipReader.ts | 194 | 只允许 deflate 选项、data descriptor 与 UTF-8 标志。 | 迁 docs | 含 quirk/normative 资产句，需外部载体或人工确认后删除 | 已处置-迁 docs |
| src/services/chat/history/zipReader.ts | 210 | 目录和同名文件也不能互相覆盖。 | 迁 docs | 含 quirk/normative 资产句，需外部载体或人工确认后删除 | 已处置-迁 docs |
| src/services/chat/history/zipReader.ts | 356 | 读完正文再检查描述符，避免提前跳到条目末尾。 | 原地留 | rationale 类默认原地保留 | 已处置-原地留 |
| src/services/chat/history/zipWriter.ts | 18 | 与读取端保持相同路径规则，成品必须能再次导入。 | 迁 docs | 含 quirk/normative 资产句，需外部载体或人工确认后删除 | 已处置-迁 docs |
| src/services/chat/history/zipWriter.ts | 34 | 拒绝孤立代理项，避免编码时替换成 U+FFFD 后改变附件的关联路径。 | 原地留 | rationale 类默认原地保留 | 已处置-原地留 |
| src/services/chat/history/zipWriter.ts | 41 | STORE 流式写入； / 成品必须能再次导入。 | 迁 docs | 含 quirk/normative 资产句，需外部载体或人工确认后删除 | 已处置-迁 docs |
| src/services/chat/latestReminder.ts | 18 | 模型约定的五项信息； / 日期与星期使用浏览器本地时区，避免 UTC 日期跨日。 | 迁 docs | 含 quirk/normative 资产句，需外部载体或人工确认后删除 | 已处置-迁 docs |
| src/services/chat/learningHook.ts | 78 | 手动把一条回复存为卡片； / 消息序列由调用方从聊天仓库传入，避免钩子反向依赖会话仓库。 | 原地留 | rationale 类默认原地保留 | 已处置-原地留 |
| src/services/chat/reply.ts | 68 | 把一个流式事件合并进回复：只追加可识别的内容块，用本次请求的临时索引映射处理增量。 / 跳过的块不占位； / 续写直接追加到已有内容之后，message_delta 更新结束原因与累计用量。 | 原地留 | rationale 类默认原地保留 | 已处置-原地留 |
| src/services/chat/reply.ts | 87 | 客户端工具内容不保存； / 未完成的工具往返也不能作为续写前缀。 | 迁 docs | 含 quirk/normative 资产句，需外部载体或人工确认后删除 | 已处置-迁 docs |
| src/services/chat/reply.ts | 139 | 回复结束：未结束的思考块以当前时间收尾。 / 安全拒绝（stop_reason: refusal）时已下发的思考与正文不能撤回，按协议要求由客户端丢弃，只保留工具块。 | 迁 docs | 含 quirk/normative 资产句，需外部载体或人工确认后删除 | 已处置-迁 docs |
| src/services/chat/reply.ts | 166 | 只有正常达到输出上限或被停止的回复可续写，报错回复不能续写。 / 末条限制由调用方判断，拒绝和客户端工具调用不能续写。 / 本轮含服务端工具调用或结果（含 READ_LINK 和孤立结果块）的回复不能续写。 / 服务端模板提示不能作为续写前缀。 | 迁 docs | 含 quirk/normative 资产句，需外部载体或人工确认后删除 | 已处置-迁 docs |
| src/services/chat/reply.ts | 215 | assistant 的内容块按历史与续写场景转换： / - 历史思考及其签名不回传； / 开启思考时续写只保留本轮非空白思考及其签名； / - 文本块去掉 citations（服务端忽略）。 / 相邻文本直接拼接，被思考或工具隔开的文本用空行连接； / 省略历史思考后仍保留其前后正文的空行； / - 工具调用和结果只保留 kind 为 read_lin... | 原地留 | rationale 类默认原地保留 | 已处置-原地留 |
| src/services/chat/reply.ts | 262 | 续写保留本轮思考，历史轮次的思考省略。 | 原地留 | rationale 类默认原地保留 | 已处置-原地留 |
| src/services/chat/reply.ts | 286 | 历史中会进入请求上下文的轮次：提问后紧跟可用回答的才保留 | 原地留 | rationale 类默认原地保留 | 已处置-原地留 |
| src/services/chat/reply.ts | 320 | 历史提问没有文字、附件也都没有 serverId 时，提问为空，连同回答一起省略。 | 原地留 | rationale 类默认原地保留 | 已处置-原地留 |
| src/services/chat/reply.ts | 331 | 没有非空白正文或有效思考时直接重发原问题，避免服务端拒绝空 Prefill。 | 原地留 | rationale 类默认原地保留 | 已处置-原地留 |
| src/services/chat/store.ts | 55 | 阅读链接始终开启（仅工具能力可用的通道），智能搜索开关控制是否另行声明搜索工具（含边想边搜）。 | 迁 docs | 含 quirk/normative 资产句，需外部载体或人工确认后删除 | 已处置-迁 docs |
| src/services/chat/store.ts | 78 | 历史导入或全部删除期间锁定交互，提交成功前仍展示原有记录。 | 原地留 | rationale 类默认原地保留 | 已处置-原地留 |
| src/services/chat/store.ts | 128 | 节流刷新调度端口（TD-011）； / 默认浏览器 rAF，单测可替换为手动调度夹具。 | 迁 docs | 含 quirk/normative 资产句，需外部载体或人工确认后删除 | 已处置-迁 docs |
| src/services/chat/store.ts | 263 | 离开前先合并尚未绘制的增量； / 隐藏期间浏览器可能暂停动画帧。 / DOM 事件绑定见 adapters/persistence.ts。 | 迁 docs | 含 quirk/normative 资产句，需外部载体或人工确认后删除 | 已处置-迁 docs |
| src/services/chat/store.ts | 374 | 读取期间可能已在列表重命名，保留最新元数据，不能让旧读取覆盖它。 | 迁 docs | 含 quirk/normative 资产句，需外部载体或人工确认后删除 | 已处置-迁 docs |
| src/services/chat/store.ts | 415 | 替换历史对话：先写入暂存，成功后原子替换旧记录； / 学习批次与会话记录并入同一事务提交。 / 写入为空即删除全部会话与附件。 / 期间停止生成并禁止修改会话； / 失败时清除暂存，保留原有记录。 | 迁 docs | 含 quirk/normative 资产句，需外部载体或人工确认后删除 | 已处置-迁 docs |
| src/services/chat/store.ts | 430 | 已开始的单条删除先同步到内存，避免本次替换失败后列表残留已被删除的记录。 | 原地留 | rationale 类默认原地保留 | 已处置-原地留 |
| src/services/chat/store.ts | 527 | 等本会话的流收尾，避免删除之后又被收尾保存写回来。 | 原地留 | rationale 类默认原地保留 | 已处置-原地留 |
| src/services/chat/store.ts | 806 | 将 serverId 写回所有引用同一附件的消息。 / 传入 null 会清除超限旧图的 ID，触发补传。 / 尺寸标记随有效 ID 保存，因为本地保留的是原图，刷新后可以直接复用已检查的上传副本。 | 原地留 | rationale 类默认原地保留 | 已处置-原地留 |
| src/services/chat/store.ts | 833 | 附件的服务端 id：已有直接用； / 正在上传的等待同一任务； / 否则读取本地原件补传。 / 本地也没有原件（导入的文档附件只有元数据）时返回 null，该附件只展示、不进入请求。 | 原地留 | rationale 类默认原地保留 | 已处置-原地留 |
| src/services/chat/store.ts | 856 | 用会话里的最新消息替换请求快照：重传前会重置附件的 serverId，快照必须跟着更新 | 迁 docs | 含 quirk/normative 资产句，需外部载体或人工确认后删除 | 已处置-迁 docs |
| src/services/chat/store.ts | 872 | 发送前补齐附件的 serverId。 / - 本轮提问的附件并行补齐，任一失败则整体失败，已成功的照常写回，重试时复用成功结果； / - 历史轮次（仅进入上下文的）中没有 serverId 的附件，多为导入的图片：从最新的消息往前逐张补传， / 失败静默跳过，该附件不进入本次请求，下次发送时再试。 | 原地留 | rationale 类默认原地保留 | 已处置-原地留 |
| src/services/chat/store.ts | 881 | 否则快照里仍是旧 id，补传会直接复用它。 | 原地留 | rationale 类默认原地保留 | 已处置-原地留 |
| src/services/chat/store.ts | 952 | 用补齐后的会话重新取历史与提问，保证请求里都是 serverId | 原地留 | rationale 类默认原地保留 | 已处置-原地留 |
| src/services/chat/store.ts | 1142 | 已收到 message_delta 的结束原因，只是缺了结尾的 message_stop | 原地留 | rationale 类默认原地保留 | 已处置-原地留 |
| src/services/chat/types.ts | 46 | 思考块：thinking_delta 累积，签名随 signature_delta 到达； / 历史轮次的思考服务端会丢弃，不回传 | 原地留 | rationale 类默认原地保留 | 已处置-原地留 |
| src/services/chat/types.ts | 51 | content_block_start 的时间； / 没有事件时间的历史块缺省 | 原地留 | rationale 类默认原地保留 | 已处置-原地留 |
| src/services/chat/types.ts | 68 | 服务端工具调用与结果块按协议原样保存； / 历史请求只回传 read_link 调用与结果 | 原地留 | rationale 类默认原地保留 | 已处置-原地留 |
| src/services/chat/types.ts | 87 | 本轮请求的系统信息快照； / 各回答版本独立保存，续写沿用。 / 历史消息中缺省的快照保持为空。 | 原地留 | rationale 类默认原地保留 | 已处置-原地留 |
| src/services/chat/types.ts | 126 | 显式提取字段，避免将完整会话的消息带进列表。 | 原地留 | rationale 类默认原地保留 | 已处置-原地留 |
| src/services/chat/view.ts | 239 | 模板统一由 describeReply 展示，不能混入模型正文或工具步骤前的说明文字。 | 迁 docs | 含 quirk/normative 资产句，需外部载体或人工确认后删除 | 已处置-迁 docs |
| src/services/compat.ts | 1 | 旧版 WebView 运行时垫片（TD-004 兼容兜底）。 / 背景：minSdk 24 对应 Android 7.0，系统 WebView 内核可能明显滞后于桌面 Chromium。 / 部分 ES2022 运行时方法（Object.hasOwn、Array.prototype.at、Object.fromEntries） / 是方法而非语法，SW... | 迁 docs | 含 quirk/normative 资产句，需外部载体或人工确认后删除 | 已处置-迁 docs |
| src/services/compat.ts | 10 | 与 Object.hasOwn 等价的纯函数（不依赖内核是否实现该方法），便于单测与降级路径使用。 | 迁 docs | 含 quirk/normative 资产句，需外部载体或人工确认后删除 | 已处置-迁 docs |
| src/services/diagnostics/collector.ts | 43 | 对错误文本做脱敏：命中的凭据片段替换为 `***`，避免采集器把密钥带进诊断文本。 | 原地留 | rationale 类默认原地保留 | 已处置-原地留 |
| src/services/diagnostics/collector.ts | 52 | 把任意 URL 收敛为协议 + 主机 + 路径名，丢弃查询串、哈希、用户名口令。 / 解析失败返回占位串，不抛出，避免采集器自身成为新的白屏源。 | 原地留 | rationale 类默认原地保留 | 已处置-原地留 |
| src/services/diagnostics/collector.ts | 159 | 挂载全局错误与请求采集。 / 幂等； / 非浏览器环境直接返回。 / 包裹 fetch 只记录 URL，不修改请求/响应内容。 | 迁 docs | 含 quirk/normative 资产句，需外部载体或人工确认后删除 | 已处置-迁 docs |
| src/services/markdown/highlight.ts | 98 | 支持高亮时返回 Prism 语言名，否则返回 null | 原地留 | rationale 类默认原地保留 | 已处置-原地留 |
| src/services/markdown/mermaid.ts | 20 | 串行执行初始化和绘制，避免不同图表互相覆盖 Mermaid 的全局配置。 | 原地留 | rationale 类默认原地保留 | 已处置-原地留 |
| src/services/providers/config.ts | 1 | Provider 通道配置：纯函数 schema、默认值与归一规则，不触碰 DOM / 网络。 / 通道（Provider）是协议层抽象：上层（chat/store、reply 归集）只消费统一内部请求与内部事件， / 不感知 Anthropic / OpenAI 兼容线差异。 / 各通道的端点、Key、额外请求头在本地隔离存储， / 不隐式继承或混用... | 原地留 | rationale 类默认原地保留 | 已处置-原地留 |
| src/services/providers/config.ts | 20 | 默认端点（DeepSeek 官方开放 API）； / 可在设置里改为其他 OpenAI 兼容服务。 | 原地留 | rationale 类默认原地保留 | 已处置-原地留 |
| src/services/providers/config.ts | 26 | Anthropic 兼容线可用模型预设（现有默认 deepseek-flash 不改动）。 | 原地留 | rationale 类默认原地保留 | 已处置-原地留 |
| src/services/providers/config.ts | 28 | OpenAI 兼容线可用模型预设（实测 /v1/models 与 Anthropic 线返回同一批模型 id： / deepseek-flash、deepseek-v4-pro； / 不存在 deepseek-chat / deepseek-reasoner）。 | 原地留 | rationale 类默认原地保留 | 已处置-原地留 |
| src/services/providers/config.ts | 51 | 归一化 baseUrl：去尾部斜杠； / 空串回退默认值； / 不接受 file:// 等非 http(s)。 | 原地留 | rationale 类默认原地保留 | 已处置-原地留 |
| src/services/providers/config.ts | 107 | Anthropic 兼容线当前具备 Files / 语音 / 原生工具能力。 | 原地留 | rationale 类默认原地保留 | 已处置-原地留 |
| src/services/providers/config.ts | 114 | OpenAI 兼容线：本期不接 Files API 与 DeepSeek 语音工具； / 工具调用仅做基本归一， / 不静默把搜索/附件请求发到不支持的通道。 | 原地留 | rationale 类默认原地保留 | 已处置-原地留 |
| src/services/providers/index.ts | 1 | Provider 门面：按当前活动通道把请求路由到 Anthropic 兼容线或 OpenAI 兼容线。 / 上层（chat/store、reply 归集）只消费统一内部请求与内部事件，不感知协议差异。 / 约束（ADR-005 决策 4 / ADR-004 分层）： / - 通道由用户在设置里显式选择； / 禁止自动切换、自动换 Key、跨通道重试或... | 迁 docs | 含 quirk/normative 资产句，需外部载体或人工确认后删除 | 已处置-迁 docs |
| src/services/providers/index.ts | 51 | 校验活动通道凭据； / 不切换通道、不回退另一条线。 | 原地留 | rationale 类默认原地保留 | 已处置-原地留 |
| src/services/providers/index.ts | 64 | 校验刚输入的凭据（活动通道的端点 / 额外头，Key 用输入值）； / 仅在显式保存时才写入，不切换通道、不回退另一条线。 | 原地留 | rationale 类默认原地保留 | 已处置-原地留 |
| src/services/providers/openai.ts | 1 | OpenAI 兼容 Provider 的网络编排：把统一内部请求发到 OpenAI `/v1/chat/completions`， / SSE 帧交给纯函数编解码（openaiCodec.ts）归一为内部事件。 / 边界（ADR-005 决策 4/5）： / - 本通道不接 Files API、不接 DeepSeek 语音工具（能力声明见 config... | 原地留 | rationale 类默认原地保留 | 已处置-原地留 |
| src/services/providers/openai.ts | 21 | 走 OpenAI 兼容流式通道； / 非 2xx / 非 SSE / 非 JSON 错误归一为 ApiError。 | 原地留 | rationale 类默认原地保留 | 已处置-原地留 |
| src/services/providers/openaiCodec.ts | 1 | OpenAI 兼容线的纯函数编解码：内部请求 ↔ OpenAI 消息、OpenAI SSE 帧 ↔ 内部事件。 / 不触碰 DOM / 网络 / 本地存储，可在 Node 单测中直接复跑。 | 原地留 | rationale 类默认原地保留 | 已处置-原地留 |
| src/services/providers/openaiCodec.ts | 47 | 从内部消息块里抽取纯文本（OpenAI 兼容线不回传文件/工具块）。 | 原地留 | rationale 类默认原地保留 | 已处置-原地留 |
| src/services/providers/openaiCodec.ts | 74 | 构造 OpenAI 兼容请求（不含网络副作用）。 | 原地留 | rationale 类默认原地保留 | 已处置-原地留 |
| src/services/settings.ts | 26 | 兼容旧字段：当前活动通道的 Key（供既有读取路径使用）； / 与活动通道键保持同步。 | 原地留 | rationale 类默认原地保留 | 已处置-原地留 |
| src/services/settings.ts | 44 | 调试诊断面板开关（默认关）：仅控制可见性，错误采集在边界/全局监听内始终进行。 | 迁 docs | 含 quirk/normative 资产句，需外部载体或人工确认后删除 | 已处置-迁 docs |
| src/services/settings.ts | 71 | 位置选择模式跟随浏览器语言，与应用内选择的界面语言无关。 | 迁 docs | 含 quirk/normative 资产句，需外部载体或人工确认后删除 | 已处置-迁 docs |
| src/services/settings.ts | 75 | 按 KV 端口构建设置 store； / 不直接引用 localStorage。 / 默认用浏览器 localKv； / 测试可注入内存 KvPort 复跑同一套初始化与写入规则。 | 迁 docs | 含 quirk/normative 资产句，需外部载体或人工确认后删除 | 已处置-迁 docs |
| src/services/settings.ts | 122 | 一次性迁移：旧单键 → Anthropic 通道键，迁移后清掉旧键，避免两处凭据并存。 | 原地留 | rationale 类默认原地保留 | 已处置-原地留 |
| src/services/settings.ts | 274 | 保存到当前活动通道（兼容旧入口）。 | 原地留 | rationale 类默认原地保留 | 已处置-原地留 |
| src/services/settings.ts | 301 | 浏览器默认实例：KV 端口绑定 localStorage。 | 迁 docs | 含 quirk/normative 资产句，需外部载体或人工确认后删除 | 已处置-迁 docs |
| src/services/speech/readAloud.ts | 76 | 开始朗读一条回复的正文； / 同一条正在朗读时调用等于停止。 / 必须在点击事件中同步调用：AudioContext 需要用户手势才能出声。 | 迁 docs | 含 quirk/normative 资产句，需外部载体或人工确认后删除 | 已处置-迁 docs |
| src/services/speech/readAloud.ts | 90 | 语音能力随通道声明：不支持语音的通道不静默跨通道发 TTS 请求。 | 原地留 | rationale 类默认原地保留 | 已处置-原地留 |
| src/services/speech/recorder.ts | 1 | 录音并编码为 ASR 接受的 WAV（单声道、16-bit PCM、16kHz）。 / AudioContext 以 16kHz 创建，浏览器负责重采样； / ScriptProcessorNode 采集 PCM 样本。 / 录音处理在页面内完成。 | 迁 docs | 含 quirk/normative 资产句，需外部载体或人工确认后删除 | 已处置-迁 docs |
| src/services/speech/recorder.ts | 41 | 初始化可能只完成了一部分； / 单个节点断开失败也不能阻止麦克风释放。 | 迁 docs | 含 quirk/normative 资产句，需外部载体或人工确认后删除 | 已处置-迁 docs |
| src/services/speech/recorder.ts | 59 | 频谱分析用：串在录音链路中间（原样透传），WebKit 不会处理未连到输出的分析节点 | 迁 docs | 含 quirk/normative 资产句，需外部载体或人工确认后删除 | 已处置-迁 docs |
| src/services/speech/recorder.ts | 81 | 在 await getUserMedia 之后创建，iOS 上可能处于 suspended | 迁 docs | 含 quirk/normative 资产句，需外部载体或人工确认后删除 | 已处置-迁 docs |
| src/services/storage/indexedDbSession.ts | 3 | IndexedDB 适配：把 db.ts 的 idb 读写收拢成 SessionPort 接口。 / 领域编排（store.ts / attachments / history 导入导出）面向 SessionPort 调用； / 具体浏览器存储绑定由这里完成。 / db.ts 仅作端口适配实现。 | 迁 docs | 含 quirk/normative 资产句，需外部载体或人工确认后删除 | 已处置-迁 docs |
| src/services/storage/localKv.ts | 25 | 存储不可用时只在内存中生效 | 迁 docs | 含 quirk/normative 资产句，需外部载体或人工确认后删除 | 已处置-迁 docs |
| src/services/storage/memory.ts | 3 | 内存夹具实现：不访问 localStorage / IndexedDB / DOM，供 Node 单测直接复用。 / 行为对齐浏览器适配：会话与附件按 id 隔离； / 暂存区在 commit 时整体替换正式数据。 | 迁 docs | 含 quirk/normative 资产句，需外部载体或人工确认后删除 | 已处置-迁 docs |
| src/services/storage/ports.ts | 3 | 存储抽象端口（ADR-004）：领域编排只依赖这里的接口，不直接触碰 localStorage、idb 或 DOM。 / 具体实现分两类适配：浏览器适配（localStorage / IndexedDB）与内存夹具（Node 单测）。 | 迁 docs | 含 quirk/normative 资产句，需外部载体或人工确认后删除 | 已处置-迁 docs |
| src/services/storage/ports.ts | 21 | 会话与附件读写端口； / IndexedDB 为浏览器适配实现，内存夹具用于单测。 | 迁 docs | 含 quirk/normative 资产句，需外部载体或人工确认后删除 | 已处置-迁 docs |
| src/utils/clipboard.ts | 8 | 剪贴板权限受限时尝试兼容方式。 | 原地留 | rationale 类默认原地保留 | 已处置-原地留 |
| src/utils/clipboard.ts | 11 | 兼容手机通过局域网 HTTP 访问的情况。 | 原地留 | rationale 类默认原地保留 | 已处置-原地留 |
| src/utils/resizeUploadImage.ts | 56 | 浏览器可能回退到 PNG，上传文件的后缀以实际编码为准。 | 迁 docs | 含 quirk/normative 资产句，需外部载体或人工确认后删除 | 已处置-迁 docs |
| test/attachmentsGate.test.ts | 4 | 构建期常量在 node 单测环境未注入； / 先给一个非空占位，避免 client.ts 模块求值即 ReferenceError。 | 原地留 | rationale 类默认原地保留 | 已处置-原地留 |
| test/attachmentsGate.test.ts | 15 | M1 能力门禁单测：OpenAI 兼容线 files=false 时，附件入口与编排必须在发起 Files 请求前短路。 / 可观察的编排接缝：uploadAttachment 是唯一向 useUploads.tasks 写入 uploading 任务记录的地方； / 因此任务记录为空即证明上传编排 0 次调用，未进入 enqueueUpload → ... | 迁 docs | 含 quirk/normative 资产句，需外部载体或人工确认后删除 | 已处置-迁 docs |
| test/attachmentsGate.test.ts | 60 | 直接挂一张草稿附件，模拟历史附件卡片上的重试入口（绕过按钮直传的路径）。 | 原地留 | rationale 类默认原地保留 | 已处置-原地留 |
| test/compat.test.ts | 27 | 模拟内核缺失：删除后重装应补齐。 | 迁 docs | 含 quirk/normative 资产句，需外部载体或人工确认后删除 | 已处置-迁 docs |
| test/learningArchiveTransaction.test.ts | 19 | 本机既有一张卡，导入不得破坏它。 | 迁 docs | 含 quirk/normative 资产句，需外部载体或人工确认后删除 | 已处置-迁 docs |
| test/mermaidContract.test.ts | 7 | Mermaid 普通聊天链路静态契约（方案 §12.1 / R5）。 / 不引入 jsdom、不伪造组件单测； / 只锁：围栏大小写不敏感触发、懒加载、strict 安全级别、串行队列、图片标签转义、 / 唯一 SVG 注入点、用户消息纯文本不渲染 Markdown。 / 学习域不重复实现 Mermaid 链路。 | 迁 docs | 含 quirk/normative 资产句，需外部载体或人工确认后删除 | 已处置-迁 docs |
| test/structure.test.ts | 7 | 依赖方向结构测试（对照 docs/reference/harness-engineering-review.md §2.1）。 / 纯静态扫描源码 import 边，把分层约定固化成机械门禁； / 不引入 jsdom / 新测试框架。 / 断言： / 1. / 协议层 services/api/** 不得反向依赖领域层 services/chat/**... | 迁 docs | 含 quirk/normative 资产句，需外部载体或人工确认后删除 | 已处置-迁 docs |
| test/structure.test.ts | 232 | 去掉字符串字面量与注释后再判定，避免把类型字面量 'document'、注释里的 window.open 误判为副作用。 | 原地留 | rationale 类默认原地保留 | 已处置-原地留 |

## 处置摘要（阶段 B，2026-12-29 执行）

- 处置状态统计：已处置-原地留 129 块；已处置-迁 docs 88 块；未处置 0 块。
- 迁 docs 去向：`docs/architecture.md`（§2.1 展示层怪癖、§2.2.2 会话领域规则要点、§2.3 Files 上传要点、§2.4 适配层要点、§2.2.1 成卡门槛/组状态机、§4 归档格式要点、新增 §6 WebView/旧内核兼容基线与怪癖、§7 参考对照原 §6 顺延）；学习域规则核对后由 `docs/decisions.md` ADR-008/009/010/012 与 architecture §2.2.1 已承载，源码仅精简为指针注释；`docs/feature-matrix.md` 仅作引用未改动。
- 删除 / 精简统计：88 个迁 docs 块分布在 50 个文件；其中 48 个文件有注释删除 / 精简 / 指针化改动（含 test/ 5 个），完全删除注释行约 30 处，其余压缩为单行指针（`见 docs/architecture.md §x` / `见 docs/decisions.md ADR-xxx`）；`src/services/attachments.ts` 与 `src/services/chat/history/format.ts` 的资产句属必要 API/字段说明，保留原文。未改动任何代码逻辑、导出签名与测试断言语义。
- 保留说明（整块未删、仅压缩或保留原文）：
  - `src/services/chat/history/format.ts` L35/L83 为类型字段契约注释，属必要 API 文档，保留原文；事实已并入 architecture §4。
  - `src/services/attachments.ts` `resolveMimeType` JSDoc 为普通函数说明，保留原文；事实已并入 §2.2.2。
  - `src/services/compat.ts` `hasOwn` JSDoc、`src/services/api/client.ts` FILES_BETA 前缀行等普通说明保留。
  - 多处块改写为「规则见 docs/...」单行指针，避免丢失本地定位。
- 门禁结果（每批执行，`unset` 代理后）：`pnpm type` 退出 0（5 批全过）；`pnpm test` 259 例全过、0 fail（5 批全过）；`pnpm lint` 0 warnings / 0 errors（5 批全过）。
- 未 commit；工作产物仅 `docs/architecture.md` 修订、48 个 web 源码/测试文件注释精简、`work/comment-scan-probe/out/inventory.md` 状态更新。
