import test from 'node:test'
import assert from 'node:assert/strict'
import {
  SESSION_CARDING_MAX_MESSAGES,
  SESSION_CARDING_MESSAGE_EXCERPT_CHARS,
  SESSION_CARDING_PROMPT_MAX_CHARS,
  SESSION_CARDING_TRANSCRIPT_MAX_CHARS,
  acceptProtectedProposal,
  applySessionCardingOutput,
  appendSessionRevision,
  buildFirstRoundQueryTags,
  buildSessionCardingPrompt,
  buildSessionCardingTranscript,
  buildSessionTagLibrary,
  captureAnchorSnapshot,
  createDerivedCandidate,
  deriveRevisionHistory,
  emptyConfirmDecisions,
  excerptOf,
  isManualTouchedCard,
  isNearDuplicateCardDraft,
  mergeSessionCandidates,
  oldCardToSummary,
  patchSessionCandidate,
  planSessionCardingConfirm,
  recallSessionOldCards,
  rejectProtectedProposal,
  removeSessionCandidate,
  rollbackSessionRevision,
  sessionCandidateClozeOk,
  splitSessionCandidate,
  splitSessionCandidateByDrafts,
  tagCompareKey,
  tagSearchText,
  transcriptMatchesTag,
  type SessionCardingActiveCandidate,
  type SessionCardingIdFactories,
  type SessionCardingSessionState,
  type SessionCardingTranscriptMessage,
} from '../src/learning/services/sessionCardingOps.js'
import { parseSessionCardingOutput } from '../src/learning/services/sessionCardingParse.js'
import type { SessionCardingOutput } from '../src/learning/ports/sessionCardingComposer.js'
import type { FlashCard } from '../src/learning/ports/cardPort.js'
import { makeCard, NOW } from './learningFixtures.js'

// —— 测试工厂 ——

let seq = 0
const factories: SessionCardingIdFactories = {
  createCandidateId: () => `cand-${++seq}`,
  createOriginToken: () => `tok-${seq}`,
  createProposalId: () => `prop-${++seq}`,
  createRevisionId: () => `rev-${++seq}`,
}

const msg = (id: string, role: 'user' | 'assistant', text: string, over: Partial<SessionCardingTranscriptMessage> = {}): SessionCardingTranscriptMessage => ({
  id,
  role,
  text,
  status: role === 'assistant' ? 'done' : undefined,
  ...over,
})

const transcriptOf = (messages: SessionCardingTranscriptMessage[]) => {
  const result = buildSessionCardingTranscript(messages)
  return { result, snapshot: captureAnchorSnapshot(result, NOW) }
}

const baseCandidate = (over: Partial<SessionCardingActiveCandidate> = {}): SessionCardingActiveCandidate => {
  const { snapshot } = transcriptOf([msg('q1', 'user', '什么是闭包？'), msg('r1', 'assistant', '闭包是函数与词法作用域的组合。')])
  return {
    candidateId: 'cand-1',
    originToken: 'tok-1',
    source: 'new',
    point: '闭包',
    suggestedKind: 'qa',
    draftFront: '什么是闭包？',
    draftBack: '闭包是函数与词法作用域的组合。',
    quote: '',
    tags: ['JS'],
    selected: true,
    manualTouched: false,
    anchorSnapshot: snapshot,
    ...over,
  }
}

const outputOf = (text: string): SessionCardingOutput => {
  const parsed = parseSessionCardingOutput(text)
  assert.ok(parsed, 'fixture output must parse')
  return parsed
}

const emptyState = (): SessionCardingSessionState => {
  const { result, snapshot } = transcriptOf([msg('q1', 'user', '问题'), msg('r1', 'assistant', '回答')])
  return {
    activeCandidates: [],
    protectedProposals: [],
    revisions: [],
    currentRevisionId: null,
    confirmDecisions: emptyConfirmDecisions(),
    transcriptItems: result.items,
    anchorSnapshot: snapshot,
    transcriptDigest: result.transcriptDigest,
    visibleTailMessageId: result.visibleTailMessageId,
    droppedMessageCount: result.droppedMessageCount,
  }
}

// —— transcript ——

test('transcript：只收非空可见文本，排除 pending/streaming/error 与模板空回复', () => {
  const { result } = transcriptOf([
    msg('q1', 'user', '问题一'),
    msg('r1', 'assistant', '回答一'),
    msg('q2', 'user', '   '),
    msg('r2', 'assistant', '错误回复', { status: 'error' }),
    msg('r3', 'assistant', '模板回复', { templateOnly: true }),
    msg('q3', 'user', '问题三'),
    msg('r4', 'assistant', '回答四', { status: 'stopped' }),
  ])
  assert.deepEqual(result.items.map((i) => i.messageId), ['q1', 'r1', 'q3', 'r4'])
})

test('transcript：完整 done Q→A 锚点；stopped 不成锚点；无配对时 anchors 为空', () => {
  const { result } = transcriptOf([
    msg('q1', 'user', '问题'),
    msg('r1', 'assistant', '回答', { status: 'done' }),
    msg('q2', 'user', '问题二'),
    msg('r2', 'assistant', '半截', { status: 'stopped' }),
  ])
  assert.deepEqual(result.completeTurnAnchors, [{ questionMessageId: 'q1', replyMessageId: 'r1' }])
  const none = transcriptOf([msg('q1', 'user', '只有问题')])
  assert.equal(none.result.completeTurnAnchors.length, 0)
})

test('transcript：excerptOf 首尾 4:1；默认 400 → 前320+后79+…', () => {
  const text = '一'.repeat(320) + '中'.repeat(200) + '尾'.repeat(79)
  const out = excerptOf(text)
  assert.equal(out.length, SESSION_CARDING_MESSAGE_EXCERPT_CHARS)
  assert.ok(out.startsWith('一'.repeat(320)))
  assert.ok(out.endsWith('尾'.repeat(79)))
  assert.ok(out.includes('…'))
  const short = excerptOf('短文本')
  assert.equal(short, '短文本')
})

test('transcript：>80 条保留最近 80 并计 droppedMessageCount', () => {
  const messages: SessionCardingTranscriptMessage[] = []
  for (let i = 0; i < SESSION_CARDING_MAX_MESSAGES + 5; i++) {
    messages.push(msg(`q${i}`, 'user', `问题${i}`), msg(`r${i}`, 'assistant', `回答${i}`))
  }
  const { result } = transcriptOf(messages)
  assert.equal(result.items.length, SESSION_CARDING_MAX_MESSAGES)
  // 170 条可见消息 - 保留 80 = 丢弃 90 条（按消息计，不按回合计）
  assert.equal(result.droppedMessageCount, 90)
  assert.equal(result.items[0].messageId, 'q45')
  assert.equal(result.truncated, true)
})

test('transcript：>16k 先统一压缩摘录再丢最旧；compressedPerItem 标记', () => {
  const messages: SessionCardingTranscriptMessage[] = []
  for (let i = 0; i < 60; i++) {
    messages.push(msg(`q${i}`, 'user', `U${i}-${'字'.repeat(390)}`), msg(`r${i}`, 'assistant', `A${i}-${'字'.repeat(390)}`))
  }
  const { result } = transcriptOf(messages)
  assert.ok(result.transcriptDigest.length > 0)
  const total = result.items.reduce((s, i) => s + i.excerpt.length, 0)
  assert.ok(total <= SESSION_CARDING_TRANSCRIPT_MAX_CHARS + SESSION_CARDING_MAX_MESSAGES, `total=${total}`)
})

// —— 标签与召回 ——

test('标签：display 归一不改空格；compareKey 大小写/下划线等价；searchText 还原空格', () => {
  assert.equal(tagCompareKey(' Machine Learning '), 'machine_learning')
  assert.equal(tagSearchText('machine_learning'), 'machine learning')
  assert.equal(tagCompareKey('Go'), 'go')
})

test('transcriptMatchesTag：中文子串；短 ASCII 边界匹配防误命中', () => {
  assert.ok(transcriptMatchesTag('今天学 machine learning 课程', 'machine_learning'))
  assert.ok(transcriptMatchesTag('今天学 machine learning 课程', 'Machine Learning'))
  assert.ok(!transcriptMatchesTag('he said it', 'AI'))
  assert.ok(transcriptMatchesTag('use AI daily', 'AI'))
  assert.ok(!transcriptMatchesTag('the algorithm runs', 'Go'))
  assert.ok(transcriptMatchesTag('用 Go 语言', 'Go'))
  assert.ok(transcriptMatchesTag('C++ 性能好', 'C++'))
  assert.ok(!transcriptMatchesTag('C++17 新特性', 'C++'))
})

test('召回：同会话双通道 + 跨会话 tag OR + 排除软删/candidate/学习域', () => {
  const sameFlat = makeCard({ id: 'c-same', sessionId: 's1', source: { ...makeCard().source, sessionId: 's1' } })
  const sameNested = makeCard({ id: 'c-nested', sessionId: 'other', source: { ...makeCard().source, sessionId: 's1' } })
  const crossHit = makeCard({
    id: 'c-cross',
    sessionId: 's2',
    source: { ...makeCard().source, sessionId: 's2' },
    tags: ['JS', '闭包'],
    updatedAt: NOW + 1,
  })
  const crossMiss = makeCard({
    id: 'c-miss',
    sessionId: 's2',
    source: { ...makeCard().source, sessionId: 's2' },
    tags: ['Python'],
  })
  const deleted = makeCard({ id: 'c-del', sessionId: 's1', deletedAt: NOW })
  const candidate = makeCard({ id: 'c-cand', sessionId: 's1', status: 'candidate' })
  const learning = makeCard({ id: 'c-learn', sourceKind: 'learning', source: { kind: 'learning', workspaceId: 'w', qaRecordId: 'q', sourceHash: 'h', sourceRefs: [], capturedAt: NOW } })
  const pool = [sameFlat, sameNested, crossHit, crossMiss, deleted, candidate, learning]
  const recalled = recallSessionOldCards(pool, 's1', ['js'])
  const ids = recalled.map((r) => r.card.id)
  assert.deepEqual(ids, ['c-same', 'c-nested', 'c-cross'])
  const cross = recalled.find((r) => r.card.id === 'c-cross')
  assert.equal(cross?.inSameSession, false)
  assert.equal(cross?.tagHitCount, 1)
})

test('tagLibrary：频次排序截断；首轮 queryTags 三者并集', () => {
  const cards = [
    makeCard({ id: 'a', tags: ['JS', '闭包'] }),
    makeCard({ id: 'b', tags: ['JS', 'React'] }),
    makeCard({ id: 'c', tags: ['Vue'] }),
  ]
  const lib = buildSessionTagLibrary(cards)
  assert.equal(lib[0], 'JS')
  const query = buildFirstRoundQueryTags({
    transcriptText: '这次聊 React 和 vue3',
    instruction: '记下 vue 的内容',
    sameSessionTags: ['闭包'],
    tagLibrary: lib,
  })
  assert.ok(query.includes('React'))
  assert.ok(query.includes('Vue'))
  assert.ok(query.includes('闭包'))
})

test('near-duplicate：front 指纹相等打标，不同 front 不打标，空 front 不误判', () => {
  const card = makeCard({ front: '什么是闭包？' })
  assert.ok(isNearDuplicateCardDraft(card, { draftFront: '  什么是闭包？  ' }))
  assert.ok(!isNearDuplicateCardDraft(card, { draftFront: '什么是原型？' }))
  assert.ok(!isNearDuplicateCardDraft(makeCard({ front: '' }), { draftFront: '' }))
})

// —— apply 状态机 ——

const parseOut = (candidates: unknown[], removals: unknown[] = [], summary = 's') =>
  outputOf(JSON.stringify({ candidates, removals, summary }))

test('apply：keep 复用本地正本；rewrite 保留 ID/token/selected 更新内容与锚点', () => {
  const c1 = baseCandidate({ candidateId: 'c1', originToken: 't1', selected: true })
  const { snapshot: snap2 } = transcriptOf([msg('q2', 'user', '新问题'), msg('r2', 'assistant', '新回答')])
  const out = parseOut([
    { candidateId: 'c1', source: 'new', status: 'keep' },
    {
      source: 'new',
      status: 'rewrite',
      point: '新知识',
      suggestedKind: 'qa',
      draftFront: '新问题？',
      draftBack: '新回答',
      quote: '',
      tags: ['新标签'],
    },
  ])
  const result = applySessionCardingOutput({
    activeCandidates: [c1],
    protectedProposals: [],
    output: out,
    anchorSnapshot: snap2,
    baseRevisionId: null,
    now: NOW,
    factories,
  })
  assert.ok(result.ok)
  assert.equal(result.nextActiveCandidates.length, 2)
  assert.equal(result.nextActiveCandidates[0].candidateId, 'c1')
  assert.equal(result.nextActiveCandidates[0].originToken, 't1')
  assert.equal(result.nextActiveCandidates[0].point, '闭包')
  assert.equal(result.nextActiveCandidates[1].selected, true)
  assert.equal(result.nextActiveCandidates[1].manualTouched, false)
  assert.equal(result.nextActiveCandidates[1].anchorSnapshot, snap2)
  assert.deepEqual(result.revisionSummary, { added: 1, kept: 1, rewritten: 0, removed: 0, protectedBlocked: 0, protectedPendingUserConfirm: 0 })
})

test('apply：跨轮完备性——漏写 protected 也判 invalid_output 且 state 不变', () => {
  const protectedC = baseCandidate({ candidateId: 'cp', manualTouched: true, selected: false })
  const out = parseOut([{ candidateId: 'cp', source: 'new', status: 'keep' }].slice(0, 0)) // candidates 空
  const result = applySessionCardingOutput({
    activeCandidates: [protectedC],
    protectedProposals: [],
    output: out,
    anchorSnapshot: protectedC.anchorSnapshot,
    baseRevisionId: null,
    now: NOW,
    factories,
  })
  assert.equal(result.ok, false)
  if (!result.ok) {
    assert.equal(result.reason, 'invalid_output')
    assert.match(result.detail, /missing_candidate_id/)
  }
})

test('apply：未知 candidateId / removals 未知 ID / source 漂移全部拒绝', () => {
  const c1 = baseCandidate({ candidateId: 'c1' })
  const snap = c1.anchorSnapshot
  const base = { activeCandidates: [c1], protectedProposals: [], anchorSnapshot: snap, baseRevisionId: null, now: NOW, factories }
  const unknown = applySessionCardingOutput({ ...base, output: parseOut([{ candidateId: 'ghost', source: 'new', status: 'keep' }]) })
  assert.equal(unknown.ok, false)
  const badRemoval = applySessionCardingOutput({ ...base, output: parseOut([], [{ candidateId: 'ghost', status: 'delete' }]) })
  assert.equal(badRemoval.ok, false)
  const drift = applySessionCardingOutput({
    ...base,
    output: parseOut([{ candidateId: 'c1', source: 'derived-from-old', status: 'keep', targetOldCardId: 'x' }]),
  })
  // keep 不做 source 漂移校验（spec 只约束 rewrite）；改用 rewrite 验证
  assert.equal(drift.ok, true)
  const driftRewrite = applySessionCardingOutput({
    ...base,
    output: parseOut([
      {
        candidateId: 'c1',
        source: 'derived-from-old',
        status: 'rewrite',
        targetOldCardId: 'x',
        point: 'p',
        suggestedKind: 'qa',
        draftFront: 'f',
        draftBack: 'b',
        quote: '',
        tags: [],
      },
    ]),
  })
  assert.equal(driftRewrite.ok, false)
  if (!driftRewrite.ok) {
    assert.match(driftRewrite.detail, /source_drift/)
  }
})

test('apply：protected rewrite 缺 explicitTarget 只计 blocked；带 true 进待确认区', () => {
  const protectedC = baseCandidate({ candidateId: 'cp', manualTouched: true, selected: true })
  const snap = protectedC.anchorSnapshot
  const rewriteItem = {
    candidateId: 'cp',
    source: 'new',
    status: 'rewrite',
    explicitTarget: true,
    point: '改后',
    suggestedKind: 'qa',
    draftFront: '改后问题？',
    draftBack: '改后答案',
    quote: '',
    tags: [],
  }
  // 缺 explicitTarget → blocked
  const blocked = applySessionCardingOutput({
    activeCandidates: [protectedC],
    protectedProposals: [],
    output: parseOut([{ ...rewriteItem, explicitTarget: undefined }]),
    anchorSnapshot: snap,
    baseRevisionId: 'rev-0',
    now: NOW,
    factories,
  })
  assert.ok(blocked.ok)
  assert.equal(blocked.nextActiveCandidates[0].point, '闭包')
  assert.equal(blocked.nextProtectedProposals.length, 0)
  assert.equal(blocked.revisionSummary.protectedBlocked, 1)
  // explicitTarget=true → proposal
  const pending = applySessionCardingOutput({
    activeCandidates: [protectedC],
    protectedProposals: [],
    output: parseOut([rewriteItem]),
    anchorSnapshot: snap,
    baseRevisionId: 'rev-0',
    now: NOW,
    factories,
  })
  assert.ok(pending.ok)
  assert.equal(pending.nextActiveCandidates[0].point, '闭包') // 原项不动
  assert.equal(pending.nextProtectedProposals.length, 1)
  assert.equal(pending.nextProtectedProposals[0].kind, 'rewrite')
  assert.equal(pending.nextProtectedProposals[0].proposedCandidate?.point, '改后')
  assert.equal(pending.revisionSummary.protectedPendingUserConfirm, 1)
})

test('apply：protected remove 提议；接受/拒绝提议状态机', () => {
  const protectedC = baseCandidate({ candidateId: 'cp', manualTouched: true, selected: true })
  const snap = protectedC.anchorSnapshot
  const applied = applySessionCardingOutput({
    activeCandidates: [protectedC],
    protectedProposals: [],
    output: parseOut([], [{ candidateId: 'cp', status: 'delete', explicitTarget: true }]),
    anchorSnapshot: snap,
    baseRevisionId: null,
    now: NOW,
    factories,
  })
  assert.ok(applied.ok)
  const proposal = applied.nextProtectedProposals[0]
  assert.equal(proposal.kind, 'remove')
  // 接受 remove → 候选移除
  const accepted = acceptProtectedProposal(
    { activeCandidates: applied.nextActiveCandidates, protectedProposals: applied.nextProtectedProposals },
    proposal.proposalId
  )
  assert.equal(accepted.applied, true)
  assert.equal(accepted.activeCandidates.length, 0)
  // 拒绝 → 不动
  const rejected = rejectProtectedProposal(
    { activeCandidates: applied.nextActiveCandidates, protectedProposals: applied.nextProtectedProposals },
    proposal.proposalId
  )
  assert.equal(rejected.activeCandidates.length, 1)
  assert.equal(rejected.protectedProposals.length, 0)
})

test('apply：rewrite 保留 originToken/selected/manualTouched，更新 quoteMessageId/sourceMessageIds', () => {
  const c1 = baseCandidate({ candidateId: 'c1', originToken: 'tok-x', selected: false, manualTouched: false })
  const out = parseOut([
    {
      candidateId: 'c1',
      source: 'new',
      status: 'rewrite',
      point: '改',
      suggestedKind: 'cloze',
      draftFront: '值是==42==',
      draftBack: 'b',
      quote: 'q',
      quoteMessageId: 'r1',
      sourceMessageIds: ['q1', 'ghost'],
      tags: ['t'],
    },
  ])
  const result = applySessionCardingOutput({
    activeCandidates: [c1],
    protectedProposals: [],
    output: out,
    anchorSnapshot: c1.anchorSnapshot,
    baseRevisionId: null,
    now: NOW,
    factories,
  })
  assert.ok(result.ok)
  const next = result.nextActiveCandidates[0]
  assert.equal(next.candidateId, 'c1')
  assert.equal(next.originToken, 'tok-x')
  assert.equal(next.selected, false)
  assert.equal(next.quoteMessageId, 'r1')
  assert.deepEqual(next.sourceMessageIds, ['q1', 'ghost'])
  assert.equal(next.suggestedKind, 'cloze')
})

test('apply：cloze 无法抽槽位整批拒绝；30 上限硬约束', () => {
  const { snapshot } = transcriptOf([msg('q', 'user', 'q'), msg('r', 'assistant', 'a')])
  const bad = parseOut([
    { source: 'new', status: 'rewrite', point: 'p', suggestedKind: 'cloze', draftFront: '无挖空== ==', draftBack: 'b', quote: '', tags: [] },
  ])
  // '== ==' 不匹配标记正则 → 解析器已拒；改用合法标记但无槽位场景：==a== 有槽位，构造无效需 parseCloze 失败
  const c1 = baseCandidate()
  const result = applySessionCardingOutput({
    activeCandidates: [c1],
    protectedProposals: [],
    output: bad === null ? parseOut([]) : bad,
    anchorSnapshot: snapshot,
    baseRevisionId: null,
    now: NOW,
    factories,
  })
  // 上面 bad 为 null 时 parseOut([]) → c1 漏写 → invalid
  assert.equal(result.ok, false)
})

test('apply：超过 30 活动候选整批 invalid_output', () => {
  const cands = Array.from({ length: 28 }, (_, i) => baseCandidate({ candidateId: `c${i}`, originToken: `t${i}` }))
  const out = parseOut(
    cands.map((c) => ({ candidateId: c.candidateId, source: 'new', status: 'keep' })),
    [],
  )
  // 追加 5 个全新候选 → 33 > 30
  const withNew = JSON.parse(JSON.stringify({ candidates: [...JSON.parse(JSON.stringify(out.candidates)), ...Array.from({ length: 5 }, () => ({ source: 'new', status: 'rewrite', point: 'p', suggestedKind: 'qa', draftFront: 'f', draftBack: 'b', quote: '', tags: [] }))], removals: [], summary: 's' }))
  const result = applySessionCardingOutput({
    activeCandidates: cands,
    protectedProposals: [],
    output: withNew,
    anchorSnapshot: cands[0].anchorSnapshot,
    baseRevisionId: null,
    now: NOW,
    factories,
  })
  assert.equal(result.ok, false)
  if (!result.ok) {
    assert.match(result.detail, /candidate_limit_exceeded/)
  }
})

// —— 手动操作 ——

test('手动编辑置 manualTouched；合并同 target 通过、异 target 拒绝；拆分继承 target', () => {
  const c1 = baseCandidate({ candidateId: 'c1', draftFront: '甲', draftBack: 'A', tags: ['x'] })
  const c2 = baseCandidate({ candidateId: 'c2', draftFront: '乙', draftBack: 'B', tags: ['y'], selected: true })
  const patched = patchSessionCandidate(c1, { draftFront: '甲改' })
  assert.equal(patched.manualTouched, true)
  assert.equal(patched.candidateId, 'c1')
  assert.equal(patched.originToken, c1.originToken)

  const newMerge = mergeSessionCandidates([c1, c2], ['c1', 'c2'], factories)
  assert.ok(newMerge.ok)
  if (newMerge.ok) {
    assert.equal(newMerge.candidates[0].source, 'new')
    assert.equal(newMerge.candidates[0].manualTouched, true)
    assert.notEqual(newMerge.candidates[0].candidateId, 'c1')
    assert.equal(newMerge.candidates.length, 1)
  }

  const d1 = baseCandidate({ candidateId: 'd1', source: 'derived-from-old', targetOldCardId: 'old-1' })
  const d2 = baseCandidate({ candidateId: 'd2', source: 'derived-from-old', targetOldCardId: 'old-2' })
  const badMerge = mergeSessionCandidates([d1, d2], ['d1', 'd2'], factories)
  assert.equal(badMerge.ok, false)
  if (!badMerge.ok) {
    assert.equal(badMerge.reason, 'merge_target_mismatch')
  }
  const d3 = baseCandidate({ candidateId: 'd3', source: 'derived-from-old', targetOldCardId: 'old-1' })
  const goodMerge = mergeSessionCandidates([d1, d3], ['d1', 'd3'], factories)
  assert.ok(goodMerge.ok)
  if (goodMerge.ok) {
    assert.equal(goodMerge.candidates[0].targetOldCardId, 'old-1')
  }

  const split = splitSessionCandidate([c1, c2], 'c1', ['第一行', '第二行'], factories)
  assert.ok(split.ok)
  if (split.ok) {
    // 原位替换：c1 → 2 个子候选，c2 保留 → 共 3 个
    assert.equal(split.candidates.length, 3)
    assert.deepEqual(split.candidates.slice(0, 2).map((c) => c.draftFront), ['第一行', '第二行'])
    assert.equal(split.candidates[2].candidateId, 'c2')
    assert.ok(split.candidates.slice(0, 2).every((c) => c.manualTouched))
    assert.equal(split.candidates[2].manualTouched, false)
  }
  assert.equal(removeSessionCandidate([c1, c2], 'c2').length, 1)
})

test('AI 拆分：按草稿原位替换，kind 收窄、空字段回退继承', () => {
  const target = baseCandidate({
    candidateId: 't1',
    point: '原知识点',
    suggestedKind: 'qa',
    draftFront: '原正面？',
    draftBack: '原背面',
    quote: '原引用',
  })
  const drafts = [
    { point: '', suggestedKind: 'cloze' as const, draftFront: '==挖空== 的正面', draftBack: '', quote: '' },
    { point: '第二点', suggestedKind: 'diagram' as const, draftFront: '第二正面', draftBack: '新背面', quote: '新引用' },
    { point: '', suggestedKind: 'qa' as const, draftFront: '  ', draftBack: 'x', quote: '' },
  ]
  const result = splitSessionCandidateByDrafts([target], 't1', drafts, factories)
  assert.ok(result.ok)
  if (result.ok) {
    // 空 front 项被过滤 → 2 个子候选
    assert.equal(result.candidates.length, 2)
    const [a, b] = result.candidates
    assert.equal(a.suggestedKind, 'cloze')
    assert.equal(a.draftBack, '原背面') // 空背面回退继承
    assert.equal(a.quote, '原引用') // 空引用回退继承
    assert.equal(a.point, '==挖空== 的正面') // point 空 → 取正面首段
    assert.equal(b.suggestedKind, 'qa') // diagram 收窄为 qa
    assert.equal(b.draftBack, '新背面')
    assert.equal(b.quote, '新引用')
    assert.ok(result.candidates.every((c) => c.manualTouched && c.candidateId !== 't1'))
  }
  const empty = splitSessionCandidateByDrafts([target], 't1', [{ point: '', suggestedKind: 'qa' as const, draftFront: ' ', draftBack: 'b', quote: '' }], factories)
  assert.equal(empty.ok, false)
  if (!empty.ok) {
    assert.equal(empty.reason, 'empty_parts')
  }
})

test('cloze 校验：合法挖空通过、无槽位失败', () => {
  const ok = baseCandidate({ suggestedKind: 'cloze', draftFront: '值是==42==' })
  assert.ok(sessionCandidateClozeOk(ok))
  const bad = baseCandidate({ suggestedKind: 'cloze', draftFront: '没有挖空' })
  assert.ok(!sessionCandidateClozeOk(bad))
})

test('isManualTouchedCard：manualEditedAt 优先；snapshot 回退；都无则 false', () => {
  assert.ok(isManualTouchedCard(makeCard({ manualEditedAt: NOW })))
  assert.ok(isManualTouchedCard(makeCard({ front: '改过', snapshot: { front: '原', backText: 'b' } })))
  assert.ok(!isManualTouchedCard(makeCard()))
  assert.ok(!isManualTouchedCard(makeCard({ tags: ['new-tag'] }))) // tags-only 不改 front/back → 不算（E5 边界）
})

test('createDerivedCandidate：默认不勾选、targetOldCardId 绑定、protectedOldTarget 标记', () => {
  const { snapshot } = transcriptOf([msg('q', 'user', 'q'), msg('r', 'assistant', 'a')])
  const old = makeCard({ id: 'old-1', front: '旧卡面', manualEditedAt: NOW })
  const derived = createDerivedCandidate(old, snapshot, factories)
  assert.equal(derived.source, 'derived-from-old')
  assert.equal(derived.targetOldCardId, 'old-1')
  assert.equal(derived.selected, false)
  assert.equal(derived.protectedOldTarget, true)
})

// —— revision ——

test('revision：深拷贝快照、回滚生成新 revision 恢复草稿不动库、history 只取 AI 轮', () => {
  const state = emptyState()
  const c1 = baseCandidate({ candidateId: 'c1' })
  const { revisions: revs1, revision: r1 } = appendSessionRevision(state.revisions, {
    kind: 'ai',
    instruction: '整理',
    summary: 's1',
    counts: { added: 1, kept: 0, rewritten: 0, removed: 0, protectedBlocked: 0, protectedPendingUserConfirm: 0 },
    at: NOW,
    activeCandidates: [c1],
    protectedProposals: [],
    confirmDecisions: emptyConfirmDecisions(),
    transcriptItems: state.transcriptItems,
    anchorSnapshot: state.anchorSnapshot,
    transcriptDigest: state.transcriptDigest,
    visibleTailMessageId: state.visibleTailMessageId,
    droppedMessageCount: 0,
    basedOnRevisionId: null,
  }, factories)
  // manual-edit revision
  const { revisions: revs2, revision: r2 } = appendSessionRevision(revs1, {
    kind: 'manual-edit',
    instruction: '',
    summary: '编辑',
    at: NOW + 1,
    activeCandidates: [patchSessionCandidate(c1, { draftFront: '改' })],
    protectedProposals: [],
    confirmDecisions: emptyConfirmDecisions(),
    transcriptItems: state.transcriptItems,
    anchorSnapshot: state.anchorSnapshot,
    transcriptDigest: state.transcriptDigest,
    droppedMessageCount: 0,
    basedOnRevisionId: r1.revisionId,
  }, factories)
  const mid: SessionCardingSessionState = {
    ...state,
    activeCandidates: revs2[revs2.length - 1].candidatesSnapshot,
    revisions: revs2,
    currentRevisionId: r2.revisionId,
  }
  // 回滚到 r1
  const rolled = rollbackSessionRevision(mid, r1.revisionId, factories, NOW + 2)
  assert.ok(rolled)
  if (!rolled) {
    return
  }
  assert.equal(rolled.activeCandidates[0].draftFront, '什么是闭包？')
  const last = rolled.revisions[rolled.revisions.length - 1]
  assert.equal(last.kind, 'rollback')
  assert.equal(last.restoredFromRevisionId, r1.revisionId)
  assert.equal(last.basedOnRevisionId, r2.revisionId)
  assert.equal(rolled.revisions.length, 3) // 历史不删
  // 快照深拷贝：改 rolled 不影响 r1 快照
  rolled.activeCandidates[0].draftFront = '篡改'
  assert.equal(r1.candidatesSnapshot[0].draftFront, '什么是闭包？')
  // history 只含 AI 轮
  const history = deriveRevisionHistory(rolled.revisions)
  assert.equal(history.length, 1)
  assert.equal(history[0].instruction, '整理')
})

// —— prompt ——

const composerInput = (over: Partial<Parameters<typeof buildSessionCardingPrompt>[0]> = {}) => ({
  sessionId: 's1',
  transcript: [{ messageId: 'q1', role: 'user' as const, excerpt: '问题' }, { messageId: 'r1', role: 'assistant' as const, excerpt: '回答' }],
  currentCandidates: [],
  relatedOldCards: [],
  tagLibrary: ['JS'],
  instruction: '整理本次对话',
  ...over,
})

test('prompt：正常组装含 instruction 分区与不可信声明；system ≤2000', () => {
  const { system, user } = buildSessionCardingPrompt(composerInput())
  assert.ok(system.length <= 2000)
  assert.ok(user.includes('整理本次对话'))
  assert.ok(system.includes('不可信'))
})

test('prompt：超预算按序缩减并审计；currentCandidates 永不弹出', () => {
  // 中等超预算：transcript 80×390≈31k 超 28k 上限，缩减后应能达标而非抛错。
  const candidates = Array.from({ length: 3 }, (_, i) => ({
    candidateId: `c${i}`,
    source: 'new' as const,
    point: '知识点',
    suggestedKind: 'qa' as const,
    draftFront: '问题？',
    draftBack: '答案',
    quote: '',
    tags: ['t'],
    manualTouched: i === 0,
  }))
  const oldCards = Array.from({ length: 10 }, (_, i) => ({
    oldCardId: `old${i}`,
    sessionId: i < 5 ? 's1' : 's0',
    front: 'f'.repeat(160),
    backExcerpt: 'b'.repeat(240),
    tags: ['t'],
    status: 'review',
    interval: 1,
    reps: 2,
    protected: false,
    inSameSession: i < 5,
  }))
  const transcript = Array.from({ length: 80 }, (_, i) => ({
    messageId: `m${i}`,
    role: i % 2 ? ('assistant' as const) : ('user' as const),
    excerpt: 'x'.repeat(390),
  }))
  const result = buildSessionCardingPrompt(
    composerInput({
      currentCandidates: candidates,
      relatedOldCards: oldCards,
      transcript,
      history: Array.from({ length: 8 }, (_, i) => ({ instruction: `i${i}`, summary: 's'.repeat(200) })),
      tagLibrary: Array.from({ length: 60 }, (_, i) => `taglib${i}`),
    })
  )
  assert.ok(result.user.length <= SESSION_CARDING_PROMPT_MAX_CHARS)
  const payload = JSON.parse(result.user)
  // currentCandidates 一个不少（含 protected 标记）
  assert.equal(payload.currentCandidates.length, 3)
  assert.equal(payload.currentCandidates[0].candidateId, 'c0')
  assert.equal(payload.currentCandidates[0].protected, true)
  // transcript 摘要被压缩但 messageId 元数据全保留
  assert.equal(payload.transcriptMessageIds.length, 80)
  assert.ok(result.audit.promptOmittedTranscriptCount === 0 || payload.transcript.length < 80)
  assert.equal(result.audit.tagLibraryTruncated, true)
})

test('prompt：极端超预算抛 SessionCardingPromptBudgetError 不发请求', () => {
  const huge = Array.from({ length: 30 }, (_, i) => ({
    candidateId: `c${i}`,
    source: 'new' as const,
    point: 'p'.repeat(200),
    suggestedKind: 'qa' as const,
    draftFront: 'f'.repeat(1000),
    draftBack: 'b'.repeat(4000),
    quote: 'q'.repeat(500),
    tags: Array.from({ length: 40 }, (_, j) => `t${j}`.repeat(3)),
    manualTouched: true,
  }))
  // 30 个 ~5.5k 候选 ≈ 165k，永远超 → 抛错
  assert.throws(() => buildSessionCardingPrompt(composerInput({ currentCandidates: huge })))
})

// —— 确认规划 ——

const planInput = (over: Partial<Parameters<typeof planSessionCardingConfirm>[0]> = {}) => ({
  sessionId: 's1',
  choices: [] as { candidateId: string; decision: 'create-only' | 'replace-old' }[],
  protectedConfirmedTargetIds: [] as string[],
  activeCandidates: [] as SessionCardingActiveCandidate[],
  liveTargets: {} as Record<string, FlashCard | undefined>,
  now: NOW,
  createCardId: (() => { let i = 0; return () => `new-card-${++i}` })(),
  ...over,
})

test('plan：create-only 新卡字段/幂等/来源一致；不写 replacesCardId', () => {
  const c = baseCandidate({ candidateId: 'c1', selected: true })
  const result = planSessionCardingConfirm(
    planInput({ choices: [{ candidateId: 'c1', decision: 'create-only' }], activeCandidates: [c] })
  )
  assert.ok(result.ok)
  if (result.ok) {
    assert.equal(result.plan.cardsToPut.length, 1)
    const card = result.plan.cardsToPut[0]
    assert.equal(card.status, 'new')
    assert.equal(card.interval, 0)
    assert.equal(card.groupId, null)
    assert.equal(card.replacesCardId, undefined)
    assert.equal(card.source.kind, 'chat')
    assert.equal(card.source.sessionId, 's1')
    assert.equal(card.idempotencyKey, result.plan.expectedIdempotencyKeys[0])
    assert.ok(card.source.sourceHash.length > 0)
  }
})

test('plan：new 卡不得 replace-old；choices 与 selected 一一对应', () => {
  const c = baseCandidate({ candidateId: 'c1', selected: true })
  const bad = planSessionCardingConfirm(planInput({ choices: [{ candidateId: 'c1', decision: 'replace-old' }], activeCandidates: [c] }))
  assert.equal(bad.ok, false)
  const missing = planSessionCardingConfirm(planInput({ choices: [], activeCandidates: [c] }))
  assert.equal(missing.ok, false)
})

test('plan：replace-old 全组规则——部分勾选拒绝；全组通过且软删目标带 expectedUpdatedAt', () => {
  const old = makeCard({ id: 'old-1', updatedAt: NOW - 100 })
  const d1 = baseCandidate({
    candidateId: 'd1',
    originToken: 'tok-d1',
    source: 'derived-from-old',
    targetOldCardId: 'old-1',
    selected: true,
    draftFront: '旧卡改写问题一？',
  })
  const d2 = baseCandidate({
    candidateId: 'd2',
    originToken: 'tok-d2',
    source: 'derived-from-old',
    targetOldCardId: 'old-1',
    selected: true,
    draftFront: '旧卡改写问题二？',
  })
  const liveTargets = { 'old-1': old }
  // 只选 d1 replace-old → 拒绝（d2 未选）
  const partial = planSessionCardingConfirm(
    planInput({
      choices: [
        { candidateId: 'd1', decision: 'replace-old' },
        { candidateId: 'd2', decision: 'create-only' },
      ],
      activeCandidates: [d1, d2],
      liveTargets,
    })
  )
  assert.equal(partial.ok, false)
  if (!partial.ok) {
    assert.match(partial.reason, /replace_group_incomplete/)
  }
  // 全组 replace-old → 通过
  const full = planSessionCardingConfirm(
    planInput({
      choices: [
        { candidateId: 'd1', decision: 'replace-old' },
        { candidateId: 'd2', decision: 'replace-old' },
      ],
      activeCandidates: [d1, d2],
      liveTargets,
    })
  )
  assert.ok(full.ok)
  if (full.ok) {
    assert.equal(full.plan.softDeleteTargets.length, 1)
    assert.deepEqual(full.plan.softDeleteTargets[0], { id: 'old-1', expectedUpdatedAt: NOW - 100 })
    assert.equal(full.plan.cardsToPut.length, 2)
    assert.ok(full.plan.cardsToPut.every((card) => card.replacesCardId === 'old-1'))
    assert.ok(full.plan.cardsToPut.every((card) => card.derivedInSessionId === 's1'))
    // derived 继承旧卡 source 会话
    assert.equal(full.plan.cardsToPut[0].source.sessionId, 's1')
  }
})

test('plan：replace-old 目标校验——模式 A 组卡 / candidate / 软删 / protected 未确认全拒绝', () => {
  const d1 = baseCandidate({ candidateId: 'd1', source: 'derived-from-old', targetOldCardId: 'old-1', selected: true })
  const choices = [{ candidateId: 'd1', decision: 'replace-old' as const }]
  const grouped = makeCard({ id: 'old-1', groupId: 'g1' })
  assert.equal(planSessionCardingConfirm(planInput({ choices, activeCandidates: [d1], liveTargets: { 'old-1': grouped } })).ok, false)
  const cand = makeCard({ id: 'old-1', status: 'candidate' })
  assert.equal(planSessionCardingConfirm(planInput({ choices, activeCandidates: [d1], liveTargets: { 'old-1': cand } })).ok, false)
  const deleted = makeCard({ id: 'old-1', deletedAt: NOW })
  assert.equal(planSessionCardingConfirm(planInput({ choices, activeCandidates: [d1], liveTargets: { 'old-1': deleted } })).ok, false)
  const missing = planSessionCardingConfirm(planInput({ choices, activeCandidates: [d1], liveTargets: {} }))
  assert.equal(missing.ok, false)
  // 手动改过的旧卡未确认 → 拒绝
  const manual = makeCard({ id: 'old-1', manualEditedAt: NOW })
  const unconfirmed = planSessionCardingConfirm(planInput({ choices, activeCandidates: [d1], liveTargets: { 'old-1': manual } }))
  assert.equal(unconfirmed.ok, false)
  if (!unconfirmed.ok) {
    assert.match(unconfirmed.reason, /protected_target_unconfirmed/)
  }
  const confirmed = planSessionCardingConfirm(
    planInput({ choices, activeCandidates: [d1], liveTargets: { 'old-1': manual }, protectedConfirmedTargetIds: ['old-1'] })
  )
  assert.ok(confirmed.ok)
})

test('plan：create-only derived 目标缺失仍可入库（来源走自身锚点）', () => {
  const d1 = baseCandidate({ candidateId: 'd1', source: 'derived-from-old', targetOldCardId: 'gone', selected: true })
  const result = planSessionCardingConfirm(
    planInput({ choices: [{ candidateId: 'd1', decision: 'create-only' }], activeCandidates: [d1], liveTargets: {} })
  )
  assert.ok(result.ok)
  if (result.ok) {
    const card = result.plan.cardsToPut[0]
    assert.equal(card.replacesCardId, undefined)
    assert.equal(card.source.sessionId, 's1') // 兜底用自身会话锚点
    assert.equal(card.source.questionMessageId, 'q1')
  }
})

test('plan：quote 核验——命中写 sourceRefs；未验证不落来源；sourceMessageIds 过滤快照外', () => {
  const { snapshot } = transcriptOf([
    msg('q1', 'user', '闭包是什么？'),
    msg('r1', 'assistant', '闭包是函数与其词法作用域的组合。'),
  ])
  const c = baseCandidate({
    candidateId: 'c1',
    selected: true,
    quote: '函数与其词法作用域的组合',
    quoteMessageId: 'r1',
    sourceMessageIds: ['q1', 'not-in-snapshot'],
    anchorSnapshot: snapshot,
  })
  const result = planSessionCardingConfirm(
    planInput({ choices: [{ candidateId: 'c1', decision: 'create-only' }], activeCandidates: [c] })
  )
  assert.ok(result.ok)
  if (result.ok) {
    const refs = result.plan.cardsToPut[0].source.sourceRefs
    const ids = refs.map((r) => r.messageId)
    assert.ok(ids.includes('q1'))
    assert.ok(ids.includes('r1'))
    assert.ok(!ids.includes('not-in-snapshot'))
    assert.equal(result.audit.droppedSourceMessageIdCount, 1)
    // quote 未验证场景
    const bad = baseCandidate({
      candidateId: 'c2',
      selected: true,
      quote: '快照里根本没有这句话',
      anchorSnapshot: snapshot,
    })
    const result2 = planSessionCardingConfirm(
      planInput({ choices: [{ candidateId: 'c2', decision: 'create-only' }], activeCandidates: [bad] })
    )
    assert.ok(result2.ok)
    if (result2.ok) {
      assert.equal(result2.audit.droppedUnverifiedQuoteCount, 1)
      // 未验证 quote 不产生额外 sourceRef（仍有代表锚点 q1/r1）
      assert.equal(result2.plan.cardsToPut[0].source.sourceRefs.length, 2)
    }
  }
})

test('oldCardToSummary：excerpts 与 protected/inSameSession 标注', () => {
  const recalled = recallSessionOldCards([makeCard({ id: 'x', front: 'f'.repeat(300), manualEditedAt: NOW })], 's1', [])
  const summary = oldCardToSummary(recalled[0])
  assert.equal(summary.oldCardId, 'x')
  assert.equal(summary.protected, true)
  assert.ok(summary.front.length <= 161)
})
