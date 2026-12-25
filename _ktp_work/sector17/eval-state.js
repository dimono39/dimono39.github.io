(() => {
  const g = window.__sector17;
  return {
    mode: g.mode,
    player: { x: +g.state.player.x.toFixed(1), y: +g.state.player.y.toFixed(1), hp: Math.round(g.state.player.hp) },
    quests: Object.fromEntries(Object.entries(g.state.quests).map(([k, v]) => [k, `${v.status}:${v.step}:${v.progress}`])),
    tracked: g.state.trackedQuest,
    modal: g.ui?.getModalName?.(), dlg: !!g.ui?._dialogue,
    dlgText: g.ui?._dialogue?.full?.slice(0, 80),
    enemies: g.enemies.filter((e) => !e.dead).map((e) => e.id + '@' + e.x.toFixed(1) + ',' + e.y.toFixed(1)),
    boss: g.activeBoss?.id, ending: g.state.ending,
    inventory: g.state.inventory.map((i) => i.id + 'x' + i.qty),
    errors: g._errCount || 0,
  };
})()
