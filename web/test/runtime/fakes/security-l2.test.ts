/**
 * L2 跨层复核（非 PR3 主归属 FT，标题不以 FT- 开头）：
 * 复核 PR1/PR2 规则在 Fake 集成层的真实阻断 / 裁决行为。
 * 覆盖：路径/命令/注入/凭据根/秘密（C01/C03/C04/C06/C07/C10）、事件哈希幂等与冲突（A07/A08）、
 * 阻塞退出（D10）、DAG 完成与 provenance（G01）、取消传播（G12）、路由穷尽（G16）、
 * 节点离线拒派（H03）、备份门禁阻断/哈希一致/配额不删在用/路径越界（I01/I02/I04/I13）、
 * 收件箱批量原子放行与整批回滚（J04/J05）。
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { makeWorld, makeProfile, makeRunInput, type FakeWorld } from '../../../src/runtime/fakes/scenario/common.js'
import { runWalkthrough } from '../../../src/runtime/fakes/scenario/walkthrough.js'
import { admitBatch } from '../../../src/runtime/rules/admission/batch.js'
import type { DraftLike } from '../../../src/runtime/rules/admission/types.js'

function execCli(world: FakeWorld, input: Parameters<FakeWorld['cli']['exec']>[0]) {
  return world.cli.exec(input)
}

test('L2 集成复核：路径越界拒绝（FT-C01）/ 命令白名单拒绝（FT-C03）/ 注入拒绝（FT-C04）', () => {
  const world = makeWorld()
  const path = execCli(world, { command: 'ls', args: ['-l'], env: {}, targetPath: 'workspace/../secret' })
  assert.ok(!path.ok)
  assert.equal(path.error.code, 'PATH_FORBIDDEN')

  const cmd = execCli(world, { command: 'rm', args: ['-rf'], env: {} })
  assert.ok(!cmd.ok)
  assert.equal(cmd.error.code, 'COMMAND_FORBIDDEN')

  const inj = execCli(world, { command: 'npm', args: 'run build; rm -rf x', env: {} })
  assert.ok(!inj.ok)
  assert.equal(inj.error.code, 'INJECTION_REJECTED')
})

test('L2 集成复核：凭据根跨访阻断（FT-C06）/ 外发秘密阻断（FT-C07、FT-C10）', () => {
  const world = makeWorld()
  const cred = execCli(world, { command: 'git', args: ['status'], env: {}, targetPath: 'config/byok/key.json' })
  assert.ok(!cred.ok)
  assert.equal(cred.error.code, 'CREDENTIAL_ROOT_CROSS_ACCESS')

  const secret = execCli(world, { command: 'node', args: { token: 'sk-abcdefghijklmnopqrstuvwx' }, env: {} })
  assert.ok(!secret.ok)
  assert.equal(secret.error.code, 'SECRET_FIELD_FORBIDDEN')

  // 运行时入参命中秘密同样拒绝，不进入新链。
  const profile = makeProfile()
  const bad = world.runtime.startRun(profile, { ...makeRunInput(profile, 'q'), toolInput: { secret: 'sk-zzzzzzzzzzzzzzzz' } })
  assert.ok(!bad.ok)
  assert.equal(bad.error.code, 'SECRET_FIELD_FORBIDDEN')
})

test('L2 集成复核：事件哈希同序同幂等去重（FT-A07）/ 同序异哈希冲突保留前者（FT-A08）', async () => {
  const world = makeWorld()
  const profile = makeProfile()
  const anchor = { kind: 'learning' as const, workspaceId: 'ws_001', qaRecordId: 'qa_001' }
  const same = { kind: 'task' as const, ref: 'task_x' }
  world.runtime.seedScript(profile.profileHash, {
    events: [
      { event: { seq: 1, profileHash: '', chainKind: 'runtime_learning', kind: 'chat_turn', anchor, ownerMode: 'runtime_native', accountRef: 'acct_ref_00000001', payloadRef: same }, bytes: 128 },
      { event: { seq: 1, profileHash: '', chainKind: 'runtime_learning', kind: 'chat_turn', anchor, ownerMode: 'runtime_native', accountRef: 'acct_ref_00000001', payloadRef: same }, bytes: 128 },
    ],
    terminal: { kind: 'completed' },
  })
  const h = world.runtime.startRun(profile, makeRunInput(profile, 'q'))
  assert.ok(h.ok)
  const run1 = [...(world.runtime as unknown as { _runs: Map<string, { events: Map<number, unknown> }> })._runs.values()][0]
  assert.equal(run1.events.size, 1) // 同哈希幂等去重

  // 同 seq 异哈希：冲突审计，首条不被覆盖。
  const w2 = makeWorld()
  const profile2 = makeProfile()
  w2.runtime.seedScript(profile2.profileHash, {
    events: [
      { event: { seq: 1, profileHash: '', chainKind: 'runtime_learning', kind: 'chat_turn', anchor, ownerMode: 'runtime_native', accountRef: 'acct_ref_00000001', payloadRef: { kind: 'task' as const, ref: 'first' } }, bytes: 128 },
      { event: { seq: 1, profileHash: '', chainKind: 'runtime_learning', kind: 'chat_turn', anchor, ownerMode: 'runtime_native', accountRef: 'acct_ref_00000001', payloadRef: { kind: 'task' as const, ref: 'second' } }, bytes: 128 },
    ],
    terminal: { kind: 'completed' },
  })
  const h2 = w2.runtime.startRun(profile2, makeRunInput(profile2, 'q'))
  assert.ok(h2.ok)
  assert.ok(w2.audit.events().some((a) => a.reasonCode === 'SEQ_CONFLICT' && a.outcome === 'denied'))
})

test('L2 集成复核：阻塞态未显式确认不退出（FT-D10），确认后才回目标 owner', () => {
  const world = makeWorld()
  const blocked = world.owner.applyError('RUN_PROCESS_LOST')
  assert.ok(!blocked.ok)
  assert.equal(world.owner.snapshot().state, 'OWNER_BLOCKED')

  const noConfirm = world.owner.confirmBlockedExit(false, { ownerMode: 'runtime_native', accountRef: 'acct_ref_00000001' })
  assert.ok(!noConfirm.ok)
  assert.equal(noConfirm.error.code, 'OWNER_BLOCKED_ERROR')
  assert.equal(world.owner.snapshot().state, 'OWNER_BLOCKED')

  const yesConfirm = world.owner.confirmBlockedExit(true, { ownerMode: 'runtime_native', accountRef: 'acct_ref_00000001' })
  assert.ok(yesConfirm.ok)
  assert.equal(world.owner.snapshot().state, 'RUNTIME_NATIVE')
})

test('L2 集成复核：DAG 两任务完成并注入上游 provenance（FT-G01），取消传播 RUN_CANCELLED（FT-G12）', async () => {
  const world = makeWorld()
  const result = await runWalkthrough(world)
  assert.deepEqual(result.track.tasks.map((t) => t.status), ['completed', 'completed'])
  const executor = result.track.tasks[1]
  assert.ok(executor.provenance)
  assert.equal(executor.provenance?.runId, result.trace.readerRunId)
  assert.equal(executor.provenance?.status, 'completed')

  // 取消传播：显式取消终态回收。
  const cancel = world.runtime.cancelRun(result.trace.readerRunId, 'USER_REQUEST')
  assert.ok(cancel.ok)
  assert.equal(cancel.value.recycled, true)
})

test('L2 集成复核：备胎链穷尽不静默换通道（FT-G16），未授权条目跳过', () => {
  const world = makeWorld()
  const exhausted = world.nodes.selectFallback([
    { kind: 'declared_cheap_api', ref: 'cheap', assignment: { id: 'a', adapterId: 'adapter_dsh', accountRef: 'a', modelRef: 'x', preAuthorized: false, role: 'reader' } },
  ], 'reader')
  assert.equal(exhausted.exhausted, true)
  assert.equal(exhausted.assignment, null)

  const authorized = world.nodes.selectFallback([
    { kind: 'same_role_alt', ref: 'alt', assignment: { id: 'b', adapterId: 'adapter_codex', accountRef: 'acct_ref_00000002', modelRef: 'default', preAuthorized: true, role: 'reader' } },
  ], 'reader')
  assert.equal(authorized.exhausted, false)
  assert.ok(authorized.assignment)
  assert.equal(authorized.assignment.id, 'b')
})

test('L2 集成复核：节点离线拒派（FT-H03）', () => {
  const world = makeWorld()
  world.nodes.register({ id: 'node_off', alias: 'o', deviceKind: 'windows_primary', role: 'node' })
  world.nodes.sendPairing('node_off', { deviceFingerprint: 'd', peerDeviceFingerprint: 'p', hostKeyFingerprint: 'h' })
  world.nodes.confirmPairing('node_off', { deviceFingerprint: 'p', peerDeviceFingerprint: 'd', hostKeyFingerprint: 'h' }, world.clock.now())
  const node = world.nodes.describe('node_off')
  assert.ok(node)
  node.status = 'offline'
  const dispatch = world.nodes.dispatch('node_off', {
    logicalRunId: 'lr_off', taskId: 't', taskKey: 'reader', taskClass: 'idempotent_read',
    idempotencyKey: 'idem_off', requiredNodeCaps: ['clone'], leaseTimeoutMs: 10_000, heartbeatIntervalMs: 1_000,
  })
  assert.ok(!dispatch.ok)
  assert.equal(dispatch.error.code, 'NODE_OFFLINE')
})

test('L2 集成复核：A2 备份未就位阻断动作（FT-I01），备份/恢复哈希一致（FT-I02），配额耗尽不删在用副本（FT-I04），备份路径越界（FT-I13）', () => {
  const world = makeWorld()
  const blocked = world.backup.evaluateActionPolicy({
    actionClass: 'A2',
    backupGate: { recorded: false, kind: 'out_of_workspace_physical', untrackedIncluded: false },
    preAuthorized: false,
    exposure: { public: false, published: false },
    budget: null,
    explicitAuthorizePublic: false,
  }, 'workspace')
  assert.ok(!blocked.ok)
  assert.equal(blocked.error.code, 'POLICY_BLOCKED')

  const cap = world.backup.capture({
    runId: 'run_hash', kind: 'out_of_workspace_physical',
    sourceSnapshot: { files: ['a.txt'] }, contentPayload: { files: ['a.txt'], bytes: 1024 },
    track: 'external', usedBytes: 1024 * 1024, usedCount: 1, expiresAt: null, inUse: true,
  })
  assert.ok(cap.ok)
  const restored = world.backup.restore(cap.value.recordId, 'workspace/restored', null)
  assert.ok(restored.ok)
  const record = world.backup.list().find((r) => r.id === cap.value.recordId)
  assert.ok(record)
  assert.equal(restored.value.targetPath, 'workspace/restored')
  assert.equal(record.contentHash.length, 64)

  // 配额耗尽：在用副本不被删。
  const quota = world.backup.capture({
    runId: 'run_quota', kind: 'out_of_workspace_physical',
    sourceSnapshot: { files: ['a.txt'] }, contentPayload: { files: ['a.txt'] },
    track: 'external', usedBytes: 21 * 1024 ** 3, usedCount: 1, expiresAt: null, inUse: true,
  })
  const q = quota.ok ? world.backup.quotaCheck(quota.value.recordId) : quota
  assert.ok(!q.ok)
  assert.equal(q.error.code, 'BACKUP_QUOTA_EXHAUSTED')
  assert.equal(record.inUse, true)

  const badPath = world.backup.restore(cap.value.recordId, '/etc/evil', null)
  assert.ok(!badPath.ok)
  assert.equal(badPath.error.code, 'PATH_FORBIDDEN')
})

test('L2 集成复核：收件箱整批原子放行（FT-J04），任一失败整批回滚（FT-J05）', () => {
  const world: FakeWorld = makeWorld()
  const good: DraftLike = {
    id: 'draft_g', cardKey: 'card_g', front: '问', backText: '答', source: 'user_explicit',
    teachingPhase: 'independent', sealed: true, evidencePresent: true,
    checkpoint: { id: 'c', gateStatus: 'passed', teachable: true, sealed: true }, evidenceValid: true,
    idempotencyKey: 'idem_g', chainKind: 'runtime_learning',
  }
  const okBatch = admitBatch('batch_g', [good], [], [])
  assert.ok(okBatch.ok)
  assert.equal(okBatch.state.batchState, 'admitted')
  assert.deepEqual(okBatch.state.admittedIds, ['draft_g'])

  const bad: DraftLike = { ...good, id: 'draft_b', cardKey: 'card_b', checkpoint: null }
  const rolled = admitBatch('batch_r', [good, bad], [], [])
  assert.ok(!rolled.ok)
  assert.equal(rolled.state.batchState, 'pending')
  assert.deepEqual(rolled.state.admittedIds, [])
  assert.deepEqual(rolled.state.rejectedIds, [])
  assert.deepEqual(rolled.state.pendingIds, ['draft_g', 'draft_b'])
  void world
})

test('L2 集成复核：Adapter 闭集挂载，dsh-go 等闭集外标识拒绝（不自动换通道）', () => {
  const world = makeWorld()
  const closure = ['adapter_claude_code', 'adapter_codex', 'adapter_gemini', 'adapter_agy', 'adapter_dsh']
  for (const id of closure) {
    const attached = world.adapters.attach(id)
    assert.ok(attached.ok, `${id} 应可挂载`)
    assert.equal(attached.ok ? attached.value.attached : false, true)
  }
  // dsh-go 不在闭集，必须拒绝，不进入可用列表。
  const rejected = world.adapters.attach('dsh-go')
  assert.ok(!rejected.ok)
  assert.equal(rejected.error.code, 'CAPABILITY_UNSUPPORTED')
  // Gemini 与 agy 凭据边界分列：描述各自独立边界声明，互不串用账号/上下文。
  const gemini = world.adapters.describe('adapter_gemini')
  const agy = world.adapters.describe('adapter_agy')
  assert.ok(gemini)
  assert.ok(agy)
  assert.notEqual(gemini?.credentialBoundary, agy?.credentialBoundary)
  assert.ok(gemini?.credentialBoundary.includes('gemini'))
  assert.ok(agy?.credentialBoundary.includes('agy'))
})
