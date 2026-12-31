/**
 * AgentRuntimePort 接缝 DTO 类型（PR3 Fake 层）。
 * 字段名逐字对齐方案 §5.2.1 / PR1 冻结 Schema；无独立 Schema 的 DTO 按字段表断言。
 * 这些类型是 Fake 边界的数据形状，不接真实 Provider / CLI / 存储。
 */
import type {
  AccountCapabilityKey,
  AccountKind,
  AdapterId,
  AuthMethod,
  ChainKind,
  OwnerMode,
  Platform,
  Provenance,
  RunEventKind,
} from '../contracts/enums.js'
import type { PortResult } from './errors.js'

export interface CapabilityVersionRange {
  min: string
  max: string
}

export interface CapabilityProbeRequest {
  supportedVersionRange: CapabilityVersionRange
  expectedCapabilities: AccountCapabilityKey[]
}

export interface RunInput {
  schemaVersion: 'runtime/v1'
  profileHash: string
  checkpointId: string | null
  promptRef: string
  toolInput: Record<string, unknown> | null
  taskRef: string | null
}

export interface AccountCapabilitiesShape {
  tools: boolean
  files: boolean
  speech: boolean
  headless: boolean
  streaming: boolean
  structuredOutput: boolean
  mcp: boolean
  hooks: boolean
  sessionResume: boolean
}

export interface ExecutionProfile {
  schemaVersion: 'runtime/v1'
  profileId: string
  adapterId: AdapterId
  modelRef: string
  toolOwner: OwnerMode
  accountRef: string | null
  capabilities: AccountCapabilitiesShape
  requiredCapabilities: AccountCapabilityKey[]
  timeouts: { startMs: number; turnMs: number; idleMs: number; dependsOnMs: number; totalMs: number }
  budget: { maxTurns: number; maxOutputBytes: number }
  workdirScope: { root: string; allowList: string[] }
  envAllowList: string[]
  requiresStructuredOutput: boolean
  configVersion: string
  profileHash: string
  createdAt: number
  revision: number
}

export interface LearningCheckpoint {
  schemaVersion: 'runtime/v1'
  id: string
  workspaceId: string
  qaRecordId: string | null
  evidenceIds: string[]
  teachingPhase: 'modeled' | 'guided' | 'independent'
  retellState: 'none' | 'pending' | 'corrected' | 'not_applicable'
  teachable: boolean
  gateStatus: 'open' | 'passed' | 'denied' | 'blocked'
  reasonCode: string | null
  summary: string | null
  sealedAt: number | null
  revision: number
}

export interface RunEventPayloadRef {
  kind: 'summary' | 'evidence' | 'scan' | 'audit' | 'track' | 'task' | 'lease' | 'backup' | 'admission'
  ref: string
}

export interface RunEvent {
  schemaVersion: 'runtime/v1'
  id: string
  runId: string
  seq: number
  profileHash: string
  chainKind: ChainKind
  kind: RunEventKind
  anchor: {
    kind: 'chat' | 'learning'
    sessionId?: string
    questionMessageId?: string
    replyMessageId?: string
    branchPath?: string[]
    workspaceId?: string
    qaRecordId?: string
  }
  occurredAt: number
  ownerMode: OwnerMode
  accountRef: string | null
  payloadRef: RunEventPayloadRef | null
  sourceHash: string
  revision: number
}

export interface RunHandle {
  schemaVersion: 'runtime/v1'
  runId: string
  initialEvent: RunEvent | null
}

export interface CancelAck {
  schemaVersion: 'runtime/v1'
  runId: string
  requestId: string
  acknowledged: boolean
  recycled: boolean
  reasonCode: string | null
}

export interface AccountRefMetadata {
  accountRef: string
  alias: string
  kind: AccountKind
  authMethod: AuthMethod
  capabilities: AccountCapabilitiesShape
  ownerMode: OwnerMode | null
  linkedAt: number
}

export interface WebSource {
  kind: 'citation' | 'search' | 'read_url'
  url: string
  title: string
  excerpt?: string
}

export interface EvidenceRef {
  evidenceId: string
  evidenceHash: string
  provenance: Provenance
  webSources: WebSource[]
}

export interface CapabilityReport {
  schemaVersion: 'runtime/v1'
  adapterId: AdapterId
  supportedVersion: string
  platform: Platform
  capabilities: AccountCapabilitiesShape
  requiredCapabilities: AccountCapabilityKey[]
  unsupportedRequired: AccountCapabilityKey[]
  limits: { maxOutputBytes: number }
  reportHash: string
}

export interface AuditSubjectRef {
  kind: string
  id: string
}

export interface AuditEvent {
  schemaVersion: 'runtime/v1'
  id: string
  at: number
  deviceId: string
  sessionRef: string | null
  eventType: import('../contracts/enums.js').AuditEventType
  subjectRef: AuditSubjectRef
  outcome: import('../contracts/enums.js').AuditOutcome
  reasonCode: string | null
  ownerMode: OwnerMode | null
  accountAlias: string | null
  detail: string | null
  revision: number
}

/** §5.2 AgentRuntimePort 七方法接缝。 */
export interface AgentRuntimePort {
  probeCapabilities(req: CapabilityProbeRequest): PortResult<CapabilityReport>
  startRun(profile: ExecutionProfile, input: RunInput, checkpoint?: LearningCheckpoint): PortResult<RunHandle>
  subscribeRunEvents(runId: string, afterSeq?: number): AsyncIterable<RunEvent>
  cancelRun(runId: string, reasonCode: string): PortResult<CancelAck>
  listAccountRefs(): PortResult<AccountRefMetadata[]>
  describeEvidence(evidenceId: string): PortResult<EvidenceRef>
  attachAdapter(adapterId: string): PortResult<{ adapterId: AdapterId; attached: boolean }>
}
