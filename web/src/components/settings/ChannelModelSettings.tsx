import { useEffect, useState, type ReactNode } from 'react'
import {
  ANTHROPIC_MODELS,
  OPENAI_MODELS,
} from '../../services/providers/index.js'
import {
  DEFAULT_SYSTEM_PROMPT,
  parseExtraHeaders,
  serializeExtraHeaders,
} from '../../services/providers/config.js'
import {
  selectChannelConfig,
  setChannelBaseUrl,
  setChannelHeaders,
  setChannelModel,
  setProvider,
  setSafetyLevel,
  setSystemPrompt,
  useSettings,
} from '../../services/settings.js'
import { useTranslate } from '../../i18n/index.js'
import { Select } from '../base/Select.js'
import styles from './Settings.module.css'

/**
 * 通道 / 模型 / 系统提示 / 审核等级 / 端点配置。
 * 通道由用户显式选择；各通道 Key、地址、额外头隔离保存，不自动切换或回退。
 */
export const ChannelModelSettings = () => {
  const t = useTranslate()
  const provider = useSettings((state) => state.provider)
  const systemPrompt = useSettings((state) => state.systemPrompt)
  const safetyLevel = useSettings((state) => state.safetyLevel)

  const anthropicModel = useSettings((state) => state.anthropicModel)
  const openaiModel = useSettings((state) => state.openaiModel)
  const anthropicBaseUrl = useSettings((state) => state.anthropicBaseUrl)
  const openaiBaseUrl = useSettings((state) => state.openaiBaseUrl)

  const model = provider === 'anthropic' ? anthropicModel : openaiModel
  const baseUrl = provider === 'anthropic' ? anthropicBaseUrl : openaiBaseUrl
  const modelOptions = (provider === 'anthropic' ? ANTHROPIC_MODELS : OPENAI_MODELS).map(
    (value) => ({ value, label: value })
  )

  const [promptDraft, setPromptDraft] = useState(systemPrompt)
  const [baseUrlDraft, setBaseUrlDraft] = useState(baseUrl)
  const [headersDraft, setHeadersDraft] = useState('')

  // 切换通道或外部改动后，刷新本地草稿。
  useEffect(() => {
    setPromptDraft(systemPrompt)
  }, [systemPrompt])
  useEffect(() => {
    setBaseUrlDraft(baseUrl)
  }, [baseUrl])
  useEffect(() => {
    const { extraHeaders } = selectChannelConfig(useSettings.getState(), provider)
    setHeadersDraft(serializeExtraHeaders(extraHeaders))
  }, [provider])

  const savePrompt = () => {
    if (promptDraft !== systemPrompt) {
      setSystemPrompt(promptDraft)
    }
  }
  const saveBaseUrl = () => {
    if (baseUrlDraft !== baseUrl) {
      setChannelBaseUrl(provider, baseUrlDraft)
    }
  }
  const saveHeaders = () => {
    setChannelHeaders(provider, parseExtraHeaders(headersDraft))
  }

  const limitedNote = provider === 'openai' ? t('openaiLimitedNote') : ''

  return (
    <>
      <Row label={t('settingsProviderChannel')} description={limitedNote}>
        <Select
          ariaLabel={t('settingsProviderChannel')}
          value={provider}
          options={[
            { value: 'anthropic', label: t('providerAnthropic') },
            { value: 'openai', label: t('providerOpenai') },
          ]}
          onChange={(value) => setProvider(value)}
        />
      </Row>

      <Row label={t('settingsModel')}>
        <Select
          ariaLabel={t('settingsModel')}
          value={model}
          placeholder={t('settingsModelPlaceholder')}
          options={modelOptions}
          onChange={(value) => setChannelModel(provider, value)}
        />
      </Row>

      <Row label={t('settingsSystemPrompt')}>
        <textarea
          className={styles.textarea}
          value={promptDraft}
          onChange={(event) => setPromptDraft(event.target.value)}
          onBlur={savePrompt}
          rows={3}
        />
        <button
          type="button"
          className={styles.textReset}
          onClick={() => {
            setPromptDraft(DEFAULT_SYSTEM_PROMPT)
            setSystemPrompt(DEFAULT_SYSTEM_PROMPT)
          }}
        >
          {t('settingsSystemPromptReset')}
        </button>
      </Row>

      <Row label={t('settingsSafetyLevel')}>
        <Select
          ariaLabel={t('settingsSafetyLevel')}
          value={safetyLevel}
          options={[{ value: 'high', label: t('safetyHigh') }]}
          onChange={(value) => setSafetyLevel(value)}
        />
      </Row>

      <Row label={t('settingsBaseUrl')}>
        <input
          className={styles.textInput}
          value={baseUrlDraft}
          onChange={(event) => setBaseUrlDraft(event.target.value)}
          onBlur={saveBaseUrl}
          placeholder={t('settingsBaseUrl')}
        />
      </Row>

      <Row label={t('settingsExtraHeaders')}>
        <textarea
          className={styles.textarea}
          value={headersDraft}
          onChange={(event) => setHeadersDraft(event.target.value)}
          onBlur={saveHeaders}
          rows={3}
          placeholder={t('settingsExtraHeaders')}
        />
      </Row>
    </>
  )
}

const Row = ({
  label,
  description,
  children,
}: {
  label: string
  description?: string
  children: ReactNode
}) => (
  <div className={`${styles.cell} ${styles.row}`}>
    <div className={styles.text}>
      <div className={styles.label}>{label}</div>
      {description ? <div className={styles.description}>{description}</div> : null}
    </div>
    <div className={styles.rowAction}>{children}</div>
  </div>
)
