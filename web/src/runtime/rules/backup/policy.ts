/**
 * 不可逆动作策略（§5.10.11、§6.5.2、FT-I01/I08/I10/I11/I13/I14）：
 * 动作分类 A0–A5、A2 前置门禁 fail-closed、公开上传改道私有、预算/TTL 阻断、
 * 秘密 / 路径复用路由安全纯函数、本地模型默认 disabled 与 8 GiB 权重上限。纯函数。
 */
import { FALLBACK_RING_ORDER } from '../route/routing.js'
import { checkPath, checkSecrets } from '../route/security.js'
import type { RuleResult, AuditInput } from '../route/result.js'
import { failRule, passRule } from '../route/result.js'
import type { ActionClass, PolicyInput } from './types.js'
import { GIB_BYTES } from './quota.js'

export const ACTION_CLASSIFICATION: Record<string, ActionClass> = {
  query: 'A0',
  search: 'A0',
  inspect: 'A0',
  list: 'A0',
  read: 'A0',
  append_card: 'A1',
  append_checkpoint: 'A1',
  append_evidence: 'A1',
  append_note: 'A1',
  delete: 'A2',
  overwrite: 'A2',
  replace: 'A2',
  clean: 'A2',
  reclaim: 'A2',
  upload: 'A3',
  publish: 'A3',
  export: 'A3',
  sync: 'A3',
  call_model: 'A4',
  call_agent: 'A4',
  call_tool: 'A4',
  switch_channel: 'A5',
  switch_owner: 'A5',
  switch_account: 'A5',
  start_session: 'A5',
  revoke: 'A5',
}

export const LOCAL_MODEL_WEIGHT_CAP_BYTES = 8 * GIB_BYTES

export function classifyAction(kind: string): ActionClass | null {
  return ACTION_CLASSIFICATION[kind] ?? null
}

export interface PolicyDecision {
  actionClass: ActionClass | null
  decision: 'ALLOWED_AUTO' | 'REDIRECTED_PRIVATE' | 'BUDGET_BLOCKED' | 'DEFERRED_REPORT'
  exposure: { public: boolean; published: boolean }
  fallbackChain: readonly string[]
}

function audit(outcome: 'success' | 'denied' | 'blocked', reasonCode: string | null, detail: string): AuditInput {
  return { eventType: 'policy_decision', outcome, reasonCode, subjectRef: null, detail }
}

export function evaluatePolicy(input: PolicyInput, workdirRoot: string): RuleResult<PolicyDecision> {
  const actionClass = classifyAction(input.actionKind)
  if (!actionClass) {
    return failRule(
      'POLICY_BLOCKED',
      { actionClass: null, decision: 'DEFERRED_REPORT', exposure: { ...input.exposure }, fallbackChain: FALLBACK_RING_ORDER },
      audit('denied', 'UNKNOWN_ACTION_KIND', `未知 actionKind: ${input.actionKind}`),
      'UNKNOWN_ACTION_KIND',
    )
  }

  // 外发载荷秘密扫描（A3/A4 外发场景）。
  if (input.payload !== undefined) {
    const secret = checkSecrets(input.payload)
    if (!secret.ok) {
      return failRule(
        'SECRET_FIELD_FORBIDDEN',
        { actionClass, decision: 'DEFERRED_REPORT', exposure: { ...input.exposure }, fallbackChain: FALLBACK_RING_ORDER },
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
        { actionClass, decision: 'DEFERRED_REPORT', exposure: { ...input.exposure }, fallbackChain: FALLBACK_RING_ORDER },
        audit('denied', 'PATH_FORBIDDEN', '目标路径越界'),
      )
    }
  }

  // A2 破坏性动作：前置回滚门禁未就位 → fail-closed 阻断。
  if (actionClass === 'A2' && !input.rollbackGate.rollbackReady) {
    return failRule(
      'POLICY_BLOCKED',
      { actionClass, decision: 'DEFERRED_REPORT', exposure: { ...input.exposure }, fallbackChain: FALLBACK_RING_ORDER },
      audit('denied', 'ROLLBACK_GATE_NOT_READY', '破坏性动作前置门禁未就位，阻断'),
      'ROLLBACK_GATE_NOT_READY',
    )
  }

  // 公开上传未显式授权 → 改道私有（public=false），不静默公开发布。
  const exposure = { ...input.exposure }
  if (exposure.public && !input.explicitAuthorizePublic) {
    exposure.public = false
    return passRule(
      { actionClass, decision: 'REDIRECTED_PRIVATE', exposure, fallbackChain: FALLBACK_RING_ORDER },
      audit('success', null, '公开上传改道私有'),
    )
  }

  // 预算触顶 / TTL 到期 → 阻断。
  if (input.budget?.spendCapReached || input.budget?.ttlExpired) {
    return failRule(
      'POLICY_BLOCKED',
      { actionClass, decision: 'BUDGET_BLOCKED', exposure, fallbackChain: FALLBACK_RING_ORDER },
      audit('blocked', 'POLICY_BLOCKED', '预算触顶或 TTL 到期'),
    )
  }

  return passRule(
    { actionClass, decision: 'ALLOWED_AUTO', exposure, fallbackChain: FALLBACK_RING_ORDER },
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
