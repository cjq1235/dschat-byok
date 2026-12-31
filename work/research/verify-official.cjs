const fs = require('fs')
const tmp = process.env.LOCALAPPDATA.replace(/\\/g, '/') + '/Temp'
const baseDir = tmp + '/anki-src-fd8bcb4/' + fs.readdirSync(tmp + '/anki-src-fd8bcb4')[0]
const rs = baseDir + '/rslib/src/'
const ad = 'C:/Users/cjq/AppData/Local/Temp/anki-research/Anki-Android-2.18.4/AnkiDroid/src/main/java/'

function readRs(rel) {
  const p = rs + rel
  return fs.existsSync(p) ? fs.readFileSync(p, 'utf8') : 'MISSING: ' + p
}
function readAd(rel) {
  const p = ad + rel
  return fs.existsSync(p) ? fs.readFileSync(p, 'utf8') : 'MISSING: ' + p
}
function findAd(name, subdir = '') {
  const dir = ad + subdir
  if (!fs.existsSync(dir)) return []
  const hits = []
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = dir + '/' + e.name
    if (e.isDirectory()) hits.push(...findAd(name, subdir ? subdir + '/' + e.name : e.name))
    else if (e.name === name) hits.push(p)
  }
  return hits
}

const out = []
const section = (t, b) => out.push('===== ' + t + ' =====\n' + b)

section('schema11.sql', fs.readFileSync(baseDir + '/rslib/src/storage/schema11.sql', 'utf8'))
section('import cards.rs 1-280', readRs('import_export/package/apkg/import/cards.rs').split('\n').slice(0, 280).join('\n'))
section('storage/card/mod.rs row map', readRs('storage/card/mod.rs').split('\n').slice(100, 190).join('\n'))
section('import revlog.rs', readRs('import_export/package/apkg/import/revlog.rs').slice(0, 6000))
section('collection_timestamps.rs', readRs('storage/collection_timestamps.rs'))
const notesL = readRs('notes/mod.rs').split('\n')
section('notes/mod.rs 195-235 & 315-345', notesL.slice(195, 235).join('\n') + '\n---\n' + notesL.slice(315, 345).join('\n'))
section('text.rs', readRs('text.rs').slice(0, 12000))

const tmpl = readRs('template.rs')
if (!tmpl.startsWith('MISSING')) {
  section('template.rs escape lines', tmpl.split('\n').filter(l => /escap|render_field|push_str|render_text/i.test(l)).slice(0, 50).join('\n'))
} else {
  // find template render files
  section('template dir', fs.readdirSync(rs + 'template').join(', '))
  for (const f of fs.readdirSync(rs + 'template')) {
    if (f.endsWith('.rs')) {
      const c = readRs('template/' + f)
      const lines = c.split('\n').map((l, i) => ({ l, i })).filter(x => /escape_html|render_field|FieldFilter|filter_field/i.test(x.l))
      if (lines.length) section('template/' + f, lines.slice(0, 30).map(x => x.i + ': ' + x.l).join('\n'))
    }
  }
}

// meta.rs legacy1 handling
section('meta.rs', readRs('import_export/package/meta.rs').slice(0, 7000))

// AD18 CardBrowserColumn and HtmlUtils
for (const f of findAd('CardBrowserColumn.kt')) {
  const c = fs.readFileSync(f, 'utf8')
  section('AD18 CardBrowserColumn.kt (' + f + ')', c.split('\n').filter(l => /summary|Summary|stripHtml|HtmlUtils|clean/i.test(l)).slice(0, 30).join('\n'))
}
for (const f of findAd('HtmlUtils.kt', 'com/ichi2')) {
  section('AD18 HtmlUtils.kt (' + f + ')', fs.readFileSync(f, 'utf8').slice(0, 5000))
}

fs.writeFileSync(__dirname + '/verify-out1.txt', out.join('\n\n'), 'utf8')
console.log('OK', out.length, 'sections')
