import test from 'node:test'
import assert from 'node:assert/strict'
import { formatClozeFront } from '../src/learning/services/clozeView.js'
import type { ClozeSlot } from '../src/learning/ports/cardPort.js'

const slots = (...answers: string[]): ClozeSlot[] =>
  answers.map((answer, index) => ({ key: `s${index}`, answer, hint: '' }))

test('显式挖空：复习前隐藏答案，揭示后去掉标记并保留 Markdown', () => {
  const front = '**概念**\n\n==闭包== 是函数与 ==词法作用域== 的组合。'
  const state = slots('闭包', '词法作用域')

  assert.equal(formatClozeFront(front, state, false), '**概念**\n\n＿＿ 是函数与 ＿＿ 的组合。')
  assert.equal(
    formatClozeFront(front, state, true),
    '**概念**\n\n闭包 是函数与 词法作用域 的组合。'
  )
})

test('关键词挖空：按已保存槽位逐项隐藏，揭示时保留原题面', () => {
  const front = '闭包捕获词法作用域，闭包仍可访问外层变量。'
  const state = slots('闭包', '词法作用域')

  assert.equal(formatClozeFront(front, state, false), '＿＿捕获＿＿，闭包仍可访问外层变量。')
  assert.equal(formatClozeFront(front, state, true), front)
})

test('缺少有效槽位时安全显示原文，不产生异常标记', () => {
  assert.equal(formatClozeFront('普通问答', [], false), '普通问答')
  assert.equal(formatClozeFront('普通问答', [], true), '普通问答')
})

test('同一答案多槽位：逐槽揭示，所有标记都被剥掉', () => {
  const front = '==闭包== 捕获 ==闭包== 依赖的作用域。'
  const state = slots('闭包', '闭包')

  assert.equal(formatClozeFront(front, state, false), '＿＿ 捕获 ＿＿ 依赖的作用域。')
  assert.equal(formatClozeFront(front, state, true), '闭包 捕获 闭包 依赖的作用域。')
})

test('显式标记与未标记同词混合：揭示只剥标记，不动普通文本', () => {
  const front = '==闭包== 与闭包是同一概念。'
  const state = slots('闭包')

  assert.equal(formatClozeFront(front, state, false), '＿＿ 与闭包是同一概念。')
  assert.equal(formatClozeFront(front, state, true), '闭包 与闭包是同一概念。')
})

test('标记内容超过 20 字符不算显式挖空，回退关键词路径', () => {
  const long = '一二三四五六七八九十一二三四五六七八九十一二三四五'
  const front = `==${long}== 是超长标记`

  assert.equal(formatClozeFront(front, [], false), front)
  assert.equal(formatClozeFront(front, [], true), front)
})
