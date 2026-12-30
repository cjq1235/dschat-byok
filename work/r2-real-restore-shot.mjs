// 仅用已落盘的真实 SVG（2-math.svg）在两视口复现「重进会话 done 态恢复」截图；不调用模型。
import fs from 'node:fs'
import path from 'node:path'
import { createRequire } from 'node:module'
import { startStaticServer, DEFAULT_DIST, PLAYWRIGHT_PATH, CHROMIUM_PATH } from './_lib.mjs'

const here = path.dirname(new URL(import.meta.url).pathname)
const evidenceDir = path.join(here, 'r2-evidence')
const realDir = path.join(evidenceDir, 'real-samples')
const shotsDir = path.join(evidenceDir, 'shots')
const svg = fs.readFileSync(path.join(realDir, '2-math.svg'), 'utf8')
const require = createRequire(path.join(PLAYWRIGHT_PATH, 'package.json'))
const { chromium } = require('playwright')
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

const staticServer = await startStaticServer(DEFAULT_DIST)
const browser = await chromium.launch({ executablePath: CHROMIUM_PATH, headless: true, args: ['--no-sandbox', '--disable-dev-shm-usage'] })
try {
  const seed = async (page) => {
    await page.evaluate(({ svg }) => new Promise((res, rej) => {
      const req = indexedDB.open('chat-demo', 12)
      req.onsuccess = () => {
        const db = req.result
        const session = {
          id: 'sess-real', title: '真实回归 2-math', createdAt: Date.now(), updatedAt: Date.now(),
          rootMessageId: 'q-a',
          messages: [
            { id: 'q-a', role: 'user', content: '画一张相似三角形判定与对应边成比例的教学图。', files: [], createdAt: Date.now(), parentId: null, selectedChildId: 'r-a' },
            { id: 'r-a', role: 'assistant', createdAt: Date.now(), model: null, thinking: false, search: false, prefix: true, status: 'done', blocks: [{ type: 'text', text: '两组对应角分别相等的两个三角形相似；相似三角形的对应角相等、对应边成比例。' }], stopReason: null, parentId: 'q-a', svgIllustration: { status: 'done', svg, generatedAt: Date.now(), reviewMeta: { attempts: 1, score: 86 } } },
          ],
        }
        const tx = db.transaction('sessions', 'readwrite')
        tx.objectStore('sessions').put(session)
        const t2 = db.transaction('sessionSummaries', 'readwrite')
        t2.objectStore('sessionSummaries').put({ id: 'sess-real', title: '真实回归 2-math', createdAt: Date.now(), updatedAt: Date.now(), fileIds: [] })
        tx.oncomplete = () => res()
        t2.oncomplete = () => res()
      }
      req.onerror = () => rej(req.error)
    }), { svg })
  }

  for (const [width, height, tag, theme] of [[390, 844, '390', 'light'], [1280, 800, '1280', 'light'], [390, 844, 'dark-390', 'dark']]) {
    const ctx = await browser.newContext({ viewport: { width, height } })
    const page = await ctx.newPage()
    await page.addInitScript(({ theme }) => {
      localStorage.setItem('chat-demo:locale', 'zh-CN')
      localStorage.setItem('chat-demo:theme-preference', theme)
    }, { theme })
    await page.goto(`http://127.0.0.1:${staticServer.port}/index.html?svgE2e=1`, { waitUntil: 'load' })
    await sleep(300)
    await seed(page)
    await page.reload({ waitUntil: 'load' })
    await sleep(300)
    const close = page.locator('button[aria-label="关闭"]')
    if ((await close.count()) > 0 && (await close.first().isVisible().catch(() => false))) { await close.first().click(); await sleep(200) }
    const items = page.locator('[class*="item-"]')
    if ((await items.count()) === 0 || !(await items.first().isVisible().catch(() => false))) {
      const menu = page.locator('button[aria-label="打开边栏"]')
      if ((await menu.count()) > 0 && (await menu.first().isVisible().catch(() => false))) { await menu.first().click(); await sleep(200) }
    }
    await page.locator('[class*="item-"]', { hasText: '真实回归 2-math' }).first().click()
    await sleep(400)
    await page.screenshot({ path: path.join(shotsDir, `real-2-math-${tag}.png`) })
    await ctx.close()
  }
  console.log('restore shots done')
} finally {
  await browser.close()
  staticServer.server.close()
}
