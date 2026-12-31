// 通用 CDP 评估器：对真机 WebView（adb forward tcp:9222 localabstract:webview_devtools_remote_<pid>）
// 执行 JS 表达式并返回 JSON 结果。供真机验收探针复用。
// 用法：
//   node work/cdp-eval.mjs '<expression>'            —— expression 在页面上下文求值，returnByValue
//   node work/cdp-eval.mjs --file expr.js            —— 从文件读表达式
//   node work/cdp-eval.mjs --url-match chat-demo '<expr>'  —— 指定目标页 URL 片段（默认第一个 page）
// 环境：CDP_PORT 默认 9222（adb forward 已建好）。
import fs from 'node:fs'

const args = process.argv.slice(2)
let port = Number(process.env.CDP_PORT || 9222)
let urlMatch = ''
let expr = ''
for (let i = 0; i < args.length; i++) {
  if (args[i] === '--file') expr = fs.readFileSync(args[++i], 'utf8')
  else if (args[i] === '--port') port = Number(args[++i])
  else if (args[i] === '--url-match') urlMatch = args[++i]
  else expr = args[i]
}
if (!expr) {
  console.error('缺少表达式（或 --file）')
  process.exit(1)
}

const targets = await (await fetch(`http://127.0.0.1:${port}/json`)).json()
const pages = targets.filter((t) => t.type === 'page')
const page = urlMatch ? pages.find((t) => t.url.includes(urlMatch)) : pages[0]
if (!page) {
  console.error('no page target', JSON.stringify(targets.map((t) => ({ type: t.type, url: t.url }))))
  process.exit(1)
}

const ws = new WebSocket(page.webSocketDebuggerUrl)
await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej })
let id = 0
const pend = new Map()
ws.onmessage = (e) => {
  const m = JSON.parse(e.data)
  if (m.id && pend.has(m.id)) { pend.get(m.id)(m); pend.delete(m.id) }
}
const send = (method, params = {}) =>
  new Promise((res) => { const i = ++id; pend.set(i, res); ws.send(JSON.stringify({ id: i, method, params })) })

const r = await send('Runtime.evaluate', {
  expression: expr,
  returnByValue: true,
  awaitPromise: true,
})
ws.close()
const result = r.result?.result
if (r.result?.exceptionDetails || result?.subtype === 'error') {
  console.log(JSON.stringify({ ok: false, error: r.result?.exceptionDetails?.exception?.description ?? result?.description ?? 'eval error' }))
  process.exit(2)
}
console.log(JSON.stringify({ ok: true, value: result?.value }))
process.exit(0)
