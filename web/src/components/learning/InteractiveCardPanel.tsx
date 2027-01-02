/**
 * 对话成卡（R4 / F2，R5 增强）面板：AI 分析回复 → 候选知识点逐项确认 / 编辑 / 丢弃 /
 * 合并 / 拆分 / 换题型 / 多轮追问 → 定稿批量入库。
 *
 * 零写入（ADR-012 决策 2 / spec §3.2）：确认前所有候选（含追问 / 拆分子项）只存组件本地
 * state，不调 `port.saveCard`、不写 IndexedDB 候选卡、不建空组；关闭 / 取消即全部丢弃。
 * 注意术语：面板内「对话候选」是内存态，不同于持久化 `status='candidate'` 候选卡。
 */

import { useEffect, useRef, useState } from 'react'
import { Modal } from '../base/Modal.js'
import { Button } from '../base/Button.js'
import { useTranslate, type TranslationKey } from '../../i18n/index.js'
import { getCardService, getInteractiveComposer } from '../../learning/storage/serviceRoot.js'
import { buildInteractiveContext } from '../../services/chat/learningHook.js'
import { useChatStore } from '../../services/chat/store.js'
import type { ConfirmedDraft, CreateOutcome } from '../../learning/services/cardService.js'
import type { CardKind } from '../../learning/ports/cardPort.js'
import {
  InteractiveComposeError,
  type InteractiveFailureReason,
  type InteractiveFollowUp,
} from '../../learning/ports/interactiveComposer.js'
import { useCardsStore } from '../../learning/state/cardsStore.js'
import { createId } from '../../utils/id.js'
import {
  FOLLOW_UP_ROUND_LIMIT,
  appendFollowUpTurn,
  draftIdempotencyDiscriminator,
  followUpContextLines,
  mergeCandidates,
  patchCandidateTree,
  previewClozeSlots,
  splitCandidateTree,
  switchKind,
  type FollowUpTurn,
} from '../../learning/services/interactiveCandidateOps.js'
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
  followUpHistory: FollowUpTurn[]
  followUpBusy: boolean
  followUpInstruction?: string
  followUpError?: string
  splitOpen: boolean
  splitText: string
  splitBusy: boolean
  splitError?: string
  outcome?: CreateOutcome
}

const REASON_KEY: Record<InteractiveFailureReason, TranslationKey> = {
  timeout: 'cardsInteractiveReasonTimeout',
  provider_error: 'cardsInteractiveReasonProvider',
  empty_output: 'cardsInteractiveReasonEmpty',
  invalid_output: 'cardsInteractiveReasonInvalid',
}

const freshChild = (point: string, kind: CardKind, front: string, back: string, quote: string): LocalCandidate => ({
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
  followUpHistory: [],
  followUpBusy: false,
  splitOpen: false,
  splitText: '',
  splitBusy: false,
})

const toLocal = (point: string, kind: CardKind, front: string, back: string, quote: string): LocalCandidate =>
  freshChild(point, kind, front, back, quote)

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

/** 丢弃父项时级联取消其全部子项勾选（N5）。 */
function cascadeUncheck(list: LocalCandidate[], id: string): LocalCandidate[] {
  return list.map((item) => {
    if (item.id === id) {
      const children = item.children.map((child) => ({ ...child, selected: false, children: child.children }))
      return { ...item, selected: false, discarded: true, children }
    }
    return { ...item, children: cascadeUncheck(item.children, id) }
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

  const runAnalyze = async (followUp?: InteractiveFollowUp & { id?: string }) => {
    const followUpId = followUp?.id
    if (busyRef.current) {
      if (followUpId) {
        setCandidates((prev) => patchCandidateTree(prev, followUpId, { followUpBusy: false }))
      }
      return
    }
    const ctx = resolveContext()
    if (!ctx) {
      if (followUpId) {
        setCandidates((prev) => patchCandidateTree(prev, followUpId, { followUpBusy: false }))
      }
      setErrorReason('provider_error')
      setErrorDetail('round_not_found')
      setPhase('error')
      return
    }
    busyRef.current = true
    try {
      const list = await getInteractiveComposer().analyze({ ...ctx.analysis, followUp })
      const mapped = list.map((item) => toLocal(item.point, item.suggestedKind, item.draftFront, item.draftBack, item.quote))
      if (followUp && followUpId) {
        const summary = list.map((item) => item.point).join('；')
        const turn: FollowUpTurn = { instruction: followUp.instruction, summary }
        setCandidates((prev) =>
          patchCandidateTree(prev, followUpId, (item) => ({
            ...item,
            children: mapped,
            followUpOpen: false,
            followUpBusy: false,
            followUpError: undefined,
            followUpHistory: appendFollowUpTurn(item.followUpHistory, turn),
          }))
        )
      } else {
        setCandidates(mapped)
      }
      setPhase('ready')
    } catch (error) {
      if (followUp && followUpId) {
        // N3：追问失败只在该候选卡片内联报错，候选列表保留、其他候选仍可勾选确认。
        const reason =
          error instanceof InteractiveComposeError ? error.reason : 'provider_error'
        const detail = error instanceof Error ? error.message : String(error)
        setCandidates((prev) =>
          patchCandidateTree(prev, followUpId, (item) => ({
            ...item,
            followUpBusy: false,
            followUpError: `${t('cardsInteractiveFollowUpFailed')}${detail && detail !== reason ? `（${detail}）` : ''}`,
          }))
        )
      } else {
        fail(error)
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

  const topLevelSelected = () => candidates.filter((c) => c.selected && !c.discarded)
  const topLevelIds = topLevelSelected().map((c) => c.id)

  // —— R5 合并：勾选 ≥2 项才可执行；合并项原位保留可编辑文本框。 ——
  const canMerge = topLevelSelected().length >= 2
  const applyMerge = () => {
    if (!canMerge) {
      return
    }
    const ids = topLevelIds
    setCandidates((prev) => mergeCandidates(prev, ids) as LocalCandidate[])
  }

  // —— R5 拆分：≥2 非空行走本地逐行拆分（免 API）；单行自然语言走 AI 拆分。 ——
  const applySplit = async (id: string) => {
    const target = flatten(candidates).find((item) => item.id === id)
    if (!target || target.splitBusy) {
      return
    }
    const lines = target.splitText.split(/\n/).map((line) => line.trim()).filter(Boolean)
    const instruction = target.splitText.trim()
    if (lines.length >= 2) {
      setCandidates((prev) =>
        splitCandidateTree(prev, id, lines, (front) =>
          freshChild(
            front.split(/[。？?\n]/).filter(Boolean)[0]?.trim() ?? front,
            target.suggestedKind,
            front,
            target.draftBack,
            target.quote
          )
        )
      )
      return
    }
    if (!instruction) {
      return
    }
    patch(id, { splitBusy: true, splitError: undefined })
    try {
      const drafts = await getInteractiveComposer().splitCard({
        point: target.point,
        suggestedKind: target.suggestedKind,
        draftFront: target.draftFront,
        draftBack: target.draftBack,
        quote: target.quote,
        instruction,
      })
      setCandidates((prev) =>
        splitCandidateTree(
          prev,
          id,
          drafts.map((draft) => draft.draftFront),
          (_front, index) => {
            const draft = drafts[index]
            return freshChild(
              draft.point || draft.draftFront.split(/[。？?\n]/).filter(Boolean)[0]?.trim() || draft.draftFront,
              draft.suggestedKind,
              draft.draftFront,
              draft.draftBack || target.draftBack,
              draft.quote || target.quote
            )
          }
        )
      )
    } catch (error) {
      const detail =
        error instanceof InteractiveComposeError ? t(REASON_KEY[error.reason]) : error instanceof Error ? error.message : String(error)
      patch(id, { splitError: `${t('cardsInteractiveSplitFailed')}（${detail}）` })
    } finally {
      patch(id, { splitBusy: false })
    }
  }

  const applySwitchKind = (id: string, kind: CardKind) => {
    const target = flatten(candidates).find((item) => item.id === id)
    if (!target) {
      return
    }
    setCandidates((prev) => patchCandidate(prev, id, switchKind(target, kind)))
  }

  const submitFollowUp = async (id: string, instruction: string) => {
    if (busyRef.current) {
      return
    }
    const target = flatten(candidates).find((item) => item.id === id)
    if (!target || !instruction.trim() || target.followUpBusy) {
      return
    }
    if (target.followUpHistory.length >= FOLLOW_UP_ROUND_LIMIT) {
      patch(id, { followUpError: t('cardsInteractiveFollowUpLimit', { count: FOLLOW_UP_ROUND_LIMIT }) })
      return
    }
    patch(id, { followUpBusy: true, followUpError: undefined })
    await runAnalyze({ id, point: target.point, instruction: instruction.trim(), history: followUpContextLines(target.followUpHistory) })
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
    const drafts: ConfirmedDraft[] = selected.map((c) => {
      const front = c.draftFront.trim()
      return {
        front,
        backText: c.draftBack.trim(),
        kind: c.suggestedKind,
        ...(c.quote.trim() ? { quote: c.quote.trim() } : {}),
        ...(c.suggestedKind === 'cloze' ? { clozeText: front } : {}),
        idempotencyDiscriminator: draftIdempotencyDiscriminator(front),
      }
    })
    try {
      const outcomes = await getCardService().createDraftCards(drafts, ctx.anchor)
      const byOrder = new Map<LocalCandidate, CreateOutcome>()
      selected.forEach((c, index) => byOrder.set(c, outcomes[index]))
      setCandidates((prev) =>
        prev.map((item) => mapOutcomes(item, byOrder))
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
    return t('cardsInteractiveOutcomeDenied', { reason: outcome.reason })
  }

  const renderKindSelect = (item: LocalCandidate) => (
    <select
      className={styles.kindSelect}
      value={item.suggestedKind}
      aria-label={t('cardsKindAria')}
      onChange={(event) => applySwitchKind(item.id, event.target.value as CardKind)}
    >
      <option value="qa">{t('cardsKindQa')}</option>
      <option value="cloze">{t('cardsKindCloze')}</option>
      {item.suggestedKind === 'diagram' ? <option value="diagram">{t('cardsKindDiagram')}</option> : null}
    </select>
  )

  const renderClozeHint = (item: LocalCandidate) => {
    if (item.suggestedKind !== 'cloze') {
      return null
    }
    const slots = previewClozeSlots(item.draftFront)
    return slots > 0 ? (
      <div className={styles.clozeHint}>{t('cardsInteractiveClozeSlots', { count: slots })}</div>
    ) : (
      <div className={styles.clozeHintMissing}>{t('cardsInteractiveClozeMissing')}</div>
    )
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
        {renderKindSelect(item)}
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
          {renderClozeHint(item)}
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
              onClick={() => setCandidates((prev) => cascadeUncheck(prev, item.id))}
            >
              {t('cardsDiscard')}
            </Button>
            {depth === 0 ? (
              <Button
                variant="outlined"
                size="s"
                disabled={item.splitBusy}
                onClick={() =>
                  patch(item.id, {
                    splitOpen: !item.splitOpen,
                    splitText: item.splitOpen ? item.splitText : '',
                    splitError: undefined,
                  })
                }
              >
                {t('cardsInteractiveSplit')}
              </Button>
            ) : null}
            {item.followUpHistory.length < FOLLOW_UP_ROUND_LIMIT ? (
              <Button
                variant="outlined"
                size="s"
                disabled={item.followUpBusy}
                onClick={() => patch(item.id, { followUpOpen: !item.followUpOpen })}
              >
                {item.followUpHistory.length > 0 ? t('cardsInteractiveFollowUpContinue') : t('cardsInteractiveFollowUp')}
              </Button>
            ) : (
              <span className={styles.followUpDone}>{t('cardsInteractiveFollowUpLimit', { count: FOLLOW_UP_ROUND_LIMIT })}</span>
            )}
          </div>

          {item.followUpHistory.length > 0 ? (
            <div className={styles.followUpRound}>{t('cardsInteractiveFollowUpRound', { count: item.followUpHistory.length })}</div>
          ) : null}

          {item.splitOpen ? (
            // 候选卡很长，拆分框默认在折叠线以下；挂载时滚进可视区并聚焦，
            // 否则移动端看不到输入框和「确认拆分」，会被误认为按钮失效。
            // dataset 守卫保证仅首次挂载滚动，输入过程中的重渲染不重复触发。
            <div
              className={styles.splitBox}
              ref={(el) => {
                if (el && !el.dataset.scrolledIntoView) {
                  el.dataset.scrolledIntoView = '1'
                  el.scrollIntoView({ block: 'nearest' })
                  el.querySelector('textarea')?.focus()
                }
              }}
            >
              <textarea
                className={styles.splitInput}
                rows={3}
                placeholder={t('cardsInteractiveSplitPlaceholder')}
                value={item.splitText}
                onChange={(event) => patch(item.id, { splitText: event.target.value })}
              />
              <div className={styles.followUpActions}>
                <Button
                  variant="primary"
                  size="s"
                  disabled={item.splitBusy || !item.splitText.trim()}
                  onClick={() => void applySplit(item.id)}
                >
                  {item.splitBusy ? t('cardsInteractiveLoading') : t('cardsInteractiveSplitConfirm')}
                </Button>
                <Button variant="outlined" size="s" disabled={item.splitBusy} onClick={() => patch(item.id, { splitOpen: false })}>
                  {t('cardsCancelEdit')}
                </Button>
              </div>
              {item.splitError ? <div className={styles.followUpError}>{item.splitError}</div> : null}
            </div>
          ) : null}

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
        <>
          <div className={styles.toolBar}>
            <Button variant="outlined" size="s" disabled={!canMerge} onClick={applyMerge}>
              {t('cardsInteractiveMerge')}
            </Button>
          </div>
          <div className={styles.list}>{candidates.map((item) => renderCandidate(item, 0))}</div>
        </>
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
