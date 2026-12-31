/**
 * 非 FT 辅助复核（承接 PR2 R2-N1 / R2-N2）：实测 PR2 准入门禁纯函数在各子条件下的真实分码，
 * 与 p0-pr3-errata.json ERR-P3-1 分码表逐字对应。不占用其他 ownerPr 的 FT 命名。
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { evaluateDraft } from '../../../src/runtime/rules/admission/gates.js'
import type { DraftLike } from '../../../src/runtime/rules/admission/types.js'

const baseDraft = (over: Partial<DraftLike> = {}): DraftLike => ({
  id: 'd_aux_01',
  cardKey: 'card_aux_01',
  front: '前端问题',
  backText: '后端解答',
  source: 'user_explicit',
  teachingPhase: 'independent',
  sealed: true,
  evidencePresent: true,
  checkpoint: { id: 'wchk_aux_1', gateStatus: 'passed', teachable: true, sealed: true },
  evidenceValid: true,
  idempotencyKey: 'idem_aux_01',
  chainKind: 'runtime_learning',
  ...over,
})

test('L2 辅助复核：检查点/封口非法各子条件精确分码（ERR-P3-1）', () => {
  // 检查点对象缺失 / 无 id → CHECKPOINT_MISSING。
  assert.equal(evaluateDraft(baseDraft({ checkpoint: null }), []).code, 'CHECKPOINT_MISSING')
  assert.equal(evaluateDraft(baseDraft({ checkpoint: { id: '', gateStatus: 'passed', teachable: true, sealed: true } }), []).code, 'CHECKPOINT_MISSING')

  // gateStatus 非 passed（open / denied / blocked）→ GATE_DENIED。
  for (const gateStatus of ['open', 'denied', 'blocked'] as const) {
    assert.equal(evaluateDraft(baseDraft({ checkpoint: { id: 'wchk_aux_1', gateStatus, teachable: true, sealed: true } }), []).code, 'GATE_DENIED')
  }

  // passed 但 teachable=false → EVIDENCE_BROKEN。
  assert.equal(evaluateDraft(baseDraft({ checkpoint: { id: 'wchk_aux_1', gateStatus: 'passed', teachable: false, sealed: true } }), []).code, 'EVIDENCE_BROKEN')

  // 证据缺失 / 非法变体 → EVIDENCE_BROKEN。
  assert.equal(evaluateDraft(baseDraft({ evidencePresent: false }), []).code, 'EVIDENCE_BROKEN')
  assert.equal(evaluateDraft(baseDraft({ evidenceValid: false }), []).code, 'EVIDENCE_BROKEN')

  // 草稿未封口 → DRAFT_NOT_SEALED。
  assert.equal(evaluateDraft(baseDraft({ sealed: false }), []).code, 'DRAFT_NOT_SEALED')

  // 阶段 modeled / guided → GATE_DENIED。
  assert.equal(evaluateDraft(baseDraft({ teachingPhase: 'modeled' }), []).code, 'GATE_DENIED')
  assert.equal(evaluateDraft(baseDraft({ teachingPhase: 'guided' }), []).code, 'GATE_DENIED')

  // 重复卡 → GATE_DENIED，保留既有卡。
  const existing: DraftLike[] = [baseDraft()]
  assert.equal(evaluateDraft(baseDraft({ id: 'd_aux_02' }), existing).code, 'GATE_DENIED')
})

test('L2 辅助复核：被拒草稿零正式写入（承接 PR2 R2-N2）', () => {
  // 任一被拒分支都不产生 admitted 决策；既有卡不被新稿覆盖。
  const rejected = evaluateDraft(baseDraft({ checkpoint: null }), [])
  assert.equal(rejected.ok, false)
  assert.notEqual(rejected.state.admitted, true)
  const existing: DraftLike[] = [baseDraft()]
  const dup = evaluateDraft(baseDraft({ id: 'd_aux_03' }), existing)
  assert.equal(dup.state.admitted, false)
  assert.equal(existing[0].id, 'd_aux_01')
})
