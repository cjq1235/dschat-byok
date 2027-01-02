import test from 'node:test'
import assert from 'node:assert/strict'
import type { MessageStreamEvent } from '../src/services/api/types.js'
import { createMemoryCardPort } from '../src/learning/storage/memoryCards.js'
import { createMemoryKv } from '../src/services/storage/memory.js'
import {
  createCardService,
  type ChatSourceAnchor,
  type ConfirmedDraft,
} from '../src/learning/services/cardService.js'
import { hashContent } from '../src/learning/services/cardIdempotency.js'
import { parseInteractiveCardOutput } from '../src/learning/services/interactiveCardParse.js'
import {
  INTERACTIVE_COMPOSER_TIMEOUT_MS,
  InteractiveComposeError,
  type InteractiveComposerInput,
} from '../src/learning/ports/interactiveComposer.js'

;(globalThis as Record<string, unknown>).__API_ORIGIN__ ??= 'https://api.deepseek.com'
const {
  createProviderInteractiveComposer,
  configureTestingInteractiveComposer,
  buildInteractivePrompt,
} = await import('../src/learning/storage/providerInteractiveComposer.js')

// —— 解析器：整体契约 ——

test('解析器：顶层数组合法，五字段保留且多余字段忽略', () => {
  const raw = JSON.stringify([
    {
      point: '闭包定义',
      suggestedKind: 'qa',
      draftFront: '什么是闭包？',
      draftBack: '函数与其词法作用域的组合。',
      quote: '闭包是函数与其词法作用域的组合。',
      extra: '忽略我',
    },
    {
      point: '挖空示例',
      suggestedKind: 'cloze',
      draftFront: '==闭包== 捕获什么？',
      draftBack: '捕获词法作用域。',
      quote: '',
    },
  ])
  const parsed = parseInteractiveCardOutput(raw)
  assert.ok(parsed)
  assert.equal(parsed.truncated, false)
  assert.equal(parsed.candidates.length, 2)
  assert.deepEqual(parsed.candidates[0], {
    point: '闭包定义',
    suggestedKind: 'qa',
    draftFront: '什么是闭包？',
    draftBack: '函数与其词法作用域的组合。',
    quote: '闭包是函数与其词法作用域的组合。',
  })
  assert.equal(parsed.candidates[1].quote, '')
})

test('解析器：wrapper 对象 / 数字 / null / 字符串 / 布尔整体拒绝（返回 null）', () => {
  const rejected = [
    '{"cards":[{"point":"a","suggestedKind":"qa","draftFront":"f","draftBack":"b","quote":""}]}',
    '123',
    'null',
    '"只是一段文字"',
    'true',
    '',
    '   ',
  ]
  for (const raw of rejected) {
    assert.equal(parseInteractiveCardOutput(raw), null, raw)
  }
})

test('解析器：坏 JSON / Markdown 围栏 / 前后解释文字整体拒绝', () => {
  const rejected = [
    '不是 JSON',
    '{"point":"a"',
    '前缀 {"point":"a","suggestedKind":"qa","draftFront":"f","draftBack":"b","quote":""}',
    '```json\n[{"point":"a","suggestedKind":"qa","draftFront":"f","draftBack":"b","quote":""}]\n```',
    '[{"point":"a","suggestedKind":"qa","draftFront":"f","draftBack":"b","quote":""}] 后缀',
  ]
  for (const raw of rejected) {
    assert.equal(parseInteractiveCardOutput(raw), null, raw)
  }
})

test('解析器：单项缺字段 / 类型错 / 非法题型 / 空背面被跳过，不误杀合法项', () => {
  const raw = JSON.stringify([
    { point: '合法项', suggestedKind: 'qa', draftFront: '正面', draftBack: '背面', quote: '引用' },
    { point: '缺 draftBack', suggestedKind: 'qa', draftFront: '正面', quote: '' },
    { point: '题型非法', suggestedKind: 'diagramX', draftFront: '正面', draftBack: '背面', quote: '' },
    { point: '背面为空', suggestedKind: 'qa', draftFront: '正面', draftBack: '   ', quote: '' },
    { point: 'quote 非字符串', suggestedKind: 'qa', draftFront: '正面', draftBack: '背面', quote: 42 },
    { point: '非对象', suggestedKind: 'qa', draftFront: '正面', draftBack: '背面' },
    '我是字符串元素',
  ])
  const parsed = parseInteractiveCardOutput(raw)
  assert.ok(parsed)
  assert.equal(parsed.candidates.length, 1)
  assert.equal(parsed.candidates[0].point, '合法项')
})

test('解析器：超过 12 条触发截断，truncated=true，保留前 12 条', () => {
  const items = Array.from({ length: 13 }, (_, i) => ({
    point: `知识点 ${i}`,
    suggestedKind: 'qa' as const,
    draftFront: `问题 ${i}`,
    draftBack: `答案 ${i}`,
    quote: '',
  }))
  const parsed = parseInteractiveCardOutput(JSON.stringify(items))
  assert.ok(parsed)
  assert.equal(parsed.truncated, true)
  assert.equal(parsed.candidates.length, 12)
  assert.equal(parsed.candidates[0].point, '知识点 0')
  assert.equal(parsed.candidates[11].point, '知识点 11')
})

test('解析器：12 条以内不截断；超长 front/back/point/quote 裁剪到上限', () => {
  const raw = JSON.stringify([
    {
      point: 'p'.repeat(300),
      suggestedKind: 'cloze',
      draftFront: 'f'.repeat(1200),
      draftBack: 'b'.repeat(9000),
      quote: 'q'.repeat(800),
    },
  ])
  const parsed = parseInteractiveCardOutput(raw)
  assert.ok(parsed)
  assert.equal(parsed.truncated, false)
  assert.equal(parsed.candidates[0].point.length, 200)
  assert.equal(parsed.candidates[0].draftFront.length, 1_000)
  assert.equal(parsed.candidates[0].draftBack.length, 8_000)
  assert.equal(parsed.candidates[0].quote.length, 500)
})

// —— 适配器：流收集 / 错误分类 / 超时 / 提示词 ——

const baseInput = (): InteractiveComposerInput => ({
  replyContent: '闭包是函数与其词法作用域的组合，调用时仍可访问外层作用域。',
  priorContext: ['最早轮次', '倒数第二轮', '上一轮'],
})

test('适配器：收集 text_delta 并解析；请求固定当前模型、tools 空、thinking 禁用', async () => {
  const requests: unknown[] = []
  const composer = createProviderInteractiveComposer({
    activeModel: () => 'deepseek-flash',
    stream: async function* (body) {
      requests.push(body)
      yield { type: 'content_block_delta', delta: { type: 'text_delta', text: '[{"point":"定义",' } } as MessageStreamEvent
      yield { type: 'content_block_delta', delta: { type: 'text_delta', text: '"suggestedKind":"qa","draftFront":"什么是闭包？","draftBack":"词法作用域组合。","quote":"闭包是函数"}]' } } as MessageStreamEvent
    },
  })
  const candidates = await composer.analyze(baseInput())
  assert.equal(candidates.length, 1)
  assert.equal(candidates[0].draftFront, '什么是闭包？')
  assert.equal(requests.length, 1)
  const request = requests[0] as { model: string; tools: unknown[]; thinking: { type: string } }
  assert.equal(request.model, 'deepseek-flash')
  assert.deepEqual(request.tools, [])
  assert.deepEqual(request.thinking, { type: 'disabled' })
})

test('适配器：默认超时常量为 30_000；注入短超时后 abort 映射 timeout 且零重试', async () => {
  assert.equal(INTERACTIVE_COMPOSER_TIMEOUT_MS, 30_000)
  let calls = 0
  const composer = createProviderInteractiveComposer({
    activeModel: () => 'deepseek-flash',
    timeoutMs: 5,
    stream: async function* (_body, signal) {
      calls += 1
      await new Promise<void>((_resolve, reject) => {
        signal.addEventListener('abort', () => reject(new Error('aborted')), { once: true })
      })
      yield* []
    },
  })
  await assert.rejects(composer.analyze(baseInput()), (error: unknown) => {
    assert.equal((error as InteractiveComposeError).reason, 'timeout')
    return true
  })
  assert.equal(calls, 1)
})

test('适配器：Provider 抛错 → provider_error；空输出 → empty_output；坏 JSON / 全坏项 → invalid_output', async () => {
  // provider_error
  const provider = createProviderInteractiveComposer({
    stream: async function* () {
      yield { type: 'content_block_delta', delta: { type: 'text_delta', text: '' } } as MessageStreamEvent
      throw new Error('network down')
    },
  })
  await assert.rejects(provider.analyze(baseInput()), (error: unknown) => {
    assert.equal((error as InteractiveComposeError).reason, 'provider_error')
    return true
  })

  // empty_output
  const empty = createProviderInteractiveComposer({
    stream: async function* () {
      yield { type: 'content_block_delta', delta: { type: 'thinking_delta', thinking: 'x' } } as MessageStreamEvent
    },
  })
  await assert.rejects(empty.analyze(baseInput()), (error: unknown) => {
    assert.equal((error as InteractiveComposeError).reason, 'empty_output')
    return true
  })

  // invalid_output：坏 JSON
  const bad = createProviderInteractiveComposer({
    stream: async function* () {
      yield { type: 'content_block_delta', delta: { type: 'text_delta', text: '{not-json' } } as MessageStreamEvent
    },
  })
  await assert.rejects(bad.analyze(baseInput()), (error: unknown) => {
    assert.equal((error as InteractiveComposeError).reason, 'invalid_output')
    return true
  })

  // invalid_output：合法数组但无有效候选
  const allBad = createProviderInteractiveComposer({
    stream: async function* () {
      yield { type: 'content_block_delta', delta: { type: 'text_delta', text: JSON.stringify([{ point: 'x' }]) } } as MessageStreamEvent
    },
  })
  await assert.rejects(allBad.analyze(baseInput()), (error: unknown) => {
    assert.equal((error as InteractiveComposeError).reason, 'invalid_output')
    return true
  })
})

test('适配器：提示词总长度 ≤14k，priorContext 每条裁到 200 字，followUp 进入 payload', async () => {
  const input: InteractiveComposerInput = {
    replyContent: '答'.repeat(20_000),
    priorContext: ['上'.repeat(20_000), '文'.repeat(20_000)],
    followUp: { point: '闭包定义', instruction: '拆成更细的填空题' },
  }
  const prompt = buildInteractivePrompt(input)
  assert.ok(prompt.user.length <= 14_000)
  const payload = JSON.parse(prompt.user)
  assert.equal(payload.followUp.point, '闭包定义')
  assert.equal(payload.followUp.instruction, '拆成更细的填空题')
  for (const item of payload.priorContext) {
    assert.ok(item.length <= 200)
  }
})

test('适配器：多轮追问历史 history 进入 payload，旧调用不传 history 不报错', async () => {
  const input: InteractiveComposerInput = {
    replyContent: '答',
    priorContext: [],
    followUp: { point: '闭包定义', instruction: '再细化', history: ['第 1 轮追问：拆成填空；要点：闭包定义'] },
  }
  const payload = JSON.parse(buildInteractivePrompt(input).user)
  assert.deepEqual(payload.followUp.history, ['第 1 轮追问：拆成填空；要点：闭包定义'])

  const legacy: InteractiveComposerInput = { replyContent: '答', priorContext: [], followUp: { point: 'x', instruction: 'y' } }
  const legacyPayload = JSON.parse(buildInteractivePrompt(legacy).user)
  assert.equal(legacyPayload.followUp.history, undefined)
})

// —— createDraftCards：入库 / 幂等 / 组归属 / 校验 ——

const NOW = 1_700_000_000_000

const anchor = (over: Partial<ChatSourceAnchor> = {}): ChatSourceAnchor => ({
  sessionId: 's1',
  questionMessageId: 'q1',
  replyMessageId: 'r1',
  questionExcerpt: '什么是闭包？',
  replyExcerpt: '闭包是函数与其词法作用域的组合。',
  branchPath: ['q1'],
  capturedAt: NOW,
  mode: 'B',
  ...over,
})

const makeDrafts = (): ConfirmedDraft[] => [
  { front: '闭包是什么？', backText: '函数与其词法作用域的组合。', kind: 'qa', quote: '闭包是函数' },
  { front: '闭包靠什么保持引用？', backText: '保持对外层词法作用域的引用。', kind: 'qa' },
  { front: '==闭包== 在何时捕获作用域？', backText: '函数定义时捕获。', kind: 'cloze', clozeText: '==闭包== 在何时捕获作用域？' },
]

const setup = () => {
  const port = createMemoryCardPort()
  const service = createCardService({ port, kv: createMemoryKv() })
  return { port, service }
}

test('createDraftCards：3 个不同 point 全部 created，内容来自草稿而非回合抽取', async () => {
  const { port, service } = setup()
  const drafts = makeDrafts()
  const outcomes = await service.createDraftCards(drafts, anchor())
  assert.equal(outcomes.length, 3)
  for (const outcome of outcomes) {
    assert.equal(outcome.outcome, 'created')
  }
  const cards = await port.listCards()
  assert.equal(cards.length, 3)
  // 草稿正面与回复原文不同，证明跳过了 extractSnapshot / classify。
  assert.equal(cards[0].front, '闭包是什么？')
  assert.equal(cards[1].front, '闭包靠什么保持引用？')
  assert.equal(cards[2].kind, 'cloze')
  assert.equal(cards[2].cloze.slots.length, 1)
})

test('createDraftCards：相同判别串再次调用全部 reused，卡片总数不增', async () => {
  const { port, service } = setup()
  const first = await service.createDraftCards(makeDrafts(), anchor())
  assert.equal(first.filter((o) => o.outcome === 'created').length, 3)
  const second = await service.createDraftCards(makeDrafts(), anchor())
  assert.equal(second.filter((o) => o.outcome === 'reused').length, 3)
  assert.equal((await port.listCards()).length, 3)
})

test('createDraftCards：同批不同 point 幂等键互异；判别串变化产生新指纹', async () => {
  const { port, service } = setup()
  const drafts = makeDrafts()
  await service.createDraftCards(drafts, anchor())
  const cards = await port.listCards()
  const keys = cards.map((c) => c.idempotencyKey)
  assert.equal(new Set(keys).size, 3)
  // 显式 discriminator 纳入 sourceHash 指纹；判别串不同 → 键不同 → 新建卡。
  const abc = await service.createDraftCards(
    [{ ...drafts[0], idempotencyDiscriminator: 'custom:abc' }],
    anchor()
  )
  assert.equal(abc[0].outcome, 'created')
  const xyz = await service.createDraftCards(
    [{ ...drafts[0], idempotencyDiscriminator: 'custom:xyz' }],
    anchor()
  )
  assert.equal(xyz[0].outcome, 'created')
  assert.equal((await port.listCards()).length, 5)
})

test('createDraftCards：非法 cloze 拒绝且不影响其他草稿；空 front/back 拒绝', async () => {
  const { port, service } = setup()
  const drafts: ConfirmedDraft[] = [
    { front: '合法问答', backText: '答案一', kind: 'qa' },
    { front: '无槽位挖空', backText: '答案二', kind: 'cloze', clozeText: '没有标记的挖空题面' },
    { front: '   ', backText: '空正面', kind: 'qa' },
    { front: '空背面', backText: '', kind: 'qa' },
  ]
  const outcomes = await service.createDraftCards(drafts, anchor())
  assert.equal(outcomes.length, 4)
  assert.equal(outcomes[0].outcome, 'created')
  assert.equal(outcomes[1].outcome, 'denied')
  assert.equal(outcomes[2].outcome, 'denied')
  assert.equal(outcomes[3].outcome, 'denied')
  const cards = await port.listCards()
  assert.equal(cards.length, 1)
  assert.equal(cards[0].front, '合法问答')
})

test('createDraftCards：mode A 共享一组，seq 与 cardIds 依次递增；mode B 各自独立卡', async () => {
  const { port, service } = setup()
  const outcomesA = await service.createDraftCards(makeDrafts(), anchor({ mode: 'A' }))
  assert.equal(outcomesA.filter((o) => o.outcome === 'created').length, 3)
  const groupsA = await port.listGroups()
  assert.equal(groupsA.length, 1)
  assert.equal(groupsA[0].cardIds.length, 3)
  const cardsA = await port.listCards()
  assert.deepEqual(cardsA.map((c) => c.seq), [1, 2, 3])
  assert.ok(cardsA.every((c) => c.groupId === groupsA[0].id))

  const { port: portB, service: serviceB } = setup()
  await serviceB.createDraftCards(makeDrafts(), anchor({ mode: 'B' }))
  const groupsB = await portB.listGroups()
  assert.equal(groupsB.length, 0)
  assert.ok((await portB.listCards()).every((c) => c.groupId === null))
})

test('createDraftCards：来源一致性不过返回 denied；diagram 草稿安全降级 qa', async () => {
  const { port, service } = setup()
  const badAnchor = anchor({ sessionId: '' })
  const outcomes = await service.createDraftCards(
    [{ front: '问题', backText: '答案', kind: 'diagram' }],
    badAnchor
  )
  assert.equal(outcomes[0].outcome, 'denied')

  const okAnchor = anchor()
  const ok = await service.createDraftCards(
    [{ front: '图卡草稿', backText: '答案', kind: 'diagram' }],
    okAnchor
  )
  assert.equal(ok[0].outcome, 'created')
  const card = (await port.listCards()).find((c) => c.front === '图卡草稿')
  assert.equal(card?.kind, 'qa')
})

test('createDraftCards：软删命中不新建；相同草稿再次显式确认恢复原卡', async () => {
  const { port, service } = setup()
  const first = await service.createDraftCards(makeDrafts(), anchor())
  const cardId = (first[0] as { card: { id: string } }).card.id
  await port.deleteCard(cardId)
  // 相同草稿（同锚点 / 同判别串）再次确认：命中软删卡并恢复，不新建第二张。
  const second = await service.createDraftCards([makeDrafts()[0]], anchor())
  assert.equal(second[0].outcome, 'created')
  const restored = (await port.listCards()).find((c) => c.id === cardId)
  assert.ok(restored)
  assert.equal(restored.deletedAt, null)
  assert.equal(restored.front, makeDrafts()[0].front)
  assert.equal((await port.listCards()).length, 3)
})

test('createDraftCards：软删恢复按本次草稿刷新 kind 与挖空槽位（qa → cloze）', async () => {
  const { port, service } = setup()
  const first = await service.createDraftCards(
    [{ front: '==闭包== 是什么', backText: '定义时捕获', kind: 'qa', idempotencyDiscriminator: 'restore-kind' }],
    anchor()
  )
  const cardId = (first[0] as { card: { id: string } }).card.id
  await port.deleteCard(cardId)
  const second = await service.createDraftCards(
    [
      {
        front: '==闭包== 是什么',
        backText: '定义时捕获',
        kind: 'cloze',
        clozeText: '==闭包== 是什么',
        idempotencyDiscriminator: 'restore-kind',
      },
    ],
    anchor()
  )
  assert.equal(second[0].outcome, 'created')
  const restored = (await port.listCards()).find((c) => c.id === cardId)
  assert.ok(restored)
  assert.equal(restored.kind, 'cloze')
  assert.equal(restored.cloze.slots.length, 1)
  assert.equal(restored.cloze.slots[0].answer, '闭包')
  assert.equal((await port.listCards()).length, 1)
})

// —— ChatRoundInput 判别串回归：不传时 sourceHash 与历史完全一致 ——

test('回归：ChatRoundInput 不传 idempotencyDiscriminator 时 sourceHash 与旧口径一致', async () => {
  const { port, service } = setup()
  const input = {
    sessionId: 's1',
    question: { id: 'q1', role: 'user' as const, content: '什么是闭包？', blocks: [], status: 'done' },
    reply: {
      id: 'r1',
      role: 'assistant' as const,
      content: '闭包是函数与其词法作用域的组合。',
      blocks: [{ type: 'text', md: '闭包是函数与其词法作用域的组合。' }],
      status: 'done' as const,
      stopReason: null,
    },
    priorContext: ['上一轮讨论函数'],
    branchPath: ['q1'],
    mode: 'B' as const,
  }
  const first = await service.createManualCard(input)
  assert.equal(first.outcome, 'created')
  const card = (await port.listCards())[0]
  const expectedHash = hashContent(['什么是闭包？', '闭包是函数与其词法作用域的组合。', 'r1'])
  assert.equal(card.source.sourceHash, expectedHash)

  // 显式传入判别串后指纹纳入该串；不传与历史一致。
  const second = await service.createManualCard({ ...input, idempotencyDiscriminator: undefined })
  assert.equal(second.outcome, 'reused')
  assert.equal(card.source.sourceHash, expectedHash)
})

test('测试缝：configureTestingInteractiveComposer 覆写超时，默认常量仍为 30_000', async () => {
  configureTestingInteractiveComposer({ timeoutMs: undefined })
  assert.equal(INTERACTIVE_COMPOSER_TIMEOUT_MS, 30_000)
  let calls = 0
  const composer = createProviderInteractiveComposer({
    timeoutMs: 2,
    stream: async function* (_body, signal) {
      calls += 1
      await new Promise<void>((_resolve, reject) => {
        signal.addEventListener('abort', () => reject(new Error('aborted')), { once: true })
      })
      yield* []
    },
  })
  await assert.rejects(composer.analyze(baseInput()), (error: unknown) => {
    assert.equal((error as InteractiveComposeError).reason, 'timeout')
    return true
  })
  assert.equal(calls, 1)
})
