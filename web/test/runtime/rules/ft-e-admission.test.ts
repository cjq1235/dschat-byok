import test from 'node:test'
import assert from 'node:assert/strict'
import { evaluateDraft, reuseIdempotencyKey } from '../../../src/runtime/rules/admission/gates.js'
import { appendEvidenceAllowed } from '../../../src/runtime/rules/admission/evidence.js'
import type { DraftLike, PriorDecision } from '../../../src/runtime/rules/admission/types.js'

const mkDraft = (over: Partial<DraftLike> = {}): DraftLike => ({
  id: 'd1', cardKey: 'c1', front: 'front', backText: 'back', source: 'user_explicit',
  teachingPhase: 'independent', sealed: true, evidencePresent: true,
  checkpoint: { id: 'wchk_1', gateStatus: 'passed', teachable: true, sealed: true },
  evidenceValid: true, idempotencyKey: 'k1', chainKind: 'runtime_learning', ...over,
})

test('FT-E01 证据断裂哈希不符：EVIDENCE_BROKEN', () => {
  const r = evaluateDraft(mkDraft({ evidenceValid: false }), [])
  assert.equal(r.code, 'EVIDENCE_BROKEN')
})

test('FT-E03 准入门禁未过：GATE_DENIED', () => {
  const r = evaluateDraft(mkDraft({ checkpoint: { id: 'wchk_1', gateStatus: 'denied', teachable: true, sealed: true } }), [])
  assert.equal(r.code, 'GATE_DENIED')
})

test('FT-E04 检查点 passed + teachable 才允许草稿生成', () => {
  const ok = evaluateDraft(mkDraft(), [])
  assert.equal(ok.ok, true)
  const weak = evaluateDraft(mkDraft({ checkpoint: { id: 'wchk_1', gateStatus: 'passed', teachable: false, sealed: true } }), [])
  assert.equal(weak.code, 'EVIDENCE_BROKEN')
})

test('FT-E05 封口检查点不追加 Evidence：拒绝', () => {
  const r = appendEvidenceAllowed(true)
  assert.equal(r.code, 'EVIDENCE_BROKEN')
})

test('FT-E06 续接检查点缺失 / 封口非法：CHECKPOINT_MISSING / EVIDENCE_BROKEN', () => {
  const missing = evaluateDraft(mkDraft({ checkpoint: null }), [])
  assert.equal(missing.code, 'CHECKPOINT_MISSING')
  const sealedIllegal = evaluateDraft(mkDraft({ checkpoint: { id: 'wchk_1', gateStatus: 'passed', teachable: false, sealed: true } }), [])
  assert.equal(sealedIllegal.code, 'EVIDENCE_BROKEN')
})

test('FT-E07 草稿未封口即准入：DRAFT_NOT_SEALED', () => {
  const r = evaluateDraft(mkDraft({ sealed: false }), [])
  assert.equal(r.code, 'DRAFT_NOT_SEALED')
})

test('FT-E08 证据缺失：EVIDENCE_BROKEN（证据完好而门禁未过才为 GATE_DENIED）', () => {
  const r = evaluateDraft(mkDraft({ evidencePresent: false }), [])
  assert.equal(r.code, 'EVIDENCE_BROKEN')
  assert.equal(r.audit?.eventType, 'card_admission')
})

test('FT-E10 重复卡查重命中：GATE_DENIED，保留既有卡', () => {
  const r = evaluateDraft(mkDraft(), [{ cardKey: 'c1' }])
  assert.equal(r.code, 'GATE_DENIED')
})

test('FT-E11 准入决策幂等键命中既有：复用不新建', () => {
  const prior: PriorDecision[] = [{ id: 'ad_1', draftId: 'd1', decision: 'admitted', idempotencyKey: 'k1' }]
  const r = reuseIdempotencyKey(mkDraft(), prior)
  assert.equal(r.state.reuse, true)
  assert.equal(r.state.prior?.id, 'ad_1')
})
