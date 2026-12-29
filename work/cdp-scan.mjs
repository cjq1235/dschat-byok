const port = 9222;
const targets = await (await fetch(`http://127.0.0.1:${port}/json`)).json();
const page = targets.find(t => t.type === 'page' && t.url.includes('kimi.com') && !t.url.includes('code/console'));
const ws = new WebSocket(page.webSocketDebuggerUrl);
await new Promise(r => ws.onopen = r);
let id = 0;
const send = (m, p={}) => new Promise(res => { const i=++id; const h=e=>{const d=JSON.parse(e.data); if(d.id===i){ws.removeEventListener('message',h);res(d);}}; ws.addEventListener('message',h); ws.send(JSON.stringify({id:i,method:m,params:p})); });
const expr = `(() => {
  const out = { fileInputs: [], buttons: [], plusCandidates: [] };
  document.querySelectorAll('input[type=file]').forEach(el => out.fileInputs.push({accept: el.accept, name: el.name, cls: el.className, hidden: el.hidden}));
  document.querySelectorAll('button, [role=button]').forEach(el => {
    const t = (el.getAttribute('aria-label')||'') + '|' + (el.textContent||'').trim().slice(0,30);
    if (/上传|附件|文件|\\+|add|attach|upload|file|clip|paperclip/i.test(t)) out.buttons.push({tag: el.tagName, label: el.getAttribute('aria-label'), text: (el.textContent||'').trim().slice(0,40), cls: (el.className||'').toString().slice(0,80)});
  });
  document.querySelectorAll('[class*=upload],[class*=attach],[class*=plus],[class*=add],[class*=clip]').forEach(el => out.plusCandidates.push({tag: el.tagName, cls: (el.className||'').toString().slice(0,100)}));
  return JSON.stringify(out).slice(0, 6000);
})()`;
const r = await send('Runtime.evaluate', { expression: expr, returnByValue: true });
console.log(r.result?.result?.value ?? JSON.stringify(r));
ws.close(); process.exit(0);
