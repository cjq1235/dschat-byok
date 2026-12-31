const fs = require('fs')
const dir = 'C:/Users/cjq/.cursor/projects/d-deepchat/agent-transcripts/4ddc5337-254c-4ddb-8a10-5e827b6cc064/subagents'
for (const id of ['4cac27a0-2408-4cf9-95da-0c68cbb09317', '2f6e3e70-37a4-4feb-b590-7ff31fd2b17f']) {
  const lines = fs.readFileSync(`${dir}/${id}.jsonl`, 'utf8').split(/\r?\n/).filter(Boolean)
  const thinks = []
  const texts = []
  const tools = []
  for (const l of lines) {
    try {
      const o = JSON.parse(l)
      const c = o.message && o.message.content
      if (!Array.isArray(c)) continue
      for (const p of c) {
        if (p.type === 'thinking' && p.thinking) thinks.push(p.thinking)
        if (p.type === 'text' && p.text) texts.push(p.text)
        if (p.type === 'tool_result') {
          const t = typeof p.content === 'string' ? p.content : JSON.stringify(p.content)
          tools.push(t)
        }
      }
    } catch {}
  }
  fs.writeFileSync(`work/research/thinks-${id.slice(0, 8)}.txt`, thinks.map((t, i) => `=== THINK ${i} ===\n${t}`).join('\n\n'), 'utf8')
  fs.writeFileSync(`work/research/tools-${id.slice(0, 8)}.txt`, tools.map((t, i) => `=== TOOL ${i} ===\n${t}`).join('\n\n'), 'utf8')
  console.log(id.slice(0, 8), 'thinks', thinks.length, 'texts', texts.length, 'toolResults', tools.length)
}
// list temp research dirs
const temp = process.env.TEMP || 'C:/Users/cjq/AppData/Local/Temp'
for (const d of [temp, temp + '/deepchat-oss-research', temp + '/anki-research']) {
  try {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      if (/anki/i.test(e.name) || d !== temp) console.log('DIR', d + '/' + e.name, e.isDirectory() ? 'dir' : fs.statSync(d + '/' + e.name).size)
    }
  } catch (err) { console.log('err', d, err.message) }
}
