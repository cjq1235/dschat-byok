import { indexedDbSessionPort as sessionPort } from '../../storage/indexedDbSession.js'
import type { Session } from '../types.js'
import { EXPORT_FORMAT_VERSION, type Manifest, type SessionIndexEntry } from './format.js'
import { INDEX_PATH, MANIFEST_PATH, imagePath, sessionPath } from './paths.js'
import { toIndexEntry, toSessionFile } from './toArchive.js'
import { writeArchive } from '../../../utils/zipWriter.js'
import { getCardPort } from '../../../learning/storage/serviceRoot.js'
import { LEARNING_PATHS, toArchiveLearning } from '../../../learning/services/archiveMapping.js'

const json = (value: unknown) => new Blob([JSON.stringify(value)], { type: 'application/json' })

/**
 * 按导出格式生成 ZIP：manifest → 全部会话 JSON → index → 全部图片。没有账号信息，不写 user.json。
 * 只写出本地有原件的图片，每个会话目录各写一份；其他附件只有元数据。
 */
export const exportArchive = async (
  sessions: Iterable<Session> | AsyncIterable<Session>
): Promise<Blob> => {
  const manifest: Manifest = { export_format_version: EXPORT_FORMAT_VERSION }
  const entries = [{ name: MANIFEST_PATH, blob: json(manifest) }]
  const imageEntries: { name: string; blob: Blob }[] = []
  const index: SessionIndexEntry[] = []
  const originals = new Map<string, Blob | undefined>()
  for await (const session of sessions) {
    for (const message of session.messages) {
      if (message.role === 'user') {
        for (const file of message.files) {
          if (file.isImage && !originals.has(file.id)) {
            originals.set(file.id, await sessionPort.loadFile(file.id))
          }
        }
      }
    }
    const images = new Map<string, Blob>()
    const data = toSessionFile(session, ({ id, name, isImage }) => {
      const blob = originals.get(id)
      if (!blob || !isImage) {
        return null
      }
      const path = imagePath(session.id, id, name)
      images.set(path, blob)
      return path
    })
    entries.push({ name: sessionPath(session.id), blob: json(data) })
    for (const [name, blob] of images) {
      imageEntries.push({ name, blob })
    }
    index.push(toIndexEntry(data))
  }
  entries.push({ name: INDEX_PATH, blob: json(index) })

  // v4：卡片 / 组 / 调度快照 / 来源锚点 / 学习域数据随包导出；v3 旧包无这些条目，读取器按空处理。
  const port = getCardPort()
  const [cards, groups, workspaces, qas] = await Promise.all([
    port.listCards({ includeDeleted: true }),
    port.listGroups(),
    port.listWorkspaces(),
    port.listQas(),
  ])
  const learning = toArchiveLearning({ workspaces, qas, groups, cards })
  entries.push(
    { name: LEARNING_PATHS.workspaces, blob: json(learning.workspaces) },
    { name: LEARNING_PATHS.qas, blob: json(learning.qas) },
    { name: LEARNING_PATHS.groups, blob: json(learning.groups) },
    { name: LEARNING_PATHS.cards, blob: json(learning.cards) }
  )

  return writeArchive(entries.concat(imageEntries))
}
