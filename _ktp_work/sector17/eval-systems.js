(async () => {
  const g = window.__sector17;
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const out = {};
  g.state.world.emission.timer = 99999;
  g.state.player.invuln = 99999;
  g.debugTeleport(49, 260);
  await sleep(500);

  // --- Торговля ---
  g.state.player.money = 5000;
  g.setTradeNpc('sedoy');
  const t0 = g.getTradeInfo('sedoy');
  out.trade0 = { money: t0.money, buyCount: t0.buy.length, sellCount: t0.sell.length, discount: t0.discount, medkitPrice: t0.buy.find((b) => b.id === 'medkit')?.price };
  const medkitBefore = g.countItem('medkit');
  const buyRes = g.buyItem('medkit', 2);
  await sleep(200);
  out.buy = { res: buyRes, money: g.state.player.money, medkit: g.countItem('medkit'), before: medkitBefore };
  const sellRes = g.sellItem('ammo_9mm', 5);
  await sleep(200);
  out.sell = { res: sellRes, money: g.state.player.money, ammo: g.countItem('ammo_9mm') };
  out.trade1 = g.getTradeInfo('sedoy').sell.find((s) => s.id === 'shard') || null;
  g.ui.closePanel();

  // --- Апгрейд ---
  g.debugGive('akm', 1);
  g.equipItem('akm');
  g.state.player.money = 5000;
  const mech0 = g.getMechanicInfo();
  const pmUp = mech0.items.find((i) => i.itemId === 'pm');
  const upRes = g.upgradeItem('pm');
  const upRes2 = g.upgradeItem('pm');
  const mech1 = g.getMechanicInfo();
  out.upgrade = { items: mech0.items.map((i) => `${i.itemId}:${i.level}/${i.maxLevel}:${i.cost}`), pmBefore: pmUp && { lvl: pmUp.level, cost: pmUp.cost }, upRes, upRes2, pmAfter: mech1.items.find((i) => i.itemId === 'pm') && { lvl: mech1.items.find((i) => i.itemId === 'pm').level, cost: mech1.items.find((i) => i.itemId === 'pm').cost }, money: g.state.player.money, weapon: g.getEquipmentView().weapons[0] && { id: g.getEquipmentView().weapons[0].itemId, upgrade: g.getEquipmentView().weapons[0].upgrade } };

  // --- Крафт ---
  g.debugGive('cloth', 2);
  const craft0 = g.getCraftInfo();
  const bandageBefore = g.countItem('bandage');
  const craftRes = g.craftItem('bandage');
  out.craft = { recipes: craft0.recipes.length, canBandage: craft0.recipes.find((r) => r.id === 'bandage')?.canCraft, craftRes, bandage: g.countItem('bandage'), before: bandageBefore, cloth: g.countItem('cloth') };

  // --- Схрон ---
  const stashBefore = g.state.stash.length;
  g.stashItem('medkit');
  const st1 = g.state.stash.find((x) => x.id === 'medkit')?.qty || 0;
  g.takeStashItem('medkit');
  out.stash = { before: stashBefore, afterPut: st1, afterTake: g.state.stash.find((x) => x.id === 'medkit')?.qty || 0, medkit: g.countItem('medkit') };

  // --- Отдых у костра ---
  g.activeCamp = { label: 'Костёр «Рубежа»', poiId: 'base_rubezh', x: 49.5, y: 265.3 };
  g.state.player.hp = 30; g.state.player.radiation = 50; g.state.player.bleeding = 2;
  const clockBefore = g.state.time.clock;
  const restRes = g.restAtCamp();
  out.rest = { res: restRes, hp: g.state.player.hp, rad: g.state.player.radiation, bleed: g.state.player.bleeding, clockDelta: +(g.state.time.clock - clockBefore).toFixed(2) };
  await sleep(200);

  // --- Проводник ---
  g.state.world.discovered.camp_road = true;
  g.state.world.discovered.base_rubezh = true;
  g.state.world.discovered.institute = true;
  g.state.player.money = 1000;
  const dests = g.getTravelOptions();
  const dest = dests.destinations.find((d) => d.poiId === 'camp_road');
  const travelRes = g.fastTravel('camp_road');
  out.travel = { dests: dests.destinations.map((d) => `${d.poiId}:${d.cost}`), dest, res: travelRes, pos: { x: +g.state.player.x.toFixed(1), y: +g.state.player.y.toFixed(1) }, money: g.state.player.money };
  await sleep(300);

  // --- Артефакт и радиация ---
  g.debugGive('medusa', 1);
  const eqA = g.equipArtifact('medusa', 0);
  g.state.player.invuln = 0;
  g.state.player.hp = 100;
  g.state.player.radiation = 0;
  g.state.world.emission.timer = 99999;
  await sleep(2200);
  out.artifact = { equip: eqA, radAfter: +g.state.player.radiation.toFixed(1), radResist: +g.getDerivedStats().radResist.toFixed(2), equipped: g.getEquipmentView().artifacts.map((a) => a && a.itemId) };
  g.debugGive('antirad', 1);
  const useAnti = g.useItem('antirad');
  out.antirad = { res: useAnti, rad: +g.state.player.radiation.toFixed(1) };

  // --- Сохранение/загрузка ---
  g.state.player.money = 1234;
  g.state.world.waypoint = { x: 100, y: 200, label: 'Тест' };
  const saveOk = g.saveGame(false);
  const savedSnapshot = { money: g.state.player.money, x: +g.state.player.x.toFixed(1), y: +g.state.player.y.toFixed(1), inv: g.state.inventory.length, pmUp: g.state.upgrades.pm || 0, artifact: g.state.equipment.artifacts[0] };
  g.state.player.money = 1;
  g.debugTeleport(60, 250);
  await sleep(300);
  const loadOk = g.loadGame();
  await sleep(600);
  out.saveLoad = { saveOk, loadOk, savedSnapshot, restored: { money: g.state.player.money, x: +g.state.player.x.toFixed(1), y: +g.state.player.y.toFixed(1), inv: g.state.inventory.length, pmUp: g.state.upgrades.pm || 0, artifact: g.state.equipment.artifacts[0], waypoint: g.state.world.waypoint } };

  // --- Смерть и возрождение ---
  g.state.player.hp = 5;
  g.damagePlayer(100, { ignoreArmor: true, source: 'Тест смерти' });
  await sleep(700);
  out.death = { mode: g.mode, modal: g.ui.getModalName(), death: g.getDeathInfo() };
  const moneyBefore = g.state.player.money;
  g.respawn();
  await sleep(500);
  out.respawn = { mode: g.mode, hp: Math.round(g.state.player.hp), money: g.state.player.money, moneyBefore, pos: { x: +g.state.player.x.toFixed(1), y: +g.state.player.y.toFixed(1) }, modal: g.ui.getModalName() };

  return { out, errors: g._errCount || 0 };
})()
