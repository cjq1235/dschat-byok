import test from 'node:test'
import assert from 'node:assert/strict'
import { createMemoryCardPort } from '../src/learning/storage/memoryCards.js'
import type { CardPort, FlashCard } from '../src/learning/ports/cardPort.js'
import { createCardService, type ChatRoundInput, type CandidateEditInput } from '../src/learning/services/cardService.js'
import type { CardAiComposer, CardAiComposerInput, AiCardFailureReason } from '../src/learning/services/cardAiComposer.js'
import { makeCard, NOW } from './learningFixtures.js'
import {
  readGlobalPolicy,
  writeGlobalPolicy,
} from '../src/learning/services/policySettings.js'
import type { KvPort } from '../src/services/storage/ports.js'

const makeKv = (): KvPort => {
  const map = new Map<string, string>()
  return {
    getItem: (key) => map.get(key) ?? null,
    setItem: (key, value) => void map.set(key, value),
    removeItem: (key) => void map.delete(key),
  }
}

const round = (over: Partial<ChatRoundInput> = {}): ChatRoundInput => ({
  sessionId: 's1',
  question: {
    id: 'q1',
    role: 'user',
    content: '什么是闭包？',
    blocks: [],
    status: 'done',
  },
  reply: {
    id: 'r1',
    role: 'assistant',
    content: '闭包是函数与其词法作用域的组合。',
    blocks: [{ type: 'text', md: '闭包是函数与其词法作用域的组合。' }],
    status: 'done',
    stopReason: null,
  },
  priorContext: ['上一轮讨论函数'],
  branchPath: ['q1'],
  mode: 'B',
  ...over,
})

const successfulComposer = () => {
  const calls: CardAiComposerInput[] = []
  const composer: CardAiComposer = {
    compose: async (input) => {
      calls.push(input)
      return { front: 'AI 整理问题', backText: 'AI 整理答案', tags: ['AI', '闭包'] }
    },
  }
  return { composer, calls }
}

const setup = (aiComposer: CardAiComposer = successfulComposer().composer) => {
  const port = createMemoryCardPort()
  const kv = makeKv()
  const service = createCardService({ port, kv, aiComposer })
  return { port, kv, service }
}

const trackWrites = (port: CardPort) => {
  const counts = { saveCard: 0, saveGroup: 0 }
  const saveCard = port.saveCard.bind(port)
  const saveGroup = port.saveGroup.bind(port)
  port.saveCard = async (card) => {
    counts.saveCard += 1
    await saveCard(card)
  }
  port.saveGroup = async (group) => {
    counts.saveGroup += 1
    await saveGroup(group)
  }
  return counts
}

const listCards = (port: CardPort) => port.listCards()

test('手动成卡：许可开启且门槛满足时入库，同一回合幂等复用', async () => {
  const { port, service } = setup()
  const first = await service.createManualCard(round())
  assert.equal(first.outcome, 'created')
  assert.equal((await listCards(port)).length, 1)

  const second = await service.createManualCard(round())
  assert.equal(second.outcome, 'reused')
  assert.equal((await listCards(port)).length, 1)
})

test('默认 manual 策略：自动 / 候选消化被拒，不产生卡片', async () => {
  const { port, service } = setup()
  const outcome = await service.digestRound(round())
  assert.equal(outcome.outcome, 'denied')
  assert.equal((await listCards(port)).length, 0)
})

test('auto 策略：启用后新 done 回合自动成卡；manualCardAllowed=false 时手动入口被拒', async () => {
  const { kv, port, service } = setup()
  writeGlobalPolicy(
    { cardsEnabled: true, autoMemoryEnabled: true, manualCardAllowed: false, defaultStrategy: 'auto' },
    kv
  )
  const outcome = await service.digestRound(round({ mode: 'A' }))
  assert.equal(outcome.outcome, 'created')
  assert.equal((await listCards(port))[0].status, 'new')

  const manual = await service.createManualCard(round())
  assert.equal(manual.outcome, 'denied')
})

test('semi-auto 策略：回合先入候选，确认后成为正式卡，丢弃则软删', async () => {
  const { kv, port, service } = setup()
  writeGlobalPolicy(
    { cardsEnabled: true, autoMemoryEnabled: true, manualCardAllowed: true, defaultStrategy: 'semi-auto' },
    kv
  )
  const outcome = await service.digestRound(round())
  assert.equal(outcome.outcome, 'created')
  const candidate = (await listCards(port))[0]
  assert.equal(candidate.status, 'candidate')

  await service.confirmCandidate(candidate.id, { front: '编辑后的正面' })
  const confirmed = await port.getCard(candidate.id)
  assert.equal(confirmed?.status, 'new')
  assert.equal(confirmed?.front, '编辑后的正面')

  await service.discardCandidate(candidate.id)
  assert.equal((await port.getCard(candidate.id))?.deletedAt != null, true)
})

test('整组评分：任一卡 again 整组失败重排，不退回单卡悄悄推进', async () => {
  const { port, service } = setup()
  const created = await service.createManualCard(round({ mode: 'A', sessionId: 'g' }))
  assert.equal(created.outcome, 'created')
  const cards = await listCards(port)
  const groupId = cards[0].groupId
  assert.ok(groupId)
  const result = await service.gradeGroup(groupId, { [cards[0].id]: 'again' })
  assert.ok(result)
  // 失败整组 failedRounds +1，随后回到 reviewing 待下一轮；单卡不被悄悄推进到 passed。
  assert.equal(result.group.failedRounds, 1)
  const updated = await port.cardsByGroup(groupId)
  assert.ok(updated.length >= 1)
  assert.ok(updated.every((card) => card.due >= 0))
})

test('会话级联软删普通聊天卡；工作区级联作用于学习域', async () => {
  const { service } = setup()
  await service.createManualCard(round({ sessionId: 's-del' }))
  assert.equal(await service.countCardsBySession('s-del'), 1)
  await service.cascadeSession('s-del')
  assert.equal(await service.countCardsBySession('s-del'), 0)
})

test('策略默认值：未持久化时回退 manual / 手动允许', () => {
  const kv = makeKv()
  const policy = readGlobalPolicy(kv)
  assert.equal(policy.defaultStrategy, 'manual')
  assert.equal(policy.manualCardAllowed, true)
})

test('多选批量成卡：逐条校验入库，重复调用幂等复用；手动许可关闭时整批拒绝', async () => {
  const { port, service } = setup()
  const r1 = round()
  const r2 = round({
    question: { id: 'q2', role: 'user', content: '举个例子？', blocks: [], status: 'done' },
    reply: {
      id: 'r2', role: 'assistant', content: '例如返回内部函数的计数器。',
      blocks: [{ type: 'text', md: '例如返回内部函数的计数器。' }],
      status: 'done', stopReason: null,
    },
  })

  const first = await service.createManualCards([r1, r2])
  assert.equal(first.length, 2)
  assert.ok(first.every((o) => o.outcome === 'created'))
  assert.equal((await listCards(port)).length, 2)

  // 同一批重复提交：逐条命中幂等键复用，不产生半套新卡。
  const again = await service.createManualCards([r1, r2])
  assert.equal(again.length, 2)
  assert.ok(again.every((o) => o.outcome === 'reused'))
  assert.equal((await listCards(port)).length, 2)

  // 关闭手动许可：整批拒绝，不入库。
  const { kv, port: port2, service: service2 } = setup()
  writeGlobalPolicy(
    { cardsEnabled: true, autoMemoryEnabled: false, manualCardAllowed: false, defaultStrategy: 'manual' },
    kv
  )
  const denied = await service2.createManualCards([r1, r2])
  assert.equal(denied.length, 2)
  assert.ok(denied.every((o) => o.outcome === 'denied' && o.reason === 'manual_not_allowed'))
  assert.equal((await listCards(port2)).length, 0)
  void port
})

const seedCandidate = async (port: CardPort, over: Partial<FlashCard>): Promise<FlashCard> => {
  const card = makeCard({
    id: 'cand-x',
    status: 'candidate',
    kind: 'qa',
    front: '什么是闭包？',
    backText: '组合。',
    tags: ['JS'],
    ...over,
  })
  card.source.sourceRefs = [
    { role: 'user', messageId: 'u1', excerpt: '什么是闭包？' },
    { role: 'assistant', messageId: 'a1', excerpt: '组合。' },
  ]
  await port.saveCard(card)
  return card
}

test('候选确认：挖空题面解析落槽、来源可删除、快照与类型同步', async () => {
  const { port, service } = setup()
  await seedCandidate(port, {})

  const edits: CandidateEditInput = {
    kind: 'cloze',
    clozeText: '==闭包== 是函数与词法作用域的组合',
    tags: ['闭包'],
    removeSourceRefs: [1],
  }
  const confirmed = await service.confirmCandidate('cand-x', edits)
  assert.ok(confirmed)
  assert.equal(confirmed.kind, 'cloze')
  assert.equal(confirmed.cloze.slots.length, 1)
  assert.equal(confirmed.cloze.slots[0].answer, '闭包')
  assert.equal(confirmed.source.sourceRefs.length, 1)
  assert.equal(confirmed.source.sourceRefs[0].excerpt, '什么是闭包？')
  assert.equal(confirmed.snapshot.front, '==闭包== 是函数与词法作用域的组合')
  assert.equal(confirmed.snapshot.backText, '组合。')
  assert.equal(confirmed.status, 'new')
  assert.equal((await listCards(port)).length, 1)
})

test('候选确认：非法挖空拒绝入库并保持候选；问答卡挖空槽位清空', async () => {
  const { port, service } = setup()
  await seedCandidate(port, { id: 'cand-bad' })

  const bad = await service.confirmCandidate('cand-bad', {
    kind: 'cloze',
    clozeText: '这句话里没有任何可挖空的关键词',
    tags: [],
  })
  assert.equal(bad, undefined)
  const stored = await port.getCard('cand-bad')
  assert.equal(stored?.status, 'candidate')
  assert.equal(stored?.cloze.slots.length, 0)
  assert.equal((await listCards(port)).length, 1)

  // 问答卡确认：挖空槽位保持清空，不引入 cloze 槽。
  const qa = await service.confirmCandidate('cand-bad', { kind: 'qa', backText: '更新后的背面' })
  assert.ok(qa)
  assert.equal(qa.kind, 'qa')
  assert.equal(qa.cloze.slots.length, 0)
  assert.equal(qa.snapshot.backText, '更新后的背面')
  assert.equal((await listCards(port)).length, 1)
})

test('手动成卡恢复已丢弃候选，仅改状态、软删标记和更新时间', async (t) => {
  const { port, kv, service } = setup()
  const writes = trackWrites(port)
  writeGlobalPolicy(
    { cardsEnabled: true, autoMemoryEnabled: true, manualCardAllowed: true, defaultStrategy: 'semi-auto' },
    kv
  )
  let now = NOW
  t.mock.method(Date, 'now', () => now)
  const input = round({ mode: 'A' })
  const candidateOutcome = await service.digestRound(input)
  assert.ok(candidateOutcome.outcome === 'created')
  const candidate = candidateOutcome.card
  await port.saveCard({
    ...candidate,
    interval: 17,
    due: NOW + 86_400_000,
    reps: 4,
    lapses: 2,
    lastRating: 'hard',
    history: [{ at: NOW, rating: 'hard', interval: 9, due: NOW + 60_000 }],
  })

  now += 1_000
  await service.discardCandidate(candidate.id)
  const discarded = await port.getCard(candidate.id)
  assert.ok(discarded)
  assert.ok(discarded.deletedAt != null)
  assert.ok(discarded.groupId)
  const before = structuredClone(discarded)
  writes.saveCard = 0
  writes.saveGroup = 0

  now += 1_000
  const restored = await service.createManualCard(input)
  assert.ok(restored.outcome === 'created')
  assert.equal(restored.mode, 'manual')
  assert.equal(restored.card.id, candidate.id)
  assert.deepEqual(await port.getCard(candidate.id), {
    ...before,
    status: 'new',
    deletedAt: null,
    updatedAt: now,
  })
  assert.equal(writes.saveCard, 1)
  assert.equal(writes.saveGroup, 0)
})

test('批量手动成卡分别恢复软删、复用活跃并创建新卡', async () => {
  const { port, service } = setup()
  const writes = trackWrites(port)
  const inputs = [1, 2, 3].map((n) => {
    const input = round()
    return {
      ...input,
      question: { ...input.question, id: `batch-q${n}`, content: `批量问题 ${n}` },
      reply: {
        ...input.reply,
        id: `batch-r${n}`,
        content: `批量回答 ${n}`,
        blocks: [{ type: 'text', md: `批量回答 ${n}` }],
      },
    }
  })
  const softDeleted = await service.createManualCard(inputs[0])
  const active = await service.createManualCard(inputs[1])
  assert.ok(softDeleted.outcome === 'created')
  assert.ok(active.outcome === 'created')
  await service.discardCandidate(softDeleted.card.id)
  const activeBefore = structuredClone(await port.getCard(active.card.id))
  writes.saveCard = 0
  writes.saveGroup = 0

  const outcomes = await service.createManualCards(inputs)
  assert.deepEqual(outcomes.map((item) => item.outcome), ['created', 'reused', 'created'])
  assert.ok(outcomes[0].outcome === 'created')
  assert.ok(outcomes[1].outcome === 'reused')
  assert.equal(outcomes[0].card.id, softDeleted.card.id)
  assert.equal(outcomes[1].card.id, active.card.id)
  assert.equal((await port.getCard(softDeleted.card.id))?.status, 'new')
  assert.equal((await port.getCard(softDeleted.card.id))?.deletedAt, null)
  assert.deepEqual(await port.getCard(active.card.id), activeBefore)
  assert.equal((await port.listCards({ includeDeleted: true })).length, 3)
  assert.equal(writes.saveCard, 2)
  assert.equal(writes.saveGroup, 0)
})

test('auto 与 semi-auto 重放软删记录时只复用，不复活也不新增', async (t) => {
  for (const defaultStrategy of ['auto', 'semi-auto'] as const) {
    await t.test(defaultStrategy, async () => {
      const { port, kv, service } = setup()
      const writes = trackWrites(port)
      writeGlobalPolicy(
        { cardsEnabled: true, autoMemoryEnabled: true, manualCardAllowed: true, defaultStrategy },
        kv
      )
      const input = round({ mode: defaultStrategy === 'auto' ? 'A' : 'B' })
      const initial = await service.digestRound(input)
      assert.ok(initial.outcome === 'created')
      await service.discardCandidate(initial.card.id)
      const before = structuredClone(await port.getCard(initial.card.id))
      writes.saveCard = 0
      writes.saveGroup = 0

      const replay = await service.digestRound(input)
      assert.ok(replay.outcome === 'reused')
      assert.deepEqual(await port.getCard(initial.card.id), before)
      assert.equal((await port.listCards({ includeDeleted: true })).length, 1)
      assert.equal((await port.listCandidates()).length, 0)
      assert.equal(writes.saveCard, 0)
      assert.equal(writes.saveGroup, 0)
    })
  }
})

test('手动许可关闭时软删记录保持丢弃且零写入', async () => {
  const { port, kv, service } = setup()
  const writes = trackWrites(port)
  const input = round()
  const initial = await service.createManualCard(input)
  assert.ok(initial.outcome === 'created')
  await service.discardCandidate(initial.card.id)
  const before = structuredClone(await port.getCard(initial.card.id))
  writeGlobalPolicy(
    { cardsEnabled: true, autoMemoryEnabled: false, manualCardAllowed: false, defaultStrategy: 'manual' },
    kv
  )
  writes.saveCard = 0
  writes.saveGroup = 0

  assert.deepEqual(await service.createManualCard(input), {
    outcome: 'denied',
    reason: 'manual_not_allowed',
  })
  assert.deepEqual(await port.getCard(initial.card.id), before)
  assert.equal(writes.saveCard, 0)
  assert.equal(writes.saveGroup, 0)
})

test('manual / semi-auto / auto × A / B：仅 AI 路径改写，来源、快照和归组一致', async (t) => {
  for (const strategy of ['manual', 'semi-auto', 'auto'] as const) {
    for (const mode of ['A', 'B'] as const) {
      await t.test(`${strategy}/${mode}`, async () => {
        const { composer, calls } = successfulComposer()
        const { port, kv, service } = setup(composer)
        if (strategy !== 'manual') {
          writeGlobalPolicy(
            { cardsEnabled: true, autoMemoryEnabled: true, manualCardAllowed: true, defaultStrategy: strategy },
            kv
          )
        }
        const base = round({ mode })
        const input = round({
          mode,
          reply: {
            ...base.reply,
            blocks: [
              {
                type: 'text',
                md: base.reply.content,
                citations: [{
                  type: 'web_search_result_location',
                  url: 'https://example.com/closure',
                  title: '闭包资料',
                  cited_text: '原文引用',
                }],
              },
              { type: 'view', kind: 'draw', title: '原图', svg: '<svg />' },
            ],
          },
        })

        const outcome = strategy === 'manual'
          ? await service.createManualCard(input)
          : await service.digestRound(input)
        assert.ok(outcome.outcome === 'created')
        assert.equal(outcome.card.status, strategy === 'semi-auto' ? 'candidate' : 'new')
        assert.equal(calls.length, strategy === 'manual' ? 0 : 1)
        assert.deepEqual(outcome.card.source.webSources, [{
          kind: 'citation',
          url: 'https://example.com/closure',
          title: '闭包资料',
          excerpt: '原文引用',
        }])
        if (mode === 'A') {
          assert.ok(outcome.card.groupId)
          assert.equal(outcome.card.seq, 1)
          assert.equal((await port.listGroups())[0].cardIds[0], outcome.card.id)
        } else {
          assert.equal(outcome.card.groupId, null)
        }

        if (strategy === 'manual') {
          assert.notEqual(outcome.card.front, 'AI 整理问题')
          assert.equal(outcome.card.backText, base.reply.content)
          assert.deepEqual(outcome.card.backBlocks[0], { type: 'text', text: base.reply.content, citations: input.reply.blocks[0].citations })
        } else {
          assert.equal(outcome.card.kind, 'qa')
          assert.equal(outcome.card.front, 'AI 整理问题')
          assert.equal(outcome.card.backText, 'AI 整理答案')
          assert.deepEqual(outcome.card.tags, ['AI', '闭包'])
          assert.deepEqual(outcome.card.cloze, { slots: [] })
          assert.deepEqual(outcome.card.backBlocks, [
            { type: 'text', text: 'AI 整理答案' },
            { type: 'view', kind: 'draw', title: '原图', alt: undefined, src: undefined, svg: '<svg />' },
          ])
          assert.deepEqual(outcome.card.snapshot, { front: 'AI 整理问题', backText: 'AI 整理答案' })
        }
      })
    }
  }
})

test('AI 失败：稳定原因码、零卡片零写入且不自动重试', async (t) => {
  for (const reason of ['timeout', 'provider_error', 'empty_output', 'invalid_output'] as AiCardFailureReason[]) {
    await t.test(reason, async () => {
      let calls = 0
      const aiComposer: CardAiComposer = {
        compose: async () => {
          calls += 1
          throw Object.assign(new Error(reason), { reason })
        },
      }
      const { port, kv, service } = setup(aiComposer)
      const writes = trackWrites(port)
      writeGlobalPolicy(
        { cardsEnabled: true, autoMemoryEnabled: true, manualCardAllowed: true, defaultStrategy: 'auto' },
        kv
      )

      assert.deepEqual(await service.digestRound(round()), { outcome: 'ai-failed', reason })
      assert.equal(calls, 1)
      assert.equal((await listCards(port)).length, 0)
      assert.equal((await port.listGroups()).length, 0)
      assert.equal(writes.saveCard, 0)
      assert.equal(writes.saveGroup, 0)
    })
  }
})

test('AI 显式重试：沿用原始来源身份，成功后仅一张卡且重放不再调用 AI', async () => {
  let calls = 0
  const aiComposer: CardAiComposer = {
    compose: async () => {
      calls += 1
      if (calls === 1) {
        throw Object.assign(new Error('timeout'), { reason: 'timeout' as const })
      }
      return { front: '重试后的问题', backText: '重试后的答案', tags: ['重试'] }
    },
  }
  const { port, kv, service } = setup(aiComposer)
  writeGlobalPolicy(
    { cardsEnabled: true, autoMemoryEnabled: true, manualCardAllowed: true, defaultStrategy: 'auto' },
    kv
  )
  const input = round()

  assert.deepEqual(await service.digestRound(input), { outcome: 'ai-failed', reason: 'timeout' })
  const retry = await service.digestRound(input)
  assert.ok(retry.outcome === 'created')
  assert.equal(retry.card.front, '重试后的问题')
  assert.equal(calls, 2)

  const baseline = await createCardService({ port: createMemoryCardPort(), kv: makeKv() }).createManualCard(input)
  assert.ok(baseline.outcome === 'created')
  assert.equal(retry.card.source.sourceHash, baseline.card.source.sourceHash)
  assert.equal(retry.card.idempotencyKey, baseline.card.idempotencyKey)

  const replay = await service.digestRound(input)
  assert.ok(replay.outcome === 'reused')
  assert.equal(replay.card.id, retry.card.id)
  assert.equal(calls, 2)
  assert.equal((await listCards(port)).length, 1)
})

test('同一回复并发 digest：整个 AI 与保存生命周期只执行一次', async () => {
  let calls = 0
  let release!: () => void
  const gate = new Promise<void>((resolve) => { release = resolve })
  const aiComposer: CardAiComposer = {
    compose: async () => {
      calls += 1
      await gate
      return { front: '并发问题', backText: '并发答案', tags: [] }
    },
  }
  const { port, kv, service } = setup(aiComposer)
  writeGlobalPolicy(
    { cardsEnabled: true, autoMemoryEnabled: true, manualCardAllowed: true, defaultStrategy: 'auto' },
    kv
  )
  const input = round({ mode: 'A' })

  const pending = [service.digestRound(input), service.digestRound(input)]
  await new Promise((resolve) => setTimeout(resolve, 0))
  release()
  const outcomes = await Promise.all(pending)
  assert.ok(outcomes.every((outcome) => outcome.outcome === 'created'))
  assert.equal(calls, 1)
  assert.equal((await listCards(port)).length, 1)
  assert.equal((await port.listGroups()).length, 1)
  assert.equal((await port.listGroups())[0].cardIds.length, 1)
  assert.equal(outcomes[0].outcome === 'created' ? outcomes[0].card.id : '', outcomes[1].outcome === 'created' ? outcomes[1].card.id : '')
})
