/**
 * Fake Runtime（PR3 集成层）：实现 AgentRuntimePort。
 * 脚本化事件流注入；待序缓冲 / 幂等去重 / 同序异哈希冲突 / 缺口不补造 / 超预算终止；
 * 取消、超时、进程丢失、afterSeq 续读；账号元数据无秘密；证据哈希可复算。
 * 全部状态封装在工厂闭包内，不使用模块级可变缓存；不 mutate 入参。
 */
import type { ErrorCode } from '../contracts/codes.js'
import { scanSecrets } from '../contracts/secretScan.js'
import { validateEntity } from '../contracts/schemaRegistry.js'
import {
  chainKindIsolation,
} from '../rules/admission/track.js'
import type { DeterministicClock, IdFactory } from './clock.js'
import { hashCanonical, deepFreeze } from './clock.js'
import { makeError, ok, fail, toError, type ErrorEnvelope, type PortResult } from './errors.js'
import type { AuditCollector } from './audit.js'
import type {
  AccountRefMetadata,
  CapabilityProbeRequest,
  CapabilityReport,
  EvidenceRef,
  ExecutionProfile,
  LearningCheckpoint,
  RunEvent,
  RunHandle,
  RunInput,
  CancelAck,
  AccountCapabilitiesShape,
} from './types.js'
import type { AdapterId } from '../contracts/enums.js'

export type RunTerminal =
  | { kind: 'completed' }
  | { kind: 'cancelled'; code: 'RUN_CANCELLED'; reasonCode: string }
  | { kind: 'timed_out'; code: 'RUN_TIMEOUT' }
  | { kind: 'lost'; code: 'RUN_PROCESS_LOST' }
  | { kind: 'budget'; code: 'OUTPUT_TOO_LARGE' }

export interface ScriptedEvent {
  event: Omit<RunEvent, 'schemaVersion' | 'id' | 'runId' | 'occurredAt' | 'sourceHash' | 'revision'>
  /** 事件载荷字节数（确定性，脚本给定；用于超 maxOutputBytes 裁决）。 */
  bytes?: number
}

export interface RunScript {
  events: ScriptedEvent[]
  terminal: RunTerminal
  /** 缺口场景：声明后续才补齐的 seq（FT-A12 用，记录用，不补造事件）。 */
  deferredSeqs?: number[]
  /** 有界缓冲上限（未确认/未消费待序事件数）；缺省按 §5.1.3 1024 待序上限。测试可注入更小上限建模背压。 */
  bufferLimit?: number
}

type RunStatus = 'active' | 'completed' | 'cancelled' | 'timed_out' | 'lost' | 'budget'

interface RunState {
  runId: string
  profile: ExecutionProfile
  input: RunInput
  checkpoint: LearningCheckpoint | undefined
  status: RunStatus
  terminalError: ErrorEnvelope | null
  events: Map<number, RunEvent>
  seenHash: Map<number, string>
  emitted: Set<number>
  cursor: number
  outputBytes: number
  script: RunScript
  /** 尚未注入待序缓冲的生产者事件队列（确定性有限泵，禁止无限缓冲）。 */
  queue: ScriptedEvent[]
  /** 有界缓冲上限：未确认/未消费事件达到此值后生产者暂停产出。 */
  bufferLimit: number
  /** 生产者是否因缓冲达上限而暂停（背压；已合法入队的小事件不丢弃）。 */
  paused: boolean
  /** 已回收水位：seq < recycledBeforeSeq 的事件已被回收，游标不可再指向该水位以下。 */
  recycledBeforeSeq: number
}

/** 待序缓冲中未确认/未消费的事件数（背压判据）。 */
function pendingBufferSize(run: RunState): number {
  return run.events.size - run.emitted.size
}

export interface FakeRuntimeOptions {
  clock: DeterministicClock
  ids: IdFactory
  audit: AuditCollector
  deviceId: string
  sessionRef: string | null
  accounts: AccountRefMetadata[]
  evidence: Map<string, EvidenceRef>
  activeAdapter: AdapterId
  adapterReports: Map<AdapterId, CapabilityReport>
  /** 本 Fake 实例链路标记；非 runtime_learning 时 startRun 按链路隔离拒绝。 */
  chainKind?: string
}

const DEFAULT_BYTES = 128
/** §5.1.3 待序缓冲上限缺省值；测试可经 RunScript.bufferLimit 注入更小上限建模背压。 */
const DEFAULT_BUFFER_LIMIT = 1024

function capabilitiesAllFalse() {
  return {
    tools: false, files: false, speech: false, headless: false,
    streaming: false, structuredOutput: false, mcp: false, hooks: false, sessionResume: false,
  }
}

export function makeFakeRuntime(opts: FakeRuntimeOptions) {
  const runs = new Map<string, RunState>()
  const pendingScripts = new Map<string, RunScript>()
  const accounts = opts.accounts.map((a) => ({ ...a, capabilities: { ...a.capabilities } }))
  const evidence = new Map(opts.evidence)
  const runtimeChainKind = opts.chainKind ?? 'runtime_learning'

  function auditFail(code: ErrorCode, detail: string, subjectKind: string, subjectId: string) {
    opts.audit.record({
      eventType: 'tool_invocation',
      outcome: 'failed',
      reasonCode: code,
      subjectRef: { kind: subjectKind, id: subjectId },
      detail,
    })
  }

  /** 内部：为指定 profileHash 预置脚本（场景驱动器调用，不接真实 Provider）。 */
  function seedScript(profileHash: string, script: RunScript): void {
    pendingScripts.set(profileHash, deepFreeze(script))
  }

  function buildEvent(run: RunState, raw: ScriptedEvent, seq: number): RunEvent {
    const id = opts.ids.next('runevt')
    const occurredAt = opts.clock.now()
    const sourceHash = hashCanonical({ runId: run.runId, seq, kind: raw.event.kind, anchor: raw.event.anchor, payloadRef: raw.event.payloadRef ?? null })
    const event: RunEvent = {
      schemaVersion: 'runtime/v1',
      id,
      runId: run.runId,
      seq,
      profileHash: run.profile.profileHash,
      chainKind: 'runtime_learning',
      kind: raw.event.kind,
      anchor: raw.event.anchor,
      occurredAt,
      ownerMode: run.profile.toolOwner,
      accountRef: run.profile.accountRef,
      payloadRef: raw.event.payloadRef ?? null,
      sourceHash,
      revision: seq,
    }
    const check = validateEntity('run-event', event)
    if (!check.ok) {
      throw toError(makeError(opts.ids, 'CONTRACT_MALFORMED_JSON', `run-event 非法: ${check.message}`, run.runId))
    }
    return event
  }

  /** 注入单条脚本事件（去重 / 同序异哈希冲突保留前者）；返回是否入库。 */
  function injectOne(run: RunState, raw: ScriptedEvent, idx: number): boolean {
    const seq = raw.event.seq ?? idx + 1
    const event = buildEvent(run, raw, seq)
    const priorHash = run.seenHash.get(seq)
    if (priorHash !== undefined) {
      if (priorHash === event.sourceHash) {
        // 同 (runId,seq) 同哈希：幂等去重，不重复入库。
        return false
      }
      // 同 seq 异哈希：SEQ_CONFLICT，保留前者，不覆盖。
      opts.audit.record({
        eventType: 'gate_decision',
        outcome: 'denied',
        reasonCode: 'SEQ_CONFLICT',
        subjectRef: { kind: 'run', id: run.runId },
        detail: `seq ${seq} 事件哈希冲突，保留首条`,
      })
      return false
    }
    run.seenHash.set(seq, event.sourceHash)
    run.events.set(seq, event)
    run.outputBytes += raw.bytes ?? DEFAULT_BYTES
    return true
  }

  /**
   * 确定性有限泵：按有限步注入生产者事件；待序缓冲达到 bufferLimit 后暂停产出（背压），
   * 已合法入队的小事件不丢弃；消费者排空后再次 pump 可继续按序产出。不无限缓冲。
   */
  function pump(run: RunState, limit: number): { injected: number; paused: boolean } {
    let injected = 0
    let idx = 0
    while (run.queue.length > 0 && injected < limit) {
      if (pendingBufferSize(run) >= run.bufferLimit) {
        run.paused = true
        return { injected, paused: true }
      }
      const raw = run.queue.shift() as ScriptedEvent
      injectOne(run, raw, idx + 1)
      injected += 1
      idx += 1
    }
    run.paused = run.queue.length > 0
    return { injected, paused: run.paused }
  }

  function terminalToError(run: RunState): ErrorEnvelope | null {
    const t = run.script.terminal
    switch (t.kind) {
      case 'cancelled':
        return makeError(opts.ids, t.code, 'run 已被显式取消，子进程回收', run.runId, t.reasonCode)
      case 'timed_out':
        return makeError(opts.ids, t.code, 'run 超时（turn/idle/total），保持当前 owner', run.runId)
      case 'lost':
        return makeError(opts.ids, t.code, '进程丢失 / 重启，在途 run 不可自动续跑', run.runId)
      case 'budget':
        return makeError(opts.ids, t.code, `输出超 maxOutputBytes ${run.profile.budget.maxOutputBytes}`, run.runId)
      case 'completed':
        return null
      default:
        return null
    }
  }

  function ensureRun(runId: string): RunState | null {
    const run = runs.get(runId)
    if (!run) {
      opts.audit.record({
        eventType: 'session_lifecycle',
        outcome: 'denied',
        reasonCode: 'RUN_PROCESS_LOST',
        subjectRef: { kind: 'run', id: runId },
        detail: 'run 不存在或已被回收',
      })
      return null
    }
    return run
  }

  const port = {
    probeCapabilities(req: CapabilityProbeRequest): PortResult<CapabilityReport> {
      const report = opts.adapterReports.get(opts.activeAdapter)
      if (!report) {
        return fail(makeError(opts.ids, 'CAPABILITY_UNSUPPORTED', '当前 Adapter 无能力报告', null, opts.activeAdapter))
      }
      const unsupported = req.expectedCapabilities.filter((c) => report.capabilities[c as keyof AccountCapabilitiesShape] !== true)
      const merged: CapabilityReport = {
        ...report,
        unsupportedRequired: unsupported,
        requiredCapabilities: [...req.expectedCapabilities],
      }
      const check = validateEntity('capability-report', merged)
      if (!check.ok) {
        return fail(makeError(opts.ids, 'CONTRACT_MALFORMED_JSON', `capability-report 非法: ${check.message}`))
      }
      return ok(merged)
    },

    startRun(profile: ExecutionProfile, input: RunInput, checkpoint?: LearningCheckpoint): PortResult<RunHandle> {
      // 链路隔离：非 runtime_learning 策略不得外推。
      if (!chainKindIsolation(runtimeChainKind as never)) {
        const err = makeError(opts.ids, 'GATE_DENIED', `链路隔离：${runtimeChainKind} 策略不得进入 runtime_learning 新链`, null)
        auditFail('GATE_DENIED', err.message, 'session', opts.sessionRef ?? opts.deviceId)
        return fail(err)
      }
      // 秘密扫描：入参 / 画像命中秘密禁区即拒绝。
      const secretHits = [...scanSecrets(input), ...scanSecrets(profile)]
      if (secretHits.length > 0) {
        const err = makeError(opts.ids, 'SECRET_FIELD_FORBIDDEN', `载荷命中秘密禁区: ${secretHits[0]?.path ?? 'unknown'}`, null)
        auditFail('SECRET_FIELD_FORBIDDEN', err.message, 'session', opts.sessionRef ?? opts.deviceId)
        return fail(err)
      }

      const runId = opts.ids.next('run')
      const script: RunScript = pendingScripts.get(profile.profileHash) ?? {
        events: [],
        terminal: { kind: 'completed' } as const,
      }
      const bufferLimit = script.bufferLimit ?? DEFAULT_BUFFER_LIMIT
      const state: RunState = {
        runId,
        profile: { ...profile, capabilities: { ...profile.capabilities } },
        input: { ...input },
        checkpoint: checkpoint ? { ...checkpoint } : undefined,
        status: 'active',
        terminalError: null,
        events: new Map(),
        seenHash: new Map(),
        emitted: new Set(),
        cursor: 0,
        outputBytes: 0,
        script,
        queue: [...script.events],
        bufferLimit,
        paused: false,
        recycledBeforeSeq: 0,
      }
      pump(state, Infinity)

      // 超预算裁决：累计输出超 maxOutputBytes → OUTPUT_TOO_LARGE 终止（不无限缓冲）。
      if (state.outputBytes > profile.budget.maxOutputBytes) {
        state.status = 'budget'
        state.terminalError = makeError(opts.ids, 'OUTPUT_TOO_LARGE', `输出超 maxOutputBytes ${profile.budget.maxOutputBytes}`, runId)
        opts.audit.record({
          eventType: 'gate_decision',
          outcome: 'blocked',
          reasonCode: 'OUTPUT_TOO_LARGE',
          subjectRef: { kind: 'run', id: runId },
          detail: '输出超预算上限，终止当前 run',
        })
      } else {
        const t = script.terminal
        if (t.kind !== 'completed') {
          state.status = t.kind
          state.terminalError = terminalToError(state)
          const terminalCode = t.code
          opts.audit.record({
            eventType: t.kind === 'cancelled' ? 'task_lifecycle' : 'session_lifecycle',
            outcome: t.kind === 'cancelled' ? 'cancelled' : 'failed',
            reasonCode: terminalCode,
            subjectRef: { kind: 'run', id: runId },
            detail: `run 异常终止: ${terminalCode}`,
          })
        }
      }

      const initial = state.events.get(1) ?? null
      const handle: RunHandle = { schemaVersion: 'runtime/v1', runId, initialEvent: initial }
      const check = validateEntity('run-handle', handle)
      if (!check.ok) {
        return fail(makeError(opts.ids, 'CONTRACT_MALFORMED_JSON', `run-handle 非法: ${check.message}`))
      }
      runs.set(runId, state)
      return ok(handle)
    },

    async *subscribeRunEvents(runId: string, afterSeq?: number): AsyncIterable<RunEvent> {
      const run = ensureRun(runId)
      if (!run) {
        throw toError(makeError(opts.ids, 'RUN_PROCESS_LOST', 'run 不存在或已被回收', runId))
      }
      // 游标不变量：合法续读游标须 ≥ 已回收水位，且指向当前仍存在的事件；
      // 指向已回收水位以下（事件已回收）或 live run 上明确不存在的未来/非法序号时，
      // 抛携带 ErrorEnvelope 的受控错误，不静默从头重放、也不假装正常 EOF。
      if (afterSeq !== undefined) {
        const maxSeq = [...run.events.keys()].reduce((a, b) => Math.max(a, b), 0)
        if (afterSeq < run.recycledBeforeSeq) {
          opts.audit.record({
            eventType: 'gate_decision',
            outcome: 'denied',
            reasonCode: 'CURSOR_RECYCLED',
            subjectRef: { kind: 'run', id: runId },
            detail: `afterSeq=${afterSeq} 指向已回收水位 ${run.recycledBeforeSeq} 以下的事件，不静默重放`,
          })
          throw toError(makeError(opts.ids, 'SEQ_CONFLICT', `续读游标 afterSeq=${afterSeq} 指向已回收/不存在事件，显式拒绝`, runId, 'CURSOR_RECYCLED'))
        }
        if (afterSeq > maxSeq) {
          opts.audit.record({
            eventType: 'gate_decision',
            outcome: 'denied',
            reasonCode: 'CURSOR_INVALID',
            subjectRef: { kind: 'run', id: runId },
            detail: `afterSeq=${afterSeq} 指向不存在的未来序号（最大已有 seq=${maxSeq}）`,
          })
          throw toError(makeError(opts.ids, 'SEQ_CONFLICT', `续读游标 afterSeq=${afterSeq} 非法：指向不存在序号`, runId, 'CURSOR_INVALID'))
        }
      }
      const startAfter = afterSeq ?? 0
      // 续读游标：不重放 seq ≤ afterSeq 的已确认事件。
      run.cursor = Math.max(run.cursor, startAfter)

      // 按 seq 递增回流；待序缓冲缺口未补齐前不乱序吐出，也不补造缺失事件。
      for (let seq = run.cursor + 1; ; seq += 1) {
        const event = run.events.get(seq)
        if (!event) {
          // 缺口：停止本次回流，等待后续补齐（EOF；可带 afterSeq 续读）。
          break
        }
        if (run.emitted.has(seq)) {
          run.cursor = seq
          continue
        }
        run.emitted.add(seq)
        run.cursor = seq
        yield deepFreeze(event)
      }

      // 异常终止：终止后不再投递事件，抛出携带 ErrorEnvelope 的受控错误。
      if (run.terminalError) {
        throw toError(run.terminalError)
      }
      if (run.status === 'active' && run.events.size === 0) {
        // 无脚本事件：正常 EOF。
        return
      }
    },

    cancelRun(runId: string, reasonCode: string): PortResult<CancelAck> {
      const run = ensureRun(runId)
      if (!run) {
        return fail(makeError(opts.ids, 'RUN_PROCESS_LOST', 'run 不存在或已被回收', runId))
      }
      run.status = 'cancelled'
      run.terminalError = makeError(opts.ids, 'RUN_CANCELLED', '显式取消，子进程回收', runId, reasonCode)
      opts.audit.record({
        eventType: 'task_lifecycle',
        outcome: 'cancelled',
        reasonCode: 'RUN_CANCELLED',
        subjectRef: { kind: 'run', id: runId },
        detail: `取消原因: ${reasonCode}`,
      })
      const ack: CancelAck = {
        schemaVersion: 'runtime/v1',
        runId,
        requestId: opts.ids.next('cancel'),
        acknowledged: true,
        recycled: true,
        reasonCode: reasonCode,
      }
      const check = validateEntity('cancel-ack', ack)
      if (!check.ok) {
        return fail(makeError(opts.ids, 'CONTRACT_MALFORMED_JSON', `cancel-ack 非法: ${check.message}`))
      }
      return ok(ack)
    },

    listAccountRefs(): PortResult<AccountRefMetadata[]> {
      return ok(accounts.map((a) => ({ ...a, capabilities: { ...a.capabilities } })))
    },

    describeEvidence(evidenceId: string): PortResult<EvidenceRef> {
      const ref = evidence.get(evidenceId)
      if (!ref) {
        const err = makeError(opts.ids, 'EVIDENCE_BROKEN', `证据不存在: ${evidenceId}`, null)
        opts.audit.record({
          eventType: 'gate_decision',
          outcome: 'denied',
          reasonCode: 'EVIDENCE_BROKEN',
          subjectRef: { kind: 'evidence', id: evidenceId },
          detail: '证据缺失或孤儿',
        })
        return fail(err)
      }
      return ok({ ...ref, webSources: ref.webSources.map((w) => ({ ...w })) })
    },

    attachAdapter(adapterId: string): PortResult<{ adapterId: AdapterId; attached: boolean }> {
      const knownId = adapterId as AdapterId
      const known = opts.adapterReports.has(knownId)
      if (!known) {
        const err = makeError(opts.ids, 'CAPABILITY_UNSUPPORTED', `Adapter 不可用: ${adapterId}`, null)
        opts.audit.record({
          eventType: 'account_attach',
          outcome: 'denied',
          reasonCode: 'CAPABILITY_UNSUPPORTED',
          subjectRef: { kind: 'adapter', id: adapterId },
          detail: 'AdapterId 不在闭集或未注册',
        })
        return fail(err)
      }
      opts.audit.record({
        eventType: 'account_attach',
        outcome: 'success',
        reasonCode: null,
        subjectRef: { kind: 'adapter', id: knownId },
        detail: `挂载 Adapter ${knownId}`,
      })
      return ok({ adapterId: knownId, attached: true })
    },
  }

  function recycleBefore(runId: string, seq: number): PortResult<{ recycledBeforeSeq: number }> {
    const run = runs.get(runId)
    if (!run) {
      return fail(makeError(opts.ids, 'RUN_PROCESS_LOST', 'run 不存在或已被回收', runId))
    }
    const removed: number[] = []
    for (const k of [...run.events.keys()]) {
      if (k < seq) {
        run.events.delete(k)
        run.emitted.delete(k)
        run.seenHash.delete(k)
        removed.push(k)
      }
    }
    run.recycledBeforeSeq = seq
    opts.audit.record({
      eventType: 'session_lifecycle',
      outcome: 'denied',
      reasonCode: 'EVENT_RECYCLED',
      subjectRef: { kind: 'run', id: runId },
      detail: `回收 seq < ${seq} 的 ${removed.length} 条事件；游标水位提升至 ${seq}`,
    })
    return ok({ recycledBeforeSeq: seq })
  }

  function describeRun(runId: string) {
    const run = runs.get(runId)
    if (!run) {return null}
    return {
      runId,
      status: run.status,
      paused: run.paused,
      bufferLimit: run.bufferLimit,
      pendingBuffer: pendingBufferSize(run),
      queued: run.queue.length,
      recycledBeforeSeq: run.recycledBeforeSeq,
      events: [...run.events.keys()].sort((a, b) => a - b),
    }
  }

  return {
    ...port,
    seedScript,
    pumpRun(runId: string, limit = Infinity): PortResult<{ injected: number; paused: boolean }> {
      const run = runs.get(runId)
      if (!run) {
        return fail(makeError(opts.ids, 'RUN_PROCESS_LOST', 'run 不存在或已被回收', runId))
      }
      return ok(pump(run, limit))
    },
    recycleBefore,
    describeRun,
    _runs: runs,
  }
}

export type FakeRuntime = ReturnType<typeof makeFakeRuntime>

export { capabilitiesAllFalse, hashCanonical }
