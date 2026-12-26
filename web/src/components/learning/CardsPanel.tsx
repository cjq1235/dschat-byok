import { useEffect, useMemo, useState } from 'react'
import { IconCloseOutline16, IconDownloadOutline16 } from '../base/icons.js'
import { IconButton } from '../base/IconButton.js'
import { Button } from '../base/Button.js'
import { Select } from '../base/Select.js'
import { ErrorBoundary } from '../base/ErrorBoundary.js'
import { useCardsStore, type CardsTab } from '../../learning/state/cardsStore.js'
import { readOverride } from '../../learning/services/policySettings.js'
import type {
  BlockSnapshot,
  CardKind,
  FlashCard,
  Rating,
  Strategy,
} from '../../learning/ports/cardPort.js'
import { showToast } from '../base/toastState.js'
import { useTranslate, type TranslationKey } from '../../i18n/index.js'
import { SafeSvg } from './SafeSvg.js'
import { Markdown } from '../markdown/Markdown.js'
import { formatClozeFront } from '../../learning/services/clozeView.js'
import styles from './CardsPanel.module.css'

const SESSION_STRATEGIES: { value: Strategy; label: TranslationKey }[] = [
  { value: 'inherit', label: 'cardsStrategyInherit' },
  { value: 'off', label: 'cardsStrategyOff' },
  { value: 'manual', label: 'cardsStrategyManual' },
  { value: 'semi-auto', label: 'cardsStrategySemiAuto' },
  { value: 'auto', label: 'cardsStrategyAuto' },
]

const TABS: { value: CardsTab; label: TranslationKey }[] = [
  { value: 'review', label: 'cardsTabReview' },
  { value: 'candidates', label: 'cardsTabCandidates' },
  { value: 'manage', label: 'cardsTabManage' },
  { value: 'workspace', label: 'cardsTabWorkspace' },
]

const RATINGS: { value: Rating; label: TranslationKey }[] = [
  { value: 'again', label: 'cardsRatingAgain' },
  { value: 'hard', label: 'cardsRatingHard' },
  { value: 'good', label: 'cardsRatingGood' },
  { value: 'easy', label: 'cardsRatingEasy' },
]

export const CardsPanel = () => {
  const t = useTranslate()
  const open = useCardsStore((state) => state.open)
  const tab = useCardsStore((state) => state.tab)
  const closePanel = useCardsStore((state) => state.closePanel)
  const setTab = useCardsStore((state) => state.setTab)
  const load = useCardsStore((state) => state.load)
  const currentSessionId = useCardsStore((state) => state.currentSessionId)
  const setSessionOverride = useCardsStore((state) => state.setSessionOverride)
  const setSessionGroupMode = useCardsStore((state) => state.setSessionGroupMode)
  const sessionGroupMode = useCardsStore((state) => state.sessionGroupMode)

  useEffect(() => {
    if (open) {
      void load()
    }
  }, [open, load])

  if (!open) {
    return null
  }

  return (
    <aside className={styles.panel}>
      <div className={styles.header}>
        <div className={styles.title}>{t('cardsPanelTitle')}</div>
        <div className={styles.headerActions}>
          {currentSessionId ? (
            <Select
              ariaLabel={t('cardsPolicyDefaultAria')}
              value={readOverride('chat', currentSessionId)}
              options={SESSION_STRATEGIES.map((item) => ({
                value: item.value,
                label: t(item.label),
              }))}
              onChange={(value) => setSessionOverride(currentSessionId, value)}
            />
          ) : null}
          {currentSessionId ? (
            <Select
              ariaLabel={t('cardsGroupModeAria')}
              value={sessionGroupMode(currentSessionId)}
              options={[
                { value: 'A', label: t('cardsGroupModeA') },
                { value: 'B', label: t('cardsGroupModeB') },
              ]}
              onChange={(value) => setSessionGroupMode(currentSessionId, value)}
            />
          ) : null}
          {tab === 'manage' ? <ExportMenu /> : null}
          <IconButton icon={<IconCloseOutline16 />} aria-label={t('close')} onClick={closePanel} />
        </div>
      </div>
      <div className={styles.tabs}>
        {TABS.map((item) => (
          <button
            key={item.value}
            type="button"
            className={styles.tab}
            aria-pressed={tab === item.value}
            onClick={() => setTab(item.value)}
          >
            {t(item.label)}
          </button>
        ))}
      </div>
      <div className={styles.content}>
        <ErrorBoundary level="message">
          {tab === 'review' ? <ReviewView /> : null}
          {tab === 'candidates' ? <CandidateView /> : null}
          {tab === 'manage' ? <ManageView /> : null}
          {tab === 'workspace' ? <WorkspaceView /> : null}
        </ErrorBoundary>
      </div>
    </aside>
  )
}

function ExportMenu() {
  const exportText = useCardsStore((state) => state.exportText)
  const [busy, setBusy] = useState(false)
  const onExport = async (format: 'json' | 'markdown' | 'anki') => {
    setBusy(true)
    try {
      const text = await exportText(format)
      const blob = new Blob([text], { type: 'text/plain;charset=utf-8' })
      const url = URL.createObjectURL(blob)
      const link = document.createElement('a')
      link.href = url
      link.download = `cards.${format === 'anki' ? 'csv' : format}`
      link.click()
      URL.revokeObjectURL(url)
    } finally {
      setBusy(false)
    }
  }
  return (
    <div className={styles.export}>
      <IconDownloadOutline16 />
      <Button size="s" variant="outlined" disabled={busy} onClick={() => void onExport('json')}>
        JSON
      </Button>
      <Button size="s" variant="outlined" disabled={busy} onClick={() => void onExport('markdown')}>
        Markdown
      </Button>
      <Button size="s" variant="outlined" disabled={busy} onClick={() => void onExport('anki')}>
        Anki CSV
      </Button>
    </div>
  )
}

function ReviewView() {
  const t = useTranslate()
  const dueCards = useCardsStore((state) => state.dueCards)
  const groups = useCardsStore((state) => state.groups)
  const gradeSingle = useCardsStore((state) => state.gradeSingle)
  const gradeGroup = useCardsStore((state) => state.gradeGroup)
  const [currentGroup, setCurrentGroup] = useState<string | null>(null)

  const grouped = useMemo(() => {
    const byGroup = new Map<string, FlashCard[]>()
    for (const card of dueCards) {
      const key = card.groupId ?? `single:${card.id}`
      byGroup.set(key, [...(byGroup.get(key) ?? []), card])
    }
    return [...byGroup.entries()]
  }, [dueCards])

  if (dueCards.length === 0) {
    return <div className={styles.empty}>{t('cardsEmpty')}</div>
  }

  const activeGroup = currentGroup ?? grouped[0]?.[0]
  const groupCards = activeGroup ? (grouped.find(([key]) => key === activeGroup)?.[1] ?? []) : []
  const groupMeta = activeGroup?.startsWith('single:')
    ? undefined
    : groups.find((group) => group.id === activeGroup)

  const onRate = (rating: Rating) => {
    if (!activeGroup) {
      return
    }
    if (activeGroup.startsWith('single:')) {
      const card = groupCards[0]
      if (card) {
        void gradeSingle(card.id, rating)
      }
    } else {
      const ratings = Object.fromEntries(groupCards.map((card) => [card.id, rating]))
      void gradeGroup(activeGroup, ratings)
      setCurrentGroup(null)
    }
  }

  return (
    <div className={styles.review}>
      <div className={styles.reviewMeta}>
        {t('cardsReviewDue', { count: dueCards.length })}
        {groupMeta
          ? ` · ${t('cardsGroupCount', { count: groupMeta.cardIds.length })}`
          : ` · ${t('cardsSingle')}`}
      </div>
      {groupCards.map((card) => (
        <CardFace key={card.id} card={card} />
      ))}
      <div className={styles.ratings}>
        {RATINGS.map((item) => (
          <Button key={item.value} variant="outlined" size="m" onClick={() => onRate(item.value)}>
            {t(item.label)}
          </Button>
        ))}
      </div>
    </div>
  )
}

function CardMarkdown({ content, cacheKey }: { content: string; cacheKey: string }) {
  return (
    <Markdown
      className={styles.cardMarkdown}
      content={content}
      loading={false}
      cacheKey={cacheKey}
      disableLink={false}
    />
  )
}

function CardFace({ card }: { card: FlashCard }) {
  const t = useTranslate()
  const [revealed, setRevealed] = useState(false)
  const front =
    card.kind === 'cloze' ? formatClozeFront(card.front, card.cloze.slots, revealed) : card.front
  const svgBlock = card.backBlocks.find(
    (block): block is Extract<BlockSnapshot, { type: 'view' }> =>
      block.type === 'view' && Boolean(block.svg)
  )
  return (
    <div className={styles.face}>
      <div className={styles.front}>
        <CardMarkdown content={front} cacheKey={`${card.id}-front-${revealed}`} />
      </div>
      {revealed ? (
        <>
          {card.backText ? (
            <div className={styles.back}>
              <CardMarkdown content={card.backText} cacheKey={`${card.id}-back`} />
            </div>
          ) : null}
          {svgBlock?.svg ? <SafeSvg svg={svgBlock.svg} alt={card.front} /> : null}
        </>
      ) : (
        <Button variant="outlined" size="s" onClick={() => setRevealed(true)}>
          {t('cardsRevealAnswer')}
        </Button>
      )}
      {card.tags.length > 0 ? <div className={styles.tags}>{card.tags.join(' · ')}</div> : null}
    </div>
  )
}

function CandidateView() {
  const t = useTranslate()
  const candidates = useCardsStore((state) => state.candidates)
  const confirmCandidate = useCardsStore((state) => state.confirmCandidate)
  const discardCandidate = useCardsStore((state) => state.discardCandidate)

  interface CandidateDraft {
    front: string
    back: string
    tags: string
    kind: CardKind
    clozeText: string
    removed: number[]
  }
  const [editing, setEditing] = useState<Record<string, CandidateDraft>>({})

  if (candidates.length === 0) {
    return <div className={styles.empty}>{t('cardsCandidateEmpty')}</div>
  }

  const draftOf = (card: FlashCard): CandidateDraft =>
    editing[card.id] ?? {
      front: card.front,
      back: card.backText,
      tags: card.tags.join(', '),
      kind: card.kind,
      clozeText: card.front,
      removed: [],
    }
  const patch = (card: FlashCard, field: keyof CandidateDraft, value: string | number[]) =>
    setEditing((prev) => ({ ...prev, [card.id]: { ...draftOf(card), [field]: value } }))

  const onConfirm = async (card: FlashCard) => {
    const d = draftOf(card)
    const tags = d.tags
      .split(',')
      .map((tag) => tag.trim())
      .filter(Boolean)
    const next = await confirmCandidate(card.id, {
      front: d.front,
      backText: d.back,
      tags,
      kind: d.kind,
      clozeText: d.clozeText,
      removeSourceRefs: d.removed,
    })
    if (!next) {
      showToast(t('cardsConfirmFail'))
    }
  }

  return (
    <div className={styles.candidates}>
      {candidates.map((card) => {
        const draft = draftOf(card)
        const visibleRefs = card.source.sourceRefs
          .map((ref, index) => ({ ref, index }))
          .filter(({ index }) => !draft.removed.includes(index))
        return (
          <div key={card.id} className={styles.candidate}>
            <textarea
              className={styles.textarea}
              value={draft.front}
              onChange={(event) => patch(card, 'front', event.target.value)}
              aria-label={t('cardsFront')}
            />
            <textarea
              className={styles.textarea}
              value={draft.back}
              onChange={(event) => patch(card, 'back', event.target.value)}
              aria-label={t('cardsBack')}
            />
            <Select
              ariaLabel={t('cardsKindAria')}
              value={draft.kind}
              options={[
                { value: 'qa', label: t('cardsKindQa') },
                { value: 'cloze', label: t('cardsKindCloze') },
              ]}
              onChange={(value) => patch(card, 'kind', value as CardKind)}
            />
            {draft.kind === 'cloze' ? (
              <textarea
                className={styles.textarea}
                value={draft.clozeText}
                onChange={(event) => patch(card, 'clozeText', event.target.value)}
                aria-label={t('cardsClozeText')}
                placeholder={t('cardsClozeText')}
              />
            ) : null}
            <input
              className={styles.tagsInput}
              value={draft.tags}
              onChange={(event) => patch(card, 'tags', event.target.value)}
              placeholder={t('cardsTagsPlaceholder')}
            />
            {visibleRefs.length > 0 ? (
              <div className={styles.sourceRefs}>
                <div className={styles.sourceRefsTitle}>{t('cardsSourceRefs')}</div>
                {visibleRefs.map(({ ref, index }) => (
                  <div key={index} className={styles.sourceRef}>
                    <span>{ref.excerpt}</span>
                    <Button
                      size="s"
                      variant="dangerOutlined"
                      onClick={() => patch(card, 'removed', [...draft.removed, index])}
                    >
                      {t('cardsRemoveSource')}
                    </Button>
                  </div>
                ))}
              </div>
            ) : null}
            <div className={styles.row}>
              <Button size="s" variant="primary" onClick={() => void onConfirm(card)}>
                {t('cardsConfirm')}
              </Button>
              <Button
                size="s"
                variant="dangerOutlined"
                onClick={() => void discardCandidate(card.id)}
              >
                {t('cardsDiscard')}
              </Button>
            </div>
          </div>
        )
      })}
    </div>
  )
}

function ManageView() {
  const t = useTranslate()
  const cards = useCardsStore((state) => state.cards)
  const restoreCard = useCardsStore((state) => state.restoreCard)
  const archiveCard = useCardsStore((state) => state.archiveCard)
  // 候选卡在「候选」标签页单独编辑确认；正式卡列表仅展示非候选、未软删的卡片。
  const active = cards.filter((card) => card.deletedAt == null && card.status !== 'candidate')
  const trashed = cards.filter((card) => card.deletedAt != null)

  return (
    <div className={styles.manage}>
      <div className={styles.sectionTitle}>{t('cardsActive', { count: active.length })}</div>
      {active.map((card) => (
        <ManageRow
          key={card.id}
          card={card}
          onRestore={undefined}
          onArchive={() => void archiveCard(card.id)}
        />
      ))}
      {trashed.length > 0 ? (
        <div className={styles.sectionTitle}>{t('cardsTrash', { count: trashed.length })}</div>
      ) : null}
      {trashed.map((card) => (
        <ManageRow
          key={card.id}
          card={card}
          onRestore={() => void restoreCard(card.id)}
          onArchive={undefined}
        />
      ))}
    </div>
  )
}

function ManageRow({
  card,
  onRestore,
  onArchive,
}: {
  card: FlashCard
  onRestore: (() => void) | undefined
  onArchive: (() => void) | undefined
}) {
  const t = useTranslate()
  return (
    <div className={styles.row}>
      <div className={styles.manageText}>
        <div className={styles.front}>
          <CardMarkdown content={card.front} cacheKey={`manage-${card.id}-${card.updatedAt}`} />
        </div>
        <div className={styles.sub}>
          {card.kind} · {t('cardsNextReview', { time: new Date(card.due).toLocaleString() })}
        </div>
      </div>
      <div className={styles.row}>
        {onRestore ? (
          <Button size="s" variant="outlined" onClick={onRestore}>
            {t('cardsRestore')}
          </Button>
        ) : null}
        {onArchive ? (
          <Button size="s" variant="dangerOutlined" onClick={onArchive}>
            {t('cardsArchive')}
          </Button>
        ) : null}
      </div>
    </div>
  )
}

function WorkspaceView() {
  const t = useTranslate()
  const qas = useCardsStore((state) => state.qas)
  const busy = useCardsStore((state) => state.workspaceBusy)
  const error = useCardsStore((state) => state.workspaceError)
  const ask = useCardsStore((state) => state.askWorkspace)
  const [draft, setDraft] = useState('')

  const onSubmit = async () => {
    if (!draft.trim() || busy) {
      return
    }
    await ask(draft)
    setDraft('')
  }

  return (
    <div className={styles.workspace}>
      <div className={styles.workspaceForm}>
        <textarea
          className={styles.workspaceInput}
          placeholder={t('cardsWorkspacePlaceholder')}
          value={draft}
          rows={3}
          onChange={(event) => setDraft(event.target.value)}
        />
        <Button
          size="m"
          variant="outlined"
          disabled={busy || !draft.trim()}
          onClick={() => void onSubmit()}
        >
          {busy ? t('cardsWorkspaceGenerating') : t('cardsWorkspaceAsk')}
        </Button>
      </div>
      {error ? (
        <div className={styles.workspaceError}>{t('cardsWorkspaceError', { message: error })}</div>
      ) : null}
      {qas.length === 0 ? (
        <div className={styles.empty}>{t('cardsWorkspaceEmpty')}</div>
      ) : (
        <div className={styles.workspaceList}>
          {qas.map((qa) => (
            <div key={qa.id} className={styles.workspaceItem}>
              <div className={styles.front}>
                <CardMarkdown content={qa.q} cacheKey={`${qa.id}-question`} />
              </div>
              <div className={styles.sub}>{t('cardsWorkspaceStatus', { status: qa.status })}</div>
              {qa.text ? (
                <div className={styles.backText}>
                  <CardMarkdown content={qa.text} cacheKey={`${qa.id}-answer`} />
                </div>
              ) : null}
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
