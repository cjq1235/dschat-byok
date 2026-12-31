const fs = require('fs')
const out = []
const sqlPath = 'd:/deepchat/work/apkg-probe/node_modules/sql.js/dist/sql-wasm-browser.js'
const s = fs.readFileSync(sqlPath, 'utf8')
// find minified function Ua and Ca usage
for (const kw of ['Ca=', 'Ca)', 'Ca;', 'function Ua', 'Ua=']) {
  let idx = -1, count = 0
  while ((idx = s.indexOf(kw, idx + 1)) >= 0 && count < 6) {
    out.push('=== SQLJS ' + kw + ' @' + idx + ' ===\n' + s.slice(Math.max(0, idx - 250), idx + 700))
    count++
  }
}
// find XMLHttpRequest in sql-wasm-browser
let xi = s.indexOf('XMLHttpRequest')
out.push('=== SQLJS XMLHttpRequest @' + xi + ' ===\n' + (xi >= 0 ? s.slice(Math.max(0, xi - 400), xi + 700) : 'NONE'))

const root = process.env.LOCALAPPDATA + '/Temp/anki-src-fd8bcb4/anki-fd8bcb46cefe2f8178b28b181c06e73e36d994ec/rslib/src'
function findAll(needle, before = 80, after = 1200, max = 3) {
  const res = []
  function walk(d) {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      const p = d + '/' + e.name
      if (e.isDirectory()) walk(p)
      else if (e.name.endsWith('.rs')) {
        const t = fs.readFileSync(p, 'utf8')
        let i = t.indexOf(needle)
        while (i >= 0 && res.length < max) {
          res.push('=== ' + needle + ' in ' + p.slice(root.length) + ' @' + i + ' ===\n' + t.slice(Math.max(0, i - before), i + after))
          i = t.indexOf(needle, i + needle.length)
        }
      }
    }
  }
  walk(root)
  out.push(...(res.length ? res : ['NOT FOUND: ' + needle]))
}
findAll('fn scheduler_version(', 50, 700, 3)
findAll('fn upgrade_revlog_to_v2', 50, 1500, 2)
findAll('fn add_note(&mut self', 50, 1200, 4)
findAll('fn normalize_field', 0, 900, 2)
findAll('fn field_checksum', 0, 700, 2)
findAll('fn strip_html_preserving_media_filenames', 0, 900, 2)
findAll('fn import_anki_package_inner', 50, 1800, 1)
findAll('INSERT INTO revlog', 0, 300, 2)
// read add.sql for revlog
const addSql = root + '/storage/revlog/add.sql'
if (fs.existsSync(addSql)) out.push('=== revlog/add.sql ===\n' + fs.readFileSync(addSql, 'utf8'))
// compute A-16 timestamps
const pkgCrt = 1798656410
const tgtCrt = 1683144000
const importMs = 1798666405474 // did of new deck as approx import time ms
const nowSec = Math.floor(importMs / 1000)
out.push('=== A-16 time math ===\npkg days_elapsed=' + Math.floor((new Date(importMs) - new Date(pkgCrt*1000)) / 86400000) + ' target days_elapsed=' + Math.floor((new Date(importMs) - new Date(tgtCrt*1000)) / 86400000) + ' diff=' + (Math.floor((new Date(importMs) - new Date(pkgCrt*1000)) / 86400000) - Math.floor((new Date(importMs) - new Date(tgtCrt*1000)) / 86400000)))
fs.writeFileSync('d:/deepchat/work/research/verify-item3d-out.txt', out.join('\n\n'))
console.log('wrote sections:', out.length)
