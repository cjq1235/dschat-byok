import { useState } from 'react'
import clsx from 'clsx'
import { useIsMobile } from '../../app/viewport.js'
import { useTranslate } from '../../i18n/index.js'
import type { Session } from '../../services/chat/types.js'
import { ChatInput } from '../chatInput/ChatInput.js'
import { MessageList } from '../messages/MessageList.js'
import { MobileHeader } from './MobileHeader.js'
import { IconButton } from '../base/IconButton.js'
import { IconDataOutline16 } from '../base/icons.js'
import { useSessionCapability } from '../../learning/state/cardsStore.js'
import { SessionCardingPanel } from '../learning/SessionCardingPanel.js'
import styles from './SessionView.module.css'

/** 会话页：标题栏（移动端为顶栏）+ 消息列表，输入框吸底 */
export const SessionView = ({
  session,
  streaming,
  siderCollapsed,
}: {
  session: Session
  streaming: boolean
  siderCollapsed: boolean
}) => {
  const t = useTranslate()
  const isMobile = useIsMobile()
  const [cardingOpen, setCardingOpen] = useState(false)
  const capability = useSessionCapability(session.id)
  const title = session.title || t('untitledChat')
  const cardingEntry = capability.manual ? (
    <IconButton
      size="m"
      tone="primary"
      icon={<IconDataOutline16 />}
      aria-label={t('sessionCardingEntry')}
      tooltip={t('sessionCardingEntry')}
      tooltipPlacement="bottom"
      onClick={() => setCardingOpen(true)}
    />
  ) : null
  return (
    <div className={styles.view}>
      {isMobile ? (
        <MobileHeader title={title} actions={cardingEntry} />
      ) : (
        <div className={styles.header}>
          <div className={clsx(styles.title, siderCollapsed && styles.withCollapsedSider)}>
            {title}
          </div>
          {cardingEntry}
        </div>
      )}
      <MessageList
        session={session}
        streaming={streaming}
        footer={
          <div className={styles.inputContainer}>
            <ChatInput sessionId={session.id} />
            <div className={styles.caveat}>{t('contentCaveat')}</div>
          </div>
        }
      />
      {cardingOpen ? (
        <SessionCardingPanel sessionId={session.id} sessionTitle={title} onClose={() => setCardingOpen(false)} />
      ) : null}
    </div>
  )
}
