import test from 'node:test'
import assert from 'node:assert/strict'
import {
  localBackgroundFill,
  modelBackgroundFillEnabled,
  needsContext,
} from '../src/learning/services/backgroundFill.js'

test('needsContext：长句含实体不需要；短句 / 指代词 / 无实体需要', () => {
  assert.equal(needsContext('什么是 JavaScript 闭包及其词法作用域？', []), false)
  assert.equal(needsContext('它呢？', ['上一轮讨论闭包']), true)
  assert.equal(needsContext('继续', []), true)
  assert.equal(needsContext('aaa', []), true)
})

test('localBackgroundFill：无需补背景时原样保留问题，filledBy=none', () => {
  const refs = [{ messageId: 'q1', role: 'user' as const, excerpt: 'x' }]
  const r = localBackgroundFill({ question: '什么是 JavaScript 闭包？', priorContext: [], sourceRefs: refs })
  assert.equal(r.front, '什么是 JavaScript 闭包？')
  assert.equal(r.filledBy, 'none')
  assert.equal(r.sourceRefs.length, 1)
})

test('localBackgroundFill：需要背景时拼「背景 + 问题」，最多取最近两轮可见上下文', () => {
  const prior = ['第一轮上下文', '第二轮上下文', '第三轮上下文', '第四轮上下文']
  const r = localBackgroundFill({ question: '它怎么实现？', priorContext: prior, sourceRefs: [] })
  assert.equal(r.filledBy, 'local')
  assert.match(r.front, /^背景：/)
  assert.match(r.front, /问题：它怎么实现？$/)
  assert.ok(r.front.includes('第三轮上下文'))
  assert.ok(r.front.includes('第四轮上下文'))
  assert.ok(!r.front.includes('第一轮上下文'))
  assert.ok(!r.front.includes('第二轮上下文'))
})

test('localBackgroundFill：上下文为空时退回原问题', () => {
  const r = localBackgroundFill({ question: '它呢？', priorContext: [], sourceRefs: [] })
  assert.equal(r.front, '它呢？')
  assert.equal(r.filledBy, 'none')
})

test('modelBackgroundFillEnabled：默认关；显式开启且默认关闭时才允许', () => {
  assert.equal(modelBackgroundFillEnabled(undefined), false)
  assert.equal(modelBackgroundFillEnabled(false), false)
  assert.equal(modelBackgroundFillEnabled(true), true)
})
