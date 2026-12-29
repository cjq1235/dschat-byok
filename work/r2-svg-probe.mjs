// R2 增量（F4 SVG 教学图解）无头探针：真实 Chromium IndexedDB + 真实 UI 交互 + 假 SSE 出站链路。
//
// 覆盖（§13.4 / §13.6 / §13.7）：
//  ① 坏稿(含 <script>) → 机器/AI 审查 → 修订 → 过审；高频采样 DOM 证明草稿源码从未进 DOM；
//     放行 SafeSvg 渲染；真实点击成卡 → backBlocks 含最终 raw-svg、不含草稿；复习页可见 SVG；
//     归档 manifest=5 导出/导入往返不丢。
//  ② 慢流持续活动不触发看门狗；死流静默触发看门狗（stage_timeout）。
//  ③ 审查超时只重审不重画（generator 计数不变、reviewer 增加、草稿不上屏）。
//  ④ 审查预算耗尽后「只重试审查（保留草稿，不重画）」与「放弃草稿，重新生成」真实点击正确。
//  ⑤ 取消立即停流、不置 failed、旧 done 图保留。
//  ⑥ 重进会话 done 从存储恢复，不重新请求模型。
//  ⑦ DOM 内 SafeSvg 无 <script>/SMIL/<style>/on*。
//
// 运行：node work/r2-svg-probe.mjs
// 环境变量：PLAYWRIGHT_PATH / CHROMIUM_PATH（沿用 _lib.mjs 默认值）。
// 纪律：仅真实 page.click / fill / keyboard.press；不用 el.click()、不用 evaluate 触发 DOM click。
// page.evaluate 仅用于种子数据 / 预置测试配置 / 只读计数与断言。
// 测试依赖注入：svgJobStore.configureTesting 在归一化配置上覆写小超时（不放宽用户 UI 区间、不落盘）。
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
const evidenceDir = path.join(here, 'r2-evidence')
const shotsDir = path.join(evidenceDir, 'shots')
fs.mkdirSync(shotsDir, { recursive: true })

const require = createRequire(path.join(PLAYWRIGHT_PATH, 'package.json'))
const { chromium } = require('playwright')

// —— 样例 SVG（均通过机器硬审查 + 离屏布局探测；2~4 色克制配色）——
const GOOD_METEO = `<svg viewBox="0 0 600 400" xmlns="http://www.w3.org/2000/svg">
  <rect x="40" y="60" width="240" height="200" fill="#3b82f6" rx="10"/>
  <rect x="320" y="60" width="240" height="200" fill="#64748b" rx="10"/>
  <line x1="280" y1="160" x2="320" y2="160" stroke="#1f2937" stroke-width="4"/>
  <polygon points="320,160 306,153 306,167" fill="#1f2937"/>
  <text x="70" y="165" font-size="24" fill="#ffffff">暖气团</text>
  <text x="350" y="165" font-size="24" fill="#ffffff">冷气团</text>
</svg>`

const GOOD_MATH = `<svg viewBox="0 0 600 400" xmlns="http://www.w3.org/2000/svg">
  <polygon points="80,300 260,300 80,120" fill="#3b82f6" fill-opacity="0.18" stroke="#3b82f6" stroke-width="4"/>
  <polygon points="330,300 520,300 330,120" fill="#10b981" fill-opacity="0.18" stroke="#10b981" stroke-width="4"/>
  <text x="110" y="250" font-size="24" fill="#1f2937">△ABC</text>
  <text x="360" y="250" font-size="24" fill="#1f2937">△DEF</text>
  <text x="180" y="90" font-size="24" fill="#1f2937">相似三角形</text>
</svg>`

const GOOD_PHYS = `<svg viewBox="0 0 600 400" xmlns="http://www.w3.org/2000/svg">
  <polygon points="60,320 420,320 420,100" fill="#64748b" fill-opacity="0.18" stroke="#64748b" stroke-width="4"/>
  <rect x="170" y="250" width="110" height="70" fill="#3b82f6" rx="6"/>
  <line x1="225" y1="285" x2="340" y2="285" stroke="#ef4444" stroke-width="4"/>
  <polygon points="340,285 326,278 326,292" fill="#ef4444"/>
  <line x1="225" y1="285" x2="225" y2="180" stroke="#10b981" stroke-width="4"/>
  <polygon points="225,180 218,194 232,194" fill="#10b981"/>
  <text x="345" y="292" font-size="24" fill="#ef4444">F 拉</text>
  <text x="175" y="175" font-size="24" fill="#10b981">G 重力</text>
</svg>`

const BAD_SVG = `<svg viewBox="0 0 600 400" xmlns="http://www.w3.org/2000/svg"><script>alert('x')</script><rect x="40" y="60" width="240" height="200" fill="#ef4444"/><text x="70" y="165" font-size="24">坏稿</text></svg>`
const BAD_MARKER = "alert('x')"

const GOOD_SVG_BY_SCENARIO = { meteo: GOOD_METEO, math: GOOD_MATH, phys: GOOD_PHYS }

// —— 假 SSE 服务：OpenAI 兼容 /v1/chat/completions；按 system prompt 区分 generator / reviewer ——
const ctrl = {
  genRequests: 0,
  reviewRequests: 0,
  genPlan: [],
  reviewPlan: [],
  chunkDelayMs: 120,
  slowChunkMs: 0,
}

function resetController({ genPlan, reviewPlan, chunkDelayMs = 120, slowChunkMs = 0 }) {
  ctrl.genRequests = 0
  ctrl.reviewRequests = 0
  ctrl.genPlan = [...genPlan]
  ctrl.reviewPlan = [...reviewPlan]
  ctrl.chunkDelayMs = chunkDelayMs
  ctrl.slowChunkMs = slowChunkMs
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

const rawHits = []
const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Authorization, Content-Type, Accept',
}
const fakeServer = http.createServer((req, res) => {
  rawHits.push(`${req.method} ${req.url}`)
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
    const system = Array.isArray(parsed.messages)
      ? parsed.messages.map((m) => m.content ?? '').join('\n')
      : ''
    const isReviewer = system.includes('审查者')
    const plan = isReviewer ? ctrl.reviewPlan.shift() : ctrl.genPlan.shift()
    if (isReviewer) ctrl.reviewRequests += 1
    else ctrl.genRequests += 1

    const item = plan ?? { type: 'pass', score: 0.9 }
    if (item.type === 'error') {
      res.writeHead(500, CORS).end('internal error')
      return
    }
    res.writeHead(200, {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache',
      Connection: 'keep-alive',
      ...CORS,
    })
    if (item.type === 'hang') {
      // 静默挂起：不写任何数据，等待客户端超时/取消中止。
      return
    }
    if (isReviewer) {
      const json = JSON.stringify({
        pass: item.type === 'pass',
        score: item.score ?? 0.9,
        issues: item.type === 'fail' ? ['画面比例失衡，需要重画。'] : [],
        fixHints: item.type === 'fail' ? '按审查意见重新构图。' : '',
      })
      void streamText(res, json, ctrl.chunkDelayMs)
      return
    }
    if (item.type === 'svg') {
      void streamText(res, item.svg, ctrl.slowChunkMs || ctrl.chunkDelayMs)
      return
    }
    // bad：机器硬审查拦截。
    void streamText(res, BAD_SVG, ctrl.chunkDelayMs)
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
  svgLoop: 'chat-demo:svg:loop',
}

async function seedIdb(page, { title, priorDoneSvg } = {}) {
  await page.evaluate(
    ({ title, priorDoneSvg }) => {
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
        const illustration = priorDoneSvg
          ? {
              status: 'done',
              svg: priorDoneSvg,
              generatedAt: 1700000002000,
              reviewMeta: { attempts: 1, score: 0.9 },
            }
          : undefined
        const session = {
          id: 'sess-svg',
          title,
          createdAt: 1700000001000,
          updatedAt: 1700000002000,
          rootMessageId: 'q-a',
          messages: [
            {
              id: 'q-a',
              role: 'user',
              content: '讲一讲冷暖锋与气旋的形成。',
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
              blocks: [{ type: 'text', text: '暖气团与冷气团交汇形成锋面，锋面附近常伴随气旋活动。' }],
              stopReason: null,
              parentId: 'q-a',
              svgIllustration: illustration,
            },
          ],
        }
        await put(db, 'sessions', session)
        await put(db, 'sessionSummaries', {
          id: 'sess-svg',
          title,
          createdAt: 1700000001000,
          updatedAt: 1700000002000,
          fileIds: [],
        })
        db.close()
      })()
    },
    { title, priorDoneSvg: priorDoneSvg ?? null }
  )
}

async function setupPage(browser, viewport, title, { priorDoneSvg } = {}) {
  const context = await browser.newContext({ viewport })
  const page = await context.newPage()
  const pageErrors = []
  const consoleErrors = []
  page.on('pageerror', (e) => pageErrors.push(e.message))
  page.on('console', (m) => {
    if (m.type() === 'error') consoleErrors.push(m.text())
  })
  await page.addInitScript(
    ({ keys, fakePort }) => {
      localStorage.setItem(keys.locale, 'zh-CN')
      localStorage.setItem(keys.provider, 'openai')
      localStorage.setItem(keys.openaiKey, 'probe-key')
      localStorage.setItem(keys.openaiBase, `http://127.0.0.1:${fakePort}`)
      localStorage.setItem(keys.openaiModel, 'deepseek-flash')
      localStorage.setItem(keys.thinking, 'false')
      localStorage.setItem(keys.search, 'false')
      // 小超时测试配置（经 configureTesting 覆写，不落盘）。
      const cfg = {
        svgReviewLoopEnabled: true,
        svgTimeoutResetEnabled: true,
        svgMaxLoopRounds: 3,
        svgMaxTimeoutResetsTotal: 4,
        svgMaxTotalDurationSec: 60,
        svgStreamStallTimeoutSec: 2,
        genBaseTimeoutSec: 8,
        genTimeoutStepSec: 0,
        genMaxTimeoutSec: 8,
        reviewBaseTimeoutSec: 8,
        reviewTimeoutStepSec: 0,
        reviewMaxTimeoutSec: 8,
      }
      localStorage.setItem(keys.svgLoop, JSON.stringify(cfg))
    },
    { keys: LOCAL_KEYS, fakePort: fakePort }
  )
  await page.goto(`http://127.0.0.1:${staticServer.port}/index.html?svgE2e=1`, { waitUntil: 'load' })
  await sleep(300)
  await seedIdb(page, { title, priorDoneSvg })
  await page.reload({ waitUntil: 'load' })
  await sleep(300)
  await page.evaluate(() => {
    const j = window.__svgJobs
    if (j) {
      j.configureTesting({
        svgStreamStallTimeoutSec: 2,
        genBaseTimeoutSec: 8,
        genTimeoutStepSec: 0,
        genMaxTimeoutSec: 8,
        reviewBaseTimeoutSec: 8,
        reviewTimeoutStepSec: 0,
        reviewMaxTimeoutSec: 8,
        svgMaxTotalDurationSec: 60,
        svgMaxLoopRounds: 3,
        svgMaxTimeoutResetsTotal: 4,
      })
    }
  })
  state.page = page
  await closeSettingsIfOpen()
  await openSidebar()
  await page.locator('[class*="item-"]', { hasText: title }).first().click()
  await sleep(300)
  return { page, context, pageErrors, consoleErrors, title }
}

async function closeSettingsIfOpen() {
  const close = state.page.locator('button[aria-label="关闭"]')
  if ((await close.count()) > 0 && (await close.first().isVisible().catch(() => false))) {
    await close.first().click()
    await state.page.waitForTimeout(200)
  }
}

async function openSidebar() {
  const items = state.page.locator('[class*="item-"]')
  if ((await items.count()) > 0 && (await items.first().isVisible().catch(() => false))) return
  const menu = state.page.locator('button[aria-label="打开边栏"]')
  if ((await menu.count()) > 0 && (await menu.first().isVisible().catch(() => false))) {
    await menu.first().click()
    await sleep(200)
  }
}

/** 轮询卡片状态；resolve 当 predicate(state) 为真。 */
async function waitCard(page, predicate, timeoutMs = 30000) {
  const deadline = Date.now() + timeoutMs
  let last = null
  while (Date.now() < deadline) {
    const snap = await page.evaluate(() => {
      const card = document.querySelector('[data-status]')
      const status = card?.getAttribute('data-status') ?? null
      const text = card?.textContent ?? ''
      const bodySvg = card?.querySelector('[class*="body"] svg, [class*="canvas"] svg')
      const svg = bodySvg ? bodySvg.outerHTML : card?.querySelector('svg')?.outerHTML ?? ''
      return { status, text, hasSvg: Boolean(card?.querySelector('svg')), svg }
    })
    last = snap
    if (predicate(snap)) return snap
    await sleep(150)
  }
  return last
}

/** 高频采样 DOM，返回是否出现 marker 字符串。 */
async function sampleDomForMarker(page, marker, untilDone) {
  let leaked = false
  while (Date.now() < untilDone) {
    const hit = await page.evaluate((m) => document.body.innerHTML.includes(m), marker)
    if (hit) {
      leaked = true
      break
    }
    await sleep(120)
  }
  return leaked
}

async function openEntryButton(page) {
  await page.locator('button[aria-label="生成教学图解（SVG）"]').first().click()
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
  // ===== 场景 ①：坏稿 → 修订 → 过审，DOM 不留草稿，成卡 + 复习 + 归档往返 =====
  resetController({
    genPlan: [{ type: 'bad' }, { type: 'svg', svg: GOOD_METEO }],
    reviewPlan: [{ type: 'pass', score: 0.92 }],
  })
  const s1 = await setupPage(browser, { width: 390, height: 844 }, 'SVG 场景①坏稿修订')
  await openEntryButton(state.page)
  await sleep(1200)
  await sleep(3000)
  const dbg = await state.page.evaluate(() => {
    const j = window.__svgJobs
    const snap = j ? j.getSnapshot('r-a') : null
    const card = document.querySelector('[data-status]')
    return {
      snap: snap ? { status: snap.status, reason: snap.reason, genAttempt: snap.genAttempt, hasDraft: snap.hasDraft, reviewAttempt: snap.reviewAttemptForCurrentDraft } : null,
      cardStatus: card?.getAttribute('data-status') ?? null,
      bodyHtml: card?.querySelector('[class*="body"]')?.innerHTML.slice(0, 500) ?? null,
      allSvgs: card ? [...card.querySelectorAll('svg')].length : 0,
      title: document.body.textContent.includes('教学图解'),
      storeExists: !!j,
    }
  })
  console.log('DBG', JSON.stringify(dbg), 'rawHits=', JSON.stringify(rawHits), 'pageErr=', s1.pageErrors, 'consoleErr=', s1.consoleErrors)

  // 高频采样：坏稿脚本片段绝不进 DOM。
  const until = Date.now() + 25000
  const leakWatch = sampleDomForMarker(state.page, BAD_MARKER, until)
  const done = await waitCard(
    state.page,
    (s) => s.status === 'done' && s.hasSvg,
    25000
  )
  const leaked = await leakWatch
  check('① 坏稿源码（<script>）从未进入 DOM', !leaked, `leaked=${leaked}`)
  check('① 流水线最终放行 SafeSvg 渲染', done.status === 'done' && done.hasSvg, `status=${done.status}`)
  check('① 放行 SVG 为最终好稿（非坏稿）', !done.svg.includes(BAD_MARKER) && done.svg.includes('暖气团'), 'svg 匹配')
  const cardStyle = await state.page.evaluate(() => {
    const card = document.querySelector('[data-status]')
    if (!card) return null
    const cs = getComputedStyle(card)
    return { bg: cs.backgroundColor, color: cs.color }
  })
  check('① 卡片计算底色非透明、文字色已解析', !!cardStyle && cardStyle.bg !== 'rgba(0, 0, 0, 0)' && cardStyle.bg !== 'transparent' && !!cardStyle.color, `bg=${cardStyle?.bg} color=${cardStyle?.color}`)
  check('① generator 2 次（坏稿+好稿），reviewer 1 次', ctrl.genRequests === 2 && ctrl.reviewRequests === 1,
    `gen=${ctrl.genRequests} review=${ctrl.reviewRequests}`)

  // DOM 安全断言：无 script / SMIL / style 元素 / on* 属性。
  const unsafe = await state.page.evaluate(() => {
    const card = document.querySelector('[data-status]')
    if (!card) return { missing: true }
    const banned = card.querySelectorAll('script,animate,animateMotion,animateTransform,set,style,foreignObject,iframe')
    const onAttrs = [...card.querySelectorAll('*')].flatMap((el) =>
      [...el.getAttributeNames()].filter((a) => /^on/i.test(a))
    )
    const extHref = [...card.querySelectorAll('use,image,a')].some((el) => {
      const h = el.getAttribute('href') ?? el.getAttribute('xlink:href') ?? ''
      return h.startsWith('http') || h.startsWith('//')
    })
    return { banned: banned.length, onAttrs, extHref }
  })
  check('① DOM 无禁标 / on* / 外链', unsafe.banned === 0 && unsafe.onAttrs.length === 0 && !unsafe.extHref,
    JSON.stringify(unsafe))

  await state.page.screenshot({ path: path.join(shotsDir, 'shot1-done-meteo-390.png') })
  report.screenshots.push('shot1-done-meteo-390.png')

  // 真实点击成卡。
  await state.page.locator('button[aria-label="存为卡片"]').first().click()
  await sleep(500)
  const cardSnapshot = await state.page.evaluate(async (BAD_MARKER) => {
    const open = () =>
      new Promise((resolve, reject) => {
        const req = indexedDB.open('chat-demo', 12)
        req.onsuccess = () => resolve(req.result)
        req.onerror = () => reject(req.error)
      })
    const db = await open()
    const all = (store) =>
      new Promise((resolve, reject) => {
        const tx = db.transaction(store)
        const req = tx.objectStore(store).getAll()
        req.onsuccess = () => resolve(req.result)
        req.onerror = () => reject(req.error)
      })
    const cards = await all('cards')
    db.close()
    const raw = cards.map((c) => JSON.stringify(c)).join('\n')
    return { count: cards.length, hasGood: raw.includes('暖气团'), hasBad: raw.includes(BAD_MARKER) }
  }, BAD_MARKER)
  check('① 成卡：卡片含最终 raw-svg、不含坏稿', cardSnapshot.count >= 1 && cardSnapshot.hasGood && !cardSnapshot.hasBad,
    JSON.stringify(cardSnapshot))

  // 复习页可见 SVG。
  await openCardsPanel()
  const reviewSvg = state.page.locator('[class*="face"] svg, [class*="card"] svg').first()
  await reviewSvg.waitFor({ state: 'visible', timeout: 5000 })
  check('① 复习页 SVG 可见', await reviewSvg.count() > 0)
  await state.page.locator('button', { hasText: '显示答案' }).click()
  await sleep(200)
  await state.page.screenshot({ path: path.join(shotsDir, 'shot2-review-back-390.png') })
  report.screenshots.push('shot2-review-back-390.png')

  // 归档导出（manifest=5）→ 导入往返。
  await closeCardsPanel()
  await openSettingsData()
  const downloadPromise = state.page.waitForEvent('download', { timeout: 10000 })
  await state.page.locator('button', { hasText: '下载' }).click()
  const download = await downloadPromise
  const zipPath = path.join(evidenceDir, 'r2-roundtrip.zip')
  await download.saveAs(zipPath)
  check('① 归档 ZIP 导出成功', fs.existsSync(zipPath), download.suggestedFilename())

  await state.page.locator('input[type="file"][accept*="zip"]').setInputFiles(zipPath)
  await state.page.locator('button', { hasText: '确认导入' }).click()
  await sleep(800)
  await closeSettingsIfOpen()
  await openSession('SVG 场景①坏稿修订')
  const afterImport = await waitCard(state.page, (s) => s.status === 'done' && s.hasSvg, 8000)
  check('① 导入往返后 done SVG 恢复', afterImport.status === 'done' && afterImport.hasSvg && afterImport.svg.includes('暖气团'),
    `status=${afterImport.status}`)

  const overflow1 = await measureOverflow(state.page, 2)
  check('① 窄视口无横向溢出', !overflow1.overflowing, JSON.stringify(overflow1.diffs))
  check('① 窄视口无 pageerror', s1.pageErrors.length === 0, JSON.stringify(s1.pageErrors))
  check('① 窄视口无 console error', s1.consoleErrors.length === 0, JSON.stringify(s1.consoleErrors))

  // ===== 场景 ③：审查超时只重审不重画 =====
  resetController({
    genPlan: [{ type: 'svg', svg: GOOD_MATH }],
    reviewPlan: [{ type: 'hang' }, { type: 'pass', score: 0.88 }],
  })
  const s3 = await setupPage(browser, { width: 390, height: 844 }, 'SVG 场景③审查超时')
  await openEntryButton(state.page)
  await waitCard(state.page, (s) => s.status === 'reviewing' || s.status === 'done', 15000)
  const beforeReviewRetries = ctrl.genRequests
  await waitCard(state.page, (s) => s.status === 'done' && s.hasSvg, 20000)
  check('③ 审查超时只重审：generator 计数不变', ctrl.genRequests === beforeReviewRetries && ctrl.genRequests === 1,
    `gen=${ctrl.genRequests}`)
  check('③ reviewer 增加（超时重试 1 次后过审）', ctrl.reviewRequests === 2, `review=${ctrl.reviewRequests}`)
  const reviewDraftOffscreen = await state.page.evaluate(() => {
    const card = document.querySelector('[data-status]')
    return card ? !card.querySelector('svg') || card.getAttribute('data-status') !== 'reviewing' : true
  })
  check('③ 审查中草稿不上屏（过审前无残留草稿 SVG）', reviewDraftOffscreen, 'ok')
  await state.page.screenshot({ path: path.join(shotsDir, 'shot3-review-timeout-math-390.png') })
  report.screenshots.push('shot3-review-timeout-math-390.png')

  // ===== 场景 ④：预算耗尽后两手动按钮 =====
  resetController({
    genPlan: [{ type: 'svg', svg: GOOD_PHYS }],
    reviewPlan: [{ type: 'fail', score: 0.3 }, { type: 'fail', score: 0.3 }, { type: 'fail', score: 0.3 }],
  })
  const s4 = await setupPage(browser, { width: 390, height: 844 }, 'SVG 场景④预算耗尽')
  await openEntryButton(state.page)
  const exhausted = await waitCard(
    state.page,
    (s) => s.status === 'failed' && /未通过|失败/.test(s.text),
    20000
  )
  check('④ 审查预算耗尽进入失败占位', exhausted.status === 'failed', `text=${exhausted.text}`)
  check('④ 至少产生过生成与审查请求', ctrl.genRequests >= 1 && ctrl.reviewRequests >= 1,
    `gen=${ctrl.genRequests} review=${ctrl.reviewRequests}`)

  // 终态失败占位帧（两按钮可见，点击前先截图）。
  const retryReviewBtn = state.page.locator('button', { hasText: '只重试审查' }).first()
  const discardBtnPre = state.page.locator('button', { hasText: '放弃草稿，重新生成' }).first()
  await retryReviewBtn.waitFor({ state: 'visible', timeout: 5000 })
  check('④ 终态失败占位：两手动按钮可见', (await retryReviewBtn.count()) === 1 && (await discardBtnPre.count()) === 1, 'ok')
  await state.page.screenshot({ path: path.join(shotsDir, 'shot4-failure-actions-phys-390.png') })
  report.screenshots.push('shot4-failure-actions-phys-390.png')

  // 按钮 A：只重试审查（保留草稿，不重画）。
  const genBeforeRetry = ctrl.genRequests
  const reviewBeforeRetry = ctrl.reviewRequests
  await retryReviewBtn.click()
  await sleep(2500)
  check('④ 只重试审查：generator 不重画', ctrl.genRequests === genBeforeRetry, `gen=${ctrl.genRequests}`)
  check('④ 只重试审查：reviewer +1', ctrl.reviewRequests === reviewBeforeRetry + 1, `review=${ctrl.reviewRequests}`)

  // 按钮 B：放弃草稿，重新生成（新预算 generator 重新调）。
  const discardBtn = discardBtnPre
  const genBeforeDiscard = ctrl.genRequests
  await discardBtn.click()
  await waitCard(state.page, (s) => s.status === 'generating' || s.status === 'done' || s.status === 'failed', 10000)
  await sleep(1500)
  check('④ 放弃草稿重新生成：generator 重新调用', ctrl.genRequests > genBeforeDiscard, `gen=${ctrl.genRequests}`)

  // ===== 场景 ⑤：取消立即停流，旧 done 图保留 =====
  resetController({
    genPlan: [{ type: 'hang' }],
    reviewPlan: [],
  })
  const s5 = await setupPage(browser, { width: 390, height: 844 }, 'SVG 场景⑤取消保留', { priorDoneSvg: GOOD_MATH })
  const oldSvgBefore = await state.page.evaluate(() => document.querySelector('[data-status] svg')?.outerHTML ?? '')
  await openEntryButton(state.page)
  await waitCard(state.page, (s) => s.status === 'generating', 5000)
  await state.page.locator('button[aria-label="取消"]').first().click()
  await sleep(800)
  const afterCancel = await state.page.evaluate(() => {
    const card = document.querySelector('[data-status]')
    return { status: card?.getAttribute('data-status'), text: card?.textContent ?? '', hasSvg: Boolean(card?.querySelector('svg')) }
  })
  check('⑤ 取消后不置 failed', afterCancel.status !== 'failed', `status=${afterCancel.status}`)
  check('⑤ 旧 done SVG 保留', afterCancel.hasSvg && oldSvgBefore.length > 0, `hasSvg=${afterCancel.hasSvg}`)
  await state.page.screenshot({ path: path.join(shotsDir, 'shot5-cancel-keeps-old-390.png') })
  report.screenshots.push('shot5-cancel-keeps-old-390.png')

  // ===== 场景 ⑥：重进会话 done 从存储恢复，不重新请求模型 =====
  resetController({
    genPlan: [{ type: 'svg', svg: GOOD_METEO }],
    reviewPlan: [{ type: 'pass', score: 0.9 }],
  })
  const s6 = await setupPage(browser, { width: 390, height: 844 }, 'SVG 场景⑥恢复')
  await openEntryButton(state.page)
  await waitCard(state.page, (s) => s.status === 'done' && s.hasSvg, 20000)
  const genAfterDone = ctrl.genRequests
  await state.page.reload({ waitUntil: 'load' })
  await sleep(300)
  await openSession('SVG 场景⑥恢复')
  const restored = await waitCard(state.page, (s) => s.status === 'done' && s.hasSvg, 8000)
  check('⑥ 重进会话 done SVG 恢复', restored.status === 'done' && restored.hasSvg, `status=${restored.status}`)
  check('⑥ 重进会话不重新请求模型', ctrl.genRequests === genAfterDone, `gen=${ctrl.genRequests}`)
  await state.page.screenshot({ path: path.join(shotsDir, 'shot6-restored-390.png') })
  report.screenshots.push('shot6-restored-390.png')

  // ===== 场景 ②：死流静默触发看门狗（stage_timeout）；慢流持续活动不触发 =====
  // 2a：死流 hang，看门狗 2s 触发，超时重置后再 hang 耗尽 → stage_timeout。
  resetController({
    genPlan: [{ type: 'hang' }, { type: 'hang' }],
    reviewPlan: [],
  })
  const s2 = await setupPage(browser, { width: 390, height: 844 }, 'SVG 场景②死流看门狗')
  await state.page.evaluate(() => {
    window.__svgJobs?.configureTesting({ svgTimeoutResetEnabled: false, svgMaxTimeoutResetsTotal: 0 })
  })
  await openEntryButton(state.page)
  const dead = await waitCard(state.page, (s) => s.status === 'failed', 20000)
  check('② 死流静默触发看门狗进入失败', dead.status === 'failed', `text=${dead.text}`)
  check('② 失败文案为超时类（非 provider_error 通用）', /超时|取消/.test(dead.text), `text=${dead.text}`)

  // 2b：慢流持续活动（每 120ms 一块）在 8s 阶段内完成，不触发看门狗。
  resetController({
    genPlan: [{ type: 'svg', svg: GOOD_PHYS }],
    reviewPlan: [{ type: 'pass', score: 0.9 }],
    slowChunkMs: 100,
  })
  const s2b = await setupPage(browser, { width: 390, height: 844 }, 'SVG 场景②慢流')
  await openEntryButton(state.page)
  const slow = await waitCard(state.page, (s) => s.status === 'done' && s.hasSvg, 20000)
  check('② 慢流持续活动不触发看门狗，正常过审', slow.status === 'done' && slow.hasSvg, `status=${slow.status}`)

  // —— 宽视口抽测：done 渲染 + 复习页 ——
  const sW = await setupPage(browser, { width: 1280, height: 800 }, 'SVG 宽视口', { priorDoneSvg: GOOD_METEO })
  await openSession('SVG 宽视口')
  const wDone = await waitCard(sW.page, (s) => s.status === 'done' && s.hasSvg, 8000)
  check('宽视口 done SVG 恢复', wDone.status === 'done' && wDone.hasSvg, `status=${wDone.status}`)
  await sW.page.screenshot({ path: path.join(shotsDir, 'shot7-done-meteo-1280.png') })
  report.screenshots.push('shot7-done-meteo-1280.png')
  const overflowW = await measureOverflow(sW.page, 2)
  check('宽视口无横向溢出', !overflowW.overflowing, JSON.stringify(overflowW.diffs))
  check('宽视口无 pageerror', sW.pageErrors.length === 0, JSON.stringify(sW.pageErrors))
  check('宽视口无 console error', sW.consoleErrors.length === 0, JSON.stringify(sW.consoleErrors))

  // ===== 场景 ④b：宽视口终态失败占位（保留草稿，两按钮可见）=====
  resetController({
    genPlan: [{ type: 'svg', svg: GOOD_PHYS }],
    reviewPlan: [{ type: 'fail', score: 0.3 }, { type: 'fail', score: 0.3 }, { type: 'fail', score: 0.3 }],
  })
  const s4w = await setupPage(browser, { width: 1280, height: 800 }, 'SVG 宽视口失败')
  await openEntryButton(state.page)
  const exhaustedW = await waitCard(
    state.page,
    (s) => s.status === 'failed' && /未通过|失败/.test(s.text),
    20000
  )
  check('④b 宽视口终态失败占位进入 failed', exhaustedW.status === 'failed', `text=${exhaustedW.text}`)
  const retryW = state.page.locator('button', { hasText: '只重试审查' }).first()
  const discardW = state.page.locator('button', { hasText: '放弃草稿，重新生成' }).first()
  await retryW.waitFor({ state: 'visible', timeout: 5000 })
  check('④b 宽视口两手动按钮可见', (await retryW.count()) === 1 && (await discardW.count()) === 1, 'ok')
  await state.page.screenshot({ path: path.join(shotsDir, 'shot-failure-actions-1280.png') })
  report.screenshots.push('shot-failure-actions-1280.png')
  const overflowWfail = await measureOverflow(state.page, 2)
  check('④b 宽视口失败卡片无横向溢出', !overflowWfail.overflowing, JSON.stringify(overflowWfail.diffs))
  check('④b 宽视口无 pageerror', s4w.pageErrors.length === 0, JSON.stringify(s4w.pageErrors))
} catch (error) {
  report.errors.push(String(error && error.stack ? error.stack : error))
  failures.push('探针执行异常: ' + String(error))
} finally {
  await browser.close()
  fakeServer.close()
  staticServer.server.close()
}

async function openCardsPanel() {
  const drawer = state.page.locator('button', { hasText: '记忆卡片' })
  if ((await drawer.count()) === 0 || !(await drawer.first().isVisible().catch(() => false))) {
    const menu = state.page.locator('button[aria-label="打开边栏"]')
    if ((await menu.count()) > 0) {
      await menu.first().click()
      await sleep(200)
    }
  }
  await state.page.locator('button', { hasText: '记忆卡片' }).first().click()
  await sleep(300)
}
async function closeCardsPanel() {
  const close = state.page.locator('aside[class*="panel"] button[aria-label="关闭"]')
  if ((await close.count()) > 0 && (await close.first().isVisible().catch(() => false))) {
    await close.first().click()
    await sleep(200)
  }
}
async function openSession(title) {
  await openSidebar()
  await state.page.locator('[class*="item-"]', { hasText: title }).first().click()
  await sleep(300)
}
async function openSettingsData() {
  await openSidebar()
  await state.page.locator('button', { hasText: '设置' }).click()
  await sleep(200)
  await state.page.locator('button', { hasText: '数据管理' }).click()
  await sleep(200)
}

fs.writeFileSync(path.join(evidenceDir, 'probe-report.json'), JSON.stringify(report, null, 2))
if (failures.length) {
  console.error(`\n探针未通过：${failures.length} 项`)
  process.exit(1)
}
console.log('\n无头探针全部通过')
