(async () => {
  const g = window.__sector17;
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const results = [];
  g.state.player.invuln = 99999;
  g.state.world.emission.timer = 99999;
  g.debugGive('bandage', 4);
  g.debugGive('cloth', 4);
  g.debugGive('scrap', 6);
  g.debugGive('parts', 4);
  g.debugGive('medherb', 4);
  g.npcs.forEach((n) => { if (n.npcId === 'sedoy') g.state.player.x = n.x; });
  const open = async (name, opts = {}, setup = null) => {
    if (g.ui.isModalOpen()) g.ui.closePanel();
    await sleep(220);
    try { if (setup) setup(); } catch (e) { results.push({ name, setupErr: String(e) }); }
    g.debugOpenPanel(name, opts);
    await sleep(650);
    const modal = g.ui.getModalName();
    const text = (document.getElementById('modal')?.innerText || '').replace(/\s+/g, ' ').slice(0, 160);
    results.push({ name, modal, textLen: text.length, text });
    if (g.ui.isModalOpen()) g.ui.closePanel();
    await sleep(200);
  };
  await open('inventory');
  await open('map');
  await open('journal');
  await open('skills');
  await open('codex');
  await open('records');
  await open('pause');
  await open('settings');
  await open('controls');
  await open('stash');
  await open('trade', { npcId: 'sedoy' }, () => { g.setTradeNpc('sedoy'); });
  await open('npc', { npcId: 'sedoy' });
  await open('mechanic', { npcId: 'shtil' });
  await open('guide', { npcId: 'provodnik' });
  await open('craft', { npcId: 'shtil' });
  await open('camp', { poiId: 'base_rubezh' }, () => { g.activeCamp = { label: 'Костёр «Рубежа»', poiId: 'base_rubezh', x: 49.5, y: 265.3 }; });
  await open('loot', { containerId: 'klesh_body' }, () => { g.activeLootId = 'klesh_body'; });
  await open('death', {}, () => { g.state.death = { cause: 'Тест', lostMoney: 10, timeAlive: 30, location: 'Рубеж' }; });
  await open('ending', {}, () => { g.endingId = 'echo'; g.state.ending = 'echo'; });
  return { results, errors: g._errCount || 0 };
})()
