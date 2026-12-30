// R1 增量（F3 图片成卡）无头探针：真实 Chromium IndexedDB + 真实 UI 交互。
// 覆盖：图片消息渲染 → 手动成卡 → 复习 CardFace 图片渲染 → ZIP 导出/导入往返 →
//       删会话保留被卡引用的图 → 非引用图随会话清理（对照）。
// 运行：node work/r1-image-probe.mjs
// 环境变量：PLAYWRIGHT_PATH / CHROMIUM_PATH（沿用 _lib.mjs 默认值）。
// 纪律：仅真实 UI 点击/输入/上传；不用 el.click()、不用 evaluate 触发 DOM click。
import fs from 'node:fs'
import path from 'node:path'
import zlib from 'node:zlib'
import { createRequire } from 'node:module'
import { startStaticServer, measureOverflow, DEFAULT_DIST, PLAYWRIGHT_PATH, CHROMIUM_PATH } from './_lib.mjs'

const here = path.dirname(new URL(import.meta.url).pathname)
const evidenceDir = path.join(here, 'r1-evidence')
const shotsDir = path.join(evidenceDir, 'shots')
fs.mkdirSync(shotsDir, { recursive: true })

// —— 最小 PNG 编码器（纯色测试图，非隐私内容，不含真人照片）——
const crcTable = new Int32Array(256)
for (let n = 0; n < 256; n += 1) {
  let c = n
  for (let k = 0; k < 8; k += 1) {
    c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
  }
  crcTable[n] = c
}
function crc32(buf) {
  let c = 0xffffffff
  for (const b of buf) {
    c = crcTable[(c ^ b) & 0xff] ^ (c >>> 8)
  }
  return (c ^ 0xffffffff) >>> 0
}
function pngChunk(type, data) {
  const len = Buffer.alloc(4)
  len.writeUInt32BE(data.length)
  const typeBuf = Buffer.from(type, 'ascii')
  const crc = Buffer.alloc(4)
  crc.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])))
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
  ihdr.writeUInt32BE(width, 0)
  ihdr.writeUInt32BE(height, 4)
  ihdr[8] = 8 // bit depth
  ihdr[9] = 2 // color type RGB
  const idat = zlib.deflateSync(raw)
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', idat),
    pngChunk('IEND', Buffer.alloc(0)),
  ])
}

const bluePng = makePng(160, 100, [64, 110, 220])
const greenPng = makePng(160, 100, [70, 170, 90])

const SESSION_A = '图片问答 A'
const SESSION_B = '对照会话 B'

const seedIntoIdb = async ({ blue, green, titleA, titleB }) => {
  const open = () =>
    new Promise((resolve, reject) => {
      const req = indexedDB.open('chat-demo', 12)
      req.onsuccess = () => resolve(req.result)
      req.onerror = () => reject(req.error)
    })
  const db = await open()
  const put = (store, value) =>
    new Promise((resolve, reject) => {
      const tx = db.transaction(store, 'readwrite')
      tx.objectStore(store).put(value)
      tx.oncomplete = resolve
      tx.onerror = () => reject(tx.error)
    })
  const blueBlob = new Blob([new Uint8Array(blue)], { type: 'image/png' })
  const greenBlob = new Blob([new Uint8Array(green)], { type: 'image/png' })
  await put('files', { id: 'f1', blob: blueBlob })
  await put('files', { id: 'f2', blob: greenBlob })

  const sessionA = {
    id: 'sess-a',
    title: titleA,
    createdAt: 1700000001000,
    updatedAt: 1700000002000,
    rootMessageId: 'q-a',
    messages: [
      {
        id: 'q-a',
        role: 'user',
        content: '这是图片问题',
        files: [
          {
            id: 'f1',
            serverId: null,
            name: 'probe-blue.png',
            size: blue.length,
            isImage: true,
            mimeType: 'image/png',
          },
        ],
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
        blocks: [{ type: 'text', text: '这是图片答案。' }],
        stopReason: null,
        parentId: 'q-a',
      },
    ],
  }
  const sessionB = {
    id: 'sess-b',
    title: titleB,
    createdAt: 1700000003000,
    updatedAt: 1700000004000,
    rootMessageId: 'q-b',
    messages: [
      {
        id: 'q-b',
        role: 'user',
        content: '无图卡引用的对照问题',
        files: [
          {
            id: 'f2',
            serverId: null,
            name: 'probe-green.png',
            size: green.length,
            isImage: true,
            mimeType: 'image/png',
          },
        ],
        createdAt: 1700000003000,
        parentId: null,
        selectedChildId: 'r-b',
      },
      {
        id: 'r-b',
        role: 'assistant',
        createdAt: 1700000004000,
        model: null,
        thinking: false,
        search: false,
        prefix: true,
        status: 'done',
        blocks: [{ type: 'text', text: '对照答案。' }],
        stopReason: null,
        parentId: 'q-b',
      },
    ],
  }
  await put('sessionSummaries', {
    id: 'sess-a',
    title: titleA,
    createdAt: 1700000001000,
    updatedAt: 1700000002000,
    fileIds: ['f1'],
  })
  await put('sessionSummaries', {
    id: 'sess-b',
    title: titleB,
    createdAt: 1700000003000,
    updatedAt: 1700000004000,
    fileIds: ['f2'],
  })
  await put('sessions', sessionA)
  await put('sessions', sessionB)
  db.close()
}

const idbState = async () =>
  state.page.evaluate(async () => {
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
    const files = await all('files')
    const cards = await all('cards')
    const sessions = await all('sessions')
    db.close()
    return {
      fileIds: files.map((f) => f.id),
      cardImages: cards.map((c) => ({ id: c.id, deletedAt: c.deletedAt ?? null, images: c.images ?? [] })),
      sessionIds: sessions.map((s) => s.id),
    }
  })

const require = createRequire(path.join(PLAYWRIGHT_PATH, 'package.json'))
const { chromium } = require('playwright')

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

async function setupPage(browser, viewport, tag) {
  const context = await browser.newContext({ viewport })
  const page = await context.newPage()
  const pageErrors = []
  const consoleErrors = []
  page.on('pageerror', (e) => pageErrors.push(e.message))
  page.on('console', (m) => {
    if (m.type() === 'error') consoleErrors.push(m.text())
  })
  await page.addInitScript(() => localStorage.setItem('chat-demo:locale', 'zh-CN'))
  const serverUrl = `http://127.0.0.1:${staticServer.port}/index.html`
  await page.goto(serverUrl, { waitUntil: 'load' })
  await page.waitForTimeout(300)
  await page.evaluate(seedIntoIdb, {
    blue: [...bluePng],
    green: [...greenPng],
    titleA: SESSION_A,
    titleB: SESSION_B,
  })
  state.page = page
  await page.reload({ waitUntil: 'load' })
  await page.waitForTimeout(300)
  await closeSettingsIfOpen()
  await openSider()
  await page.waitForSelector('[class*="item-"]', { timeout: 5000 })
  return { page, context, pageErrors, consoleErrors, tag }
}

async function closeSettingsIfOpen() {
  const close = state.page.locator('button[aria-label="关闭"]')
  if ((await close.count()) > 0 && (await close.first().isVisible().catch(() => false))) {
    await close.first().click()
    await state.page.waitForTimeout(200)
  }
}

async function openSider() {
  const drawerEntry = state.page.locator('button', { hasText: '记忆卡片' })
  if ((await drawerEntry.count()) > 0 && (await drawerEntry.first().isVisible().catch(() => false))) {
    return
  }
  const menu = state.page.locator('button[aria-label="打开边栏"]')
  if ((await menu.count()) > 0) {
    await menu.first().click()
    await state.page.waitForTimeout(200)
  }
}

async function openSession(title) {
  await state.page.locator('[class*="item-"]', { hasText: title }).first().click()
  await state.page.waitForTimeout(300)
}

async function openCardsPanel() {
  await openSider()
  await state.page.locator('button', { hasText: '记忆卡片' }).first().click()
  await state.page.waitForTimeout(300)
}

async function closeCardsPanel() {
  const close = state.page.locator('aside[class*="panel"] button[aria-label="关闭"]')
  if ((await close.count()) > 0 && (await close.first().isVisible().catch(() => false))) {
    await close.first().click()
    await state.page.waitForTimeout(200)
  }
}

async function reviewCardImg() {
  const img = state.page.locator('[class*="face"] img').first()
  await img.waitFor({ state: 'visible', timeout: 5000 })
  const box = await img.boundingBox()
  const natural = await img.evaluate((el) => ({
    width: el.naturalWidth,
    src: el.currentSrc,
  }))
  return { box, natural }
}

async function deleteSessionViaUi(title) {
  await closeCardsPanel()
  await openSider()
  const row = state.page.locator('[class*="item-"]', { hasText: title }).first()
  await row.hover()
  await row.locator('button[aria-label="更多"]').click()
  await state.page.locator('[role="menuitem"]', { hasText: '删除' }).click()
  await state.page.getByRole('button', { name: '删除', exact: true }).click()
  await state.page.waitForTimeout(300)
}

const staticServer = await startStaticServer(DEFAULT_DIST)
const browser = await chromium.launch({
  executablePath: CHROMIUM_PATH,
  headless: true,
  args: ['--no-sandbox', '--disable-dev-shm-usage'],
})

try {
  // —— 窄视口 390×844：完整流程 ——
  const narrow = await setupPage(browser, { width: 390, height: 844 }, '390')

  await openSession(SESSION_A)
  const msgImg = state.page.locator('img[alt="probe-blue.png"]')
  await msgImg.waitFor({ state: 'visible', timeout: 5000 })
  const msgNatural = await msgImg.evaluate((el) => el.naturalWidth)
  check('消息图片渲染（naturalWidth>0）', msgNatural > 0, `naturalWidth=${msgNatural}`)
  await state.page.screenshot({ path: path.join(shotsDir, 'shot1-chat-message-390.png') })
  report.screenshots.push('shot1-chat-message-390.png')

  // 真实 UI：手动存为卡片
  await state.page.locator('button[aria-label="存为卡片"]').click()
  await state.page.waitForTimeout(500)
  let idb = await idbState()
  const card = idb.cardImages[0]
  check('手动成卡：卡片快照带 f1 图片引用', Boolean(card) && card.images.some((i) => i.fileId === 'f1'), JSON.stringify(idb.cardImages))

  await openCardsPanel()
  const front = await reviewCardImg()
  check('复习 CardFace 图片渲染（正面, naturalWidth>0）', front.natural.width > 0, `naturalWidth=${front.natural.width}`)
  await state.page.screenshot({ path: path.join(shotsDir, 'shot2-review-front-390.png') })
  report.screenshots.push('shot2-review-front-390.png')

  await state.page.locator('button', { hasText: '显示答案' }).click()
  await state.page.waitForTimeout(200)
  await state.page.screenshot({ path: path.join(shotsDir, 'shot3-review-back-390.png') })
  report.screenshots.push('shot3-review-back-390.png')

  // —— ZIP 导出（下载事件）→ 导入替换往返 ——
  await closeCardsPanel()
  await openSider()
  await state.page.locator('button', { hasText: '设置' }).click()
  await state.page.locator('button', { hasText: '数据管理' }).click()
  await state.page.waitForTimeout(200)
  const downloadPromise = state.page.waitForEvent('download', { timeout: 10000 })
  await state.page.locator('button', { hasText: '下载' }).click()
  const download = await downloadPromise
  const zipPath = path.join(evidenceDir, 'r1-roundtrip.zip')
  await download.saveAs(zipPath)
  check('历史 ZIP 导出下载成功', fs.existsSync(zipPath), `${download.suggestedFilename()}`)

  await state.page.locator('input[type="file"][accept*="zip"]').setInputFiles(zipPath)
  await state.page.locator('button', { hasText: '确认导入' }).click()
  await state.page.waitForTimeout(800)
  await closeSettingsIfOpen()
  idb = await idbState()
  check('导入替换后会话记录恢复', idb.sessionIds.includes('sess-a'), JSON.stringify(idb.sessionIds))

  await openCardsPanel()
  const afterImport = await reviewCardImg()
  check('导入往返后复习图片仍可渲染', afterImport.natural.width > 0, `naturalWidth=${afterImport.natural.width}`)
  await state.page.screenshot({ path: path.join(shotsDir, 'shot4-after-import-390.png') })
  report.screenshots.push('shot4-after-import-390.png')

  // —— 删会话 A：被卡引用的 f1 原图保留；卡记录与图片引用保留（既有级联软删，可恢复）——
  await deleteSessionViaUi(SESSION_A)
  idb = await idbState()
  const cardAfterDelete = idb.cardImages[0]
  check('删会话 A 后 f1 原件保留（引用计数 preserve）', idb.fileIds.includes('f1'), JSON.stringify(idb.fileIds))
  check(
    '删会话 A 后卡记录与图片引用保留（级联软删 deletedAt 已置位）',
    Boolean(cardAfterDelete) &&
      cardAfterDelete.deletedAt != null &&
      cardAfterDelete.images.some((i) => i.fileId === 'f1'),
    JSON.stringify(idb.cardImages)
  )
  await openCardsPanel()
  await state.page.waitForTimeout(300)
  await state.page.screenshot({ path: path.join(shotsDir, 'shot5-after-session-delete-390.png') })
  report.screenshots.push('shot5-after-session-delete-390.png')

  // —— 对照：会话 B 的 f2 无卡片引用，删会话后被清理 ——
  await deleteSessionViaUi(SESSION_B)
  idb = await idbState()
  check('对照：非引用图 f2 随会话清理', !idb.fileIds.includes('f2'), JSON.stringify(idb.fileIds))
  check('对照：f1 仍在', idb.fileIds.includes('f1'), JSON.stringify(idb.fileIds))

  const narrowOverflow = await measureOverflow(state.page, 2)
  check('窄视口无横向溢出', !narrowOverflow.overflowing, JSON.stringify(narrowOverflow.diffs))
  check('窄视口无 pageerror', narrow.pageErrors.length === 0, JSON.stringify(narrow.pageErrors))
  check('窄视口无 console error', narrow.consoleErrors.length === 0, JSON.stringify(narrow.consoleErrors))

  // —— 宽视口 1280×800：重新播种，截消息视图与复习视图 ——
  const wide = await setupPage(browser, { width: 1280, height: 800 }, '1280')
  await openSession(SESSION_A)
  await state.page.locator('img[alt="probe-blue.png"]').waitFor({ state: 'visible', timeout: 5000 })
  await state.page.screenshot({ path: path.join(shotsDir, 'shot6-chat-message-1280.png') })
  report.screenshots.push('shot6-chat-message-1280.png')
  await state.page.locator('button[aria-label="存为卡片"]').click()
  await state.page.waitForTimeout(500)
  await openCardsPanel()
  const wideFront = await reviewCardImg()
  check('宽视口复习 CardFace 图片渲染', wideFront.natural.width > 0, `naturalWidth=${wideFront.natural.width}`)
  await state.page.screenshot({ path: path.join(shotsDir, 'shot7-review-front-1280.png') })
  report.screenshots.push('shot7-review-front-1280.png')
  const wideOverflow = await measureOverflow(state.page, 2)
  check('宽视口无横向溢出', !wideOverflow.overflowing, JSON.stringify(wideOverflow.diffs))
  check('宽视口无 pageerror', wide.pageErrors.length === 0, JSON.stringify(wide.pageErrors))
  check('宽视口无 console error', wide.consoleErrors.length === 0, JSON.stringify(wide.consoleErrors))
} catch (error) {
  report.errors.push(String(error && error.stack ? error.stack : error))
  failures.push('探针执行异常: ' + String(error))
} finally {
  await browser.close()
  staticServer.server.close()
}

fs.writeFileSync(path.join(evidenceDir, 'probe-report.json'), JSON.stringify(report, null, 2))
if (failures.length) {
  console.error(`\n探针未通过：${failures.length} 项`)
  process.exit(1)
}
console.log('\n无头探针全部通过')
