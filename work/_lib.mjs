// P3 验收脚本共享件：静态服务、浏览器启动、Key 读取、溢出测量。
// 凭据纪律：Key 只在运行时从 settings.json 读取注入 localStorage，不落盘到源码/日志/截图/产物。
import http from 'http'
import fs from 'fs'
import path from 'path'
import os from 'os'
import { createRequire } from 'module'
import { fileURLToPath } from 'url'

const here = path.dirname(fileURLToPath(import.meta.url))
export const repoRoot = path.join(here, '..')

export const DEFAULT_DIST = path.join(repoRoot, 'web', 'dist')
export const DEFAULT_SETTINGS = path.join(os.homedir(), '.claude', 'settings.json')
export const PLAYWRIGHT_PATH = process.env.PLAYWRIGHT_PATH || '/opt/vm/preinstall/npm-global/lib/node_modules'
export const CHROMIUM_PATH = process.env.CHROMIUM_PATH || '/usr/local/bin/chromium'
export const DEFAULT_PROXY = process.env.PROXY ?? 'http://127.0.0.1:8118'

const MIME = {
  '.js': 'application/javascript',
  '.css': 'text/css',
  '.html': 'text/html',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
  '.json': 'application/json',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.png': 'image/png',
  '.wasm': 'application/wasm',
}

export function readApiKey(settingsPath = DEFAULT_SETTINGS) {
  const settings = JSON.parse(fs.readFileSync(settingsPath, 'utf8'))
  const key = settings.env?.ANTHROPIC_AUTH_TOKEN
  if (!key) {
    console.error('NO_KEY: settings.json 中未读取到 ANTHROPIC_AUTH_TOKEN')
    process.exit(2)
  }
  return key
}

export function startStaticServer(dist = DEFAULT_DIST) {
  const server = http.createServer((req, res) => {
    if (req.url === '/favicon.ico') {
      res.statusCode = 204
      res.end()
      return
    }
    let p = decodeURIComponent(req.url.split('?')[0])
    if (p === '/') p = '/index.html'
    const fp = path.join(dist, p)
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
  return new Promise((resolve) => {
    server.listen(0, '127.0.0.1', () => resolve({ server, port: server.address().port }))
  })
}

export async function launchBrowser({ proxy = DEFAULT_PROXY, viewport = { width: 390, height: 844 }, deviceScaleFactor = 1 } = {}) {
  const require = createRequire(path.join(PLAYWRIGHT_PATH, 'package.json'))
  const { chromium } = require('playwright')
  const browser = await chromium.launch({
    executablePath: CHROMIUM_PATH,
    headless: true,
    args: ['--no-sandbox', '--ignore-certificate-errors', ...(proxy ? [`--proxy-server=${proxy}`] : [])],
  })
  const context = await browser.newContext({ viewport, deviceScaleFactor })
  const page = await context.newPage()
  const pageErrors = []
  const consoleErrors = []
  page.on('pageerror', (e) => pageErrors.push(e.message))
  page.on('console', (m) => {
    if (m.type() === 'error') consoleErrors.push('[console] ' + m.text())
  })
  return { browser, context, page, pageErrors, consoleErrors }
}

/** 测量横向溢出：documentElement 与主要容器，容差 2px。返回溢出元素列表与最大差值。 */
export async function measureOverflow(page, tolerance = 2) {
  // CSS Modules 本地类名带哈希后缀（如 sider-ac14ac），用子串属性选择器匹配前缀。
  const selectors = [
    '[class*="frame"]',
    '[class*="main"]',
    '[class*="content"]',
    '[class*="sider"]',
    '[class*="listWrap"]',
    '[role="dialog"]',
    '[role="tabpanel"]',
    '[class*="panel"]',
    '[class*="container"]',
  ]
  const report = await page.evaluate(
    ({ selectors, tolerance }) => {
      const diffs = []
      const root = document.documentElement
      const rootDiff = root.scrollWidth - root.clientWidth
      if (rootDiff > tolerance) diffs.push({ selector: 'documentElement', diff: rootDiff })
      for (const sel of selectors) {
        const el = document.querySelector(sel)
        if (!el) continue
        const diff = el.scrollWidth - el.clientWidth
        if (diff > tolerance) diffs.push({ selector: sel, diff })
      }
      const maxDiff = diffs.reduce((max, d) => Math.max(max, d.diff), 0)
      return { diffs, maxDiff, overflowing: diffs.length > 0 }
    },
    { selectors, tolerance }
  )
  return report
}

/** 注入 Key 与固定开关；包一层 fetch 统计模型响应字节/事件帧（不影响页面消费原流）。 */
export async function injectKey(page, key, { search = false } = {}) {
  await page.addInitScript(({ key, search }) => {
    localStorage.setItem('chat-demo:api-key', key)
    localStorage.setItem('chat-demo:thinking', 'false')
    localStorage.setItem('chat-demo:search', search ? 'true' : 'false')
    localStorage.setItem('chat-demo:locale', 'zh-CN')
    window.__probeBytes = 0
    window.__probeEvents = 0
    window.__probeResp = []
    const originalFetch = window.fetch.bind(window)
    window.fetch = async (...args) => {
      const url = typeof args[0] === 'string' ? args[0] : args[0]?.url ?? ''
      const resp = await originalFetch(...args)
      if (!/\/messages/.test(url)) return resp
      const contentType = resp.headers.get('content-type') || ''
      const entry = { status: resp.status, contentType, bytes: 0, events: 0, body: '' }
      resp
        .clone()
        .text()
        .then((text) => {
          entry.bytes = text.length
          entry.events = (text.match(/"type"\s*:/g) || []).length
          entry.body = text
          window.__probeBytes += text.length
          window.__probeEvents += entry.events
        })
        .catch(() => {})
      window.__probeResp.push(entry)
      return resp
    }
  }, { key, search })
}
