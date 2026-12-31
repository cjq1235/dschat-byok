import { useState } from 'react'
import clsx from 'clsx'
import {
  IconBrowseOutline16,
  IconRefreshOutline16,
  IconStopFill16,
  IconThinkOutline16,
  IconTrashOutline16,
} from '../base/icons.js'
import { IconButton } from '../base/IconButton.js'
import { Button } from '../base/Button.js'
import { Modal } from '../base/Modal.js'
import { useTranslate, type TranslationKey } from '../../i18n/index.js'
import { clearSvgIllustration } from '../../services/chat/store.js'
import { isSvgFilterOnly } from '../../services/chat/svgContent.js'
import { svgJobs, useSvgJob } from '../../services/chat/svgJobStore.js'
import { getReplyText } from '../../services/chat/reply.js'
import { canStartSvgJob, type SvgEntryInput } from '../../services/chat/svgEntryRule.js'
import type { AssistantMessage, SvgIllustration } from '../../services/chat/types.js'
import type { SvgFailReason, SvgJobSnapshot } from '../../services/chat/svgJobTypes.js'
import { SafeSvg } from './SafeSvg.js'
import styles from './SvgIllustrationCard.module.css'

interface CardProps {
  sessionId: string
  messageId: string
  message: AssistantMessage
  questionContent: string
  answer: string
}

type ResolvedStatus = SvgIllustration['status'] | 'none' | 'reviewing' | 'revising' | 'aborted'

const reasonText: Record<SvgFailReason, TranslationKey> = {
  stage_timeout: 'svgStatusFailedStageTimeout',
  timeout_total: 'svgStatusFailedTotalTimeout',
  review_rejected_exhausted: 'svgStatusFailedReviewRejected',
  machine_rejected_exhausted: 'svgStatusFailedMachineRejected',
  review_timeout_exhausted: 'svgStatusFailedReviewTimeout',
  aborted: 'svgStatusAborted',
  provider_error: 'svgStatusFailedGeneric',
}

const resolveStatus = (
  job: SvgJobSnapshot | undefined,
  illustration: SvgIllustration | undefined
): { status: ResolvedStatus; reason?: SvgFailReason; job?: SvgJobSnapshot } => {
  if (job && job.status !== 'done' && job.status !== 'failed') {
    return { status: job.status, job }
  }
  if (job && job.status === 'failed' && job.reason === 'aborted') {
    return { status: 'aborted', reason: 'aborted', job }
  }
  if (job && job.status === 'failed') {
    return { status: 'failed', reason: job.reason, job }
  }
  if (illustration) {
    return { status: illustration.status }
  }
  return { status: 'none' }
}

const statusLabel = (
  t: ReturnType<typeof useTranslate>,
  job: SvgJobSnapshot | undefined,
  reason: SvgFailReason | undefined
): string => {
  if (!job) {
    return ''
  }
  if (job.status === 'failed') {
    if (reason === 'aborted') {
      return t('svgStatusAborted')
    }
    return t(reasonText[reason ?? 'provider_error'])
  }
  if (job.status === 'reviewing') {
    return t('svgStatusReviewing')
  }
  if (job.timeoutResetsUsed > 0) {
    return t('svgStatusTimeoutReset', { m: job.timeoutResetsUsed, total: job.configSnapshot.svgMaxTimeoutResetsTotal })
  }
  if (job.genAttempt > 1) {
    return t('svgStatusRevising')
  }
  return t('svgStatusGenerating', { n: job.genAttempt })
}

export const SvgIllustrationEntryButton = ({
  disabled,
  onClick,
}: {
  disabled: boolean
  onClick: () => void
}) => {
  const t = useTranslate()
  return (
    <IconButton
      icon={<IconBrowseOutline16 />}
      tooltip={t('svgActionGenerate')}
      tooltipPlacement="bottom"
      disabled={disabled}
      onClick={onClick}
    />
  )
}

export const SvgIllustrationCard = ({ sessionId, messageId, message, questionContent, answer }: CardProps) => {
  const t = useTranslate()
  const job = useSvgJob(messageId)
  // C1 / K1：与入口按钮同一 canStartSvgJob 判定口径；取消按钮（svgJobs.abort）不加禁用。
  const svgInput: SvgEntryInput = {
    status: message.status,
    text: getReplyText(message),
    stopReason: message.stopReason,
    isRefusal: message.stopReason === 'refusal',
    isTemplate: message.blocks.some((b) => b.type === 'text' && b.isTemplate),
    hasToolOnly: !message.blocks.some((b) =>
      b.type === 'thinking' ? b.thinking.trim() !== '' : b.type === 'text' ? b.text.trim() !== '' : false
    ),
  }
  const svgEnabled = canStartSvgJob(svgInput, job)
  const illustration = message.svgIllustration
  const [confirm, setConfirm] = useState<'delete' | 'regenerate' | null>(null)

  const resolved = resolveStatus(job, illustration)
  if (resolved.status === 'none') {
    return null
  }

  const context = {
    question: questionContent,
    answer: answer.slice(0, 1000),
    priorContext: [] as string[],
  }

  const startFresh = () => svgJobs.start(sessionId, messageId, 'fresh', context)

  const confirmDelete = () => {
    clearSvgIllustration(sessionId, messageId)
    svgJobs.removeJob(messageId)
    setConfirm(null)
  }

  const filterOnly = isSvgFilterOnly(illustration, job)
  // 重生成 / 失败期间，上一版已审 done 图在 store 保留；卡片内按 §13.3 默认口径
  // 旧图降透明度同屏展示，顶部状态条指示当前阶段，不用骨架占位把旧图替换掉。
  const priorDoneSvg = illustration?.status === 'done' ? illustration.svg : undefined

  return (
    <div className={styles.card} data-status={resolved.status}>
      <div className={styles.header}>
        <div className={styles.title}>
          <IconThinkOutline16 />
          <span>{t('svgCardTitle')}</span>
        </div>
        <div className={styles.meta}>
          {resolved.status === 'done' && illustration?.svg ? null : (
            <span className={styles.status}>{statusLabel(t, resolved.job, resolved.reason)}</span>
          )}
          {resolved.status === 'done' && illustration?.svg ? (
            <div className={styles.actions}>
              <IconButton
                icon={<IconRefreshOutline16 />}
                tooltip={t('svgActionRegenerate')}
                tooltipPlacement="bottom"
                disabled={!svgEnabled}
                onClick={() => setConfirm('regenerate')}
              />
              <IconButton
                icon={<IconTrashOutline16 />}
                tooltip={t('svgActionDelete')}
                tooltipPlacement="bottom"
                disabled={!svgEnabled}
                onClick={() => setConfirm('delete')}
              />
            </div>
          ) : null}
          {resolved.status === 'generating' || resolved.status === 'reviewing' || resolved.status === 'revising' ? (
            <div className={styles.actions}>
              <IconButton
                icon={<IconStopFill16 />}
                tooltip={t('svgActionCancel')}
                tooltipPlacement="bottom"
                onClick={() => svgJobs.abort(messageId)}
              />
            </div>
          ) : null}
          {resolved.status === 'failed' ? (
            <div className={clsx(styles.actions, styles.failureActions)}>
              {resolved.job?.hasDraft ? (
                <Button
                  variant="outlined"
                  size="s"
                  disabled={!svgEnabled}
                  onClick={() => svgJobs.retryReviewKeepDraft(messageId)}
                >
                  {t('svgActionRetryReviewKeepDraft')}
                </Button>
              ) : null}
              <Button
                variant="outlined"
                size="s"
                disabled={!svgEnabled}
                onClick={() => svgJobs.discardAndRegenerate(messageId)}
              >
                {t(resolved.job?.hasDraft ? 'svgActionDiscardAndRegenerate' : 'svgActionRegenerate')}
              </Button>
            </div>
          ) : null}
        </div>
      </div>
      {resolved.status === 'done' && illustration?.svg ? (
        <div className={styles.body}>
          <SafeSvg svg={illustration.svg} alt={t('svgCardTitle')} />
          {filterOnly ? <div className={styles.filterOnly}>{t('svgPolicyReviewLoopHint')}</div> : null}
        </div>
      ) : null}
      {resolved.status === 'generating' || resolved.status === 'reviewing' || resolved.status === 'revising' ? (
        <div className={styles.progress} role="status">
          {priorDoneSvg ? (
            <div className={styles.bodyOld}>
              <SafeSvg svg={priorDoneSvg} alt={t('svgCardTitle')} />
            </div>
          ) : (
            <div className={styles.skeleton} />
          )}
          <div className={styles.progressBar} />
        </div>
      ) : null}
      {(resolved.status === 'failed' || resolved.status === 'aborted') && priorDoneSvg ? (
        <div className={styles.bodyOld}>
          <SafeSvg svg={priorDoneSvg} alt={t('svgCardTitle')} />
        </div>
      ) : null}
      {resolved.status === 'aborted' && !resolved.job?.hasDraft && !priorDoneSvg ? (
        <div className={styles.failedPlaceholder}>{t('svgStatusAborted')}</div>
      ) : null}

      {confirm === 'delete' ? (
        <Modal title={t('svgCardTitle')} onClose={() => setConfirm(null)} footer={
          <>
            <Button variant="outlined" size="s" onClick={() => setConfirm(null)}>{t('cancel')}</Button>
            <Button variant="primary" size="s" onClick={confirmDelete}>{t('svgActionDelete')}</Button>
          </>
        }>
          <p>{t('svgConfirmDelete')}</p>
        </Modal>
      ) : null}
      {confirm === 'regenerate' ? (
        <Modal title={t('svgCardTitle')} onClose={() => setConfirm(null)} footer={
          <>
            <Button variant="outlined" size="s" onClick={() => setConfirm(null)}>{t('cancel')}</Button>
            <Button
              variant="primary"
              size="s"
              onClick={() => {
                setConfirm(null)
                startFresh()
              }}
            >
              {t('svgActionRegenerate')}
            </Button>
          </>
        }>
          <p>{t('svgConfirmRegenerate')}</p>
        </Modal>
      ) : null}
    </div>
  )
}
