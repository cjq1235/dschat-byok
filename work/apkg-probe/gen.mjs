// 探针：生成 legacy1 格式 .apkg（collection.anki2 + JSON media），含 1 Basic + 1 Cloze 卡
import { readFileSync, writeFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import JSZip from 'jszip'
import initSqlJs from 'sql.js'

const SQL = await initSqlJs()
const now = Date.now()
const SEED = now
let seq = 0
const nid = () => ++seq * 1000 + SEED % 1000 // 简单唯一 ID
const csum = (s) => parseInt(createHash('sha1').update(s).digest('hex').slice(0, 8), 16) % 100000000
const fld = (arr) => arr.join('')

// 从样例复用表结构
const zip0 = await JSZip.loadAsync(readFileSync('sample-cloze.apkg'))
const ref = new SQL.Database(await zip0.files['collection.anki2'].async('uint8array'))
const ddl = ref.exec("SELECT sql FROM sqlite_master WHERE sql IS NOT NULL AND name NOT LIKE 'sqlite_stat%'")[0].values.map(r => r[0]).join(';')
const refCol = ref.exec('SELECT * FROM col LIMIT 1')[0]
const refRow = refCol.values[0]
const colIdx = Object.fromEntries(refCol.columns.map((c, i) => [c, i]))
ref.close()

// 模型：Basic 复用样例；Cloze 用标准双字段
const basicModel = JSON.parse(readFileSync('models.json', 'utf8'))['1634423632009']
const clozeModel = {
  id: SEED, name: 'Cloze', type: 1, mod: now, usn: 0, sortf: 0, did: 1,
  tmpls: [{ name: 'Cloze', ord: 0, qfmt: '{{cloze:Text}}', afmt: '{{cloze:Text}}<br>\n{{Back Extra}}', bqfmt: '', bafmt: '', did: null, bfont: '', bsize: 0 }],
  flds: [
    { name: 'Text', ord: 0, sticky: false, rtl: false, font: 'Arial', size: 20 },
    { name: 'Back Extra', ord: 1, sticky: false, rtl: false, font: 'Arial', size: 20 },
  ],
  css: '.card { font-family: arial; font-size: 20px; text-align: center; color: black; background-color: white; }',
  req: [[0, 'none', []]],
}
const models = { [basicModel.id]: basicModel, [clozeModel.id]: clozeModel }
const decks = { 1: { id: 1, mod: now, name: 'DeepChat Probe', usn: 0, lrnToday: [0, 0], revToday: [0, 0], newToday: [0, 0], timeToday: [0, 0], collapsed: false, browserCollapsed: false, desc: '', dyn: 0, conf: 1, extendNew: 0, extendRev: 0 } }
const dconf = refRow[colIdx.dconf] // 复用样例 dconf

const db = new SQL.Database()
db.run(ddl)
db.run('DELETE FROM notes'); db.run('DELETE FROM cards'); db.run('DELETE FROM revlog'); db.run('DELETE FROM graves')

// col 行（N5：curModel 指向重建后真实存在的 Basic 模型，消除样例遗留 dangling 引用）
const confRaw = JSON.parse(refRow[colIdx.conf])
confRaw.curModel = basicModel.id
const conf = JSON.stringify(confRaw)
db.run('INSERT INTO col (id,crt,mod,scm,ver,dty,usn,ls,conf,models,decks,dconf,tags) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)',
  [now, now, now, now, 11, 0, 0, now, conf, JSON.stringify(models), JSON.stringify(decks), dconf, '{}'])

const notes = [
  { mid: basicModel.id, flds: fld(['DeepChat 探针：什么是 BYOK？', 'Bring Your Own Key，用户自带 API Key']), sfld: 'DeepChat 探针：什么是 BYOK？', tags: 'deepchat probe' },
  { mid: clozeModel.id, flds: fld(['SM-2 调度中 {{c1::again}} 评分会 {{c2::重置间隔}}并增加 lapses', '来源：deepchat srs.ts']), sfld: 'SM-2 调度中 again 评分会重置间隔并增加 lapses', tags: 'deepchat probe cloze' },
]
const cardsOut = []
let duePos = 0
for (const n of notes) {
  const id = nid()
  db.run('INSERT INTO notes (id,guid,mid,mod,usn,tags,flds,sfld,csum,flags,data) VALUES (?,?,?,?,?,?,?,?,?,?,?)',
    [id, `probe-${id}`, n.mid, now, 0, n.tags, n.flds, n.sfld, csum(n.sfld), 0, ''])
  const ords = n.mid === clozeModel.id ? [0, 1] : [0] // cloze 每个 cN 一张卡
  for (const ord of ords) {
    const cid = nid()
    duePos++
    db.run('INSERT INTO cards (id,nid,did,ord,mod,usn,type,queue,due,ivl,factor,reps,lapses,left,odue,odid,flags,data) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)',
      [cid, id, 1, ord, now, 0, 0, 0, duePos, 0, 0, 0, 0, 0, 0, 0, 0, ''])
    cardsOut.push(cid)
  }
}
const out = db.export()
db.close()

const zip = new JSZip()
zip.file('collection.anki2', out)
zip.file('media', '{}')
const apkg = await zip.generateAsync({ type: 'uint8array', compression: 'DEFLATE' })
writeFileSync('probe.apkg', apkg)
console.log('probe.apkg bytes:', apkg.length, 'notes:', notes.length, 'cards:', cardsOut.length)
