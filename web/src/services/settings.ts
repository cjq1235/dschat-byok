import { create } from 'zustand'
import type { TtsVoice } from './api/speech.js'
import { normalizeLocation, type UserLocation } from './location.js'
import { localKv } from './storage/localKv.js'
import type { KvPort } from './storage/ports.js'
import {
  DEFAULT_ANTHROPIC_BASE_URL,
  DEFAULT_ANTHROPIC_MODEL,
  DEFAULT_OPENAI_BASE_URL,
  DEFAULT_OPENAI_MODEL,
  DEFAULT_SAFETY_LEVEL,
  DEFAULT_SYSTEM_PROMPT,
  isProviderId,
  normalizeBaseUrl,
  parseExtraHeaders,
  serializeExtraHeaders,
  type ProviderChannelConfig,
  type ProviderId,
} from './providers/config.js'

export type Locale = 'zh-CN' | 'en-US'
/** 主题偏好；默认跟随系统 */
export type ThemePreference = 'light' | 'dark' | 'system'
/** 本机设置，存 KV 端口（默认 localStorage）：API Key、语言、主题、位置、朗读音色、深度思考与智能搜索开关、侧边栏收起状态、Provider 通道与模型/系统提示/审核等级 */
type Settings = {
  /** 兼容旧字段：当前活动通道的 Key（供既有读取路径使用）；与活动通道键保持同步。 */
  apiKey: string | null
  provider: ProviderId
  anthropicApiKey: string
  anthropicBaseUrl: string
  anthropicModel: string
  openaiApiKey: string
  openaiBaseUrl: string
  openaiModel: string
  systemPrompt: string
  safetyLevel: string
  locale: Locale
  themePreference: ThemePreference
  location: UserLocation | null
  ttsVoice: TtsVoice
  thinking: boolean
  search: boolean
  siderCollapsed: boolean
  /** 调试诊断面板开关（默认关）：仅控制可见性，错误采集在边界/全局监听内始终进行。 */
  debugPanel: boolean
}
const KEYS = {
  // 旧单键：仅用于一次性迁移到 Anthropic 通道键，迁移后不再作为有效凭据。
  legacyApiKey: 'chat-demo:api-key',
  provider: 'chat-demo:provider',
  anthropicApiKey: 'chat-demo:api-key-anthropic',
  anthropicBaseUrl: 'chat-demo:anthropic-base-url',
  anthropicModel: 'chat-demo:anthropic-model',
  openaiApiKey: 'chat-demo:api-key-openai',
  openaiBaseUrl: 'chat-demo:openai-base-url',
  openaiModel: 'chat-demo:openai-model',
  systemPrompt: 'chat-demo:system-prompt',
  safetyLevel: 'chat-demo:safety-level',
  anthropicHeaders: 'chat-demo:anthropic-headers',
  openaiHeaders: 'chat-demo:openai-headers',
  locale: 'chat-demo:locale',
  location: 'chat-demo:location',
  themePreference: 'chat-demo:theme-preference',
  ttsVoice: 'chat-demo:tts-voice',
  thinking: 'chat-demo:thinking',
  search: 'chat-demo:search',
  siderCollapsed: 'chat-demo:sider-collapsed',
  debugPanel: 'chat-demo:debug-panel',
} as const

/** 位置选择模式跟随浏览器语言，与应用内选择的界面语言无关。 */
export const isChineseBrowser = (): boolean =>
  (typeof navigator === 'undefined' ? 'zh' : navigator.language).toLowerCase().startsWith('zh')

/**
 * 按 KV 端口构建设置 store；不直接引用 localStorage。
 * 默认用浏览器 localKv；测试可注入内存 KvPort 复跑同一套初始化与写入规则。
 */
export function createSettingsStore(kv: KvPort) {
  const read = (key: string): string | null => kv.getItem(key)
  const write = (key: string, value: string | null) => {
    if (value === null) {
      kv.removeItem(key)
    } else {
      kv.setItem(key, value)
    }
  }

  const initialLocale = (): Locale => {
    const saved = read(KEYS.locale)
    if (saved === 'zh-CN' || saved === 'en-US') {
      return saved
    }
    return isChineseBrowser() ? 'zh-CN' : 'en-US'
  }

  const initialLocation = (): UserLocation | null => {
    try {
      const location = normalizeLocation(JSON.parse(read(KEYS.location) ?? 'null'))
      if (!location) {
        return null
      }
      return isChineseBrowser()
        ? location.region === 'CN' && location.province
          ? location
          : null
        : { region: location.region }
    } catch {
      return null
    }
  }

  /** 未保存过时跟随系统 */
  const initialThemePreference = (): ThemePreference => {
    const saved = read(KEYS.themePreference)
    return saved === 'light' || saved === 'dark' ? saved : 'system'
  }

  /** 未保存过时使用服务端默认音色 stella（海星） */
  const initialTtsVoice = (): TtsVoice => (read(KEYS.ttsVoice) === 'tide' ? 'tide' : 'stella')

  // 一次性迁移：旧单键 → Anthropic 通道键，迁移后清掉旧键，避免两处凭据并存。
  const legacy = read(KEYS.legacyApiKey)
  if (legacy && !read(KEYS.anthropicApiKey)) {
    write(KEYS.anthropicApiKey, legacy)
  }
  if (legacy) {
    write(KEYS.legacyApiKey, null)
  }

  const providerRaw = read(KEYS.provider)
  const provider: ProviderId = isProviderId(providerRaw) ? providerRaw : 'anthropic'

  const initialSystemPrompt = (): string => {
    const saved = read(KEYS.systemPrompt)
    return saved === null ? DEFAULT_SYSTEM_PROMPT : saved
  }
  const initialSafetyLevel = (): string => read(KEYS.safetyLevel) ?? DEFAULT_SAFETY_LEVEL

  const anthropicApiKey = read(KEYS.anthropicApiKey) ?? ''
  const openaiApiKey = read(KEYS.openaiApiKey) ?? ''

  const useSettings = create<Settings>(() => ({
    apiKey: provider === 'anthropic' ? anthropicApiKey : openaiApiKey,
    provider,
    anthropicApiKey,
    anthropicBaseUrl: normalizeBaseUrl(read(KEYS.anthropicBaseUrl) ?? '', DEFAULT_ANTHROPIC_BASE_URL),
    anthropicModel: read(KEYS.anthropicModel) ?? DEFAULT_ANTHROPIC_MODEL,
    openaiApiKey,
    openaiBaseUrl: normalizeBaseUrl(read(KEYS.openaiBaseUrl) ?? '', DEFAULT_OPENAI_BASE_URL),
    openaiModel: read(KEYS.openaiModel) ?? DEFAULT_OPENAI_MODEL,
    systemPrompt: initialSystemPrompt(),
    safetyLevel: initialSafetyLevel(),
    locale: initialLocale(),
    location: initialLocation(),
    themePreference: initialThemePreference(),
    ttsVoice: initialTtsVoice(),
    thinking: read(KEYS.thinking) === 'true',
    search: read(KEYS.search) === 'true',
    siderCollapsed: read(KEYS.siderCollapsed) === 'true',
    debugPanel: read(KEYS.debugPanel) === 'true',
  }))

  const setLocale = (locale: Locale) => {
    write(KEYS.locale, locale)
    useSettings.setState({ locale })
  }
  const setLocation = (value: UserLocation | null) => {
    const location = normalizeLocation(value)
    write(KEYS.location, location ? JSON.stringify(location) : null)
    useSettings.setState({ location })
  }
  const setThemePreference = (themePreference: ThemePreference) => {
    write(KEYS.themePreference, themePreference)
    useSettings.setState({ themePreference })
  }
  const setTtsVoice = (ttsVoice: TtsVoice) => {
    write(KEYS.ttsVoice, ttsVoice)
    useSettings.setState({ ttsVoice })
  }
  const setThinking = (thinking: boolean) => {
    write(KEYS.thinking, String(thinking))
    useSettings.setState({ thinking })
  }
  const setSearch = (search: boolean) => {
    write(KEYS.search, String(search))
    useSettings.setState({ search })
  }
  const setSiderCollapsed = (siderCollapsed: boolean) => {
    write(KEYS.siderCollapsed, String(siderCollapsed))
    useSettings.setState({ siderCollapsed })
  }

  const setDebugPanel = (debugPanel: boolean) => {
    write(KEYS.debugPanel, String(debugPanel))
    useSettings.setState({ debugPanel })
  }

  const channelState = (state: Settings, provider: ProviderId): ProviderChannelConfig => ({
    apiKey: provider === 'anthropic' ? state.anthropicApiKey : state.openaiApiKey,
    baseUrl: provider === 'anthropic' ? state.anthropicBaseUrl : state.openaiBaseUrl,
    model: provider === 'anthropic' ? state.anthropicModel : state.openaiModel,
    extraHeaders: parseExtraHeaders(
      read(provider === 'anthropic' ? KEYS.anthropicHeaders : KEYS.openaiHeaders) ?? ''
    ),
  })

  const setProvider = (next: ProviderId) => {
    if (!isProviderId(next)) {
      return
    }
    write(KEYS.provider, next)
    const state = useSettings.getState()
    useSettings.setState({
      provider: next,
      apiKey: next === 'anthropic' ? state.anthropicApiKey : state.openaiApiKey,
    })
  }

  const setChannelApiKey = (provider: ProviderId, apiKey: string) => {
    const value = apiKey.trim()
    if (provider === 'anthropic') {
      write(KEYS.anthropicApiKey, value)
    } else {
      write(KEYS.openaiApiKey, value)
    }
    const state = useSettings.getState()
    const patch: Partial<Settings> =
      provider === 'anthropic' ? { anthropicApiKey: value } : { openaiApiKey: value }
    if (state.provider === provider) {
      patch.apiKey = value
    }
    useSettings.setState(patch)
  }

  const setChannelModel = (provider: ProviderId, model: string) => {
    if (provider === 'anthropic') {
      write(KEYS.anthropicModel, model)
      useSettings.setState({ anthropicModel: model })
    } else {
      write(KEYS.openaiModel, model)
      useSettings.setState({ openaiModel: model })
    }
  }

  const setChannelBaseUrl = (provider: ProviderId, baseUrl: string) => {
    const normalized = normalizeBaseUrl(
      baseUrl,
      provider === 'anthropic' ? DEFAULT_ANTHROPIC_BASE_URL : DEFAULT_OPENAI_BASE_URL
    )
    if (provider === 'anthropic') {
      write(KEYS.anthropicBaseUrl, normalized)
      useSettings.setState({ anthropicBaseUrl: normalized })
    } else {
      write(KEYS.openaiBaseUrl, normalized)
      useSettings.setState({ openaiBaseUrl: normalized })
    }
  }

  const setChannelHeaders = (provider: ProviderId, headers: Record<string, string>) => {
    const serialized = serializeExtraHeaders(headers)
    write(provider === 'anthropic' ? KEYS.anthropicHeaders : KEYS.openaiHeaders, serialized)
  }

  const setSystemPrompt = (systemPrompt: string) => {
    write(KEYS.systemPrompt, systemPrompt)
    useSettings.setState({ systemPrompt })
  }
  const setSafetyLevel = (safetyLevel: string) => {
    write(KEYS.safetyLevel, safetyLevel)
    useSettings.setState({ safetyLevel })
  }

  /** 保存到当前活动通道（兼容旧入口）。 */
  const setApiKey = (apiKey: string | null) => {
    setChannelApiKey(useSettings.getState().provider, apiKey ?? '')
  }

  return {
    useSettings,
    setLocale,
    setLocation,
    setThemePreference,
    setTtsVoice,
    setApiKey,
    setThinking,
    setSearch,
    setSiderCollapsed,
    setDebugPanel,
    setProvider,
    setChannelApiKey,
    setChannelModel,
    setChannelBaseUrl,
    setChannelHeaders,
    setSystemPrompt,
    setSafetyLevel,
    channelState,
  }
}

/** 浏览器默认实例：KV 端口绑定 localStorage。 */
const browserSettings = createSettingsStore(localKv)

export const useSettings = browserSettings.useSettings
export const setLocale = browserSettings.setLocale
export const setLocation = browserSettings.setLocation
export const setThemePreference = browserSettings.setThemePreference
export const setTtsVoice = browserSettings.setTtsVoice
export const setApiKey = browserSettings.setApiKey
export const setThinking = browserSettings.setThinking
export const setSearch = browserSettings.setSearch
export const setSiderCollapsed = browserSettings.setSiderCollapsed
export const setDebugPanel = browserSettings.setDebugPanel
export const setProvider = browserSettings.setProvider
export const setChannelApiKey = browserSettings.setChannelApiKey
export const setChannelModel = browserSettings.setChannelModel
export const setChannelBaseUrl = browserSettings.setChannelBaseUrl
export const setChannelHeaders = browserSettings.setChannelHeaders
export const setSystemPrompt = browserSettings.setSystemPrompt
export const setSafetyLevel = browserSettings.setSafetyLevel

/** 读取某通道当前配置（纯选择器，便于复用与测试）。 */
export const selectChannelConfig = (state: Settings, provider: ProviderId): ProviderChannelConfig =>
  browserSettings.channelState(state, provider)

/** 读取当前活动通道配置。 */
export const selectActiveChannelConfig = (state: Settings): ProviderChannelConfig =>
  browserSettings.channelState(state, state.provider)
