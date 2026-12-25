(() => {
  const r = window.__sector17.renderer;
  const orig = r.drawScene.bind(r);
  r.drawScene = (ctx, vc, t) => {
    // Отключаем только динамику, оставляя объекты.
    const g = window.__sector17;
    g.enemies = [];
    g.npcs = [];
    g.artifacts = [];
    g.anomalies = [];
    g.lootVisuals = [];
    g.herbs = [];
    g.aoes = [];
    g.rings = [];
    g.speechBubbles = [];
    g.damageNumbers = [];
    orig(ctx, vc, t);
  };
  r.drawOverlays = () => {};
  return 'dynamic entities disabled';
})()
