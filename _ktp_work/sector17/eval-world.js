(async () => {
  const g = window.__sector17;
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const step = (n, dt = 0.1) => { for (let i = 0; i < n; i++) g.update(dt); };
  const out = {};
  g.state.world.emission.timer = 99999;
  g.state.player.invuln = 0;
  g.state.player.hp = 100;
  g.state.player.radiation = 0;
  g.anomalies.forEach((a) => { a.safeUntil = 0; a.pulseT = 0.35; });
  // К полю.
  const spot = g.world.findFreeSpot(74.2, 245.0, 0.4, 3);
  g.debugTeleport(spot.x, spot.y);
  step(6);
  out.detectorField = { ...g.getDetectorInfo(), playerPos: [spot.x, spot.y] };
  // В центр аномалии.
  g.debugTeleport(72.4, 240.8);
  g.state.player.invuln = 0;
  g.state.player.hp = 100;
  g.state.player.radiation = 0;
  const hp0 = g.state.player.hp;
  step(35);
  out.anomalyDamage = { hp0, hp: +g.state.player.hp.toFixed(1), rad: +g.state.player.radiation.toFixed(1), bleeding: g.state.player.bleeding, safe: g.anomalies.filter((a) => g.state.playTime < a.safeUntil).length };
  // Болт по аномалии.
  g.state.player.hp = 100;
  g.state.player.invuln = 0;
  g.debugTeleport(75.2, 244.8);
  step(3);
  const an = g.anomalies.find((a) => a.type === 'gravity');
  const sp = g.renderer.worldToScreen(an.x, an.y);
  g.input.mouse.x = sp.x; g.input.mouse.y = sp.y;
  g.throwBolt();
  const boltCount0 = g.bolts.length;
  step(9);
  out.bolt = { boltCount0, boltsNow: g.bolts.length, safeFor: +(an.safeUntil - g.state.playTime).toFixed(2), target: an.type };
  // Артефакт.
  const art = g.artifacts.find((a) => a.itemId === 'shard' && !a.taken);
  if (art) {
    const ap = g.world.findFreeSpot(art.x + 0.9, art.y + 0.6, 0.4, 3);
    g.debugTeleport(ap.x, ap.y);
    step(2);
    g.interact();
    out.artifact = { taken: art.taken, count: g.countItem('shard'), takenMap: Object.keys(g.state.world.takenArtifacts) };
  }
  // Выброс на открытом воздухе.
  g.debugTeleport(80, 230);
  g.state.player.invuln = 0;
  g.state.player.hp = 100;
  g.state.player.radiation = 0;
  g.state.world.emission.phase = 'warning';
  g.state.world.emission.timer = 1;
  step(12); // warning -> active
  out.emissionActive = { phase: g.state.world.emission.phase, activeLeft: +g.state.world.emission.activeLeft.toFixed(1), hp: +g.state.player.hp.toFixed(1), rad: +g.state.player.radiation.toFixed(1), sheltered: g.world.isSheltered(g.state.player.x, g.state.player.y) };
  step(22);
  out.emissionExposure = { phase: g.state.world.emission.phase, hp: +g.state.player.hp.toFixed(1), rad: +g.state.player.radiation.toFixed(1), bleeding: g.state.player.bleeding };
  // Укрытие и завершение.
  const c = g.world.campfires[0];
  const cp = g.world.findFreeSpot(c.x + 0.7, c.y + 0.7, 0.4, 3);
  g.debugTeleport(cp.x, cp.y);
  g.state.player.hp = 80;
  g.state.world.emission.activeLeft = 0.8;
  step(12);
  out.emissionAfter = { phase: g.state.world.emission.phase, sheltered: g.world.isSheltered(g.state.player.x, g.state.player.y), survived: g.state.stats.emissionsSurvived, hp: +g.state.player.hp.toFixed(1) };
  step(45);
  out.emissionEnd = { phase: g.state.world.emission.phase, timer: +g.state.world.emission.timer.toFixed(0), survived: g.state.stats.emissionsSurvived, artifactsRestored: g.artifacts.filter((a) => !a.taken).length, crystal: g.artifacts.some((a) => a.itemId === 'crystal') };
  // Респавн артефактов после Выброса.
  out.after = { takenMap: Object.keys(g.state.world.takenArtifacts).length, codex: g.state.codexUnlocked.includes('emission') };
  return { out, errors: g._errCount || 0 };
})()
