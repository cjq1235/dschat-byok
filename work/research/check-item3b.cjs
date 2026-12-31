const fs = require('fs')
const path = require('path')
const root = process.env.LOCALAPPDATA + '/Temp/anki-src-fd8bcb4/anki-fd8bcb46cefe2f8178b28b181c06e73e36d994ec/rslib/src'
function walk(dir, out = []) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name)
    if (e.isDirectory()) walk(p, out)
    else if (e.name.endsWith('.rs')) out.push(p)
  }
  return out
}
for (const f of walk(root)) {
  const s = fs.readFileSync(f, 'utf8')
  for (const kw of ['collection_delta', 'due: row']) {
    const idx = s.indexOf(kw)
    if (idx >= 0) {
      console.log('---', kw, 'in', path.relative(root, f), '---\n', s.slice(Math.max(0, idx - 350), idx + 500))
    }
  }
  const idx2 = s.indexOf('collection_delta:')
  if (idx2 >= 0) console.log('=== collection_delta def ===\n', s.slice(Math.max(0, idx2 - 500), idx2 + 600))
}

function findSql(dir, depth, out = []) {
  if (depth < 0 || !fs.existsSync(dir)) return out
  let ents
  try { ents = fs.readdirSync(dir, { withFileTypes: true }) } catch { return out }
  for (const e of ents) {
    if (e.name === 'sql-wasm.js' || e.name === 'sql-wasm-browser.js') out.push(path.join(dir, e.name))
    else if (e.isDirectory() && !e.name.startsWith('.git')) findSql(path.join(dir, e.name), depth - 1, out)
  }
  return out
}
console.log('sql-wasm found in work:', findSql('d:/deepchat/work', 6))
console.log('sql-wasm found in Temp:', findSql(process.env.LOCALAPPDATA + '/Temp', 4).slice(0, 10))
const lock = fs.readFileSync('d:/deepchat/web/pnpm-lock.yaml', 'utf8')
const i = lock.indexOf('sql.js')
console.log('lock sql.js ctx:', lock.slice(i - 80, i + 220))
console.log('dist index mtime:', fs.statSync('d:/deepchat/web/dist/index.html').mtime)
