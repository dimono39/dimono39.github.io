(async () => {
  const g = window.__sector17;
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const key = (code, k) => window.dispatchEvent(new KeyboardEvent('keydown', { code, key: k || code, bubbles: true, cancelable: true }));
  const click = (sel) => { const el = document.querySelector(sel); if (!el) return false; el.click(); return true; };
  const out = { steps: [] };
  await sleep(1100);
  // Открываем панель «Управление» с титула.
  click('#btn-title-controls');
  await sleep(700);
  out.open = { modal: g.ui?.modalName, rows: document.querySelectorAll('[data-rebind-action]').length, reset: !!document.querySelector('[data-keybind-reset]') };
  // 1. Переназначение moveUp на ArrowUp.
  click('[data-rebind-action="moveUp"]');
  await sleep(250);
  out.step1_wait = { rebinding: g.ui?.rebinding?.action || null, cancel: !!document.querySelector('[data-rebind-cancel]'), waitText: document.querySelector('.keybind-row.is-rebinding .keybind-row__wait')?.innerText?.replace(/\s+/g, ' ') || null };
  key('ArrowUp', 'ArrowUp');
  await sleep(300);
  out.step1 = { moveUp: g.getKeybind('moveUp'), moveDown: g.getKeybind('moveDown'), rebinding: g.ui?.rebinding || null, stored: JSON.parse(localStorage.getItem('sector17.keybinds.v1') || '{}').moveUp, rowKey: document.querySelector('[data-keybind-row="moveUp"] .keybind-key')?.innerText, moveHint: document.querySelector('[data-keybind-group="move"]')?.innerText };
  // 2. Конфликт: moveDown → A (занято moveLeft). Должны поменяться местами.
  click('[data-rebind-action="moveDown"]');
  await sleep(200);
  key('KeyA', 'a');
  await sleep(300);
  out.step2 = { moveDown: g.getKeybind('moveDown'), moveLeft: g.getKeybind('moveLeft'), moveUp: g.getKeybind('moveUp'), hint: document.querySelector('[data-keybind-group="move"]')?.innerText };
  // 3. Esc отменяет захват и не закрывает панель.
  click('[data-rebind-action="moveLeft"]');
  await sleep(200);
  key('Escape', 'Escape');
  await sleep(300);
  out.step3 = { rebinding: g.ui?.rebinding || null, modal: g.ui?.modalName, modalOpen: g.ui?.isModalOpen?.(), moveLeft: g.getKeybind('moveLeft'), cancel: !!document.querySelector('[data-rebind-cancel]') };
  // 4. Захват мыши: fire → ПКМ (Mouse2).
  click('[data-rebind-action="fire"]');
  await sleep(200);
  const body = document.querySelector('.controls-intro') || document.querySelector('.controls-body');
  body.dispatchEvent(new MouseEvent('mousedown', { button: 2, bubbles: true, cancelable: true }));
  await sleep(350);
  out.step4 = { fire: g.getKeybind('fire'), melee: g.getKeybind('melee'), rebinding: g.ui?.rebinding || null, rowKey: document.querySelector('[data-keybind-row="fire"] .keybind-key')?.innerText };
  // 5. Сброс.
  click('[data-keybind-reset]');
  await sleep(400);
  out.step5 = { moveUp: g.getKeybind('moveUp'), moveDown: g.getKeybind('moveDown'), moveLeft: g.getKeybind('moveLeft'), fire: g.getKeybind('fire'), hint: document.querySelector('[data-keybind-group="move"]')?.innerText, stored: JSON.parse(localStorage.getItem('sector17.keybinds.v1') || '{}').moveUp };
  // 6. Закрыть панель.
  click('[data-close]');
  await sleep(400);
  out.closed = { modalOpen: g.ui?.isModalOpen?.(), titleOpen: g.ui?.titleOpen };
  return out;
})()
