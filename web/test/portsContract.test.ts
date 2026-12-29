import test from 'node:test'
import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { parse } from '@babel/parser'

const here = path.dirname(fileURLToPath(import.meta.url))
const portsDir = path.resolve(here, '../src/learning/ports')

type CommentLike = {
  type?: string
  value?: string
}

type NodeLike = {
  type?: string
  leadingComments?: CommentLike[] | null
  declaration?: NodeLike | null
  declarations?: Array<{ id?: { name?: string } | null }> | null
  id?: { name?: string } | null
  specifiers?: Array<{ local?: { name?: string } | null }> | null
  source?: unknown
}

const hasJsdoc = (node: NodeLike | null | undefined): boolean =>
  (node?.leadingComments ?? []).some(
    (comment) => comment.type === 'CommentBlock' && comment.value?.startsWith('*') === true
  )

test('learning ports：每个 ports/*.ts 文件级与顶层导出均有 JSDoc', () => {
  const files = readdirSync(portsDir).filter((name) => name.endsWith('.ts')).sort()
  assert.ok(files.length > 0, 'ports 目录不应为空')

  const missing: string[] = []
  for (const file of files) {
    const filePath = path.join(portsDir, file)
    const ast = parse(readFileSync(filePath, 'utf8'), {
      sourceType: 'module',
      plugins: ['typescript'],
    })
    const body = ast.program.body as unknown as NodeLike[]
    const first = body[0]
    if (!first || !hasJsdoc(first)) {
      missing.push(`${file}: file-level JSDoc`)
    }

    const locals = new Map<string, NodeLike>()
    for (const statement of body) {
      if (statement.type === 'VariableDeclaration') {
        for (const declaration of statement.declarations ?? []) {
          const name = declaration.id?.name
          if (name) {
            locals.set(name, statement)
          }
        }
      } else {
        const name = statement.id?.name
        if (name) {
          locals.set(name, statement)
        }
      }
    }

    const exports: Array<{ name: string; hasDoc: boolean }> = []
    for (const statement of body) {
      if (statement.type === 'ExportNamedDeclaration' && statement.declaration) {
        const declaration = statement.declaration
        if (declaration.type === 'VariableDeclaration') {
          for (const declarator of declaration.declarations ?? []) {
            exports.push({
              name: declarator.id?.name ?? '(anonymous)',
              hasDoc: hasJsdoc(statement) || hasJsdoc(declaration),
            })
          }
        } else {
          exports.push({
            name: declaration.id?.name ?? '(anonymous)',
            hasDoc: hasJsdoc(statement) || hasJsdoc(declaration),
          })
        }
      } else if (statement.type === 'ExportDefaultDeclaration') {
        exports.push({ name: 'default', hasDoc: hasJsdoc(statement) })
      } else if (statement.type === 'ExportNamedDeclaration' && !statement.declaration) {
        if (statement.source) {
          continue
        }
        for (const specifier of statement.specifiers ?? []) {
          const localName = specifier.local?.name
          const local = localName ? locals.get(localName) : undefined
          exports.push({
            name: localName ?? '(anonymous)',
            hasDoc: hasJsdoc(statement) || (local ? hasJsdoc(local) : false),
          })
        }
      }
    }

    for (const exported of exports) {
      if (!exported.hasDoc) {
        missing.push(`${file}: export ${exported.name}`)
      }
    }
  }

  assert.deepEqual(missing, [])
})
