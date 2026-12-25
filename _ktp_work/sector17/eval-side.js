(async () => {
  const g = window.__sector17;
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const log = [];
  const step = (n, dt = 0.08) => { for (let i = 0; i < n; i++) g.update(dt); };
  const pickDlg = async (idx = 0, firstWait = 200) => {
    await sleep(firstWait);
    for (let i = 0; i < 12; i++) {
      if (g.ui._dialogue) {
        try { g.ui._dlgReveal(); await sleep(20); g.ui._dialoguePick(idx); } catch (e) { log.push({ dlgErr: String(e) }); }
        await sleep(180);
        return true;
      }
      await sleep(70);
    }
    return false;
  };
  const drain = async (max = 8) => { for (let i = 0; i < max; i++) { const got = await pickDlg(0, i === 0 ? 220 : 140); if (!got) break; await sleep(160); } };
  const closeAll = async () => {
    for (let i = 0; i < 5; i++) {
      await sleep(140);
      if (g.ui._dialogue) continue;
      if (g.ui.isModalOpen()) { g.ui.closePanel(); await sleep(160); } else break;
    }
  };
  const accept = async (id) => {
    await closeAll();
    const res = g.acceptQuest(id);
    await sleep(260);
    await drain(6);
    await closeAll();
    return res;
  };
  const talk = async (npcId, idx = 0) => {
    await closeAll();
    const n = g.npcs.find((x) => x.npcId === npcId);
    if (!n) { log.push({ error: 'no npc ' + npcId }); return; }
    const spot = g.world.findFreeSpot(n.x + 0.3, n.y + 1.2, 0.4, 3) || { x: n.x, y: n.y + 1 };
    g.debugTeleport(spot.x, spot.y);
    await sleep(280);
    g.interact();
    await sleep(300);
    await drain(8);
    await closeAll();
  };
  const lootAll = async (containerId) => {
    await closeAll();
    const c = g.containers.get(containerId);
    if (!c) { log.push({ error: 'no container ' + containerId }); return false; }
    const spot = g.world.findFreeSpot(c.x + 0.9, c.y + 0.7, 0.4, 3) || { x: c.x + 0.7, y: c.y + 0.7 };
    g.debugTeleport(spot.x, spot.y);
    await sleep(300);
    g.interact();
    await sleep(280);
    if (g.ui.getModalName() !== 'loot') { log.push({ lootMiss: containerId, modal: g.ui.getModalName(), near: g.nearInteract?.label }); await closeAll(); return false; }
    g.takeAllLoot();
    await sleep(200);
    g.ui.closePanel();
    await sleep(200);
    return true;
  };
  const artifactAt = async (itemId) => {
    await closeAll();
    const a = g.artifacts.find((x) => x.itemId === itemId && !x.taken);
    if (!a) { log.push({ error: 'no artifact ' + itemId }); return false; }
    g.anomalies.forEach((an) => { an.safeUntil = 99999; });
    const spot = g.world.findFreeSpot(a.x + 0.9, a.y + 0.6, 0.4, 3) || { x: a.x + 0.8, y: a.y + 0.7 };
    g.debugTeleport(spot.x, spot.y);
    await sleep(350);
    g.interact();
    await sleep(320);
    await closeAll();
    return a.taken;
  };
  const killNear = async (x, y, wait = 600) => {
    await closeAll();
    const spot = g.world.findFreeSpot(x, y, 0.4, 4) || { x, y };
    g.debugTeleport(spot.x, spot.y);
    await sleep(wait);
    step(2);
    g.debugKillEnemies();
    await sleep(500);
    step(2);
  };
  const status = () => Object.fromEntries(Object.entries(g.state.quests).filter(([k]) => k.startsWith('side')).map(([k, v]) => [k, `${v.status}:${v.step}:${v.progress}`]));
  const done = (id) => g.state.quests[id]?.status === 'done';

  g.state.player.invuln = 99999;
  g.state.world.emission.timer = 99999;
  g.state.player.money = 5000;
  g.anomalies.forEach((an) => { an.safeUntil = 99999; });
  await sleep(300);

  // 1. side_dogs
  await accept('side_dogs');
  await killNear(72.4, 276.6, 900);
  await talk('sedoy');
  log.push({ q: 'side_dogs', done: done('side_dogs'), st: status().side_dogs });

  // 2. side_supplies
  await accept('side_supplies');
  log.push({ q: 'side_supplies', pkg: g.countItem('package_granite'), st: status().side_supplies });
  await talk('voron');
  log.push({ q: 'side_supplies', done: done('side_supplies'), pkg: g.countItem('package_granite'), st: status().side_supplies });

  // 3. side_stash + side_caravan (общий тайник лесника)
  await accept('side_stash');
  await accept('side_caravan');
  await killNear(191.4, 197.2, 900);
  const foresterLoot = await lootAll('forester_cache');
  log.push({ q: 'forester', foresterLoot, inv: g.state.inventory.filter((i) => ['stash_key', 'caravan_pda'].includes(i.id)).map((i) => i.id + 'x' + i.qty), st: { stash: status().side_stash, carav: status().side_caravan } });
  await talk('sedoy');
  log.push({ q: 'side_stash', done: done('side_stash'), st: status().side_stash });
  log.push({ q: 'side_caravan', done: done('side_caravan'), st: status().side_caravan });

  // 4. side_drone
  await accept('side_drone');
  await killNear(142.2, 210.4, 500);
  await lootAll('heli_wreck');
  await talk('shtil');
  log.push({ q: 'side_drone', done: done('side_drone'), st: status().side_drone });

  // 5. side_medicine
  await accept('side_medicine');
  for (const h of g.herbs.slice(0, 4)) { g.pickHerb(h); await sleep(80); }
  await talk('pilyulya');
  log.push({ q: 'side_medicine', done: done('side_medicine'), st: status().side_medicine });

  // 6. side_medusa
  await accept('side_medusa');
  await artifactAt('medusa');
  await talk('sedoy');
  log.push({ q: 'side_medusa', done: done('side_medusa'), st: status().side_medusa });

  // 7. side_emission
  await accept('side_emission');
  g.state.world.emission.phase = 'warning';
  g.state.world.emission.timer = 0.4;
  step(8);
  g.state.world.emission.activeLeft = 0.4;
  step(10);
  step(30);
  await talk('shtil');
  log.push({ q: 'side_emission', done: done('side_emission'), st: status().side_emission, emissions: g.state.stats.emissionsSurvived });

  // 8. side_baron и side_giant (требуют main_03)
  g.state.quests.main_03 = { status: 'done', step: 5, progress: 0 };
  await accept('side_baron');
  await killNear(102.0, 163.4, 900);
  await talk('voron');
  log.push({ q: 'side_baron', done: done('side_baron'), st: status().side_baron });
  await accept('side_giant');
  await killNear(217.4, 95.6, 1000);
  await talk('voron');
  log.push({ q: 'side_giant', done: done('side_giant'), st: status().side_giant });

  // 9. side_psi и side_ash (требуют main_04)
  g.state.quests.main_04 = { status: 'done', step: 5, progress: 0 };
  await accept('side_psi');
  await artifactAt('psyshard');
  await talk('veres');
  log.push({ q: 'side_psi', done: done('side_psi'), st: status().side_psi });
  await accept('side_ash');
  await artifactAt('fiery');
  await talk('veres');
  log.push({ q: 'side_ash', done: done('side_ash'), st: status().side_ash });

  // 10. Болт: прицеливание и подрыв аномалии.
  await closeAll();
  g.debugTeleport(75.2, 244.8);
  await sleep(350);
  g.state.player.invuln = 99999;
  const an = g.anomalies.find((a) => a.type === 'gravity');
  g.aim.angle = Math.atan2(an.y - g.state.player.y, an.x - g.state.player.x);
  g.throwBolt();
  for (let i = 0; i < 12; i++) {
    g.aim.angle = Math.atan2(an.y - g.state.player.y, an.x - g.state.player.x);
    g.update(0.08);
    await sleep(10);
  }
  log.push({ bolt: { safeFor: +(an.safeUntil - g.state.playTime).toFixed(2), bolts: g.bolts.length, pos: [g.state.player.x.toFixed(1), g.state.player.y.toFixed(1)], an: [an.x, an.y] } });

  return { log, finalStatus: status(), errors: g._errCount || 0 };
})()
