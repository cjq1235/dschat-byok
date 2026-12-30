import test from 'node:test'
import assert from 'node:assert/strict'
import {
  canStartSvgJob,
  hasUsableSvgReply,
  inFlightSvgJob,
  type SvgEntryInput,
} from '../src/services/chat/svgEntryRule.js'
import type { SvgJobStatus } from '../src/services/chat/svgJobTypes.js'

const base: SvgEntryInput = {
  status: 'done',
  text: '这是一段可用于出图的回答正文。',
  stopReason: null,
  isRefusal: false,
  isTemplate: false,
  hasToolOnly: false,
}

const makeJob = (status: SvgJobStatus) => ({ status })

test('1. done + 有文本 + 无在途 job → 可点', () => {
  assert.equal(canStartSvgJob(base), true)
  assert.equal(hasUsableSvgReply(base), true)
})

test('2. done + 空正文（空 blocks）→ 不可点；纯 refusal → 不可点', () => {
  const empty: SvgEntryInput = { ...base, text: '', stopReason: null }
  assert.equal(canStartSvgJob(empty), false)
  const refusal: SvgEntryInput = { ...base, isRefusal: true, stopReason: 'refusal' }
  assert.equal(canStartSvgJob(refusal), false)
})

test('3. stopped + 有文本 → 可点', () => {
  const stopped: SvgEntryInput = { ...base, status: 'stopped' }
  assert.equal(canStartSvgJob(stopped), true)
})

test('4. stopped + 空正文 → 不可点', () => {
  const stoppedEmpty: SvgEntryInput = { ...base, status: 'stopped', text: '' }
  assert.equal(canStartSvgJob(stoppedEmpty), false)
})

test('5. pending / streaming / error 一律不可点（不论有无内容、有无在途）', () => {
  for (const status of ['pending', 'streaming', 'error'] as const) {
    const input: SvgEntryInput = { ...base, status }
    assert.equal(canStartSvgJob(input), false, `${status} 应禁用`)
    assert.equal(canStartSvgJob(input, makeJob('done')), false, `${status} + 终态 job 仍应禁用`)
  }
})

test('6. done / stopped 下 job 为 generating / reviewing / revising → 不可点', () => {
  for (const status of ['generating', 'reviewing', 'revising'] as const) {
    for (const msgStatus of ['done', 'stopped'] as const) {
      const input: SvgEntryInput = { ...base, status: msgStatus }
      assert.equal(canStartSvgJob(input, makeJob(status)), false, `${msgStatus} + ${status} 应禁用`)
      assert.equal(inFlightSvgJob(makeJob(status)), true)
    }
  }
})

test('7. done / stopped 下 job 为 done 或 failed（含 failed + aborted）→ 可点', () => {
  for (const msgStatus of ['done', 'stopped'] as const) {
    const input: SvgEntryInput = { ...base, status: msgStatus }
    assert.equal(canStartSvgJob(input, makeJob('done')), true, `${msgStatus} + done job 可点`)
    assert.equal(canStartSvgJob(input, makeJob('failed')), true, `${msgStatus} + failed job 可点`)
    assert.equal(inFlightSvgJob(makeJob('done')), false)
    assert.equal(inFlightSvgJob(makeJob('failed')), false)
  }
})

test('8. isTemplate / hasToolOnly / isRefusal / stopReason=refusal 任一命中 → 不可点', () => {
  const template: SvgEntryInput = { ...base, isTemplate: true }
  assert.equal(canStartSvgJob(template), false)
  const toolOnly: SvgEntryInput = { ...base, hasToolOnly: true }
  assert.equal(canStartSvgJob(toolOnly), false)
  const refusal: SvgEntryInput = { ...base, isRefusal: true }
  assert.equal(canStartSvgJob(refusal), false)
  const stopRefusal: SvgEntryInput = { ...base, stopReason: 'refusal' }
  assert.equal(canStartSvgJob(stopRefusal), false)
})

test('9. 纯图消息（text 为空）即使有问题侧附件，入口判定为不可点', () => {
  const pureImage: SvgEntryInput = { ...base, text: '' }
  assert.equal(hasUsableSvgReply(pureImage), false)
  assert.equal(canStartSvgJob(pureImage), false)
})

test('空文本与空白文本都视为不可用', () => {
  assert.equal(hasUsableSvgReply({ ...base, text: '   ' }), false)
  assert.equal(hasUsableSvgReply({ ...base, text: '' }), false)
})
