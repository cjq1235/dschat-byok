/**
 * 准入规则输入类型（对齐 §5.10.6/7/8 与 PR1 冻结 schema 闭集）。
 */
import type { AdmissionDecision, AdmissionTrack, ChainKind, GateStatus, RetellState, TeachingPhase } from '../../contracts/enums.js'

export interface CheckpointLike {
  id: string
  gateStatus: GateStatus
  teachable: boolean
  sealed: boolean
  /** 复述状态（§5.7 闭集）；省略按规格默认 'none'。 */
  retellState?: RetellState
}

export interface DraftLike {
  id: string
  cardKey: string
  front: string
  backText: string
  source: AdmissionTrack
  teachingPhase: TeachingPhase
  sealed: boolean
  evidencePresent: boolean
  checkpoint: CheckpointLike | null
  evidenceValid: boolean
  idempotencyKey: string
  chainKind: ChainKind
}

export interface ExistingCard {
  cardKey: string
}

export interface PriorDecision {
  id: string
  draftId: string
  decision: AdmissionDecision
  idempotencyKey: string
}

export interface GateOutcome {
  admitted: boolean
  reasonCodes: string[]
}
