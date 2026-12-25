(async () => {
  const g = window.__sector17;
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const p = new URLSearchParams(location.search);
  g.state.world.emission.timer = 200;
  g.state.player.invuln = 99999;
  if (p.get('hour')) { g.state.time.clock = Number(p.get('hour')); }
  if (p.get('weather')) { g.state.time.weather = p.get('weather'); g.state.time.weatherName = p.get('weather'); }
  if (p.get('goto')) { const [x, y] = p.get('goto').split(',').map(Number); const spot = g.world.findFreeSpot(x, y, 0.4, 4); g.debugTeleport(spot.x, spot.y); }
  if (p.get('emission')) { g.state.world.emission.phase = 'active'; g.state.world.emission.activeLeft = 60; g.world.campfires.forEach(() => {}); }
  if (p.get('give')) { for (const pair of p.get('give').split(',')) { const [id, n] = pair.split(':'); g.debugGive(id, Number(n || 1)); } }
  if (p.get('quest')) g.debugStartQuest(p.get('quest'));
  if (p.get('open')) g.debugOpenPanel(p.get('open'));
  await sleep(1200);
  return { mode: g.mode, hour: g.state.time.clock, weather: g.state.time.weather, pos: [+g.state.player.x.toFixed(1), +g.state.player.y.toFixed(1)], near: g.nearInteract?.label || null, enemies: g.enemies.filter((e) => !e.dead).length };
})()
