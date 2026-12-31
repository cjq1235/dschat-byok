import { useTranslate } from '../../i18n/index.js'
import clsx from 'clsx'
import { memo, useState } from 'react'
import {
  IconBrowseOutline16,
  IconCheckOutline16,
  IconDataOutline16,
  IconRefreshOutline16,
  IconWarningOutline16,
} from '../base/icons.js'
import { describeReply } from '../../services/chat/describe.js'
import { canContinueReply, getReplyText } from '../../services/chat/reply.js'
import { continueReply, regenerateReply, retryReplyCardAi, useChatStore } from '../../services/chat/store.js'
import { saveReplyAsCard } from '../../services/chat/learningHook.js'
import { useMessageSelection } from '../../services/chat/messageSelection.js'
import { svgJobs, useSvgJob } from '../../services/chat/svgJobStore.js'
import { canStartSvgJob, type SvgEntryInput } from '../../services/chat/svgEntryRule.js'
import { SvgIllustrationCard, SvgIllustrationEntryButton } from '../learning/SvgIllustrationCard.js'
import { InteractiveCardPanel } from '../learning/InteractiveCardPanel.js'
import { useSessionCapability } from '../../learning/state/cardsStore.js'
import { stopReadAloud } from '../../services/speech/readAloud.js'
import { showToast } from '../base/toastState.js'
import type { AssistantMessage as AssistantMessageType } from '../../services/chat/types.js'
import { openSettings } from '../settings/settingsDialogState.js'
import { IconButton } from '../base/IconButton.js'
import { Button } from '../base/Button.js'
import { Markdown } from '../markdown/Markdown.js'
import { SiteThumbnails } from '../search/SiteLogo.js'
import { toggleSearchPanel, useSearchPanel } from '../search/searchPanelState.js'
import { ReadAloudButton } from './ReadAloudButton.js'
import { CopyButton } from './CopyButton.js'
import { ReplyArea } from './ReplyArea.js'
import { useReplyView } from './useReplyView.js'
import {
  BranchSwitcher,
  type MessageVersions,
  type SelectMessageVersion,
} from './BranchSwitcher.js'
import styles from './AssistantMessage.module.css'

const TOP_UP_URL = 'https://platform.deepseek.com/top_up'

export const AssistantMessage = memo(function AssistantMessage({
  sessionId,
  message,
  isLast,
  streaming,
  busy,
  versions,
  onSelectVersion,
  selecting = false,
  checked = false,
  onToggleSelect,
}: {
  sessionId: string
  message: AssistantMessageType
  isLast: boolean
  streaming: boolean
  busy: boolean
  versions: MessageVersions
  onSelectVersion: SelectMessageVersion
  selecting?: boolean
  checked?: boolean
  onToggleSelect?: () => void
}) {
  const t = useTranslate()
  const view = useReplyView(message, streaming)
  const panelEntry = useSearchPanel((state) => state.entry)
  const notice = streaming ? null : describeReply(message)
  const capability = useSessionCapability(sessionId)
  const enterSelect = useMessageSelection((state) => state.enter)
  const [savingCard, setSavingCard] = useState(false)
  const [retryingCardAi, setRetryingCardAi] = useState(false)
  const [interactiveOpen, setInteractiveOpen] = useState(false)
  const onSaveCard = async () => {
    const session = useChatStore.getState().sessionCache[sessionId]
    const messages = session?.messages ?? []
    setSavingCard(true)
    try {
      const result = await saveReplyAsCard(sessionId, message.id, messages)
      showToast(result.outcome === 'reused' ? t('cardsReused') : t('cardsSaved'))
    } catch {
      showToast(t('cardsManualDenied'))
    } finally {
      setSavingCard(false)
    }
  }
  const onRetryCardAi = async () => {
    setRetryingCardAi(true)
    try {
      await retryReplyCardAi(sessionId, message.id)
    } catch {
      showToast(t('cardsAiRetryFailed'))
    } finally {
      setRetryingCardAi(false)
    }
  }
  // 安全拒绝：已下发的思考与正文按协议丢弃，只显示模板答复。
  const refused = message.stopReason === 'refusal'
  // C1 / K1：SVG 入口可用性纯函数判定（在途三态 / 未收尾态 / 可用内容），口径见 svgEntryRule.ts。
  const svgJob = useSvgJob(message.id)
  const svgInput: SvgEntryInput = {
    status: message.status,
    text: getReplyText(message),
    stopReason: message.stopReason,
    isRefusal: refused,
    isTemplate: message.blocks.some((b) => b.type === 'text' && b.isTemplate),
    // 与 cardService.extractSnapshot 口径对齐：thinking / text / view 为有效块，其余工具运行态块视为工具块；
    // 聊天消息块联合类型仅含 thinking / text / 工具块，view 块仅存在于卡片快照（svgContent 另入视图）。
    hasToolOnly: !message.blocks.some((b) =>
      b.type === 'thinking'
        ? b.thinking.trim() !== ''
        : b.type === 'text'
          ? b.text.trim() !== ''
          : false
    ),
  }
  const svgEntryEnabled = canStartSvgJob(svgInput, svgJob)
  const answer = refused ? null : view.answer
  const responseText = [answer?.text, notice?.presentation === 'response' ? notice.text : null]
    .filter(Boolean)
    .join('\n\n')
  const copyText = responseText || notice?.text
  const session = useChatStore.getState().sessionCache[sessionId]
  const parentMessage = session?.messages.find((item) => String(item.id) === message.parentId)
  const questionContent = parentMessage?.role === 'user' ? parentMessage.content : ''
  const onGenerateSvg = () => {
    svgJobs.start(sessionId, message.id, 'fresh', {
      question: questionContent,
      answer: responseText.slice(0, 1000),
      priorContext: [],
    })
  }
  const waiting = streaming && view.steps.length === 0 && !view.answer && !message.thinking
  const summaryEntry = `${message.id}-summary`
  return (
    <div className={styles.message}>
      {refused ? null : (
        <ReplyArea
          message={message}
          view={view}
          streaming={streaming}
          hasResponse={!!responseText}
        />
      )}
      {answer ? (
        <Markdown
          className="ds-assistant-message-main-content"
          content={answer.markdown}
          loading={streaming}
          cacheKey={message.id}
          disableLink={false}
          sources={view.sources}
        />
      ) : null}
      {waiting ? (
        <div className={styles.waiting}>
          {[0, 1, 2].map((index) => (
            <span key={index} className={styles.waitingDot} />
          ))}
        </div>
      ) : null}
      {notice?.presentation === 'response' ? (
        <Markdown
          className="ds-assistant-message-main-content"
          content={notice.text}
          loading={false}
          cacheKey={`${message.id}-template`}
          disableLink={false}
        />
      ) : notice ? (
        <div className={styles.notice}>
          <IconWarningOutline16 />
          <span>
            {notice.text}
            {notice.action === 'apiKey' ? (
              <>
                {' '}
                <button
                  type="button"
                  className={styles.noticeAction}
                  onClick={() => openSettings('data')}
                >
                  {t('changeApiKey')}
                </button>
              </>
            ) : null}
            {notice.action === 'topUp' ? (
              <>
                {' '}
                <a
                  className={styles.noticeAction}
                  href={TOP_UP_URL}
                  target="_blank"
                  rel="noreferrer"
                >
                  {t('topUp')}
                </a>
              </>
            ) : null}
          </span>
        </div>
      ) : null}
      {!streaming && message.cardAiError ? (
        <div className={clsx(styles.notice, styles.cardAiNotice)} role="alert">
          <IconWarningOutline16 />
          <span>{t('cardsAiFailed')}</span>
          <Button
            variant="outlined"
            size="s"
            disabled={busy || retryingCardAi}
            onClick={() => void onRetryCardAi()}
          >
            {retryingCardAi ? t('cardsAiRetrying') : t('cardsAiRetry')}
          </Button>
        </div>
      ) : null}
      {!streaming && !refused && view.searchResults.length > 0 ? (
        <div
          className={clsx(styles.summary, panelEntry === summaryEntry && styles.summaryActive)}
          onClick={() => toggleSearchPanel(summaryEntry, view.searchResults)}
        >
          <SiteThumbnails sources={view.searchResults} />
          <span>
            {t(
              view.searchResults.length === 1 ? 'messageSearchSummary' : 'messageSearchSummaries',
              { count: view.searchResults.length }
            )}
          </span>
        </div>
      ) : null}
      {!streaming && !refused ? (
        <SvgIllustrationCard
          sessionId={sessionId}
          messageId={message.id}
          message={message}
          questionContent={questionContent}
          answer={responseText}
        />
      ) : null}
      {interactiveOpen ? (
        <InteractiveCardPanel
          sessionId={sessionId}
          replyMessageId={message.id}
          onClose={() => setInteractiveOpen(false)}
        />
      ) : null}
      {streaming ? null : (
        <div className={styles.bottom}>
          {selecting ? (
            <label className={styles.selectToggle} aria-label={t('cardsSelectAria')}>
              <input
                type="checkbox"
                checked={checked}
                onChange={() => onToggleSelect?.()}
              />
            </label>
          ) : null}
          <BranchSwitcher versions={versions} disabled={busy} onSelect={onSelectVersion} />
          <div className={clsx(styles.actions, isLast && styles.alwaysShow)}>
            {!selecting && responseText && !refused ? (
              <IconButton
                icon={<IconCheckOutline16 />}
                tooltip={t('cardsSelectEntry')}
                tooltipPlacement="bottom"
                disabled={busy}
                onClick={enterSelect}
              />
            ) : null}
            {copyText ? <CopyButton text={copyText} /> : null}
            {responseText && !refused ? (
              <ReadAloudButton messageId={message.id} text={responseText} />
            ) : null}
            {capability.manual && responseText && !refused && !selecting ? (
              <IconButton
                icon={<IconBrowseOutline16 />}
                tooltip={t('cardsSaveTooltip')}
                tooltipPlacement="bottom"
                disabled={busy || savingCard}
                onClick={() => void onSaveCard()}
              />
            ) : null}
            {capability.manual && responseText && !refused && !selecting ? (
              <IconButton
                icon={<IconDataOutline16 />}
                tooltip={t('cardsInteractiveEntry')}
                tooltipPlacement="bottom"
                disabled={busy}
                onClick={() => setInteractiveOpen(true)}
              />
            ) : null}
            {responseText && !refused && !selecting ? (
              <SvgIllustrationEntryButton disabled={!svgEntryEnabled} onClick={onGenerateSvg} />
            ) : null}
            <IconButton
              icon={<IconRefreshOutline16 />}
              tooltip={t('regenerate')}
              tooltipPlacement="bottom"
              disabled={busy || refused}
              onClick={() => {
                stopReadAloud()
                regenerateReply(sessionId, message.id)
              }}
            />
          </div>
          {isLast && canContinueReply(message) ? (
            <Button
              variant="outlined"
              size="s"
              className={styles.continueButton}
              disabled={busy}
              onClick={() => {
                stopReadAloud()
                continueReply(sessionId, message.id)
              }}
            >
              {t('continueGenerating')}
            </Button>
          ) : null}
        </div>
      )}
    </div>
  )
})
