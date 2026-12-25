(async () => {
  const g = window.__sector17;
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const log = [];
  const snap = (tag, extra = {}) => {
    log.push({ tag, quests: Object.fromEntries(Object.entries(g.state.quests).map(([k, v]) => [k, `${v.status}:${v.step}:${v.progress}`])), tracked: g.state.trackedQuest, money: g.state.player.money, lvl: g.state.player.level, hp: Math.round(g.state.player.hp), ending: g.state.ending, modal: g.ui.getModalName(), ...extra });
  };
  const pickDlg = async (idx = 0, firstWait = 450) => {
    await sleep(firstWait);
    for (let i = 0; i < 10; i++) {
      if (g.ui._dialogue) {
        try { g.ui._dlgReveal(); await sleep(35); g.ui._dialoguePick(idx); } catch (e) { log.push({ dlgErr: String(e) }); }
        await sleep(280);
        return true;
      }
      await sleep(90);
    }
    return false;
  };
  const drain = async (max = 8) => {
    for (let i = 0; i < max; i++) {
      const got = await pickDlg(0, i === 0 ? 450 : 260);
      if (!got) break;
      await sleep(240);
    }
  };
  const closeAll = async () => {
    for (let i = 0; i < 6; i++) {
      await sleep(180);
      if (g.ui._dialogue) continue;
      if (g.ui.isModalOpen()) { g.ui.closePanel(); await sleep(220); }
      else break;
    }
  };
  const teleport = async (x, y, wait = 600) => {
    await closeAll();
    const spot = g.world.findFreeSpot(x, y, 0.4, 4) || { x, y };
    g.debugTeleport(spot.x, spot.y);
    await sleep(wait);
  };
  const talk = async (x, y) => {
    await teleport(x, y, 650);
    await closeAll();
    g.interact();
    await sleep(500);
    await drain(8);
    await closeAll();
  };
  const loot = async (id) => {
    await closeAll();
    const c = g.containers.get(id);
    if (!c) { log.push({ error: 'no container ' + id }); return; }
    const spot = g.world.findFreeSpot(c.x + 1.0, c.y + 0.8, 0.4, 3) || { x: c.x + 0.8, y: c.y + 0.8 };
    g.debugTeleport(spot.x, spot.y);
    await sleep(750);
    g.interact();
    await sleep(500);
    const modal = g.ui.getModalName();
    if (modal === 'loot') {
      g.takeAllLoot();
      await sleep(350);
      g.ui.closePanel();
      await sleep(300);
    } else {
      log.push({ lootModal: modal, id, near: g.nearInteract?.label || null });
      await closeAll();
    }
  };
  const artifactAt = async (itemId) => {
    await closeAll();
    const a = g.artifacts.find((x) => x.itemId === itemId && !x.taken);
    if (!a) { log.push({ error: 'no artifact ' + itemId }); return; }
    g.anomalies.forEach((an) => { an.safeUntil = 99999; });
    const spot = g.world.findFreeSpot(a.x + 1.1, a.y + 0.7, 0.4, 3) || { x: a.x + 0.9, y: a.y + 0.9 };
    g.debugTeleport(spot.x, spot.y);
    await sleep(700);
    g.interact();
    await sleep(600);
    await closeAll();
  };
  const interactAt = async (x, y, idx = 0) => {
    await teleport(x, y, 750);
    await closeAll();
    const near = g.nearInteract;
    g.interact();
    await sleep(550);
    const got = await pickDlg(idx, 500);
    await sleep(450);
    const modal = g.ui.getModalName();
    log.push({ interactAt: [x, y], near: near?.label || null, gotDialog: got, modal });
    await closeAll();
    return got;
  };

  g.state.player.invuln = 99999;
  g.state.player.money = 5000;
  g.state.world.emission.timer = 99999;
  g.anomalies.forEach((an) => { an.safeUntil = 99999; });
  await sleep(500);
  snap('start');

  // 1. main_01
  await talk(46.4, 260.2);
  snap('sedoy intro', { step: g.state.quests.main_01?.step });
  await teleport(73.2, 241.4, 950);
  await sleep(500);
  snap('at green scar', { step: g.state.quests.main_01?.step });
  await artifactAt('shard');
  snap('after shard', { step: g.state.quests.main_01?.step, shard: g.countItem('shard') });
  await talk(46.4, 260.2);
  snap('after main_01', { step: g.state.quests.main_02?.step, active: Object.keys(g.state.quests) });

  // 2. main_02
  await loot('klesh_body');
  snap('after pda', { step: g.state.quests.main_02?.step, pda: g.countItem('pda_klesh') });
  await talk(46.4, 260.2);
  snap('after main_02', { step: g.state.quests.main_03?.step });

  // 3. main_03
  await interactAt(168.2, 178.0, 0);
  await sleep(1000);
  snap('after console', { step: g.state.quests.main_03?.step, enemies: g.enemies.filter((e) => !e.dead).map((e) => e.id) });
  g.debugKillEnemies();
  await sleep(1100);
  snap('after wave', { step: g.state.quests.main_03?.step, progress: g.state.quests.main_03?.progress });
  await talk(220.0, 162.4);
  snap('after main_03', { step: g.state.quests.main_04?.step });

  // 4. main_04
  await interactAt(229.4, 146.4, 0);
  snap('after school', { step: g.state.quests.main_04?.step, frag: g.countItem('echo_fragment') });
  await interactAt(234.2, 160.2, 0);
  snap('after hospital', { step: g.state.quests.main_04?.step, frag: g.countItem('echo_fragment') });
  await interactAt(217.8, 149.0, 0);
  snap('after house_comm', { step: g.state.quests.main_04?.step, frag: g.countItem('echo_fragment') });
  await talk(220.0, 162.4);
  snap('after main_04', { step: g.state.quests.main_05?.step });

  // 5. main_05
  await talk(80.2, 92.6);
  snap('after voron', { step: g.state.quests.main_05?.step, key: g.countItem('key_order') });
  await teleport(102.0, 163.6, 900);
  await sleep(1100);
  snap('at voshod', { step: g.state.quests.main_05?.step, enemies: g.enemies.filter((e) => !e.dead).map((e) => e.id) });
  g.debugKillEnemies();
  await sleep(1200);
  snap('after baron', { step: g.state.quests.main_05?.step, killed: g.state.world.killedBosses, key: g.countItem('key_syndicate') });
  await talk(220.0, 162.4);
  snap('after veres2', { step: g.state.quests.main_05?.step, key: g.countItem('key_institute') });
  await teleport(158.2, 68.2, 950);
  await sleep(900);
  snap('at helios', { step: g.state.quests.main_05?.step, m6: g.state.quests.main_06?.step, active: Object.keys(g.state.quests).filter((k) => g.state.quests[k].status === 'active') });
  await interactAt(158.0, 66.0, 0);
  await sleep(1400);
  snap('after helios console', { step: g.state.quests.main_06?.step, boss: g.activeBoss?.id, enemies: g.enemies.filter((e) => !e.dead).map((e) => e.id) });
  g.debugKillEnemies();
  await sleep(1300);
  snap('after boss', { step: g.state.quests.main_06?.step, ending: g.state.ending, mode: g.mode, dlg: !!g.ui._dialogue });
  const gotEnding = await pickDlg(2, 700);
  await sleep(1700);
  snap('post choice', { gotEnding, ending: g.state.ending, mode: g.mode, modal: g.ui.getModalName() });

  return { log, endingTitle: g.getEndingInfo().title, ending: g.getEndingInfo().ending, errors: g._errCount || 0 };
})()
