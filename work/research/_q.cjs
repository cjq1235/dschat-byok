const fs = require('fs')
const base =
  'C:/Users/cjq/AppData/Local/Temp/anki-src-fd8bcb4/anki-fd8bcb46cefe2f8178b28b181c06e73e36d994ec/rslib/src'
const t = fs.readFileSync(base + '/config/mod.rs', 'utf8').split('\n')
console.log(t.slice(182, 192).map((l, i) => i + 183 + ': ' + l).join('\n'))
function walk(d) {
  let out = []
  for (const n of fs.readdirSync(d)) {
    const p = d + '/' + n
    if (fs.statSync(p).isDirectory()) out = out.concat(walk(p))
    else if (n.endsWith('.rs')) out.push(p)
  }
  return out
}
for (const f of walk(base)) {
  const s = fs.readFileSync(f, 'utf8')
  s.split('\n').forEach((l, i) => {
    if (l.includes('localOffset') || l.includes('local_offset')) {
      console.log(f.split('/').slice(-2).join('/') + ':' + (i + 1) + ' ' + l.trim())
    }
  })
}
