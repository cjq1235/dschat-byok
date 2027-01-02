/**
 * 会话级 AI 对话成卡面板（定稿方案 §3）：上部卡片区（修订日志 / 新候选 / 保护提议 / 旧卡）
 * + 下部成卡指令区。沿用 InteractiveCardPanel 的 Modal 覆盖层形态，不新增路由。
 *
 * 零写入口径：确认前所有候选只存组件内存 state；AI busy 时锁定候选编辑/勾选；
 * 关闭 / 切会话销毁内存态并 abort 在途请求，迟到响应按 requestSeq 丢弃。
 */

import { useEffect, useMemo, useRef, useState } from 'react'
import clsx from 'clsx'
import { Modal } from '../base/Modal.js'
import { Button } from '../base/Button.js'
import { IconButton } from '../base/IconButton.js'
import { IconChevronDownOutline14, IconChevronRightOutline14 } from '../base/icons.js'
import { useTranslate, type TranslationKey } from '../../i18n/index.js'
import { useChatStore } from '../../services/chat/store.js'
import { getVisibleMessages } from '../../services/chat/branches.js'
import { getReplyText } from '../../services/chat/reply.js'
import type { Message, Session } from '../../services/chat/types.js'
import { getCardPort } from '../../learning/storage/serviceRoot.js'
import {
  getSessionCardingComposer,
  getSessionCardingService,
} from '../../learning/storage/serviceRoot.js'
import { collectWebSources } from '../../learning/services/cardEvidence.js'
import type { RoundBlock } from '../../learning/services/cardService.js'
import { useCardsStore } from '../../learning/state/cardsStore.js'
import { createId } from '../../utils/id.js'
import {
  SessionCardingComposeError,
  type SessionCardingFailureReason,
} from '../../learning/ports/sessionCardingComposer.js'
import type { FlashCard } from '../../learning/ports/cardPort.js'
import type { SessionCardingTranscriptMessage } from '../../learning/services/sessionCardingTranscript.js'
import {
  acceptProtectedProposal,
  appendSessionRevision,
  applySessionCardingOutput,
  buildFirstRoundQueryTags,
  buildSessionCardingTranscript,
  buildSessionTagLibrary,
  candidatesToComposerInput,
  captureAnchorSnapshot,
  createDerivedCandidate,
  deriveRevisionHistory,
  emptyConfirmDecisions,
  isNearDuplicateCardDraft,
  mergeSessionCandidates,
  oldCardToSummary,
  patchSessionCandidate,
  recallSessionOldCards,
  rejectProtectedProposal,
  removeSessionCandidate,
  rollbackSessionRevision,
  sessionCandidateClozeOk,
  splitSessionCandidate,
  SessionCardingPromptBudgetError,
  isManualTouchedCard,
  type ProtectedCardingProposal,
  type RecalledOldCard,
  type SessionCardingActiveCandidate,
  type SessionCardingConfirmDecisions,
  type SessionCardingIdFactories,
  type SessionCardingRevisionCounts,
  type SessionCardingSessionState,
} from '../../learning/services/sessionCardingOps.js'
import { previewClozeSlots } from '../../learning/services/interactiveCandidateOps.js'
import styles from './SessionCardingPanel.module.css'

const idFactories: SessionCardingIdFactories = {
  createCandidateId: createId,
  createOriginToken: createId,
  createProposalId: createId,
  createRevisionId: createId,
}

/** 送入 transcript 的上限（与 §6.2 摘要展示一致，完整摘录在 anchorSnapshot 内）。 */
const OLD_CARD_DISPLAY_LIMIT = 30
const REASON_SUFFIX: Record<SessionCardingFailureReason, TranslationKey> = {
  timeout: 'cardsInteractiveReasonTimeout',
  provider_error: 'cardsInteractiveReasonProvider',
  empty_output: 'cardsInteractiveReasonEmpty',
  invalid_output: 'cardsInteractiveReasonInvalid',
}

const toTranscriptMessage = (message: Message): SessionCardingTranscriptMessage => {
  if (message.role === 'user') {
    return { id: message.id, role: 'user', text: message.content }
  }
  const templateOnly =
    message.blocks.length > 0 &&
    message.blocks.every((block) => block.type === 'text' && block.isTemplate === true)
  return {
    id: message.id,
    role: 'assistant',
    text: getReplyText(message),
    status: message.status,
    templateOnly,
    webSources: collectWebSources(message.blocks as unknown as RoundBlock[]),
  }
}

/** 当前可见分支 → transcript + 锚点快照（不含候选等易变状态）。 */
const buildTranscriptParts = (session: Session) => {
  const transcript = buildSessionCardingTranscript(getVisibleMessages(session).map(toTranscriptMessage))
  return {
    transcriptItems: transcript.items,
    anchorSnapshot: captureAnchorSnapshot(transcript, Date.now()),
    transcriptDigest: transcript.transcriptDigest,
    visibleTailMessageId: transcript.visibleTailMessageId,
    droppedMessageCount: transcript.droppedMessageCount,
    hasCompleteTurn: transcript.completeTurnAnchors.length > 0,
  }
}

const emptySessionState = (parts: ReturnType<typeof buildTranscriptParts>): SessionCardingSessionState => ({
  activeCandidates: [],
  protectedProposals: [],
  revisions: [],
  currentRevisionId: null,
  confirmDecisions: emptyConfirmDecisions(),
  transcriptItems: parts.transcriptItems,
  anchorSnapshot: parts.anchorSnapshot,
  transcriptDigest: parts.transcriptDigest,
  visibleTailMessageId: parts.visibleTailMessageId,
  droppedMessageCount: parts.droppedMessageCount,
})

/** 追加一条 revision 并把 currentRevisionId 指到它；候选等快照内容由调用方给出。 */
const withRevision = (
  prev: SessionCardingSessionState,
  patch: Partial<SessionCardingSessionState>,
  meta: {
    kind: 'ai' | 'manual-edit' | 'protected-accept' | 'rollback'
    instruction: string
    summary: string
    counts?: SessionCardingRevisionCounts
  }
): SessionCardingSessionState => {
  const next = { ...prev, ...patch }
  const { revisions, revision } = appendSessionRevision(
    prev.revisions,
    {
      kind: meta.kind,
      instruction: meta.instruction,
      summary: meta.summary,
      counts: meta.counts,
      at: Date.now(),
      activeCandidates: next.activeCandidates,
      protectedProposals: next.protectedProposals,
      confirmDecisions: next.confirmDecisions,
      transcriptItems: next.transcriptItems,
      anchorSnapshot: next.anchorSnapshot,
      transcriptDigest: next.transcriptDigest,
      visibleTailMessageId: next.visibleTailMessageId,
      droppedMessageCount: next.droppedMessageCount,
      basedOnRevisionId: prev.currentRevisionId,
    },
    idFactories
  )
  return { ...next, revisions, currentRevisionId: revision.revisionId }
}

const shortId = (id: string | undefined): string => (id ? id.slice(0, 8) : '—')

export function SessionCardingPanel({
  sessionId,
  sessionTitle,
  onClose,
}: {
  sessionId: string
  sessionTitle: string
  onClose: () => void
}) {
  const t = useTranslate()
  const session = useChatStore((store) => store.sessionCache[sessionId])
  const [booting, setBooting] = useState(true)
  const [state, setState] = useState<SessionCardingSessionState | null>(null)
  const [oldCards, setOldCards] = useState<RecalledOldCard[]>([])
  const [tagLibrary, setTagLibrary] = useState<string[]>([])
  const [cappedOldCardIds, setCappedOldCardIds] = useState<string[]>([])
  const [instruction, setInstruction] = useState('')
  const [busy, setBusy] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<{ reason: SessionCardingFailureReason | 'apply'; detail: string } | null>(null)
  const [confirmError, setConfirmError] = useState('')
  const [confirmClose, setConfirmClose] = useState(false)
  const [splitFor, setSplitFor] = useState<string | null>(null)
  const [splitText, setSplitText] = useState('')
  const [expandedOld, setExpandedOld] = useState<Set<string>>(new Set())
  const [historyOpen, setHistoryOpen] = useState(false)
  const [highlightId, setHighlightId] = useState<string | null>(null)
  const seqRef = useRef(0)
  const inflightRef = useRef<AbortController | null>(null)
  const candidateRefs = useRef(new Map<string, HTMLElement>())

  // —— 打开时引导：构建 transcript 锚点 + 召回旧卡 / 标签库（不自动调模型） ——
  useEffect(() => {
    let cancelled = false
    void (async () => {
      const sess = useChatStore.getState().sessionCache[sessionId]
      const parts = sess ? buildTranscriptParts(sess) : null
      try {
        const pool = await getCardPort().listCards()
        const lib = buildSessionTagLibrary(pool)
        const transcriptText = (parts?.transcriptItems ?? []).map((item) => item.excerpt).join('\n')
        const sameSessionPre = recallSessionOldCards(pool, sessionId, [])
        const sameSessionTags = [...new Set(sameSessionPre.flatMap((recalled) => recalled.card.tags))]
        const queryTags = buildFirstRoundQueryTags({
          transcriptText,
          instruction: '',
          sameSessionTags,
          tagLibrary: lib,
        })
        const recalled = recallSessionOldCards(pool, sessionId, queryTags)
        if (cancelled) {
          return
        }
        setTagLibrary(lib)
        setOldCards(recalled)
        setCappedOldCardIds(recalled.slice(OLD_CARD_DISPLAY_LIMIT).map((recalled) => recalled.card.id))
        setState(parts ? emptySessionState(parts) : null)
      } catch {
        if (!cancelled) {
          setState(parts ? emptySessionState(parts) : null)
        }
      } finally {
        if (!cancelled) {
          setBooting(false)
        }
      }
    })()
    return () => {
      cancelled = true
      seqRef.current += 1
      inflightRef.current?.abort()
      inflightRef.current = null
    }
  }, [sessionId])

  const hasCompleteTurn = state ? state.anchorSnapshot.turnAnchors.length > 0 : false
  const visibleTailId = session ? getVisibleMessages(session).at(-1)?.id : undefined
  const hasNewMessages = Boolean(
    state?.visibleTailMessageId && visibleTailId && visibleTailId !== state.visibleTailMessageId
  )

  // near-duplicate：候选 front 与任一召回旧卡 front 归一指纹相等 → 打标（不阻断）。
  const nearDupCandidateIds = useMemo(() => {
    const ids = new Set<string>()
    if (!state) {
      return ids
    }
    for (const candidate of state.activeCandidates) {
      for (const recalled of oldCards) {
        if (isNearDuplicateCardDraft(recalled.card, { draftFront: candidate.draftFront })) {
          ids.add(candidate.candidateId)
          break
        }
      }
    }
    return ids
  }, [state, oldCards])

  const nearDupOldCardIds = useMemo(() => {
    const ids = new Set<string>()
    if (!state) {
      return ids
    }
    for (const recalled of oldCards) {
      for (const candidate of state.activeCandidates) {
        if (isNearDuplicateCardDraft(recalled.card, { draftFront: candidate.draftFront })) {
          ids.add(recalled.card.id)
          break
        }
      }
    }
    return ids
  }, [state, oldCards])

  const aiHistory = useMemo(() => (state ? deriveRevisionHistory(state.revisions) : []), [state])

  // —— AI 轮次：组装 Composer 输入 → compose → all-or-nothing apply → append revision ——
  const send = async (raw: string) => {
    const text = raw.trim()
    if (!text || busy || submitting || !state) {
      return
    }
    if (!hasCompleteTurn) {
      setError({ reason: 'apply', detail: 'no_complete_turn' })
      return
    }
    const seq = ++seqRef.current
    const controller = new AbortController()
    inflightRef.current = controller
    setBusy(true)
    setError(null)
    setConfirmError('')
    try {
      const output = await getSessionCardingComposer().compose(
        {
          sessionId,
          transcript: state.transcriptItems,
          currentCandidates: candidatesToComposerInput(state.activeCandidates),
          relatedOldCards: oldCards.slice(0, OLD_CARD_DISPLAY_LIMIT).map(oldCardToSummary),
          tagLibrary,
          instruction: text,
          history: aiHistory,
        },
        controller.signal
      )
      if (seqRef.current !== seq) {
        return
      }
      const applied = applySessionCardingOutput({
        activeCandidates: state.activeCandidates,
        protectedProposals: state.protectedProposals,
        output,
        anchorSnapshot: state.anchorSnapshot,
        baseRevisionId: state.currentRevisionId,
        now: Date.now(),
        factories: idFactories,
      })
      if (!applied.ok) {
        setError({ reason: 'apply', detail: applied.detail })
        return
      }
      setState((prev) =>
        prev
          ? withRevision(
              prev,
              {
                activeCandidates: applied.nextActiveCandidates,
                protectedProposals: applied.nextProtectedProposals,
              },
              {
                kind: 'ai',
                counts: applied.revisionSummary,
                instruction: text,
                summary: applied.summary || output.summary,
              }
            )
          : prev
      )
      setInstruction('')
    } catch (cause) {
      if (seqRef.current !== seq) {
        return
      }
      if (cause instanceof DOMException && cause.name === 'AbortError') {
        return
      }
      if (cause instanceof SessionCardingComposeError) {
        setError({
          reason: cause.reason,
          detail: cause.message && cause.message !== cause.reason ? cause.message : '',
        })
      } else if (cause instanceof SessionCardingPromptBudgetError) {
        setError({ reason: 'apply', detail: 'prompt_budget_exceeded' })
      } else {
        setError({
          reason: 'provider_error',
          detail: cause instanceof Error ? cause.message : String(cause),
        })
      }
    } finally {
      if (seqRef.current === seq) {
        setBusy(false)
        inflightRef.current = null
      }
    }
  }

  const cancelInflight = () => {
    inflightRef.current?.abort()
  }

  // —— 手动操作（离散动作各记一条 manual-edit revision；文本编辑即时生效，随下一次快照保留） ——
  const mutateCandidates = (
    next: SessionCardingActiveCandidate[],
    summary: string,
    extra?: Partial<SessionCardingSessionState>
  ) => {
    setState((prev) => (prev ? withRevision(prev, { activeCandidates: next, ...extra }, { kind: 'manual-edit', instruction: '', summary }) : prev))
  }

  const patchCandidate = (candidateId: string, patch: Parameters<typeof patchSessionCandidate>[1]) => {
    setState((prev) => {
      if (!prev) {
        return prev
      }
      return {
        ...prev,
        activeCandidates: prev.activeCandidates.map((candidate) =>
          candidate.candidateId === candidateId ? patchSessionCandidate(candidate, patch) : candidate
        ),
      }
    })
  }

  const toggleSelected = (candidateId: string) => {
    setState((prev) => {
      if (!prev || busy) {
        return prev
      }
      return {
        ...prev,
        activeCandidates: prev.activeCandidates.map((candidate) =>
          candidate.candidateId === candidateId ? { ...candidate, selected: !candidate.selected } : candidate
        ),
      }
    })
  }

  const discardCandidate = (candidateId: string) => {
    setState((prev) => {
      if (!prev) {
        return prev
      }
      const next = removeSessionCandidate(prev.activeCandidates, candidateId)
      const { revisions, revision } = appendSessionRevision(
        prev.revisions,
        {
          kind: 'manual-edit',
          instruction: '',
          summary: '丢弃候选',
          at: Date.now(),
          activeCandidates: next,
          protectedProposals: prev.protectedProposals,
          confirmDecisions: prev.confirmDecisions,
          transcriptItems: prev.transcriptItems,
          anchorSnapshot: prev.anchorSnapshot,
          transcriptDigest: prev.transcriptDigest,
          visibleTailMessageId: prev.visibleTailMessageId,
          droppedMessageCount: prev.droppedMessageCount,
          basedOnRevisionId: prev.currentRevisionId,
        },
        idFactories
      )
      return { ...prev, activeCandidates: next, revisions, currentRevisionId: revision.revisionId }
    })
  }

  const applyMerge = () => {
    if (!state) {
      return
    }
    const ids = state.activeCandidates.filter((c) => c.selected).map((c) => c.candidateId)
    const result = mergeSessionCandidates(state.activeCandidates, ids, idFactories)
    if (result.ok) {
      mutateCandidates(result.candidates, '合并候选')
      setConfirmError('')
    } else {
      setConfirmError(result.reason)
    }
  }

  const applySplit = (candidateId: string) => {
    if (!state) {
      return
    }
    const parts = splitText.split(/\n/).map((line) => line.trim()).filter(Boolean)
    const result = splitSessionCandidate(state.activeCandidates, candidateId, parts, idFactories)
    if (result.ok) {
      mutateCandidates(result.candidates, '拆分候选')
      setSplitFor(null)
      setSplitText('')
    }
  }

  const acceptProposal = (proposalId: string) => {
    setState((prev) => {
      if (!prev) {
        return prev
      }
      const result = acceptProtectedProposal(
        { activeCandidates: prev.activeCandidates, protectedProposals: prev.protectedProposals },
        proposalId
      )
      if (!result.applied) {
        return prev
      }
      return withRevision(
        prev,
        { activeCandidates: result.activeCandidates, protectedProposals: result.protectedProposals },
        { kind: 'protected-accept', instruction: '', summary: '接受保护修改' }
      )
    })
  }

  const rejectProposal = (proposalId: string) => {
    setState((prev) => {
      if (!prev) {
        return prev
      }
      const result = rejectProtectedProposal(
        { activeCandidates: prev.activeCandidates, protectedProposals: prev.protectedProposals },
        proposalId
      )
      if (!result.applied) {
        return prev
      }
      return withRevision(
        prev,
        { protectedProposals: result.protectedProposals },
        { kind: 'manual-edit', instruction: '', summary: '拒绝保护修改' }
      )
    })
  }

  /** 「改这张」：旧卡 → derived-from-old 候选（默认不勾选）；同 target 已有草稿则聚焦既有项。 */
  const deriveFromOld = (recalled: RecalledOldCard) => {
    if (!state || busy) {
      return
    }
    const existing = state.activeCandidates.find((c) => c.targetOldCardId === recalled.card.id)
    if (existing) {
      setHighlightId(existing.candidateId)
      candidateRefs.current.get(existing.candidateId)?.scrollIntoView({ block: 'nearest' })
      setConfirmError('existing_derived')
      return
    }
    const derived = createDerivedCandidate(recalled.card, state.anchorSnapshot, idFactories)
    mutateCandidates([...state.activeCandidates, derived], '改这张旧卡')
    setHighlightId(derived.candidateId)
    requestAnimationFrame(() => {
      candidateRefs.current.get(derived.candidateId)?.scrollIntoView({ block: 'nearest' })
    })
  }

  const rollbackTo = (revisionId: string) => {
    setState((prev) => {
      if (!prev || busy) {
        return prev
      }
      const rolled = rollbackSessionRevision(prev, revisionId, idFactories, Date.now())
      return rolled
    })
  }

  const refreshTranscript = () => {
    const sess = useChatStore.getState().sessionCache[sessionId]
    if (!sess || !state) {
      return
    }
    const parts = buildTranscriptParts(sess)
    setState((prev) =>
      prev
        ? withRevision(
            prev,
            {
              transcriptItems: parts.transcriptItems,
              anchorSnapshot: parts.anchorSnapshot,
              transcriptDigest: parts.transcriptDigest,
              visibleTailMessageId: parts.visibleTailMessageId,
              droppedMessageCount: parts.droppedMessageCount,
            },
            { kind: 'manual-edit', instruction: '', summary: '按当前会话刷新' }
          )
        : prev
    )
  }

  // —— 替换组决策（confirmDecisions.groupDecisions；selected 唯一正本在候选上） ——
  const replaceGroups = useMemo(() => {
    if (!state) {
      return [] as Array<{ targetId: string; members: SessionCardingActiveCandidate[]; canReplace: boolean }>
    }
    const byTarget = new Map<string, SessionCardingActiveCandidate[]>()
    for (const candidate of state.activeCandidates) {
      if (candidate.source === 'derived-from-old' && candidate.targetOldCardId) {
        const list = byTarget.get(candidate.targetOldCardId) ?? []
        list.push(candidate)
        byTarget.set(candidate.targetOldCardId, list)
      }
    }
    return [...byTarget.entries()]
      .filter(([, members]) => members.some((member) => member.selected))
      .map(([targetId, members]) => ({
        targetId,
        members,
        canReplace: members.every((member) => member.selected),
      }))
  }, [state])

  const setGroupDecision = (targetId: string, decision: 'create-only' | 'replace-old') => {
    setState((prev) => {
      if (!prev) {
        return prev
      }
      const groupDecisions: SessionCardingConfirmDecisions['groupDecisions'] = {
        ...prev.confirmDecisions.groupDecisions,
        [targetId]: decision,
      }
      return { ...prev, confirmDecisions: { ...prev.confirmDecisions, groupDecisions } }
    })
  }

  const toggleProtectedConfirm = (targetId: string) => {
    setState((prev) => {
      if (!prev) {
        return prev
      }
      const list = prev.confirmDecisions.protectedConfirmedTargetIds
      const next = list.includes(targetId) ? list.filter((id) => id !== targetId) : [...list, targetId]
      return { ...prev, confirmDecisions: { ...prev.confirmDecisions, protectedConfirmedTargetIds: next } }
    })
  }

  const selectedCandidates = state?.activeCandidates.filter((c) => c.selected) ?? []
  const selectedCount = selectedCandidates.length
  const mergeIds = selectedCount >= 2

  const confirm = async () => {
    if (!state || submitting || selectedCount === 0) {
      return
    }
    setSubmitting(true)
    setConfirmError('')
    const decisions = state.confirmDecisions
    const choices = selectedCandidates.map((candidate) => ({
      candidateId: candidate.candidateId,
      decision:
        candidate.source === 'derived-from-old' &&
        candidate.targetOldCardId &&
        decisions.groupDecisions[candidate.targetOldCardId] === 'replace-old'
          ? ('replace-old' as const)
          : ('create-only' as const),
    }))
    try {
      const result = await getSessionCardingService().confirmSessionCardingBatch({
        sessionId,
        choices,
        protectedConfirmedTargetIds: decisions.protectedConfirmedTargetIds,
        activeCandidates: state.activeCandidates,
      })
      if (!result.ok) {
        setConfirmError(
          result.reason === 'idempotency_conflict' || result.reason === 'target_conflict'
            ? `conflict:${result.conflictCardIds?.length ?? 0}`
            : result.reason
        )
        return
      }
      const submitted = new Set(selectedCandidates.map((c) => c.candidateId))
      const remaining = state.activeCandidates.filter((c) => !submitted.has(c.candidateId))
      const remainingIds = new Set(remaining.map((c) => c.candidateId))
      const proposals = state.protectedProposals.filter((p) => remainingIds.has(p.targetCandidateId))
      setState((prev) =>
        prev
          ? withRevision(
              prev,
              {
                activeCandidates: remaining,
                protectedProposals: proposals,
                confirmDecisions: emptyConfirmDecisions(),
              },
              { kind: 'manual-edit', instruction: '', summary: `已入库 ${result.cardIds.length} 张` }
            )
          : prev
      )
      await useCardsStore.getState().refresh()
    } catch (cause) {
      setConfirmError(cause instanceof Error ? cause.message : String(cause))
    } finally {
      setSubmitting(false)
    }
  }

  const requestClose = () => {
    const dirty = (state?.activeCandidates.length ?? 0) > 0 || (state?.protectedProposals.length ?? 0) > 0
    if (dirty && !confirmClose) {
      setConfirmClose(true)
      return
    }
    onClose()
  }

  const errorText = ((): string => {
    if (!error) {
      return ''
    }
    if (error.reason === 'apply') {
      if (error.detail === 'no_complete_turn') {
        return t('sessionCardingErrorNoTurn')
      }
      if (error.detail === 'prompt_budget_exceeded') {
        return t('sessionCardingErrorBudget')
      }
      return t('sessionCardingErrorApply', { detail: error.detail })
    }
    const suffix = t(REASON_SUFFIX[error.reason])
    return `${suffix}${error.detail ? `（${error.detail}）` : ''}`
  })()

  const renderCandidate = (candidate: SessionCardingActiveCandidate) => {
    const nearDup = nearDupCandidateIds.has(candidate.candidateId)
    const clozeInvalid = candidate.suggestedKind === 'cloze' && !sessionCandidateClozeOk(candidate)
    return (
      <div
        key={candidate.candidateId}
        className={clsx(styles.candidate, highlightId === candidate.candidateId && styles.highlight)}
        ref={(el) => {
          if (el) {
            candidateRefs.current.set(candidate.candidateId, el)
          } else {
            candidateRefs.current.delete(candidate.candidateId)
          }
        }}
      >
        <div className={styles.candHead}>
          <label className={styles.selectLabel}>
            <input
              type="checkbox"
              checked={candidate.selected}
              disabled={busy}
              onChange={() => toggleSelected(candidate.candidateId)}
            />
            <span className={styles.point}>{candidate.point || candidate.draftFront.slice(0, 40)}</span>
          </label>
          <span className={styles.badge}>{t('sessionCardingUnconfirmedBadge')}</span>
          {candidate.manualTouched ? <span className={styles.badgeWarn}>{t('sessionCardingManualBadge')}</span> : null}
          {candidate.source === 'derived-from-old' ? (
            <span className={styles.badgeInfo}>{t('sessionCardingDerivedBadge')}</span>
          ) : null}
          {nearDup ? <span className={styles.badgeWarn}>{t('sessionCardingNearDupBadge')}</span> : null}
          {clozeInvalid ? <span className={styles.badgeWarn}>{t('cardsInteractiveClozeMissing')}</span> : null}
          <select
            className={styles.kindSelect}
            value={candidate.suggestedKind}
            aria-label={t('cardsKindAria')}
            disabled={busy}
            onChange={(event) =>
              patchCandidate(candidate.candidateId, { suggestedKind: event.target.value as 'qa' | 'cloze' })
            }
          >
            <option value="qa">{t('cardsKindQa')}</option>
            <option value="cloze">{t('cardsKindCloze')}</option>
          </select>
        </div>
        {candidate.source === 'derived-from-old' ? (
          <div className={styles.derivedHint}>
            {t('sessionCardingDerivedHint', { id: shortId(candidate.targetOldCardId) })}
          </div>
        ) : null}
        <label className={styles.fieldLabel}>{t('cardsFront')}</label>
        <input
          className={styles.frontInput}
          value={candidate.draftFront}
          disabled={busy}
          onChange={(event) => patchCandidate(candidate.candidateId, { draftFront: event.target.value })}
          aria-label={t('cardsFront')}
        />
        {candidate.suggestedKind === 'cloze' ? (
          <div className={clozeInvalid ? styles.clozeHintMissing : styles.clozeHint}>
            {clozeInvalid
              ? t('cardsInteractiveClozeMissing')
              : t('cardsInteractiveClozeSlots', { count: previewClozeSlots(candidate.draftFront) })}
          </div>
        ) : null}
        <label className={styles.fieldLabel}>{t('cardsBack')}</label>
        <textarea
          className={styles.backInput}
          value={candidate.draftBack}
          rows={3}
          disabled={busy}
          onChange={(event) => patchCandidate(candidate.candidateId, { draftBack: event.target.value })}
          aria-label={t('cardsBack')}
        />
        {candidate.quote.trim() ? (
          <div className={styles.quote}>
            {t('cardsInteractiveQuote')}：{candidate.quote}
          </div>
        ) : null}
        {candidate.tags.length ? <div className={styles.tags}>{candidate.tags.join(' · ')}</div> : null}
        <div className={styles.candidateActions}>
          <Button variant="outlined" size="s" disabled={busy} onClick={() => discardCandidate(candidate.candidateId)}>
            {t('cardsDiscard')}
          </Button>
          <Button
            variant="outlined"
            size="s"
            disabled={busy}
            onClick={() => {
              setSplitFor(splitFor === candidate.candidateId ? null : candidate.candidateId)
              setSplitText('')
            }}
          >
            {t('cardsInteractiveSplit')}
          </Button>
        </div>
        {splitFor === candidate.candidateId ? (
          <div className={styles.splitBox}>
            <textarea
              className={styles.splitInput}
              rows={3}
              placeholder={t('cardsInteractiveSplitPlaceholder')}
              value={splitText}
              onChange={(event) => setSplitText(event.target.value)}
            />
            <div className={styles.candidateActions}>
              <Button
                variant="primary"
                size="s"
                disabled={splitText.split(/\n/).map((l) => l.trim()).filter(Boolean).length < 2}
                onClick={() => applySplit(candidate.candidateId)}
              >
                {t('cardsInteractiveSplitConfirm')}
              </Button>
              <Button variant="outlined" size="s" onClick={() => setSplitFor(null)}>
                {t('cardsCancelEdit')}
              </Button>
            </div>
          </div>
        ) : null}
      </div>
    )
  }

  const renderProposal = (proposal: ProtectedCardingProposal) => {
    const target = state?.activeCandidates.find((c) => c.candidateId === proposal.targetCandidateId)
    return (
      <div key={proposal.proposalId} className={styles.proposal}>
        <div className={styles.proposalHead}>
          <span className={styles.badgeWarn}>{t('sessionCardingManualBadge')}</span>
          <span>
            {proposal.kind === 'rewrite' ? t('sessionCardingProposalRewrite') : t('sessionCardingProposalRemove')}
            {target ? `：${target.point || target.draftFront.slice(0, 30)}` : ''}
          </span>
        </div>
        {proposal.kind === 'rewrite' && proposal.proposedCandidate ? (
          <div className={styles.proposalDiff}>
            <div>
              <span className={styles.diffLabel}>{t('cardsFront')}</span>
              <div className={styles.diffOld}>{target?.draftFront}</div>
              <div className={styles.diffNew}>{proposal.proposedCandidate.draftFront}</div>
            </div>
            <div>
              <span className={styles.diffLabel}>{t('cardsBack')}</span>
              <div className={styles.diffOld}>{target?.draftBack}</div>
              <div className={styles.diffNew}>{proposal.proposedCandidate.draftBack}</div>
            </div>
          </div>
        ) : null}
        <div className={styles.candidateActions}>
          <Button variant="primary" size="s" disabled={busy} onClick={() => acceptProposal(proposal.proposalId)}>
            {t('sessionCardingProposalAccept')}
          </Button>
          <Button variant="outlined" size="s" disabled={busy} onClick={() => rejectProposal(proposal.proposalId)}>
            {t('sessionCardingProposalReject')}
          </Button>
        </div>
      </div>
    )
  }

  const renderOldCard = (recalled: RecalledOldCard) => {
    const card: FlashCard = recalled.card
    const expanded = expandedOld.has(card.id)
    const capped = cappedOldCardIds.includes(card.id)
    const nearDup = nearDupOldCardIds.has(card.id)
    return (
      <div key={card.id} className={styles.oldCard}>
        <div className={styles.oldCardHead}>
          <IconButton
            size="xs"
            tone="primary"
            icon={expanded ? <IconChevronDownOutline14 /> : <IconChevronRightOutline14 />}
            aria-label={expanded ? t('sessionCardingCollapse') : t('sessionCardingExpand')}
            onClick={() =>
              setExpandedOld((prev) => {
                const next = new Set(prev)
                if (next.has(card.id)) {
                  next.delete(card.id)
                } else {
                  next.add(card.id)
                }
                return next
              })
            }
          />
          <span className={styles.oldFront}>{card.front}</span>
          {recalled.inSameSession ? <span className={styles.badgeInfo}>{t('sessionCardingOldCardInSession')}</span> : null}
          {isManualTouchedCard(card) ? (
            <span className={styles.badgeWarn}>{t('sessionCardingOldCardProtected')}</span>
          ) : null}
          {capped ? <span className={styles.badge}>{t('sessionCardingOldCardCapped')}</span> : null}
          {nearDup ? <span className={styles.badgeWarn}>{t('sessionCardingOldCardNearDup')}</span> : null}
          <Button variant="outlined" size="s" disabled={busy} onClick={() => deriveFromOld(recalled)}>
            {t('sessionCardingEditThis')}
          </Button>
        </div>
        {expanded ? (
          <div className={styles.oldCardBody}>
            <div className={styles.oldField}>
              <span className={styles.diffLabel}>{t('cardsBack')}</span>
              <div>{card.backText}</div>
            </div>
            <div className={styles.oldMeta}>
              {card.tags.length ? <span>{t('sessionCardingTags')}: {card.tags.join(' · ')}</span> : null}
              <span>
                {t('sessionCardingOldCardMeta', {
                  status: card.status,
                  interval: card.interval,
                  reps: card.reps,
                })}
              </span>
            </div>
          </div>
        ) : null}
      </div>
    )
  }

  const candidates = state?.activeCandidates ?? []
  const proposals = state?.protectedProposals ?? []
  const aiRevisions = state?.revisions.filter((revision) => revision.kind === 'ai') ?? []

  return (
    <Modal
      title={t('sessionCardingTitle')}
      closable
      onClose={requestClose}
      mainClassName={styles.main}
      footer={
        <>
          <Button variant="outlined" onClick={requestClose} disabled={submitting}>
            {t('cardsCancelEdit')}
          </Button>
          <Button variant="primary" disabled={submitting || selectedCount === 0 || !hasCompleteTurn} onClick={() => void confirm()}>
            {submitting ? t('sessionCardingConfirmSubmitting') : t('sessionCardingConfirmSubmit', { count: selectedCount })}
          </Button>
        </>
      }
    >
      <div className={styles.header}>
        <span className={styles.headerTitle}>{sessionTitle || t('untitledChat')}</span>
        <span className={styles.headerMeta}>
          {t('sessionCardingHeaderMeta', { candidates: candidates.length, selected: selectedCount })}
        </span>
      </div>

      {confirmClose ? (
        <div className={styles.closeConfirm} role="alert">
          <span>{t('sessionCardingCloseConfirm')}</span>
          <span className={styles.candidateActions}>
            <Button variant="danger" size="s" onClick={onClose}>
              {t('sessionCardingCloseAnyway')}
            </Button>
            <Button variant="outlined" size="s" onClick={() => setConfirmClose(false)}>
              {t('sessionCardingKeepEditing')}
            </Button>
          </span>
        </div>
      ) : null}

      {hasNewMessages ? (
        <div className={styles.newMessages}>
          <span>{t('sessionCardingNewMessages')}</span>
          <Button variant="outlined" size="s" onClick={refreshTranscript} disabled={busy}>
            {t('sessionCardingRefreshTranscript')}
          </Button>
        </div>
      ) : null}

      {error ? (
        <div className={styles.errorBox} role="alert">
          {errorText}
        </div>
      ) : null}
      {confirmError ? (
        <div className={styles.errorBox} role="alert">
          {confirmError.startsWith('conflict:')
            ? t('sessionCardingConfirmConflict', { count: Number(confirmError.split(':')[1]) || 0 })
            : confirmError === 'existing_derived'
              ? t('sessionCardingExistingDerived')
              : t('sessionCardingConfirmFailed', { reason: confirmError })}
        </div>
      ) : null}

      <div className={styles.scroll}>
        {aiRevisions.length ? (
          <div className={styles.section}>
            <button type="button" className={styles.sectionToggle} onClick={() => setHistoryOpen(!historyOpen)}>
              {historyOpen ? <IconChevronDownOutline14 /> : <IconChevronRightOutline14 />}
              {t('sessionCardingRevisions')}（{aiRevisions.length}）
            </button>
            {historyOpen ? (
              <div className={styles.revisionList}>
                {[...aiRevisions].reverse().map((revision) => (
                  <div key={revision.revisionId} className={styles.revisionItem}>
                    <span className={styles.revisionSummary}>
                      {revision.instruction ? `${revision.instruction} — ` : ''}
                      {revision.summary}
                    </span>
                    <Button
                      variant="outlined"
                      size="s"
                      disabled={busy || revision.revisionId === state?.currentRevisionId}
                      onClick={() => rollbackTo(revision.revisionId)}
                    >
                      {t('sessionCardingRevisionRollback')}
                    </Button>
                  </div>
                ))}
              </div>
            ) : null}
          </div>
        ) : null}

        <div className={styles.section}>
          <div className={styles.sectionTitle}>
            {t('sessionCardingSectionCandidates')}（{candidates.length}）
          </div>
          {booting ? (
            <div className={styles.loading}>{t('cardsInteractiveLoading')}</div>
          ) : candidates.length === 0 ? (
            <div className={styles.emptyHint}>{t('sessionCardingEmptyCandidates')}</div>
          ) : (
            <>
              <div className={styles.toolBar}>
                <Button variant="outlined" size="s" disabled={busy || !mergeIds} onClick={applyMerge}>
                  {t('cardsInteractiveMerge')}
                </Button>
              </div>
              {candidates.map(renderCandidate)}
            </>
          )}
        </div>

        {proposals.length ? (
          <div className={styles.section}>
            <div className={styles.sectionTitle}>{t('sessionCardingSectionProposals')}</div>
            {proposals.map(renderProposal)}
          </div>
        ) : null}

        {replaceGroups.length ? (
          <div className={styles.section}>
            <div className={styles.sectionTitle}>{t('sessionCardingConfirmTitle')}</div>
            {replaceGroups.map((group) => {
              const decision =
                state?.confirmDecisions.groupDecisions[group.targetId] ?? 'create-only'
              const needsProtected = group.members.some((member) => member.protectedOldTarget)
              const protectedConfirmed = state?.confirmDecisions.protectedConfirmedTargetIds.includes(group.targetId) ?? false
              return (
                <div key={group.targetId} className={styles.replaceGroup}>
                  <div className={styles.replaceGroupTitle}>
                    {t('sessionCardingReplaceGroup', { id: shortId(group.targetId), count: group.members.length })}
                  </div>
                  <label className={styles.radioLabel}>
                    <input
                      type="radio"
                      name={`decision-${group.targetId}`}
                      checked={decision === 'create-only'}
                      onChange={() => setGroupDecision(group.targetId, 'create-only')}
                    />
                    {t('sessionCardingDecisionCreateOnly')}
                  </label>
                  <label className={clsx(styles.radioLabel, !group.canReplace && styles.radioDisabled)}>
                    <input
                      type="radio"
                      name={`decision-${group.targetId}`}
                      checked={decision === 'replace-old'}
                      disabled={!group.canReplace}
                      onChange={() => setGroupDecision(group.targetId, 'replace-old')}
                    />
                    {t('sessionCardingDecisionReplaceOld')}
                  </label>
                  {!group.canReplace ? <div className={styles.hint}>{t('sessionCardingReplaceNeedsAll')}</div> : null}
                  {needsProtected ? (
                    <label className={styles.radioLabel}>
                      <input
                        type="checkbox"
                        checked={protectedConfirmed}
                        onChange={() => toggleProtectedConfirm(group.targetId)}
                      />
                      {t('sessionCardingProtectedConfirm')}
                    </label>
                  ) : null}
                </div>
              )
            })}
          </div>
        ) : null}

        <div className={styles.section}>
          <div className={styles.sectionTitle}>
            {t('sessionCardingSectionOldCards')}（{oldCards.length}）
          </div>
          {oldCards.length === 0 ? (
            <div className={styles.emptyHint}>{t('sessionCardingNoOldCards')}</div>
          ) : (
            oldCards.slice(0, OLD_CARD_DISPLAY_LIMIT).map(renderOldCard)
          )}
        </div>
      </div>

      <div className={styles.composer}>
        {busy ? (
          <Button variant="outlined" size="m" onClick={cancelInflight}>
            {t('sessionCardingCancel')}
          </Button>
        ) : null}
        <Button
          variant="outlined"
          size="m"
          disabled={busy || !hasCompleteTurn}
          onClick={() => void send('整理本次对话')}
        >
          {t('sessionCardingQuickOrganize')}
        </Button>
        <input
          className={styles.instructionInput}
          value={instruction}
          placeholder={t('sessionCardingInstructionPlaceholder')}
          disabled={busy}
          onChange={(event) => setInstruction(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter' && !event.nativeEvent.isComposing) {
              event.preventDefault()
              void send(instruction)
            }
          }}
          aria-label={t('sessionCardingInstructionAria')}
        />
        <Button variant="primary" size="m" disabled={busy || !instruction.trim()} onClick={() => void send(instruction)}>
          {busy ? t('sessionCardingLoading') : t('sessionCardingSend')}
        </Button>
      </div>
    </Modal>
  )
}

