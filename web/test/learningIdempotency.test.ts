import test from 'node:test'
import assert from 'node:assert/strict'
import {
  buildIdempotencyKey,
  checkSourceConsistency,
  fnv1a32,
  hashContent,
} from '../src/learning/services/cardIdempotency.js'
import type { CardSourceRef } from '../src/learning/ports/cardPort.js'

test('fnv1a32：确定性、8 位十六进制、不同内容不同摘要', () => {
  assert.equal(fnv1a32('闭包'), fnv1a32('闭包'))
  assert.match(fnv1a32('闭包'), /^[0-9a-f]{8}$/)
  assert.notEqual(fnv1a32('闭包'), fnv1a32('作用域'))
})

test('hashContent：空白归一化，相同片段摘要稳定', () => {
  assert.equal(hashContent(['  问题  ', '回答']), hashContent(['问题', '回答']))
  assert.notEqual(hashContent(['a']), hashContent(['b']))
})

const chatSource: CardSourceRef = {
  kind: 'chat',
  sessionId: 's1',
  questionMessageId: 'q1',
  replyMessageId: 'r1',
  sourceHash: 'abc12345',
  sourceRefs: [],
  capturedAt: 1,
}

const learningSource: CardSourceRef = {
  kind: 'learning',
  workspaceId: 'ws1',
  qaRecordId: 'qa1',
  replyMessageId: 'lr1',
  sourceHash: 'def67890',
  sourceRefs: [],
  capturedAt: 1,
}

test('幂等键：chat / learning 前缀隔离，字段顺序固定', () => {
  assert.equal(buildIdempotencyKey(chatSource), 'chat:s1:q1:r1:abc12345')
  assert.equal(buildIdempotencyKey(learningSource), 'learning:ws1:qa1:lr1:def67890')
})

test('来源一致性：chat 锚点真实会话 / 消息 ID', () => {
  assert.equal(checkSourceConsistency(chatSource).ok, true)
  assert.equal(checkSourceConsistency({ ...chatSource, sessionId: '' }).ok, false)
  assert.equal(checkSourceConsistency({ ...chatSource, questionMessageId: '' }).ok, false)
  assert.equal(checkSourceConsistency({ ...chatSource, replyMessageId: '' }).ok, false)
  assert.equal(checkSourceConsistency({ ...chatSource, qaRecordId: 'x' }).ok, false)
})

test('来源一致性：learning 锚点自持 QA 记录，不引用聊天标识', () => {
  assert.equal(checkSourceConsistency(learningSource).ok, true)
  assert.equal(checkSourceConsistency({ ...learningSource, workspaceId: '' }).ok, false)
  assert.equal(checkSourceConsistency({ ...learningSource, qaRecordId: '' }).ok, false)
  assert.equal(checkSourceConsistency({ ...learningSource, sessionId: 's1' }).ok, false)
  assert.equal(checkSourceConsistency({ ...learningSource, questionMessageId: 'q1' }).ok, false)
})
