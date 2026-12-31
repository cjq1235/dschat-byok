/**
 * Fake CLI（PR3 集成层）：纯内存参数/白名单/环境变量白名单/注入特征/路径禁区/秘密扫描校验，
 * 脚本化假输出归一；绝不执行真实命令。裁决复用 PR2 rules/route/security 纯函数。
 */
import {
  checkCommand,
  checkPath,
  checkCredentialRootAccess,
  checkSecrets,
} from '../rules/route/security.js'
import type { IdFactory } from './clock.js'
import { makeError, ok, fail, type PortResult } from './errors.js'
import type { AuditCollector } from './audit.js'

export interface CliInput {
  command: string
  args: unknown
  env: Record<string, string>
  /** 命令位携带的目标路径（用于路径禁区与凭据根跨访裁决）。 */
  targetPath?: string
  /** 脚本化假输出（确定性，不触网/不执行）。 */
  scriptedOutput?: string
}

export interface CliConfig {
  allowedCommands: ReadonlySet<string>
  envAllowList: ReadonlySet<string>
  knownCredentialRoots: string[]
  workdirRoot: string
}

export interface FakeCli {
  exec(input: CliInput): PortResult<{ command: string; output: string }>
}

export function makeFakeCli(
  ids: IdFactory,
  audit: AuditCollector,
  config: CliConfig,
): FakeCli {
  if (config.envAllowList.size > 16) {
    throw new Error('envAllowList 超过 16 项闭集上限')
  }

  function record(code: string, detail: string, subjectId: string) {
    audit.record({
      eventType: 'tool_invocation',
      outcome: 'denied',
      reasonCode: code as never,
      subjectRef: { kind: 'command', id: subjectId },
      detail,
    })
  }

  return {
    exec(input) {
      // 命令白名单 + 参数结构 + 注入特征 + 环境变量白名单。
      const commandCheck = checkCommand(input, {
        allowedCommands: config.allowedCommands,
        envAllowList: config.envAllowList,
        commandEnv: input.env,
      })
      if (!commandCheck.ok) {
        const code = commandCheck.code ?? 'COMMAND_FORBIDDEN'
        record(code, commandCheck.audit?.detail ?? '命令被拒', input.command)
        return fail(makeError(ids, code, commandCheck.audit?.detail ?? '命令非法', null))
      }

      // 路径禁区。
      if (input.targetPath !== undefined) {
        const pathCheck = checkPath(input.targetPath, { root: config.workdirRoot })
        if (!pathCheck.ok) {
          record('PATH_FORBIDDEN', pathCheck.audit?.detail ?? '路径越界', input.command)
          return fail(makeError(ids, 'PATH_FORBIDDEN', pathCheck.audit?.detail ?? '路径越界', null))
        }
        const credCheck = checkCredentialRootAccess({ targetPath: input.targetPath, knownCredentialRoots: config.knownCredentialRoots })
        if (!credCheck.ok) {
          record('CREDENTIAL_ROOT_CROSS_ACCESS', credCheck.audit?.detail ?? '跨访 BYOK 配置根', input.command)
          return fail(makeError(ids, 'CREDENTIAL_ROOT_CROSS_ACCESS', credCheck.audit?.detail ?? '凭据根跨访', null))
        }
      }

      // 秘密扫描。
      const secretCheck = checkSecrets(input.args)
      if (!secretCheck.ok) {
        record('SECRET_FIELD_FORBIDDEN', secretCheck.audit?.detail ?? '载荷命中秘密', input.command)
        return fail(makeError(ids, 'SECRET_FIELD_FORBIDDEN', secretCheck.audit?.detail ?? '秘密禁区', null))
      }

      audit.record({
        eventType: 'tool_invocation',
        outcome: 'success',
        reasonCode: null,
        subjectRef: { kind: 'command', id: input.command },
        detail: '命令与参数结构合法（Fake 脚本化输出，未真实执行）',
      })
      return ok({ command: input.command, output: input.scriptedOutput ?? '' })
    },
  }
}
