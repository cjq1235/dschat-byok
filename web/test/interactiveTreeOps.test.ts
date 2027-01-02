import test from 'node:test'
import assert from 'node:assert/strict'
import { createMemoryCardPort } from '../src/learning/storage/memoryCards.js'
import { createMemoryKv } from '../src/services/storage/memory.js'
import { createCardService, type ChatSourceAnchor, type ConfirmedDraft } from '../src/learning/services/cardService.js'
import {
  draftIdempotencyDiscriminator,
  patchCandidateTree,
  splitCandidateTree,
  type CandidateDraft,
} from '../src/learning/services/interactiveCandidateOps.js'

interface LocalNode extends CandidateDraft {
  children: LocalNode[]
  followUpHistory: { instruction: string; summary: string }[]
  followUpBusy: boolean
}

const node = (id: string, over: Partial<LocalNode> = {}): LocalNode => ({
  id,
  point: `要点-${id}`,
  suggestedKind: 'qa',
  draftFront: `问题-${id}`,
  draftBack: `答案-${id}`,
  quote: '引用',
  selected: true,
  discarded: false,
  children: [],
  followUpHistory: [],
  followUpBusy: false,
  ...over,
})

test('patchCandidateTree：深层子项按 id 更新，同 point 兄弟与无关分支不动且引用稳定', () => {
  const childA = node('child-a', { point: '同名点', followUpBusy: true })
  const childB = node('child-b', { point: '同名点', followUpBusy: false })
  const a = node('a', { children: [childA] })
  const b = node('b', { children: [childB] })
  const list = [a, b]

  const patched = patchCandidateTree(list, 'child-a', { followUpBusy: false })
  assert.equal(patched[0].children[0].followUpBusy, false)
  assert.equal(patched[1].children[0].followUpBusy, false)
  assert.equal(patched[1], b)
  assert.equal(patched[1].children[0], childB)
  assert.equal(childA.followUpBusy, true)

  const viaFn = patchCandidateTree(list, 'child-b', (item) => ({ ...item, draftFront: '子项新正面' }))
  assert.equal(viaFn[1].children[0].draftFront, '子项新正面')
  assert.equal(viaFn[0].children[0].draftFront, '问题-child-a')
})

test('splitCandidateTree：仅替换目标顶层项，邻项 children / 追问历史原样保留', () => {
  const neighborChild = node('n-child')
  const n = node('n', {
    children: [neighborChild],
    followUpHistory: [{ instruction: '拆细', summary: '要点一' }],
  })
  const target = node('target', {
    children: [node('t-child')],
    followUpHistory: [{ instruction: '旧追问', summary: '旧要点' }],
  })
  const other = node('other', { children: [node('o-child')] })

  const createItem = (front: string, index: number): LocalNode =>
    node(`fresh-${index}`, {
      point: front,
      draftFront: front,
      draftBack: target.draftBack,
      children: [],
      followUpHistory: [],
      followUpBusy: false,
    })

  const out = splitCandidateTree([n, target, other], 'target', ['甲要点', '乙要点'], createItem)
  assert.equal(out.length, 4)
  assert.equal(out[0], n)
  assert.equal(out[0].children[0], neighborChild)
  assert.equal(out[0].followUpHistory[0].summary, '要点一')
  assert.equal(out[1].draftFront, '甲要点')
  assert.equal(out[2].draftFront, '乙要点')
  assert.deepEqual(out[1].children, [])
  assert.deepEqual(out[1].followUpHistory, [])
  assert.equal(out[3], other)

  const unchanged = splitCandidateTree([n, target, other], 'target', ['  ', ''], createItem)
  assert.deepEqual(unchanged, [n, target, other])
})

test('draftIdempotencyDiscriminator：由内容决定，与批次位置无关且规范化空白', () => {
  assert.equal(draftIdempotencyDiscriminator('  闭包是什么？ '), draftIdempotencyDiscriminator('闭包是什么？'))
  assert.notEqual(draftIdempotencyDiscriminator('闭包是什么？'), draftIdempotencyDiscriminator('闭包靠什么？'))
})

test('端到端：切换勾选子集与乱序再次确认不重复建卡（stable discriminator + createDraftCards）', async () => {
  const port = createMemoryCardPort()
  const service = createCardService({ port, kv: createMemoryKv() })
  const anchor: ChatSourceAnchor = {
    sessionId: 's1',
    questionMessageId: 'q1',
    replyMessageId: 'r1',
    questionExcerpt: '什么是闭包？',
    replyExcerpt: '闭包是函数与其词法作用域的组合。',
    branchPath: ['q1'],
    capturedAt: 1_700_000_000_000,
    mode: 'B',
  }
  const all = [
    { front: '闭包是什么？', backText: '函数与词法作用域组合', kind: 'qa' as const },
    { front: '闭包靠什么保持引用？', backText: '词法环境引用', kind: 'qa' as const },
    { front: '闭包何时捕获作用域？', backText: '函数定义时', kind: 'qa' as const },
  ]
  const toDraft = (d: (typeof all)[number]): ConfirmedDraft => ({
    ...d,
    idempotencyDiscriminator: draftIdempotencyDiscriminator(d.front),
  })

  const first = await service.createDraftCards([toDraft(all[0]), toDraft(all[2])], anchor)
  assert.equal(first.filter((o) => o.outcome === 'created').length, 2)
  assert.equal((await port.listCards()).length, 2)

  const second = await service.createDraftCards([toDraft(all[2]), toDraft(all[0]), toDraft(all[1])], anchor)
  assert.equal(second[0].outcome, 'reused')
  assert.equal(second[1].outcome, 'reused')
  assert.equal(second[2].outcome, 'created')
  assert.equal((await port.listCards()).length, 3)
})
