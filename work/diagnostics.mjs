// 探针诊断落盘（TD-015）：仅在失败 / 异常时把脱敏、截断的响应头与响应片段写到
// work/diagnostics/<时间戳>/，便于回溯；成功路径不写任何响应内容。
// 纪律：不记录 API Key / Authorization / Cookie / 敏感请求头；响应体片段截断保存，不含凭据。
import fs from 'fs'
import path from 'path'
import { fileURLToPath } from 'url'

const here = path.dirname(fileURLToPath(import.meta.url))
export const DIAG_ROOT = path.join(here, 'diagnostics')

/** 敏感头：一律不写入诊断文件。 */
const SENSITIVE_HEADERS = new Set([
  'authorization',
  'x-api-key',
  'api-key',
  'cookie',
  'set-cookie',
  'proxy-authorization',
  'x-authorization',
])

const MAX_BODY_CHARS = 4000

/** 脱敏响应头：剔除敏感头，URL 只保留来源origin（去掉查询串）。 */
export function sanitizeResponse(record) {
  if (!record) return null
  const headers = {}
  for (const [k, v] of Object.entries(record.headers ?? {})) {
    if (SENSITIVE_HEADERS.has(k.toLowerCase())) continue
    headers[k] = v
  }
  const url = typeof record.url === 'string' ? record.url.replace(/^(\w+:\/\/[^/]+).*/, '$1') : ''
  return {
    url,
    status: record.status ?? null,
    contentType: record.contentType ?? headers['content-type'] ?? '',
    bytes: record.bytes ?? 0,
    eventCount: record.eventCount ?? 0,
    headers,
  }
}

/** 截断响应片段；不做二次推断，保留可回溯的前若干字符。 */
export function truncateBody(text) {
  if (typeof text !== 'string') return ''
  return text.length > MAX_BODY_CHARS ? text.slice(0, MAX_BODY_CHARS) + '\n…[截断]' : text
}

/**
 * 写诊断目录。入参均为已脱敏/截断后的普通字段；bodyFragment 为响应体片段。
 * 返回落盘目录绝对路径。
 */
export function writeDiagnostics({ label, error, outcome, jsErrors, apiResponses, bodyFragment }) {
  const stamp = new Date()
  const pad = (n) => String(n).padStart(2, '0')
  const dir = path.join(
    DIAG_ROOT,
    `${stamp.getFullYear()}${pad(stamp.getMonth() + 1)}${pad(stamp.getDate())}-${pad(stamp.getHours())}${pad(stamp.getMinutes())}${pad(stamp.getSeconds())}`
  )
  fs.mkdirSync(dir, { recursive: true })

  const summary = {
    label: label ?? 'probe',
    recordedAt: stamp.toISOString(),
    outcome: outcome ?? null,
    error: error ? String(error?.message ?? error) : null,
    jsErrors: jsErrors ?? [],
    responses: (apiResponses ?? []).map(sanitizeResponse),
  }
  fs.writeFileSync(path.join(dir, 'summary.json'), JSON.stringify(summary, null, 2), 'utf8')
  if (bodyFragment) {
    fs.writeFileSync(path.join(dir, 'response-body.txt'), truncateBody(bodyFragment), 'utf8')
  }
  return dir
}
