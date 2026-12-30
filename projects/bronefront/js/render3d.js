/*
 * БРОНЕФРОНТ — 3D-рендерер «ПОЛИГОН».
 *
 * Полноценная Three.js-диорама золотого часа: низкое солнце, длинные тени, пыль,
 * процедурная земля, командные пункты, контейнеры, баки и детальные процедурные танки.
 * Никаких внешних ассетов: только геометрия, canvas-текстуры и локальный three.js.
 *
 * Интерфейс (см. CONTRACT.md, раздел 5):
 *   view.resize(w, h, dpr); view.render(game, dt, frame); view.handleEvent(event);
 *   view.screenToWorld(sx, sy, game); view.mapMove({x, y}); view.orbit(dt, axis);
 *   view.setQuality('low'|'medium'|'high'); view.destroy();
 *
 * Рендерер не мутирует `game`, не запускает собственный RAF и не вешает слушателей на window.
 */
import * as THREE from '../vendor/three.module.min.js';
import {
  ARENA,
  OBSTACLES,
  OBSTACLE_TYPES,
  TANKS,
  ENEMIES,
  GATES,
  COLORS
} from './content.js';

// ============================================================================================
// 0. Математика и мелкие утилиты
// ============================================================================================

const TAU = Math.PI * 2;
const HALF_PI = Math.PI / 2;
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const lerp = (a, b, t) => a + (b - a) * t;
const damp = (cur, target, lambda, dt) => cur + (target - cur) * (1 - Math.exp(-lambda * dt));
const smooth = (a, b, x) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
const easeOutCubic = (t) => 1 - Math.pow(1 - clamp(t, 0, 1), 3);
const easeOutQuad = (t) => 1 - (1 - clamp(t, 0, 1)) * (1 - clamp(t, 0, 1));
const dist2 = (ax, az, bx, bz) => {
  const dx = ax - bx;
  const dz = az - bz;
  return dx * dx + dz * dz;
};
const finite = (v, fallback = 0) => (Number.isFinite(v) ? v : fallback);
const rgbCss = (hex) => '#' + hex.toString(16).padStart(6, '0');

/** Детерминированный PRNG — чтобы разметка, реквизит и частицы были стабильными. */
function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ============================================================================================
// 1. Слияние геометрии: один меш на материал вместо сотен draw-call'ов
// ============================================================================================

const _tmpColor = new THREE.Color(0xffffff);
const _e = new THREE.Euler();
const _q = new THREE.Quaternion();
const _p = new THREE.Vector3();
const _s = new THREE.Vector3();

/**
 * Собирает множество примитивов в один BufferGeometry на каждый материал.
 * Все материалы, используемые здесь, должны иметь `vertexColors: true`.
 */
class GeoBuilder {
  constructor() {
    this.buckets = new Map();
    this.parts = 0;
    this.xfStack = [];
  }

  /** Локальная система координат для сборки пропов: (x, z) — позиция, rotY — поворот вокруг Y. */
  push(x, z, rotY = 0) {
    const m = new THREE.Matrix4().makeRotationY(rotY);
    m.setPosition(x, 0, z);
    if (this.xfStack.length) m.premultiply(this.xfStack[this.xfStack.length - 1]);
    this.xfStack.push(m);
    return this;
  }

  pop() {
    this.xfStack.pop();
    return this;
  }

  add(geo, mat, opts = {}) {
    if (!geo || !mat) return this;
    const { pos = [0, 0, 0], rot = [0, 0, 0], scale = 1, tint = null } = opts;
    let g = geo.index ? geo.toNonIndexed() : geo.clone();
    const sx = Array.isArray(scale) ? scale[0] : scale;
    const sy = Array.isArray(scale) ? scale[1] : scale;
    const sz = Array.isArray(scale) ? scale[2] : scale;
    _e.set(rot[0] || 0, rot[1] || 0, rot[2] || 0, 'XYZ');
    _q.setFromEuler(_e);
    _p.set(pos[0], pos[1], pos[2]);
    _s.set(sx, sy, sz);
    const matrix = new THREE.Matrix4().compose(_p, _q, _s);
    if (this.xfStack.length) matrix.premultiply(this.xfStack[this.xfStack.length - 1]);
    g.applyMatrix4(matrix);
    if (!g.attributes.normal) g.computeVertexNormals();
    const p = g.attributes.position.array;
    const n = g.attributes.normal.array;
    const uv = g.attributes.uv ? g.attributes.uv.array : null;
    const count = p.length / 3;
    const col = new Float32Array(count * 3);
    if (tint !== null) _tmpColor.set(tint);
    else _tmpColor.setRGB(1, 1, 1);
    for (let i = 0; i < count; i++) {
      col[i * 3] = _tmpColor.r;
      col[i * 3 + 1] = _tmpColor.g;
      col[i * 3 + 2] = _tmpColor.b;
    }
    let bucket = this.buckets.get(mat);
    if (!bucket) {
      bucket = { pos: [], norm: [], uv: [], col: [] };
      this.buckets.set(mat, bucket);
    }
    for (let i = 0; i < p.length; i++) bucket.pos.push(p[i]);
    for (let i = 0; i < n.length; i++) bucket.norm.push(n[i]);
    if (uv) for (let i = 0; i < uv.length; i++) bucket.uv.push(uv[i]);
    else for (let i = 0; i < count * 2; i++) bucket.uv.push(0);
    for (let i = 0; i < col.length; i++) bucket.col.push(col[i]);
    this.parts++;
    return this;
  }

  /** Коробка; (x, y, z) — центр. */
  box(w, h, d, mat, x, y, z, opts = {}) {
    return this.add(new THREE.BoxGeometry(w, h, d), mat, { ...opts, pos: [x, y, z] });
  }

  /** Усечённая пирамида: низ y=0, верх y=h; длина по X, ширина по Z. */
  frustum(lenB, widB, lenT, widT, h, mat, x, y, z, opts = {}) {
    return this.add(frustumGeo(lenB, widB, lenT, widT, h), mat, { ...opts, pos: [x, y, z] });
  }

  /** Цилиндр; (x, y, z) — центр. */
  cyl(rTop, rBot, h, seg, mat, x, y, z, opts = {}) {
    return this.add(new THREE.CylinderGeometry(rTop, rBot, Math.max(h, 0.01), seg || 8, 1), mat, {
      ...opts,
      pos: [x, y, z]
    });
  }

  sphere(r, ws, hs, mat, x, y, z, opts = {}) {
    return this.add(new THREE.SphereGeometry(r, ws || 10, hs || 7), mat, { ...opts, pos: [x, y, z] });
  }

  cone(r, h, seg, mat, x, y, z, opts = {}) {
    return this.add(new THREE.ConeGeometry(r, h, seg || 8), mat, { ...opts, pos: [x, y, z] });
  }

  isEmpty() {
    return this.buckets.size === 0;
  }

  /** Собирает группу мешей. `mats` — словарь bucket→Material. */
  build(mats, { castShadow = true, receiveShadow = true } = {}) {
    const group = new THREE.Group();
    for (const [mat, b] of this.buckets) {
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(b.pos, 3));
      geo.setAttribute('normal', new THREE.Float32BufferAttribute(b.norm, 3));
      geo.setAttribute('uv', new THREE.Float32BufferAttribute(b.uv, 2));
      geo.setAttribute('color', new THREE.Float32BufferAttribute(b.col, 3));
      geo.computeBoundingSphere();
      const mesh = new THREE.Mesh(geo, mat);
      mesh.castShadow = castShadow;
      mesh.receiveShadow = receiveShadow;
      group.add(mesh);
    }
    return group;
  }
}

/**
 * Усечённая четырёхугольная пирамида (низ y=0, верх y=h) с плоскими гранями.
 * Длина — по X (нос +X), ширина — по Z. Можно смещать верх по X/Z (скошенные башни).
 */
function frustumGeo(lenB, widB, lenT, widT, h, offX = 0, offZ = 0) {
  const xb = lenB / 2;
  const zb = widB / 2;
  const xt = lenT / 2;
  const zt = widT / 2;
  // A..D — низ (y=0), E..H — верх (y=h)
  const A = [-xb, 0, -zb];
  const B = [xb, 0, -zb];
  const C = [xb, 0, zb];
  const D = [-xb, 0, zb];
  const E = [-xt + offX, h, -zt + offZ];
  const F = [xt + offX, h, -zt + offZ];
  const G = [xt + offX, h, zt + offZ];
  const H = [-xt + offX, h, zt + offZ];
  const tris = [
    E, H, G, E, G, F, // верх
    A, B, C, A, C, D, // низ
    D, C, G, D, G, H, // передняя (+Z)
    A, E, F, A, F, B, // задняя (-Z)
    B, F, G, B, G, C, // правая (+X)
    A, D, H, A, H, E // левая (-X)
  ];
  const pos = new Float32Array(tris.length * 3);
  for (let i = 0; i < tris.length; i++) {
    pos[i * 3] = tris[i][0];
    pos[i * 3 + 1] = tris[i][1];
    pos[i * 3 + 2] = tris[i][2];
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  // Простые planar-UV: бетонной текстуре этого достаточно.
  const uv = new Float32Array((tris.length) * 2);
  for (let i = 0; i < tris.length; i++) {
    const v = tris[i];
    uv[i * 2] = (v[0] + Math.max(xb, xt)) / Math.max(lenB, lenT, 1);
    uv[i * 2 + 1] = (v[1] + v[2] * 0.37) / Math.max(h, 1) * 0.5 + 0.25;
  }
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  geo.computeVertexNormals();
  return geo;
}


// ============================================================================================
// 2. Процедурные canvas-текстуры (без внешних ассетов)
// ============================================================================================

function makeCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

function toTexture(canvas, { srgb = true, repeat = false, aniso = 4 } = {}) {
  const t = new THREE.CanvasTexture(canvas);
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  if (repeat) {
    t.wrapS = THREE.RepeatWrapping;
    t.wrapT = THREE.RepeatWrapping;
  }
  t.anisotropy = aniso;
  t.needsUpdate = true;
  return t;
}

/** Мягкое радиальное свечение (аддитивные вспышки, маяки, ореолы). */
function makeGlowTexture(size = 128) {
  const c = makeCanvas(size, size);
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.18, 'rgba(255,250,235,0.95)');
  g.addColorStop(0.42, 'rgba(255,225,180,0.42)');
  g.addColorStop(0.72, 'rgba(255,190,120,0.11)');
  g.addColorStop(1, 'rgba(255,170,90,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  return toTexture(c, { aniso: 1 });
}

/** Звезда дульной вспышки: яркое ядро и лучи. */
function makeFlareTexture(size = 128) {
  const c = makeCanvas(size, size);
  const ctx = c.getContext('2d');
  ctx.globalCompositeOperation = 'lighter';
  const cx = size / 2;
  const cy = size / 2;
  let g = ctx.createRadialGradient(cx, cy, 0, cx, cy, size * 0.26);
  g.addColorStop(0, 'rgba(255,255,245,1)');
  g.addColorStop(0.35, 'rgba(255,235,180,0.9)');
  g.addColorStop(1, 'rgba(255,150,40,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  // лучи
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI + 0.2;
    const len = i % 2 === 0 ? size * 0.48 : size * 0.3;
    const lg = ctx.createLinearGradient(cx - Math.cos(a) * len, cy - Math.sin(a) * len, cx + Math.cos(a) * len, cy + Math.sin(a) * len);
    lg.addColorStop(0, 'rgba(255,160,60,0)');
    lg.addColorStop(0.5, 'rgba(255,238,190,0.85)');
    lg.addColorStop(1, 'rgba(255,160,60,0)');
    ctx.strokeStyle = lg;
    ctx.lineCap = 'round';
    ctx.lineWidth = i % 2 === 0 ? size * 0.055 : size * 0.035;
    ctx.beginPath();
    ctx.moveTo(cx - Math.cos(a) * len, cy - Math.sin(a) * len);
    ctx.lineTo(cx + Math.cos(a) * len, cy + Math.sin(a) * len);
    ctx.stroke();
  }
  return toTexture(c, { aniso: 1 });
}

/** Клубы дыма/пыли: неровное мягкое облако, белое (тонируется материалом). */
function makePuffTexture(size = 256) {
  const c = makeCanvas(size, size);
  const ctx = c.getContext('2d');
  const rnd = mulberry32(9911);
  ctx.globalCompositeOperation = 'lighter';
  for (let i = 0; i < 26; i++) {
    const a = rnd() * TAU;
    const rr = Math.pow(rnd(), 0.7) * size * 0.28;
    const x = size / 2 + Math.cos(a) * rr;
    const y = size / 2 + Math.sin(a) * rr;
    const r = size * (0.12 + rnd() * 0.2);
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    const alpha = 0.1 + rnd() * 0.16;
    g.addColorStop(0, `rgba(255,255,255,${alpha})`);
    g.addColorStop(0.55, `rgba(255,255,255,${alpha * 0.55})`);
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, TAU);
    ctx.fill();
  }
  // мягкая маска по краям, чтобы спрайт не выглядел квадратным
  ctx.globalCompositeOperation = 'destination-in';
  const mask = ctx.createRadialGradient(size / 2, size / 2, size * 0.12, size / 2, size / 2, size * 0.5);
  mask.addColorStop(0, 'rgba(0,0,0,1)');
  mask.addColorStop(0.72, 'rgba(0,0,0,0.85)');
  mask.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = mask;
  ctx.fillRect(0, 0, size, size);
  return toTexture(c, { aniso: 1 });
}

/** Огненный шар: горячее ядро + рваные оранжевые края. */
function makeFireTexture(size = 128) {
  const c = makeCanvas(size, size);
  const ctx = c.getContext('2d');
  const rnd = mulberry32(5150);
  ctx.globalCompositeOperation = 'lighter';
  for (let i = 0; i < 16; i++) {
    const a = rnd() * TAU;
    const rr = rnd() * size * 0.17;
    const x = size / 2 + Math.cos(a) * rr;
    const y = size / 2 + Math.sin(a) * rr;
    const r = size * (0.18 + rnd() * 0.2);
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, 'rgba(255,245,205,0.9)');
    g.addColorStop(0.3, 'rgba(255,190,80,0.62)');
    g.addColorStop(0.65, 'rgba(255,110,30,0.32)');
    g.addColorStop(1, 'rgba(200,40,8,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, TAU);
    ctx.fill();
  }
  return toTexture(c, { aniso: 1 });
}

/** Тонкое кольцо ударной волны (спрайт на земле). */
function makeRingTexture(size = 256) {
  const c = makeCanvas(size, size);
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(size / 2, size / 2, size * 0.2, size / 2, size / 2, size * 0.5);
  g.addColorStop(0, 'rgba(255,255,255,0)');
  g.addColorStop(0.62, 'rgba(255,255,255,0)');
  g.addColorStop(0.8, 'rgba(255,255,255,0.9)');
  g.addColorStop(0.9, 'rgba(255,255,255,0.35)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  return toTexture(c, { aniso: 1 });
}

/** Подпалина на земле: тёмное рваное пятно с мягкими краями. */
function makeScorchTexture(size = 256) {
  const c = makeCanvas(size, size);
  const ctx = c.getContext('2d');
  const rnd = mulberry32(31337);
  for (let i = 0; i < 34; i++) {
    const a = rnd() * TAU;
    const rr = Math.pow(rnd(), 0.8) * size * 0.26;
    const x = size / 2 + Math.cos(a) * rr;
    const y = size / 2 + Math.sin(a) * rr;
    const r = size * (0.1 + rnd() * 0.18);
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    const alpha = 0.16 + rnd() * 0.22;
    g.addColorStop(0, `rgba(14,10,8,${alpha})`);
    g.addColorStop(0.6, `rgba(20,14,10,${alpha * 0.6})`);
    g.addColorStop(1, 'rgba(26,18,12,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, TAU);
    ctx.fill();
  }
  // радиальные потёки
  ctx.globalCompositeOperation = 'source-atop';
  for (let i = 0; i < 16; i++) {
    const a = rnd() * TAU;
    ctx.strokeStyle = `rgba(12,9,7,${0.08 + rnd() * 0.1})`;
    ctx.lineWidth = 2 + rnd() * 5;
    ctx.beginPath();
    ctx.moveTo(size / 2, size / 2);
    ctx.lineTo(size / 2 + Math.cos(a) * size * (0.25 + rnd() * 0.22), size / 2 + Math.sin(a) * size * (0.25 + rnd() * 0.22));
    ctx.stroke();
  }
  return toTexture(c, { aniso: 1 });
}

/** Бесшовная текстура гусеничных траков (u — вдоль гусеницы). */
function makeTreadTexture() {
  const c = makeCanvas(64, 64);
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#221f1b';
  ctx.fillRect(0, 0, 64, 64);
  // грунтозацепы
  for (let x = 0; x < 64; x += 16) {
    ctx.fillStyle = '#3d3830';
    ctx.fillRect(x, 0, 7, 64);
    ctx.fillStyle = '#5c5446';
    ctx.fillRect(x, 0, 2, 64);
    ctx.fillStyle = '#14120f';
    ctx.fillRect(x + 11, 0, 3, 64);
    // болты
    ctx.fillStyle = '#6a6253';
    ctx.fillRect(x + 3, 10, 2, 2);
    ctx.fillRect(x + 3, 30, 2, 2);
    ctx.fillRect(x + 3, 50, 2, 2);
  }
  // продольные рёбра
  ctx.fillStyle = 'rgba(92,84,70,0.45)';
  ctx.fillRect(0, 4, 64, 3);
  ctx.fillRect(0, 57, 64, 3);
  return toTexture(c, { repeat: true, aniso: 4 });
}

/** Зернистый бетон (map для материалов; тонируется цветом и vertex color). */
function makeConcreteTexture(size = 256) {
  const c = makeCanvas(size, size);
  const ctx = c.getContext('2d');
  const rnd = mulberry32(4242);
  ctx.fillStyle = '#d8d4ca';
  ctx.fillRect(0, 0, size, size);
  for (let i = 0; i < 2600; i++) {
    const x = rnd() * size;
    const y = rnd() * size;
    const r = 0.4 + rnd() * 1.8;
    const shade = rnd() < 0.5 ? 200 : 250;
    ctx.fillStyle = `rgba(${shade},${shade - 4},${shade - 10},${0.05 + rnd() * 0.1})`;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, TAU);
    ctx.fill();
  }
  for (let i = 0; i < 26; i++) {
    const x = rnd() * size;
    const y = rnd() * size;
    const w = 8 + rnd() * 30;
    const h = 20 + rnd() * 90;
    const g = ctx.createLinearGradient(x, y, x, y + h);
    g.addColorStop(0, `rgba(70,64,56,${0.06 + rnd() * 0.1})`);
    g.addColorStop(1, 'rgba(70,64,56,0)');
    ctx.fillStyle = g;
    ctx.fillRect(x, y, w, h);
  }
  // трещины
  ctx.strokeStyle = 'rgba(70,64,56,0.22)';
  for (let i = 0; i < 7; i++) {
    let x = rnd() * size;
    let y = rnd() * size;
    ctx.lineWidth = 0.6 + rnd() * 0.8;
    ctx.beginPath();
    ctx.moveTo(x, y);
    for (let s = 0; s < 5; s++) {
      x += (rnd() - 0.5) * 38;
      y += (rnd() - 0.2) * 22;
      ctx.lineTo(x, y);
    }
    ctx.stroke();
  }
  return toTexture(c, { repeat: true, aniso: 4 });
}

/** Бесшовная земля за пределами арены. */
function makeDirtTexture(size = 256) {
  const c = makeCanvas(size, size);
  const ctx = c.getContext('2d');
  const rnd = mulberry32(8686);
  ctx.fillStyle = '#7c5d3d';
  ctx.fillRect(0, 0, size, size);
  for (let i = 0; i < 120; i++) {
    const x = rnd() * size;
    const y = rnd() * size;
    const r = 8 + rnd() * 28;
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    const col = rnd() < 0.5 ? '156,126,82' : '90,66,40';
    g.addColorStop(0, `rgba(${col},0.24)`);
    g.addColorStop(1, `rgba(${col},0)`);
    ctx.fillStyle = g;
    ctx.fillRect(x - r, y - r, r * 2, r * 2);
  }
  for (let i = 0; i < 1800; i++) {
    const x = rnd() * size;
    const y = rnd() * size;
    ctx.fillStyle = rnd() < 0.5 ? 'rgba(186,154,104,0.22)' : 'rgba(62,44,28,0.25)';
    ctx.fillRect(x, y, 1 + rnd() * 2, 1 + rnd() * 2);
  }
  return toTexture(c, { repeat: true, aniso: 4 });
}

/** Петля/полоса гусеничного следа для динамических декалей. */
function makeTrackDecalTexture() {
  const c = makeCanvas(64, 64);
  const ctx = c.getContext('2d');
  ctx.clearRect(0, 0, 64, 64);
  for (let y = 0; y < 64; y += 8) {
    const g = ctx.createLinearGradient(0, y, 0, y + 8);
    g.addColorStop(0, 'rgba(46,32,20,0)');
    g.addColorStop(0.45, 'rgba(46,32,20,0.82)');
    g.addColorStop(0.6, 'rgba(46,32,20,0.35)');
    g.addColorStop(1, 'rgba(46,32,20,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, y, 64, 8);
  }
  return toTexture(c, { aniso: 2 });
}

/** Универсальный трафаретный текст на прозрачном фоне (номера, надписи, вывески). */
function makeTextTexture(lines, opts = {}) {
  const {
    w = 512,
    h = 128,
    bg = null,
    border = null,
    align = 'center',
    pad = 10,
    stripe = null
  } = opts;
  const c = makeCanvas(w, h);
  const ctx = c.getContext('2d');
  if (bg) {
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);
  }
  if (stripe) {
    ctx.fillStyle = stripe;
    ctx.fillRect(0, h - Math.max(6, h * 0.08), w, Math.max(6, h * 0.08));
  }
  if (border) {
    ctx.strokeStyle = border.color || border;
    ctx.lineWidth = border.width || 4;
    ctx.strokeRect(ctx.lineWidth / 2 + 2, ctx.lineWidth / 2 + 2, w - ctx.lineWidth - 4, h - ctx.lineWidth - 4);
  }
  const arr = Array.isArray(lines) ? lines : [lines];
  let y = pad;
  for (const line of arr) {
    if (typeof line === 'string') {
      ctx.font = `700 ${Math.round(h * 0.52)}px Oswald, "Arial Narrow", Impact, sans-serif`;
      ctx.fillStyle = '#ece5d3';
      ctx.textAlign = align;
      ctx.textBaseline = 'top';
      ctx.fillText(line, align === 'center' ? w / 2 : align === 'left' ? pad : w - pad, y);
    } else {
      ctx.font = `${line.weight || 700} ${line.size || Math.round(h * 0.5)}px ${line.font || 'Oswald, "Arial Narrow", Impact, sans-serif'}`;
      ctx.fillStyle = line.color || '#ece5d3';
      ctx.textAlign = line.align || align;
      ctx.textBaseline = 'top';
      let x = align === 'center' ? w / 2 : align === 'left' ? pad : w - pad;
      if (line.x !== undefined) x = line.x;
      if (line.spacing) {
        try {
          ctx.letterSpacing = `${line.spacing}px`;
        } catch (e) {
          /* старые браузеры без letterSpacing */
        }
      }
      ctx.fillText(line.text, x, line.y !== undefined ? line.y : y);
      try {
        ctx.letterSpacing = '0px';
      } catch (e) {
        /* noop */
      }
      y += (line.size || h * 0.5) * 1.08;
    }
  }
  return toTexture(c, { aniso: 4 });
}

/** Квадратная жёлто-чёрная предупреждающая штриховка. */
function makeHazardTexture(size = 128) {
  const c = makeCanvas(size, size);
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#e3b33d';
  ctx.fillRect(0, 0, size, size);
  ctx.fillStyle = '#1c1a16';
  const step = size / 4;
  for (let i = -4; i < 8; i++) {
    ctx.beginPath();
    ctx.moveTo(i * step, 0);
    ctx.lineTo(i * step + step * 0.5, 0);
    ctx.lineTo(i * step + step * 0.5 + size, size);
    ctx.lineTo(i * step + size, size);
    ctx.closePath();
    ctx.fill();
  }
  // потёртости
  ctx.fillStyle = 'rgba(40,32,20,0.18)';
  for (let i = 0; i < 24; i++) ctx.fillRect(Math.random() * size, Math.random() * size, 3 + Math.random() * 9, 2 + Math.random() * 4);
  return toTexture(c, { aniso: 4 });
}

/** Иконка бонуса: ремонт (крест) или ярость (молния). */
function makePickupTexture(kind) {
  const size = 128;
  const c = makeCanvas(size, size);
  const ctx = c.getContext('2d');
  const repair = kind === 'repair';
  ctx.clearRect(0, 0, size, size);
  // жетон
  ctx.beginPath();
  ctx.arc(64, 64, 54, 0, TAU);
  ctx.fillStyle = repair ? 'rgba(22,34,22,0.92)' : 'rgba(40,20,10,0.92)';
  ctx.fill();
  ctx.lineWidth = 7;
  ctx.strokeStyle = repair ? '#a9e68c' : '#ffb347';
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(64, 64, 44, 0, TAU);
  ctx.lineWidth = 2;
  ctx.strokeStyle = repair ? 'rgba(169,230,140,0.5)' : 'rgba(255,179,71,0.5)';
  ctx.stroke();
  ctx.fillStyle = repair ? '#c8f3b4' : '#ffe0a3';
  if (repair) {
    ctx.fillRect(52, 30, 24, 68);
    ctx.fillRect(30, 52, 68, 24);
  } else {
    ctx.beginPath();
    ctx.moveTo(72, 24);
    ctx.lineTo(40, 68);
    ctx.lineTo(60, 68);
    ctx.lineTo(52, 104);
    ctx.lineTo(90, 56);
    ctx.lineTo(68, 56);
    ctx.closePath();
    ctx.fill();
  }
  return toTexture(c, { aniso: 4 });
}

/** Табличка-предупреждение для периметра/ворот. */
function makeSignTexture(text, { bg = '#d8b23e', fg = '#1d1a15', w = 256, h = 96, sub = '' } = {}) {
  const c = makeCanvas(w, h);
  const ctx = c.getContext('2d');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);
  ctx.strokeStyle = fg;
  ctx.lineWidth = 8;
  ctx.strokeRect(5, 5, w - 10, h - 10);
  ctx.fillStyle = fg;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = `700 ${Math.round(h * (sub ? 0.42 : 0.52))}px Oswald, "Arial Narrow", Impact, sans-serif`;
  ctx.fillText(text, w / 2, sub ? h * 0.4 : h * 0.52);
  if (sub) {
    ctx.font = `600 ${Math.round(h * 0.19)}px "IBM Plex Mono", Consolas, monospace`;
    ctx.fillText(sub, w / 2, h * 0.76);
  }
  return toTexture(c, { aniso: 4 });
}

/** Текстура земли арены 2048×1536: песок, бетон, разметка, следы, сектора. */
function makeGroundTexture(aniso = 8) {
  const W = 2048;
  const H = 1536;
  const c = makeCanvas(W, H);
  const ctx = c.getContext('2d');
  const rnd = mulberry32(77007);
  const X = (x) => (x / ARENA.width) * W;
  const Y = (y) => (y / ARENA.height) * H;
  const S = W / ARENA.width; // масштаб world→px
  const fontStack = 'Oswald, "Arial Narrow", Impact, sans-serif';

  // --- база: утоптанный песок ---
  const base = ctx.createLinearGradient(0, 0, W, H);
  base.addColorStop(0, '#9a7449');
  base.addColorStop(0.35, '#a67e50');
  base.addColorStop(0.65, '#9d7549');
  base.addColorStop(1, '#8d6840');
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, W, H);

  // крупные пятна песка/глины
  for (let i = 0; i < 170; i++) {
    const x = rnd() * W;
    const y = rnd() * H;
    const r = 40 + rnd() * 260;
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    const cols = ['#bd9460', '#87633d', '#b08756', '#7f5e3b', '#c19a66'];
    const col = cols[Math.floor(rnd() * cols.length)];
    g.addColorStop(0, col + '33');
    g.addColorStop(0.6, col + '14');
    g.addColorStop(1, col + '00');
    ctx.fillStyle = g;
    ctx.fillRect(x - r, y - r, r * 2, r * 2);
  }
  // зерно
  for (let i = 0; i < 9000; i++) {
    const x = rnd() * W;
    const y = rnd() * H;
    ctx.fillStyle = rnd() < 0.5 ? 'rgba(226,196,146,0.13)' : 'rgba(52,36,22,0.16)';
    ctx.fillRect(x, y, 1 + rnd() * 2.2, 1 + rnd() * 2.2);
  }

  // --- старая бетонная подушка вокруг КП и перекрёсток ---
  function slab(pathFn, fill, seamStep = 58) {
    ctx.save();
    ctx.beginPath();
    pathFn(ctx);
    ctx.closePath();
    ctx.fillStyle = fill;
    ctx.fill();
    ctx.clip();
    // швы и потёртости поверх бетона
    ctx.strokeStyle = 'rgba(48,42,34,0.28)';
    ctx.lineWidth = 1.6;
    for (let x = 0; x < W; x += seamStep) {
      ctx.beginPath();
      ctx.moveTo(x + (rnd() - 0.5) * 4, 0);
      ctx.lineTo(x + (rnd() - 0.5) * 8, H);
      ctx.stroke();
    }
    for (let y = 0; y < H; y += seamStep) {
      ctx.beginPath();
      ctx.moveTo(0, y + (rnd() - 0.5) * 4);
      ctx.lineTo(W, y + (rnd() - 0.5) * 8);
      ctx.stroke();
    }
    for (let i = 0; i < 90; i++) {
      const x = rnd() * W;
      const y = rnd() * H;
      const r = 6 + rnd() * 50;
      const g = ctx.createRadialGradient(x, y, 0, x, y, r);
      g.addColorStop(0, rnd() < 0.5 ? 'rgba(220,205,178,0.16)' : 'rgba(44,38,30,0.16)');
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g;
      ctx.fillRect(x - r, y - r, r * 2, r * 2);
    }
    ctx.restore();
  }

  // горизонтальная дорога (y ≈ 800..960), слегка неровные края
  slab((c2) => {
    c2.moveTo(0, Y(806));
    for (let x = 0; x <= W; x += 64) c2.lineTo(x, Y(806 + Math.sin(x * 0.021) * 5 + (rnd() - 0.5) * 6));
    c2.lineTo(W, Y(956));
    for (let x = W; x >= 0; x -= 64) c2.lineTo(x, Y(956 + Math.sin(x * 0.017 + 2) * 5 + (rnd() - 0.5) * 6));
    c2.closePath();
  }, 'rgba(132,121,102,0.97)');

  // вертикальная дорога (x ≈ 1096..1304)
  slab((c2) => {
    c2.moveTo(X(1098), 0);
    for (let y = 0; y <= H; y += 64) c2.lineTo(X(1098 + Math.sin(y * 0.019) * 6 + (rnd() - 0.5) * 6), y);
    c2.lineTo(X(1302), H);
    for (let y = H; y >= 0; y -= 64) c2.lineTo(X(1302 + Math.sin(y * 0.016 + 1.2) * 6 + (rnd() - 0.5) * 6), y);
    c2.closePath();
  }, 'rgba(130,120,102,0.95)');

  // центральная октагональная площадка
  slab((c2) => {
    const cx = X(1200);
    const cy = Y(880);
    const r = 338 * S;
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * TAU + Math.PI / 8;
      const px = cx + Math.cos(a) * r;
      const py = cy + Math.sin(a) * r * 0.82;
      if (i === 0) c2.moveTo(px, py);
      else c2.lineTo(px, py);
    }
    c2.closePath();
  }, 'rgba(142,131,111,0.94)', 48);

  // площадка спавна
  slab((c2) => {
    c2.arc(X(1200), Y(1390), 168 * S, 0, TAU);
  }, 'rgba(138,126,104,0.72)', 44);

  // песчаные наносы поверх бетона (смягчают края)
  for (let i = 0; i < 70; i++) {
    const x = rnd() * W;
    const y = rnd() * H;
    const r = 18 + rnd() * 80;
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, 'rgba(176,138,88,0.28)');
    g.addColorStop(1, 'rgba(176,138,88,0)');
    ctx.fillStyle = g;
    ctx.fillRect(x - r, y - r, r * 2, r * 2);
  }

  // --- следы гусениц и развороты ---
  function trackArc(cx, cy, r, a0, a1, sep = 11, alpha = 0.34, lw = 4) {
    ctx.save();
    ctx.lineCap = 'round';
    for (const off of [0, sep]) {
      ctx.strokeStyle = `rgba(54,38,24,${alpha * (off ? 0.8 : 1)})`;
      ctx.lineWidth = lw;
      ctx.beginPath();
      for (let t = 0; t <= 1.001; t += 0.04) {
        const a = a0 + (a1 - a0) * t;
        const rr = r + off + Math.sin(a * 3.1 + off) * 1.5;
        const px = cx + Math.cos(a) * rr;
        const py = cy + Math.sin(a) * rr * 0.86;
        if (t === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.stroke();
    }
    ctx.restore();
  }
  function trackLine(x0, y0, x1, y1, sep = 11, alpha = 0.3, lw = 4) {
    const dx = x1 - x0;
    const dy = y1 - y0;
    const len = Math.hypot(dx, dy) || 1;
    const nx = (-dy / len) * sep;
    const ny = (dx / len) * sep;
    ctx.save();
    ctx.lineCap = 'round';
    for (const off of [0, 1]) {
      ctx.strokeStyle = `rgba(54,38,24,${alpha * (off ? 0.75 : 1)})`;
      ctx.lineWidth = lw;
      ctx.beginPath();
      const steps = Math.max(4, Math.floor(len / 70));
      for (let i = 0; i <= steps; i++) {
        const t = i / steps;
        const wob = Math.sin(t * 6 + off * 2 + x0 * 0.01) * 3;
        const px = x0 + dx * t + nx * off + (nx / sep) * wob;
        const py = y0 + dy * t + ny * off + (ny / sep) * wob;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.stroke();
    }
    ctx.restore();
  }
  for (let i = 0; i < 8; i++) {
    const cx = X(1200 + (rnd() - 0.5) * 880);
    const cy = Y(900 + (rnd() - 0.5) * 500);
    const r = 120 * S + rnd() * 150 * S;
    const a0 = rnd() * TAU;
    trackArc(cx, cy, r, a0, a0 + 1.2 + rnd() * 1.8, 10 + rnd() * 3, 0.26, 3 + rnd() * 1.5);
  }
  const trackSeeds = [
    [1200, 1600, 1200, 1040], [1288, 1620, 1240, 1160], [930, 1120, 1130, 980],
    [1500, 1140, 1320, 990], [400, 900, 820, 860], [1640, 880, 2100, 890],
    [700, 420, 1080, 640], [1720, 430, 1340, 650], [420, 1420, 880, 1220],
    [1980, 1420, 1560, 1210], [1200, 150, 1200, 560], [640, 980, 640, 620],
    [1780, 1000, 1780, 600], [880, 1500, 1120, 1680]
  ];
  for (const [x0, y0, x1, y1] of trackSeeds) trackLine(X(x0), Y(y0), X(x1), Y(y1), 10 + rnd() * 3, 0.22 + rnd() * 0.1, 3.5 + rnd() * 1.5);

  // --- разметка: осевые, стрелки, шевроны, номера секторов ---
  ctx.save();
  // осевая пунктирная
  function dashedLine(x0, y0, x1, y1, color, width, dash, gap) {
    ctx.save();
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.setLineDash([dash, gap]);
    ctx.beginPath();
    ctx.moveTo(x0, y0);
    ctx.lineTo(x1, y1);
    ctx.stroke();
    ctx.restore();
  }
  dashedLine(X(1200), Y(1000), X(1200), Y(1720), 'rgba(232,218,184,0.5)', 5, 30, 26);
  dashedLine(X(1200), Y(1000), X(1200), Y(760), 'rgba(232,218,184,0.42)', 5, 30, 26);
  dashedLine(X(20), Y(882), X(900), Y(882), 'rgba(232,218,184,0.4)', 4, 28, 26);
  dashedLine(X(1500), Y(882), X(2380), Y(882), 'rgba(232,218,184,0.4)', 4, 28, 26);
  // сплошные края дороги
  dashedLine(X(1118), Y(985), X(1118), Y(1770), 'rgba(232,218,184,0.2)', 3, 1000, 0);
  dashedLine(X(1282), Y(985), X(1282), Y(1770), 'rgba(232,218,184,0.2)', 3, 1000, 0);

  // стрелки «на север» на дороге
  function arrow(x, y, ang, len, color, alpha = 1) {
    ctx.save();
    ctx.translate(X(x), Y(y));
    ctx.rotate(ang);
    ctx.globalAlpha = alpha;
    ctx.fillStyle = color;
    const l = len * S;
    const w = l * 0.32;
    ctx.beginPath();
    ctx.moveTo(0, -l * 0.55);
    ctx.lineTo(w, -l * 0.05);
    ctx.lineTo(w * 0.38, -l * 0.05);
    ctx.lineTo(w * 0.38, l * 0.55);
    ctx.lineTo(-w * 0.38, l * 0.55);
    ctx.lineTo(-w * 0.38, -l * 0.05);
    ctx.lineTo(-w, -l * 0.05);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }
  arrow(1200, 1210, 0, 86, '#e06a2c', 0.72);
  arrow(1200, 1500, 0, 86, '#e06a2c', 0.55);
  arrow(1200, 300, 0, 80, '#e06a2c', 0.5);
  arrow(640, 882, -HALF_PI, 70, '#d8c9a4', 0.35);
  arrow(1800, 882, HALF_PI, 70, '#d8c9a4', 0.35);
  arrow(2180, 882, HALF_PI, 70, '#d8c9a4', 0.35);
  arrow(1200, 1660, Math.PI, 70, '#d8c9a4', 0.35);

  // круглый знак «7» на юго-востоке от центра
  ctx.save();
  ctx.translate(X(1510), Y(1070));
  ctx.strokeStyle = 'rgba(224,106,44,0.62)';
  ctx.lineWidth = 10;
  ctx.beginPath();
  ctx.arc(0, 0, 88, 0, TAU);
  ctx.stroke();
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.arc(0, 0, 104, 0, TAU);
  ctx.stroke();
  ctx.fillStyle = 'rgba(224,106,44,0.68)';
  ctx.font = `700 130px ${fontStack}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('7', 0, 8);
  ctx.font = `600 20px "IBM Plex Mono", Consolas, monospace`;
  ctx.fillStyle = 'rgba(236,224,194,0.6)';
  ctx.fillText('ПЕРЕКРЁСТОК', 0, 142);
  ctx.restore();

  // большая наземная надпись
  ctx.save();
  ctx.translate(X(1200), Y(1105));
  ctx.fillStyle = 'rgba(236,226,200,0.37)';
  ctx.font = `700 62px ${fontStack}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('П Е Р Е К Р Ё С Т О К — 7', 0, 0);
  ctx.font = `600 22px "IBM Plex Mono", Consolas, monospace`;
  ctx.fillStyle = 'rgba(236,226,200,0.34)';
  ctx.fillText('ПОЛИГОН  ·  СЕКТОР 04  ·  УЧЕБНЫЙ БОЙ', 0, 48);
  ctx.restore();

  // секторные штампы по углам
  function sector(x, y, label, sub) {
    ctx.save();
    ctx.translate(X(x), Y(y));
    ctx.strokeStyle = 'rgba(232,220,190,0.3)';
    ctx.lineWidth = 4;
    ctx.strokeRect(-74, -50, 148, 100);
    ctx.fillStyle = 'rgba(236,224,196,0.46)';
    ctx.font = `700 56px ${fontStack}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, 0, -8);
    ctx.font = `600 16px "IBM Plex Mono", Consolas, monospace`;
    ctx.fillStyle = 'rgba(236,224,196,0.4)';
    ctx.fillText(sub, 0, 32);
    ctx.restore();
  }
  sector(230, 205, 'A-1', 'СЕВЕРО-ЗАПАД');
  sector(2170, 205, 'A-2', 'СЕВЕРО-ВОСТОК');
  sector(230, 1600, 'Б-1', 'ЮГО-ЗАПАД');
  sector(2170, 1600, 'Б-2', 'ЮГО-ВОСТОК');

  // предупреждающие шевроны у ворот
  function chevrons(x, y, dir, color) {
    ctx.save();
    ctx.translate(X(x), Y(y));
    ctx.rotate(dir);
    ctx.strokeStyle = color;
    ctx.lineWidth = 9;
    ctx.lineCap = 'square';
    for (let i = 0; i < 4; i++) {
      const xx = -44 + i * 26;
      ctx.beginPath();
      ctx.moveTo(xx, -26);
      ctx.lineTo(xx + 20, 0);
      ctx.lineTo(xx, 26);
      ctx.stroke();
    }
    ctx.restore();
  }
  chevrons(1200, 150, Math.PI, 'rgba(224,106,44,0.55)');
  chevrons(1200, 120, Math.PI, 'rgba(224,106,44,0.35)');
  chevrons(120, 900, HALF_PI, 'rgba(224,106,44,0.5)');
  chevrons(2280, 900, -HALF_PI, 'rgba(224,106,44,0.5)');
  chevrons(120, 130, 0.8, 'rgba(224,106,44,0.45)');
  chevrons(2280, 130, -0.8, 'rgba(224,106,44,0.45)');
  chevrons(120, 1670, -0.8, 'rgba(224,106,44,0.45)');
  chevrons(2280, 1670, 0.8, 'rgba(224,106,44,0.45)');

  // предупреждающая полоса по периметру (внутри, за линией боя)
  ctx.save();
  const band = 13 * S;
  const inset = 44 * S;
  function hazardBand(x, y, w, h) {
    ctx.save();
    ctx.beginPath();
    ctx.rect(x, y, w, h);
    ctx.clip();
    ctx.fillStyle = 'rgba(30,27,22,0.88)';
    ctx.fillRect(x, y, w, h);
    ctx.fillStyle = 'rgba(220,170,58,0.85)';
    const step = 26;
    for (let i = -h; i < w + h; i += step * 2) {
      ctx.beginPath();
      ctx.moveTo(x + i, y + h);
      ctx.lineTo(x + i + step, y + h);
      ctx.lineTo(x + i + step + h, y);
      ctx.lineTo(x + i + h, y);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
  }
  hazardBand(0, inset, W, band);
  hazardBand(0, H - inset - band, W, band);
  hazardBand(inset, 0, band, H);
  hazardBand(W - inset - band, 0, band, H);
  ctx.restore();

  // старые подпалины и масляные пятна
  for (let i = 0; i < 9; i++) {
    const x = rnd() * W;
    const y = rnd() * H;
    const r = 30 + rnd() * 64;
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, 'rgba(26,18,12,0.38)');
    g.addColorStop(0.55, 'rgba(32,22,14,0.2)');
    g.addColorStop(1, 'rgba(32,22,14,0)');
    ctx.fillStyle = g;
    ctx.fillRect(x - r, y - r, r * 2, r * 2);
  }
  for (const [wx, wy] of [[1030, 490], [1370, 490], [700, 920], [1700, 920], [980, 1310], [1420, 1310], [600, 1320], [1800, 1320]]) {
    const x = X(wx);
    const y = Y(wy + 30);
    const r = 34 * S;
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, 'rgba(24,18,12,0.42)');
    g.addColorStop(1, 'rgba(24,18,12,0)');
    ctx.fillStyle = g;
    ctx.fillRect(x - r, y - r, r * 2, r * 2);
  }

  // трещины на бетоне
  ctx.strokeStyle = 'rgba(46,38,30,0.28)';
  for (let i = 0; i < 46; i++) {
    let x = rnd() * W;
    let y = rnd() * H;
    ctx.lineWidth = 0.8 + rnd() * 1.4;
    ctx.beginPath();
    ctx.moveTo(x, y);
    for (let s = 0; s < 6; s++) {
      x += (rnd() - 0.5) * 54;
      y += (rnd() - 0.4) * 34;
      ctx.lineTo(x, y);
    }
    ctx.stroke();
  }

  // виньетка по краям арены (в сторону периметра темнее)
  const vg = ctx.createRadialGradient(W / 2, H / 2, H * 0.32, W / 2, H / 2, H * 0.78);
  vg.addColorStop(0, 'rgba(24,16,10,0)');
  vg.addColorStop(1, 'rgba(24,16,10,0.48)');
  ctx.fillStyle = vg;
  ctx.fillRect(0, 0, W, H);

  ctx.restore();

  return toTexture(c, { aniso });
}


// ============================================================================================
// 3. Материалы, небо и дальние гряды холмов
// ============================================================================================

function createMaterials(tex) {
  const std = (o) => new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.86, metalness: 0.06, ...o });
  const bas = (o) => new THREE.MeshBasicMaterial({ vertexColors: true, ...o });
  const tankMat = (hex, rough = 0.62, metal = 0.24) => std({ color: hex, roughness: rough, metalness: metal });
  const M = {};

  // --- бетон, сталь, дерево ---
  M.concrete = std({ color: 0xc4bcaa, map: tex.concrete, roughness: 0.94, metalness: 0.02 });
  M.concreteDark = std({ color: 0x948c7c, map: tex.concrete, roughness: 0.96, metalness: 0.02 });
  M.concreteLight = std({ color: 0xd6cdb8, map: tex.concrete, roughness: 0.9, metalness: 0.02 });
  M.concreteWarm = std({ color: 0xbcae93, map: tex.concrete, roughness: 0.95, metalness: 0.02 });
  M.steel = std({ color: 0x5b5c56, roughness: 0.5, metalness: 0.62 });
  M.steelLight = std({ color: 0x9a9b90, roughness: 0.42, metalness: 0.66 });
  M.steelDark = std({ color: 0x33342f, roughness: 0.56, metalness: 0.55 });
  M.iron = std({ color: 0x262622, roughness: 0.7, metalness: 0.45 });
  M.rust = std({ color: 0x8a4d2c, roughness: 0.9, metalness: 0.2 });
  M.rustDark = std({ color: 0x59301d, roughness: 0.92, metalness: 0.18 });
  M.rubber = std({ color: 0x1c1a17, roughness: 0.96, metalness: 0.04 });
  M.wood = std({ color: 0x9c7a4c, roughness: 0.88, metalness: 0.02 });
  M.woodDark = std({ color: 0x6c5232, roughness: 0.9, metalness: 0.02 });
  M.sandbag = std({ color: 0xb3a173, roughness: 1.0, metalness: 0.0 });
  M.sandbagDark = std({ color: 0x8e7d56, roughness: 1.0, metalness: 0.0 });
  M.earth = std({ color: 0x8a6a45, roughness: 1.0, metalness: 0.0 });
  M.earthDark = std({ color: 0x62482f, roughness: 1.0, metalness: 0.0 });
  M.scrub = std({ color: 0x7a7444, roughness: 1.0, metalness: 0.0 });
  M.scrubDry = std({ color: 0x9a8350, roughness: 1.0, metalness: 0.0 });

  // --- сигнальные цвета ---
  M.orangePainted = std({ color: 0xd9662a, roughness: 0.72, metalness: 0.1 });
  M.orangeBright = std({ color: 0xf07a2f, roughness: 0.55, metalness: 0.2 });
  M.hazardYellow = std({ color: 0xdcae3e, roughness: 0.7, metalness: 0.1 });
  M.hazardDark = std({ color: 0x26231e, roughness: 0.78, metalness: 0.15 });
  M.bannerRed = std({ color: 0xb33a26, roughness: 0.8, metalness: 0.08 });
  M.whitePaint = std({ color: 0xdcd4bf, roughness: 0.7, metalness: 0.08 });
  M.charcoal = std({ color: 0x201d1a, roughness: 0.95, metalness: 0.1 });

  // --- контейнеры и баки ---
  M.containerOlive = std({ color: 0x78805c, roughness: 0.72, metalness: 0.22 });
  M.containerRust = std({ color: 0xa45636, roughness: 0.78, metalness: 0.2 });
  M.containerBlue = std({ color: 0x4d6074, roughness: 0.72, metalness: 0.25 });
  M.containerCream = std({ color: 0xb9ab86, roughness: 0.74, metalness: 0.18 });
  M.barrelRed = std({ color: 0xb23a26, roughness: 0.52, metalness: 0.38 });
  M.barrelRedDark = std({ color: 0x7e2819, roughness: 0.58, metalness: 0.36 });
  M.barrelTop = std({ color: 0x8f2d1c, roughness: 0.5, metalness: 0.42 });

  // --- силуэты дальнего плана ---
  M.farSteel = std({ color: 0x5a4c46, roughness: 0.9, metalness: 0.15 });
  M.farConcrete = std({ color: 0x6e5e54, roughness: 0.95, metalness: 0.02 });
  M.farRust = std({ color: 0x6e4738, roughness: 0.92, metalness: 0.1 });
  M.farDark = std({ color: 0x3d3432, roughness: 0.95, metalness: 0.1 });

  // --- светящиеся элементы (не тонируются, читаются как лампы) ---
  M.lamp = bas({ color: 0xffd18d, toneMapped: false });
  M.lampWarm = bas({ color: 0xffb35c, toneMapped: false });
  M.lampRed = bas({ color: 0xff4426, toneMapped: false });
  M.lampRedDim = bas({ color: 0xa32416, toneMapped: false });
  M.lampAmber = bas({ color: 0xffa23c, toneMapped: false });
  M.lampWhite = bas({ color: 0xfff1cc, toneMapped: false });

  // --- палитры танков: 3 машины игрока (тёплый оливково-кремовый + оранжевый) ---
  M.strelaBody = tankMat(0x9d9660);
  M.strelaDark = tankMat(0x716c45);
  M.strelaLight = tankMat(0xc4ba85);
  M.bastionBody = tankMat(0x837f51);
  M.bastionDark = tankMat(0x595536);
  M.bastionLight = tankMat(0xaaa36c);
  M.osaBody = tankMat(0xb3a66e);
  M.osaDark = tankMat(0x82784d);
  M.osaLight = tankMat(0xd6c990);

  // --- враги: тёмный графит/ржавчина + красные маркеры ---
  M.scoutBody = tankMat(0x575046, 0.7, 0.28);
  M.scoutDark = tankMat(0x35312c, 0.72, 0.3);
  M.scoutLight = tankMat(0x7d7363, 0.66, 0.3);
  M.lineBody = tankMat(0x6b5642, 0.72, 0.26);
  M.lineDark = tankMat(0x42352b, 0.74, 0.28);
  M.lineLight = tankMat(0x8d7458, 0.68, 0.28);
  M.heavyBody = tankMat(0x4c443d, 0.74, 0.3);
  M.heavyDark = tankMat(0x2e2925, 0.76, 0.32);
  M.heavyLight = tankMat(0x766454, 0.7, 0.3);
  M.mortarBody = tankMat(0x78613f, 0.74, 0.24);
  M.mortarDark = tankMat(0x4c3d2a, 0.76, 0.26);
  M.mortarLight = tankMat(0x9e8459, 0.7, 0.26);
  M.goliathBody = tankMat(0x3d3733, 0.7, 0.34);
  M.goliathDark = tankMat(0x1e1b19, 0.72, 0.36);
  M.goliathLight = tankMat(0x6b5a4d, 0.66, 0.32);
  M.goliathAccent = tankMat(0x8a3a24, 0.74, 0.28);
  M.goliathGlow = bas({ color: 0xff3a1c, toneMapped: false });
  M.goliathGlowDim = bas({ color: 0xa32214, toneMapped: false });
  M.goliathAmber = bas({ color: 0xffa64a, toneMapped: false });

  M.orangeAccent = tankMat(0xec7a2c, 0.52, 0.25);
  M.orangeAccentDeep = tankMat(0xc65a1e, 0.6, 0.22);
  M.enemyAccent = tankMat(0xb03e26, 0.6, 0.26);
  M.enemyAccentDeep = tankMat(0x7f2c1c, 0.66, 0.24);
  M.gunSteel = std({ color: 0x56574f, roughness: 0.42, metalness: 0.7 });
  M.gunSteelDark = std({ color: 0x33342f, roughness: 0.48, metalness: 0.68 });
  M.glass = std({ color: 0x1d2a2c, roughness: 0.18, metalness: 0.7 });

  // --- обгоревшие материалы для остовов ---
  M.char = new THREE.MeshStandardMaterial({ color: 0x27221f, roughness: 0.98, metalness: 0.08 });
  M.charDark = new THREE.MeshStandardMaterial({ color: 0x151311, roughness: 1.0, metalness: 0.05 });
  M.charRust = new THREE.MeshStandardMaterial({ color: 0x4a2a1c, roughness: 0.96, metalness: 0.1 });

  // --- прозрачные плоскости-декали (номера, надписи) ---
  M.decal = null; // создаются по месту

  return M;
}

const SUN_DIR_SKY = new THREE.Vector3(-0.288, 0.092, -0.953).normalize();
const SUN_DIR_LIGHT = new THREE.Vector3(-0.288, 0.36, -0.888).normalize();

/** Небесный купол: градиент заката, солнце с ореолом, процедурные облака. */
function createSky() {
  const uniforms = {
    uSunDir: { value: SUN_DIR_SKY.clone() },
    uZenith: { value: new THREE.Color(0x26436c) },
    uMid: { value: new THREE.Color(0x8b5e7e) },
    uHorizonSun: { value: new THREE.Color(0xffa456) },
    uHorizonCool: { value: new THREE.Color(0xd08a7c) },
    uTime: { value: 0 },
    uClouds: { value: 1 }
  };
  const material = new THREE.ShaderMaterial({
    uniforms,
    side: THREE.BackSide,
    depthWrite: false,
    depthTest: false,
    fog: false,
    vertexShader: /* glsl */ `
      varying vec3 vDir;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vDir = wp.xyz - cameraPosition;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uSunDir;
      uniform vec3 uZenith;
      uniform vec3 uMid;
      uniform vec3 uHorizonSun;
      uniform vec3 uHorizonCool;
      uniform float uTime;
      uniform float uClouds;
      varying vec3 vDir;

      float hash21(vec2 p) {
        p = fract(p * vec2(123.34, 345.45));
        p += dot(p, p + 34.345);
        return fract(p.x * p.y);
      }
      float vnoise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        float a = hash21(i);
        float b = hash21(i + vec2(1.0, 0.0));
        float c = hash21(i + vec2(0.0, 1.0));
        float d = hash21(i + vec2(1.0, 1.0));
        return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
      }
      float fbm(vec2 p) {
        float v = 0.0;
        float a = 0.5;
        for (int i = 0; i < 4; i++) {
          v += a * vnoise(p);
          p = p * 2.07 + vec2(13.7, 7.1);
          a *= 0.5;
        }
        return v;
      }

      void main() {
        vec3 dir = normalize(vDir);
        float y = dir.y;
        float h = max(y, 0.0);
        vec2 dh = normalize(dir.xz + vec2(0.0001));
        vec2 sh = normalize(uSunDir.xz);
        float az = dot(dh, sh);
        float sunSide = smoothstep(-0.35, 1.0, az);

        vec3 horizon = mix(uHorizonCool, uHorizonSun, sunSide);
        vec3 lowMid = mix(horizon, uMid, 0.55);
        // видимая полоса неба — всего ~10° над горизонтом, поэтому градиент сжат под неё
        float t1 = smoothstep(0.0, 0.045, h);
        float t2 = smoothstep(0.028, 0.16, h);
        vec3 col = mix(horizon, lowMid, t1);
        col = mix(col, uZenith, t2);

        // тёплое зарево у горизонта на стороне солнца
        float band = exp(-h * 9.0);
        col += vec3(1.0, 0.45, 0.18) * band * pow(sunSide, 2.2) * 0.5;

        float sd = max(dot(dir, uSunDir), 0.0);
        col += vec3(1.0, 0.52, 0.22) * pow(sd, 9.0) * 0.42;
        col += vec3(1.0, 0.68, 0.36) * pow(sd, 70.0) * 1.0;
        // солнечный диск
        float disc = smoothstep(0.99972, 0.99988, sd);
        col = mix(col, vec3(2.6, 2.05, 1.35), disc);

        // облака: вытянутые полосы, подсвеченные снизу (на software-рендерере отключаются флагом)
        if (uClouds > 0.01) {
          vec2 uv = dir.xz / (max(y, 0.0) + 0.17);
          float n1 = fbm(vec2(uv.x * 0.9, uv.y * 2.6) + vec2(uTime * 0.004, 0.0));
          float n2 = fbm(vec2(uv.x * 1.9 + 4.1, uv.y * 4.8 - 1.2) + vec2(uTime * 0.006, 0.0));
          float n = n1 * 0.72 + n2 * 0.28;
          float bandC = smoothstep(0.012, 0.05, h) * (1.0 - smoothstep(0.17, 0.42, h));
          float cloud = smoothstep(0.52, 0.72, n) * bandC;
          vec3 cloudDark = vec3(0.24, 0.2, 0.29);
          vec3 cloudLit = mix(vec3(0.95, 0.48, 0.32), vec3(1.6, 0.82, 0.42), sunSide);
          vec3 cloudCol = mix(cloudDark, cloudLit, 0.35 + 0.65 * sunSide);
          cloudCol += vec3(1.0, 0.62, 0.34) * pow(sd, 6.0) * 0.9;
          col = mix(col, cloudCol, cloud * 0.78);
        }

        // дымка у самой земли — в цвет горизонта
        col = mix(col, horizon * 1.02, smoothstep(0.06, -0.02, y) * 0.9);
        // ниже горизонта — тёмная земля
        col = mix(col, vec3(0.08, 0.055, 0.04), smoothstep(0.0, -0.12, y));

        gl_FragColor = vec4(col, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `
  });
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(5200, 40, 24), material);
  mesh.frustumCulled = false;
  mesh.renderOrder = -1000;
  mesh.matrixAutoUpdate = true;
  return { mesh, uniforms, material };
}

/**
 * Дальняя гряда холмов: кольцо-занавес с зубчатым верхом и градиентом к подножию.
 * Рисуется без тумана — цвет уже «атмосферный», чтобы силуэты читались слоями.
 */
function createRidgeGeometry({ radius = 2800, baseH = 60, amp = 160, seed = 1, top = 0x8a5f60, bottom = 0x4f3a44, inner = 260, gapAngle = null, gapWidth = 0.42, gapDepth = 0.7 }) {
  const segs = 160;
  const pos = [];
  const col = [];
  const cTop = new THREE.Color(top);
  const cBot = new THREE.Color(bottom);
  const cMid = cTop.clone().lerp(cBot, 0.45);
  const heightAt = (a) => {
    const s = Math.sin(a) + Math.cos(a);
    const n = 0.5 + 0.5 * Math.sin(a * 3 + seed * 1.7);
    const n2 = 0.5 + 0.5 * Math.sin(a * 7 + seed * 2.1 + 1.3);
    const n3 = 0.5 + 0.5 * Math.sin(a * 13 + seed * 0.7 + 4.2);
    const n4 = 0.5 + 0.5 * Math.sin(a * 23 + seed * 3.1);
    const ridge = Math.pow(n * 0.52 + n2 * 0.28 + n3 * 0.14 + n4 * 0.06, 1.45);
    let h = baseH + amp * ridge;
    if (gapAngle !== null) {
      let d = a - gapAngle;
      d = ((d + Math.PI) % TAU + TAU) % TAU - Math.PI;
      h *= 1 - gapDepth * Math.exp(-(d * d) / (gapWidth * gapWidth));
    }
    return h;
  };
  const ring = (r, yAt, colAt) => {
    const arr = [];
    for (let i = 0; i <= segs; i++) {
      const a = (i / segs) * TAU;
      const y = yAt(a, r);
      arr.push({ x: Math.cos(a) * r, y, z: Math.sin(a) * r, c: colAt(a) });
    }
    return arr;
  };
  const bottomRing = ring(radius - inner, () => -40, () => cBot);
  const midRing = ring(radius - inner * 0.35, (a) => heightAt(a) * 0.52, () => cMid);
  const topRing = ring(radius, (a) => heightAt(a), () => cTop);
  const addTri = (a, b, c) => {
    pos.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z);
    col.push(a.c.r, a.c.g, a.c.b, b.c.r, b.c.g, b.c.b, c.c.r, c.c.g, c.c.b);
  };
  for (let i = 0; i < segs; i++) {
    addTri(bottomRing[i], midRing[i + 1], bottomRing[i + 1]);
    addTri(bottomRing[i], midRing[i], midRing[i + 1]);
    addTri(midRing[i], topRing[i + 1], midRing[i + 1]);
    addTri(midRing[i], topRing[i], topRing[i + 1]);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  geo.computeVertexNormals();
  return geo;
}


// ============================================================================================
// 4. Земля, периметр, вышки, дальний индустриальный силуэт
// ============================================================================================

function lw(x, z, rot, lx, lz) {
  const c = Math.cos(rot);
  const s = Math.sin(rot);
  return [x + lx * c + lz * s, z - lx * s + lz * c];
}

function buildGround(mats, tex) {
  const group = new THREE.Group();

  // Внешняя пустошь (дальше периметра)
  const outerMat = new THREE.MeshStandardMaterial({
    map: tex.dirt,
    color: 0xe4c8a4,
    roughness: 1.0,
    metalness: 0.0
  });
  const outerGeo = new THREE.PlaneGeometry(12000, 12000, 1, 1);
  outerGeo.rotateX(-HALF_PI);
  const outer = new THREE.Mesh(outerGeo, outerMat);
  outer.position.set(ARENA.width / 2, -1.6, ARENA.height / 2);
  outer.receiveShadow = true;
  group.add(outer);

  // Арена: процедурная текстура с бетоном, разметкой и следами
  const arenaMat = new THREE.MeshStandardMaterial({
    map: tex.ground,
    color: 0xffffff,
    roughness: 0.955,
    metalness: 0.0
  });
  const arenaGeo = new THREE.PlaneGeometry(ARENA.width, ARENA.height, 1, 1);
  arenaGeo.rotateX(-HALF_PI);
  const arena = new THREE.Mesh(arenaGeo, arenaMat);
  arena.position.set(ARENA.width / 2, 0, ARENA.height / 2);
  arena.receiveShadow = true;
  arena.renderOrder = 1;
  group.add(arena);

  return group;
}

// --------------------------------------------------------------------------------------------
// Мелкие пропы периметра
// --------------------------------------------------------------------------------------------

function sbSandbag(b, x, y, z, rot, mat, sx = 8.5, sy = 3.8, sz = 5) {
  b.add(new THREE.SphereGeometry(1, 7, 5), mat, { pos: [x, y, z], rot: [0, rot, 0], scale: [sx, sy, sz] });
}

function addSandbagWall(b, mats, x, z, rot, rows = 3, cols = 2) {
  b.push(x, z, rot);
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const ox = (c - (cols - 1) / 2) * 16 + (r % 2 ? 5 : 0);
      const oy = 4 + r * 6.4;
      sbSandbag(b, ox + (r % 2 ? -4 : 0), oy, 0, (r % 2 ? 0.15 : -0.1), (r + c) % 2 ? mats.sandbag : mats.sandbagDark);
    }
  }
  // второй ряд в глубину
  for (let c = 0; c < cols - 1; c++) {
    sbSandbag(b, (c - (cols - 2) / 2) * 15, 4, 7, 0.1, mats.sandbagDark);
    sbSandbag(b, (c - (cols - 2) / 2) * 15 + 2, 10, 7, -0.05, mats.sandbag);
  }
  b.pop();
}

function addCrateStack(b, mats, x, z, rot, rnd, n = 3) {
  b.push(x, z, rot);
  for (let i = 0; i < n; i++) {
    const s = 14 + rnd() * 8;
    const ox = (rnd() - 0.5) * 22;
    const oz = (rnd() - 0.5) * 12;
    const oy = s / 2 + (i > 1 ? s * 0.95 : 0);
    const rot2 = (rnd() - 0.5) * 0.5;
    b.box(s, s, s * (0.8 + rnd() * 0.3), mats.wood, ox, oy, oz, { rot: [0, rot2, 0], tint: i % 2 ? 0xd9c7a2 : 0xb7a27a });
    // тёмная окантовка
    b.box(s + 1.2, 2.2, s * 0.86, mats.woodDark, ox, oy + s * 0.42, oz, { rot: [0, rot2, 0] });
    if (i === 1) b.box(s + 1.4, 3, s * 0.9, mats.steelDark, ox, oy - s * 0.15, oz, { rot: [0, rot2, 0] });
  }
  b.pop();
}

function addTankTrap(b, mats, x, z, rot, sc = 1) {
  b.push(x, z, rot);
  const beams = [
    [0, 0, 0, 0],
    [0, 0, 2.05, 0],
    [0, 0, 1.05, 1.2]
  ];
  for (const [px, py, rz, ry] of beams) {
    b.box(4 * sc, 34 * sc, 4 * sc, mats.steel, px, 16 * sc, py, { rot: [ry, 0.2, rz], tint: 0x8a8478 });
    b.box(4.4 * sc, 6 * sc, 4.4 * sc, mats.rust, 0, 33 * sc, 0, { rot: [ry, 0.2, rz] });
  }
  b.pop();
}

function addBarrelCluster(b, mats, x, z, rot, rnd, n = 3) {
  b.push(x, z, rot);
  for (let i = 0; i < n; i++) {
    const ox = (i - (n - 1) / 2) * 21 + (rnd() - 0.5) * 4;
    const oz = (rnd() - 0.5) * 10;
    const red = rnd() < 0.7;
    const m = red ? mats.barrelRed : mats.steel;
    b.cyl(10.5, 10.5, 27, 9, m, ox, 13.5, oz, { tint: red ? 0xffffff : 0x9a9b90 });
    b.cyl(11.2, 11.2, 2.4, 9, mats.steelDark, ox, 5, oz);
    b.cyl(11.2, 11.2, 2.4, 9, mats.steelDark, ox, 22, oz);
    b.cyl(10.6, 10.6, 1.6, 9, mats.barrelTop, ox, 27.4, oz);
  }
  b.pop();
}

function addWatchtower(b, glows, x, z, rot, ry = 0) {
  b.push(x, z, rot);
  const S = ry;
  // опоры
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      b.box(6 * S, 112 * S, 6 * S, b._mats.steelDark, sx * 15 * S, 56 * S, sz * 15 * S, { tint: 0xb9b4a6 });
      b.box(9 * S, 8 * S, 9 * S, b._mats.concreteDark, sx * 15 * S, 4 * S, sz * 15 * S);
    }
  }
  // раскосы
  for (let lvl = 0; lvl < 3; lvl++) {
    const y = (22 + lvl * 30) * S;
    b.box(32 * S, 2.6 * S, 2.6 * S, b._mats.steelDark, 0, y, 16 * S);
    b.box(32 * S, 2.6 * S, 2.6 * S, b._mats.steelDark, 0, y, -16 * S);
    b.box(2.6 * S, 2.6 * S, 32 * S, b._mats.steelDark, 16 * S, y, 0);
    b.box(2.6 * S, 2.6 * S, 32 * S, b._mats.steelDark, -16 * S, y, 0);
    const dir = lvl % 2 ? 1 : -1;
    b.box(42 * S, 2.2 * S, 2.4 * S, b._mats.steelDark, 0, y + 15 * S, 16 * S, { rot: [0, 0, dir * 0.84] });
    b.box(42 * S, 2.2 * S, 2.4 * S, b._mats.steelDark, 0, y + 15 * S, -16 * S, { rot: [0, 0, -dir * 0.84] });
  }
  // площадка и ограждение
  b.box(46 * S, 4.5 * S, 46 * S, b._mats.woodDark, 0, 112 * S, 0, { tint: 0xcdb994 });
  b.box(48 * S, 2 * S, 48 * S, b._mats.steelDark, 0, 114.5 * S, 0);
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      b.box(2.4 * S, 17 * S, 2.4 * S, b._mats.steelDark, sx * 21 * S, 123 * S, sz * 21 * S);
    }
  }
  b.box(44 * S, 2 * S, 2.2 * S, b._mats.steelDark, 0, 131 * S, 21 * S);
  b.box(44 * S, 2 * S, 2.2 * S, b._mats.steelDark, 0, 131 * S, -21 * S);
  b.box(2.2 * S, 2 * S, 44 * S, b._mats.steelDark, 21 * S, 131 * S, 0);
  b.box(2.2 * S, 2 * S, 44 * S, b._mats.steelDark, -21 * S, 131 * S, 0);
  // кабина
  b.box(30 * S, 30 * S, 30 * S, b._mats.concreteWarm, 0, 131 * S, 0, { tint: 0xe0d2b4 });
  b.box(31 * S, 4 * S, 31 * S, b._mats.concreteDark, 0, 117.5 * S, 0);
  for (let i = 0; i < 4; i++) {
    const a = i * HALF_PI;
    const c = Math.cos(a);
    const s = Math.sin(a);
    b.box(24 * S, 7 * S, 1.4 * S, b._mats.lampWarm, s * 15.4 * S, 135 * S, c * 15.4 * S, { rot: [0, a, 0] });
    b.box(27 * S, 2.4 * S, 2 * S, b._mats.steelDark, s * 15.6 * S, 140 * S, c * 15.6 * S, { rot: [0, a, 0] });
  }
  // крыша-шатёр
  b.frustum(40 * S, 40 * S, 12 * S, 12 * S, 14 * S, b._mats.rustDark, 0, 146 * S, 0);
  b.box(8 * S, 5 * S, 8 * S, b._mats.steelDark, 0, 162 * S, 0);
  b.cyl(0.9 * S, 0.9 * S, 34 * S, 5, b._mats.steelDark, 0, 180 * S, 0);
  b.sphere(2.2 * S, 6, 4, b._mats.lampRed, 0, 197 * S, 0);
  // прожектор на площадке
  b.box(7 * S, 7 * S, 9 * S, b._mats.steelDark, 17 * S, 138 * S, 15 * S);
  b.cyl(4.2 * S, 5 * S, 3 * S, 9, b._mats.lamp, 18.5 * S, 138 * S, 19 * S, { rot: [HALF_PI, 0, 0] });
  // лестница
  for (let i = 0; i < 8; i++) {
    b.box(10 * S, 1.4 * S, 1.8 * S, b._mats.steelDark, -22.5 * S, (16 + i * 11) * S, 0);
  }
  b.box(1.6 * S, 100 * S, 1.6 * S, b._mats.steelDark, -26.5 * S, 58 * S, -3 * S);
  b.box(1.6 * S, 100 * S, 1.6 * S, b._mats.steelDark, -26.5 * S, 58 * S, 3 * S);
  b.pop();

  const [lx, lz] = lw(x, z, rot, 18.5, 21);
  glows.push({ x: lx, y: 138 * S, z: lz, color: 0xffc07a, size: 95 * S, opacity: 0.6, pulse: 0.15, speed: 0.7 });
  const [rx, rz] = lw(x, z, rot, 0, 0);
  glows.push({ x: rx, y: 197 * S, z: rz, color: 0xff4a2a, size: 24 * S, opacity: 0.85, pulse: 0.8, speed: 2.2 });
}

function addGatePost(b, glows, x, z, baseY = 0, h = 62) {
  b.box(11, h, 11, b._mats.concreteDark, x, baseY + h / 2, z, { tint: 0xe2d8c2 });
  b.box(13, 9, 13, b._mats.orangePainted, x, baseY + h - 12, z);
  b.box(14, 3, 14, b._mats.steelDark, x, baseY + h + 1, z);
  b.sphere(3, 6, 5, b._mats.lampRed, x, baseY + h + 8, z);
  glows.push({ x, y: baseY + h + 9, z, color: 0xff4426, size: 46, opacity: 0.75, pulse: 0.55, speed: 2.6 });
}

function addFloodlight(b, glows, mats, x, z, rot = 0) {
  b.push(x, z, rot);
  b.cyl(1.9, 2.8, 88, 6, mats.steelDark, 0, 44, 0);
  b.box(30, 2.6, 2.6, mats.steelDark, 0, 88, 0);
  for (const sx of [-10, 10]) {
    b.box(9, 6, 8, mats.steelDark, sx, 85, 0);
    b.box(7, 3.4, 1.6, mats.lamp, sx, 84, 4.2, { rot: [0.35, 0, 0] });
  }
  b.pop();
  const [wx, wz] = lw(x, z, rot, 0, 3);
  glows.push({ x: wx, y: 84, z: wz, color: 0xffc27c, size: 72, opacity: 0.5, pulse: 0.08, speed: 0.8 });
}

function addFarIndustry(b, glows, plumes, wireSegs) {
  const M = b._mats;

  // ---- подвесной кран-портал ----
  {
    const x = 560, z = -390, rot = 0.16, S = 1.1;
    b.push(x, z, rot);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) b.box(10 * S, 160 * S, 10 * S, M.farSteel, sx * 44 * S, 80 * S, sz * 36 * S, { tint: 0xc2b3a4 });
    for (const sz of [-1, 1]) {
      b.box(108 * S, 6 * S, 6 * S, M.farSteel, 0, 72 * S, sz * 36 * S);
      b.box(124 * S, 5 * S, 5 * S, M.farSteel, 0, 70 * S, sz * 36 * S, { rot: [0, 0, 0.62] });
      b.box(124 * S, 5 * S, 5 * S, M.farSteel, 0, 70 * S, sz * 36 * S, { rot: [0, 0, -0.62] });
    }
    b.box(120 * S, 13 * S, 86 * S, M.farRust, 0, 166 * S, 0, { tint: 0xbf9a86 });
    b.box(24 * S, 22 * S, 26 * S, M.farRust, 36 * S, 178 * S, 0, { tint: 0xd0b49a });
    b.box(5 * S, 76 * S, 5 * S, M.farSteel, 28 * S, 222 * S, 0);
    b.box(5 * S, 76 * S, 5 * S, M.farSteel, 28 * S, 222 * S, 0, { rot: [0, 0, -0.35] });
    b.box(260 * S, 10 * S, 13 * S, M.farRust, 92 * S, 190 * S, 0, { tint: 0xc8a58c });
    b.box(64 * S, 22 * S, 28 * S, M.farDark, -42 * S, 180 * S, 0);
    b.box(12 * S, 9 * S, 48 * S, M.farSteel, 22 * S, 186 * S, 0);
    b.box(2 * S, 70 * S, 2 * S, M.farDark, 172 * S, 156 * S, 0);
    b.box(9 * S, 12 * S, 9 * S, M.farDark, 172 * S, 118 * S, 0);
    b.box(3 * S, 30 * S, 3 * S, M.farRust, 172 * S, 138 * S, 0);
    b.box(18 * S, 4 * S, 14 * S, M.farRust, 172 * S, 192 * S, 0);
    b.box(20 * S, 5 * S, 6 * S, M.orangePainted, 222 * S, 190 * S, 0);
    b.sphere(3.2 * S, 6, 5, M.lampRed, 28 * S, 263 * S, 0);
    b.pop();
    const [gx, gz] = lw(x, z, rot, 28 * S, 0);
    glows.push({ x: gx, y: 263 * S, z: gz, color: 0xff4a2a, size: 38, opacity: 0.8, pulse: 0.7, speed: 1.9 });
  }

  // ---- радиомачта ----
  {
    const x = 1760, z = -500;
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      b.box(4.5, 372, 4.5, M.farSteel, x + sx * 9, 186, z + sz * 9, { rot: [sz * 0.024, 0, -sx * 0.024], tint: 0xb8a79c });
    }
    for (let i = 1; i <= 9; i++) {
      const y = i * 38;
      const sp = 9 - i * 0.5;
      b.box(sp * 2, 2.6, 2.6, M.farSteel, x, y, z - sp);
      b.box(sp * 2, 2.6, 2.6, M.farSteel, x, y, z + sp);
      b.box(2.6, 2.6, sp * 2, M.farSteel, x - sp, y, z);
      b.box(2.6, 2.6, sp * 2, M.farSteel, x + sp, y, z);
      if (i % 2 === 0) {
        b.box(sp * 2.8, 1.9, 1.9, M.farSteel, x, y - 19, z, { rot: [0, 0, 0.78] });
        b.box(1.9, 1.9, sp * 2.8, M.farSteel, x, y - 19, z, { rot: [0.78, 0, 0] });
      }
    }
    b.box(20, 3.5, 20, M.farRust, x, 374, z);
    b.cyl(0.7, 1.2, 34, 4, M.farSteel, x, 392, z);
    b.sphere(3, 6, 5, M.lampRed, x, 412, z);
    glows.push({ x, y: 412, z, color: 0xff4a2a, size: 40, opacity: 0.85, pulse: 0.8, speed: 2.3 });
    // растяжки
    for (const [dx, dz] of [[-84, 40], [84, 40], [-70, -60], [70, -60]]) {
      wireSegs.push(x + 2, 300, z, x + dx, 8, z + dz);
    }
  }

  // ---- дымовые трубы + цеха ----
  function chimney(x, z, h, rBot, rTop, plumeScale, seed) {
    const bx = x - 24;
    b.box(128, 46, 66, M.farConcrete, bx, 23, z, { tint: 0xa89688 });
    b.box(134, 6, 72, M.farRust, bx, 48, z, { tint: 0x9c7c6c });
    // пилообразная крыша
    for (let i = 0; i < 4; i++) b.box(30, 9, 66, M.farDark, bx - 48 + i * 31, 55, z, { rot: [0, 0, 0.42] });
    for (let i = 0; i < 5; i++) b.box(7, 6, 1.2, M.lampWarm, bx - 40 + i * 19, 27, z + 33.4);
    // труба
    b.cyl(rTop, rBot, h, 12, M.farConcrete, x, h / 2, z, { tint: 0xb6a596 });
    b.cyl(rTop * 1.16, rBot * 1.08, 8, 12, M.farRust, x, h - 2, z);
    for (const fy of [0.66, 0.86]) {
      const rr = lerp(rBot, rTop, fy) + 0.7;
      b.cyl(rr, rr + 0.8, 9, 12, M.orangePainted, x, h * fy, z);
    }
    b.cyl(rTop * 1.26, rTop * 1.18, 10, 12, M.farDark, x, h * 0.92, z);
    b.box(2.2, h * 0.8, 2.2, M.farSteel, x + 0.5, h * 0.42, z + rBot + 2, { tint: 0x8c7a6c });
    glows.push({ x, y: h + 6, z, color: 0xff5a30, size: 22, opacity: 0.7, pulse: 0.5, speed: 1.6 });
    plumes.push({ x, y: h + 10, z, scale: plumeScale, rate: 1.05 + seed * 0.08, life: 9.5, drift: 26 + seed * 6, rise: 15 });
  }
  chimney(900, -570, 300, 23, 13, 1.15, 1);
  chimney(1585, -620, 252, 20, 12, 1.0, 2);

  // ---- водонапорная башня ----
  {
    const x = 2210, z = -300;
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      b.box(7, 178, 7, M.farSteel, x + sx * 27, 89, z + sz * 27, { rot: [sz * 0.06, 0, -sx * 0.06], tint: 0xb5a698 });
      b.box(4, 70, 4, M.farSteel, x + sx * 29 + (sx > 0 ? -4 : 4), 40, z + sz * 28, { rot: [0, 0, sx * 0.42] });
    }
    for (const y of [60, 120, 176]) {
      b.box(66, 3.2, 3.2, M.farSteel, x, y, z - 25);
      b.box(66, 3.2, 3.2, M.farSteel, x, y, z + 25);
      b.box(3.2, 3.2, 66, M.farSteel, x - 25, y, z);
      b.box(3.2, 3.2, 66, M.farSteel, x + 25, y, z);
    }
    b.cyl(45, 45, 62, 16, M.farConcrete, x, 212, z, { tint: 0xd0b8a2 });
    b.cyl(46, 46, 7, 16, M.orangePainted, x, 232, z, { tint: 0xd9a06a });
    b.cone(47, 26, 16, M.farRust, x, 255, z, { tint: 0xb58c7a });
    b.cyl(0.8, 0.8, 26, 4, M.farSteel, x, 280, z);
    b.sphere(2.6, 6, 5, M.lampRed, x, 295, z);
    glows.push({ x, y: 295, z, color: 0xff4a2a, size: 34, opacity: 0.8, pulse: 0.7, speed: 2.0 });
  }

  // ---- РЛС на башне ----
  {
    const x = 1400, z = -262;
    b.box(58, 40, 52, M.farConcrete, x, 20, z, { tint: 0xbaa899 });
    b.box(64, 5, 58, M.farRust, x, 44, z);
    b.frustum(30, 28, 15, 15, 86, M.farSteel, x, 46, z, { tint: 0xb3a294 });
    b.box(26, 6, 26, M.farDark, x, 134, z);
    b.cyl(4, 4.6, 14, 8, M.farSteel, x, 140, z);
    // наклонная тарелка
    b.add(new THREE.SphereGeometry(32, 18, 7, 0, TAU, 0, Math.PI * 0.42), M.steelLight, {
      pos: [x, 168, z - 4], rot: [-0.75, 0.4, 0], scale: [1, 0.42, 1], tint: 0x8d8170
    });
    b.box(3, 3, 34, M.farSteel, x + 4, 170, z - 16, { rot: [-0.75, 0.4, 0] });
    b.sphere(3, 6, 5, M.lampRed, x - 9, 146, z + 6);
    glows.push({ x: x - 9, y: 146, z: z + 6, color: 0xff4a2a, size: 30, opacity: 0.8, pulse: 0.7, speed: 2.4 });
  }

  // ---- склады/ангары ----
  function hangar(x, z, w, h, d, rot, tint) {
    b.push(x, z, rot);
    b.box(w, h, d, M.farConcrete, 0, h / 2, 0, { tint });
    b.box(w + 8, 5, d + 8, M.farRust, 0, h + 2, 0, { tint: 0xb08c7c });
    for (let i = 0; i < 4; i++) {
      b.box(17, 7, d * 0.92, M.farDark, -w / 2 + 22 + i * ((w - 44) / 3), h + 8, 0, { rot: [0, 0, 0.5] });
    }
    b.box(w * 0.38, h * 0.66, 3, M.farDark, 0, h * 0.36, d / 2 + 2);
    b.box(w * 0.42, 5, 4, M.orangePainted, 0, h * 0.74, d / 2 + 2.5);
    for (let i = 0; i < 4; i++) b.box(7, 5, 1.4, M.lampWarm, -w * 0.32 + i * (w * 0.64 / 3), h * 0.8, d / 2 + 2.4);
    b.pop();
  }
  hangar(350, -318, 176, 58, 74, 0.08, 0xb4a08e);
  hangar(1990, -372, 190, 62, 78, -0.1, 0xae9a86);

  // ---- элеватор/силосы ----
  for (const [sx, sz, sh] of [[620, -720, 128], [668, -728, 104], [710, -712, 140]]) {
    b.cyl(23, 23, sh, 14, M.farConcrete, sx, sh / 2 + 8, sz, { tint: 0xc0ad9a });
    b.cone(24, 20, 14, M.farRust, sx, sh + 18, sz, { tint: 0xa98878 });
    b.cyl(23.6, 23.6, 7, 14, M.orangePainted, sx, sh * 0.72, sz, { tint: 0xc9a47c });
  }
  b.box(150, 26, 30, M.farSteel, 660, 13, -690, { tint: 0x9c8d82 });

  // ---- опоры ЛЭП и провода (вдоль северной стороны) ----
  const pylons = [[170, -124], [900, -134], [1640, -128], [2330, -122]];
  for (const [px, pz] of pylons) {
    b.push(px, pz, 0);
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        b.box(4.4, 152, 4.4, M.farSteel, sx * 9, 76, sz * 11, { rot: [0, 0, -sx * 0.03] });
      }
    }
    for (let i = 0; i < 5; i++) {
      const y = 28 + i * 27;
      b.box(22, 2.4, 2.4, M.farSteel, 0, y, -9);
      b.box(22, 2.4, 2.4, M.farSteel, 0, y, 9);
      b.box(2.4, 2.4, 24, M.farSteel, 0, y, 0);
    }
    b.box(76, 4.6, 5, M.farSteel, 0, 128, 0);
    b.box(56, 4.2, 5, M.farSteel, 0, 112, 0);
    b.box(26, 4.6, 5, M.farSteel, 0, 150, 0);
    b.cyl(1.4, 2.2, 12, 5, M.farSteel, 32, 121, 0);
    b.cyl(1.4, 2.2, 12, 5, M.farSteel, -32, 121, 0);
    b.pop();
  }
  for (let i = 0; i < pylons.length - 1; i++) {
    const [ax, az] = pylons[i];
    const [bx, bz] = pylons[i + 1];
    for (const [dy, off] of [[135, -31], [135, 31], [118, -23], [118, 23], [154, 0]]) {
      let px = ax + off;
      let py = dy;
      let pz = az;
      for (let s = 1; s <= 6; s++) {
        const t = s / 6;
        const nx = ax + (bx - ax) * t + off;
        const ny = dy - Math.sin(t * Math.PI) * 13;
        const nz = az + (bz - az) * t;
        wireSegs.push(px, py, pz, nx, ny, nz);
        px = nx;
        py = ny;
        pz = nz;
      }
    }
  }

  // ---- южный/боковые силуэты (для орбиты) ----
  b.cyl(34, 38, 78, 12, M.farConcrete, -280, 39, 620, { tint: 0xb09c8c });
  b.cone(36, 20, 12, M.farRust, -280, 88, 620, { tint: 0xa58678 });
  b.box(90, 44, 60, M.farConcrete, 2700, 22, 700, { tint: 0xb39e8c });
  b.box(94, 6, 64, M.farRust, 2700, 46, 700, { tint: 0xa98a78 });
  b.cyl(24, 26, 190, 10, M.farConcrete, 2680, 95, 700, { tint: 0xb29f8f });
  b.sphere(3, 6, 5, M.lampRed, 2680, 195, 700);
  glows.push({ x: 2680, y: 195, z: 700, color: 0xff4a2a, size: 32, opacity: 0.75, pulse: 0.7, speed: 2.1 });
  plumes.push({ x: 2680, y: 200, z: 700, scale: 0.8, rate: 1.6, life: 9, drift: 20, rise: 14 });
  b.box(140, 48, 68, M.farConcrete, 1200, 24, 2140, { tint: 0xa99684 });
  for (const sx of [1100, 1140, 1180, 1220, 1260, 1300]) {
    b.cyl(15, 18, 86 + (sx % 40), 10, M.farConcrete, sx, 70, 2150, { tint: 0xb19f8f });
    b.cone(16, 14, 10, M.farRust, sx, 121, 2150, { tint: 0xa08070 });
  }
}

/**
 * Собирает весь статичный мир: периметр, вышки, реквизит, дальний силуэт, холмы.
 * Возвращает группу и метаданные (светящиеся точки, источники дыма, провода).
 */
function buildScenery(mats, tex) {
  const near = new GeoBuilder();
  near._mats = mats;
  const far = new GeoBuilder();
  far._mats = mats;
  const glows = [];
  const plumes = [];
  const wireSegs = [];
  const rnd = mulberry32(20241207);

  // ---------- периметр: бордюр, столбы, колючка ----------
  const X0 = -26;
  const X1 = ARENA.width + 26;
  const Z0 = -26;
  const Z1 = ARENA.height + 26;

  function fenceSide(ax, az, bx, bz) {
    const len = Math.hypot(bx - ax, bz - az);
    const horizontal = Math.abs(bx - ax) > Math.abs(bz - az);
    const dx = (bx - ax) / len;
    const dz = (bz - az) / len;
    const nPosts = Math.round(len / 80);
    const postPos = [];
    for (let i = 0; i <= nPosts; i++) {
      const t = i / nPosts;
      const px = ax + dx * len * t;
      const pz = az + dz * len * t;
      postPos.push([px, pz]);
      near.box(2.6, 48, 2.6, mats.steelDark, px, 24, pz, { tint: 0xb5ada0 });
      near.box(4.4, 2.2, 4.4, mats.rust, px, 49, pz);
      near.box(3.2, 6, 0.9, mats.orangePainted, px, 37, pz, { rot: [0, horizontal ? 0 : HALF_PI, 0] });
    }
    // сетка/колючка: 3 нити с провисом
    for (let i = 0; i < postPos.length - 1; i++) {
      const [ax2, az2] = postPos[i];
      const [bx2, bz2] = postPos[i + 1];
      for (const h of [20, 31, 42]) {
        let px = ax2;
        let py = h;
        let pz = az2;
        for (let s = 1; s <= 4; s++) {
          const t = s / 4;
          const nx = ax2 + (bx2 - ax2) * t;
          const ny = h - Math.sin(t * Math.PI) * 3.2 + (s % 2 ? 1.1 : -0.7);
          const nz = az2 + (bz2 - az2) * t;
          wireSegs.push(px, py, pz, nx, ny, nz);
          px = nx;
          py = ny;
          pz = nz;
        }
      }
    }
    // бетонные блоки-бордюр
    const nBlocks = Math.round(len / 42);
    for (let i = 0; i < nBlocks; i++) {
      const t = (i + 0.5) / nBlocks;
      const px = ax + dx * len * t;
      const pz = az + dz * len * t;
      const w = 38;
      if (horizontal) {
        near.box(w, 13, 13, mats.concreteDark, px, 6.5, pz, { tint: i % 2 ? 0xd8cfbe : 0xbdb4a4 });
        if (i % 5 === 2) near.box(w - 8, 1.8, 9, mats.hazardYellow, px, 13.8, pz);
      } else {
        near.box(13, 13, w, mats.concreteDark, px, 6.5, pz, { tint: i % 2 ? 0xd8cfbe : 0xbdb4a4 });
        if (i % 5 === 2) near.box(9, 1.8, w - 8, mats.hazardYellow, px, 13.8, pz);
      }
    }
  }
  fenceSide(X0, Z0, X1, Z0);
  fenceSide(X0, Z1, X1, Z1);
  fenceSide(X0, Z0, X0, Z1);
  fenceSide(X1, Z0, X1, Z1);

  // ворота: парные бетонные пилоны с красными маяками
  addGatePost(near, glows, 1146, Z0 - 2);
  addGatePost(near, glows, 1254, Z0 - 2);
  addGatePost(near, glows, 1146, Z1 + 2);
  addGatePost(near, glows, 1254, Z1 + 2);
  addGatePost(near, glows, X0 - 2, 850);
  addGatePost(near, glows, X0 - 2, 950);
  addGatePost(near, glows, X1 + 2, 850);
  addGatePost(near, glows, X1 + 2, 950);

  // ---------- вышки наблюдения ----------
  addWatchtower(near, glows, -72, -72, 0.78, 1.0);
  addWatchtower(near, glows, ARENA.width + 72, -72, -0.78, 1.0);
  addWatchtower(near, glows, -72, ARENA.height + 72, 2.36, 1.0);
  addWatchtower(near, glows, ARENA.width + 72, ARENA.height + 72, -2.36, 1.0);
  addWatchtower(near, glows, 1200, -92, 0, 1.02);
  addWatchtower(near, glows, 1200, ARENA.height + 92, Math.PI, 1.02);

  // ---------- прожекторы ----------
  for (const [fx, fz, fr] of [[300, -44, 0], [760, -44, 0], [1640, -44, 0], [2100, -44, 0], [-44, 420, HALF_PI], [-44, 1380, HALF_PI], [2444, 420, -HALF_PI], [2444, 1380, -HALF_PI], [760, 1844, Math.PI], [1640, 1844, Math.PI]]) {
    addFloodlight(near, glows, mats, fx, fz, fr);
  }

  // ---------- мешки, ящики, бочки, ежи, шины (вне арены) ----------
  addSandbagWall(near, mats, 480, -46, 0, 3, 2);
  addSandbagWall(near, mats, 990, -46, 0, 2, 2);
  addSandbagWall(near, mats, 1420, -46, 0, 3, 2);
  addSandbagWall(near, mats, 1950, -46, 0, 2, 2);
  addSandbagWall(near, mats, -50, 560, HALF_PI, 3, 2);
  addSandbagWall(near, mats, -50, 1220, HALF_PI, 2, 2);
  addSandbagWall(near, mats, 2450, 600, -HALF_PI, 2, 2);
  addSandbagWall(near, mats, 2450, 1240, -HALF_PI, 3, 2);
  addSandbagWall(near, mats, 560, 1850, Math.PI, 2, 2);
  addSandbagWall(near, mats, 880, 1850, Math.PI, 3, 2);
  addSandbagWall(near, mats, 1720, 1850, Math.PI, 2, 2);
  addCrateStack(near, mats, 640, -50, 0.1, rnd, 3);
  addCrateStack(near, mats, 1830, -48, -0.15, rnd, 3);
  addCrateStack(near, mats, -52, 1040, HALF_PI, rnd, 2);
  addCrateStack(near, mats, 2452, 400, -HALF_PI, rnd, 3);
  addCrateStack(near, mats, 2000, 1850, Math.PI, rnd, 2);
  addCrateStack(near, mats, 330, 1850, Math.PI, rnd, 3);
  addBarrelCluster(near, mats, 880, -48, 0, rnd, 3);
  addBarrelCluster(near, mats, 1540, -48, 0, rnd, 2);
  addBarrelCluster(near, mats, -50, 720, 0, rnd, 3);
  addBarrelCluster(near, mats, 2452, 1080, 0, rnd, 2);
  addBarrelCluster(near, mats, 1280, 1850, 0, rnd, 3);
  for (const [tx, tz, tr] of [[220, -50, 0.2], [1340, -50, -0.3], [2320, 1320, 0.4], [-50, 1700, 0.1], [2280, 1850, 0.3], [1440, 1850, -0.2]]) {
    addTankTrap(near, mats, tx, tz, tr, 1.1);
  }

  // шины и ящики у ворот
  for (const [tx, tz] of [[1120, -46], [1280, -46], [-46, 822], [2448, 978]]) {
    for (let i = 0; i < 3; i++) near.cyl(9.5, 9.5, 6.5, 10, mats.rubber, tx, 3.5 + i * 6.6, tz, { tint: 0xffffff });
  }

  // ---------- земляные валы, камни, кусты ----------
  for (let i = 0; i < 46; i++) {
    const side = i % 4;
    let mx;
    let mz;
    if (side === 0) {
      mx = rnd() * ARENA.width;
      mz = -90 - rnd() * 170;
    } else if (side === 1) {
      mx = rnd() * ARENA.width;
      mz = ARENA.height + 90 + rnd() * 150;
    } else if (side === 2) {
      mx = -90 - rnd() * 160;
      mz = rnd() * ARENA.height;
    } else {
      mx = ARENA.width + 90 + rnd() * 170;
      mz = rnd() * ARENA.height;
    }
    if (mz < -200 && mx > 100 && mx < 2350) continue; // не лезем в индустриальную зону
    const rx = 70 + rnd() * 140;
    const rz = 50 + rnd() * 90;
    const ry = 9 + rnd() * 24;
    near.add(new THREE.SphereGeometry(1, 12, 7, 0, TAU, 0, HALF_PI), rnd() < 0.5 ? mats.earth : mats.earthDark, {
      pos: [mx, -3, mz], scale: [rx, ry, rz], tint: rnd() < 0.5 ? 0xc9ae86 : 0xa98e6a
    });
  }
  for (let i = 0; i < 110; i++) {
    const side = i % 4;
    let rx2;
    let rz2;
    if (side === 0) {
      rx2 = rnd() * ARENA.width;
      rz2 = -46 - rnd() * 120;
    } else if (side === 1) {
      rx2 = rnd() * ARENA.width;
      rz2 = ARENA.height + 46 + rnd() * 120;
    } else if (side === 2) {
      rx2 = -46 - rnd() * 120;
      rz2 = rnd() * ARENA.height;
    } else {
      rx2 = ARENA.width + 46 + rnd() * 120;
      rz2 = rnd() * ARENA.height;
    }
    const s = 4 + rnd() * 11;
    near.add(new THREE.DodecahedronGeometry(1, 0), rnd() < 0.6 ? mats.concreteDark : mats.earthDark, {
      pos: [rx2, s * 0.35, rz2], rot: [rnd() * 3, rnd() * 6, rnd() * 3], scale: [s, s * (0.55 + rnd() * 0.5), s * (0.7 + rnd() * 0.4)],
      tint: rnd() < 0.5 ? 0xcabfa8 : 0x9c8f79
    });
  }
  // сухой кустарник
  for (let i = 0; i < 80; i++) {
    const side = i % 4;
    let bx2;
    let bz2;
    if (side === 0) {
      bx2 = rnd() * ARENA.width;
      bz2 = -40 - rnd() * 150;
    } else if (side === 1) {
      bx2 = rnd() * ARENA.width;
      bz2 = ARENA.height + 40 + rnd() * 150;
    } else if (side === 2) {
      bx2 = -40 - rnd() * 150;
      bz2 = rnd() * ARENA.height;
    } else {
      bx2 = ARENA.width + 40 + rnd() * 150;
      bz2 = rnd() * ARENA.height;
    }
    const s = 5 + rnd() * 9;
    near.add(new THREE.IcosahedronGeometry(1, 0), rnd() < 0.5 ? mats.scrub : mats.scrubDry, {
      pos: [bx2, s * 0.7, bz2], rot: [rnd(), rnd() * 6, rnd()], scale: [s * 1.2, s * (0.8 + rnd() * 0.5), s * 1.1],
      tint: rnd() < 0.5 ? 0xc7bc92 : 0xa89a70
    });
  }

  // ---------- дальний индустриальный силуэт ----------
  addFarIndustry(far, glows, plumes, wireSegs);

  // ---------- сборка ----------
  const group = new THREE.Group();
  group.add(near.build(mats, { castShadow: true, receiveShadow: true }));
  group.add(far.build(mats, { castShadow: false, receiveShadow: false }));

  // провода
  if (wireSegs.length) {
    const wg = new THREE.BufferGeometry();
    wg.setAttribute('position', new THREE.Float32BufferAttribute(wireSegs, 3));
    const wl = new THREE.LineSegments(wg, new THREE.LineBasicMaterial({ color: 0x2c2622, transparent: true, opacity: 0.85 }));
    wl.frustumCulled = false;
    group.add(wl);
  }

  // холмы: два слоя атмосферной перспективы
  const ridgeMat = new THREE.MeshBasicMaterial({ vertexColors: true, fog: false, side: THREE.DoubleSide });
  const sunGap = Math.atan2(SUN_DIR_SKY.z, SUN_DIR_SKY.x);
  const farRidge = new THREE.Mesh(createRidgeGeometry({ radius: 4300, baseH: 64, amp: 330, seed: 2.3, top: 0xa2726c, bottom: 0x805b61, inner: 500, gapAngle: sunGap, gapWidth: 0.4, gapDepth: 0.72 }), ridgeMat);
  farRidge.renderOrder = -20;
  farRidge.frustumCulled = false;
  group.add(farRidge);
  const nearRidge = new THREE.Mesh(createRidgeGeometry({ radius: 3350, baseH: 22, amp: 198, seed: 5.1, top: 0x5d434e, bottom: 0x3c2f39, inner: 360, gapAngle: sunGap, gapWidth: 0.32, gapDepth: 0.74 }), ridgeMat);
  nearRidge.renderOrder = -10;
  nearRidge.frustumCulled = false;
  group.add(nearRidge);

  return { group, glows, plumes, wireSegs };
}


// ============================================================================================
// 5. Укрытия: командные пункты, контейнеры, бетонные барьеры, топливные баки
// ============================================================================================

function hashString(s) {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0;
  return Math.abs(h);
}

function makeDecalMaterial(map, { opacity = 1, transparent = true, side = THREE.FrontSide, depthWrite = false, blending = THREE.NormalBlending } = {}) {
  return new THREE.MeshBasicMaterial({
    map,
    transparent,
    opacity,
    side,
    depthWrite,
    blending,
    polygonOffset: true,
    polygonOffsetFactor: -4,
    polygonOffsetUnits: -4,
    toneMapped: true
  });
}

function addDecal(parent, tex, w, h, x, y, z, rotY = 0, opts = {}) {
  const mat = makeDecalMaterial(tex, opts);
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
  mesh.position.set(x, y, z);
  mesh.rotation.y = rotY;
  mesh.renderOrder = 3;
  parent.add(mesh);
  return mesh;
}

// --------------------------------------------------------------------------------------------
// Командный пункт
// --------------------------------------------------------------------------------------------

function buildBunker(ob, { mats, tex, glows }) {
  const w = ob.w || 150;
  const d = ob.h || 150;
  const isMain = ob.id === 'bunker-center' || (w >= 140 && d >= 140);
  const isLong = d > w * 1.25;
  const L = isMain ? 150 : 120;
  const D = isMain ? 150 : 240;
  const H1 = 52; // нижний блок
  const H2 = 56; // верхний блок
  const roofY = 8 + H1 + 4 + H2; // ≈ 120

  const b = new GeoBuilder();
  const tint = (hex) => hex;

  // основание и ступени
  b.frustum(L + 28, D + 28, L + 14, D + 14, 8, mats.concreteDark, 0, 0, 0, { tint: 0xcfc5b0 });
  b.box(L + 18, 4, D + 18, mats.concreteWarm, 0, 9, 0, { tint: 0xd8ceb8 });

  // нижний блок (слегка сужается кверху)
  b.frustum(L * 0.96, D * 0.96, L * 0.9, D * 0.9, H1, mats.concrete, 0, 8, 0, { tint: 0xf2ead8 });
  // угловые контрфорсы
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    b.frustum(26, 26, 15, 15, H1 - 4, mats.concreteDark, sx * (L * 0.43), 8, sz * (D * 0.43), { tint: 0xe0d6c2 });
    b.box(9, 6, 9, mats.steelDark, sx * (L * 0.43), 8 + H1 - 2, sz * (D * 0.43));
  }
  // поясок-карниз
  b.box(L * 0.94, 7, D * 0.94, mats.concreteLight, 0, 8 + H1 + 3.5, 0, { tint: 0xf6eedc });
  b.box(L * 0.955, 2.6, D * 0.955, mats.steelDark, 0, 8 + H1, 0, { tint: 0x8c8678 });

  // верхний блок
  const upperBottom = 8 + H1 + 7;
  b.frustum(L * 0.88, D * 0.88, L * 0.7, D * 0.7, H2 - 6, mats.concrete, 0, upperBottom, 0, { tint: 0xf0e7d3 });
  // рёбра жёсткости на верхнем блоке
  for (const sx of [-1, 1]) {
    b.box(7, H2 - 12, 10, mats.concreteDark, sx * (L * 0.355), upperBottom + (H2 - 6) / 2, D * 0.34, { rot: [0, 0, sx * 0.16], tint: 0xd8cebb });
    b.box(7, H2 - 12, 10, mats.concreteDark, sx * (L * 0.355), upperBottom + (H2 - 6) / 2, -D * 0.34, { rot: [0, 0, sx * 0.16], tint: 0xd8cebb });
  }

  // крыша: плита, парапет, рёбра
  b.box(L * 0.74, 5, D * 0.74, mats.concreteDark, 0, roofY + 2.5, 0, { tint: 0xd9cfbc });
  const rw = L * 0.74;
  const rd = D * 0.74;
  for (const sz of [-1, 1]) b.box(rw, 9, 6, mats.concrete, 0, roofY + 8, sz * (rd / 2 - 3), { tint: 0xe7dfcc });
  for (const sx of [-1, 1]) b.box(6, 9, rd, mats.concrete, sx * (rw / 2 - 3), roofY + 8, 0, { tint: 0xe7dfcc });
  // оранжевая полоса на парапете (юг, лицом к игроку)
  b.box(rw * 0.42, 5, 1.8, mats.orangePainted, 0, roofY + 8, rd / 2 - 0.4);
  b.box(rw * 0.16, 5, 1.8, mats.hazardDark, -rw * 0.31, roofY + 8, rd / 2 - 0.4);
  b.box(rw * 0.16, 5, 1.8, mats.hazardDark, rw * 0.31, roofY + 8, rd / 2 - 0.4);

  // --- дверь (южная стена, +Z) ---
  const doorZ = D * 0.461;
  // рама
  b.box(38, 6, 8, mats.concreteLight, 0, 47, doorZ + 1.4, { tint: 0xf2ead8 });
  b.box(6, 42, 8, mats.concreteLight, -19, 25, doorZ + 1.2, { tint: 0xeee6d2 });
  b.box(6, 42, 8, mats.concreteLight, 19, 25, doorZ + 1.2, { tint: 0xeee6d2 });
  // дверное полотно
  b.box(28, 36, 4, mats.steelDark, 0, 25, doorZ + 2.6, { tint: 0x9aa09a });
  b.box(13.5, 34, 1.6, mats.steel, -7, 25, doorZ + 4.8, { tint: 0x8e958f });
  b.box(13.5, 34, 1.6, mats.steel, 7, 25, doorZ + 4.8, { tint: 0x8e958f });
  b.box(28, 3.2, 5.6, mats.hazardYellow, 0, 8, doorZ + 3);
  for (let i = 0; i < 8; i++) {
    b.box(3.4, 3.4, 5.9, mats.hazardDark, -12.25 + i * 3.5, 8, doorZ + 3.05);
  }
  b.box(1.6, 9, 1.8, mats.steelLight, 9, 25, doorZ + 5.8, { tint: 0xf0eee6 });
  for (let i = 0; i < 3; i++) b.box(22, 1.2, 1.4, mats.steel, 0, 16 + i * 9, doorZ + 5.5);
  // лампа над дверью
  b.box(9, 3.4, 5, mats.steelDark, 0, 50.5, doorZ + 4);
  b.box(6.5, 2.4, 1.8, mats.lampWarm, 0, 50.2, doorZ + 6.8);
  glows.push({ x: 0, y: 50, z: doorZ + 9, color: 0xffc178, size: 42, opacity: 0.62, pulse: 0.08, speed: 0.8, local: true });

  // --- бойницы ---
  const slitY = upperBottom + 20;
  const slitZ = D * 0.5 * (0.88 - 0.18 * ((slitY - upperBottom) / (H2 - 6))) + 1.2;
  for (const sx of [-1, 0, 1]) {
    if (isLong && sx === 0) continue;
    b.box(21, 8.5, 2.4, mats.steelDark, sx * L * 0.2, slitY, slitZ, { tint: 0x6f6f68 });
    b.box(17, 4.6, 1.4, mats.lampWarm, sx * L * 0.2, slitY, slitZ + 1.6);
    b.box(24, 2, 3, mats.concreteDark, sx * L * 0.2, slitY + 6, slitZ + 0.6, { tint: 0xbfb6a2 });
  }
  // боковые бойницы
  for (const sx of [-1, 1]) {
    const slitX = L * 0.5 * (0.88 - 0.18 * ((slitY - upperBottom) / (H2 - 6))) + 1.2;
    for (const sz of [-0.22, 0.22]) {
      b.box(2.4, 8.5, 19, mats.steelDark, sx * slitX, slitY, sz * D, { tint: 0x6f6f68 });
      b.box(1.4, 4.6, 15, mats.lampWarm, sx * (slitX + 1.4), slitY, sz * D);
    }
  }
  // наклонные броневые козырьки над бойницами
  b.box(L * 0.62, 3.4, 12, mats.concreteDark, 0, slitY + 12, slitZ + 2, { rot: [0.32, 0, 0], tint: 0xd4cab6 });

  // --- трубы и вентиляция ---
  const pipeX = L * 0.452;
  for (const sz of [-0.2, 0.12]) {
    b.cyl(2.8, 2.8, 62, 7, mats.rust, pipeX + 1, 50, sz * D, { tint: 0xd9a888 });
    b.cyl(3.4, 3.4, 3, 7, mats.steelDark, pipeX + 1, 19, sz * D);
    b.cyl(3.4, 3.4, 3, 7, mats.steelDark, pipeX + 1, 80, sz * D);
    b.box(10, 6, 5, mats.steelDark, pipeX - 1, 70, sz * D);
  }
  // венткороб
  b.box(12, 22, 18, mats.steelDark, -L * 0.43, 66, -D * 0.2, { tint: 0x7c807a });
  for (let i = 0; i < 4; i++) b.box(12.8, 2, 15, mats.steel, -L * 0.43, 58 + i * 5, -D * 0.2, { tint: 0x9a9d95 });

  // --- крыша: техника ---
  // кондиционер
  b.box(27, 12, 19, mats.steel, -rw * 0.2, roofY + 11, -rd * 0.12, { tint: 0xb0b3aa });
  b.cyl(7.5, 7.5, 3, 10, mats.steelDark, -rw * 0.2, roofY + 18.5, -rd * 0.12);
  b.cyl(5, 5, 1.6, 8, mats.lampWhite, -rw * 0.2, roofY + 20.4, -rd * 0.12);
  // вентиляционные грибки
  for (const [vx, vz] of [[rw * 0.22, -rd * 0.18], [-rw * 0.05, rd * 0.22], [rw * 0.25, rd * 0.1]]) {
    b.cyl(5.5, 6, 13, 9, mats.steelDark, vx, roofY + 11.5, vz, { tint: 0x8c8f87 });
    b.cyl(8, 8, 2.6, 9, mats.rust, vx, roofY + 19.5, vz);
  }
  // люк
  b.cyl(9.5, 10, 4, 12, mats.steelDark, rw * 0.06, roofY + 8, rd * 0.18);
  b.cyl(8, 8, 2, 12, mats.steel, rw * 0.06, roofY + 11, rd * 0.18, { tint: 0xb4b6ae });
  // мешки с песком на крыше
  for (let i = 0; i < 8; i++) {
    const ang = (i < 4 ? -1 : 1);
    sbSandbag(b, -rw * 0.34 + (i % 4) * 15, roofY + 12.5 + (ang > 0 ? 5 : 0), ang * (rd * 0.34) - 3, i * 0.3, i % 2 ? mats.sandbag : mats.sandbagDark, 8.4, 3.6, 5);
  }

  // --- антенна и мачта ---
  const mastX = isLong ? L * 0.08 : rw * 0.28;
  const mastZ = -rd * 0.27;
  b.box(12, 10, 12, mats.concreteDark, mastX, roofY + 9, mastZ, { tint: 0xd0c7b4 });
  const mastH = isMain ? 104 : 78;
  b.cyl(1.9, 2.6, mastH, 7, mats.steelDark, mastX, roofY + 14 + mastH / 2, mastZ, { tint: 0xb8b9b0 });
  for (let i = 0; i < 4; i++) {
    const y = roofY + 30 + i * (mastH * 0.2);
    b.box(18 - i * 2.2, 1.6, 1.6, mats.steelDark, mastX, y, mastZ);
    b.box(1.6, 1.6, 18 - i * 2.2, mats.steelDark, mastX, y, mastZ);
  }
  b.cyl(0.8, 1.1, 26, 5, mats.steelDark, mastX, roofY + 14 + mastH + 12, mastZ);
  b.sphere(2.4, 6, 5, mats.lampRed, mastX, roofY + 14 + mastH + 27, mastZ);
  glows.push({ x: 0, y: 0, z: 0, color: 0xff4a2a, size: isMain ? 38 : 28, opacity: 0.85, pulse: 0.8, speed: 2.2, local: true, at: [mastX, roofY + 14 + mastH + 27, mastZ] });
  // спутниковая «тарелка» у основания мачты
  b.cyl(1.4, 1.4, 12, 5, mats.steelDark, mastX - 12, roofY + 12, mastZ + 4);
  b.add(new THREE.SphereGeometry(9, 12, 6, 0, TAU, 0, Math.PI * 0.44), mats.concreteLight, {
    pos: [mastX - 12, roofY + 21, mastZ + 4], rot: [-0.9, 0.5, 0], scale: [1, 0.48, 1], tint: 0xf0eadb
  });

  // --- флагшток с оранжевым вымпелом (главный КП) ---
  if (isMain) {
    const fx = -rw * 0.36;
    const fz = rd * 0.3;
    b.cyl(1.3, 1.8, 82, 6, mats.steelLight, fx, roofY + 47, fz, { tint: 0xd0d0c6 });
    b.sphere(2.2, 6, 5, mats.steelLight, fx, roofY + 90, fz);
    b.add(new THREE.ConeGeometry(1, 1, 3), mats.orangePainted, { pos: [fx - 13, roofY + 80, fz], rot: [HALF_PI, 0, 0], scale: [30, 20, 1], tint: 0xffffff });
    b.box(22, 1.8, 2.2, mats.orangePainted, fx - 11, roofY + 88, fz);
  }

  // --- ящики и мешки у основания (внутри пятна столкновения) ---
  if (isMain) {
    addCrateStack(b, mats, L * 0.42, 0, 0.4, mulberry32(77), 2);
    addCrateStack(b, mats, -L * 0.4, 10, -0.3, mulberry32(78), 2);
    for (let i = 0; i < 5; i++) sbSandbag(b, -L * 0.3 + i * 13, 14 + (i > 2 ? 6 : 0), D * 0.47, i * 0.4, i % 2 ? mats.sandbag : mats.sandbagDark, 9, 4, 5.4);
  }

  const root = new THREE.Group();
  root.position.set(ob.x, 0, ob.y);
  const statics = b.build(mats);
  root.add(statics);

  // --- вращающаяся РЛС (отдельный узел) ---
  let radar = null;
  if (isMain || ob.id === 'bunker-right' || ob.id === 'bunker-left') {
    const rb = new GeoBuilder();
    rb.cyl(5.5, 7, 15, 10, mats.steelDark, 0, 7.5, 0, { tint: 0xa6a79e });
    rb.box(17, 6, 11, mats.steelDark, 0, 17, 0, { tint: 0x8f9088 });
    const dishGeo = new THREE.SphereGeometry(27, 18, 7, 0, TAU, 0, Math.PI * 0.42);
    rb.add(dishGeo, mats.steelLight, { pos: [0, 27, 12], rot: [1.12, 0, 0], scale: [1, 0.42, 1], tint: 0xd2cabb });
    // обод
    rb.add(new THREE.TorusGeometry(26.2, 1.5, 6, 22), mats.orangePainted, { pos: [0, 27, 12], rot: [-0.45, 0, 0], tint: 0xf0b078 });
    // облучатель
    rb.box(1.8, 1.8, 24, mats.steelDark, 0, 32, 23, { rot: [-0.45, 0, 0] });
    rb.box(5, 5, 5, mats.steelDark, 0, 37, 30);
    rb.sphere(1.6, 6, 4, mats.lampRed, 0, 40.5, 32);
    radar = rb.build(mats);
    radar.position.set(isLong ? L * 0.06 : rw * 0.02, roofY + 6, isLong ? -D * 0.2 : -rd * 0.22);
    radar.userData.spin = 0.55;
    root.add(radar);
  }

  // --- таблички ---
  const signTex = isMain ? tex.kpSign : tex.kpSignSide;
  addDecal(root, signTex, L * 0.5, L * 0.125, 0, 46.5, D * 0.46 + 3.2, 0, { opacity: 0.96 });
  // номер на крыше (видно сверху)
  addDecal(root, tex.kpNumber, 30, 30, 0, roofY + 6.2, 0, 0, { opacity: 0.85 });
  // предупреждающая табличка у двери
  addDecal(root, tex.warnPlate, 20, 8, 25.5, 32, doorZ + 4.6, 0, { opacity: 0.95 });

  // маяк на крыше (пульсирует) — статичный спрайт добавит рендерер
  glows.push({ x: 0, y: 0, z: 0, color: 0xffb45a, size: 60, opacity: 0.38, pulse: 0.5, speed: 1.4, local: true, at: [0, roofY + 15, 0] });

  // --- мировые координаты маяков ---
  for (const g of glows) {
    if (g.local) {
      // Для спрайтов нужны мировые координаты: root не повёрнут, только сдвинут.
      if (g.at) {
        g.x = ob.x + g.at[0];
        g.y = g.at[1];
        g.z = ob.y + g.at[2];
      } else {
        g.x = ob.x + g.x;
        g.z = ob.y + g.z;
      }
      delete g.local;
      delete g.at;
    }
  }

  return { root, radar, glows, type: 'bunker', ob };
}

// --------------------------------------------------------------------------------------------
// Грузовой контейнер
// --------------------------------------------------------------------------------------------

function buildContainer(ob, { mats, tex, glows }) {
  const alongX = (ob.w || 230) >= (ob.h || 104);
  const L = alongX ? ob.w || 230 : ob.h || 104;
  const Wd = alongX ? ob.h || 104 : ob.w || 230;
  const H = 88;
  const b = new GeoBuilder();
  const hsh = hashString(ob.id || 'container');
  const variants = [
    { body: mats.containerOlive, accent: mats.orangePainted, mark: 0, label: tex.containerMarks[0] },
    { body: mats.containerRust, accent: mats.whitePaint, mark: 1, label: tex.containerMarks[1] },
    { body: mats.containerBlue, accent: mats.orangePainted, mark: 2, label: tex.containerMarks[2] },
    { body: mats.containerCream, accent: mats.bannerRed, mark: 3, label: tex.containerMarks[3] }
  ];
  const V = variants[hsh % variants.length];
  const body = V.body;

  // рама-основание
  b.box(L, 7, Wd, mats.steelDark, 0, 4, 0, { tint: 0x8f9189 });
  // гофрированный корпус
  b.box(L - 10, H - 16, Wd - 6, body, 0, 6 + (H - 16) / 2, 0, { tint: 0xf2eee2 });
  // рёбра по длинным сторонам
  const ribN = Math.floor((L - 34) / 13);
  for (let i = 0; i < ribN; i++) {
    const rx = -L / 2 + 20 + i * ((L - 40) / (ribN - 1));
    for (const sz of [-1, 1]) {
      b.box(4.4, H - 24, 3.2, body, rx, 44, sz * (Wd / 2 - 1.8), { tint: i % 2 ? 0xe6e1d3 : 0xfffbf0 });
    }
  }
  // верхние/нижние обвязки
  for (const sz of [-1, 1]) {
    b.box(L - 6, 5, 6, mats.steelDark, 0, 8, sz * (Wd / 2 - 2), { tint: 0x9c9e95 });
    b.box(L - 6, 5, 6, mats.steelDark, 0, H - 3, sz * (Wd / 2 - 2), { tint: 0x9c9e95 });
  }
  // угловые стойки и фитинги
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    b.box(8, H - 8, 8, mats.steelDark, sx * (L / 2 - 5), H / 2 + 1, sz * (Wd / 2 - 4), { tint: 0x8c8e86 });
    b.box(11, 7, 11, mats.steelDark, sx * (L / 2 - 5), 5, sz * (Wd / 2 - 4), { tint: 0x6f716a });
    b.box(11, 7, 11, mats.steelDark, sx * (L / 2 - 5), H - 2, sz * (Wd / 2 - 4), { tint: 0x6f716a });
  }
  // крыша и рёбра
  b.box(L - 6, 5, Wd - 4, body, 0, H - 1, 0, { tint: 0xf5f0e4 });
  for (let i = 0; i < 5; i++) {
    b.box(4.5, 2.6, Wd - 12, body, -L / 2 + 26 + i * ((L - 52) / 4), H + 2.2, 0, { tint: 0xe0dbcd });
  }
  // торцевые двери (+X)
  for (const sz of [-1, 1]) {
    b.box(4.6, H - 22, Wd * 0.4, body, L / 2 - 3.6, 43, sz * Wd * 0.215, { tint: 0xdcd6c6 });
    b.box(5.4, H - 26, 2, mats.steelDark, L / 2 - 2.4, 43, sz * Wd * 0.215);
  }
  // запорные штанги
  for (const rz of [-Wd * 0.34, -Wd * 0.1, Wd * 0.1, Wd * 0.34]) {
    b.cyl(1.2, 1.2, H - 24, 5, mats.steelLight, L / 2 - 0.6, 43, rz, { tint: 0xd6d6cc });
    b.box(3.6, 4, 2.2, mats.steelDark, L / 2 - 0.6, 30, rz);
    b.box(3.6, 4, 2.2, mats.steelDark, L / 2 - 0.6, 58, rz);
  }
  // маркировочные полосы и таблички
  for (const sz of [-1, 1]) {
    const zf = sz * (Wd / 2 + 1.2);
    b.box(L * 0.26, 12, 1.8, V.accent, -L * 0.24, 62, zf, { tint: 0xffffff });
    b.box(L * 0.1, 12, 1.8, V.accent, -L * 0.24 + L * 0.21, 62, zf, { tint: 0xffffff });
    // жёлто-чёрная предупреждающая плашка
    for (let i = 0; i < 6; i++) {
      b.box(L * 0.16 / 6, 8, 1.9, i % 2 ? mats.hazardDark : mats.hazardYellow, L * 0.25 + (i - 2.5) * (L * 0.16 / 6), 22, zf);
    }
  }
  // трафаретные номера сверху
  b.box(L * 0.3, 1.2, 14, mats.whitePaint, -L * 0.16, H + 4.2, 0, { tint: 0xe8e1cd });
  // груз на крыше
  addCrateStack(b, mats, L * 0.25, 0, 0.2, mulberry32(hsh + 3), 2);
  b.cyl(8, 8, 60, 8, mats.rubber, -L * 0.26, H + 10, 0, { rot: [0, 0, HALF_PI], tint: 0x8b7d62 });
  for (let i = 0; i < 4; i++) sbSandbag(b, -L * 0.05 + (i % 2) * 15, H + 6.5 + (i > 1 ? 5.5 : 0), 10 - (i > 1 ? 4 : 0), 0.2 * i, i % 2 ? mats.sandbag : mats.sandbagDark, 8, 3.6, 5);

  const root = new THREE.Group();
  root.position.set(ob.x, 0, ob.y);
  if (!alongX) root.rotation.y = HALF_PI;
  root.add(b.build(mats));

  // трафарет на боковинах
  for (const sz of [-1, 1]) {
    const p = addDecal(root, V.label, L * 0.52, L * 0.52 * 0.3, L * 0.06, 46, sz * (Wd / 2 + 2.6), sz > 0 ? 0 : Math.PI, { opacity: 0.9 });
    if (sz < 0) p.renderOrder = 3;
  }
  // номер на торце
  addDecal(root, tex.containerEnd, 24, 24, L / 2 + 2.2, 42, 0, HALF_PI, { opacity: 0.8 });

  return { root, radar: null, glows, type: 'container', ob, variant: V };
}

// --------------------------------------------------------------------------------------------
// Бетонный барьер (джерси-барьер с предупреждающей полосой)
// --------------------------------------------------------------------------------------------

function buildBarricade(ob, { mats, tex, glows }) {
  const alongX = (ob.w || 160) >= (ob.h || 40);
  const L = alongX ? ob.w || 160 : ob.h || 160;
  const Wd = alongX ? ob.h || 40 : ob.w || 40;
  const H = 48;
  const b = new GeoBuilder();
  const hsh = hashString(ob.id || 'bar');
  const tintA = [0xf2ead8, 0xe6dcc8, 0xefe5d2, 0xdccfb8][hsh % 4];

  // профиль барьера: широкое основание → узкая верхушка
  b.frustum(L, Wd, L, Wd * 0.6, 20, mats.concrete, 0, 0, 0, { tint: tintA });
  b.frustum(L * 0.995, Wd * 0.56, L * 0.985, Wd * 0.3, 25, mats.concrete, 0, 20, 0, { tint: tintA });
  // технологический шов по центру и по краям
  for (const sx of [-0.5, 0, 0.5]) {
    if (sx !== 0 && L < 130) continue;
    b.box(2.2, H - 6, Wd * 0.92, mats.concreteDark, sx * L * 0.94, 24, 0, { tint: 0xb8af9e });
  }
  // жёлто-чёрная полоса на обеих сторонах
  const blocks = Math.max(5, Math.round(L / 22));
  for (const sz of [-1, 1]) {
    for (let i = 0; i < blocks; i++) {
      const bx = -L / 2 + (i + 0.5) * (L / blocks);
      b.box(L / blocks - 0.8, 9, 1.6, i % 2 ? mats.hazardDark : mats.hazardYellow, bx, 31, sz * (Wd * 0.226 + 0.5));
    }
    b.box(L * 0.96, 1.6, 1.8, mats.steelDark, 0, 37, sz * (Wd * 0.208));
  }
  // оранжевые катафоты на торцах
  for (const sx of [-1, 1]) b.box(2.2, 8, 7, mats.orangePainted, sx * (L / 2 + 0.6), 31, 0, { tint: 0xffffff });
  // арматурные петли
  for (const sx of [-1, 1]) {
    b.cyl(0.9, 0.9, 15, 5, mats.steelDark, sx * (L / 2 - 12), H + 1, 0, { rot: [0, 0, 0.25] });
    b.cyl(0.9, 0.9, 6, 5, mats.steelDark, sx * (L / 2 - 10.5), H + 8, 0, { rot: [HALF_PI, 0, 0] });
  }
  // сколы и мусор у основания
  for (let i = 0; i < 3; i++) {
    b.box(6 + i * 2, 4 + i, 5, mats.concreteDark, -L / 2 + 14 + i * 21, 2.4, (i % 2 ? 1 : -1) * (Wd * 0.46), { rot: [0, i * 0.7, 0], tint: 0xbdb4a2 });
  }
  // решётка/накладка для длинных барьеров
  if (L > 140) {
    b.box(L * 0.22, 5, Wd * 0.32, mats.steelDark, 0, H + 1.5, 0, { tint: 0x8d9088 });
    for (let i = 0; i < 4; i++) b.box(L * 0.24, 1.4, 2, mats.rust, -L * 0.1 + i * L * 0.067, H + 4.6, 0);
  }

  const root = new THREE.Group();
  root.position.set(ob.x, 0, ob.y);
  if (!alongX) root.rotation.y = HALF_PI;
  root.add(b.build(mats));

  // табличка-предупреждение на южной стороне (только для длинных)
  if (alongX && L > 130) {
    addDecal(root, tex.warnPlate, 28, 11, -L * 0.3, 22, Wd * 0.3 + 1.4, 0, { opacity: 0.95 });
  }
  return { root, radar: null, glows, type: 'barricade', ob };
}

// --------------------------------------------------------------------------------------------
// Топливный бак
// --------------------------------------------------------------------------------------------

function buildBarrel(ob, { mats, tex, glows }) {
  const b = new GeoBuilder();
  // поддон
  b.frustum(58, 58, 50, 50, 5, mats.concreteDark, 0, 0, 0, { tint: 0xc6bca8 });
  b.box(40, 1.6, 6, mats.hazardDark, 0, 5.5, 20, { tint: 0x3a342c });
  // корпус бака
  b.cyl(20.5, 21.5, 46, 14, mats.barrelRed, 0, 29, 0, { tint: 0xf5e6da });
  // обручи
  for (const y of [12, 29, 46]) b.cyl(21.6, 21.6, 2.6, 14, mats.barrelRedDark, 0, y, 0, { tint: 0xd9c9bc });
  // днище и крышка
  b.cyl(22.5, 22.5, 4, 14, mats.barrelRedDark, 0, 7, 0, { tint: 0xe2d2c4 });
  b.cyl(21.5, 21.5, 4.4, 14, mats.barrelTop, 0, 51.5, 0, { tint: 0xfff0e0 });
  b.cyl(20.2, 20.2, 1.4, 14, mats.steelDark, 0, 54.2, 0, { tint: 0x969188 });
  // заливная горловина и клапан
  b.cyl(3.6, 4, 3, 8, mats.steelDark, 8, 56, 3);
  b.cyl(2.4, 2.4, 2, 7, mats.lampAmber, -7, 55.6, -5);
  b.box(5, 5, 5, mats.steelDark, -14, 52, -10);
  // небольшая лестница-скоба
  b.box(1.6, 10, 1.6, mats.steelDark, 22, 30, 0);
  b.box(1.6, 10, 1.6, mats.steelDark, 22, 30, 9);
  // канистры/мешки рядом (внутри поддона)
  b.box(11, 13, 8, mats.rust, -25, 11.5, 10, { rot: [0, 0.3, 0], tint: 0xd6b090 });
  b.cyl(5, 5, 12, 7, mats.steelDark, 24, 11, 14, { tint: 0x8a8d84 });

  const root = new THREE.Group();
  root.position.set(ob.x, 0, ob.y);
  root.add(b.build(mats));

  // знак опасности (на две стороны)
  addDecal(root, tex.barrelMark, 23, 23, 0, 30, 21.4, 0, { opacity: 0.95 });
  addDecal(root, tex.barrelMark, 21, 21, 21.4, 30, 0, HALF_PI, { opacity: 0.95 });

  const [gx, gz] = [ob.x, ob.y];
  glows.push({ x: gx - 7, y: 58, z: gz - 5, color: 0xff9a3c, size: 26, opacity: 0.6, pulse: 0.55, speed: 2.4 });

  return { root, radar: null, glows, type: 'barrel', ob };
}

function createObstacleVisual(ob, ctx) {
  if (!ob) return null;
  const type = ob.type || 'barricade';
  if (type === 'bunker') return buildBunker(ob, ctx);
  if (type === 'container') return buildContainer(ob, ctx);
  if (type === 'barrel') return buildBarrel(ob, ctx);
  return buildBarricade(ob, ctx);
}

/** Небольшой обгоревший остов бака (после взрыва). */
function createBurntBarrel(mats) {
  const b = new GeoBuilder();
  b.cyl(21.5, 21.5, 1.6, 12, mats.charDark, 0, 5.6, 0, { tint: 0xb9b9b9 });
  b.cyl(21.8, 22.6, 12, 12, mats.char, 2.5, 10, -1.5, { rot: [0.2, 0.3, 0.35], tint: 0xb0b0b0 });
  b.add(new THREE.TorusGeometry(19, 2.2, 5, 14), mats.charRust, { pos: [-16, 6.5, 8], rot: [HALF_PI, 0.3, 0], tint: 0xcfcfcf });
  b.sphere(8, 7, 5, mats.char, 5, 11, 5, { scale: [1.2, 0.8, 1], tint: 0x9e9e9e });
  const g = b.build(mats);
  return g;
}


// ============================================================================================
// 6. Процедурные танки: 3 машины игрока, 4 типа врагов и «Голиаф»
// ============================================================================================

/**
 * Габариты и компоновка. X — вперёд (нос), Z — вправо, Y — вверх.
 * hullTop — высота верхней плоскости корпуса; turretX/Y — точка вращения башни;
 * gunX/Y — ось орудия в локальных координатах башни; gunTilt — подъём ствола (миномёт).
 */
const TANK_SPECS = {
  strela: {
    L: 94, W: 56, trackW: 14, trackH: 23, hullTop: 40, wheelR: 7.4, wheels: 6,
    turretX: -4, turretY: 40, gunX: 16, gunY: 11, gunLen: 64, gunR: 4.0,
    shape: 'cast', turretH: 25, recoil: 6.5, treadColor: 0x8b8370, decalZ: 19.0, decalY: 12.6, decalX: -5
  },
  bastion: {
    L: 108, W: 78, trackW: 19, trackH: 28, hullTop: 46, wheelR: 9.6, wheels: 7,
    turretX: -6, turretY: 46, gunX: 19, gunY: 15, gunLen: 72, gunR: 5.6,
    shape: 'blocky', turretH: 33, recoil: 8.5, treadColor: 0x7d7767, decalZ: 27.2, decalY: 16, decalX: -6
  },
  osa: {
    L: 80, W: 48, trackW: 11, trackH: 20, hullTop: 33, wheelR: 6.4, wheels: 5,
    turretX: -9, turretY: 33, gunX: 13, gunY: 9, gunLen: 62, gunR: 3.3,
    shape: 'sleek', turretH: 19, recoil: 5, treadColor: 0x968d77, decalZ: 15.2, decalY: 12.6, decalX: -4
  },
  scout: {
    L: 74, W: 46, trackW: 10.5, trackH: 18, hullTop: 29, wheelR: 5.9, wheels: 4,
    turretX: -6, turretY: 29, gunX: 12, gunY: 8, gunLen: 46, gunR: 3.0,
    shape: 'wedge', turretH: 16, recoil: 4, treadColor: 0x6a6357, decalZ: 12.6, decalY: 9.6, decalX: -3
  },
  line: {
    L: 94, W: 58, trackW: 14.5, trackH: 23, hullTop: 38, wheelR: 7.3, wheels: 6,
    turretX: -5, turretY: 38, gunX: 15, gunY: 11, gunLen: 60, gunR: 4.3,
    shape: 'blocky', turretH: 25, recoil: 5.5, treadColor: 0x7b6b58, decalZ: 22.2, decalY: 13.2, decalX: -3
  },
  heavy: {
    L: 110, W: 80, trackW: 20, trackH: 29, hullTop: 46, wheelR: 9.9, wheels: 7,
    turretX: -7, turretY: 46, gunX: 20, gunY: 16, gunLen: 76, gunR: 6.2,
    shape: 'fortress', turretH: 35, recoil: 8, treadColor: 0x6a5f51, decalZ: 35.0, decalY: 18, decalX: -2
  },
  mortar: {
    L: 88, W: 58, trackW: 14.5, trackH: 23, hullTop: 36, wheelR: 7.3, wheels: 5,
    turretX: -8, turretY: 36, gunX: 0, gunY: 15, gunLen: 56, gunR: 6.4,
    shape: 'mortar', turretH: 14, recoil: 8, gunTilt: 0.92, treadColor: 0x7c6b53, decalZ: 18.2, decalY: 10.5, decalX: -2
  },
  goliath: {
    L: 178, W: 122, trackW: 30, trackH: 44, hullTop: 64, wheelR: 14.5, wheels: 8,
    turretX: -10, turretY: 64, gunX: 34, gunY: 25, gunLen: 96, gunR: 8.6,
    shape: 'goliath', turretH: 46, recoil: 11, treadColor: 0x4a443c, decalZ: 55.6, decalY: 31, decalX: -4
  }
};

function addWheel(b, x, y, z, r, pal) {
  b.cyl(r, r, 3.4, 12, pal.rubber, x, y, z, { rot: [HALF_PI, 0, 0], tint: 0xffffff });
  b.cyl(r * 0.58, r * 0.58, 4.1, 10, pal.steel, x, y, z, { rot: [HALF_PI, 0, 0] });
  b.cyl(r * 0.3, r * 0.3, 4.9, 8, pal.steelLight, x, y, z, { rot: [HALF_PI, 0, 0] });
  b.cyl(r * 0.12, r * 0.12, 5.4, 6, pal.steelDark, x, y, z, { rot: [HALF_PI, 0, 0] });
  // спицы-ободы
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI + 0.4;
    const side = Math.sign(z) || 1;
    b.box(r * 0.72, r * 0.16, 0.7, pal.steel, x + Math.cos(a) * r * 0.34, y + Math.sin(a) * r * 0.34, z + side * 2.2, { rot: [0, 0, a] });
  }
}

function addBolts(b, mat, xs, ys, z, r = 1.1, len = 1.6) {
  for (const x of xs) for (const y of ys) b.cyl(r, r, len, 6, mat, x, y, z, { rot: [HALF_PI, 0, 0] });
}

// --------------------------------------------------------------------------------------------
// Корпус
// --------------------------------------------------------------------------------------------

function buildHull(b, S, pal, type, isPlayer) {
  const { L, W, trackW: tw, trackH: th, hullTop: HT } = S;
  const midY = 10 + (HT - 10) * 0.56;
  const fenderY = 2 + th + 2;
  const accent = pal.accent;
  const G = type === 'goliath';

  // ---- основной корпус ----
  b.frustum(L * 0.68, W * 0.6, L * 0.9, W * 0.72, midY - 10, pal.dark, 0, 10, 0, { tint: 0xf0e8d8 });
  b.frustum(L * 0.9, W * 0.72, L * 0.76, W * 0.58, HT - midY, pal.body, 0, midY, 0, { tint: 0xfff8e8 });
  if (type === 'strela' || type === 'line' || type === 'scout') {
    // округлые скулы корпуса
    b.frustum(L * 0.72, W * 0.62, L * 0.8, W * 0.66, HT - midY - 3, pal.light, 0, midY + 1, 0, { tint: 0xf4ecd8 });
  }

  // ---- надгусеничные полки ----
  for (const sz of [-1, 1]) {
    const zc = sz * (W / 2 - tw / 2);
    b.box(L * 0.95, 3.4, tw + 7, pal.dark, 0, fenderY, zc, { tint: 0xfff7e6 });
    // передний и задний наклонные брызговики
    b.box(L * 0.13, 3, tw + 7, pal.dark, L * 0.485, fenderY - 4.6, zc, { rot: [0, 0, -0.42] });
    b.box(L * 0.1, 3, tw + 7, pal.dark, -L * 0.48, fenderY - 3.4, zc, { rot: [0, 0, 0.34] });
  }

  // ---- колёса (видны снаружи гусениц) ----
  for (let i = 0; i < S.wheels; i++) {
    const t = S.wheels > 1 ? i / (S.wheels - 1) : 0.5;
    const wx = lerp(-L * 0.37, L * 0.37, t);
    let r = S.wheelR;
    if (i === 0 || i === S.wheels - 1) r *= 1.12; // ленивец и ведущее колесо крупнее
    for (const sz of [-1, 1]) addWheel(b, wx, 2 + th * 0.5, sz * (W / 2 + 1.5), r, pal);
  }
  // поддерживающие ролики сверху (у тяжёлых машин)
  if (G || type === 'heavy' || type === 'bastion') {
    for (let i = 0; i < 3; i++) {
      const wx = -L * 0.22 + i * L * 0.22;
      for (const sz of [-1, 1]) addWheel(b, wx, 2 + th * 0.92, sz * (W / 2 + 1.2), S.wheelR * 0.46, pal);
    }
  }

  // ---- бортовые экраны ----
  if (G) {
    // гигантские бронеэкраны «Голиафа» + красные щели
    for (const sz of [-1, 1]) {
      b.box(L * 0.74, th * 0.62, 5.5, pal.dark, 0, 2 + th * 0.64, sz * (W / 2 + 2.4), { tint: 0xfff2e2 });
      b.box(L * 0.52, th * 0.3, 3.4, pal.body, -L * 0.04, 2 + th * 0.86, sz * (W / 2 + 4.2), { tint: 0xffeedd });
      for (const bx of [-L * 0.24, -L * 0.08, L * 0.08, L * 0.24]) {
        b.cyl(3.2, 3.2, 3, 8, pal.rustDark, bx, 2 + th * 0.64, sz * (W / 2 + 5.6), { rot: [HALF_PI, 0, 0] });
      }
      // красные световые полосы на экране
      b.box(L * 0.3, 3.2, 1.6, pal.gRed, -L * 0.1, 2 + th * 0.42, sz * (W / 2 + 5.4));
      b.box(L * 0.08, 3.2, 1.6, pal.gRedDim, L * 0.22, 2 + th * 0.42, sz * (W / 2 + 5.4));
      // шипы на нижней кромке экрана
      for (let i = 0; i < 6; i++) {
        b.cone(3.2, 11, 4, pal.steelDark, -L * 0.3 + i * L * 0.12, 2 + th * 0.27, sz * (W / 2 + 3), { rot: [Math.PI, 0, 0] });
      }
    }
  } else if (type === 'bastion' || type === 'heavy') {
    for (const sz of [-1, 1]) {
      b.box(L * 0.62, th * 0.64, 3.6, pal.dark, -L * 0.02, 2 + th * 0.6, sz * (W / 2 + 2.2), { tint: 0xfff2de });
      // оранжевая/красная полоса на экране
      b.box(L * 0.2, 5.4, 1.4, accent, -L * 0.14, 2 + th * 0.72, sz * (W / 2 + 4.1));
      b.box(L * 0.07, 5.4, 1.4, accent, L * 0.05, 2 + th * 0.72, sz * (W / 2 + 4.1));
      if (type === 'heavy') {
        for (const bx of [-L * 0.24, 0, L * 0.24]) b.cyl(2.6, 2.6, 2.2, 8, pal.rustDark, bx, 2 + th * 0.6, sz * (W / 2 + 4.4), { rot: [HALF_PI, 0, 0] });
      }
    }
  } else if (type === 'osa') {
    for (const sz of [-1, 1]) {
      b.box(L * 0.26, th * 0.55, 2.6, pal.dark, -L * 0.2, 2 + th * 0.66, sz * (W / 2 + 1.8));
    }
  } else if (type === 'scout') {
    for (const sz of [-1, 1]) {
      b.box(L * 0.2, 7, 2.2, pal.dark, -L * 0.12, fenderY - 1.8, sz * (W / 2 + 1.4));
    }
  }

  // ---- лобовая часть: наклонный лист, запасные траки, фары ----
  const noseX = L * 0.39;
  // дополнительный бронелист на лбу
  b.box(L * 0.2, 3.2, W * 0.48, pal.light, noseX, HT - 3.5, 0, { rot: [0, 0, -0.46], tint: 0xfaf0d8 });
  // запасные траки на лбу
  for (let i = 0; i < 3; i++) {
    b.box(2.6, 2, W * 0.36, pal.steelDark, L * 0.32 + i * 5.4, HT - 8.6 - i * 0.6, 0, { rot: [0, 0, -0.46], tint: 0xc9c4b6 });
  }
  // буксирные крюки
  for (const sz of [-1, 1]) {
    b.box(5, 5, 3.4, pal.steelDark, L * 0.45, 13, sz * W * 0.26);
    b.cyl(1.2, 1.2, 5, 6, pal.steel, L * 0.47, 13, sz * W * 0.26, { rot: [HALF_PI, 0, 0] });
  }
  // фары
  for (const sz of [-1, 1]) {
    const hx = L * 0.41;
    const hy = HT - 7;
    const hz = sz * W * 0.285;
    b.cyl(3.2, 3.2, 4.6, 8, pal.dark, hx - 1, hy, hz, { rot: [0, 0, HALF_PI] });
    b.cyl(2.5, 2.5, 1.2, 8, isPlayer ? pal.glow : pal.redDim, hx + 1.8, hy, hz, { rot: [0, 0, HALF_PI] });
    // защитная решётка
    b.box(1, 7, 1, pal.steelDark, hx + 2.8, hy, hz - 2.6);
    b.box(1, 7, 1, pal.steelDark, hx + 2.8, hy, hz + 2.6);
    b.box(1, 1, 7, pal.steelDark, hx + 2.8, hy + 3, hz);
  }
  // подфарники / габариты (оранжевые у игрока, красные у врагов)
  for (const sz of [-1, 1]) {
    b.box(2, 2.4, 3.2, isPlayer ? pal.amber : pal.red, L * 0.47, fenderY + 2.6, sz * (W / 2 - tw * 0.5));
  }

  // ---- корма: моторный отсек, решётки, выхлоп, фонари ----
  const deckX = -L * 0.3;
  b.box(L * 0.24, 3.4, W * 0.52, pal.dark, deckX, HT + 1.4, 0, { tint: 0xfff3e0 });
  for (let i = 0; i < 6; i++) {
    b.box(2.2, 2.2, W * 0.42, pal.steelDark, deckX - L * 0.09 + i * (L * 0.036), HT + 3.6, 0, { tint: 0xbab5a8 });
  }
  // кормовые жалюзи
  b.box(L * 0.05, 9, W * 0.46, pal.steelDark, -L * 0.455, HT * 0.64, 0, { tint: 0x9c988c });
  for (let i = 0; i < 4; i++) b.box(L * 0.052, 1.4, W * 0.4, pal.body, -L * 0.456, HT * 0.64 - 3 + i * 2, 0, { rot: [0.4, 0, 0] });

  // кормовые фонари и оранжевая/красная полоса
  const rearAccent = isPlayer ? accent : accent;
  for (const sz of [-1, 1]) {
    b.box(2, 3.4, 5, isPlayer ? pal.amber : pal.red, -L * 0.475, HT * 0.82, sz * W * 0.27, { tint: 0xffffff });
  }
  b.box(1.6, 6, W * 0.46, rearAccent, -L * 0.479, HT * 0.52, 0);
  if (isPlayer) b.box(1.6, 2.2, W * 0.46, pal.white, -L * 0.479, HT * 0.42, 0);

  // выхлопные трубы
  if (G) {
    for (const sz of [-1, 1]) {
      for (const ox of [-8, 10]) {
        b.cyl(4.6, 5.2, 30, 9, pal.steelDark, -L * 0.4 + ox, HT + 13, sz * W * 0.24, { rot: [0, 0, 0.1], tint: 0x9a9288 });
        b.cyl(5.2, 5.2, 5, 9, pal.rust, -L * 0.4 + ox + 2.6, HT + 27, sz * W * 0.24, { rot: [0, 0, 0.1] });
        b.cyl(4.2, 4.2, 2.4, 9, pal.gRedDim, -L * 0.4 + ox + 3.4, HT + 29.4, sz * W * 0.24, { rot: [0, 0, 0.1] });
      }
    }
  } else if (type === 'heavy' || type === 'bastion') {
    for (const sz of [-1, 1]) {
      b.cyl(3.4, 3.8, 20, 8, pal.steelDark, -L * 0.37, HT + 8.5, sz * W * 0.29, { rot: [0, 0, 0.12], tint: 0xa8a196 });
      b.cyl(4, 4, 3.2, 8, pal.rust, -L * 0.37 + 1.4, HT + 18.4, sz * W * 0.29, { rot: [0, 0, 0.12] });
    }
  } else {
    for (const sz of [-1, 1]) {
      b.cyl(2.3, 2.6, 11, 7, pal.steelDark, -L * 0.42, HT + 5, sz * W * 0.26, { rot: [0, 0, 0.35] });
    }
  }

  // ---- навесное имущество на полках ----
  const stashZ = W / 2 - tw / 2;
  // ящик ЗИП слева
  b.box(16, 7, 8, pal.dark, -L * 0.22, fenderY + 5.2, -stashZ - 1, { tint: 0xfff0d6 });
  b.box(16.6, 1.6, 8.6, pal.steelDark, -L * 0.22, fenderY + 9, -stashZ - 1);
  // канистры справа
  for (let i = 0; i < 2; i++) {
    b.cyl(3.8, 3.8, 10, 8, i ? pal.rust : pal.dark, L * 0.16 + i * 9.5, fenderY + 7, stashZ + 1, { tint: 0xffe8cc });
    b.cyl(4.1, 4.1, 1.2, 8, pal.steelDark, L * 0.16 + i * 9.5, fenderY + 12.2, stashZ + 1);
  }
  // бревно/скатка
  b.cyl(4.2, 4.2, L * 0.2, 8, pal.wood, -L * 0.42, fenderY + 6.4, -stashZ, { rot: [0, 0, HALF_PI], tint: 0xf2ddb5 });
  // запасное колесо/каток на корме (у средних)
  if (type === 'strela' || type === 'line' || type === 'osa') {
    b.cyl(S.wheelR * 0.9, S.wheelR * 0.9, 4.4, 12, pal.rubber, -L * 0.4, HT * 0.92, -W * 0.28, { rot: [HALF_PI, 0, 0] });
    b.cyl(S.wheelR * 0.5, S.wheelR * 0.5, 5, 8, pal.steel, -L * 0.4, HT * 0.92, -W * 0.28, { rot: [HALF_PI, 0, 0] });
  }

  // ---- тип-специфичные детали корпуса ----
  if (type === 'strela') {
    // ящики на борту и скоба
    b.box(24, 5, 4.4, pal.body, L * 0.04, fenderY + 4.4, -stashZ - 2.6, { tint: 0xf8efd9 });
    b.box(L * 0.3, 1.6, 3.2, accent, L * 0.02, fenderY + 2.2, -W / 2 - 0.8);
    // траки на борту
    for (let i = 0; i < 3; i++) b.box(8, 2.4, 3, pal.steelDark, L * 0.24 + i * 0.5, HT - 2.4 - i * 0.7, W * 0.3, { rot: [0.2, 0, -0.46] });
  }
  if (type === 'bastion') {
    // усиленный лобовой экран
    b.box(L * 0.1, 15, W * 0.62, pal.dark, L * 0.43, 16, 0, { rot: [0, 0, -0.42], tint: 0xf6e8d2 });
    for (let i = 0; i < 5; i++) b.box(3, 3, W * 0.56, pal.rust, L * 0.43 + i * 1.6, 17 + i * 1.8, 0, { rot: [0, 0, -0.42] });
    // кормовые топливные баки
    for (const sz of [-1, 1]) {
      b.cyl(8.2, 8.2, 40, 12, pal.dark, -L * 0.465, HT - 4, sz * W * 0.22, { rot: [HALF_PI, 0, 0], tint: 0xf3ead8 });
      b.cyl(8.5, 8.5, 4, 12, accent, -L * 0.465 - 11, HT - 4, sz * W * 0.22, { rot: [HALF_PI, 0, 0] });
      b.cyl(8.5, 8.5, 4, 12, accent, -L * 0.465 + 11, HT - 4, sz * W * 0.22, { rot: [HALF_PI, 0, 0] });
      b.box(4, 12, 22, pal.steelDark, -L * 0.495, HT - 4, sz * W * 0.22);
    }
    // болты на бортах
    for (const sz of [-1, 1]) addBolts(b, pal.steel, [-L * 0.3, -L * 0.15, 0, L * 0.15, L * 0.3], [HT - 6, midY + 2], sz * (W / 2 + 1.3), 1.2, 1.6);
  }
  if (type === 'osa') {
    // лёгкие надгусеничные ящики и снятые экраны
    for (const sz of [-1, 1]) {
      b.box(L * 0.24, 5, 4.8, pal.body, L * 0.16, fenderY + 4.6, sz * (W / 2 + 1.2), { tint: 0xfbf0d6 });
      b.box(L * 0.12, 1.6, 3, accent, L * 0.16, fenderY + 5.8, sz * (W / 2 + 3.8));
    }
    // кормовая навеска
    b.cyl(4, 4, 22, 8, pal.dark, -L * 0.46, HT - 3, 0, { rot: [HALF_PI, 0, 0], tint: 0xffefd6 });
  }
  if (type === 'scout') {
    // острый нос-клин
    b.frustum(L * 0.18, W * 0.5, L * 0.06, W * 0.26, 9, pal.body, L * 0.42, HT - 10, 0, { tint: 0xfff2d8 });
    // красные полосы-«глаза» на скулах
    for (const sz of [-1, 1]) {
      b.box(L * 0.16, 2.4, 1.4, pal.accent, L * 0.27, HT - 4, sz * (W * 0.27 + 0.5), { rot: [0, 0, -0.35] });
      b.box(L * 0.08, 6, 1.6, pal.steelDark, -L * 0.18, fenderY + 4.6, sz * (W / 2 + 2));
    }
    // кормовой ящик
    b.box(12, 7, W * 0.4, pal.dark, -L * 0.44, HT - 3.5, 0, { tint: 0xffe8d2 });
  }
  if (type === 'line') {
    b.box(L * 0.3, 5, 4.6, pal.body, 0, fenderY + 4.5, -stashZ - 2.4, { tint: 0xf3e6d0 });
    for (const sz of [-1, 1]) {
      b.box(L * 0.26, 7, 2.4, pal.dark, L * 0.06, HT * 0.62, sz * (W / 2 + 1.2), { rot: [0, 0, 0], tint: 0xf0e0c8 });
      b.box(L * 0.18, 2.6, 1.2, pal.accent, L * 0.08, HT * 0.62 + 2, sz * (W / 2 + 2.6));
    }
  }
  if (type === 'heavy') {
    // массивный отвал-«плуг» спереди
    b.box(L * 0.12, 26, W * 0.8, pal.steelDark, L * 0.475, 17, 0, { rot: [0, 0, -0.52], tint: 0xbfb5a4 });
    for (let i = 0; i < 6; i++) {
      b.box(4, 27, 5, pal.rust, L * 0.47 + (i - 2.5) * 0.8, 18, (i - 2.5) * W * 0.125, { rot: [0, 0, -0.52] });
    }
    b.box(L * 0.14, 5, W * 0.82, pal.steel, L * 0.49, 8, 0, { rot: [0, 0, -0.52] });
    // тяжёлые бортовые плиты с болтами
    for (const sz of [-1, 1]) {
      b.box(L * 0.44, 14, 3.2, pal.body, -L * 0.05, HT * 0.78, sz * (W / 2 + 1.6), { tint: 0xf4e6d2 });
      addBolts(b, pal.steelLight, [-L * 0.28, -L * 0.12, L * 0.04, L * 0.2], [HT * 0.78 + 4.5, HT * 0.78 - 4.5], sz * (W / 2 + 3.4), 1.5, 2);
    }
    // кормовые баки
    for (const sz of [-1, 1]) b.cyl(8.8, 8.8, 36, 12, pal.dark, -L * 0.462, HT - 6, sz * W * 0.24, { rot: [HALF_PI, 0, 0], tint: 0xfff0dc });
  }
  if (type === 'mortar') {
    // боеукладка и ящики по бортам, мины
    for (const sz of [-1, 1]) {
      b.box(26, 10, 9, pal.dark, -L * 0.06, fenderY + 7, sz * (W / 2 + 1.4), { tint: 0xfff0d4 });
      b.box(27, 2, 10, pal.steelDark, -L * 0.06, fenderY + 12.4, sz * (W / 2 + 1.4));
      b.box(5, 8, 9.4, pal.accent, L * 0.08, fenderY + 7, sz * (W / 2 + 1.6));
      for (let i = 0; i < 3; i++) {
        b.cyl(2.4, 2.4, 8, 7, pal.steelDark, -L * 0.15 + i * 6, fenderY + 14, sz * (W / 2 + 1.4), { tint: 0xfff0cc });
      }
    }
    // раструб-настил в корме
    b.box(L * 0.16, 3, W * 0.52, pal.steelDark, -L * 0.42, HT - 2.6, 0, { rot: [0, 0, 0.22] });
  }
  if (type === 'goliath') {
    // многослойные броневые плиты на лбу и бортах
    for (const sz of [-1, 1]) {
      b.box(L * 0.34, 30, 6, pal.body, L * 0.1, HT * 0.62, sz * (W * 0.335 + 1.2), { tint: 0xffeedd });
      b.box(L * 0.26, 17, 5, pal.rustDark, -L * 0.14, HT * 0.53, sz * (W * 0.335 + 3.6), { tint: 0xe6d2c2 });
      b.box(L * 0.32, 5.4, 2.2, pal.goliathAccent, L * 0.08, HT * 0.77, sz * (W * 0.335 + 4.6));
      addBolts(b, pal.steel, [-L * 0.2, -L * 0.06, L * 0.08, L * 0.22], [HT * 0.64, HT * 0.5], sz * (W * 0.335 + 5), 2.2, 2.6);
      // красные световые точки в ряд
      for (let i = 0; i < 5; i++) {
        b.box(3.6, 3.6, 2, pal.gRed, -L * 0.24 + i * L * 0.09, HT * 0.4, sz * (W * 0.335 + 5.2));
      }
      // шипы на бронеплитах
      for (let i = 0; i < 4; i++) b.cone(3.6, 14, 5, pal.steelDark, -L * 0.28 + i * L * 0.13, HT * 0.84, sz * (W * 0.335 + 3.2), { rot: [0, 0, sz * 0.34] });
    }
    // гигантский таранный плуг
    b.box(L * 0.1, 38, W * 0.9, pal.steelDark, L * 0.49, 24, 0, { rot: [0, 0, -0.56], tint: 0xb9ad9a });
    b.box(L * 0.1, 8, W * 0.92, pal.goliathAccent, L * 0.505, 35, 0, { rot: [0, 0, -0.56] });
    for (let i = 0; i < 7; i++) {
      b.cone(4.6, 18, 5, pal.steel, L * 0.525, 8.5, (i - 3) * W * 0.115, { rot: [0, 0, -1.1], tint: 0xded7c8 });
    }
    for (let i = 0; i < 6; i++) {
      b.box(5, 40, 5, pal.rustDark, L * 0.485 + (i - 2.5) * 0.8, 24, (i - 2.5) * W * 0.135, { rot: [0, 0, -0.56] });
    }
    // задняя платформа с лестницей
    b.box(L * 0.12, 5, W * 0.56, pal.dark, -L * 0.46, HT + 2, 0);
    for (let i = 0; i < 5; i++) b.box(10, 1.6, 2.6, pal.steel, -L * 0.5, 12 + i * 10, W * 0.24);
    for (const sz of [-1, 1]) b.box(1.8, 54, 1.8, pal.steel, -L * 0.515, 32, sz * W * 0.27);
    // антенны на корме
    for (const sz of [-1, 1]) {
      b.cyl(1, 1.5, 76, 6, pal.steelDark, -L * 0.34, HT + 40, sz * W * 0.3, { rot: [0, 0, sz * 0.12], tint: 0xb0a99c });
    }
  }

  // ---- антенна на корпусе (у всех, кроме Голиафа — у него на башне) ----
  if (!G) {
    b.cyl(0.9, 1.4, 46, 5, pal.steelDark, -L * 0.43, fenderY + 30, W * 0.24, { rot: [0, 0, 0.12], tint: 0xbcb5a8 });
    b.sphere(1.4, 6, 4, isPlayer ? pal.amber : pal.red, -L * 0.43 + 5.6, fenderY + 53, W * 0.24);
  }
}

// --------------------------------------------------------------------------------------------
// Башня
// --------------------------------------------------------------------------------------------

function buildTurret(b, S, pal, type, isPlayer) {
  const shape = S.shape;
  const w = S.W;
  const accent = pal.accent;

  // общий погон башни
  const ringR = shape === 'goliath' ? 50 : shape === 'fortress' ? 29 : shape === 'blocky' ? 21 : shape === 'wedge' ? 14 : shape === 'mortar' ? 22 : shape === 'sleek' ? 17 : 21;
  b.cyl(ringR * 0.94, ringR, 5, 14, pal.dark, 0, 2.5, 0, { tint: 0xe6dfd0 });
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * TAU;
    b.cyl(1.1, 1.1, 2, 6, pal.steelDark, Math.cos(a) * ringR * 0.98, 2.4, Math.sin(a) * ringR * 0.98);
  }

  if (shape === 'cast') {
    // ---- СТРЕЛА: литая округлая башня ----
    b.cyl(18.5, 20.5, 9, 14, pal.body, 0, 8.5, 0, { tint: 0xfff5e2 });
    b.sphere(1, 14, 9, pal.body, 0, 12, 0, { scale: [20.5, 13.5, 18], tint: 0xfff8ea });
    b.box(13, 11, 15, pal.dark, 15.5, 11.5, 0, { tint: 0xfff0dc }); // маска орудия
    b.cyl(7.4, 8.4, 7, 10, pal.rust, 19.5, 11.5, 0, { rot: [0, 0, HALF_PI], tint: 0xffe8c8 });
    // оранжевая идентификационная полоса и задняя панель
    for (const sz of [-1, 1]) {
      b.box(15, 3.4, 2, accent, -1, 13.2, sz * 18.2, { rot: [0, 0, 0] });
      b.box(2.2, 3.4, 13, accent, -17.8, 13.2, 0, { rot: [0, 0, 0] });
    }
    // командирская башенка
    b.cyl(6.4, 7.2, 5, 10, pal.body, -5.5, 24, -5.5, { tint: 0xfff6e4 });
    b.cyl(5.4, 5.4, 1.8, 10, pal.dark, -5.5, 27.3, -5.5);
    b.box(3.2, 1.2, 5.4, pal.steelDark, -5.5, 28.6, -5.5);
    b.cyl(3, 3, 2.2, 8, pal.steelDark, -5.5, 30, -5.5);
    // пулемёт
    b.box(3.6, 3, 4, pal.steelDark, 0, 28, -5.5);
    b.cyl(0.85, 0.85, 16, 5, pal.steelDark, 8.4, 28.7, -5.5, { rot: [0, 0, HALF_PI] });
    b.cyl(0.85, 0.85, 5, 5, pal.steelDark, 16, 28.7, -5.5, { rot: [0, 0, HALF_PI] });
    // дымовые гранатомёты
    for (const sz of [-1, 1]) for (let i = 0; i < 3; i++) {
      b.cyl(1.7, 1.7, 8, 7, pal.steelDark, 3 + i * 2.6, 17.4, sz * (14.5 + i * 0.9), { rot: [sz * -0.55, 0, -0.35] });
    }
    // кормовая корзина
    b.box(8, 7, 20, pal.steelDark, -21, 10, 0, { tint: 0xd8d2c4 });
    b.box(7, 6.6, 8, pal.rust, -22, 11.4, -5.5, { tint: 0xfff0d6 });
    b.box(7, 6.6, 8, pal.dark, -22, 11.4, 5.5, { tint: 0xfff0d6 });
    // прожектор
    b.cyl(3.4, 3.4, 6, 8, pal.dark, 12, 21.4, 10.6, { rot: [0, 0, HALF_PI] });
    b.cyl(2.7, 2.7, 1.4, 8, isPlayer ? pal.glow : pal.redDim, 15.6, 21.4, 10.6, { rot: [0, 0, HALF_PI] });
    // антенна
    b.cyl(0.6, 0.95, 56, 5, pal.steelDark, -13, 44, 9, { rot: [-0.08, 0, 0.12] });
    b.sphere(1.3, 5, 4, accent, -13.8, 72.4, 9);
    // запасные траки на борту башни
    for (let i = 0; i < 2; i++) b.box(7, 1.8, 2.6, pal.steelDark, 8 + i * 7.4, 13.4, -17.6, { tint: 0xd2ccbd });
  } else if (shape === 'blocky') {
    // ---- БАСТИОН / ЛИНЕЙНЫЙ: гранёная башня ----
    const big = type === 'bastion';
    const lenB = big ? 40 : 33;
    const widB = big ? 48 : 37;
    const lenT = big ? 33 : 27;
    const widT = big ? 39 : 29;
    const h = big ? 23 : 20;
    b.frustum(lenB, widB, lenT, widT, h, pal.body, 0, 4, 0, { tint: 0xfff5e3 });
    b.box(lenT - 2, 3.2, widT - 2, pal.light, -1, 4 + h + 1.2, 0, { tint: 0xfdf3df });
    // бортовые экраны башни
    for (const sz of [-1, 1]) {
      b.box(lenB * 0.8, h * 0.72, 3.2, pal.dark, -1, 4 + h * 0.5, sz * (widB * 0.5 + 1.2), { tint: 0xfff0db });
      addBolts(b, pal.steelLight, [-lenB * 0.28, 0, lenB * 0.26], [4 + h * 0.34, 4 + h * 0.68], sz * (widB * 0.5 + 3), 1.2, 1.8);
      // идентификационные полосы
      b.box(lenB * 0.34, 4.6, 1, accent, -lenB * 0.1, 4 + h * 0.62, sz * (widB * 0.5 + 2.9));
      b.box(lenB * 0.1, 4.6, 1, accent, lenB * 0.16, 4 + h * 0.62, sz * (widB * 0.5 + 2.9));
      if (big) b.box(lenB * 0.42, h * 0.5, 2.6, pal.rust, -lenB * 0.06, 4 + h * 0.44, sz * (widB * 0.5 + 3.2), { rot: [0, 0, 0.02] });
    }
    // щёки и маска
    for (const sz of [-1, 1]) {
      b.box(4, h * 0.8, 11, pal.dark, lenB * 0.38, 4 + h * 0.52, sz * (widB * 0.27), { rot: [0, sz * 0.3, 0] });
    }
    b.box(16, h * 0.86, widB * 0.46, pal.dark, lenB * 0.5 + 2, 4 + h * 0.56, 0, { tint: 0xfff0da });
    b.cyl(7 + (big ? 1.4 : 0), 8 + (big ? 1.4 : 0), 7, 10, pal.rust, lenB * 0.5 + 8.5, 4 + h * 0.56, 0, { rot: [0, 0, HALF_PI], tint: 0xffe8c8 });
    // командирская башенка
    const cx = -lenB * 0.16;
    const cz = big ? 7.5 : 5.5;
    b.cyl(big ? 8.2 : 6.6, big ? 9 : 7.4, big ? 7 : 5.4, 10, pal.body, cx, 4 + h + 5, cz, { tint: 0xfff5e0 });
    b.cyl(big ? 7 : 5.6, big ? 7 : 5.6, 2, 10, pal.dark, cx, 4 + h + 9.6, cz);
    b.box(big ? 4.4 : 3.4, 1.6, big ? 6.4 : 5.4, pal.steelDark, cx, 4 + h + 11.2, cz);
    // пулемёт на башенке
    b.box(4, 3.4, 4.4, pal.steelDark, cx + 2, 4 + h + 12, cz);
    b.cyl(0.9, 0.9, 18, 5, pal.steelDark, cx + 11.4, 4 + h + 12.6, cz, { rot: [0, 0, HALF_PI] });
    b.box(6, 5, 0.8, pal.steelDark, cx + 7, 4 + h + 12.8, cz + 2.4);
    // второй люк
    b.cyl(5.4, 6, 2.6, 10, pal.dark, lenB * 0.12, 4 + h + 3.2, -widB * 0.22);
    b.box(3, 1.4, 5, pal.steelDark, lenB * 0.12, 4 + h + 5, -widB * 0.22);
    // дымовые гранатомёты
    for (const sz of [-1, 1]) for (let i = 0; i < 4; i++) {
      b.cyl(1.9, 1.9, 9, 7, pal.steelDark, -lenB * 0.16 + i * 3, 4 + h * 0.5 + 2, sz * (widB * 0.52 + 2.6), { rot: [sz * -0.62, 0, -0.2] });
    }
    // кормовая ниша
    b.box(big ? 11 : 9, big ? 12 : 9, widB * 0.56, pal.dark, -lenB * 0.5 - 2, 4 + h * 0.44, 0, { tint: 0xfff1dc });
    b.box(big ? 9 : 7, big ? 9 : 7, widB * 0.26, pal.rust, -lenB * 0.5 - 6, 4 + h * 0.56, -widB * 0.15, { tint: 0xffe8c6 });
    b.box(big ? 9 : 7, big ? 9 : 7, widB * 0.26, pal.wood, -lenB * 0.5 - 6, 4 + h * 0.56, widB * 0.15, { tint: 0xffedc8 });
    // антенны
    b.cyl(0.65, 1.05, big ? 66 : 54, 5, pal.steelDark, -lenB * 0.36, 4 + h + 36, -widB * 0.34, { rot: [0.1, 0, 0.08] });
    if (big) b.cyl(0.6, 0.95, 44, 5, pal.steelDark, lenB * 0.2, 4 + h + 27, -widB * 0.36, { rot: [0.14, 0, -0.06] });
    // прожектор
    b.cyl(3.6, 3.6, 6, 8, pal.dark, lenB * 0.26, 4 + h + 6, widB * 0.3, { rot: [0, 0, HALF_PI] });
    b.cyl(2.8, 2.8, 1.4, 8, isPlayer ? pal.glow : pal.redDim, lenB * 0.26 + 3.8, 4 + h + 6, widB * 0.3, { rot: [0, 0, HALF_PI] });
    // запасные траки
    for (let i = 0; i < 3; i++) b.box(6, 2, 2.8, pal.steelDark, -lenB * 0.15 + i * 7, 4 + h + 3.8, widB * 0.3, { tint: 0xd5cfc0 });
  } else if (shape === 'sleek') {
    // ---- ОСА: низкая обтекаемая башня ----
    b.frustum(30, 31, 23, 23, 13, pal.body, 0, 4, 0, { tint: 0xfff6e2, offX: -1.5 });
    b.box(21, 2.6, 21, pal.light, -2, 18, 0, { tint: 0xfff6e4 });
    b.box(10, 8.4, 10.6, pal.dark, 13.5, 10.6, 0, { tint: 0xfff1da });
    b.cyl(6.4, 7, 5, 10, pal.rust, 16.4, 10.6, 0, { rot: [0, 0, HALF_PI], tint: 0xffe9cb });
    for (const sz of [-1, 1]) {
      b.box(19, 3.2, 1.8, accent, 0, 12.4, sz * 13.4);
      b.box(19, 1.8, 1.8, pal.white, 0, 9.4, sz * 13.6);
      b.box(8, 4.4, 2.2, pal.dark, -9, 15.4, sz * 11.8);
    }
    b.cyl(5, 5.6, 4.4, 10, pal.body, -5.5, 19.4, -4.2, { tint: 0xfff5e2 });
    b.cyl(4.2, 4.2, 1.6, 10, pal.dark, -5.5, 22.2, -4.2);
    b.box(2.8, 1.2, 4.4, pal.steelDark, -5.5, 23.3, -4.2);
    // кормовой багажник
    b.box(11, 7, 17, pal.dark, -16, 10, 0, { tint: 0xfff1da });
    b.box(8, 5.6, 7, pal.rust, -17.4, 12, -5, { tint: 0xffe7c4 });
    b.box(8, 5.6, 7, pal.steelDark, -17.4, 12, 5, { tint: 0xd6d0c2 });
    // антенны
    b.cyl(0.55, 0.9, 62, 5, pal.steelDark, -12, 48, 7.4, { rot: [-0.06, 0, 0.14] });
    b.cyl(0.5, 0.8, 42, 5, pal.steelDark, -9, 38, -8.4, { rot: [0.06, 0, 0.1] });
    b.sphere(1.2, 5, 4, accent, -12.7, 79, 7.4);
    // дымы
    for (const sz of [-1, 1]) for (let i = 0; i < 3; i++) b.cyl(1.5, 1.5, 7, 7, pal.steelDark, 4 + i * 2.4, 15.2, sz * 12.2, { rot: [sz * -0.5, 0, -0.3] });
    // прожектор
    b.cyl(2.8, 2.8, 4.6, 8, pal.dark, 10.4, 20, 8.4, { rot: [0, 0, HALF_PI] });
    b.cyl(2.2, 2.2, 1.2, 8, isPlayer ? pal.glow : pal.redDim, 13.2, 20, 8.4, { rot: [0, 0, HALF_PI] });
  } else if (shape === 'wedge') {
    // ---- РАЗВЕДЧИК: клиновидная низкая башня с красным сенсором ----
    b.frustum(26, 26, 16, 17, 12, pal.body, 0, 4, 0, { tint: 0xfff2df, offX: -2 });
    b.box(16, 2.4, 18, pal.dark, -2.5, 17, 0, { tint: 0xffe9d4 });
    b.box(7.6, 7.6, 8.6, pal.dark, 11, 9, 0, { tint: 0xffe8d2 });
    // сенсорная полоса (красная)
    b.box(2.4, 4.6, 15, pal.red, 9.4, 10.4, 0);
    b.box(1.6, 2.2, 4, pal.amber, 10.4, 10.4, 0);
    // красные бортовые молнии
    for (const sz of [-1, 1]) {
      b.box(17, 2.6, 1.6, pal.accent, -1, 10.2, sz * 11.2);
      b.box(7, 2.6, 1.6, pal.accent, -8, 10.2, sz * 11.2);
      b.box(10, 3.6, 2, pal.rust, -6, 14.4, sz * 9.8);
    }
    b.cyl(4.2, 4.8, 3.6, 9, pal.body, -4, 19.4, 4.4, { tint: 0xfff2de });
    b.cyl(3.4, 3.4, 1.4, 9, pal.dark, -4, 21.6, 4.4);
    // две антенны
    b.cyl(0.5, 0.85, 54, 5, pal.steelDark, -9, 44, 6.8, { rot: [0, 0, 0.16] });
    b.cyl(0.5, 0.85, 42, 5, pal.steelDark, -8, 38, -6.6, { rot: [0, 0, 0.08] });
    b.sphere(1.1, 5, 4, pal.red, -9.6, 71, 6.8);
    // корзина
    b.box(7, 6, 13, pal.steelDark, -14.4, 9, 0, { tint: 0xd7cdbc });
    b.box(6, 5, 5.4, pal.rust, -15, 10.4, -3.4, { tint: 0xffe6c8 });
    // дымы
    for (const sz of [-1, 1]) for (let i = 0; i < 2; i++) b.cyl(1.4, 1.4, 6.4, 7, pal.steelDark, 1 + i * 2.6, 14.6, sz * 10.6, { rot: [sz * -0.55, 0, -0.3] });
  } else if (shape === 'fortress') {
    // ---- ТЯЖЁЛЫЙ: массивная башня-крепость ----
    b.frustum(46, 54, 36, 42, 26, pal.body, 0, 4, 0, { tint: 0xfff2df });
    b.box(33, 4, 39, pal.light, -1, 31.5, 0, { tint: 0xfdf1dc });
    // накладные бронеплиты
    for (const sz of [-1, 1]) {
      b.box(38, 21, 5, pal.dark, 0, 16.5, sz * (27 + 2), { tint: 0xffecd7 });
      b.box(30, 12, 3.4, pal.rust, -2, 17, sz * (27 + 5.6), { tint: 0xe6d4c0 });
      addBolts(b, pal.steelLight, [-17, -9, 0, 9, 17], [10, 24], sz * (27 + 7.6), 1.7, 2.6);
      b.box(31, 5, 1.4, accent, 0, 23, sz * (27 + 7.8));
      b.box(8, 5, 1.4, accent, -16, 23, sz * (27 + 7.8));
      // красные габариты
      b.box(4, 3, 2, pal.red, 16, 12, sz * (27 + 7.4));
    }
    // лобовая маска-«лоб»
    b.box(20, 24, 34, pal.dark, 25, 16, 0, { tint: 0xffe9d0 });
    b.box(8, 9, 12, pal.rust, 32, 18, 0, { tint: 0xffe0ba });
    for (const sz of [-1, 1]) b.box(5, 20, 9, pal.rust, 25, 15, sz * 25, { rot: [0, sz * 0.36, 0] });
    // командирская рубка с пулемётом
    b.cyl(9, 10, 7, 10, pal.body, -7, 38.6, 9);
    b.cyl(8, 8, 2.2, 10, pal.dark, -7, 43.2, 9);
    b.box(5, 1.8, 7, pal.steelDark, -7, 44.8, 9);
    b.box(6, 6, 6, pal.steelDark, -2, 42.4, 9);
    b.box(12, 9, 1.4, pal.steel, 2, 44, 12.2);
    b.cyl(1, 1, 20, 5, pal.steelDark, 8, 43, 9, { rot: [0, 0, HALF_PI] });
    // второй люк и вентилятор
    b.cyl(6, 6.8, 3, 10, pal.dark, 6, 34, -11);
    b.cyl(4.6, 4.6, 2, 10, pal.steelDark, -9, 35, -10);
    // дымовые гранатомёты
    for (const sz of [-1, 1]) for (let i = 0; i < 4; i++) b.cyl(2.1, 2.1, 10, 7, pal.steelDark, -19 + i * 3.6, 21, sz * (31.5 + i * 0.7), { rot: [sz * -0.5, 0, -0.12] });
    // кормовая корзина
    b.box(12, 13, 34, pal.dark, -27, 15, 0, { tint: 0xffecd6 });
    b.box(10, 10, 10, pal.rust, -29, 17, -10, { tint: 0xffe0bc });
    b.box(10, 10, 10, pal.wood, -29, 17, 4, { tint: 0xffe8c2 });
    // антенны
    b.cyl(0.7, 1.1, 68, 5, pal.steelDark, -19, 62, -16, { rot: [0.08, 0, 0.1] });
    b.cyl(0.6, 1, 46, 5, pal.steelDark, -18, 50, 16, { rot: [-0.1, 0, 0.06] });
    b.sphere(1.3, 5, 4, pal.red, -19.8, 96, -16);
    // прожектор
    b.cyl(4, 4, 7, 8, pal.dark, 16, 39.4, 17, { rot: [0, 0, HALF_PI] });
    b.cyl(3.1, 3.1, 1.6, 8, pal.amber, 20, 39.4, 17, { rot: [0, 0, HALF_PI] });
  } else if (shape === 'mortar') {
    // ---- ГРОЗА: открытая миномётная установка ----
    b.frustum(34, 36, 26, 28, 10, pal.body, 0, 4, 0, { tint: 0xfff0d8 });
    b.box(24, 3.4, 22, pal.dark, -2, 16.5, 0, { tint: 0xffe9cf });
    // станина и амортизаторы
    for (const sz of [-1, 1]) {
      b.box(22, 5, 4, pal.steelDark, -1, 19.4, sz * 10);
      b.cyl(2.6, 2.6, 12, 7, pal.steel, 8, 22, sz * 10, { rot: [0, 0, 0.7] });
      b.box(5, 9, 4.4, pal.rust, -13, 21, sz * 12.4, { tint: 0xffe2ba });
    }
    // сошник-плита
    b.box(7, 17, 23, pal.dark, 11.5, 25.4, 0, { rot: [0, 0, 0.62], tint: 0xffe8ca });
    // боекомплект вокруг
    for (let i = 0; i < 4; i++) {
      b.cyl(2.8, 2.8, 13, 7, pal.steelDark, -15 + i * 4.4, 22, -12.4, { rot: [HALF_PI, 0, 0], tint: 0xfff0d0 });
    }
    for (let i = 0; i < 3; i++) {
      b.box(8, 7, 6.4, pal.rust, -12 + i * 8, 20, 13, { rot: [0, i * 0.3, 0], tint: 0xffe8c0 });
    }
    // красный маяк зарядки
    b.cyl(2.6, 3.2, 4, 7, pal.steelDark, -15, 23.4, 4.6);
    b.sphere(2.4, 7, 5, pal.red, -15, 26.6, 4.6);
    // антенна
    b.cyl(0.6, 0.9, 52, 5, pal.steelDark, -14, 48, 8, { rot: [0.05, 0, 0.16] });
    b.sphere(1.1, 5, 4, pal.red, -14.5, 74, 8);
  } else if (shape === 'goliath') {
    // ---- ГОЛИАФ: исполинская башня с двумя стволами ----
    b.frustum(84, 92, 68, 74, 16, pal.dark, 0, 4, 0, { tint: 0xffe8d2 });
    b.box(76, 4, 82, pal.rustDark, 0, 6, 0, { tint: 0xf4d9c2 });
    b.frustum(74, 82, 62, 68, 34, pal.body, 0, 8, 0, { tint: 0xfff0dc });
    b.box(54, 5, 58, pal.dark, -2, 45, 0, { tint: 0xffe6cc });
    // бортовые бронеподушки с красными щелями
    for (const sz of [-1, 1]) {
      b.box(62, 30, 9, pal.dark, -4, 27, sz * 46, { tint: 0xffe2ca });
      b.box(50, 18, 6, pal.rustDark, -8, 26, sz * 51.4, { tint: 0xe8cfb8 });
      b.box(40, 5, 2, pal.gRed, -8, 31, sz * 55.2);
      b.box(8, 5, 2, pal.gRedDim, 26, 31, sz * 55.2);
      addBolts(b, pal.steel, [-26, -12, 2, 16], [18, 36], sz * 54.3, 2.4, 3);
      for (let i = 0; i < 4; i++) {
        b.cone(4.2, 18, 5, pal.steelDark, -26 + i * 16, 30, sz * 52, { rot: [0, 0, sz * 0.62] });
      }
    }
    // лобовая надстройка (маска двух орудий)
    b.box(30, 38, 66, pal.dark, 38, 27, 0, { tint: 0xffe4c8 });
    for (const sz of [-1, 1]) {
      b.cyl(13.4, 14.6, 12, 12, pal.rust, 52, 25, sz * 17, { rot: [0, 0, HALF_PI], tint: 0xffdcc0 });
      b.box(9, 26, 16, pal.goliathAccent, 42, 27, sz * 31, { rot: [0, sz * 0.3, 0] });
      b.box(4, 6, 22, pal.dark, 28, 44, sz * 23);
    }
    // красный «визор» над орудиями
    b.box(3.4, 6.4, 44, pal.gRed, 52.9, 43, 0);
    b.box(2.4, 3, 10, pal.gAmber, 54, 43, 0);
    for (const sz of [-1, 1]) {
      b.box(4, 10, 12, pal.steelDark, 51, 38, sz * 32);
      b.box(1.6, 4, 7, pal.gRedDim, 53.2, 39, sz * 32);
    }
    // верхняя надстройка: рубка, РЛС, антенны
    b.box(42, 9, 46, pal.body, -8, 49, 0, { tint: 0xffecd6 });
    b.box(34, 3, 38, pal.rustDark, -10, 55, 0, { tint: 0xf0d8c2 });
    // командирская рубка с прожектором
    b.cyl(10.5, 11.5, 8, 12, pal.dark, 8, 59, 13, { tint: 0xffe6cc });
    b.cyl(9, 9, 2.6, 12, pal.rustDark, 8, 64.4, 13);
    b.box(8, 4, 12, pal.steelDark, 16, 66, 13);
    b.sphere(4.4, 8, 6, pal.gRed, 25.6, 66, 13);
    b.cyl(5, 5, 3, 8, pal.steelDark, 27.6, 66, 13, { rot: [0, 0, HALF_PI] });
    // второй пост и радар
    b.cyl(7.4, 8.4, 6, 10, pal.dark, 10, 58.6, -14, { tint: 0xffe4ca });
    b.cyl(6.2, 6.2, 2, 10, pal.body, 10, 62.4, -14);
    b.cyl(3, 3, 14, 7, pal.steelDark, -14, 64, -10);
    b.add(new THREE.SphereGeometry(17, 14, 6, 0, TAU, 0, Math.PI * 0.42), pal.steelLight, { pos: [-14, 76, -10], rot: [0.5, 0, -0.9], scale: [1, 0.45, 1], tint: 0xc8beb0 });
    b.box(3, 3, 18, pal.steelDark, -14, 80, -2);
    // паучьи антенны и «рога»
    for (const [ax, az, ah, tilt] of [[-24, -22, 78, 0.24], [-24, 22, 62, -0.2], [-34, 0, 90, 0]]) {
      b.cyl(1.2, 1.9, ah, 6, pal.steelDark, ax, 52 + ah / 2, az, { rot: [0, 0, tilt], tint: 0xbeb4a6 });
      b.sphere(1.8, 6, 5, pal.gRed, ax + Math.sin(-tilt) * ah / 2, 52 + ah, az);
    }
    // кормовая корзина с боеприпасами
    b.box(18, 22, 56, pal.dark, -43, 24, 0, { tint: 0xffe2c4 });
    for (const sz of [-1, 1]) {
      b.box(14, 14, 22, pal.rust, -46, 31, sz * 18, { tint: 0xffdcb8 });
      b.cyl(8.4, 8.4, 20, 12, pal.steelDark, -48, 18, sz * 30, { rot: [HALF_PI, 0, 0], tint: 0xd8c8b6 });
    }
    // дымовые гранатомёты
    for (const sz of [-1, 1]) for (let i = 0; i < 5; i++) {
      b.cyl(2.6, 2.6, 12, 7, pal.steelDark, -34 + i * 4.4, 38, sz * 36, { rot: [sz * -0.5, 0, -0.1] });
    }
    // шипы на крыше башни
    for (let i = 0; i < 5; i++) b.cone(2.6, 13, 4, pal.steelDark, -26 + i * 11, 57, 0, { rot: [0, 0, 0.2] });
  }
}

// --------------------------------------------------------------------------------------------
// Орудие
// --------------------------------------------------------------------------------------------

function buildGun(b, S, pal, type, isPlayer) {
  const R = S.gunR;
  const len = S.gunLen;
  const accent = pal.accent;
  if (type === 'mortar') {
    // миномётный ствол: толстый, с раструбом и обручами
    b.cyl(R * 1.16, R * 1.4, 10, 12, pal.gunDark, 0, 0, 0, { rot: [0, 0, HALF_PI] });
    b.cyl(R * 0.86, R * 0.94, len - 8, 12, pal.gunSteel, 2 + (len - 8) / 2, 0, 0, { rot: [0, 0, HALF_PI], tint: 0xe8e2d4 });
    for (const fx of [0.3, 0.62]) b.cyl(R * 1.02, R * 1.02, 5, 12, pal.gunDark, len * fx, 0, 0, { rot: [0, 0, HALF_PI] });
    // дульный раструб
    b.cyl(R * 1.12, R * 0.98, 7, 12, pal.gunDark, len - 4, 0, 0, { rot: [0, 0, HALF_PI] });
    b.cyl(R * 0.92, R * 0.92, 2.4, 12, pal.steelDark, len + 0.8, 0, 0, { rot: [0, 0, HALF_PI], tint: 0x2a2824 });
    // красная полоса на стволе
    b.cyl(R * 0.99, R * 0.99, 5, 12, accent, len * 0.46, 0, 0, { rot: [0, 0, HALF_PI] });
    return;
  }
  // базовая часть и кожух
  b.cyl(R * 1.42, R * 1.6, 12, 10, pal.gunDark, 3, 0, 0, { rot: [0, 0, HALF_PI], tint: 0xfff0e0 });
  b.box(R * 3.2, R * 2.6, R * 2.6, pal.dark, 2, 0, 0, { tint: 0xfff0dc });
  // ствол
  const barrelLen = len - 14;
  b.cyl(R * 0.86, R * 1.02, barrelLen, 10, pal.gunSteel, 6 + barrelLen / 2, 0, 0, { rot: [0, 0, HALF_PI], tint: 0xf0ece0 });
  // эжектор/утолщение
  if (type !== 'scout' && type !== 'osa') {
    b.cyl(R * 1.25, R * 1.25, Math.max(9, len * 0.14), 10, pal.gunDark, len * 0.46, 0, 0, { rot: [0, 0, HALF_PI] });
    b.cyl(R * 1.34, R * 1.34, 2.4, 10, pal.steelDark, len * 0.46 - 6, 0, 0, { rot: [0, 0, HALF_PI] });
    b.cyl(R * 1.34, R * 1.34, 2.4, 10, pal.steelDark, len * 0.46 + 6, 0, 0, { rot: [0, 0, HALF_PI] });
  }
  // дульный тормоз
  const brakeLen = type === 'heavy' || type === 'goliath' ? 14 : type === 'scout' ? 5 : 9;
  if (type === 'scout') {
    // пламегаситель с прорезями
    b.cyl(R * 1.25, R * 1.05, 6, 8, pal.gunDark, len - 2, 0, 0, { rot: [0, 0, HALF_PI] });
    for (let i = 0; i < 3; i++) b.box(1.6, R * 2.6, R * 2.6, pal.charcoal, len - 4 + i * 1.8, 0, 0);
  } else {
    b.cyl(R * 1.42, R * 1.42, brakeLen, 10, pal.gunDark, len - brakeLen / 2, 0, 0, { rot: [0, 0, HALF_PI], tint: 0xfff0e0 });
    b.box(brakeLen * 0.5, R * 3.1, R * 2.7, pal.gunDark, len - brakeLen * 0.5, 0, 0, { tint: 0xfff0e0 });
    // прорези тормоза
    for (const dx of [-brakeLen * 0.24, brakeLen * 0.24]) {
      b.box(brakeLen * 0.14, R * 3.3, R * 2.9, pal.charcoal, len - brakeLen * 0.5 + dx, 0, 0);
    }
    b.cyl(R * 0.8, R * 0.8, 1.4, 10, pal.charcoal, len + 0.4, 0, 0, { rot: [0, 0, HALF_PI] });
  }
  // цветовая полоса у дула
  if (type !== 'scout') {
    b.cyl(R * 1.08, R * 1.08, 5, 10, accent, len * 0.78, 0, 0, { rot: [0, 0, HALF_PI] });
    if (isPlayer) b.cyl(R * 1.1, R * 1.1, 2.4, 10, pal.white, len * 0.78 + 5, 0, 0, { rot: [0, 0, HALF_PI] });
  }
}

/** Текстуры номеров/эмблем для танков. */
function createTankDecalTextures() {
  const defs = {
    strela: { text: '01', color: '#f3e8c8', sub: 'БРФ' },
    bastion: { text: '02', color: '#f3e8c8', sub: 'БРФ' },
    osa: { text: '03', color: '#f3e8c8', sub: 'БРФ' },
    scout: { text: 'Р-1', color: '#f0653c', sub: 'ВРАГ' },
    line: { text: 'Л-2', color: '#f0653c', sub: 'ВРАГ' },
    heavy: { text: 'Т-3', color: '#f0653c', sub: 'ВРАГ' },
    mortar: { text: 'Г-4', color: '#f7a04a', sub: 'ОГОНЬ' },
    goliath: { text: 'Г-5', color: '#ff5a34', sub: 'ГОЛИАФ' }
  };
  const out = {};
  for (const [type, d] of Object.entries(defs)) {
    out[type] = makeTextTexture(
      [
        { text: d.text, size: 46, weight: 700, color: d.color, y: 2, spacing: 2 },
        { text: d.sub, size: 12, weight: 600, color: d.color, y: 50, spacing: 3, font: '"IBM Plex Mono", Consolas, monospace' }
      ],
      { w: 140, h: 68 }
    );
  }
  return out;
}

/**
 * Создаёт визуал танка: корпус, башню, орудие(я), гусеницы, номерные декали.
 * Возвращает структуру для анимации в Render3D.
 */
function createTankVisual(type, isPlayer, pal, tex, mats) {
  const S = TANK_SPECS[type] || TANK_SPECS.strela;
  const hullB = new GeoBuilder();
  buildHull(hullB, S, pal, type, isPlayer);
  const turretB = new GeoBuilder();
  buildTurret(turretB, S, pal, type, isPlayer);
  const gunB = new GeoBuilder();
  buildGun(gunB, S, pal, type, isPlayer);

  const root = new THREE.Group();
  root.name = 'tank:' + type;
  const hull = new THREE.Group();
  root.add(hull);
  hull.add(hullB.build(pal, { castShadow: true, receiveShadow: true }));

  // --- гусеницы: две текстурированные ленты с анимацией смещения ---
  const trackGeo = new THREE.BoxGeometry(S.L * 0.94, S.trackH, S.trackW);
  const treadTex = tex.tread.clone();
  treadTex.needsUpdate = true;
  treadTex.wrapS = THREE.RepeatWrapping;
  treadTex.wrapT = THREE.RepeatWrapping;
  treadTex.repeat.set((S.L * 0.94) / 28, 1);
  const treadMat = new THREE.MeshStandardMaterial({
    map: treadTex,
    color: S.treadColor,
    roughness: 0.88,
    metalness: 0.38
  });
  for (const sz of [-1, 1]) {
    const tm = new THREE.Mesh(trackGeo, treadMat);
    tm.position.set(0, 2 + S.trackH / 2, sz * (S.W / 2 - S.trackW / 2));
    tm.castShadow = true;
    tm.receiveShadow = true;
    hull.add(tm);
  }

  // --- башня ---
  const turret = new THREE.Group();
  turret.position.set(S.turretX, S.turretY, 0);
  root.add(turret);
  turret.add(turretB.build(pal, { castShadow: true, receiveShadow: true }));

  // --- орудие(я) ---
  const gunProto = gunB.build(pal, { castShadow: true, receiveShadow: true });
  const gunZs = type === 'goliath' ? [-17, 17] : [0];
  const guns = gunZs.map((gz) => {
    const g = gunProto.clone(true);
    g.position.set(S.gunX, S.gunY, gz);
    if (S.gunTilt) g.rotation.z = S.gunTilt;
    turret.add(g);
    return g;
  });
  // --- номерные декали ---
  const decalGeo = new THREE.PlaneGeometry(19, 9.2);
  const decalMat = makeDecalMaterial(tex.tankNumbers[type] || tex.tankNumbers.strela, { opacity: 0.88 });
  const decals = [];
  for (const sz of [-1, 1]) {
    const d = new THREE.Mesh(decalGeo, decalMat);
    d.position.set(S.decalX, S.decalY, sz * (S.decalZ + 0.4));
    d.rotation.y = sz > 0 ? 0 : Math.PI;
    if (type === 'goliath') d.scale.set(1.7, 1.7, 1);
    d.renderOrder = 3;
    turret.add(d);
    decals.push(d);
  }
  // кормовая декаль на корпусе
  const rearDecal = new THREE.Mesh(new THREE.PlaneGeometry(20, 9.8), decalMat);
  rearDecal.position.set(-S.L * 0.483, S.hullTop * 0.72, 0);
  rearDecal.rotation.y = -HALF_PI;
  rearDecal.renderOrder = 3;
  if (type === 'goliath') rearDecal.scale.set(1.6, 1.6, 1);
  hull.add(rearDecal);
  decals.push(rearDecal);

  return {
    type,
    spec: S,
    root,
    hull,
    turret,
    guns,
    gunProto,
    trackGeo,
    treadMat,
    treadTex,
    decalMat,
    decalGeos: [decalGeo],
    isPlayer,
    trackOffset: 0,
    prevAngle: 0,
    roll: 0,
    lights: []
  };
}

/** Освобождает геометрию/материалы, принадлежащие только этому танку. */
function disposeTankVisual(entry, { keepMats = false } = {}) {
  if (!entry) return;
  const geos = new Set();
  entry.root.traverse((o) => {
    if (o.isMesh && o.geometry) geos.add(o.geometry);
  });
  for (const g of geos) g.dispose();
  entry.decalMat.dispose();
  if (!keepMats) {
    entry.treadMat.dispose();
    entry.treadTex.dispose();
  }
}


// ============================================================================================
// 7. Пулы эффектов: спрайтовые частицы, обломки, кольца, подпалины, следы гусениц
// ============================================================================================

const _c = new THREE.Color();
const _v = new THREE.Vector3();

/** Пул билборд-спрайтов с индивидуальной прозрачностью/цветом/скоростью. */
class SpritePool {
  constructor(scene, { tex, max, blending = THREE.AdditiveBlending, fog = false, renderOrder = 10, depthTest = true, toneMapped = true }) {
    this.max = max;
    this.items = [];
    this.cursor = 0;
    this.group = new THREE.Group();
    this.group.renderOrder = renderOrder;
    scene.add(this.group);
    for (let i = 0; i < max; i++) {
      const mat = new THREE.SpriteMaterial({
        map: tex,
        color: 0xffffff,
        transparent: true,
        opacity: 0,
        depthWrite: false,
        depthTest,
        blending,
        fog,
        toneMapped
      });
      const sprite = new THREE.Sprite(mat);
      sprite.visible = false;
      sprite.renderOrder = renderOrder;
      this.group.add(sprite);
      this.items.push({
        sprite,
        mat,
        active: false,
        life: 0,
        life0: 1,
        vx: 0, vy: 0, vz: 0,
        gravity: 0,
        drag: 0,
        size0: 1, size1: 1,
        opacity0: 1,
        fadeIn: 0.06,
        fadeOut: 0.6,
        spin: 0,
        floor: null,
        sizePow: 0.6,
        sway: 0,
        swayPhase: 0,
        x: 0, y: 0, z: 0
      });
    }
  }

  spawn(o) {
    if (!o) return null;
    const it = this.items[this.cursor];
    this.cursor = (this.cursor + 1) % this.max;
    it.active = true;
    it.life0 = it.life = Math.max(0.02, o.life || 0.5);
    it.x = o.x || 0;
    it.y = o.y || 0;
    it.z = o.z || 0;
    it.vx = o.vx || 0;
    it.vy = o.vy || 0;
    it.vz = o.vz || 0;
    it.gravity = o.gravity || 0;
    it.drag = o.drag || 0;
    it.size0 = o.size0 !== undefined ? o.size0 : o.size || 10;
    it.size1 = o.size1 !== undefined ? o.size1 : it.size0;
    it.opacity0 = o.opacity !== undefined ? o.opacity : 1;
    it.fadeIn = o.fadeIn !== undefined ? o.fadeIn : 0.06;
    it.fadeOut = o.fadeOut !== undefined ? o.fadeOut : 0.6;
    it.spin = o.spin || 0;
    it.floor = o.floor !== undefined ? o.floor : null;
    it.sizePow = o.sizePow !== undefined ? o.sizePow : 0.6;
    it.sway = o.sway || 0;
    it.swayPhase = Math.random() * TAU;
    it.baseX = it.x;
    it.baseZ = it.z;
    it.mat.color.set(o.color !== undefined ? o.color : 0xffffff);
    it.mat.rotation = o.rotation || 0;
    it.sprite.visible = true;
    it.sprite.position.set(it.x, it.y, it.z);
    it.sprite.scale.set(it.size0, it.size0, 1);
    it.mat.opacity = it.opacity0 * (it.fadeIn > 0 ? 0 : 1);
    // emit-хук: если нужна вспышка в момент спавна
    return it;
  }

  update(dt) {
    if (dt <= 0) return;
    for (let i = 0; i < this.max; i++) {
      const it = this.items[i];
      if (!it.active) continue;
      it.life -= dt;
      if (it.life <= 0) {
        it.active = false;
        it.sprite.visible = false;
        continue;
      }
      const t = 1 - it.life / it.life0;
      if (it.drag > 0) {
        const k = Math.exp(-it.drag * dt);
        it.vx *= k;
        it.vy *= k;
        it.vz *= k;
      }
      it.vy += it.gravity * dt;
      it.x += it.vx * dt;
      it.y += it.vy * dt;
      it.z += it.vz * dt;
      if (it.floor !== null && it.y < it.floor) {
        it.y = it.floor;
        it.vy = Math.abs(it.vy) * 0.25;
        it.vx *= 0.7;
        it.vz *= 0.7;
      }
      let ox = 0;
      let oz = 0;
      if (it.sway > 0) {
        ox = Math.sin(t * 2.4 + it.swayPhase) * it.sway;
        oz = Math.cos(t * 1.9 + it.swayPhase * 1.7) * it.sway;
      }
      it.sprite.position.set(it.x + ox, it.y, it.z + oz);
      const size = lerp(it.size0, it.size1, Math.pow(t, it.sizePow));
      it.sprite.scale.set(size, size, 1);
      let a = 1;
      if (it.fadeIn > 0) a *= smooth(0, it.fadeIn, t);
      a *= 1 - smooth(1 - it.fadeOut, 1, t);
      it.mat.opacity = it.opacity0 * a;
      if (it.spin) it.mat.rotation += it.spin * dt;
    }
  }

  killAll() {
    for (const it of this.items) {
      it.active = false;
      it.sprite.visible = false;
    }
  }

  dispose() {
    for (const it of this.items) {
      it.mat.dispose();
      this.group.remove(it.sprite);
    }
    this.items.length = 0;
    this.group.removeFromParent();
  }
}

/** Пул летящих обломков: низкополигональные куски металла/бетона с гравитацией и отскоком. */
class DebrisPool {
  constructor(scene, { max = 56, mats }) {
    this.max = max;
    this.items = [];
    this.cursor = 0;
    this.group = new THREE.Group();
    scene.add(this.group);
    const geos = [
      new THREE.BoxGeometry(6, 4, 5),
      new THREE.TetrahedronGeometry(4.4, 0),
      new THREE.BoxGeometry(10, 1.3, 6),
      new THREE.CylinderGeometry(2.6, 3.2, 8, 6),
      new THREE.BoxGeometry(4, 8, 4)
    ];
    const mlist = [mats.char, mats.charRust, mats.steelDark, mats.concreteDark, mats.rust];
    for (let i = 0; i < max; i++) {
      const mesh = new THREE.Mesh(geos[i % geos.length], mlist[i % mlist.length]);
      mesh.castShadow = true;
      mesh.visible = false;
      this.group.add(mesh);
      this.items.push({ mesh, active: false, life: 0, life0: 1, vx: 0, vy: 0, vz: 0, ax: 0, ay: 0, az: 0, rx: 0, ry: 0, rz: 0, size: 1 });
    }
  }

  spawn(x, y, z, vx, vy, vz, size = 1, life = 3.2) {
    const it = this.items[this.cursor];
    this.cursor = (this.cursor + 1) % this.max;
    it.active = true;
    it.life = it.life0 = life;
    it.x = x; it.y = y; it.z = z;
    it.vx = vx; it.vy = vy; it.vz = vz;
    it.ax = (Math.random() - 0.5) * 14;
    it.ay = (Math.random() - 0.5) * 14;
    it.az = (Math.random() - 0.5) * 14;
    it.rx = Math.random() * TAU; it.ry = Math.random() * TAU; it.rz = Math.random() * TAU;
    it.size = size;
    it.mesh.visible = true;
    it.mesh.position.set(x, y, z);
    it.mesh.scale.setScalar(size);
    it.mesh.rotation.set(it.rx, it.ry, it.rz);
  }

  update(dt) {
    if (dt <= 0) return;
    for (const it of this.items) {
      if (!it.active) continue;
      it.life -= dt;
      if (it.life <= 0) {
        it.active = false;
        it.mesh.visible = false;
        continue;
      }
      it.vy -= 560 * dt;
      it.x += it.vx * dt;
      it.y += it.vy * dt;
      it.z += it.vz * dt;
      const floor = 2.2 * it.size;
      if (it.y < floor) {
        it.y = floor;
        if (it.vy < -30) {
          it.vy = -it.vy * 0.34;
          it.vx *= 0.62;
          it.vz *= 0.62;
          it.ax *= 0.4; it.az *= 0.4;
        } else {
          it.vy = 0;
          it.vx *= 0.86;
          it.vz *= 0.86;
          it.ax *= 0.6; it.ay *= 0.6; it.az *= 0.6;
        }
      }
      it.rx += it.ax * dt;
      it.rz += it.az * dt;
      it.ry += it.ay * dt;
      it.mesh.position.set(it.x, it.y, it.z);
      it.mesh.rotation.set(it.rx, it.ry, it.rz);
      if (it.life < 0.6) it.mesh.scale.setScalar(it.size * clamp(it.life / 0.6, 0, 1));
    }
  }

  burst(x, z, count, power = 1) {
    for (let i = 0; i < count; i++) {
      const a = Math.random() * TAU;
      const sp = (70 + Math.random() * 190) * power;
      this.spawn(
        x + Math.cos(a) * 8 + (Math.random() - 0.5) * 14,
        14 + Math.random() * 26,
        z + Math.sin(a) * 8 + (Math.random() - 0.5) * 14,
        Math.cos(a) * sp,
        120 + Math.random() * 230 * power,
        Math.sin(a) * sp,
        0.7 + Math.random() * 0.9,
        2.6 + Math.random() * 2.4
      );
    }
  }

  killAll() {
    for (const it of this.items) {
      it.active = false;
      it.mesh.visible = false;
    }
  }

  dispose() {
    for (const it of this.items) {
      it.mesh.geometry?.dispose();
      this.group.remove(it.mesh);
    }
    // геометрии шарятся между элементами — освобождаем уникальные через Set
    const geos = new Set();
    for (const it of this.items) if (it.mesh.geometry) geos.add(it.mesh.geometry);
    for (const g of geos) g.dispose();
    this.items.length = 0;
    this.group.removeFromParent();
  }
}

/** Пул плоских колец ударной волны на земле. */
class RingPool {
  constructor(scene, { max = 20 } = {}) {
    this.items = [];
    this.cursor = 0;
    this.group = new THREE.Group();
    scene.add(this.group);
    const geo = new THREE.RingGeometry(0.82, 1.0, 48);
    geo.rotateX(-HALF_PI);
    this.geo = geo;
    for (let i = 0; i < max; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: 0xffb060,
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
        toneMapped: true
      });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.visible = false;
      mesh.renderOrder = 6;
      this.group.add(mesh);
      this.items.push({ mesh, mat, active: false, life: 0, life0: 1, r0: 10, r1: 100, opacity0: 1, y: 0.9 });
    }
  }

  spawn({ x, z, r0 = 10, r1 = 100, life = 0.4, color = 0xffb060, opacity = 0.85, y = 0.9, ease = 'out' }) {
    const it = this.items[this.cursor];
    this.cursor = (this.cursor + 1) % this.items.length;
    it.active = true;
    it.life = it.life0 = Math.max(0.05, life);
    it.r0 = r0; it.r1 = r1; it.opacity0 = opacity; it.y = y; it.ease = ease;
    it.mat.color.set(color);
    it.mesh.position.set(x, y, z);
    it.mesh.visible = true;
    it.mesh.scale.set(r0, 1, r0);
    it.mat.opacity = opacity;
    return it;
  }

  update(dt) {
    if (dt <= 0) return;
    for (const it of this.items) {
      if (!it.active) continue;
      it.life -= dt;
      if (it.life <= 0) {
        it.active = false;
        it.mesh.visible = false;
        continue;
      }
      const t = 1 - it.life / it.life0;
      const e = it.ease === 'out' ? easeOutCubic(t) : t;
      const r = lerp(it.r0, it.r1, e);
      it.mesh.scale.set(r, 1, r);
      it.mat.opacity = it.opacity0 * Math.pow(1 - t, 1.6);
    }
  }

  killAll() {
    for (const it of this.items) {
      it.active = false;
      it.mesh.visible = false;
    }
  }

  dispose() {
    for (const it of this.items) {
      it.mat.dispose();
      this.group.remove(it.mesh);
    }
    this.geo.dispose();
    this.items.length = 0;
    this.group.removeFromParent();
  }
}

/** Пул подпалин на земле: медленно выцветают. */
class ScorchPool {
  constructor(scene, tex, { max = 26 } = {}) {
    this.items = [];
    this.cursor = 0;
    this.group = new THREE.Group();
    scene.add(this.group);
    const geo = new THREE.PlaneGeometry(1, 1);
    geo.rotateX(-HALF_PI);
    this.geo = geo;
    for (let i = 0; i < max; i++) {
      const mat = new THREE.MeshBasicMaterial({
        map: tex,
        transparent: true,
        opacity: 0,
        depthWrite: false,
        color: 0xffffff,
        polygonOffset: true,
        polygonOffsetFactor: -3,
        polygonOffsetUnits: -3,
        toneMapped: true
      });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.visible = false;
      mesh.renderOrder = 2;
      this.group.add(mesh);
      this.items.push({ mesh, mat, active: false, age: 0, life: 30, size: 100, maxOp: 0.85 });
    }
  }

  spawn(x, z, size) {
    const it = this.items[this.cursor];
    this.cursor = (this.cursor + 1) % this.items.length;
    it.active = true;
    it.age = 0;
    it.life = 32 + Math.random() * 14;
    it.size = size;
    it.maxOp = 0.8 + Math.random() * 0.12;
    it.mesh.visible = true;
    it.mesh.position.set(x + (Math.random() - 0.5) * size * 0.12, 0.3, z + (Math.random() - 0.5) * size * 0.12);
    it.mesh.rotation.y = Math.random() * TAU;
    it.mesh.scale.set(size, 1, size);
    it.mat.opacity = 0;
  }

  update(dt) {
    if (dt <= 0) return;
    for (const it of this.items) {
      if (!it.active) continue;
      it.age += dt;
      if (it.age >= it.life) {
        it.active = false;
        it.mesh.visible = false;
        continue;
      }
      const fadeIn = smooth(0, 0.25, it.age);
      const fadeOut = 1 - smooth(it.life - 10, it.life, it.age);
      it.mat.opacity = it.maxOp * fadeIn * fadeOut;
    }
  }

  killAll() {
    for (const it of this.items) {
      it.active = false;
      it.mesh.visible = false;
    }
  }

  dispose() {
    for (const it of this.items) {
      it.mat.dispose();
      this.group.remove(it.mesh);
    }
    this.geo.dispose();
    this.items.length = 0;
    this.group.removeFromParent();
  }
}

/** Следы гусениц: кольцевой буфер инстансированных декалей. */
class TrackDecals {
  constructor(scene, tex, { max = 420 } = {}) {
    this.max = max;
    this.cursor = 0;
    const geo = new THREE.PlaneGeometry(1, 1);
    geo.rotateX(-HALF_PI);
    this.geo = geo;
    this.mat = new THREE.MeshBasicMaterial({
      map: tex,
      transparent: true,
      opacity: 0.5,
      depthWrite: false,
      color: 0xffffff,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
      toneMapped: true
    });
    this.mesh = new THREE.InstancedMesh(geo, this.mat, max);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 1;
    this.mesh.receiveShadow = false;
    scene.add(this.mesh);
    this._m = new THREE.Matrix4();
    this._q = new THREE.Quaternion();
    this._p = new THREE.Vector3();
    this._s = new THREE.Vector3();
    this._zero = new THREE.Matrix4().makeScale(0, 0, 0);
    for (let i = 0; i < max; i++) this.mesh.setMatrixAt(i, this._zero);
    this.mesh.instanceMatrix.needsUpdate = true;
  }

  add(x, z, angle, width, length = 10) {
    const i = this.cursor;
    this.cursor = (this.cursor + 1) % this.max;
    this._p.set(x, 0.42, z);
    this._q.setFromAxisAngle(_v.set(0, 1, 0), HALF_PI - angle);
    this._s.set(width, 1, length);
    this._m.compose(this._p, this._q, this._s);
    this.mesh.setMatrixAt(i, this._m);
    this.mesh.instanceMatrix.needsUpdate = true;
  }

  clear() {
    for (let i = 0; i < this.max; i++) this.mesh.setMatrixAt(i, this._zero);
    this.mesh.instanceMatrix.needsUpdate = true;
    this.cursor = 0;
  }

  dispose() {
    this.geo.dispose();
    this.mat.dispose();
    this.mesh.removeFromParent();
    this.mesh.dispose?.();
  }
}


// ============================================================================================
// 8. Текстуры-подписи и класс Render3D: инициализация, камера, синхронизация мира
// ============================================================================================

function makeBarrelMarkTexture() {
  const c = makeCanvas(128, 128);
  const ctx = c.getContext('2d');
  ctx.clearRect(0, 0, 128, 128);
  // ромб
  ctx.save();
  ctx.translate(64, 64);
  ctx.rotate(Math.PI / 4);
  ctx.fillStyle = '#e8b23c';
  ctx.fillRect(-40, -40, 80, 80);
  ctx.strokeStyle = '#1b1814';
  ctx.lineWidth = 7;
  ctx.strokeRect(-40, -40, 80, 80);
  ctx.fillStyle = '#1b1814';
  ctx.fillRect(-31, -31, 62, 62);
  ctx.restore();
  // пламя + «!»
  ctx.fillStyle = '#ffb43c';
  ctx.beginPath();
  ctx.moveTo(64, 26);
  ctx.quadraticCurveTo(84, 50, 76, 66);
  ctx.quadraticCurveTo(72, 84, 56, 86);
  ctx.quadraticCurveTo(42, 82, 42, 64);
  ctx.quadraticCurveTo(44, 50, 52, 42);
  ctx.quadraticCurveTo(54, 54, 60, 56);
  ctx.quadraticCurveTo(57, 40, 64, 26);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#1b1814';
  ctx.fillRect(60, 56, 8, 18);
  ctx.beginPath();
  ctx.arc(64, 82, 4.4, 0, TAU);
  ctx.fill();
  // подпись
  ctx.fillStyle = '#f4e7c8';
  ctx.font = '700 13px Oswald, "Arial Narrow", sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('ОГНЕОПАСНО', 64, 122);
  return toTexture(c, { aniso: 4 });
}

function makeAllTextures(aniso) {
  const tex = {};
  tex.glow = makeGlowTexture(128);
  tex.flare = makeFlareTexture(128);
  tex.puff = makePuffTexture(256);
  tex.fire = makeFireTexture(128);
  tex.ring = makeRingTexture(256);
  tex.scorch = makeScorchTexture(256);
  tex.tread = makeTreadTexture();
  tex.concrete = makeConcreteTexture(256);
  tex.dirt = makeDirtTexture(256);
  tex.dirt.repeat.set(26, 26);
  tex.trackDecal = makeTrackDecalTexture();
  tex.hazard = makeHazardTexture(128);
  tex.ground = makeGroundTexture(aniso);

  tex.kpSign = makeTextTexture(
    [
      { text: 'КП-7', size: 92, weight: 700, color: '#f4e8c8', y: 4, spacing: 2 },
      { text: 'ПЕРЕКРЁСТОК · ПУНКТ УПРАВЛЕНИЯ', size: 20, weight: 600, color: '#f0a558', y: 108, spacing: 3, font: '"IBM Plex Mono", Consolas, monospace' }
    ],
    { w: 640, h: 152, bg: '#201d17', border: { color: '#d98a48', width: 6 } }
  );
  tex.kpSignSide = makeTextTexture(
    [
      { text: 'КП-4', size: 92, weight: 700, color: '#f4e8c8', y: 4, spacing: 2 },
      { text: 'ОПОРНЫЙ ПУНКТ · СЕКТОР 04', size: 20, weight: 600, color: '#f0a558', y: 108, spacing: 3, font: '"IBM Plex Mono", Consolas, monospace' }
    ],
    { w: 640, h: 152, bg: '#201d17', border: { color: '#d98a48', width: 6 } }
  );
  tex.kpNumber = makeTextTexture([{ text: '7', size: 102, weight: 700, color: '#f3e6c4', y: 4 }], { w: 128, h: 128 });
  tex.warnPlate = makeSignTexture('СТОП', { sub: 'ОПАСНАЯ ЗОНА', w: 256, h: 96 });
  tex.containerMarks = [
    makeTextTexture(
      [
        { text: 'БРФ-07', size: 82, weight: 700, color: '#efe5ca', y: 0, spacing: 4 },
        { text: 'ПОЛИГОН · ПЕРЕКРЁСТОК-7', size: 21, weight: 600, color: '#efe5ca', y: 96, spacing: 3, font: '"IBM Plex Mono", Consolas, monospace' }
      ],
      { w: 512, h: 132 }
    ),
    makeTextTexture(
      [
        { text: 'ОПАСНЫЙ ГРУЗ', size: 64, weight: 700, color: '#f4e7c8', y: 2, spacing: 2 },
        { text: 'СЕКТОР 04 · 24 ТОННЫ', size: 21, weight: 600, color: '#f4e7c8', y: 96, spacing: 3, font: '"IBM Plex Mono", Consolas, monospace' }
      ],
      { w: 512, h: 132 }
    ),
    makeTextTexture(
      [
        { text: 'ВОЕНТОРГ-9', size: 74, weight: 700, color: '#efe5ca', y: 4, spacing: 3 },
        { text: 'НЕ КАНТОВАТЬ · ВЕРХ', size: 21, weight: 600, color: '#efe5ca', y: 98, spacing: 3, font: '"IBM Plex Mono", Consolas, monospace' }
      ],
      { w: 512, h: 132 }
    ),
    makeTextTexture(
      [
        { text: 'АРСЕНАЛ · 12', size: 70, weight: 700, color: '#3a2a1c', y: 4, spacing: 3 },
        { text: 'СОБСТВЕННОСТЬ ПОЛИГОНА', size: 21, weight: 600, color: '#3a2a1c', y: 98, spacing: 3, font: '"IBM Plex Mono", Consolas, monospace' }
      ],
      { w: 512, h: 132 }
    )
  ];
  tex.containerEnd = makeTextTexture([{ text: '07', size: 78, weight: 700, color: '#f1e6c8', y: 6, spacing: 2 }], { w: 128, h: 128 });
  tex.barrelMark = makeBarrelMarkTexture();
  tex.tankNumbers = createTankDecalTextures();
  tex.pickupRepair = makePickupTexture('repair');
  tex.pickupRage = makePickupTexture('rage');
  return tex;
}

const MUZZLE_Y = { player: 44, scout: 34, line: 43, heavy: 58, mortar: 48, goliath: 76 };

export class Render3D {
  constructor(canvas, { quality = 'high', forceHardware = false } = {}) {
    if (!canvas || typeof canvas.getContext !== 'function') throw new Error('Render3D: canvas is required');
    this.canvas = canvas;
    this.quality = ['low', 'medium', 'high'].includes(quality) ? quality : 'high';
    this.destroyed = false;
    this._contextLost = false;
    this.time = 0;
    this.frames = 0;
    this.width = 1;
    this.height = 1;
    this.dpr = 1;
    this._q = 1;
    this._reduced = false;
    this._orbit = 0;
    this._orbitTarget = 0;
    this._followMode = false;
    this._followPitch = 0;
    this._camReady = false;
    this._shake = 0;
    this._fovKick = 0;
    this._focus = { x: ARENA.playerSpawn.x, y: ARENA.playerSpawn.y };
    this._playerPos = { x: ARENA.playerSpawn.x, y: ARENA.playerSpawn.y };
    this._camForward = { x: 0, y: -1 };
    this._aim = { x: ARENA.playerSpawn.x, y: ARENA.playerSpawn.y - 260 };
    this._eventCount = 0;
    this._rnd = mulberry32(1312);
    this._lastFrameDt = 0;

    // Определяем программный растеризатор (SwiftShader/llvmpipe): для него включаем
    // облегчённый профиль (без MSAA, тени 1024 PCF, меньше DPR/частиц, небо без облаков),
    // чтобы headless-QA и слабые машины оставались играбельными. forceHardware — для эталонных скриншотов.
    let software = false;
    try {
      const probe = document.createElement('canvas');
      const pgl = probe.getContext('webgl2') || probe.getContext('webgl');
      if (pgl) {
        const ext = pgl.getExtension('WEBGL_debug_renderer_info');
        const str = String(ext ? pgl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : pgl.getParameter(pgl.RENDERER));
        software = /swiftshader|llvmpipe|softpipe|software|basic render/i.test(str);
        const lose = pgl.getExtension('WEBGL_lose_context');
        if (lose) lose.loseContext();
      }
    } catch (e) {
      software = false;
    }
    this.software = software && !forceHardware;
    this.forceHardware = !!forceHardware;

    // --- WebGL ---
    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: !this.software,
      alpha: false,
      powerPreference: 'high-performance',
      stencil: false,
      preserveDrawingBuffer: false
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.36;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = this.software ? THREE.PCFShadowMap : THREE.PCFSoftShadowMap;
    this.renderer.setClearColor(0x241c1a, 1);
    this.renderer.autoClear = true;
    this.maxAniso = Math.min(8, this.renderer.capabilities.getMaxAnisotropy() || 4);

    this._onLost = (e) => {
      e.preventDefault();
      this._contextLost = true;
    };
    canvas.addEventListener('webglcontextlost', this._onLost, false);

    // --- текстуры, материалы, палитры ---
    this.tex = makeAllTextures(this.maxAniso);
    this.mats = createMaterials(this.tex);
    const M = this.mats;
    const mkPal = (prefix, accent, accentDeep) => ({
      body: M[prefix + 'Body'],
      dark: M[prefix + 'Dark'],
      light: M[prefix + 'Light'],
      accent,
      accentDeep,
      steel: M.steelDark,
      steelLight: M.steelLight,
      gunSteel: M.gunSteel,
      gunDark: M.gunSteelDark,
      rubber: M.rubber,
      rust: M.rust,
      rustDark: M.rustDark,
      wood: M.wood,
      charcoal: M.charcoal,
      glow: M.lamp,
      white: M.lampWhite,
      red: M.lampRed,
      redDim: M.lampRedDim,
      amber: M.lampAmber,
      gRed: M.goliathGlow,
      gRedDim: M.goliathGlowDim,
      gAmber: M.goliathAmber,
      glass: M.glass,
      goliathAccent: M.goliathAccent
    });
    this.palettes = {
      strela: mkPal('strela', M.orangeAccent, M.orangeAccentDeep),
      bastion: mkPal('bastion', M.orangeAccent, M.orangeAccentDeep),
      osa: mkPal('osa', M.orangeAccent, M.orangeAccentDeep),
      scout: mkPal('scout', M.enemyAccent, M.enemyAccentDeep),
      line: mkPal('line', M.enemyAccent, M.enemyAccentDeep),
      heavy: mkPal('heavy', M.enemyAccent, M.enemyAccentDeep),
      mortar: mkPal('mortar', M.orangePainted, M.enemyAccentDeep),
      goliath: mkPal('goliath', M.enemyAccent, M.enemyAccentDeep)
    };
    this._ownedTextures = [];

    // --- сцена, камера ---
    this.scene = new THREE.Scene();
    this.scene.fog = new THREE.FogExp2(0xdfa77a, 0.0003);
    this.camera = new THREE.PerspectiveCamera(46, 1, 4, 12000);
    this.camera.position.set(ARENA.playerSpawn.x, 200, ARENA.playerSpawn.y + 450);
    this.camera.lookAt(ARENA.playerSpawn.x, 20, ARENA.playerSpawn.y - 100);

    // --- небо ---
    this.sky = createSky();
    this.sky.uniforms.uClouds.value = this.software ? 0 : 1;
    this.scene.add(this.sky.mesh);

    // --- свет: низкое солнце + прохладная заливка + тёплый контровой fill ---
    this.hemi = new THREE.HemisphereLight(0x9fbde8, 0x5b4658, 1.66);
    this.scene.add(this.hemi);

    this.sun = new THREE.DirectionalLight(0xffb463, 4.7);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    this.sun.shadow.camera.left = -760;
    this.sun.shadow.camera.right = 760;
    this.sun.shadow.camera.top = 760;
    this.sun.shadow.camera.bottom = -760;
    this.sun.shadow.camera.near = 200;
    this.sun.shadow.camera.far = 3200;
    this.sun.shadow.bias = -0.00035;
    this.sun.shadow.normalBias = 1.1;
    this.sun.shadow.radius = 2.2;
    this.scene.add(this.sun);
    this.scene.add(this.sun.target);

    this.fill = new THREE.DirectionalLight(0xffd2a8, 0.9);
    this.fill.position.set(520, 620, 980);
    this.scene.add(this.fill);
    this.rim = new THREE.DirectionalLight(0x9db6de, 0.42);
    this.rim.position.set(800, 380, -500);
    this.scene.add(this.rim);

    // --- земля и статичный мир ---
    this.ground = buildGround(M, this.tex);
    this.scene.add(this.ground);
    this.scenery = buildScenery(M, this.tex);
    this.scene.add(this.scenery.group);

    // статичные огни (маяки вышек, фонари, окна)
    this.staticGlows = [];
    for (const g of this.scenery.glows) {
      const mat = new THREE.SpriteMaterial({
        map: this.tex.glow,
        color: g.color,
        transparent: true,
        opacity: g.opacity,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        fog: false,
        toneMapped: true
      });
      const sp = new THREE.Sprite(mat);
      sp.position.set(g.x, g.y, g.z);
      const sc = g.size * (1 + (g.pulse || 0) * 0.35);
      sp.scale.set(sc, sc, 1);
      sp.renderOrder = 9;
      this.scene.add(sp);
      this.staticGlows.push({ sprite: sp, mat, base: g.opacity, pulse: g.pulse || 0, speed: g.speed || 1, phase: this._rnd() * TAU });
    }

    // --- пулы эффектов ---
    const T = this.tex;
    this.glow = new SpritePool(this.scene, { tex: T.glow, max: 190, blending: THREE.AdditiveBlending, renderOrder: 12 });
    this.flare = new SpritePool(this.scene, { tex: T.flare, max: 24, blending: THREE.AdditiveBlending, renderOrder: 14 });
    this.sparks = new SpritePool(this.scene, { tex: T.glow, max: 180, blending: THREE.AdditiveBlending, renderOrder: 13 });
    this.fire = new SpritePool(this.scene, { tex: T.fire, max: 110, blending: THREE.AdditiveBlending, renderOrder: 11 });
    this.smoke = new SpritePool(this.scene, { tex: T.puff, max: 170, blending: THREE.NormalBlending, fog: true, renderOrder: 8, depthTest: true });
    this.dust = new SpritePool(this.scene, { tex: T.puff, max: 130, blending: THREE.NormalBlending, fog: true, renderOrder: 7, depthTest: true });
    this.debris = new DebrisPool(this.scene, { max: 64, mats: M });
    this.rings = new RingPool(this.scene, { max: 22 });
    this.scorch = new ScorchPool(this.scene, T.scorch, { max: 30 });
    this.trackDecals = new TrackDecals(this.scene, T.trackDecal, { max: 460 });

    // --- динамические источники света (вспышки) ---
    this.flashLights = [];
    for (let i = 0; i < 2; i++) {
      const l = new THREE.PointLight(0xffb060, 0, 760, 2);
      l.position.set(0, 80, 0);
      l.castShadow = false;
      this.scene.add(l);
      this.flashLights.push({ light: l, life: 0, life0: 1, power: 0 });
    }

    // --- динамические сущности ---
    this.tanks = new Map();
    this.tracers = new Map();
    this.smokeEntries = new Map();
    this.pickupEntries = new Map();
    this.spawnMarkers = new Map();
    this.bossRings = new Map();
    this.obstacleEntries = new Map();
    this.obstacleWrecks = new Map();
    this.wrecks = [];
    this.pendingBlasts = [];
    this._beamGeo = null;

    // --- прицел на земле ---
    this.reticleMat = new THREE.MeshBasicMaterial({
      color: 0xffb060,
      transparent: true,
      opacity: 0.92,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
      toneMapped: true,
      fog: false
    });
    this.reticle = this._buildReticle();
    this.scene.add(this.reticle);
    this.reticleGlowMat = new THREE.SpriteMaterial({
      map: T.glow,
      color: 0xffa050,
      transparent: true,
      opacity: 0.24,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      fog: false,
      toneMapped: true
    });
    this.reticleGlow = new THREE.Sprite(this.reticleGlowMat);
    this.reticleGlow.scale.set(150, 150, 1);
    this.reticleGlow.renderOrder = 5;
    this.reticle.add(this.reticleGlow);

    // --- пыль в воздухе ---
    this._initAmbientDust();
    // --- фоновые дымы труб ---
    this._plumeTimers = this.scenery.plumes.map((p) => this._rnd() * 2.5);
    this._windT = 0;

    // --- статичные укрытия (до первого render, чтобы кадр был полным) ---
    for (const ob of OBSTACLES) this._createObstacle({ ...ob, alive: true });

    // --- размеры и качество ---
    const cw = canvas.clientWidth || canvas.width || 960;
    const ch = canvas.clientHeight || canvas.height || 600;
    const dpr = typeof window !== 'undefined' && window.devicePixelRatio ? window.devicePixelRatio : 1;
    this.resize(cw, ch, dpr);
  }

  // ==========================================================================================
  // Ретикул и фоновая пыль
  // ==========================================================================================

  _buildReticle() {
    const g = new THREE.Group();
    const mat = this.reticleMat;
    const flat = (geo) => {
      geo.rotateX(-HALF_PI);
      const m = new THREE.Mesh(geo, mat);
      m.renderOrder = 6;
      return m;
    };
    const outer = flat(new THREE.RingGeometry(27, 29.6, 56));
    g.add(outer);
    const inner = flat(new THREE.RingGeometry(13.6, 15.2, 40));
    g.add(inner);
    // рисочки по сторонам
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * TAU;
      const t = flat(new THREE.PlaneGeometry(2.4, 11));
      t.position.set(Math.cos(a) * 38, 0.05, Math.sin(a) * 38);
      t.rotation.y = -a;
      g.add(t);
    }
    // диагональные короткие рисочки
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * TAU + Math.PI / 4;
      const t = flat(new THREE.PlaneGeometry(1.6, 6));
      t.position.set(Math.cos(a) * 35, 0.05, Math.sin(a) * 35);
      t.rotation.y = -a;
      g.add(t);
    }
    const dot = flat(new THREE.CircleGeometry(2.6, 16));
    dot.position.y = 0.06;
    g.add(dot);
    // дуги-«скобки» снаружи
    for (let i = 0; i < 4; i++) {
      const a0 = i * HALF_PI + 0.28;
      const arc = flat(new THREE.RingGeometry(42, 44, 16, 1, a0, 0.62));
      g.add(arc);
    }
    g.rotation.x = 0;
    return g;
  }

  _initAmbientDust() {
    const N = 320;
    const pos = new Float32Array(N * 3);
    const seed = new Float32Array(N);
    for (let i = 0; i < N; i++) {
      pos[i * 3] = ARENA.width / 2 + (this._rnd() - 0.5) * 1900;
      pos[i * 3 + 1] = 8 + this._rnd() * 170;
      pos[i * 3 + 2] = ARENA.height / 2 + (this._rnd() - 0.5) * 1500;
      seed[i] = this._rnd() * TAU;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const mat = new THREE.PointsMaterial({
      map: this.tex.glow,
      color: 0xffd9a8,
      size: 4.2,
      sizeAttenuation: true,
      transparent: true,
      opacity: 0.55,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: true,
      fog: false
    });
    this.ambientDust = new THREE.Points(geo, mat);
    this.ambientDust.frustumCulled = false;
    this.ambientDust.renderOrder = 9;
    this.ambientDust.userData = { N, seed, base: pos.slice() };
    this.scene.add(this.ambientDust);
  }

  // ==========================================================================================
  // Размеры и качество
  // ==========================================================================================

  resize(width, height, dpr) {
    if (this.destroyed) return;
    this.width = Math.max(1, Math.round(finite(width, this.width)));
    this.height = Math.max(1, Math.round(finite(height, this.height)));
    this.dpr = clamp(finite(dpr, 1), 0.5, 4);
    this._applyViewport();
    if (this._camReady) {
      this._focus.x = clamp(this._focus.x, -200, ARENA.width + 200);
      this._placeCamera(0, this._reduced, this._cameraParams());
    }
  }

  setQuality(quality) {
    if (this.destroyed) return;
    const q = ['low', 'medium', 'high'].includes(quality) ? quality : 'high';
    if (q === this.quality) {
      this._applyViewport();
      return;
    }
    this.quality = q;
    this._applyViewport();
  }

  _applyViewport() {
    const caps = this.software ? { low: 0.6, medium: 0.7, high: 0.8 } : { low: 1, medium: 1.25, high: 1.75 };
    const pr = Math.min(this.dpr, caps[this.quality] || caps.high);
    this._q = this.software
      ? { low: 0.38, medium: 0.48, high: 0.58 }[this.quality]
      : { low: 0.5, medium: 0.78, high: 1 }[this.quality];
    this.renderer.setPixelRatio(pr);
    this.renderer.setSize(this.width, this.height, true);
    this.camera.aspect = this.width / Math.max(1, this.height);
    this.camera.updateProjectionMatrix();
    // тени
    const shadowOn = this.quality !== 'low';
    const size = this.software ? 1024 : this.quality === 'high' ? 2048 : 1024;
    const wasCast = this.sun.castShadow;
    this.sun.castShadow = shadowOn;
    this.renderer.shadowMap.enabled = shadowOn;
    if (this.sun.shadow.mapSize.x !== size) {
      this.sun.shadow.mapSize.set(size, size);
      if (this.sun.shadow.map) {
        this.sun.shadow.map.dispose();
        this.sun.shadow.map = null;
      }
    }
    if (wasCast !== shadowOn) {
      // пересобрать программы материалов при смене набора теней
      this.scene.traverse((o) => {
        if (o.isMesh && o.material) {
          const arr = Array.isArray(o.material) ? o.material : [o.material];
          for (const m of arr) if (m) m.needsUpdate = true;
        }
      });
    }
    this.renderer.shadowMap.needsUpdate = true;
  }

  // ==========================================================================================
  // Камера
  // ==========================================================================================

  _cameraParams() {
    const a = this.width / Math.max(1, this.height);
    if (a < 0.82) {
      // портрет: выше и дальше, широкий угол — видно поле впереди и сам танк
      return { dist: 660, height: 350, lead: 102, fov: 61, targetY: 18, focusLead: 0.1 };
    }
    if (a < 1.32) {
      return { dist: 470, height: 198, lead: 148, fov: 50, targetY: 22, focusLead: 0.14 };
    }
    return { dist: 374, height: 138, lead: 156, fov: 45.5, targetY: 21, focusLead: 0.16 };
  }

  _placeShadow(cx, cz) {
    const sx = Math.round(cx / 8) * 8;
    const sz = Math.round(cz / 8) * 8;
    this.sun.target.position.set(sx, 0, sz);
    this.sun.position.set(sx + SUN_DIR_LIGHT.x * 1600, SUN_DIR_LIGHT.y * 1600, sz + SUN_DIR_LIGHT.z * 1600);
    this.sun.target.updateMatrixWorld();
  }

  _placeCamera(dt, reduced, params, opts = {}) {
    const q = params || this._cameraParams();
    const focus = this._focus;
    const orbit = this._orbit;
    const sin = Math.sin(orbit);
    const cos = Math.cos(orbit);
    const t = this.time;
    // В режиме свободной камеры мышь меняет и возвышение: вверх — смотрим на горизонт,
    // вниз — чуть более сверху. В аркадной орбите и на тач-устройстве остаётся базовый ракурс.
    let camDist = q.dist;
    let camHeight = q.height;
    if (this._followMode) {
      const baseElev = Math.atan2(q.height, q.dist);
      const radius = Math.hypot(q.height, q.dist);
      const elev = clamp(baseElev + finite(this._followPitch, 0) * 0.42, 0.15, 1.02);
      camDist = Math.cos(elev) * radius;
      camHeight = Math.sin(elev) * radius;
    }
    let camX = focus.x + sin * camDist;
    let camY = camHeight;
    let camZ = focus.y + cos * camDist;
    let tgX = focus.x - sin * q.lead;
    let tgY = q.targetY;
    let tgZ = focus.y - cos * q.lead;
    const amp = reduced ? 0 : 1;
    const s2 = this._shake * this._shake * amp;
    if (dt > 0) {
      this._shake = Math.max(0, this._shake - dt * (1.35 + this._shake * 1.1));
      this._fovKick = damp(this._fovKick, 0, 8, dt);
    }
    camX += (Math.sin(t * 41.3) * 0.6 + Math.sin(t * 27.7 + 1.3) * 0.4) * s2 * 15;
    camY += (Math.sin(t * 37.1 + 2.1) * 0.5 + Math.sin(t * 51.3) * 0.5) * s2 * 9;
    camZ += Math.sin(t * 33.9 + 0.7) * s2 * 11;
    tgX += Math.sin(t * 29.3 + 1.9) * s2 * 7;
    tgY += Math.sin(t * 43.7 + 0.4) * s2 * 5;
    tgZ += Math.sin(t * 35.1 + 2.7) * s2 * 7;
    const roll = Math.sin(t * 39.1 + 0.8) * s2 * 0.017;
    // лёгкое «дыхание» камеры
    if (!reduced) {
      camY += Math.sin(t * 0.42) * 1.4;
      camX += Math.sin(t * 0.31 + 1.2) * 1.2;
    }
    this.camera.position.set(camX, camY, camZ);
    this.camera.fov = q.fov + (reduced ? 0 : this._fovKick);
    this.camera.up.set(0, 1, 0);
    this.camera.lookAt(tgX, tgY, tgZ);
    if (roll) this.camera.rotateZ(roll);
    this.camera.updateProjectionMatrix();
    this.camera.updateMatrixWorld(true);
    this._camForward.x = -sin;
    this._camForward.y = -cos;
    this._camParams = q;
    this._placeShadow(focus.x - sin * 130, focus.y - cos * 130);
    this._camReady = true;
    void opts;
  }

  _initCamera(game) {
    if (this._camReady) return;
    const p = game && game.player;
    const px = p && Number.isFinite(p.x) ? p.x : ARENA.playerSpawn.x;
    const py = p && Number.isFinite(p.y) ? p.y : ARENA.playerSpawn.y;
    this._focus.x = px;
    this._focus.y = py;
    this._playerPos.x = px;
    this._playerPos.y = py;
    this._orbit = this._orbitTarget;
    this._placeCamera(0, this._reduced, this._cameraParams());
  }

  _updateCamera(game, dt, frame, reduced) {
    const p = game && game.player;
    const px = p && Number.isFinite(p.x) ? p.x : this._focus.x;
    const py = p && Number.isFinite(p.y) ? p.y : this._focus.y;
    this._playerPos.x = px;
    this._playerPos.y = py;
    const vx = p && Number.isFinite(p.vx) ? p.vx : 0;
    const vy = p && Number.isFinite(p.vy) ? p.vy : 0;
    const aim = frame && frame.aim && Number.isFinite(frame.aim.x) && Number.isFinite(frame.aim.y) ? frame.aim : null;
    const q = this._cameraParams();
    let tx = px + clamp(vx * q.focusLead, -72, 72);
    let ty = py + clamp(vy * q.focusLead, -72, 72);
    if (aim) {
      tx += clamp((aim.x - px) * 0.07, -44, 44);
      ty += clamp((aim.y - py) * 0.07, -44, 44);
    }
    if (!this._camReady) {
      this._focus.x = tx;
      this._focus.y = ty;
      this._orbit = this._orbitTarget;
    } else if (dt > 0) {
      this._focus.x = damp(this._focus.x, tx, 5.2, dt);
      this._focus.y = damp(this._focus.y, ty, 5.2, dt);
      this._orbit = damp(this._orbit, this._orbitTarget, this._followMode ? 12 : 7.5, dt);
    }
    this._placeCamera(dt, reduced, q);
  }

  orbit(dt, axis) {
    if (this.destroyed) return;
    this._followMode = false;
    const d = clamp(finite(dt, 0), 0, 0.1);
    const a = clamp(finite(axis, 0), -1, 1);
    if (a === 0) return;
    // Свободная орбита без упора: Q/E (и стрелки камеры) крутят её на все 360°.
    this._orbitTarget = this._orbitTarget - a * d * 2.25;
    if (Math.abs(this._orbitTarget) > Math.PI * 8) {
      const wrap = Math.round(this._orbitTarget / (Math.PI * 2)) * Math.PI * 2;
      this._orbitTarget -= wrap;
      this._orbit -= wrap;
    }
  }

  /**
   * Танковое управление: камера плавно становится за корпусом и смотрит вдоль него.
   * yaw — мировой угол корпуса (0 = восток, +π/2 = юг). Вызывается каждый кадр из main.
   * В отличие от ручного orbit(), здесь нет клампа ±75° — камера следует за танком на 360°.
   */
  follow(dt, yaw, pitch = 0) {
    if (this.destroyed) return;
    const d = clamp(finite(dt, 0), 0, 0.1);
    const a = finite(yaw, -Math.PI / 2);
    this._followMode = true;
    this._followPitch = clamp(finite(pitch, 0), -1, 1);
    // Переводим направление взгляда камеры в угол орбиты (см. _placeCamera).
    const desired = Math.atan2(-Math.cos(a), -Math.sin(a));
    let cur = finite(this._orbit, 0);
    // Держим угол в компактном диапазоне, чтобы не накапливать обороты.
    if (Math.abs(cur) > Math.PI * 4) {
      const wrap = Math.round(cur / (Math.PI * 2)) * Math.PI * 2;
      this._orbit -= wrap;
      this._orbitTarget -= wrap;
      cur = this._orbit;
    }
    const delta = Math.atan2(Math.sin(desired - cur), Math.cos(desired - cur));
    this._orbitTarget = cur + delta;
    if (d <= 0 || !this._camReady) {
      this._orbit = this._orbitTarget;
    }
  }

  /** Текущее направление взгляда камеры в мировых углах (0 = восток, +π/2 = юг). */
  getLookYaw() {
    return Math.atan2(-Math.cos(this._orbit), -Math.sin(this._orbit));
  }

  mapMove(v) {
    const x = v && Number.isFinite(v.x) ? v.x : 0;
    const y = v && Number.isFinite(v.y) ? v.y : 0;
    const th = this._orbit;
    const c = Math.cos(th);
    const s = Math.sin(th);
    return { x: x * c - y * s, y: -x * s - y * c };
  }

  screenToWorld(screenX, screenY, game) {
    if (!this._camReady) this._initCamera(game);
    const w = Math.max(1, this.width);
    const h = Math.max(1, this.height);
    const sx = finite(screenX, w / 2);
    const sy = finite(screenY, h / 2);
    const nx = (sx / w) * 2 - 1;
    const ny = -(sy / h) * 2 + 1;
    this.camera.updateMatrixWorld();
    _v.set(nx, ny, 0.5).unproject(this.camera).sub(this.camera.position).normalize();
    let px;
    let pz;
    if (_v.y < -0.0001) {
      const t = -this.camera.position.y / _v.y;
      px = this.camera.position.x + _v.x * t;
      pz = this.camera.position.z + _v.z * t;
    } else {
      // луч ушёл в небо — берём точку впереди игрока по направлению камеры
      px = this._focus.x + this._camForward.x * 620;
      pz = this._focus.y + this._camForward.y * 620;
    }
    if (!Number.isFinite(px) || !Number.isFinite(pz)) {
      px = this._focus.x + this._camForward.x * 300;
      pz = this._focus.y + this._camForward.y * 300;
    }
    // клампим к арене и к разумной дальности от игрока
    const ox = this._playerPos.x;
    const oy = this._playerPos.y;
    let dx = px - ox;
    let dz = pz - oy;
    const d = Math.hypot(dx, dz);
    const maxD = 1250;
    if (d > maxD) {
      dx *= maxD / d;
      dz *= maxD / d;
      px = ox + dx;
      pz = oy + dz;
    }
    px = clamp(px, 46, ARENA.width - 46);
    pz = clamp(pz, 46, ARENA.height - 46);
    return { x: px, y: pz };
  }

  // ==========================================================================================
  // Укрытия
  // ==========================================================================================

  _createObstacle(ob) {
    if (!ob || !ob.id || this.obstacleEntries.has(ob.id)) return;
    const glowsOut = [];
    const entry = createObstacleVisual(ob, { mats: this.mats, tex: this.tex, glows: glowsOut });
    if (!entry || !entry.root) return;
    entry.id = ob.id;
    entry.ob = ob;
    entry.glowSprites = [];
    for (const g of glowsOut) {
      const mat = new THREE.SpriteMaterial({
        map: this.tex.glow,
        color: g.color,
        transparent: true,
        opacity: g.opacity,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        fog: false,
        toneMapped: true
      });
      const sp = new THREE.Sprite(mat);
      sp.position.set(g.x, g.y, g.z);
      sp.scale.setScalar(g.size);
      sp.renderOrder = 9;
      this.scene.add(sp);
      entry.glowSprites.push({ sprite: sp, mat, base: g.opacity, pulse: g.pulse || 0, speed: g.speed || 1, phase: this._rnd() * TAU });
    }
    // спрайт вспышки при попадании
    const flashMat = new THREE.SpriteMaterial({
      map: this.tex.glow,
      color: 0xffc47a,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      fog: false,
      toneMapped: true
    });
    const flash = new THREE.Sprite(flashMat);
    const fh = (OBSTACLE_TYPES[ob.type] && OBSTACLE_TYPES[ob.type].height) || 60;
    flash.position.set(ob.x, fh * 0.55, ob.y);
    flash.scale.set(Math.max(ob.w || 100, ob.h || 100) * 1.5, fh * 2.1, 1);
    flash.renderOrder = 10;
    flash.visible = false;
    this.scene.add(flash);
    entry.flashSprite = flash;
    entry.flashMat = flashMat;
    this.scene.add(entry.root);
    this.obstacleEntries.set(ob.id, entry);
  }

  _syncObstacles(game, dt, time) {
    const list = game && Array.isArray(game.obstacles) && game.obstacles.length ? game.obstacles : null;
    if (list) {
      for (const ob of list) {
        if (!ob || !ob.id) continue;
        const alive = ob.alive !== false && !(ob.destructible && Number.isFinite(ob.hp) && ob.hp <= 0);
        if (alive) {
          if (this.obstacleWrecks.has(ob.id)) this._removeObstacleWreck(ob.id);
          if (!this.obstacleEntries.has(ob.id)) this._createObstacle(ob);
          const entry = this.obstacleEntries.get(ob.id);
          if (entry) {
            entry.ob = ob;
            if (entry.flashSprite) {
              const f = clamp(ob.hitFlash || 0, 0, 1);
              entry.flashSprite.visible = f > 0.02;
              entry.flashMat.opacity = f * 0.42;
            }
          }
        } else if (this.obstacleEntries.has(ob.id)) {
          // укрытие исчезло без события — синхронизируем визуал
          this._destroyObstacle(ob.id, ob.type, ob.x, ob.y, ob.w, ob.h, false);
        }
      }
    }
    // анимация РЛС и маяков
    for (const entry of this.obstacleEntries.values()) {
      if (entry.radar) entry.radar.rotation.y = time * 0.55 + (hashString(entry.id) % 100) * 0.07;
      for (const g of entry.glowSprites) {
        const s = 1 + g.pulse * 0.42 * Math.sin(time * g.speed + g.phase);
        g.mat.opacity = clamp(g.base * s, 0, 1);
      }
    }
  }

  _destroyObstacle(id, type, x, y, w, h, fromEvent = true) {
    const entry = this.obstacleEntries.get(id);
    if (!entry) return;
    this.obstacleEntries.delete(id);
    for (const g of entry.glowSprites) {
      g.sprite.removeFromParent();
      g.mat.dispose();
    }
    if (entry.flashSprite) {
      entry.flashSprite.removeFromParent();
      entry.flashMat.dispose();
    }
    const kind = type || entry.type;
    const cx = Number.isFinite(x) ? x : entry.ob.x;
    const cz = Number.isFinite(y) ? y : entry.ob.y;
    // обломки и пыль
    const big = kind === 'container';
    this.debris.burst(cx, cz, Math.round((big ? 11 : kind === 'barrel' ? 5 : 6) * this._q) + 2, big ? 1.3 : 0.9);
    const nSmoke = Math.round((big ? 8 : 4) * this._q) + 2;
    for (let i = 0; i < nSmoke; i++) {
      const a = Math.random() * TAU;
      const r = (big ? 70 : 26) * Math.random();
      this.smoke.spawn({
        x: cx + Math.cos(a) * r, y: 16 + Math.random() * 26, z: cz + Math.sin(a) * r,
        vx: Math.cos(a) * 26 + 8, vy: 22 + Math.random() * 22, vz: Math.sin(a) * 26 - 6,
        life: 1.5 + Math.random() * 1.4, size0: big ? 44 : 24, size1: big ? 120 : 70,
        color: 0x6c6055, opacity: 0.6, fadeIn: 0.1, fadeOut: 0.7, drag: 1.6, floor: 6
      });
    }
    // остов
    if (kind === 'barrel') {
      // бочку разносит: остаётся маленький обгоревший остов
      this._disposeObject(entry.root);
      entry.root.removeFromParent();
      const burnt = createBurntBarrel(this.mats);
      burnt.position.set(cx, 0, cz);
      this.scene.add(burnt);
      const wreck = { root: burnt, ttl: 26, burn: 5.5, smokeT: 0.1, emberT: 0, x: cx, z: cz, size: 40, id, disposeOnly: true };
      this.obstacleWrecks.set(id, wreck);
      this._trackWreck(wreck);
    } else {
      // контейнер/барьер: тлеющий остов
      const root = entry.root;
      root.traverse((o) => {
        if (o.isMesh) {
          o.material = o.material === this.mats.steelDark || o.material === this.mats.steel ? this.mats.char : o.material === this.mats.steelLight ? this.mats.charRust : this.mats.char;
          o.castShadow = true;
        }
      });
      if (entry.radar) {
        entry.radar.rotation.z = 0.6;
      }
      root.rotation.z = big ? 0.07 + Math.random() * 0.06 : 0.2 + Math.random() * 0.15;
      root.position.y = -4;
      const wreck = { root, extra: null, ttl: 30, burn: 5, smokeT: 0.12, emberT: 0, x: cx, z: cz, size: big ? 150 : 90, id, disposeOnly: false };
      this.obstacleWrecks.set(id, wreck);
      this._trackWreck(wreck);
    }
    if (fromEvent || kind !== 'barrel') {
      // небольшой локальный хлопок для не-баков (у баков будет impact kind barrel)
      if (kind !== 'barrel') {
        this._explosion(cx, cz, big ? 86 : 48, { kind: 'debris', team: 'neutral', ownerType: 'env', quiet: !fromEvent });
      } else {
        // взрыв бака — impact придёт отдельно; здесь только искры и кольцо
        this.rings.spawn({ x: cx, z: cz, r0: 30, r1: 150, life: 0.4, color: 0xffb060, opacity: 0.55 });
      }
    }
  }

  _removeObstacleWreck(id) {
    const wreck = this.obstacleWrecks.get(id);
    if (!wreck) return;
    this.obstacleWrecks.delete(id);
    const idx = this.wrecks.indexOf(wreck);
    if (idx >= 0) this.wrecks.splice(idx, 1);
    const geos = new Set();
    wreck.root.traverse((o) => {
      if (o.isMesh && o.geometry) geos.add(o.geometry);
    });
    for (const g of geos) g.dispose();
    wreck.root.removeFromParent();
    if (wreck.extra) {
      const g2 = new Set();
      wreck.extra.traverse((o) => {
        if (o.isMesh && o.geometry) g2.add(o.geometry);
      });
      for (const g of g2) g.dispose();
      wreck.extra.removeFromParent();
    }
    if (wreck.disposeOnly && wreck.other) {
      const g3 = new Set();
      wreck.other.traverse((o) => {
        if (o.isMesh && o.geometry) g3.add(o.geometry);
      });
      for (const g of g3) g.dispose();
      wreck.other.removeFromParent();
    }
  }

  // ==========================================================================================
  // Танки: синхронизация, анимация, остовы
  // ==========================================================================================

  _tankLocal(entry, lx, lz, heading) {
    const c = Math.cos(heading);
    const s = Math.sin(heading);
    const p = entry.root.position;
    return { x: p.x + lx * c - lz * s, z: p.z + lx * s + lz * c };
  }

  _syncTankEntity(key, type, entity, isPlayer, dt, time) {
    const S = TANK_SPECS[type] || TANK_SPECS.strela;
    let entry = this.tanks.get(key);
    if (entry && entry.type !== type) {
      this._removeTank(key);
      entry = null;
    }
    if (!entry) {
      if (isPlayer) this._removePlayerWrecks();
      entry = createTankVisual(type, isPlayer, this.palettes[type], this.tex, this.mats);
      this._ownedTextures.push(entry.treadTex);
      entry.key = key;
      entry.entity = entity;
      entry.type = type;
      entry.phase = this._rnd() * TAU;
      entry.visYaw = -finite(entity.angle, 0);
      entry.prevAngle = finite(entity.angle, 0);
      entry.roll = 0;
      entry.decalAcc = 0;
      entry.dustT = 0;
      entry.exhaustT = 0;
      entry.emberT = 0;
      entry.trackOffset = 0;
      entry.entityX = finite(entity.x, 0);
      entry.entityY = finite(entity.y, 0);
      // спрайт вспышки попадания
      const hm = new THREE.SpriteMaterial({
        map: this.tex.glow,
        color: isPlayer ? 0xffe0b0 : 0xffb070,
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        fog: false,
        toneMapped: true
      });
      const hs = new THREE.Sprite(hm);
      hs.position.set(0, S.hullTop + S.turretH * 0.6, 0);
      hs.scale.set(S.L * 1.25, S.L * 1.05, 1);
      hs.renderOrder = 10;
      hs.visible = false;
      entry.root.add(hs);
      entry.hitGlow = hs;
      entry.hitMat = hm;
      // аура ярости игрока
      if (isPlayer) {
        const rm = new THREE.SpriteMaterial({
          map: this.tex.glow,
          color: 0xff7a2a,
          transparent: true,
          opacity: 0,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
          fog: false,
          toneMapped: true
        });
        const rs = new THREE.Sprite(rm);
        rs.position.set(0, S.hullTop * 0.9, 0);
        rs.scale.set(S.L * 2.1, S.L * 1.5, 1);
        rs.renderOrder = 9;
        rs.visible = false;
        entry.root.add(rs);
        entry.rageGlow = rs;
        entry.rageMat = rm;
      }
      // красные огни Голиафа (прикреплены к башне)
      entry.lights = [];
      if (type === 'goliath') {
        const defs = [
          [54, 43.4, 0, 92, 0xff5a2a, 0.75],
          [0, 31, 56.6, 70, 0xff3a1c, 0.65],
          [0, 31, -56.6, 70, 0xff3a1c, 0.65],
          [25.6, 66, 13, 56, 0xff7a3a, 0.7],
          [-43, 30, 0, 100, 0xff3a1c, 0.4]
        ];
        for (const [lx, ly, lz, sz, col, op] of defs) {
          const lm = new THREE.SpriteMaterial({
            map: this.tex.glow, color: col, transparent: true, opacity: op,
            blending: THREE.AdditiveBlending, depthWrite: false, fog: false, toneMapped: true
          });
          const ls = new THREE.Sprite(lm);
          ls.position.set(lx, ly, lz);
          ls.scale.set(sz, sz, 1);
          ls.renderOrder = 10;
          entry.turret.add(ls);
          entry.lights.push({ sprite: ls, mat: lm, base: op, phase: this._rnd() * TAU });
        }
      }
      entry.root.position.set(finite(entity.x, 0), 0, finite(entity.y, 0));
      entry.root.rotation.y = entry.visYaw;
      this.scene.add(entry.root);
      this.tanks.set(key, entry);
    }
    entry.entity = entity;
    const ex = finite(entity.x, entry.entityX);
    const ey = finite(entity.y, entry.entityY);
    const ea = finite(entity.angle, 0);
    const eta = finite(entity.turretAngle, ea);
    // перемещение для гусениц/следов
    const moved = Math.hypot(ex - entry.entityX, ey - entry.entityY);
    entry.entityX = ex;
    entry.entityY = ey;
    const vel = dt > 0 ? Math.min(moved / dt, 400) : Math.hypot(finite(entity.vx, 0), finite(entity.vy, 0));
    entry.trackOffset = (entry.trackOffset + moved / 26) % 1;
    entry.treadTex.offset.x = entry.trackOffset;
    entry.root.position.set(ex, 0, ey);
    entry.root.rotation.y = -ea;
    // угловая скорость → крен корпуса
    const angVel = dt > 0 ? clamp((((ea - entry.prevAngle + Math.PI) % TAU) + TAU) % TAU - Math.PI, -4, 4) / dt : 0;
    entry.prevAngle = ea;
    entry.roll = dt > 0 ? damp(entry.roll, clamp(angVel * 0.06, -0.12, 0.12), 5, dt) : entry.roll;
    const sp = clamp(vel / 240, 0, 1.3);
    entry.hull.rotation.z = entry.roll + Math.sin(time * 11 + entry.phase) * 0.0045 * sp;
    entry.hull.rotation.x = Math.sin(time * 8.3 + entry.phase * 1.7) * 0.0035 * sp;
    entry.hull.position.y = Math.sin(time * 13 + entry.phase) * 0.45 * sp;
    // башня и отдача
    entry.turret.rotation.y = ea - eta;
    const recoil = clamp(finite(entity.recoil, 0), 0, 1.4);
    for (const g of entry.guns) {
      g.position.x = S.gunX - recoil * S.recoil;
    }
    // «вылупление» из ворот
    if (!isPlayer && Number.isFinite(entity.spawnAge) && entity.spawnAge < 0.6) {
      const k = easeOutCubic(clamp(entity.spawnAge / 0.42, 0, 1));
      const sc = 0.55 + 0.45 * k;
      entry.root.scale.setScalar(sc);
    } else if (entry.root.scale.x !== 1) {
      entry.root.scale.setScalar(1);
    }
    // вспышка попадания
    const hf = clamp(finite(entity.hitFlash, 0), 0, 1);
    entry.hitGlow.visible = hf > 0.03;
    entry.hitMat.opacity = hf * 0.42;
    // ярость
    if (entry.rageGlow) {
      const rage = isPlayer && finite(entity.rageTimer, 0) > 0;
      entry.rageGlow.visible = rage;
      if (rage) {
        entry.rageMat.opacity = 0.16 + 0.07 * Math.sin(time * 9);
        entry.rageGlow.scale.set(S.L * (2.0 + 0.12 * Math.sin(time * 9)), S.L * 1.5, 1);
        entry.emberT -= dt;
        if (entry.emberT <= 0) {
          entry.emberT = 0.07;
          const a = Math.random() * TAU;
          this.glow.spawn({
            x: ex + Math.cos(a) * S.L * 0.42, y: 8 + Math.random() * 26, z: ey + Math.sin(a) * S.L * 0.42,
            vx: Math.cos(a) * 18, vy: 30 + Math.random() * 35, vz: Math.sin(a) * 18,
            life: 0.5 + Math.random() * 0.35, size0: 10, size1: 3, color: 0xff8a3a, opacity: 0.7, fadeIn: 0.05, fadeOut: 0.8
          });
        }
      }
    }
    // красные огни Голиафа
    if (entry.lights.length) {
      const enr = !!entity.enraged;
      for (const L of entry.lights) {
        const pulse = 0.72 + 0.28 * Math.sin(time * (enr ? 8.5 : 3.6) + L.phase);
        L.mat.opacity = clamp(L.base * pulse * (enr ? 1.25 : 1), 0, 1);
      }
    }
    // пыль из-под гусениц
    entry.dustT -= dt;
    if (vel > 36 && dt > 0 && entry.dustT <= 0 && this.quality !== 'low') {
      entry.dustT = 0.055 + Math.random() * 0.03;
      const rear = -S.L * 0.36;
      for (const side of [-1, 1]) {
        if (Math.random() > 0.72) continue;
        const p = this._tankLocal(entry, rear + (Math.random() - 0.5) * 10, side * (S.W / 2 - S.trackW / 2), ea);
        this.dust.spawn({
          x: p.x, y: 7 + Math.random() * 5, z: p.z,
          vx: -Math.cos(ea) * (16 + Math.random() * 18) + (Math.random() - 0.5) * 22,
          vy: 9 + Math.random() * 16,
          vz: -Math.sin(ea) * (16 + Math.random() * 18) + (Math.random() - 0.5) * 22,
          life: 0.7 + Math.random() * 0.7, size0: S.L * 0.12, size1: S.L * (0.36 + Math.random() * 0.12),
          color: isPlayer ? 0xcbb28a : 0xab9577, opacity: 0.34, fadeIn: 0.08, fadeOut: 0.72, drag: 2.2, floor: 5
        });
      }
    }
    // следы гусениц
    if (dt > 0 && moved > 0.05) {
      entry.decalAcc += moved;
      if (entry.decalAcc > (type === 'goliath' ? 18 : 11)) {
        entry.decalAcc = 0;
        for (const side of [-1, 1]) {
          const p = this._tankLocal(entry, -S.L * 0.24, side * (S.W / 2 - S.trackW / 2), ea);
          this.trackDecals.add(p.x, p.z, ea, S.trackW * 1.65, 12);
        }
      }
    }
    // выхлоп
    entry.exhaustT -= dt;
    if (dt > 0 && entry.exhaustT <= 0) {
      if (type === 'goliath') {
        entry.exhaustT = 0.11;
        const enr = !!entity.enraged;
        for (const [ox, oz] of [[-S.L * 0.38, -S.W * 0.24], [-S.L * 0.38, S.W * 0.24]]) {
          const p = this._tankLocal(entry, ox, oz, ea);
          this.smoke.spawn({
            x: p.x, y: S.hullTop + 26, z: p.z,
            vx: -Math.cos(ea) * 22 + (Math.random() - 0.5) * 14, vy: 30 + Math.random() * 18, vz: -Math.sin(ea) * 22 + (Math.random() - 0.5) * 14,
            life: 1.0 + Math.random() * 0.8, size0: 12, size1: 48 + Math.random() * 22,
            color: enr ? 0x4a3c34 : 0x5b5148, opacity: 0.42, fadeIn: 0.1, fadeOut: 0.7, drag: 1.2
          });
        }
        if (enr && Math.random() < 0.6) {
          const p = this._tankLocal(entry, -S.L * 0.38, (Math.random() < 0.5 ? -1 : 1) * S.W * 0.24, ea);
          this.fire.spawn({ x: p.x, y: S.hullTop + 28, z: p.z, vy: 34, life: 0.24, size0: 16, size1: 30, color: 0xff9a40, opacity: 0.65, fadeIn: 0.02, fadeOut: 0.8 });
        }
      } else if (type === 'heavy' || type === 'bastion' || type === 'mortar') {
        entry.exhaustT = 0.16;
        for (const side of [-1, 1]) {
          const p = this._tankLocal(entry, -S.L * 0.37, side * S.W * 0.29, ea);
          this.smoke.spawn({
            x: p.x, y: S.hullTop + 14 + Math.random() * 4, z: p.z,
            vx: -Math.cos(ea) * 14 + (Math.random() - 0.5) * 10, vy: 18 + Math.random() * 12, vz: -Math.sin(ea) * 14 + (Math.random() - 0.5) * 10,
            life: 0.75 + Math.random() * 0.5, size0: 9, size1: 36, color: 0x6a6055, opacity: 0.26, fadeIn: 0.1, fadeOut: 0.72, drag: 1.5
          });
        }
      } else {
        entry.exhaustT = 0.22;
        const p = this._tankLocal(entry, -S.L * 0.42, S.W * 0.26, ea);
        this.smoke.spawn({
          x: p.x, y: S.hullTop + 7, z: p.z,
          vx: -Math.cos(ea) * 12, vy: 12 + Math.random() * 8, vz: -Math.sin(ea) * 12,
          life: 0.6 + Math.random() * 0.4, size0: 7, size1: 26, color: 0x7a7064, opacity: 0.2, fadeIn: 0.12, fadeOut: 0.75, drag: 1.6
        });
      }
    }
  }

  _syncTanks(game, dt, time) {
    const seen = new Set();
    const player = game && game.player;
    if (player && player.alive !== false && Number.isFinite(player.x)) {
      const type = TANK_SPECS[player.tankId] ? player.tankId : (TANK_SPECS[game.tankId] ? game.tankId : 'strela');
      seen.add('player');
      this._syncTankEntity('player', type, player, true, dt, time);
    }
    const enemies = game && Array.isArray(game.enemies) ? game.enemies : [];
    for (const e of enemies) {
      if (!e || e.id === undefined || e.id === null || e.alive === false) continue;
      const type = e.type && TANK_SPECS[e.type] ? e.type : (e.def && TANK_SPECS[e.def.id] ? e.def.id : null);
      if (!type) continue;
      const key = 'e:' + e.id;
      if (seen.has(key)) continue;
      seen.add(key);
      this._syncTankEntity(key, type, e, false, dt, time);
    }
    // исчезнувшие без события — аккуратно убираем
    const keys = [];
    for (const [key, entry] of this.tanks) {
      if (!seen.has(key)) keys.push(key);
      else if (entry.entity !== (key === 'player' ? player : entry.entity)) {
        // ничего: ссылка обновляется в _syncTankEntity
      }
    }
    for (const key of keys) this._removeTank(key);
  }

  /** Убирает танк из сцены (без остова) и освобождает ресурсы. */
  _removeTank(key) {
    const entry = this.tanks.get(key);
    if (!entry) return;
    this.tanks.delete(key);
    for (const L of entry.lights || []) {
      L.sprite.removeFromParent();
      L.mat.dispose();
    }
    if (entry.hitGlow) {
      entry.hitGlow.removeFromParent();
      entry.hitMat.dispose();
    }
    if (entry.rageGlow) {
      entry.rageGlow.removeFromParent();
      entry.rageMat.dispose();
    }
    entry.root.removeFromParent();
    disposeTankVisual(entry);
  }

  _removePlayerWrecks() {
    for (let i = this.wrecks.length - 1; i >= 0; i--) {
      if (this.wrecks[i].isPlayer) this._disposeWreck(this.wrecks[i], i);
    }
  }

  _disposeWreck(wreck, index) {
    const idx = index !== undefined ? index : this.wrecks.indexOf(wreck);
    if (idx >= 0) this.wrecks.splice(idx, 1);
    const geos = new Set();
    wreck.root.traverse((o) => {
      if (o.isMesh && o.geometry) geos.add(o.geometry);
    });
    if (wreck.extra) {
      wreck.extra.traverse((o) => {
        if (o.isMesh && o.geometry) geos.add(o.geometry);
      });
      wreck.extra.removeFromParent();
    }
    for (const g of geos) g.dispose();
    wreck.root.removeFromParent();
    for (const m of wreck.ownedMats || []) m?.dispose?.();
    for (const t of wreck.ownedTextures || []) t?.dispose?.();
  }

  /** Превращает танк в тлеющий остов, переиспользуя его геометрию. */
  _convertTankToWreck(entry, { boss = false, player = false } = {}) {
    const root = entry.root;
    const S = entry.spec;
    // убираем служебные спрайты
    if (entry.hitGlow) {
      entry.hitGlow.removeFromParent();
      entry.hitMat.dispose();
      entry.hitGlow = null;
    }
    if (entry.rageGlow) {
      entry.rageGlow.removeFromParent();
      entry.rageMat.dispose();
      entry.rageGlow = null;
    }
    for (const L of entry.lights || []) {
      L.sprite.removeFromParent();
      L.mat.dispose();
    }
    entry.lights = [];
    // башня отлетает в сторону
    const turret = entry.turret;
    const tw = new THREE.Vector3();
    turret.getWorldPosition(tw);
    turret.removeFromParent();
    const base = new THREE.Group();
    base.position.copy(tw);
    base.rotation.y = root.rotation.y + (Math.random() - 0.5) * 1.8;
    base.position.x += (Math.random() - 0.5) * S.L * 0.36;
    base.position.z += (Math.random() - 0.5) * S.L * 0.36;
    base.position.y = player ? 2 : 4 + Math.random() * 6;
    turret.position.set(0, 2, 0);
    turret.rotation.set((Math.random() - 0.5) * 0.5, (Math.random() - 0.5) * 1.6, (Math.random() - 0.5) * 0.55);
    base.add(turret);
    this.scene.add(base);
    for (const g of entry.guns) g.position.x = S.gunX;
    // замена материалов на обгоревшие
    const pickMat = () => {
      const r = Math.random();
      if (r < 0.45) return this.mats.char;
      if (r < 0.7) return this.mats.charDark;
      if (r < 0.88) return this.mats.charRust;
      return this.mats.steelDark;
    };
    root.traverse((o) => {
      if (o.isMesh) {
        o.material = pickMat();
        o.castShadow = true;
        o.receiveShadow = true;
      }
    });
    turret.traverse((o) => {
      if (o.isMesh) {
        o.material = pickMat();
        o.castShadow = true;
        o.receiveShadow = true;
      }
    });
    root.rotation.z = (Math.random() - 0.5) * 0.16;
    root.rotation.x = (Math.random() - 0.5) * 0.09;
    root.position.y = player ? 0 : -1.5;
    const wreck = {
      root,
      extra: base,
      ttl: player ? 1e9 : boss ? 44 : 24 + Math.random() * 8,
      burn: boss ? 10 : player ? 5 : 5.2,
      smokeT: 0,
      emberT: 0,
      x: root.position.x,
      z: root.position.z,
      size: S.L,
      isPlayer: player,
      ownedMats: [entry.decalMat, entry.treadMat],
      ownedTextures: [entry.treadTex]
    };
    this.wrecks.push(wreck);
    return wreck;
  }

  _trackWreck(wreck) {
    this.wrecks.push(wreck);
  }

  _updateWrecks(dt, time) {
    if (dt <= 0) return;
    for (let i = this.wrecks.length - 1; i >= 0; i--) {
      const w = this.wrecks[i];
      w.ttl -= dt;
      if (w.ttl <= 0) {
        if (w.id) this.obstacleWrecks.delete(w.id);
        if (w.disposeOnly) {
          // остов бака — общий материал, только геометрия
          const geos = new Set();
          w.root.traverse((o) => {
            if (o.isMesh && o.geometry) geos.add(o.geometry);
          });
          for (const g of geos) g.dispose();
          w.root.removeFromParent();
          this.wrecks.splice(i, 1);
        } else {
          this._disposeWreck(w, i);
        }
        continue;
      }
      w.smokeT -= dt;
      w.emberT -= dt;
      const age = w.age || 0;
      w.age = age + dt;
      const stillBurning = w.age < w.burn || w.isPlayer;
      if (w.smokeT <= 0) {
        w.smokeT = (stillBurning ? 0.1 : 0.24) + Math.random() * 0.08;
        const r = w.size * 0.22 * Math.random();
        const a = Math.random() * TAU;
        const px = w.x + Math.cos(a) * r;
        const pz = w.z + Math.sin(a) * r;
        this.smoke.spawn({
          x: px, y: 22 + Math.random() * w.size * 0.2, z: pz,
          vx: 12 + Math.random() * 14 + 8, vy: 34 + Math.random() * 26, vz: -8 + Math.random() * 10,
          life: 2.0 + Math.random() * 1.6, size0: w.size * 0.22, size1: w.size * (0.7 + Math.random() * 0.35),
          color: stillBurning ? 0x554b42 : 0x6f665c, opacity: stillBurning ? 0.5 : 0.32, fadeIn: 0.12, fadeOut: 0.72, drag: 1.1, floor: 6
        });
      }
      if (stillBurning && w.age < w.burn + 1.5) {
        const fl = clamp(1 - w.age / (w.burn + 1.5), 0, 1);
        if (Math.random() < 0.75) {
          const fa = Math.random() * TAU;
          const fr = w.size * 0.16 * Math.random();
          this.fire.spawn({
            x: w.x + Math.cos(fa) * fr, y: 16 + Math.random() * w.size * 0.24, z: w.z + Math.sin(fa) * fr,
            vx: (Math.random() - 0.5) * 12, vy: 34 + Math.random() * 44, vz: (Math.random() - 0.5) * 12,
            life: 0.32 + Math.random() * 0.36, size0: w.size * (0.16 + Math.random() * 0.12), size1: w.size * 0.32,
            color: Math.random() < 0.4 ? 0xffd07a : 0xff8a3a, opacity: 0.72 * fl, fadeIn: 0.04, fadeOut: 0.8, drag: 1
          });
        }
        if (w.emberT <= 0) {
          w.emberT = 0.09;
          this.glow.spawn({
            x: w.x + (Math.random() - 0.5) * w.size * 0.4, y: 26 + Math.random() * 40, z: w.z + (Math.random() - 0.5) * w.size * 0.4,
            vx: (Math.random() - 0.5) * 28, vy: 40 + Math.random() * 60, vz: (Math.random() - 0.5) * 28,
            life: 0.7 + Math.random() * 0.8, size0: 7, size1: 2, color: 0xffa040, opacity: 0.8, fadeIn: 0.06, fadeOut: 0.8, drag: 0.5
          });
        }
      }
    }
  }


  // ==========================================================================================
  // События core → эффекты
  // ==========================================================================================

  _addShake(v) {
    const k = this._reduced ? 0.14 : 1;
    this._shake = clamp(this._shake + v * k, 0, 1.25);
  }

  _addFovKick(v) {
    if (this._reduced) return;
    this._fovKick = clamp(this._fovKick + v, 0, 3.6);
  }

  _flashLight(x, y, z, color, power) {
    let fl = null;
    for (const l of this.flashLights) {
      if (l.life <= 0) {
        fl = l;
        break;
      }
    }
    if (!fl) fl = this.flashLights[0];
    if (!fl) return;
    fl.life = fl.life0 = 0.26;
    fl.power = power;
    fl.light.color.set(color);
    fl.light.position.set(x, y, z);
    fl.light.intensity = power;
  }

  _updateFlashLights(dt) {
    for (const l of this.flashLights) {
      if (l.life > 0) {
        l.life -= dt;
        const k = clamp(l.life / l.life0, 0, 1);
        l.light.intensity = l.power * k * k;
      } else if (l.light.intensity !== 0) {
        l.light.intensity = 0;
      }
    }
  }

  _disposeObject(root) {
    if (!root) return;
    const geos = new Set();
    root.traverse((o) => {
      if (o.isMesh && o.geometry) geos.add(o.geometry);
    });
    for (const g of geos) g.dispose();
  }

  /** Взрыв: огонь, дым, пыль, искры, обломки, ударная волна, подпалина, свет и тряска. */
  _explosion(x, z, radius, opts = {}) {
    const q = this._q;
    const r = clamp(finite(radius, 70), 18, 280);
    const big = r >= 100;
    const kind = opts.kind || 'shell';
    const team = opts.team || 'enemy';
    const px = finite(x, 0);
    const pz = finite(z, 0);

    // вспышка и ореол
    this.flare.spawn({
      x: px, y: 24 + r * 0.14, z: pz,
      life: 0.16, size0: r * 1.05, size1: r * 2.9,
      color: team === 'player' ? 0xfff0cc : 0xffe0b0, opacity: 0.95, fadeIn: 0.01, fadeOut: 0.85
    });
    this.flare.spawn({
      x: px, y: 20 + r * 0.1, z: pz,
      life: 0.22, size0: r * 0.7, size1: r * 1.9, rotation: Math.random() * TAU,
      color: team === 'player' ? 0xffcf8a : 0xffa05a, opacity: 0.8, fadeIn: 0.01, fadeOut: 0.85
    });
    this.glow.spawn({
      x: px, y: 28 + r * 0.1, z: pz,
      life: 0.32, size0: r * 1.4, size1: r * 3.8,
      color: team === 'player' ? 0xffb45a : team === 'neutral' ? 0xffb050 : 0xff7030, opacity: 0.72, fadeIn: 0.01, fadeOut: 0.88
    });

    // огненные шары
    const nf = Math.round((big ? 10 : 6) * q) + 3;
    for (let i = 0; i < nf; i++) {
      const a = Math.random() * TAU;
      const rr = Math.random() * r * 0.46;
      const hot = Math.random() < 0.42;
      this.fire.spawn({
        x: px + Math.cos(a) * rr, y: 14 + Math.random() * r * 0.34, z: pz + Math.sin(a) * rr,
        vx: Math.cos(a) * (12 + Math.random() * 38), vy: 18 + Math.random() * 52, vz: Math.sin(a) * (12 + Math.random() * 38),
        life: 0.3 + Math.random() * 0.46,
        size0: r * (0.3 + Math.random() * 0.28), size1: r * (0.62 + Math.random() * 0.45),
        color: hot ? 0xffe2a0 : team === 'enemy' ? 0xff8a40 : 0xffb050,
        opacity: 0.88, fadeIn: 0.02, fadeOut: 0.86, drag: 2.2, sizePow: 0.55
      });
    }

    // дым
    const ns = Math.round((big ? 12 : 7) * q) + 2;
    for (let i = 0; i < ns; i++) {
      const a = Math.random() * TAU;
      const rr = Math.random() * r * 0.5;
      const dark = Math.random() < 0.6;
      this.smoke.spawn({
        x: px + Math.cos(a) * rr, y: 16 + Math.random() * r * 0.3, z: pz + Math.sin(a) * rr,
        vx: Math.cos(a) * (22 + Math.random() * 62), vy: 26 + Math.random() * 56, vz: Math.sin(a) * (22 + Math.random() * 62) - 8,
        life: 1.3 + Math.random() * 1.2,
        size0: r * (0.42 + Math.random() * 0.25), size1: r * (0.95 + Math.random() * 0.6),
        color: dark ? 0x5b5046 : (team === 'player' ? 0x8a7c68 : 0x74685a),
        opacity: 0.48 + Math.random() * 0.24, fadeIn: 0.1, fadeOut: 0.7, drag: 1.5, floor: 7, sizePow: 0.5
      });
    }

    // низкая пыль / земля
    const nd = Math.round((kind === 'mortar' ? 11 : 7) * q) + 2;
    for (let i = 0; i < nd; i++) {
      const a = Math.random() * TAU;
      const sp = 70 + Math.random() * 150;
      this.dust.spawn({
        x: px + Math.cos(a) * r * 0.16, y: 8 + Math.random() * 8, z: pz + Math.sin(a) * r * 0.16,
        vx: Math.cos(a) * sp, vy: 12 + Math.random() * 30, vz: Math.sin(a) * sp,
        life: 0.8 + Math.random() * 0.8,
        size0: r * (0.32 + Math.random() * 0.18), size1: r * (0.8 + Math.random() * 0.42),
        color: kind === 'mortar' ? 0x967c58 : 0xc2a97f, opacity: 0.42, fadeIn: 0.06, fadeOut: 0.76, drag: 2.4, floor: 5
      });
    }

    // искры
    const nk = Math.round((big ? 26 : 15) * q) + 4;
    for (let i = 0; i < nk; i++) {
      const a = Math.random() * TAU;
      const sp = 90 + Math.random() * 280;
      this.sparks.spawn({
        x: px + (Math.random() - 0.5) * r * 0.3, y: 18 + Math.random() * r * 0.3, z: pz + (Math.random() - 0.5) * r * 0.3,
        vx: Math.cos(a) * sp, vy: 60 + Math.random() * 250, vz: Math.sin(a) * sp,
        gravity: -520, drag: 0.5, life: 0.35 + Math.random() * 0.55,
        size0: 5 + Math.random() * 5 * (big ? 1.2 : 1), size1: 1.6,
        color: Math.random() < 0.4 ? 0xffe6a8 : 0xffa040, opacity: 0.95, fadeIn: 0.01, fadeOut: 0.85
      });
    }

    // обломки
    const nb = Math.round((big ? 12 : 5) * q) + 2;
    this.debris.burst(px, pz, nb, 0.8 + r / 150);

    // ударная волна
    const ringCol = team === 'player' ? 0xffd090 : team === 'neutral' ? 0xffb868 : 0xff8a50;
    this.rings.spawn({ x: px, z: pz, r0: r * 0.22, r1: r * 1.35, life: 0.42, color: ringCol, opacity: 0.8, y: 1.0 });
    if (big) this.rings.spawn({ x: px, z: pz, r0: r * 0.1, r1: r * 0.8, life: 0.26, color: 0xfff0c8, opacity: 0.55, y: 2.2 });

    // подпалина
    if (r >= 40) this.scorch.spawn(px, pz, clamp(r * 2.5, 70, 240));

    // свет
    this._flashLight(px, 30 + r * 0.2, pz, team === 'player' ? 0xffc07a : 0xff8a45, 3400 + r * 60);

    // тряска / FOV
    const d = Math.hypot(px - this._playerPos.x, pz - this._playerPos.y);
    const falloff = clamp(1 - d / 1150, 0.12, 1);
    this._addShake((0.13 + Math.min(0.5, r / 280)) * falloff);
    this._addFovKick((0.35 + r / 170) * falloff);

    // бак: серия вторичных хлопков
    if (kind === 'barrel') {
      for (let i = 0; i < 5; i++) {
        const a = Math.random() * TAU;
        const dist = 26 + i * 15 + Math.random() * 22;
        this.pendingBlasts.push({
          t: 0.08 + i * 0.075, x: px + Math.cos(a) * dist, z: pz + Math.sin(a) * dist,
          radius: 44 + i * 9, kind: 'secondary', team: 'neutral', ownerType: 'barrel'
        });
      }
    }
  }

  _onShot(e) {
    const owner = e.ownerType || (e.team === 'player' ? 'player' : 'line');
    const isPlayer = e.team === 'player';
    const sizes = { player: 1, scout: 0.72, line: 0.92, heavy: 1.3, mortar: 1.15, goliath: 2.0 };
    const sz = sizes[owner] || 0.9;
    const q = this._q;
    const x = finite(e.x, 0);
    const z = finite(e.y, 0);
    const y = MUZZLE_Y[owner] || 42;
    const ang = finite(e.angle, -HALF_PI);
    const fx = Math.cos(ang);
    const fz = Math.sin(ang);

    if (e.kind === 'mortar') {
      this.flare.spawn({ x, y: y + 8, z, life: 0.16, size0: 34 * sz, size1: 96 * sz, color: 0xffd08a, opacity: 0.8, fadeIn: 0.02, fadeOut: 0.86 });
      this.glow.spawn({ x, y: y + 6, z, life: 0.22, size0: 40, size1: 110, color: 0xffa050, opacity: 0.55, fadeIn: 0.01, fadeOut: 0.85 });
      for (let i = 0; i < Math.round(6 * q) + 2; i++) {
        this.dust.spawn({
          x: x + (Math.random() - 0.5) * 12, y: y + 4 + Math.random() * 12, z: z + (Math.random() - 0.5) * 12,
          vx: fx * (20 + Math.random() * 40) + (Math.random() - 0.5) * 30, vy: 18 + Math.random() * 42, vz: fz * (20 + Math.random() * 40) + (Math.random() - 0.5) * 30,
          life: 0.9 + Math.random() * 0.7, size0: 18, size1: 78 + Math.random() * 26, color: 0xbca582, opacity: 0.5, fadeIn: 0.06, fadeOut: 0.76, drag: 2
        });
      }
      this._addShake(0.06);
      return;
    }

    // дульная вспышка
    this.flare.spawn({
      x: x + fx * 10, y, z: z + fz * 10,
      life: 0.11, size0: 36 * sz, size1: 126 * sz,
      color: isPlayer ? 0xfff0c8 : 0xffb070, opacity: 0.96, fadeIn: 0.01, fadeOut: 0.9
    });
    this.flare.spawn({
      x: x + fx * 8, y, z: z + fz * 8,
      life: 0.14, size0: 24 * sz, size1: 72 * sz, rotation: Math.random() * TAU,
      color: isPlayer ? 0xffd590 : 0xff8a48, opacity: 0.85, fadeIn: 0.01, fadeOut: 0.88
    });
    this.glow.spawn({
      x: x + fx * 6, y, z: z + fz * 6,
      life: 0.22, size0: 42 * sz, size1: 130 * sz,
      color: isPlayer ? 0xffc27a : 0xff7a3a, opacity: 0.85, fadeIn: 0.01, fadeOut: 0.86
    });
    const nf = Math.round(2 + 2 * q);
    for (let i = 0; i < nf; i++) {
      const sp = 70 + Math.random() * 90;
      this.fire.spawn({
        x: x + fx * 8 + (Math.random() - 0.5) * 6, y: y + (Math.random() - 0.5) * 5, z: z + fz * 8 + (Math.random() - 0.5) * 6,
        vx: fx * sp + (Math.random() - 0.5) * 24, vy: 6 + Math.random() * 26, vz: fz * sp + (Math.random() - 0.5) * 24,
        life: 0.13 + Math.random() * 0.12, size0: 26 * sz, size1: 64 * sz,
        color: Math.random() < 0.5 ? 0xffe2a0 : 0xff9a44, opacity: 0.92, fadeIn: 0.02, fadeOut: 0.86, drag: 1.8
      });
    }
    const nsm = Math.round(3 * q) + 1;
    for (let i = 0; i < nsm; i++) {
      const sp = 36 + Math.random() * 64;
      this.smoke.spawn({
        x: x + fx * (12 + Math.random() * 18), y: y + (Math.random() - 0.5) * 6, z: z + fz * (12 + Math.random() * 18),
        vx: fx * sp + (Math.random() - 0.5) * 18, vy: 8 + Math.random() * 22, vz: fz * sp + (Math.random() - 0.5) * 18,
        life: 0.85 + Math.random() * 0.75, size0: 14 * sz, size1: (62 + Math.random() * 38) * sz,
        color: 0xb6a894, opacity: 0.4, fadeIn: 0.08, fadeOut: 0.76, drag: 1.9
      });
    }
    const nsp = Math.round(6 * q) + 2;
    for (let i = 0; i < nsp; i++) {
      const sp = 110 + Math.random() * 260;
      const side = (Math.random() - 0.5) * 120;
      this.sparks.spawn({
        x, y, z,
        vx: fx * sp - fz * side, vy: (Math.random() - 0.25) * 120, vz: fz * sp + fx * side,
        gravity: -380, drag: 0.7, life: 0.2 + Math.random() * 0.32,
        size0: 6.5 * sz, size1: 1.6, color: 0xffd27a, opacity: 0.95, fadeIn: 0.01, fadeOut: 0.82
      });
    }
    this._flashLight(x + fx * 12, y + 4, z + fz * 12, isPlayer ? 0xffc07a : 0xff7a3a, 3200 * sz);
    this._addFovKick(0.5 * sz);
    this._addShake(0.03 * sz);
  }

  _onHit(e) {
    const x = finite(e.x, 0);
    const z = finite(e.y, 0);
    const boss = !!e.boss;
    const isObs = e.target === 'obstacle';
    const y = isObs ? 40 : boss ? 62 : 42;
    const q = this._q;
    const n = Math.round((boss ? 12 : 6) * q) + 2;
    for (let i = 0; i < n; i++) {
      const a = Math.random() * TAU;
      const sp = 70 + Math.random() * 240;
      this.sparks.spawn({
        x, y: y + (Math.random() - 0.5) * 16, z,
        vx: Math.cos(a) * sp, vy: 40 + Math.random() * 190, vz: Math.sin(a) * sp,
        gravity: -460, drag: 0.6, life: 0.24 + Math.random() * 0.32,
        size0: 5 + Math.random() * 4, size1: 1.5, color: Math.random() < 0.4 ? 0xffe8b0 : 0xffb050,
        opacity: 0.95, fadeIn: 0.01, fadeOut: 0.85
      });
    }
    this.glow.spawn({ x, y, z, life: 0.17, size0: 26, size1: 76, color: 0xffc47a, opacity: 0.75, fadeIn: 0.01, fadeOut: 0.86 });
    if (!isObs) {
      this.smoke.spawn({
        x, y, z, vx: (Math.random() - 0.5) * 20, vy: 18 + Math.random() * 16, vz: (Math.random() - 0.5) * 20 - 8,
        life: 0.7 + Math.random() * 0.5, size0: 14, size1: 56, color: 0x7a6d5e, opacity: 0.36, fadeIn: 0.08, fadeOut: 0.74, drag: 1.6
      });
    }
  }

  _onEnemyDestroyed(e) {
    const x = finite(e.x, 0);
    const z = finite(e.y, 0);
    const isBoss = !!e.boss;
    const key = 'e:' + e.id;
    const entry = this.tanks.get(key);
    let type = e.enemyType || (entry && entry.type) || 'scout';
    if (entry) {
      this.tanks.delete(key);
      this._convertTankToWreck(entry, { boss: isBoss });
    }
    const radius = isBoss ? 155 : type === 'heavy' ? 112 : type === 'mortar' ? 98 : type === 'line' ? 88 : 78;
    this._explosion(x, z, radius, { kind: 'kill', team: 'enemy', ownerType: type });
    if (isBoss) {
      for (let i = 0; i < 7; i++) {
        const a = (i / 7) * TAU + Math.random() * 0.6;
        const rr = 46 + Math.random() * 96;
        this.pendingBlasts.push({
          t: 0.14 + i * 0.12 + Math.random() * 0.08, x: x + Math.cos(a) * rr, z: z + Math.sin(a) * rr,
          radius: 66 + Math.random() * 46, kind: 'boss', team: 'enemy', ownerType: 'goliath'
        });
      }
      this._addShake(0.95);
      this._addFovKick(2.6);
    } else {
      this._addShake(type === 'heavy' ? 0.4 : 0.24);
      this.pendingBlasts.push({
        t: 0.11, x: x + (Math.random() - 0.5) * 44, z: z + (Math.random() - 0.5) * 44,
        radius: radius * 0.56, kind: 'secondary', team: 'enemy', ownerType: type
      });
    }
  }

  _onPlayerDied(e) {
    const key = 'player';
    const entry = this.tanks.get(key);
    const px = entry ? entry.root.position.x : finite(e && e.x, this._playerPos.x);
    const pz = entry ? entry.root.position.z : finite(e && e.y, this._playerPos.y);
    if (entry) {
      this.tanks.delete(key);
      this._convertTankToWreck(entry, { player: true });
    }
    this._explosion(px, pz, 128, { kind: 'player', team: 'player', ownerType: 'player' });
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * TAU + Math.random() * 0.6;
      this.pendingBlasts.push({ t: 0.14 + i * 0.13, x: px + Math.cos(a) * (30 + Math.random() * 40), z: pz + Math.sin(a) * (30 + Math.random() * 40), radius: 60 + Math.random() * 30, kind: 'boss', team: 'player', ownerType: 'player' });
    }
    this._addShake(1.0);
  }

  handleEvent(event) {
    if (this.destroyed || this._contextLost || !event || typeof event.type !== 'string') return;
    this._eventCount++;
    const t = event.type;
    const x = finite(event.x, 0);
    const z = finite(event.y, 0);
    switch (t) {
      case 'shot':
        this._onShot(event);
        break;
      case 'impact': {
        const radius = finite(event.radius, event.kind === 'barrel' ? 152 : event.kind === 'mortar' ? 116 : 62);
        this._explosion(x, z, radius, {
          kind: event.kind || 'shell',
          team: event.team || 'enemy',
          ownerType: event.ownerType || ''
        });
        break;
      }
      case 'hit':
        this._onHit(event);
        break;
      case 'enemy_destroyed':
        this._onEnemyDestroyed(event);
        break;
      case 'obstacle_destroyed':
        this._destroyObstacle(event.id, event.obstacleType || event.type, x, z, event.w, event.h, true);
        break;
      case 'player_damaged': {
        this._addShake(0.2);
        for (let i = 0; i < 8; i++) {
          const a = Math.random() * TAU;
          this.sparks.spawn({
            x: x + (Math.random() - 0.5) * 24, y: 40 + Math.random() * 20, z: z + (Math.random() - 0.5) * 24,
            vx: Math.cos(a) * (70 + Math.random() * 160), vy: 60 + Math.random() * 150, vz: Math.sin(a) * (70 + Math.random() * 160),
            gravity: -460, life: 0.3 + Math.random() * 0.3, size0: 7, size1: 1.8, color: 0xff9a50, opacity: 0.9, fadeIn: 0.01, fadeOut: 0.85
          });
        }
        this.glow.spawn({ x, y: 42, z, life: 0.22, size0: 50, size1: 130, color: 0xff5a30, opacity: 0.55, fadeIn: 0.02, fadeOut: 0.86 });
        break;
      }
      case 'player_died':
        this._onPlayerDied(event);
        break;
      case 'smoke_used': {
        const radius = finite(event.radius, 170);
        this.rings.spawn({ x, z, r0: 20, r1: radius * 1.25, life: 0.55, color: 0xd8cbb2, opacity: 0.36 });
        const n = Math.round(10 * this._q) + 3;
        for (let i = 0; i < n; i++) {
          const a = Math.random() * TAU;
          const rr = Math.random() * radius * 0.55;
          this.dust.spawn({
            x: x + Math.cos(a) * rr, y: 10 + Math.random() * 40, z: z + Math.sin(a) * rr,
            vx: Math.cos(a) * 34 + 10, vy: 14 + Math.random() * 26, vz: Math.sin(a) * 34 - 8,
            life: 1.2 + Math.random() * 1.0, size0: radius * 0.38, size1: radius * 1.05,
            color: 0xcdc1ad, opacity: 0.38, fadeIn: 0.12, fadeOut: 0.7, drag: 1.6
          });
        }
        this._addShake(0.06);
        break;
      }
      case 'pickup_spawned': {
        const col = event.pickupType === 'repair' ? 0x9fe17f : 0xffa040;
        this.rings.spawn({ x, z, r0: 14, r1: 62, life: 0.5, color: col, opacity: 0.7, y: 1.2 });
        this.glow.spawn({ x, y: 40, z, life: 0.4, size0: 30, size1: 96, color: col, opacity: 0.6, fadeIn: 0.06, fadeOut: 0.8 });
        break;
      }
      case 'pickup_collected': {
        const col = event.pickupType === 'repair' ? 0x9fe17f : 0xffa040;
        this.rings.spawn({ x, z, r0: 18, r1: 92, life: 0.45, color: col, opacity: 0.85, y: 1.4 });
        this.glow.spawn({ x, y: 44, z, life: 0.4, size0: 40, size1: 150, color: col, opacity: 0.8, fadeIn: 0.02, fadeOut: 0.86 });
        for (let i = 0; i < 12; i++) {
          const a = Math.random() * TAU;
          const sp = 50 + Math.random() * 150;
          this.sparks.spawn({
            x, y: 40 + Math.random() * 30, z, vx: Math.cos(a) * sp, vy: 60 + Math.random() * 150, vz: Math.sin(a) * sp,
            gravity: -200, drag: 1, life: 0.5 + Math.random() * 0.5, size0: 8, size1: 2, color: col, opacity: 0.9, fadeIn: 0.03, fadeOut: 0.8
          });
        }
        break;
      }
      case 'boss_charge': {
        this.rings.spawn({ x, z, r0: 40, r1: 320, life: 0.6, color: 0xff4a26, opacity: 0.65, y: 1.6 });
        this.rings.spawn({ x, z, r0: 20, r1: 180, life: 0.4, color: 0xffa050, opacity: 0.5, y: 2.0 });
        this.glow.spawn({ x, y: 60, z, life: 0.5, size0: 100, size1: 280, color: 0xff4a26, opacity: 0.5, fadeIn: 0.05, fadeOut: 0.8 });
        this._addShake(0.22);
        break;
      }
      case 'boss_volley': {
        this.rings.spawn({ x, z, r0: 60, r1: 420, life: 0.55, color: 0xff5a2c, opacity: 0.9, y: 1.8 });
        this.rings.spawn({ x, z, r0: 30, r1: 260, life: 0.4, color: 0xffc27a, opacity: 0.7, y: 2.4 });
        this.glow.spawn({ x, y: 70, z, life: 0.4, size0: 160, size1: 460, color: 0xff7030, opacity: 0.65, fadeIn: 0.02, fadeOut: 0.86 });
        this.flare.spawn({ x, y: 70, z, life: 0.2, size0: 160, size1: 420, color: 0xffc688, opacity: 0.7, fadeIn: 0.02, fadeOut: 0.88 });
        this._addShake(0.42);
        this._addFovKick(1.3);
        break;
      }
      case 'boss_phase': {
        this.rings.spawn({ x, z, r0: 50, r1: 380, life: 0.7, color: 0xff3a1c, opacity: 0.8, y: 1.6 });
        this.rings.spawn({ x, z, r0: 20, r1: 200, life: 0.45, color: 0xffd090, opacity: 0.7, y: 2.2 });
        this.glow.spawn({ x, y: 80, z, life: 0.5, size0: 140, size1: 360, color: 0xff4a26, opacity: 0.6, fadeIn: 0.03, fadeOut: 0.82 });
        this._addShake(0.36);
        break;
      }
      case 'enemy_spawned': {
        this.rings.spawn({ x, z, r0: 18, r1: 92, life: 0.5, color: event.boss ? 0xff5a2c : 0xffa060, opacity: 0.55, y: 1.2 });
        const n = Math.round(5 * this._q) + 2;
        for (let i = 0; i < n; i++) {
          const a = Math.random() * TAU;
          this.dust.spawn({
            x: x + Math.cos(a) * 18, y: 8 + Math.random() * 20, z: z + Math.sin(a) * 18,
            vx: Math.cos(a) * (30 + Math.random() * 60), vy: 16 + Math.random() * 26, vz: Math.sin(a) * (30 + Math.random() * 60),
            life: 0.8 + Math.random() * 0.7, size0: event.boss ? 40 : 24, size1: event.boss ? 130 : 76, color: 0xc2a97f, opacity: 0.4, fadeIn: 0.08, fadeOut: 0.74, drag: 2
          });
        }
        break;
      }
      case 'wave_start': {
        // лёгкий порыв пыли по арене
        for (let i = 0; i < 3; i++) {
          this.dust.spawn({
            x: this._playerPos.x + (Math.random() - 0.5) * 500, y: 6, z: this._playerPos.y + 120 + Math.random() * 260,
            vx: 40 + Math.random() * 40, vy: 4, vz: -30, life: 1.8, size0: 60, size1: 200, color: 0xcab996, opacity: 0.14, fadeIn: 0.3, fadeOut: 0.7, drag: 0.6
          });
        }
        break;
      }
      default:
        break;
    }
  }


  // ==========================================================================================
  // Снаряды: трассеры, миномётные параболы
  // ==========================================================================================

  _ensureTracerAssets() {
    if (this._streakGeo) return;
    const g = new THREE.CylinderGeometry(1, 1, 1, 6, 1, true);
    g.rotateZ(-HALF_PI);
    this._streakGeo = g;
    const mk = (c) => new THREE.MeshBasicMaterial({
      color: c, transparent: true, opacity: 0.95, blending: THREE.AdditiveBlending,
      depthWrite: false, toneMapped: true, fog: false
    });
    this._tracerMats = { player: mk(0xffcf8a), enemy: mk(0xff6a30), big: mk(0xff8a40) };
    const rg = new THREE.RingGeometry(0.84, 1.0, 48);
    rg.rotateX(-HALF_PI);
    this._mortarRingGeo = rg;
    this._xAxis = new THREE.Vector3(1, 0, 0);
  }

  _createTracer(s) {
    this._ensureTracerAssets();
    const isPlayer = s.team === 'player';
    const owner = s.ownerType || '';
    const big = owner === 'heavy' || owner === 'goliath';
    const color = isPlayer ? 0xffd08a : owner === 'goliath' ? 0xff4a20 : 0xff6a30;
    const size = finite(s.size, 5);
    const group = new THREE.Group();
    const mat = isPlayer ? this._tracerMats.player : big ? this._tracerMats.big : this._tracerMats.enemy;
    const streak = new THREE.Mesh(this._streakGeo, mat);
    streak.frustumCulled = false;
    group.add(streak);
    const gmat = new THREE.SpriteMaterial({
      map: this.tex.glow, color, transparent: true, opacity: 0.95,
      blending: THREE.AdditiveBlending, depthWrite: false, fog: false, toneMapped: true
    });
    const glow = new THREE.Sprite(gmat);
    glow.renderOrder = 13;
    glow.scale.setScalar(30);
    group.add(glow);
    this.scene.add(group);
    return {
      kind: 'shell', group, streak, glow, glowMat: gmat, color,
      alt: 26 + (big ? 5 : 1), big,
      glowSize: 20 + size * 3.6 + (big ? 18 : 0),
      thick: (0.72 + size * 0.2) * (big ? 1.75 : 1),
      phase: Math.random() * TAU, trailT: 0
    };
  }

  _updateTracer(s, id, dt, time) {
    let tr = this.tracers.get(id);
    if (!tr || tr.kind !== 'shell') {
      if (tr) this._disposeTracer(id);
      tr = this._createTracer(s);
      this.tracers.set(id, tr);
    }
    const x = finite(s.x, 0);
    const z = finite(s.y, 0);
    let px = finite(s.prevX, x);
    let pz = finite(s.prevY, z);
    let dx = x - px;
    let dz = z - pz;
    let len = Math.hypot(dx, dz);
    if (len < 0.01) {
      dx = finite(s.vx, 1) || 1;
      dz = finite(s.vy, 0);
      len = Math.hypot(dx, dz) || 1;
    }
    const nx = dx / len;
    const nz = dz / len;
    const streakLen = clamp(len * 1.3 + 52, 54, 130) * (tr.big ? 1.45 : 1);
    tr.group.position.set(x, tr.alt, z);
    tr.streak.position.set(-streakLen * 0.5, 0, 0);
    _v.set(nx, 0, nz);
    tr.streak.quaternion.setFromUnitVectors(this._xAxis, _v);
    tr.streak.scale.set(streakLen, tr.thick, tr.thick);
    tr.glow.scale.setScalar(tr.glowSize * (1 + 0.1 * Math.sin(time * 31 + tr.phase)));
    tr.trailT -= dt;
    if (dt > 0 && tr.trailT <= 0) {
      tr.trailT = 0.04;
      this.glow.spawn({
        x: x - nx * streakLen * 0.72, y: tr.alt + (Math.random() - 0.5) * 2, z: z - nz * streakLen * 0.72,
        vx: -nx * 20, vy: 4, vz: -nz * 20,
        life: 0.18 + Math.random() * 0.08, size0: tr.glowSize * 0.75, size1: 3,
        color: tr.color, opacity: 0.5, fadeIn: 0.01, fadeOut: 0.9
      });
    }
  }

  _createMortar(s) {
    this._ensureTracerAssets();
    const group = new THREE.Group();
    const gmat = new THREE.SpriteMaterial({
      map: this.tex.glow, color: 0xffb060, transparent: true, opacity: 0.95,
      blending: THREE.AdditiveBlending, depthWrite: false, fog: false, toneMapped: true
    });
    const glow = new THREE.Sprite(gmat);
    glow.scale.setScalar(38);
    glow.renderOrder = 13;
    group.add(glow);
    this.scene.add(group);

    const shadowMat = new THREE.SpriteMaterial({
      map: this.tex.glow, color: 0x0a0806, transparent: true, opacity: 0.42,
      depthWrite: false, fog: false, toneMapped: true
    });
    const shadow = new THREE.Sprite(shadowMat);
    shadow.renderOrder = 4;
    shadow.scale.setScalar(48);
    this.scene.add(shadow);

    const ringMat = new THREE.MeshBasicMaterial({
      color: 0xff6a30, transparent: true, opacity: 0.5, blending: THREE.AdditiveBlending,
      depthWrite: false, side: THREE.DoubleSide, toneMapped: true, fog: false
    });
    const ring = new THREE.Mesh(this._mortarRingGeo, ringMat);
    ring.renderOrder = 6;
    this.scene.add(ring);
    const ringInnerMat = new THREE.MeshBasicMaterial({
      color: 0xff8a3a, transparent: true, opacity: 0.6, blending: THREE.AdditiveBlending,
      depthWrite: false, side: THREE.DoubleSide, toneMapped: true, fog: false
    });
    const ringInner = new THREE.Mesh(this._mortarRingGeo, ringInnerMat);
    ringInner.renderOrder = 6;
    this.scene.add(ringInner);
    const targetMat = new THREE.SpriteMaterial({
      map: this.tex.glow, color: 0xff5a2a, transparent: true, opacity: 0.4,
      blending: THREE.AdditiveBlending, depthWrite: false, fog: false, toneMapped: true
    });
    const target = new THREE.Sprite(targetMat);
    target.scale.setScalar(40);
    target.renderOrder = 6;
    this.scene.add(target);

    const N = 22;
    const arcGeo = new THREE.BufferGeometry();
    arcGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(N * 3), 3));
    const arcMat = new THREE.LineBasicMaterial({
      color: 0xffa050, transparent: true, opacity: 0.34,
      blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: true, fog: false
    });
    const arc = new THREE.Line(arcGeo, arcMat);
    arc.frustumCulled = false;
    arc.renderOrder = 5;
    arc.visible = false;
    this.scene.add(arc);
    return { kind: 'mortar', group, glow, glowMat: gmat, shadow, shadowMat, ring, ringMat, ringInner, ringInnerMat, target, targetMat, arc, arcGeo, arcMat, arcN: N, phase: Math.random() * TAU };
  }

  _updateMortar(s, id, dt, time) {
    let tr = this.tracers.get(id);
    if (!tr || tr.kind !== 'mortar') {
      if (tr) this._disposeTracer(id);
      tr = this._createMortar(s);
      this.tracers.set(id, tr);
    }
    const sx0 = finite(s.startX, s.x);
    const sz0 = finite(s.startY, s.y);
    const tx = finite(s.targetX, s.x);
    const tz = finite(s.targetY, s.y);
    const t = clamp(finite(s.t, 0), 0, 1);
    const x = finite(s.x, lerp(sx0, tx, t));
    const z = finite(s.y, lerp(sz0, tz, t));
    const alt = 28 + 250 * 4 * t * (1 - t);
    tr.group.position.set(x, alt, z);
    tr.glow.scale.setScalar((34 + 8 * Math.sin(time * 26 + tr.phase)) * (0.85 + 0.3 * t));
    tr.glowMat.opacity = 0.75 + 0.2 * t;

    tr.shadow.position.set(x, 0.8, z);
    const ss = 54 * (1 - 0.45 * t);
    tr.shadow.scale.set(ss * 1.1, ss * 0.7, 1);
    tr.shadowMat.opacity = 0.22 + 0.24 * t;

    const splash = finite(s.splash, 128);
    // внешнее кольцо радиуса разлёта + растущее внутреннее кольцо-таймер + прицельная точка
    const outerR = splash * (1.02 + 0.03 * Math.sin(time * 7 + tr.phase));
    tr.ring.position.set(tx, 1.0, tz);
    tr.ring.scale.set(outerR, 1, outerR);
    tr.ringMat.opacity = 0.3 + 0.24 * t + 0.08 * Math.sin(time * 9 + tr.phase);
    const innerR = lerp(Math.max(16, splash * 0.14), splash, t);
    tr.ringInner.position.set(tx, 1.1, tz);
    tr.ringInner.scale.set(innerR, 1, innerR);
    tr.ringInnerMat.opacity = 0.58 + 0.32 * Math.sin(time * (9 + 9 * t) + tr.phase);
    tr.target.position.set(tx, 2.4, tz);
    tr.target.scale.setScalar(38 + 12 * Math.sin(time * 8 + tr.phase));
    tr.targetMat.opacity = 0.35 + 0.4 * t;

    // пунктирная парабола от старта к цели (уже пройденная часть — ярче)
    const N = tr.arcN;
    const arr = tr.arcGeo.attributes.position.array;
    for (let k = 0; k < N; k++) {
      const tt = k / (N - 1);
      arr[k * 3] = lerp(sx0, tx, tt);
      arr[k * 3 + 1] = 28 + 250 * 4 * tt * (1 - tt);
      arr[k * 3 + 2] = lerp(sz0, tz, tt);
    }
    tr.arcGeo.attributes.position.needsUpdate = true;
    tr.arc.visible = true;
    tr.arcMat.opacity = 0.2 + 0.2 * (1 - t);
  }

  _disposeTracer(id) {
    const tr = this.tracers.get(id);
    if (!tr) return;
    this.tracers.delete(id);
    if (tr.group) tr.group.removeFromParent();
    if (tr.glowMat) tr.glowMat.dispose();
    if (tr.kind === 'mortar') {
      tr.shadow?.removeFromParent();
      tr.shadowMat?.dispose();
      tr.ring?.removeFromParent();
      tr.ringMat?.dispose();
      tr.ringInner?.removeFromParent();
      tr.ringInnerMat?.dispose();
      tr.target?.removeFromParent();
      tr.targetMat?.dispose();
      tr.arc?.removeFromParent();
      tr.arcGeo?.dispose();
      tr.arcMat?.dispose();
    }
  }

  _syncShells(game, dt, time) {
    const shells = game && Array.isArray(game.shells) ? game.shells : [];
    const seen = new Set();
    for (const s of shells) {
      if (!s) continue;
      const id = s.id !== undefined && s.id !== null ? s.id : `${s.kind}|${Math.round((s.x || 0) * 10)}|${Math.round((s.y || 0) * 10)}`;
      seen.add(id);
      if (s.kind === 'mortar') this._updateMortar(s, id, dt, time);
      else this._updateTracer(s, id, dt, time);
    }
    if (this.tracers.size > seen.size) {
      for (const id of Array.from(this.tracers.keys())) {
        if (!seen.has(id)) this._disposeTracer(id);
      }
    }
  }

  // ==========================================================================================
  // Дымовая завеса
  // ==========================================================================================

  _createSmokeScreen(s) {
    const q = this.quality;
    const n = q === 'high' ? 18 : q === 'medium' ? 13 : 8;
    const radius = finite(s.radius, 170);
    const group = new THREE.Group();
    group.position.set(finite(s.x, 0), 0, finite(s.y, 0));
    group.scale.setScalar(radius / 170);
    this.scene.add(group);
    const seed = hashString(String(s.id)) + 17;
    const rnd = mulberry32(seed);
    const cols = [0xbdb19e, 0xa69b8a, 0xc8bba5, 0x958a7b, 0xb4a895];
    const puffs = [];
    for (let i = 0; i < n; i++) {
      const a = rnd() * TAU;
      const rr = 170 * (0.1 + 0.62 * Math.sqrt(rnd()));
      const px = Math.cos(a) * rr;
      const pz = Math.sin(a) * rr;
      const py = 16 + Math.pow(rnd(), 1.35) * 108;
      const base = 170 * (0.7 + rnd() * 0.46);
      const mat = new THREE.SpriteMaterial({
        map: this.tex.puff,
        color: cols[Math.floor(rnd() * cols.length)],
        transparent: true,
        opacity: 0,
        depthWrite: false,
        fog: true,
        toneMapped: true,
        rotation: rnd() * TAU
      });
      const sp = new THREE.Sprite(mat);
      sp.position.set(px, py, pz);
      sp.scale.set(base, base * 0.86, 1);
      sp.renderOrder = 8;
      group.add(sp);
      puffs.push({ sprite: sp, mat, base, px, py, pz, phase: rnd() * TAU, rot: mat.rotation, op: 0.46 + rnd() * 0.22 });
    }
    return { group, puffs, seed };
  }

  _syncSmokes(game, dt, time) {
    const list = game && Array.isArray(game.smokes) ? game.smokes : [];
    const seen = new Set();
    for (const s of list) {
      if (!s) continue;
      const id = s.id !== undefined && s.id !== null ? s.id : `${Math.round((s.x || 0) * 10)}|${Math.round((s.y || 0) * 10)}`;
      seen.add(id);
      let e = this.smokeEntries.get(id);
      if (!e) {
        e = this._createSmokeScreen(s);
        this.smokeEntries.set(id, e);
      }
      const life = finite(s.life, 1);
      const maxLife = Math.max(0.1, finite(s.maxLife, 4.8));
      const age = Number.isFinite(s.age) ? s.age : clamp(maxLife - life, 0, maxLife);
      const alpha = smooth(0, 0.35, age) * smooth(0, 1.25, life);
      const radius = finite(s.radius, 170);
      e.group.scale.setScalar(radius / 170);
      e.group.position.set(finite(s.x, 0) + age * 4.5, 0, finite(s.y, 0) - age * 1.6);
      for (let i = 0; i < e.puffs.length; i++) {
        const p = e.puffs[i];
        const t = time * 0.26 + p.phase;
        p.sprite.position.set(
          p.px + Math.sin(t * 1.3 + p.phase) * 7,
          p.py + age * 4 + Math.sin(t * 0.9 + p.phase) * 5,
          p.pz + Math.cos(t * 1.1 + p.phase) * 7
        );
        const k = 0.92 + 0.2 * clamp(age / 2.4, 0, 1);
        p.sprite.scale.set(p.base * k, p.base * 0.86 * k, 1);
        p.mat.opacity = alpha * p.op;
        p.mat.rotation = p.rot + Math.sin(t * 0.6 + p.phase) * 0.16;
      }
    }
    for (const [id, e] of this.smokeEntries) {
      if (seen.has(id)) continue;
      for (const p of e.puffs) {
        p.mat.dispose();
        p.sprite.removeFromParent();
      }
      e.group.removeFromParent();
      this.smokeEntries.delete(id);
    }
  }

  // ==========================================================================================
  // Бонусы-маячки
  // ==========================================================================================

  _createPickup(s) {
    const kind = s.type === 'repair' ? 'repair' : 'rage';
    const col = kind === 'repair' ? 0x9fe17f : 0xffa040;
    const group = new THREE.Group();
    group.position.set(finite(s.x, 0), 0, finite(s.y, 0));
    this.scene.add(group);

    const ringGeo = new THREE.RingGeometry(0.8, 1.0, 44);
    ringGeo.rotateX(-HALF_PI);
    const ringMat = new THREE.MeshBasicMaterial({
      color: col, transparent: true, opacity: 0.7, blending: THREE.AdditiveBlending,
      depthWrite: false, side: THREE.DoubleSide, toneMapped: true, fog: false
    });
    const ring = new THREE.Mesh(ringGeo, ringMat);
    ring.position.y = 1.1;
    ring.scale.set(42, 1, 42);
    ring.renderOrder = 6;
    group.add(ring);

    const beamGeo = new THREE.CylinderGeometry(24, 36, 132, 12, 1, true);
    const beamMat = new THREE.MeshBasicMaterial({
      color: col, transparent: true, opacity: 0.075, blending: THREE.AdditiveBlending,
      depthWrite: false, side: THREE.DoubleSide, toneMapped: true, fog: false
    });
    const beam = new THREE.Mesh(beamGeo, beamMat);
    beam.position.y = 66;
    beam.renderOrder = 7;
    group.add(beam);

    const glowMat = new THREE.SpriteMaterial({
      map: this.tex.glow, color: col, transparent: true, opacity: 0.55,
      blending: THREE.AdditiveBlending, depthWrite: false, fog: false, toneMapped: true
    });
    const glow = new THREE.Sprite(glowMat);
    glow.position.y = 58;
    glow.scale.set(120, 120, 1);
    glow.renderOrder = 11;
    group.add(glow);

    const iconMat = new THREE.SpriteMaterial({
      map: kind === 'repair' ? this.tex.pickupRepair : this.tex.pickupRage,
      transparent: true,
      opacity: 1,
      depthWrite: false,
      fog: false,
      toneMapped: true
    });
    const icon = new THREE.Sprite(iconMat);
    icon.position.y = 62;
    icon.scale.set(48, 48, 1);
    icon.renderOrder = 12;
    group.add(icon);
    return { group, ring, ringMat, ringGeo, beam, beamMat, beamGeo, glow, glowMat, icon, iconMat, kind, col, phase: this._rnd() * TAU };
  }

  _syncPickups(game, dt, time) {
    const list = game && Array.isArray(game.pickups) ? game.pickups : [];
    const seen = new Set();
    for (const s of list) {
      if (!s) continue;
      const id = s.id !== undefined && s.id !== null ? s.id : `${Math.round((s.x || 0) * 10)}|${Math.round((s.y || 0) * 10)}`;
      seen.add(id);
      let e = this.pickupEntries.get(id);
      if (!e) {
        e = this._createPickup(s);
        this.pickupEntries.set(id, e);
      }
      const age = Math.max(0, finite(s.age, 0));
      const life = finite(s.life, 18);
      e.group.position.set(finite(s.x, 0), 0, finite(s.y, 0));
      const bob = Math.sin(time * 2.6 + e.phase) * 5;
      const pop = 0.55 + 0.45 * smooth(0, 0.35, age);
      const blink = life < 3.2 ? 0.35 + 0.65 * Math.abs(Math.sin(time * 9 + e.phase)) : 1;
      e.icon.position.y = 62 + bob;
      e.icon.scale.setScalar(48 * pop);
      e.iconMat.opacity = blink;
      e.iconMat.rotation = Math.sin(time * 1.3 + e.phase) * 0.13;
      e.glow.position.y = 58 + bob * 0.6;
      e.glowMat.opacity = (0.45 + 0.16 * Math.sin(time * 3.1 + e.phase)) * blink;
      const rs = (42 + 4 * Math.sin(time * 3.2 + e.phase)) * pop;
      e.ring.scale.set(rs, 1, rs);
      e.ring.rotation.y = time * 1.1;
      e.ringMat.opacity = (0.5 + 0.24 * Math.sin(time * 3.2 + e.phase)) * blink;
      e.beamMat.opacity = (0.055 + 0.03 * Math.sin(time * 2.2 + e.phase)) * blink;
    }
    for (const [id, e] of this.pickupEntries) {
      if (seen.has(id)) continue;
      e.ringGeo.dispose();
      e.beamGeo.dispose();
      e.ringMat.dispose();
      e.beamMat.dispose();
      e.glowMat.dispose();
      e.iconMat.dispose();
      e.group.removeFromParent();
      this.pickupEntries.delete(id);
    }
  }

  // ==========================================================================================
  // Предупреждения о выходах врагов
  // ==========================================================================================

  _createSpawnMarker(s) {
    const boss = !!s.boss;
    const col = boss ? 0xff3a1c : 0xff7a30;
    const group = new THREE.Group();
    group.position.set(finite(s.x, 0), 0, finite(s.y, 0));
    this.scene.add(group);

    const ringGeo = new THREE.RingGeometry(0.84, 1.0, 52);
    ringGeo.rotateX(-HALF_PI);
    const ringMat = new THREE.MeshBasicMaterial({
      color: col, transparent: true, opacity: 0.5, blending: THREE.AdditiveBlending,
      depthWrite: false, side: THREE.DoubleSide, toneMapped: true, fog: false
    });
    const ring = new THREE.Mesh(ringGeo, ringMat);
    ring.position.y = 1.1;
    ring.renderOrder = 6;
    group.add(ring);
    const ring2 = new THREE.Mesh(ringGeo, ringMat);
    ring2.position.y = 1.2;
    ring2.renderOrder = 6;
    group.add(ring2);

    const beamGeo = new THREE.CylinderGeometry(boss ? 30 : 15, boss ? 44 : 21, boss ? 250 : 150, 12, 1, true);
    const beamMat = new THREE.MeshBasicMaterial({
      color: col, transparent: true, opacity: 0.11, blending: THREE.AdditiveBlending,
      depthWrite: false, side: THREE.DoubleSide, toneMapped: true, fog: false
    });
    const beam = new THREE.Mesh(beamGeo, beamMat);
    beam.position.y = boss ? 125 : 75;
    beam.renderOrder = 7;
    group.add(beam);

    const glowMat = new THREE.SpriteMaterial({
      map: this.tex.glow, color: col, transparent: true, opacity: 0.4,
      blending: THREE.AdditiveBlending, depthWrite: false, fog: false, toneMapped: true
    });
    const glow = new THREE.Sprite(glowMat);
    glow.position.y = 8;
    glow.scale.setScalar(boss ? 170 : 86);
    glow.renderOrder = 8;
    group.add(glow);

    return {
      group, ring, ring2, ringMat, ringGeo, beam, beamMat, beamGeo, glow, glowMat,
      boss, initial: Math.max(0.05, finite(s.delay, 0.5)), phase: this._rnd() * TAU
    };
  }

  _syncSpawnMarkers(game, dt, time) {
    const list = game && Array.isArray(game.pendingSpawns) ? game.pendingSpawns : [];
    const seen = new Set();
    for (const s of list) {
      if (!s) continue;
      const id = s.id !== undefined && s.id !== null ? s.id : `${Math.round((s.x || 0) * 10)}|${Math.round((s.y || 0) * 10)}`;
      seen.add(id);
      let e = this.spawnMarkers.get(id);
      if (!e) {
        e = this._createSpawnMarker(s);
        this.spawnMarkers.set(id, e);
      }
      const delay = Math.max(0, finite(s.delay, 0));
      const c = clamp(delay / e.initial, 0, 1);
      const p = 1 - c;
      e.group.position.set(finite(s.x, 0), 0, finite(s.y, 0));
      const baseR = e.boss ? 82 : 44;
      const pulse = 0.6 + 0.4 * Math.sin(time * (6 + p * 12) + e.phase);
      const rs = baseR * (1.5 - 0.55 * p) * (1 + 0.06 * pulse);
      e.ring.scale.set(rs, 1, rs);
      e.ring2.scale.set(rs * (0.52 - 0.14 * p), 1, rs * (0.52 - 0.14 * p));
      e.ringMat.opacity = 0.32 + 0.58 * p;
      e.beamMat.opacity = (0.045 + 0.1 * p) * (0.75 + 0.25 * pulse);
      e.glowMat.opacity = (0.24 + 0.36 * p) * (0.75 + 0.25 * pulse);
      e.beam.scale.set(1 + 0.1 * p, 1 + 0.25 * p, 1 + 0.1 * p);
    }
    for (const [id, e] of this.spawnMarkers) {
      if (seen.has(id)) continue;
      e.ringGeo.dispose();
      e.beamGeo.dispose();
      e.ringMat.dispose();
      e.beamMat.dispose();
      e.glowMat.dispose();
      e.group.removeFromParent();
      this.spawnMarkers.delete(id);
    }
  }

  // ==========================================================================================
  // Телеграф босса (круговой залп)
  // ==========================================================================================

  _createBossRings() {
    const group = new THREE.Group();
    this.scene.add(group);
    const mk = (c, o) => new THREE.MeshBasicMaterial({
      color: c, transparent: true, opacity: o, blending: THREE.AdditiveBlending,
      depthWrite: false, side: THREE.DoubleSide, toneMapped: true, fog: false
    });
    const gIn = new THREE.RingGeometry(0.86, 1.0, 64);
    gIn.rotateX(-HALF_PI);
    const innerMat = mk(0xff5a2a, 0.85);
    const outerMat = mk(0xff3a1c, 0.6);
    const auraMat = mk(0xff3a1c, 0.3);
    const inner = new THREE.Mesh(gIn, innerMat);
    inner.renderOrder = 7;
    group.add(inner);
    const outer = new THREE.Mesh(gIn, outerMat);
    outer.renderOrder = 6;
    group.add(outer);
    const aura = new THREE.Mesh(gIn, auraMat);
    aura.renderOrder = 5;
    aura.scale.set(76, 1, 76);
    group.add(aura);
    const ticks = new THREE.Group();
    group.add(ticks);
    const tg = new THREE.PlaneGeometry(3.4, 17);
    tg.rotateX(-HALF_PI);
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * TAU;
      const m = new THREE.Mesh(tg, innerMat);
      m.position.set(Math.cos(a) * 274, 0.2, Math.sin(a) * 274);
      m.rotation.y = -a;
      m.renderOrder = 7;
      ticks.add(m);
    }
    return { group, inner, outer, aura, ticks, innerMat, outerMat, auraMat, geos: [gIn, tg] };
  }

  _syncBossTelegraphs(game, dt, time) {
    const enemies = game && Array.isArray(game.enemies) ? game.enemies : [];
    const seen = new Set();
    for (const e of enemies) {
      if (!e || e.alive === false || !Number.isFinite(e.x)) continue;
      const isBoss = !!(e.boss || e.type === 'goliath' || (e.def && e.def.boss));
      if (!isBoss) continue;
      const key = 'b:' + e.id;
      seen.add(key);
      let m = this.bossRings.get(key);
      if (!m) {
        m = this._createBossRings();
        this.bossRings.set(key, m);
      }
      const charging = finite(e.radialCharge, 0) > 0;
      const enraged = !!e.enraged;
      m.group.position.set(e.x, 1.05, e.y);
      const auraS = 78 + 6 * Math.sin(time * (enraged ? 5 : 2.4));
      m.aura.scale.set(auraS, 1, auraS);
      m.auraMat.opacity = (enraged ? 0.42 : 0.25) + 0.1 * Math.sin(time * (enraged ? 7 : 2.8));
      m.inner.visible = charging;
      m.outer.visible = charging;
      m.ticks.visible = charging;
      if (charging) {
        const c = clamp(e.radialCharge / 0.95, 0, 1);
        const p = 1 - c;
        const rr = lerp(74, 262, p);
        m.inner.scale.set(rr, 1, rr);
        m.innerMat.opacity = 0.62 + 0.32 * Math.sin(time * 16);
        const os = 270 + 6 * Math.sin(time * 11);
        m.outer.scale.set(os, 1, os);
        m.outerMat.opacity = 0.36 + 0.3 * Math.sin(time * 11 + 1);
        m.ticks.rotation.y = time * 1.8;
        m.ticks.scale.setScalar(0.86 + 0.14 * Math.sin(time * 6));
      }
    }
    for (const [key, m] of this.bossRings) {
      if (seen.has(key)) continue;
      for (const g of m.geos) g.dispose();
      m.innerMat.dispose();
      m.outerMat.dispose();
      m.auraMat.dispose();
      m.group.removeFromParent();
      this.bossRings.delete(key);
    }
  }

  // ==========================================================================================
  // Прицел, фон, маяки
  // ==========================================================================================

  _updateAim(game, frame, reduced) {
    const aim = frame && frame.aim;
    if (aim && Number.isFinite(aim.x) && Number.isFinite(aim.y)) {
      this._aim.x = aim.x;
      this._aim.y = aim.y;
    }
    const playing = !game || game.phase !== 'gameover';
    this.reticle.visible = playing;
    this.reticleGlow.visible = playing;
    if (!playing) return;
    const ax = this._aim.x;
    const ay = this._aim.y;
    let color = 0xffb060;
    let glowCol = 0xffa050;
    let shrink = 1;
    let onEnemy = false;
    const enemies = game && Array.isArray(game.enemies) ? game.enemies : [];
    for (const e of enemies) {
      if (!e || e.alive === false || !Number.isFinite(e.x)) continue;
      const r = (finite(e.radius, 26)) + 28;
      if (dist2(ax, ay, e.x, e.y) < r * r) {
        onEnemy = true;
        break;
      }
    }
    if (onEnemy) {
      color = 0xff5a2c;
      glowCol = 0xff5a2c;
      shrink = 0.86;
    } else {
      const obs = game && Array.isArray(game.obstacles) ? game.obstacles : [];
      for (const o of obs) {
        if (!o || o.alive === false) continue;
        if (Math.abs(ax - o.x) < (o.w || 0) / 2 + 8 && Math.abs(ay - o.y) < (o.h || 0) / 2 + 8) {
          color = 0xffe0a0;
          glowCol = 0xffc070;
          shrink = 0.92;
          break;
        }
      }
    }
    this.reticleMat.color.setHex(color);
    this.reticleGlowMat.color.setHex(glowCol);
    const pulse = 1 + (reduced ? 0.015 : 0.045) * Math.sin(this.time * 5.2);
    this.reticle.position.set(ax, 1.3, ay);
    this.reticle.scale.setScalar(shrink * pulse);
    this.reticle.rotation.y = this.time * 0.35;
    this.reticleGlowMat.opacity = 0.17 + 0.06 * Math.sin(this.time * 5.2);
  }

  _updateStaticGlows(time) {
    for (const g of this.staticGlows) {
      const s = 1 + g.pulse * 0.42 * Math.sin(time * g.speed + g.phase);
      g.mat.opacity = clamp(g.base * s, 0, 1);
    }
  }

  _updateAmbient(dt, time, reduced) {
    // пылинки в воздухе
    if (this.ambientDust) {
      const ud = this.ambientDust.userData;
      const arr = this.ambientDust.geometry.attributes.position.array;
      const base = ud.base;
      const seed = ud.seed;
      for (let i = 0; i < ud.N; i++) {
        arr[i * 3] = base[i * 3] + Math.sin(time * 0.17 + seed[i]) * 38 + Math.sin(time * 0.41 + seed[i] * 2.3) * 12;
        arr[i * 3 + 1] = base[i * 3 + 1] + Math.sin(time * 0.33 + seed[i] * 1.7) * 14;
        arr[i * 3 + 2] = base[i * 3 + 2] + Math.cos(time * 0.14 + seed[i] * 0.7) * 42;
      }
      this.ambientDust.geometry.attributes.position.needsUpdate = true;
      this.ambientDust.material.opacity = reduced ? 0.36 : 0.5 + 0.08 * Math.sin(time * 0.8);
    }
    // дым из труб и далёкие костры
    if (dt > 0 && this.scenery.plumes) {
      const plumes = this.scenery.plumes;
      for (let i = 0; i < plumes.length; i++) {
        this._plumeTimers[i] -= dt;
        if (this._plumeTimers[i] <= 0) {
          const p = plumes[i];
          this._plumeTimers[i] = p.rate * (0.75 + Math.random() * 0.55);
          this.smoke.spawn({
            x: p.x + (Math.random() - 0.5) * 10, y: p.y, z: p.z + (Math.random() - 0.5) * 10,
            vx: p.drift * (0.7 + Math.random() * 0.6), vy: p.rise * (0.7 + Math.random() * 0.5), vz: -5 + Math.random() * 10,
            life: p.life * (0.8 + Math.random() * 0.4),
            size0: 34 * p.scale, size1: 200 * p.scale,
            color: Math.random() < 0.5 ? 0x7f736a : 0x998a7c,
            opacity: 0.28, fadeIn: 0.14, fadeOut: 0.55, drag: 0.12
          });
        }
      }
    }
  }

  // ==========================================================================================
  // Главный кадр
  // ==========================================================================================

  render(game, dt, frame) {
    if (this.destroyed || this._contextLost) return;
    const g = game && typeof game === 'object' ? game : {};
    const f = frame && typeof frame === 'object' ? frame : {};
    let sdt = Number.isFinite(dt) ? dt : 0;
    sdt = clamp(sdt, 0, 0.1);
    this.time = Number.isFinite(f.time) ? f.time : this.time + sdt;
    const time = this.time;
    const reduced = !!f.reducedMotion;
    this._reduced = reduced;
    this._lastFrameDt = sdt;

    // отложенные вторичные взрывы
    if (this.pendingBlasts.length) {
      for (let i = this.pendingBlasts.length - 1; i >= 0; i--) {
        const b = this.pendingBlasts[i];
        b.t -= sdt;
        if (b.t <= 0) {
          this.pendingBlasts.splice(i, 1);
          this._explosion(b.x, b.z, b.radius, { kind: b.kind || 'secondary', team: b.team || 'enemy', ownerType: b.ownerType || 'env' });
        }
      }
    }

    this._syncTanks(g, sdt, time);
    this._syncObstacles(g, sdt, time);
    this._syncShells(g, sdt, time);
    this._syncSmokes(g, sdt, time);
    this._syncPickups(g, sdt, time);
    this._syncSpawnMarkers(g, sdt, time);
    this._syncBossTelegraphs(g, sdt, time);
    this._updateCamera(g, sdt, f, reduced);
    this._updateAim(g, f, reduced);
    this._updateWrecks(sdt, time);
    this._updateAmbient(sdt, time, reduced);
    this._updateStaticGlows(time);

    // пулы
    this.glow.update(sdt);
    this.flare.update(sdt);
    this.sparks.update(sdt);
    this.fire.update(sdt);
    this.smoke.update(sdt);
    this.dust.update(sdt);
    this.debris.update(sdt);
    this.rings.update(sdt);
    this.scorch.update(sdt);
    this._updateFlashLights(sdt);

    this.sky.uniforms.uTime.value = time;
    this.sky.mesh.position.copy(this.camera.position);

    this.renderer.render(this.scene, this.camera);
    this.frames++;
  }

  // ==========================================================================================
  // Диагностика и разрушение
  // ==========================================================================================

  getStats() {
    if (this.destroyed) return null;
    const info = this.renderer.info;
    return {
      calls: info.render.calls,
      triangles: info.render.triangles,
      geometries: info.memory.geometries,
      textures: info.memory.textures,
      programs: info.programs ? info.programs.length : 0,
      frames: this.frames,
      quality: this.quality,
      software: this.software,
      pixelRatio: this.renderer.getPixelRatio(),
      tanks: this.tanks.size,
      tracers: this.tracers.size,
      smokes: this.smokeEntries.size,
      pickups: this.pickupEntries.size,
      wrecks: this.wrecks.length,
      events: this._eventCount,
      activeSprites: [this.glow, this.flare, this.sparks, this.fire, this.smoke, this.dust].reduce((n, p) => n + p.items.filter((i) => i.active).length, 0)
    };
  }

  destroy() {
    if (this.destroyed) return;
    this.destroyed = true;
    const safe = (fn) => {
      try {
        fn();
      } catch (e) {
        /* разрушение должно быть best-effort */
      }
    };
    safe(() => this.canvas.removeEventListener('webglcontextlost', this._onLost, false));
    // пулы
    for (const p of [this.glow, this.flare, this.sparks, this.fire, this.smoke, this.dust]) {
      safe(() => p && p.dispose());
    }
    safe(() => this.debris && this.debris.dispose());
    safe(() => this.rings && this.rings.dispose());
    safe(() => this.scorch && this.scorch.dispose());
    safe(() => this.trackDecals && this.trackDecals.dispose());
    // трассеры
    for (const tr of this.tracers.values()) {
      safe(() => {
        tr.group?.removeFromParent();
        tr.glowMat?.dispose();
        if (tr.kind === 'mortar') {
          tr.shadow?.removeFromParent();
          tr.shadowMat?.dispose();
          tr.ring?.removeFromParent();
          tr.ringMat?.dispose();
          tr.ringInner?.removeFromParent();
          tr.ringInnerMat?.dispose();
          tr.target?.removeFromParent();
          tr.targetMat?.dispose();
          tr.arc?.removeFromParent();
          tr.arcGeo?.dispose();
          tr.arcMat?.dispose();
        }
      });
    }
    this.tracers.clear();
    safe(() => {
      for (const m of Object.values(this._tracerMats || {})) m.dispose();
      this._streakGeo?.dispose();
      this._mortarRingGeo?.dispose();
    });
    // дымовая завеса / бонусы / маркеры / телеграфы — их материалы не в сцене
    for (const e of this.smokeEntries.values()) {
      for (const p of e.puffs) safe(() => p.mat.dispose());
    }
    for (const e of this.pickupEntries.values()) {
      safe(() => {
        e.ringMat.dispose();
        e.beamMat.dispose();
        e.glowMat.dispose();
        e.iconMat.dispose();
        e.ringGeo.dispose();
        e.beamGeo.dispose();
      });
    }
    for (const e of this.spawnMarkers.values()) {
      safe(() => {
        e.ringGeo.dispose();
        e.beamGeo.dispose();
        e.ringMat.dispose();
        e.beamMat.dispose();
        e.glowMat.dispose();
      });
    }
    for (const m of this.bossRings.values()) {
      safe(() => {
        for (const g of m.geos) g.dispose();
        m.innerMat.dispose();
        m.outerMat.dispose();
        m.auraMat.dispose();
      });
    }
    this.smokeEntries.clear();
    this.pickupEntries.clear();
    this.spawnMarkers.clear();
    this.bossRings.clear();
    // сцена: геометрии и материалы
    safe(() => {
      const geos = new Set();
      const mats = new Set();
      this.scene.traverse((o) => {
        if (o.geometry) geos.add(o.geometry);
        if (o.material) {
          const arr = Array.isArray(o.material) ? o.material : [o.material];
          for (const m of arr) if (m) mats.add(m);
        }
      });
      for (const g of geos) g.dispose();
      for (const m of mats) {
        try {
          m.dispose();
        } catch (e) {
          /* noop */
        }
      }
    });
    // текстуры
    safe(() => {
      const seen = new Set();
      const walk = (v) => {
        if (!v) return;
        if (v.isTexture) {
          if (!seen.has(v)) {
            seen.add(v);
            v.dispose();
          }
        } else if (Array.isArray(v)) {
          v.forEach(walk);
        } else if (typeof v === 'object') {
          Object.values(v).forEach(walk);
        }
      };
      walk(this.tex);
      for (const t of this._ownedTextures || []) walk(t);
    });
    safe(() => this.scene.clear());
    this.tanks.clear();
    this.obstacleEntries.clear();
    this.obstacleWrecks.clear();
    this.wrecks.length = 0;
    this.staticGlows.length = 0;
    this.flashLights.length = 0;
    this.ownedTextures = [];
    safe(() => this.renderer.dispose());
    safe(() => {
      if (!this._contextLost) this.renderer.forceContextLoss();
    });
    this._camReady = false;
  }
}
