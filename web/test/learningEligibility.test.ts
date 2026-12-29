import test from 'node:test'
import assert from 'node:assert/strict'
import { eligibleForCard, eligibilityMessage } from '../src/learning/services/cardEligibility.js'
import type { EligibilityInput, EligibilityMode } from '../src/learning/services/cardEligibility.js'

const base: EligibilityInput = { status: 'done', text: '完整回答内容' }

const modes: EligibilityMode[] = ['auto', 'semi-auto', 'manual']

test('done 且非空、非拒绝、非模板：三种方式均可成卡', () => {
  for (const mode of modes) {
    const r = eligibleForCard(base, mode)
    assert.equal(r.eligible, true, `${mode} 应可成卡`)
    assert.equal(r.reason, 'ok')
  }
})

test('stopped 且有正文：仅手动可成卡，自动 / 候选不收', () => {
  const stopped: EligibilityInput = { ...base, status: 'stopped' }
  assert.equal(eligibleForCard(stopped, 'manual').eligible, true)
  for (const mode of ['auto', 'semi-auto'] as const) {
    const r = eligibleForCard(stopped, mode)
    assert.equal(r.eligible, false)
    assert.equal(r.reason, 'stopped_not_complete')
  }
})

test('error / pending / streaming：任何方式都不可成卡', () => {
  for (const status of ['error', 'pending', 'streaming'] as const) {
    for (const mode of modes) {
      const r = eligibleForCard({ ...base, status }, mode)
      assert.equal(r.eligible, false)
    }
  }
  assert.equal(eligibleForCard({ ...base, status: 'error' }, 'manual').reason, 'error_reply')
  assert.equal(eligibleForCard({ ...base, status: 'pending' }, 'manual').reason, 'inflight')
})

test('refusal / 模板 / 空正文 / 仅工具块：全部拒绝', () => {
  assert.equal(eligibleForCard({ ...base, isRefusal: true }, 'manual').reason, 'refusal')
  assert.equal(eligibleForCard({ ...base, stopReason: 'refusal' }, 'manual').reason, 'refusal')
  assert.equal(eligibleForCard({ ...base, isTemplate: true }, 'manual').reason, 'template')
  assert.equal(eligibleForCard({ ...base, text: '   ' }, 'manual').reason, 'empty_text')
  assert.equal(eligibleForCard({ ...base, hasToolOnly: true }, 'manual').reason, 'tool_only')
})

test('D4：模式 B 挖空卡不自动成卡；显式放开或 qa/diagram 可自动', () => {
  const clozeB: EligibilityInput = { ...base, groupMode: 'B', proposedKind: 'cloze' }
  assert.equal(eligibleForCard(clozeB, 'auto').reason, 'mode_b_cloze_not_auto')
  assert.equal(eligibleForCard({ ...clozeB, modeBAutoAllowed: true }, 'auto').eligible, true)
  assert.equal(eligibleForCard({ ...clozeB, proposedKind: 'qa' }, 'auto').eligible, true)
  assert.equal(eligibleForCard({ ...clozeB, proposedKind: 'diagram' }, 'auto').eligible, true)
})

test('F3：纯图 / 纯 SVG / 图文混合不被 empty_text 拒绝', () => {
  const imageOnly: EligibilityInput = { ...base, text: '   ', hasImageContent: true }
  assert.equal(eligibleForCard(imageOnly, 'manual').eligible, true)
  assert.equal(eligibleForCard(imageOnly, 'auto').reason, 'ok')

  const svgOnly: EligibilityInput = { ...base, text: '', hasSvgContent: true }
  assert.equal(eligibleForCard(svgOnly, 'manual').eligible, true)

  const mixed: EligibilityInput = { ...base, text: '', hasImageContent: true, hasSvgContent: true }
  assert.equal(eligibleForCard(mixed, 'manual').eligible, true)
})

test('F3：无旗标回归不变；图片旗标不绕过工具块 / 进行中门槛', () => {
  assert.equal(eligibleForCard({ ...base, text: '   ' }, 'manual').reason, 'empty_text')
  const toolOnly: EligibilityInput = { ...base, text: '', hasToolOnly: true, hasImageContent: true }
  assert.equal(eligibleForCard(toolOnly, 'manual').reason, 'tool_only')
  const streaming: EligibilityInput = { ...base, status: 'streaming', hasImageContent: true }
  assert.equal(eligibleForCard(streaming, 'manual').reason, 'inflight')
})

test('原因码有人读提示文案', () => {
  assert.ok(eligibilityMessage('stopped_not_complete').length > 0)
  assert.ok(eligibilityMessage('ok').length > 0)
})
