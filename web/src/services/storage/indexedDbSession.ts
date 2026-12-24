import * as db from '../chat/db.js'
import type { SessionPort } from './ports.js'
/**
 * IndexedDB 适配：把 db.ts 的 idb 读写收拢成 SessionPort 接口。
 * 领域编排（store.ts / attachments / history 导入导出）面向 SessionPort 调用；
 * 具体浏览器存储绑定由这里完成。db.ts 仅作端口适配实现。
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
