(async () => {
  const g = window.__sector17;
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  await sleep(1000);
  g.resetKeybinds();
  const a = g.setKeybind('moveUp', 'ArrowUp');
  const b = g.setKeybind('quickBandage', 'KeyZ');
  const bad1 = g.setKeybind('dodge', 'Escape');
  const bad2 = g.setKeybind('dodge', 'F13');
  g.ui._syncKeybindLabels();
  await sleep(150);
  return {
    a: { ok: a.ok, msg: a.message }, b: { ok: b.ok, msg: b.message },
    badEsc: { ok: bad1.ok, msg: bad1.message }, badF13: { ok: bad2.ok, msg: bad2.message },
    stored: JSON.parse(localStorage.getItem('sector17.keybinds.v1') || '{}'),
    hint: document.querySelector('[data-keybind-group="move"]')?.innerText,
    quickBandage: document.querySelector('[data-keybind="quickBandage"]')?.innerText,
  };
})()
