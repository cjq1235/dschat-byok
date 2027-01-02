/**
 * 会话成卡 AI 输出严格解析器（定稿方案 §4.3）。纯函数，只接收文本，
 * 不接收也不推导上轮候选；跨轮完备性 / 未知 ID / source 漂移统一由
 * `applySessionCardingOutput` 校验。
 *
 * 口径与 interactiveCardParse 的关键差异：单批 JSON/字段/长度/批内 ID
 * 任一不合规即整体返回 null（invalid_output），绝不局部跳过或静默裁剪；
 * 字段超长一律判错，不 slice。
 */

import { parseCloze } from './srs.js'
import { tagCompareKey, tagDisplayNormalize } from './sessionCardingRecall.js'
import type {
  SessionCardingKind,
  SessionCardingOutput,
  SessionCardingOutputCandidate,
  SessionCardingOutputKeep,
  SessionCardingOutputRewrite,
  SessionCardingRemoval,
  SessionCardingSource,
} from '../ports/sessionCardingComposer.js'
import {
  SESSION_CARDING_BACK_MAX_CHARS,
  SESSION_CARDING_CANDIDATE_LIMIT,
  SESSION_CARDING_FRONT_MAX_CHARS,
  SESSION_CARDING_POINT_MAX_CHARS,
  SESSION_CARDING_QUOTE_MAX_CHARS,
  SESSION_CARDING_SOURCE_MESSAGE_ID_CHARS,
  SESSION_CARDING_SOURCE_MESSAGE_IDS_LIMIT,
  SESSION_CARDING_SUMMARY_MAX_CHARS,
  SESSION_CARDING_TAG_MAX_CHARS,
} from './sessionCardingTranscript.js'

const asRecord = (value: unknown): Record<string, unknown> | null =>
  value != null && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null

/** trim 后长度区间校验；返回归一化字符串，失败返回 null。 */
const boundedString = (value: unknown, min: number, max: number): string | null => {
  if (typeof value !== 'string') {
    return null
  }
  const trimmed = value.trim()
  if (trimmed.length < min || trimmed.length > max) {
    return null
  }
  return trimmed
}

const SOURCE_VALUES: readonly SessionCardingSource[] = ['new', 'derived-from-old']
const KIND_VALUES: readonly SessionCardingKind[] = ['qa', 'cloze']
const CLOZE_MARKER = /==[^=]{1,20}==/

/** 解析 tags：必须是字符串数组；逐项 trim 非空 ≤40；按比较键归一去重保序；重复不判错。 */
const parseTags = (value: unknown): string[] | null => {
  if (!Array.isArray(value)) {
    return null
  }
  const out: string[] = []
  const seen = new Set<string>()
  for (const raw of value) {
    if (typeof raw !== 'string') {
      return null
    }
    const tag = tagDisplayNormalize(raw)
    if (!tag || tag.length > SESSION_CARDING_TAG_MAX_CHARS) {
      return null
    }
    const key = tagCompareKey(tag)
    if (!seen.has(key)) {
      seen.add(key)
      out.push(tag)
    }
  }
  return out
}

const parseSourceMessageIds = (value: unknown): string[] | null | undefined => {
  if (value === undefined) {
    return undefined
  }
  if (!Array.isArray(value) || value.length > SESSION_CARDING_SOURCE_MESSAGE_IDS_LIMIT) {
    return null
  }
  const out: string[] = []
  for (const raw of value) {
    if (typeof raw !== 'string') {
      return null
    }
    const id = raw.trim()
    if (!id || id.length > SESSION_CARDING_SOURCE_MESSAGE_ID_CHARS) {
      return null
    }
    out.push(id)
  }
  return out
}

/** 单条 source 枚举校验。 */
const parseSourceValue = (item: Record<string, unknown>): SessionCardingSource | null => {
  const source = item.source
  return typeof source === 'string' && SOURCE_VALUES.includes(source as SessionCardingSource)
    ? (source as SessionCardingSource)
    : null
}

/** keep 的 source/targetOldCardId 口径：keep 只回显 candidateId/source/status，
 * apply 完全复用本地正本、忽略内容字段，因此 derived keep 不要求携带
 * targetOldCardId（§4.3 规则 4）；携带时仍做非空字符串归一，new keep 禁止携带。 */
const parseKeepSourceTarget = (
  item: Record<string, unknown>,
  source: SessionCardingSource
): { targetOldCardId?: string } | null => {
  const target = item.targetOldCardId
  if (source === 'derived-from-old') {
    if (target === undefined) {
      return {}
    }
    if (typeof target !== 'string' || !target.trim()) {
      return null
    }
    return { targetOldCardId: target.trim() }
  }
  if (target !== undefined) {
    return null
  }
  return {}
}

/** 单条 source/targetOldCardId 自洽（rewrite 口径）：derived 必有非空目标，new 禁止携带。 */
const parseSourceTarget = (
  item: Record<string, unknown>
): { source: SessionCardingSource; targetOldCardId?: string } | null => {
  const source = parseSourceValue(item)
  if (!source) {
    return null
  }
  const keepTarget = parseKeepSourceTarget(item, source)
  if (!keepTarget) {
    return null
  }
  if (source === 'derived-from-old' && keepTarget.targetOldCardId === undefined) {
    return null
  }
  return { source, ...keepTarget }
}

const parseExplicitTarget = (item: Record<string, unknown>): boolean | null => {
  const value = item.explicitTarget
  if (value === undefined) {
    return false
  }
  return typeof value === 'boolean' ? value : null
}

const parseCandidateId = (item: Record<string, unknown>): string | null | undefined => {
  const value = item.candidateId
  if (value === undefined) {
    return undefined
  }
  if (typeof value !== 'string' || !value.trim()) {
    return null
  }
  return value.trim()
}

const parseRewriteContent = (
  item: Record<string, unknown>
): Omit<SessionCardingOutputRewrite, 'candidateId' | 'source' | 'status' | 'targetOldCardId' | 'explicitTarget'> | null => {
  const point = boundedString(item.point, 1, SESSION_CARDING_POINT_MAX_CHARS)
  const draftFront = boundedString(item.draftFront, 1, SESSION_CARDING_FRONT_MAX_CHARS)
  const draftBack = boundedString(item.draftBack, 1, SESSION_CARDING_BACK_MAX_CHARS)
  const quote = boundedString(item.quote, 0, SESSION_CARDING_QUOTE_MAX_CHARS)
  if (point == null || draftFront == null || draftBack == null || quote == null) {
    return null
  }
  const suggestedKind = item.suggestedKind
  if (typeof suggestedKind !== 'string' || !KIND_VALUES.includes(suggestedKind as SessionCardingKind)) {
    return null
  }
  if ((suggestedKind as SessionCardingKind) === 'cloze' && !CLOZE_MARKER.test(draftFront)) {
    return null
  }
  const tags = parseTags(item.tags)
  if (tags == null) {
    return null
  }
  const quoteMessageId = item.quoteMessageId
  if (quoteMessageId !== undefined && typeof quoteMessageId !== 'string') {
    return null
  }
  const sourceMessageIds = parseSourceMessageIds(item.sourceMessageIds)
  if (sourceMessageIds === null) {
    return null
  }
  return {
    point,
    suggestedKind: suggestedKind as SessionCardingKind,
    draftFront,
    draftBack,
    quote,
    ...(typeof quoteMessageId === 'string' && quoteMessageId.trim() ? { quoteMessageId: quoteMessageId.trim() } : {}),
    ...(sourceMessageIds ? { sourceMessageIds } : {}),
    tags,
  }
}

const parseOutputCandidate = (raw: unknown): SessionCardingOutputCandidate | null => {
  const item = asRecord(raw)
  if (!item) {
    return null
  }
  const status = item.status
  if (status !== 'keep' && status !== 'rewrite') {
    return null
  }
  const explicitTarget = parseExplicitTarget(item)
  if (explicitTarget == null) {
    return null
  }
  const candidateId = parseCandidateId(item)
  if (candidateId === null) {
    return null
  }
  if (status === 'keep') {
    // keep 必须回显既有 candidateId；内容字段允许携带但应用时忽略。
    // derived keep 不要求 targetOldCardId（apply 复用本地正本）。
    if (candidateId === undefined) {
      return null
    }
    const source = parseSourceValue(item)
    if (!source) {
      return null
    }
    const keepTarget = parseKeepSourceTarget(item, source)
    if (!keepTarget) {
      return null
    }
    const keep: SessionCardingOutputKeep = {
      candidateId,
      source,
      status: 'keep',
      ...(keepTarget.targetOldCardId ? { targetOldCardId: keepTarget.targetOldCardId } : {}),
      ...(explicitTarget ? { explicitTarget: true } : {}),
    }
    return keep
  }
  const sourceTarget = parseSourceTarget(item)
  if (!sourceTarget) {
    return null
  }
  const content = parseRewriteContent(item)
  if (!content) {
    return null
  }
  const rewrite: SessionCardingOutputRewrite = {
    ...content,
    source: sourceTarget.source,
    status: 'rewrite',
    ...(candidateId !== undefined ? { candidateId } : {}),
    ...(sourceTarget.targetOldCardId ? { targetOldCardId: sourceTarget.targetOldCardId } : {}),
    ...(explicitTarget ? { explicitTarget: true } : {}),
  }
  return rewrite
}

const parseRemoval = (raw: unknown): SessionCardingRemoval | null => {
  const item = asRecord(raw)
  if (!item) {
    return null
  }
  if (item.status !== 'delete') {
    return null
  }
  // 防旧契约混用：removals 绝不允许携带删库卡目标字段。
  if ('targetOldCardId' in item || 'targetCandidateId' in item) {
    return null
  }
  const candidateId = item.candidateId
  if (typeof candidateId !== 'string' || !candidateId.trim()) {
    return null
  }
  const source = item.source
  if (source !== undefined && (typeof source !== 'string' || !SOURCE_VALUES.includes(source as SessionCardingSource))) {
    return null
  }
  const explicitTarget = item.explicitTarget
  if (explicitTarget !== undefined && typeof explicitTarget !== 'boolean') {
    return null
  }
  return {
    candidateId: candidateId.trim(),
    status: 'delete',
    ...(source !== undefined ? { source: source as SessionCardingSource } : {}),
    ...(explicitTarget === true ? { explicitTarget: true } : {}),
  }
}

/**
 * 严格解析单批输出。整体失败（坏 JSON / 围栏 / 非对象 / 字段超限 / 批内 ID 冲突）
 * 一律返回 null；调用方（适配器）映射为 `invalid_output`。
 */
export function parseSessionCardingOutput(text: string): SessionCardingOutput | null {
  if (typeof text !== 'string' || !text.trim()) {
    return null
  }
  let value: unknown
  try {
    value = JSON.parse(text)
  } catch {
    return null
  }
  const root = asRecord(value)
  if (!root) {
    return null
  }
  if (!Array.isArray(root.candidates) || !Array.isArray(root.removals)) {
    return null
  }
  if (root.candidates.length > SESSION_CARDING_CANDIDATE_LIMIT || root.removals.length > SESSION_CARDING_CANDIDATE_LIMIT) {
    return null
  }
  const summary = boundedString(root.summary, 1, SESSION_CARDING_SUMMARY_MAX_CHARS)
  if (summary == null) {
    return null
  }

  const candidates: SessionCardingOutputCandidate[] = []
  const seenCandidateIds = new Set<string>()
  for (const raw of root.candidates) {
    const parsed = parseOutputCandidate(raw)
    if (!parsed) {
      return null
    }
    const id = parsed.candidateId
    if (id !== undefined) {
      if (seenCandidateIds.has(id)) {
        return null
      }
      seenCandidateIds.add(id)
    }
    candidates.push(parsed)
  }

  const removals: SessionCardingRemoval[] = []
  const seenRemovalIds = new Set<string>()
  for (const raw of root.removals) {
    const parsed = parseRemoval(raw)
    if (!parsed) {
      return null
    }
    if (seenRemovalIds.has(parsed.candidateId) || seenCandidateIds.has(parsed.candidateId)) {
      return null
    }
    seenRemovalIds.add(parsed.candidateId)
    removals.push(parsed)
  }

  return { candidates, removals, summary }
}

/** cloze 草稿完整校验：parseCloze 必须抽到槽位（解析器只查标记，槽位在此复核）。 */
export function isSessionCardingClozeValid(kind: SessionCardingKind, draftFront: string, tags: readonly string[]): boolean {
  if (kind !== 'cloze') {
    return true
  }
  const parsed = parseCloze(draftFront, [...tags])
  return parsed != null && parsed.slots.length > 0
}
