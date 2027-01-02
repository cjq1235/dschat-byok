// 生成 DeepChat 产品功能图与用户流程图 SVG（一次性脚本，产物在 docs/diagrams/）
// 运行：node work/gen-diagrams.mjs
import { writeFileSync } from 'node:fs'

const esc = (s) =>
  String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

const FONT = "'Microsoft YaHei','PingFang SC','Noto Sans CJK SC',sans-serif"

// ---------- 通用 SVG 片段 ----------
const defs = `
<defs>
  <marker id="arr" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
    <path d="M0,0 L10,5 L0,10 z" fill="#64748b"/>
  </marker>
  <marker id="arrB" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
    <path d="M0,0 L10,5 L0,10 z" fill="#2563eb"/>
  </marker>
  <marker id="arrP" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
    <path d="M0,0 L10,5 L0,10 z" fill="#7c3aed"/>
  </marker>
</defs>`

const txt = (x, y, size, fill, content, { weight = 400, anchor = 'start', opacity = 1 } = {}) =>
  `<text x="${x}" y="${y}" font-size="${size}" fill="${fill}" font-weight="${weight}" text-anchor="${anchor}" opacity="${opacity}" font-family="${FONT}">${esc(content)}</text>`

const rect = (x, y, w, h, { fill = '#ffffff', stroke = '#cbd5e1', rx = 8, sw = 1, dash = '' } = {}) =>
  `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${rx}" fill="${fill}" stroke="${stroke}" stroke-width="${sw}" ${dash ? `stroke-dasharray="${dash}"` : ''}/>`

// 按显示宽度折行：CJK≈1em，latin≈0.55em
const charW = (ch) => (ch.charCodeAt(0) > 0x2e80 ? 1 : 0.55)
const wrapUnits = (s, maxUnits) => {
  const lines = []
  let cur = '', w = 0
  for (const ch of String(s)) {
    const cw = charW(ch)
    if (w + cw > maxUnits && cur) {
      lines.push(cur)
      cur = ch
      w = cw
    } else {
      cur += ch
      w += cw
    }
  }
  if (cur) lines.push(cur)
  return lines
}

// 带多行文字的节点（自动折行）
const node = (x, y, w, lines, { fill = '#ffffff', stroke = '#94a3b8', titleFill = '#0f172a' } = {}) => {
  const inner = w - 20
  const flat = []
  lines.forEach((line, i) => {
    const size = i === 0 ? 12.5 : 11.5
    const maxUnits = inner / size
    for (const l of wrapUnits(line, maxUnits)) flat.push({ text: l, title: i === 0 && flat.length === 0, size })
  })
  const h = 16 + flat.length * 16
  let s = rect(x, y, w, h, { fill, stroke })
  flat.forEach((line, i) => {
    s += txt(x + 10, y + 18 + i * 16, line.size, line.title ? titleFill : '#475569', line.text, {
      weight: line.title ? 600 : 400,
    })
  })
  return { svg: s, h }
}

// ---------- 第一部分：产品功能图 ----------
// 每个 band：模块名 / 文件 / 控件清单（名称→作用）/ 服务与数据依赖
const bands = [
  {
    name: '应用外壳 App',
    file: 'app/App.tsx · main.tsx',
    controls: [
      ['initChat() 启动引导', '加载 IndexedDB 会话与 localStorage 设置；就绪前显示 loadingView'],
      ['ensureApiKey()', '无 API Key 时自动打开设置→数据管理，输入 Key 前不可发送/上传/录音'],
      ['saveError 顶部条', '会话持久化失败提示 +「重试」retrySaveSessions'],
      ['loadingView', '初始化/会话加载中；失败显示原因 +「重试」按钮'],
      ['视图路由', 'activeId 为空 → Welcome 首页；否则 → SessionView 会话页'],
      ['常驻挂载', 'SearchPanel、CardsPanel（右侧抽屉）；SettingsDialog、Toast（全局浮层）'],
    ],
    services: ['KvPort → localStorage', 'SessionPort → IndexedDB v12', 'visibilitychange/focus 监听（分组日期刷新）'],
  },
  {
    name: '侧边栏 Sider / 抽屉',
    file: 'sider/Sider.tsx · CollapsedSider.tsx · SessionItem.tsx · mobileSiderState.ts',
    controls: [
      ['「DeepChat」应用名', '纯展示；桌面端常驻，移动端在抽屉内'],
      ['「收起侧栏」按钮', 'setSiderCollapsed(true)；移动端等价 closeMobileSider() 关抽屉'],
      ['「开启新对话」按钮', 'newChat() → activeId=null 回 Welcome；草稿按会话键独立保留'],
      ['「记忆卡片」按钮', 'openCardsPanel(\'review\', activeId) → 打开卡片面板复习页'],
      ['会话分组标题', '今天/昨天/更早等按时间分组（groupSessions），跨天与窗口聚焦时自动刷新'],
      ['会话项「点击」', 'selectSession(id) 切换会话：并发读取合并，切换后旧请求不再切回'],
      ['会话项「⋯」菜单', '弹出 菜单：重命名 / 删除'],
      ['↳ 重命名', '就地变输入框：Enter/失焦保存 renameSession，Esc 取消，空值不改；手动改名后停写自动标题'],
      ['↳ 删除', 'Modal 二次确认（取消/删除）；removeSession 删本地原件（无引用才清），远端文件不删'],
      ['「设置」按钮', 'openSettings(\'general\') 打开设置弹窗通用页'],
      ['CollapsedSider（收起态）', '左上角两个按钮：「展开侧栏」「新对话」'],
    ],
    services: ['chat store（sessions/activeId）', 'cardsStore.openPanel', 'settings.siderCollapsed'],
  },
  {
    name: '欢迎页 Welcome / 移动顶栏',
    file: 'session/Welcome.tsx · MobileHeader.tsx',
    controls: [
      ['问候语', 'welcomeMessageChat250808 文案，纯展示'],
      ['ChatInput（sessionId=null）', '与会话页同一输入组件；草稿键为 \'new\'，首条消息发出后归入新会话'],
      ['MobileHeader 菜单钮', '仅移动端：openMobileSider() 打开侧栏抽屉'],
      ['MobileHeader 新对话钮', '仅会话页显示（Welcome 无标题故不显示）；newChat()'],
      ['contentCaveat', '内容免责声明，仅移动端展示'],
    ],
    services: ['drafts（\'new\' 键草稿）', 'viewport.isMobile'],
  },
  {
    name: '会话页头部 SessionView',
    file: 'session/SessionView.tsx',
    controls: [
      ['会话标题', 'session.title ||「未命名」；自动标题由 message_delta.title 事件回流写入'],
      ['「成卡」IconButton', 'capability.manual 时显示 → 打开 SessionCardingPanel（会话级 AI 对话成卡）'],
      ['MessageList 滚动区', '消息流容器（详见「消息区」带）；吸底跟随规则见流程图 F3'],
      ['ChatInput 吸底', 'sessionId=当前会话；上方附 contentCaveat'],
    ],
    services: ['useSessionCapability（卡片策略许可位）', 'SessionCardingPanel Modal'],
  },
  {
    name: '消息列表 MessageList / 用户消息',
    file: 'messages/MessageList.tsx · UserMessage.tsx · MessageFile.tsx · BranchSwitcher.tsx',
    controls: [
      ['滚动跟随', '距底 <40px 自动跟随流式增长；向上滚动脱离跟随；ResizeObserver 适配高度变化'],
      ['多选模式 selectBar', '「已选 N」计数 +「批量存卡」saveRepliesAsCards +「退出」exitSelect；由回答底部 ✓ 进入'],
      ['ErrorBoundary（每条消息）', '单条渲染异常不拖垮整列，level=message 兜底'],
      ['附件区 MessageFile', '图片→缩略图；PDF/图片→新标签打开；其余→下载；SVG 转 dataURL 隔离'],
      ['↳ 附件「重试」', 'retryUpload(sessionId, replyId)：回答因补传失败可重试时显示'],
      ['「复制」CopyButton', '复制用户提问文本'],
      ['「编辑」按钮', '进入编辑态：自适应 textarea；Enter（桌面）/Ctrl+Enter（移动）发送、Esc/取消放弃 → editMessage 生成同父新版本，旧回答与后续对话可切回'],
      ['BranchSwitcher ‹ n/m ›', '同一消息多版本时显示：上一版/下一版 → selectMessageVersion；保留滚动锚点；流式中禁用'],
    ],
    services: ['branches.ts（版本链/可见分支）', 'store.editMessage / retryUpload', 'attachments.getFileViewType'],
  },
  {
    name: 'AI 回答 AssistantMessage / ReplyArea',
    file: 'messages/AssistantMessage.tsx · ReplyArea.tsx · Markdown/* · search/*',
    controls: [
      ['ReplyArea 折叠标题', '点击展开/收起时间线；文案随状态：正在思考/正在搜索/正在浏览网页/已思考 Ns；中止态变灰'],
      ['思考块', 'thinking 小号 Markdown，流式 loading shimmer'],
      ['搜索行', '进行中：轮播查询词；完成：「已阅读/搜索到 N 个网页/结果」+站点缩略图；点击→右侧 SearchPanel；失败/中断独立文案'],
      ['打开页面行', '「浏览 N 个页面」+≤5 个页面链接（新标签）+「查看全部」chip→SearchPanel（按本步 URL 过滤来源）'],
      ['页内查找行', '「查找关键词」+关键词 chips（成功✓/失败✗/进行中；失败悬停提示）'],
      ['read_link 行', '「正在阅读链接」+链接列表（用户消息内链接的读取进度）'],
      ['正文 Markdown', 'Prism 代码高亮（懒加载）、KaTeX 公式、Mermaid 图（strict 安全）、GFM 表格/任务列表；正文图片只渲染为链接'],
      ['引用角标 [citation:N]', 'CitationLink：悬停 HoverCard 预览来源 + 点击新标签打开'],
      ['搜索摘要条', '「搜索了 N 个网页」+站点缩略图，点击→SearchPanel；仅非流式且有结果时显示'],
      ['通知条 notice', '错误/拒绝/余额等：API Key 类→「更换 API Key」开设置数据页；余额不足→「去充值」外链 platform.deepseek.com/top_up'],
      ['卡片 AI 失败条', '「重试」retryReplyCardAi 重新触发回复级 AI 成卡'],
      ['SvgIllustrationCard', 'SVG 教学插图卡：状态机 generating/reviewing/revising/done/failed/aborted；可取消、失败重试、「清除」clearSvgIllustration'],
      ['「✓」多选入口', 'enterSelect 进入批量成卡选择模式（仅有正文且非 refusal）'],
      ['「复制」', '复制回答正文+notice 文本'],
      ['「朗读」ReadAloudButton', 'idle→TTS 播放（/v1/tools/tts，正文原样提交服务端过滤 markdown）；playing/loading→停止；失败 toast'],
      ['「存为卡片」', 'capability.manual 时显示 → saveReplyAsCard（手动成卡，不调 AI）→ toast 已存/复用/拒绝'],
      ['「AI 成卡」', '→ InteractiveCardPanel：AI 分析回复→候选知识点逐项确认/编辑/追问/合并/拆分/换题型→定稿批量入库'],
      ['「生成 SVG」', 'SvgIllustrationEntryButton；canStartSvgJob 判定（非在途/已收尾/有有效内容/非 refusal·模板）才可点'],
      ['「重新生成」', 'regenerateReply 在原问题下新增回答版本（不覆盖旧版）；refusal 禁用；先停朗读'],
      ['「继续生成」', '仅末条且 canContinueReply（stopped 或 done+max_tokens）→ continueReply 续写'],
      ['BranchSwitcher', '同 UserMessage：多版本 ‹ n/m › 切换'],
    ],
    services: ['view.ts/parseEvent.ts（SSE 事件归一）', 'markdown/highlight·katex·mermaid', 'speech/tts·readAloud', 'learningHook.saveReplyAsCard', 'svgJobStore', 'providers.capabilities'],
  },
  {
    name: '输入区 ChatInput / 附件 / 语音 / 拖拽',
    file: 'chatInput/ChatInput.tsx · DraftAttachments.tsx · VoiceButton.tsx · Spectrum.tsx · DragMask.tsx · useVoiceInput.ts',
    controls: [
      ['textarea 输入框', '自适应高度；Enter 发送（IME composing 保护）、Shift+Enter 换行；粘贴文件直接入附件；移动端不自动聚焦、点按聚焦；草稿文本 KvPort 持久化'],
      ['「深度思考」开关', 'setThinking 持久化 → 请求体 thinking.type；tooltip 提示'],
      ['「智能搜索」开关', 'setSearch → 声明 deepseek_web_search 工具；tools=false 通道（OpenAI 线）禁用并提示切回'],
      ['VoiceButton 语音', 'idle→开始录音（MediaRecorder，需安全上下文否则禁用）；recording 显示「录音中 Ns」再点停止→/v1/tools/asr 转写插入光标处；transcribing 点击取消；移动端录音时 Spectrum 频谱替代输入框'],
      ['「附件」按钮', '打开文件选择（accept 白名单扩展名）；files=false 通道禁用并提示'],
      ['「发送 / 停止」按钮', 'canSend=非导入中∧非流式∧语音 idle∧附件全部上传成功；流式中变停止钮 → stopReply（AbortController）+停朗读'],
      ['DraftAttachments 附件条', '每个附件 chip：排队/上传中/失败（「重试」retryDraftAttachment）/就绪；× 删除 removeDraftAttachment；全部成功才能发送'],
      ['DragMask 拖拽遮罩', '页面任意位置拖入文件→全屏遮罩「松开以上传」→松手 acceptFiles（数量/大小校验，失败 toast）'],
      ['ensureApiKey 前置', '发送/上传/录音前若无 Key 先拉起设置，不产生请求'],
    ],
    services: ['drafts.ts（草稿文本 KvPort / 附件 File 不持久化）', 'attachments.ts → Files API', 'speech/asr.ts → /v1/tools/asr', 'providers.capabilities'],
  },
  {
    name: '搜索结果面板 SearchPanel',
    file: 'search/SearchPanel.tsx · SourceCard.tsx · SiteLogo.tsx · CitationLink.tsx · searchPanelState.ts',
    controls: [
      ['右侧抽屉面板', '「搜索结果」标题 +「关闭」；SourceCard 列表（站点 logo/标题/摘要）'],
      ['图搜缩略图', '懒加载 + no-referrer + 失败回退，不内嵌追踪像素（TD-002）'],
      ['打开入口', 'ReplyArea 搜索行、搜索摘要条、「查看全部」chip'],
      ['自动关闭', '切会话 / 新末条消息 / 切换消息版本时 closeSearchPanel'],
      ['CitationLink', '[citation:N] 角标：HoverCard 悬停预览来源卡片 + 点击新标签打开原文'],
    ],
    services: ['view.ts SourceRegistry（同 URL 去重、按首现编号）', 'searchPanelState（单入口互斥）'],
  },
  {
    name: '记忆卡片面板 CardsPanel',
    file: 'learning/CardsPanel.tsx · CardsPolicySetting.tsx · SvgLoopPolicySetting.tsx',
    controls: [
      ['面板头部', '「记忆卡片」标题 +「关闭」；打开时 load() 并每 30s refreshDue()'],
      ['会话策略 Select', '仅当前会话：继承/关/手动/半自动/自动 → setSessionOverride（覆盖全局策略）'],
      ['分组模式 Select', 'A=连续组（组内卡一起复习）/ B=独立卡 → setSessionGroupMode'],
      ['Tab「复习」', 'due 卡正面 →「显示答案」→ 背面+SVG 插图+网络来源；「Again/Hard/Good/Easy」评分（独立卡单评、连续组整组同分）；空态文案'],
      ['Tab「候选」', 'AI 半自动产出的 candidate 卡：编辑/预览切换、QA/填空题型、cloze 文本、标签、来源引用逐条移除；「确认」→ 同 ID 转正式卡、「丢弃」→ 软删（可在管理页恢复）'],
      ['Tab「管理」', '正式卡列表：「编辑」→预览/保存/取消；「归档」软删；回收站「恢复」restoreCard'],
      ['Tab「工作区」', '输入问题 →「AI 整理」askWorkspace（busy 文案）→ 问答列表（q/状态/text）；错误提示'],
      ['导出组（仅管理 Tab）', 'JSON / Markdown / Anki CSV / .apkg 四按钮 +「?」Anki 导入帮助 Modal；.apkg 先探测支持度、显示卡片/笔记/媒体摘要与降级数、错误提示'],
      ['导出落盘', '壳内走 DeepChatDownload.saveTextFile/saveBinaryFile 二进制桥；无桥回退 <a download>'],
    ],
    services: ['cardPort → IndexedDB v12（cards/groups/qas）', 'policySettings（策略覆盖 KV）', 'exportText/exportApkg', 'saveBinaryOrDownload'],
  },
  {
    name: '会话级成卡 SessionCardingPanel',
    file: 'learning/SessionCardingPanel.tsx · services/sessionCarding*.ts',
    controls: [
      ['面板头部', '标题 + 元信息（候选数/已选数）+「确认提交 N」+「关闭」；有未确认候选时关闭需二次确认（仍要关闭/继续编辑）'],
      ['新消息提示条', '会话有新消息时显示 →「按当前会话刷新」refreshTranscript 重建 transcript 锚点'],
      ['修订历史', '折叠列表：每条 revision（AI 整理/手动编辑/接受保护/回滚）带「回滚到此版」'],
      ['候选区', '勾选框（AI busy 时锁定）、front/back 编辑、badge（未确认/手动改动/派生自旧卡/近重复）、cloze 校验；「合并」需 ≥2 选中、「拆分」按换行分条、「丢弃」'],
      ['保护提议区', 'AI 想改/删已确认内容时的提议：「接受」「拒绝」'],
      ['旧卡召回区', 'badge（同会话/受保护/截断展示/近重复）+「改这张」→ 生成 derived-from-old 候选（默认不勾选，已有草稿则聚焦提示）'],
      ['替换组决策', '对旧卡的替换：仅新建 create-only / 替换旧卡 replace-old（需该组全部勾选）/ 受保护确认'],
      ['底部指令区', '「快捷整理」+ 指令输入 +「发送」；AI 轮次组装 transcript+候选+旧卡+标签库 → compose → all-or-nothing 应用 → 记 revision；busy 时 loading；错误分类（无完整轮次/预算超限/应用冲突/超时/服务错误）'],
      ['确认提交', '选中候选写库（candidate→new 正式卡；软删恢复保留 ID/调度/来源/幂等身份）；beforeCommit 钩子事务保护'],
    ],
    services: ['sessionCardingComposer（Provider 整理）', 'sessionCardingService + sessionCardingOps（纯函数）', 'cardPort', 'transcriptDigest/anchorSnapshot 幂等锚点'],
  },
  {
    name: '设置弹窗 SettingsDialog',
    file: 'settings/SettingsDialog.tsx · ApiKeyField.tsx · ChannelModelSettings.tsx · DebugPanel.tsx',
    controls: [
      ['导航分组', '「通用设置」「数据管理」两页签；桌面左侧导航、移动底部弹层横排；切换不丢正在输入的 Key'],
      ['主题三选块', '浅色/深色/跟随系统 → setThemePreference'],
      ['语言', 'zh-CN / en-US → setLocale（影响全部文案与默认地区模式）'],
      ['朗读音色', 'stella 海星(女)/ tide 暗潮(男) → setTtsVoice'],
      ['API 通道', 'Anthropic 兼容（默认）/ OpenAI 兼容 → setProvider；两通道 Key/端点/模型/额外头隔离保存，不自动切换/回退/跨通道重试；OpenAI 线显示受限提示'],
      ['模型', '分通道预设下拉 → setChannelModel（默认 deepseek-flash；OpenAI 线预设 deepseek-flash/deepseek-v4-pro）'],
      ['系统提示', 'textarea 失焦保存 +「恢复默认」→ setSystemPrompt'],
      ['审核等级', '下拉（当前仅接 high 一档，TD-010）'],
      ['接口地址', 'input 失焦保存 → setChannelBaseUrl（按通道隔离）'],
      ['额外请求头', 'KV 格式 textarea 失焦保存 → setChannelHeaders'],
      ['调试诊断面板', '开/关 → setDebugPanel；开启后页面出现悬浮入口，可一键复制脱敏诊断（错误/未捕获拒绝/origin+pathname）'],
      ['位置', '中国浏览器：省/市/区三级联动；海外：地区下拉 → setLocation（随请求声明地区）'],
      ['卡片策略', '总开关 cardsEnabled / 自动成卡 autoMemoryEnabled / 手动许可 manualCardAllowed / 默认模式（手动·半自动·自动）'],
      ['SVG 循环策略', '审核循环开关（关闭有风险提示）/ 超时重置开关 / 最大轮次 / 生成基础超时 +「高级」折叠 8 项数值（base>cap 保存自动修正并提示）'],
      ['API Key', '已保存显示掩码 +「编辑」；输入后桌面「确定」/移动底部「确定」/Enter → verifyAndSaveApiKey：先 GET /models 校验通过才落盘；错误分类提示；清空失焦回掩码态'],
      ['导入历史', '选 ZIP →「覆盖导入」二次确认 Modal → 进度条 processed/total → 成功条数或失败提示（串行队列防交错）'],
      ['导出历史', '「下载」→ exportHistory ZIP（全部会话+图片附件；不含 API Key 与非图片附件原件）→ saveBinaryOrDownload；无会话禁用'],
      ['清空全部', '「删除」→ 确认 Modal：勾选「同时清理普通聊天衍生卡（学习工作区卡与复习进度保留）」+ 取消/删除 → clearHistory'],
    ],
    services: ['settings.ts（KvPort 持久化）', 'backup.ts → history/exportArchive·importArchive（ZIP v4）', 'apiKey.ts → GET /models 校验', 'providers/config.ts'],
  },
  {
    name: '全局反馈与兜底',
    file: 'base/Toast.tsx · ErrorBoundary.tsx · settings/DebugPanel.tsx',
    controls: [
      ['Toast', '上传配额/成卡结果/导入导出/语音错误等轻提示，自动消失'],
      ['DebugPanel', '设置开启后悬浮入口；脱敏诊断面板，一键复制（真机回传用）'],
      ['ErrorBoundary', '消息级 / 面板级渲染异常兜底，单点故障不拖垮整页'],
    ],
    services: ['diagnostics/collector.ts（脱敏采集）', 'toastState.ts'],
  },
]

// ---------- 生成功能图 SVG ----------
const C1 = 30, CW1 = 230, CW2 = 900, CW3 = 500
const X1 = C1, X2 = C1 + CW1 + 20, X3 = X2 + CW2 + 20, W = X3 + CW3 + 20
const HEAD_H = 46, ROW_H = 40, PAD = 16

let y = 90
const parts = []
parts.push(`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="0" viewBox="0 0 ${W} 0">`)
parts.push(defs)
parts.push(txt(C1, 50, 24, '#0f172a', 'DeepChat 产品功能图（按钮级）', { weight: 700 }))
parts.push(txt(C1, 72, 12.5, '#64748b', '粒度：界面模块 → 功能区 → 具体控件及其作用；右列为该模块依赖的服务/数据。源码依据 web/src 现状（2026-01-02）。', { opacity: 0.9 }))
parts.push(rect(X1 - 10, y - 24, CW1 + 10, 26, { fill: '#1e3a8a', stroke: '#1e3a8a', rx: 6 }))
parts.push(txt(X1 - 4, y - 6, 12.5, '#ffffff', '界面模块 / 文件', { weight: 600 }))
parts.push(rect(X2 - 10, y - 24, CW2 + 10, 26, { fill: '#1e3a8a', stroke: '#1e3a8a', rx: 6 }))
parts.push(txt(X2 - 4, y - 6, 12.5, '#ffffff', '控件 / 入口 → 功能作用', { weight: 600 }))
parts.push(rect(X3 - 10, y - 24, CW3 + 10, 26, { fill: '#1e3a8a', stroke: '#1e3a8a', rx: 6 }))
parts.push(txt(X3 - 4, y - 6, 12.5, '#ffffff', '服务与数据依赖', { weight: 600 }))

const wrapText = (s, maxChars) => {
  const lines = []
  let cur = ''
  for (const ch of String(s)) {
    if (cur.length + 1 > maxChars) {
      lines.push(cur)
      cur = ch
    } else {
      cur += ch
    }
  }
  if (cur) lines.push(cur)
  return lines
}

const bandRects = []
bands.forEach((band, bi) => {
  // 每行高度按描述折行数自适应
  const rowHs = band.controls.map(([name, desc]) => {
    const depth = name.startsWith('↳')
    const maxChars = depth ? 52 : 58
    const lines = wrapText(desc, maxChars)
    return Math.max(40, 18 + lines.length * 16)
  })
  const rows = rowHs.length
  const h = HEAD_H + rowHs.reduce((a, b) => a + b, 0) + PAD
  bandRects.push({ y, h, bi })
  // band 背景
  parts.push(rect(C1 - 14, y, W + 8, h, { fill: bi % 2 ? '#f8fafc' : '#ffffff', stroke: '#e2e8f0', rx: 10 }))
  // 模块名
  parts.push(txt(X1, y + 28, 14.5, '#1d4ed8', band.name, { weight: 700 }))
  parts.push(txt(X1, y + 46, 10.5, '#94a3b8', band.file))
  // 控件行
  let ry = y + HEAD_H
  band.controls.forEach(([name, desc], i) => {
    const rh = rowHs[i]
    const depth = name.startsWith('↳')
    const lines = wrapText(desc, depth ? 52 : 58)
    parts.push(txt(X2 + (depth ? 18 : 0), ry + 17, 12, depth ? '#7c3aed' : '#0f172a', name.replace(/^↳\s*/, depth ? '└ ' : ''), { weight: 600 }))
    lines.forEach((line, li) => {
      parts.push(txt(X2 + 190 + (depth ? 18 : 0), ry + 14 + li * 16, 11.5, '#475569', line))
    })
    ry += rh
  })
  // 服务列
  const svcY = y + HEAD_H
  band.services.forEach((svc, i) => {
    parts.push(txt(X3, svcY + i * 22 + 14, 11, '#6d28d9', '• ' + svc))
  })
  y += h + 18
})

// 图例
const legendY = y + 10
parts.push(rect(C1, legendY, 14, 14, { fill: '#dbeafe', stroke: '#93c5fd' }))
parts.push(txt(C1 + 20, legendY + 12, 11.5, '#334155', '浅蓝=界面模块    紫色「└」=二级子操作    右列紫字=服务/数据依赖'))
parts.push(txt(C1 + 420, legendY + 12, 11.5, '#64748b', '所有持久化均在本机：localStorage(KvPort) + IndexedDB v12；无账号、无云同步、无自建后端。'))
y = legendY + 40
// 重写 height
parts[0] = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${y}" viewBox="0 0 ${W} ${y}">`
parts.push('</svg>')
writeFileSync('docs/diagrams/2026-01-02-feature-map.svg', parts.join('\n'))
console.log('feature-map.svg written, height', y)

// ---------- 第二部分：用户流程图 ----------
// 子图网格：每个 flow 为 {title, nodes:[[x,y,title,sub]...], edges:[[a,b,label]]}
// 节点坐标为子图内相对坐标；子图宽 SW、内边距 PADG
const flows = [
  {
    title: 'F1 首次启动与 API Key',
    nodes: [
      ['start', 40, 50, '启动 App', 'initChat()'],
      ['load', 40, 130, '加载会话与设置', 'IndexedDB + localStorage'],
      ['haskey', 40, 210, '已有 API Key?', 'settings.apiKey'],
      ['welcome', 40, 300, 'Welcome 首页', '可直接输入对话'],
      ['openSet', 250, 210, '打开设置→数据管理', 'ensureApiKey() 自动拉起'],
      ['input', 250, 300, '输入 API Key', '密码框/掩码'],
      ['verify', 250, 390, 'GET /models 校验', 'verifyAndSaveApiKey'],
      ['save', 250, 480, '校验通过→落盘', 'localStorage（当前通道）'],
      ['fail', 460, 390, '校验失败', '错误分类提示，不写入'],
    ],
    edges: [
      ['start', 'load', ''], ['load', 'haskey', ''],
      ['haskey', 'welcome', '是'], ['haskey', 'openSet', '否'],
      ['openSet', 'input', ''], ['input', 'verify', 'Enter/确定'],
      ['verify', 'save', '通过'], ['verify', 'fail', '失败'],
      ['fail', 'input', '修改重试'], ['save', 'welcome', ''],
    ],
  },
  {
    title: 'F2 发送消息与流式渲染',
    nodes: [
      ['input', 30, 50, '输入文本/附件/语音', 'ChatInput 草稿'],
      ['pre', 30, 140, '前置检查', 'ensureApiKey + canSend + 附件上传完'],
      ['upload', 30, 230, '附件并发上传', 'Files API（可选）'],
      ['build', 30, 320, '构造请求', 'provider/model/thinking/search/systemPrompt/location/headers'],
      ['sse', 30, 410, 'POST Messages SSE', 'Anthropic 线 / OpenAI 线'],
      ['events', 30, 500, '事件归一', 'parseEvent → view.ts'],
      ['render', 30, 590, '逐块渲染', '思考/正文/搜索行/工具行/角标'],
      ['done', 30, 680, '收尾持久化', 'IndexedDB + 自动标题 + done'],
    ],
    edges: [
      ['input', 'pre', '发送(Enter/按钮)'], ['pre', 'upload', '有附件'],
      ['upload', 'build', '全部成功'], ['pre', 'build', '无附件'],
      ['build', 'sse', ''], ['sse', 'events', '流式 delta'],
      ['events', 'render', '实时'], ['render', 'events', '下一事件'],
      ['events', 'done', 'done/error/stopped'],
    ],
  },
  {
    title: 'F3 停止 / 重试 / 编辑 / 版本分支',
    nodes: [
      ['stream', 30, 50, '回答生成中', 'streaming=true'],
      ['stop', 30, 140, '「停止」按钮', 'stopReply → AbortController.abort()'],
      ['stopped', 30, 230, '按 stopped 收尾', '可「继续生成」若满足条件'],
      ['edit', 250, 140, '编辑提问', 'editMessage → 同父新版本'],
      ['regen', 250, 230, '「重新生成」', 'regenerateReply → 新回答版本'],
      ['branch', 250, 320, 'BranchSwitcher 切换', 'selectMessageVersion ‹ n/m ›'],
      ['continue', 470, 230, '「继续生成」', '仅 stopped 或 done+max_tokens'],
      ['retryUp', 470, 320, '附件补传失败', '「重试」retryUpload'],
    ],
    edges: [
      ['stream', 'stop', '点击'], ['stop', 'stopped', ''],
      ['stopped', 'continue', '末条且可续写'], ['continue', 'stream', '续写流'],
      ['stream', 'edit', '（历史消息）编辑'], ['edit', 'branch', '产生多版本'],
      ['stream', 'regen', '（历史回答）'], ['regen', 'branch', ''],
      ['branch', 'stream', '切到旧版本(非流式)'],
      ['stopped', 'retryUp', 'error.kind=upload'],
    ],
  },
  {
    title: 'F4 附件生命周期',
    nodes: [
      ['pick', 30, 50, '选择来源', '按钮/粘贴/拖拽 DragMask'],
      ['check', 30, 140, '本地校验', '扩展名白名单/大小/数量'],
      ['purpose', 30, 230, '判定上传用途', 'PDF·Word·PPT→rich_layout_recognition；其余→user_data'],
      ['upload', 30, 320, 'Files API 上传', '并发；失败归因+可重试'],
      ['chip', 30, 410, '草稿 chip', '排队/上传中/失败重试/就绪/×删除'],
      ['gate', 30, 500, '发送门禁', '全部成功才可发送(files=false 通道禁用)'],
      ['send', 30, 590, '随消息发送', 'file_id 引用进入请求'],
      ['view', 250, 410, '消息内预览', '图片缩略图/PDF·图片新标签/其余下载'],
    ],
    edges: [
      ['pick', 'check', ''], ['check', 'purpose', '通过'],
      ['check', 'chip', '失败→toast'], ['purpose', 'upload', ''],
      ['upload', 'chip', '成功/失败'], ['chip', 'gate', ''],
      ['gate', 'send', 'canSend'], ['send', 'view', '渲染'],
      ['chip', 'view', '失败重试 retryDraftAttachment'],
    ],
  },
  {
    title: 'F5 语音输入与朗读',
    nodes: [
      ['mic', 30, 50, '点麦克风', '需 HTTPS 安全上下文'],
      ['rec', 30, 140, '录音中', 'MediaRecorder + 计时 + 移动端频谱'],
      ['stop', 30, 230, '再点停止', '或转写中点击=取消'],
      ['asr', 30, 320, 'ASR 转写', 'POST /v1/tools/asr'],
      ['insert', 30, 410, '插入光标处', 'setDraftText + 光标移到末尾'],
      ['tts', 250, 320, '点「朗读」', 'ReadAloudButton toggleReadAloud'],
      ['play', 250, 410, 'TTS 合成播放', 'POST /v1/tools/tts 裸 PCM 24kHz，AudioContext 排程'],
      ['stopall', 250, 500, '停止条件', '再点/切会话/发送新消息/开始录音'],
    ],
    edges: [
      ['mic', 'rec', ''], ['rec', 'stop', ''], ['stop', 'asr', ''],
      ['asr', 'insert', '文本'], ['insert', 'mic', '继续输入'],
      ['tts', 'play', ''], ['play', 'stopall', ''], ['stopall', 'tts', '回到 idle'],
      ['mic', 'stopall', '（发送时 stopReadAloud）'],
    ],
  },
  {
    title: 'F6 联网搜索与来源',
    nodes: [
      ['toggle', 30, 50, '「智能搜索」开关', 'setSearch（仅 Anthropic 线可用）'],
      ['req', 30, 140, '请求声明工具', 'deepseek_web_search（按需）+ deepseek_read_url（恒声明）'],
      ['events', 30, 230, '工具事件流', 'search/deep_search/image_search/deep_image_search + open_page/find_in_page/read_link'],
      ['rows', 30, 320, 'ReplyArea 时间线', '搜索行/打开页面行/查找行/阅读行'],
      ['click', 30, 410, '点击搜索行/摘要/查看全部', 'toggleSearchPanel(entry, sources)'],
      ['panel', 30, 500, '右侧 SearchPanel', 'SourceCard 列表（去重编号）'],
      ['cite', 250, 320, '正文引用角标', '[citation:N] → CitationLink'],
      ['hover', 250, 410, '悬停预览/点击打开', 'HoverCard + 新标签原文'],
      ['auto', 250, 500, '自动关闭', '切会话/新消息/切版本'],
    ],
    edges: [
      ['toggle', 'req', '开'], ['req', 'events', ''], ['events', 'rows', ''],
      ['rows', 'click', '有结果'], ['click', 'panel', ''],
      ['events', 'cite', 'citation_delta'], ['cite', 'hover', ''],
      ['panel', 'auto', ''], ['auto', 'panel', '重开'],
    ],
  },
  {
    title: 'F7 手动 / 批量成卡',
    nodes: [
      ['entry1', 30, 50, '入口① 回答「存为卡片」', 'capability.manual → saveReplyAsCard'],
      ['entry2', 30, 140, '入口② 批量多选', '✓ 进选择模式 → 批量存卡 saveRepliesAsCards'],
      ['entry3', 30, 230, '入口③ 工作区/候选', 'CardsPanel 候选确认 / 工作区 QA'],
      ['manual', 30, 320, '手动成卡', '保留原始问答，不调 AI → 直接写卡'],
      ['candidate', 30, 410, '半自动候选', 'AI 整理 → status=candidate 落库'],
      ['confirm', 30, 500, '候选「确认」', '同 ID 转正式卡（保留调度/来源/幂等）'],
      ['trash', 250, 410, '「丢弃」候选', '软删 → 管理页回收站可恢复'],
    ],
    edges: [
      ['entry1', 'manual', ''], ['entry2', 'manual', '逐条'],
      ['entry3', 'candidate', ''], ['candidate', 'confirm', ''],
      ['candidate', 'trash', ''], ['confirm', 'manual', '成为正式卡'],
      ['trash', 'confirm', '恢复路径'],
    ],
  },
  {
    title: 'F8 AI 成卡（对话级两入口）',
    nodes: [
      ['e1', 30, 50, '入口A「AI 成卡」', '回答底部按钮 → InteractiveCardPanel'],
      ['e2', 30, 140, '入口B「成卡」页头钮', 'SessionView 头部 → SessionCardingPanel'],
      ['analyze', 30, 240, 'AI 分析/整理', '组装 transcript+候选+旧卡+标签库 → Provider compose'],
      ['mem', 30, 330, '内存候选区', '零写入：确认前只存组件 state，关闭即丢弃'],
      ['ops', 30, 420, '候选操作', '勾选/编辑/追问/合并/拆分/换题型/丢弃（各记 revision）'],
      ['confirm', 30, 510, '确认提交', 'all-or-nothing 应用 → 写正式卡'],
      ['policy', 250, 240, '自动策略', 'auto=直接写 new；semi-auto=写 candidate 待确认；manual=仅手动'],
      ['err', 250, 420, '失败处理', '超时/服务错误/空输出/格式非法 → 分类提示，可重试；迟到响应按 seq 丢弃'],
    ],
    edges: [
      ['e1', 'analyze', ''], ['e2', 'analyze', ''], ['policy', 'analyze', 'auto/semi-auto 触发'],
      ['analyze', 'mem', ''], ['mem', 'ops', ''], ['ops', 'mem', ''],
      ['ops', 'confirm', '提交'], ['analyze', 'err', '失败'], ['err', 'analyze', '重试'],
    ],
  },
  {
    title: 'F9 复习 / 管理 / 导出',
    nodes: [
      ['due', 30, 50, '到期队列', 'dueCards（30s 定时刷新）'],
      ['face', 30, 140, '卡面', '正面 →「显示答案」→ 背面+SVG+来源'],
      ['rate', 30, 230, '评分', 'Again/Hard/Good/Easy；连续组整组同分'],
      ['sched', 30, 320, '更新调度', '写回 due/状态 → IndexedDB'],
      ['manage', 250, 140, '管理 Tab', '编辑/预览/保存/取消、归档软删、回收站恢复'],
      ['export', 250, 230, '导出', 'JSON / Markdown / Anki CSV / .apkg'],
      ['apkg', 250, 320, '.apkg 流程', '探测支持→校验→50MB 上限→分块 base64→壳桥落盘'],
      ['help', 250, 410, 'Anki 导入帮助', '「?」Modal：CSV 格式说明与导入步骤'],
    ],
    edges: [
      ['due', 'face', ''], ['face', 'rate', ''], ['rate', 'sched', ''], ['sched', 'due', '下轮'],
      ['manage', 'sched', '编辑/恢复改状态'], ['export', 'apkg', '选 .apkg'], ['apkg', 'help', '旁证'],
    ],
  },
  {
    title: 'F10 设置与数据管理',
    nodes: [
      ['set', 30, 50, '设置弹窗', '通用 / 数据管理 两页签'],
      ['general', 30, 140, '通用设置', '主题/语言/音色/通道/模型/提示词/审核/端点/头/调试/位置/卡片策略/SVG 策略'],
      ['key', 250, 140, 'API Key', '掩码+编辑 → GET /models 校验 → 按通道落盘'],
      ['import', 250, 230, '导入 ZIP', '选文件→覆盖确认→进度条→替换全部会话（串行队列）'],
      ['export', 250, 320, '导出 ZIP', '会话+图片附件（不含 Key/非图片原件）→ 下载'],
      ['clear', 250, 410, '清空全部', '确认+「清理衍生卡」勾选 → clearHistory'],
      ['persist', 470, 320, '本地持久化', 'localStorage KvPort + IndexedDB v12'],
    ],
    edges: [
      ['set', 'general', ''], ['set', 'key', '数据页'], ['set', 'import', ''],
      ['set', 'export', ''], ['set', 'clear', ''],
      ['import', 'persist', '覆盖写入'], ['export', 'persist', '读取'],
      ['clear', 'persist', '清空'], ['general', 'persist', '设置项'], ['key', 'persist', ''],
    ],
  },
  {
    title: 'F11 SVG 教学插图生成',
    nodes: [
      ['entry', 30, 50, '「生成 SVG」入口', 'canStartSvgJob：非在途/已收尾/有有效内容/非 refusal·模板'],
      ['gen', 30, 140, '生成阶段', 'AI 出 SVG（genAttempt 递增，超时递增重置）'],
      ['review', 30, 230, '审核循环', '机器校验+AI 审核；拒绝→回炉（上限内）'],
      ['done', 30, 320, '完成', 'SvgIllustrationCard 展示 SafeSvg'],
      ['fail', 30, 410, '失败/中止', '阶段超时/总超时/审核耗尽/中止 → 分类文案'],
      ['clear', 250, 320, '「清除」', 'clearSvgIllustration 移除插图'],
      ['retry', 250, 410, '失败重试', '重新 start job'],
    ],
    edges: [
      ['entry', 'gen', ''], ['gen', 'review', ''], ['review', 'gen', '拒绝回炉'],
      ['review', 'done', '通过'], ['review', 'fail', '耗尽'], ['gen', 'fail', '超时'],
      ['fail', 'retry', ''], ['retry', 'gen', ''], ['done', 'clear', ''],
    ],
  },
]

// 布局子图：3 列网格
const SW = 420, SH_PAD = 60, COL_GAP = 40, ROW_GAP = 60, GX = 30, GY = 110
const cols = 3
const measureNodeH = (lines, w = 210) => {
  const inner = w - 20
  let count = 0
  lines.forEach((line, i) => {
    const size = i === 0 ? 12.5 : 11.5
    count += wrapUnits(line, inner / size).length
  })
  return 16 + count * 16
}
const flowDims = flows.map((f) => {
  const maxX = Math.max(...f.nodes.map((n) => n[1])) + 240
  const nodeH = new Map(f.nodes.map((n) => [n[0], measureNodeH(n[4] !== undefined ? [n[3], n[4]] : [n[3]])]))
  const maxY = Math.max(...f.nodes.map((n) => n[2] + (nodeH.get(n[0]) ?? 40))) + 90
  return { w: Math.max(SW, maxX + 30), h: maxY + SH_PAD }
})
const positions = []
let cx = GX, cy = GY, rowH = 0
flowDims.forEach((d, i) => {
  if (cx + d.w > 2400 && cx > GX) {
    cx = GX
    cy += rowH + ROW_GAP
    rowH = 0
  }
  positions.push({ x: cx, y: cy })
  cx += d.w + COL_GAP
  rowH = Math.max(rowH, d.h)
})
const totalH = cy + rowH + 60

const p2 = []
p2.push(`<svg xmlns="http://www.w3.org/2000/svg" width="2400" height="${totalH}" viewBox="0 0 2400 ${totalH}">`)
p2.push(defs)
p2.push(txt(GX, 50, 24, '#0f172a', 'DeepChat 用户流程图（按钮级）', { weight: 700 }))
p2.push(txt(GX, 74, 12.5, '#64748b', 'F1–F11 覆盖：首启凭据、消息收发、停止/编辑/分支、附件、语音、联网来源、成卡（手动/AI/自动/工作区）、复习导出、设置数据、SVG 插图。', { opacity: 0.9 }))

flows.forEach((f, fi) => {
  const pos = positions[fi]
  const d = flowDims[fi]
  // 子图容器
  p2.push(rect(pos.x, pos.y, d.w, d.h, { fill: '#f8fafc', stroke: '#cbd5e1', rx: 12 }))
  p2.push(rect(pos.x, pos.y, d.w, 34, { fill: '#1e3a8a', stroke: '#1e3a8a', rx: 12 }))
  p2.push(rect(pos.x, pos.y + 22, d.w, 12, { fill: '#1e3a8a' }))
  p2.push(txt(pos.x + 14, pos.y + 22, 14, '#ffffff', f.title, { weight: 700 }))
  // 节点
  const nodeMap = {}
  for (const [id, nx, ny, t, s] of f.nodes) {
    const px = pos.x + 20 + nx, py = pos.y + 50 + ny
    const { svg, h } = node(px, py, 210, s ? [t, s] : [t], { fill: '#ffffff', stroke: '#94a3b8' })
    p2.push(svg)
    nodeMap[id] = { x: px, y: py, w: 210, h }
  }
  // 边
  for (const [a, b, label] of f.edges) {
    const na = nodeMap[a], nb = nodeMap[b]
    if (!na || !nb) continue
    // 简单正交：从底部中心到顶部中心；同列水平偏移时用右侧中点
    const acx = na.x + na.w / 2, acy = na.y + na.h
    const bcx = nb.x + nb.w / 2, bcy = nb.y
    let path
    if (Math.abs(acx - bcx) < 8 && bcy > acy) {
      path = `M ${acx} ${acy} L ${bcx} ${bcy - 4}`
    } else if (bcy > acy) {
      const midY = (acy + bcy) / 2
      path = `M ${acx} ${acy} L ${acx} ${midY} L ${bcx} ${midY} L ${bcx} ${bcy - 4}`
    } else {
      // 向上/回边：从右侧中点绕出
      const arx = na.x + na.w, ary = na.y + na.h / 2
      const brx = nb.x + nb.w, bry = nb.y + nb.h / 2
      path = `M ${arx} ${ary} L ${arx + 24} ${ary} L ${arx + 24} ${bry} L ${brx + 4} ${bry}`
    }
    p2.push(`<path d="${path}" fill="none" stroke="#64748b" stroke-width="1.4" marker-end="url(#arr)"/>`)
    if (label) {
      const lx = (na.x + nb.x) / 2 + na.w / 2
      const ly = Math.min(acy, bcy) - 4
      p2.push(txt(lx, ly, 10, '#64748b', label, { anchor: 'middle' }))
    }
  }
})
p2.push('</svg>')
writeFileSync('docs/diagrams/2026-01-02-user-flows.svg', p2.join('\n'))
console.log('user-flows.svg written, size 2400x' + totalH)
