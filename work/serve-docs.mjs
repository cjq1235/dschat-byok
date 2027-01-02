import http from 'node:http'
import fs from 'node:fs'
import path from 'node:path'

const root = path.resolve('docs')
const types = { '.html': 'text/html; charset=utf-8', '.svg': 'image/svg+xml', '.md': 'text/plain; charset=utf-8', '.css': 'text/css' }
http.createServer((req, res) => {
  const name = decodeURIComponent(req.url.split('?')[0])
  const file = path.join(root, name)
  if (!file.startsWith(root) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) {
    res.writeHead(404)
    res.end('not found')
    return
  }
  res.writeHead(200, { 'content-type': types[path.extname(file)] ?? 'application/octet-stream' })
  fs.createReadStream(file).pipe(res)
}).listen(18924, () => console.log('docs server on 18924'))
