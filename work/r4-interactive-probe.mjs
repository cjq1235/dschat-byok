// R4 增量（F2 对话成卡 interactive MVP）无头探针：真实 Chromium IndexedDB + 真实 UI 交互 + 假 SSE 出站链路。
//
// 覆盖（spec §3.2 / 执行计划 §7）：
//  ① 打开面板 → loading → 4 候选（2 qa + 2 cloze）；确认前 IDB 零写入；编辑正面、取消 1 项后确认 3 张，
//     内容来自草稿（未走回合抽取覆盖），模式 A 同组 cardIds 与 seq 递增；复习页可见新卡。
//  ② 关闭重开重新分析、原样再次确认 → 全部 reused，卡片数不增（幂等重入）。
//  ③ 单轮追问：追问请求携带 point/instruction，返回子项渲染；关闭面板不点确认 → IDB 零写入。
//  ④ 整体坏 JSON（围栏包裹）→ 错误态 + 手动重试；IDB 零写入；重试恢复合法数组。
//  ⑤ 挂起流经测试缝注入 200ms 超时 → 超时类错误，请求计数恰为 1（零自动重试），零写入。
//  ⑥ 390×844 / 1280×800 无横向溢出、无 pageerror / console error。
//
// 运行：node work/r4-interactive-probe.mjs
// 环境变量：PLAYWRIGHT_PATH / CHROMIUM_PATH（沿用 _lib.mjs 默认值）。
// 纪律：仅真实 page.click / fill / keyboard.press；不用 el.click()、不用 evaluate 触发 DOM click。
// page.evaluate 仅用于种子数据 / 预置测试配置 / 只读计数与断言。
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
const evidenceDir = path.join(here, 'r4-evidence')
const shotsDir = path.join(evidenceDir, 'shots')
fs.mkdirSync(shotsDir, { recursive: true })

const require = createRequire(path.join(PLAYWRIGHT_PATH, 'package.json'))
const { chromium } = require('playwright')

// —— 假候选 JSON（2 qa + 2 cloze）——
const VALID_4 = [
  {
    point: '气团定义',
    suggestedKind: 'qa',
    draftFront: '什么是气团？',
    draftBack: '水平方向上温度、湿度等物理性质较均匀的大范围空气团。',
    quote: '气团是指在水平方向上温度、湿度等物理性质比较均匀的大范围空气团。',
  },
  {
    point: '冷暖气团差异',
    suggestedKind: 'qa',
    draftFront: '冷气团和暖气团有什么差异？',
    draftBack: '冷气团温度低、密度大；暖气团温度高、密度小。',
    quote: '冷气团温度低、密度大，暖气团温度高、密度小。',
  },
  {
    point: '冷锋形成',
    suggestedKind: 'cloze',
    draftFront: '冷气团主动向==暖气团==移动形成==冷锋==。',
    draftBack: '冷气团主动推移，暖气团被迫抬升，常带来大风降温。',
    quote: '冷气团主动向暖气团移动形成冷锋',
  },
  {
    point: '暖锋形成',
    suggestedKind: 'cloze',
    draftFront: '暖气团主动向==冷气团==移动形成==暖锋==。',
    draftBack: '暖气团沿冷气团爬升，多连续性降水。',
    quote: '暖气团主动向冷气团移动形成暖锋',
  },
]

const FOLLOW_UP_CHILD = [
  {
    point: '冷锋过境天气',
    suggestedKind: 'cloze',
    draftFront: '冷锋过境后==气压==升高、==气温==下降。',
    draftBack: '冷气团取代暖气团控制该区域。',
    quote: '常带来阴雨大风天气',
  },
]

const REPLY_TEXT =
  '气团是指在水平方向上温度、湿度等物理性质比较均匀的大范围空气团。冷气团温度低、密度大，暖气团温度高、密度小。' +
  '冷气团主动向暖气团移动形成冷锋，暖气团主动向冷气团移动形成暖锋。冷暖锋交汇常形成锋面气旋，带来阴雨大风天气。'

// —— 假 SSE 服务 ——
const ctrl = {
  requests: 0,
  plan: [],
  followUpPayload: null,
  chunkDelayMs: 120,
}

function resetController(plan, { chunkDelayMs = 120 } = {}) {
  ctrl.requests = 0
  ctrl.plan = [...plan]
  ctrl.followUpPayload = null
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
    ctrl.requests += 1
    const userContent = Array.isArray(parsed.messages)
      ? parsed.messages.find((m) => m.role === 'user')?.content ?? ''
      : ''
    let payload = {}
    try {
      payload = JSON.parse(userContent)
    } catch {
      payload = {}
    }
    if (payload.followUp) {
      ctrl.followUpPayload = payload.followUp
    }
    const item = ctrl.plan.shift() ?? { type: 'valid4' }
    res.writeHead(200, {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache',
      Connection: 'keep-alive',
      ...CORS,
    })
    if (item.type === 'hang') {
      return // 静默挂起，等待客户端超时收口
    }
    if (item.type === 'bad') {
      // 围栏包裹 + 前后解释文字：严格解析器整体拒绝。
      void streamText(res, '```json\n' + JSON.stringify(VALID_4) + '\n```\n上面是整理结果。', ctrl.chunkDelayMs)
      return
    }
    if (item.type === 'followUp1') {
      void streamText(res, JSON.stringify(FOLLOW_UP_CHILD), ctrl.chunkDelayMs)
      return
    }
    void streamText(res, JSON.stringify(VALID_4), ctrl.chunkDelayMs)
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

const state = { page: null }
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

const LOCAL_KEYS = {
  provider: 'chat-demo:provider',
  openaiKey: 'chat-demo:api-key-openai',
  openaiBase: 'chat-demo:openai-base-url',
  openaiModel: 'chat-demo:openai-model',
  thinking: 'chat-demo:thinking',
  search: 'chat-demo:search',
  locale: 'chat-demo:locale',
  modePrefix: 'chat-demo:cards:session-mode:',
}

async function seedIdb(page, { title, sessionId, groupMode } = {}) {
  await page.evaluate(
    ({ title, sessionId, groupMode }) => {
      const open = () =>
        new Promise((resolve, reject) => {
          const req = indexedDB.open('chat-demo', 12)
          req.onsuccess = () => resolve(req.result)
          req.onerror = () => reject(req.error)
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
        const session = {
          id: sessionId,
          title,
          createdAt: 1700000001000,
          updatedAt: 1700000002000,
          rootMessageId: 'q-a',
          messages: [
            {
              id: 'q-a',
              role: 'user',
              content: '讲一讲气团、冷锋与暖锋的形成。',
              files: [],
              createdAt: 1700000001000,
              parentId: null,
              selectedChildId: 'r-a',
            },
            {
              id: 'r-a',
              role: 'assistant',
              createdAt: 1700000002000,
              model: null,
              thinking: false,
              search: false,
              prefix: true,
              status: 'done',
              blocks: [{ type: 'text', text: '气团是指在水平方向上温度、湿度等物理性质比较均匀的大范围空气团。冷气团温度低、密度大，暖气团温度高、密度小。冷气团主动向暖气团移动形成冷锋，暖气团主动向冷气团移动形成暖锋。冷暖锋交汇常形成锋面气旋，带来阴雨大风天气。' }],
              stopReason: null,
              parentId: 'q-a',
            },
          ],
        }
        await put(db, 'sessions', session)
        await put(db, 'sessionSummaries', {
          id: sessionId,
          title,
          createdAt: 1700000001000,
          updatedAt: 1700000002000,
          fileIds: [],
        })
        if (groupMode === 'A') {
          localStorage.setItem(`${'chat-demo:cards:session-mode:'}${sessionId}`, 'A')
        } else {
          localStorage.removeItem(`${'chat-demo:cards:session-mode:'}${sessionId}`)
        }
        db.close()
      })()
    },
    { title, sessionId, groupMode }
  )
}

async function idbSnapshot() {
  return state.page.evaluate(() => {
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
        cardCount: cards.length,
        groupCount: groups.length,
        cards: cards.map((c) => ({ id: c.id, front: c.front, seq: c.seq, groupId: c.groupId })),
        fronts: cards.map((c) => c.front),
        groupIds: cards.map((c) => c.groupId),
        groupCardIds: groups.map((g) => g.cardIds),
      }
    })
  })
}

async function setupPage(browser, viewport, title, sessionId, { groupMode, timeoutMs } = {}) {
  const context = await browser.newContext({ viewport })
  const page = await context.newPage()
  const pageErrors = []
  const consoleErrors = []
  page.on('pageerror', (e) => pageErrors.push(e.message))
  page.on('console', (m) => {
    if (m.type() === 'error') consoleErrors.push(m.text())
  })
  await page.addInitScript(
    ({ keys, fakePort, sessionId, groupMode, timeoutMs }) => {
      localStorage.setItem(keys.locale, 'zh-CN')
      localStorage.setItem(keys.provider, 'openai')
      localStorage.setItem(keys.openaiKey, 'probe-key')
      localStorage.setItem(keys.openaiBase, `http://127.0.0.1:${fakePort}`)
      localStorage.setItem(keys.openaiModel, 'deepseek-flash')
      localStorage.setItem(keys.thinking, 'false')
      localStorage.setItem(keys.search, 'false')
      if (groupMode === 'A') {
        localStorage.setItem(`${keys.modePrefix}${sessionId}`, 'A')
      }
      if (timeoutMs != null) {
        localStorage.setItem('r4-timeout', String(timeoutMs))
      }
    },
    { keys: LOCAL_KEYS, fakePort: fakeServer.address().port, sessionId, groupMode, timeoutMs }
  )
  await page.goto(`http://127.0.0.1:${staticServer.port}/index.html?r4E2e=1`, { waitUntil: 'load' })
  await sleep(300)
  await seedIdb(page, { title, sessionId, groupMode })
  await page.reload({ waitUntil: 'load' })
  await sleep(300)
  if (timeoutMs != null) {
    await page.evaluate((ms) => window.__interactiveComposerTest?.configureTesting({ timeoutMs: ms }), timeoutMs)
  }
  state.page = page
  await openSession(title)
  return { page, context, pageErrors, consoleErrors }
}

async function openSession(title) {
  const items = state.page.locator('[class*="item-"]')
  if ((await items.count()) > 0 && (await items.first().isVisible().catch(() => false))) {
    await state.page.locator('[class*="item-"]', { hasText: title }).first().click()
  } else {
    const menu = state.page.locator('button[aria-label="打开边栏"]')
    if ((await menu.count()) > 0) {
      await menu.first().click()
      await sleep(200)
    }
    await state.page.locator('[class*="item-"]', { hasText: title }).first().click()
  }
  await sleep(300)
}

async function openCardsPanel() {
  const btn = state.page.locator('button', { hasText: '记忆卡片' })
  if ((await btn.count()) === 0 || !(await btn.first().isVisible().catch(() => false))) {
    const menu = state.page.locator('button[aria-label="打开边栏"]')
    if ((await menu.count()) > 0) {
      await menu.first().click()
      await sleep(200)
    }
  }
  await btn.first().click()
  await sleep(400)
}

async function closePanel() {
  const close = state.page.locator('button[aria-label="关闭"]')
  if ((await close.count()) > 0 && (await close.first().isVisible().catch(() => false))) {
    await close.first().click()
    await sleep(200)
  }
}

async function openPanel() {
  await state.page.locator('button[aria-label="对话成卡"]').first().click()
  await sleep(200)
}

function candidateCards() {
  return state.page.locator('[class*="candidate-"]')
}

const staticServer = await startStaticServer(DEFAULT_DIST)
await new Promise((r) => fakeServer.listen(0, '127.0.0.1', r))
const fakePort = fakeServer.address().port
console.log(`静态服务 ${staticServer.port}，假 SSE 服务 ${fakePort}`)

const browser = await chromium.launch({
  executablePath: CHROMIUM_PATH,
  headless: true,
  args: ['--no-sandbox', '--disable-dev-shm-usage'],
})

try {
  // ===== 场景 ①：候选渲染 → 编辑 / 取消 → 确认入库，零写入纪律 + 组归属 =====
  resetController([{ type: 'valid4' }], { chunkDelayMs: 300 })
  const s1 = await setupPage(browser, { width: 390, height: 844 }, 'R4 场景①候选确认', 'sess-r4-1', { groupMode: 'A' })
  const before1 = await idbSnapshot()
  check('① 确认前 IDB 无卡片 / 无组（零写入）', before1.cardCount === 0 && before1.groupCount === 0, JSON.stringify(before1))

  await openPanel()
  // 抓 loading 态：点击后 150ms 内候选尚未渲染。
  await sleep(150)
  await state.page.screenshot({ path: path.join(shotsDir, 'shot1-loading-390.png') })
  report.screenshots.push('shot1-loading-390.png')

  const cards1 = candidateCards()
  await cards1.first().waitFor({ state: 'visible', timeout: 8000 })
  await sleep(200)
  const count1 = await cards1.count()
  check('① 候选渲染 4 项', count1 === 4, `count=${count1}`)

  // 确认前再次核对零写入。
  const mid1 = await idbSnapshot()
  check('① 候选渲染后仍未写 IDB', mid1.cardCount === 0 && mid1.groupCount === 0, JSON.stringify(mid1))

  // 编辑第 1 项正面；取消勾选第 4 项。
  const firstFront = cards1.nth(1).locator('[class*="frontInput-"]')
  await firstFront.fill('什么是气团（修订版）？')
  const fourthCheckbox = cards1.nth(3).locator('input[type="checkbox"]')
  await fourthCheckbox.uncheck()

  await state.page.screenshot({ path: path.join(shotsDir, 'shot1-candidates-edited-390.png') })
  report.screenshots.push('shot1-candidates-edited-390.png')

  await state.page.locator('button:has-text("确认所选")').click()
  // 等待结果回显「已新建」。
  await state.page.locator('text=已新建').first().waitFor({ state: 'visible', timeout: 8000 })
  await sleep(300)
  const after1 = await idbSnapshot()
  check('① 确认后入库 3 张', after1.cardCount === 3, JSON.stringify(after1))
  check('① 正面保留编辑稿（未走回合抽取覆盖）', after1.fronts.includes('什么是气团（修订版）？'), JSON.stringify(after1.fronts))
  check('① 模式 A 共享一个组、cardIds 3 个', after1.groupCount === 1 && after1.groupCardIds[0]?.length === 3, JSON.stringify(after1))
  const byId = Object.fromEntries(after1.cards.map((c) => [c.id, c.seq]))
  const orderedSeqs = after1.groupCardIds[0].map((id) => byId[id])
  check('① 组内 seq 依次递增 1/2/3', JSON.stringify(orderedSeqs) === JSON.stringify([1, 2, 3]), JSON.stringify(orderedSeqs))

  // 关闭面板后再开复习 / 管理页（弹窗遮罩不拦截侧栏）。
  await closePanel()
  await openCardsPanel()
  await state.page.screenshot({ path: path.join(shotsDir, 'shot1-review-new-cards-390.png') })
  report.screenshots.push('shot1-review-new-cards-390.png')
  const reviewVisible = await state.page.locator('[class*="face"], [class*="card"]').first().isVisible().catch(() => false)
  check('① 复习页可见新建卡片', reviewVisible, 'ok')

  const overflow1 = await measureOverflow(state.page, 2)
  check('① 窄视口无横向溢出', !overflow1.overflowing, JSON.stringify(overflow1.diffs))
  check('① 窄视口无 pageerror', s1.pageErrors.length === 0, JSON.stringify(s1.pageErrors))
  check('① 窄视口无 console error', s1.consoleErrors.length === 0, JSON.stringify(s1.consoleErrors))

  // ===== 场景 ②：幂等重入 → 全部 reused，卡片数不增 =====
  resetController([{ type: 'valid4' }, { type: 'valid4' }])
  const s2 = await setupPage(browser, { width: 390, height: 844 }, 'R4 场景②幂等复用', 'sess-r4-2')
  await openPanel()
  await candidateCards().first().waitFor({ state: 'visible', timeout: 8000 })
  await state.page.locator('button:has-text("确认所选")').click()
  await state.page.locator('text=已新建').first().waitFor({ state: 'visible', timeout: 8000 })
  await sleep(200)
  const firstRound = await idbSnapshot()
  check('② 首轮确认入库 4 张', firstRound.cardCount === 4, JSON.stringify(firstRound))

  // 关闭面板重新打开（重新分析），原样再次确认。
  await closePanel()
  await openPanel()
  await candidateCards().first().waitFor({ state: 'visible', timeout: 8000 })
  await state.page.locator('button:has-text("确认所选")').click()
  await state.page.locator('text=已存在，复用').first().waitFor({ state: 'visible', timeout: 8000 })
  await sleep(200)
  const secondRound = await idbSnapshot()
  check('② 重入复用：卡片数不增', secondRound.cardCount === 4, JSON.stringify(secondRound))
  check('② 结果回显 reused 徽章', (await state.page.locator('text=已存在，复用').count()) >= 4, 'ok')

  // ===== 场景 ③：单轮追问 → 子项渲染，关闭即弃，零写入 =====
  resetController([{ type: 'valid4' }, { type: 'followUp1' }])
  const s3 = await setupPage(browser, { width: 390, height: 844 }, 'R4 场景③追问', 'sess-r4-3')
  await openPanel()
  await candidateCards().first().waitFor({ state: 'visible', timeout: 8000 })
  const before3 = await idbSnapshot()
  await candidateCards().first().locator('button:has-text("追问展开")').click()
  await sleep(200)
  const followUpTextarea = state.page.locator('[class*="followUpInput-"]').first()
  await followUpTextarea.fill('拆成更细的填空题')
  await state.page.locator('[class*="followUpActions-"] button:has-text("展开")').first().click()
  await state.page.locator('[class*="children-"]').first().waitFor({ state: 'visible', timeout: 8000 })
  await sleep(200)
  check('③ 追问请求携带 point/instruction',
    ctrl.followUpPayload && ctrl.followUpPayload.instruction === '拆成更细的填空题' && Boolean(ctrl.followUpPayload.point),
    JSON.stringify(ctrl.followUpPayload))
  await state.page.screenshot({ path: path.join(shotsDir, 'shot3-followup-390.png') })
  report.screenshots.push('shot3-followup-390.png')
  // 关闭面板：不点确认，IDB 零写入。
  await closePanel()
  const after3 = await idbSnapshot()
  check('③ 追问子项未确认即零写入', after3.cardCount === before3.cardCount && after3.cardCount === 0, JSON.stringify(after3))

  // ===== 场景 ④：坏 JSON → 错误态 + 手动重试恢复 =====
  resetController([{ type: 'bad' }, { type: 'valid4' }])
  const s4 = await setupPage(browser, { width: 390, height: 844 }, 'R4 场景④坏稿重试', 'sess-r4-4')
  await openPanel()
  await state.page.locator('button:has-text("重试")').first().waitFor({ state: 'visible', timeout: 8000 })
  await sleep(200)
  const before4 = await idbSnapshot()
  check('④ 坏稿错误态零写入', before4.cardCount === 0, JSON.stringify(before4))
  await state.page.screenshot({ path: path.join(shotsDir, 'shot4-error-retry-390.png') })
  report.screenshots.push('shot4-error-retry-390.png')
  await state.page.locator('button:has-text("重试")').first().click()
  await candidateCards().first().waitFor({ state: 'visible', timeout: 8000 })
  check('④ 手动重试后合法数组恢复渲染', (await candidateCards().count()) === 4, `requests=${ctrl.requests}`)

  // ===== 场景 ⑤：挂起流 → 超时收口，零自动重发 =====
  resetController([{ type: 'hang' }])
  const s5 = await setupPage(browser, { width: 390, height: 844 }, 'R4 场景⑤超时', 'sess-r4-5', { timeoutMs: 200 })
  await openPanel()
  await state.page.locator('text=响应超时').first().waitFor({ state: 'visible', timeout: 8000 })
  await sleep(200)
  check('⑤ 超时类错误提示', /超时/.test(await state.page.locator('[class*="errorTitle-"], [class*="errorBox-"]').first().textContent() ?? ''), 'ok')
  check('⑤ 零自动重发：请求计数恰为 1', ctrl.requests === 1, `requests=${ctrl.requests}`)
  const after5 = await idbSnapshot()
  check('⑤ 超时后零写入', after5.cardCount === 0, JSON.stringify(after5))
  await state.page.screenshot({ path: path.join(shotsDir, 'shot5-timeout-390.png') })
  report.screenshots.push('shot5-timeout-390.png')

  // ===== 场景 ⑥：宽视口候选列表 + 无溢出 / 无错误 =====
  resetController([{ type: 'valid4' }])
  const s6 = await setupPage(browser, { width: 1280, height: 800 }, 'R4 场景⑥宽视口', 'sess-r4-6')
  await openPanel()
  await candidateCards().first().waitFor({ state: 'visible', timeout: 8000 })
  await sleep(200)
  await state.page.screenshot({ path: path.join(shotsDir, 'shot6-candidates-1280.png') })
  report.screenshots.push('shot6-candidates-1280.png')
  const overflow6 = await measureOverflow(state.page, 2)
  check('⑥ 宽视口无横向溢出', !overflow6.overflowing, JSON.stringify(overflow6.diffs))
  check('⑥ 宽视口无 pageerror', s6.pageErrors.length === 0, JSON.stringify(s6.pageErrors))
  check('⑥ 宽视口无 console error', s6.consoleErrors.length === 0, JSON.stringify(s6.consoleErrors))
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
