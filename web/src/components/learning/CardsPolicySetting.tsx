import { useCardsStore } from '../../learning/state/cardsStore.js'
import { Select } from '../base/Select.js'
import type { GlobalPolicy } from '../../learning/services/cardPolicy.js'
import { useTranslate, type TranslationKey } from '../../i18n/index.js'
import styles from './CardsPolicySetting.module.css'

/**
 * 全局卡片策略设置：总开关、自动成卡、手动许可、默认模式。
 * 单会话覆盖在卡片面板内按会话调整；策略解析与许可位独立判定由规则层完成。
 */

const STRATEGY_OPTIONS: { value: GlobalPolicy['defaultStrategy']; label: TranslationKey }[] = [
  { value: 'manual', label: 'cardsStrategyManual' },
  { value: 'semi-auto', label: 'cardsPolicySemiAuto' },
  { value: 'auto', label: 'cardsPolicyAutoLabel' },
]

const Toggle = ({
  checked,
  onChange,
  label,
}: {
  checked: boolean
  onChange: (value: boolean) => void
  label: string
}) => (
  <label className={styles.row}>
    <input
      type="checkbox"
      checked={checked}
      onChange={(event) => onChange(event.target.checked)}
    />
    <span>{label}</span>
  </label>
)

export const CardsPolicySetting = () => {
  const t = useTranslate()
  const policy = useCardsStore((state) => state.policy)
  const saveGlobalPolicy = useCardsStore((state) => state.saveGlobalPolicy)

  const patch = (partial: Partial<GlobalPolicy>) => saveGlobalPolicy({ ...policy, ...partial })

  return (
    <div className={styles.group}>
      <div className={styles.groupTitle}>{t('cardsPolicyTitle')}</div>
      <Toggle
        checked={policy.cardsEnabled}
        onChange={(value) => patch({ cardsEnabled: value })}
        label={t('cardsPolicyEnable')}
      />
      <Toggle
        checked={policy.autoMemoryEnabled}
        onChange={(value) => patch({ autoMemoryEnabled: value })}
        label={t('cardsPolicyAuto')}
      />
      <Toggle
        checked={policy.manualCardAllowed}
        onChange={(value) => patch({ manualCardAllowed: value })}
        label={t('cardsPolicyManual')}
      />
      <div className={styles.row}>
        <span>{t('cardsPolicyDefaultMode')}</span>
        <Select
          ariaLabel={t('cardsPolicyDefaultAria')}
          value={policy.defaultStrategy}
          options={STRATEGY_OPTIONS.map((item) => ({ value: item.value, label: t(item.label) }))}
          onChange={(value) => patch({ defaultStrategy: value })}
        />
      </div>
    </div>
  )
}
