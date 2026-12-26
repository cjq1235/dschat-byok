// L2 无头浏览器冒烟：托管最新 dist，390×844，遍历关键视图，采集 pageerror / console error / 横向溢出。
// 任一 pageerror 或超宽容差溢出记 FAIL；真实模型结果单独标注，不顶替本地夹具。
//
// 可换机复跑（环境变量覆盖）：
//   DIST_DIR / SETTINGS_JSON / PLAYWRIGHT_PATH / CHROMIUM_PATH / PROXY / QUESTION
import {
  DEFAULT_DIST,
  readApiKey,
  startStaticServer,
  launchBrowser,
  measureOverflow,
  injectKey,
} from './_lib.mjs'

const dist = process.env.DIST_DIR || DEFAULT_DIST
const settingsPath = process.env.SETTINGS_JSON || undefined
const question = process.env.QUESTION || '用三句话讲清楚什么是内存'
const TOLERANCE = 2

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

async function waitDone(page, timeoutMs = 90000) {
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

const key = readApiKey(settingsPath)
const { server, port } = await startStaticServer(dist)
const { browser, page, pageErrors, consoleErrors } = await launchBrowser({})
await injectKey(page, key)

const views = []
const record = async (name, note, extra = {}) => {
  const overflow = await measureOverflow(page, TOLERANCE)
  views.push({
    view: name,
    pageerror: pageErrors.length,
    consoleError: consoleErrors.length,
    overflow: overflow.overflowing,
    overflowDetail: overflow.diffs,
    chars: extra.chars ?? null,
    note,
  })
}

try {
  await page.goto(`http://127.0.0.1:${port}/index.html`, { waitUntil: 'load' })
  await page.waitForSelector('textarea', { timeout: 10000 })
  await sleep(500)
  await record('home-welcome', '首页空态：问候语 + 输入框可达')

  // 侧栏会话列表（移动端抽屉）
  await page.getByRole('button', { name: '打开边栏' }).click()
  await page.waitForSelector('[class*="sider"]', { timeout: 5000 })
  await sleep(300)
  const sessionCount = await page.locator('[class*="list"] > *').count()
  await record('sidebar-list', `侧栏抽屉：会话分组条目 ${sessionCount}`)
  await page.keyboard.press('Escape')
  await sleep(200)

  // 设置弹窗：打开再关闭
  await page.getByRole('button', { name: '设置' }).click()
  await page.waitForSelector('[role="dialog"]', { timeout: 5000 })
  await sleep(300)
  await record('settings-open', '设置弹窗：通用/数据分组可见')
  await page.getByRole('button', { name: '关闭' }).click()
  await page.waitForSelector('[role="dialog"]', { state: 'detached', timeout: 5000 })
  await sleep(200)
  await record('settings-closed', '设置弹窗已关闭')

  // 对话页：发一条消息进入回流
  await page.fill('textarea', question)
  await page.keyboard.press('Enter')
  const done = await waitDone(page)
  await sleep(300)
  const messageCount = await page.locator('.ds-assistant-message-main-content').count()
  await record('chat-thread', `对话回流：outcome=${done.outcome}，助手消息 ${messageCount} 条`, { chars: done.text.length })

  // 来源/搜索面板：基线未开启智能搜索，面板仅在搜索工具结果后挂载；记录可达性
  const panelVisible = await page.locator('aside').count()
  const note = panelVisible > 0 ? '搜索/来源面板已挂载' : '基线 search=false，无搜索工具结果，来源面板不可达（非缺陷）'
  await record('search-panel', note)
} catch (error) {
  views.push({ view: 'FATAL', pageerror: pageErrors.length, consoleError: consoleErrors.length, overflow: false, overflowDetail: [], note: String(error) })
}

await browser.close()
server.close()

console.log('=== L2 冒烟结果表 ===')
for (const v of views) {
  console.log(
    [v.view, `pageerror=${v.pageerror}`, `consoleError=${v.consoleError}`, `overflow=${v.overflow}`, `chars=${v.chars}`, v.note].join(' | ')
  )
  if (v.overflowDetail.length) console.log('   溢出明细:', JSON.stringify(v.overflowDetail))
}
const fatal = views.some((v) => v.view === 'FATAL')
const hasError = pageErrors.length > 0 || consoleErrors.length > 0
const hasOverflow = views.some((v) => v.overflow)
const ok = !fatal && !hasError && !hasOverflow
console.log('L2_OK:', ok ? 'PASS' : 'FAIL')
process.exit(ok ? 0 : 1)
