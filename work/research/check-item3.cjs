const fs = require('fs')
const path = require('path')
const root = process.env.LOCALAPPDATA + '/Temp/anki-src-fd8bcb4/anki-fd8bcb46cefe2f8178b28b181c06e73e36d994ec/rslib/src'
const read = (p) => fs.readFileSync(root + '/' + p, 'utf8')

const cards = read('import_export/package/apkg/import/cards.rs')
let i = cards.indexOf('shift_collection_relative_dates(')
console.log('=== shift caller ===\n', cards.slice(Math.max(0, i - 1500), i + 300))

const sc = read('storage/card/mod.rs')
const d = sc.indexOf('"due"')
console.log('=== storage due read ===\n', sc.slice(d - 400, d + 400))

const notes = read('notes/mod.rs')
const fc = notes.indexOf('fn field_checksum')
console.log('=== field_checksum ===\n', notes.slice(fc - 50, fc + 600))
const lc = notes.indexOf('field_checksum(')
// find definition across files
function walk(dir, out = []) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name)
    if (e.isDirectory()) walk(p, out)
    else if (e.name.endsWith('.rs')) out.push(p)
  }
  return out
}
const all = walk(root)
for (const f of all) {
  const s = fs.readFileSync(f, 'utf8')
  const idx = s.indexOf('fn field_checksum')
  if (idx >= 0) console.log('=== field_checksum def in ' + f + ' ===\n', s.slice(idx, idx + 400))
  const ddef = s.indexOf('fn is_unix_epoch_timestamp')
  if (ddef >= 0) console.log('=== is_unix_epoch_timestamp ===\n', s.slice(ddef, ddef + 400))
}

// dconf new schema & ints len
for (const rel of ['deckconfig/mod.rs', 'deckconfig/schema11.rs', 'notetype/schema11.rs']) {
  if (fs.existsSync(root + '/' + rel)) {
    const s = read(rel)
    const ni = s.indexOf('pub struct NewDeckConfig')
    if (ni >= 0) console.log('=== NewDeckConfig ===\n', s.slice(ni, ni + 900))
  }
}

// locate sql.js on disk in likely places
const lockPath = 'd:/deepchat/web/pnpm-lock.yaml'
console.log('web lock exists:', fs.existsSync(lockPath), fs.existsSync(lockPath) ? lockPath : '')
const searchRoots = ['d:/deepchat/work', 'd:/deepchat/web/node_modules/.pnpm']
for (const sr of searchRoots) {
  if (!fs.existsSync(sr)) continue
  for (const e of fs.readdirSync(sr)) {
    if (/sql/i.test(e)) console.log('candidate dir:', path.join(sr, e))
  }
}
