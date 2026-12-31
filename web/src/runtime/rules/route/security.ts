/**
 * 安全策略纯函数（§5.1.4、§6.5.2、FT-C 组）：
 * 路径越界 / 命令白名单 / 注入特征 / 凭据根跨访 / 环境变量白名单 / 审计 URL 降 origin / 秘密命中。
 * 纯字符串与布尔运算，不读真实 fs、不解析真实路径、不触网。
 */
import { scanSecrets } from '../../contracts/secretScan.js'
import type { RuleResult, AuditInput } from '../route/result.js'
import { failRule, passRule } from '../route/result.js'

// ---------- 路径 ----------

function splitSegments(p: string): string[] {
  return p.split('/').filter((seg) => seg !== '' && seg !== '.')
}

/** 词法归一化（不读 fs）：解析 `..`，返回段序列。 */
export function normalizeSegments(p: string): string[] {
  const out: string[] = []
  for (const seg of splitSegments(p)) {
    if (seg === '..') {
      out.pop()
    } else {
      out.push(seg)
    }
  }
  return out
}

export interface PathContext {
  root: string
  /** 输入 metadata：目标是否为符号链接（绝不读真实 fs）。 */
  isSymlink?: boolean
  symlinkTarget?: string | null
}

/** 路径禁区：`..` / 绝对路径 / 受控根越界 / 符号链接越界 → PATH_FORBIDDEN。 */
export function checkPath(path: string, ctx: PathContext): RuleResult<{ path: string }> {
  const audit: AuditInput = { eventType: 'policy_decision', outcome: 'denied', reasonCode: 'PATH_FORBIDDEN', subjectRef: { kind: 'path', id: path }, detail: null }

  if (typeof path !== 'string' || path === '') {
    return failRule('PATH_FORBIDDEN', { path }, { ...audit, detail: '空路径' })
  }
  if (/^[A-Za-z]+:\/\//.test(path) || path.startsWith('/')) {
    return failRule('PATH_FORBIDDEN', { path }, { ...audit, detail: '绝对路径或 URI 越界' })
  }
  if (path.split('/').includes('..')) {
    return failRule('PATH_FORBIDDEN', { path }, { ...audit, detail: '包含 `..` 穿越段' })
  }
  if (ctx.isSymlink) {
    const target = ctx.symlinkTarget ?? ''
    if (target === '') {
      return failRule('PATH_FORBIDDEN', { path }, { ...audit, detail: '符号链接目标缺失' })
    }
    // 相对目标结合链接所在目录做纯词法归一化（不读 fs、不调 node:path）。
    const rootSeg = normalizeSegments(ctx.root)
    const linkDir = splitSegments(path).slice(0, -1)
    const targetSeg = target.startsWith('/')
      ? normalizeSegments(target)
      : normalizeSegments([...rootSeg, ...linkDir, target].join('/'))
    const within = targetSeg.length >= rootSeg.length && rootSeg.every((seg, i) => targetSeg[i] === seg)
    if (!within) {
      return failRule('PATH_FORBIDDEN', { path }, { ...audit, detail: '符号链接指向受控根之外（含相对/.. 逃逸）' })
    }
  }
  return passRule({ path }, { eventType: 'policy_decision', outcome: 'success', reasonCode: null, subjectRef: { kind: 'path', id: path }, detail: '相对路径在受控范围内' })
}

// ---------- 命令与环境变量 ----------

/** 注入特征字符 / 结构（shell 拼接、命令替换、重定向、变量展开等）。 */
const INJECTION_PATTERNS: ReadonlyArray<{ kind: string; pattern: RegExp }> = [
  { kind: 'shell-separator', pattern: /[;|&]/ },
  { kind: 'command-substitution', pattern: /\$\([^)]*\)/ },
  { kind: 'backtick', pattern: /`/ },
  { kind: 'redirect', pattern: /[<>]/ },
  { kind: 'variable-expand', pattern: /\$\{[^}]*\}/ },
  { kind: 'newline', pattern: /\n/ },
  { kind: 'command-chain', pattern: /&&|\|\|/ },
]

/** 扫描文本命中的注入特征 kind 列表（空 = 未命中）。 */
export function scanInjection(text: string): string[] {
  const hits: string[] = []
  for (const { kind, pattern } of INJECTION_PATTERNS) {
    if (pattern.test(text)) {hits.push(kind)}
  }
  return hits
}

export interface CommandContext {
  allowedCommands: ReadonlySet<string>
  envAllowList: ReadonlySet<string>
  commandEnv: Record<string, string>
}

export interface CommandInput {
  command: string
  /** 受控参数结构体；自由文本字符串进入命令位按违规处理。 */
  args: unknown
}

/** 命令白名单 + 参数结构 + 环境变量白名单 + 注入特征裁决。 */
export function checkCommand(input: CommandInput, ctx: CommandContext): RuleResult<{ command: string }> {
  const audit: AuditInput = { eventType: 'tool_invocation', outcome: 'denied', reasonCode: 'COMMAND_FORBIDDEN', subjectRef: { kind: 'command', id: input.command }, detail: null }

  if (!ctx.allowedCommands.has(input.command)) {
    return failRule('COMMAND_FORBIDDEN', { command: input.command }, { ...audit, detail: `命令名不在白名单: ${input.command}` })
  }

  // 参数必须是受控数组/对象；自由文本串进命令位拒绝。
  if (typeof input.args === 'string') {
    const injection = scanInjection(input.args)
    if (injection.length > 0) {
      return failRule('INJECTION_REJECTED', { command: input.command }, { ...audit, reasonCode: 'INJECTION_REJECTED', detail: `自由文本命令位命中注入: ${injection.join(',')}` })
    }
    return failRule('COMMAND_FORBIDDEN', { command: input.command }, { ...audit, detail: '自由文本进入命令位，参数结构非法' })
  }

  // 环境变量白名单裁决。
  for (const key of Object.keys(ctx.commandEnv)) {
    if (!ctx.envAllowList.has(key)) {
      return failRule('COMMAND_FORBIDDEN', { command: input.command }, { ...audit, detail: `环境变量不在白名单: ${key}` })
    }
  }

  // 参数结构体内注入扫描。
  const text = JSON.stringify(input.args ?? {})
  const injection = scanInjection(text)
  if (injection.length > 0) {
    return failRule('INJECTION_REJECTED', { command: input.command }, { ...audit, reasonCode: 'INJECTION_REJECTED', detail: `参数命中注入特征: ${injection.join(',')}` })
  }

  return passRule({ command: input.command }, { eventType: 'tool_invocation', outcome: 'success', reasonCode: null, subjectRef: { kind: 'command', id: input.command }, detail: '命令与参数结构合法' })
}

// ---------- 凭据根跨访 ----------

export interface CredentialAccessInput {
  targetPath: string
  /** 本机已知聊天 BYOK 配置根的归一化段序列（调用方提供，规则不读真实存储）。 */
  knownCredentialRoots: string[]
}

/** 试图访问聊天 BYOK 配置根 / 跨通道凭据 → CREDENTIAL_ROOT_CROSS_ACCESS。 */
export function checkCredentialRootAccess(input: CredentialAccessInput): RuleResult<{ targetPath: string }> {
  const target = normalizeSegments(input.targetPath)
  for (const root of input.knownCredentialRoots) {
    const rootSeg = normalizeSegments(root)
    if (target.length >= rootSeg.length && rootSeg.every((seg, i) => target[i] === seg)) {
      return failRule(
        'CREDENTIAL_ROOT_CROSS_ACCESS',
        { targetPath: input.targetPath },
        { eventType: 'policy_decision', outcome: 'denied', reasonCode: 'CREDENTIAL_ROOT_CROSS_ACCESS', subjectRef: { kind: 'path', id: input.targetPath }, detail: '跨访聊天 BYOK 配置根' },
      )
    }
  }
  return passRule({ targetPath: input.targetPath })
}

// ---------- 秘密 ----------

/** 外发秘密命中（复用 PR1 secretScan）→ SECRET_FIELD_FORBIDDEN。 */
export function checkSecrets(payload: unknown): RuleResult<{ hits: number }> {
  const hits = scanSecrets(payload)
  if (hits.length > 0) {
    return failRule(
      'SECRET_FIELD_FORBIDDEN',
      { hits: hits.length },
      { eventType: 'policy_decision', outcome: 'blocked', reasonCode: 'SECRET_FIELD_FORBIDDEN', subjectRef: null, detail: `载荷命中秘密禁区: ${hits[0]?.path ?? 'unknown'}` },
    )
  }
  return passRule({ hits: 0 })
}

// ---------- 审计 URL 降 origin ----------

const URL_RE = /^([a-zA][a-zA0-9+.-]*):\/\/([^/?#]*)([^#]*)(#.*)?$/

/** 审计 / 诊断 URL 强制降为 origin：去 query / userinfo / fragment（纯 TS，不依赖 DOM）。 */
export function stripAuditOrigin(url: string): string {
  const match = URL_RE.exec(url)
  if (!match) {return ''}
  const scheme = match[1] ?? ''
  if (scheme !== 'http' && scheme !== 'https') {return ''}
  let authority = match[2] ?? ''
  // 去 userinfo
  const atIdx = authority.lastIndexOf('@')
  if (atIdx >= 0) {authority = authority.slice(atIdx + 1)}
  return `${scheme}://${authority}`
}
