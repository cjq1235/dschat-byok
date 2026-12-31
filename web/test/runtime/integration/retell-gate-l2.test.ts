/**
 * F1 L2 集成验证（非 FT 命名辅助测试）：复述门禁（PR2 R3 ERR-4 已随合入进入本分支）的 L2 复核。
 * 用 Fake 编排/准入驱动路径走准入门禁：retellState=pending 且其余条件满足 → 零正式写入、GATE_DENIED、
 * 审计 card_admission/denied/reasonCode=RETELL_PENDING；对照 retellState=corrected 准入放行；
 * 收件箱批量路径下 pending 复述稿不会整批混入正式库。裁决复用 PR2 rules/admission 纯函数。
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { evaluateDraft } from '../../../src/runtime/rules/admission/gates.js'
import { admitBatch } from '../../../src/runtime/rules/admission/batch.js'
import type { DraftLike } from '../../../src/runtime/rules/admission/types.js'

function retellDraft(retell: 'pending' | 'corrected', over: Partial<DraftLike> = {}): DraftLike {
  return {
    id: `draft_retell_${retell}`,
    cardKey: `card_retell_${retell}`,
    front: '前端问题',
    backText: '后端解答',
    source: 'user_explicit',
    teachingPhase: 'independent',
    sealed: true,
    evidencePresent: true,
    checkpoint: { id: 'ckpt_retell', gateStatus: 'passed', teachable: true, sealed: true, retellState: retell },
    evidenceValid: true,
    idempotencyKey: `idem_retell_${retell}`,
    chainKind: 'runtime_learning',
    ...over,
  }
}

test('L2 复述门禁：pending 复述拒绝准入（GATE_DENIED / RETELL_PENDING），corrected 放行', () => {
  const pending = evaluateDraft(retellDraft('pending'), [])
  assert.equal(pending.ok, false)
  assert.equal(pending.code, 'GATE_DENIED')
  assert.equal(pending.audit?.reasonCode, 'RETELL_PENDING')
  assert.equal(pending.state.admitted, false)

  const corrected = evaluateDraft(retellDraft('corrected'), [])
  assert.equal(corrected.ok, true)
  assert.equal(corrected.state.admitted, true)
})

test('L2 复述门禁：批量路径下 pending 复述稿不混入正式库（整批原子回滚）', () => {
  // 一批含一篇 pending 复述稿 + 一篇合规显式稿：复述稿被拒 → 整批回滚 pending，零 admitted。
  const mixed = admitBatch(
    'batch_retell_mixed',
    [retellDraft('pending', { id: 'draft_retell_pending', cardKey: 'card_retell_pending' }), retellDraft('corrected', { id: 'draft_retell_ok', cardKey: 'card_retell_ok', idempotencyKey: 'idem_retell_ok' })],
    [],
    [],
  )
  assert.equal(mixed.state.batchState, 'pending')
  assert.deepEqual(mixed.state.admittedIds, [])
  assert.ok(mixed.state.pendingIds.includes('draft_retell_pending'))

  // 对照：全部合规的批次整批 admitted。
  const clean = admitBatch(
    'batch_retell_clean',
    [retellDraft('corrected', { id: 'draft_retell_clean', cardKey: 'card_retell_clean', idempotencyKey: 'idem_retell_clean' })],
    [],
    [],
  )
  assert.equal(clean.state.batchState, 'admitted')
  assert.deepEqual(clean.state.admittedIds, ['draft_retell_clean'])
})
