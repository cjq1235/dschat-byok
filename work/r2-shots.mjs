// R2 受控截图矩阵：假 SSE 驱动生成中 / 审查中 / 修订中 / 放行状态，以及设置面板收起/展开/风险提示。
// 运行：node work/r2-shots.mjs
import fs from 'node:fs'
import path from 'node:path'
import http from 'node:http'
import { createRequire } from 'node:module'
import { startStaticServer, measureOverflow, DEFAULT_DIST, PLAYWRIGHT_PATH, CHROMIUM_PATH } from './_lib.mjs'

const here = path.dirname(new URL(import.meta.url).pathname)
const shotsDir = path.join(here, 'r2-evidence', 'shots')
fs.mkdirSync(shotsDir, { recursive: true })
const require = createRequire(path.join(PLAYWRIGHT_PATH, 'package.json'))
const { chromium } = require('playwright')
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

const readSnap = (page) =>
  page.evaluate(() => {
    const j = window.__svgJobs
    const s = j ? j.getSnapshot('r-a') : null
    return s ? { status: s.status, genAttempt: s.genAttempt, reviewAttempt: s.reviewAttemptForCurrentDraft } : null
  })

const waitSnap = async (page, pred, timeoutMs = 5000) => {
  const deadline = Date.now() + timeoutMs
  let last = null
  while (Date.now() < deadline) {
    last = await readSnap(page)
    if (last && pred(last)) return last
    await sleep(150)
  }
  return last
}

const GOOD_MATH = `<svg viewBox="0 0 600 400" xmlns="http://www.w3.org/2000/svg">
  <polygon points="80,300 260,300 80,120" fill="#3b82f6" fill-opacity="0.18" stroke="#3b82f6" stroke-width="4"/>
  <polygon points="330,300 520,300 330,120" fill="#10b981" fill-opacity="0.18" stroke="#10b981" stroke-width="4"/>
  <text x="110" y="250" font-size="24" fill="#1f2937">△ABC</text>
  <text x="360" y="250" font-size="24" fill="#1f2937">△DEF</text>
  <text x="180" y="90" font-size="24" fill="#1f2937">相似三角形</text>
</svg>`

// 假 SSE：plan 控制每个阶段返回。
const ctrl = { genPlan: [], reviewPlan: [] }
const CORS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Methods': 'GET, POST, OPTIONS', 'Access-Control-Allow-Headers': 'Authorization, Content-Type, Accept' }
const fakeServer = http.createServer((req, res) => {
  if (req.method === 'OPTIONS') { res.writeHead(204, CORS); res.end(); return }
  let body = ''
  req.on('data', (c) => { body += c })
  req.on('end', () => {
    let parsed = {}
 try { parsed = JSON.parse(body) } catch { res.writeHead(400, CORS).end('bad'); return }
    const system = `${parsed.system ?? ''}\n${Array.isArray(parsed.messages) ? parsed.messages.map((m) => m.content ?? '').join('\n') : ''}`
    const isReviewer = system.includes('审查者')
    const plan = (isReviewer ? ctrl.reviewPlan : ctrl.genPlan).shift() ?? { type: 'pass' }
    const write = (text) => {
      res.writeHead(200, { 'Content-Type': 'text/event-stream', ...CORS })
      const step = Math.max(20, Math.floor(text.length / 3))
      for (let i = 0; i < text.length; i += step) {
        res.write(`data: ${JSON.stringify({ choices: [{ index: 0, delta: { content: text.slice(i, i + step) } }] })}\n\n`)
      }
      res.write(`data: ${JSON.stringify({ choices: [{ index: 0, delta: {}, finish_reason: 'stop' }] })}\n\n`)
      res.write('data: [DONE]\n\n')
      res.end()
    }
    if (plan.type === 'hang') { res.writeHead(200, { 'Content-Type': 'text/event-stream', ...CORS }); return }
    if (isReviewer) {
      write(JSON.stringify({ pass: plan.type === 'pass', score: 0.9, issues: plan.type === 'fail' ? ['构图需要调整。'] : [], fixHints: '' }))
      return
    }
    if (plan.type === 'svg') { write(plan.svg); return }
    write('<svg viewBox="0 0 600 400"><script>x</script></svg>')
  })
})

const LOCAL = {
  locale: 'chat-demo:locale', provider: 'chat-demo:provider', openaiKey: 'chat-demo:api-key-openai',
  openaiBase: 'chat-demo:openai-base-url', openaiModel: 'chat-demo:openai-model',
}

async function seed(page, title, priorSvg = null) {
  await page.evaluate(({ title, priorSvg }) => new Promise((res, rej) => {
    const r = indexedDB.open('chat-demo', 12)
    r.onsuccess = () => {
      const ill = priorSvg ? { status: 'done', svg: priorSvg, generatedAt: Date.now(), reviewMeta: { attempts: 1, score: 0.9 } } : undefined
      const db = r.result
      const session = { id: 'sess-shot', title, createdAt: Date.now(), updatedAt: Date.now(), rootMessageId: 'q-a',
        messages: [
          { id: 'q-a', role: 'user', content: '讲一讲数学相似三角形。', files: [], createdAt: Date.now(), parentId: null, selectedChildId: 'r-a' },
          { id: 'r-a', role: 'assistant', createdAt: Date.now(), model: null, thinking: false, search: false, prefix: true, status: 'done', blocks: [{ type: 'text', text: '相似三角形对应角相等、对应边成比例。' }], stopReason: null, parentId: 'q-a', svgIllustration: ill },
        ] }
      const tx = db.transaction('sessions', 'readwrite'); tx.objectStore('sessions').put(session)
      const t2 = db.transaction('sessionSummaries', 'readwrite'); t2.objectStore('sessionSummaries').put({ id: 'sess-shot', title, createdAt: Date.now(), updatedAt: Date.now(), fileIds: [] })
      tx.oncomplete = () => res(); t2.oncomplete = () => res()
    }
    r.onerror = () => rej(r.error)
  }), { title, priorSvg })
}

async function setup(browser, viewport, title, priorSvg = null) {
  const context = await browser.newContext({ viewport })
  const page = await context.newPage()
  await page.addInitScript(({ LOCAL, port }) => {
    localStorage.setItem(LOCAL.locale, 'zh-CN')
    localStorage.setItem(LOCAL.provider, 'openai')
    localStorage.setItem(LOCAL.openaiKey, 'probe-key')
    localStorage.setItem(LOCAL.openaiBase, `http://127.0.0.1:${port}`)
    localStorage.setItem(LOCAL.openaiModel, 'deepseek-flash')
    localStorage.setItem('chat-demo:thinking', 'false')
    localStorage.setItem('chat-demo:search', 'false')
  }, { LOCAL, port: fakePort })
  await page.goto(`http://127.0.0.1:${staticServer.port}/index.html?svgE2e=1`, { waitUntil: 'load' })
  await sleep(300)
  await seed(page, title, priorSvg)
  await page.reload({ waitUntil: 'load' })
  await sleep(300)
  const menu = page.locator('button[aria-label="打开边栏"]')
  if ((await menu.count()) > 0 && (await menu.first().isVisible().catch(() => false))) { await menu.first().click(); await sleep(200) }
  await page.locator('[class*="item-"]', { hasText: title }).first().click()
  await sleep(300)
  return { context, page }
}

async function openSettings(page) {
  const menu = page.locator('button[aria-label="打开边栏"]')
  if ((await menu.count()) > 0 && (await menu.first().isVisible().catch(() => false))) { await menu.first().click(); await sleep(200) }
  await page.locator('button', { hasText: '设置' }).click()
  await sleep(200)
  const title = page.locator('[class*="groupTitle"]').filter({ hasText: 'SVG' }).first()
  if ((await title.count()) > 0) {
    await title.evaluate((el) => {
      const body = el.closest('[role="tabpanel"]') || el.parentElement
      el.scrollIntoView({ block: 'center' })
      if (body) body.scrollTop = Math.max(0, el.getBoundingClientRect().top + body.scrollTop - body.getBoundingClientRect().top - 80)
    }).catch(() => {})
  }
  await sleep(300)
}

// 滚动设置面板到最底部（仅滚动，非点击交互），使高级 8 项全部入画。
async function scrollPanelBottom(page) {
  await page.evaluate(() => {
    const body = document.querySelector('[role="tabpanel"]') || document.querySelector('[class*="content"]')
    if (body) body.scrollTop = body.scrollHeight
  })
  await sleep(200)
}

async function scrollPanelTop(page) {
  await page.evaluate(() => {
    const body = document.querySelector('[role="tabpanel"]') || document.querySelector('[class*="content"]')
    if (body) body.scrollTop = 0
  })
  await sleep(200)
}

// 只读断言：高级 8 项标签与默认值均在 DOM 中。
async function assertAdvancedVisible(page) {
  const rows = await page.evaluate(() => {
    const panel = document.querySelector('[role="tabpanel"]') || document.body
    const labels = ['生成超时递增步长', '单次生成超时封顶', '审查首轮超时', '审查超时递增步长', '审查超时封顶', '超时重置总次数上限', '流静默看门狗', '全局任务最长时长']
    const missing = labels.filter((t) => !panel.textContent.includes(t))
    const inputs = [...panel.querySelectorAll('details input[type="number"]')].map((el) => el.value)
    return { missing, inputs }
  })
  return rows
}

const staticServer = await startStaticServer(DEFAULT_DIST)
await new Promise((r) => fakeServer.listen(0, '127.0.0.1', r))
const fakePort = fakeServer.address().port
const browser = await chromium.launch({ executablePath: CHROMIUM_PATH, headless: true, args: ['--no-sandbox', '--disable-dev-shm-usage'] })

try {
  // —— 390 设置面板：默认收起态 ——
  let ctx = await browser.newContext({ viewport: { width: 390, height: 844 } })
  let page = await ctx.newPage()
  await page.addInitScript(({ LOCAL }) => { localStorage.setItem(LOCAL.locale, 'zh-CN'); localStorage.setItem(LOCAL.provider, 'openai'); localStorage.setItem(LOCAL.openaiKey, 'x'); localStorage.setItem(LOCAL.openaiBase, 'http://127.0.0.1:1'); localStorage.setItem(LOCAL.openaiModel, 'deepseek-flash') }, { LOCAL })
  await page.goto(`http://127.0.0.1:${staticServer.port}/index.html?svgE2e=1`, { waitUntil: 'load' })
  await sleep(300)
  await openSettings(page)
  await page.screenshot({ path: path.join(shotsDir, 'settings-default-390.png') })
  // 展开高级 → 滚到底部 → 8 项同框入画
  await page.locator('summary', { hasText: '高级' }).click()
  await sleep(200)
  await scrollPanelBottom(page)
  const adv390 = await assertAdvancedVisible(page)
  console.log('advanced-390', JSON.stringify(adv390))
  await page.screenshot({ path: path.join(shotsDir, 'settings-advanced-390.png') })
  // 关闭审查循环 → 风险提示（滚回顶部确保首条开关与风险文案入画）
  await scrollPanelTop(page)
  const reviewToggle = page.locator('label', { hasText: '审核者把关循环' })
  await reviewToggle.locator('input[type="checkbox"]').click()
  await sleep(200)
  await page.screenshot({ path: path.join(shotsDir, 'settings-risk-390.png') })
  await ctx.close()

  // —— 1280 设置面板：默认 + 高级 + 风险 ——
  ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } })
  page = await ctx.newPage()
  await page.addInitScript(({ LOCAL }) => { localStorage.setItem(LOCAL.locale, 'zh-CN'); localStorage.setItem(LOCAL.provider, 'openai'); localStorage.setItem(LOCAL.openaiKey, 'x'); localStorage.setItem(LOCAL.openaiBase, 'http://127.0.0.1:1'); localStorage.setItem(LOCAL.openaiModel, 'deepseek-flash') }, { LOCAL })
  await page.goto(`http://127.0.0.1:${staticServer.port}/index.html?svgE2e=1`, { waitUntil: 'load' })
  await sleep(300)
  await openSettings(page)
  await page.screenshot({ path: path.join(shotsDir, 'settings-default-1280.png') })
  await page.locator('summary', { hasText: '高级' }).click()
  await sleep(200)
  await scrollPanelBottom(page)
  const adv1280 = await assertAdvancedVisible(page)
  console.log('advanced-1280', JSON.stringify(adv1280))
  await page.screenshot({ path: path.join(shotsDir, 'settings-advanced-1280.png') })
  await scrollPanelTop(page)
  const reviewToggleW = page.locator('label', { hasText: '审核者把关循环' })
  await reviewToggleW.locator('input[type="checkbox"]').click()
  await sleep(200)
  await page.screenshot({ path: path.join(shotsDir, 'settings-risk-1280.png') })
  await ctx.close()

  // —— 生成中（generator hang）——
  ctrl.genPlan = [{ type: 'hang' }]
  ctrl.reviewPlan = []
  let s = await setup(browser, { width: 390, height: 844 }, '受控 生成中')
  await s.page.locator('button[aria-label="生成教学图解（SVG）"]').first().click()
  await waitSnap(s.page, (x) => x.status === 'generating')
  await sleep(300)
  await s.page.screenshot({ path: path.join(shotsDir, 'state-generating-390.png') })
  await s.context.close()

  // —— 审查中（generator 好稿，reviewer hang；轮询到 reviewing 再截图）——
  ctrl.genPlan = [{ type: 'svg', svg: GOOD_MATH }]
  ctrl.reviewPlan = [{ type: 'hang' }]
  s = await setup(browser, { width: 390, height: 844 }, '受控 审查中')
  await s.page.locator('button[aria-label="生成教学图解（SVG）"]').first().click()
  await waitSnap(s.page, (x) => x.status === 'reviewing')
  await sleep(300)
  await s.page.screenshot({ path: path.join(shotsDir, 'state-reviewing-390.png') })
  await s.context.close()

  // —— 修订中（首轮审查未通过，进入第 2 次生成并挂起，保持修订中态）——
  const BAD_SCRIPT = '<svg viewBox="0 0 600 400"><script>x</script><text x="20" y="60" font-size="24">x</text></svg>'
  ctrl.genPlan = [{ type: 'svg', svg: BAD_SCRIPT }, { type: 'hang' }]
  ctrl.reviewPlan = [{ type: 'fail' }]
  s = await setup(browser, { width: 390, height: 844 }, '受控 修订中')
  await s.page.locator('button[aria-label="生成教学图解（SVG）"]').first().click()
  await waitSnap(s.page, (x) => x.status === 'generating' && x.genAttempt > 1)
  await sleep(300)
  await s.page.screenshot({ path: path.join(shotsDir, 'state-revising-390.png') })
  await s.context.close()

  // —— 放行 数学 ——
  ctrl.genPlan = [{ type: 'svg', svg: GOOD_MATH }]
  ctrl.reviewPlan = [{ type: 'pass', score: 0.9 }]
  s = await setup(browser, { width: 390, height: 844 }, '受控 放行数学')
  await s.page.locator('button[aria-label="生成教学图解（SVG）"]').first().click()
  await waitSnap(s.page, (x) => x.status === 'done')
  await sleep(300)
  await s.page.screenshot({ path: path.join(shotsDir, 'done-math-390.png') })
  await s.context.close()

  console.log('受控截图完成')
} catch (error) {
  console.error('截图异常', String(error && error.stack ? error.stack : error))
  process.exitCode = 1
} finally {
  await browser.close()
  fakeServer.close()
  staticServer.server.close()
}
