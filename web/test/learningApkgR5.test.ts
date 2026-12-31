import test from 'node:test'
import assert from 'node:assert/strict'
import { mapCardsToApkg } from '../src/learning/services/apkg/apkgMapping.js'
import { prepareApkg } from '../src/learning/services/apkg/apkgExport.js'
import {
  mapCardScheduling,
  mapRevlogEntries,
  intervalToDays,
  intervalToRevlogIvl,
  startOfLocalDay,
} from '../src/learning/services/apkg/apkgSchedule.js'
import {
  mimeToExt,
  planCardMedia,
  svgMediaKey,
  composeFieldsWithAttachments,
} from '../src/learning/services/apkg/apkgMedia.js'
import { makeCard, NOW } from './learningFixtures.js'
import { DAY } from '../src/learning/services/srs.js'


// —— 调度：四队列公式 ——

test('调度：new 卡 type/queue=0，due=序位，ivl=0', () => {
  const card = makeCard({ status: 'new', createdAt: NOW })
  const sched = mapCardScheduling(card, 0, NOW)
  assert.equal(sched.type, 0)
  assert.equal(sched.queue, 0)
  assert.equal(sched.due, 1)
  assert.equal(sched.ivl, 0)
  assert.equal(sched.factor, 0) // 从未评分新卡 factor=0，对齐官方 Card::default
  assert.equal(sched.reps, 0)
  assert.equal(sched.lapses, 0)
  assert.equal(sched.left, 0)
})

test('调度：learning 卡 type/queue=1，due 为 Unix 秒（毫秒写入会超 i32 被归 0）', () => {
  const due = NOW + 10 * 60 * 1000
  const card = makeCard({ status: 'learning', reps: 1, interval: 10 * 60 * 1000, due, createdAt: NOW })
  const sched = mapCardScheduling(card, 1, NOW)
  assert.equal(sched.type, 1)
  assert.equal(sched.queue, 1)
  // 官方 queue=1 due 是 TimestampSecs（约 1.8e9）；epoch ms（1.7e12）超出 i32 被静默归 0。
  assert.equal(sched.due, Math.floor(due / 1000))
  assert.ok(sched.due > 0 && sched.due < 2_147_483_647, 'due 秒值必须落在 i32 范围内')
  assert.equal(sched.ivl, 0) // 亚日间隔四舍五入为 0 天
})

test('调度：review 卡 type/queue=2，due 为相对 col.crt 的天数偏移（未来 N 天 = N）', () => {
  const due = NOW + 5 * DAY
  const card = makeCard({
    status: 'review',
    reps: 3,
    interval: 10 * DAY,
    ease: 2.0,
    due,
    createdAt: NOW,
  })
  const sched = mapCardScheduling(card, 2, NOW)
  assert.equal(sched.type, 2)
  assert.equal(sched.queue, 2)
  assert.equal(sched.due, 5) // max(0, floor((due - crt)/DAY)) = 5
  assert.equal(sched.ivl, 10)
  assert.equal(sched.factor, 2000)
})

test('调度：review 逾期卡 due clamp 到 0（dueMs < crtMs，负偏移不出现）', () => {
  const due = NOW - 10 * DAY
  const card = makeCard({ status: 'review', reps: 3, interval: 10 * DAY, due, createdAt: NOW })
  const sched = mapCardScheduling(card, 0, NOW)
  assert.equal(sched.due, 0)
})

test('调度：suspended 卡 queue=-1，底层为 review 时保留 review 类型与相对 crt 偏移 due', () => {
  const due = NOW - 3 * DAY
  const card = makeCard({
    status: 'suspended',
    reps: 2,
    interval: 4 * DAY,
    due,
    createdAt: NOW,
  })
  const sched = mapCardScheduling(card, 1, NOW)
  assert.equal(sched.queue, -1)
  assert.equal(sched.type, 2)
  assert.equal(sched.due, 0) // 逾期 clamp 0
  assert.equal(sched.ivl, 4)
})

test('调度：suspended 未学过卡按 new 兜底，type=0', () => {
  const card = makeCard({ status: 'suspended', reps: 0, interval: 0, due: NOW, createdAt: NOW })
  const sched = mapCardScheduling(card, 3, NOW)
  assert.equal(sched.queue, -1)
  assert.equal(sched.type, 0)
  assert.equal(sched.due, 4)
})

test('调度：factor 下限 1000，ease 归一；新卡恒 0', () => {
  const reviewed = { status: 'review' as const, reps: 1, interval: DAY }
  assert.equal(mapCardScheduling(makeCard({ ...reviewed, ease: 1.3 }), 0, NOW).factor, 1300)
  assert.equal(mapCardScheduling(makeCard({ ...reviewed, ease: 0 }), 0, NOW).factor, 2500)
  // 底层 type=NEW（reps=0）的卡不论 status / ease，factor 一律 0 对齐官方。
  assert.equal(mapCardScheduling(makeCard({ status: 'new', ease: 1.3 }), 0, NOW).factor, 0)
  assert.equal(mapCardScheduling(makeCard({ status: 'new', ease: 0 }), 0, NOW).factor, 0)
})

// —— revlog 映射 ——

test('revlog：rating 映射 1-4，type 按 interval 阈值，ivl/lastIvl 换算', () => {
  const card = makeCard({
    status: 'review',
  })
  card.history = [
    { at: NOW - 2 * DAY, rating: 'good', interval: DAY, due: NOW - DAY },
    { at: NOW - DAY, rating: 'again', interval: 10 * 60 * 1000, due: NOW },
  ]
  const entries = mapRevlogEntries(card)
  assert.equal(entries.length, 2)
  assert.equal(entries[0].ease, 3)
  assert.equal(entries[0].type, 1) // 一天间隔 → review
  assert.equal(entries[0].ivl, 1)
  assert.equal(entries[0].lastIvl, 0)
  assert.equal(entries[1].ease, 1)
  assert.equal(entries[1].type, 0) // 10 分钟间隔 → learning
  // revlog.ivl/lastIvl：正数=天、负数=秒（官方 IntervalKind::InSecs → -secs）。
  assert.equal(entries[1].ivl, -600) // 10 分钟 → -600 秒
  assert.equal(entries[1].lastIvl, 1) // 前一条 1 天间隔 → +1 天
})

test('revlog：无 history 返回空数组', () => {
  assert.equal(mapRevlogEntries(makeCard({})).length, 0)
})

test('revlog：intervalToRevlogIvl 亚日写负秒、跨天写正天数、0 不产 -0', () => {
  assert.equal(intervalToRevlogIvl(10 * 60 * 1000), -600)
  assert.equal(intervalToRevlogIvl(60 * 1000), -60)
  assert.equal(intervalToRevlogIvl(DAY), 1)
  assert.equal(intervalToRevlogIvl(10 * DAY), 10)
  assert.equal(intervalToRevlogIvl(0), 0)
  assert.equal(intervalToRevlogIvl(Number.NaN), 0)
  // 亚日但不足 0.5 秒 → 0（实现用 secs>0 三元，不产生 -0；strict equal 下 -0 !== 0）。
  assert.equal(intervalToRevlogIvl(400), 0)
  assert.equal(Object.is(intervalToRevlogIvl(400), -0), false)
})

test('调度：suspended-learning 底层卡 due 同样写 Unix 秒', () => {
  const due = NOW + 5 * 60 * 1000
  const card = makeCard({
    status: 'suspended',
    reps: 1,
    interval: 5 * 60 * 1000,
    due,
    createdAt: NOW,
  })
  const sched = mapCardScheduling(card, 0, NOW)
  assert.equal(sched.queue, -1)
  assert.equal(sched.type, 1)
  assert.equal(sched.due, Math.floor(due / 1000))
})

test('调度：startOfLocalDay 归一到本地 0 点', () => {
  const noon = new Date(NOW)
  noon.setHours(12, 34, 56, 789)
  const day0 = startOfLocalDay(noon.getTime())
  const check = new Date(day0)
  assert.equal(check.getHours(), 0)
  assert.equal(check.getMinutes(), 0)
  assert.equal(check.getSeconds(), 0)
  assert.equal(check.getMilliseconds(), 0)
  assert.ok(day0 <= noon.getTime() && noon.getTime() - day0 < DAY)
})

// —— 媒体纯函数 ——

test('媒体：MIME 到安全扩展名，非图片拒绝', () => {
  assert.equal(mimeToExt('image/png'), 'png')
  assert.equal(mimeToExt('image/jpeg'), 'jpg')
  assert.equal(mimeToExt('image/webp'), 'webp')
  assert.equal(mimeToExt('image/gif'), 'gif')
  assert.equal(mimeToExt('image/svg+xml'), null)
  assert.equal(mimeToExt('application/pdf'), null)
  assert.equal(mimeToExt(undefined), null)
})

const GOOD_SVG = '<svg viewBox="0 0 10 10"><rect x="1" y="1" width="8" height="8"/></svg>'

test('媒体：合法 SVG 被接受，含 script/javascript/外链的坏 SVG 被拒', () => {
  const good = makeCard({ backBlocks: [{ type: 'view', kind: 'raw-svg', svg: GOOD_SVG }] })
  const goodMedia = planCardMedia(good)
  assert.equal(goodMedia.length, 1)
  if (goodMedia[0].kind === 'svg') {
    assert.ok(goodMedia[0].accepted)
  } else {
    assert.fail('应为 svg 媒体')
  }

  const badScripts = ['<svg><script>alert(1)</script></svg>']
  for (const bad of badScripts) {
    const m = planCardMedia(makeCard({ backBlocks: [{ type: 'view', kind: 'raw-svg', svg: bad }] }))
    if (m[0].kind === 'svg') {
      assert.equal(m[0].accepted, false)
    } else {
      assert.fail('应为 svg 媒体')
    }
  }
  const encoded = makeCard({
    backBlocks: [{ type: 'view', kind: 'raw-svg', svg: '&lt;script&gt;alert(1)&lt;/script&gt;' }],
  })
  const encodedMedia = planCardMedia(encoded)
  if (encodedMedia[0].kind === 'svg') {
    assert.equal(encodedMedia[0].accepted, false)
  } else {
    assert.fail('应为 svg 媒体')
  }
})

test('媒体：同一 SVG 内容去重 key 稳定', () => {
  assert.equal(svgMediaKey(GOOD_SVG), svgMediaKey(GOOD_SVG))
  assert.notEqual(svgMediaKey(GOOD_SVG), svgMediaKey('<svg viewBox="0 0 1 1"></svg>'))
})

test('媒体：字段拼接——已解析 img 写入文件名，降级写占位文本', () => {
  const { fields, degradedCount } = composeFieldsWithAttachments(
    ['正面', '背面'],
    [
      { fileName: 'media_0.png', degraded: false, kind: 'image' },
      { degraded: true, kind: 'svg' },
    ]
  )
  assert.ok(fields[1].includes('<img src="media_0.png">'))
  assert.ok(fields[1].includes('未通过安全过滤'))
  assert.equal(degradedCount, 1)
})

// —— 映射层：四队列 + 媒体进入 note ——

test('映射：四状态卡的调度进入 note，media 规划随笔记', () => {
  const cards = [
    makeCard({ id: 'n', status: 'new', front: '新卡', createdAt: NOW }),
    makeCard({ id: 'l', status: 'learning', reps: 1, interval: 10 * 60 * 1000, due: NOW, front: '学习卡', createdAt: NOW + 1 }),
    makeCard({ id: 'r', status: 'review', reps: 3, interval: DAY, due: NOW + 2 * DAY, front: '复习卡', createdAt: NOW + 2 }),
    makeCard({ id: 's', status: 'suspended', reps: 2, interval: DAY, due: NOW, front: '挂起卡', createdAt: NOW + 3 }),
  ]
  const { notes } = mapCardsToApkg(cards, NOW)
  assert.equal(notes.length, 4)
  const byFront = Object.fromEntries(notes.map((n) => [n.fields[0], n]))
  assert.equal(byFront['新卡'].scheduling.queue, 0)
  assert.equal(byFront['学习卡'].scheduling.queue, 1)
  assert.equal(byFront['复习卡'].scheduling.queue, 2)
  assert.equal(byFront['挂起卡'].scheduling.queue, -1)
})

// —— prepareApkg：异步媒体解析 / 去重 / 降级 ——

test('prepareApkg：图片 Blob 入包去重，失效 Blob 降级；SVG 转 Blob 入包', async () => {
  const png = new Blob(['\x89PNG bytes'], { type: 'image/png' })
  const cards = [
    makeCard({
      id: 'a',
      front: '带图与 SVG',
      images: [{ fileId: 'f1', name: 'a.png', mime: 'image/png' }],
      backBlocks: [{ type: 'view', kind: 'raw-svg', svg: GOOD_SVG }],
    }),
    makeCard({
      id: 'b',
      front: '重复图片',
      images: [{ fileId: 'f1', name: 'a.png', mime: 'image/png' }],
    }),
    makeCard({
      id: 'c',
      front: '失效图片',
      images: [{ fileId: 'missing', name: 'x.png', mime: 'image/png' }],
    }),
  ]
  const { input } = await prepareApkg(cards, {
    loadImageBlob: async (fileId) => (fileId === 'f1' ? png : undefined),
  })
  assert.equal(input.assets.length, 2, '1 张去重图片 + 1 个 SVG')
  assert.equal(input.degradedCount, 1)
  assert.equal(input.mediaRequestsCount, 4)
  const fields = input.notes.map((n) => n.fields.join(' '))
  assert.ok(fields[0].includes('<img src="media_0.png">'))
  assert.ok(fields[0].includes('<img src="media_1.svg">'))
  assert.ok(fields[2].includes('无法读取'))
  // 文件名不含原始名
  assert.ok(!JSON.stringify(input).includes('a.png'))
  assert.ok(!JSON.stringify(input).includes('x.png'))
})

test('prepareApkg：坏 SVG 不产生资产，计入降级', async () => {
  const bad = '<svg><script>x</script></svg>'
  const cards = [makeCard({ id: 'bad', front: '坏 SVG', backBlocks: [{ type: 'view', kind: 'raw-svg', svg: bad }] })]
  const { input } = await prepareApkg(cards)
  assert.equal(input.assets.length, 0)
  assert.equal(input.degradedCount, 1)
  assert.ok(input.notes[0].fields[1].includes('未通过安全过滤'))
})

test('映射：intervalToDays 边界', () => {
  assert.equal(intervalToDays(0), 0)
  assert.equal(intervalToDays(DAY), 1)
  assert.equal(intervalToDays(6 * 60 * 60 * 1000), 0)
})
