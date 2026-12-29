const port = 9222;
const targets = await (await fetch(`http://127.0.0.1:${port}/json`)).json();
const page = targets.find(t => t.type === 'page' && t.url.includes('kimi.com') && !t.url.includes('code/console'));
const ws = new WebSocket(page.webSocketDebuggerUrl);
await new Promise(r => ws.onopen = r);
let id = 0;
const pend = new Map();
ws.onmessage = e => { const m = JSON.parse(e.data); if (m.id && pend.has(m.id)) { pend.get(m.id)(m); pend.delete(m.id); } };
const send = (m, p={}) => new Promise(res => { const i=++id; pend.set(i,res); ws.send(JSON.stringify({id:i,method:m,params:p})); });
const r = await send('Runtime.evaluate', { expression: `(()=>{
  const b=document.querySelector('.toolkit-trigger-btn');
  if(!b) return 'NO_BTN';
  b.click();
  return 'CLICKED';
})()`, returnByValue: true });
console.log('CLICK:', r.result?.result?.value);
await new Promise(r2 => setTimeout(r2, 1500));
const dump = await send('Runtime.evaluate', { expression: `(()=>{
  const items=[...document.querySelectorAll('[class*=menu] *,[class*=popover] *,[class*=dropdown] *,[role=menuitem],[role=option],li')].filter(e=>e.offsetParent).map(e=>({tag:e.tagName,cls:(e.className||'').toString().slice(0,60),text:(e.textContent||'').trim().slice(0,40)})).filter(x=>x.text);
  const seen=new Set(); const uniq=items.filter(x=>{const k=x.text; if(seen.has(k))return false; seen.add(k); return true;});
  return JSON.stringify(uniq.slice(0,30));
})()`, returnByValue: true });
console.log('MENU:', dump.result?.result?.value);
ws.close(); process.exit(0);
