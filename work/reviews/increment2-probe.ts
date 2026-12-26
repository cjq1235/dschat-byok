// 增量二独立验收探针（非产品测试，不并入 web/test）。
// 运行：node --import <tsx-loader> work/reviews/increment2-probe.ts
import assert from 'node:assert/strict'
import { createMemoryCardPort } from '../../web/src/learning/storage/memoryCards.js'
import { createCardService, type ChatRoundInput } from '../../web/src/learning/services/cardService.js'
import { writeGlobalPolicy } from '../../web/src/learning/services/policySettings.js'
import { mergeLearningArchive } from '../../web/src/learning/services/archiveImport.js'
import { WINDOW_MS } from '../../web/src/learning/services/srs.js'
import type { KvPort } from '../../web/src/services/storage/ports.js'
import type { FlashCard, CardGroup } from '../../web/src/learning/ports/cardPort.js'

const NOW = 1_700_000_000_000
const makeKv = (): KvPort => {
  const map = new Map<string, string>()
  return { getItem: (k) => map.get(k) ?? null, setItem: (k, v) => void map.set(k, v), removeItem: (k) => void map.delete(k) }
}

const round = (over: Partial<ChatRoundInput> = {}): ChatRoundInput => ({
  sessionId: 's1',
  question: { id: 'q1', role: 'user', content: '什么是闭包？', blocks: [], status: 'done' },
  reply: { id: 'r1', role: 'assistant', content: '闭包是函数与其词法作用域的组合。',
    blocks: [{ type: 'text', md: '闭包是函数与其词法作用域的组合。' }], status: 'done', stopReason: null },
  priorContext: ['上一轮讨论函数'], branchPath: ['q1'], mode: 'A', ...over,
})

const setup = () => {
  const port = createMemoryCardPort()
  const kv = makeKv()
  const service = createCardService({ port, kv })
  return { port, kv, service }
}

let passed = 0
const check = (name: string, fn: () => void | Promise<void>) => {
  void Promise.resolve(fn()).then(() => { passed++; console.log(`PASS ${name}`) })
}

// A. 96h 封口绕过：超窗的未封口组不应继续接收新卡，应另起新组。
void (async () => {
  const { port, service } = setup()
  await service.createManualCard(round())
  const groupsBefore = await port.listGroups()
  const oldGroup = groupsBefore[0]
  await port.saveGroup({ ...oldGroup, firstAt: NOW - WINDOW_MS - 1000, sealed: false, state: 'building' })

  await service.createManualCard(round({ reply: { id: 'r2', role: 'assistant', content: '第二段回答。', blocks: [{ type: 'text', md: '第二段回答。' }], status: 'done', stopReason: null } }))
  const cards = await port.listCards()
  const second = cards.find((c) => c.replyMessageId === 'r2')!
  const groupsAfter = await port.listGroups()
  const bypass = second.groupId === oldGroup.id
  console.log(`  [A] 96h 封口绕过=${bypass}（第二张卡复用旧组=${bypass}，组数=${groupsAfter.length}）`)
  if (bypass) { console.log('  [A] FAIL: 超窗组仍被复用，未另起新组') }
})()

// B. 归档导入合并：本机调度进度保留；缺失内容补齐；组/工作区/QA 仅缺时补齐；v3 空包零写入。
void (async () => {
  const { port } = setup()
  const local: FlashCard = {
    id: 'c1', sourceKind: 'chat', sessionId: 's1', replyMessageId: 'r1',
    source: { kind: 'chat', sessionId: 's1', questionMessageId: 'q1', replyMessageId: 'r1', sourceHash: 'h', sourceRefs: [], capturedAt: NOW },
    groupId: null, seq: 1, kind: 'qa', front: '', backText: '', backBlocks: [],
    cloze: { slots: [] }, tags: [], snapshot: { front: '', backText: '' },
    status: 'review', interval: 86400000, ease: 2.1, due: NOW - 1000, reps: 7, lapses: 1,
    lastRating: 'good', history: [{ at: NOW - 2000, rating: 'good', interval: 86400000, due: NOW - 1000 }],
    idempotencyKey: 'k1', createdAt: NOW, updatedAt: NOW, deletedAt: null, orphan: false,
  }
  await port.saveCard(local)
  const incoming: FlashCard = {
    ...local, id: 'c1', status: 'new', interval: 0, ease: 2.5, due: NOW, reps: 0, lapses: 0,
    lastRating: null, history: [], front: '归档问题', backText: '归档回答',
  }
  const raw = {
    cards: [incoming],
    groups: [{ id: 'g1', sourceKind: 'chat', sessionId: 's1', firstAt: NOW, cardIds: ['c1'], mode: 'A', state: 'building', sealed: false, failedRounds: 0, createdAt: NOW, updatedAt: NOW }],
    workspaces: [{ id: 'w1', title: 'w', scope: 'scope', brief: 'b', sources: [], starters: [], route: [], preparing: false, createdAt: NOW, updatedAt: NOW, archived: false, deletedAt: null }],
    qas: [{ id: 'qa1', workspaceId: 'w1', sessionId: 'default', questionMessageId: 'lq1', replyMessageId: 'lr1', replyParentId: null, q: 'q', text: 't', blocks: [], status: 'done', sourceHash: '00000000', createdAt: NOW }],
  }
  const summary = await mergeLearningArchive(port, raw)
  const kept = await port.getCard('c1')!
  assert.equal(kept.status, 'review')
  assert.equal(kept.interval, 86400000)
  assert.equal(kept.ease, 2.1)
  assert.equal(kept.reps, 7)
  assert.equal(kept.history.length, 1)
  assert.equal(summary.cardsMerged, 1)
  assert.equal(summary.groups, 1); assert.equal(summary.workspaces, 1); assert.equal(summary.qas, 1)
  // 再导一次：组/工作区/QA 不重复补，卡 kept。
  const again = await mergeLearningArchive(port, raw)
  assert.equal(again.cardsKept, 1)
  assert.equal((await port.listGroups()).length, 1)
  assert.equal((await port.listWorkspaces()).length, 1)
  assert.equal((await port.listQas('w1')).length, 1)
  // v3 空包：零写入。
  const empty = await mergeLearningArchive(port, {})
  assert.equal(empty.cardsInserted + empty.cardsMerged + empty.cardsKept, 0)
  console.log('  [B] 导入合并与 v3 空包口径通过')
})()

// C. stopped 回合：digest 自动/候选拒绝，不产生卡片。
void (async () => {
  try {
    const { port, service } = setup()
    const stopped = round({ reply: { id: 'rs', role: 'assistant', content: '中断内容', blocks: [{ type: 'text', md: '中断内容' }], status: 'stopped', stopReason: null } })
    const out = await service.digestRound(stopped)
    assert.equal(out.outcome, 'denied')
    assert.equal((await port.listCards()).length, 0)
    console.log('PASS stopped 回合 digest 拒绝')
  } catch (e) { console.log('FAIL C', e) }
})()

// D. off 覆盖：手动成卡被拒，不被全局手动位兜底。
void (async () => {
  try {
    const { kv, service } = setup()
    writeGlobalPolicy({ cardsEnabled: true, autoMemoryEnabled: true, manualCardAllowed: true, defaultStrategy: 'manual' }, kv)
    const { writeOverride } = await import('../../web/src/learning/services/policySettings.js')
    writeOverride('chat', 's1', 'off', kv)
    const out = await service.createManualCard(round())
    assert.equal(out.outcome, 'denied')
    console.log('PASS off 覆盖手动被拒')
  } catch (e) { console.log('FAIL D', e) }
})()

// E. auto 策略启用后新 done 回合自动成卡；默认 manual 时 digest 被拒。
void (async () => {
  try {
    const { kv, port, service } = setup()
    const d1 = await service.digestRound(round())
    assert.equal(d1.outcome, 'denied')
    writeGlobalPolicy({ cardsEnabled: true, autoMemoryEnabled: true, manualCardAllowed: true, defaultStrategy: 'auto' }, kv)
    const d2 = await service.digestRound(round())
    assert.equal(d2.outcome, 'created')
    assert.equal((await port.listCards())[0].status, 'new')
    console.log('PASS auto 启用后 digest 自动成卡')
  } catch (e) { console.log('FAIL E', e) }
})()

setTimeout(() => console.log(`\n${passed} 组探针通过（含 Promise 内断言）`), 300)
