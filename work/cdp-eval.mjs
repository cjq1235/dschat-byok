// 通过 adb forward + CDP 在 WebView 里执行 JS，打印 JSON 结果。
// 用法: node work/cdp-eval.mjs '<expression>'
const expr = process.argv[2]
if (!expr) {
  console.error('usage: node cdp-eval.mjs <expression>')
  process.exit(1)
}
const list = await (await fetch('http://127.0.0.1:9333/json')).json()
const page = list.find((t) => t.type === 'page')
if (!page) {
  console.error('no page target')
  process.exit(1)
}
const ws = new WebSocket(page.webSocketDebuggerUrl)
await new Promise((res, rej) => {
  ws.onopen = res
  ws.onerror = rej
})
const id = 1
const result = await new Promise((resolve, reject) => {
  ws.onmessage = (ev) => {
    const msg = JSON.parse(ev.data)
    if (msg.id === id) resolve(msg)
  }
  ws.send(JSON.stringify({
    id,
    method: 'Runtime.evaluate',
    params: { expression: expr, returnByValue: true, awaitPromise: true },
  }))
  setTimeout(() => reject(new Error('timeout')), 15000)
})
ws.close()
if (result.result?.exceptionDetails) {
  console.error(JSON.stringify(result.result.exceptionDetails, null, 2))
  process.exit(1)
}
console.log(JSON.stringify(result.result?.result?.value ?? result.result, null, 2))
