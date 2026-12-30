/*
 * БРОНЕФРОНТ — симуляция боя (core).
 *
 * Чистая логика без DOM/Canvas/Web Audio/таймеров: всё время приходит через dt,
 * все случайности — через переданный rng, все события — через emit.
 * Мир: x вправо, y вниз, угол 0 = восток (+x), положительный угол — по часовой стрелке.
 *
 * Разделы: математика/геометрия → навигация (A*) → класс Game → волны → ИИ → снаряды →
 * взрывы/баки → игрок/урон → улучшения → бонусы → события → QA-хуки.
 */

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
} from './content.js';

// ─────────────────────────────────────────────────────────────────────────────
// Константы поведения (данные баланса — только из content.js; здесь — прикладные допущения)
// ─────────────────────────────────────────────────────────────────────────────

const TAU = Math.PI * 2;
const W = ARENA.width;
const H = ARENA.height;
/** Зазор от границы арены, добавляемый к радиусу танка. */
const WALL_PAD = 10;

/** Скорость доворота корпуса игрока (рад/с); в TANKS её нет — задаём здесь. */
const PLAYER_TURN_RATE = { strela: 7.5, bastion: 6.2, osa: 8.8 };
/** Окно неуязвимости после полученного урона. */
const PLAYER_INVULN = 0.28;
/** Дальность открытия огня по типам врагов (контракт: scout ~650, line/heavy ~900, mortar ~1000, boss ~1200). */
const ENEMY_FIRE_RANGE = { scout: 650, line: 900, heavy: 900, mortar: 1000, goliath: 1200 };
/** Базовый разброс выстрела по типам врагов (контракт: 0.07 / 0.045 / 0.025 / 0.05). */
const ENEMY_SPREAD = { scout: 0.07, line: 0.045, heavy: 0.025, mortar: 0.06, goliath: 0.05 };
/** Во сколько раз шире разброс, когда враг стоит в дыму (или стреляет из него). */
const SMOKE_SPREAD_MULT = 2.4;
/** Длительность телеграфа кругового залпа босса. */
const BOSS_CHARGE_TIME = 0.95;
/** Шаг между снарядами веера босса (рад). */
const BOSS_FAN_STEP = 0.13;
/** Время полёта миномётного снаряда по умолчанию. */
const MORTAR_DEFAULT_FLIGHT = 1.45;
/** Длительность жизни обычного снаряда (страховка от вечного полёта). */
const SHELL_MAX_AGE = 6;

/** Сетка навигации: клетка 50 ед., арена 2400×1800 → 48×36 клеток. */
const GRID = 50;
const GRID_COLS = Math.ceil(W / GRID);
const GRID_ROWS = Math.ceil(H / GRID);
const GRID_N = GRID_COLS * GRID_ROWS;
const DIRS8 = [
  [1, 0], [-1, 0], [0, 1], [0, -1],
  [1, 1], [1, -1], [-1, 1], [-1, -1]
];

/** Максимальное число врагов в волне (защита производительности на высоких волнах). */
const MAX_WAVE_ENEMIES = 34;

// ─────────────────────────────────────────────────────────────────────────────
// Математика и геометрия (чистые функции)
// ─────────────────────────────────────────────────────────────────────────────

const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
const finite = (v, fallback = 0) => (typeof v === 'number' && Number.isFinite(v) ? v : fallback);

/** Нормализация угла в (−π; π]. */
function normAngle(a) {
  a = (a + Math.PI) % TAU;
  if (a < 0) a += TAU;
  return a - Math.PI;
}

/** Кратчайшая разница углов from → to в (−π; π]. */
function angleDiff(from, to) {
  return normAngle(to - from);
}

/** Плавный доворот: не более maxStep радиан за шаг. */
function turnToward(current, target, maxStep) {
  const d = angleDiff(current, target);
  if (Math.abs(d) <= maxStep) return normAngle(target);
  return normAngle(current + Math.sign(d) * maxStep);
}

/**
 * Пересечение отрезка (x1,y1)-(x2,y2) с прямоугольником [minX,maxX]×[minY,maxY]
 * (Liang–Barsky). Возвращает параметр t ∈ [0,1] первой точки входа или −1, если пересечения нет.
 * Отрезок, начинающийся внутри прямоугольника, даёт t = 0.
 */
function segAABB(x1, y1, x2, y2, minX, minY, maxX, maxY) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  let u1 = 0;
  let u2 = 1;
  // x-ось
  if (Math.abs(dx) < 1e-12) {
    if (x1 < minX || x1 > maxX) return -1;
  } else {
    const a = (minX - x1) / dx;
    const b = (maxX - x1) / dx;
    const lo = a < b ? a : b;
    const hi = a < b ? b : a;
    if (lo > u1) u1 = lo;
    if (hi < u2) u2 = hi;
    if (u1 > u2) return -1;
  }
  // y-ось
  if (Math.abs(dy) < 1e-12) {
    if (y1 < minY || y1 > maxY) return -1;
  } else {
    const a = (minY - y1) / dy;
    const b = (maxY - y1) / dy;
    const lo = a < b ? a : b;
    const hi = a < b ? b : a;
    if (lo > u1) u1 = lo;
    if (hi < u2) u2 = hi;
    if (u1 > u2) return -1;
  }
  if (u2 < 0 || u1 > 1) return -1;
  return u1 < 0 ? 0 : u1;
}

/**
 * Пересечение отрезка с окружностью (cx, cy, r). Возвращает t первой точки входа ∈ [0,1]
 * или −1. Отрезок, начинающийся внутри окружности, даёт t = 0.
 */
function segCircle(x1, y1, x2, y2, cx, cy, r) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const fx = x1 - cx;
  const fy = y1 - cy;
  const c = fx * fx + fy * fy - r * r;
  if (c <= 0) return 0;
  const a = dx * dx + dy * dy;
  if (a < 1e-12) return -1;
  const b = 2 * (fx * dx + fy * dy);
  const disc = b * b - 4 * a * c;
  if (disc < 0) return -1;
  const sq = Math.sqrt(disc);
  let t = (-b - sq) / (2 * a);
  if (t < 0) t = (-b + sq) / (2 * a);
  if (t < 0 || t > 1) return -1;
  return t;
}

/** Ближайшая к точке точка прямоугольника укрытия. */
function closestOnAABB(px, py, o) {
  return {
    x: clamp(px, o.x - o.w / 2, o.x + o.w / 2),
    y: clamp(py, o.y - o.h / 2, o.y + o.h / 2)
  };
}

/** Расстояние от точки до прямоугольника укрытия (0, если точка внутри). */
function distPointAABB(px, py, o) {
  const c = closestOnAABB(px, py, o);
  return Math.hypot(px - c.x, py - c.y);
}

// ─────────────────────────────────────────────────────────────────────────────
// Бинарная куча для A*
// ─────────────────────────────────────────────────────────────────────────────

class MinHeap {
  constructor() {
    this.ids = [];
    this.vals = [];
  }

  get size() {
    return this.ids.length;
  }

  push(id, val) {
    const ids = this.ids;
    const vals = this.vals;
    let i = ids.length;
    ids.push(id);
    vals.push(val);
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (vals[p] <= val) break;
      ids[i] = ids[p];
      vals[i] = vals[p];
      i = p;
    }
    ids[i] = id;
    vals[i] = val;
  }

  pop() {
    const ids = this.ids;
    const vals = this.vals;
    const top = ids[0];
    const lastId = ids.pop();
    const lastVal = vals.pop();
    const n = ids.length;
    if (n > 0) {
      let i = 0;
      for (;;) {
        const l = i * 2 + 1;
        if (l >= n) break;
        const r = l + 1;
        let m = l;
        if (r < n && vals[r] < vals[l]) m = r;
        if (vals[m] >= lastVal) break;
        ids[i] = ids[m];
        vals[i] = vals[m];
        i = m;
      }
      ids[i] = lastId;
      vals[i] = lastVal;
    }
    return top;
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// Класс Game
// ─────────────────────────────────────────────────────────────────────────────

export class Game {
  constructor({ tankId = 'strela', difficulty = 'veteran', emit = () => {}, rng = Math.random } = {}) {
    const tank = (typeof tankId === 'string' && TANKS[tankId]) || TANKS.strela;
    const diff = (typeof difficulty === 'string' && DIFFICULTIES[difficulty]) || DIFFICULTIES.veteran;

    this.tankId = tank.id;
    this.tank = tank;
    this.difficulty = diff.id;
    this.diff = diff;
    this.emit = typeof emit === 'function' ? emit : () => {};
    this.rng = typeof rng === 'function' ? rng : Math.random;

    this.phase = 'idle';
    this.started = false;
    this.wave = 1;

    this.enemies = [];
    this.shells = [];
    this.smokes = [];
    this.pickups = [];
    this.pendingSpawns = [];
    this.upgradeChoices = [];

    this.stats = { score: 0, kills: 0, shots: 0, hits: 0, bossKills: 0, time: 0, wave: 1, maxCombo: 0 };
    this.combo = 0;
    this.comboTimer = 0;
    this.comboMult = 1;

    this.waveClearPending = false;
    this.waveClearTimer = 0;

    // Укрытия: копия карты с состоянием. Бункеры несокрушимы (hp = Infinity, как в content.js).
    this.obstacles = OBSTACLES.map((o) => {
      const def = OBSTACLE_TYPES[o.type] || {};
      const destructible = !!def.destructible && Number.isFinite(def.hp);
      return {
        id: o.id,
        type: o.type,
        x: o.x,
        y: o.y,
        w: o.w,
        h: o.h,
        hp: destructible ? def.hp : Infinity,
        maxHp: destructible ? def.hp : Infinity,
        alive: true,
        destructible,
        hitFlash: 0,
        blocksLos: def.blocksLos !== false,
        explosive: !!def.explosive
      };
    });

    // Внутреннее состояние симуляции
    this._navVersion = 1;
    this._navCache = new Map();
    this._enemySeq = 0;
    this._shellSeq = 0;
    this._pickupSeq = 0;
    this._smokeSeq = 0;
    this._recentGates = [];
    this._god = false;

    this.player = this._makePlayer(tank);
    this.debug = this._makeDebug();
  }

  // ───────────────────────────────────────────────────────────────────────────
  // Публичный API (контракт 4.1–4.6)
  // ───────────────────────────────────────────────────────────────────────────

  /** Начать бой: волна 1. Повторный вызов — no-op. */
  start() {
    if (this.started) return;
    this.started = true;
    this.phase = 'playing';
    this.wave = 1;
    this.stats.wave = 1;
    this._startWave(1);
  }

  /**
   * Основной шаг симуляции. Вызывается только пока нет паузы/оверлея.
   * В фазах idle/choice/gameover — no-op. dt ≤ 0 или нечисловой — игнор; dt > 0.05 — клампится.
   */
  update(dt, controls) {
    if (this.phase !== 'playing') return;
    if (typeof dt !== 'number' || !Number.isFinite(dt) || dt <= 0) return;
    if (dt > 0.05) dt = 0.05;

    const c = controls && typeof controls === 'object' ? controls : {};
    const p = this.player;

    this.stats.time += dt;

    // 1. Таймеры игрока и комбо
    if (p.reloadLeft > 0) p.reloadLeft = Math.max(0, p.reloadLeft - dt);
    if (p.smokeCooldownLeft > 0) p.smokeCooldownLeft = Math.max(0, p.smokeCooldownLeft - dt);
    if (p.invuln > 0) p.invuln = Math.max(0, p.invuln - dt);
    if (p.hitFlash > 0) p.hitFlash = Math.max(0, p.hitFlash - dt * 4);
    if (p.recoil > 0) p.recoil = Math.max(0, p.recoil - dt * 6);
    if (p.rageTimer > 0) p.rageTimer = Math.max(0, p.rageTimer - dt);

    if (this.combo > 0) {
      this.comboTimer -= dt;
      if (this.comboTimer <= 0) {
        this.combo = 0;
        this.comboTimer = 0;
        this.comboMult = 1;
        this._emit({ type: 'combo_reset', reason: 'timeout' });
      }
    } else {
      this.comboTimer = 0;
      this.comboMult = 1;
    }

    // 2. Дым: старение и удаление просроченных облаков (до расчёта линии огня)
    if (this.smokes.length) {
      let expired = false;
      for (const s of this.smokes) {
        s.age += dt;
        s.life -= dt;
        if (s.life <= 0) expired = true;
      }
      if (expired) this.smokes = this.smokes.filter((s) => s.life > 0);
    }

    // 3. Игрок: движение, прицел, огонь, дым
    this._updatePlayer(dt, c);

    // 4. Выход отложенных врагов (включая подкрепления босса)
    this._updatePendingSpawns(dt);

    // 5. ИИ врагов (движение, прицеливание, стрельба, зарядка босса)
    for (const e of this.enemies) {
      if (e.alive) this._updateEnemyAI(e, dt);
    }

    // 6. Столкновения танков и укрытий
    this._resolveCollisions();

    // 7. Снаряды: полёт, попадания, взрывы, баки, урон
    this._updateShells(dt);

    // Если игрок погиб во время обработки снарядов — только чистим массивы и выходим.
    if (this.phase !== 'playing') {
      this._cleanup();
      return;
    }

    // 8. Бонусы: магнит, подбор, старение
    this._updatePickups(dt);

    // 9. Затухание вспышек укрытий
    for (const o of this.obstacles) {
      if (o.hitFlash > 0) o.hitFlash = Math.max(0, o.hitFlash - dt * 4);
    }

    // 10. Уборка мёртвых сущностей до конца update
    this._cleanup();

    // 11. Зачистка волны → задержка → выбор улучшения
    this._updateWaveClear(dt);
  }

  /**
   * Применить улучшение. Только в phase === 'choice' и только из upgradeChoices.
   * Возвращает true при успехе.
   */
  chooseUpgrade(id) {
    if (this.phase !== 'choice') return false;
    if (typeof id !== 'string' || !this.upgradeChoices.includes(id)) return false;
    if (!UPGRADES[id] || !(id in this.player.stacks)) return false;

    this._applyUpgrade(id);
    this.upgradeChoices = [];
    this.phase = 'playing';
    this.wave += 1;
    this.stats.wave = this.wave;

    this._emit({ type: 'upgrade_chosen', id, stacks: this.player.stacks[id] });
    this._startWave(this.wave);
    return true;
  }

  /** Итоги забега. Доступны в любой фазе и не зависят от фазы. */
  getSummary() {
    const s = this.stats;
    const shots = Math.max(0, Math.round(s.shots));
    const hits = clamp(Math.round(s.hits), 0, shots);
    return {
      tankId: this.tankId,
      difficulty: this.diff.name,
      difficultyId: this.difficulty,
      score: Math.round(s.score),
      wave: this.wave,
      kills: Math.round(s.kills),
      bossKills: Math.round(s.bossKills),
      shots,
      hits,
      accuracy: shots > 0 ? Math.round((hits / shots) * 100) : 0,
      time: Math.round(s.time),
      maxCombo: Math.round(s.maxCombo)
    };
  }

  // ───────────────────────────────────────────────────────────────────────────
  // Создание игрока и пересчёт характеристик
  // ───────────────────────────────────────────────────────────────────────────

  _makePlayer(tank) {
    const spawn = ARENA.playerSpawn;
    const player = {
      id: 'player',
      tankId: tank.id,
      type: tank.id,
      x: spawn.x,
      y: spawn.y,
      angle: spawn.angle,
      turretAngle: spawn.angle,
      radius: tank.radius,
      vx: 0,
      vy: 0,
      speed: tank.speed,
      maxHp: tank.maxHp,
      hp: tank.maxHp,
      damage: tank.damage,
      reload: tank.reload,
      shellSpeed: tank.shellSpeed,
      splash: tank.splash,
      reloadLeft: 0,
      recoil: 0,
      hitFlash: 0,
      invuln: 0,
      alive: true,
      rageTimer: 0,
      smokeCooldownLeft: 0,
      smokeCooldownMax: RULES.smokeCooldown,
      smokeDuration: RULES.smokeDuration,
      smokeRadius: RULES.smokeRadius,
      stacks: { damage: 0, reload: 0, hull: 0, speed: 0, splash: 0, smoke: 0, repair: 0 },
      turnRate: PLAYER_TURN_RATE[tank.id] || 7.5,
      steerRate: tank.tankTurnRate || 3,
      turretRate: tank.turretRate
    };
    return player;
  }

  /**
   * Пересчёт эффективных характеристик игрока от базы и числа стаков.
   * Здоровье клампится к актуальному максимуму; прибавки к максимуму — 25 за hull и 10 за repair.
   */
  _recalcPlayer() {
    const p = this.player;
    const b = this.tank;
    const s = p.stacks;
    p.damage = b.damage * (1 + 0.2 * s.damage);
    p.reload = b.reload * Math.pow(0.88, s.reload);
    p.speed = b.speed * (1 + 0.1 * s.speed);
    p.splash = b.splash * (1 + 0.22 * s.splash);
    p.maxHp = b.maxHp + 25 * s.hull + 10 * s.repair;
    p.hp = clamp(finite(p.hp, p.maxHp), 0, p.maxHp);
    p.smokeCooldownMax = RULES.smokeCooldown * Math.pow(0.82, s.smoke);
    p.smokeDuration = RULES.smokeDuration + 0.7 * s.smoke;
    p.smokeRadius = RULES.smokeRadius;
    p.shellSpeed = b.shellSpeed;
    p.radius = b.radius;
    p.turretRate = b.turretRate;
    p.turnRate = PLAYER_TURN_RATE[b.id] || 7.5;
    p.steerRate = b.tankTurnRate || 3;
  }

  /** Применить один стак улучшения (без проверки фазы; вызывается из chooseUpgrade). */
  _applyUpgrade(id) {
    const p = this.player;
    const oldHp = p.hp;
    p.stacks[id] += 1;
    this._recalcPlayer();
    if (id === 'hull') {
      p.hp = Math.min(p.maxHp, oldHp + 25);
    } else if (id === 'repair') {
      p.hp = Math.min(p.maxHp, oldHp + 0.35 * p.maxHp);
    } else {
      p.hp = Math.min(p.maxHp, Math.max(0, oldHp));
    }
  }

  // ───────────────────────────────────────────────────────────────────────────
  // Волны и спавн
  // ───────────────────────────────────────────────────────────────────────────

  /** Состав волны: {composition:{scout,line,heavy,mortar,goliath}, boss}. */
  _buildComposition(wave) {
    const c = { scout: 0, line: 0, heavy: 0, mortar: 0, goliath: 0 };
    const bossEvery = RULES.bossEvery;
    const isBoss = wave > 0 && wave % bossEvery === 0;

    if (isBoss) {
      const tier = Math.max(1, Math.round(wave / bossEvery));
      c.goliath = 1;
      if (tier === 1) {
        c.scout = 2;
      } else if (tier === 2) {
        c.scout = 3;
        c.line = 1;
        c.mortar = 1;
      } else if (tier === 3) {
        c.scout = 3;
        c.line = 2;
        c.mortar = 1;
      } else {
        c.scout = Math.min(6, 3 + Math.floor((tier - 1) / 2));
        c.line = Math.min(5, 2 + Math.floor((tier - 2) / 2));
        c.heavy = Math.min(3, Math.floor((tier - 2) / 3));
        c.mortar = Math.min(4, 1 + Math.floor((tier - 2) / 2));
      }
      return { composition: c, boss: true };
    }

    switch (wave) {
      case 1:
        c.scout = 3;
        break;
      case 2:
        c.scout = 3;
        c.line = 2;
        break;
      case 3:
        c.scout = 3;
        c.line = 2;
        c.mortar = 1;
        break;
      case 4:
        c.scout = 4;
        c.line = 2;
        c.mortar = 1;
        c.heavy = 1;
        break;
      case 6:
        c.scout = 4;
        c.line = 2;
        c.heavy = 1;
        c.mortar = 1;
        break;
      case 7:
        c.scout = 4;
        c.line = 3;
        c.heavy = 1;
        c.mortar = 1;
        break;
      case 8:
        c.scout = 5;
        c.line = 3;
        c.heavy = 1;
        c.mortar = 2;
        break;
      case 9:
        c.scout = 5;
        c.line = 3;
        c.heavy = 2;
        c.mortar = 2;
        break;
      default: {
        // Волны 11+ (и любые не-боссовые ≥ 10): процедурный рост состава.
        const k = Math.max(1, wave - 10);
        c.scout = Math.min(9, 5 + Math.floor(k * 0.35));
        c.line = Math.min(8, 3 + Math.floor(k * 0.26));
        c.heavy = Math.min(6, 2 + Math.floor(k * 0.16));
        c.mortar = Math.min(6, 2 + Math.floor(k * 0.2));
      }
    }
    return { composition: c, boss: false };
  }

  /** Заполнить pendingSpawns на волну и эмитить wave_start. */
  _startWave(wave) {
    this.wave = wave;
    this.stats.wave = wave;
    this.upgradeChoices = [];
    this.waveClearPending = false;
    this.waveClearTimer = 0;
    this.pendingSpawns = [];

    const { composition, boss } = this._buildComposition(wave);
    const tier = Math.max(1, Math.ceil(wave / RULES.bossEvery));

    // Очередь выхода: босс первым, остальные — в перемешанном порядке (разнообразие).
    const queue = [];
    if (boss) queue.push('goliath');
    const rest = [];
    for (const type of ['scout', 'line', 'heavy', 'mortar']) {
      for (let i = 0; i < (composition[type] || 0); i++) rest.push(type);
    }
    for (let i = rest.length - 1; i > 0; i--) {
      const j = Math.floor(this._rand() * (i + 1));
      const tmp = rest[i];
      rest[i] = rest[j];
      rest[j] = tmp;
    }
    queue.push(...rest);
    while (queue.length > MAX_WAVE_ENEMIES) queue.pop();

    for (let i = 0; i < queue.length; i++) {
      const type = queue[i];
      const isBoss = type === 'goliath';
      const delay = boss
        ? i === 0
          ? 2.0
          : 4.7 + (i - 1) * RULES.enemySpawnGap
        : RULES.enemySpawnDelay + i * RULES.enemySpawnGap;
      const gate = this._pickGate();
      this.pendingSpawns.push({
        id: 'enemy-' + ++this._enemySeq,
        type,
        x: gate.x,
        y: gate.y,
        delay,
        boss: isBoss
      });
    }

    this._emit({
      type: 'wave_start',
      wave,
      boss: !!boss,
      composition: { ...composition },
      tier
    });
  }

  /**
   * Выбрать ворота для выхода: подальше от игрока (≥ 560, если возможно), не впритык к другим
   * врагам/запланированным выходам, разнообразно (штраф за недавно использованные) + немного rng.
   */
  _pickGate() {
    const p = this.player;
    let candidates = [];
    for (let i = 0; i < GATES.length; i++) {
      const g = GATES[i];
      if (Math.hypot(g.x - p.x, g.y - p.y) >= 560) candidates.push(i);
    }
    if (!candidates.length) candidates = GATES.map((_, i) => i);

    let bestIdx = candidates[0];
    let bestScore = -Infinity;
    for (const i of candidates) {
      const g = GATES[i];
      const dp = Math.hypot(g.x - p.x, g.y - p.y);
      let minOther = Infinity;
      for (const e of this.enemies) {
        if (!e.alive) continue;
        const d = Math.hypot(g.x - e.x, g.y - e.y);
        if (d < minOther) minOther = d;
      }
      for (const ps of this.pendingSpawns) {
        const d = Math.hypot(g.x - ps.x, g.y - ps.y);
        if (d < minOther) minOther = d;
      }
      if (!Number.isFinite(minOther)) minOther = 600;
      let score = Math.min(dp, 1400) * 0.5 + Math.min(minOther, 500) * 0.9 + this._rand() * 180;
      const recent = this._recentGates.indexOf(i);
      if (recent >= 0) score -= 260 - recent * 50;
      if (score > bestScore) {
        bestScore = score;
        bestIdx = i;
      }
    }
    this._recentGates.push(bestIdx);
    if (this._recentGates.length > 5) this._recentGates.shift();
    return GATES[bestIdx];
  }

  /** Убывание задержек pendingSpawns и выход врагов. */
  _updatePendingSpawns(dt) {
    if (!this.pendingSpawns.length) return;
    let spawned = false;
    for (const ps of this.pendingSpawns) {
      ps.delay -= dt;
      if (ps.delay <= 0 && !ps._spawned) {
        ps._spawned = true;
        spawned = true;
        this._spawnEnemyNow(ps);
      }
    }
    if (spawned) this.pendingSpawns = this.pendingSpawns.filter((ps) => !ps._spawned);
  }

  /** Создать врага по записи pendingSpawns (или debug-хука) и эмитить enemy_spawned. */
  _spawnEnemyNow(pending) {
    const def = ENEMIES[pending.type];
    if (!def) return null;
    const p = this.player;
    const wave = this.wave;
    const diff = this.diff;
    const boss = !!def.boss;
    const tier = boss ? Math.max(1, Math.round(wave / RULES.bossEvery)) : 0;

    // Масштабирование (контракт 4.4)
    const hpScale = boss ? 1 + 0.5 * (tier - 1) : 1 + 0.085 * (wave - 1);
    const maxHp = def.maxHp * hpScale * diff.enemyHp;
    const damage = def.damage * (1 + 0.045 * (wave - 1)) * diff.enemyDamage;
    const speed = def.speed * Math.min(1.3, 1 + 0.006 * (wave - 1)) * diff.enemySpeed;
    const baseScore = boss ? def.score + 500 * (tier - 1) : def.score;

    const rx = clamp(finite(pending.x, W / 2), def.radius + WALL_PAD, W - def.radius - WALL_PAD);
    const ry = clamp(finite(pending.y, H / 2), def.radius + WALL_PAD, H - def.radius - WALL_PAD);
    const toPlayer = Math.atan2(p.y - ry, p.x - rx);

    const enemy = {
      // Обязательные поля контракта 4.3
      id: pending.id,
      type: def.id,
      def,
      boss,
      alive: true,
      x: rx,
      y: ry,
      angle: toPlayer,
      turretAngle: toPlayer,
      radius: def.radius,
      vx: 0,
      vy: 0,
      speed,
      hp: maxHp,
      maxHp,
      hitFlash: 0,
      recoil: 0,
      spawnAge: 0,
      radialCharge: 0,
      enraged: false,
      phase2: false,
      phase3: false,
      orbitDir: this._rand() < 0.5 ? -1 : 1,
      // Дополнительные поля (ИИ/визуал/баланс)
      damage,
      reload: def.reload,
      shellSpeed: def.shellSpeed,
      splash: def.splash,
      reloadLeft: boss ? 1.2 + this._rand() * 0.4 : 0.7 + this._rand() * 0.9,
      fireRange: ENEMY_FIRE_RANGE[def.id] || 900,
      tier,
      score: baseScore,
      radialTimer: boss ? 4.2 + this._rand() * 1.6 : 0,
      // Внутреннее состояние навигации/ИИ
      orbitAngle: Math.atan2(ry - p.y, rx - p.x),
      lastMode: '',
      path: null,
      pathIndex: 0,
      pathGoal: null,
      thinkTimer: 0,
      stuckTime: 0,
      unstickTimer: 0,
      unstickSign: 1,
      _prevX: rx,
      _prevY: ry
    };

    this.enemies.push(enemy);
    this._emit({
      type: 'enemy_spawned',
      id: enemy.id,
      enemyType: enemy.type,
      boss,
      x: enemy.x,
      y: enemy.y
    });
    return enemy;
  }

  /** Подкрепление босса при пересечении порогов 66% / 33%. */
  _scheduleReinforcements(boss) {
    const tier = boss.tier || 1;
    const add = ['scout', 'scout'];
    if (tier >= 2) add.push('line');
    if (tier >= 3) add.push('mortar');
    for (let i = 0; i < add.length; i++) {
      const gate = this._pickGate();
      this.pendingSpawns.push({
        id: 'enemy-' + ++this._enemySeq,
        type: add[i],
        x: gate.x,
        y: gate.y,
        delay: 0.9 + i * 0.78,
        boss: false
      });
    }
    this.pendingSpawns.sort((a, b) => a.delay - b.delay);
  }

  // ───────────────────────────────────────────────────────────────────────────
  // Игрок: движение, прицел, огонь, дым, урон
  // ───────────────────────────────────────────────────────────────────────────

  _updatePlayer(dt, controls) {
    const p = this.player;
    const c = controls || {};
    const rage = p.rageTimer > 0;
    const effSpeed = p.speed * (rage ? RULES.rageSpeed : 1);
    const drive = c.drive && typeof c.drive === 'object' ? c.drive : null;

    if (drive) {
      // --- Танковое управление: W/S — газ вперёд/назад, A/D — поворот корпуса.
      // Камера в 3D следует за корпусом; башня независимо целится в точку прицела.
      const throttle = clamp(finite(drive.throttle), -1, 1);
      const steer = clamp(finite(drive.steer), -1, 1);
      const steerRate = finite(p.steerRate, 3) || 3;
      if (Math.abs(steer) > 0.001) {
        p.angle = normAngle(p.angle + steer * steerRate * dt);
      }
      const reverse = throttle < 0 ? RULES.tankReverseFactor : 1;
      const targetSpeed = throttle * effSpeed * reverse;
      const targetVx = Math.cos(p.angle) * targetSpeed;
      const targetVy = Math.sin(p.angle) * targetSpeed;
      // Чуть более инерционный разгон, чем в аркаде, — чтобы чувствовался вес машины.
      const accel = Math.max(650, p.speed * 5.2);
      const maxDv = accel * dt;
      p.vx += clamp(targetVx - p.vx, -maxDv, maxDv);
      p.vy += clamp(targetVy - p.vy, -maxDv, maxDv);
      if (Math.abs(p.vx) < 0.02) p.vx = 0;
      if (Math.abs(p.vy) < 0.02) p.vy = 0;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      this._constrainBody(p);
    } else {
      // --- Аркадное управление: вектор хода (клампим длину к 1), корпус доворачивается к нему.
      const mv = c.move && typeof c.move === 'object' ? c.move : null;
      let mx = mv ? finite(mv.x) : 0;
      let my = mv ? finite(mv.y) : 0;
      const ml = Math.hypot(mx, my);
      if (ml > 1) {
        mx /= ml;
        my /= ml;
      }
      if (ml < 0.02) {
        mx = 0;
        my = 0;
      }

      // --- Разгон/торможение к move * speed (Ярость учитывается динамически, не мутируя speed)
      const accel = Math.max(900, p.speed * 8.5);
      const maxDv = accel * dt;
      p.vx += clamp(mx * effSpeed - p.vx, -maxDv, maxDv);
      p.vy += clamp(my * effSpeed - p.vy, -maxDv, maxDv);
      if (Math.abs(p.vx) < 0.02) p.vx = 0;
      if (Math.abs(p.vy) < 0.02) p.vy = 0;

      p.x += p.vx * dt;
      p.y += p.vy * dt;
      this._constrainBody(p);

      // --- Корпус доворачивается к направлению хода
      const curSpeed = Math.hypot(p.vx, p.vy);
      let hx = 0;
      let hy = 0;
      if (mx !== 0 || my !== 0) {
        hx = mx;
        hy = my;
      } else if (curSpeed > 22) {
        hx = p.vx / curSpeed;
        hy = p.vy / curSpeed;
      }
      if (hx !== 0 || hy !== 0) {
        p.angle = turnToward(p.angle, Math.atan2(hy, hx), p.turnRate * dt);
      }
    }

    // --- Башня независимо доворачивается к точке прицела
    const aim = c.aim && typeof c.aim === 'object' ? c.aim : null;
    let aimAng = p.turretAngle;
    let aimOk = true;
    if (aim) {
      const ax = finite(aim.x, NaN);
      const ay = finite(aim.y, NaN);
      if (Number.isFinite(ax) && Number.isFinite(ay)) {
        const dx = ax - p.x;
        const dy = ay - p.y;
        const d = Math.hypot(dx, dy);
        if (d > 0.5) {
          aimAng = Math.atan2(dy, dx);
          p.turretAngle = turnToward(p.turretAngle, aimAng, p.turretRate * dt);
          aimOk = Math.abs(angleDiff(p.turretAngle, aimAng)) <= 0.18;
        } else {
          // Прицел ровно в игроке — fallback «вперёд» по текущему направлению башни
          aimOk = true;
        }
      }
    }

    // --- Огонь
    if (c.fire && p.reloadLeft <= 0 && aimOk) this._playerFire(rage);

    // --- Дым
    if (c.smoke && p.smokeCooldownLeft <= 0) this._playerSmoke();
  }

  /** Выстрел игрока (без проверок готовности — их делает _updatePlayer). */
  _playerFire(rage) {
    const p = this.player;
    const ang = p.turretAngle;
    const off = p.radius + 14;
    const mx = clamp(p.x + Math.cos(ang) * off, 3, W - 3);
    const my = clamp(p.y + Math.sin(ang) * off, 3, H - 3);
    const damage = p.damage * (rage ? RULES.rageDamage : 1);

    this._spawnShell({
      team: 'player',
      ownerType: 'player',
      x: mx,
      y: my,
      angle: ang,
      speed: p.shellSpeed,
      damage,
      splash: p.splash,
      radius: RULES.shellRadius,
      size: 5
    });

    p.reloadLeft = p.reload * (rage ? RULES.rageReload : 1);
    p.recoil = 1;
    this.stats.shots += 1;
    this._emit({ type: 'shot', team: 'player', ownerType: 'player', x: mx, y: my, angle: ang, kind: 'shell' });
  }

  /** Поставить дымовую завесу перед корпусом игрока (клампим в арену). */
  _playerSmoke() {
    const p = this.player;
    const sx = clamp(p.x + Math.cos(p.angle) * RULES.smokeOffset, 10, W - 10);
    const sy = clamp(p.y + Math.sin(p.angle) * RULES.smokeOffset, 10, H - 10);
    const radius = p.smokeRadius;
    const duration = p.smokeDuration;
    this.smokes.push({
      id: 'smoke-' + ++this._smokeSeq,
      x: sx,
      y: sy,
      radius,
      life: duration,
      maxLife: duration,
      age: 0
    });
    p.smokeCooldownLeft = p.smokeCooldownMax;
    this._emit({ type: 'smoke_used', x: sx, y: sy, radius, duration });
  }

  /**
   * Нанести урон игроку. Возвращает фактически снятое HP (0 — если урон не прошёл).
   * Учитывает godMode, invuln (кроме ignoreInvuln), сбрасывает комбо, обрабатывает смерть.
   */
  _applyPlayerDamage(amount, source, ignoreInvuln = false) {
    const p = this.player;
    const dmg = finite(amount, 0);
    if (!(dmg > 0) || !p.alive || this.phase !== 'playing' || this._god) return 0;
    if (!ignoreInvuln && p.invuln > 0) return 0;

    const before = p.hp;
    p.hp = Math.max(0, p.hp - dmg);
    const applied = before - p.hp;
    p.hitFlash = 1;
    p.invuln = Math.max(p.invuln, PLAYER_INVULN);

    this._emit({
      type: 'player_damaged',
      amount: applied,
      hp: p.hp,
      maxHp: p.maxHp,
      x: p.x,
      y: p.y,
      source: source || 'unknown'
    });

    if (this.combo > 0 || this.comboTimer > 0) {
      this.combo = 0;
      this.comboTimer = 0;
      this.comboMult = 1;
      this._emit({ type: 'combo_reset', reason: 'damage' });
    }

    if (p.hp <= 0) {
      p.hp = 0;
      p.alive = false;
      this._emit({ type: 'player_died', x: p.x, y: p.y });
      this.phase = 'gameover';
      this._emit({ type: 'gameover', summary: this.getSummary() });
    }
    return applied;
  }

  // ───────────────────────────────────────────────────────────────────────────
  // ИИ врагов
  // ───────────────────────────────────────────────────────────────────────────

  _updateEnemyAI(enemy, dt) {
    const p = this.player;
    const def = enemy.def;
    enemy.spawnAge += dt;
    if (enemy.hitFlash > 0) enemy.hitFlash = Math.max(0, enemy.hitFlash - dt * 4);
    if (enemy.recoil > 0) enemy.recoil = Math.max(0, enemy.recoil - dt * 6);
    if (enemy.reloadLeft > 0) enemy.reloadLeft = Math.max(0, enemy.reloadLeft - dt);

    // Фактическое перемещение за прошлый кадр (с учётом столкновений) — для детектора застревания.
    const movedLast = Math.hypot(enemy.x - enemy._prevX, enemy.y - enemy._prevY);
    enemy._prevX = enemy.x;
    enemy._prevY = enemy.y;

    const boss = !!enemy.boss;
    const enraged = !!enemy.enraged;
    const isMortar = !!def.mortar;

    const dxp = p.x - enemy.x;
    const dyp = p.y - enemy.y;
    const distToPlayer = Math.max(0.0001, Math.hypot(dxp, dyp));
    const ux = dxp / distToPlayer;
    const uy = dyp / distToPlayer;

    // Линия огня: структурная (укрытия) и с учётом дыма.
    const structLos = this._structuralLos(enemy.x, enemy.y, p.x, p.y);
    const fullLos = structLos && !this._smokeBlocks(enemy.x, enemy.y, p.x, p.y);

    const pr = def.preferredRange;
    const charging = boss && enemy.radialCharge > 0;
    const moveSpeed = enemy.speed * (enraged ? 1.3 : 1) * (charging ? 0.12 : 1);

    // --- Тактический режим
    let mode;
    if (charging) mode = 'hold';
    else if (isMortar) mode = distToPlayer > pr + 70 ? 'approach' : distToPlayer < pr - 70 ? 'retreat' : 'strafe';
    else if (!structLos) mode = 'approach';
    else mode = distToPlayer > pr + 45 ? 'approach' : distToPlayer < pr - 55 ? 'retreat' : 'strafe';

    let goalX = enemy.x;
    let goalY = enemy.y;
    const margin = enemy.radius + 16;

    if (mode === 'approach') {
      if (!structLos && !isMortar) {
        // Игрок за укрытием — ищем позицию для стрельбы с прямой видимостью.
        const flank = this._chooseFlankGoal(enemy);
        goalX = flank.x;
        goalY = flank.y;
      } else {
        const want = Math.max(110, pr * 0.88);
        goalX = clamp(p.x - ux * want, margin, W - margin);
        goalY = clamp(p.y - uy * want, margin, H - margin);
      }
    } else if (mode === 'retreat') {
      const want = pr + 90;
      goalX = clamp(p.x - ux * want, margin, W - margin);
      goalY = clamp(p.y - uy * want, margin, H - margin);
    } else if (mode === 'strafe') {
      if (enemy.lastMode !== 'strafe') enemy.orbitAngle = Math.atan2(enemy.y - p.y, enemy.x - p.x);
      const tangential = moveSpeed * (isMortar ? 0.55 : 0.75);
      enemy.orbitAngle = normAngle(enemy.orbitAngle + enemy.orbitDir * (tangential / Math.max(distToPlayer, 130)) * dt);
      goalX = clamp(p.x + Math.cos(enemy.orbitAngle) * pr, margin, W - margin);
      goalY = clamp(p.y + Math.sin(enemy.orbitAngle) * pr, margin, H - margin);
    }
    enemy.lastMode = mode;

    // --- Перепланирование маршрута A*
    enemy.thinkTimer -= dt;
    if (enemy.unstickTimer > 0) {
      enemy.unstickTimer -= dt;
      if (enemy.unstickTimer <= 0) {
        enemy.path = null;
        enemy.thinkTimer = 0;
      }
    } else if (mode !== 'hold') {
      const goalMoved = !enemy.pathGoal || Math.hypot(goalX - enemy.pathGoal.x, goalY - enemy.pathGoal.y) > 110;
      if (!enemy.path || enemy.thinkTimer <= 0 || goalMoved) {
        enemy.path = this._planPath(enemy.x, enemy.y, goalX, goalY, enemy.radius);
        enemy.pathIndex = 0;
        enemy.pathGoal = { x: goalX, y: goalY };
        enemy.thinkTimer = 0.34 + this._rand() * 0.24;
      }
    }

    // --- Направление к следующей точке маршрута
    let tx = goalX;
    let ty = goalY;
    if (enemy.path && enemy.path.length) {
      while (enemy.pathIndex < enemy.path.length) {
        const wp = enemy.path[enemy.pathIndex];
        if (Math.hypot(wp.x - enemy.x, wp.y - enemy.y) < 28) enemy.pathIndex++;
        else break;
      }
      if (enemy.pathIndex < enemy.path.length) {
        tx = enemy.path[enemy.pathIndex].x;
        ty = enemy.path[enemy.pathIndex].y;
      }
    }
    let dirX = tx - enemy.x;
    let dirY = ty - enemy.y;
    const dirLen = Math.hypot(dirX, dirY);
    if (dirLen > 0.0001) {
      dirX /= dirLen;
      dirY /= dirLen;
    } else {
      dirX = 0;
      dirY = 0;
    }
    let wantMove = mode !== 'hold' && dirLen > 10;

    // «Выход из застревания»: короткий манёвр вбок, затем перепланирование.
    if (enemy.unstickTimer > 0) {
      const px = -dirY * enemy.unstickSign;
      const py = dirX * enemy.unstickSign;
      if (px !== 0 || py !== 0) {
        dirX = px;
        dirY = py;
        wantMove = true;
      }
    }

    // Расталкивание с другими врагами (мягкая сила, чтобы не слипались в пробку).
    if (wantMove) {
      let sepX = 0;
      let sepY = 0;
      for (const other of this.enemies) {
        if (other === enemy || !other.alive) continue;
        const ox = enemy.x - other.x;
        const oy = enemy.y - other.y;
        const od = Math.hypot(ox, oy);
        const minD = enemy.radius + other.radius + 28;
        if (od > 0.001 && od < minD) {
          const w = ((minD - od) / minD) * 0.85;
          sepX += (ox / od) * w;
          sepY += (oy / od) * w;
        }
      }
      dirX += sepX;
      dirY += sepY;
      const nl = Math.hypot(dirX, dirY);
      if (nl > 0.0001) {
        dirX /= nl;
        dirY /= nl;
      } else {
        dirX = 0;
        dirY = 0;
      }
    }

    // --- Плавное ускорение/торможение
    const targetVx = wantMove ? dirX * moveSpeed : 0;
    const targetVy = wantMove ? dirY * moveSpeed : 0;
    const accel = Math.max(160, enemy.speed * 4.2) * (wantMove ? 1 : 1.6);
    const maxDv = accel * dt;
    enemy.vx += clamp(targetVx - enemy.vx, -maxDv, maxDv);
    enemy.vy += clamp(targetVy - enemy.vy, -maxDv, maxDv);
    if (!wantMove) {
      if (Math.abs(enemy.vx) < 0.5) enemy.vx = 0;
      if (Math.abs(enemy.vy) < 0.5) enemy.vy = 0;
    }
    enemy.x += enemy.vx * dt;
    enemy.y += enemy.vy * dt;

    // --- Корпус доворачивается к направлению движения
    if (wantMove) {
      const targetAng = Math.atan2(dirY, dirX);
      enemy.angle = turnToward(enemy.angle, targetAng, def.turnRate * (enraged ? 1.25 : 1) * dt);
    }

    // --- Башня: упреждение по скорости игрока
    const lead = isMortar
      ? (def.flightTime || MORTAR_DEFAULT_FLIGHT) * 0.9
      : Math.min(1.25, distToPlayer / Math.max(1, def.shellSpeed)) * 0.9;
    const aimX = p.x + p.vx * lead;
    const aimY = p.y + p.vy * lead;
    const aimAng = Math.atan2(aimY - enemy.y, aimX - enemy.x);
    const turretRate = def.turretRate * (enraged ? 1.2 : 1);
    if (charging) enemy.turretAngle = normAngle(enemy.turretAngle + 2.6 * dt);
    else enemy.turretAngle = turnToward(enemy.turretAngle, aimAng, turretRate * dt);

    // --- Босс: телеграф и круговой залп
    if (boss) {
      if (enemy.radialCharge > 0) {
        enemy.radialCharge = Math.max(0, enemy.radialCharge - dt);
        if (enemy.radialCharge <= 0) this._bossRadialVolley(enemy);
      } else {
        enemy.radialTimer -= dt;
        if (enemy.radialTimer <= 0) {
          enemy.radialCharge = BOSS_CHARGE_TIME;
          this._emit({ type: 'boss_charge', x: enemy.x, y: enemy.y, duration: BOSS_CHARGE_TIME });
        }
      }
    }

    // --- Огонь
    const aligned = Math.abs(angleDiff(enemy.turretAngle, aimAng)) <= def.fireArc;
    const inRange = distToPlayer <= (enemy.fireRange || ENEMY_FIRE_RANGE[def.id] || 900);
    if (enemy.reloadLeft <= 0 && inRange && aligned && p.alive) {
      if (boss) {
        if (enemy.radialCharge <= 0) this._bossFanFire(enemy, aimAng);
      } else if (isMortar) {
        this._mortarFire(enemy);
      } else if (fullLos) {
        this._enemyFireSingle(enemy, aimAng);
      }
    }

    // --- Детектор застревания
    const wantSpeed = wantMove ? moveSpeed : 0;
    if (wantMove && enemy.unstickTimer <= 0 && movedLast < Math.max(3, wantSpeed * dt * 0.28)) {
      enemy.stuckTime += dt;
    } else {
      enemy.stuckTime = Math.max(0, enemy.stuckTime - dt * 1.5);
    }
    if (enemy.stuckTime > 0.6 && mode !== 'hold') {
      enemy.stuckTime = 0;
      enemy.unstickTimer = 0.38;
      enemy.unstickSign = enemy.orbitDir;
      if (this._rand() < 0.4) enemy.orbitDir *= -1;
      enemy.path = null;
      enemy.thinkTimer = 0;
    }
  }

  /** Позиция для стрельбы вокруг игрока с прямой видимостью (когда игрок прячется за укрытием). */
  _chooseFlankGoal(enemy) {
    const p = this.player;
    const r = clamp(enemy.radius + 14, 30, 90);
    let best = null;
    let bestScore = Infinity;
    const rings = [105, 150, 200];
    for (let ri = 0; ri < rings.length; ri++) {
      const rad = rings[ri];
      for (let k = 0; k < 12; k++) {
        const a = k * (Math.PI / 6) + ri * 0.21;
        const x = p.x + Math.cos(a) * rad;
        const y = p.y + Math.sin(a) * rad;
        if (x < r + 10 || y < r + 10 || x > W - r - 10 || y > H - r - 10) continue;
        if (this._pointBlocked(x, y, enemy.radius + 12)) continue;
        if (!this._structuralLos(x, y, p.x, p.y)) continue;
        const score = Math.hypot(x - enemy.x, y - enemy.y) + ri * 24 + this._rand() * 14;
        if (score < bestScore) {
          bestScore = score;
          best = { x, y };
        }
      }
    }
    if (best) return best;
    return {
      x: clamp(p.x, r + 10, W - r - 10),
      y: clamp(p.y, r + 10, H - r - 10)
    };
  }

  /** Одиночный выстрел scout / line / heavy. */
  _enemyFireSingle(enemy, aimAng) {
    const def = enemy.def;
    const inSmoke = this._enemyInSmoke(enemy);
    const spread = (ENEMY_SPREAD[def.id] ?? 0.04) * (inSmoke ? SMOKE_SPREAD_MULT : 1);
    const ang = aimAng + (this._rand() * 2 - 1) * spread;
    const off = enemy.radius + 10;
    const mx = clamp(enemy.x + Math.cos(enemy.turretAngle) * off, 4, W - 4);
    const my = clamp(enemy.y + Math.sin(enemy.turretAngle) * off, 4, H - 4);
    let radius = 5;
    let size = 6;
    if (def.id === 'line') {
      radius = 6;
      size = 7;
    } else if (def.id === 'heavy') {
      radius = 7;
      size = 10;
    }
    this._spawnShell({
      team: 'enemy',
      ownerType: def.id,
      x: mx,
      y: my,
      angle: ang,
      speed: def.shellSpeed,
      damage: enemy.damage,
      splash: def.splash,
      radius,
      size
    });
    enemy.reloadLeft = def.reload;
    enemy.recoil = 1;
    this._emit({ type: 'shot', team: 'enemy', ownerType: def.id, x: mx, y: my, angle: ang });
  }

  /** Навесной выстрел миномёта: упреждение + разброс, при дыме — ошибка цели до 140 ед. */
  _mortarFire(enemy) {
    const def = enemy.def;
    const p = this.player;
    const flightTime = def.flightTime || MORTAR_DEFAULT_FLIGHT;

    // Упреждение по скорости игрока на время полёта
    const lead = flightTime * 0.9;
    let tx = p.x + p.vx * lead;
    let ty = p.y + p.vy * lead;

    // Дымовая ошибка: игрок в облаке или облако пересекает линию «миномёт → игрок»
    let smokeErr = false;
    for (const s of this.smokes) {
      if (Math.hypot(p.x - s.x, p.y - s.y) <= s.radius * 0.9) {
        smokeErr = true;
        break;
      }
      if (segCircle(enemy.x, enemy.y, p.x, p.y, s.x, s.y, s.radius) >= 0) {
        smokeErr = true;
        break;
      }
    }
    const mag = this._rand() * (smokeErr ? 140 : 32);
    const sa = this._rand() * TAU;
    tx = clamp(tx + Math.cos(sa) * mag, 26, W - 26);
    ty = clamp(ty + Math.sin(sa) * mag, 26, H - 26);

    const off = enemy.radius + 10;
    const mx = clamp(enemy.x + Math.cos(enemy.turretAngle) * off, 4, W - 4);
    const my = clamp(enemy.y + Math.sin(enemy.turretAngle) * off, 4, H - 4);
    const id = 'shell-' + ++this._shellSeq;

    this.shells.push({
      id,
      kind: 'mortar',
      team: 'enemy',
      ownerType: 'mortar',
      x: mx,
      y: my,
      prevX: mx,
      prevY: my,
      startX: mx,
      startY: my,
      targetX: tx,
      targetY: ty,
      t: 0,
      flightTime,
      radius: 7,
      size: 9,
      damage: enemy.damage,
      splash: def.splash,
      age: 0
    });

    enemy.reloadLeft = def.reload;
    enemy.recoil = 1;
    this._emit({
      type: 'shot',
      team: 'enemy',
      ownerType: 'mortar',
      x: mx,
      y: my,
      angle: Math.atan2(ty - my, tx - mx),
      kind: 'mortar',
      targetX: tx,
      targetY: ty,
      flightTime
    });
  }

  /** Веер босса: 3 снаряда (в ярости 5) одним событием shot с fan. */
  _bossFanFire(enemy, aimAng) {
    const def = enemy.def;
    const count = enemy.enraged ? 5 : 3;
    const spread = ENEMY_SPREAD.goliath * (this._enemyInSmoke(enemy) ? SMOKE_SPREAD_MULT : 1);
    const base = aimAng + (this._rand() * 2 - 1) * spread * 0.6;
    const off = enemy.radius + 12;
    const mx = clamp(enemy.x + Math.cos(enemy.turretAngle) * off, 4, W - 4);
    const my = clamp(enemy.y + Math.sin(enemy.turretAngle) * off, 4, H - 4);

    for (let i = 0; i < count; i++) {
      const a = base + (i - (count - 1) / 2) * BOSS_FAN_STEP + (this._rand() - 0.5) * 0.02;
      this._spawnShell({
        team: 'enemy',
        ownerType: 'goliath',
        x: mx,
        y: my,
        angle: a,
        speed: def.shellSpeed,
        damage: enemy.damage,
        splash: def.splash,
        radius: 7,
        size: 11
      });
    }
    enemy.reloadLeft = def.reload * (enemy.enraged ? 0.68 : 1);
    enemy.recoil = 1;
    this._emit({ type: 'shot', team: 'enemy', ownerType: 'goliath', x: mx, y: my, angle: enemy.turretAngle, fan: count });
  }

  /** Круговой залп босса: 12 снарядов (в ярости 14) по кругу + boss_volley. */
  _bossRadialVolley(enemy) {
    const def = enemy.def;
    const count = enemy.enraged ? 14 : 12;
    const cx = enemy.x;
    const cy = enemy.y;
    const startAngle = this._rand() * TAU;
    for (let i = 0; i < count; i++) {
      const a = startAngle + (i * TAU) / count;
      const sx = clamp(cx + Math.cos(a) * (enemy.radius + 8), 4, W - 4);
      const sy = clamp(cy + Math.sin(a) * (enemy.radius + 8), 4, H - 4);
      this._spawnShell({
        team: 'enemy',
        ownerType: 'goliath',
        x: sx,
        y: sy,
        angle: a,
        speed: def.shellSpeed,
        damage: enemy.damage,
        splash: def.splash,
        radius: 7,
        size: 11
      });
    }
    enemy.radialCharge = 0;
    enemy.radialTimer = enemy.enraged ? 3.2 + this._rand() * 1.4 : 4.0 + this._rand() * 2.0;
    enemy.reloadLeft = Math.max(enemy.reloadLeft, 0.65);
    this._emit({ type: 'boss_volley', x: cx, y: cy, count });
  }

  // ───────────────────────────────────────────────────────────────────────────
  // Линия огня и дым
  // ───────────────────────────────────────────────────────────────────────────

  /** Структурная линия огня: живые укрытия с blocksLos !== false блокируют отрезок. */
  _structuralLos(x1, y1, x2, y2) {
    for (const o of this.obstacles) {
      if (!o.alive || !o.blocksLos) continue;
      if (segAABB(x1, y1, x2, y2, o.x - o.w / 2, o.y - o.h / 2, o.x + o.w / 2, o.y + o.h / 2) >= 0) return false;
    }
    return true;
  }

  /**
   * Дым блокирует линию огня, если отрезок пересекает облако, а стреляющий не находится
   * внутри него (dist(стреляющий, центр) > radius * 0.75). Игрок стреляет сквозь дым свободно.
   */
  _smokeBlocks(x1, y1, x2, y2) {
    for (const s of this.smokes) {
      if (Math.hypot(x1 - s.x, y1 - s.y) <= s.radius * 0.75) continue;
      if (segCircle(x1, y1, x2, y2, s.x, s.y, s.radius) >= 0) return true;
    }
    return false;
  }

  /** Находится ли враг внутри дымового облака (для расширенного разброса). */
  _enemyInSmoke(enemy) {
    for (const s of this.smokes) {
      if (Math.hypot(enemy.x - s.x, enemy.y - s.y) <= s.radius * 0.75) return true;
    }
    return false;
  }

  // ───────────────────────────────────────────────────────────────────────────
  // Навигация (A* по сетке 50×50 с учётом радиуса танка)
  // ───────────────────────────────────────────────────────────────────────────

  /** Сетка заблокированных клеток для заданного клиренса (кэшируется до разрушения укрытий). */
  _getNavGrid(clearance) {
    const key = Math.round(clearance);
    const hit = this._navCache.get(key);
    if (hit && hit.version === this._navVersion) return hit.blocked;
    const blocked = new Uint8Array(GRID_N);
    const pad = clearance + WALL_PAD;
    for (let r = 0; r < GRID_ROWS; r++) {
      const cy = (r + 0.5) * GRID;
      for (let c = 0; c < GRID_COLS; c++) {
        const cx = (c + 0.5) * GRID;
        let b = cx < pad || cy < pad || cx > W - pad || cy > H - pad;
        if (!b) {
          for (const o of this.obstacles) {
            if (!o.alive) continue;
            if (
              cx > o.x - o.w / 2 - clearance &&
              cx < o.x + o.w / 2 + clearance &&
              cy > o.y - o.h / 2 - clearance &&
              cy < o.y + o.h / 2 + clearance
            ) {
              b = true;
              break;
            }
          }
        }
        blocked[r * GRID_COLS + c] = b ? 1 : 0;
      }
    }
    this._navCache.set(key, { version: this._navVersion, blocked });
    return blocked;
  }

  /** Ближайшая свободная клетка (BFS) — для старта/цели, попавших в «раздутую» зону укрытия. */
  _nearestFreeCell(blocked, startIdx) {
    const queue = new Int32Array(GRID_N);
    const seen = new Uint8Array(GRID_N);
    let qh = 0;
    let qt = 0;
    queue[qt++] = startIdx;
    seen[startIdx] = 1;
    while (qh < qt) {
      const cur = queue[qh++];
      if (!blocked[cur]) return cur;
      const cc = cur % GRID_COLS;
      const cr = (cur - cc) / GRID_COLS;
      for (let k = 0; k < 8; k++) {
        const nc = cc + DIRS8[k][0];
        const nr = cr + DIRS8[k][1];
        if (nc < 0 || nr < 0 || nc >= GRID_COLS || nr >= GRID_ROWS) continue;
        const ni = nr * GRID_COLS + nc;
        if (seen[ni]) continue;
        seen[ni] = 1;
        queue[qt++] = ni;
      }
    }
    return startIdx;
  }

  /** Можно ли проехать отрезком, не задев укрытия и границы арены (для сглаживания маршрута). */
  _moveClear(x1, y1, x2, y2, radius) {
    const pad = radius + WALL_PAD;
    if (
      x1 < pad || y1 < pad || x2 < pad || y2 < pad ||
      x1 > W - pad || y1 > H - pad || x2 > W - pad || y2 > H - pad
    ) {
      return false;
    }
    const ex = radius + 2;
    for (const o of this.obstacles) {
      if (!o.alive) continue;
      if (
        segAABB(
          x1, y1, x2, y2,
          o.x - o.w / 2 - ex, o.y - o.h / 2 - ex,
          o.x + o.w / 2 + ex, o.y + o.h / 2 + ex
        ) >= 0
      ) {
        return false;
      }
    }
    return true;
  }

  /** Точка занята укрытием/вне арены (с запасом radius)? */
  _pointBlocked(x, y, radius) {
    if (x < radius + WALL_PAD || y < radius + WALL_PAD || x > W - radius - WALL_PAD || y > H - radius - WALL_PAD) return true;
    for (const o of this.obstacles) {
      if (!o.alive) continue;
      if (
        x > o.x - o.w / 2 - radius && x < o.x + o.w / 2 + radius &&
        y > o.y - o.h / 2 - radius && y < o.y + o.h / 2 + radius
      ) {
        return true;
      }
    }
    return false;
  }

  /**
   * Построить сглаженный маршрут от (sx,sy) к (gx,gy) для тела радиуса radius.
   * Возвращает массив путевых точек (без стартовой); пустой массив — идти напрямую/цель рядом.
   */
  _planPath(sx, sy, gx, gy, radius) {
    const clearance = radius + 12;
    const blocked = this._getNavGrid(clearance);

    const sc = clamp(Math.floor(sx / GRID), 0, GRID_COLS - 1);
    const sr = clamp(Math.floor(sy / GRID), 0, GRID_ROWS - 1);
    let sIdx = sr * GRID_COLS + sc;
    if (blocked[sIdx]) sIdx = this._nearestFreeCell(blocked, sIdx);

    const gc = clamp(Math.floor(gx / GRID), 0, GRID_COLS - 1);
    const gr = clamp(Math.floor(gy / GRID), 0, GRID_ROWS - 1);
    let gIdx = gr * GRID_COLS + gc;
    if (blocked[gIdx]) gIdx = this._nearestFreeCell(blocked, gIdx);

    if (sIdx === gIdx) return [];

    const gScore = new Float32Array(GRID_N).fill(Infinity);
    const came = new Int32Array(GRID_N).fill(-1);
    const closed = new Uint8Array(GRID_N);
    const heap = new MinHeap();
    const heuristic = (idx) => {
      const c = idx % GRID_COLS;
      const r = (idx - c) / GRID_COLS;
      const dx = Math.abs(c - gc);
      const dy = Math.abs(r - gr);
      return dx + dy - 0.5857864376 * Math.min(dx, dy);
    };

    gScore[sIdx] = 0;
    heap.push(sIdx, heuristic(sIdx));
    let found = false;

    while (heap.size > 0) {
      const cur = heap.pop();
      if (closed[cur]) continue;
      closed[cur] = 1;
      if (cur === gIdx) {
        found = true;
        break;
      }
      const cc = cur % GRID_COLS;
      const cr = (cur - cc) / GRID_COLS;
      for (let k = 0; k < 8; k++) {
        const dc = DIRS8[k][0];
        const dr = DIRS8[k][1];
        const nc = cc + dc;
        const nr = cr + dr;
        if (nc < 0 || nr < 0 || nc >= GRID_COLS || nr >= GRID_ROWS) continue;
        const ni = nr * GRID_COLS + nc;
        if (closed[ni] || blocked[ni]) continue;
        // Запрет срезать углы по диагонали
        if (dc !== 0 && dr !== 0 && (blocked[cr * GRID_COLS + nc] || blocked[nr * GRID_COLS + cc])) continue;
        const step = dc !== 0 && dr !== 0 ? 1.4142135624 : 1;
        const ng = gScore[cur] + step;
        if (ng + 1e-6 < gScore[ni]) {
          gScore[ni] = ng;
          came[ni] = cur;
          heap.push(ni, ng + heuristic(ni) * 1.001);
        }
      }
    }

    if (!found) return [];

    const cells = [];
    let cur = gIdx;
    let guard = 0;
    while (cur !== -1 && guard++ <= GRID_N) {
      cells.push(cur);
      if (cur === sIdx) break;
      cur = came[cur];
    }
    if (cells[cells.length - 1] !== sIdx) return [];
    cells.reverse();

    const pts = [];
    for (const idx of cells) {
      const c = idx % GRID_COLS;
      const r = (idx - c) / GRID_COLS;
      pts.push({ x: (c + 0.5) * GRID, y: (r + 0.5) * GRID });
    }

    // Сглаживание «натягиванием нити»: из текущей позиции прыгаем в самую дальнюю видимую точку.
    const out = [];
    let cx = sx;
    let cy = sy;
    let i = 1;
    while (i < pts.length) {
      let j = pts.length - 1;
      while (j > i && !this._moveClear(cx, cy, pts[j].x, pts[j].y, radius)) j--;
      out.push(pts[j]);
      cx = pts[j].x;
      cy = pts[j].y;
      i = j + 1;
    }
    return out;
  }

  // ───────────────────────────────────────────────────────────────────────────
  // Столкновения
  // ───────────────────────────────────────────────────────────────────────────

  _bodyMass(body) {
    if (body.boss) return 5;
    if (body === this.player) return 1.4;
    return 1;
  }

  /** Вытолкнуть круглое тело из укрытий и вернуть в границы арены; погасить скорость «в стену». */
  _constrainBody(body) {
    const r = body.radius;
    const minX = r + WALL_PAD;
    const maxX = W - r - WALL_PAD;
    const minY = r + WALL_PAD;
    const maxY = H - r - WALL_PAD;

    for (let pass = 0; pass < 2; pass++) {
      if (body.x < minX) {
        body.x = minX;
        if (body.vx < 0) body.vx = 0;
      } else if (body.x > maxX) {
        body.x = maxX;
        if (body.vx > 0) body.vx = 0;
      }
      if (body.y < minY) {
        body.y = minY;
        if (body.vy < 0) body.vy = 0;
      } else if (body.y > maxY) {
        body.y = maxY;
        if (body.vy > 0) body.vy = 0;
      }

      for (const o of this.obstacles) {
        if (!o.alive) continue;
        const minOx = o.x - o.w / 2;
        const maxOx = o.x + o.w / 2;
        const minOy = o.y - o.h / 2;
        const maxOy = o.y + o.h / 2;
        const cx = clamp(body.x, minOx, maxOx);
        const cy = clamp(body.y, minOy, maxOy);
        const dx = body.x - cx;
        const dy = body.y - cy;
        const d2 = dx * dx + dy * dy;
        if (d2 >= r * r) continue;

        let nx;
        let ny;
        let push;
        if (d2 > 1e-8) {
          const d = Math.sqrt(d2);
          nx = dx / d;
          ny = dy / d;
          push = r - d;
        } else {
          // Центр внутри AABB (не должно случаться, но обрабатываем): выталкиваем по ближайшей грани.
          const left = body.x - minOx;
          const right = maxOx - body.x;
          const top = body.y - minOy;
          const bottom = maxOy - body.y;
          const m = Math.min(left, right, top, bottom);
          if (m === left) {
            nx = -1;
            ny = 0;
            push = left + r;
          } else if (m === right) {
            nx = 1;
            ny = 0;
            push = right + r;
          } else if (m === top) {
            nx = 0;
            ny = -1;
            push = top + r;
          } else {
            nx = 0;
            ny = 1;
            push = bottom + r;
          }
        }
        body.x += nx * push;
        body.y += ny * push;
        const vn = body.vx * nx + body.vy * ny;
        if (vn < 0) {
          body.vx -= vn * nx;
          body.vy -= vn * ny;
        }
      }
    }
  }

  /** Расталкивание танков (player + живые враги) и финальная коррекция укрытий/границ. */
  _resolveCollisions() {
    const bodies = [];
    if (this.player.alive) bodies.push(this.player);
    for (const e of this.enemies) {
      if (e.alive) bodies.push(e);
    }

    for (let iter = 0; iter < 2; iter++) {
      for (const b of bodies) this._constrainBody(b);
      for (let i = 0; i < bodies.length; i++) {
        for (let j = i + 1; j < bodies.length; j++) {
          const a = bodies[i];
          const b = bodies[j];
          let dx = b.x - a.x;
          let dy = b.y - a.y;
          const minD = a.radius + b.radius;
          const d2 = dx * dx + dy * dy;
          if (d2 >= minD * minD) continue;
          let d = Math.sqrt(d2);
          if (d < 1e-6) {
            dx = 1;
            dy = 0;
            d = 1;
          } else {
            dx /= d;
            dy /= d;
          }
          const overlap = minD - d;
          const ma = this._bodyMass(a);
          const mb = this._bodyMass(b);
          const wa = mb / (ma + mb);
          const wb = ma / (ma + mb);
          a.x -= dx * overlap * wa;
          a.y -= dy * overlap * wa;
          b.x += dx * overlap * wb;
          b.y += dy * overlap * wb;

          // Погасить относительную скорость сближения (неупругий контакт).
          const rvx = b.vx - a.vx;
          const rvy = b.vy - a.vy;
          const vn = rvx * dx + rvy * dy;
          if (vn < 0) {
            const imp = -vn / (1 / ma + 1 / mb);
            a.vx -= (dx * imp) / ma;
            a.vy -= (dy * imp) / ma;
            b.vx += (dx * imp) / mb;
            b.vy += (dy * imp) / mb;
          }
        }
      }
    }
    for (const b of bodies) this._constrainBody(b);
  }

  // ───────────────────────────────────────────────────────────────────────────
  // Снаряды
  // ───────────────────────────────────────────────────────────────────────────

  /** Создать обычный снаряд и положить в game.shells. */
  _spawnShell({ team, ownerType, x, y, angle, speed, damage, splash, radius, size }) {
    const id = 'shell-' + ++this._shellSeq;
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    const shell = {
      id,
      kind: 'shell',
      team,
      ownerType,
      x,
      y,
      prevX: x,
      prevY: y,
      vx: cos * speed,
      vy: sin * speed,
      radius: radius || RULES.shellRadius,
      size: size || 5,
      damage,
      splash,
      age: 0,
      countedHit: false
    };
    this.shells.push(shell);
    return shell;
  }

  _updateShells(dt) {
    for (const s of this.shells) {
      if (s.dead) continue;
      s.prevX = s.x;
      s.prevY = s.y;
      s.age = (s.age || 0) + dt;

      if (s.kind === 'mortar') {
        s.t = Math.min(1, s.t + dt / s.flightTime);
        s.x = s.startX + (s.targetX - s.startX) * s.t;
        s.y = s.startY + (s.targetY - s.startY) * s.t;
        if (s.t >= 1 - 1e-9) this._impactShell(s, s.targetX, s.targetY, null);
        continue;
      }

      const nx = s.x + s.vx * dt;
      const ny = s.y + s.vy * dt;

      // Свип-коллизия по отрезку [prev → next]: выбираем самое раннее попадание.
      let bestT = 2;
      let hitType = null;
      let hitTarget = null;

      for (const o of this.obstacles) {
        if (!o.alive) continue;
        const t = segAABB(
          s.x, s.y, nx, ny,
          o.x - o.w / 2 - s.radius, o.y - o.h / 2 - s.radius,
          o.x + o.w / 2 + s.radius, o.y + o.h / 2 + s.radius
        );
        if (t >= 0 && t < bestT) {
          bestT = t;
          hitType = 'obstacle';
          hitTarget = o;
        }
      }

      if (s.team === 'player') {
        for (const e of this.enemies) {
          if (!e.alive) continue;
          const t = segCircle(s.x, s.y, nx, ny, e.x, e.y, e.radius + s.radius);
          if (t >= 0 && t < bestT) {
            bestT = t;
            hitType = 'enemy';
            hitTarget = e;
          }
        }
      } else if (this.player.alive) {
        const t = segCircle(s.x, s.y, nx, ny, this.player.x, this.player.y, this.player.radius + s.radius);
        if (t >= 0 && t < bestT) {
          bestT = t;
          hitType = 'player';
          hitTarget = this.player;
        }
      }

      if (hitType) {
        const hx = s.x + (nx - s.x) * bestT;
        const hy = s.y + (ny - s.y) * bestT;
        s.x = hx;
        s.y = hy;
        const direct = hitType === 'player' ? { kind: 'player', target: this.player } : { kind: hitType, target: hitTarget };
        this._impactShell(s, hx, hy, direct);
      } else {
        s.x = nx;
        s.y = ny;
        if (s.age > SHELL_MAX_AGE || s.x < -40 || s.y < -40 || s.x > W + 40 || s.y > H + 40) {
          s.dead = true;
        }
      }
    }
  }

  /**
   * Взрыв снаряда в точке (x,y). Порядок событий:
   * impact → hit (цели) → obstacle_destroyed → enemy_destroyed → player_damaged/… → взрывы баков.
   * Урон взрыва — полный `damage` всем целям в радиусе `splash` (прямое попадание получает его же один раз).
   */
  _impactShell(shell, x, y, direct) {
    if (shell.dead) return;
    shell.dead = true;

    const kind = shell.kind === 'mortar' ? 'mortar' : 'shell';
    const radius = shell.splash;
    this._emit({ type: 'impact', x, y, radius, kind, team: shell.team, ownerType: shell.ownerType });

    const directEnemy = direct && direct.kind === 'enemy' ? direct.target : null;
    const directObstacle = direct && direct.kind === 'obstacle' ? direct.target : null;
    const directPlayer = !!(direct && direct.kind === 'player');
    // Несокрушимое укрытие (бункер) не получает урон, но визуально вспыхивает от попадания.
    if (directObstacle && !directObstacle.destructible) directObstacle.hitFlash = 1;

    const destroyed = [];
    const kills = [];
    const newBarrels = [];

    if (shell.team === 'player') {
      // Враги: прямое попадание или центр в радиусе осколков
      for (const e of this.enemies) {
        if (!e.alive) continue;
        if (e !== directEnemy && Math.hypot(e.x - x, e.y - y) > radius) continue;
        const kill = this._hurtEnemy(e, shell.damage, e.x, e.y, shell);
        if (kill) kills.push(kill);
      }
      // Разрушаемые укрытия и баки
      for (const o of this.obstacles) {
        if (!o.alive || !o.destructible) continue;
        const isDirect = o === directObstacle;
        let hx = x;
        let hy = y;
        if (!isDirect) {
          if (distPointAABB(x, y, o) > radius) continue;
          const cp = closestOnAABB(x, y, o);
          hx = cp.x;
          hy = cp.y;
        }
        const dead = this._hurtObstacle(o, shell.damage, hx, hy);
        if (dead) {
          destroyed.push(dead);
          if (dead.type === 'barrel') newBarrels.push(dead);
        }
      }
      this._finishObstacles(destroyed);
      this._finishKills(kills);
    } else {
      // Вражеские снаряды: укрытиям — 0.5 урона (прямое попадание тоже), игроку — полный урон.
      for (const o of this.obstacles) {
        if (!o.alive || !o.destructible) continue;
        const isDirect = o === directObstacle;
        let hx = x;
        let hy = y;
        if (!isDirect) {
          if (distPointAABB(x, y, o) > radius) continue;
          const cp = closestOnAABB(x, y, o);
          hx = cp.x;
          hy = cp.y;
        }
        const dead = this._hurtObstacle(o, shell.damage * 0.5, hx, hy);
        if (dead) {
          destroyed.push(dead);
          if (dead.type === 'barrel') newBarrels.push(dead);
        }
      }
      this._finishObstacles(destroyed);
      if (this.player.alive) {
        const d = Math.hypot(this.player.x - x, this.player.y - y);
        if (directPlayer || d <= radius) this._applyPlayerDamage(shell.damage, shell.ownerType);
      }
    }

    if (newBarrels.length) this._detonateBarrels(newBarrels);
  }

  /**
   * Урон укрытию/баку. Возвращает объект укрытия, если оно разрушено этим уроном, иначе null.
   * Несокрушимые укрытия только получают визуальную вспышку (без события hit).
   */
  _hurtObstacle(o, dmg, hx, hy) {
    if (!o || !o.alive) return null;
    if (!(dmg > 0)) return null;
    if (!o.destructible) {
      o.hitFlash = Math.max(o.hitFlash, 0.5);
      return null;
    }
    o.hp = Math.max(0, o.hp - dmg);
    o.hitFlash = 1;
    this._emit({ type: 'hit', target: 'obstacle', x: hx, y: hy, damage: dmg, obstacleType: o.type, id: o.id });
    if (o.hp <= 0) {
      o.alive = false;
      return o;
    }
    return null;
  }

  /** Эмитить obstacle_destroyed для списка; сбросить кэш навигации. */
  _finishObstacles(list) {
    if (!list.length) return;
    for (const o of list) {
      this._emit({
        type: 'obstacle_destroyed',
        id: o.id,
        obstacleType: o.type,
        x: o.x,
        y: o.y,
        w: o.w,
        h: o.h
      });
    }
    this._navVersion += 1;
  }

  /**
   * Цепная детонация баков. Очередь: impact(barrel) → hit → obstacle_destroyed → enemy_destroyed →
   * player_damaged/player_died → следующий бак. Радиус 152, урон 86, team 'neutral', kind 'barrel'.
   */
  _detonateBarrels(queue) {
    let qi = 0;
    while (qi < queue.length) {
      const barrel = queue[qi++];
      if (!barrel || barrel._detonated || barrel.alive) continue;
      barrel._detonated = true;
      const bx = barrel.x;
      const by = barrel.y;
      const blastRadius = RULES.barrelBlastRadius;
      const blastDamage = RULES.barrelBlastDamage;

      this._emit({
        type: 'impact',
        x: bx,
        y: by,
        radius: blastRadius,
        kind: 'barrel',
        team: 'neutral',
        ownerType: 'barrel'
      });

      const destroyed = [];
      const kills = [];
      const nextBarrels = [];

      for (const e of this.enemies) {
        if (!e.alive) continue;
        if (Math.hypot(e.x - bx, e.y - by) > blastRadius) continue;
        const kill = this._hurtEnemy(e, blastDamage, e.x, e.y, null);
        if (kill) kills.push(kill);
      }
      for (const o of this.obstacles) {
        if (!o.alive || !o.destructible || o === barrel) continue;
        if (distPointAABB(bx, by, o) > blastRadius) continue;
        const cp = closestOnAABB(bx, by, o);
        const dead = this._hurtObstacle(o, blastDamage, cp.x, cp.y);
        if (dead) {
          destroyed.push(dead);
          if (dead.type === 'barrel') nextBarrels.push(dead);
        }
      }

      this._finishObstacles(destroyed);
      this._finishKills(kills);

      if (this.player.alive && Math.hypot(this.player.x - bx, this.player.y - by) <= blastRadius) {
        // Игрок получает долю урона бака (RULES.barrelPlayerFactor = 0.55), враги и укрытия — полные 86.
        const playerFactor = typeof RULES.barrelPlayerFactor === 'number' ? RULES.barrelPlayerFactor : 1;
        this._applyPlayerDamage(blastDamage * playerFactor, 'barrel');
      }

      for (const nb of nextBarrels) queue.push(nb);
    }
  }

  // ───────────────────────────────────────────────────────────────────────────
  // Урон врагам, смерти, очки, комбо, дроп
  // ───────────────────────────────────────────────────────────────────────────

  /**
   * Нанести урон врагу: hit, учёт stats.hits (для снаряда игрока), пороги босса, регистрация убийства.
   * Возвращает запись убийства {event, enemy} или null.
   */
  _hurtEnemy(enemy, damage, hitX, hitY, shell = null) {
    if (!enemy || !enemy.alive) return null;
    if (!(damage > 0)) return null;

    enemy.hp -= damage;
    enemy.hitFlash = 1;
    this._emit({
      type: 'hit',
      target: 'enemy',
      x: hitX == null ? enemy.x : hitX,
      y: hitY == null ? enemy.y : hitY,
      damage,
      enemyType: enemy.type,
      boss: !!enemy.boss,
      id: enemy.id
    });

    if (shell && !shell.countedHit) {
      shell.countedHit = true;
      this.stats.hits += 1;
    }

    if (enemy.hp <= 0) {
      enemy.hp = 0;
      enemy.alive = false;
      return this._registerKill(enemy);
    }
    if (enemy.boss) this._updateBossPhases(enemy);
    return null;
  }

  /** Начислить очки/комбо за убийство и вернуть запись для отложенной эмиссии enemy_destroyed. */
  _registerKill(enemy) {
    this.combo += 1;
    this.comboTimer = RULES.comboWindow;
    this.comboMult = Math.min(RULES.comboCap, 1 + RULES.comboStep * (this.combo - 1));
    if (this.combo > this.stats.maxCombo) this.stats.maxCombo = this.combo;

    const baseScore = enemy.score;
    const score = Math.round(baseScore * this.diff.score * this.comboMult);
    this.stats.score += score;
    this.stats.kills += 1;
    if (enemy.boss) this.stats.bossKills += 1;

    const event = {
      type: 'enemy_destroyed',
      id: enemy.id,
      enemyType: enemy.type,
      x: enemy.x,
      y: enemy.y,
      score,
      baseScore,
      combo: this.combo,
      comboMult: this.comboMult,
      boss: !!enemy.boss
    };
    if (enemy.boss) event.tier = enemy.tier;
    return { event, enemy };
  }

  /** Эмитить enemy_destroyed и выполнить дроп для списка убийств. */
  _finishKills(kills) {
    for (const k of kills) {
      this._emit(k.event);
      this._maybeDrop(k.enemy);
    }
  }

  /** Пороги босса: 66% → фаза 2 + подкрепление, 33% → фаза 3 + подкрепление, <30% → ярость. */
  _updateBossPhases(enemy) {
    const frac = enemy.hp / enemy.maxHp;
    if (!enemy.phase2 && frac <= 0.66) {
      enemy.phase2 = true;
      this._emit({ type: 'boss_phase', phase: 2, x: enemy.x, y: enemy.y });
      this._scheduleReinforcements(enemy);
    }
    if (!enemy.phase3 && frac <= 0.33) {
      enemy.phase3 = true;
      this._emit({ type: 'boss_phase', phase: 3, x: enemy.x, y: enemy.y });
      this._scheduleReinforcements(enemy);
    }
    if (!enemy.enraged && frac < 0.3) {
      enemy.enraged = true;
      this._emit({ type: 'boss_phase', phase: 'enraged', x: enemy.x, y: enemy.y });
    }
  }

  /** Бросок дропа при гибели врага. Босс гарантированно роняет «Ремонт» и «Ярость». */
  _maybeDrop(enemy) {
    if (!this.player.alive) return;
    if (enemy.boss) {
      this._spawnPickup('repair', enemy.x - 34, enemy.y + 8);
      this._spawnPickup('rage', enemy.x + 34, enemy.y - 8);
      return;
    }
    const chance = enemy.def && typeof enemy.def.dropChance === 'number' ? enemy.def.dropChance : 0;
    if (!(this._rand() < chance)) return;

    const hpFrac = this.player.hp / this.player.maxHp;
    let type;
    if (hpFrac < 0.62) type = this._rand() < 0.65 ? 'repair' : 'rage';
    else if (hpFrac >= 0.999) type = 'rage';
    else type = this._rand() < 0.3 ? 'repair' : 'rage';
    this._spawnPickup(type, enemy.x, enemy.y);
  }

  // ───────────────────────────────────────────────────────────────────────────
  // Бонусы
  // ───────────────────────────────────────────────────────────────────────────

  /** Ближайшее к (x,y) свободное от укрытий место (с запасом radius). */
  _findFreeSpot(x, y, radius) {
    let px = clamp(finite(x, W / 2), radius + 14, W - radius - 14);
    let py = clamp(finite(y, H / 2), radius + 14, H - radius - 14);
    if (!this._pointBlocked(px, py, radius)) return { x: px, y: py };
    for (let ring = 1; ring <= 10; ring++) {
      const step = 22 * ring;
      for (let k = 0; k < 12; k++) {
        const a = k * (TAU / 12) + ring * 0.37;
        const nx = clamp(px + Math.cos(a) * step, radius + 14, W - radius - 14);
        const ny = clamp(py + Math.sin(a) * step, radius + 14, H - radius - 14);
        if (!this._pointBlocked(nx, ny, radius)) return { x: nx, y: ny };
      }
    }
    return { x: px, y: py };
  }

  /** Создать бонус и эмитить pickup_spawned. */
  _spawnPickup(type, x, y) {
    if (type !== 'repair' && type !== 'rage') return null;
    const spot = this._findFreeSpot(x, y, 20);
    const pickup = {
      id: 'pickup-' + ++this._pickupSeq,
      type,
      x: spot.x,
      y: spot.y,
      radius: RULES.pickupRadius,
      age: 0,
      life: RULES.pickupLifetime
    };
    this.pickups.push(pickup);
    this._emit({ type: 'pickup_spawned', id: pickup.id, pickupType: type, x: pickup.x, y: pickup.y });
    return pickup;
  }

  _updatePickups(dt) {
    if (!this.pickups.length) return;
    const p = this.player;
    for (const it of this.pickups) {
      if (it.dead) continue;
      it.age += dt;
      it.life -= dt;
      if (it.life <= 0) {
        it.dead = true;
        continue;
      }
      if (!p.alive) continue;
      const dx = p.x - it.x;
      const dy = p.y - it.y;
      const d = Math.hypot(dx, dy);
      // Магнит: в радиусе ~98 тянем бонус к игроку (сквозь укрытия не тянем).
      if (d <= RULES.pickupMagnet && d > 0.001 && this._structuralLos(it.x, it.y, p.x, p.y)) {
        const step = Math.min(d, 380 * dt);
        it.x += (dx / d) * step;
        it.y += (dy / d) * step;
      }
      if (Math.hypot(p.x - it.x, p.y - it.y) <= p.radius + it.radius) {
        it.dead = true;
        this._collectPickup(it);
      }
    }
  }

  _collectPickup(it) {
    const p = this.player;
    if (it.type === 'repair') {
      const heal = Math.min(RULES.repairAmount, Math.max(0, p.maxHp - p.hp));
      const overflow = Math.max(0, RULES.repairAmount - heal);
      p.hp = clamp(p.hp + heal, 0, p.maxHp);
      const bonus = Math.round(overflow * 2);
      if (bonus > 0) this.stats.score += bonus;
      this._emit({ type: 'pickup_collected', pickupType: 'repair', x: it.x, y: it.y, hp: p.hp, score: bonus });
    } else if (it.type === 'rage') {
      p.rageTimer = RULES.rageDuration;
      this._emit({ type: 'pickup_collected', pickupType: 'rage', x: it.x, y: it.y, hp: p.hp, score: 0 });
    }
  }

  // ───────────────────────────────────────────────────────────────────────────
  // Зачистка волны и выбор улучшения
  // ───────────────────────────────────────────────────────────────────────────

  _beginWaveClear() {
    this.waveClearPending = true;
    this.waveClearTimer = RULES.waveClearDelay;
    const bonus = Math.round(RULES.waveBonus * this.wave * this.diff.score);
    this.stats.score += bonus;
    this._emit({ type: 'wave_clear', wave: this.wave, bonus });
  }

  /** Если в playing и врагов/запланированных выходов нет — начать зачистку (один раз на волну). */
  _checkWaveClearNow() {
    if (this.phase !== 'playing' || this.waveClearPending) return;
    if (this.enemies.length === 0 && this.pendingSpawns.length === 0) this._beginWaveClear();
  }

  _updateWaveClear(dt) {
    if (this.waveClearPending) {
      this.waveClearTimer -= dt;
      if (this.waveClearTimer <= 0) {
        this.waveClearTimer = 0;
        if (this.player.alive) this._openUpgradeChoice();
      }
      return;
    }
    this._checkWaveClearNow();
  }

  /** Случайные 3 улучшения без повторов с учётом лимитов стаков. */
  _rollUpgradeChoices() {
    const stacks = this.player.stacks;
    const pool = UPGRADE_ORDER.filter((id) => UPGRADES[id] && (stacks[id] || 0) < UPGRADES[id].max);
    for (let i = pool.length - 1; i > 0; i--) {
      const j = Math.floor(this._rand() * (i + 1));
      const tmp = pool[i];
      pool[i] = pool[j];
      pool[j] = tmp;
    }
    return pool.slice(0, 3);
  }

  /**
   * Открыть выбор улучшения. Если все улучшения на максимуме (крайний случай) — автоматически
   * начать следующую волну без фазы choice (контракт 4.2).
   */
  _openUpgradeChoice() {
    const choices = this._rollUpgradeChoices();
    this.waveClearPending = false;
    this.waveClearTimer = 0;
    if (!choices.length) {
      this.wave += 1;
      this.stats.wave = this.wave;
      this._startWave(this.wave);
      return;
    }
    this.phase = 'choice';
    this.upgradeChoices = choices;
    this._emit({ type: 'upgrade_offer', wave: this.wave, choices: choices.slice() });
  }

  // ───────────────────────────────────────────────────────────────────────────
  // Уборка
  // ───────────────────────────────────────────────────────────────────────────

  _cleanup() {
    if (this.enemies.some((e) => !e.alive)) this.enemies = this.enemies.filter((e) => e.alive);
    if (this.shells.some((s) => s.dead)) this.shells = this.shells.filter((s) => !s.dead);
    if (this.pickups.some((p) => p.dead || p.life <= 0)) this.pickups = this.pickups.filter((p) => !p.dead && p.life > 0);
    if (this.smokes.some((s) => s.life <= 0)) this.smokes = this.smokes.filter((s) => s.life > 0);
  }

  // ───────────────────────────────────────────────────────────────────────────
  // QA-хуки (контракт 4.9 + дополнительные)
  // ───────────────────────────────────────────────────────────────────────────

  _makeDebug() {
    return {
      /** Гарантированный урон игроку: игнорирует invuln, учитывает godMode. Только в playing. */
      damagePlayer: (amount) => {
        if (this.phase !== 'playing') return 0;
        return this._applyPlayerDamage(amount, 'debug', true);
      },
      /** Убрать pendingSpawns и уничтожить всех врагов (с событиями/очками) — чтобы дойти до апгрейда. */
      killAllEnemies: () => this._debugKillAll(),
      /** Изменить stats.score на amount (клампим к ≥ 0). */
      addScore: (amount) => {
        const a = finite(amount, 0);
        if (a === 0) return this.stats.score;
        this.stats.score = Math.max(0, this.stats.score + a);
        return this.stats.score;
      },
      /** Режим бессмертия. */
      godMode: (enabled = true) => {
        this._god = !!enabled;
        return this._god;
      },
      /** Сбросить перезарядку орудия и дыма. */
      clearCooldowns: () => {
        this.player.reloadLeft = 0;
        this.player.smokeCooldownLeft = 0;
        return true;
      },
      /** Создать бонус 'repair'|'rage' рядом с игроком. */
      spawnPickup: (type) => {
        if (this.phase !== 'playing' || !this.player.alive) return null;
        const a = this.player.angle + 0.7;
        return this._spawnPickup(type, this.player.x + Math.cos(a) * 78, this.player.y + Math.sin(a) * 78);
      },
      /** Доп.: немедленно выпустить врага type (x,y — необязательно). */
      spawnEnemy: (type, x, y) => this._debugSpawnEnemy(type, x, y),
      /** Доп.: нанести урон врагу по id (с событиями/очками). Возвращает фактический урон. */
      hurtEnemy: (id, amount) => this._debugHurtEnemy(id, amount)
    };
  }

  _debugKillAll() {
    if (this.phase !== 'playing') return 0;
    this.pendingSpawns = [];
    const kills = [];
    let count = 0;
    for (const e of this.enemies) {
      if (!e.alive) continue;
      const k = this._hurtEnemy(e, Math.max(1, e.hp), e.x, e.y, null);
      if (k) kills.push(k);
      count += 1;
    }
    this._finishKills(kills);
    this._cleanup();
    this._checkWaveClearNow();
    return count;
  }

  _debugSpawnEnemy(type, x, y) {
    if (this.phase !== 'playing' || this.waveClearPending) return null;
    const def = ENEMIES[type];
    if (!def) return null;
    let px;
    let py;
    if (Number.isFinite(x) && Number.isFinite(y)) {
      px = x;
      py = y;
    } else {
      const g = this._pickGate();
      px = g.x;
      py = g.y;
    }
    const spot = this._findFreeSpot(px, py, def.radius + 12);
    return this._spawnEnemyNow({
      id: 'enemy-' + ++this._enemySeq,
      type,
      x: spot.x,
      y: spot.y,
      delay: 0,
      boss: !!def.boss
    });
  }

  _debugHurtEnemy(id, amount) {
    if (this.phase !== 'playing') return 0;
    const a = finite(amount, 0);
    if (!(a > 0)) return 0;
    const enemy = this.enemies.find((e) => e.id === id && e.alive);
    if (!enemy) return 0;
    const applied = Math.min(a, Math.max(0, enemy.hp));
    const kill = this._hurtEnemy(enemy, a, enemy.x, enemy.y, null);
    if (kill) {
      this._finishKills([kill]);
      this._cleanup();
      this._checkWaveClearNow();
    }
    return applied;
  }

  // ───────────────────────────────────────────────────────────────────────────
  // Утилиты
  // ───────────────────────────────────────────────────────────────────────────

  /** rng с защитой от мусора: всегда число в [0, 1). */
  _rand() {
    let v;
    try {
      v = this.rng();
    } catch (_err) {
      return 0.5;
    }
    if (typeof v !== 'number' || !Number.isFinite(v)) return 0.5;
    if (v <= 0) return 0;
    if (v >= 1) return 0.999999;
    return v;
  }

  _emit(event) {
    this.emit(event);
  }
}
