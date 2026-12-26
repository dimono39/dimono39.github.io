(async () => {
  const g = window.__sector17;
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const key = (code, k) => document.body.dispatchEvent(new KeyboardEvent('keydown', { code, key: k || code, bubbles: true, cancelable: true }));
  const up = (code, k) => document.body.dispatchEvent(new KeyboardEvent('keyup', { code, key: k || code, bubbles: true, cancelable: true }));
  await sleep(1200);
  g.state.world.emission.timer = 99999; g.state.player.invuln = 99999; g.enemies = [];
  g.resetKeybinds();
  const s = g.world.findFreeSpot(47.6, 260.4, 0.4, 3);
  g.debugTeleport(s.x, s.y);
  await sleep(500);
  const a = g.setKeybind('interact', 'Space');
  const b = g.setKeybind('quickBandage', 'ArrowUp');
  g.ui._syncKeybindLabels();
  await sleep(700);
  const out = {
    a: a.message, b: b.message,
    dodge: g.getKeybind('dodge'), interact: g.getKeybind('interact'),
    prompt: document.getElementById('hud-prompt')?.innerText?.replace(/\s+/g, ' '),
    promptKey: g.ui.hud.promptKey?.textContent, promptKeyClass: g.ui.hud.promptKey?.className,
    quickKbd: document.querySelector('[data-keybind="quickBandage"]')?.innerText,
    quickKbdClass: document.querySelector('[data-keybind="quickBandage"]')?.className,
    bleedKbd: document.querySelector('.bleed-chip__hint kbd')?.innerText,
    hint: document.querySelector('[data-keybind-group="move"]')?.innerText,
  };
  // Space теперь открывает диалог, а E — рывок.
  const st0 = g.state.player.stamina;
  key('KeyE', 'e'); await sleep(250); up('KeyE', 'e');
  out.dodgeByE = { dodgeT: +g.dodgeT.toFixed(2), staminaDelta: +(g.state.player.stamina - st0).toFixed(1), dialogue: g.ui?.dialogueOpen };
  await sleep(900);
  key('Space', ' '); await sleep(500); up('Space', ' ');
  out.dialogueBySpace = { open: g.ui?.dialogueOpen, text: (document.getElementById('dialogue')?.innerText || '').replace(/\s+/g, ' ').slice(0, 90) };
  key('Escape', 'Escape'); await sleep(400); up('Escape', 'Escape');
  if (g.ui?.isModalOpen?.()) { g.ui.closePanel(); await sleep(300); }
  g.resetKeybinds(); g.ui._syncKeybindLabels(); await sleep(200);
  out.afterResetPrompt = document.getElementById('hud-prompt')?.innerText?.replace(/\s+/g, ' ');
  return out;
})()
