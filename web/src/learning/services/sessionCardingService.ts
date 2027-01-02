/**
 * 会话成卡确认领域服务（定稿方案 §3.2/§7）：capability.manual 双重复核、
 * 实时旧卡快照读取、确认规划、原子批次提交。
 *
 * 口径：
 *  - 规划前与 `commitCardBatch` 前各检查一次 `capability.manual`，任一失败零写入；
 *  - 不调用 `createDraftCards` 入库循环；幂等键 / sourceHash 在规划层独立计算；
 *  - `idempotency_conflict` / `target_conflict` 整批零写入，绝不顺带软删替换目标。
 */

import { createId } from '../../utils/id.js'
import type { CardPort, FlashCard } from '../ports/cardPort.js'
import type { KvPort } from '../../services/storage/ports.js'
import { resolvePolicy } from './cardPolicy.js'
import { readGlobalPolicy, readOverride } from './policySettings.js'
import {
  planSessionCardingConfirm,
  type SessionCardingActiveCandidate,
  type SessionCardingConfirmChoice,
} from './sessionCardingOps.js'

export interface SessionCardingConfirmInput {
  sessionId: string
  /** 逐项对应 selected=true 的候选 */
  choices: SessionCardingConfirmChoice[]
  /** 手动改过的 replace-old 目标，弹层勾选后显式传入 */
  protectedConfirmedTargetIds: string[]
  /** 确认时刻的活动集快照（含 anchorSnapshot/originToken） */
  activeCandidates: SessionCardingActiveCandidate[]
}

export type SessionCardingConfirmResult =
  | {
      ok: true
      cardIds: string[]
      softDeletedIds: string[]
      audit: { droppedUnverifiedQuoteCount: number; droppedSourceMessageIdCount: number }
    }
  | {
      ok: false
      reason:
        | 'policy_denied'
        | 'invalid_input'
        | 'plan_failed'
        | 'idempotency_conflict'
        | 'target_conflict'
        | 'commit_error'
      detail?: string
      conflictCardIds?: string[]
    }

export interface SessionCardingServiceDeps {
  port: CardPort
  kv?: KvPort
  now?: () => number
  createCardId?: () => string
  /**
   * 测试缝（无头探针）：在第二次 capability 复核之后、commitCardBatch 之前调用，
   * 用于注入「规划后并发修改」场景；生产组合根不传或传空实现。
   */
  beforeCommit?: () => void | Promise<void>
}

export interface SessionCardingService {
  confirmSessionCardingBatch(input: SessionCardingConfirmInput): Promise<SessionCardingConfirmResult>
}

const capabilityManual = (kv: KvPort | undefined, sessionId: string): boolean => {
  const global = readGlobalPolicy(kv)
  const override = readOverride('chat', sessionId, kv)
  return resolvePolicy(global, override).manual
}

export function createSessionCardingService(deps: SessionCardingServiceDeps): SessionCardingService {
  const port = deps.port
  const now = deps.now ?? (() => Date.now())
  const createCardId = deps.createCardId ?? createId

  return {
    async confirmSessionCardingBatch(input) {
      // 策略复核 #1（规划前）。
      if (!capabilityManual(deps.kv, input.sessionId)) {
        return { ok: false, reason: 'policy_denied' } satisfies SessionCardingConfirmResult
      }
      if (!input.sessionId || !Array.isArray(input.choices) || !Array.isArray(input.activeCandidates)) {
        return { ok: false, reason: 'invalid_input' } satisfies SessionCardingConfirmResult
      }

      // 实时读取全部 derived 候选引用的旧卡（create-only 来源继承也需要）。
      const targetIds = [
        ...new Set(
          input.activeCandidates
            .map((candidate) => candidate.targetOldCardId)
            .filter((id): id is string => Boolean(id))
        ),
      ]
      const liveTargets: Record<string, FlashCard | undefined> = {}
      await Promise.all(
        targetIds.map(async (id) => {
          liveTargets[id] = await port.getCard(id)
        })
      )

      const planned = planSessionCardingConfirm({
        sessionId: input.sessionId,
        choices: input.choices,
        protectedConfirmedTargetIds: input.protectedConfirmedTargetIds ?? [],
        activeCandidates: input.activeCandidates,
        liveTargets,
        now: now(),
        createCardId,
      })
      if (!planned.ok) {
        return { ok: false, reason: 'plan_failed', detail: planned.reason } satisfies SessionCardingConfirmResult
      }

      // 策略复核 #2（原子提交前）；此后到 commit 之间无 await 之外的策略变化窗口由端口事务兜底。
      if (!capabilityManual(deps.kv, input.sessionId)) {
        return { ok: false, reason: 'policy_denied' } satisfies SessionCardingConfirmResult
      }

      await deps.beforeCommit?.()

      try {
        const result = await port.commitCardBatch(planned.plan)
        if (result.ok) {
          return {
            ok: true,
            cardIds: planned.cardIds,
            softDeletedIds: planned.softDeletedIds,
            audit: planned.audit,
          } satisfies SessionCardingConfirmResult
        }
        if (result.reason === 'idempotency_conflict') {
          return {
            ok: false,
            reason: 'idempotency_conflict',
            conflictCardIds: result.conflictCardIds,
          } satisfies SessionCardingConfirmResult
        }
        return {
          ok: false,
          reason: 'target_conflict',
          conflictCardIds: result.conflictCardIds,
        } satisfies SessionCardingConfirmResult
      } catch (error) {
        return {
          ok: false,
          reason: 'commit_error',
          detail: error instanceof Error ? error.message : String(error),
        } satisfies SessionCardingConfirmResult
      }
    },
  }
}
