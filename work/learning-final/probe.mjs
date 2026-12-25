// 增量三浏览器探针：真实 Chromium IndexedDB v11→v12 升级、跨域单事务回滚、DOMPurify 净化。
// 运行：node work/learning-final/probe.mjs
// 不并入 web/test（非 Node 单测）；失败退出码非 0。
import http from 'node:http'
import fs from 'node:fs'
import path from 'node:path'
import { createRequire } from 'node:module'

const PLAYWRIGHT_PATH = '/opt/vm/preinstall/npm-global/lib/node_modules'
const here = path.dirname(new URL(import.meta.url).pathname)
const repoRoot = path.join(here, '..', '..')
const purifyPath = path.join(repoRoot, 'web', 'node_modules', 'dompurify', 'dist', 'purify.min.js')

const MIME = {
  '.js': 'application/javascript',
  '.css': 'text/css',
  '.html': 'text/html',
  '.json': 'application/json',
  '.svg': 'image/svg+xml',
}

const server = http.createServer((req, res) => {
  if (req.url === '/favicon.ico') {
    res.statusCode = 204
    res.end()
    return
  }
  let p = decodeURIComponent((req.url || '/').split('?')[0])
  if (p === '/') p = '/index.html'
  const fp = path.join(repoRoot, p)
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

await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
const port = server.address().port
const purifyUrl = `http://127.0.0.1:${port}/web/node_modules/dompurify/dist/purify.min.js`

const require = createRequire(path.join(PLAYWRIGHT_PATH, 'package.json'))
const { chromium } = require('playwright')
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM_PATH ?? '/usr/local/bin/chromium',
  headless: true,
  args: ['--no-sandbox', '--disable-dev-shm-usage'],
})

const failures = []
const report = { idb: {}, tx: {}, purify: {}, errors: [] }

try {
  const page = await browser.newPage()
  page.on('console', (msg) => console.log('[browser]', msg.text()))
  page.on('pageerror', (err) => {
    report.errors.push('pageerror: ' + err.message)
    console.log('[browser error]', err.message)
  })

  // 1) DOMPurify 从 node_modules 加载（与 web 锁定版本 3.5.2 一致），跑净化断言。
  await page.goto(`http://127.0.0.1:${port}/web/dist/index.html`, { waitUntil: 'load' })
  await page.addScriptTag({ url: purifyUrl })
  await page.waitForFunction(() => typeof DOMPurify !== 'undefined', { timeout: 5000 })

  const purifyResult = await page.evaluate(() => {
    const benign = '<svg viewBox="0 0 10 10"><circle cx="5" cy="5" r="3"/></svg>'
    const malicious =
      '<svg onload="alert(1)" viewBox="0 0 10 10"><script>alert(2)<\/script><a href="javascript:alert(3)">x<\/a><foreignObject/></svg>'
    const cleanBenign = DOMPurify.sanitize(benign, { USE_PROFILES: { svg: true } })
    const cleanMalicious = DOMPurify.sanitize(malicious, {
      USE_PROFILES: { svg: true },
      FORBID_TAGS: ['script', 'foreignObject', 'iframe', 'object', 'embed', 'link', 'meta'],
      FORBID_ATTR: ['onload', 'onclick', 'onerror', 'onmouseover', 'href', 'style'],
      KEEP_CONTENT: true,
    })
    return {
      benignKept: cleanBenign.includes('<circle'),
      scriptRemoved: !cleanMalicious.includes('<script'),
      onloadRemoved: !/onload=/.test(cleanMalicious),
      javascriptHrefRemoved: !/javascript:/.test(cleanMalicious),
      foreignObjectRemoved: !/foreignObject/i.test(cleanMalicious),
    }
  })
  Object.assign(report.purify, purifyResult)

  // 2) 真实 IDB：先建 v11 旧库（仅既有会话存储），再以 v12 应用 schema 打开，校验四新存储与索引。
  report.idb = await page.evaluate(async () => {
    const DB_NAME = 'deepchat-final-probe'
    const openOld = () =>
      new Promise((resolve, reject) => {
        const req = indexedDB.open(DB_NAME, 11)
        req.onupgradeneeded = () => {
          const db = req.result
          for (const name of ['sessions', 'files', 'sessionSummaries', 'sessionsStaging', 'filesStaging']) {
            if (!db.objectStoreNames.contains(name)) db.createObjectStore(name, { keyPath: 'id' })
          }
        }
        req.onsuccess = () => resolve(req.result)
        req.onerror = () => reject(req.error)
      })
    const oldDb = await openOld()
    const oldStores = [...oldDb.objectStoreNames]
    oldDb.close()

    const CARD_INDEXES = ['sourceKind', 'groupId', 'due', 'status', 'deletedAt', 'orphan', 'replyMessageId', 'workspaceId', 'idempotencyKey']
    const GROUP_INDEXES = ['sourceKind', 'sealed', 'state', 'workspaceId', 'sessionId']
    const openV12 = () =>
      new Promise((resolve, reject) => {
        const req = indexedDB.open(DB_NAME, 12)
        req.onupgradeneeded = (event) => {
          const db = req.result
          const ensure = (name, indexes) => {
            const store = db.objectStoreNames.contains(name)
              ? event.target.transaction.objectStore(name)
              : db.createObjectStore(name, { keyPath: 'id' })
            for (const index of indexes) {
              if (!store.indexNames.contains(index)) store.createIndex(index, index)
            }
          }
          ensure('cards', CARD_INDEXES)
          ensure('cardGroups', GROUP_INDEXES)
          ensure('learningWorkspaces', ['archived', 'deletedAt'])
          ensure('learningQas', ['workspaceId', 'replyMessageId'])
        }
        req.onsuccess = () => resolve(req.result)
        req.onerror = () => reject(req.error)
      })
    const db = await openV12()
    const stores = [...db.objectStoreNames]
    const cardIdx = [...db.transaction('cards').objectStore('cards').indexNames]
    db.close()
    return { oldStores, stores, cardIdx, version: 12 }
  })

  // 3) 跨域单事务回滚：同事务写入会话暂存 + 学习批次后显式 abort；重开校验两侧零残留。
  report.tx = await page.evaluate(async () => {
    const DB_NAME = 'deepchat-final-tx'
    const setup = () =>
      new Promise((resolve, reject) => {
        const req = indexedDB.open(DB_NAME, 12)
        req.onupgradeneeded = () => {
          const db = req.result
          for (const name of [
            'sessions', 'sessionsStaging', 'cards', 'cardGroups', 'learningWorkspaces', 'learningQas',
          ]) {
            if (!db.objectStoreNames.contains(name)) db.createObjectStore(name, { keyPath: 'id' })
          }
        }
        req.onsuccess = () => resolve(req.result)
        req.onerror = () => reject(req.error)
      })
    let db = await setup()
    db.close()

    const open = () =>
      new Promise((resolve, reject) => {
        const req = indexedDB.open(DB_NAME, 12)
        req.onsuccess = () => resolve(req.result)
        req.onerror = () => reject(req.error)
      })
    db = await open()

    const stores = ['sessions', 'sessionsStaging', 'cards', 'cardGroups', 'learningWorkspaces', 'learningQas']
    const tx = db.transaction(stores, 'readwrite')
    try {
      await tx.objectStore('sessionsStaging').put({ id: 's-old', title: 'staged' })
      await tx.objectStore('cards').put({ id: 'c-old', sourceKind: 'chat', idempotencyKey: 'k1' })
      throw new Error('injected mid-commit failure')
    } catch {
      tx.abort()
    }
    await new Promise((r) => { tx.oncomplete = r; tx.onerror = r; tx.onabort = r })
    db.close()

    db = await open()
    const count = (store) => new Promise((resolve, reject) => {
      const req = db.transaction(store).objectStore(store).count()
      req.onsuccess = () => resolve(req.result)
      req.onerror = () => reject(req.error)
    })
    const counts = {
      sessions: await count('sessions'),
      sessionsStaging: await count('sessionsStaging'),
      cards: await count('cards'),
      cardGroups: await count('cardGroups'),
      learningWorkspaces: await count('learningWorkspaces'),
      learningQas: await count('learningQas'),
    }
    db.close()
    return { counts, aborted: true }
  })

  const idbChecks = [
    ['v12 四新存储就绪', ['cards', 'cardGroups', 'learningWorkspaces', 'learningQas'].every((s) => report.idb.stores.includes(s))],
    ['cards 索引齐全', ['sourceKind', 'groupId', 'idempotencyKey'].every((i) => report.idb.cardIdx.includes(i))],
    ['事务回滚：会话暂存零残留', report.tx.counts.sessionsStaging === 0],
    ['事务回滚：学习卡零残留', report.tx.counts.cards === 0],
  ]
  const purifyChecks = [
    ['良性 SVG 保留', report.purify.benignKept],
    ['script 剥离', report.purify.scriptRemoved],
    ['onload 剥离', report.purify.onloadRemoved],
    ['javascript: 剥离', report.purify.javascriptHrefRemoved],
    ['foreignObject 剥离', report.purify.foreignObjectRemoved],
  ]

  for (const [name, ok] of [...idbChecks, ...purifyChecks]) {
    if (ok) console.log('PASS ' + name)
    else { failures.push(name); console.log('FAIL ' + name) }
  }
} finally {
  await browser.close()
  server.close()
}

fs.writeFileSync(path.join(here, 'probe-report.json'), JSON.stringify(report, null, 2))

if (failures.length) {
  console.error(`\n探针未通过：${failures.length} 项`)
  process.exit(1)
}
console.log('\n浏览器探针全部通过')
