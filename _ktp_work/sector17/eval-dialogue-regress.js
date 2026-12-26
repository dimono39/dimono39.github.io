(async () => {
  const g = window.__sector17;
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const key = (code, k) => document.body.dispatchEvent(new KeyboardEvent('keydown', { code, key: k || code, bubbles: true, cancelable: true }));
  const up = (code, k) => document.body.dispatchEvent(new KeyboardEvent('keyup', { code, key: k || code, bubbles: true, cancelable: true }));
  await sleep(1200);
  g.state.world.emission.timer = 99999; g.state.player.invuln = 99999; g.enemies = [];
  g.resetKeybinds(); g.ui._syncKeybindLabels();
  const out = {};
  const toSedoy = () => { const s = g.world.findFreeSpot(47.6, 260.4, 0.4, 3); g.debugTeleport(s.x, s.y); };
  const toShtil = () => { const s = g.world.findFreeSpot(52.9, 260.0, 0.4, 3); g.debugTeleport(s.x, s.y); };
  toSedoy(); await sleep(700);
  out.prompt = document.getElementById('hud-prompt')?.innerText?.replace(/\s+/g, ' ');
  // E → диалог с Седым.
  key('KeyE', 'e'); await sleep(650); up('KeyE', 'e');
  out.dialogue = { open: g.ui?.dialogueOpen, modal: g.ui?.modalName || null, text: (document.getElementById('dialogue')?.innerText || '').replace(/\s+/g, ' ').slice(0, 160) };
  // Пока диалог открыт, бинт по клавише не расходуется.
  const bandBefore = g.countItem('bandage');
  key('KeyZ', 'z'); await sleep(150); up('KeyZ', 'z');
  out.blockedQuick = { bandBefore, bandAfter: g.countItem('bandage'), dialogueOpen: g.ui?.dialogueOpen };
  // Проходим диалог: Enter/1, пока не закроется.
  for (let i = 0; i < 14 && g.ui?.dialogueOpen; i++) {
    key('Enter', 'Enter'); await sleep(260); up('Enter', 'Enter');
    if (g.ui?.dialogueOpen && i === 2) { key('Digit1', '1'); await sleep(240); up('Digit1', '1'); }
  }
  out.afterDialogue = { open: g.ui?.dialogueOpen, modal: g.ui?.isModalOpen?.(), modalName: g.ui?.modalName || null, mode: g.mode, quest: g.state.quests.main_01 ? { status: g.state.quests.main_01.status, step: g.state.quests.main_01.step } : null };
  if (g.ui?.isModalOpen?.()) { g.ui.closePanel(); await sleep(350); }

  // Ребиндим взаимодействие на T и проверяем на Штиле (панель NPC).
  g.setKeybind('interact', 'KeyT'); g.ui._syncKeybindLabels();
  toShtil(); await sleep(650);
  out.promptT = document.getElementById('hud-prompt')?.innerText?.replace(/\s+/g, ' ');
  key('KeyT', 't'); await sleep(550); up('KeyT', 't');
  out.byT = { modalOpen: g.ui?.isModalOpen?.(), modal: g.ui?.modalName || null, dialogue: g.ui?.dialogueOpen };
  if (g.ui?.isModalOpen?.()) { g.ui.closePanel(); await sleep(350); }
  // E теперь свободен и не должен открывать панель.
  toShtil(); await sleep(500);
  key('KeyE', 'e'); await sleep(450); up('KeyE', 'e');
  out.oldE = { modalOpen: g.ui?.isModalOpen?.(), modal: g.ui?.modalName || null };
  if (g.ui?.isModalOpen?.()) { g.ui.closePanel(); await sleep(300); }
  g.resetKeybinds(); g.ui._syncKeybindLabels();
  // Снова E — панель NPC открывается.
  toShtil(); await sleep(550);
  key('KeyE', 'e'); await sleep(500); up('KeyE', 'e');
  out.afterResetE = { modalOpen: g.ui?.isModalOpen?.(), modal: g.ui?.modalName || null };
  if (g.ui?.isModalOpen?.()) g.ui.closePanel();
  out.final = { errors: g._errCount || 0, mode: g.mode, bandage: g.countItem('bandage'), interact: g.getKeybind('interact') };
  return out;
})()
