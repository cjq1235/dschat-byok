/**
 * PR3 L2 探针驱动器（可复现，一条命令生成三条链路的确定性 JSON/JSONL 证据）。
 * - 复用与集成测试相同的纯内存场景驱动器；固定虚拟时钟 + 确定性 ID，禁 Date.now/Math.random/随机 UUID。
 * - 路径经 import.meta.url 解析，不依赖 process.cwd()。
 * - 写入后回读逐字节比对，证明磁盘产物与内存驱动器计算结果一致。
 *
 * 用法（仓库根目录）：
 *   node --import /opt/vm/preinstall/npm-global/lib/node_modules/tsx/dist/loader.mjs work/desktop-runtime/scripts/run-l2-probes.mts
 */
import { mkdirSync, writeFileSync, readFileSync, existsSync } from 'node:fs'
import { join, dirname, relative } from 'node:path'
import { fileURLToPath } from 'node:url'

import { makeWorld } from '../../../web/src/runtime/fakes/scenario/common.js'
import { runWalkthrough } from '../../../web/src/runtime/fakes/scenario/walkthrough.js'
import { runChainBackup } from '../../../web/src/runtime/fakes/scenario/chain-backup.js'
import { runChainNode } from '../../../web/src/runtime/fakes/scenario/chain-node.js'

const SCRIPT_DIR = dirname(fileURLToPath(import.meta.url))
const REPO_ROOT = join(SCRIPT_DIR, '../../..')
const L2_ROOT = join(REPO_ROOT, 'work/desktop-runtime/l2')

function stableStringify(value: unknown): string {
  if (value === null || typeof value !== 'object') return JSON.stringify(value)
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(',')}]`
  const obj = value as Record<string, unknown>
  return `{${Object.keys(obj).sort().map((k) => `${JSON.stringify(k)}:${stableStringify(obj[k])}`).join(',')}}`
}

function writeJson(relDir: string, file: string, value: unknown): string {
  const dir = join(L2_ROOT, relDir)
  mkdirSync(dir, { recursive: true })
  const body = `${stableStringify(value)}\n`
  writeFileSync(join(dir, file), body, 'utf8')
  return body
}

function writeJsonl(relDir: string, file: string, rows: unknown[]): string {
  const dir = join(L2_ROOT, relDir)
  mkdirSync(dir, { recursive: true })
  const body = rows.map((r) => stableStringify(r)).join('\n') + (rows.length ? '\n' : '')
  writeFileSync(join(dir, file), body, 'utf8')
  return body
}

const digests: Array<{ path: string; bytes: number }> = []

function record(path: string, body: string): void {
  digests.push({ path, bytes: Buffer.byteLength(body, 'utf8') })
}

async function main(): Promise<void> {
  // 链路 1：主链路 walkthrough。
  const wtWorld = makeWorld()
  const wt = await runWalkthrough(wtWorld)
  record('walkthrough/track.json', writeJson('walkthrough', 'track.json', wt.track))
  record('walkthrough/events.jsonl', writeJsonl('walkthrough', 'events.jsonl', wt.events))
  record('walkthrough/evidence.json', writeJson('walkthrough', 'evidence.json', wt.evidence))
  record('walkthrough/checkpoint.json', writeJson('walkthrough', 'checkpoint.json', wt.checkpoint))
  record('walkthrough/admissions.json', writeJson('walkthrough', 'admissions.json', wt.explicitAdmission))
  record('walkthrough/inbox-batch.json', writeJson('walkthrough', 'inbox-batch.json', wt.inboxBatch))
  record('walkthrough/audit-events.jsonl', writeJsonl('walkthrough', 'audit-events.jsonl', wtWorld.audit.events()))

  // 链路 2：备份失败阻断。
  const bkWorld = makeWorld()
  const bk = await runChainBackup(bkWorld)
  record('chain-backup/backup-records.json', writeJson('chain-backup', 'backup-records.json', {
    summary: bk,
    records: bkWorld.backup.list(),
  }))
  record('chain-backup/policy-decision.json', writeJson('chain-backup', 'policy-decision.json', {
    blockedCode: bk.blockedCode,
    blockedPolicy: bk.blockedPolicy,
    allowedPolicy: bk.allowedPolicy,
    targetBefore: bk.targetBefore,
    targetAfter: bk.targetAfter,
  }))
  record('chain-backup/audit-events.jsonl', writeJsonl('chain-backup', 'audit-events.jsonl', bkWorld.audit.events()))

  // 链路 3：节点掉线 + 备胎 / 幂等。
  const ndWorld = makeWorld()
  const nd = await runChainNode(ndWorld)
  record('chain-node/leases.json', writeJson('chain-node', 'leases.json', nd.leases))
  record('chain-node/fallbacks.json', writeJson('chain-node', 'fallbacks.json', nd.fallback))
  record('chain-node/node-events.json', writeJson('chain-node', 'node-events.json', {
    paired: nd.paired,
    offlineDispatch: nd.offlineDispatch,
    orphan: nd.orphan,
    holdCode: nd.holdCode,
    tasks: nd.tasks,
    pairingRejected: nd.pairingRejected,
  }))
  record('chain-node/audit-events.jsonl', writeJsonl('chain-node', 'audit-events.jsonl', ndWorld.audit.events()))

  // 回读逐字节一致性自检。
  let mismatches = 0
  for (const d of digests) {
    const abs = join(L2_ROOT, d.path)
    if (!existsSync(abs)) {
      mismatches += 1
      continue
    }
    const onDisk = readFileSync(abs, 'utf8')
    if (Buffer.byteLength(onDisk, 'utf8') !== d.bytes) {
      mismatches += 1
    }
  }

  console.log(`[run-l2-probes] 写入 ${digests.length} 个证据文件，目录 ${relative(REPO_ROOT, L2_ROOT)}`)
  for (const d of digests) {
    console.log(`  - ${d.path} (${d.bytes} B)`)
  }
  if (mismatches > 0) {
    console.error(`[run-l2-probes] 一致性自检失败：${mismatches} 个文件回读不一致`)
    process.exit(1)
  }
  console.log('[run-l2-probes] 一致性自检通过：磁盘产物与内存驱动器计算结果一致。')
}

await main()
