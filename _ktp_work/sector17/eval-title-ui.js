(async () => {
  const g = window.__sector17;
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const out = { hasSave: g.hasSave(), saveInfo: g.getSaveInfo(), mode0: g.mode };
  document.getElementById('btn-title-codex').click();
  await sleep(900);
  out.codex = { open: g.ui.isModalOpen(), name: g.ui.getModalName(), text: (document.getElementById('modal')?.innerText || '').replace(/\s+/g, ' ').slice(0, 180) };
  g.ui.closePanel();
  await sleep(350);
  document.getElementById('btn-title-records').click();
  await sleep(900);
  out.records = { open: g.ui.isModalOpen(), name: g.ui.getModalName(), text: (document.getElementById('modal')?.innerText || '').replace(/\s+/g, ' ').slice(0, 180) };
  g.ui.closePanel();
  await sleep(350);
  if (out.hasSave) {
    document.getElementById('btn-continue').click();
    await sleep(1800);
    out.continue = { mode: g.mode, state: !!g.state, pos: g.state ? [+g.state.player.x.toFixed(1), +g.state.player.y.toFixed(1)] : null, quests: g.state ? Object.keys(g.state.quests) : [], errors: g._errCount || 0 };
  }
  return out;
})()
