// 探针 2：注释清单基线——方案 v2.1 §3.1 扫描器的可行性验证 + 真实数字。
// 读 AST 的 comments/tokens，不做手写状态机。每个注释按句切分，一句一条记录。
// 输出：stdout 汇总 + out/comments.json（含源码注释原文，默认不入库）。
// 运行：node scan-comments.mjs
import { createRequire } from 'node:module'
import { readdirSync, readFileSync, mkdirSync, writeFileSync } from 'node:fs'
import path from 'node:path'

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
const { parse } = loadParser()

const here = import.meta.dirname
const web = path.resolve(here, '../../web')
const rel = (f) => path.relative(web, f).split(path.sep).join('/')

function walk(dir, exts, out = []) {
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name)
    if (e.isDirectory()) walk(p, exts, out)
    else if (exts.some((x) => e.name.endsWith(x))) out.push(p)
  }
  return out
}

const tsFiles = [
  ...walk(path.join(web, 'src'), ['.ts', '.tsx']),
  ...walk(path.join(web, 'test'), ['.ts']),
  path.join(web, 'rspack.config.ts'),
]

// ---- 批次分组（与方案 §3.3 删除顺序对齐）----
function batch(file) {
  const r = rel(file)
  if (r === 'rspack.config.ts') return 'rspack.config.ts'
  if (r.startsWith('test/')) return 'test'
  if (r.startsWith('src/')) {
    const rest = r.slice(4)
    if (rest.startsWith('components/')) return 'components'
    if (rest.startsWith('services/chat/')) return 'services/chat'
    if (rest.startsWith('services/')) return 'services/*'
    if (rest.startsWith('learning/storage/')) return 'learning/storage'
    if (rest.startsWith('learning/')) return 'learning/*'
    if (rest.startsWith('app/')) return 'app'
    if (rest.startsWith('utils/')) return 'utils'
    if (rest.startsWith('i18n/')) return 'i18n'
    return 'src/*'
  }
  return 'other'
}
const BATCH_ORDER = [
  'components', 'services/chat', 'services/*', 'learning/*', 'learning/storage',
  'app', 'utils', 'i18n', 'src/*', 'test', 'rspack.config.ts',
]

// ---- 启发式标签：只做辅助，去向由人定 ----
const RE = {
  directive: /^\s*(eslint-|@ts-|oxlint-|istanbul\s|c8\s|v8\s|prettier-|oxfmt-|@jsx|@license|@preserve)/,
  section: /^\s*[-=─━═]{3,}.*[-=─━═]{3,}\s*$/,
  quirk: /Chrome|Safari|WebView|Android|iOS|Firefox|Edge|浏览器|内核|minSdk|Chromium|WebKit|Gecko/,
  normative: /不得|必须|禁止|只能|应当|不允许|务必|一律|始终|不能|不可|须|严禁|唯一|只允许|\bmust\b|\bnever\b|\balways\b|\bMUST\b|\bSHALL\b/,
  rationale: /因为|由于|避免|否则|防止|以防|以免|原因|兼容|workaround|quirk|bug|坑|陷阱|而非|不是|注意|此前|历史|回退|降级|不回退|不静默|显式/,
  tag: /[（(]\s*(R\d+|ADR-?\d+|TD-\d+|N\d+|D\d+|Q\d+|增量[一二三])\s*[）)]/,
}

function splitSentences(text) {
  const out = []
  for (const raw of text.split(/\r?\n/)) {
    const l = raw
      .replace(/^\s*\/\*\*?/, '')
      .replace(/\*+\/\s*$/, '')
      .replace(/^\s*\*+\s?/, '')
      .trim()
    if (!l || /^[-=─━═]{3,}$/.test(l) || /^\/+$/.test(l)) continue
    for (const s of l.split(/(?<=[。；;])|(?<=\.)\s+(?=[A-Z\u4e00-\u9fa5])/)) {
      const t = s.trim()
      if (t) out.push(t)
    }
  }
  return out
}

// ---- 附着节点种类 ----
const KIND_BY_TYPE = {
  TSInterfaceDeclaration: 'interface', TSTypeAliasDeclaration: 'type', TSEnumDeclaration: 'enum',
  TSPropertySignature: 'property', ObjectProperty: 'property', ClassProperty: 'property',
  TSDeclareMethod: 'method', ObjectMethod: 'method', ClassMethod: 'method',
  FunctionDeclaration: 'function', FunctionExpression: 'function', ArrowFunctionExpression: 'function',
  VariableDeclaration: 'const', ImportDeclaration: 'import',
}
function kindOf(node) {
  for (let n = node; n; n = n._parent) {
    if (n.type === 'ExportNamedDeclaration' || n.type === 'ExportDefaultDeclaration') {
      if (!n.declaration) return 'export-list'
      if (n.declaration.type === 'VariableDeclaration') return 'export const'
      return `export ${KIND_BY_TYPE[n.declaration.type] || n.declaration.type}`
    }
    if (KIND_BY_TYPE[n.type]) return KIND_BY_TYPE[n.type]
    if (/Statement$|Declaration$/.test(n.type)) return 'statement'
  }
  return 'statement'
}

const SKIP_KEYS = new Set(['_parent', 'loc', 'leadingComments', 'trailingComments', 'innerComments', 'extra', 'tokens', 'comments', 'errors'])
const records = []
const nodes = []
let parseErrors = 0

for (const file of tsFiles) {
  const code = readFileSync(file, 'utf8')
  let ast
  try {
    ast = parse(code, {
      sourceType: 'module',
      plugins: file.endsWith('.tsx') ? ['typescript', 'jsx'] : ['typescript'],
      tokens: true,
      ranges: true,
    })
  } catch (e) {
    parseErrors++
    console.error('PARSE ERROR', rel(file), e.message)
    continue
  }
  // 父指针 + start → 最深节点映射
  const startMap = new Map()
  const stack = [[ast.program, null]]
  while (stack.length) {
    const [n, p] = stack.pop()
    if (!n || typeof n.type !== 'string') continue
    n._parent = p
    const cur = startMap.get(n.start)
    if (!cur || n.end - n.start < cur.end - cur.start) startMap.set(n.start, n)
    for (const k of Object.keys(n)) {
      if (SKIP_KEYS.has(k)) continue
      const v = n[k]
      if (Array.isArray(v)) {
        for (const c of v) if (c && typeof c.type === 'string') stack.push([c, n])
      } else if (v && typeof v.type === 'string') stack.push([v, n])
    }
  }
  const isComment = (t) => typeof t.type === 'string'
  const codeTokens = ast.tokens.filter((t) => !isComment(t))
  ast.comments.forEach((c, ci) => {
    const isJsx = code[c.start - 1] === '{' && code[c.end] === '}'
    const style = c.type === 'CommentLine' ? 'line' : c.value.startsWith('*') ? 'jsdoc' : 'block'
    let prev = null
    let next = null
    for (const t of codeTokens) {
      if (t.end <= c.start) prev = t
      else { next = t; break }
    }
    const sameLineTrailing = !!prev && prev.loc.end.line === c.loc.start.line
    let attach = 'eof'
    if (next) attach = startMap.get(next.start) ? kindOf(startMap.get(next.start)) : next.type.label
    const isHeader = !prev && !!next && next.loc.start.line - c.loc.end.line >= 1
    const kind = isHeader ? 'file-header' : sameLineTrailing ? 'trailing' : attach
    const node = { id: `${rel(file)}:${c.loc.start.line}#${ci}`, batch: batch(file), file: rel(file), style, kind, jsx: isJsx, lines: c.loc.end.line - c.loc.start.line + 1 }
    nodes.push(node)
    splitSentences(c.value).forEach((s, si) => {
      let label = 'descriptive'
      if (RE.directive.test(s)) label = 'directive'
      else if (RE.section.test(s)) label = 'section'
      else if (RE.quirk.test(s)) label = 'quirk'
      else if (RE.normative.test(s)) label = 'normative'
      else if (RE.rationale.test(s)) label = 'rationale'
      records.push({ id: `${node.id}.${si}`, node: node.id, batch: node.batch, file: node.file, line: node.line, style, kind, label, tag: (s.match(RE.tag) || [])[1] || null, text: s })
    })
  })
}

// ---- CSS / HTML 注释（正则；数量小，可逐条人工核对）----
const cssFiles = walk(path.join(web, 'src'), ['.css'])
const cssRe = /\/\*[\s\S]*?\*\//g
const cssBlocks = []
for (const f of cssFiles) {
  const m = readFileSync(f, 'utf8').match(cssRe) || []
  if (m.length) cssBlocks.push({ file: rel(f), blocks: m.length, lines: m.reduce((a, b) => a + b.split('\n').length, 0) })
}
const htmlComments = (readFileSync(path.join(web, 'src/index.html'), 'utf8').match(/<!--[\s\S]*?-->/g) || []).length

// ---- 汇总 ----
const count = (arr, fn) => arr.reduce((acc, r) => ((acc[fn(r)] = (acc[fn(r)] || 0) + 1), acc), {})
const nodesByBatch = count(nodes, (n) => n.batch)
const sentByBatch = count(records, (r) => r.batch)
const summary = {
  tsFiles: tsFiles.length,
  tsx: tsFiles.filter((f) => f.endsWith('.tsx')).length,
  parseErrors,
  commentNodes: nodes.length,
  commentLines: nodes.reduce((a, n) => a + n.lines, 0),
  commentStyle: count(nodes, (n) => n.style),
  commentKind: count(nodes, (n) => n.kind),
  jsxCommentNodes: nodes.filter((n) => n.jsx).length,
  sentences: records.length,
  sentenceLabel: count(records, (r) => r.label),
  cssFiles: cssFiles.length,
  cssCommentFiles: cssBlocks.length,
  cssCommentBlocks: cssBlocks.reduce((a, b) => a + b.blocks, 0),
  cssCommentLines: cssBlocks.reduce((a, b) => a + b.lines, 0),
  htmlComments,
}
console.log(JSON.stringify(summary, null, 2))
console.log('\n-- 按批次：注释节点 / 句子 / 其中 JSDoc 节点 --')
for (const b of BATCH_ORDER) {
  if (!nodesByBatch[b]) continue
  const js = nodes.filter((n) => n.batch === b && n.style === 'jsdoc').length
  console.log(`${b.padEnd(18)} nodes=${String(nodesByBatch[b]).padStart(4)}  jsdoc=${String(js).padStart(4)}  sentences=${String(sentByBatch[b] || 0).padStart(4)}`)
}
console.log('\n-- 按批次 × 启发式标签（句）--')
for (const b of BATCH_ORDER) {
  const rows = records.filter((r) => r.batch === b)
  if (!rows.length) continue
  console.log(b.padEnd(18), Object.entries(count(rows, (r) => r.label)).sort((a, x) => x[1] - a[1]).map(([k, v]) => `${k}=${v}`).join('  '))
}
console.log('\n-- 文档/任务引用标签 Top --')
console.log(Object.entries(count(records.filter((r) => r.tag), (r) => r.tag)).sort((a, b) => b[1] - a[1]).slice(0, 15).map(([k, v]) => `${k}:${v}`).join(' '))
console.log('\n-- CSS 注释分布 --')
console.log(cssBlocks.map((b) => `${b.file} blocks=${b.blocks} lines=${b.lines}`).join('\n'))
console.log('\n-- learning/ports/cardPort.ts 顶层导出 × 是否带 JSDoc --')
const portFile = path.join(web, 'src/learning/ports/cardPort.ts')
{
  const ast = parse(readFileSync(portFile, 'utf8'), { sourceType: 'module', plugins: ['typescript'] })
  const top = ast.program.body.filter((n) => /Export/.test(n.type))
  const withDoc = top.filter((n) => (n.leadingComments || []).some((c) => c.type === 'CommentBlock' && c.value.startsWith('*')))
  console.log(`top-level exports=${top.length} withJSDoc=${withDoc.length} without=${top.length - withDoc.length}`)
  for (const n of top) {
    const d = n.declaration || n
    const name = d.id?.name || (d.declarations && d.declarations[0]?.id?.name) || n.type
    if (!withDoc.includes(n)) console.log('  缺 JSDoc:', name, `line ${n.loc.start.line}`)
  }
}

mkdirSync(path.join(here, 'out'), { recursive: true })
writeFileSync(path.join(here, 'out/comments.json'), JSON.stringify(records, null, 1))
writeFileSync(path.join(here, 'out/summary.json'), JSON.stringify(summary, null, 2))
console.log(`\n写入 out/comments.json（${records.length} 句）、out/summary.json`)
