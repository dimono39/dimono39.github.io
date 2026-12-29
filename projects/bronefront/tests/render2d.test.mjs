/*
 * БРОНЕФРОНТ — автотесты 2D-рендерера «ШТАБ» (Node, без браузера).
 *   node tests/render2d.test.mjs   (из projects/bronefront)
 *
 * Canvas 2D подменяется лёгким shim-контекстом: проверяем контрактный API,
 * устойчивость к пустым/битым данным, отсутствие мутаций game, камеру,
 * screenToWorld/mapMove, качество, пулы эффектов и совместную работу с настоящим core.
 */
import assert from 'node:assert/strict';
import { Render2D } from '../js/render2d.js';
import { Game } from '../js/core.js';
import { ARENA, OBSTACLES, TANKS, ENEMIES, GATES, RULES } from '../js/content.js';

/* ─────────────── минимальный shim DOM/Canvas 2D ─────────────── */

const noop = () => {};
function makeCtx(canvas) {
  const grad = { addColorStop: noop };
  const state = {
    canvas, fillStyle: '#000', strokeStyle: '#000', lineWidth: 1, globalAlpha: 1, font: '10px sans-serif',
    textAlign: 'left', textBaseline: 'alphabetic', lineCap: 'butt', lineJoin: 'miter', globalCompositeOperation: 'source-over',
    lineDashOffset: 0, imageSmoothingEnabled: true, shadowBlur: 0, shadowColor: 'transparent'
  };
  const impl = {
    measureText: (t) => ({ width: String(t).length * 6 }),
    createLinearGradient: () => grad,
    createRadialGradient: () => grad,
    createPattern: () => ({}),
    createImageData: (w, h) => ({ data: new Uint8ClampedArray(Math.max(1, w * h * 4)), width: w, height: h }),
    getImageData: (x, y, w, h) => ({ data: new Uint8ClampedArray(Math.max(1, w * h * 4)), width: w, height: h }),
    setTransform: noop, resetTransform: noop,
    getLineDash: () => []
  };
  return new Proxy(state, {
    get(t, p) {
      if (p in t) return t[p];
      if (p in impl) return impl[p];
      if (p === 'then') return undefined;
      return noop;
    },
    set(t, p, v) { t[p] = v; return true; }
  });
}
function makeCanvas(w = 300, h = 150) {
  const c = {
    width: w, height: h, clientWidth: w, clientHeight: h, style: {},
    getContext() { if (!this._ctx) this._ctx = makeCtx(this); return this._ctx; }
  };
  return c;
}
globalThis.document = {
  createElement(tag) { assert.equal(tag, 'canvas'); return makeCanvas(1, 1); }
};

/* ─────────────── вспомогательные генераторы состояния ─────────────── */

function rng32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function makeObstacles(destroyed = []) {
  const dead = new Set(destroyed);
  return OBSTACLES.map((o) => ({
    ...o, hp: dead.has(o.id) ? 0 : (o.type === 'bunker' ? Infinity : 100),
    maxHp: o.type === 'bunker' ? Infinity : 100, alive: !dead.has(o.id),
    destructible: o.type !== 'bunker', hitFlash: 0
  }));
}

function makeEnemy(id, type, x, y, extra = {}) {
  const def = ENEMIES[type];
  return {
    id, type, def, boss: !!def.boss, alive: true, x, y, angle: 0.4, turretAngle: 0.5,
    radius: def.radius, vx: 20, vy: -10, speed: def.speed, hp: def.maxHp * 0.7, maxHp: def.maxHp,
    hitFlash: 0, recoil: 0, spawnAge: 3, radialCharge: 0, enraged: false, phase2: false, phase3: false, orbitDir: 1, ...extra
  };
}

function makePlayer(tankId = 'strela', x = 1200, y = 1300) {
  const def = TANKS[tankId];
  return {
    id: 'player', tankId, type: tankId, x, y, angle: -Math.PI / 2, turretAngle: -Math.PI / 2,
    radius: def.radius, vx: 40, vy: -30, speed: def.speed, maxHp: def.maxHp, hp: def.maxHp * 0.7,
    damage: def.damage, reload: def.reload, shellSpeed: def.shellSpeed, splash: def.splash,
    reloadLeft: 0.2, recoil: 0.3, hitFlash: 0.4, invuln: 0, alive: true, rageTimer: 0,
    smokeCooldownLeft: 0, smokeCooldownMax: 15, smokeDuration: 4.8, smokeRadius: 170,
    stacks: { damage: 0, reload: 0, hull: 0, speed: 0, splash: 0, smoke: 0, repair: 0 }
  };
}

function makeGame(over = {}) {
  return {
    phase: 'playing', started: true, wave: 3, tankId: 'strela', tank: TANKS.strela,
    difficulty: 'veteran', diff: { score: 1, enemyHp: 1, enemyDamage: 1, enemySpeed: 1 },
    player: makePlayer(),
    enemies: [
      makeEnemy('enemy-1', 'scout', 1400, 1000),
      makeEnemy('enemy-2', 'line', 900, 1100, { hp: 50 }),
      makeEnemy('enemy-3', 'heavy', 1500, 1400),
      makeEnemy('enemy-4', 'mortar', 800, 1000),
      makeEnemy('enemy-5', 'goliath', 1440, 1030, { radialCharge: 0.5, phase2: true, band: 1 })
    ],
    shells: [
      { id: 's1', kind: 'shell', team: 'player', ownerType: 'player', x: 1300, y: 1200, prevX: 1290, prevY: 1215, vx: 600, vy: -700, radius: 5, size: 7, damage: 25, splash: 82 },
      { id: 's2', kind: 'shell', team: 'enemy', ownerType: 'heavy', x: 1460, y: 1380, prevX: 1450, prevY: 1390, vx: -200, vy: -300, radius: 5, size: 10, damage: 20, splash: 90 },
      { id: 'm1', kind: 'mortar', team: 'enemy', ownerType: 'mortar', x: 1200, y: 1300, prevX: 1190, prevY: 1310, startX: 880, startY: 1000, targetX: 1300, targetY: 1380, t: 0.6, flightTime: 1.45, radius: 7, size: 9, damage: 26, splash: 128 }
    ],
    smokes: [{ id: 'sm1', x: 1000, y: 1200, radius: 170, life: 2.4, maxLife: 4.8, age: 1.2 }],
    pickups: [
      { id: 'p1', type: 'repair', x: 1100, y: 1250, radius: 26, age: 2, life: 16 },
      { id: 'p2', type: 'rage', x: 1320, y: 1280, radius: 26, age: 1, life: 17 }
    ],
    obstacles: makeObstacles(['container-sw', 'barrel-5', 'bar-se']).map((o) => (o.id === 'container-se' ? { ...o, hp: 40 } : o)),
    pendingSpawns: [
      { id: 'enemy-90', type: 'line', x: 1200, y: 1700, delay: 0.8, boss: false },
      { id: 'enemy-91', type: 'goliath', x: 1200, y: 100, delay: 1.6, boss: true }
    ],
    upgradeChoices: [],
    stats: { score: 1200, kills: 4, shots: 10, hits: 6, bossKills: 0, time: 42, wave: 3, maxCombo: 2 },
    combo: 2, comboTimer: 2, comboMult: 1.2, waveClearPending: false,
    debug: {}
  };
}

function deepFreeze(obj, seen = new Set()) {
  if (!obj || typeof obj !== 'object' || seen.has(obj)) return obj;
  seen.add(obj);
  for (const k of Object.keys(obj)) deepFreeze(obj[k], seen);
  return Object.freeze(obj);
}

function view(w = 1440, h = 900, dpr = 1, quality = 'high') {
  const canvas = makeCanvas(w, h);
  const v = new Render2D(canvas, { quality });
  v.resize(w, h, dpr);
  return { v, canvas };
}

const frames = (v, game, n, dt = 1 / 60, frame = {}) => {
  for (let i = 0; i < n; i++) {
    const t = i * dt;
    v.render(game, dt, { time: t, aim: { x: 1360, y: 1100 }, paused: false, reducedMotion: false, ...frame });
  }
};

const ALL_EVENTS = [
  ['shot', { team: 'player', ownerType: 'player', x: 1229, y: 1290, angle: -1.05 }],
  ['shot', { team: 'enemy', ownerType: 'scout', x: 1420, y: 1065, angle: 2.25 }],
  ['shot', { team: 'enemy', ownerType: 'goliath', x: 1405, y: 1080, angle: 2.29, fan: 3 }],
  ['shot', { team: 'enemy', ownerType: 'mortar', kind: 'mortar', x: 880, y: 1015, targetX: 1300, targetY: 1400, flightTime: 1.45, angle: 0.9 }],
  ['impact', { x: 1400, y: 1100, radius: 82, kind: 'shell', team: 'player', ownerType: 'player' }],
  ['impact', { x: 1300, y: 1400, radius: 128, kind: 'mortar', team: 'enemy', ownerType: 'mortar' }],
  ['impact', { x: 1420, y: 1290, radius: 152, kind: 'barrel', team: 'neutral', ownerType: 'barrel' }],
  ['hit', { target: 'enemy', x: 1400, y: 1042, damage: 25, enemyType: 'scout', id: 'enemy-1' }],
  ['hit', { target: 'obstacle', x: 1200, y: 1160, damage: 25, obstacleType: 'barricade', id: 'bar-center-s' }],
  ['enemy_destroyed', { id: 'enemy-1', enemyType: 'scout', x: 1400, y: 1042, score: 120, baseScore: 100, combo: 2, comboMult: 1.2, boss: false }],
  ['enemy_destroyed', { id: 'enemy-5', enemyType: 'goliath', x: 1440, y: 1030, score: 2400, baseScore: 2000, combo: 3, comboMult: 1.4, boss: true, tier: 1 }],
  ['enemy_spawned', { id: 'enemy-70', enemyType: 'line', boss: false, x: 1200, y: 1700 }],
  ['player_damaged', { amount: 14, hp: 56, maxHp: 100, x: 1200, y: 1300, source: 'mortar' }],
  ['player_died', { x: 1200, y: 1300 }],
  ['obstacle_destroyed', { id: 'container-se', obstacleType: 'container', x: 2000, y: 1400, w: 230, h: 104 }],
  ['obstacle_destroyed', { id: 'barrel-6', obstacleType: 'barrel', x: 1420, y: 1290, w: 44, h: 44 }],
  ['boss_phase', { phase: 2, x: 1440, y: 1030 }],
  ['boss_phase', { phase: 'enraged', x: 1440, y: 1030 }],
  ['boss_charge', { x: 1440, y: 1030, duration: 0.95 }],
  ['boss_volley', { x: 1440, y: 1030, count: 12 }],
  ['pickup_spawned', { id: 'p9', pickupType: 'rage', x: 1300, y: 1200 }],
  ['pickup_collected', { pickupType: 'repair', x: 1300, y: 1200, hp: 82, score: 0 }],
  ['smoke_used', { x: 1200, y: 1220, radius: 170, duration: 4.8 }],
  ['wave_start', { wave: 5, boss: true, composition: { goliath: 1 }, tier: 1 }],
  ['wave_clear', { wave: 4, bonus: 500 }],
  ['upgrade_offer', { wave: 5, choices: ['damage', 'hull', 'smoke'] }],
  ['upgrade_chosen', { id: 'damage', stacks: 1 }],
  ['combo_reset', { reason: 'timeout' }],
  ['gameover', { summary: {} }],
  ['unknown_future_event', { foo: 1 }]
];

let passed = 0;
function test(name, fn) {
  try {
    fn();
    passed++;
    console.log('  ok  ' + name);
  } catch (e) {
    console.error('FAIL  ' + name + '\n      ' + (e && e.stack || e));
    process.exitCode = 1;
  }
}

/* ─────────────── тесты ─────────────── */

console.log('\nrender2d.test.mjs — Canvas 2D «ШТАБ»');

test('экспорт и публичный API по контракту', () => {
  assert.equal(typeof Render2D, 'function');
  const { v } = view();
  for (const m of ['resize', 'render', 'handleEvent', 'screenToWorld', 'mapMove', 'orbit', 'setQuality', 'destroy']) {
    assert.equal(typeof v[m], 'function', `метод ${m}`);
  }
  assert.equal(v.orbit(0.016, 1), undefined);
  v.destroy();
});

test('mapMove: экранный вектор (y вверх) → мировой (север = −y)', () => {
  const { v } = view();
  assert.deepEqual(v.mapMove({ x: 1, y: 1 }), { x: 1, y: -1 });
  assert.deepEqual(v.mapMove({ x: -1, y: 0 }), { x: -1, y: 0 });
  assert.deepEqual(v.mapMove({ x: 0, y: 0.5 }), { x: 0, y: -0.5 });
  assert.deepEqual(v.mapMove({}), { x: 0, y: 0 });
  assert.deepEqual(v.mapMove(null), { x: 0, y: 0 });
  assert.ok(Object.values(v.mapMove({ x: NaN, y: 'x' })).every(Number.isFinite));
  v.destroy();
});

test('screenToWorld: камера инициализируется по игроку, координаты конечны и в арене', () => {
  const { v } = view();
  const game = makeGame();
  const center = v.screenToWorld(720, 450, game);
  assert.ok(Number.isFinite(center.x) && Number.isFinite(center.y));
  assert.ok(Math.abs(center.x - 1200) < 40, 'центр экрана ≈ игрок по x: ' + center.x);
  assert.ok(Math.abs(center.y - 1300) < 40, 'центр экрана ≈ игрок по y: ' + center.y);
  const corner = v.screenToWorld(-9999, -9999, game);
  assert.ok(corner.x >= 0 && corner.x <= ARENA.width && corner.y >= 0 && corner.y <= ARENA.height, 'клампится в арену');
  const bad = v.screenToWorld(NaN, undefined, game);
  assert.ok(Number.isFinite(bad.x) && Number.isFinite(bad.y), 'без NaN');
  // после рендера: центр экрана ≈ cam; точка игрока переводится туда-обратно
  frames(v, game, 40);
  const back = v.screenToWorld((game.player.x - v.cam.x) * v.zoom + 720, (game.player.y - v.cam.y) * v.zoom + 450, game);
  assert.ok(Math.abs(back.x - game.player.x) < 1 && Math.abs(back.y - game.player.y) < 1, 'обратное преобразование');
  v.destroy();
});

test('масштаб камеры: десктоп ≈1500×950 мира, портрет — ширина ≈900–1000', () => {
  const d = view(1440, 900, 1);
  const visW = 1440 / d.v.zoom, visH = 900 / d.v.zoom;
  assert.ok(visW > 1400 && visW < 1650, 'desktop width ' + visW.toFixed(0));
  assert.ok(visH > 900 && visH < 1020, 'desktop height ' + visH.toFixed(0));
  d.v.destroy();
  const m = view(390, 844, 2);
  const mw = 390 / m.v.zoom;
  assert.ok(mw > 900 && mw < 1000, 'portrait width ' + mw.toFixed(1));
  assert.ok(844 / m.v.zoom > 1800, 'портрет видит всю высоту арены');
  assert.ok(m.v._dpr <= 2, 'DPR clamp ≤ 2');
  m.v.destroy();
  for (const [w, h] of [[1024, 768], [844, 390], [768, 1024], [1920, 1080], [320, 568]]) {
    const x = view(w, h, 2);
    assert.ok(Number.isFinite(x.v.zoom) && x.v.zoom > 0.25 && x.v.zoom <= 1.05, `${w}×${h} zoom ${x.v.zoom}`);
    x.v.destroy();
  }
});

test('камера плавно следует за игроком, учитывает look-ahead и клампится к арене', () => {
  const { v } = view();
  const game = makeGame();
  frames(v, game, 90);
  const cam0 = { x: v.cam.x, y: v.cam.y };
  // игрок в углу: камера не должна выйти за арену
  game.player.x = 80; game.player.y = 80;
  game.enemies = [];
  game.aim = { x: 20, y: 20 };
  frames(v, game, 240, 1 / 60, { aim: { x: 20, y: 20 } });
  const halfW = 1440 / (2 * v.zoom), halfH = 900 / (2 * v.zoom);
  assert.ok(v.cam.x - halfW >= -20, 'левый край не уходит за арену: ' + (v.cam.x - halfW));
  assert.ok(v.cam.y - halfH >= -20, 'верхний край: ' + (v.cam.y - halfH));
  assert.ok(cam0.x !== v.cam.x || cam0.y !== v.cam.y, 'камера движется');
  assert.ok(Number.isFinite(v.cam.x) && Number.isFinite(v.cam.y));
  // прицел вправо-вверх должен давать положительный look-ahead по x и отрицательный по y
  game.player.x = 1200; game.player.y = 1100; game.player.vx = 0; game.player.vy = 0;
  frames(v, game, 400, 1 / 60, { aim: { x: 1900, y: 500 } });
  assert.ok(v.cam.x > 1200 + 20, 'look-ahead к прицелу по x: ' + (v.cam.x - 1200).toFixed(1));
  assert.ok(v.cam.y < 1100 - 10, 'look-ahead к прицелу по y: ' + (v.cam.y - 1100).toFixed(1));
  // dt=0 (пауза): камера не движется
  const c1 = { x: v.cam.x, y: v.cam.y };
  frames(v, game, 5, 0, { aim: { x: 300, y: 300 }, paused: true });
  assert.deepEqual({ x: v.cam.x, y: v.cam.y }, c1);
  v.destroy();
});

test('рендер устойчив: пустые массивы, битые поля, все фазы, первый кадр', () => {
  const { v } = view();
  // совсем пустой объект
  for (const g of [{}, { player: null }, { enemies: null, shells: undefined, smokes: 0, obstacles: 'x', pickups: null, pendingSpawns: {} }]) {
    v.render(g, 0.016, { time: 0.1, aim: { x: 1, y: 2 } });
  }
  const base = makeGame();
  for (const phase of ['idle', 'playing', 'choice', 'gameover']) {
    const g = { ...base, phase, enemies: [], shells: [], smokes: [], pickups: [], pendingSpawns: [], upgradeChoices: phase === 'choice' ? ['damage', 'hull'] : [] };
    frames(v, g, 12);
    v.render({ ...g, player: { ...g.player, alive: false, hp: 0 } }, 0.016, { time: 5, aim: null, reducedMotion: true, paused: true });
  }
  // «мусорные» сущности не должны ронять рендер
  const junk = {
    ...base, phase: 'playing',
    enemies: [null, {}, { id: 'x', type: 'unknown', x: NaN, y: undefined, hp: NaN, maxHp: undefined }, makeEnemy('ok', 'scout', 900, 900)],
    shells: [null, {}, { kind: 'mortar' }, { kind: 'shell', team: 'player' }],
    smokes: [null, {}, { id: 's', x: NaN }],
    pickups: [null, {}, { id: 'p', type: 'unknown' }],
    pendingSpawns: [null, {}, { id: 'q', type: 'unknown' }],
    obstacles: [null, { id: 'ob', type: 'barrel', x: NaN, y: NaN, alive: true }],
    player: { ...base.player, x: NaN, y: undefined, angle: undefined, turretAngle: null, hp: NaN, maxHp: 0, splash: undefined },
    aim: { x: NaN, y: undefined }
  };
  frames(v, junk, 5, 1 / 60, { aim: { x: NaN, y: 'x' } });
  // первый кадр до start(): phase idle, без игрока
  v.render({ phase: 'idle', enemies: [], shells: [], smokes: [], pickups: [], obstacles: [], pendingSpawns: [] }, 0.016, { time: 0, aim: { x: 1200, y: 1100 } });
  assert.ok(Number.isFinite(v.cam.x) && Number.isFinite(v.cam.y));
  v.destroy();
});

test('рендер и handleEvent не мутируют game (глубокий freeze)', () => {
  const { v } = view();
  const game = deepFreeze(makeGame());
  for (let i = 0; i < 3; i++) frames(v, game, 20);
  for (const [type, payload] of ALL_EVENTS) v.handleEvent(Object.freeze({ type, ...payload }));
  frames(v, game, 20);
  assert.ok(v.stats().parts > 0, 'эффекты созданы');
  v.destroy();
});

test('handleEvent: все события контракта, мусор и вызовы до первого рендера', () => {
  const { v } = view();
  for (const [type, payload] of ALL_EVENTS) {
    assert.doesNotThrow(() => v.handleEvent({ type, ...payload }), 'событие ' + type);
  }
  for (const bad of [null, undefined, {}, { type: 42 }, { type: 'impact' }, { type: 'shot' }, { type: 'enemy_destroyed' }, { type: 'obstacle_destroyed' }]) {
    assert.doesNotThrow(() => v.handleEvent(bad));
  }
  const game = makeGame();
  frames(v, game, 30);
  assert.ok(v.stats().parts <= v._partCap(), 'пул частиц ограничен');
  v.destroy();
});

test('пулы эффектов ограничены при длительном обстреле', () => {
  const { v } = view();
  const game = makeGame();
  for (let i = 0; i < 160; i++) {
    v.handleEvent({ type: 'impact', x: 900 + (i % 7) * 90, y: 1100 + (i % 5) * 60, radius: 60 + (i % 4) * 30, kind: i % 9 === 0 ? 'barrel' : 'shell', team: 'enemy', ownerType: 'heavy' });
    if (i % 3 === 0) v.handleEvent({ type: 'shot', team: 'player', ownerType: 'player', x: 1200, y: 1280, angle: 0.5 });
    if (i % 11 === 0) v.handleEvent({ type: 'enemy_destroyed', id: 'e' + i, enemyType: 'goliath', boss: true, x: 1440, y: 1030, score: 2400 });
    frames(v, game, 3);
  }
  const s = v.stats();
  assert.ok(s.parts <= v._partCap(), `parts ${s.parts} ≤ cap ${v._partCap()}`);
  assert.ok(s.emitters <= 9, 'emitters ≤ 9: ' + s.emitters);
  assert.ok(s.texts <= 20, 'texts ≤ 20: ' + s.texts);
  assert.ok(s.craters <= 64, 'craters ≤ 64: ' + s.craters);
  assert.ok(s.wrecks <= 36, 'wrecks ≤ 36: ' + s.wrecks);
  frames(v, game, 600);
  assert.ok(v.stats().parts < 60, 'частицы затухают: ' + v.stats().parts);
  v.destroy();
});

test('setQuality на лету: DPR/размеры/частицы; неизвестное качество игнорируется', () => {
  const { v, canvas } = view(1440, 900, 2, 'high');
  assert.equal(canvas.width, 2880);
  assert.ok(v._dpr <= 2);
  v.setQuality('low');
  assert.equal(v.quality, 'low');
  assert.equal(canvas.width, 1440, 'low: DPR=1, canvas 1440px');
  assert.equal(v._partCap(), 170);
  v.setQuality('medium');
  assert.equal(v.quality, 'medium');
  assert.equal(canvas.width, 2160, 'medium: DPR=1.5');
  assert.equal(v._partCap(), 340);
  v.setQuality('bogus');
  assert.equal(v.quality, 'medium', 'неизвестное качество не меняет режим');
  v.setQuality('high');
  assert.equal(canvas.width, 2880);
  const game = makeGame();
  for (const q of ['low', 'medium', 'high']) {
    v.setQuality(q);
    frames(v, game, 6);
    assert.ok(Number.isFinite(v.zoom));
  }
  v.destroy();
});

test('resize: смена размеров/DPR и обратно без ошибок; canvas = CSS × DPR', () => {
  const { v, canvas } = view(1440, 900, 1);
  assert.equal(canvas.width, 1440);
  v.resize(390, 844, 2);
  assert.equal(canvas.width, 780);
  assert.equal(canvas.height, 1688);
  assert.ok(v.zoom < 0.5, 'портретный зум');
  const game = makeGame();
  frames(v, game, 10);
  v.resize(1024, 768, 1.5);
  assert.equal(canvas.width, 1536);
  frames(v, game, 10);
  v.resize(1440, 900, 1);
  frames(v, game, 10);
  assert.ok(v.cam.x >= 0 && v.cam.x <= ARENA.width && v.cam.y >= 0 && v.cam.y <= ARENA.height);
  v.resize(0, 0, 0);
  assert.doesNotThrow(() => v.render(game, 0.016, { time: 1 }));
  v.destroy();
});

test('reducedMotion: тряска отключена, вспышки ослаблены', () => {
  const { v } = view();
  const game = makeGame();
  frames(v, game, 10);
  v.handleEvent({ type: 'impact', x: 1300, y: 1300, radius: 152, kind: 'barrel', team: 'neutral', ownerType: 'barrel' });
  frames(v, game, 4, 1 / 60, { reducedMotion: false });
  const shakeNormal = v.shake;
  v.shake = 0; v.shakeX = 0; v.shakeY = 0;
  // main передаёт reducedMotion в render; событие приходит перед рендером кадра → сначала кадр с флагом
  frames(v, game, 1, 1 / 60, { reducedMotion: true });
  v.shake = 0; v.shakeX = 0; v.shakeY = 0;
  v.handleEvent({ type: 'impact', x: 1300, y: 1300, radius: 152, kind: 'barrel', team: 'neutral', ownerType: 'barrel' });
  frames(v, game, 4, 1 / 60, { reducedMotion: true });
  assert.ok(shakeNormal > 0.5, 'обычная тряска есть: ' + shakeNormal);
  assert.equal(v.shake, 0, 'при reducedMotion тряска не накапливается');
  assert.ok(Math.abs(v.shakeX) + Math.abs(v.shakeY) < 0.01);
  v.destroy();
});

test('destroy: идемпотентен, освобождает состояние, методы после destroy безопасны', () => {
  const { v, canvas } = view();
  const game = makeGame();
  frames(v, game, 20);
  v.destroy();
  assert.equal(v.destroyed, true);
  assert.equal(v.ctx, null);
  assert.equal(v.parts.length, 0);
  assert.equal(v.emitters.length, 0);
  assert.equal(canvas.width, 1);
  assert.doesNotThrow(() => v.destroy());
  assert.doesNotThrow(() => v.render(game, 0.016, { time: 1, aim: { x: 1, y: 1 } }));
  assert.doesNotThrow(() => v.handleEvent({ type: 'impact', x: 1, y: 1, radius: 100 }));
  assert.doesNotThrow(() => v.resize(800, 600, 1));
  assert.doesNotThrow(() => v.setQuality('low'));
  const sw = v.screenToWorld(10, 10, game);
  assert.ok(Number.isFinite(sw.x) && Number.isFinite(sw.y));
});

test('интеграция с настоящим core.Game: 6 секунд боя без исключений и NaN', () => {
  const rng = rng32(0xc0ffee);
  const game = new Game({ tankId: 'bastion', difficulty: 'veteran', rng, emit: (ev) => events.push(ev) });
  const events = [];
  let origEmit = null;
  const { v } = view();
  v.resize(1440, 900, 1);
  game.start();
  const dt = 1 / 60;
  let t = 0;
  const aim = { x: 1400, y: 1000 };
  for (let i = 0; i < 360; i++) {
    t += dt;
    // простая «игра»: едем по кругу и стреляем в сторону прицела
    const move = { x: Math.cos(t * 0.9) * 0.6, y: -0.5 + Math.sin(t * 0.9) * 0.4 };
    game.update(dt, { move, aim, fire: i % 30 < 18, smoke: i % 140 === 20 });
    while (events.length) v.handleEvent(events.shift());
    v.render(game, dt, { time: t, aim, paused: false, reducedMotion: false });
    assert.ok(Number.isFinite(v.cam.x) && Number.isFinite(v.cam.y), 'камера конечна на кадре ' + i);
    assert.ok(game.phase === 'playing' || game.phase === 'choice' || game.phase === 'gameover', 'фаза ' + game.phase);
  }
  const s = v.stats();
  assert.ok(v.parts.length <= v._partCap());
  assert.ok(Number.isFinite(game.player.x) && Number.isFinite(game.player.y), 'core-состояние не испорчено');
  assert.ok(s.cam.x >= 0 && s.cam.x <= ARENA.width && s.cam.y >= 0 && s.cam.y <= ARENA.height);
  assert.ok(game.stats.shots > 0, 'игрок успел выстрелить');
  // добиваем волну через QA-хук и проверяем фазу выбора
  game.debug.killAllEnemies();
  for (let i = 0; i < 90; i++) {
    game.update(1 / 60, { move: { x: 0, y: 0 }, aim, fire: false, smoke: false });
    while (events.length) v.handleEvent(events.shift());
    v.render(game, 1 / 60, { time: t + i / 60, aim, paused: false, reducedMotion: false });
  }
  assert.ok(game.phase === 'choice', 'после зачистки волны phase=choice: ' + game.phase);
  if (game.upgradeChoices.length) {
    assert.equal(game.chooseUpgrade(game.upgradeChoices[0]), true);
    for (let i = 0; i < 40; i++) {
      game.update(1 / 60, { move: { x: 0, y: 0 }, aim, fire: false, smoke: false });
      while (events.length) v.handleEvent(events.shift());
      v.render(game, 1 / 60, { time: t + 1 + i / 60, aim, paused: false, reducedMotion: false });
    }
    assert.equal(game.phase, 'playing');
  }
  v.destroy();
});

console.log(`\n${passed} тестов пройдено${process.exitCode ? ', ЕСТЬ ОШИБКИ' : ''}.\n`);
