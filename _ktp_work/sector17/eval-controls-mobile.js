(async () => {
  const g = window.__sector17;
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  await sleep(1200);
  document.getElementById('btn-title-controls')?.click();
  await sleep(900);
  const body = document.querySelector('.controls-body');
  const panel = document.querySelector('[data-panel="controls"]');
  const pr = panel?.getBoundingClientRect();
  const out = { viewport: [innerWidth, innerHeight], scroll: [document.documentElement.scrollWidth, document.documentElement.scrollHeight], bodyScroll: body ? [body.scrollWidth, body.clientWidth, body.scrollHeight, body.clientHeight] : null, panel: pr ? [Math.round(pr.left), Math.round(pr.top), Math.round(pr.width), Math.round(pr.height)] : null, rows: document.querySelectorAll('[data-rebind-action]').length, cols: getComputedStyle(document.querySelector('.controls-grid') || document.body).gridTemplateColumns };
  if (location.hash === '#bottom') {
    if (body) body.scrollTop = body.scrollHeight;
    await sleep(500);
    out.scrolled = body ? body.scrollTop : 0;
    const reset = document.querySelector('[data-keybind-reset]');
    const rr = reset?.getBoundingClientRect();
    out.resetVisible = rr ? rr.top >= 0 && rr.bottom <= innerHeight : false;
    const close = document.querySelector('.controls-foot [data-close]');
    const cr = close?.getBoundingClientRect();
    out.closeVisible = cr ? cr.top >= 0 && cr.bottom <= innerHeight : false;
  }
  return out;
})()
