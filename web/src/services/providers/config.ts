/**
 * Provider 通道配置：纯函数 schema、默认值与归一规则，不触碰 DOM / 网络。
 *
 * 通道（Provider）是协议层抽象：上层（chat/store、reply 归集）只消费统一内部请求与内部事件，
 * 不感知 Anthropic / OpenAI 兼容线差异。各通道的端点、Key、额外请求头在本地隔离存储，
 * 不隐式继承或混用（ADR-005 决策 4 / ADR-004 分层）。
 */

export type ProviderId = 'anthropic' | 'openai'

/** 各通道独立保存的凭据与连接参数。 */
export type ProviderChannelConfig = {
  apiKey: string
  baseUrl: string
  model: string
  /** 额外请求头（键值对），按通道隔离，不跨通道继承。 */
  extraHeaders: Record<string, string>
}

/** 默认端点（DeepSeek 官方开放 API）；可在设置里改为其他 OpenAI 兼容服务。 */
export const DEFAULT_ANTHROPIC_BASE_URL = 'https://api.deepseek.com'
export const DEFAULT_OPENAI_BASE_URL = 'https://api.deepseek.com'

const DEEPSEEK_MODELS = ['deepseek-flash', 'deepseek-v4-pro'] as const

/** Anthropic 兼容线可用模型预设（现有默认 deepseek-flash 不改动）。 */
export const ANTHROPIC_MODELS = DEEPSEEK_MODELS
/**
 * OpenAI 兼容线可用模型预设（实测 /v1/models 与 Anthropic 线返回同一批模型 id：
 * deepseek-flash、deepseek-v4-pro；不存在 deepseek-chat / deepseek-reasoner）。
 */
export const OPENAI_MODELS = DEEPSEEK_MODELS

export const DEFAULT_ANTHROPIC_MODEL = 'deepseek-flash'
export const DEFAULT_OPENAI_MODEL = 'deepseek-flash'

/** 现有系统提示保持现值，不因配置化而悄悄改动。 */
export const DEFAULT_SYSTEM_PROMPT = '该助手为DeepSeek，由深度求索公司创造。'
/** 现有审核等级保持现值。 */
export const DEFAULT_SAFETY_LEVEL = 'high' as const

export const isProviderId = (value: unknown): value is ProviderId =>
  value === 'anthropic' || value === 'openai'

export const isAnthropicModel = (value: string): boolean =>
  (ANTHROPIC_MODELS as readonly string[]).includes(value)

export const isOpenAiModel = (value: string): boolean =>
  (OPENAI_MODELS as readonly string[]).includes(value)

/** 归一化 baseUrl：去尾部斜杠；空串回退默认值；不接受 file:// 等非 http(s)。 */
export function normalizeBaseUrl(url: string, fallback: string): string {
  const trimmed = url.trim().replace(/\/+$/, '')
  if (!trimmed) {
    return fallback
  }
  let parsed: URL
  try {
    parsed = new URL(trimmed)
  } catch {
    return fallback
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return fallback
  }
  return trimmed
}

/**
 * 解析 "Key: Value" / "Key=Value" 文本为额外请求头；忽略空行与 `#` 注释行；
 * 键名裁剪去空白，值裁剪去空白。非法（缺分隔符）行忽略。
 */
export function parseExtraHeaders(text: string): Record<string, string> {
  const headers: Record<string, string> = {}
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim()
    if (!line || line.startsWith('#')) {
      continue
    }
    const sep = line.search(/[:=]/)
    if (sep <= 0) {
      continue
    }
    const key = line.slice(0, sep).trim()
    const value = line.slice(sep + 1).trim()
    if (key) {
      headers[key] = value
    }
  }
  return headers
}

/** 把额外请求头序列化为文本（每行 `Key: Value`）。 */
export function serializeExtraHeaders(headers: Record<string, string>): string {
  return Object.entries(headers)
    .map(([key, value]) => `${key}: ${value}`)
    .join('\n')
}

/** 通道能力声明：Files 附件上传、语音工具、原生工具调用随通道能力而定。 */
export type ProviderCapabilities = {
  files: boolean
  speech: boolean
  tools: boolean
}

/** Anthropic 兼容线当前具备 Files / 语音 / 原生工具能力。 */
export const ANTHROPIC_CAPABILITIES: ProviderCapabilities = {
  files: true,
  speech: true,
  tools: true,
}

/**
 * OpenAI 兼容线：本期不接 Files API 与 DeepSeek 语音工具；工具调用仅做基本归一，
 * 不静默把搜索/附件请求发到不支持的通道。
 */
export const OPENAI_CAPABILITIES: ProviderCapabilities = {
  files: false,
  speech: false,
  tools: false,
}

export function capabilitiesFor(provider: ProviderId): ProviderCapabilities {
  return provider === 'anthropic' ? ANTHROPIC_CAPABILITIES : OPENAI_CAPABILITIES
}
