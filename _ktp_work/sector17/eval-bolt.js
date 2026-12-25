(async () => {
  const g = window.__sector17;
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  g.state.world.emission.timer = 99999;
  g.state.player.invuln = 99999;
  g.anomalies.forEach((a) => { a.safeUntil = 0; a.pulseT = 0.6; });
  const spot = g.world.findFreeSpot(75.8, 246.2, 0.4, 3);
  g.debugTeleport(spot.x, spot.y);
  await sleep(700);
  const an = g.anomalies.find((a) => a.type === 'gravity');
  const sp = g.renderer.worldToScreen(an.x, an.y);
  g.input.mouse.x = sp.x; g.input.mouse.y = sp.y;
  g.update(0.03);
  const aim = g.aim.angle;
  g.throwBolt();
  const before = { safeFor: +(an.safeUntil - g.state.playTime).toFixed(2), bolts: g.bolts.length, aim };
  for (let i = 0; i < 14; i++) { g.update(0.07); await sleep(15); }
  const after = { safeFor: +(an.safeUntil - g.state.playTime).toFixed(2), bolts: g.bolts.length, dist: +Math.hypot(an.x - g.state.player.x, an.y - g.state.player.y).toFixed(2), an: [an.x, an.y], pos: [+g.state.player.x.toFixed(1), +g.state.player.y.toFixed(1)] };
  g.state.player.invuln = 0;
  g.state.player.hp = 100;
  return { before, after, errors: g._errCount || 0 };
})()
