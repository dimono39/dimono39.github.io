/*
 * БРОНЕФРОНТ — автотесты симуляции (js/core.js).
 * Запуск:  node tests/core.test.mjs   (из каталога projects/bronefront)
 *
 * Тесты чёрно-ящичные там, где это возможно: управляют игру только через
 * start/update/chooseUpgrade/getSummary/debug и события. Валидатор событий
 * (assertValidEvent) вызывается на КАЖДОМ событии любого теста: схема, обязательные поля
 * и отсутствие NaN/Infinity проверяются сквозным образом.
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import { performance } from 'node:perf_hooks';
import { Game } from '../js/core.js';
import {
  ARENA,
  GATES,
  OBSTACLE_TYPES,
  OBSTACLES,
  TANKS,
  ENEMIES,
  DIFFICULTIES,
  UPGRADES,
  UPGRADE_ORDER,
  RULES
} from '../js/content.js';

// ─────────────────────────────────────────────────────────────────────────────
// Общие помощники
// ─────────────────────────────────────────────────────────────────────────────

const DT = 1 / 60;
const W = ARENA.width;
const H = ARENA.height;
const ALL_UPGRADES = { damage: 0, reload: 0, hull: 0, speed: 0, splash: 0, smoke: 0, repair: 0 };

function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function dist(ax, ay, bx, by) {
  return Math.hypot(ax - bx, ay - by);
}

function distPointAABB(px, py, o) {
  const cx = Math.max(o.x - o.w / 2, Math.min(px, o.x + o.w / 2));
  const cy = Math.max(o.y - o.h / 2, Math.min(py, o.y + o.h / 2));
  return Math.hypot(px - cx, py - cy);
}

function assertFiniteValue(value, path) {
  if (typeof value === 'number') {
    assert.ok(Number.isFinite(value), `${path}: нечисловое значение (${value})`);
  } else if (typeof value === 'undefined') {
    assert.fail(`${path}: undefined`);
  } else if (Array.isArray(value)) {
    value.forEach((v, i) => assertFiniteValue(v, `${path}[${i}]`));
  } else if (value && typeof value === 'object') {
    for (const k of Object.keys(value)) assertFiniteValue(value[k], `${path}.${k}`);
  }
}

const SUMMARY_KEYS = [
  'accuracy', 'bossKills', 'difficulty', 'difficultyId', 'hits', 'kills',
  'maxCombo', 'score', 'shots', 'tankId', 'time', 'wave'
];
const ENEMY_TYPES = ['scout', 'line', 'heavy', 'mortar', 'goliath'];
const COMPOSITION_KEYS = ['goliath', 'heavy', 'line', 'mortar', 'scout'];
const EVENT_TYPES = [
  'wave_start', 'wave_clear', 'upgrade_offer', 'upgrade_chosen', 'enemy_spawned', 'shot',
  'impact', 'hit', 'enemy_destroyed', 'player_damaged', 'player_died', 'gameover',
  'obstacle_destroyed', 'boss_phase', 'boss_charge', 'boss_volley', 'pickup_spawned',
  'pickup_collected', 'smoke_used', 'combo_reset'
];

/** Проверка схемы и обязательных полей события (контракт 4.5). Бросает assert при нарушении. */
function assertValidEvent(ev) {
  assert.ok(ev && typeof ev === 'object' && !Array.isArray(ev), 'событие должно быть объектом');
  assert.equal(typeof ev.type, 'string', 'event.type');
  assertFiniteValue(ev, `event ${ev.type}`);
  switch (ev.type) {
    case 'wave_start':
      assert.ok(Number.isInteger(ev.wave) && ev.wave >= 1);
      assert.equal(typeof ev.boss, 'boolean');
      assert.deepEqual(Object.keys(ev.composition).sort(), COMPOSITION_KEYS);
      for (const k of COMPOSITION_KEYS) assert.ok(Number.isInteger(ev.composition[k]) && ev.composition[k] >= 0, `composition.${k}`);
      assert.equal(ev.boss, ev.composition.goliath > 0, 'boss === (goliath > 0)');
      assert.ok(Number.isFinite(ev.tier));
      break;
    case 'wave_clear':
      assert.ok(Number.isInteger(ev.wave));
      assert.ok(Number.isFinite(ev.bonus) && ev.bonus >= 0);
      break;
    case 'upgrade_offer':
      assert.ok(Number.isInteger(ev.wave));
      assert.ok(Array.isArray(ev.choices) && ev.choices.length <= 3);
      assert.equal(new Set(ev.choices).size, ev.choices.length, 'choices без повторов');
      for (const id of ev.choices) assert.ok(UPGRADES[id], `неизвестное улучшение ${id}`);
      break;
    case 'upgrade_chosen':
      assert.ok(UPGRADES[ev.id], `неизвестное улучшение ${ev.id}`);
      assert.ok(Number.isInteger(ev.stacks) && ev.stacks >= 1);
      break;
    case 'enemy_spawned':
      assert.equal(typeof ev.id, 'string');
      assert.ok(ENEMY_TYPES.includes(ev.enemyType), `enemyType ${ev.enemyType}`);
      assert.equal(typeof ev.boss, 'boolean');
      assert.equal(ev.boss, ev.enemyType === 'goliath');
      break;
    case 'shot':
      assert.ok(['player', 'enemy'].includes(ev.team));
      assert.ok(['player', 'scout', 'line', 'heavy', 'mortar', 'goliath'].includes(ev.ownerType));
      break;
    case 'impact':
      assert.ok(['shell', 'mortar', 'barrel'].includes(ev.kind), `impact.kind ${ev.kind}`);
      assert.ok(ev.radius > 0);
      assert.equal(typeof ev.team, 'string');
      assert.equal(typeof ev.ownerType, 'string');
      break;
    case 'hit':
      assert.ok(['enemy', 'obstacle'].includes(ev.target));
      assert.ok(ev.damage >= 0);
      if (ev.target === 'enemy') {
        assert.ok(ENEMY_TYPES.includes(ev.enemyType));
        assert.equal(typeof ev.boss, 'boolean');
        assert.equal(typeof ev.id, 'string');
      } else {
        assert.ok(['container', 'barricade', 'barrel'].includes(ev.obstacleType), `obstacleType ${ev.obstacleType}`);
        assert.equal(typeof ev.id, 'string');
      }
      break;
    case 'enemy_destroyed':
      assert.equal(typeof ev.id, 'string');
      assert.ok(ENEMY_TYPES.includes(ev.enemyType));
      assert.ok(ev.score >= 0 && ev.baseScore > 0);
      assert.ok(Number.isInteger(ev.combo) && ev.combo >= 1);
      assert.ok(ev.comboMult >= 1 - 1e-9 && ev.comboMult <= RULES.comboCap + 1e-9);
      assert.equal(typeof ev.boss, 'boolean');
      if (ev.boss) assert.ok(Number.isFinite(ev.tier) && ev.tier >= 1);
      break;
    case 'player_damaged':
      assert.ok(ev.amount > 0, 'amount > 0');
      assert.ok(ev.hp >= 0 && ev.maxHp > 0);
      assert.equal(typeof ev.source, 'string');
      break;
    case 'player_died':
      break;
    case 'gameover':
      assert.ok(ev.summary && typeof ev.summary === 'object');
      assert.deepEqual(Object.keys(ev.summary).sort(), SUMMARY_KEYS);
      assertFiniteValue(ev.summary, 'gameover.summary');
      break;
    case 'obstacle_destroyed':
      assert.equal(typeof ev.id, 'string');
      assert.ok(['container', 'barricade', 'barrel'].includes(ev.obstacleType), `obstacleType ${ev.obstacleType}`);
      assert.ok(ev.w > 0 && ev.h > 0);
      break;
    case 'boss_phase':
      assert.ok([2, 3, 'enraged'].includes(ev.phase));
      break;
    case 'boss_charge':
      assert.ok(ev.duration > 0);
      break;
    case 'boss_volley':
      assert.ok(Number.isInteger(ev.count) && ev.count >= 12);
      break;
    case 'pickup_spawned':
      assert.equal(typeof ev.id, 'string');
      assert.ok(['repair', 'rage'].includes(ev.pickupType));
      break;
    case 'pickup_collected':
      assert.ok(['repair', 'rage'].includes(ev.pickupType));
      assert.ok(ev.hp >= 0);
      assert.ok(ev.score >= 0);
      break;
    case 'smoke_used':
      assert.ok(ev.radius > 0 && ev.duration > 0);
      break;
    case 'combo_reset':
      assert.ok(['timeout', 'damage'].includes(ev.reason));
      break;
    default:
      assert.fail(`неизвестный тип события: ${ev.type}`);
  }
}

/** Создать игру с детерминированным rng и записью/валидацией событий. */
function makeGame({ tankId = 'strela', difficulty = 'veteran', seed = 1, rng } = {}) {
  const events = [];
  const game = new Game({
    tankId,
    difficulty,
    rng: typeof rng === 'function' ? rng : mulberry32(seed),
    emit: (ev) => {
      assertValidEvent(ev);
      events.push(ev);
    }
  });
  return { game, events };
}

/** Управление «стоять и смотреть вперёд». */
function idle(game, extra = {}) {
  return {
    move: { x: 0, y: 0 },
    aim: { x: game.player.x + 1, y: game.player.y },
    fire: false,
    smoke: false,
    ...extra
  };
}

/** Прокрутить seconds секунд (шаг dt), пока фаза playing. Возвращает фактически прошедшее время. */
function runFor(game, seconds, controls, dt = DT) {
  const n = Math.max(1, Math.round(seconds / dt));
  let t = 0;
  for (let i = 0; i < n; i++) {
    if (game.phase !== 'playing') break;
    game.update(dt, typeof controls === 'function' ? controls(game) : controls);
    t += dt;
  }
  return t;
}

/** Дойти до фазы choice: убрать всех врагов/pending и прокрутить задержку 0.7 с. */
function toChoice(game, controls) {
  if (game.phase === 'choice') return;
  assert.equal(game.phase, 'playing', 'toChoice: игра должна быть в фазе playing');
  game.debug.killAllEnemies();
  let guard = 0;
  while (game.phase === 'playing' && guard++ < 400) {
    game.update(DT, typeof controls === 'function' ? controls(game) : controls || idle(game));
  }
  assert.equal(game.phase, 'choice', 'toChoice: фаза choice не наступила');
}

/** Выбрать конкретное улучшение (список выбора подменяется, чтобы тест не зависел от rng). */
function applyUpgrade(game, id, controls) {
  if (game.phase !== 'choice') toChoice(game, controls);
  assert.ok(UPGRADES[id] && id in game.player.stacks, `неизвестное улучшение ${id}`);
  assert.ok(game.player.stacks[id] < UPGRADES[id].max, `улучшение ${id} уже на максимуме`);
  game.upgradeChoices = [id];
  assert.equal(game.chooseUpgrade(id), true, `chooseUpgrade(${id}) должен вернуть true`);
}

/** Свежая игра в фазе playing, где весь стартовый состав убран (pending очищен), игрок бессмертен. */
function cleanArena(opts = {}) {
  const ctx = makeGame(opts);
  const { game } = ctx;
  game.start();
  game.debug.godMode(true);
  game.pendingSpawns = [];
  for (const e of game.enemies) e.alive = false;
  game.enemies = [];
  game.shells = [];
  return ctx;
}

/** Замороженный враг (не двигается, не стреляет), чтобы не мешал сцене. */
function frozenEnemy(game, type, x, y) {
  const e = game.debug.spawnEnemy(type, x, y);
  assert.ok(e, `не удалось заспавнить ${type}`);
  e.speed = 0;
  e.vx = 0;
  e.vy = 0;
  e.reloadLeft = 999;
  return e;
}

/** Синтетический вражеский снаряд (для точных проверок урона/столкновений). */
let synthSeq = 0;
function enemyShell(game, x, y, { vx = 0, vy = 0, damage = 9, splash = 36, radius = 5, ownerType = 'scout', kind = 'shell' } = {}) {
  const s = {
    id: `test-shell-${++synthSeq}`, kind, team: 'enemy', ownerType,
    x, y, prevX: x, prevY: y, vx, vy, radius, size: 6, damage, splash, age: 0
  };
  game.shells.push(s);
  return s;
}

/** Синтетический миномётный снаряд. */
function mortarShell(game, { sx, sy, tx, ty, flightTime = 0.1, damage = 26, splash = 128 } = {}) {
  const s = {
    id: `test-mortar-${++synthSeq}`, kind: 'mortar', team: 'enemy', ownerType: 'mortar',
    x: sx, y: sy, prevX: sx, prevY: sy, startX: sx, startY: sy, targetX: tx, targetY: ty,
    t: 0, flightTime, radius: 7, size: 9, damage, splash, age: 0
  };
  game.shells.push(s);
  return s;
}

/** Полная проверка инвариантов состояния: finite, границы, отсутствие пересечений, согласованность. */
function assertGameState(game, label = 'state') {
  const p = game.player;
  for (const k of ['x', 'y', 'angle', 'turretAngle', 'radius', 'vx', 'vy', 'speed', 'maxHp', 'hp', 'damage', 'reload', 'shellSpeed', 'splash', 'reloadLeft', 'recoil', 'hitFlash', 'invuln', 'rageTimer', 'smokeCooldownLeft', 'smokeCooldownMax', 'smokeDuration', 'smokeRadius']) {
    assert.ok(Number.isFinite(p[k]), `${label}: player.${k} = ${p[k]}`);
  }
  assert.ok(p.hp >= 0 && p.hp <= p.maxHp + 1e-9, `${label}: hp ${p.hp}/${p.maxHp}`);
  assert.ok(p.x >= p.radius + 10 - 0.1 && p.x <= W - p.radius - 10 + 0.1, `${label}: player.x=${p.x}`);
  assert.ok(p.y >= p.radius + 10 - 0.1 && p.y <= H - p.radius - 10 + 0.1, `${label}: player.y=${p.y}`);
  for (const k of ['score', 'kills', 'shots', 'hits', 'bossKills', 'time', 'wave', 'maxCombo']) {
    assert.ok(Number.isFinite(game.stats[k]), `${label}: stats.${k}=${game.stats[k]}`);
  }
  assert.ok(game.stats.hits <= game.stats.shots, `${label}: hits>shots`);
  assert.ok(game.combo >= 0 && Number.isInteger(game.combo));
  assert.ok(game.comboMult >= 1 - 1e-9 && game.comboMult <= RULES.comboCap + 1e-9, `${label}: comboMult=${game.comboMult}`);
  assert.ok(game.comboTimer >= 0 && game.comboTimer <= RULES.comboWindow + 1e-9, `${label}: comboTimer=${game.comboTimer}`);
  assert.ok(game.stats.maxCombo >= game.combo);

  for (const o of game.obstacles) {
    assert.ok(Number.isFinite(o.x) && Number.isFinite(o.y) && Number.isFinite(o.w) && Number.isFinite(o.h));
    assert.ok(o.hitFlash >= 0 && o.hitFlash <= 1 + 1e-9);
    if (o.destructible) {
      assert.ok(Number.isFinite(o.hp) && o.hp >= 0 && o.hp <= o.maxHp + 1e-9, `${label}: obstacle ${o.id} hp=${o.hp}`);
    } else {
      assert.equal(o.alive, true, `${label}: несокрушимое укрытие ${o.id} мертво`);
    }
    if (!o.alive) assert.equal(o.hp, 0, `${label}: мёртвое укрытие ${o.id} c hp=${o.hp}`);
  }

  const bodies = [];
  if (p.alive) bodies.push(p);
  for (const e of game.enemies) {
    assert.equal(e.alive, true, `${label}: мёртвый враг ${e.id} остался в массиве`);
    for (const k of ['x', 'y', 'angle', 'turretAngle', 'radius', 'vx', 'vy', 'speed', 'hp', 'maxHp', 'hitFlash', 'recoil', 'spawnAge', 'radialCharge', 'damage', 'reloadLeft']) {
      assert.ok(Number.isFinite(e[k]), `${label}: enemy ${e.id}.${k} = ${e[k]}`);
    }
    assert.ok(e.hp > 0 && e.hp <= e.maxHp + 1e-9, `${label}: enemy ${e.id} hp=${e.hp}/${e.maxHp}`);
    assert.ok(e.x >= e.radius + 10 - 0.3 && e.x <= W - e.radius - 10 + 0.3, `${label}: enemy ${e.id}.x=${e.x}`);
    assert.ok(e.y >= e.radius + 10 - 0.3 && e.y <= H - e.radius - 10 + 0.3, `${label}: enemy ${e.id}.y=${e.y}`);
    assert.ok(e.radialCharge >= 0 && e.radialCharge <= 0.95 + 1e-9, `${label}: radialCharge=${e.radialCharge}`);
    bodies.push(e);
  }
  for (const b of bodies) {
    for (const o of game.obstacles) {
      if (!o.alive) continue;
      assert.ok(distPointAABB(b.x, b.y, o) >= b.radius - 0.7, `${label}: тело (${b.id || b.type}) внутри укрытия ${o.id}`);
    }
  }
  for (let i = 0; i < bodies.length; i++) {
    for (let j = i + 1; j < bodies.length; j++) {
      const gap = Math.hypot(bodies[i].x - bodies[j].x, bodies[i].y - bodies[j].y) - bodies[i].radius - bodies[j].radius;
      assert.ok(gap >= -1.0, `${label}: танки пересекаются (gap=${gap.toFixed(2)})`);
    }
  }

  for (const s of game.shells) {
    for (const k of ['x', 'y', 'prevX', 'prevY', 'radius', 'damage', 'splash']) assert.ok(Number.isFinite(s[k]), `${label}: shell ${s.id}.${k}`);
    assert.ok(s.x > -45 && s.x < W + 45 && s.y > -45 && s.y < H + 45, `${label}: shell ${s.id} вне арены`);
    if (s.kind === 'mortar') {
      for (const k of ['startX', 'startY', 'targetX', 'targetY', 'flightTime']) assert.ok(Number.isFinite(s[k]));
      assert.ok(s.t >= 0 && s.t <= 1 + 1e-9 && s.flightTime > 0);
    } else {
      assert.ok(Number.isFinite(s.vx) && Number.isFinite(s.vy));
    }
  }
  for (const sm of game.smokes) {
    for (const k of ['x', 'y', 'radius', 'life', 'maxLife', 'age']) assert.ok(Number.isFinite(sm[k]));
    assert.ok(sm.life > 0 && sm.age >= 0 && sm.radius > 0);
  }
  for (const pk of game.pickups) {
    for (const k of ['x', 'y', 'radius', 'age', 'life']) assert.ok(Number.isFinite(pk[k]));
    assert.ok(pk.life > 0 && pk.age >= 0 && pk.radius === RULES.pickupRadius);
    assert.ok(pk.x >= 0 && pk.x <= W && pk.y >= 0 && pk.y <= H);
  }
  for (const ps of game.pendingSpawns) {
    for (const k of ['x', 'y', 'delay']) assert.ok(Number.isFinite(ps[k]), `${label}: pending.${k}`);
    assert.ok(ps.x >= 0 && ps.x <= W && ps.y >= 0 && ps.y <= H);
    assert.equal(typeof ps.id, 'string');
  }
  if (game.phase === 'choice') {
    assert.ok(Array.isArray(game.upgradeChoices));
  } else {
    assert.equal(game.upgradeChoices.length, 0, `${label}: upgradeChoices должен быть пуст вне choice`);
  }
  if (game.phase === 'gameover') {
    assert.equal(p.alive, false);
    assert.equal(p.hp, 0);
  }
  if (game.phase === 'playing') assert.equal(p.alive, true);
  assert.ok(['idle', 'playing', 'choice', 'gameover'].includes(game.phase));
}

// ─────────────────────────────────────────────────────────────────────────────
// 1. Старт, начальное состояние, контрактные поля
// ─────────────────────────────────────────────────────────────────────────────

test('старт и начальное состояние: поля, укрытия, игрок, start()', () => {
  const { game, events } = makeGame({ seed: 3 });
  assert.equal(game.phase, 'idle');
  assert.equal(game.started, false);
  assert.equal(game.wave, 1);
  assert.equal(game.tankId, 'strela');
  assert.equal(game.tank, TANKS.strela);
  assert.equal(game.difficulty, 'veteran');
  assert.equal(game.diff, DIFFICULTIES.veteran);
  assert.deepEqual(game.enemies, []);
  assert.deepEqual(game.shells, []);
  assert.deepEqual(game.smokes, []);
  assert.deepEqual(game.pickups, []);
  assert.deepEqual(game.pendingSpawns, []);
  assert.deepEqual(game.upgradeChoices, []);
  assert.equal(game.waveClearPending, false);
  assert.equal(game.combo, 0);
  assert.equal(game.comboTimer, 0);
  assert.equal(game.comboMult, 1);
  assert.deepEqual(game.stats, { score: 0, kills: 0, shots: 0, hits: 0, bossKills: 0, time: 0, wave: 1, maxCombo: 0 });
  assert.equal(events.length, 0, 'конструктор не эмитит событий');

  // Игрок: контрактные поля и стартовые значения (раздел 4.3, 4.8)
  const p = game.player;
  assert.equal(p.id, 'player');
  assert.equal(p.tankId, 'strela');
  assert.equal(p.type, 'strela');
  assert.equal(p.x, ARENA.playerSpawn.x);
  assert.equal(p.y, ARENA.playerSpawn.y);
  assert.equal(p.angle, ARENA.playerSpawn.angle);
  assert.equal(p.turretAngle, ARENA.playerSpawn.angle);
  assert.equal(p.radius, TANKS.strela.radius);
  assert.equal(p.vx, 0);
  assert.equal(p.vy, 0);
  assert.equal(p.speed, TANKS.strela.speed);
  assert.equal(p.maxHp, TANKS.strela.maxHp);
  assert.equal(p.hp, TANKS.strela.maxHp);
  assert.equal(p.damage, TANKS.strela.damage);
  assert.equal(p.reload, TANKS.strela.reload);
  assert.equal(p.shellSpeed, TANKS.strela.shellSpeed);
  assert.equal(p.splash, TANKS.strela.splash);
  assert.equal(p.reloadLeft, 0);
  assert.equal(p.recoil, 0);
  assert.equal(p.hitFlash, 0);
  assert.equal(p.invuln, 0);
  assert.equal(p.alive, true);
  assert.equal(p.rageTimer, 0);
  assert.equal(p.smokeCooldownLeft, 0);
  assert.equal(p.smokeCooldownMax, RULES.smokeCooldown);
  assert.equal(p.smokeDuration, RULES.smokeDuration);
  assert.equal(p.smokeRadius, RULES.smokeRadius);
  assert.deepEqual(p.stacks, ALL_UPGRADES);

  // Укрытия: копия OBSTACLES с состоянием, не те же объекты
  assert.equal(game.obstacles.length, OBSTACLES.length);
  game.obstacles.forEach((o, i) => {
    const src = OBSTACLES[i];
    const def = OBSTACLE_TYPES[src.type];
    assert.notEqual(o, src, 'укрытия — копии, а не ссылки на content');
    assert.equal(o.id, src.id);
    assert.equal(o.type, src.type);
    assert.equal(o.x, src.x);
    assert.equal(o.y, src.y);
    assert.equal(o.w, src.w);
    assert.equal(o.h, src.h);
    assert.equal(o.alive, true);
    assert.equal(o.hitFlash, 0);
    assert.equal(o.destructible, !!def.destructible);
    if (def.destructible) {
      assert.equal(o.hp, def.hp);
      assert.equal(o.maxHp, def.hp);
    } else {
      assert.equal(o.hp, Infinity);
      assert.equal(o.maxHp, Infinity);
    }
    assert.equal(o.blocksLos, def.blocksLos !== false);
  });
  assert.equal(game.obstacles.find((o) => o.id === 'container-se').hp, 180);
  assert.equal(game.obstacles.find((o) => o.id === 'bar-center-n').hp, 86);
  assert.equal(game.obstacles.find((o) => o.id === 'barrel-1').hp, 24);
  assert.equal(game.obstacles.find((o) => o.id === 'barrel-1').blocksLos, false);
  assert.equal(game.obstacles.find((o) => o.id === 'bunker-center').destructible, false);

  // getSummary в idle
  const s0 = game.getSummary();
  assert.deepEqual(Object.keys(s0).sort(), SUMMARY_KEYS);
  assert.equal(s0.tankId, 'strela');
  assert.equal(s0.difficulty, DIFFICULTIES.veteran.name);
  assert.equal(s0.difficultyId, 'veteran');
  assert.equal(s0.score, 0);
  assert.equal(s0.wave, 1);
  assert.equal(s0.kills, 0);
  assert.equal(s0.shots, 0);
  assert.equal(s0.hits, 0);
  assert.equal(s0.accuracy, 0);
  assert.equal(s0.time, 0);
  assert.equal(s0.maxCombo, 0);
  assert.equal(s0.bossKills, 0);

  // update в idle — no-op
  game.update(0.05, { move: { x: 1, y: 0 }, aim: { x: 1500, y: 1300 }, fire: true, smoke: true });
  game.update(1, {});
  assert.equal(game.stats.time, 0);
  assert.equal(game.player.x, ARENA.playerSpawn.x);
  assert.equal(events.length, 0);

  // start(): волна 1, wave_start, pendingSpawns
  game.start();
  assert.equal(game.phase, 'playing');
  assert.equal(game.started, true);
  assert.equal(game.wave, 1);
  assert.equal(events.length, 1);
  const ws = events[0];
  assert.equal(ws.type, 'wave_start');
  assert.equal(ws.wave, 1);
  assert.equal(ws.boss, false);
  assert.equal(ws.tier, 1);
  assert.deepEqual(ws.composition, { scout: 3, line: 0, heavy: 0, mortar: 0, goliath: 0 });

  assert.equal(game.pendingSpawns.length, 3);
  const gateSet = new Set(GATES.map((g) => `${g.x},${g.y}`));
  game.pendingSpawns.forEach((ps, i) => {
    assert.equal(typeof ps.id, 'string');
    assert.equal(ps.type, 'scout');
    assert.equal(ps.boss, false);
    assert.ok(Math.abs(ps.delay - (RULES.enemySpawnDelay + i * RULES.enemySpawnGap)) < 1e-9, `delay ${i}`);
    assert.ok(gateSet.has(`${ps.x},${ps.y}`), 'точка выхода — из GATES');
    assert.ok(dist(ps.x, ps.y, game.player.x, game.player.y) >= 560, 'ворота не ближе 560 к игроку');
  });
  assert.equal(new Set(game.pendingSpawns.map((ps) => ps.id)).size, 3, 'id выходов уникальны');

  // повторный start() — no-op
  const evCount = events.length;
  const snapshot = JSON.stringify(game.pendingSpawns);
  game.start();
  assert.equal(events.length, evCount);
  assert.equal(JSON.stringify(game.pendingSpawns), snapshot);

  // Неверные tankId/difficulty — разумный fallback; конструктор без аргументов работает
  const g2 = new Game({ tankId: 'nope', difficulty: 'nope' });
  assert.equal(g2.tankId, 'strela');
  assert.equal(g2.difficulty, 'veteran');
  assert.equal(g2.phase, 'idle');
  const g3 = new Game();
  assert.equal(g3.phase, 'idle');
  assert.equal(g3.tankId, 'strela');
  assert.equal(g3.difficulty, 'veteran');
  assert.equal(typeof g3.debug.damagePlayer, 'function');
});

// ─────────────────────────────────────────────────────────────────────────────
// 2. Устойчивость update к мусорным dt/controls
// ─────────────────────────────────────────────────────────────────────────────

test('update: мусорные dt/controls не ломают состояние; dt>0.05 клампится; fallback прицела', () => {
  const { game, events } = makeGame({ seed: 2 });
  game.start();

  // Нулевой / отрицательный / нечисловой dt — игнор
  for (const bad of [0, -0, -0.05, NaN, Infinity, -Infinity, '0.05', null, undefined]) {
    game.update(bad, { move: { x: 1, y: 0 }, fire: true, smoke: true });
  }
  assert.equal(game.stats.time, 0);
  assert.equal(game.player.x, ARENA.playerSpawn.x);
  assert.equal(game.player.reloadLeft, 0);
  assert.equal(events.filter((e) => e.type === 'shot').length, 0);

  // dt > 0.05 — клампится к 0.05
  game.update(5, {});
  assert.ok(Math.abs(game.stats.time - 0.05) < 1e-12, `time=${game.stats.time}`);

  // Отсутствующие/мусорные controls
  const weird = [
    undefined,
    null,
    {},
    { move: null },
    { move: { x: NaN, y: 'a' }, aim: { x: null, y: undefined }, fire: 0, smoke: 0 },
    { move: { x: 1e9, y: -1e9 }, aim: { x: Infinity, y: 'b' }, fire: true, smoke: true },
    { move: { x: -0.3, y: 0.2 }, aim: { x: 100, y: 100 }, fire: 'yes', smoke: 'no' }
  ];
  for (const c of weird) {
    assert.doesNotThrow(() => game.update(0.016, c));
  }
  assertFiniteValue({ p: { x: game.player.x, y: game.player.y, a: game.player.angle, t: game.player.turretAngle, vx: game.player.vx, vy: game.player.vy } }, 'player');
  assertGameState(game, 'после мусорных controls');

  // Без aim огонь идёт по текущему направлению башни (fallback)
  const ctx = makeGame({ seed: 5 });
  ctx.game.start();
  ctx.game.player.turretAngle = 0;
  ctx.game.player.angle = 0;
  ctx.game.update(0.016, { fire: true });
  assert.equal(ctx.game.stats.shots, 1);
  const shot = ctx.events.find((e) => e.type === 'shot');
  assert.equal(shot.angle, 0);
  const sh = ctx.game.shells[0];
  assert.ok(sh.vx > 900 && Math.abs(sh.vy) < 1e-6, 'снаряд летит вперёд по turretAngle');

  // Вектор хода длиннее 1 нормализуется: скорость не превышает speed
  const ctx2 = makeGame({ seed: 6 });
  ctx2.game.start();
  ctx2.game.player.x = 1000;
  ctx2.game.player.y = 1650;
  runFor(ctx2.game, 1.2, { move: { x: 5, y: 0 }, aim: { x: 1100, y: 1650 }, fire: false, smoke: false });
  assert.ok(Math.hypot(ctx2.game.player.vx, ctx2.game.player.vy) <= ctx2.game.player.speed + 0.5);
  assert.equal(ctx2.game.player.speed, TANKS.strela.speed);
  // update в choice / gameover — no-op (см. тесты фаз), idle — проверено в первом тесте
});

// ─────────────────────────────────────────────────────────────────────────────
// 3. Движение: разгон, торможение, доворот корпуса и башни
// ─────────────────────────────────────────────────────────────────────────────

test('движение: векторный разгон/торможение, доворот корпуса и башни, нормализация диагонали', () => {
  const { game } = makeGame({ seed: 4 });
  game.start();
  const p = game.player;
  p.x = 1000;
  p.y = 1650;
  p.angle = 0;
  p.vx = 0;
  p.vy = 0;

  // Плавный разгон: за один кадр скорость не скачет сразу до максимума
  game.update(0.01, { move: { x: 1, y: 0 }, aim: { x: 1300, y: 1650 }, fire: false, smoke: false });
  assert.ok(p.vx > 0 && p.vx < p.speed, `vx=${p.vx} должен быть между 0 и speed`);
  assert.ok(Math.abs(p.angle) < 1e-9);

  runFor(game, 1.2, { move: { x: 1, y: 0 }, aim: { x: 1300, y: 1650 } });
  assert.ok(Math.abs(p.vx - p.speed) < 0.5, `вышел на скорость: vx=${p.vx}`);
  assert.ok(Math.abs(p.vy) < 0.5);
  assert.ok(p.x + p.y > 1000 + 1650 + 150, 'танк реально проехал вперёд');

  // Торможение после отпускания хода
  const xStop = p.x;
  runFor(game, 0.5, { move: { x: 0, y: 0 }, aim: { x: 1300, y: 1650 } });
  assert.ok(Math.hypot(p.vx, p.vy) < 0.5, 'остановился');
  assert.ok(p.x - xStop < 40, `короткий тормозной путь (${(p.x - xStop).toFixed(1)})`);

  // Диагональ: |v| ≈ speed, не √2·speed
  const ctx2 = makeGame({ seed: 4 });
  ctx2.game.start();
  const q = ctx2.game.player;
  q.x = 900;
  q.y = 1400;
  runFor(ctx2.game, 1.5, { move: { x: 1, y: 1 }, aim: { x: 1200, y: 1400 } });
  const vmag = Math.hypot(q.vx, q.vy);
  assert.ok(vmag <= q.speed + 0.5, `диагональ не быстрее speed: ${vmag}`);
  assert.ok(vmag > q.speed * 0.95, `диагональ использует полную скорость: ${vmag}`);

  // Доворот корпуса: из востока (0) на север (−π/2) — плавно и с ограничением turnRate
  const ctx3 = makeGame({ seed: 5 });
  ctx3.game.start();
  const s = ctx3.game.player;
  s.x = 1200;
  s.y = 1650;
  s.angle = 0;
  ctx3.game.update(0.01, { move: { x: 0, y: -1 }, aim: { x: 1200, y: 1600 } });
  assert.ok(s.angle < 0 && s.angle > -Math.PI / 2, 'корпус доворачивается плавно, не мгновенно');
  assert.ok(Math.abs(s.angle) <= s.turnRate * 0.01 + 1e-9, 'шаг доворота ограничен turnRate*dt');
  runFor(ctx3.game, 1.0, { move: { x: 0, y: -1 }, aim: { x: 1200, y: 1600 } });
  assert.ok(Math.abs(s.angle + Math.PI / 2) < 0.02, `корпус смотрит на север: angle=${s.angle}`);
  assert.ok(s.y < 1650 - 150, 'танк проехал на север');
  assert.ok(Math.abs(s.x - 1200) < 1, 'бокового сноса нет');

  // Башня: независимый доворот к цели, ограничен turretRate*dt, корпус не обязан совпадать
  const ctx4 = makeGame({ seed: 5 });
  ctx4.game.start();
  const t = ctx4.game.player;
  t.x = 1000;
  t.y = 1650;
  t.turretAngle = 0;
  t.angle = 0;
  ctx4.game.update(0.01, { move: { x: 0, y: 0 }, aim: { x: 1000, y: 1400 } });
  const maxStep = t.turretRate * 0.01;
  assert.ok(t.turretAngle < 0 && t.turretAngle >= -maxStep - 1e-9, `башня повернулась на ${t.turretAngle}, максимум ${maxStep}`);
  assert.equal(t.angle, 0, 'корпус без хода не крутится');
  runFor(ctx4.game, 0.5, { move: { x: 0, y: 0 }, aim: { x: 1000, y: 1400 } });
  assert.ok(Math.abs(t.turretAngle + Math.PI / 2) < 0.02, `башня смотрит на север: ${t.turretAngle}`);
});

// ─────────────────────────────────────────────────────────────────────────────
// 4. Коллизии: арена, укрытия, скольжение
// ─────────────────────────────────────────────────────────────────────────────

test('коллизии: границы арены, circle-vs-AABB, скольжение вдоль укрытия без застревания', () => {
  const cases = [
    { x: 2300, y: 1650, move: { x: 1, y: 0 }, axis: 'x', expect: W - TANKS.strela.radius - 10 },
    { x: 100, y: 1650, move: { x: -1, y: 0 }, axis: 'x', expect: TANKS.strela.radius + 10 },
    { x: 1000, y: 200, move: { x: 0, y: -1 }, axis: 'y', expect: TANKS.strela.radius + 10 },
    { x: 1000, y: 1700, move: { x: 0, y: 1 }, axis: 'y', expect: H - TANKS.strela.radius - 10 }
  ];
  for (const c of cases) {
    const { game } = makeGame({ seed: 5 });
    game.start();
    const p = game.player;
    p.x = c.x;
    p.y = c.y;
    p.vx = 0;
    p.vy = 0;
    runFor(game, 2.5, { move: c.move, aim: { x: p.x + 100, y: p.y - 100 } });
    assert.ok(Math.abs(p[c.axis] - c.expect) < 0.05, `граница ${c.axis}: ${p[c.axis]} != ${c.expect}`);
    assertGameState(game, 'граница арены');
  }

  // Лобовое столкновение с контейнером container-se (x 1885..2115, y 1348..1452)
  const ctx = makeGame({ seed: 6 });
  ctx.game.start();
  const g = ctx.game;
  const p = g.player;
  p.x = 1800;
  p.y = 1400;
  p.vx = 0;
  p.vy = 0;
  const cont = g.obstacles.find((o) => o.id === 'container-se');
  runFor(g, 2.0, { move: { x: 1, y: 0 }, aim: { x: 2200, y: 1400 } });
  const stopX = 1885 - p.radius;
  assert.ok(Math.abs(p.x - stopX) < 0.05, `упёрся в контейнер: x=${p.x}, ожидалось ${stopX}`);
  assert.ok(Math.abs(p.y - 1400) < 0.05);
  assert.ok(distPointAABB(p.x, p.y, cont) >= p.radius - 0.05);
  assert.ok(Math.abs(p.vx) < 1, 'скорость в стену погашена');

  // Скольжение: движение на северо-восток вдоль западной грани контейнера — не застревает, не дрожит
  const ctx2 = makeGame({ seed: 6 });
  ctx2.game.start();
  const g2 = ctx2.game;
  const q = g2.player;
  q.x = 1800;
  q.y = 1400;
  q.vx = 0;
  q.vy = 0;
  let minClear = Infinity;
  const dtSlide = 1 / 60;
  for (let i = 0; i < 150; i++) {
    g2.update(dtSlide, { move: { x: 1, y: -1 }, aim: { x: 2200, y: 1200 } });
    minClear = Math.min(minClear, distPointAABB(q.x, q.y, cont) - q.radius);
    assert.ok(Number.isFinite(q.x) && Number.isFinite(q.y));
  }
  assert.ok(minClear >= -0.05, `танк не входит в укрытие (min clearance ${minClear.toFixed(3)})`);
  assert.ok(q.y < 1380, `танк скользит на север (y=${q.y.toFixed(1)})`);
  assert.ok(q.x > 1850, `танк продолжает движение на восток (x=${q.x.toFixed(1)})`);
  assert.ok(Math.hypot(q.x - 1800, q.y - 1400) > 150, 'танк не застрял');
});

// ─────────────────────────────────────────────────────────────────────────────
// 5. Столкновения танков
// ─────────────────────────────────────────────────────────────────────────────

test('коллизии танков: игрок, враги и босс расталкиваются и не входят в укрытия', () => {
  const ctx = cleanArena({ seed: 6 });
  const { game } = ctx;
  const p = game.player;
  p.x = 1000;
  p.y = 1650;
  const a = frozenEnemy(game, 'scout', 1000, 1650);
  const b = frozenEnemy(game, 'line', 1004, 1650);
  // Три танка в одной точке: солверу нужно несколько кадров, чтобы полностью растащить их
  for (let i = 0; i < 10; i++) game.update(0.016, idle(game));
  const dpa = dist(p.x, p.y, a.x, a.y);
  const dba = dist(b.x, b.y, a.x, a.y);
  const dpb = dist(p.x, p.y, b.x, b.y);
  assert.ok(dpa >= p.radius + a.radius - 0.6, `игрок–разведчик: ${dpa}`);
  assert.ok(dba >= b.radius + a.radius - 0.6, `линейный–разведчик: ${dba}`);
  assert.ok(dpb >= p.radius + b.radius - 0.6, `игрок–линейный: ${dpb}`);
  assertGameState(game, 'расталкивание');

  // Босс выталкивает игрока, а не наоборот
  const ctx2 = cleanArena({ seed: 6 });
  const g2 = ctx2.game;
  g2.player.x = 1000;
  g2.player.y = 1650;
  const boss = frozenEnemy(g2, 'goliath', 1010, 1650);
  g2.update(0.016, idle(g2));
  const db = dist(g2.player.x, g2.player.y, boss.x, boss.y);
  assert.ok(db >= g2.player.radius + boss.radius - 0.6, `игрок–босс: ${db}`);
  assert.ok(g2.player.x < 1000, 'игрока отодвинуло от босса');
  assertGameState(g2, 'босс-таран');
});

// ─────────────────────────────────────────────────────────────────────────────
// 6. Выстрел и перезарядка
// ─────────────────────────────────────────────────────────────────────────────

test('выстрел: shot/снаряд/перезарядка, удержание огня, доворот башни, fallback прицела в себя', () => {
  const { game, events } = makeGame({ seed: 7 });
  game.start();
  const p = game.player;
  p.x = 1000;
  p.y = 1650;
  p.angle = 0;
  p.turretAngle = 0;
  p.vx = 0;
  p.vy = 0;

  // Выстрел в первом же кадре, когда башня уже смотрит на цель
  game.update(0.01, { move: { x: 0, y: 0 }, aim: { x: 1300, y: 1650 }, fire: true, smoke: false });
  const shots = events.filter((e) => e.type === 'shot');
  assert.equal(shots.length, 1);
  assert.equal(game.stats.shots, 1);
  const s = shots[0];
  assert.equal(s.team, 'player');
  assert.equal(s.ownerType, 'player');
  assert.equal(s.kind, 'shell');
  assert.equal(s.angle, 0);
  assert.ok(Math.abs(s.y - 1650) < 1e-9);
  assert.ok(Math.abs(s.x - (1000 + p.radius + 14)) < 0.01, 'shot.x — позиция дула');

  assert.equal(game.shells.length, 1);
  const sh = game.shells[0];
  assert.equal(sh.kind, 'shell');
  assert.equal(sh.team, 'player');
  assert.equal(sh.ownerType, 'player');
  assert.ok(Math.abs(sh.vx - TANKS.strela.shellSpeed) < 1e-6);
  assert.ok(Math.abs(sh.vy) < 1e-6);
  // За этот же update снаряд успел сдвинуться: prevX/prevY — позиция дула, x/y — уже +vx*dt
  assert.ok(Math.abs(sh.prevX - s.x) < 1e-9, 'prevX снаряда = точка выстрела');
  assert.ok(Math.abs(sh.prevY - s.y) < 1e-9);
  assert.ok(Math.abs(sh.x - (s.x + TANKS.strela.shellSpeed * 0.01)) < 1e-6, 'за первый шаг снаряд прошёл vx*dt');
  assert.ok(Math.abs(sh.y - s.y) < 1e-9);
  assert.equal(sh.radius, RULES.shellRadius);
  assert.equal(sh.size, 5);
  assert.equal(sh.damage, TANKS.strela.damage);
  assert.equal(sh.splash, TANKS.strela.splash);
  // Перезарядка выставляется в момент выстрела (после тика таймеров этого кадра) — полная
  assert.ok(Math.abs(p.reloadLeft - TANKS.strela.reload) < 1e-9, `reloadLeft=${p.reloadLeft}`);
  assert.ok(Math.abs(p.recoil - (1 - 0.01 * 6)) < 1e-9, 'recoil=1 и затухает');

  // Удержание огня: до истечения перезарядки новых выстрелов нет
  runFor(game, 0.6, { move: { x: 0, y: 0 }, aim: { x: 1300, y: 1650 }, fire: true });
  assert.equal(game.stats.shots, 1, 'во время перезарядки не стреляет');
  runFor(game, 0.2, { move: { x: 0, y: 0 }, aim: { x: 1300, y: 1650 }, fire: true });
  assert.equal(game.stats.shots, 2, 'второй выстрел после перезарядки');
  assert.equal(events.filter((e) => e.type === 'shot').length, 2);
  assert.equal(game.shells.length, 2);

  // Не стреляет, пока башня не довернулась; выстрел происходит при |Δ| ≤ 0.18
  const ctx2 = makeGame({ seed: 8 });
  ctx2.game.start();
  const q = ctx2.game.player;
  q.x = 1000;
  q.y = 1650;
  q.turretAngle = 0;
  q.angle = 0;
  ctx2.game.update(0.01, { move: { x: 0, y: 0 }, aim: { x: 1000, y: 1400 }, fire: true });
  assert.equal(ctx2.game.stats.shots, 0, 'не стреляет, пока башня не довернулась');
  assert.ok(q.turretAngle < 0, 'башня начала доворот');
  let guard = 0;
  while (ctx2.game.stats.shots === 0 && guard++ < 80) {
    ctx2.game.update(0.01, { move: { x: 0, y: 0 }, aim: { x: 1000, y: 1400 }, fire: true });
  }
  assert.equal(ctx2.game.stats.shots, 1);
  const shot2 = ctx2.events.find((e) => e.type === 'shot');
  assert.ok(Math.abs(shot2.angle + Math.PI / 2) <= 0.18 + 1e-9, `угол выстрела ${shot2.angle} вне допуска 0.18 рад`);

  // Прицел ровно в игроке — fallback «вперёд» по текущему turretAngle
  const ctx3 = makeGame({ seed: 9 });
  ctx3.game.start();
  const r = ctx3.game.player;
  r.x = 1000;
  r.y = 1650;
  r.angle = -Math.PI / 2;
  r.turretAngle = Math.PI / 2;
  ctx3.game.update(0.01, { move: { x: 0, y: 0 }, aim: { x: r.x, y: r.y }, fire: true });
  assert.equal(ctx3.game.stats.shots, 1, 'прицел в себя — стреляет вперёд');
  const shot3 = ctx3.events.find((e) => e.type === 'shot');
  assert.ok(Math.abs(shot3.angle - Math.PI / 2) < 1e-9);
  const sh3 = ctx3.game.shells[0];
  assert.ok(Math.abs(sh3.vx) < 1e-6 && sh3.vy > 900, 'снаряд летит на юг (текущее направление башни)');
});

// ─────────────────────────────────────────────────────────────────────────────
// 7. Урон врагам: прямое попадание, осколки, stats.hits
// ─────────────────────────────────────────────────────────────────────────────

/** Один выстрел игрока с гарантированной готовностью орудия; ждёт попадания. */
function shootOnce(game, aim, fly = 0.35) {
  game.player.reloadLeft = 0;
  game.debug.clearCooldowns();
  game.update(DT, { move: { x: 0, y: 0 }, aim, fire: true, smoke: false });
  runFor(game, fly, { move: { x: 0, y: 0 }, aim, fire: false, smoke: false });
}

test('урон врагам: прямое попадание 25, осколки в радиусе 82, stats.hits — один раз на выстрел', () => {
  const ctx = cleanArena({ seed: 9 });
  const { game, events } = ctx;
  const p = game.player;
  p.x = 1000;
  p.y = 1650;
  p.angle = 0;
  p.turretAngle = 0;

  // e1 — цель; e2 — в 70 ед. севернее (в радиусе осколков от точки попадания); e3 — далеко
  const e1 = frozenEnemy(game, 'scout', 1300, 1650);
  const e2 = frozenEnemy(game, 'scout', 1300, 1580);
  const e3 = frozenEnemy(game, 'scout', 1500, 1650);
  assert.equal(e1.hp, 58);
  assert.equal(e2.hp, 58);
  assert.equal(e3.hp, 58);

  // Выстрел 1
  game.update(DT, { move: { x: 0, y: 0 }, aim: { x: 1300, y: 1650 }, fire: true, smoke: false });
  assert.equal(game.stats.shots, 1);
  runFor(game, 0.35, { move: { x: 0, y: 0 }, aim: { x: 1300, y: 1650 }, fire: false, smoke: false });

  let impacts = events.filter((e) => e.type === 'impact');
  assert.equal(impacts.length, 1);
  assert.equal(impacts[0].kind, 'shell');
  assert.equal(impacts[0].team, 'player');
  assert.equal(impacts[0].ownerType, 'player');
  assert.equal(impacts[0].radius, TANKS.strela.splash);
  assert.ok(impacts[0].x > 1260 && impacts[0].x < 1290, `точка попадания x=${impacts[0].x}`);

  let hits = events.filter((e) => e.type === 'hit' && e.target === 'enemy');
  assert.equal(hits.length, 2, 'прямое попадание + осколок');
  assert.equal(hits[0].id, e1.id);
  assert.equal(hits[0].damage, 25);
  assert.equal(hits[0].enemyType, 'scout');
  assert.equal(hits[0].boss, false);
  assert.ok(Math.abs(hits[0].x - 1300) < 1e-9 && Math.abs(hits[0].y - 1650) < 1e-9);
  assert.equal(hits[1].id, e2.id);
  assert.equal(hits[1].damage, 25);
  assert.ok(Math.abs(e1.hp - 33) < 1e-9, `e1.hp=${e1.hp}`);
  assert.ok(Math.abs(e2.hp - 33) < 1e-9, `e2.hp=${e2.hp}`);
  assert.equal(e3.hp, 58, 'дальний враг не задет');
  assert.ok(e1.hitFlash > 0 && e1.hitFlash <= 1, 'hitFlash зажёгся и затухает');
  assert.equal(game.stats.hits, 1, 'один выстрел = +1 к hits, несмотря на две цели');
  assert.equal(game.stats.kills, 0);

  // Выстрелы 2 и 3 добивают e1 и e2; e3 остаётся невредим
  shootOnce(game, { x: 1300, y: 1650 });
  assert.equal(game.stats.hits, 2);
  assert.ok(Math.abs(e1.hp - 8) < 1e-9 && Math.abs(e2.hp - 8) < 1e-9);
  shootOnce(game, { x: 1300, y: 1650 });

  assert.equal(game.stats.shots, 3);
  assert.equal(game.stats.hits, 3);
  assert.equal(game.stats.kills, 2);
  assert.equal(game.stats.score, 220, '100 (комбо 1) + 120 (комбо 2, ×1.2)');
  assert.equal(game.stats.maxCombo, 2);
  const destroyed = events.filter((e) => e.type === 'enemy_destroyed');
  assert.equal(destroyed.length, 2);
  assert.equal(destroyed[0].id, e1.id);
  assert.equal(destroyed[0].score, 100);
  assert.equal(destroyed[0].baseScore, 100);
  assert.equal(destroyed[0].combo, 1);
  assert.equal(destroyed[0].comboMult, 1);
  assert.equal(destroyed[0].boss, false);
  assert.equal(destroyed[1].id, e2.id);
  assert.equal(destroyed[1].score, 120);
  assert.equal(destroyed[1].combo, 2);
  assert.ok(Math.abs(destroyed[1].comboMult - 1.2) < 1e-9);
  assert.equal(game.enemies.length, 1);
  assert.equal(game.enemies[0].id, e3.id);
  assert.equal(e3.hp, 58);
  assert.equal(game.combo, 2);
  assert.ok(Math.abs(game.comboTimer - RULES.comboWindow) < 0.5, 'таймер комбо идёт');
  assertGameState(game, 'после убийств');

  // Снаряды игрока не вредят самому игроку (взрыв в 70 ед. от него)
  const ctx2 = cleanArena({ seed: 10 });
  const g2 = ctx2.game;
  g2.player.x = 1000;
  g2.player.y = 1650;
  g2.player.angle = 0;
  g2.player.turretAngle = 0;
  const close = frozenEnemy(g2, 'scout', 1100, 1650);
  shootOnce(g2, { x: 1100, y: 1650 });
  assert.equal(close.hp, 33);
  assert.equal(g2.player.hp, g2.player.maxHp, 'свой снаряд не ранит игрока');
  assert.equal(ctx2.events.filter((e) => e.type === 'player_damaged').length, 0);
});

// ─────────────────────────────────────────────────────────────────────────────
// 8. Волна 1: тайминги спавна, поля врагов
// ─────────────────────────────────────────────────────────────────────────────

test('волна 1: pendingSpawns заполнены заранее; спавн 1.7 с, шаг 0.82 с; поля и масштаб врагов', () => {
  const { game, events } = makeGame({ seed: 12 });
  game.start();
  game.debug.godMode(true);
  const gates = game.pendingSpawns.map((ps) => ({ x: ps.x, y: ps.y, id: ps.id }));
  const idleCtl = () => idle(game);

  // 1.65 с — ещё никого
  for (let i = 0; i < 33; i++) game.update(0.05, idleCtl());
  assert.equal(events.filter((e) => e.type === 'enemy_spawned').length, 0);
  assert.equal(game.enemies.length, 0);
  assert.ok(Math.abs(game.pendingSpawns[0].delay - 0.05) < 1e-9, `delay=${game.pendingSpawns[0].delay}`);
  assert.equal(game.pendingSpawns.length, 3, 'pendingSpawns не удаляются до выхода');

  // 1.70 с — первый
  game.update(0.05, idleCtl());
  let spawned = events.filter((e) => e.type === 'enemy_spawned');
  assert.equal(spawned.length, 1);
  assert.equal(spawned[0].id, gates[0].id);
  assert.equal(spawned[0].enemyType, 'scout');
  assert.equal(spawned[0].boss, false);
  assert.equal(spawned[0].x, gates[0].x);
  assert.equal(spawned[0].y, gates[0].y);
  assert.equal(game.enemies.length, 1);
  assert.equal(game.pendingSpawns.length, 2);

  // 2.50 с — второй ещё нет; 2.55 с — есть
  for (let i = 0; i < 16; i++) game.update(0.05, idleCtl());
  assert.equal(events.filter((e) => e.type === 'enemy_spawned').length, 1, 'второй выходит на 2.52 с, не раньше');
  game.update(0.05, idleCtl());
  assert.equal(events.filter((e) => e.type === 'enemy_spawned').length, 2);
  // третий на 3.34 с
  for (let i = 0; i < 15; i++) game.update(0.05, idleCtl());
  assert.equal(events.filter((e) => e.type === 'enemy_spawned').length, 2);
  game.update(0.05, idleCtl());
  spawned = events.filter((e) => e.type === 'enemy_spawned');
  assert.equal(spawned.length, 3);
  assert.equal(game.pendingSpawns.length, 0);
  assert.equal(game.enemies.length, 3);

  // Поля врагов (контракт 4.3, 4.4): scout, волна 1, veteran
  spawned.forEach((ev, i) => {
    assert.equal(ev.id, gates[i].id, 'id события = id pendingSpawns');
    assert.equal(ev.x, gates[i].x);
    assert.equal(ev.y, gates[i].y);
  });
  const expectedIds = new Set(spawned.map((e) => e.id));
  assert.equal(new Set(game.enemies.map((e) => e.id)).size, 3);
  for (const e of game.enemies) {
    assert.ok(expectedIds.has(e.id));
    assert.equal(e.type, 'scout');
    assert.equal(e.def, ENEMIES.scout);
    assert.equal(e.boss, false);
    assert.equal(e.alive, true);
    assert.equal(e.radius, 24);
    assert.ok(Math.abs(e.maxHp - 58) < 1e-9, 'hp = 58 * 1 * 1');
    assert.equal(e.hp, e.maxHp);
    assert.ok(Math.abs(e.damage - 9) < 1e-9);
    assert.ok(Math.abs(e.speed - 196) < 1e-9);
    assert.equal(e.score, 100);
    assert.equal(e.tier, 0);
    assert.ok(Number.isFinite(e.spawnAge) && e.spawnAge >= 0);
    assert.ok(Number.isFinite(e.angle) && Number.isFinite(e.turretAngle));
    assert.ok(Number.isFinite(e.vx) && Number.isFinite(e.vy));
    assert.equal(e.radialCharge, 0);
    assert.equal(e.enraged, false);
    assert.equal(e.phase2, false);
    assert.equal(e.phase3, false);
    assert.ok(e.orbitDir === 1 || e.orbitDir === -1);
    assert.equal(e.fireRange, 650);
    for (const k of ['hitFlash', 'recoil']) assert.ok(e[k] >= 0 && e[k] <= 1 + 1e-9);
    assert.ok(e.x >= 0 && e.x <= W && e.y >= 0 && e.y <= H);
    // спавн не в укрытии
    for (const o of game.obstacles) assert.ok(distPointAABB(e.x, e.y, o) >= e.radius - 0.5, `спавн внутри ${o.id}`);
  }
  assertGameState(game, 'волна 1 после спавна');
});

// ─────────────────────────────────────────────────────────────────────────────
// 9. Зачистка волны → choice → chooseUpgrade → волна 2
// ─────────────────────────────────────────────────────────────────────────────

test('волна: killAllEnemies → enemy_destroyed/wave_clear → 0.7 с → upgrade_offer → chooseUpgrade → волна 2', () => {
  const { game, events } = makeGame({ seed: 13 });
  game.start();
  game.debug.godMode(true);
  runFor(game, 5.0, idle(game)); // все трое вышли (3.34 с)
  assert.equal(game.enemies.length, 3);
  assert.equal(game.pendingSpawns.length, 0);
  const timeBefore = game.stats.time;
  assert.ok(Math.abs(timeBefore - 5.0) < 0.05 || timeBefore >= 4.99);

  // Уничтожаем всех хуком: hit → enemy_destroyed на каждого, затем wave_clear
  const killed = game.debug.killAllEnemies();
  assert.equal(killed, 3);
  assert.equal(game.stats.kills, 3);
  assert.equal(game.enemies.length, 0);
  assert.equal(game.combo, 3);
  assert.equal(game.stats.maxCombo, 3);
  assert.equal(game.stats.score, 360 + 120, '100 + 120 + 140 за убийства + 120 бонус волны');
  assert.equal(game.waveClearPending, true, 'идёт короткая задержка после зачистки');
  assert.equal(game.phase, 'playing');

  const destroyed = events.filter((e) => e.type === 'enemy_destroyed');
  assert.equal(destroyed.length, 3);
  assert.deepEqual(destroyed.map((e) => e.score), [100, 120, 140]);
  assert.deepEqual(destroyed.map((e) => e.combo), [1, 2, 3]);
  assert.deepEqual(destroyed.map((e) => e.comboMult), [1, 1.2, 1.4]);
  assert.ok(Math.abs(destroyed[2].comboMult - (1 + RULES.comboStep * 2)) < 1e-9, 'комбо 3 → 1+0.2·2 = 1.4');

  assert.equal(events.filter((e) => e.type === 'wave_clear').length, 1);
  const wc = events.find((e) => e.type === 'wave_clear');
  assert.equal(wc.wave, 1);
  assert.equal(wc.bonus, Math.round(RULES.waveBonus * 1 * 1));
  assert.equal(wc.bonus, 120);
  assert.equal(game.stats.time, timeBefore, 'killAllEnemies не продвигает время');
  assert.equal(events.filter((e) => e.type === 'upgrade_offer').length, 0);

  // 0.6 с — ещё идёт задержка; 0.2 с — choice
  runFor(game, 0.6, idle(game));
  assert.equal(game.phase, 'playing');
  assert.equal(game.waveClearPending, true);
  assert.equal(events.filter((e) => e.type === 'upgrade_offer').length, 0);
  runFor(game, 0.2, idle(game));
  assert.equal(game.phase, 'choice');
  assert.equal(game.waveClearPending, false);

  const offers = events.filter((e) => e.type === 'upgrade_offer');
  assert.equal(offers.length, 1);
  const offer = offers[0];
  assert.equal(offer.wave, 1);
  assert.equal(offer.choices.length, 3);
  assert.deepEqual(game.upgradeChoices, offer.choices);
  assert.equal(new Set(offer.choices).size, 3);
  for (const id of offer.choices) {
    assert.ok(UPGRADES[id]);
    assert.ok(game.player.stacks[id] < UPGRADES[id].max);
  }

  // update в choice — no-op
  const tChoice = game.stats.time;
  const evChoice = events.length;
  const posChoice = { x: game.player.x, y: game.player.y };
  game.update(0.05, { move: { x: 1, y: 1 }, aim: { x: 100, y: 100 }, fire: true, smoke: true });
  game.update(0.5, {});
  assert.equal(game.stats.time, tChoice);
  assert.equal(events.length, evChoice);
  assert.equal(game.phase, 'choice');
  assert.equal(game.player.x, posChoice.x);
  assert.equal(game.player.y, posChoice.y);

  // Недопустимые выборы
  assert.equal(game.chooseUpgrade('__nope__'), false);
  const notOffered = UPGRADE_ORDER.find((id) => !offer.choices.includes(id));
  assert.ok(notOffered);
  assert.equal(game.chooseUpgrade(notOffered), false, 'id не из upgradeChoices');
  assert.equal(game.phase, 'choice');
  assert.equal(events.filter((e) => e.type === 'upgrade_chosen').length, 0);

  // Допустимый выбор
  const pick = offer.choices[0];
  assert.equal(game.chooseUpgrade(pick), true);
  assert.equal(game.player.stacks[pick], 1);
  assert.equal(game.phase, 'playing');
  assert.equal(game.wave, 2);
  assert.equal(game.stats.wave, 2);
  assert.deepEqual(game.upgradeChoices, []);
  assert.equal(events.filter((e) => e.type === 'upgrade_chosen').length, 1);
  const chosen = events.find((e) => e.type === 'upgrade_chosen');
  assert.equal(chosen.id, pick);
  assert.equal(chosen.stacks, 1);
  assert.equal(game.chooseUpgrade(pick), false, 'вне фазы choice — false');
  assert.equal(game.wave, 2);

  // wave_start волны 2: 3 разведчика + 2 линейных
  const starts = events.filter((e) => e.type === 'wave_start');
  assert.equal(starts.length, 2);
  const ws2 = starts[1];
  assert.equal(ws2.wave, 2);
  assert.equal(ws2.boss, false);
  assert.equal(ws2.tier, 1);
  assert.deepEqual(ws2.composition, { scout: 3, line: 2, heavy: 0, mortar: 0, goliath: 0 });
  assert.equal(game.pendingSpawns.length, 5);
  const countBy = {};
  for (const ps of game.pendingSpawns) countBy[ps.type] = (countBy[ps.type] || 0) + 1;
  assert.deepEqual(countBy, { scout: 3, line: 2 });
  assert.equal(new Set(game.pendingSpawns.map((ps) => ps.id)).size, 5, 'id новых выходов не пересекаются со старыми');

  // Порядок событий зачистки
  const idx = (pred) => events.findIndex(pred);
  const lastKill = events.map((e) => e.type).lastIndexOf('enemy_destroyed');
  const iWaveClear = idx((e) => e.type === 'wave_clear');
  const iOffer = idx((e) => e.type === 'upgrade_offer');
  const iChosen = idx((e) => e.type === 'upgrade_chosen');
  const iStart2 = events.indexOf(ws2);
  assert.ok(lastKill < iWaveClear, 'enemy_destroyed → wave_clear');
  assert.ok(iWaveClear < iOffer, 'wave_clear → (задержка) → upgrade_offer');
  assert.ok(iOffer < iChosen, 'upgrade_offer → upgrade_chosen');
  assert.ok(iChosen < iStart2, 'upgrade_chosen → wave_start');
  assertGameState(game, 'волна 2');
});

// ─────────────────────────────────────────────────────────────────────────────
// 10. pendingSpawns блокируют зачистку
// ─────────────────────────────────────────────────────────────────────────────

test('волна: pendingSpawns не дают зачистить волну раньше времени; killAllEnemies убирает и их', () => {
  const { game, events } = makeGame({ seed: 14 });
  game.start();
  game.debug.godMode(true);
  runFor(game, 1.8, idle(game));
  assert.equal(game.enemies.length, 1, 'первый враг вышел');
  assert.equal(game.pendingSpawns.length, 2);

  // Убиваем только первого — волна не зачищена, пока есть pendingSpawns
  const first = game.enemies[0];
  const applied = game.debug.hurtEnemy(first.id, 1000);
  assert.ok(applied > 0);
  assert.equal(game.enemies.length, 0);
  assert.equal(events.filter((e) => e.type === 'wave_clear').length, 0, 'pendingSpawns ещё не вышли');
  assert.equal(game.waveClearPending, false);
  runFor(game, 0.2, idle(game));
  assert.equal(game.phase, 'playing');
  assert.equal(events.filter((e) => e.type === 'wave_clear').length, 0, 'второй враг ещё не вышел (2.52 с)');

  // killAllEnemies убирает pendingSpawns и сразу запускает зачистку
  const killed = game.debug.killAllEnemies();
  assert.equal(killed, 0, 'живых врагов нет');
  assert.equal(game.pendingSpawns.length, 0);
  assert.equal(events.filter((e) => e.type === 'wave_clear').length, 1);
  assert.equal(game.waveClearPending, true);
  assert.equal(events.find((e) => e.type === 'wave_clear').bonus, 120);
  runFor(game, 0.8, idle(game));
  assert.equal(game.phase, 'choice');
  assert.equal(events.filter((e) => e.type === 'wave_clear').length, 1, 'wave_clear ровно один раз');

  // В choice killAllEnemies — no-op, повторного wave_clear нет
  const evCount = events.length;
  assert.equal(game.debug.killAllEnemies(), 0);
  assert.equal(events.length, evCount);
});

// ─────────────────────────────────────────────────────────────────────────────
// 11. Авто-старт при всех максимальных улучшениях; repair остаётся доступен
// ─────────────────────────────────────────────────────────────────────────────

test('улучшения: repair доступен один, когда остальные на максимуме; при всех максимумах волна стартует без choice', () => {
  const { game, events } = makeGame({ seed: 16 });
  game.start();
  // Имитируем «почти всё прокачано»: все, кроме repair, на максимуме
  for (const id of UPGRADE_ORDER) {
    if (id !== 'repair') game.player.stacks[id] = UPGRADES[id].max;
  }
  game._recalcPlayer();
  toChoice(game);
  assert.equal(game.phase, 'choice');
  assert.deepEqual(game.upgradeChoices, ['repair'], 'в пуле остался только repair — оффер из 1 улучшения');
  const offer = events.filter((e) => e.type === 'upgrade_offer').pop();
  assert.deepEqual(offer.choices, ['repair']);
  assert.equal(game.chooseUpgrade('repair'), true);
  assert.equal(game.player.stacks.repair, 1);
  assert.equal(game.wave, 2);
  assert.equal(game.phase, 'playing');
  // Для проверки авто-старта добиваем repair до максимума (все 7 улучшений на максимуме)
  game.player.stacks.repair = UPGRADES.repair.max;
  game._recalcPlayer();

  // Теперь всё на максимуме: зачищаем волну 2 → авто-старт волны 3 без upgrade_offer и без choice
  const offersBefore = events.filter((e) => e.type === 'upgrade_offer').length;
  const startsBefore = events.filter((e) => e.type === 'wave_start').length;
  game.debug.killAllEnemies();
  assert.equal(game.waveClearPending, true);
  assert.equal(events.filter((e) => e.type === 'wave_clear').length, 2);
  let sawChoice = false;
  for (let i = 0; i < 120; i++) {
    game.update(DT, idle(game));
    if (game.phase === 'choice') sawChoice = true;
    if (events.filter((e) => e.type === 'wave_start').length > startsBefore) break;
  }
  assert.equal(sawChoice, false, 'при пустом пуле улучшений choice не открывается');
  assert.equal(game.phase, 'playing');
  assert.equal(game.wave, 3);
  assert.equal(game.stats.wave, 3);
  assert.deepEqual(game.upgradeChoices, []);
  assert.equal(events.filter((e) => e.type === 'upgrade_offer').length, offersBefore, 'upgrade_offer не эмитится');
  assert.equal(events.filter((e) => e.type === 'wave_start').length, startsBefore + 1);
  const ws3 = events.filter((e) => e.type === 'wave_start').pop();
  assert.equal(ws3.wave, 3);
  assert.equal(ws3.boss, false);
  assert.equal(game.pendingSpawns.length, 6, 'волна 3: 3 разведчика + 2 линейных + 1 миномёт');
  assert.equal(game.waveClearPending, false);
  // Дальше волна идёт обычно
  const before = events.length;
  assert.equal(game.debug.killAllEnemies(), 0);
  assert.equal(events.length, before + 1);
  assert.equal(events[events.length - 1].type, 'wave_clear');
  assertGameState(game, 'авто-старт');
});

// ─────────────────────────────────────────────────────────────────────────────
// 12. Составы волн: пресеты, босс каждые 5, процедурный рост
// ─────────────────────────────────────────────────────────────────────────────

test('составы волн: пресеты 1–9, босс каждые 5, рост и ограничения с 10+', () => {
  const { game, events } = makeGame({ seed: 17 });
  game.start();
  assert.equal(game.wave, 1);

  const expected = {
    1: { scout: 3, line: 0, heavy: 0, mortar: 0, goliath: 0 },
    2: { scout: 3, line: 2, heavy: 0, mortar: 0, goliath: 0 },
    3: { scout: 3, line: 2, heavy: 0, mortar: 1, goliath: 0 },
    4: { scout: 4, line: 2, heavy: 1, mortar: 1, goliath: 0 },
    5: { scout: 2, line: 0, heavy: 0, mortar: 0, goliath: 1 }
  };

  const totals = {};
  for (let wave = 1; wave <= 40; wave++) {
    game.enemies = [];
    game.pendingSpawns = [];
    game.shells = [];
    game._startWave(wave);
    const ws = events[events.length - 1];
    assert.equal(ws.type, 'wave_start');
    assert.equal(ws.wave, wave);
    assert.equal(ws.tier, Math.ceil(wave / RULES.bossEvery), `tier волны ${wave}`);
    const isBoss = wave % RULES.bossEvery === 0;
    assert.equal(ws.boss, isBoss, `boss флаг волны ${wave}`);
    assert.deepEqual(Object.keys(ws.composition).sort(), COMPOSITION_KEYS);
    for (const k of COMPOSITION_KEYS) assert.ok(Number.isInteger(ws.composition[k]) && ws.composition[k] >= 0, `${k} волны ${wave}`);
    const total = COMPOSITION_KEYS.reduce((s, k) => s + ws.composition[k], 0);
    totals[wave] = total;
    assert.ok(total >= 1 && total <= 32, `разумное число врагов в волне ${wave}: ${total}`);
    if (expected[wave]) assert.deepEqual(ws.composition, expected[wave], `пресет волны ${wave}`);
    assert.equal(ws.composition.goliath, isBoss ? 1 : 0, `голиаф только на босс-волне (${wave})`);
    assert.equal(game.pendingSpawns.length, total, `pendingSpawns = состав (${wave})`);
    assert.equal(new Set(game.pendingSpawns.map((ps) => ps.id)).size, total, 'id выходов уникальны в волне');
    // Тайминги выхода
    const delays = game.pendingSpawns.map((ps) => ps.delay);
    if (isBoss) {
      assert.equal(game.pendingSpawns[0].type, 'goliath');
      assert.equal(game.pendingSpawns[0].boss, true);
      assert.ok(Math.abs(delays[0] - 2.0) < 1e-9, 'босс выходит через ~2.0 с');
      if (total > 1) {
        assert.ok(Math.abs(delays[1] - 4.7) < 1e-9, 'первый эскорт через ~2.7 с после босса');
        for (let i = 2; i < delays.length; i++) assert.ok(Math.abs(delays[i] - delays[i - 1] - RULES.enemySpawnGap) < 1e-9);
      }
    } else {
      assert.ok(Math.abs(delays[0] - RULES.enemySpawnDelay) < 1e-9);
      for (let i = 1; i < delays.length; i++) assert.ok(Math.abs(delays[i] - delays[i - 1] - RULES.enemySpawnGap) < 1e-9);
    }
    // Ворота: далеко от игрока (>= 560), внутри арены
    for (const ps of game.pendingSpawns) {
      assert.ok(dist(ps.x, ps.y, game.player.x, game.player.y) >= 560, `ворота волны ${wave} слишком близко`);
      assert.ok(ps.x >= 0 && ps.x <= W && ps.y >= 0 && ps.y <= H);
    }
    for (const id of ['scout', 'line', 'heavy', 'mortar']) {
      const want = ws.composition[id];
      assert.equal(game.pendingSpawns.filter((ps) => ps.type === id).length, want, `состав pending по ${id}`);
    }
  }

  // Волна 1 не перегружена; 6–9 — смеси с ростом и разнообразием
  assert.ok(totals[1] <= 4, 'волна 1 проходимая');
  for (let w = 7; w <= 9; w++) assert.ok(totals[w] >= totals[w - 1], `рост состава ${w - 1}→${w}`);
  for (let w = 6; w <= 9; w++) {
    const comp = expected[w] || null;
    const ws = events.find((e) => e.type === 'wave_start' && e.wave === w);
    const kinds = COMPOSITION_KEYS.filter((k) => ws.composition[k] > 0).length;
    assert.ok(kinds >= 4, `волна ${w}: разнообразная смесь (${kinds} типов)`);
    assert.ok(!ws.boss);
  }
  // Волна 10 — босс tier 2; далее регулярные волны растут
  const ws10 = events.find((e) => e.type === 'wave_start' && e.wave === 10);
  assert.equal(ws10.boss, true);
  assert.equal(ws10.tier, 2);
  assert.equal(ws10.composition.goliath, 1);
  let lastReg = 0;
  for (let w = 11; w <= 40; w++) {
    if (w % RULES.bossEvery === 0) continue;
    assert.ok(totals[w] >= lastReg, `нерегулярная волна ${w} не уменьшается`);
    lastReg = totals[w];
  }
  assert.ok(totals[40] > totals[11], 'состав растёт к 40-й волне');
});

// ─────────────────────────────────────────────────────────────────────────────
// 13. Улучшения: формулы, стаки, лимиты, пересчёт от базы
// ─────────────────────────────────────────────────────────────────────────────

test('улучшения: все 7 — стаки, формулы от базы, здоровье/лечение, лимиты max; пул выбора пуст на максимуме', () => {
  const { game, events } = makeGame({ seed: 21 });
  game.start();
  const p = game.player;
  const base = TANKS.strela;
  const near = (a, b, msg) => assert.ok(Math.abs(a - b) < 1e-9, `${msg || ''}: ${a} != ${b}`);

  // damage: 25 × (1 + 0.20·stacks)
  for (let n = 1; n <= UPGRADES.damage.max; n++) {
    applyUpgrade(game, 'damage');
    assert.equal(p.stacks.damage, n);
    near(p.damage, base.damage * (1 + 0.2 * n), `damage стак ${n}`);
    assert.equal(events.filter((e) => e.type === 'upgrade_chosen').pop().stacks, n);
  }
  // reload: 0.68 × 0.88^stacks
  for (let n = 1; n <= UPGRADES.reload.max; n++) {
    applyUpgrade(game, 'reload');
    assert.equal(p.stacks.reload, n);
    near(p.reload, base.reload * Math.pow(0.88, n), `reload стак ${n}`);
  }
  // speed: 220 × (1 + 0.10·stacks)
  for (let n = 1; n <= UPGRADES.speed.max; n++) {
    applyUpgrade(game, 'speed');
    assert.equal(p.stacks.speed, n);
    near(p.speed, base.speed * (1 + 0.1 * n), `speed стак ${n}`);
  }
  // splash: 82 × (1 + 0.22·stacks)
  for (let n = 1; n <= UPGRADES.splash.max; n++) {
    applyUpgrade(game, 'splash');
    assert.equal(p.stacks.splash, n);
    near(p.splash, base.splash * (1 + 0.22 * n), `splash стак ${n}`);
  }
  // smoke: cooldown 15 × 0.82^stacks, duration 4.8 + 0.7·stacks, радиус 170
  for (let n = 1; n <= UPGRADES.smoke.max; n++) {
    applyUpgrade(game, 'smoke');
    assert.equal(p.stacks.smoke, n);
    near(p.smokeCooldownMax, RULES.smokeCooldown * Math.pow(0.82, n), `smokeCooldownMax стак ${n}`);
    near(p.smokeDuration, RULES.smokeDuration + 0.7 * n, `smokeDuration стак ${n}`);
    assert.equal(p.smokeRadius, RULES.smokeRadius);
  }
  // hull: +25 к максимуму и +25 к HP (с клампом) за стак
  for (let n = 1; n <= UPGRADES.hull.max; n++) {
    const oldMax = p.maxHp;
    const oldHp = p.hp;
    applyUpgrade(game, 'hull');
    assert.equal(p.stacks.hull, n);
    near(p.maxHp, oldMax + 25, `hull maxHp стак ${n}`);
    near(p.hp, Math.min(p.maxHp, oldHp + 25), `hull hp стак ${n}`);
  }
  assert.equal(p.maxHp, base.maxHp + 25 * UPGRADES.hull.max + 0); // 200, repair ещё 0
  // repair: +10 к максимуму, затем HP = min(maxHp, oldHp + 0.35·newMaxHp)
  for (let n = 1; n <= UPGRADES.repair.max; n++) {
    const oldMax = p.maxHp;
    const oldHp = p.hp;
    applyUpgrade(game, 'repair');
    assert.equal(p.stacks.repair, n);
    near(p.maxHp, oldMax + 10, `repair maxHp стак ${n}`);
    near(p.hp, Math.min(p.maxHp, oldHp + 0.35 * p.maxHp), `repair hp стак ${n}`);
  }
  assert.equal(p.maxHp, 250);
  assert.equal(p.hp, 250);

  // Все стаки на максимуме: пул выбора пуст
  for (const id of UPGRADE_ORDER) assert.equal(p.stacks[id], UPGRADES[id].max, `${id} на максимуме`);
  assert.deepEqual(game._rollUpgradeChoices(), [], 'пул выбора пуст, когда всё прокачано');
  // Пересчёт от базы не накапливает проценты поверх: значения совпадают с формулами
  near(p.damage, base.damage * (1 + 0.2 * 4), 'итоговый damage от базы');
  near(p.reload, base.reload * Math.pow(0.88, 4), 'итоговый reload от базы');
  near(p.speed, base.speed * (1 + 0.1 * 4), 'итоговый speed от базы');
  near(p.splash, base.splash * (1 + 0.22 * 3), 'итоговый splash от базы');
  near(p.smokeCooldownMax, RULES.smokeCooldown * Math.pow(0.82, 3), 'итоговый cooldown дыма');
  near(p.smokeDuration, RULES.smokeDuration + 0.7 * 3, 'итоговая длительность дыма');
  assertGameState(game, 'после всех улучшений');

  // Здоровье: низкое HP + hull/repair — лечение от нового максимума
  const ctx2 = makeGame({ seed: 22 });
  ctx2.game.start();
  const q = ctx2.game.player;
  q.hp = 30;
  applyUpgrade(ctx2.game, 'hull');
  assert.equal(q.maxHp, 125);
  assert.ok(Math.abs(q.hp - 55) < 1e-9, `hull: hp=${q.hp} (30+25)`);
  applyUpgrade(ctx2.game, 'repair');
  assert.equal(q.maxHp, 135);
  assert.ok(Math.abs(q.hp - (55 + 0.35 * 135)) < 1e-9, `repair: hp=${q.hp} (55+35% от 135 = 102.25)`);

  // Переполнение HP клампится к максимуму
  q.hp = q.maxHp;
  applyUpgrade(ctx2.game, 'hull');
  assert.equal(q.maxHp, 160);
  assert.equal(q.hp, 160, 'hp = min(maxHp, oldHp + 25)');

  // Некорректный chooseUpgrade: неверный id/фаза
  assert.equal(ctx2.game.chooseUpgrade('damage'), false);
  assert.equal(ctx2.game.chooseUpgrade(null), false);
});

test('улучшения: upgrade_offer — 3 случайных без повторов, с учётом лимитов; стаки не превышают max', () => {
  // Прогоняем много офферов на разных seed: без повторов, только доступные, repair участвует
  const offered = new Set();
  let repairSeen = false;
  for (let seed = 1; seed <= 25; seed++) {
    const { game } = makeGame({ seed });
    game.start();
    // Часть стаков уже на максимуме — эти улучшения не должны предлагаться
    game.player.stacks.damage = UPGRADES.damage.max;
    game.player.stacks.splash = UPGRADES.splash.max;
    game.player.stacks.hull = UPGRADES.hull.max - 1;
    toChoice(game);
    assert.equal(game.phase, 'choice');
    const choices = game.upgradeChoices;
    assert.equal(choices.length, 3);
    assert.equal(new Set(choices).size, 3, 'без повторов');
    assert.ok(!choices.includes('damage'), 'damage на максимуме — не предлагается');
    assert.ok(!choices.includes('splash'), 'splash на максимуме — не предлагается');
    for (const id of choices) {
      assert.ok(UPGRADES[id]);
      assert.ok(game.player.stacks[id] < UPGRADES[id].max);
      offered.add(id);
      if (id === 'repair') repairSeen = true;
    }
    // Максимум hull соблюдается: 4-й стак — последний
    game.upgradeChoices = ['hull'];
    assert.equal(game.chooseUpgrade('hull'), true);
    assert.equal(game.player.stacks.hull, UPGRADES.hull.max);
    assert.equal(game._rollUpgradeChoices().includes('hull'), false, 'hull на максимуме больше не в пуле');
  }
  assert.ok(repairSeen, 'repair доступен в пуле выбора');
  assert.ok(offered.has('hull'), 'hull (3/4) попадается в офферах');
  assert.ok(offered.size >= 5, `разнообразие офферов: ${[...offered].join(',')}`);
});

// ─────────────────────────────────────────────────────────────────────────────
// 14. Масштабирование врагов от волны и сложности
// ─────────────────────────────────────────────────────────────────────────────

test('враги: масштабирование hp/damage/speed/score от волны, сложности, tier босса и потолок скорости', () => {
  const near = (a, b, msg) => assert.ok(Math.abs(a - b) < 1e-9, `${msg}: ${a} != ${b}`);

  const cases = [
    ['veteran', 1, 'scout'], ['recruit', 1, 'scout'], ['legend', 1, 'scout'],
    ['veteran', 2, 'line'], ['legend', 4, 'heavy'], ['veteran', 4, 'mortar'],
    ['veteran', 10, 'goliath'], ['legend', 10, 'goliath'], ['veteran', 15, 'goliath'],
    ['veteran', 60, 'scout']
  ];
  for (const [diffId, wave, type] of cases) {
    const diff = DIFFICULTIES[diffId];
    const def = ENEMIES[type];
    const ctx = cleanArena({ seed: 30, difficulty: diffId });
    const g = ctx.game;
    g.wave = wave;
    g.stats.wave = wave;
    const e = g.debug.spawnEnemy(type, 1700, 1650);
    assert.ok(e);
    const boss = !!def.boss;
    const tier = boss ? Math.max(1, Math.round(wave / RULES.bossEvery)) : 0;
    const hpScale = boss ? 1 + 0.5 * (tier - 1) : 1 + 0.085 * (wave - 1);
    near(e.maxHp, def.maxHp * hpScale * diff.enemyHp, `${diffId}/w${wave}/${type} hp`);
    assert.equal(e.hp, e.maxHp);
    near(e.damage, def.damage * (1 + 0.045 * (wave - 1)) * diff.enemyDamage, `${diffId}/w${wave}/${type} damage`);
    near(e.speed, def.speed * Math.min(1.3, 1 + 0.006 * (wave - 1)) * diff.enemySpeed, `${diffId}/w${wave}/${type} speed`);
    const baseScore = boss ? def.score + 500 * (tier - 1) : def.score;
    assert.equal(e.score, baseScore, `${diffId}/w${wave}/${type} baseScore`);
    assert.equal(e.boss, boss);
    if (boss) assert.equal(e.tier, tier);
    assert.equal(e.fireRange, { scout: 650, line: 900, heavy: 900, mortar: 1000, goliath: 1200 }[type]);
  }

  // Конкретика: scout wave 2 veteran; boss wave 10 veteran; потолок ×1.3
  const c1 = cleanArena({ seed: 31 });
  c1.game.wave = 2;
  const s2 = c1.game.debug.spawnEnemy('scout', 1700, 1650);
  near(s2.maxHp, 58 * 1.085, 'scout w2 hp');
  near(s2.damage, 9 * 1.045, 'scout w2 damage');
  near(s2.speed, 196 * 1.006, 'scout w2 speed');

  const c2 = cleanArena({ seed: 31 });
  c2.game.wave = 10;
  const b2 = c2.game.debug.spawnEnemy('goliath', 1700, 1650);
  assert.equal(b2.maxHp, 1650);
  assert.equal(b2.score, 2500);
  assert.equal(b2.tier, 2);
  near(b2.damage, 22 * 1.405, 'босс w10 damage');
  near(b2.speed, 60 * 1.054, 'босс w10 speed');

  const c3 = cleanArena({ seed: 31 });
  c3.game.wave = 60;
  const s60 = c3.game.debug.spawnEnemy('scout', 1700, 1650);
  near(s60.speed, 196 * 1.3, 'потолок скорости ×1.3');
});

// ─────────────────────────────────────────────────────────────────────────────
// 15. Босс-волна: появление, тайминги, поля
// ─────────────────────────────────────────────────────────────────────────────

/** Перепрыгнуть на указанную волну (для тестов босса): чистим поле и запускаем волну. */
function jumpToWave(game, wave) {
  game.enemies = [];
  game.pendingSpawns = [];
  game.shells = [];
  game.smokes = [];
  game.pickups = [];
  game.wave = wave;
  game.stats.wave = wave;
  game._startWave(wave);
}

test('босс-волна 5: Голиаф выходит первым через ~2 с, эскорт позже; поля и масштаб босса', () => {
  const { game, events } = makeGame({ seed: 19 });
  game.start();
  game.debug.godMode(true);
  jumpToWave(game, 5);
  const ws = events[events.length - 1];
  assert.equal(ws.type, 'wave_start');
  assert.equal(ws.wave, 5);
  assert.equal(ws.boss, true);
  assert.equal(ws.tier, 1);
  assert.deepEqual(ws.composition, { scout: 2, line: 0, heavy: 0, mortar: 0, goliath: 1 });

  assert.equal(game.pendingSpawns.length, 3);
  const [b0, b1, b2] = game.pendingSpawns;
  assert.equal(b0.type, 'goliath');
  assert.equal(b0.boss, true);
  assert.ok(Math.abs(b0.delay - 2.0) < 1e-9, 'босс — через 2.0 с');
  assert.equal(b1.type, 'scout');
  assert.equal(b1.boss, false);
  assert.ok(Math.abs(b1.delay - 4.7) < 1e-9, 'первый эскорт — через 2.7 с после босса');
  assert.ok(Math.abs(b2.delay - 5.52) < 1e-9);
  for (const ps of game.pendingSpawns) {
    assert.ok(dist(ps.x, ps.y, game.player.x, game.player.y) >= 560);
    assert.ok(GATES.some((gt) => gt.x === ps.x && gt.y === ps.y));
  }
  assert.equal(new Set(game.pendingSpawns.map((ps) => `${ps.x},${ps.y}`)).size, 3, 'ворота босса и эскорта разнообразны');

  // До 2.0 с никого
  runFor(game, 1.95, idle(game));
  assert.equal(game.enemies.length, 0);
  assert.equal(events.filter((e) => e.type === 'enemy_spawned').length, 0);
  runFor(game, 0.1, idle(game)); // t ≈ 2.05
  let spawned = events.filter((e) => e.type === 'enemy_spawned');
  assert.equal(spawned.length, 1);
  assert.equal(spawned[0].boss, true);
  assert.equal(spawned[0].enemyType, 'goliath');
  const boss = game.enemies[0];
  assert.ok(boss && boss.boss);
  assert.equal(boss.id, spawned[0].id);
  assert.equal(boss.type, 'goliath');
  assert.equal(boss.def, ENEMIES.goliath);
  assert.equal(boss.radius, 52);
  assert.equal(boss.maxHp, 1100);
  assert.equal(boss.hp, 1100);
  assert.ok(Math.abs(boss.damage - 22 * (1 + 0.045 * 4)) < 1e-9, 'урон босса масштабируется волной: 22·1.18');
  assert.ok(Math.abs(boss.speed - 60 * (1 + 0.006 * 4)) < 1e-9, 'скорость босса масштабируется волной: 60·1.024');
  assert.equal(boss.score, 2000);
  assert.equal(boss.tier, 1);
  assert.equal(boss.radialCharge, 0);
  assert.equal(boss.enraged, false);
  assert.equal(boss.phase2, false);
  assert.equal(boss.phase3, false);
  assert.ok(boss.orbitDir === 1 || boss.orbitDir === -1);
  assert.ok(Math.abs(boss.x - spawned[0].x) < 8 && Math.abs(boss.y - spawned[0].y) < 8, 'спавн у ворот (с учётом первого шага ИИ)');

  // До 4.7 с эскорт не выходит
  runFor(game, 2.5, idle(game)); // t ≈ 4.55
  assert.equal(game.enemies.length, 1);
  assert.equal(events.filter((e) => e.type === 'enemy_spawned').length, 1);
  runFor(game, 0.25, idle(game)); // t ≈ 4.8
  assert.equal(events.filter((e) => e.type === 'enemy_spawned').length, 2);
  runFor(game, 1.0, idle(game)); // t ≈ 5.8
  spawned = events.filter((e) => e.type === 'enemy_spawned');
  assert.equal(spawned.length, 3);
  assert.equal(game.pendingSpawns.length, 0);
  assert.equal(game.enemies.filter((e) => e.boss).length, 1);
  assert.equal(game.enemies.filter((e) => e.type === 'scout').length, 2);
  assertGameState(game, 'босс-волна');
});

// ─────────────────────────────────────────────────────────────────────────────
// 16. Босс: зарядка и круговой залп
// ─────────────────────────────────────────────────────────────────────────────

test('босс: boss_charge (0.95 с) → boss_volley (12 снарядов по кругу), без shot; в зарядке не двигается и не стреляет веером', () => {
  const { game, events } = makeGame({ seed: 20 });
  game.start();
  game.debug.godMode(true);
  jumpToWave(game, 5);
  runFor(game, 2.05, idle(game));
  game.pendingSpawns = []; // эскорт не нужен
  const boss = game.enemies.find((e) => e.boss);
  assert.ok(boss);

  // Ждём первый boss_charge
  let guard = 0;
  let iCharge = -1;
  while (guard++ < 60 * 15) {
    game.update(DT, idle(game));
    iCharge = events.findIndex((e) => e.type === 'boss_charge');
    if (iCharge >= 0) break;
    assert.equal(game.phase, 'playing');
  }
  assert.ok(iCharge >= 0, 'boss_charge должен произойти');
  const chargeEv = events[iCharge];
  assert.ok(Math.abs(chargeEv.duration - 0.95) < 1e-9);
  assert.ok(Math.abs(chargeEv.x - boss.x) < 8 && Math.abs(chargeEv.y - boss.y) < 8);
  assert.ok(boss.radialCharge > 0 && boss.radialCharge <= 0.95 + 1e-9, 'radialCharge > 0 во время зарядки');
  const chargeStartX = boss.x;
  const chargeStartY = boss.y;
  const shotsBefore = events.filter((e) => e.type === 'shot' && e.ownerType === 'goliath').length;

  // Ждём boss_volley; проверяем, что за время зарядки не было веерных выстрелов и босс почти не двигался
  let volley = null;
  let shellsAtVolley = null;
  let bossAtVolley = null;
  const origEmit = game.emit;
  game.emit = (ev) => {
    if (ev.type === 'boss_volley') {
      shellsAtVolley = game.shells.filter((s) => s.ownerType === 'goliath' && s.team === 'enemy').map((s) => ({ ...s }));
      bossAtVolley = { x: boss.x, y: boss.y, radialCharge: boss.radialCharge, radialTimer: boss.radialTimer };
    }
    origEmit(ev);
  };
  guard = 0;
  let chargeFrames = 0;
  while (guard++ < 60 * 3) {
    game.update(DT, idle(game));
    chargeFrames++;
    if (boss.radialCharge > 0) {
      assert.ok(boss.radialCharge < 0.95, 'radialCharge убывает');
      assert.equal(events.filter((e) => e.type === 'shot' && e.ownerType === 'goliath').length, shotsBefore, 'в фазе зарядки веер не стреляет');
    }
    const v = events.find((e) => e.type === 'boss_volley');
    if (v) {
      volley = v;
      break;
    }
  }
  game.emit = origEmit;
  assert.ok(volley, 'boss_volley должен произойти');
  assert.ok(guard * DT >= 0.85 && guard * DT <= 1.15, `длительность зарядки ≈0.95 с (получилось ${(guard * DT).toFixed(2)})`);
  assert.equal(volley.count, 12);
  assert.ok(Math.abs(volley.x - boss.x) < 1e-6 && Math.abs(volley.y - boss.y) < 1e-6);
  assert.equal(boss.radialCharge, 0, 'после залпа radialCharge = 0');
  assert.ok(boss.radialTimer >= 4.0 - 1e-9 && boss.radialTimer <= 6.0 + 1e-9, 'таймер следующей зарядки 4–6 с (+0.95 зарядка = 5–7 с)');
  assert.equal(bossAtVolley.radialCharge, 0);

  // Снаряды залпа: 12 штук, веером по кругу, параметры босса
  assert.ok(shellsAtVolley && shellsAtVolley.length === 12, `в момент boss_volley создано ${shellsAtVolley && shellsAtVolley.length} снарядов`);
  const angles = shellsAtVolley.map((s) => Math.atan2(s.vy, s.vx)).sort((a, b) => a - b);
  const expectedStep = (Math.PI * 2) / 12;
  for (let i = 1; i < angles.length; i++) {
    assert.ok(Math.abs(angles[i] - angles[i - 1] - expectedStep) < 1e-6, `шаг между снарядами ${i}: ${angles[i] - angles[i - 1]}`);
  }
  const wrapGap = angles[0] + Math.PI * 2 - angles[angles.length - 1];
  assert.ok(Math.abs(wrapGap - expectedStep) < 1e-6, 'круг замыкается равномерно');
  for (const s of shellsAtVolley) {
    assert.equal(s.kind, 'shell');
    assert.equal(s.team, 'enemy');
    assert.equal(s.ownerType, 'goliath');
    assert.equal(s.status, undefined);
    assert.ok(Math.abs(Math.hypot(s.vx, s.vy) - ENEMIES.goliath.shellSpeed) < 1e-6, 'скорость снарядов залпа');
    assert.ok(Math.abs(s.damage - boss.damage) < 1e-9, 'урон снаряда = масштабированный урон босса');
    assert.equal(s.splash, ENEMIES.goliath.splash);
    assert.equal(s.radius, 7);
    assert.equal(s.size, 11);
  }
  // Круговой залп не эмитит отдельный shot
  assert.equal(events.filter((e) => e.type === 'shot' && e.ownerType === 'goliath').length, shotsBefore, 'boss_volley без отдельного shot');

  // Босс почти не двигался в фазе зарядки
  const moved = Math.hypot(bossAtVolley.x - chargeStartX, bossAtVolley.y - chargeStartY);
  assert.ok(moved < 35, `в фазе зарядки босс почти не двигается (смещение ${moved.toFixed(1)})`);

  // Следующая зарядка — через ~5–7 с после предыдущей (старт→старт)
  const volleyTime = game.stats.time;
  const chargesBefore = events.filter((e) => e.type === 'boss_charge').length;
  guard = 0;
  let secondChargeTime = null;
  while (guard++ < 60 * 12 && secondChargeTime === null) {
    game.update(DT, idle(game));
    if (events.filter((e) => e.type === 'boss_charge').length > chargesBefore) secondChargeTime = game.stats.time;
  }
  assert.ok(secondChargeTime !== null, 'вторая зарядка должна произойти');
  const period = secondChargeTime - volleyTime;
  assert.ok(period >= 4.6 && period <= 7.2, `интервал между залпами ~5–7 с (получилось ${period.toFixed(2)})`);
  assertGameState(game, 'босс после залпов');
});

// ─────────────────────────────────────────────────────────────────────────────
// 17. Босс: веер и отсутствие «дружеского огня» / урона самому себе
// ─────────────────────────────────────────────────────────────────────────────

test('босс: веер из 3 снарядов — один shot с fan; залпы не вредят боссу и другим врагам', () => {
  const { game, events } = makeGame({ seed: 21 });
  game.start();
  game.debug.godMode(true);
  jumpToWave(game, 5);
  runFor(game, 2.05, idle(game));
  game.pendingSpawns = [];
  const boss = game.enemies.find((e) => e.boss);

  // Ловим первый веер: в момент shot с fan=3 должно появиться 3 новых снаряда босса
  let beforeIds = new Set(game.shells.map((s) => s.id));
  let fanEv = null;
  let fanShells = null;
  const origEmit = game.emit;
  game.emit = (ev) => {
    if (ev.type === 'shot' && ev.ownerType === 'goliath') {
      fanEv = ev;
      fanShells = game.shells.filter((s) => s.team === 'enemy' && s.ownerType === 'goliath' && !beforeIds.has(s.id)).map((s) => ({ ...s }));
    }
    origEmit(ev);
  };
  let guard = 0;
  while (guard++ < 60 * 25 && !fanEv) {
    assert.equal(game.phase, 'playing');
    beforeIds = new Set(game.shells.map((s) => s.id));
    game.update(DT, idle(game));
  }
  game.emit = origEmit;
  assert.ok(fanEv, 'босс должен дать веер');
  assert.equal(fanEv.team, 'enemy');
  assert.equal(fanEv.ownerType, 'goliath');
  assert.equal(fanEv.fan, 3);
  assert.ok(fanShells && fanShells.length === 3, `в момент веера создано ${fanShells && fanShells.length} снарядов`);
  // Углы: центральный ≈ turretAngle, соседние на ±0.13
  const baseAngle = fanEv.angle;
  const rel = fanShells.map((s) => Math.atan2(Math.sin(Math.atan2(s.vy, s.vx) - baseAngle), Math.cos(Math.atan2(s.vy, s.vx) - baseAngle))).sort((a, b) => a - b);
  assert.ok(Math.abs(rel[1]) <= 0.07, `центральный снаряд почти по turretAngle (${rel[1].toFixed(3)})`);
  assert.ok(Math.abs(rel[2] - rel[0] - 0.26) < 0.06, `разброс веера ≈ ±0.13 (${rel[0].toFixed(3)}..${rel[2].toFixed(3)})`);
  for (const s of fanShells) {
    assert.equal(s.team, 'enemy');
    assert.equal(s.ownerType, 'goliath');
    assert.ok(Math.abs(s.damage - boss.damage) < 1e-9);
    assert.equal(s.splash, ENEMIES.goliath.splash);
    assert.equal(s.radius, 7);
    assert.equal(s.size, 11);
    assert.ok(Math.abs(Math.hypot(s.vx, s.vy) - ENEMIES.goliath.shellSpeed) < 1e-6);
  }

  // Босс не получает урон от своих снарядов: ждём круговой залп и немного времени
  const bossHp = boss.hp;
  const beforeVolleys = events.filter((e) => e.type === 'boss_volley').length;
  guard = 0;
  while (guard++ < 60 * 14 && events.filter((e) => e.type === 'boss_volley').length === beforeVolleys) {
    game.update(DT, idle(game));
  }
  assert.ok(events.filter((e) => e.type === 'boss_volley').length > beforeVolleys, 'дождались кругового залпа');
  runFor(game, 1.0, idle(game));
  assert.equal(boss.hp, bossHp, 'босс не уязвляется собственными снарядами');
  assert.equal(events.filter((e) => e.type === 'hit' && e.target === 'enemy').length, 0, 'вообще ни одного hit по врагам (никто не стрелял по ним)');

  // Другой враг рядом с боссом не получает урон от кругового залпа
  const scout = frozenEnemy(game, 'scout', boss.x + 96, boss.y + 8);
  const scoutHp = scout.hp;
  const beforeVolleys2 = events.filter((e) => e.type === 'boss_volley').length;
  guard = 0;
  while (guard++ < 60 * 16 && events.filter((e) => e.type === 'boss_volley').length === beforeVolleys2) {
    game.update(DT, idle(game));
    assert.equal(game.phase, 'playing');
  }
  assert.ok(events.filter((e) => e.type === 'boss_volley').length > beforeVolleys2, 'ещё один залп для проверки союзного огня');
  runFor(game, 1.0, idle(game));
  assert.equal(scout.hp, scoutHp, 'снаряды босса не задевают других врагов');
  assert.equal(boss.hp, bossHp, 'босс по-прежнему невредим');
  assertGameState(game, 'босс: союзный огонь');
});

// ─────────────────────────────────────────────────────────────────────────────
// 18. Босс: пороги, подкрепления, ярость
// ─────────────────────────────────────────────────────────────────────────────

test('босс: 66% → фаза 2 + 2 разведчика, 33% → фаза 3 + 2 разведчика, <30% → ярость; веер 5 и залп 14', () => {
  const { game, events } = makeGame({ seed: 22 });
  game.start();
  game.debug.godMode(true);
  jumpToWave(game, 5);
  runFor(game, 2.05, idle(game));
  game.pendingSpawns = [];
  const boss = game.enemies.find((e) => e.boss);
  assert.ok(boss);

  // 66%: 0.34*maxHp + 1 урона → hp = 725 (0.659)
  const r1 = game.debug.hurtEnemy(boss.id, 0.34 * boss.maxHp + 1);
  assert.ok(r1 > 0);
  assert.ok(boss.hp / boss.maxHp <= 0.66 && boss.hp / boss.maxHp > 0.65);
  assert.equal(boss.phase2, true);
  assert.equal(boss.phase3, false);
  assert.equal(boss.enraged, false);
  let phases = events.filter((e) => e.type === 'boss_phase');
  assert.deepEqual(phases.map((e) => e.phase), [2]);
  assert.ok(Math.abs(phases[0].x - boss.x) < 1e-9 && Math.abs(phases[0].y - boss.y) < 1e-9);
  let pending = game.pendingSpawns.slice().sort((a, b) => a.delay - b.delay);
  assert.equal(pending.length, 2, 'подкрепление: 2 разведчика (tier 1)');
  assert.deepEqual(pending.map((ps) => ps.type), ['scout', 'scout']);
  assert.equal(pending[0].boss, false);
  assert.ok(Math.abs(pending[0].delay - 0.9) < 1e-9);
  assert.ok(Math.abs(pending[1].delay - 1.68) < 1e-9);
  for (const ps of pending) assert.ok(dist(ps.x, ps.y, game.player.x, game.player.y) >= 560, 'подкрепление выходит далеко от игрока');

  // Подкрепления реально выходят
  const spawnedBefore = events.filter((e) => e.type === 'enemy_spawned').length;
  runFor(game, 2.0, idle(game));
  assert.equal(game.pendingSpawns.length, 0);
  assert.equal(events.filter((e) => e.type === 'enemy_spawned').length, spawnedBefore + 2);
  assert.equal(game.enemies.filter((e) => !e.boss).length, 2, 'два разведчика вышли');
  assert.equal(game.enemies.filter((e) => !e.boss && e.type === 'scout').length, 2);

  // 33%: ещё 0.33*maxHp → hp = 362 (0.329)
  game.debug.hurtEnemy(boss.id, 0.33 * boss.maxHp);
  assert.ok(boss.hp / boss.maxHp <= 0.33);
  assert.equal(boss.phase3, true);
  assert.equal(boss.enraged, false);
  phases = events.filter((e) => e.type === 'boss_phase');
  assert.deepEqual(phases.map((e) => e.phase), [2, 3]);
  assert.equal(game.pendingSpawns.length, 2, 'ещё 2 разведчика');
  assert.deepEqual(game.pendingSpawns.map((ps) => ps.type), ['scout', 'scout']);

  // <30%: 40 урона → hp = 322 (0.293) → ярость (только новое событие)
  game.debug.hurtEnemy(boss.id, 40);
  assert.ok(boss.hp / boss.maxHp < 0.3);
  assert.equal(boss.enraged, true);
  phases = events.filter((e) => e.type === 'boss_phase');
  assert.deepEqual(phases.map((e) => e.phase), [2, 3, 'enraged']);
  assert.equal(game.pendingSpawns.length, 2, 'ярость сама по себе подкреплений не добавляет');
  // Повторный урон ниже порогов не дублирует boss_phase
  game.debug.hurtEnemy(boss.id, 5);
  assert.deepEqual(events.filter((e) => e.type === 'boss_phase').map((e) => e.phase), [2, 3, 'enraged']);
  assert.equal(game.pendingSpawns.length, 2);

  // В ярости: веер из 5, круговой залп из 14; босс не теряет HP без урона игрока
  const hpAfterPhases = boss.hp;
  let fan5 = false;
  let vol14 = false;
  let volley14Shells = 0;
  const origEmit = game.emit;
  let preIds = new Set(game.shells.map((s) => s.id));
  game.emit = (ev) => {
    if (ev.type === 'boss_volley' && ev.count === 14) {
      volley14Shells = game.shells.filter((s) => s.ownerType === 'goliath' && !preIds.has(s.id)).length;
    }
    origEmit(ev);
  };
  let guard = 0;
  while (guard++ < 60 * 30 && !(fan5 && vol14)) {
    assert.equal(game.phase, 'playing');
    preIds = new Set(game.shells.map((s) => s.id));
    game.update(DT, idle(game));
    if (!fan5 && events.some((e) => e.type === 'shot' && e.ownerType === 'goliath' && e.fan === 5)) fan5 = true;
    if (!vol14 && events.some((e) => e.type === 'boss_volley' && e.count === 14)) vol14 = true;
  }
  game.emit = origEmit;
  assert.ok(fan5, 'в ярости босс стреляет веером из 5 снарядов');
  assert.ok(vol14, 'в ярости круговой залп — 14 снарядов');
  assert.equal(volley14Shells, 14, 'в залпе ярости реально 14 снарядов');
  assert.equal(boss.hp, hpAfterPhases, 'без выстрелов игрока HP босса не меняется');
  assert.equal(game.stats.bossKills, 0);
  assertGameState(game, 'босс в ярости');
});

// ─────────────────────────────────────────────────────────────────────────────
// 19. Босс: гибель, очки, бонусы, tier 2
// ─────────────────────────────────────────────────────────────────────────────

test('босс: гибель — enemy_destroyed{boss,tier,baseScore}, гарантированные «Ремонт» и «Ярость», волна ждёт эскорт', () => {
  const { game, events } = makeGame({ seed: 23 });
  game.start();
  game.debug.godMode(true);
  jumpToWave(game, 5);
  runFor(game, 2.05, idle(game));
  const boss = game.enemies.find((e) => e.boss);
  assert.ok(boss);
  const bossX = boss.x;
  const bossY = boss.y;

  // Убиваем одним ударом с полного HP: пороги не срабатывают, подкреплений нет
  const before = game.stats.score;
  const applied = game.debug.hurtEnemy(boss.id, boss.maxHp * 2);
  assert.ok(Math.abs(applied - boss.maxHp) < 1e-6, 'вернулся фактический урон = остаток HP');
  assert.equal(boss.alive, false);
  assert.equal(boss.hp, 0);
  assert.equal(game.enemies.some((e) => e.boss), false, 'босс удалён из enemies');
  assert.equal(events.filter((e) => e.type === 'boss_phase').length, 0, 'смертельный удар не запускает фазы');

  const destroyed = events.filter((e) => e.type === 'enemy_destroyed');
  assert.equal(destroyed.length, 1);
  const d = destroyed[0];
  assert.equal(d.boss, true);
  assert.equal(d.tier, 1);
  assert.equal(d.enemyType, 'goliath');
  assert.equal(d.baseScore, 2000);
  assert.equal(d.score, 2000);
  assert.equal(d.combo, 1);
  assert.equal(d.comboMult, 1);
  assert.equal(game.stats.kills, 1);
  assert.equal(game.stats.bossKills, 1);
  assert.equal(game.stats.score, before + 2000);
  assert.equal(game.stats.maxCombo, 1);

  // Гарантированные бонусы «Ремонт» + «Ярость»
  const pickEv = events.filter((e) => e.type === 'pickup_spawned');
  assert.equal(pickEv.length, 2, 'босс роняет 2 бонуса');
  assert.deepEqual(pickEv.map((e) => e.pickupType).sort(), ['rage', 'repair']);
  assert.equal(game.pickups.length, 2);
  assert.equal(new Set(pickEv.map((e) => e.id)).size, 2);
  for (const pk of game.pickups) {
    assert.equal(pk.radius, 26);
    assert.equal(pk.age, 0);
    assert.ok(Math.abs(pk.life - RULES.pickupLifetime) < 1e-9);
    assert.ok(Math.hypot(pk.x - bossX, pk.y - bossY) < 220, 'бонусы рядом с местом гибели босса');
    for (const o of game.obstacles) {
      if (o.alive) assert.ok(distPointAABB(pk.x, pk.y, o) >= 15, `бонус не внутри укрытия ${o.id}`);
    }
  }
  const iDestroyed = events.findIndex((e) => e.type === 'enemy_destroyed');
  const iPick1 = events.findIndex((e) => e.type === 'pickup_spawned');
  assert.ok(iDestroyed < iPick1, 'enemy_destroyed → pickup_spawned');

  // Волна не зачищена: в pendingSpawns ещё 2 разведчика
  assert.equal(game.pendingSpawns.length, 2);
  assert.equal(game.waveClearPending, false);
  assert.equal(events.filter((e) => e.type === 'wave_clear').length, 0);

  // Добиваем всё → wave_clear (бонус 120×5=600) → choice; bossKills в summary
  game.debug.killAllEnemies();
  const wc = events.filter((e) => e.type === 'wave_clear');
  assert.equal(wc.length, 1);
  assert.equal(wc[0].wave, 5);
  assert.equal(wc[0].bonus, 600);
  assert.equal(game.stats.score, 2000 + 600);
  runFor(game, 0.8, idle(game));
  assert.equal(game.phase, 'choice');
  const s = game.getSummary();
  assert.equal(s.wave, 5);
  assert.equal(s.bossKills, 1);
  assert.equal(s.kills, 1);
  assert.equal(s.score, 2600);
  assert.equal(s.maxCombo, 1);
  game.upgradeChoices = ['damage'];
  assert.equal(game.chooseUpgrade('damage'), true);
  assert.equal(game.wave, 6);
  assert.equal(game.getSummary().wave, 6);
  assert.equal(game.getSummary().bossKills, 1);
  assertGameState(game, 'после гибели босса');
});

test('босс tier 2 (волна 10): hp 1650, baseScore 2500; подкрепление — 2 разведчика + линейный', () => {
  const { game, events } = makeGame({ seed: 24 });
  game.start();
  game.debug.godMode(true);
  jumpToWave(game, 10);
  const ws = events[events.length - 1];
  assert.equal(ws.wave, 10);
  assert.equal(ws.boss, true);
  assert.equal(ws.tier, 2);
  assert.deepEqual(ws.composition, { scout: 3, line: 1, heavy: 0, mortar: 1, goliath: 1 });
  assert.equal(game.pendingSpawns.length, 6);
  assert.equal(game.pendingSpawns[0].type, 'goliath');
  assert.ok(Math.abs(game.pendingSpawns[0].delay - 2.0) < 1e-9);

  runFor(game, 2.05, idle(game));
  const boss = game.enemies.find((e) => e.boss);
  assert.ok(boss);
  assert.equal(boss.tier, 2);
  assert.equal(boss.maxHp, 1650);
  assert.equal(boss.hp, 1650);
  assert.equal(boss.score, 2500);
  assert.ok(Math.abs(boss.damage - 22 * (1 + 0.045 * 9)) < 1e-9);

  // Убираем эскорт из pending, чтобы проверить только подкрепление
  game.pendingSpawns = [];
  game.debug.hurtEnemy(boss.id, 0.34 * boss.maxHp + 1);
  assert.equal(boss.phase2, true);
  const pending = game.pendingSpawns.slice().sort((a, b) => a.delay - b.delay);
  assert.deepEqual(pending.map((ps) => ps.type).sort(), ['line', 'scout', 'scout'], 'tier 2: 2 разведчика + линейный');
  assert.equal(pending.length, 3);
  for (const ps of pending) assert.ok(Math.abs(ps.delay - (0.9 + pending.indexOf(ps) * 0.78)) < 1e-9);

  // Смерть: baseScore 2500 + tier 2, 2 бонуса
  const killsBefore = game.stats.kills;
  game.debug.hurtEnemy(boss.id, boss.maxHp * 2);
  const d = events.filter((e) => e.type === 'enemy_destroyed').pop();
  assert.equal(d.enemyType, 'goliath');
  assert.equal(d.boss, true);
  assert.equal(d.tier, 2);
  assert.equal(d.baseScore, 2500);
  assert.equal(d.score, 2500, 'комбо 1 → ×1');
  assert.equal(game.stats.bossKills, 1);
  assert.equal(game.stats.kills, killsBefore + 1);
  assert.equal(events.filter((e) => e.type === 'pickup_spawned').length, 2);
  assert.equal(game.pendingSpawns.length, 3, 'подкрепление ещё не вышло — волна не зачищена');
  game.debug.killAllEnemies();
  runFor(game, 0.8, idle(game));
  assert.equal(game.phase, 'choice');
  const s = game.getSummary();
  assert.equal(s.wave, 10);
  assert.equal(s.bossKills, 1);
  assert.equal(s.score, 2500 + Math.round(RULES.waveBonus * 10));
  assertGameState(game, 'tier 2');
});
