/**
 * 节点登记规则（§5.10.1、FT-H01）：role 闭集与 deviceKind 闭集交叉解耦；
 * macos_air_m3 为保留位，不进入验收能力位。纯函数。
 */
import { DEVICE_KINDS, NODE_ROLES, type DeviceKind, type NodeRole } from '../../contracts/enums.js'
import type { RuleResult, AuditInput } from '../route/result.js'
import { failRule, passRule } from '../route/result.js'

export interface RegistrationInput {
  id: string
  alias: string
  deviceKind: DeviceKind
  role: NodeRole
}

export function isValidRole(role: string): role is NodeRole {
  return (NODE_ROLES as readonly string[]).includes(role)
}

export function isValidDeviceKind(kind: string): kind is DeviceKind {
  return (DEVICE_KINDS as readonly string[]).includes(kind)
}

/** mac 保留位：不列为当前验收能力承诺。 */
export function isReservedDevice(kind: DeviceKind): boolean {
  return kind === 'macos_air_m3'
}

export function registerNode(input: RegistrationInput): RuleResult<RegistrationInput> {
  const audit: AuditInput = {
    eventType: 'device_enroll',
    outcome: 'success',
    reasonCode: null,
    subjectRef: { kind: 'node', id: input.id },
    detail: null,
  }

  if (!isValidRole(input.role)) {
    return failRule(
      'CONTRACT_ENUM_UNKNOWN',
      input,
      { ...audit, outcome: 'denied', reasonCode: 'CONTRACT_ENUM_UNKNOWN', detail: `role 闭集外: ${input.role}` },
    )
  }
  if (!isValidDeviceKind(input.deviceKind)) {
    return failRule(
      'CONTRACT_ENUM_UNKNOWN',
      input,
      { ...audit, outcome: 'denied', reasonCode: 'CONTRACT_ENUM_UNKNOWN', detail: `deviceKind 闭集外: ${input.deviceKind}` },
    )
  }
  return passRule(input, { ...audit, detail: `登记 ${input.role} / ${input.deviceKind}${isReservedDevice(input.deviceKind) ? '（reserved，不进验收能力位）' : ''}` })
}
