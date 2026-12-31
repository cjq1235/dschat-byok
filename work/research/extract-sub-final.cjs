const fs = require('fs')
const dir = 'C:/Users/cjq/.cursor/projects/d-deepchat/agent-transcripts/4ddc5337-254c-4ddb-8a10-5e827b6cc064/subagents'
for (const f of fs.readdirSync(dir).filter(f => f.endsWith('.jsonl'))) {
  const lines = fs.readFileSync(dir + '/' + f, 'utf8').split(/\r?\n/).filter(Boolean)
  const texts = []
  let userPrompt = ''
  for (const l of lines) {
    try {
      const o = JSON.parse(l)
      const c = o.message && o.message.content
      if (!Array.isArray(c)) continue
      for (const p of c) {
        if (p.type === 'text' && p.text) {
          if (o.role === 'user' || !userPrompt) {
            if (p.text.includes('<user_query>')) userPrompt = p.text
          }
          if (o.type === 'assistant' || o.role === 'assistant') texts.push(p.text)
        }
      }
    } catch {}
  }
  const out = `PROMPT:\n${userPrompt.slice(0, 1500)}\n\nTEXTS (${texts.length}):\n` + texts.map((t, i) => `--- text ${i} ---\n${t}`).join('\n')
  const outFile = `work/research/subout-${f.slice(0, 8)}.txt`
  fs.writeFileSync(outFile, out, 'utf8')
  console.log(f, 'lines', lines.length, 'texts', texts.length, 'outBytes', out.length)
}
