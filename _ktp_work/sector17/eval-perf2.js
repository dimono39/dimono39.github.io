(() => {
  const g = window.__sector17;
  const r = g.renderer;
  g.state.player.invuln = 99999;
  g.state.world.emission.timer = 99999;
  const bench = (label, patch) => {
    const saved = {};
    const keys = Object.keys(patch);
    for (const k of keys) { saved[k] = r[k]; r[k] = patch[k](r[k].bind(r)); }
    for (let i = 0; i < 3; i++) { g.update(0.016); r.render(0.016); }
    const t0 = performance.now();
    for (let i = 0; i < 10; i++) { g.update(0.016); r.render(0.016); }
    const ms = (performance.now() - t0) / 10;
    for (const k of keys) r[k] = saved[k];
    return { label, ms: +ms.toFixed(1) };
  };
  const res = [];
  res.push(bench('full', {}));
  res.push(bench('no static', { drawStaticObject: (orig) => () => {} }));
  res.push(bench('no ground', { drawGround: (orig) => () => {} }));
  res.push(bench('no overlays', { drawOverlays: (orig) => () => {} }));
  res.push(bench('no lighting', { drawLighting: (orig) => () => {} }));
  res.push(bench('no weather', { drawWeather: (orig) => () => {} }));
  res.push(bench('no post', { drawPost: (orig) => () => {} }));
  res.push(bench('no ground effects', { drawGroundEffects: (orig) => () => {} }));
  return res;
})()
