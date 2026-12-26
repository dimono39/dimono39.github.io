(async () => {
  const g = window.__sector17;
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const key = (code, k) => document.body.dispatchEvent(new KeyboardEvent('keydown', { code, key: k || code, bubbles: true, cancelable: true }));
  const click = (sel) => { const el = document.querySelector(sel); if (!el) return false; el.click(); return true; };
  await sleep(1200);
  g.state.world.emission.timer = 99999; g.state.player.invuln = 99999;
  g.resetKeybinds(); g.ui._syncKeybindLabels();
  const out = {};
  // Пауза через Esc (событие на body, как в реальном браузере).
  g.clearInput(); key('Escape', 'Escape'); await sleep(350);
  out.pause = { modal: g.ui?.modalName, open: g.ui?.isModalOpen?.() };
  // Пауза → Управление.
  click('[data-menu-action="controls"]'); await sleep(450);
  out.fromPause = { modal: g.ui?.modalName, rows: document.querySelectorAll('[data-rebind-action]').length, stack: (g.ui?._panelStack || []).map((x) => x.name) };
  // Переназначение прямо из паузы: moveRight → KeyL.
  click('[data-rebind-action="moveRight"]'); await sleep(200);
  key('KeyL', 'l'); await sleep(350);
  out.rebindFromPause = { moveRight: g.getKeybind('moveRight'), modal: g.ui?.modalName, rowKey: document.querySelector('[data-keybind-row="moveRight"] .keybind-key')?.innerText, toast: (document.querySelector('.toast__text')?.innerText || '').slice(0, 80) };
  // «Понятно» возвращает в паузу (стек).
  click('[data-close]'); await sleep(400);
  out.backToPause = { modal: g.ui?.modalName, open: g.ui?.isModalOpen?.() };
  // Закрываем паузу.
  key('Escape', 'Escape'); await sleep(350);
  out.resumed = { modal: g.ui?.modalName || null, open: g.ui?.isModalOpen?.(), mode: g.mode };
  // Пауза → Настройки → Управление.
  g.clearInput(); key('Escape', 'Escape'); await sleep(350);
  click('[data-menu-action="settings"]'); await sleep(400);
  out.settings = { modal: g.ui?.modalName };
  click('[data-open-controls]'); await sleep(450);
  out.fromSettings = { modal: g.ui?.modalName, stack: (g.ui?._panelStack || []).map((x) => x.name) };
  click('[data-close]'); await sleep(400);
  out.backToSettings = { modal: g.ui?.modalName };
  // Закрываем настройки и паузу.
  key('Escape', 'Escape'); await sleep(300); key('Escape', 'Escape'); await sleep(350);
  out.final = { modal: g.ui?.modalName || null, open: g.ui?.isModalOpen?.(), mode: g.mode, errors: g._errCount || 0, moveRight: g.getKeybind('moveRight') };
  g.resetKeybinds(); g.ui._syncKeybindLabels();
  return out;
})()
