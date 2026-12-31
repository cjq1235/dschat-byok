/**
 * 准入规则输入类型（对齐 §5.10.6/7/8 与 PR1 冻结 schema 闭集）。
 */
import type { AdmissionDecision, AdmissionTrack, GateStatus } from '../../contracts/enums.js'

export interface CheckpointLike {
  id: string
  gateStatus: GateStatus
  teachable: boolean
  sealed: boolean
}

export interface DraftLike {
  id: string
  cardKey: string
  front: string
  backText: string
  source: AdmissionTrack
  teachingPhase: 'modeled' | 'guided' | 'resolved'
  sealed: boolean
  evidencePresent: boolean
  checkpoint: CheckpointLike | null
  evidenceValid: boolean
  idempotencyKey: string
  chainKind: 'legacy_chat' | 'runtime_learning'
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
