(async () => {
  const g = window.__sector17;
  try { localStorage.removeItem('sector17.save.v1'); } catch (e) {}
  if (g.ui && g.ui.showTitle) g.ui.showTitle(false);
  await new Promise((r) => setTimeout(r, 1400));
  return { mode: g.mode, w: window.innerWidth, h: window.innerHeight, dpr: window.devicePixelRatio, titleOpen: g.ui?.titleOpen };
})()
