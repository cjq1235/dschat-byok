// R2 真实模型回归（deepseek-flash，OpenAI 兼容）：真实走 UI「生成教学图解」→ 机器+AI 审查 →
// 自然发生打回则自动修订 → 放行落库。统计首轮通过率 / 总轮次 / 耗时 / AI 评分；脱敏落盘最终 SVG。
// 凭据仅由进程环境变量 DEEPSEEK_API_KEY 注入，不打印、不落盘到代码/文档/git、不入截图。
// 运行：source ~/.deepseek_env && node work/r2-real-model.mjs
import fs from 'node:fs'
import path from 'node:path'
import { createRequire } from 'node:module'
import { startStaticServer, DEFAULT_DIST, PLAYWRIGHT_PATH, CHROMIUM_PATH } from './_lib.mjs'

const here = path.dirname(new URL(import.meta.url).pathname)
const evidenceDir = path.join(here, 'r2-evidence')
const realDir = path.join(evidenceDir, 'real-samples')
const shotsDir = path.join(evidenceDir, 'shots')
fs.mkdirSync(realDir, { recursive: true })
fs.mkdirSync(shotsDir, { recursive: true })

const require = createRequire(path.join(PLAYWRIGHT_PATH, 'package.json'))
const { chromium } = require('playwright')

const API_KEY = process.env.DEEPSEEK_API_KEY || ''
if (!API_KEY) {
  console.error('缺少 DEEPSEEK_API_KEY（先 source ~/.deepseek_env）')
  process.exit(1)
}
const BASE = 'https://api.deepseek.com'
const MODEL = 'deepseek-flash'

const ALL_SAMPLES = [
  {
    id: '1-meteo',
    question: '画一张说明冷锋与暖锋差异以及锋面气旋形成过程的教学图。',
    answer: '冷锋是冷气团主动推进、推动暖气团抬升，雨区较窄、降温明显；暖锋是暖气团沿冷气团徐徐爬升，多连续性降水；冷暖气团在低压中心周围交汇形成锋面气旋。',
  },
  {
    id: '2-math',
    question: '画一张相似三角形判定与对应边成比例的教学图。',
    answer: '两组对应角分别相等的两个三角形相似；相似三角形的对应角相等、对应边成比例，周长比等于相似比，面积比等于相似比的平方。',
  },
  {
    id: '3-phys',
    question: '画一张斜面上物块受力分解的教学图。',
    answer: '斜面上静止的物块受重力、斜面支持力和静摩擦力；重力可分解为沿斜面向下的下滑分量和垂直压向斜面的分量，支持力与垂直分量平衡。',
  },
]
const ONLY = process.env.R2_ONLY ? process.env.R2_ONLY.split(',') : null
const SAMPLES = ONLY ? ALL_SAMPLES.filter((s) => ONLY.includes(s.id)) : ALL_SAMPLES
const DEADLINE_MS = Number(process.env.R2_DEADLINE_MS || 90000)

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

async function seedSession(page, sample, priorSvg = null) {
  await page.evaluate(({ sample, priorSvg }) => new Promise((res, rej) => {
    const req = indexedDB.open('chat-demo', 12)
    req.onsuccess = () => {
      const svgIllustration = priorSvg ? { status: 'done', svg: priorSvg, generatedAt: Date.now(), reviewMeta: { attempts: 1, score: 0.9 } } : undefined
      const db = req.result
      const session = {
        id: 'sess-real',
        title: `真实回归 ${sample.id}`,
        createdAt: Date.now(),
        updatedAt: Date.now(),
        rootMessageId: 'q-a',
        messages: [
          { id: 'q-a', role: 'user', content: sample.question, files: [], createdAt: Date.now(), parentId: null, selectedChildId: 'r-a' },
          { id: 'r-a', role: 'assistant', createdAt: Date.now(), model: null, thinking: false, search: false, prefix: true, status: 'done', blocks: [{ type: 'text', text: sample.answer }], stopReason: null, parentId: 'q-a', svgIllustration },
        ],
      }
      const tx = db.transaction('sessions', 'readwrite')
      tx.objectStore('sessions').put(session)
      const t2 = db.transaction('sessionSummaries', 'readwrite')
      t2.objectStore('sessionSummaries').put({ id: 'sess-real', title: `真实回归 ${sample.id}`, createdAt: Date.now(), updatedAt: Date.now(), fileIds: [] })
      tx.oncomplete = () => res()
      t2.oncomplete = () => res()
    }
    req.onerror = () => rej(req.error)
  }), { sample, priorSvg })
}

async function readFinal(page) {
  return page.evaluate(async () => {
    const open = () => new Promise((resolve, reject) => {
      const req = indexedDB.open('chat-demo', 12)
      req.onsuccess = () => resolve(req.result)
      req.onerror = () => reject(req.error)
    })
    const db = await open()
    const all = (store) => new Promise((resolve, reject) => {
      const tx = db.transaction(store)
      const r = tx.objectStore(store).getAll()
      r.onsuccess = () => resolve(r.result)
      r.onerror = () => reject(r.error)
    })
    const sessions = await all('sessions')
    db.close()
    const msg = sessions[0]?.messages.find((m) => m.role === 'assistant')
    const debug = window.__svgJobs?.peekDebug?.('r-a') ?? null
    return { illustration: msg?.svgIllustration ?? null, debug }
  })
}

const staticServer = await startStaticServer(DEFAULT_DIST)
const browser = await chromium.launch({
  executablePath: CHROMIUM_PATH,
  headless: true,
  args: ['--no-sandbox', '--disable-dev-shm-usage'],
})

const results = []
try {
  for (const sample of SAMPLES) {
    const context = await browser.newContext({ viewport: { width: 390, height: 844 } })
    const page = await context.newPage()
    const netFail = []
    page.on('requestfailed', (r) => netFail.push(`${r.url()} ${r.failure()?.errorText ?? ''}`))
    const pageErrors = []
    page.on('pageerror', (e) => pageErrors.push(e.message))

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

    await page.goto(`http://127.0.0.1:${staticServer.port}/index.html?svgE2e=1`, { waitUntil: 'load' })
    await sleep(300)
    await seedSession(page, sample)
    await page.reload({ waitUntil: 'load' })
    await sleep(300)

    const menu = page.locator('button[aria-label="打开边栏"]')
    if ((await menu.count()) > 0 && (await menu.first().isVisible().catch(() => false))) {
      await menu.first().click()
      await sleep(200)
    }
    await page.locator('[class*="item-"]', { hasText: `真实回归 ${sample.id}` }).first().click()
    await sleep(300)

    const t0 = Date.now()
    await page.locator('button[aria-label="生成教学图解（SVG）"]').first().click()

    let snap = null
    const deadline = Date.now() + DEADLINE_MS
    while (Date.now() < deadline) {
      snap = await page.evaluate(() => {
        const j = window.__svgJobs
        const s = j ? j.getSnapshot('r-a') : null
        return s ? { status: s.status, reason: s.reason, genAttempt: s.genAttempt, reviewAttempt: s.reviewAttemptForCurrentDraft } : null
      })
      if (snap && (snap.status === 'done' || snap.status === 'failed')) break
      await sleep(500)
    }
    const elapsedMs = Date.now() - t0
    await sleep(300)
    const final = await readFinal(page)
    const illustration = final?.illustration ?? null

    const record = {
      id: sample.id,
      question: sample.question,
      status: snap?.status ?? 'timeout',
      reason: snap?.reason ?? null,
      elapsedMs,
      genAttempts: snap?.genAttempt ?? null,
      reviewAttempts: illustration?.reviewMeta?.attempts ?? snap?.reviewAttempt ?? null,
      score: illustration?.reviewMeta?.score ?? null,
      firstPass: (illustration?.reviewMeta?.attempts ?? 1) === 1 && snap?.status === 'done',
      reviewIssues: final?.debug?.draftIssues ?? null,
      netFailures: netFail.slice(0, 5),
      pageErrors: pageErrors.slice(0, 3),
      svgSaved: false,
    }

    if (illustration?.svg && illustration.status === 'done') {
      const svgFile = path.join(realDir, `${sample.id}.svg`)
      fs.writeFileSync(svgFile, illustration.svg)
      record.svgSaved = true
      await page.screenshot({ path: path.join( shotsDir, `real-${sample.id}-390.png`) })
    } else {
      if (final?.debug?.draft) fs.writeFileSync(path.join(realDir, `${sample.id}-draft.svg`), final.debug.draft)
      await page.screenshot({ path: path.join(shotsDir, `real-${sample.id}-failed-390.png`) })
    }

    // 宽视口：重进会话恢复后截图。失败样本草稿不落盘、重载后无在途 job，持久化记录仅单按钮，
    // 宽视口失败占位（保留草稿两按钮）由假流探针 shot-failure-actions-1280.png 佐证，这里不再拍空卡片。
    await context.close()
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
    }, { keys: { locale: 'chat-demo:locale', provider: 'chat-demo:provider', openaiKey: 'chat-demo:api-key-openai', openaiBase: 'chat-demo:openai-base-url', openaiModel: 'chat-demo:openai-model' }, base: BASE, model: MODEL, key: API_KEY })
    await pageW.goto(`http://127.0.0.1:${staticServer.port}/index.html?svgE2e=1`, { waitUntil: 'load' })
    await sleep(300)
    await seedSession(pageW, sample, illustration?.svg ?? null)
    await pageW.reload({ waitUntil: 'load' })
    await sleep(300)
    const menuW = pageW.locator('button[aria-label="打开边栏"]')
    if ((await menuW.count()) > 0 && (await menuW.first().isVisible().catch(() => false))) {
      await menuW.first().click()
      await sleep(200)
    }
    await pageW.locator('[class*="item-"]', { hasText: `真实回归 ${sample.id}` }).first().click()
    await sleep(400)
    if (illustration?.svg && illustration.status === 'done') {
      await pageW.screenshot({ path: path.join(shotsDir, `real-${sample.id}-1280.png`) })
    }
    await ctxWide.close()

    results.push(record)
    console.log('REAL', sample.id, JSON.stringify({ status: record.status, reason: record.reason, elapsedMs, reviewAttempts: record.reviewAttempts, score: record.score, firstPass: record.firstPass }))
  }

  const summaryPath = path.join(realDir, 'summary.json')
  let merged = []
  if (fs.existsSync(summaryPath)) {
    try { merged = JSON.parse(fs.readFileSync(summaryPath, 'utf8')).samples || [] } catch { merged = [] }
  }
  const byId = new Map(merged.map((r) => [r.id, r]))
  for (const r of results) byId.set(r.id, r)
  const samples = ALL_SAMPLES.map((s) => byId.get(s.id)).filter(Boolean)
  const done = samples.filter((r) => r.status === 'done')
  const summary = {
    model: MODEL,
    base: BASE,
    total: samples.length,
    done: done.length,
    firstPassCount: samples.filter((r) => r.firstPass).length,
    firstPassRate: samples.length ? Number((samples.filter((r) => r.firstPass).length / samples.length).toFixed(2)) : null,
    totalElapsedMs: samples.reduce((a, r) => a + r.elapsedMs, 0),
    samples,
    note: '凭据未记录；SVG 为模型输出教学图解，不含用户隐私。',
  }
  fs.writeFileSync(summaryPath, JSON.stringify(summary, null, 2))
  console.log('SUMMARY', JSON.stringify({ done: summary.done, firstPass: summary.firstPassCount, rate: summary.firstPassRate }))
} catch (error) {
  console.error('真实回归异常', String(error && error.stack ? error.stack : error))
  process.exitCode = 1
} finally {
  await browser.close()
  staticServer.server.close()
}
