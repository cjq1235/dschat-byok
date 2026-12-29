// R3 增量（F1 apkg 导出 new 态 MVP）无头端到端探针：真实 Chromium IndexedDB + 真实 UI 交互。
// 覆盖：管理页 Anki 包按钮 → 真实点击捕获下载 → 摘要/图片未带入提示 → 帮助弹窗 apkg 说明 →
//       WASM 加载失败降级（按钮禁用 + 显式提示，不白屏）。
// 运行：node work/r3-apkg-probe.mjs
// 纪律：仅真实 page.click / 下载事件；不用 el.click()、不用 cdp-*.mjs。
import fs from 'node:fs'
import path from 'node:path'
import { createRequire } from 'node:module'
import {
  startStaticServer,
  measureOverflow,
  DEFAULT_DIST,
  PLAYWRIGHT_PATH,
  CHROMIUM_PATH,
} from './_lib.mjs'

const here = path.dirname(new URL(import.meta.url).pathname)
const evidenceDir = path.join(here, 'r3-evidence')
const shotsDir = path.join(evidenceDir, 'shots')
fs.mkdirSync(shotsDir, { recursive: true })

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

const NOW = 1735401600000

// 在页面内播种卡片（直写 cards 存储，测试夹具，非隐私内容）。
const seedIntoIdb = (NOW) => {
  const open = () =>
    new Promise((resolve, reject) => {
      const req = indexedDB.open('chat-demo', 12)
      req.onsuccess = () => resolve(req.result)
      req.onerror = () => reject(req.error)
    })
  const put = (db, value) =>
    new Promise((resolve, reject) => {
      const tx = db.transaction('cards', 'readwrite')
      tx.objectStore('cards').put(value)
      tx.oncomplete = resolve
      tx.onerror = () => reject(tx.error)
    })
  const card = (over) => ({
    id: 'card-secret-b0',
    source: {
      kind: 'chat',
      sessionId: 'session-secret-b9',
      questionMessageId: 'q-secret-b9',
      replyMessageId: 'r-secret-b9',
      sourceHash: 'abc',
      sourceRefs: [],
      capturedAt: NOW,
    },
    groupId: null,
    seq: 1,
    kind: 'qa',
    front: '公开问题',
    backText: '公开答案',
    backBlocks: [],
    cloze: { slots: [] },
    tags: [],
    snapshot: { front: '公开问题', backText: '公开答案' },
    status: 'new',
    interval: 0,
    ease: 2.5,
    due: NOW,
    reps: 0,
    lapses: 0,
    lastRating: null,
    history: [],
    idempotencyKey: 'chat:b9:q:r:abc',
    createdAt: NOW,
    updatedAt: NOW,
    deletedAt: null,
    orphan: false,
    sourceKind: 'chat',
    sessionId: 'session-secret-b9',
    replyMessageId: 'r-secret-b9',
    ...over,
  })
  const cards = [
    card({
      id: 'card-secret-b1',
      front: '什么是蒸发？',
      backText: '液态变为气态。',
      groupId: 'g:x',
      tags: ['基础'],
    }),
    card({
      id: 'card-secret-b2',
      kind: 'cloze',
      front: 'SM-2 中 ==again== 会 ==重置间隔== 并增加 lapses',
      backText: 'again 评分拉低难度',
      groupId: 'g2',
      cloze: {
        slots: [
          { key: 's0', answer: 'again', hint: '' },
          { key: 's1', answer: '重置间隔', hint: '' },
        ],
      },
    }),
    card({
      id: 'card-secret-b3',
      front: '带图卡',
      backText: '背面答案',
      images: [{ fileId: 'f-secret-b1', name: 'probe.png', mime: 'image/png' }],
    }),
    card({ id: 'card-secret-b4', front: '回收站问题', deletedAt: NOW }),
    card({ id: 'card-secret-b5', front: '候选问题', status: 'candidate' }),
  ]
  return open().then(async (db) => {
    for (const c of cards) await put(db, c)
    db.close()
  })
}

async function closeSettingsIfOpen(page) {
  const close = page.locator('button[aria-label="关闭"]')
  if ((await close.count()) > 0 && (await close.first().isVisible().catch(() => false))) {
    await close.first().click()
    await page.waitForTimeout(200)
  }
}

async function openPanelManage(page) {
  await closeSettingsIfOpen(page)
  const entry = page.locator('button', { hasText: '记忆卡片' }).first()
  if ((await entry.count()) === 0 || !(await entry.isVisible().catch(() => false))) {
    const menu = page.locator('button[aria-label="打开边栏"]')
    if ((await menu.count()) > 0) {
      await menu.first().click()
      await page.waitForTimeout(200)
    }
  }
  await entry.click()
  await page.waitForTimeout(300)
  await page.locator('button', { hasText: '管理' }).first().click()
  await page.waitForTimeout(300)
}

async function waitApkgEnabled(page) {
  await page.waitForFunction(() => {
    const btn = [...document.querySelectorAll('button')].find((b) => b.textContent.includes('Anki 包'))
    return btn && !btn.disabled
  }, { timeout: 15000 })
}

const staticServer = await startStaticServer(DEFAULT_DIST)
const browser = await chromium.launch({
  executablePath: CHROMIUM_PATH,
  headless: true,
  args: ['--no-sandbox', '--disable-dev-shm-usage'],
})

try {
  // —— 窄视口 390×844：真实导出流程 ——
  const narrow = await browser.newContext({ viewport: { width: 390, height: 844 } })
  const page = await narrow.newPage()
  const pageErrors = []
  const consoleErrors = []
  page.on('pageerror', (e) => pageErrors.push(e.message))
  page.on('console', (m) => {
    if (m.type() === 'error') consoleErrors.push(m.text())
  })
  await page.addInitScript(() => localStorage.setItem('chat-demo:locale', 'zh-CN'))
  await page.goto(`http://127.0.0.1:${staticServer.port}/index.html`, { waitUntil: 'load' })
  await page.waitForTimeout(300)
  await page.evaluate(seedIntoIdb, NOW)
  await page.reload({ waitUntil: 'load' })
  await page.waitForTimeout(300)
  await openPanelManage(page)

  await waitApkgEnabled(page)
  const apkgBtn = page.locator('button', { hasText: 'Anki 包' }).first()
  check('管理页出现 Anki 包按钮且已启用', await apkgBtn.isEnabled())
  await page.screenshot({ path: path.join(shotsDir, 'shot1-manage-export-390.png') })
  report.screenshots.push('shot1-manage-export-390.png')

  const downloadPromise = page.waitForEvent('download', { timeout: 15000 })
  await apkgBtn.click()
  const download = await downloadPromise
  const apkgPath = path.join(evidenceDir, 'browser-export.apkg')
  await download.saveAs(apkgPath)
  check('浏览器下载 .apkg 成功', fs.existsSync(apkgPath), download.suggestedFilename())

  await page.waitForTimeout(200)
  const hint = await page.locator('[class*="exportHint"]').allInnerTexts()
  const summaryText = hint.join(' | ')
  check('导出摘要显示卡片/笔记数量', summaryText.includes('4 张卡') && summaryText.includes('3 条笔记'), summaryText)
  check('含图卡提示未带入 apkg', summaryText.includes('1 张卡含图片未带入'), summaryText)
  await page.screenshot({ path: path.join(shotsDir, 'shot2-export-summary-390.png') })
  report.screenshots.push('shot2-export-summary-390.png')

  // 帮助弹窗 apkg 说明
  await page.locator('button[aria-label="Anki 导入帮助"]').first().click()
  await page.waitForTimeout(200)
  const helpText = await page.locator('[role="dialog"]').innerText()
  check('帮助弹窗含 apkg 说明', helpText.includes('Anki 包（.apkg）'), '')
  await page.screenshot({ path: path.join(shotsDir, 'shot3-help-apkg-390.png') })
  report.screenshots.push('shot3-help-apkg-390.png')

  const narrowOverflow = await measureOverflow(page, 2)
  check('窄视口无横向溢出', !narrowOverflow.overflowing, JSON.stringify(narrowOverflow.diffs))
  check('窄视口无 pageerror', pageErrors.length === 0, JSON.stringify(pageErrors))
  check('窄视口无 console error', consoleErrors.length === 0, JSON.stringify(consoleErrors))
  await narrow.close()

  // —— 宽视口 1280×800：布局截图 ——
  const wide = await browser.newContext({ viewport: { width: 1280, height: 800 } })
  const wpage = await wide.newPage()
  const wErrors = []
  wpage.on('pageerror', (e) => wErrors.push(e.message))
  await wpage.addInitScript(() => localStorage.setItem('chat-demo:locale', 'zh-CN'))
  await wpage.goto(`http://127.0.0.1:${staticServer.port}/index.html`, { waitUntil: 'load' })
  await wpage.waitForTimeout(300)
  await wpage.evaluate(seedIntoIdb, NOW)
  await wpage.reload({ waitUntil: 'load' })
  await wpage.waitForTimeout(300)
  await openPanelManage(wpage)
  await waitApkgEnabled(wpage)
  await wpage.screenshot({ path: path.join(shotsDir, 'shot4-manage-export-1280.png') })
  report.screenshots.push('shot4-manage-export-1280.png')
  const wideOverflow = await measureOverflow(wpage, 2)
  check('宽视口无横向溢出', !wideOverflow.overflowing, JSON.stringify(wideOverflow.diffs))
  check('宽视口无 pageerror', wErrors.length === 0, JSON.stringify(wErrors))
  await wide.close()

  // —— WASM 不可用降级：注入禁用 WebAssembly（不触发 sql.js 内部 abort 噪声）——
  const bad = await browser.newContext({ viewport: { width: 390, height: 844 } })
  const bpage = await bad.newPage()
  const bErrors = []
  bpage.on('pageerror', (e) => bErrors.push(e.message))
  await bpage.addInitScript(() => {
    localStorage.setItem('chat-demo:locale', 'zh-CN')
    Object.defineProperty(window, 'WebAssembly', { value: undefined, configurable: true })
  })
  await bpage.goto(`http://127.0.0.1:${staticServer.port}/index.html`, { waitUntil: 'load' })
  await bpage.waitForTimeout(300)
  await bpage.evaluate(seedIntoIdb, NOW)
  await bpage.reload({ waitUntil: 'load' })
  await bpage.waitForTimeout(300)
  await openPanelManage(bpage)
  await bpage.waitForTimeout(1500)
  const badBtn = bpage.locator('button', { hasText: 'Anki 包' }).first()
  check('WASM 失败时 Anki 按钮禁用', await badBtn.isDisabled())
  const badHint = await bpage.locator('[class*="exportHint"]').allInnerTexts()
  check('WASM 失败显式提示可见', badHint.join(' | ').includes('不支持 Anki 包导出'), badHint.join(' | '))
  check('WASM 失败无白屏 pageerror', bErrors.length === 0, JSON.stringify(bErrors))
  await bpage.screenshot({ path: path.join(shotsDir, 'shot5-wasm-fallback-390.png') })
  report.screenshots.push('shot5-wasm-fallback-390.png')
  await bad.close()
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
