// L3 真实模型回归：至少 2 轮真实对话（首问 + 相关追问），核对 done / 200 / text-event-stream / 帧字节 / 回流文本 / 引用挂载。
// 结果仅标注"沙箱 Chromium 内"，不顶替本地夹具；模型字数/帧波动如实记录，不凑固定值。
// 凭据只运行时读取，不落盘。
import { DEFAULT_DIST, readApiKey, startStaticServer, launchBrowser, injectKey } from './_lib.mjs'

const dist = process.env.DIST_DIR || DEFAULT_DIST
const questions = [
  process.env.Q1 || '用三句话讲清楚什么是内存',
  process.env.Q2 || '那它和硬盘有什么区别？',
]
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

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

const key = readApiKey()
const { server, port } = await startStaticServer(dist)
const { browser, page, pageErrors, consoleErrors } = await launchBrowser({})
// 开启智能搜索以观察引用/来源角标是否挂载；是否出角标取决于模型当次是否回源，如实记录。
await injectKey(page, key, { search: true })

const turns = []
try {
  await page.goto(`http://127.0.0.1:${port}/index.html`, { waitUntil: 'load' })
  await page.waitForSelector('textarea', { timeout: 10000 })

  for (let i = 0; i < questions.length; i++) {
    const before = await page.evaluate(() => window.__probeResp.length)
    await page.fill('textarea', questions[i])
    await page.keyboard.press('Enter')
    const done = await waitDone(page)
    await sleep(300)
    const stats = await page.evaluate(() => {
      const entries = window.__probeResp.slice()
      return {
        text: [...document.querySelectorAll('.ds-assistant-message-main-content')].map((c) => c.textContent.trim()).join('\n'),
        citations: document.querySelectorAll('.ds-markdown-cite').length,
        sourceCards: document.querySelectorAll('[class*="card"]').length,
        resp: entries,
      }
    })
    const newResp = stats.resp.slice(before)
    turns.push({
      turn: i + 1,
      question: questions[i],
      outcome: done.outcome,
      textLen: stats.text.length,
      citations: stats.citations,
      sourceCards: stats.sourceCards,
      responses: newResp,
    })
  }
} catch (error) {
  turns.push({ turn: 'FATAL', error: String(error) })
}

await browser.close()
server.close()

console.log('=== L3 真实模型回归（沙箱 Chromium 内）===')
let ok = pageErrors.length === 0 && consoleErrors.length === 0
for (const t of turns) {
  if (t.error) {
    console.log(`T${t.turn} FATAL`, t.error)
    ok = false
    continue
  }
  const respLine = t.responses
    .map((r) => `status=${r.status} contentType=${r.contentType} bytes=${r.bytes} events=${r.events}`)
    .join(' ; ') || '无 /messages 响应记录'
  const all200 = t.responses.every((r) => r.status === 200)
  const stream = t.responses.every((r) => r.contentType.includes('text/event-stream'))
  const textOk = t.textLen > 20
  const pass = t.outcome === 'done' && all200 && stream && textOk
  if (!pass) ok = false
  console.log(
    `T${t.turn} | ${t.question} | outcome=${t.outcome} | textLen=${t.textLen} | citations=${t.citations} | sourceCards=${t.sourceCards} | ${respLine} | PASS=${pass}`
  )
}
console.log('pageerror:', pageErrors.length, 'consoleError:', consoleErrors.length)
console.log('L3_OK:', ok ? 'PASS（沙箱 Chromium 内，真机 WebView 待验）' : 'FAIL')
process.exit(ok ? 0 : 1)
