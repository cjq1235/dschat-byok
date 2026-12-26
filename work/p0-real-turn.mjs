// P0 基线闭环验证：托管 dist，注入本机 Key，无头浏览器发一轮真实对话，
// 断言有实质回流文本、无 pageerror。真实模型结果单独标记，不顶替本地夹具。
//
// 可换机复跑（均可用环境变量覆盖）：
//   DIST_DIR       静态产物目录，默认 <repo>/web/dist
//   SETTINGS_JSON  读取本机 Key 的 settings.json，默认 ~/.claude/settings.json
//   PLAYWRIGHT_PATH 全局 playwright 安装目录，默认 /opt/vm/preinstall/npm-global/lib/node_modules
//   CHROMIUM_PATH  Chromium 可执行文件，默认 /usr/local/bin/chromium
//   PROXY          浏览器代理，默认 http://127.0.0.1:8118；置空字符串则不走代理
//   QUESTION       本轮提问，默认「用三句话讲清楚什么是内存」
//
// 凭据纪律：Key 只在运行时从 settings.json 读取注入 localStorage，
// 不写进源码 / 日志 / 截图 / dist；本脚本与证据都留在 work/，不进入运行时产物。
// 失败 / 异常时，脱敏截断的响应头与片段写入 work/diagnostics/<时间戳>/（TD-015）。
import http from 'http'
import fs from 'fs'
import path from 'path'
import os from 'os'
import { fileURLToPath } from 'url'
import { createRequire } from 'module'
import { writeDiagnostics } from './diagnostics.mjs'

const here = path.dirname(fileURLToPath(import.meta.url))
const repoRoot = path.join(here, '..')

const DIST = process.env.DIST_DIR || path.join(repoRoot, 'web', 'dist')
const settingsPath = process.env.SETTINGS_JSON || path.join(os.homedir(), '.claude', 'settings.json')
const playwrightDir = process.env.PLAYWRIGHT_PATH || '/opt/vm/preinstall/npm-global/lib/node_modules'
const chromiumPath = process.env.CHROMIUM_PATH || '/usr/local/bin/chromium'
const proxy = process.env.PROXY ?? 'http://127.0.0.1:8118'
const question = process.env.QUESTION || '用三句话讲清楚什么是内存'

const require = createRequire(path.join(playwrightDir, 'package.json'))
const { chromium } = require('playwright')

const settings = JSON.parse(fs.readFileSync(settingsPath, 'utf8'))
const KEY = settings.env.ANTHROPIC_AUTH_TOKEN
if (!KEY) {
  console.error('NO_KEY: settings.json 中未读取到 ANTHROPIC_AUTH_TOKEN')
  process.exit(2)
}

const MIME = {
  '.js': 'application/javascript',
  '.css': 'text/css',
  '.html': 'text/html',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
  '.json': 'application/json',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
}

const server = http.createServer((req, res) => {
  if (req.url === '/favicon.ico') {
    res.statusCode = 204
    res.end()
    return
  }
  let p = decodeURIComponent(req.url.split('?')[0])
  if (p === '/') p = '/index.html'
  const fp = path.join(DIST, p)
  fs.readFile(fp, (err, data) => {
    if (err) {
      res.statusCode = 404
      res.end('nf')
      return
    }
    res.setHeader('content-type', MIME[path.extname(fp)] || 'text/html')
    res.end(data)
  })
})
await new Promise((r) => server.listen(0, '127.0.0.1', r))
const port = server.address().port

const browser = await chromium.launch({
  executablePath: chromiumPath,
  headless: true,
  args: ['--no-sandbox', '--ignore-certificate-errors', ...(proxy ? [`--proxy-server=${proxy}`] : [])],
})
const page = await browser.newPage({ viewport: { width: 390, height: 844 } })

const jsErrors = []
const apiResponses = []
let lastBodyFragment = ''
page.on('pageerror', (e) => jsErrors.push(e.message))
page.on('console', (m) => {
  if (m.type() === 'error') jsErrors.push('[console] ' + m.text())
})
// 采集真实模型响应：HTTP 状态码、Content-Type、响应字节数、SSE 事件帧数量；
// 同时保留脱敏用的响应片段（仅失败时落盘，成功路径不写）。
page.on('response', async (response) => {
  const url = response.url()
  if (!/\/(anthropic\/v1|v1)\/messages/.test(url)) return
  const headers = response.headers()
  let bytes = 0
  let eventCount = 0
  let body = ''
  try {
    body = await response.clone().text()
    bytes = Buffer.byteLength(body, 'utf8')
    // 每段含 "type":"... 的帧记为一个事件；兜底按空行分段统计
    eventCount = (body.match(/"type"\s*:/g) || []).length
    if (eventCount === 0) eventCount = body.split(/\n\n+/).filter(Boolean).length
    lastBodyFragment = body
  } catch {
    // 流已被页面消费时克隆读取可能失败，保留状态码与 Content-Type
  }
  apiResponses.push({
    url: url.replace(/(https?:\/\/[^/]+).*/, '$1'),
    status: response.status(),
    contentType: headers['content-type'] || '',
    bytes,
    eventCount,
    headers,
    body,
  })
})

await page.addInitScript((key) => {
  localStorage.setItem('chat-demo:api-key', key)
  localStorage.setItem('chat-demo:thinking', 'false')
  localStorage.setItem('chat-demo:search', 'false')
  // 包一层 fetch：对模型响应克隆一份统计字节与 SSE 事件帧，不影响页面消费原流。
  window.__probeBytes = 0
  window.__probeEvents = 0
  const originalFetch = window.fetch.bind(window)
  window.fetch = async (...args) => {
    const url = typeof args[0] === 'string' ? args[0] : args[0]?.url ?? ''
    const resp = await originalFetch(...args)
    if (!/\/messages/.test(url)) return resp
    resp
      .clone()
      .text()
      .then((text) => {
        window.__probeBytes += text.length
        window.__probeEvents += (text.match(/"type"\s*:/g) || []).length
      })
      .catch(() => {})
    return resp
  }
}, KEY)

let outcome = 'timeout'
let notice = ''
let final = { text: '', waiting: 0, notice: '', bytes: 0, events: 0 }
let failureError = null

try {
  await page.goto(`http://127.0.0.1:${port}/index.html`, { waitUntil: 'load' })
  await page.waitForSelector('textarea', { timeout: 10000 })
  await new Promise((r) => setTimeout(r, 500))
  await page.fill('textarea', question)
  await page.keyboard.press('Enter')

  let lastText = ''
  let stable = 0
  for (let i = 0; i < 90; i++) {
    await new Promise((r) => setTimeout(r, 1000))
    const probe = await page.evaluate(() => {
      const contents = [...document.querySelectorAll('.ds-assistant-message-main-content')]
      const text = contents.map((c) => c.textContent.trim()).join('\n')
      const waiting = document.querySelectorAll('.waiting').length
      const notice = document.querySelector('.notice')?.textContent.trim() || ''
      return { text, waiting, notice }
    })
    if (probe.notice) {
      outcome = 'notice'
      lastText = probe.text
      notice = probe.notice
      break
    }
    if (probe.text && probe.text === lastText) {
      stable++
      if (stable >= 3) {
        outcome = 'done'
        break
      }
    } else {
      stable = 0
      lastText = probe.text
    }
    if (i % 10 === 0) console.log(`[${i}s] chars=${probe.text.length} waiting=${probe.waiting}`)
  }

  final = await page.evaluate(() => {
    const contents = [...document.querySelectorAll('.ds-assistant-message-main-content')]
    return {
      text: contents.map((c) => c.textContent.trim()).join('\n'),
      waiting: document.querySelectorAll('.waiting').length,
      notice: document.querySelector('.notice')?.textContent.trim() || '',
      bytes: window.__probeBytes ?? 0,
      events: window.__probeEvents ?? 0,
    }
  })
} catch (error) {
  failureError = error
}

console.log('OUTCOME:', outcome)
console.log('CHARS:', final.text.length)
console.log('NOTICE:', final.notice || notice || '(none)')
console.log('PROBE_BYTES:', final.bytes)
console.log('PROBE_EVENTS:', final.events)
console.log('API_RESPONSES:', JSON.stringify(apiResponses.map(({ body, ...r }) => r), null, 2))
console.log('TEXT:', final.text.slice(0, 300))
console.log('JS_ERRORS:', JSON.stringify(jsErrors))

await browser.close()
server.close()

const apiOk = apiResponses.length > 0 && apiResponses.every((r) => r.status === 200)
const ok =
  !failureError && final.text.length > 20 && jsErrors.length === 0 && outcome === 'done' && apiOk

// 失败 / 异常：脱敏截断落盘诊断；成功路径不写响应内容。
if (!ok) {
  const dir = writeDiagnostics({
    label: 'p0-real-turn',
    error: failureError,
    outcome,
    jsErrors,
    apiResponses,
    bodyFragment: lastBodyFragment,
  })
  console.log('DIAGNOSTICS:', dir)
}

process.exit(ok ? 0 : 1)
