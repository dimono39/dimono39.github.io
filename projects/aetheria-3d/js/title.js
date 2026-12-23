/**
 * Aetheria: Пробуждение Зари — процедурная иллюстрация титульного экрана.
 *
 * Экспорт: drawTitleScene(ctx, w, h, t)
 *   ctx     — CanvasRenderingContext2D (логические координаты 0..w, 0..h)
 *   w, h    — размер области в CSS-пикселях (DPR-трансформацию задаёт вызывающий код)
 *   t       — время в секундах; от него зависят только плавные анимации
 *
 * Модуль полностью процедурный: ни внешних ассетов, ни шрифтов, ни картинок,
 * ни обращений к DOM и ни глобальных переменных. Функция сама заливает фон
 * и не оставляет «мусора» в состоянии контекста (save/restore на входе и выходе).
 *
 * Композиция:
 *   - левая часть кадра — спокойная затемнённая зона под логотип и меню;
 *   - справа сверху — огромная планета с кольцом, звёзды, перистые облака;
 *   - в глубине — три слоя гор с туманом и облачным морем;
 *   - справа в верхней/средней части — парящий остров: скальная шапка,
 *     светящееся древо, водопад, арки/руины, стаи птиц, парящие камни;
 *   - на переднем плане справа — тёмный утёс с травой и силуэт странника
 *     с посохом и светящимся кристаллом, смотрящего на остров;
 *   - по кадру — светящиеся лепестки, светлячки и звёздная пыль.
 *
 * Вся геометрия масштабируется от min(w, h) и якорится к правому краю,
 * поэтому сцена корректно работает в 16:9, 4:3, ультрашироком формате
 * и в portrait-ориентации.
 *
 * Безопасные зоны для UI (проверено на 1600×900, 1200×900, 2560×1080,
 * 900×1500 и 390×844): слева затемнено до ~0.52w (плюс плавное затухание
 * до ~0.66w) — сюда хорошо ложатся логотип, подзаголовок и кнопки;
 * нижняя кромка дополнительно притемнена. Справа (остров, планета, герой)
 * сцена остаётся яркой. Функция не создаёт DOM-элементов и не пишет
 * в глобальную область: только рисует в переданный ctx.
 */

const TAU = Math.PI * 2;
const PI = Math.PI;

// ---------------------------------------------------------------------------
//  Математика и цвет
// ---------------------------------------------------------------------------

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const lerp = (a, b, k) => a + (b - a) * k;

/** Быстрый детерминированный PRNG (mulberry32). Новый экземпляр на каждый вызов. */
function makeRng(seed) {
  let a = (seed >>> 0) || 1;
  return () => {
    a ^= a << 13;
    a >>>= 0;
    a ^= a >>> 17;
    a ^= a << 5;
    a >>>= 0;
    return a / 4294967296;
  };
}

/** Детерминированный «шум» 0..1 без состояния. */
function hash(n) {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453123;
  return s - Math.floor(s);
}

function css(r, g, b, a = 1) {
  return `rgba(${r | 0},${g | 0},${b | 0},${clamp(a, 0, 1).toFixed(3)})`;
}

function lin(ctx, x0, y0, x1, y1, stops) {
  const g = ctx.createLinearGradient(x0, y0, x1, y1);
  for (const [o, c] of stops) g.addColorStop(clamp(o, 0, 1), c);
  return g;
}

/**
 * Мягкое эллиптическое пятно (свечение, облако, туман, листва).
 * Рисуется радиальным градиентом с плавным затуханием к краю.
 */
function blob(ctx, x, y, rx, ry, col, alpha, hard = 0.42) {
  if (!(rx > 0) || !(ry > 0) || !(alpha > 0)) return;
  const r = col[0];
  const g = col[1];
  const b = col[2];
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(1, ry / rx);
  const grd = ctx.createRadialGradient(0, 0, 0, 0, 0, rx);
  grd.addColorStop(0, css(r, g, b, alpha));
  grd.addColorStop(clamp(hard, 0.06, 0.9), css(r, g, b, alpha * 0.64));
  grd.addColorStop(clamp(hard + (1 - hard) * 0.55, 0.12, 0.97), css(r, g, b, alpha * 0.2));
  grd.addColorStop(1, css(r, g, b, 0));
  ctx.fillStyle = grd;
  ctx.beginPath();
  ctx.arc(0, 0, rx, 0, TAU);
  ctx.fill();
  ctx.restore();
}

function glow(ctx, x, y, r, col, alpha, hard = 0.3) {
  blob(ctx, x, y, r, r, col, alpha, hard);
}

/** Травинка: квадратичная кривая от основания к кончику. */
function drawBlade(ctx, x, y, len, lean, sway, color, width) {
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.quadraticCurveTo(x + lean * 0.35 + sway * 0.35, y - len * 0.62, x + lean + sway, y - len);
  ctx.stroke();
}

// ---------------------------------------------------------------------------
//  Компоновка (адаптация под любые пропорции)
// ---------------------------------------------------------------------------

/**
 * Профиль гребня утёса: u — доля от левого края утёса до правого края кадра,
 * значение — доля высоты кадра. Слева утёс ниже, к герою выходит на плато.
 */
const CLIFF_KEYS = [
  [0.0, 0.952],
  [0.07, 0.905],
  [0.16, 0.885],
  [0.26, 0.862],
  [0.36, 0.846],
  [0.46, 0.828],
  [0.55, 0.812],
  [0.63, 0.802],
  [0.73, 0.794],
  [0.84, 0.789],
  [1.0, 0.782],
];

function cliffTopFrac(u) {
  const uu = clamp(u, 0, 1);
  for (let i = 0; i < CLIFF_KEYS.length - 1; i++) {
    const [u0, y0] = CLIFF_KEYS[i];
    const [u1, y1] = CLIFF_KEYS[i + 1];
    if (uu <= u1) {
      const k = (uu - u0) / (u1 - u0 || 1);
      return lerp(y0, y1, k * k * (3 - 2 * k));
    }
  }
  return CLIFF_KEYS[CLIFF_KEYS.length - 1][1];
}

function createLayout(w, h) {
  const S = Math.min(w, h) / 900; // базовый масштаб сцены
  const portrait = h > w * 1.05;
  const horizon = h * 0.655;
  const cliffLeft = w * (portrait ? 0.5 : 0.6);
  const heroX = w * (portrait ? 0.815 : 0.855);
  const heroU = clamp((heroX - cliffLeft) / (w - cliffLeft), 0, 1);
  const feetY = cliffTopFrac(heroU) * h;

  // Точки гребня утёса (небольшая каменная «рваность», кроме площадки героя)
  const ridge = [];
  const step = Math.max(7, 9 * S);
  for (let x = cliffLeft; x < w + step; x += step) {
    const u = clamp((x - cliffLeft) / (w - cliffLeft), 0, 1);
    let y = cliffTopFrac(u) * h;
    if (Math.abs(x - heroX) > 44 * S) y += (hash(x * 0.071 + 3.1) - 0.5) * 3.4 * S;
    ridge.push([x, y]);
  }

  return {
    w,
    h,
    S,
    portrait,
    horizon,
    cliffLeft,
    heroX,
    heroU,
    feetY,
    ridge,
    // Солнце за горами: тёплый ореол за островом
    SUNX: w * 0.64,
    SUNY: horizon,
    // Парящий остров
    ISX: w * (portrait ? 0.665 : 0.66),
    ISY: h * (portrait ? 0.335 : 0.365),
    // Планета
    PX: w * (portrait ? 0.735 : 0.752),
    PY: h * (portrait ? 0.175 : 0.185),
    PR: 152 * S,
  };
}

// ---------------------------------------------------------------------------
//  Небо, звёзды, планета, перистые облака
// ---------------------------------------------------------------------------

function drawSky(ctx, L) {
  const { w, h } = L;
  const g = ctx.createLinearGradient(0, 0, 0, h);
  g.addColorStop(0, '#030417');
  g.addColorStop(0.14, '#070926');
  g.addColorStop(0.28, '#0f1038');
  g.addColorStop(0.4, '#1b174c');
  g.addColorStop(0.49, '#2e1e5c');
  g.addColorStop(0.56, '#4c2869');
  g.addColorStop(0.62, '#7a356e');
  g.addColorStop(0.67, '#b04a6c');
  g.addColorStop(0.72, '#de6f63');
  g.addColorStop(0.78, '#f29a5f');
  g.addColorStop(0.86, '#f9b46c');
  g.addColorStop(1, '#e78d57');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);

  // Тёплое закатное свечение у горизонта
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  blob(ctx, L.SUNX, L.horizon + h * 0.01, w * 0.52, h * 0.34, [255, 165, 105], 0.46, 0.28);
  blob(ctx, L.SUNX, L.horizon + h * 0.02, w * 0.29, h * 0.2, [255, 205, 140], 0.4, 0.22);
  blob(ctx, L.SUNX, L.horizon - h * 0.005, w * 0.13, h * 0.1, [255, 232, 190], 0.42, 0.2);
  blob(ctx, w * 0.28, L.horizon - h * 0.02, w * 0.3, h * 0.2, [200, 95, 160], 0.22, 0.3);
  blob(ctx, w * 0.9, L.horizon - h * 0.08, w * 0.25, h * 0.2, [255, 140, 120], 0.16, 0.3);
  ctx.restore();

  // Млечная дымка в верхней левой части (придаёт глубину спокойной зоне)
  ctx.save();
  ctx.translate(w * 0.3, h * 0.2);
  ctx.rotate(-0.42);
  blob(ctx, 0, 0, w * 0.42, h * 0.14, [72, 66, 150], 0.2, 0.3);
  blob(ctx, -w * 0.12, h * 0.015, w * 0.26, h * 0.08, [120, 80, 160], 0.14, 0.3);
  blob(ctx, w * 0.16, -h * 0.03, w * 0.22, h * 0.07, [60, 100, 170], 0.12, 0.3);
  ctx.restore();
}

function drawStars(ctx, L, t) {
  const { w, h, S, horizon } = L;
  const rng = makeRng(0x5eed51);
  const n = Math.round(240 * clamp((w * h) / (1600 * 900), 0.65, 1.7));
  const cols = [
    [255, 245, 230],
    [220, 230, 255],
    [255, 225, 205],
    [200, 215, 255],
    [255, 235, 240],
  ];
  ctx.save();
  for (let i = 0; i < n; i++) {
    const x = rng() * w;
    const yy = Math.pow(rng(), 1.28);
    const y = yy * (horizon + h * 0.06);
    const mag = Math.pow(rng(), 3.4);
    const rad = (0.35 + mag * 1.9) * S;
    const ph = rng() * TAU;
    const sp = 0.5 + rng() * 2.2;
    const base = 0.35 + rng() * 0.55;
    const depth = 1 - clamp(yy * 0.8, 0, 0.85);
    const alpha = base * depth * (0.62 + 0.38 * Math.sin(t * sp + ph));
    const col = cols[Math.floor(rng() * cols.length)];
    if (alpha <= 0.02) continue;
    ctx.fillStyle = css(col[0], col[1], col[2], alpha);
    ctx.beginPath();
    ctx.arc(x, y, rad, 0, TAU);
    ctx.fill();
    if (mag > 0.42) {
      // ореол и лучики у ярких звёзд
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      const tw = 0.72 + 0.28 * Math.sin(t * sp * 0.8 + ph);
      glow(ctx, x, y, rad * 7, col, alpha * 0.28 * tw);
      ctx.strokeStyle = css(col[0], col[1], col[2], alpha * 0.55 * tw);
      ctx.lineWidth = Math.max(0.6, 0.8 * S);
      const len = rad * (4.5 + mag * 6);
      ctx.beginPath();
      ctx.moveTo(x - len, y);
      ctx.lineTo(x + len, y);
      ctx.moveTo(x, y - len);
      ctx.lineTo(x, y + len);
      ctx.stroke();
      ctx.restore();
    }
  }
  // Мелкая звёздная пыль в полосе Млечного Пути
  const rng2 = makeRng(0x1a2b3c);
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  for (let i = 0; i < 130; i++) {
    const bx = rng2() * w;
    const by = h * 0.3 - bx * 0.28 + (rng2() - 0.5) * h * 0.22;
    const sp = 0.5 + rng2() * 1.4;
    const pb = rng2() * TAU;
    const rr = (0.35 + rng2() * 0.7) * S;
    if (by < 0 || by > horizon) continue;
    const a = (0.12 + rng2() * 0.3) * (0.6 + 0.4 * Math.sin(t * sp + pb));
    ctx.fillStyle = css(215, 220, 255, Math.max(0, a));
    ctx.beginPath();
    ctx.arc(bx, by, rr, 0, TAU);
    ctx.fill();
  }
  ctx.restore();
  ctx.restore();
}

/** Полукольцо планеты: несколько концентрических эллипсов с тёплым градиентом. */
function ringArc(ctx, rx, ry, a0, a1, r, strength) {
  const g = ctx.createLinearGradient(-rx, 0, rx, 0);
  g.addColorStop(0, '#ffc08a');
  g.addColorStop(0.38, '#ffe0b8');
  g.addColorStop(0.68, '#d9a6d8');
  g.addColorStop(1, '#8f80cf');
  const bands = [
    [1.24, 0.16, 0.17],
    [1.12, 0.085, 0.78],
    [0.99, 0.032, 0.95],
    [1.34, 0.026, 0.38],
  ];
  ctx.save();
  ctx.strokeStyle = g;
  ctx.lineCap = 'round';
  for (const [k, wm, am] of bands) {
    ctx.globalAlpha = clamp(am * strength, 0, 1);
    ctx.lineWidth = r * wm;
    ctx.beginPath();
    ctx.ellipse(0, 0, rx * k, ry * k, 0, a0, a1);
    ctx.stroke();
  }
  ctx.restore();
}

function drawPlanet(ctx, L, t) {
  const { S, PX, PY, PR } = L;
  const r = PR;
  const pulse = 0.88 + 0.12 * Math.sin(t * 0.6);

  // Внешнее свечение
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  glow(ctx, PX, PY, r * 2.0, [255, 165, 150], 0.16 * pulse);
  glow(ctx, PX, PY, r * 1.5, [255, 205, 165], 0.19 * pulse);
  glow(ctx, PX, PY, r * 1.15, [255, 225, 190], 0.24 * pulse);
  ctx.restore();

  // Задняя половина кольца (уходит за планету)
  ctx.save();
  ctx.translate(PX, PY);
  ctx.rotate(-0.34);
  ringArc(ctx, r * 1.82, r * 0.48, PI, TAU, r, 0.9);
  ctx.restore();

  // Диск планеты
  ctx.save();
  ctx.beginPath();
  ctx.arc(PX, PY, r, 0, TAU);
  ctx.clip();

  const pg = ctx.createRadialGradient(PX - r * 0.42, PY + r * 0.4, r * 0.04, PX - r * 0.05, PY + r * 0.05, r * 1.12);
  pg.addColorStop(0, '#fff4dd');
  pg.addColorStop(0.18, '#ffe0bd');
  pg.addColorStop(0.36, '#f6bea4');
  pg.addColorStop(0.55, '#dc94a2');
  pg.addColorStop(0.74, '#a56b9f');
  pg.addColorStop(0.9, '#62498a');
  pg.addColorStop(1, '#3b3472');
  ctx.fillStyle = pg;
  ctx.fillRect(PX - r - 2, PY - r - 2, r * 2 + 4, r * 2 + 4);

  // Полосы и кратеры
  ctx.save();
  ctx.translate(PX, PY);
  ctx.rotate(-0.3);
  const bandCols = [
    [255, 240, 220, 0.16],
    [110, 70, 140, 0.16],
    [255, 220, 190, 0.14],
    [80, 55, 120, 0.18],
    [200, 150, 190, 0.14],
  ];
  for (let i = 0; i < 8; i++) {
    const yy = (-0.82 + i * 0.21) * r;
    const c = bandCols[i % bandCols.length];
    ctx.fillStyle = css(c[0], c[1], c[2], c[3]);
    ctx.beginPath();
    ctx.ellipse((i % 2 ? 0.1 : -0.08) * r, yy, r * (1.02 + 0.08 * ((i * 7) % 3)), r * (0.08 + 0.035 * (i % 3)), 0, 0, TAU);
    ctx.fill();
  }
  const craters = [
    [-0.36, 0.18, 0.15],
    [0.22, -0.3, 0.1],
    [0.36, 0.36, 0.13],
    [-0.12, -0.46, 0.08],
    [-0.55, -0.1, 0.07],
  ];
  for (const [cx, cy, cr] of craters) {
    ctx.fillStyle = css(96, 66, 130, 0.2);
    ctx.beginPath();
    ctx.ellipse(cx * r, cy * r, cr * r, cr * r * 0.82, 0, 0, TAU);
    ctx.fill();
    ctx.fillStyle = css(255, 230, 205, 0.12);
    ctx.beginPath();
    ctx.ellipse(cx * r - cr * r * 0.22, cy * r - cr * r * 0.24, cr * r * 0.62, cr * r * 0.42, 0, 0, TAU);
    ctx.fill();
  }
  ctx.restore();

  // Тень терминатора (свет слева-снизу, тень справа-сверху)
  const sh = ctx.createRadialGradient(PX - r * 0.5, PY + r * 0.45, r * 0.35, PX - r * 0.35, PY + r * 0.32, r * 1.6);
  sh.addColorStop(0, 'rgba(10,8,40,0)');
  sh.addColorStop(0.55, 'rgba(10,8,40,0.12)');
  sh.addColorStop(0.82, 'rgba(8,7,36,0.62)');
  sh.addColorStop(1, 'rgba(5,5,28,0.9)');
  ctx.fillStyle = sh;
  ctx.fillRect(PX - r - 2, PY - r - 2, r * 2 + 4, r * 2 + 4);
  ctx.restore();

  // Тонкий светящийся ободок атмосферы
  ctx.save();
  ctx.lineWidth = 1.6 * S;
  ctx.strokeStyle = 'rgba(255, 225, 195, 0.55)';
  ctx.shadowColor = 'rgba(255, 190, 150, 0.8)';
  ctx.shadowBlur = 10 * S;
  ctx.beginPath();
  ctx.arc(PX, PY, r - 0.8 * S, 0, TAU);
  ctx.stroke();
  ctx.restore();

  // Передняя половина кольца
  ctx.save();
  ctx.translate(PX, PY);
  ctx.rotate(-0.34);
  ringArc(ctx, r * 1.82, r * 0.48, 0, PI, r, 1);
  ctx.restore();

  // Искры на кольце
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  for (let i = 0; i < 6; i++) {
    const a = -0.6 + i * 0.62 + Math.sin(t * 0.35 + i * 1.7) * 0.1;
    const lx = Math.cos(a) * r * 1.82;
    const ly = Math.sin(a) * r * 0.48;
    const tilt = -0.34;
    const px = PX + lx * Math.cos(tilt) - ly * Math.sin(tilt);
    const py = PY + lx * Math.sin(tilt) + ly * Math.cos(tilt);
    const tw = 0.4 + 0.6 * (0.5 + 0.5 * Math.sin(t * (0.9 + i * 0.13) + i * 2.1));
    const rr = (2.2 + (i % 2) * 1.4) * S;
    glow(ctx, px, py, rr * 4, [255, 230, 200], 0.38 * tw);
    ctx.fillStyle = css(255, 250, 235, 0.8 * tw);
    ctx.beginPath();
    ctx.arc(px, py, rr * 0.42, 0, TAU);
    ctx.fill();
  }
  ctx.restore();
}

function drawCirrus(ctx, L, t) {
  const { w, h, S } = L;
  const rng = makeRng(0xc1aa0);
  const span = w + 900 * S;
  ctx.save();
  ctx.lineCap = 'round';
  for (let i = 0; i < 12; i++) {
    const y = h * (0.1 + rng() * 0.38);
    const len = (0.16 + rng() * 0.3) * w;
    const speed = 4 + rng() * 9;
    const x = ((rng() * span + t * speed * S) % span) - 450 * S;
    const a = (0.05 + rng() * 0.1) * (0.55 + 0.45 * Math.sin(clamp(y / h, 0, 0.6) * 3 + 0.5));
    const thick = (1.2 + rng() * 2.4) * S;
    const drop = (rng() - 0.5) * 56 * S;
    const col = rng() < 0.5 ? [255, 208, 190] : [235, 195, 220];
    for (let k = 0; k < 3; k++) {
      const yy = y + (k - 1) * 5 * S;
      const x0 = x + k * len * 0.1;
      const x1 = x0 + len * (0.8 + k * 0.1);
      ctx.beginPath();
      ctx.moveTo(x0, yy);
      ctx.bezierCurveTo(x0 + len * 0.25, yy - 14 * S - drop * 0.5, x0 + len * 0.55, yy + 16 * S + drop * 0.6, x1, yy + drop);
      ctx.strokeStyle = css(col[0], col[1], col[2], a * (k === 1 ? 0.9 : 0.5));
      ctx.lineWidth = thick * (k === 1 ? 2.4 : 1.1);
      ctx.stroke();
    }
  }
  ctx.restore();
}

// ---------------------------------------------------------------------------
//  Горы, туман, облачное море
// ---------------------------------------------------------------------------

const MOUNTAINS = [
  {
    // Дальний хребет — самый светлый и дымчатый
    base: 0.705,
    sharp: 1.35,
    seed: 1.7,
    jag: 0.7,
    top: '#5b4788',
    mid: '#8a5287',
    bottom: '#d48582',
    rimA: 0.5,
    snow: 0.16,
    haze: 0.34,
    fog: [238, 160, 150, 0.2],
    peaks: [
      { x: 0.02, h: 0.115, w: 0.12 },
      { x: 0.12, h: 0.155, w: 0.1 },
      { x: 0.22, h: 0.13, w: 0.085 },
      { x: 0.33, h: 0.19, w: 0.13 },
      { x: 0.44, h: 0.14, w: 0.09 },
      { x: 0.545, h: 0.17, w: 0.1 },
      { x: 0.645, h: 0.135, w: 0.11 },
      { x: 0.75, h: 0.18, w: 0.12 },
      { x: 0.86, h: 0.14, w: 0.1 },
      { x: 0.955, h: 0.16, w: 0.1 },
      { x: 1.05, h: 0.13, w: 0.1 },
    ],
  },
  {
    // Средний хребет
    base: 0.775,
    sharp: 1.25,
    seed: 7.3,
    jag: 0.9,
    top: '#3d306c',
    mid: '#5e3975',
    bottom: '#a05a75',
    rimA: 0.62,
    snow: 0.26,
    haze: 0.3,
    fog: [224, 140, 145, 0.24],
    peaks: [
      { x: 0.06, h: 0.12, w: 0.11 },
      { x: 0.16, h: 0.165, w: 0.1 },
      { x: 0.27, h: 0.11, w: 0.08 },
      { x: 0.37, h: 0.175, w: 0.12 },
      { x: 0.49, h: 0.14, w: 0.105 },
      { x: 0.6, h: 0.165, w: 0.11 },
      { x: 0.71, h: 0.12, w: 0.09 },
      { x: 0.81, h: 0.15, w: 0.11 },
      { x: 0.93, h: 0.125, w: 0.1 },
    ],
  },
  {
    // Ближние тёмные холмы
    base: 0.875,
    sharp: 0.95,
    seed: 12.1,
    jag: 1.1,
    top: '#211d45',
    mid: '#2a2148',
    bottom: '#3b2852',
    rimA: 0.42,
    snow: 0,
    haze: 0.2,
    fog: [120, 82, 128, 0.28],
    peaks: [
      { x: 0.0, h: 0.075, w: 0.16 },
      { x: 0.13, h: 0.13, w: 0.13 },
      { x: 0.25, h: 0.085, w: 0.11 },
      { x: 0.38, h: 0.12, w: 0.14 },
      { x: 0.52, h: 0.1, w: 0.13 },
      { x: 0.66, h: 0.15, w: 0.14 },
      { x: 0.8, h: 0.11, w: 0.13 },
      { x: 0.93, h: 0.135, w: 0.14 },
      { x: 1.06, h: 0.09, w: 0.14 },
    ],
  },
];

function ridgeY(L, cfg, x) {
  const { w, h, S } = L;
  let hh = 0;
  for (const p of cfg.peaks) {
    const d = Math.abs(x - p.x * w) / (p.w * w);
    if (d < 1) {
      const v = Math.pow(1 - d, cfg.sharp) * p.h;
      if (v > hh) hh = v;
    }
  }
  let height = hh * h;
  if (height > 0) {
    const env = clamp(height / (0.12 * h), 0, 1);
    height += (hash(x * 0.031 / Math.max(0.6, S) + cfg.seed * 9.7) - 0.5) * cfg.jag * 6 * S * env;
    height += Math.sin(x * 0.012 / Math.max(0.6, S) + cfg.seed) * cfg.jag * 2.2 * S * env;
  }
  return cfg.base * h - height;
}

function drawMountains(ctx, L) {
  const { w, h, S } = L;
  for (let li = 0; li < MOUNTAINS.length; li++) {
    const cfg = MOUNTAINS[li];
    const step = Math.max(4.5, 6 * S);
    const pts = [];
    let minY = h;
    for (let x = -24 * S; x <= w + 24 * S; x += step) {
      const y = ridgeY(L, cfg, x);
      pts.push([x, y]);
      if (y < minY) minY = y;
    }
    const baseY = cfg.base * h;

    // Силуэт
    ctx.beginPath();
    ctx.moveTo(pts[0][0], h + 4);
    for (const [x, y] of pts) ctx.lineTo(x, y);
    ctx.lineTo(pts[pts.length - 1][0], h + 4);
    ctx.closePath();
    ctx.fillStyle = lin(ctx, 0, minY, 0, baseY + 20 * S, [
      [0, cfg.top],
      [0.45, cfg.mid],
      [0.82, cfg.bottom],
      [1, cfg.bottom],
    ]);
    ctx.fill();

    // Детали внутри силуэта
    ctx.save();
    ctx.clip();
    // Закатная дымка у горизонта
    const warm = ctx.createRadialGradient(L.SUNX, L.horizon, 0, L.SUNX, L.horizon, w * 0.62);
    warm.addColorStop(0, css(255, 175, 120, cfg.haze * 0.9));
    warm.addColorStop(0.45, css(255, 150, 110, cfg.haze * 0.45));
    warm.addColorStop(1, css(255, 140, 110, 0));
    ctx.fillStyle = warm;
    ctx.fillRect(0, 0, w, h);
    // Светлые снежные грани на вершинах
    if (cfg.snow > 0) {
      for (const p of cfg.peaks) {
        const px = p.x * w;
        const py = ridgeY(L, cfg, px);
        const topH = p.h * h;
        const halfW = p.w * w * 0.55;
        const g2 = lin(ctx, 0, py, 0, py + topH * 0.55, [
          [0, css(255, 235, 225, cfg.snow)],
          [0.6, css(255, 210, 195, cfg.snow * 0.4)],
          [1, css(255, 200, 190, 0)],
        ]);
        ctx.fillStyle = g2;
        ctx.beginPath();
        ctx.moveTo(px, py + 2 * S);
        ctx.lineTo(px - halfW * 0.55, py + topH * 0.42);
        ctx.lineTo(px - halfW * 0.18, py + topH * 0.3);
        ctx.lineTo(px + halfW * 0.05, py + topH * 0.44);
        ctx.lineTo(px + halfW * 0.34, py + topH * 0.34);
        ctx.lineTo(px + halfW * 0.62, py + topH * 0.5);
        ctx.closePath();
        ctx.fill();
      }
    }
    // Тёмные правые склоны (объём)
    for (const p of cfg.peaks) {
      const px = p.x * w;
      const py = ridgeY(L, cfg, px);
      const topH = p.h * h;
      const halfW = p.w * w * 0.55;
      ctx.fillStyle = 'rgba(8, 8, 32, 0.16)';
      ctx.beginPath();
      ctx.moveTo(px, py + 2 * S);
      ctx.lineTo(px + halfW * 1.0, py + topH * 0.98);
      ctx.lineTo(px + halfW * 0.2, py + topH * 0.9);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();

    // Контровой свет по гребню
    ctx.save();
    const rg = lin(ctx, 0, 0, w, 0, [
      [0, css(255, 200, 170, 0)],
      [0.22, css(255, 200, 170, 0.25 * cfg.rimA)],
      [0.5, css(255, 205, 170, cfg.rimA)],
      [0.65, css(255, 190, 160, cfg.rimA * 0.8)],
      [0.85, css(255, 175, 160, cfg.rimA * 0.35)],
      [1, css(255, 170, 160, 0.1 * cfg.rimA)],
    ]);
    ctx.strokeStyle = rg;
    ctx.lineWidth = (1.2 + li * 0.4) * S;
    ctx.lineJoin = 'round';
    ctx.shadowColor = 'rgba(255, 180, 140, 0.55)';
    ctx.shadowBlur = (li === 0 ? 5 : 7) * S;
    ctx.beginPath();
    for (let i = 0; i < pts.length; i++) {
      const [x, y] = pts[i];
      if (i) ctx.lineTo(x, y);
      else ctx.moveTo(x, y);
    }
    ctx.stroke();
    ctx.restore();

    // Туман у подошвы — мягкие клубы (без горизонтальных полос)
    const fogRng = makeRng(0xf06 + li * 17);
    const fogCol = [cfg.fog[0], cfg.fog[1], cfg.fog[2]];
    for (let i = 0; i < 9; i++) {
      const fx = (((i + 0.15 + fogRng() * 0.7) / 9) * 1.1 - 0.05) * w;
      const fy = baseY - 10 * S + (fogRng() - 0.5) * 24 * S;
      blob(
        ctx,
        fx,
        fy,
        (64 + fogRng() * 100) * S,
        (11 + fogRng() * 15) * S,
        fogCol,
        cfg.fog[3] * (0.7 + fogRng() * 0.6),
        0.42,
      );
    }
  }
}

/** Облачное море у горизонта: тёплые мягкие гряды, медленно плывущие вправо. */
function drawHorizonClouds(ctx, L, t) {
  const { w, h, S, horizon } = L;
  const rng = makeRng(0xc10d5);
  const span = w + 500 * S;
  ctx.save();
  for (let i = 0; i < 16; i++) {
    const depth = rng();
    const y = horizon + (depth - 0.35) * h * 0.11;
    const rx = (0.07 + rng() * 0.15) * w * (0.7 + depth * 0.5);
    const ry = rx * (0.14 + rng() * 0.12);
    const speed = 5 + depth * 11;
    const x = ((rng() * span + t * speed * S) % span) - 250 * S;
    const kind = rng();
    const col = kind < 0.45 ? [255, 170, 140] : kind < 0.75 ? [250, 195, 170] : [190, 140, 195];
    const a = (0.14 + rng() * 0.16) * (0.65 + depth * 0.5);
    blob(ctx, x, y, rx, ry, col, a, 0.35);
    if (rng() < 0.45) blob(ctx, x + rx * 0.6, y - ry * 0.35, rx * 0.55, ry * 0.7, [255, 215, 190], a * 0.7, 0.3);
  }
  // Тонкие изогнутые светящиеся пряди облаков
  const rng2 = makeRng(0x77aa);
  ctx.lineCap = 'round';
  for (let i = 0; i < 7; i++) {
    const y = horizon - h * 0.035 + rng2() * h * 0.075;
    const len = (0.1 + rng2() * 0.2) * w;
    const lift = (12 + rng2() * 20) * S;
    const x = ((rng2() * span + t * (3 + rng2() * 5) * S) % span) - 250 * S;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.bezierCurveTo(x + len * 0.3, y - lift, x + len * 0.66, y + lift * 0.5, x + len, y - lift * 0.45);
    ctx.strokeStyle = css(255, 215, 185, 0.13 + rng2() * 0.1);
    ctx.lineWidth = (3 + rng2() * 5) * S;
    ctx.stroke();
  }
  // Более плотные клочья у самой линии горизонта
  const rng3 = makeRng(0x3c1d);
  for (let i = 0; i < 10; i++) {
    const y = horizon - h * 0.012 + rng3() * h * 0.05;
    const rx = (0.035 + rng3() * 0.075) * w;
    const x = ((rng3() * span + t * (4 + rng3() * 7) * S) % span) - 250 * S;
    const kind = rng3();
    const col = kind < 0.5 ? [255, 198, 160] : kind < 0.8 ? [255, 225, 195] : [214, 170, 205];
    blob(ctx, x, y, rx, rx * (0.16 + rng3() * 0.1), col, 0.16 + rng3() * 0.14, 0.4);
  }
  // Низкая дымка в долине за утёсом — добавляет глубины переднему плану
  const rng4 = makeRng(0x10c10d);
  for (let i = 0; i < 8; i++) {
    const x = w * (0.4 + i * 0.07) + (rng4() - 0.5) * w * 0.04;
    const y = h * (0.815 + rng4() * 0.05) + Math.sin(t * 0.14 + i * 1.2) * 3 * S;
    blob(
      ctx,
      x,
      y,
      w * (0.065 + rng4() * 0.055),
      h * (0.016 + rng4() * 0.016),
      i % 2 ? [244, 186, 196] : [210, 172, 205],
      0.18 + rng4() * 0.12,
      0.4,
    );
  }
  ctx.restore();
}

// ---------------------------------------------------------------------------
//  Парящий остров
// ---------------------------------------------------------------------------

/** Верхняя кромка плато острова (локальные координаты острова). */
const ISLAND_TOP = [
  [-238, 8],
  [-218, -4],
  [-192, -12],
  [-160, -19],
  [-128, -22],
  [-96, -19],
  [-66, -18],
  [-36, -24],
  [-4, -27],
  [28, -25],
  [62, -22],
  [96, -17],
  [128, -21],
  [158, -24],
  [188, -15],
  [214, -6],
  [236, 8],
];

function islandTopY(x) {
  const pts = ISLAND_TOP;
  if (x <= pts[0][0]) return pts[0][1];
  for (let i = 0; i < pts.length - 1; i++) {
    const [x0, y0] = pts[i];
    const [x1, y1] = pts[i + 1];
    if (x <= x1) return lerp(y0, y1, (x - x0) / (x1 - x0));
  }
  return pts[pts.length - 1][1];
}

/** Пучок облаков (мягкие тёплые/сиреневые клубы). */
function cloudPuff(ctx, x, y, rx, ry, col, a, t, ph) {
  const dx = Math.sin(t * 0.11 + ph) * 7;
  ctx.save();
  ctx.translate(dx, 0);
  blob(ctx, x, y, rx, ry, col, a, 0.36);
  blob(ctx, x - rx * 0.45, y + ry * 0.24, rx * 0.55, ry * 0.72, col, a * 0.9, 0.4);
  blob(ctx, x + rx * 0.38, y - ry * 0.15, rx * 0.5, ry * 0.68, [255, 225, 215], a * 0.62, 0.36);
  blob(ctx, x + rx * 0.05, y - ry * 0.32, rx * 0.42, ry * 0.5, [255, 235, 225], a * 0.42, 0.32);
  ctx.restore();
}

/** Небольшой парящий камень (локальные координаты острова). */
function drawRockLocal(ctx, t, x, y, r, seed, opts = {}) {
  const rng = makeRng(seed * 7919 + 13);
  const yy = y + Math.sin(t * 0.6 + seed) * (opts.bob ?? 2.5);
  ctx.save();
  ctx.translate(x, yy);
  const n = 7 + Math.floor(rng() * 2);
  const pts = [];
  for (let i = 0; i < n; i++) {
    const a = (i / n) * TAU - 0.45;
    const rr = r * (0.72 + rng() * 0.52);
    pts.push([Math.cos(a) * rr * 1.15, Math.sin(a) * rr * 0.86 + (Math.sin(a) > 0 ? r * 0.18 : 0)]);
  }
  ctx.beginPath();
  pts.forEach(([px, py], i) => (i ? ctx.lineTo(px, py) : ctx.moveTo(px, py)));
  ctx.closePath();
  ctx.fillStyle = lin(ctx, 0, -r, 0, r * 1.2, [
    [0, '#3c2e58'],
    [0.45, '#241c40'],
    [1, '#0d0d24'],
  ]);
  ctx.fill();
  // Тёплый контровой свет
  ctx.strokeStyle = 'rgba(255, 185, 140, 0.45)';
  ctx.lineWidth = 1.2;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(-r * 0.85, -r * 0.2);
  ctx.quadraticCurveTo(-r * 0.4, -r * 0.85, r * 0.2, -r * 0.75);
  ctx.stroke();
  // Травинки на макушке
  if (opts.grass) {
    for (let i = 0; i < 5; i++) {
      const gx = (rng() - 0.5) * r * 0.9;
      const len = r * (0.35 + rng() * 0.4);
      const sway = Math.sin(t * 1.2 + i + seed) * 2.2;
      ctx.strokeStyle = i % 2 ? '#3f6a55' : '#2a4a52';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(gx, -r * 0.62);
      ctx.quadraticCurveTo(gx + sway * 0.4, -r * 0.62 - len * 0.6, gx + sway + (rng() - 0.5) * 3, -r * 0.62 - len);
      ctx.stroke();
    }
  }
  ctx.restore();
}

/** Каменная арка с руной и фонариком. */
function stoneArch(ctx, cx, baseY, sc, t, ph) {
  ctx.save();
  const stone = '#2f284d';
  const stoneLit = '#453a62';
  // опоры
  ctx.fillStyle = stone;
  ctx.fillRect(cx - 15 * sc, baseY - 34 * sc, 7 * sc, 34 * sc);
  ctx.fillRect(cx + 8 * sc, baseY - 34 * sc, 7 * sc, 34 * sc);
  // арка
  ctx.beginPath();
  ctx.arc(cx, baseY - 34 * sc, 15 * sc, PI, 0, false);
  ctx.lineWidth = 7.5 * sc;
  ctx.strokeStyle = stone;
  ctx.stroke();
  // тёплый контровой свет слева
  ctx.strokeStyle = 'rgba(255, 185, 140, 0.65)';
  ctx.lineWidth = 1.2 * sc;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(cx - 15 * sc, baseY);
  ctx.lineTo(cx - 15 * sc, baseY - 34 * sc);
  ctx.arc(cx, baseY - 34 * sc, 15 * sc, PI, PI * 1.45);
  ctx.stroke();
  // внутренняя тень
  ctx.strokeStyle = 'rgba(8, 7, 24, 0.55)';
  ctx.lineWidth = 1.5 * sc;
  ctx.beginPath();
  ctx.arc(cx, baseY - 34 * sc, 11.2 * sc, PI * 1.05, PI * 1.95);
  ctx.stroke();
  // капители
  ctx.fillStyle = stoneLit;
  ctx.fillRect(cx - 16.5 * sc, baseY - 37 * sc, 9 * sc, 4 * sc);
  ctx.fillRect(cx + 7.5 * sc, baseY - 37 * sc, 9 * sc, 4 * sc);
  // руна на замковом камне
  const gp = 0.55 + 0.45 * Math.sin(t * 1.1 + ph);
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  glow(ctx, cx, baseY - 51 * sc, 14 * sc, [140, 240, 255], 0.62 * gp);
  ctx.fillStyle = css(210, 252, 255, 0.9);
  ctx.beginPath();
  ctx.arc(cx, baseY - 51 * sc, 1.7 * sc, 0, TAU);
  ctx.fill();
  // фонарик под аркой
  const lp = 0.65 + 0.35 * Math.sin(t * 1.7 + ph + 1);
  glow(ctx, cx - 6 * sc, baseY - 24 * sc, 14 * sc, [255, 205, 140], 0.62 * lp);
  ctx.restore();
  ctx.strokeStyle = 'rgba(15, 14, 34, 0.9)';
  ctx.lineWidth = 1 * sc;
  ctx.beginPath();
  ctx.moveTo(cx - 6 * sc, baseY - 37 * sc);
  ctx.lineTo(cx - 6 * sc, baseY - 26 * sc);
  ctx.stroke();
  ctx.fillStyle = '#ffd48a';
  ctx.beginPath();
  ctx.arc(cx - 6 * sc, baseY - 24 * sc, 2.2 * sc, 0, TAU);
  ctx.fill();
  ctx.restore();
}

/** Маленькое светящееся деревце на острове. */
function miniTree(ctx, t, x, y, size, seed, tone) {
  const rng = makeRng(Math.round(seed * 131 + 7));
  const pulse = 0.8 + 0.2 * Math.sin(t * 1.0 + seed);
  const glowCol = tone === 'pink' ? [255, 150, 190] : [85, 230, 200];
  ctx.save();
  ctx.translate(x, y);
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  blob(ctx, 0, -size * 1.25, size * 2.0, size * 1.8, glowCol, 0.18 * pulse);
  ctx.restore();
  // ствол
  ctx.strokeStyle = '#16242e';
  ctx.lineWidth = size * 0.16;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.quadraticCurveTo(-size * 0.12, -size * 0.6, size * 0.06, -size * 0.95);
  ctx.stroke();
  // тёмная листва
  for (let i = 0; i < 7; i++) {
    const a = rng() * TAU;
    const rr = rng() * size * 0.55;
    blob(
      ctx,
      Math.cos(a) * rr * 1.1 + size * 0.05,
      -size * 1.2 + Math.sin(a) * rr * 0.7,
      size * (0.55 + rng() * 0.3),
      size * (0.45 + rng() * 0.25),
      tone === 'pink' ? [140, 60, 100] : [16, 70, 74],
      0.85,
      0.55,
    );
  }
  // светящиеся листья
  for (let i = 0; i < 6; i++) {
    const a = rng() * TAU;
    const rr = rng() * size * 0.5;
    blob(
      ctx,
      Math.cos(a) * rr + size * 0.05 - size * 0.12,
      -size * 1.25 + Math.sin(a) * rr * 0.65 - size * 0.15,
      size * (0.28 + rng() * 0.2),
      size * (0.24 + rng() * 0.16),
      tone === 'pink' ? [255, 160, 200] : [100, 235, 208],
      0.6,
      0.4,
    );
  }
  // искры
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  for (let i = 0; i < 4; i++) {
    const a = rng() * TAU;
    const rr = rng() * size * 0.8;
    const tw = 0.5 + 0.5 * Math.sin(t * (1.2 + rng()) + i * 2.1);
    glow(
      ctx,
      size * 0.05 + Math.cos(a) * rr,
      -size * 1.25 + Math.sin(a) * rr * 0.6,
      size * 0.4,
      tone === 'pink' ? [255, 200, 220] : [160, 255, 230],
      0.5 * tw,
    );
  }
  ctx.restore();
  ctx.restore();
}

/** Светящееся Мировое Древо на острове (начало координат — основание ствола). */
function drawWorldTree(ctx, t, bx, by) {
  ctx.save();
  ctx.translate(bx, by);
  const pulse = 0.82 + 0.18 * Math.sin(t * 0.9);

  // Ореол крон
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  blob(ctx, 10, -150, 195, 165, [85, 230, 200], 0.2 * pulse, 0.3);
  blob(ctx, 14, -158, 120, 105, [255, 230, 165], 0.16 * pulse, 0.25);
  blob(ctx, 30, -130, 70, 60, [255, 245, 210], 0.16 * pulse, 0.2);
  ctx.restore();

  // Корни
  ctx.strokeStyle = '#122430';
  ctx.lineCap = 'round';
  for (const [dx, dy, ww] of [
    [-13, 3, 4.4],
    [-6, 5, 3.4],
    [8, 4, 3.6],
    [14, 2, 3],
  ]) {
    ctx.beginPath();
    ctx.moveTo(dx * 0.5, -8);
    ctx.quadraticCurveTo(dx * 1.7, -1, dx * 2.9 + Math.sin(t * 1.0 + dx) * 1.2, dy + 5);
    ctx.lineWidth = ww;
    ctx.stroke();
  }

  // Ствол (широкий, с изгибом и корневыми наплывами)
  ctx.beginPath();
  ctx.moveTo(-19, 0);
  ctx.bezierCurveTo(-12, -16, -17, -40, -12, -62);
  ctx.bezierCurveTo(-9, -82, -14, -100, -23, -114);
  ctx.lineTo(-12, -123);
  ctx.bezierCurveTo(-2, -108, 0, -90, 2, -76);
  ctx.bezierCurveTo(6, -54, 12, -28, 14, 0);
  ctx.closePath();
  ctx.fillStyle = lin(ctx, -14, 0, 12, 0, [
    [0, '#c08657'],
    [0.2, '#6a4d45'],
    [0.5, '#3a2f3c'],
    [0.8, '#1c202c'],
    [1, '#0e141e'],
  ]);
  ctx.fill();
  // Тёплый контровой свет на стволе
  ctx.save();
  ctx.strokeStyle = 'rgba(255, 190, 130, 0.65)';
  ctx.lineWidth = 1.8;
  ctx.shadowColor = 'rgba(255, 170, 110, 0.8)';
  ctx.shadowBlur = 6;
  ctx.beginPath();
  ctx.moveTo(-19, 0);
  ctx.bezierCurveTo(-12, -16, -17, -40, -12, -62);
  ctx.bezierCurveTo(-9, -82, -14, -100, -23, -114);
  ctx.stroke();
  ctx.restore();
  // Кора: тёплые и холодные штрихи
  ctx.save();
  ctx.lineCap = 'round';
  ctx.strokeStyle = 'rgba(16, 22, 30, 0.55)';
  ctx.lineWidth = 1.3;
  ctx.beginPath();
  ctx.moveTo(-10, -14);
  ctx.bezierCurveTo(-6, -30, -10, -46, -6, -62);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(4, -10);
  ctx.bezierCurveTo(7, -28, 4, -46, 6, -62);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(255, 205, 150, 0.35)';
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.moveTo(-15, -6);
  ctx.bezierCurveTo(-9, -20, -13, -40, -9, -58);
  ctx.stroke();
  ctx.restore();
  // Холодная подсветка ствола от крон
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  blob(ctx, 0, -84, 26, 38, [130, 245, 215], 0.18 * pulse, 0.35);
  ctx.restore();

  // Ветви
  const branches = [
    [-2, -108, -44, -130, -14, -140],
    [-2, -110, -26, -152, -10, -164],
    [0, -112, 20, -162, 22, -174],
    [4, -108, 48, -150, 60, -156],
    [6, -98, 40, -122, 74, -128],
  ];
  for (const [x0, y0, cx, cy, x1, y1] of branches) {
    ctx.strokeStyle = '#1a2b34';
    ctx.lineWidth = 6;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(x0, y0);
    ctx.quadraticCurveTo(cx, cy, x1, y1);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(255, 190, 135, 0.35)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(x0 - 1, y0 - 1);
    ctx.quadraticCurveTo(cx - 1, cy - 1, x1 - 1, y1 - 1);
    ctx.stroke();
  }

  // Крона: [x, y, radius, golden?]
  const clusters = [
    [-42, -134, 40, 0],
    [-10, -150, 48, 1],
    [26, -170, 50, 0],
    [62, -152, 46, 1],
    [90, -126, 34, 0],
    [-62, -112, 28, 1],
    [-22, -108, 32, 0],
    [14, -122, 38, 1],
    [48, -126, 38, 0],
    [78, -100, 26, 1],
    [-8, -184, 30, 0],
    [40, -200, 32, 1],
    [70, -180, 28, 0],
    [112, -142, 22, 1],
    [12, -96, 24, 0],
  ];
  // Плотная тёмная масса листвы
  for (const [cx, cy, r] of clusters) blob(ctx, cx, cy, r * 1.02, r * 0.92, [14, 62, 66], 0.9, 0.62);
  // «Листовые» бугорки по краю крон — силуэт становится живописнее
  const rngB = makeRng(0x1eaf);
  for (const [cx, cy, r] of clusters) {
    for (let i = 0; i < 5; i++) {
      const a = rngB() * TAU;
      const rr = r * (0.76 + rngB() * 0.32);
      const px = cx + Math.cos(a) * rr;
      const py = cy + Math.sin(a) * rr * 0.82;
      const lr = r * (0.2 + rngB() * 0.15);
      blob(ctx, px, py, lr, lr * 0.82, rngB() < 0.38 ? [66, 184, 160] : [22, 96, 92], 0.72, 0.62);
    }
  }
  // Средний слой
  for (const [cx, cy, r, k] of clusters) {
    blob(ctx, cx - r * 0.08, cy - r * 0.1, r * 0.82, r * 0.74, k ? [52, 160, 148] : [40, 138, 132], 0.72, 0.55);
  }
  // Светящиеся вершины
  for (const [cx, cy, r, k] of clusters) {
    blob(ctx, cx - r * 0.18, cy - r * 0.24, r * 0.56, r * 0.5, k ? [140, 250, 220] : [105, 225, 202], 0.6, 0.45);
  }
  // Золотые акценты
  for (const [cx, cy, r, k] of clusters) {
    if (k) blob(ctx, cx + r * 0.12, cy - r * 0.05, r * 0.36, r * 0.3, [255, 226, 150], 0.42, 0.35);
  }
  // Тёплое ядро и золотые блики в глубине крон
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  blob(ctx, 16, -152, 62, 48, [255, 232, 170], 0.26, 0.32);
  blob(ctx, 52, -172, 34, 28, [255, 240, 190], 0.22, 0.3);
  ctx.restore();
  // Розовые «соцветия» по краям крон
  for (const [cx, cy, r] of [
    [-48, -124, 17],
    [86, -148, 15],
    [22, -196, 13],
    [-6, -116, 12],
    [104, -128, 11],
  ]) {
    blob(ctx, cx, cy, r, r * 0.78, [255, 168, 204], 0.52, 0.38);
    blob(ctx, cx - r * 0.2, cy - r * 0.2, r * 0.45, r * 0.36, [255, 222, 235], 0.5, 0.34);
  }
  // Розовые «цветы» по краям
  for (const [cx, cy, r, k] of clusters) {
    if (!k) blob(ctx, cx + r * 0.5, cy + r * 0.16, r * 0.24, r * 0.2, [255, 170, 205], 0.46, 0.35);
  }
  // Чёткие листочки-мазки для «анимешной» фактуры
  const rng = makeRng(0x7ee1);
  for (const [cx, cy, r] of clusters) {
    for (let i = 0; i < 5; i++) {
      const a = rng() * TAU;
      const rr = r * (0.25 + rng() * 0.7);
      const px = cx + Math.cos(a) * rr;
      const py = cy + Math.sin(a) * rr * 0.85;
      const bright = rng() < 0.76;
      ctx.fillStyle = bright ? css(196, 255, 238, 0.38 + rng() * 0.3) : css(10, 52, 56, 0.24);
      ctx.beginPath();
      ctx.ellipse(px, py, (2.0 + rng() * 3.2) * (r / 40 + 0.5), (1.1 + rng() * 1.8) * (r / 40 + 0.5), a, 0, TAU);
      ctx.fill();
    }
  }
  // Мерцающие искры в кроне
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  const rngS = makeRng(0x1c0de);
  for (let i = 0; i < 26; i++) {
    const a = rngS() * TAU;
    const rr = Math.sqrt(rngS()) * 108;
    const px = 30 + Math.cos(a) * rr;
    const py = -150 + Math.sin(a) * rr * 0.78;
    const tw = 0.35 + 0.65 * (0.5 + 0.5 * Math.sin(t * (0.7 + rngS() * 1.5) + i * 1.9));
    const sz = (2 + rngS() * 3.2) * (0.5 + tw * 0.5);
    glow(ctx, px, py, sz * 5, rngS() < 0.3 ? [255, 235, 170] : [150, 255, 225], 0.55 * tw);
    ctx.fillStyle = css(245, 255, 245, 0.85 * tw);
    ctx.beginPath();
    ctx.arc(px, py, sz * 0.42, 0, TAU);
    ctx.fill();
  }
  ctx.restore();

  // Свисающие светящиеся нити
  ctx.save();
  ctx.lineCap = 'round';
  const strands = [
    [-38, -108, 34, 0.4],
    [-12, -96, 42, 1.3],
    [20, -98, 48, 2.2],
    [52, -106, 40, 0.9],
    [86, -102, 30, 2.8],
  ];
  for (const [sx, sy, len, ph] of strands) {
    const sway = Math.sin(t * 1.1 + ph) * 5;
    ctx.strokeStyle = 'rgba(140, 245, 220, 0.5)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(sx, sy);
    ctx.bezierCurveTo(sx + 2, sy + len * 0.35, sx + sway * 0.5, sy + len * 0.7, sx + sway, sy + len);
    ctx.stroke();
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    glow(ctx, sx + sway, sy + len, 8, [190, 255, 235], 0.55 * (0.6 + 0.4 * Math.sin(t * 1.5 + ph)));
    ctx.restore();
  }
  ctx.restore();

  // Короткие веточки, выглядывающие из-под листвы
  ctx.save();
  ctx.strokeStyle = 'rgba(12, 28, 36, 0.9)';
  ctx.lineWidth = 2.4;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(16, -92);
  ctx.quadraticCurveTo(26, -106, 38, -112);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(-18, -92);
  ctx.quadraticCurveTo(-30, -102, -42, -104);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(255, 190, 135, 0.4)';
  ctx.lineWidth = 1.1;
  ctx.beginPath();
  ctx.moveTo(17, -94);
  ctx.quadraticCurveTo(27, -108, 38, -114);
  ctx.stroke();
  ctx.restore();

  ctx.restore();
}

function drawIsland(ctx, L, t) {
  const { w, h, S } = L;
  const bob = Math.sin(t * 0.34) * 3.2;
  ctx.save();
  ctx.translate(L.ISX, L.ISY + bob * S);
  ctx.scale(S, S);

  // --- Свечение вокруг острова (тёплое + холодное) ---
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  blob(ctx, 38, -150, 240, 215, [90, 235, 205], 0.2, 0.3);
  blob(ctx, 46, -160, 150, 140, [255, 225, 160], 0.12, 0.3);
  blob(ctx, -76, 70, 46, 160, [110, 225, 255], 0.1, 0.32);
  ctx.restore();

  // --- Дальние островки и задние облака ---
  drawRockLocal(ctx, t, -266, 16, 36, 11.3, { grass: true });
  drawRockLocal(ctx, t, 262, 56, 28, 23.7, { grass: true });
  drawRockLocal(ctx, t, -304, 132, 14, 31.1, { grass: false });
  drawRockLocal(ctx, t, 296, 152, 12, 37.9, { grass: false });
  drawRockLocal(ctx, t, -232, 96, 15, 67.1, { grass: true });
  cloudPuff(ctx, -170, 150, 165, 44, [240, 180, 190], 0.26, t, 0.2);
  cloudPuff(ctx, 170, 138, 150, 40, [224, 172, 204], 0.26, t, 1.5);
  cloudPuff(ctx, 0, 172, 210, 48, [236, 182, 198], 0.24, t, 0.9);
  cloudPuff(ctx, -230, 112, 96, 30, [236, 190, 208], 0.3, t, 2.4);
  cloudPuff(ctx, 244, 108, 84, 28, [250, 200, 200], 0.28, t, 1.2);

  // --- Скальное тело ---
  const traceRock = () => {
    ctx.beginPath();
    ctx.moveTo(-236, 6);
    // левый склон
    ctx.bezierCurveTo(-252, 26, -244, 48, -232, 62);
    ctx.bezierCurveTo(-226, 78, -208, 84, -204, 102);
    ctx.bezierCurveTo(-200, 120, -182, 126, -176, 146);
    ctx.bezierCurveTo(-170, 164, -152, 170, -146, 190);
    ctx.bezierCurveTo(-140, 208, -122, 214, -118, 234);
    ctx.bezierCurveTo(-114, 252, -98, 258, -92, 274);
    ctx.lineTo(-84, 292);
    ctx.bezierCurveTo(-72, 286, -64, 276, -56, 282);
    ctx.bezierCurveTo(-48, 292, -42, 306, -30, 310);
    ctx.bezierCurveTo(-18, 300, -16, 286, -8, 278);
    ctx.bezierCurveTo(2, 268, 6, 278, 12, 290);
    ctx.bezierCurveTo(22, 282, 24, 266, 34, 260);
    ctx.bezierCurveTo(48, 264, 56, 282, 68, 280);
    ctx.bezierCurveTo(78, 264, 74, 246, 86, 236);
    ctx.bezierCurveTo(98, 228, 110, 230, 116, 212);
    ctx.bezierCurveTo(122, 194, 140, 190, 148, 172);
    ctx.bezierCurveTo(158, 154, 172, 154, 178, 138);
    ctx.bezierCurveTo(188, 120, 206, 118, 212, 100);
    ctx.bezierCurveTo(218, 82, 236, 80, 242, 62);
    ctx.bezierCurveTo(250, 44, 246, 24, 236, 8);
    // верхняя кромка (справа налево)
    ctx.bezierCurveTo(214, -6, 188, -14, 158, -24);
    ctx.bezierCurveTo(128, -20, 96, -16, 62, -22);
    ctx.bezierCurveTo(28, -25, -4, -27, -36, -24);
    ctx.bezierCurveTo(-66, -18, -96, -19, -128, -22);
    ctx.bezierCurveTo(-160, -19, -192, -12, -218, -4);
    ctx.closePath();
  };

  traceRock();
  ctx.fillStyle = lin(ctx, 0, -30, 0, 305, [
    [0, '#573d6c'],
    [0.1, '#452f5c'],
    [0.28, '#33254f'],
    [0.5, '#241c40'],
    [0.72, '#171633'],
    [0.9, '#0d0d27'],
    [1, '#08091c'],
  ]);
  ctx.fill();

  ctx.save();
  traceRock();
  ctx.clip();
  // Тёплый свет слева-сверху, холодная тень справа-снизу
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  blob(ctx, -150, 20, 220, 180, [255, 150, 105], 0.26, 0.35);
  blob(ctx, 60, -10, 240, 100, [255, 170, 130], 0.14, 0.35);
  ctx.restore();
  blob(ctx, 255, 120, 170, 195, [20, 16, 50], 0.56, 0.45);
  // Светящаяся кромка сверху — от травы и неба
  blob(ctx, 0, -16, 260, 34, [255, 180, 140], 0.16, 0.4);
  // Тень под травяным «свисанием» — объём у кромки
  ctx.fillStyle = lin(ctx, 0, -26, 0, 48, [
    [0, 'rgba(5, 6, 22, 0.62)'],
    [0.5, 'rgba(5, 6, 22, 0.34)'],
    [1, 'rgba(5, 6, 22, 0)'],
  ]);
  ctx.fillRect(-250, -26, 500, 76);

  // Крупные каменные грани (не «шторы», а угловатые плоскости)
  const rngF = makeRng(0xfac37);
  const faces = [
    [[-228, 22], [-176, 18], [-162, 70], [-192, 118], [-238, 96], [-246, 52]],
    [[-152, 24], [-96, 20], [-84, 86], [-122, 140], [-168, 118], [-176, 68]],
    [[-76, 24], [-22, 22], [-6, 96], [-38, 168], [-92, 158], [-104, 92]],
    [[-2, 24], [56, 20], [72, 96], [38, 186], [-20, 176], [-34, 108]],
    [[64, 20], [124, 22], [142, 88], [112, 172], [58, 190], [46, 100]],
    [[134, 24], [192, 20], [214, 84], [188, 146], [136, 158], [124, 88]],
    [[196, 18], [238, 14], [244, 66], [224, 112], [194, 106], [176, 60]],
  ];
  for (let i = 0; i < faces.length; i++) {
    const f = faces[i];
    ctx.beginPath();
    f.forEach(([px, py], j) => (j ? ctx.lineTo(px, py) : ctx.moveTo(px, py)));
    ctx.closePath();
    ctx.fillStyle = i % 2 === 0 ? 'rgba(255, 180, 135, 0.07)' : 'rgba(8, 7, 24, 0.26)';
    ctx.fill();
  }
  // Слоистые уступы — нечастые изогнутые полосы с тёплым бликом
  ctx.lineCap = 'round';
  for (let i = 0; i < 4; i++) {
    const yy = 74 + i * 44 + rngF() * 10;
    const xL = -234 + (i % 2) * 38 + rngF() * 18;
    const xR = 234 - (i % 2) * 34 - rngF() * 22;
    ctx.strokeStyle = 'rgba(6, 6, 22, 0.3)';
    ctx.lineWidth = 2.2 + rngF() * 2;
    ctx.beginPath();
    ctx.moveTo(xL, yy);
    ctx.bezierCurveTo(-160, yy + 14 + rngF() * 8, -60, yy + 22, 20, yy + 16);
    ctx.bezierCurveTo(100, yy + 10, 170, yy + 4, xR, yy - 8);
    ctx.stroke();
    if (i % 2 === 0) {
      ctx.strokeStyle = 'rgba(255, 178, 132, 0.18)';
      ctx.lineWidth = 1.3;
      ctx.beginPath();
      ctx.moveTo(xL + 12, yy + 4);
      ctx.bezierCurveTo(-160, yy + 18, -60, yy + 26, 20, yy + 20);
      ctx.stroke();
    }
  }
  // Короткие скальные полки-выступы
  for (let i = 0; i < 6; i++) {
    const lx = -204 + i * 68 + rngF() * 22;
    const ly = 108 + rngF() * 128;
    const lw = 26 + rngF() * 32;
    ctx.strokeStyle = 'rgba(4, 5, 18, 0.5)';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(lx, ly);
    ctx.quadraticCurveTo(lx + lw * 0.5, ly + 5, lx + lw, ly - 2);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(255, 180, 135, 0.22)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(lx + 3, ly - 2.6);
    ctx.quadraticCurveTo(lx + lw * 0.5, ly + 1.6, lx + lw - 2, ly - 4.6);
    ctx.stroke();
  }
  // Трещины (короткие, с разветвлениями)
  for (let i = 0; i < 6; i++) {
    const u = -0.76 + i * 0.29 + (rngF() - 0.5) * 0.07;
    const x0 = u * 220;
    const y0 = 28 + rngF() * 80;
    const len = 38 + rngF() * 80;
    ctx.strokeStyle = 'rgba(5, 5, 18, 0.55)';
    ctx.lineWidth = 1.1 + rngF() * 1.2;
    ctx.beginPath();
    ctx.moveTo(x0, y0);
    ctx.lineTo(x0 + 4 + (rngF() - 0.5) * 10, y0 + len * 0.5);
    ctx.lineTo(x0 + 10 + (rngF() - 0.5) * 14, y0 + len);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(x0 + 4 + (rngF() - 0.5) * 10, y0 + len * 0.5);
    ctx.lineTo(x0 - 8 + (rngF() - 0.5) * 8, y0 + len * 0.74);
    ctx.stroke();
    if (i % 2 === 0) {
      ctx.strokeStyle = 'rgba(255, 170, 125, 0.2)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(x0 + 2.2, y0 + 3);
      ctx.lineTo(x0 + 6.2 + (rngF() - 0.5) * 10, y0 + len * 0.5);
      ctx.stroke();
    }
  }
  // Мшистые пятна и травяные «бороды» на уступах
  const mossSpots = [
    [-204, 74, 32, 11],
    [-154, 124, 26, 9],
    [-86, 86, 24, 8],
    [26, 118, 26, 9],
    [108, 80, 28, 9],
    [176, 118, 24, 8],
    [-44, 186, 22, 8],
    [72, 210, 20, 7],
  ];
  for (const [mx, my, mrx, mry] of mossSpots) {
    blob(ctx, mx, my, mrx, mry, [34, 84, 66], 0.4, 0.42);
    blob(ctx, mx - mrx * 0.2, my - mry * 0.3, mrx * 0.5, mry * 0.5, [86, 130, 80], 0.32, 0.4);
  }
  ctx.restore();

  // --- Выступающие скальные карнизы (расширяют силуэт) ---
  const drawOutcrop = (pts, rimFrom, rimTo, warm) => {
    ctx.beginPath();
    pts.forEach(([px, py], i) => (i ? ctx.lineTo(px, py) : ctx.moveTo(px, py)));
    ctx.closePath();
    ctx.fillStyle = lin(ctx, 0, pts[0][1], 0, pts[pts.length - 1][1] + 20, [
      [0, '#3a2c56'],
      [0.5, '#221c40'],
      [1, '#0e0e27'],
    ]);
    ctx.fill();
    ctx.save();
    ctx.strokeStyle = warm ? 'rgba(255, 190, 140, 0.68)' : 'rgba(190, 170, 230, 0.4)';
    ctx.lineWidth = 1.5;
    ctx.lineCap = 'round';
    ctx.shadowColor = warm ? 'rgba(255, 160, 110, 0.6)' : 'rgba(150, 140, 230, 0.5)';
    ctx.shadowBlur = 5;
    ctx.beginPath();
    ctx.moveTo(rimFrom[0], rimFrom[1]);
    ctx.quadraticCurveTo(rimFrom[2], rimFrom[3], rimTo[0], rimTo[1]);
    ctx.stroke();
    ctx.restore();
  };
  drawOutcrop(
    [[-240, 54], [-268, 64], [-272, 80], [-256, 94], [-238, 86], [-232, 66]],
    [-240, 55, -258, 62],
    [-266, 74],
    true,
  );
  drawOutcrop(
    [[236, 76], [260, 86], [268, 104], [252, 118], [232, 108], [226, 88]],
    [238, 77, 252, 82],
    [261, 92],
    false,
  );
  drawOutcrop(
    [[-196, 150], [-220, 160], [-214, 176], [-190, 172], [-180, 160]],
    [-198, 151, -212, 156],
    [-216, 166],
    true,
  );
  drawOutcrop(
    [[150, 150], [176, 154], [184, 172], [158, 182], [142, 170]],
    [152, 151, 170, 154],
    [180, 164],
    false,
  );
  // Травинки на карнизах
  for (const [gx, gy, gn] of [
    [-258, 92, 5],
    [250, 114, 5],
    [-206, 171, 4],
    [162, 178, 4],
  ]) {
    for (let i = 0; i < gn; i++) {
      const sway = Math.sin(t * 1.2 + i + gx) * 2.4;
      drawBlade(
        ctx,
        gx + (i - gn / 2) * 3.2,
        gy + 1,
        7 + hash(gx + i) * 8,
        (hash(gx * 2 + i) - 0.5) * 6,
        sway,
        i % 2 ? '#3f6a55' : '#2a4a52',
        1.5,
      );
    }
  }

  // Тёплый контровой свет по левому склону
  ctx.save();
  ctx.strokeStyle = 'rgba(255, 192, 142, 0.72)';
  ctx.lineWidth = 2.1;
  ctx.lineCap = 'round';
  ctx.shadowColor = 'rgba(255, 170, 120, 0.75)';
  ctx.shadowBlur = 9;
  ctx.beginPath();
  ctx.moveTo(-236, 6);
  ctx.bezierCurveTo(-252, 26, -244, 48, -232, 62);
  ctx.bezierCurveTo(-226, 78, -208, 84, -204, 102);
  ctx.bezierCurveTo(-200, 120, -182, 126, -176, 146);
  ctx.bezierCurveTo(-170, 164, -152, 170, -146, 190);
  ctx.stroke();
  ctx.restore();
  // Холодный контровой свет по правому склону
  ctx.save();
  ctx.strokeStyle = 'rgba(196, 176, 240, 0.42)';
  ctx.lineWidth = 1.5;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(236, 8);
  ctx.bezierCurveTo(246, 24, 250, 44, 242, 62);
  ctx.bezierCurveTo(236, 80, 218, 82, 212, 100);
  ctx.bezierCurveTo(206, 118, 188, 120, 178, 138);
  ctx.stroke();
  ctx.restore();

  // Свисающие корни-лианы с огоньками
  for (const [rx, ry, len, ph] of [
    [-72, 288, 24, 0.4],
    [-42, 303, 36, 1.7],
    [8, 284, 22, 2.6],
    [46, 266, 30, 0.9],
    [96, 242, 26, 2.1],
    [140, 178, 24, 3.2],
  ]) {
    const sway = Math.sin(t * 1.1 + ph) * 5;
    ctx.beginPath();
    ctx.moveTo(rx, ry - 8);
    ctx.bezierCurveTo(rx + 3, ry + len * 0.4, rx + sway * 0.4, ry + len * 0.75, rx + sway, ry + len);
    ctx.strokeStyle = 'rgba(12, 11, 30, 0.9)';
    ctx.lineWidth = 2.4;
    ctx.lineCap = 'round';
    ctx.stroke();
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    glow(ctx, rx + sway, ry + len, 7, [150, 255, 225], 0.5 * (0.7 + 0.3 * Math.sin(t * 1.6 + ph)));
    ctx.restore();
  }

  // --- Трава на плато ---
  ctx.beginPath();
  ctx.moveTo(-238, 7);
  for (let x = -238; x <= 238; x += 6) ctx.lineTo(x, islandTopY(x) - 1);
  ctx.lineTo(238, 16);
  ctx.bezierCurveTo(200, 20, 176, 13, 150, 16);
  ctx.bezierCurveTo(110, 21, 78, 13, 40, 17);
  ctx.bezierCurveTo(0, 21, -40, 13, -84, 18);
  ctx.bezierCurveTo(-128, 22, -160, 14, -198, 19);
  ctx.bezierCurveTo(-216, 21, -228, 17, -238, 17);
  ctx.closePath();
  ctx.fillStyle = lin(ctx, 0, -28, 0, 22, [
    [0, '#2b5b4a'],
    [0.38, '#1d453f'],
    [1, '#0e2932'],
  ]);
  ctx.fill();
  // Тёплый блик по кромке травы
  ctx.strokeStyle = 'rgba(255, 190, 135, 0.48)';
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  for (let x = -236; x <= 236; x += 8) {
    const yy = islandTopY(x) - 1;
    if (x === -236) ctx.moveTo(x, yy);
    else ctx.lineTo(x, yy);
  }
  ctx.stroke();

  // Травинки
  ctx.save();
  ctx.lineCap = 'round';
  const grng = makeRng(0x15a17d);
  const gcols = ['#143a3a', '#1d4a42', '#2e5c48', '#4c6d4c', '#c9a25f'];
  for (let i = 0; i < 190; i++) {
    const x = -232 + grng() * 464;
    const y = islandTopY(x) + 2;
    const len = 5 + grng() * 12 + (Math.abs(x) > 170 ? grng() * 12 : 0);
    const lean = (grng() - 0.5) * 9;
    const sway = Math.sin(t * 1.35 + x * 0.05 + grng() * 2) * (1.6 + len * 0.1);
    const ci = grng() < 0.1 ? 4 : Math.floor(grng() * 4);
    drawBlade(ctx, x, y, len, lean, sway, gcols[ci], 1 + grng() * 0.9);
  }
  // Высокие травяные кустики по краям плато и у ствола
  for (const [clx, clh] of [
    [-231, 22],
    [-213, 17],
    [-176, 14],
    [-58, 15],
    [94, 13],
    [146, 18],
    [216, 24],
    [228, 20],
  ]) {
    for (let i = 0; i < 7; i++) {
      const x = clx + (i - 3) * 2.6 + (grng() - 0.5) * 3;
      const len = clh * (0.55 + grng() * 0.65);
      const lean = (grng() - 0.5) * 10;
      const sway = Math.sin(t * 1.3 + x * 0.07 + grng() * 2) * (2 + len * 0.12);
      drawBlade(ctx, x, islandTopY(x) + 2, len, lean, sway, i % 3 === 0 ? '#c9a25f' : i % 2 ? '#2e5c48' : '#1d4a42', 1.1 + grng() * 0.8);
    }
  }
  // Невысокие кусты (тёмная листва с тёплым контровым светом)
  for (const [bx, by, br, seed] of [
    [-230, -14, 15, 1.2],
    [-166, -16, 11, 2.6],
    [-118, -17, 12, 4.3],
    [102, -14, 12, 5.8],
    [146, -15, 10, 7.1],
    [232, -8, 15, 8.9],
  ]) {
    const brng = makeRng(Math.round(seed * 331 + 5));
    for (let i = 0; i < 5; i++) {
      blob(
        ctx,
        bx + (brng() - 0.5) * br * 1.6,
        by + (brng() - 0.5) * br * 0.7 - 2,
        br * (0.5 + brng() * 0.4),
        br * (0.4 + brng() * 0.3),
        brng() < 0.5 ? [14, 56, 56] : [24, 78, 64],
        0.85,
        0.55,
      );
    }
    for (let i = 0; i < 4; i++) {
      const lx = bx + (brng() - 0.5) * br * 1.5;
      const ly = by - br * 0.3 + (brng() - 0.5) * br * 0.5;
      blob(ctx, lx, ly, br * 0.32, br * 0.24, brng() < 0.4 ? [116, 210, 170] : [66, 150, 128], 0.5, 0.5);
    }
  }
  // Цветы на плато
  for (const [fx, col, ph] of [
    [-220, [255, 175, 205], 0.3],
    [-190, [255, 210, 160], 1.2],
    [-112, [160, 240, 255], 2.3],
    [-40, [255, 175, 205], 3.4],
    [20, [255, 215, 165], 4.1],
    [120, [160, 240, 255], 5.0],
    [168, [255, 175, 205], 0.9],
    [222, [255, 210, 160], 2.7],
  ]) {
    flower(ctx, fx, islandTopY(fx) + 3, 7 + hash(fx) * 5, col, t, ph);
  }
  ctx.restore();

  // --- Руины ---
  // Разрушенная стена с башенкой на левом краю
  {
    const wb = islandTopY(-224) + 4;
    ctx.save();
    // стена
    ctx.fillStyle = '#2b2547';
    ctx.beginPath();
    ctx.moveTo(-236, wb);
    ctx.lineTo(-236, wb - 11);
    ctx.lineTo(-229, wb - 13);
    ctx.lineTo(-222, wb - 10);
    ctx.lineTo(-214, wb - 12);
    ctx.lineTo(-208, wb - 9);
    ctx.lineTo(-208, wb);
    ctx.closePath();
    ctx.fill();
    // башенка с зубцами
    ctx.beginPath();
    ctx.moveTo(-235, wb + 1);
    ctx.lineTo(-235, wb - 32);
    ctx.lineTo(-242, wb - 32);
    ctx.lineTo(-243, wb - 38);
    ctx.lineTo(-237, wb - 40);
    ctx.lineTo(-234, wb - 35);
    ctx.lineTo(-230, wb - 40);
    ctx.lineTo(-222, wb - 38);
    ctx.lineTo(-222, wb - 32);
    ctx.lineTo(-229, wb - 32);
    ctx.lineTo(-229, wb + 1);
    ctx.closePath();
    ctx.fill();
    // контровой свет
    ctx.strokeStyle = 'rgba(255, 188, 140, 0.62)';
    ctx.lineWidth = 1.2;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-236, wb);
    ctx.lineTo(-236, wb - 11);
    ctx.lineTo(-229, wb - 13);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(-235, wb);
    ctx.lineTo(-235, wb - 32);
    ctx.lineTo(-242, wb - 32);
    ctx.lineTo(-243, wb - 38);
    ctx.stroke();
    // светящееся окошко
    const wp = 0.55 + 0.45 * Math.sin(t * 1.2 + 2.4);
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    glow(ctx, -231, wb - 22, 10, [255, 206, 140], 0.5 * wp);
    ctx.restore();
    ctx.fillStyle = 'rgba(255, 224, 160, 0.9)';
    ctx.fillRect(-232.2, wb - 24.5, 2.6, 4);
    // швы кладки
    ctx.strokeStyle = 'rgba(8, 7, 24, 0.5)';
    ctx.lineWidth = 0.9;
    for (let i = 0; i < 4; i++) {
      ctx.beginPath();
      ctx.moveTo(-234 + i * 6, wb - 6 - (i % 2) * 3);
      ctx.lineTo(-232 + i * 6, wb);
      ctx.stroke();
    }
    ctx.restore();
  }
  stoneArch(ctx, -150, islandTopY(-150) + 3, 1.5, t, 0.4);
  stoneArch(ctx, -196, islandTopY(-196) + 2, 0.92, t, 1.9);
  // Сломанная колонна
  {
    const bx0 = -106;
    const by0 = islandTopY(-106) + 3;
    ctx.save();
    ctx.fillStyle = '#2b2547';
    ctx.beginPath();
    ctx.moveTo(bx0 - 5, by0);
    ctx.lineTo(bx0 - 5, by0 - 17);
    ctx.lineTo(bx0 - 2, by0 - 21);
    ctx.lineTo(bx0 + 1, by0 - 16);
    ctx.lineTo(bx0 + 4, by0 - 20);
    ctx.lineTo(bx0 + 5, by0);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = 'rgba(255, 185, 140, 0.6)';
    ctx.lineWidth = 1.2;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(bx0 - 5, by0);
    ctx.lineTo(bx0 - 5, by0 - 17);
    ctx.lineTo(bx0 - 2, by0 - 21);
    ctx.stroke();
    ctx.fillStyle = '#241f40';
    ctx.beginPath();
    ctx.moveTo(bx0 - 14, by0 + 1);
    ctx.lineTo(bx0 - 6, by0 - 4);
    ctx.lineTo(bx0 + 2, by0 - 2);
    ctx.lineTo(bx0 - 4, by0 + 3);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }
  // Ступени к арке
  {
    const sx = -178;
    const sy = islandTopY(-178) + 4;
    for (let i = 0; i < 3; i++) {
      ctx.fillStyle = i === 0 ? '#302a4d' : i === 1 ? '#282242' : '#221d3a';
      ctx.fillRect(sx - 12 + i * 3, sy - 2 + i * 4, 24 - i * 6, 3.4);
    }
    ctx.strokeStyle = 'rgba(255, 190, 140, 0.4)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(sx - 12, sy - 2);
    ctx.lineTo(sx + 12, sy - 2);
    ctx.stroke();
  }
  // Каменные фонарики-столбики
  for (const [lx, lh, ph] of [
    [136, 19, 0.7],
    [212, 21, 2.2],
    [102, 15, 3.4],
  ]) {
    const ly = islandTopY(lx) + 3;
    ctx.fillStyle = '#2a2445';
    ctx.beginPath();
    ctx.moveTo(lx - 2.6, ly);
    ctx.lineTo(lx - 2.2, ly - lh);
    ctx.lineTo(lx + 2.2, ly - lh);
    ctx.lineTo(lx + 2.6, ly);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = 'rgba(255, 188, 140, 0.55)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(lx - 2.4, ly);
    ctx.lineTo(lx - 2, ly - lh);
    ctx.stroke();
    ctx.fillStyle = '#37304f';
    ctx.beginPath();
    ctx.moveTo(lx - 4.6, ly - lh - 1);
    ctx.lineTo(lx + 4.6, ly - lh - 1);
    ctx.lineTo(lx + 2.8, ly - lh + 2);
    ctx.lineTo(lx - 2.8, ly - lh + 2);
    ctx.closePath();
    ctx.fill();
    const lp = 0.6 + 0.4 * Math.sin(t * 1.6 + ph);
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    glow(ctx, lx, ly - lh - 4, 13, [255, 206, 140], 0.55 * lp);
    ctx.fillStyle = css(255, 230, 175, 0.95);
    ctx.beginPath();
    ctx.arc(lx, ly - lh - 3.4, 2, 0, TAU);
    ctx.fill();
    ctx.restore();
  }

  // --- Водопад ---
  {
    const pulse = 0.85 + 0.15 * Math.sin(t * 1.1);
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    blob(ctx, -80, 70, 52, 150, [110, 225, 255], 0.15 * pulse, 0.32);
    ctx.restore();
    // Заводь на плато
    ctx.save();
    ctx.beginPath();
    ctx.ellipse(-70, -20, 28, 6.5, -0.04, 0, TAU);
    ctx.fillStyle = 'rgba(150, 240, 250, 0.5)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(230, 255, 255, 0.75)';
    ctx.lineWidth = 1.3;
    ctx.stroke();
    ctx.restore();

    // Основная лента
    ctx.fillStyle = lin(ctx, 0, -16, 0, 268, [
      [0, 'rgba(228, 253, 255, 0.92)'],
      [0.22, 'rgba(168, 238, 255, 0.75)'],
      [0.55, 'rgba(140, 208, 250, 0.48)'],
      [0.82, 'rgba(170, 200, 255, 0.16)'],
      [1, 'rgba(190, 210, 255, 0)'],
    ]);
    ctx.beginPath();
    ctx.moveTo(-82, -17);
    ctx.bezierCurveTo(-84, 40, -88, 100, -98, 160);
    ctx.bezierCurveTo(-103, 196, -108, 232, -110, 268);
    ctx.lineTo(-72, 270);
    ctx.bezierCurveTo(-68, 232, -64, 196, -60, 160);
    ctx.bezierCurveTo(-55, 100, -57, 40, -59, -17);
    ctx.closePath();
    ctx.fill();
    // Яркая сердцевина
    ctx.beginPath();
    ctx.moveTo(-76, -15);
    ctx.bezierCurveTo(-78, 40, -82, 100, -91, 160);
    ctx.bezierCurveTo(-95, 198, -98, 232, -99, 262);
    ctx.lineTo(-88, 263);
    ctx.bezierCurveTo(-86, 232, -82, 198, -77, 160);
    ctx.bezierCurveTo(-68, 100, -66, 40, -64, -15);
    ctx.closePath();
    ctx.fillStyle = 'rgba(244, 255, 255, 0.5)';
    ctx.fill();

    // Бегущие струи
    ctx.save();
    ctx.lineCap = 'round';
    for (let i = 0; i < 16; i++) {
      const p = ((t * 0.42 + i * 0.171) % 1 + 1) % 1;
      const y = -10 + p * 262;
      const cx0 = -70 - p * p * 24 + Math.sin(p * 7 + i) * 2.2;
      const ww = 1.6 + p * 3.2;
      const a = Math.pow(Math.sin(PI * p), 0.75) * 0.75;
      ctx.strokeStyle = css(250, 255, 255, a);
      ctx.lineWidth = ww;
      ctx.beginPath();
      ctx.moveTo(cx0 + (i % 3 - 1) * 4, y);
      ctx.quadraticCurveTo(cx0 + (i % 3 - 1) * 5 + Math.sin(t * 2 + i) * 1.5, y + 9, cx0 + (i % 3 - 1) * 5.5, y + 18 + p * 8);
      ctx.stroke();
    }
    ctx.restore();

    // Брызги
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 12; i++) {
      const p = ((t * 0.5 + i * 0.283) % 1 + 1) % 1;
      const y = 238 + p * 44;
      const x = -92 + (hash(i * 3.1 + 1.7) - 0.5) * 64 + Math.sin(t * 1.1 + i) * 6;
      const a = Math.sin(PI * p) * 0.7;
      blob(ctx, x, y, 5.5, 5.5, [200, 245, 255], 0.55 * a, 0.25);
      ctx.fillStyle = css(255, 255, 255, 0.85 * a);
      ctx.beginPath();
      ctx.arc(x, y, 1.1, 0, TAU);
      ctx.fill();
    }
    ctx.restore();

    // Клубы тумана у подножия
    blob(ctx, -96, 252, 48, 24, [215, 240, 255], 0.34, 0.35);
    blob(ctx, -128, 240, 38, 22, [230, 210, 245], 0.28, 0.35);
    blob(ctx, -58, 250, 42, 22, [255, 230, 235], 0.28, 0.35);
    blob(ctx, -88, 268, 64, 26, [235, 225, 250], 0.34, 0.38);
    // Каменные губки у истока
    ctx.fillStyle = '#2c2648';
    ctx.beginPath();
    ctx.ellipse(-86, -16, 8, 4, 0.25, 0, TAU);
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(-56, -15, 7, 3.4, -0.25, 0, TAU);
    ctx.fill();
    ctx.fillStyle = 'rgba(255, 200, 150, 0.55)';
    ctx.beginPath();
    ctx.ellipse(-88, -18, 4.6, 1.6, 0.25, 0, TAU);
    ctx.fill();
  }

  // Тонкий ручеёк у правого края
  {
    ctx.beginPath();
    ctx.moveTo(148, -18);
    ctx.bezierCurveTo(150, 24, 156, 64, 166, 104);
    ctx.bezierCurveTo(172, 132, 178, 154, 184, 180);
    ctx.lineTo(170, 184);
    ctx.bezierCurveTo(160, 150, 154, 124, 148, 96);
    ctx.bezierCurveTo(140, 60, 138, 20, 136, -16);
    ctx.closePath();
    ctx.fillStyle = lin(ctx, 0, -16, 0, 184, [
      [0, 'rgba(215, 250, 255, 0.62)'],
      [0.5, 'rgba(150, 225, 250, 0.36)'],
      [1, 'rgba(180, 210, 255, 0)'],
    ]);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.28)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(143, -10);
    ctx.bezierCurveTo(146, 40, 154, 90, 172, 150);
    ctx.stroke();
  }

  // --- Светящееся древо и малые деревья ---
  drawWorldTree(ctx, t, 48, islandTopY(48) + 3);
  miniTree(ctx, t, 198, islandTopY(198) + 3, 27, 1.3, 'teal');
  miniTree(ctx, t, 220, islandTopY(220) + 2, 15, 3.7, 'teal');
  miniTree(ctx, t, 164, islandTopY(164) + 2, 15, 4.1, 'pink');

  // --- Передние облака под островом ---
  cloudPuff(ctx, -110, 236, 130, 40, [255, 200, 200], 0.46, t, 0.2);
  cloudPuff(ctx, 20, 258, 170, 46, [220, 180, 225], 0.48, t, 1.1);
  cloudPuff(ctx, 150, 228, 120, 36, [255, 205, 195], 0.42, t, 2.2);
  cloudPuff(ctx, -220, 170, 90, 30, [235, 185, 210], 0.36, t, 0.7);
  cloudPuff(ctx, 240, 150, 80, 26, [255, 200, 190], 0.34, t, 1.6);
  cloudPuff(ctx, -10, 300, 130, 34, [238, 200, 225], 0.4, t, 2.8);
  cloudPuff(ctx, -150, 206, 100, 28, [250, 196, 205], 0.4, t, 3.4);
  cloudPuff(ctx, 100, 210, 110, 30, [228, 188, 222], 0.38, t, 4.1);
  cloudPuff(ctx, -238, 292, 110, 30, [228, 190, 220], 0.34, t, 4.8);
  cloudPuff(ctx, 238, 270, 100, 28, [250, 202, 205], 0.34, t, 5.3);
  // Свечение водопада в облаках
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  blob(ctx, -96, 248, 70, 28, [170, 230, 255], 0.18, 0.35);
  ctx.restore();

  // --- Парящие камни на переднем плане ---
  drawRockLocal(ctx, t, -182, 178, 17, 41.3, { grass: true });
  drawRockLocal(ctx, t, 152, 172, 15, 43.9, { grass: true });
  drawRockLocal(ctx, t, -44, 246, 10, 47.7, { grass: false });
  drawRockLocal(ctx, t, 206, 210, 12, 53.1, { grass: true });
  drawRockLocal(ctx, t, 84, 288, 8, 59.3, { grass: false });
  drawRockLocal(ctx, t, -128, 262, 9, 61.7, { grass: false });

  ctx.restore();
}

// ---------------------------------------------------------------------------
//  Птицы
// ---------------------------------------------------------------------------

/** Силуэт птицы: два изогнутых крыла, взмах зависит от flap. */
function birdShape(ctx, x, y, size, ang, flap, alpha = 0.86) {
  const wing = 0.3 + 0.7 * Math.abs(flap);
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(ang);
  ctx.strokeStyle = css(16, 14, 38, alpha);
  ctx.lineWidth = Math.max(0.9, size * 0.27);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.moveTo(-size, -size * 0.06 - size * 0.16 * flap);
  ctx.bezierCurveTo(-size * 0.78, -size * (0.18 + wing * 0.86), -size * 0.34, -size * (0.1 + wing * 0.66), 0, 0);
  ctx.bezierCurveTo(size * 0.34, -size * (0.1 + wing * 0.66), size * 0.78, -size * (0.18 + wing * 0.86), size, -size * 0.06 - size * 0.16 * flap);
  ctx.stroke();
  // маленькое тельце
  ctx.fillStyle = css(16, 14, 38, alpha);
  ctx.beginPath();
  ctx.ellipse(0, size * 0.05, size * 0.16, size * 0.09, 0, 0, TAU);
  ctx.fill();
  ctx.restore();
}

function drawBirds(ctx, L, t) {
  const { S, ISX, ISY, heroX, feetY } = L;
  const rng = makeRng(0xb1d5);
  ctx.save();
  // --- Стая вокруг крон и планеты ---
  for (let i = 0; i < 22; i++) {
    let cx;
    let cy;
    let rx;
    let ry;
    let sp;
    let ph;
    let sizeMul = 1;
    if (i < 13) {
      // Кружат вокруг светящегося древа, в основном по внешнему радиусу крон
      cx = ISX + (10 + (i % 3) * 28) * S;
      cy = ISY - (150 + (i % 4) * 24) * S;
      rx = (116 + rng() * 98) * S;
      ry = (26 + rng() * 34) * S;
      sp = 0.14 + rng() * 0.24;
      ph = rng() * TAU;
      sizeMul = 0.85 + rng() * 0.5;
    } else if (i < 18) {
      // Летят от острова влево — живая дуга над горами
      cx = ISX - (150 + (i - 13) * 26) * S;
      cy = ISY - (95 + (i - 13) * 15) * S;
      rx = (26 + rng() * 34) * S;
      ry = (9 + rng() * 12) * S;
      sp = -0.1 - rng() * 0.12;
      ph = rng() * TAU;
      sizeMul = 0.75 + rng() * 0.4;
    } else {
      // Пара птиц в пролёте между островом и героем
      cx = ISX + 96 * S;
      cy = ISY + (40 + (i - 18) * 30) * S;
      rx = (92 + rng() * 40) * S;
      ry = (20 + rng() * 12) * S;
      sp = -0.14 - rng() * 0.1;
      ph = rng() * TAU + 2;
      sizeMul = 0.9 + rng() * 0.35;
    }
    const a = ph + t * sp;
    const x = cx + Math.cos(a) * rx;
    const y = cy + Math.sin(a) * ry + Math.sin(t * 0.7 + ph) * 4 * S;
    const flap = Math.sin(t * (4.6 + rng() * 2.4) + ph * 3);
    const size = (2.8 + rng() * 3.0) * S * sizeMul;
    const hx = -Math.sin(a) * rx * Math.sign(sp);
    const hy = Math.cos(a) * ry * Math.sign(sp);
    const ang = Math.atan2(hy, hx);
    birdShape(ctx, x, y, size, ang * 0.32, flap, 0.86);
  }
  // --- Одинокая птица над героем ---
  {
    const bx = heroX - 52 * S + Math.sin(t * 0.22) * 28 * S;
    const by = feetY - 300 * S + Math.cos(t * 0.3) * 12 * S;
    const flap = Math.sin(t * 4.2 + 1.2);
    birdShape(ctx, bx, by, 6.4 * S, -0.16, flap, 0.82);
  }
  ctx.restore();
}

// ---------------------------------------------------------------------------
//  Утёс и герой
// ---------------------------------------------------------------------------

function drawCliffBase(ctx, L) {
  const { w, h, S, cliffLeft, ridge } = L;
  const cw = w - cliffLeft;
  const topAt = (x) => cliffTopFrac(clamp((x - cliffLeft) / cw, 0, 1)) * h;
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(cliffLeft - 40 * S, h + 4);
  ctx.lineTo(cliffLeft - 28 * S, h * 0.985);
  ctx.lineTo(cliffLeft - 17 * S, h * 0.962);
  ctx.lineTo(cliffLeft - 5 * S, topAt(cliffLeft) + 2 * S);
  ctx.lineTo(ridge[0][0], ridge[0][1]);
  for (let i = 1; i < ridge.length; i++) ctx.lineTo(ridge[i][0], ridge[i][1]);
  ctx.lineTo(w + 16, ridge[ridge.length - 1][1]);
  ctx.lineTo(w + 16, h + 4);
  ctx.closePath();
  ctx.fillStyle = lin(ctx, 0, h * 0.76, 0, h, [
    [0, '#30284c'],
    [0.2, '#251f43'],
    [0.48, '#181738'],
    [0.76, '#0d0e27'],
    [1, '#060719'],
  ]);
  ctx.fill();

  ctx.save();
  ctx.clip();
  // Закатный свет слева-сверху
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  blob(ctx, cliffLeft + cw * 0.2, h * 0.82, cw * 0.55, h * 0.16, [255, 150, 105], 0.24, 0.35);
  blob(ctx, cliffLeft + cw * 0.56, h * 0.83, cw * 0.3, h * 0.1, [255, 185, 140], 0.14, 0.35);
  ctx.restore();
  // Холодный сиреневый отсвет справа
  blob(ctx, w * 0.96, h * 0.83, cw * 0.42, h * 0.2, [100, 95, 180], 0.16, 0.4);

  // Каменные грани
  const rng = makeRng(0xc11ff);
  const slabCols = ['rgba(4, 5, 18, 0.42)', 'rgba(255, 170, 120, 0.055)', 'rgba(4, 5, 18, 0.28)', 'rgba(150, 120, 190, 0.07)'];
  for (let i = 0; i < 16; i++) {
    const u = (i + 0.2 + rng() * 0.6) / 16;
    const x = cliffLeft + u * cw;
    const ty = topAt(x);
    const ww = cw * (0.035 + rng() * 0.06);
    const lean = (rng() - 0.5) * cw * 0.06;
    ctx.beginPath();
    ctx.moveTo(x, ty + 2 * S);
    ctx.lineTo(x + ww, ty + (8 + rng() * 22) * S);
    ctx.lineTo(x + ww * 0.7 + lean, h * (0.94 + rng() * 0.1));
    ctx.lineTo(x - ww * 0.25 + lean, h * (0.96 + rng() * 0.08));
    ctx.closePath();
    ctx.fillStyle = slabCols[i % slabCols.length];
    ctx.fill();
  }
  // Трещины
  ctx.lineCap = 'round';
  for (let i = 0; i < 12; i++) {
    const u = (i + 0.5 + rng() * 0.4) / 12;
    const x = cliffLeft + u * cw + (rng() - 0.5) * 20 * S;
    const ty = topAt(x);
    const len = (30 + rng() * 90) * S;
    ctx.beginPath();
    ctx.moveTo(x, ty + 4 * S);
    ctx.lineTo(x + (rng() - 0.5) * 16 * S, ty + len * 0.45);
    ctx.lineTo(x + (rng() - 0.5) * 26 * S, ty + len);
    ctx.strokeStyle = 'rgba(4, 5, 18, 0.65)';
    ctx.lineWidth = (1 + rng() * 1.6) * S;
    ctx.stroke();
    if (i % 3 === 0) {
      ctx.strokeStyle = 'rgba(255, 180, 130, 0.22)';
      ctx.lineWidth = 1.1 * S;
      ctx.beginPath();
      ctx.moveTo(x + 2.5 * S, ty + 5 * S);
      ctx.lineTo(x + 2.5 * S + (rng() - 0.5) * 16 * S, ty + len * 0.45);
      ctx.stroke();
    }
  }
  // Мох на уступах
  for (let i = 0; i < 7; i++) {
    const u = 0.1 + i * 0.13 + rng() * 0.04;
    const x = cliffLeft + u * cw;
    const ty = topAt(x);
    blob(ctx, x, ty + 12 * S, (18 + rng() * 26) * S, (7 + rng() * 8) * S, [28, 74, 62], 0.4, 0.42);
  }
  ctx.restore();

  // Тёплый контровой свет по гребню
  ctx.save();
  ctx.strokeStyle = lin(ctx, cliffLeft, 0, w, 0, [
    [0, 'rgba(255, 170, 120, 0)'],
    [0.12, 'rgba(255, 170, 120, 0.25)'],
    [0.4, 'rgba(255, 185, 130, 0.6)'],
    [0.62, 'rgba(255, 198, 145, 0.82)'],
    [0.8, 'rgba(255, 188, 138, 0.72)'],
    [1, 'rgba(255, 170, 130, 0.42)'],
  ]);
  ctx.lineWidth = 2 * S;
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.shadowColor = 'rgba(255, 160, 110, 0.65)';
  ctx.shadowBlur = 8 * S;
  ctx.beginPath();
  ctx.moveTo(cliffLeft - 28 * S, h * 0.985);
  ctx.lineTo(cliffLeft - 17 * S, h * 0.962);
  ctx.lineTo(cliffLeft - 5 * S, topAt(cliffLeft) + 2 * S);
  for (const [x, y] of ridge) ctx.lineTo(x, y);
  ctx.lineTo(w + 6, ridge[ridge.length - 1][1]);
  ctx.stroke();
  ctx.restore();
  ctx.restore();
}

function drawCliffGrassBack(ctx, L, t) {
  const { w, h, S, cliffLeft } = L;
  const cw = w - cliffLeft;
  const topAt = (x) => cliffTopFrac(clamp((x - cliffLeft) / cw, 0, 1)) * h;
  const rng = makeRng(0x0f6a55);
  ctx.save();
  ctx.lineCap = 'round';
  // Тёмная кромка травы вдоль гребня
  ctx.beginPath();
  ctx.moveTo(cliffLeft, topAt(cliffLeft));
  for (let x = cliffLeft; x <= w + 4; x += 6 * S) {
    const y = topAt(x);
    const tuft = (hash(x * 0.12) - 0.5) * 6 * S + Math.sin(t * 1.1 + x * 0.02) * 1.6 * S;
    ctx.lineTo(x, y - 3 * S + tuft * 0.5);
  }
  ctx.lineTo(w, topAt(w) + 6 * S);
  for (let x = w; x >= cliffLeft; x -= 8 * S) ctx.lineTo(x, topAt(x) + 5 * S + hash(x * 0.07) * 3 * S);
  ctx.closePath();
  ctx.fillStyle = '#132b33';
  ctx.fill();

  const cols = ['#0f2a32', '#15363b', '#1e443f', '#2b5145', '#55704a'];
  const clusters = [0.03, 0.1, 0.22, 0.42, 0.58, 0.72, 0.86, 0.97];
  const total = 100 + clusters.length * 8;
  for (let i = 0; i < total; i++) {
    let x;
    let lenMul = 1;
    if (i < clusters.length * 8) {
      const ci = Math.floor(i / 8);
      const u = clusters[ci] + (rng() - 0.5) * 0.045;
      x = cliffLeft + u * cw;
      lenMul = 1.55 + rng() * 0.8;
    } else {
      x = cliffLeft + rng() * cw;
    }
    const y = topAt(x) + 2 * S;
    const len = (7 + rng() * 14) * S * lenMul;
    const lean = (rng() - 0.5) * 9 * S;
    const sway = Math.sin(t * 1.35 + x * 0.017 + rng() * 2) * (2 + rng() * 2 + len * 0.08);
    const col = cols[Math.floor(rng() * cols.length)];
    const wdt = (1.1 + rng() * 1.0) * S * (lenMul > 1.3 ? 1.15 : 1);
    drawBlade(ctx, x, y, len, lean, sway, col, wdt);
    if (rng() < 0.28) {
      drawBlade(ctx, x + 1 * S, y, len * 0.6, lean * 0.7, sway * 0.7, 'rgba(255, 190, 130, 0.4)', wdt * 0.6);
    }
  }
  ctx.restore();
}

function drawHero(ctx, L, t) {
  const { S, heroX, feetY, portrait } = L;
  const hs = S * (portrait ? 1.1 : 1);
  const sw = (f, p) => Math.sin(t * f + p);

  // Мягкое свечение кристалла и закатный контровой свет позади фигуры
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  blob(ctx, heroX + 30 * hs, feetY - 210 * hs, 92 * hs, 92 * hs, [110, 220, 255], 0.22, 0.28);
  blob(ctx, heroX - 10 * hs, feetY - 150 * hs, 90 * hs, 110 * hs, [255, 175, 120], 0.1, 0.32);
  ctx.restore();

  ctx.save();
  ctx.translate(heroX, feetY + 2 * S);
  ctx.scale(hs, hs);

  // Тень на утёсе и блик кристалла на земле
  blob(ctx, 4, 3, 56, 9, [0, 0, 6], 0.62, 0.58);
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  blob(ctx, 32, 2, 36, 8, [110, 225, 255], 0.18, 0.3);
  ctx.restore();

  // ---------- нижний «хвост» плаща (второй слой, летит ниже) ----------
  const d1 = sw(1.35, 1.2) * 5;
  const d2 = sw(1.35, 2.4) * 7;
  ctx.beginPath();
  ctx.moveTo(-58, -74);
  ctx.bezierCurveTo(-78, -60 - d1, -98, -46 - d1, -120 - d2 * 0.4, -34 - d2);
  ctx.bezierCurveTo(-104 - d2 * 0.3, -26 - d2 * 0.5, -84, -40 - d1 * 0.4, -68, -52);
  ctx.bezierCurveTo(-56, -62, -52, -72, -58, -74);
  ctx.closePath();
  ctx.fillStyle = lin(ctx, -60, -70, -122, -34, [
    [0, '#1e1938'],
    [0.6, '#141330'],
    [1, '#0d0d24'],
  ]);
  ctx.fill();
  ctx.save();
  ctx.strokeStyle = 'rgba(255, 185, 135, 0.72)';
  ctx.lineWidth = 1.5;
  ctx.lineCap = 'round';
  ctx.shadowColor = 'rgba(255, 160, 110, 0.7)';
  ctx.shadowBlur = 6;
  ctx.beginPath();
  ctx.moveTo(-58, -74);
  ctx.bezierCurveTo(-78, -60 - d1, -98, -46 - d1, -120 - d2 * 0.4, -34 - d2);
  ctx.stroke();
  ctx.restore();

  // ---------- плащ, улетающий влево ----------
  const c1 = sw(1.55, 0) * 6;
  const c2 = sw(1.55, 0.9) * 8;
  const c3 = sw(1.55, 1.85) * 7;
  const c4 = sw(2.1, 0.4) * 3;
  ctx.beginPath();
  ctx.moveTo(6, -149);
  ctx.bezierCurveTo(-12, -156, -34, -151 - c4, -54, -147 - c4);
  ctx.bezierCurveTo(-76, -143 - c1 * 0.6, -98, -134 - c1, -116 - c2 * 0.3, -118 - c2);
  ctx.bezierCurveTo(-128 - c2 * 0.4, -110 - c2, -132 - c2 * 0.2, -94 - c2 * 0.6, -114 - c2 * 0.3, -84 - c3 * 0.4);
  ctx.bezierCurveTo(-132 - c3 * 0.5, -76 - c3 * 0.7, -112 - c3 * 0.9, -56 - c3 * 0.7, -90 - c3 * 0.5, -46 - c3 * 0.5);
  ctx.bezierCurveTo(-72, -44, -52, -54, -38, -64);
  ctx.bezierCurveTo(-24, -74, -10, -86, 6, -88);
  ctx.closePath();
  ctx.fillStyle = lin(ctx, 0, -150, 0, -45, [
    [0, '#272046'],
    [0.35, '#1a1837'],
    [0.7, '#11112a'],
    [1, '#0a0b20'],
  ]);
  ctx.fill();
  ctx.save();
  ctx.clip();
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  blob(ctx, -96, -110, 66, 46, [255, 150, 110], 0.22, 0.35);
  blob(ctx, -60, -136, 60, 26, [255, 170, 130], 0.12, 0.35);
  ctx.restore();
  // Складки
  ctx.strokeStyle = 'rgba(6, 7, 22, 0.5)';
  ctx.lineWidth = 2.2;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(0, -146);
  ctx.bezierCurveTo(-30, -140, -60, -128, -86, -104);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(2, -132);
  ctx.bezierCurveTo(-26, -124, -52, -104, -76, -74);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(140, 110, 175, 0.2)';
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.moveTo(-14, -145);
  ctx.bezierCurveTo(-40, -136, -66, -122, -92, -98);
  ctx.stroke();
  // Тёплая подкладка по нижней кромке
  ctx.strokeStyle = 'rgba(255, 150, 105, 0.34)';
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.moveTo(-114 - c2 * 0.3, -84 - c3 * 0.4);
  ctx.bezierCurveTo(-132 - c3 * 0.5, -76 - c3 * 0.7, -112 - c3 * 0.9, -56 - c3 * 0.7, -90 - c3 * 0.5, -46 - c3 * 0.5);
  ctx.stroke();
  ctx.restore();
  // Контровой свет по верхней кромке плаща
  ctx.save();
  ctx.strokeStyle = 'rgba(255, 190, 140, 0.78)';
  ctx.lineWidth = 1.7;
  ctx.lineCap = 'round';
  ctx.shadowColor = 'rgba(255, 165, 110, 0.8)';
  ctx.shadowBlur = 6;
  ctx.beginPath();
  ctx.moveTo(6, -149);
  ctx.bezierCurveTo(-12, -156, -34, -151 - c4, -54, -147 - c4);
  ctx.bezierCurveTo(-76, -143 - c1 * 0.6, -98, -134 - c1, -116 - c2 * 0.3, -118 - c2);
  ctx.bezierCurveTo(-128 - c2 * 0.4, -110 - c2, -132 - c2 * 0.2, -94 - c2 * 0.6, -114 - c2 * 0.3, -84 - c3 * 0.4);
  ctx.stroke();
  ctx.restore();

  // ---------- шарф (два развевающихся конца) ----------
  const s1 = sw(2.0, 0);
  const s2 = sw(2.0, 1.1);
  const s3 = sw(2.0, 2.3);
  // нижний конец
  ctx.beginPath();
  ctx.moveTo(-6, -150);
  ctx.bezierCurveTo(-24, -146 + s1 * 2, -44, -146 + s1 * 3, -62, -140 + s2 * 4);
  ctx.bezierCurveTo(-80, -134 + s2 * 4, -94, -130 + s3 * 5, -108, -126 + s3 * 6);
  ctx.bezierCurveTo(-102 + s3 * 2, -118 + s3 * 4, -88 + s2 * 2, -118 + s2 * 3, -70, -124 + s2 * 3);
  ctx.bezierCurveTo(-50, -130 + s1 * 3, -30, -134 + s1 * 2, -6, -140);
  ctx.closePath();
  ctx.fillStyle = lin(ctx, -6, 0, -110, 0, [
    [0, '#8f2742'],
    [0.55, '#c73a4a'],
    [1, '#e8624d'],
  ]);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255, 190, 150, 0.5)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(-6, -150);
  ctx.bezierCurveTo(-24, -146 + s1 * 2, -44, -146 + s1 * 3, -62, -140 + s2 * 4);
  ctx.stroke();
  // верхний конец
  ctx.beginPath();
  ctx.moveTo(-8, -158);
  ctx.bezierCurveTo(-26, -164 + s1 * 3, -46, -158 + s1 * 6, -66, -166 + s2 * 8);
  ctx.bezierCurveTo(-86, -172 + s2 * 7, -102, -160 + s3 * 8, -126, -168 + s3 * 9);
  ctx.bezierCurveTo(-120 + s3 * 3, -158 + s3 * 7, -104 + s2 * 2, -151 + s2 * 4, -86, -155 + s2 * 4);
  ctx.bezierCurveTo(-66, -159 + s1 * 4, -44, -149 + s1 * 4, -26, -149 + s1 * 2);
  ctx.lineTo(-8, -149);
  ctx.closePath();
  ctx.fillStyle = lin(ctx, -8, 0, -128, 0, [
    [0, '#a82d47'],
    [0.45, '#dd4b47'],
    [0.8, '#f87a4d'],
    [1, '#ffc07a'],
  ]);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255, 225, 185, 0.8)';
  ctx.lineWidth = 1.3;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(-8, -158);
  ctx.bezierCurveTo(-26, -164 + s1 * 3, -46, -158 + s1 * 6, -66, -166 + s2 * 8);
  ctx.bezierCurveTo(-86, -172 + s2 * 7, -102, -160 + s3 * 8, -126, -168 + s3 * 9);
  ctx.stroke();

  // ---------- волосы (длинная прядь, летящая влево) ----------
  const h1 = sw(1.8, 0.2);
  const h2 = sw(1.8, 1.2);
  const h3 = sw(1.8, 2.2);
  ctx.beginPath();
  ctx.moveTo(-2, -181);
  ctx.bezierCurveTo(-18, -190 - h1 * 2, -40, -186 - h2 * 4, -62, -192 - h3 * 6);
  ctx.bezierCurveTo(-74, -196 - h3 * 7, -84, -192 - h3 * 8, -96, -196 - h3 * 9);
  ctx.bezierCurveTo(-86, -186 - h3 * 7, -72, -184 - h2 * 5, -60, -182 - h2 * 5);
  ctx.bezierCurveTo(-40, -178 - h1 * 3, -20, -174, -2, -168);
  ctx.closePath();
  ctx.fillStyle = lin(ctx, 0, -180, -90, -190, [
    [0, '#3c3262'],
    [0.5, '#7b65a6'],
    [1, '#d9b9e8'],
  ]);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255, 210, 170, 0.6)';
  ctx.lineWidth = 1.1;
  ctx.beginPath();
  ctx.moveTo(-4, -183);
  ctx.bezierCurveTo(-20, -190 - h1 * 2, -42, -186 - h2 * 4, -64, -192 - h3 * 6);
  ctx.stroke();
  // Тонкие выбившиеся пряди
  ctx.strokeStyle = 'rgba(110, 92, 160, 0.75)';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(-8, -176);
  ctx.bezierCurveTo(-26, -170 - h1 * 3, -48, -176 - h2 * 4, -72, -168 - h2 * 5);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(190, 160, 220, 0.5)';
  ctx.lineWidth = 1.1;
  ctx.beginPath();
  ctx.moveTo(-6, -186);
  ctx.bezierCurveTo(-20, -194 - h1 * 2, -38, -190 - h2 * 3, -54, -200 - h2 * 4);
  ctx.stroke();

  // ---------- ноги ----------
  // Дальняя нога
  ctx.beginPath();
  ctx.moveTo(9, -90);
  ctx.bezierCurveTo(15, -78, 17, -64, 18, -52);
  ctx.bezierCurveTo(19, -40, 19, -26, 19, -14);
  ctx.lineTo(11, -12);
  ctx.bezierCurveTo(8, -26, 6, -40, 4, -52);
  ctx.bezierCurveTo(2, -64, 1, -78, 1, -90);
  ctx.closePath();
  ctx.fillStyle = '#0a0b20';
  ctx.fill();
  // Дальний сапог
  ctx.beginPath();
  ctx.moveTo(9, -19);
  ctx.lineTo(24, -17);
  ctx.bezierCurveTo(28, -11, 28, -4, 26, 0);
  ctx.lineTo(-1, 0);
  ctx.bezierCurveTo(-7, 0, -8, -4, -3, -6);
  ctx.lineTo(8, -10);
  ctx.closePath();
  ctx.fillStyle = '#08091c';
  ctx.fill();
  // Ближняя нога
  ctx.beginPath();
  ctx.moveTo(-12, -92);
  ctx.bezierCurveTo(-16, -78, -18, -64, -19, -52);
  ctx.bezierCurveTo(-20, -40, -21, -28, -19, -16);
  ctx.lineTo(-7, -14);
  ctx.bezierCurveTo(-5, -26, -4, -38, -3, -50);
  ctx.bezierCurveTo(-2, -64, 0, -78, 2, -92);
  ctx.closePath();
  ctx.fillStyle = lin(ctx, -20, 0, 2, 0, [
    [0, '#2a2346'],
    [0.35, '#181735'],
    [1, '#0c0d24'],
  ]);
  ctx.fill();
  // Ближний сапог
  ctx.beginPath();
  ctx.moveTo(-23, -21);
  ctx.lineTo(-6, -18);
  ctx.bezierCurveTo(-2, -13, 0, -5, -2, 0);
  ctx.lineTo(-32, 0);
  ctx.bezierCurveTo(-39, 0, -40, -4, -34, -7);
  ctx.lineTo(-23, -12);
  ctx.closePath();
  ctx.fillStyle = '#0a0b20';
  ctx.fill();
  // Тёплый контровой свет на ногах и сапогах
  ctx.save();
  ctx.strokeStyle = 'rgba(255, 180, 130, 0.55)';
  ctx.lineWidth = 1.5;
  ctx.lineCap = 'round';
  ctx.shadowColor = 'rgba(255, 160, 110, 0.6)';
  ctx.shadowBlur = 5;
  ctx.beginPath();
  ctx.moveTo(-14, -90);
  ctx.bezierCurveTo(-17, -78, -18, -64, -19, -52);
  ctx.bezierCurveTo(-20, -40, -21, -28, -19, -16);
  ctx.lineTo(-23, -12);
  ctx.lineTo(-34, -7);
  ctx.bezierCurveTo(-40, -4, -39, 0, -32, 0);
  ctx.stroke();
  ctx.restore();
  // Ремешок на сапоге + пряжка
  ctx.strokeStyle = 'rgba(210, 160, 105, 0.85)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(-22, -26);
  ctx.lineTo(-3, -23);
  ctx.stroke();
  ctx.fillStyle = '#f0c481';
  ctx.beginPath();
  ctx.arc(-17, -25, 2.2, 0, TAU);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255, 195, 145, 0.5)';
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.moveTo(-33, -7);
  ctx.bezierCurveTo(-38, -4, -38, -1, -33, -1);
  ctx.stroke();

  // ---------- нижняя часть туники ----------
  ctx.beginPath();
  ctx.moveTo(-20, -94);
  ctx.bezierCurveTo(-24, -84, -28, -74, -27, -67);
  ctx.bezierCurveTo(-18, -62, -8, -65, 0, -68);
  ctx.bezierCurveTo(9, -65, 19, -62, 27, -68);
  ctx.bezierCurveTo(27, -77, 24, -86, 19, -94);
  ctx.closePath();
  ctx.fillStyle = lin(ctx, 0, -94, 0, -62, [
    [0, '#1a1838'],
    [1, '#0b0c22'],
  ]);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255, 178, 125, 0.45)';
  ctx.lineWidth = 1.3;
  ctx.beginPath();
  ctx.moveTo(-20, -93);
  ctx.bezierCurveTo(-24, -84, -28, -74, -27, -67);
  ctx.stroke();
  // Золотая кайма
  ctx.strokeStyle = 'rgba(230, 180, 110, 0.55)';
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.moveTo(-26, -67);
  ctx.bezierCurveTo(-17, -62, -8, -64, 0, -67);
  ctx.bezierCurveTo(9, -64, 19, -61, 26, -67);
  ctx.stroke();

  // ---------- торс ----------
  ctx.beginPath();
  ctx.moveTo(-16, -147);
  ctx.bezierCurveTo(-20, -138, -20, -126, -15, -112);
  ctx.bezierCurveTo(-17, -104, -19, -97, -21, -89);
  ctx.lineTo(19, -89);
  ctx.bezierCurveTo(18, -100, 19, -112, 21, -124);
  ctx.bezierCurveTo(24, -136, 23, -146, 18, -150);
  ctx.bezierCurveTo(8, -153, -6, -151, -16, -147);
  ctx.closePath();
  ctx.fillStyle = lin(ctx, -20, -150, 24, -90, [
    [0, '#272148'],
    [0.4, '#191736'],
    [0.75, '#111129'],
    [1, '#0b0c22'],
  ]);
  ctx.fill();
  // Ремень
  ctx.fillStyle = '#2c1f2e';
  ctx.beginPath();
  ctx.moveTo(-21, -99);
  ctx.lineTo(21, -99);
  ctx.lineTo(21, -92);
  ctx.lineTo(-21, -92);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = 'rgba(255, 196, 125, 0.75)';
  ctx.lineWidth = 1.1;
  ctx.beginPath();
  ctx.moveTo(-20, -98);
  ctx.lineTo(20, -98);
  ctx.stroke();
  // Пряжка с самоцветом
  ctx.fillStyle = '#e0b269';
  ctx.fillRect(-6, -100, 10, 7);
  ctx.fillStyle = '#0e2f3f';
  ctx.fillRect(-4, -98.5, 6, 4);
  const gemPulse = 0.6 + 0.4 * Math.sin(t * 1.7);
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  glow(ctx, -1, -96.5, 11, [120, 230, 255], 0.5 * gemPulse);
  ctx.fillStyle = css(170, 245, 255, 0.95);
  ctx.beginPath();
  ctx.arc(-1, -96.5, 1.8, 0, TAU);
  ctx.fill();
  ctx.restore();
  // Диагональный ремень через грудь
  ctx.strokeStyle = 'rgba(42, 30, 46, 0.95)';
  ctx.lineWidth = 5.5;
  ctx.beginPath();
  ctx.moveTo(-14, -141);
  ctx.quadraticCurveTo(2, -126, 17, -108);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(225, 175, 110, 0.55)';
  ctx.lineWidth = 1.1;
  ctx.beginPath();
  ctx.moveTo(-14, -143);
  ctx.quadraticCurveTo(2, -128, 18, -110);
  ctx.stroke();
  // Контровой свет на левой стороне торса
  ctx.save();
  ctx.strokeStyle = 'rgba(255, 180, 130, 0.6)';
  ctx.lineWidth = 1.5;
  ctx.shadowColor = 'rgba(255, 160, 110, 0.65)';
  ctx.shadowBlur = 5;
  ctx.beginPath();
  ctx.moveTo(-16, -146);
  ctx.bezierCurveTo(-20, -138, -20, -126, -15, -112);
  ctx.bezierCurveTo(-17, -104, -19, -97, -21, -89);
  ctx.stroke();
  ctx.restore();
  // Холодный отблеск кристалла справа
  ctx.strokeStyle = 'rgba(130, 225, 255, 0.35)';
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.moveTo(21, -126);
  ctx.bezierCurveTo(23, -136, 22, -145, 18, -149);
  ctx.stroke();

  // ---------- откинутый капюшон за плечами (острый мыс) ----------
  ctx.beginPath();
  ctx.moveTo(2, -156);
  ctx.bezierCurveTo(8, -166, 20, -173, 32, -171);
  ctx.bezierCurveTo(40, -170, 45, -163, 48, -155);
  ctx.bezierCurveTo(42, -155, 36, -152, 33, -146);
  ctx.bezierCurveTo(29, -139, 24, -134, 18, -133);
  ctx.bezierCurveTo(12, -138, 8, -145, 5, -151);
  ctx.closePath();
  ctx.fillStyle = lin(ctx, 4, -170, 42, -136, [
    [0, '#2a2248'],
    [0.55, '#171633'],
    [1, '#0b0c22'],
  ]);
  ctx.fill();
  // Складка капюшона
  ctx.strokeStyle = 'rgba(6, 7, 22, 0.55)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(14, -160);
  ctx.quadraticCurveTo(27, -158, 35, -148);
  ctx.stroke();
  ctx.save();
  ctx.strokeStyle = 'rgba(255, 190, 140, 0.72)';
  ctx.lineWidth = 1.5;
  ctx.lineCap = 'round';
  ctx.shadowColor = 'rgba(255, 165, 110, 0.7)';
  ctx.shadowBlur = 5;
  ctx.beginPath();
  ctx.moveTo(3, -156);
  ctx.bezierCurveTo(9, -166, 20, -173, 32, -171);
  ctx.bezierCurveTo(40, -170, 45, -163, 48, -155);
  ctx.stroke();
  ctx.restore();
  ctx.fillStyle = '#e9bd74';
  ctx.beginPath();
  ctx.arc(6, -151, 2.4, 0, TAU);
  ctx.fill();

  // ---------- обмотка шарфа на шее ----------
  ctx.beginPath();
  ctx.moveTo(-13, -159);
  ctx.bezierCurveTo(-7, -164, 8, -164, 15, -158);
  ctx.bezierCurveTo(21, -152, 20, -146, 14, -142);
  ctx.bezierCurveTo(6, -138, -6, -140, -13, -146);
  ctx.closePath();
  ctx.fillStyle = lin(ctx, -14, -160, 18, -138, [
    [0, '#ff8a55'],
    [0.35, '#e0504b'],
    [0.7, '#b6314a'],
    [1, '#7d2540'],
  ]);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255, 225, 185, 0.75)';
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.moveTo(-12, -159);
  ctx.bezierCurveTo(-6, -164, 8, -164, 15, -158);
  ctx.stroke();
  // Узел и короткий конец у плеча
  ctx.beginPath();
  ctx.moveTo(-10, -150);
  ctx.bezierCurveTo(-18, -144, -24, -134, -28, -124);
  ctx.bezierCurveTo(-22, -122, -16, -126, -12, -132);
  ctx.bezierCurveTo(-8, -138, -6, -145, -7, -150);
  ctx.closePath();
  ctx.fillStyle = '#c43a4b';
  ctx.fill();

  // ---------- голова (профиль, взгляд на остров) ----------
  // Шея
  ctx.beginPath();
  ctx.moveTo(-2, -158);
  ctx.lineTo(-1, -147);
  ctx.lineTo(8, -144);
  ctx.lineTo(10, -155);
  ctx.closePath();
  ctx.fillStyle = '#17152f';
  ctx.fill();
  // Силуэт лица
  ctx.beginPath();
  ctx.moveTo(-13, -184);
  ctx.bezierCurveTo(-18, -181, -20, -176, -21, -172);
  ctx.bezierCurveTo(-22, -170, -25, -169, -25, -167);
  ctx.bezierCurveTo(-25, -165, -22, -164, -22, -163);
  ctx.bezierCurveTo(-23, -162, -21, -160, -20, -159);
  ctx.bezierCurveTo(-19, -156, -16, -153, -12, -151);
  ctx.bezierCurveTo(-6, -148, 2, -149, 8, -154);
  ctx.bezierCurveTo(12, -162, 12, -176, 6, -184);
  ctx.bezierCurveTo(2, -189, -8, -189, -13, -184);
  ctx.closePath();
  ctx.fillStyle = lin(ctx, -26, -176, 6, -158, [
    [0, '#2c2648'],
    [0.45, '#1a1836'],
    [1, '#0c0d24'],
  ]);
  ctx.fill();
  // Контур лица тёплым светом
  ctx.save();
  ctx.strokeStyle = 'rgba(255, 195, 145, 0.85)';
  ctx.lineWidth = 1.4;
  ctx.lineCap = 'round';
  ctx.shadowColor = 'rgba(255, 165, 110, 0.8)';
  ctx.shadowBlur = 5;
  ctx.beginPath();
  ctx.moveTo(-13, -184);
  ctx.bezierCurveTo(-18, -181, -20, -176, -21, -172);
  ctx.bezierCurveTo(-22, -170, -25, -169, -25, -167);
  ctx.bezierCurveTo(-25, -165, -22, -164, -22, -163);
  ctx.bezierCurveTo(-23, -162, -21, -160, -20, -159);
  ctx.bezierCurveTo(-19, -156, -16, -153, -12, -151);
  ctx.stroke();
  ctx.restore();
  // Глаз (отблеск)
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  glow(ctx, -13.5, -172.5, 6.5, [140, 245, 255], 0.5 + 0.15 * Math.sin(t * 1.3));
  ctx.restore();
  ctx.fillStyle = 'rgba(190, 250, 255, 0.95)';
  ctx.beginPath();
  ctx.ellipse(-13.5, -172.5, 2.4, 1.5, -0.18, 0, TAU);
  ctx.fill();
  ctx.fillStyle = '#0b0d20';
  ctx.beginPath();
  ctx.ellipse(-13, -172.4, 0.9, 1.2, 0, 0, TAU);
  ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.95)';
  ctx.beginPath();
  ctx.arc(-14.2, -173.1, 0.7, 0, TAU);
  ctx.fill();
  // Бровь
  ctx.strokeStyle = 'rgba(18, 16, 40, 0.9)';
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.moveTo(-17.5, -176.4);
  ctx.quadraticCurveTo(-13.5, -177.6, -10, -176);
  ctx.stroke();

  // ---------- волосы: шапка, чёлка, прядь у виска ----------
  ctx.beginPath();
  ctx.moveTo(-15, -184);
  ctx.bezierCurveTo(-12, -194, 2, -197, 11, -189);
  ctx.bezierCurveTo(18, -183, 17, -168, 13, -157);
  ctx.bezierCurveTo(10, -161, 8, -166, 4, -172);
  ctx.bezierCurveTo(0, -180, -8, -183, -15, -184);
  ctx.closePath();
  ctx.fillStyle = lin(ctx, -16, -194, 16, -160, [
    [0, '#7d68a6'],
    [0.5, '#453a6c'],
    [1, '#1b1936'],
  ]);
  ctx.fill();
  // Чёлка
  ctx.beginPath();
  ctx.moveTo(-16, -187);
  ctx.bezierCurveTo(-22, -185, -25, -179, -26, -173);
  ctx.bezierCurveTo(-22, -177, -18, -180, -14, -182);
  ctx.lineTo(-19, -170);
  ctx.bezierCurveTo(-13, -175, -10, -180, -6, -184);
  ctx.bezierCurveTo(-9, -179, -11, -174, -10, -170);
  ctx.bezierCurveTo(-6, -177, 0, -183, 6, -185);
  ctx.closePath();
  ctx.fillStyle = lin(ctx, -24, -186, 6, -172, [
    [0, '#9a7fbe'],
    [0.5, '#5b4782'],
    [1, '#2a2448'],
  ]);
  ctx.fill();
  // Тёплый блик на волосах
  ctx.save();
  ctx.strokeStyle = 'rgba(255, 205, 165, 0.8)';
  ctx.lineWidth = 1.3;
  ctx.lineCap = 'round';
  ctx.shadowColor = 'rgba(255, 170, 120, 0.7)';
  ctx.shadowBlur = 4;
  ctx.beginPath();
  ctx.moveTo(-15, -184);
  ctx.bezierCurveTo(-12, -194, 2, -197, 11, -189);
  ctx.bezierCurveTo(16, -184, 17, -174, 15, -164);
  ctx.stroke();
  ctx.restore();
  // Прядь у виска
  const hw = sw(2.2, 0.8);
  ctx.beginPath();
  ctx.moveTo(-14, -183);
  ctx.bezierCurveTo(-27, -182 - hw * 2, -36, -174 - hw * 3, -48, -174 - hw * 4);
  ctx.bezierCurveTo(-38, -170 - hw * 3, -27, -172 - hw * 2, -17, -174);
  ctx.closePath();
  ctx.fillStyle = '#b697d4';
  ctx.fill();
  ctx.strokeStyle = 'rgba(255, 220, 185, 0.6)';
  ctx.lineWidth = 0.9;
  ctx.beginPath();
  ctx.moveTo(-16, -182);
  ctx.bezierCurveTo(-27, -181 - hw * 2, -36, -174 - hw * 3, -48, -174 - hw * 4);
  ctx.stroke();

  // ---------- левая рука (придерживает край плаща) ----------
  ctx.beginPath();
  ctx.moveTo(-9, -146);
  ctx.bezierCurveTo(-18, -141, -26, -130, -28, -119);
  ctx.bezierCurveTo(-29, -113, -27, -107, -23, -102);
  ctx.lineTo(-14, -104);
  ctx.bezierCurveTo(-13, -112, -10, -121, -6, -129);
  ctx.bezierCurveTo(-2, -137, 0, -143, 0, -148);
  ctx.closePath();
  ctx.fillStyle = lin(ctx, -28, -145, 0, -104, [
    [0, '#262045'],
    [0.6, '#151431'],
    [1, '#0c0d24'],
  ]);
  ctx.fill();
  ctx.strokeStyle = 'rgba(228, 178, 108, 0.8)';
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  ctx.moveTo(-27, -114);
  ctx.lineTo(-16, -110);
  ctx.stroke();
  // Кисть
  ctx.beginPath();
  ctx.ellipse(-18, -99, 6.5, 5, -0.25, 0, TAU);
  ctx.fillStyle = '#15142f';
  ctx.fill();
  ctx.save();
  ctx.strokeStyle = 'rgba(255, 182, 130, 0.65)';
  ctx.lineWidth = 1.3;
  ctx.shadowColor = 'rgba(255, 160, 110, 0.6)';
  ctx.shadowBlur = 4;
  ctx.beginPath();
  ctx.moveTo(-9, -145);
  ctx.bezierCurveTo(-18, -141, -26, -130, -28, -119);
  ctx.bezierCurveTo(-29, -113, -27, -107, -23, -102);
  ctx.stroke();
  ctx.restore();
  ctx.strokeStyle = 'rgba(255, 185, 135, 0.5)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(-22, -100);
  ctx.quadraticCurveTo(-26, -97, -29, -98);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(-20, -103);
  ctx.quadraticCurveTo(-24, -100, -27, -101);
  ctx.stroke();

  // ---------- правая рука с посохом ----------
  ctx.beginPath();
  ctx.moveTo(10, -147);
  ctx.bezierCurveTo(20, -142, 30, -130, 33, -120);
  ctx.bezierCurveTo(38, -112, 40, -106, 39, -101);
  ctx.lineTo(31, -100);
  ctx.bezierCurveTo(29, -108, 24, -116, 18, -124);
  ctx.bezierCurveTo(12, -132, 8, -138, 6, -146);
  ctx.closePath();
  ctx.fillStyle = lin(ctx, 8, -145, 38, -102, [
    [0, '#272148'],
    [0.5, '#171633'],
    [1, '#0c0d24'],
  ]);
  ctx.fill();
  // Нарукавник
  ctx.fillStyle = '#2c2438';
  ctx.beginPath();
  ctx.moveTo(27, -118);
  ctx.lineTo(37, -110);
  ctx.lineTo(35, -103);
  ctx.lineTo(25, -111);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = 'rgba(232, 184, 112, 0.85)';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(28, -117);
  ctx.lineTo(37, -110);
  ctx.stroke();
  ctx.save();
  ctx.strokeStyle = 'rgba(255, 182, 130, 0.7)';
  ctx.lineWidth = 1.4;
  ctx.shadowColor = 'rgba(255, 160, 110, 0.6)';
  ctx.shadowBlur = 4;
  ctx.beginPath();
  ctx.moveTo(11, -146);
  ctx.bezierCurveTo(20, -142, 30, -130, 33, -120);
  ctx.stroke();
  ctx.restore();

  // ---------- посох ----------
  ctx.beginPath();
  ctx.moveTo(36, 4);
  ctx.bezierCurveTo(37, -40, 35, -80, 34, -116);
  ctx.bezierCurveTo(33, -150, 31, -176, 29, -196);
  ctx.lineTo(34, -197);
  ctx.bezierCurveTo(37, -176, 39, -150, 40, -116);
  ctx.bezierCurveTo(41, -80, 43, -40, 42, 4);
  ctx.closePath();
  ctx.fillStyle = lin(ctx, 34, 0, 43, 0, [
    [0, '#6a4a3f'],
    [0.35, '#3a2b36'],
    [0.75, '#1d1a2c'],
    [1, '#0c0d20'],
  ]);
  ctx.fill();
  // Тёплый контровой свет на древке
  ctx.save();
  ctx.strokeStyle = 'rgba(255, 188, 138, 0.7)';
  ctx.lineWidth = 1.3;
  ctx.shadowColor = 'rgba(255, 160, 110, 0.6)';
  ctx.shadowBlur = 4;
  ctx.beginPath();
  ctx.moveTo(36, 4);
  ctx.bezierCurveTo(37, -40, 35, -80, 34, -116);
  ctx.bezierCurveTo(33, -150, 31, -176, 29, -196);
  ctx.stroke();
  ctx.restore();
  // Золотые обручи
  ctx.strokeStyle = 'rgba(238, 194, 122, 0.9)';
  ctx.lineWidth = 2.6;
  ctx.beginPath();
  ctx.moveTo(33, -158);
  ctx.lineTo(39, -159);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(35, -72);
  ctx.lineTo(41, -73);
  ctx.stroke();
  // Обмотка у навершия
  ctx.strokeStyle = 'rgba(196, 60, 70, 0.9)';
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  ctx.moveTo(32, -170);
  ctx.lineTo(38, -171);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(31, -178);
  ctx.lineTo(37, -179);
  ctx.stroke();
  // Навершие: два рога-полумесяца
  ctx.beginPath();
  ctx.moveTo(28, -194);
  ctx.bezierCurveTo(20, -198, 14, -204, 16, -214);
  ctx.bezierCurveTo(18, -209, 22, -204, 29, -201);
  ctx.closePath();
  ctx.fillStyle = '#3a2c3e';
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(35, -195);
  ctx.bezierCurveTo(43, -198, 48, -205, 45, -215);
  ctx.bezierCurveTo(43, -209, 40, -204, 33, -201);
  ctx.closePath();
  ctx.fillStyle = '#3a2c3e';
  ctx.fill();
  ctx.strokeStyle = 'rgba(255, 200, 145, 0.75)';
  ctx.lineWidth = 1.2;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(28, -194);
  ctx.bezierCurveTo(20, -198, 14, -204, 16, -214);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(35, -195);
  ctx.bezierCurveTo(43, -198, 48, -205, 45, -215);
  ctx.stroke();

  // ---------- кристалл и его сияние ----------
  const cp = 0.82 + 0.18 * Math.sin(t * 1.6);
  const cxg = 30;
  const cyg = -212;
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  blob(ctx, cxg, cyg, 68, 68, [90, 215, 255], 0.32 * cp, 0.26);
  blob(ctx, cxg, cyg, 36, 36, [180, 245, 255], 0.4 * cp, 0.24);
  blob(ctx, cxg, cyg, 96, 96, [255, 205, 140], 0.08 * cp, 0.3);
  ctx.restore();
  // Лучи
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.strokeStyle = css(190, 250, 255, 0.5 * cp);
  ctx.lineWidth = 1.1;
  const rayLen = 22 + 6 * cp;
  for (let i = 0; i < 4; i++) {
    const a = i * (PI / 2) + PI / 4 + Math.sin(t * 0.5 + i) * 0.12;
    const rr0 = 10;
    const rr1 = rayLen + (i % 2) * 7;
    ctx.beginPath();
    ctx.moveTo(cxg + Math.cos(a) * rr0, cyg + Math.sin(a) * rr0);
    ctx.lineTo(cxg + Math.cos(a) * rr1, cyg + Math.sin(a) * rr1);
    ctx.stroke();
  }
  ctx.restore();
  // Огранённый кристалл
  ctx.beginPath();
  ctx.moveTo(cxg, cyg - 16);
  ctx.lineTo(cxg + 8.5, cyg - 2);
  ctx.lineTo(cxg, cyg + 15);
  ctx.lineTo(cxg - 8.5, cyg - 2);
  ctx.closePath();
  ctx.fillStyle = lin(ctx, cxg - 9, cyg - 16, cxg + 9, cyg + 15, [
    [0, '#ffffff'],
    [0.3, '#c9fbff'],
    [0.62, '#6fe6ff'],
    [0.85, '#2aa8dc'],
    [1, '#17669f'],
  ]);
  ctx.fill();
  ctx.strokeStyle = 'rgba(240, 255, 255, 0.9)';
  ctx.lineWidth = 1.1;
  ctx.stroke();
  ctx.fillStyle = 'rgba(255, 255, 255, 0.4)';
  ctx.beginPath();
  ctx.moveTo(cxg, cyg - 16);
  ctx.lineTo(cxg + 8.5, cyg - 2);
  ctx.lineTo(cxg + 1, cyg - 1);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = 'rgba(20, 110, 170, 0.45)';
  ctx.beginPath();
  ctx.moveTo(cxg, cyg + 15);
  ctx.lineTo(cxg + 8.5, cyg - 2);
  ctx.lineTo(cxg + 1, cyg - 1);
  ctx.closePath();
  ctx.fill();
  // Блик-звёздочка
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.fillStyle = css(255, 255, 245, 0.85 * cp);
  ctx.beginPath();
  ctx.moveTo(cxg, cyg - 24);
  ctx.quadraticCurveTo(cxg + 1.6, cyg - 16, cxg, cyg - 10);
  ctx.quadraticCurveTo(cxg - 1.6, cyg - 16, cxg, cyg - 24);
  ctx.fill();
  ctx.restore();
  // Ленточка-оберег под кристаллом
  const ch1 = sw(2.4, 0.3);
  const ch2 = sw(2.4, 1.4);
  ctx.beginPath();
  ctx.moveTo(29, -196);
  ctx.bezierCurveTo(20, -192 + ch1 * 2, 8, -182 + ch1 * 4, -8, -186 + ch2 * 5);
  ctx.bezierCurveTo(8, -176 + ch1 * 3, 20, -183 + ch1, 29, -189);
  ctx.closePath();
  ctx.fillStyle = lin(ctx, 29, -190, -8, -186, [
    [0, '#ffc27a'],
    [0.4, '#ef6a52'],
    [1, '#c4354b'],
  ]);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255, 225, 185, 0.7)';
  ctx.lineWidth = 0.9;
  ctx.beginPath();
  ctx.moveTo(29, -196);
  ctx.bezierCurveTo(20, -192 + ch1 * 2, 8, -182 + ch1 * 4, -8, -186 + ch2 * 5);
  ctx.stroke();
  // Искры, кружащие вокруг кристалла
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  for (let i = 0; i < 6; i++) {
    const a = t * (0.5 + i * 0.13) + i * 1.7;
    const rr = 15 + (i % 3) * 7 + Math.sin(t * 0.8 + i) * 2;
    const px = cxg + Math.cos(a) * rr;
    const py = cyg + Math.sin(a) * rr * 0.72 + Math.sin(t * 1.2 + i * 2) * 2;
    const tw = 0.55 + 0.45 * Math.sin(t * (1.2 + i * 0.2) + i);
    blob(ctx, px, py, 8, 8, [160, 245, 255], 0.55 * tw, 0.25);
    ctx.fillStyle = css(240, 255, 250, 0.9 * tw + 0.1);
    ctx.beginPath();
    ctx.arc(px, py, 0.9 + (i % 2) * 0.5, 0, TAU);
    ctx.fill();
  }
  ctx.restore();
  // Кисть на древке (поверх)
  ctx.beginPath();
  ctx.ellipse(36, -103, 6.2, 5.4, 0.2, 0, TAU);
  ctx.fillStyle = '#262040';
  ctx.fill();
  ctx.strokeStyle = 'rgba(255, 190, 140, 0.7)';
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.arc(36, -103, 6.2, PI * 0.85, PI * 1.65);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(120, 230, 255, 0.45)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(33, -106);
  ctx.lineTo(34, -100);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(37, -107);
  ctx.lineTo(38, -100);
  ctx.stroke();
  // Свет кристалла на руке и плече
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  blob(ctx, 37, -110, 26, 22, [130, 230, 255], 0.16 * cp, 0.3);
  blob(ctx, 24, -138, 24, 20, [130, 230, 255], 0.1 * cp, 0.3);
  ctx.restore();

  ctx.restore();
}

/** Цветок со светящейся головкой. */
function flower(ctx, x, baseY, height, col, t, ph) {
  const sway = Math.sin(t * 1.5 + ph) * (height * 0.16);
  const fx = x + sway;
  const fy = baseY - height;
  const pulse = 0.65 + 0.35 * Math.sin(t * 1.4 + ph);
  const gr = Math.max(8, height * 0.82);
  const pr = Math.max(1.6, height * 0.15);
  ctx.save();
  ctx.strokeStyle = 'rgba(34, 68, 64, 0.95)';
  ctx.lineWidth = Math.max(1, height * 0.075);
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(x, baseY);
  ctx.quadraticCurveTo(x + sway * 0.35, baseY - height * 0.55, fx, fy);
  ctx.stroke();
  ctx.globalCompositeOperation = 'lighter';
  glow(ctx, fx, fy, gr, col, 0.5 * pulse, 0.26);
  ctx.fillStyle = css(col[0], col[1], col[2], 0.85);
  for (let i = 0; i < 5; i++) {
    const a = i * (TAU / 5) + ph;
    ctx.beginPath();
    ctx.ellipse(fx + Math.cos(a) * pr * 1.3, fy + Math.sin(a) * pr * 1.3, pr, pr * 0.62, a, 0, TAU);
    ctx.fill();
  }
  ctx.fillStyle = css(255, 246, 250, 0.92);
  ctx.beginPath();
  ctx.arc(fx, fy, Math.max(1, height * 0.075), 0, TAU);
  ctx.fill();
  ctx.restore();
}

/** Валун на утёсе. */
function boulder(ctx, x, y, r, seed, t) {
  const rng = makeRng(Math.round(seed * 977 + 3));
  ctx.save();
  ctx.translate(x, y);
  ctx.beginPath();
  const pts = [];
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * TAU - 0.4;
    const rr = r * (0.74 + rng() * 0.36);
    pts.push([Math.cos(a) * rr, Math.sin(a) * rr * 0.72 + (Math.sin(a) > 0.2 ? r * 0.16 : 0)]);
  }
  pts.forEach(([px, py], i) => (i ? ctx.lineTo(px, py) : ctx.moveTo(px, py)));
  ctx.closePath();
  ctx.fillStyle = lin(ctx, 0, -r, 0, r, [
    [0, '#3a3056'],
    [0.35, '#262040'],
    [0.75, '#121228'],
    [1, '#08091c'],
  ]);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255, 185, 135, 0.65)';
  ctx.lineWidth = 1.5 * Math.max(0.7, r / 28);
  ctx.lineCap = 'round';
  ctx.shadowColor = 'rgba(255, 160, 110, 0.5)';
  ctx.shadowBlur = 5;
  ctx.beginPath();
  ctx.moveTo(-r * 0.82, -r * 0.06);
  ctx.quadraticCurveTo(-r * 0.55, -r * 0.66, r * 0.1, -r * 0.68);
  ctx.stroke();
  ctx.shadowBlur = 0;
  ctx.strokeStyle = 'rgba(6, 6, 22, 0.55)';
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.moveTo(r * 0.08, -r * 0.42);
  ctx.lineTo(r * 0.22, -r * 0.05);
  ctx.lineTo(r * 0.12, r * 0.3);
  ctx.stroke();
  if (r > 18) {
    for (let i = 0; i < 5; i++) {
      const bx0 = (rng() - 0.5) * r * 0.9;
      const len = r * (0.35 + rng() * 0.4);
      const sway = Math.sin(t * 1.3 + i + seed) * 2.6;
      ctx.strokeStyle = i % 2 ? 'rgba(70, 110, 78, 0.95)' : 'rgba(32, 70, 66, 0.95)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(bx0, -r * 0.6);
      ctx.quadraticCurveTo(bx0 + sway * 0.4, -r * 0.6 - len * 0.6, bx0 + sway + (rng() - 0.5) * 3, -r * 0.6 - len);
      ctx.stroke();
    }
  }
  ctx.restore();
}

function drawCliffForeground(ctx, L, t) {
  const { w, h, S, cliffLeft, heroX } = L;
  const cw = w - cliffLeft;
  const topAt = (x) => cliffTopFrac(clamp((x - cliffLeft) / cw, 0, 1)) * h;
  const rng = makeRng(0x7b66a);
  ctx.save();
  ctx.lineCap = 'round';

  // Передний скальный уступ-ступень слева от героя — глубина переднего плана
  {
    const x0 = cliffLeft + cw * 0.02;
    const x1 = cliffLeft + cw * 0.5;
    const seg = 9;
    const topPts = [];
    const shelfY = (k) => h * (0.972 - 0.042 * Math.sin(PI * Math.min(1, k * 1.25)));
    for (let i = 0; i <= seg; i++) {
      const k = i / seg;
      const x = lerp(x0, x1, k);
      const j = (hash(i * 5.7 + 2.1) - 0.5) * 11 * S * Math.sin(PI * Math.min(1, k * 1.2));
      topPts.push([x, shelfY(k) + j]);
    }
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(x0 - 20 * S, h + 4);
    ctx.lineTo(topPts[0][0], topPts[0][1]);
    for (const [x, y] of topPts) ctx.lineTo(x, y);
    ctx.bezierCurveTo(x1 + cw * 0.035, h * 0.952, x1 + cw * 0.075, h * 0.975, x1 + cw * 0.095, h + 4);
    ctx.closePath();
    ctx.fillStyle = lin(ctx, 0, h * 0.92, 0, h, [
      [0, '#1e1a3a'],
      [0.38, '#111029'],
      [1, '#050617'],
    ]);
    ctx.fill();
    // Тёплый контровой свет по кромке (с разрывами, чтобы не читалось «проводом»)
    ctx.save();
    ctx.strokeStyle = lin(ctx, x0, 0, x1, 0, [
      [0, 'rgba(255, 170, 120, 0)'],
      [0.22, 'rgba(255, 185, 135, 0.55)'],
      [0.68, 'rgba(255, 185, 135, 0.5)'],
      [1, 'rgba(255, 170, 125, 0)'],
    ]);
    ctx.lineWidth = 1.7 * S;
    ctx.lineJoin = 'round';
    ctx.shadowColor = 'rgba(255, 160, 110, 0.45)';
    ctx.shadowBlur = 5 * S;
    ctx.beginPath();
    ctx.moveTo(topPts[0][0], topPts[0][1]);
    for (let i = 1; i < topPts.length; i++) {
      if (i % 4 === 3) ctx.moveTo(topPts[i][0], topPts[i][1]);
      else ctx.lineTo(topPts[i][0], topPts[i][1]);
    }
    ctx.stroke();
    ctx.restore();
    // Тёмная «полка» под кромкой
    ctx.strokeStyle = 'rgba(5, 6, 18, 0.6)';
    ctx.lineWidth = 5 * S;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(x0 + cw * 0.06, shelfY(0.2) + 8 * S);
    ctx.bezierCurveTo(x0 + cw * 0.2, shelfY(0.5) + 10 * S, x0 + cw * 0.34, shelfY(0.8) + 8 * S, x1 - cw * 0.02, shelfY(0.98) + 8 * S);
    ctx.stroke();
    // Травинки на уступе
    for (let i = 0; i < 20; i++) {
      const k = 0.05 + hash(i * 2.3 + 1.1) * 0.88;
      const px = lerp(x0, x1, k);
      const py = shelfY(k) + 1 * S;
      const len = (9 + hash(i * 4.1) * 17) * S;
      const sway = Math.sin(t * 1.3 + i * 0.8) * (3 + len * 0.08);
      drawBlade(ctx, px, py, len, (hash(i * 7.9) - 0.5) * 8 * S, sway, i % 3 === 0 ? '#2b4a3f' : '#122d33', (1.2 + hash(i) * 0.8) * S);
      if (i % 4 === 0) drawBlade(ctx, px + 1 * S, py, len * 0.6, 0, sway * 0.6, 'rgba(255, 190, 130, 0.36)', 1.1 * S);
    }
    flower(ctx, lerp(x0, x1, 0.2), shelfY(0.2) + 1 * S, 13 * S, [160, 240, 255], t, 1.7);
    ctx.restore();
  }

  // Трава у ног героя (перекрывает сапоги)
  for (let i = 0; i < 26; i++) {
    const x = heroX + (-46 + rng() * 94) * S;
    const y = topAt(x) + (2 + rng() * 4) * S;
    const len = (11 + rng() * 17) * S;
    const lean = (rng() - 0.5) * 10 * S;
    const sway = Math.sin(t * 1.45 + x * 0.02 + rng() * 2) * (3 + len * 0.08);
    const cols = ['#0d262f', '#14343a', '#1e423e'];
    drawBlade(ctx, x, y, len, lean, sway, cols[Math.floor(rng() * 3)], (1.2 + rng() * 1.0) * S);
    if (i % 4 === 0) {
      drawBlade(ctx, x + 1.2 * S, y, len * 0.62, lean * 0.6, sway * 0.6, 'rgba(255, 195, 135, 0.42)', 1.1 * S);
    }
  }

  // Высокие травы и метёлки у правого края — обрамление
  for (let i = 0; i < 11; i++) {
    const x = w - (4 + rng() * 30) * S;
    const y = topAt(x) + 2 * S;
    const len = (40 + rng() * 52) * S;
    const lean = (8 + rng() * 18) * S;
    const sway = Math.sin(t * 1.2 + i * 0.8) * (6 + len * 0.06);
    const col = i % 3 === 0 ? '#16343a' : i % 3 === 1 ? '#0d2730' : '#2a4a3f';
    drawBlade(ctx, x, y, len, -lean, sway, col, (1.5 + rng() * 1.2) * S);
    if (i % 3 === 0) {
      drawBlade(ctx, x - 0.5 * S, y, len * 0.72, -lean * 0.8, sway * 0.8, 'rgba(255, 190, 130, 0.35)', 1.2 * S);
    }
    if (i % 2 === 0) {
      const tx = x - lean + sway;
      const ty = y - len;
      ctx.fillStyle = 'rgba(190, 160, 120, 0.5)';
      ctx.beginPath();
      ctx.ellipse(tx, ty, 3.2 * S, 9 * S, -0.3 + sway * 0.01, 0, TAU);
      ctx.fill();
    }
  }

  // Кустик травы у левого края утёса
  for (let i = 0; i < 14; i++) {
    const x = cliffLeft + (4 + rng() * 52) * S;
    const y = topAt(x) + 3 * S;
    const len = (14 + rng() * 22) * S;
    const sway = Math.sin(t * 1.3 + i + 1) * (3 + len * 0.08);
    drawBlade(ctx, x, y, len, (rng() - 0.5) * 10 * S, sway, i % 2 ? '#14343a' : '#0e2a31', (1.3 + rng() * 1) * S);
  }

  // Валуны
  boulder(ctx, heroX - 78 * S, topAt(heroX - 78 * S) + 8 * S, 21 * S, 3.1, t);
  boulder(ctx, w - 24 * S, topAt(w - 24 * S) + 16 * S, 32 * S, 5.7, t);
  boulder(ctx, heroX + 42 * S, topAt(heroX + 42 * S) + 7 * S, 13 * S, 8.3, t);

  // Цветы
  const flowers = [
    [cliffLeft + cw * 0.16, [255, 170, 205], 20, 0.4],
    [heroX - 62 * S, [160, 240, 255], 17, 1.3],
    [heroX + 53 * S, [255, 200, 150], 15, 2.4],
    [cliffLeft + cw * 0.38, [255, 175, 210], 16, 3.1],
    [w - 52 * S, [170, 245, 255], 19, 4.2],
    [cliffLeft + cw * 0.07, [255, 210, 160], 15, 5.0],
  ];
  for (const [fx, col, hh, ph] of flowers) {
    flower(ctx, fx, topAt(fx) + 3 * S, hh * S, col, t, ph);
  }

  // Крупная тёмная листва в правом нижнем углу — обрамление кадра
  drawForegroundFoliage(ctx, L, t);
  ctx.restore();
}

/** Тёмные крупные листья в правом нижнем углу: передний план и рамка кадра. */
function drawForegroundFoliage(ctx, L, t) {
  const { w, h, S } = L;
  const leaves = [
    { tx: -158, ty: -74, wd: 17, ph: 0.3, lit: 0.5 },
    { tx: -122, ty: -128, wd: 15, ph: 1.2, lit: 0.75 },
    { tx: -82, ty: -152, wd: 13, ph: 2.1, lit: 0.55 },
    { tx: -174, ty: -34, wd: 15, ph: 3.0, lit: 0.4 },
    { tx: -96, ty: -88, wd: 12, ph: 3.7, lit: 0.65 },
    { tx: -52, ty: -112, wd: 11, ph: 4.4, lit: 0.5 },
    { tx: -134, ty: -56, wd: 13, ph: 5.2, lit: 0.45 },
  ];
  ctx.save();
  ctx.translate(w + 8 * S, h + 10 * S);
  for (const lf of leaves) {
    const sway = Math.sin(t * 1.05 + lf.ph) * 5 * S;
    const bx = -10 * S;
    const by = 0;
    const tx = lf.tx * S + sway;
    const ty = lf.ty * S + sway * 0.45;
    const mx = (bx + tx) / 2;
    const my = (by + ty) / 2;
    const dx = tx - bx;
    const dy = ty - by;
    const len = Math.hypot(dx, dy) || 1;
    const nx = -dy / len;
    const ny = dx / len;
    const ww = lf.wd * S;
    ctx.beginPath();
    ctx.moveTo(bx, by);
    ctx.quadraticCurveTo(mx + nx * ww * 1.5 + dx * 0.08, my + ny * ww * 1.5 + dy * 0.08, tx, ty);
    ctx.quadraticCurveTo(mx - nx * ww * 0.95 + dx * 0.04, my - ny * ww * 0.95 + dy * 0.04, bx, by);
    ctx.closePath();
    const g = ctx.createLinearGradient(bx, by, tx, ty);
    g.addColorStop(0, '#07171f');
    g.addColorStop(0.5, '#0d2628');
    g.addColorStop(1, '#1d453c');
    ctx.fillStyle = g;
    ctx.fill();
    // центральная жилка
    ctx.strokeStyle = 'rgba(3, 10, 16, 0.7)';
    ctx.lineWidth = 1.3 * S;
    ctx.beginPath();
    ctx.moveTo(bx, by);
    ctx.quadraticCurveTo(mx + sway * 0.2, my, tx, ty);
    ctx.stroke();
    // тёплый контровой свет по верхнему краю
    ctx.save();
    ctx.strokeStyle = `rgba(255, 190, 135, ${0.68 * lf.lit})`;
    ctx.lineWidth = 1.7 * S;
    ctx.lineCap = 'round';
    ctx.shadowColor = 'rgba(255, 165, 110, 0.5)';
    ctx.shadowBlur = 7 * S;
    ctx.beginPath();
    ctx.moveTo(bx, by);
    ctx.quadraticCurveTo(mx + nx * ww * 1.5 + dx * 0.08, my + ny * ww * 1.5 + dy * 0.08, tx, ty);
    ctx.stroke();
    ctx.restore();
  }
  // Светящиеся ягоды-цветы в листве
  flower(ctx, w - 42 * S, h - 8 * S, 20 * S, [255, 180, 210], t, 0.8);
  flower(ctx, w - 76 * S, h - 6 * S, 15 * S, [160, 240, 255], t, 2.6);
  ctx.restore();
}

// ---------------------------------------------------------------------------
//  Частицы: светлячки, лепестки, тёплая пыль
// ---------------------------------------------------------------------------

function drawParticles(ctx, L, t) {
  const { w, h, S, ISX, ISY, cliffLeft, feetY } = L;
  const cw = w - cliffLeft;
  const topAt = (x) => cliffTopFrac(clamp((x - cliffLeft) / cw, 0, 1)) * h;

  // --- Светлячки ---
  const rng = makeRng(0xf1ef1e5);
  const flies = [];
  for (let i = 0; i < 12; i++) {
    const kind = rng();
    flies.push({
      x: ISX + (rng() - 0.5) * 440 * S,
      y: ISY + (rng() - 0.55) * 300 * S,
      ax: (14 + rng() * 30) * S,
      ay: (10 + rng() * 22) * S,
      sp: 0.35 + rng() * 0.5,
      ph: rng() * TAU,
      r: (6 + rng() * 7) * S,
      col: kind < 0.45 ? [170, 255, 225] : kind < 0.7 ? [255, 220, 150] : [255, 175, 210],
    });
  }
  for (let i = 0; i < 11; i++) {
    const kind = rng();
    const fx = cliffLeft + rng() * cw;
    flies.push({
      x: fx,
      y: topAt(fx) - (8 + rng() * 36) * S,
      ax: (10 + rng() * 26) * S,
      ay: (8 + rng() * 18) * S,
      sp: 0.35 + rng() * 0.5,
      ph: rng() * TAU,
      r: (5 + rng() * 6) * S,
      col: kind < 0.5 ? [255, 220, 150] : [170, 255, 225],
    });
  }
  for (let i = 0; i < 6; i++) {
    flies.push({
      x: w * (0.08 + rng() * 0.36),
      y: h * (0.5 + rng() * 0.26),
      ax: (16 + rng() * 30) * S,
      ay: (8 + rng() * 18) * S,
      sp: 0.25 + rng() * 0.4,
      ph: rng() * TAU,
      r: (4 + rng() * 5) * S,
      col: [255, 220, 160],
      faint: true,
    });
  }
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  for (const f of flies) {
    const x = f.x + Math.sin(t * f.sp + f.ph) * f.ax + Math.sin(t * f.sp * 0.53 + f.ph * 2) * f.ax * 0.4;
    const y = f.y + Math.cos(t * f.sp * 0.71 + f.ph) * f.ay + Math.sin(t * 0.9 + f.ph * 3) * 3 * S;
    const pulse = 0.35 + 0.65 * (0.5 + 0.5 * Math.sin(t * (0.8 + f.sp) + f.ph * 2.3));
    const a = (f.faint ? 0.42 : 0.85) * pulse;
    blob(ctx, x, y, f.r * 2.6, f.r * 2.6, f.col, a * 0.55, 0.28);
    ctx.fillStyle = css(255, 255, 235, a);
    ctx.beginPath();
    ctx.arc(x, y, Math.max(0.7, f.r * 0.28), 0, TAU);
    ctx.fill();
  }
  ctx.restore();

  // --- Светящиеся лепестки ---
  const rngP = makeRng(0x9e7a1);
  ctx.save();
  for (let i = 0; i < 36; i++) {
    const nearHero = i >= 24;
    const speed = 0.022 + rngP() * 0.03;
    const off = rngP();
    const p = ((t * speed + off) % 1 + 1) % 1;
    const x0 = nearHero ? w * (0.72 + rngP() * 0.24) : ISX + (rngP() - 0.5) * 380 * S;
    const y0 = nearHero ? h * (0.42 + rngP() * 0.2) : ISY - 150 * S + (rngP() - 0.5) * 210 * S;
    const dx = nearHero ? -(70 + rngP() * 120) * S : (-110 - rngP() * 160) * S;
    const dy = nearHero ? (70 + rngP() * 110) * S : (60 + rngP() * 120) * S;
    const ph = rngP() * TAU;
    const swayAmp = (14 + rngP() * 16) * S;
    const x = x0 + dx * p + Math.sin(p * TAU * 1.3 + ph) * swayAmp;
    const y = y0 + dy * p + Math.sin(p * TAU * 2 + ph) * 8 * S;
    const alpha = Math.pow(Math.sin(PI * p), 1.15) * (0.45 + rngP() * 0.4);
    const size = (nearHero ? 3.0 + rngP() * 3.2 : 2.4 + rngP() * 2.9) * S;
    const rot = p * TAU * (1 + rngP()) + ph;
    const kind = rngP();
    const col = kind < 0.45 ? [255, 175, 205] : kind < 0.75 ? [255, 215, 160] : [200, 255, 240];
    if (alpha <= 0.02) continue;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    blob(ctx, x, y, size * 4.5, size * 4.5, col, alpha * 0.4, 0.28);
    ctx.restore();
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(rot);
    ctx.scale(1, 0.55);
    ctx.beginPath();
    ctx.ellipse(0, 0, size, size * 0.8, 0, 0, TAU);
    ctx.fillStyle = css(col[0], col[1], col[2], alpha);
    ctx.fill();
    ctx.restore();
  }
  ctx.restore();

  // --- Тёплая пыль в свете заката ---
  const rngD = makeRng(0xd057);
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  for (let i = 0; i < 20; i++) {
    const speed = 0.012 + rngD() * 0.02;
    const p = ((t * speed + rngD()) % 1 + 1) % 1;
    const x = w * (0.35 + rngD() * 0.55) + Math.sin(p * TAU + i) * 30 * S;
    const y = h * (0.64 + rngD() * 0.17) - p * 90 * S;
    const a = Math.sin(PI * p) * (0.18 + rngD() * 0.22);
    blob(ctx, x, y, 5 * S, 5 * S, [255, 215, 160], a, 0.25);
  }
  ctx.restore();
}

// ---------------------------------------------------------------------------
//  Затемнение под UI и финальная атмосфера
// ---------------------------------------------------------------------------

/** Сильное затемнение левой части — рисуется до острова и героя. */
function drawLeftShade(ctx, L) {
  const { w, h } = L;
  const end = w * 0.66;
  const g = ctx.createLinearGradient(0, 0, end, 0);
  g.addColorStop(0, 'rgba(3,4,17,0.74)');
  g.addColorStop(0.22, 'rgba(3,4,17,0.72)');
  g.addColorStop(0.44, 'rgba(4,5,20,0.56)');
  g.addColorStop(0.64, 'rgba(5,6,24,0.32)');
  g.addColorStop(0.84, 'rgba(5,6,24,0.12)');
  g.addColorStop(1, 'rgba(5,6,24,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, end, h);
}

/** Финальные слои: мягкое затемнение слева, низ, верх и виньетка. */
function drawAtmosphere(ctx, L) {
  const { w, h } = L;
  // Мягкая гарантия читаемости логотипа и кнопок поверх всех эффектов
  const end = w * 0.52;
  const g = ctx.createLinearGradient(0, 0, end, 0);
  g.addColorStop(0, 'rgba(3,4,16,0.44)');
  g.addColorStop(0.32, 'rgba(3,4,16,0.38)');
  g.addColorStop(0.6, 'rgba(3,4,16,0.22)');
  g.addColorStop(0.84, 'rgba(3,4,16,0.06)');
  g.addColorStop(1, 'rgba(3,4,16,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, end, h);

  // Низ — под кнопки и для «заземления» переднего плана
  ctx.fillStyle = lin(ctx, 0, h * 0.74, 0, h, [
    [0, 'rgba(3,4,14,0)'],
    [0.6, 'rgba(3,4,14,0.34)'],
    [1, 'rgba(3,4,14,0.66)'],
  ]);
  ctx.fillRect(0, h * 0.74, w, h * 0.26);

  // Верх — лёгкое затемнение неба
  ctx.fillStyle = lin(ctx, 0, 0, 0, h * 0.22, [
    [0, 'rgba(2,3,12,0.42)'],
    [1, 'rgba(2,3,12,0)'],
  ]);
  ctx.fillRect(0, 0, w, h * 0.22);

  // Виньетка
  const vg = ctx.createRadialGradient(w * 0.56, h * 0.44, Math.min(w, h) * 0.28, w * 0.56, h * 0.44, Math.max(w, h) * 0.8);
  vg.addColorStop(0, 'rgba(2,3,10,0)');
  vg.addColorStop(0.65, 'rgba(2,3,10,0.16)');
  vg.addColorStop(1, 'rgba(2,3,10,0.58)');
  ctx.fillStyle = vg;
  ctx.fillRect(0, 0, w, h);
}

// ---------------------------------------------------------------------------
//  Публичная точка входа
// ---------------------------------------------------------------------------

/**
 * Рисует полноэкранную титульную иллюстрацию «Aetheria: Пробуждение Зари».
 *
 * @param {CanvasRenderingContext2D} ctx
 * @param {number} w — ширина области отрисовки (CSS-пиксели)
 * @param {number} h — высота области отрисовки (CSS-пиксели)
 * @param {number} t — время в секундах (может быть любым; используется только в sin/cos)
 */
export function drawTitleScene(ctx, w, h, t = 0) {
  if (!ctx || !(w > 0) || !(h > 0)) return;
  const time = Number.isFinite(t) ? t : 0;
  const L = createLayout(w, h);

  ctx.save();
  ctx.lineJoin = 'round';

  // 1. Небо и дальний план
  drawSky(ctx, L);
  drawStars(ctx, L, time);
  drawPlanet(ctx, L, time);
  drawCirrus(ctx, L, time);
  drawMountains(ctx, L);
  drawHorizonClouds(ctx, L, time);

  // 2. Затемнение левой части — до острова и переднего плана,
  //    чтобы яркие объекты справа остались нетронутыми
  drawLeftShade(ctx, L);

  // 3. Парящий остров и птицы
  drawIsland(ctx, L, time);
  drawBirds(ctx, L, time);

  // 4. Передний план: утёс → трава → герой → трава/цветы поверх
  drawCliffBase(ctx, L);
  drawCliffGrassBack(ctx, L, time);
  drawHero(ctx, L, time);
  drawCliffForeground(ctx, L, time);

  // 5. Частицы и финальная атмосфера
  drawParticles(ctx, L, time);
  drawAtmosphere(ctx, L);

  ctx.restore();
}
