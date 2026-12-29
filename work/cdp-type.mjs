const port = 9222;
const targets = await (await fetch(`http://127.0.0.1:${port}/json`)).json();
const page = targets.find(t => t.type === 'page' && t.url.includes('kimi.com') && !t.url.includes('code/console'));
if (!page) { console.log('NO_KIMI_PAGE', JSON.stringify(targets.map(t=>t.url))); process.exit(1); }
const ws = new WebSocket(page.webSocketDebuggerUrl);
await new Promise(r => ws.onopen = r);
let id = 0;
const send = (method, params={}) => new Promise(res => {
  const mid = ++id;
  const h = e => { const m = JSON.parse(e.data); if (m.id === mid) { ws.removeEventListener('message', h); res(m); } };
  ws.addEventListener('message', h);
  ws.send(JSON.stringify({ id: mid, method, params }));
});
const expr = `(() => {
  const ed = document.querySelector('[contenteditable="true"]') || document.querySelector('textarea') || document.querySelector('input[type="text"]');
  if (!ed) return 'NO_EDITOR';
  ed.focus();
  if (ed.isContentEditable) {
    ed.textContent = '1';
    ed.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertText', data: '1' }));
  } else {
    const setter = Object.getOwnPropertyDescriptor(ed.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype, 'value').set;
    setter.call(ed, '1');
    ed.dispatchEvent(new Event('input', { bubbles: true }));
  }
  return 'TYPED:' + ed.tagName + ':' + (ed.textContent || ed.value);
})()`;
const r = await send('Runtime.evaluate', { expression: expr, returnByValue: true });
console.log(JSON.stringify(r.result?.result?.value ?? r));
ws.close();
process.exit(0);
