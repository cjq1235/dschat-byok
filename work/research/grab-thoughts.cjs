const fs = require('fs')
const lines = fs.readFileSync('C:/Users/cjq/.cursor/projects/d-deepchat/agent-transcripts/4ddc5337-254c-4ddb-8a10-5e827b6cc064/4ddc5337-254c-4ddb-8a10-5e827b6cc064.jsonl', 'utf8').split(/\r?\n/).filter(Boolean)
function dec(s, q) {
  let raw = ''
  for (let i = q + 1; i < s.length; i++) {
    const ch = s[i]
    if (ch === '"') { try { return JSON.parse('"' + raw + '"') } catch { return null } }
    if (ch === '\\') { raw += ch + (s[i + 1] || ''); i++ } else raw += ch
  }
  return null
}
const out = []; const seen = new Set()
for (let i = 288; i <= 321; i++) {
  let o; try { o = JSON.parse(lines[i]) } catch { continue }
  const c = o.message && o.message.content; if (!Array.isArray(c)) continue
  for (const p of c) {
    if (p.type !== 'text' || !p.text) continue
    const b = p.text
    for (const m of b.matchAll(/"(text|thinking)":"/g)) {
      const v = dec(b, m.index + m[0].length - 2)
      if (v && v.trim().length >= 40) {
        const k = v.trim().slice(0, 80)
        if (!seen.has(k)) { seen.add(k); out.push('=== L' + i + ' ' + m[1] + ' ===\n' + v.trim()) }
      }
    }
  }
}
fs.writeFileSync('work/research/nonempty-thoughts.txt', out.join('\n\n'), 'utf8')
console.log('count', out.length)
for (const f of ['2f6e3e70-37a4-4feb-b590-7ff31fd2b17f', '4cac27a0-2408-4cf9-95da-0c68cbb09317']) {
  const p = 'C:/Users/cjq/.cursor/projects/d-deepchat/agent-transcripts/4ddc5337-254c-4ddb-8a10-5e827b6cc064/subagents/' + f + '.jsonl'
  const t = fs.readFileSync(p, 'utf8')
  fs.writeFileSync('work/research/raw-sub-' + f.slice(0, 8) + '.txt', t, 'utf8')
  console.log(f, 'lines', t.split(/\r?\n/).filter(Boolean).length)
}
