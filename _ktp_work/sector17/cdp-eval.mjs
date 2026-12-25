import fs from 'node:fs';
const evalFile = process.argv[2];
const list = await (await fetch('http://127.0.0.1:9223/json/list')).json();
const page = list.find((t) => t.type === 'page');
if (!page) { console.error('NO PAGE'); process.exit(1); }
const ws = new WebSocket(page.webSocketDebuggerUrl);
let id = 0; const pending = new Map();
function send(method, params = {}) { return new Promise((res, rej) => { const mid = ++id; pending.set(mid, { res, rej }); ws.send(JSON.stringify({ id: mid, method, params })); }); }
ws.addEventListener('message', (ev) => { const m = JSON.parse(ev.data); if (m.id && pending.has(m.id)) { const p = pending.get(m.id); pending.delete(m.id); if (m.error) p.rej(new Error(JSON.stringify(m.error))); else p.res(m.result); } });
await new Promise((r) => ws.addEventListener('open', r));
const code = fs.readFileSync(evalFile, 'utf8');
const r = await send('Runtime.evaluate', { expression: code, awaitPromise: true, returnByValue: true });
console.log(typeof r.result?.value === 'string' ? r.result.value : JSON.stringify(r.result?.value, null, 2));
if (r.exceptionDetails) console.error('EXCEPTION', r.exceptionDetails.exception?.description || r.exceptionDetails.text);
ws.close(); process.exit(0);
