(async () => {
  const g = window.__sector17;
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  await sleep(1100);
  const out = { mode: g.mode, titleOpen: g.ui?.titleOpen };
  if (g.ui?.titleOpen) document.getElementById('btn-title-controls')?.click();
  else if (g.mode === 'playing') g.ui?.openPanel?.('controls');
  await sleep(900);
  const modal = document.getElementById('modal');
  out.modal = { open: g.ui?.isModalOpen?.(), name: g.ui?.modalName, scan: !!document.querySelector('.keybind-row, .keybind-list, [data-rebind-action]'), rows: document.querySelectorAll('[data-rebind-action]').length, reset: !!document.querySelector('[data-keybind-reset]'), text: (modal?.innerText || '').replace(/\s+/g, ' ').slice(0, 500) };
  out.db = { sprint: g.getKeybind('sprint'), interact: g.getKeybind('interact'), count: Object.keys(g.keybinds || {}).length };
  return out;
})()
