/**
 * L2 产物一致性自检：用与探针脚本相同的纯内存驱动器重新计算，与磁盘已提交的 L2 JSON/JSONL
 * 深比较；只读不写，不改动已提交产物。证明提交的证据文件与内存驱动器结果逐字段一致。
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { makeWorld } from '../../../src/runtime/fakes/scenario/common.js'
import { runWalkthrough } from '../../../src/runtime/fakes/scenario/walkthrough.js'
import { runChainBackup } from '../../../src/runtime/fakes/scenario/chain-backup.js'
import { runChainNode } from '../../../src/runtime/fakes/scenario/chain-node.js'

const HERE = dirname(fileURLToPath(import.meta.url))
const L2 = join(HERE, '../../../../work/desktop-runtime/l2')

function readJson(rel: string): unknown {
  return JSON.parse(readFileSync(join(L2, rel), 'utf8'))
}
function readJsonl(rel: string): unknown[] {
  const src = readFileSync(join(L2, rel), 'utf8').trim()
  return src === '' ? [] : src.split('\n').map((line) => JSON.parse(line))
}

test('L2 一致性：walkthrough 磁盘产物与内存驱动器逐字段一致', async () => {
  const world = makeWorld()
  const wt = await runWalkthrough(world)
  assert.deepEqual(readJson('walkthrough/track.json'), wt.track)
  assert.deepEqual(readJson('walkthrough/evidence.json'), wt.evidence)
  assert.deepEqual(readJson('walkthrough/checkpoint.json'), wt.checkpoint)
  assert.deepEqual(readJson('walkthrough/admissions.json'), wt.explicitAdmission)
  assert.deepEqual(readJson('walkthrough/inbox-batch.json'), wt.inboxBatch)
  assert.deepEqual(readJsonl('walkthrough/events.jsonl'), wt.events)
  assert.deepEqual(readJsonl('walkthrough/audit-events.jsonl'), world.audit.events())
})

test('L2 一致性：chain-backup 磁盘产物与内存驱动器逐字段一致', async () => {
  const world = makeWorld()
  const bk = await runChainBackup(world)
  assert.deepEqual(readJson('chain-backup/backup-records.json'), { summary: bk, records: world.backup.list() })
  assert.deepEqual(readJson('chain-backup/policy-decision.json'), {
    blockedCode: bk.blockedCode,
    blockedPolicy: bk.blockedPolicy,
    allowedPolicy: bk.allowedPolicy,
    targetBefore: bk.targetBefore,
    targetAfter: bk.targetAfter,
  })
  assert.deepEqual(readJsonl('chain-backup/audit-events.jsonl'), world.audit.events())
})

test('L2 一致性：chain-node 磁盘产物与内存驱动器逐字段一致', async () => {
  const world = makeWorld()
  const nd = await runChainNode(world)
  assert.deepEqual(readJson('chain-node/leases.json'), nd.leases)
  assert.deepEqual(readJson('chain-node/fallbacks.json'), nd.fallback)
  assert.deepEqual(readJson('chain-node/node-events.json'), {
    paired: nd.paired,
    offlineDispatch: nd.offlineDispatch,
    orphan: nd.orphan,
    holdCode: nd.holdCode,
    tasks: nd.tasks,
    pairingRejected: nd.pairingRejected,
  })
  assert.deepEqual(readJsonl('chain-node/audit-events.jsonl'), world.audit.events())
})
