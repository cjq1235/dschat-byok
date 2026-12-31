/**
 * 能力三源交集（§5.9.4、FT-D06/D14）：
 * ExecutionProfile.capabilities ∩ AccountRefMetadata.capabilities ∩ probe.supported；
 * unknown/false 按最保守 false；任一必需能力不满足 → CAPABILITY_UNSUPPORTED + 零出站，
 * 状态转 OWNER_BLOCKED；能力失败码不用 OWNER_BLOCKED_ERROR。
 */
import { ACCOUNT_CAPABILITY_KEYS, type AccountCapabilityKey } from '../../contracts/enums.js'
import type { RuleResult, AuditInput } from '../route/result.js'
import { failRule, passRule } from '../route/result.js'

export interface CapabilityInputs {
  profile: {
    profileId?: string
    capabilities: Partial<Record<AccountCapabilityKey, boolean>>
    requiredCapabilities: AccountCapabilityKey[]
    requiresStructuredOutput?: boolean
  }
  account: { capabilities: Partial<Record<AccountCapabilityKey, boolean>> } | null
  probe: { supported: Partial<Record<AccountCapabilityKey, boolean | 'unknown'>> } | null
}

export interface CapabilityDecision {
  outbound: boolean
  unsupportedRequired: AccountCapabilityKey[]
  resolved: Record<AccountCapabilityKey, boolean>
}

function truthy(v: unknown): boolean {
  return v === true
}

/** 三源裁决单能力位：任一源 unknown/false 即保守 false。 */
export function resolveCapability(profile: boolean, account: boolean | undefined, probe: boolean | 'unknown' | undefined): boolean {
  return truthy(profile) && truthy(account) && probe === true
}

export function decideCapabilities(inputs: CapabilityInputs): RuleResult<CapabilityDecision> {
  const resolved = {} as Record<AccountCapabilityKey, boolean>
  const unsupported: AccountCapabilityKey[] = []
  const required = new Set<AccountCapabilityKey>(inputs.profile.requiredCapabilities)

  for (const cap of ACCOUNT_CAPABILITY_KEYS) {
    const p = inputs.profile.capabilities[cap]
    const a = inputs.account?.capabilities[cap]
    const s = inputs.probe?.supported[cap]
    const ok = resolveCapability(p === true, a, s)
    resolved[cap] = ok
    if (required.has(cap) && !ok) {
      unsupported.push(cap)
    }
  }

  // 结构化输出需求：requiresStructuredOutput=true 时必须支持 structuredOutput。
  if (inputs.profile.requiresStructuredOutput && !resolved.structuredOutput) {
    if (!unsupported.includes('structuredOutput')) {unsupported.push('structuredOutput')}
  }

  const decision: CapabilityDecision = {
    outbound: unsupported.length === 0,
    unsupportedRequired: [...unsupported],
    resolved,
  }

  if (unsupported.length > 0) {
    const audit: AuditInput = {
      eventType: 'gate_decision',
      outcome: 'blocked',
      reasonCode: 'CAPABILITY_UNSUPPORTED',
      subjectRef: { kind: 'profile', id: inputs.profile.profileId ?? '' },
      detail: `能力三源交集不满足：${unsupported.join(', ')}`,
    }
    return failRule('CAPABILITY_UNSUPPORTED', decision, audit)
  }
  return passRule(decision)
}
