import test from 'node:test'
import assert from 'node:assert/strict'
import { validateEntity } from '../../src/runtime/contracts/schemaRegistry.js'
import { blankTextField } from '../../src/runtime/contracts/textGuard.js'
import { scanSecrets } from '../../src/runtime/contracts/secretScan.js'
import { ERROR_CODES, ERROR_CODE_SET } from '../../src/runtime/contracts/codes.js'

const evidenceBase = {
  schemaVersion: 'runtime/v1',
  id: 'evid_cc33dd44',
  workspaceId: 'ws_001',
  eventIds: ['runevt_ee55ff66'],
  content: [],
  webSources: [],
  sourceRefs: [],
  provenance: 'model_qa',
  extractedAt: 1767100800000,
  evidenceHash: 'sha256:' + 'd'.repeat(64),
  revision: 1,
}

test('FT-E02 证据内容变体非法（非 text/view）：契约闭集拒绝', () => {
  const result = validateEntity('evidence', { ...evidenceBase, content: [{ type: 'thinking', text: '内部推理' }] })
  assert.equal(result.ok, false)
  assert.equal(result.ok ? '' : result.code, 'CONTRACT_ENUM_UNKNOWN')
  const valid = validateEntity('evidence', { ...evidenceBase, content: [{ type: 'view', kind: 'svg', svg: '<svg/>' }] })
  assert.ok(valid.ok)
})

test('FT-E09 空文本草稿：EMPTY_TEXT 口径契约判定', () => {
  assert.equal(blankTextField({ front: '', backText: '答案' }), 'front')
  assert.equal(blankTextField({ front: '题干', backText: '   ' }), 'backText')
})

test('FT-E12 审计事件不含正文 / 秘密 / 原始回显：结构与秘密扫描断言', () => {
  const audit = {
    schemaVersion: 'runtime/v1',
    id: 'audit_qq77rr88',
    at: 1767100800000,
    deviceId: 'node_dev01',
    eventType: 'gate_decision',
    subjectRef: { kind: 'draft', id: 'draft_ii99jj00' },
    outcome: 'success',
    reasonCode: null,
    ownerMode: 'runtime_native',
    accountAlias: null,
    detail: null,
    revision: 1,
  }
  const ok = validateEntity('audit-event', audit)
  assert.ok(ok.ok)
  assert.equal(scanSecrets(audit).length, 0)

  const bodyLeak = validateEntity('audit-event', { ...audit, body: '原始正文回显' })
  assert.equal(bodyLeak.ok, false)
  assert.equal(bodyLeak.ok ? '' : bodyLeak.code, 'CONTRACT_FIELD_UNKNOWN')
})

test('FT-E13 业务码 + 门禁码两层 Error.code 结构断言', () => {
  for (const codeEntry of ERROR_CODES) {
    const envelope = { code: codeEntry.code, errId: 'err_e1300001', retriable: codeEntry.retriable, message: 'fixture' }
    const result = validateEntity('error', envelope)
    assert.ok(result.ok, `${codeEntry.code} 应通过 Error 信封校验`)
  }
  const unknown = validateEntity('error', { code: 'NOT_A_CODE', errId: 'err_e1300002', retriable: false, message: 'x' })
  assert.equal(unknown.ok, false)
  assert.equal(unknown.ok ? '' : unknown.code, 'CONTRACT_ENUM_UNKNOWN')
  // 47 码全部 retriable=false（规格 §5.9.3）
  for (const codeEntry of ERROR_CODES) {
    assert.equal(codeEntry.retriable, false)
  }
  assert.equal(ERROR_CODES.length, 47)
  assert.equal(ERROR_CODE_SET.size, 47)
})
