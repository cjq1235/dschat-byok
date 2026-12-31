/**
 * URL 纯函数守卫（规格 §5.1.4 / §5.6）：
 * - 学习证据（Evidence / CardWebSource）允许保留经校验的 HTTP(S) 完整来源 URL（可带路径与非敏感查询串）；
 * - 禁 userinfo（`https://user:pass@host/` 形态）；
 * - 禁危险协议（ftp / file / javascript / data 等），只允许 http / https；
 * - host 非空；长度上限由 Schema maxLength 2048 约束。
 * 审计 / 诊断记录的 origin 降级由领域层在打包前处理，不在本守卫范围。
 */

const HTTP_URL_RE = /^([a-zA-Z][a-zA-Z0-9+.-]*):\/\/([^/?#]*)([^#]*)(#.*)?$/

/** 校验是否为合法 HTTP(S) URL（无 userinfo、非危险协议、host 非空）。 */
export function isValidHttpUrl(value: string): boolean {
  const match = HTTP_URL_RE.exec(value)
  if (!match) {
    return false
  }
  const scheme = match[1]?.toLowerCase() ?? ''
  if (scheme !== 'http' && scheme !== 'https') {
    return false
  }
  const authority = match[2] ?? ''
  // userinfo 形态：authority 中含 `@`
  if (authority.includes('@')) {
    return false
  }
  const hostPart = authority.split(':')[0] ?? ''
  if (hostPart === '') {
    return false
  }
  return true
}

/** 解析 URL 查询串中的参数名/值对（不做解码，仅供秘密形态扫描使用）。 */
export function parseQueryParams(url: string): Array<{ name: string; value: string }> {
  const match = HTTP_URL_RE.exec(url)
  if (!match) {
    return []
  }
  const rest = match[3] ?? ''
  const queryStart = rest.indexOf('?')
  if (queryStart < 0) {
    return []
  }
  const query = rest.slice(queryStart + 1)
  if (query === '') {
    return []
  }
  return query.split('&').flatMap((pair) => {
    const eq = pair.indexOf('=')
    if (eq < 0) {
      return [{ name: pair, value: '' }]
    }
    return [{ name: pair.slice(0, eq), value: pair.slice(eq + 1) }]
  })
}
