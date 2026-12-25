// Мини-клиент Chrome DevTools Protocol для QA «Сектора 17».
// Использование: node cdp.mjs <url> <screenshot.png> <waitMs> [evalFile] [width] [height]
import fs from 'node:fs';
import path from 'node:path';

const url = process.argv[2] || 'http://127.0.0.1:8087/projects/sector-17/';
const out = process.argv[3] || '_ktp_work/sector17/cdp-shot.png';
const waitMs = Number(process.argv[4] || 4000);
const evalFile = process.argv[5] || '';
const width = Number(process.argv[6] || 1600);
const height = Number(process.argv[7] || 900);
const dpr = Number(process.env.CDP_DPR || 1);

const list = await (await fetch('http://127.0.0.1:9223/json/list')).json();
let page = list.find((t) => t.type === 'page');
if (!page) { console.error('NO PAGE', list); process.exit(1); }
const ws = new WebSocket(page.webSocketDebuggerUrl);
let id = 0;
const pending = new Map();
const errors = [];
const logs = [];
function send(method, params = {}) {
  return new Promise((resolve, reject) => {
    const mid = ++id;
    pending.set(mid, { resolve, reject });
    ws.send(JSON.stringify({ id: mid, method, params }));
  });
}
ws.addEventListener('message', (ev) => {
  let msg;
  try { msg = JSON.parse(ev.data); } catch { return; }
  if (msg.id && pending.has(msg.id)) {
    const p = pending.get(msg.id); pending.delete(msg.id);
    if (msg.error) p.reject(new Error(JSON.stringify(msg.error))); else p.resolve(msg.result);
    return;
  }
  if (msg.method === 'Runtime.exceptionThrown') {
    const ex = msg.params.exceptionDetails;
    errors.push(`EXCEPTION: ${ex.text} ${ex.exception?.description || ''} @${ex.url || ''}:${ex.lineNumber || ''}:${ex.columnNumber || ''}`);
  } else if (msg.method === 'Runtime.consoleAPICalled') {
    const text = msg.params.args.map((a) => a.value ?? a.description ?? '').join(' ');
    if (msg.params.type === 'error') errors.push('CONSOLE ERROR: ' + text);
    else logs.push(`${msg.params.type}: ${text}`);
  } else if (msg.method === 'Log.entryAdded') {
    const e = msg.params.entry;
    if (e.level === 'error') errors.push(`LOG ${e.source}: ${e.text} ${e.url || ''}`);
  }
});
await new Promise((res, rej) => { ws.addEventListener('open', res); ws.addEventListener('error', rej); });
await send('Runtime.enable');
await send('Log.enable');
await send('Page.enable');
try { await send('Network.enable'); await send('Network.setCacheDisabled', { cacheDisabled: true }); } catch {}
try { await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: dpr, mobile: width < 700 }); } catch {}
if (width < 700) {
  try { await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 }); } catch {}
  try { await send('Emulation.setEmitTouchEventsForMouse', { enabled: true, configuration: 'mobile' }); } catch {}
}
await send('Page.navigate', { url });
await new Promise((r) => setTimeout(r, waitMs));
if (evalFile) {
  const code = fs.readFileSync(evalFile, 'utf8');
  try {
    const r = await send('Runtime.evaluate', { expression: code, awaitPromise: true, returnByValue: true, userGesture: true });
    const val = r.result?.value;
    console.log('EVAL RESULT:', typeof val === 'string' ? val : JSON.stringify(val, null, 2));
    if (r.exceptionDetails) errors.push('EVAL EXCEPTION: ' + (r.exceptionDetails.exception?.description || r.exceptionDetails.text));
  } catch (e) { errors.push('EVAL FAIL: ' + e.message); }
  await new Promise((r) => setTimeout(r, 500));
}
try {
  const shot = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false });
  fs.mkdirSync(path.dirname(out), { recursive: true });
  fs.writeFileSync(out, Buffer.from(shot.data, 'base64'));
  console.log('SCREENSHOT', out);
} catch (e) { console.error('SHOT FAIL', e.message); }
console.log('LOGS:', logs.slice(-8).join(' | '));
console.log('ERRORS:', errors.length ? '\n' + errors.join('\n') : 'none');
ws.close();
process.exit(errors.length ? 2 : 0);
