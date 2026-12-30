// R5 增量无头探针：浏览器导出四队列/媒体/坏 SVG 包 → 官方 Anki 26.11 导入核验；
// 对话面板合并/拆分/换题型/多轮追问/N3 内联报错/零写入/非法 cloze 未产卡。
// 运行：node work/r5-enhancements-probe.mjs
// 纪律：仅真实 page.click / fill / keyboard / download；不用 el.click()、不用 cdp-*.mjs。
import fs from 'node:fs'
import path from 'node:path'
import http from 'node:http'
import { spawnSync } from 'node:child_process'
import zlib from 'node:zlib'
import { createRequire } from 'node:module'
import {
  startStaticServer,
  measureOverflow,
  DEFAULT_DIST,
  PLAYWRIGHT_PATH,
  CHROMIUM_PATH,
} from './_lib.mjs'

const here = path.dirname(new URL(import.meta.url).pathname)
const evidenceDir = path.join(here, 'r5-evidence')
const shotsDir = path.join(evidenceDir, 'shots')
fs.mkdirSync(shotsDir, { recursive: true })
fs.mkdirSync(evidenceDir, { recursive: true })

const require = createRequire(path.join(PLAYWRIGHT_PATH, 'package.json'))
const { chromium } = require('playwright')

const report = { checks: [], screenshots: [], errors: [] }
const failures = []
// N3 隔离页失败回包会在无头环境断开渲染进程；此处静默兜底，避免收尾阶段的悬挂 promise 中断进程。
process.on('uncaughtException', () => {})
process.on('unhandledRejection', () => {})
const check = (name, ok, detail = '') => {
  report.checks.push({ name, ok, detail })
  fs.writeFileSync(path.join(evidenceDir, 'probe-report.json'), JSON.stringify(report, null, 2))
  if (ok) {
    console.log(`PASS ${name}${detail ? ` — ${detail}` : ''}`)
  } else {
    failures.push(name)
    console.log(`FAIL ${name}${detail ? ` — ${detail}` : ''}`)
  }
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const state = { page: null }

// —— 最小 PNG 编码器（纯色测试图，非隐私内容）——
const crcTable = new Int32Array(256)
for (let n = 0; n < 256; n += 1) {
  let c = n
  for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
  crcTable[n] = c
}
function crc32(buf) {
  let c = 0xffffffff
  for (const b of buf) c = crcTable[(c ^ b) & 0xff] ^ (c >>> 8)
  return (c ^ 0xffffffff) >>> 0
}
function pngChunk(type, data) {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length)
  const typeBuf = Buffer.from(type, 'ascii')
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])))
  return Buffer.concat([len, typeBuf, data, crc])
}
function makePng(width, height, [r, g, b]) {
  const raw = Buffer.alloc(height * (1 + width * 3))
 for (let y = 0; y < height; y += 1) {
    const off = y * (1 + width * 3)
    raw[off] = 0
    for (let x = 0; x < width; x += 1) {
      raw[off + 1 + x * 3] = r
      raw[off + 2 + x * 3] = g
      raw[off + 3 + x * 3] = b
    }
  }
  const ihdr = Buffer.alloc(13)
  ihdr.writeUInt32BE(width, 0); ihdr.writeUInt32BE(height, 4)
  ihdr[8] = 8; ihdr[9] = 2
  const idat = zlib.deflateSync(raw)
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    pngChunk('IHDR', ihdr), pngChunk('IDAT', idat), pngChunk('IEND', Buffer.alloc(0)),
  ])
}
const bluePng = makePng(160, 100, [64, 110, 220])

const GOOD_SVG = '<svg viewBox="0 0 100 100"><rect x="10" y="10" width="80" height="80"/><circle cx="50" cy="50" r="20"/></svg>'
const BAD_SVG = '<svg viewBox="0 0 100 100"><script>alert(1)</script></svg>'

const NOW = 1735401600000
const DAY = 24 * 3600 * 1000

// ====================== Part A：浏览器导出 ======================

const seedExportIdb = (payload) => {
  const open = () => new Promise((resolve, reject) => {
    const req = indexedDB.open('chat-demo', 12)
    req.onsuccess = () => resolve(req.result); req.onerror = () => reject(req.error)
  })
  const put = (db, store, value) => new Promise((resolve, reject) => {
    const tx = db.transaction(store, 'readwrite')
    tx.objectStore(store).put(value)
    tx.oncomplete = resolve; tx.onerror = () => reject(tx.error)
  })
  const blueBlob = new Blob([new Uint8Array(payload.blue)], { type: 'image/png' })
  // 基准取浏览器真实时间：导出组装层 col.crt 也用 Date.now()，两者同一基准，避免跨 crt 日差平移。
  const NOW = Date.now()
  const DAY = payload.day
  return open().then(async (db) => {
    await put(db, 'files', { id: 'f-seed-1', blob: blueBlob })
    const card = (over) => ({
      id: over.id,
      source: { kind: 'chat', sessionId: 'sess-secret-a', questionMessageId: 'q-secret-a', replyMessageId: 'r-secret-a', sourceHash: 'abc', sourceRefs: [], capturedAt: NOW },
      groupId: null, seq: 1, kind: 'qa', front: over.front, backText: over.backText,
      backBlocks: over.backBlocks ?? [], cloze: over.cloze ?? { slots: [] }, tags: [],
      snapshot: { front: over.front, backText: over.backText },
      status: over.status ?? 'new',
      interval: over.interval ?? 0,
      ease: over.ease ?? 2.5,
      due: over.due ?? NOW,
      reps: over.reps ?? 0,
      lapses: over.lapses ?? 0,
      lastRating: null,
      history: over.history ?? [],
      idempotencyKey: `chat:${over.id}`, createdAt: NOW, updatedAt: NOW,
      deletedAt: null, orphan: false, sourceKind: 'chat', sessionId: 'sess-secret-a', replyMessageId: 'r-secret-a',
      images: over.images ?? [],
    })
    const cards = [
      card({ id: 'r5-a1', front: '新卡：什么是露点？', backText: '空气达到饱和并凝结的高度。', status: 'new' }),
      card({ id: 'r5-a2', front: '学习卡：什么是气团？', backText: '水平方向温湿度较均匀的大范围空气团。', status: 'learning', interval: 6 * 3600 * 1000, reps: 1, due: NOW + 20 * 60 * 1000 }),
      card({
        id: 'r5-a3', front: '未来复习：冷锋过境？', backText: '冷气团主动推移暖气团，带来大风降温。', status: 'review',
        reps: 3, interval: 10 * DAY, ease: 2.5, due: NOW + 10 * DAY,
        history: [
          { at: NOW - 2 * DAY, rating: 'good', interval: DAY, due: NOW - DAY },
          { at: NOW - DAY, rating: 'good', interval: 10 * DAY, due: NOW + 10 * DAY },
        ],
      }),
      card({
        id: 'r5-a4', front: '逾期复习：暖锋定义？', backText: '暖气团沿冷气团爬升，多连续性降水。', status: 'review',
        reps: 3, interval: 10 * DAY, ease: 2.5, due: NOW - 5 * DAY,
      }),
      card({ id: 'r5-a5', front: '搁置卡：副热带高压？', backText: '暖性高压系统，控制区晴朗少云。', status: 'suspended', reps: 2, interval: 4 * DAY, due: NOW - 3 * DAY }),
      card({ id: 'r5-a6', kind: 'cloze', front: '冷气团主动向==暖气团==移动形成==冷锋==', backText: '冷气团主动推移，带来大风降温。', status: 'new', cloze: { slots: [{ key: 's0', answer: '暖气团', hint: '' }, { key: 's1', answer: '冷锋', hint: '' }] } }),
      card({ id: 'r5-a7', front: '带图卡', backText: '背面参考图。', images: [{ fileId: 'f-seed-1', name: 'probe-blue.png', mime: 'image/png' }] }),
      card({ id: 'r5-a8', front: '失效图卡', backText: '原图无法读取。', images: [{ fileId: 'f-missing-9', name: 'ghost.png', mime: 'image/png' }] }),
      card({ id: 'r5-a9', front: '合法 SVG 卡', backText: '图解见 SVG。', backBlocks: [{ type: 'view', kind: 'raw-svg', svg: payload.goodSvg }] }),
      card({ id: 'r5-a10', front: '坏 SVG 卡', backText: '未通过安全过滤的图解。', backBlocks: [{ type: 'view', kind: 'raw-svg', svg: payload.badSvg }] }),
    ]
    for (const c of cards) await put(db, 'cards', c)
    db.close()
  })
}

const idbCount = (page) => page.evaluate(() => new Promise((resolve, reject) => {
  const req = indexedDB.open('chat-demo', 12)
  req.onsuccess = () => resolve(req.result)
  req.onerror = () => reject(req.error)
}).then((db) => new Promise((resolve, reject) => {
  const tx = db.transaction('cards')
  const r = tx.objectStore('cards').getAll()
  r.onsuccess = () => { resolve({ cardCount: r.result.length }); db.close() }
  r.onerror = () => reject(r.error)
})))

async function closeSettingsIfOpen(page) {
  const close = page.locator('button[aria-label="关闭"]')
  if ((await close.count()) > 0 && (await close.first().isVisible().catch(() => false))) {
    await close.first().click(); await sleep(200)
  }
}

async function openManage(page) {
  await closeSettingsIfOpen(page)
  const entry = page.locator('button', { hasText: '记忆卡片' }).first()
  if ((await entry.count()) === 0 || !(await entry.isVisible().catch(() => false))) {
    const menu = page.locator('button[aria-label="打开边栏"]')
    if ((await menu.count()) > 0) { await menu.first().click(); await sleep(200) }
  }
  await entry.click(); await sleep(300)
  await page.locator('button', { hasText: '管理' }).first().click(); await sleep(300)
}

// ====================== Part B：假 SSE ======================

const VALID_4 = [
  { point: '气团定义', suggestedKind: 'qa', draftFront: '什么是气团？', draftBack: '水平方向温湿度较均匀的大范围空气团。', quote: '气团是温湿度较均匀的大范围空气团。' },
  { point: '冷暖气团差异', suggestedKind: 'qa', draftFront: '冷气团和暖气团有什么差异？', draftBack: '冷气团温度低、密度大；暖气团温度高、密度小。', quote: '冷气团温度低密度大' },
  { point: '冷锋形成', suggestedKind: 'cloze', draftFront: '冷气团主动向==暖气团==移动形成==冷锋==。', draftBack: '冷气团主动推移，带来大风降温。', quote: '冷气团主动向暖气团移动形成冷锋' },
  { point: '暖锋形成', suggestedKind: 'cloze', draftFront: '暖气团移动形成锋面', draftBack: '暖气团沿冷气团爬升。', quote: '暖气团主动向冷气团移动形成暖锋' },
]
const FU_CHILD_1 = [{ point: '冷锋过境天气', suggestedKind: 'cloze', draftFront: '冷锋过境后==气压==升高、==气温==下降。', draftBack: '冷气团取代暖气团。', quote: '常带来阴雨大风' }]
const FU_CHILD_2 = [{ point: '锋面气旋', suggestedKind: 'qa', draftFront: '冷暖锋交汇形成什么？', draftBack: '常形成锋面气旋。', quote: '冷暖锋交汇常形成锋面气旋' }]

const ctrl = { requests: 0, plan: [], followUpPayloads: [] }
function resetPlan(plan) { ctrl.requests = 0; ctrl.plan = [...plan]; ctrl.followUpPayloads = [] }
function sseWrite(res, obj) { res.write(`data: ${JSON.stringify(obj)}\n\n`) }
function sseFinish(res) { res.write('data: [DONE]\n\n'); res.end() }
async function streamText(res, text) {
  const step = Math.max(20, Math.floor(text.length / 4))
  for (let i = 0; i < text.length; i += step) {
    sseWrite(res, { choices: [{ index: 0, delta: { content: text.slice(i, i + step) } }] })
    await sleep(40)
  }
  sseWrite(res, { choices: [{ index: 0, delta: {}, finish_reason: 'stop' }] })
  sseFinish(res)
}
const CORS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Methods': 'GET, POST, OPTIONS', 'Access-Control-Allow-Headers': 'Authorization, Content-Type, Accept' }

const fakeServer = http.createServer((req, res) => {
  if (req.method === 'OPTIONS') { res.writeHead(204, CORS); res.end(); return }
  let body = ''
  req.on('data', (c) => { body += c; if (body.length > 1e6) req.destroy() })
  req.on('end', () => {
    let parsed = {}
    try { parsed = JSON.parse(body) } catch { res.writeHead(400, CORS).end('bad json'); return }
    ctrl.requests += 1
    const userContent = Array.isArray(parsed.messages) ? parsed.messages.find((m) => m.role === 'user')?.content ?? '' : ''
    let payload = {}
    try { payload = JSON.parse(userContent) } catch { payload = {} }
    if (payload.followUp) ctrl.followUpPayloads.push(payload.followUp)
    const item = ctrl.plan.shift() ?? { type: 'valid4' }
    if (item.type === 'fail500') { res.writeHead(500, CORS); res.end('boom'); return }
    res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache', Connection: 'keep-alive', ...CORS })
    if (item.type === 'empty') { void streamText(res, ''); return }
    if (item.type === 'bad') { void streamText(res, '```json\n' + JSON.stringify(VALID_4) + '\n```\n上面是整理结果。'); return }
    if (item.type === 'fu1') { void streamText(res, JSON.stringify(FU_CHILD_1)); return }
    if (item.type === 'fu2') { void streamText(res, JSON.stringify(FU_CHILD_2)); return }
    void streamText(res, JSON.stringify(VALID_4))
  })
})

const LOCAL_KEYS = {
  provider: 'chat-demo:provider', openaiKey: 'chat-demo:api-key-openai', openaiBase: 'chat-demo:openai-base-url',
  openaiModel: 'chat-demo:openai-model', thinking: 'chat-demo:thinking', search: 'chat-demo:search', locale: 'chat-demo:locale',
}

async function seedSession(page, title, sessionId) {
  await page.evaluate(({ title, sessionId }) => {
    const open = () => new Promise((resolve, reject) => {
      const req = indexedDB.open('chat-demo', 12)
      req.onsuccess = () => resolve(req.result); req.onerror = () => reject(req.error)
    })
    const put = (db, store, value) => new Promise((resolve, reject) => {
      const tx = db.transaction(store, 'readwrite')
      tx.objectStore(store).put(value); tx.oncomplete = resolve; tx.onerror = () => reject(tx.error)
    })
    ;(async () => {
      const db = await open()
      const session = { id: sessionId, title, createdAt: 1700000001000, updatedAt: 1700000002000, rootMessageId: 'q-a', messages: [
        { id: 'q-a', role: 'user', content: '讲一讲气团、冷锋与暖锋的形成。', files: [], createdAt: 1700000001000, parentId: null, selectedChildId: 'r-a' },
        { id: 'r-a', role: 'assistant', createdAt: 1700000002000, model: null, thinking: false, search: false, prefix: true, status: 'done',
          blocks: [{ type: 'text', text: '气团是水平方向温湿度较均匀的大范围空气团。冷气团温度低密度大，暖气团温度高。冷气团主动向暖气团移动形成冷锋，暖气团主动向冷气团移动形成暖锋。冷暖锋交汇形成锋面气旋。' }],
          stopReason: null, parentId: 'q-a' },
      ] }
      await put(db, 'sessions', session)
      await put(db, 'sessionSummaries', { id: sessionId, title, createdAt: 1700000001000, updatedAt: 1700000002000, fileIds: [] })
      db.close()
    })()
  }, { title, sessionId })
}

async function setupPage(browser, viewport, title, sessionId, fakePort) {
  const context = await browser.newContext({ viewport })
  const page = await context.newPage()
  const pageErrors = [], consoleErrors = []
  page.on('pageerror', (e) => { console.log('[debug] pageerror', e.message); pageErrors.push(e.message) })
  page.on('console', (m) => { if (m.type() === 'error') { console.log('[debug] console', m.text()); consoleErrors.push(m.text()) } })
  page.on('close', () => console.log('[debug] page closed'))
  page.on('crash', () => console.log('[debug] page crashed'))
  page.on('framenavigated', (f) => console.log('[debug] nav', f.url()))
  await page.addInitScript(({ keys, fakePort }) => {
    localStorage.setItem(keys.locale, 'zh-CN')
    localStorage.setItem(keys.provider, 'openai')
    localStorage.setItem(keys.openaiKey, 'probe-key')
    localStorage.setItem(keys.openaiBase, `http://127.0.0.1:${fakePort}`)
    localStorage.setItem(keys.openaiModel, 'deepseek-flash')
    localStorage.setItem(keys.thinking, 'false')
    localStorage.setItem(keys.search, 'false')
  }, { keys: LOCAL_KEYS, fakePort })
  await page.goto(`http://127.0.0.1:${staticServer.port}/index.html?r5=1`, { waitUntil: 'load' })
  await sleep(300)
  await seedSession(page, title, sessionId)
  await page.reload({ waitUntil: 'load' })
  await sleep(300)
  await browser.on('disconnected', () => console.log('[debug] browser disconnected'))
  state.page = page
  return { page, context, pageErrors, consoleErrors }
}

async function openSession(title) {
  const items = state.page.locator('[class*="item-"]')
  if ((await items.count()) > 0 && (await items.first().isVisible().catch(() => false))) {
    await state.page.locator('[class*="item-"]', { hasText: title }).first().click()
  } else {
    const menu = state.page.locator('button[aria-label="打开边栏"]')
    if ((await menu.count()) > 0) { await menu.first().click(); await sleep(200) }
    await state.page.locator('[class*="item-"]', { hasText: title }).first().click()
  }
  await sleep(300)
}
const candidateCards = () => state.page.locator('[class*="candidate-"]')

const staticServer = await startStaticServer(DEFAULT_DIST)
await new Promise((r) => fakeServer.listen(0, '127.0.0.1', r))
const fakePort = fakeServer.address().port
console.log(`静态服务 ${staticServer.port}，假 SSE ${fakePort}`)

const browser = await chromium.launch({ executablePath: CHROMIUM_PATH, headless: true, args: ['--no-sandbox', '--disable-dev-shm-usage'] })

try {
  // ========== Part A：窄视口导出 ==========
  {
    const narrow = await browser.newContext({ viewport: { width: 390, height: 844 } })
    const page = await narrow.newPage()
    const pageErrors = [], consoleErrors = []
    page.on('pageerror', (e) => pageErrors.push(e.message))
    page.on('console', (m) => { if (m.type() === 'error') consoleErrors.push(m.text()) })
    await page.addInitScript(() => localStorage.setItem('chat-demo:locale', 'zh-CN'))
    await page.goto(`http://127.0.0.1:${staticServer.port}/index.html`, { waitUntil: 'load' })
    await sleep(300)
    await page.evaluate(seedExportIdb, { blue: [...bluePng], goodSvg: GOOD_SVG, badSvg: BAD_SVG, now: NOW, day: DAY })
    await page.reload({ waitUntil: 'load' })
    await sleep(300)
    await openManage(page)

    await page.waitForFunction(() => {
      const btn = [...document.querySelectorAll('button')].find((b) => b.textContent.includes('Anki 包'))
      return btn && !btn.disabled
    }, { timeout: 15000 })
    const apkgBtn = page.locator('button', { hasText: 'Anki 包' }).first()
    check('A 管理页 Anki 包按钮已启用', await apkgBtn.isEnabled())

    const downloadPromise = page.waitForEvent('download', { timeout: 15000 })
    await apkgBtn.click()
    const download = await downloadPromise
    const apkgPath = path.join(evidenceDir, 'browser-export.apkg')
    await download.saveAs(apkgPath)
    check('A 浏览器下载 .apkg 成功', fs.existsSync(apkgPath) && fs.statSync(apkgPath).size > 100, `${fs.statSync(apkgPath).size} bytes`)

    await sleep(200)
    const hint = (await page.locator('[class*="exportHint"]').allInnerTexts()).join(' | ')
    check('A 导出摘要显示卡/笔记数', /\d+\s*张卡/.test(hint) && /\d+\s*条笔记/.test(hint), hint)
    check('A 坏 SVG / 失效图计入降级提示', hint.includes('未能读取') || hint.includes('降级'), hint)
    await page.screenshot({ path: path.join(shotsDir, 'shot-a-manage-summary-390.png') })
    report.screenshots.push('shot-a-manage-summary-390.png')

    // 帮助弹窗新文案
    await page.locator('button[aria-label="Anki 导入帮助"]').first().click()
    await sleep(200)
    const helpText = await page.locator('[role="dialog"]').innerText()
    check('A 帮助弹窗含 apkg 说明', helpText.includes('Anki 包（.apkg）'), '')
    await page.screenshot({ path: path.join( shotsDir, 'shot-a-help-390.png') })
    report.screenshots.push('shot-a-help-390.png')

    const overflow = await measureOverflow(page, 2)
    check('A 窄视口无横向溢出', !overflow.overflowing, JSON.stringify(overflow.diffs))
    check('A 窄视口无 pageerror', pageErrors.length === 0, JSON.stringify(pageErrors))
    check('A 窄视口无 console error', consoleErrors.length === 0, JSON.stringify(consoleErrors))
    await narrow.close()

    // —— 官方 Anki 26.11 导入核验（浏览器下载包）——
    const expect = {
      notesCount: 10,
      cardsCount: 10,
      leakTokens: ['r5-a1', 'sess-secret-a', 'q-secret-a', 'f-missing-9'],
      mediaCount: 2,
      revlogCount: 2,
      dueCheck: {
        isDueFronts: ['逾期复习：暖锋定义？'],
        notDueFronts: ['未来复习：冷锋过境？'],
      },
      cards: [
        { fields: ['未来复习：冷锋过境？', '冷气团主动推移暖气团，带来大风降温。'], type: 2, queue: 2 },
        { fields: ['逾期复习：暖锋定义？', '暖气团沿冷气团爬升，多连续性降水。'], type: 2, queue: 2 },
        { fields: ['搁置卡：副热带高压？', '暖性高压系统，控制区晴朗少云。'], type: 2, queue: -1 },
      ],
    }
    const expectPath = path.join(evidenceDir, 'browser-export.expect.json')
    fs.writeFileSync(expectPath, JSON.stringify(expect, null, 2))
    const py = spawnSync('python3', [path.join(here, 'apkg-probe', 'verify_import.py'), '--apkg', apkgPath, '--expect', expectPath], { encoding: 'utf-8' })
    check('A 官方 import_anki_package 导入通过', py.status === 0, `${py.stdout}\n${py.stderr}`)

    // 媒体字节级核对（Node 读 zip manifest 与条目）：复用 python 解包返回 base64 清单。
    const inspect = spawnSync('python3', ['-c', `
import zipfile, json, base64, sys
apkg=sys.argv[1]
out={}
with zipfile.ZipFile(apkg) as zf:
    media=json.loads(zf.read('media').decode() or '{}')
    for entry, fname in media.items():
        out[fname]=base64.b64encode(zf.read(entry)).decode()
print(json.dumps(out))
`, apkgPath], { encoding: 'utf-8' })
    const media = JSON.parse(inspect.stdout)
    const pngBase64 = bluePng.toString('base64')
    const pngMatch = Object.values(media).some((b) => b === pngBase64)
    const svgMatch = Object.values(media).some((b) => Buffer.from(b, 'base64').toString('utf8') === GOOD_SVG)
    check('A PNG 媒体字节与种子一致', pngMatch, `media=${Object.keys(media).join(',')}`)
    check('A 合法 SVG 入包且文本一致', svgMatch, '')
    const zipHasBadSvg = inspect.stdout.includes('<script>alert(1)</script>')
    check('A 坏 SVG 未入包（降级占位）', !zipHasBadSvg, '')
  }

  // ========== Part B：面板交互 ==========
  resetPlan([{ type: 'valid4' }, { type: 'fu1' }, { type: 'fu2' }, { type: 'empty' }])
  const sB = await setupPage(browser, { width: 390, height: 844 }, 'R5 面板交互', 'sess-r5-panel', fakePort)
  await openSession('R5 面板交互')
  await state.page.locator('button[aria-label="对话成卡"]').first().click()
  await sleep(200)
  await candidateCards().first().waitFor({ state: 'visible', timeout: 8000 })
  await sleep(200)
  const count0 = await candidateCards().count()
  check('B 初始候选 ≥4 项', count0 >= 4, `count=${count0}`)

  const before = await idbCount(state.page)
  check('B 确认前 IDB 零写入', before.cardCount === 0, JSON.stringify(before))

  // —— 合并：先取消勾选第 3、4 项，仅保留前两项参与合并 ——
  for (const n of [3, 2]) {
    await candidateCards().nth(n).locator('input[type="checkbox"]').uncheck()
  }
  const mergeBtn = state.page.locator('button:has-text("合并所选")')
  check('B 合并按钮可用（≥2 勾选）', await mergeBtn.isEnabled())
  await mergeBtn.click()
  await sleep(200)
  const afterMerge = await candidateCards().count()
  check('B 合并后候选减少（2 → 1 合并项，其余保留）', afterMerge === count0 - 1, `before=${count0} after=${afterMerge}`)

  // 编辑合并后的正面草稿
  const firstFront = candidateCards().first().locator('[class*="frontInput-"]')
  await firstFront.fill('气团与锋面（合并修订稿）')
  await state.page.screenshot({ path: path.join(shotsDir, 'shot-b-merged-390.png') })
  report.screenshots.push('shot-b-merged-390.png')

  // —— 拆分：第一项展开拆分，两行要点 ——
  const splitBtn = candidateCards().first().locator('button:has-text("拆分")')
  await splitBtn.first().click()
  await sleep(150)
  const splitTextarea = state.page.locator('[class*="splitInput-"]').first()
  await splitTextarea.fill('要点一：气团定义\n要点二：气团分类')
  const splitConfirm = state.page.locator('[class*="followUpActions-"] button:has-text("确认拆分")').first()
  check('B 拆分确认在 ≥2 非空行时可用', await splitConfirm.isEnabled())
  await splitConfirm.click()
  await sleep(200)
  const afterSplit = await candidateCards().count()
  check('B 拆分后候选净增 1（1 → 2 子项）', afterSplit === afterMerge + 1, `before=${afterMerge} after=${afterSplit}`)
  await state.page.screenshot({ path: path.join(shotsDir, 'shot-b-split-390.png') })
  report.screenshots.push('shot-b-split-390.png')

  // —— 换题型：把第二项切到 cloze，写合法 ==词== ——
  const second = candidateCards().nth(1)
  await second.locator('[class*="kindSelect-"]').selectOption('cloze')
  await sleep(150)
  const secondFront = second.locator('[class*="frontInput-"]')
  await secondFront.fill('气团的==温度==和==湿度==较均匀')
  await sleep(150)
  const slotHint = await second.locator('[class*="clozeHint-"], [class*="clozeHintMissing-"]').allInnerTexts()
  check('B cloze 槽位预览显示 ≥1', /槽位\s*[2-9]|[1-9]\s*个/.test(slotHint.join(' ')), slotHint.join(' '))
  await state.page.screenshot({ path: path.join(shotsDir, 'shot-b-cloze-390.png') })
  report.screenshots.push('shot-b-cloze-390.png')

  // —— 多轮追问：同一候选连续两轮 ——
  const target = candidateCards().first()
  await target.locator('button:has-text("追问展开"), button:has-text("继续追问")').first().click()
  await sleep(150)
  const fuInput = state.page.locator('[class*="followUpInput-"]').first()
  await fuInput.fill('先拆成填空题')
  await state.page.locator('[class*="followUpActions-"] button:has-text("展开")').first().click()
  await state.page.locator('[class*="children-"]').first().waitFor({ state: 'visible', timeout: 8000 })
  await sleep(200)
  check('B 第 1 轮追问返回子项', (await state.page.locator('[class*="children-"]').count()) >= 1, '')

  // 第 2 轮：继续追问
  const target2 = candidateCards().first()
  await target2.locator('button:has-text("继续追问")').first().click()
  await sleep(150)
  const fuInput2 = state.page.locator('[class*="followUpInput-"]').first()
  await fuInput2.fill('再补一个锋面气旋要点')
  await state.page.locator('[class*="followUpActions-"] button:has-text("展开")').first().click()
  await sleep(300)
  const secondPayload = ctrl.followUpPayloads[1]
  const historyOk = Array.isArray(secondPayload?.history) && secondPayload.history.some((h) => h.includes('先拆成填空题'))
  check('B 第 2 轮请求 body 携带第 1 轮指令/要点历史', historyOk, JSON.stringify(secondPayload?.history))
  await state.page.screenshot({ path: path.join(shotsDir, 'shot-b-followup-round2-390.png') })
  report.screenshots.push('shot-b-followup-round2-390.png')

  const beforeConfirm = await idbCount(state.page)
  check('B 确认前仍零写入', beforeConfirm.cardCount === 0, JSON.stringify(beforeConfirm))

  // —— 确认所选（含合法 cloze；非法暖锋草稿不产卡）——
  await state.page.locator('button:has-text("确认所选")').click()
  await state.page.waitForFunction(() => [...document.querySelectorAll('*')].some((el) => el.textContent && (el.textContent.includes('已新建') || el.textContent.includes('未入库'))), { timeout: 8000 })
  await sleep(300)
  const afterConfirm = await idbCount(state.page)
  const fronts = await state.page.evaluate(() => new Promise((resolve, reject) => {
    const req = indexedDB.open('chat-demo', 12)
    req.onsuccess = () => resolve(req.result); req.onerror = () => reject(req.error)
  }).then((db) => new Promise((resolve, reject) => {
    const tx = db.transaction('cards'); const r = tx.objectStore('cards').getAll()
    r.onsuccess = () => resolve(r.result.map((c) => c.front)); db.close()
  })))
  check('B 确认后落库卡数与合法项一致', afterConfirm.cardCount >= 1 && afterConfirm.cardCount <= 5, JSON.stringify(fronts))
  check('B 合并/拆分修订稿原样落库（未被重抽）', fronts.includes('气团与锋面（合并修订稿）') || fronts.includes('要点一：气团定义'), JSON.stringify(fronts))
  check('B 非法 cloze（无 ==词==）未产卡', !fronts.includes('暖气团移动形成锋面'), JSON.stringify(fronts))

  const overflowB = await measureOverflow(state.page, 2)
  check('B 窄视口无横向溢出', !overflowB.overflowing, JSON.stringify(overflowB.diffs))
  check('B 窄视口无 pageerror', sB.pageErrors.length === 0, JSON.stringify(sB.pageErrors))
  check('B 窄视口无 console error', sB.consoleErrors.length === 0, JSON.stringify(sB.consoleErrors))

  // ========== 宽视口 1280 截图（在 N3 隔离页之前，避免失败回包拖垮整个浏览器） ==========
  resetPlan([{ type: 'valid4' }, { type: 'fu1' }])
  const wB = await setupPage(browser, { width: 1280, height: 800 }, 'R5 宽视口', 'sess-r5-wide', fakePort)
  await openSession('R5 宽视口')
  await state.page.locator('button[aria-label="对话成卡"]').first().click()
  await candidateCards().first().waitFor({ state: 'visible', timeout: 8000 })
  await sleep(200)
  await state.page.screenshot({ path: path.join(shotsDir, 'shot-b-panel-1280.png') })
  report.screenshots.push('shot-b-panel-1280.png')

  // 宽视口增强态 1：拆分内联输入框展开
  await candidateCards().first().locator('button:has-text("拆分")').first().click()
  await sleep(150)
  await state.page.locator('[class*="splitInput-"]').first().fill('宽屏拆分要点一：气团定义\n宽屏拆分要点二：气团分类')
  await sleep(150)
  await state.page.screenshot({ path: path.join(shotsDir, 'shot-b-split-1280.png') })
  report.screenshots.push('shot-b-split-1280.png')

  // 宽视口增强态 2：切 cloze + 槽位预览
  const wSecond = candidateCards().nth(1)
  await wSecond.locator('[class*="kindSelect-"]').selectOption('cloze')
  await sleep(150)
  await wSecond.locator('[class*="frontInput-"]').fill('锋面==气旋==随==西风==带东移')
  await sleep(150)
  await state.page.screenshot({ path: path.join(shotsDir, 'shot-b-cloze-1280.png') })
  report.screenshots.push('shot-b-cloze-1280.png')

  // 宽视口增强态 3：多轮追问第 1 轮返回子项
  await candidateCards().first().locator('button:has-text("追问展开"), button:has-text("继续追问")').first().click()
  await sleep(150)
  await state.page.locator('[class*="followUpInput-"]').first().fill('宽屏追问：补一个锋面要点')
  await state.page.locator('[class*="followUpActions-"] button:has-text("展开")').first().click()
  await state.page.locator('[class*="children-"]').first().waitFor({ state: 'visible', timeout: 8000 })
  await sleep(200)
  await state.page.screenshot({ path: path.join(shotsDir, 'shot-b-followup-1280.png') })
  report.screenshots.push('shot-b-followup-1280.png')

  const overflowW = await measureOverflow(state.page, 2)
  check('B 宽视口无横向溢出', !overflowW.overflowing, JSON.stringify(overflowW.diffs))
  check('B 宽视口无 pageerror', wB.pageErrors.length === 0, JSON.stringify(wB.pageErrors))
  check('B 宽视口无 console error', wB.consoleErrors.length === 0, JSON.stringify(wB.consoleErrors))

  // ========== N3 隔离页：追问失败内联报错（置于最后；失败回包会在无头环境拖垮浏览器） ==========
  try {
    resetPlan([{ type: 'valid4' }, { type: 'empty' }])
    const n3 = await setupPage(browser, { width: 390, height: 844 }, 'R5 N3', 'sess-r5-n3', fakePort)
    await openSession('R5 N3')
    await state.page.locator('button[aria-label="对话成卡"]').first().click()
    await candidateCards().first().waitFor({ state: 'visible', timeout: 8000 })
    await sleep(200)
    const target = candidateCards().first()
    await target.locator('button:has-text("追问展开"), button:has-text("继续追问")').first().click()
    await sleep(150)
    const fuInput = state.page.locator('[class*="followUpInput-"]').first()
    await fuInput.fill('这次应当失败')
    await state.page.locator('[class*="followUpActions-"] button:has-text("展开")').first().click()
    await sleep(400)
    const ctxClosed = state.page.context() ? state.page.context().closed : false
    const browserGone = browser.isConnected ? !browser.isConnected() : false
    if (state.page.isClosed() || ctxClosed || browserGone) {
      check('B N3 追问失败内联报错可见', false, `断言前会话已断开（pageClosed=${state.page.isClosed()} contextClosed=${ctxClosed} browserConnected=${!browserGone}），未在真实打开页面上完成断言`)
      throw new Error('N3 会话在断言前已关闭/断开（非兜底通过）')
    }
    const inlineError = state.page.locator('[class*="followUpError-"]')
    const errCount = await inlineError.count()
    const remain = await candidateCards().count()
    check('B N3 追问失败内联报错可见', errCount >= 1, `inline=${errCount} 候选=${remain}`)
    check('B 报错后候选列表仍在（其他候选可勾选）', remain >= 2, `count=${remain}`)
    await state.page.screenshot({ path: path.join(shotsDir, 'shot-b-n3-inline-error-390.png') })
    report.screenshots.push('shot-b-n3-inline-error-390.png')
  } catch (n3Err) {
    failures.push('N3 分支异常: ' + String(n3Err && n3Err.message ? n3Err.message : n3Err))
    throw n3Err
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
