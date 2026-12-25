(() => {
  const g = window.__sector17;
  const r = g.renderer;
  const w = g.world;
  const out = {
    mode: g.mode, zoom: r.zoom, W: r.W, H: r.H, dpr: r.dpr,
    cam: [r.camX, r.camY], player: [g.state.player.x, g.state.player.y],
    playerScreen: r.worldToScreen(g.state.player.x, g.state.player.y),
    chunkOriginScreen: r.worldToScreen(48 - 8, 256 + 8),
    chunk0: null,
    itemCount: r._items?.length,
    visibleChunks: r.vc,
    canvas: [r.canvas.width, r.canvas.height, r.canvas.style.width, r.canvas.style.height],
    bg: r.ctx.getImageData(800, 450, 1, 1).data,
    terr: [w.terrainAt(53, 260), w.terrainAt(48, 262), w.terrainAt(60, 250)],
  };
  try { const cv = w.getChunkCanvas(3, 16); out.chunk0 = { width: cv.width, height: cv.height, data: cv.toDataURL('image/png').slice(0, 120), len: cv.toDataURL('image/png').length }; } catch (e) { out.chunkErr = String(e); }
  return out;
})()
