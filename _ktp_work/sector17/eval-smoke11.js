(async () => {
  const g = window.__sector17;
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  await sleep(1200);
  g.state.world.emission.timer = 99999; g.state.player.invuln = 99999; g.enemies = [];
  const base = g.world.findFreeSpot(64, 272, 0.45, 8);
  g.debugTeleport(base.x, base.y);
  const key = (code, k) => document.body.dispatchEvent(new KeyboardEvent('keydown', { code, key: k || code, bubbles: true, cancelable: true }));
  const up = (code, k) => document.body.dispatchEvent(new KeyboardEvent('keyup', { code, key: k || code, bubbles: true, cancelable: true }));
  const step = (n) => { for (let i = 0; i < n; i++) g.update(0.05); };
  const out = { mode: g.mode, keybinds: Object.keys(g.keybinds || {}).length, hint: document.querySelector('[data-keybind-group="move"]')?.innerText };
  // W + Shift: вверх и спринт.
  g.clearInput(); g.state.player.x = base.x; g.state.player.y = base.y; g.state.player.stamina = 100;
  const x0 = g.state.player.x, y0 = g.state.player.y;
  key('ShiftLeft', 'Shift'); key('KeyW', 'w'); step(6); up('KeyW', 'w'); up('ShiftLeft', 'Shift');
  const dx = g.state.player.x - x0, dy = g.state.player.y - y0;
  out.sprintW = { screenDx: +(dx - dy).toFixed(2), screenDy: +(dx + dy).toFixed(2), dist: +Math.hypot(dx, dy).toFixed(2), stamina: +g.state.player.stamina.toFixed(1) };
  g.clearInput();
  // D: вправо по экрану.
  g.state.player.x = base.x; g.state.player.y = base.y;
  const x1 = g.state.player.x, y1 = g.state.player.y;
  key('KeyD', 'd'); step(6); up('KeyD', 'd');
  const dx2 = g.state.player.x - x1, dy2 = g.state.player.y - y1;
  out.D = { screenDx: +(dx2 - dy2).toFixed(2), screenDy: +(dx2 + dy2).toFixed(2) };
  g.clearInput();
  // ЛКМ: выстрел.
  const c = g.canvas; const r = c.getBoundingClientRect(); const w = g.getActiveWeapon(); const m0 = w.slot.mag;
  c.dispatchEvent(new MouseEvent('mousedown', { button: 0, bubbles: true, cancelable: true, clientX: r.left + 900, clientY: r.top + 450 }));
  step(8);
  window.dispatchEvent(new MouseEvent('mouseup', { button: 0, bubbles: true, cancelable: true }));
  step(1);
  out.fire = { magBefore: m0, magAfter: g.getActiveWeapon()?.slot.mag };
  // Пауза и «Управление» (Escape на body, как в реальном браузере).
  g.clearInput(); key('Escape', 'Escape'); await sleep(350); up('Escape', 'Escape');
  out.pause = { modal: g.ui?.modalName || null };
  document.querySelector('[data-menu-action="controls"]')?.click(); await sleep(450);
  out.controls = { modal: g.ui?.modalName || null, rows: document.querySelectorAll('[data-rebind-action]').length };
  document.querySelector('[data-close]')?.click(); await sleep(400);
  out.back = { modal: g.ui?.modalName || null };
  key('Escape', 'Escape'); await sleep(350); up('Escape', 'Escape');
  out.resumed = { modal: g.ui?.modalName || null, open: g.ui?.isModalOpen?.(), mode: g.mode, errors: g._errCount || 0 };
  return out;
})()
