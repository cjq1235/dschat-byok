const fs = require('fs')
const dir = 'C:/Users/cjq/.cursor/projects/d-deepchat/agent-transcripts/4ddc5337-254c-4ddb-8a10-5e827b6cc064'
const lines = fs.readFileSync(dir + '/4ddc5337-254c-4ddb-8a10-5e827b6cc064.jsonl', 'utf8').split(/\r?\n/).filter(Boolean)
let out = ''
for (let i = 280; i < lines.length; i++) {
  try {
    const o = JSON.parse(lines[i])
    const c = o.message && o.message.content
    if (!Array.isArray(c)) {
      out += `\n=== LINE ${i + 1} type=${o.type} role=${o.role || ''} ===\n${JSON.stringify(o).slice(0, 600)}\n`
      continue
    }
    const texts = []
    for (const p of c) {
      if (p.type === 'text' && p.text) texts.push(p.text)
    }
    out += `\n=== LINE ${i + 1} type=${o.type} role=${o.role || ''} texts=${texts.length} ===\n`
    for (const t of texts) out += t + '\n---\n'
  } catch (e) {
    out += `\nERR line ${i + 1}: ${e.message}\n`
  }
}
fs.writeFileSync('d:/deepchat/work/research/main-tail-280plus.txt', out, 'utf8')
console.log('written main-tail-280plus.txt, len=', out.length)
