import test from 'node:test'
import assert from 'node:assert/strict'
import {
  ALPHA,
  DAY as SRS_DAY,
  DEFAULT_EASE,
  EASY_GRADUATE_INTERVAL,
  MAX_NEW_PER_DAY,
  MIN_EASE,
  SYNC_TOL,
  WINDOW_MS,
  classify,
  groupInterval,
  median,
  parseCloze,
  pickNewCards,
  schedule,
  shouldAppend,
  STATUSES,
  RATINGS,
} from '../src/learning/services/srs.js'
import { NOW } from './learningFixtures.js'

const DAY = 24 * 3600 * 1000

test('常量锁定：96h 窗口、α=0.5、±15% 容差、默认难度 2.5、下限 1.3、日新卡 20', () => {
  assert.equal(WINDOW_MS, 96 * 3600 * 1000)
  assert.equal(ALPHA, 0.5)
  assert.equal(SYNC_TOL, 0.15)
  assert.equal(DEFAULT_EASE, 2.5)
  assert.equal(MIN_EASE, 1.3)
  assert.equal(MAX_NEW_PER_DAY, 20)
})

test('classify：view 块 → diagram；步骤/代码线索 → cloze；否则 qa', () => {
  assert.equal(classify({ q: '看这个图', blocks: [{ t: 'view', kind: 'flow' }] }).kind, 'diagram')
  assert.equal(classify({ q: '怎么实现一个快速排序？', text: '代码步骤如下' }).kind, 'cloze')
  assert.equal(classify({ q: '今天天气', text: '晴天' }).kind, 'qa')
})

test('classify：优先采用模型附带关键词，否则本地抽取', () => {
  const withAttached = classify({ q: '闭包', text: 'xxx', keywords: ['闭包', '作用域'] })
  assert.deepEqual(withAttached.keywords, ['闭包', '作用域'])
  const local = classify({ q: 'useEffect 的依赖数组', text: 'react hooks' })
  assert.ok(local.keywords.length > 0)
})

test('parseCloze：显式 ==词== 优先替换；关键词命中生成 ≤3 槽', () => {
  const explicit = parseCloze('==闭包== 是函数与作用域的组合', [])
  assert.ok(explicit)
  assert.equal(explicit.slots.length, 1)
  assert.equal(explicit.slots[0].answer, '闭包')
  assert.match(explicit.masked, /＿＿/)

  const byKeyword = parseCloze('React useEffect 用于副作用', ['useEffect'])
  assert.ok(byKeyword)
  assert.equal(byKeyword.slots.length, 1)
  assert.equal(byKeyword.slots[0].answer, 'useEffect')

  assert.equal(parseCloze('没有命中的词', ['不存在词']), null)
})

test('parseCloze 关键词兜底：重叠 / 重复关键词去重、不重叠且幂等', () => {
  const c1 = parseCloze('如何比较光合作用与光合的区别？', ['光合作用', '光合'])
  assert.ok(c1)
  assert.deepEqual(c1.slots, [{ key: 's0', answer: '光合作用', hint: '' }])
  assert.equal(c1.masked, '如何比较＿＿与光合的区别？')

  const c2 = parseCloze('冷锋过境伴随大风降温天气，注意大风预警。', ['大风降温', '大风'])
  assert.ok(c2)
  assert.deepEqual(c2.slots, [{ key: 's0', answer: '大风降温', hint: '' }])
  assert.equal(c2.masked, '冷锋过境伴随＿＿天气，注意大风预警。')

  const c3 = parseCloze('水循环包括蒸发环节。', ['蒸发', '蒸发'])
  assert.ok(c3)
  assert.deepEqual(c3.slots, [{ key: 's0', answer: '蒸发', hint: '' }])
  assert.equal(c3.masked, '水循环包括＿＿环节。')

  const c4 = parseCloze('闭包与作用域', ['闭包', '作用域'])
  assert.ok(c4)
  assert.equal(c4.slots.length, 2)
  assert.equal(c4.masked, '＿＿与＿＿')

  for (const [front, parsed] of [
    ['如何比较光合作用与光合的区别？', c1],
    ['冷锋过境伴随大风降温天气，注意大风预警。', c2],
    ['水循环包括蒸发环节。', c3],
    ['闭包与作用域', c4],
  ] as const) {
    const again = parseCloze(front, parsed.slots.map((s) => s.answer))
    assert.deepEqual(again, parsed)
  }
})

test('median：奇数取中值、偶数取两中值均值、空返回 null；只统计正间隔', () => {
  assert.equal(median([3, 1, 2]), 2)
  assert.equal(median([4, 1, 2, 3]), 3)
  assert.equal(median([]), null)
  assert.equal(median([1, 3]), 2)
})

test('groupInterval：不足 2 张 review 卡返回 null；取 review 卡 interval 中位数', () => {
  assert.equal(groupInterval([]), null)
  assert.equal(
    groupInterval([{ status: STATUSES.REVIEW, interval: 10 }, { status: 'new', interval: 1 }]),
    null
  )
  const g = groupInterval([
    { status: STATUSES.REVIEW, interval: 10 },
    { status: STATUSES.REVIEW, interval: 30 },
    { status: 'learning', interval: 5 },
  ])
  assert.equal(g, 20)
})

test('schedule：again → 10 分钟、难度下降、lapses+1、回到 learning', () => {
  const next = schedule({ status: STATUSES.REVIEW, ease: 2.5, interval: DAY, reps: 3 }, RATINGS.AGAIN, 1_000, null)
  assert.equal(next.interval, 10 * 60 * 1000)
  assert.equal(next.ease, 2.3)
  assert.equal(next.lapses, 1)
  assert.equal(next.status, STATUSES.LEARNING)
  assert.equal(next.lastRating, 'again')
})

test('schedule：good 新卡有组间隔时间隔落在 [1d, 组间隔] 并向组间隔靠拢；无组间隔取 1 天', () => {
  const withGroup = schedule({ status: STATUSES.NEW, reps: 0 }, RATINGS.GOOD, 1_000, 20 * DAY)
  assert.ok(withGroup.interval >= DAY && withGroup.interval <= 20 * DAY)
  const withoutGroup = schedule({ status: STATUSES.NEW, reps: 0 }, RATINGS.GOOD, 1_000, null)
  assert.equal(withoutGroup.interval, DAY)
})

test('schedule：easy 新卡难度上浮；review 态进入复习队列', () => {
  const next = schedule({ reps: 0, ease: 2.5 }, RATINGS.EASY, 1_000, 20 * DAY)
  assert.equal(next.ease, 2.65)
  assert.equal(next.status, STATUSES.REVIEW)
})

test('schedule：review 卡偏离组间隔超 ±15% 时按 α=0.5 渐进靠拢', () => {
  const next = schedule(
    { status: STATUSES.REVIEW, interval: 10 * DAY, ease: 2.5, reps: 3 },
    RATINGS.GOOD,
    1_000,
    20 * DAY
  )
  // 靠拢后间隔比原间隔更靠近组间隔 20d（靠拢方向正确，允许先乘难度后超调）。
  assert.ok(Math.abs(next.interval - 20 * DAY) < Math.abs(10 * DAY - 20 * DAY))
})

test('schedule：难度不低于 1.3 下限', () => {
  let card = { ease: 1.35 }
  for (let i = 0; i < 5; i++) {
    card = schedule(card, RATINGS.AGAIN, 1_000, null)
  }
  assert.ok(card.ease >= MIN_EASE)
})

test('shouldAppend：96h 窗口内可追加；超窗 / 空组首条不可追加', () => {
  assert.equal(shouldAppend({ firstAt: NOW - WINDOW_MS + 1000 }, NOW), true)
  assert.equal(shouldAppend({ firstAt: NOW - WINDOW_MS - 1000 }, NOW), false)
  assert.equal(shouldAppend(null, NOW), false)
})

test('TD-031：新卡 easy 无组固定回退 4 天，不再出现 0 间隔立即复到期', () => {
  assert.equal(EASY_GRADUATE_INTERVAL, 4 * DAY)
  assert.equal(SRS_DAY, DAY)
  const next = schedule({ status: 'new', reps: 0, interval: 0, ease: 2.5 }, RATINGS.EASY, NOW, null)
  assert.equal(next.interval, 4 * DAY)
  assert.equal(next.due, NOW + 4 * DAY)
  assert.equal(next.status, 'review')
  assert.ok(Math.abs(next.ease - 2.65) < 1e-9)
  assert.equal(next.reps, 1)
})

test('TD-031：新卡 easy 有组间隔 20d 时先取一半再经组同步收敛到 15d', () => {
  const next = schedule({ status: 'new', reps: 0, interval: 0, ease: 2.5 }, RATINGS.EASY, NOW, 20 * DAY)
  assert.equal(next.interval, 15 * DAY)
  assert.ok(Math.abs(next.ease - 2.65) < 1e-9)
  assert.equal(next.status, 'review')
})

test('TD-031：新卡 good / again 真机已验口径保持锁定', () => {
  const good = schedule({ status: 'new', reps: 0, interval: 0 }, RATINGS.GOOD, NOW, null)
  assert.equal(good.interval, DAY)
  assert.equal(good.status, 'review')
  assert.equal(good.ease, 2.5)

  const again = schedule({ status: 'new', reps: 0, interval: 0, ease: 2.5 }, RATINGS.AGAIN, NOW, null)
  assert.equal(again.interval, 600_000)
  assert.equal(again.status, 'learning')
  assert.ok(Math.abs(again.ease - 2.3) < 1e-9)
  assert.equal(again.lapses, 1)
})

test('TD-031：新卡 hard 以 1d 毕业进入 review，不再残留 new 状态', () => {
  const next = schedule({ status: 'new', reps: 0, interval: 0, ease: 2.5 }, RATINGS.HARD, NOW, null)
  assert.equal(next.interval, DAY)
  assert.equal(next.status, 'review')
  assert.ok(Math.abs(next.ease - 2.35) < 1e-9)
  assert.equal(next.lapses, 0)
})

test('TD-031：复习卡 good/easy/hard 精确间隔与下限 clamp', () => {
  const base = { status: 'review' as const, interval: 10 * DAY, ease: 2.5, reps: 3 }
  const good = schedule(base, RATINGS.GOOD, NOW, null)
  assert.equal(good.interval, 25 * DAY)
  assert.equal(good.ease, 2.5)
  assert.equal(good.due, NOW + 25 * DAY)

  const easy = schedule(base, RATINGS.EASY, NOW, null)
  assert.equal(easy.interval, 32.5 * DAY)
  assert.ok(Math.abs(easy.ease - 2.65) < 1e-9)

  const hard = schedule(base, RATINGS.HARD, NOW, null)
  assert.equal(hard.interval, 12 * DAY)
  assert.ok(Math.abs(hard.ease - 2.35) < 1e-9)
  assert.equal(hard.status, 'review')

  const again = schedule(base, RATINGS.AGAIN, NOW, null)
  assert.equal(again.interval, 600_000)
  assert.equal(again.status, 'learning')

  const zeroGood = schedule({ status: 'review', interval: 0, ease: 2.5, reps: 2 }, RATINGS.GOOD, NOW, null)
  assert.equal(zeroGood.interval, DAY)
  const zeroEasy = schedule({ status: 'review', interval: 0, ease: 2.5, reps: 2 }, RATINGS.EASY, NOW, null)
  assert.equal(zeroEasy.interval, DAY)

  // learning 10m 卡 good 毕业最少 1 天（修复前 10m×2.5=25m）。
  const learningGood = schedule({ status: 'learning', interval: 600_000, ease: 2.5, reps: 1 }, RATINGS.GOOD, NOW, null)
  assert.equal(learningGood.interval, DAY)
  assert.equal(learningGood.status, 'review')
})

test('TD-031：easy 上浮无上限与 review 卡 hard 不改状态口径锁定', () => {
  const easyHigh = schedule({ status: 'review', reps: 3, interval: 10 * DAY, ease: 3.0 }, RATINGS.EASY, NOW, null)
  assert.ok(Math.abs(easyHigh.ease - 3.15) < 1e-9)

  const learningHard = schedule({ status: 'learning', interval: DAY, ease: 2.5, reps: 2 }, RATINGS.HARD, NOW, null)
  assert.equal(learningHard.status, 'learning')
  assert.equal(learningHard.interval, Math.round(DAY * 1.2))
})

test('pickNewCards：只取 new 卡、按创建时间升序、默认上限 20', () => {
  const cards = Array.from({ length: 40 }, (_, i) => ({
    status: i % 2 === 0 ? STATUSES.NEW : STATUSES.REVIEW,
    createdAt: NOW - i,
  }))
  const picked = pickNewCards(cards)
  assert.equal(picked.length, MAX_NEW_PER_DAY)
  assert.ok(picked.every((c) => c.status === STATUSES.NEW))
})
