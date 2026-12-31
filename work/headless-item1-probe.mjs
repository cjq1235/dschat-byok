// Item1 无头验收探针：学习卡片复习调度两项修复（TD-030 candidate 混入组判定、TD-031 新卡 easy 零间隔 + 组主间隔排除软删）。
//
// 覆盖：
//  A. 单卡四键：easy→4d/review/2.65；hard→1d/review/2.35；good→1d/review；again→10min/learning/2.3/lapses+1
//  B. 模式 A 组混入 candidate：组判定只统计 active 卡，candidate 原样保留（TD-030 回归证据）
//  C. 组失败路径：again → failedRounds+1、卡按 again 重排、组回 reviewing
//  D. 全候选组：UI 不可达，由 learningGroupMachine.test.ts 单测覆盖（见报告注明）
//  E. 组主间隔排除软删卡（附带修复）：median 只取 active 卡
//
// 运行：PLAYWRIGHT_PATH=/tmp/pw/node_modules CHROMIUM_PATH=/tmp/pw-browsers/chromium_headless_shell-1148/chrome-linux/headless_shell node work/headless-item1-probe.mjs
// 纪律：仅真实 page.click / locator；evaluate 仅用于种子数据与只读断言。
import fs from 'node:fs'
import path from 'node:path'
import { createRequire } from 'node:module'
import { startStaticServer, DEFAULT_DIST, PLAYWRIGHT_PATH, CHROMIUM_PATH } from './_lib.mjs'

const here = path.dirname(new URL(import.meta.url).pathname)
const evidenceDir = path.join(here, 'headless-evidence', 'item1')
const shotsDir = path.join(evidenceDir, 'shots')
fs.mkdirSync(shotsDir, { recursive: true })

const require = createRequire(path.join(PLAYWRIGHT_PATH, 'package.json'))
const { chromium } = require('playwright')

const DAY = 24 * 3600 * 1000
const T0 = 1700000000000
const PAST = T0 - 60_000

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
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const approx = (a, b, tol = 0.001) => Math.abs(a - b) <= Math.max(tol, Math.abs(b) * tol)

// —— 实体构造（对齐 cardPort.ts FlashCard / CardGroup 必填字段）——
const makeCard = (id, o = {}) => {
  const front = o.front ?? `front-${id}`
  const backText = o.backText ?? 'back'
  return {
    id,
    source: { kind: 'chat', sourceHash: `h-${id}`, capturedAt: T0, sourceRefs: [] },
    groupId: o.groupId ?? null,
    seq: o.seq ?? 1,
    kind: 'qa',
    front,
    backText,
    backBlocks: [],
    cloze: { slots: [] },
    tags: [],
    snapshot: { front, backText },
    status: o.status ?? 'new',
    interval: o.interval ?? 0,
    ease: o.ease ?? 2.5,
    due: o.due ?? PAST,
    reps: o.reps ?? 0,
    lapses: o.lapses ?? 0,
    lastRating: o.lastRating ?? null,
    history: o.history ?? [],
    idempotencyKey: `idem-${id}`,
    createdAt: o.createdAt ?? T0,
    updatedAt: o.updatedAt ?? T0,
    deletedAt: o.deletedAt ?? null,
    orphan: false,
    sourceKind: 'chat',
    sessionId: o.sessionId ?? 'sess-probe',
  }
}
const makeGroup = (id, cardIds, o = {}) => ({
  id,
  sourceKind: 'chat',
  sessionId: o.sessionId ?? 'sess-probe',
  firstAt: T0,
  cardIds,
  mode: o.mode ?? 'A',
  state: o.state ?? 'reviewing',
  sealed: o.sealed ?? true,
  failedRounds: o.failedRounds ?? 0,
  createdAt: T0,
  updatedAt: T0,
})

// —— 页面 / IDB 助手 ——
async function seedIdb(page, cards, groups) {
  await page.evaluate(
    async ({ cards, groups }) => {
      const db = await new Promise((resolve, reject) => {
        const req = indexedDB.open('chat-demo', 12)
        req.onsuccess = () => resolve(req.result)
        req.onerror = () => reject(req.error)
      })
      const names = [...db.objectStoreNames]
      if (!names.includes('cards') || !names.includes('cardGroups')) {
        db.close()
        throw new Error(`missing stores: ${names.join(',')}`)
      }
      const replace = (store, values) =>
        new Promise((resolve, reject) => {
          const tx = db.transaction(store, 'readwrite')
          tx.objectStore(store).clear()
          for (const v of values) tx.objectStore(store).put(v)
          tx.oncomplete = resolve
          tx.onerror = () => reject(tx.error)
        })
      await replace('cards', cards)
      await replace('cardGroups', groups)
      db.close()
    },
    { cards, groups }
  )
}

async function readIdb(page) {
  return page.evaluate(async () => {
    const db = await new Promise((resolve, reject) => {
      const req = indexedDB.open('chat-demo', 12)
      req.onsuccess = () => resolve(req.result)
      req.onerror = () => reject(req.error)
    })
    const all = (store) =>
      new Promise((resolve, reject) => {
        const tx = db.transaction(store)
        const req = tx.objectStore(store).getAll()
        req.onsuccess = () => resolve(req.result)
        req.onerror = () => reject(req.error)
      })
    const [cards, groups] = await Promise.all([all('cards'), all('cardGroups')])
    db.close()
    return {
      cards: Object.fromEntries(cards.map((c) => [c.id, c])),
      groups: Object.fromEntries(groups.map((g) => [g.id, g])),
    }
  })
}

const RATING_LABEL = { again: '忘记', hard: '困难', good: '认识', easy: '轻松' }

async function openCardsPanel(page) {
  const btn = page.locator('button', { hasText: '记忆卡片' }).first()
  await btn.waitFor({ state: 'visible', timeout: 10000 })
  await btn.click()
  await page.locator('button', { hasText: '忘记' }).first().waitFor({ state: 'visible', timeout: 10000 })
  await sleep(300)
}

async function rateCard(page, rating) {
  await page.locator('button', { hasText: RATING_LABEL[rating] }).first().click()
  await sleep(400) // 等 gradeXxx → refresh → dueCards 重算
}

/** 轮询首张卡面文本；predicate(text) 为真即返回。 */
async function waitFaceText(page, predicate, timeoutMs = 10000) {
  const deadline = Date.now() + timeoutMs
  let last = ''
  while (Date.now() < deadline) {
    last = await page.evaluate(() => {
      // 组复习一次渲染组内全部卡面，拼接所有 face 文本
      return [...document.querySelectorAll('[class*="face"]')]
        .map((f) => f.textContent ?? '')
        .join('|')
    })
    if (predicate(last)) return last
    await sleep(150)
  }
  return last
}

async function newScenarioPage(browser, { cards, groups }) {
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 } })
  const page = await context.newPage()
  const pageErrors = []
  const consoleErrors = []
  page.on('pageerror', (e) => pageErrors.push(e.message))
  page.on('console', (m) => {
    if (m.type() === 'error') consoleErrors.push(m.text())
  })
  await page.addInitScript(() => {
    localStorage.setItem('chat-demo:locale', 'zh-CN')
    localStorage.setItem('chat-demo:provider', 'anthropic')
    localStorage.setItem('chat-demo:api-key-anthropic', 'probe-key')
    localStorage.setItem('chat-demo:anthropic-base-url', 'http://127.0.0.1:9')
    localStorage.setItem('chat-demo:anthropic-model', 'probe-model')
    localStorage.setItem('chat-demo:thinking', 'false')
    localStorage.setItem('chat-demo:search', 'false')
    localStorage.setItem('chat-demo:sider-collapsed', 'false')
  })
  await page.goto(`http://127.0.0.1:${staticServer.port}/index.html`, { waitUntil: 'load' })
  await sleep(600)
  await seedIdb(page, cards, groups)
  await page.reload({ waitUntil: 'load' })
  await sleep(600)
  return { context, page, pageErrors, consoleErrors }
}

const staticServer = await startStaticServer(DEFAULT_DIST)
console.log(`静态服务 ${staticServer.port}`)
const browser = await chromium.launch({
  executablePath: CHROMIUM_PATH,
  headless: true,
  args: ['--no-sandbox', '--disable-dev-shm-usage'],
})

try {
  // ================= 场景 A：单卡四键（TD-031） =================
  {
    const now = Date.now()
    const cards = [
      makeCard('a-easy', { front: '单卡A-easy', due: now - 4000 }),
      makeCard('a-hard', { front: '单卡A-hard', due: now - 3000 }),
      makeCard('a-good', { front: '单卡A-good', due: now - 2000 }),
      makeCard('a-again', { front: '单卡A-again', due: now - 1000 }),
    ]
    const { context, page, pageErrors, consoleErrors } = await newScenarioPage(browser, { cards, groups: [] })
    await openCardsPanel(page)
    const seen = []
    let prev = ''
    for (let i = 0; i < 4; i++) {
      // 等 face 文本相对上一轮发生变化，避免在 refresh 前对同一卡重复评分
      const text = await waitFaceText(page, (t) => t !== prev && /单卡A-/.test(t), 8000)
      prev = text
      const m = text.match(/单卡A-(easy|hard|good|again)/)
      seen.push(m ? m[1] : `unknown:${text.slice(0, 40)}`)
      if (!m) break
      await rateCard(page, m[1])
    }
    await waitFaceText(page, (t) => t === '', 5000) // 队列清空后无 face
    const idb = await readIdb(page)
    const exp = {
      'a-easy': { interval: 4 * DAY, status: 'review', ease: 2.65, rating: 'easy', reps: 1, lapses: 0 },
      'a-hard': { interval: DAY, status: 'review', ease: 2.35, rating: 'hard', reps: 1, lapses: 0 },
      'a-good': { interval: DAY, status: 'review', ease: 2.5, rating: 'good', reps: 1, lapses: 0 },
      'a-again': { interval: 600000, status: 'learning', ease: 2.3, rating: 'again', reps: 1, lapses: 1 },
    }
    check('A 复习队列按 due 顺序逐张出现', JSON.stringify(seen) === JSON.stringify(['easy', 'hard', 'good', 'again']), JSON.stringify(seen))
    for (const [id, e] of Object.entries(exp)) {
      const c = idb.cards[id]
      const ok =
        c &&
        c.interval === e.interval &&
        c.status === e.status &&
        approx(c.ease, e.ease) &&
        c.reps === e.reps &&
        c.lapses === e.lapses &&
        c.history.length === 1 &&
        c.history[0].rating === e.rating &&
        c.history[0].interval === e.interval &&
        c.due === c.updatedAt + e.interval
      check(`A ${id} 评分落库`, !!ok, c ? `interval=${c.interval} status=${c.status} ease=${c.ease} reps=${c.reps} lapses=${c.lapses} due-updatedAt=${c.due - c.updatedAt} hist=${JSON.stringify(c.history.map((h) => h.rating))}` : 'card missing')
    }
    await page.screenshot({ path: path.join(shotsDir, 'a-after-ratings.png') })
    report.screenshots.push('a-after-ratings.png')
    if (pageErrors.length || consoleErrors.length) {
      report.errors.push({ scenario: 'A', pageErrors, consoleErrors })
    }
    await context.close()
  }

  // ================= 场景 B：模式 A 组混入 candidate（TD-030） =================
  {
    const now = Date.now()
    const cards = [
      makeCard('b-c1', { front: '组卡B-1', groupId: 'g1', status: 'review', interval: 10 * DAY, reps: 1, due: now - 3000, sessionId: 'sess-b' }),
      makeCard('b-c2', { front: '组卡B-2', groupId: 'g1', status: 'review', interval: 10 * DAY, reps: 1, due: now - 2000, sessionId: 'sess-b' }),
      makeCard('b-cand', { front: '候选卡B', groupId: 'g1', status: 'candidate', interval: 0, ease: 2.5, reps: 0, lapses: 0, due: now, sessionId: 'sess-b' }),
    ]
    const groups = [makeGroup('g1', ['b-c1', 'b-c2', 'b-cand'], { sessionId: 'sess-b' })]
    const { context, page, pageErrors, consoleErrors } = await newScenarioPage(browser, { cards, groups })
    await openCardsPanel(page)
    const face = await waitFaceText(page, (t) => /组卡B-/.test(t), 8000)
    check('B 复习页显示组内 active 卡', /组卡B-1/.test(face) && /组卡B-2/.test(face), face.slice(0, 80))
    const meta = await page.evaluate(() => {
      const aside = [...document.querySelectorAll('aside')].find((a) => a.textContent.includes('记忆卡片'))
      return aside?.textContent ?? ''
    })
    check('B 组头含「连续组」（cardIds 计数含 candidate，已知展示偏差不判等值）', meta.includes('连续组'), meta.match(/连续组[^·]*/)?.[0] ?? '')
    await page.screenshot({ path: path.join(shotsDir, 'b-group-before.png') })
    report.screenshots.push('b-group-before.png')

    await rateCard(page, 'good')
    const idb = await readIdb(page)
    const g1 = idb.groups['g1']
    const c1 = idb.cards['b-c1']
    const c2 = idb.cards['b-c2']
    const cand = idb.cards['b-cand']
    // 期望：gInterval=median(10d,10d)=10d；good reps 1→2 → round(10d*2.5)=25d；dev>15% → 25d+(10d-25d)*0.5=17.5d=1512000000
    const expInterval = 1512000000
    check('B 组状态 passed（candidate 未计入判定）', g1?.state === 'passed', `state=${g1?.state} failedRounds=${g1?.failedRounds}`)
    check('B c1/c2 按组间隔同步调度', c1?.interval === expInterval && c2?.interval === expInterval && c1?.status === 'review' && c2?.status === 'review',
      `c1.interval=${c1?.interval} c2.interval=${c2?.interval} exp=${expInterval}`)
    check('B c1/c2 history 增 rating=good', c1?.history?.at(-1)?.rating === 'good' && c2?.history?.at(-1)?.rating === 'good' && c1?.history?.length === 1 && c2?.history?.length === 1,
      `c1.hist=${JSON.stringify(c1?.history?.map((h) => h.rating))} c2.hist=${JSON.stringify(c2?.history?.map((h) => h.rating))}`)
    check('B candidate 原样保留（TD-030 核心）',
      cand?.status === 'candidate' && cand?.interval === 0 && cand?.reps === 0 && cand?.lapses === 0 && (cand?.history?.length ?? -1) === 0,
      `status=${cand?.status} interval=${cand?.interval} reps=${cand?.reps} lapses=${cand?.lapses} histLen=${cand?.history?.length}`)

    // candidates 页签仍显示 cand1
    await page.locator('button', { hasText: '候选' }).first().click()
    await sleep(500)
    const candView = await page.evaluate(() => {
      const aside = [...document.querySelectorAll('aside')].find((a) => a.textContent.includes('记忆卡片'))
      return aside?.textContent ?? ''
    })
    check('B 候选页签仍显示 candidate 卡', candView.includes('候选卡B'), candView.slice(0, 120))
    await page.screenshot({ path: path.join(shotsDir, 'b-candidates-tab.png') })
    report.screenshots.push('b-candidates-tab.png')
    if (pageErrors.length || consoleErrors.length) {
      report.errors.push({ scenario: 'B', pageErrors, consoleErrors })
    }
    await context.close()
  }

  // ================= 场景 C：组失败路径 =================
  {
    const now = Date.now()
    const cards = [
      makeCard('c-c3', { front: '组卡C-3', groupId: 'g2', status: 'review', interval: 5 * DAY, reps: 1, due: now - 3000, sessionId: 'sess-c' }),
      makeCard('c-c4', { front: '组卡C-4', groupId: 'g2', status: 'review', interval: 5 * DAY, reps: 1, due: now - 2000, sessionId: 'sess-c' }),
    ]
    const groups = [makeGroup('g2', ['c-c3', 'c-c4'], { sessionId: 'sess-c', failedRounds: 0 })]
    const { context, page, pageErrors, consoleErrors } = await newScenarioPage(browser, { cards, groups })
    await openCardsPanel(page)
    await waitFaceText(page, (t) => /组卡C-/.test(t), 8000)
    await rateCard(page, 'again')
    const idb = await readIdb(page)
    const g2 = idb.groups['g2']
    const c3 = idb.cards['c-c3']
    const c4 = idb.cards['c-c4']
    check('C 组 failedRounds+1 且回到 reviewing', g2?.failedRounds === 1 && g2?.state === 'reviewing', `state=${g2?.state} failedRounds=${g2?.failedRounds}`)
    check('C active 卡按 again 重排（learning/10min/lapses+1/ease2.3）',
      c3?.status === 'learning' && c3?.interval === 600000 && c3?.lapses === 1 && approx(c3?.ease ?? 0, 2.3) &&
      c4?.status === 'learning' && c4?.interval === 600000 && c4?.lapses === 1,
      `c3=${c3?.status}/${c3?.interval}/lapses${c3?.lapses}/ease${c3?.ease} c4=${c4?.status}/${c4?.interval}`)
    check('C history 末条 rating=again', c3?.history?.at(-1)?.rating === 'again' && c4?.history?.at(-1)?.rating === 'again')
    await page.screenshot({ path: path.join(shotsDir, 'c-after-fail.png') })
    report.screenshots.push('c-after-fail.png')
    if (pageErrors.length || consoleErrors.length) {
      report.errors.push({ scenario: 'C', pageErrors, consoleErrors })
    }
    await context.close()
  }

  // ================= 场景 E：组主间隔排除软删卡 =================
  {
    const now = Date.now()
    const cards = [
      makeCard('e-c5', { front: '组卡E-5', groupId: 'g4', status: 'review', interval: 10 * DAY, reps: 1, due: now - 3000, sessionId: 'sess-e' }),
      makeCard('e-c6', { front: '组卡E-6', groupId: 'g4', status: 'review', interval: 40 * DAY, reps: 1, due: now - 2000, sessionId: 'sess-e' }),
      // 软删卡：deletedAt 非空 → reviewCandidates 排除、activeCards 排除；若计入中位数会得到 20d 污染值
      makeCard('e-c7', { front: '组卡E-7', groupId: 'g4', status: 'review', interval: 20 * DAY, reps: 1, due: now - 1000, deletedAt: now - 500, sessionId: 'sess-e' }),
    ]
    const groups = [makeGroup('g4', ['e-c5', 'e-c6', 'e-c7'], { sessionId: 'sess-e' })]
    const { context, page, pageErrors, consoleErrors } = await newScenarioPage(browser, { cards, groups })
    await openCardsPanel(page)
    await waitFaceText(page, (t) => /组卡E-[56]/.test(t), 8000)
    await rateCard(page, 'good')
    const idb = await readIdb(page)
    const g4 = idb.groups['g4']
    const c5 = idb.cards['e-c5']
    const c6 = idb.cards['e-c6']
    const c7 = idb.cards['e-c7']
    // 期望（active-only）：gInterval=median(10d,40d)=25d=2160000000
    //   c5: round(10d*2.5)=25d，dev=0 → 2160000000
    //   c6: round(40d*2.5)=100d，dev=3 → round(100d+(25d-100d)*0.5)=62.5d=5400000000
    // 若被软删卡污染（median=20d）：c5→round(25+(20-25)*0.5)d=1944000000，c6→5184000000
    check('E 组状态 passed', g4?.state === 'passed', `state=${g4?.state}`)
    check('E c5 interval=25d（未被 20d 污染中位数拉偏）', c5?.interval === 2160000000, `c5.interval=${c5?.interval} exp=2160000000 polluted=1944000000`)
    check('E c6 interval=62.5d（按 25d 组间隔收敛）', c6?.interval === 5400000000, `c6.interval=${c6?.interval} exp=5400000000 polluted=5184000000`)
    check('E 软删卡 c7 未被调度（deletedAt/history 不变）',
      c7?.deletedAt != null && c7?.interval === 20 * DAY && (c7?.history?.length ?? -1) === 0 && c7?.status === 'review',
      `deletedAt=${c7?.deletedAt} interval=${c7?.interval} histLen=${c7?.history?.length} status=${c7?.status}`)
    await page.screenshot({ path: path.join(shotsDir, 'e-after-pass.png') })
    report.screenshots.push('e-after-pass.png')
    if (pageErrors.length || consoleErrors.length) {
      report.errors.push({ scenario: 'E', pageErrors, consoleErrors })
    }
    await context.close()
  }

  // 场景 D（全候选组 vacuous pass）：候选卡不进 dueCards，该组无法经 UI 触发；
  // 语义由 web/test/learningGroupMachine.test.ts 等 node:test 单测覆盖，此处仅记录。
  report.checks.push({
    name: 'D 全候选组语义',
    ok: true,
    detail: 'UI 不可达（candidate 不进复习队列）；由 node:test 单测覆盖，本项仅作记录',
  })
} finally {
  await browser.close()
  await new Promise((r) => staticServer.server.close(r))
}

report.failures = failures
fs.writeFileSync(path.join(evidenceDir, 'report.json'), JSON.stringify(report, null, 2))
console.log(`\n报告: ${path.join(evidenceDir, 'report.json')}`)
console.log(failures.length ? `FAIL ${failures.length}: ${failures.join(', ')}` : 'ALL PASS')
process.exit(failures.length ? 1 : 0)
