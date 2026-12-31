const fs = require('fs')
const root = process.env.LOCALAPPDATA + '/Temp/anki-src-fd8bcb4/anki-fd8bcb46cefe2f8178b28b181c06e73e36d994ec/rslib/src'
const out = []
function walk(d, o = []) {
  for (const e of fs.readdirSync(d, { withFileTypes: true })) {
    const p = d + '/' + e.name
    if (e.isDirectory()) walk(p, o)
    else if (e.name.endsWith('.rs')) o.push(p)
  }
  return o
}
const files = walk(root)
function findAll(needle, ctxBefore = 100, ctxAfter = 1200, max = 4) {
  let n = 0
  for (const f of files) {
    const s = fs.readFileSync(f, 'utf8')
    let i = s.indexOf(needle)
    while (i >= 0 && n < max) {
      out.push(`\n=== ${needle} in ${f.slice(root.length)} @${i} ===\n` + s.slice(Math.max(0, i - ctxBefore), i + ctxAfter))
      n++
      i = s.indexOf(needle, i + needle.length)
    }
    if (n >= max) break
  }
}
findAll('fn maybe_fix_invalid_ids', 50, 1800, 2)
findAll('fn fix_invalid_ids', 50, 1800, 2)
findAll('fn upgrade_to_v2_scheduler', 50, 2500, 2)
findAll('impl FromSql for CardData', 50, 1200, 2)
findAll('fn new_from_storage', 50, 1000, 2)
findAll('fn add_note(&mut self, note: &mut Note)', 50, 1400, 3)
findAll('fn add_revlog_entry_if_unique_undoable', 50, 1200, 3)
findAll('fn add_revlog_entry_if_unique(', 50, 1200, 3)
findAll('fn scheduler_info', 50, 1000, 2)
findAll('fn sched_ver', 50, 1000, 2)
findAll('pub(crate) fn gather_cards', 50, 1200, 2)
// DeckSchema11 fields
const dp = root + '/decks/schema11.rs'
if (fs.existsSync(dp)) {
  const s = fs.readFileSync(dp, 'utf8')
  out.push('\n=== decks/schema11.rs head ===\n' + s.slice(0, 4000))
}
fs.writeFileSync('d:/deepchat/work/research/verify-item3b-out.txt', out.join('\n'))
console.log('sections', out.length)
