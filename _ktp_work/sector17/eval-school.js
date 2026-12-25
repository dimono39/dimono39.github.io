(async () => {
  const g = window.__sector17;
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  g.debugTeleport(53, 260);
  await sleep(600);
  g.state.player.invuln = 99999;
  g.state.world.emission.timer = 99999;
  g.state.quests.main_04 = { status: 'active', step: 1, progress: 0, startedAt: 0 };
  g.state.trackedQuest = 'main_04';
  g.collectTrackedQuest();
  const spot = g.world.findFreeSpot(229.4, 146.4, 0.4, 4) || { x: 229.4, y: 146.4 };
  g.debugTeleport(spot.x, spot.y);
  await sleep(1200);
  const near = g.getNearestInteractive();
  const nearDebug = near && { type: near.type, id: near.id, label: near.label, x: near.x, y: near.y };
  g.interact();
  await sleep(1200);
  const res = {
    spot, player: { x: g.state.player.x, y: g.state.player.y },
    stepBefore: 1,
    near: nearDebug, nearCached: g.nearInteract && { type: g.nearInteract.type, id: g.nearInteract.id, label: g.nearInteract.label },
    modal: g.ui.getModalName(), dlg: !!g.ui._dialogue,
    dlgText: g.ui._dialogue?.full?.slice(0, 120),
    stepAfter: g.state.quests.main_04?.step,
    progress: g.state.quests.main_04?.progress,
    fragment: g.countItem('echo_fragment'),
    screen: (() => { const r = g.renderer; return r.worldToScreen(g.state.player.x, g.state.player.y); })(),
  };
  if (g.ui._dialogue) { g.ui._dlgReveal(); await sleep(50); g.ui._dialoguePick(0); await sleep(500); }
  res.stepAfterPick = g.state.quests.main_04?.step;
  res.fragmentAfter = g.countItem('echo_fragment');
  return res;
})()
