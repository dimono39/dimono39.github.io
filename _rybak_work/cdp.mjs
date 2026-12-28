import fs from 'node:fs';

export async function connect() {
  const list = await fetch('http://127.0.0.1:9223/json/list').then(r => r.json());
  const page = list.find(t => t.type === 'page');
  if (!page) throw new Error('No page target');
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => { ws.addEventListener('open', resolve); ws.addEventListener('error', reject); });
  let seq = 0;
  const pending = new Map();
  const events = [];
  const logs = [];
  const errors = [];
  ws.addEventListener('message', ev => {
    const m = JSON.parse(ev.data);
    if (m.id && pending.has(m.id)) {
      const { resolve, reject } = pending.get(m.id);
      pending.delete(m.id);
      if (m.error) reject(new Error(JSON.stringify(m.error)));
      else resolve(m.result);
      return;
    }
    events.push(m);
    if (m.method === 'Runtime.consoleAPICalled') {
      const txt = (m.params.args || []).map(a => a.value !== undefined ? String(a.value) : (a.description || a.type)).join(' ');
      logs.push({ type: m.params.type, text: txt });
    }
    if (m.method === 'Runtime.exceptionThrown') {
      const d = m.params.exceptionDetails;
      errors.push({ type: 'exception', text: d.text + ' ' + (d.exception?.description || ''), url: d.url, line: d.lineNumber });
    }
    if (m.method === 'Log.entryAdded') {
      const e = m.params.entry;
      if (e.level === 'error') errors.push({ type: 'log', text: e.text, url: e.url });
    }
  });
  function send(method, params = {}) {
    return new Promise((resolve, reject) => {
      const id = ++seq;
      pending.set(id, { resolve, reject });
      ws.send(JSON.stringify({ id, method, params }));
    });
  }
  await send('Page.enable');
  await send('Runtime.enable');
  await send('Log.enable');
  await send('Network.enable').catch(() => {});
  const cdp = {
    send, events, logs, errors,
    async eval(expression) {
      const res = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true, userGesture: true });
      if (res.exceptionDetails) {
        const d = res.exceptionDetails;
        throw new Error('EVAL ERROR: ' + d.text + ' ' + (d.exception?.description || ''));
      }
      return res.result?.value;
    },
    async setViewport(width, height, { mobile = false, scale = 1 } = {}) {
      await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: scale, mobile, screenWidth: width, screenHeight: height });
      await send('Emulation.setTouchEmulationEnabled', { enabled: mobile });
    },
    async goto(url, wait = 1400) {
      logs.length = 0; errors.length = 0;
      await send('Page.navigate', { url });
      await new Promise(r => setTimeout(r, wait));
      return cdp.eval('document.readyState');
    },
    async reload(wait = 1400) {
      await send('Page.reload', { ignoreCache: true });
      await new Promise(r => setTimeout(r, wait));
    },
    async shot(path, { fullPage = false } = {}) {
      let params = { format: 'png', fromSurface: true, captureBeyondViewport: fullPage };
      if (fullPage) {
        const metrics = await send('Page.getLayoutMetrics');
        const cs = metrics.cssContentSize || metrics.contentSize;
        await send('Emulation.setDeviceMetricsOverride', { width: Math.ceil(cs.width), height: Math.min(Math.ceil(cs.height), 16000), deviceScaleFactor: 1, mobile: false });
        await new Promise(r => setTimeout(r, 400));
      }
      const res = await send('Page.captureScreenshot', params);
      fs.writeFileSync(path, Buffer.from(res.data, 'base64'));
      return path;
    },
    async close() { ws.close(); }
  };
  return cdp;
}

export async function wait(ms) { return new Promise(r => setTimeout(r, ms)); }
