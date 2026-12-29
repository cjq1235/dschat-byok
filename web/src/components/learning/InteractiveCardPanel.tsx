/**
 * 对话成卡（R4 / F2）面板：AI 分析回复 → 候选知识点逐项确认 / 编辑 / 丢弃 / 单轮追问 → 定稿批量入库。
 *
 * 零写入纪律（ADR-012 决策 2 / spec §3.2）：确认前所有候选（含追问子项）只存组件本地 state，
 * 不调 `port.saveCard`、不写 IndexedDB 候选卡、不建空组；关闭 / 取消即全部丢弃。
 * 注意术语：面板内「对话候选」是内存态，不同于持久化 `status='candidate'` 候选卡。
 */

import { useEffect, useRef, useState } from 'react'
import { Modal } from '../base/Modal.js'
import { Button } from '../base/Button.js'
import { useTranslate, type TranslationKey } from '../../i18n/index.js'
import { getCardService, getInteractiveComposer } from '../../learning/storage/serviceRoot.js'
import { buildInteractiveContext } from '../../services/chat/learningHook.js'
import { useChatStore } from '../../services/chat/store.js'
import { fnv1a32, normalizeFingerprintText } from '../../learning/services/cardIdempotency.js'
import type { ConfirmedDraft, CreateOutcome } from '../../learning/services/cardService.js'
import type { CardKind } from '../../learning/ports/cardPort.js'
import {
  InteractiveComposeError,
  type InteractiveFailureReason,
  type InteractiveFollowUp,
} from '../../learning/ports/interactiveComposer.js'
import { useCardsStore } from '../../learning/state/cardsStore.js'
import { createId } from '../../utils/id.js'
import styles from './InteractiveCardPanel.module.css'

interface LocalCandidate {
  id: string
  point: string
  suggestedKind: CardKind
  draftFront: string
  draftBack: string
  quote: string
  selected: boolean
  discarded: boolean
  children: LocalCandidate[]
  followUpOpen: boolean
  followUpDone: boolean
  followUpBusy: boolean
  followUpInstruction?: string
  followUpError?: string
  outcome?: CreateOutcome
}

const KIND_LABEL_KEY: Record<CardKind, TranslationKey> = {
  qa: 'cardsKindQa',
  cloze: 'cardsKindCloze',
  diagram: 'cardsKindDiagram',
}

const REASON_KEY: Record<InteractiveFailureReason, TranslationKey> = {
  timeout: 'cardsInteractiveReasonTimeout',
  provider_error: 'cardsInteractiveReasonProvider',
  empty_output: 'cardsInteractiveReasonEmpty',
  invalid_output: 'cardsInteractiveReasonInvalid',
}

const toLocal = (point: string, kind: CardKind, front: string, back: string, quote: string): LocalCandidate => ({
  id: createId(),
  point,
  suggestedKind: kind,
  draftFront: front,
  draftBack: back,
  quote,
  selected: true,
  discarded: false,
  children: [],
  followUpOpen: false,
  followUpDone: false,
  followUpBusy: false,
})

/** 展平：顶层候选 + 追问子项，保持顺序（用于草稿入库与结果回显）。 */
function flatten(list: LocalCandidate[]): LocalCandidate[] {
  const out: LocalCandidate[] = []
  for (const item of list) {
    out.push(item)
    out.push(...flatten(item.children))
  }
  return out
}

function patchCandidate(list: LocalCandidate[], id: string, patch: Partial<LocalCandidate>): LocalCandidate[] {
  return list.map((item) => {
    if (item.id === id) {
      return { ...item, ...patch }
    }
    return { ...item, children: patchCandidate(item.children, id, patch) }
  })
}

export function InteractiveCardPanel({
  sessionId,
  replyMessageId,
  onClose,
}: {
  sessionId: string
  replyMessageId: string
  onClose: () => void
}) {
  const t = useTranslate()
  const [phase, setPhase] = useState<'loading' | 'ready' | 'error'>('loading')
  const [errorReason, setErrorReason] = useState<InteractiveFailureReason>('provider_error')
  const [errorDetail, setErrorDetail] = useState('')
  const [candidates, setCandidates] = useState<LocalCandidate[]>([])
  const [submitting, setSubmitting] = useState(false)
  const busyRef = useRef(false)

  const resolveContext = () => {
    const messages = useChatStore.getState().sessionCache[sessionId]?.messages ?? []
    const mode = getCardService().groupModeFor(sessionId)
    return buildInteractiveContext(messages, sessionId, replyMessageId, mode)
  }

  const fail = (error: unknown) => {
    if (error instanceof InteractiveComposeError) {
      setErrorReason(error.reason)
      setErrorDetail(error.message && error.message !== error.reason ? error.message : '')
    } else {
      setErrorReason('provider_error')
      setErrorDetail(error instanceof Error ? error.message : String(error))
    }
    setPhase('error')
  }

  const runAnalyze = async (followUp?: InteractiveFollowUp) => {
    if (busyRef.current) {
      return
    }
    const ctx = resolveContext()
    if (!ctx) {
      setErrorReason('provider_error')
      setErrorDetail('round_not_found')
      setPhase('error')
      return
    }
    busyRef.current = true
    try {
      const list = await getInteractiveComposer().analyze({ ...ctx.analysis, followUp })
      const mapped = list.map((item) => toLocal(item.point, item.suggestedKind, item.draftFront, item.draftBack, item.quote))
      if (followUp) {
        setCandidates((prev) =>
          prev.map((item) =>
            item.point === followUp.point
              ? { ...item, children: mapped, followUpOpen: false, followUpDone: true, followUpBusy: false, followUpError: undefined }
              : item
          )
        )
      } else {
        setCandidates(mapped)
      }
      setPhase('ready')
    } catch (error) {
      fail(error)
      if (followUp) {
        setCandidates((prev) =>
          prev.map((item) =>
            item.point === followUp.point
              ? { ...item, followUpBusy: false, followUpError: t('cardsInteractiveFollowUpFailed') }
              : item
          )
        )
      }
    } finally {
      busyRef.current = false
    }
  }

  useEffect(() => {
    let cancelled = false
    void (async () => {
      if (!cancelled) {
        await runAnalyze()
      }
    })()
    return () => {
      cancelled = true
    }
    // 仅打开时分析一次；重新打开由组件重建触发。
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const patch = (id: string, patch: Partial<LocalCandidate>) =>
    setCandidates((prev) => patchCandidate(prev, id, patch))

  const submitFollowUp = async (id: string, instruction: string) => {
    const target = flatten(candidates).find((item) => item.id === id)
    if (!target || !instruction.trim() || target.followUpBusy) {
      return
    }
    patch(id, { followUpBusy: true, followUpError: undefined })
    await runAnalyze({ point: target.point, instruction: instruction.trim() })
  }

  const selectedCount = flatten(candidates).filter((c) => c.selected && !c.discarded).length

  const confirm = async () => {
    const ctx = resolveContext()
    if (!ctx || submitting) {
      return
    }
    const selected = flatten(candidates).filter((c) => c.selected && !c.discarded)
    if (selected.length === 0) {
      return
    }
    setSubmitting(true)
    const drafts: ConfirmedDraft[] = selected.map((c, index) => {
      const front = c.draftFront.trim()
      return {
        front,
        backText: c.draftBack.trim(),
        kind: c.suggestedKind,
        ...(c.quote.trim() ? { quote: c.quote.trim() } : {}),
        ...(c.suggestedKind === 'cloze' ? { clozeText: front } : {}),
        // 幂等判别：下标 + 规范化正面指纹，保证同回复多候选键互异、同候选重入复用。
        idempotencyDiscriminator: `${index}:${fnv1a32(normalizeFingerprintText(front))}`,
      }
    })
    try {
      const outcomes = await getCardService().createDraftCards(drafts, ctx.anchor)
      const byOrder = new Map<LocalCandidate, CreateOutcome>()
      selected.forEach((c, index) => byOrder.set(c, outcomes[index]))
      setCandidates((prev) =>
        prev.map((item) =>
          mapOutcomes(item, byOrder)
        )
      )
      await useCardsStore.getState().refresh()
    } catch {
      setErrorReason('provider_error')
      setErrorDetail('create_draft_failed')
    } finally {
      setSubmitting(false)
    }
  }

  const outcomeBadge = (outcome: CreateOutcome | undefined): string | null => {
    if (!outcome) {
      return null
    }
    if (outcome.outcome === 'created') {
      return t('cardsInteractiveOutcomeCreated')
    }
    if (outcome.outcome === 'reused') {
      return t('cardsInteractiveOutcomeReused')
    }
    if (outcome.outcome === 'denied') {
      return t('cardsInteractiveOutcomeDenied', { reason: outcome.reason })
    }
    return t('cardsInteractiveOutcomeDenied', { reason: outcome.reason })
  }

  const renderCandidate = (item: LocalCandidate, depth: number) => (
    <div key={item.id} className={styles.candidate} data-depth={depth}>
      <div className={styles.candidateHead}>
        <label className={styles.selectLabel}>
          <input
            type="checkbox"
            checked={item.selected && !item.discarded}
            disabled={item.discarded}
            onChange={() => patch(item.id, { selected: !item.selected, discarded: false })}
          />
          <span className={styles.point}>{item.point}</span>
        </label>
        <span className={styles.kindTag}>{t(KIND_LABEL_KEY[item.suggestedKind])}</span>
      </div>
      {!item.discarded ? (
        <>
          <label className={styles.fieldLabel}>{t('cardsFront')}</label>
          <input
            className={styles.frontInput}
            value={item.draftFront}
            onChange={(event) => patch(item.id, { draftFront: event.target.value })}
            aria-label={t('cardsFront')}
          />
          <label className={styles.fieldLabel}>{t('cardsBack')}</label>
          <textarea
            className={styles.backInput}
            value={item.draftBack}
            rows={3}
            onChange={(event) => patch(item.id, { draftBack: event.target.value })}
            aria-label={t('cardsBack')}
          />
          {item.quote.trim() ? <div className={styles.quote}>{t('cardsInteractiveQuote')}：{item.quote}</div> : null}
          <div className={styles.candidateActions}>
            <Button
              variant="outlined"
              size="s"
              onClick={() => patch(item.id, { discarded: true, selected: false })}
            >
              {t('cardsDiscard')}
            </Button>
            {!item.followUpDone ? (
              <Button
                variant="outlined"
                size="s"
                disabled={item.followUpBusy}
                onClick={() => patch(item.id, { followUpOpen: !item.followUpOpen })}
              >
                {t('cardsInteractiveFollowUp')}
              </Button>
            ) : (
              <span className={styles.followUpDone}>{t('cardsInteractiveFollowUpDone')}</span>
            )}
          </div>
          {item.followUpOpen ? (
            <div className={styles.followUpBox}>
              <textarea
                className={styles.followUpInput}
                rows={2}
                placeholder={t('cardsInteractiveFollowUpPlaceholder')}
                value={item.followUpInstruction ?? ''}
                onChange={(event) => patch(item.id, { followUpInstruction: event.target.value })}
              />
              <div className={styles.followUpActions}>
                <Button
                  variant="primary"
                  size="s"
                  disabled={item.followUpBusy}
                  onClick={() => void submitFollowUp(item.id, item.followUpInstruction ?? '')}
                >
                  {item.followUpBusy ? t('cardsInteractiveLoading') : t('cardsInteractiveFollowUpSubmit')}
                </Button>
                <Button variant="outlined" size="s" onClick={() => patch(item.id, { followUpOpen: false })}>
                  {t('cardsCancelEdit')}
                </Button>
              </div>
              {item.followUpError ? <div className={styles.followUpError}>{item.followUpError}</div> : null}
            </div>
          ) : null}
          {item.children.length ? <div className={styles.children}>{item.children.map((child) => renderCandidate(child, depth + 1))}</div> : null}
        </>
      ) : (
        <div className={styles.discarded}>{t('cardsDiscard')}</div>
      )}
      {item.outcome ? <div className={styles.outcome}>{outcomeBadge(item.outcome)}</div> : null}
    </div>
  )

  return (
    <Modal
      title={t('cardsInteractiveTitle')}
      closable
      onClose={onClose}
      mainClassName={styles.main}
      footer={
        <>
          <Button variant="outlined" onClick={onClose} disabled={submitting}>
            {t('cardsCancelEdit')}
          </Button>
          <Button variant="primary" disabled={submitting || selectedCount === 0} onClick={() => void confirm()}>
            {submitting ? t('cardsInteractiveSubmitting') : t('cardsInteractiveConfirm', { count: selectedCount })}
          </Button>
        </>
      }
    >
      <div className={styles.help}>{t('cardsInteractiveHelp')}</div>
      {phase === 'loading' ? (
        <div className={styles.loading}>{t('cardsInteractiveLoading')}</div>
      ) : phase === 'error' ? (
        <div className={styles.errorBox} role="alert">
          <div className={styles.errorTitle}>
            {t('cardsInteractiveError', { message: t(REASON_KEY[errorReason]) })}
            {errorDetail ? `（${errorDetail}）` : ''}
          </div>
          <Button variant="outlined" size="s" onClick={() => void runAnalyze()}>
            {t('cardsInteractiveRetry')}
          </Button>
        </div>
      ) : candidates.length === 0 ? (
        <div className={styles.errorBox}>{t('cardsInteractiveErrorEmpty')}</div>
      ) : (
        <div className={styles.list}>{candidates.map((item) => renderCandidate(item, 0))}</div>
      )}
    </Modal>
  )
}

function mapOutcomes(item: LocalCandidate, byOrder: Map<LocalCandidate, CreateOutcome>): LocalCandidate {
  return {
    ...item,
    outcome: byOrder.get(item) ?? item.outcome,
    children: item.children.map((child) => mapOutcomes(child, byOrder)),
  }
}
