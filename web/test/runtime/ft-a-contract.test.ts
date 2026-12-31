import test from 'node:test'
import assert from 'node:assert/strict'
import { validateEntity, validateRaw } from '../../src/runtime/contracts/schemaRegistry.js'

const validEvent = {
  schemaVersion: 'runtime/v1',
  id: 'runevt_ee55ff66',
  runId: 'run_a1b2c3d4',
  seq: 1,
  profileHash: 'sha256:' + 'a'.repeat(64),
  chainKind: 'runtime_learning',
  kind: 'review',
  anchor: { kind: 'learning', workspaceId: 'ws_001', qaRecordId: 'qa_001' },
  occurredAt: 1767100800000,
  ownerMode: 'runtime_native',
  sourceHash: 'sha256:' + 'b'.repeat(64),
  revision: 1,
}

test('FT-A01 必填字段缺失：CONTRACT_FIELD_MISSING', () => {
  const result = validateEntity('error', { code: 'EVIDENCE_BROKEN', errId: 'err_x1', retriable: false })
  assert.equal(result.ok, false)
  assert.equal(result.ok ? '' : result.code, 'CONTRACT_FIELD_MISSING')
})

test('FT-A02 major 版本不兼容：CONTRACT_VERSION_UNSUPPORTED', () => {
  const result = validateEntity('run-event', { ...validEvent, schemaVersion: 'runtime/v2' })
  assert.equal(result.ok, false)
  assert.equal(result.ok ? '' : result.code, 'CONTRACT_VERSION_UNSUPPORTED')
})

test('FT-A03 顶层未知字段 / 跨域禁配：CONTRACT_FIELD_UNKNOWN', () => {
  const top = validateEntity('run-handle', { schemaVersion: 'runtime/v1', runId: 'run_a1b2c3d4', unexpected: 'x' })
  assert.equal(top.ok, false)
  assert.equal(top.ok ? '' : top.code, 'CONTRACT_FIELD_UNKNOWN')

  const anchor = validateEntity('run-event', {
    ...validEvent,
    anchor: { kind: 'chat', sessionId: 's1', questionMessageId: 'q1', replyMessageId: 'r1', workspaceId: 'ws_001' },
  })
  assert.equal(anchor.ok, false)
  assert.equal(anchor.ok ? '' : anchor.code, 'CONTRACT_FIELD_UNKNOWN')
})

test('FT-A04 枚举闭集外取值：CONTRACT_ENUM_UNKNOWN', () => {
  const result = validateEntity('account-ref-metadata', {
    accountRef: 'acct_ref_aa11bb22',
    alias: 'x',
    kind: 'ghost',
    authMethod: 'byok',
    capabilities: { tools: false, files: false, speech: false, headless: false, streaming: false, structuredOutput: false, mcp: false, hooks: false, sessionResume: false },
    linkedAt: 1767100800000,
  })
  assert.equal(result.ok, false)
  assert.equal(result.ok ? '' : result.code, 'CONTRACT_ENUM_UNKNOWN')
})

test('FT-A05 malformed JSON / 超深度：CONTRACT_MALFORMED_JSON', () => {
  const raw = validateRaw('run-handle', '{ broken not json')
  assert.equal(raw.ok, false)
  assert.equal(raw.ok ? '' : raw.code, 'CONTRACT_MALFORMED_JSON')

  let deep: unknown = { v: 1 }
  for (let i = 0; i < 33; i += 1) {
    deep = { v: deep }
  }
  const deepResult = validateEntity('run-event', { ...validEvent, anchor: deep as never })
  assert.equal(deepResult.ok, false)
  assert.equal(deepResult.ok ? '' : deepResult.code, 'CONTRACT_MALFORMED_JSON')
})

test('FT-A06 extensions 命名空间透传且领域层忽略：契约通过', () => {
  const withExt = validateEntity('run-event', { ...validEvent, extensions: { minorKey: 'minor-value' } })
  assert.ok(withExt.ok)
  const withoutExt = validateEntity('run-event', validEvent)
  assert.ok(withoutExt.ok)
})

test('FT-A16 Anchor 条件必填缺失 / 跨域禁配：CONTRACT_FIELD_MISSING / CONTRACT_FIELD_UNKNOWN', () => {
  const missing = validateEntity('run-event', {
    ...validEvent,
    anchor: { kind: 'chat', sessionId: 's1' },
  })
  assert.equal(missing.ok, false)
  assert.equal(missing.ok ? '' : missing.code, 'CONTRACT_FIELD_MISSING')

  const forbidden = validateEntity('run-event', {
    ...validEvent,
    anchor: { kind: 'learning', qaRecordId: 'qa_001', workspaceId: 'ws_001', sessionId: 's1' },
  })
  assert.equal(forbidden.ok, false)
  assert.equal(forbidden.ok ? '' : forbidden.code, 'CONTRACT_FIELD_UNKNOWN')
})

test('FT-A17 chainKind 纪律：闭集内 runtime_learning 通过；链路标记不携带跨域字段', () => {
  for (const chainKind of ['legacy_chat', 'legacy_learning', 'runtime_learning']) {
    const result = validateEntity('run-event', { ...validEvent, chainKind })
    assert.ok(result.ok, `${chainKind} 闭集内应通过`)
  }
  const bad = validateEntity('run-event', { ...validEvent, chainKind: 'mixed_chain' })
  assert.equal(bad.ok, false)
  assert.equal(bad.ok ? '' : bad.code, 'CONTRACT_ENUM_UNKNOWN')
})
