import type {
  CardGroup,
  FlashCard,
  LearningQa,
  LearningWorkspace,
} from '../src/learning/ports/cardPort.js'

export const NOW = 1_700_000_000_000

/** 测试卡片工厂：默认普通聊天卡，可覆盖任意字段。 */
export function makeCard(over: Partial<FlashCard> = {}): FlashCard {
  const base: FlashCard = {
    id: 'card-1',
    source: {
      kind: 'chat',
      sessionId: 's1',
      questionMessageId: 'q1',
      replyMessageId: 'r1',
      sourceHash: 'abc12345',
      sourceRefs: [],
      capturedAt: NOW,
    },
    groupId: null,
    seq: 1,
    kind: 'qa',
    front: '什么是闭包？',
    backText: '闭包是函数与其词法作用域的组合。',
    backBlocks: [],
    cloze: { slots: [] },
    tags: [],
    snapshot: { front: '什么是闭包？', backText: '闭包是函数与其词法作用域的组合。' },
    status: 'new',
    interval: 0,
    ease: 2.5,
    due: NOW,
    reps: 0,
    lapses: 0,
    lastRating: null,
    history: [],
    idempotencyKey: 'chat:s1:q1:r1:abc12345',
    createdAt: NOW,
    updatedAt: NOW,
    deletedAt: null,
    orphan: false,
    sourceKind: 'chat',
    sessionId: 's1',
    replyMessageId: 'r1',
  }
  return {
    ...base,
    ...over,
    source: { ...base.source, ...(over.source ?? {}) },
  }
}

export function makeGroup(over: Partial<CardGroup> = {}): CardGroup {
  return {
    id: 'g1',
    sourceKind: 'chat',
    sessionId: 's1',
    firstAt: NOW,
    cardIds: ['card-1'],
    mode: 'A',
    state: 'building',
    sealed: false,
    failedRounds: 0,
    createdAt: NOW,
    updatedAt: NOW,
    ...over,
  }
}

export function makeWorkspace(over: Partial<LearningWorkspace> = {}): LearningWorkspace {
  return {
    id: 'ws1',
    title: '测试工作区',
    scope: 'scope',
    brief: 'brief',
    sources: [],
    starters: [],
    route: [],
    preparing: false,
    createdAt: NOW,
    updatedAt: NOW,
    archived: false,
    deletedAt: null,
    ...over,
  }
}

export function makeQa(over: Partial<LearningQa> = {}): LearningQa {
  return {
    id: 'qa1',
    workspaceId: 'ws1',
    sessionId: 'default',
    questionMessageId: 'lq1',
    replyMessageId: 'lr1',
    replyParentId: null,
    q: '问题',
    text: '回答',
    blocks: [],
    status: 'done',
    sourceHash: '00000000',
    createdAt: NOW,
    ...over,
  }
}
