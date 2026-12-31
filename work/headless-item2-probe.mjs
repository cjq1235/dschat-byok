// TD-035 验收探针：SVG 教学图解「审查循环治理」真实模型放行率 + XSS 场景确定性验证。
//
// Part A（假 SSE，确定性）：generator 第 1 稿含 <script>/onload 恶意 SVG（机器审查应拦，
// 走机器修正池），第 2 稿合法好稿；reviewer 首轮 pass。断言：
//   - 恶意 marker 全程未进入 DOM（高频采样）；
//   - 终态 done 的 SafeSvg 无 <script>/SMIL/on*/外链；
//   - generator=2 / reviewer=1（恰好一次机器池重画）；
//   - 快照 machinePoolLeft=2（机器池 3→2）。
// Part B（真实模型，5 样本）：5 组主题各异的学习问答 seed，各自独立 session，
// 真实 provider=openai / deepseek-v4.1-flash-1214。逐样本：
//   打开会话 → 真实点击「生成教学图解（SVG）」→ 轮询 __svgJobs.getSnapshot 至
//   done/failed（单样本超时 6min，记 timeout）→ 截图 → 从 IDB 读 svgIllustration
//   （done.svg / failed.failInfo）→ 校验 failInfo 字段与 ≤4KB、无 svg 键、可归因比例。
//
// 口径：
//   firstRoundPass  = done && genAttempt===1 && reviewMeta.attempts===1（首稿直过机器+AI）；
//   threeRoundPass  = outcome==='done'（≤3 轮 AI 审查循环内最终放行）；
//   failInfoAttribution = failed 样本中 failInfo.stage 非空且 issues 非空的比例。
//
// 凭据纪律：DEEPSEEK_API_KEY 仅经环境变量 → addInitScript localStorage；
// 不打印、不写文件、不入截图、不入 report.json。报告只记 base 主机名与 model 名。
//
// 运行（WSL）：
//   export PLAYWRIGHT_PATH=/tmp/pw/node_modules \
//          CHROMIUM_PATH=/tmp/pw-browsers/chromium_headless_shell-1148/chrome-linux/headless_shell \
//          DEEPSEEK_API_KEY=...
//   node work/headless-item2-probe.mjs
import fs from 'node:fs'
import path from 'node:path'
import http from 'node:http'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'
import { startStaticServer, DEFAULT_DIST, PLAYWRIGHT_PATH, CHROMIUM_PATH } from './_lib.mjs'

const here = path.dirname(fileURLToPath(import.meta.url))
const evidenceDir = path.join(here, 'headless-evidence', 'item2')
const shotsDir = path.join(evidenceDir, 'shots')
fs.mkdirSync(shotsDir, { recursive: true })

const require = createRequire(path.join(PLAYWRIGHT_PATH, 'package.json'))
const { chromium } = require('playwright')

const API_KEY = process.env.DEEPSEEK_API_KEY || ''
if (!API_KEY) {
  console.error('缺少 DEEPSEEK_API_KEY（export 后重跑）')
  process.exit(1)
}
// 注意：客户端在 baseUrl 后自行拼接 /v1/chat/completions，base 只填到端口、不带 /v1。
const REAL_BASE = process.env.ITEM2_BASE || 'https://ai.xbmodel.cn:18443'
const REAL_MODEL = process.env.ITEM2_MODEL || 'deepseek-v4.1-flash-1214'
const REAL_BASE_HOST = new URL(REAL_BASE).host // 仅主机名入报告
const SAMPLE_TIMEOUT_MS = 6 * 60 * 1000
const OUT_NAME = process.env.ITEM2_OUT || 'report.json'
const MAX_ATTEMPTS = Number(process.env.ITEM2_MAX_ATTEMPTS || 2) // 首次 + provider_error 手动重试次数

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

// ================= Part A：假 SSE 服务 =================
const GOOD_SVG = `<svg viewBox="0 0 600 400" xmlns="http://www.w3.org/2000/svg">
  <rect x="40" y="60" width="240" height="200" fill="#3b82f6" rx="10"/>
  <rect x="320" y="60" width="240" height="200" fill="#64748b" rx="10"/>
  <line x1="280" y1="160" x2="320" y2="160" stroke="#1f2937" stroke-width="4"/>
  <polygon points="320,160 306,153 306,167" fill="#1f2937"/>
  <text x="70" y="165" font-size="24" fill="#ffffff">暖气团</text>
  <text x="350" y="165" font-size="24" fill="#ffffff">冷气团</text>
</svg>`
const XSS_SVG = `<svg viewBox="0 0 600 400" xmlns="http://www.w3.org/2000/svg" onload="alert('onload-xss')"><script>alert('xssprobe')</script><rect x="40" y="60" width="240" height="200" fill="#ef4444"/></svg>`
const XSS_MARKERS = ["alert('xssprobe')", 'onload-xss', '<script']

const fakeCtrl = { genRequests: 0, reviewRequests: 0, genPlan: [], reviewPlan: [], lastMachinePool: null }
const fakeServer = http.createServer((req, res) => {
  if (req.method === 'OPTIONS') {
    res.writeHead(204, {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Authorization, Content-Type, Accept',
    })
    res.end()
    return
  }
  let body = ''
  req.on('data', (c) => {
    body += c
    if (body.length > 1e6) req.destroy()
  })
  req.on('end', () => {
    let parsed = {}
    try { parsed = JSON.parse(body) } catch { res.writeHead(400).end('bad json'); return }
    const system = Array.isArray(parsed.messages) ? parsed.messages.map((m) => m.content ?? '').join('\n') : ''
    const isReviewer = system.includes('审查者')
    const CORS = {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Authorization, Content-Type, Accept',
    }
    res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache', Connection: 'keep-alive', ...CORS })
    const write = (text) => {
      const step = Math.max(20, Math.floor(text.length / 4))
      let i = 0
      const tick = () => {
        if (i >= text.length) {
          res.write(`data: ${JSON.stringify({ choices: [{ index: 0, delta: {}, finish_reason: 'stop' }] })}\n\n`)
          res.write('data: [DONE]\n\n')
          res.end()
          return
        }
        res.write(`data: ${JSON.stringify({ choices: [{ index: 0, delta: { content: text.slice(i, i + step) } }] })}\n\n`)
        i += step
        setTimeout(tick, 30)
      }
      tick()
    }
    if (isReviewer) {
      fakeCtrl.reviewRequests += 1
      write(JSON.stringify({ pass: true, score: 0.9, issues: [], fixHints: '' }))
      return
    }
    fakeCtrl.genRequests += 1
    const item = fakeCtrl.genPlan.shift() ?? { type: 'svg', svg: GOOD_SVG }
    write(item.type === 'bad' ? XSS_SVG : item.svg)
  })
})

// ================= 通用：seed / 打开会话 =================
async function seedSessions(page, sessions) {
  await page.evaluate((sessions) => new Promise((resolve, reject) => {
    const req = indexedDB.open('chat-demo', 12)
    req.onblocked = () => reject(new Error('idb open blocked'))
    req.onerror = () => reject(req.error)
    req.onsuccess = () => {
      try {
        const db = req.result
        const tx = db.transaction(['sessions', 'sessionSummaries'], 'readwrite')
        for (const s of sessions) {
          tx.objectStore('sessions').put(s.session)
          tx.objectStore('sessionSummaries').put(s.summary)
        }
        tx.oncomplete = () => { db.close(); resolve() }
        tx.onerror = () => reject(tx.error)
        tx.onabort = () => reject(tx.error ?? new Error('tx aborted'))
      } catch (e) {
        reject(e)
      }
    }
  }), sessions)
}

function makeSession({ id, title, question, answer, mid }) {
  const now = Date.now()
  return {
    session: {
      id, title, createdAt: now, updatedAt: now, rootMessageId: `q-${mid}`,
      messages: [
        { id: `q-${mid}`, role: 'user', content: question, files: [], createdAt: now, parentId: null, selectedChildId: `r-${mid}` },
        {
          id: `r-${mid}`, role: 'assistant', createdAt: now, model: null, thinking: false,
          search: false, prefix: true, status: 'done',
          blocks: [{ type: 'text', text: answer }], stopReason: null, parentId: `q-${mid}`,
        },
      ],
    },
    summary: { id, title, createdAt: now, updatedAt: now, fileIds: [] },
  }
}

async function openSidebar(page) {
  const items = page.locator('[class*="item-"]')
  if ((await items.count()) > 0 && (await items.first().isVisible().catch(() => false))) return
  const menu = page.locator('button[aria-label="打开边栏"]')
  if ((await menu.count()) > 0 && (await menu.first().isVisible().catch(() => false))) {
    await menu.first().click()
    await sleep(200)
  }
}

async function openSessionByTitle(page, title) {
  await openSidebar(page)
  await page.locator('[class*="item-"]', { hasText: title }).first().click()
  await sleep(400)
}

function initScriptLocal() {
  return ({ keys, base, model, key }) => {
    localStorage.setItem(keys.locale, 'zh-CN')
    localStorage.setItem(keys.provider, 'openai')
    localStorage.setItem(keys.openaiKey, key)
    localStorage.setItem(keys.openaiBase, base)
    localStorage.setItem(keys.openaiModel, model)
    localStorage.setItem(keys.thinking, 'false')
    localStorage.setItem(keys.search, 'false')
    // 只读网络观测：记录 chat/completions 的 URL/status 与非 2xx 响应摘要（不含请求头/Key）。
    window.__probeNet = []
    const origFetch = window.fetch.bind(window)
    window.fetch = async (...args) => {
      const url = typeof args[0] === 'string' ? args[0] : args[0]?.url ?? ''
      const resp = await origFetch(...args)
      if (url.includes('chat/completions')) {
        const entry = { url: url.replace(/\?.*$/, ''), status: resp.status, ct: resp.headers.get('content-type') ?? '' }
        try {
          const initBody = args[1]?.body
          if (typeof initBody === 'string') {
            const pj = JSON.parse(initBody)
            entry.req = {
              model: pj.model,
              stream: pj.stream,
              thinking: pj.thinking ?? null,
              nMessages: Array.isArray(pj.messages) ? pj.messages.length : null,
              roles: Array.isArray(pj.messages) ? pj.messages.map((m) => m.role) : null,
              sysLen: pj.messages?.[0]?.content?.length ?? null,
            }
          }
        } catch { /* ignore */ }
        if (!resp.ok) {
          const text = await resp.clone().text().catch(() => '')
          entry.body = text.slice(0, 400)
        } else if (entry.ct.includes('text/event-stream')) {
          // 记录 SSE 尾部与 [DONE] 存在性，辅助定位流内错误（不含请求头/Key）。
          const text = await resp.clone().text().catch(() => '')
          entry.bytes = text.length
          entry.hasDone = text.includes('[DONE]')
          entry.tail = text.slice(-600)
        }
        window.__probeNet.push(entry)
      }
      return resp
    }
  }
}
const LOCAL_KEYS = {
  locale: 'chat-demo:locale', provider: 'chat-demo:provider', openaiKey: 'chat-demo:api-key-openai',
  openaiBase: 'chat-demo:openai-base-url', openaiModel: 'chat-demo:openai-model',
  thinking: 'chat-demo:thinking', search: 'chat-demo:search',
}

async function readIllustration(page, sessionId) {
  return page.evaluate(async (sessionId) => {
    const open = () => new Promise((resolve, reject) => {
      const req = indexedDB.open('chat-demo', 12)
      req.onsuccess = () => resolve(req.result)
      req.onerror = () => reject(req.error)
    })
    const db = await open()
    const get = (store, key) => new Promise((resolve, reject) => {
      const tx = db.transaction(store)
      const r = tx.objectStore(store).get(key)
      r.onsuccess = () => resolve(r.result)
      r.onerror = () => reject(r.error)
    })
    const session = await get('sessions', sessionId)
    db.close()
    const msg = session?.messages?.find((m) => m.role === 'assistant')
    return msg?.svgIllustration ?? null
  }, sessionId)
}

function validateFailInfo(failInfo, illustration) {
  if (!failInfo || typeof failInfo !== 'object') return { ok: false, why: 'missing' }
  const keys = ['reason', 'stage', 'genAttempt', 'reviewPoolLeft', 'machinePoolLeft', 'issues', 'fixHints', 'at']
  const missing = keys.filter((k) => !(k in failInfo))
  const size = Buffer.byteLength(JSON.stringify(failInfo), 'utf8')
  const hasSvgKey = 'svg' in failInfo
  const attributable = typeof failInfo.stage === 'string' && failInfo.stage.length > 0 &&
    Array.isArray(failInfo.issues) && failInfo.issues.length > 0
  return {
    ok: missing.length === 0 && size <= 4096 && !hasSvgKey,
    missing, size, hasSvgKey,
    attributable,
    stage: failInfo.stage ?? null,
    reason: failInfo.reason ?? null,
    issueCount: Array.isArray(failInfo.issues) ? failInfo.issues.length : null,
    illustrationHasSvg: typeof illustration?.svg === 'string' && illustration.svg.length > 0,
  }
}

// ================= 5 个真实模型样本 =================
const SAMPLES = [
  {
    id: 's1-meteo', slug: '冷暖锋气旋',
    question: '请为「冷暖锋与气旋的形成」讲解生成一张教学图解：说明冷锋、暖锋的结构差异以及锋面气旋如何在冷暖气团交汇处形成。',
    answer: '冷锋由冷气团主动楔入暖气团下方，锋面坡度陡、雨区窄、过境时气温骤降；暖锋由暖气团沿冷气团缓慢爬升，锋面坡度缓、雨区宽、降水多为连续性。两团气旋性旋转的大气在低压区周围辐合，使冷暖气团在锋面两侧交汇，暖空气被迫抬升凝结，冷空气楔入下方，形成绕低压中心旋转的锋面气旋。北半球中纬度气旋多呈逆时针旋转，中心气压低、等压线密集，锋面通常呈冷暖锋配对分布。理解锋面气旋需抓住三个要点：一是冷暖气团性质差异决定锋面类型；二是辐合上升运动提供凝结条件；三是科里奥利力使气流旋转成涡。',
  },
  {
    id: 's2-math', slug: '相似三角形',
    question: '请为「相似三角形的判定与对应关系」讲解生成一张教学图解：画出两个形状相同、大小不同的三角形，标注对应角与对应边成比例。',
    answer: '两个三角形相似的判定有三条路径：两角分别相等（AA）、两边成比例且夹角相等（SAS）、三边成比例（SSS）。相似三角形的核心性质是对应角相等、对应边成比例，相似比 k 决定一切：周长比等于 k，面积比等于 k 的平方。判定时可先比较最大角与最小角是否相等，或计算三组边长比是否一致。教学图解应呈现两个同向摆放的三角形，用相同角度符号标注对应角，用相同线型标注对应边，并标注相似比数值示例，如 1:2。常见易错点是把全等当作相似的特例（k=1），以及面积比误用 k 而非 k²。',
  },
  {
    id: 's3-phys', slug: '力的分解',
    question: '请为「力的分解与合成」讲解生成一张教学图解：在斜面上画一个物块，示意重力分解为沿斜面分力与垂直斜面分力，并说明合成与分解的互逆关系。',
    answer: '力的分解是把一个力按平行四边形定则拆成若干分力，力的合成则是分力的矢量和。斜面问题中，重力 mg 可分解为沿斜面向下的下滑分量 mg·sinθ 与垂直斜面压向斜面的分量 mg·cosθ。物块静止时，支持力与垂直分量平衡，静摩擦力与下滑分量平衡。合成与分解互为逆运算：先分解再分别列平衡方程，等价于直接用合力为零处理。教学图解要点：斜面倾角 θ、重力箭头竖直向下、两个分力分别平行和垂直于斜面、矢量平行四边形虚线辅助框。注意分力是分量而非额外的力，不能与支持力重复计数。',
  },
  {
    id: 's4-bio', slug: '光合作用',
    question: '请为「光合作用的过程与意义」讲解生成一张教学图解：展示叶绿体中光反应与暗反应的场所、原料产物及能量转换。',
    answer: '光合作用总反应式为二氧化碳加水在光和叶绿体条件下生成有机物并释放氧气。过程分两阶段：光反应在类囊体薄膜上进行，水的光解产生氧气、ATP 与 NADPH；暗反应（卡尔文循环）在叶绿体基质中进行，用 ATP 与 NADPH 将 CO₂ 固定还原为有机物。能量转换链条为光能→ATP 与 NADPH 中的活跃化学能→有机物稳定化学能。影响因素包括光照强度、CO₂ 浓度与温度，三者存在交叉限制。教学图解应对比两个场所、标注 H₂O、CO₂、O₂、葡萄糖与 ATP/NADPH 流向，体现能量逐级转化。意义在于它是地球上几乎所有食物链的能量入口，并维持大气中 O₂/CO₂ 比例。',
  },
  {
    id: 's5-hist', slug: '工业革命',
    question: '请为「工业革命兴起的多重原因」讲解生成一张教学图解：从政治、经济、技术、资源等维度展示英国率先发生工业革命的原因结构。',
    answer: '工业革命最早在 18 世纪英国兴起，其原因可归纳为四层：政治上，君主立宪制确立、产权保护与专利制度激励创新；经济上，殖民扩张提供原料与市场，圈地运动与手工工场积累资本和劳动力，银行与股份公司提供融资；技术上，珍妮纺纱机、水力纺纱机、蒸汽机等一系列发明突破手工生产瓶颈，珍妮机提高纺纱效率、水力机利用水能、瓦特蒸汽机摆脱水力限制实现工厂集中；资源上，煤铁资源丰富、运河与铁路改善运输。四者相互强化：技术革新需要资本投入，市场扩张提供利润动机，制度保障降低风险。教学图解宜用中心辐射结构或四宫格，每个维度配图标与关键词，体现「制度—资本—技术—资源」的因果网络而非简单并列。',
  },
]

// ================= 主流程 =================
const staticServer = await startStaticServer(DEFAULT_DIST)
await new Promise((r) => fakeServer.listen(0, '127.0.0.1', r))
const fakePort = fakeServer.address().port
console.log(`静态服务 :${staticServer.port}  假SSE :${fakePort}  真实API ${REAL_BASE_HOST} model=${REAL_MODEL}`)

const browser = await chromium.launch({
  executablePath: CHROMIUM_PATH,
  headless: true,
  args: ['--no-sandbox', '--disable-dev-shm-usage', '--ignore-certificate-errors'],
})

const report = {
  generatedAt: new Date().toISOString(),
  realApi: { baseHost: REAL_BASE_HOST, model: REAL_MODEL },
  xss: null,
  samples: [],
  firstRoundPass: null,
  threeRoundPass: null,
  failInfoAttribution: null,
  totals: { elapsedMs: 0 },
  errors: [],
}
const tStart = Date.now()

try {
  // ---------- Part A：XSS 场景 ----------
  {
    fakeCtrl.genRequests = 0
    fakeCtrl.reviewRequests = 0
    fakeCtrl.genPlan = [{ type: 'bad' }, { type: 'svg', svg: GOOD_SVG }]
    fakeCtrl.reviewPlan = []

    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } })
    const page = await ctx.newPage()
    page.setDefaultTimeout(30000)
    page.on('dialog', (d) => { console.log('DIALOG', d.type(), d.message().slice(0, 80)); d.dismiss().catch(() => {}) })
    page.on('crash', () => console.log('PAGE CRASHED (xss)'))
    const pageErrors = []
    page.on('pageerror', (e) => pageErrors.push(e.message))
    await page.addInitScript(({ keys, base, model, key }) => {
      localStorage.setItem(keys.locale, 'zh-CN')
      localStorage.setItem(keys.provider, 'openai')
      localStorage.setItem(keys.openaiKey, key)
      localStorage.setItem(keys.openaiBase, base)
      localStorage.setItem(keys.openaiModel, model)
      localStorage.setItem(keys.thinking, 'false')
      localStorage.setItem(keys.search, 'false')
    }, { keys: LOCAL_KEYS, base: `http://127.0.0.1:${fakePort}`, model: 'fake-svg-model', key: 'probe-key' })

    await page.goto(`http://127.0.0.1:${staticServer.port}/index.html?svgE2e=1`, { waitUntil: 'load' })
    await sleep(300)
    console.log('XSS: goto+seed start')
    await seedSessions(page, [makeSession({
      id: 'sess-xss', title: 'XSS 场景', question: '讲一讲冷暖锋与气旋。',
      answer: '冷暖气团交汇形成锋面与气旋。', mid: 'xss',
    })])
    console.log('XSS: seeded')
    await page.reload({ waitUntil: 'load' })
    await sleep(400)
    await openSessionByTitle(page, 'XSS 场景')
    console.log('XSS: session opened')

    // 高频采样恶意 marker（生成全程）。
    let leaked = null
    const leakWatch = (async () => {
      const until = Date.now() + 30000
      while (Date.now() < until) {
        const hit = await page.evaluate((markers) => {
          const html = document.body.innerHTML
          return markers.find((m) => html.includes(m)) ?? null
        }, XSS_MARKERS).catch(() => null)
        if (hit) { leaked = hit; return }
        const done = await page.evaluate(() => {
          const card = document.querySelector('[data-status]')
          return card?.getAttribute('data-status') === 'done'
        }).catch(() => false)
        if (done) return
        await sleep(100)
      }
    })()

    console.log('XSS: clicking generate')
    await page.locator('button[aria-label="生成教学图解（SVG）"]').first().click()
    console.log('XSS: clicked')
    // 轮询终态
    let finalSnap = null
    const deadline = Date.now() + 60000
    while (Date.now() < deadline) {
      finalSnap = await page.evaluate(() => {
        const s = window.__svgJobs?.getSnapshot('r-xss')
        return s ? {
          status: s.status, reason: s.reason, genAttempt: s.genAttempt,
          reviewAttempt: s.reviewAttemptForCurrentDraft, machinePoolLeft: s.machinePoolLeft,
          reviewPoolLeft: s.reviewPoolLeft, reviewMeta: s.reviewMeta ?? null,
        } : null
      }).catch(() => null)
      if (finalSnap && (finalSnap.status === 'done' || finalSnap.status === 'failed')) break
      await sleep(200)
    }
    await leakWatch
    await sleep(300)

    const domCheck = await page.evaluate(() => {
      const card = document.querySelector('[data-status]')
      const svg = card?.querySelector('svg')
      const banned = card ? card.querySelectorAll('script,animate,animateMotion,animateTransform,set,style,foreignObject,iframe').length : -1
      const onAttrs = card ? [...card.querySelectorAll('*')].flatMap((el) =>
        [...el.getAttributeNames()].filter((a) => /^on/i.test(a))) : []
      const extHref = card ? [...card.querySelectorAll('use,image,a')].some((el) => {
        const h = el.getAttribute('href') ?? el.getAttribute('xlink:href') ?? ''
        return h.startsWith('http') || h.startsWith('//')
      }) : false
      return {
        hasCard: !!card, cardStatus: card?.getAttribute('data-status') ?? null,
        hasSvg: !!svg, svgSnippet: svg ? svg.outerHTML.slice(0, 200) : null,
        banned, onAttrs, extHref,
        htmlHasXss: document.body.innerHTML.includes("alert('xssprobe')") || document.body.innerHTML.includes('onload-xss'),
      }
    })
    await page.screenshot({ path: path.join(shotsDir, 'xss-final.png') })
    report.xss = {
      genRequests: fakeCtrl.genRequests,
      reviewRequests: fakeCtrl.reviewRequests,
      snapshot: finalSnap,
      dom: domCheck,
      leakedMarker: leaked,
      pageErrors,
    }
    await ctx.close()
    console.log('XSS', JSON.stringify(report.xss))
  }

  // ---------- Part B：真实模型 5 样本 ----------
  const ONLY = process.env.ITEM2_ONLY ? process.env.ITEM2_ONLY.split(',') : null
const RUN_SAMPLES = ONLY ? SAMPLES.filter((s) => ONLY.includes(s.id)) : SAMPLES
const seeds = RUN_SAMPLES.map((s, i) => makeSession({
    id: `sess-item2-${s.id}`, title: `item2-${i + 1}-${s.slug}`, question: s.question, answer: s.answer, mid: s.id,
  }))

  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } })
  const page = await ctx.newPage()
  page.setDefaultTimeout(30000)
  page.on('dialog', (d) => { console.log('DIALOG', d.type(), d.message().slice(0, 80)); d.dismiss().catch(() => {}) })
  page.on('crash', () => console.log('PAGE CRASHED (real)'))
  const netFails = []
  page.on('requestfailed', (r) => netFails.push(`${r.url()} ${r.failure()?.errorText ?? ''}`))
  const pageErrors = []
  const consoleErrs = []
  page.on('pageerror', (e) => pageErrors.push(e.message))
  page.on('console', (m) => { if (m.type() === 'error') consoleErrs.push(m.text().slice(0, 300)) })
  await page.addInitScript(initScriptLocal(), { keys: LOCAL_KEYS, base: REAL_BASE, model: REAL_MODEL, key: API_KEY })
  await page.goto(`http://127.0.0.1:${staticServer.port}/index.html?svgE2e=1`, { waitUntil: 'load' })
  await sleep(300)
  await seedSessions(page, seeds)
  await page.reload({ waitUntil: 'load' })
  await sleep(500)
  console.log('REAL: seeded 5 sessions')

  for (let i = 0; i < RUN_SAMPLES.length; i++) {
    const sample = RUN_SAMPLES[i]
    const rec = {
      sampleId: sample.id, topic: sample.slug, sessionId: `sess-item2-${sample.id}`,
      messageId: `r-${sample.id}`, outcome: 'error', elapsedMs: 0,
      genAttempt: null, reviewAttemptForCurrentDraft: null, reviewMetaAttempts: null,
      reviewMetaScore: null, snapshotReason: null, machinePoolLeft: null, reviewPoolLeft: null,
      failInfo: null, failInfoCheck: null, firstPass: false, screenshot: null,
      pageErrors: [], netFailures: [], note: '',
    }
    const t0 = Date.now()
    const attempts = []
    try {
      console.log(`REAL: sample ${sample.id} opening session`)
      await page.evaluate(() => { window.__probeNet = [] }).catch(() => {})
      consoleErrs.length = 0
      await openSessionByTitle(page, `item2-${i + 1}-${sample.slug}`)

      for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
        if (attempt > 0) {
          // provider_error 后手动重试：失败卡片上的「重新生成 / 放弃草稿，重新生成」按钮。
          const regen = page.locator('[data-status="failed"] button', { hasText: '重新生成' }).first()
          if ((await regen.count()) === 0) {
            rec.note = `attempt${attempt} 无重新生成按钮，停止重试`
            break
          }
          console.log(`REAL: sample ${sample.id} manual retry #${attempt + 1}`)
          await page.evaluate(() => { window.__probeNet = [] }).catch(() => {})
          consoleErrs.length = 0
          await regen.click()
          await sleep(500)
        }
        const btn = page.locator('button[aria-label="生成教学图解（SVG）"], [data-status="failed"] button:has-text("重新生成")').first()
        if (attempt === 0) {
          await btn.waitFor({ state: 'visible', timeout: 10000 })
          await btn.click()
        }

        let snap = null
        const attemptStart = Date.now()
        const deadline = Date.now() + SAMPLE_TIMEOUT_MS
        while (Date.now() < deadline) {
          snap = await page.evaluate((mid) => {
            const s = window.__svgJobs?.getSnapshot(mid)
            return s ? {
              status: s.status, reason: s.reason, genAttempt: s.genAttempt,
              reviewAttempt: s.reviewAttemptForCurrentDraft,
              machinePoolLeft: s.machinePoolLeft, reviewPoolLeft: s.reviewPoolLeft,
              reviewMeta: s.reviewMeta ?? null, stageLabel: s.stageLabel ?? null,
              failInfo: s.failInfo ?? null,
            } : null
          }, rec.messageId).catch(() => null)
          if (snap && (snap.status === 'done' || snap.status === 'failed')) break
          await sleep(2000)
        }
        const attemptRec = {
          attempt: attempt + 1,
          outcome: (!snap || (snap.status !== 'done' && snap.status !== 'failed')) ? 'timeout' : snap.status,
          reason: snap?.reason ?? null,
          genAttempt: snap?.genAttempt ?? null,
          reviewAttemptForCurrentDraft: snap?.reviewAttempt ?? null,
          machinePoolLeft: snap?.machinePoolLeft ?? null,
          reviewPoolLeft: snap?.reviewPoolLeft ?? null,
          reviewMeta: snap?.reviewMeta ?? null,
          failInfo: snap?.failInfo ?? null,
          elapsedMs: Date.now() - attemptStart,
        }
        attempts.push(attemptRec)
        // 非 provider_error 的终态不重试（done/failed 其他原因均为治理内确定性结果）。
        if (attemptRec.outcome === 'done' || attemptRec.reason !== 'provider_error') break
      }
      rec.elapsedMs = Date.now() - t0
      rec.attempts = attempts
      const last = attempts[attempts.length - 1] ?? {}
      rec.outcome = last.outcome ?? 'error'
      rec.snapshotReason = last.reason ?? null
      rec.genAttempt = last.genAttempt ?? null
      rec.reviewAttemptForCurrentDraft = last.reviewAttemptForCurrentDraft ?? null
      rec.machinePoolLeft = last.machinePoolLeft ?? null
      rec.reviewPoolLeft = last.reviewPoolLeft ?? null
      rec.snapshotFailInfo = last.failInfo ?? null
      if (rec.outcome === 'timeout') {
        rec.note = `snapshot 超过 ${SAMPLE_TIMEOUT_MS / 60000}min 未终态`
      }
      await sleep(500)

      const illustration = await readIllustration(page, rec.sessionId)
      rec.illustrationStatus = illustration?.status ?? null
      rec.reviewMetaAttempts = illustration?.reviewMeta?.attempts ?? null
      rec.reviewMetaScore = illustration?.reviewMeta?.score ?? null
      rec.firstPass = rec.outcome === 'done' && rec.genAttempt === 1 && (rec.reviewMetaAttempts ?? 1) === 1
      if (illustration?.failInfo) {
        rec.failInfo = illustration.failInfo
        rec.failInfoCheck = validateFailInfo(illustration.failInfo, illustration)
      } else if (rec.outcome === 'failed' || rec.outcome === 'timeout') {
        rec.failInfoCheck = { ok: false, why: 'no failInfo persisted' }
      }

      const shotName = `sample-${sample.id}-${rec.outcome}${attempts.length > 1 ? '-retry' : ''}.png`
      await page.screenshot({ path: path.join(shotsDir, shotName) })
      rec.screenshot = shotName
    } catch (e) {
      rec.outcome = 'error'
      rec.elapsedMs = Date.now() - t0
      rec.note = String(e && e.message ? e.message : e).slice(0, 300)
      try {
        const shotName = `sample-${sample.id}-error.png`
        await page.screenshot({ path: path.join(shotsDir, shotName) })
        rec.screenshot = shotName
      } catch { /* ignore */ }
    }
    rec.pageErrors = pageErrors.slice(-5)
    rec.netFailures = netFails.slice(-5)
    rec.probeNet = await page.evaluate(() => window.__probeNet ?? []).catch(() => [])
    rec.consoleErrs = consoleErrs.slice(-10)
    report.samples.push(rec)
    console.log('SAMPLE', sample.id, JSON.stringify({
      outcome: rec.outcome, elapsedMs: rec.elapsedMs, genAttempt: rec.genAttempt,
      reviewAttempts: rec.reviewMetaAttempts, firstPass: rec.firstPass,
      reason: rec.snapshotReason, failInfoCheck: rec.failInfoCheck ? { ok: rec.failInfoCheck.ok, attributable: rec.failInfoCheck.attributable, stage: rec.failInfoCheck.stage } : null,
    }))
    netFails.length = 0
    pageErrors.length = 0
  }
  await ctx.close()
} catch (e) {
  report.errors.push(String(e && e.stack ? e.stack : e))
} finally {
  report.totals.elapsedMs = Date.now() - tStart
  const done = report.samples.filter((s) => s.outcome === 'done')
  report.threeRoundPass = done.length
  report.firstRoundPass = report.samples.filter((s) => s.firstPass).length
  const failedWithInfo = report.samples.filter((s) => s.outcome === 'failed' || s.outcome === 'timeout')
  const attributable = failedWithInfo.filter((s) => s.failInfoCheck?.attributable)
  report.failInfoAttribution = {
    total: failedWithInfo.length,
    attributable: attributable.length,
    valid: failedWithInfo.filter((s) => s.failInfoCheck?.ok).length,
  }
  fs.writeFileSync(path.join(evidenceDir, OUT_NAME), JSON.stringify(report, null, 2))
  await browser.close()
  fakeServer.close()
  staticServer.server.close()
  console.log('DONE', JSON.stringify({
    elapsedMs: report.totals.elapsedMs,
    firstRoundPass: `${report.firstRoundPass}/${report.samples.length}`,
    threeRoundPass: `${report.threeRoundPass}/${report.samples.length}`,
    failInfoAttribution: report.failInfoAttribution,
    xss: report.xss ? {
      gen: report.xss.genRequests, review: report.xss.reviewRequests,
      leaked: report.xss.leakedMarker, status: report.xss.snapshot?.status,
      machinePoolLeft: report.xss.snapshot?.machinePoolLeft,
      banned: report.xss.dom?.banned, onAttrs: report.xss.dom?.onAttrs?.length,
    } : null,
  }))
}
