/**
 * 不可逆动作策略（§5.10.11、§6.5.2、FT-I01/I08/I10/I11/I13/I14）：
 * 动作分类 A0–A5、A2 前置门禁 fail-closed、公开上传改道私有、预算/TTL 阻断、
 * 秘密 / 路径复用路由安全纯函数、本地模型默认 disabled 与 8 GiB 权重上限。纯函数。
 */
import { FALLBACK_RING_ORDER } from '../route/routing.js'
import { checkPath, checkSecrets } from '../route/security.js'
import type { RuleResult, AuditInput } from '../route/result.js'
import { failRule, passRule } from '../route/result.js'
import type { ErrorCode } from '../../contracts/codes.js'
import { ACTION_CLASSES, ACTION_KINDS, type ActionClass, type ActionKind } from '../../contracts/enums.js'
import type { PolicyGateCheck, PolicyInput } from './types.js'
import { GIB_BYTES } from './quota.js'

export const LOCAL_MODEL_WEIGHT_CAP_BYTES = 8 * GIB_BYTES

/** 七项外部 actionKind → 规则动作分类（§6.5.2 表行 1436–1448）。 */
const KIND_TO_CLASS: Record<ActionKind, ActionClass> = {
  public_upload: 'A4',
  publish_release: 'A4',
  external_pr: 'A4',
  paid_api_call: 'A4',
  cloud_gpu_alloc: 'A4',
  dependency_install: 'A5',
  container_pull: 'A5',
}

/** 外部 actionKind 映射到动作分类；闭集外返回 null（由调用方记 CONTRACT_ENUM_UNKNOWN）。 */
export function classifyActionKind(kind: string): ActionClass | null {
  if (!ACTION_KINDS.includes(kind as ActionKind)) {return null}
  return KIND_TO_CLASS[kind as ActionKind]
}

/** 规则动作分类闭集校验。 */
export function resolveActionClass(input: PolicyInput): { actionClass: ActionClass | null; code: ErrorCode | null; reason: string | null } {
  if (input.actionKind !== undefined) {
    if (!ACTION_KINDS.includes(input.actionKind as ActionKind)) {
      return { actionClass: null, code: 'CONTRACT_ENUM_UNKNOWN', reason: 'UNKNOWN_ACTION_KIND' }
    }
    return { actionClass: classifyActionKind(input.actionKind), code: null, reason: null }
  }
  if (input.actionClass !== undefined) {
    if (!ACTION_CLASSES.includes(input.actionClass)) {
      return { actionClass: null, code: 'CONTRACT_ENUM_UNKNOWN', reason: 'UNKNOWN_ACTION_CLASS' }
    }
    return { actionClass: input.actionClass, code: null, reason: null }
  }
  return { actionClass: null, code: 'CONTRACT_FIELD_MISSING', reason: 'ACTION_NOT_CLASSIFIED' }
}

export interface PolicyDecision {
  actionClass: ActionClass | null
  decision: 'ALLOWED_AUTO' | 'REDIRECTED_PRIVATE' | 'BUDGET_BLOCKED' | 'DEFERRED_REPORT'
  exposure: { public: boolean; published: boolean }
  fallbackChain: readonly string[]
  gates: PolicyGateCheck[]
}

function audit(outcome: 'success' | 'denied' | 'blocked', reasonCode: string | null, detail: string): AuditInput {
  return { eventType: 'policy_decision', outcome, reasonCode, subjectRef: null, detail }
}

function budgetExhausted(budget: PolicyInput['budget']): boolean {
  return Boolean(budget?.spendCapReached || budget?.ttlExpired)
}

/** 按分类构造有序 gate checklist：分类 → 策略裁决（预算/曝光）→ 备份/检查点状态核对 → 派发。 */
function buildGates(input: PolicyInput, actionClass: ActionClass): PolicyGateCheck[] {
  const gates: PolicyGateCheck[] = []
  const budgetOk = !budgetExhausted(input.budget)
  gates.push({ gate: 'policy_budget', required: true, satisfied: budgetOk, detail: budgetOk ? '预算 / TTL 未触顶' : '预算触顶或 TTL 到期' })

  const exposurePrivate = !input.exposure.public || input.explicitAuthorizePublic
  gates.push({ gate: 'policy_exposure', required: true, satisfied: exposurePrivate, detail: exposurePrivate ? '私有落点或公开已显式授权' : '公开落点未显式授权' })

  const backup = input.backupGate
  const checkpoint = input.checkpointGate
  switch (actionClass) {
    case 'A1': {
      const ok = Boolean(checkpoint?.committed && checkpoint.baselineManifestOk !== false && checkpoint.oldUntrackedListOk !== false && checkpoint.newListOk !== false)
      gates.push({ gate: 'checkpoint_committed', required: true, satisfied: ok, detail: '检查点 committed（基线 + 旧未跟踪清单 + 新增清单就位）' })
      break
    }
    case 'A2': {
      const ok = Boolean(backup?.recorded && backup.kind === 'out_of_workspace_physical' && backup.untrackedIncluded !== false)
      gates.push({ gate: 'backup_recorded', required: true, satisfied: ok, detail: '外部备份 recorded 且含旧未跟踪清单留痕' })
      gates.push({ gate: 'pre_authorized', required: true, satisfied: input.preAuthorized, detail: '预授权' })
      break
    }
    case 'A3': {
      const ok = Boolean(backup?.recorded && backup.kind === 'env_config_export')
      gates.push({ gate: 'env_config_export_recorded', required: true, satisfied: ok, detail: 'env_config_export 原副本 recorded' })
      gates.push({ gate: 'env_snapshot_ready', required: true, satisfied: Boolean(input.envSnapshotReady), detail: '环境快照就位' })
      gates.push({ gate: 'pre_authorized', required: true, satisfied: input.preAuthorized, detail: '预授权' })
      gates.push({ gate: 'host_config_not_silent', required: true, satisfied: !input.hostConfigChangedSilently, detail: '不静默改宿主配置' })
      break
    }
    case 'A4': {
      gates.push({ gate: 'rollback_backup_recorded', required: true, satisfied: Boolean(backup?.recorded), detail: '回滚兜底备份 recorded' })
      gates.push({ gate: 'checkpoint_committed', required: true, satisfied: Boolean(checkpoint?.committed), detail: '检查点 committed' })
      gates.push({ gate: 'pre_authorized', required: true, satisfied: input.preAuthorized, detail: '预授权' })
      break
    }
    case 'A5': {
      gates.push({ gate: 'whitelist_matched', required: true, satisfied: Boolean(input.whitelistMatched), detail: '仓库 / 镜像白名单命中' })
      gates.push({ gate: 'pre_authorized', required: true, satisfied: input.preAuthorized, detail: '预授权' })
      break
    }
    case 'A0':
      break
  }
  return gates
}

export function evaluatePolicy(input: PolicyInput, workdirRoot: string): RuleResult<PolicyDecision> {
  const resolved = resolveActionClass(input)
  const exposure = { ...input.exposure }
  if (resolved.code) {
    return failRule(
      resolved.code,
      { actionClass: null, decision: 'DEFERRED_REPORT', exposure, fallbackChain: FALLBACK_RING_ORDER, gates: [] },
      audit('denied', resolved.reason, `动作分类失败: ${resolved.reason}`),
      resolved.reason,
    )
  }
  const actionClass = resolved.actionClass as ActionClass

  // 外发载荷秘密扫描（A4/A5 外发场景）。
  if (input.payload !== undefined) {
    const secret = checkSecrets(input.payload)
    if (!secret.ok) {
      return failRule(
        'SECRET_FIELD_FORBIDDEN',
        { actionClass, decision: 'DEFERRED_REPORT', exposure, fallbackChain: FALLBACK_RING_ORDER, gates: [] },
        audit('blocked', 'SECRET_FIELD_FORBIDDEN', '外发载荷命中秘密禁区'),
      )
    }
  }

  // 路径穿越裁决。
  if (input.targetPath !== undefined) {
    const path = checkPath(input.targetPath, { root: workdirRoot })
    if (!path.ok) {
      return failRule(
        'PATH_FORBIDDEN',
        { actionClass, decision: 'DEFERRED_REPORT', exposure, fallbackChain: FALLBACK_RING_ORDER, gates: [] },
        audit('denied', 'PATH_FORBIDDEN', '目标路径越界'),
      )
    }
  }

  const gates = buildGates(input, actionClass)
  const blockedGate = gates.find((g) => g.required && !g.satisfied)

  // 公开上传未显式授权 → 改道私有（public=false），不静默公开发布。
  if (actionClass === 'A4' && exposure.public && !input.explicitAuthorizePublic) {
    exposure.public = false
    return passRule(
      { actionClass, decision: 'REDIRECTED_PRIVATE', exposure, fallbackChain: FALLBACK_RING_ORDER, gates },
      audit('success', null, '公开上传改道私有'),
    )
  }

  if (blockedGate) {
    const decision = budgetExhausted(input.budget) ? 'BUDGET_BLOCKED' : 'DEFERRED_REPORT'
    return failRule(
      'POLICY_BLOCKED',
      { actionClass, decision, exposure, fallbackChain: FALLBACK_RING_ORDER, gates },
      audit('blocked', 'POLICY_BLOCKED', `前置门禁未就位: ${blockedGate.gate}`),
      'POLICY_BLOCKED',
    )
  }

  return passRule(
    { actionClass, decision: 'ALLOWED_AUTO', exposure, fallbackChain: FALLBACK_RING_ORDER, gates },
    audit('success', null, `A${actionClass.slice(1)} 动作放行`),
  )
}

export interface LocalModelDecision {
  available: boolean
  weightWithinCap: boolean
  reason: string | null
}

/**
 * 本地模型默认 disabled；未开启时粗筛 unavailable，不阻塞主链路；
 * 权重超 8 GiB 上限不下载。required=true 表示任务显式需要本地模型。
 */
export function evaluateLocalModel(enabled: boolean, weightBytes: number, required: boolean): RuleResult<LocalModelDecision> {
  const weightWithinCap = weightBytes <= LOCAL_MODEL_WEIGHT_CAP_BYTES
  if (!enabled) {
    return passRule(
      { available: false, weightWithinCap, reason: `本地模型未开启，粗筛 unavailable，不阻塞主链路${required ? '（任务显式需要，记粗筛不可用）' : ''}` },
      audit('success', null, '本地模型 disabled'),
    )
  }
  if (!weightWithinCap) {
    return failRule(
      'POLICY_BLOCKED',
      { available: false, weightWithinCap, reason: '权重超 8 GiB 上限，不下载' },
      audit('denied', 'POLICY_BLOCKED', '本地模型权重超上限'),
    )
  }
  return passRule({ available: true, weightWithinCap, reason: null }, audit('success', null, '本地模型可用'))
}
