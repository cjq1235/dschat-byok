const fs = require('fs')
const lines = fs.readFileSync('C:/Users/cjq/.cursor/projects/d-deepchat/agent-transcripts/4ddc5337-254c-4ddb-8a10-5e827b6cc064/4ddc5337-254c-4ddb-8a10-5e827b6cc064.jsonl', 'utf8').split(/\r?\n/).filter(Boolean)

function decodeJsonStringAt(str, quoteIdx) {
  let raw = ''
  for (let i = quoteIdx + 1; i < str.length; i++) {
    const ch = str[i]
    if (ch === '"') {
      try { return JSON.parse('"' + raw + '"') } catch { return null }
    }
    if (ch === '\\') { raw += ch + (str[i + 1] || ''); i++ }
    else raw += ch
  }
  return null
}

const heads = []
const details = []
const seenFull = new Set()

function scanLevel(s, tag) {
  for (const m of s.matchAll(/"(text|thinking)"\s*:\s*"/g)) {
    const field = m[1]
    const quoteIdx = m.index + m[0].length - 1
    const val = decodeJsonStringAt(s, quoteIdx)
    if (!val) continue
    if (val.trim().length < 25) continue
    // skip pure code/tool outputs that happen to be in text? Keep text/thinking, dedupe by first 200 chars
    const key = val.trim().slice(0, 200)
    if (seenFull.has(key)) continue
    seenFull.add(key)
    const r = s.slice(Math.max(0, m.index - 500), m.index).match(/round:(\d+)/g)
    details.push({ tag, field, round: r ? r[r.length - 1] : '', text: val.trim() })
  }
}

for (let i = 288; i <= 321; i++) {
  let o
  try { o = JSON.parse(lines[i]) } catch { continue }
  const c = o.message?.content
  if (!Array.isArray(c)) continue
  for (const p of c) {
    if (p.type !== 'text' || !p.text) continue
    const body = p.text.replace(/^<conversation_summary>\n?/, '').replace(/\n?<\/conversation_summary>$/, '')
    if (!body.startsWith('Durable recent conversation state:')) {
      heads.push(`[L${i}] ${body}`)
    } else {
      scanLevel(body, `L${i}-raw`)
      const un1 = body.replace(/\\"/g, '"').replace(/\\n/g, '\n')
      scanLevel(un1, `L${i}-un1`)
    }
  }
}

fs.writeFileSync('work/research/recovered-heads.txt', heads.join('\n\n'), 'utf8')
fs.writeFileSync('work/research/recovered-details.txt', details.map((d, i) => `=== #${i} [${d.tag} ${d.round} ${d.field}] (${d.text.length}) ===\n${d.text}`).join('\n\n'), 'utf8')
console.log('heads', heads.length, 'details', details.length)
