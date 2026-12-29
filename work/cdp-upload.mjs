const port = 9222;
const files = process.argv.slice(2); // windows paths
const targets = await (await fetch(`http://127.0.0.1:${port}/json`)).json();
const page = targets.find(t => t.type === 'page' && t.url.includes('kimi.com') && !t.url.includes('code/console'));
const ws = new WebSocket(page.webSocketDebuggerUrl);
await new Promise(r => ws.onopen = r);
let id = 0;
const pend = new Map();
ws.onmessage = e => { const m = JSON.parse(e.data); if (m.id && pend.has(m.id)) { pend.get(m.id)(m); pend.delete(m.id); } };
const send = (m, p={}) => new Promise(res => { const i=++id; pend.set(i,res); ws.send(JSON.stringify({id:i,method:m,params:p})); });
await send('DOM.enable');
const doc = await send('DOM.getDocument', { depth: -1 });
const q = await send('DOM.querySelector', { nodeId: doc.result.root.nodeId, selector: 'input[type=file]' });
if (!q.result.nodeId) { console.log('NO_FILE_INPUT'); process.exit(1); }
const r = await send('DOM.setFileInputFiles', { nodeId: q.result.nodeId, files });
console.log('SET_FILES:', JSON.stringify(r.error || r.result || 'ok'));
await new Promise(r2 => setTimeout(r2, 3000));
const chk = await send('Runtime.evaluate', { expression: `(() => {
  const chips = [...document.querySelectorAll('[class*=upload],[class*=attach],[class*=file],[class*=chip],[class*=task]')].map(e => (e.className||'').toString().slice(0,60)).filter(Boolean);
  return JSON.stringify({chips: chips.slice(0,15), bodyHas: document.body.innerText.includes('deepchat-src')});
})()`, returnByValue: true });
console.log('AFTER:', chk.result?.result?.value);
ws.close(); process.exit(0);
