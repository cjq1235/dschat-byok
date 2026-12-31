const fs = require('fs')
const lines = fs.readFileSync('C:/Users/cjq/.cursor/projects/d-deepchat/agent-transcripts/4ddc5337-254c-4ddb-8a10-5e827b6cc064/4ddc5337-254c-4ddb-8a10-5e827b6cc064.jsonl', 'utf8').split(/\r?\n/).filter(Boolean)
let o = JSON.parse(lines[296])
let b = o.message.content.find(p => p.text && p.text.startsWith('<conversation_summary>')).text
const idx = b.indexOf('thinking')
console.log('context:', JSON.stringify(b.slice(idx - 30, idx + 120)))
console.log('prefix after summary:', JSON.stringify(b.slice(0, 350)))
