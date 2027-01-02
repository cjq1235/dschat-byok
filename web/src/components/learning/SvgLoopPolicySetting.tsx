import { useState } from 'react'
import {
  readSvgLoopConfig,
  writeSvgLoopConfig,
} from '../../learning/services/policySettings.js'
import { getPolicyKv } from '../../learning/storage/serviceRoot.js'
import type { SvgLoopConfig } from '../../learning/services/cardPolicy.js'
import { useTranslate, type TranslationKey } from '../../i18n/index.js'
import styles from './CardsPolicySetting.module.css'

/**
 * SVG 教学图解循环 / 双预算池 / 递增超时设置（§13.7.7）。
 * 默认可见 4 项 + 高级折叠 8 项；整数 clamp，base>cap 保存时自动修正。
 */

type NumberKey = Exclude<
  keyof SvgLoopConfig,
  'svgReviewLoopEnabled' | 'svgTimeoutResetEnabled'
>

interface NumberFieldProps {
  label: TranslationKey
  hint?: TranslationKey
  value: number
  min: number
  max: number
  onChange: (value: number) => void
}

const NumberField = ({ label, hint, value, min, max, onChange }: NumberFieldProps) => {
  const t = useTranslate()
  return (
    <label className={styles.row}>
      <span>
        {t(label)}
        {hint ? <span className={styles.hint}>（{t(hint)}）</span> : null}
      </span>
      <input
        type="number"
        className={styles.numberInput}
        min={min}
        max={max}
        value={value}
        aria-label={t(label)}
        onChange={(event) => {
          const parsed = Number.parseInt(event.target.value, 10)
          if (Number.isFinite(parsed)) {
            onChange(Math.min(max, Math.max(min, parsed)))
          }
        }}
      />
    </label>
  )
}

const TOGGLES: { key: 'svgReviewLoopEnabled' | 'svgTimeoutResetEnabled'; label: TranslationKey; risk?: TranslationKey }[] = [
  { key: 'svgReviewLoopEnabled', label: 'svgPolicyReviewLoop', risk: 'svgPolicyReviewLoopRisk' },
  { key: 'svgTimeoutResetEnabled', label: 'svgPolicyTimeoutReset' },
]

const DEFAULT_NUMBERS: { key: NumberKey; label: TranslationKey; hint?: TranslationKey; min: number; max: number }[] = [
  { key: 'svgMaxLoopRounds', label: 'svgPolicyMaxRounds', hint: 'svgPolicyMaxRoundsHint', min: 1, max: 10 },
  { key: 'genBaseTimeoutSec', label: 'svgPolicyGenBaseTimeout', min: 30, max: 900 },
]

const ADVANCED_NUMBERS: { key: NumberKey; label: TranslationKey; hint?: TranslationKey; min: number; max: number }[] = [
  { key: 'genTimeoutStepSec', label: 'svgPolicyGenStep', min: 0, max: 300 },
  { key: 'genMaxTimeoutSec', label: 'svgPolicyGenCap', min: 30, max: 1800 },
  { key: 'reviewBaseTimeoutSec', label: 'svgPolicyReviewBase', min: 30, max: 900 },
  { key: 'reviewTimeoutStepSec', label: 'svgPolicyReviewStep', min: 0, max: 300 },
  { key: 'reviewMaxTimeoutSec', label: 'svgPolicyReviewCap', min: 30, max: 1800 },
  { key: 'svgMaxTimeoutResetsTotal', label: 'svgPolicyTimeoutResets', hint: 'svgPolicyTimeoutResetsHint', min: 0, max: 10 },
  { key: 'svgStreamStallTimeoutSec', label: 'svgPolicyStallTimeout', hint: 'svgPolicyStallTimeoutHint', min: 15, max: 120 },
  { key: 'svgMaxTotalDurationSec', label: 'svgPolicyMaxTotal', hint: 'svgPolicyMaxTotalHint', min: 300, max: 3600 },
]

export const SvgLoopPolicySetting = () => {
  const t = useTranslate()
  const [config, setConfig] = useState<SvgLoopConfig>(() => readSvgLoopConfig(getPolicyKv()))
  const [baseCapFixed, setBaseCapFixed] = useState(false)

  const patch = (partial: Partial<SvgLoopConfig>) => {
    const next = { ...config, ...partial }
    const fixed = writeSvgLoopConfig(next, getPolicyKv())
    setConfig(fixed)
    setBaseCapFixed(
      fixed.genMaxTimeoutSec !== next.genMaxTimeoutSec || fixed.reviewMaxTimeoutSec !== next.reviewMaxTimeoutSec
    )
  }

  return (
    <div className={styles.group}>
      <div className={styles.groupTitle}>{t('svgPolicyTitle')}</div>
      {TOGGLES.map((toggle) => (
        <label key={toggle.key} className={styles.row}>
          <input
            type="checkbox"
            checked={config[toggle.key]}
            onChange={(event) => patch({ [toggle.key]: event.target.checked } as Partial<SvgLoopConfig>)}
          />
          <span>
            {t(toggle.label)}
            {toggle.risk && !config[toggle.key] ? (
              <span className={styles.risk}> — {t(toggle.risk)}</span>
            ) : null}
          </span>
        </label>
      ))}
      {DEFAULT_NUMBERS.map((field) => (
        <NumberField
          key={field.key}
          label={field.label}
          hint={field.hint}
          min={field.min}
          max={field.max}
          value={config[field.key]}
          onChange={(value) => patch({ [field.key]: value } as Partial<SvgLoopConfig>)}
        />
      ))}
      {baseCapFixed ? <div className={styles.risk}>{t('svgPolicyBaseCapFix')}</div> : null}
      <details className={styles.advanced}>
        <summary>{t('svgPolicyAdvanced')}</summary>
        {ADVANCED_NUMBERS.map((field) => (
          <NumberField
            key={field.key}
            label={field.label}
            hint={field.hint}
            min={field.min}
            max={field.max}
            value={config[field.key]}
            onChange={(value) => patch({ [field.key]: value } as Partial<SvgLoopConfig>)}
          />
        ))}
      </details>
    </div>
  )
}
