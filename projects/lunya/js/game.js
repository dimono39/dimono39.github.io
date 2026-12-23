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
  function haptic(pattern) {
    try {
      if (!navigator.vibrate || !touchSeen || save.reduceFx) return;
      navigator.vibrate(pattern);
    } catch (e) { /* вибрация не поддерживается */ }
  }

  /* ------------------------------------------------------------------ *
   *  DOM
   * ------------------------------------------------------------------ */
  const el = {
    app: $('app'), game: $('game'), fx: $('fx'), hurt: $('hurt'), hud: $('hud'), vignette: $('vignette'),
    hearts: $('hearts'), hudDust: $('hud-dust'), combo: $('combo'), comboX: $('combo-x'), comboFill: $('combo-fill'),
    hudScore: $('hud-score'), hudDist: $('hud-dist'), hudBest: $('hud-best'), btnPause: $('btn-pause'),
    hint: $('hint'), zoneToast: $('zone-toast'), zoneName: $('zone-name'), comboToast: $('combo-toast'),
    screenMenu: $('screen-menu'), menuBest: $('menu-best'), menuDust: $('menu-dust'), btnPlay: $('btn-play'),
    btnGarage: $('btn-garage'), btnSound: $('btn-sound'), btnWorlds: $('btn-worlds'),
    btnSettings: $('btn-settings'), btnInstall: $('btn-install'),
    menuWorld: $('menu-world'), menuWorldNote: $('menu-world-note'), menuDot: document.querySelector('#screen-menu .world-dot'),
    screenGarage: $('screen-garage'), btnGarageBack: $('btn-garage-back'), garageDust: $('garage-dust'), skinList: $('skin-list'),
    screenWorlds: $('screen-worlds'), btnWorldsBack: $('btn-worlds-back'), worldsDust: $('worlds-dust'), worldList: $('world-list'),
    screenSettings: $('screen-settings'), btnSettingsBack: $('btn-settings-back'), settingsList: $('settings-list'), btnFullscreen: $('btn-fullscreen'),
    screenPause: $('screen-pause'), btnResume: $('btn-resume'), btnRestart: $('btn-restart'), btnPauseSound: $('btn-pause-sound'), btnPauseMenu: $('btn-pause-menu'), btnPauseSettings: $('btn-pause-settings'),
    screenOver: $('screen-over'), overNewRecord: $('over-new-record'), overScore: $('over-score'), overDist: $('over-dist'),
    overStars: $('over-stars'), overCombo: $('over-combo'), overBest: $('over-best'), overDust: $('over-dust'),
    overKicker: $('over-kicker'), btnOverShare: $('btn-over-share'), btnCompleteShare: $('btn-complete-share'), btnCompleteMenu: $('btn-complete-menu'),
    btnRetry: $('btn-retry'), btnOverGarage: $('btn-over-garage'), btnOverMenu: $('btn-over-menu'),
    screenComplete: $('screen-complete'), completeNewRecord: $('complete-new-record'), completeTitle: $('complete-title'),
    completeScore: $('complete-score'), completeMedals: $('complete-medals'), completeNote: $('complete-note'),
    completeDist: $('complete-dist'), completeTime: $('complete-time'), completeStars: $('complete-stars'), completeBest: $('complete-best'),
    completeDust: $('complete-dust'), btnCompleteNext: $('btn-complete-next'), btnCompleteRetry: $('btn-complete-retry'), btnCompleteWorlds: $('btn-complete-worlds'),
    goalbar: $('goalbar'), goalFill: $('goalbar-fill'), power: $('power'), powerFill: $('power-fill'), powerTime: $('power-time'),
    zoneLabel: $('zone-label'), autoBadge: $('auto-badge'), routeMarker: $('route-marker'), routeDist: $('route-dist'),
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
  const LEVEL_IDS = ['meadows', 'moon', 'ocean', 'caves', 'sunset', 'aurora', 'garden', 'endless'];
  const GHOST_DT = 0.0625;       // 16 Гц — частота записи призрака
  const GHOST_MAX = 3600;        // максимум сэмплов на один мир
  const prefersReduced = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  const DEFAULT_SAVE = {
    best: 0, bestDist: 0, dust: 0, owned: ['lunya'], skin: 'lunya', sound: true, music: true, runs: 0,
    selectedLevel: 'meadows', levels: {}, ghosts: {}, ghostOn: true, autoJump: false, reduceFx: prefersReduced
  };
  let save = loadSave();

  function loadSave() {
    const d = Object.assign({}, DEFAULT_SAVE, { owned: ['lunya'], levels: {}, ghosts: {} });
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
      d.music = obj.music !== false;
      d.ghostOn = obj.ghostOn !== false;
      d.autoJump = obj.autoJump === true;
      d.reduceFx = typeof obj.reduceFx === 'boolean' ? obj.reduceFx : prefersReduced;
      if (Array.isArray(obj.owned)) {
        d.owned = Array.from(new Set(obj.owned.filter((id) => typeof id === 'string')));
      }
      if (!d.owned.includes('lunya')) d.owned.push('lunya');
      d.skin = (typeof obj.skin === 'string' && d.owned.includes(obj.skin)) ? obj.skin : 'lunya';
      d.selectedLevel = (typeof obj.selectedLevel === 'string' && LEVEL_IDS.includes(obj.selectedLevel)) ? obj.selectedLevel : 'meadows';
      if (obj.levels && typeof obj.levels === 'object') {
        for (const id of LEVEL_IDS) {
          const src = obj.levels[id];
          if (!src || typeof src !== 'object') continue;
          d.levels[id] = {
            done: !!src.done,
            best: Math.max(0, Number(src.best) || 0),
            stars: Math.max(0, Number(src.stars) || 0),
            time: Math.max(0, Number(src.time) || 0),
            medals: clamp(Math.floor(Number(src.medals) || 0), 0, 3),
            timeBonus: !!src.timeBonus
          };
        }
      }
      if (obj.ghosts && typeof obj.ghosts === 'object') {
        for (const id of LEVEL_IDS) {
          const g = obj.ghosts[id];
          if (!g || !Array.isArray(g.samples)) continue;
          const arr = [];
          const lim = Math.min(g.samples.length, GHOST_MAX * 2);
          for (let i = 0; i < lim; i++) {
            const v = Number(g.samples[i]);
            if (!Number.isFinite(v)) break;
            arr.push(Math.round(v * 100) / 100);
          }
          if (arr.length >= 4) d.ghosts[id] = { score: Math.max(0, Number(g.score) || 0), samples: arr };
        }
      }
    } catch (e) { /* приватный режим или повреждённые данные — играем с нуля */ }
    return d;
  }
  function saveGame() {
    try { localStorage.setItem(SAVE_KEY, JSON.stringify(save)); } catch (e) { /* ignore */ }
  }
  function freshSave() {
    return Object.assign({}, DEFAULT_SAVE, { owned: ['lunya'], levels: {}, ghosts: {} });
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
    jumpCut: 0.5, cutMin: 3.6, maxFall: 25,
    halfW: 0.34, heroCenter: 0.7, heroHeight: 1.05,
    starR: 0.92, pickupR: 1.02, powerR: 1.7,
    fallDrop: 5.7, biomeLen: 330, trans: 24,
    startX0: -8, startX1: 13, depth: 2.6
  };
  const BASE_PHYS = {
    gravity: CFG.gravity, holdGravity: CFG.holdGravity, jumpVel: CFG.jumpVel, jumpHold: CFG.jumpHold,
    airJumpVel: CFG.airJumpVel, airJumpHold: CFG.airJumpHold,
    jumpCut: CFG.jumpCut, cutMin: CFG.cutMin, maxFall: CFG.maxFall
  };
  const POWER_TIME = 6.0;      // длительность неуязвимости, сек
  const LEVEL_CLEAR_BONUS = 20; // пыль за первое прохождение уровня
  const MEDAL_BONUS = 10;       // пыль за каждую новую медаль
  const TIME_BONUS = 15;        // пыль за испытание на время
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
      name: 'Ледяное сияние',
      skyTop: '#031122', skyBottom: '#0b4a65', horizon: '#8fffe6', fog: '#0c344b', sun: '#e0fff6', light: '#c9fff2', ambient: '#3c6b86',
      rim: '#8fffdc', top: '#c8f7ec', edge: '#9afff0', side: '#3b6c8b', rock: '#203c59',
      canopy: '#8ffbe0', trunk: '#2c5470', crystal: '#c8f2ff', accent: '#b6a8ff',
      planetA: '#a3ffe2', planetB: '#5bb8ff', ring: '#e7fff7', nebula: '#7dffd0', aurora: 1.0, sunSize: 0.04
    }),
    makeBiome({
      name: 'Космический сад',
      skyTop: '#070318', skyBottom: '#3f1565', horizon: '#ff9ce5', fog: '#2a1650', sun: '#ffd7f7', light: '#ffe2fa', ambient: '#7d67ba',
      rim: '#ffa8ea', top: '#c58fff', edge: '#ffd66b', side: '#4a2c83', rock: '#2a1c58',
      canopy: '#ffd66b', trunk: '#5a378c', crystal: '#ffb6f0', accent: '#7ff2c7',
      planetA: '#ffc36b', planetB: '#7b6bff', ring: '#ffe6a6', nebula: '#ff7ad1', aurora: 0.08, sunSize: 0.055
    }),
    makeBiome({
      name: 'Глубина-7',
      skyTop: '#021a33', skyBottom: '#0a5570', horizon: '#7ef4ff', fog: '#08394f', sun: '#d7fbff', light: '#bff4ff', ambient: '#3e7f96',
      rim: '#74ffe0', top: '#f26d4a', edge: '#a9f8ff', side: '#1d4f66', rock: '#172c4c',
      canopy: '#ff7fa8', trunk: '#3a6f83', crystal: '#93f2ff', accent: '#ffe27a',
      planetA: '#ffd38a', planetB: '#ff88c9', ring: '#d6fbff', nebula: '#4fd8ff', aurora: 0.35, sunSize: 0.045
    })
  ];
  function mixEnv(a, b, t) {
    const o = { name: b.name, aurora: lerp(a.aurora, b.aurora, t), sunSize: lerp(a.sunSize, b.sunSize, t) };
    for (const k of ENV_COLOR_KEYS) o[k] = mixRgb(a[k], b[k], t);
    return o;
  }
  const MOON_ENV = makeBiome({
    name: 'Луна-9',
    skyTop: '#02030d', skyBottom: '#16274c', horizon: '#9fd8ff', fog: '#131c35', sun: '#eef7ff', light: '#dbe9ff', ambient: '#5c6c9e',
    rim: '#8ed2ff', top: '#b8c5e4', edge: '#75e6ff', side: '#3a4664', rock: '#1c2137',
    canopy: '#a9c8ff', trunk: '#4b5878', crystal: '#8ce8ff', accent: '#ffd66b',
    planetA: '#5fa8ff', planetB: '#7fe3c0', ring: '#d6e8ff', nebula: '#5d7dff', aurora: 0.05, sunSize: 0.032
  });
  const OCEAN_ENV = BIOMES[5];
  let activeLevel = null;
  /* Плавный переход между биомами: окно 2*trans вокруг каждой границы. */
  function cycleEnvAt(x) {
    x = Math.max(0, x);
    const L = CFG.biomeLen, T = CFG.trans, N = BIOMES.length;
    const i = Math.floor(x / L), local = x - i * L;
    const cur = BIOMES[i % N], next = BIOMES[(i + 1) % N], prev = BIOMES[(i - 1 + N) % N];
    if (i > 0 && local < T) return mixEnv(prev, cur, 0.5 + local / (2 * T));
    if (local > L - T) return mixEnv(cur, next, (local - (L - T)) / (2 * T));
    return cur;
  }
  /* В обычном уровне среда постоянная, в «Бесконечности» — биомы сменяют друг друга. */
  function envAt(x) {
    if (activeLevel && !activeLevel.cycle) return activeLevel.env;
    return cycleEnvAt(x);
  }
  function zoneName(index) { return BIOMES[((index % BIOMES.length) + BIOMES.length) % BIOMES.length].name; }
  const BIOME_THEMES = ['meadow', 'cave', 'sunset', 'ice', 'garden', 'ocean'];
  function themeForBiomeIndex(index) { return BIOME_THEMES[((index % BIOME_THEMES.length) + BIOME_THEMES.length) % BIOME_THEMES.length]; }
  function themeAtX(x) {
    if (activeLevel && !activeLevel.cycle) return activeLevel.theme || 'meadow';
    return themeForBiomeIndex(Math.floor(Math.max(0, x) / CFG.biomeLen));
  }

  /* ------------------------------------------------------------------ *
   *  Миры (уровни)
   * ------------------------------------------------------------------ */
  const LEVELS = [
    {
      id: 'meadows', name: 'Лунные луга', short: 'Тёплый старт: розовые закаты и первые рекорды',
      env: BIOMES[0], target: 200, timePar: 27, gravityScale: 1, gapMul: 1, lenMul: 1,
      movingChance: 0.14, crumbleChance: 0.12, obstacleChance: 0.33, enemyChance: 0.14, noRing: false, theme: 'meadow'
    },
    {
      id: 'moon', name: 'Луна-9', short: 'Гравитация 0.72g: прыгай выше и лети дольше',
      env: MOON_ENV, target: 240, timePar: 33, gravityScale: 0.72, gapMul: 1.08, lenMul: 1.04,
      movingChance: 0.14, crumbleChance: 0.10, obstacleChance: 0.34, enemyChance: 0.14, noRing: true, theme: 'moon'
    },
    {
      id: 'ocean', name: 'Глубина-7', short: 'Подводный мир: низкая гравитация, пузыри и кораллы',
      env: OCEAN_ENV, target: 300, timePar: 44, gravityScale: 0.80, maxFall: 13, gapMul: 1.06, lenMul: 1.04,
      movingChance: 0.14, crumbleChance: 0.10, obstacleChance: 0.34, enemyChance: 0.14, noRing: false, theme: 'ocean'
    },
    {
      id: 'caves', name: 'Кристальные пещеры', short: 'Шипы, движущиеся острова и сияющие кристаллы',
      env: BIOMES[1], target: 280, timePar: 37, gravityScale: 1, gapMul: 1.02, lenMul: 1,
      movingChance: 0.22, crumbleChance: 0.20, obstacleChance: 0.42, enemyChance: 0.18, noRing: false, theme: 'cave'
    },
    {
      id: 'sunset', name: 'Закатный океан', short: 'Быстрый закат и длинные пропасти',
      env: BIOMES[2], target: 320, timePar: 42, gravityScale: 0.93, gapMul: 1.05, lenMul: 1.02,
      movingChance: 0.16, crumbleChance: 0.14, obstacleChance: 0.37, enemyChance: 0.17, noRing: false, theme: 'sunset'
    },
    {
      id: 'aurora', name: 'Ледяное сияние', short: 'Скользкий лёд: прыжки длиннее и плавнее',
      env: BIOMES[3], target: 360, timePar: 49, gravityScale: 0.90, gapMul: 1.04, lenMul: 1.03,
      jumpCut: 0.68, cutMin: 4.0, movingChance: 0.16, crumbleChance: 0.16, obstacleChance: 0.38, enemyChance: 0.18, noRing: false, theme: 'ice'
    },
    {
      id: 'garden', name: 'Космический сад', short: 'Финальное испытание среди золотых деревьев',
      env: BIOMES[4], target: 420, timePar: 55, gravityScale: 1, gapMul: 1.05, lenMul: 1.02,
      movingChance: 0.18, crumbleChance: 0.18, obstacleChance: 0.44, enemyChance: 0.20, noRing: false, theme: 'garden'
    },
    {
      id: 'endless', name: 'Бесконечность', short: 'Все миры по кругу. Сколько продержишься?',
      env: BIOMES[0], target: 0, timePar: 0, gravityScale: 1, gapMul: 1, lenMul: 1,
      movingChance: 0.14, crumbleChance: 0.14, obstacleChance: 0.38, enemyChance: 0.16, noRing: false, cycle: true, theme: 'cycle'
    }
  ];
  const LEVEL_BY_ID = {};
  LEVELS.forEach((lv, i) => {
    lv.number = i + 1;
    lv.cycle = !!lv.cycle;
    lv.medals = true;
    lv.nextId = (i + 1 < LEVELS.length) ? LEVELS[i + 1].id : null;
    LEVEL_BY_ID[lv.id] = lv;
  });
  function gravityText(scale) {
    return 'гравитация ' + (Math.abs(scale - 1) < 0.001 ? '1.0' : scale.toFixed(2).replace(/0$/, '')) + 'g';
  }
  function getSelectedLevel() { return LEVEL_BY_ID[save.selectedLevel] || LEVELS[0]; }
  function applyLevelPhysics(lv) {
    const gs = lv && lv.gravityScale ? lv.gravityScale : 1;
    const root = Math.sqrt(gs);
    CFG.gravity = BASE_PHYS.gravity * gs;
    CFG.holdGravity = BASE_PHYS.holdGravity * gs;
    CFG.jumpVel = BASE_PHYS.jumpVel * root;
    CFG.airJumpVel = BASE_PHYS.airJumpVel * root;
    CFG.jumpHold = BASE_PHYS.jumpHold / root;
    CFG.airJumpHold = BASE_PHYS.airJumpHold / root;
    CFG.jumpCut = (lv && lv.jumpCut !== undefined) ? lv.jumpCut : BASE_PHYS.jumpCut;
    CFG.cutMin = (lv && lv.cutMin !== undefined) ? lv.cutMin : BASE_PHYS.cutMin;
    CFG.maxFall = (lv && lv.maxFall !== undefined) ? lv.maxFall : BASE_PHYS.maxFall;
  }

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
    /* Стрелка-шеврон на дорожке: указывает направление бега */
    const cg2 = new Geo();
    const chArm = GL.geoBox(0.56, 0.05, 0.1, GL.WHITE, 0.45);
    GL.appendGeo(cg2, chArm, M4.compose(0.02, 0.02, 0.11, 0, 0.4, 0, 1, 1, 1));
    GL.appendGeo(cg2, chArm, M4.compose(0.02, 0.02, -0.11, 0, -0.4, 0, 1, 1, 1));
    MESH.chevron = R.createMesh(cg2);
    /* Светящаяся точка для бортовых огней */
    MESH.dot = R.createMesh(GL.geoSphere(0.5, GL.WHITE, 0.85, 8, 6));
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
  let mode = 'menu'; // menu | playing | paused | dying | over | complete
  const world = {
    time: 0,
    platforms: [], stars: [], pickups: [], obstacles: [], enemies: [], bg: [], particles: [], texts: [],
    gen: { nextX: CFG.startX1, lastX1: CFG.startX1, lastY: 0, count: 0, lastHeartX: -9999, lastShieldX: -9999, lastPowerX: -9999, powerSpawned: false },
    bgCursor: -35, goal: null
  };
  const P = {
    x: 0, y: 0, vy: 0, onGround: true, ground: null, airJumps: 1, hold: 0, holding: false,
    squash: 0, runPhase: 0, safeY: 0, invuln: 0, shield: 0, power: 0, health: 3,
    dead: false, deathRot: 0, spinT: 0, blinkT: 2.2, blink: 0, trailAcc: 0
  };
  const run = {
    time: 0, dist: 0, score: 0, bonus: 0, stars: 0, dust: 0, chain: 0, mult: 1, bestMult: 1, speed: CFG.speedStart,
    skip: 0, zone: 0, zoneUntil: -1, liveRecord: false, recordPlayed: false, deathT: 0, overAt: 0,
    levelId: 'meadows', completeAt: 0, completeNextId: null, completeReward: 0, completeMedals: 0,
    ghostSamples: [], ghostAcc: 0, ghostX: 0, ghostY: 0, ghostVisible: false, ghostTimeBonus: false
  };
  const input = { down: false, source: null, pointerId: null, keyCode: null };
  const auto = { plan: null, phase: 0, phaseT: 0, start: 0 };
  const padPrev = { a: false, start: false, b: false };

  const cam = {
    x: 0, y: 0, blend: 0, targetBlend: 0, eye: [0, 0, 0], target: [0, 0, 0], fov: 0.8,
    proj: M4.identity(), view: M4.identity(), vp: M4.identity(), shift: [0, 0],
    right: [1, 0, 0], up: [0, 1, 0], forward: [1, 0, 0], shake: 0
  };

  let loadingHidden = false;
  let touchSeen = false; // вибрация — только после первого касания экрана
  let garageReturn = 'menu';
  let worldsReturn = 'menu';
  let settingsReturn = 'menu';
  let completeAt = 0;
  let toastTimer = 0;
  let overAt = 0;
  let deferredInstallPrompt = null;
  let currentTheme = '';
  let currentBtnStyle = 0;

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
    if (save.reduceFx) n = Math.max(1, Math.ceil(n * 0.35));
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
    const powered = P.power > 0;
    const interval = (P.onGround ? 0.045 : 0.028) * (powered ? 0.55 : 1) * (save.reduceFx ? 2.4 : 1);
    if (P.trailAcc < interval) return;
    P.trailAcc = 0;
    const tr = powered ? [1.0, 0.84, 0.42] : skin.C.trail;
    const strong = (P.onGround ? 0.55 : 0.95) * (powered ? 1.15 : 1);
    const c = mixRgb(tr, [1, 1, 1], rnd() * 0.35);
    const l = 0.22 + rnd() * 0.18;
    addParticle({
      x: P.x - 0.24 - rnd() * 0.16, y: P.y + 0.52 + rnd() * 0.4, z: (rnd() - 0.5) * 0.35,
      vx: -1.0 - rnd() * 1.4, vy: 0.15 + rnd() * 0.5, vz: (rnd() - 0.5) * 0.5,
      life: l, maxLife: l, size: (0.17 + rnd() * 0.16) * (powered ? 1.25 : 1),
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
      /* Дальние декорации чуть уходят в туман — так трасса и герой читаются лучше. */
      prop.parts.push({ mesh, tint: mixRgb(tint, env.fog, 0.2), x: x0, y: y0, z: z0, rx: rx || 0, ry: ry || 0, rz: rz || 0, sx, sy, sz });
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
    } else if (kind === 'station') {
      /* Маленькая орбитальная станция на фоне */
      add(MESH.rock, env.rock, 0, -0.25 * scale, 0, 0.2, rnd() * TAU, 0.1, 0.62 * scale, 0.5 * scale, 0.62 * scale);
      add(MESH.torus, env.side, 0, 0.3 * scale, 0, Math.PI / 2, rnd() * TAU, 0.25, 2.7 * scale, 2.7 * scale, 2.7 * scale);
      add(MESH.sphereLow, env.crystal, 0, 0.3 * scale, 0, 0, 0, 0, 0.46 * scale, 0.46 * scale, 0.46 * scale);
      add(MESH.box, env.crystal, 1.1 * scale, 0.3 * scale, 0, 0, 0.35, 0.32, 1.3 * scale, 0.07 * scale, 0.46 * scale);
      add(MESH.box, env.side, -1.1 * scale, 0.3 * scale, 0, 0, -0.35, -0.32, 1.3 * scale, 0.07 * scale, 0.46 * scale);
      add(MESH.cylLow, env.trunk, 0, 0.45 * scale, 0, 0, 0, 0.2, 0.11 * scale, 0.85 * scale, 0.11 * scale);
      addPropGlow(prop, 0, 0.3 * scale, 0, 2.3 * scale, env.crystal, 0.28);
      addPropGlow(prop, 0.32 * scale, 1.28 * scale, 0, 1.4 * scale, env.accent, 0.32);
    }
    return prop;
  }

  function genBgProp() {
    const x = world.bgCursor + (rnd() * 4 - 2);
    const theme = activeLevel && activeLevel.cycle ? themeForBiomeIndex(Math.floor(Math.max(0, x) / CFG.biomeLen)) : (activeLevel ? activeLevel.theme : 'meadow');
    const r = rnd();
    let kind, z, y, scale;
    const stationChance = (theme === 'moon' || theme === 'garden' || theme === 'sunset') ? 0.14 : 0.06;
    if (r < 0.62) {
      const q = rnd();
      kind = q < 0.07 ? 'arch' : q < 0.07 + stationChance ? 'station' : q < 0.40 ? 'spire' : q < 0.61 ? 'asteroid' : 'island';
      if (kind === 'station') {
        z = -18 - rnd() * 22; y = 7 + rnd() * 10; scale = 0.65 + rnd() * 0.75;
      } else {
        z = -5.5 - rnd() * 17; y = -1.8 + rnd() * 8.2;
        scale = (kind === 'arch' ? 0.45 + rnd() * 0.25 : 0.85 + rnd() * 1.25);
      }
    } else if (r < 0.77) {
      /* Правая сторона: дальше и ниже, чтобы не путалась с трассой */
      kind = rnd() < 0.36 ? 'asteroid' : (rnd() < 0.16 ? 'spire' : 'island');
      z = 16 + rnd() * 16; y = -2.8 + rnd() * 5.2; scale = 0.75 + rnd() * 1.05;
    } else if (r < 0.92) {
      kind = rnd() < 0.5 ? 'island' : 'spire';
      z = -25 - rnd() * 26; y = -2 + rnd() * 17; scale = 1.7 + rnd() * 1.7;
    } else {
      kind = 'asteroid'; z = -10 - rnd() * 14; y = 9 + rnd() * 6; scale = 0.5 + rnd() * 0.55;
    }
    if (x > -6 && x < 3) { z = Math.min(z, -9 - rnd() * 4); y = Math.max(y, 0.5); }
    const prop = makeBgProp(x, kind, z, y, scale);
    world.bg.push(prop);
    /* Небольшой спутник-астероид рядом — больше глубины и деталей */
    if (rnd() < 0.42 && kind !== 'arch') {
      let mz = z + (rnd() < 0.5 ? -1 : 1) * (1.8 + rnd() * 3.4);
      if (mz > -4.7 && mz < 12.8) mz = -5.5 - rnd() * 3;
      const my = y + (rnd() - 0.5) * 3.2;
      const micro = makeBgProp(x + (rnd() - 0.5) * 4.5, rnd() < 0.65 ? 'asteroid' : 'spire', mz, my, 0.22 + rnd() * 0.34);
      micro.isMicro = true;
      micro.bobAmp *= 1.8; micro.bobSpeed *= 1.5;
      world.bg.push(micro);
    }
    world.bgCursor += 4.4 + rnd() * 5.6;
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

  /* Стрелки-шевроны, бортовые огни и свисающие кристаллы: трасса читается с первого взгляда. */
  function addRouteGuidance(p) {
    const env = p.env;
    if (p.kind === 'crumble') return;
    const start = p.kind === 'start';
    const n = (start || p.len > 8.5) ? 4 : 2;
    if (p.len >= 3.2) {
      for (let i = 0; i < n; i++) {
        const ox = -p.len * 0.27 + i * (p.len * 0.54 / (n - 1));
        const sc = start ? 1.08 : 0.86;
        pushDecor(p, {
          mesh: MESH.chevron, tint: i === 0 ? env.accent : env.edge, ox, oy: 0.024, oz: 0, rx: 0, ry: 0, rz: 0,
          sx: sc, sy: 1, sz: sc, glowY: -1, glowSize: 0, glowColor: env.edge, glowAlpha: 0
        });
      }
    }
    for (let i = 0; i < 3; i++) {
      const ox = -p.len * 0.34 + i * p.len * 0.34;
      const col = i === 1 ? env.accent : env.edge;
      pushDecor(p, {
        mesh: MESH.dot, tint: col, ox, oy: 0.05, oz: 1.16, rx: 0, ry: 0, rz: 0,
        sx: 0.17, sy: 0.17, sz: 0.17, glowY: 0.06, glowSize: 0.75, glowColor: col, glowAlpha: 0.34
      });
    }
    if (!start) {
      const hc = 1 + (rnd() < 0.55 ? 1 : 0);
      for (let i = 0; i < hc; i++) {
        const ox = -p.len * 0.3 + rnd() * p.len * 0.6;
        const sc = 0.18 + rnd() * 0.12;
        const col = rnd() < 0.5 ? env.crystal : env.accent;
        pushDecor(p, {
          mesh: MESH.crystal, tint: col, ox, oy: -0.42, oz: 0.25 + rnd() * 0.45,
          rx: Math.PI, ry: rnd() * TAU, rz: 0, sx: sc, sy: sc * (1.6 + rnd() * 0.8), sz: sc,
          glowY: -0.42 - sc * 1.3, glowSize: 0.75, glowColor: col, glowAlpha: 0.22
        });
      }
    }
  }

  /* Стартовый лагерь: телескоп, ящики, указатель и гирлянда. */
  function addCampDecor(p, env) {
    const back = -1.02;
    /* Телескоп */
    const tx = -4.75, tz = -1.0;
    pushDecor(p, { mesh: MESH.cylLow, tint: env.trunk, ox: tx - 0.16, oy: 0, oz: tz - 0.06, rx: 0, ry: 0, rz: 0.28, sx: 0.055, sy: 0.8, sz: 0.055, glowY: -1, glowSize: 0, glowColor: env.rock, glowAlpha: 0 });
    pushDecor(p, { mesh: MESH.cylLow, tint: env.trunk, ox: tx + 0.16, oy: 0, oz: tz - 0.06, rx: 0, ry: 0, rz: -0.28, sx: 0.055, sy: 0.8, sz: 0.055, glowY: -1, glowSize: 0, glowColor: env.rock, glowAlpha: 0 });
    pushDecor(p, { mesh: MESH.cylLow, tint: env.trunk, ox: tx, oy: 0, oz: tz + 0.12, rx: -0.24, ry: 0, rz: 0, sx: 0.055, sy: 0.8, sz: 0.055, glowY: -1, glowSize: 0, glowColor: env.rock, glowAlpha: 0 });
    pushDecor(p, { mesh: MESH.sphereLow, tint: env.crystal, ox: tx + 0.05, oy: 0.9, oz: tz, rx: 0, ry: 0.15, rz: -0.42, sx: 0.4, sy: 0.125, sz: 0.125, glowY: -1, glowSize: 0, glowColor: env.crystal, glowAlpha: 0 });
    pushDecor(p, { mesh: MESH.cylLow, tint: env.side, ox: tx - 0.32, oy: 1.03, oz: tz, rx: 0, ry: 0.15, rz: 0.85, sx: 0.11, sy: 0.22, sz: 0.11, glowY: -1, glowSize: 0, glowColor: env.side, glowAlpha: 0 });
    pushDecor(p, { mesh: MESH.dot, tint: env.accent, ox: tx + 0.29, oy: 1.04, oz: tz, rx: 0, ry: 0, rz: 0, sx: 0.11, sy: 0.11, sz: 0.11, glowY: 1.05, glowSize: 0.65, glowColor: env.accent, glowAlpha: 0.5 });
    /* Ящики */
    pushDecor(p, { mesh: MESH.box, tint: env.trunk, ox: 2.0, oy: 0.21, oz: back, rx: 0, ry: 0.22, rz: 0, sx: 0.42, sy: 0.42, sz: 0.42, glowY: -1, glowSize: 0, glowColor: env.trunk, glowAlpha: 0 });
    pushDecor(p, { mesh: MESH.box, tint: mixRgb(env.trunk, env.edge, 0.25), ox: 2.0, oy: 0.51, oz: back - 0.02, rx: 0, ry: -0.18, rz: 0, sx: 0.28, sy: 0.24, sz: 0.28, glowY: -1, glowSize: 0, glowColor: env.trunk, glowAlpha: 0 });
    pushDecor(p, { mesh: MESH.box, tint: env.side, ox: 2.5, oy: 0.17, oz: back + 0.04, rx: 0, ry: -0.3, rz: 0, sx: 0.34, sy: 0.34, sz: 0.34, glowY: -1, glowSize: 0, glowColor: env.trunk, glowAlpha: 0 });
    /* Указатель «туда» */
    pushDecor(p, { mesh: MESH.cylLow, tint: env.trunk, ox: 4.8, oy: 0, oz: back, rx: 0, ry: 0, rz: 0, sx: 0.08, sy: 1.55, sz: 0.08, glowY: -1, glowSize: 0, glowColor: env.trunk, glowAlpha: 0 });
    pushDecor(p, { mesh: MESH.chevron, tint: env.accent, ox: 4.9, oy: 1.27, oz: back, rx: -Math.PI / 2, ry: 0, rz: 0, sx: 1.05, sy: 1.05, sz: 1.05, glowY: 1.27, glowSize: 0.9, glowColor: env.accent, glowAlpha: 0.28 });
    pushDecor(p, { mesh: MESH.dot, tint: env.accent, ox: 4.6, oy: 1.5, oz: back, rx: 0, ry: 0, rz: 0, sx: 0.12, sy: 0.12, sz: 0.12, glowY: 1.52, glowSize: 0.55, glowColor: env.accent, glowAlpha: 0.4 });
    /* Гирлянда на двух столбиках */
    const gp1 = 6.1, gp2 = 8.0;
    for (const gx of [gp1, gp2]) {
      pushDecor(p, { mesh: MESH.cylLow, tint: env.trunk, ox: gx, oy: 0, oz: back, rx: 0, ry: 0, rz: 0, sx: 0.065, sy: 1.08, sz: 0.065, glowY: -1, glowSize: 0, glowColor: env.trunk, glowAlpha: 0 });
    }
    for (let i = 1; i <= 4; i++) {
      const wx = gp1 + (gp2 - gp1) * i / 5;
      const wy = 1.02 - Math.sin(Math.PI * i / 5) * 0.2;
      pushDecor(p, { mesh: MESH.dot, tint: i % 2 ? env.accent : env.crystal, ox: wx, oy: wy, oz: back, rx: 0, ry: 0, rz: 0, sx: 0.11, sy: 0.11, sz: 0.11, glowY: wy + 0.02, glowSize: 0.5, glowColor: i % 2 ? env.accent : env.crystal, glowAlpha: 0.45 });
    }
  }

  function makePlatformDecor(p) {
    p.decor = [];
    const env = p.env;
    if (p.kind === 'start') {
      const dc = env;
      const back = -1.04;
      makeCrystalDecor(p, dc, -5.7, back, 0.5, dc.crystal);
      makeLampDecor(p, dc, -3.55, back, 0.58);
      makeCrystalDecor(p, dc, -1.45, back, 0.32, dc.accent);
      makeCrystalDecor(p, dc, 3.25, back, 0.3, dc.crystal);
      makeLampDecor(p, dc, 8.9, back, 0.5);
      makeCrystalDecor(p, dc, 9.9, back, 0.34, dc.crystal);
      makeCrystalDecor(p, dc, 3.6, 0.98, 0.28, dc.crystal);
      makeCrystalDecor(p, dc, -5.0, 0.98, 0.26, dc.accent);
      addCampDecor(p, dc);
      addRouteGuidance(p);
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
    addRouteGuidance(p);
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
    const lv = activeLevel || LEVEL_BY_ID.endless;
    const d = g.nextX;
    const prevX1 = g.lastX1, prevY = g.lastY;
    const diff = clamp((d - 40) / 1400, 0, 1);
    const gapMul = lv.gapMul || 1, lenMul = lv.lenMul || 1;
    let gap = (2.0 + rnd() * (0.9 + diff * 1.1)) * gapMul;
    if (d < 32) gap = (1.9 + rnd() * 0.7) * gapMul;
    let len = (5.0 + rnd() * 2.8 - diff * 0.5) * lenMul;
    len = Math.max(len, 4.3 * lenMul);
    if (rnd() < 0.14) len += (1.4 + rnd() * 1.4) * lenMul;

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
    const movingChance = lv.movingChance === undefined ? 0.14 : lv.movingChance;
    const crumbleChance = lv.crumbleChance === undefined ? 0.14 : lv.crumbleChance;
    if (d > 230 && rnd() < crumbleChance) kind = 'crumble';
    else if (d > 135 && rnd() < movingChance) kind = 'moving';
    const moveAmp = kind === 'moving' ? 0.45 + rnd() * 0.55 : 0;
    const moveSpeed = kind === 'moving' ? 1.25 + rnd() * 0.8 : 0;
    const phase = rnd() * TAU;

    const x0 = g.nextX + gap, x1 = x0 + len;
    /* Платформа, на которой стоит финишные врата, всегда обычная и без препятствий. */
    let finishHere = false;
    if (world.goal && !world.goal.platform && x1 >= world.goal.x - 0.01) {
      finishHere = true;
      kind = 'normal';
      if (world.goal.x < x0 + 1.0) world.goal.x = x0 + 1.0;
    }
    const p = makePlatform(x0, x1, y, kind, { moveAmp, moveSpeed, phase });
    world.platforms.push(p);
    if (finishHere) { world.goal.platform = p; world.goal.y = y; }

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
    if (kind === 'normal' && d > 55 && !finishHere) {
      const r = rnd();
      const obstacleChance = lv.obstacleChance === undefined ? 0.38 : lv.obstacleChance;
      const enemyChance = d > 120 ? (lv.enemyChance === undefined ? 0.16 : lv.enemyChance) : 0;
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

    if (!special && kind === 'normal' && !finishHere) {
      /* Первый бонус неуязвимости гарантированно встречается до ~100 м,
         дальше — с шансом примерно раз в 160–300 м. */
      if ((!g.powerSpawned && d > 85 && len >= 4.5) ||
          (d > 140 && d - g.lastPowerX > 160 && rnd() < 0.38)) {
        addPickup('power', x0 + len * 0.5, y + 1.62, p, envAt(x0 + len * 0.5));
        g.lastPowerX = d; g.powerSpawned = true; special = 'power';
      } else if (d > 150 && d - g.lastShieldX > 155 && rnd() < 0.44) {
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
    world.goal = (activeLevel && activeLevel.target > 0) ? { x: activeLevel.target, y: 0, platform: null } : null;
    world.gen = { nextX: CFG.startX1, lastX1: CFG.startX1, lastY: 0, count: 0, lastHeartX: -9999, lastShieldX: -9999, lastPowerX: -9999, powerSpawned: false };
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
    P.invuln = 0; P.shield = 0; P.power = 0; P.health = 3; P.dead = false; P.deathRot = 0; P.spinT = 0;
    P.blinkT = 2 + rnd() * 2; P.blink = 0; P.trailAcc = 0;
  }
  function resetRun() {
    run.time = 0; run.dist = 0; run.score = 0; run.bonus = 0; run.stars = 0; run.dust = 0;
    run.chain = 0; run.mult = 1; run.bestMult = 1; run.speed = CFG.speedStart; run.skip = 0;
    run.zone = (activeLevel && activeLevel.cycle) ? 0 : -1; run.zoneUntil = -1;
    run.liveRecord = false; run.recordPlayed = false; run.deathT = 0; run.overAt = 0;
    run.levelId = activeLevel ? activeLevel.id : 'meadows';
    run.completeAt = 0; run.completeNextId = null; run.completeReward = 0; run.completeMedals = 0;
    run.ghostSamples = [0, 0]; run.ghostAcc = 0; run.ghostX = 0; run.ghostY = 0; run.ghostVisible = false; run.ghostTimeBonus = false;
  }
  function inputReset() {
    input.down = false; input.source = null; input.pointerId = null; input.keyCode = null;
    auto.plan = null; auto.phase = 0;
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
    if (!P.onGround && P.vy > 3.8) P.vy = Math.max(CFG.cutMin, P.vy * CFG.jumpCut);
    P.hold = 0; P.holding = false;
  }

  /* ------------------------------------------------------------------ *
   *  Авто-прыжок (помощник для новичков)
   * ------------------------------------------------------------------ */
  const AUTO_DT = 1 / 90;
  function autoClear() {
    auto.plan = null; auto.phase = 0;
    if (input.source === 'auto') release('auto');
  }
  function autoSimulate(x0, y0, speed, hold1, airAt, hold2) {
    let x = x0, y = y0, vy = CFG.jumpVel, t = 0, airUsed = false;
    let holding = true, releaseAt = hold1, prevY = y;
    for (let i = 0; i < 260; i++) {
      if (airAt !== null && !airUsed && t >= airAt - 1e-9) {
        airUsed = true; vy = CFG.airJumpVel; releaseAt = t + hold2; holding = true;
      }
      if (holding && t >= releaseAt - 1e-9) {
        holding = false;
        if (vy > 3.8) vy = Math.max(CFG.cutMin, vy * CFG.jumpCut);
      }
      const g = holding ? CFG.holdGravity : CFG.gravity;
      prevY = y;
      vy -= g * AUTO_DT; if (vy < -CFG.maxFall) vy = -CFG.maxFall;
      y += vy * AUTO_DT; x += speed * AUTO_DT; t += AUTO_DT;

      for (const o of world.obstacles) {
        if (!o.alive || o.platform.removed || o.x < x0 - 0.2) continue;
        if (Math.abs(x - o.x) < o.w * 0.5 + 0.3) {
          const top = o.platform.y + o.h;
          if (y < top - 0.06 && y + CFG.heroHeight > o.platform.y + 0.05) return null;
        }
      }
      for (const e of world.enemies) {
        if (!e.alive || e.platform.removed || e.x < x0 - 0.2) continue;
        const ey = e.platform.y + e.baseO + Math.sin((world.time + t) * 2.2 + e.phase) * 0.18;
        if (Math.abs(x - e.x) < 0.64 && Math.abs(y + CFG.heroCenter - ey) < 0.84) {
          if (!(vy < -1.0 && y > ey - 0.38)) return null;
        }
      }
      if (vy <= 0) {
        let best = null, bestY = 0;
        for (const pl of world.platforms) {
          if (pl.removed || pl.dead) continue;
          if (x < pl.x0 - 0.12 || x > pl.x1 + 0.12) continue;
          if (pl.kind === 'crumble' && pl.falling && pl.y < pl.baseY - 0.3) continue;
          const py = pl.kind === 'moving'
            ? pl.baseY + Math.sin((world.time + t) * pl.moveSpeed + pl.phase) * pl.moveAmp
            : pl.y;
          if (prevY >= py - 0.08 && y <= py + 0.001) {
            if (!best || py > bestY) { best = pl; bestY = py; }
          }
        }
        if (best) return { landed: true, pl: best, x, y: bestY };
      }
    }
    return null;
  }
  function autoScoreLanding(res) {
    if (!res || !res.landed) return -1e9;
    const pl = res.pl, lx = res.x;
    if (lx < pl.x0 + 0.45 || lx > pl.x1 - 0.55) return -1e9;
    for (const o of world.obstacles) {
      if (o.alive && o.platform === pl && Math.abs(lx - o.x) < o.w * 0.5 + 0.8) return -1e9;
    }
    for (const e of world.enemies) {
      if (e.alive && e.platform === pl && Math.abs(lx - e.x) < 1.1) return -1e9;
    }
    let score = lx;
    if (pl.kind === 'crumble') {
      score -= 25;
      if (lx > pl.x0 + Math.min(pl.len * 0.35, 2.3)) score -= 30;
    }
    if (pl.kind === 'moving') score -= 3;
    return score;
  }
  function findAutoPlan() {
    const speed = run.speed, x0 = P.x, y0 = P.y;
    const holds = [0.02, CFG.jumpHold * 0.38, CFG.jumpHold * 0.64, CFG.jumpHold * 0.86, CFG.jumpHold];
    const gaps = [0.06, 0.16, 0.28];
    const h2s = [0.02, CFG.airJumpHold * 0.5, CFG.airJumpHold * 0.82, CFG.airJumpHold];
    let best = null, bestScore = -1e8;
    for (const h1 of holds) {
      let res = autoSimulate(x0, y0, speed, h1, null, 0);
      let sc = autoScoreLanding(res);
      if (sc > bestScore) { bestScore = sc; best = { h1, airAt: null, h2: 0 }; }
      for (const gap of gaps) {
        const airAt = h1 + gap;
        for (const h2 of h2s) {
          res = autoSimulate(x0, y0, speed, h1, airAt, h2);
          sc = autoScoreLanding(res) - 0.2;
          if (sc > bestScore) { bestScore = sc; best = { h1, airAt, h2 }; }
        }
      }
    }
    return bestScore > -1e7 ? best : null;
  }
  function autoTick() {
    if (!save.autoJump) {
      if (auto.plan) autoClear();
      return;
    }
    if (mode !== 'playing') { auto.plan = null; return; }
    const t = run.time;
    if (auto.plan && input.source !== null && input.source !== 'auto') {
      /* Игрок взял управление в свои руки — не мешаем. */
      auto.plan = null;
      return;
    }
    if (auto.plan) {
      const plan = auto.plan;
      if (P.onGround && t - plan.start > 0.06) { autoClear(); return; }
      if (plan.phase === 1) {
        if (t - plan.start >= plan.h1) {
          release('auto');
          if (plan.airAt === null) { auto.plan = null; return; }
          plan.phase = 2;
        }
      } else if (plan.phase === 2) {
        if (t - plan.start >= plan.airAt) {
          if (P.airJumps > 0 && !P.onGround) {
            press('auto');
            if (input.source === 'auto') { plan.phase = 3; plan.pressT = t; }
            else auto.plan = null;
          } else autoClear();
        } else if (t - plan.start > plan.airAt + 0.16) autoClear();
      } else if (plan.phase === 3) {
        if (t - plan.pressT >= plan.h2) { release('auto'); auto.plan = null; }
      }
      return;
    }
    if (input.down || !P.onGround) return;
    const gp = P.ground;
    if (!gp) return;
    const speed = run.speed;
    let need = false;
    if (gp.x1 - P.x < 0.2 + speed * 0.045) need = true;
    if (gp.kind === 'crumble' && gp.triggered) need = true;
    if (!need) {
      for (const o of world.obstacles) {
        if (o.alive && o.platform === gp && o.x > P.x - 0.2 && o.x - P.x < 1.15 + speed * 0.13) { need = true; break; }
      }
    }
    if (!need) {
      for (const e of world.enemies) {
        if (e.alive && e.platform === gp && e.x > P.x - 0.2 && e.x - P.x < 1.85 + speed * 0.11) { need = true; break; }
      }
    }
    if (!need) return;
    const plan = findAutoPlan();
    if (!plan) return;
    press('auto');
    if (input.source === 'auto' && !P.onGround) {
      auto.plan = { start: t, phase: 1, pressT: 0, h1: plan.h1, airAt: plan.airAt, h2: plan.h2 };
    } else if (input.source === 'auto') {
      release('auto');
    }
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
      if (P.vy < -CFG.maxFall) P.vy = -CFG.maxFall;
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
    if (P.power > 0) {
      P.power -= dt;
      if (P.power <= 0) {
        P.power = 0;
        P.invuln = Math.max(P.invuln, 0.6);
        addText('ЗАРЯД ВЫШЕЛ', P.x, P.y + 2.0, 0, '#ffe7b0', { size: 19, life: 0.9 });
        burst(P.x, P.y + 0.8, 0, 10, [1.0, 0.85, 0.45], [1, 1, 1], { speed: 2.4, life: 0.5, size: 0.28, grav: 1, up: 0.4 });
        SFX.powerEnd();
      }
    }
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
    if (P.power > 0) {
      if (teleportToNextPlatform()) {
        addText('ПАРИТ!', P.x, P.y + 2.2, 0, '#ffe38a', { size: 26, life: 1.0 });
        burst(P.x, P.y + 0.7, 0, 18, [1.0, 0.85, 0.45], [1, 1, 1], { speed: 3.8, life: 0.7, size: 0.34, grav: 1, up: 0.5 });
        haptic(12);
        SFX.respawn();
        return;
      }
    }
    resetChain();
    SFX.fall();
    haptic(35);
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
    if (save.reduceFx) return;
    el.hurt.classList.remove('flash');
    void el.hurt.offsetWidth;
    el.hurt.classList.add('flash');
  }

  function damagePlayer(source) {
    if (mode !== 'playing' || P.invuln > 0 || P.power > 0 || P.dead) return;
    resetChain();
    if (P.shield > 0) {
      P.shield = 0; P.invuln = 1.4; cam.shake = Math.max(cam.shake, 0.28);
      haptic(20);
      addText('ЩИТ!', P.x, P.y + 1.9, 0, '#8ff3ff', { size: 26, life: 1.0 });
      burst(P.x, P.y + 0.8, 0, 20, [0.45, 0.95, 1.0], [1, 1, 1], { speed: 3.8, life: 0.7, size: 0.34, grav: 2, up: 0.4 });
      SFX.shieldBreak();
      return;
    }
    P.health--; P.invuln = 1.75; cam.shake = Math.max(cam.shake, 0.4);
    haptic(40);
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
    if (q.type === 'power') {
      const again = P.power > 0;
      P.power = POWER_TIME;
      P.invuln = Math.max(P.invuln, 0.4);
      addText('НЕУЯЗВИМОСТЬ!', q.x, y + 0.6, 0, '#ffe38a', { size: 26, life: 1.15 });
      if (again) run.bonus += 50;
      SFX.powerPickup();
      haptic([12, 30, 20]);
      burst(q.x, y, 0, 22, [1.0, 0.85, 0.42], [1.0, 0.55, 0.85], { speed: 3.8, life: 0.75, size: 0.36, grav: 1, up: 0.6 });
      burst(q.x, y, 0, 12, [0.55, 0.95, 1.0], [1, 1, 1], { speed: 2.6, life: 0.65, size: 0.3, grav: 1, up: 0.7 });
      cam.shake = Math.max(cam.shake, 0.14);
    } else if (q.type === 'heart') {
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
    haptic(12);
  }
  function smashObstacle(o) {
    o.alive = false;
    const mult = bumpChain(1);
    const value = 20 * mult;
    run.bonus += value;
    addText('+' + value, o.x, o.platform.y + o.h + 0.75, 0, '#ffd66b', { size: 24, life: 0.9 });
    burst(o.x, o.platform.y + o.h * 0.55, 0, 16, [1.0, 0.42, 0.52], [1.0, 0.86, 0.45], { speed: 3.6, life: 0.65, size: 0.36, grav: 2, up: 0.5 });
    SFX.stomp();
    haptic(10);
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
      const pr = q.type === 'power' ? CFG.powerR : CFG.pickupR;
      if (dx * dx + dy * dy < pr * pr) collectPickup(q);
    }
    for (let i = 0; i < world.obstacles.length; i++) {
      const o = world.obstacles[i];
      if (!o.alive || o.platform.removed) continue;
      if (o.platform.kind === 'crumble' && o.platform.falling) continue;
      if (Math.abs(o.x - cx) < o.w * 0.5 + 0.3) {
        const top = o.platform.y + o.h;
        if (P.y < top - 0.06 && P.y + CFG.heroHeight > o.platform.y + 0.05) {
          if (P.power > 0) {
            smashObstacle(o);
          } else {
            damagePlayer('spike');
            if (mode !== 'playing') return;
          }
        }
      }
    }
    for (let i = 0; i < world.enemies.length; i++) {
      const e = world.enemies[i];
      if (!e.alive || e.platform.removed) continue;
      if (e.platform.kind === 'crumble' && e.platform.falling) continue;
      const ey = e.platform.y + e.baseO + Math.sin(world.time * 2.2 + e.phase) * 0.18;
      if (Math.abs(e.x - cx) < 0.64 && Math.abs(ey - cy) < 0.84) {
        if (P.power > 0 || (P.vy < -1.0 && P.y > ey - 0.38)) stompEnemy(e, ey);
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

  /* ------------------------------------------------------------------ *
   *  Призрак лучшего забега
   * ------------------------------------------------------------------ */
  function recordGhost(dt) {
    run.ghostAcc += dt;
    while (run.ghostAcc >= GHOST_DT) {
      run.ghostAcc -= GHOST_DT;
      if (run.ghostSamples.length >= GHOST_MAX * 2) { run.ghostAcc = 0; break; }
      run.ghostSamples.push(Math.round(P.x * 100) / 100, Math.round(P.y * 100) / 100);
    }
  }
  function saveGhostIfBest() {
    if (run.ghostSamples.length < 4) return;
    const prev = save.ghosts[run.levelId];
    if (!prev || run.score > (prev.score || 0)) {
      save.ghosts[run.levelId] = { score: run.score, samples: run.ghostSamples.slice(0, GHOST_MAX * 2) };
    }
  }
  function getGhostPos(time) {
    if (!save.ghostOn) return null;
    const g = save.ghosts[run.levelId];
    if (!g || !g.samples || g.samples.length < 4) return null;
    const count = g.samples.length / 2;
    const f = time / GHOST_DT;
    if (f > count - 1) return null;
    const i = Math.floor(f), frac = f - i, j = Math.min(count - 1, i + 1);
    return {
      x: g.samples[i * 2] + (g.samples[j * 2] - g.samples[i * 2]) * frac,
      y: g.samples[i * 2 + 1] + (g.samples[j * 2 + 1] - g.samples[i * 2 + 1]) * frac,
      index: i
    };
  }

  function updatePlaying(dt) {
    run.time += dt;
    run.speed = speedAt(P.x);

    let guard = 0;
    while (world.gen.nextX < P.x + 54 && guard++ < 20) generatePlatform();
    guard = 0;
    while (world.bgCursor < P.x + 86 && guard++ < 30) genBgProp();

    autoTick();
    updateCrumble(dt);
    updateEnemies(dt);
    updatePlayer(dt);

    if (!P.onGround && P.y < P.safeY - CFG.fallDrop) {
      onFall();
      if (mode !== 'playing') return;
    }
    recordGhost(dt);
    checkCollisions();
    if (mode !== 'playing') return;

    if (!activeLevel || activeLevel.cycle) {
      const zi = Math.floor(P.x / CFG.biomeLen);
      if (zi !== run.zone) {
        run.zone = zi;
        run.zoneUntil = world.time + 2.7;
        el.zoneLabel.textContent = 'Новая зона';
        el.zoneName.textContent = zoneName(zi);
        SFX.zone();
        burst(P.x, P.y + 1.4, 0, 12, envAt(P.x).edge, [1, 1, 1], { speed: 3.2, life: 0.7, size: 0.3, grav: 1, up: 0.6 });
      }
    }

    run.dist = Math.max(0, Math.floor(P.x - run.skip));
    run.score = run.dist + run.bonus;

    if (save.best > 0 && run.score > save.best && !run.liveRecord) {
      run.liveRecord = true;
      addText('НОВЫЙ РЕКОРД!', P.x, P.y + 2.5, 0, '#ffe38a', { size: 27, life: 1.5, rise: 1.2 });
      SFX.record();
    }

    if (world.goal && activeLevel && activeLevel.target > 0 && P.x >= world.goal.x) {
      completeLevel();
      return;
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

    if (c.shake > 0 && !save.reduceFx) {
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
    const powerOn = P.power > 0 && (mode === 'playing' || mode === 'dying');
    const powerFlash = powerOn ? 0.12 + 0.08 * Math.sin(t * 14) : 0;
    const heroFlash = ((mode === 'playing' && P.invuln > 0.15) ? 0.16 + 0.16 * Math.sin(t * 34) : 0) + powerFlash;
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

    /* Неуязвимость: золотая аура и разноцветные искры */
    if (powerOn) {
      const pulse = 0.85 + 0.15 * Math.sin(t * 8);
      const cy = P.y + 0.82;
      sprites.push({ x: P.x, y: cy, z: 0.05, size: 2.35 * pulse, r: 1.0, g: 0.82, b: 0.4, a: 0.16 });
      sprites.push({ x: P.x, y: cy, z: -0.1, size: 1.55 * pulse, r: 1.0, g: 0.58, b: 0.84, a: 0.13 });
      const cols = [[1.0, 0.84, 0.4], [1.0, 0.5, 0.8], [0.55, 0.9, 1.0], [0.65, 1.0, 0.75], [1.0, 0.72, 0.4]];
      for (let i = 0; i < 5; i++) {
        const a = t * 3.2 + i * 1.2566;
        const col = cols[i % cols.length];
        sprites.push({
          x: P.x + Math.cos(a) * 1.0, y: cy + Math.sin(a * 1.35) * 0.72, z: 0.25,
          size: 0.36 + 0.08 * Math.sin(t * 9 + i), r: col[0], g: col[1], b: col[2], a: 0.78
        });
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
    if (!(activeLevel && activeLevel.noRing)) {
      const R2 = radius / 0.44 * 2.15;
      const ringM = M4.mul(M4.translation(px, py, pz), M4.compose(0, 0, 0, 1.12, 0.25, 0.33, R2, R2, R2));
      R.drawMesh(MESH.ring, ringM, { tint: env.ring });
    }
    /* мягкий ореол */
    sprites.push({ x: px, y: py, z: pz, size: radius * 3.1, r: env.planetB[0], g: env.planetB[1], b: env.planetB[2], a: 0.16 });
  }

  function drawGoalGate(sprites, env) {
    const goal = world.goal;
    if (!goal || !goal.platform || goal.platform.removed) return;
    const gx = goal.x;
    const gy = goal.platform.y + 2.15;
    const le = (activeLevel && activeLevel.env) ? activeLevel.env : env;
    const t = world.time;
    const pulse = 0.5 + 0.5 * Math.sin(t * 2.2);
    R.drawMesh(MESH.ring, M4.compose(gx, gy, 0, 0, 0, Math.PI / 2, 4.9, 4.9, 4.9), { tint: le.accent });
    R.drawMesh(MESH.ring, M4.compose(gx, gy, 0, 0, 0.45 + Math.sin(t * 0.6) * 0.25, Math.PI / 2 + 0.18, 4.25, 4.25, 4.25), { tint: le.crystal });
    R.drawMesh(MESH.ring, M4.compose(gx, gy, 0, 0, -0.45 - Math.sin(t * 0.6) * 0.25, Math.PI / 2 - 0.18, 3.65, 3.65, 3.65), { tint: le.edge });
    sprites.push({ x: gx, y: gy, z: 0, size: 6.0, r: le.accent[0], g: le.accent[1], b: le.accent[2], a: 0.09 + 0.03 * pulse });
    for (let i = 0; i < 7; i++) {
      const a = t * 1.5 + i * TAU / 7;
      const c = i % 2 ? le.crystal : le.accent;
      sprites.push({
        x: gx, y: gy + Math.sin(a) * 2.3, z: Math.cos(a) * 2.3,
        size: 0.5 + 0.12 * Math.sin(t * 5 + i), r: c[0], g: c[1], b: c[2], a: 0.62
      });
    }
  }

  /* ------------------------------------------------------------------ *
   *  Атмосфера и призрак
   * ------------------------------------------------------------------ */
  function fhash(i, salt) {
    const v = Math.sin(i * 127.1 + salt * 311.7) * 43758.5453;
    return v - Math.floor(v);
  }

  function addAtmosphere(sprites, theme, env) {
    const t = world.time;
    const px = P.x;
    const half = save.reduceFx ? 0.5 : 1;
    if (theme === 'ocean') {
      const n = Math.round(28 * half);
      for (let i = 0; i < n; i++) {
        const period = 64;
        const x = px - 18 + (((fhash(i, 1) * period - px) % period) + period) % period;
        const y = P.y - 3.5 + ((fhash(i, 2) * 13 + t * (0.45 + fhash(i, 3) * 0.65)) % 13);
        const z = -5 + fhash(i, 4) * 10;
        const pulse = 0.55 + 0.45 * Math.sin(t * 2.2 + i * 1.7);
        sprites.push({
          x, y, z, size: (0.16 + fhash(i, 5) * 0.32) * (0.8 + 0.2 * pulse),
          r: 0.55, g: 0.92, b: 1.0, a: (0.22 + 0.22 * fhash(i, 6)) * pulse
        });
      }
      /* Вертикальные цепочки пузырьков */
      const cn = Math.round(6 * half);
      for (let c = 0; c < cn; c++) {
        const x = px - 12 + (((fhash(c, 21) * 72 - px) % 72) + 72) % 72;
        const z = -3 + fhash(c, 22) * 6;
        for (let j = 0; j < 3; j++) {
          const y = P.y - 3 + ((fhash(c * 7 + j, 23) * 11 + t * (0.8 + j * 0.12)) % 11);
          sprites.push({ x: x + Math.sin(t * 1.5 + j * 2 + c) * 0.18, y, z, size: 0.22 + j * 0.07, r: 0.65, g: 0.95, b: 1.0, a: 0.27 - j * 0.04 });
        }
      }
    } else if (theme === 'ice') {
      const n = Math.round(52 * half);
      for (let i = 0; i < n; i++) {
        const period = 74;
        const x = px - 18 + (((fhash(i, 31) * period - px - t * (0.4 + fhash(i, 32) * 0.6)) % period) + period) % period;
        const y = P.y - 4 + ((fhash(i, 33) * 16 - t * (0.8 + fhash(i, 34) * 0.9)) % 16 + 16) % 16;
        const z = -8 + fhash(i, 35) * 13;
        const flake = 0.55 + 0.45 * Math.sin(t * 0.80 + i * 1.3);
        sprites.push({
          x, y, z, size: 0.14 + fhash(i, 36) * 0.2,
          r: 0.88, g: 0.97, b: 1.0, a: (0.28 + 0.36 * fhash(i, 37)) * flake
        });
      }
    } else {
      const n = Math.round(26 * half);
      const palettes = {
        meadow: [[1.0, 0.55, 0.82], [1.0, 0.85, 0.45]],
        garden: [[1.0, 0.84, 0.42], [0.55, 0.95, 1.0]],
        cave: [[0.5, 0.92, 1.0], [0.65, 0.55, 1.0]],
        sunset: [[1.0, 0.8, 0.45], [1.0, 0.5, 0.6]],
        moon: [[0.8, 0.9, 1.0], [1.0, 0.84, 0.42]],
        cycle: [[1.0, 0.84, 0.45], [1.0, 0.55, 0.82]]
      };
      const pal = palettes[theme] || palettes.meadow;
      for (let i = 0; i < n; i++) {
        const period = 58;
        const x = px - 13 + (((fhash(i, 41) * period - px * 0.65) % period) + period) % period;
        const y = P.y + 0.3 + fhash(i, 42) * 7.5 + Math.sin(t * 0.7 + i * 1.7) * 0.55;
        const z = -4 + fhash(i, 43) * 9;
        const col = pal[i % pal.length];
        const pulse = 0.55 + 0.45 * Math.sin(t * 1.8 + i * 2.1);
        sprites.push({
          x, y, z, size: 0.16 + fhash(i, 44) * 0.2,
          r: col[0], g: col[1], b: col[2], a: (0.3 + 0.3 * fhash(i, 45)) * pulse
        });
      }
    }
  }

  function drawGhost(sprites) {
    run.ghostVisible = false;
    if (mode !== 'playing' && mode !== 'dying') return;
    const pos = getGhostPos(run.time);
    if (!pos) return;
    run.ghostVisible = true; run.ghostX = pos.x; run.ghostY = pos.y;
    const t = world.time;
    const gp = t * 9.5;
    const bob = Math.abs(Math.sin(gp)) * 0.04;
    const base = M4.compose(pos.x, pos.y, 0, 0, 0, -0.04, 0.88, 0.88, 0.88);
    const loc = (parent, x, y, z, rx, ry, rz, sx, sy, sz) => M4.mul(parent, M4.compose(x, y, z, rx || 0, ry || 0, rz || 0, sx, sy, sz));
    const cMain = [0.55, 0.9, 1.0], cSoft = [0.85, 0.97, 1.0];
    const draw = (mesh, mat, tint) => R.drawMesh(mesh, mat, { tint: tint || cMain, opacity: 0.27, blend: 'add', emissive: 0.8, flash: 0 });
    const bodyY = 0.5 + bob;
    draw(MESH.sphere, loc(base, 0, bodyY, 0, 0, 0, 0, 0.47, 0.45, 0.44), cMain);
    draw(MESH.sphere, loc(base, -0.4, bodyY - 0.03, -0.03, 0, 0, 0, 0.19, 0.19, 0.19), cSoft);
    const stepA = Math.sin(gp), stepB = Math.sin(gp + Math.PI);
    draw(MESH.sphere, loc(base, 0.1 + 0.12 * stepA, 0.09 + Math.max(0, stepA) * 0.05, 0.22, 0, 0, stepA * 0.22, 0.22, 0.115, 0.15), cSoft);
    draw(MESH.sphere, loc(base, 0.1 + 0.12 * stepB, 0.09 + Math.max(0, stepB) * 0.05, -0.22, 0, 0, stepB * 0.22, 0.22, 0.115, 0.15), cSoft);
    const armSwing = Math.sin(gp) * 0.65;
    draw(MESH.sphere, loc(base, 0.16, 0.64 + bob, 0.44, 0, 0, armSwing, 0.115, 0.19, 0.115), cMain);
    draw(MESH.sphere, loc(base, 0.16, 0.64 + bob, -0.44, 0, 0, -armSwing, 0.115, 0.19, 0.115), cMain);
    draw(MESH.torus, loc(base, 0.03, 0.82 + bob * 0.6, 0, 0, 0, 0, 0.92, 0.72, 0.92), cSoft);
    const head = loc(base, 0.2, 1.02 + bob, 0, 0, -0.34, 0, 1, 1, 1);
    draw(MESH.sphere, loc(head, 0.03, 0, 0.01, 0, 0, 0, 0.405, 0.385, 0.39), cMain);
    for (let k = 0; k < 2; k++) {
      const zs = k === 0 ? 1 : -1;
      const earRoot = loc(head, -0.045, 0.265, zs * 0.18, zs * 0.2, 0, 0.12 + Math.sin(gp * 2 + k) * 0.04, 1, 1, 1);
      draw(MESH.sphere, M4.mul(earRoot, M4.compose(0, 0.31, 0, 0, 0, 0, 0.14, 0.37, 0.12)), cSoft);
    }
    for (let k = 0; k < 2; k++) {
      const zs = k === 0 ? 1 : -1;
      draw(MESH.sphere, loc(head, 0.345, 0.075, zs * 0.175, 0, 0, 0, 0.095, 0.13, 0.085), [0.95, 1.0, 1.0]);
      draw(MESH.sphere, loc(head, 0.415, 0.07, zs * 0.18, 0, 0, 0, 0.05, 0.075, 0.05), [0.15, 0.35, 0.6]);
    }
    draw(MESH.sphere, loc(head, -0.035, 0.47, 0, 0, 0, -0.16, 0.028, 0.28, 0.028), cSoft);
    draw(MESH.star, loc(head, -0.075, 0.63, 0, 0, t * 1.8, 0, 0.13, 0.13, 0.13), cSoft);
    sprites.push({ x: pos.x, y: pos.y + 0.85, z: 0, size: 2.3, r: 0.4, g: 0.8, b: 1.0, a: 0.12 });
    sprites.push({ x: pos.x, y: pos.y + 0.9, z: 0.05, size: 1.1, r: 0.7, g: 0.95, b: 1.0, a: 0.14 });
  }

  function render() {
    const env = envAt(P.x);
    const theme = (activeLevel && activeLevel.cycle)
      ? themeForBiomeIndex(Math.floor(Math.max(0, P.x) / CFG.biomeLen))
      : (activeLevel ? activeLevel.theme : 'meadow');
    if (theme !== currentTheme) {
      currentTheme = theme;
      el.vignette.className = 'theme-' + theme;
    }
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
    addAtmosphere(sprites, theme, env);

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

    /* Финишные врата уровня */
    drawGoalGate(sprites, env);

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
      } else if (q.type === 'power') {
        const pulse = 1 + 0.07 * Math.sin(world.time * 4.2 + q.phase);
        const m = M4.compose(q.x, qy, 0, 0.1, world.time * 2.3 + q.phase, 0.08, 0.86 * pulse, 0.86 * pulse, 0.86 * pulse);
        R.drawMesh(MESH.star, m, {});
        R.drawMesh(MESH.ring, M4.compose(q.x, qy, 0, 1.25, world.time * 1.3, 0.42, 0.98, 0.98, 0.98), { tint: [1.0, 0.8, 0.36] });
        R.drawMesh(MESH.ring, M4.compose(q.x, qy, 0, -0.95, world.time * 1.6 + 0.7, 0.22, 0.8, 0.8, 0.8), { tint: [1.0, 0.5, 0.86] });
        sprites.push({ x: q.x, y: qy, z: 0, size: 2.3 + 0.2 * pulse, r: 1.0, g: 0.82, b: 0.38, a: 0.38 });
        sprites.push({ x: q.x, y: qy, z: 0, size: 1.5, r: 1.0, g: 0.45, b: 0.85, a: 0.2 });
        for (let b = 0; b < 5; b++) {
          sprites.push({ x: q.x, y: qy + 0.24 + b * 0.5, z: 0, size: 0.95 - b * 0.1, r: 1.0, g: 0.82, b: 0.4, a: 0.14 - b * 0.022 });
        }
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

    /* Призрак лучшего забега и герой */
    drawGhost(sprites);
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
    ctx.setTransform(fxDprX, 0, 0, fxDprY, 0, 0);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round';
    /* Подпись над финишными вратами */
    const goal = world.goal;
    if (goal && goal.platform && !goal.platform.removed && (mode === 'playing' || mode === 'paused')) {
      const d = goal.x - P.x;
      if (d > -1.5 && d < 85) {
        const ndc = M4.project(cam.vp, goal.x, goal.platform.y + 4.95, 0);
        if (ndc.w > 0) {
          const sx = (ndc.x * 0.5 + 0.5) * view.w;
          const sy = (1 - (ndc.y * 0.5 + 0.5)) * view.h;
          if (sx > -60 && sx < view.w + 60 && sy > -30 && sy < view.h + 30) {
            const alpha = clamp(1.2 - d / 100, 0.22, 1) * clamp((d + 1.5) / 4, 0, 1);
            ctx.globalAlpha = alpha;
            ctx.font = '900 14px "Arial Rounded MT Bold", "Trebuchet MS", "Segoe UI", sans-serif';
            const label = 'ФИНИШ';
            const tw = ctx.measureText(label).width + 26;
            ctx.beginPath();
            if (ctx.roundRect) ctx.roundRect(sx - tw / 2, sy - 13, tw, 26, 13); else ctx.rect(sx - tw / 2, sy - 13, tw, 26);
            ctx.fillStyle = 'rgba(8,10,32,0.68)';
            ctx.fill();
            ctx.lineWidth = 1.5;
            ctx.strokeStyle = 'rgba(255,214,107,0.72)';
            ctx.stroke();
            ctx.fillStyle = '#ffe38a';
            ctx.fillText(label, sx, sy + 0.5);
            ctx.globalAlpha = 1;
          }
        }
      }
    }
    /* Подпись призрака */
    if (save.ghostOn && run.ghostVisible && (mode === 'playing' || mode === 'paused')) {
      const ndc = M4.project(cam.vp, run.ghostX, run.ghostY + 2.6, 0);
      if (ndc.w > 0) {
        const sx = (ndc.x * 0.5 + 0.5) * view.w;
        const sy = (1 - (ndc.y * 0.5 + 0.5)) * view.h;
        if (sx > -40 && sx < view.w + 40 && sy > -30 && sy < view.h + 30) {
          ctx.globalAlpha = 0.8;
          ctx.font = '800 10px "Trebuchet MS", "Segoe UI", sans-serif';
          const label = 'ПРИЗРАК';
          const tw = ctx.measureText(label).width + 18;
          ctx.beginPath();
          if (ctx.roundRect) ctx.roundRect(sx - tw / 2, sy - 10, tw, 20, 10); else ctx.rect(sx - tw / 2, sy - 10, tw, 20);
          ctx.fillStyle = 'rgba(8,16,38,0.55)'; ctx.fill();
          ctx.lineWidth = 1.2; ctx.strokeStyle = 'rgba(130,225,255,0.55)'; ctx.stroke();
          ctx.fillStyle = '#a9efff'; ctx.fillText(label, sx, sy + 0.5);
          ctx.globalAlpha = 1;
        }
      }
    }
    if (!world.texts.length) return;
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
    const activePlay = mode === 'playing' || mode === 'dying';
    if (activePlay) {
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
    /* Бонус неуязвимости */
    const powerOn = activePlay && P.power > 0;
    if (el.power.classList.contains('on') !== powerOn) el.power.classList.toggle('on', powerOn);
    if (powerOn) {
      setText(el.powerTime, P.power.toFixed(1) + 'с');
      const pw = Math.round(clamp(P.power / POWER_TIME, 0, 1) * 100) + '%';
      if (el.powerFill._w !== pw) { el.powerFill.style.width = pw; el.powerFill._w = pw; }
    }
    /* Прогресс до финиша уровня */
    const showGoal = activePlay && activeLevel && activeLevel.target > 0 && world.goal;
    if (el.goalbar.classList.contains('off') === showGoal) el.goalbar.classList.toggle('off', !showGoal);
    if (showGoal) {
      const target = Math.max(1, world.goal.x);
      const gw = Math.round(clamp(P.x / target, 0, 1) * 100) + '%';
      if (el.goalFill._w !== gw) { el.goalFill.style.width = gw; el.goalFill._w = gw; }
    }
    /* Указатель направления к финишу, когда врата за пределами экрана */
    let showRoute = false, routeValue = 0;
    if (activePlay && activeLevel && activeLevel.target > 0 && world.goal) {
      const d = world.goal.x - P.x;
      if (d > 4) {
        if (!world.goal.platform) {
          /* Врата ещё не попали в кадр — показываем стрелку на правом краю. */
          showRoute = true; routeValue = Math.round(d);
        } else {
          const gy = world.goal.platform.y + 2.2;
          const ndc = M4.project(cam.vp, world.goal.x, gy, 0);
          const onScreen = ndc.w > 0 && ndc.x > -0.8 && ndc.x < 0.8 && ndc.y > -0.82 && ndc.y < 0.84;
          if (!onScreen) { showRoute = true; routeValue = Math.round(d); }
        }
      }
    }
    if (el.routeMarker.classList.contains('on') !== showRoute) el.routeMarker.classList.toggle('on', showRoute);
    if (showRoute) setText(el.routeDist, routeValue + ' м');
    /* Авто-прыжок */
    const autoOn = activePlay && save.autoJump;
    if (el.autoBadge.classList.contains('on') !== autoOn) el.autoBadge.classList.toggle('on', autoOn);
    const hintOn = mode === 'playing' && run.time < 9 && run.dist < 95 && !save.autoJump;
    if (el.hint.classList.contains('on') !== hintOn) el.hint.classList.toggle('on', hintOn);
    const zoneOn = (mode === 'playing' || mode === 'dying') && world.time < run.zoneUntil;
    if (el.zoneToast.classList.contains('on') !== zoneOn) el.zoneToast.classList.toggle('on', zoneOn);
  }

  function updateMenuUI() {
    setText(el.menuBest, save.best);
    setText(el.menuDust, save.dust);
    setText(el.garageDust, save.dust);
    setText(el.worldsDust, save.dust);
    setText(el.hudBest, save.best);
    const lv = getSelectedLevel();
    setText(el.menuWorld, lv.name);
    setText(el.menuWorldNote, lv.cycle ? 'все биомы по кругу' : (gravityText(lv.gravityScale) + ' · ' + lv.target + ' м'));
    if (el.menuDot) {
      const col = lv.cycle ? [1.0, 0.84, 0.42] : lv.env.accent;
      el.menuDot.style.background = rgbCss(col);
      el.menuDot.style.boxShadow = '0 0 10px ' + rgbCss(col, 0.85);
    }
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
    const screens = {
      menu: el.screenMenu, garage: el.screenGarage, worlds: el.screenWorlds, settings: el.screenSettings, pause: el.screenPause,
      over: el.screenOver, complete: el.screenComplete
    };
    for (const k in screens) screens[k].classList.toggle('hidden', k !== name);
    if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
  }

  function showMenu() {
    activeLevel = getSelectedLevel();
    applyLevelPhysics(activeLevel);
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
    el.power.classList.remove('on');
    el.goalbar.classList.add('off');
    SFX.setPaused(false);
    SFX.setMusicOn(!!save.music);
    updateMenuUI();
    setScreen('menu');
  }

  function startRun(levelId) {
    SFX.unlock();
    SFX.setMusicOn(!!save.music);
    SFX.setPaused(false);
    if (levelId && LEVEL_BY_ID[levelId]) {
      save.selectedLevel = levelId;
      saveGame();
    }
    activeLevel = getSelectedLevel();
    applyLevelPhysics(activeLevel);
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
    el.power.classList.remove('on');
    el.comboToast.classList.remove('show');
    el.zoneLabel.textContent = activeLevel.target > 0 ? ('Финиш через ' + activeLevel.target + ' м') : 'Новый забег';
    el.zoneName.textContent = activeLevel.name;
    run.zoneUntil = world.time + 2.8;
    el.zoneToast.classList.add('on');
    setScreen(null);
    SFX.start();
  }

  function completeLevel() {
    if (mode !== 'playing') return;
    const lv = activeLevel || getSelectedLevel();
    inputReset();
    mode = 'complete';
    run.dist = Math.max(0, Math.floor(P.x - run.skip));
    run.score = run.dist + run.bonus;
    run.completeAt = performance.now();
    completeAt = run.completeAt;

    const hearts = P.health;
    const earned = 1 + (hearts >= 2 ? 1 : 0) + (hearts >= 3 ? 1 : 0);
    run.completeMedals = earned;
    const prev = save.levels[lv.id] || { done: false, best: 0, stars: 0, time: 0, medals: 0, timeBonus: false };
    const first = !prev.done;
    const newMedals = Math.max(prev.medals || 0, earned);
    const medalGain = newMedals - (prev.medals || 0);
    const timeHit = !!(lv.timePar > 0 && run.time <= lv.timePar);
    const firstTime = timeHit && !prev.timeBonus;
    run.ghostTimeBonus = firstTime;
    const bonusDust = (first ? LEVEL_CLEAR_BONUS : 0) + medalGain * MEDAL_BONUS + (firstTime ? TIME_BONUS : 0);
    save.levels[lv.id] = {
      done: true,
      best: Math.max(prev.best || 0, run.score),
      stars: Math.max(prev.stars || 0, run.stars),
      time: (prev.done && prev.time > 0) ? Math.min(prev.time, run.time) : run.time,
      medals: newMedals,
      timeBonus: !!(prev.timeBonus || firstTime)
    };

    const isRecord = run.score > save.best;
    const isDistRecord = run.dist > save.bestDist;
    if (isRecord) {
      save.best = run.score;
      if (!run.liveRecord) SFX.record();
    }
    if (isDistRecord) save.bestDist = run.dist;

    const reward = run.dust + bonusDust;
    save.dust += reward;
    save.runs = (save.runs || 0) + 1;
    run.completeReward = reward;
    run.completeNextId = lv.nextId || null;
    if (lv.nextId) save.selectedLevel = lv.nextId;
    saveGhostIfBest();
    saveGame();

    setText(el.completeTitle, lv.name);
    setText(el.completeScore, run.score);
    setText(el.completeDist, lv.target + ' м');
    setText(el.completeStars, run.stars);
    setText(el.completeTime, run.time.toFixed(1) + ' с');
    setText(el.completeBest, save.levels[lv.id].best);
    setText(el.completeDust, reward);
    el.completeNewRecord.classList.toggle('show', isRecord);
    let mh = '';
    for (let i = 0; i < 3; i++) {
      mh += '<span class="medal' + (i < earned ? ' on' : '') + '" style="animation-delay:' + (i * 0.14).toFixed(2) + 's"><svg class="ic"><use href="#i-star"></use></svg></span>';
    }
    el.completeMedals.innerHTML = mh;
    const notes = ['', 'Финиш! В следующий раз постарайся сохранить хотя бы два сердца.', 'Отличный забег! До идеала — сохранить все три сердца.', 'Безупречно: все три сердца целы!'];
    let completeNote = notes[earned];
    if (firstTime) completeNote += ' ⚡ Тайм-атака: +' + TIME_BONUS + ' пыли!';
    else if (timeHit) completeNote += ' ⚡ Пар пройден!';
    setText(el.completeNote, completeNote);
    const nextLv = run.completeNextId ? LEVEL_BY_ID[run.completeNextId] : null;
    const nextLabel = el.btnCompleteNext.querySelector('span');
    if (nextLabel) nextLabel.textContent = nextLv ? ('Дальше: ' + nextLv.name) : 'В меню';
    el.btnCompleteNext.dataset.next = run.completeNextId || '';

    el.hud.classList.remove('on');
    el.hint.classList.remove('on');
    el.zoneToast.classList.remove('on');
    el.power.classList.remove('on');
    el.goalbar.classList.add('off');
    SFX.setPaused(false);
    SFX.complete();
    haptic([20, 30, 20, 30, 70]);
    cam.shake = Math.max(cam.shake, 0.22);
    const cols = [[1.0, 0.84, 0.42], [1.0, 0.5, 0.8], [0.55, 0.9, 1.0], [0.65, 1.0, 0.75]];
    for (let i = 0; i < 4; i++) {
      burst(P.x + (rnd() - 0.5) * 2.2, P.y + 1.1 + rnd() * 1.0, 0, 16, cols[i % cols.length], [1, 1, 1], { speed: 4.2, life: 1.1, size: 0.36, grav: 4, up: 0.8, drag: 1.1 });
    }
    updateMenuUI();
    setScreen('complete');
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
    const lv = activeLevel || getSelectedLevel();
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
    saveGhostIfBest();
    saveGame();

    setText(el.overScore, run.score);
    setText(el.overDist, run.dist + ' м');
    setText(el.overStars, run.stars);
    setText(el.overCombo, '×' + run.bestMult);
    setText(el.overBest, save.best);
    setText(el.overDust, run.dust);
    el.overKicker.textContent = (lv && lv.target > 0) ? (lv.name + ' · забег окончен') : 'Забег окончен';
    el.overNewRecord.classList.toggle('show', isRecord);
    el.hud.classList.remove('on');
    el.hint.classList.remove('on');
    el.zoneToast.classList.remove('on');
    el.power.classList.remove('on');
    el.goalbar.classList.add('off');
    SFX.setPaused(false);
    updateMenuUI();
    setScreen('over');
  }

  function retryFromOver() {
    if (performance.now() - overAt < 350) return;
    SFX.ui();
    startRun(run.levelId);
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

  function openWorlds(from) {
    worldsReturn = from || 'menu';
    SFX.ui();
    renderWorlds();
    el.worldsDust.textContent = String(save.dust);
    setScreen('worlds');
  }
  function closeWorlds() {
    SFX.ui();
    if (worldsReturn === 'over') setScreen('over');
    else if (worldsReturn === 'complete') setScreen('complete');
    else setScreen('menu');
  }

  function renderWorlds() {
    const list = el.worldList;
    list.innerHTML = '';
    for (const lv of LEVELS) {
      const prog = save.levels[lv.id] || {};
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'world-card' + (save.selectedLevel === lv.id ? ' selected' : '') + (lv.noRing ? ' no-ring' : '') + (lv.cycle ? ' endless' : '');
      btn.dataset.id = lv.id;

      const e = lv.env;
      const vars = lv.cycle ? {
        sky1: '#1a1450', sky2: '#7a3a7a', planet: '#ffd66b', glow: 'rgba(255,214,107,0.75)',
        ring: 'rgba(255,255,255,0.82)', top: '#7ff2c7', side: '#b05aa8', crystal: '#ffd66b'
      } : {
        sky1: rgbCss(e.skyTop), sky2: rgbCss(e.skyBottom), planet: rgbCss(e.planetA),
        glow: rgbCss(e.planetB, 0.75), ring: rgbCss(e.ring), top: rgbCss(e.top), side: rgbCss(e.side), crystal: rgbCss(e.crystal)
      };
      btn.style.cssText = '--w-sky1:' + vars.sky1 + ';--w-sky2:' + vars.sky2 + ';--w-planet:' + vars.planet +
        ';--w-glow:' + vars.glow + ';--w-ring:' + vars.ring + ';--w-top:' + vars.top + ';--w-side:' + vars.side + ';--w-crystal:' + vars.crystal;

      const badges = [];
      if (lv.cycle) {
        badges.push('<span class="wbadge hot">все биомы</span>');
        badges.push('<span class="wbadge">без финиша</span>');
      } else {
        const low = lv.gravityScale < 0.97;
        badges.push('<span class="wbadge' + (low ? ' low-g' : '') + '">' + (low ? '↓ ' : '') + gravityText(lv.gravityScale).replace('гравитация ', '') + '</span>');
        if (lv.timePar > 0) badges.push('<span class="wbadge time' + (prog.timeBonus ? ' done' : '') + '">⚡ ' + lv.timePar + ' с' + (prog.timeBonus ? ' ✓' : '') + '</span>');
        if (lv.theme === 'ocean') badges.push('<span class="wbadge low-g">подводный мир</span>');
        if (lv.theme === 'ice') badges.push('<span class="wbadge low-g">скользкий лёд</span>');
        if (lv.crumbleChance >= 0.18) badges.push('<span class="wbadge hot">хрупкие острова</span>');
        if (lv.movingChance >= 0.2) badges.push('<span class="wbadge">подвижные острова</span>');
      }

      const medalsHtml = lv.cycle ? '' : [0, 1, 2].map((i) =>
        '<svg class="ic' + (i < (prog.medals || 0) ? ' on' : '') + '" viewBox="0 0 24 24" aria-hidden="true"><use href="#i-star"></use></svg>'
      ).join('');
      const best = lv.cycle ? save.best : (prog.best || 0);

      btn.setAttribute('aria-label', lv.name + (lv.cycle ? ', бесконечный забег' : ', финиш ' + lv.target + ' метров') + (save.selectedLevel === lv.id ? ', выбран' : ''));
      btn.innerHTML =
        '<span class="world-thumb"><span class="w-stars"></span><span class="world-planet"></span>' +
        '<span class="world-platform"></span><span class="world-crystal"></span><span class="world-crystal small"></span>' +
        '<span class="world-num">' + (lv.cycle ? '∞' : String(lv.number).padStart(2, '0')) + '</span>' +
        '<span class="world-goal">' + (lv.cycle ? '∞' : 'финиш ' + lv.target + ' м') + '</span></span>' +
        '<span class="world-info"><span class="world-head"><b>' + lv.name + '</b></span>' +
        '<span class="world-short">' + lv.short + '</span>' +
        '<span class="world-badges">' + badges.join('') + '</span>' +
        '<span class="world-foot">' +
        (lv.cycle ? '' : '<span class="world-medals" aria-hidden="true">' + medalsHtml + '</span>') +
        '<span class="world-best">' + (lv.cycle ? 'Рекорд' : 'Лучший счёт') + ': <b>' + best + '</b></span>' +
        '</span></span>';
      btn.addEventListener('click', () => { SFX.unlock(); SFX.ui(); startRun(lv.id); });
      list.appendChild(btn);
    }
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

  /* ------------------------------------------------------------------ *
   *  Настройки, звук, полноэкранный режим, установка PWA
   * ------------------------------------------------------------------ */
  const SETTINGS_DEFS = [
    { key: 'sound', icon: 'i-sound', title: 'Звук', desc: 'Все звуковые эффекты и музыка' },
    { key: 'music', icon: 'i-music', title: 'Музыка', desc: 'Космический эмбиент и ритм' },
    { key: 'ghostOn', icon: 'i-ghost', title: 'Призрак лучшего забега', desc: 'Полупрозрачный Луня показывает ваш лучший маршрут в выбранном мире' },
    { key: 'autoJump', icon: 'i-bolt', title: 'Авто-прыжок', desc: 'Помощник сам перепрыгивает пропасти и препятствия — для новичков' },
    { key: 'reduceFx', icon: 'i-fx', title: 'Меньше эффектов', desc: 'Меньше частиц, тряски, вспышек и анимаций' }
  ];
  function renderSettingsList() {
    if (!el.settingsList) return;
    el.settingsList.innerHTML = '';
    for (const def of SETTINGS_DEFS) {
      const row = document.createElement('button');
      row.type = 'button';
      row.className = 'setting-row';
      row.dataset.setting = def.key;
      row.setAttribute('role', 'switch');
      row.setAttribute('aria-checked', save[def.key] ? 'true' : 'false');
      row.setAttribute('aria-label', def.title);
      row.innerHTML =
        '<span class="setting-ico"><svg class="ic"><use href="#' + def.icon + '"></use></svg></span>' +
        '<span class="setting-text"><b>' + def.title + '</b><small>' + def.desc + '</small></span>' +
        '<span class="switch" aria-hidden="true"><i></i></span>';
      row.addEventListener('click', () => toggleSetting(def.key));
      el.settingsList.appendChild(row);
    }
    updateSettingsUI();
  }
  function updateSettingsUI() {
    if (el.settingsList) {
      el.settingsList.querySelectorAll('.setting-row').forEach((row) => {
        const key = row.dataset.setting;
        row.setAttribute('aria-checked', save[key] ? 'true' : 'false');
      });
    }
    document.body.classList.toggle('reduce-fx', !!save.reduceFx);
    updateFullscreenUI();
    updateInstallUI();
  }
  function applySoundSettings() {
    SFX.enabled = !!save.sound;
    SFX.setEnabled(!!save.sound);
    SFX.setMusicOn(!!save.music);
    updateSoundUI();
  }
  function toggleSound() {
    SFX.unlock();
    save.sound = !save.sound;
    applySoundSettings();
    saveGame();
    if (save.sound) SFX.ui();
    updateSettingsUI();
  }
  function toggleMusic() {
    SFX.unlock();
    save.music = !save.music;
    applySoundSettings();
    saveGame();
    if (save.music && save.sound) SFX.ui();
    updateSettingsUI();
  }
  function toggleSetting(key) {
    if (key === 'sound') { toggleSound(); return; }
    if (key === 'music') { toggleMusic(); return; }
    SFX.unlock();
    save[key] = !save[key];
    if (key === 'autoJump' && !save.autoJump) autoClear();
    if (key === 'reduceFx') document.body.classList.toggle('reduce-fx', !!save.reduceFx);
    saveGame();
    if (save.sound) SFX.ui();
    updateSettingsUI();
  }
  function openSettings(from) {
    settingsReturn = from || 'menu';
    SFX.ui();
    renderSettingsList();
    setScreen('settings');
  }
  function closeSettings() {
    SFX.ui();
    if (settingsReturn === 'pause') setScreen('pause'); else setScreen('menu');
  }

  function isStandalone() {
    return !!((window.matchMedia && window.matchMedia('(display-mode: standalone)').matches) || navigator.standalone === true);
  }
  const isIOSDevice = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  function updateInstallUI() {
    if (!el.btnInstall) return;
    const iosHint = isIOSDevice && !isStandalone();
    const show = !!(deferredInstallPrompt || iosHint);
    el.btnInstall.classList.toggle('d-none', !show);
    const label = el.btnInstall.querySelector('span');
    if (label) label.textContent = deferredInstallPrompt ? 'Установить игру' : (iosHint ? 'Установить на iPhone' : 'Установить игру');
  }
  function installApp() {
    SFX.unlock();
    if (deferredInstallPrompt) {
      const promptEvent = deferredInstallPrompt;
      deferredInstallPrompt = null;
      try { promptEvent.prompt(); } catch (e) { /* ignore */ }
      const choice = promptEvent.userChoice;
      if (choice && choice.then) {
        choice.then((c) => {
          if (c && c.outcome === 'accepted') showToast('Игра установлена — ищи Луня на главном экране!', 2600);
        }).catch(() => {});
      }
      updateInstallUI();
      return;
    }
    if (isIOSDevice && !isStandalone()) {
      showToast('Нажми «Поделиться» → «На экран „Домой“»', 4200);
      return;
    }
    showToast('Установка пока недоступна в этом браузере', 2200);
  }
  function isFullscreen() { return !!(document.fullscreenElement || document.webkitFullscreenElement); }
  function updateFullscreenUI() {
    if (!el.btnFullscreen) return;
    const supported = !!(document.documentElement.requestFullscreen || document.documentElement.webkitRequestFullscreen);
    el.btnFullscreen.classList.toggle('d-none', !supported);
    const label = el.btnFullscreen.querySelector('span');
    if (label) label.textContent = isFullscreen() ? 'Выйти из полного экрана' : 'Во весь экран';
  }
  function toggleFullscreen() {
    const doc = document, root = document.documentElement;
    if (isFullscreen()) {
      const exit = doc.exitFullscreen || doc.webkitExitFullscreen;
      if (exit) { try { const p = exit.call(doc); if (p && p.catch) p.catch(() => {}); } catch (e) { /* ignore */ } }
    } else {
      const req = root.requestFullscreen || root.webkitRequestFullscreen;
      if (req) {
        try {
          const p = req.call(root);
          if (p && p.catch) p.catch(() => showToast('Не удалось включить полноэкранный режим', 2200));
        } catch (e) { showToast('Не удалось включить полноэкранный режим', 2200); }
      }
    }
    setTimeout(updateFullscreenUI, 150);
  }
  function registerServiceWorker() {
    if (!('serviceWorker' in navigator)) return;
    if (/[?&]nosw=1/.test(location.search)) return;
    const doReg = () => { navigator.serviceWorker.register('./sw.js').catch(() => {}); };
    if (document.readyState === 'complete') doReg(); else window.addEventListener('load', doReg, { once: true });
  }

  function completeNext() {
    if (performance.now() - completeAt < 350) return;
    SFX.ui();
    const next = el.btnCompleteNext.dataset.next;
    if (next && LEVEL_BY_ID[next]) startRun(next); else showMenu();
  }

  /* ------------------------------------------------------------------ *
   *  Геймпад: A — прыжок/старт, Start — пауза, B — назад
   * ------------------------------------------------------------------ */
  function anyOverlayOpen() {
    return !el.screenGarage.classList.contains('hidden') ||
      !el.screenWorlds.classList.contains('hidden') ||
      !el.screenSettings.classList.contains('hidden');
  }
  function pollGamepad() {
    if (typeof navigator.getGamepads !== 'function') return;
    let pad = null;
    try {
      const pads = navigator.getGamepads();
      for (const p of pads) {
        if (p && p.connected) { pad = p; if (p.mapping === 'standard') break; }
      }
    } catch (e) { return; }
    if (!pad) {
      if (padPrev.a) { padPrev.a = false; if (input.source === 'gamepad') release('gamepad'); }
      padPrev.start = false; padPrev.b = false;
      return;
    }
    const a = !!(pad.buttons[0] && pad.buttons[0].pressed);
    const b = !!(pad.buttons[1] && pad.buttons[1].pressed);
    const start = !!(pad.buttons[9] && pad.buttons[9].pressed);
    const overlay = anyOverlayOpen();
    if (a !== padPrev.a) {
      padPrev.a = a;
      if (a) {
        if (!overlay) {
          if (mode === 'playing') { if (!input.down) press('gamepad'); }
          else if (mode === 'menu' && !el.screenMenu.classList.contains('hidden')) startRun();
          else if (mode === 'paused' && !el.screenPause.classList.contains('hidden')) resumeGame();
          else if (mode === 'over' && !el.screenOver.classList.contains('hidden')) retryFromOver();
          else if (mode === 'complete' && !el.screenComplete.classList.contains('hidden')) completeNext();
        }
      } else if (input.source === 'gamepad') release('gamepad');
    }
    if (start !== padPrev.start) {
      padPrev.start = start;
      if (start && !overlay) {
        if (mode === 'playing') pauseGame();
        else if (mode === 'paused') resumeGame();
        else if (mode === 'menu' && !el.screenMenu.classList.contains('hidden')) startRun();
        else if (mode === 'over' && !el.screenOver.classList.contains('hidden')) retryFromOver();
        else if (mode === 'complete' && !el.screenComplete.classList.contains('hidden')) completeNext();
      }
    }
    if (b !== padPrev.b) {
      padPrev.b = b;
      if (b) {
        if (!el.screenSettings.classList.contains('hidden')) closeSettings();
        else if (!el.screenGarage.classList.contains('hidden')) closeGarage();
        else if (!el.screenWorlds.classList.contains('hidden')) closeWorlds();
        else if (mode === 'playing') pauseGame();
        else if (mode === 'paused') resumeGame();
      }
    }
  }

  /* ------------------------------------------------------------------ *
   *  Карточка результата для сторис и Web Share
   * ------------------------------------------------------------------ */
  function fmtScore(n) {
    return String(Math.max(0, Math.round(Number(n) || 0))).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
  }
  function rrPath(ctx, x, y, w, h, r) {
    r = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.lineTo(x + w - r, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + r);
    ctx.lineTo(x + w, y + h - r);
    ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    ctx.lineTo(x + r, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - r);
    ctx.lineTo(x, y + r);
    ctx.quadraticCurveTo(x, y, x + r, y);
    ctx.closePath();
  }
  function starPath(ctx, cx, cy, outer, inner, points, rot) {
    ctx.beginPath();
    for (let i = 0; i < points * 2; i++) {
      const r = i % 2 ? inner : outer;
      const a = (rot === undefined ? -Math.PI / 2 : rot) + i * Math.PI / points;
      const x = cx + Math.cos(a) * r, y = cy + Math.sin(a) * r;
      if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    }
    ctx.closePath();
  }

  function drawShareBunny(ctx, cx, feetY, s, sk) {
    const fur = sk.fur, belly = sk.belly, ear = sk.ear, accent = sk.accent, ink = sk.ink, cheek = sk.cheek;
    const ell = (x, y, rx, ry, rot, fill) => {
      ctx.save(); ctx.translate(x, y); ctx.rotate(rot || 0);
      ctx.beginPath(); ctx.ellipse(0, 0, rx, ry, 0, 0, TAU);
      if (fill) { ctx.fillStyle = fill; ctx.fill(); }
      ctx.restore();
    };
    ctx.save();
    ctx.translate(cx, feetY);
    ctx.scale(s, s);
    /* тень на платформе */
    ctx.save(); ctx.globalAlpha = 0.25; ctx.fillStyle = '#000';
    ctx.beginPath(); ctx.ellipse(0, 0.05, 0.86, 0.16, 0, 0, TAU); ctx.fill(); ctx.restore();
    /* хвост, лапы */
    ell(-0.72, -0.8, 0.24, 0.24, 0, belly);
    ell(-0.4, -0.08, 0.34, 0.16, -0.05, accent);
    ell(0.42, -0.08, 0.34, 0.16, 0.05, accent);
    /* тело и живот */
    ell(0, -0.88, 0.74, 0.73, 0, fur);
    ctx.save(); ctx.globalAlpha = 0.22; ctx.fillStyle = '#fff';
    ctx.beginPath(); ctx.ellipse(-0.22, -1.17, 0.36, 0.22, -0.45, 0, TAU); ctx.fill(); ctx.restore();
    ell(0.1, -0.82, 0.43, 0.47, 0, belly);
    /* лапки: левая опущена, правая машет */
    ell(-0.73, -1.0, 0.16, 0.29, 0.35, fur);
    ell(0.83, -1.3, 0.16, 0.31, -0.78, fur);
    /* шарф */
    ctx.save(); ctx.fillStyle = accent;
    ctx.beginPath(); ctx.ellipse(0.02, -1.45, 0.5, 0.13, -0.05, 0, TAU); ctx.fill();
    ctx.save(); ctx.translate(-0.35, -1.43); ctx.rotate(-0.25);
    rrPath(ctx, -0.72, -0.09, 0.78, 0.18, 0.09); ctx.fill(); ctx.restore();
    ctx.save(); ctx.translate(-0.3, -1.38); ctx.rotate(0.22);
    rrPath(ctx, -0.55, -0.07, 0.6, 0.15, 0.075); ctx.fill(); ctx.restore();
    ctx.restore();
    /* уши */
    ell(-0.27, -2.88, 0.18, 0.58, -0.12, fur);
    ell(-0.28, -2.9, 0.085, 0.38, -0.12, ear);
    ell(0.38, -2.93, 0.18, 0.58, 0.16, fur);
    ell(0.39, -2.96, 0.085, 0.38, 0.16, ear);
    /* антенна */
    ctx.strokeStyle = accent; ctx.lineWidth = 0.055; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(0.06, -2.52); ctx.lineTo(-0.02, -3.02); ctx.stroke();
    /* голова */
    ell(0.08, -1.98, 0.68, 0.62, 0, fur);
    ctx.save(); ctx.globalAlpha = 0.18; ctx.fillStyle = '#fff';
    ctx.beginPath(); ctx.ellipse(-0.15, -2.22, 0.3, 0.17, -0.3, 0, TAU); ctx.fill(); ctx.restore();
    /* глаза */
    for (const ex of [-0.14, 0.31]) {
      ell(ex, -2.02, 0.12, 0.155, 0, '#fffaf5');
      ell(ex + 0.03, -2.015, 0.077, 0.104, 0, ink);
      ell(ex + 0.004, -2.05, 0.028, 0.032, 0, '#ffffff');
    }
    /* щёчки, нос, улыбка */
    ctx.save(); ctx.globalAlpha = 0.8;
    ell(-0.44, -1.82, 0.12, 0.07, 0, cheek);
    ell(0.57, -1.82, 0.12, 0.07, 0, cheek);
    ctx.restore();
    ctx.save(); ctx.globalAlpha = 0.85; ctx.fillStyle = ink;
    ctx.beginPath(); ctx.ellipse(0.075, -1.81, 0.045, 0.035, 0, 0, TAU); ctx.fill();
    ctx.globalAlpha = 0.55; ctx.strokeStyle = ink; ctx.lineWidth = 0.025;
    ctx.beginPath(); ctx.moveTo(0.075, -1.775); ctx.lineTo(0.075, -1.745);
    ctx.moveTo(0.075, -1.745); ctx.quadraticCurveTo(0.025, -1.72, 0.0, -1.75);
    ctx.moveTo(0.075, -1.745); ctx.quadraticCurveTo(0.125, -1.72, 0.15, -1.75); ctx.stroke();
    ctx.restore();
    /* звёздочка на антенне */
    ctx.save(); ctx.translate(-0.02, -3.12); ctx.rotate(0.15);
    ctx.fillStyle = '#ffd66b'; ctx.shadowColor = 'rgba(255,214,107,.8)'; ctx.shadowBlur = 0.25;
    starPath(ctx, 0, 0, 0.2, 0.085, 5, -Math.PI / 2); ctx.fill();
    ctx.restore();
    ctx.restore();
  }

  function buildShareCard(kind) {
    const W = 1080, H = 1350;
    const canvas = document.createElement('canvas');
    canvas.width = W; canvas.height = H;
    const ctx = canvas.getContext('2d');
    const lv = activeLevel || getSelectedLevel();
    const env = (activeLevel && !activeLevel.cycle) ? activeLevel.env : envAt(P.x);
    const sk = SKIN_BY_ID[save.skin] || SKIN_BY_ID.lunya;
    const isComplete = kind === 'complete';
    const score = run.score;
    const medals = isComplete ? (run.completeMedals || 1) : 0;

    /* фон */
    const bg = ctx.createLinearGradient(0, 0, 0, H);
    bg.addColorStop(0, rgbCss(env.skyTop));
    bg.addColorStop(0.6, rgbCss(env.skyBottom));
    bg.addColorStop(1, rgbCss(mixRgb(env.skyBottom, env.fog, 0.55)));
    ctx.fillStyle = bg; ctx.fillRect(0, 0, W, H);
    const glow = (gx, gy, gr, col, a) => {
      const g = ctx.createRadialGradient(gx, gy, 0, gx, gy, gr);
      g.addColorStop(0, rgbCss(col, a)); g.addColorStop(1, rgbCss(col, 0));
      ctx.fillStyle = g; ctx.fillRect(gx - gr, gy - gr, gr * 2, gr * 2);
    };
    glow(210, 300, 580, env.nebula, 0.28);
    glow(840, 520, 520, env.planetB, 0.22);

    /* звёзды */
    for (let i = 0; i < 120; i++) {
      const x = fhash(i, 101) * W, y = fhash(i, 102) * H * 0.8, r = 0.7 + fhash(i, 103) * 2.2;
      ctx.globalAlpha = 0.22 + fhash(i, 104) * 0.68;
      ctx.fillStyle = '#ffffff';
      ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fill();
    }
    ctx.globalAlpha = 1;

    /* планета в правом верхнем углу */
    const pr = 150, px = W - 190, py = 250;
    glow(px, py, pr * 2.2, env.planetB, 0.42);
    if (!(lv && lv.noRing)) {
      ctx.save(); ctx.translate(px, py); ctx.rotate(-0.38);
      ctx.strokeStyle = rgbCss(env.ring, 0.85); ctx.lineWidth = 15;
      ctx.beginPath(); ctx.ellipse(0, 0, pr * 1.75, pr * 0.43, 0, 0, TAU); ctx.stroke();
      ctx.strokeStyle = rgbCss(env.ring, 0.3); ctx.lineWidth = 5;
      ctx.beginPath(); ctx.ellipse(0, 0, pr * 2.05, pr * 0.55, 0, 0, TAU); ctx.stroke();
      ctx.restore();
    }
    const pg = ctx.createRadialGradient(px - pr * 0.35, py - pr * 0.4, pr * 0.1, px, py, pr);
    pg.addColorStop(0, rgbCss(mixRgb(env.planetA, [1, 1, 1], 0.35)));
    pg.addColorStop(0.55, rgbCss(env.planetA));
    pg.addColorStop(1, rgbCss(mixRgb(env.planetA, [0, 0, 0], 0.55)));
    ctx.fillStyle = pg; ctx.beginPath(); ctx.arc(px, py, pr, 0, TAU); ctx.fill();
    ctx.strokeStyle = rgbCss(env.rim, 0.35); ctx.lineWidth = 6;
    ctx.beginPath(); ctx.arc(px, py, pr + 4, 0, TAU); ctx.stroke();

    /* блик-полоса на планете */
    ctx.save(); ctx.globalAlpha = 0.12; ctx.fillStyle = '#fff';
    ctx.beginPath(); ctx.ellipse(px - pr * 0.35, py - pr * 0.42, pr * 0.35, pr * 0.16, -0.5, 0, TAU); ctx.fill(); ctx.restore();

    /* логотип */
    const lg = ctx.createLinearGradient(64, 70, 420, 160);
    lg.addColorStop(0, '#ffffff'); lg.addColorStop(0.45, '#ffe9b4'); lg.addColorStop(0.75, '#ffb7e0'); lg.addColorStop(1, '#b7a8ff');
    ctx.font = '900 98px "Arial Rounded MT Bold", "Trebuchet MS", "Segoe UI", sans-serif';
    ctx.textBaseline = 'alphabetic'; ctx.textAlign = 'left';
    ctx.save(); ctx.shadowColor = 'rgba(255,180,230,.35)'; ctx.shadowBlur = 30;
    ctx.fillStyle = lg; ctx.fillText('ЛУНЯ', 62, 155); ctx.restore();
    if ('letterSpacing' in ctx) ctx.letterSpacing = '8px';
    ctx.font = '800 24px "Trebuchet MS", "Segoe UI", sans-serif';
    ctx.fillStyle = 'rgba(255,255,255,.8)';
    ctx.fillText('ЗВЁЗДНЫЙ ПРЫЖОК', 68, 199);
    if ('letterSpacing' in ctx) ctx.letterSpacing = '0px';

    /* плашка с миром и статусом */
    const label = isComplete ? 'УРОВЕНЬ ПРОЙДЕН' : 'ЗАБЕГ ОКОНЧЕН';
    const pillText = lv.name.toUpperCase() + ' · ' + label;
    ctx.font = '800 25px "Trebuchet MS", "Segoe UI", sans-serif';
    const tw = ctx.measureText(pillText).width;
    const pillW = tw + 66, pillX = 64, pillY = 228, pillH = 52;
    rrPath(ctx, pillX, pillY, pillW, pillH, 26);
    ctx.fillStyle = rgbCss(env.accent, 0.16); ctx.fill();
    ctx.strokeStyle = rgbCss(env.accent, 0.5); ctx.lineWidth = 2; ctx.stroke();
    ctx.fillStyle = '#fff7e0';
    ctx.fillText(pillText, pillX + 33, pillY + 35);

    /* платформа */
    const platformY = 930;
    ctx.fillStyle = rgbCss(mixRgb(env.rock, env.fog, 0.5));
    ctx.beginPath();
    ctx.moveTo(0, platformY + 104);
    ctx.lineTo(W, platformY + 104);
    ctx.lineTo(W, platformY + 150);
    ctx.lineTo(W * 0.86, platformY + 132);
    ctx.lineTo(W * 0.74, platformY + 162);
    ctx.lineTo(W * 0.55, platformY + 134);
    ctx.lineTo(W * 0.36, platformY + 166);
    ctx.lineTo(W * 0.18, platformY + 130);
    ctx.lineTo(0, platformY + 150);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = rgbCss(env.top);
    ctx.fillRect(0, platformY, W, 64);
    ctx.fillStyle = rgbCss(env.edge, 0.9);
    ctx.fillRect(0, platformY - 6, W, 7);
    ctx.fillStyle = rgbCss(env.side);
    ctx.fillRect(0, platformY + 64, W, 42);
    /* стрелки на платформе */
    ctx.save(); ctx.strokeStyle = rgbCss(env.edge, 0.35); ctx.lineWidth = 8; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    for (const cx of [730, 845, 960]) {
      const cy = platformY + 33;
      ctx.beginPath(); ctx.moveTo(cx - 22, cy - 16); ctx.lineTo(cx + 6, cy); ctx.lineTo(cx - 22, cy + 16); ctx.stroke();
    }
    ctx.restore();
    /* пара кристаллов на платформе */
    const drawCrystal = (cx, cy, h, col) => {
      glow(cx, cy - h * 0.5, h * 2.1, col, 0.35);
      ctx.fillStyle = rgbCss(col, 0.92);
      ctx.beginPath(); ctx.moveTo(cx, cy - h); ctx.lineTo(cx + h * 0.23, cy - h * 0.25); ctx.lineTo(cx + h * 0.14, cy); ctx.lineTo(cx - h * 0.14, cy); ctx.lineTo(cx - h * 0.23, cy - h * 0.25); ctx.closePath(); ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,.35)';
      ctx.beginPath(); ctx.moveTo(cx, cy - h); ctx.lineTo(cx + h * 0.23, cy - h * 0.25); ctx.lineTo(cx + h * 0.05, cy - h * 0.16); ctx.closePath(); ctx.fill();
    };
    drawCrystal(88, platformY + 2, 78, env.crystal);
    drawCrystal(1000, platformY + 2, 62, env.accent);

    /* герой на платформе */
    glow(300, 760, 310, env.rim, 0.2);
    drawShareBunny(ctx, 298, platformY - 4, 128, sk);

    /* блок результата справа */
    const sx = 528;
    if ('letterSpacing' in ctx) ctx.letterSpacing = '5px';
    ctx.font = '800 22px "Trebuchet MS", "Segoe UI", sans-serif';
    ctx.fillStyle = 'rgba(255,255,255,.6)';
    ctx.fillText(label, sx, 348);
    if ('letterSpacing' in ctx) ctx.letterSpacing = '0px';
    ctx.font = '900 58px "Arial Rounded MT Bold", "Trebuchet MS", "Segoe UI", sans-serif';
    ctx.fillStyle = '#ffffff';
    ctx.fillText(lv.name, sx, 416);
    /* очки */
    const sg = ctx.createLinearGradient(sx, 440, sx + 450, 560);
    sg.addColorStop(0, '#ffffff'); sg.addColorStop(0.55, '#ffe6aa'); sg.addColorStop(1, '#ffb3de');
    ctx.save(); ctx.shadowColor = 'rgba(255,205,120,.35)'; ctx.shadowBlur = 26;
    ctx.font = '900 132px "Arial Rounded MT Bold", "Trebuchet MS", "Segoe UI", sans-serif';
    ctx.fillStyle = sg; ctx.fillText(fmtScore(score), sx, 552);
    ctx.restore();
    if ('letterSpacing' in ctx) ctx.letterSpacing = '6px';
    ctx.font = '800 23px "Trebuchet MS", "Segoe UI", sans-serif';
    ctx.fillStyle = 'rgba(255,255,255,.62)';
    ctx.fillText('ОЧКОВ', sx + 4, 594);
    if ('letterSpacing' in ctx) ctx.letterSpacing = '0px';

    if (isComplete) {
      for (let i = 0; i < 3; i++) {
        const mx = sx + 38 + i * 82, my = 662;
        ctx.save();
        if (i < medals) {
          glow(mx, my, 70, env.accent, 0.35);
          ctx.fillStyle = '#ffd66b'; ctx.beginPath(); ctx.arc(mx, my, 33, 0, TAU); ctx.fill();
          ctx.fillStyle = '#fff8e8'; starPath(ctx, mx, my + 1, 21, 9, 5, -Math.PI / 2); ctx.fill();
        } else {
          ctx.globalAlpha = 0.28; ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 3;
          ctx.beginPath(); ctx.arc(mx, my, 32, 0, TAU); ctx.stroke();
          starPath(ctx, mx, my + 1, 19, 8, 5, -Math.PI / 2); ctx.stroke();
        }
        ctx.restore();
      }
    }
    const statY = isComplete ? 726 : 662;
    const stats = isComplete
      ? [{ k: 'ДИСТАНЦИЯ', v: lv.target + ' м' }, { k: 'ЗВЁЗДЫ', v: String(run.stars) }, { k: 'ВРЕМЯ', v: run.time.toFixed(1) + ' с' }]
      : [{ k: 'ДИСТАНЦИЯ', v: run.dist + ' м' }, { k: 'ЗВЁЗДЫ', v: String(run.stars) }, { k: 'РЕКОРД', v: fmtScore(save.best) }];
    for (let i = 0; i < 3; i++) {
      const bx = sx + i * 158, bw = 146, bh = 94;
      rrPath(ctx, bx, statY, bw, bh, 20);
      ctx.fillStyle = 'rgba(255,255,255,.075)'; ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,.14)'; ctx.lineWidth = 1.5; ctx.stroke();
      ctx.font = '700 15px "Trebuchet MS", "Segoe UI", sans-serif';
      ctx.fillStyle = 'rgba(255,255,255,.52)';
      ctx.fillText(stats[i].k, bx + 16, statY + 33);
      ctx.font = '800 26px "Trebuchet MS", "Segoe UI", sans-serif';
      ctx.fillStyle = '#ffffff';
      ctx.fillText(stats[i].v, bx + 16, statY + 72);
    }

    /* нижняя плашка с призывом */
    const ctaY = 1066;
    rrPath(ctx, 56, ctaY, W - 112, 232, 34);
    ctx.fillStyle = 'rgba(8,10,32,.6)'; ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,.16)'; ctx.lineWidth = 2; ctx.stroke();
    ctx.textAlign = 'center';
    ctx.font = '900 39px "Arial Rounded MT Bold", "Trebuchet MS", "Segoe UI", sans-serif';
    ctx.fillStyle = '#ffffff';
    ctx.fillText('Попробуй побить мой результат!', W / 2, ctaY + 86);
    ctx.font = '800 29px "Trebuchet MS", "Segoe UI", sans-serif';
    ctx.fillStyle = rgbCss(env.accent, 0.98);
    const path = location.pathname.replace(/index\.html$/, '').replace(/\/?$/, '/');
    const displayUrl = (location.host ? location.host + path : 'dimono39.github.io/projects/lunya/').replace(/^www\./, '');
    ctx.fillText(displayUrl, W / 2, ctaY + 140);
    ctx.font = '600 21px "Trebuchet MS", "Segoe UI", sans-serif';
    ctx.fillStyle = 'rgba(255,255,255,.52)';
    ctx.fillText('7 миров · призрак лучшего забега · авто-прыжок', W / 2, ctaY + 190);
    ctx.textAlign = 'left';

    /* декоративные звёздочки */
    ctx.save();
    for (let i = 0; i < 14; i++) {
      const x = 60 + fhash(i, 201) * (W - 120), y = 250 + fhash(i, 202) * 760;
      const r = 5 + fhash(i, 203) * 9;
      ctx.globalAlpha = 0.16 + fhash(i, 204) * 0.25;
      ctx.fillStyle = i % 3 === 0 ? rgbCss(env.accent) : (i % 3 === 1 ? rgbCss(env.crystal) : '#ffffff');
      starPath(ctx, x, y, r, r * 0.45, 4, fhash(i, 205) * TAU); ctx.fill();
    }
    ctx.restore();
    return canvas;
  }

  function canvasToBlob(canvas) {
    const data = canvas.toDataURL('image/png');
    const bin = atob(data.split(',')[1]);
    const arr = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
    return new Blob([arr], { type: 'image/png' });
  }
  function downloadCanvas(canvas, name) {
    try {
      const blob = canvasToBlob(canvas);
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url; a.download = name || 'lunya-result.png';
      a.style.display = 'none';
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 4000);
    } catch (e) { /* ignore */ }
  }

  /* Поделиться результатом: картинка + текст. Web Share на телефонах, скачивание и буфер на ПК. */
  function shareResult(kind) {
    const lv = activeLevel || getSelectedLevel();
    const url = location.href.split('?')[0].split('#')[0];
    let text;
    if (kind === 'complete') {
      const earned = run.completeMedals || 1;
      text = 'Я прошёл уровень «' + lv.name + '» в игре «Луня — звёздный прыжок»: ' + run.score + ' очков, ' + earned + '★ из 3! Попробуй побить мой результат!';
    } else {
      text = 'Мой результат в «Луне — звёздный прыжок»: ' + run.score + ' очков и ' + run.dist + ' м';
      if (lv && lv.target > 0) text += ' в мире «' + lv.name + '»';
      text += '. Слабо побить?';
    }
    const full = text + ' ' + url;
    SFX.ui();
    let canvas = null;
    try { canvas = buildShareCard(kind); } catch (e) { canvas = null; }
    const fallback = () => {
      if (canvas) downloadCanvas(canvas, 'lunya-result.png');
      copyShareText(full, canvas ? 'Карточка сохранена, текст скопирован — отправляй друзьям!' : undefined);
    };
    if (!navigator.share) { fallback(); return; }
    let file = null;
    if (canvas) {
      try {
        const blob = canvasToBlob(canvas);
        file = new File([blob], 'lunya-result.png', { type: 'image/png' });
      } catch (e) { file = null; }
    }
    let canFiles = false;
    if (file && navigator.canShare) {
      try { canFiles = !!navigator.canShare({ files: [file] }); } catch (e) { canFiles = false; }
    }
    if (canFiles) {
      navigator.share({ files: [file], title: 'Луня — звёздный прыжок', text: text + ' ' + url }).catch((err) => {
        if (err && err.name === 'AbortError') return;
        /* Некоторые браузеры не умеют файлы — пробуем текстом, а карточку сохраняем. */
        if (canvas) downloadCanvas(canvas, 'lunya-result.png');
        navigator.share({ title: 'Луня — звёздный прыжок', text, url }).catch((err2) => {
          if (err2 && err2.name === 'AbortError') return;
          copyShareText(full, canvas ? 'Карточка сохранена, текст скопирован — отправляй друзьям!' : undefined);
        });
      });
    } else {
      if (canvas) downloadCanvas(canvas, 'lunya-result.png');
      navigator.share({ title: 'Луня — звёздный прыжок', text, url }).catch((err) => {
        if (err && err.name === 'AbortError') return;
        copyShareText(full, canvas ? 'Карточка сохранена, текст скопирован — отправляй друзьям!' : undefined);
      });
    }
  }
  function copyShareText(text, doneMsg) {
    const done = () => showToast(doneMsg || 'Результат скопирован — отправляй друзьям!', 2600);
    const legacy = () => {
      try {
        const ta = document.createElement('textarea');
        ta.value = text; ta.setAttribute('readonly', '');
        ta.style.position = 'fixed'; ta.style.left = '-9999px'; ta.style.opacity = '0';
        document.body.appendChild(ta); ta.select(); ta.setSelectionRange(0, text.length);
        const ok = document.execCommand('copy'); ta.remove();
        if (ok) done(); else showToast('Не удалось скопировать результат', 2400);
      } catch (e) { showToast('Не удалось скопировать результат', 2400); }
    };
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(done).catch(legacy);
    } else legacy();
  }

  /* ------------------------------------------------------------------ *
   *  События
   * ------------------------------------------------------------------ */
  const ACTION_KEYS = { Space: 1, ArrowUp: 1, KeyW: 1 };

  function bindEvents() {
    el.btnPlay.addEventListener('click', () => { SFX.unlock(); SFX.setMusicOn(!!save.music); SFX.ui(); startRun(); });
    el.btnRetry.addEventListener('click', () => { SFX.unlock(); retryFromOver(); });
    el.btnResume.addEventListener('click', () => resumeGame());
    el.btnRestart.addEventListener('click', () => { SFX.unlock(); SFX.setPaused(false); SFX.ui(); startRun(run.levelId); });
    el.btnPause.addEventListener('click', () => pauseGame());
    el.btnWorlds.addEventListener('click', () => { SFX.unlock(); openWorlds('menu'); });
    el.btnWorldsBack.addEventListener('click', () => closeWorlds());
    el.btnGarage.addEventListener('click', () => { SFX.unlock(); openGarage('menu'); });
    el.btnOverGarage.addEventListener('click', () => { SFX.unlock(); openGarage('over'); });
    el.btnGarageBack.addEventListener('click', () => closeGarage());
    el.btnOverMenu.addEventListener('click', () => { SFX.unlock(); SFX.ui(); showMenu(); });
    el.btnPauseMenu.addEventListener('click', () => { SFX.ui(); showMenu(); });
    el.btnCompleteNext.addEventListener('click', () => {
      SFX.unlock(); completeNext();
    });
    el.btnCompleteRetry.addEventListener('click', () => {
      if (performance.now() - completeAt < 350) return;
      SFX.unlock(); SFX.ui(); startRun(run.levelId);
    });
    el.btnCompleteWorlds.addEventListener('click', () => { SFX.unlock(); openWorlds('complete'); });
    el.btnOverShare.addEventListener('click', () => { SFX.unlock(); shareResult('over'); });
    el.btnCompleteShare.addEventListener('click', () => { SFX.unlock(); shareResult('complete'); });
    el.btnCompleteMenu.addEventListener('click', () => { SFX.unlock(); SFX.ui(); showMenu(); });
    el.btnSound.addEventListener('click', toggleSound);
    el.btnPauseSound.addEventListener('click', toggleSound);
    el.btnSettings.addEventListener('click', () => { SFX.unlock(); openSettings('menu'); });
    el.btnSettingsBack.addEventListener('click', closeSettings);
    el.btnPauseSettings.addEventListener('click', () => { SFX.ui(); openSettings('pause'); });
    el.btnInstall.addEventListener('click', installApp);
    el.btnFullscreen.addEventListener('click', () => { SFX.unlock(); SFX.ui(); toggleFullscreen(); });
    window.addEventListener('beforeinstallprompt', (e) => {
      e.preventDefault();
      deferredInstallPrompt = e;
      updateInstallUI();
    });
    window.addEventListener('appinstalled', () => {
      deferredInstallPrompt = null;
      updateInstallUI();
      showToast('Приложение установлено — ищи Луня на главном экране!', 2800);
    });
    document.addEventListener('fullscreenchange', updateFullscreenUI);
    document.addEventListener('webkitfullscreenchange', updateFullscreenUI);

    /* Выбор действия: удержание = прыжок */
    window.addEventListener('pointerdown', (e) => {
      SFX.unlock();
      if (e.pointerType === 'touch') { touchSeen = true; setTouchUI(true); }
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
        if (e.code === 'Space' && el.screenMenu && !el.screenMenu.classList.contains('hidden') && !anyOverlayOpen()) {
          e.preventDefault();
          SFX.ui();
          startRun();
          return;
        }
      }
      if (e.code === 'Escape' || e.code === 'KeyP') {
        if (!el.screenSettings.classList.contains('hidden')) { e.preventDefault(); closeSettings(); return; }
        if (!el.screenWorlds.classList.contains('hidden')) { e.preventDefault(); closeWorlds(); return; }
        if (!el.screenGarage.classList.contains('hidden')) { e.preventDefault(); closeGarage(); return; }
        if (mode === 'playing') { e.preventDefault(); pauseGame(); return; }
        if (mode === 'paused') { e.preventDefault(); resumeGame(); return; }
        if (mode === 'complete' || mode === 'over') { e.preventDefault(); SFX.ui(); showMenu(); return; }
      }
      if (e.code === 'Enter' && !e.repeat) {
        const garageOpen = !el.screenGarage.classList.contains('hidden');
        const worldsOpen = !el.screenWorlds.classList.contains('hidden');
        const settingsOpen = !el.screenSettings.classList.contains('hidden');
        if (mode === 'menu' && !garageOpen && !worldsOpen && !settingsOpen && !el.screenMenu.classList.contains('hidden')) {
          e.preventDefault(); SFX.ui(); startRun(); return;
        }
        if (mode === 'over' && !garageOpen && !worldsOpen && !settingsOpen && !el.screenOver.classList.contains('hidden')) {
          e.preventDefault(); retryFromOver(); return;
        }
        if (mode === 'complete' && !garageOpen && !worldsOpen && !settingsOpen && !el.screenComplete.classList.contains('hidden')) {
          e.preventDefault();
          completeNext();
          return;
        }
        if (mode === 'paused' && !garageOpen && !worldsOpen && !settingsOpen) {
          e.preventDefault(); resumeGame(); return;
        }
      }
      if (e.code === 'KeyF' && !e.repeat && tag !== 'INPUT' && tag !== 'TEXTAREA') {
        if (document.documentElement.requestFullscreen || document.documentElement.webkitRequestFullscreen) {
          e.preventDefault();
          toggleFullscreen();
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
  let debugFrozen = false;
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
    if (debugFrozen) { lastFrame = 0; return; }
    if (!lastFrame) lastFrame = now;
    const rawDt = clamp((now - lastFrame) / 1000, 0.0005, 0.1);
    lastFrame = now;
    const dt = Math.min(rawDt, 0.05);

    advance(dt);
    pollGamepad();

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
    activeLevel = getSelectedLevel();
    applyLevelPhysics(activeLevel);
    resetWorld();
    resetPlayer();
    resetRun();
    mode = 'menu';
    cam.x = 0; cam.y = 0; cam.blend = 0; cam.targetBlend = 0;
    applySoundSettings();
    updateHeartsDOM();
    updateMenuUI();
    renderSkinList();
    renderWorlds();
    renderSettingsList();
    updateSettingsUI();
    registerServiceWorker();
    setScreen('menu');
    bindEvents();
    requestAnimationFrame(frame);
  }

  /* Небольшой отладочный API — помогает тестировать игру в браузере. */
  window.__lunya = {
    get mode() { return mode; },
    get state() {
      return {
        mode, x: P.x, y: P.y, vy: P.vy, onGround: P.onGround, airJumps: P.airJumps, health: P.health, shield: P.shield, power: P.power,
        invuln: P.invuln, dead: P.dead, score: run.score, dist: run.dist, bonus: run.bonus, dust: run.dust, stars: run.stars,
        chain: run.chain, mult: run.mult, bestMult: run.bestMult, speed: run.speed, zone: run.zone, skip: run.skip,
        best: save.best, bestDist: save.bestDist, dustTotal: save.dust, skin: save.skin, sound: save.sound,
        music: save.music, ghostOn: save.ghostOn, autoJump: save.autoJump, reduceFx: save.reduceFx,
        ghostVisible: run.ghostVisible, ghostSamples: run.ghostSamples.length / 2, ghostCount: Object.keys(save.ghosts).length,
        autoPlan: !!auto.plan, theme: currentTheme,
        platforms: world.platforms.length, starsCount: world.stars.length, obstacles: world.obstacles.length, enemies: world.enemies.length,
        bg: world.bg.length, particles: world.particles.length, blend: cam.blend, time: run.time,
        level: activeLevel ? activeLevel.id : null, selectedLevel: save.selectedLevel,
        goalX: world.goal ? world.goal.x : 0, goalReady: !!(world.goal && world.goal.platform),
        runLevel: run.levelId, completeNext: run.completeNextId
      };
    },
    get P() { return P; },
    get run() { return run; },
    get world() { return world; },
    get cam() { return cam; },
    get save() { return save; },
    get input() { return input; },
    get quality() { return quality; },
    get audio() { return SFX; },
    get view() { return view; },
    get level() { return activeLevel; },
    get levels() { return save.levels; },
    freeze: (on) => { debugFrozen = !!on; lastFrame = 0; },
    stepRender: (dt) => {
      if (!debugFrozen) return false;
      dt = dt || 1 / 60;
      advance(dt); updateCamera(dt); updateHud(); render(); drawFx();
      return true;
    },
    CFG, start: startRun, menu: showMenu, press, release, pause: pauseGame, resume: resumeGame,
    step: (dt, n) => {
      dt = dt || 1 / 60; n = n || 1;
      for (let i = 0; i < n; i++) { advance(dt); updateCamera(dt); }
      updateHud();
    },
    openGarage: () => openGarage('menu'), closeGarage,
    openWorlds: () => openWorlds('menu'), closeWorlds,
    openSettings: () => openSettings(mode === 'paused' ? 'pause' : 'menu'), closeSettings,
    toggleSetting,
    setSetting: (k, v) => {
      if (k === 'sound') { if (save.sound !== !!v) toggleSound(); return; }
      if (k === 'music') { if (save.music !== !!v) toggleMusic(); return; }
      if (SETTINGS_DEFS.some((d) => d.key === k) && !!save[k] !== !!v) toggleSetting(k);
    },
    buildShareCard: (kind) => buildShareCard(kind || 'over').toDataURL('image/png'),
    shareResult,
    setSkin: (id) => { if (SKIN_BY_ID[id]) { if (!save.owned.includes(id)) save.owned.push(id); save.skin = id; skin = SKIN_BY_ID[id]; saveGame(); updateMenuUI(); renderSkinList(); } },
    giveDust: (n) => { save.dust = Math.max(0, save.dust + n); saveGame(); updateMenuUI(); renderSkinList(); },
    setSound: (on) => { if (save.sound !== !!on) toggleSound(); },
    resetSave: () => {
      save = freshSave(); skin = SKIN_BY_ID.lunya; activeLevel = getSelectedLevel(); applyLevelPhysics(activeLevel);
      applySoundSettings(); saveGame(); updateMenuUI(); renderSkinList(); renderWorlds(); renderSettingsList();
    },
    resize
  };

  init();
})();
