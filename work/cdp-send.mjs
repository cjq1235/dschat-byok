const port = 9222;
const text = process.argv[2];
const targets = await (await fetch(`http://127.0.0.1:${port}/json`)).json();
const page = targets.find(t => t.type === 'page' && t.url.includes('kimi.com') && !t.url.includes('code/console'));
const ws = new WebSocket(page.webSocketDebuggerUrl);
await new Promise(r => ws.onopen = r);
let id = 0;
const pend = new Map();
ws.onmessage = e => { const m = JSON.parse(e.data); if (m.id && pend.has(m.id)) { pend.get(m.id)(m); pend.delete(m.id); } };
const send = (m, p={}) => new Promise(res => { const i=++id; pend.set(i,res); ws.send(JSON.stringify({id:i,method:m,params:p})); });
// clear editor
await send('Runtime.evaluate', { expression: `(()=>{const ed=document.querySelector('[contenteditable="true"]');if(ed){ed.focus();ed.innerHTML='';ed.dispatchEvent(new InputEvent('input',{bubbles:true}));}return 'cleared'})()`, returnByValue: true });
await send('Input.insertText', { text });
await new Promise(r => setTimeout(r, 800));
// try click send button
const btn = await send('Runtime.evaluate', { expression: `(()=>{
  const btns=[...document.querySelectorAll('button,[role=button],div[class*=send]')];
  const b=btns.find(e=>/发送|send/i.test((e.getAttribute('aria-label')||'')+' '+(e.className||'')+' '+(e.textContent||'')));
  if(b){b.click();return 'CLICKED:'+(b.getAttribute('aria-label')||b.className);}return 'NO_BTN:'+btns.length;})()`, returnByValue: true });
console.log('SEND:', btn.result?.result?.value);
ws.close(); process.exit(0);
