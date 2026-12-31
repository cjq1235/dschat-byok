import test from 'node:test'
import assert from 'node:assert/strict'
import { validateEvidenceChain, stripEvidenceVariants, appendEvidenceAllowed, lineageValid } from '../../../src/runtime/rules/admission/evidence.js'
import { evaluateDraft, reuseIdempotencyKey } from '../../../src/runtime/rules/admission/gates.js'
import { chainKindIsolation } from '../../../src/runtime/rules/admission/track.js'
import type { DraftLike, PriorDecision } from '../../../src/runtime/rules/admission/types.js'

const mkDraft = (over: Partial<DraftLike> = {}): DraftLike => ({
  id: 'd1', cardKey: 'c1', front: 'front', backText: 'back', source: 'user_explicit',
  teachingPhase: 'independent', sealed: true, evidencePresent: true,
  checkpoint: { id: 'wchk_1', gateStatus: 'passed', teachable: true, sealed: true },
  evidenceValid: true, idempotencyKey: 'k1', chainKind: 'runtime_learning', ...over,
})

test('FT-B02 孤儿证据：无合法事件链 → EVIDENCE_BROKEN + GATE_DENIED', () => {
  const r = validateEvidenceChain([], false)
  assert.equal(r.code, 'EVIDENCE_BROKEN')
  assert.deepEqual(r.state.rejectCodes, ['EVIDENCE_BROKEN', 'GATE_DENIED'])
  assert.equal(r.state.orphan, true)
})

test('FT-B03 证据含 thinking 变体 / 密文 / 工具错误载荷：剥离；剥离失败 EVIDENCE_BROKEN', () => {
  const ok = stripEvidenceVariants('normal text <thought>hidden</thought>')
  assert.equal(ok.stripped, true)
  assert.equal(ok.cleaned, 'normal text')
  const strippedOut = stripEvidenceVariants('[tool_error] boom\n<thought>x</thought>')
  assert.equal(strippedOut.cleaned, null)
  const ev = evaluateDraft(mkDraft({ evidenceValid: false }), [])
  assert.equal(ev.code, 'EVIDENCE_BROKEN')
})

test('FT-B04 检查点未封口即追加 Evidence：拒绝', () => {
  const sealed = appendEvidenceAllowed(true)
  assert.equal(sealed.code, 'EVIDENCE_BROKEN')
  const open = appendEvidenceAllowed(false)
  assert.equal(open.ok, true)
})

test('FT-B05 modeled/guided 阶段生成草稿：GATE_DENIED', () => {
  const modeled = evaluateDraft(mkDraft({ teachingPhase: 'modeled' }), [])
  assert.equal(modeled.code, 'GATE_DENIED')
  const guided = evaluateDraft(mkDraft({ teachingPhase: 'guided' }), [])
  assert.equal(guided.code, 'GATE_DENIED')
})

test('FT-B07 草稿 lineage 链 / 幂等键不复用', () => {
  assert.equal(lineageValid(['p1'], ['p1', 'p2']), true)
  assert.equal(lineageValid(['p9'], ['p1']), false)

  const prior: PriorDecision[] = [{ id: 'ad_1', draftId: 'd1', decision: 'rejected', idempotencyKey: 'k1' }]
  const reuse = reuseIdempotencyKey(mkDraft({ idempotencyKey: 'k1' }), prior)
  assert.equal(reuse.ok, false)
  assert.equal(reuse.state.reuse, false)
})

test('FT-B05 补充：非法教学阶段（旧本地 resolved）拒绝，CONTRACT_ENUM_UNKNOWN', () => {
  const illegal = evaluateDraft(mkDraft({ teachingPhase: 'resolved' as never }), [])
  assert.equal(illegal.code, 'CONTRACT_ENUM_UNKNOWN')
  assert.equal(illegal.reasonCode, 'ILLEGAL_TEACHING_PHASE')
})

test('链路隔离：runtime_learning 可评估；legacy_chat / legacy_learning 不外推', () => {
  assert.equal(chainKindIsolation('runtime_learning'), true)
  assert.equal(chainKindIsolation('legacy_chat'), false)
  assert.equal(chainKindIsolation('legacy_learning'), false)
})
