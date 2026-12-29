/**
 * 幂等键与来源一致性校验。纯函数，不访问存储。
 *
 * 幂等键在成卡前由「来源锚点 + 内容摘要」确定性生成；同一会话同一回复重复成卡命中同一键，
 * 检索到既有卡直接复用，不新建（N3：成卡前先查键，避免一键多卡）。
 *
 * 来源二分（R1 / 审核 §6.1）：
 *  - chat：锚点真实 sessionId / questionMessageId / replyMessageId；
 *  - learning：锚点 workspaceId / qaRecordId（学习域自持版本记录 ID），不引用聊天消息 ID。
 */

import type { CardSourceRef, SourceKind } from '../ports/cardPort.js'

/** FNV-1a 32 位，确定性短摘要；仅用于内容指纹，不做安全校验。 */
export function fnv1a32(text: string): string {
  let hash = 0x811c9dc5
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i)
    hash = Math.imul(hash, 0x01000193)
  }
  return (hash >>> 0).toString(16).padStart(8, '0')
}

/** 规范化指纹输入：trim、折叠连续空白为单空格、小写；保证同一文本多次派生稳定指纹。 */
export function normalizeFingerprintText(text: string): string {
  return (text ?? '').trim().replace(/\s+/g, ' ').toLowerCase()
}

/** 内容指纹：归一化各部分后拼接取哈希，顺序固定。 */
export function hashContent(parts: readonly string[]): string {
  const normalized = parts.map((p) => (p ?? '').trim()).join('\n')
  return fnv1a32(normalized)
}

/** 由来源锚点 + 内容指纹构造幂等键；chat / learning 前缀隔离，键空间不互通。 */
export function buildIdempotencyKey(source: CardSourceRef): string {
  const kind: SourceKind = source.kind
  if (kind === 'learning') {
    return [
      'learning',
      source.workspaceId ?? '',
      source.qaRecordId ?? '',
      source.replyMessageId ?? '',
      source.sourceHash,
    ].join(':')
  }
  return [
    'chat',
    source.sessionId ?? '',
    source.questionMessageId ?? '',
    source.replyMessageId ?? '',
    source.sourceHash,
  ].join(':')
}

export type SourceConsistency = { ok: true } | { ok: false; reason: string }

/** 校验来源锚点与 kind 一致，禁止聊天标识与学习域标识混用（规则见 docs/decisions.md ADR-008 决策1）。 */
export function checkSourceConsistency(source: CardSourceRef): SourceConsistency {
  if (source.kind === 'chat') {
    if (!source.sessionId) {return { ok: false, reason: 'chat 来源缺少 sessionId' }}
    if (!source.questionMessageId) {return { ok: false, reason: 'chat 来源缺少 questionMessageId' }}
    if (!source.replyMessageId) {return { ok: false, reason: 'chat 来源缺少 replyMessageId' }}
    if (source.qaRecordId) {return { ok: false, reason: 'chat 来源不得携带学习域 qaRecordId' }}
    return { ok: true }
  }
  if (!source.workspaceId) {return { ok: false, reason: 'learning 来源缺少 workspaceId' }}
  if (!source.qaRecordId) {return { ok: false, reason: 'learning 来源缺少 qaRecordId' }}
  if (source.sessionId || source.questionMessageId) {
    return { ok: false, reason: 'learning 来源不得引用聊天 sessionId / questionMessageId' }
  }
  return { ok: true }
}
