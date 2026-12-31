/**
 * 场景共享构件（PR3 L2 驱动器，纯内存、确定性）。
 * 构造合法 DTO 与装配世界；不读真实 fs/网络/存储；时钟与 ID 全部确定性。
 */
import type {
  AccountCapabilityKey,
  AdapterId,
  OwnerMode,
} from '../../contracts/enums.js'
import { makeClock, makeIds, hashCanonical, type DeterministicClock, type IdFactory } from '../clock.js'
import { makeAuditCollector, type AuditCollector } from '../audit.js'
import { makeFakeRuntime, type FakeRuntime } from '../runtime.js'
import { makeOwnerState, type OwnerState } from '../owner.js'
import { makeNodeManager, type FakeNodeManager } from '../node.js'
import { makeBackupManager, type FakeBackupManager } from '../backup.js'
import { makeFakeCli, type FakeCli } from '../cli.js'
import { makeAdapterRegistry, type AdapterRegistry, type AdapterDescriptor } from '../adapter.js'
import type {
  AccountCapabilitiesShape,
  AccountRefMetadata,
  CapabilityReport,
  EvidenceRef,
  ExecutionProfile,
  LearningCheckpoint,
  RunInput,
} from '../types.js'

export const DEVICE_ID = 'node_fake_device01'
export const SESSION_REF = 'sess_runtime_001'

export function allCaps(): AccountCapabilitiesShape {
  return {
    tools: true, files: true, speech: false, headless: true,
    streaming: true, structuredOutput: true, mcp: false, hooks: false, sessionResume: true,
  }
}

export function makeAccountRef(partial: Partial<AccountRefMetadata> = {}): AccountRefMetadata {
  return {
    accountRef: 'acct_ref_00000001',
    alias: 'fake-acct',
    kind: 'dsh',
    authMethod: 'byok',
    ownerMode: 'runtime_native',
    linkedAt: 1767100800000,
    ...partial,
    capabilities: { ...allCaps(), ...(partial.capabilities ?? {}) },
  }
}

export function makeProfile(partial: Partial<ExecutionProfile> = {}): ExecutionProfile {
  const base: ExecutionProfile = {
    schemaVersion: 'runtime/v1',
    profileId: 'prof_00000001',
    adapterId: 'adapter_dsh',
    modelRef: 'default',
    toolOwner: 'runtime_native',
    accountRef: 'acct_ref_00000001',
    capabilities: allCaps(),
    requiredCapabilities: ['tools', 'files', 'streaming', 'structuredOutput'],
    timeouts: { startMs: 5_000, turnMs: 30_000, idleMs: 20_000, dependsOnMs: 120_000, totalMs: 300_000 },
    budget: { maxTurns: 12, maxOutputBytes: 1_000_000 },
    workdirScope: { root: 'workspace', allowList: ['workspace/**'] },
    envAllowList: ['HOME', 'PATH', 'LANG'],
    requiresStructuredOutput: true,
    configVersion: 'dsh/v1',
    profileHash: 'sha256:' + '0'.repeat(64),
    createdAt: 1767100800000,
    revision: 1,
    ...partial,
  }
  const { profileHash: _omit, ...rest } = base
  void _omit
  base.profileHash = hashCanonical(rest)
  return base
}

export function makeRunInput(profile: ExecutionProfile, promptRef: string, partial: Partial<RunInput> = {}): RunInput {
  return {
    schemaVersion: 'runtime/v1',
    profileHash: profile.profileHash,
    checkpointId: null,
    promptRef,
    toolInput: null,
    taskRef: null,
    ...partial,
  }
}

export function makeCheckpoint(partial: Partial<LearningCheckpoint> = {}): LearningCheckpoint {
  return {
    schemaVersion: 'runtime/v1',
    id: 'ckpt_00000001',
    workspaceId: 'ws_001',
    qaRecordId: 'qa_001',
    evidenceIds: [],
    teachingPhase: 'independent',
    retellState: 'corrected',
    teachable: true,
    gateStatus: 'passed',
    reasonCode: null,
    summary: 'fake checkpoint',
    sealedAt: null,
    revision: 1,
    ...partial,
  }
}

export function makeEvidenceRef(partial: Partial<EvidenceRef> = {}): EvidenceRef {
  return {
    evidenceId: 'evid_00000001',
    evidenceHash: 'sha256:' + '1'.repeat(64),
    provenance: 'model_qa',
    webSources: [{ kind: 'citation', url: 'https://example.local/guide', title: '示例来源' }],
    ...partial,
  }
}

function descriptor(adapterId: AdapterId, credentialBoundary: string): AdapterDescriptor {
  return {
    adapterId,
    supportedVersion: '1.0.0',
    platform: 'windows',
    capabilities: allCaps(),
    credentialBoundary,
  }
}

export function defaultDescriptors(): AdapterDescriptor[] {
  return [
    descriptor('adapter_claude_code', 'claude_code 凭据边界独立'),
    descriptor('adapter_codex', 'codex 凭据边界独立'),
    descriptor('adapter_gemini', 'gemini 凭据边界独立，不与 agy 混用'),
    descriptor('adapter_agy', 'agy 凭据边界独立，不与 gemini 混用'),
    descriptor('adapter_dsh', 'dsh 凭据边界独立（BYOK）'),
  ]
}

export function reportsFromDescriptors(descriptors: AdapterDescriptor[]): Map<AdapterId, CapabilityReport> {
  const map = new Map<AdapterId, CapabilityReport>()
  for (const d of descriptors) {
    map.set(d.adapterId, {
      schemaVersion: 'runtime/v1',
      adapterId: d.adapterId,
      supportedVersion: d.supportedVersion,
      platform: d.platform,
      capabilities: d.capabilities,
      requiredCapabilities: [],
      unsupportedRequired: [],
      limits: { maxOutputBytes: 1_000_000 },
      reportHash: hashCanonical({ adapterId: d.adapterId, caps: d.capabilities }),
    })
  }
  return map
}

export interface FakeWorld {
  clock: DeterministicClock
  ids: IdFactory
  audit: AuditCollector
  runtime: FakeRuntime
  owner: OwnerState
  nodes: FakeNodeManager
  backup: FakeBackupManager
  cli: FakeCli
  adapters: AdapterRegistry
}

export function makeWorld(overrides: { chainKind?: string; accounts?: AccountRefMetadata[] } = {}): FakeWorld {
  const clock = makeClock()
  const ids = makeIds()
  const audit = makeAuditCollector(clock, ids, DEVICE_ID, SESSION_REF)
  const descriptors = defaultDescriptors()
  const adapters = makeAdapterRegistry(ids, descriptors)
  const accounts = overrides.accounts ?? [makeAccountRef()]
  const runtime = makeFakeRuntime({
    clock,
    ids,
    audit,
    deviceId: DEVICE_ID,
    sessionRef: SESSION_REF,
    accounts,
    evidence: new Map(),
    activeAdapter: 'adapter_dsh',
    adapterReports: reportsFromDescriptors(descriptors),
    chainKind: overrides.chainKind,
  })
  const owner = makeOwnerState(ids, audit, {
    sessionId: SESSION_REF,
    ownerMode: 'runtime_native',
    accountRef: accounts[0]?.accountRef ?? null,
    state: 'RUNTIME_NATIVE',
    explicit: true,
    pendingRuns: 0,
    pendingToolCalls: 0,
    reasonCode: null,
  })
  const nodes = makeNodeManager(clock, ids, audit)
  const backup = makeBackupManager(clock, ids, audit)
  const cli = makeFakeCli(ids, audit, {
    allowedCommands: new Set(['npm', 'node', 'git', 'ls']),
    envAllowList: new Set(['HOME', 'PATH', 'LANG']),
    knownCredentialRoots: ['config/byok'],
    workdirRoot: 'workspace',
  })
  return { clock, ids, audit, runtime, owner, nodes, backup, cli, adapters }
}

export type { AccountCapabilityKey, OwnerMode }
