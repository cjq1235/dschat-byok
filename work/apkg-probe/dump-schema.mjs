import { readFileSync, writeFileSync } from 'node:fs'
import JSZip from 'jszip'
import initSqlJs from 'sql.js'

const SQL = await initSqlJs()
const zip = await JSZip.loadAsync(readFileSync('sample-cloze.apkg'))
const db = new SQL.Database(await zip.files['collection.anki2'].async('uint8array'))
const ddl = db.exec("SELECT sql FROM sqlite_master WHERE sql IS NOT NULL")
writeFileSync('ddl.sql', ddl[0].values.map(r => r[0]).join(';\n') + ';')
const col = db.exec('SELECT * FROM col LIMIT 1')
writeFileSync('col.json', JSON.stringify(col[0].columns))
writeFileSync('colrow.json', JSON.stringify(col[0].values[0]))
writeFileSync('models.json', col[0].values[0][col[0].columns.indexOf('models')])
writeFileSync('decks.json', col[0].values[0][col[0].columns.indexOf('decks')])
writeFileSync('conf.json', col[0].values[0][col[0].columns.indexOf('conf')])
console.log('col columns:', col[0].columns.join(','))
console.log('done')
