(() => {
  const g = window.__sector17;
  const r = g.renderer;
  g.state.player.invuln = 99999;
  g.state.world.emission.timer = 99999;
  const t0 = performance.now();
  for (let i = 0; i < 20; i++) { g.update(0.016); r.render(0.016); }
  const frame = (performance.now() - t0) / 20;
  const tb = performance.now();
  for (let i = 0; i < 10; i++) { g.update(0.016); }
  const upd = (performance.now() - tb) / 10;
  return { avgFrameMs: +frame.toFixed(2), avgUpdateMs: +upd.toFixed(2), chunksCached: g.world.chunkCache.size, objects: g.world.objects.length, colliders: g.world.colliders.length, enemies: g.enemies.length, particles: g.particles.length };
})()
