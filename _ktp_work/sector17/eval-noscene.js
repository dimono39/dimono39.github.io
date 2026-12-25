(() => {
  const g = window.__sector17;
  const r = g.renderer;
  window.__orig = { scene: r.drawScene.bind(r), ground: r.drawGround.bind(r), overlays: r.drawOverlays.bind(r), weather: r.drawWeather.bind(r), lighting: r.drawLighting.bind(r) };
  r.drawScene = () => {};
  r.drawOverlays = () => {};
  r.drawWeather = () => {};
  r.drawLighting = () => {};
  r.drawPost = () => {};
  r.drawGroundEffects = () => {};
  return 'scene/overlays/weather/lighting/post/groundeffects disabled';
})()
