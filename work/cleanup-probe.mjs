// Cleanup 批次无头探针（C1/K1 入口可用性、C2 缺图占位文案与尺寸、取消在途可点、正向 E2E）。
//
// 纪律：
//  - 种子 / 配置 / 只读断言可用 page.evaluate；关键交互（点入口、取消、切视图）必须真实 locator.click()。
//  - 假流通过本地 Node http 服务返回 OpenAI 兼容 SSE，不依赖真模型 Key；Key 不落盘。
//  - 运行：node work/cleanup-probe.mjs
//  - 环境变量：PLAYWRIGHT_PATH / CHROMIUM_PATH（沿用 _lib.mjs 默认值）。
import fs from 'node:fs'
import path from 'node:path'
import http from 'node:http'
import { createRequire } from 'node:module'
import {
  startStaticServer,
  DEFAULT_DIST,
  PLAYWRIGHT_PATH,
  CHROMIUM_PATH,
} from './_lib.mjs'

const here = path.dirname(new URL(import.meta.url).pathname)
const evidenceDir = path.join(here, 'cleanup-evidence')
const shotsDir = path.join(evidenceDir, 'shots')
fs.mkdirSync(shotsDir, { recursive: true })

const require = createRequire(path.join(PLAYWRIGHT_PATH, 'package.json'))
const { chromium } = require('playwright')

const GOOD_SVG = `<svg viewBox="0 0 600 400" xmlns="http://www.w3.org/2000/svg">
  <rect x="40" y="60" width="240" height="200" fill="#3b82f6" rx="10"/>
  <rect x="320" y="60" width="240" height="200" fill="#64748b" rx="10"/>
  <line x1="280" y1="160" x2="320" y2="160" stroke="#1f2937" stroke-width="4"/>
  <polygon points="320,160 306,153 306,167" fill="#1f2937"/>
  <text x="70" y="165" font-size="24" fill="#ffffff">暖气团</text>
  <text x="350" y="165" font-size="24" fill="#ffffff">冷气团</text>
</svg>`

// —— 假 SSE 服务：generator 返回 GOOD_SVG，reviewer 返回 pass JSON；卡片 composer 返回候选 / 单卡。
// 挂起控制：hangGenerator / hangReviewer 让对应阶段在途不返回；genHangAfter 指定从第几次生成起挂起；
// rejectReviewerOnce 让审查者首次返回不通过（构造修订第二轮在途帧）。
const ctrl = {
  hangGenerator: false,
  hangReviewer: false,
  rejectReviewerOnce: false,
  genHangAfter: 0,
  genRequests: 0,
  reviewRequests: 0,
  cardRequests: 0,
}

// 对话成卡（交互面板）候选：draftBack 摘录自种子回复正文，便于断言成卡内容关联本轮回复。
const VALID_CANDIDATES = [
  {
    point: '冷锋过境天气',
    suggestedKind: 'qa',
    draftFront: '冷锋过境常带来什么天气？',
    draftBack: '常带来大风、降温与短时强降水。',
    quote: '大风、降温与短时强降水',
  },
]

function sseWrite(res, obj) { res.write(`data: ${JSON.stringify(obj)}\n\n`) }
function sseFinish(res) { res.write('data: [DONE]\n\n'); res.end() }
async function streamText(res, text, chunkMs = 60) {
  const step = Math.max(20, Math.floor(text.length / 4))
  for (let i = 0; i < text.length; i += step) {
    sseWrite(res, { choices: [{ index: 0, delta: { content: text.slice(i, i + step) } }] })
    await new Promise((r) => setTimeout(r, chunkMs))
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
  if (req.method === 'OPTIONS') { res.writeHead(204, CORS); res.end(); return }
  let body = ''
  req.on('data', (c) => { body += c; if (body.length > 1e6) req.destroy() })
  req.on('end', () => {
    let parsed = {}
    try { parsed = JSON.parse(body) } catch { res.writeHead(400, CORS).end('bad json'); return }
    const messages = Array.isArray(parsed.messages) ? parsed.messages : []
    const system = messages.map((m) => m.content ?? '').join('\n')
    const userMsg = messages.find((m) => m.role === 'user')
    let payload = {}
    try { payload = JSON.parse(typeof userMsg?.content === 'string' ? userMsg.content : '{}') } catch { payload = {} }
    const task = payload.task
    const isReviewer = system.includes('审查者')
    const isInteractiveCard = task === 'extract_interactive_candidates'
    const isManualCard = task === 'create_one_self_contained_qa_card'
    if (isReviewer) ctrl.reviewRequests += 1
    else if (isInteractiveCard || isManualCard) ctrl.cardRequests += 1
    else ctrl.genRequests += 1
    res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache', Connection: 'keep-alive', ...CORS })
    if (isReviewer) {
      if (ctrl.rejectReviewerOnce) {
        ctrl.rejectReviewerOnce = false
        void streamText(res, JSON.stringify({ pass: false, score: 0.3, issues: ['样例打回'], fixHints: '调整后重画' }))
        return
      }
      if (ctrl.hangReviewer) {
        // 审查在途：不写数据，等待客户端取消或超时。
        return
      }
      void streamText(res, JSON.stringify({ pass: true, score: 0.9, issues: [], fixHints: '' }))
      return
    }
    if (isInteractiveCard) {
      void streamText(res, JSON.stringify(VALID_CANDIDATES))
      return
    }
    if (isManualCard) {
      void streamText(res, JSON.stringify({ front: '冷锋过境天气', backText: '大风、降温与短时强降水。', tags: ['冷锋'] }))
      return
    }
    // generator
    if (ctrl.hangGenerator || (ctrl.genHangAfter > 0 && ctrl.genRequests > ctrl.genHangAfter)) {
      // 挂起：不写数据，等待客户端取消。
      return
    }
    void streamText(res, GOOD_SVG)
  })
})

const report = { checks: [], screenshots: [], errors: [] }
const failures = []
const check = (name, ok, detail = '') => {
  report.checks.push({ name, ok, detail })
  if (ok) console.log(`PASS ${name}${detail ? ` — ${detail}` : ''}`)
  else { failures.push(name); console.log(`FAIL ${name}${detail ? ` — ${detail}` : ''}`) }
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
  svgLoop: 'chat-demo:svg:loop',
}

async function seedChat(page, messages) {
  await page.evaluate(
    ({ messages }) => {
      const open = () => new Promise((resolve, reject) => {
        const req = indexedDB.open('chat-demo', 12)
        req.onsuccess = () => resolve(req.result); req.onerror = () => reject(req.error)
      })
      const put = (db, store, value) => new Promise((resolve, reject) => {
        const tx = db.transaction(store, 'readwrite')
        tx.objectStore(store).put(value)
        tx.oncomplete = resolve; tx.onerror = () => reject(tx.error)
      })
      ;(async () => {
        const db = await open()
        const session = {
          id: 'sess-cleanup', title: 'cleanup 探针会话', createdAt: 1700000001000, updatedAt: 1700000002000,
          rootMessageId: messages[0].id, messages,
        }
        await put(db, 'sessions', session)
        await put(db, 'sessionSummaries', {
          id: 'sess-cleanup', title: 'cleanup 探针会话', createdAt: 1700000001000, updatedAt: 1700000002000, fileIds: [],
        })
        db.close()
      })()
    },
    { messages }
  )
}

async function seedCards(page) {
  await page.evaluate(() => {
    const open = () => new Promise((resolve, reject) => {
      const req = indexedDB.open('chat-demo', 12)
      req.onsuccess = () => resolve(req.result); req.onerror = () => reject(req.error)
    })
    const put = (db, store, value) => new Promise((resolve, reject) => {
      const tx = db.transaction(store, 'readwrite')
      tx.objectStore(store).put(value)
      tx.oncomplete = resolve; tx.onerror = () => reject(tx.error)
    })
    const NOW = Date.now()
    const card = (over) => ({
      id: over.id, source: { kind: 'chat', sessionId: 'sess-c', questionMessageId: 'q-c', replyMessageId: 'r-c', sourceHash: 'abc', sourceRefs: [], capturedAt: NOW },
      groupId: null, seq: 1, kind: 'qa', front: over.front, backText: over.backText,
      backBlocks: over.backBlocks ?? [], cloze: over.cloze ?? { slots: [] }, tags: [],
      snapshot: { front: over.front, backText: over.backText }, status: over.status ?? 'new',
      interval: 0, ease: 2.5, due: NOW, reps: 0, lapses: 0, lastRating: null, history: [],
      idempotencyKey: `chat:${over.id}`, createdAt: NOW, updatedAt: NOW, deletedAt: null, orphan: false,
      sourceKind: 'chat', sessionId: 'sess-c', replyMessageId: 'r-c', images: over.images ?? [],
    })
    ;(async () => {
      const db = await open()
      await put(db, 'cards', card({
        id: 'cleanup-missing', front: '失效参考图卡', backText: '原图无法读取，应展示占位标签。',
        images: [{ fileId: 'f-missing-cleanup', name: 'ghost.png', mime: 'image/png' }],
      }))
      db.close()
    })()
  })
}

async function setupPage(browser, viewport, locale, fakePort) {
  const context = await browser.newContext({ viewport })
  const page = await context.newPage()
  const pageErrors = []
  const consoleErrors = []
  page.on('pageerror', (e) => pageErrors.push(e.message))
  page.on('console', (m) => { if (m.type() === 'error') consoleErrors.push(m.text()) })
  await page.addInitScript(
    ({ keys, fakePort, locale }) => {
      localStorage.setItem(keys.locale, locale)
      localStorage.setItem(keys.provider, 'openai')
      localStorage.setItem(keys.openaiKey, 'probe-key-dummy-only')
      localStorage.setItem(keys.openaiBase, `http://127.0.0.1:${fakePort}`)
      localStorage.setItem(keys.openaiModel, 'deepseek-flash')
      localStorage.setItem(keys.thinking, 'false')
      localStorage.setItem(keys.search, 'false')
      const cfg = {
        svgReviewLoopEnabled: true, svgTimeoutResetEnabled: true, svgMaxLoopRounds: 3,
        svgMaxTimeoutResetsTotal: 4, svgMaxTotalDurationSec: 60, svgStreamStallTimeoutSec: 2,
        genBaseTimeoutSec: 8, genTimeoutStepSec: 0, genMaxTimeoutSec: 8,
        reviewBaseTimeoutSec: 8, reviewTimeoutStepSec: 0, reviewMaxTimeoutSec: 8,
      }
      localStorage.setItem(keys.svgLoop, JSON.stringify(cfg))
    },
    { keys: LOCAL_KEYS, fakePort, locale }
  )
  await page.goto(`http://127.0.0.1:${staticServer.port}/index.html?svgE2e=1`, { waitUntil: 'load' })
  await sleep(300)
  await page.evaluate(() => {
    const j = window.__svgJobs
    if (j) j.configureTesting({
      svgStreamStallTimeoutSec: 2, genBaseTimeoutSec: 8, genTimeoutStepSec: 0, genMaxTimeoutSec: 8,
      reviewBaseTimeoutSec: 8, reviewTimeoutStepSec: 0, reviewMaxTimeoutSec: 8,
      svgMaxTotalDurationSec: 60, svgMaxLoopRounds: 3, svgMaxTimeoutResetsTotal: 4,
    })
  })
  return { page, context, pageErrors, consoleErrors }
}

async function openSession(page) {
  const menu = page.locator('button[aria-label="打开边栏"]')
  if ((await menu.count()) > 0 && (await menu.first().isVisible().catch(() => false))) {
    await menu.first().click(); await sleep(200)
  }
  await page.locator('[class*="item-"]', { hasText: 'cleanup 探针会话' }).first().click()
  await sleep(300)
}

const entryAria = '生成教学图解（SVG）'

/** 读取 IDB 卡片库条数（只读，不冒充点击）。 */
async function idbCardCount(page) {
  return page.evaluate(() => new Promise((resolve, reject) => {
    const req = indexedDB.open('chat-demo', 12)
    req.onsuccess = () => {
      const db = req.result
      const r = db.transaction('cards').objectStore('cards').getAll()
      r.onsuccess = () => { resolve(r.result.length); db.close() }
      r.onerror = () => reject(r.error)
    }
    req.onerror = () => reject(req.error)
  }))
}

/** 读取某消息 job 快照（只读接缝）。 */
async function readJobSnapshot(page, messageId) {
  return page.evaluate((mid) => {
    const j = window.__svgJobs
    const s = j ? j.getSnapshot(mid) : undefined
    return s ? { status: s.status, genAttempt: s.genAttempt, stageLabel: s.stageLabel } : null
  }, messageId)
}

/** 轮询 job 快照直到 predicate 命中；超时返回最后快照。 */
async function pollJobSnapshot(page, messageId, predicate, timeoutMs = 20000) {
  const deadline = Date.now() + timeoutMs
  let last = null
  while (Date.now() < deadline) {
    last = await readJobSnapshot(page, messageId)
    if (last && predicate(last)) return last
    await sleep(150)
  }
  return last
}

async function waitCard(page, predicate, timeoutMs = 30000) {
  const deadline = Date.now() + timeoutMs
  let last = null
  while (Date.now() < deadline) {
    const snap = await page.evaluate(() => {
      const card = document.querySelector('[data-status]')
      return {
        status: card?.getAttribute('data-status') ?? null,
        hasSvg: Boolean(card?.querySelector('svg')),
        text: card?.textContent ?? '',
      }
    })
    last = snap
    if (predicate(snap)) return snap
    await sleep(150)
  }
  return last
}

// —— 构造种子消息 ——
const msg = (id, role, over) => ({ id, role, createdAt: 1700000001000, parentId: null, files: [], ...over })

const staticServer = await startStaticServer(DEFAULT_DIST)
await new Promise((r) => fakeServer.listen(0, '127.0.0.1', r))
const fakePort = fakeServer.address().port
console.log(`静态服务 ${staticServer.port}，假 SSE 服务 ${fakePort}`)

const browser = await chromium.launch({
  executablePath: CHROMIUM_PATH, headless: true,
  args: ['--no-sandbox', '--ignore-certificate-errors'],
})

try {
  // ============ 场景 A：正向 E2E（done + 正文 → 入口 enabled → 生成 → done 落 SVG） ============
  for (const [vp, tag] of [[{ width: 390, height: 844 }, '390'], [{ width: 1280, height: 800 }, '1280']]) {
    const { page, context, pageErrors, consoleErrors } = await setupPage(browser, vp, 'zh-CN', fakePort)
    await seedChat(page, [
      msg('q-a', 'user', { content: '冷锋过境常带来什么天气？', selectedChildId: 'r-a' }),
      msg('r-a', 'assistant', {
        model: null, thinking: false, search: false, prefix: true, status: 'done',
        blocks: [{ type: 'text', text: '冷锋过境常带来大风、降温与短时强降水。' }], stopReason: null, parentId: 'q-a',
      }),
    ])
    await page.reload({ waitUntil: 'load' }); await sleep(300)
    await openSession(page)

    const entry = page.locator(`button[aria-label="${entryAria}"]`).first()
    const entryCount = await page.locator(`button[aria-label="${entryAria}"]`).count()
    const entryDisabled = entryCount > 0 ? await entry.isDisabled() : null
    check(`A[${tag}] done+正文入口 enabled`, entryCount > 0 && entryDisabled === false, `count=${entryCount} disabled=${entryDisabled}`)

    await entry.click()
    // 进入 generating：取消按钮出现，入口应被禁用
    const cancelBtn = page.locator(`button[aria-label="取消"]`).first()
    await cancelBtn.waitFor({ state: 'visible', timeout: 8000 })
    await sleep(200)
    const entryDisabledDuring = await entry.isDisabled().catch(() => null)
    check(`A[${tag}] generating 期间入口禁用`, entryDisabledDuring === true, `disabled=${entryDisabledDuring}`)

    const done = await waitCard(page, (p) => p.status === 'done' && p.hasSvg)
    check(`A[${tag}] 受控 SVG 落 done 插画`, done?.status === 'done' && done?.hasSvg === true, JSON.stringify(done))

    const shot = path.join(shotsDir, `cleanup-e2e-done-${tag}.png`)
    await page.screenshot({ path: shot, fullPage: true })
    report.screenshots.push(shot)

    // M4：落 done 插画后成卡链路可用——真实 locator 触发「对话成卡」→ analyze 候选放行 → 确认落库。
    const cardEntry = page.locator('button[aria-label="对话成卡"]').first()
    const cardEntryCount = await page.locator('button[aria-label="对话成卡"]').count()
    const cardEntryDisabled = cardEntryCount > 0 ? await cardEntry.isDisabled().catch(() => null) : null
    check(`A[${tag}] 对话成卡入口存在且可用`, cardEntryCount > 0 && cardEntryDisabled === false, `count=${cardEntryCount} disabled=${cardEntryDisabled}`)
    const beforeCount = await idbCardCount(page)
    await cardEntry.click()
    const candidate = page.locator('[class*="candidate-"]').first()
    await candidate.waitFor({ state: 'visible', timeout: 8000 })
    const candCount = await page.locator('[class*="candidate-"]').count()
    check(`A[${tag}] 成卡 analyze 放行（候选已生成）`, candCount >= 1, `count=${candCount}`)
    const confirmBtn = page.locator('button:has-text("确认所选")').first()
    const confirmEnabled = await confirmBtn.isEnabled().catch(() => null)
    check(`A[${tag}] 确认所选按钮可用`, confirmEnabled === true, `enabled=${confirmEnabled}`)
    await confirmBtn.click()
    await sleep(500)
    const afterCount = await idbCardCount(page)
    const fronts = await page.evaluate(() => new Promise((resolve, reject) => {
      const req = indexedDB.open('chat-demo', 12)
      req.onsuccess = () => {
        const db = req.result
        const r = db.transaction('cards').objectStore('cards').getAll()
        r.onsuccess = () => { resolve(r.result.map((c) => c.front)); db.close() }
        r.onerror = () => reject(r.error)
      }
      req.onerror = () => reject(req.error)
    }))
    check(`A[${tag}] 成卡链路落库（卡数 +1）`, afterCount >= beforeCount + 1, `before=${beforeCount} after=${afterCount}`)
    check(`A[${tag}] 落库卡片含本轮回复要点`, fronts.some((f) => f.includes('冷锋') || f.includes('大风')), JSON.stringify(fronts))
    const cardShot = path.join(shotsDir, `cleanup-card-chain-${tag}.png`)
    await page.screenshot({ path: cardShot, fullPage: true })
    report.screenshots.push(cardShot)

    check(`A[${tag}] 无页面错误`, pageErrors.length === 0 && consoleErrors.length === 0, `errors=${JSON.stringify(pageErrors.concat(consoleErrors))}`)
    await context.close()
  }

  // ============ 场景 B：取消在途 job 按钮可点（hang generator） ============
  ctrl.hangGenerator = true
  {
    const { page, context, pageErrors, consoleErrors } = await setupPage(browser, { width: 390, height: 844 }, 'zh-CN', fakePort)
    await seedChat(page, [
      msg('q-b', 'user', { content: '暖锋定义？', selectedChildId: 'r-b' }),
      msg('r-b', 'assistant', {
        model: null, thinking: false, search: false, prefix: true, status: 'done',
        blocks: [{ type: 'text', text: '暖锋是暖气团主动沿冷气团爬升形成的锋面。' }], stopReason: null, parentId: 'q-b',
      }),
    ])
    await page.reload({ waitUntil: 'load' }); await sleep(300)
    await openSession(page)
    await page.locator(`button[aria-label="${entryAria}"]`).first().click()
    const cancelBtn = page.locator(`button[aria-label="取消"]`).first()
    await cancelBtn.waitFor({ state: 'visible', timeout: 8000 })
    const cancelDisabled = await cancelBtn.isDisabled().catch(() => null)
    check('B 取消在途按钮未禁用', cancelDisabled === false, `disabled=${cancelDisabled}`)
    await cancelBtn.click()
    await sleep(600)
    const snap = await page.evaluate(() => {
      const j = window.__svgJobs
      const job = j ? j.getJob('r-b') : undefined
      return { status: job?.status ?? null, aborted: job?.controller?.signal?.aborted ?? null }
    })
    check('B 点击取消后 job 中止', snap.aborted === true, JSON.stringify(snap))
    const shot = path.join(shotsDir, 'cleanup-cancel-390.png')
    await page.screenshot({ path: shot, fullPage: true })
    report.screenshots.push(shot)
    check('B 无页面错误', pageErrors.length === 0 && consoleErrors.length === 0, JSON.stringify(pageErrors.concat(consoleErrors)))
    await context.close()
  }
  ctrl.hangGenerator = false

  // ============ 场景 E/F：在途反向帧（reviewing 审查挂起；revising 修订第二轮生成挂起） ============
  async function runInFlightFrame(browser, vp, tag, mode) {
    const { page, context, pageErrors, consoleErrors } = await setupPage(browser, vp, 'zh-CN', fakePort)
    await seedChat(page, [
      msg('q-e', 'user', { content: '在途帧：暖锋定义？', selectedChildId: 'r-e' }),
      msg('r-e', 'assistant', {
        model: null, thinking: false, search: false, prefix: true, status: 'done',
        blocks: [{ type: 'text', text: '暖锋是暖气团主动沿冷气团爬升形成的锋面。' }], stopReason: null, parentId: 'q-e',
      }),
    ])
    await page.reload({ waitUntil: 'load' }); await sleep(300)
    await openSession(page)
    await page.locator(`button[aria-label="${entryAria}"]`).first().click()
    const cancelBtn = page.locator(`button[aria-label="取消"]`).first()
    await cancelBtn.waitFor({ state: 'visible', timeout: 8000 })
    const pred = mode === 'reviewing'
      ? (s) => s.status === 'reviewing'
      : (s) => s.status === 'generating' && s.genAttempt === 2
    const snap = await pollJobSnapshot(page, 'r-e', pred)
    const entry = page.locator(`button[aria-label="${entryAria}"]`).first()
    const entryDisabled = await entry.isDisabled().catch(() => null)
    const cancelDisabled = await cancelBtn.isDisabled().catch(() => null)
    check(`E[${tag}/${mode}] 在途帧入口禁用`, entryDisabled === true, `snap=${JSON.stringify(snap)} disabled=${entryDisabled}`)
    check(`E[${tag}/${mode}] 取消按钮仍可用`, cancelDisabled === false, `disabled=${cancelDisabled}`)
    const shot = path.join(shotsDir, `cleanup-${mode}-${tag}.png`)
    await page.screenshot({ path: shot, fullPage: true })
    report.screenshots.push(shot)
    check(`E[${tag}/${mode}] 无页面错误`, pageErrors.length === 0 && consoleErrors.length === 0, JSON.stringify(pageErrors.concat(consoleErrors)))
    await page.evaluate(() => { const j = window.__svgJobs; j && j.abort('r-e') })
    await context.close()
  }

  ctrl.hangReviewer = true
  for (const [vp, tag] of [[{ width: 390, height: 844 }, '390'], [{ width: 1280, height: 800 }, '1280']]) {
    await runInFlightFrame(browser, vp, tag, 'reviewing')
  }
  ctrl.hangReviewer = false

  ctrl.rejectReviewerOnce = true
  ctrl.genHangAfter = 1
  for (const [vp, tag] of [[{ width: 390, height: 844 }, '390'], [{ width: 1280, height: 800 }, '1280']]) {
    await runInFlightFrame(browser, vp, tag, 'revising')
  }
  ctrl.rejectReviewerOnce = false
  ctrl.genHangAfter = 0

  // ============ 场景 C：反向置灰（pending/error/空正文/refusal 无可用入口） ============
  const reverseMessages = [
    msg('r-stopped-text', 'assistant', {
      model: null, thinking: false, search: false, prefix: true, status: 'stopped',
      blocks: [{ type: 'text', text: '暖锋过境多连续性降水，气温缓慢回升。' }], stopReason: null, parentId: null,
    }),
    msg('r-pending', 'assistant', {
      model: null, thinking: false, search: false, prefix: true, status: 'pending',
      blocks: [{ type: 'text', text: '' }], stopReason: null, parentId: null,
    }),
    msg('r-error', 'assistant', {
      model: null, thinking: false, search: false, prefix: true, status: 'error',
      blocks: [{ type: 'text', text: '网络异常，请稍后重试。' }], stopReason: null, parentId: null,
    }),
    msg('r-done-empty', 'assistant', {
      model: null, thinking: false, search: false, prefix: true, status: 'done',
      blocks: [], stopReason: null, parentId: null,
    }),
    msg('r-stopped-empty', 'assistant', {
      model: null, thinking: false, search: false, prefix: true, status: 'stopped',
      blocks: [], stopReason: null, parentId: null,
    }),
    msg('r-refusal', 'assistant', {
      model: null, thinking: false, search: false, prefix: true, status: 'done',
      blocks: [{ type: 'text', text: '无法提供相关内容。', isTemplate: true }], stopReason: 'refusal', parentId: null,
    }),
  ]
  for (const [vp, tag] of [[{ width: 390, height: 844 }, '390'], [{ width: 1280, height: 800 }, '1280']]) {
    const { page, context, pageErrors, consoleErrors } = await setupPage(browser, vp, 'zh-CN', fakePort)
    await seedChat(page, [
      msg('q-c', 'user', { content: '反向置灰场景', selectedChildId: 'r-stopped-text' }),
      ...reverseMessages,
    ])
    await page.reload({ waitUntil: 'load' }); await sleep(300)
    await openSession(page)

    const state = await page.evaluate(() => {
      const btns = [...document.querySelectorAll(`button[aria-label="${'生成教学图解（SVG）'}"]`)]
      return { buttons: btns.map((b) => ({ disabled: b.disabled, text: b.closest('[class*="message"]')?.textContent?.slice(0, 40) ?? '' })) }
    })
    const enabled = state.buttons.filter((b) => !b.disabled)
    const stoppedText = '暖锋过境多连续性降水'
    // 仅 stopped+正文 一条可用。
    check(`C[${tag}] 可用入口仅 1 条（stopped+正文）`, enabled.length === 1, `enabled=${JSON.stringify(enabled)}`)
    // N1：真实断言——除 stopped+正文 外，其余反向消息入口全部禁用（不使用恒真表达式）。
    const nonStopped = state.buttons.filter((b) => !b.text.includes(stoppedText))
    check(`C[${tag}] 反向消息无启用入口`, nonStopped.every((b) => b.disabled === true), `buttons=${JSON.stringify(state.buttons)}`)
    check(`C[${tag}] 唯一可用入口为 stopped+正文`, enabled.every((b) => b.text.includes(stoppedText)), `enabled=${JSON.stringify(enabled)}`)

    const shot = path.join(shotsDir, `cleanup-reverse-${tag}.png`)
    await page.screenshot({ path: shot, fullPage: true })
    report.screenshots.push(shot)

    // N4：对 stopped+正文入口真实 locator.click()，验证放行启动 SVG 管线（进入在途）。
    const stoppedEntry = page.locator(`[class*="message"]:has-text("${stoppedText}") button[aria-label="${entryAria}"]`).first()
    const stoppedEnabled = await stoppedEntry.isEnabled().catch(() => null)
    check(`C[${tag}] stopped+正文入口可点击`, stoppedEnabled === true, `enabled=${stoppedEnabled}`)
    await stoppedEntry.click()
    const cancelBtn = page.locator(`button[aria-label="取消"]`).first()
    await cancelBtn.waitFor({ state: 'visible', timeout: 8000 })
    const afterSnap = await pollJobSnapshot(page, 'r-stopped-text', (s) => s.status === 'generating' || s.status === 'reviewing', 8000)
    check(`C[${tag}] 点击放行后进入 SVG 在途`, afterSnap?.status === 'generating' || afterSnap?.status === 'reviewing', JSON.stringify(afterSnap))
    await page.evaluate(() => { const j = window.__svgJobs; j && j.abort('r-stopped-text') })

    check(`C[${tag}] 无页面错误`, pageErrors.length === 0 && consoleErrors.length === 0, JSON.stringify(pageErrors.concat(consoleErrors)))
    await context.close()
  }

  // ============ 场景 D：C2 缺图占位文案（zh/en）+ 120×80 尺寸 ============
  async function checkPlaceholder(vp, tag, locale, expectedText) {
    const { page, context, pageErrors, consoleErrors } = await setupPage(browser, vp, locale, fakePort)
    await seedCards(page)
    await page.reload({ waitUntil: 'load' }); await sleep(300)
    // 打开记忆卡片 → 管理（窄视口侧边栏收起时，先展开抽屉；aria-label 中英双语都匹配）。
    const entry = page.locator('button', { hasText: /记忆卡片|Memory cards/ }).first()
    if ((await entry.count()) === 0 || !(await entry.isVisible().catch(() => false))) {
      const menu = page.locator('button[aria-label="打开边栏"], button[aria-label="Open sidebar"]').first()
      if ((await menu.count()) > 0) { await menu.first().click(); await sleep(200) }
    }
    await entry.click(); await sleep(300)
    // ReviewView 默认页签即展示到期卡；占位标签在 CardFace 内渲染。
    const placeholder = page.locator('[class*="cardImagePlaceholder"]').first()
    await placeholder.waitFor({ state: 'visible', timeout: 8000 })
    const box = await placeholder.boundingBox()
    const text = (await placeholder.textContent())?.trim() ?? ''
    const near = (a, b) => Math.abs(a - b) <= 2
    check(`D[${tag}/${locale}] 占位文案「${expectedText}」`, text === expectedText, `text=${text}`)
    check(`D[${tag}/${locale}] 占位框 120×80`, box && near(box.width, 120) && near(box.height, 80), `box=${JSON.stringify(box)}`)
    const overflow = await placeholder.evaluate((el) => el.scrollWidth - el.clientWidth)
    check(`D[${tag}/${locale}] 占位文字不溢出`, overflow <= 2, `overflow=${overflow}`)
    const shot = path.join(shotsDir, `cleanup-placeholder-${locale}-${tag}.png`)
    await page.screenshot({ path: shot, fullPage: true })
    report.screenshots.push(shot)
    check(`D[${tag}/${locale}] 无页面错误`, pageErrors.length === 0 && consoleErrors.length === 0, JSON.stringify(pageErrors.concat(consoleErrors)))
    await context.close()
  }
  // 2×2 矩阵：两语 × 两视口四帧齐全。
  await checkPlaceholder({ width: 390, height: 844 }, '390', 'zh-CN', '图片不可用')
  await checkPlaceholder({ width: 1280, height: 800 }, '1280', 'en-US', 'Image unavailable')
  await checkPlaceholder({ width: 1280, height: 800 }, '1280', 'zh-CN', '图片不可用')
  await checkPlaceholder({ width: 390, height: 844 }, '390', 'en-US', 'Image unavailable')

  // 摘要校验：假流 generator / reviewer / 成卡 composer 均被调用。
  check('D 假流 generator/reviewer/成卡 composer 均被调用', ctrl.genRequests >= 1 && ctrl.reviewRequests >= 1 && ctrl.cardRequests >= 1, `gen=${ctrl.genRequests} review=${ctrl.reviewRequests} card=${ctrl.cardRequests}`)
} catch (e) {
  report.errors.push(String(e?.stack || e))
  console.error('PROBE ERROR', e)
} finally {
  await browser.close()
  fakeServer.closeAllConnections?.()
  await new Promise((r) => fakeServer.close(r))
  staticServer.server.closeAllConnections?.()
  await new Promise((r) => staticServer.server.close(r))
  fs.writeFileSync(path.join(evidenceDir, 'probe-report.json'), JSON.stringify(report, null, 2))
  console.log(`\nchecks=${report.checks.length} failures=${failures.length} errors=${report.errors.length}`)
  if (failures.length || report.errors.length) process.exit(1)
}
