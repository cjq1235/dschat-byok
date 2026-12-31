import test from 'node:test'
import assert from 'node:assert/strict'
import { validateEntity } from '../../src/runtime/contracts/schemaRegistry.js'
import { computeProfileHash } from '../../src/runtime/contracts/profileHash.js'

const evidenceBase = {
  schemaVersion: 'runtime/v1',
  id: 'evid_cc33dd44',
  workspaceId: 'ws_001',
  eventIds: ['runevt_ee55ff66'],
  content: [{ type: 'text', text: '模型讲解了题干要点' }],
  webSources: [],
  sourceRefs: [{ messageId: 'msg_001', role: 'assistant', excerpt: '回答摘录' }],
  provenance: 'model_qa',
  extractedAt: 1767100800000,
  revision: 1,
}

test('FT-B01 合法 Evidence 归集，evidenceHash 可复算', () => {
  // 自描述哈希字段 evidenceHash 由调用方经 extraExcluded 排除；默认归一化严格只排 §5.1.5 四键
  const evidenceHash = computeProfileHash(evidenceBase, ['evidenceHash'])
  const result = validateEntity('evidence', { ...evidenceBase, evidenceHash })
  assert.ok(result.ok)
  // 复算一致性：去掉哈希/修订字段后归一化结果与存储哈希一致
  assert.equal(computeProfileHash({ ...evidenceBase, evidenceHash }, ['evidenceHash']), evidenceHash)
})

const draftBase = {
  schemaVersion: 'runtime/v1',
  id: 'draft_ii99jj00',
  cardType: 'qa',
  front: '题干是什么？',
  backText: '答案要点',
  backBlocks: [],
  images: [],
  tags: ['math'],
  source: {
    kind: 'learning',
    workspaceId: 'ws_001',
    qaRecordId: 'qa_001',
    sourceHash: 'sha256:' + 'c'.repeat(64),
    sourceRefs: [{ messageId: 'msg_001', role: 'assistant', excerpt: '摘录' }],
    capturedAt: 1767100800000,
  },
  lineage: [],
  inboxState: 'pending',
  admissionTrack: 'ai_discovered',
  revision: 1,
}

test('FT-B06 草稿 sealed/confirmed 缺 sealedAt；draft 带 sealedAt：拒绝', () => {
  const sealedNoAt = validateEntity('card-draft', { ...draftBase, status: 'sealed' })
  assert.equal(sealedNoAt.ok, false)
  assert.equal(sealedNoAt.ok ? '' : sealedNoAt.code, 'CONTRACT_FIELD_MISSING')

  const confirmedNoAt = validateEntity('card-draft', { ...draftBase, status: 'confirmed' })
  assert.equal(confirmedNoAt.ok, false)
  assert.equal(confirmedNoAt.ok ? '' : confirmedNoAt.code, 'CONTRACT_FIELD_MISSING')

  // draft 态携带非 null sealedAt：该上下文未知字段 → CONTRACT_FIELD_UNKNOWN（§9.3 FT-B06）
  const draftWithAt = validateEntity('card-draft', { ...draftBase, status: 'draft', sealedAt: 1767100800000 })
  assert.equal(draftWithAt.ok, false)
  assert.equal(draftWithAt.ok ? '' : draftWithAt.code, 'CONTRACT_FIELD_UNKNOWN')

  const sealedWithAt = validateEntity('card-draft', { ...draftBase, status: 'sealed', sealedAt: 1767100800000 })
  assert.ok(sealedWithAt.ok)
})

test('空向量非法：Evidence.eventIds / rejected.reasonCodes / ClozeState.slots 空数组拒绝', () => {
  const emptyEventIds = validateEntity('evidence', { ...evidenceBase, eventIds: [] })
  assert.equal(emptyEventIds.ok, false)
  assert.equal(emptyEventIds.ok ? '' : emptyEventIds.code, 'CONTRACT_FIELD_MISSING')

  const admissionBase = {
    schemaVersion: 'runtime/v1',
    id: 'admit_mm33nn44',
    draftId: 'draft_ii99jj00',
    track: 'ai_discovered',
    gateResults: { sealed: true, evidencePresent: true, noDuplicate: true, nonEmpty: true },
    decidedAt: 1767100800000,
    batchId: null,
    idempotencyKey: 'idem_001',
    revision: 1,
  }
  const rejectedEmpty = validateEntity('card-admission', { ...admissionBase, decision: 'rejected', reasonCodes: [] })
  assert.equal(rejectedEmpty.ok, false)
  assert.equal(rejectedEmpty.ok ? '' : rejectedEmpty.code, 'CONTRACT_FIELD_MISSING')

  const admittedEmpty = validateEntity('card-admission', { ...admissionBase, decision: 'admitted', reasonCodes: [] })
  assert.ok(admittedEmpty.ok)

  const clozeDraft = {
    ...draftBase,
    cardType: 'cloze',
    cloze: { slots: [] },
  }
  const emptySlots = validateEntity('card-draft', clozeDraft)
  assert.equal(emptySlots.ok, false)
  assert.equal(emptySlots.ok ? '' : emptySlots.code, 'CONTRACT_FIELD_MISSING')
})
