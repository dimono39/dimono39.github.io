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
    return { x: num(v && v.x, 0), y: -num(v && v.y, 0) };
  }

  /** 2D-камера не вращается: no-op. */
  orbit() { /* no-op для 2D */ }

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
    this._vs = clamp(0.96 / this.zoom, 1, 1.62);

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
    const px = p ? num(p.x, W / 2) : W / 2;
    const py = p ? num(p.y, H / 2) : H / 2;
    this._look.x = 0;
    this._look.y = 0;
    this.cam.x = px;
    this.cam.y = py;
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
      g.fillText(letters[i], x, H - 62);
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
    // и на нижнем
    spacedText(g, 'СЕТКА 100 М · МАСШТАБ 1:2500 · СЕВЕР — ВВЕРХ', W / 2, H - 50, 2.0, 'center');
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
    topo('СТАРЫЙ ТРАКТ', 760, 1626, 0.02, 15, 4, 0.34);

    // круглая печать «ШТАБ»
    g.save();
    g.translate(1726, 1600);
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

    // титульный блок (юго-запад, виден в стартовом кадре)
    g.save();
    g.translate(452, 1642);
    g.strokeStyle = ink(0.7);
    g.lineWidth = 2.2;
    g.beginPath();
    g.moveTo(0, 0); g.lineTo(540, 0);
    g.stroke();
    g.lineWidth = 1;
    g.beginPath();
    g.moveTo(0, 3.4); g.lineTo(540, 3.4);
    g.stroke();
    g.textAlign = 'left';
    g.textBaseline = 'alphabetic';
    g.font = `600 13px ${F_MONO}`;
    g.fillStyle = ink(0.76);
    spacedText(g, 'ШТАБ · ОПЕРАТИВНАЯ КАРТА', 0, 24, 2.6, 'left');
    g.textAlign = 'right';
    spacedText(g, 'ЛИСТ 02 / 08', 540, 24, 2.0, 'right');
    g.font = `600 12px ${F_MONO}`;
    g.fillStyle = ink(0.6);
    spacedText(g, 'СЕКТОР ЮГ · ЭКЗ. 02', 540, 42, 1.6, 'right');
    g.textAlign = 'left';
    g.font = `600 47px ${F_DISPLAY}`;
    g.fillStyle = 'rgba(34,36,29,0.87)';
    spacedText(g, 'ПЕРЕКРЁСТОК-7', -1, 82, 1.4, 'left');
    g.font = `500 12px ${F_MONO}`;
    g.fillStyle = ink(0.66);
    spacedText(g, 'ОПОРНЫЙ ПУНКТ · ВЫСОТА 214 · СЕТКА 100 М', 0, 104, 1.5, 'left');
    // масштабная линейка
    g.translate(0, 116);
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

export default Render2D;
