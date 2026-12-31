/**
 * DAG 编排规则输入类型（对齐 §5.10.3 字段表；宽松结构，校验由规则函数承担）。
 */
import type { LogicalRunStatus, Role, TaskStatus, TrackStatus, AttemptStatus } from '../../contracts/enums.js'

export interface TaskLike {
  id: string
  taskKey: string
  role: Role
  dependsOn: string[]
  status: TaskStatus
  reclaimable?: boolean
  requiredNodeCapabilities?: string[]
  inputRef?: string
  routeRef?: string | null
  attemptIds?: string[]
  /** 自然语言中隐含等待但未在 dependsOn 声明的引用（FT-G17）。 */
  implicitWaitRefs?: string[]
}

export interface TrackLike {
  id: string
  title: string
  status: TrackStatus
  tasks: TaskLike[]
  rootTaskKey?: string | null
}

export interface ProvenanceRecord {
  evidenceHash: string
  runId: string
  status: TaskStatus
}

export interface LogicalRunLike {
  id: string
  taskKey: string
  trackId: string
  status: LogicalRunStatus
  idempotencyKey: string
  attemptIds: string[]
}

export interface AttemptLike {
  id: string
  logicalRunId: string
  assignmentId?: string | null
  leaseId?: string | null
  profileHash: string
  status: AttemptStatus
}

/** 依赖等待预算上下文。 */
export interface TimeoutContext {
  dependsOnMs?: number
  totalMs?: number
  /** 已流逝 ms（用于 totalMs 剩余预算扣减）。 */
  elapsedMs?: number
}
