(async () => {
  const g = window.__sector17;
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  await sleep(1200);
  g.state.world.emission.timer = 99999;
  g.state.player.invuln = 99999;
  g.enemies = [];
  const base = g.world.findFreeSpot(64, 272, 0.45, 8);
  g.debugTeleport(base.x, base.y);
  const press = (code, key) => document.body.dispatchEvent(new KeyboardEvent('keydown', { code, key: key || code, bubbles: true, cancelable: true }));
  const release = (code, key) => document.body.dispatchEvent(new KeyboardEvent('keyup', { code, key: key || code, bubbles: true, cancelable: true }));
  const out = {
    loaded: { moveUp: g.getKeybind('moveUp'), quickBandage: g.getKeybind('quickBandage'), dodge: g.getKeybind('dodge') },
    hint: document.querySelector('[data-keybind-group="move"]')?.innerText,
    quickBandageHud: document.querySelector('[data-keybind="quickBandage"]')?.innerText,
  };
  // W больше не должен двигать вверх (moveUp = ArrowUp).
  g.clearInput(); g.state.player.x = base.x; g.state.player.y = base.y; g.state.player.stamina = 100;
  press('KeyW', 'w'); for (let i = 0; i < 5; i++) g.update(0.05); release('KeyW', 'w');
  out.wMove = +Math.hypot(g.state.player.x - base.x, g.state.player.y - base.y).toFixed(2);
  // ArrowUp двигает вверх.
  g.clearInput(); g.state.player.x = base.x; g.state.player.y = base.y;
  const x0 = g.state.player.x, y0 = g.state.player.y;
  press('ArrowUp', 'ArrowUp'); for (let i = 0; i < 5; i++) g.update(0.05); release('ArrowUp', 'ArrowUp');
  const dx = g.state.player.x - x0, dy = g.state.player.y - y0;
  out.arrowMove = { screenDx: +(dx - dy).toFixed(2), screenDy: +(dx + dy).toFixed(2), dist: +Math.hypot(dx, dy).toFixed(2) };
  g.clearInput();
  // Сброс — и проверяем возврат дефолтов.
  g.resetKeybinds(); g.ui._syncKeybindLabels();
  await sleep(120);
  out.afterReset = { moveUp: g.getKeybind('moveUp'), quickBandage: g.getKeybind('quickBandage'), stored: JSON.parse(localStorage.getItem('sector17.keybinds.v1') || '{}').moveUp, hint: document.querySelector('[data-keybind-group="move"]')?.innerText };
  return out;
})()
