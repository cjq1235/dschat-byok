// 独立验收探针（非产品测试，不并入 web/test）：反例构造与规则核查。
// 运行：node --import <tsx-loader> work/reviews/increment1-probe.ts
import assert from 'node:assert/strict'
import {
  activeCards, applyRoundResult, evaluateRound, shouldSeal,
} from '../../web/src/learning/services/groupMachine.js'
import { shouldAppend, WINDOW_MS } from '../../web/src/learning/services/srs.js'
import { checkSourceConsistency, buildIdempotencyKey } from '../../web/src/learning/services/cardIdempotency.js'
import { createMemoryCardPort } from '../../web/src/learning/storage/memoryCards.js'
import { mergeImportedCard } from '../../web/src/learning/services/archiveMapping.js'
import { resolvePolicy } from '../../web/src/learning/services/cardPolicy.js'
import { eligibleForCard } from '../../web/src/learning/services/cardEligibility.js'
import { makeCard, makeGroup, NOW } from '../../web/test/learningFixtures.js'

let passed = 0
const check = (name: string, fn: () => void) => {
  fn(); passed++; console.log(`PASS ${name}`)
}

// 1. 模式 A：单卡悄悄推进反例 —— 整组失败时，good 评分卡也不得被留在 review 推进。
check('模式 A 整组失败：good 评分卡一并回 learning，不留在 review 推进', () => {
  const group = makeGroup({ cardIds: ['c1', 'c2', 'c3'], state: 'reviewing' })
  const cards = ['c1', 'c2', 'c3'].map((id) => makeCard({ id, groupId: 'g1', status: 'review', interval: 86400000 }))
  const verdict = evaluateRound(group, cards, { c1: 'good', c2: 'again', c3: 'good' })
  assert.equal(verdict.outcome, 'failed')
  const { group: next, updatedCards } = applyRoundResult(group, cards, verdict, { c1: 'good', c2: 'again', c3: 'good' }, NOW)
  assert.equal(next.failedRounds, 1)
  assert.equal(next.state, 'reviewing')
  for (const c of updatedCards) {
    assert.equal(c.status, 'learning', `${c.id} 失败组应回 learning，不得保留 review`)
    assert.ok(c.interval <= 86400000, `${c.id} 间隔应被失败档收敛`)
  }
  const c1 = updatedCards.find((c) => c.id === 'c1')!
  assert.equal(c1.interval, 10 * 60 * 1000) // again 档 10min
})

// 2. 96h 封口绕过反例。
check('96h 封口：超窗不可追加；窗口内可追加；已封口不再触发', () => {
  const open = { firstAt: NOW }
  assert.equal(shouldAppend(open, NOW - 1000), true)
  assert.equal(shouldAppend(open, NOW + WINDOW_MS + 1000), false)
  assert.equal(shouldSeal(makeGroup({ firstAt: NOW }), NOW + WINDOW_MS + 1000), true)
  assert.equal(shouldSeal(makeGroup({ firstAt: NOW }), NOW), false)
  assert.equal(shouldSeal(makeGroup({ sealed: true, firstAt: NOW }), NOW + WINDOW_MS + 1000), false)
  assert.equal(shouldAppend(null, NOW), false)
})

// 3. 来源跨会话伪造 / 重放：kind 与锚点一致性、前缀隔离、键确定性。
check('来源一致性：chat/learning 标识不得混用；键前缀隔离且重放稳定', () => {
  const chat = makeCard({}).source
  assert.equal(checkSourceConsistency(chat).ok, true)
  assert.equal(checkSourceConsistency({ ...chat, qaRecordId: 'x' }).ok, false)
  const learn = {
    kind: 'learning' as const, workspaceId: 'ws1', qaRecordId: 'qa1',
    sourceHash: 'h', sourceRefs: [], capturedAt: NOW,
  }
  assert.equal(checkSourceConsistency(learn).ok, true)
  assert.equal(checkSourceConsistency({ ...learn, sessionId: 's1' }).ok, false)
  assert.equal(checkSourceConsistency({ ...learn, questionMessageId: 'q1' }).ok, false)
  assert.equal(checkSourceConsistency({ ...learn, qaRecordId: '' }).ok, false)
  assert.equal(checkSourceConsistency({ kind: 'chat' as const, sessionId: 's1', questionMessageId: 'q1', replyMessageId: 'r1', sourceHash: 'h', sourceRefs: [], capturedAt: NOW }).ok, true)

  const kChat = buildIdempotencyKey(chat)
  const kLearn = buildIdempotencyKey(learn)
  assert.ok(kChat.startsWith('chat:'))
  assert.ok(kLearn.startsWith('learning:'))
  assert.notEqual(kChat, kLearn)
  // 重放：同一来源两次构造键相同
  assert.equal(buildIdempotencyKey(chat), kChat)
})

// 4. 域混淆：会话级联只软删聊天卡，工作区级联只软删学习卡。
check('级联域隔离：deleteCardsBySession 不动学习卡；deleteCardsByWorkspace 不动聊天卡', async () => {
  const port = createMemoryCardPort()
  const chatCard = makeCard({ id: 'c-chat', sessionId: 's1', replyMessageId: 'r1' })
  const learnCard = makeCard({
    id: 'c-learn', sourceKind: 'learning', workspaceId: 'ws1',
    sessionId: undefined, replyMessageId: undefined,
    source: { kind: 'learning', workspaceId: 'ws1', qaRecordId: 'qa1', replyMessageId: 'lr1', sessionId: undefined, questionMessageId: undefined, sourceHash: 'h', sourceRefs: [], capturedAt: NOW },
  })
  await port.saveCard(chatCard); await port.saveCard(learnCard)
  await port.deleteCardsBySession('s1')
  const afterSession = await port.listCards({ includeDeleted: true })
  assert.equal(afterSession.find((c) => c.id === 'c-chat')?.deletedAt != null, true)
  assert.equal(afterSession.find((c) => c.id === 'c-learn')?.deletedAt, null)
  await port.deleteCardsByWorkspace('ws1')
  const afterWs = await port.listCards({ includeDeleted: true })
  assert.equal(afterWs.find((c) => c.id === 'c-learn')?.deletedAt != null, true)
})

// 5. 导入反例：本机进度不得被归档覆盖；缺字段补齐；内容齐全 kept。
check('导入合并：本机调度进度保留，空内容字段补齐，齐全则 kept', () => {
  // 本机内容缺失、归档有内容 → 补齐为 merged，调度进度保留
  const existing = makeCard({
    id: 'c1', status: 'review', interval: 86400000, ease: 2.1, due: NOW - 1000,
    reps: 7, lapses: 1, lastRating: 'good', history: [{ at: NOW - 2000, rating: 'good', interval: 86400000, due: NOW - 1000 }],
    front: '', backText: '',
  })
  const incoming = makeCard({
    id: 'c1', status: 'new', interval: 0, ease: 2.5, due: NOW, reps: 0, lapses: 0,
    lastRating: null, history: [], front: '归档问题', backText: '归档回答',
  })
  const merged = mergeImportedCard(existing, incoming)
  assert.equal(merged.action, 'merged')
  assert.equal(merged.card.front, '归档问题')
  assert.equal(merged.card.backText, '归档回答')
  assert.equal(merged.card.status, 'review')
  assert.equal(merged.card.interval, 86400000)
  assert.equal(merged.card.ease, 2.1)
  assert.equal(merged.card.reps, 7)
  assert.equal(merged.card.history.length, 1)
  // 本机内容齐全 → 不改动，kept
  const fullLocal = { ...existing, front: '本地问题', backText: '本地回答' }
  const kept = mergeImportedCard(fullLocal, incoming)
  assert.equal(kept.action, 'kept')
  assert.equal(kept.card.front, '本地问题')
  // 无本机记录 → inserted
  assert.equal(mergeImportedCard(undefined, incoming).action, 'inserted')
})

// 6. 策略 off 不被全局手动位兜底；总开关关闭全 false；半自动候选受自动许可位约束。
check('策略解析：off 三列全 ×；总开关关闭全 ×；autoMemoryEnabled=false 时候选关闭但手动保留', () => {
  const base = { cardsEnabled: true, autoMemoryEnabled: true, manualCardAllowed: true, defaultStrategy: 'manual' as const }
  assert.deepEqual(resolvePolicy(base, 'off'), { auto: false, candidate: false, manual: false })
  assert.deepEqual(resolvePolicy({ ...base, cardsEnabled: false }, 'auto'), { auto: false, candidate: false, manual: false })
  const semi = resolvePolicy({ ...base, autoMemoryEnabled: false }, 'semi-auto')
  assert.equal(semi.candidate, false); assert.equal(semi.manual, true)
  const manual = resolvePolicy(base, 'manual')
  assert.equal(manual.auto, false); assert.equal(manual.candidate, false); assert.equal(manual.manual, true)
})

// 7. 门槛反例：stopped 仅手动；error/pending/streaming/refusal/template/empty/tool-only 全拒。
check('成卡门槛：stopped 仅手动；其余不可成卡状态按明细表拒绝', () => {
  const mk = (over: Record<string, unknown>) => ({ status: 'done' as const, text: '回答内容', ...over })
  assert.equal(eligibleForCard(mk({}), 'manual').eligible, true)
  assert.equal(eligibleForCard(mk({}), 'auto').eligible, true)
  assert.equal(eligibleForCard(mk({}), 'semi-auto').eligible, true)
  const stopped = mk({ status: 'stopped' as const })
  assert.equal(eligibleForCard(stopped, 'manual').eligible, true)
  assert.equal(eligibleForCard(stopped, 'auto').eligible, false)
  assert.equal(eligibleForCard(stopped, 'semi-auto').eligible, false)
  for (const status of ['error', 'pending', 'streaming'] as const) {
    assert.equal(eligibleForCard(mk({ status }), 'manual').eligible, false)
  }
  assert.equal(eligibleForCard(mk({ isRefusal: true }), 'manual').eligible, false)
  assert.equal(eligibleForCard(mk({ stopReason: 'refusal' }), 'manual').eligible, false)
  assert.equal(eligibleForCard(mk({ isTemplate: true }), 'manual').eligible, false)
  assert.equal(eligibleForCard(mk({ text: '   ' }), 'manual').eligible, false)
  assert.equal(eligibleForCard(mk({ hasToolOnly: true }), 'manual').eligible, false)
  // 模式 B 挖空卡不自动
  assert.equal(
    eligibleForCard(mk({ groupMode: 'B', proposedKind: 'cloze' }), 'auto').eligible, false,
  )
})

// 8. 端口幂等：同幂等键重复保存不产生重复卡。
check('端口幂等：重复保存同键只保留一条', async () => {
  const port = createMemoryCardPort()
  const c = makeCard({ id: 'x1', idempotencyKey: 'chat:s1:q1:r1:abc12345' })
  await port.saveCard(c); await port.saveCard(c)
  const found = await port.findByIdempotencyKey('chat:s1:q1:r1:abc12345')
  assert.ok(found)
  const all = await port.listCards()
  assert.equal(all.length, 1)
})

console.log(`\n${passed} 组反例探针全部通过`)
