/* ============================================================================
 *  «СЕКТОР 17: ЭХО ГЕЛИОСА» — титульная сцена (фон)
 *  projects/sector-17/js/title.js
 *
 *  Полноэкранный анимированный key-art на Canvas 2D: Зона ночью после дождя,
 *  «Гелиос-17» с тлеющим ядром, аномальный столб, радиовышка, ЛЭП, КПП,
 *  мокрый асфальт с отражениями, туман, дождь, пепел, редкие молнии и
 *  сталкер со спины на переднем плане.
 *
 *  Экспорт: class TitleScene { constructor(canvas); start(); stop(); resize(); destroy(); }
 *  Доп. (для стенда/QA): renderAt(t) — детерминированный кадр в момент t.
 *
 *  Никаких внешних ресурсов, шрифтов и текста: только процедурная графика.
 *  Тяжёлые слои (небо, туман, силуэты, фигура) предрассчитываются в offscreen-
 *  канвасы при resize(); в кадре — только параллакс, свет, погода и частицы.
 * ========================================================================== */

const TAU = Math.PI * 2;

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const lerp = (a, b, t) => a + (b - a) * t;
const smoother = (a, b, x) => {
  let t = (x - a) / (b - a);
  t = t < 0 ? 0 : t > 1 ? 1 : t;
  return t * t * (3 - 2 * t);
};
const fract = (x) => x - Math.floor(x);
const mixRgb = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const css = (r, g, b, a = 1) => `rgba(${r | 0},${g | 0},${b | 0},${a})`;

/* ---------- детерминированный рандом / шум ---------- */
function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function hash2i(x, y, seed) {
  let h = Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263) + Math.imul(seed | 0, 1442695041);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967295;
}
function vnoise(x, y, seed) {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const xf = x - xi;
  const yf = y - yi;
  const u = xf * xf * (3 - 2 * xf);
  const v = yf * yf * (3 - 2 * yf);
  const a = hash2i(xi, yi, seed);
  const b = hash2i(xi + 1, yi, seed);
  const c = hash2i(xi, yi + 1, seed);
  const d = hash2i(xi + 1, yi + 1, seed);
  return lerp(lerp(a, b, u), lerp(c, d, u), v);
}
function fbm(x, y, seed, oct = 4, lac = 2.03, gain = 0.5) {
  let s = 0;
  let amp = 0.5;
  let norm = 0;
  for (let i = 0; i < oct; i++) {
    s += amp * vnoise(x, y, seed + i * 137);
    norm += amp;
    x *= lac;
    y *= lac;
    amp *= gain;
  }
  return s / norm;
}

/* ---------- рисовальные хелперы ---------- */
function rr(ctx, x, y, w, h, r) {
  r = Math.min(r, Math.abs(w) / 2, Math.abs(h) / 2);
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
function linGrad(ctx, x0, y0, x1, y1, stops) {
  const g = ctx.createLinearGradient(x0, y0, x1, y1);
  for (let i = 0; i < stops.length; i++) g.addColorStop(stops[i][0], stops[i][1]);
  return g;
}
/** Мягкое радиальное свечение (эллипс при sx/sy != 1). */
function glow(ctx, x, y, r, stops, sx = 1, sy = 1, op = 'lighter') {
  if (r <= 0) return;
  const g = ctx.createRadialGradient(0, 0, 0, 0, 0, r);
  for (let i = 0; i < stops.length; i++) g.addColorStop(stops[i][0], stops[i][1]);
  ctx.save();
  ctx.globalCompositeOperation = op;
  ctx.translate(x, y);
  if (sx !== 1 || sy !== 1) ctx.scale(sx, sy);
  ctx.fillStyle = g;
  ctx.fillRect(-r, -r, r * 2, r * 2);
  ctx.restore();
}
/** Тонкая ломаная с затуханием (для веток, проволоки, молний). */
function strokePts(ctx, pts, color, width, alpha = 1, cap = 'round') {
  if (!pts.length) return;
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.lineCap = cap;
  ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
  ctx.stroke();
  ctx.restore();
}

/* ---------- палитра ---------- */
const PAL = {
  coal: '#06090a',
  ink: '#030607',
  amber: '#f2ad55',
  amberHot: '#ffe2b0',
  amberDeep: '#c96f33',
  cyan: '#7fe7ff',
  cyanHot: '#dcfcff',
  red: '#e8563f',
  redHot: '#ff8a6a',
  bone: '#e7e1cf',
  teal: '#1d4a4b',
  fog: '#95a092',
};

/* ---------- геометрия фигуры сталкера (локальные координаты) ---------- */
const STALKER = {
  height: 470,
  detector: { x: 58, y: -250 },
};

export class TitleScene {
  /**
   * @param {HTMLCanvasElement} canvas — элемент <canvas id="title-canvas">
   */
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d', { alpha: false });
    this.w = 0;
    this.h = 0;
    this.dpr = 1;
    this.pw = 0;
    this.ph = 0;
    this.time = 0;
    this.running = false;
    this.fps = 60;
    this.layout = null;
    this.bg = null;
    this.fg = null;
    this.cloudTex = null;
    this.wispTex = null;
    this.fogTex = null;
    this.fogWarmTex = null;
    this.grainTex = null;
    this.overlay = null;
    this.bgCtx = null;
    this.fgCtx = null;

    this.reduced = false;
    try {
      this.reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    } catch (e) { /* noop */ }

    this._raf = 0;
    this._lastTs = 0;
    this._resizeTimer = 0;
    this._ro = null;
    this._fpsAcc = 0;
    this._fpsFrames = 0;

    this.pointer = { tx: 0, ty: 0, active: false };
    this.smoothing = { x: 0, y: 0 };

    this._boundLoop = this._loop.bind(this);
    this._boundWinResize = this._onWindowResize.bind(this);
    this._boundPointerMove = this._onPointerMove.bind(this);
    this._boundPointerLeave = this._onPointerLeave.bind(this);

    // Расписание молний: t — секунда в 36-секундном цикле, x — 0..1 ширины,
    // power — сила, bolt — рисовать ли саму ветвь (иначе «зарница» в облаках).
    this.strikes = [
      { t: 5.05, x: 0.845, top: 0.02, bot: 0.315, power: 1.0, seed: 11, branches: 4, bolt: true },
      { t: 11.40, x: 0.60, top: 0.09, bot: 0.40, power: 0.48, seed: 23, branches: 2, bolt: false },
      { t: 17.85, x: 0.885, top: 0.03, bot: 0.36, power: 0.85, seed: 37, branches: 3, bolt: true },
      { t: 24.50, x: 0.50, top: 0.10, bot: 0.38, power: 0.40, seed: 41, branches: 2, bolt: false },
      { t: 30.20, x: 0.805, top: 0.02, bot: 0.32, power: 0.9, seed: 53, branches: 3, bolt: true },
    ];
    this.strikePeriod = 36;
    this._bolts = null;

    this.resize();
  }

  /* ==========================================================================
   *  Публичный API
   * ======================================================================== */

  start() {
    if (this.running) return;
    if (!this.bg) this.resize();
    this.running = true;
    this.time = 0;
    this._lastTs = 0;
    this._fpsAcc = 0;
    this._fpsFrames = 0;
    this._addListeners();
    this._draw(this.time);
    this._raf = requestAnimationFrame(this._boundLoop);
  }

  stop() {
    this.running = false;
    if (this._raf) cancelAnimationFrame(this._raf);
    this._raf = 0;
    this._removeListeners();
  }

  resize() {
    const oldW = this.w;
    const oldH = this.h;
    const oldDpr = this.dpr;
    this._measure();
    if (this.bg && oldW === this.w && oldH === this.h && oldDpr === this.dpr) return;
    this._rebuild();
    this._draw(this.time);
  }

  destroy() {
    this.stop();
    if (this._resizeTimer) clearTimeout(this._resizeTimer);
    this._resizeTimer = 0;
    if (this._ro) {
      try { this._ro.disconnect(); } catch (e) { /* noop */ }
      this._ro = null;
    }
    this.bg = null;
    this.fg = null;
    this.cloudTex = null;
    this.wispTex = null;
    this.fogTex = null;
    this.fogWarmTex = null;
    this.grainTex = null;
    this.overlay = null;
    this._bolts = null;
    this.layout = null;
  }

  /** Детерминированный кадр (для скриншотов/QA). Не запускает цикл. */
  renderAt(t) {
    if (!this.bg) this.resize();
    this.time = t;
    this._draw(t);
  }

  /* ==========================================================================
   *  Служебное: размеры, слушатели, цикл
   * ======================================================================== */

  _measure() {
    const c = this.canvas;
    let w = 0;
    let h = 0;
    if (c) {
      const r = c.getBoundingClientRect();
      w = r.width || c.clientWidth || 0;
      h = r.height || c.clientHeight || 0;
      if ((!w || !h) && c.parentElement) {
        const pr = c.parentElement.getBoundingClientRect();
        w = w || pr.width;
        h = h || pr.height;
      }
    }
    if (!w || !h) {
      w = window.innerWidth || 1280;
      h = window.innerHeight || 720;
    }
    this.w = Math.max(240, Math.round(w));
    this.h = Math.max(240, Math.round(h));
    let dpr = window.devicePixelRatio || 1;
    dpr = clamp(dpr, 1, 2);
    this.dpr = Math.round(dpr * 100) / 100;
    this.pw = Math.round(this.w * this.dpr);
    this.ph = Math.round(this.h * this.dpr);
    if (this.canvas) {
      if (this.canvas.width !== this.pw) this.canvas.width = this.pw;
      if (this.canvas.height !== this.ph) this.canvas.height = this.ph;
    }
  }

  _addListeners() {
    window.addEventListener('resize', this._boundWinResize, { passive: true });
    window.addEventListener('pointermove', this._boundPointerMove, { passive: true });
    window.addEventListener('pointerdown', this._boundPointerMove, { passive: true });
    document.addEventListener('pointerleave', this._boundPointerLeave, { passive: true });
    window.addEventListener('blur', this._boundPointerLeave, { passive: true });
    if (typeof ResizeObserver !== 'undefined' && this.canvas && !this._ro) {
      try {
        this._ro = new ResizeObserver(() => this._onWindowResize());
        this._ro.observe(this.canvas);
      } catch (e) { /* noop */ }
    }
  }

  _removeListeners() {
    window.removeEventListener('resize', this._boundWinResize);
    window.removeEventListener('pointermove', this._boundPointerMove);
    window.removeEventListener('pointerdown', this._boundPointerMove);
    document.removeEventListener('pointerleave', this._boundPointerLeave);
    window.removeEventListener('blur', this._boundPointerLeave);
    if (this._ro) {
      try { this._ro.disconnect(); } catch (e) { /* noop */ }
      this._ro = null;
    }
  }

  _onWindowResize() {
    if (this._resizeTimer) clearTimeout(this._resizeTimer);
    this._resizeTimer = setTimeout(() => {
      this._resizeTimer = 0;
      this.resize();
    }, 140);
  }

  _onPointerMove(e) {
    if (!this.w || !this.h) return;
    const nx = clamp((e.clientX / this.w) * 2 - 1, -1, 1);
    const ny = clamp((e.clientY / this.h) * 2 - 1, -1, 1);
    this.pointer.tx = nx;
    this.pointer.ty = ny;
    this.pointer.active = true;
  }

  _onPointerLeave() {
    this.pointer.active = false;
  }

  _loop(ts) {
    if (!this.running) return;
    const now = ts / 1000;
    let dt = this._lastTs ? now - this._lastTs : 0.016;
    if (!(dt > 0)) dt = 0.016;
    dt = Math.min(dt, 0.05);
    this._lastTs = now;
    this.time += dt;

    // сглаживание параллакса
    const targetX = this.pointer.active ? this.pointer.tx : 0;
    const targetY = this.pointer.active ? this.pointer.ty : 0;
    const k = 1 - Math.exp(-dt * 2.6);
    this.smoothing.x += (targetX - this.smoothing.x) * k;
    this.smoothing.y += (targetY - this.smoothing.y) * k;

    // fps-метрика (для QA)
    this._fpsAcc += dt;
    this._fpsFrames++;
    if (this._fpsAcc >= 0.5) {
      this.fps = Math.round(this._fpsFrames / this._fpsAcc);
      this._fpsAcc = 0;
      this._fpsFrames = 0;
    }

    this._draw(this.time);
    this._raf = requestAnimationFrame(this._boundLoop);
  }

  /** Параллакс: плавный отклик на курсор + медленный авто-дрейф. */
  _parallax(t) {
    if (this.reduced) return { x: 0, y: 0 };
    const ax = Math.sin(t * 0.13) * 0.32 + Math.sin(t * 0.31 + 1.4) * 0.10;
    const ay = Math.sin(t * 0.087 + 0.7) * 0.26;
    const px = this.smoothing.x * 0.8;
    const py = this.smoothing.y * 0.8;
    return { x: clamp(ax + px, -1.2, 1.2), y: clamp(ay + py, -1.2, 1.2) };
  }

  /* ==========================================================================
   *  Сборка: раскладка, текстуры, статические слои
   * ======================================================================== */

  _rebuild() {
    const t0 = (typeof performance !== 'undefined' ? performance.now() : 0);
    this.layout = this._computeLayout();
    this.cloudTex = this._makeCloudTexture(0x51c7);
    this.wispTex = this._makeWispTexture(0x9a31);
    this.fogTex = this._makeFogTexture(0x2f19, 176, 204, 200, 1);
    this.fogWarmTex = this._makeFogTexture(0x7a45, 255, 186, 132, 0.9);
    this.grainTex = this._makeGrainTexture();
    this.overlay = this._makeOverlay();
    this._bolts = this._makeBolts();

    this.bg = this._makeLayer((ctx) => this._paintBackground(ctx));
    this.bgCtx = this.bg.getContext('2d');
    this.fg = this._makeLayer((ctx) => this._paintForeground(ctx));
    this.fgCtx = this.fg.getContext('2d');

    this._rain = this._makeRain();
    this._ash = this._makeAsh();
    this._ripples = this._makeRippleSeeds();

    if (typeof performance !== 'undefined') {
      this.buildMs = Math.round(performance.now() - t0);
    }
  }

  _makeLayer(paint) {
    const cv = document.createElement('canvas');
    cv.width = this.pw;
    cv.height = this.ph;
    const c = cv.getContext('2d');
    c.scale(this.dpr, this.dpr);
    paint(c);
    return cv;
  }

  /** Раскладка сцены: всё в CSS-пикселях. */
  _computeLayout() {
    const w = this.w;
    const h = this.h;
    const portrait = w / h < 0.86;
    const L = { w, h, portrait };

    const roadAtFrac = (keys, yf) => {
      if (yf <= keys[0][0]) return { cx: keys[0][1] * w, hw: keys[0][2] * w };
      for (let i = 0; i < keys.length - 1; i++) {
        const a = keys[i];
        const b = keys[i + 1];
        if (yf <= b[0]) {
          const t = smoother(a[0], b[0], yf);
          return { cx: lerp(a[1], b[1], t) * w, hw: lerp(a[2], b[2], t) * w };
        }
      }
      const z = keys[keys.length - 1];
      return { cx: z[1] * w, hw: z[2] * w };
    };

    if (!portrait) {
      L.horizonY = 0.600 * h;

      // «Гелиос-17»
      L.fac = { cx: 0.729 * w, baseY: 0.636 * h, scale: (0.30 * w) / 460 };
      const fs = L.fac.scale;
      L.core = { x: L.fac.cx - 42 * fs, y: L.fac.baseY - 70 * fs };
      L.stack = { x: L.fac.cx - 62 * fs, top: L.fac.baseY - 294 * fs, base: L.fac.baseY };
      L.column = { x: L.stack.x, base: L.stack.top, top: -0.06 * h };
      L.windows = [
        { x: L.fac.cx + 116 * fs, y: L.fac.baseY - 162 * fs, r: 0.036 * w, warm: true },
        { x: L.fac.cx + 70 * fs, y: L.fac.baseY - 48 * fs, r: 0.028 * w, warm: true },
        { x: L.fac.cx - 100 * fs, y: L.fac.baseY - 108 * fs, r: 0.02 * w, warm: false },
      ];

      L.moon = { x: 0.866 * w, y: 0.132 * h, r: 0.03 * h };

      L.radio = { x: 0.545 * w, baseY: 0.644 * h, scale: (0.405 * h) / 360 };

      L.pylons = [
        { x: 0.862 * w, baseY: 0.675 * h, height: 0.2 * h, seed: 5 },
        { x: 0.905 * w, baseY: 0.733 * h, height: 0.36 * h, seed: 7 },
        { x: 0.955 * w, baseY: 0.805 * h, height: 0.59 * h, seed: 9 },
      ];

      L.roadKeys = [
        [0.640, 0.700, 0.010],
        [0.660, 0.676, 0.018],
        [0.690, 0.644, 0.027],
        [0.720, 0.632, 0.034],
        [0.750, 0.648, 0.060],
        [0.820, 0.702, 0.116],
        [0.900, 0.752, 0.172],
        [1.000, 0.792, 0.232],
        [1.060, 0.806, 0.26],
      ];
      L.road = L.roadKeys.map((k) => ({ y: k[0] * h, cx: k[1] * w, hw: k[2] * w }));
      L.roadAt = (y) => roadAtFrac(L.roadKeys, y / h);

      L.gateY = 0.693 * h;
      const ga = L.roadAt(L.gateY);
      L.gate = { x: ga.cx, y: L.gateY, halfGap: ga.hw + 0.014 * w };
      L.gate.scale = L.gate.halfGap / 46;

      L.stalker = {
        x: 0.474 * w,
        baseY: 0.965 * h,
        scale: (0.468 * h) / STALKER.height,
        flip: false,
      };
      L.stalker.detector = {
        x: L.stalker.x + STALKER.detector.x * L.stalker.scale,
        y: L.stalker.baseY + STALKER.detector.y * L.stalker.scale,
      };
      L.stalker.head = { x: L.stalker.x + 44 * L.stalker.scale, y: L.stalker.baseY - 420 * L.stalker.scale };

      L.hill = [
        [0, 0.898 * h], [0.08 * w, 0.882 * h], [0.18 * w, 0.884 * h], [0.28 * w, 0.898 * h],
        [0.36 * w, 0.916 * h], [0.43 * w, 0.94 * h], [0.48 * w, 0.955 * h], [0.53 * w, 0.975 * h],
        [0.575 * w, 1.005 * h], [0.60 * w, 1.04 * h],
      ];

      L.truck = { x: 0.868 * w, baseY: 0.802 * h, scale: (0.072 * w) / 120 };

      L.fence = {
        y: 0.684 * h,
        left: 0.492 * w,
        right: 0.99 * w,
        leftEnd: L.gate.x - L.gate.halfGap,
        rightEnd: L.gate.x + L.gate.halfGap,
        height: 0.034 * h,
      };

      L.birds = { cx: L.column.x - 0.01 * w, cy: L.stack.top - 0.06 * h, rx: 0.11 * w, ry: 0.055 * h };
      L.puddles = [
        { x: 0.662 * w, y: 0.842 * h, rx: 0.048 * w, ry: 0.018 * h },
        { x: 0.735 * w, y: 0.905 * h, rx: 0.072 * w, ry: 0.022 * h },
        { x: 0.812 * w, y: 0.962 * h, rx: 0.085 * w, ry: 0.026 * h },
        { x: 0.638 * w, y: 0.766 * h, rx: 0.03 * w, ry: 0.011 * h },
        { x: 0.700 * w, y: 0.808 * h, rx: 0.05 * w, ry: 0.014 * h },
      ];
      L.reflections = [
        { x: 0.668 * w, y: 0.805 * h, rx: 0.044 * w, ry: 0.14 * h, kind: 'amber', a: 0.52 },
        { x: 0.683 * w, y: 0.80 * h, rx: 0.026 * w, ry: 0.12 * h, kind: 'cyan', a: 0.42 },
        { x: 0.622 * w, y: 0.772 * h, rx: 0.022 * w, ry: 0.08 * h, kind: 'red', a: 0.28 },
        { x: 0.628 * w, y: 0.758 * h, rx: 0.036 * w, ry: 0.07 * h, kind: 'warmwhite', a: 0.4 },
        { x: 0.838 * w, y: 0.94 * h, rx: 0.078 * w, ry: 0.1 * h, kind: 'moon', a: 0.36 },
        { x: 0.902 * w, y: 0.9 * h, rx: 0.03 * w, ry: 0.07 * h, kind: 'red', a: 0.2 },
        { x: 0.76 * w, y: 0.86 * h, rx: 0.12 * w, ry: 0.12 * h, kind: 'teal', a: 0.1 },
      ];
      L.beam = { x: L.stalker.x + 130 * L.stalker.scale, y: L.stalker.baseY - 315 * L.stalker.scale };
      L.fogBands = [
        { y: 0.76 * h, h: 0.15 * h, a: 0.4, speed: 0.022, seed: 0, warm: 0.5 },
        { y: 0.975 * h, h: 0.15 * h, a: 0.16, speed: -0.018, seed: 1, warm: 0.1 },
      ];
      L.ridge = 0.64 * h;
    } else {
      L.horizonY = 0.598 * h;

      L.fac = { cx: 0.53 * w, baseY: 0.632 * h, scale: (0.8 * w) / 460 };
      const fs = L.fac.scale;
      L.core = { x: L.fac.cx - 42 * fs, y: L.fac.baseY - 70 * fs };
      L.stack = { x: L.fac.cx - 62 * fs, top: L.fac.baseY - 294 * fs, base: L.fac.baseY };
      L.column = { x: L.stack.x, base: L.stack.top, top: -0.04 * h };
      L.windows = [
        { x: L.fac.cx + 116 * fs, y: L.fac.baseY - 162 * fs, r: 0.09 * w, warm: true },
        { x: L.fac.cx + 70 * fs, y: L.fac.baseY - 48 * fs, r: 0.07 * w, warm: true },
      ];

      L.moon = { x: 0.80 * w, y: 0.108 * h, r: 0.03 * h };

      L.radio = { x: 0.07 * w, baseY: 0.632 * h, scale: (0.33 * h) / 360 };

      L.pylons = [
        { x: 0.905 * w, baseY: 0.7 * h, height: 0.22 * h, seed: 5 },
        { x: 0.962 * w, baseY: 0.83 * h, height: 0.45 * h, seed: 9 },
      ];

      L.roadKeys = [
        [0.640, 0.468, 0.008],
        [0.660, 0.466, 0.014],
        [0.690, 0.458, 0.026],
        [0.720, 0.452, 0.034],
        [0.760, 0.438, 0.060],
        [0.820, 0.408, 0.105],
        [0.900, 0.398, 0.185],
        [1.000, 0.415, 0.285],
        [1.060, 0.432, 0.33],
      ];
      L.road = L.roadKeys.map((k) => ({ y: k[0] * h, cx: k[1] * w, hw: k[2] * w }));
      L.roadAt = (y) => roadAtFrac(L.roadKeys, y / h);

      L.gateY = 0.693 * h;
      const ga = L.roadAt(L.gateY);
      L.gate = { x: ga.cx, y: L.gateY, halfGap: 0.086 * w };
      L.gate.scale = L.gate.halfGap / 46;

      L.stalker = {
        x: 0.72 * w,
        baseY: 0.965 * h,
        scale: (0.405 * h) / STALKER.height,
        flip: true,
      };
      L.stalker.detector = {
        x: L.stalker.x - STALKER.detector.x * L.stalker.scale,
        y: L.stalker.baseY + STALKER.detector.y * L.stalker.scale,
      };
      L.stalker.head = { x: L.stalker.x - 44 * L.stalker.scale, y: L.stalker.baseY - 420 * L.stalker.scale };

      L.hill = [
        [0.55 * w, 1.04 * h], [0.59 * w, 0.975 * h], [0.64 * w, 0.952 * h], [0.72 * w, 0.94 * h],
        [0.78 * w, 0.95 * h], [0.87 * w, 0.933 * h], [1.0 * w, 0.902 * h], [1.0 * w, 1.04 * h],
      ];

      L.truck = { x: 0.60 * w, baseY: 0.728 * h, scale: (0.17 * w) / 120 };

      L.fence = {
        y: 0.684 * h,
        left: 0.0,
        right: 1.0 * w,
        leftEnd: L.gate.x - L.gate.halfGap,
        rightEnd: L.gate.x + L.gate.halfGap,
        height: 0.028 * h,
      };

      L.birds = { cx: L.column.x + 0.02 * w, cy: L.stack.top - 0.07 * h, rx: 0.18 * w, ry: 0.06 * h };
      L.puddles = [
        { x: 0.42 * w, y: 0.86 * h, rx: 0.11 * w, ry: 0.012 * h },
        { x: 0.37 * w, y: 0.93 * h, rx: 0.15 * w, ry: 0.014 * h },
        { x: 0.30 * w, y: 0.985 * h, rx: 0.16 * w, ry: 0.015 * h },
      ];
      L.reflections = [
        { x: 0.46 * w, y: 0.79 * h, rx: 0.075 * w, ry: 0.12 * h, kind: 'amber', a: 0.36 },
        { x: 0.43 * w, y: 0.78 * h, rx: 0.05 * w, ry: 0.1 * h, kind: 'cyan', a: 0.26 },
        { x: 0.40 * w, y: 0.83 * h, rx: 0.05 * w, ry: 0.08 * h, kind: 'warmwhite', a: 0.26 },
        { x: 0.34 * w, y: 0.93 * h, rx: 0.14 * w, ry: 0.07 * h, kind: 'teal', a: 0.12 },
      ];
      L.beam = { x: L.stalker.x - 130 * L.stalker.scale, y: L.stalker.baseY - 315 * L.stalker.scale };
      L.fogBands = [
        { y: 0.735 * h, h: 0.13 * h, a: 0.4, speed: 0.022, seed: 0, warm: 0.5 },
        { y: 0.975 * h, h: 0.14 * h, a: 0.15, speed: -0.018, seed: 1, warm: 0.1 },
      ];
      L.ridge = 0.64 * h;
    }

    L.leftShade = portrait
      ? null
      : [
          [0, 'rgba(1,4,5,0.92)'],
          [0.14, 'rgba(1,4,5,0.8)'],
          [0.28, 'rgba(2,5,6,0.45)'],
          [0.4, 'rgba(2,5,6,0.12)'],
          [0.48, 'rgba(2,5,6,0)'],
        ];

    // позиции маяков (для динамического мерцания) — в CSS-пикселях
    const fs2 = L.fac.scale;
    L.beacons = [
      { x: L.radio.x, y: L.radio.baseY - 360 * L.radio.scale, r: 0.022 * h, kind: 'red', phase: 0.2, rate: 1.55, main: true },
      { x: L.radio.x + 2 * L.radio.scale, y: L.radio.baseY - 228 * L.radio.scale, r: 0.015 * h, kind: 'red', phase: 1.7, rate: 1.9, main: false },
      { x: L.fac.cx - 62 * fs2, y: L.fac.baseY - 297 * fs2, r: 0.017 * h, kind: 'red', phase: 2.6, rate: 1.35, main: true },
      { x: L.fac.cx + 116 * fs2, y: L.fac.baseY - 226 * fs2, r: 0.014 * h, kind: 'red', phase: 0.9, rate: 1.8, main: true },
      { x: L.fac.cx + 236 * fs2, y: L.fac.baseY - 204 * fs2, r: 0.013 * h, kind: 'red', phase: 3.4, rate: 1.7, main: false },
      { x: L.fac.cx + 222 * fs2, y: L.fac.baseY - 162 * fs2, r: 0.012 * h, kind: 'red', phase: 4.2, rate: 1.65, main: false },
      { x: L.fac.cx - 42 * fs2, y: L.fac.baseY - 142 * fs2, r: 0.012 * h, kind: 'red', phase: 5.1, rate: 1.5, main: false },
      { x: L.pylons[L.pylons.length - 1].x, y: L.pylons[L.pylons.length - 1].baseY - L.pylons[L.pylons.length - 1].height * 0.96, r: 0.015 * h, kind: 'red', phase: 4.8, rate: 1.45, main: true },
      { x: L.gate.x - L.gate.halfGap * 0.6, y: L.gate.y - 96 * L.gate.scale, r: 0.018 * h, kind: 'warm', phase: 1.2, rate: 0.7, main: false },
      { x: L.gate.x + L.gate.halfGap + 96 * L.gate.scale, y: L.gate.y - 26 * L.gate.scale, r: 0.012 * h, kind: 'warm', phase: 2.2, rate: 0.9, main: false },
    ];

    return L;
  }

  /* ==========================================================================
   *  Текстуры: облака, туман, зерно
   * ======================================================================== */

  _makeCloudTexture(seed) {
    const { w, h } = this;
    const portrait = this.layout.portrait;
    const cw = portrait ? 460 : 760;
    const ch = Math.min(900, Math.round(cw * h / w));
    const cv = document.createElement('canvas');
    cv.width = cw;
    cv.height = ch;
    const c = cv.getContext('2d');
    const img = c.createImageData(cw, ch);
    const d = img.data;
    const asp = w / h;
    const S = portrait ? 3.1 : 2.55;
    for (let y = 0; y < ch; y++) {
      const v = y / ch;
      for (let x = 0; x < cw; x++) {
        const u = x / cw;
        const sx = u * asp * S;
        const sy = v * S;
        const wx = fbm(sx * 0.6 + 3.7, sy * 0.6 + 1.3, seed + 11, 3) - 0.5;
        const wy = fbm(sx * 0.6 + 9.1, sy * 0.6 + 7.7, seed + 17, 3) - 0.5;
        let n = fbm(sx + wx * 1.35, sy * 1.12 + wy * 1.35, seed, 5);
        // прорехи у горизонта, тяжелее к верху и в середине
        let a = smoother(0.49, 0.78, n + 0.03);
        a *= 1 - 0.72 * smoother(0.50, 0.66, v);
        a *= 0.55 + 0.45 * smoother(0.02, 0.25, v);
        const k = clamp(0.12 + 0.95 * n, 0, 1);
        const shade = 0.55 + 0.45 * smoother(0.12, 0.55, v);
        const r = lerp(14, 62, k) * shade + 4;
        const g = lerp(26, 76, k) * shade + 8;
        const b = lerp(31, 79, k) * shade + 10;
        const i = (y * cw + x) * 4;
        d[i] = r;
        d[i + 1] = g;
        d[i + 2] = b;
        d[i + 3] = a * 235;
      }
    }
    c.putImageData(img, 0, 0);
    return cv;
  }

  _makeWispTexture(seed) {
    const { w, h } = this;
    const portrait = this.layout.portrait;
    const cw = portrait ? 360 : 640;
    const ch = Math.min(760, Math.round(cw * h / w));
    const cv = document.createElement('canvas');
    cv.width = cw;
    cv.height = ch;
    const c = cv.getContext('2d');
    const img = c.createImageData(cw, ch);
    const d = img.data;
    const asp = w / h;
    const S = portrait ? 3.6 : 3.0;
    for (let y = 0; y < ch; y++) {
      const v = y / ch;
      for (let x = 0; x < cw; x++) {
        const u = x / cw;
        const sx = u * asp * S;
        const sy = v * S;
        const wx = fbm(sx * 0.8 + 1.7, sy * 0.8 + 4.3, seed + 7, 3) - 0.5;
        const wy = fbm(sx * 0.8 + 6.4, sy * 0.8 + 2.9, seed + 19, 3) - 0.5;
        const n = fbm(sx * 1.15 + wx * 1.8 + 8.2, sy * 1.5 + wy * 1.4, seed, 4);
        let a = smoother(0.55, 0.86, n);
        a *= 1 - 0.35 * smoother(0.48, 0.66, v);
        a *= smoother(0.0, 0.12, v);
        const i = (y * cw + x) * 4;
        d[i] = 168;
        d[i + 1] = 196;
        d[i + 2] = 192;
        d[i + 3] = a * 150;
      }
    }
    c.putImageData(img, 0, 0);
    return cv;
  }

  _makeFogTexture(seed, r, g, b, strength) {
    const cw = 512;
    const ch = 128;
    const cv = document.createElement('canvas');
    cv.width = cw;
    cv.height = ch;
    const c = cv.getContext('2d');
    const img = c.createImageData(cw, ch);
    const d = img.data;
    for (let y = 0; y < ch; y++) {
      const v = y / ch;
      const env = Math.pow(Math.sin(Math.PI * clamp(v, 0, 1)), 1.4);
      for (let x = 0; x < cw; x++) {
        const u = x / cw;
        const n = fbm(u * 3.2 + 1.3, v * 2.4 + 4.1, seed, 4);
        let a = smoother(0.38, 0.82, n) * env;
        a *= smoother(0.0, 0.12, u) * smoother(1.0, 0.88, u);
        const i = (y * cw + x) * 4;
        d[i] = r;
        d[i + 1] = g;
        d[i + 2] = b;
        d[i + 3] = a * 210 * strength;
      }
    }
    c.putImageData(img, 0, 0);
    return cv;
  }

  _makeGrainTexture() {
    const s = 128;
    const cv = document.createElement('canvas');
    cv.width = s;
    cv.height = s;
    const c = cv.getContext('2d');
    const img = c.createImageData(s, s);
    const d = img.data;
    const rnd = mulberry32(0x6d1e);
    for (let i = 0; i < s * s; i++) {
      const n = rnd();
      const v = n > 0.5 ? 255 : 0;
      d[i * 4] = v;
      d[i * 4 + 1] = v;
      d[i * 4 + 2] = v;
      d[i * 4 + 3] = Math.abs(n - 0.5) * 2 * 70;
    }
    c.putImageData(img, 0, 0);
    return cv;
  }

  /* ==========================================================================
   *  Молнии: заранее строим ломаные
   * ======================================================================== */

  _makeBolts() {
    const out = [];
    for (const s of this.strikes) {
      if (!s.bolt) continue;
      const rnd = mulberry32(s.seed * 7919 + 13);
      const pts = [];
      const n = 13;
      let x = s.x;
      const y0 = s.top;
      const y1 = s.bot;
      for (let i = 0; i <= n; i++) {
        const t = i / n;
        const jitter = i === 0 || i === n ? 0 : (rnd() - 0.5) * 0.028;
        pts.push([x + jitter, lerp(y0, y1, t)]);
      }
      const branches = [];
      for (let k = 0; k < s.branches; k++) {
        const idx = 2 + Math.floor(rnd() * (n - 4));
        const [bx, by] = pts[idx];
        const dir = rnd() > 0.5 ? 1 : -1;
        const len = 0.018 + rnd() * 0.034;
        const bp = [[bx, by]];
        let cxp = bx;
        let cyp = by;
        const steps = 3 + Math.floor(rnd() * 3);
        for (let j = 1; j <= steps; j++) {
          cxp += dir * len * (0.4 + rnd() * 0.45);
          cyp += len * (0.5 + rnd() * 0.35);
          bp.push([cxp, cyp]);
        }
        branches.push(bp);
      }
      out.push({ strike: s, pts, branches });
    }
    return out;
  }

  /* ==========================================================================
   *  Частицы: дождь, пепел, круги на воде (аналитические, без накопления)
   * ======================================================================== */

  _makeRain() {
    const rnd = mulberry32(0x7a1d);
    const L = this.layout;
    const portrait = L.portrait;
    const base = portrait ? 0.62 : 1;
    const counts = this.reduced ? [40, 22, 8] : [Math.round(120 * base), Math.round(64 * base), Math.round(24 * base)];
    const layers = [];
    for (let li = 0; li < 3; li++) {
      const arr = [];
      for (let i = 0; i < counts[li]; i++) {
        arr.push({
          x: rnd(),
          y: rnd(),
          len: (li === 0 ? 9 : li === 1 ? 18 : 34) + rnd() * (li === 0 ? 8 : li === 1 ? 14 : 22),
          speed: (li === 0 ? 760 : li === 1 ? 980 : 1220) + rnd() * 300,
          a: (li === 0 ? 0.10 : li === 1 ? 0.16 : 0.22) + rnd() * 0.12,
          w: li === 0 ? 0.8 : li === 1 ? 1.1 : 1.6,
        });
      }
      layers.push(arr);
    }
    return layers;
  }

  _makeAsh() {
    const rnd = mulberry32(0x3e11);
    const L = this.layout;
    const n = this.reduced ? 26 : (L.portrait ? 42 : 62);
    const arr = [];
    for (let i = 0; i < n; i++) {
      const k = rnd();
      arr.push({
        x: rnd(),
        y: rnd(),
        rise: 8 + rnd() * 22,
        drift: 4 + rnd() * 16,
        amp: 8 + rnd() * 26,
        freq: 0.25 + rnd() * 0.5,
        ph: rnd() * TAU,
        size: 0.7 + rnd() * 1.9,
        kind: k < 0.62 ? 'ash' : k < 0.86 ? 'ember' : 'spark',
        alpha: 0.25 + rnd() * 0.5,
        tw: 1 + rnd() * 3,
      });
    }
    return arr;
  }

  _makeRippleSeeds() {
    const rnd = mulberry32(0x9c2a);
    const arr = [];
    const L = this.layout;
    const n = L.portrait ? 18 : 28;
    for (let i = 0; i < n; i++) {
      arr.push({ u: rnd(), y: 0.72 + rnd() * 0.26, ph: rnd(), rate: 0.9 + rnd() * 0.9, size: 0.5 + rnd() * 0.9 });
    }
    return arr;
  }

  /* ==========================================================================
   *  Отрисовка кадра
   * ======================================================================== */

  /* ==========================================================================
   *  Статический фон: небо, земля, «Гелиос-17», вышка, ЛЭП, КПП, дорога
   * ======================================================================== */

  /* ------------------------------ небо ---------------------------------- */

  _paintSky(ctx, L) {
    const { w, h } = L;
    const portrait = L.portrait;
    const rnd = mulberry32(0x5171);

    // базовый градиент
    let g = ctx.createLinearGradient(0, 0, 0, L.horizonY + 26);
    g.addColorStop(0, '#020507');
    g.addColorStop(0.15, '#030b0f');
    g.addColorStop(0.34, '#07171d');
    g.addColorStop(0.54, '#0b2429');
    g.addColorStop(0.73, '#113135');
    g.addColorStop(0.9, '#173a38');
    g.addColorStop(1, '#1b3b34');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, L.horizonY + 34);

    // холодное затемнение слева
    g = ctx.createLinearGradient(0, 0, (portrait ? 0.9 : 0.68) * w, 0);
    g.addColorStop(0, 'rgba(1,4,6,0.86)');
    g.addColorStop(portrait ? 0.5 : 0.42, 'rgba(2,6,8,0.45)');
    g.addColorStop(1, 'rgba(2,8,10,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, (portrait ? 0.95 : 0.72) * w, L.horizonY + 34);

    // звёзды
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const starCount = portrait ? 46 : 130;
    for (let i = 0; i < starCount; i++) {
      const x = rnd() * w;
      const y = rnd() * L.horizonY * 0.72;
      const dx = Math.abs(x / w - 0.72);
      let a = (0.1 + rnd() * 0.42) * (1 - smoother(0.18, 0.42, Math.abs(dx - 0.02)));
      a *= 1 - smoother(0.6, 0.98, y / L.horizonY);
      if (a <= 0.02) continue;
      const s = 0.5 + rnd() * 1.1;
      ctx.fillStyle = css(205, 228, 226, a);
      ctx.beginPath();
      ctx.arc(x, y, s, 0, TAU);
      ctx.fill();
      if (s > 1.25) {
        ctx.fillStyle = css(190, 220, 220, a * 0.25);
        ctx.beginPath();
        ctx.arc(x, y, s * 4, 0, TAU);
        ctx.fill();
      }
    }
    ctx.restore();

    // луна: гало и диск
    const m = L.moon;
    glow(ctx, m.x, m.y, m.r * 9, [
      [0, 'rgba(196,228,226,0.28)'],
      [0.34, 'rgba(140,190,192,0.13)'],
      [0.68, 'rgba(80,140,150,0.04)'],
      [1, 'rgba(40,90,100,0)'],
    ], 1, 1, 'screen');
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const mg = ctx.createRadialGradient(m.x - m.r * 0.28, m.y - m.r * 0.32, m.r * 0.1, m.x, m.y, m.r * 1.02);
    mg.addColorStop(0, 'rgba(242,249,240,1)');
    mg.addColorStop(0.55, 'rgba(208,226,218,0.96)');
    mg.addColorStop(0.88, 'rgba(162,188,186,0.86)');
    mg.addColorStop(1, 'rgba(140,168,170,0)');
    ctx.fillStyle = mg;
    ctx.beginPath();
    ctx.arc(m.x, m.y, m.r, 0, TAU);
    ctx.fill();
    // кратеры/моря
    ctx.globalCompositeOperation = 'source-over';
    for (let i = 0; i < 9; i++) {
      const a = rnd() * TAU;
      const rr = rnd() * m.r * 0.62;
      const cx = m.x + Math.cos(a) * rr;
      const cy = m.y + Math.sin(a) * rr;
      const r2 = m.r * (0.12 + rnd() * 0.2);
      const cg = ctx.createRadialGradient(cx, cy, 0, cx, cy, r2);
      cg.addColorStop(0, `rgba(96,124,128,${0.1 + rnd() * 0.12})`);
      cg.addColorStop(1, 'rgba(96,124,128,0)');
      ctx.fillStyle = cg;
      ctx.beginPath();
      ctx.arc(cx, cy, r2, 0, TAU);
      ctx.fill();
    }
    ctx.restore();

    // тёмные облака
    if (this.cloudTex) {
      ctx.save();
      ctx.globalAlpha = 0.96;
      ctx.drawImage(this.cloudTex, 0, 0, w, h);
      ctx.restore();
    }

    // тёплое зарево «Гелиоса» в облаках
    glow(ctx, L.fac.cx - 0.015 * w, L.fac.baseY - 0.03 * h, 0.5 * w, [
      [0, 'rgba(255,158,82,0.36)'],
      [0.28, 'rgba(238,118,56,0.22)'],
      [0.58, 'rgba(160,62,36,0.10)'],
      [1, 'rgba(60,26,18,0)'],
    ], 1, 0.62, 'screen');
    glow(ctx, L.fac.cx - 0.06 * w, L.fac.baseY - 0.005 * h, 0.24 * w, [
      [0, 'rgba(255,170,94,0.34)'],
      [0.4, 'rgba(236,110,52,0.16)'],
      [1, 'rgba(120,40,24,0)'],
    ], 1, 0.7, 'screen');
    // циановое свечение столба в облаках
    glow(ctx, L.column.x, L.column.base - 0.16 * h, 0.3 * w, [
      [0, 'rgba(120,235,250,0.28)'],
      [0.42, 'rgba(66,176,200,0.12)'],
      [1, 'rgba(36,96,116,0)'],
    ], 1, 1.5, 'screen');
    // лунное гало поверх облаков
    glow(ctx, m.x, m.y, m.r * 6, [
      [0, 'rgba(190,224,222,0.2)'],
      [0.5, 'rgba(120,170,175,0.06)'],
      [1, 'rgba(60,110,120,0)'],
    ], 1, 1, 'screen');
    // облачная вуаль, прикрывающая луну
    ctx.save();
    const va = portrait ? 0.6 : 0.86;
    glow(ctx, m.x - m.r * 0.75, m.y + m.r * 0.5, m.r * 3.1, [
      [0, `rgba(10,23,27,${0.82 * va})`],
      [0.45, `rgba(13,28,32,${0.5 * va})`],
      [1, 'rgba(16,32,36,0)'],
    ], 1.9, 0.6, 'source-over');
    glow(ctx, m.x + m.r * 1.1, m.y - m.r * 0.2, m.r * 2.6, [
      [0, `rgba(12,26,30,${0.66 * va})`],
      [0.5, `rgba(14,30,34,${0.34 * va})`],
      [1, 'rgba(16,32,36,0)'],
    ], 1.6, 0.8, 'source-over');
    ctx.restore();
    // светлый блик облака на диске
    glow(ctx, m.x + m.r * 0.2, m.y + m.r * 0.7, m.r * 1.6, [
      [0, 'rgba(200,222,216,0.16)'],
      [1, 'rgba(120,160,164,0)'],
    ], 1.5, 0.5, 'screen');

    // светлые пряди облаков
    if (this.wispTex) {
      ctx.save();
      ctx.globalCompositeOperation = 'screen';
      ctx.globalAlpha = 0.42;
      ctx.drawImage(this.wispTex, 0, 0, w, h);
      ctx.restore();
    }

    // низкая облачная гряда у горизонта
    ctx.save();
    ctx.globalCompositeOperation = 'screen';
    for (let i = 0; i < 12; i++) {
      const cx = (0.06 + i * 0.08 + rnd() * 0.04) * w;
      const cy = L.horizonY - (0.02 + rnd() * 0.05) * h;
      const near = Math.exp(-Math.pow((cx - L.fac.cx) / (0.28 * w), 2));
      glow(ctx, cx, cy, (0.09 + rnd() * 0.09) * w, [
        [0, css(lerp(70, 170, near), lerp(100, 120, near), lerp(110, 80, near), 0.1 + near * 0.1)],
        [0.55, css(lerp(50, 140, near), lerp(80, 96, near), lerp(90, 64, near), 0.05 + near * 0.05)],
        [1, 'rgba(30,50,55,0)'],
      ], 1.7, 0.5, 'screen');
    }
    ctx.restore();

    // дымка над самой линией горизонта
    g = ctx.createLinearGradient(0, L.horizonY - 0.1 * h, 0, L.horizonY + 0.02 * h);
    g.addColorStop(0, 'rgba(150,120,86,0)');
    g.addColorStop(0.65, 'rgba(170,130,86,0.06)');
    g.addColorStop(1, 'rgba(26,36,32,0.18)');
    ctx.fillStyle = g;
    ctx.fillRect(0, L.horizonY - 0.1 * h, w, 0.12 * h);
  }

  /* ------------------------- дальний план / земля ------------------------ */

  _paintFarGround(ctx, L) {
    const { w, h } = L;
    const rnd = mulberry32(0x1f31);
    const N = 150;

    // дальний хребет
    const ridgePts = [];
    for (let i = 0; i <= N; i++) {
      const x = -20 + (i / N) * (w + 40);
      const n = fbm((x / w) * 3.1 + 1.7, 0.4, 91, 4);
      const n2 = vnoise((x / w) * 14 + 3.1, 1.3, 17);
      const y = L.horizonY - 0.004 * h - n * 0.04 * h - n2 * 0.007 * h;
      ridgePts.push([x, y]);
    }
    ctx.beginPath();
    ctx.moveTo(-20, h);
    for (const p of ridgePts) ctx.lineTo(p[0], p[1]);
    ctx.lineTo(w + 20, h);
    ctx.closePath();
    const g = ctx.createLinearGradient(0, L.horizonY - 0.05 * h, 0, h);
    g.addColorStop(0, '#0c1f21');
    g.addColorStop(0.08, '#0a1a1b');
    g.addColorStop(0.24, '#071314');
    g.addColorStop(0.6, '#050c0d');
    g.addColorStop(1, '#030708');
    ctx.fillStyle = g;
    ctx.fill();

    // тёмные сосны на дальнем хребте (слева и справа)
    for (const [xf, hf, seed] of [[0.018, 0.055, 101], [0.045, 0.075, 102], [0.075, 0.06, 103], [0.11, 0.085, 104], [0.145, 0.065, 105], [0.18, 0.05, 106], [0.21, 0.07, 107], [0.245, 0.055, 108], [0.28, 0.045, 109], [0.32, 0.05, 110], [0.885, 0.06, 111], [0.925, 0.07, 112], [0.965, 0.055, 113], [0.992, 0.08, 114]]) {
      const x = xf * w;
      const idx = clamp(Math.round((x / w) * N), 0, N);
      const baseY = ridgePts[idx][1] + 10;
      this._drawPine(ctx, x, baseY, hf * h, seed);
    }

    // далёкие силуэты: руины, фермы, столбы
    ctx.save();
    const farBlocks = [
      [0.245, 0.615, 0.022, 0.018], [0.272, 0.612, 0.01, 0.013], [0.312, 0.617, 0.03, 0.014],
      [0.352, 0.614, 0.012, 0.024], [0.385, 0.62, 0.02, 0.01], [0.418, 0.616, 0.008, 0.02],
      [0.452, 0.62, 0.028, 0.012], [0.475, 0.618, 0.006, 0.022],
      [0.895, 0.618, 0.03, 0.02], [0.925, 0.62, 0.018, 0.014], [0.955, 0.616, 0.024, 0.02],
      [0.985, 0.618, 0.012, 0.016],
    ];
    for (const [fx, fy, fw, fh] of farBlocks) {
      const x = fx * w;
      const y = fy * h;
      ctx.fillStyle = '#071214';
      ctx.fillRect(x, y, fw * w, fh * h);
      if (rnd() > 0.4) {
        ctx.fillStyle = 'rgba(255,190,120,0.55)';
        ctx.fillRect(x + fw * w * 0.4, y + fh * h * 0.35, 1.6, 1.4);
      }
    }
    ctx.restore();

    // дымка на горизонте (холодная + тёплая у комплекса)
    let fg = ctx.createLinearGradient(0, L.horizonY - 0.03 * h, 0, L.horizonY + 0.09 * h);
    fg.addColorStop(0, 'rgba(80,120,122,0)');
    fg.addColorStop(0.35, 'rgba(96,134,132,0.11)');
    fg.addColorStop(0.7, 'rgba(70,104,102,0.06)');
    fg.addColorStop(1, 'rgba(20,32,32,0)');
    ctx.fillStyle = fg;
    ctx.fillRect(0, L.horizonY - 0.03 * h, w, 0.13 * h);
    glow(ctx, L.fac.cx, L.horizonY + 0.012 * h, 0.32 * w, [
      [0, 'rgba(255,158,86,0.18)'],
      [0.45, 'rgba(230,110,54,0.08)'],
      [1, 'rgba(120,50,30,0)'],
    ], 1, 0.35, 'screen');

    // линия леса на хребте: мелкие зубцы
    ctx.save();
    ctx.strokeStyle = 'rgba(4,10,11,0.9)';
    ctx.lineCap = 'round';
    for (let i = 0; i < 240; i++) {
      const x = rnd() * w;
      const idx = clamp(Math.round((x / w) * N), 0, N);
      const baseY = ridgePts[idx][1] + 2;
      const hh = 3 + rnd() * 12 + (rnd() > 0.86 ? 8 : 0);
      ctx.lineWidth = 1 + rnd() * 1.4;
      ctx.beginPath();
      ctx.moveTo(x, baseY);
      ctx.lineTo(x + (rnd() - 0.5) * 3, baseY - hh);
      ctx.stroke();
    }
    ctx.restore();

    // далёкие огоньки (костры/фонари)
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 9; i++) {
      const x = (0.3 + rnd() * 0.68) * w;
      const y = L.horizonY + (0.004 + rnd() * 0.03) * h;
      const a = 0.22 + rnd() * 0.4;
      const warm = rnd() > 0.25;
      const c = warm ? [255, 188, 116] : [140, 225, 240];
      glow(ctx, x, y, 9 + rnd() * 9, [
        [0, css(c[0], c[1], c[2], a)],
        [0.4, css(c[0], c[1], c[2], a * 0.4)],
        [1, css(c[0], c[1], c[2], 0)],
      ], 1, 1, 'lighter');
      ctx.fillStyle = css(c[0], c[1], c[2], 0.85);
      ctx.beginPath();
      ctx.arc(x, y, 1.05, 0, TAU);
      ctx.fill();
    }
    ctx.restore();

    // средний план: тёмные пятна и мокрые блики
    ctx.save();
    for (let i = 0; i < 80; i++) {
      const x = rnd() * w;
      const y = L.horizonY + (0.01 + rnd() * 0.22) * h;
      const rx = (0.008 + rnd() * 0.05) * w;
      const ry = (0.002 + rnd() * 0.008) * h;
      ctx.fillStyle = rnd() > 0.5 ? 'rgba(3,8,9,0.42)' : 'rgba(40,72,72,0.10)';
      ctx.beginPath();
      ctx.ellipse(x, y, rx, ry, 0, 0, TAU);
      ctx.fill();
    }
    ctx.restore();
  }

  /* ------------------- столб аномального свечения (статика) -------------- */

  _paintColumnStatic(ctx, L) {
    const col = L.column;
    const w = L.w;
    const base = col.base;
    const top = col.top;
    const x = col.x;
    const s = L.fac.scale;
    const n = 26;
    const halfW = (y) => {
      const t = clamp((base - y) / (base - top), 0, 1);
      return lerp(0.0045 * w, 0.036 * w, Math.pow(t, 1.25));
    };
    const wob = (y, ph, amp) => {
      const t = clamp((base - y) / (base - top), 0, 1);
      return (Math.sin((base - y) * 0.028 + ph) * 0.55 + Math.sin((base - y) * 0.011 + ph * 2.1) * 0.45) * amp * (0.25 + t);
    };
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';

    const ribbon = (ph, widthMul, alphaMul, colorA, colorB) => {
      const pts = [];
      for (let i = 0; i <= n; i++) {
        const y = lerp(base, top, i / n);
        const t = i / n;
        const hw = halfW(y) * widthMul;
        const c = x + wob(y, ph, 0.016 * w);
        pts.push([c, y, hw]);
      }
      const grd = ctx.createLinearGradient(0, base, 0, top);
      grd.addColorStop(0, colorA);
      grd.addColorStop(0.2, colorB);
      grd.addColorStop(0.62, colorB.replace(/[\d.]+\)$/, '0.14)'));
      grd.addColorStop(1, 'rgba(40,120,140,0)');
      ctx.fillStyle = grd;
      ctx.beginPath();
      for (let i = 0; i < pts.length; i++) {
        const [px, py, hw2] = pts[i];
        if (i === 0) ctx.moveTo(px - hw2, py);
        else ctx.lineTo(px - hw2, py);
      }
      for (let i = pts.length - 1; i >= 0; i--) {
        const [px, py, hw2] = pts[i];
        ctx.lineTo(px + hw2, py);
      }
      ctx.closePath();
      ctx.globalAlpha = alphaMul;
      ctx.fill();
      ctx.globalAlpha = 1;
    };

    // широкое внешнее сияние
    ribbon(0.0, 2.6, 0.16, 'rgba(78,200,224,0.26)', 'rgba(70,176,202,0.18)');
    ribbon(1.2, 1.8, 0.2, 'rgba(100,220,240,0.3)', 'rgba(80,195,220,0.22)');
    // основной ствол
    ribbon(0.3, 0.9, 0.72, 'rgba(180,246,255,0.66)', 'rgba(124,230,248,0.46)');
    // светлые внутренние пряди
    ribbon(2.2, 0.4, 0.62, 'rgba(225,254,255,0.7)', 'rgba(170,246,255,0.45)');
    ribbon(3.7, 0.28, 0.5, 'rgba(210,250,255,0.55)', 'rgba(140,235,250,0.34)');
    ribbon(5.0, 0.5, 0.26, 'rgba(120,230,250,0.42)', 'rgba(100,210,235,0.24)');

    // свечение у основания столба
    glow(ctx, x, base + 4 * s, 30 * s, [
      [0, 'rgba(226,253,255,0.74)'],
      [0.16, 'rgba(150,240,252,0.52)'],
      [0.45, 'rgba(80,205,230,0.22)'],
      [1, 'rgba(40,140,170,0)'],
    ], 1.9, 1.1, 'lighter');
    glow(ctx, x, base - 0.06 * L.h, 0.085 * w, [
      [0, 'rgba(120,232,248,0.2)'],
      [0.5, 'rgba(70,180,205,0.085)'],
      [1, 'rgba(40,100,120,0)'],
    ], 1.5, 1.6, 'lighter');

    // «корона» в облаках
    glow(ctx, x, top + 0.07 * L.h, 0.13 * w, [
      [0, 'rgba(120,225,245,0.15)'],
      [0.5, 'rgba(70,170,195,0.06)'],
      [1, 'rgba(30,90,110,0)'],
    ], 1.6, 1.1, 'lighter');
    ctx.restore();
  }

  /* --------------------------- «Гелиос-17» ------------------------------- */

  _paintFacility(ctx) {
    const F = this.layout.fac;
    ctx.save();
    ctx.translate(F.cx, F.baseY);
    ctx.scale(F.scale, F.scale);
    this._paintFacilityA(ctx);
    this._paintFacilityB(ctx);
    ctx.restore();
  }

  _paintFacilityA(ctx) {
    const rnd = mulberry32(0xfa917);
    const poly = (pts, fill) => {
      ctx.beginPath();
      ctx.moveTo(pts[0][0], pts[0][1]);
      for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
      ctx.closePath();
      ctx.fillStyle = fill;
      ctx.fill();
    };
    const rim = (pts, color, width, alpha = 1) => {
      if (typeof pts[0] === 'number') pts = [[pts[0], pts[1]], [pts[2], pts[3]]];
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.strokeStyle = color;
      ctx.lineWidth = width;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.beginPath();
      ctx.moveTo(pts[0][0], pts[0][1]);
      for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
      ctx.stroke();
      ctx.restore();
    };
    const win = (x, y, ww, hh, color, a) => {
      ctx.save();
      ctx.globalAlpha = a;
      ctx.fillStyle = color;
      ctx.fillRect(x, y, ww, hh);
      ctx.restore();
    };
    const COLD = 'rgba(160,212,210,0.55)';
    const WARM = 'rgba(255,172,98,0.72)';

    // ---------- основание / бетонная плита ----------
    poly([[-244, 18], [-244, -10], [240, -10], [250, 18]], '#040b0c');
    rim([[-244, -10], [240, -10]], 'rgba(150,200,200,0.22)', 1.5);
    for (let x = -238; x < 240; x += 36) {
      ctx.fillStyle = 'rgba(255,190,120,0.045)';
      ctx.fillRect(x, -8, 2, 24);
    }

    // ---------- дальние корпуса ----------
    poly([[-226, 14], [-226, -64], [-206, -64], [-206, -76], [-166, -76], [-166, -64], [-142, -64], [-142, 14]], '#071113');
    poly([[48, 14], [48, -92], [66, -92], [66, -100], [118, -100], [118, -92], [224, -92], [224, 14]], '#081214');
    rim([[48, -92], [66, -92], [66, -100], [118, -100], [118, -92], [224, -92]], 'rgba(150,200,200,0.18)', 1.2);
    for (let i = 0; i < 9; i++) {
      win(-220 + i * 9, -70 + (i % 2) * 4, 3.4, 2.2, '#ffc27a', 0.3 + rnd() * 0.35);
    }
    for (let i = 0; i < 10; i++) {
      win(70 + i * 14, -86 + (i % 3) * 5, 2.6, 2, rnd() > 0.5 ? '#ffc27a' : '#9fe8f2', 0.2 + rnd() * 0.35);
    }
    // дальние трубы
    poly([[-220, 14], [-218, -126], [-212, -126], [-210, 14]], '#061012');
    rim([[-218, -126], [-220, 14]], 'rgba(150,200,200,0.26)', 1.2);
    win(-219, -131, 6, 5, '#ff8a6a', 0.8);
    poly([[222, 14], [223, -132], [227, -132], [228, 14]], '#061012');
    rim([[223, -132], [222, 14]], 'rgba(150,200,200,0.22)', 1.1);
    // решётчатая мачта справа
    for (let y = -20; y > -160; y -= 10) {
      const t = -y / 160;
      const hw = lerp(5, 1.5, t);
      ctx.strokeStyle = '#050d0e';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(222 - hw, y);
      ctx.lineTo(222 + hw, y - 10);
      ctx.moveTo(222 + hw, y);
      ctx.lineTo(222 - hw, y - 10);
      ctx.moveTo(222 - hw, y);
      ctx.lineTo(222 - hw, y - 10);
      ctx.moveTo(222 + hw, y);
      ctx.lineTo(222 + hw, y - 10);
      ctx.stroke();
    }
    win(220.6, -164, 3.2, 3.2, '#ff8a6a', 0.9);

    // ---------- башня охлаждения ----------
    const ctPath = () => {
      ctx.beginPath();
      ctx.moveTo(-228, 14);
      ctx.bezierCurveTo(-226, -16, -212, -46, -205, -88);
      ctx.bezierCurveTo(-202, -110, -203, -132, -208, -150);
      ctx.lineTo(-200, -153);
      ctx.lineTo(-192, -146);
      ctx.lineTo(-183, -156);
      ctx.lineTo(-174, -148);
      ctx.lineTo(-166, -154);
      ctx.lineTo(-158, -145);
      ctx.lineTo(-152, -134);
      ctx.lineTo(-148, -126);
      ctx.lineTo(-143, -144);
      ctx.lineTo(-136, -150);
      ctx.lineTo(-128, -152);
      ctx.bezierCurveTo(-124, -128, -126, -106, -128, -88);
      ctx.bezierCurveTo(-132, -48, -116, -16, -112, 14);
      ctx.closePath();
    };
    ctPath();
    const cg = linGrad(ctx, -228, 0, -112, 0, [
      [0, '#040a0b'],
      [0.42, '#081416'],
      [0.72, '#111e20'],
      [1, '#221c15'],
    ]);
    ctx.fillStyle = cg;
    ctx.fill();
    ctx.save();
    ctPath();
    ctx.clip();
    for (const bx of [-208, -192, -176, -160, -144, -128]) {
      ctx.strokeStyle = 'rgba(0,0,0,0.34)';
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.moveTo(bx - 2, -150);
      ctx.quadraticCurveTo(bx + 2, -70, bx + 2, 14);
      ctx.stroke();
      ctx.strokeStyle = 'rgba(160,205,200,0.07)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(bx + 0.5, -150);
      ctx.quadraticCurveTo(bx + 4, -70, bx + 4, 14);
      ctx.stroke();
    }
    for (const by of [-32, -68, -102, -136]) {
      ctx.strokeStyle = 'rgba(0,0,0,0.4)';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(-226, by);
      ctx.quadraticCurveTo(-170, by + 6, -114, by);
      ctx.stroke();
      ctx.strokeStyle = 'rgba(150,195,190,0.1)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(-226, by - 2);
      ctx.quadraticCurveTo(-170, by + 4, -114, by - 2);
      ctx.stroke();
    }
    glow(ctx, -118, -52, 78, [
      [0, 'rgba(255,158,84,0.30)'],
      [0.5, 'rgba(230,110,52,0.12)'],
      [1, 'rgba(120,50,30,0)'],
    ], 1, 1.5, 'lighter');
    glow(ctx, -190, -158, 74, [
      [0, 'rgba(140,200,200,0.18)'],
      [1, 'rgba(80,140,150,0)'],
    ], 1.2, 1, 'screen');
    ctx.restore();
    rim([[-112, 14], [-116, -16], [-132, -48], [-128, -88], [-126, -106], [-124, -128], [-128, -152]], WARM, 2.2, 0.55);
    rim([[-228, 14], [-226, -16], [-212, -46], [-205, -88], [-202, -110], [-203, -132], [-208, -150]], COLD, 1.8, 0.4);
    rim([[-208, -150], [-200, -153], [-192, -146], [-183, -156], [-174, -148], [-166, -154], [-158, -145], [-152, -134], [-148, -126], [-143, -144], [-136, -150], [-128, -152]], 'rgba(190,225,220,0.6)', 1.8, 0.65);
    // пар из башни
    ctx.save();
    ctx.globalCompositeOperation = 'screen';
    for (let i = 0; i < 9; i++) {
      const t = i / 8;
      glow(ctx, -168 + t * 86 + Math.sin(i * 1.7) * 6, -154 - t * 84, 26 + t * 36, [
        [0, css(lerp(178, 110, t), lerp(200, 150, t), lerp(196, 160, t), 0.15 - t * 0.08)],
        [0.55, css(lerp(140, 90, t), lerp(165, 128, t), lerp(165, 140, t), 0.07 - t * 0.035)],
        [1, 'rgba(80,120,125,0)'],
      ], 1.25, 0.82, 'screen');
    }
    ctx.restore();
    glow(ctx, -120, -190, 60, [
      [0, 'rgba(255,170,96,0.18)'],
      [1, 'rgba(255,140,70,0)'],
    ], 1.4, 0.9, 'lighter');

    // ---------- главная труба (источник столба) ----------
    const stackPath = () => {
      ctx.beginPath();
      ctx.moveTo(-79, 14);
      ctx.lineTo(-75, -60);
      ctx.lineTo(-72, -294);
      ctx.lineTo(-52, -294);
      ctx.lineTo(-49, -60);
      ctx.lineTo(-45, 14);
      ctx.closePath();
    };
    stackPath();
    const sg = linGrad(ctx, -79, 0, -45, 0, [
      [0, '#040a0b'],
      [0.45, '#0b1719'],
      [0.78, '#182224'],
      [1, '#2a2620'],
    ]);
    ctx.fillStyle = sg;
    ctx.fill();
    // пояса
    for (let y = -38; y > -284; y -= 33) {
      const t = -y / 294;
      const lx = lerp(-76, -72, t);
      const rx2 = lerp(-48, -52, t);
      ctx.strokeStyle = 'rgba(0,0,0,0.45)';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(lx, y);
      ctx.lineTo(rx2, y);
      ctx.stroke();
      ctx.strokeStyle = 'rgba(170,210,205,0.10)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(lx, y - 2.4);
      ctx.lineTo(rx2, y - 2.4);
      ctx.stroke();
    }
    // лестница
    ctx.strokeStyle = 'rgba(4,9,10,0.9)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(-65, -24);
    ctx.lineTo(-64, -286);
    ctx.moveTo(-59, -24);
    ctx.lineTo(-58, -286);
    ctx.stroke();
    for (let y = -30; y > -286; y -= 7) {
      ctx.strokeStyle = 'rgba(150,190,186,0.18)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(-65, y);
      ctx.lineTo(-59, y);
      ctx.stroke();
    }
    // площадка у верха
    poly([[-86, -257], [-40, -257], [-40, -262], [-86, -262]], '#050c0d');
    for (let x = -84; x <= -42; x += 7) {
      ctx.strokeStyle = 'rgba(6,12,13,0.95)';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(x, -262);
      ctx.lineTo(x, -274);
      ctx.stroke();
    }
    ctx.strokeStyle = 'rgba(6,12,13,0.95)';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(-86, -274);
    ctx.lineTo(-40, -274);
    ctx.stroke();
    // предупреждающие полосы у основания
    ctx.save();
    ctx.beginPath();
    ctx.rect(-78, -22, 34, 18);
    ctx.clip();
    for (let i = -4; i < 8; i++) {
      ctx.fillStyle = i % 2 ? 'rgba(255,178,90,0.5)' : 'rgba(8,12,12,0.9)';
      ctx.beginPath();
      ctx.moveTo(-82 + i * 9, -22);
      ctx.lineTo(-75 + i * 9, -22);
      ctx.lineTo(-67 + i * 9, -4);
      ctx.lineTo(-74 + i * 9, -4);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
    rim([[-79, 14], [-75, -60], [-72, -294]], COLD, 2, 0.42);
    rim([[-45, 14], [-49, -60], [-52, -294]], WARM, 2.2, 0.5);
    ctx.fillStyle = '#040a0b';
    ctx.beginPath();
    ctx.ellipse(-62, -294, 11.4, 3.2, 0, 0, TAU);
    ctx.fill();
    ctx.strokeStyle = 'rgba(180,240,246,0.6)';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.ellipse(-62, -294, 11, 2.6, 0, Math.PI * 1.02, Math.PI * 1.98);
    ctx.stroke();
    glow(ctx, -62, -296, 30, [
      [0, 'rgba(236,254,255,0.8)'],
      [0.18, 'rgba(150,240,252,0.55)'],
      [0.5, 'rgba(80,200,226,0.22)'],
      [1, 'rgba(40,140,170,0)'],
    ], 1.25, 0.95, 'lighter');

    // ---------- реакторный барабан за фасадом ----------
    const drum = () => {
      ctx.beginPath();
      ctx.moveTo(-86, -96);
      ctx.lineTo(-86, -142);
      ctx.bezierCurveTo(-86, -166, -68, -178, -42, -178);
      ctx.bezierCurveTo(-16, -178, 2, -166, 2, -142);
      ctx.lineTo(2, -96);
      ctx.closePath();
    };
    drum();
    const dg = linGrad(ctx, -86, 0, 2, 0, [
      [0, '#050c0d'],
      [0.4, '#0a1719'],
      [0.72, '#172325'],
      [1, '#2b2a24'],
    ]);
    ctx.fillStyle = dg;
    ctx.fill();
    ctx.save();
    drum();
    ctx.clip();
    for (let x = -80; x < 2; x += 11) {
      ctx.strokeStyle = 'rgba(0,0,0,0.38)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(x, -176);
      ctx.lineTo(x, -96);
      ctx.stroke();
    }
    for (const y of [-116, -138, -158]) {
      ctx.strokeStyle = 'rgba(0,0,0,0.4)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(-86, y);
      ctx.lineTo(2, y);
      ctx.stroke();
      ctx.strokeStyle = 'rgba(150,195,190,0.09)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(-86, y - 1.6);
      ctx.lineTo(2, y - 1.6);
      ctx.stroke();
    }
    glow(ctx, 4, -120, 60, [
      [0, 'rgba(255,170,96,0.22)'],
      [1, 'rgba(255,140,70,0)'],
    ], 0.9, 1.2, 'lighter');
    ctx.restore();
    rim([[-86, -96], [-86, -142], [-84, -152], [-76, -164], [-62, -173], [-42, -178]], COLD, 2, 0.42);
    rim([[2, -96], [2, -142], [0, -152], [-8, -164], [-22, -173], [-42, -178]], WARM, 2, 0.5);
    for (let i = 0; i < 5; i++) win(-78 + i * 13, -150, 6, 3.2, '#04090a', 0.9);
    ctx.fillStyle = '#0a1112';
    ctx.fillRect(-46, -186, 8, 10);
    win(-44, -185, 4, 4, '#ff8a6a', 0.9);

    this._paintFacade(ctx, rnd, poly, rim, win, COLD, WARM);
  }

  _paintFacade(ctx, rnd, poly, rim, win, COLD, WARM) {
    const CX = -42;
    const CY = -70;

    // ---------- главный корпус с ядром ----------
    const facade = () => {
      ctx.beginPath();
      ctx.moveTo(-134, 14);
      ctx.lineTo(-134, -112);
      ctx.lineTo(-126, -112);
      ctx.lineTo(-126, -130);
      ctx.lineTo(40, -130);
      ctx.lineTo(40, -112);
      ctx.lineTo(46, -112);
      ctx.lineTo(46, 14);
      ctx.closePath();
    };
    facade();
    const fg2 = linGrad(ctx, 0, -132, 0, 14, [
      [0, '#0c191b'],
      [0.42, '#091416'],
      [1, '#050c0d'],
    ]);
    ctx.fillStyle = fg2;
    ctx.fill();
    // вертикальные пилоны
    for (const [px, pw] of [[-128, 8], [-108, 7], [6, 8], [28, 8]]) {
      ctx.fillStyle = 'rgba(3,8,9,0.72)';
      ctx.fillRect(px, -128, pw, 142);
      ctx.fillStyle = 'rgba(160,205,200,0.08)';
      ctx.fillRect(px, -128, 1.5, 142);
    }
    // пояса
    for (const y of [-112, -36]) {
      ctx.fillStyle = 'rgba(0,0,0,0.34)';
      ctx.fillRect(-134, y, 180, 3);
      ctx.fillStyle = 'rgba(160,205,200,0.09)';
      ctx.fillRect(-134, y - 1.4, 180, 1);
    }
    // окна слева от ядра
    for (let r = 0; r < 4; r++) {
      for (let c = 0; c < 2; c++) {
        const lit = rnd() > 0.45;
        win(-124 + c * 11, -104 + r * 10, 6, 4, lit ? '#ffc27a' : '#0b1415', lit ? 0.5 + rnd() * 0.35 : 0.7);
      }
    }
    // трубы справа от ядра
    for (const [px, pw] of [[12, 5], [19, 3.4], [25, 5], [33, 3]]) {
      ctx.fillStyle = '#0a1517';
      ctx.fillRect(px, -126, pw, 140);
      ctx.fillStyle = 'rgba(190,210,200,0.14)';
      ctx.fillRect(px, -126, 1.2, 140);
      ctx.fillStyle = 'rgba(0,0,0,0.5)';
      ctx.fillRect(px + pw - 1, -126, 1.2, 140);
    }
    for (let y = -100; y < 0; y += 26) {
      ctx.fillStyle = 'rgba(4,9,10,0.9)';
      ctx.fillRect(10, y, 29, 3);
    }
    for (let i = 0; i < 6; i++) {
      ctx.fillStyle = 'rgba(2,6,7,0.85)';
      ctx.fillRect(-124 + i * 7, -58, 4, 5);
    }
    // ---- кольцо ядра ----
    ctx.beginPath();
    ctx.arc(CX, CY, 53, 0, TAU);
    const ringG = ctx.createRadialGradient(CX - 12, CY - 16, 20, CX, CY, 54);
    ringG.addColorStop(0, '#39423f');
    ringG.addColorStop(0.5, '#222b2b');
    ringG.addColorStop(0.82, '#121a1b');
    ringG.addColorStop(1, '#070c0d');
    ctx.fillStyle = ringG;
    ctx.fill();
    // швы кольца
    ctx.save();
    ctx.strokeStyle = 'rgba(0,0,0,0.6)';
    ctx.lineWidth = 1.6;
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * TAU + 0.14;
      ctx.beginPath();
      ctx.moveTo(CX + Math.cos(a) * 39, CY + Math.sin(a) * 39);
      ctx.lineTo(CX + Math.cos(a) * 52, CY + Math.sin(a) * 52);
      ctx.stroke();
    }
    ctx.restore();
    // болты
    for (let i = 0; i < 18; i++) {
      const a = (i / 18) * TAU + 0.1;
      const bx = CX + Math.cos(a) * 45.5;
      const by = CY + Math.sin(a) * 45.5;
      ctx.fillStyle = '#0b1112';
      ctx.beginPath();
      ctx.arc(bx, by, 2.2, 0, TAU);
      ctx.fill();
      ctx.fillStyle = 'rgba(200,220,205,0.35)';
      ctx.beginPath();
      ctx.arc(bx - 0.5, by - 0.6, 1.1, 0, TAU);
      ctx.fill();
    }
    // ободы кольца
    ctx.save();
    ctx.strokeStyle = 'rgba(180,220,214,0.62)';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.arc(CX, CY, 52, Math.PI * 1.04, Math.PI * 1.72);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(255,176,100,0.8)';
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.arc(CX, CY, 52, -0.28, 0.72);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(255,150,84,0.35)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(CX, CY, 39.5, 0.15, 1.55);
    ctx.stroke();
    ctx.restore();
    // внутренний тёмный обод
    ctx.beginPath();
    ctx.arc(CX, CY, 37.5, 0, TAU);
    ctx.fillStyle = '#040809';
    ctx.fill();

    // ---- тлеющее ядро ----
    ctx.save();
    ctx.beginPath();
    ctx.arc(CX, CY, 36, 0, TAU);
    ctx.clip();
    ctx.fillStyle = '#0a0605';
    ctx.fillRect(CX - 40, CY - 40, 80, 80);
    glow(ctx, CX, CY, 48, [
      [0, 'rgba(255,250,232,1)'],
      [0.12, 'rgba(255,228,164,1)'],
      [0.28, 'rgba(255,172,84,0.96)'],
      [0.5, 'rgba(238,96,46,0.88)'],
      [0.74, 'rgba(122,34,16,0.6)'],
      [1, 'rgba(8,3,2,0)'],
    ], 1, 1, 'lighter');
    glow(ctx, CX - 5, CY - 7, 16, [
      [0, 'rgba(255,253,238,1)'],
      [0.4, 'rgba(255,226,164,0.92)'],
      [1, 'rgba(255,170,80,0)'],
    ], 1, 1, 'lighter');
    // тёмные лопасти/обломки, перекрывающие ядро
    const blades = [
      { a: -0.18, w: 0.22, len: 39, r0: 3 },
      { a: 0.62, w: 0.24, len: 37, r0: 5 },
      { a: 1.36, w: 0.2, len: 38, r0: 4 },
      { a: 2.18, w: 0.26, len: 36, r0: 5 },
      { a: 2.95, w: 0.2, len: 39, r0: 3 },
      { a: 3.72, w: 0.23, len: 36, r0: 5 },
      { a: 4.5, w: 0.21, len: 38, r0: 4 },
      { a: 5.24, w: 0.24, len: 37, r0: 5 },
    ];
    for (const b of blades) {
      ctx.save();
      ctx.translate(CX, CY);
      ctx.rotate(b.a);
      ctx.beginPath();
      ctx.moveTo(b.r0, -3.4);
      ctx.lineTo(b.len, -b.w * 34);
      ctx.lineTo(b.len + 3, 0);
      ctx.lineTo(b.len, b.w * 34);
      ctx.lineTo(b.r0, 3.4);
      ctx.closePath();
      ctx.fillStyle = 'rgba(5,8,8,0.86)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,164,82,0.32)';
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      ctx.moveTo(b.r0, -3.4);
      ctx.lineTo(b.len, -b.w * 34);
      ctx.stroke();
      ctx.restore();
    }
    // рваные края и трещины
    ctx.strokeStyle = 'rgba(255,222,166,0.55)';
    ctx.lineWidth = 1.2;
    for (let i = 0; i < 7; i++) {
      const a = rnd() * TAU;
      const r1 = 20 + rnd() * 12;
      const r2 = 34 + rnd() * 5;
      ctx.beginPath();
      ctx.moveTo(CX + Math.cos(a) * r1, CY + Math.sin(a) * r1);
      ctx.lineTo(CX + Math.cos(a + 0.12) * r2, CY + Math.sin(a + 0.12) * r2);
      ctx.stroke();
    }
    // мелкие угольки
    for (let i = 0; i < 26; i++) {
      const a = rnd() * TAU;
      const r = rnd() * 32;
      ctx.fillStyle = css(255, 210 - rnd() * 70, 140 - rnd() * 60, 0.5 + rnd() * 0.5);
      ctx.beginPath();
      ctx.arc(CX + Math.cos(a) * r, CY + Math.sin(a) * r, 0.6 + rnd() * 1.3, 0, TAU);
      ctx.fill();
    }
    // тёмная кромка сверху
    ctx.strokeStyle = 'rgba(2,5,6,0.85)';
    ctx.lineWidth = 7;
    ctx.beginPath();
    ctx.arc(CX, CY, 35, Math.PI * 1.08, Math.PI * 1.9);
    ctx.stroke();
    ctx.restore();

    // блик и дымка у ядра
    glow(ctx, CX, CY, 88, [
      [0, 'rgba(255,186,110,0.5)'],
      [0.3, 'rgba(250,132,66,0.28)'],
      [0.62, 'rgba(190,74,38,0.1)'],
      [1, 'rgba(80,28,18,0)'],
    ], 1.15, 0.95, 'lighter');
    // дымок над ядром
    ctx.save();
    ctx.globalCompositeOperation = 'screen';
    for (let i = 0; i < 5; i++) {
      const t = i / 4;
      glow(ctx, CX - 12 + t * 46, CY - 44 - t * 70, 16 + t * 26, [
        [0, css(lerp(190, 70, t), lerp(120, 80, t), lerp(80, 80, t), 0.13 - t * 0.06)],
        [1, 'rgba(40,40,40,0)'],
      ], 1, 1.2, 'screen');
    }
    ctx.restore();
    // кромка фасада
    rim([[-134, 14], [-134, -112], [-126, -112], [-126, -130], [40, -130]], COLD, 2, 0.36);
    rim([[46, 14], [46, -112], [40, -112], [40, -130]], WARM, 2, 0.42);
    // трещины и потёки на бетоне
    ctx.strokeStyle = 'rgba(0,0,0,0.5)';
    ctx.lineWidth = 1.4;
    for (const [x0, y0, x1, y1] of [[-132, -96, -126, -88], [-124, -70, -118, -62], [22, -100, 28, -88], [-4, -34, 2, -22]]) {
      ctx.beginPath();
      ctx.moveTo(x0, y0);
      ctx.lineTo(x1, y1);
      ctx.stroke();
    }
  }

  _paintFacilityB(ctx) {
    const rnd = mulberry32(0xb1a17);
    const poly = (pts, fill) => {
      ctx.beginPath();
      ctx.moveTo(pts[0][0], pts[0][1]);
      for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
      ctx.closePath();
      ctx.fillStyle = fill;
      ctx.fill();
    };
    const rim = (pts, color, width, alpha = 1) => {
      if (typeof pts[0] === 'number') pts = [[pts[0], pts[1]], [pts[2], pts[3]]];
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.strokeStyle = color;
      ctx.lineWidth = width;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.beginPath();
      ctx.moveTo(pts[0][0], pts[0][1]);
      for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
      ctx.stroke();
      ctx.restore();
    };
    const win = (x, y, ww, hh, color, a) => {
      ctx.save();
      ctx.globalAlpha = a;
      ctx.fillStyle = color;
      ctx.fillRect(x, y, ww, hh);
      ctx.restore();
    };
    const COLD = 'rgba(160,212,210,0.55)';
    const WARM = 'rgba(255,172,98,0.72)';

    // ---------- административная башня ----------
    poly([[98, 14], [98, -188], [102, -188], [102, -196], [132, -196], [132, -188], [136, -188], [136, 14]], '#071214');
    for (let r = 0; r < 12; r++) {
      for (let c = 0; c < 3; c++) {
        const lit = rnd() > 0.56;
        const warm = rnd() > 0.2;
        const x = 105 + c * 9.5;
        const y = -180 + r * 11.5;
        if (lit) {
          win(x, y, 6, 4.2, warm ? '#ffc47c' : '#a8e9f0', 0.35 + rnd() * 0.5);
          if (rnd() > 0.72) {
            glow(ctx, x + 3, y + 2, 9, [
              [0, warm ? 'rgba(255,180,100,0.35)' : 'rgba(150,230,240,0.3)'],
              [1, 'rgba(255,150,80,0)'],
            ], 1, 1, 'lighter');
          }
        } else {
          win(x, y, 6, 4.2, '#0a1415', 0.8);
        }
      }
    }
    // антенна и тарелка на башне
    rim([[118, -196], [118, -228]], '#050c0d', 3, 1);
    rim([[110, -196], [108, -218]], '#050c0d', 2, 1);
    ctx.save();
    ctx.translate(102, -170);
    ctx.rotate(-0.5);
    ctx.fillStyle = '#0a1517';
    ctx.beginPath();
    ctx.ellipse(0, 0, 11, 15, 0, 0, TAU);
    ctx.fill();
    ctx.strokeStyle = 'rgba(190,215,205,0.36)';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.ellipse(0, 0, 11, 15, 0, Math.PI * 1.1, Math.PI * 1.9);
    ctx.stroke();
    ctx.restore();
    rim([[98, 14], [98, -188], [102, -188], [102, -196]], WARM, 2, 0.4);
    win(116, -232, 4, 4, '#ff8a6a', 0.95);

    // ---------- силосы ----------
    for (const [sx, sw, sh] of [[198, 15, -102], [212, 13, -88]]) {
      ctx.fillStyle = '#081314';
      ctx.beginPath();
      ctx.moveTo(sx, 14);
      ctx.lineTo(sx, sh + 6);
      ctx.quadraticCurveTo(sx + sw * 0.5, sh - 8, sx + sw, sh + 6);
      ctx.lineTo(sx + sw, 14);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = linGrad(ctx, sx, 0, sx + sw, 0, [
        [0, 'rgba(255,160,86,0.22)'],
        [0.3, 'rgba(20,32,34,0)'],
        [0.72, 'rgba(0,0,0,0.3)'],
        [1, 'rgba(160,200,196,0.16)'],
      ]);
      ctx.fillRect(sx, sh - 8, sw, 22);
      for (let y = sh + 16; y < 6; y += 18) {
        ctx.strokeStyle = 'rgba(0,0,0,0.45)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(sx, y);
        ctx.lineTo(sx + sw, y);
        ctx.stroke();
      }
      rim([[sx, 14], [sx, sh + 6]], WARM, 1.6, 0.36);
    }

    // ---------- правый цех с пилообразной крышей ----------
    const hallPath = () => {
      ctx.beginPath();
      ctx.moveTo(42, 14);
      ctx.lineTo(42, -84);
      ctx.lineTo(50, -84);
      for (let k = 0; k < 3; k++) {
        const x0 = 50 + k * 38;
        ctx.lineTo(x0 + 22, -102);
        ctx.lineTo(x0 + 38, -84);
      }
      ctx.lineTo(218, -84);
      ctx.lineTo(218, 14);
      ctx.closePath();
    };
    hallPath();
    ctx.fillStyle = linGrad(ctx, 0, -104, 0, 14, [
      [0, '#0d1b1d'],
      [0.35, '#0a1517'],
      [0.72, '#071011'],
      [1, '#040a0b'],
    ]);
    ctx.fill();
    ctx.save();
    hallPath();
    ctx.clip();
    for (let x = 44; x < 218; x += 6) {
      ctx.fillStyle = (x | 0) % 12 === 0 ? 'rgba(0,0,0,0.28)' : 'rgba(150,190,186,0.045)';
      ctx.fillRect(x, -84, 2.4, 100);
    }
    glow(ctx, 162, -16, 50, [
      [0, 'rgba(255,196,120,0.42)'],
      [0.4, 'rgba(255,160,86,0.2)'],
      [1, 'rgba(180,90,44,0)'],
    ], 1.1, 0.9, 'lighter');
    for (let i = 0; i < 14; i++) {
      const x = 60 + rnd() * 150;
      const y = -80 + rnd() * 18;
      ctx.strokeStyle = 'rgba(120,68,38,0.14)';
      ctx.lineWidth = 1 + rnd() * 2;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + (rnd() - 0.5) * 3, y + 16 + rnd() * 28);
      ctx.stroke();
    }
    ctx.restore();
    // окна цеха
    for (let i = 0; i < 7; i++) {
      const x = 58 + i * 19;
      const lit = rnd() > 0.42;
      win(x, -58, 12, 6, lit ? '#ffc47c' : '#0a1415', lit ? 0.35 + rnd() * 0.45 : 0.75);
      win(x + 0.5, -57.5, 11, 1.2, 'rgba(0,0,0,0.25)', 0.8);
    }
    // ворота
    ctx.fillStyle = '#050a0b';
    ctx.fillRect(150, -34, 26, 44);
    const dg2 = ctx.createLinearGradient(0, -34, 0, 10);
    dg2.addColorStop(0, 'rgba(255,180,100,0.34)');
    dg2.addColorStop(0.6, 'rgba(255,150,80,0.2)');
    dg2.addColorStop(1, 'rgba(60,24,14,0.05)');
    ctx.fillStyle = dg2;
    ctx.fillRect(151.5, -32, 23, 40);
    ctx.fillStyle = 'rgba(5,9,10,0.9)';
    ctx.fillRect(165, -22, 5, 16);
    ctx.beginPath();
    ctx.arc(167.5, -25, 3.2, 0, TAU);
    ctx.fill();
    // труба вдоль цеха
    ctx.fillStyle = '#060e0f';
    ctx.fillRect(42, -74, 176, 4);
    ctx.fillStyle = 'rgba(170,205,198,0.14)';
    ctx.fillRect(42, -74.5, 176, 1);
    for (let x = 54; x < 218; x += 28) {
      ctx.fillStyle = 'rgba(4,9,10,0.9)';
      ctx.fillRect(x, -78, 3, 10);
    }
    rim([[42, 14], [42, -84], [50, -84], [72, -102], [88, -84], [110, -102], [126, -84], [148, -102], [164, -84], [218, -84]], COLD, 2, 0.4);
    rim([[42, 14], [42, -84], [50, -84], [72, -102]], WARM, 2.2, 0.48);
    rim([[218, -84], [218, 14]], 'rgba(160,205,200,0.24)', 1.6, 0.6);

    // ---------- кран-балка ----------
    ctx.strokeStyle = '#040a0b';
    ctx.lineWidth = 4.2;
    ctx.beginPath();
    ctx.moveTo(170, 14);
    ctx.lineTo(170, -204);
    ctx.moveTo(182, 14);
    ctx.lineTo(182, -204);
    ctx.stroke();
    for (let y = 0; y > -200; y -= 18) {
      ctx.strokeStyle = 'rgba(5,11,12,0.96)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(170, y);
      ctx.lineTo(182, y - 18);
      ctx.moveTo(182, y);
      ctx.lineTo(170, y - 18);
      ctx.moveTo(170, y);
      ctx.lineTo(182, y);
      ctx.stroke();
    }
    ctx.strokeStyle = '#040a0b';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(124, -204);
    ctx.lineTo(238, -204);
    ctx.moveTo(128, -190);
    ctx.lineTo(236, -190);
    ctx.stroke();
    for (let x = 130; x < 236; x += 12) {
      ctx.strokeStyle = 'rgba(5,11,12,0.96)';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.moveTo(x, -204);
      ctx.lineTo(x + 12, -190);
      ctx.moveTo(x + 12, -204);
      ctx.lineTo(x, -190);
      ctx.stroke();
    }
    ctx.strokeStyle = 'rgba(5,11,12,0.96)';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.moveTo(176, -206);
    ctx.lineTo(128, -204);
    ctx.moveTo(176, -206);
    ctx.lineTo(238, -204);
    ctx.stroke();
    poly([[118, -202], [118, -184], [140, -184], [140, -200]], '#050c0d');
    poly([[166, -198], [166, -176], [188, -176], [188, -196]], '#050c0d');
    win(170, -192, 9, 7, '#ffc47c', 0.6);
    ctx.strokeStyle = 'rgba(5,10,11,0.95)';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(212, -190);
    ctx.lineTo(212, -134);
    ctx.stroke();
    ctx.fillStyle = '#050c0d';
    ctx.fillRect(207, -134, 10, 8);
    ctx.strokeStyle = '#050c0d';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.arc(212, -124, 5, 0.2, Math.PI * 1.3);
    ctx.stroke();
    rim([[170, 14], [170, -204]], COLD, 1.8, 0.34);
    rim([[182, 14], [182, -204]], WARM, 2, 0.36);
    rim([[124, -204], [238, -204]], COLD, 2, 0.42);
    rim([[128, -190], [236, -190]], WARM, 1.6, 0.35);
    win(235, -208, 4, 4, '#ff8a6a', 0.95);

    // ---------- прожекторы и мелочь у основания ----------
    for (const [lx, lh] of [[-214, 40], [-146, 52], [62, 56], [150, 48]]) {
      ctx.strokeStyle = '#040a0b';
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.moveTo(lx, 12);
      ctx.lineTo(lx, -lh);
      ctx.stroke();
      ctx.fillStyle = '#050c0d';
      ctx.fillRect(lx - 4, -lh - 4, 9, 5);
      glow(ctx, lx, -lh, 22, [
        [0, 'rgba(255,214,150,0.55)'],
        [0.35, 'rgba(255,170,96,0.22)'],
        [1, 'rgba(255,140,70,0)'],
      ], 0.8, 1.2, 'lighter');
      win(lx - 1.5, -lh - 2, 4, 2.2, '#fff0cc', 0.95);
    }
    for (const [bx, bw, bh] of [[-120, 18, 14], [-100, 10, 10], [88, 12, 12], [140, 14, 9]]) {
      ctx.fillStyle = '#050c0d';
      ctx.fillRect(bx, 14 - bh, bw, bh);
      rim([[bx, 14 - bh], [bx + bw, 14 - bh]], 'rgba(160,205,200,0.2)', 1.2, 0.8);
    }
    ctx.strokeStyle = 'rgba(4,9,10,0.8)';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(-142, 8);
    ctx.quadraticCurveTo(-110, -6, -84, 2);
    ctx.moveTo(48, 6);
    ctx.quadraticCurveTo(80, -8, 100, 0);
    ctx.stroke();
  }

  /* ------------------------- радиовышка «Эхо» ---------------------------- */

  _paintRadioTower(ctx, L) {
    const R = L.radio;
    ctx.save();
    ctx.translate(R.x, R.baseY);
    ctx.scale(R.scale, R.scale);
    const rnd = mulberry32(0x4e40);
    const COLD = 'rgba(165,215,212,0.6)';
    const WARM = 'rgba(255,176,102,0.66)';

    // холм под вышкой
    ctx.fillStyle = '#050c0d';
    ctx.beginPath();
    ctx.moveTo(-132, 18);
    ctx.bezierCurveTo(-92, 2, -54, -8, -8, -8);
    ctx.bezierCurveTo(40, -8, 86, 2, 138, 18);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = 'rgba(140,190,188,0.12)';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(-120, 12);
    ctx.bezierCurveTo(-80, -2, -40, -10, 0, -10);
    ctx.stroke();

    // растяжки
    ctx.save();
    ctx.strokeStyle = 'rgba(4,9,10,0.85)';
    ctx.lineWidth = 1.15;
    ctx.beginPath();
    ctx.moveTo(-11, -300);
    ctx.lineTo(-92, 14);
    ctx.moveTo(11, -300);
    ctx.lineTo(94, 12);
    ctx.moveTo(-7, -190);
    ctx.lineTo(-64, 12);
    ctx.moveTo(7, -190);
    ctx.lineTo(66, 10);
    ctx.stroke();
    ctx.restore();

    // ноги решётчатой мачты
    const legX = (y) => {
      const t = clamp(-y / 330, 0, 1);
      return lerp(27, 5, Math.pow(t, 0.92));
    };
    ctx.save();
    ctx.strokeStyle = '#040a0b';
    ctx.lineCap = 'round';
    ctx.lineWidth = 4.2;
    ctx.beginPath();
    ctx.moveTo(-27, 0);
    ctx.lineTo(-5, -330);
    ctx.moveTo(27, 0);
    ctx.lineTo(5, -330);
    ctx.stroke();
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.moveTo(-5, -330);
    ctx.lineTo(-2.6, -362);
    ctx.moveTo(5, -330);
    ctx.lineTo(2.6, -362);
    ctx.stroke();
    // решётка
    for (let y = -12; y > -330; y -= 17) {
      const hw0 = legX(y);
      const hw1 = legX(y - 17);
      ctx.strokeStyle = 'rgba(5,11,12,0.95)';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(-hw0, y);
      ctx.lineTo(hw1, y - 17);
      ctx.moveTo(hw0, y);
      ctx.lineTo(-hw1, y - 17);
      ctx.moveTo(-hw0, y);
      ctx.lineTo(hw0, y);
      ctx.stroke();
    }
    ctx.restore();

    // траверсы
    const arms = [
      { y: -232, hw: 46 },
      { y: -286, hw: 34 },
      { y: -330, hw: 22 },
    ];
    for (const a of arms) {
      const lw = legX(a.y);
      ctx.save();
      ctx.strokeStyle = '#040a0b';
      ctx.lineCap = 'round';
      ctx.lineWidth = 3.2;
      ctx.beginPath();
      ctx.moveTo(-a.hw, a.y);
      ctx.lineTo(a.hw, a.y);
      ctx.stroke();
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(-a.hw + 3, a.y);
      ctx.lineTo(-lw, a.y + 14);
      ctx.moveTo(a.hw - 3, a.y);
      ctx.lineTo(lw, a.y + 14);
      ctx.stroke();
      // изоляторы
      for (const sx of [-1, 1]) {
        ctx.fillStyle = '#0a1415';
        ctx.beginPath();
        ctx.ellipse(sx * (a.hw - 3), a.y + 6, 3, 5, 0, 0, TAU);
        ctx.fill();
        ctx.strokeStyle = 'rgba(170,210,205,0.35)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.arc(sx * (a.hw - 3), a.y + 6, 3, Math.PI * 1.1, Math.PI * 1.9);
        ctx.stroke();
      }
      ctx.restore();
    }

    // антенны, тарелки, аппаратура
    ctx.save();
    // тарелка слева
    ctx.translate(-34, -250);
    ctx.rotate(-0.55);
    ctx.fillStyle = '#081314';
    ctx.beginPath();
    ctx.ellipse(0, 0, 16, 20, 0, 0, TAU);
    ctx.fill();
    ctx.strokeStyle = 'rgba(180,215,208,0.4)';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.ellipse(0, 0, 16, 20, 0, Math.PI * 1.08, Math.PI * 1.9);
    ctx.stroke();
    ctx.strokeStyle = '#081314';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(4, 2);
    ctx.lineTo(14, 8);
    ctx.stroke();
    ctx.restore();
    ctx.save();
    // барабан справа
    ctx.translate(28, -268);
    ctx.rotate(0.35);
    ctx.fillStyle = '#081314';
    rr(ctx, -7, -11, 14, 22, 4);
    ctx.fill();
    ctx.strokeStyle = 'rgba(170,210,205,0.3)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(-6, -10);
    ctx.lineTo(-6, 10);
    ctx.stroke();
    ctx.restore();
    // верхняя антенная панель
    ctx.fillStyle = '#060e0f';
    ctx.fillRect(-14, -350, 10, 18);
    ctx.fillRect(4, -350, 10, 18);
    ctx.strokeStyle = '#060e0f';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(0, -362);
    ctx.lineTo(0, -374);
    ctx.stroke();
    // коробка у основания
    ctx.fillStyle = '#060e0f';
    ctx.fillRect(30, -26, 22, 18);
    ctx.fillStyle = 'rgba(255,196,120,0.5)';
    ctx.fillRect(35, -22, 3, 2);
    ctx.fillStyle = 'rgba(160,220,230,0.5)';
    ctx.fillRect(41, -22, 3, 2);

    // подсветка контура
    ctx.save();
    ctx.globalAlpha = 0.4;
    ctx.strokeStyle = COLD;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(-27, 0);
    ctx.lineTo(-5, -330);
    ctx.lineTo(-2.6, -362);
    ctx.stroke();
    ctx.globalAlpha = 0.45;
    ctx.strokeStyle = WARM;
    ctx.beginPath();
    ctx.moveTo(27, 0);
    ctx.lineTo(5, -330);
    ctx.lineTo(2.6, -362);
    ctx.stroke();
    ctx.restore();

    // фонарь на мачте (корпус)
    ctx.fillStyle = '#0a1112';
    ctx.fillRect(-4, -366, 8, 8);
    ctx.beginPath();
    ctx.arc(0, -362, 2.6, 0, TAU);
    ctx.fillStyle = '#ff8a6a';
    ctx.fill();
    ctx.restore();
  }

  /* ------------------------------- ЛЭП ----------------------------------- */

  _pylonAttach(p) {
    const s = p.height / 520;
    const loc = [[-86, -402], [86, -402], [-64, -446], [64, -446], [-22, -500], [22, -500]];
    return loc.map(([x, y]) => [p.x + x * s, p.baseY + y * s]);
  }

  _paintPylons(ctx, L) {
    const R = L.radio;
    // опоры: от дальних к ближним
    for (let pi = 0; pi < L.pylons.length; pi++) {
      const p = L.pylons[pi];
      const s = p.height / 520;
      const COLD = 'rgba(150,200,200,0.42)';
      const WARM = 'rgba(255,176,100,0.46)';
      // провода рисуем после опор — см. ниже
      ctx.save();
      ctx.translate(p.x, p.baseY);
      ctx.scale(s, s);
      const legX = (y) => {
        const t = clamp(-y / 360, 0, 1);
        return lerp(46, 9, t);
      };
      // бетонные фундаменты
      ctx.fillStyle = '#040a0b';
      ctx.fillRect(-58, -10, 20, 14);
      ctx.fillRect(38, -10, 20, 14);
      // ноги
      ctx.strokeStyle = '#030809';
      ctx.lineCap = 'round';
      ctx.lineWidth = 6;
      ctx.beginPath();
      ctx.moveTo(-46, 0);
      ctx.lineTo(-9, -360);
      ctx.moveTo(46, 0);
      ctx.lineTo(9, -360);
      ctx.stroke();
      ctx.lineWidth = 3.6;
      ctx.beginPath();
      ctx.moveTo(-9, -360);
      ctx.lineTo(-4, -504);
      ctx.moveTo(9, -360);
      ctx.lineTo(4, -504);
      ctx.stroke();
      // решётка до -360
      for (let y = -40; y > -360; y -= 40) {
        const a = legX(y);
        const b = legX(y - 40);
        ctx.strokeStyle = '#030809';
        ctx.lineWidth = 2.6;
        ctx.beginPath();
        ctx.moveTo(-a, y);
        ctx.lineTo(b, y - 40);
        ctx.moveTo(a, y);
        ctx.lineTo(-b, y - 40);
        ctx.moveTo(-a, y);
        ctx.lineTo(a, y);
        ctx.stroke();
      }
      // верхняя секция
      for (let y = -360; y > -500; y -= 20) {
        ctx.strokeStyle = '#030809';
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.moveTo(-9, y);
        ctx.lineTo(9, y - 20);
        ctx.moveTo(9, y);
        ctx.lineTo(-9, y - 20);
        ctx.moveTo(-9, y);
        ctx.lineTo(9, y);
        ctx.stroke();
      }
      // траверсы
      for (const [ay, ahw] of [[-402, 88], [-446, 64], [-486, 32]]) {
        ctx.strokeStyle = '#030809';
        ctx.lineWidth = 5;
        ctx.beginPath();
        ctx.moveTo(-ahw, ay);
        ctx.lineTo(ahw, ay);
        ctx.stroke();
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(-ahw + 6, ay);
        ctx.lineTo(-9, ay + 22);
        ctx.moveTo(ahw - 6, ay);
        ctx.lineTo(9, ay + 22);
        ctx.stroke();
      }
      // изоляторы на концах траверс
      for (const [ix, iy] of [[-86, -402], [86, -402], [-64, -446], [64, -446], [-22, -500], [22, -500]]) {
        ctx.strokeStyle = '#050c0d';
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.moveTo(ix, iy);
        ctx.lineTo(ix, iy + 12);
        ctx.stroke();
        ctx.fillStyle = '#0c1718';
        ctx.beginPath();
        ctx.ellipse(ix, iy + 12, 4, 6, 0, 0, TAU);
        ctx.fill();
        ctx.fillStyle = 'rgba(190,220,214,0.3)';
        ctx.beginPath();
        ctx.arc(ix - 1, iy + 10, 1.6, 0, TAU);
        ctx.fill();
      }
      // шпиль
      ctx.strokeStyle = '#030809';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(0, -504);
      ctx.lineTo(0, -522);
      ctx.stroke();
      // контурная подсветка
      ctx.save();
      ctx.globalAlpha = 0.5;
      ctx.strokeStyle = COLD;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(-46, 0);
      ctx.lineTo(-9, -360);
      ctx.lineTo(-4, -504);
      ctx.stroke();
      ctx.globalAlpha = 0.55;
      ctx.strokeStyle = WARM;
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.moveTo(46, 0);
      ctx.lineTo(9, -360);
      ctx.lineTo(4, -504);
      ctx.stroke();
      ctx.restore();
      // маячок-корпус
      ctx.fillStyle = '#0a1112';
      ctx.fillRect(-4, -528, 8, 8);
      ctx.fillStyle = '#ff8a6a';
      ctx.beginPath();
      ctx.arc(0, -524, 3, 0, TAU);
      ctx.fill();
      // ворона на ближней опоре
      if (pi === L.pylons.length - 1) {
        ctx.save();
        ctx.translate(58, -408);
        ctx.scale(2.4, 2.4);
        ctx.fillStyle = '#020506';
        ctx.beginPath();
        ctx.ellipse(0, 0, 6, 3.6, -0.25, 0, TAU);
        ctx.fill();
        ctx.beginPath();
        ctx.arc(-5, -3.6, 2.8, 0, TAU);
        ctx.fill();
        ctx.beginPath();
        ctx.moveTo(-7.4, -4);
        ctx.lineTo(-11.5, -3.2);
        ctx.lineTo(-7.2, -2.2);
        ctx.closePath();
        ctx.fill();
        ctx.beginPath();
        ctx.moveTo(4, 0);
        ctx.lineTo(12, 3);
        ctx.lineTo(5, 2.6);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }
      ctx.restore();
    }

    // провода
    ctx.save();
    ctx.lineCap = 'round';
    const drawWire = (a, b, sag, width, alpha) => {
      const mx = (a[0] + b[0]) / 2;
      const my = (a[1] + b[1]) / 2 + sag * 1.7;
      ctx.strokeStyle = `rgba(3,7,8,${alpha})`;
      ctx.lineWidth = width;
      ctx.beginPath();
      ctx.moveTo(a[0], a[1]);
      ctx.quadraticCurveTo(mx, my, b[0], b[1]);
      ctx.stroke();
    };
    const atts = L.pylons.map((p) => this._pylonAttach(p));
    for (let i = 0; i < L.pylons.length - 1; i++) {
      const near = i === L.pylons.length - 2;
      for (let k = 0; k < 6; k++) {
        const a = atts[i][k];
        const b = atts[i + 1][k];
        const span = Math.hypot(b[0] - a[0], b[1] - a[1]);
        drawWire(a, b, span * 0.05 + 4, near ? 2 : 1.4, near ? 0.94 : 0.85);
      }
    }
    // от дальней опоры — к комплексу
    if (L.pylons.length) {
      const first = atts[0];
      const fs = L.fac.scale;
      const anchor = [L.fac.cx + 180 * fs, L.fac.baseY - 112 * fs];
      for (let k = 0; k < 6; k++) {
        const a = first[k];
        const b = [anchor[0] + (k - 2.5) * 2, anchor[1] + (k % 2) * 1.5];
        drawWire(a, b, 16 + k * 2, 1.25, 0.78);
      }
    }
    // от ближней опоры — за правый край кадра
    if (L.pylons.length) {
      const last = atts[atts.length - 1];
      for (let k = 0; k < 6; k++) {
        const a = last[k];
        const b = [L.w + 70, a[1] - 34 - k * 3];
        drawWire(a, b, 26, 2.2, 0.94);
      }
    }
    ctx.restore();
  }

  /* --------------------------- мокрый асфальт ---------------------------- */

  _paintRoad(ctx, L) {
    const { w, h } = L;
    const rnd = mulberry32(0x40ad);
    const top = L.road[0].y;
    const bot = L.road[L.road.length - 1].y;
    const N = 46;
    const edge = (y) => L.roadAt(y);

    ctx.beginPath();
    for (let i = 0; i <= N; i++) {
      const y = lerp(top, bot, i / N);
      const r = edge(y);
      if (i === 0) ctx.moveTo(r.cx - r.hw, y);
      else ctx.lineTo(r.cx - r.hw, y);
    }
    for (let i = N; i >= 0; i--) {
      const y = lerp(top, bot, i / N);
      const r = edge(y);
      ctx.lineTo(r.cx + r.hw, y);
    }
    ctx.closePath();
    let g = ctx.createLinearGradient(0, top, 0, bot);
    g.addColorStop(0, '#102022');
    g.addColorStop(0.18, '#0b181a');
    g.addColorStop(0.48, '#071213');
    g.addColorStop(0.8, '#061012');
    g.addColorStop(1, '#040b0d');
    ctx.fillStyle = g;
    ctx.fill();

    ctx.save();
    ctx.clip();

    // общий холодный блеск мокрого покрытия
    ctx.save();
    ctx.globalCompositeOperation = 'screen';
    for (const [yf, a, rx] of [[0.74, 0.09, 0.12], [0.82, 0.075, 0.16], [0.92, 0.075, 0.22], [1.0, 0.07, 0.26]]) {
      const y = yf * h;
      const r = edge(y);
      glow(ctx, r.cx, y, rx * w, [
        [0, css(120, 172, 178, a)],
        [0.5, css(70, 120, 130, a * 0.5)],
        [1, 'rgba(30,60,70,0)'],
      ], 1, 0.16, 'screen');
    }
    ctx.restore();

    // фактура асфальта
    for (let i = 0; i < 260; i++) {
      const y = top + 8 + rnd() * (bot - top - 8);
      const r = edge(y);
      const x = r.cx + (rnd() * 2 - 1) * r.hw;
      const p = clamp((y - top) / (bot - top), 0, 1);
      const sz = (0.4 + rnd() * 1.8) * (0.35 + p * 1.6);
      ctx.fillStyle = rnd() > 0.5 ? `rgba(2,6,7,${0.14 + rnd() * 0.24})` : `rgba(120,160,164,${0.03 + rnd() * 0.08})`;
      ctx.beginPath();
      ctx.ellipse(x, y, sz * 2.4, sz * 0.55, 0, 0, TAU);
      ctx.fill();
    }
    // мокрые горизонтальные полосы
    for (let i = 0; i < 90; i++) {
      const y = top + 14 + rnd() * (bot - top - 20);
      const r = edge(y);
      const p = clamp((y - top) / (bot - top), 0, 1);
      const x = r.cx + (rnd() * 2 - 1) * r.hw * 0.95;
      const len = (0.012 + rnd() * 0.06) * w * (0.4 + p);
      ctx.fillStyle = rnd() > 0.35 ? `rgba(150,190,192,${0.04 + rnd() * 0.1})` : `rgba(255,180,110,${0.03 + rnd() * 0.08})`;
      ctx.fillRect(x - len / 2, y, len, 0.8 + rnd() * 1.6 + p);
    }
    // трещины
    ctx.save();
    for (let i = 0; i < 9; i++) {
      const y0 = lerp(0.72, 1.0, rnd()) * h;
      const r0 = edge(y0);
      let x = r0.cx + (rnd() * 2 - 1) * r0.hw * 0.8;
      let y = y0;
      ctx.strokeStyle = 'rgba(2,5,6,0.55)';
      ctx.lineWidth = 0.9 + rnd() * 1.4;
      ctx.beginPath();
      ctx.moveTo(x, y);
      for (let s = 0; s < 4; s++) {
        x += (rnd() - 0.5) * 0.045 * w;
        y += 0.012 * h + rnd() * 0.018 * h;
        ctx.lineTo(x, y);
      }
      ctx.stroke();
    }
    ctx.restore();

    // разметка: осевая прерывистая
    for (let k = 0; k < 17; k++) {
      const t = k / 16;
      const y = lerp(0.735 * h, 1.03 * h, Math.pow(t, 1.38));
      const r = edge(y);
      const dl = lerp(0.008 * h, 0.032 * h, t);
      const hw = r.hw * lerp(0.045, 0.055, t);
      if (k === 5 || k === 12) continue;
      const a = 0.22 + t * 0.18;
      ctx.fillStyle = `rgba(216,200,160,${a})`;
      ctx.beginPath();
      ctx.moveTo(r.cx - hw, y - dl * 0.5);
      ctx.lineTo(r.cx + hw, y - dl * 0.5);
      ctx.lineTo(r.cx + hw * 1.18, y + dl * 0.5);
      ctx.lineTo(r.cx - hw * 1.18, y + dl * 0.5);
      ctx.closePath();
      ctx.fill();
    }
    // краевые линии
    for (const side of [-1, 1]) {
      for (let pass = 0; pass < 2; pass++) {
        ctx.strokeStyle = `rgba(200,190,160,${pass === 0 ? 0.25 : 0.1})`;
        ctx.lineWidth = pass === 0 ? 2.8 : 4.8;
        ctx.beginPath();
        let started = false;
        for (let y = 0.7 * h; y <= 1.045 * h; y += 0.006 * h) {
          const r = edge(y);
          const x = r.cx + side * r.hw * 0.84;
          if (!started) { ctx.moveTo(x, y); started = true; } else ctx.lineTo(x, y);
        }
        ctx.stroke();
      }
    }
    // лужи
    for (const p of L.puddles) {
      const pg = ctx.createRadialGradient(p.x - p.rx * 0.2, p.y - p.ry * 0.4, 0, p.x, p.y, p.rx);
      pg.addColorStop(0, 'rgba(78,112,116,0.62)');
      pg.addColorStop(0.55, 'rgba(28,48,52,0.68)');
      pg.addColorStop(1, 'rgba(8,16,18,0.3)');
      ctx.fillStyle = pg;
      ctx.beginPath();
      ctx.ellipse(p.x, p.y, p.rx, p.ry, 0, 0, TAU);
      ctx.fill();
      ctx.strokeStyle = 'rgba(180,214,214,0.24)';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.ellipse(p.x, p.y - 0.5, p.rx * 0.96, p.ry * 0.92, 0, Math.PI * 1.05, Math.PI * 1.95);
      ctx.stroke();
      ctx.strokeStyle = 'rgba(0,0,0,0.35)';
      ctx.beginPath();
      ctx.ellipse(p.x, p.y + 0.8, p.rx * 0.98, p.ry * 0.94, 0, 0.1, Math.PI * 0.92);
      ctx.stroke();
    }
    ctx.restore();

    // отбойник вдоль правой обочины
    const postYs = L.portrait ? [0.725, 0.765, 0.81, 0.86, 0.915] : [0.752, 0.79, 0.835, 0.885, 0.94, 0.995];
    const railPts = [];
    for (const yf of postYs) {
      const y = yf * h;
      const r = edge(y);
      const off = r.hw + 0.007 * w * (0.7 + (yf - 0.7) * 2.2);
      const x = r.cx + off;
      if (x > w + 30 || x < -30) continue;
      const p = clamp((yf - 0.7) / 0.32, 0, 1);
      const ph = lerp(0.03 * h, 0.085 * h, p);
      ctx.fillStyle = 'rgba(4,9,10,0.95)';
      ctx.fillRect(x - 2.2 - p * 2, y - ph, 4.4 + p * 4, ph + 2);
      ctx.fillStyle = 'rgba(160,190,186,0.16)';
      ctx.fillRect(x - 2.2 - p * 2, y - ph, 1.4, ph);
      railPts.push([x, y - ph * 0.66]);
    }
    if (railPts.length > 1) {
      ctx.save();
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      for (let pass = 0; pass < 3; pass++) {
        ctx.strokeStyle = pass === 0 ? 'rgba(3,7,8,0.95)' : pass === 1 ? 'rgba(140,170,168,0.42)' : 'rgba(255,180,110,0.3)';
        ctx.lineWidth = pass === 0 ? 7.6 : pass === 1 ? 2.4 : 1.3;
        ctx.beginPath();
        for (let i = 0; i < railPts.length; i++) {
          const [x, y] = railPts[i];
          const yy = y + (pass === 2 ? -1.5 : 0);
          if (i === 0) ctx.moveTo(x, yy);
          else ctx.lineTo(x, yy);
        }
        ctx.stroke();
      }
      for (const [x, y] of railPts) {
        glow(ctx, x, y + 2, 7, [
          [0, 'rgba(255,196,120,0.4)'],
          [1, 'rgba(255,170,90,0)'],
        ], 1, 1, 'lighter');
      }
      ctx.restore();
    }

    // бордюрные блоки у левой кромки
    for (const yf of L.portrait ? [0.86, 0.93] : [0.845, 0.9, 0.955]) {
      const y = yf * h;
      const r = edge(y);
      const x = r.cx - r.hw - 0.008 * w;
      const s = lerp(0.6, 1.2, clamp((yf - 0.8) / 0.2, 0, 1));
      ctx.fillStyle = '#050b0c';
      ctx.fillRect(x - 12 * s, y - 10 * s, 24 * s, 12 * s);
      ctx.fillStyle = 'rgba(160,195,190,0.18)';
      ctx.fillRect(x - 12 * s, y - 10 * s, 24 * s, 1.6 * s);
      ctx.fillStyle = 'rgba(255,176,100,0.24)';
      ctx.fillRect(x - 10 * s, y - 3 * s, 20 * s, 2 * s);
    }
  }

  /* ----------------------- отражения огней на асфальте ------------------- */

  _paintReflectionsStatic(ctx, L) {
    const { w, h } = L;
    const cols = {
      amber: [[255, 180, 98], [255, 140, 66], [150, 56, 30]],
      cyan: [[152, 238, 252], [80, 202, 228], [28, 96, 116]],
      red: [[255, 122, 90], [222, 72, 48], [100, 26, 18]],
      warmwhite: [[255, 228, 184], [255, 182, 112], [160, 90, 50]],
      moon: [[198, 228, 226], [130, 172, 176], [58, 88, 98]],
      teal: [[110, 180, 190], [60, 120, 130], [20, 50, 60]],
    };
    const add = (x, y, rx, ry, kind, a) => {
      const c = cols[kind];
      if (!c || rx <= 0 || ry <= 0) return;
      glow(ctx, x, y, rx, [
        [0, css(c[0][0], c[0][1], c[0][2], a)],
        [0.42, css(c[1][0], c[1][1], c[1][2], a * 0.55)],
        [0.78, css(c[2][0], c[2][1], c[2][2], a * 0.2)],
        [1, css(c[2][0], c[2][1], c[2][2], 0)],
      ], 1, ry / rx, 'lighter');
    };
    ctx.save();
    for (const r of L.reflections) add(r.x, r.y, r.rx, r.ry, r.kind, r.a);
    // отражения, привязанные к изгибу дороги: [yf, смещение в долях полуширины, rx, ry, k]
    const train = (kind, pts, a) => {
      for (const [yf, off, rxf, ryf, k] of pts) {
        const r = L.roadAt(yf * h);
        add(r.cx + off * r.hw, yf * h, rxf * w, ryf * h, kind, a * k);
      }
    };
    // янтарь ядра
    train('amber', [
      [0.752, -0.13, 0.016, 0.045, 0.9],
      [0.79, -0.09, 0.026, 0.05, 1],
      [0.835, -0.27, 0.034, 0.06, 0.92],
      [0.885, -0.32, 0.04, 0.058, 0.78],
      [0.935, -0.35, 0.046, 0.052, 0.62],
      [0.985, -0.33, 0.05, 0.044, 0.48],
    ], 0.58);
    // циан столба
    train('cyan', [
      [0.742, -0.06, 0.01, 0.035, 0.9],
      [0.775, -0.05, 0.014, 0.04, 1],
      [0.81, -0.12, 0.018, 0.04, 0.8],
      [0.85, -0.17, 0.02, 0.034, 0.55],
    ], 0.48);
    // красные маяки и КПП
    train('red', [
      [0.735, -0.38, 0.011, 0.03, 0.9],
      [0.772, -0.36, 0.014, 0.032, 0.75],
      [0.815, -0.33, 0.016, 0.03, 0.5],
      [0.81, 0.62, 0.012, 0.03, 0.6],
      [0.87, 0.66, 0.016, 0.03, 0.45],
      [0.93, 0.7, 0.018, 0.028, 0.32],
    ], 0.36);
    // свет КПП
    train('warmwhite', [
      [0.732, -0.32, 0.04, 0.038, 1],
      [0.775, -0.3, 0.045, 0.045, 0.85],
      [0.825, -0.27, 0.05, 0.045, 0.6],
    ], 0.42);
    // луна в правых лужах
    train('moon', [
      [0.885, 0.45, 0.06, 0.03, 0.8],
      [0.925, 0.55, 0.075, 0.032, 1],
      [0.965, 0.6, 0.082, 0.03, 0.9],
      [0.995, 0.62, 0.08, 0.024, 0.65],
    ], 0.42);
    // холодная дымка на дальнем асфальте
    train('teal', [
      [0.72, 0, 0.06, 0.018, 0.8],
      [0.77, 0, 0.1, 0.02, 0.8],
      [0.84, 0.05, 0.15, 0.024, 0.7],
      [0.93, 0.08, 0.2, 0.026, 0.6],
    ], 0.1);

    // искры мокрого асфальта
    const rnd = mulberry32(0x5b17);
    for (let i = 0; i < 46; i++) {
      const yf = 0.72 + rnd() * 0.28;
      const r = L.roadAt(yf * h);
      const x = r.cx + (rnd() * 2 - 1) * r.hw * 0.9;
      const y = yf * h;
      const p = clamp((yf - 0.7) / 0.3, 0, 1);
      const pick = rnd();
      const kind = pick < 0.4 ? 'amber' : pick < 0.62 ? 'cyan' : pick < 0.8 ? 'warmwhite' : 'moon';
      const c = cols[kind];
      const len = (3 + rnd() * 12) * (0.4 + p);
      const a = 0.12 + rnd() * 0.3;
      ctx.fillStyle = css(c[0][0], c[0][1], c[0][2], a);
      ctx.beginPath();
      ctx.ellipse(x, y, len, 0.9 + rnd() * 1.2, 0, 0, TAU);
      ctx.fill();
    }
    ctx.restore();
  }

  /* ------------------------- ограждение периметра ------------------------ */

  _paintFence(ctx, L) {
    const F = L.fence;
    const w = L.w;
    const rnd = mulberry32(0xfe0ce);
    const baseY = F.y;
    const hgt = F.height;
    const segs = [[F.left, F.leftEnd], [F.rightEnd, F.right]];
    ctx.save();
    for (const [x0, x1] of segs) {
      const a = Math.max(0, x0);
      const b = Math.min(w, x1);
      if (b - a < 6) continue;
      // бетонный цоколь
      ctx.fillStyle = '#050b0c';
      ctx.fillRect(a, baseY - hgt * 0.34, b - a, hgt * 0.42);
      ctx.fillStyle = 'rgba(160,198,192,0.16)';
      ctx.fillRect(a, baseY - hgt * 0.34, b - a, 1.4);
      ctx.fillStyle = 'rgba(255,176,100,0.10)';
      ctx.fillRect(a, baseY - hgt * 0.34, b - a, 3);
      // сетка
      ctx.save();
      ctx.strokeStyle = 'rgba(120,158,156,0.13)';
      ctx.lineWidth = 0.8;
      const topY = baseY - hgt;
      const step = Math.max(7, 0.006 * w);
      for (let x = a; x < b; x += step) {
        ctx.beginPath();
        ctx.moveTo(x, baseY - hgt * 0.34);
        ctx.lineTo(x + hgt * 0.62, topY);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(x, topY);
        ctx.lineTo(x + hgt * 0.62, baseY - hgt * 0.34);
        ctx.stroke();
      }
      ctx.restore();
      // столбы
      const pstep = Math.max(46, 0.038 * w);
      for (let x = a + 8; x < b; x += pstep) {
        ctx.fillStyle = '#040a0b';
        ctx.fillRect(x - 2.4, topY - 4, 4.8, hgt + 8);
        ctx.fillStyle = 'rgba(160,198,192,0.2)';
        ctx.fillRect(x - 2.4, topY - 4, 1.3, hgt + 6);
        ctx.strokeStyle = 'rgba(6,12,13,0.9)';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.arc(x, topY - 5, 6.5, 0, TAU);
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(x + 4, topY - 8, 4.5, 0, TAU);
        ctx.stroke();
      }
      // спираль колючей проволоки
      ctx.save();
      ctx.strokeStyle = 'rgba(5,11,12,0.9)';
      ctx.lineWidth = 1.3;
      ctx.beginPath();
      const loops = Math.ceil((b - a) / 16);
      for (let i = 0; i <= loops; i++) {
        const x = a + i * 16;
        const yy = topY - 4 + (i % 2 ? -3.5 : 3.5);
        if (i === 0) ctx.moveTo(x, yy);
        else ctx.quadraticCurveTo(x - 8, topY - 6 + (i % 2 ? 4 : -4), x, yy);
      }
      ctx.stroke();
      ctx.restore();
      // редкие фонарики на столбах
      for (let x = a + pstep * 1.4; x < b; x += pstep * 3) {
        if (rnd() > 0.55) {
          glow(ctx, x, topY - 8, 15, [
            [0, 'rgba(255,200,130,0.5)'],
            [0.4, 'rgba(255,160,90,0.2)'],
            [1, 'rgba(255,140,70,0)'],
          ], 1, 1, 'lighter');
          ctx.fillStyle = 'rgba(255,230,190,0.9)';
          ctx.fillRect(x - 1.5, topY - 10, 3, 2.4);
        }
      }
    }
    ctx.restore();
  }

  /* ----------------------- КПП / ворота «Гранит» -------------------------- */

  _paintGate(ctx, L) {
    const G = L.gate;
    ctx.save();
    ctx.translate(G.x, G.y);
    ctx.scale(G.scale, G.scale);
    const rnd = mulberry32(0x6a7e);

    // световой круг на асфальте перед КПП
    ctx.save();
    ctx.globalCompositeOperation = 'screen';
    glow(ctx, 6, 6, 105, [
      [0, 'rgba(255,206,140,0.22)'],
      [0.4, 'rgba(255,176,104,0.1)'],
      [1, 'rgba(255,150,80,0)'],
    ], 1, 0.42, 'screen');
    ctx.restore();

    // столбы КПП
    const pillar = (x, wd) => {
      const g = linGrad(ctx, x, 0, x + wd, 0, [
        [0, '#071011'],
        [0.35, '#121d1f'],
        [0.72, '#0d1718'],
        [1, '#050a0b'],
      ]);
      ctx.fillStyle = g;
      ctx.fillRect(x, -64, wd, 76);
      // шапка
      ctx.fillStyle = '#0a1314';
      ctx.fillRect(x - 4, -70, wd + 8, 8);
      ctx.fillStyle = 'rgba(160,200,196,0.32)';
      ctx.fillRect(x - 4, -70, wd + 8, 1.6);
      ctx.fillStyle = 'rgba(160,200,196,0.22)';
      ctx.fillRect(x, -64, 1.6, 76);
      // предупреждающие полосы
      ctx.save();
      ctx.beginPath();
      ctx.rect(x, -26, wd, 12);
      ctx.clip();
      for (let i = -3; i < 6; i++) {
        ctx.fillStyle = i % 2 ? 'rgba(255,178,92,0.72)' : 'rgba(8,12,12,0.9)';
        ctx.beginPath();
        ctx.moveTo(x + i * 11, -26);
        ctx.lineTo(x + i * 11 + 7, -26);
        ctx.lineTo(x + i * 11 - 4, -14);
        ctx.lineTo(x + i * 11 - 11, -14);
        ctx.closePath();
        ctx.fill();
      }
      ctx.restore();
      // ржавчина
      for (let i = 0; i < 4; i++) {
        ctx.strokeStyle = 'rgba(140,78,42,0.25)';
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        const rx = x + 3 + rnd() * (wd - 6);
        ctx.moveTo(rx, -50 + rnd() * 14);
        ctx.lineTo(rx + (rnd() - 0.5) * 4, -20 + rnd() * 10);
        ctx.stroke();
      }
    };
    pillar(-54, 20);
    pillar(34, 20);

    // табличка-указатель на левом столбе (без текста — только разметка)
    ctx.fillStyle = '#0b1213';
    ctx.fillRect(-52, -56, 16, 20);
    ctx.fillStyle = 'rgba(255,184,100,0.55)';
    ctx.fillRect(-49, -52, 10, 2.4);
    ctx.fillRect(-49, -47, 7, 2);
    ctx.fillRect(-49, -42, 10, 2);

    // шлагбаум (поднят)
    ctx.save();
    ctx.translate(36, -38);
    ctx.rotate(-Math.PI + 0.05);
    ctx.fillStyle = '#141e1f';
    ctx.fillRect(0, -5, 12, 10);
    for (let i = 0; i < 9; i++) {
      ctx.fillStyle = i % 2 ? '#e8dfca' : '#d95a42';
      ctx.fillRect(10 + i * 10, -4, 10, 8);
    }
    ctx.fillStyle = 'rgba(0,0,0,0.28)';
    ctx.fillRect(10, 2, 90, 2.4);
    ctx.fillStyle = 'rgba(255,255,255,0.18)';
    ctx.fillRect(10, -4, 90, 1.2);
    ctx.restore();
    // противовес
    ctx.fillStyle = '#0a1213';
    ctx.fillRect(44, -46, 12, 14);
    ctx.fillStyle = 'rgba(255,184,100,0.4)';
    ctx.fillRect(44, -46, 12, 1.4);

    // будка охраны
    ctx.fillStyle = '#0a1415';
    ctx.fillRect(62, -56, 44, 64);
    ctx.fillStyle = linGrad(ctx, 62, 0, 106, 0, [
      [0, 'rgba(255,160,86,0.24)'],
      [0.32, 'rgba(20,34,36,0)'],
      [0.75, 'rgba(0,0,0,0.34)'],
      [1, 'rgba(150,195,190,0.16)'],
    ]);
    ctx.fillRect(62, -56, 44, 64);
    // крыша
    ctx.fillStyle = '#060d0e';
    ctx.beginPath();
    ctx.moveTo(56, -56);
    ctx.lineTo(64, -68);
    ctx.lineTo(106, -68);
    ctx.lineTo(112, -56);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = 'rgba(160,200,196,0.3)';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(56, -56);
    ctx.lineTo(64, -68);
    ctx.lineTo(106, -68);
    ctx.stroke();
    // окно (тёплый свет)
    ctx.fillStyle = '#ffd08c';
    ctx.fillRect(68, -46, 20, 16);
    ctx.fillStyle = 'rgba(255,208,140,0.9)';
    ctx.fillRect(68, -46, 20, 16);
    glow(ctx, 78, -38, 40, [
      [0, 'rgba(255,206,140,0.42)'],
      [0.4, 'rgba(255,170,96,0.16)'],
      [1, 'rgba(255,150,80,0)'],
    ], 1.2, 0.9, 'lighter');
    // силуэт внутри будки
    ctx.fillStyle = 'rgba(8,12,12,0.88)';
    ctx.beginPath();
    ctx.arc(82, -40, 4.2, 0, TAU);
    ctx.fill();
    ctx.fillRect(77, -37, 10, 8);
    ctx.strokeStyle = '#0a1415';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(78, -46);
    ctx.lineTo(78, -30);
    ctx.moveTo(68, -38);
    ctx.lineTo(88, -38);
    ctx.stroke();
    // дверь и поручень
    ctx.fillStyle = '#060d0e';
    ctx.fillRect(94, -40, 12, 48);
    ctx.fillStyle = 'rgba(255,196,120,0.8)';
    ctx.fillRect(96, -36, 8, 2);
    // антенна
    ctx.strokeStyle = '#050b0c';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(102, -68);
    ctx.lineTo(106, -88);
    ctx.stroke();
    ctx.fillStyle = '#ff8a6a';
    ctx.beginPath();
    ctx.arc(106, -89, 1.8, 0, TAU);
    ctx.fill();

    // прожектор на левом столбе
    ctx.strokeStyle = '#040a0b';
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.moveTo(-60, 10);
    ctx.lineTo(-60, -100);
    ctx.quadraticCurveTo(-60, -108, -50, -108);
    ctx.stroke();
    ctx.fillStyle = '#060e0f';
    ctx.fillRect(-54, -113, 16, 9);
    ctx.fillStyle = '#fff0cf';
    ctx.fillRect(-50, -108, 9, 5);
    // конус света
    ctx.save();
    ctx.globalCompositeOperation = 'screen';
    const cone = ctx.createLinearGradient(0, -104, 40, 16);
    cone.addColorStop(0, 'rgba(255,222,170,0.22)');
    cone.addColorStop(0.55, 'rgba(255,190,120,0.08)');
    cone.addColorStop(1, 'rgba(255,170,100,0)');
    ctx.fillStyle = cone;
    ctx.beginPath();
    ctx.moveTo(-52, -104);
    ctx.lineTo(-44, -104);
    ctx.lineTo(86, 20);
    ctx.lineTo(-22, 20);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
    glow(ctx, -46, -106, 40, [
      [0, 'rgba(255,228,176,0.62)'],
      [0.3, 'rgba(255,190,120,0.24)'],
      [1, 'rgba(255,160,90,0)'],
    ], 1.3, 1, 'lighter');

    // дозорные у ворот (крошечные силуэты)
    const sentry = (sx, sy, h, lean, flip) => {
      ctx.save();
      ctx.translate(sx, sy);
      ctx.scale(flip ? -1 : 1, 1);
      ctx.fillStyle = 'rgba(4,8,9,0.96)';
      // ноги
      ctx.beginPath();
      ctx.moveTo(-0.18 * h, 0);
      ctx.lineTo(-0.1 * h, -0.42 * h);
      ctx.lineTo(0.02 * h, -0.42 * h);
      ctx.lineTo(0.12 * h, 0);
      ctx.lineTo(0.06 * h, 0);
      ctx.lineTo(-0.02 * h, -0.34 * h);
      ctx.lineTo(-0.1 * h, 0);
      ctx.closePath();
      ctx.fill();
      // торс
      ctx.beginPath();
      ctx.moveTo(-0.2 * h, -0.42 * h);
      ctx.lineTo(-0.22 * h, -0.76 * h);
      ctx.quadraticCurveTo(-0.16 * h, -0.86 * h, -0.04 * h, -0.86 * h);
      ctx.lineTo(0.14 * h, -0.84 * h);
      ctx.lineTo(0.18 * h, -0.64 * h);
      ctx.lineTo(0.1 * h, -0.42 * h);
      ctx.closePath();
      ctx.fill();
      // голова
      ctx.beginPath();
      ctx.arc(0.02 * h, -0.93 * h, 0.1 * h, 0, TAU);
      ctx.fill();
      // винтовка
      ctx.strokeStyle = 'rgba(4,8,9,0.96)';
      ctx.lineWidth = Math.max(1.4, 0.055 * h);
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(0.13 * h, -0.66 * h);
      ctx.lineTo(0.3 * h, -0.45 * h + lean);
      ctx.stroke();
      // тёплый контровой свет
      ctx.strokeStyle = 'rgba(255,180,106,0.6)';
      ctx.lineWidth = Math.max(0.9, 0.022 * h);
      ctx.beginPath();
      ctx.moveTo(0.16 * h, -0.82 * h);
      ctx.lineTo(0.17 * h, -0.62 * h);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(0.06 * h, -0.97 * h, 0.09 * h, Math.PI * 1.4, Math.PI * 2.1);
      ctx.stroke();
      ctx.restore();
    };
    sentry(-16, 10, 34, 0, false);
    sentry(24, 9, 31, 2, true);

    // мешки с песком у столба
    ctx.fillStyle = '#0a1213';
    ctx.beginPath();
    ctx.ellipse(-66, -2, 16, 7, -0.1, 0, TAU);
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(-60, -9, 13, 6, 0.2, 0, TAU);
    ctx.fill();
    ctx.strokeStyle = 'rgba(160,195,188,0.18)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.ellipse(-66, -3, 15, 6, -0.1, Math.PI * 1.05, Math.PI * 1.95);
    ctx.stroke();

    // лампы на столбах
    for (const [lx, ly] of [[-44, -74], [44, -74]]) {
      ctx.fillStyle = '#0a1112';
      ctx.fillRect(lx - 5, ly - 2, 10, 7);
      ctx.fillStyle = '#ff9a78';
      ctx.beginPath();
      ctx.arc(lx, ly, 3.2, 0, TAU);
      ctx.fill();
      glow(ctx, lx, ly, 24, [
        [0, 'rgba(255,150,110,0.7)'],
        [0.35, 'rgba(232,86,63,0.32)'],
        [1, 'rgba(180,50,36,0)'],
      ], 1, 1, 'lighter');
    }
    // низкая колючка поверх столбов
    for (const [cx, cy] of [[-44, -74], [44, -74]]) {
      ctx.strokeStyle = 'rgba(5,11,12,0.9)';
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      for (let i = 0; i < 6; i++) {
        ctx.moveTo(cx - 12 + i * 4.6, cy - 5);
        ctx.quadraticCurveTo(cx - 10 + i * 4.6, cy - 12 - (i % 2) * 3, cx - 6 + i * 4.6, cy - 5);
      }
      ctx.stroke();
    }

    ctx.restore();
  }

  /* ------------------------------ трава --------------------------------- */

  _drawBlade(ctx, x, y, len, lean, width, color, rim, rimW) {
    const tx = x + lean * len;
    const ty = y - len;
    const cx = x + lean * len * 0.32;
    const cy = y - len * 0.62;
    ctx.beginPath();
    ctx.moveTo(x - width, y);
    ctx.quadraticCurveTo(cx - width * 0.7, cy, tx, ty);
    ctx.quadraticCurveTo(cx + width * 0.7, cy, x + width, y);
    ctx.closePath();
    ctx.fillStyle = color;
    ctx.fill();
    if (rim) {
      ctx.strokeStyle = rim;
      ctx.lineWidth = rimW || 1.1;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(x + width * 0.55, y);
      ctx.quadraticCurveTo(cx + width * 0.8, cy, tx, ty);
      ctx.stroke();
    }
  }

  _drawTuft(ctx, x, y, hgt, count, seed, color, rim, rimW, leanBase = 0.2) {
    const rnd = mulberry32(seed);
    for (let i = 0; i < count; i++) {
      const off = (rnd() - 0.5) * hgt * 0.95;
      const len = hgt * (0.42 + rnd() * 0.66);
      const lean = leanBase + (rnd() - 0.5) * 0.62;
      const w2 = hgt * (0.01 + rnd() * 0.008);
      this._drawBlade(ctx, x + off, y, len, lean, w2, color, rim && rnd() > 0.35 ? rim : null, rimW);
    }
  }

  _hillYAt(L, x) {
    const pts = L.hill;
    if (x <= pts[0][0]) return pts[0][1];
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i];
      const b = pts[i + 1];
      if (x <= b[0]) {
        const t = (x - a[0]) / Math.max(1, b[0] - a[0]);
        return lerp(a[1], b[1], t);
      }
    }
    return pts[pts.length - 1][1];
  }

  /* --------------------------- брошенный грузовик ------------------------ */

  _paintTruck(ctx, L) {
    const T = L.truck;
    ctx.save();
    ctx.translate(T.x, T.baseY);
    ctx.scale(T.scale, T.scale);
    // тень
    ctx.fillStyle = 'rgba(2,5,6,0.6)';
    ctx.beginPath();
    ctx.ellipse(2, 2, 66, 11, 0, 0, TAU);
    ctx.fill();
    // колёса
    for (const wx of [-40, 38]) {
      ctx.fillStyle = '#030708';
      ctx.beginPath();
      ctx.arc(wx, -11, 13, 0, TAU);
      ctx.fill();
      ctx.strokeStyle = 'rgba(150,185,180,0.28)';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.arc(wx, -11, 11.6, Math.PI * 1.05, Math.PI * 1.85);
      ctx.stroke();
      ctx.fillStyle = '#0b1415';
      ctx.beginPath();
      ctx.arc(wx, -11, 6.2, 0, TAU);
      ctx.fill();
      ctx.fillStyle = 'rgba(255,180,106,0.32)';
      ctx.beginPath();
      ctx.arc(wx + 2, -11, 2.4, 0, TAU);
      ctx.fill();
      ctx.strokeStyle = 'rgba(0,0,0,0.7)';
      ctx.lineWidth = 1.4;
      for (let a = 0; a < TAU; a += 0.6) {
        ctx.beginPath();
        ctx.moveTo(wx + Math.cos(a) * 8, -11 + Math.sin(a) * 8);
        ctx.lineTo(wx + Math.cos(a) * 12.2, -11 + Math.sin(a) * 12.2);
        ctx.stroke();
      }
    }
    // рама
    ctx.fillStyle = '#040a0b';
    ctx.fillRect(-58, -23, 118, 7);
    // тентованный кузов
    ctx.beginPath();
    ctx.moveTo(-58, -20);
    ctx.lineTo(-58, -48);
    ctx.quadraticCurveTo(-56, -65, -38, -66);
    ctx.lineTo(0, -66);
    ctx.quadraticCurveTo(11, -64, 11, -51);
    ctx.lineTo(11, -20);
    ctx.closePath();
    ctx.fillStyle = linGrad(ctx, -58, -66, 12, -20, [
      [0, '#102224'],
      [0.4, '#0b191b'],
      [0.78, '#071112'],
      [1, '#1e1e18'],
    ]);
    ctx.fill();
    // складки тента
    for (let i = 0; i < 9; i++) {
      const x = -52 + i * 7.4;
      ctx.strokeStyle = i % 2 ? 'rgba(0,0,0,0.34)' : 'rgba(150,190,184,0.1)';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(x, -64 + Math.abs(i - 4) * 0.8);
      ctx.bezierCurveTo(x + 2, -52, x - 2, -38, x + 1, -21);
      ctx.stroke();
    }
    // стяжки и заплаты
    for (const sx of [-44, -18]) {
      ctx.fillStyle = 'rgba(3,8,9,0.85)';
      ctx.fillRect(sx, -65, 4, 45);
      ctx.fillStyle = 'rgba(190,210,198,0.2)';
      ctx.fillRect(sx, -65, 1.2, 45);
      ctx.fillStyle = 'rgba(255,190,110,0.45)';
      ctx.fillRect(sx + 0.6, -33, 2.6, 3);
    }
    ctx.fillStyle = 'rgba(120,88,48,0.24)';
    ctx.fillRect(-8, -48, 14, 12);
    ctx.strokeStyle = 'rgba(255,196,120,0.34)';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(-58, -48);
    ctx.quadraticCurveTo(-56, -65, -38, -66);
    ctx.lineTo(0, -66);
    ctx.quadraticCurveTo(11, -64, 11, -51);
    ctx.stroke();
    // кабина
    ctx.beginPath();
    ctx.moveTo(13, -20);
    ctx.lineTo(13, -50);
    ctx.quadraticCurveTo(13, -62, 25, -64);
    ctx.lineTo(45, -64);
    ctx.quadraticCurveTo(57, -62, 59, -48);
    ctx.lineTo(61, -24);
    ctx.lineTo(59, -20);
    ctx.closePath();
    ctx.fillStyle = linGrad(ctx, 13, -64, 62, -20, [
      [0, '#0d1e20'],
      [0.45, '#0a1617'],
      [0.8, '#071011'],
      [1, '#27231b'],
    ]);
    ctx.fill();
    // окно
    ctx.fillStyle = '#0a1516';
    ctx.beginPath();
    ctx.moveTo(22, -58);
    ctx.lineTo(43, -58);
    ctx.lineTo(47, -44);
    ctx.lineTo(20, -44);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = 'rgba(130,175,178,0.18)';
    ctx.beginPath();
    ctx.moveTo(24, -57);
    ctx.lineTo(33, -57);
    ctx.lineTo(27, -45);
    ctx.lineTo(22, -45);
    ctx.closePath();
    ctx.fill();
    // дверь, ручка, зеркало
    ctx.strokeStyle = 'rgba(0,0,0,0.6)';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(50, -58);
    ctx.lineTo(50, -22);
    ctx.stroke();
    ctx.fillStyle = 'rgba(255,190,110,0.5)';
    ctx.fillRect(44, -36, 4, 2);
    ctx.strokeStyle = '#050b0c';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.moveTo(58, -50);
    ctx.lineTo(64, -50);
    ctx.lineTo(64, -44);
    ctx.stroke();
    // фары
    for (const hx of [57, 60]) {
      ctx.fillStyle = '#0a1112';
      ctx.beginPath();
      ctx.arc(hx, -30, 3.6, 0, TAU);
      ctx.fill();
      ctx.fillStyle = 'rgba(255,214,160,0.4)';
      ctx.beginPath();
      ctx.arc(hx - 0.8, -31, 1.6, 0, TAU);
      ctx.fill();
    }
    // бампер и номерной знак
    ctx.fillStyle = '#050b0c';
    ctx.fillRect(56, -24, 11, 6);
    ctx.fillStyle = 'rgba(190,205,190,0.35)';
    ctx.fillRect(58, -22, 7, 3);
    // антенна
    ctx.strokeStyle = '#050b0c';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(30, -64);
    ctx.quadraticCurveTo(38, -84, 32, -98);
    ctx.stroke();
    // запасное колесо сзади
    ctx.fillStyle = '#030708';
    ctx.beginPath();
    ctx.arc(-61, -38, 9.5, 0, TAU);
    ctx.fill();
    ctx.strokeStyle = 'rgba(160,190,184,0.26)';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.arc(-61, -38, 8.4, Math.PI * 0.95, Math.PI * 1.8);
    ctx.stroke();
    // контровой свет
    ctx.strokeStyle = 'rgba(255,176,100,0.62)';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.moveTo(61, -24);
    ctx.lineTo(59, -48);
    ctx.quadraticCurveTo(57, -62, 45, -64);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(160,208,204,0.42)';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(-58, -48);
    ctx.quadraticCurveTo(-56, -65, -38, -66);
    ctx.lineTo(0, -66);
    ctx.stroke();
    // габаритный огонёк
    glow(ctx, 45, -67, 12, [
      [0, 'rgba(255,176,96,0.7)'],
      [0.4, 'rgba(255,140,70,0.3)'],
      [1, 'rgba(255,120,60,0)'],
    ], 1, 1, 'lighter');
    ctx.fillStyle = 'rgba(255,214,160,0.95)';
    ctx.fillRect(43.5, -68.5, 3.4, 2.4);
    ctx.restore();
  }

  /* ---------------------------- передний план ---------------------------- */

  _paintHill(ctx, L) {
    const { w, h } = L;
    const pts = L.hill;
    const rnd = mulberry32(0x4111);
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(pts[0][0], h + 12);
    for (const p of pts) ctx.lineTo(p[0], p[1]);
    ctx.lineTo(pts[pts.length - 1][0], h + 12);
    ctx.closePath();
    const g = ctx.createLinearGradient(0, 0.86 * h, 0, h);
    g.addColorStop(0, '#0a1314');
    g.addColorStop(0.35, '#070f10');
    g.addColorStop(0.72, '#04090a');
    g.addColorStop(1, '#020506');
    ctx.fillStyle = g;
    ctx.fill();
    ctx.save();
    ctx.clip();
    glow(ctx, 0.56 * w, 0.95 * h, 0.22 * w, [
      [0, 'rgba(255,170,98,0.16)'],
      [0.5, 'rgba(230,120,60,0.06)'],
      [1, 'rgba(180,80,40,0)'],
    ], 1, 0.75, 'lighter');
    glow(ctx, 0.25 * w, 0.9 * h, 0.28 * w, [
      [0, 'rgba(90,150,155,0.12)'],
      [1, 'rgba(50,100,110,0)'],
    ], 1, 0.6, 'screen');
    for (let i = 0; i < 34; i++) {
      const x = rnd() * w;
      const y = 0.88 * h + rnd() * 0.14 * h;
      ctx.fillStyle = rnd() > 0.5 ? 'rgba(2,5,6,0.35)' : 'rgba(60,82,58,0.12)';
      ctx.beginPath();
      ctx.ellipse(x, y, (0.02 + rnd() * 0.07) * w, (0.004 + rnd() * 0.01) * h, 0, 0, TAU);
      ctx.fill();
    }
    for (let i = 0; i < 90; i++) {
      const x = rnd() * w;
      const y = this._hillYAt(L, x) + rnd() * 0.08 * h;
      const hh = 5 + rnd() * 16;
      this._drawBlade(ctx, x, y, hh, (rnd() - 0.5) * 0.9 + 0.2, 1.1 + rnd() * 1.2, 'rgba(4,9,10,0.9)', rnd() > 0.8 ? 'rgba(180,200,170,0.16)' : null, 0.9);
    }
    ctx.restore();
    ctx.strokeStyle = 'rgba(150,190,185,0.16)';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    for (let i = 0; i < pts.length; i++) {
      if (i === 0) ctx.moveTo(pts[i][0], pts[i][1]);
      else ctx.lineTo(pts[i][0], pts[i][1]);
    }
    ctx.stroke();
    ctx.restore();
  }

  _drawPine(ctx, x, baseY, hgt, seed) {
    const rnd = mulberry32(seed);
    const w = hgt * 0.3;
    ctx.save();
    // ствол
    ctx.fillStyle = '#030809';
    ctx.beginPath();
    ctx.moveTo(x - w * 0.075, baseY);
    ctx.lineTo(x - w * 0.04, baseY - hgt * 0.55);
    ctx.lineTo(x + w * 0.04, baseY - hgt * 0.55);
    ctx.lineTo(x + w * 0.075, baseY);
    ctx.closePath();
    ctx.fill();
    // ярусы
    const tiers = 8;
    for (let k = 0; k < tiers; k++) {
      const t = k / (tiers - 1);
      const yTop = baseY - hgt * (0.24 + t * 0.74);
      const tierH = hgt * (0.2 - t * 0.06);
      const tw = w * (1.06 - t * 0.8);
      const cx = x + (rnd() - 0.5) * w * 0.12;
      ctx.fillStyle = k % 2 ? '#040b0c' : '#050d0e';
      ctx.beginPath();
      ctx.moveTo(cx, yTop);
      const steps = 5;
      for (let i = 1; i <= steps; i++) {
        const t2 = i / steps;
        ctx.lineTo(cx + tw * t2 + (rnd() - 0.5) * tw * 0.14, yTop + tierH * (0.42 + t2 * 0.3));
      }
      for (let i = steps; i >= 1; i--) {
        const t2 = i / steps;
        ctx.lineTo(cx + tw * t2 * 0.9, yTop + tierH * (0.72 + rnd() * 0.24));
        if (i > 1) ctx.lineTo(cx + tw * (t2 - 0.1) * 0.86, yTop + tierH * (0.52 + rnd() * 0.14));
      }
      ctx.lineTo(cx, yTop + tierH * 0.3);
      ctx.closePath();
      ctx.fill();
      // холодный блик слева
      ctx.strokeStyle = 'rgba(140,190,188,0.14)';
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      ctx.moveTo(cx, yTop);
      ctx.lineTo(cx - tw * 0.62, yTop + tierH * 0.7);
      ctx.stroke();
      // тёплый блик справа у нижних ярусов
      if (t < 0.6) {
        ctx.strokeStyle = 'rgba(255,176,102,0.15)';
        ctx.beginPath();
        ctx.moveTo(cx, yTop + tierH * 0.1);
        ctx.lineTo(cx + tw * 0.7, yTop + tierH * 0.72);
        ctx.stroke();
      }
    }
    ctx.restore();
  }

  _drawBareTree(ctx, x, baseY, hgt, seed, warm) {
    const rnd = mulberry32(seed);
    const branches = [];
    const grow = (bx, by, ang, len, w, depth) => {
      const ex = bx + Math.cos(ang) * len;
      const ey = by + Math.sin(ang) * len;
      branches.push([bx, by, ex, ey, w, depth]);
      if (depth <= 0) return;
      const n = depth >= 3 ? 2 : rnd() > 0.45 ? 2 : 3;
      for (let i = 0; i < n; i++) {
        const a2 = ang + (i - (n - 1) / 2) * (0.42 + rnd() * 0.35) + (rnd() - 0.5) * 0.28;
        grow(ex, ey, a2, len * (0.6 + rnd() * 0.22), w * 0.62, depth - 1);
      }
    };
    grow(x, baseY, -Math.PI / 2 + (rnd() - 0.5) * 0.2, hgt * 0.34, Math.max(2.2, hgt * 0.03), 4);
    ctx.save();
    ctx.lineCap = 'round';
    for (const [bx, by, ex, ey, w] of branches) {
      ctx.strokeStyle = '#030809';
      ctx.lineWidth = Math.max(0.7, w);
      ctx.beginPath();
      ctx.moveTo(bx, by);
      ctx.lineTo(ex, ey);
      ctx.stroke();
    }
    for (const [bx, by, ex, ey, w, d] of branches) {
      if (d < 1) continue;
      ctx.strokeStyle = warm ? 'rgba(255,176,102,0.24)' : 'rgba(140,190,190,0.2)';
      ctx.lineWidth = Math.max(0.55, w * 0.34);
      ctx.beginPath();
      ctx.moveTo(bx + 1, by - 0.5);
      ctx.lineTo(ex + 1, ey - 0.5);
      ctx.stroke();
    }
    ctx.restore();
  }

  _paintTrees(ctx, L) {
    const { w, h } = L;
    if (!L.portrait) {
      // сосны на левом склоне
      for (const [xf, hf, seed] of [[0.03, 0.15, 11], [0.072, 0.21, 12], [0.125, 0.165, 13], [0.18, 0.115, 14], [0.235, 0.09, 15], [0.288, 0.07, 16]]) {
        const x = xf * w;
        this._drawPine(ctx, x, this._hillYAt(L, x) + 10, hf * h, seed);
      }
      // голые деревья
      this._drawBareTree(ctx, 0.348 * w, this._hillYAt(L, 0.348 * w) + 8, 0.165 * h, 21, false);
      this._drawBareTree(ctx, 0.405 * w, this._hillYAt(L, 0.405 * w) + 8, 0.115 * h, 22, false);
      this._drawBareTree(ctx, 0.578 * w, 0.694 * h, 0.105 * h, 23, true);
      this._drawBareTree(ctx, 0.895 * w, 0.696 * h, 0.15 * h, 24, false);
      this._drawBareTree(ctx, 0.968 * w, 0.718 * h, 0.19 * h, 25, false);
      this._drawBareTree(ctx, 0.993 * w, 0.742 * h, 0.24 * h, 26, false);
      this._drawBareTree(ctx, 0.715 * w, 0.695 * h, 0.062 * h, 27, true);
      // трава на гребне холма
      const rnd = mulberry32(0x7a55);
      for (const xf of [0.015, 0.045, 0.075, 0.105, 0.14, 0.175, 0.21, 0.25, 0.29, 0.33, 0.365, 0.40, 0.435, 0.47, 0.505, 0.53, 0.555, 0.572]) {
        const x = xf * w;
        const y = this._hillYAt(L, x) + 4 + rnd() * 8;
        const hh = (0.032 + rnd() * 0.05) * h;
        const warm = xf > 0.44;
        this._drawTuft(ctx, x, y, hh, 9 + Math.floor(rnd() * 8), 300 + Math.floor(rnd() * 999), '#040a0b', warm ? 'rgba(255,178,104,0.36)' : 'rgba(150,196,192,0.22)', 1.05, 0.24);
      }
      // трава у дороги и забора
      for (const [xf, yf, hf, seed] of [[0.515, 0.945, 0.06, 41], [0.55, 0.972, 0.075, 42], [0.49, 0.90, 0.05, 43], [0.596, 0.70, 0.035, 44], [0.697, 0.697, 0.03, 45], [0.79, 0.699, 0.034, 46], [0.86, 0.705, 0.04, 47], [0.94, 0.72, 0.045, 48], [0.985, 0.76, 0.06, 49]]) {
        this._drawTuft(ctx, xf * w, yf * h, hf * h, 10, seed, '#040a0b', 'rgba(255,178,104,0.3)', 1.05, 0.28);
      }
    } else {
      // портрет: лёгкий левый акцент и трава на правом склоне
      this._drawPine(ctx, 0.022 * w, 0.685 * h, 0.085 * h, 51);
      this._drawPine(ctx, 0.062 * w, 0.675 * h, 0.07 * h, 52);
      this._drawBareTree(ctx, 0.635 * w, this._hillYAt(L, 0.635 * w) + 6, 0.105 * h, 53, true);
      this._drawBareTree(ctx, 0.935 * w, this._hillYAt(L, 0.935 * w) + 6, 0.12 * h, 54, false);
      const rnd = mulberry32(0x7a56);
      for (const xf of [0.60, 0.645, 0.69, 0.73, 0.76, 0.80, 0.84, 0.88, 0.92, 0.96, 0.99]) {
        const x = xf * w;
        const y = this._hillYAt(L, x) + 4 + rnd() * 8;
        this._drawTuft(ctx, x, y, (0.028 + rnd() * 0.04) * h, 10, 700 + Math.floor(rnd() * 999), '#040a0b', xf > 0.67 ? 'rgba(255,178,104,0.32)' : 'rgba(150,196,192,0.2)', 1.05, 0.24);
      }
      for (const [xf, yf, hf, seed] of [[0.36, 0.78, 0.035, 61], [0.30, 0.86, 0.045, 62], [0.24, 0.93, 0.05, 63], [0.12, 0.975, 0.06, 64], [0.47, 0.715, 0.03, 65], [0.54, 0.70, 0.032, 66]]) {
        const x = xf * w, y = yf * h;
        this._drawTuft(ctx, x, y, hf * h, 10, seed, '#040a0b', 'rgba(255,178,104,0.28)', 1.05, 0.26);
      }
    }
  }

  _paintAtmosphereStatic(ctx, L) {
    const { w, h } = L;
    ctx.save();
    // тёплое зарево на земле вокруг комплекса и КПП
    ctx.globalCompositeOperation = 'screen';
    glow(ctx, L.fac.cx, L.fac.baseY + 0.01 * h, 0.34 * w, [
      [0, 'rgba(255,160,88,0.22)'],
      [0.45, 'rgba(230,110,56,0.09)'],
      [1, 'rgba(120,50,30,0)'],
    ], 1, 0.36, 'screen');
    glow(ctx, L.gate.x, L.gate.y + 0.015 * h, 0.11 * w, [
      [0, 'rgba(255,196,128,0.25)'],
      [0.5, 'rgba(255,160,90,0.09)'],
      [1, 'rgba(200,90,50,0)'],
    ], 1, 0.4, 'screen');
    // холодная дымка над дорогой
    glow(ctx, 0.72 * w, 0.82 * h, 0.24 * w, [
      [0, 'rgba(120,170,178,0.08)'],
      [0.6, 'rgba(70,110,120,0.04)'],
      [1, 'rgba(30,60,70,0)'],
    ], 1, 0.5, 'screen');
    // луна на мокром правом краю
    glow(ctx, 0.86 * w, 0.94 * h, 0.17 * w, [
      [0, 'rgba(190,222,220,0.12)'],
      [0.5, 'rgba(120,160,168,0.05)'],
      [1, 'rgba(60,90,100,0)'],
    ], 1, 0.44, 'screen');
    ctx.restore();

    ctx.save();
    // низкая дымка над землёй (холодная)
    let g = ctx.createLinearGradient(0, 0.63 * h, 0, 0.86 * h);
    g.addColorStop(0, 'rgba(88,124,122,0.09)');
    g.addColorStop(0.35, 'rgba(70,104,104,0.05)');
    g.addColorStop(0.72, 'rgba(40,64,66,0.025)');
    g.addColorStop(1, 'rgba(20,34,36,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0.63 * h, w, 0.24 * h);
    // тёплая дымка у КПП
    glow(ctx, L.gate.x - 0.02 * w, L.gate.y - 0.005 * h, 0.11 * w, [
      [0, 'rgba(255,190,124,0.1)'],
      [0.6, 'rgba(230,140,80,0.04)'],
      [1, 'rgba(180,90,50,0)'],
    ], 1, 0.55, 'screen');
    // общее затемнение низа слева
    g = ctx.createLinearGradient(0, 0.82 * h, 0, h);
    g.addColorStop(0, 'rgba(2,5,6,0)');
    g.addColorStop(1, 'rgba(2,5,6,0.42)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0.82 * h, w, 0.18 * h);
    ctx.restore();
  }

  /* -------------------- средний план слева: поле, лужи, изгородь --------- */

  _paintMidground(ctx, L) {
    const { w, h } = L;
    if (L.portrait) {
      // в портрете середина занята дорогой; только пара кустиков у левой кромки
      this._drawTuft(ctx, 0.075 * w, 0.715 * h, 0.032 * h, 9, 1201, '#040a0b', 'rgba(255,178,104,0.3)', 1, 0.24);
      this._drawTuft(ctx, 0.13 * w, 0.7 * h, 0.028 * h, 8, 1202, '#040a0b', 'rgba(150,196,192,0.24)', 1, 0.24);
      return;
    }
    const rnd = mulberry32(0x11d9);

    // мокрые пятна и лужи на поле слева от дороги
    const wet = [
      [0.455, 0.808, 0.045, 0.012, 'warm', 0.5],
      [0.405, 0.846, 0.062, 0.015, 'amber', 0.42],
      [0.335, 0.874, 0.072, 0.017, 'cyan', 0.34],
      [0.262, 0.902, 0.08, 0.018, 'teal', 0.24],
      [0.385, 0.795, 0.038, 0.01, 'cyan', 0.28],
      [0.30, 0.835, 0.055, 0.013, 'teal', 0.2],
    ];
    for (const [xf, yf, rxf, ryf, kind, a] of wet) {
      const x = xf * w;
      const y = yf * h;
      const rx = rxf * w;
      const ry = ryf * h;
      const pg = ctx.createRadialGradient(x - rx * 0.2, y - ry * 0.5, 0, x, y, rx);
      pg.addColorStop(0, 'rgba(62,92,96,0.55)');
      pg.addColorStop(0.6, 'rgba(20,38,42,0.62)');
      pg.addColorStop(1, 'rgba(6,14,16,0.2)');
      ctx.fillStyle = pg;
      ctx.beginPath();
      ctx.ellipse(x, y, rx, ry, 0, 0, TAU);
      ctx.fill();
      ctx.strokeStyle = 'rgba(170,204,204,0.18)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.ellipse(x, y - 0.5, rx * 0.94, ry * 0.9, 0, Math.PI * 1.05, Math.PI * 1.95);
      ctx.stroke();
      const c = kind === 'amber' ? [255, 178, 98] : kind === 'cyan' ? [130, 226, 244] : kind === 'warm' ? [255, 208, 150] : [100, 160, 170];
      glow(ctx, x, y, rx * 0.85, [
        [0, css(c[0], c[1], c[2], a * 0.34)],
        [0.5, css(c[0], c[1], c[2], a * 0.14)],
        [1, css(c[0], c[1], c[2], 0)],
      ], 1, 0.28, 'lighter');
    }

    // трава на поле
    for (const [xf, yf, hf, seed] of [[0.12, 0.86, 0.06, 1301], [0.17, 0.845, 0.05, 1302], [0.22, 0.858, 0.065, 1303], [0.28, 0.83, 0.05, 1304], [0.315, 0.85, 0.06, 1305], [0.365, 0.825, 0.05, 1306], [0.43, 0.845, 0.06, 1307], [0.475, 0.87, 0.07, 1308], [0.245, 0.9, 0.065, 1309], [0.14, 0.91, 0.07, 1310]]) {
      this._drawTuft(ctx, xf * w, yf * h, hf * h, 9, seed, '#040a0b', 'rgba(170,200,190,0.2)', 1, 0.28);
    }

    // невысокий кустарник / сухие деревца в поле
    this._drawBareTree(ctx, 0.245 * w, 0.845 * h, 0.095 * h, 1321, false);
    this._drawBareTree(ctx, 0.335 * w, 0.815 * h, 0.07 * h, 1322, true);
    this._drawBareTree(ctx, 0.47 * w, 0.795 * h, 0.055 * h, 1323, true);

    // покосившаяся изгородь, уходящая к КПП
    const posts = [];
    const N = 11;
    for (let i = 0; i < N; i++) {
      const t = i / (N - 1);
      const x = lerp(0.085, 0.555, t) * w;
      const y = lerp(0.872, 0.703, Math.pow(t, 0.92)) * h;
      const ph = lerp(0.072, 0.036, t) * h;
      const lean = (rnd() - 0.5) * 0.16 + (i === 3 ? 0.3 : 0);
      posts.push([x, y, ph, lean]);
      ctx.save();
      ctx.strokeStyle = 'rgba(3,8,9,0.96)';
      ctx.lineCap = 'round';
      ctx.lineWidth = lerp(3.4, 1.8, t);
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + lean * ph, y - ph);
      ctx.stroke();
      ctx.strokeStyle = 'rgba(255,178,104,0.26)';
      ctx.lineWidth = lerp(1.2, 0.7, t);
      ctx.beginPath();
      ctx.moveTo(x + 1.2, y);
      ctx.lineTo(x + lean * ph + 1.2, y - ph);
      ctx.stroke();
      // перекладина
      ctx.strokeStyle = 'rgba(3,8,9,0.9)';
      ctx.lineWidth = lerp(2.4, 1.2, t);
      ctx.beginPath();
      ctx.moveTo(x - 0.02 * w * (1 - t * 0.6), y - ph * 0.82);
      ctx.lineTo(x + 0.02 * w * (1 - t * 0.6), y - ph * 0.82);
      ctx.stroke();
      ctx.restore();
    }
    // проволока между столбами
    ctx.save();
    for (let wire = 0; wire < 2; wire++) {
      ctx.strokeStyle = wire === 0 ? 'rgba(3,8,9,0.85)' : 'rgba(3,8,9,0.6)';
      ctx.lineWidth = wire === 0 ? 1.5 : 1.1;
      ctx.beginPath();
      for (let i = 0; i < posts.length; i++) {
        const [x, y, ph, lean] = posts[i];
        const yy = y - ph * (wire === 0 ? 0.78 : 0.46);
        const xx = x + lean * ph * (wire === 0 ? 0.78 : 0.46);
        if (i === 0) ctx.moveTo(xx, yy);
        else {
          const p = posts[i - 1];
          const px = p[0] + p[3] * p[2] * (wire === 0 ? 0.78 : 0.46);
          const py = p[1] - p[2] * (wire === 0 ? 0.78 : 0.46);
          ctx.quadraticCurveTo((px + xx) / 2, (py + yy) / 2 + 4 - i * 0.2, xx, yy);
        }
      }
      ctx.stroke();
    }
    ctx.restore();
  }

  _paintBackground(ctx) {
    const L = this.layout;
    ctx.save();
    this._paintSky(ctx, L);
    this._paintFarGround(ctx, L);
    this._paintColumnStatic(ctx, L);
    this._paintFacility(ctx);
    this._paintRadioTower(ctx, L);
    this._paintRoad(ctx, L);
    this._paintReflectionsStatic(ctx, L);
    this._paintFence(ctx, L);
    this._paintGate(ctx, L);
    if (!L.portrait) this._paintTruck(ctx, L);
    this._paintMidground(ctx, L);
    this._paintPylons(ctx, L);
    this._paintHill(ctx, L);
    this._paintTrees(ctx, L);
    this._paintAtmosphereStatic(ctx, L);
    ctx.restore();
  }

  /* ==========================================================================
   *  Сталкер: фигура со спины / в пол-оборота (локальные координаты)
   *  origin — между ботинками на земле; +x — к «Гелиосу»; высота ~470
   * ======================================================================== */

  _paintStalker(ctx) {
    const RIM_C = 'rgba(150,214,214,0.62)';
    const RIM_W = 'rgba(255,182,108,0.84)';
    const RIM_W2 = 'rgba(255,160,86,0.42)';
    const fill = (build, style) => {
      ctx.beginPath();
      build();
      ctx.closePath();
      ctx.fillStyle = style;
      ctx.fill();
    };
    const rim = (build, color, width, alpha = 1) => {
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.strokeStyle = color;
      ctx.lineWidth = width;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.beginPath();
      build();
      ctx.stroke();
      ctx.restore();
    };

    // ---------- дальняя нога (правая, чуть вперёд) ----------
    {
      const g = ctx.createLinearGradient(10, -214, 62, 0);
      g.addColorStop(0, '#0d2023');
      g.addColorStop(0.5, '#071113');
      g.addColorStop(1, '#030708');
      fill(() => {
        ctx.moveTo(2, -214);
        ctx.bezierCurveTo(16, -196, 30, -168, 40, -128);
        ctx.bezierCurveTo(46, -108, 48, -80, 48, -52);
        ctx.lineTo(48, -30);
        ctx.lineTo(52, -24);
        ctx.bezierCurveTo(62, -16, 74, -13, 86, -9);
        ctx.bezierCurveTo(91, -5, 87, 0, 78, 0);
        ctx.lineTo(40, 1);
        ctx.bezierCurveTo(34, 0, 33, -10, 31, -18);
        ctx.lineTo(26, -28);
        ctx.bezierCurveTo(22, -56, 21, -84, 21, -108);
        ctx.bezierCurveTo(15, -140, 8, -170, 2, -196);
      }, g);
      rim(() => { ctx.moveTo(28, -170); ctx.bezierCurveTo(36, -150, 40, -130, 43, -110); }, 'rgba(0,0,0,0.5)', 2.2, 0.7);
      rim(() => { ctx.moveTo(33, -96); ctx.bezierCurveTo(38, -80, 42, -66, 44, -52); }, 'rgba(0,0,0,0.45)', 2, 0.7);
      rim(() => { ctx.moveTo(41, -130); ctx.bezierCurveTo(48, -110, 49, -86, 48, -58); }, RIM_W, 2.4, 0.62);
      rim(() => { ctx.moveTo(6, -206); ctx.bezierCurveTo(18, -188, 32, -162, 42, -126); }, 'rgba(150,214,214,0.34)', 1.8, 0.55);
      // манжета и ботинок
      fill(() => { ctx.moveTo(26, -38); ctx.lineTo(50, -38); ctx.lineTo(51, -24); ctx.lineTo(28, -22); }, '#071113');
      rim(() => { ctx.moveTo(27, -37); ctx.lineTo(50, -37); }, RIM_W2, 1.4, 0.6);
      rim(() => { ctx.moveTo(40, 0); ctx.lineTo(80, -1); ctx.bezierCurveTo(86, -2, 89, -5, 88, -8); }, RIM_W, 2.4, 0.62);
      rim(() => { ctx.moveTo(52, -22); ctx.bezierCurveTo(62, -15, 74, -12, 86, -8); }, RIM_W, 2.2, 0.68);
      for (let i = 0; i < 4; i++) rim(() => { ctx.moveTo(58 + i * 6, -11 - i * 1.2); ctx.lineTo(62 + i * 6, -15 - i * 1.2); }, 'rgba(190,210,200,0.22)', 1, 0.7);
      // подсумок на бедре
      fill(() => { rr(ctx, 34, -178, 26, 34, 6); }, '#071113');
      rim(() => { rr(ctx, 34, -178, 26, 34, 6); }, 'rgba(160,200,196,0.2)', 1.4, 0.7);
      rim(() => { ctx.moveTo(36, -168); ctx.lineTo(58, -166); }, 'rgba(0,0,0,0.5)', 2, 0.7);
      rim(() => { ctx.moveTo(54, -178); ctx.lineTo(60, -144); }, RIM_W, 1.8, 0.5);
    }

    // ---------- ближняя нога (левая) ----------
    {
      const g = ctx.createLinearGradient(-52, -214, 6, 0);
      g.addColorStop(0, '#122528');
      g.addColorStop(0.45, '#081416');
      g.addColorStop(1, '#040a0b');
      fill(() => {
        ctx.moveTo(-44, -214);
        ctx.bezierCurveTo(-52, -192, -49, -162, -43, -134);
        ctx.bezierCurveTo(-40, -120, -46, -102, -48, -84);
        ctx.bezierCurveTo(-50, -62, -48, -42, -44, -30);
        ctx.lineTo(-58, -17);
        ctx.bezierCurveTo(-64, -9, -59, -2, -50, 0);
        ctx.lineTo(-8, 2);
        ctx.bezierCurveTo(6, 2, 12, -2, 10, -10);
        ctx.bezierCurveTo(6, -20, -8, -24, -14, -32);
        ctx.bezierCurveTo(-18, -52, -22, -80, -26, -102);
        ctx.bezierCurveTo(-30, -112, -26, -134, -20, -150);
        ctx.bezierCurveTo(-14, -172, -10, -194, -10, -212);
      }, g);
      // наколенник
      fill(() => {
        ctx.moveTo(-40, -124);
        ctx.bezierCurveTo(-30, -130, -18, -128, -16, -114);
        ctx.bezierCurveTo(-16, -100, -30, -96, -40, -102);
        ctx.bezierCurveTo(-46, -108, -46, -118, -40, -124);
      }, '#0a181a');
      rim(() => { ctx.moveTo(-38, -124); ctx.bezierCurveTo(-28, -130, -18, -128, -16, -115); }, RIM_C, 1.6, 0.55);
      rim(() => { ctx.moveTo(-44, -122); ctx.bezierCurveTo(-48, -108, -45, -96, -40, -88); }, 'rgba(0,0,0,0.55)', 2.4, 0.8);
      rim(() => { ctx.moveTo(-42, -206); ctx.bezierCurveTo(-50, -184, -48, -156, -43, -134); }, RIM_C, 2.4, 0.7);
      rim(() => { ctx.moveTo(-48, -82); ctx.bezierCurveTo(-49, -62, -47, -44, -44, -31); }, RIM_C, 2.2, 0.6);
      rim(() => { ctx.moveTo(-10, -204); ctx.bezierCurveTo(-10, -178, -16, -152, -24, -126); ctx.bezierCurveTo(-28, -108, -22, -84, -16, -58); }, RIM_W, 1.8, 0.32);
      // манжета, подошва, носок
      fill(() => { ctx.moveTo(-46, -40); ctx.lineTo(-16, -38); ctx.lineTo(-13, -24); ctx.lineTo(-50, -24); }, '#071113');
      rim(() => { ctx.moveTo(-46, -39); ctx.lineTo(-17, -37); }, RIM_C, 1.4, 0.5);
      rim(() => { ctx.moveTo(-56, 0); ctx.lineTo(-10, 2); ctx.bezierCurveTo(6, 2, 11, -2, 10, -9); }, RIM_C, 1.8, 0.6);
      rim(() => { ctx.moveTo(-14, -32); ctx.bezierCurveTo(-8, -24, 4, -20, 9, -11); }, RIM_W, 2.4, 0.6);
      for (let i = 0; i < 4; i++) rim(() => { ctx.moveTo(-20 + i * 5, -22 + i * 1.6); ctx.lineTo(-14 + i * 5, -30 + i * 1.8); }, 'rgba(190,210,200,0.2)', 1, 0.7);
    }

    // ---------- торс / куртка ----------
    {
      const g = ctx.createLinearGradient(-30, -360, 52, -208);
      g.addColorStop(0, '#122426');
      g.addColorStop(0.42, '#0b1a1c');
      g.addColorStop(1, '#040a0b');
      fill(() => {
        ctx.moveTo(-30, -216);
        ctx.bezierCurveTo(-38, -248, -40, -284, -36, -318);
        ctx.bezierCurveTo(-32, -342, -20, -356, 4, -364);
        ctx.bezierCurveTo(24, -372, 46, -370, 58, -360);
        ctx.bezierCurveTo(68, -352, 74, -336, 72, -318);
        ctx.bezierCurveTo(68, -292, 58, -266, 50, -244);
        ctx.bezierCurveTo(46, -232, 44, -220, 42, -208);
        ctx.lineTo(-8, -214);
      }, g);
      // складки
      rim(() => { ctx.moveTo(30, -340); ctx.bezierCurveTo(42, -318, 48, -292, 46, -266); }, 'rgba(0,0,0,0.5)', 2.4, 0.75);
      rim(() => { ctx.moveTo(48, -302); ctx.bezierCurveTo(44, -288, 40, -276, 36, -266); }, 'rgba(0,0,0,0.45)', 2, 0.65);
      rim(() => { ctx.moveTo(56, -352); ctx.bezierCurveTo(68, -342, 72, -328, 71, -314); }, RIM_W, 2.4, 0.72);
      rim(() => { ctx.moveTo(72, -318); ctx.bezierCurveTo(69, -304, 65, -290, 60, -278); }, RIM_W, 1.8, 0.32);
      rim(() => { ctx.moveTo(-30, -218); ctx.bezierCurveTo(-38, -250, -40, -286, -36, -316); }, RIM_C, 1.8, 0.4);
      // полы куртки
      fill(() => {
        ctx.moveTo(-34, -230);
        ctx.bezierCurveTo(-46, -212, -58, -190, -64, -160);
        ctx.bezierCurveTo(-54, -155, -42, -161, -34, -173);
        ctx.bezierCurveTo(-26, -189, -16, -200, -8, -214);
        ctx.closePath();
      }, '#071113');
      rim(() => { ctx.moveTo(-34, -230); ctx.bezierCurveTo(-46, -212, -58, -190, -64, -160); }, RIM_C, 1.8, 0.44);
      fill(() => {
        ctx.moveTo(42, -222);
        ctx.bezierCurveTo(50, -206, 60, -188, 66, -168);
        ctx.bezierCurveTo(58, -162, 44, -168, 36, -180);
        ctx.bezierCurveTo(30, -194, 26, -210, 26, -222);
        ctx.closePath();
      }, '#071113');
      rim(() => { ctx.moveTo(42, -222); ctx.bezierCurveTo(50, -206, 60, -188, 66, -168); }, RIM_W, 2.2, 0.64);
      rim(() => { ctx.moveTo(30, -186); ctx.bezierCurveTo(44, -178, 56, -172, 64, -168); }, 'rgba(0,0,0,0.4)', 2, 0.6);
      // ремень
      rim(() => { ctx.moveTo(-32, -232); ctx.quadraticCurveTo(6, -220, 44, -218); }, '#030809', 12, 0.95);
      rim(() => { ctx.moveTo(-32, -235); ctx.quadraticCurveTo(6, -223, 44, -221); }, 'rgba(160,200,196,0.2)', 1.4, 0.8);
      fill(() => { rr(ctx, 12, -234, 16, 13, 3); }, '#0c181a');
      rim(() => { rr(ctx, 12, -234, 16, 13, 3); }, 'rgba(210,220,200,0.45)', 1.4, 0.85);
      // подсумок на поясе
      fill(() => { rr(ctx, -36, -246, 24, 28, 6); }, '#081415');
      rim(() => { rr(ctx, -36, -246, 24, 28, 6); }, 'rgba(160,200,196,0.2)', 1.4, 0.7);
      rim(() => { ctx.moveTo(-34, -235); ctx.lineTo(-14, -233); }, 'rgba(0,0,0,0.5)', 2, 0.7);
      // нож в ножнах
      ctx.save();
      ctx.translate(-14, -204);
      ctx.rotate(0.32);
      fill(() => { rr(ctx, -8, 0, 16, 46, 5); }, '#050c0d');
      rim(() => { ctx.moveTo(-7, 4); ctx.lineTo(-7, 42); }, 'rgba(160,200,196,0.25)', 1.4, 0.7);
      rim(() => { ctx.moveTo(7, 6); ctx.lineTo(7, 42); }, RIM_W2, 1.4, 0.6);
      fill(() => { rr(ctx, -6, -12, 12, 16, 3); }, '#0a1517');
      rim(() => { ctx.moveTo(-5, -10); ctx.lineTo(-5, 2); }, RIM_W, 1.4, 0.65);
      ctx.restore();
    }

    this._paintStalkerPack(ctx);
    this._paintStalkerGear(ctx);
  }

  _paintStalkerPack(ctx) {
    const RIM_C = 'rgba(150,214,214,0.62)';
    const RIM_W = 'rgba(255,182,108,0.84)';
    const RIM_W2 = 'rgba(255,160,86,0.42)';
    const RIM_CY = 'rgba(150,240,255,0.8)';
    const fill = (build, style) => {
      ctx.beginPath();
      build();
      ctx.closePath();
      ctx.fillStyle = style;
      ctx.fill();
    };
    const rim = (build, color, width, alpha = 1) => {
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.strokeStyle = color;
      ctx.lineWidth = width;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.beginPath();
      build();
      ctx.stroke();
      ctx.restore();
    };

    // ---------- лямки через плечи ----------
    rim(() => { ctx.moveTo(-26, -380); ctx.bezierCurveTo(-10, -368, 14, -352, 34, -330); }, '#050c0d', 12, 1);
    rim(() => { ctx.moveTo(-28, -382); ctx.bezierCurveTo(-12, -370, 12, -354, 32, -332); }, 'rgba(160,200,196,0.24)', 1.8, 0.75);
    rim(() => { ctx.moveTo(6, -374); ctx.bezierCurveTo(30, -366, 52, -352, 62, -334); }, '#050c0d', 10, 1);
    rim(() => { ctx.moveTo(8, -377); ctx.bezierCurveTo(32, -369, 54, -355, 64, -337); }, 'rgba(160,200,196,0.18)', 1.6, 0.7);

    // ---------- рюкзак ----------
    const bg = ctx.createLinearGradient(-100, -372, 16, -232);
    bg.addColorStop(0, '#1b3538');
    bg.addColorStop(0.35, '#112528');
    bg.addColorStop(0.72, '#081416');
    bg.addColorStop(1, '#040a0b');
    fill(() => {
      ctx.moveTo(-98, -366);
      ctx.quadraticCurveTo(-108, -358, -106, -338);
      ctx.lineTo(-102, -250);
      ctx.quadraticCurveTo(-100, -232, -84, -230);
      ctx.lineTo(2, -228);
      ctx.quadraticCurveTo(14, -230, 14, -246);
      ctx.lineTo(12, -356);
      ctx.quadraticCurveTo(10, -370, -6, -372);
      ctx.lineTo(-80, -374);
      ctx.quadraticCurveTo(-93, -374, -98, -366);
    }, bg);
    rim(() => { ctx.moveTo(-98, -366); ctx.quadraticCurveTo(-108, -358, -106, -338); ctx.lineTo(-102, -250); }, RIM_C, 2.6, 0.58);
    rim(() => { ctx.moveTo(-98, -366); ctx.quadraticCurveTo(-93, -374, -80, -374); ctx.lineTo(-6, -372); }, RIM_C, 3, 0.62);
    rim(() => { ctx.moveTo(14, -246); ctx.lineTo(12, -356); ctx.quadraticCurveTo(10, -370, -6, -372); }, RIM_W, 2.2, 0.55);
    // швы
    rim(() => { ctx.moveTo(-47, -368); ctx.bezierCurveTo(-49, -330, -49, -290, -46, -238); }, 'rgba(0,0,0,0.5)', 2, 0.75);
    rim(() => { ctx.moveTo(-46, -302); ctx.bezierCurveTo(-20, -300, 0, -302, 12, -306); }, 'rgba(0,0,0,0.42)', 1.8, 0.7);
    rim(() => { ctx.moveTo(-104, -300); ctx.bezierCurveTo(-80, -296, -58, -298, -34, -302); }, 'rgba(190,215,205,0.12)', 1.4, 0.7);
    // верхний клапан
    const fg = ctx.createLinearGradient(0, -376, 0, -336);
    fg.addColorStop(0, '#173034');
    fg.addColorStop(1, '#0c1c1e');
    fill(() => {
      ctx.moveTo(-102, -372);
      ctx.quadraticCurveTo(-104, -352, -94, -342);
      ctx.quadraticCurveTo(-40, -330, 8, -342);
      ctx.quadraticCurveTo(16, -352, 14, -370);
      ctx.quadraticCurveTo(-40, -380, -102, -372);
    }, fg);
    rim(() => { ctx.moveTo(-102, -372); ctx.quadraticCurveTo(-104, -352, -94, -342); ctx.quadraticCurveTo(-40, -330, 8, -342); ctx.quadraticCurveTo(16, -352, 14, -370); }, RIM_C, 2.2, 0.55);
    rim(() => { ctx.moveTo(-94, -342); ctx.quadraticCurveTo(-40, -330, 8, -342); }, 'rgba(0,0,0,0.5)', 2, 0.7);
    // пряжки клапана
    for (const bx of [-74, -22]) {
      fill(() => { rr(ctx, bx - 6, -348, 12, 14, 2); }, '#0b1719');
      rim(() => { rr(ctx, bx - 6, -348, 12, 14, 2); }, 'rgba(200,215,200,0.35)', 1.4, 0.8);
      fill(() => { ctx.arc(bx, -341, 2, 0, TAU); }, 'rgba(200,210,190,0.5)');
    }
    // стяжки
    for (const sx of [-76, -16]) {
      rim(() => { ctx.moveTo(sx, -366); ctx.bezierCurveTo(sx + 2, -330, sx + 2, -280, sx, -238); }, '#030809', 7, 0.9);
      rim(() => { ctx.moveTo(sx - 2, -366); ctx.bezierCurveTo(sx, -330, sx, -280, sx - 2, -238); }, 'rgba(160,200,196,0.16)', 1.2, 0.8);
      fill(() => { rr(ctx, sx - 7, -292, 14, 10, 2); }, '#0c181a');
      rim(() => { rr(ctx, sx - 7, -292, 14, 10, 2); }, 'rgba(200,215,200,0.3)', 1.2, 0.8);
    }
    // накладной карман
    fill(() => { rr(ctx, -90, -318, 48, 52, 9); }, '#071214');
    rim(() => { rr(ctx, -90, -318, 48, 52, 9); }, 'rgba(160,200,196,0.18)', 1.6, 0.7);
    rim(() => { ctx.moveTo(-88, -300); ctx.quadraticCurveTo(-66, -292, -44, -300); }, 'rgba(0,0,0,0.45)', 2, 0.7);
    fill(() => { rr(ctx, -72, -296, 14, 9, 2); }, '#0c181a');
    rim(() => { rr(ctx, -72, -296, 14, 9, 2); }, 'rgba(210,220,200,0.34)', 1.2, 0.8);
    // боковой карман
    fill(() => { rr(ctx, -104, -300, 20, 36, 7); }, '#0a1719');
    rim(() => { rr(ctx, -104, -300, 20, 36, 7); }, 'rgba(160,200,196,0.18)', 1.4, 0.65);
    rim(() => { ctx.moveTo(-102, -284); ctx.lineTo(-86, -282); }, 'rgba(0,0,0,0.5)', 2, 0.7);
    // нижний валик
    const rb = ctx.createLinearGradient(0, -246, 0, -222);
    rb.addColorStop(0, '#122528');
    rb.addColorStop(1, '#061011');
    fill(() => { rr(ctx, -94, -246, 84, 20, 9); }, rb);
    rim(() => { ctx.moveTo(-92, -245); ctx.quadraticCurveTo(-50, -250, -12, -244); }, RIM_C, 1.8, 0.5);
    for (const sx of [-72, -26]) rim(() => { ctx.moveTo(sx, -246); ctx.lineTo(sx, -226); }, '#030809', 3.4, 0.95);
    // заплата и эмблема «солнца»
    fill(() => { rr(ctx, -78, -336, 28, 17, 3); }, 'rgba(72,86,56,0.75)');
    rim(() => { rr(ctx, -78, -336, 28, 17, 3); }, 'rgba(255,182,108,0.35)', 1.2, 0.8);
    ctx.save();
    ctx.translate(-26, -326);
    ctx.strokeStyle = 'rgba(255,186,112,0.55)';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.arc(0, 0, 5.5, 0, TAU);
    ctx.stroke();
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * TAU;
      ctx.beginPath();
      ctx.moveTo(Math.cos(a) * 8, Math.sin(a) * 8);
      ctx.lineTo(Math.cos(a) * 11.5, Math.sin(a) * 11.5);
      ctx.stroke();
    }
    ctx.restore();

    // ---------- спальник сверху ----------
    ctx.save();
    ctx.translate(-42, -390);
    ctx.rotate(-0.06);
    const brg = ctx.createLinearGradient(0, -20, 0, 18);
    brg.addColorStop(0, '#24403f');
    brg.addColorStop(0.4, '#142b2d');
    brg.addColorStop(1, '#061011');
    fill(() => { rr(ctx, -60, -19, 118, 36, 17); }, brg);
    rim(() => { ctx.moveTo(-58, -17); ctx.quadraticCurveTo(-4, -23, 52, -17); }, RIM_C, 2.4, 0.62);
    rim(() => { ctx.moveTo(52, -17); ctx.quadraticCurveTo(59, -6, 56, 10); }, RIM_W, 2.2, 0.6);
    ctx.strokeStyle = 'rgba(0,0,0,0.6)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.ellipse(-58, 0, 8, 17, 0, 0, TAU);
    ctx.stroke();
    ctx.beginPath();
    ctx.ellipse(-58, 0, 4.5, 9, 0, 0.4, 5.2);
    ctx.stroke();
    for (const sx of [-24, 24]) {
      rim(() => { ctx.moveTo(sx, -18); ctx.lineTo(sx, 17); }, '#030809', 5, 0.95);
      rim(() => { ctx.moveTo(sx - 2, -18); ctx.lineTo(sx - 2, 17); }, 'rgba(180,210,200,0.25)', 1.2, 0.8);
    }
    ctx.restore();

    // ---------- антенна рации (слева от рюкзака) ----------
    rim(() => { ctx.moveTo(-94, -384); ctx.bezierCurveTo(-102, -412, -108, -438, -119, -462); }, '#040a0b', 2.8, 1);
    rim(() => { ctx.moveTo(-92.6, -384); ctx.bezierCurveTo(-100.6, -412, -106.6, -438, -117.6, -462); }, RIM_C, 1.2, 0.68);
    fill(() => { ctx.arc(-119, -463, 2.8, 0, TAU); }, '#0a1415');
    fill(() => { rr(ctx, -99, -388, 15, 12, 3); }, '#0a1517');
    rim(() => { rr(ctx, -99, -388, 15, 12, 3); }, 'rgba(160,200,196,0.26)', 1.2, 0.8);
    // рация с диодом
    fill(() => { rr(ctx, -6, -356, 16, 22, 3); }, '#081315');
    rim(() => { rr(ctx, -6, -356, 16, 22, 3); }, 'rgba(160,200,196,0.25)', 1.2, 0.8);
    glow(ctx, 4, -348, 9, [
      [0, 'rgba(255,120,90,0.9)'],
      [0.4, 'rgba(255,90,70,0.35)'],
      [1, 'rgba(255,80,60,0)'],
    ], 1, 1, 'lighter');
    fill(() => { ctx.arc(4, -348, 1.8, 0, TAU); }, 'rgba(255,210,190,0.95)');

    // ---------- подвешенный фонарик-артефакт ----------
    rim(() => { ctx.moveTo(-96, -250); ctx.quadraticCurveTo(-100, -240, -90, -234); }, '#030809', 2.6, 0.95);
    const lg = ctx.createLinearGradient(0, -236, 0, -210);
    lg.addColorStop(0, '#132a2b');
    lg.addColorStop(1, '#071213');
    fill(() => { rr(ctx, -98, -236, 18, 26, 5); }, lg);
    rim(() => { rr(ctx, -98, -236, 18, 26, 5); }, 'rgba(255,186,112,0.55)', 1.4, 0.75);
    glow(ctx, -89, -222, 32, [
      [0, 'rgba(255,206,140,0.78)'],
      [0.35, 'rgba(255,166,90,0.42)'],
      [1, 'rgba(255,140,70,0)'],
    ], 1, 1, 'lighter');
    fill(() => { ctx.ellipse(-89, -222, 4.6, 7.5, 0, 0, TAU); }, 'rgba(255,236,196,0.95)');
    for (const lx of [-94, -89, -84]) rim(() => { ctx.moveTo(lx, -234); ctx.lineTo(lx, -212); }, 'rgba(5,10,11,0.8)', 1.4, 0.85);
    fill(() => { rr(ctx, -100, -238, 22, 5, 2); }, '#081315');
    rim(() => { ctx.moveTo(-100, -237); ctx.lineTo(-78, -237); }, 'rgba(255,186,112,0.4)', 1.2, 0.8);

    // ---------- капюшон / голова ----------
    {
      // воротник-шарф
      fill(() => {
        ctx.moveTo(-22, -360);
        ctx.bezierCurveTo(-4, -350, 24, -345, 48, -349);
        ctx.bezierCurveTo(62, -351, 72, -358, 76, -368);
        ctx.bezierCurveTo(58, -358, 28, -355, 6, -359);
        ctx.closePath();
      }, '#0b1a1c');
      rim(() => { ctx.moveTo(-22, -360); ctx.bezierCurveTo(-4, -350, 24, -345, 48, -349); }, RIM_C, 2, 0.5);
      rim(() => { ctx.moveTo(76, -368); ctx.bezierCurveTo(68, -360, 56, -356, 44, -353); }, RIM_W, 1.8, 0.62);

      // капюшон: макушка и надвинутый козырёк; лицо — в профиль
      const hg = ctx.createLinearGradient(-28, -430, 56, -352);
      hg.addColorStop(0, '#183539');
      hg.addColorStop(0.38, '#0e2528');
      hg.addColorStop(0.75, '#071618');
      hg.addColorStop(1, '#030809');
      fill(() => {
        ctx.moveTo(-10, -352);
        ctx.bezierCurveTo(-26, -360, -33, -378, -28, -396);
        ctx.bezierCurveTo(-24, -411, -12, -421, 2, -427);
        ctx.bezierCurveTo(10, -431, 20, -432, 28, -430);
        ctx.bezierCurveTo(40, -427, 50, -421, 58, -412);
        ctx.bezierCurveTo(64, -406, 66, -400, 62, -394);
        ctx.bezierCurveTo(58, -386, 52, -378, 46, -370);
        ctx.bezierCurveTo(44, -364, 40, -358, 32, -355);
        ctx.bezierCurveTo(20, -350, 4, -348, -10, -352);
      }, hg);
      // «хвост»/сборка капюшона сзади
      fill(() => {
        ctx.moveTo(-18, -404);
        ctx.bezierCurveTo(-30, -402, -40, -394, -42, -380);
        ctx.bezierCurveTo(-36, -380, -28, -386, -20, -392);
        ctx.closePath();
      }, '#0a1d20');
      rim(() => { ctx.moveTo(-18, -404); ctx.bezierCurveTo(-30, -402, -40, -394, -42, -380); }, RIM_C, 2, 0.58);
      // тёмный проём лица
      fill(() => {
        ctx.moveTo(50, -410);
        ctx.bezierCurveTo(62, -410, 70, -402, 72, -392);
        ctx.bezierCurveTo(72, -382, 66, -374, 58, -370);
        ctx.bezierCurveTo(52, -368, 46, -372, 44, -380);
        ctx.bezierCurveTo(44, -392, 44, -402, 46, -408);
        ctx.closePath();
      }, '#030708');
      // лицо в профиль: лоб, нос, скула, подбородок
      const fg3 = ctx.createLinearGradient(54, -410, 84, -368);
      fg3.addColorStop(0, '#2a4446');
      fg3.addColorStop(0.45, '#1a3033');
      fg3.addColorStop(1, '#0a181a');
      fill(() => {
        ctx.moveTo(56, -408);
        ctx.bezierCurveTo(64, -410, 72, -406, 76, -400);
        ctx.lineTo(83, -392);
        ctx.lineTo(79, -387);
        ctx.lineTo(82, -381);
        ctx.bezierCurveTo(82, -375, 78, -369, 70, -366);
        ctx.bezierCurveTo(64, -364, 58, -366, 54, -370);
        ctx.bezierCurveTo(50, -378, 50, -392, 52, -400);
        ctx.closePath();
      }, fg3);
      // тёплый контур профиля
      rim(() => { ctx.moveTo(62, -408); ctx.bezierCurveTo(70, -407, 75, -403, 76, -400); ctx.lineTo(83, -392); ctx.lineTo(79, -387); ctx.lineTo(82, -381); ctx.bezierCurveTo(82, -375, 78, -369, 70, -366); }, RIM_W, 2.6, 0.92);
      rim(() => { ctx.moveTo(76, -399); ctx.lineTo(82, -392); }, 'rgba(255,214,160,0.9)', 1.6, 0.9);
      // очки-визор
      fill(() => { ctx.ellipse(67, -401, 9.5, 7, -0.3, 0, TAU); }, '#061012');
      rim(() => { ctx.arc(67, -401, 9.5, Math.PI * 1.02, Math.PI * 1.84); }, 'rgba(190,226,220,0.55)', 1.8, 0.9);
      fill(() => { ctx.ellipse(68.4, -401.4, 6.2, 4.4, -0.3, 0, TAU); }, '#123136');
      fill(() => { ctx.ellipse(70, -402, 2.6, 1.9, -0.34, 0, TAU); }, 'rgba(196,248,252,0.96)');
      glow(ctx, 70, -402, 11, [
        [0, 'rgba(160,238,250,0.75)'],
        [1, 'rgba(100,210,235,0)'],
      ], 1, 1, 'lighter');
      // ремень очков
      rim(() => { ctx.moveTo(56, -407); ctx.bezierCurveTo(42, -414, 20, -417, 2, -416); }, 'rgba(3,8,9,0.94)', 5.4, 0.94);
      rim(() => { ctx.moveTo(56, -409); ctx.bezierCurveTo(42, -416, 20, -419, 2, -418); }, 'rgba(160,200,196,0.24)', 1.2, 0.7);
      // фильтр респиратора
      ctx.save();
      ctx.translate(76, -379);
      ctx.rotate(0.25);
      fill(() => { rr(ctx, -8, -9, 17, 19, 6); }, '#071012');
      rim(() => { ctx.moveTo(8, -7); ctx.quadraticCurveTo(11.6, 0.6, 8.2, 8.4); }, RIM_W, 2, 0.8);
      for (let i = 0; i < 3; i++) rim(() => { ctx.moveTo(-5, -4.4 + i * 4); ctx.lineTo(5, -4.4 + i * 4); }, 'rgba(170,206,200,0.34)', 1.2, 0.85);
      fill(() => { ctx.arc(0.6, 10, 3.4, 0, TAU); }, '#0a1719');
      rim(() => { ctx.arc(0.6, 10, 3.4, 0.2, Math.PI * 1.3); }, RIM_W, 1.3, 0.65);
      ctx.restore();
      // шланг к воротнику
      rim(() => { ctx.moveTo(76, -369); ctx.bezierCurveTo(68, -360, 56, -355, 44, -353); }, 'rgba(3,8,9,0.94)', 4.8, 0.92);
      // козырёк поверх визора
      fill(() => {
        ctx.moveTo(42, -419);
        ctx.bezierCurveTo(54, -422, 66, -416, 74, -407);
        ctx.bezierCurveTo(76, -403, 75, -398, 72, -394);
        ctx.bezierCurveTo(70, -401, 64, -409, 54, -413);
        ctx.closePath();
      }, '#081719');
      rim(() => { ctx.moveTo(42, -419); ctx.bezierCurveTo(54, -422, 66, -416, 74, -407); }, RIM_W, 2.4, 0.82);
      // складки и швы капюшона
      rim(() => { ctx.moveTo(24, -428); ctx.bezierCurveTo(12, -417, 2, -402, -2, -386); }, 'rgba(0,0,0,0.55)', 2.4, 0.75);
      rim(() => { ctx.moveTo(14, -424); ctx.bezierCurveTo(3, -413, -6, -399, -10, -383); }, 'rgba(180,214,210,0.16)', 1.6, 0.75);
      rim(() => { ctx.moveTo(-2, -420); ctx.bezierCurveTo(-12, -408, -18, -394, -19, -378); }, 'rgba(0,0,0,0.4)', 2, 0.6);
      // контуры капюшона
      rim(() => { ctx.moveTo(-10, -352); ctx.bezierCurveTo(-26, -360, -33, -378, -28, -396); ctx.bezierCurveTo(-24, -411, -12, -421, 2, -427); ctx.bezierCurveTo(10, -431, 20, -432, 28, -430); }, RIM_C, 2.8, 0.76);
      rim(() => { ctx.moveTo(28, -430); ctx.bezierCurveTo(40, -427, 50, -421, 58, -412); }, RIM_W, 2.8, 0.88);
      rim(() => { ctx.moveTo(58, -412); ctx.bezierCurveTo(64, -406, 66, -400, 62, -394); ctx.bezierCurveTo(58, -386, 52, -378, 46, -370); }, RIM_W, 2.2, 0.6);
      // мокрый блик
      rim(() => { ctx.moveTo(10, -427); ctx.quadraticCurveTo(28, -427, 44, -418); }, 'rgba(220,244,242,0.5)', 1.8, 0.78);
      // заплата
      fill(() => { rr(ctx, -8, -408, 13, 9, 2); }, 'rgba(72,86,56,0.65)');
      rim(() => { rr(ctx, -8, -408, 13, 9, 2); }, 'rgba(255,182,108,0.3)', 1, 0.8);
    }
  }

  _paintStalkerGear(ctx) {
    const RIM_W = 'rgba(255,182,108,0.84)';
    const RIM_W2 = 'rgba(255,160,86,0.42)';
    const RIM_CY = 'rgba(150,240,255,0.8)';
    const fill = (build, style) => {
      ctx.beginPath();
      build();
      ctx.closePath();
      ctx.fillStyle = style;
      ctx.fill();
    };
    const rim = (build, color, width, alpha = 1) => {
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.strokeStyle = color;
      ctx.lineWidth = width;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.beginPath();
      build();
      ctx.stroke();
      ctx.restore();
    };

    // ================= ПРАВАЯ РУКА + ВИНТОВКА =================
    // наплечник
    fill(() => {
      ctx.moveTo(54, -358);
      ctx.bezierCurveTo(66, -366, 82, -360, 88, -344);
      ctx.bezierCurveTo(84, -334, 72, -330, 62, -334);
      ctx.bezierCurveTo(54, -340, 50, -350, 54, -358);
      ctx.closePath();
    }, '#0f2225');
    rim(() => { ctx.moveTo(56, -358); ctx.bezierCurveTo(68, -365, 82, -360, 88, -344); }, RIM_W, 2.6, 0.78);
    rim(() => { ctx.moveTo(54, -356); ctx.bezierCurveTo(52, -346, 56, -338, 62, -334); }, 'rgba(150,214,214,0.4)', 1.8, 0.6);
    // рукав
    {
      const g = ctx.createLinearGradient(58, -360, 112, -258);
      g.addColorStop(0, '#132a2d');
      g.addColorStop(0.5, '#0a181a');
      g.addColorStop(1, '#040a0b');
      fill(() => {
        ctx.moveTo(58, -360);
        ctx.bezierCurveTo(82, -350, 100, -322, 106, -296);
        ctx.bezierCurveTo(110, -282, 108, -268, 98, -258);
        ctx.lineTo(82, -262);
        ctx.bezierCurveTo(84, -278, 80, -296, 68, -318);
        ctx.lineTo(54, -338);
        ctx.closePath();
      }, g);
      rim(() => { ctx.moveTo(58, -360); ctx.bezierCurveTo(82, -350, 100, -322, 106, -294); }, RIM_W, 2.8, 0.82);
      rim(() => { ctx.moveTo(68, -318); ctx.bezierCurveTo(80, -300, 86, -282, 84, -262); }, 'rgba(0,0,0,0.45)', 2.2, 0.7);
      rim(() => { ctx.moveTo(80, -334); ctx.lineTo(93, -312); }, 'rgba(0,0,0,0.4)', 1.8, 0.6);
      rim(() => { ctx.moveTo(66, -352); ctx.bezierCurveTo(82, -342, 94, -322, 100, -300); }, 'rgba(220,240,236,0.18)', 1.6, 0.7);
      fill(() => { rr(ctx, 82, -279, 20, 12, 4); }, '#0a1719');
      rim(() => { rr(ctx, 82, -279, 20, 12, 4); }, 'rgba(160,200,196,0.22)', 1.2, 0.7);
    }
    // ремень винтовки через плечо
    rim(() => { ctx.moveTo(74, -350); ctx.bezierCurveTo(86, -320, 94, -294, 92, -272); }, '#030809', 7, 0.95);
    rim(() => { ctx.moveTo(76, -350); ctx.bezierCurveTo(88, -320, 96, -294, 94, -274); }, 'rgba(160,200,196,0.2)', 1.2, 0.8);

    // винтовка (локальные координаты: +x — дуло)
    ctx.save();
    ctx.translate(96, -264);
    ctx.rotate(-0.7);
    // приклад
    fill(() => {
      ctx.moveTo(-80, -6);
      ctx.lineTo(-82, 22);
      ctx.lineTo(-54, 24);
      ctx.lineTo(-40, 14);
      ctx.lineTo(-14, 18);
      ctx.lineTo(-2, 10);
      ctx.lineTo(-6, -8);
      ctx.lineTo(-30, -12);
      ctx.lineTo(-62, -10);
      ctx.closePath();
    }, '#0b1517');
    fill(() => { rr(ctx, -60, 0, 22, 8, 3); }, '#030708');
    rim(() => { ctx.moveTo(-64, -10); ctx.lineTo(-30, -12); ctx.lineTo(-6, -8); }, RIM_W, 2, 0.72);
    rim(() => { ctx.moveTo(-80, -6); ctx.lineTo(-82, 22); }, RIM_W, 2.2, 0.55);
    rim(() => { ctx.moveTo(-80, 22); ctx.lineTo(-54, 24); ctx.lineTo(-40, 14); }, 'rgba(0,0,0,0.65)', 3, 0.8);
    // ствольная коробка
    fill(() => { rr(ctx, -8, -11, 58, 22, 3); }, '#0d191b');
    rim(() => { ctx.moveTo(-6, -10); ctx.lineTo(48, -10); }, RIM_W, 1.8, 0.62);
    rim(() => { rr(ctx, -8, -11, 58, 22, 3); }, 'rgba(180,212,204,0.16)', 1.4, 0.9);
    fill(() => { rr(ctx, 14, -7, 20, 8, 2); }, '#071113');
    fill(() => { rr(ctx, 26, -15, 9, 5, 2); }, '#081315');
    fill(() => { ctx.arc(37, -12.5, 3.4, 0, TAU); }, '#0a1719');
    rim(() => { ctx.arc(37, -12.5, 3.4, Math.PI * 1.1, Math.PI * 1.9); }, RIM_W, 1.2, 0.65);
    // пистолетная рукоять
    fill(() => { ctx.moveTo(-4, 10); ctx.lineTo(12, 10); ctx.lineTo(22, 38); ctx.lineTo(9, 40); ctx.lineTo(-4, 22); ctx.closePath(); }, '#0a1517');
    rim(() => { ctx.moveTo(12, 10); ctx.lineTo(22, 38); }, RIM_W, 1.6, 0.5);
    // спусковая скоба
    rim(() => { ctx.moveTo(2, 14); ctx.quadraticCurveTo(8, 27, 18, 22); }, '#030809', 3, 0.95);
    // магазин
    fill(() => {
      ctx.moveTo(18, 10);
      ctx.lineTo(33, 10);
      ctx.bezierCurveTo(40, 22, 38, 40, 29, 47);
      ctx.lineTo(12, 43);
      ctx.bezierCurveTo(17, 31, 17, 18, 18, 10);
      ctx.closePath();
    }, '#0f1c1e');
    rim(() => { ctx.moveTo(33, 10); ctx.bezierCurveTo(40, 22, 38, 40, 29, 47); }, RIM_W, 1.8, 0.62);
    rim(() => { ctx.moveTo(18, 22); ctx.bezierCurveTo(26, 24, 32, 28, 35, 34); }, 'rgba(0,0,0,0.45)', 2, 0.7);
    // цевьё
    fill(() => { rr(ctx, 48, -8, 58, 17, 4); }, '#0d1a1c');
    rim(() => { ctx.moveTo(48, -7); ctx.lineTo(106, -7); }, RIM_W, 1.8, 0.6);
    fill(() => { rr(ctx, 56, -4, 11, 4, 1.5); }, '#050b0c');
    fill(() => { rr(ctx, 72, -4, 11, 4, 1.5); }, '#050b0c');
    fill(() => { rr(ctx, 88, -4, 11, 4, 1.5); }, '#050b0c');
    // газовая трубка и ствол
    fill(() => { rr(ctx, 106, -10, 32, 5, 2); }, '#081214');
    fill(() => { rr(ctx, 106, -3, 52, 6, 2); }, '#081214');
    rim(() => { ctx.moveTo(106, -2.6); ctx.lineTo(158, -2.6); }, RIM_W, 1.4, 0.6);
    // мушка
    fill(() => { rr(ctx, 146, -18, 4, 11, 1); }, '#081214');
    fill(() => { rr(ctx, 141, -13, 14, 3, 1); }, '#081214');
    // дульный тормоз
    fill(() => { rr(ctx, 158, -6, 15, 12, 2.5); }, '#0b1517');
    fill(() => { rr(ctx, 161, -4, 3, 8, 1); }, '#030708');
    fill(() => { rr(ctx, 166, -4, 3, 8, 1); }, '#030708');
    rim(() => { ctx.moveTo(158, -5.5); ctx.lineTo(173, -5.5); }, RIM_W, 1.5, 0.66);
    // подствольный фонарь
    fill(() => { rr(ctx, 100, 8, 24, 10, 4); }, '#0a1517');
    rim(() => { ctx.moveTo(100, 9); ctx.lineTo(124, 9); }, 'rgba(180,212,204,0.24)', 1.2, 0.8);
    fill(() => { ctx.arc(125, 13, 4.4, 0, TAU); }, '#1a2a28');
    fill(() => { ctx.arc(125.6, 13, 3, 0, TAU); }, 'rgba(255,238,200,0.92)');
    glow(ctx, 126, 13, 12, [
      [0, 'rgba(255,238,205,0.9)'],
      [0.4, 'rgba(255,200,140,0.35)'],
      [1, 'rgba(255,180,120,0)'],
    ], 1, 1, 'lighter');
    // оптика
    fill(() => { rr(ctx, 26, -15, 6, 6, 1); }, '#0a1517');
    fill(() => { rr(ctx, 46, -15, 6, 6, 1); }, '#0a1517');
    fill(() => { rr(ctx, 12, -31, 66, 14, 5); }, '#0a1517');
    fill(() => { rr(ctx, 72, -35, 13, 22, 5); }, '#0c191b');
    fill(() => { rr(ctx, 5, -29, 9, 11, 3); }, '#0a1517');
    rim(() => { ctx.moveTo(14, -29.6); ctx.lineTo(74, -29.6); }, RIM_W, 1.8, 0.7);
    rim(() => { ctx.moveTo(72, -34); ctx.quadraticCurveTo(86, -34, 86, -24); }, RIM_W, 1.8, 0.72);
    rim(() => { ctx.moveTo(73, 13); ctx.lineTo(52, 13); }, 'rgba(0,0,0,0.6)', 2, 0.7);
    fill(() => { ctx.arc(81, -24, 4.4, 0, TAU); }, '#0d2426');
    fill(() => { ctx.arc(81, -24, 2.6, 0, TAU); }, 'rgba(170,240,250,0.9)');
    glow(ctx, 81, -24, 8, [
      [0, 'rgba(170,240,250,0.7)'],
      [1, 'rgba(120,220,240,0)'],
    ], 1, 1, 'lighter');
    // блик на цевье
    rim(() => { ctx.moveTo(52, 6); ctx.lineTo(100, 6); }, 'rgba(0,0,0,0.5)', 2.4, 0.7);
    ctx.restore();

    // кисть на рукояти
    fill(() => { ctx.ellipse(100, -266, 14, 16, -0.55, 0, TAU); }, '#0a1618');
    rim(() => { ctx.moveTo(108, -277); ctx.bezierCurveTo(120, -268, 118, -252, 107, -249); }, RIM_W, 2.4, 0.78);
    rim(() => { ctx.moveTo(94, -280); ctx.bezierCurveTo(106, -278, 114, -270, 114, -260); }, 'rgba(0,0,0,0.55)', 2.4, 0.7);
    for (let i = 0; i < 3; i++) {
      rim(() => { ctx.moveTo(90 + i * 5.5, -274 + i * 1.4); ctx.quadraticCurveTo(101 + i * 5.5, -270 + i * 1.4, 100 + i * 5.5, -259 + i * 1.4); }, 'rgba(0,0,0,0.62)', 2.4, 0.85);
      rim(() => { ctx.moveTo(92 + i * 5.5, -275 + i * 1.4); ctx.quadraticCurveTo(102 + i * 5.5, -270 + i * 1.4, 102 + i * 5.5, -261 + i * 1.4); }, 'rgba(255,186,116,0.4)', 1.3, 0.6);
    }

    // ================= ЛЕВАЯ РУКА + ДЕТЕКТОР =================
    {
      const g = ctx.createLinearGradient(-44, -350, 44, -238);
      g.addColorStop(0, '#122629');
      g.addColorStop(0.5, '#0a181a');
      g.addColorStop(1, '#040b0c');
      fill(() => {
        ctx.moveTo(-22, -352);
        ctx.bezierCurveTo(-38, -338, -46, -314, -42, -296);
        ctx.bezierCurveTo(-38, -280, -24, -266, 2, -256);
        ctx.lineTo(24, -244);
        ctx.lineTo(38, -256);
        ctx.lineTo(18, -270);
        ctx.bezierCurveTo(-2, -280, -14, -290, -14, -302);
        ctx.bezierCurveTo(-14, -320, -8, -340, 4, -356);
        ctx.closePath();
      }, g);
      rim(() => { ctx.moveTo(-34, -338); ctx.bezierCurveTo(-44, -316, -41, -296, -33, -282); }, 'rgba(150,214,214,0.55)', 2.2, 0.62);
      rim(() => { ctx.moveTo(-28, -274); ctx.bezierCurveTo(-12, -262, 6, -252, 24, -244); }, RIM_CY, 2.6, 0.68);
      rim(() => { ctx.moveTo(-24, -260); ctx.bezierCurveTo(-10, -252, 6, -244, 22, -238); }, 'rgba(0,0,0,0.5)', 2, 0.7);
      rim(() => { ctx.moveTo(-10, -318); ctx.bezierCurveTo(-14, -306, -14, -294, -10, -282); }, 'rgba(0,0,0,0.45)', 2, 0.65);
      rim(() => { ctx.moveTo(-20, -300); ctx.quadraticCurveTo(-4, -294, 12, -288); }, 'rgba(0,0,0,0.45)', 2, 0.6);
      fill(() => { rr(ctx, 18, -260, 24, 13, 4); }, '#0a1719');
      rim(() => { rr(ctx, 18, -260, 24, 13, 4); }, 'rgba(160,200,196,0.26)', 1.2, 0.7);
    }
    // кисть (ладонь под детектором)
    fill(() => { ctx.ellipse(44, -249, 13, 12, 0.25, 0, TAU); }, '#0a1618');
    rim(() => { ctx.moveTo(36, -238); ctx.quadraticCurveTo(52, -235, 56, -246); }, RIM_CY, 2.2, 0.68);

    // детектор «Отклик»
    ctx.save();
    ctx.translate(58, -250);
    ctx.rotate(-0.08);
    // подсветка от экрана на корпус и руку
    glow(ctx, 0, -4, 40, [
      [0, 'rgba(140,238,252,0.34)'],
      [0.4, 'rgba(80,200,225,0.16)'],
      [1, 'rgba(40,130,160,0)'],
    ], 1, 1, 'lighter');
    // корпус
    const dg = ctx.createLinearGradient(-18, -24, 18, 24);
    dg.addColorStop(0, '#1c3234');
    dg.addColorStop(0.4, '#0e1e20');
    dg.addColorStop(1, '#050c0d');
    fill(() => { rr(ctx, -18, -24, 36, 48, 6); }, dg);
    rim(() => { ctx.moveTo(-16, -22); ctx.lineTo(13, -22); }, 'rgba(200,240,240,0.6)', 2.2, 0.78);
    rim(() => { ctx.moveTo(17, -21); ctx.lineTo(17, 20); }, RIM_CY, 2, 0.6);
    rim(() => { rr(ctx, -18, -24, 36, 48, 6); }, 'rgba(150,220,225,0.3)', 1.2, 0.8);
    // экран
    fill(() => { rr(ctx, -13, -19, 26, 23, 2.5); }, '#04090a');
    const scg = ctx.createLinearGradient(0, -17, 0, 2);
    scg.addColorStop(0, '#e6feff');
    scg.addColorStop(0.45, '#8ff0ff');
    scg.addColorStop(1, '#35b6d4');
    fill(() => { rr(ctx, -11, -17, 22, 19, 1.8); }, scg);
    // осциллограмма/шкала
    ctx.strokeStyle = 'rgba(6,42,52,0.8)';
    ctx.lineWidth = 1.3;
    ctx.beginPath();
    ctx.moveTo(-9, -7);
    ctx.lineTo(-5, -11);
    ctx.lineTo(-2, -6);
    ctx.lineTo(2, -14);
    ctx.lineTo(5, -5);
    ctx.lineTo(9, -8);
    ctx.stroke();
    fill(() => { ctx.arc(7, -3, 1.5, 0, TAU); }, 'rgba(8,44,54,0.9)');
    glow(ctx, 0, -8, 16, [
      [0, 'rgba(190,250,255,0.8)'],
      [0.4, 'rgba(100,220,240,0.36)'],
      [1, 'rgba(60,160,190,0)'],
    ], 1, 1, 'lighter');
    // кнопки и динамик
    fill(() => { ctx.arc(-9, 9, 2.6, 0, TAU); }, '#0b191b');
    rim(() => { ctx.arc(-9, 9, 2.6, Math.PI * 1.1, Math.PI * 1.9); }, 'rgba(180,230,235,0.55)', 1.1, 0.8);
    fill(() => { ctx.arc(-1, 10, 2.2, 0, TAU); }, '#0b191b');
    fill(() => { ctx.arc(6, 10, 2.2, 0, TAU); }, '#0b191b');
    for (let i = 0; i < 3; i++) rim(() => { ctx.moveTo(-11, 15 + i * 2.4); ctx.lineTo(11, 15 + i * 2.4); }, 'rgba(0,0,0,0.65)', 1.4, 0.8);
    // антенна
    rim(() => { ctx.moveTo(11, -24); ctx.bezierCurveTo(17, -38, 15, -52, 7, -66); }, '#040a0b', 3, 1);
    rim(() => { ctx.moveTo(12.4, -25); ctx.bezierCurveTo(18, -38, 16.4, -52, 8.4, -66); }, RIM_CY, 1.2, 0.7);
    fill(() => { ctx.arc(7, -67, 2.6, 0, TAU); }, '#0a1719');
    rim(() => { ctx.arc(7, -67, 2.6, Math.PI * 1.1, Math.PI * 1.9); }, RIM_CY, 1.1, 0.7);
    // ремешок
    rim(() => { ctx.moveTo(-16, 22); ctx.bezierCurveTo(-26, 28, -32, 38, -28, 48); }, '#030809', 3.4, 0.95);
    // пальцы поверх корпуса
    for (let i = 0; i < 3; i++) {
      rim(() => { ctx.moveTo(-20 + i * 1.6, -10 + i * 6.8); ctx.quadraticCurveTo(-12 + i * 1.6, -7 + i * 6.8, -9 + i * 1.6, 0 + i * 6.8); }, '#0a1618', 6.4, 0.95);
      rim(() => { ctx.moveTo(-20 + i * 1.6, -10 + i * 6.8); ctx.quadraticCurveTo(-12 + i * 1.6, -7 + i * 6.8, -9 + i * 1.6, 0 + i * 6.8); }, 'rgba(160,240,252,0.46)', 1.3, 0.72);
    }
    ctx.restore();
    // голубая подсветка снизу на куртке/рюкзаке
    glow(ctx, 34, -238, 40, [
      [0, 'rgba(120,230,250,0.22)'],
      [0.5, 'rgba(70,180,210,0.09)'],
      [1, 'rgba(40,120,150,0)'],
    ], 1, 1, 'lighter');
  }

  _paintFgReeds(ctx, L) {
    const { w, h } = L;
    const reeds = (cx, baseY, hgt, seed, n) => {
      const r = mulberry32(seed);
      for (let i = 0; i < n; i++) {
        const off = (r() - 0.5) * hgt * 0.62;
        const len = hgt * (0.55 + r() * 0.55);
        const lean = -0.1 + (r() - 0.5) * 0.34;
        const x = cx + off;
        const tipX = x + lean * len;
        const tipY = baseY - len;
        ctx.save();
        this._drawBlade(ctx, x, baseY, len, lean, Math.max(1.4, hgt * 0.009 + r() * 1.8), '#030809', r() > 0.35 ? 'rgba(255,176,100,0.34)' : 'rgba(150,200,196,0.24)', 1.2);
        if (r() > 0.48) {
          ctx.translate(tipX - lean * 8, tipY + 12);
          ctx.rotate(lean * 0.5);
          ctx.fillStyle = '#0a0a08';
          ctx.beginPath();
          ctx.ellipse(0, 0, 4.2 + r() * 1.6, 15 + r() * 7, 0, 0, TAU);
          ctx.fill();
          ctx.strokeStyle = 'rgba(255,180,104,0.4)';
          ctx.lineWidth = 1.3;
          ctx.beginPath();
          ctx.ellipse(1.5, 0, 3.6, 12 + r() * 5, 0, Math.PI * 1.1, Math.PI * 1.9);
          ctx.stroke();
        }
        ctx.restore();
      }
    };
    if (!L.portrait) {
      reeds(0.028 * w, 0.995 * h, 0.27 * h, 901, 11);
      reeds(0.062 * w, 0.99 * h, 0.225 * h, 902, 10);
      reeds(0.098 * w, 0.982 * h, 0.17 * h, 903, 8);
      reeds(0.132 * w, 0.972 * h, 0.12 * h, 904, 6);
    } else {
      reeds(0.022 * w, 0.998 * h, 0.21 * h, 931, 10);
      reeds(0.056 * w, 0.992 * h, 0.17 * h, 932, 8);
    }
  }

  _paintFgCorner(ctx, L) {
    const { w, h } = L;
    if (!L.portrait) {
      for (const [xf, hf, seed] of [[0.925, 0.075, 921], [0.955, 0.09, 922], [0.985, 0.08, 923], [0.997, 0.06, 924]]) {
        this._drawTuft(ctx, xf * w, 1.0 * h, hf * h, 13, seed, '#030809', 'rgba(160,206,200,0.24)', 1.2, -0.24);
      }
      ctx.fillStyle = '#040a0b';
      ctx.beginPath();
      ctx.ellipse(0.945 * w, 0.985 * h, 0.028 * w, 0.014 * h, -0.1, 0, TAU);
      ctx.fill();
      ctx.strokeStyle = 'rgba(160,200,196,0.2)';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.ellipse(0.945 * w, 0.983 * h, 0.027 * w, 0.013 * h, -0.1, Math.PI * 1.05, Math.PI * 1.9);
      ctx.stroke();
    } else {
      for (const [xf, hf, seed] of [[0.96, 0.07, 941], [0.99, 0.085, 942]]) {
        this._drawTuft(ctx, xf * w, 1.0 * h, hf * h, 12, seed, '#030809', 'rgba(160,206,200,0.24)', 1.2, -0.24);
      }
    }
  }

  _paintFgWire(ctx, L) {
    const { w, h } = L;
    const post = (x, baseY, hgt, lean, seed) => {
      const r = mulberry32(seed);
      const tx = x + lean * hgt;
      const wb = Math.max(4, hgt * 0.032);
      ctx.save();
      ctx.fillStyle = 'rgba(2,5,6,0.55)';
      ctx.beginPath();
      ctx.ellipse(x, baseY + 2, wb * 3.2, 5, 0, 0, TAU);
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(x - wb, baseY + 2);
      ctx.lineTo(tx - wb * 0.72, baseY - hgt);
      ctx.lineTo(tx + wb * 0.72, baseY - hgt);
      ctx.lineTo(x + wb, baseY + 2);
      ctx.closePath();
      ctx.fillStyle = linGrad(ctx, x - wb, 0, x + wb, 0, [
        [0, '#040a0b'],
        [0.42, '#0b1618'],
        [0.72, '#142325'],
        [1, '#2a2a22'],
      ]);
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,178,104,0.6)';
      ctx.lineWidth = 1.8;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(x + wb * 0.9, baseY);
      ctx.lineTo(tx + wb * 0.66, baseY - hgt);
      ctx.stroke();
      ctx.strokeStyle = 'rgba(150,200,196,0.32)';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(x - wb * 0.85, baseY - hgt * 0.1);
      ctx.lineTo(tx - wb * 0.66, baseY - hgt);
      ctx.stroke();
      for (let i = 0; i < 5; i++) {
        const t = 0.1 + r() * 0.78;
        const yy = baseY - hgt * t;
        const xx = x + (tx - x) * t;
        ctx.strokeStyle = 'rgba(0,0,0,0.5)';
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.moveTo(xx - wb * 0.5, yy);
        ctx.lineTo(xx + wb * 0.45, yy + 4 + r() * 6);
        ctx.stroke();
      }
      ctx.fillStyle = '#0a1112';
      ctx.beginPath();
      ctx.moveTo(tx - wb * 0.9, baseY - hgt);
      ctx.lineTo(tx, baseY - hgt - wb * 1.3);
      ctx.lineTo(tx + wb * 0.9, baseY - hgt);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,178,104,0.45)';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(tx - wb * 0.9, baseY - hgt);
      ctx.lineTo(tx, baseY - hgt - wb * 1.3);
      ctx.stroke();
      ctx.restore();
    };
    const barbs = (x1, y1, x2, y2, sag, count, width) => {
      const mx = (x1 + x2) / 2;
      const my = (y1 + y2) / 2 + sag * 1.8;
      ctx.strokeStyle = 'rgba(3,7,8,0.95)';
      ctx.lineWidth = width;
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.quadraticCurveTo(mx, my, x2, y2);
      ctx.stroke();
      ctx.strokeStyle = 'rgba(255,178,104,0.3)';
      ctx.lineWidth = 0.9;
      ctx.beginPath();
      ctx.moveTo(x1, y1 - 1.4);
      ctx.quadraticCurveTo(mx, my - 1.4, x2, y2 - 1.4);
      ctx.stroke();
      for (let k = 1; k < count; k++) {
        const t = k / count;
        const px = (1 - t) * (1 - t) * x1 + 2 * (1 - t) * t * mx + t * t * x2;
        const py = (1 - t) * (1 - t) * y1 + 2 * (1 - t) * t * my + t * t * y2;
        ctx.strokeStyle = 'rgba(4,9,10,0.95)';
        ctx.lineWidth = 1.3;
        ctx.beginPath();
        ctx.moveTo(px - 3.2, py - 3.6);
        ctx.lineTo(px + 3.2, py + 3.6);
        ctx.moveTo(px + 3.2, py - 3.6);
        ctx.lineTo(px - 3.2, py + 3.6);
        ctx.stroke();
      }
    };
    ctx.save();
    ctx.lineCap = 'round';
    if (!L.portrait) {
      const pax = 0.06 * w;
      const pay = 0.992 * h;
      const pah = 0.175 * h;
      const pbx = 0.33 * w;
      const pby = 0.955 * h;
      const pbh = 0.11 * h;
      post(pax, pay, pah, 0.05, 911);
      post(pbx, pby, pbh, 0.12, 912);
      const ax = pax + 0.05 * pah;
      const ay = pay - pah;
      const bx = pbx + 0.12 * pbh;
      const by = pby - pbh;
      barbs(ax + 3, ay + 0.02 * h, bx, by + 0.015 * h, 0.028 * h, 20, 2.2);
      barbs(ax + 2, ay + 0.065 * h, bx, by + 0.05 * h, 0.044 * h, 20, 1.9);
      barbs(ax + 1, ay + 0.11 * h, bx, by + 0.085 * h, 0.05 * h, 20, 1.6);
      // клубок колючки у основания столба
      for (let i = 0; i < 8; i++) {
        const cx = pax + 14 + i * 9;
        const cy = pay - 10 - (i % 3) * 7;
        ctx.strokeStyle = 'rgba(4,9,10,0.95)';
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.ellipse(cx, cy, 14, 9 + (i % 2) * 3, -0.2 + i * 0.08, 0, TAU);
        ctx.stroke();
        ctx.strokeStyle = 'rgba(255,178,104,0.2)';
        ctx.beginPath();
        ctx.ellipse(cx, cy - 0.8, 13, 8, -0.2 + i * 0.08, Math.PI * 1.1, Math.PI * 1.9);
        ctx.stroke();
      }
    } else {
      const px = 0.042 * w;
      const py = 0.988 * h;
      const ph = 0.125 * h;
      post(px, py, ph, 0.06, 933);
      const yTop = py - ph + 0.012 * h;
      for (let si = 0; si < 3; si++) {
        const y1 = yTop + si * 0.03 * h;
        const x1 = px + 4;
        const x2 = 0.1 * w;
        const y2 = y1 + 0.024 * h + si * 0.008 * h;
        const mx = 0.072 * w;
        const my = y1 + 0.01 * h + si * 0.005 * h;
        ctx.strokeStyle = 'rgba(3,7,8,0.95)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(x1, y1);
        ctx.quadraticCurveTo(mx, my, x2, y2);
        ctx.stroke();
        for (let k = 1; k < 6; k++) {
          const t = k / 6;
          const bx2 = (1 - t) * (1 - t) * x1 + 2 * (1 - t) * t * mx + t * t * x2;
          const by2 = (1 - t) * (1 - t) * y1 + 2 * (1 - t) * t * my + t * t * y2;
          ctx.strokeStyle = 'rgba(4,9,10,0.95)';
          ctx.lineWidth = 1.2;
          ctx.beginPath();
          ctx.moveTo(bx2 - 2.6, by2 - 3);
          ctx.lineTo(bx2 + 2.6, by2 + 3);
          ctx.moveTo(bx2 + 2.6, by2 - 3);
          ctx.lineTo(bx2 - 2.6, by2 + 3);
          ctx.stroke();
        }
      }
    }
    ctx.restore();
  }

  _paintForeground(ctx) {
    const L = this.layout;
    const { w, h } = L;

    // задняя трава на гребне (за фигурой)
    const backTufts = L.portrait
      ? [[0.655, 0.07, 821], [0.70, 0.055, 822], [0.79, 0.075, 823], [0.86, 0.065, 824], [0.94, 0.07, 825]]
      : [[0.36, 0.055, 810], [0.395, 0.065, 811], [0.44, 0.06, 812], [0.505, 0.08, 813], [0.535, 0.07, 814], [0.56, 0.055, 815]];
    for (const [xf, hf, seed] of backTufts) {
      const x = xf * w;
      const y = this._hillYAt(L, x) + 6;
      this._drawTuft(ctx, x, y, hf * h, 14, seed, '#040a0b', 'rgba(255,180,108,0.46)', 1.25, 0.22);
    }

    // фигура сталкера
    const S = L.stalker;
    ctx.save();
    ctx.translate(S.x, S.baseY);
    ctx.scale(S.flip ? -S.scale : S.scale, S.scale);
    this._paintStalker(ctx);
    ctx.restore();

    // передняя трава (перекрывает ботинки)
    const frontTufts = L.portrait
      ? [[0.69, 0.06, 840], [0.72, 0.06, 841], [0.765, 0.07, 842], [0.82, 0.068, 843], [0.885, 0.072, 844], [0.955, 0.078, 845]]
      : [[0.39, 0.058, 836], [0.425, 0.062, 831], [0.462, 0.072, 832], [0.50, 0.068, 833], [0.545, 0.082, 834], [0.585, 0.068, 835]];
    for (const [xf, hf, seed] of frontTufts) {
      const x = xf * w;
      const y = this._hillYAt(L, x) + 16;
      this._drawTuft(ctx, x, y, hf * h, 14, seed, '#030809', 'rgba(255,180,108,0.55)', 1.35, 0.24);
    }

    this._paintFgReeds(ctx, L);
    this._paintFgWire(ctx, L);
    this._paintFgCorner(ctx, L);
  }

  _draw(t) {
    const ctx = this.ctx;
    const L = this.layout;
    if (!ctx || !L || !this.bg) return;
    const w = this.w;
    const h = this.h;
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';

    const par = this._parallax(t);
    const lightning = this._lightningState(t);
    // Параллакс — целыми CSS-пикселями, чтобы слои рисовались 1:1, без ресемплинга.
    const dx = Math.round(par.x * 9);
    const dy = Math.round(par.y * 6);
    const dxf = Math.round(par.x * 17);
    const dyf = Math.round(par.y * 11);

    // подложка на случай сдвига слоёв у самых краёв кадра
    ctx.fillStyle = '#040809';
    ctx.fillRect(0, 0, w, h);

    // 1. Фон (параллакс-слой 1)
    ctx.save();
    ctx.translate(dx, dy);
    ctx.drawImage(this.bg, 0, 0, w, h);
    this._drawSkyDynamic(ctx, t, lightning);
    this._drawColumn(ctx, t, lightning);
    this._drawFacilityGlow(ctx, t, lightning);
    this._drawBeams(ctx, t);
    this._drawReflections(ctx, t);
    this._drawFog(ctx, t);
    this._drawBirds(ctx, t);
    ctx.restore();

    // 2. Дальний дождь (за фигурой)
    if (this._rain) {
      this._drawRainLayer(ctx, this._rain[0], t, 0);
      this._drawRainLayer(ctx, this._rain[1], t, 1);
    }

    // 3. Передний план (параллакс-слой 2): сталкер, трава, проволока
    ctx.save();
    ctx.translate(dxf, dyf);
    ctx.drawImage(this.fg, 0, 0, w, h);
    this._drawForegroundFx(ctx, t, lightning);
    ctx.restore();

    // 4. Погода поверх
    if (this._rain) this._drawRainLayer(ctx, this._rain[2], t, 2);
    this._drawSplashes(ctx, t);
    this._drawAsh(ctx, t);
    this._drawAnomalyParticles(ctx, t, dx, dy, dxf, dyf);

    // 5. Молния (вспышка поверх всего)
    if (lightning.total > 0.01) this._drawLightning(ctx, t, lightning);

    // 6. Пост-обработка: затемнение под UI, виньетка, зерно
    this._drawOverlay(ctx, t);
  }

  /* ==========================================================================
   *  Динамика: молнии, столб, свечение ядра, маяки, прожекторы, отражения
   * ======================================================================== */

  _lightningState(t) {
    const cyc = ((t % this.strikePeriod) + this.strikePeriod) % this.strikePeriod;
    const items = [];
    let total = 0;
    let main = null;
    for (const s of this.strikes) {
      const dt = cyc - s.t;
      if (dt < -0.02 || dt > 1.3) continue;
      let env = 0;
      if (dt >= 0) env += Math.exp(-dt * 13);
      if (dt >= 0.16) env += 0.72 * Math.exp(-(dt - 0.16) * 7.5);
      if (dt >= 0.34) env += 0.36 * Math.exp(-(dt - 0.34) * 9);
      env = clamp(env * s.power, 0, 1.4);
      if (env > 0.012) {
        items.push({ s, env });
        total += env;
        if (!main || env > main.env) main = { s, env };
      }
    }
    return { total: Math.min(1.7, total), main, items, cyc };
  }

  _drawLightning(ctx, t, lightning) {
    if (!lightning || lightning.total <= 0.01) return;
    const w = this.w;
    const h = this.h;
    const L = this.layout;
    ctx.save();
    // общая засветка неба и сцены
    const main = lightning.main;
    if (main) {
      const sx = main.s.x * w;
      const sy = 0.2 * h;
      ctx.globalCompositeOperation = 'lighter';
      glow(ctx, sx, sy, 0.55 * w, [
        [0, `rgba(190,224,255,${0.17 * main.env})`],
        [0.28, `rgba(140,188,235,${0.085 * main.env})`],
        [0.6, `rgba(90,140,190,${0.035 * main.env})`],
        [1, 'rgba(50,90,140,0)'],
      ], 1, 0.8, 'lighter');
      glow(ctx, main.s.x * w, 0.06 * h, 0.3 * w, [
        [0, `rgba(214,238,255,${0.22 * main.env})`],
        [0.5, `rgba(140,190,235,${0.075 * main.env})`],
        [1, 'rgba(70,120,170,0)'],
      ], 1.6, 0.6, 'lighter');
    }
    // ветви молний
    if (this._bolts) {
      for (const b of this._bolts) {
        const it = lightning.items.find((x) => x.s === b.strike);
        if (!it) continue;
        const env = it.env;
        const s = b.strike;
        const pts = b.pts.map(([px, py]) => [px * w, py * h]);
        const drawPath = (arr) => {
          ctx.beginPath();
          ctx.moveTo(arr[0][0], arr[0][1]);
          for (let i = 1; i < arr.length; i++) ctx.lineTo(arr[i][0], arr[i][1]);
          ctx.stroke();
        };
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        // размытое свечение
        ctx.strokeStyle = `rgba(150,205,255,${0.10 * env})`;
        ctx.lineWidth = 15;
        drawPath(pts);
        ctx.strokeStyle = `rgba(180,222,255,${0.28 * env})`;
        ctx.lineWidth = 6;
        drawPath(pts);
        ctx.strokeStyle = `rgba(238,250,255,${0.95 * env})`;
        ctx.lineWidth = 1.9;
        drawPath(pts);
        for (const br of b.branches) {
          const bp = br.map(([px, py]) => [px * w, py * h]);
          ctx.strokeStyle = `rgba(170,215,255,${0.22 * env})`;
          ctx.lineWidth = 4;
          drawPath(bp);
          ctx.strokeStyle = `rgba(226,244,255,${0.72 * env})`;
          ctx.lineWidth = 1.1;
          drawPath(bp);
        }
        // яркие точки в узлах
        for (let i = 2; i < pts.length - 2; i += 3) {
          glow(ctx, pts[i][0], pts[i][1], 26, [
            [0, `rgba(210,238,255,${0.35 * env})`],
            [1, 'rgba(120,180,235,0)'],
          ], 1, 1, 'lighter');
        }
      }
    }
    // холодная вспышка на переднем плане
    ctx.globalCompositeOperation = 'screen';
    const fl = Math.min(1, lightning.total) * 0.5;
    const g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, `rgba(150,190,225,${0.032 * fl})`);
    g.addColorStop(0.55, `rgba(120,165,200,${0.014 * fl})`);
    g.addColorStop(1, `rgba(80,120,160,${0.005 * fl})`);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
    ctx.restore();
  }

  _drawColumn(ctx, t, lightning) {
    const col = this.layout.column;
    const w = this.w;
    const base = col.base;
    const top = col.top;
    const x = col.x;
    const len = base - top;
    const breathe = 0.66 + 0.2 * Math.sin(t * 0.82) + 0.09 * Math.sin(t * 1.91 + 0.7);
    const boost = 1 + (lightning ? lightning.total * 0.6 : 0);
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    // широкое дышащее сияние
    glow(ctx, x, base - len * 0.42, 0.068 * w, [
      [0, `rgba(120,232,250,${0.11 * breathe * boost})`],
      [0.4, `rgba(70,180,205,${0.05 * breathe * boost})`],
      [1, 'rgba(40,100,120,0)'],
    ], 1.25, 2.2, 'lighter');
    // волнистые пряди, струящиеся вверх
    const halfW = (y) => {
      const k = clamp((base - y) / len, 0, 1);
      return lerp(0.0035 * w, 0.03 * w, Math.pow(k, 1.25));
    };
    for (let k = 0; k < 4; k++) {
      const ph = k * 1.7 + t * (0.45 + k * 0.12);
      const amp = (0.006 + 0.022 * k) * w;
      const a = (0.15 + 0.11 * Math.sin(t * 0.9 + k * 1.3)) * breathe * boost;
      const grd = ctx.createLinearGradient(0, base, 0, top);
      grd.addColorStop(0, `rgba(190,250,255,${clamp(a, 0, 1)})`);
      grd.addColorStop(0.35, `rgba(130,235,252,${clamp(a * 0.7, 0, 1)})`);
      grd.addColorStop(0.75, `rgba(90,200,230,${clamp(a * 0.35, 0, 1)})`);
      grd.addColorStop(1, 'rgba(50,150,180,0)');
      ctx.fillStyle = grd;
      ctx.beginPath();
      const N = 22;
      for (let i = 0; i <= N; i++) {
        const y = lerp(base, top, i / N);
        const cx = x + Math.sin((base - y) * 0.024 + ph) * amp * (0.3 + (i / N)) + Math.sin(ph * 1.7) * 0.01 * w;
        const hw = halfW(y) * (0.22 + 0.16 * Math.abs(Math.sin((base - y) * 0.02 + ph + 1)));
        if (i === 0) ctx.moveTo(cx - hw, y);
        else ctx.lineTo(cx - hw, y);
      }
      for (let i = N; i >= 0; i--) {
        const y = lerp(base, top, i / N);
        const cx = x + Math.sin((base - y) * 0.024 + ph) * amp * (0.3 + (i / N)) + Math.sin(ph * 1.7) * 0.01 * w;
        const hw = halfW(y) * (0.22 + 0.16 * Math.abs(Math.sin((base - y) * 0.02 + ph + 1)));
        ctx.lineTo(cx + hw, y);
      }
      ctx.closePath();
      ctx.fill();
    }
    // бегущие вверх сгустки света
    for (let k = 0; k < 5; k++) {
      const cyc = fract(t * (0.11 + k * 0.013) + k * 0.21);
      const y = lerp(base + 8, top + 20, cyc);
      const a = Math.sin(Math.PI * cyc) * 0.55 * breathe;
      glow(ctx, x + Math.sin(cyc * 8 + k * 2.1) * 0.012 * w, y, 0.016 * w, [
        [0, `rgba(220,254,255,${a * 0.76})`],
        [0.4, `rgba(140,240,255,${a * 0.38})`],
        [1, 'rgba(70,180,220,0)'],
      ], 0.7, 1.8, 'lighter');
    }
    // яркое основание
    glow(ctx, x, base, 0.034 * w, [
      [0, `rgba(240,254,255,${0.4 * breathe * boost})`],
      [0.35, `rgba(150,242,255,${0.22 * breathe * boost})`],
      [1, 'rgba(60,180,210,0)'],
    ], 1.6, 0.9, 'lighter');
    ctx.restore();
  }

  _drawFacilityGlow(ctx, t, lightning) {
    const L = this.layout;
    const core = L.core;
    const w = this.w;
    const h = this.h;
    const fs = L.fac.scale;
    const breathe = 0.74 + 0.2 * Math.sin(t * 1.12) + 0.07 * Math.sin(t * 2.6 + 1.1);
    const lb = lightning ? 1 + lightning.total * 0.4 : 1;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';

    // пульсирующее ядро
    glow(ctx, core.x, core.y, 0.1 * w, [
      [0, css(255, 190, 112, 0.34 * breathe)],
      [0.3, css(250, 132, 66, 0.2 * breathe)],
      [0.65, css(190, 74, 38, 0.08 * breathe)],
      [1, 'rgba(80,28,18,0)'],
    ], 1.1, 0.95, 'lighter');
    glow(ctx, core.x, core.y, 0.035 * w, [
      [0, css(255, 226, 170, 0.5 * breathe)],
      [0.4, css(255, 176, 96, 0.3 * breathe)],
      [1, 'rgba(255,140,70,0)'],
    ], 1, 1, 'lighter');

    // лучи из ядра
    const ray = (ang, len, half, a, col) => {
      ctx.save();
      ctx.globalAlpha = a;
      ctx.translate(core.x, core.y);
      ctx.rotate(ang);
      const grd = ctx.createLinearGradient(0, 0, len, 0);
      grd.addColorStop(0, col[0]);
      grd.addColorStop(0.45, col[1]);
      grd.addColorStop(1, 'rgba(255,150,90,0)');
      ctx.fillStyle = grd;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(len, -len * Math.tan(half));
      ctx.lineTo(len, len * Math.tan(half));
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    };
    const rays = 6;
    for (let i = 0; i < rays; i++) {
      const baseAng = -Math.PI * (0.1 + i * 0.13);
      const ang = baseAng + Math.sin(t * 0.33 + i * 1.4) * 0.08;
      const flick = 0.55 + 0.45 * Math.sin(t * (0.7 + i * 0.11) + i * 2.1);
      const len = 0.11 * w + 0.05 * w * flick;
      ray(ang, len, 0.055, 0.13 * breathe * flick * lb, ['rgba(255,224,170,0.9)', 'rgba(255,160,86,0.42)']);
    }
    // нижние лучи на землю
    for (let i = 0; i < 3; i++) {
      const ang = Math.PI * (0.18 + i * 0.32) + Math.sin(t * 0.4 + i) * 0.06;
      ray(ang, 0.1 * w, 0.09, 0.1 * breathe * lb, ['rgba(255,206,150,0.8)', 'rgba(255,150,80,0.34)']);
    }

    // подсветка окон
    for (let i = 0; i < L.windows.length; i++) {
      const wd = L.windows[i];
      const fl = 0.72 + 0.28 * Math.sin(t * (1.3 + i * 0.6) + i * 2.2) * Math.sin(t * 0.37 + i);
      glow(ctx, wd.x, wd.y, wd.r, [
        [0, wd.warm ? `rgba(255,190,118,${0.2 * fl})` : `rgba(150,232,244,${0.16 * fl})`],
        [0.5, wd.warm ? `rgba(255,160,88,${0.08 * fl})` : `rgba(100,200,220,${0.06 * fl})`],
        [1, 'rgba(200,120,60,0)'],
      ], 1, 1, 'lighter');
    }

    // маяки и лампы
    for (const b of L.beacons) {
      const sharp = b.main ? 5.5 : 3.2;
      const s = Math.sin(t * b.rate + b.phase);
      const blink = Math.pow(Math.max(0, s), sharp);
      const a = 0.22 + 0.78 * blink;
      const red = b.kind === 'red';
      const c = red ? [255, 112, 88] : [255, 204, 136];
      const rr = Math.max(5, b.r * (1.3 + blink * 2.0));
      glow(ctx, b.x, b.y, rr * 1.8, [
        [0, css(c[0], c[1], c[2], 0.44 * a)],
        [0.32, css(c[0], c[1], c[2], 0.16 * a)],
        [0.7, css(c[0], c[1], c[2], 0.05 * a)],
        [1, css(c[0], c[1], c[2], 0)],
      ], 1, 1, 'lighter');
      ctx.fillStyle = css(255, 236, 220, 0.35 + 0.6 * blink);
      ctx.beginPath();
      ctx.arc(b.x, b.y, Math.max(1.2, b.r * 0.26), 0, TAU);
      ctx.fill();
      if (b.main && blink > 0.28) {
        // линзовая вспышка
        glow(ctx, b.x, b.y, rr * 2.0, [
          [0, css(c[0], c[1], c[2], 0.32 * blink)],
          [1, css(c[0], c[1], c[2], 0)],
        ], 2.6, 0.5, 'lighter');
      }
    }
    ctx.restore();
  }

  _drawBeams(ctx, t) {
    const L = this.layout;
    const w = this.w;
    const h = this.h;
    const fs = L.fac.scale;
    ctx.save();
    ctx.globalCompositeOperation = 'screen';
    // прожектор на комплексе: медленно шарит по туману
    const ox = L.fac.cx + 112 * fs;
    const oy = L.fac.baseY - 204 * fs;
    const ang = -0.52 + Math.sin(t * 0.17 + 0.6) * 0.3;
    const len = 0.44 * w;
    ctx.save();
    ctx.translate(ox, oy);
    ctx.rotate(ang);
    const grd = ctx.createLinearGradient(0, 0, len, 0);
    const fl = 0.8 + 0.2 * Math.sin(t * 1.7) * Math.sin(t * 0.53);
    grd.addColorStop(0, `rgba(255,232,198,${0.15 * fl})`);
    grd.addColorStop(0.28, `rgba(255,216,170,${0.07 * fl})`);
    grd.addColorStop(0.65, `rgba(200,210,190,${0.025 * fl})`);
    grd.addColorStop(1, 'rgba(180,200,190,0)');
    ctx.fillStyle = grd;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(len, -len * 0.085);
    ctx.lineTo(len, len * 0.085);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
    ctx.restore();
    glow(ctx, ox, oy, 0.03 * w, [
      [0, 'rgba(255,240,210,0.55)'],
      [0.4, 'rgba(255,210,150,0.22)'],
      [1, 'rgba(255,180,110,0)'],
    ], 1, 1, 'lighter');

    // второй, холодный прожектор с КПП — короткий, по дороге
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const gx = L.gate.x - L.gate.halfGap * 0.9;
    const gy = L.gate.y - 100 * L.gate.scale;
    const a2 = 0.55 + Math.sin(t * 0.23 + 1.7) * 0.22;
    const l2 = 0.24 * w;
    ctx.translate(gx, gy);
    ctx.rotate(a2);
    const gr2 = ctx.createLinearGradient(0, 0, l2, 0);
    gr2.addColorStop(0, 'rgba(255,226,180,0.11)');
    gr2.addColorStop(0.4, 'rgba(255,200,140,0.05)');
    gr2.addColorStop(1, 'rgba(255,180,110,0)');
    ctx.fillStyle = gr2;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(l2, -l2 * 0.18);
    ctx.lineTo(l2, l2 * 0.2);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  _drawReflections(ctx, t) {
    const L = this.layout;
    const { w, h } = L;
    const cols = {
      amber: [[255, 182, 100], [255, 140, 66], [140, 52, 28]],
      cyan: [[152, 238, 252], [80, 202, 228], [28, 96, 116]],
      red: [[255, 122, 90], [222, 72, 48], [100, 26, 18]],
      warmwhite: [[255, 228, 184], [255, 182, 112], [160, 90, 50]],
      moon: [[198, 228, 226], [130, 172, 176], [58, 88, 98]],
      teal: [[110, 180, 190], [60, 120, 130], [20, 50, 60]],
    };
    ctx.save();
    for (let i = 0; i < L.reflections.length; i++) {
      const r = L.reflections[i];
      const c = cols[r.kind];
      if (!c || r.kind === 'teal') continue;
      const pulse = 0.62 + 0.38 * Math.sin(t * (0.85 + i * 0.14) + i * 1.9);
      const dx = Math.sin(t * 0.6 + i * 1.3) * 0.004 * w;
      glow(ctx, r.x + dx, r.y, r.rx, [
        [0, css(c[0][0], c[0][1], c[0][2], r.a * 0.42 * pulse)],
        [0.45, css(c[1][0], c[1][1], c[1][2], r.a * 0.22 * pulse)],
        [1, css(c[2][0], c[2][1], c[2][2], 0)],
      ], 1, r.ry / r.rx, 'lighter');
    }
    // бегущие блики на мокром асфальте
    for (let i = 0; i < 14; i++) {
      const yf = 0.72 + (i * 0.0215 + 0.02);
      const y = yf * h;
      const r = L.roadAt(y);
      const u = hash2i(i, 7, 0x51);
      const x = r.cx + (u * 2 - 1) * r.hw * 0.86;
      const p = clamp((yf - 0.7) / 0.34, 0, 1);
      const ph = hash2i(i, 11, 0x52) * TAU;
      const tw = Math.sin(t * (1.2 + (i % 5) * 0.3) + ph);
      if (tw <= 0) continue;
      const a = 0.16 * tw * (0.5 + p);
      const warm = hash2i(i, 13, 0x53) > 0.45;
      const c = warm ? [255, 200, 140] : [160, 224, 232];
      ctx.fillStyle = css(c[0], c[1], c[2], a);
      ctx.beginPath();
      ctx.ellipse(x, y, (6 + p * 16) * (0.5 + tw * 0.6), 1 + p * 1.4, 0, 0, TAU);
      ctx.fill();
    }
    ctx.restore();
  }

  _drawForegroundFx(ctx, t, lightning) {
    const L = this.layout;
    const w = this.w;
    const det = L.stalker.detector;
    const pulse = 0.6 + 0.24 * Math.sin(t * 2.4) + 0.16 * Math.sin(t * 5.1 + 0.6);
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    // свечение детектора
    glow(ctx, det.x, det.y - 2, 0.036 * w, [
      [0, `rgba(170,246,255,${0.42 * pulse})`],
      [0.3, `rgba(96,214,238,${0.23 * pulse})`],
      [0.7, `rgba(50,150,180,${0.08 * pulse})`],
      [1, 'rgba(30,90,120,0)'],
    ], 1, 1, 'lighter');
    glow(ctx, det.x, det.y, 0.012 * w, [
      [0, `rgba(232,255,255,${0.66 * pulse})`],
      [1, 'rgba(120,230,250,0)'],
    ], 1, 1, 'lighter');
    // контровой импульс от молнии на фигуре
    if (lightning && lightning.total > 0.05) {
      const hd = L.stalker.head;
      glow(ctx, hd.x, hd.y, 0.075 * w, [
        [0, `rgba(160,205,240,${0.16 * Math.min(1, lightning.total)})`],
        [1, 'rgba(80,140,190,0)'],
      ], 1, 1, 'lighter');
    }
    ctx.restore();

    // луч фонаря с винтовки
    const bx = L.beam.x;
    const by = L.beam.y;
    const dir = L.portrait ? -1 : 1;
    const ang = dir > 0 ? -0.13 : Math.PI + 0.13;
    const len = 0.36 * w;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.translate(bx, by);
    ctx.rotate(ang);
    const fl = 0.84 + 0.12 * Math.sin(t * 2.7) - 0.08 * Math.sin(t * 7.1 + 1);
    const lg = ctx.createLinearGradient(0, 0, len, 0);
    lg.addColorStop(0, `rgba(255,224,178,${0.2 * fl})`);
    lg.addColorStop(0.22, `rgba(255,208,154,${0.105 * fl})`);
    lg.addColorStop(0.6, `rgba(255,192,134,${0.035 * fl})`);
    lg.addColorStop(1, 'rgba(255,180,120,0)');
    ctx.fillStyle = lg;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(len, -len * 0.19);
    ctx.lineTo(len, len * 0.25);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    glow(ctx, bx, by, 11, [
      [0, 'rgba(255,236,204,0.8)'],
      [0.4, 'rgba(255,200,140,0.32)'],
      [1, 'rgba(255,180,120,0)'],
    ], 1, 1, 'lighter');
    ctx.restore();
  }

  _drawSkyDynamic(ctx, t, lightning) {
    const L = this.layout;
    // Дыхание неба: холодное свечение слева/сверху, тёплое у горизонта
    const breathe = 0.5 + 0.5 * Math.sin(t * 0.22);
    glow(ctx, L.moon.x, L.moon.y, L.moon.r * 6, [
      [0, css(170, 210, 212, 0.07 + 0.03 * breathe)],
      [0.4, css(110, 165, 175, 0.035 + 0.015 * breathe)],
      [1, css(60, 110, 120, 0)],
    ], 1, 1, 'lighter');
  }

  _drawBirds(ctx, t) {
    const L = this.layout;
    if (!L.birds) return;
    ctx.save();
    ctx.strokeStyle = 'rgba(4,8,9,0.85)';
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    for (let i = 0; i < 5; i++) {
      const ph = i * 1.37 + 0.4;
      const sp = 0.08 + i * 0.013;
      const bx = L.birds.cx + Math.cos(t * sp + ph) * L.birds.rx * (0.6 + 0.1 * i);
      const by = L.birds.cy + Math.sin(t * sp * 1.7 + ph * 2.1) * L.birds.ry - i * 4;
      const flap = Math.sin(t * 6.2 + i * 1.9);
      const s = (L.portrait ? 3.6 : 4.4) + i * 0.7;
      const wing = s * (0.45 + 0.55 * (0.5 + 0.5 * flap));
      ctx.lineWidth = 1.25;
      ctx.beginPath();
      ctx.moveTo(bx - s, by - wing * 0.7);
      ctx.quadraticCurveTo(bx - s * 0.45, by - wing * 0.25, bx, by);
      ctx.quadraticCurveTo(bx + s * 0.45, by - wing * 0.25, bx + s, by - wing * 0.7);
      ctx.stroke();
    }
    ctx.restore();
  }

  _drawFog(ctx, t) {
    const L = this.layout;
    if (!this.fogTex) return;
    for (const band of L.fogBands) {
      const drift = Math.sin(t * band.speed + band.seed * 1.7) * (0.06 * this.w) + t * band.speed * 0.25 * this.w;
      const x = -0.08 * this.w + drift;
      ctx.save();
      ctx.globalAlpha = band.a * (0.82 + 0.18 * Math.sin(t * 0.17 + band.seed * 2.2));
      ctx.drawImage(this.fogTex, x, band.y - band.h * 0.5, 1.2 * this.w, band.h);
      if (band.warm > 0 && this.fogWarmTex) {
        ctx.globalAlpha = band.a * band.warm * 0.62 * (0.8 + 0.2 * Math.sin(t * 0.21 + band.seed));
        const wx = x - 0.1 * this.w + Math.sin(t * 0.11 + 1.2) * 0.04 * this.w;
        ctx.drawImage(this.fogWarmTex, wx, band.y - band.h * 0.5, 1.2 * this.w, band.h);
      }
      ctx.restore();
    }
  }

  _drawRainLayer(ctx, arr, t, layer) {
    if (!arr || !arr.length) return;
    const w = this.w;
    const h = this.h;
    const slant = 0.17;
    const span = h + 140;
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineWidth = layer === 0 ? 0.8 : layer === 1 ? 1.1 : 1.6;
    // группируем по прозрачности для батча
    const buckets = layer === 0 ? [[], [], []] : [[], []];
    for (let i = 0; i < arr.length; i++) {
      const d = arr[i];
      const fall = (d.y * span + t * d.speed) % span;
      const y = fall - 70;
      let x = (d.x * (w + 160) + fall * slant + (t * 26)) % (w + 160);
      x -= 80;
      const len = d.len;
      const tx = x - len * slant;
      const ty = y - len;
      const b = d.a > 0.2 ? 2 : d.a > 0.14 ? 1 : 0;
      const bk = Math.min(buckets.length - 1, b);
      buckets[bk].push(tx, ty, x, y);
    }
    const cols = layer === 0
      ? ['rgba(196,224,228,0.26)', 'rgba(200,228,232,0.38)', 'rgba(206,232,236,0.52)']
      : ['rgba(198,226,230,0.42)', 'rgba(212,236,240,0.62)'];
    for (let bi = 0; bi < buckets.length; bi++) {
      const pts = buckets[bi];
      if (!pts.length) continue;
      ctx.strokeStyle = cols[bi];
      ctx.beginPath();
      for (let j = 0; j < pts.length; j += 4) {
        ctx.moveTo(pts[j] + 0, pts[j + 1]);
        ctx.lineTo(pts[j + 2], pts[j + 3]);
      }
      ctx.stroke();
    }
    ctx.restore();
  }

  _drawSplashes(ctx, t) {
    const L = this.layout;
    if (!this._ripples) return;
    const w = this.w;
    const h = this.h;
    ctx.save();
    ctx.lineCap = 'round';
    for (let i = 0; i < this._ripples.length; i++) {
      const r = this._ripples[i];
      const cyc = (t * r.rate + r.ph) % 1;
      const idx = Math.floor(t * r.rate + r.ph);
      const y = r.y * h;
      const road = L.roadAt(y);
      const u = hash2i(idx, i, 71);
      const x = road.cx + (u * 2 - 1) * road.hw * 0.92;
      const prog = 3 * cyc;
      const sub = fract(prog);
      const life = 1 - sub;
      if (life <= 0.02) continue;
      const ry = Math.max(0.8, road.hw * 0.035 * r.size * (0.5 + sub * 1.6));
      const rx = ry * 3.2;
      ctx.globalAlpha = 0.28 * life;
      ctx.strokeStyle = 'rgba(190,222,226,0.9)';
      ctx.lineWidth = 0.9 + sub * 0.8;
      ctx.beginPath();
      ctx.ellipse(x, y, rx, ry * 0.55, 0, 0, TAU);
      ctx.stroke();
      // короткий всплеск
      if (sub < 0.35) {
        ctx.globalAlpha = 0.55 * (1 - sub / 0.35);
        ctx.beginPath();
        ctx.moveTo(x - 1.2, y - ry * 1.3);
        ctx.lineTo(x - 2.6, y - ry * 3.6);
        ctx.moveTo(x + 1.4, y - ry * 1.3);
        ctx.lineTo(x + 3.2, y - ry * 3.2);
        ctx.stroke();
      }
    }
    ctx.restore();
  }

  _drawAsh(ctx, t) {
    if (!this._ash) return;
    const w = this.w;
    const h = this.h;
    ctx.save();
    for (let i = 0; i < this._ash.length; i++) {
      const p = this._ash[i];
      const x = fract(p.x + (t * p.drift) / w + Math.sin(t * p.freq + p.ph) * (p.amp / w)) * w;
      const y = fract(p.y - (t * p.rise) / h + Math.cos(t * p.freq * 0.8 + p.ph) * 0.012) * h;
      const tw = 0.65 + 0.35 * Math.sin(t * p.tw + p.ph);
      if (p.kind === 'ash') {
        ctx.globalCompositeOperation = 'source-over';
        ctx.globalAlpha = p.alpha * 0.6 * tw;
        ctx.fillStyle = 'rgba(206,214,206,0.9)';
        ctx.beginPath();
        ctx.ellipse(x, y, p.size * 0.9, p.size * 0.55, 0.6, 0, TAU);
        ctx.fill();
      } else if (p.kind === 'ember') {
        ctx.globalCompositeOperation = 'lighter';
        ctx.globalAlpha = p.alpha * tw;
        ctx.fillStyle = 'rgba(255,176,96,0.95)';
        ctx.beginPath();
        ctx.arc(x, y, p.size * 0.85, 0, TAU);
        ctx.fill();
        ctx.globalAlpha = p.alpha * 0.16 * tw;
        ctx.beginPath();
        ctx.arc(x, y, p.size * 5.5, 0, TAU);
        ctx.fill();
      } else {
        ctx.globalCompositeOperation = 'lighter';
        ctx.globalAlpha = p.alpha * 0.9 * tw;
        ctx.fillStyle = 'rgba(140,232,255,0.95)';
        ctx.beginPath();
        ctx.arc(x, y, p.size * 0.75, 0, TAU);
        ctx.fill();
        ctx.globalAlpha = p.alpha * 0.14 * tw;
        ctx.beginPath();
        ctx.arc(x, y, p.size * 5, 0, TAU);
        ctx.fill();
      }
    }
    // пара крупных боке-искр на переднем плане
    ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 4; i++) {
      const ph = i * 2.1 + 0.6;
      const x = fract(0.12 + i * 0.23 + Math.sin(t * 0.07 + ph) * 0.05) * w;
      const y = fract(0.55 + i * 0.12 + Math.sin(t * 0.09 + ph * 2) * 0.04) * h;
      const a = 0.1 + 0.08 * Math.sin(t * 0.5 + ph);
      glow(ctx, x, y, 14 + i * 5, [
        [0, css(255, 190, 120, a)],
        [0.5, css(255, 150, 80, a * 0.5)],
        [1, css(255, 120, 60, 0)],
      ], 1, 1, 'lighter');
    }
    ctx.restore();
  }

  _drawAnomalyParticles(ctx, t, dx, dy, dxf, dyf) {
    const L = this.layout;
    const w = this.w;
    const h = this.h;
    ctx.save();
    // частицы у столба
    const colX = L.column.x;
    const baseY = L.column.base;
    const topY = L.column.top;
    ctx.globalCompositeOperation = 'lighter';
    const n = this.reduced ? 12 : 26;
    for (let i = 0; i < n; i++) {
      const ph = i * 0.73;
      const cyc = fract(t * (0.085 + (i % 5) * 0.012) + i * 0.137);
      const y = lerp(baseY + 20, topY - 20, cyc);
      const spread = lerp(8, 0.11 * w, cyc);
      const x = colX + dx + Math.sin(cyc * 9 + ph + t * 0.8) * spread * 0.65 + Math.cos(t * 0.9 + i) * 6;
      const yy = y + dy;
      const a = Math.sin(Math.PI * cyc) * (0.35 + 0.4 * Math.abs(Math.sin(t * 2.2 + i)));
      const size = 0.9 + (i % 3) * 0.6;
      ctx.fillStyle = css(160, 240, 255, clamp(a, 0, 1));
      ctx.beginPath();
      ctx.arc(x, yy, size, 0, TAU);
      ctx.fill();
      ctx.fillStyle = css(120, 220, 255, clamp(a * 0.16, 0, 1));
      ctx.beginPath();
      ctx.arc(x, yy, size * 5, 0, TAU);
      ctx.fill();
    }
    // искры над ядром
    const core = L.core;
    for (let i = 0; i < (this.reduced ? 8 : 16); i++) {
      const ph = i * 0.91;
      const cyc = fract(t * (0.12 + (i % 4) * 0.018) + i * 0.19);
      const x = core.x + dx + Math.sin(cyc * 7 + ph) * (8 + cyc * 0.07 * w) + Math.cos(t * 0.7 + i) * 5;
      const y = core.y + dy - cyc * 0.13 * h - 8;
      const a = Math.sin(Math.PI * cyc) * (0.5 + 0.4 * Math.sin(t * 3.5 + i * 1.3));
      ctx.fillStyle = css(255, 190, 110, clamp(a, 0, 1));
      ctx.beginPath();
      ctx.arc(x, y, 1 + (i % 3) * 0.5, 0, TAU);
      ctx.fill();
      ctx.fillStyle = css(255, 150, 70, clamp(a * 0.14, 0, 1));
      ctx.beginPath();
      ctx.arc(x, y, 7, 0, TAU);
      ctx.fill();
    }
    // светлячки у детектора
    const det = L.stalker.detector;
    for (let i = 0; i < (this.reduced ? 3 : 7); i++) {
      const a0 = t * (0.5 + i * 0.13) + i * 1.7;
      const rr2 = 14 + Math.sin(t * 0.7 + i) * 7;
      const x = det.x + dxf + Math.cos(a0) * rr2 * 0.9;
      const y = det.y + dyf - 8 + Math.sin(a0 * 1.3) * rr2 * 0.7;
      const a = 0.35 + 0.35 * Math.sin(t * 2.6 + i * 2.2);
      ctx.fillStyle = css(140, 240, 255, clamp(a, 0, 1));
      ctx.beginPath();
      ctx.arc(x, y, 1.1, 0, TAU);
      ctx.fill();
    }
    // пылинки в луче фонаря
    if (L.beam && !this.reduced) {
      const bx = L.beam.x;
      const by = L.beam.y;
      const dir = L.portrait ? -1 : 1;
      for (let i = 0; i < 18; i++) {
        const ph = i * 1.31;
        const cyc = fract(t * (0.04 + (i % 3) * 0.008) + i * 0.11);
        const x = bx + dxf + dir * (30 + cyc * 0.26 * w) + Math.sin(t * 0.5 + ph) * 12;
        const y = by + dyf + 4 + cyc * 0.12 * h + Math.sin(t * 0.43 + ph * 2) * 0.025 * h;
        const a = Math.sin(Math.PI * cyc) * 0.4;
        ctx.fillStyle = css(242, 214, 170, clamp(a, 0, 1));
        ctx.beginPath();
        ctx.arc(x, y, 1.1 + (i % 2) * 0.6, 0, TAU);
        ctx.fill();
      }
    }
    ctx.restore();
  }

  /* ------------------- предрасчёт оверлея: затемнение + виньетка + зерно -- */

  _makeOverlay() {
    const L = this.layout;
    const { w, h } = L;
    const cv = document.createElement('canvas');
    cv.width = this.pw;
    cv.height = this.ph;
    const ctx = cv.getContext('2d');
    ctx.scale(this.dpr, this.dpr);

    if (L.leftShade) {
      const g = ctx.createLinearGradient(0, 0, 0.5 * w, 0);
      for (const [p, c] of L.leftShade) g.addColorStop(p, c);
      ctx.save();
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, 0.52 * w, h);
      ctx.restore();
    } else {
      let g = ctx.createLinearGradient(0, 0, 0, 0.46 * h);
      g.addColorStop(0, 'rgba(1,4,5,0.9)');
      g.addColorStop(0.35, 'rgba(1,4,5,0.46)');
      g.addColorStop(1, 'rgba(1,4,5,0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, 0.46 * h);
      g = ctx.createLinearGradient(0, 0.8 * h, 0, h);
      g.addColorStop(0, 'rgba(1,4,5,0)');
      g.addColorStop(0.55, 'rgba(1,4,5,0.48)');
      g.addColorStop(1, 'rgba(1,4,5,0.92)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0.8 * h, w, 0.2 * h);
      g = ctx.createLinearGradient(0, 0, 0.32 * w, 0);
      g.addColorStop(0, 'rgba(1,4,5,0.42)');
      g.addColorStop(1, 'rgba(1,4,5,0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, 0.32 * w, h);
    }
    // нижнее затемнение (под кнопки/версию)
    const bg = ctx.createLinearGradient(0, 0.86 * h, 0, h);
    bg.addColorStop(0, 'rgba(1,4,5,0)');
    bg.addColorStop(1, 'rgba(1,4,5,0.64)');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0.86 * h, w, 0.14 * h);

    // правый край чуть темнее — рамка кадра
    const rg = ctx.createLinearGradient(0.9 * w, 0, w, 0);
    rg.addColorStop(0, 'rgba(1,4,5,0)');
    rg.addColorStop(1, 'rgba(1,4,5,0.32)');
    ctx.fillStyle = rg;
    ctx.fillRect(0.9 * w, 0, 0.1 * w, h);

    // виньетка
    const vg = ctx.createRadialGradient(w * 0.56, h * 0.52, Math.min(w, h) * 0.28, w * 0.56, h * 0.52, Math.max(w, h) * 0.78);
    vg.addColorStop(0, 'rgba(0,0,0,0)');
    vg.addColorStop(0.62, 'rgba(1,3,4,0.16)');
    vg.addColorStop(1, 'rgba(0,2,3,0.62)');
    ctx.fillStyle = vg;
    ctx.fillRect(0, 0, w, h);

    // зерно (запечено в оверлей — не тратит кадр)
    if (this.grainTex) {
      const pat = ctx.createPattern(this.grainTex, 'repeat');
      if (pat) {
        ctx.save();
        ctx.globalAlpha = this.reduced ? 0.22 : 0.34;
        ctx.globalCompositeOperation = 'overlay';
        ctx.fillStyle = pat;
        ctx.fillRect(0, 0, w, h);
        ctx.restore();
      }
    }
    return cv;
  }

  _drawOverlay(ctx, t) {
    if (this.overlay) ctx.drawImage(this.overlay, 0, 0, this.w, this.h);
  }
}
