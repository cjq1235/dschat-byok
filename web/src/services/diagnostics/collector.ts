/**
 * 前端诊断采集器（TD-004 / P0 白屏兜底）。
 *
 * 纪律：
 * - 只记录错误类型、消息、堆栈、组件栈，以及请求的「origin + pathname」；
 *   绝不记录请求头、Cookie、Authorization、查询串、响应正文或 API Key。
 * - 内存环形缓冲，不落盘、不进产物；默认关闭业务路径不受影响。
 * - 采集器不持久化任何正文或凭据；面板文案由设置开关控制是否可见。
 */

export type DiagnosticKind =
  | 'window.onerror'
  | 'unhandledrejection'
  | 'react-boundary'
  | 'chunk-load'
  | 'other'

export type DiagnosticError = {
  time: string
  kind: DiagnosticKind
  message: string
  stack?: string
  componentStack?: string
}

export type DiagnosticRequest = {
  time: string
  url: string
}

const MAX_EVENTS = 20
const MAX_REQUESTS = 20

/** 错误消息里可能夹带的凭据形态：整段请求头（Authorization/Cookie）、Bearer 令牌、`sk-` 长串、GitHub token 前缀，落盘前脱敏。 */
const REDACT_PATTERNS: RegExp[] = [
  /Authorization:\s*[^\n;]*/gi,
  /Cookie:\s*[^\n;]*/gi,
  /Bearer\s+[A-Za-z0-9._-]+/gi,
  /sk-[A-Za-z0-9_-]{10,}/g,
  /(gho_|ghp_|github_pat_)[A-Za-z0-9_]{10,}/g,
]

/** 对错误文本做脱敏：命中的凭据片段替换为 `***`，避免采集器把密钥带进诊断文本。 */
export const sanitizeText = (text: string): string => {
  let out = text
  for (const pattern of REDACT_PATTERNS) {
    out = out.replace(pattern, '***')
  }
  return out
}

/**
 * 把任意 URL 收敛为协议 + 主机 + 路径名，丢弃查询串、哈希、用户名口令。
 * 解析失败返回占位串，不抛出，避免采集器自身成为新的白屏源。
 */
export const sanitizeUrl = (raw: string): string => {
  if (typeof raw !== 'string' || raw.length === 0) {
    return '<empty-url>'
  }
  try {
    const url = new URL(raw)
    return `${url.protocol}//${url.host}${url.pathname}`
  } catch {
    return '<invalid-url>'
  }
}

const errors: DiagnosticError[] = []
const requests: DiagnosticRequest[] = []

const push = <T>(list: T[], item: T, max: number): void => {
  list.push(item)
  if (list.length > max) {
    list.shift()
  }
}

const now = (): string => new Date().toISOString()

export const recordError = (
  kind: DiagnosticKind,
  message: string,
  extra?: { stack?: string; componentStack?: string }
): void => {
  push(
    errors,
    {
      time: now(),
      kind,
      message: sanitizeText(message).slice(0, 500),
      stack: extra?.stack ? sanitizeText(extra.stack).slice(0, 2000) : undefined,
      componentStack: extra?.componentStack ? sanitizeText(extra.componentStack).slice(0, 1000) : undefined,
    },
    MAX_EVENTS
  )
}

export const recordRequest = (rawUrl: string): void => {
  push(requests, { time: now(), url: sanitizeUrl(rawUrl) }, MAX_REQUESTS)
}

export const getDiagnosticErrors = (): readonly DiagnosticError[] => [...errors]
export const getDiagnosticRequests = (): readonly DiagnosticRequest[] => [...requests]

export const clearDiagnostics = (): void => {
  errors.length = 0
  requests.length = 0
}

/** React 错误边界回调：componentDidCatch 调用。 */
export const reportBoundaryError = (error: unknown, componentStack?: string | null): void => {
  const message = error instanceof Error ? error.message : String(error)
  recordError('react-boundary', message, {
    stack: error instanceof Error ? error.stack : undefined,
    componentStack: componentStack ?? undefined,
  })
}

/** 环境基线：UA、协议、屏幕尺寸，不含任何凭据。 */
const environmentBaseline = (): Record<string, string> => {
  if (typeof navigator === 'undefined') {
    return { runtime: 'node' }
  }
  const screen = typeof window !== 'undefined' && window.screen
  return {
    userAgent: navigator.userAgent || '<unknown>',
    protocol: typeof location !== 'undefined' ? location.protocol : '<unknown>',
    language: navigator.language || '<unknown>',
    screen: screen ? `${screen.width}x${screen.height}` : '<unknown>',
  }
}

/** 汇总为可一键复制的纯文本；不包含 Key、Authorization、Cookie、正文或查询串。 */
export const formatDiagnostics = (): string => {
  const lines: string[] = ['=== DeepChat 诊断信息（脱敏） ===']
  const baseline = environmentBaseline()
  for (const [key, value] of Object.entries(baseline)) {
    lines.push(`${key}: ${value}`)
  }
  lines.push('')
  lines.push(`错误记录（${errors.length}）:`)
  for (const entry of errors) {
    lines.push(`- [${entry.time}] ${entry.kind}: ${entry.message}`)
    if (entry.stack) {
      lines.push(`  stack: ${entry.stack.replace(/\n/g, ' | ')}`)
    }
    if (entry.componentStack) {
      lines.push(`  component: ${entry.componentStack.replace(/\n/g, ' | ')}`)
    }
  }
  lines.push('')
  lines.push(`最近请求（${requests.length}，仅 origin+pathname）:`)
  for (const req of requests) {
    lines.push(`- [${req.time}] ${req.url}`)
  }
  return lines.join('\n')
}

/**
 * 挂载全局错误与请求采集。幂等；非浏览器环境直接返回。
 * 包裹 fetch 只记录 URL，不修改请求/响应内容。
 */
export const attachGlobalListeners = (): void => {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') {
    return
  }
  window.addEventListener('error', (event) => {
    const message = event.message || '<unknown error>'
    recordError('window.onerror', message, { stack: event.error?.stack })
  })
  window.addEventListener('unhandledrejection', (event) => {
    const reason = event.reason
    const message = reason instanceof Error ? reason.message : String(reason)
    recordError('unhandledrejection', message, { stack: reason instanceof Error ? reason.stack : undefined })
  })

  const originalFetch = window.fetch?.bind(window) as
    | ((input: RequestInfo | URL, init?: RequestInit) => Promise<Response>)
    | undefined
  if (originalFetch) {
    const win = window as unknown as {
      fetch: (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>
    }
    win.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
      const url =
        typeof input === 'string'
          ? input
          : input instanceof URL
            ? input.href
            : (input as Request & { url?: string }).url
      if (typeof url === 'string') {
        recordRequest(url)
      }
      return originalFetch(input, init)
    }
  }
}
