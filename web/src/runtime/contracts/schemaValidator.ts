/**
 * 受限 JSON Schema（Draft 2020-12 子集）校验器：Schema 驱动，与 TS 类型守卫结论一致。
 * 支持关键字：$ref / type（含数组形式）/ properties / required / additionalProperties /
 * pattern / minimum / maximum / minLength / maxLength / minItems / maxItems / enum / const /
 * items / if / then / else / format(http-url)。
 * 错误码优先级（无二选一，规格 §5.1.4/§5.1.5/§5.9.3）：
 *   1. malformed JSON / 超深度 → CONTRACT_MALFORMED_JSON
 *   2. 秘密字段名 / 形态命中（含未知字段上）→ SECRET_FIELD_FORBIDDEN
 *   3. major 版本不兼容 → CONTRACT_VERSION_UNSUPPORTED
 *   4. 缺必填 / 条件必填缺 → CONTRACT_FIELD_MISSING
 *   5. 顶层/嵌套 strict 未知字段、跨域禁配、条件分支内 null-only 类型违例 → CONTRACT_FIELD_UNKNOWN
 *   6. 闭集枚举外取值 → CONTRACT_ENUM_UNKNOWN
 *   7. type/pattern/长度/数值边界 → CONTRACT_MALFORMED_JSON
 */
import type { ErrorCode } from './codes.js'
import { isValidHttpUrl } from './urlGuard.js'

export type ValidationResult = { ok: true } | { ok: false; code: ErrorCode; message: string }

type Schema = Record<string, unknown>

const MAX_DEPTH = 32

function asObject(value: unknown): Record<string, unknown> | null {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    return null
  }
  return value as Record<string, unknown>
}

function isPrimitiveType(value: unknown, type: string): boolean {
  switch (type) {
    case 'string':
      return typeof value === 'string'
    case 'integer':
      return typeof value === 'number' && Number.isInteger(value)
    case 'number':
      return typeof value === 'number'
    case 'boolean':
      return typeof value === 'boolean'
    case 'object':
      return asObject(value) !== null
    case 'array':
      return Array.isArray(value)
    case 'null':
      return value === null
    default:
      return true
  }
}

function checkType(value: unknown, schema: Schema): boolean {
  const type = schema.type
  if (typeof type === 'string') {
    return isPrimitiveType(value, type)
  }
  if (Array.isArray(type)) {
    return type.some((t) => isPrimitiveType(value, t as string))
  }
  return true
}

function resolveRef(ref: string, root: Schema, schemas: Map<string, Schema>): Schema | null {
  const [file, pointer] = ref.split('#')
  let target: Schema | undefined
  if (file === '') {
    target = root
  } else {
    target = schemas.get(file)
  }
  if (!target) {
    return null
  }
  if (!pointer) {
    return target
  }
  const segments = pointer.replace(/^\//, '').split('/')
  let current: unknown = target
  for (const seg of segments) {
    const obj = asObject(current)
    if (!obj) {
      return null
    }
    current = obj[seg]
  }
  return asObject(current) ?? (typeof current === 'object' && current !== null ? (current as Schema) : null)
}

interface Ctx {
  root: Schema
  schemas: Map<string, Schema>
  path: string
}

function fail(code: ErrorCode, message: string, path: string): ValidationResult {
  return { ok: false, code, message: `${path}: ${message}` }
}

function validateSchema(value: unknown, schema: Schema, ctx: Ctx): ValidationResult {
  // 显式 nullable 字段：type 数组含 null 且值为 null 时直接通过（兼容 $ref 可空结构）
  if (value === null && Array.isArray(schema.type) && schema.type.includes('null')) {
    return { ok: true }
  }

  // $ref 先解引用
  const ref = schema.$ref
  if (typeof ref === 'string') {
    const resolved = resolveRef(ref, ctx.root, ctx.schemas)
    if (!resolved) {
      return fail('CONTRACT_MALFORMED_JSON', `unresolved $ref ${ref}`, ctx.path)
    }
    return validateSchema(value, resolved, ctx)
  }

  // const
  if ('const' in schema) {
    if (value !== schema.const) {
      return fail('CONTRACT_ENUM_UNKNOWN', `expected const ${String(schema.const)}`, ctx.path)
    }
  }

  // enum
  if (Array.isArray(schema.enum)) {
    const allowed = schema.enum as unknown[]
    if (!allowed.some((item) => Object.is(item, value))) {
      return fail('CONTRACT_ENUM_UNKNOWN', `enum value ${String(value)} not allowed`, ctx.path)
    }
  }

  // type；条件分支内 null-only 类型违例按「该上下文未知字段」归 CONTRACT_FIELD_UNKNOWN
  if ('type' in schema && !checkType(value, schema)) {
    const nullOnly = schema.type === 'null'
    return fail(
      nullOnly ? 'CONTRACT_FIELD_UNKNOWN' : 'CONTRACT_MALFORMED_JSON',
      `type mismatch: expected ${String(schema.type)}`,
      ctx.path,
    )
  }

  // 标量边界
  if (typeof value === 'string') {
    if (typeof schema.pattern === 'string' && !new RegExp(schema.pattern).test(value)) {
      return fail('CONTRACT_MALFORMED_JSON', `pattern mismatch`, ctx.path)
    }
    if (typeof schema.minLength === 'number' && value.length < schema.minLength) {
      return fail('CONTRACT_MALFORMED_JSON', `below minLength ${schema.minLength}`, ctx.path)
    }
    if (typeof schema.maxLength === 'number' && value.length > schema.maxLength) {
      return fail('CONTRACT_MALFORMED_JSON', `exceeds maxLength ${schema.maxLength}`, ctx.path)
    }
    if (schema.format === 'http-url' && !isValidHttpUrl(value)) {
      return fail('CONTRACT_MALFORMED_JSON', `invalid http-url (userinfo / dangerous scheme / empty host): ${value}`, ctx.path)
    }
  }
  if (typeof value === 'number') {
    if (typeof schema.minimum === 'number' && value < schema.minimum) {
      return fail('CONTRACT_MALFORMED_JSON', `below minimum ${schema.minimum}`, ctx.path)
    }
    if (typeof schema.maximum === 'number' && value > schema.maximum) {
      return fail('CONTRACT_MALFORMED_JSON', `above maximum ${schema.maximum}`, ctx.path)
    }
  }
  if (Array.isArray(value)) {
    if (typeof schema.minItems === 'number' && value.length < schema.minItems) {
      return fail('CONTRACT_FIELD_MISSING', `below minItems ${schema.minItems}: non-empty vector required`, ctx.path)
    }
    if (typeof schema.maxItems === 'number' && value.length > schema.maxItems) {
      return fail('CONTRACT_MALFORMED_JSON', `exceeds maxItems ${schema.maxItems}`, ctx.path)
    }
    if (schema.items) {
      const itemSchema = schema.items as Schema
      for (let i = 0; i < value.length; i += 1) {
        const itemResult = validateSchema(value[i], itemSchema, { ...ctx, path: `${ctx.path}[${i}]` })
        if (!itemResult.ok) {
          return itemResult
        }
      }
    }
  }

  // 对象结构
  const obj = asObject(value)
  if (obj) {
    const properties = asObject(schema.properties) ?? {}
    const required = Array.isArray(schema.required) ? (schema.required as string[]) : []
    for (const key of required) {
      if (!(key in obj)) {
        return fail('CONTRACT_FIELD_MISSING', `required field missing: ${key}`, ctx.path)
      }
    }

    const additional = schema.additionalProperties
    if (additional === false) {
      for (const key of Object.keys(obj)) {
        if (!(key in properties)) {
          return fail('CONTRACT_FIELD_UNKNOWN', `unknown field: ${key}`, ctx.path)
        }
      }
    }

    for (const [key, childSchema] of Object.entries(properties)) {
      if (key in obj) {
        const childResult = validateSchema(obj[key], childSchema as Schema, { ...ctx, path: `${ctx.path}.${key}` })
        if (!childResult.ok) {
          return childResult
        }
      }
    }

    if (additional !== false && typeof additional === 'object') {
      for (const [key, value] of Object.entries(obj)) {
        if (!(key in properties)) {
          const childResult = validateSchema(value, additional as Schema, { ...ctx, path: `${ctx.path}.${key}` })
          if (!childResult.ok) {
            return childResult
          }
        }
      }
    }

    // if/then/else 条件必填
    if (schema.if) {
      const ifResult = validateSchema(value, schema.if as Schema, ctx)
      if (ifResult.ok) {
        if (schema.then) {
          const thenResult = validateSchema(value, schema.then as Schema, ctx)
          if (!thenResult.ok) {
            return thenResult
          }
        }
      } else if (schema.else) {
        const elseResult = validateSchema(value, schema.else as Schema, ctx)
        if (!elseResult.ok) {
          return elseResult
        }
      }
    }

    // 锚点跨域禁配（§5.1.5）：chat 不得带 workspaceId/qaRecordId；learning 不得带聊天域字段
    if (typeof obj.kind === 'string') {
      const chatForbidden = ['workspaceId', 'qaRecordId']
      const learningForbidden = ['sessionId', 'questionMessageId', 'replyMessageId', 'branchPath']
      const forbidden = obj.kind === 'chat' ? chatForbidden : obj.kind === 'learning' ? learningForbidden : []
      for (const key of forbidden) {
        if (key in obj) {
          return fail('CONTRACT_FIELD_UNKNOWN', `cross-domain forbidden field for ${obj.kind}: ${key}`, ctx.path)
        }
      }
    }
  }

  return { ok: true }
}

function checkDepth(value: unknown, depth: number): boolean {
  if (depth > MAX_DEPTH) {
    return false
  }
  if (Array.isArray(value)) {
    return value.every((item) => checkDepth(item, depth + 1))
  }
  if (asObject(value)) {
    return Object.values(value as Record<string, unknown>).every((item) => checkDepth(item, depth + 1))
  }
  return true
}

/** 校验已解析的对象；schemas 为已加载依赖表（key 为相对文件名，如 common.schema.json）。 */
export function validateParsed(value: unknown, root: Schema, schemas: Map<string, Schema>): ValidationResult {
  if (!checkDepth(value, 0)) {
    return { ok: false, code: 'CONTRACT_MALFORMED_JSON', message: `nesting exceeds depth ${MAX_DEPTH}` }
  }
  return validateSchema(value, root, { root, schemas, path: '$' })
}
