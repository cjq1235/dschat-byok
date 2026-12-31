/**
 * 契约 Schema 注册表：从仓库根 contracts/runtime/v1/ 加载 Draft 2020-12 JSON Schema，
 * 提供实体级校验入口。Schema 为唯一事实源；TS 入口结论与 Schema 校验结果双重一致。
 * 本模块只读本地 JSON，不触网、不读凭据、不依赖浏览器 API。
 */
import { readFileSync } from 'node:fs'
import type { ErrorCode } from './codes.js'
import { scanSecrets } from './secretScan.js'
import { validateParsed, type ValidationResult } from './schemaValidator.js'

const CONTRACTS_DIR = new URL('../../../../contracts/runtime/v1/', import.meta.url)

type Schema = Record<string, unknown>

const schemaCache = new Map<string, Schema>()

function loadFile(file: string): Schema {
  const cached = schemaCache.get(file)
  if (cached) {
    return cached
  }
  const text = readFileSync(new URL(file, CONTRACTS_DIR), 'utf8')
  const parsed = JSON.parse(text) as Schema
  schemaCache.set(file, parsed)
  return parsed
}

/** 实体名 → Schema 文件名（不含目录）。新增实体在此登记。 */
export const SCHEMA_FILES: Readonly<Record<string, string>> = {
  'run-handle': 'run-handle.schema.json',
  'cancel-ack': 'cancel-ack.schema.json',
  'account-ref-metadata': 'account-ref-metadata.schema.json',
  'evidence-ref': 'evidence-ref.schema.json',
  'capability-probe-request': 'capability-probe-request.schema.json',
  'run-input': 'run-input.schema.json',
  'execution-profile': 'execution-profile.schema.json',
  'tool-ownership': 'tool-ownership.schema.json',
  'run-event': 'run-event.schema.json',
  evidence: 'evidence.schema.json',
  'learning-checkpoint': 'learning-checkpoint.schema.json',
  'card-draft': 'card-draft.schema.json',
  'card-inbox-item': 'card-inbox-item.schema.json',
  'card-admission': 'card-admission.schema.json',
  error: 'error.schema.json',
  'cancel-request': 'cancel-request.schema.json',
  'capability-report': 'capability-report.schema.json',
  'audit-event': 'audit-event.schema.json',
  'execution-node': 'execution-node.schema.json',
  'node-pairing': 'node-pairing.schema.json',
  'node-lease': 'node-lease.schema.json',
  'backup-record': 'backup-record.schema.json',
  'workspace-checkpoint': 'workspace-checkpoint.schema.json',
  'irreversible-action-policy': 'irreversible-action-policy.schema.json',
  'recovery-record': 'recovery-record.schema.json',
  track: 'track.schema.json',
  task: 'task.schema.json',
  'role-route': 'role-route.schema.json',
  'role-assignment': 'role-assignment.schema.json',
  'fallback-attempt': 'fallback-attempt.schema.json',
  'logical-run': 'logical-run.schema.json',
  attempt: 'attempt.schema.json',
  tombstone: 'tombstone.schema.json',
  'sync-revision': 'sync-revision.schema.json',
  'offline-queue-item': 'offline-queue-item.schema.json',
  'sync-envelope': 'sync-envelope.schema.json',
}

function buildSchemas(): Map<string, Schema> {
  const map = new Map<string, Schema>()
  map.set('common.schema.json', loadFile('common.schema.json'))
  for (const file of Object.values(SCHEMA_FILES)) {
    if (file !== 'common.schema.json') {
      map.set(file, loadFile(file))
    }
  }
  return map
}

function preCheck(value: unknown): ValidationResult | null {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    return null
  }
  const obj = value as Record<string, unknown>
  const secretHits = scanSecrets(value)
  if (secretHits.length > 0) {
    return { ok: false, code: 'SECRET_FIELD_FORBIDDEN', message: `secret hit: ${secretHits[0]?.path ?? 'unknown'}` }
  }
  if ('schemaVersion' in obj && obj.schemaVersion !== 'runtime/v1') {
    return { ok: false, code: 'CONTRACT_VERSION_UNSUPPORTED', message: `unsupported schemaVersion ${String(obj.schemaVersion)}` }
  }
  return null
}

/** 校验已解析的实体对象。 */
export function validateEntity(entity: string, value: unknown): ValidationResult {
  const file = SCHEMA_FILES[entity]
  if (!file) {
    return { ok: false, code: 'CONTRACT_MALFORMED_JSON', message: `unknown entity ${entity}` }
  }
  const pre = preCheck(value)
  if (pre) {
    return pre
  }
  const root = loadFile(file)
  return validateParsed(value, root, buildSchemas())
}

/** 校验原始 JSON 文本：解析、深度/秘密/版本/结构依次判定。 */
export function validateRaw(entity: string, rawText: string): ValidationResult {
  let value: unknown
  try {
    value = JSON.parse(rawText)
  } catch (err) {
    return { ok: false, code: 'CONTRACT_MALFORMED_JSON', message: `invalid JSON: ${(err as Error).message}` }
  }
  const pre = preCheck(value)
  if (pre) {
    return pre
  }
  const file = SCHEMA_FILES[entity]
  if (!file) {
    return { ok: false, code: 'CONTRACT_MALFORMED_JSON', message: `unknown entity ${entity}` }
  }
  return validateParsed(value, loadFile(file), buildSchemas())
}

/** 供结构测试 / 证据报告枚举使用的实体名列表。 */
export function listEntities(): readonly string[] {
  return Object.keys(SCHEMA_FILES)
}

export type { ValidationResult, ErrorCode }
