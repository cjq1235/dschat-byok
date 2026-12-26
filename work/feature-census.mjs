#!/usr/bin/env node
import fs from 'node:fs'
import path from 'node:path'

const root = path.resolve('web/dist')
const features = {
  'optional-chaining ?.': /\?\./g,
  'nullish ??': /\?\?/g,
  '.at( call': /\.at\(/g,
  'Object.hasOwn': /Object\.hasOwn/g,
  'arrow =>': /=>/g,
  'const ': /\bconst\b/g,
  'async ': /\basync\s/g,
  'private #': /#[A-Za-z]/g,
  'template literal': /`/g,
  'Array.prototype.at': /\.at\(/g,
  'replaceAll': /\.replaceAll\(/g,
  'structuredClone': /structuredClone/g,
  'Promise.allSettled': /allSettled/g,
}

let total = 0
const rows = []
function walk(dir) {
  for (const name of fs.readdirSync(dir)) {
    const p = path.join(dir, name)
    if (fs.statSync(p).isDirectory()) walk(p)
    else if (p.endsWith('.js')) {
      total++
      const text = fs.readFileSync(p, 'utf8')
      const counts = {}
      for (const [k, re] of Object.entries(features)) {
        const m = text.match(re)
        counts[k] = m ? m.length : 0
      }
      const rel = path.relative(root, p)
      rows.push({ rel, counts, size: text.length })
    }
  }
}
walk(root)

const summary = {}
for (const r of rows) for (const [k, v] of Object.entries(r.counts)) summary[k] = (summary[k] || 0) + v
console.log('JS 文件数:', total)
console.log('=== 全量特征计数 ===')
for (const [k, v] of Object.entries(summary)) console.log(`  ${k}: ${v}`)

console.log('\n=== 含 ES2020+ 高风险特征的文件（?. / ?? / .at / hasOwn / replaceAll / structuredClone）===')
const risky = ['optional-chaining ?.', 'nullish ??', '.at( call', 'Object.hasOwn', 'replaceAll', 'structuredClone']
for (const r of rows) {
  const hit = risky.filter((k) => r.counts[k] > 0)
  if (hit.length) {
    console.log(`  ${r.rel} (${r.size}B)  ${hit.map((k) => `${k}=${r.counts[k]}`).join(', ')}`)
  }
}
