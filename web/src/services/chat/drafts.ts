import { create } from 'zustand'
import type { TranslationMessage } from '../../i18n/index.js'
import { createId } from '../../utils/id.js'
import { useSettings } from '../settings.js'
import { capabilitiesFor } from '../providers/config.js'
import {
  cancelUpload,
  isImage,
  resolveMimeType,
  uploadAttachment,
  validateFiles,
  type UploadTask,
} from '../attachments.js'
import type { FileAttachment } from './types.js'
import { localKv } from '../storage/localKv.js'
import type { KvPort } from '../storage/ports.js'

export type DraftAttachment = {
  /** 本地标识，也是 IndexedDB 原件与上传任务的 key */
  id: string
  file: File
  isImage: boolean
}

type Draft = { text: string; attachments: DraftAttachment[] }

export const EMPTY_DRAFT: Draft = { text: '', attachments: [] }

const KEY_PREFIX = 'chat-demo:draft:'
const draftKey = (sessionId: string | null): string => KEY_PREFIX + (sessionId ?? '_new')

/**
 * 草稿文本序列化（TD-017）：文本本身可直接入库，这里保留收口函数便于后续加转义/版本号。
 * 附件 File 对象不可序列化，不持久化；刷新/重启后附件需重新选择。
 */
export const serializeDraftText = (text: string): string => text
export const deserializeDraftText = (raw: string | null): string => raw ?? ''

export type DraftStore = ReturnType<typeof createDraftStore>

/**
 * 按 KV 端口构造草稿 store：草稿文本按会话键持久化，刷新/重启后惰性恢复；附件仅存内存。
 * 浏览器默认实例绑定 localKv；单测可注入内存 KvPort 复跑写入与恢复规则。
 */
export function createDraftStore(kv: KvPort) {
  /** 草稿只保存在本次页面内存 + KV 文本中，独立于会话详情缓存；null 是新对话的草稿。 */
  const useDrafts = create<{ drafts: Map<string | null, Draft> }>(() => ({
    drafts: new Map(),
  }))

  const persistText = (sessionId: string | null, text: string) => {
    if (text.trim()) {
      kv.setItem(draftKey(sessionId), serializeDraftText(text))
    } else {
      kv.removeItem(draftKey(sessionId))
    }
  }

  const getDraft = (sessionId: string | null): Draft => {
    const existing = useDrafts.getState().drafts.get(sessionId)
    if (existing) {
      return existing
    }
    const persisted = deserializeDraftText(kv.getItem(draftKey(sessionId)))
    if (persisted) {
      const seeded: Draft = { text: persisted, attachments: [] }
      useDrafts.setState((state) => {
        const drafts = new Map(state.drafts)
        drafts.set(sessionId, seeded)
        return { drafts }
      })
      return seeded
    }
    return EMPTY_DRAFT
  }

  const updateDraft = (sessionId: string | null, update: (draft: Draft) => Draft) =>
    useDrafts.setState((state) => {
      const draft = update(state.drafts.get(sessionId) ?? EMPTY_DRAFT)
      const drafts = new Map(state.drafts)
      if (draft.text || draft.attachments.length > 0) {
        drafts.set(sessionId, draft)
      } else {
        drafts.delete(sessionId)
      }
      return { drafts }
    })

  const setDraftText = (sessionId: string | null, text: string) => {
    updateDraft(sessionId, (draft) => ({ ...draft, text }))
    persistText(sessionId, text)
  }

  const upload = (attachment: DraftAttachment, apiKey: string) => {
    // 上传任务负责记录错误，输入框的附件卡片展示失败及重试入口。
    void uploadAttachment(
      apiKey,
      attachment.id,
      attachment.file,
      attachment.file.name,
      attachment.isImage
    ).catch(() => {})
  }

  /** 当前活动通道是否支持 Files 附件上传（纯选择，不发请求）。 */
  const filesSupported = (): boolean =>
    capabilitiesFor(useSettings.getState().provider).files

  /** 整批校验通过后才加入草稿并开始上传。 */
  const addDraftFiles = (
    sessionId: string | null,
    files: File[],
    apiKey: string
  ): TranslationMessage | null => {
    if (files.length === 0) {
      return null
    }
    // 能力门禁：本通道不接 Files API 时直接拒绝，不加入草稿、不发起任何 Files 上传编排，
    // 避免在第三方 OpenAI 兼容端点下把附件跨通道发到错误的 Files 端点（ADR-005 决策 4）。
    if (!filesSupported()) {
      return { key: 'attachmentsUnsupportedChannel' }
    }
    const error = validateFiles(files, getDraft(sessionId).attachments.length)
    if (error) {
      return error
    }
    const added = files.map(
      (file): DraftAttachment => ({
        id: createId(),
        file,
        isImage: isImage(resolveMimeType(file)),
      })
    )
    updateDraft(sessionId, (draft) => ({ ...draft, attachments: [...draft.attachments, ...added] }))
    added.forEach((attachment) => upload(attachment, apiKey))
    return null
  }

  const retryDraftAttachment = (
    sessionId: string | null,
    attachmentId: string,
    apiKey: string
  ) => {
    // 同入口门禁：不支持通道下补传直接短路，不触发上传编排。
    if (!filesSupported()) {
      return
    }
    const attachment = getDraft(sessionId).attachments.find((item) => item.id === attachmentId)
    if (attachment) {
      upload(attachment, apiKey)
    }
  }

  /** 发送按钮和实际提交共用规则：有内容，且全部附件已上传成功。 */
  const prepareDraftMessage = (draft: Draft, tasks: Record<string, UploadTask>) => {
    const text = draft.text.trim()
    if (!text && draft.attachments.length === 0) {
      return null
    }
    const files: (FileAttachment & { serverId: string; blob: Blob })[] = []
    for (const attachment of draft.attachments) {
      const task = tasks[attachment.id]
      if (task?.status !== 'done' || !task.serverId) {
        return null
      }
      files.push({
        id: attachment.id,
        serverId: task.serverId,
        name: attachment.file.name,
        size: attachment.file.size,
        isImage: attachment.isImage,
        mimeType: resolveMimeType(attachment.file),
        blob: attachment.file,
      })
    }
    return { text, files }
  }

  const removeDraftAttachment = (sessionId: string | null, attachmentId: string) => {
    const attachment = getDraft(sessionId).attachments.find((item) => item.id === attachmentId)
    if (!attachment) {
      return
    }
    cancelUpload(attachment.id)
    updateDraft(sessionId, (draft) => ({
      ...draft,
      attachments: draft.attachments.filter((item) => item.id !== attachmentId),
    }))
  }

  /** 发送成功后原件与 serverId 已交给会话，保留上传完成态；清除已持久化的文本。 */
  const clearSentDraft = (sessionId: string | null) => {
    updateDraft(sessionId, () => EMPTY_DRAFT)
    kv.removeItem(draftKey(sessionId))
  }

  /** 删除会话或替换历史成功后，释放尚未发送的草稿及上传任务，并清除持久化文本。 */
  const clearDraft = (sessionId: string | null) => {
    getDraft(sessionId).attachments.forEach((attachment) => cancelUpload(attachment.id))
    updateDraft(sessionId, () => EMPTY_DRAFT)
    kv.removeItem(draftKey(sessionId))
  }

  const clearAllDrafts = () => {
    for (const [sessionId, draft] of useDrafts.getState().drafts) {
      draft.attachments.forEach((attachment) => cancelUpload(attachment.id))
      kv.removeItem(draftKey(sessionId))
    }
    useDrafts.setState({ drafts: new Map() })
  }

  return {
    useDrafts,
    getDraft,
    setDraftText,
    addDraftFiles,
    retryDraftAttachment,
    prepareDraftMessage,
    removeDraftAttachment,
    clearSentDraft,
    clearDraft,
    clearAllDrafts,
  }
}

/** 浏览器默认实例：KV 端口绑定 localStorage。 */
const browserDrafts = createDraftStore(localKv)

export const useDrafts = browserDrafts.useDrafts
export const getDraft = browserDrafts.getDraft
export const setDraftText = browserDrafts.setDraftText
export const addDraftFiles = browserDrafts.addDraftFiles
export const retryDraftAttachment = browserDrafts.retryDraftAttachment
export const prepareDraftMessage = browserDrafts.prepareDraftMessage
export const removeDraftAttachment = browserDrafts.removeDraftAttachment
export const clearSentDraft = browserDrafts.clearSentDraft
export const clearDraft = browserDrafts.clearDraft
export const clearAllDrafts = browserDrafts.clearAllDrafts
