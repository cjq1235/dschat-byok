const fs = require('fs')
const out = []
const sqlPath = 'd:/deepchat/work/apkg-probe/node_modules/sql.js/dist/sql-wasm-browser.js'
const s = fs.readFileSync(sqlPath, 'utf8')
for (const kw of ['wasmBinary', 'function getBinary', 'function instantiateAsync', 'function getBinaryPromise', 'locateFile', 'readBinary']) {
  const i = s.indexOf(kw)
  out.push('=== SQLJS ' + kw + ' @' + i + ' ===\n' + (i >= 0 ? s.slice(Math.max(0, i - 200), i + 900) : 'NONE'))
}
const root = process.env.LOCALAPPDATA + '/Temp/anki-src-fd8bcb4/anki-fd8bcb46cefe2f8178b28b181c06e73e36d994ec/rslib/src'
function grab(rel, needle, before = 100, after = 1800) {
  const p = root + '/' + rel
  if (!fs.existsSync(p)) { out.push('MISSING ' + rel); return }
  const t = fs.readFileSync(p, 'utf8')
  const i = t.indexOf(needle)
  out.push('=== ' + rel + ' :: ' + needle + ' @' + i + ' ===\n' + (i >= 0 ? t.slice(Math.max(0, i - before), i + after) : 'NONE'))
}
grab('import_export/package/apkg/import/cards.rs', 'collection_delta', 0, 2600)
grab('import_export/package/apkg/import/cards.rs', 'fn import_cards', 50, 3500)
grab('import_export/package/apkg/import/cards.rs', 'fn shift_collection_relative_dates', 50, 1600)
grab('collection/mod.rs', 'fn collection_delta', 50, 1200)
grab('notes/mod.rs', 'pub(crate) fn prepare_for_update', 50, 1800)
grab('revlog/mod.rs', 'fn add_revlog_entry', 0, 800)
grab('storage/revlog/mod.rs', 'fn add_revlog_entry', 0, 1000)
grab('scheduler/mod.rs', 'fn scheduler_version', 0, 600)
grab('scheduler/upgrade.rs', 'fn upgrade_to_v2', 0, 1800)
grab('scheduler/upgrade.rs', 'fn upgrade_revlog_to_v2', 0, 1200)
grab('import_export/package/apkg/import/mod.rs', 'fn import_anki_package', 0, 1800)
// storage/note/mod.rs row_to_note / insert note columns
grab('storage/note/mod.rs', 'fn row_to_note', 0, 600)
grab('storage/note/mod.rs', 'INSERT INTO notes', 0, 900)
fs.writeFileSync('d:/deepchat/work/research/verify-item3c-out.txt', out.join('\n\n'))
console.log('wrote sections:', out.length)
