/**
 * 会话成卡 transcript 构建与全部预算常量（定稿方案 §6.1/§6.2）。
 * 纯函数：不碰 DOM / 网络 / 存储 / 时钟随机全局；时间与 ID 由调用方注入。
 * 常量只在此模块具名导出，prompt / 解析器 / 确认规划 / 单测统一 import。
 */

import { fnv1a32 } from './cardIdempotency.js'
import type { CardWebSource } from '../ports/cardPort.js'
import type { SessionTranscriptItem } from '../ports/sessionCardingComposer.js'

// —— §6.2 常量表（唯一出口）——
export const SESSION_CARDING_MESSAGE_EXCERPT_CHARS = 400
export const SESSION_CARDING_MAX_MESSAGES = 80
export const SESSION_CARDING_TRANSCRIPT_MAX_CHARS = 16_000
export const SESSION_CARDING_MIN_EXCERPT_CHARS = 120
export const SESSION_CARDING_OLD_CARD_SUMMARY_LIMIT = 30
export const SESSION_CARDING_OLD_CARD_FRONT_CHARS = 160
export const SESSION_CARDING_OLD_CARD_BACK_CHARS = 240
export const SESSION_OLD_CARD_MIN_SUMMARY_FRONT_CHARS = 80
export const SESSION_OLD_CARD_MIN_SUMMARY_BACK_CHARS = 120
export const SESSION_CARDING_TAG_LIBRARY_LIMIT = 200
export const SESSION_CARDING_HISTORY_LIMIT = 8
export const SESSION_CARDING_HISTORY_ITEM_CHARS = 200
export const SESSION_CARDING_CANDIDATE_LIMIT = 30
export const SESSION_CARDING_CANDIDATE_PROMPT_TARGET = 20
export const SESSION_CARDING_PROMPT_MAX_CHARS = 28_000
export const SESSION_CARDING_SYSTEM_MAX_CHARS = 2_000
export const SESSION_CARDING_INSTRUCTION_MAX_CHARS = 1_000
export const SESSION_CARDING_POINT_MAX_CHARS = 200
export const SESSION_CARDING_FRONT_MAX_CHARS = 1_000
export const SESSION_CARDING_BACK_MAX_CHARS = 4_000
export const SESSION_CARDING_QUOTE_MAX_CHARS = 500
export const SESSION_CARDING_SUMMARY_MAX_CHARS = 300
export const SESSION_CARDING_TAG_MAX_CHARS = 40
export const SESSION_CARDING_TAGS_PROMPT_LIMIT = 32
export const SESSION_CARDING_SOURCE_MESSAGE_IDS_LIMIT = 8
export const SESSION_CARDING_SOURCE_MESSAGE_ID_CHARS = 100
export const SESSION_CARDING_WEB_SOURCES_LIMIT = 12
export const SESSION_CARDING_MAX_TAGS_PER_CANDIDATE = 32

/** 双侧同长摘录：首尾约 4:1（前 ⌈4L/5⌉ + 后余量 + `…`）。 */
export function excerptOf(text: string, limit: number = SESSION_CARDING_MESSAGE_EXCERPT_CHARS): string {
  const value = (text ?? '').trim()
  if (value.length <= limit) {
    return value
  }
  if (limit < 5) {
    return value.slice(0, Math.max(0, limit))
  }
  const front = Math.ceil((4 * limit) / 5)
  const back = limit - front - 1
  if (back < 0) {
    return `${value.slice(0, limit - 1)}…`
  }
  return `${value.slice(0, front)}…${value.slice(value.length - back)}`
}

/**
 * transcript 构建入参：调用方（面板 / 服务层）已用 `getVisibleMessages(session)`
 * 取得当前可见分支并把消息文本提取为纯数据；本函数不感知 Session/Message 类型。
 */
export interface SessionCardingTranscriptMessage {
  id: string
  role: 'user' | 'assistant'
  /** user：content.trim()；assistant：getReplyText 拼接结果 */
  text: string
  /** assistant 状态；pending / streaming / error 排除 */
  status?: string
  /** 回复是否仅由模板块构成（纯模板空回复排除） */
  templateOnly?: boolean
  /** 该消息经 collectWebSources 聚合的网页来源（仅 assistant 有意义） */
  webSources?: CardWebSource[]
}

/** 完整回合锚点：相邻 user → assistant(done) 且双方文本非空的真实配对。 */
export interface SessionCardingTurnAnchor {
  questionMessageId: string
  replyMessageId: string
}

export interface SessionCardingTranscriptResult {
  items: SessionTranscriptItem[]
  /** 有消息被省略或摘录被压缩 */
  truncated: boolean
  /** 因条数 / 字符预算被丢弃的最旧消息数 */
  droppedMessageCount: number
  /** 单条摘录是否被统一压缩（limit < 默认 400） */
  compressedPerItem: boolean
  transcriptDigest: string
  /** 当前可见分支最后一条消息 ID（含被排除项），供新消息检测 */
  visibleTailMessageId?: string
  completeTurnAnchors: SessionCardingTurnAnchor[]
  /** 全部输入可见消息 ID（含被排除项），供 branchPath 截取 */
  branchMessageIds: string[]
  /** 快照内各 assistant 消息的 webSources（messageId → 来源列表） */
  webSourcesByMessageId: Record<string, CardWebSource[]>
}

interface EligibleMessage {
  message: SessionCardingTranscriptMessage
  srcIndex: number
}

const EXCLUDED_ASSISTANT_STATUS = new Set(['pending', 'streaming', 'error'])

const isEligible = (message: SessionCardingTranscriptMessage): boolean => {
  if (!message.text || !message.text.trim()) {
    return false
  }
  if (message.role === 'assistant') {
    if (message.status && EXCLUDED_ASSISTANT_STATUS.has(message.status)) {
      return false
    }
    if (message.templateOnly) {
      return false
    }
  }
  return true
}

/**
 * 构建会话成卡 transcript：只接收已可见分支消息。
 * 预算顺序（§6.1）：先保留最近 80 条 → 总字符超 16k 时统一压缩单条摘录
 * （每条不低于 120 字符）→ 仍超则继续丢最旧直到达标；不做非对称删侧。
 */
export function buildSessionCardingTranscript(
  messages: readonly SessionCardingTranscriptMessage[]
): SessionCardingTranscriptResult {
  const branchMessageIds = messages.map((message) => message.id)
  const eligible: EligibleMessage[] = []
  messages.forEach((message, srcIndex) => {
    if (isEligible(message)) {
      eligible.push({ message, srcIndex })
    }
  })

  // 条数预算：保留最近 80 条。
  let kept = eligible
  let droppedMessageCount = 0
  if (kept.length > SESSION_CARDING_MAX_MESSAGES) {
    droppedMessageCount += kept.length - SESSION_CARDING_MAX_MESSAGES
    kept = kept.slice(kept.length - SESSION_CARDING_MAX_MESSAGES)
  }

  // 字符预算：统一压缩单条摘录（最低 120），仍超才丢最旧。
  const totalChars = (list: EligibleMessage[], limit: number): number =>
    list.reduce((sum, entry) => sum + excerptOf(entry.message.text, limit).length, 0)
  let limit = SESSION_CARDING_MESSAGE_EXCERPT_CHARS
  let compressedPerItem = false
  while (kept.length > 0 && totalChars(kept, limit) > SESSION_CARDING_TRANSCRIPT_MAX_CHARS && limit > SESSION_CARDING_MIN_EXCERPT_CHARS) {
    const next = Math.max(SESSION_CARDING_MIN_EXCERPT_CHARS, Math.floor(limit * 0.8))
    if (next >= limit) {
      break
    }
    limit = next
    compressedPerItem = true
  }
  while (kept.length > 0 && totalChars(kept, limit) > SESSION_CARDING_TRANSCRIPT_MAX_CHARS) {
    kept = kept.slice(1)
    droppedMessageCount += 1
  }

  const items: SessionTranscriptItem[] = kept.map(({ message }) => ({
    messageId: message.id,
    role: message.role,
    excerpt: excerptOf(message.text, limit),
  }))

  // 完整回合锚点：输入序列相邻（srcIndex 连续）user → assistant(done)，且双方仍在快照内。
  const keptIds = new Set(items.map((item) => item.messageId))
  const anchors: SessionCardingTurnAnchor[] = []
  for (let i = 0; i + 1 < kept.length; i++) {
    const current = kept[i]
    const next = kept[i + 1]
    if (next.srcIndex !== current.srcIndex + 1) {
      continue
    }
    if (current.message.role !== 'user' || next.message.role !== 'assistant') {
      continue
    }
    if (next.message.status !== 'done') {
      continue
    }
    if (!keptIds.has(current.message.id) || !keptIds.has(next.message.id)) {
      continue
    }
    anchors.push({ questionMessageId: current.message.id, replyMessageId: next.message.id })
  }

  const webSourcesByMessageId: Record<string, CardWebSource[]> = {}
  for (const { message } of kept) {
    if (message.role === 'assistant' && message.webSources?.length) {
      webSourcesByMessageId[message.id] = message.webSources
    }
  }

  const digestInput = items.map((item) => `${item.role}:${item.messageId}:${item.excerpt}`).join('\n')
  return {
    items,
    truncated: droppedMessageCount > 0 || compressedPerItem,
    droppedMessageCount,
    compressedPerItem,
    transcriptDigest: fnv1a32(digestInput),
    visibleTailMessageId: branchMessageIds[branchMessageIds.length - 1],
    completeTurnAnchors: anchors,
    branchMessageIds,
    webSourcesByMessageId,
  }
}
