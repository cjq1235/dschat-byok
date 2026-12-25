import type { Session, SessionSummary } from '../chat/types.js'
import type { LearningImportBatch } from '../../learning/ports/cardPort.js'
/**
 * 存储抽象端口（ADR-004）：领域编排只依赖这里的接口，不直接触碰 localStorage、idb 或 DOM。
 * 具体实现分两类适配：浏览器适配（localStorage / IndexedDB）与内存夹具（Node 单测）。
 */

/** 键值存储条目；API Key 作为 secret 复用同一端口，只是语义上单独命名。 */
export interface KvPort {
  getItem(key: string): string | null
  setItem(key: string, value: string): void
  removeItem(key: string): void
}

/** 附件原件：本地 id 与二进制 Blob。 */
export type StoredFile = {
  id: string
  blob: Blob
}

/** 会话与附件读写端口；IndexedDB 为浏览器适配实现，内存夹具用于单测。 */
export interface SessionPort {
  loadSessionSummaries(): Promise<SessionSummary[]>
  loadSession(id: string): Promise<Session | undefined>
  saveSession(session: Session, files?: StoredFile[]): Promise<void>
  renameSession(id: string, title: string): Promise<void>
  deleteSession(id: string): Promise<void>
  loadFile(id: string): Promise<Blob | undefined>
  /** 导入暂存：先清空上次中断遗留的暂存数据 */
  clearStaging(): Promise<void>
  addStagingSessions(sessions: Session[]): Promise<void>
  saveStagingFiles(files: StoredFile[]): Promise<void>
  updateStagingFileTypes(
    types: ReadonlyMap<string, string>,
    sessionIds: ReadonlySet<string>
  ): Promise<void>
  /**
   * 暂存原子替换正式数据并清空暂存，返回提交后的摘要列表。
   * 可选学习批次与会话记录并入同一提交事务；任一失败整体回滚，不留跨域半状态。
   */
  commitStaging(learningBatch?: LearningImportBatch): Promise<SessionSummary[]>
}
