const fs = require('fs')
const path = require('path')

const base = 'C:/Users/cjq/.cursor/projects/d-deepchat/agent-transcripts/4ddc5337-254c-4ddb-8a10-5e827b6cc064'

function extractFromFile(file, outPath) {
  const lines = fs.readFileSync(file, 'utf8').split(/\r?\n/).filter(Boolean)
  const out = []
  lines.forEach((line, idx) => {
    let o
    try { o = JSON.parse(line) } catch { return }
    const role = o.role || (o.message && o.message.role)
    if (role !== 'assistant') return
    const c = o.message ? o.message.content : o.content
    if (typeof c === 'string') {
      out.push(`--- line ${idx} (str) ---\n${c}`)
      return
    }
    if (!Array.isArray(c)) return
    for (const part of c) {
      if (part.type === 'text' && part.text) out.push(`--- line ${idx} text ---\n${part.text}`)
      else if (part.type === 'thinking' && part.thinking) out.push(`--- line ${idx} thinking ---\n${part.thinking}`)
      else if (part.kind === 'assistant') {
        if (part.text) out.push(`--- line ${idx} kind-text ---\n${part.text}`)
        if (part.thinking) out.push(`--- line ${idx} kind-thinking ---\n${part.thinking}`)
      }
    }
  })
  fs.writeFileSync(outPath, out.join('\n\n'), 'utf8')
  console.log(outPath, 'blocks:', out.length, 'bytes:', fs.statSync(outPath).size)
}

extractFromFile(path.join(base, '4ddc5337-254c-4ddb-8a10-5e827b6cc064.jsonl'), 'work/research/recovered-main.txt')
const subDir = path.join(base, 'subagents')
for (const f of fs.readdirSync(subDir).filter((n) => n.endsWith('.jsonl'))) {
  extractFromFile(path.join(subDir, f), `work/research/subagent-${f.slice(0, 8)}.txt`)
}
