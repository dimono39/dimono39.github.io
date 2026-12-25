/**
 * Проверка projects/sector-17/js/data.js на соответствие CONTRACT.md (§2–§6, §12).
 * Запуск: node _ktp_work/sector17/data-check.mjs
 * Временный QA-скрипт, в релиз не входит.
 */
import * as D from '../../projects/sector-17/js/data.js';

let failures = 0;
let checks = 0;
const ok = (cond, msg) => {
  checks++;
  if (!cond) {
    failures++;
    console.error('FAIL:', msg);
  }
};
const eq = (a, b, msg) => ok(JSON.stringify(a) === JSON.stringify(b), `${msg} (got ${JSON.stringify(a)}, want ${JSON.stringify(b)})`);
const near = (a, b, msg, eps = 1e-9) => ok(typeof a === 'number' && Math.abs(a - b) < eps, `${msg} (got ${a}, want ${b})`);

// ---------- exports ----------
const REQUIRED_EXPORTS = [
  'GAME_INFO', 'REGIONS', 'POIS', 'ITEMS', 'ITEM_CATEGORIES', 'ENEMIES', 'ANOMALIES', 'FACTIONS',
  'NPCS', 'RECIPES', 'UPGRADES', 'WEATHER', 'DIFFICULTIES', 'START_LOADOUT', 'PERKS', 'TIPS', 'BARKS',
  'START_POSITION',
];
for (const name of REQUIRED_EXPORTS) ok(name in D, `экспорт ${name} отсутствует`);

// ---------- GAME_INFO ----------
ok(D.GAME_INFO.title === 'СЕКТОР 17', 'GAME_INFO.title');
ok(D.GAME_INFO.subtitle === 'ЭХО ГЕЛИОСА', 'GAME_INFO.subtitle');
ok(D.GAME_INFO.tagline === 'Зона не прощает. Она запоминает.', 'GAME_INFO.tagline');
ok(D.GAME_INFO.year === 2027, 'GAME_INFO.year');
ok(typeof D.GAME_INFO.version === 'string' && D.GAME_INFO.version.length > 0, 'GAME_INFO.version');
ok(typeof D.GAME_INFO.site === 'string' && D.GAME_INFO.site.includes('sector-17'), 'GAME_INFO.site');
ok(typeof D.GAME_INFO.description === 'string' && D.GAME_INFO.description.length > 40, 'GAME_INFO.description');

// ---------- REGIONS (§2) ----------
const REGION_SPEC = [
  ['green_scar', 'Зелёный шрам', 1, 66, 248, 44, '#6f8e4e'],
  ['dead_marsh', 'Мёртвая топь', 2, 98, 210, 36, '#4f6a59'],
  ['voshod', 'Завод «Восход»', 3, 100, 156, 36, '#8a684a'],
  ['north_ridge', 'Северный хребет', 3, 84, 86, 36, '#6f7a70'],
  ['red_forest', 'Рыжий бор', 3, 184, 196, 38, '#8a5a3d'],
  ['quiet_7', 'Тихий-7', 4, 226, 154, 36, '#6e7182'],
  ['ash_rift', 'Пепельный разлом', 5, 218, 80, 36, '#6e5d56'],
  ['helios', 'Гелиос-17', 5, 158, 64, 36, '#5f6f76'],
];
eq(D.REGIONS.length, 8, 'REGIONS.length');
const regionIds = D.REGIONS.map((r) => r.id);
eq(regionIds, REGION_SPEC.map((s) => s[0]), 'REGIONS: порядок id');
for (const [id, name, danger, x, y, radius, color] of REGION_SPEC) {
  const r = D.REGIONS.find((v) => v.id === id);
  ok(!!r, `регион ${id} не найден`);
  if (!r) continue;
  eq(r.name, name, `${id}.name`);
  eq(r.danger, danger, `${id}.danger`);
  eq(r.x, x, `${id}.x`);
  eq(r.y, y, `${id}.y`);
  eq(r.radius, radius, `${id}.radius`);
  eq(r.color, color, `${id}.color`);
  eq(r.center, { x, y }, `${id}.center`);
  ok(typeof r.short === 'string' && r.short.length > 0, `${id}.short`);
  ok(typeof r.desc === 'string' && r.desc.length > 30, `${id}.desc`);
}

// ---------- POIS (§2) ----------
const POI_SPEC = [
  ['base_rubezh', 'Рубеж', 'base', 'green_scar', 48, 262, 10, 1, ['sedoy', 'shtil', 'pilyulya', 'provodnik']],
  ['farm', 'Заброшенная ферма', 'ruin', 'green_scar', 72, 278, 7, 1],
  ['anomaly_green', 'Зелёный шрам', 'anomaly', 'green_scar', 74, 242, 9, 1, null, ['gravity', 'electro'], ['shard', 'grav'], 1],
  ['dry_log', 'Сухой лог', 'landmark', 'dead_marsh', 84, 186, 7, 2],
  ['anomaly_marsh', 'Мёртвая топь', 'anomaly', 'dead_marsh', 98, 210, 9, 2, null, ['acid', 'gravity'], ['medusa', 'droplet'], 1],
  ['camp_marsh', 'Костёр «Топь»', 'camp', 'dead_marsh', 112, 204, 4, 2],
  ['voshod', 'Завод «Восход»', 'industrial', 'voshod', 100, 158, 12, 3],
  ['camp_road', 'Костёр «Развилка»', 'camp', 'red_forest', 150, 224, 4, 2],
  ['anomaly_electro', 'Электрокотёл', 'anomaly', 'voshod', 126, 142, 8, 3, null, ['electro'], ['spark', 'needle'], 2],
  ['granite', 'КПП «Гранит»', 'base', 'north_ridge', 78, 90, 9, 3, ['voron']],
  ['camp_north', 'Костёр «Северный»', 'camp', 'north_ridge', 124, 84, 4, 3],
  ['radio', 'Радиовышка «Эхо»', 'radio', 'red_forest', 168, 176, 7, 3],
  ['forester', 'Дом лесника', 'ruin', 'red_forest', 192, 196, 6, 3],
  ['anomaly_witch', 'Ведьмин круг', 'anomaly', 'red_forest', 194, 214, 9, 4, null, ['psi', 'electro'], ['psyshard', 'soul', 'needle'], 2],
  ['crash', 'Сбитый вертолёт', 'landmark', 'red_forest', 142, 210, 6, 3],
  ['cemetery', 'Старое кладбище', 'ruin', 'red_forest', 202, 164, 6, 3],
  ['quiet', 'Тихий-7', 'town', 'quiet_7', 226, 150, 12, 4],
  ['school', 'Школа №7', 'ruin', 'quiet_7', 230, 142, 5, 4],
  ['hospital', 'Госпиталь', 'ruin', 'quiet_7', 236, 158, 5, 4],
  ['institute', 'Лаборатория «Верес»', 'base', 'quiet_7', 218, 160, 7, 4, ['veres']],
  ['house_comm', 'Дом связи', 'ruin', 'quiet_7', 216, 146, 5, 4],
  ['anomaly_ash', 'Стеклянная пустошь', 'anomaly', 'ash_rift', 214, 92, 10, 5, null, ['thermal', 'gravity', 'psi'], ['fiery', 'heart', 'compass'], 3],
  ['camp_ash', 'Костёр «Последний»', 'camp', 'ash_rift', 198, 82, 4, 5],
  ['helios', 'Гелиос-17', 'final', 'helios', 158, 62, 14, 5],
  ['camp_helios', 'Костёр «Порог»', 'camp', 'helios', 138, 76, 4, 4],
];
eq(D.POIS.length, 25, 'POIS.length');
const poiById = Object.fromEntries(D.POIS.map((p) => [p.id, p]));
const POI_TYPES = new Set(['base', 'camp', 'anomaly', 'town', 'industrial', 'ruin', 'landmark', 'radio', 'final']);
const ENEMY_IDS = new Set(['blind_dog', 'boar', 'snork', 'bloodsucker', 'controller', 'giant', 'bandit', 'bandit_veteran', 'merc', 'order', 'guardian', 'baron', 'echo_guardian']);
for (const spec of POI_SPEC) {
  const [id, name, type, region, x, y, radius, danger, npcs, anomalies, artifacts, artifactTier] = spec;
  const p = poiById[id];
  ok(!!p, `POI ${id} не найден`);
  if (!p) continue;
  eq(p.name, name, `${id}.name`);
  eq(p.type, type, `${id}.type`);
  eq(p.region, region, `${id}.region`);
  eq(p.x, x, `${id}.x`);
  eq(p.y, y, `${id}.y`);
  eq(p.radius, radius, `${id}.radius`);
  eq(p.danger, danger, `${id}.danger`);
  ok(typeof p.icon === 'string' && p.icon.length > 0, `${id}.icon`);
  ok(typeof p.desc === 'string' && p.desc.length > 30, `${id}.desc`);
  ok(typeof p.safe === 'boolean', `${id}.safe`);
  ok(typeof p.shelter === 'boolean', `${id}.shelter`);
  ok(typeof p.sublabel === 'string' && p.sublabel.length > 0, `${id}.sublabel`);
  ok(typeof p.lootHint === 'string' && p.lootHint.length > 0, `${id}.lootHint`);
  ok(POI_TYPES.has(p.type), `${id}: неизвестный type ${p.type}`);
  ok(regionIds.includes(p.region), `${id}: неизвестный регион ${p.region}`);
  ok(Array.isArray(p.threats), `${id}.threats`);
  for (const t of p.threats || []) ok(ENEMY_IDS.has(t), `${id}: threat ${t} не существует`);
  if (type === 'base') {
    ok(Array.isArray(p.npcs), `${id}.npcs — массив`);
    eq(p.npcs, npcs, `${id}.npcs`);
    ok(Array.isArray(p.services) && p.services.length > 0, `${id}.services`);
    ok(p.safe === true && p.shelter === true, `${id}: база должна быть safe+shelter`);
  } else if (type === 'anomaly') {
    eq(p.anomalies, anomalies, `${id}.anomalies`);
    eq(p.artifacts, artifacts, `${id}.artifacts`);
    eq(p.artifactTier, artifactTier, `${id}.artifactTier`);
    ok(p.safe === false, `${id}: аномальное поле не safe`);
    ok(p.shelter === false, `${id}: аномальное поле не shelter`);
    for (const a of anomalies) ok(a in D.ANOMALIES, `${id}: аномалия ${a} не существует`);
    for (const art of artifacts) {
      ok(art in D.ITEMS && D.ITEMS[art].type === 'artifact', `${id}: артефакт ${art} не существует`);
      // артефакт должен входить в пул хотя бы одной аномалии поля
      ok(anomalies.some((a) => D.ANOMALIES[a].artifactPool.includes(art)), `${id}: артефакт ${art} не входит в пул аномалий поля`);
    }
  }
  if (type === 'camp') {
    ok(p.safe === true && p.shelter === true, `${id}: костёр должен быть safe+shelter`);
    ok(Array.isArray(p.services) && p.services.includes('rest'), `${id}.services (rest)`);
  }
  if (id === 'camp_helios') eq(p.region, 'helios', 'camp_helios.region (в таблице §2 регион helios)');
  if (id === 'helios') ok(p.safe === false && p.shelter === true, 'helios: safe=false, shelter=true');
}
for (const id of Object.keys(poiById)) ok(POI_SPEC.some((s) => s[0] === id), `лишний POI ${id}`);
// safe-флаги по контракту
for (const id of ['base_rubezh', 'camp_marsh', 'camp_road', 'granite', 'camp_north', 'institute', 'camp_ash', 'camp_helios']) {
  ok(poiById[id].safe === true, `${id}: safe должен быть true`);
}
// POI_ICONS
for (const t of POI_TYPES) ok(t in D.POI_ICONS && D.POI_ICONS[t].icon && D.POI_ICONS[t].label, `POI_ICONS.${t}`);
// дороги
ok(Array.isArray(D.ROADS) && D.ROADS.length >= 7, 'ROADS');
for (const r of D.ROADS) for (const p of r.points) ok(!!poiById[p], `ROADS ${r.id}: неизвестный POI ${p}`);
ok(Array.isArray(D.ROAD_EDGES) && D.ROAD_EDGES.length > 15, 'ROAD_EDGES');
for (const [a, b] of D.ROAD_EDGES) ok(a in D.ROAD_NODES && b in D.ROAD_NODES, `ROAD_EDGES: ${a}→${b}`);
ok(D.ROAD_EDGES.some(([a, b]) => a === 'base_rubezh' && b === 'anomaly_marsh'), 'ROAD_EDGES: base_rubezh→anomaly_marsh');
ok(D.ROAD_EDGES.some(([a, b]) => a === 'quiet' && b === 'institute'), 'ROAD_EDGES: quiet→institute');

// старт рядом с base_rubezh
eq(D.START_POSITION, { x: 53, y: 259 }, 'START_POSITION');
{
  const b = poiById.base_rubezh;
  const dist = Math.hypot(D.START_POSITION.x - b.x, D.START_POSITION.y - b.y);
  ok(dist < b.radius + 8, `START_POSITION далеко от base_rubezh: ${dist.toFixed(1)}`);
}

// ---------- ITEMS (§4) ----------
const ITEM_SPEC = {
  // оружие: [name, icon, weaponClass, ammo, damage, fireRate, magSize, reload, spread, range, weight, value]
  knife: ['Нож «Коршун»', 'knife', 'melee', null, 24, 2.2, 0, 0, 0, 1.3, 0.5, 40],
  pm: ['ПМ «Гроза»', 'pistol', 'pistol', 'ammo_9mm', 18, 3.6, 8, 1.5, 2.2, 14, 1.0, 120],
  vihr: ['ПП «Вихрь»', 'smg', 'smg', 'ammo_9mm', 13, 9.0, 24, 2.0, 4.0, 12, 2.2, 600],
  saiga: ['Дробовик «Сайга-12»', 'shotgun', 'shotgun', 'ammo_12g', 9, 1.8, 6, 2.6, 9.0, 8, 3.2, 900],
  akm: ['АКМ «Ветеран»', 'rifle', 'rifle', 'ammo_762', 26, 6.5, 30, 2.4, 2.8, 20, 3.5, 1500],
  svd: ['СВД «Сова»', 'sniper', 'sniper', 'ammo_762', 85, 0.8, 10, 3.0, 0.4, 32, 4.4, 2800],
  groza: ['Гроза-17', 'rifle', 'rifle', 'ammo_762', 32, 8.5, 30, 2.1, 2.4, 22, 3.6, 3600],
};
for (const [id, s] of Object.entries(ITEM_SPEC)) {
  const it = D.ITEMS[id];
  ok(!!it, `оружие ${id} не найдено`);
  if (!it) continue;
  const [name, icon, weaponClass, ammo, damage, fireRate, magSize, reload, spread, range, weight, value] = s;
  eq(it.name, name, `${id}.name`);
  eq(it.icon, icon, `${id}.icon`);
  eq(it.weaponClass, weaponClass, `${id}.weaponClass`);
  eq(it.ammo, ammo, `${id}.ammo`);
  eq(it.damage, damage, `${id}.damage`);
  eq(it.fireRate, fireRate, `${id}.fireRate`);
  eq(it.magSize, magSize, `${id}.magSize`);
  eq(it.reload, reload, `${id}.reload`);
  eq(it.spread, spread, `${id}.spread`);
  eq(it.range, range, `${id}.range`);
  eq(it.weight, weight, `${id}.weight`);
  eq(it.value, value, `${id}.value`);
  eq(it.type, 'weapon', `${id}.type`);
  eq(it.category, 'weapon', `${id}.category`);
  ok(typeof it.desc === 'string' && it.desc.length > 20, `${id}.desc`);
}
eq(D.ITEMS.saiga.pellets, 7, 'saiga.pellets');
eq(D.ITEMS.svd.crit, 25, 'svd.crit');
eq(D.ITEMS.svd.pierce, 1, 'svd.pierce');
eq(D.ITEMS.knife.melee, true, 'knife.melee');
eq(D.ITEMS.knife.crit, 15, 'knife.crit');

const AMMO_SPEC = {
  ammo_9mm: ['9×18 ПМ', 120, 0.008, 3],
  ammo_12g: ['12×70 Картечь', 40, 0.03, 8],
  ammo_762: ['7.62×39', 90, 0.02, 6],
};
for (const [id, [name, stack, weight, value]] of Object.entries(AMMO_SPEC)) {
  const it = D.ITEMS[id];
  ok(!!it, `патрон ${id} не найден`);
  if (!it) continue;
  eq(it.name, name, `${id}.name`);
  eq(it.type, 'ammo', `${id}.type`);
  eq(it.category, 'ammo', `${id}.category`);
  eq(it.icon, 'ammo', `${id}.icon`);
  eq(it.caliber, id, `${id}.caliber`);
  eq(it.stack, stack, `${id}.stack`);
  eq(it.weight, weight, `${id}.weight`);
  eq(it.value, value, `${id}.value`);
}
for (const it of Object.values(D.ITEMS).filter((x) => x.type === 'weapon')) {
  if (it.ammo) ok(it.ammo in D.ITEMS && D.ITEMS[it.ammo].caliber === it.ammo, `${it.id}: ammo ${it.ammo} не найден/не совпадает caliber`);
}

const ARMOR_SPEC = {
  jacket: ['Куртка сталкера', 0.08, 0.05, 0, 0, 2.5, 150],
  combat: ['Комбинезон "Булат"', 0.18, 0.15, 2, 0, 4, 750],
  armor: ['Бронекостюм "Рубеж"', 0.30, 0.20, 4, -0.03, 6, 1900],
  exo: ['Экзоскелет "Гелиос"', 0.42, 0.30, 12, -0.05, 9, 4800],
};
for (const [id, [name, armor, radResist, carry, speedMod, weight, value]] of Object.entries(ARMOR_SPEC)) {
  const it = D.ITEMS[id];
  ok(!!it, `броня ${id} не найдена`);
  if (!it) continue;
  eq(it.name, name, `${id}.name`);
  eq(it.type, 'armor', `${id}.type`);
  eq(it.category, 'armor', `${id}.category`);
  eq(it.icon, 'armor', `${id}.icon`);
  eq(it.armor, armor, `${id}.armor`);
  eq(it.radResist, radResist, `${id}.radResist`);
  eq(it.carry, carry, `${id}.carry`);
  eq(it.speedMod, speedMod, `${id}.speedMod`);
  eq(it.speed, speedMod, `${id}.speed`);
  eq(it.weight, weight, `${id}.weight`);
  eq(it.value, value, `${id}.value`);
}

const DETECTOR_SPEC = {
  detector: ['Отклик-1', 8, 0.65, 0],
  detector_2: ['Отклик-2', 12, 0.85, 950],
  detector_3: ['Сфера', 16, 1.0, 2600],
};
for (const [id, [name, range, precision, value]] of Object.entries(DETECTOR_SPEC)) {
  const it = D.ITEMS[id];
  ok(!!it, `детектор ${id} не найден`);
  if (!it) continue;
  eq(it.name, name, `${id}.name`);
  eq(it.type, 'detector', `${id}.type`);
  eq(it.category, 'detector', `${id}.category`);
  eq(it.icon, 'detector', `${id}.icon`);
  eq(it.range, range, `${id}.range`);
  eq(it.precision, precision, `${id}.precision`);
  eq(it.value, value, `${id}.value`);
}
eq(D.ITEMS.detector.sellable, false, 'стартовый детектор не продаётся');

const ARTIFACT_SPEC = {
  shard: ['Осколок', 1, 'common', 1.2, { maxHealth: 8 }, 180],
  medusa: ['Медуза', 1, 'common', 2.0, { radResist: 0.12 }, 450],
  droplet: ['Капля', 1, 'common', 1.5, { stamina: 0.15 }, 380],
  spark: ['Вспышка', 2, 'common', 1.8, { speed: 0.08 }, 420],
  grav: ['Гравиконус', 2, 'rare', 2.4, { anomalyResist: 0.25 }, 800],
  needle: ['Игла', 2, 'rare', 1.2, { crit: 0.08 }, 520],
  psyshard: ['Осколок круга', 2, 'rare', 2.6, { psiResist: 0.2 }, 700],
  soul: ['Душа', 2, 'rare', 3.0, { regen: 0.7 }, 900],
  compass: ['Компас', 3, 'rare', 3.2, { detect: 0.25 }, 1100],
  fiery: ['Огненный шар', 3, 'rare', 3.4, { damage: 0.1 }, 1200],
  crystal: ['Кристалл «Эхо»', 3, 'legendary', 4.0, { psiResist: 0.35 }, 1500],
  heart: ['Сердце Зоны', 3, 'legendary', 5.0, { maxHealth: 25, regen: 0.3 }, 3000],
};
const SHAPES = new Set(['shard', 'sphere', 'drop', 'star', 'heart', 'crystal', 'disc', 'needle', 'orb']);
const EFFECT_KEYS = new Set(['maxHealth', 'regen', 'stamina', 'radResist', 'speed', 'damage', 'anomalyResist', 'psiResist', 'detect', 'crit', 'carry']);
for (const [id, [name, tier, rarity, radiation, effects, value]] of Object.entries(ARTIFACT_SPEC)) {
  const it = D.ITEMS[id];
  ok(!!it, `артефакт ${id} не найден`);
  if (!it) continue;
  eq(it.name, name, `${id}.name`);
  eq(it.type, 'artifact', `${id}.type`);
  eq(it.category, 'artifact', `${id}.category`);
  eq(it.icon, 'artifact', `${id}.icon`);
  eq(it.tier, tier, `${id}.tier`);
  eq(it.rarity, rarity, `${id}.rarity`);
  eq(it.radiation, radiation, `${id}.radiation`);
  eq(it.effects, effects, `${id}.effects`);
  eq(it.value, value, `${id}.value`);
  ok(/^#[0-9a-f]{6}$/i.test(it.glow), `${id}.glow — hex`);
  ok(SHAPES.has(it.shape), `${id}.shape ${it.shape}`);
  ok(it.weight >= 0.4 && it.weight <= 1.0, `${id}.weight в 0.4..1.0`);
  for (const k of Object.keys(it.effects)) ok(EFFECT_KEYS.has(k), `${id}: эффект ${k}`);
}

const CONSUMABLE_SPEC = {
  medkit: ['Аптечка АИ-2', 'medkit', { heal: 55, stopBleed: true, radiation: 0, stamina: 0 }, 0.4, 90, 5],
  bandage: ['Бинт', 'bandage', { heal: 10, stopBleed: true, radiation: 0, stamina: 0 }, 0.1, 25, 10],
  antirad: ['Антирад', 'antirad', { heal: 0, stopBleed: false, radiation: -45, stamina: 0 }, 0.2, 60, 10],
  energy: ['Энергетик "Заря"', 'energy', { heal: 0, stopBleed: false, radiation: 0, stamina: 50 }, 0.2, 40, 5],
  ration: ['Сухпай', 'food', { heal: 12, stopBleed: false, radiation: 0, stamina: 25 }, 0.3, 35, 5],
  water: ['Вода "Родник"', 'water', { heal: 0, stopBleed: false, radiation: -8, stamina: 20 }, 0.5, 20, 5],
};
for (const [id, [name, icon, effects, weight, value, stack]] of Object.entries(CONSUMABLE_SPEC)) {
  const it = D.ITEMS[id];
  ok(!!it, `расходник ${id} не найден`);
  if (!it) continue;
  eq(it.name, name, `${id}.name`);
  eq(it.type, 'consumable', `${id}.type`);
  eq(it.category, 'consumable', `${id}.category`);
  eq(it.icon, icon, `${id}.icon`);
  eq(it.effects, effects, `${id}.effects`);
  eq(it.weight, weight, `${id}.weight`);
  eq(it.value, value, `${id}.value`);
  eq(it.stack, stack, `${id}.stack`);
}

const RESOURCE_SPEC = {
  cloth: ['Ткань', 0.1, 12],
  scrap: ['Металлолом', 0.4, 18],
  parts: ['Детали', 0.3, 45],
  electronics: ['Электроника', 0.2, 55],
  medherb: ['Полынь', 0.1, 20],
};
for (const [id, [name, weight, value]] of Object.entries(RESOURCE_SPEC)) {
  const it = D.ITEMS[id];
  ok(!!it, `ресурс ${id} не найден`);
  if (!it) continue;
  eq(it.name, name, `${id}.name`);
  eq(it.type, 'resource', `${id}.type`);
  eq(it.category, 'resource', `${id}.category`);
  eq(it.weight, weight, `${id}.weight`);
  eq(it.value, value, `${id}.value`);
  ok(it.stack > 1, `${id}.stack`);
}

const QUEST_SPEC = {
  black_box: ['Чёрный ящик', 0.8, 300],
  caravan_pda: ['КПК каравана', 0.3, 120],
  stash_key: ['Ключ от схрона', 0.1, 80],
  package_granite: ['Посылка для Гранита', 1.2, 100],
  pda_klesh: ['КПК Клеща', 0.3, 150],
  echo_fragment: ['Фрагмент Эха', 0.1, 0],
  key_order: ['Ключ Ордена', 0.1, 0],
  key_syndicate: ['Ключ Синдиката', 0.1, 0],
  key_institute: ['Ключ Института', 0.1, 0],
  key_helios: ['Ключ «Гелиоса»', 0.1, 0],
};
for (const [id, [name, weight, value]] of Object.entries(QUEST_SPEC)) {
  const it = D.ITEMS[id];
  ok(!!it, `квестовый предмет ${id} не найден`);
  if (!it) continue;
  eq(it.name, name, `${id}.name`);
  eq(it.type, 'quest', `${id}.type`);
  eq(it.category, 'quest', `${id}.category`);
  eq(it.weight, weight, `${id}.weight`);
  eq(it.value, value, `${id}.value`);
  eq(it.sellable, false, `${id}.sellable`);
  eq(it.droppable, false, `${id}.droppable`);
  eq(it.stashable, false, `${id}.stashable`);
  eq(it.quest, true, `${id}.quest`);
}

const TROPHY_SPEC = {
  mutant_heart: ['Сердце псевдогиганта', 1.0, 350],
  dog_tail: ['Хвост слепого пса', 0.2, 45],
  boar_tusk: ['Клык кабана', 0.3, 70],
  snork_foot: ['Ступня снорка', 0.2, 90],
  bloodsucker_tentacle: ['Щупальце кровососа', 0.4, 180],
};
for (const [id, [name, weight, value]] of Object.entries(TROPHY_SPEC)) {
  const it = D.ITEMS[id];
  ok(!!it, `трофей ${id} не найден`);
  if (!it) continue;
  eq(it.name, name, `${id}.name`);
  eq(it.type, 'trophy', `${id}.type`);
  eq(it.category, 'trophy', `${id}.category`);
  eq(it.weight, weight, `${id}.weight`);
  eq(it.value, value, `${id}.value`);
}

// общие проверки всех предметов
const catIds = D.ITEM_CATEGORIES.map((c) => c.id);
eq(catIds, ['weapon', 'ammo', 'armor', 'detector', 'artifact', 'consumable', 'resource', 'quest', 'trophy'], 'ITEM_CATEGORIES: порядок');
for (const c of D.ITEM_CATEGORIES) ok(c.name && c.key === c.id, `ITEM_CATEGORIES ${c.id}`);
const allItems = Object.values(D.ITEMS);
eq(allItems.length, 55, 'ITEMS: всего предметов');
eq(D.WEAPONS.length, 7, 'WEAPONS.length');
eq(D.AMMO.length, 3, 'AMMO.length');
eq(D.ARMOR.length, 4, 'ARMOR.length');
eq(D.DETECTORS.length, 3, 'DETECTORS.length');
eq(D.ARTIFACTS.length, 12, 'ARTIFACTS.length');
eq(D.CONSUMABLES.length, 6, 'CONSUMABLES.length');
eq(D.RESOURCES.length, 5, 'RESOURCES.length');
eq(D.QUEST_ITEMS.length, 10, 'QUEST_ITEMS.length');
eq(D.TROPHIES.length, 5, 'TROPHIES.length');
for (const it of allItems) {
  eq(D.ITEMS[it.id], it, `${it.id}: ключ === id`);
  ok(typeof it.name === 'string' && it.name.length > 0, `${it.id}.name`);
  ok(typeof it.icon === 'string' && it.icon.length > 0, `${it.id}.icon`);
  ok(typeof it.desc === 'string' && it.desc.length >= 20, `${it.id}.desc (короткое/пустое)`);
  ok(typeof it.weight === 'number' && it.weight >= 0, `${it.id}.weight`);
  ok(typeof it.value === 'number' && it.value >= 0, `${it.id}.value`);
  ok(typeof it.category === 'string' && catIds.includes(it.category), `${it.id}.category`);
  ok(it.category === it.type || (it.type === 'ammo' && it.category === 'ammo') || (it.type === 'weapon' && it.category === 'weapon'), `${it.id}: category/type`);
  if (it.rarity) ok(['common', 'uncommon', 'rare', 'legendary'].includes(it.rarity), `${it.id}.rarity ${it.rarity}`);
  if (it.type === 'quest') {
    ok(it.sellable === false && it.droppable === false && it.stashable === false, `${it.id}: квестовый нельзя продавать/бросать/в схрон`);
  } else {
    ok(it.sellable !== false || it.id === 'detector', `${it.id}.sellable`);
  }
  if (it.stack !== undefined) ok(Number.isInteger(it.stack) && it.stack >= 1, `${it.id}.stack`);
}
for (const cat of D.ITEM_CATEGORIES) {
  ok(Array.isArray(D.ITEMS_BY_CATEGORY[cat.id]) && D.ITEMS_BY_CATEGORY[cat.id].length > 0, `ITEMS_BY_CATEGORY.${cat.id}`);
}
ok(Object.keys(D.ARTIFACT_ICON_COLORS).length === 12, 'ARTIFACT_ICON_COLORS');
for (const it of D.ARTIFACTS) eq(D.ARTIFACT_ICON_COLORS[it.id], it.glow, `ARTIFACT_ICON_COLORS.${it.id}`);
// квестовые артефакты
ok(D.ITEMS.shard && D.ITEMS.psyshard, 'shard/psyshard на месте');
// стартовый детектор value 0
eq(D.ITEMS.detector.value, 0, 'detector.value');

// ---------- ANOMALIES (§3–§4) ----------
eq(Object.keys(D.ANOMALIES), ['gravity', 'electro', 'thermal', 'acid', 'psi'], 'ANOMALIES: 5 типов');
const ANOMALY_FIELDS = ['name', 'desc', 'color', 'glow', 'damage', 'hazardRadius', 'triggerRadius', 'pulse', 'detector', 'artifactPool', 'hazardType'];
for (const [id, a] of Object.entries(D.ANOMALIES)) {
  for (const f of ANOMALY_FIELDS) ok(f in a, `ANOMALIES.${id}.${f}`);
  eq(a.id, id, `ANOMALIES.${id}.id`);
  ok(a.hazardRadius >= 1.4 && a.hazardRadius <= 2.6, `ANOMALIES.${id}.hazardRadius в 1.4..2.6`);
  ok(a.triggerRadius > a.hazardRadius, `ANOMALIES.${id}: triggerRadius > hazardRadius`);
  ok(a.damage > 0 && a.pulse > 0, `ANOMALIES.${id}: damage/pulse`);
  ok(/^#[0-9a-f]{6}$/i.test(a.color) && /^#[0-9a-f]{6}$/i.test(a.glow), `ANOMALIES.${id}: color/glow hex`);
  ok(Array.isArray(a.artifactPool) && a.artifactPool.length > 0, `ANOMALIES.${id}.artifactPool`);
  for (const art of a.artifactPool) ok(D.ITEMS[art] && D.ITEMS[art].type === 'artifact', `ANOMALIES.${id}: artifactPool ${art}`);
  eq(a.detector, id, `ANOMALIES.${id}.detector`);
  eq(D.ANOMALY_COLORS[id], a.glow, `ANOMALY_COLORS.${id}`);
}
// пулы покрывают все артефакты, кроме crystal (легендарный; входит в psi-пул)
{
  const inPools = new Set(Object.values(D.ANOMALIES).flatMap((a) => a.artifactPool));
  for (const art of D.ARTIFACTS) ok(inPools.has(art.id), `артефакт ${art.id} не входит ни в один artifactPool`);
}

// ---------- ENEMIES (§5) ----------
const ENEMY_SPEC = {
  blind_dog: ['Слепой пёс', 'dog', 34, 5.2, 8, 1.0, 14],
  boar: ['Кабан', 'boar', 90, 4.7, 17, 1.2, 28],
  snork: ['Снорк', 'snork', 62, 5.8, 13, 1.1, 26],
  bloodsucker: ['Кровосос', 'bloodsucker', 135, 4.9, 21, 1.2, 48],
  controller: ['Контролёр', 'controller', 170, 3.2, 16, 11, 80],
  giant: ['Псевдогигант', 'giant', 460, 2.7, 30, 2.0, 160],
  bandit: ['Бандит', 'bandit', 55, 3.7, 9, 10, 22],
  bandit_veteran: ['Бандит-ветеран', 'bandit', 88, 3.8, 13, 12, 38],
  merc: ['Наёмник', 'merc', 82, 4.0, 14, 13, 40],
  order: ['Боец Ордена', 'order', 100, 3.8, 15, 12, 40],
  guardian: ['Страж «Гелиоса»', 'guardian', 150, 4.2, 18, 12, 60],
  baron: ['Барон', 'baron', 340, 3.8, 18, 13, 160],
  echo_guardian: ['Хранитель Эха', 'echo_guardian', 1600, 3.4, 26, 13, 500],
};
eq(Object.keys(D.ENEMIES).length, 13, 'ENEMIES.length');
const ENEMY_FIELDS = ['id', 'name', 'kind', 'faction', 'desc', 'hp', 'speed', 'damage', 'attackRange', 'attackCd', 'windup', 'detect', 'xp', 'money', 'loot', 'radius', 'drawScale', 'palette', 'bodyColor', 'accentColor', 'behavior', 'description'];
const FACTIONS_ENEMY = new Set(['mutant', 'bandit', 'order', 'helios']);
for (const [id, [name, kind, hp, speed, damage, attackRange, xp]] of Object.entries(ENEMY_SPEC)) {
  const e = D.ENEMIES[id];
  ok(!!e, `враг ${id} не найден`);
  if (!e) continue;
  for (const f of ENEMY_FIELDS) ok(f in e, `ENEMIES.${id}.${f}`);
  eq(e.id, id, `ENEMIES.${id}.id`);
  eq(e.name, name, `${id}.name`);
  eq(e.kind, kind, `${id}.kind`);
  eq(e.hp, hp, `${id}.hp`);
  eq(e.speed, speed, `${id}.speed`);
  eq(e.damage, damage, `${id}.damage`);
  eq(e.attackRange, attackRange, `${id}.attackRange`);
  eq(e.xp, xp, `${id}.xp`);
  ok(FACTIONS_ENEMY.has(e.faction), `${id}.faction ${e.faction}`);
  ok(e.attackCd > 0 && e.windup >= 0 && e.detect > 0 && e.radius > 0 && e.drawScale > 0, `${id}: тайминги/радиус`);
  ok(typeof e.desc === 'string' && e.desc.length > 30, `${id}.desc`);
  eq(e.description, e.desc, `${id}.description === desc`);
  ok(typeof e.behavior === 'string' && e.behavior.length > 20, `${id}.behavior`);
  ok(/^#[0-9a-f]{6}$/i.test(e.palette.body) && /^#[0-9a-f]{6}$/i.test(e.palette.accent), `${id}.palette hex`);
  eq(e.bodyColor, e.palette.body, `${id}.bodyColor`);
  eq(e.accentColor, e.palette.accent, `${id}.accentColor`);
  ok(Array.isArray(e.loot), `${id}.loot`);
  for (const l of e.loot) {
    ok(l.id in D.ITEMS, `${id}: лут ${l.id} не существует`);
    ok(l.chance > 0 && l.chance <= 1, `${id}: chance ${l.chance}`);
    ok(Number.isInteger(l.min) && Number.isInteger(l.max) && l.min >= 1 && l.min <= l.max, `${id}: лут ${l.id} min/max`);
  }
  ok(e.money === null || (Array.isArray(e.money) && e.money.length === 2 && e.money[0] <= e.money[1]), `${id}.money`);
  ok(Array.isArray(e.barks) && e.barks.length > 0, `${id}.barks`);
  if (e.repFaction !== null) ok(['free', 'order', 'syndicate', 'institute'].includes(e.repFaction), `${id}.repFaction`);
}
// лут по §5
const lootIds = (id) => D.ENEMIES[id].loot.map((l) => l.id);
for (const [id, ids] of Object.entries({
  blind_dog: ['dog_tail', 'scrap'],
  boar: ['boar_tusk', 'scrap'],
  snork: ['snork_foot', 'cloth'],
  bloodsucker: ['bloodsucker_tentacle', 'medkit'],
  controller: ['electronics', 'antirad'],
  giant: ['mutant_heart', 'parts'],
  baron: ['key_syndicate', 'ammo_762', 'medkit'],
})) {
  for (const x of ids) ok(lootIds(id).includes(x), `лут ${id}: нет ${x}`);
}
eq(D.ENEMIES.giant.loot.find((l) => l.id === 'mutant_heart').chance, 1, 'giant: mutant_heart 100%');
ok(D.ENEMIES.bandit.loot.some((l) => l.id === 'ammo_9mm') && D.ENEMIES.bandit.money, 'bandit: патроны+деньги');
ok(D.ENEMIES.bandit_veteran.loot.some((l) => l.id === 'ammo_762') && D.ENEMIES.bandit_veteran.money, 'bandit_veteran: ammo_762+деньги');
ok(D.ENEMIES.merc.loot.some((l) => l.id === 'ammo_762') && D.ENEMIES.merc.money, 'merc: ammo_762+деньги');
ok(D.ENEMIES.order.friendlyByDefault === true, 'order: friendlyByDefault');
ok(D.ENEMIES.baron.isBoss === true && Array.isArray(D.ENEMIES.baron.phases) && D.ENEMIES.baron.phases.length >= 2, 'baron: босс с фазами');
ok(D.ENEMIES.baron.phases[0].hpMax === 1 && D.ENEMIES.baron.phases.at(-1).hpMin === 0, 'baron: фазы покрывают 0..1');
ok(D.ENEMIES.echo_guardian.isBoss === true && D.ENEMIES.echo_guardian.isFinalBoss === true, 'echo_guardian: финальный босс');
eq(D.ENEMIES.echo_guardian.phases?.length, 3, 'echo_guardian: 3 фазы');
ok(D.ENEMIES.echo_guardian.phases[0].hpMax === 1 && D.ENEMIES.echo_guardian.phases.at(-1).hpMin === 0, 'echo_guardian: фазы покрывают 0..1');
eq(D.ENEMIES.echo_guardian.loot, [], 'echo_guardian: награды сюжетом, loot пуст');
ok(D.ENEMIES.giant.isMiniBoss === true, 'giant: мини-босс');
ok(D.ENEMIES.controller.attackType === 'psi', 'controller: psi');
// barks
for (const k of ['stalker', 'bandit', 'mutant']) {
  ok(Array.isArray(D.BARKS[k]) && D.BARKS[k].length >= 5, `BARKS.${k}`);
  for (const phrase of D.BARKS[k]) ok(typeof phrase === 'string' && phrase.length > 2, `BARKS.${k}: фраза`);
}
eq(D.BARKS.stalker.length >= 10 && D.BARKS.bandit.length >= 10 && D.BARKS.mutant.length >= 8, true, 'BARKS: объём');
// region enemies / bosses
for (const [reg, arr] of Object.entries(D.REGION_ENEMIES)) {
  ok(regionIds.includes(reg), `REGION_ENEMIES: регион ${reg}`);
  for (const e of arr) ok(e in D.ENEMIES, `REGION_ENEMIES.${reg}: ${e}`);
}
for (const [boss, info] of Object.entries(D.BOSS_SPAWNS)) {
  ok(boss in D.ENEMIES, `BOSS_SPAWNS.${boss}`);
  ok(info.poi in poiById, `BOSS_SPAWNS.${boss}.poi`);
  ok(info.region in D.REGION_ENEMIES, `BOSS_SPAWNS.${boss}.region`);
}

// ---------- FACTIONS / NPCS (§6) ----------
const FACTION_SPEC = {
  free: ['Вольные', '#d9b36c', 10],
  order: ['Орден', '#9fb4a8', 0],
  syndicate: ['Синдикат', '#c05a45', -100],
  institute: ['Институт', '#7fa9c9', 0],
};
eq(Object.keys(D.FACTIONS), ['free', 'order', 'syndicate', 'institute'], 'FACTIONS: 4');
for (const [id, [name, color, defaultRep]] of Object.entries(FACTION_SPEC)) {
  const f = D.FACTIONS[id];
  eq(f.id, id, `FACTIONS.${id}.id`);
  eq(f.name, name, `FACTIONS.${id}.name`);
  eq(f.color, color, `FACTIONS.${id}.color`);
  eq(f.defaultRep, defaultRep, `FACTIONS.${id}.defaultRep`);
  ok(f.short && f.desc && f.desc.length > 30, `FACTIONS.${id}: short/desc`);
}
eq(D.REPUTATION.start, { free: 10, order: 0, syndicate: -100, institute: 0 }, 'REPUTATION.start');
eq(D.REPUTATION.orderHostileBelow, -40, 'REPUTATION.orderHostileBelow');
eq(D.REPUTATION.discountMax, 0.15, 'REPUTATION.discountMax');
eq(D.REPUTATION.sellBase, 0.45, 'REPUTATION.sellBase');

const NPC_SPEC = {
  sedoy: {
    name: 'Седой', role: 'Старожил · торговец', faction: 'free', poi: 'base_rubezh',
    services: ['trade', 'quests'],
    shop: ['medkit', 'bandage', 'antirad', 'energy', 'water', 'ration', 'ammo_9mm', 'ammo_12g', 'ammo_762', 'pm', 'vihr', 'saiga', 'jacket', 'combat', 'detector_2'],
    gives: ['side_dogs', 'side_supplies', 'side_caravan', 'side_stash', 'side_medusa'],
  },
  shtil: {
    name: 'Штиль', role: 'Техник · мастерская', faction: 'free', poi: 'base_rubezh',
    services: ['mechanic', 'craft', 'trade', 'quests'],
    shop: ['parts', 'scrap', 'electronics', 'cloth', 'ammo_9mm', 'ammo_12g', 'ammo_762', 'knife'],
    gives: ['side_drone', 'side_emission'],
  },
  pilyulya: {
    name: 'Пилюля', role: 'Полевой медик', faction: 'free', poi: 'base_rubezh',
    services: ['heal', 'trade', 'quests'],
    shop: ['medkit', 'bandage', 'antirad', 'energy', 'water'],
    gives: ['side_medicine'], healCost: 60,
  },
  provodnik: {
    name: 'Проводник', role: 'Проводник', faction: 'free', poi: 'base_rubezh',
    services: ['guide'], shop: [], gives: [],
  },
  voron: {
    name: 'Капитан Ворон', role: 'Орден · комендант "Гранита"', faction: 'order', poi: 'granite',
    services: ['trade', 'quests', 'guide'],
    shop: ['ammo_762', 'ammo_12g', 'medkit', 'bandage', 'antirad', 'combat', 'armor', 'akm', 'svd', 'detector_2'],
    gives: ['side_baron', 'side_giant'],
  },
  veres: {
    name: 'Доктор Верес', role: 'Институт · полевая лаборатория', faction: 'institute', poi: 'institute',
    services: ['trade', 'quests', 'craft', 'guide'],
    shop: ['antirad', 'medkit', 'energy', 'electronics', 'parts', 'detector_2', 'detector_3', 'compass'],
    gives: ['side_psi', 'side_ash'],
  },
};
eq(Object.keys(D.NPCS), Object.keys(NPC_SPEC), 'NPCS: 6 и порядок');
for (const [id, spec] of Object.entries(NPC_SPEC)) {
  const n = D.NPCS[id];
  ok(!!n, `NPC ${id} не найден`);
  if (!n) continue;
  eq(n.id, id, `NPCS.${id}.id`);
  eq(n.name, spec.name, `NPCS.${id}.name`);
  eq(n.role, spec.role, `NPCS.${id}.role`);
  eq(n.faction, spec.faction, `NPCS.${id}.faction`);
  eq(n.poi, spec.poi, `NPCS.${id}.poi`);
  ok(n.poi in poiById, `NPCS.${id}.poi существует`);
  ok(poiById[n.poi].npcs?.includes(id), `NPCS.${id}: POI ${n.poi}.npcs не содержит NPC`);
  eq(n.services, spec.services, `NPCS.${id}.services`);
  eq(n.shop, spec.shop, `NPCS.${id}.shop`);
  eq(n.gives, spec.gives, `NPCS.${id}.gives`);
  for (const itemId of n.shop) ok(itemId in D.ITEMS, `NPCS.${id}: товар ${itemId} не существует`);
  for (const q of n.gives) ok(/^side_/.test(q), `NPCS.${id}.gives: ${q}`);
  ok(typeof n.greeting === 'string' && n.greeting.length > 20, `NPCS.${id}.greeting`);
  ok(typeof n.desc === 'string' && n.desc.length > 30, `NPCS.${id}.desc`);
  ok(Array.isArray(n.smalltalk) && n.smalltalk.length >= 2, `NPCS.${id}.smalltalk`);
  if (id === 'pilyulya') {
    eq(n.healCost, 60, 'pilyulya.healCost');
    ok(n.services.includes('heal'), 'pilyulya: heal');
  } else {
    ok(n.healCost === undefined, `${id}: healCost не нужен`);
  }
  for (const s of n.services) ok(['trade', 'mechanic', 'heal', 'guide', 'craft', 'quests'].includes(s), `NPCS.${id}: сервис ${s}`);
  ok(Object.values(D.FACTIONS).some((f) => f.id === n.faction), `NPCS.${id}: фракция ${n.faction}`);
  const f = D.FACTIONS[n.faction];
  if (f) eq(n.color, f.color, `NPCS.${id}.color = цвет фракции`);
}
// все побочные квесты из §7 раздаются NPC
{
  const allGives = Object.values(D.NPCS).flatMap((n) => n.gives || []);
  for (const q of ['side_dogs', 'side_drone', 'side_supplies', 'side_medicine', 'side_medusa', 'side_baron', 'side_caravan', 'side_stash', 'side_psi', 'side_ash', 'side_emission', 'side_giant']) {
    ok(allGives.includes(q), `квест ${q} не выдан ни одним NPC`);
  }
  eq(new Set(allGives).size, allGives.length, 'gives: без дублей');
}

// ---------- RECIPES (§4) ----------
const RECIPE_SPEC = {
  bandage: [[['cloth', 2]], ['bandage', 1]],
  medkit: [[['bandage', 1], ['medherb', 1], ['cloth', 1]], ['medkit', 1]],
  antirad: [[['medherb', 2]], ['antirad', 1]],
  ammo_9mm: [[['scrap', 2], ['parts', 1]], ['ammo_9mm', 8]],
  ammo_12g: [[['scrap', 3], ['parts', 1]], ['ammo_12g', 4]],
  ammo_762: [[['scrap', 3], ['parts', 2]], ['ammo_762', 6]],
  energy: [[['medherb', 1], ['water', 1]], ['energy', 1]],
};
eq(D.RECIPES.length, 7, 'RECIPES.length');
for (const r of D.RECIPES) {
  const spec = RECIPE_SPEC[r.id];
  ok(!!spec, `рецепт ${r.id}: лишний`);
  if (!spec) continue;
  eq(r.needs, spec[0].map(([id, qty]) => ({ id, qty })), `RECIPES.${r.id}.needs`);
  eq(r.result, { id: spec[1][0], qty: spec[1][1] }, `RECIPES.${r.id}.result`);
  eq(r.station, 'workbench', `RECIPES.${r.id}.station`);
  ok(r.name && r.desc && r.desc.length > 20, `RECIPES.${r.id}: name/desc`);
  for (const n of r.needs) ok(n.id in D.ITEMS, `RECIPES.${r.id}: ингредиент ${n.id}`);
  ok(r.result.id in D.ITEMS, `RECIPES.${r.id}: результат ${r.result.id}`);
}
for (const id of Object.keys(RECIPE_SPEC)) ok(D.RECIPES.some((r) => r.id === id), `рецепт ${id} отсутствует`);

// ---------- UPGRADES ----------
eq(D.UPGRADEABLE_ITEMS, ['pm', 'vihr', 'saiga', 'akm', 'svd', 'groza', 'jacket', 'combat', 'armor', 'exo'], 'UPGRADEABLE_ITEMS');
eq(D.UPGRADES.maxLevel, 3, 'UPGRADES.maxLevel');
eq(D.UPGRADES.baseCost, { weapon: [280, 520, 900], armor: [240, 460, 800] }, 'UPGRADES.baseCost');
eq(D.UPGRADES.effects.weapon, { damage: 0.12, magSize: 0.1, reload: -0.08 }, 'UPGRADES.effects.weapon');
ok(D.UPGRADES.effects.armor.armor > 0 && D.UPGRADES.effects.armor.radResist > 0, 'UPGRADES.effects.armor');
eq(D.UPGRADES.tiers.pm, 1, 'UPGRADES.tiers.pm');
eq(D.UPGRADES.tiers.exo, 4, 'UPGRADES.tiers.exo');
for (const id of D.UPGRADEABLE_ITEMS) {
  const it = D.ITEMS[id];
  ok(!!it, `апгрейд: предмет ${id} не найден`);
  ok(it.type === 'weapon' || it.type === 'armor', `апгрейд: ${id} не оружие/броня`);
  if (it.type === 'weapon') ok(it.id !== 'knife', 'knife не должен улучшаться');
  const info = D.WEAPON_UPGRADES[id];
  ok(!!info, `WEAPON_UPGRADES.${id}`);
  const kind = it.type === 'weapon' ? 'weapon' : 'armor';
  eq(info.kind, kind, `WEAPON_UPGRADES.${id}.kind`);
  eq(info.maxLevel, 3, `WEAPON_UPGRADES.${id}.maxLevel`);
  ok(Array.isArray(info.costs) && info.costs.length === 3, `WEAPON_UPGRADES.${id}.costs`);
  const base = D.UPGRADES.baseCost[kind];
  eq(info.costs, base.map((c) => c * D.UPGRADES.tiers[id]), `WEAPON_UPGRADES.${id}.costs = base*tier`);
  eq(D.getUpgradeCost(id, 1), info.costs[0], `getUpgradeCost(${id},1)`);
  eq(D.getUpgradeCost(id, 3), info.costs[2], `getUpgradeCost(${id},3)`);
  eq(D.getUpgradeCost(id, 4), null, `getUpgradeCost(${id},4)`);
  eq(D.getUpgradeCost(id, 0), null, `getUpgradeCost(${id},0)`);
}
eq(D.getUpgradeCost('knife', 1), null, 'getUpgradeCost(knife)');
eq(D.getUpgradeCost('nope', 1), null, 'getUpgradeCost(nope)');
eq(D.WEAPON_UPGRADES.pm.costs, [280, 520, 900], 'pm: стоимость апгрейда');
eq(D.WEAPON_UPGRADES.akm.costs, [840, 1560, 2700], 'akm: стоимость апгрейда');
eq(D.WEAPON_UPGRADES.exo.costs, [960, 1840, 3200], 'exo: стоимость апгрейда');

// ---------- WEATHER / DIFFICULTIES ----------
eq(Object.keys(D.WEATHER), ['clear', 'overcast', 'rain', 'fog', 'storm'], 'WEATHER: 5 типов');
eq(D.WEATHER_ORDER, ['clear', 'overcast', 'rain', 'fog', 'storm'], 'WEATHER_ORDER');
for (const [id, w] of Object.entries(D.WEATHER)) {
  eq(w.id, id, `WEATHER.${id}.id`);
  ok(w.name && w.icon && w.desc && w.desc.length > 20, `WEATHER.${id}: name/icon/desc`);
  ok(w.ambient && typeof w.ambient === 'object', `WEATHER.${id}.ambient`);
  for (const k of ['light', 'fog', 'rain', 'clouds', 'wind', 'visibility']) ok(typeof w.ambient[k] === 'number', `WEATHER.${id}.ambient.${k}`);
  ok(typeof w.ambient.thunder === 'boolean', `WEATHER.${id}.ambient.thunder`);
  ok(typeof w.ambient.audio === 'string' && w.ambient.audio.length > 0, `WEATHER.${id}.ambient.audio`);
}
eq(Object.keys(D.DIFFICULTIES), ['normal', 'hard'], 'DIFFICULTIES: 2');
eq(D.DIFFICULTY_ORDER, ['normal', 'hard'], 'DIFFICULTY_ORDER');
eq(D.DIFFICULTIES.normal.name, 'Сталкер', 'normal.name');
eq(D.DIFFICULTIES.hard.name, 'Хардкор', 'hard.name');
eq(D.DIFFICULTIES.normal.enemyDamageMult, 1.0, 'normal.enemyDamageMult');
eq(D.DIFFICULTIES.hard.enemyDamageMult, 1.3, 'hard.enemyDamageMult');
eq(D.DIFFICULTIES.hard.emissionIntervalMult, 0.85, 'hard.emissionIntervalMult (чаще на 15%)');
ok(D.DIFFICULTIES.hard.sellMult < D.DIFFICULTIES.normal.sellMult, 'hard.sellMult ниже');
ok(D.DIFFICULTIES.normal.desc && D.DIFFICULTIES.hard.desc, 'DIFFICULTIES.desc');

// ---------- PERKS ----------
eq(D.PERKS.length, 10, 'PERKS.length');
const PERK_KEYS = new Set(['maxHealth', 'stamina', 'speed', 'damage', 'crit', 'radResist', 'anomalyResist', 'carry', 'detect', 'regen', 'lootBonus']);
const perkIds = new Set();
for (const p of D.PERKS) {
  ok(!perkIds.has(p.id), `PERKS: дубль ${p.id}`);
  perkIds.add(p.id);
  ok(p.id && p.name && p.icon && p.desc && p.desc.length > 25, `PERK ${p.id}: поля`);
  ok([1, 2, 3].includes(p.tier), `PERK ${p.id}.tier`);
  ok(p.effects && Object.keys(p.effects).length > 0, `PERK ${p.id}.effects`);
  for (const k of Object.keys(p.effects)) {
    ok(PERK_KEYS.has(k), `PERK ${p.id}: эффект ${k} не из списка`);
    ok(typeof p.effects[k] === 'number', `PERK ${p.id}: эффект ${k} должен быть числом`);
  }
  ok(p.cost >= 1 && p.minLevel >= 1, `PERK ${p.id}: cost/minLevel`);
}
{
  const used = new Set(D.PERKS.flatMap((p) => Object.keys(p.effects)));
  for (const k of ['maxHealth', 'stamina', 'speed', 'damage', 'crit', 'radResist', 'anomalyResist', 'carry', 'detect', 'regen', 'lootBonus']) {
    ok(used.has(k), `PERKS: ни один перк не использует ${k}`);
  }
}

// ---------- TIPS ----------
ok(Array.isArray(D.TIPS), 'TIPS');
ok(D.TIPS.length >= 12 && D.TIPS.length <= 15, `TIPS.length = ${D.TIPS.length} (нужно 12–15)`);
ok(new Set(D.TIPS).size === D.TIPS.length, 'TIPS: без дублей');
for (const t of D.TIPS) ok(typeof t === 'string' && t.length >= 35 && t.length <= 200, `TIPS: длина "${t.slice(0, 40)}…"`);

// ---------- START_LOADOUT (§3/§6) ----------
const L = D.START_LOADOUT;
eq(L.money, 350, 'START_LOADOUT.money');
eq(L.health, 100, 'START_LOADOUT.health');
eq(L.stamina, 100, 'START_LOADOUT.stamina');
eq(L.radiation, 0, 'START_LOADOUT.radiation');
eq(L.level, 1, 'START_LOADOUT.level');
eq(L.xp, 0, 'START_LOADOUT.xp');
eq(L.position, { x: 53, y: 259 }, 'START_LOADOUT.position');
eq(L.weaponSlots, ['pm', null], 'START_LOADOUT.weaponSlots');
eq(L.activeSlot, 0, 'START_LOADOUT.activeSlot');
eq(L.loadedMags, { pm: 8 }, 'START_LOADOUT.loadedMags');
eq(L.melee, 'knife', 'START_LOADOUT.melee');
eq(L.armor, 'jacket', 'START_LOADOUT.armor');
eq(L.detector, 'detector', 'START_LOADOUT.detector');
eq(L.artifacts, [null, null, null], 'START_LOADOUT.artifacts');
eq(L.inventory, [
  { id: 'medkit', qty: 2 },
  { id: 'bandage', qty: 3 },
  { id: 'antirad', qty: 1 },
  { id: 'energy', qty: 1 },
  { id: 'ammo_9mm', qty: 32 },
  { id: 'ration', qty: 1 },
], 'START_LOADOUT.inventory');
eq(L.inventoryMap, { medkit: 2, bandage: 3, antirad: 1, energy: 1, ammo_9mm: 32, ration: 1 }, 'START_LOADOUT.inventoryMap');
eq(L.reputation, D.REPUTATION.start, 'START_LOADOUT.reputation');
eq(L.equipment, {
  weaponSlots: ['pm', null], activeSlot: 0, loadedMags: { pm: 8 }, melee: 'knife', armor: 'jacket', detector: 'detector', artifacts: [null, null, null],
}, 'START_LOADOUT.equipment');
for (const it of [...L.inventory, ...Object.entries(L.inventoryMap).map(([id, qty]) => ({ id, qty }))]) {
  ok(it.id in D.ITEMS, `START_LOADOUT: предмет ${it.id}`);
  if (it.id in D.ITEMS && D.ITEMS[it.id].stack) ok(it.qty <= D.ITEMS[it.id].stack, `START_LOADOUT: ${it.id} qty > stack`);
}
eq(L.weaponSlots[0], 'pm', 'старт: pm в слоте 1');
ok(L.loadedMags.pm <= D.ITEMS.pm.magSize, 'старт: патронов в магазине <= magSize');
for (const id of [L.melee, L.armor, L.detector]) ok(id in D.ITEMS, `START_LOADOUT: экипировка ${id}`);
for (const k of Object.keys(L.quickItems)) ok(k in D.ITEMS && D.ITEMS[k].quick === true, `START_LOADOUT.quickItems: ${k}`);

// ---------- GAMEPLAY (§3) ----------
eq(D.GAMEPLAY.player.walkSpeed, 4.8, 'GAMEPLAY.walkSpeed');
eq(D.GAMEPLAY.player.runSpeed, 6.8, 'GAMEPLAY.runSpeed');
eq(D.GAMEPLAY.player.dodgeSpeed, 10, 'GAMEPLAY.dodgeSpeed');
eq(D.GAMEPLAY.player.dodgeTime, 0.16, 'GAMEPLAY.dodgeTime');
eq(D.GAMEPLAY.player.dodgeCooldown, 1.2, 'GAMEPLAY.dodgeCooldown');
eq(D.GAMEPLAY.player.dodgeStamina, 18, 'GAMEPLAY.dodgeStamina');
eq(D.GAMEPLAY.player.staminaDrain, 14, 'GAMEPLAY.staminaDrain');
eq(D.GAMEPLAY.player.staminaRegen, 18, 'GAMEPLAY.staminaRegen');
eq(D.GAMEPLAY.bolt.cooldown, 0.7, 'GAMEPLAY.bolt.cooldown');
eq(D.GAMEPLAY.bolt.flightTime, 0.45, 'GAMEPLAY.bolt.flightTime');
eq(D.GAMEPLAY.bolt.disarmTime, 1.5, 'GAMEPLAY.bolt.disarmTime');
eq(D.GAMEPLAY.emission.firstDelay, 210, 'GAMEPLAY.emission.firstDelay');
eq(D.GAMEPLAY.emission.intervalMin, 300, 'GAMEPLAY.emission.intervalMin');
eq(D.GAMEPLAY.emission.intervalMax, 420, 'GAMEPLAY.emission.intervalMax');
eq(D.GAMEPLAY.emission.warning, 35, 'GAMEPLAY.emission.warning');
eq(D.GAMEPLAY.emission.active, 18, 'GAMEPLAY.emission.active');
eq(D.GAMEPLAY.time.secondsPerHour, 45, 'GAMEPLAY.time.secondsPerHour');

// ---------- итог ----------
console.log(`\n${failures === 0 ? 'OK' : 'FAILED'}: проверок ${checks}, ошибок ${failures}`);
process.exit(failures === 0 ? 0 : 1);
