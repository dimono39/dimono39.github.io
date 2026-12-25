(async () => {
  const g = window.__sector17;
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const step = (n, dt = 0.05) => { for (let i = 0; i < n; i++) g.update(dt); };
  const out = {};
  g.state.world.emission.timer = 99999;
  g.state.player.invuln = 99999;
  g.state.player.hp = 1000;
  g.anomalies.forEach((a) => { a.safeUntil = 99999; });
  g.debugTeleport(158, 72);
  await sleep(500);
  g.enemies = [];
  g.triggeredGroups.add('helios_guard');
  g.spawnEchoBoss();
  const boss = g.enemies.find((e) => e.id === 'echo_guardian');
  let maxProjectiles = 0, maxAoEs = 0, maxEnemies = 0;
  const phases = new Set();
  for (let i = 0; i < 240; i++) {
    g.update(0.05);
    maxProjectiles = Math.max(maxProjectiles, g.projectiles.length);
    maxAoEs = Math.max(maxAoEs, g.aoes.length);
    maxEnemies = Math.max(maxEnemies, g.enemies.filter((e) => !e.dead).length);
    if (boss) phases.add(boss.phase);
  }
  out.bossP1 = { hp: Math.round(boss?.hp || 0), phase: boss?.phase, phaseName: boss?.phaseName, maxProjectiles, maxAoEs, maxEnemies, bossDead: !!boss?.dead, enemies: g.enemies.filter((e) => !e.dead).map((e) => e.id), rings: g.rings.length, errors: g._errCount || 0 };
  if (boss && !boss.dead) {
    boss.hp = boss.maxHp * 0.55;
    for (let i = 0; i < 140; i++) { g.update(0.05); phases.add(boss.phase); }
    out.bossP2 = { phase: boss.phase, phaseName: boss.phaseName, enemies: g.enemies.filter((e) => !e.dead).map((e) => e.id + ':' + e.x.toFixed(1) + ',' + e.y.toFixed(1)), bossHp: Math.round(boss.hp), errors: g._errCount || 0 };
    boss.hp = boss.maxHp * 0.25;
    for (let i = 0; i < 160; i++) { g.update(0.05); phases.add(boss.phase); }
    out.bossP3 = { phase: boss.phase, phaseName: boss.phaseName, enemies: g.enemies.filter((e) => !e.dead).map((e) => e.id), bossHp: Math.round(boss.hp), phases: [...phases], errors: g._errCount || 0 };
    g.debugKillEnemies();
    step(6);
    out.afterBossKill = { bossDead: boss.dead, killed: g.state.world.killedBosses, mode: g.mode, dlg: !!g.ui._dialogue, errors: g._errCount || 0 };
  }
  if (g.ui.isModalOpen()) g.ui.closePanel();

  // Барон, гигант, контролёр, мутанты на открытом месте.
  g.debugTeleport(80, 230);
  await sleep(300);
  g.enemies = [];
  g.activeBoss = null;
  g.state.player.invuln = 99999;
  g.state.player.hp = 1000;
  g.state.world.killedBosses = {};
  const b = g.spawnEnemy('baron', 84, 230, { role: 'boss', alert: true });
  const gi = g.spawnEnemy('giant', 76, 232, { role: 'boss', alert: true });
  const co = g.spawnEnemy('controller', 85, 234, { alert: true });
  const bl = g.spawnEnemy('bloodsucker', 82, 236, { alert: true });
  const sn = g.spawnEnemy('snork', 79, 234, { alert: true });
  const bo = g.spawnEnemy('boar', 77, 228, { alert: true });
  for (let i = 0; i < 180; i++) g.update(0.05);
  out.mix = {
    enemies: g.enemies.filter((e) => !e.dead).map((e) => e.id + ':' + Math.round(e.hp) + '@' + e.x.toFixed(1) + ',' + e.y.toFixed(1)),
    projectiles: g.projectiles.length, aoes: g.aoes.length,
    baronPhase: b?.phase, giantDead: gi?.dead, controllerDead: co?.dead, bloodDead: bl?.dead, snorkDead: sn?.dead, boarDead: bo?.dead,
    playerHp: Math.round(g.state.player.hp), errors: g._errCount || 0, mode: g.mode, boss: g.activeBoss?.id || null,
  };
  g.debugKillEnemies();
  await sleep(400);
  out.mixAfter = { kills: g.state.stats.kills, errors: g._errCount || 0 };
  return out;
})()
