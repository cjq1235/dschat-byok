/**
 * 审计事件收集器（PR3 Fake 层，闭包隔离）。
 * 落库前补齐 id/at/deviceId/revision 等契约字段，并用 PR1 validateEntity 校验；
 * eventType/outcome 取自 PR1 闭集；审计 URL 不在此层展开。
 */
import type { AuditEventType, AuditOutcome, OwnerMode } from '../contracts/enums.js'
import { validateEntity } from '../contracts/schemaRegistry.js'
import type { DeterministicClock, IdFactory } from './clock.js'
import { deepFreeze } from './clock.js'

export interface AuditInput {
  eventType: AuditEventType
  outcome: AuditOutcome
  reasonCode?: string | null
  subjectRef: { kind: string; id: string } | null
  detail?: string | null
  ownerMode?: string | null
  accountAlias?: string | null
}

export interface AuditCollector {
  record(input: AuditInput): import('./types.js').AuditEvent
  events(): import('./types.js').AuditEvent[]
  jsonl(): string
  clear(): void
}

export function makeAuditCollector(
  clock: DeterministicClock,
  ids: IdFactory,
  deviceId: string,
  sessionRef: string | null,
): AuditCollector {
  const events: import('./types.js').AuditEvent[] = []
  let revision = 0

  function record(input: AuditInput): import('./types.js').AuditEvent {
    revision += 1
    const event: import('./types.js').AuditEvent = {
      schemaVersion: 'runtime/v1',
      id: ids.next('audit'),
      at: clock.now(),
      deviceId,
      sessionRef,
      eventType: input.eventType,
      subjectRef: input.subjectRef ?? { kind: 'system', id: deviceId },
      outcome: input.outcome,
      reasonCode: input.reasonCode ?? null,
      ownerMode: (input.ownerMode ?? null) as OwnerMode | null,
      accountAlias: input.accountAlias ?? null,
      detail: input.detail ?? null,
      revision,
    }
    const check = validateEntity('audit-event', event)
    if (!check.ok) {
      // 审计事件自身不合规属于实现缺陷；兜底落一条合法 failed 策略审计，避免非法结构流出。
      const fallback: import('./types.js').AuditEvent = {
        ...event,
        eventType: 'policy_decision',
        outcome: 'failed',
        reasonCode: 'CONTRACT_MALFORMED_JSON',
        detail: `audit rejected: ${check.message}`,
      }
      events.push(deepFreeze(fallback))
      return fallback
    }
    events.push(deepFreeze(event))
    return event
  }

  return {
    record,
    events: () => events.map((e) => ({ ...e })),
    jsonl: () => events.map((e) => JSON.stringify(e)).join('\n'),
    clear() {
      events.length = 0
      revision = 0
    },
  }
}
