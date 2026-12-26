import test from 'node:test'
import assert from 'node:assert/strict'
import { createManualScheduler, createFrameThrottle } from '../src/services/adapters/scheduler.js'

test('手动调度：schedule 仅登记，flushAll 按登记顺序执行并清空', () => {
  const sched = createManualScheduler()
  const order: string[] = []
  const h1 = sched.schedule(() => order.push('a'))
  const h2 = sched.schedule(() => order.push('b'))
  assert.equal(sched.pending.size, 2)
  assert.ok(h1 > 0 && h2 > h1)
  assert.equal(sched.flushAll(), 2)
  assert.deepEqual(order, ['a', 'b'])
  assert.equal(sched.pending.size, 0)
})

test('手动调度：cancel 移除登记，flush 指定句柄执行并删除', () => {
  const sched = createManualScheduler()
  let ran = 0
  const h1 = sched.schedule(() => ran += 1)
  const h2 = sched.schedule(() => ran += 1)
  sched.cancel(h1)
  assert.equal(sched.pending.size, 1)
  sched.flush(h2)
  assert.equal(ran, 1)
  assert.equal(sched.pending.size, 0)
})

test('手动调度：clear 清空全部且不执行', () => {
  const sched = createManualScheduler()
  let ran = 0
  sched.schedule(() => ran += 1)
  sched.clear()
  assert.equal(sched.pending.size, 0)
  sched.flushAll()
  assert.equal(ran, 0)
})

test('FrameThrottle 可见路径：排程到调度端口，后续事件合并到同一帧', () => {
  const sched = createManualScheduler()
  const throttle = createFrameThrottle(sched)
  let drawn = 0
  const flush = () => drawn += 1

  throttle.schedule(flush, false)
  assert.equal(sched.pending.size, 1)
  // 第二帧可见事件不重复排程。
  throttle.schedule(flush, false)
  assert.equal(sched.pending.size, 1)

  sched.flushAll()
  assert.equal(drawn, 1)
  assert.equal(sched.pending.size, 0)
})

test('FrameThrottle 隐藏路径：立即 flush，不经过调度端口排队', () => {
  const sched = createManualScheduler()
  const throttle = createFrameThrottle(sched)
  let drawn = 0
  const flush = () => drawn += 1

  throttle.schedule(flush, true)
  assert.equal(drawn, 1)
  assert.equal(sched.pending.size, 0)
})

test('FrameThrottle flush 立即执行并清空待执行帧，cancel 不执行', () => {
  const sched = createManualScheduler()
  const throttle = createFrameThrottle(sched)
  let drawn = 0
  const flush = () => drawn += 1

  throttle.schedule(flush, false)
  throttle.flush(flush)
  assert.equal(drawn, 1)
  assert.equal(sched.pending.size, 0)

  throttle.schedule(flush, false)
  throttle.cancel()
  assert.equal(sched.pending.size, 0)
  assert.equal(drawn, 1)
})
