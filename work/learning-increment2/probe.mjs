// 增量二浏览器探针：真实 Chromium IndexedDB v12 升级 + DOMPurify SVG 净化路径验证。
// 运行：node work/learning-increment2/probe.mjs
// 不并入 web/test（非 Node 单测），失败退出码非 0。
import { pathToFileURL } from 'node:url'
import path from 'node:path'

const PLAYWRIGHT = '/opt/vm/preinstall/npm-global/lib/node_modules/playwright/index.js'
const pw = await import(PLAYWRIGHT)
const chromium = pw.chromium ?? pw.default?.chromium

const here = path.dirname(new URL(import.meta.url).pathname)
const htmlUrl = pathToFileURL(path.join(here, 'probe.html')).href

const executablePath = process.env.CHROMIUM_PATH ?? '/usr/local/bin/chromium'
const browser = await chromium.launch({
  executablePath,
  headless: true,
  args: ['--no-sandbox', '--disable-dev-shm-usage'],
})

const failures = []
try {
  const page = await browser.newPage()
  page.on('console', (msg) => console.log('[browser]', msg.text()))
  page.on('pageerror', (err) => console.log('[browser error]', err.message))
  await page.goto(htmlUrl, { waitUntil: 'load' })
  await page.waitForFunction(() => window.__probe, { timeout: 10_000 })
  const report = await page.evaluate(() => window.__probe)

  console.log('IDB version:', report.idb.version)
  console.log('IDB stores:', report.idb.storeNames?.join(', '))

  const idbChecks = [
    ['card by idempotencyKey', report.idb.cardByKey === true],
    ['card by groupId', report.idb.cardByGroup === true],
    ['QA by workspaceId', report.idb.qaByWorkspace === true],
  ]
  const purifyChecks = [
    ['benign SVG kept', report.purify.benignKept === true],
    ['script removed', report.purify.scriptRemoved === true],
    ['onload removed', report.purify.onloadRemoved === true],
    ['javascript: href removed', report.purify.javascriptHrefRemoved === true],
  ]

  for (const [name, ok] of [...idbChecks, ...purifyChecks]) {
    if (ok) {
      console.log(`PASS ${name}`)
    } else {
      failures.push(name)
      console.log(`FAIL ${name}`)
    }
  }
  if (report.errors?.length) {
    for (const error of report.errors) {
      failures.push(error)
      console.log(`FAIL ${error}`)
    }
  }
} finally {
  await browser.close()
}

if (failures.length) {
  console.error(`\n探针未通过：${failures.length} 项`)
  process.exit(1)
}
console.log('\n浏览器探针全部通过')
