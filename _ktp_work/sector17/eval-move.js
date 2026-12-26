(async () => {
  const g = window.__sector17;
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  await sleep(1100);
  g.state.world.emission.timer = 99999;
  g.state.player.invuln = 99999;
  g.state.player.hp = 100;
  g.enemies = [];
  const press = (code, key) => window.dispatchEvent(new KeyboardEvent('keydown', { code, key: key || '', bubbles: true, cancelable: true }));
  const release = (code, key) => window.dispatchEvent(new KeyboardEvent('keyup', { code, key: key || '', bubbles: true, cancelable: true }));
  const step = (n) => { for (let i = 0; i < n; i++) g.update(0.05); };
  const proj = (dx, dy) => ({ x: +(dx - dy).toFixed(2), y: +(dx + dy).toFixed(2) });
  const candidates = [[64, 272], [70, 285], [85, 300], [100, 290], [73, 272], [160, 280], [120, 280], [200, 270], [60, 250], [150, 245]];
  let base = null;
  for (const [cx, cy] of candidates) {
    const s = g.world.findFreeSpot(cx, cy, 0.45, 8);
    if (!s) continue;
    const ok = [[0, -1], [1, 0], [-1, 0], [0, 1]].every(([sx, sy]) => {
      const wx = sx / 64 + sy / 32, wy = sy / 32 - sx / 64;
      const l = Math.hypot(wx, wy);
      return !g.world.segmentBlocked(s.x, s.y, s.x + (wx / l) * 2.2, s.y + (wy / l) * 2.2);
    });
    if (ok) { base = s; break; }
  }
  if (!base) base = g.world.findFreeSpot(64, 272, 0.45, 8);
  const results = {};
  const test = (label, codes, shift, steps = 6) => {
    g.clearInput();
    g.state.player.x = base.x; g.state.player.y = base.y;
    g.state.player.stamina = 100;
    const x0 = g.state.player.x, y0 = g.state.player.y;
    if (shift) press('ShiftLeft', 'Shift');
    for (const c of codes) press(c, '');
    step(steps);
    const during = { keys: [...g.input.keys], held: g.isActionHeld('sprint'), sprinting: g.input.sprinting, stamina: +g.state.player.stamina.toFixed(1) };
    for (const c of codes) release(c, '');
    if (shift) release('ShiftLeft', 'Shift');
    const dx = g.state.player.x - x0, dy = g.state.player.y - y0;
    const p = proj(dx, dy);
    results[label] = { worldDx: +dx.toFixed(2), worldDy: +dy.toFixed(2), screenDx: p.x, screenDy: p.y, dist: +Math.hypot(dx, dy).toFixed(2), stamina: +g.state.player.stamina.toFixed(1), moving: g.input.moving, sprinting: g.input.sprinting, during };
    g.clearInput();
  };
  g.debugTeleport(base.x, base.y);
  results.base = { x: +base.x.toFixed(2), y: +base.y.toFixed(2) };
  test('W', ['KeyW']);
  test('S', ['KeyS']);
  test('A', ['KeyA']);
  test('D', ['KeyD']);
  test('W+D', ['KeyW', 'KeyD']);
  test('W+A', ['KeyW', 'KeyA']);
  test('ArrowUp', ['ArrowUp']);
  test('Shift+W (sprint)', ['KeyW'], true);
  g.state.player.x = base.x; g.state.player.y = base.y; g.clearInput();
  // Рывок при зажатом W: должен уйти строго вверх по экрану.
  press('KeyW', 'w');
  const bx = g.state.player.x, by = g.state.player.y;
  press('Space', ' ');
  step(5);
  release('Space', ' '); release('KeyW', 'w');
  const ddx = g.state.player.x - bx, ddy = g.state.player.y - by;
  results.dodgeW = { worldDx: +ddx.toFixed(2), worldDy: +ddy.toFixed(2), screenDx: +(ddx - ddy).toFixed(2), screenDy: +(ddx + ddy).toFixed(2), dodgeT: +g.dodgeT.toFixed(2), stamina: +g.state.player.stamina.toFixed(1) };
  g.clearInput();
  // Touch-стик: экранное «вверх» → строго вверх по экрану.
  g.state.player.x = base.x; g.state.player.y = base.y;
  g.input.touch.active = true; g.input.touch.moveX = 0; g.input.touch.moveY = -1; g.input.touch.aimX = 0; g.input.touch.aimY = 0; g.input.touch.firing = false;
  const tx = g.state.player.x, ty = g.state.player.y;
  step(6);
  g.input.touch.active = false; g.input.touch.moveX = 0; g.input.touch.moveY = 0;
  const tdx = g.state.player.x - tx, tdy = g.state.player.y - ty;
  results.touchUp = { worldDx: +tdx.toFixed(2), worldDy: +tdy.toFixed(2), screenDx: +(tdx - tdy).toFixed(2), screenDy: +(tdx + tdy).toFixed(2) };
  g.clearInput();
  // Клавиша перемещения, переназначенная на стрелку: алиас не должен ломать.
  const prev = g.getKeybind('moveUp');
  const sw = g.setKeybind('moveUp', 'ArrowUp');
  g.clearInput();
  g.state.player.x = base.x; g.state.player.y = base.y;
  press('ArrowUp', 'ArrowUp');
  const ax = g.state.player.x, ay = g.state.player.y;
  step(6);
  release('ArrowUp', 'ArrowUp');
  const adx = g.state.player.x - ax, ady = g.state.player.y - ay;
  results.arrowBoundToMoveUp = { swap: sw.message, screenDx: +(adx - ady).toFixed(2), screenDy: +(adx + ady).toFixed(2) };
  g.setKeybind('moveUp', prev);
  g.clearInput();
  // Стрелка, занятая другим действием: алиас отключается.
  const sw2 = g.setKeybind('reload', 'ArrowUp');
  g.clearInput();
  g.state.player.x = base.x; g.state.player.y = base.y;
  press('ArrowUp', 'ArrowUp');
  const rx = g.state.player.x, ry = g.state.player.y;
  step(4);
  release('ArrowUp', 'ArrowUp');
  results.arrowBoundToReload = { swap: sw2.message, worldMoved: +Math.hypot(g.state.player.x - rx, g.state.player.y - ry).toFixed(2) };
  g.resetKeybinds();
  g.clearInput();
  g.state.player.x = base.x; g.state.player.y = base.y;
  return results;
})()
