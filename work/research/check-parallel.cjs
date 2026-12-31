const fs = require('fs')
const path = require('path')

function walk(dir, out = []) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name)
    if (e.isDirectory()) {
      if (e.name !== 'node_modules') walk(p, out)
    } else out.push(p)
  }
  return out
}
const cutoff = new Date('2026-12-31T21:55:00+08:00').getTime()
const recentWeb = [...walk('web/src'), ...walk('web/test')]
  .map((f) => ({ f, m: fs.statSync(f).mtimeMs }))
  .filter((x) => x.m > cutoff)
console.log('recent web edits since 21:55:', recentWeb.length, recentWeb)

const research = fs.readdirSync('work/research')
  .map((n) => ({ n, m: fs.statSync(path.join('work/research', n)).mtimeMs }))
  .sort((a, b) => b.m - a.m)
  .slice(0, 10)
console.log('latest work/research:', research.map((x) => `${x.n} ${new Date(x.m).toLocaleTimeString()}`))

const claudeDir = 'C:/Users/cjq/.claude/projects'
if (fs.existsSync(claudeDir)) {
  let jsonls = []
  for (const d of fs.readdirSync(claudeDir)) {
    const sub = path.join(claudeDir, d)
    if (fs.statSync(sub).isDirectory()) {
      for (const f of fs.readdirSync(sub)) if (f.endsWith('.jsonl')) jsonls.push(path.join(sub, f))
    }
  }
  jsonls = jsonls.map((f) => ({ f, m: fs.statSync(f).mtimeMs })).sort((a, b) => b.m - a.m).slice(0, 5)
  console.log('latest claude jsonl:', jsonls.map((x) => `${x.f} ${new Date(x.m).toISOString()}`))
}
