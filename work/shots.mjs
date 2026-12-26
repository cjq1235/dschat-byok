// L4 390×844 窄屏截图回归：先清空旧截图，基于最新构建产物重新生成未压缩 PNG（deviceScaleFactor=2）。
// 覆盖 L2 同一批视图；记录每图尺寸与横向溢出结论；截图清单供回填 docs/progress.md。
import fs from 'fs'
import path from 'path'
import {
  repoRoot,
  DEFAULT_DIST,
  readApiKey,
  startStaticServer,
  launchBrowser,
  measureOverflow,
  injectKey,
} from './_lib.mjs'

const dist = process.env.DIST_DIR || DEFAULT_DIST
const shotsDir = path.join(repoRoot, 'work', 'shots')
const question = process.env.QUESTION || '用三句话讲清楚什么是内存'
const TOLERANCE = 2
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

// 清空旧截图（含脚本生成的 manifest），禁止复用旧图。
fs.rmSync(shotsDir, { recursive: true, force: true })
fs.mkdirSync(shotsDir, { recursive: true })

async function waitDone(page, timeoutMs = 120000) {
  let last = ''
  let stable = 0
  for (let i = 0; i < Math.floor(timeoutMs / 1000); i++) {
    await sleep(1000)
    const probe = await page.evaluate(() => ({
      text: [...document.querySelectorAll('.ds-assistant-message-main-content')]
        .map((c) => c.textContent.trim())
        .join('\n'),
      waiting: document.querySelectorAll('.waiting').length,
      notice: document.querySelector('.notice')?.textContent.trim() || '',
    }))
    if (probe.notice) return { outcome: 'notice', ...probe }
    if (probe.text && probe.text === last) {
      stable += 1
      if (stable >= 3) return { outcome: 'done', ...probe }
    } else {
      stable = 0
      last = probe.text
    }
  }
  return { outcome: 'timeout', text: last }
}

function pngSize(buf) {
  return { width: buf.readUInt32BE(16), height: buf.readUInt32BE(20) }
}

const key = readApiKey()
const { server, port } = await startStaticServer(dist)
const { browser, page, pageErrors, consoleErrors } = await launchBrowser({ deviceScaleFactor: 2 })
await injectKey(page, key)

const manifest = []
async function shoot(name, view, note) {
  const buf = await page.screenshot({ type: 'png', fullPage: false })
  const { width, height } = pngSize(buf)
  const overflow = await measureOverflow(page, TOLERANCE)
  const file = `${name}.png`
  fs.writeFileSync(path.join(shotsDir, file), buf)
  manifest.push({ file, view, width, height, overflow: overflow.overflowing, overflowDetail: overflow.diffs, note })
}

try {
  await page.goto(`http://127.0.0.1:${port}/index.html`, { waitUntil: 'load' })
  await page.waitForSelector('textarea', { timeout: 10000 })
  await sleep(500)
  await shoot('home-welcome', '首页空态', '问候语 + 输入框')

  await page.getByRole('button', { name: '打开边栏' }).click()
  await page.waitForSelector('[class*="sider"]', { timeout: 5000 })
  await sleep(300)
  await shoot('sidebar-list', '侧栏会话列表', '移动端抽屉')
  await page.keyboard.press('Escape')
  await sleep(200)

  await page.getByRole('button', { name: '设置' }).click()
  await page.waitForSelector('[role="dialog"]', { timeout: 5000 })
  await sleep(300)
  await shoot('settings-open', '设置弹窗', '打开状态')
  await page.getByRole('button', { name: '关闭' }).click()
  await page.waitForSelector('[role="dialog"]', { state: 'detached', timeout: 5000 })
  await sleep(200)

  await page.fill('textarea', question)
  await page.keyboard.press('Enter')
  const done = await waitDone(page)
  await sleep(300)
  await shoot('chat-thread', '对话页', `真实模型回流 outcome=${done.outcome}`)

  const panelCount = await page.locator('aside').count()
  if (panelCount > 0) {
    await shoot('sources-panel', '来源/搜索面板', '搜索结果挂载')
  } else {
    manifest.push({ file: null, view: '来源/搜索面板', overflow: false, note: '基线未回源，面板不可达（非缺陷）' })
  }
} catch (error) {
  manifest.push({ view: 'FATAL', error: String(error) })
}

await browser.close()
server.close()

fs.writeFileSync(path.join(shotsDir, 'manifest.json'), JSON.stringify({ pageErrors, consoleErrors, manifest }, null, 2))
console.log('=== L4 窄屏截图清单 ===')
for (const m of manifest) {
  console.log(
    m.file
      ? `${m.file} | ${m.view} | ${m.width}×${m.height} | overflow=${m.overflow} | ${m.note}`
      : `${m.view} | ${m.note}`
  )
  if (m.overflowDetail?.length) console.log('   溢出明细:', JSON.stringify(m.overflowDetail))
}
console.log('pageerror:', pageErrors.length, 'consoleError:', consoleErrors.length)
const ok = pageErrors.length === 0 && consoleErrors.length === 0 && !manifest.some((m) => m.overflow || m.error)
console.log('L4_OK:', ok ? 'PASS' : 'FAIL')
process.exit(ok ? 0 : 1)
