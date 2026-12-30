/*
 * БРОНЕФРОНТ — 2D-рендерер «ШТАБ».
 * Светлая тактическая карта: бумага, топография, чернила, сигнальный оранжевый.
 * Canvas 2D, без внешних зависимостей. Контракт интерфейса — CONTRACT.md §5 / §5.1.
 *
 * Архитектура:
 *   - статическая карта (бумага, тополинии, сетка, штампы) запекается в offscreen-канвас;
 *     туда же ложатся несмываемые следы боя: воронки, подпалины, обломки, колеи;
 *   - укрытия — заранее отрисованные спрайты (тень рисуется отдельно, в мировых координатах);
 *   - танки, снаряды, дым, прицел и частицы рисуются векторно каждый кадр;
 *   - HUD/ретикл — DOM (main), здесь только мировые маркеры: HP врагов, плита босса,
 *     подписи очереди спавна, указатели целей за краем экрана.
 * Рендерер не мутирует game и не держит собственный RAF-цикл.
 */
import { ARENA, OBSTACLES, OBSTACLE_TYPES, TANKS, ENEMIES, GATES } from './content.js';

/* ══════════════════════════════════════════════════════════════════════════
 *  Константы и утилиты
 * ══════════════════════════════════════════════════════════════════════════ */

const TAU = Math.PI * 2;
const W = ARENA.width;
const H = ARENA.height;
const F_DISPLAY = '"Oswald", "Bahnschrift", "Arial Narrow", "Segoe UI", sans-serif';
const F_MONO = '"IBM Plex Mono", "Consolas", "Courier New", monospace';
const F_SANS = '"Manrope", "Segoe UI", "Arial", sans-serif';

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const lerp = (a, b, t) => a + (b - a) * t;
const num = (v, d = 0) => (typeof v === 'number' && Number.isFinite(v) ? v : d);
const easeOut = (t) => 1 - (1 - t) * (1 - t);
const easeOutCubic = (t) => 1 - Math.pow(1 - t, 3);
const smooth = (t) => t * t * (3 - 2 * t);

const C = {
  ink: '#1c201a',
  inkSoft: '#34382e',
  paper: '#d9cfb8',
  paperLight: '#ece4cf',
  orange: '#ef5c2c',
  orangeHi: '#ff8a4e',
  amber: '#f2b13c',
  red: '#d9442f',
  redDeep: '#a02c1e',
  heal: '#5f8f48',
  brass: '#b58c48'
};

function hashStr(s) {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function mulberry32(a) {
  a = a >>> 0;
  return function () {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function rgba(hex, a = 1) {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
}

/** Скруглённый прямоугольник как путь (без зависимости от ctx.roundRect). */
function rr(ctx, x, y, w, h, r) {
  const rad = Math.min(Math.abs(r), Math.abs(w) / 2, Math.abs(h) / 2);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.lineTo(x + w - rad, y);
  ctx.arcTo(x + w, y, x + w, y + rad, rad);
  ctx.lineTo(x + w, y + h - rad);
  ctx.arcTo(x + w, y + h, x + w - rad, y + h, rad);
  ctx.lineTo(x + rad, y + h);
  ctx.arcTo(x, y + h, x, y + h - rad, rad);
  ctx.lineTo(x, y + rad);
  ctx.arcTo(x, y, x + rad, y, rad);
  ctx.closePath();
}

/** Полигон по массиву точек [x,y]. */
function poly(ctx, pts) {
  ctx.beginPath();
  for (let i = 0; i < pts.length; i++) {
    if (i === 0) ctx.moveTo(pts[i][0], pts[i][1]);
    else ctx.lineTo(pts[i][0], pts[i][1]);
  }
  ctx.closePath();
}

/** Замкнутая сглаженная «клякса» через середины рёбер. */
function smoothClosed(ctx, pts) {
  const n = pts.length;
  ctx.beginPath();
  const mx = (pts[n - 1][0] + pts[0][0]) / 2;
  const my = (pts[n - 1][1] + pts[0][1]) / 2;
  ctx.moveTo(mx, my);
  for (let i = 0; i < n; i++) {
    const p = pts[i];
    const q = pts[(i + 1) % n];
    ctx.quadraticCurveTo(p[0], p[1], (p[0] + q[0]) / 2, (p[1] + q[1]) / 2);
  }
  ctx.closePath();
}

/** Открытая сглаженная кривая (Catmull-Rom → quadratic). */
function smoothOpen(ctx, pts) {
  if (!pts.length) return;
  ctx.beginPath();
  ctx.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length - 1; i++) {
    const p = pts[i];
    const q = pts[i + 1];
    ctx.quadraticCurveTo(p[0], p[1], (p[0] + q[0]) / 2, (p[1] + q[1]) / 2);
  }
  const last = pts[pts.length - 1];
  ctx.lineTo(last[0], last[1]);
}

/** Текст с разрядкой; возвращает ширину. */
function spacedText(ctx, text, x, y, spacing = 0, align = 'left') {
  if (!spacing) {
    const prev = ctx.textAlign;
    ctx.textAlign = align;
    ctx.fillText(text, x, y);
    ctx.textAlign = prev;
    return ctx.measureText(text).width;
  }
  const widths = [];
  let total = 0;
  for (const ch of text) {
    const w = ctx.measureText(ch).width + spacing;
    widths.push(w);
    total += w;
  }
  total -= spacing;
  let cx = align === 'center' ? x - total / 2 : align === 'right' ? x - total : x;
  const prev = ctx.textAlign;
  ctx.textAlign = 'left';
  let i = 0;
  for (const ch of text) {
    ctx.fillText(ch, cx, y);
    cx += widths[i++];
  }
  ctx.textAlign = prev;
  return total;
}

/* ─────────── Палитры и силуэты машин ─────────── */

/**
 * Спецификации силуэтов. Размеры — в мировых единицах (танк смотрит вдоль +x).
 * hullL/hullW — габарит корпуса с гусеницами; turretL/turretW — габарит башни;
 * gunLen — длина ствола от центра башни; pivot — смещение башни вперёд по корпусу.
 */
const SPECS = {
  strela: {
    hullL: 60, hullW: 42, trackW: 9.4, trackOver: 2.6, shape: 'hex',
    turretL: 28, turretW: 25, turretShape: 'hex', gunLen: 37, gunW: 4.5, brake: 6.5, pivot: 2,
    band: 5.4, num: '01'
  },
  bastion: {
    hullL: 72, hullW: 54, trackW: 12, trackOver: 3.2, shape: 'heavy',
    turretL: 32, turretW: 32, turretShape: 'heavy', gunLen: 42, gunW: 6.3, brake: 8.6, pivot: 3,
    band: 6.6, num: '02'
  },
  osa: {
    hullL: 54, hullW: 36, trackW: 7.6, trackOver: 2.2, shape: 'arrow',
    turretL: 23, turretW: 21, turretShape: 'arrow', gunLen: 37, gunW: 3.6, brake: 5.6, pivot: 1,
    band: 4.4, num: '03'
  },
  scout: {
    hullL: 48, hullW: 34, trackW: 7.6, trackOver: 2.2, shape: 'wedge',
    turretL: 19, turretW: 19, turretShape: 'wedge', gunLen: 24, gunW: 3.2, brake: 3.4, pivot: 1,
    num: 'Р-1'
  },
  line: {
    hullL: 58, hullW: 42, trackW: 10, trackOver: 2.6, shape: 'hex',
    turretL: 25, turretW: 26, turretShape: 'hex', gunLen: 33, gunW: 4.4, brake: 6.2, pivot: 2,
    num: 'Л-2'
  },
  heavy: {
    hullL: 74, hullW: 56, trackW: 12.2, trackOver: 3.2, shape: 'heavy',
    turretL: 32, turretW: 33, turretShape: 'heavy', gunLen: 38, gunW: 6.2, brake: 8.2, pivot: 3,
    num: 'Т-3'
  },
  mortar: {
    hullL: 56, hullW: 44, trackW: 10, trackOver: 2.6, shape: 'box',
    turretL: 22, turretW: 26, turretShape: 'box', gunLen: 27, gunW: 9.4, brake: 3.4, pivot: 0,
    mortar: true, num: 'Г-4'
  },
  goliath: {
    hullL: 112, hullW: 86, trackW: 17, trackOver: 4, shape: 'goliath',
    turretL: 58, turretW: 60, turretShape: 'goliath', gunLen: 52, gunW: 5.8, brake: 9.2, pivot: 6,
    boss: true, num: 'G-01'
  }
};

const PAL = {
  strela: {
    hullTop: '#e4dbb6', hullMid: '#c6bd93', hullDark: '#928d6c',
    turretTop: '#e8dfbc', turretMid: '#cbc29a', turretDark: '#999374',
    track: '#24261f', trackHub: '#3d4037', trackMark: 'rgba(214,208,186,0.24)',
    ink: '#191c16', steel: '#6e7061', brake: '#4b4d43', steelHi: 'rgba(255,248,224,0.32)',
    accent: '#ef5c2c', accentDark: '#a5361a', detail: 'rgba(32,34,27,0.55)', plate: 'rgba(236,229,208,0.16)'
  },
  bastion: {
    hullTop: '#d3caa4', hullMid: '#b3aa82', hullDark: '#827d60',
    turretTop: '#d8cfa9', turretMid: '#b8af87', turretDark: '#878264',
    track: '#21231d', trackHub: '#3a3d35', trackMark: 'rgba(214,208,186,0.24)',
    ink: '#191c16', steel: '#66685a', brake: '#44463d', steelHi: 'rgba(255,248,224,0.30)',
    accent: '#ef5c2c', accentDark: '#a5361a', detail: 'rgba(30,32,26,0.58)', plate: 'rgba(236,229,208,0.16)'
  },
  osa: {
    hullTop: '#e9e0be', hullMid: '#cdc49b', hullDark: '#9b9674',
    turretTop: '#ede4c3', turretMid: '#d0c7a0', turretDark: '#a09a7b',
    track: '#252720', trackHub: '#41443b', trackMark: 'rgba(214,208,186,0.26)',
    ink: '#191c16', steel: '#747667', brake: '#4f5147', steelHi: 'rgba(255,248,224,0.34)',
    accent: '#ef5c2c', accentDark: '#a5361a', detail: 'rgba(32,34,27,0.5)', plate: 'rgba(236,229,208,0.16)'
  },
  scout: {
    hullTop: '#6b6b5d', hullMid: '#4d4e44', hullDark: '#30312b',
    turretTop: '#727162', turretMid: '#535349', turretDark: '#36372f',
    track: '#1b1d18', trackHub: '#34362f', trackMark: 'rgba(190,182,158,0.2)',
    ink: '#121410', steel: '#55574c', brake: '#2c2e28', steelHi: 'rgba(255,246,220,0.22)',
    accent: '#e8482f', accentDark: '#8f2818', detail: 'rgba(12,14,11,0.55)', plate: 'rgba(230,220,196,0.1)', rust: '#8f5636'
  },
  line: {
    hullTop: '#65655a', hullMid: '#484940', hullDark: '#2d2e28',
    turretTop: '#6c6b5d', turretMid: '#4e4e45', turretDark: '#33342c',
    track: '#1b1d18', trackHub: '#33352e', trackMark: 'rgba(190,182,158,0.2)',
    ink: '#121410', steel: '#55574c', brake: '#2d2f29', steelHi: 'rgba(255,246,220,0.22)',
    accent: '#e8482f', accentDark: '#8f2818', detail: 'rgba(12,14,11,0.55)', plate: 'rgba(230,220,196,0.1)', rust: '#95593a'
  },
  heavy: {
    hullTop: '#6a5948', hullMid: '#4b3f33', hullDark: '#2e2822',
    turretTop: '#705e4b', turretMid: '#514336', turretDark: '#352d26',
    track: '#191713', trackHub: '#322d26', trackMark: 'rgba(196,182,156,0.2)',
    ink: '#120f0c', steel: '#575247', brake: '#2c2924', steelHi: 'rgba(255,244,214,0.22)',
    accent: '#ea4a30', accentDark: '#8f2818', detail: 'rgba(12,10,8,0.58)', plate: 'rgba(230,214,186,0.1)', rust: '#a05a32'
  },
  mortar: {
    hullTop: '#6c644c', hullMid: '#4c4736', hullDark: '#302d24',
    turretTop: '#71684e', turretMid: '#504a38', turretDark: '#353126',
    track: '#1b1c17', trackHub: '#34352c', trackMark: 'rgba(196,186,158,0.2)',
    ink: '#121310', steel: '#565242', brake: '#2d2b23', steelHi: 'rgba(255,244,214,0.22)',
    accent: '#ea4a30', accentDark: '#8f2818', detail: 'rgba(12,12,9,0.56)', plate: 'rgba(232,220,190,0.1)', rust: '#99603a'
  },
  goliath: {
    hullTop: '#575049', hullMid: '#3c3732', hullDark: '#23201d',
    turretTop: '#5c544c', turretMid: '#403a35', turretDark: '#272320',
    track: '#151310', trackHub: '#2f2a25', trackMark: 'rgba(196,180,152,0.18)',
    ink: '#0f0d0b', steel: '#4e4a43', brake: '#282521', steelHi: 'rgba(255,240,208,0.2)',
    accent: '#f04a2d', accentDark: '#8a2416', glow: '#ff6a36', detail: 'rgba(8,7,6,0.62)', plate: 'rgba(236,216,180,0.1)', rust: '#9c4a2d'
  }
};

function hullPoints(shape, hl, hw) {
  switch (shape) {
    case 'arrow':
      return [[-hl * 0.92, -hw * 0.6], [-hl * 0.7, -hw * 0.94], [hl * 0.42, -hw * 0.94], [hl * 0.8, -hw * 0.62], [hl * 0.99, 0],
        [hl * 0.8, hw * 0.62], [hl * 0.42, hw * 0.94], [-hl * 0.7, hw * 0.94], [-hl * 0.92, hw * 0.6], [-hl * 0.99, 0]];
    case 'heavy':
      return [[-hl * 0.9, -hw * 0.66], [-hl * 0.68, -hw * 0.98], [hl * 0.62, -hw * 0.98], [hl * 0.96, -hw * 0.7], [hl * 1.02, hw * 0.7],
        [hl * 0.62, hw * 0.98], [-hl * 0.68, hw * 0.98], [-hl * 0.9, hw * 0.66]];
    case 'wedge':
      return [[-hl * 0.86, -hw * 0.66], [-hl * 0.6, -hw * 0.98], [hl * 0.34, -hw * 0.94], [hl * 0.72, -hw * 0.62], [hl * 0.98, -hw * 0.24],
        [hl * 0.98, hw * 0.24], [hl * 0.72, hw * 0.62], [hl * 0.34, hw * 0.94], [-hl * 0.6, hw * 0.98], [-hl * 0.86, hw * 0.66]];
    case 'box':
      return [[-hl * 0.9, -hw * 0.82], [-hl * 0.7, -hw], [hl * 0.62, -hw * 0.94], [hl * 0.96, -hw * 0.58], [hl * 0.96, hw * 0.58],
        [hl * 0.62, hw * 0.94], [-hl * 0.7, hw], [-hl * 0.9, hw * 0.82]];
    case 'goliath':
      return [[-hl * 0.86, -hw * 0.6], [-hl * 0.68, -hw * 0.9], [-hl * 0.14, -hw * 0.98], [hl * 0.36, -hw * 0.98], [hl * 0.76, -hw * 0.72],
        [hl * 0.9, -hw * 0.5], [hl * 1.02, -hw * 0.3], [hl * 1.02, hw * 0.3], [hl * 0.9, hw * 0.5], [hl * 0.76, hw * 0.72],
        [hl * 0.36, hw * 0.98], [-hl * 0.14, hw * 0.98], [-hl * 0.68, hw * 0.9], [-hl * 0.86, hw * 0.6]];
    default:
      return [[-hl * 0.94, -hw * 0.7], [-hl * 0.74, -hw * 0.98], [hl * 0.3, -hw * 0.98], [hl * 0.66, -hw * 0.78], [hl * 0.98, -hw * 0.42],
        [hl * 0.98, hw * 0.42], [hl * 0.66, hw * 0.78], [hl * 0.3, hw * 0.98], [-hl * 0.74, hw * 0.98], [-hl * 0.94, hw * 0.7]];
  }
}

function turretPoints(shape, tl, tw) {
  switch (shape) {
    case 'heavy':
      return [[tl * 0.96, -tw * 0.45], [tl * 0.66, -tw * 0.86], [-tl * 0.2, -tw * 0.98], [-tl * 0.86, -tw * 0.8], [-tl, 0],
        [-tl * 0.86, tw * 0.8], [-tl * 0.2, tw * 0.98], [tl * 0.66, tw * 0.86], [tl * 0.96, tw * 0.45]];
    case 'arrow':
      return [[tl, -tw * 0.2], [tl * 0.6, -tw * 0.78], [-tl * 0.25, -tw * 0.96], [-tl * 0.92, -tw * 0.55], [-tl, 0],
        [-tl * 0.92, tw * 0.55], [-tl * 0.25, tw * 0.96], [tl * 0.6, tw * 0.78], [tl, tw * 0.2]];
    case 'wedge':
      return [[tl * 0.95, -tw * 0.3], [tl * 0.5, -tw * 0.86], [-tl * 0.35, -tw * 0.96], [-tl * 0.95, -tw * 0.5], [-tl, 0],
        [-tl * 0.95, tw * 0.5], [-tl * 0.35, tw * 0.96], [tl * 0.5, tw * 0.86], [tl * 0.95, tw * 0.3]];
    case 'goliath':
      return [[tl * 0.92, -tw * 0.42], [tl * 0.7, -tw * 0.78], [tl * 0.2, -tw * 0.94], [-tl * 0.5, -tw * 0.96], [-tl * 0.92, -tw * 0.7], [-tl, 0],
        [-tl * 0.92, tw * 0.7], [-tl * 0.5, tw * 0.96], [tl * 0.2, tw * 0.94], [tl * 0.7, tw * 0.78], [tl * 0.92, tw * 0.42]];
    case 'box':
      return [[-tl * 0.86, -tw * 0.66], [-tl * 0.2, -tw * 0.98], [tl * 0.66, -tw * 0.84], [tl * 0.96, -tw * 0.34], [tl * 0.96, tw * 0.34],
        [tl * 0.66, tw * 0.84], [-tl * 0.2, tw * 0.98], [-tl * 0.86, tw * 0.66]];
    default: // hex
      return [[tl, -tw * 0.26], [tl * 0.58, -tw * 0.84], [-tl * 0.3, -tw * 0.98], [-tl * 0.9, -tw * 0.64], [-tl, 0],
        [-tl * 0.9, tw * 0.64], [-tl * 0.3, tw * 0.98], [tl * 0.58, tw * 0.84], [tl, tw * 0.26]];
  }
}

/* ══════════════════════════════════════════════════════════════════════════
 *  Render2D
 * ══════════════════════════════════════════════════════════════════════════ */

export class Render2D {
  constructor(canvas, { quality = 'high' } = {}) {
    if (!canvas || typeof canvas.getContext !== 'function') throw new Error('Render2D: canvas element is required');
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d', { alpha: false });
    if (!this.ctx) throw new Error('Render2D: Canvas 2D context is not available');
    this.quality = ['low', 'medium', 'high'].includes(quality) ? quality : 'high';
    this.destroyed = false;

    /* размеры/камера */
    this._rawW = 0; this._rawH = 0; this._rawDpr = 1;
    this._w = 0; this._h = 0; this._dpr = 1;
    this.zoom = 0.95;
    this._vs = 1;                       // визуальный масштаб танков (читаемость на мобильном)
    this.cam = { x: W / 2, y: H / 2 };
    this._camReady = false;
    this._look = { x: 0, y: 0 };
    this.shake = 0; this.shakeX = 0; this.shakeY = 0;
    this.time = 0; this.animT = 0; this.dt = 0;
    this.reduced = false; this.paused = false;
    this.aim = null;

    /* кэши */
    this._sprite = {};
    this._map = null; this._mapCtx = null; this._mapScale = 0;
    this._objSprites = new Map(); this._objScale = 0;
    this._desk = null; this._vigGrad = null; this._dmgGrad = null; this._alertGrad = null;
    this._grainPattern = null; this._tile = 0;
    this._fontsHooked = false;

    /* состояние сцены (читается из game, никогда не мутируется) */
    this.player = null;
    this.enemies = [];
    this.obstacles = [];
    this.shells = [];
    this.smokes = [];
    this.pickups = [];
    this.pending = [];
    this._lastGame = null;
    this._gamePhase = 'idle';

    /* визуальная память по id */
    this._unitState = new Map();
    this._playerState = this._newUnitState();
    this._spawnMeta = new Map();
    this._pickupMeta = new Map();
    this._shellMeta = new Map();
    this._deadObstacles = new Set();
    this._deathFxDone = new Set();
    this._seenEnemies = new Set();
    this._enemyLast = new Map();
    this._wreckT0 = 0;

    /* эффекты */
    this.parts = [];
    this.texts = [];
    this.emitters = [];
    this._craters = [];
    this._wrecks = [];
    this._flash = 0;
    this._damageFlash = 0;
    this._whiteFlash = 0;
    this._alertFlash = 0;
    this._waveT0 = -99;
    this._bossVolleyT0 = -99;
    this._emitAcc = { playerSmoke: 0, rage: 0 };

    this._buildBlobSprites();
    this._applySize(
      Math.max(1, Math.round(canvas.clientWidth || 960)),
      Math.max(1, Math.round(canvas.clientHeight || 600)),
      (typeof window !== 'undefined' && window.devicePixelRatio) || 1
    );

    // Если шрифты ещё грузятся — перепекаем карту/спрайты, когда они будут готовы.
    if (typeof document !== 'undefined' && document.fonts && document.fonts.ready) {
      this._fontsHooked = true;
      document.fonts.ready.then(() => {
        if (this.destroyed) return;
        this._bakeMap();
        this._buildObstacleSprites();
      }).catch(() => {});
    }
  }

  /* ───────────────────────── публичный интерфейс ───────────────────────── */

  resize(width, height, dpr) {
    if (this.destroyed) return;
    this._applySize(width, height, dpr);
  }

  /** 'low' | 'medium' | 'high' — применяется на лету (DPR, плотность частиц, детализация). */
  setQuality(quality) {
    if (this.destroyed) return;
    const q = ['low', 'medium', 'high'].includes(quality) ? quality : null;
    if (!q || q === this.quality) return;
    this.quality = q;
    const cap = this._partCap();
    if (this.parts.length > cap) this.parts.splice(0, this.parts.length - cap);
    this._applySize(this._rawW, this._rawH, this._rawDpr);
    if (this._lastGame) this.render(this._lastGame, 0, { time: this.time, aim: this.aim || undefined, paused: true, reducedMotion: this.reduced });
  }

  /** Экранные CSS-координаты → мировая точка на земле (в пределах арены). */
  screenToWorld(screenX, screenY, game) {
    if (this.destroyed) return { x: W / 2, y: H / 2 };
    if (!this._camReady) this._snapCamera(game || this._lastGame);
    const z = this.zoom || 0.9;
    const sx = num(screenX, this._w / 2);
    const sy = num(screenY, this._h / 2);
    const wx = this.cam.x + (sx - this._w / 2 - (this._camReady ? this.shakeX : 0)) / z;
    const wy = this.cam.y + (sy - this._h / 2 - (this._camReady ? this.shakeY : 0)) / z;
    return {
      x: clamp(num(wx, W / 2), 8, W - 8),
      y: clamp(num(wy, H / 2), 8, H - 8)
    };
  }

  /** Экранный вектор (x вправо, y вверх) → мировой вектор хода. Для 2D север — вверх, т.е. −y. */
  mapMove(v) {
    const x = num(v && v.x, 0);
    const y = -num(v && v.y, 0);
    return { x: x === 0 ? 0 : x, y: y === 0 ? 0 : y };
  }

  /** 2D-камера не вращается: no-op. */
  orbit() { /* no-op для 2D */ }

  /** Танковый режим: в 2D камера и так смотрит сверху, доворот не нужен. */
  follow() { /* no-op для 2D */ }

  destroy() {
    if (this.destroyed) return;
    this.destroyed = true;
    this.parts.length = 0;
    this.texts.length = 0;
    this.emitters.length = 0;
    this._objSprites.clear();
    this._unitState.clear();
    this._map = null; this._mapCtx = null;
    this._desk = null; this._grainPattern = null;
    this._sprite = {};
    this._vigGrad = null; this._dmgGrad = null; this._alertGrad = null;
    this.ctx = null;
    try {
      if (this.canvas) { this.canvas.width = 1; this.canvas.height = 1; }
    } catch (e) { /* canvas мог быть уже удалён */ }
    this.canvas = null;
  }

  /** Диагностика для QA-стенда (не часть контракта). */
  stats() {
    return {
      parts: this.parts.length, texts: this.texts.length, emitters: this.emitters.length,
      craters: this._craters.length, wrecks: this._wrecks.length,
      map: this._map ? `${this._map.width}×${this._map.height}` : null,
      zoom: +this.zoom.toFixed(3), dpr: this._dpr, quality: this.quality, cam: { x: +this.cam.x.toFixed(1), y: +this.cam.y.toFixed(1) }
    };
  }

  /** События core: только эффекты/тряска/вспышки, без изменения game. */
  handleEvent(event) {
    if (this.destroyed || !event || typeof event.type !== 'string') return;
    switch (event.type) {
      case 'shot': this._fxShot(event); break;
      case 'impact': this._fxImpact(event); break;
      case 'hit': this._fxHit(event); break;
      case 'enemy_destroyed': this._fxEnemyDestroyed(event); break;
      case 'enemy_spawned': this._fxEnemySpawned(event); break;
      case 'player_damaged': this._fxPlayerDamaged(event); break;
      case 'player_died': this._fxPlayerDied(event); break;
      case 'obstacle_destroyed': this._fxObstacleDestroyed(event); break;
      case 'boss_phase': this._fxBossPhase(event); break;
      case 'boss_charge': this._fxBossCharge(event); break;
      case 'boss_volley': this._fxBossVolley(event); break;
      case 'pickup_spawned': this._fxPickupSpawned(event); break;
      case 'pickup_collected': this._fxPickupCollected(event); break;
      case 'smoke_used': this._fxSmokeUsed(event); break;
      case 'wave_start': this._fxWaveStart(event); break;
      case 'wave_clear': this._fxWaveClear(event); break;
      default: break; // upgrade_offer, upgrade_chosen, combo_reset, gameover — не требуют эффектов Canvas
    }
  }

  /* ───────────────────────── размеры / качество / камера ───────────────────────── */

  _computeZoom(w, h) {
    if (w / h < 0.82) return clamp(w / 950, 0.34, 0.9);          // портрет: ширина обзора ≈ 950
    return clamp(Math.min(w / 1500, h / 950), 0.5, 1.02);       // ландшафт: ≈ 1500×950 мира
  }

  _computeMapScale() {
    const k = this.quality === 'high' ? 1.02 : this.quality === 'medium' ? 0.82 : 0.62;
    return clamp(this.zoom * this._dpr * k, 0.4, 1.45);
  }

  _computeObjScale() {
    return clamp(this.zoom * this._dpr * 1.06, 0.56, 2.1);
  }

  _partCap() {
    return this.quality === 'high' ? 560 : this.quality === 'medium' ? 340 : 170;
  }

  _qScale() {
    return this.quality === 'high' ? 1 : this.quality === 'medium' ? 0.64 : 0.34;
  }

  _applySize(width, height, dpr) {
    if (this.destroyed) return;
    this._rawW = Math.max(1, Math.round(num(width, 1)));
    this._rawH = Math.max(1, Math.round(num(height, 1)));
    this._rawDpr = clamp(num(dpr, 1), 0.5, 4);
    this._w = this._rawW;
    this._h = this._rawH;
    const cap = this.quality === 'high' ? 2 : this.quality === 'medium' ? 1.5 : 1;
    this._dpr = clamp(this._rawDpr, 0.5, cap);
    const bw = Math.max(1, Math.round(this._w * this._dpr));
    const bh = Math.max(1, Math.round(this._h * this._dpr));
    if (this.canvas.width !== bw) this.canvas.width = bw;
    if (this.canvas.height !== bh) this.canvas.height = bh;
    this.zoom = this._computeZoom(this._w, this._h);
    this._vs = clamp(1.04 / this.zoom, 1.06, 1.68);

    const ms = this._computeMapScale();
    if (!this._map || Math.abs(ms / (this._mapScale || 0.0001) - 1) > 0.045) this._bakeMap();
    const os = this._computeObjScale();
    if (!this._objSprites.size || Math.abs(os / (this._objScale || 0.0001) - 1) > 0.1) this._buildObstacleSprites();

    this._buildDesk();
    this._buildGradients();
    this._buildGrain();
    if (this._camReady) this._clampCamera();
    else this._snapCamera(this._lastGame);
  }

  _snapCamera(game) {
    const p = (game && game.player) || this.player;
    // без игрока камеру не «фиксируем»: первый screenToWorld/render с game всё ещё инициализирует её по игроку
    if (!p) {
      this.cam.x = W / 2;
      this.cam.y = H / 2;
      this._look.x = 0;
      this._look.y = 0;
      this._clampCamera();
      this._camReady = false;
      return;
    }
    this._look.x = 0;
    this._look.y = 0;
    this.cam.x = num(p.x, W / 2);
    this.cam.y = num(p.y, H / 2);
    this._clampCamera();
    this._camReady = true;
  }

  _clampCamera() {
    const halfW = this._w / (2 * this.zoom);
    const halfH = this._h / (2 * this.zoom);
    const overscan = 16;
    const minX = halfW - overscan;
    const maxX = W - halfW + overscan;
    const minY = halfH - overscan;
    const maxY = H - halfH + overscan;
    this.cam.x = minX > maxX ? W / 2 : clamp(this.cam.x, minX, maxX);
    this.cam.y = minY > maxY ? H / 2 : clamp(this.cam.y, minY, maxY);
    if (!Number.isFinite(this.cam.x)) this.cam.x = W / 2;
    if (!Number.isFinite(this.cam.y)) this.cam.y = H / 2;
  }

  _updateCamera(game, dt) {
    const p = this.player;
    if (!p) {
      if (!this._camReady) this._snapCamera();
      return;
    }
    const px = num(p.x, W / 2);
    const py = num(p.y, H / 2);
    const aim = this.aim && game.phase === 'playing' ? this.aim : null;
    // look-ahead: к прицелу и по вектору скорости (плавно, с ограничением)
    let tx = 0, ty = 0;
    if (aim) {
      tx += clamp((aim.x - px) * 0.15, -120, 120);
      ty += clamp((aim.y - py) * 0.13, -96, 96);
    }
    if (p.alive !== false) {
      tx += clamp(num(p.vx, 0) * 0.24, -64, 64);
      ty += clamp(num(p.vy, 0) * 0.24, -64, 64);
    }
    if (!this._camReady) {
      this._snapCamera(game);
      return;
    }
    const d = dt > 0 ? dt : 0;
    const lookK = 1 - Math.exp(-d * 2.8);
    this._look.x += (tx - this._look.x) * lookK;
    this._look.y += (ty - this._look.y) * lookK;
    const followK = 1 - Math.exp(-d * 4.4);
    this.cam.x += (px + this._look.x - this.cam.x) * followK;
    this.cam.y += (py + this._look.y - this.cam.y) * followK;
    this._clampCamera();
  }

  _addShake(amount) {
    const a = Math.max(0, num(amount, 0));
    if (this.reduced) return;
    this.shake = Math.min(11, Math.max(this.shake, 0) + a);
  }
}

/* ══════════════════════════════════════════════════════════════════════════
 *  Статическая карта: бумага, рельеф, дороги, сетка, рамка, штампы, ворота
 * ══════════════════════════════════════════════════════════════════════════ */

/** Текст по дуге окружности. flip=true — нижняя дуга (буквы остаются «верхом» наружу). */
function arcText(ctx, text, cx, cy, r, mid, spread, flip = false) {
  const chars = [...text];
  const n = chars.length;
  if (!n) return;
  ctx.save();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  for (let i = 0; i < n; i++) {
    const t = n === 1 ? 0.5 : i / (n - 1);
    const a = flip ? mid + spread / 2 - spread * t : mid - spread / 2 + spread * t;
    ctx.save();
    ctx.translate(cx + Math.cos(a) * r, cy + Math.sin(a) * r);
    ctx.rotate(flip ? a - Math.PI / 2 : a + Math.PI / 2);
    ctx.fillText(chars[i], 0, 0);
    ctx.restore();
  }
  ctx.restore();
}

Object.assign(Render2D.prototype, {

  /* ─────────── запекание карты ─────────── */

  _bakeMap() {
    if (this.destroyed) return;
    const scale = this._computeMapScale();
    const cw = Math.max(2, Math.round(W * scale));
    const ch = Math.max(2, Math.round(H * scale));
    const c = this._map || document.createElement('canvas');
    c.width = cw;
    c.height = ch;
    const g = c.getContext('2d');
    if (!g) return;
    g.setTransform(scale, 0, 0, scale, 0, 0);
    g.lineJoin = 'round';
    g.lineCap = 'round';
    this._map = c;
    this._mapCtx = g;
    this._mapScale = scale;
    this._paintPaper(g);
    this._paintTerrain(g);
    this._paintRoads(g);
    this._paintGrid(g);
    this._paintFrame(g);
    this._paintDecor(g);
    g.setTransform(scale, 0, 0, scale, 0, 0);
    this._replayGround();
  },

  _paintPaper(g) {
    const rng = mulberry32(0x51a7b);
    // базовый тон бумаги + тёплый свет с северо-запада
    const base = g.createLinearGradient(0, 0, W * 0.9, H * 1.05);
    base.addColorStop(0, '#e7dfca');
    base.addColorStop(0.38, '#ded4bd');
    base.addColorStop(0.72, '#d4c8ae');
    base.addColorStop(1, '#c8baa0');
    g.fillStyle = base;
    g.fillRect(0, 0, W, H);

    const glow = g.createRadialGradient(760, 560, 60, 760, 560, 1250);
    glow.addColorStop(0, 'rgba(255,249,231,0.30)');
    glow.addColorStop(0.55, 'rgba(255,246,226,0.08)');
    glow.addColorStop(1, 'rgba(255,246,226,0)');
    g.fillStyle = glow;
    g.fillRect(0, 0, W, H);

    // большие цветовые «размывы» (олива, охра, песок)
    const washes = [
      [1670, 1230, 600, 440, -0.3, 'rgba(146,142,94,0.15)'],
      [560, 1480, 540, 380, 0.2, 'rgba(178,146,98,0.15)'],
      [1960, 380, 480, 360, 0.4, 'rgba(150,136,92,0.13)'],
      [440, 320, 460, 340, -0.4, 'rgba(140,138,92,0.13)'],
      [1280, 170, 520, 280, 0.1, 'rgba(184,152,102,0.12)'],
      [2130, 1580, 400, 300, 0.3, 'rgba(150,140,92,0.12)'],
      [1080, 1560, 520, 250, -0.15, 'rgba(182,156,108,0.12)'],
      [1340, 640, 420, 320, 0, 'rgba(236,228,206,0.18)']
    ];
    for (const [x, y, rx, ry, rot, col] of washes) {
      g.save();
      g.translate(x, y);
      g.rotate(rot);
      g.scale(1, ry / rx);
      const gr = g.createRadialGradient(0, 0, rx * 0.1, 0, 0, rx);
      gr.addColorStop(0, col);
      gr.addColorStop(0.65, col.replace(/[\d.]+\)$/, (m) => (parseFloat(m) * 0.65).toFixed(3) + ')'));
      gr.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = gr;
      g.beginPath();
      g.arc(0, 0, rx, 0, TAU);
      g.fill();
      g.restore();
    }

    // водяные разводы
    const stain = (x, y, rx, ry, rot, a) => {
      g.save();
      g.translate(x, y);
      g.rotate(rot);
      g.scale(1, ry / rx);
      const gr = g.createRadialGradient(0, 0, rx * 0.52, 0, 0, rx);
      gr.addColorStop(0, 'rgba(118,94,58,0)');
      gr.addColorStop(0.7, `rgba(118,94,58,${a})`);
      gr.addColorStop(0.84, `rgba(92,72,44,${a * 0.72})`);
      gr.addColorStop(1, 'rgba(118,94,58,0)');
      g.fillStyle = gr;
      g.beginPath();
      g.arc(0, 0, rx, 0, TAU);
      g.fill();
      g.restore();
    };
    stain(210, 1600, 160, 112, -0.2, 0.11);
    stain(2250, 300, 140, 100, 0.4, 0.09);
    stain(1930, 1690, 180, 122, 0.2, 0.1);
    stain(610, 340, 128, 92, -0.3, 0.085);
    stain(1500, 900, 112, 80, 0.5, 0.06);
    stain(1100, 150, 96, 72, 0.1, 0.075);
    stain(340, 980, 90, 130, 0.3, 0.07);

    // сгибы карты
    for (const fx of [800, 1600]) {
      g.fillStyle = 'rgba(255,250,236,0.20)';
      g.fillRect(fx - 1, 0, 1.4, H);
      g.fillStyle = 'rgba(70,58,38,0.10)';
      g.fillRect(fx + 0.6, 0, 1.6, H);
    }
    for (const fy of [600, 1200]) {
      g.fillStyle = 'rgba(255,250,236,0.18)';
      g.fillRect(0, fy - 1, W, 1.4);
      g.fillStyle = 'rgba(70,58,38,0.09)';
      g.fillRect(0, fy + 0.6, W, 1.6);
    }
    for (const [fx, fy] of [[800, 600], [1600, 600], [800, 1200], [1600, 1200]]) {
      g.fillStyle = 'rgba(255,252,240,0.34)';
      g.beginPath();
      g.ellipse(fx, fy, 5, 3, 0.4, 0, TAU);
      g.fill();
      g.fillStyle = 'rgba(70,58,38,0.10)';
      g.beginPath();
      g.ellipse(fx + 2, fy + 1.5, 7, 3.4, 0.4, 0, TAU);
      g.fill();
    }

    // зерно бумаги
    const grains = this.quality === 'low' ? 3200 : 9000;
    for (let i = 0; i < grains; i++) {
      const x = rng() * W;
      const y = rng() * H;
      const s = 0.5 + rng() * 1.1;
      if (rng() < 0.55) g.fillStyle = `rgba(60,50,34,${(0.025 + rng() * 0.06).toFixed(3)})`;
      else g.fillStyle = `rgba(255,251,238,${(0.03 + rng() * 0.08).toFixed(3)})`;
      g.fillRect(x, y, s, s);
    }
    // волокна
    g.lineWidth = 0.7;
    for (let i = 0; i < 260; i++) {
      const x = rng() * W;
      const y = rng() * H;
      const a = rng() * TAU;
      const l = 3 + rng() * 12;
      g.strokeStyle = rng() < 0.5 ? 'rgba(255,250,236,0.12)' : 'rgba(72,58,38,0.08)';
      g.beginPath();
      g.moveTo(x, y);
      g.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l);
      g.stroke();
    }
    // потертости у краёв
    const edge = (x0, y0, x1, y1) => {
      const gr = g.createLinearGradient(x0, y0, x1, y1);
      gr.addColorStop(0, 'rgba(92,74,46,0.26)');
      gr.addColorStop(1, 'rgba(92,74,46,0)');
      g.fillStyle = gr;
      g.fillRect(0, 0, W, H);
    };
    edge(0, 0, 120, 0);
    edge(W, 0, W - 120, 0);
    edge(0, 0, 0, 120);
    edge(0, H, 0, H - 120);
  },

  _heightAt(x, y) {
    const knolls = Render2D._KNOLLS;
    let h = 0;
    for (let i = 0; i < knolls.length; i++) {
      const k = knolls[i];
      const dx = (x - k[0]) / k[2];
      const dy = (y - k[1]) / k[2];
      h += k[3] * Math.exp(-(dx * dx + dy * dy) * 1.5);
    }
    h += 0.065 * Math.sin(x * 0.0041 + 1.3) * Math.cos(y * 0.0053 - 0.4) + 0.05 * Math.sin((x + y) * 0.0068 + 0.5);
    return h;
  },

  _paintTerrain(g) {
    const rng = mulberry32(0x7e44a1);
    // луговины/песчаные поляны
    const fields = [
      [1650, 1260, 330, 220, 0.25, 'rgba(148,146,96,0.15)'],
      [660, 1500, 285, 165, -0.2, 'rgba(146,140,92,0.14)'],
      [1950, 430, 255, 168, 0.3, 'rgba(156,140,92,0.13)'],
      [430, 330, 245, 160, -0.35, 'rgba(146,142,94,0.13)'],
      [1260, 180, 310, 145, 0.1, 'rgba(170,142,94,0.12)'],
      [2180, 1560, 210, 150, 0.2, 'rgba(150,138,90,0.13)'],
      [1120, 1530, 270, 110, -0.1, 'rgba(176,150,100,0.11)'],
      [360, 640, 190, 220, 0.2, 'rgba(150,142,98,0.11)'],
      [2060, 1060, 190, 230, -0.2, 'rgba(150,140,94,0.11)']
    ];
    for (const [x, y, rx, ry, rot, col] of fields) {
      const pts = [];
      const n = 16;
      for (let i = 0; i < n; i++) {
        const a = (i / n) * TAU;
        const rr2 = 0.82 + rng() * 0.3;
        pts.push([Math.cos(a) * rx * rr2, Math.sin(a) * ry * rr2]);
      }
      g.save();
      g.translate(x, y);
      g.rotate(rot);
      smoothClosed(g, pts);
      g.fillStyle = col;
      g.fill();
      // штриховка травы внутри поляны
      g.save();
      g.clip();
      g.strokeStyle = 'rgba(104,104,64,0.16)';
      g.lineWidth = 1.1;
      g.beginPath();
      for (let i = 0; i < 90; i++) {
        const px = (rng() * 2 - 1) * rx;
        const py = (rng() * 2 - 1) * ry;
        const len = 4 + rng() * 7;
        g.moveTo(px, py);
        g.lineTo(px + len * 0.55, py - len);
      }
      g.stroke();
      g.restore();
      g.restore();
    }

    // мягкая светотень рельефа
    for (const k of Render2D._KNOLLS.slice(0, 7)) {
      const [x, y, r] = k;
      const gr = g.createRadialGradient(x - r * 0.36, y - r * 0.36, r * 0.05, x, y, r);
      gr.addColorStop(0, 'rgba(255,249,228,0.16)');
      gr.addColorStop(0.55, 'rgba(255,246,224,0.04)');
      gr.addColorStop(1, 'rgba(80,64,40,0)');
      g.fillStyle = gr;
      g.beginPath();
      g.arc(x, y, r, 0, TAU);
      g.fill();
      const dk = g.createRadialGradient(x + r * 0.3, y + r * 0.36, r * 0.2, x + r * 0.2, y + r * 0.25, r);
      dk.addColorStop(0, 'rgba(78,62,38,0.10)');
      dk.addColorStop(1, 'rgba(78,62,38,0)');
      g.fillStyle = dk;
      g.beginPath();
      g.arc(x, y, r, 0, TAU);
      g.fill();
    }

    // топографические изолинии (marching squares по полю высот)
    const step = 32;
    const cols = Math.ceil(W / step);
    const rows = Math.ceil(H / step);
    const c1 = cols + 1;
    const vals = new Float32Array(c1 * (rows + 1));
    for (let j = 0; j <= rows; j++) {
      for (let i = 0; i <= cols; i++) vals[j * c1 + i] = this._heightAt(i * step, j * step);
    }
    const levels = [];
    for (let lv = 0.14; lv <= 1.5; lv += 0.115) levels.push(lv);
    for (let li = 0; li < levels.length; li++) {
      const L = levels[li];
      const isIndex = li % 3 === 0;
      g.beginPath();
      for (let j = 0; j < rows; j++) {
        for (let i = 0; i < cols; i++) {
          const v0 = vals[j * c1 + i];
          const v1 = vals[j * c1 + i + 1];
          const v2 = vals[(j + 1) * c1 + i + 1];
          const v3 = vals[(j + 1) * c1 + i];
          const mask = (v0 > L ? 1 : 0) | (v1 > L ? 2 : 0) | (v2 > L ? 4 : 0) | (v3 > L ? 8 : 0);
          if (mask === 0 || mask === 15) continue;
          const x0 = i * step, y0 = j * step, x1 = x0 + step, y1 = y0 + step;
          const tx = x0 + step * clamp((L - v0) / ((v1 - v0) || 1e-9), 0, 1);
          const rx = x1, ry = y0 + step * clamp((L - v1) / ((v2 - v1) || 1e-9), 0, 1);
          const bx = x0 + step * clamp((L - v3) / ((v2 - v3) || 1e-9), 0, 1);
          const lx = x0, ly = y0 + step * clamp((L - v0) / ((v3 - v0) || 1e-9), 0, 1);
          switch (mask) {
            case 1: case 14: g.moveTo(lx, ly); g.lineTo(tx, y0); break;
            case 2: case 13: g.moveTo(tx, y0); g.lineTo(rx, ry); break;
            case 3: case 12: g.moveTo(lx, ly); g.lineTo(rx, ry); break;
            case 4: case 11: g.moveTo(rx, ry); g.lineTo(bx, y1); break;
            case 6: case 9: g.moveTo(tx, y0); g.lineTo(bx, y1); break;
            case 7: case 8: g.moveTo(lx, ly); g.lineTo(bx, y1); break;
            case 5: g.moveTo(lx, ly); g.lineTo(tx, y0); g.moveTo(rx, ry); g.lineTo(bx, y1); break;
            case 10: g.moveTo(lx, ly); g.lineTo(bx, y1); g.moveTo(tx, y0); g.lineTo(rx, ry); break;
            default: break;
          }
        }
      }
      g.strokeStyle = isIndex ? 'rgba(92,80,54,0.46)' : 'rgba(104,90,62,0.29)';
      g.lineWidth = isIndex ? 1.6 : 1.0;
      g.stroke();
    }

    // подписи горизонталей
    const ctext = [[1572, 1238, -0.42, '140'], [1688, 1128, 0.42, '148'], [722, 1456, 0.32, '132'], [636, 1534, -0.22, '128'],
      [1842, 332, 0.36, '158'], [1892, 248, -0.3, '162'], [468, 322, -0.5, '146'], [592, 238, 0.4, '150'],
      [2088, 1500, -0.4, '150'], [2180, 1604, 0.25, '146'], [330, 1112, 1.2, '122'], [1086, 758, -0.12, '116'],
      [1420, 1700, 0.04, '126'], [1500, 800, 0.25, '124'], [900, 640, -0.25, '122']];
    g.font = `600 13px ${F_MONO}`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    for (const [x, y, rot, txt] of ctext) {
      g.save();
      g.translate(x, y);
      g.rotate(rot);
      const w = g.measureText(txt).width;
      g.fillStyle = 'rgba(216,206,184,0.82)';
      g.fillRect(-w / 2 - 3, -7, w + 6, 14);
      g.fillStyle = 'rgba(86,72,46,0.72)';
      g.fillText(txt, 0, 0.5);
      g.restore();
    }

    // отметки высот
    const spots = [[1772, 1136, '182,4'], [648, 1440, '164,0'], [1904, 288, '214,6'], [506, 262, '176,2'],
      [2152, 1562, '190,8'], [272, 1096, '148,3'], [1392, 1648, '137,2'], [884, 648, '121,8']];
    g.font = `600 13px ${F_MONO}`;
    g.textAlign = 'left';
    g.textBaseline = 'middle';
    for (const [x, y, txt] of spots) {
      g.strokeStyle = 'rgba(112,58,36,0.62)';
      g.lineWidth = 1.5;
      g.beginPath();
      g.moveTo(x - 5, y); g.lineTo(x + 5, y);
      g.moveTo(x, y - 5); g.lineTo(x, y + 5);
      g.stroke();
      g.fillStyle = 'rgba(216,206,184,0.85)';
      const tw = g.measureText(txt).width;
      g.fillRect(x + 8, y - 7, tw + 4, 14);
      g.fillStyle = 'rgba(116,56,34,0.8)';
      g.fillText(txt, x + 10, y + 0.5);
    }

    // камешки и щебень у подножий
    const rocks = mulberry32(0x51c0b);
    for (let i = 0; i < 46; i++) {
      const k = Render2D._KNOLLS[i % 6];
      const a = rocks() * TAU;
      const rr2 = k[2] * (0.55 + rocks() * 0.5);
      const x = k[0] + Math.cos(a) * rr2;
      const y = k[1] + Math.sin(a) * rr2 * 0.8;
      if (x < 40 || x > W - 40 || y < 40 || y > H - 40) continue;
      const s = 1.5 + rocks() * 2.6;
      g.fillStyle = `rgba(96,86,66,${(0.22 + rocks() * 0.2).toFixed(2)})`;
      g.beginPath();
      g.moveTo(x - s, y + s * 0.4);
      g.lineTo(x - s * 0.3, y - s * 0.8);
      g.lineTo(x + s * 0.9, y - s * 0.2);
      g.lineTo(x + s * 0.6, y + s * 0.7);
      g.closePath();
      g.fill();
      g.fillStyle = 'rgba(255,250,236,0.22)';
      g.beginPath();
      g.arc(x - s * 0.2, y - s * 0.3, s * 0.34, 0, TAU);
      g.fill();
    }
  },

  _paintRoads(g) {
    const routes = [
      // южный тракт
      [[-30, 1552], [240, 1540], [520, 1556], [820, 1540], [1080, 1554], [1200, 1542], [1420, 1556], [1700, 1540], [1960, 1552], [2240, 1538], [2430, 1548]],
      // западный просёлок
      [[672, -30], [668, 240], [640, 470], [652, 700], [646, 930], [640, 1120], [640, 1300], [666, 1400], [716, 1470], [800, 1524], [940, 1546]],
      // восточная колея
      [[2430, 560], [2250, 660], [2180, 800], [2120, 980], [2020, 1120], [1908, 1240], [1852, 1370], [1852, 1480], [1904, 1540]]
    ];
    const offsetPts = (pts, off) => pts.map((p, i) => {
      const a = pts[Math.max(0, i - 1)];
      const b = pts[Math.min(pts.length - 1, i + 1)];
      const ang = Math.atan2(b[1] - a[1], b[0] - a[0]) + Math.PI / 2;
      return [p[0] + Math.cos(ang) * off, p[1] + Math.sin(ang) * off];
    });
    for (const pts of routes) {
      smoothOpen(g, pts);
      g.strokeStyle = 'rgba(132,112,76,0.13)';
      g.lineWidth = 38;
      g.lineCap = 'round';
      g.stroke();
      smoothOpen(g, pts);
      g.strokeStyle = 'rgba(170,150,110,0.13)';
      g.lineWidth = 22;
      g.stroke();
      for (const off of [-7.5, 7.5]) {
        smoothOpen(g, offsetPts(pts, off));
        g.setLineDash([7, 10]);
        g.strokeStyle = 'rgba(70,60,42,0.30)';
        g.lineWidth = 2.1;
        g.stroke();
        g.setLineDash([]);
      }
      // редкие камни/кочки на обочине
      smoothOpen(g, offsetPts(pts, 23));
      g.setLineDash([2, 26]);
      g.strokeStyle = 'rgba(92,82,58,0.24)';
      g.lineWidth = 2.6;
      g.stroke();
      g.setLineDash([]);
    }
  },

  _paintGrid(g) {
    // минорная сетка 100 м
    g.lineWidth = 0.8;
    g.strokeStyle = 'rgba(38,42,33,0.055)';
    g.beginPath();
    for (let x = 100; x < W; x += 100) { g.moveTo(x, 36); g.lineTo(x, H - 36); }
    for (let y = 100; y < H; y += 100) { g.moveTo(36, y); g.lineTo(W - 36, y); }
    g.stroke();
    // мажорная сетка 300 м
    g.lineWidth = 1.15;
    g.strokeStyle = 'rgba(38,42,33,0.15)';
    g.beginPath();
    for (let x = 300; x < W; x += 300) { g.moveTo(x, 36); g.lineTo(x, H - 36); }
    for (let y = 300; y < H; y += 300) { g.moveTo(36, y); g.lineTo(W - 36, y); }
    g.stroke();
    // крестики на пересечениях мажорных линий
    g.strokeStyle = 'rgba(38,42,33,0.32)';
    g.lineWidth = 1.2;
    g.beginPath();
    for (let x = 300; x < W; x += 300) {
      for (let y = 300; y < H; y += 300) {
        g.moveTo(x - 6, y); g.lineTo(x + 6, y);
        g.moveTo(x, y - 6); g.lineTo(x, y + 6);
      }
    }
    g.stroke();

    // буквы/цифры секторов
    const letters = 'ABCDEFGH';
    g.font = `700 23px ${F_DISPLAY}`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillStyle = 'rgba(38,42,33,0.44)';
    for (let i = 0; i < 8; i++) {
      const x = 150 + i * 300;
      if (x > W - 70) continue;
      g.fillText(letters[i], x, 68);
      if (!(x > 440 && x < 1020)) g.fillText(letters[i], x, H - 62);
    }
    for (let j = 0; j < 6; j++) {
      const y = 150 + j * 300;
      g.fillText(String(j + 1), 68, y);
      g.fillText(String(j + 1), W - 68, y);
    }
    // маленькие координаты внутри поля (для чтения сектора)
    g.font = `600 11px ${F_MONO}`;
    g.fillStyle = 'rgba(60,60,44,0.3)';
    for (let i = 0; i < 8; i++) {
      for (let j = 0; j < 6; j++) {
        g.fillText(`${letters[i]}-${j + 1}`, 300 * i + 14, 300 * j + 18);
      }
    }
  },

  _paintFrame(g) {
    // тёмная чернильная рамка
    g.fillStyle = '#22261f';
    g.fillRect(0, 0, W, 8);
    g.fillRect(0, H - 8, W, 8);
    g.fillRect(0, 0, 8, H);
    g.fillRect(W - 8, 0, 8, H);
    // предупреждающие полосы
    const band = (x, y, w, h, horizontal) => {
      g.save();
      g.beginPath();
      g.rect(x, y, w, h);
      g.clip();
      g.fillStyle = '#d7ad64';
      g.fillRect(x, y, w, h);
      g.strokeStyle = 'rgba(34,37,29,0.88)';
      g.lineWidth = 7;
      g.beginPath();
      if (horizontal) {
        for (let i = -20; i < w + 20; i += 15) {
          g.moveTo(x + i, y + h);
          g.lineTo(x + i + h, y);
        }
      } else {
        for (let i = -20; i < h + 20; i += 15) {
          g.moveTo(x, y + i);
          g.lineTo(x + w, y + i + w);
        }
      }
      g.stroke();
      // лёгкое затенение и потёртости
      g.fillStyle = 'rgba(255,246,224,0.12)';
      g.fillRect(x, y, w, 2);
      g.restore();
    };
    band(8, 8, W - 16, 11, true);
    band(8, H - 19, W - 16, 11, true);
    band(8, 19, 11, H - 38, false);
    band(W - 19, 19, 11, H - 38, false);
    // внутренняя линейка
    g.strokeStyle = 'rgba(36,40,31,0.55)';
    g.lineWidth = 1.6;
    g.strokeRect(40, 40, W - 80, H - 80);
    // насечки каждые 100 м (длиннее каждые 300)
    g.strokeStyle = 'rgba(36,40,31,0.62)';
    g.lineWidth = 1.4;
    g.beginPath();
    for (let x = 100; x < W; x += 100) {
      const l = x % 300 === 0 ? 14 : 7;
      g.moveTo(x, 40); g.lineTo(x, 40 + l);
      g.moveTo(x, H - 40); g.lineTo(x, H - 40 - l);
    }
    for (let y = 100; y < H; y += 100) {
      const l = y % 300 === 0 ? 14 : 7;
      g.moveTo(40, y); g.lineTo(40 + l, y);
      g.moveTo(W - 40, y); g.lineTo(W - 40 - l, y);
    }
    g.stroke();
    // угловые засечки
    g.strokeStyle = 'rgba(36,40,31,0.7)';
    g.lineWidth = 2.4;
    for (const [cx, cy, sx, sy] of [[40, 40, 1, 1], [W - 40, 40, -1, 1], [40, H - 40, 1, -1], [W - 40, H - 40, -1, -1]]) {
      g.beginPath();
      g.moveTo(cx, cy + sy * 26); g.lineTo(cx, cy); g.lineTo(cx + sx * 26, cy);
      g.stroke();
    }
    // служебная строка на верхнем поле
    g.font = `600 10.5px ${F_MONO}`;
    g.fillStyle = 'rgba(48,44,34,0.52)';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    spacedText(g, 'ОПЕРАТИВНАЯ ЗОНА · ПЕРЕКРЁСТОК-7 · ВЫХОД НА АРЕНУ ТОЛЬКО ПО КОМАНДЕ', W / 2, 52, 2.2, 'center');
  },

  _paintDecor(g) {
    const rng = mulberry32(0xdec0a);
    const ink = (a) => `rgba(40,38,30,${a})`;
    const redInk = (a) => `rgba(154,54,36,${a})`;

    // масляные пятна у баков
    for (const o of OBSTACLES) {
      if (o.type !== 'barrel') continue;
      const r = 34 + rng() * 16;
      const x = o.x + (rng() * 2 - 1) * 16 + 8;
      const y = o.y + (rng() * 2 - 1) * 12 + 14;
      g.save();
      g.translate(x, y);
      g.rotate(rng() * TAU);
      g.scale(1, 0.66 + rng() * 0.2);
      const gr = g.createRadialGradient(0, 0, r * 0.22, 0, 0, r);
      gr.addColorStop(0, `rgba(48,38,24,${0.22 + rng() * 0.08})`);
      gr.addColorStop(0.7, 'rgba(58,46,28,0.14)');
      gr.addColorStop(0.9, 'rgba(46,36,22,0.22)');
      gr.addColorStop(1, 'rgba(46,36,22,0)');
      g.fillStyle = gr;
      g.beginPath();
      g.arc(0, 0, r, 0, TAU);
      g.fill();
      g.restore();
      // пара капель
      for (let i = 0; i < 2; i++) {
        g.fillStyle = 'rgba(44,34,22,0.22)';
        g.beginPath();
        g.ellipse(o.x + 26 + rng() * 30, o.y + 12 + rng() * 26, 3 + rng() * 4, 2 + rng() * 2, rng() * 3, 0, TAU);
        g.fill();
      }
    }

    // зона контроля вокруг центрального КП
    g.save();
    g.setLineDash([12, 10]);
    g.strokeStyle = 'rgba(154,60,40,0.34)';
    g.lineWidth = 2.0;
    g.beginPath();
    g.arc(1200, 880, 320, 0, TAU);
    g.stroke();
    g.setLineDash([]);
    g.restore();
    g.font = `600 11px ${F_MONO}`;
    g.fillStyle = 'rgba(146,58,38,0.68)';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    spacedText(g, 'ЗОНА КОНТРОЛЯ · R 320 М', 1200, 880 - 334, 2.4, 'center');

    // ось контратаки (печатная стрелка)
    const arrowPts = [[318, 1648], [470, 1530], [640, 1420], [840, 1300], [1000, 1180], [1092, 1104]];
    smoothOpen(g, arrowPts);
    g.setLineDash([13, 9]);
    g.strokeStyle = 'rgba(156,60,38,0.46)';
    g.lineWidth = 3.2;
    g.stroke();
    g.setLineDash([]);
    {
      const a = arrowPts[arrowPts.length - 1];
      const b = arrowPts[arrowPts.length - 2];
      const ang = Math.atan2(a[1] - b[1], a[0] - b[0]);
      g.save();
      g.translate(a[0], a[1]);
      g.rotate(ang);
      g.fillStyle = 'rgba(156,60,38,0.6)';
      g.beginPath();
      g.moveTo(16, 0); g.lineTo(-12, -11); g.lineTo(-5, 0); g.lineTo(-12, 11);
      g.closePath();
      g.fill();
      g.restore();
    }
    g.save();
    g.translate(452, 1512);
    g.rotate(-0.68);
    g.font = `600 11.5px ${F_MONO}`;
    g.fillStyle = 'rgba(146,54,34,0.72)';
    g.textAlign = 'left';
    g.textBaseline = 'middle';
    spacedText(g, 'ОСЬ КОНТРАТАКИ · НАПРАВЛЕНИЕ ГЛАВНОГО УДАРА', 0, 0, 2.0, 'left');
    g.restore();

    // топонимы
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillStyle = 'rgba(70,64,46,0.42)';
    const topo = (txt, x, y, rot, size, sp, alpha = 0.42) => {
      g.save();
      g.translate(x, y);
      g.rotate(rot);
      g.font = `500 ${size}px ${F_DISPLAY}`;
      g.fillStyle = `rgba(68,62,44,${alpha})`;
      spacedText(g, txt, 0, 0, sp, 'center');
      g.restore();
    };
    topo('КУРГАН 214', 1836, 306, -0.16, 22, 4);
    topo('СУХОЙ ЛОГ', 286, 1176, -1.28, 20, 5, 0.4);
    topo('БЕРЁЗОВАЯ ГРЯДА', 900, 1352, -0.06, 19, 4, 0.4);
    topo('ПЕСЧАНЫЙ СКЛОН', 1550, 1682, -0.04, 18, 4, 0.36);
    topo('ЛОЩИНА', 2156, 1262, -1.2, 17, 5, 0.36);
    topo('ОПОРНЫЙ ПУНКТ «ЦЕНТР»', 1200, 1012, 0, 18, 4, 0.46);

    // круглая печать «ШТАБ»
    g.save();
    g.translate(1632, 1592);
    g.rotate(-0.19);
    const stamp = 'rgba(150,48,34,0.62)';
    g.strokeStyle = stamp;
    g.lineWidth = 3.4;
    g.beginPath();
    g.arc(0, 0, 70, 0, TAU);
    g.stroke();
    g.lineWidth = 1.2;
    g.beginPath();
    g.arc(0, 0, 62, 0, TAU);
    g.stroke();
    g.setLineDash([2, 4]);
    g.beginPath();
    g.arc(0, 0, 45, 0, TAU);
    g.stroke();
    g.setLineDash([]);
    g.font = `600 9.5px ${F_MONO}`;
    g.fillStyle = stamp;
    arcText(g, 'БРОНЕФРОНТ · ОПЕРАТИВНЫЙ ШТАБ · 2D', 0, 0, 54.5, -Math.PI / 2, 2.9, false);
    arcText(g, 'ЛИСТ 02 · УТВЕРЖДЕНО · 07.11', 0, 0, 54.5, Math.PI / 2, 2.2, true);
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.font = `700 27px ${F_DISPLAY}`;
    g.fillStyle = stamp;
    spacedText(g, 'ШТАБ', 0, -10, 3, 'center');
    g.font = `600 10px ${F_MONO}`;
    spacedText(g, 'АРЕНЫ · 02', 0, 11, 2.2, 'center');
    g.fillRect(-24, 21, 48, 1.6);
    g.beginPath();
    g.moveTo(0, -40); g.lineTo(5, -32); g.lineTo(0, -24); g.lineTo(-5, -32);
    g.closePath();
    g.fill();
    g.fillStyle = 'rgba(216,204,180,0.75)';
    for (let i = 0; i < 90; i++) {
      const a = rng() * TAU;
      const r = Math.sqrt(rng()) * 70;
      g.fillRect(Math.cos(a) * r, Math.sin(a) * r, 1.4 + rng() * 1.6, 0.9 + rng());
    }
    g.restore();

    // блок «оперативная карта» (северо-восток)
    g.save();
    g.translate(1760, 58);
    g.textAlign = 'left';
    g.textBaseline = 'alphabetic';
    g.font = `600 12px ${F_MONO}`;
    g.fillStyle = ink(0.68);
    spacedText(g, 'СЕКТОР СЕВЕР · ЛИСТ 02', 0, 12, 2.0, 'left');
    g.font = `600 38px ${F_DISPLAY}`;
    g.fillStyle = 'rgba(34,36,29,0.82)';
    spacedText(g, 'ОПЕРАТИВНАЯ КАРТА', 0, 52, 1.6, 'left');
    g.strokeStyle = ink(0.55);
    g.lineWidth = 1.6;
    g.beginPath(); g.moveTo(0, 62); g.lineTo(400, 62); g.stroke();
    g.font = `500 11.5px ${F_MONO}`;
    g.fillStyle = ink(0.62);
    spacedText(g, 'БРОНЕФРОНТ · ПРОЕКЦИЯ 2D · ШТАБ', 0, 80, 1.8, 'left');
    g.restore();

    // северо-западный гриф
    g.save();
    g.translate(392, 66);
    g.strokeStyle = redInk(0.55);
    g.lineWidth = 1.6;
    g.strokeRect(0, 0, 214, 58);
    g.textAlign = 'left';
    g.textBaseline = 'alphabetic';
    g.font = `600 12px ${F_MONO}`;
    g.fillStyle = redInk(0.74);
    spacedText(g, 'ГРИФ: УЧЕБНЫЙ', 12, 22, 2.0, 'left');
    g.font = `500 10.5px ${F_MONO}`;
    g.fillStyle = redInk(0.6);
    spacedText(g, 'ЭКЗЕМПЛЯР № 02 · 8 СЕКТОРОВ', 12, 40, 1.4, 'left');
    g.restore();

    // компас
    g.save();
    g.translate(2222, 264);
    g.strokeStyle = ink(0.64);
    g.fillStyle = ink(0.64);
    g.lineWidth = 1.8;
    g.beginPath(); g.arc(0, 0, 54, 0, TAU); g.stroke();
    g.lineWidth = 1;
    g.beginPath(); g.arc(0, 0, 45, 0, TAU); g.stroke();
    g.beginPath();
    for (let i = 0; i < 24; i++) {
      const a = i * TAU / 24;
      const l = i % 6 === 0 ? 8 : 4;
      g.moveTo(Math.cos(a) * 54, Math.sin(a) * 54);
      g.lineTo(Math.cos(a) * (54 + l), Math.sin(a) * (54 + l));
    }
    g.stroke();
    // четырёхлучевая роза
    const star = (angle, len, wdt, col) => {
      g.save();
      g.rotate(angle);
      g.fillStyle = col;
      g.beginPath();
      g.moveTo(len, 0); g.lineTo(wdt, wdt * 0.5); g.lineTo(0, 0); g.lineTo(wdt, -wdt * 0.5);
      g.closePath();
      g.fill();
      g.restore();
    };
    star(-Math.PI / 2, 40, 12, 'rgba(34,36,29,0.86)');
    star(Math.PI / 2, 30, 11, 'rgba(60,60,46,0.5)');
    star(0, 26, 9, 'rgba(60,60,46,0.46)');
    star(Math.PI, 26, 9, 'rgba(60,60,46,0.46)');
    // северный указатель — сигнальный
    g.fillStyle = redInk(0.86);
    g.beginPath();
    g.moveTo(0, -44); g.lineTo(6.5, -32); g.lineTo(0, -35); g.lineTo(-6.5, -32);
    g.closePath();
    g.fill();
    g.fillStyle = ink(0.8);
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.font = `700 20px ${F_DISPLAY}`;
    g.fillText('С', 0, -74);
    g.font = `600 12px ${F_MONO}`;
    g.fillStyle = ink(0.55);
    g.fillText('Ю', 0, 74);
    g.fillText('З', -72, 1);
    g.fillText('В', 72, 1);
    g.restore();

    // ворота
    for (let i = 0; i < GATES.length; i++) {
      const gate = GATES[i];
      const ang = Math.atan2(H / 2 - gate.y, W / 2 - gate.x);
      g.save();
      g.translate(gate.x, gate.y);
      g.rotate(ang);
      g.strokeStyle = 'rgba(160,62,40,0.55)';
      g.lineWidth = 1.8;
      g.setLineDash([5, 6]);
      g.beginPath(); g.arc(0, 0, 34, 0, TAU); g.stroke();
      g.setLineDash([]);
      g.fillStyle = 'rgba(160,62,40,0.78)';
      g.beginPath(); g.arc(0, 0, 4, 0, TAU); g.fill();
      g.strokeStyle = 'rgba(160,62,40,0.82)';
      g.lineWidth = 2.8;
      g.lineJoin = 'miter';
      g.beginPath();
      for (const cx of [8, 17, 26]) {
        g.moveTo(cx - 5, -7); g.lineTo(cx + 2, 0); g.lineTo(cx - 5, 7);
      }
      g.stroke();
      g.restore();
      g.save();
      g.font = `600 11px ${F_MONO}`;
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      const ly = gate.y > H / 2 ? gate.y - 48 : gate.y + 50;
      g.fillStyle = 'rgba(216,206,184,0.9)';
      const tw = g.measureText('В-' + String(i + 1).padStart(2, '0')).width + 8;
      g.fillRect(gate.x - tw / 2, ly - 8, tw, 16);
      g.fillStyle = redInk(0.8);
      g.fillText('В-' + String(i + 1).padStart(2, '0'), gate.x, ly + 0.5);
      g.restore();
    }

    // мелкие типографские метки-«кресты» в углах листа
    g.strokeStyle = 'rgba(38,40,31,0.5)';
    g.lineWidth = 1.3;
    for (const [x, y] of [[600, 100], [1800, 100], [600, 1700], [1800, 1700]]) {
      g.beginPath();
      g.moveTo(x - 6, y); g.lineTo(x + 6, y);
      g.moveTo(x, y - 6); g.lineTo(x, y + 6);
      g.stroke();
    }
  }

});

/* Поле высот рельефа: [x, y, радиус, амплитуда]. */
Render2D._KNOLLS = [
  [1720, 1180, 360, 1.0],
  [620, 1480, 320, 0.9],
  [1900, 300, 300, 0.95],
  [520, 270, 280, 0.85],
  [1000, 720, 240, 0.6],
  [2150, 1560, 280, 0.9],
  [260, 1090, 250, 0.6],
  [1400, 1610, 320, 0.55],
  [1450, 250, 260, 0.7],
  [800, 1180, 180, 0.35]
];

/* ══════════════════════════════════════════════════════════════════════════
 *  Кэши: мягкие спрайты дыма/огня, стол, виньетки, зерно; следы боя на карте
 * ══════════════════════════════════════════════════════════════════════════ */

Object.assign(Render2D.prototype, {

  _buildBlobSprites() {
    const s = this._sprite || (this._sprite = {});
    const blob = (size, stops) => {
      const c = document.createElement('canvas');
      c.width = c.height = size;
      const g = c.getContext('2d');
      const gr = g.createRadialGradient(size * 0.5, size * 0.47, size * 0.03, size * 0.5, size * 0.5, size * 0.5);
      for (const [p, col] of stops) gr.addColorStop(p, col);
      g.fillStyle = gr;
      g.fillRect(0, 0, size, size);
      return c;
    };
    s.smokeLight = blob(128, [[0, 'rgba(240,235,221,0.94)'], [0.42, 'rgba(229,223,207,0.68)'], [0.74, 'rgba(217,211,194,0.27)'], [1, 'rgba(210,204,188,0)']]);
    s.smokeGrey = blob(128, [[0, 'rgba(196,190,175,0.90)'], [0.45, 'rgba(176,170,156,0.62)'], [0.76, 'rgba(160,154,140,0.24)'], [1, 'rgba(150,144,132,0)']]);
    s.smokeCool = blob(128, [[0, 'rgba(154,150,137,0.88)'], [0.46, 'rgba(132,129,118,0.6)'], [0.78, 'rgba(116,113,104,0.22)'], [1, 'rgba(110,107,98,0)']]);
    s.smokeDark = blob(128, [[0, 'rgba(92,88,79,0.92)'], [0.46, 'rgba(73,70,63,0.66)'], [0.78, 'rgba(58,55,50,0.25)'], [1, 'rgba(52,50,45,0)']]);
    s.smokeWarm = blob(128, [[0, 'rgba(210,190,162,0.85)'], [0.46, 'rgba(186,165,136,0.56)'], [0.78, 'rgba(160,140,112,0.2)'], [1, 'rgba(150,132,106,0)']]);
    s.dust = blob(96, [[0, 'rgba(214,196,164,0.8)'], [0.5, 'rgba(198,178,144,0.44)'], [0.8, 'rgba(186,166,132,0.13)'], [1, 'rgba(180,160,128,0)']]);
    s.fire = blob(96, [[0, 'rgba(255,240,196,1)'], [0.26, 'rgba(255,182,78,0.96)'], [0.58, 'rgba(236,96,40,0.6)'], [0.84, 'rgba(190,54,24,0.2)'], [1, 'rgba(170,44,20,0)']]);
    s.fireHot = blob(96, [[0, 'rgba(255,254,242,1)'], [0.3, 'rgba(255,230,150,0.96)'], [0.62, 'rgba(255,148,60,0.55)'], [1, 'rgba(220,70,28,0)']]);
    s.glowOrange = blob(96, [[0, 'rgba(255,186,96,0.9)'], [0.34, 'rgba(255,128,56,0.42)'], [0.7, 'rgba(240,90,40,0.12)'], [1, 'rgba(230,80,36,0)']]);
    s.glowRed = blob(96, [[0, 'rgba(255,118,80,0.9)'], [0.34, 'rgba(240,74,46,0.42)'], [0.7, 'rgba(200,50,30,0.12)'], [1, 'rgba(180,40,24,0)']]);
    s.glowWarm = blob(96, [[0, 'rgba(255,242,208,0.95)'], [0.36, 'rgba(255,214,140,0.42)'], [0.72, 'rgba(255,180,90,0.1)'], [1, 'rgba(255,170,80,0)']]);
    s.glowWhite = blob(64, [[0, 'rgba(255,252,240,1)'], [0.4, 'rgba(255,244,214,0.5)'], [1, 'rgba(255,236,196,0)']]);
    s.glowGreen = blob(96, [[0, 'rgba(206,238,160,0.9)'], [0.36, 'rgba(152,206,110,0.4)'], [0.72, 'rgba(112,166,76,0.12)'], [1, 'rgba(96,150,66,0)']]);
  },

  _buildDesk() {
    if (this.destroyed || typeof document === 'undefined') return;
    const c = this._desk || document.createElement('canvas');
    const bw = Math.max(1, Math.round(this._w * this._dpr));
    const bh = Math.max(1, Math.round(this._h * this._dpr));
    c.width = bw;
    c.height = bh;
    const g = c.getContext('2d');
    if (!g) return;
    g.setTransform(this._dpr, 0, 0, this._dpr, 0, 0);
    const w = this._w, h = this._h;
    g.fillStyle = '#181b16';
    g.fillRect(0, 0, w, h);
    // тёплый свет настольной лампы
    const light = g.createRadialGradient(w * 0.3, h * 0.24, 30, w * 0.42, h * 0.42, Math.max(w, h) * 0.9);
    light.addColorStop(0, 'rgba(74,72,54,0.55)');
    light.addColorStop(0.5, 'rgba(42,44,34,0.28)');
    light.addColorStop(1, 'rgba(12,14,10,0)');
    g.fillStyle = light;
    g.fillRect(0, 0, w, h);
    // разметка макетного коврика
    g.lineWidth = 1;
    g.strokeStyle = 'rgba(228,220,192,0.05)';
    g.beginPath();
    for (let x = 0; x < w; x += 56) { g.moveTo(x, 0); g.lineTo(x, h); }
    for (let y = 0; y < h; y += 56) { g.moveTo(0, y); g.lineTo(w, y); }
    g.stroke();
    g.strokeStyle = 'rgba(228,220,192,0.09)';
    g.beginPath();
    for (let x = 0; x < w; x += 224) { g.moveTo(x, 0); g.lineTo(x, h); }
    for (let y = 0; y < h; y += 224) { g.moveTo(0, y); g.lineTo(w, y); }
    g.stroke();
    // мелкие отметки/пыль на столе
    const rng = mulberry32(0xde5c);
    const n = Math.min(700, Math.round(w * h / 2400));
    for (let i = 0; i < n; i++) {
      g.fillStyle = rng() < 0.5 ? 'rgba(238,230,206,0.035)' : 'rgba(0,0,0,0.07)';
      g.fillRect(rng() * w, rng() * h, 1 + rng() * 2, 1 + rng() * 2);
    }
    // виньетка стола
    const v = g.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.28, w / 2, h / 2, Math.hypot(w, h) * 0.62);
    v.addColorStop(0, 'rgba(0,0,0,0)');
    v.addColorStop(0.74, 'rgba(0,0,0,0.24)');
    v.addColorStop(1, 'rgba(0,0,0,0.56)');
    g.fillStyle = v;
    g.fillRect(0, 0, w, h);
    // служебные надписи на планшете (видны в полосах за картой на портрете)
    g.font = '600 8.5px ' + F_MONO;
    g.fillStyle = 'rgba(236,229,211,0.3)';
    g.textAlign = 'left';
    g.textBaseline = 'middle';
    spacedText(g, 'БРОНЕФРОНТ · ШТАБ · ПРОЕКЦИЯ 2D', 14, 15, 1.8, 'left');
    g.textAlign = 'right';
    spacedText(g, 'ПОЛЕВОЙ ПЛАНШЕТ · ЛИСТ 02', w - 14, h - 15, 1.8, 'right');
    this._desk = c;
  },

  _buildGradients() {
    const ctx = this.ctx;
    if (!ctx) return;
    const w = this._w, h = this._h;
    const vig = ctx.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.36, w / 2, h / 2, Math.hypot(w, h) * 0.62);
    vig.addColorStop(0, 'rgba(25,22,14,0)');
    vig.addColorStop(0.72, 'rgba(25,22,14,0.16)');
    vig.addColorStop(1, 'rgba(20,18,12,0.44)');
    this._vigGrad = vig;
    const dmg = ctx.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.34, w / 2, h / 2, Math.hypot(w, h) * 0.6);
    dmg.addColorStop(0, 'rgba(196,50,28,0)');
    dmg.addColorStop(0.66, 'rgba(196,50,28,0.12)');
    dmg.addColorStop(1, 'rgba(196,50,28,0.88)');
    this._dmgGrad = dmg;
    const alert = ctx.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.3, w / 2, h / 2, Math.hypot(w, h) * 0.6);
    alert.addColorStop(0, 'rgba(214,70,36,0)');
    alert.addColorStop(0.62, 'rgba(214,70,36,0.16)');
    alert.addColorStop(1, 'rgba(200,54,28,0.72)');
    this._alertGrad = alert;
  },

  _buildGrain() {
    if (this.quality === 'low' || typeof document === 'undefined') { this._grainPattern = null; return; }
    if (this._grainTile) { this._grainPattern = null; return; }
    const c = document.createElement('canvas');
    c.width = c.height = 128;
    const g = c.getContext('2d');
    const img = g.createImageData(128, 128);
    const d = img.data;
    const rng = mulberry32(0x9a17);
    for (let i = 0; i < d.length; i += 4) {
      const v = rng();
      const col = v < 0.5 ? 255 : 0;
      d[i] = col; d[i + 1] = col; d[i + 2] = col;
      d[i + 3] = Math.floor(Math.abs(v - 0.5) * 110);
    }
    g.putImageData(img, 0, 0);
    this._grainTile = c;
    this._grainPattern = null;
  },

  /* ─────────── следы боя, впаянные в карту ─────────── */

  _replayGround() {
    const g = this._mapCtx;
    if (!g) return;
    g.setTransform(this._mapScale, 0, 0, this._mapScale, 0, 0);
    for (const c of this._craters) this._bakeCrater(c);
    for (const w of this._wrecks) this._bakeWreck(w);
    g.setTransform(this._mapScale, 0, 0, this._mapScale, 0, 0);
  },

  _addCrater(x, y, r, seed = 1, strength = 1) {
    const rec = { x: num(x, W / 2), y: num(y, H / 2), r: clamp(num(r, 24), 6, 120), seed: seed >>> 0 || 1, strength: clamp(num(strength, 1), 0.2, 1.4) };
    this._craters.push(rec);
    if (this._craters.length > 64) this._craters.shift();
    this._bakeCrater(rec);
  },

  _bakeCrater(rec) {
    const g = this._mapCtx;
    if (!g) return;
    const rng = mulberry32(rec.seed || 1);
    const r = rec.r, k = rec.strength ?? 1;
    g.save();
    g.translate(rec.x, rec.y);
    // угольное пятно
    for (let i = 0; i < 3; i++) {
      const a = rng() * TAU;
      const ox = Math.cos(a) * r * 0.32, oy = Math.sin(a) * r * 0.26;
      const rr = r * (1.05 + rng() * 0.7);
      const gr = g.createRadialGradient(ox, oy, rr * 0.08, ox, oy, rr * 1.45);
      gr.addColorStop(0, `rgba(20,17,12,${0.56 * k})`);
      gr.addColorStop(0.42, `rgba(34,28,20,${0.38 * k})`);
      gr.addColorStop(0.75, `rgba(66,50,32,${0.18 * k})`);
      gr.addColorStop(1, 'rgba(70,52,34,0)');
      g.fillStyle = gr;
      g.beginPath();
      g.arc(ox, oy, rr * 1.45, 0, TAU);
      g.fill();
    }
    // воронка
    const gr = g.createRadialGradient(-r * 0.16, -r * 0.18, r * 0.05, 0, 0, r * 0.88);
    gr.addColorStop(0, `rgba(13,11,8,${0.84 * k})`);
    gr.addColorStop(0.55, `rgba(34,27,19,${0.68 * k})`);
    gr.addColorStop(0.82, `rgba(96,78,52,${0.42 * k})`);
    gr.addColorStop(1, 'rgba(120,98,66,0)');
    g.fillStyle = gr;
    g.beginPath();
    g.ellipse(0, r * 0.05, r * 0.86, r * 0.72, 0, 0, TAU);
    g.fill();
    // светлый валик с северо-запада
    g.strokeStyle = `rgba(238,224,192,${0.32 * k})`;
    g.lineWidth = Math.max(1.2, r * 0.09);
    g.beginPath();
    g.ellipse(0, r * 0.05, r * 0.82, r * 0.68, 0, Math.PI * 1.02, Math.PI * 1.74);
    g.stroke();
    // трещины и выбросы
    g.strokeStyle = `rgba(24,20,14,${0.44 * k})`;
    g.lineWidth = Math.max(1, r * 0.055);
    for (let i = 0; i < 10; i++) {
      const a = rng() * TAU;
      const r0 = r * (0.8 + rng() * 0.28);
      const r1 = r0 + r * (0.26 + rng() * 0.55);
      g.beginPath();
      g.moveTo(Math.cos(a) * r0, Math.sin(a) * r0);
      g.lineTo(Math.cos(a + 0.1) * r1, Math.sin(a + 0.1) * r1);
      g.stroke();
    }
    for (let i = 0; i < 16; i++) {
      const a = rng() * TAU;
      const rd = r * (0.72 + rng() * 1.25);
      g.fillStyle = `rgba(36,30,22,${0.28 + rng() * 0.3})`;
      g.beginPath();
      g.arc(Math.cos(a) * rd, Math.sin(a) * rd, r * (0.03 + rng() * 0.05) + 0.6, 0, TAU);
      g.fill();
    }
    g.restore();
  },

  _addWreck(rec) {
    this._wrecks.push(rec);
    if (this._wrecks.length > 36) this._wrecks.shift();
    this._bakeWreck(rec);
  },

  _bakeWreck(rec) {
    const g = this._mapCtx;
    if (!g) return;
    const rng = mulberry32(rec.seed || 7);
    const kind = rec.wreckType || 'vehicle';
    g.save();
    g.translate(num(rec.x, W / 2), num(rec.y, H / 2));
    g.rotate(num(rec.angle, 0));

    if (kind === 'container') {
      const L = rec.L || 230, T = rec.T || 104;
      const hl = L / 2, ht = T / 2;
      g.save();
      g.scale(1, (T / L) * 1.35);
      const sc = g.createRadialGradient(0, 0, L * 0.12, 0, 0, L * 0.74);
      sc.addColorStop(0, 'rgba(15,13,10,0.68)');
      sc.addColorStop(0.52, 'rgba(28,24,18,0.46)');
      sc.addColorStop(1, 'rgba(40,32,22,0)');
      g.fillStyle = sc;
      g.beginPath();
      g.arc(0, 0, L * 0.74, 0, TAU);
      g.fill();
      g.restore();
      // искореженный каркас
      const pts = [];
      const n = 22;
      for (let i = 0; i < n; i++) {
        const a = (i / n) * TAU;
        pts.push([Math.cos(a) * hl * (0.8 + rng() * 0.16), Math.sin(a) * ht * (0.66 + rng() * 0.34)]);
      }
      poly(g, pts);
      g.fillStyle = '#2b2721';
      g.fill();
      g.strokeStyle = 'rgba(14,12,9,0.88)';
      g.lineWidth = 2.6;
      g.stroke();
      // рёбра
      for (let i = -4; i <= 4; i++) {
        const x = i * L * 0.092;
        g.strokeStyle = 'rgba(98,82,60,0.68)';
        g.lineWidth = 2.8;
        g.beginPath();
        g.moveTo(x, -ht * 0.82);
        g.lineTo(x + rng() * 10 - 5, ht * 0.82);
        g.stroke();
        g.strokeStyle = 'rgba(10,9,7,0.72)';
        g.lineWidth = 1.3;
        g.beginPath();
        g.moveTo(x - 2.4, -ht * 0.82);
        g.lineTo(x - 2.4 + rng() * 10 - 5, ht * 0.82);
        g.stroke();
      }
      // проломы
      for (let i = 0; i < 4; i++) {
        g.fillStyle = 'rgba(11,10,8,0.82)';
        g.beginPath();
        g.ellipse((rng() * 2 - 1) * hl * 0.56, (rng() * 2 - 1) * ht * 0.36, 9 + rng() * 16, 5 + rng() * 8, rng() * 3, 0, TAU);
        g.fill();
      }
      // обломки
      for (let i = 0; i < 26; i++) {
        const a = rng() * TAU;
        const rr2 = 0.45 + rng() * 0.85;
        const px = Math.cos(a) * hl * rr2, py = Math.sin(a) * ht * rr2 * 1.5;
        g.save();
        g.translate(px, py);
        g.rotate(rng() * TAU);
        g.fillStyle = `rgba(${44 + (rng() * 28 | 0)},${38 + (rng() * 22 | 0)},${28 + (rng() * 16 | 0)},0.92)`;
        g.fillRect(-4 - rng() * 5, -2 - rng() * 2, 7 + rng() * 11, 4 + rng() * 4);
        g.restore();
      }
      // тлеющие угли
      for (let i = 0; i < 7; i++) {
        g.fillStyle = 'rgba(255,140,58,0.6)';
        g.beginPath();
        g.arc((rng() * 2 - 1) * hl * 0.5, (rng() * 2 - 1) * ht * 0.44, 1.2 + rng() * 1.4, 0, TAU);
        g.fill();
      }
    } else if (kind === 'barricade') {
      const L = rec.L || 160, T = rec.T || 38;
      const sc = g.createRadialGradient(0, 0, 8, 0, 0, L * 0.6);
      sc.addColorStop(0, 'rgba(18,15,11,0.58)');
      sc.addColorStop(0.6, 'rgba(34,28,20,0.3)');
      sc.addColorStop(1, 'rgba(40,32,22,0)');
      g.fillStyle = sc;
      g.beginPath();
      g.ellipse(0, 2, L * 0.62, T * 1.5, 0, 0, TAU);
      g.fill();
      // разбитые блоки
      for (let i = 0; i < 5; i++) {
        const px = (i - 2) * L * 0.19 + (rng() * 14 - 7);
        const py = (rng() * 2 - 1) * T * 0.5;
        g.save();
        g.translate(px, py);
        g.rotate((rng() * 2 - 1) * 0.8 + (i % 2 ? 0.3 : -0.2));
        const w = L * (0.1 + rng() * 0.08), hh = T * (0.32 + rng() * 0.26);
        rr(g, -w / 2, -hh / 2, w, hh, 2);
        g.fillStyle = i % 2 ? '#4c463a' : '#37332c';
        g.fill();
        g.strokeStyle = 'rgba(12,11,9,0.8)';
        g.lineWidth = 1.8;
        g.stroke();
        g.fillStyle = 'rgba(240,222,180,0.22)';
        g.fillRect(-w / 2 + 2, -hh / 2 + 1.5, w - 4, 1.8);
        g.restore();
      }
      for (let i = 0; i < 18; i++) {
        g.fillStyle = `rgba(${70 + rng() * 40 | 0},${64 + rng() * 32 | 0},${52 + rng() * 24 | 0},0.9)`;
        g.beginPath();
        g.arc((rng() * 2 - 1) * L * 0.48, (rng() * 2 - 1) * T * 0.9, 1.4 + rng() * 3, rng() * 3, TAU);
        g.fill();
      }
    } else if (kind === 'barrel') {
      const sc = g.createRadialGradient(0, 0, 4, 0, 0, 44);
      sc.addColorStop(0, 'rgba(13,11,8,0.82)');
      sc.addColorStop(0.45, 'rgba(34,25,17,0.6)');
      sc.addColorStop(0.8, 'rgba(64,46,28,0.3)');
      sc.addColorStop(1, 'rgba(70,50,30,0)');
      g.fillStyle = sc;
      g.beginPath();
      g.arc(0, 0, 44, 0, TAU);
      g.fill();
      g.strokeStyle = 'rgba(12,10,8,0.6)';
      g.lineWidth = 2;
      for (let i = 0; i < 7; i++) {
        const a = rng() * TAU;
        g.beginPath();
        g.moveTo(Math.cos(a) * 10, Math.sin(a) * 10);
        g.lineTo(Math.cos(a) * (20 + rng() * 22), Math.sin(a) * (20 + rng() * 22));
        g.stroke();
      }
      g.save();
      g.rotate(rng() * TAU);
      g.fillStyle = 'rgba(86,48,28,0.86)';
      g.beginPath();
      g.ellipse(7, 2, 12, 8, 0.2, 0, TAU);
      g.fill();
      g.strokeStyle = 'rgba(16,12,9,0.8)';
      g.lineWidth = 1.6;
      g.stroke();
      g.restore();
      g.fillStyle = 'rgba(255,138,58,0.55)';
      for (let i = 0; i < 4; i++) {
        g.beginPath();
        g.arc((rng() * 2 - 1) * 18, (rng() * 2 - 1) * 16, 1.1 + rng() * 1.2, 0, TAU);
        g.fill();
      }
    } else {
      // остов машины (враг или игрок)
      const spec = SPECS[rec.specType] || SPECS.strela;
      const boss = !!spec.boss;
      const hl = spec.hullL / 2, hw = spec.hullW / 2;
      const sc = g.createRadialGradient(0, 0, hl * 0.2, 0, 0, hl * (boss ? 1.8 : 1.6));
      sc.addColorStop(0, 'rgba(14,12,9,0.72)');
      sc.addColorStop(0.55, 'rgba(30,24,18,0.42)');
      sc.addColorStop(1, 'rgba(40,32,22,0)');
      g.fillStyle = sc;
      g.beginPath();
      g.arc(0, 0, hl * (boss ? 1.8 : 1.6), 0, TAU);
      g.fill();
      // гусеницы
      const hww = hw - spec.trackW * 0.28;
      for (const s of [-1, 1]) {
        rr(g, -hl - spec.trackOver, s * (hw - spec.trackW * 0.45) - spec.trackW / 2, spec.hullL + spec.trackOver * 2, spec.trackW, 3);
        g.fillStyle = '#17150f';
        g.fill();
        g.strokeStyle = 'rgba(8,7,6,0.9)';
        g.lineWidth = 1.6;
        g.stroke();
      }
      poly(g, hullPoints(spec.shape, hl * 0.95, hww * 0.96));
      g.fillStyle = '#2b2721';
      g.fill();
      g.strokeStyle = 'rgba(10,9,7,0.9)';
      g.lineWidth = 2.2;
      g.stroke();
      // прогоревшие рёбра корпуса
      g.strokeStyle = 'rgba(104,86,62,0.55)';
      g.lineWidth = 1.8;
      g.beginPath();
      g.moveTo(-hl * 0.7, -hww * 0.72);
      g.lineTo(hl * 0.4, -hww * 0.78);
      g.moveTo(-hl * 0.6, hww * 0.6);
      g.lineTo(hl * 0.5, hww * 0.68);
      g.stroke();
      // башня
      g.save();
      g.translate(spec.pivot, 0);
      g.rotate(num(rec.turretAngle, rec.angle) - num(rec.angle, 0));
      const tl = spec.turretL / 2, tw = spec.turretW / 2;
      if (!spec.mortar) {
        const bw = spec.gunW * (boss ? 1.2 : 1);
        if (boss) {
          for (const s of [-1, 1]) {
            rr(g, tl * 0.4, s * tw * 0.34 - bw / 2, spec.gunLen - tl * 0.4, bw, 1.5);
            g.fillStyle = '#2a2620'; g.fill();
            g.strokeStyle = 'rgba(8,7,6,0.9)'; g.lineWidth = 1.4; g.stroke();
          }
        } else {
          rr(g, tl * 0.4, -bw / 2, spec.gunLen - tl * 0.4, bw, 1.5);
          g.fillStyle = '#2a2620'; g.fill();
          g.strokeStyle = 'rgba(8,7,6,0.9)'; g.lineWidth = 1.4; g.stroke();
        }
      }
      poly(g, turretPoints(spec.turretShape, tl, tw));
      g.fillStyle = '#302b25';
      g.fill();
      g.strokeStyle = 'rgba(9,8,7,0.92)';
      g.lineWidth = 2;
      g.stroke();
      // тлеющие угли на остове
      for (let i = 0; i < (boss ? 8 : 4); i++) {
        g.fillStyle = 'rgba(255,136,56,0.66)';
        g.beginPath();
        g.arc((rng() * 2 - 1) * tl * 0.6, (rng() * 2 - 1) * tw * 0.6, 1 + rng() * 1.4, 0, TAU);
        g.fill();
      }
      g.restore();
      // разбросанные обломки
      for (let i = 0; i < (boss ? 22 : 11); i++) {
        const a = rng() * TAU;
        const d0 = hl * (0.6 + rng() * 0.9);
        g.save();
        g.translate(Math.cos(a) * d0, Math.sin(a) * d0);
        g.rotate(rng() * TAU);
        g.fillStyle = `rgba(${34 + (rng() * 24 | 0)},${30 + (rng() * 20 | 0)},${24 + (rng() * 14 | 0)},0.92)`;
        g.fillRect(-2.5 - rng() * 3, -1.6 - rng() * 2, 5 + rng() * 8, 3 + rng() * 3);
        if (rng() < 0.25) { g.fillStyle = 'rgba(190,80,44,0.5)'; g.fillRect(-1, -1, 3, 2); }
        g.restore();
      }
    }
    g.restore();
  },

  _bakeGroundDebris(p) {
    const g = this._mapCtx;
    if (!g) return;
    g.save();
    g.fillStyle = p.color || 'rgba(40,34,26,0.6)';
    g.beginPath();
    g.ellipse(p.x, p.y, Math.max(0.9, p.w * 0.7), Math.max(0.7, p.h * 0.75), p.rot || 0, 0, TAU);
    g.fill();
    g.restore();
  },

  /** Короткий отпечаток гусениц на карте (рисуется в слое карты). */
  _stampTrack(x, y, angle, spec, strength = 1) {
    const g = this._mapCtx;
    if (!g || this.quality === 'low') return;
    const vs = this._vs;
    const hw = spec.hullW / 2;
    const tw = spec.trackW;
    g.save();
    g.translate(x, y);
    g.rotate(angle);
    g.fillStyle = `rgba(30,27,20,${0.105 * strength})`;
    for (const s of [-1, 1]) {
      g.fillRect(-3.4 * vs, s * (hw - tw * 0.45) * vs - tw * 0.4 * vs, 6.8 * vs, tw * 0.8 * vs);
    }
    g.fillStyle = `rgba(255,250,236,${0.05 * strength})`;
    for (const s of [-1, 1]) {
      g.fillRect(-2.4 * vs, s * (hw - tw * 0.45) * vs - tw * 0.4 * vs, 2.6 * vs, tw * 0.1 * vs);
    }
    g.restore();
  }

});

/* ══════════════════════════════════════════════════════════════════════════
 *  Укрытия: запечённые спрайты (тени — отдельно, в мировых координатах)
 * ══════════════════════════════════════════════════════════════════════════ */

Object.assign(Render2D.prototype, {

  _buildObstacleSprites() {
    if (this.destroyed || typeof document === 'undefined') return;
    this._objSprites.clear();
    const os = this._computeObjScale();
    this._objScale = os;
    for (const o of OBSTACLES) {
      const vertical = o.h > o.w * 1.2;
      const L = vertical ? o.h : o.w;
      const T = vertical ? o.w : o.h;
      const pad = o.type === 'bunker' ? 42 : 30;
      const c = document.createElement('canvas');
      c.width = Math.ceil((L + pad * 2) * os);
      c.height = Math.ceil((T + pad * 2) * os);
      const g = c.getContext('2d');
      g.setTransform(os, 0, 0, os, (pad + L / 2) * os, (pad + T / 2) * os);
      g.lineJoin = 'round';
      g.lineCap = 'round';
      const rng = mulberry32(hashStr(o.id));
      let meta = { cracks: [], scorch: [] };
      if (o.type === 'bunker') this._paintBunkerSprite(g, L, T, rng, o.id);
      else if (o.type === 'container') meta = this._paintContainerSprite(g, L, T, rng, o.id);
      else if (o.type === 'barricade') meta = this._paintBarricadeSprite(g, L, T, rng, o.id);
      else meta = this._paintBarrelSprite(g, L, T, rng, o.id);
      this._objSprites.set(o.id, { canvas: c, L, T, pad, vertical, cracks: meta.cracks, scorch: meta.scorch });
    }
  },

  _paintBunkerSprite(g, L, T, rng, id) {
    const hl = L / 2, ht = T / 2;
    const ink = '#161913';
    const long = L > T * 1.5;
    // бетонный цоколь
    rr(g, -hl - 3, -ht - 3, L + 6, T + 6, 8);
    const fg = g.createLinearGradient(-hl, -ht, hl * 0.6, ht);
    fg.addColorStop(0, '#626253');
    fg.addColorStop(0.6, '#4b4c40');
    fg.addColorStop(1, '#33352b');
    g.fillStyle = fg;
    g.fill();
    g.strokeStyle = ink;
    g.lineWidth = 2.2;
    g.stroke();

    // мешки с песком по углам (поверх цоколя, под крышей)
    const bag = (x, y, ang, w = 23, hh = 8.6) => {
      g.save();
      g.translate(x, y);
      g.rotate(ang);
      rr(g, -w / 2, -hh / 2, w, hh, hh / 2 - 0.4);
      const bg = g.createLinearGradient(0, -hh / 2, 0, hh / 2);
      bg.addColorStop(0, '#b7ad86');
      bg.addColorStop(0.55, '#968c6c');
      bg.addColorStop(1, '#6e6850');
      g.fillStyle = bg;
      g.fill();
      g.strokeStyle = 'rgba(20,21,15,0.74)';
      g.lineWidth = 1.4;
      g.stroke();
      g.strokeStyle = 'rgba(255,248,225,0.32)';
      g.lineWidth = 1;
      g.beginPath();
      g.moveTo(-w / 2 + 3, -hh / 2 + 2);
      g.lineTo(w / 2 - 4, -hh / 2 + 2);
      g.stroke();
      g.strokeStyle = 'rgba(22,23,16,0.4)';
      g.beginPath();
      g.moveTo(-1, -hh / 2 + 1.5);
      g.lineTo(0.5, hh / 2 - 1.5);
      g.stroke();
      g.restore();
    };
    if (long) {
      for (const sx of [-1, 1]) {
        bag(sx * (hl - 2), -ht + 1, 0.08 * sx, 26, 9);
        bag(sx * (hl - 2), ht - 1, -0.08 * sx, 26, 9);
      }
      for (const x of [-L * 0.16, L * 0.16]) {
        bag(x, -ht + 0.6, 0.02, 27, 9);
        bag(x, ht - 0.6, -0.02, 27, 9);
      }
    } else {
      for (const sx of [-1, 1]) for (const sy of [-1, 1]) bag(sx * (hl - 1.5), sy * (ht - 1.5), sx * sy * 0.14, 25, 9);
    }

    // крыша
    const ix = 9;
    rr(g, -hl + ix, -ht + ix, L - ix * 2, T - ix * 2, 5);
    const rg = g.createLinearGradient(-hl, -ht, hl * 0.66, ht);
    rg.addColorStop(0, '#aca68f');
    rg.addColorStop(0.42, '#8c8874');
    rg.addColorStop(1, '#5e5c4e');
    g.fillStyle = rg;
    g.fill();
    g.strokeStyle = ink;
    g.lineWidth = 2.4;
    g.stroke();
    // фаска: свет сверху-слева, тень снизу-справа
    g.save();
    rr(g, -hl + ix, -ht + ix, L - ix * 2, T - ix * 2, 5);
    g.clip();
    g.strokeStyle = 'rgba(248,240,214,0.56)';
    g.lineWidth = 3.2;
    g.beginPath();
    g.moveTo(-hl + ix + 5, ht - ix - 2.4);
    g.lineTo(-hl + ix + 5, -ht + ix + 4);
    g.lineTo(hl - ix - 5, -ht + ix + 4);
    g.stroke();
    g.strokeStyle = 'rgba(14,16,12,0.56)';
    g.lineWidth = 4;
    g.beginPath();
    g.moveTo(hl - ix - 4, -ht + ix + 5);
    g.lineTo(hl - ix - 4, ht - ix - 4);
    g.lineTo(-hl + ix + 5, ht - ix - 4);
    g.stroke();
    // стыки плит
    g.strokeStyle = 'rgba(22,24,18,0.26)';
    g.lineWidth = 1.3;
    rr(g, -hl + ix + 20, -ht + ix + 20, L - ix * 2 - 40, T - ix * 2 - 40, 3);
    g.stroke();
    g.beginPath();
    g.moveTo(-hl + ix + 20, 0);
    g.lineTo(hl - ix - 20, 0);
    g.stroke();
    // лёгкая зернистость бетона
    for (let i = 0; i < 110; i++) {
      g.fillStyle = rng() < 0.5 ? `rgba(250,242,218,${0.03 + rng() * 0.06})` : `rgba(16,18,13,${0.03 + rng() * 0.07})`;
      const px = -hl + ix + 8 + rng() * (L - ix * 2 - 16);
      const py = -ht + ix + 8 + rng() * (T - ix * 2 - 16);
      g.fillRect(px, py, 1 + rng() * 2.2, 1 + rng() * 1.6);
    }
    g.restore();

    // вентиляционные решётки
    const vent = (vx, vy, vw, vh) => {
      g.save();
      g.translate(vx, vy);
      rr(g, -vw / 2, -vh / 2, vw, vh, 2.6);
      g.fillStyle = '#33352e';
      g.fill();
      g.strokeStyle = 'rgba(14,16,12,0.9)';
      g.lineWidth = 1.5;
      g.stroke();
      g.strokeStyle = 'rgba(224,216,192,0.34)';
      g.lineWidth = 1.1;
      g.beginPath();
      const n = 5;
      for (let i = 1; i < n; i++) {
        const yy = -vh / 2 + (vh * i) / n;
        g.moveTo(-vw / 2 + 2.4, yy);
        g.lineTo(vw / 2 - 2.4, yy);
      }
      g.stroke();
      g.restore();
    };
    // люки
    const r1 = clamp(T * 0.125, 11, 18);
    const dome = (dx, dy, r) => {
      g.beginPath();
      g.arc(dx, dy, r + 4.6, 0, TAU);
      g.fillStyle = '#3b3d34';
      g.fill();
      g.strokeStyle = ink;
      g.lineWidth = 2;
      g.stroke();
      // болты
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * TAU + 0.3;
        g.fillStyle = 'rgba(226,218,194,0.42)';
        g.beginPath();
        g.arc(dx + Math.cos(a) * (r + 2.2), dy + Math.sin(a) * (r + 2.2), 0.95, 0, TAU);
        g.fill();
      }
      const dg = g.createRadialGradient(dx - r * 0.36, dy - r * 0.4, r * 0.12, dx, dy, r);
      dg.addColorStop(0, '#d3ccb4');
      dg.addColorStop(0.45, '#9c9781');
      dg.addColorStop(1, '#5c5a4c');
      g.fillStyle = dg;
      g.beginPath();
      g.arc(dx, dy, r, 0, TAU);
      g.fill();
      g.strokeStyle = ink;
      g.lineWidth = 1.8;
      g.stroke();
      g.strokeStyle = 'rgba(22,24,18,0.5)';
      g.lineWidth = 1.2;
      g.beginPath();
      g.arc(dx, dy, r * 0.64, 0, TAU);
      g.stroke();
      // рукоять
      g.strokeStyle = 'rgba(22,24,18,0.85)';
      g.lineWidth = 2.3;
      g.beginPath();
      g.moveTo(dx - r * 0.38, dy);
      g.lineTo(dx + r * 0.38, dy);
      g.stroke();
      g.strokeStyle = 'rgba(248,240,214,0.36)';
      g.lineWidth = 1;
      g.beginPath();
      g.moveTo(dx - r * 0.34, dy - 1.4);
      g.lineTo(dx + r * 0.34, dy - 1.4);
      g.stroke();
    };
    if (long) {
      dome(-L * 0.27, -T * 0.02, r1 * 0.86);
      dome(L * 0.12, T * 0.03, r1 * 0.68);
      vent(L * 0.37, -T * 0.24, 40, 17);
      vent(L * 0.37, T * 0.25, 40, 17);
      vent(-L * 0.05, T * 0.28, 34, 14);
    } else {
      dome(-L * 0.09, -T * 0.03, r1);
      dome(L * 0.27, T * 0.16, r1 * 0.56);
      vent(L * 0.21, -T * 0.22, 34, 15);
      vent(-L * 0.25, T * 0.22, 24, 13);
    }

    // антенна с маячком
    const abx = long ? -L * 0.37 : -L * 0.31;
    const aby = -T * 0.3;
    const atx = abx - (long ? 16 : 12), aty = aby - T * 0.27;
    g.strokeStyle = 'rgba(20,22,16,0.9)';
    g.lineWidth = 2;
    g.beginPath();
    g.moveTo(abx, aby);
    g.lineTo(atx, aty);
    g.stroke();
    g.lineWidth = 1.3;
    g.beginPath();
    g.moveTo(abx - 2.4, aby - 6);
    g.lineTo(abx + 4.4, aby - 5);
    g.moveTo(abx - 5.6, aby - 12);
    g.lineTo(abx + 1.4, aby - 11);
    g.stroke();
    g.fillStyle = '#2f3129';
    g.beginPath();
    g.arc(abx, aby, 4.2, 0, TAU);
    g.fill();
    g.strokeStyle = ink;
    g.lineWidth = 1.4;
    g.stroke();
    g.fillStyle = '#e8532f';
    g.beginPath();
    g.arc(atx, aty, 2.3, 0, TAU);
    g.fill();
    g.fillStyle = 'rgba(255,238,208,0.75)';
    g.beginPath();
    g.arc(atx - 0.6, aty - 0.7, 0.8, 0, TAU);
    g.fill();

    // трафарет на крыше
    const info = { 'bunker-center': ['КП-7', 'ЦЕНТР'], 'bunker-left': ['КП-2', 'ЗАПАД'], 'bunker-right': ['КП-3', 'ВОСТОК'] }[id] || ['КП', 'ШТАБ'];
    g.save();
    g.translate(long ? -L * 0.04 : -L * 0.04, long ? T * 0.29 : T * 0.29);
    g.textAlign = 'left';
    g.textBaseline = 'middle';
    g.font = `600 ${long ? 24 : 20}px ${F_DISPLAY}`;
    g.fillStyle = 'rgba(24,26,20,0.62)';
    spacedText(g, info[0], 0, 0, 2.2, 'left');
    g.font = `600 ${long ? 8.5 : 8}px ${F_MONO}`;
    g.fillStyle = 'rgba(24,26,20,0.52)';
    spacedText(g, `ШТАБ · ${info[1]}`, 1, 14, 1.8, 'left');
    g.restore();

    // потёки ржавчины
    for (let i = 0; i < 3; i++) {
      const px = (rng() * 2 - 1) * hl * 0.68;
      const py = -ht + ix + 12 + rng() * 10;
      g.strokeStyle = `rgba(126,74,40,${0.16 + rng() * 0.14})`;
      g.lineWidth = 1.6 + rng() * 2;
      g.beginPath();
      g.moveTo(px, py);
      g.lineTo(px + rng() * 3 - 1.5, py + 12 + rng() * 16);
      g.stroke();
    }
  },

  _paintContainerSprite(g, L, T, rng, id) {
    const hl = L / 2, ht = T / 2;
    const ink = '#141710';
    // корпус
    rr(g, -hl, -ht, L, T, 4.5);
    const bg = g.createLinearGradient(-hl, -ht, hl * 0.6, ht);
    bg.addColorStop(0, '#858568');
    bg.addColorStop(0.42, '#676850');
    bg.addColorStop(1, '#444638');
    g.fillStyle = bg;
    g.fill();
    g.strokeStyle = ink;
    g.lineWidth = 2.3;
    g.stroke();

    // гофра (рёбра) — до дверей
    g.save();
    g.beginPath();
    g.rect(-hl + 7, -ht + 6, L - 44, T - 12);
    g.clip();
    for (let x = -hl + 13; x < hl - 37; x += 9.2) {
      g.strokeStyle = 'rgba(16,18,13,0.34)';
      g.lineWidth = 1.8;
      g.beginPath();
      g.moveTo(x, -ht + 5);
      g.lineTo(x, ht - 5);
      g.stroke();
      g.strokeStyle = 'rgba(242,236,212,0.17)';
      g.lineWidth = 1.25;
      g.beginPath();
      g.moveTo(x + 1.7, -ht + 5);
      g.lineTo(x + 1.7, ht - 5);
      g.stroke();
    }
    g.restore();

    // верхняя/нижняя балки
    g.fillStyle = 'rgba(16,18,13,0.38)';
    g.fillRect(-hl + 2, -ht, L - 4, 6.5);
    g.fillRect(-hl + 2, ht - 6.5, L - 4, 6.5);
    g.fillStyle = 'rgba(246,238,214,0.20)';
    g.fillRect(-hl + 4, -ht + 1, L - 8, 1.5);
    g.fillStyle = 'rgba(16,18,13,0.28)';
    g.fillRect(-hl, -ht + 2, 6.5, T - 4);

    // угловые фитинги
    for (const sx of [-1, 1]) {
      for (const sy of [-1, 1]) {
        const fx = sx > 0 ? hl - 13.5 : -hl;
        const fy = sy > 0 ? ht - 12.5 : -ht;
        rr(g, fx, fy, 13.5, 12.5, 1.8);
        g.fillStyle = '#2c2d26';
        g.fill();
        g.strokeStyle = ink;
        g.lineWidth = 1.5;
        g.stroke();
        g.fillStyle = 'rgba(8,9,7,0.8)';
        g.beginPath();
        g.arc(fx + 6.7, fy + 6.2, 2, 0, TAU);
        g.fill();
        g.fillStyle = 'rgba(236,228,204,0.28)';
        g.beginPath();
        g.arc(fx + 6.2, fy + 5.6, 0.9, 0, TAU);
        g.fill();
      }
    }

    // двери (правый торец)
    const dx0 = hl - 37;
    g.fillStyle = 'rgba(212,204,176,0.10)';
    g.fillRect(dx0, -ht + 8, 29, T - 16);
    g.strokeStyle = 'rgba(14,16,12,0.75)';
    g.lineWidth = 1.9;
    g.beginPath();
    g.moveTo(dx0, -ht + 8);
    g.lineTo(dx0, ht - 8);
    g.moveTo(dx0 + 14.5, -ht + 8);
    g.lineTo(dx0 + 14.5, ht - 8);
    g.stroke();
    for (const rx of [dx0 + 6, dx0 + 22]) {
      g.strokeStyle = 'rgba(20,22,17,0.9)';
      g.lineWidth = 2.4;
      g.beginPath();
      g.moveTo(rx, -ht + 11);
      g.lineTo(rx, ht - 11);
      g.stroke();
      g.strokeStyle = 'rgba(244,236,212,0.28)';
      g.lineWidth = 1;
      g.beginPath();
      g.moveTo(rx - 0.7, -ht + 11);
      g.lineTo(rx - 0.7, ht - 11);
      g.stroke();
      rr(g, rx - 4, -3.4, 8, 7, 1.6);
      g.fillStyle = '#3a3c32';
      g.fill();
      g.strokeStyle = ink;
      g.lineWidth = 1;
      g.stroke();
    }
    for (let i = 0; i < 3; i++) {
      const hy = -28 + i * 26;
      g.fillStyle = '#33352c';
      g.fillRect(dx0 + 27, hy - 3.4, 6, 7);
      g.strokeStyle = ink;
      g.lineWidth = 1;
      g.strokeRect(dx0 + 27, hy - 3.4, 6, 7);
    }

    // маркировка
    const labels = { 'container-nw': 'БР-11', 'container-ne': 'БР-12', 'container-sw': 'БР-13', 'container-se': 'БР-14' };
    const label = labels[id] || 'БР-00';
    g.save();
    g.translate(-hl + 32, 3);
    g.textAlign = 'left';
    g.textBaseline = 'middle';
    g.font = `600 25px ${F_DISPLAY}`;
    g.fillStyle = 'rgba(242,234,210,0.9)';
    spacedText(g, label, 0, 0, 2.4, 'left');
    g.fillStyle = 'rgba(20,22,16,0.5)';
    g.fillRect(0, 13, 64, 1.4);
    g.font = `600 8.5px ${F_MONO}`;
    g.fillStyle = 'rgba(242,234,210,0.66)';
    spacedText(g, '24 000 КГ · СЕКТОР 7', 1, 24, 1.5, 'left');
    g.restore();

    // предупреждающий ромб у дверей
    g.save();
    g.translate(dx0 - 14, 25);
    g.rotate(Math.PI / 4);
    rr(g, -6, -6, 12, 12, 1.2);
    g.fillStyle = '#e3a23b';
    g.fill();
    g.strokeStyle = ink;
    g.lineWidth = 1.3;
    g.stroke();
    g.rotate(-Math.PI / 4);
    g.fillStyle = '#2a241a';
    g.fillRect(-1.3, -4, 2.6, 5.2);
    g.beginPath();
    g.arc(0, 3.4, 1.4, 0, TAU);
    g.fill();
    g.restore();

    // ржавчина, царапины, потёртости
    for (let i = 0; i < 4; i++) {
      const rx = -hl + 16 + rng() * (L - 80);
      const ry = (rng() < 0.5 ? -1 : 1) * (ht - 10 - rng() * 8);
      const gr = g.createRadialGradient(rx, ry, 1, rx, ry, 14 + rng() * 12);
      gr.addColorStop(0, `rgba(142,84,42,${0.24 + rng() * 0.14})`);
      gr.addColorStop(1, 'rgba(142,84,42,0)');
      g.fillStyle = gr;
      g.beginPath();
      g.ellipse(rx, ry, 16 + rng() * 10, 8 + rng() * 6, rng() * 0.8, 0, TAU);
      g.fill();
    }
    g.strokeStyle = 'rgba(248,240,218,0.22)';
    g.lineWidth = 1;
    for (let i = 0; i < 5; i++) {
      const sx = -hl + 20 + rng() * (L - 100), sy = (rng() * 2 - 1) * ht * 0.5;
      g.beginPath();
      g.moveTo(sx, sy);
      g.lineTo(sx + 10 + rng() * 16, sy + rng() * 3 - 1.5);
      g.stroke();
    }

    // данные для повреждений
    const cracks = [];
    const scorch = [];
    for (let i = 0; i < 3; i++) {
      const edge = i === 0 ? -1 : i === 1 ? 1 : 0;
      let px = edge === 0 ? -hl + 30 + rng() * (L - 80) : (edge < 0 ? -hl + 8 : hl - 44);
      let py = edge === 0 ? (rng() < 0.5 ? -ht + 7 : ht - 7) : (rng() * 2 - 1) * ht * 0.6;
      const pts = [[px, py]];
      let ang = Math.atan2((rng() * 2 - 1) * 30 - py, (rng() * 2 - 1) * (L * 0.5) - px);
      const segs = 5 + Math.floor(rng() * 3);
      for (let k = 0; k < segs; k++) {
        ang += (rng() * 2 - 1) * 0.8;
        const step = 9 + rng() * 12;
        px = clamp(px + Math.cos(ang) * step, -hl + 10, hl - 46);
        py = clamp(py + Math.sin(ang) * step, -ht + 8, ht - 8);
        pts.push([px, py]);
      }
      cracks.push({ pts, t: 0.16 + i * 0.22, w: 1.5 + rng() * 0.7 });
    }
    for (let i = 0; i < 4; i++) {
      scorch.push({ x: -hl + 22 + rng() * (L - 80), y: (rng() * 2 - 1) * ht * 0.52, rx: 22 + rng() * 26, ry: 15 + rng() * 16, rot: rng() * 3, a: 0.5 + rng() * 0.22 });
    }
    return { cracks, scorch };
  },

  _paintBarricadeSprite(g, L, T, rng, id) {
    const hl = L / 2, ht = T / 2;
    const ink = '#161913';
    rr(g, -hl, -ht, L, T, 5.5);
    const bg = g.createLinearGradient(-hl, -ht, hl * 0.4, ht);
    bg.addColorStop(0, '#cbc2a5');
    bg.addColorStop(0.5, '#aba38b');
    bg.addColorStop(1, '#827d69');
    g.fillStyle = bg;
    g.fill();
    g.strokeStyle = ink;
    g.lineWidth = 2.2;
    g.stroke();
    // верхняя скошенная грань
    rr(g, -hl + 4.5, -ht + 4.5, L - 9, T - 9, 3);
    const tg = g.createLinearGradient(0, -ht, 0, ht);
    tg.addColorStop(0, '#d8cfb4');
    tg.addColorStop(0.55, '#bdb59b');
    tg.addColorStop(1, '#a19a83');
    g.fillStyle = tg;
    g.fill();
    g.strokeStyle = 'rgba(24,26,20,0.32)';
    g.lineWidth = 1.2;
    g.stroke();
    // сигнальная полоса
    g.save();
    rr(g, -hl + 5, -ht + 5, L - 10, T - 10, 2.6);
    g.clip();
    g.fillStyle = 'rgba(225,171,68,0.94)';
    g.fillRect(-L * 0.245, -ht, L * 0.49, T);
    g.strokeStyle = 'rgba(30,31,23,0.88)';
    g.lineWidth = 6.6;
    g.beginPath();
    for (let x = -L * 0.245 - 22; x < L * 0.245 + 16; x += 13.5) {
      g.moveTo(x, ht);
      g.lineTo(x + T, -ht);
    }
    g.stroke();
    // потёртости на полосе
    for (let i = 0; i < 10; i++) {
      g.fillStyle = `rgba(214,204,178,${0.14 + rng() * 0.2})`;
      g.fillRect(-L * 0.24 + rng() * L * 0.48, -ht + 5 + rng() * (T - 10), 2 + rng() * 6, 1 + rng() * 2);
    }
    g.restore();
    g.strokeStyle = 'rgba(24,26,20,0.62)';
    g.lineWidth = 1.4;
    g.beginPath();
    g.moveTo(-L * 0.245, -ht + 5);
    g.lineTo(-L * 0.245, ht - 5);
    g.moveTo(L * 0.245, -ht + 5);
    g.lineTo(L * 0.245, ht - 5);
    g.stroke();
    // строповочные отверстия
    for (const sx of [-1, 1]) {
      rr(g, sx * L * 0.37 - 6, -3.6, 12, 7.2, 3.2);
      g.fillStyle = '#2f3129';
      g.fill();
      g.strokeStyle = 'rgba(246,238,214,0.28)';
      g.lineWidth = 1;
      g.stroke();
    }
    // торцевые отражатели
    for (const sx of [-1, 1]) {
      rr(g, sx * (hl - 10) - 2.4, -4.4, 4.8, 8.8, 1.8);
      g.fillStyle = '#ef6a38';
      g.fill();
      g.strokeStyle = ink;
      g.lineWidth = 1.1;
      g.stroke();
      g.fillStyle = 'rgba(255,236,206,0.55)';
      g.fillRect(sx * (hl - 10) - 1.2, -3.2, 1.4, 3.2);
    }
    // сколы и трещинки
    g.fillStyle = 'rgba(212,200,174,0.86)';
    for (let i = 0; i < 4; i++) {
      const cx = -hl + 18 + rng() * (L - 36);
      const cy = (rng() < 0.5 ? -1 : 1) * ht;
      g.beginPath();
      g.moveTo(cx - 3 - rng() * 3, cy);
      g.lineTo(cx, cy - (rng() < 0.5 ? -1 : 1) * (2 + rng() * 3.4));
      g.lineTo(cx + 3 + rng() * 3, cy);
      g.closePath();
      g.fill();
    }
    g.strokeStyle = 'rgba(24,26,20,0.34)';
    g.lineWidth = 1;
    for (let i = 0; i < 3; i++) {
      let px = -hl + 22 + rng() * (L * 0.36), py = -ht + 9 + rng() * 8;
      g.beginPath();
      g.moveTo(px, py);
      for (let k = 0; k < 3; k++) {
        px += 4 + rng() * 7;
        py += (rng() * 2 - 1) * 5;
        g.lineTo(px, py);
      }
      g.stroke();
    }

    const cracks = [];
    const scorch = [];
    for (let i = 0; i < 3; i++) {
      let px = -hl + 26 + i * (L * 0.18) + rng() * 12;
      let py = (rng() < 0.5 ? -1 : 1) * (ht - 8);
      const pts = [[px, py]];
      for (let k = 0; k < 4; k++) {
        px += 5 + rng() * 9;
        py += (rng() * 2 - 1) * 9;
        pts.push([clamp(px, -hl + 6, hl - 6), clamp(py, -ht + 5, ht - 5)]);
      }
      cracks.push({ pts, t: 0.2 + i * 0.2, w: 1.5 + rng() * 0.6 });
    }
    for (let i = 0; i < 3; i++) {
      scorch.push({ x: -hl + 24 + rng() * (L - 48), y: (rng() * 2 - 1) * ht * 0.4, rx: 17 + rng() * 18, ry: 10 + rng() * 8, rot: rng() * 3, a: 0.5 + rng() * 0.24 });
    }
    return { cracks, scorch };
  },

  _paintBarrelSprite(g, L, T, rng, id) {
    const r = Math.min(L, T) * 0.44;
    const ink = '#17110d';
    g.beginPath();
    g.arc(0, 0, r + 1.6, 0, TAU);
    g.fillStyle = 'rgba(20,14,10,0.55)';
    g.fill();
    const bg = g.createRadialGradient(-r * 0.32, -r * 0.36, r * 0.08, 0, 0, r * 1.02);
    bg.addColorStop(0, '#f88e56');
    bg.addColorStop(0.32, '#dd5b31');
    bg.addColorStop(0.68, '#ab361d');
    bg.addColorStop(1, '#6c2314');
    g.beginPath();
    g.arc(0, 0, r, 0, TAU);
    g.fillStyle = bg;
    g.fill();
    g.strokeStyle = ink;
    g.lineWidth = 2.2;
    g.stroke();
    // обручи
    for (const rr2 of [r * 0.82, r * 0.6]) {
      g.strokeStyle = 'rgba(46,19,12,0.55)';
      g.lineWidth = 1.5;
      g.beginPath();
      g.arc(0, 0, rr2, 0, TAU);
      g.stroke();
      g.strokeStyle = 'rgba(255,222,190,0.2)';
      g.lineWidth = 1;
      g.beginPath();
      g.arc(0, 0, rr2 + 0.9, -2.7, -1.9);
      g.stroke();
    }
    // крышка
    const lg = g.createRadialGradient(-r * 0.2, -r * 0.24, r * 0.05, 0, 0, r * 0.58);
    lg.addColorStop(0, '#ea6c3c');
    lg.addColorStop(0.55, '#c14425');
    lg.addColorStop(1, '#8e2b17');
    g.beginPath();
    g.arc(0, 0, r * 0.55, 0, TAU);
    g.fillStyle = lg;
    g.fill();
    g.strokeStyle = ink;
    g.lineWidth = 1.7;
    g.stroke();
    // пробка и второй клапан
    g.fillStyle = '#3d2418';
    g.beginPath();
    g.arc(-r * 0.18, r * 0.08, r * 0.15, 0, TAU);
    g.fill();
    g.strokeStyle = 'rgba(255,226,196,0.32)';
    g.lineWidth = 1;
    g.beginPath();
    g.arc(-r * 0.21, r * 0.04, r * 0.1, 3.4, 4.8);
    g.stroke();
    g.fillStyle = '#4a2a1b';
    g.beginPath();
    g.arc(r * 0.24, -r * 0.2, r * 0.085, 0, TAU);
    g.fill();
    // наклейка с пламенем
    g.save();
    g.translate(r * 0.22, r * 0.16);
    g.rotate(0.2);
    rr(g, -r * 0.34, -r * 0.4, r * 0.68, r * 0.8, 1.5);
    g.fillStyle = '#ecdfc4';
    g.fill();
    g.strokeStyle = ink;
    g.lineWidth = 1.2;
    g.stroke();
    g.fillStyle = '#b3311d';
    g.beginPath();
    g.moveTo(0, -r * 0.27);
    g.bezierCurveTo(r * 0.17, -r * 0.06, r * 0.13, r * 0.1, 0, r * 0.12);
    g.bezierCurveTo(-r * 0.13, r * 0.1, -r * 0.17, -r * 0.06, 0, -r * 0.27);
    g.fill();
    g.fillStyle = '#f3e5c7';
    g.beginPath();
    g.moveTo(0, -r * 0.05);
    g.bezierCurveTo(r * 0.06, r * 0.04, r * 0.04, r * 0.1, 0, r * 0.1);
    g.bezierCurveTo(-r * 0.05, r * 0.1, -r * 0.07, r * 0.04, 0, -r * 0.05);
    g.fill();
    g.fillStyle = '#b3311d';
    g.fillRect(-r * 0.17, r * 0.2, r * 0.34, 1.5);
    g.restore();
    // блик
    g.strokeStyle = 'rgba(255,242,216,0.62)';
    g.lineWidth = 2.5;
    g.beginPath();
    g.arc(0, 0, r * 0.8, -2.72, -1.66);
    g.stroke();
    // ржавчина
    for (let i = 0; i < 4; i++) {
      const a = 0.4 + rng() * 2.2;
      const rd = r * (0.6 + rng() * 0.3);
      g.fillStyle = `rgba(56,30,17,${0.22 + rng() * 0.18})`;
      g.beginPath();
      g.ellipse(Math.cos(a) * rd, Math.sin(a) * rd, 2.4 + rng() * 3, 1.6 + rng() * 2, rng() * 3, 0, TAU);
      g.fill();
    }
    // данные для повреждений (копоть)
    const scorch = [
      { x: -r * 0.12, y: -r * 0.1, rx: r * 0.86, ry: r * 0.76, rot: 0.2, a: 0.62 },
      { x: r * 0.26, y: r * 0.24, rx: r * 0.6, ry: r * 0.56, rot: 1.1, a: 0.42 }
    ];
    return { cracks: [], scorch };
  },

  /** Мягкая тень укрытия — в мировых координатах (свет всегда с северо-запада). */
  _drawObstacleShadow(ctx, o) {
    const x = num(o.x), y = num(o.y), w = num(o.w, 40), h = num(o.h, 40);
    if (o.type === 'barrel') {
      ctx.fillStyle = 'rgba(18,16,11,0.13)';
      ctx.beginPath();
      ctx.ellipse(x + 11, y + 14, w * 0.74, h * 0.62, 0.52, 0, TAU);
      ctx.fill();
      ctx.fillStyle = 'rgba(18,16,11,0.30)';
      ctx.beginPath();
      ctx.ellipse(x + 6.5, y + 8.5, w * 0.62, h * 0.54, 0.52, 0, TAU);
      ctx.fill();
      return;
    }
    ctx.fillStyle = 'rgba(18,16,11,0.11)';
    rr(ctx, x - w / 2 + 10, y - h / 2 + 13, w, h, 8);
    ctx.fill();
    ctx.fillStyle = 'rgba(18,16,11,0.23)';
    rr(ctx, x - w / 2 + 5, y - h / 2 + 7, w, h, 6);
    ctx.fill();
  },

  _drawObstacle(ctx, o, at) {
    const spr = this._objSprites.get(o.id);
    if (!spr) return;
    ctx.save();
    ctx.translate(num(o.x), num(o.y));
    if (spr.vertical) ctx.rotate(Math.PI / 2);
    const left = -spr.L / 2 - spr.pad;
    const top = -spr.T / 2 - spr.pad;
    ctx.drawImage(spr.canvas, left, top, spr.L + spr.pad * 2, spr.T + spr.pad * 2);
    // повреждения
    if (o.destructible && Number.isFinite(o.maxHp) && o.maxHp > 0) {
      const hp = clamp(num(o.hp, o.maxHp), 0, o.maxHp);
      const dmg = clamp(1 - hp / o.maxHp, 0, 1);
      if (dmg > 0.02) {
        for (const s of spr.scorch) {
          const a = clamp(s.a * (0.25 + dmg * 0.95), 0, 0.8);
          const gr = ctx.createRadialGradient(s.x, s.y, Math.max(1, s.rx * 0.08), s.x, s.y, s.rx);
          gr.addColorStop(0, `rgba(14,12,9,${a})`);
          gr.addColorStop(0.62, `rgba(30,24,17,${a * 0.68})`);
          gr.addColorStop(1, 'rgba(40,32,22,0)');
          ctx.save();
          ctx.translate(s.x, s.y);
          ctx.rotate(s.rot);
          ctx.fillStyle = gr;
          ctx.beginPath();
          ctx.ellipse(0, 0, s.rx, s.ry, 0, 0, TAU);
          ctx.fill();
          ctx.restore();
        }
        if (o.type === 'barrel') {
          ctx.strokeStyle = `rgba(22,16,12,${0.25 + dmg * 0.4})`;
          ctx.lineWidth = 2.4;
          ctx.beginPath();
          ctx.arc(0, 0, 15.5, 0.4, 2.6);
          ctx.stroke();
        }
        for (const cr of spr.cracks) {
          if (dmg < cr.t) continue;
          const k = clamp((dmg - cr.t) / Math.max(0.1, 1 - cr.t), 0, 1);
          ctx.strokeStyle = `rgba(12,11,8,${0.38 + k * 0.52})`;
          ctx.lineWidth = cr.w;
          ctx.lineCap = 'round';
          ctx.lineJoin = 'round';
          ctx.beginPath();
          for (let i = 0; i < cr.pts.length; i++) {
            if (i === 0) ctx.moveTo(cr.pts[i][0], cr.pts[i][1]);
            else ctx.lineTo(cr.pts[i][0], cr.pts[i][1]);
          }
          ctx.stroke();
          ctx.strokeStyle = `rgba(255,246,224,${0.12 + k * 0.2})`;
          ctx.lineWidth = Math.max(0.7, cr.w * 0.45);
          ctx.beginPath();
          for (let i = 0; i < cr.pts.length; i++) {
            if (i === 0) ctx.moveTo(cr.pts[i][0] + 1.1, cr.pts[i][1] - 1);
            else ctx.lineTo(cr.pts[i][0] + 1.1, cr.pts[i][1] - 1);
          }
          ctx.stroke();
        }
      }
    }
    // вспышка попадания
    const fl = clamp(num(o.hitFlash, 0), 0, 1);
    if (fl > 0.02) {
      ctx.fillStyle = `rgba(255,240,204,${0.8 * fl})`;
      if (o.type === 'barrel') {
        ctx.beginPath();
        ctx.arc(0, 0, 19.5, 0, TAU);
        ctx.fill();
      } else {
        rr(ctx, -spr.L / 2 + 3, -spr.T / 2 + 3, spr.L - 6, spr.T - 6, 5);
        ctx.fill();
      }
      ctx.strokeStyle = `rgba(255,146,72,${0.9 * fl})`;
      ctx.lineWidth = 2.6;
      if (o.type === 'barrel') {
        ctx.beginPath();
        ctx.arc(0, 0, 20.5, 0, TAU);
        ctx.stroke();
      } else {
        rr(ctx, -spr.L / 2 + 3, -spr.T / 2 + 3, spr.L - 6, spr.T - 6, 5);
        ctx.stroke();
      }
    }
    ctx.restore();
  }

});


/* ══════════════════════════════════════════════════════════════════════════
 *  Танки: тени, гусеницы, корпуса, башни, стволы
 * ══════════════════════════════════════════════════════════════════════════ */

Object.assign(Render2D.prototype, {

  _drawTankShadows(ctx, game) {
    const vs = this._vs;
    for (let i = 0; i < this.enemies.length; i++) {
      const e = this.enemies[i];
      const key = e.type || 'scout';
      const spec = SPECS[key] || SPECS.scout;
      this._drawTankShadow(ctx, e, spec, vs);
    }
    const p = this.player;
    if (p && p.alive !== false) {
      const key = p.type || p.tankId || 'strela';
      this._drawTankShadow(ctx, p, SPECS[key] || SPECS.strela, vs);
    }
  },

  _drawTankShadow(ctx, e, spec, vs) {
    const boss = !!spec.boss;
    const offX = (boss ? 10 : 7) * vs, offY = (boss ? 13 : 9) * vs;
    const ha = num(e.angle, 0);
    const ta = num(e.turretAngle, ha);
    ctx.save();
    ctx.translate(num(e.x, W / 2) + offX, num(e.y, H / 2) + offY);
    ctx.rotate(ha);
    ctx.scale(vs, vs);
    ctx.fillStyle = boss ? 'rgba(15,14,10,0.31)' : 'rgba(15,14,10,0.27)';
    const hl = spec.hullL / 2 + spec.trackOver + (spec.shape === 'heavy' || spec.shape === 'goliath' ? 3.6 : 0);
    const hw = spec.hullW / 2 + 1.2;
    rr(ctx, -hl, -hw, hl * 2, hw * 2, 5.4);
    ctx.fill();
    if (spec.shape === 'heavy' || spec.shape === 'goliath' || spec.shape === 'hex') {
      ctx.beginPath();
      ctx.moveTo(hl - 2, -hw);
      ctx.lineTo(hl + (spec.shape === 'goliath' ? 9 : 5), -hw * 0.68);
      ctx.lineTo(hl + (spec.shape === 'goliath' ? 9 : 5), hw * 0.68);
      ctx.lineTo(hl - 2, hw);
      ctx.closePath();
      ctx.fill();
    }
    ctx.save();
    ctx.translate(spec.pivot, 0);
    ctx.rotate(ta - ha);
    ctx.beginPath();
    ctx.ellipse(0, 0, spec.turretL * 0.56, spec.turretW * 0.56, 0, 0, TAU);
    ctx.fill();
    if (!spec.mortar) {
      if (boss) {
        for (const s of [-1, 1]) ctx.fillRect(0, s * spec.turretW * 0.34 - spec.gunW * 0.56, spec.gunLen + 3, spec.gunW * 1.12);
      } else {
        ctx.fillRect(0, -spec.gunW * 0.56, spec.gunLen + 3, spec.gunW * 1.12);
      }
    } else {
      ctx.fillRect(0, -5.6, 30, 11.2);
    }
    ctx.restore();
    ctx.restore();
  },

  _drawTanks(ctx, game, at, dt) {
    const vs = this._vs;
    // кольца выхода врагов, аура босса
    for (let i = 0; i < this.enemies.length; i++) {
      const e = this.enemies[i];
      const key = e.type || 'scout';
      const spec = SPECS[key] || SPECS.scout;
      const x = num(e.x, W / 2), y = num(e.y, H / 2);
      const sa = num(e.spawnAge, 5);
      if (sa < 0.5) {
        const k = clamp(sa / 0.5, 0, 1);
        ctx.save();
        ctx.strokeStyle = `rgba(217,68,47,${(1 - k) * 0.78})`;
        ctx.lineWidth = 2.6;
        ctx.setLineDash([7, 6]);
        ctx.lineDashOffset = -at * 30;
        ctx.beginPath();
        ctx.arc(x, y, e.radius * (1.25 + 0.85 * k), 0, TAU);
        ctx.stroke();
        ctx.restore();
      }
      if (spec.boss) {
        const pulse = 0.5 + 0.5 * Math.sin(at * 3.4);
        const R = spec.hullL * 0.55 * vs + 9 + pulse * 3;
        ctx.save();
        ctx.translate(x, y);
        const gr = ctx.createRadialGradient(0, 0, R * 0.55, 0, 0, R * 1.25);
        gr.addColorStop(0, 'rgba(222,70,40,0)');
        gr.addColorStop(0.72, `rgba(222,70,40,${0.10 + (e.enraged ? 0.08 : 0)})`);
        gr.addColorStop(1, 'rgba(222,70,40,0)');
        ctx.fillStyle = gr;
        ctx.beginPath();
        ctx.arc(0, 0, R * 1.25, 0, TAU);
        ctx.fill();
        ctx.strokeStyle = e.enraged ? `rgba(255,96,52,${0.55 + pulse * 0.25})` : `rgba(196,62,40,${0.36 + pulse * 0.16})`;
        ctx.lineWidth = 2.2;
        ctx.setLineDash([16, 11]);
        ctx.lineDashOffset = at * 24;
        ctx.beginPath();
        ctx.arc(0, 0, R, 0, TAU);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.strokeStyle = 'rgba(196,62,40,0.24)';
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.arc(0, 0, R + 7, 0, TAU);
        ctx.stroke();
        // 4 засечки-«клешни»
        ctx.strokeStyle = 'rgba(196,62,40,0.55)';
        ctx.lineWidth = 2.6;
        for (let q = 0; q < 4; q++) {
          const a = q * Math.PI / 2 + Math.PI / 4;
          ctx.beginPath();
          ctx.moveTo(Math.cos(a) * (R - 7), Math.sin(a) * (R - 7));
          ctx.lineTo(Math.cos(a) * (R + 7), Math.sin(a) * (R + 7));
          ctx.stroke();
        }
        ctx.restore();
      }
    }
    // сортировка по y: нижние машины рисуются поверх
    const list = [];
    for (let i = 0; i < this.enemies.length; i++) list.push({ e: this.enemies[i], player: false, key: this.enemies[i].type || 'scout' });
    const p = this.player;
    if (p && p.alive !== false) list.push({ e: p, player: true, key: p.type || p.tankId || 'strela' });
    list.sort((a, b) => num(a.e.y, 0) - num(b.e.y, 0));
    for (const it of list) this._drawTank(ctx, it.e, it.player, it.key, at);
  },

  _drawTracks(ctx, spec, pal, phase) {
    const hw = spec.hullW / 2;
    const tw = spec.trackW;
    const tl = spec.hullL / 2 + spec.trackOver;
    const ty = hw - tw * 0.45;
    const step = 5.2;
    const off = ((phase % step) + step) % step;
    for (const s of [-1, 1]) {
      rr(ctx, -tl, s * ty - tw / 2, tl * 2, tw, Math.min(3.2, tw * 0.36));
      ctx.fillStyle = pal.track;
      ctx.fill();
      ctx.strokeStyle = pal.ink;
      ctx.lineWidth = 1.6;
      ctx.stroke();
      ctx.save();
      rr(ctx, -tl, s * ty - tw / 2, tl * 2, tw, Math.min(3.2, tw * 0.36));
      ctx.clip();
      ctx.strokeStyle = pal.trackMark;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      for (let xx = -tl + off - step; xx < tl + step; xx += step) {
        ctx.moveTo(xx, s * ty - tw / 2 + 0.8);
        ctx.lineTo(xx + s * 1.4, s * ty + tw / 2 - 0.8);
      }
      ctx.stroke();
      // продольный блик и тень
      ctx.fillStyle = 'rgba(244,238,216,0.10)';
      ctx.fillRect(-tl, s * ty - tw * 0.16, tl * 2, tw * 0.14);
      ctx.fillStyle = 'rgba(0,0,0,0.22)';
      ctx.fillRect(-tl, s * ty + tw * 0.3, tl * 2, tw * 0.2);
      ctx.restore();
      // ведущие колёса
      for (const ex of [-tl + tw * 0.44, tl - tw * 0.44]) {
        ctx.beginPath();
        ctx.arc(ex, s * ty, tw * 0.3, 0, TAU);
        ctx.fillStyle = pal.trackHub;
        ctx.fill();
        ctx.strokeStyle = 'rgba(8,9,7,0.8)';
        ctx.lineWidth = 1.1;
        ctx.stroke();
        ctx.fillStyle = 'rgba(240,232,210,0.3)';
        ctx.beginPath();
        ctx.arc(ex - tw * 0.08, s * ty - tw * 0.08, tw * 0.08, 0, TAU);
        ctx.fill();
      }
    }
  },

  _drawHull(ctx, spec, pal, e, isPlayer, at, key) {
    const hl = spec.hullL / 2;
    const hww = spec.hullW / 2 - spec.trackW * 0.28;
    const pts = hullPoints(spec.shape, hl, hww);
    poly(ctx, pts);
    const g = ctx.createLinearGradient(-hl, -spec.hullW / 2, hl * 0.72, spec.hullW / 2);
    g.addColorStop(0, pal.hullTop);
    g.addColorStop(0.5, pal.hullMid);
    g.addColorStop(1, pal.hullDark);
    ctx.fillStyle = g;
    ctx.fill();

    ctx.save();
    ctx.clip();
    // затемнение по нижнему/правому краю
    const sh = ctx.createLinearGradient(0, -hww * 0.2, 0, hww * 1.05);
    sh.addColorStop(0, 'rgba(16,18,14,0)');
    sh.addColorStop(1, 'rgba(16,18,14,0.34)');
    ctx.fillStyle = sh;
    ctx.fillRect(-hl, -hww, hl * 2, hww * 2.1);
    // блик по верхнему краю
    ctx.strokeStyle = pal.steelHi;
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.moveTo(-hl * 0.62, -hww * 0.86);
    ctx.lineTo(hl * 0.32, -hww * 0.86);
    ctx.stroke();

    // опознавательные полосы
    if (isPlayer) {
      ctx.fillStyle = pal.accent;
      ctx.fillRect(hl * 0.02, -hww * 1.1, spec.band, hww * 2.2);
      ctx.fillStyle = 'rgba(24,22,16,0.55)';
      ctx.fillRect(hl * 0.02 - 1.2, -hww, 1.3, hww * 2);
      ctx.fillRect(hl * 0.02 + spec.band, -hww, 1.3, hww * 2);
      ctx.fillStyle = 'rgba(255,196,144,0.5)';
      ctx.fillRect(hl * 0.02 + 1.2, -hww, 1.1, hww * 2);
      ctx.fillStyle = 'rgba(239,92,44,0.82)';
      ctx.fillRect(-hl * 0.34, -hww, 2.2, hww * 2);
    } else {
      ctx.fillStyle = pal.accent;
      ctx.fillRect(hl * 0.42, -hww * 0.86, 2.8, hww * 1.72);
      ctx.fillStyle = 'rgba(16,14,11,0.5)';
      ctx.fillRect(hl * 0.42 + 2.8, -hww * 0.86, 1.1, hww * 1.72);
      // красный шеврон на корме
      ctx.strokeStyle = pal.accent;
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.moveTo(-hl * 0.8, -hww * 0.4);
      ctx.lineTo(-hl * 0.68, 0);
      ctx.lineTo(-hl * 0.8, hww * 0.4);
      ctx.stroke();
    }

    // моторный отсек (решётка)
    const ex0 = -hl * 0.86, ex1 = -hl * 0.48, ey = hww * 0.58;
    rr(ctx, ex0, -ey, ex1 - ex0, ey * 2, 2.4);
    ctx.fillStyle = 'rgba(14,16,12,0.44)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(240,232,208,0.14)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let i = 1; i < 5; i++) {
      const yy = -ey + (ey * 2 * i) / 5;
      ctx.moveTo(ex0 + 2.2, yy);
      ctx.lineTo(ex1 - 2.2, yy);
    }
    ctx.stroke();
    ctx.strokeStyle = 'rgba(16,18,14,0.5)';
    ctx.lineWidth = 1.2;
    rr(ctx, ex0, -ey, ex1 - ex0, ey * 2, 2.4);
    ctx.stroke();

    // швы
    ctx.strokeStyle = 'rgba(18,20,15,0.3)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(hl * 0.4, -hww * 0.9);
    ctx.lineTo(hl * 0.4, hww * 0.9);
    ctx.moveTo(-hl * 0.4, -hww * 0.9);
    ctx.lineTo(-hl * 0.4, hww * 0.9);
    ctx.stroke();

    // болты
    ctx.fillStyle = 'rgba(20,22,17,0.52)';
    for (const [bx, by] of [[-hl * 0.86, -hww * 0.72], [-hl * 0.86, hww * 0.72], [hl * 0.74, -hww * 0.58], [hl * 0.74, hww * 0.58]]) {
      ctx.beginPath();
      ctx.arc(bx, by, 1.05, 0, TAU);
      ctx.fill();
    }
    // царапины
    ctx.strokeStyle = 'rgba(255,250,234,0.24)';
    ctx.lineWidth = 0.9;
    ctx.beginPath();
    ctx.moveTo(-hl * 0.2, -hww * 0.52);
    ctx.lineTo(hl * 0.14, -hww * 0.44);
    ctx.moveTo(-hl * 0.06, hww * 0.56);
    ctx.lineTo(hl * 0.2, hww * 0.5);
    ctx.stroke();
    ctx.restore();

    // контур
    poly(ctx, pts);
    ctx.strokeStyle = pal.ink;
    ctx.lineWidth = 2.0;
    ctx.lineJoin = 'round';
    ctx.stroke();
    // тонкий внутренний блик контура
    ctx.strokeStyle = isPlayer ? 'rgba(255,250,234,0.5)' : 'rgba(240,228,204,0.22)';
    ctx.lineWidth = 1.0;
    ctx.beginPath();
    ctx.moveTo(-hl * 0.72, -hww * 0.82);
    ctx.lineTo(hl * 0.26, -hww * 0.82);
    ctx.stroke();

    // бортовой номер
    ctx.save();
    ctx.font = `600 ${isPlayer ? 10.5 : 9}px ${isPlayer ? F_DISPLAY : F_MONO}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = isPlayer ? 'rgba(30,32,25,0.78)' : 'rgba(240,232,208,0.8)';
    if (!spec.boss || isPlayer) {
      const nx = isPlayer ? hl * 0.68 : hl * 0.62;
      ctx.fillText(spec.num, nx, 0.5);
    }
    ctx.restore();
  },

  _drawHullExtras(ctx, spec, pal, e, isPlayer, at, key) {
    const hl = spec.hullL / 2;
    const hww = spec.hullW / 2 - spec.trackW * 0.28;
    const ink = pal.ink;
    const steelBar = (x, y, w, h, r, c1, c2) => {
      rr(ctx, x, y, w, h, r);
      const gg = ctx.createLinearGradient(x, y, x, y + h);
      gg.addColorStop(0, c1);
      gg.addColorStop(1, c2);
      ctx.fillStyle = gg;
      ctx.fill();
      ctx.strokeStyle = ink;
      ctx.lineWidth = 1.3;
      ctx.stroke();
    };
    if (key === 'strela') {
      // ящик ЗИП на корме + запасные траки на лбу
      steelBar(-hl * 0.68, -hww * 0.72, 13, 7.2, 1.8, '#a39a78', '#7b7458');
      ctx.strokeStyle = 'rgba(24,24,18,0.5)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(-hl * 0.68 + 4, -hww * 0.72); ctx.lineTo(-hl * 0.68 + 4, -hww * 0.72 + 7.2);
      ctx.moveTo(-hl * 0.68 + 9, -hww * 0.72); ctx.lineTo(-hl * 0.68 + 9, -hww * 0.72 + 7.2);
      ctx.stroke();
      for (let i = -1; i <= 1; i++) {
        rr(ctx, hl * 0.82, i * 5.6 - 2, 3, 4, 1);
        ctx.fillStyle = 'rgba(30,32,26,0.82)';
        ctx.fill();
      }
    } else if (key === 'bastion') {
      // отвал
      const bx = hl * 0.96, bw = hl * 0.32;
      const bp = [[bx, -hww * 1.02], [bx + bw, -hww * 0.82], [bx + bw, hww * 0.82], [bx, hww * 1.02]];
      poly(ctx, bp);
      const bg = ctx.createLinearGradient(bx, 0, bx + bw, 0);
      bg.addColorStop(0, '#b3ae95');
      bg.addColorStop(0.5, '#807e6b');
      bg.addColorStop(1, '#4c4c42');
      ctx.fillStyle = bg;
      ctx.fill();
      ctx.strokeStyle = ink;
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.save();
      poly(ctx, bp);
      ctx.clip();
      ctx.fillStyle = 'rgba(232,176,72,0.88)';
      ctx.fillRect(bx + 1, -hww * 0.2, bw, hww * 0.4);
      ctx.fillStyle = 'rgba(32,32,25,0.86)';
      ctx.fillRect(bx + 1, hww * 0.66, bw, hww * 0.2);
      ctx.fillStyle = 'rgba(255,246,224,0.35)';
      ctx.fillRect(bx + 1.6, -hww * 0.94, 1.8, hww * 1.82);
      ctx.strokeStyle = 'rgba(24,24,18,0.5)';
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      for (const yy of [-hww * 0.72, 0, hww * 0.72]) { ctx.moveTo(bx, yy); ctx.lineTo(bx + bw, yy * 0.84); }
      ctx.stroke();
      ctx.fillStyle = 'rgba(22,22,17,0.75)';
      for (const yy of [-hww * 0.82, hww * 0.82]) ctx.fillRect(bx + bw - 3.4, yy - 7, 3.4, 5);
      ctx.restore();
      // бортовые экраны
      for (const s of [-1, 1]) steelBar(-hl * 0.74, s * (hww * 0.9) - 2.6, hl * 1.3, 5.2, 1.2, '#8f8a71', '#5e5c4d');
      // выхлопные трубы
      for (const s of [-1, 1]) {
        ctx.beginPath();
        ctx.arc(-hl - 0.6, s * hww * 0.42, 3.2, 0, TAU);
        ctx.fillStyle = '#23211d';
        ctx.fill();
        ctx.strokeStyle = ink;
        ctx.lineWidth = 1.3;
        ctx.stroke();
        ctx.fillStyle = 'rgba(255,150,70,0.42)';
        ctx.beginPath();
        ctx.arc(-hl - 0.6, s * hww * 0.42, 1.3, 0, TAU);
        ctx.fill();
      }
    } else if (key === 'osa') {
      // канистры на корме
      for (const s of [-1, 1]) {
        steelBar(-hl * 0.64, s * hww * 0.56 - 3.2, 8.4, 6.4, 1.8, '#a69d7e', '#7a7358');
        ctx.fillStyle = pal.accent;
        ctx.fillRect(-hl * 0.64 + 2.4, s * hww * 0.56 - 4.6, 3.2, 2.0);
      }
    } else if (key === 'scout') {
      // запасные колёса на корме
      for (const s of [-1, 1]) {
        ctx.beginPath();
        ctx.arc(-hl * 0.6, s * hww * 0.52, 4.4, 0, TAU);
        ctx.fillStyle = '#1e201b';
        ctx.fill();
        ctx.strokeStyle = ink;
        ctx.lineWidth = 1.3;
        ctx.stroke();
        ctx.strokeStyle = 'rgba(200,192,168,0.4)';
        ctx.lineWidth = 1.1;
        ctx.beginPath();
        ctx.arc(-hl * 0.6, s * hww * 0.52, 2.2, 0, TAU);
        ctx.stroke();
      }
      // красный маячок
      rr(ctx, hl * 0.56, -hww * 0.34, 3.4, 5.2, 1.2);
      ctx.fillStyle = pal.accent;
      ctx.fill();
      ctx.strokeStyle = ink;
      ctx.lineWidth = 1;
      ctx.stroke();
    } else if (key === 'line') {
      steelBar(-hl * 0.7, hww * 0.32, 13, 6.4, 1.8, '#8f8769', '#676148');
      // буксирный трос
      ctx.strokeStyle = 'rgba(38,38,30,0.7)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(hl * 0.66, -hww * 0.68);
      ctx.quadraticCurveTo(0, -hww * 1.02, -hl * 0.66, -hww * 0.68);
      ctx.stroke();
      ctx.strokeStyle = 'rgba(238,230,206,0.28)';
      ctx.lineWidth = 0.8;
      ctx.beginPath();
      ctx.moveTo(hl * 0.66, -hww * 0.68 - 0.8);
      ctx.quadraticCurveTo(0, -hww * 1.02 - 0.8, -hl * 0.66, -hww * 0.68 - 0.8);
      ctx.stroke();
    } else if (key === 'heavy') {
      // навесные бронеплиты
      for (const s of [-1, 1]) {
        for (const x of [-hl * 0.48, -hl * 0.02, hl * 0.44]) {
          steelBar(x, s * (hww * 0.9) - 3.2, hl * 0.36, 6.4, 1.4, '#806b53', '#4f4234');
          ctx.fillStyle = 'rgba(236,222,196,0.28)';
          ctx.beginPath();
          ctx.arc(x + 2.4, s * hww * 0.9, 0.85, 0, TAU);
          ctx.arc(x + hl * 0.36 - 2.4, s * hww * 0.9, 0.85, 0, TAU);
          ctx.fill();
        }
      }
      // двойной выхлоп
      for (const s of [-1, 1]) {
        ctx.beginPath();
        ctx.arc(-hl - 0.8, s * hww * 0.44, 3.8, 0, TAU);
        ctx.fillStyle = '#1d1a16';
        ctx.fill();
        ctx.strokeStyle = ink;
        ctx.lineWidth = 1.4;
        ctx.stroke();
        ctx.fillStyle = 'rgba(255,146,66,0.46)';
        ctx.beginPath();
        ctx.arc(-hl - 0.8, s * hww * 0.44, 1.5, 0, TAU);
        ctx.fill();
      }
    } else if (key === 'mortar') {
      // боеукладка на корме
      steelBar(-hl * 0.78, -hww * 0.56, 15, hww * 1.12, 2.2, '#8a7f60', '#605840');
      for (let i = -1; i <= 1; i++) {
        ctx.beginPath();
        ctx.arc(-hl * 0.56 + 4 * Math.cos(i * 0.5), i * 5.4, 2.7, 0, TAU);
        ctx.fillStyle = '#c79a4e';
        ctx.fill();
        ctx.strokeStyle = ink;
        ctx.lineWidth = 1.1;
        ctx.stroke();
        ctx.fillStyle = 'rgba(40,28,18,0.7)';
        ctx.beginPath();
        ctx.arc(-hl * 0.56 + 4 * Math.cos(i * 0.5), i * 5.4, 1.05, 0, TAU);
        ctx.fill();
      }
      // жёлто-чёрная полоса
      ctx.save();
      rr(ctx, hl * 0.24, -hww * 0.9, 7, hww * 1.8, 1.2);
      ctx.clip();
      ctx.fillStyle = 'rgba(226,172,72,0.9)';
      ctx.fillRect(hl * 0.24, -hww, 7, hww * 2);
      ctx.strokeStyle = 'rgba(32,32,25,0.88)';
      ctx.lineWidth = 3.4;
      ctx.beginPath();
      for (let y = -hww - 4; y < hww + 6; y += 7) { ctx.moveTo(hl * 0.24 - 2, y); ctx.lineTo(hl * 0.24 + 9, y + 6); }
      ctx.stroke();
      ctx.restore();
    } else if (key === 'goliath') {
      // бортовые бронеподушки с красными огнями
      for (const s of [-1, 1]) {
        steelBar(-hl * 0.64, s * (hww * 0.94) - 4.6, hl * 1.3, 9.2, 2.2, '#5e554c', '#332e29');
        for (let i = 0; i < 4; i++) {
          const lx = -hl * 0.56 + i * hl * 0.34;
          const pulse = 0.55 + 0.35 * Math.sin(at * 3.1 + i * 1.3);
          ctx.fillStyle = `rgba(255,96,52,${pulse})`;
          ctx.beginPath();
          ctx.arc(lx, s * hww * 0.94, 1.5, 0, TAU);
          ctx.fill();
          ctx.fillStyle = 'rgba(255,224,190,0.7)';
          ctx.beginPath();
          ctx.arc(lx - 0.4, s * hww * 0.94 - 0.4, 0.6, 0, TAU);
          ctx.fill();
        }
      }
      // стальной «клык» спереди
      for (let i = -2; i <= 2; i++) {
        const yy = i * hww * 0.3;
        const bx = hl * 0.92;
        poly(ctx, [[bx, yy - hww * 0.13], [bx + hl * (i === 0 ? 0.22 : 0.17), yy], [bx, yy + hww * 0.13]]);
        const sg = ctx.createLinearGradient(bx, yy - 6, bx + 12, yy + 6);
        sg.addColorStop(0, '#8d8577');
        sg.addColorStop(1, '#3d3832');
        ctx.fillStyle = sg;
        ctx.fill();
        ctx.strokeStyle = ink;
        ctx.lineWidth = 1.7;
        ctx.stroke();
      }
      // выхлопные шахты
      for (const s of [-1, 1]) {
        ctx.beginPath();
        ctx.arc(-hl * 0.97, s * hww * 0.42, 5.2, 0, TAU);
        ctx.fillStyle = '#191613';
        ctx.fill();
        ctx.strokeStyle = ink;
        ctx.lineWidth = 1.8;
        ctx.stroke();
        const eg = ctx.createRadialGradient(-hl * 0.97, s * hww * 0.42, 0.4, -hl * 0.97, s * hww * 0.42, 4);
        eg.addColorStop(0, 'rgba(255,170,86,0.94)');
        eg.addColorStop(0.55, 'rgba(240,94,46,0.6)');
        eg.addColorStop(1, 'rgba(200,60,30,0)');
        ctx.fillStyle = eg;
        ctx.beginPath();
        ctx.arc(-hl * 0.97, s * hww * 0.42, 4, 0, TAU);
        ctx.fill();
      }
      // дополнительные бронеплиты на корпусе
      steelBar(-hl * 0.26, -hww * 0.5, hl * 0.5, hww * 0.38, 2.2, '#655d54', '#3b3631');
      steelBar(-hl * 0.26, hww * 0.12, hl * 0.5, hww * 0.38, 2.2, '#5e564e', '#36312c');
      ctx.fillStyle = 'rgba(240,92,46,0.78)';
      ctx.fillRect(hl * 0.3, -hww * 0.5, 3, hww * 1.0);
      ctx.fillStyle = 'rgba(255,220,190,0.4)';
      ctx.fillRect(hl * 0.3 + 0.8, -hww * 0.5, 0.9, hww * 1.0);
    }
  },

  _drawBarrel(ctx, spec, pal, tl, tw, yOff, wScale, boss, key, at) {
    const len = spec.gunLen;
    const w = spec.gunW * wScale;
    const x0 = tl * 0.38;
    // казённая часть / кожух отката
    rr(ctx, x0, yOff - w * 0.95, 11, w * 1.9, 2.6);
    ctx.fillStyle = pal.hullDark;
    ctx.fill();
    ctx.strokeStyle = pal.ink;
    ctx.lineWidth = 1.5;
    ctx.stroke();
    // труба
    rr(ctx, x0, yOff - w / 2, len - x0, w, w * 0.34);
    const tg = ctx.createLinearGradient(0, yOff - w / 2, 0, yOff + w / 2);
    tg.addColorStop(0, pal.steel);
    tg.addColorStop(0.4, '#6b6c5d');
    tg.addColorStop(1, pal.brake);
    ctx.fillStyle = tg;
    ctx.fill();
    ctx.strokeStyle = pal.ink;
    ctx.lineWidth = 1.8;
    ctx.stroke();
    ctx.fillStyle = 'rgba(255,248,224,0.3)';
    ctx.fillRect(x0 + 2, yOff - w / 2 + 0.6, len - x0 - 4, Math.max(0.8, w * 0.17));
    // дульный тормоз
    const bl = spec.brake;
    const bw = w + 2.8;
    rr(ctx, len - bl, yOff - bw / 2, bl + 2.4, bw, 1.7);
    ctx.fillStyle = pal.brake;
    ctx.fill();
    ctx.strokeStyle = pal.ink;
    ctx.lineWidth = 1.6;
    ctx.stroke();
    ctx.fillStyle = 'rgba(255,248,224,0.24)';
    ctx.fillRect(len - bl + 1, yOff - bw / 2 + 0.7, bl - 0.6, 1.0);
    ctx.fillStyle = 'rgba(10,11,9,0.86)';
    const slots = boss ? 3 : 2;
    for (let i = 0; i < slots; i++) {
      const sx = len - bl + 1.8 + (i * (bl - 3.2)) / slots;
      rr(ctx, sx, yOff - bw / 2 + 1.2, 1.8, bw - 2.4, 0.7);
      ctx.fill();
    }
    rr(ctx, len + 1.4, yOff - bw * 0.3, 1.8, bw * 0.6, 0.7);
    ctx.fillStyle = 'rgba(8,9,7,0.92)';
    ctx.fill();
    // кольцо-усилитель у среза
    ctx.strokeStyle = 'rgba(255,246,220,0.22)';
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    ctx.moveTo(len - 2.4, yOff - w / 2 + 0.8);
    ctx.lineTo(len - 2.4, yOff + w / 2 - 0.8);
    ctx.stroke();
  },

  _drawTurret(ctx, spec, pal, e, isPlayer, at, key, recoil) {
    const tl = spec.turretL / 2, tw = spec.turretW / 2;
    const boss = !!spec.boss;
    const ink = pal.ink;

    // ствол(ы) / миномёт
    if (spec.mortar) {
      // опорная плита
      ctx.beginPath();
      ctx.arc(tl * 0.18, 0, tw * 0.8, 0, TAU);
      ctx.fillStyle = '#3b3d34';
      ctx.fill();
      ctx.strokeStyle = ink;
      ctx.lineWidth = 1.7;
      ctx.stroke();
      ctx.strokeStyle = 'rgba(240,232,208,0.2)';
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      ctx.arc(tl * 0.18, 0, tw * 0.6, -2.8, -1.6);
      ctx.stroke();
      // толстая труба
      const gw = spec.gunW;
      rr(ctx, tl * 0.34, -gw / 2, spec.gunLen - tl * 0.34 + 5, gw, 3.4);
      const tg = ctx.createLinearGradient(0, -gw / 2, 0, gw / 2);
      tg.addColorStop(0, '#8a8672');
      tg.addColorStop(0.42, '#5c5847');
      tg.addColorStop(1, '#34322a');
      ctx.fillStyle = tg;
      ctx.fill();
      ctx.strokeStyle = ink;
      ctx.lineWidth = 2;
      ctx.stroke();
      // дульный раструб
      rr(ctx, spec.gunLen - 1.6, -gw / 2 - 2.2, 7.2, gw + 4.4, 2.6);
      ctx.fillStyle = '#3f3d34';
      ctx.fill();
      ctx.strokeStyle = ink;
      ctx.lineWidth = 1.8;
      ctx.stroke();
      ctx.fillStyle = 'rgba(8,8,7,0.9)';
      ctx.beginPath();
      ctx.ellipse(spec.gunLen + 5.2, 0, 1.8, gw / 2 - 1.2, 0, 0, TAU);
      ctx.fill();
      ctx.fillStyle = 'rgba(255,248,224,0.28)';
      ctx.fillRect(tl * 0.4, -gw / 2 + 1, spec.gunLen - tl * 0.4 - 4, 1.5);
      // сигнальные кольца
      ctx.fillStyle = 'rgba(226,172,72,0.9)';
      ctx.fillRect(spec.gunLen - 12, -gw / 2, 2.6, gw);
      ctx.fillStyle = 'rgba(30,30,24,0.85)';
      ctx.fillRect(spec.gunLen - 9.4, -gw / 2, 1.8, gw);
      // сошки
      ctx.strokeStyle = 'rgba(24,26,20,0.88)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(tl * 0.86, -tw * 0.34); ctx.lineTo(tl * 0.86 + 7, -tw * 0.78);
      ctx.moveTo(tl * 0.86, tw * 0.34); ctx.lineTo(tl * 0.86 + 7, tw * 0.78);
      ctx.stroke();
    } else if (boss) {
      for (const s of [-1, 1]) this._drawBarrel(ctx, spec, pal, tl, tw, s * tw * 0.34, 0.94, true, key, at);
    } else {
      this._drawBarrel(ctx, spec, pal, tl, tw, 0, 1, false, key, at);
    }

    // маска орудия
    if (!spec.mortar) {
      if (boss) {
        for (const s of [-1, 1]) {
          rr(ctx, tl * 0.6, s * tw * 0.34 - 7.4, 12, 14.8, 2.6);
          ctx.fillStyle = pal.hullDark;
          ctx.fill();
          ctx.strokeStyle = ink;
          ctx.lineWidth = 1.7;
          ctx.stroke();
        }
      } else {
        rr(ctx, tl * 0.64, -tw * 0.56, 8.6, tw * 1.12, 2.8);
        ctx.fillStyle = pal.hullDark;
        ctx.fill();
        ctx.strokeStyle = ink;
        ctx.lineWidth = 1.7;
        ctx.stroke();
      }
    }

    // корпус башни
    const pts = spec.mortar ? turretPoints('box', tl, tw) : turretPoints(spec.turretShape, tl, tw);
    poly(ctx, pts);
    const tg = ctx.createLinearGradient(-tl, -tw, tl * 0.62, tw);
    tg.addColorStop(0, pal.turretTop);
    tg.addColorStop(0.5, pal.turretMid);
    tg.addColorStop(1, pal.turretDark);
    ctx.fillStyle = tg;
    ctx.fill();

    ctx.save();
    ctx.clip();
    // блик
    ctx.strokeStyle = pal.steelHi;
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.moveTo(-tl * 0.52, -tw * 0.7);
    ctx.lineTo(tl * 0.34, -tw * 0.7);
    ctx.stroke();
    // тень книзу
    const sg = ctx.createLinearGradient(0, tw * 0.1, 0, tw);
    sg.addColorStop(0, 'rgba(16,18,14,0)');
    sg.addColorStop(1, 'rgba(16,18,14,0.36)');
    ctx.fillStyle = sg;
    ctx.fillRect(-tl, 0, tl * 2, tw + 2);
    // опознавательная полоса
    if (isPlayer) {
      ctx.fillStyle = pal.accent;
      ctx.fillRect(-tl * 0.06, -tw * 1.1, tl * 0.32, tw * 2.2);
      ctx.fillStyle = 'rgba(24,22,16,0.52)';
      ctx.fillRect(-tl * 0.06 - 1.2, -tw, 1.3, tw * 2);
      ctx.fillRect(-tl * 0.06 + tl * 0.32, -tw, 1.3, tw * 2);
      ctx.fillStyle = 'rgba(255,198,146,0.5)';
      ctx.fillRect(-tl * 0.06 + 1.2, -tw, 1.1, tw * 2);
    } else {
      ctx.fillStyle = pal.accent;
      if (boss) {
        ctx.fillRect(-tl * 0.74, -tw * 0.08, tl * 1.48, 3.4);
        ctx.fillRect(-tl * 0.8, -tw * 0.58, 3.2, tw * 1.16);
        ctx.fillRect(tl * 0.72, -tw * 0.58, 3.2, tw * 1.16);
      } else {
        ctx.fillRect(-tl * 0.78, -tw * 1.1, 3.4, tw * 2.2);
        ctx.fillStyle = 'rgba(255,196,146,0.38)';
        ctx.fillRect(-tl * 0.78 + 1, -tw, 1.0, tw * 2);
      }
    }
    // болты по периметру
    ctx.fillStyle = 'rgba(18,20,15,0.5)';
    for (const [bx, by] of [[-tl * 0.62, -tw * 0.56], [-tl * 0.62, tw * 0.56], [tl * 0.4, -tw * 0.62], [tl * 0.4, tw * 0.62]]) {
      ctx.beginPath();
      ctx.arc(bx, by, 1.05, 0, TAU);
      ctx.fill();
    }
    ctx.restore();
    // контур
    poly(ctx, pts);
    ctx.strokeStyle = ink;
    ctx.lineWidth = 2.0;
    ctx.lineJoin = 'round';
    ctx.stroke();
    ctx.strokeStyle = isPlayer ? 'rgba(255,250,234,0.46)' : 'rgba(240,228,204,0.2)';
    ctx.lineWidth = 1.0;
    ctx.beginPath();
    ctx.moveTo(-tl * 0.42, -tw * 0.74);
    ctx.lineTo(tl * 0.28, -tw * 0.74);
    ctx.stroke();

    // люки
    const hatch = (hx, hy, r) => {
      ctx.beginPath();
      ctx.arc(hx, hy, r + 1.7, 0, TAU);
      ctx.fillStyle = 'rgba(18,20,15,0.56)';
      ctx.fill();
      const hg = ctx.createRadialGradient(hx - r * 0.32, hy - r * 0.36, r * 0.08, hx, hy, r);
      if (isPlayer) {
        hg.addColorStop(0, '#f2ead0');
        hg.addColorStop(0.58, '#c9c09c');
        hg.addColorStop(1, '#918c6e');
      } else {
        hg.addColorStop(0, '#989381');
        hg.addColorStop(0.58, '#6a675a');
        hg.addColorStop(1, '#43413a');
      }
      ctx.beginPath();
      ctx.arc(hx, hy, r, 0, TAU);
      ctx.fillStyle = hg;
      ctx.fill();
      ctx.strokeStyle = ink;
      ctx.lineWidth = 1.4;
      ctx.stroke();
      ctx.strokeStyle = 'rgba(22,24,18,0.62)';
      ctx.lineWidth = 1.3;
      ctx.beginPath();
      ctx.moveTo(hx - r * 0.46, hy);
      ctx.lineTo(hx + r * 0.46, hy);
      ctx.stroke();
      ctx.fillStyle = 'rgba(255,246,224,0.42)';
      ctx.beginPath();
      ctx.arc(hx - r * 0.32, hy - r * 0.34, r * 0.14, 0, TAU);
      ctx.fill();
    };

    if (key === 'strela') {
      hatch(-tl * 0.26, -tw * 0.28, tw * 0.34);
      hatch(-tl * 0.18, tw * 0.38, tw * 0.22);
    } else if (key === 'bastion') {
      hatch(-tl * 0.24, -tw * 0.3, tw * 0.33);
      hatch(-tl * 0.26, tw * 0.34, tw * 0.26);
      steelPlate(ctx, tl * 0.52, 0, tl * 0.3, tw * 0.68, pal, ink, 1.5);
    } else if (key === 'osa') {
      hatch(-tl * 0.24, -tw * 0.2, tw * 0.36);
    } else if (key === 'scout') {
      hatch(-tl * 0.2, -tw * 0.12, tw * 0.38);
    } else if (key === 'line') {
      hatch(-tl * 0.28, -tw * 0.24, tw * 0.33);
      hatch(-tl * 0.16, tw * 0.36, tw * 0.22);
    } else if (key === 'heavy') {
      hatch(-tl * 0.28, -tw * 0.28, tw * 0.33);
      hatch(-tl * 0.2, tw * 0.36, tw * 0.25);
    } else if (key === 'mortar') {
      hatch(-tl * 0.32, -tw * 0.18, tw * 0.3);
    } else if (key === 'goliath') {
      hatch(-tl * 0.4, -tw * 0.34, tw * 0.24);
      hatch(-tl * 0.4, tw * 0.34, tw * 0.22);
      // бронеплиты и красное ядро
      ctx.strokeStyle = 'rgba(12,11,9,0.62)';
      ctx.lineWidth = 1.4;
      rr(ctx, -tl * 0.84, -tw * 0.62, tl * 1.16, tw * 1.24, 5.2);
      ctx.stroke();
      ctx.fillStyle = 'rgba(236,220,190,0.26)';
      for (let i = 0; i < 9; i++) {
        const a = (i / 9) * TAU + 0.2;
        ctx.beginPath();
        ctx.arc(Math.cos(a) * tl * 0.76, Math.sin(a) * tw * 0.54, 1.15, 0, TAU);
        ctx.fill();
      }
      const pulse = 0.5 + 0.5 * Math.sin(at * 4.3 + 0.6);
      const gr = ctx.createRadialGradient(0, tw * 0.06, 1, 0, tw * 0.06, 11 + pulse * 3);
      gr.addColorStop(0, 'rgba(255,170,100,0.96)');
      gr.addColorStop(0.4, `rgba(244,82,44,${0.62 + pulse * 0.2})`);
      gr.addColorStop(1, 'rgba(200,40,24,0)');
      ctx.fillStyle = gr;
      ctx.beginPath();
      ctx.arc(0, tw * 0.06, 14 + pulse * 3, 0, TAU);
      ctx.fill();
      ctx.strokeStyle = `rgba(255,132,78,${0.7 + pulse * 0.25})`;
      ctx.lineWidth = 1.9;
      ctx.beginPath();
      ctx.arc(0, tw * 0.06, 5.4, 0, TAU);
      ctx.stroke();
      ctx.fillStyle = 'rgba(255,214,170,0.96)';
      ctx.beginPath();
      ctx.arc(0, tw * 0.06, 2.3, 0, TAU);
      ctx.fill();
      // рога-антенны
      for (const s of [-1, 1]) {
        ctx.strokeStyle = 'rgba(20,18,15,0.92)';
        ctx.lineWidth = 1.9;
        ctx.beginPath();
        ctx.moveTo(-tl * 0.7, s * tw * 0.56);
        ctx.lineTo(-tl * 1.12, s * tw * 0.92);
        ctx.stroke();
        ctx.fillStyle = '#ef5a33';
        ctx.beginPath();
        ctx.arc(-tl * 1.12, s * tw * 0.92, 2.1, 0, TAU);
        ctx.fill();
      }
    }
    // антенна (вьётся при повороте башни)
    if (key !== 'goliath' && key !== 'mortar') {
      const ax = -tl * 0.56, ay = -tw * 0.64;
      const wig = Math.sin(at * 1.7 + (isPlayer ? 0 : 1.3)) * 1.6;
      ctx.strokeStyle = 'rgba(22,24,18,0.9)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(ax, ay);
      ctx.quadraticCurveTo(ax - 5, ay - 6 + wig * 0.4, ax - 9 + wig, ay - 12);
      ctx.stroke();
      ctx.fillStyle = '#2e3029';
      ctx.beginPath();
      ctx.arc(ax, ay, 2.2, 0, TAU);
      ctx.fill();
      ctx.strokeStyle = ink;
      ctx.lineWidth = 1.1;
      ctx.stroke();
      ctx.fillStyle = isPlayer ? '#ef5c2c' : '#e04a30';
      ctx.beginPath();
      ctx.arc(ax - 9 + wig, ay - 12, 1.7, 0, TAU);
      ctx.fill();
    }
    // сигнальный номер на башне (мелкий)
    if (!isPlayer && !boss) {
      ctx.save();
      ctx.font = `600 7.5px ${F_MONO}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = 'rgba(240,232,208,0.7)';
      ctx.fillText(spec.num, -tl * 0.06, -tw * 0.02);
      ctx.restore();
    }
  },

  _drawTankFlash(ctx, x, y, ha, ta, sc, spec, flash) {
    const isBoss = !!spec.boss;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(ha);
    ctx.scale(sc, sc);
    const hl = spec.hullL / 2, hww = spec.hullW / 2 - spec.trackW * 0.28;
    poly(ctx, hullPoints(spec.shape, hl, hww));
    ctx.fillStyle = `rgba(255,242,208,${0.74 * flash})`;
    ctx.fill();
    ctx.strokeStyle = `rgba(255,158,84,${0.92 * flash})`;
    ctx.lineWidth = 2.4;
    ctx.stroke();
    ctx.save();
    ctx.translate(spec.pivot, 0);
    ctx.rotate(ta - ha);
    if (spec.mortar) {
      ctx.beginPath();
      ctx.arc(0, 0, spec.turretW * 0.7, 0, TAU);
    } else {
      poly(ctx, turretPoints(spec.turretShape, spec.turretL / 2, spec.turretW / 2));
    }
    ctx.fillStyle = `rgba(255,242,208,${0.78 * flash})`;
    ctx.fill();
    ctx.strokeStyle = `rgba(255,158,84,${0.92 * flash})`;
    ctx.lineWidth = 2.2;
    ctx.stroke();
    if (!spec.mortar) {
      ctx.fillStyle = `rgba(255,242,208,${0.7 * flash})`;
      if (isBoss) {
        for (const s of [-1, 1]) ctx.fillRect(0, s * spec.turretW * 0.34 - spec.gunW * 0.5, spec.gunLen + 2, spec.gunW);
      } else {
        ctx.fillRect(0, -spec.gunW * 0.5, spec.gunLen + 2, spec.gunW);
      }
    }
    ctx.restore();
    ctx.restore();
  },

  _drawTank(ctx, e, isPlayer, key, at) {
    const spec = SPECS[key] || SPECS.strela;
    const pal = PAL[key] || PAL.strela;
    const x = num(e.x, W / 2), y = num(e.y, H / 2);
    const ha = num(e.angle, 0);
    const ta = num(e.turretAngle, ha);
    const vs = this._vs;
    let sc = vs;
    if (!isPlayer) {
      const sa = num(e.spawnAge, 5);
      sc = vs * (0.74 + 0.26 * easeOut(clamp(sa / 0.38, 0, 1)));
    }
    const state = isPlayer ? this._playerState : this._unitState.get(e.id);
    const phase = state ? state.phase : 0;
    const flash = clamp(num(e.hitFlash, 0), 0, 1);
    const recoil = clamp(num(e.recoil, 0), 0, 1);

    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(ha);
    ctx.scale(sc, sc);
    this._drawTracks(ctx, spec, pal, phase);
    this._drawHull(ctx, spec, pal, e, isPlayer, at, key);
    this._drawHullExtras(ctx, spec, pal, e, isPlayer, at, key);
    ctx.save();
    ctx.translate(spec.pivot, 0);
    ctx.rotate(ta - ha);
    ctx.translate(-recoil * (spec.mortar ? 3.4 : 5.2), -recoil * 0.35);
    this._drawTurret(ctx, spec, pal, e, isPlayer, at, key, recoil);
    ctx.restore();
    ctx.restore();

    if (flash > 0.02) this._drawTankFlash(ctx, x, y, ha, ta, sc, spec, flash);
  }

});

/** Небольшая бронеплита с болтами (используется в деталях башни). */
function steelPlate(ctx, x, y, w, h, pal, ink, r = 1.4) {
  rr(ctx, x - w / 2, y - h / 2, w, h, r);
  const g = ctx.createLinearGradient(x - w / 2, y - h / 2, x + w / 2, y + h / 2);
  g.addColorStop(0, 'rgba(255,246,220,0.28)');
  g.addColorStop(0.5, 'rgba(255,246,220,0.06)');
  g.addColorStop(1, 'rgba(0,0,0,0.2)');
  ctx.fillStyle = g;
  ctx.fill();
  ctx.strokeStyle = ink;
  ctx.lineWidth = 1.2;
  ctx.stroke();
}


/* ══════════════════════════════════════════════════════════════════════════
 *  Состояние: чтение game, следы гусениц, пыль, камера-эффекты
 * ══════════════════════════════════════════════════════════════════════════ */

Object.assign(Render2D.prototype, {

  _newUnitState() {
    return { px: 0, py: 0, phase: 0, moving: 0, trackAcc: 0, dustAcc: 0, init: false, seen: false };
  },

  _fallbackObstacles() {
    if (!this._fallbackObstacleList) {
      this._fallbackObstacleList = OBSTACLES.map((o) => ({
        id: o.id, type: o.type, x: o.x, y: o.y, w: o.w, h: o.h,
        hp: 1, maxHp: 1, alive: true, destructible: false, hitFlash: 0
      }));
    }
    return this._fallbackObstacleList;
  },

  _readGame(game, dt) {
    const at = this.animT;
    const prevEnemyIds = this._seenEnemies;
    const p = game.player && typeof game.player === 'object' ? game.player : null;
    this.player = p;
    this._gamePhase = typeof game.phase === 'string' ? game.phase : 'playing';

    const rawEnemies = Array.isArray(game.enemies) ? game.enemies : [];
    const enemies = [];
    for (let i = 0; i < rawEnemies.length; i++) {
      const e = rawEnemies[i];
      if (e && typeof e === 'object' && e.alive !== false) enemies.push(e);
    }
    this.enemies = enemies;
    this.shells = Array.isArray(game.shells) ? game.shells.filter((s) => s && (s.kind === 'mortar' ? num(s.t, 0) < 1.02 : true)) : [];
    this.smokes = Array.isArray(game.smokes) ? game.smokes.filter((s) => s && num(s.life, 1) > 0) : [];
    this.pickups = Array.isArray(game.pickups) ? game.pickups.filter((s) => s) : [];
    this.pending = Array.isArray(game.pendingSpawns) ? game.pendingSpawns.filter((s) => s) : [];
    this.obstacles = Array.isArray(game.obstacles) && game.obstacles.length ? game.obstacles : this._fallbackObstacles();

    // очередь спавна: запоминаем стартовую задержку для прогресса
    for (let i = 0; i < this.pending.length; i++) {
      const s = this.pending[i];
      let m = this._spawnMeta.get(s.id);
      const d = num(s.delay, 1);
      if (!m) { m = { maxDelay: Math.max(0.15, d), t0: at }; this._spawnMeta.set(s.id, m); }
      else if (d > m.maxDelay) m.maxDelay = d;
    }
    if (this._spawnMeta.size > this.pending.length + 16) {
      const pids = new Set(this.pending.map((s) => s.id));
      for (const id of [...this._spawnMeta.keys()]) if (!pids.has(id)) this._spawnMeta.delete(id);
    }
    // бонусы: время появления для анимации «выпрыгивания»
    for (let i = 0; i < this.pickups.length; i++) {
      const k = this.pickups[i];
      if (!this._pickupMeta.has(k.id)) this._pickupMeta.set(k.id, { t0: at, seed: hashStr(String(k.id)) });
    }
    if (this._pickupMeta.size > this.pickups.length + 12) {
      const kids = new Set(this.pickups.map((k) => k.id));
      for (const id of [...this._pickupMeta.keys()]) if (!kids.has(id)) this._pickupMeta.delete(id);
    }

    // укрытия: если core убрал укрытие без события — обрабатываем по факту alive=false
    for (let i = 0; i < this.obstacles.length; i++) {
      const o = this.obstacles[i];
      if (o && o.alive === false && !this._deadObstacles.has(o.id)) this._fxObstacleGone(o);
    }

    // враги: движение, колея, пыль, обнаружение исчезновения
    const seen = new Set();
    for (let i = 0; i < enemies.length; i++) {
      const e = enemies[i];
      seen.add(e.id);
      const key = e.type || 'scout';
      const spec = SPECS[key] || SPECS.scout;
      let st = this._unitState.get(e.id);
      if (!st) {
        st = this._newUnitState();
        st.px = num(e.x, 0);
        st.py = num(e.y, 0);
        st.phase = (hashStr(String(e.id)) % 100) / 100;
        st.seen = true;
        this._unitState.set(e.id, st);
        if (num(e.spawnAge, 5) < 0.14) this._fxSpawnDust(num(e.x), num(e.y), num(e.radius, 24));
      }
      this._trackUnit(e, st, dt, spec);
      this._enemyLast.set(e.id, { x: num(e.x), y: num(e.y), type: key, boss: !!spec.boss, radius: num(e.radius, 24), angle: num(e.angle, 0), turretAngle: num(e.turretAngle, num(e.angle, 0)) });
    }
    for (const id of prevEnemyIds) {
      if (!seen.has(id)) {
        if (!this._deathFxDone.has(id)) {
          const last = this._enemyLast.get(id);
          if (last) this._fxEnemyGone(last, id);
          this._deathFxDone.add(id);
        }
        this._unitState.delete(id);
        this._enemyLast.delete(id);
      }
    }
    this._seenEnemies = seen;

    // игрок: колея, пыль, искры ярости
    if (p && p.alive !== false) {
      const st = this._playerState;
      const key = p.type || p.tankId || 'strela';
      if (!st.seen) {
        st.px = num(p.x, W / 2);
        st.py = num(p.y, H / 2);
        st.seen = true;
      }
      this._trackUnit(p, st, dt, SPECS[key] || SPECS.strela);
      if (dt > 0 && num(p.rageTimer, 0) > 0 && this.quality !== 'low') {
        this._emitAcc.rage += dt * 10 * this._qScale();
        while (this._emitAcc.rage >= 1) {
          this._emitAcc.rage -= 1;
          const a = Math.random() * TAU;
          const r = 20 + Math.random() * 14;
          this._addPart({ kind: 'spark', x: num(p.x) + Math.cos(a) * r, y: num(p.y) + Math.sin(a) * r * 0.8, vx: Math.cos(a) * 18 + (Math.random() - 0.5) * 18, vy: -34 - Math.random() * 34, life: 0.4 + Math.random() * 0.35, size: 1.5 + Math.random() * 1.1, color: '#ffb058', drag: 1.4, grav: -36, ground: false });
        }
      }
    } else {
      this._playerState.seen = false;
      this._playerState.moving = 0;
    }

    // дымные шлейфы тяжёлых снарядов и миномётных мин
    if (dt > 0 && this.shells.length) {
      for (let i = 0; i < this.shells.length; i++) {
        const s = this.shells[i];
        let m = this._shellMeta.get(s.id);
        if (!m) { m = { acc: 0, seed: hashStr(String(s.id)) }; this._shellMeta.set(s.id, m); }
        m.acc += dt;
        const isMortar = s.kind === 'mortar';
        const big = isMortar || num(s.size, 6) >= 8.5;
        if (big && m.acc >= 0.055) {
          m.acc = 0;
          if (isMortar) {
            this._addSmoke(num(s.x), num(s.y) - 8, 8, { sprite: 'smokeGrey', life: 0.55, grow: 1.7, alpha: 0.34, vx: (m.seed % 7 - 3) * 2, vy: -8, ground: false });
          } else {
            this._addSmoke(num(s.x), num(s.y), 6.5, { sprite: 'smokeGrey', life: 0.42, grow: 1.5, alpha: 0.24, vx: -num(s.vx) * 0.03, vy: -num(s.vy) * 0.03, ground: false });
          }
        }
      }
    }
    if (this._shellMeta.size > this.shells.length + 24) {
      const sids = new Set(this.shells.map((s) => s.id));
      for (const id of [...this._shellMeta.keys()]) if (!sids.has(id)) this._shellMeta.delete(id);
    }
    if (this._deathFxDone.size > 420) this._deathFxDone.clear();
  },

  _trackUnit(e, st, dt, spec) {
    const x = num(e.x, st.px), y = num(e.y, st.py);
    const dx = x - st.px, dy = y - st.py;
    const dist = Math.hypot(dx, dy);
    if (dt > 0) {
      const target = dist > 0.05 && dist < 140 ? clamp(dist / dt / 150, 0, 1) : 0;
      st.moving += (target - st.moving) * (1 - Math.exp(-dt * 7));
      if (dist > 0.15 && dist < 140) {
        st.phase += dist / 6.2;
        st.trackAcc += dist;
        const ang = Math.atan2(dy, dx);
        let guard = 0;
        while (st.trackAcc >= 7 && guard++ < 10) {
          st.trackAcc -= 7;
          this._stampTrack(x - Math.cos(ang) * (st.trackAcc + 1.5), y - Math.sin(ang) * (st.trackAcc + 1.5), ang, spec, 1);
        }
        if (st.trackAcc > 40) st.trackAcc = 0;
        st.dustAcc += dist;
        if (st.dustAcc > 30 && this.quality !== 'low') {
          st.dustAcc = 0;
          const back = spec.hullL * 0.5;
          const bx = x - Math.cos(ang) * back, by = y - Math.sin(ang) * back;
          const nx = -Math.sin(ang), ny = Math.cos(ang);
          const q = this.quality === 'high' ? 2 : 1;
          for (let s = -1; s <= 1; s += 2) {
            for (let k = 0; k < q; k++) {
              this._addSmoke(bx + nx * s * spec.hullW * 0.3 + (Math.random() - 0.5) * 5, by + ny * s * spec.hullW * 0.3 + (Math.random() - 0.5) * 5,
                8 + Math.random() * 5, { sprite: 'dust', life: 0.65 + Math.random() * 0.5, grow: 2.1, alpha: 0.3, vx: -dx * 1.4 + (Math.random() - 0.5) * 14, vy: -dy * 0.9 - 7 - Math.random() * 6, ground: true, drag: 2.2 });
            }
          }
        }
      }
    }
    st.px = x;
    st.py = y;
  },

  _updateEffects(dt) {
    const at = this.animT;
    this._flash *= Math.exp(-dt * 6);
    this._damageFlash = Math.max(0, this._damageFlash - dt * 1.75);
    this._whiteFlash = Math.max(0, this._whiteFlash - dt * 3.4);
    this._alertFlash = Math.max(0, this._alertFlash - dt * 1.3);
    this.shake *= Math.exp(-dt * 6.5);
    if (this.shake < 0.03) this.shake = 0;
    const amp = this.shake * (this.reduced ? 0.05 : 1);
    this.shakeX = amp * (Math.sin(at * 91.3 + 0.7) * 0.62 + Math.sin(at * 57.1 + 2.1) * 0.38);
    this.shakeY = amp * (Math.cos(at * 83.7 + 1.2) * 0.6 + Math.sin(at * 49.3 + 0.4) * 0.4);
    if (dt <= 0) return;

    // частицы
    const parts = this.parts;
    let j = 0;
    for (let i = 0; i < parts.length; i++) {
      const p = parts[i];
      p.age += dt;
      if (p.age >= p.life) {
        if (p.bake) this._bakeGroundDebris(p);
        continue;
      }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      if (p.grav) p.vy += p.grav * dt;
      if (p.drag) {
        const d = Math.exp(-p.drag * dt);
        p.vx *= d;
        p.vy *= d;
      }
      if (p.vr) p.rot = (p.rot || 0) + p.vr * dt;
      parts[j++] = p;
    }
    parts.length = j;

    // эмиттеры (дымящиеся остовы, пожары, искры)
    const em = this.emitters;
    let k = 0;
    for (let i = 0; i < em.length; i++) {
      const e = em[i];
      e.age += dt;
      if (e.age >= e.life) continue;
      e.acc += dt * (e.rate || 5) * (this.quality === 'low' ? 0.4 : this.quality === 'medium' ? 0.7 : 1);
      let guard = 0;
      while (e.acc >= 1 && guard++ < 5) {
        e.acc -= 1;
        const fx = e.x + (Math.random() * 2 - 1) * (e.spread || 10);
        const fy = e.y + (Math.random() * 2 - 1) * (e.spread || 8) * 0.6;
        const fade = clamp(1 - e.age / e.life, 0, 1);
        if (e.kind === 'fire') {
          this._addFire(fx, fy, (e.size || 24) * (0.5 + Math.random() * 0.5), { life: 0.3 + Math.random() * 0.32, vx: (Math.random() - 0.5) * 12, vy: -20 - Math.random() * 18, alpha: 0.7 * (0.4 + fade * 0.6), hot: Math.random() < 0.3 });
        } else if (e.kind === 'ember') {
          this._addSpark(fx, fy, (Math.random() - 0.5) * 46, -34 - Math.random() * 44, { life: 0.55 + Math.random() * 0.5, size: 1.2 + Math.random() * 0.9, color: Math.random() < 0.4 ? '#ffe0a8' : '#ffad5a', grav: -18, drag: 1 });
        } else {
          this._addSmoke(fx, fy, (e.size || 26) * (0.72 + Math.random() * 0.55), { sprite: e.sprite || 'smokeCool', life: (e.smokeLife || 1.7) * (0.7 + Math.random() * 0.6), grow: 1.7, alpha: (e.alpha || 0.5) * (0.55 + Math.random() * 0.45), vx: (Math.random() - 0.5) * 10 + 7, vy: -11 - Math.random() * 15, ground: false });
        }
      }
      em[k++] = e;
    }
    em.length = k;

    // всплывающие надписи
    const tx = this.texts;
    let q = 0;
    for (let i = 0; i < tx.length; i++) {
      const t = tx[i];
      t.age += dt;
      if (t.age < t.life) tx[q++] = t;
    }
    tx.length = q;
  },

  /* ─────────── строители частиц ─────────── */

  _addPart(p) {
    const cap = this._partCap();
    const parts = this.parts;
    if (parts.length >= cap) parts.splice(0, Math.max(1, Math.min(parts.length, 10)));
    p.age = p.age || 0;
    parts.push(p);
    return p;
  },

  _addSmoke(x, y, size, o = {}) {
    return this._addPart({
      kind: 'smoke', x: x + (o.ox || 0), y: y + (o.oy || 0), vx: o.vx ?? 0, vy: o.vy ?? 0, life: o.life ?? 1.4,
      size, grow: o.grow ?? 1.5, alpha: o.alpha ?? 0.5, sprite: o.sprite || 'smokeGrey', drag: o.drag ?? 1.2,
      rot: Math.random() * TAU, ground: !!o.ground
    });
  },

  _addFire(x, y, size, o = {}) {
    return this._addPart({
      kind: 'fire', x, y, vx: o.vx ?? 0, vy: o.vy ?? 0, life: o.life ?? 0.45, size, grow: o.grow ?? 1.4,
      alpha: o.alpha ?? 0.9, sprite: o.hot ? 'fireHot' : 'fire', drag: o.drag ?? 2.2, ground: false
    });
  },

  _addGlow(x, y, size, o = {}) {
    return this._addPart({
      kind: 'glow', x, y, vx: o.vx ?? 0, vy: o.vy ?? 0, life: o.life ?? 0.22, size,
      sprite: o.sprite || 'glowWarm', alpha: o.alpha ?? 0.9, drag: 0, ground: false
    });
  },

  _addSpark(x, y, vx, vy, o = {}) {
    return this._addPart({
      kind: 'spark', x, y, vx, vy, life: o.life ?? 0.4, size: o.size ?? 1.6, color: o.color || '#ffcf7a',
      drag: o.drag ?? 1.6, grav: o.grav ?? 180, ground: false
    });
  },

  _addDebris(x, y, n, o = {}) {
    const colors = o.colors || ['#3a3228', '#5e5745', '#8a8168', '#2b2620', '#b9a67e'];
    for (let i = 0; i < n; i++) {
      const a = Math.random() * TAU;
      const sp = (o.speed ?? 160) * (0.35 + Math.random() * 0.8);
      this._addPart({
        kind: 'debris', x: x + Math.cos(a) * 4, y: y + Math.sin(a) * 4, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 40,
        life: 0.6 + Math.random() * 0.9, w: 2.2 + Math.random() * 3.8, h: 1.5 + Math.random() * 2.6,
        rot: Math.random() * TAU, vr: (Math.random() - 0.5) * 16, color: colors[(Math.random() * colors.length) | 0],
        drag: 1.5, grav: 150, bake: Math.random() < (o.bake ?? 0.35), ground: false
      });
    }
  },

  _addRing(x, y, r0, r1, o = {}) {
    return this._addPart({
      kind: 'ring', x, y, r0, r1, life: o.life ?? 0.4, width: o.width ?? 3, color: o.color || 'rgba(255,196,120,0.85)',
      alpha: o.alpha ?? 1, ease: o.ease || 'out', power: o.power ?? 1.4, ground: !!o.ground
    });
  },

  _addCasing(x, y, angle) {
    const a = angle + 1.9 + (Math.random() - 0.5) * 0.5;
    const sp = 55 + Math.random() * 45;
    this._addPart({
      kind: 'casing', x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, life: 0.85 + Math.random() * 0.3,
      size: 3.0 + Math.random() * 0.6, rot: Math.random() * TAU, vr: 11 + Math.random() * 8, drag: 2.4, grav: 70, ground: false
    });
  },

  _addText(x, y, text, o = {}) {
    if (this.texts.length > 16) this.texts.shift();
    this.texts.push({
      x, y, text: String(text), age: 0, life: o.life ?? 1.2, size: o.size ?? 12, color: o.color ?? '#fff2d8',
      dark: !!o.dark, spacing: o.spacing ?? 1.2, rise: o.rise ?? 24, weight: o.weight ?? 600, font: o.font || F_DISPLAY, alpha: o.alpha ?? 1
    });
  },

  _addEmitter(o) {
    if (this.emitters.length >= 9) this.emitters.shift();
    this.emitters.push({ x: o.x, y: o.y, kind: o.kind || 'smoke', age: 0, life: o.life ?? 3, rate: o.rate ?? 5, size: o.size ?? 24, acc: Math.random() * 0.6, sprite: o.sprite, alpha: o.alpha, spread: o.spread ?? 10, smokeLife: o.smokeLife });
  },

  /* ─────────── обработчики событий → эффекты ─────────── */

  _fxShot(ev) {
    const x = num(ev.x, W / 2), y = num(ev.y, H / 2), ang = num(ev.angle, 0);
    const team = ev.team === 'player' ? 'player' : 'enemy';
    const owner = ev.ownerType || 'scout';
    if (ev.kind === 'mortar') {
      // глухой хлопок миномёта
      this._addSmoke(x, y, 15, { sprite: 'smokeGrey', life: 0.7, grow: 1.9, alpha: 0.46, vx: Math.cos(ang) * 14, vy: -20 });
      this._addGlow(x, y, 26, { sprite: 'glowOrange', life: 0.16, alpha: 0.55 });
      this._addShake(0.5);
      return;
    }
    const boss = owner === 'goliath';
    const heavy = owner === 'heavy';
    const fan = num(ev.fan, 1);
    const sizeK = boss ? 1.75 : heavy ? 1.35 : 1;
    const q = this._qScale();
    // вспышка дула
    this._addPart({ kind: 'muzzle', x, y, angle: ang, size: 15 * sizeK, life: 0.095, team, ground: false });
    this._addGlow(x + Math.cos(ang) * 7, y + Math.sin(ang) * 7, 34 * sizeK, { sprite: team === 'player' ? 'glowWarm' : 'glowRed', life: 0.17, alpha: 0.85 });
    // пороховой дым
    const puffs = Math.round(2 + q * 2) + (fan > 1 ? 2 : 0);
    for (let i = 0; i < puffs; i++) {
      const a = ang + (Math.random() - 0.5) * 0.8;
      const sp = 22 + Math.random() * 58;
      this._addSmoke(x + Math.cos(ang) * 9, y + Math.sin(ang) * 9, 6 + Math.random() * 6 + sizeK * 2, {
        sprite: i % 2 ? 'smokeGrey' : 'smokeLight', life: 0.5 + Math.random() * 0.5, grow: 1.9, alpha: 0.42,
        vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 7
      });
    }
    // искры из дула
    for (let i = 0; i < 3; i++) {
      const a = ang + (Math.random() - 0.5) * 0.5;
      const sp = 150 + Math.random() * 180;
      this._addSpark(x, y, Math.cos(a) * sp, Math.sin(a) * sp, { life: 0.14 + Math.random() * 0.16, size: 1.2 + Math.random(), color: team === 'player' ? '#ffe0a0' : '#ff9a6c', drag: 2.6, grav: 60 });
    }
    if (fan > 1) {
      this._addRing(x, y, 10, 46, { life: 0.32, width: 2.6, color: 'rgba(255,124,74,0.72)' });
    }
    if (team === 'player') {
      this._addCasing(x - Math.cos(ang) * 6, y - Math.sin(ang) * 6, ang);
      this._addShake(0.55);
    } else {
      this._addShake(boss ? 1.5 : heavy ? 0.95 : 0.35);
    }
  },

  _fxImpact(ev) {
    const x = num(ev.x, W / 2), y = num(ev.y, H / 2);
    const r = clamp(num(ev.radius, 60), 20, 220);
    const kind = ev.kind === 'barrel' ? 'barrel' : ev.kind === 'mortar' ? 'mortar' : 'shell';
    const team = ev.team === 'player' ? 'player' : ev.team === 'neutral' ? 'neutral' : 'enemy';
    this._explosion(x, y, r, { kind, team });
  },

  _explosion(x, y, r, o = {}) {
    const kind = o.kind || 'shell';
    const team = o.team || 'enemy';
    const quiet = !!o.quiet;
    const q = this._qScale();
    const heavyK = clamp(r / 82, 0.5, 1.8);
    const warm = team === 'player';
    const seed = ((Math.random() * 1e9) | 0) ^ (this._craters.length * 7919);

    // вспышка
    this._addGlow(x, y, r * 1.85, { sprite: 'glowOrange', life: 0.2, alpha: 0.62 });
    this._addGlow(x, y, r * 0.9, { sprite: 'glowWhite', life: 0.1, alpha: 0.95 });
    this._addPart({ kind: 'muzzle', x, y, angle: Math.random() * TAU, size: r * 0.34, life: 0.1, team: warm ? 'player' : 'enemy', ground: false });

    // ударные кольца
    if (!quiet) {
      this._addRing(x, y, r * 0.24, r * 1.42, { life: 0.44, width: 4.8 * heavyK, color: 'rgba(255,208,144,0.92)', ease: 'out' });
      this._addRing(x, y, r * 0.18, r * 1.72, { life: 0.62, width: 2.2, color: 'rgba(62,48,32,0.5)', ease: 'out' });
    }

    // огненные клубы
    const fires = Math.max(2, Math.round((3 + r / 17) * q));
    for (let i = 0; i < fires; i++) {
      const a = Math.random() * TAU, d = Math.random() * r * 0.44;
      this._addFire(x + Math.cos(a) * d, y + Math.sin(a) * d, r * (0.3 + Math.random() * 0.36), {
        life: 0.32 + Math.random() * 0.38, vx: Math.cos(a) * (20 + Math.random() * 58), vy: Math.sin(a) * (20 + Math.random() * 58) - 24, hot: Math.random() < 0.4, alpha: 0.82
      });
    }
    // дым
    const smokes = Math.max(2, Math.round((4 + r / 15) * q));
    for (let i = 0; i < smokes; i++) {
      const a = Math.random() * TAU, d = r * (0.1 + Math.random() * 0.42);
      this._addSmoke(x + Math.cos(a) * d, y + Math.sin(a) * d - 4, r * (0.36 + Math.random() * 0.34), {
        sprite: i % 4 === 0 ? 'smokeDark' : i % 4 === 1 ? 'smokeCool' : i % 4 === 2 ? 'smokeGrey' : 'smokeLight', life: 0.8 + Math.random() * 0.95, grow: 1.7,
        alpha: 0.42 + Math.random() * 0.18, vx: Math.cos(a) * (14 + Math.random() * 40) + 8, vy: Math.sin(a) * (14 + Math.random() * 34) - 18, drag: 1.5
      });
    }
    // искры
    const sparks = Math.round((8 + r / 6.5) * q);
    for (let i = 0; i < sparks; i++) {
      const a = Math.random() * TAU, sp = 90 + Math.random() * (r * 3.3);
      this._addSpark(x, y, Math.cos(a) * sp, Math.sin(a) * sp - 30, {
        life: 0.24 + Math.random() * 0.42, size: 1.3 + Math.random() * 1.5,
        color: i % 3 === 0 ? '#fff1c8' : (warm ? '#ffc66a' : '#ff8a54'), drag: 2.4, grav: 260
      });
    }
    // обломки
    this._addDebris(x, y, Math.max(2, Math.round((4 + r / 13) * q)), { speed: 70 + r * 1.6, bake: 0.45 });

    // воронка / подпалина
    if (!quiet) {
      if (r >= 58) this._addCrater(x, y, r * (0.36 + Math.random() * 0.08), seed >>> 0, kind === 'barrel' ? 1.15 : 0.95);
      else if (r >= 40) this._addCrater(x, y, r * 0.3, seed >>> 0, 0.5);
    }

    if (!quiet) {
      this._addShake(clamp(r / 25, 0.7, 7.4) * (kind === 'barrel' ? 0.82 : 1));
      if (kind === 'barrel' || r >= 100) {
        this._addEmitter({ x, y, kind: 'fire', life: 1.1, rate: 9, size: r * 0.38, spread: r * 0.24 });
        this._addEmitter({ x, y, kind: 'smoke', life: 2.8, rate: 6, size: r * 0.48, spread: r * 0.24, sprite: 'smokeCool', alpha: 0.4 });
        this._addEmitter({ x, y, kind: 'ember', life: 1.5, rate: 3, size: 2, spread: r * 0.3 });
      }
    }
  },

  _fxHit(ev) {
    const x = num(ev.x, W / 2), y = num(ev.y, H / 2);
    const q = this._qScale();
    const obstacle = ev.target === 'obstacle';
    const boss = !!ev.boss;
    const n = Math.round((obstacle ? 4 : boss ? 12 : 6) * q) + 2;
    for (let i = 0; i < n; i++) {
      const a = Math.random() * TAU, sp = 70 + Math.random() * (obstacle ? 180 : 260);
      this._addSpark(x + (Math.random() - 0.5) * 8, y + (Math.random() - 0.5) * 8, Math.cos(a) * sp, Math.sin(a) * sp - 40, {
        life: 0.18 + Math.random() * 0.3, size: 1.1 + Math.random() * 1.3,
        color: obstacle ? '#e0c792' : i % 2 ? '#fff1c8' : '#ffb86a', drag: 2.4, grav: 220
      });
    }
    this._addGlow(x, y, boss ? 46 : obstacle ? 20 : 24, { sprite: obstacle ? 'glowOrange' : 'glowWarm', life: 0.15, alpha: 0.7 });
    if (obstacle) {
      for (let i = 0; i < 3; i++) {
        this._addSmoke(x + (Math.random() - 0.5) * 10, y + (Math.random() - 0.5) * 8, 9 + Math.random() * 6, { sprite: 'dust', life: 0.55 + Math.random() * 0.3, grow: 2, alpha: 0.34, vx: (Math.random() - 0.5) * 30, vy: -14 - Math.random() * 14, ground: true });
      }
      this._addDebris(x, y, Math.round(2 * q) + 1, { speed: 120, bake: 0.2 });
    }
  },

  _fxEnemySpawned(ev) {
    const x = num(ev.x, W / 2), y = num(ev.y, H / 2);
    this._fxSpawnDust(x, y, ev.boss ? 52 : 26);
    this._addGlow(x, y, ev.boss ? 90 : 36, { sprite: 'glowRed', life: 0.35, alpha: 0.5 });
  },

  _fxSpawnDust(x, y, r) {
    this._addRing(x, y, r * 0.4, r * 2.1, { life: 0.5, width: 2.6, color: 'rgba(208,64,40,0.62)' });
    for (let i = 0; i < 5; i++) {
      const a = Math.random() * TAU;
      this._addSmoke(x + Math.cos(a) * r, y + Math.sin(a) * r * 0.7, r * 0.7 + Math.random() * 8, { sprite: 'dust', life: 0.7 + Math.random() * 0.4, grow: 2, alpha: 0.32, vx: Math.cos(a) * 28, vy: Math.sin(a) * 20 - 8, ground: true });
    }
  },

  _fxEnemyDestroyed(ev) {
    if (ev.id != null) this._deathFxDone.add(ev.id);
    const x = num(ev.x, W / 2), y = num(ev.y, H / 2);
    const type = ev.enemyType || 'scout';
    this._fxEnemyDeathAt(x, y, type, !!ev.boss || type === 'goliath', ev.score);
  },

  _fxEnemyGone(last, id) {
    if (id != null) this._deathFxDone.add(id);
    this._fxEnemyDeathAt(num(last.x, W / 2), num(last.y, H / 2), last.type || 'scout', !!last.boss, null);
  },

  _fxEnemyDeathAt(x, y, type, boss, score) {
    const spec = SPECS[type] || SPECS.scout;
    const seed = ((Math.random() * 1e9) | 0) ^ (this._wrecks.length * 7919);
    const angle = 0;
    const r = boss ? 128 : type === 'heavy' ? 84 : type === 'line' ? 66 : type === 'mortar' ? 66 : 56;
    this._explosion(x, y, r, { kind: 'shell', team: 'enemy' });
    if (boss) {
      for (let i = 0; i < 4; i++) {
        const a = i * 1.62 + 0.4;
        this._explosion(x + Math.cos(a) * 54, y + Math.sin(a) * 44, 66, { kind: 'shell', team: 'enemy', quiet: true });
      }
      this._whiteFlash = Math.max(this._whiteFlash, 0.36);
      this._alertFlash = Math.max(this._alertFlash, 0.5);
      this._addShake(8.6);
      this._addRing(x, y, 60, 430, { life: 0.95, width: 7, color: 'rgba(255,196,132,0.92)', ease: 'out' });
      this._addRing(x, y, 30, 300, { life: 0.7, width: 3, color: 'rgba(255,104,60,0.8)', ease: 'out' });
      this._addWreck({ wreckType: 'vehicle', specType: 'goliath', x, y, angle: 0, turretAngle: 0, seed: seed >>> 0 });
      this._addEmitter({ x, y, kind: 'fire', life: 3.2, rate: 11, size: 36, spread: 46 });
      this._addEmitter({ x, y, kind: 'smoke', life: 9, rate: 8, size: 52, spread: 40, sprite: 'smokeDark', alpha: 0.58 });
      this._addEmitter({ x, y, kind: 'smoke', life: 7, rate: 5, size: 58, spread: 48, sprite: 'smokeCool', alpha: 0.44 });
      this._addEmitter({ x, y, kind: 'ember', life: 3.2, rate: 4, size: 2.4, spread: 36 });
      this._addText(x, y - 92, 'ГОЛИАФ ПОВЕРЖЕН', { color: '#ffe9c8', size: 19, spacing: 3.6, life: 2.2, rise: 16, weight: 700 });
    } else {
      this._addWreck({ wreckType: 'vehicle', specType: type, x, y, angle: 0, turretAngle: 0, seed: seed >>> 0 });
      const heavy = type === 'heavy';
      this._addEmitter({ x, y, kind: 'smoke', life: heavy ? 3.4 : 2.0, rate: heavy ? 5 : 3.5, size: heavy ? 28 : 20, spread: heavy ? 22 : 14, sprite: 'smokeCool', alpha: 0.36 });
      if (heavy) {
        this._addEmitter({ x, y, kind: 'fire', life: 1.7, rate: 7, size: 22, spread: 14 });
        this._addEmitter({ x, y, kind: 'ember', life: 2.2, rate: 3, size: 2, spread: 16 });
      }
      this._addShake(heavy ? 3.6 : 1.8);
    }
    if (score != null && Number.isFinite(score) && score > 0) {
      this._addText(x, y - (boss ? 60 : 26), '+' + Math.round(score), { color: '#2e2f26', dark: true, size: boss ? 17 : 12.5, life: 1.1, rise: 24, spacing: 0.6 });
    }
  },

  _fxPlayerDamaged(ev) {
    this._damageFlash = Math.min(1, this._damageFlash + 0.58);
    this._addShake(3.6);
    const x = num(ev.x, this.player ? this.player.x : W / 2);
    const y = num(ev.y, this.player ? this.player.y : H / 2);
    this._addRing(x, y, 16, 74, { life: 0.34, width: 2.8, color: 'rgba(214,62,38,0.72)' });
  },

  _fxPlayerDied(ev) {
    const x = num(ev.x, this.player ? this.player.x : W / 2);
    const y = num(ev.y, this.player ? this.player.y : H / 2);
    const p = this.player;
    const key = (p && (p.type || p.tankId)) || 'strela';
    const seed = (this._wrecks.length * 7919 + 4111) >>> 0;
    this._explosion(x, y, 118, { kind: 'shell', team: 'player' });
    for (let i = 0; i < 3; i++) {
      const a = i * 2.1 + 0.5;
      this._explosion(x + Math.cos(a) * 34, y + Math.sin(a) * 28, 62, { kind: 'shell', team: 'player', quiet: true });
    }
    this._addWreck({ wreckType: 'player', specType: key, x, y, angle: num(p && p.angle, 0), turretAngle: num(p && p.turretAngle, 0), seed });
    this._addEmitter({ x, y, kind: 'fire', life: 3.4, rate: 10, size: 28, spread: 22 });
    this._addEmitter({ x, y, kind: 'smoke', life: 9.5, rate: 8, size: 46, spread: 26, sprite: 'smokeDark', alpha: 0.58 });
    this._addEmitter({ x, y, kind: 'smoke', life: 7, rate: 4, size: 54, spread: 32, sprite: 'smokeCool', alpha: 0.44 });
    this._addEmitter({ x, y, kind: 'ember', life: 3.2, rate: 4, size: 2.2, spread: 24 });
    this._addShake(9.8);
    this._whiteFlash = Math.max(this._whiteFlash, 0.55);
    this._damageFlash = Math.max(this._damageFlash, 0.7);
    this._alertFlash = Math.max(this._alertFlash, 0.5);
    this._addRing(x, y, 60, 400, { life: 0.9, width: 7, color: 'rgba(255,204,150,0.9)', ease: 'out' });
    this._addText(x, y - 58, 'МАШИНА УНИЧТОЖЕНА', { color: '#ffeed6', size: 15, spacing: 2.8, life: 2.2, rise: 16, weight: 700 });
  },

  _fxObstacleDestroyed(ev) {
    const id = ev.id != null ? String(ev.id) : '';
    const base = OBSTACLES.find((o) => o.id === id) || {};
    const type = ev.obstacleType || (ev.type && ev.type !== 'obstacle_destroyed' ? ev.type : '') || base.type || 'barricade';
    this._fxObstacleAt({
      id: id || `${type}:${ev.x}:${ev.y}`,
      type,
      x: num(ev.x, num(base.x, W / 2)),
      y: num(ev.y, num(base.y, H / 2)),
      w: num(ev.w, num(base.w, 80)),
      h: num(ev.h, num(base.h, 60))
    });
  },

  _fxObstacleGone(o) {
    this._fxObstacleAt({ id: String(o.id), type: o.type || 'barricade', x: num(o.x), y: num(o.y), w: num(o.w, 80), h: num(o.h, 60), silentBarrel: true });
  },

  _fxObstacleAt(o) {
    if (this._deadObstacles.has(o.id)) return;
    this._deadObstacles.add(o.id);
    const x = o.x, y = o.y, w = o.w, h = o.h;
    const type = o.type;
    const vertical = h > w * 1.2;
    const L = vertical ? h : w, T = vertical ? w : h;
    const seed = hashStr(String(o.id)) || 1;
    if (type === 'barrel') {
      if (o.silentBarrel) this._explosion(x, y, 110, { kind: 'barrel', team: 'neutral' });
      this._addCrater(x, y, 34, seed ^ 0x337, 0.9);
      this._addWreck({ wreckType: 'barrel', x, y, seed });
      this._addEmitter({ x, y, kind: 'smoke', life: 2.8, rate: 5, size: 20, spread: 12, sprite: 'smokeCool', alpha: 0.42 });
      this._addEmitter({ x, y, kind: 'ember', life: 2.2, rate: 4, size: 2, spread: 14 });
      this._addDebris(x, y, 8, { speed: 160, bake: 0.3, colors: ['#8a3a22', '#5a2a1c', '#d0a262', '#3a2a20'] });
      return;
    }
    const isContainer = type === 'container';
    this._addCrater(x, y, Math.max(18, Math.min(L, T) * (isContainer ? 0.56 : 0.52)), (seed ^ 0x337) >>> 0, isContainer ? 1.05 : 0.8);
    this._addWreck({ wreckType: isContainer ? 'container' : 'barricade', x, y, angle: vertical ? Math.PI / 2 : 0, L, T, seed });
    const n = Math.round((isContainer ? 16 : 9) * this._qScale()) + 4;
    this._addDebris(x, y, n, { speed: isContainer ? 220 : 150, bake: 0.4, colors: ['#6f6c59', '#8a866c', '#3f3e33', '#b5ad90'] });
    const puffs = Math.round((isContainer ? 8 : 4) * this._qScale()) + 2;
    for (let i = 0; i < puffs; i++) {
      const a = Math.random() * TAU;
      this._addSmoke(x + Math.cos(a) * L * 0.3, y + Math.sin(a) * T * 0.25, (isContainer ? 24 : 16) + Math.random() * 16, {
        sprite: i % 2 ? 'smokeGrey' : 'smokeCool', life: 0.9 + Math.random() * 1.0, grow: 1.8, alpha: 0.44, vx: Math.cos(a) * 24, vy: Math.sin(a) * 18 - 14
      });
    }
    this._addEmitter({ x, y, kind: 'smoke', life: isContainer ? 3.2 : 2.0, rate: 4, size: isContainer ? 22 : 14, spread: isContainer ? L * 0.28 : L * 0.3, sprite: 'smokeCool', alpha: 0.34 });
    if (isContainer) this._addEmitter({ x, y, kind: 'fire', life: 1.4, rate: 6, size: 18, spread: L * 0.22 });
    this._addShake(isContainer ? 2.8 : 1.3);
  },

  _fxBossPhase(ev) {
    const x = num(ev.x, W / 2), y = num(ev.y, H / 2);
    this._addRing(x, y, 44, 320, { life: 0.8, width: 5.4, color: 'rgba(255,104,62,0.84)', ease: 'out' });
    this._addRing(x, y, 20, 210, { life: 0.56, width: 2.6, color: 'rgba(255,204,164,0.72)', ease: 'out' });
    this._addShake(5.6);
    this._alertFlash = Math.max(this._alertFlash, 0.58);
    const label = ev.phase === 'enraged' ? 'ЯРОСТЬ' : ev.phase === 2 ? 'ФАЗА II' : ev.phase === 3 ? 'ФАЗА III' : 'НОВАЯ ФАЗА';
    this._addText(x, y - 90, label, { color: '#ffe9c8', size: 20, spacing: 4.5, life: 1.8, rise: 14, weight: 700 });
  },

  _fxBossCharge(ev) {
    const x = num(ev.x, W / 2), y = num(ev.y, H / 2);
    const dur = Math.max(0.3, num(ev.duration, 0.95));
    this._addRing(x, y, 22, 96, { life: 0.45, width: 3.2, color: 'rgba(255,112,70,0.8)' });
    this._addShake(1.3);
    const n = Math.round(18 * this._qScale());
    for (let i = 0; i < n; i++) {
      const a = (i / n) * TAU + Math.random() * 0.3;
      const d = 78 + Math.random() * 90;
      this._addPart({ kind: 'spark', x: x + Math.cos(a) * d, y: y + Math.sin(a) * d, vx: -Math.cos(a) * (d / dur) * 1.15, vy: -Math.sin(a) * (d / dur) * 1.15, life: 0.5 + Math.random() * 0.35, size: 1.5 + Math.random(), color: '#ffb06a', drag: 0, grav: 0, ground: false });
    }
  },

  _fxBossVolley(ev) {
    const x = num(ev.x, W / 2), y = num(ev.y, H / 2);
    this._addRing(x, y, 46, 250, { life: 0.5, width: 6, color: 'rgba(255,188,126,0.9)', ease: 'out' });
    this._addRing(x, y, 30, 170, { life: 0.36, width: 2.4, color: 'rgba(255,110,66,0.8)' });
    this._addGlow(x, y, 150, { sprite: 'glowWhite', life: 0.16, alpha: 0.8 });
    this._addShake(4.2);
    this._alertFlash = Math.max(this._alertFlash, 0.22);
  },

  _fxPickupSpawned(ev) {
    const x = num(ev.x, W / 2), y = num(ev.y, H / 2);
    const rage = ev.pickupType === 'rage';
    this._addRing(x, y, 8, 54, { life: 0.55, width: 2.8, color: rage ? 'rgba(244,140,68,0.8)' : 'rgba(160,206,118,0.8)', ease: 'out' });
    this._addGlow(x, y, 46, { sprite: rage ? 'glowOrange' : 'glowGreen', life: 0.35, alpha: 0.6 });
  },

  _fxPickupCollected(ev) {
    const x = num(ev.x, W / 2), y = num(ev.y, H / 2);
    const rage = ev.pickupType === 'rage';
    const col = rage ? '#ffb060' : '#c8ea9a';
    const q = this._qScale();
    this._addRing(x, y, 10, 70, { life: 0.5, width: 3, color: rage ? 'rgba(248,146,68,0.85)' : 'rgba(160,214,116,0.85)', ease: 'out' });
    this._addGlow(x, y, 64, { sprite: rage ? 'glowOrange' : 'glowGreen', life: 0.3, alpha: 0.8 });
    const n = Math.round(14 * q) + 4;
    for (let i = 0; i < n; i++) {
      const a = Math.random() * TAU, sp = 70 + Math.random() * 160;
      this._addSpark(x, y, Math.cos(a) * sp, Math.sin(a) * sp - 46, { life: 0.32 + Math.random() * 0.36, size: 1.4 + Math.random() * 1.3, color: col, drag: 2, grav: 60 });
    }
    this._addText(x, y - 30, rage ? 'ЯРОСТЬ' : 'РЕМОНТ', { color: rage ? '#ffb064' : '#c8ea9a', size: 13.5, spacing: 2.6, life: 1.05, rise: 24, weight: 700 });
    if (ev.score != null && Number.isFinite(ev.score) && ev.score > 0) {
      this._addText(x, y - 48, '+' + Math.round(ev.score), { color: '#2e2f26', dark: true, size: 11.5, life: 1.0, rise: 22, spacing: 0.6 });
    }
  },

  _fxSmokeUsed(ev) {
    const x = num(ev.x, W / 2), y = num(ev.y, H / 2);
    const r = num(ev.radius, 170);
    this._addRing(x, y, r * 0.25, r * 0.95, { life: 0.7, width: 3.2, color: 'rgba(212,202,180,0.7)', ease: 'out' });
    this._addGlow(x, y, r * 0.8, { sprite: 'glowWarm', life: 0.4, alpha: 0.35 });
    for (let i = 0; i < 5; i++) {
      const a = Math.random() * TAU;
      this._addSmoke(x + Math.cos(a) * r * 0.4, y + Math.sin(a) * r * 0.4, 26 + Math.random() * 20, { sprite: i % 2 ? 'smokeGrey' : 'smokeLight', life: 0.9 + Math.random() * 0.7, grow: 1.9, alpha: 0.42, vx: Math.cos(a) * 30, vy: Math.sin(a) * 24 - 6 });
    }
    this._addShake(0.7);
  },

  _fxWaveStart(ev) {
    this._waveT0 = this.animT;
    if (ev && ev.boss) {
      this._alertFlash = Math.max(this._alertFlash, 0.6);
      this._addShake(2.0);
    } else {
      this._alertFlash = Math.max(this._alertFlash, 0.18);
    }
  },

  _fxWaveClear() {
    this._flash = Math.min(1, this._flash + 0.25);
    if (this.player) this._addRing(num(this.player.x), num(this.player.y), 30, 120, { life: 0.7, width: 2.8, color: 'rgba(244,178,82,0.7)', ease: 'out' });
  }

});


/* ══════════════════════════════════════════════════════════════════════════
 *  Отрисовка мира: карта, прицел, укрытия, бонусы, дым, телеграфы, снаряды,
 *  частицы, окружение
 * ══════════════════════════════════════════════════════════════════════════ */

/** Текст с разрядкой, обводкой и заливкой (один проход по символам). */
function spacedDraw(ctx, text, x, y, spacing, align, stroke, lineWidth, fill) {
  const widths = [];
  let total = 0;
  for (const ch of text) {
    const w = ctx.measureText(ch).width + spacing;
    widths.push(w);
    total += w;
  }
  total -= spacing;
  let cx = align === 'center' ? x - total / 2 : align === 'right' ? x - total : x;
  const prev = ctx.textAlign;
  ctx.textAlign = 'left';
  let i = 0;
  for (const ch of text) {
    if (stroke) {
      ctx.strokeStyle = stroke;
      ctx.lineWidth = lineWidth;
      ctx.strokeText(ch, cx, y);
    }
    if (fill) {
      ctx.fillStyle = fill;
      ctx.fillText(ch, cx, y);
    }
    cx += widths[i++];
  }
  ctx.textAlign = prev;
  return total;
}

Object.assign(Render2D.prototype, {

  /** Титульный блок карты: рисуется поверх карты, только когда целиком помещается в кадре. */
  _drawTitleBlock(g) {
    const ink = (a) => `rgba(40,38,30,${a})`;
    g.save();
    g.translate(496, 1608);
    g.strokeStyle = ink(0.7);
    g.lineWidth = 2.2;
    g.beginPath();
    g.moveTo(0, 0); g.lineTo(486, 0);
    g.stroke();
    g.lineWidth = 1;
    g.beginPath();
    g.moveTo(0, 3.4); g.lineTo(486, 3.4);
    g.stroke();
    g.textAlign = 'left';
    g.textBaseline = 'alphabetic';
    g.font = `600 13px ${F_MONO}`;
    g.fillStyle = ink(0.76);
    spacedText(g, 'ШТАБ · ОПЕРАТИВНАЯ КАРТА', 0, 23, 2.6, 'left');
    g.textAlign = 'right';
    spacedText(g, 'ЛИСТ 02 / 08', 486, 23, 2.0, 'right');
    g.font = `600 12px ${F_MONO}`;
    g.fillStyle = ink(0.6);
    spacedText(g, 'СЕКТОР ЮГ · ЭКЗ. 02', 486, 40, 1.6, 'right');
    g.textAlign = 'left';
    g.font = `600 43px ${F_DISPLAY}`;
    g.fillStyle = 'rgba(34,36,29,0.87)';
    spacedText(g, 'ПЕРЕКРЁСТОК-7', -1, 77, 1.3, 'left');
    g.font = `500 12px ${F_MONO}`;
    g.fillStyle = ink(0.66);
    spacedText(g, 'ОПОРНЫЙ ПУНКТ · ВЫСОТА 214 · СЕТКА 100 М', 0, 97, 1.5, 'left');
    // масштабная линейка
    g.translate(0, 109);
    g.fillStyle = 'rgba(38,40,31,0.82)';
    g.fillRect(0, 0, 50, 4);
    g.fillRect(100, 0, 100, 4);
    g.strokeStyle = ink(0.8);
    g.lineWidth = 1.2;
    g.strokeRect(0, 0, 200, 4);
    g.beginPath();
    for (const x of [0, 50, 100, 150, 200]) { g.moveTo(x, 0); g.lineTo(x, 8); }
    g.stroke();
    g.font = `500 10.5px ${F_MONO}`;
    g.fillStyle = ink(0.72);
    g.textBaseline = 'alphabetic';
    spacedText(g, '0', 0, 22, 0, 'center');
    spacedText(g, '50', 50, 22, 0, 'center');
    spacedText(g, '100', 100, 22, 0, 'center');
    spacedText(g, '200 М', 200, 22, 0, 'center');
    g.restore();
  },

  render(game, dt, frame) {
    if (this.destroyed || !this.ctx) return;
    game = game && typeof game === 'object' ? game : {};
    frame = frame && typeof frame === 'object' ? frame : {};
    const step = clamp(num(dt, 0), 0, 0.05);
    this.dt = step;
    this._lastGame = game;
    this.time = num(frame.time, this.time + step);
    this.animT += step;
    this.reduced = !!frame.reducedMotion;
    this.paused = !!frame.paused;
    const fa = frame.aim;
    this.aim = fa && Number.isFinite(fa.x) && Number.isFinite(fa.y) ? { x: fa.x, y: fa.y } : null;
    const at = this.animT;

    this._readGame(game, step);
    this._updateCamera(game, step);
    this._updateEffects(step);

    const ctx = this.ctx;
    const Wc = this._w, Hc = this._h;
    ctx.setTransform(this._dpr, 0, 0, this._dpr, 0, 0);
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
    ctx.imageSmoothingEnabled = true;
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    ctx.fillStyle = '#161914';
    ctx.fillRect(0, 0, Wc, Hc);
    if (this._desk) ctx.drawImage(this._desk, 0, 0, Wc, Hc);

    // мировая система координат: камера + тряска
    ctx.save();
    ctx.translate(Wc / 2 + this.shakeX, Hc / 2 + this.shakeY);
    ctx.scale(this.zoom, this.zoom);
    ctx.translate(-this.cam.x, -this.cam.y);
    this._drawWorld(ctx, game, step, at);
    ctx.restore();

    this._drawScreen(ctx, game, at);
  },

  /* ─────────── мировой проход ─────────── */

  _drawWorld(ctx, game, dt, at) {
    this._drawSheetShadow(ctx);
    if (this._map) ctx.drawImage(this._map, 0, 0, W, H);
    else {
      ctx.fillStyle = '#d7ccb3';
      ctx.fillRect(0, 0, W, H);
    }
    // титульный блок — только если он целиком в кадре (на узком портрете не обрезается)
    const halfWv = this._w / (2 * this.zoom), halfHv = this._h / (2 * this.zoom);
    if (this.cam.x - halfWv <= 480 && this.cam.x + halfWv >= 1000 && this.cam.y + halfHv >= 1752 && this.cam.y - halfHv <= 1596) this._drawTitleBlock(ctx);
    this._drawGatesAndWarnings(ctx, game, at);
    this._drawPlayerGround(ctx, game, at);
    this._drawObstacles(ctx, game, at);
    this._drawPickups(ctx, game, at);
    this._drawParticles(ctx, at, true);          // пыль из-под гусениц — под машинами
    this._drawSmokeClouds(ctx, game, at);
    this._drawTankShadows(ctx, game);
    this._drawTanks(ctx, game, at, dt);
    this._drawSmokeOverlay(ctx, game, at);
    this._drawTelegraphs(ctx, game, at);
    this._drawShells(ctx, game, at, dt);
    this._drawAim(ctx, game, at);
    this._drawParticles(ctx, at, false);         // огонь, дым, искры, кольца, вспышки
    this._drawAmbient(ctx, at);
  },

  _drawSheetShadow(ctx) {
    for (let i = 4; i >= 1; i--) {
      ctx.fillStyle = `rgba(5,6,4,${0.09 + i * 0.015})`;
      rr(ctx, 3 + i * 3.1, 5 + i * 4.2, W + i * 5.6, H + i * 5.6, 6 + i * 1.6);
      ctx.fill();
    }
  },

  /** Предупреждения очереди спавна: пульсирующие кольца, шевроны, обратный отсчёт. */
  _drawGatesAndWarnings(ctx, game, at) {
    for (let i = 0; i < this.pending.length; i++) {
      const sp = this.pending[i];
      if (!sp) continue;
      const x = num(sp.x, W / 2), y = num(sp.y, H / 2);
      const delay = Math.max(0, num(sp.delay, 0));
      const meta = this._spawnMeta.get(sp.id) || { maxDelay: Math.max(0.15, delay) };
      const prog = clamp(1 - delay / Math.max(0.15, meta.maxDelay), 0, 1);
      const boss = !!sp.boss || sp.type === 'goliath';
      const ang = Math.atan2(H / 2 - y, W / 2 - x);
      const R = (boss ? 58 : 40) + prog * (boss ? 16 : 9);
      const pulse = 0.5 + 0.5 * Math.sin(at * (boss ? 6.4 : 8.6) + (hashStr(String(sp.id)) % 10));
      ctx.save();
      ctx.translate(x, y);
      // диск угрозы
      const gr = ctx.createRadialGradient(0, 0, R * 0.15, 0, 0, R * 1.55);
      gr.addColorStop(0, `rgba(214,62,38,${boss ? 0.24 : 0.15})`);
      gr.addColorStop(0.6, `rgba(214,62,38,${0.07 + pulse * 0.07})`);
      gr.addColorStop(1, 'rgba(214,62,38,0)');
      ctx.fillStyle = gr;
      ctx.beginPath();
      ctx.arc(0, 0, R * 1.55, 0, TAU);
      ctx.fill();
      // внешнее пунктирное кольцо
      ctx.strokeStyle = `rgba(196,54,32,${0.52 + pulse * 0.34})`;
      ctx.lineWidth = boss ? 3.4 : 2.4;
      ctx.setLineDash([boss ? 9 : 6, 7]);
      ctx.lineDashOffset = -at * 24;
      ctx.beginPath();
      ctx.arc(0, 0, R, 0, TAU);
      ctx.stroke();
      ctx.setLineDash([]);
      // дуга обратного отсчёта
      const rr2 = R + (boss ? 8 : 6);
      ctx.strokeStyle = 'rgba(220,64,40,0.94)';
      ctx.lineWidth = boss ? 4.8 : 3.2;
      ctx.beginPath();
      ctx.arc(0, 0, rr2, -Math.PI / 2, -Math.PI / 2 + TAU * prog);
      ctx.stroke();
      ctx.strokeStyle = 'rgba(255,242,218,0.85)';
      ctx.lineWidth = 1.3;
      ctx.beginPath();
      ctx.arc(0, 0, rr2, -Math.PI / 2, -Math.PI / 2 + TAU * prog);
      ctx.stroke();
      // шевроны, указывающие внутрь арены
      ctx.save();
      ctx.rotate(ang);
      ctx.strokeStyle = `rgba(214,62,38,${0.72 + pulse * 0.28})`;
      ctx.lineWidth = boss ? 3.8 : 2.8;
      ctx.lineJoin = 'miter';
      ctx.beginPath();
      for (let q = 0; q < 3; q++) {
        const off = 6 + q * 8 + (boss ? 3 : 0) + pulse * 2.6;
        ctx.moveTo(off - 5, -7.4);
        ctx.lineTo(off + 3.4, 0);
        ctx.lineTo(off - 5, 7.4);
      }
      ctx.stroke();
      ctx.restore();
      // центральный ромб
      ctx.fillStyle = 'rgba(214,62,38,0.92)';
      ctx.beginPath();
      ctx.moveTo(0, -4.4); ctx.lineTo(4.4, 0); ctx.lineTo(0, 4.4); ctx.lineTo(-4.4, 0);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }
  },

  _drawPlayerGround(ctx, game, at) {
    const p = this.player;
    if (!p || p.alive === false) return;
    const x = num(p.x, W / 2), y = num(p.y, H / 2);
    const key = p.type || p.tankId || 'strela';
    const spec = SPECS[key] || SPECS.strela;
    const vs = this._vs;
    const ui = clamp(0.94 / this.zoom, 1, 2.1);
    const R = spec.hullL * 0.5 * vs + 11 * ui;
    if (this._gamePhase === 'gameover') return;
    const rage = num(p.rageTimer, 0) > 0;
    ctx.save();
    ctx.translate(x, y);
    if (rage) {
      const pr = 0.5 + 0.5 * Math.sin(at * 6.2);
      const gr = ctx.createRadialGradient(0, 0, R * 0.55, 0, 0, R * 1.62);
      gr.addColorStop(0, 'rgba(240,110,44,0)');
      gr.addColorStop(0.62, `rgba(240,110,44,${0.17 + pr * 0.09})`);
      gr.addColorStop(1, 'rgba(240,110,44,0)');
      ctx.fillStyle = gr;
      ctx.beginPath();
      ctx.arc(0, 0, R * 1.62, 0, TAU);
      ctx.fill();
      ctx.strokeStyle = `rgba(244,116,48,${0.58 + pr * 0.3})`;
      ctx.lineWidth = 2.4 * ui;
      ctx.setLineDash([9 * ui, 7 * ui]);
      ctx.lineDashOffset = -at * 26;
      ctx.beginPath();
      ctx.arc(0, 0, R + 3 * ui, 0, TAU);
      ctx.stroke();
      ctx.setLineDash([]);
    }
    // кольцо выбора: тонкий пунктир + сигнальные дуги
    ctx.strokeStyle = 'rgba(38,38,29,0.36)';
    ctx.lineWidth = 1.5 * ui;
    ctx.setLineDash([3 * ui, 9 * ui]);
    ctx.beginPath();
    ctx.arc(0, 0, R, 0, TAU);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.strokeStyle = 'rgba(236,110,48,0.94)';
    ctx.lineWidth = 2.6 * ui;
    ctx.lineCap = 'round';
    for (const [a0, a1] of [[-2.55, -1.5], [-0.6, 0.45], [1.55, 2.6]]) {
      ctx.beginPath();
      ctx.arc(0, 0, R, a0 + at * 0.25, a1 + at * 0.25);
      ctx.stroke();
    }
    // дуга прочности
    const hpK = clamp(num(p.hp, 0) / Math.max(1, num(p.maxHp, 1)), 0, 1);
    if (hpK < 0.985) {
      const a0 = Math.PI * 0.72, sweep = Math.PI * 1.56;
      ctx.lineCap = 'butt';
      ctx.strokeStyle = 'rgba(28,28,22,0.34)';
      ctx.lineWidth = 3.6 * ui;
      ctx.beginPath();
      ctx.arc(0, 0, R + 6 * ui, a0, a0 + sweep);
      ctx.stroke();
      ctx.strokeStyle = hpK < 0.3 ? '#d9442f' : '#ef7a34';
      ctx.lineWidth = 2.6 * ui;
      ctx.beginPath();
      ctx.arc(0, 0, R + 6 * ui, a0, a0 + sweep * hpK);
      ctx.stroke();
    }
    // мигание неуязвимости
    if (num(p.invuln, 0) > 0.01) {
      ctx.strokeStyle = `rgba(255,236,200,${0.35 + 0.35 * Math.sin(at * 28)})`;
      ctx.lineWidth = 2 * ui;
      ctx.beginPath();
      ctx.arc(0, 0, R + 10 * ui, 0, TAU);
      ctx.stroke();
    }
    ctx.restore();
  },

  _drawAim(ctx, game, at) {
    const p = this.player;
    if (!this.aim || !p || p.alive === false || this._gamePhase !== 'playing') return;
    const ax = this.aim.x, ay = this.aim.y;
    const zoom = this.zoom;
    const ui = clamp(0.92 / zoom, 1, 2.1);
    const vs = this._vs;
    const key = p.type || p.tankId || 'strela';
    const spec = SPECS[key] || SPECS.strela;
    const ha = num(p.angle, 0), ta = num(p.turretAngle, ha);
    const px = num(p.x, W / 2), py = num(p.y, H / 2);
    const tcx = px + Math.cos(ha) * spec.pivot * vs, tcy = py + Math.sin(ha) * spec.pivot * vs;
    const mx = tcx + Math.cos(ta) * spec.gunLen * vs, my = tcy + Math.sin(ta) * spec.gunLen * vs;
    const dx = ax - mx, dy = ay - my;
    const dist = Math.hypot(dx, dy);
    const pulse = this.reduced ? 0.5 : 0.5 + 0.5 * Math.sin(at * 2.7);
    const splash = Math.max(24, num(p.splash, 82));

    ctx.save();
    // круг разлёта осколков
    if (this.quality !== 'low') {
      ctx.strokeStyle = 'rgba(46,44,33,0.34)';
      ctx.lineWidth = 1.3 * ui;
      ctx.setLineDash([5 * ui, 7 * ui]);
      ctx.lineDashOffset = -at * 9 * ui;
      ctx.beginPath();
      ctx.arc(ax, ay, splash, 0, TAU);
      ctx.stroke();
      ctx.setLineDash([]);
      for (let i = 0; i < 8; i++) {
        const a = (i * TAU) / 8 + 0.3;
        ctx.beginPath();
        ctx.moveTo(ax + Math.cos(a) * (splash - 4 * ui), ay + Math.sin(a) * (splash - 4 * ui));
        ctx.lineTo(ax + Math.cos(a) * (splash + 4 * ui), ay + Math.sin(a) * (splash + 4 * ui));
        ctx.stroke();
      }
    }
    // короткая пунктирная линия от дула
    if (dist > 46) {
      const start = 16 * ui;
      const len = Math.min(dist - 20 * ui, dist < 420 ? dist * 0.72 : 170);
      const ux = dx / dist, uy = dy / dist;
      const dots = Math.floor(len / (11 * ui));
      for (let i = 0; i < dots; i++) {
        const d = start + i * 11 * ui;
        const near = i >= dots - 3;
        ctx.fillStyle = near ? 'rgba(232,96,44,0.9)' : 'rgba(36,38,29,0.5)';
        ctx.beginPath();
        ctx.arc(mx + ux * d, my + uy * d, (near ? 1.9 : 1.45) * ui, 0, TAU);
        ctx.fill();
      }
    }
    // кольцо-прицел
    ctx.translate(ax, ay);
    ctx.strokeStyle = 'rgba(238,231,212,0.74)';
    ctx.lineWidth = 5.6 * ui;
    ctx.beginPath();
    ctx.arc(0, 0, 19 * ui, 0, TAU);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(30,32,25,0.92)';
    ctx.lineWidth = 2.0 * ui;
    for (let i = 0; i < 4; i++) {
      const a0 = (i * Math.PI) / 2 + 0.34;
      ctx.beginPath();
      ctx.arc(0, 0, 19 * ui, a0, a0 + Math.PI / 2 - 0.68);
      ctx.stroke();
    }
    // вращающиеся сигнальные засечки
    ctx.save();
    ctx.rotate(at * 0.5 + 0.4);
    ctx.strokeStyle = `rgba(234,96,44,${0.8 + pulse * 0.2})`;
    ctx.lineWidth = 2.5 * ui;
    ctx.lineCap = 'butt';
    for (let i = 0; i < 4; i++) {
      const a = (i * Math.PI) / 2;
      ctx.beginPath();
      ctx.moveTo(Math.cos(a) * 10 * ui, Math.sin(a) * 10 * ui);
      ctx.lineTo(Math.cos(a) * 27 * ui, Math.sin(a) * 27 * ui);
      ctx.stroke();
    }
    ctx.restore();
    // внутренняя окружность и точка
    ctx.strokeStyle = 'rgba(30,32,25,0.58)';
    ctx.lineWidth = 1.2 * ui;
    ctx.beginPath();
    ctx.arc(0, 0, 9.5 * ui, 0, TAU);
    ctx.stroke();
    ctx.fillStyle = 'rgba(238,231,212,0.9)';
    ctx.beginPath();
    ctx.arc(0, 0, 4.8 * ui, 0, TAU);
    ctx.fill();
    ctx.fillStyle = '#ea5c2c';
    ctx.beginPath();
    ctx.arc(0, 0, 2.9 * ui, 0, TAU);
    ctx.fill();
    // внешние засечки
    ctx.strokeStyle = 'rgba(30,32,25,0.82)';
    ctx.lineWidth = 1.7 * ui;
    ctx.lineCap = 'butt';
    for (let i = 0; i < 4; i++) {
      const a = (i * Math.PI) / 2;
      ctx.beginPath();
      ctx.moveTo(Math.cos(a) * 23 * ui, Math.sin(a) * 23 * ui);
      ctx.lineTo(Math.cos(a) * 29.5 * ui, Math.sin(a) * 29.5 * ui);
      ctx.stroke();
    }
    ctx.restore();
  },

  _drawObstacles(ctx, game, at) {
    const halfW = this._w / (2 * this.zoom) + 100;
    const halfH = this._h / (2 * this.zoom) + 100;
    const cx = this.cam.x, cy = this.cam.y;
    for (let i = 0; i < this.obstacles.length; i++) {
      const o = this.obstacles[i];
      if (!o || o.alive === false) continue;
      const x = num(o.x, 0), y = num(o.y, 0);
      if (Math.abs(x - cx) > halfW + num(o.w, 0) / 2 || Math.abs(y - cy) > halfH + num(o.h, 0) / 2) continue;
      this._drawObstacleShadow(ctx, o);
    }
    for (let i = 0; i < this.obstacles.length; i++) {
      const o = this.obstacles[i];
      if (!o || o.alive === false) continue;
      const x = num(o.x, 0), y = num(o.y, 0);
      if (Math.abs(x - cx) > halfW + num(o.w, 0) / 2 || Math.abs(y - cy) > halfH + num(o.h, 0) / 2) continue;
      this._drawObstacle(ctx, o, at);
    }
  },

  _drawPickups(ctx, game, at) {
    for (let i = 0; i < this.pickups.length; i++) {
      const pk = this.pickups[i];
      if (!pk) continue;
      const x = num(pk.x, W / 2), y = num(pk.y, H / 2);
      const rage = pk.type === 'rage';
      if (Math.abs(x - this.cam.x) > this._w / (2 * this.zoom) + 60 || Math.abs(y - this.cam.y) > this._h / (2 * this.zoom) + 60) continue;
      const meta = this._pickupMeta.get(pk.id) || { t0: at, seed: hashStr(String(pk.id)) };
      const born = clamp((at - meta.t0) / 0.4, 0, 1);
      const life = Math.max(0, num(pk.life, 18));
      const pulse = 0.5 + 0.5 * Math.sin(at * 3.7 + (meta.seed % 7));
      const bob = Math.sin(at * 2.2 + (meta.seed % 10)) * 1.8;
      const R = 15 * (0.55 + 0.45 * easeOut(born)) + pulse * 1.1;
      const col = rage ? '#f06a2c' : '#6f9a4a';
      const colDark = rage ? '#9a3a16' : '#3f6228';
      ctx.save();
      ctx.translate(x, y + bob);
      // тень
      ctx.fillStyle = 'rgba(20,18,13,0.28)';
      ctx.beginPath();
      ctx.ellipse(3.5, 10 - bob, 15, 8.5, 0.2, 0, TAU);
      ctx.fill();
      // гало
      const gl = ctx.createRadialGradient(0, 0, R * 0.5, 0, 0, R * 2.4);
      gl.addColorStop(0, rage ? `rgba(248,150,64,${0.42 + pulse * 0.2})` : `rgba(160,214,120,${0.4 + pulse * 0.2})`);
      gl.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = gl;
      ctx.beginPath();
      ctx.arc(0, 0, R * 2.4, 0, TAU);
      ctx.fill();
      // вращающиеся дуги
      ctx.strokeStyle = col;
      ctx.lineWidth = 2.1;
      ctx.globalAlpha = 0.85;
      for (let q = 0; q < 4; q++) {
        const a = at * 1.15 + (q * Math.PI) / 2;
        ctx.beginPath();
        ctx.arc(0, 0, R + 8.5, a, a + 0.58);
        ctx.stroke();
      }
      ctx.globalAlpha = 1;
      // жетон
      ctx.beginPath();
      ctx.arc(0, 0, R + 2.6, 0, TAU);
      ctx.fillStyle = 'rgba(22,20,15,0.92)';
      ctx.fill();
      const tg = ctx.createRadialGradient(-R * 0.32, -R * 0.36, R * 0.08, 0, 0, R);
      if (rage) {
        tg.addColorStop(0, '#ffe0b0');
        tg.addColorStop(0.55, '#ffa154');
        tg.addColorStop(1, col);
      } else {
        tg.addColorStop(0, '#eef3d8');
        tg.addColorStop(0.55, '#b1d488');
        tg.addColorStop(1, col);
      }
      ctx.beginPath();
      ctx.arc(0, 0, R, 0, TAU);
      ctx.fillStyle = tg;
      ctx.fill();
      ctx.strokeStyle = 'rgba(20,18,13,0.92)';
      ctx.lineWidth = 1.9;
      ctx.stroke();
      // иконка
      if (rage) {
        ctx.fillStyle = '#3a1c0c';
        poly(ctx, [[R * 0.12, -R * 0.6], [-R * 0.36, R * 0.08], [-R * 0.04, R * 0.08], [-R * 0.14, R * 0.62], [R * 0.38, -R * 0.1], [R * 0.06, -R * 0.1]]);
        ctx.fill();
        ctx.fillStyle = 'rgba(255,246,220,0.65)';
        poly(ctx, [[R * 0.1, -R * 0.46], [-R * 0.16, R * 0.0], [-R * 0.03, R * 0.0], [-R * 0.08, R * 0.3]]);
        ctx.fill();
      } else {
        ctx.fillStyle = '#f6f2de';
        rr(ctx, -R * 0.52, -R * 0.19, R * 1.04, R * 0.38, 1.6);
        ctx.fill();
        ctx.fillStyle = colDark;
        rr(ctx, -R * 0.19, -R * 0.52, R * 0.38, R * 1.04, 1.6);
        ctx.fill();
        ctx.strokeStyle = 'rgba(22,24,16,0.6)';
        ctx.lineWidth = 1;
        ctx.strokeRect(-R * 0.52, -R * 0.19, R * 1.04, R * 0.38);
        ctx.strokeRect(-R * 0.19, -R * 0.52, R * 0.38, R * 1.04);
      }
      // таймер жизни (когда осталось меньше 5 с)
      if (life < 5.2) {
        const blink = life < 2 ? 0.45 + 0.45 * Math.abs(Math.sin(at * 8)) : 0.75;
        ctx.strokeStyle = `rgba(38,34,26,${blink})`;
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.arc(0, 0, R + 13, -Math.PI / 2, -Math.PI / 2 + TAU * clamp(life / 5.2, 0, 1));
        ctx.stroke();
      }
      ctx.restore();
    }
  },

  _drawSmokeClouds(ctx, game, at) {
    if (!this.smokes.length) return;
    const sprites = ['smokeGrey', 'smokeLight', 'smokeGrey'];
    for (let si = 0; si < this.smokes.length; si++) {
      const sm = this.smokes[si];
      if (!sm) continue;
      const R = clamp(num(sm.radius, 170), 40, 280);
      const x = num(sm.x, W / 2), y = num(sm.y, H / 2);
      const life = Math.max(0, num(sm.life, 1));
      const maxLife = Math.max(0.05, num(sm.maxLife, 4.8));
      const age = num(sm.age, 0);
      const k = clamp(life / maxLife, 0, 1);
      const fadeIn = clamp(age / 0.3, 0, 1);
      const fadeOut = k < 0.3 ? k / 0.3 : 1;
      const alpha = fadeIn * (0.3 + 0.7 * fadeOut) * 0.86;
      const rng = mulberry32(hashStr(String(sm.id)) || 1);
      const n = this.quality === 'low' ? 4 : this.quality === 'medium' ? 6 : 9;
      ctx.save();
      // тень-подложка
      const g0 = ctx.createRadialGradient(x, y, R * 0.1, x, y, R * 1.06);
      g0.addColorStop(0, 'rgba(52,48,40,0.20)');
      g0.addColorStop(0.68, 'rgba(52,48,40,0.10)');
      g0.addColorStop(1, 'rgba(52,48,40,0)');
      ctx.fillStyle = g0;
      ctx.beginPath();
      ctx.arc(x, y, R * 1.06, 0, TAU);
      ctx.fill();
      // клубы
      const blobs = [];
      for (let i = 0; i < n; i++) {
        const a = (i / n) * TAU + rng() * 0.9;
        const rad = (0.18 + rng() * 0.52) * R;
        blobs.push({ bx: Math.cos(a) * rad, by: Math.sin(a) * rad * 0.82, br: R * (0.4 + rng() * 0.32), sp: i % 3, ph: rng() * TAU });
      }
      blobs.sort((a, b) => a.by - b.by);
      for (let i = 0; i < blobs.length; i++) {
        const b = blobs[i];
        const dx = Math.sin(at * 0.27 + b.ph) * 7 + (age % 12) * 1.1;
        const dy = Math.cos(at * 0.22 + b.ph * 1.4) * 5 - 3;
        const sc = b.br * (1 + 0.04 * Math.sin(at * 0.5 + b.ph));
        ctx.globalAlpha = clamp(alpha * (0.56 + 0.2 * ((b.ph * 10) % 1)), 0, 1);
        const spr = this._sprite[sprites[b.sp]];
        if (spr) ctx.drawImage(spr, x + b.bx + dx - sc, y + b.by + dy - sc * 0.92, sc * 2, sc * 1.84);
      }
      ctx.restore();
    }
  },

  /** Лёгкая дымка и пунктирная граница завесы — поверх машин, чтобы облако читалось как объём. */
  _drawSmokeOverlay(ctx, game, at) {
    if (!this.smokes.length) return;
    for (let si = 0; si < this.smokes.length; si++) {
      const sm = this.smokes[si];
      if (!sm) continue;
      const R = clamp(num(sm.radius, 170), 40, 280);
      const x = num(sm.x, W / 2), y = num(sm.y, H / 2);
      const life = Math.max(0, num(sm.life, 1));
      const maxLife = Math.max(0.05, num(sm.maxLife, 4.8));
      const age = num(sm.age, 0);
      const k = clamp(life / maxLife, 0, 1);
      const fadeIn = clamp(age / 0.3, 0, 1);
      const fadeOut = k < 0.3 ? k / 0.3 : 1;
      const alpha = fadeIn * (0.3 + 0.7 * fadeOut);
      ctx.save();
      ctx.globalAlpha = clamp(alpha * 0.36, 0, 1);
      for (let i = 0; i < 3; i++) {
        const a = at * 0.16 + i * 2.1;
        const px = x + Math.cos(a) * R * 0.38, py = y + Math.sin(a * 1.3) * R * 0.26 - R * 0.16;
        const sc = R * (0.34 + 0.05 * i);
        const spr = this._sprite.smokeLight;
        if (spr) ctx.drawImage(spr, px - sc, py - sc, sc * 2, sc * 2);
      }
      ctx.globalAlpha = clamp(alpha * 0.62, 0, 1);
      ctx.strokeStyle = 'rgba(58,54,44,0.58)';
      ctx.lineWidth = 1.6;
      ctx.setLineDash([8, 9]);
      ctx.lineDashOffset = -at * 11;
      ctx.beginPath();
      ctx.arc(x, y, R * 0.97, 0, TAU);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.restore();
    }
  },

  _drawTelegraphs(ctx, game, at) {
    // 1. Зарядка кругового залпа босса
    for (let i = 0; i < this.enemies.length; i++) {
      const e = this.enemies[i];
      if (!e || !e.boss) continue;
      const charge = num(e.radialCharge, 0);
      if (charge <= 0.001) continue;
      const x = num(e.x, W / 2), y = num(e.y, H / 2);
      const dur = 0.95;
      const prog = clamp(1 - charge / dur, 0, 1);
      const pulse = 0.5 + 0.5 * Math.sin(at * 15);
      const R = lerp(66, 300, easeOut(prog));
      const vs = this._vs;
      ctx.save();
      ctx.translate(x + 6 * vs, y + 8 * vs);
      // красный диск опасности
      const dg = ctx.createRadialGradient(0, 0, R * 0.15, 0, 0, R);
      dg.addColorStop(0, `rgba(222,66,38,${0.03 + prog * 0.08})`);
      dg.addColorStop(0.72, `rgba(222,66,38,${0.06 + prog * 0.1 + pulse * 0.04})`);
      dg.addColorStop(1, `rgba(222,66,38,${0.12 + prog * 0.14})`);
      ctx.fillStyle = dg;
      ctx.beginPath();
      ctx.arc(0, 0, R, 0, TAU);
      ctx.fill();
      // вращающееся пунктирное кольцо
      ctx.strokeStyle = `rgba(214,56,32,${0.52 + prog * 0.34})`;
      ctx.lineWidth = 3.4;
      ctx.setLineDash([16, 10]);
      ctx.lineDashOffset = at * 46;
      ctx.beginPath();
      ctx.arc(0, 0, R, 0, TAU);
      ctx.stroke();
      ctx.setLineDash([]);
      // внутреннее кольцо
      ctx.strokeStyle = `rgba(214,56,32,${0.24 + prog * 0.2})`;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.arc(0, 0, R * 0.62, 0, TAU);
      ctx.stroke();
      // 12 спиц (по числу снарядов)
      ctx.strokeStyle = `rgba(196,48,28,${0.34 + prog * 0.38})`;
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      for (let q = 0; q < 12; q++) {
        const a = (q / 12) * TAU + at * 0.55;
        ctx.moveTo(Math.cos(a) * R * 0.3, Math.sin(a) * R * 0.3);
        ctx.lineTo(Math.cos(a) * R * 0.94, Math.sin(a) * R * 0.94);
      }
      ctx.stroke();
      // дуга прогресса
      ctx.strokeStyle = 'rgba(255,240,214,0.9)';
      ctx.lineWidth = 3.4;
      ctx.beginPath();
      ctx.arc(0, 0, R * 0.86, -Math.PI / 2, -Math.PI / 2 + TAU * prog);
      ctx.stroke();
      ctx.strokeStyle = 'rgba(214,56,32,0.72)';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.arc(0, 0, R * 0.86, -Math.PI / 2, -Math.PI / 2 + TAU * prog);
      ctx.stroke();
      ctx.restore();
    }
    // 2. Кольца предупреждения миномёта
    for (let i = 0; i < this.shells.length; i++) {
      const s = this.shells[i];
      if (!s || s.kind !== 'mortar') continue;
      const t = clamp(num(s.t, 0), 0, 1);
      const R = clamp(num(s.splash, 128), 40, 170);
      const x = num(s.targetX, num(s.x, W / 2)), y = num(s.targetY, num(s.y, H / 2));
      const fadeIn = clamp(t / 0.12, 0, 1);
      const pulse = 0.5 + 0.5 * Math.sin(at * 10 + (hashStr(String(s.id)) % 10));
      ctx.save();
      ctx.translate(x, y);
      // постоянная зона поражения
      ctx.strokeStyle = `rgba(196,56,34,${0.44 * fadeIn})`;
      ctx.lineWidth = 2.0;
      ctx.setLineDash([7, 6]);
      ctx.lineDashOffset = -at * 18;
      ctx.beginPath();
      ctx.arc(0, 0, R, 0, TAU);
      ctx.stroke();
      ctx.setLineDash([]);
      // растущее кольцо
      const rNow = R * (0.14 + 0.86 * t);
      const grd = ctx.createRadialGradient(0, 0, rNow * 0.1, 0, 0, Math.max(1, rNow));
      grd.addColorStop(0, `rgba(210,62,36,${0.04 + t * 0.1})`);
      grd.addColorStop(0.8, `rgba(210,62,36,${0.1 + t * 0.14 + pulse * 0.04})`);
      grd.addColorStop(1, `rgba(210,62,36,${0.14 + t * 0.16})`);
      ctx.fillStyle = grd;
      ctx.beginPath();
      ctx.arc(0, 0, rNow, 0, TAU);
      ctx.fill();
      ctx.strokeStyle = `rgba(200,52,30,${0.62 + t * 0.3})`;
      ctx.lineWidth = 2.6 + t * 1.4;
      ctx.beginPath();
      ctx.arc(0, 0, rNow, 0, TAU);
      ctx.stroke();
      // перекрестие
      ctx.strokeStyle = `rgba(172,48,28,${0.6 + pulse * 0.2})`;
      ctx.lineWidth = 2;
      ctx.beginPath();
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        ctx.moveTo(dx * (R + 4), dy * (R + 4));
        ctx.lineTo(dx * (R + 11), dy * (R + 11));
      }
      ctx.moveTo(-5, 0); ctx.lineTo(5, 0);
      ctx.moveTo(0, -5); ctx.lineTo(0, 5);
      ctx.stroke();
      ctx.fillStyle = `rgba(200,52,30,${0.7 + pulse * 0.2})`;
      ctx.beginPath();
      ctx.arc(0, 0, 2.6, 0, TAU);
      ctx.fill();
      ctx.restore();
    }
  },

  _drawShells(ctx, game, at, dt) {
    for (let i = 0; i < this.shells.length; i++) {
      const s = this.shells[i];
      if (!s) continue;
      if (s.kind === 'mortar') {
        this._drawMortarShell(ctx, s, at);
        continue;
      }
      const x = num(s.x, W / 2), y = num(s.y, H / 2);
      const vx = num(s.vx, 0), vy = num(s.vy, 0);
      const speed = Math.hypot(vx, vy) || 1;
      const ux = vx / speed, uy = vy / speed;
      const prevD = Math.hypot(x - num(s.prevX, x), y - num(s.prevY, y));
      const size = clamp(num(s.size, 6), 3, 14);
      const heavy = size >= 8.5;
      const isPlayer = s.team === 'player';
      const tail = Math.max(heavy ? 46 : 32, Math.min(110, prevD + size * 2.4));
      const tx = x - ux * tail, ty = y - uy * tail;
      const grd = ctx.createLinearGradient(tx, ty, x, y);
      if (isPlayer) {
        grd.addColorStop(0, 'rgba(255,188,84,0)');
        grd.addColorStop(0.5, 'rgba(255,190,88,0.74)');
        grd.addColorStop(1, 'rgba(255,248,218,1)');
      } else {
        grd.addColorStop(0, 'rgba(232,74,42,0)');
        grd.addColorStop(0.5, 'rgba(230,72,42,0.74)');
        grd.addColorStop(1, 'rgba(255,186,128,1)');
      }
      ctx.save();
      ctx.lineCap = 'round';
      // тёмная подложка для контраста на бумаге
      ctx.strokeStyle = 'rgba(28,22,14,0.28)';
      ctx.lineWidth = size + 3.4;
      ctx.beginPath();
      ctx.moveTo(tx, ty);
      ctx.lineTo(x, y);
      ctx.stroke();
      // ореол
      ctx.strokeStyle = isPlayer ? 'rgba(255,170,64,0.2)' : 'rgba(255,84,48,0.2)';
      ctx.lineWidth = size * 2.5;
      ctx.beginPath();
      ctx.moveTo(tx, ty);
      ctx.lineTo(x, y);
      ctx.stroke();
      // трассер
      ctx.strokeStyle = grd;
      ctx.lineWidth = size * 1.05;
      ctx.beginPath();
      ctx.moveTo(tx, ty);
      ctx.lineTo(x, y);
      ctx.stroke();
      // раскалённое ядро
      const cg = ctx.createLinearGradient(tx + ux * tail * 0.55, ty + uy * tail * 0.55, x, y);
      cg.addColorStop(0, isPlayer ? 'rgba(255,240,190,0)' : 'rgba(255,214,170,0)');
      cg.addColorStop(1, '#fff9ea');
      ctx.strokeStyle = cg;
      ctx.lineWidth = Math.max(1.6, size * 0.4);
      ctx.beginPath();
      ctx.moveTo(tx + ux * tail * 0.5, ty + uy * tail * 0.5);
      ctx.lineTo(x, y);
      ctx.stroke();
      // свечение и головка
      const spr = this._sprite[isPlayer ? 'glowWarm' : 'glowRed'];
      if (spr) {
        ctx.globalAlpha = 0.86;
        ctx.drawImage(spr, x - size * 3.2, y - size * 3.2, size * 6.4, size * 6.4);
        ctx.globalAlpha = 1;
      }
      ctx.fillStyle = isPlayer ? '#fff4d2' : '#ffe0c4';
      ctx.beginPath();
      ctx.arc(x, y, Math.max(1.9, size * 0.5), 0, TAU);
      ctx.fill();
      ctx.strokeStyle = 'rgba(32,22,14,0.55)';
      ctx.lineWidth = 1.2;
      ctx.stroke();
      ctx.restore();
    }
  },

  _drawMortarShell(ctx, s, at) {
    const t = clamp(num(s.t, 0), 0, 1);
    const sx = num(s.startX, num(s.x, W / 2)), sy = num(s.startY, num(s.y, H / 2));
    const tx = num(s.targetX, num(s.x, W / 2)), ty = num(s.targetY, num(s.y, H / 2));
    const dist = Math.hypot(tx - sx, ty - sy);
    const alt = clamp(dist * 0.32, 46, 120);
    const gx = sx + (tx - sx) * t, gy = sy + (ty - sy) * t;
    const ax = gx, ay = gy - 4 * alt * t * (1 - t);
    ctx.save();
    // дуга полёта
    ctx.setLineDash([6, 7]);
    ctx.lineDashOffset = -at * 18;
    ctx.strokeStyle = 'rgba(160,52,34,0.6)';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    const steps = 26;
    for (let i = 0; i <= steps; i++) {
      const k = (i / steps) * clamp(t + 0.02, 0, 1);
      const px = sx + (tx - sx) * k;
      const py = sy + (ty - sy) * k - 4 * alt * k * (1 - k);
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.stroke();
    ctx.setLineDash([]);
    // тень на земле и нить высоты
    ctx.fillStyle = 'rgba(20,16,11,0.28)';
    ctx.beginPath();
    ctx.ellipse(gx + 5, gy + 6, 11, 7, 0.3, 0, TAU);
    ctx.fill();
    ctx.strokeStyle = 'rgba(40,32,22,0.28)';
    ctx.lineWidth = 1.2;
    ctx.setLineDash([3, 4]);
    ctx.beginPath();
    ctx.moveTo(gx, gy);
    ctx.lineTo(ax, ay);
    ctx.stroke();
    ctx.setLineDash([]);
    // мина
    const spr = this._sprite.glowRed;
    if (spr) {
      ctx.globalAlpha = 0.9;
      ctx.drawImage(spr, ax - 24, ay - 24, 48, 48);
      ctx.globalAlpha = 1;
    }
    // стабилизаторы
    ctx.save();
    ctx.translate(ax, ay);
    const rot = Math.atan2(gy - ay, gx - ax + 0.001);
    ctx.rotate(rot);
    ctx.fillStyle = '#3a221a';
    ctx.beginPath();
    ctx.moveTo(-9, -4.6); ctx.lineTo(-2, -5.6); ctx.lineTo(-2, 5.6); ctx.lineTo(-9, 4.6); ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = 'rgba(20,14,10,0.8)';
    ctx.lineWidth = 1.1;
    ctx.stroke();
    ctx.restore();
    ctx.fillStyle = '#2f1e18';
    ctx.beginPath();
    ctx.arc(ax, ay, 5.8, 0, TAU);
    ctx.fill();
    ctx.strokeStyle = '#ffcf9a';
    ctx.lineWidth = 1.7;
    ctx.stroke();
    ctx.fillStyle = 'rgba(255,226,190,0.85)';
    ctx.beginPath();
    ctx.arc(ax - 1.6, ay - 1.8, 1.7, 0, TAU);
    ctx.fill();
    ctx.restore();
  },

  _drawParticles(ctx, at, ground) {
    const parts = this.parts;
    for (let i = 0; i < parts.length; i++) {
      const p = parts[i];
      if (!!p.ground !== !!ground) continue;
      this._drawParticle(ctx, p, at);
    }
  },

  _drawParticle(ctx, p, at) {
    const k = clamp(p.age / p.life, 0, 1);
    const inv = 1 - k;
    switch (p.kind) {
      case 'smoke': {
        const sc = p.size * (1 + (p.grow ?? 1.5) * easeOut(k));
        const fade = k > 0.5 ? Math.pow(1 - (k - 0.5) / 0.5, 1.3) : 1;
        const alpha = (p.alpha ?? 0.5) * Math.min(1, p.age / 0.07) * fade;
        if (alpha <= 0.004) break;
        const spr = this._sprite[p.sprite || 'smokeGrey'];
        if (!spr) break;
        ctx.globalAlpha = clamp(alpha, 0, 1);
        ctx.drawImage(spr, p.x - sc, p.y - sc * 0.94, sc * 2, sc * 1.88);
        ctx.globalAlpha = 1;
        break;
      }
      case 'fire': {
        const sc = p.size * (1 + (p.grow ?? 1.4) * easeOut(k));
        const alpha = (p.alpha ?? 0.9) * Math.pow(1 - k, 1.25) * Math.min(1, p.age / 0.03);
        const spr = this._sprite[p.sprite || 'fire'];
        if (!spr || alpha <= 0.004) break;
        ctx.globalAlpha = clamp(alpha, 0, 1);
        ctx.drawImage(spr, p.x - sc, p.y - sc, sc * 2, sc * 2);
        ctx.globalAlpha = 1;
        break;
      }
      case 'glow': {
        const sc = p.size * (0.72 + 0.55 * easeOut(k));
        const alpha = (p.alpha ?? 0.9) * Math.pow(1 - k, 1.5);
        const spr = this._sprite[p.sprite || 'glowWarm'];
        if (!spr || alpha <= 0.004) break;
        ctx.globalAlpha = clamp(alpha, 0, 1);
        ctx.drawImage(spr, p.x - sc, p.y - sc, sc * 2, sc * 2);
        ctx.globalAlpha = 1;
        break;
      }
      case 'spark': {
        const a = Math.pow(1 - k, 0.7);
        if (a <= 0.01) break;
        ctx.globalAlpha = clamp(a, 0, 1);
        const col = p.color || '#ffd27a';
        ctx.strokeStyle = col;
        ctx.lineWidth = Math.max(0.7, p.size * (0.4 + 0.6 * inv));
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(p.x, p.y);
        ctx.lineTo(p.x - p.vx * 0.028, p.y - p.vy * 0.028);
        ctx.stroke();
        if (p.size > 1.7) {
          ctx.fillStyle = '#fff4d8';
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.size * 0.42, 0, TAU);
          ctx.fill();
        }
        ctx.globalAlpha = 1;
        break;
      }
      case 'debris': {
        const a = k > 0.85 ? (1 - k) / 0.15 : 1;
        ctx.save();
        ctx.globalAlpha = clamp(a, 0, 1);
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rot || 0);
        ctx.fillStyle = p.color || '#3a3228';
        ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h);
        ctx.fillStyle = 'rgba(255,246,222,0.24)';
        ctx.fillRect(-p.w / 2, -p.h / 2, p.w, Math.max(0.6, p.h * 0.28));
        ctx.strokeStyle = 'rgba(14,12,9,0.6)';
        ctx.lineWidth = 0.8;
        ctx.strokeRect(-p.w / 2, -p.h / 2, p.w, p.h);
        ctx.restore();
        break;
      }
      case 'casing': {
        const a = k > 0.8 ? (1 - k) / 0.2 : 1;
        ctx.save();
        ctx.globalAlpha = clamp(a, 0, 1);
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rot || 0);
        const sz = p.size || 3;
        ctx.fillStyle = '#c79b4d';
        rr(ctx, -sz, -sz * 0.34, sz * 2, sz * 0.68, sz * 0.28);
        ctx.fill();
        ctx.fillStyle = 'rgba(255,240,200,0.6)';
        ctx.fillRect(-sz * 0.6, -sz * 0.22, sz, sz * 0.18);
        ctx.strokeStyle = 'rgba(40,28,12,0.6)';
        ctx.lineWidth = 0.7;
        rr(ctx, -sz, -sz * 0.34, sz * 2, sz * 0.68, sz * 0.28);
        ctx.stroke();
        ctx.restore();
        break;
      }
      case 'ring': {
        const e = p.ease === 'out' ? easeOut(k) : k;
        const r = lerp(p.r0, p.r1, e);
        const a = (p.alpha ?? 1) * Math.pow(1 - k, p.power ?? 1.4);
        if (a <= 0.006) break;
        ctx.globalAlpha = clamp(a, 0, 1);
        ctx.strokeStyle = p.color;
        ctx.lineWidth = Math.max(0.6, p.width * (1 - k * 0.72));
        ctx.beginPath();
        ctx.arc(p.x, p.y, Math.max(0.5, r), 0, TAU);
        ctx.stroke();
        ctx.globalAlpha = 1;
        break;
      }
      case 'muzzle': {
        const a = Math.pow(1 - k, 1.5);
        const s = p.size;
        if (a <= 0.01) break;
        const warm = p.team === 'player';
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.angle);
        ctx.globalAlpha = clamp(a, 0, 1);
        const grd = ctx.createLinearGradient(0, 0, s * 2.2, 0);
        grd.addColorStop(0, warm ? 'rgba(255,248,220,0.98)' : 'rgba(255,224,190,0.98)');
        grd.addColorStop(0.5, warm ? 'rgba(255,196,96,0.9)' : 'rgba(255,120,72,0.9)');
        grd.addColorStop(1, 'rgba(255,110,50,0)');
        ctx.fillStyle = grd;
        ctx.beginPath();
        ctx.moveTo(0, -s * 0.34);
        ctx.lineTo(s * 1.0, -s * 0.16);
        ctx.lineTo(s * 2.25, 0);
        ctx.lineTo(s * 1.0, s * 0.16);
        ctx.lineTo(0, s * 0.34);
        ctx.lineTo(s * 0.42, 0);
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = warm ? 'rgba(255,236,180,0.9)' : 'rgba(255,160,110,0.9)';
        ctx.lineWidth = Math.max(1.2, s * 0.09);
        ctx.beginPath();
        ctx.moveTo(s * 0.2, -s * 0.5); ctx.lineTo(s * 0.9, -s * 0.24);
        ctx.moveTo(s * 0.2, s * 0.5); ctx.lineTo(s * 0.9, s * 0.24);
        ctx.stroke();
        ctx.fillStyle = 'rgba(255,250,235,0.98)';
        ctx.beginPath();
        ctx.ellipse(s * 0.2, 0, s * 0.42, s * 0.26, 0, 0, TAU);
        ctx.fill();
        ctx.restore();
        ctx.globalAlpha = 1;
        break;
      }
      default:
        break;
    }
  },

  _drawAmbient(ctx, at) {
    if (this.quality !== 'high') return;
    for (let i = 0; i < 22; i++) {
      const h = hashStr('mote' + i);
      const sx = ((h % 1000) / 1000) * W;
      const sy = (((h >>> 10) % 997) / 997) * H;
      const speed = 3 + (h % 7);
      const x = (((sx + at * speed * (i % 2 ? 1 : 0.6) + Math.sin(at * 0.13 + i) * 36) % W) + W) % W;
      const y = (((sy - at * (1.4 + (h % 3)) + Math.cos(at * 0.11 + i * 1.6) * 26) % H) + H) % H;
      const tw = 0.5 + 0.5 * Math.sin(at * 0.9 + i * 2.1);
      const r = 1 + ((h >>> 5) % 10) / 9;
      ctx.globalAlpha = (0.1 + tw * 0.22) * 0.7;
      ctx.fillStyle = i % 3 === 0 ? 'rgba(58,48,32,0.85)' : 'rgba(255,250,236,0.95)';
      ctx.beginPath();
      ctx.arc(x, y, r, 0, TAU);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  },

  /* ─────────── экранный проход: маркеры, подписи, виньетки ─────────── */

  _screenPos(wx, wy) {
    return {
      x: (wx - this.cam.x) * this.zoom + this._w / 2 + this.shakeX,
      y: (wy - this.cam.y) * this.zoom + this._h / 2 + this.shakeY
    };
  },

  _onScreen(pos, m = 24) {
    return pos.x > -m && pos.x < this._w + m && pos.y > -m && pos.y < this._h + m;
  },

  _spacedWidth(ctx, text, spacing = 0) {
    let w = 0;
    for (const ch of text) w += ctx.measureText(ch).width + spacing;
    return Math.max(0, w - spacing);
  },

  _drawScreen(ctx, game, at) {
    const Wc = this._w, Hc = this._h;
    if (this._gamePhase === 'gameover') {
      ctx.fillStyle = 'rgba(15,16,12,0.42)';
      ctx.fillRect(0, 0, Wc, Hc);
    }
    this._drawLabels(ctx, game, at);
    this._drawFloatingTexts(ctx, at);
    this._drawOffscreen(ctx, game, at);
    this._overlayFx(ctx, game, at);
  },

  _drawLabels(ctx, game, at) {
    const Wc = this._w, Hc = this._h, zoom = this.zoom, vs = this._vs;

    // подписи очереди спавна
    for (let i = 0; i < this.pending.length; i++) {
      const sp = this.pending[i];
      if (!sp) continue;
      const pos = this._screenPos(num(sp.x, W / 2), num(sp.y, H / 2));
      if (!this._onScreen(pos, 40)) continue;
      const boss = !!sp.boss || sp.type === 'goliath';
      const delay = Math.max(0, num(sp.delay, 0));
      const defE = ENEMIES[sp.type] || {};
      const title = boss ? 'БОСС · ГОЛИАФ' : `ВЫХОД · ${defE.name || 'ЦЕЛЬ'}`;
      const count = `${delay.toFixed(1)} с`;
      const ringR = (boss ? 58 : 40) * zoom;
      const above = pos.y > Hc * 0.5;
      let ly = pos.y + (above ? -(ringR + 30) : (ringR + 30));
      ctx.save();
      ctx.textBaseline = 'middle';
      if (boss) {
        ctx.font = `600 11px ${F_DISPLAY}`;
        const w1 = this._spacedWidth(ctx, title, 2.2);
        ctx.font = `600 10px ${F_MONO}`;
        const w2 = this._spacedWidth(ctx, count, 1.4);
        const bw = Math.max(w1, w2) + 24, bh = 36;
        const bx = clamp(pos.x - bw / 2, 8, Wc - bw - 8);
        const by = clamp(ly - bh / 2, 8, Hc - bh - 8);
        rr(ctx, bx + 2, by + 3, bw, bh, 3);
        ctx.fillStyle = 'rgba(8,8,6,0.32)';
        ctx.fill();
        rr(ctx, bx, by, bw, bh, 3);
        ctx.fillStyle = 'rgba(146,36,24,0.95)';
        ctx.fill();
        ctx.strokeStyle = 'rgba(255,222,192,0.52)';
        ctx.lineWidth = 1.2;
        ctx.stroke();
        ctx.fillStyle = '#ffeed8';
        ctx.font = `600 11px ${F_DISPLAY}`;
        spacedText(ctx, title, bx + bw / 2, by + 12.5, 2.2, 'center');
        ctx.font = `600 10px ${F_MONO}`;
        ctx.fillStyle = '#ffc89a';
        spacedText(ctx, count, bx + bw / 2, by + 26, 1.4, 'center');
      } else {
        ctx.font = `600 10px ${F_DISPLAY}`;
        const w1 = this._spacedWidth(ctx, title, 1.5);
        ctx.font = `600 9.5px ${F_MONO}`;
        const w2 = this._spacedWidth(ctx, count, 1.1);
        const bw = Math.max(w1, w2) + 28, bh = 31;
        const bx = clamp(pos.x - bw / 2, 8, Wc - bw - 8);
        const by = clamp(ly - bh / 2, 8, Hc - bh - 8);
        rr(ctx, bx, by, bw, bh, 3);
        ctx.fillStyle = 'rgba(237,229,211,0.92)';
        ctx.fill();
        ctx.strokeStyle = 'rgba(150,48,32,0.8)';
        ctx.lineWidth = 1.2;
        ctx.stroke();
        ctx.fillStyle = '#a2321f';
        ctx.fillRect(bx, by, 3.4, bh);
        ctx.textAlign = 'left';
        ctx.fillStyle = '#52241a';
        ctx.font = `600 10px ${F_DISPLAY}`;
        spacedText(ctx, title, bx + 11, by + 10.5, 1.5, 'left');
        ctx.fillStyle = '#a2321f';
        ctx.font = `600 9.5px ${F_MONO}`;
        spacedText(ctx, count, bx + 11, by + 22, 1.1, 'left');
      }
      ctx.restore();
    }

    // враги: маркеры/HP, плита босса
    for (let i = 0; i < this.enemies.length; i++) {
      const e = this.enemies[i];
      if (!e) continue;
      const pos = this._screenPos(num(e.x, W / 2), num(e.y, H / 2));
      if (!this._onScreen(pos, 34)) continue;
      const spec = SPECS[e.type] || SPECS.scout;
      if (spec.boss) this._drawBossPlate(ctx, e, pos, at);
      else this._drawEnemyTag(ctx, e, pos, spec, at);
    }

    // подписи бонусов
    for (let i = 0; i < this.pickups.length; i++) {
      const pk = this.pickups[i];
      if (!pk) continue;
      const pos = this._screenPos(num(pk.x, W / 2), num(pk.y, H / 2));
      if (!this._onScreen(pos, 24)) continue;
      const rage = pk.type === 'rage';
      const txt = rage ? 'ЯРОСТЬ' : 'РЕМОНТ';
      const ly = pos.y + 32 + 12 * zoom;
      ctx.save();
      ctx.font = `600 8.5px ${F_DISPLAY}`;
      ctx.textBaseline = 'middle';
      const w = this._spacedWidth(ctx, txt, 1.8);
      rr(ctx, pos.x - w / 2 - 6, ly - 8, w + 12, 15.5, 2);
      ctx.fillStyle = 'rgba(236,228,210,0.86)';
      ctx.fill();
      ctx.fillStyle = rage ? '#b8441c' : '#3f6429';
      spacedText(ctx, txt, pos.x, ly + 0.5, 1.8, 'center');
      ctx.restore();
    }

    // таймеры миномётных мин
    for (let i = 0; i < this.shells.length; i++) {
      const s = this.shells[i];
      if (!s || s.kind !== 'mortar' || num(s.t, 0) >= 0.999) continue;
      const R = clamp(num(s.splash, 128), 40, 170);
      const pos = this._screenPos(num(s.targetX, num(s.x, W / 2)), num(s.targetY, num(s.y, H / 2)));
      if (!this._onScreen(pos, 20)) continue;
      const remain = Math.max(0, (1 - clamp(num(s.t, 0), 0, 1)) * num(s.flightTime, 1.45));
      const txt = `T−${remain.toFixed(1)}`;
      const ly = pos.y - R * zoom - 12;
      if (ly < 10 || ly > Hc - 10) continue;
      ctx.save();
      ctx.font = `600 10px ${F_MONO}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.lineJoin = 'round';
      ctx.lineWidth = 3.2;
      ctx.strokeStyle = 'rgba(236,228,210,0.9)';
      ctx.strokeText(txt, pos.x, ly);
      ctx.fillStyle = '#a5301e';
      ctx.fillText(txt, pos.x, ly);
      ctx.restore();
    }

    // подпись дымовой завесы
    for (let i = 0; i < this.smokes.length; i++) {
      const sm = this.smokes[i];
      if (!sm) continue;
      const R = clamp(num(sm.radius, 170), 40, 280);
      const pos = this._screenPos(num(sm.x, W / 2), num(sm.y - R * 0.97, H / 2));
      if (!this._onScreen(pos, 20) || pos.y < 46) continue;
      if (num(sm.life, 1) < 0.7) continue;
      ctx.save();
      ctx.font = `600 8.5px ${F_MONO}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.lineWidth = 3;
      ctx.lineJoin = 'round';
      ctx.strokeStyle = 'rgba(232,224,206,0.8)';
      ctx.strokeText('ДЫМ · ЗАВЕСА', pos.x, pos.y - 6);
      ctx.fillStyle = 'rgba(64,60,48,0.86)';
      ctx.fillText('ДЫМ · ЗАВЕСА', pos.x, pos.y - 6);
      ctx.restore();
    }
  },

  _drawEnemyTag(ctx, e, pos, spec, at) {
    const zoom = this.zoom, vs = this._vs;
    const x = pos.x;
    const hpFrac = clamp(num(e.hp, 1) / Math.max(1, num(e.maxHp, 1)), 0, 1);
    const top = pos.y - spec.hullL * 0.5 * vs * zoom - 7;
    const barW = this._w < 520 ? 28 : 32;
    const flash = clamp(num(e.hitFlash, 0), 0, 1);
    const showBar = hpFrac < 0.999 || flash > 0.05;
    const showTag = zoom >= 0.6 && this.quality !== 'low' && this._w >= 560;
    const pulse = 0.5 + 0.5 * Math.sin(at * 4.6 + (hashStr(String(e.id)) % 10));
    const ty = top - 3;
    ctx.save();
    // красный маркер-шеврон
    ctx.lineJoin = 'round';
    ctx.strokeStyle = 'rgba(255,242,218,0.9)';
    ctx.lineWidth = 2.8;
    ctx.beginPath();
    ctx.moveTo(x, ty + 2.4);
    ctx.lineTo(x - 4.4, ty - 4.8);
    ctx.lineTo(x + 4.4, ty - 4.8);
    ctx.closePath();
    ctx.stroke();
    ctx.fillStyle = `rgba(208,62,40,${0.82 + pulse * 0.18})`;
    ctx.fill();
    // название типа
    if (showTag) {
      const name = (e.def && e.def.name) || (ENEMIES[e.type] && ENEMIES[e.type].name) || '';
      if (name && x > 44 && x < this._w - 44) {
        ctx.font = `600 9px ${F_DISPLAY}`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'alphabetic';
        ctx.lineJoin = 'round';
        const yy = clamp(ty - 9, 11, this._h - 20);
        if (yy > 12) {
          ctx.lineWidth = 3;
          ctx.strokeStyle = 'rgba(236,228,210,0.86)';
          ctx.strokeText(name, x, yy);
          ctx.fillStyle = 'rgba(48,42,32,0.9)';
          ctx.fillText(name, x, yy);
        }
      }
    }
    // HP-полоса
    if (showBar) {
      const bx = x - barW / 2, by = ty + 6.5;
      rr(ctx, bx - 1.2, by - 1.2, barW + 2.4, 6.4, 1.6);
      ctx.fillStyle = 'rgba(24,24,18,0.84)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(244,236,216,0.36)';
      ctx.lineWidth = 0.8;
      ctx.stroke();
      const fillW = Math.max(1.5, (barW - 1.6) * hpFrac);
      const gr = ctx.createLinearGradient(bx, 0, bx + barW, 0);
      if (hpFrac < 0.35) { gr.addColorStop(0, '#dc4c2e'); gr.addColorStop(1, '#f2793a'); }
      else { gr.addColorStop(0, '#ef6a32'); gr.addColorStop(1, '#ffc257'); }
      ctx.fillStyle = gr;
      rr(ctx, bx + 0.8, by + 0.8, fillW, 2.6, 0.8);
      ctx.fill();
      if (flash > 0.05) {
        ctx.fillStyle = `rgba(255,244,214,${clamp(flash * 0.75, 0, 1)})`;
        rr(ctx, bx + 0.8, by + 0.8, fillW, 2.6, 0.8);
        ctx.fill();
      }
    }
    ctx.restore();
  },

  _drawBossPlate(ctx, e, pos, at) {
    const spec = SPECS.goliath;
    const vs = this._vs, zoom = this.zoom;
    const Wc = this._w, Hc = this._h;
    const mobile = Wc < 620;
    const w = mobile ? 136 : 172, h = 43;
    const cx = clamp(pos.x, w / 2 + 9, Wc - w / 2 - 9);
    let top = pos.y - spec.hullL * 0.5 * vs * zoom - 54;
    top = Math.max(8, top);
    const hpFrac = clamp(num(e.hp, 1) / Math.max(1, num(e.maxHp, 1)), 0, 1);
    const charging = num(e.radialCharge, 0) > 0.001;
    const phaseTxt = e.enraged ? 'ЯРОСТЬ' : e.phase3 ? 'ФАЗА III' : e.phase2 ? 'ФАЗА II' : 'ФАЗА I';
    const pulse = 0.5 + 0.5 * Math.sin(at * 5.4);
    ctx.save();
    // тень плиты
    rr(ctx, cx - w / 2 + 3, top + 4, w, h, 3);
    ctx.fillStyle = 'rgba(8,8,6,0.34)';
    ctx.fill();
    // плита
    rr(ctx, cx - w / 2, top, w, h, 3);
    ctx.fillStyle = 'rgba(22,23,19,0.94)';
    ctx.fill();
    ctx.strokeStyle = charging ? `rgba(255,126,74,${0.62 + pulse * 0.35})` : 'rgba(238,226,202,0.32)';
    ctx.lineWidth = 1.4;
    ctx.stroke();
    // красный кант
    ctx.fillStyle = '#e24c30';
    ctx.fillRect(cx - w / 2, top + 3.4, 3.2, h - 6.8);
    // заголовок
    ctx.textBaseline = 'middle';
    ctx.font = `700 12px ${F_DISPLAY}`;
    ctx.fillStyle = '#f2ead6';
    spacedText(ctx, 'ГОЛИАФ', cx - w / 2 + 12, top + 13, 2.2, 'left');
    let status = phaseTxt, statusCol = e.enraged ? '#ff9866' : '#ffb07a';
    if (charging) {
      status = `ЗАРЯД ${Math.max(0, num(e.radialCharge, 0)).toFixed(1)}`;
      statusCol = pulse > 0.4 ? '#ffdca8' : '#ff8a54';
    }
    ctx.font = `600 8.5px ${F_MONO}`;
    ctx.textAlign = 'right';
    ctx.fillStyle = statusCol;
    ctx.fillText(status, cx + w / 2 - 10, top + 13, w * 0.52);
    ctx.textAlign = 'left';
    // HP-полоса сегментами
    const bx = cx - w / 2 + 12, by = top + 24, bw = w - 24, bh = 8;
    rr(ctx, bx - 1.2, by - 1.2, bw + 2.4, bh + 2.4, 1.6);
    ctx.fillStyle = 'rgba(236,228,210,0.14)';
    ctx.fill();
    const segs = 16, gap = 1.6, segW = (bw - gap * (segs - 1)) / segs;
    for (let i = 0; i < segs; i++) {
      const fillK = clamp((hpFrac - i / segs) * segs, 0, 1);
      if (fillK <= 0) continue;
      const sx = bx + i * (segW + gap);
      ctx.fillStyle = hpFrac < 0.3 ? '#ff6a42' : '#f0582f';
      rr(ctx, sx, by, Math.max(0.6, segW * fillK), bh, 0.9);
      ctx.fill();
      ctx.fillStyle = 'rgba(255,220,180,0.26)';
      ctx.fillRect(sx, by, Math.max(0.6, segW * fillK), 1.4);
    }
    // микро-метки
    ctx.font = `600 7.5px ${F_MONO}`;
    ctx.fillStyle = 'rgba(236,228,210,0.5)';
    ctx.fillText(`HP ${Math.max(0, Math.round(num(e.hp, 0)))}`, bx, top + 37);
    ctx.textAlign = 'right';
    ctx.fillText('ЦЕЛЬ · ПРИОРИТЕТ 01', cx + w / 2 - 9, top + 37);
    ctx.textAlign = 'left';
    // указатель на босса
    const tx = clamp(pos.x, cx - w / 2 + 14, cx + w / 2 - 14);
    ctx.fillStyle = 'rgba(22,23,19,0.94)';
    ctx.beginPath();
    ctx.moveTo(tx - 5, top + h);
    ctx.lineTo(tx + 5, top + h);
    ctx.lineTo(tx, top + h + 6);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  },

  _drawFloatingTexts(ctx, at) {
    for (let i = 0; i < this.texts.length; i++) {
      const t = this.texts[i];
      const k = clamp(t.age / t.life, 0, 1);
      const pos = this._screenPos(t.x, t.y);
      const px = clamp(pos.x, 46, this._w - 46);
      const yy = clamp(pos.y - (t.rise ?? 24) * easeOut(k), 22, this._h - 22);
      const alpha = t.age < 0.08 ? t.age / 0.08 : k > 0.68 ? Math.max(0, 1 - (k - 0.68) / 0.32) : 1;
      ctx.save();
      ctx.globalAlpha = clamp(alpha * (t.alpha ?? 1), 0, 1);
      ctx.font = `${t.weight || 600} ${t.size || 12}px ${t.font || F_DISPLAY}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.lineJoin = 'round';
      ctx.lineWidth = t.dark ? 3.2 : 3.8;
      spacedDraw(ctx, t.text, px, yy, t.spacing ?? 1.2, 'center', t.dark ? 'rgba(238,231,212,0.9)' : 'rgba(22,20,15,0.74)', t.dark ? 3.2 : 3.8, t.color || '#fff2d8');
      ctx.restore();
    }
  },

  _drawOffscreen(ctx, game, at) {
    if (this._gamePhase === 'gameover') return;
    const Wc = this._w, Hc = this._h;
    for (let i = 0; i < this.enemies.length; i++) {
      const e = this.enemies[i];
      if (!e) continue;
      const pos = this._screenPos(num(e.x, W / 2), num(e.y, H / 2));
      if (pos.x >= 10 && pos.x <= Wc - 10 && pos.y >= 10 && pos.y <= Hc - 10) continue;
      const dx = pos.x - Wc / 2, dy = pos.y - Hc / 2;
      const halfW = Wc / 2 - 24, halfH = Hc / 2 - (dy < 0 ? 76 : 30);
      const t = Math.min(halfW / Math.max(1e-3, Math.abs(dx)), halfH / Math.max(1e-3, Math.abs(dy)));
      const ex = Wc / 2 + dx * t, ey = Hc / 2 + dy * t;
      const ang = Math.atan2(dy, dx);
      const spec = SPECS[e.type] || SPECS.scout;
      const boss = !!spec.boss;
      const pulse = 0.5 + 0.5 * Math.sin(at * 5 + (hashStr(String(e.id)) % 10));
      const s = (boss ? 11.5 : 8.5) * (0.9 + pulse * 0.2);
      ctx.save();
      ctx.translate(ex, ey);
      ctx.rotate(ang);
      ctx.beginPath();
      ctx.moveTo(s, 0);
      ctx.lineTo(-s * 0.72, -s * 0.82);
      ctx.lineTo(-s * 0.3, 0);
      ctx.lineTo(-s * 0.72, s * 0.82);
      ctx.closePath();
      ctx.lineJoin = 'round';
      ctx.strokeStyle = 'rgba(255,243,222,0.94)';
      ctx.lineWidth = boss ? 5.2 : 4.2;
      ctx.stroke();
      ctx.fillStyle = boss ? '#ff5b30' : '#d9452f';
      ctx.fill();
      ctx.strokeStyle = 'rgba(50,22,14,0.72)';
      ctx.lineWidth = 1.2;
      ctx.stroke();
      ctx.restore();
      if (boss) {
        ctx.save();
        ctx.font = `700 10px ${F_DISPLAY}`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        const lx = clamp(ex, 44, Wc - 44);
        const ly = clamp(ey + (ey > Hc / 2 ? -24 : 24), 16, Hc - 16);
        ctx.lineJoin = 'round';
        ctx.lineWidth = 3.6;
        ctx.strokeStyle = 'rgba(20,20,16,0.86)';
        ctx.strokeText('ГОЛИАФ', lx, ly);
        ctx.fillStyle = '#ffb489';
        ctx.fillText('ГОЛИАФ', lx, ly);
        ctx.restore();
      }
    }
  },

  _overlayFx(ctx, game, at) {
    const Wc = this._w, Hc = this._h;
    const p = this.player;
    // базовая виньетка
    if (this._vigGrad) {
      ctx.fillStyle = this._vigGrad;
      ctx.fillRect(0, 0, Wc, Hc);
    }
    // тревога (босс-волна / смена фазы)
    if (this._alertFlash > 0.01 && this._alertGrad) {
      ctx.save();
      ctx.globalAlpha = clamp(this._alertFlash, 0, 1) * (this.reduced ? 0.35 : 1);
      ctx.fillStyle = this._alertGrad;
      ctx.fillRect(0, 0, Wc, Hc);
      ctx.restore();
    }
    // урон и низкое здоровье
    let dmg = clamp(this._damageFlash, 0, 1);
    if (p && p.alive !== false && this._gamePhase === 'playing') {
      const hpk = num(p.hp, 1) / Math.max(1, num(p.maxHp, 1));
      if (hpk < 0.3) dmg = Math.max(dmg, (0.26 + 0.12 * Math.sin(at * 4.2)) * (1 - hpk / 0.3));
    }
    if (dmg > 0.01 && this._dmgGrad) {
      ctx.save();
      ctx.globalAlpha = clamp(dmg * (this.reduced ? 0.42 : 0.9), 0, 1);
      ctx.fillStyle = this._dmgGrad;
      ctx.fillRect(0, 0, Wc, Hc);
      ctx.restore();
    }
    // зерно (лёгкая плёночная текстура поверх всего)
    if (this._grainTile) {
      if (!this._grainPattern) this._grainPattern = ctx.createPattern(this._grainTile, 'repeat');
      if (this._grainPattern) {
        ctx.save();
        ctx.globalAlpha = 0.5;
        ctx.globalCompositeOperation = 'overlay';
        ctx.fillStyle = this._grainPattern;
        ctx.fillRect(0, 0, Wc, Hc);
        ctx.restore();
      }
    }
    // белая вспышка
    if (this._whiteFlash > 0.01) {
      ctx.save();
      ctx.globalAlpha = clamp(this._whiteFlash * (this.reduced ? 0.22 : 0.5), 0, 1);
      ctx.fillStyle = '#fff4dc';
      ctx.fillRect(0, 0, Wc, Hc);
      ctx.restore();
    }
  }

});


export default Render2D;
