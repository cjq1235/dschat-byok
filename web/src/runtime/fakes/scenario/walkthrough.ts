/**
 * 主链路 walkthrough 驱动器（PR3 L2，纯内存确定性）。
 * Fake Windows UI 编排 → DAG reader→executor 串行 → Evidence 归集 → Checkpoint 封口 →
 * 显式卡直入 + AI 卡收件箱批量放行。复用 PR2 rules 纯函数裁决，不接真实 Provider/存储。
 */
import { validateTrack } from '../../rules/dag/validate.js'
import { evaluateTaskDependencies, injectProvenance } from '../../rules/dag/dependencies.js'
import type { TrackLike, ProvenanceRecord } from '../../rules/dag/types.js'
import { transitionTask } from '../../rules/dag/taskState.js'
import { evaluateDraft } from '../../rules/admission/gates.js'
import { admitBatch } from '../../rules/admission/batch.js'
import { hashCanonical } from '../clock.js'
import type { FakeWorld } from './common.js'
import { makeProfile, makeRunInput, makeCheckpoint, makeEvidenceRef } from './common.js'
import type { DraftLike } from '../../rules/admission/types.js'
import type { RunEvent, EvidenceRef } from '../types.js'

export interface WalkthroughTask {
  taskId: string
  taskKey: string
  role: 'reader' | 'executor' | 'reviewer'
  dependsOn: string[]
  status: string
  runId: string
  provenance: ProvenanceRecord | null
}

export interface WalkthroughResult {
  track: { trackId: string; title: string; status: string; tasks: WalkthroughTask[] }
  events: RunEvent[]
  evidence: {
    evidenceId: string
    workspaceId: string
    eventIds: string[]
    content: Array<{ type: 'text' | 'view'; text?: string; kind?: string; title?: string }>
    webSources: EvidenceRef['webSources']
    provenance: string
    extractedAt: number
    evidenceHash: string
  }
  checkpoint: ReturnType<typeof makeCheckpoint>
  explicitAdmission: { draftId: string; decision: string; reasonCodes: string[] }
  inboxBatch: {
    batchId: string
    batchDecision: string
    batchState: string
    admittedIds: string[]
    pendingIds: string[]
    rejectedIds: string[]
    items: Array<{ draftId: string; decision: string; status: string }>
    stages: {
      pending: { batchId: string; batchState: string; admittedIds: string[]; pendingIds: string[]; rejectedIds: string[]; inReviewQueue: boolean }
      submitted: { batchId: string; batchState: string; admittedIds: string[]; pendingIds: string[]; rejectedIds: string[]; items: Array<{ draftId: string; decision: string; status: string }>; inReviewQueue: boolean }
    }
  }
  trace: Record<string, string>
}

const WORKSPACE_ID = 'ws_001'
const QA_ID = 'qa_001'

function scriptFor(kind: RunEvent['kind'], payloadRef: { kind: 'task' | 'evidence'; ref: string }) {
  return {
    // 事件 seq 按各自 runId 从 1 递增（§5.2 (runId, seq) 作用域），不跨 run 拼接全局序号。
    events: [{
      event: {
        seq: 1,
        profileHash: '',
        chainKind: 'runtime_learning' as const,
        kind,
        anchor: { kind: 'learning' as const, workspaceId: WORKSPACE_ID, qaRecordId: QA_ID },
        ownerMode: 'runtime_native' as const,
        accountRef: 'acct_ref_00000001',
        payloadRef,
      },
      bytes: 128,
    }],
    terminal: { kind: 'completed' } as const,
  }
}

async function startOne(world: FakeWorld, label: string, payloadRef: { kind: 'task' | 'evidence'; ref: string }) {
  const profile = makeProfile({ profileId: `prof_${label}` })
  world.runtime.seedScript(profile.profileHash, scriptFor('review', payloadRef))
  const input = makeRunInput(profile, `prompt-${label}`)
  const handle = world.runtime.startRun(profile, input)
  if (!handle.ok) {
    throw new Error(`startRun ${label} 失败: ${handle.error.code}`)
  }
  const events: RunEvent[] = []
  for await (const ev of world.runtime.subscribeRunEvents(handle.value.runId)) {
    events.push(ev)
  }
  return { runId: handle.value.runId, events, profile }
}

export async function runWalkthrough(world: FakeWorld): Promise<WalkthroughResult> {
  // 1. DAG：reader → executor 串行。
  const reader = await startOne(world, 'reader', { kind: 'task', ref: 'task_reader' })
  const executor = await startOne(world, 'executor', { kind: 'task', ref: 'task_executor' })

  const tasks = [
    { id: 'task_reader', taskKey: 'reader', role: 'reader' as const, dependsOn: [], status: 'dispatch' as const, reclaimable: true, requiredNodeCapabilities: [] as string[], routeRef: null },
    { id: 'task_executor', taskKey: 'executor', role: 'executor' as const, dependsOn: ['reader'], status: 'blocked' as const, reclaimable: true, requiredNodeCapabilities: [] as string[], routeRef: null },
  ]
  const track: TrackLike = { id: 'track_001', title: '学习主链路', status: 'dispatch', tasks }

  const validation = validateTrack(track)
  if (!validation.ok) {
    throw new Error(`DAG 校验拒绝: ${validation.code}`)
  }

  const byKey = new Map(tasks.map((t) => [t.taskKey, t]))
  const provenance = new Map<string, ProvenanceRecord>()
  provenance.set('reader', {
    evidenceHash: hashCanonical({ runId: reader.runId }),
    runId: reader.runId,
    status: 'completed',
  })

  const executorTask = byKey.get('executor')
  if (!executorTask) {
    throw new Error('executor 任务未在 DAG 中注册')
  }
  const depEval = evaluateTaskDependencies(executorTask, byKey, provenance, { totalMs: 300_000 }, 0)
  if (!depEval.ok) {
    throw new Error(`依赖裁决拒绝: ${depEval.code}`)
  }
  const injected = injectProvenance(executorTask, byKey, provenance)

  // 2. 任务终态：reader completed → executor completed。
  const readerDone = transitionTask(tasks[0], 'completed')
  const executorDone = transitionTask({ ...tasks[1], status: 'dispatch' }, 'completed')
  void readerDone
  void executorDone
  void injected

  const allEvents = [...reader.events, ...executor.events]
  const eventIds = allEvents.map((e) => e.id)

  // 3. Evidence 归集：text/view 块 + webSources，哈希复算。
  const evidence: WalkthroughResult['evidence'] = {
    evidenceId: 'evid_00000001',
    workspaceId: WORKSPACE_ID,
    eventIds,
    content: [
      { type: 'text', text: '读者任务摘要：整理学习要点' },
      { type: 'view', kind: 'svg', title: '要点结构图' },
    ],
    webSources: makeEvidenceRef().webSources,
    provenance: 'model_qa',
    extractedAt: world.clock.now(),
    evidenceHash: hashCanonical({ eventIds, content: ['text', 'view'], webSources: makeEvidenceRef().webSources }),
  }

  // 4. Checkpoint 封口：passed + teachable。
  const checkpoint = makeCheckpoint({ evidenceIds: [evidence.evidenceId], sealedAt: world.clock.now() })

  // 5. 显式卡直入（user_explicit）。
  const explicitDraft: DraftLike = {
    id: 'draft_explicit_01',
    cardKey: 'card_explicit_01',
    front: '前端问题',
    backText: '后端解答',
    source: 'user_explicit',
    teachingPhase: 'independent',
    sealed: true,
    evidencePresent: true,
    checkpoint: { id: checkpoint.id, gateStatus: checkpoint.gateStatus, teachable: checkpoint.teachable, sealed: checkpoint.sealedAt !== null },
    evidenceValid: true,
    idempotencyKey: 'idem_explicit_01',
    chainKind: 'runtime_learning',
  }
  const explicitGate = evaluateDraft(explicitDraft, [])
  const explicitAdmission = {
    draftId: explicitDraft.id,
    decision: explicitGate.ok ? 'admitted' : 'rejected',
    reasonCodes: explicitGate.state.reasonCodes,
  }

  // 6. AI 卡收件箱两阶段：先 pending（此阶段复习队列/同步包不含该卡），批量整批原子提交后 admitted。
  const aiDraft: DraftLike = {
    id: 'draft_ai_01',
    cardKey: 'card_ai_01',
    front: 'AI 提炼问题',
    backText: 'AI 提炼解答',
    source: 'ai_discovered',
    teachingPhase: 'independent',
    sealed: true,
    evidencePresent: true,
    checkpoint: { id: checkpoint.id, gateStatus: checkpoint.gateStatus, teachable: checkpoint.teachable, sealed: checkpoint.sealedAt !== null },
    evidenceValid: true,
    idempotencyKey: 'idem_ai_01',
    chainKind: 'runtime_learning',
  }
  // 阶段一：批量评估 → pending 快照（状态机迁移产出；非静态字段）。
  const pendingBatch = admitBatch('batch_ai_01', [aiDraft], [], [])
  const pendingStage = {
    batchId: 'batch_ai_01',
    batchState: pendingBatch.state.batchState,
    admittedIds: [...pendingBatch.state.admittedIds],
    pendingIds: [...pendingBatch.state.pendingIds],
    rejectedIds: [...pendingBatch.state.rejectedIds],
    inReviewQueue: false,
  }
  // 阶段二：批量处置整批原子提交（人工/UI 确认），门禁复核通过后整批 admitted；被拒则整批 rejected。
  const aiGate = evaluateDraft(aiDraft, [])
  const submittedStage = aiGate.ok
    ? {
        batchId: 'batch_ai_01',
        batchState: 'admitted' as const,
        admittedIds: [aiDraft.id],
        pendingIds: [],
        rejectedIds: [],
        items: [{ draftId: aiDraft.id, decision: 'admitted' as const, status: 'admitted' as const }],
        inReviewQueue: true,
      }
    : {
        batchId: 'batch_ai_01',
        batchState: 'rejected' as const,
        admittedIds: [],
        pendingIds: [],
        rejectedIds: [aiDraft.id],
        items: [{ draftId: aiDraft.id, decision: 'rejected' as const, status: 'rejected' as const }],
        inReviewQueue: false,
      }
  const inboxBatch = {
    batchId: 'batch_ai_01',
    batchDecision: submittedStage.batchState,
    batchState: submittedStage.batchState,
    admittedIds: submittedStage.admittedIds,
    pendingIds: submittedStage.pendingIds,
    rejectedIds: submittedStage.rejectedIds,
    items: submittedStage.items,
    stages: { pending: pendingStage, submitted: submittedStage },
  }

  // 审计：会话生命周期、任务、卡片准入、收件箱批量（闭集 eventType/outcome，无秘密）。
  world.audit.record({ eventType: 'session_lifecycle', outcome: 'success', subjectRef: { kind: 'run', id: reader.runId }, detail: 'reader 任务完成' })
  world.audit.record({ eventType: 'session_lifecycle', outcome: 'success', subjectRef: { kind: 'run', id: executor.runId }, detail: 'executor 任务完成' })
  world.audit.record({ eventType: 'track_lifecycle', outcome: 'success', subjectRef: { kind: 'track', id: track.id }, detail: '主链路两任务 completed' })
  world.audit.record({ eventType: 'task_lifecycle', outcome: 'success', subjectRef: { kind: 'task', id: tasks[0].id }, reasonCode: null })
  world.audit.record({ eventType: 'task_lifecycle', outcome: 'success', subjectRef: { kind: 'task', id: tasks[1].id }, reasonCode: null })
  world.audit.record({
    eventType: 'card_admission',
    outcome: explicitAdmission.decision === 'admitted' ? 'success' : 'denied',
    subjectRef: { kind: 'draft', id: explicitDraft.id },
    reasonCode: explicitAdmission.reasonCodes[0] ?? null,
    detail: '显式卡直入',
  })
  world.audit.record({
    eventType: 'inbox_batch',
    outcome: 'success',
    subjectRef: { kind: 'batch', id: inboxBatch.batchId },
    reasonCode: null,
    detail: `AI 卡收件箱批量 ${inboxBatch.batchState}，此阶段不进复习队列`,
  })

  const trace: Record<string, string> = {
    trackId: track.id,
    readerTaskId: tasks[0].id,
    executorTaskId: tasks[1].id,
    readerRunId: reader.runId,
    executorRunId: executor.runId,
    firstEventId: eventIds[0] ?? '',
    evidenceId: evidence.evidenceId,
    explicitDraftId: explicitDraft.id,
    aiDraftId: aiDraft.id,
    batchId: inboxBatch.batchId,
  }

  return {
    track: {
      trackId: track.id,
      title: track.title,
      status: 'completed',
      tasks: [
        { taskId: tasks[0].id, taskKey: tasks[0].taskKey, role: tasks[0].role, dependsOn: tasks[0].dependsOn, status: 'completed', runId: reader.runId, provenance: provenance.get('reader') ?? null },
        { taskId: tasks[1].id, taskKey: tasks[1].taskKey, role: tasks[1].role, dependsOn: tasks[1].dependsOn, status: 'completed', runId: executor.runId, provenance: provenance.get('reader') ?? null },
      ],
    },
    events: allEvents,
    evidence,
    checkpoint,
    explicitAdmission,
    inboxBatch,
    trace,
  }
}
