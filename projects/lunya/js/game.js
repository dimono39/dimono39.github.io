/* Луня — звёздный прыжок.
 * Игровая логика, генерация мира, персонаж, камера, интерфейс.
 * Один файл без зависимостей: движок — в js/gl.js, звук — в js/audio.js.
 */
(function () {
  'use strict';

  const GL = window.LunyaGL;
  if (!GL) return;
  const M4 = GL.M4;
  const Geo = GL.Geo;
  const clamp = GL.clamp;
  const TAU = GL.TAU;
  const $ = (id) => document.getElementById(id);
  const rnd = Math.random;
  const lerp = (a, b, t) => a + (b - a) * t;
  const smooth = (t) => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };

  function hexToRgb(hex) {
    const h = hex.replace('#', '');
    return [
      parseInt(h.slice(0, 2), 16) / 255,
      parseInt(h.slice(2, 4), 16) / 255,
      parseInt(h.slice(4, 6), 16) / 255
    ];
  }
  function mixRgb(a, b, t) { return [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)]; }
  function rgbCss(c, a) { return a === undefined ? `rgb(${Math.round(c[0] * 255)},${Math.round(c[1] * 255)},${Math.round(c[2] * 255)})` : `rgba(${Math.round(c[0] * 255)},${Math.round(c[1] * 255)},${Math.round(c[2] * 255)},${a})`; }
  function randSign() { return rnd() < 0.5 ? -1 : 1; }

  /* ------------------------------------------------------------------ *
   *  DOM
   * ------------------------------------------------------------------ */
  const el = {
    app: $('app'), game: $('game'), fx: $('fx'), hurt: $('hurt'), hud: $('hud'),
    hearts: $('hearts'), hudDust: $('hud-dust'), combo: $('combo'), comboX: $('combo-x'), comboFill: $('combo-fill'),
    hudScore: $('hud-score'), hudDist: $('hud-dist'), hudBest: $('hud-best'), btnPause: $('btn-pause'),
    hint: $('hint'), zoneToast: $('zone-toast'), zoneName: $('zone-name'), comboToast: $('combo-toast'),
    screenMenu: $('screen-menu'), menuBest: $('menu-best'), menuDust: $('menu-dust'), btnPlay: $('btn-play'),
    btnGarage: $('btn-garage'), btnSound: $('btn-sound'),
    screenGarage: $('screen-garage'), btnGarageBack: $('btn-garage-back'), garageDust: $('garage-dust'), skinList: $('skin-list'),
    screenPause: $('screen-pause'), btnResume: $('btn-resume'), btnRestart: $('btn-restart'), btnPauseSound: $('btn-pause-sound'), btnPauseMenu: $('btn-pause-menu'),
    screenOver: $('screen-over'), overNewRecord: $('over-new-record'), overScore: $('over-score'), overDist: $('over-dist'),
    overStars: $('over-stars'), overCombo: $('over-combo'), overBest: $('over-best'), overDust: $('over-dust'),
    btnRetry: $('btn-retry'), btnOverGarage: $('btn-over-garage'), btnOverMenu: $('btn-over-menu'),
    toast: $('toast'), loading: $('loading'), fatal: $('fatal'), fatalText: $('fatal-text')
  };

  /* ------------------------------------------------------------------ *
   *  WebGL
   * ------------------------------------------------------------------ */
  let R = null;
  try {
    R = new GL.Renderer(el.game);
  } catch (err) {
    console.error(err);
    el.loading.classList.add('done');
    el.fatal.classList.remove('hidden');
    el.fatalText.textContent = 'Не удалось создать 3D-контекст. ' + (err && err.message ? err.message : 'Проверь, включён ли WebGL, или открой игру в другом браузере.');
    return;
  }

  /* ------------------------------------------------------------------ *
   *  Звук и сохранение
   * ------------------------------------------------------------------ */
  const SFX = new window.LunyaAudio();

  const SAVE_KEY = 'lunya_save_v1';
  const DEFAULT_SAVE = { best: 0, bestDist: 0, dust: 0, owned: ['lunya'], skin: 'lunya', sound: true, runs: 0 };
  let save = loadSave();

  function loadSave() {
    const d = Object.assign({}, DEFAULT_SAVE, { owned: ['lunya'] });
    try {
      const raw = localStorage.getItem(SAVE_KEY);
      if (!raw) return d;
      const obj = JSON.parse(raw);
      if (!obj || typeof obj !== 'object') return d;
      d.best = Math.max(0, Number(obj.best) || 0);
      d.bestDist = Math.max(0, Number(obj.bestDist) || 0);
      d.dust = Math.max(0, Number(obj.dust) || 0);
      d.runs = Math.max(0, Number(obj.runs) || 0);
      d.sound = obj.sound !== false;
      if (Array.isArray(obj.owned)) {
        d.owned = Array.from(new Set(obj.owned.filter((id) => typeof id === 'string')));
      }
      if (!d.owned.includes('lunya')) d.owned.push('lunya');
      d.skin = (typeof obj.skin === 'string' && d.owned.includes(obj.skin)) ? obj.skin : 'lunya';
    } catch (e) { /* приватный режим или повреждённые данные — играем с нуля */ }
    return d;
  }
  function saveGame() {
    try { localStorage.setItem(SAVE_KEY, JSON.stringify(save)); } catch (e) { /* ignore */ }
  }

  /* ------------------------------------------------------------------ *
   *  Скины
   * ------------------------------------------------------------------ */
  const SKIN_DEFS = [
    { id: 'lunya', name: 'Луня', desc: 'Тёплый крем и розовый шарф', price: 0,
      fur: '#fff0dc', belly: '#fffaf3', ear: '#ffa0c8', cheek: '#ff9dbf', accent: '#ff6cae', ink: '#2a1a4d', trail: [1.0, 0.62, 0.82] },
    { id: 'mint', name: 'Мятный', desc: 'Свежий, как первый прыжок', price: 60,
      fur: '#d8fff2', belly: '#ffffff', ear: '#7ce5c5', cheek: '#ffb0c7', accent: '#1fd0a2', ink: '#15383a', trail: [0.46, 1.0, 0.82] },
    { id: 'peach', name: 'Персик', desc: 'Солнечный и немного нахальный', price: 130,
      fur: '#ffd4b2', belly: '#fff3e8', ear: '#ff9a86', cheek: '#ff8f95', accent: '#ff7350', ink: '#3a1d2c', trail: [1.0, 0.63, 0.42] },
    { id: 'neon', name: 'Неон', desc: 'Сияет даже в темноте', price: 220,
      fur: '#cfc4ff', belly: '#f4efff', ear: '#8e7dff', cheek: '#7df4ff', accent: '#42e4ff', ink: '#191446', trail: [0.32, 0.9, 1.0] },
    { id: 'cosmo', name: 'Космо', desc: 'Золотые глаза и пыльца звёзд', price: 340,
      fur: '#5a47a8', belly: '#b9a9ff', ear: '#ff6cae', cheek: '#ff8fd0', accent: '#ffe27a', ink: '#ffe38a', trail: [1.0, 0.85, 0.42] }
  ];
  SKIN_DEFS.forEach((s) => {
    s.C = {
      fur: hexToRgb(s.fur), belly: hexToRgb(s.belly), ear: hexToRgb(s.ear), cheek: hexToRgb(s.cheek),
      accent: hexToRgb(s.accent), ink: hexToRgb(s.ink), trail: s.trail.slice()
    };
  });
  const SKIN_BY_ID = {};
  SKIN_DEFS.forEach((s) => { SKIN_BY_ID[s.id] = s; });
  let skin = SKIN_BY_ID[save.skin] || SKIN_BY_ID.lunya;

  /* ------------------------------------------------------------------ *
   *  Размеры и качество
   * ------------------------------------------------------------------ */
  const view = { w: 1, h: 1, aspect: 1, dpr: 1, pr: 1 };
  const quality = { scale: 1, min: 0.6, acc: 0, frames: 0, low: 0, high: 0 };
  let fxDprX = 1, fxDprY = 1;
  const fxCtx = el.fx.getContext('2d');

  function resize() {
    const w = Math.max(1, el.app.clientWidth || window.innerWidth || 320);
    const h = Math.max(1, el.app.clientHeight || window.innerHeight || 480);
    view.w = w; view.h = h; view.aspect = clamp(w / h, 0.25, 3.2); view.dpr = Math.min(window.devicePixelRatio || 1, 2);
    applyRenderSize();
    const fd = Math.min(window.devicePixelRatio || 1, 2);
    el.fx.width = Math.max(1, Math.round(w * fd));
    el.fx.height = Math.max(1, Math.round(h * fd));
    fxDprX = el.fx.width / w; fxDprY = el.fx.height / h;
  }
  function applyRenderSize() {
    const pr = Math.min(view.dpr, 1.85) * quality.scale;
    view.pr = pr;
    R.setSize(Math.max(2, Math.round(view.w * pr)), Math.max(2, Math.round(view.h * pr)));
  }

  /* ------------------------------------------------------------------ *
   *  Константы мира
   * ------------------------------------------------------------------ */
  const CFG = {
    speedStart: 7.7, speedMax: 11.9, rampStart: 45, rampDist: 1500,
    gravity: 30, holdGravity: 13.2, jumpVel: 10.6, jumpHold: 0.24,
    airJumpVel: 9.9, airJumpHold: 0.20,
    halfW: 0.34, heroCenter: 0.7, heroHeight: 1.05,
    starR: 0.92, pickupR: 1.02,
    fallDrop: 5.7, biomeLen: 330, trans: 24,
    startX0: -8, startX1: 13, depth: 2.6
  };
  const LIGHT_DIR = (function () { const v = [-0.36, 0.82, 0.48]; const l = Math.hypot(v[0], v[1], v[2]); return [v[0] / l, v[1] / l, v[2] / l]; })();

  function speedAt(x) {
    return CFG.speedStart + (CFG.speedMax - CFG.speedStart) * clamp((x - CFG.rampStart) / CFG.rampDist, 0, 1);
  }

  /* ------------------------------------------------------------------ *
   *  Биомы
   * ------------------------------------------------------------------ */
  const ENV_COLOR_KEYS = ['skyTop', 'skyBottom', 'horizon', 'fog', 'sun', 'light', 'ambient', 'rim', 'top', 'edge', 'side', 'rock', 'canopy', 'trunk', 'crystal', 'accent', 'planetA', 'planetB', 'ring', 'nebula'];

  function makeBiome(def) {
    const b = { name: def.name, aurora: def.aurora || 0, sunSize: def.sunSize || 0.05 };
    for (const k of ENV_COLOR_KEYS) b[k] = hexToRgb(def[k]);
    return b;
  }
  const BIOMES = [
    makeBiome({
      name: 'Лунные луга',
      skyTop: '#070d34', skyBottom: '#5e2b8c', horizon: '#ff8fd5', fog: '#3a2870', sun: '#ffe6f7', light: '#ffe6f1', ambient: '#6a68c5',
      rim: '#ff9ad5', top: '#35d1ab', edge: '#ffe08a', side: '#4a5aa3', rock: '#2b2868',
      canopy: '#ff7ed6', trunk: '#6f4dad', crystal: '#7df1ff', accent: '#ffd66b',
      planetA: '#ff9ad5', planetB: '#8a70ff', ring: '#ffe3a6', nebula: '#b86bff', aurora: 0.0, sunSize: 0.05
    }),
    makeBiome({
      name: 'Кристальные пещеры',
      skyTop: '#030a25', skyBottom: '#0a2f60', horizon: '#54e6ff', fog: '#0a2450', sun: '#c9fbff', light: '#bdefff', ambient: '#3f5fb5',
      rim: '#68f6ff', top: '#5c7bff', edge: '#7df8ff', side: '#2c3978', rock: '#1b1e55',
      canopy: '#5df2d6', trunk: '#3c4d9f', crystal: '#7cefff', accent: '#9d8cff',
      planetA: '#5df2d6', planetB: '#4767ff', ring: '#a6f6ff', nebula: '#4dd9ff', aurora: 0.25, sunSize: 0.042
    }),
    makeBiome({
      name: 'Закатный океан',
      skyTop: '#251357', skyBottom: '#ff7c6c', horizon: '#ffd27a', fog: '#a44e7f', sun: '#ffe8a6', light: '#ffd4ab', ambient: '#b178a2',
      rim: '#ffb27a', top: '#ffb463', edge: '#ffe497', side: '#7d3d70', rock: '#4d2b62',
      canopy: '#ff6f91', trunk: '#713c6e', crystal: '#ffd6a6', accent: '#ffe27a',
      planetA: '#ffd27a', planetB: '#ff6f91', ring: '#ffe8a6', nebula: '#ff8f8f', aurora: 0.0, sunSize: 0.075
    }),
    makeBiome({
      name: 'Северное сияние',
      skyTop: '#031122', skyBottom: '#0b4a65', horizon: '#71ffd3', fog: '#0c344b', sun: '#e0fff6', light: '#c9fff2', ambient: '#3c6b86',
      rim: '#7dffd8', top: '#bdf5e5', edge: '#7affd0', side: '#3b6c8b', rock: '#203c59',
      canopy: '#75ffd0', trunk: '#2c5470', crystal: '#b6ebff', accent: '#9c8cff',
      planetA: '#a3ffe2', planetB: '#5bb8ff', ring: '#e7fff7', nebula: '#7dffd0', aurora: 1.0, sunSize: 0.04
    }),
    makeBiome({
      name: 'Космический сад',
      skyTop: '#070318', skyBottom: '#3f1565', horizon: '#ff9ce5', fog: '#2a1650', sun: '#ffd7f7', light: '#ffe2fa', ambient: '#7d67ba',
      rim: '#ffa8ea', top: '#c58fff', edge: '#ffd66b', side: '#4a2c83', rock: '#2a1c58',
      canopy: '#ffd66b', trunk: '#5a378c', crystal: '#ffb6f0', accent: '#7ff2c7',
      planetA: '#ffc36b', planetB: '#7b6bff', ring: '#ffe6a6', nebula: '#ff7ad1', aurora: 0.08, sunSize: 0.055
    })
  ];
  function mixEnv(a, b, t) {
    const o = { name: b.name, aurora: lerp(a.aurora, b.aurora, t), sunSize: lerp(a.sunSize, b.sunSize, t) };
    for (const k of ENV_COLOR_KEYS) o[k] = mixRgb(a[k], b[k], t);
    return o;
  }
  /* Плавный переход между биомами: окно 2*trans вокруг каждой границы. */
  function envAt(x) {
    x = Math.max(0, x);
    const L = CFG.biomeLen, T = CFG.trans, N = BIOMES.length;
    const i = Math.floor(x / L), local = x - i * L;
    const cur = BIOMES[i % N], next = BIOMES[(i + 1) % N], prev = BIOMES[(i - 1 + N) % N];
    if (i > 0 && local < T) return mixEnv(prev, cur, 0.5 + local / (2 * T));
    if (local > L - T) return mixEnv(cur, next, (local - (L - T)) / (2 * T));
    return cur;
  }
  function zoneName(index) { return BIOMES[((index % BIOMES.length) + BIOMES.length) % BIOMES.length].name; }

  /* ------------------------------------------------------------------ *
   *  Меши
   * ------------------------------------------------------------------ */
  const MESH = {};

  function buildMeshes() {
    MESH.sphere = R.createMesh(GL.geoSphere(1, GL.WHITE, 0, 20, 14));
    MESH.sphereLow = R.createMesh(GL.geoSphere(1, GL.WHITE, 0, 11, 8));
    MESH.box = R.createMesh(GL.geoBox(1, 1, 1, GL.WHITE, 0));
    MESH.cylLow = R.createMesh(GL.geoCylinder(0.5, 0.5, 1, GL.WHITE, 0, 9));
    MESH.torus = R.createMesh(GL.geoTorus(0.36, 0.085, GL.WHITE, 0, 22, 9));
    MESH.disc = R.createMesh(GL.geoDisc(0.5, [0, 0, 0], 0.36, 28));
    MESH.star = R.createMesh(GL.geoStar(0.5, 0.22, 5, 0.24, [1.0, 0.83, 0.36], 0.9));
    MESH.heart = R.createMesh(GL.geoHeart(1, 0.34, [1.0, 0.32, 0.52], 0.65));
    MESH.orb = R.createMesh(GL.geoSphere(1, [0.5, 0.95, 1.0], 0.8, 16, 10));
    MESH.rock = R.createMesh(GL.geoRock());
    MESH.shards = R.createMesh(GL.geoShardCluster());
    MESH.ring = R.createMesh(GL.geoTorus(0.44, 0.045, GL.WHITE, 0.4, 28, 6));
    const cg = new Geo();
    GL.appendGeo(cg, GL.geoCylinder(0.22, 0.32, 0.78, GL.WHITE, 0.5, 6, false), null);
    GL.appendGeo(cg, GL.geoCone(0.22, 0.34, GL.WHITE, 0.55, 6), M4.translation(0, 0.78, 0));
    MESH.crystal = R.createMesh(cg);
  }

  const skyStars = [];
  function buildSkyStars() {
    for (let i = 0; i < 92; i++) {
      const ny = -0.05 + Math.pow(rnd(), 0.72) * 1.12;
      skyStars.push({
        nx: -1.1 + rnd() * 2.2,
        ny,
        size: 0.42 + Math.pow(rnd(), 2.2) * 1.65,
        alpha: (0.32 + rnd() * 0.55) * clamp((ny + 0.18) / 0.35, 0, 1),
        tw: 0.5 + rnd() * 2.2,
        phase: rnd() * TAU
      });
    }
  }

  /* ------------------------------------------------------------------ *
   *  Состояние
   * ------------------------------------------------------------------ */
  let mode = 'menu'; // menu | playing | paused | dying | over
  const world = {
    time: 0,
    platforms: [], stars: [], pickups: [], obstacles: [], enemies: [], bg: [], particles: [], texts: [],
    gen: { nextX: CFG.startX1, lastX1: CFG.startX1, lastY: 0, count: 0, lastHeartX: -9999, lastShieldX: -9999 },
    bgCursor: -35
  };
  const P = {
    x: 0, y: 0, vy: 0, onGround: true, ground: null, airJumps: 1, hold: 0, holding: false,
    squash: 0, runPhase: 0, safeY: 0, invuln: 0, shield: 0, health: 3,
    dead: false, deathRot: 0, spinT: 0, blinkT: 2.2, blink: 0, trailAcc: 0
  };
  const run = {
    time: 0, dist: 0, score: 0, bonus: 0, stars: 0, dust: 0, chain: 0, mult: 1, bestMult: 1, speed: CFG.speedStart,
    skip: 0, zone: 0, zoneUntil: -1, liveRecord: false, recordPlayed: false, deathT: 0, overAt: 0
  };
  const input = { down: false, source: null, pointerId: null, keyCode: null };

  const cam = {
    x: 0, y: 0, blend: 0, targetBlend: 0, eye: [0, 0, 0], target: [0, 0, 0], fov: 0.8,
    proj: M4.identity(), view: M4.identity(), vp: M4.identity(), shift: [0, 0],
    right: [1, 0, 0], up: [0, 1, 0], forward: [1, 0, 0], shake: 0
  };

  let loadingHidden = false;
  let garageReturn = 'menu';
  let toastTimer = 0;
  let overAt = 0;

  /* ------------------------------------------------------------------ *
   *  Частицы и всплывающий текст
   * ------------------------------------------------------------------ */
  const PARTICLE_CAP = 340;
  function addParticle(p) {
    if (world.particles.length >= PARTICLE_CAP) world.particles.shift();
    world.particles.push(p);
  }
  function burst(x, y, z, n, colA, colB, opt) {
    opt = opt || {};
    const speed = opt.speed === undefined ? 3.0 : opt.speed;
    const life = opt.life === undefined ? 0.6 : opt.life;
    const size = opt.size === undefined ? 0.32 : opt.size;
    const grav = opt.grav === undefined ? 5 : opt.grav;
    const drag = opt.drag === undefined ? 1.6 : opt.drag;
    const alpha = opt.alpha === undefined ? 0.9 : opt.alpha;
    const vzSpread = opt.flat ? 0.35 : 0.8;
    for (let i = 0; i < n; i++) {
      const ang = rnd() * TAU;
      const sp = speed * (0.35 + rnd() * 0.8);
      const c = mixRgb(colA, colB, rnd());
      const l = life * (0.65 + rnd() * 0.55);
      addParticle({
        x: x + (rnd() - 0.5) * 0.2, y: y + (rnd() - 0.5) * 0.2, z: z + (rnd() - 0.5) * 0.3,
        vx: Math.cos(ang) * sp, vy: Math.abs(Math.sin(ang)) * sp * (0.55 + rnd() * 0.55) + (opt.up || 0),
        vz: (rnd() - 0.5) * sp * vzSpread,
        life: l, maxLife: l, size: size * (0.6 + rnd() * 0.7),
        r: c[0], g: c[1], b: c[2], a: alpha, grav, drag
      });
    }
  }
  function updateParticles(dt) {
    for (let i = world.particles.length - 1; i >= 0; i--) {
      const p = world.particles[i];
      p.life -= dt;
      if (p.life <= 0) { world.particles.splice(i, 1); continue; }
      p.vy -= p.grav * dt;
      const k = Math.exp(-p.drag * dt);
      p.vx *= k; p.vz *= k;
      p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
    }
  }
  function addText(text, x, y, z, color, opt) {
    opt = opt || {};
    if (world.texts.length > 16) world.texts.shift();
    const life = opt.life || 0.95;
    world.texts.push({ text, x, y, z, color, life, maxLife: life, size: opt.size || 22, rise: opt.rise || 1.0 });
  }
  function updateTexts(dt) {
    for (let i = world.texts.length - 1; i >= 0; i--) {
      const t = world.texts[i];
      t.life -= dt;
      if (t.life <= 0) world.texts.splice(i, 1);
    }
  }
  function emitTrail(dt) {
    P.trailAcc += dt;
    const interval = P.onGround ? 0.045 : 0.028;
    if (P.trailAcc < interval) return;
    P.trailAcc = 0;
    const tr = skin.C.trail;
    const strong = P.onGround ? 0.55 : 0.95;
    const c = mixRgb(tr, [1, 1, 1], rnd() * 0.35);
    const l = 0.22 + rnd() * 0.18;
    addParticle({
      x: P.x - 0.24 - rnd() * 0.16, y: P.y + 0.52 + rnd() * 0.4, z: (rnd() - 0.5) * 0.35,
      vx: -1.0 - rnd() * 1.4, vy: 0.15 + rnd() * 0.5, vz: (rnd() - 0.5) * 0.5,
      life: l, maxLife: l, size: 0.17 + rnd() * 0.16,
      r: c[0], g: c[1], b: c[2], a: strong, grav: -1.2, drag: 1.2
    });
  }

  /* ------------------------------------------------------------------ *
   *  Генерация фоновых декораций
   * ------------------------------------------------------------------ */
  function envTint(env, key) { return env[key]; }

  function addPropGlow(prop, x, y, z, size, color, alpha) {
    prop.glows.push({ x, y, z, size, color, alpha });
  }

  function makeBgProp(x, kind, z, y, scale) {
    const env = envAt(x);
    const prop = {
      x, y, z, kind, scale, env,
      phase: rnd() * TAU, bobSpeed: 0.35 + rnd() * 0.45, bobAmp: 0.14 + rnd() * 0.22,
      parts: [], glows: []
    };
    const add = (mesh, tint, x0, y0, z0, rx, ry, rz, sx, sy, sz) => {
      prop.parts.push({ mesh, tint, x: x0, y: y0, z: z0, rx: rx || 0, ry: ry || 0, rz: rz || 0, sx, sy, sz });
    };
    if (kind === 'island') {
      add(MESH.rock, env.rock, 0, 0, 0, 0, rnd() * TAU, 0, scale * 1.15, scale * (0.85 + rnd() * 0.5), scale * 1.15);
      const plateH = 0.15 + scale * 0.05;
      add(MESH.cylLow, env.top, 0, 0.02 * scale, 0, 0, 0, 0, scale * 2.15, plateH, scale * 2.15);
      const topY = 0.02 * scale + plateH;
      const what = rnd();
      if (what < 0.52) {
        /* дерево */
        const px = (rnd() - 0.5) * 0.5 * scale, pz = (rnd() - 0.5) * 0.5 * scale;
        const th = (0.9 + rnd() * 0.6) * scale;
        add(MESH.cylLow, env.trunk, px, topY, pz, 0, 0, (rnd() - 0.5) * 0.18, 0.3 * scale, th, 0.3 * scale);
        add(MESH.sphereLow, env.canopy, px, topY + th * 0.95, pz, 0, rnd() * TAU, 0, 0.95 * scale, 0.82 * scale, 0.95 * scale);
        add(MESH.sphereLow, env.canopy, px + 0.52 * scale, topY + th * 0.72, pz + 0.24 * scale, 0, 0, 0, 0.58 * scale, 0.5 * scale, 0.58 * scale);
        add(MESH.sphereLow, env.canopy, px - 0.42 * scale, topY + th * 0.8, pz - 0.2 * scale, 0, 0, 0, 0.48 * scale, 0.42 * scale, 0.48 * scale);
        addPropGlow(prop, px + 0.35 * scale, topY + th * 0.95, pz + 0.35 * scale, 1.4 * scale, env.crystal, 0.22);
        addPropGlow(prop, px - 0.38 * scale, topY + th * 0.65, pz + 0.1 * scale, 1.0 * scale, env.accent, 0.2);
      } else if (what < 0.86) {
        /* кристаллы */
        const n = 2 + Math.floor(rnd() * 2);
        for (let i = 0; i < n; i++) {
          const px = (rnd() - 0.5) * 1.3 * scale, pz = (rnd() - 0.5) * 1.3 * scale;
          const h = (0.55 + rnd() * 0.65) * scale, w = (0.36 + rnd() * 0.25) * scale;
          add(MESH.crystal, rnd() < 0.5 ? env.crystal : env.accent, px, topY, pz, (rnd() - 0.5) * 0.35, rnd() * TAU, (rnd() - 0.5) * 0.35, w, h, w);
          addPropGlow(prop, px, topY + h * 0.55, pz, 1.2 * h, env.crystal, 0.24);
        }
      } else {
        /* фонарь-гриб */
        add(MESH.cylLow, env.trunk, 0, topY, 0, 0, 0, 0, 0.18 * scale, 0.55 * scale, 0.18 * scale);
        add(MESH.sphereLow, env.accent, 0, topY + 0.58 * scale, 0, 0, 0, 0, 0.42 * scale, 0.34 * scale, 0.42 * scale);
        addPropGlow(prop, 0, topY + 0.62 * scale, 0, 2.0 * scale, env.accent, 0.34);
      }
    } else if (kind === 'asteroid') {
      const n = 1 + Math.floor(rnd() * 2);
      for (let i = 0; i < n; i++) {
        const s2 = scale * (0.55 + rnd() * 0.45);
        add(MESH.rock, env.rock, (rnd() - 0.5) * 1.4 * scale, (rnd() - 0.5) * 0.5 * scale, (rnd() - 0.5) * 0.5 * scale,
          (rnd() - 0.5) * 0.8, rnd() * TAU, (rnd() - 0.5) * 0.5, s2, s2 * (0.85 + rnd() * 0.5), s2);
      }
    } else if (kind === 'arch') {
      add(MESH.ring, env.accent, 0, 0, 0, Math.PI / 2 + 0.2, 0.25, 0.12, scale * 8.0, scale * 8.0, scale * 8.0);
      add(MESH.sphereLow, env.planetA, 0, 0, 0, 0, 0, 0, scale * 0.62, scale * 0.62, scale * 0.62);
      addPropGlow(prop, 0, 0, 0, scale * 3.2, env.accent, 0.22);
    } else if (kind === 'spire') {
      add(MESH.rock, env.rock, 0, 0, 0, 0, rnd() * TAU, 0, scale * 0.9, scale * 0.8, scale * 0.9);
      add(MESH.cylLow, env.side, 0, 0.02 * scale, 0, 0, 0, 0, scale * 1.6, 0.16 + scale * 0.05, scale * 1.6);
      const topY = 0.02 * scale + 0.16 + scale * 0.05;
      for (let i = 0; i < 3; i++) {
        const h = (1.0 + rnd() * 0.9) * scale;
        add(MESH.crystal, i === 0 ? env.crystal : env.accent, (rnd() - 0.5) * 0.7 * scale, topY, (rnd() - 0.5) * 0.5 * scale,
          (rnd() - 0.5) * 0.3, rnd() * TAU, (rnd() - 0.5) * 0.3, 0.48 * scale, h, 0.48 * scale);
      }
      addPropGlow(prop, 0, topY + 0.9 * scale, 0, 2.6 * scale, env.crystal, 0.25);
    }
    return prop;
  }

  function genBgProp() {
    const x = world.bgCursor + (rnd() * 4 - 2);
    const r = rnd();
    let kind, z, y, scale;
    if (r < 0.60) { kind = rnd() < 0.08 ? 'arch' : (rnd() < 0.22 ? 'spire' : (rnd() < 0.2 ? 'asteroid' : 'island')); z = -5.5 - rnd() * 16; y = -1.8 + rnd() * 8.2; scale = (kind === 'arch' ? 0.45 + rnd() * 0.25 : 0.85 + rnd() * 1.25); }
    else if (r < 0.82) { kind = rnd() < 0.3 ? 'asteroid' : (rnd() < 0.12 ? 'arch' : 'island'); z = 12.5 + rnd() * 15; y = -2.5 + rnd() * 6.5; scale = 0.85 + rnd() * 1.15; }
    else if (r < 0.94) { kind = rnd() < 0.5 ? 'island' : 'spire'; z = -25 - rnd() * 24; y = -2 + rnd() * 17; scale = 1.7 + rnd() * 1.7; }
    else { kind = 'asteroid'; z = -9 - rnd() * 12; y = 8 + rnd() * 6; scale = 0.6 + rnd() * 0.6; }
    if (x > -6 && x < 3) { z = Math.min(z, -9 - rnd() * 4); y = Math.max(y, 0.5); }
    const prop = makeBgProp(x, kind, z, y, scale);
    world.bg.push(prop);
    world.bgCursor += 5.2 + rnd() * 6.8;
  }

  /* ------------------------------------------------------------------ *
   *  Платформы и объекты
   * ------------------------------------------------------------------ */
  function pushDecor(p, spec) { p.decor.push(spec); }

  function makeCrystalDecor(p, env, ox, oz, sc, tint) {
    pushDecor(p, { mesh: MESH.crystal, tint: tint || env.crystal, ox, oy: 0, oz, rx: (rnd() - 0.5) * 0.2, ry: rnd() * TAU, rz: (rnd() - 0.5) * 0.2, sx: sc, sy: sc, sz: sc, glowY: 0.5 * sc, glowSize: 0.75, glowColor: env.crystal, glowAlpha: 0.18 });
  }
  function makeLampDecor(p, env, ox, oz, h) {
    pushDecor(p, { mesh: MESH.cylLow, tint: env.trunk, ox, oy: 0, oz, rx: 0, ry: 0, rz: 0, sx: 0.15, sy: h, sz: 0.15, glowY: -1, glowSize: 0, glowColor: env.accent, glowAlpha: 0 });
    pushDecor(p, { mesh: MESH.sphereLow, tint: env.accent, ox, oy: h, oz, rx: 0, ry: 0, rz: 0, sx: 0.22, sy: 0.17, sz: 0.22, glowY: h + 0.12, glowSize: 1.0, glowColor: env.accent, glowAlpha: 0.34 });
  }
  function makePlatformDecor(p) {
    p.decor = [];
    const env = p.env;
    if (p.kind === 'start') {
      const dc = env;
      const back = -1.04;
      makeCrystalDecor(p, dc, -5.2, back, 0.5, dc.crystal);
      makeLampDecor(p, dc, -3.4, back, 0.58);
      makeCrystalDecor(p, dc, -1.7, back, 0.34, dc.accent);
      makeCrystalDecor(p, dc, 1.6, back, 0.42, dc.crystal);
      makeLampDecor(p, dc, 3.4, back, 0.5);
      makeCrystalDecor(p, dc, 5.1, back, 0.52, dc.accent);
      makeCrystalDecor(p, dc, 7.2, back, 0.36, dc.crystal);
      makeLampDecor(p, dc, 9.4, back, 0.46);
      makeCrystalDecor(p, dc, 3.4, 1.04, 0.3, dc.crystal);
      makeCrystalDecor(p, dc, -4.6, 1.04, 0.28, dc.accent);
      return;
    }
    if (p.kind === 'crumble') return;
    let count = rnd() < 0.74 ? 1 : 0;
    if (p.len > 6.4 && rnd() < 0.4) count++;
    for (let i = 0; i < count; i++) {
      const back = rnd() < 0.72;
      const ox = 0.7 + rnd() * (p.len - 1.4);
      const oz = back ? -1.02 : 1.02;
      const r = rnd();
      if (r < 0.5) {
        makeCrystalDecor(p, env, ox, oz, 0.24 + rnd() * 0.2, rnd() < 0.5 ? env.crystal : env.accent);
      } else if (r < 0.82) {
        makeLampDecor(p, env, ox, oz, 0.26 + rnd() * 0.22);
      } else {
        pushDecor(p, { mesh: MESH.rock, tint: env.rock, ox, oy: -0.06, oz, rx: 0, ry: rnd() * TAU, rz: 0, sx: 0.2, sy: 0.13, sz: 0.2, glowY: -1, glowSize: 0, glowColor: env.rock, glowAlpha: 0 });
      }
    }
  }

  function makePlatform(x0, x1, y, kind, opt) {
    opt = opt || {};
    const len = x1 - x0, env = envAt((x0 + x1) / 2);
    const mesh = R.createMesh(GL.geoPlatform({ len, depth: CFG.depth, top: env.top, edge: env.edge, side: env.side, rock: env.rock }));
    const p = {
      x0, x1, len, depth: CFG.depth, pcx: (x0 + x1) / 2, y, baseY: y, kind, mesh, env, decor: [],
      moveAmp: opt.moveAmp || 0, moveSpeed: opt.moveSpeed || 1.5, phase: opt.phase || 0,
      triggered: false, falling: false, fallVy: 0, crumbleT: 0, dead: false, removed: false
    };
    makePlatformDecor(p);
    return p;
  }

  function addStar(xAbs, yAbs, z, platform, phase, env) {
    world.stars.push({ x: xAbs, yOff: yAbs - platform.baseY, z: z || 0, platform, phase: phase === undefined ? rnd() * TAU : phase, taken: false, env });
  }
  function addPickup(type, xAbs, yAbs, platform, env) {
    world.pickups.push({ type, x: xAbs, yOff: yAbs - platform.baseY, z: 0, platform, phase: rnd() * TAU, taken: false, env });
  }

  function generatePlatform() {
    const g = world.gen;
    const d = g.nextX;
    const prevX1 = g.lastX1, prevY = g.lastY;
    const diff = clamp((d - 40) / 1400, 0, 1);
    let gap = 2.0 + rnd() * (0.9 + diff * 1.1);
    if (d < 32) gap = 1.9 + rnd() * 0.7;
    let len = 5.0 + rnd() * 2.8 - diff * 0.5;
    len = Math.max(len, 4.3);
    if (rnd() < 0.14) len += 1.4 + rnd() * 1.4;

    let dy = 0;
    if (d >= 40) {
      const r = rnd();
      if (r < 0.28) dy = 0.8 + rnd() * (1.0 + diff * 0.6);
      else if (r < 0.52) dy = -(0.8 + rnd() * (1.1 + diff * 0.8));
      else dy = (rnd() * 2 - 1) * 0.6;
    }
    let y = g.lastY + dy;
    if (y > 6.3) y = g.lastY - (0.9 + rnd() * 1.0);
    if (y < -2.4) y = g.lastY + (0.9 + rnd() * 0.9);
    y = clamp(y, -2.6, 6.6);

    let kind = 'normal';
    if (d > 230 && rnd() < 0.15) kind = 'crumble';
    else if (d > 135 && rnd() < 0.14) kind = 'moving';
    const moveAmp = kind === 'moving' ? 0.45 + rnd() * 0.55 : 0;
    const moveSpeed = kind === 'moving' ? 1.25 + rnd() * 0.8 : 0;
    const phase = rnd() * TAU;

    const x0 = g.nextX + gap, x1 = x0 + len;
    const p = makePlatform(x0, x1, y, kind, { moveAmp, moveSpeed, phase });
    world.platforms.push(p);

    /* Звёздная арка над пропастью */
    const arcChance = d < 40 ? 1 : 0.74;
    if (rnd() < arcChance) {
      const n = 3 + (gap > 2.8 ? 1 : 0) + (rnd() < 0.3 ? 1 : 0);
      for (let i = 0; i < n; i++) {
        const t = (i + 0.5) / n;
        const sx = prevX1 + gap * t;
        const sy = lerp(prevY, y, t) + 1.35 + Math.sin(Math.PI * t) * (0.95 + rnd() * 0.2);
        addStar(sx, sy, 0, p, undefined, envAt(sx));
      }
    }

    /* Особенности платформы */
    let special = null;
    const pad = 1.95 + diff * 0.45;
    if (kind === 'normal' && d > 55) {
      const r = rnd();
      const obstacleChance = 0.38;
      const enemyChance = d > 120 ? 0.16 : 0;
      if (len >= 5.7 && r < obstacleChance) {
        const ox = pad + rnd() * (len - pad * 2);
        const w = 0.82, h = 0.86 + rnd() * 0.24;
        world.obstacles.push({ x: x0 + ox, ox, w, h, platform: p, alive: true, env: envAt(x0 + ox), phase: rnd() * TAU });
        special = 'obstacle';
        for (let k = -1; k <= 1; k++) {
          addStar(x0 + ox + k * 0.95, p.y + 2.0 + (k === 0 ? 0.2 : 0) - Math.abs(k) * 0.12, 0, p, undefined, envAt(x0 + ox + k * 0.95));
        }
      } else if (len >= 5.9 && r < obstacleChance + enemyChance) {
        const ox = pad + 0.5 + rnd() * (len - pad * 2 - 1.0);
        world.enemies.push({ x: x0 + ox, ox, baseO: 1.55, phase: rnd() * TAU, platform: p, alive: true, dying: false, popT: 0, env: envAt(x0 + ox) });
        special = 'enemy';
      }
    }

    if (!special && kind === 'normal') {
      if (d > 150 && d - g.lastShieldX > 155 && rnd() < 0.44) {
        addPickup('shield', x0 + len * 0.5, y + 1.45, p, envAt(x0 + len * 0.5));
        g.lastShieldX = d; special = 'shield';
      } else if (d > 95 && d - g.lastHeartX > 240 && rnd() < 0.55) {
        addPickup('heart', x0 + len * 0.5, y + 1.42, p, envAt(x0 + len * 0.5));
        g.lastHeartX = d; special = 'heart';
      }
    }

    if (!special && rnd() < 0.78) {
      const n = 3 + (rnd() < 0.3 ? 1 : 0);
      const cx = x0 + len * 0.5 + (rnd() - 0.5) * 0.5;
      for (let i = 0; i < n; i++) {
        const sx = cx + (i - (n - 1) / 2) * 0.9;
        if (sx > x0 + 0.6 && sx < x1 - 0.6) addStar(sx, y + 1.18 + Math.sin(i * 1.4 + rnd()) * 0.05, 0, p, undefined, envAt(sx));
      }
    }

    g.nextX = x1; g.lastX1 = x1; g.lastY = y; g.count++;
  }

  function resetWorld() {
    for (const p of world.platforms) if (p.mesh) R.deleteMesh(p.mesh);
    world.platforms.length = 0; world.stars.length = 0; world.pickups.length = 0;
    world.obstacles.length = 0; world.enemies.length = 0; world.bg.length = 0;
    world.particles.length = 0; world.texts.length = 0;
    world.bgCursor = -35;
    world.gen = { nextX: CFG.startX1, lastX1: CFG.startX1, lastY: 0, count: 0, lastHeartX: -9999, lastShieldX: -9999 };
    const start = makePlatform(CFG.startX0, CFG.startX1, 0, 'start', {});
    world.platforms.push(start);
    let guard = 0;
    while (world.gen.nextX < 68 && guard++ < 60) generatePlatform();
    guard = 0;
    while (world.bgCursor < 82 && guard++ < 80) genBgProp();
  }

  function cleanupWorld() {
    for (let i = world.platforms.length - 1; i >= 0; i--) {
      const p = world.platforms[i];
      if (p.x1 < P.x - 18) {
        p.removed = true;
        if (p.mesh) { R.deleteMesh(p.mesh); p.mesh = null; }
        world.platforms.splice(i, 1);
      }
    }
    const prune = (arr, keep) => {
      for (let i = arr.length - 1; i >= 0; i--) if (!keep(arr[i])) arr.splice(i, 1);
    };
    prune(world.stars, (s) => !s.taken && !s.platform.removed && s.x > P.x - 12);
    prune(world.pickups, (q) => !q.taken && !q.platform.removed && q.x > P.x - 12);
    prune(world.obstacles, (o) => o.alive && !o.platform.removed && o.x > P.x - 12);
    prune(world.enemies, (e) => (e.alive || e.dying) && !e.platform.removed && e.x > P.x - 12);
    prune(world.bg, (b) => b.x > P.x - 42);
  }

  function removePlatformMesh(p) {
    if (p.mesh) { R.deleteMesh(p.mesh); p.mesh = null; }
  }

  /* ------------------------------------------------------------------ *
   *  Игрок
   * ------------------------------------------------------------------ */
  function resetPlayer() {
    P.x = 0; P.y = 0; P.vy = 0; P.onGround = true; P.ground = world.platforms[0] || null;
    P.airJumps = 1; P.hold = 0; P.holding = false; P.squash = 0; P.runPhase = 0; P.safeY = 0;
    P.invuln = 0; P.shield = 0; P.health = 3; P.dead = false; P.deathRot = 0; P.spinT = 0;
    P.blinkT = 2 + rnd() * 2; P.blink = 0; P.trailAcc = 0;
  }
  function resetRun() {
    run.time = 0; run.dist = 0; run.score = 0; run.bonus = 0; run.stars = 0; run.dust = 0;
    run.chain = 0; run.mult = 1; run.bestMult = 1; run.speed = CFG.speedStart; run.skip = 0;
    run.zone = 0; run.zoneUntil = -1; run.liveRecord = false; run.recordPlayed = false; run.deathT = 0; run.overAt = 0;
  }
  function inputReset() {
    input.down = false; input.source = null; input.pointerId = null; input.keyCode = null;
  }

  function updateVisualTimers(dt) {
    P.squash *= Math.exp(-9.5 * dt);
    if (P.spinT > 0) P.spinT = Math.max(0, P.spinT - dt);
    if (P.blink > 0) P.blink = Math.max(0, P.blink - dt);
    P.blinkT -= dt;
    if (P.blinkT <= 0) { P.blink = 0.12; P.blinkT = 2.2 + rnd() * 3.0; }
  }

  function doJump(v, hold) {
    P.onGround = false; P.ground = null; P.vy = v; P.hold = hold; P.holding = true;
    P.airJumps = 1; P.spinT = 0; P.squash = -0.5;
    SFX.jump();
    const c = skin.C.trail;
    burst(P.x - 0.05, P.y + 0.08, 0, 5, c, [1, 1, 1], { speed: 2.0, life: 0.4, size: 0.25, grav: 2, up: 0.3, alpha: 0.65, flat: true });
  }
  function doAirJump() {
    P.onGround = false; P.ground = null; P.airJumps = Math.max(0, P.airJumps - 1);
    P.vy = CFG.airJumpVel; P.hold = CFG.airJumpHold; P.holding = true; P.squash = -0.45; P.spinT = 0.44;
    SFX.doubleJump();
    const c = skin.C.trail;
    burst(P.x, P.y + 0.35, 0, 11, mixRgb(c, [0.6, 0.95, 1.0], 0.4), [1, 1, 1], { speed: 2.7, life: 0.5, size: 0.3, grav: 1.5, up: 0.3, alpha: 0.85, flat: true });
  }

  function press(source, extra) {
    // Разрешаем нажатие только в игре; на экранах меню клики обрабатывают кнопки.
    if (mode !== 'playing' || P.dead || input.down) return;
    input.down = true; input.source = source;
    if (source === 'pointer') input.pointerId = extra && extra.pointerId !== undefined ? extra.pointerId : null;
    if (source === 'key') input.keyCode = extra && extra.code;
    if (P.onGround) doJump(CFG.jumpVel, CFG.jumpHold);
    else if (P.airJumps > 0) doAirJump();
  }
  function release(source) {
    if (source && input.source && source !== input.source) return;
    input.down = false; input.source = null; input.pointerId = null; input.keyCode = null;
    /* Отпустил кнопку — прыжок «подрезается» и становится ниже. */
    if (!P.onGround && P.vy > 3.8) P.vy = Math.max(3.6, P.vy * 0.5);
    P.hold = 0; P.holding = false;
  }

  function landOn(pl) {
    const impact = -P.vy;
    P.y = pl.y; P.vy = 0; P.onGround = true; P.ground = pl; P.airJumps = 1; P.hold = 0;
    P.holding = false; P.safeY = pl.y; P.squash = 0.85; P.spinT = 0;
    if (pl.kind === 'crumble' && !pl.triggered) { pl.triggered = true; pl.crumbleT = 0.58; }
    SFX.land();
    if (impact > 10) cam.shake = Math.max(cam.shake, Math.min(0.07, impact * 0.004));
    const env = pl.env || envAt(pl.pcx);
    burst(P.x, P.y + 0.06, 0, impact > 10 ? 8 : 5, env.edge, [1, 1, 1], { speed: 2.1, life: 0.45, size: 0.28, grav: 3, up: 0.5, alpha: 0.65, flat: true });
  }

  function updateCrumble(dt) {
    for (const p of world.platforms) {
      if (p.kind !== 'crumble' || p.removed || p.dead) continue;
      if (p.triggered && !p.falling) {
        p.crumbleT -= dt;
        if (p.crumbleT <= 0) { p.falling = true; p.fallVy = 0; }
      }
      if (p.falling) {
        p.fallVy -= 28 * dt;
        p.y += p.fallVy * dt;
        if (p.y < p.baseY - 9.5) p.dead = true;
      }
    }
  }

  function updatePlayer(dt) {
    P.x += run.speed * dt;

    if (P.onGround) {
      const gp = P.ground;
      if (!gp || gp.removed || gp.dead) {
        P.onGround = false; P.ground = null; P.vy = 0; P.airJumps = 1;
      } else if ((gp.kind === 'crumble' && gp.falling && gp.y < gp.baseY - 0.1) || P.x > gp.x1 + 0.02) {
        P.onGround = false; P.ground = null; P.vy = 0; P.airJumps = 1; P.hold = 0;
      } else {
        P.y = gp.y; P.airJumps = 1; P.safeY = gp.y; P.vy = 0;
      }
    }

    if (P.onGround) {
      P.runPhase += dt * (6.5 + run.speed * 0.75);
    } else {
      let g = CFG.gravity;
      if (P.hold > 0 && input.down) { g = CFG.holdGravity; P.hold -= dt; } else { P.hold = 0; }
      P.vy -= g * dt;
      if (P.vy < -25) P.vy = -25;
      const prevY = P.y;
      P.y += P.vy * dt;
      if (P.vy <= 0) {
        let best = null;
        for (let i = 0; i < world.platforms.length; i++) {
          const pl = world.platforms[i];
          if (pl.removed || pl.dead) continue;
          if (pl.kind === 'crumble' && pl.falling && pl.y < pl.baseY - 0.3) continue;
          if (P.x < pl.x0 - 0.12 || P.x > pl.x1 + 0.12) continue;
          if (prevY >= pl.y - 0.08 && P.y <= pl.y + 0.001) {
            if (!best || pl.y > best.y) best = pl;
          }
        }
        if (best) landOn(best);
      }
    }
    if (P.invuln > 0) P.invuln = Math.max(0, P.invuln - dt);
  }

  function findNextSafePlatform(fromX) {
    let best = null;
    for (const pl of world.platforms) {
      if (pl.removed || pl.dead) continue;
      if (pl.kind === 'crumble') continue;
      if (pl.x0 > fromX + 0.4) { best = pl; break; }
    }
    return best;
  }

  function teleportToNextPlatform() {
    let pl = findNextSafePlatform(P.x);
    let guard = 0;
    while (!pl && guard++ < 5) {
      const target = world.gen.nextX + 60;
      while (world.gen.nextX < target) generatePlatform();
      pl = findNextSafePlatform(P.x);
    }
    if (!pl) {
      // Экстренный случай: используем последнюю обычную платформу впереди.
      for (const p of world.platforms) if (!p.removed && !p.dead) { pl = p; if (p.x0 > P.x) break; }
    }
    if (!pl) return false;
    const oldX = P.x;
    const nx = pl.x0 + 0.85;
    run.skip += Math.max(0, nx - oldX);
    P.x = nx; P.y = pl.y; P.vy = 0; P.onGround = true; P.ground = pl; P.airJumps = 1; P.hold = 0; P.holding = false;
    P.safeY = pl.y; P.squash = 0.5; P.spinT = 0; P.invuln = 2.1;
    cam.x = P.x; cam.y = P.y;
    if (pl.kind === 'crumble' && !pl.triggered) { pl.triggered = true; pl.crumbleT = 0.62; }
    return true;
  }

  function onFall() {
    resetChain();
    SFX.fall();
    if (P.shield > 0) {
      P.shield = 0;
      if (teleportToNextPlatform()) {
        addText('ЩИТ РАЗБИТ', P.x, P.y + 2.2, 0, '#8ff3ff', { size: 25, life: 1.2 });
        burst(P.x, P.y + 0.7, 0, 22, [0.45, 0.95, 1.0], [1, 1, 1], { speed: 4.0, life: 0.8, size: 0.36, grav: 2, up: 0.5 });
        SFX.shieldBreak();
      }
      return;
    }
    P.health--;
    updateHeartsDOM();
    if (P.health <= 0) {
      if (teleportToNextPlatform()) {
        burst(P.x, P.y + 0.5, 0, 20, [1.0, 0.45, 0.55], [1, 0.8, 0.6], { speed: 3.6, life: 0.7, size: 0.34, grav: 2, up: 0.4 });
        die();
      } else {
        finalizeGameOver();
      }
      return;
    }
    if (teleportToNextPlatform()) {
      addText('−1 ♥', P.x, P.y + 2.2, 0, '#ff9ab6', { size: 25, life: 1.15 });
      burst(P.x, P.y + 0.6, 0, 20, [1.0, 0.55, 0.68], skin.C.trail, { speed: 3.6, life: 0.75, size: 0.34, grav: 2, up: 0.5 });
      SFX.respawn();
    } else {
      finalizeGameOver();
    }
  }

  function die() {
    if (mode !== 'playing') return;
    mode = 'dying';
    P.dead = true; P.vy = 8.4; P.hold = 0; P.holding = false; P.onGround = false; P.ground = null;
    P.invuln = 99; P.deathRot = 0; P.squash = 0; P.spinT = 0; run.deathT = 0;
    inputReset();
    SFX.die();
    cam.shake = Math.max(cam.shake, 0.45);
    burst(P.x, P.y + 0.7, 0, 24, [1.0, 0.4, 0.55], [1.0, 0.82, 0.5], { speed: 4.2, life: 0.8, size: 0.38, grav: 2, up: 0.6 });
  }

  /* ------------------------------------------------------------------ *
   *  Очки и серии
   * ------------------------------------------------------------------ */
  function multiplierFor(chain) { return Math.min(8, 1 + Math.floor(chain / 5)); }
  function resetChain() { run.chain = 0; run.mult = 1; }
  function bumpChain(amount) {
    const old = run.mult;
    run.chain += amount;
    run.mult = multiplierFor(run.chain);
    if (run.mult > run.bestMult) run.bestMult = run.mult;
    if (run.mult > old) {
      showComboToast('×' + run.mult + ' ПОТОК!');
      SFX.comboUp();
      const c = [1.0, 0.84, 0.42];
      burst(P.x, P.y + 1.2, 0, 14, c, [1, 1, 1], { speed: 3.4, life: 0.65, size: 0.32, grav: 1, up: 0.5 });
    }
    return run.mult;
  }
  function showComboToast(text) {
    el.comboToast.textContent = text;
    el.comboToast.classList.remove('show');
    void el.comboToast.offsetWidth;
    el.comboToast.classList.add('show');
  }
  function updateHeartsDOM() {
    let html = '';
    for (let i = 0; i < 3; i++) {
      html += '<svg class="heart' + (i < P.health ? '' : ' empty') + '" viewBox="0 0 24 24" aria-hidden="true"><use href="#i-heart"></use></svg>';
    }
    el.hearts.innerHTML = html;
  }
  function hurtFlash() {
    el.hurt.classList.remove('flash');
    void el.hurt.offsetWidth;
    el.hurt.classList.add('flash');
  }

  function damagePlayer(source) {
    if (mode !== 'playing' || P.invuln > 0 || P.dead) return;
    resetChain();
    if (P.shield > 0) {
      P.shield = 0; P.invuln = 1.4; cam.shake = Math.max(cam.shake, 0.28);
      addText('ЩИТ!', P.x, P.y + 1.9, 0, '#8ff3ff', { size: 26, life: 1.0 });
      burst(P.x, P.y + 0.8, 0, 20, [0.45, 0.95, 1.0], [1, 1, 1], { speed: 3.8, life: 0.7, size: 0.34, grav: 2, up: 0.4 });
      SFX.shieldBreak();
      return;
    }
    P.health--; P.invuln = 1.75; cam.shake = Math.max(cam.shake, 0.4);
    hurtFlash(); updateHeartsDOM();
    addText('−1 ♥', P.x, P.y + 1.9, 0, '#ff9ab6', { size: 25, life: 1.0 });
    burst(P.x, P.y + 0.8, 0, 22, [1.0, 0.4, 0.55], [1.0, 0.82, 0.55], { speed: 4.0, life: 0.75, size: 0.36, grav: 2.5, up: 0.5 });
    SFX.hurt();
    if (source === 'spike' && P.health > 0) {
      P.vy = 6.4; P.hold = 0; P.onGround = false; P.ground = null; P.airJumps = 1; P.y += 0.05; P.squash = -0.4; P.spinT = 0;
    }
    if (P.health <= 0) die();
  }

  function collectStar(s) {
    s.taken = true;
    const mult = bumpChain(1);
    const value = 10 * mult;
    run.bonus += value;
    run.stars++; run.dust++;
    const sy = s.platform.y + s.yOff + Math.sin(world.time * 2.4 + s.phase) * 0.1;
    addText('+' + value, s.x, sy + 0.45, s.z, '#ffe38a', { size: 21, life: 0.8, rise: 0.9 });
    burst(s.x, sy, s.z, 8, [1.0, 0.82, 0.38], [1, 1, 1], { speed: 2.8, life: 0.5, size: 0.3, grav: 1, up: 0.4 });
    SFX.collect(Math.min(10, run.mult + (run.chain % 5)));
  }
  function collectPickup(q) {
    q.taken = true;
    const y = q.platform.y + q.yOff + Math.sin(world.time * 2.2 + q.phase) * 0.1;
    if (q.type === 'heart') {
      if (P.health < 3) {
        P.health++; updateHeartsDOM();
        addText('+1 ♥', q.x, y + 0.5, 0, '#ff9ab6', { size: 26, life: 1.0 });
        SFX.heartPickup();
      } else {
        run.bonus += 50;
        addText('+50', q.x, y + 0.5, 0, '#ff9ab6', { size: 24, life: 0.9 });
        SFX.collect(6);
      }
      burst(q.x, y, 0, 14, [1.0, 0.45, 0.62], [1, 0.85, 0.9], { speed: 3.0, life: 0.65, size: 0.34, grav: 1, up: 0.5 });
    } else if (q.type === 'shield') {
      if (P.shield < 1) {
        P.shield = 1;
        addText('ЩИТ', q.x, y + 0.5, 0, '#8ff3ff', { size: 26, life: 1.0 });
        SFX.shieldPickup();
      } else {
        run.bonus += 50;
        addText('+50', q.x, y + 0.5, 0, '#8ff3ff', { size: 24, life: 0.9 });
        SFX.collect(6);
      }
      burst(q.x, y, 0, 14, [0.45, 0.95, 1.0], [1, 1, 1], { speed: 3.2, life: 0.65, size: 0.34, grav: 1, up: 0.5 });
    }
  }
  function stompEnemy(e, ey) {
    e.alive = false; e.dying = true; e.popT = 0.001;
    P.y = Math.max(P.y, ey - 0.15);
    P.vy = 11.8; P.hold = 0; P.holding = false; P.onGround = false; P.ground = null; P.airJumps = 1; P.squash = -0.4;
    const mult = bumpChain(1);
    const value = 25 * mult;
    run.bonus += value;
    addText('+' + value, e.x, ey + 0.55, 0, '#ffd66b', { size: 24, life: 0.9 });
    burst(e.x, ey, 0, 16, [0.95, 0.45, 0.9], [1.0, 0.85, 0.45], { speed: 3.6, life: 0.65, size: 0.36, grav: 2, up: 0.5 });
    SFX.stomp();
  }

  function checkCollisions() {
    const cx = P.x, cy = P.y + CFG.heroCenter;

    for (let i = 0; i < world.stars.length; i++) {
      const s = world.stars[i];
      if (s.taken || s.platform.removed) continue;
      if (Math.abs(s.x - cx) > 1.5) continue;
      const sy = s.platform.y + s.yOff + Math.sin(world.time * 2.4 + s.phase) * 0.1;
      const dx = s.x - cx, dy = sy - cy;
      if (dx * dx + dy * dy < CFG.starR * CFG.starR) collectStar(s);
    }
    for (let i = 0; i < world.pickups.length; i++) {
      const q = world.pickups[i];
      if (q.taken || q.platform.removed) continue;
      if (Math.abs(q.x - cx) > 1.6) continue;
      const qy = q.platform.y + q.yOff + Math.sin(world.time * 2.2 + q.phase) * 0.1;
      const dx = q.x - cx, dy = qy - cy;
      if (dx * dx + dy * dy < CFG.pickupR * CFG.pickupR) collectPickup(q);
    }
    for (let i = 0; i < world.obstacles.length; i++) {
      const o = world.obstacles[i];
      if (!o.alive || o.platform.removed) continue;
      if (o.platform.kind === 'crumble' && o.platform.falling) continue;
      if (Math.abs(o.x - cx) < o.w * 0.5 + 0.3) {
        const top = o.platform.y + o.h;
        if (P.y < top - 0.06 && P.y + CFG.heroHeight > o.platform.y + 0.05) {
          damagePlayer('spike');
          if (mode !== 'playing') return;
        }
      }
    }
    for (let i = 0; i < world.enemies.length; i++) {
      const e = world.enemies[i];
      if (!e.alive || e.platform.removed) continue;
      if (e.platform.kind === 'crumble' && e.platform.falling) continue;
      const ey = e.platform.y + e.baseO + Math.sin(world.time * 2.2 + e.phase) * 0.18;
      if (Math.abs(e.x - cx) < 0.64 && Math.abs(ey - cy) < 0.84) {
        if (P.vy < -1.0 && P.y > ey - 0.38) stompEnemy(e, ey);
        else { damagePlayer('enemy'); if (mode !== 'playing') return; }
      }
    }
  }

  function updateEnemies(dt) {
    for (let i = world.enemies.length - 1; i >= 0; i--) {
      const e = world.enemies[i];
      if (e.dying) {
        e.popT += dt;
        if (e.popT > 0.28) e.dying = false;
      }
    }
  }

  /* ------------------------------------------------------------------ *
   *  Игровой цикл
   * ------------------------------------------------------------------ */
  function animatePlatforms() {
    for (const p of world.platforms) {
      if (p.removed) continue;
      if (p.kind === 'moving' && !p.dead) p.y = p.baseY + Math.sin(world.time * p.moveSpeed + p.phase) * p.moveAmp;
    }
  }

  function updatePlaying(dt) {
    run.time += dt;
    run.speed = speedAt(P.x);

    let guard = 0;
    while (world.gen.nextX < P.x + 54 && guard++ < 20) generatePlatform();
    guard = 0;
    while (world.bgCursor < P.x + 86 && guard++ < 30) genBgProp();

    updateCrumble(dt);
    updateEnemies(dt);
    updatePlayer(dt);

    if (!P.onGround && P.y < P.safeY - CFG.fallDrop) {
      onFall();
      if (mode !== 'playing') return;
    }
    checkCollisions();
    if (mode !== 'playing') return;

    const zi = Math.floor(P.x / CFG.biomeLen);
    if (zi !== run.zone) {
      run.zone = zi;
      run.zoneUntil = world.time + 2.7;
      el.zoneName.textContent = zoneName(zi);
      SFX.zone();
      burst(P.x, P.y + 1.4, 0, 12, envAt(P.x).edge, [1, 1, 1], { speed: 3.2, life: 0.7, size: 0.3, grav: 1, up: 0.6 });
    }

    run.dist = Math.max(0, Math.floor(P.x - run.skip));
    run.score = run.dist + run.bonus;

    if (save.best > 0 && run.score > save.best && !run.liveRecord) {
      run.liveRecord = true;
      addText('НОВЫЙ РЕКОРД!', P.x, P.y + 2.5, 0, '#ffe38a', { size: 27, life: 1.5, rise: 1.2 });
      SFX.record();
    }

    emitTrail(dt);
    cleanupWorld();
  }

  function updateDying(dt) {
    run.deathT += dt;
    P.deathRot += dt * 5.6;
    P.vy -= 8.5 * dt;
    P.y += P.vy * dt;
    P.x += run.speed * 0.26 * dt;
    emitTrail(dt);
    if (run.deathT > 0.82) finalizeGameOver();
  }

  /* ------------------------------------------------------------------ *
   *  Камера
   * ------------------------------------------------------------------ */
  function updateCamera(dt) {
    const c = cam;
    if (dt > 0) {
      c.blend += (c.targetBlend - c.blend) * (1 - Math.exp(-5.2 * dt));
      if (Math.abs(c.targetBlend - c.blend) < 0.002) c.blend = c.targetBlend;
      c.x += (P.x - c.x) * (1 - Math.exp(-8.0 * dt));
      const yTarget = P.y + clamp(P.vy * 0.045, -0.55, 0.55);
      c.y += (yTarget - c.y) * (1 - Math.exp(-7.2 * dt));
      c.shake *= Math.exp(-7.5 * dt);
      if (c.shake < 0.002) c.shake = 0;
    }

    const wide = clamp((view.aspect - 0.55) / 1.05, 0, 1);
    const sp = mode === 'playing' || mode === 'dying' ? clamp((run.speed - CFG.speedStart) / (CFG.speedMax - CFG.speedStart), 0, 1) : 0;

    const chase = {
      eye: [c.x - lerp(5.75, 6.7, wide), c.y + lerp(3.35, 4.0, wide), lerp(2.72, 4.0, wide)],
      target: [c.x + lerp(4.5, 4.8, wide) + sp * 0.9, c.y + lerp(1.15, 1.25, wide), -0.35],
      fov: lerp(0.94, 0.875, wide) + sp * 0.035,
      shift: [0, 0]
    };
    const bob = Math.sin(world.time * 0.8) * 0.1;
    const menu = {
      eye: [P.x + 4.75 + Math.sin(world.time * 0.25) * 0.16, P.y + 2.05 + bob, 3.45],
      target: [P.x - 0.35, P.y + 1.05, 0],
      fov: 0.72,
      shift: [lerp(0.06, 0.34, wide), lerp(0.25, 0.03, wide)]
    };

    const t = smooth(c.blend);
    let eye = [lerp(menu.eye[0], chase.eye[0], t), lerp(menu.eye[1], chase.eye[1], t), lerp(menu.eye[2], chase.eye[2], t)];
    let target = [lerp(menu.target[0], chase.target[0], t), lerp(menu.target[1], chase.target[1], t), lerp(menu.target[2], chase.target[2], t)];
    const fov = lerp(menu.fov, chase.fov, t);
    const shift = [lerp(menu.shift[0], 0, t), lerp(menu.shift[1], 0, t)];

    if (c.shake > 0) {
      const sx = Math.sin(world.time * 71.3) * c.shake;
      const sy = Math.sin(world.time * 59.1 + 1.7) * c.shake;
      eye[0] += sx * 0.35; eye[1] += sy * 0.45;
      target[0] += sx * 0.9; target[1] += sy * 0.9;
    }

    const proj = M4.perspective(fov, view.aspect, 0.1, 200);
    proj[8] -= shift[0];
    proj[9] -= shift[1];
    const vw = M4.lookAt(eye, target, [0, 1, 0]);
    c.eye = eye; c.target = target; c.fov = fov; c.shift = shift;
    c.proj = proj; c.view = vw; c.vp = M4.mul(proj, vw);
    c.right = [vw[0], vw[4], vw[8]];
    c.up = [vw[1], vw[5], vw[9]];
    c.forward = [-vw[2], -vw[6], -vw[10]];
  }

  /* ------------------------------------------------------------------ *
   *  Отрисовка мира
   * ------------------------------------------------------------------ */
  function drawHero(sprites) {
    if (mode === 'paused' && world.time === 0) return;
    const sk = skin.C;
    const t = world.time;
    const pose = 1 - smooth(cam.blend); // 1 — меню/гараж, 0 — бег
    const inMenu = pose > 0.5;
    const air = !P.onGround && !(mode === 'menu' || mode === 'over' || mode === 'paused');
    const grounded = !air;
    const deadTumbling = (mode === 'dying' || mode === 'over');
    const runPhase = P.runPhase;
    const bob = grounded ? Math.abs(Math.sin(runPhase)) * 0.045 * (1 - pose) : 0;

    const sq = P.squash;
    const sy = (1 - 0.2 * sq) * 0.88;
    const sxz = (1 + 0.12 * sq) * 0.88;
    const spin = P.spinT > 0 ? -TAU * (1 - P.spinT / 0.44) : 0;
    let yaw = lerp(0, -0.55, pose) + spin;
    if (deadTumbling) yaw += P.deathRot;
    let tilt = air ? clamp(P.vy * 0.021, -0.27, 0.22) : -0.04 + Math.sin(runPhase * 2 + 0.4) * 0.012 * (1 - pose);
    if (deadTumbling) tilt = -0.25;
    const heroFlash = (mode === 'playing' && P.invuln > 0.15) ? 0.16 + 0.16 * Math.sin(t * 34) : 0;
    if (mode === 'playing' && P.invuln > 0.2) tilt += Math.sin(t * 40) * 0.025;

    const base = M4.compose(P.x, P.y, 0, 0, yaw, tilt, sxz, sy, sxz);
    const draw = (mesh, mat, tint, opt) => {
      const o = opt ? Object.assign({}, opt, { tint, flash: (opt.flash || 0) + heroFlash }) : { tint, flash: heroFlash };
      R.drawMesh(mesh, mat, o);
    };
    const loc = (parent, x, y, z, rx, ry, rz, sx, sy2, sz) => M4.mul(parent, M4.compose(x, y, z, rx || 0, ry || 0, rz || 0, sx, sy2, sz));
    const mul = (a, b) => M4.mul(a, b);

    /* Туловище */
    const bodyY = 0.5 + bob;
    draw(MESH.sphere, loc(base, 0, bodyY, 0, 0, 0, 0, 0.47, 0.45, 0.44), sk.fur);
    draw(MESH.sphere, loc(base, 0.16, bodyY - 0.04, 0.33, 0, 0, 0, 0.26, 0.27, 0.15), sk.belly);
    draw(MESH.sphereLow, loc(base, -0.4, bodyY - 0.03, -0.03, 0, 0, 0, 0.19, 0.19, 0.19), sk.belly);

    /* Лапки */
    const stepA = grounded ? Math.sin(runPhase) : 0;
    const stepB = grounded ? Math.sin(runPhase + Math.PI) : 0;
    const footY = air ? 0.2 : 0.09;
    draw(MESH.sphere, loc(base, 0.1 + (grounded ? 0.12 * stepA : 0), footY + (grounded ? Math.max(0, stepA) * 0.05 : 0), 0.22, air ? -0.55 : 0, 0, grounded ? stepA * 0.22 : 0, 0.22, 0.115, 0.15), sk.accent);
    draw(MESH.sphere, loc(base, 0.1 + (grounded ? 0.12 * stepB : 0), footY + (grounded ? Math.max(0, stepB) * 0.05 : 0), -0.22, air ? -0.55 : 0, 0, grounded ? stepB * 0.22 : 0, 0.22, 0.115, 0.15), sk.accent);

    /* Ручки */
    const armSwing = grounded ? Math.sin(runPhase) : 0;
    const armRZ = armSwing * 0.65 * (1 - pose);
    const armRaise = pose * 1.0;
    let armL = loc(base, 0.16, 0.64 + bob + (air ? 0.08 : 0), 0.44, 0, 0, armRZ - armRaise * 0.25 + pose * (Math.sin(t * 7.1) * 0.34 - 2.25), 0.115, air ? 0.16 : 0.19, 0.115);
    let armR = loc(base, 0.16, 0.64 + bob + (air ? 0.08 : 0), -0.44, 0, 0, -armRZ + armRaise * 0.25 + (air ? 0.7 : 0), 0.115, air ? 0.16 : 0.19, 0.115);
    draw(MESH.sphere, armL, sk.fur);
    draw(MESH.sphere, armR, sk.fur);

    /* Шарф */
    draw(MESH.torus, loc(base, 0.03, 0.82 + bob * 0.6, 0, 0, 0, 0, 0.92, 0.72, 0.92), sk.accent, { emissive: 0.85 });
    for (let k = 0; k < 2; k++) {
      const ph = t * 9 + k * 1.7;
      const flutter = (grounded ? 0.32 : 0.6) * Math.sin(ph) + clamp(P.vy * 0.03, -0.25, 0.3) * (air ? 1 : 0);
      const rz = 0.34 + flutter + pose * 0.12;
      const ry = k === 0 ? -0.22 : 0.22;
      const piv = loc(base, -0.27, 0.81 + bob * 0.5, k === 0 ? 0.12 : -0.12, 0, ry, rz, 1, 1, 1);
      draw(MESH.box, mul(piv, M4.compose(-0.19, 0, 0, 0, 0, 0, 0.38, 0.065, 0.14)), sk.accent, { emissive: 0.35 });
    }

    /* Голова */
    const head = loc(base, 0.2, 1.02 + bob, 0, air ? clamp(P.vy * 0.01, -0.1, 0.12) : Math.sin(runPhase * 2) * 0.02 * (1 - pose), -0.34, 0, 1, 1, 1);
    draw(MESH.sphere, loc(head, 0.03, 0, 0.01, 0, 0, 0, 0.405, 0.385, 0.39), sk.fur);

    /* Уши */
    for (let k = 0; k < 2; k++) {
      const zsign = k === 0 ? 1 : -1;
      const splay = zsign * 0.2;
      const wob = grounded ? Math.sin(runPhase * 2 + k * 1.1) * 0.045 * (1 - pose) : Math.sin(t * 4 + k) * 0.03;
      const bend = 0.12 + (air ? clamp(P.vy * 0.02, -0.15, 0.3) + 0.2 : 0) + wob;
      const earRoot = loc(head, -0.045, 0.265, zsign * 0.18, splay, 0, bend, 1, 1, 1);
      draw(MESH.sphere, mul(earRoot, M4.compose(0, 0.31, 0, 0, 0, 0, 0.14, 0.37, 0.12)), sk.fur);
      draw(MESH.sphere, mul(earRoot, M4.compose(0.062, 0.28, 0, 0, 0, 0, 0.072, 0.25, 0.06)), sk.ear, { emissive: 0.12 });
    }

    /* Глаза */
    const blinkK = P.blink > 0 ? 0.1 : 1;
    for (let k = 0; k < 2; k++) {
      const zs = k === 0 ? 1 : -1;
      draw(MESH.sphere, loc(head, 0.345, 0.075, zs * 0.175, 0, 0, 0, 0.095, 0.135 * blinkK, 0.085), [1, 1, 1], { flash: 0 });
      draw(MESH.sphere, loc(head, 0.415, 0.07, zs * 0.18, 0, 0, 0, 0.058, 0.085 * blinkK, 0.055), sk.ink, { flash: 0 });
      if (blinkK > 0.5) draw(MESH.sphereLow, loc(head, 0.464, 0.105, zs * 0.165, 0, 0, 0, 0.022, 0.028, 0.02), [1, 1, 1], { flash: 0 });
      draw(MESH.sphere, loc(head, 0.25, -0.075, zs * 0.283, 0, 0, 0, 0.075, 0.05, 0.055), sk.cheek, { emissive: 0.15, flash: 0 });
    }
    draw(MESH.sphere, loc(head, 0.405, -0.015, 0, 0, 0, 0, 0.035, 0.03, 0.042), sk.ink, { flash: 0 });

    /* Антенна со звёздочкой */
    draw(MESH.box, loc(head, -0.035, 0.47, 0, 0, 0, -0.16, 0.028, 0.28, 0.028), sk.accent, { emissive: 0.4 });
    draw(MESH.star, loc(head, -0.075, 0.63, 0, 0, t * 1.8, 0, 0.115, 0.115, 0.115), [1, 1, 1]);

    /* Щит */
    if (P.shield > 0 && (mode === 'playing' || mode === 'dying')) {
      const pulse = 0.8 + 0.2 * Math.sin(t * 5);
      const cy = P.y + 0.78;
      sprites.push({ x: P.x, y: cy, z: 0, size: 1.85 * pulse, r: 0.35, g: 0.85, b: 1.0, a: 0.22 });
      sprites.push({ x: P.x + 0.05, y: cy, z: 0.1, size: 1.2 * pulse, r: 0.7, g: 0.95, b: 1.0, a: 0.18 });
      for (let i = 0; i < 3; i++) {
        const a = t * 2.4 + i * 2.094;
        sprites.push({ x: P.x + Math.cos(a) * 0.95, y: cy + Math.sin(a * 1.3) * 0.75, z: 0.2, size: 0.42, r: 0.65, g: 0.95, b: 1.0, a: 0.6 });
      }
    }
  }

  function drawPlanet(sprites, env) {
    const wide = clamp((view.aspect - 0.55) / 1.05, 0, 1);
    const t = smooth(cam.blend);
    const gameNdc = [lerp(-0.42, -0.5, wide), lerp(0.62, 0.5, wide)];
    const menuNdc = [lerp(-0.38, -0.18, wide), lerp(0.72, 0.58, wide)];
    const want = [lerp(menuNdc[0], gameNdc[0], t), lerp(menuNdc[1], gameNdc[1], t)];
    const nx = want[0] - cam.shift[0], ny = want[1] - cam.shift[1];
    const dist = 95;
    const halfH = dist * Math.tan(cam.fov / 2);
    const halfW = halfH * view.aspect;
    const ox = nx * halfW, oy = ny * halfH;
    const px = cam.eye[0] + cam.forward[0] * dist + cam.right[0] * ox + cam.up[0] * oy;
    const py = cam.eye[1] + cam.forward[1] * dist + cam.right[1] * ox + cam.up[1] * oy;
    const pz = cam.eye[2] + cam.forward[2] * dist + cam.right[2] * ox + cam.up[2] * oy;
    const radius = Math.min(halfH * 0.225, halfW * 0.32);
    const M = M4.compose(px, py, pz, 0.2, 0.4, 0.15, radius, radius, radius);
    R.drawMesh(MESH.sphere, M, { tint: env.planetA });
    const R2 = radius / 0.44 * 2.15;
    const ringM = M4.mul(M4.translation(px, py, pz), M4.compose(0, 0, 0, 1.12, 0.25, 0.33, R2, R2, R2));
    R.drawMesh(MESH.ring, ringM, { tint: env.ring });
    /* мягкий ореол */
    sprites.push({ x: px, y: py, z: pz, size: radius * 3.1, r: env.planetB[0], g: env.planetB[1], b: env.planetB[2], a: 0.16 });
  }

  function render() {
    const env = envAt(P.x);
    const wide = clamp((view.aspect - 0.55) / 1.05, 0, 1);
    const pitch = Math.atan2(cam.eye[1] - cam.target[1], Math.hypot(cam.eye[0] - cam.target[0], cam.eye[2] - cam.target[2]));
    const horizonNdc = Math.tan(pitch) / Math.tan(cam.fov / 2);
    const horizonY = clamp(0.5 + 0.5 * (horizonNdc + cam.shift[1]), 0.35, 0.92);
    const sunPos = [lerp(0.73, 0.8, wide), clamp(horizonY + lerp(0.15, 0.13, wide), 0.5, 0.93)];
    const sky = {
      top: env.skyTop, bottom: env.skyBottom, horizon: env.horizon, sun: env.sun, accent: env.nebula,
      sunPos, aspect: view.aspect, time: world.time, aurora: env.aurora, sunSize: env.sunSize, horizonY
    };
    const scene = {
      proj: cam.proj, view: cam.view, eye: cam.eye, shift: cam.shift,
      lightDir: LIGHT_DIR, lightColor: env.light, ambient: env.ambient, fogColor: env.fog,
      fog: [55, 200], rimColor: env.rim
    };

    R.beginFrame(scene);
    R.drawSky(sky);

    const sprites = [];
    const mul = M4.mul;

    /* Планета на фоне */
    drawPlanet(sprites, env);
    /* Звёзды на небе — фиксируются относительно камеры */
    {
      const dist = 150;
      const halfH = dist * Math.tan(cam.fov / 2), halfW = halfH * view.aspect;
      for (const s of skyStars) {
        if (s.alpha <= 0.01) continue;
        const x = s.nx - cam.shift[0], y = s.ny - cam.shift[1];
        const wx = cam.eye[0] + cam.forward[0] * dist + cam.right[0] * x * halfW + cam.up[0] * y * halfH;
        const wy = cam.eye[1] + cam.forward[1] * dist + cam.right[1] * x * halfW + cam.up[1] * y * halfH;
        const wz = cam.eye[2] + cam.forward[2] * dist + cam.right[2] * x * halfW + cam.up[2] * y * halfH;
        const tw = 0.7 + 0.3 * Math.sin(world.time * s.tw + s.phase);
        sprites.push({ x: wx, y: wy, z: wz, size: s.size * 1.55, r: 0.85, g: 0.9, b: 1.0, a: s.alpha * tw });
      }
    }

    /* Фоновые острова */
    for (const prop of world.bg) {
      if (prop.x < cam.x - 58 || prop.x > cam.x + 95) continue;
      const py = prop.y + Math.sin(world.time * prop.bobSpeed + prop.phase) * prop.bobAmp;
      const baseM = M4.translation(prop.x, py, prop.z);
      for (const part of prop.parts) {
        const m = mul(baseM, M4.compose(part.x, part.y, part.z, part.rx, part.ry, part.rz, part.sx, part.sy, part.sz));
        R.drawMesh(part.mesh, m, { tint: part.tint });
      }
      for (const g of prop.glows) {
        const tw = 0.82 + 0.18 * Math.sin(world.time * 1.7 + prop.phase + g.x * 3.1);
        sprites.push({ x: prop.x + g.x, y: py + g.y, z: prop.z + g.z, size: g.size, r: g.color[0], g: g.color[1], b: g.color[2], a: g.alpha * tw });
      }
    }

    /* Платформы */
    for (const p of world.platforms) {
      if (p.removed || !p.mesh) continue;
      if (p.dead && p.y < P.y - 30) continue;
      let shx = 0;
      let flash = 0;
      if (p.kind === 'crumble' && p.triggered && !p.falling) {
        shx = Math.sin(world.time * 70) * 0.035;
        flash = 0.2 + 0.18 * Math.sin(world.time * 32);
      }
      const baseM = M4.translation(p.pcx + shx, p.y, 0);
      R.drawMesh(p.mesh, baseM, { flash });
      for (const decor of p.decor) {
        const m = mul(baseM, M4.compose(decor.ox, decor.oy, decor.oz, decor.rx, decor.ry, decor.rz, decor.sx, decor.sy, decor.sz));
        R.drawMesh(decor.mesh, m, { tint: decor.tint });
        if (decor.glowSize > 0) {
          sprites.push({ x: p.pcx + shx + decor.ox, y: p.y + decor.glowY, z: decor.oz, size: decor.glowSize, r: decor.glowColor[0], g: decor.glowColor[1], b: decor.glowColor[2], a: decor.glowAlpha });
        }
      }
    }

    /* Звёзды-собиралки */
    for (const s of world.stars) {
      if (s.taken || s.platform.removed) continue;
      const sy = s.platform.y + s.yOff + Math.sin(world.time * 2.4 + s.phase) * 0.1;
      const sc = 0.54 + 0.045 * Math.sin(world.time * 3.1 + s.phase);
      const m = M4.compose(s.x, sy, s.z, 0, world.time * 2.2 + s.phase, 0, sc, sc, sc);
      R.drawMesh(MESH.star, m, {});
      const gl = 0.85 + 0.15 * Math.sin(world.time * 3.1 + s.phase);
      sprites.push({ x: s.x, y: sy, z: s.z, size: 1.22 * gl, r: 1.0, g: 0.78, b: 0.36, a: 0.34 });
    }

    /* Бонусы */
    for (const q of world.pickups) {
      if (q.taken || q.platform.removed) continue;
      const qy = q.platform.y + q.yOff + Math.sin(world.time * 2.2 + q.phase) * 0.1;
      if (q.type === 'heart') {
        const sc = 0.5 + 0.03 * Math.sin(world.time * 5 + q.phase);
        const m = M4.compose(q.x, qy, q.z, 0, Math.sin(world.time * 1.6 + q.phase) * 0.45, 0.06, sc, sc, sc);
        R.drawMesh(MESH.heart, m, {});
        sprites.push({ x: q.x, y: qy, z: q.z, size: 1.5, r: 1.0, g: 0.4, b: 0.6, a: 0.34 });
      } else {
        const sc = 0.34 + 0.025 * Math.sin(world.time * 4 + q.phase);
        const m = M4.compose(q.x, qy, 0, 0.3, world.time * 1.1 + q.phase, 0, sc, sc, sc);
        R.drawMesh(MESH.orb, m, {});
        const m2 = M4.compose(q.x, qy, 0, 1.1, world.time * 1.7, 0.4, 0.62, 0.62, 0.62);
        R.drawMesh(MESH.ring, m2, { tint: [0.55, 0.9, 1.0] });
        sprites.push({ x: q.x, y: qy, z: 0, size: 1.6, r: 0.4, g: 0.85, b: 1.0, a: 0.34 });
      }
    }

    /* Шипы */
    for (const o of world.obstacles) {
      if (!o.alive || o.platform.removed) continue;
      const m = M4.compose(o.x, o.platform.y, 0, 0, o.phase, 0, o.w / 0.8, o.h, 0.92);
      R.drawMesh(MESH.shards, m, { tint: [1.0, 0.4, 0.5] });
      sprites.push({ x: o.x, y: o.platform.y + o.h + 0.12, z: 0, size: 0.95, r: 1.0, g: 0.32, b: 0.42, a: 0.32 });
    }

    /* Медузы-враги */
    for (const e of world.enemies) {
      if (!e.alive && !e.dying) continue;
      const ey = e.platform.y + e.baseO + Math.sin(world.time * 2.2 + e.phase) * 0.18;
      const pop = e.dying ? e.popT / 0.28 : 0;
      const sc = 1 + pop * 0.55;
      const bobTilt = Math.sin(world.time * 2.2 + e.phase) * 0.08;
      const em = M4.compose(e.x, ey, 0, 0, 0, bobTilt, sc, sc, sc);
      const bodyTint = [0.93, 0.42, 0.86];
      R.drawMesh(MESH.sphere, mul(em, M4.compose(0, 0, 0, 0, 0, 0, 0.58, 0.52, 0.58)), { tint: bodyTint, flash: pop * 0.6 });
      R.drawMesh(MESH.sphere, mul(em, M4.compose(0.28, -0.2, 0, 0, 0, 0, 0.34, 0.24, 0.34)), { tint: [0.55, 0.28, 0.78], flash: pop * 0.6 });
      for (let k = 0; k < 2; k++) {
        const zs = k === 0 ? 1 : -1;
        R.drawMesh(MESH.sphere, mul(em, M4.compose(0.36, 0.1, zs * 0.21, 0, 0, 0, 0.135, 0.165, 0.1)), { tint: [1, 1, 1], flash: 0 });
        R.drawMesh(MESH.sphere, mul(em, M4.compose(0.44, 0.1, zs * 0.215, 0, 0, 0, 0.065, 0.085, 0.055)), { tint: [0.14, 0.08, 0.28], flash: 0 });
      }
      R.drawMesh(MESH.box, mul(em, M4.compose(0.25, -0.03, 0, 0, 0, 0, 0.09, 0.025, 0.2)), { tint: [0.14, 0.08, 0.28], flash: 0 });
      for (let k = 0; k < 2; k++) {
        const zs = k === 0 ? 1 : -1;
        R.drawMesh(MESH.crystal, mul(em, M4.compose(-0.08, 0.36, zs * 0.22, 0, 0, zs * 0.35, 0.22, 0.28, 0.22)), { tint: [1.0, 0.78, 0.42], flash: pop * 0.6 });
      }
      sprites.push({ x: e.x, y: ey, z: 0, size: 1.7 * sc, r: 0.85, g: 0.4, b: 0.95, a: 0.2 * (1 - pop) });
    }

    /* Герой */
    drawHero(sprites);

    /* Тень под героем */
    {
      let sh = null;
      for (const pl of world.platforms) {
        if (pl.removed || pl.dead) continue;
        if (P.x < pl.x0 - 0.1 || P.x > pl.x1 + 0.1) continue;
        if (pl.y > P.y + 0.08) continue;
        if (!sh || pl.y > sh.y) sh = pl;
      }
      if (sh) {
        const h = Math.max(0, P.y - sh.y);
        const k = clamp(1 - h * 0.075, 0.35, 1) * 0.95;
        const m = M4.compose(P.x, sh.y + 0.025, 0, 0, 0, 0, k * 1.28, 1, k * 0.95);
        R.drawMesh(MESH.disc, m, { unlit: true, blend: 'alpha', alphaMul: clamp(1 - h * 0.04, 0.35, 1) });
      }
    }

    /* Частицы */
    for (const pt of world.particles) {
      const lr = clamp(pt.life / pt.maxLife, 0, 1);
      sprites.push({
        x: pt.x, y: pt.y, z: pt.z, size: pt.size * (0.45 + 0.55 * lr),
        r: pt.r, g: pt.g, b: pt.b, a: pt.a * Math.pow(lr, 1.15)
      });
    }

    R.drawSprites(sprites, cam.right, cam.up);
  }

  function drawFx() {
    const ctx = fxCtx;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, el.fx.width, el.fx.height);
    if (!world.texts.length) return;
    ctx.setTransform(fxDprX, 0, 0, fxDprY, 0, 0);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round';
    for (const t of world.texts) {
      const ndc = M4.project(cam.vp, t.x, t.y, t.z);
      if (ndc.w <= 0) continue;
      const sx = (ndc.x * 0.5 + 0.5) * view.w;
      const sy = (1 - (ndc.y * 0.5 + 0.5)) * view.h;
      if (sx < -120 || sx > view.w + 120 || sy < -80 || sy > view.h + 80) continue;
      const age = t.maxLife - t.life;
      const fade = clamp(t.life / 0.25, 0, 1);
      const appear = clamp(age / 0.1, 0, 1);
      const size = t.size * (0.72 + 0.28 * appear) * (0.92 + 0.08 * fade);
      ctx.globalAlpha = fade * appear;
      ctx.font = '900 ' + size.toFixed(1) + 'px "Arial Rounded MT Bold", "Trebuchet MS", "Segoe UI", sans-serif';
      ctx.lineWidth = Math.max(3, size * 0.16);
      ctx.strokeStyle = 'rgba(12,8,38,0.75)';
      const yy = sy - age * 30 * t.rise;
      ctx.strokeText(t.text, sx, yy);
      ctx.fillStyle = t.color;
      ctx.fillText(t.text, sx, yy);
    }
    ctx.globalAlpha = 1;
  }

  /* ------------------------------------------------------------------ *
   *  HUD
   * ------------------------------------------------------------------ */
  const textCache = new WeakMap();
  function setText(node, value) {
    const v = String(value);
    if (node && textCache.get(node) !== v) { node.textContent = v; textCache.set(node, v); }
  }
  function updateHud() {
    if (mode === 'playing' || mode === 'dying') {
      setText(el.hudScore, run.score);
      setText(el.hudDist, run.dist + ' м');
      setText(el.hudDust, run.dust);
      setText(el.hudBest, save.best);
      const showCombo = run.chain > 0;
      if (el.combo.classList.contains('on') !== showCombo) el.combo.classList.toggle('on', showCombo);
      if (showCombo) {
        setText(el.comboX, '×' + run.mult);
        const frac = run.mult >= 8 ? 1 : (run.chain % 5) / 5;
        const f = Math.round(frac * 100) + '%';
        if (el.comboFill._w !== f) { el.comboFill.style.width = f; el.comboFill._w = f; }
      }
    }
    const hintOn = mode === 'playing' && run.time < 9 && run.dist < 95;
    if (el.hint.classList.contains('on') !== hintOn) el.hint.classList.toggle('on', hintOn);
    const zoneOn = (mode === 'playing' || mode === 'dying') && world.time < run.zoneUntil;
    if (el.zoneToast.classList.contains('on') !== zoneOn) el.zoneToast.classList.toggle('on', zoneOn);
  }

  function updateMenuUI() {
    setText(el.menuBest, save.best);
    setText(el.menuDust, save.dust);
    setText(el.garageDust, save.dust);
    setText(el.hudBest, save.best);
    updateSoundUI();
  }
  function updateSoundUI() {
    document.querySelectorAll('.btn-sound').forEach((b) => {
      b.classList.toggle('is-muted', !save.sound);
      const lab = b.querySelector('.sound-label');
      if (lab) lab.textContent = save.sound ? 'Звук вкл' : 'Звук выкл';
    });
  }

  let toastTimeout = 0;
  function showToast(text, ms) {
    el.toast.textContent = text;
    el.toast.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.toast.classList.remove('show'), ms || 1900);
  }

  /* ------------------------------------------------------------------ *
   *  Экраны и переходы
   * ------------------------------------------------------------------ */
  function setScreen(name) {
    el.screenMenu.classList.toggle('hidden', name !== 'menu');
    el.screenGarage.classList.toggle('hidden', name !== 'garage');
    el.screenPause.classList.toggle('hidden', name !== 'pause');
    el.screenOver.classList.toggle('hidden', name !== 'over');
    if (name !== 'garage') {
      const g = el.screenGarage.querySelector('.modal');
      if (g) g.style.animation = '';
    }
    if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
  }

  function showMenu() {
    mode = 'menu';
    resetWorld();
    resetPlayer();
    resetRun();
    inputReset();
    cam.x = 0; cam.y = 0; cam.blend = 0; cam.targetBlend = 0; cam.shake = 0;
    el.hud.classList.remove('on');
    el.hurt.classList.remove('flash');
    el.hint.classList.remove('on');
    el.zoneToast.classList.remove('on');
    el.comboToast.classList.remove('show');
    SFX.setPaused(false);
    SFX.setMusicOn(true);
    updateMenuUI();
    setScreen('menu');
  }

  function startRun() {
    SFX.unlock();
    SFX.setMusicOn(true);
    SFX.setPaused(false);
    const wasChase = cam.blend > 0.5;
    resetWorld();
    resetPlayer();
    resetRun();
    inputReset();
    cam.x = 0; cam.y = 0; cam.shake = 0;
    cam.targetBlend = 1;
    cam.blend = wasChase ? 1 : 0;
    mode = 'playing';
    el.hud.classList.add('on');
    updateHeartsDOM();
    updateMenuUI();
    el.hurt.classList.remove('flash');
    el.combo.classList.remove('on');
    el.zoneToast.classList.remove('on');
    setScreen(null);
    SFX.start();
  }

  function pauseGame() {
    if (mode !== 'playing' || P.dead) return;
    mode = 'paused';
    inputReset();
    SFX.setPaused(true);
    SFX.ui();
    setScreen('pause');
  }
  function resumeGame() {
    if (mode !== 'paused') return;
    mode = 'playing';
    inputReset();
    SFX.setPaused(false);
    SFX.ui();
    setScreen(null);
  }

  function finalizeGameOver() {
    if (mode === 'over') return;
    mode = 'over';
    inputReset();
    run.overAt = performance.now();
    overAt = run.overAt;
    const isRecord = run.score > save.best;
    const isDistRecord = run.dist > save.bestDist;
    if (isRecord) {
      save.best = run.score;
      if (!run.liveRecord) SFX.record();
    }
    if (isDistRecord) save.bestDist = run.dist;
    save.dust += run.dust;
    save.runs = (save.runs || 0) + 1;
    saveGame();

    setText(el.overScore, run.score);
    setText(el.overDist, run.dist + ' м');
    setText(el.overStars, run.stars);
    setText(el.overCombo, '×' + run.bestMult);
    setText(el.overBest, save.best);
    setText(el.overDust, run.dust);
    el.overNewRecord.classList.toggle('show', isRecord);
    el.hud.classList.remove('on');
    el.hint.classList.remove('on');
    el.zoneToast.classList.remove('on');
    SFX.setPaused(false);
    updateMenuUI();
    setScreen('over');
  }

  function retryFromOver() {
    if (performance.now() - overAt < 350) return;
    SFX.ui();
    startRun();
  }

  function openGarage(from) {
    garageReturn = from;
    SFX.ui();
    renderSkinList();
    el.garageDust.textContent = String(save.dust);
    setScreen('garage');
  }
  function closeGarage() {
    SFX.ui();
    setScreen(garageReturn);
  }

  function renderSkinList() {
    const list = el.skinList;
    list.innerHTML = '';
    for (const s of SKIN_DEFS) {
      const owned = save.owned.includes(s.id);
      const selected = save.skin === s.id;
      const can = save.dust >= s.price;
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'skin' + (selected ? ' selected' : owned ? ' owned' : can ? '' : ' cant');
      btn.dataset.id = s.id;
      btn.setAttribute('aria-label', s.name + (selected ? ', выбран' : owned ? ', открыт' : ', цена ' + s.price + ' звёздной пыли'));
      const action = selected ? 'Выбран' : owned ? 'Выбрать' : `<svg class="ic"><use href="#i-star"></use></svg>${s.price}`;
      btn.innerHTML =
        `<span class="doll" style="--fur:${s.fur};--ear:${s.ear};--ink:${s.ink}"><i style="background:${s.ink};box-shadow:12px 0 0 ${s.ink}"></i></span>` +
        `<span class="skin-info"><b>${s.name}</b><small>${s.desc}</small></span>` +
        `<span class="skin-action">${action}</span>`;
      btn.addEventListener('click', () => onSkinClick(s.id));
      list.appendChild(btn);
    }
  }

  function onSkinClick(id) {
    const s = SKIN_BY_ID[id];
    if (!s) return;
    if (save.owned.includes(id)) {
      if (save.skin !== id) {
        save.skin = id; skin = s;
        saveGame(); updateMenuUI(); renderSkinList();
        SFX.ui();
      }
      return;
    }
    if (save.dust < s.price) {
      const card = el.skinList.querySelector('.skin[data-id="' + id + '"]');
      if (card) {
        card.classList.remove('denied'); void card.offsetWidth; card.classList.add('denied');
      }
      SFX.deny();
      showToast('Не хватает ' + (s.price - save.dust) + ' звёздной пыли');
      return;
    }
    save.dust -= s.price;
    save.owned.push(id);
    save.skin = id;
    skin = s;
    saveGame();
    SFX.buy();
    updateMenuUI();
    renderSkinList();
    showToast('Новый образ: ' + s.name);
  }

  function toggleSound() {
    SFX.unlock();
    save.sound = !save.sound;
    SFX.setEnabled(save.sound);
    SFX.setMusicOn(true);
    saveGame();
    updateSoundUI();
    if (save.sound) SFX.ui();
  }

  /* ------------------------------------------------------------------ *
   *  События
   * ------------------------------------------------------------------ */
  const ACTION_KEYS = { Space: 1, ArrowUp: 1, KeyW: 1 };

  function bindEvents() {
    el.btnPlay.addEventListener('click', () => { SFX.unlock(); SFX.setMusicOn(true); SFX.ui(); startRun(); });
    el.btnRetry.addEventListener('click', () => { SFX.unlock(); retryFromOver(); });
    el.btnResume.addEventListener('click', () => resumeGame());
    el.btnRestart.addEventListener('click', () => { SFX.unlock(); resumeGame(); startRun(); });
    el.btnPause.addEventListener('click', () => pauseGame());
    el.btnGarage.addEventListener('click', () => { SFX.unlock(); openGarage('menu'); });
    el.btnOverGarage.addEventListener('click', () => { SFX.unlock(); openGarage('over'); });
    el.btnGarageBack.addEventListener('click', () => closeGarage());
    el.btnOverMenu.addEventListener('click', () => { SFX.unlock(); SFX.ui(); showMenu(); });
    el.btnPauseMenu.addEventListener('click', () => { SFX.ui(); showMenu(); });
    el.btnSound.addEventListener('click', toggleSound);
    el.btnPauseSound.addEventListener('click', toggleSound);

    /* Выбор действия: удержание = прыжок */
    window.addEventListener('pointerdown', (e) => {
      SFX.unlock();
      if (e.pointerType === 'touch') setTouchUI(true);
      else if (e.pointerType === 'mouse') setTouchUI(false);
      if (mode !== 'playing') return;
      if (e.target && e.target.closest && e.target.closest('button, a, input, textarea, select')) return;
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      if (input.pointerId !== null || input.source === 'pointer') return;
      press('pointer', { pointerId: e.pointerId });
      if (mode === 'playing' && e.cancelable) e.preventDefault();
    }, { passive: false });

    const endPointer = (e) => {
      if (input.source === 'pointer' && (input.pointerId === e.pointerId || input.pointerId === null)) release('pointer');
    };
    window.addEventListener('pointerup', endPointer);
    window.addEventListener('pointercancel', endPointer);
    window.addEventListener('blur', () => { inputReset(); release(); if (mode === 'playing') pauseGame(); });
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) {
        if (mode === 'playing') pauseGame();
        SFX.setPaused(true);
      } else if (mode !== 'paused') {
        SFX.setPaused(false);
      }
    });

    window.addEventListener('keydown', (e) => {
      SFX.unlock();
      const tag = (e.target && e.target.tagName) || '';
      if (ACTION_KEYS[e.code]) {
        if (mode === 'playing') {
          e.preventDefault();
          if (e.repeat) return;
          if (input.source === 'key' || input.down) return;
          press('key', { code: e.code });
          return;
        }
        if (tag === 'BUTTON' || tag === 'INPUT') return;
        if (e.repeat) return;
        if (e.code === 'Space' && el.screenMenu && !el.screenMenu.classList.contains('hidden')) {
          e.preventDefault();
          SFX.ui();
          startRun();
          return;
        }
      }
      if (e.code === 'Escape' || e.code === 'KeyP') {
        if (mode === 'playing') { e.preventDefault(); pauseGame(); return; }
        if (mode === 'paused') { e.preventDefault(); resumeGame(); return; }
        if (!el.screenGarage.classList.contains('hidden')) { closeGarage(); return; }
      }
      if (e.code === 'Enter' && !e.repeat) {
        const garageOpen = !el.screenGarage.classList.contains('hidden');
        if (mode === 'menu' && !garageOpen && !el.screenMenu.classList.contains('hidden')) {
          e.preventDefault(); SFX.ui(); startRun(); return;
        }
        if (mode === 'over' && !garageOpen && !el.screenOver.classList.contains('hidden')) {
          e.preventDefault(); retryFromOver(); return;
        }
        if (mode === 'paused' && !garageOpen) {
          e.preventDefault(); resumeGame(); return;
        }
      }
    });
    window.addEventListener('keyup', (e) => {
      if (ACTION_KEYS[e.code] && input.source === 'key') release('key');
    });

    el.game.addEventListener('contextmenu', (e) => e.preventDefault());
    window.addEventListener('resize', () => { resize(); });
    window.addEventListener('orientationchange', () => { setTimeout(resize, 180); setTimeout(resize, 450); });
    if (window.visualViewport) window.visualViewport.addEventListener('resize', () => { resize(); });
    document.addEventListener('gesturestart', (e) => e.preventDefault());
    document.addEventListener('dblclick', (e) => e.preventDefault(), { passive: false });
  }

  function setTouchUI(on) {
    document.body.classList.toggle('touch', on);
    document.body.classList.toggle('desktop', !on);
  }
  function detectTouch() {
    const coarse = window.matchMedia && window.matchMedia('(pointer: coarse)').matches;
    const touch = ('ontouchstart' in window) || (navigator.maxTouchPoints > 0 && coarse);
    setTouchUI(!!touch);
  }

  /* ------------------------------------------------------------------ *
   *  Главный цикл
   * ------------------------------------------------------------------ */
  let lastFrame = 0;
  function adaptQuality(rawDt) {
    if (mode === 'paused' || document.hidden) return;
    quality.acc += rawDt;
    quality.frames++;
    if (quality.acc < 1.4) return;
    const avg = quality.acc / quality.frames;
    quality.acc = 0; quality.frames = 0;
    if (avg > 0.026) {
      quality.low++; quality.high = 0;
      if (quality.low >= 2 && quality.scale > quality.min) {
        quality.scale = Math.max(quality.min, quality.scale * 0.85);
        quality.low = 0;
        applyRenderSize();
      }
    } else if (avg < 0.0178) {
      quality.high++; quality.low = 0;
      if (quality.high >= 4 && quality.scale < 1) {
        quality.scale = Math.min(1, quality.scale * 1.08);
        quality.high = 0;
        applyRenderSize();
      }
    } else {
      quality.low = 0; quality.high = 0;
    }
  }

  function frame(now) {
    requestAnimationFrame(frame);
    if (!lastFrame) lastFrame = now;
    const rawDt = clamp((now - lastFrame) / 1000, 0.0005, 0.1);
    lastFrame = now;
    const dt = Math.min(rawDt, 0.05);

    advance(dt);

    updateCamera(mode === 'paused' ? 0 : dt);
    updateHud();
    render();
    drawFx();
    adaptQuality(rawDt);

    if (R.lost) {
      el.fatal.classList.remove('hidden');
      el.fatalText.textContent = '3D-контекст потерялся. Нажми кнопку ниже, чтобы перезапустить игру.';
      el.loading.classList.add('done');
    }

    if (!loadingHidden) {
      loadingHidden = true;
      setTimeout(() => el.loading.classList.add('done'), 60);
    }
  }

  /* Один шаг симуляции без отрисовки — им пользуется главный цикл и debug-API. */
  function advance(dt) {
    if (mode !== 'paused') {
      world.time += dt;
      animatePlatforms();
      updateVisualTimers(dt);
      updateParticles(dt);
      updateTexts(dt);
    }
    if (mode === 'playing') updatePlaying(dt);
    else if (mode === 'dying') updateDying(dt);
  }

  /* ------------------------------------------------------------------ *
   *  Старт
   * ------------------------------------------------------------------ */
  function init() {
    detectTouch();
    buildMeshes();
    buildSkyStars();
    resize();
    resetWorld();
    resetPlayer();
    resetRun();
    mode = 'menu';
    cam.x = 0; cam.y = 0; cam.blend = 0; cam.targetBlend = 0;
    SFX.enabled = save.sound;
    SFX.setEnabled(save.sound);
    updateHeartsDOM();
    updateMenuUI();
    renderSkinList();
    setScreen('menu');
    bindEvents();
    requestAnimationFrame(frame);
  }

  /* Небольшой отладочный API — помогает тестировать игру в браузере. */
  window.__lunya = {
    get mode() { return mode; },
    get state() {
      return {
        mode, x: P.x, y: P.y, vy: P.vy, onGround: P.onGround, airJumps: P.airJumps, health: P.health, shield: P.shield,
        invuln: P.invuln, dead: P.dead, score: run.score, dist: run.dist, bonus: run.bonus, dust: run.dust, stars: run.stars,
        chain: run.chain, mult: run.mult, bestMult: run.bestMult, speed: run.speed, zone: run.zone, skip: run.skip,
        best: save.best, bestDist: save.bestDist, dustTotal: save.dust, skin: save.skin, sound: save.sound,
        platforms: world.platforms.length, starsCount: world.stars.length, obstacles: world.obstacles.length, enemies: world.enemies.length,
        bg: world.bg.length, particles: world.particles.length, blend: cam.blend, time: run.time
      };
    },
    get P() { return P; },
    get run() { return run; },
    get world() { return world; },
    get cam() { return cam; },
    get save() { return save; },
    get input() { return input; },
    get quality() { return quality; },
    get view() { return view; },
    CFG, start: startRun, menu: showMenu, press, release, pause: pauseGame, resume: resumeGame,
    step: (dt, n) => {
      dt = dt || 1 / 60; n = n || 1;
      for (let i = 0; i < n; i++) advance(dt);
      updateCamera(dt);
      updateHud();
    },
    openGarage: () => openGarage('menu'), closeGarage,
    setSkin: (id) => { if (SKIN_BY_ID[id]) { if (!save.owned.includes(id)) save.owned.push(id); save.skin = id; skin = SKIN_BY_ID[id]; saveGame(); updateMenuUI(); renderSkinList(); } },
    giveDust: (n) => { save.dust = Math.max(0, save.dust + n); saveGame(); updateMenuUI(); renderSkinList(); },
    setSound: (on) => { if (save.sound !== !!on) toggleSound(); },
    resetSave: () => { save = loadSaveDefault(); skin = SKIN_BY_ID.lunya; saveGame(); updateMenuUI(); renderSkinList(); },
    resize
  };
  function loadSaveDefault() { const d = Object.assign({}, DEFAULT_SAVE, { owned: ['lunya'] }); return d; }

  init();
})();
