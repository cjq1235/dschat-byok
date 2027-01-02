import http from 'node:http'
import fs from 'node:fs'
import path from 'node:path'

const root = path.resolve('docs/diagrams')
http.createServer((req, res) => {
  const name = decodeURIComponent(req.url.split('?')[0])
  const file = path.join(root, name)
  if (!file.startsWith(root) || !fs.existsSync(file)) {
    res.writeHead(404)
    res.end('not found')
    return
  }
  res.writeHead(200, { 'content-type': 'image/svg+xml; charset=utf-8' })
  fs.createReadStream(file).pipe(res)
}).listen(18923, () => console.log('diagram server on 18923'))
