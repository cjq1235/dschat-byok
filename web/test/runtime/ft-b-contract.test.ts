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
  const evidenceHash = computeProfileHash(evidenceBase)
  const result = validateEntity('evidence', { ...evidenceBase, evidenceHash })
  assert.ok(result.ok)
  // 复算一致性：去掉哈希/修订字段后归一化结果与存储哈希一致
  assert.equal(computeProfileHash({ ...evidenceBase, evidenceHash }), evidenceHash)
})

test('FT-B06 草稿 sealed/confirmed 缺 sealedAt；draft 带 sealedAt：拒绝', () => {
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

  const sealedNoAt = validateEntity('card-draft', { ...draftBase, status: 'sealed' })
  assert.equal(sealedNoAt.ok, false)
  assert.equal(sealedNoAt.ok ? '' : sealedNoAt.code, 'CONTRACT_FIELD_MISSING')

  const confirmedNoAt = validateEntity('card-draft', { ...draftBase, status: 'confirmed' })
  assert.equal(confirmedNoAt.ok, false)

  const draftWithAt = validateEntity('card-draft', { ...draftBase, status: 'draft', sealedAt: 1767100800000 })
  assert.equal(draftWithAt.ok, false)
  assert.equal(draftWithAt.ok ? '' : draftWithAt.code, 'CONTRACT_MALFORMED_JSON')

  const sealedWithAt = validateEntity('card-draft', { ...draftBase, status: 'sealed', sealedAt: 1767100800000 })
  assert.ok(sealedWithAt.ok)
})
