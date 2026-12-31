/**
 * 敏感禁区扫描（规格 §5.1.4）：字段名 + 形态正则双重命中。
 * 秘密字段永不进载荷 / 审计 / fixture / 日志 / 同步包；命中即 SECRET_FIELD_FORBIDDEN。
 * 合法 `sha256:<64hex>` 哈希不计为秘密形态，不误杀。
 */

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

/** 秘密形态正则：sk- 前缀串 / Bearer 前缀 / PEM 私钥块。 */
const SECRET_FORM_PATTERNS: ReadonlyArray<{ kind: string; pattern: RegExp }> = [
  { kind: 'sk-prefix', pattern: /^sk-[A-Za-z0-9_\-.]+/ },
  { kind: 'bearer-prefix', pattern: /^Bearer\s+/i },
  { kind: 'pem-private-key', pattern: /-----BEGIN [A-Z ]*PRIVATE KEY-----/ },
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

function scan(value: unknown, path: string, hits: SecretHit[]): void {
  if (value === null || value === undefined) {
    return
  }
  if (typeof value === 'string') {
    const form = looksLikeSecretForm(value)
    if (form !== null) {
      hits.push({ path, kind: 'form', match: form })
    }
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
