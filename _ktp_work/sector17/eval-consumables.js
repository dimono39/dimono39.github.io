(async () => {
  const g = window.__sector17;
  await new Promise((r) => setTimeout(r, 800));
  g.state.world.emission.timer = 99999;
  g.state.player.invuln = 99999;
  g.state.player.hp = 35; g.state.player.radiation = 70; g.state.player.bleeding = 2; g.state.player.stamina = 20;
  const out = {};
  out.before = { hp: g.state.player.hp, rad: g.state.player.radiation, bleed: g.state.player.bleeding, stam: g.state.player.stamina, bandage: g.countItem('bandage'), medkit: g.countItem('medkit'), antirad: g.countItem('antirad'), energy: g.countItem('energy') };
  out.bandage = { res: g.useQuickItem('bandage'), hp: g.state.player.hp, bleed: g.state.player.bleeding, left: g.countItem('bandage') };
  out.medkit = { res: g.useQuickItem('medkit'), hp: g.state.player.hp, left: g.countItem('medkit') };
  out.antirad = { res: g.useQuickItem('antirad'), rad: g.state.player.radiation, left: g.countItem('antirad') };
  out.energy = { res: g.useQuickItem('energy'), stam: g.state.player.stamina, left: g.countItem('energy') };
  out.overweight = { added: g.addItem('akm', 1), weight: g.currentWeight(), cap: g.getDerivedStats().carryCapacity };
  g.debugGive('exo', 1);
  out.overweight2 = { added: g.addItem('exo', 1), weight: g.currentWeight(), cap: g.getDerivedStats().carryCapacity };
  return out;
})()
