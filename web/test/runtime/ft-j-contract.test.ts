import test from 'node:test'
import assert from 'node:assert/strict'
import { validateEntity } from '../../src/runtime/contracts/schemaRegistry.js'

const eventBase = {
  schemaVersion: 'runtime/v1',
  id: 'runevt_ee55ff66',
  runId: 'run_a1b2c3d4',
  seq: 1,
  profileHash: 'sha256:' + 'e'.repeat(64),
  chainKind: 'runtime_learning',
  kind: 'review',
  anchor: { kind: 'learning', workspaceId: 'ws_001', qaRecordId: 'qa_001' },
  occurredAt: 1767100800000,
  ownerMode: 'runtime_native',
  sourceHash: 'sha256:' + 'f'.repeat(64),
  revision: 1,
}

test('FT-J09 旧链路不外推：新 Runtime 事件只承载本链路 Anchor；跨域字段拒绝', () => {
  const legacyChat = validateEntity('run-event', {
    ...eventBase,
    chainKind: 'legacy_chat',
    anchor: { kind: 'chat', sessionId: 's1', questionMessageId: 'q1', replyMessageId: 'r1' },
  })
  assert.ok(legacyChat.ok)

  const learningLeak = validateEntity('run-event', {
    ...eventBase,
    anchor: { kind: 'learning', workspaceId: 'ws_001', qaRecordId: 'qa_001', sessionId: 's1' },
  })
  assert.equal(learningLeak.ok, false)
  assert.equal(learningLeak.ok ? '' : learningLeak.code, 'CONTRACT_FIELD_UNKNOWN')
})
