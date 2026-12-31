import test from 'node:test'
import assert from 'node:assert/strict'
import { validateEntity } from '../../src/runtime/contracts/schemaRegistry.js'

const envelopeBase = {
  schemaVersion: 'runtime/v1',
  entityKind: 'CardDraft',
  entityId: 'draft_ii99jj00',
  revision: 1,
  versionVector: { dev01: 1 },
  opType: 'upsert',
  restoreOf: null,
  idempotencyKey: 'idem-env-001',
  payload: { front: '题干是什么？' },
}

test('FT-F06 账号元数据打包前剥离；信封夹带 CONTRACT_FIELD_UNKNOWN', () => {
  const withAccountRef = validateEntity('sync-envelope', { ...envelopeBase, accountRef: 'acct_ref_aa11bb22' })
  assert.equal(withAccountRef.ok, false)
  assert.equal(withAccountRef.ok ? '' : withAccountRef.code, 'CONTRACT_FIELD_UNKNOWN')

  const withAlias = validateEntity('sync-envelope', { ...envelopeBase, alias: 'byok-local' })
  assert.equal(withAlias.ok, false)

  const withCapabilities = validateEntity('sync-envelope', {
    ...envelopeBase,
    capabilities: { tools: true },
  })
  assert.equal(withCapabilities.ok, false)
})

test('FT-F08 活动墓碑六成员合法样本；闭集外非法样本 CONTRACT_ENUM_UNKNOWN', () => {
  const tombstoneBase = {
    schemaVersion: 'runtime/v1',
    tombstoneId: 'tomb_uu77vv88',
    entityId: 'draft_old0001',
    versionVector: { dev01: 3 },
    generation: 1,
    active: true,
    supersededBy: null,
    revision: 1,
    createdAt: 1767100800000,
    ttlMs: 2592000000,
    acknowledgedDeviceIds: ['dev01'],
  }
  for (const kind of ['LearningWorkspace', 'LearningQa', 'LearningCheckpoint', 'CardDraft', 'FlashCard', 'CardGroup']) {
    const ok = validateEntity('tombstone', { ...tombstoneBase, entityKind: kind })
    assert.ok(ok.ok, `${kind} 应为合法成员`)
  }
  const bad = validateEntity('tombstone', { ...tombstoneBase, entityKind: 'ReviewHistory' })
  assert.equal(bad.ok, false)
  assert.equal(bad.ok ? '' : bad.code, 'CONTRACT_ENUM_UNKNOWN')
})

test('FT-F11 本地实体打包后无账号引用；夹带字段拒绝', () => {
  const clean = validateEntity('sync-envelope', envelopeBase)
  assert.ok(clean.ok)
  const leak = validateEntity('offline-queue-item', {
    schemaVersion: 'runtime/v1',
    id: 'queue_ww99xx00',
    opType: 'upsert',
    entityKind: 'CardDraft',
    entityId: 'draft_ii99jj00',
    payloadRef: 'payload_001',
    restoreOf: null,
    seq: 1,
    idempotencyKey: 'idem-queue-001',
    status: 'pending',
    accountAlias: 'byok-local',
    revision: 1,
  })
  assert.equal(leak.ok, false)
  assert.equal(leak.ok ? '' : leak.code, 'CONTRACT_FIELD_UNKNOWN')
})

test('FT-F13 队列/信封 entityKind 六成员闭集拒绝；缺设备分量契约结构通过', () => {
  const bad = validateEntity('offline-queue-item', {
    schemaVersion: 'runtime/v1',
    id: 'queue_ww99xx00',
    opType: 'upsert',
    entityKind: 'LearningProfile',
    entityId: 'x',
    payloadRef: 'payload_001',
    restoreOf: null,
    seq: 1,
    idempotencyKey: 'idem-queue-001',
    status: 'pending',
    revision: 1,
  })
  assert.equal(bad.ok, false)
  assert.equal(bad.ok ? '' : bad.code, 'CONTRACT_ENUM_UNKNOWN')

  const emptyVector = validateEntity('tombstone', {
    schemaVersion: 'runtime/v1',
    tombstoneId: 'tomb_uu77vv88',
    entityKind: 'CardDraft',
    entityId: 'draft_new0001',
    versionVector: {},
    generation: 1,
    active: true,
    supersededBy: null,
    revision: 1,
    createdAt: 1767100800000,
    ttlMs: 2592000000,
    acknowledgedDeviceIds: [],
  })
  assert.ok(emptyVector.ok)
})
