(async () => {
  const g = window.__sector17;
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  g.state.world.emission.timer = 99999;
  g.state.player.invuln = 0;
  const spot = g.world.findFreeSpot(72.4, 276.0, 0.4, 4);
  g.debugTeleport(spot.x, spot.y);
  await sleep(1600);
  const dogs0 = g.enemies.filter((e) => !e.dead).map((e) => e.id);
  const before = { hp: g.state.player.hp, ammo: g.countItem('ammo_9mm'), mag: g.equipment?.weapons?.[0]?.mag, dogs: dogs0 };
  g.input.mouse.down = true;
  let shots = 0;
  for (let i = 0; i < 110; i++) {
    const live = g.enemies.filter((e) => !e.dead && (e.id === 'blind_dog' || e.id === 'boar')).sort((a, b) => Math.hypot(a.x - g.state.player.x, a.y - g.state.player.y) - Math.hypot(b.x - g.state.player.x, b.y - g.state.player.y))[0];
    if (live) {
      const sp = g.renderer.worldToScreen(live.x, live.y - 0.4);
      g.input.mouse.x = sp.x; g.input.mouse.y = sp.y;
    } else {
      // стреляем вперёд
      g.input.mouse.x = g.renderer.W / 2 + 80; g.input.mouse.y = g.renderer.H / 2;
    }
    await sleep(75);
    if (i === 30) g.input.mouse.down = false;
    if (i === 36) g.input.mouse.down = true;
  }
  g.input.mouse.down = false;
  await sleep(400);
  const after = {
    hp: Math.round(g.state.player.hp * 10) / 10, bleeding: g.state.player.bleeding,
    kills: g.state.stats.kills, mutants: g.state.stats.mutants,
    dogsAlive: g.enemies.filter((e) => !e.dead && e.id === 'blind_dog').length,
    corpses: g.lootVisuals.filter((v) => v.kind === 'corpse').length,
    containers: g.containers.size,
    ammo: g.countItem('ammo_9mm'), mag: g.state.equipment.weapons[0]?.mag,
    reloading: !!g.playerReload, mode: g.mode,
    bolts: g.bolts.length, noise: +g.noise.toFixed(2),
    quests: Object.fromEntries(Object.entries(g.state.quests).map(([k, v]) => [k, `${v.status}:${v.step}:${v.progress}`])),
    xp: g.state.player.xp, lvl: g.state.player.level,
    errors: g._errCount || 0,
  };
  // Болт и удар ножом.
  g.throwBolt();
  await sleep(700);
  g.meleeAttack();
  await sleep(300);
  return { before, after };
})()
