const fs = require('fs')
const root = process.env.LOCALAPPDATA + '/Temp/anki-src-fd8bcb4/anki-fd8bcb46cefe2f8178b28b181c06e73e36d994ec/rslib/src'
const read = (p) => fs.readFileSync(root + '/' + p, 'utf8')
const out = []
const sec = (t, s) => out.push('\n=== ' + t + ' ===\n' + s)

const st = read('storage/card/mod.rs')
let i = st.indexOf('fn row_to_card')
sec('row_to_card', st.slice(i, i + 900))
sec('schema11.sql', read('storage/schema11.sql'))
const no = read('storage/note/mod.rs')
const rn = no.indexOf('fn row_to_note')
sec('row_to_note', no.slice(rn, rn + 900))
const ni = read('import_export/package/apkg/import/notes.rs')
for (const kw of ['fn import_notes', 'fn add_note', 'fn map_notes', 'existing_note']) {
  const k = ni.indexOf(kw)
  if (k >= 0) sec('notes.rs ' + kw, ni.slice(Math.max(0, k - 100), k + 1800))
}
const ct = read('storage/collection_timestamps.rs')
sec('collection_timestamps', ct.slice(0, 2200))
const t = read('scheduler/timing.rs')
sec('timing tail', t.slice(2800, 4400))
const tags = read('tags/mod.rs')
const jt = tags.indexOf('fn join_tags')
sec('join_tags', tags.slice(jt, jt + 500))
for (const f of ['revlog/mod.rs', 'storage/revlog/mod.rs', 'storage/revlog.rs']) {
  if (fs.existsSync(root + '/' + f)) {
    const r = read(f)
    let u = r.indexOf('add_revlog_entry_if_unique')
    while (u >= 0) {
      sec('revlog unique in ' + f + ' @' + u, r.slice(u - 100, u + 1000))
      u = r.indexOf('add_revlog_entry_if_unique', u + 20)
    }
    const isr = r.indexOf('INSERT INTO revlog')
    if (isr >= 0) sec('revlog insert sql ' + f, r.slice(isr - 200, isr + 500))
  }
}
// gather_from_archive: how source cards/notes read, days_elapsed computed
const g = read('import_export/gather.rs')
sec('gather.rs 1-230', g.split('\n').slice(0, 230).join('\n'))
const apkgGather = root + '/import_export/package/apkg/gather.rs'
if (fs.existsSync(apkgGather)) sec('apkg/gather.rs', fs.readFileSync(apkgGather, 'utf8').slice(0, 4000))
// find gather_from_archive definition
function walk(d, o = []) {
  for (const e of fs.readdirSync(d, { withFileTypes: true })) {
    const p = d + '/' + e.name
    if (e.isDirectory()) walk(p, o)
    else if (e.name.endsWith('.rs')) o.push(p)
  }
  return o
}
for (const f of walk(root + '/import_export')) {
  const s = fs.readFileSync(f, 'utf8')
  const k = s.indexOf('fn gather_from_archive')
  if (k >= 0) sec('gather_from_archive in ' + f, s.slice(k - 50, k + 2600))
  const k2 = s.indexOf('days_elapsed')
  if (k2 >= 0 && f.includes('package')) sec('days_elapsed in ' + f, s.slice(Math.max(0, k2 - 400), k2 + 600))
}
fs.writeFileSync('d:/deepchat/work/research/verify-item3-out.txt', out.join('\n'))
console.log('wrote', out.length, 'sections')
