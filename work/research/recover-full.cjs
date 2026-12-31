const fs = require('fs')
const path = 'C:/Users/cjq/.cursor/projects/d-deepchat/agent-transcripts/4ddc5337-254c-4ddb-8a10-5e827b6cc064/4ddc5337-254c-4ddb-8a10-5e827b6cc064.jsonl'
const rawLines = fs.readFileSync(path, 'utf8').split(/\r?\n/)
console.log('raw lines', rawLines.length)

const out = []
const seen = new Set()
let durableCount = 0
for (let li = 0; li < rawLines.length; li++) {
  if (!rawLines[li]) continue
  let o
  try { o = JSON.parse(rawLines[li]) } catch { continue }
  const c = o.message && o.message.content
  if (!Array.isArray(c)) continue
  for (const p of c) {
    const texts = []
    if (p.type === 'text' && p.text) texts.push(p.text)
    // also check nested stringified JSON in tool results or text
    if (typeof p.text === 'string' && p.text.includes('Durable recent conversation state:')) durableCount++
    for (const b of texts) {
      if (!b.includes('Durable recent conversation state:')) continue
      const re = /\\"(thinking|text)\\":\\"/g
      for (const m of b.matchAll(re)) {
        const field = m[1]
        const start = m.index + m[0].length
        // find unescaped (single-backslash) closing quote: in b, closing is \", preceded by even number of backslashes
        let j = start
        while (j < b.length) {
          if (b[j] === '\\') {
            let k = j
            while (k < b.length && b[k] === '\\') k++
            const bsCount = k - j
            // if odd number of backslashes, last one escapes the quote at k
            if (bsCount % 2 === 1 && b[k] === '"') {
              const nx = b[k + 1]
              if (nx === ',' || nx === '}' || nx === ']' || nx === undefined) {
                j = k
                break
              }
            }
            j = k
            continue
          }
          j++
        }
        const rawVal = b.slice(start, j)
        let val
        try { val = JSON.parse('"' + rawVal + '"') } catch (e) {
          try { val = JSON.parse('"' + rawVal.replace(/\r?\n/g, '\\n') + '"') } catch { val = rawVal }
        }
        const key = field + ':' + val.trim().slice(0, 120)
        if (val.trim().length >= 15 && !seen.has(key)) {
          seen.add(key)
          out.push({ li, field, val: val.trim() })
        }
      }
    }
  }
}
fs.writeFileSync('work/research/prior-thoughts.txt', out.map(x => `=== line:${x.li} ${x.field} (${x.val.length}) ===\n${x.val}`).join('\n\n'), 'utf8')
console.log('durableCount', durableCount, 'extracted', out.length, 'bytes', fs.statSync('work/research/prior-thoughts.txt').size)
console.log('research dir:', fs.readdirSync('work/research'))
for (const f of fs.readdirSync('work').filter(f => f.startsWith('_tmp-'))) {
  console.log('tmp:', f, fs.statSync('work/' + f).size)
}
