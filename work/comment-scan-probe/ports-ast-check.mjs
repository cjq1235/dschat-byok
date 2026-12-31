// 一次性核对：ports 契约 AST 规则对 cardPort.ts 检查文件级与顶层导出 JSDoc
// 只读 web/；优先用本目录 node_modules 的 @babel/parser，缺省回退复用 web/ 已安装依赖（web/package.json 锁定 8.1.9）
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import path from 'node:path'

const here = import.meta.dirname
const web = path.resolve(here, '../../web')

function loadParser() {
  for (const base of [import.meta.url, new URL('../../web/package.json', import.meta.url)]) {
    try {
      return createRequire(base)('@babel/parser')
    } catch {
      /* try next */
    }
  }
  throw new Error('@babel/parser not found：先在 web/ 执行 pnpm install（已锁定 8.1.9），或在本目录安装 @babel/parser@8.1.9')
}
const parser = loadParser()

const code = readFileSync(path.join(web, 'src/learning/ports/cardPort.ts'), 'utf8')
const ast = parser.parse(code, { sourceType: 'module', plugins: ['typescript'] })

function hasJsdoc(node) {
  return (node.leadingComments || []).some((c) => c.type === 'CommentBlock' && c.value.startsWith('*'))
}

// 第一遍：非导出的顶层声明（供 export {} 列表回查）
const locals = new Map()
for (const st of ast.program.body) {
  if (st.type === 'VariableDeclaration') {
    for (const d of st.declarations) if (d.id && d.id.name) locals.set(d.id.name, st)
  } else if (st.id && st.id.name) {
    locals.set(st.id.name, st)
  }
}

const decls = []
for (const st of ast.program.body) {
  if (st.type === 'ExportNamedDeclaration' && st.declaration) {
    const d = st.declaration
    if (d.type === 'VariableDeclaration') {
      for (const decl of d.declarations) decls.push({ name: decl.id.name, kind: 'var', hasDoc: hasJsdoc(st) || hasJsdoc(d) })
    } else {
      decls.push({ name: (d.id && d.id.name) || '(anon)', kind: d.type, hasDoc: hasJsdoc(st) || hasJsdoc(d) })
    }
  } else if (st.type === 'ExportDefaultDeclaration') {
    decls.push({ name: 'default', kind: st.declaration.type, hasDoc: hasJsdoc(st) })
  } else if (st.type === 'ExportNamedDeclaration' && !st.declaration) {
    if (st.source) continue // re-export 别名，JSDoc 在源文件
    for (const sp of st.specifiers) {
      const local = locals.get(sp.local.name)
      decls.push({ name: sp.local.name, kind: 'export-list', hasDoc: hasJsdoc(st) || (local ? hasJsdoc(local) : false) })
    }
  }
}

const first = ast.program.body[0]
console.log('file contract (JSDoc on first statement):', hasJsdoc(first))
console.log('total top-level exports:', decls.length)
for (const d of decls) console.log((d.hasDoc ? 'doc  ' : 'MISS '), d.kind.padEnd(22), d.name)
