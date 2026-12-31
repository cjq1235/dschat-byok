const fs = require('fs')
const path = require('path')
const dist = 'd:/deepchat/work/apkg-probe/node_modules/sql.js/dist'
console.log('sql.js dist files:', fs.readdirSync(dist))
const s = fs.readFileSync(path.join(dist, 'sql-wasm-browser.js'), 'utf8')
for (const kw of ['wasmBinary', 'locateFile', 'fetch(', 'XMLHttpRequest']) {
  let i = s.indexOf(kw)
  console.log('=== ' + kw + ' (first @' + i + ') ===\n', i >= 0 ? s.slice(Math.max(0, i - 250), i + 450) : 'NONE')
}
// find instantiateAsync or getBinary function
const bi = s.indexOf('function getBinary')
if (bi >= 0) console.log('=== getBinary ===\n', s.slice(bi, bi + 900))
const ia = s.indexOf('function instantiateAsync')
if (ia >= 0) console.log('=== instantiateAsync ===\n', s.slice(ia, ia + 1200))

const root = process.env.LOCALAPPDATA + '/Temp/anki-src-fd8bcb4/anki-fd8bcb46cefe2f8178b28b181c06e73e36d994ec/rslib/src'
const cards = fs.readFileSync(root + '/import_export/package/apkg/import/cards.rs', 'utf8')
const n = cards.indexOf('fn new<')
console.log('=== CardContext::new body ===\n', cards.slice(n, n + 1400))
