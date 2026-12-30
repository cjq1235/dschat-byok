// R4 真实模型回归（deepseek-flash，OpenAI 兼容）：浏览器真实 UI 走「对话成卡」→ 候选整理 → 确认入库。
// 记录候选数、首轮解析是否成功、耗时、确认结果与卡数；脱敏候选 JSON 落盘，不记录 Key / 不入截图。
// C6：每轮按轮次落盘 summary-round{n}.json + candidates-round{n}.json，互不覆盖；轮次取 R4_ROUND，
// 未指定时扫描证据目录已有 summary-round*.json 自动取下一个未用整数（首次为 1）。
// 可选环境变量：
//   R4_ROUND=1                 指定轮次（整数）；
//   R4_REAL_DIR=<dir>          覆盖候选 / 汇总证据输出目录（默认 work/r4-evidence/real-model）；
//   R4_OPENAI_BASE_URL / R4_BASE_URL  覆盖模型 base URL（默认 https://api.deepseek.com）；
//   DEEPSEEK_API_KEY           模型 Key（仅运行时注入 localStorage，绝不写入 JSON / 日志 / 截图）。
// 运行：source ~/.deepseek_env && node work/r4-real-model.mjs
import fs from 'node:fs'
import path from 'node:path'
import { createRequire } from 'node:module'
import { startStaticServer, DEFAULT_DIST, PLAYWRIGHT_PATH, CHROMIUM_PATH } from './_lib.mjs'

const here = path.dirname(new URL(import.meta.url).pathname)
const evidenceDir = path.join(here, 'r4-evidence')
const realDir = process.env.R4_REAL_DIR ? path.resolve(process.env.R4_REAL_DIR) : path.join(evidenceDir, 'real-model')
const shotsDir = path.join(evidenceDir, 'shots')
fs.mkdirSync(realDir, { recursive: true })
fs.mkdirSync(shotsDir, { recursive: true })

/** 解析本轮轮次：优先 R4_ROUND；否则扫描已有 summary-round{n}.json 取下一个未用整数。 */
function resolveRound() {
  const explicit = process.env.R4_ROUND
  if (explicit && /^\d+$/.test(explicit)) return Number(explicit)
  let next = 1
  for (const entry of fs.readdirSync(realDir)) {
    const m = /^summary-round(\d+)\.json$/.exec(entry)
    if (m) next = Math.max(next, Number(m[1]) + 1)
  }
  return next
}
const ROUND = resolveRound()

const require = createRequire(path.join(PLAYWRIGHT_PATH, 'package.json'))
const { chromium } = require('playwright')

const API_KEY = process.env.DEEPSEEK_API_KEY || ''
if (!API_KEY) {
  console.error('缺少 DEEPSEEK_API_KEY（先 source ~/.deepseek_env）')
  process.exit(1)
}
const BASE = process.env.R4_OPENAI_BASE_URL || process.env.R4_BASE_URL || 'https://api.deepseek.com'
const MODEL = 'deepseek-flash'

const SAMPLE = {
  id: 'r4-real-1',
  question: '讲一讲气团、冷锋与暖锋的形成，以及锋面气旋的天气特点。',
  answer:
    '气团是指在水平方向上温度、湿度等物理性质比较均匀的大范围空气团。冷气团温度低、密度大，暖气团温度高、密度小。' +
    '冷气团主动向暖气团移动形成冷锋，暖气团主动向冷气团移动形成暖锋。冷锋过境常带来大风、降温、短时强降水；' +
    '暖锋过境多连续性降水、气温缓慢回升。冷暖锋交汇常形成锋面气旋，气旋中心气压低、四周气流辐合上升，伴随阴雨大风天气。',
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

async function seedSession(page) {
  await page.evaluate((sample) => new Promise((res, rej) => {
    const req = indexedDB.open('chat-demo', 12)
    req.onsuccess = () => {
      const db = req.result
      const session = {
        id: 'sess-r4-real',
        title: `R4 真实回归 ${sample.id}`,
        createdAt: Date.now(),
        updatedAt: Date.now(),
        rootMessageId: 'q-a',
        messages: [
          { id: 'q-a', role: 'user', content: sample.question, files: [], createdAt: Date.now(), parentId: null, selectedChildId: 'r-a' },
          { id: 'r-a', role: 'assistant', createdAt: Date.now(), model: null, thinking: false, search: false, prefix: true, status: 'done', blocks: [{ type: 'text', text: sample.answer }], stopReason: null, parentId: 'q-a' },
        ],
      }
      const tx = db.transaction('sessions', 'readwrite')
      tx.objectStore('sessions').put(session)
      const t2 = db.transaction('sessionSummaries', 'readwrite')
      t2.objectStore('sessionSummaries').put({ id: 'sess-r4-real', title: `R4 真实回归 ${sample.id}`, createdAt: Date.now(), updatedAt: Date.now(), fileIds: [] })
      tx.oncomplete = () => res()
      t2.oncomplete = () => res()
    }
    req.onerror = () => rej(req.error)
  }), SAMPLE)
}

async function readCards(page) {
  return page.evaluate(async () => {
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
    const db = await open()
    const cards = await all(db, 'cards')
    db.close()
    return {
      cardCount: cards.length,
      fronts: cards.map((c) => c.front),
      kinds: cards.map((c) => c.kind),
    }
  })
}

const staticServer = await startStaticServer(DEFAULT_DIST)
const browser = await chromium.launch({
  executablePath: CHROMIUM_PATH,
  headless: true,
  args: ['--no-sandbox', '--disable-dev-shm-usage'],
})

const record = {
  id: SAMPLE.id,
  model: MODEL,
  base: BASE,
  elapsedMs: null,
  parseOk: false,
  candidateCount: 0,
  candidates: [],
  outcomes: [],
  cardCountBefore: null,
  cardCountAfter: null,
  netFailures: [],
  pageErrors: [],
  retryAttempts: 0,
  notes: '',
}

try {
  // D3（R4 N4）：窄 / 宽视口截图来自两次独立 fresh-context 分析；候选数 / 顺序差异属模型运行波动，
  // 非代码缺陷。此处不改探针重放 / 会话复用逻辑；若同上下文同帧两视口出现确定性差异，再排查种子 / 快照链路。
  const context = await browser.newContext({ viewport: { width: 390, height: 844 } })
  const page = await context.newPage()
  page.on('requestfailed', (r) => record.netFailures.push(`${r.url()} ${r.failure()?.errorText ?? ''}`))
  page.on('pageerror', (e) => record.pageErrors.push(e.message))

  await page.addInitScript(({ keys, base, model, key }) => {
    localStorage.setItem(keys.locale, 'zh-CN')
    localStorage.setItem(keys.provider, 'openai')
    localStorage.setItem(keys.openaiKey, key)
    localStorage.setItem(keys.openaiBase, base)
    localStorage.setItem(keys.openaiModel, model)
    localStorage.setItem(keys.thinking, 'false')
    localStorage.setItem(keys.search, 'false')
  }, {
    keys: {
      locale: 'chat-demo:locale', provider: 'chat-demo:provider', openaiKey: 'chat-demo:api-key-openai',
      openaiBase: 'chat-demo:openai-base-url', openaiModel: 'chat-demo:openai-model',
    },
    base: BASE, model: MODEL, key: API_KEY,
  })

  await page.goto(`http://127.0.0.1:${staticServer.port}/index.html?r4E2e=1`, { waitUntil: 'load' })
  await sleep(300)
  await seedSession(page)
  await page.reload({ waitUntil: 'load' })
  await sleep(300)
  const menu = page.locator('button[aria-label="打开边栏"]')
  if ((await menu.count()) > 0 && (await menu.first().isVisible().catch(() => false))) {
    await menu.first().click()
    await sleep(200)
  }
  await page.locator('[class*="item-"]', { hasText: `R4 真实回归 ${SAMPLE.id}` }).first().click()
  await sleep(300)

  record.cardCountBefore = (await readCards(page)).cardCount

  const t0 = Date.now()
  await page.locator('button[aria-label="对话成卡"]').first().click()

  // 轮询候选或错误态，最长 30s（与适配器超时常量对齐）。
  const deadline = Date.now() + 30_000
  let ready = false
  while (Date.now() < deadline) {
    const state = await page.evaluate(() => {
      const list = [...document.querySelectorAll('[class*="candidate-"]')]
      const error = document.querySelector('[class*="errorTitle-"], [class*="errorBox-"]')?.textContent ?? ''
      return { candidateCount: list.length, hasError: Boolean(error), errorText: error }
    })
    if (state.candidateCount > 0) {
      ready = true
      break
    }
    if (state.hasError) {
      // 偶发格式失败：手动重试一次。
      record.retryAttempts += 1
      const retry = page.locator('button:has-text("重试")')
      if ((await retry.count()) > 0) {
        await retry.first().click()
        await sleep(1500)
      }
    }
    await sleep(500)
  }
  record.elapsedMs = Date.now() - t0

  const snap = await page.evaluate(() => {
    const list = [...document.querySelectorAll('[class*="candidate-"]')]
    return list.map((el) => ({
      point: el.querySelector('[class*="point-"]')?.textContent?.trim() ?? '',
      kind: el.querySelector('[class*="kindTag-"]')?.textContent?.trim() ?? '',
      front: el.querySelector('[class*="frontInput-"]')?.getAttribute('value') ?? el.querySelector('[class*="frontInput-"]')?.textContent?.trim() ?? '',
      back: el.querySelector('[class*="backInput-"]')?.textContent?.trim() ?? '',
      quote: el.querySelector('[class*="quote-"]')?.textContent?.replace(/^原文引用：/, '').trim() ?? '',
    }))
  })
  record.candidates = snap
  record.candidateCount = snap.length
  record.parseOk = snap.length > 0

  await page.screenshot({ path: path.join(shotsDir, 'real-r4-candidates-390.png') })

  // 确认前 3 项（不足则全选）。
  const toConfirm = snap.slice(0, 3)
  if (toConfirm.length > 0) {
    const cards = page.locator('[class*="candidate-"]')
    // 取消超出 3 项的勾选。
    for (let i = 3; i < (await cards.count()); i += 1) {
      await cards.nth(i).locator('input[type="checkbox"]').uncheck().catch(() => {})
    }
    await page.locator('button:has-text("确认所选")').click()
    // 等待结果回显。
    await page.locator('text=已新建, text=已存在，复用, text=未入库').first().waitFor({ state: 'visible', timeout: 10_000 }).catch(() => {})
    await sleep(500)
    record.outcomes = await page.evaluate(() =>
      [...document.querySelectorAll('[class*="outcome-"]')].map((el) => el.textContent?.trim() ?? '')
    )
    await page.screenshot({ path: path.join(shotsDir, 'real-r4-results-390.png') })
  }

  record.cardCountAfter = (await readCards(page)).cardCount

  // 宽视口候选列表截图（不重复确认）。
  // D3（R4 N4）：宽视口为第二次独立 fresh-context 分析，不复用窄视口会话；两视口候选数 / 顺序差异不视为缺陷。
  const ctxWide = await browser.newContext({ viewport: { width: 1280, height: 800 } })
  const pageW = await ctxWide.newPage()
  await pageW.addInitScript(({ keys, base, model, key }) => {
    localStorage.setItem(keys.locale, 'zh-CN')
    localStorage.setItem(keys.provider, 'openai')
    localStorage.setItem(keys.openaiKey, key)
    localStorage.setItem(keys.openaiBase, base)
    localStorage.setItem(keys.openaiModel, model)
    localStorage.setItem(keys.thinking, 'false')
    localStorage.setItem(keys.search, 'false')
  }, {
    keys: { locale: 'chat-demo:locale', provider: 'chat-demo:provider', openaiKey: 'chat-demo:api-key-openai', openaiBase: 'chat-demo:openai-base-url', openaiModel: 'chat-demo:openai-model' },
    base: BASE, model: MODEL, key: API_KEY,
  })
  await pageW.goto(`http://127.0.0.1:${staticServer.port}/index.html?r4E2e=1`, { waitUntil: 'load' })
  await sleep(300)
  await seedSession(pageW)
  await pageW.reload({ waitUntil: 'load' })
  await sleep(300)
  const menuW = pageW.locator('button[aria-label="打开边栏"]')
  if ((await menuW.count()) > 0 && (await menuW.first().isVisible().catch(() => false))) {
    await menuW.first().click()
    await sleep(200)
  }
  await pageW.locator('[class*="item-"]', { hasText: `R4 真实回归 ${SAMPLE.id}` }).first().click()
  await sleep(300)
  await pageW.locator('button[aria-label="对话成卡"]').first().click()
  await pageW.locator('[class*="candidate-"]').first().waitFor({ state: 'visible', timeout: 30_000 }).catch(() => {})
  await sleep(500)
  await pageW.screenshot({ path: path.join(shotsDir, 'real-r4-candidates-1280.png') })
  await ctxWide.close()
  await context.close()

  if (!record.parseOk) record.notes = '首轮解析失败（可能模型输出围栏 / 非数组）；已按手动重试一次仍未取到候选，需如实记录。'
} catch (error) {
  record.notes = String(error && error.stack ? error.stack : error)
  record.pageErrors.push(record.notes)
} finally {
  await browser.close()
  staticServer.server.closeAllConnections?.()
  await new Promise((resolve, reject) => staticServer.server.close((err) => (err ? reject(err) : resolve())))
}

const summary = {
  round: ROUND,
  model: record.model,
  base: record.base,
  total: 1,
  parseOk: record.parseOk,
  candidateCount: record.candidateCount,
  elapsedMs: record.elapsedMs,
  retryAttempts: record.retryAttempts,
  cardCountBefore: record.cardCountBefore,
  cardCountAfter: record.cardCountAfter,
  outcomes: record.outcomes,
  candidates: record.candidates,
  netFailures: record.netFailures.slice(0, 5),
  pageErrors: record.pageErrors.slice(0, 3),
  notes: record.notes,
  credentialStored: false,
}
// C6：按轮次落盘，互不覆盖；候选快照单独成文件，便于回溯。
fs.writeFileSync(path.join(realDir, `summary-round${ROUND}.json`), JSON.stringify(summary, null, 2))
fs.writeFileSync(path.join(realDir, `candidates-round${ROUND}.json`), JSON.stringify(record.candidates, null, 2))
console.log('REAL SUMMARY', JSON.stringify({ round: ROUND, parseOk: summary.parseOk, candidates: summary.candidateCount, elapsedMs: summary.elapsedMs, outcomes: summary.outcomes, cards: `${record.cardCountBefore}→${record.cardCountAfter}` }))
