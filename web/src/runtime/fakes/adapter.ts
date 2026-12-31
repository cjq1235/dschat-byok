/**
 * Fake Adapter 注册表（PR3 集成层，§5.12 内部接缝）。
 * AdapterId 闭集 adapter_claude_code/adapter_codex/adapter_gemini/adapter_agy/adapter_dsh；
 * dsh-go 不在闭集，attach 必须拒绝。RawError/stderr 归一为契约 Error，原始错误不流出边界；
 * 401/403/超时/Provider 错不自动换 Adapter/账号/通道；Gemini 与 agy 凭据边界分列声明。
 */
import type { AdapterId, AccountCapabilityKey } from '../contracts/enums.js'
import { ADAPTER_IDS } from '../contracts/enums.js'
import { validateEntity } from '../contracts/schemaRegistry.js'
import type { IdFactory } from './clock.js'
import { hashCanonical } from './clock.js'
import { makeError, ok, fail, type ErrorEnvelope, type PortResult } from './errors.js'
import type { CapabilityProbeRequest, CapabilityReport, AccountCapabilitiesShape } from './types.js'

export interface RawProviderError {
  status?: number
  stderr: string
  kind?: 'auth' | 'timeout' | 'channel' | 'provider' | 'unknown'
}

export interface AdapterDescriptor {
  adapterId: AdapterId
  supportedVersion: string
  platform: 'windows' | 'linux' | 'macos' | 'wsl' | 'container'
  capabilities: AccountCapabilitiesShape
  /** 凭据边界声明：Gemini 与 agy 分列，不混用凭据上下文。 */
  credentialBoundary: string
}

export interface AdapterRegistry {
  list(): AdapterId[]
  probe(adapterId: AdapterId, req: CapabilityProbeRequest): PortResult<CapabilityReport>
  attach(adapterId: string): PortResult<{ adapterId: AdapterId; attached: boolean }>
  describe(adapterId: AdapterId): AdapterDescriptor | null
  normalizeRawError(adapterId: AdapterId, raw: RawProviderError): ErrorEnvelope
}

export function allFalseCaps(): AccountCapabilitiesShape {
  return {
    tools: false, files: false, speech: false, headless: false,
    streaming: false, structuredOutput: false, mcp: false, hooks: false, sessionResume: false,
  }
}

export function makeAdapterRegistry(
  ids: IdFactory,
  descriptors: AdapterDescriptor[],
): AdapterRegistry {
  const byId = new Map<AdapterId, AdapterDescriptor>(descriptors.map((d) => [d.adapterId, d]))

  function buildReport(desc: AdapterDescriptor, required: AccountCapabilityKey[]): CapabilityReport {
    const unsupported = required.filter((c) => desc.capabilities[c] !== true)
    const report: CapabilityReport = {
      schemaVersion: 'runtime/v1',
      adapterId: desc.adapterId,
      supportedVersion: desc.supportedVersion,
      platform: desc.platform,
      capabilities: { ...desc.capabilities },
      requiredCapabilities: [...required],
      unsupportedRequired: unsupported,
      limits: { maxOutputBytes: 1_000_000 },
      reportHash: hashCanonical({ adapterId: desc.adapterId, caps: desc.capabilities, version: desc.supportedVersion }),
    }
    return report
  }

  return {
    list: () => [...byId.keys()],

    probe(adapterId, req) {
      const desc = byId.get(adapterId)
      if (!desc) {
        return fail(makeError(ids, 'CAPABILITY_UNSUPPORTED', `Adapter 未注册: ${adapterId}`))
      }
      const report = buildReport(desc, req.expectedCapabilities)
      const check = validateEntity('capability-report', report)
      if (!check.ok) {
        return fail(makeError(ids, 'CONTRACT_MALFORMED_JSON', `capability-report 非法: ${check.message}`))
      }
      return ok(report)
    },

    attach(adapterId) {
      if (!(ADAPTER_IDS as readonly string[]).includes(adapterId)) {
        // dsh-go 等闭集外标识拒绝；不进入可用 Adapter 列表。
        return fail(makeError(ids, 'CAPABILITY_UNSUPPORTED', `AdapterId 不在闭集: ${adapterId}`))
      }
      const desc = byId.get(adapterId as AdapterId)
      if (!desc) {
        return fail(makeError(ids, 'CAPABILITY_UNSUPPORTED', `Adapter 未注册: ${adapterId}`))
      }
      return ok({ adapterId: desc.adapterId, attached: true })
    },

    describe(adapterId) {
      return byId.get(adapterId) ?? null
    },

    normalizeRawError(adapterId, raw) {
      // 原始 status/stderr 不进入 Error 信封 message；仅归一为契约码。
      const kind = raw.kind ?? (raw.status === 401 || raw.status === 403 ? 'auth' : 'provider')
      let code: Parameters<typeof makeError>[1]
      if (kind === 'auth' && raw.status === 401) {
        code = 'AUTH_UNAUTHENTICATED'
      } else if (kind === 'auth' && raw.status === 403) {
        code = 'AUTH_FORBIDDEN'
      } else if (kind === 'timeout') {
        code = 'RUN_TIMEOUT'
      } else {
        code = 'CHANNEL_UNAVAILABLE'
      }
      const envelope = makeError(ids, code, `Adapter ${adapterId} 通道错误，归一为 ${code}`, null, `raw-kind:${kind}`)
      return envelope
    },
  }
}
