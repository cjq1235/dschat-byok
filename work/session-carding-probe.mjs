// 会话级 AI 对话成卡（Session AI Carding）无头探针：真实 Chromium IndexedDB(v12) + 真实 UI + 假 SSE。
// 设计文档 docs/2026-01-01-session-ai-carding-design.md §9.2 九条场景：
//  ① 分支会话：可见分支 B 的 prompt 只含 B 路径；打开面板未发指令时 0 次 AI 请求。
//  ② 首轮 → 手动编辑（manualTouched）→ 指令轮返回改写+新卡：protected 进待确认区、原卡保留；
//     接受后 diff 生效且 selected 保持；回滚上一版恢复候选/selected/保护标记，且未写任何 cards。
//  ③ 面板打开 + AI busy 期间持续抓 IDB：cards 总数 / status='candidate' 数 / cardGroups 数不变。
//  ④ 子集勾选确认：部分 derived 选 create-only 只新增不动旧卡；全选 replace-old 新卡 interval=0、
//     旧卡软删；未选纯 new 候选仍留活动集。
//  ⑤ 注入目标卡并发修改（beforeCommit 测试缝）：UI 显示冲突提示，IDB 零部分变化。
//  ⑥ 回滚重确认命中幂等键（含回收站软删同键卡）：idempotency_conflict，软删卡不复活、零新写。
//  ⑦ AI busy 期间编辑/勾选禁用、旧候选不清空；取消后迟到 SSE 不覆盖面板；390×844 无横向溢出。
//  ⑧ 全程 0 pageerror / 0 非预期 console.error；中英文案键对称由结构单测覆盖，这里抽查关键文案。
//  ⑨ 真实 v12 IndexedDB：DB version===12 且读写不回退。
//
// 运行：pnpm build 后 `node work/session-carding-probe.mjs`
// 纪律：page.click/fill/keyboard 真实驱动；page.evaluate 仅种子 / 测试缝注入 / 只读核验。
import fs from 'node:fs'
import path from 'node:path'
import http from 'node:http'
import { createRequire } from 'node:module'
import {
  startStaticServer,
  measureOverflow,
  DEFAULT_DIST,
  PLAYWRIGHT_PATH,
  CHROMIUM_PATH,
} from './_lib.mjs'

const here = path.dirname(new URL(import.meta.url).pathname)
const evidenceDir = path.join(here, 'session-carding-evidence')
const shotsDir = path.join(evidenceDir, 'shots')
fs.mkdirSync(shotsDir, { recursive: true })

const require = createRequire(path.join(PLAYWRIGHT_PATH, 'package.json'))
const { chromium } = require('playwright')

// —— 假 SSE 服务 ——
const ctrl = {
  requests: 0,
  payloads: [],
  plan: [],
  chunkDelayMs: 60,
}

function resetController(plan, { chunkDelayMs = 60 } = {}) {
  ctrl.requests = 0
  ctrl.payloads = []
  ctrl.plan = [...plan]
  ctrl.chunkDelayMs = chunkDelayMs
}

function sseWrite(res, obj) {
  res.write(`data: ${JSON.stringify(obj)}\n\n`)
}
function sseFinish(res) {
  res.write('data: [DONE]\n\n')
  res.end()
}

async function streamText(res, text, chunkMs) {
  const step = Math.max(20, Math.floor(text.length / 4))
  for (let i = 0; i < text.length; i += step) {
    sseWrite(res, { choices: [{ index: 0, delta: { content: text.slice(i, i + step) } }] })
    await new Promise((r) => setTimeout(r, chunkMs || ctrl.chunkDelayMs))
  }
  sseWrite(res, { choices: [{ index: 0, delta: {}, finish_reason: 'stop' }] })
  sseFinish(res)
}

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Authorization, Content-Type, Accept',
}

/** 由 plan 项生成成卡输出对象；fn 项接收解析后的 prompt payload 动态构造（跨轮需真实 candidateId）。 */
function resolveOutput(item, payload) {
  if (item.type === 'fn') {
    return item.fn(payload)
  }
  return { candidates: item.candidates ?? [], removals: item.removals ?? [], summary: item.summary ?? '探针摘要' }
}

const fakeServer = http.createServer((req, res) => {
  if (req.method === 'OPTIONS') {
    res.writeHead(204, CORS)
    res.end()
    return
  }
  let body = ''
  req.on('data', (c) => {
    body += c
    if (body.length > 1e6) req.destroy()
  })
  req.on('end', () => {
    let parsed = {}
    try {
      parsed = JSON.parse(body)
    } catch {
      res.writeHead(400, CORS).end('bad json')
      return
    }
    // 会话成卡请求：system + user content 为 prompt JSON（task=session_carding_revision）。
    const userContent = Array.isArray(parsed.messages)
      ? parsed.messages.find((m) => m.role === 'user')?.content ?? ''
      : ''
    let payload = null
    try {
      const maybe = JSON.parse(userContent)
      if (maybe && maybe.task === 'session_carding_revision') {
        payload = maybe
      }
    } catch {
      payload = null
    }
    if (!payload) {
      // 非成卡请求（理论上探针不触发普通对话）：回一句占位文本。
      res.writeHead(200, {
        'Content-Type': 'text/event-stream',
        'Cache-Control': 'no-cache',
        Connection: 'keep-alive',
        ...CORS,
      })
      void streamText(res, '探针占位回复。', ctrl.chunkDelayMs)
      return
    }
    ctrl.requests += 1
    ctrl.payloads.push(payload)
    const item = ctrl.plan.shift() ?? { type: 'valid', candidates: [] }
    res.writeHead(200, {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache',
      Connection: 'keep-alive',
      ...CORS,
    })
    if (item.type === 'hang') {
      return
    }
    if (item.type === 'slow') {
      setTimeout(() => {
        void streamText(res, JSON.stringify(resolveOutput({ type: 'valid', candidates: item.candidates ?? [] }, payload)), item.chunkDelayMs ?? ctrl.chunkDelayMs)
      }, item.delayMs ?? 1200)
      return
    }
    void streamText(res, JSON.stringify(resolveOutput(item, payload)), ctrl.chunkDelayMs)
  })
})

// —— 报告 / 断言 ——
const report = { checks: [], screenshots: [], errors: [] }
const failures = []
const check = (name, ok, detail = '') => {
  report.checks.push({ name, ok, detail })
  if (ok) {
    console.log(`PASS ${name}${detail ? ` — ${detail}` : ''}`)
  } else {
    failures.push(name)
    console.log(`FAIL ${name}${detail ? ` — ${detail}` : ''}`)
  }
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

const LOCAL_KEYS = {
  provider: 'chat-demo:provider',
  openaiKey: 'chat-demo:api-key-openai',
  openaiBase: 'chat-demo:openai-base-url',
  openaiModel: 'chat-demo:openai-model',
  thinking: 'chat-demo:thinking',
  search: 'chat-demo:search',
  locale: 'chat-demo:locale',
}

// —— 种子数据 ——
const userMsg = (id, content, parentId, selectedChildId = null) => ({
  id,
  role: 'user',
  content,
  files: [],
  createdAt: 1700000001000,
  parentId,
  selectedChildId,
})
const assistantMsg = (id, text, parentId, selectedChildId = null, createdAt = 1700000002000) => ({
  id,
  role: 'assistant',
  createdAt,
  model: null,
  thinking: false,
  search: false,
  prefix: true,
  status: 'done',
  blocks: [{ type: 'text', text }],
  stopReason: null,
  parentId,
  selectedChildId,
})

/** 单分支一问一答会话。 */
function simpleSession(sessionId, title, qText, aText) {
  return {
    id: sessionId,
    title,
    createdAt: 1700000001000,
    updatedAt: 1700000002000,
    rootMessageId: 'q1',
    messages: [userMsg('q1', qText, null, 'r1'), assistantMsg('r1', aText, 'q1')],
  }
}

/** 双分支会话：q2 的 selectedChildId 指向 r2b（分支 B），r2a 为未选中的兄弟版本。 */
function branchSession(sessionId, title) {
  return {
    id: sessionId,
    title,
    createdAt: 1700000001000,
    updatedAt: 1700000004000,
    rootMessageId: 'q1',
    messages: [
      userMsg('q1', '请比较冷锋和暖锋的形成。', null, 'r1'),
      assistantMsg('r1', '冷锋由冷气团主动楔入暖气团下方形成，暖锋由暖气团爬升形成。', 'q1', 'q2', 1700000002000),
      userMsg('q2', '再举一个锋面气旋的例子。', 'r1', 'r2b'),
      assistantMsg('r2a', '分支A锚点回复：这是未被选中的旧版本。', 'q2', null, 1700000003000),
      assistantMsg('r2b', '分支B锚点回复：锋面气旋常出现在冷暖锋交汇处，伴随阴雨大风。', 'q2', null, 1700000004000),
    ],
  }
}

/** 合法 FlashCard 种子（同会话旧卡，召回 inSameSession）。 */
function oldCard(id, sessionId, front, back, { tags = [], updatedAt = 1700000005000, status = 'learning', interval = 3, reps = 2, deletedAt = null } = {}) {
  return {
    id,
    source: {
      kind: 'chat',
      sessionId,
      questionMessageId: 'q1',
      replyMessageId: 'r1',
      branchPath: ['q1', 'r1'],
      sourceHash: `seed-hash-${id}`,
      sourceRefs: [
        { messageId: 'q1', role: 'user', excerpt: '种子问题' },
        { messageId: 'r1', role: 'assistant', excerpt: '种子回答' },
      ],
      webSources: [],
      capturedAt: updatedAt,
    },
    groupId: null,
    seq: 1,
    kind: 'qa',
    front,
    backText: back,
    backBlocks: [{ type: 'text', text: back }],
    cloze: { slots: [] },
    tags,
    snapshot: { front, backText: back },
    status,
    interval,
    ease: 2.5,
    due: updatedAt + 86400000,
    reps,
    lapses: 0,
    lastRating: null,
    history: [],
    idempotencyKey: `seed-key-${id}`,
    createdAt: updatedAt - 1000,
    updatedAt,
    deletedAt,
    orphan: false,
    sourceKind: 'chat',
    sessionId,
    replyMessageId: 'r1',
    images: [],
  }
}

const newCandidate = (point, front, back, tags = []) => ({
  source: 'new',
  status: 'rewrite',
  point,
  suggestedKind: 'qa',
  draftFront: front,
  draftBack: back,
  quote: '',
  tags,
})
const derivedCandidate = (targetId, point, front, back, tags = []) => ({
  source: 'derived-from-old',
  status: 'rewrite',
  targetOldCardId: targetId,
  point,
  suggestedKind: 'qa',
  draftFront: front,
  draftBack: back,
  quote: '',
  tags,
})

// —— 页面工具 ——
async function seedIdb(page, { sessions = [], cards = [] } = {}) {
  await page.evaluate(
    ({ sessions, cards }) => {
      const open = () =>
        new Promise((resolve, reject) => {
          const req = indexedDB.open('chat-demo', 12)
          req.onsuccess = () => resolve(req.result)
          req.onerror = () => reject(req.error)
          req.onupgradeneeded = () => reject(new Error('unexpected upgrade'))
        })
      const put = (db, store, value) =>
        new Promise((resolve, reject) => {
          const tx = db.transaction(store, 'readwrite')
          tx.objectStore(store).put(value)
          tx.oncomplete = resolve
          tx.onerror = () => reject(tx.error)
        })
      ;(async () => {
        const db = await open()
        for (const session of sessions) {
          await put(db, 'sessions', session)
          await put(db, 'sessionSummaries', {
            id: session.id,
            title: session.title,
            createdAt: session.createdAt,
            updatedAt: session.updatedAt,
            fileIds: [],
          })
        }
        for (const card of cards) {
          await put(db, 'cards', card)
        }
        db.close()
      })()
    },
    { sessions, cards }
  )
}

/** 只读 IDB 快照：卡片总数 / candidate 数 / 组数 / 卡片明细。 */
async function idbSnapshot(page) {
  return page.evaluate(() => {
    const open = () =>
      new Promise((resolve, reject) => {
        const req = indexedDB.open('chat-demo', 12)
        req.onsuccess = () => resolve(req.result)
        req.onerror = () => reject(req.error)
      })
    const all = (db, store) =>
      new Promise((resolve, reject) => {
        const tx = db.transaction(store)
        const r = tx.objectStore(store).getAll()
        r.onsuccess = () => resolve(r.result)
        r.onerror = () => reject(r.error)
      })
    return open().then(async (db) => {
      const cards = await all(db, 'cards')
      const groups = await all(db, 'cardGroups')
      db.close()
      return {
        version: db.version,
        cardCount: cards.length,
        candidateCount: cards.filter((c) => c.status === 'candidate').length,
        groupCount: groups.length,
        cards: cards.map((c) => ({
          id: c.id,
          front: c.front,
          status: c.status,
          interval: c.interval,
          deletedAt: c.deletedAt,
          updatedAt: c.updatedAt,
          replacesCardId: c.replacesCardId,
          derivedInSessionId: c.derivedInSessionId,
          idempotencyKey: c.idempotencyKey,
        })),
      }
    })
  })
}

async function setupPage(browser, viewport, { sessions = [], cards = [] } = {}) {
  const context = await browser.newContext({ viewport })
  const page = await context.newPage()
  const pageErrors = []
  const consoleErrors = []
  page.on('pageerror', (e) => pageErrors.push(e.message))
  page.on('console', (m) => {
    if (m.type() === 'error') consoleErrors.push(m.text())
  })
  await page.addInitScript((keys) => {
    localStorage.setItem(keys.locale, 'zh-CN')
    localStorage.setItem(keys.provider, 'openai')
    localStorage.setItem(keys.openaiKey, 'probe-key')
    localStorage.setItem(keys.openaiBase, `http://127.0.0.1:${keys.fakePort}`)
    localStorage.setItem(keys.openaiModel, 'deepseek-flash')
    localStorage.setItem(keys.thinking, 'false')
    localStorage.setItem(keys.search, 'false')
  }, { ...LOCAL_KEYS, fakePort: fakeServer.address().port })
  await page.goto(`http://127.0.0.1:${staticServer.port}/index.html?r4E2e=1`, { waitUntil: 'load' })
  await sleep(300)
  await seedIdb(page, { sessions, cards })
  await page.reload({ waitUntil: 'load' })
  await sleep(300)
  return { page, context, pageErrors, consoleErrors }
}

async function openSession(page, title) {
  const items = page.locator('[class*="item-"]')
  if ((await items.count()) > 0 && (await items.first().isVisible().catch(() => false))) {
    await page.locator('[class*="item-"]', { hasText: title }).first().click()
  } else {
    const menu = page.locator('button[aria-label="打开边栏"]')
    if ((await menu.count()) > 0) {
      await menu.first().click()
      await sleep(200)
    }
    await page.locator('[class*="item-"]', { hasText: title }).first().click()
  }
  await sleep(300)
}

function candidateCards(page) {
  return page.locator('[class*="candidate-"]')
}

async function openCardingPanel(page) {
  await page.locator('button[aria-label="会话成卡"]').first().click()
  await sleep(300)
}

async function sendInstruction(page, text) {
  const input = page.locator('input[aria-label="会话成卡指令"]')
  await input.fill(text)
  await input.press('Enter')
}

// —— 主流程 ——
const staticServer = await startStaticServer(DEFAULT_DIST)
await new Promise((r) => fakeServer.listen(0, '127.0.0.1', r))
console.log(`静态服务 ${staticServer.port}，假 SSE 服务 ${fakeServer.address().port}`)

const browser = await chromium.launch({
  executablePath: CHROMIUM_PATH,
  headless: true,
  args: ['--no-sandbox', '--disable-dev-shm-usage'],
})

const QA_TURN = {
  q: '什么是锋面气旋？它通常出现在什么天气系统附近？',
  a: '锋面气旋是温带气旋的一种，常出现在冷暖锋交汇处，伴随阴雨大风天气。',
}

try {
  // ===== 场景 ①：分支会话 prompt 只含可见分支 B；打开面板 0 次 AI 请求 =====
  resetController([{ type: 'valid', candidates: [newCandidate('锋面气旋', '锋面气旋是什么？', '冷暖锋交汇处的温带气旋。')] }])
  {
    const s = await setupPage(browser, { width: 390, height: 844 }, {
      sessions: [branchSession('sess-sc-1', 'SC场景①分支成卡')],
    })
    await openSession(s.page, 'SC场景①分支成卡')
    await openCardingPanel(s.page)
    await sleep(400)
    check('① 打开面板未发指令：0 次 AI 请求', ctrl.requests === 0, `requests=${ctrl.requests}`)
    await s.page.locator('button:has-text("整理本次对话")').click()
    await candidateCards(s.page).first().waitFor({ state: 'visible', timeout: 8000 })
    await sleep(200)
    check('① 首轮产生 1 个候选', (await candidateCards(s.page).count()) === 1, `count=${await candidateCards(s.page).count()}`)
    const payload = ctrl.payloads[ctrl.payloads.length - 1]
    const transcriptText = (payload?.transcript ?? []).map((i) => i.excerpt).join('\n')
    check('① prompt transcript 含分支 B 锚点', transcriptText.includes('分支B锚点回复'), transcriptText.slice(0, 120))
    check('① prompt transcript 不含未选分支 A', !transcriptText.includes('分支A锚点回复'), '')
    check('① transcriptMessageIds 与可见分支一致',
      JSON.stringify(payload?.transcriptMessageIds) === JSON.stringify(['q1', 'r1', 'q2', 'r2b']),
      JSON.stringify(payload?.transcriptMessageIds))
    await s.page.screenshot({ path: path.join(shotsDir, 'shot1-branch-390.png') })
    report.screenshots.push('shot1-branch-390.png')
    check('① 无 pageerror', s.pageErrors.length === 0, JSON.stringify(s.pageErrors))
    check('① 无 console error', s.consoleErrors.length === 0, JSON.stringify(s.consoleErrors))
    await s.context.close()
  }

  // ===== 场景 ②：manualTouched → protected 提议 → 接受 → 回滚；全程零写入 =====
  resetController([
    { type: 'valid', candidates: [
      newCandidate('气团', '什么是气团？', '水平方向物理性质均匀的大范围空气团。'),
      newCandidate('锋面', '什么是锋面？', '冷暖气团之间的倾斜过渡带。'),
    ] },
    { type: 'fn', fn: (payload) => ({
      candidates: [
        ...payload.currentCandidates.map((c) => c.protected
          ? {
              candidateId: c.candidateId,
              source: c.source,
              status: 'rewrite',
              explicitTarget: true,
              point: c.point,
              suggestedKind: c.suggestedKind,
              draftFront: `AI建议正面-${c.candidateId.slice(0, 4)}`,
              draftBack: 'AI 建议的背面内容。',
              quote: '',
              tags: c.tags ?? [],
            }
          : { candidateId: c.candidateId, source: c.source, status: 'keep' }),
        newCandidate('气旋', '什么是气旋？', '绕低压中心旋转的大尺度空气涡旋。'),
      ],
      removals: [],
      summary: '第二轮调整',
    }) },
  ])
  {
    const s = await setupPage(browser, { width: 390, height: 844 }, {
      sessions: [simpleSession('sess-sc-2', 'SC场景②保护回滚', QA_TURN.q, QA_TURN.a)],
    })
    const snapBefore = await idbSnapshot(s.page)
    await openSession(s.page, 'SC场景②保护回滚')
    await openCardingPanel(s.page)
    await s.page.locator('button:has-text("整理本次对话")').click()
    await candidateCards(s.page).first().waitFor({ state: 'visible', timeout: 8000 })
    await sleep(200)
    check('② 首轮 2 个候选', (await candidateCards(s.page).count()) === 2, `count=${await candidateCards(s.page).count()}`)

    // 手动编辑第 1 个候选正面 → manualTouched。
    const firstCard = candidateCards(s.page).nth(0)
    const firstFront = firstCard.locator('[class*="frontInput-"]')
    await firstFront.fill('手动改写的正面')
    await sleep(150)

    // 发指令：AI 改写被保护候选（explicitTarget）+ 新增 1 张。
    await sendInstruction(s.page, '把第一张改得更简洁')
    await s.page.locator('text=受保护修改待确认').first().waitFor({ state: 'visible', timeout: 8000 })
    await sleep(200)
    check('② 提议区出现且候选数 3', (await candidateCards(s.page).count()) === 3, `count=${await candidateCards(s.page).count()}`)
    const keptFront = await firstCard.locator('[class*="frontInput-"]').inputValue()
    check('② 原卡保留手动内容未被改写', keptFront === '手动改写的正面', keptFront)
    const snapMid = await idbSnapshot(s.page)
    check('③ 面板打开+AI 两轮后 IDB 零写入',
      snapMid.cardCount === snapBefore.cardCount && snapMid.candidateCount === 0 && snapMid.groupCount === 0,
      JSON.stringify({ cards: snapMid.cardCount, groups: snapMid.groupCount }))

    // 接受提议 → diff 生效、selected 保持（原 selected=true）。
    await s.page.locator('[class*="proposal"] button:has-text("接受")').first().click()
    await sleep(300)
    const acceptedFront = await firstCard.locator('[class*="frontInput-"]').inputValue()
    check('② 接受后正面为 AI 建议稿', acceptedFront.startsWith('AI建议正面-'), acceptedFront)
    const stillSelected = await firstCard.locator('input[type="checkbox"]').isChecked()
    check('② 接受后 selected 保持勾选', stillSelected === true, `checked=${stillSelected}`)

    // 回滚到首轮 AI 版本：候选回到 2 个、保护标记与提议清空，仍零写入。
    await s.page.locator('button:has-text("修订日志")').first().click()
    await sleep(200)
    const rollbackButtons = s.page.locator('button:has-text("回滚到此版")')
    check('② 修订日志含 2 条 AI 版本', (await rollbackButtons.count()) === 2, `count=${await rollbackButtons.count()}`)
    await rollbackButtons.nth(1).click() // 列表倒序：nth(1) = 首轮
    await sleep(300)
    check('② 回滚后候选恢复为 2 个', (await candidateCards(s.page).count()) === 2, `count=${await candidateCards(s.page).count()}`)
    const rolledFront = await candidateCards(s.page).nth(0).locator('[class*="frontInput-"]').inputValue()
    check('② 回滚恢复首轮 AI 正面', rolledFront === '什么是气团？', rolledFront)
    check('② 回滚后提议区清空', (await s.page.locator('text=受保护修改待确认').count()) === 0, '')
    const snapAfter = await idbSnapshot(s.page)
    check('② 回滚全程 IDB 仍零写入', snapAfter.cardCount === 0 && snapAfter.groupCount === 0, JSON.stringify(snapAfter.cardCount))
    await s.page.screenshot({ path: path.join(shotsDir, 'shot2-rollback-390.png') })
    report.screenshots.push('shot2-rollback-390.png')
    check('② 无 pageerror', s.pageErrors.length === 0, JSON.stringify(s.pageErrors))
    check('② 无 console error', s.consoleErrors.length === 0, JSON.stringify(s.consoleErrors))
    await s.context.close()
  }

  // ===== 场景 ④+⑤：derived 组 create-only / replace-old + 并发修改冲突 =====
  const oldA = oldCard('oldcardA-001', 'sess-sc-4', '旧卡A正面', '旧卡A背面', { tags: ['气团'], updatedAt: 1700000005000 })
  const oldB = oldCard('oldcardB-002', 'sess-sc-4', '旧卡B正面', '旧卡B背面', { tags: ['锋面'], updatedAt: 1700000006000 })
  resetController([
    { type: 'fn', fn: (payload) => {
      const olds = payload.relatedOldCards ?? []
      // 召回排序同会话按 updatedAt 降序，不能用下标；按 front 文字识别种子卡。
      const a = olds.find((o) => o.front === '旧卡A正面')?.oldCardId
      const b = olds.find((o) => o.front === '旧卡B正面')?.oldCardId
      return {
        candidates: [
          ...(a ? [derivedCandidate(a, '改写A', 'A改写正面', 'A改写背面', ['气团'])] : []),
          ...(b ? [derivedCandidate(b, '改写B1', 'B改写正面一', 'B改写背面一', ['锋面']),
                  derivedCandidate(b, '改写B2', 'B改写正面二', 'B改写背面二', ['锋面'])] : []),
          newCandidate('新卡一', '新卡正面一', '新卡背面一'),
          newCandidate('新卡二', '新卡正面二', '新卡背面二'),
        ],
        removals: [],
        summary: '含替换组',
      }
    } },
  ])
  {
    const s = await setupPage(browser, { width: 390, height: 844 }, {
      sessions: [simpleSession('sess-sc-4', 'SC场景④替换组', QA_TURN.q, QA_TURN.a)],
      cards: [oldA, oldB],
    })
    await openSession(s.page, 'SC场景④替换组')
    await openCardingPanel(s.page)
    await s.page.locator('button:has-text("整理本次对话")').click()
    await candidateCards(s.page).first().waitFor({ state: 'visible', timeout: 8000 })
    await sleep(300)
    check('④ 候选 5 个（3 derived + 2 new）', (await candidateCards(s.page).count()) === 5, `count=${await candidateCards(s.page).count()}`)

    // 勾选 3 个 derived（默认不选），取消勾选第 5 个纯 new（n2）。
    for (const idx of [0, 1, 2]) {
      const box = candidateCards(s.page).nth(idx).locator('input[type="checkbox"]')
      if (!(await box.isChecked())) {
        await box.check()
      }
    }
    const n2box = candidateCards(s.page).nth(4).locator('input[type="checkbox"]')
    if (await n2box.isChecked()) {
      await n2box.uncheck()
    }
    await sleep(300)

    // 替换组决策：B 组（2 名成员全选）选 replace-old；A 组保持 create-only。
    const groupB = s.page.locator('[class*="replaceGroup-"]', { hasText: oldB.id.slice(0, 8) })
    await groupB.locator('label', { hasText: '替换旧卡' }).click()
    await sleep(200)

    await s.page.locator('button:has-text("确认入库")').click()
    await sleep(600)
    const snap = await idbSnapshot(s.page)
    const newCards = snap.cards.filter((c) => !c.id.startsWith('oldcard'))
    const byFront = Object.fromEntries(newCards.map((c) => [c.front, c]))
    check('④ 入库 4 张新卡', newCards.length === 4, `total=${snap.cardCount} new=${newCards.length}`)
    const cardA = snap.cards.find((c) => c.id === 'oldcardA-001')
    const cardB = snap.cards.find((c) => c.id === 'oldcardB-002')
    check('④ create-only 组旧卡 A 未软删', cardA && cardA.deletedAt === null, JSON.stringify(cardA))
    check('④ replace-old 组旧卡 B 已软删', cardB && cardB.deletedAt !== null && cardB.deletedAt === cardB.updatedAt, JSON.stringify(cardB))
    const bReplacements = newCards.filter((c) => c.replacesCardId === 'oldcardB-002')
    check('④ B 组 2 张新卡带 replacesCardId 且 interval=0',
      bReplacements.length === 2 && bReplacements.every((c) => c.interval === 0),
      JSON.stringify(bReplacements.map((c) => ({ f: c.front, i: c.interval, r: c.replacesCardId }))))
    check('④ create-only derived 不写 replacesCardId',
      byFront['A改写正面'] && byFront['A改写正面'].replacesCardId === undefined, JSON.stringify(byFront['A改写正面']))
    check('④ 未选中的纯 new 候选仍留在面板', (await candidateCards(s.page).count()) === 1, `count=${await candidateCards(s.page).count()}`)
    await s.page.screenshot({ path: path.join(shotsDir, 'shot4-confirm-390.png') })
    report.screenshots.push('shot4-confirm-390.png')
    check('④ 无 pageerror', s.pageErrors.length === 0, JSON.stringify(s.pageErrors))
    check('④ 无 console error', s.consoleErrors.length === 0, JSON.stringify(s.consoleErrors))
    await s.context.close()
  }

  // ===== 场景 ⑤：目标卡并发修改 → target_conflict，UI 冲突提示、IDB 零变化 =====
  {
    const target = oldCard('oldcardC-003', 'sess-sc-5', '目标卡正面', '目标卡背面', { tags: ['气旋'], updatedAt: 1700000005000 })
    resetController([{ type: 'valid', candidates: [] }])
    const s = await setupPage(browser, { width: 390, height: 844 }, {
      sessions: [simpleSession('sess-sc-5', 'SC场景⑤并发冲突', QA_TURN.q, QA_TURN.a)],
      cards: [target],
    })
    const snapBefore = await idbSnapshot(s.page)
    await openSession(s.page, 'SC场景⑤并发冲突')
    await openCardingPanel(s.page)
    await sleep(300)
    // 「改这张」→ derived 候选 → 勾选 → replace-old。
    await s.page.locator('[class*="oldCard-"] button:has-text("改这张")').first().click()
    await sleep(300)
    check('⑤ derived 候选出现', (await candidateCards(s.page).count()) === 1, `count=${await candidateCards(s.page).count()}`)
    const box = candidateCards(s.page).nth(0).locator('input[type="checkbox"]')
    if (!(await box.isChecked())) {
      await box.check()
    }
    await sleep(200)
    const group = s.page.locator('[class*="replaceGroup-"]', { hasText: target.id.slice(0, 8) })
    await group.locator('label', { hasText: '替换旧卡' }).click()
    await sleep(200)
    // 注入：commitCardBatch 前把目标卡 updatedAt 改掉（模拟并发修改）。
    await s.page.evaluate((cardId) => {
      window.__sessionCardingTest.setBeforeCommit(async () => {
        const db = await new Promise((resolve, reject) => {
          const req = indexedDB.open('chat-demo', 12)
          req.onsuccess = () => resolve(req.result)
          req.onerror = () => reject(req.error)
        })
        const card = await new Promise((resolve, reject) => {
          const tx = db.transaction('cards', 'readonly')
          const r = tx.objectStore('cards').get(cardId)
          r.onsuccess = () => resolve(r.result)
          r.onerror = () => reject(r.error)
        })
        card.updatedAt = card.updatedAt + 777
        await new Promise((resolve, reject) => {
          const tx = db.transaction('cards', 'readwrite')
          tx.objectStore('cards').put(card)
          tx.oncomplete = resolve
          tx.onerror = () => reject(tx.error)
        })
        db.close()
      })
    }, target.id)
    await s.page.locator('button:has-text("确认入库")').click()
    await s.page.locator('text=冲突卡片').first().waitFor({ state: 'visible', timeout: 8000 })
    await sleep(300)
    check('⑤ UI 显示冲突提示', true, 'ok')
    const snapAfter = await idbSnapshot(s.page)
    const cardC = snapAfter.cards.find((c) => c.id === 'oldcardC-003')
    check('⑤ 目标卡未被软删（deletedAt 仍 null）', cardC && cardC.deletedAt === null, JSON.stringify(cardC))
    check('⑤ 零新卡写入', snapAfter.cardCount === snapBefore.cardCount, `before=${snapBefore.cardCount} after=${snapAfter.cardCount}`)
    await s.page.evaluate(() => window.__sessionCardingTest.setBeforeCommit(null))
    await s.page.screenshot({ path: path.join(shotsDir, 'shot5-conflict-390.png') })
    report.screenshots.push('shot5-conflict-390.png')
    check('⑤ 无 pageerror', s.pageErrors.length === 0, JSON.stringify(s.pageErrors))
    check('⑤ 无 console error', s.consoleErrors.length === 0, JSON.stringify(s.consoleErrors))
    await s.context.close()
  }

  // ===== 场景 ⑥：回滚重确认 → 幂等键冲突（含回收站软删同键卡），零复活零新写 =====
  resetController([
    { type: 'valid', candidates: [
      newCandidate('幂等甲', '幂等正面甲', '幂等背面甲'),
      newCandidate('幂等乙', '幂等正面乙', '幂等背面乙'),
    ] },
  ])
  {
    const s = await setupPage(browser, { width: 390, height: 844 }, {
      sessions: [simpleSession('sess-sc-6', 'SC场景⑥幂等冲突', QA_TURN.q, QA_TURN.a)],
    })
    await openSession(s.page, 'SC场景⑥幂等冲突')
    await openCardingPanel(s.page)
    await s.page.locator('button:has-text("整理本次对话")').click()
    await candidateCards(s.page).first().waitFor({ state: 'visible', timeout: 8000 })
    await sleep(200)
    // 首次确认：2 张新卡入库。
    await s.page.locator('button:has-text("确认入库")').click()
    await sleep(600)
    const snap1 = await idbSnapshot(s.page)
    check('⑥ 首次确认入库 2 张', snap1.cardCount === 2, `count=${snap1.cardCount}`)
    const writtenKeys = snap1.cards.map((c) => c.idempotencyKey)
    // 把第 1 张软删（模拟用户已送回收站）。
    await s.page.evaluate(() => {
      const open = () => new Promise((resolve, reject) => {
        const req = indexedDB.open('chat-demo', 12)
        req.onsuccess = () => resolve(req.result)
        req.onerror = () => reject(req.error)
      })
      const all = (db, store) => new Promise((resolve, reject) => {
        const tx = db.transaction(store)
        const r = tx.objectStore(store).getAll()
        r.onsuccess = () => resolve(r.result)
        r.onerror = () => reject(r.error)
      })
      return open().then(async (db) => {
        const cards = await all(db, 'cards')
        const target = cards[0]
        target.deletedAt = 1700009999000
        target.updatedAt = 1700009999000
        await new Promise((resolve, reject) => {
          const tx = db.transaction('cards', 'readwrite')
          tx.objectStore('cards').put(target)
          tx.oncomplete = resolve
          tx.onerror = () => reject(tx.error)
        })
        db.close()
      })
    })
    // 回滚到 AI 版本 → 候选（含原 originToken）恢复 → 再次确认必撞同一幂等键。
    await s.page.locator('button:has-text("修订日志")').first().click()
    await sleep(200)
    await s.page.locator('button:has-text("回滚到此版")').first().click()
    await sleep(300)
    check('⑥ 回滚后候选恢复 2 个', (await candidateCards(s.page).count()) === 2, `count=${await candidateCards(s.page).count()}`)
    await s.page.locator('button:has-text("确认入库")').click()
    await s.page.locator('text=冲突卡片').first().waitFor({ state: 'visible', timeout: 8000 })
    await sleep(300)
    const snap2 = await idbSnapshot(s.page)
    check('⑥ 幂等冲突：卡片总数不增', snap2.cardCount === 2, `count=${snap2.cardCount}`)
    const recycled = snap2.cards.find((c) => c.deletedAt !== null)
    check('⑥ 回收站同键卡未复活（deletedAt 保持）',
      recycled && recycled.deletedAt === 1700009999000 && recycled.updatedAt === 1700009999000,
      JSON.stringify(recycled))
    check('⑥ 幂等键集合未变',
      JSON.stringify([...snap2.cards.map((c) => c.idempotencyKey)].sort()) === JSON.stringify([...writtenKeys].sort()),
      '')
    // 「去管理页查看」入口：冲突后用户可关面板进管理页。走真实关闭确认流再断言入口。
    await s.page.locator('button[aria-label="关闭"]').first().click()
    await sleep(300)
    const closeAnyway = s.page.locator('button:has-text("仍要关闭")')
    if ((await closeAnyway.count()) > 0) {
      await closeAnyway.first().click()
      await sleep(300)
    }
    const menuBtn = s.page.locator('button[aria-label="打开边栏"]')
    if ((await menuBtn.count()) > 0) {
      await menuBtn.first().click()
      await sleep(300)
    }
    const manageEntry = await s.page.locator('button, [class*="item-"], a', { hasText: '记忆卡片' }).count()
    check('⑥ 管理页入口存在', manageEntry > 0, `count=${manageEntry}`)
    await s.page.screenshot({ path: path.join(shotsDir, 'shot6-idem-390.png') })
    report.screenshots.push('shot6-idem-390.png')
    check('⑥ 无 pageerror', s.pageErrors.length === 0, JSON.stringify(s.pageErrors))
    check('⑥ 无 console error', s.consoleErrors.length === 0, JSON.stringify(s.consoleErrors))
    await s.context.close()
  }

  // ===== 场景 ⑦：busy 禁用 + 取消 + 迟到结果不覆盖 + 窄视口 =====
  resetController([
    { type: 'valid', candidates: [newCandidate('忙甲', '忙正面甲', '忙背面甲')] },
    { type: 'slow', delayMs: 1500, candidates: [newCandidate('忙乙', '忙正面乙', '忙背面乙')] },
  ])
  {
    const s = await setupPage(browser, { width: 390, height: 844 }, {
      sessions: [simpleSession('sess-sc-7', 'SC场景⑦忙态', QA_TURN.q, QA_TURN.a)],
    })
    await openSession(s.page, 'SC场景⑦忙态')
    await openCardingPanel(s.page)
    await s.page.locator('button:has-text("整理本次对话")').click()
    await candidateCards(s.page).first().waitFor({ state: 'visible', timeout: 8000 })
    await sleep(200)
    // 第二轮 slow：busy 期间断言禁用与不清空，并持续抓 IDB。
    const baseline = await idbSnapshot(s.page)
    await sendInstruction(s.page, '再来一张')
    await sleep(300)
    const firstInput = candidateCards(s.page).nth(0).locator('[class*="frontInput-"]')
    const firstBox = candidateCards(s.page).nth(0).locator('input[type="checkbox"]')
    check('⑦ busy 期间正面输入禁用', await firstInput.isDisabled(), '')
    check('⑦ busy 期间勾选禁用', await firstBox.isDisabled(), '')
    check('⑦ busy 期间旧候选不清空', (await candidateCards(s.page).count()) === 1, `count=${await candidateCards(s.page).count()}`)
    // busy 期间持续抓 IDB（约 1s，覆盖 slow 响应窗口）。
    let idbStable = true
    for (let i = 0; i < 4; i++) {
      await sleep(250)
      const snap = await idbSnapshot(s.page)
      if (snap.cardCount !== baseline.cardCount || snap.candidateCount !== baseline.candidateCount || snap.groupCount !== baseline.groupCount) {
        idbStable = false
      }
    }
    check('③ busy 期间 IDB 持续零写入', idbStable, '')
    // 取消 → 等待迟到的 slow 响应落地，面板不得被覆盖。
    await s.page.locator('[class*="composer-"] button:has-text("取消")').first().click()
    await sleep(1800)
    check('⑦ 取消后迟到结果不覆盖（仍 1 候选）', (await candidateCards(s.page).count()) === 1, `count=${await candidateCards(s.page).count()}`)
    check('⑦ 取消后输入恢复可用', !(await firstInput.isDisabled()), '')
    const overflow = await measureOverflow(s.page, 2)
    check('⑦ 窄视口无横向溢出', !overflow.overflowing, JSON.stringify(overflow.diffs))
    await s.page.screenshot({ path: path.join(shotsDir, 'shot7-busy-390.png') })
    report.screenshots.push('shot7-busy-390.png')
    check('⑦ 无 pageerror', s.pageErrors.length === 0, JSON.stringify(s.pageErrors))
    check('⑦ 无 console error', s.consoleErrors.length === 0, JSON.stringify(s.consoleErrors))
    await s.context.close()
  }

  // ===== 场景 ⑧/⑨：v12 IDB 版本与读写不回退（已由各场景种子/快照隐式覆盖，显式断言一次）=====
  {
    const s = await setupPage(browser, { width: 390, height: 844 }, {
      sessions: [simpleSession('sess-sc-8', 'SC场景⑧版本', QA_TURN.q, QA_TURN.a)],
      cards: [oldCard('ver-card', 'sess-sc-8', '版本卡', '版本卡背面')],
    })
    const snap = await idbSnapshot(s.page)
    check('⑨ IDB version===12 且读写正常', snap.version === 12 && snap.cardCount === 1, `version=${snap.version} cards=${snap.cardCount}`)
    check('⑧ 页面无 pageerror', s.pageErrors.length === 0, JSON.stringify(s.pageErrors))
    check('⑧ 页面无 console error', s.consoleErrors.length === 0, JSON.stringify(s.consoleErrors))
    await s.context.close()
  }
} catch (error) {
  report.errors.push(String(error && error.stack ? error.stack : error))
  failures.push('探针执行异常: ' + String(error))
} finally {
  await browser.close()
  fakeServer.close()
  staticServer.server.close()
}

fs.writeFileSync(path.join(evidenceDir, 'probe-report.json'), JSON.stringify(report, null, 2))
if (failures.length) {
  console.error(`\n探针未通过：${failures.length} 项`)
  process.exit(1)
}
console.log(`\n探针通过：${report.checks.length} 项断言`)
