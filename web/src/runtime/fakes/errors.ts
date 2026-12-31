/**
 * 受控错误信封与结果联合（PR3 Fake 层）。
 * ErrorEnvelope 符合 contracts/runtime/v1/error.schema.json：code 取 47 闭集，retriable 恒 false。
 * 不携带业务 reasonCode 字段（reasonCode 仅出现在 AuditEvent / CancelAck 等指定字段）。
 */
import type { ErrorCode } from '../contracts/codes.js'
import { validateEntity } from '../contracts/schemaRegistry.js'
import type { IdFactory } from './clock.js'

export interface ErrorEnvelope {
  code: ErrorCode
  errId: string
  runId: string | null
  retriable: false
  message: string
  detail: string | null
  extensions: Record<string, unknown> | null
}

export type PortOk<T> = { ok: true; value: T }
export type PortFail = { ok: false; error: ErrorEnvelope }
export type PortResult<T> = PortOk<T> | PortFail

const MAX_MESSAGE = 500

export function ok<T>(value: T): PortOk<T> {
  return { ok: true, value }
}

export function fail(error: ErrorEnvelope): PortFail {
  return { ok: false, error }
}

/**
 * 构造并校验 ErrorEnvelope。非法码/缺字段时不向外抛，而是退回同一信封（测试可识别）。
 * message 截断到 500 字符；retriable 恒 false。
 */
export function makeError(
  ids: IdFactory,
  code: ErrorCode,
  message: string,
  runId: string | null = null,
  detail: string | null = null,
): ErrorEnvelope {
  const envelope: ErrorEnvelope = {
    code,
    errId: ids.next('err'),
    runId,
    retriable: false,
    message: message.slice(0, MAX_MESSAGE),
    detail: detail === null ? null : detail.slice(0, MAX_MESSAGE),
    extensions: null,
  }
  const check = validateEntity('error', envelope)
  if (!check.ok) {
    // 信封自身不合规属于实现缺陷；退回一个合法的兜底信封，避免非法结构流出 Fake 边界。
    return {
      code: 'CONTRACT_MALFORMED_JSON',
      errId: ids.next('err'),
      runId,
      retriable: false,
      message: `error envelope rejected: ${check.message}`.slice(0, MAX_MESSAGE),
      detail: null,
      extensions: null,
    }
  }
  return envelope
}

/** 携带契约 ErrorEnvelope 的受控异常：事件流异常终止时抛出。 */
export class FakeRuntimeError extends Error {
  readonly envelope: ErrorEnvelope

  constructor(envelope: ErrorEnvelope) {
    super(envelope.message)
    this.name = 'FakeRuntimeError'
    this.envelope = envelope
  }
}

/** 由信封构造受控异常（供流终止与同步方法统一使用）。 */
export function toError(envelope: ErrorEnvelope): FakeRuntimeError {
  return new FakeRuntimeError(envelope)
}
