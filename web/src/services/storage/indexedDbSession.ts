import * as db from '../chat/db.js'
import type { SessionPort } from './ports.js'
/**
 * IndexedDB 适配：把 db.ts 的 idb 读写收拢成 SessionPort 接口；分层见 docs/architecture.md §2.4。
 */
export const indexedDbSessionPort: SessionPort = {
  loadSessionSummaries: db.loadSessionSummaries,
  loadSession: db.loadSession,
  saveSession: db.saveSession,
  renameSession: db.renameSession,
  deleteSession: db.deleteSession,
  loadFile: db.loadFile,
  clearStaging: db.clearStaging,
  addStagingSessions: db.addStagingSessions,
  saveStagingFiles: db.saveStagingFiles,
  updateStagingFileTypes: db.updateStagingFileTypes,
  commitStaging: db.commitStaging,
}
/** 存储失败的控制台留痕（适配层副作用，供编排层兜底上报）。 */
export const reportStorageError = db.reportStorageError
