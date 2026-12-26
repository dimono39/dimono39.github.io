(async () => {
  const g = window.__sector17;
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  await sleep(1200);
  g.state.world.emission.timer = 99999;
  g.state.player.invuln = 99999;
  g.state.player.hp = 100;
  g.enemies = [];
  g.debugTeleport(53.4, 260.6);
  await sleep(350);
  const key = (code, k) => window.dispatchEvent(new KeyboardEvent('keydown', { code, key: k || code, bubbles: true, cancelable: true }));
  const up = (code, k) => window.dispatchEvent(new KeyboardEvent('keyup', { code, key: k || code, bubbles: true, cancelable: true }));
  const step = (n) => { for (let i = 0; i < n; i++) g.update(0.05); };
  const out = {};
  out.defaults = {
    moveHint: document.querySelector('[data-keybind-group="move"]')?.innerText,
    reloadHint: document.querySelector('[data-keybind="reload"]')?.innerText,
    boltHint: document.querySelector('[data-keybind="bolt"]')?.innerText,
    quick: ['quickMedkit', 'quickBandage', 'quickAntirad', 'quickEnergy'].map((a) => document.querySelector(`[data-keybind="${a}"]`)?.innerText),
    prompt: document.getElementById('hud-prompt')?.innerText?.replace(/\s+/g, ' '),
  };

  // 1. interact → T: подсказка меняет клавишу.
  g.setKeybind('interact', 'KeyT');
  g.ui._syncKeybindLabels();
  await sleep(120);
  out.interact = { bind: g.getKeybind('interact'), prompt: document.getElementById('hud-prompt')?.innerText?.replace(/\s+/g, ' '), promptKey: g.ui.hud.promptKey?.textContent };
  g.setKeybind('interact', 'KeyE'); g.ui._syncKeybindLabels();

  // 2. quickBandage → Z: HUD и использование.
  g.setKeybind('quickBandage', 'KeyZ');
  g.ui._syncKeybindLabels();
  g.state.player.hp = 50; g.state.player.bleeding = 1;
  const bandBefore = g.countItem('bandage');
  key('KeyZ', 'z'); await sleep(80); up('KeyZ', 'z');
  out.bandage = { bind: g.getKeybind('quickBandage'), hudKbd: document.querySelector('[data-keybind="quickBandage"]')?.innerText, hp: g.state.player.hp, bleeding: g.state.player.bleeding, itemsBefore: bandBefore, itemsAfter: g.countItem('bandage') };
  g.resetKeybinds(); g.ui._syncKeybindLabels();

  // 3. reload → X.
  g.setKeybind('reload', 'KeyX'); g.ui._syncKeybindLabels();
  const w0 = g.getActiveWeapon(); w0.slot.mag = 4;
  key('KeyX', 'x'); await sleep(60); up('KeyX', 'x');
  const reloading = !!g.playerReload;
  step(30);
  out.reload = { bind: g.getKeybind('reload'), reloading, magBefore: 4, magAfter: g.getActiveWeapon()?.slot.mag, hudKbd: document.querySelector('[data-keybind="reload"]')?.innerText };
  g.resetKeybinds(); g.ui._syncKeybindLabels();

  // 4. fire → G (клавиатура): удерживаемая стрельба.
  g.setKeybind('fire', 'KeyG'); g.ui._syncKeybindLabels();
  const w1 = g.getActiveWeapon(); const mag0 = w1.slot.mag;
  key('KeyG', 'g'); step(12); up('KeyG', 'g'); step(2);
  out.fireKey = { bind: g.getKeybind('fire'), magBefore: mag0, magAfter: g.getActiveWeapon()?.slot.mag, heldAfter: g.isActionHeld('fire'), shots: g.state.stats.shots };
  g.resetKeybinds(); g.ui._syncKeybindLabels(); step(1);

  // 5. Огонь по умолчанию: ЛКМ по canvas.
  const c = g.canvas; const r = c.getBoundingClientRect();
  const w2 = g.getActiveWeapon(); const mag1 = w2.slot.mag;
  c.dispatchEvent(new MouseEvent('mousedown', { button: 0, bubbles: true, cancelable: true, clientX: r.left + 900, clientY: r.top + 450 }));
  step(10);
  window.dispatchEvent(new MouseEvent('mouseup', { button: 0, bubbles: true, cancelable: true }));
  step(2);
  out.fireMouse = { magBefore: mag1, magAfter: g.getActiveWeapon()?.slot.mag, heldAfter: g.isActionHeld('fire'), shots: g.state.stats.shots };

  // 6. Огонь на ПКМ + проверка, что ЛКМ больше не стреляет.
  g.setKeybind('fire', 'Mouse2'); g.ui._syncKeybindLabels();
  const w3 = g.getActiveWeapon(); const mag2 = w3.slot.mag;
  c.dispatchEvent(new MouseEvent('mousedown', { button: 0, bubbles: true, cancelable: true, clientX: r.left + 900, clientY: r.top + 450 }));
  step(6);
  window.dispatchEvent(new MouseEvent('mouseup', { button: 0, bubbles: true, cancelable: true }));
  step(1);
  const magAfterLmb = g.getActiveWeapon()?.slot.mag;
  c.dispatchEvent(new MouseEvent('mousedown', { button: 2, bubbles: true, cancelable: true, clientX: r.left + 900, clientY: r.top + 450 }));
  step(8);
  window.dispatchEvent(new MouseEvent('mouseup', { button: 2, bubbles: true, cancelable: true }));
  step(1);
  out.fireMouse2 = { bind: g.getKeybind('fire'), magBefore: mag2, magAfterLmb, magAfterRmb: g.getActiveWeapon()?.slot.mag };
  g.resetKeybinds(); g.ui._syncKeybindLabels(); step(1);

  // 7. inventory → U: открывает КПК; Esc закрывает.
  g.setKeybind('inventory', 'KeyU'); g.ui._syncKeybindLabels();
  key('KeyU', 'u'); await sleep(250); up('KeyU', 'u');
  out.pda = { bind: g.getKeybind('inventory'), modalOpen: g.ui?.isModalOpen?.(), modalName: g.ui?.modalName };
  // Escape закрывает панель (UI), а не открывает паузу поверх.
  key('Escape', 'Escape'); await sleep(300); up('Escape', 'Escape');
  out.pda.afterEsc = { modalOpen: g.ui?.isModalOpen?.(), modalName: g.ui?.modalName || null, mode: g.mode };
  g.resetKeybinds(); g.ui._syncKeybindLabels();

  // 8. Esc из игры открывает паузу.
  g.clearInput(); step(1);
  key('Escape', 'Escape'); await sleep(300); up('Escape', 'Escape');
  out.pause = { modalOpen: g.ui?.isModalOpen?.(), modalName: g.ui?.modalName };
  g.ui.closePanel(); await sleep(250);
  out.final = { rebinding: g.ui?.rebinding || null, mode: g.mode, errors: g._errCount || 0, hint: document.querySelector('[data-keybind-group="move"]')?.innerText, hp: g.state.player.hp };
  return out;
})()
