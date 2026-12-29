// 探针：解包 apkg，检查内部结构与 collection SQLite schema
import { readFileSync } from 'node:fs'
import JSZip from 'jszip'
import initSqlJs from 'sql.js'

const buf = readFileSync(process.argv[2] || 'sample-cloze.apkg')
const zip = await JSZip.loadAsync(buf)
console.log('== zip entries ==')
for (const name of Object.keys(zip.files)) {
  const f = zip.files[name]
  console.log(`${f.dir ? 'dir ' : ''}${name}  ${f._data?.uncompressedSize ?? '?'}B`)
}

const SQL = await initSqlJs()
const candidates = ['collection.anki21b', 'collection.anki21', 'collection.anki2']
for (const name of candidates) {
  if (!zip.files[name]) continue
  let dbBuf = await zip.files[name].async('uint8array')
  console.log(`\n== ${name}: raw head ==`, Buffer.from(dbBuf.slice(0, 8)).toString('latin1'))
  // anki21b 是 zstd；此处先试直接当 sqlite 打开
  try {
    const db = new SQL.Database(dbBuf)
    const tables = db.exec("SELECT name, sql FROM sqlite_master WHERE type='table'")
    console.log('tables:', tables[0]?.values.map(r => r[0]).join(', '))
    const col = db.exec('SELECT decks, models, conf, ver FROM col LIMIT 1')
    if (col.length) {
      const [decks, models, conf, ver] = col[0].values[0]
      console.log('col.ver =', ver)
      console.log('decks json keys:', Object.keys(JSON.parse(decks)).slice(0, 10))
      const m = JSON.parse(models)
      console.log('models:', Object.keys(m).map(k => `${k}:${m[k].name}/${m[k].type}`).join(' | '))
      for (const [mid, model] of Object.entries(m)) {
        console.log(`model ${mid} fields:`, model.flds?.map(f => f.name).join(','))
        console.log(`model ${mid} templates:`, model.tmpls?.map(t => t.name).join(','))
      }
    }
    const notes = db.exec('SELECT COUNT(*) FROM notes')
    const cards = db.exec('SELECT COUNT(*) FROM cards')
    console.log('notes:', notes[0]?.values[0][0], 'cards:', cards[0]?.values[0][0])
    const sampleNote = db.exec('SELECT flds, tags FROM notes LIMIT 3')
    console.log('sample flds:', JSON.stringify(sampleNote[0]?.values))
    const sampleCard = db.exec('SELECT nid, did, ord, type, queue, due, ivl, factor, reps, lapses, left, odue, odid, flags, data FROM cards LIMIT 3')
    console.log('sample cards:', JSON.stringify(sampleCard[0]?.values))
    db.close()
  } catch (e) {
    console.log(`${name} 直接打开失败:`, e.message)
  }
  break // 只看第一个存在的
}
