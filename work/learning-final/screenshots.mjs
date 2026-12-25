// 增量三截图门禁：390×844、deviceScaleFactor=2 → PNG 780×1688。
// 基于最新 web/dist 产物；先清空旧截图，再种子 IDB 后驱动真实 UI 出图。
// 运行：node work/learning-final/screenshots.mjs
import http from 'node:http'
import fs from 'node:fs'
import path from 'node:path'
import { createRequire } from 'node:module'

const PLAYWRIGHT_PATH = '/opt/vm/preinstall/npm-global/lib/node_modules'
const here = path.dirname(new URL(import.meta.url).pathname)
const repoRoot = path.join(here, '..', '..')
const shotsDir = path.join(here, 'screenshots')
const distDir = path.join(repoRoot, 'web', 'dist')

const MIME = {
  '.js': 'application/javascript',
  '.css': 'text/css',
  '.html': 'text/html',
  '.json': 'application/json',
  '.svg': 'image/svg+xml',
  '.woff2': 'font/woff2',
}

fs.rmSync(shotsDir, { recursive: true, force: true })
fs.mkdirSync(shotsDir, { recursive: true })

const server = http.createServer((req, res) => {
  if (req.url === '/favicon.ico') {
    res.statusCode = 204
    res.end()
    return
  }
  let p = decodeURIComponent((req.url || '/').split('?')[0])
  if (p === '/') p = '/index.html'
  const fp = path.join(distDir, p)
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
const base = `http://127.0.0.1:${port}/`

const require = createRequire(path.join(PLAYWRIGHT_PATH, 'package.json'))
const { chromium } = require('playwright')
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM_PATH ?? '/usr/local/bin/chromium',
  headless: true,
  args: ['--no-sandbox', '--disable-dev-shm-usage'],
})

const context = await browser.newContext({
  viewport: { width: 390, height: 844 },
  deviceScaleFactor: 2,
  locale: 'zh-CN',
})
const page = await context.newPage()
const pageErrors = []
page.on('pageerror', (e) => pageErrors.push(e.message))
page.on('console', (m) => {
  if (m.type() === 'error') pageErrors.push('[console] ' + m.text())
})

const manifest = []
const notes = []

async function shoot(name, label) {
  const file = path.join(shotsDir, `${name}.png`)
  await page.screenshot({ path: file, fullPage: false })
  const buf = fs.readFileSync(file)
  const width = buf.readUInt32BE(16)
  const height = buf.readUInt32BE(20)
  const overflow = await page.evaluate(() => {
    const root = document.documentElement
    return { scrollWidth: root.scrollWidth, clientWidth: root.clientWidth }
  })
  manifest.push({ name: `${name}.png`, label, width, height, overflow, pageerrors: pageErrors.length })
  console.log(`SHOT ${name}.png ${width}x${height}`)
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

try {
  // 0. 启动前写入语言与占位 Key（避免 ensureApiKey 自动弹设置）；首次加载（空库）。
  await page.addInitScript(() => {
    localStorage.setItem('chat-demo:locale', 'zh-CN')
    localStorage.setItem('chat-demo:provider', 'anthropic')
    localStorage.setItem('chat-demo:api-key-anthropic', 'probe-dummy-key-not-a-secret')
    localStorage.setItem('chat-demo:api-key-openai', 'probe-dummy-key-not-a-secret')
    localStorage.setItem('chat-demo:api-key', 'probe-dummy-key-not-a-secret')
  })
  await page.goto(base, { waitUntil: 'load' })
  await sleep(1200)
  await shoot('01-welcome', '空会话欢迎页')

  // 1. 种子 IDB：会话 / 摘要 / 卡片 / 组 / 工作区 / QA。
  await page.evaluate(async () => {
    const NOW = Date.now()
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

    const user1 = { id: 'u1', role: 'user', content: '什么是闭包？', files: [], createdAt: NOW - 4000, parentId: null, selectedChildId: 'a1' }
    const asst1 = {
      id: 'a1', role: 'assistant', createdAt: NOW - 3000, model: null, prefix: false,
      status: 'done', search: false, thinking: false, stopReason: 'stop',
      blocks: [{
        type: 'text',
        text: '闭包是函数与其词法作用域的组合。\n\n```mermaid\nflowchart LR\n  A[闭包] --> B[词法作用域]\n  B --> C[外层变量]\n```',
      }],
      parentId: 'u1', selectedChildId: 'u2',
    }
    const user2 = { id: 'u2', role: 'user', content: '举个例子？', files: [], createdAt: NOW - 2000, parentId: 'a1', selectedChildId: 'a2' }
    const asst2 = {
      id: 'a2', role: 'assistant', createdAt: NOW - 1000, model: null, prefix: false,
      status: 'done', search: false, thinking: false, stopReason: 'stop',
      blocks: [{ type: 'text', text: '例如返回内部函数的计数器。' }],
      parentId: 'u2', selectedChildId: null,
    }
    const session = {
      id: 's1', title: '闭包讨论', createdAt: NOW - 4000, updatedAt: NOW - 1000,
      messages: [user1, asst1, user2, asst2], rootMessageId: 'u1',
    }
    const summary = { id: 's1', title: '闭包讨论', createdAt: NOW - 4000, updatedAt: NOW - 1000 }
    await put('sessions', session)
    await put('sessionSummaries', summary)

    const card = (over) => ({
      id: 'card-x', source: {
        kind: 'chat', sessionId: 's1', questionMessageId: 'u1', replyMessageId: 'a1',
        sourceHash: 'h1', sourceRefs: [], capturedAt: NOW,
      },
      groupId: null, seq: 1, kind: 'qa', front: '问题', backText: '回答', backBlocks: [],
      cloze: { slots: [] }, tags: [], snapshot: { front: '问题', backText: '回答' },
      status: 'new', interval: 0, ease: 2.5, due: NOW, reps: 0, lapses: 0,
      lastRating: null, history: [], idempotencyKey: 'k-x', createdAt: NOW, updatedAt: NOW,
      deletedAt: null, orphan: false, sourceKind: 'chat', sessionId: 's1', replyMessageId: 'a1',
      ...over,
    })

    // 组 A 两张正式卡
    await put('cardGroups', {
      id: 'g1', sourceKind: 'chat', sessionId: 's1', firstAt: NOW, cardIds: ['g-card-1', 'g-card-2', 'svg-card-1', 'bad-card-1'],
      mode: 'A', state: 'reviewing', sealed: false, failedRounds: 0, createdAt: NOW, updatedAt: NOW,
    })
    await put('cards', card({
      id: 'g-card-1', groupId: 'g1', seq: 1, front: '闭包是什么？', backText: '函数与其词法作用域的组合。',
      idempotencyKey: 'k-g1', replyMessageId: 'a1', due: NOW - 1000,
      source: { kind: 'chat', sessionId: 's1', questionMessageId: 'u1', replyMessageId: 'a1', sourceHash: 'h1', capturedAt: NOW, sourceRefs: [{ messageId: 'u1', role: 'user', excerpt: '什么是闭包？' }] },
    }))
    await put('cards', card({
      id: 'g-card-2', groupId: 'g1', seq: 2, front: '闭包能保存什么？', backText: '保存外层变量引用。',
      idempotencyKey: 'k-g2', replyMessageId: 'a2', due: NOW - 1000,
    }))
    // 独立卡（模式 B）
    await put('cards', card({
      id: 'b-card-1', front: '什么是作用域？', backText: '标识符的可见范围。', idempotencyKey: 'k-b1',
    }))
    // 候选卡（挖空题面，候选编辑器展示类型选择 / 挖空文本 / 来源删除）
    await put('cards', card({
      id: 'cand-1', status: 'candidate', kind: 'cloze',
      front: '==闭包== 是函数与词法作用域的组合', backText: '闭包是函数与其词法作用域的组合。',
      idempotencyKey: 'k-c1', tags: ['闭包'],
      source: { kind: 'chat', sessionId: 's1', questionMessageId: 'u2', replyMessageId: 'a2', sourceHash: 'h2', capturedAt: NOW, sourceRefs: [{ messageId: 'u2', role: 'user', excerpt: '举个例子？' }, { messageId: 'a2', role: 'assistant', excerpt: '例如返回内部函数的计数器。' }] },
    }))
    // 回收站卡（已软删，独立展示恢复入口，与正式卡管理列表区分）
    await put('cards', card({
      id: 'trash-1', front: '回收站：此卡已软删，可恢复', backText: '不再复习，恢复后回到正式卡列表。', deletedAt: NOW, idempotencyKey: 'k-t1',
    }))
    // 延后到期的填充正式卡：撑高管理列表，使回收站区段需要滚动才能到达（不进入到期复习队列）
    for (let i = 1; i <= 8; i++) {
      await put('cards', card({
        id: 'pad-card-' + i, front: '补充正式卡 ' + i, backText: '延后到期，仅用于管理列表排布。',
        idempotencyKey: 'k-pad-' + i, due: NOW + 30 * 86_400_000,
      }))
    }
    // 学习域卡
    await put('learningWorkspaces', {
      id: 'default-workspace', title: '学习工作区', scope: 'general', brief: '', sources: [], starters: [],
      route: [], preparing: false, createdAt: NOW, updatedAt: NOW, archived: false, deletedAt: null,
    })
    await put('learningQas', {
      id: 'qa1', workspaceId: 'default-workspace', sessionId: 'default', questionMessageId: 'lq1', replyMessageId: 'lr1',
      replyParentId: null, q: '学习问题：什么是栈？', text: '栈是后进先出的线性结构。', blocks: [], status: 'done',
      sourceHash: '00000000', createdAt: NOW,
    })
    await put('cards', card({
      id: 'learn-card-1', sourceKind: 'learning', workspaceId: 'default-workspace', source: {
        kind: 'learning', workspaceId: 'default-workspace', qaRecordId: 'qa1', sourceHash: '00000000', capturedAt: NOW, sourceRefs: [],
      },
      front: '什么是栈？', backText: '后进先出的线性结构。', idempotencyKey: 'k-l1',
    }))
    // 含良性 SVG 的图卡（并入连续组，便于在复习卡面展示 SafeSvg）
    await put('cards', card({
      id: 'svg-card-1', groupId: 'g1', seq: 3, front: '流程图示意', backText: '见下图',
      idempotencyKey: 'k-s1', due: NOW - 1000,
      backBlocks: [{ type: 'view', kind: 'draw', svg: '<svg viewBox="0 0 120 60"><rect x="10" y="10" width="40" height="30" rx="4"/><circle cx="90" cy="25" r="12"/></svg>' }],
    }))
    // 恶意 / 未知视图，触发 SafeSvg 降级占位
    await put('cards', card({
      id: 'bad-card-1', groupId: 'g1', seq: 4, front: '恶意 SVG', backText: '应被拦截',
      idempotencyKey: 'k-bad', due: NOW - 1000,
      backBlocks: [{ type: 'view', kind: 'mystery', svg: '<svg onload="alert(1)"><script>alert(2)<\/script></svg>' }],
    }))
    db.close()
  })

  await page.reload({ waitUntil: 'load' })
  await sleep(1200)

  // 打开侧边栏抽屉（移动端布局），再点记忆卡片入口。抽屉已展开时避免重复点菜单被遮罩拦截。
  const drawerOpen = () =>
    page.evaluate(() => Boolean(document.querySelector('[class*="drawerMask"]')))
  const openDrawer = async () => {
    if (await drawerOpen()) return
    const menu = page.getByRole('button', { name: '打开边栏' })
    if (await menu.count()) {
      await menu.click()
      await sleep(300)
    }
  }
  const openPanel = async () => {
    await openDrawer()
    const btn = page.getByRole('button', { name: '记忆卡片' }).first()
    if (await btn.count()) await btn.click()
    await sleep(500)
  }

  await openPanel()
  await shoot('02-review-group', '复习：连续组 A 卡组')

  // 候选编辑
  await page.getByRole('button', { name: '候选' }).first().click()
  await sleep(400)
  await shoot('03-candidate-editor', '候选卡编辑（类型 / 正反面 / 挖空题面 / 标签 / 来源引用删除）')

  // 管理（正式卡，列表顶部）
  await page.getByRole('button', { name: '管理' }).first().click()
  await sleep(400)
  await page.evaluate(() => {
    const scroller = document.querySelector('aside [class*="content"]')
    if (scroller) scroller.scrollTop = 0
  })
  await shoot('04-manage', '管理：正式卡列表（未软删）')

  // 回收站：滚动到回收区段，独立呈现软删记录与恢复入口
  await page.evaluate(() => {
    const scroller = document.querySelector('aside [class*="content"]')
    if (!scroller) return
    const title = [...scroller.querySelectorAll('div')].find(
      (d) => d.textContent && d.textContent.trim().startsWith('回收站')
    )
    if (title) {
      const sc = scroller.getBoundingClientRect()
      const tt = title.getBoundingClientRect()
      scroller.scrollTop += tt.top - sc.top - 16
    }
  })
  await sleep(300)
  await shoot('05-trash', '管理：回收站区段（软删记录 + 恢复入口）')

  // 学习工作区
  await page.getByRole('button', { name: '学习工作区' }).first().click()
  await sleep(400)
  await shoot('06-workspace', '学习工作区问答列表')

  // 退出面板，回到会话；打开已种子会话进入消息区。
  await page.getByRole('button', { name: '关闭' }).first().click()
  await sleep(300)
  await openDrawer()
  const sessionItem = page.getByText('闭包讨论').first()
  if (await sessionItem.count()) {
    await sessionItem.click()
    await sleep(800)
  }
  await shoot('07-chat-session', '普通聊天会话（含 Mermaid 助手回复与操作入口）')

  // 会话策略：在当前会话上下文中打开卡片面板，展示会话策略与卡组形态（模式 A/B）选择。
  await openPanel()
  await sleep(400)
  await shoot('07b-session-policy', '会话策略：策略覆盖 + 连续组/独立卡（模式 A/B）选择')
  await page.getByRole('button', { name: '关闭' }).first().click()
  await sleep(300)

  // 进入多选模式
  const selectEntry = page.getByRole('button', { name: '多选成卡' }).first()
  if (await selectEntry.count()) {
    await selectEntry.click()
    await sleep(300)
    const checkbox = page.getByRole('checkbox', { name: '勾选该回复' }).first()
    if (await checkbox.count()) {
      await checkbox.click()
      await sleep(200)
    }
    await shoot('08-multi-select', '消息区多选：勾选框 + 批量成卡条（已选 1 条）')
  } else {
    notes.push('未找到多选入口按钮')
  }

  // 设置：全局卡片策略（抽屉 → 设置 → 通用设置 → 滚动到卡片策略）
  await page.goto(base, { waitUntil: 'load' })
  await sleep(1000)
  await openDrawer()
  const settingsBtn = page.getByRole('button', { name: '设置' }).first()
  if (await settingsBtn.count()) {
    await settingsBtn.click()
    await sleep(500)
    await page.evaluate(() => {
      const panel = document.querySelector('[role="tabpanel"]')
      if (panel) panel.scrollTop = panel.scrollHeight
    })
    await sleep(300)
    await shoot('09-settings-policy', '全局设置：记忆卡片策略（总开关/自动/手动/默认模式）')
    // 关闭设置弹窗，避免遮罩阻挡后续面板操作。
    await page.getByRole('button', { name: '关闭' }).first().click()
    await sleep(300)
  } else {
    notes.push('未找到设置入口')
  }

  // 图卡 / 降级：回到面板复习，展开答案，抓良性 SVG 与恶意/未知视图降级占位。
  await openPanel()
  await sleep(300)
  const reveals = () => page.getByRole('button', { name: '显示答案' })
  while (await reveals().count()) {
    await reveals().first().click()
    await sleep(150)
  }
  await sleep(200)
  await shoot('10-diagram-and-fallback', '图卡：良性 SVG 与恶意/未知视图降级占位')
} catch (error) {
  notes.push('screenshot 异常: ' + (error && error.message ? error.message : String(error)))
  console.error(error)
} finally {
  await browser.close()
  server.close()
}

const valid = manifest.every((m) => m.width === 780 && m.height === 1688)
fs.writeFileSync(
  path.join(here, 'screenshot-manifest.json'),
  JSON.stringify({ manifest, notes, pageErrors, allDimensions: valid }, null, 2)
)
console.log(`\n截图 ${manifest.length} 张；尺寸全部 780×1688: ${valid}`)
if (notes.length) console.log('notes:', notes)
