import test from 'node:test'
import assert from 'node:assert/strict'
import {
  defaultSvgLoopConfig,
  fixSvgLoopBaseCap,
  genTimeoutSec,
  normalizeSvgLoopConfig,
  reviewTimeoutSec,
} from '../src/learning/services/cardPolicy.js'
import { readSvgLoopConfig, writeSvgLoopConfig } from '../src/learning/services/policySettings.js'
import type { KvPort } from '../src/services/storage/ports.js'

const makeKv = (): KvPort => {
  const map = new Map<string, string>()
  return {
    getItem: (key) => map.get(key) ?? null,
    setItem: (key, value) => void map.set(key, value),
    removeItem: (key) => void map.delete(key),
  }
}

test('默认配置：开关开、池容量与超时区间取定案默认值', () => {
  const config = defaultSvgLoopConfig()
  assert.equal(config.svgReviewLoopEnabled, true)
  assert.equal(config.svgTimeoutResetEnabled, true)
  assert.equal(config.svgMaxLoopRounds, 3)
  assert.equal(config.svgMaxTimeoutResetsTotal, 4)
  assert.equal(config.svgMaxTotalDurationSec, 900)
  assert.equal(config.svgStreamStallTimeoutSec, 60)
  assert.equal(config.genBaseTimeoutSec, 180)
  assert.equal(config.genTimeoutStepSec, 60)
  assert.equal(config.genMaxTimeoutSec, 600)
  assert.equal(config.reviewBaseTimeoutSec, 120)
  assert.equal(config.reviewTimeoutStepSec, 30)
  assert.equal(config.reviewMaxTimeoutSec, 240)
})

test('空 / 部分 / 损坏 JSON / 非对象均回退默认', () => {
  assert.deepEqual(normalizeSvgLoopConfig(null), defaultSvgLoopConfig())
  assert.deepEqual(normalizeSvgLoopConfig(undefined), defaultSvgLoopConfig())
  assert.deepEqual(normalizeSvgLoopConfig([]), defaultSvgLoopConfig())
  assert.deepEqual(normalizeSvgLoopConfig('string'), defaultSvgLoopConfig())
  assert.deepEqual(normalizeSvgLoopConfig(42), defaultSvgLoopConfig())
  assert.deepEqual(normalizeSvgLoopConfig({ svgMaxLoopRounds: 7 }), {
    ...defaultSvgLoopConfig(),
    svgMaxLoopRounds: 7,
  })
  assert.deepEqual(normalizeSvgLoopConfig({ svgReviewLoopEnabled: 'yes' }), defaultSvgLoopConfig())
})

test('全部数值字段越界 clamp；旧 v1 多余字段忽略', () => {
  const raw = {
    svgStageTimeoutSeconds: 30, // 旧字段，忽略
    svgMaxLoopRounds: 15, // 11–20 → 10
    svgMaxTimeoutResetsTotal: 99,
    svgMaxTotalDurationSec: 9999,
    svgStreamStallTimeoutSec: 1,
    genBaseTimeoutSec: 5,
    genTimeoutStepSec: 999,
    genMaxTimeoutSec: 5,
    reviewBaseTimeoutSec: 5,
    reviewTimeoutStepSec: 999,
    reviewMaxTimeoutSec: 5,
  }
  const config = normalizeSvgLoopConfig(raw)
  assert.equal(config.svgMaxLoopRounds, 10)
  assert.equal(config.svgMaxTimeoutResetsTotal, 10)
  assert.equal(config.svgMaxTotalDurationSec, 3600)
  assert.equal(config.svgStreamStallTimeoutSec, 15)
  assert.equal(config.genBaseTimeoutSec, 30)
  assert.equal(config.genTimeoutStepSec, 300)
  assert.equal(config.genMaxTimeoutSec, 30)
  assert.equal(config.reviewBaseTimeoutSec, 30)
  assert.equal(config.reviewTimeoutStepSec, 300)
  assert.equal(config.reviewMaxTimeoutSec, 30)
  assert.equal('svgStageTimeoutSeconds' in config, false)
})

test('base > cap 保存时自动修正：cap 抬到 base', () => {
  const fixed = fixSvgLoopBaseCap({
    ...defaultSvgLoopConfig(),
    genBaseTimeoutSec: 300,
    genMaxTimeoutSec: 120,
    reviewBaseTimeoutSec: 200,
    reviewMaxTimeoutSec: 90,
  })
  assert.equal(fixed.genMaxTimeoutSec, 300)
  assert.equal(fixed.reviewMaxTimeoutSec, 200)
})

test('KV 读写往返；损坏 JSON 回退默认', () => {
  const kv = makeKv()
  const config = { ...defaultSvgLoopConfig(), svgMaxLoopRounds: 5, genMaxTimeoutSec: 300 }
  writeSvgLoopConfig(config, kv)
  assert.deepEqual(readSvgLoopConfig(kv), config)
  kv.setItem('chat-demo:svg:loop', '{not-json')
  assert.deepEqual(readSvgLoopConfig(kv), defaultSvgLoopConfig())
})

test('生成递增超时：1→180、2→240、3→300，封顶 600', () => {
  const config = defaultSvgLoopConfig()
  assert.equal(genTimeoutSec(config, 1), 180)
  assert.equal(genTimeoutSec(config, 2), 240)
  assert.equal(genTimeoutSec(config, 3), 300)
  assert.equal(genTimeoutSec(config, 100), 600)
})

test('审查递增超时：同草稿 1→120、2→150、3→180，封顶 240', () => {
  const config = defaultSvgLoopConfig()
  assert.equal(reviewTimeoutSec(config, 1), 120)
  assert.equal(reviewTimeoutSec(config, 2), 150)
  assert.equal(reviewTimeoutSec(config, 3), 180)
  assert.equal(reviewTimeoutSec(config, 100), 240)
})
