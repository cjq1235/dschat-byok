/**
 * 敏感禁区扫描（规格 §5.1.4）：字段名 + 形态正则双重命中。
 * 秘密形态：`sk-` 前缀串、`Bearer ` 前缀、PEM 私钥块、长十六进制令牌串、长 Base64 令牌串；
 * URL 查询串按参数拆分后套用同一套令牌形态正则；敏感参数名（token/secret/password/key 等）
 * 携带令牌形态值同样命中。合法 `sha256:<64hex>` 哈希不计为秘密形态，不误杀。
 */
import { parseQueryParams } from './urlGuard.js'

/** 禁区字段名清单（小写比对；§5.1.4）。 */
export const SECRET_FIELD_NAMES = [
  'apikey',
  'accesstoken',
  'refreshtoken',
  'idtoken',
  'secret',
  'password',
  'passphrase',
  'privatekey',
  'sshprivatekey',
  'cookie',
  'authorization',
  'bearer',
  'headervalue',
  'hftoken',
  'envtoken',
] as const

/** 查询串中视为敏感的参数名（小写比对；§5.1.4 令牌/密码类参数）。 */
const SENSITIVE_QUERY_PARAM_NAMES = new Set([
  'token',
  'secret',
  'password',
  'passphrase',
  'key',
  'apikey',
  'accesskey',
  'accesstoken',
  'refreshtoken',
  'idtoken',
  'authorization',
  'cookie',
  'bearer',
  'hftoken',
  'envtoken',
])

/** 秘密形态正则：sk- 前缀串 / Bearer 前缀 / PEM 私钥块 / 长十六进制 / 长 Base64。 */
const SECRET_FORM_PATTERNS: ReadonlyArray<{ kind: string; pattern: RegExp }> = [
  { kind: 'sk-prefix', pattern: /^sk-[A-Za-z0-9_\-.]+/ },
  { kind: 'bearer-prefix', pattern: /^Bearer\s+/i },
  { kind: 'pem-private-key', pattern: /-----BEGIN [A-Z ]*PRIVATE KEY-----/ },
  { kind: 'bare-hex-token', pattern: /^[0-9a-fA-F]{32,}$/ },
  { kind: 'long-base64-token', pattern: /^(?=.*[0-9+/=])[A-Za-z0-9+/=_-]{40,}$/ },
]

/** 合法哈希形态：sha256:<64hex>，不算裸令牌。 */
const HASH_PATTERN = /^sha256:[0-9a-f]{64}$/

export interface SecretHit {
  /** 命中位置（点号路径，数组下标以 [] 标注）。 */
  path: string
  kind: 'field' | 'form'
  match: string
}

function looksLikeSecretForm(value: string): string | null {
  if (HASH_PATTERN.test(value)) {
    return null
  }
  for (const { kind, pattern } of SECRET_FORM_PATTERNS) {
    if (pattern.test(value)) {
      return kind
    }
  }
  return null
}

/** 扫描单个字符串值；URL 额外拆分查询串参数值逐一套用形态正则。 */
function scanString(value: string, path: string, hits: SecretHit[]): void {
  const form = looksLikeSecretForm(value)
  if (form !== null) {
    hits.push({ path, kind: 'form', match: form })
    return
  }
  for (const param of parseQueryParams(value)) {
    if (param.value === '') {
      continue
    }
    const paramForm = looksLikeSecretForm(param.value)
    if (paramForm !== null) {
      hits.push({ path: `${path}?${param.name}`, kind: 'form', match: paramForm })
      continue
    }
    if (SENSITIVE_QUERY_PARAM_NAMES.has(param.name.toLowerCase())) {
      hits.push({ path: `${path}?${param.name}`, kind: 'form', match: 'sensitive-query-param' })
    }
  }
}

function scan(value: unknown, path: string, hits: SecretHit[]): void {
  if (value === null || value === undefined) {
    return
  }
  if (typeof value === 'string') {
    scanString(value, path, hits)
    return
  }
  if (typeof value === 'number' || typeof value === 'boolean') {
    return
  }
  if (Array.isArray(value)) {
    value.forEach((item, index) => scan(item, `${path}[${index}]`, hits))
    return
  }
  if (typeof value === 'object') {
    for (const [key, item] of Object.entries(value as Record<string, unknown>)) {
      const childPath = path === '' ? key : `${path}.${key}`
      if ((SECRET_FIELD_NAMES as readonly string[]).includes(key.toLowerCase())) {
        hits.push({ path: childPath, kind: 'field', match: key })
      }
      scan(item, childPath, hits)
    }
  }
}

/** 递归扫描整条载荷；返回全部命中（空数组 = 未命中）。 */
export function scanSecrets(value: unknown): SecretHit[] {
  const hits: SecretHit[] = []
  scan(value, '', hits)
  return hits
}

/** 是否命中任一禁区（字段名或形态）。 */
export function containsSecret(value: unknown): boolean {
  return scanSecrets(value).length > 0
}
