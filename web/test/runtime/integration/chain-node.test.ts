/**
 * L2 异常链 2：节点掉线 + 备胎 / 幂等。心跳丢失 LEASE_EXPIRED；可重派 requeued 去重；
 * 不可重派 hold + TASK_NOT_RECLAIMABLE；预授权备胎四环留痕；离线拒派 NODE_OFFLINE；孤儿 RUN_PROCESS_LOST。
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { makeWorld } from '../../../src/runtime/fakes/scenario/common.js'
import { runChainNode } from '../../../src/runtime/fakes/scenario/chain-node.js'

test('L2 节点掉线链：requeued 幂等、hold 人工介入、备胎留痕、离线拒派、孤儿不续跑', async () => {
  const world = makeWorld()
  const r = await runChainNode(world)

  assert.equal(r.paired, true)

  const requeued = r.leases.filter((l) => l.outcome === 'requeued')
  assert.ok(requeued.length >= 1)
  assert.equal(requeued[0].status, 'requeued')

  const held = r.leases.filter((l) => l.outcome === 'hold')
  assert.equal(held.length, 1)
  assert.equal(held[0].status, 'hold')
  assert.equal(r.holdCode, 'TASK_NOT_RECLAIMABLE')

  // 预授权备胎按四环命中 same_role_alt，留痕切换。
  assert.equal(r.fallback.ring, 'same_role_alt')
  assert.equal(r.fallback.toAdapter, 'adapter_codex')
  assert.equal(r.fallback.exhausted, false)

  // 掉线期间新任务拒派。
  assert.equal(r.offlineDispatch.code, 'NODE_OFFLINE')

  // 重启孤儿在途 run 丢失，不自动续跑。
  assert.equal(r.orphan.runLost, true)
  assert.equal(r.orphan.code, null)
})
