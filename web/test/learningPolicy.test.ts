import test from 'node:test'
import assert from 'node:assert/strict'
import {
  CANDIDATE_TTL_MS,
  MAX_GROUP_SIZE,
  MODEL_BACKGROUND_FILL_DEFAULT,
  MODE_B_AUTO_DEFAULT,
  RECYCLE_BIN_MS,
  defaultGlobalPolicy,
  resolvePolicy,
} from '../src/learning/services/cardPolicy.js'
import type { GlobalPolicy } from '../src/learning/services/cardPolicy.js'

const full = (): GlobalPolicy => ({ ...defaultGlobalPolicy() })

test('默认决策：manual、候选 7 天、回收站 30 天、超大组 30、模型背景关、模式 B auto 关', () => {
  assert.equal(defaultGlobalPolicy().defaultStrategy, 'manual')
  assert.equal(CANDIDATE_TTL_MS, 7 * 24 * 3600 * 1000)
  assert.equal(RECYCLE_BIN_MS, 30 * 24 * 3600 * 1000)
  assert.equal(MAX_GROUP_SIZE, 30)
  assert.equal(MODEL_BACKGROUND_FILL_DEFAULT, false)
  assert.equal(MODE_B_AUTO_DEFAULT, false)
})

test('cardsEnabled=false：三列全 false，不被能力位兜底', () => {
  const p = resolvePolicy({ ...full(), cardsEnabled: false }, 'auto')
  assert.deepEqual(p, { auto: false, candidate: false, manual: false })
})

test('off：三列全 ×，全局 manualCardAllowed=true 也不兜底手动（N1）', () => {
  const p = resolvePolicy(full(), 'off')
  assert.deepEqual(p, { auto: false, candidate: false, manual: false })
})

test('inherit：跟随全局默认策略 manual → 仅手动', () => {
  assert.deepEqual(resolvePolicy(full(), 'inherit'), { auto: false, candidate: false, manual: true })
})

test('inherit：默认 semi-auto → 候选随 autoMemoryEnabled；默认 auto → 自动随 autoMemoryEnabled', () => {
  const semi: GlobalPolicy = { ...full(), defaultStrategy: 'semi-auto' }
  assert.deepEqual(resolvePolicy(semi, 'inherit'), { auto: false, candidate: true, manual: true })
  const auto: GlobalPolicy = { ...full(), defaultStrategy: 'auto' }
  assert.deepEqual(resolvePolicy(auto, 'inherit'), { auto: true, candidate: false, manual: true })
})

test('manual：仅手动；semi-auto：候选；auto：自动；手动位独立', () => {
  assert.deepEqual(resolvePolicy(full(), 'manual'), { auto: false, candidate: false, manual: true })
  assert.deepEqual(resolvePolicy(full(), 'semi-auto'), { auto: false, candidate: true, manual: true })
  assert.deepEqual(resolvePolicy(full(), 'auto'), { auto: true, candidate: false, manual: true })
})

test('manualCardAllowed=false：所有策略手动列均 false，不影响自动 / 候选位', () => {
  const noManual: GlobalPolicy = { ...full(), manualCardAllowed: false }
  assert.equal(resolvePolicy(noManual, 'manual').manual, false)
  assert.equal(resolvePolicy(noManual, 'semi-auto').manual, false)
  assert.equal(resolvePolicy(noManual, 'auto').manual, false)
  assert.equal(resolvePolicy(noManual, 'auto').auto, true)
})

test('autoMemoryEnabled=false：自动 / 候选关闭，手动不受影响', () => {
  const noAuto: GlobalPolicy = { ...full(), autoMemoryEnabled: false }
  assert.equal(resolvePolicy(noAuto, 'auto').auto, false)
  assert.equal(resolvePolicy(noAuto, 'semi-auto').candidate, false)
  assert.equal(resolvePolicy(noAuto, 'auto').manual, true)
})
