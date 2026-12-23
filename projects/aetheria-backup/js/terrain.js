/* ============================================================
   AETHERIA — процедурный мир
   Чистая логика рельефа, биомов и ориентиров. Без DOM.
   ============================================================ */

export const WORLD_SIZE = 6400;
export const GRID_STEP = 32;
export const GRID_N = WORLD_SIZE / GRID_STEP; // 200 ячеек
export const SEA_LEVEL = 0.38;
export const CHUNK_SIZE = 512;

export const WORLD = {
  size: WORLD_SIZE,
  half: WORLD_SIZE / 2,
  seaLevel: SEA_LEVEL,
  seed: 20270117,
  hub: { x: 3200, y: 3830, r: 560 },
  arena: { x: 3200, y: 1120, r: 700 },
  playerStart: { x: 2830, y: 3810, facing: -Math.PI / 2 },
  elder: { x: 3040, y: 3590 },
  shopNpc: { x: 3508, y: 3896 },
  plaza: { x: 3200, y: 3830, r: 178 },
  villageTree: { x: 3200, y: 3818, r: 34 },
};

export const REGIONS = [
  {
    id: "dawn", name: "Долина Зари", en: "Dawnvale", x: 3200, y: 3740, r: 1780,
    tagline: "Здесь начинается каждое утро",
    colors: { low: [94, 150, 86], high: [152, 176, 104], rock: [113, 109, 111], flower: "#ffe9a3" },
    ambient: "petal",
  },
  {
    id: "forest", name: "Шёпот-лес", en: "Whispering Woods", x: 4820, y: 1850, r: 1740,
    tagline: "Деревья помнят имена ветров",
    colors: { low: [27, 88, 72], high: [72, 121, 91], rock: [75, 85, 86], flower: "#9ff4d3" },
    ambient: "leaf",
  },
  {
    id: "frost", name: "Хрустальные пики", en: "Crystal Peaks", x: 1760, y: 1880, r: 1740,
    tagline: "Лёд здесь старше звёзд",
    colors: { low: [150, 188, 204], high: [218, 233, 240], rock: [108, 122, 144], flower: "#f4fbff" },
    ambient: "snow",
  },
  {
    id: "fire", name: "Пепельная пустошь", en: "Ember Waste", x: 4800, y: 4820, r: 1780,
    tagline: "Даже пепел помнит огонь",
    colors: { low: [133, 76, 55], high: [176, 106, 64], rock: [84, 70, 68], flower: "#ffb066" },
    ambient: "ember",
  },
  {
    id: "storm", name: "Грозовое плато", en: "Storm Plateau", x: 1680, y: 4800, r: 1780,
    tagline: "Небо примеряет здесь молнии",
    colors: { low: [68, 62, 112], high: [108, 97, 150], rock: [78, 69, 100], flower: "#d5b7ff" },
    ambient: "spark",
  },
  {
    id: "astral", name: "Врата Зари", en: "Dawn Gate", x: 3200, y: 1090, r: 1620,
    tagline: "Там, где ночь встречает рассвет",
    colors: { low: [56, 79, 106], high: [113, 132, 156], rock: [78, 84, 102], flower: "#bff3ff" },
    ambient: "star",
  },
];

export const REGION_BY_ID = Object.fromEntries(REGIONS.map((r) => [r.id, r]));

export const SHRINES = [
  {
    id: "wind", element: "wind", region: "forest", name: "Святилище Ветра",
    title: "Око Бури", x: 4680, y: 1740, guardian: "wisp", guardianLevel: 4,
    guardianName: "Сильф-хранитель", hint: "Шёпот-лес, северо-восток",
    bonus: { id: "wind", title: "Дыхание ветра", text: "+8% к скорости передвижения" },
  },
  {
    id: "frost", element: "frost", region: "frost", name: "Святилище Мороза",
    title: "Сердце Зимы", x: 1720, y: 1700, guardian: "golem", guardianLevel: 4,
    guardianName: "Криос-исполин", hint: "Хрустальные пики, северо-запад",
    bonus: { id: "frost", title: "Холодная ясность", text: "+20 к максимальной мане" },
  },
  {
    id: "fire", element: "fire", region: "fire", name: "Святилище Огня",
    title: "Вечное Пламя", x: 4740, y: 4820, guardian: "golem", guardianLevel: 5,
    guardianName: "Игнис-голем", hint: "Пепельная пустошь, юго-восток",
    bonus: { id: "fire", title: "Жар звезды", text: "+18 к максимальному здоровью" },
  },
  {
    id: "storm", element: "storm", region: "storm", name: "Святилище Грозы",
    title: "Громовой Венец", x: 1640, y: 4780, guardian: "wisp", guardianLevel: 5,
    guardianName: "Талос-вихрь", hint: "Грозовое плато, юго-запад",
    bonus: { id: "storm", title: "Искра небес", text: "+8% к урону всех стихий" },
  },
];

export const WAYSTONES = [
  { id: "hub", name: "Обелиск Листвена", x: 3005, y: 4010, region: "dawn", startActive: true },
  { id: "wind", name: "Обелиск Шёпота", x: 4450, y: 2070, region: "forest" },
  { id: "frost", name: "Обелиск Пиков", x: 1930, y: 2110, region: "frost" },
  { id: "fire", name: "Обелиск Пепла", x: 4405, y: 4545, region: "fire" },
  { id: "storm", name: "Обелиск Грома", x: 2040, y: 4460, region: "storm" },
  { id: "gate", name: "Обелиск Врат", x: 3200, y: 1790, region: "astral" },
];

export const PATHS = [
  {
    id: "gate", region: "astral", name: "Звёздный тракт",
    points: [
      [3200, 3830], [3200, 3350], [3160, 2800], [3200, 2250], [3200, 1800], [3200, 1680],
    ],
  },
  {
    id: "wind", region: "forest", name: "Тропа шёпота",
    points: [
      [3200, 3830], [3560, 3480], [3950, 3090], [4320, 2660], [4510, 2220], [4460, 2000], [4680, 1740],
    ],
  },
  {
    id: "frost", region: "frost", name: "Студёная тропа",
    points: [
      [3200, 3830], [2830, 3500], [2500, 3030], [2180, 2550], [1950, 2140], [1810, 1880], [1720, 1700],
    ],
  },
  {
    id: "fire", region: "fire", name: "Тропа углей",
    points: [
      [3200, 3830], [3520, 3980], [3930, 4220], [4250, 4440], [4450, 4640], [4740, 4820],
    ],
  },
  {
    id: "storm", region: "storm", name: "Тропа грома",
    points: [
      [3200, 3830], [2880, 3950], [2530, 4190], [2260, 4380], [2050, 4480], [1830, 4640], [1640, 4780],
    ],
  },
];

export const BIOMES = REGION_BY_ID;

/* ---------- Утилиты ---------- */

export const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
export const lerp = (a, b, t) => a + (b - a) * t;
export const smooth = (t) => t * t * (3 - 2 * t);
export const smoothstep = (a, b, x) => smooth(clamp((x - a) / (b - a), 0, 1));
export const mixRgb = (a, b, t) => [
  Math.round(a[0] + (b[0] - a[0]) * t),
  Math.round(a[1] + (b[1] - a[1]) * t),
  Math.round(a[2] + (b[2] - a[2]) * t),
];

export function hash2(ix, iy, seed = 0) {
  let h = (Math.imul(ix | 0, 374761393) + Math.imul(iy | 0, 668265263) + Math.imul(seed | 0, 1442695041)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

export function hashString(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/* ---------- Шум Перлина ---------- */

function makePerm(seed) {
  const p = new Uint16Array(512);
  const base = new Uint16Array(256);
  for (let i = 0; i < 256; i++) base[i] = i;
  let s = seed >>> 0 || 1;
  const rnd = () => {
    s ^= s << 13; s >>>= 0;
    s ^= s >>> 17;
    s ^= s << 5; s >>>= 0;
    return s / 4294967296;
  };
  for (let i = 255; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    const t = base[i]; base[i] = base[j]; base[j] = t;
  }
  for (let i = 0; i < 512; i++) p[i] = base[i & 255];
  return p;
}

const GRAD = [
  [1, 1], [-1, 1], [1, -1], [-1, -1],
  [1, 0], [-1, 0], [0, 1], [0, -1],
];

export class Noise2D {
  constructor(seed = 1) {
    this.p = makePerm(seed);
  }
  noise(x, y) {
    const xi = Math.floor(x), yi = Math.floor(y);
    const xf = x - xi, yf = y - yi;
    const X = xi & 255, Y = yi & 255;
    const u = smooth(xf), v = smooth(yf);
    const p = this.p;
    const aa = p[p[X] + Y], ab = p[p[X] + Y + 1];
    const ba = p[p[X + 1] + Y], bb = p[p[X + 1] + Y + 1];
    const dot = (h, dx, dy) => {
      const g = GRAD[h & 7];
      return g[0] * dx + g[1] * dy;
    };
    const n00 = dot(aa, xf, yf);
    const n10 = dot(ba, xf - 1, yf);
    const n01 = dot(ab, xf, yf - 1);
    const n11 = dot(bb, xf - 1, yf - 1);
    return lerp(lerp(n00, n10, u), lerp(n01, n11, u), v);
  }
  fbm(x, y, octaves = 4, lacunarity = 2, gain = 0.5) {
    let amp = 1, freq = 1, sum = 0, norm = 0;
    for (let i = 0; i < octaves; i++) {
      sum += amp * this.noise(x * freq, y * freq);
      norm += amp;
      amp *= gain;
      freq *= lacunarity;
    }
    return sum / norm;
  }
  ridged(x, y, octaves = 4) {
    let amp = 1, freq = 1, sum = 0, norm = 0;
    for (let i = 0; i < octaves; i++) {
      const n = 1 - Math.abs(this.noise(x * freq, y * freq));
      sum += amp * n * n;
      norm += amp;
      amp *= 0.5;
      freq *= 2.03;
    }
    return sum / norm;
  }
}

/* ---------- Кривые дорог ---------- */

export function sampleCatmull(points, samplesPerSegment = 18) {
  const out = [];
  if (!points || points.length < 2) return out;
  const pts = [points[0], ...points, points[points.length - 1]];
  for (let i = 1; i < pts.length - 2; i++) {
    const p0 = pts[i - 1], p1 = pts[i], p2 = pts[i + 1], p3 = pts[i + 2];
    for (let s = 0; s < samplesPerSegment; s++) {
      const t = s / samplesPerSegment;
      const t2 = t * t, t3 = t2 * t;
      const x = 0.5 * ((2 * p1[0]) + (-p0[0] + p2[0]) * t + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 + (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3);
      const y = 0.5 * ((2 * p1[1]) + (-p0[1] + p2[1]) * t + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 + (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3);
      out.push({ x, y });
    }
  }
  const last = points[points.length - 1];
  out.push({ x: last[0], y: last[1] });
  return out;
}

/* ---------- Мир ---------- */

export class Terrain {
  constructor(seed = WORLD.seed) {
    this.seed = seed;
    this.size = WORLD_SIZE;
    this.step = GRID_STEP;
    this.n = GRID_N + 1;
    this.noise = new Noise2D(seed);
    this.moistureNoise = new Noise2D(seed ^ 0x9e3779b9);
    this.detailNoise = new Noise2D(seed ^ 0x51ed270b);
    this.heights = new Float32Array(this.n * this.n);
    this.bias = new Float32Array(this.n * this.n);
    this.reserved = new Uint8Array(this.n * this.n);

    this.paths = PATHS.map((p) => ({ ...p, samples: sampleCatmull(p.points, 20) }));
    this.shrines = SHRINES.map((s) => ({ ...s, radius: 330 }));
    this.waystones = WAYSTONES.map((w) => ({ ...w }));

    this._stampBoosts();
    this._stampReserved();
    this._buildHeightGrid();
  }

  _gridIndex(ix, iy) {
    return clamp(iy, 0, this.n - 1) * this.n + clamp(ix, 0, this.n - 1);
  }

  /** Запечь сушу вдоль дорог, святилищ, деревни и арены. */
  _stampBoosts() {
    const step = this.step;
    const stamp = (cx, cy, radius, power) => {
      const x0 = Math.max(0, Math.floor((cx - radius * 2.1) / step));
      const x1 = Math.min(this.n - 1, Math.ceil((cx + radius * 2.1) / step));
      const y0 = Math.max(0, Math.floor((cy - radius * 2.1) / step));
      const y1 = Math.min(this.n - 1, Math.ceil((cy + radius * 2.1) / step));
      for (let iy = y0; iy <= y1; iy++) {
        for (let ix = x0; ix <= x1; ix++) {
          const dx = ix * step - cx, dy = iy * step - cy;
          const d2 = (dx * dx + dy * dy) / (radius * radius);
          if (d2 > 4.4) continue;
          const v = power * Math.exp(-d2 * 2.5);
          const idx = iy * this.n + ix;
          if (v > this.bias[idx]) this.bias[idx] = v;
        }
      }
    };

    stamp(WORLD.hub.x, WORLD.hub.y, 540, 0.58);
    stamp(WORLD.arena.x, WORLD.arena.y, 640, 0.62);
    for (const s of this.shrines) stamp(s.x, s.y, 310, 0.42);
    for (const w of this.waystones) stamp(w.x, w.y, 150, 0.34);
    for (const path of this.paths) {
      for (const pt of path.samples) stamp(pt.x, pt.y, 96, 0.3);
    }
    // Дополнительные «поляны» у городов и ключевых точек.
    stamp(3200, 3450, 330, 0.42);
    stamp(4680, 2000, 210, 0.35);
    stamp(5060, 1280, 300, 0.3);
    stamp(1280, 1260, 300, 0.3);
    stamp(5160, 5260, 320, 0.3);
    stamp(1240, 5240, 320, 0.3);
  }

  _stampReserved() {
    const mark = (cx, cy, radius) => {
      const step = this.step;
      const x0 = Math.max(0, Math.floor((cx - radius) / step));
      const x1 = Math.min(this.n - 1, Math.ceil((cx + radius) / step));
      const y0 = Math.max(0, Math.floor((cy - radius) / step));
      const y1 = Math.min(this.n - 1, Math.ceil((cy + radius) / step));
      for (let iy = y0; iy <= y1; iy++) {
        for (let ix = x0; ix <= x1; ix++) {
          const dx = ix * step - cx, dy = iy * step - cy;
          if (dx * dx + dy * dy <= radius * radius) this.reserved[iy * this.n + ix] = 1;
        }
      }
    };
    mark(WORLD.hub.x, WORLD.hub.y, 520);
    mark(WORLD.arena.x, WORLD.arena.y, 690);
    for (const s of this.shrines) mark(s.x, s.y, 280);
    for (const w of this.waystones) mark(w.x, w.y, 100);
    for (const path of this.paths) for (const p of path.samples) mark(p.x, p.y, 48);
    // Деревенские постройки и площадь чуть шире, чтобы декоративные деревья не лезли в дом.
    mark(WORLD.hub.x, WORLD.hub.y - 250, 360);
    mark(WORLD.hub.x, WORLD.hub.y + 250, 300);
    mark(WORLD.hub.x - 360, WORLD.hub.y, 280);
    mark(WORLD.hub.x + 360, WORLD.hub.y, 260);
  }

  /** Зарезервировать место под объект (деревья не будут там расти). */
  reserveCircle(x, y, radius) {
    const step = this.step;
    const x0 = Math.max(0, Math.floor((x - radius) / step));
    const x1 = Math.min(this.n - 1, Math.ceil((x + radius) / step));
    const y0 = Math.max(0, Math.floor((y - radius) / step));
    const y1 = Math.min(this.n - 1, Math.ceil((y + radius) / step));
    for (let iy = y0; iy <= y1; iy++) {
      for (let ix = x0; ix <= x1; ix++) {
        const dx = ix * step - x, dy = iy * step - y;
        if (dx * dx + dy * dy <= radius * radius) this.reserved[iy * this.n + ix] = 1;
      }
    }
  }
  reserveRect(x, y, w, h) {
    const step = this.step;
    const x0 = Math.max(0, Math.floor((x - w / 2) / step));
    const x1 = Math.min(this.n - 1, Math.ceil((x + w / 2) / step));
    const y0 = Math.max(0, Math.floor((y - h / 2) / step));
    const y1 = Math.min(this.n - 1, Math.ceil((y + h / 2) / step));
    for (let iy = y0; iy <= y1; iy++) for (let ix = x0; ix <= x1; ix++) this.reserved[iy * this.n + ix] = 1;
  }

  isReserved(x, y) {
    const ix = Math.round(x / this.step), iy = Math.round(y / this.step);
    if (ix < 0 || iy < 0 || ix >= this.n || iy >= this.n) return true;
    return this.reserved[iy * this.n + ix] === 1;
  }

  /** Форма «континента» без учёта запечённой суши. */
  baseHeight(x, y) {
    const nx = (x - WORLD_SIZE / 2) / (WORLD_SIZE * 0.49);
    const ny = (y - WORLD_SIZE / 2) / (WORLD_SIZE * 0.49);
    const dist = Math.sqrt(nx * nx + ny * ny);
    // Береговая линия неровная: шум слегка «размывает» радиус.
    const edgeNoise = this.noise.fbm(x * 0.0018 + 40.1, y * 0.0018 - 17.3, 3);
    const isle = clamp(1.14 - Math.pow(dist + edgeNoise * 0.045, 2.0) * 1.16, 0, 1);
    const n = this.noise.fbm(x * 0.00043 + 7.7, y * 0.00043 - 3.1, 5);
    const hills = this.noise.fbm(x * 0.0017 - 2.2, y * 0.0017 + 9.4, 3);
    return 0.335 + isle * (0.235 + n * 0.42 + hills * 0.055);
  }

  _buildHeightGrid() {
    const step = this.step, n = this.n;
    this.biased = new Float32Array(n * n);
    for (let iy = 0; iy < n; iy++) {
      for (let ix = 0; ix < n; ix++) {
        const x = ix * step, y = iy * step;
        const idx = iy * n + ix;
        const h = this.baseHeight(x, y) + this.bias[idx];
        this.heights[idx] = h;
        this.biased[idx] = this.bias[idx];
      }
    }
  }

  /** Высота в мировых координатах (билинейно по сетке). */
  heightAt(x, y) {
    const gx = clamp(x / this.step, 0, this.n - 1.001);
    const gy = clamp(y / this.step, 0, this.n - 1.001);
    const x0 = Math.floor(gx), y0 = Math.floor(gy);
    const fx = gx - x0, fy = gy - y0;
    const n = this.n;
    const i = y0 * n + x0;
    const a = this.heights[i], b = this.heights[i + 1];
    const c = this.heights[i + n], d = this.heights[i + n + 1];
    return lerp(lerp(a, b, fx), lerp(c, d, fx), fy);
  }

  isWater(x, y) {
    return this.heightAt(x, y) < SEA_LEVEL;
  }

  isWalkable(x, y) {
    if (x < 80 || y < 80 || x > WORLD_SIZE - 80 || y > WORLD_SIZE - 80) return false;
    return this.heightAt(x, y) >= SEA_LEVEL + 0.006;
  }

  /** Веса биомов в точке (плавные переходы). */
  weightsAt(x, y) {
    const wob = this.noise.fbm(x * 0.00085 + 3.3, y * 0.00085 - 8.1, 3) * 0.21;
    let total = 0;
    const out = {};
    for (const reg of REGIONS) {
      const dx = (x - reg.x) / reg.r;
      const dy = (y - reg.y) / reg.r;
      const d = Math.sqrt(dx * dx + dy * dy) + wob;
      const w = Math.exp(-d * d * 3.3);
      out[reg.id] = w;
      total += w;
    }
    if (total < 1e-9) {
      out.dawn = 1; total = 1;
    }
    for (const k in out) out[k] /= total;
    return out;
  }

  regionAt(x, y) {
    const w = this.weightsAt(x, y);
    let best = "dawn", bestV = -1;
    for (const id in w) {
      if (w[id] > bestV) { bestV = w[id]; best = id; }
    }
    return best;
  }

  /** Ближайшая точка суши (для сундуков, лагерей и т.п.). */
  findLand(x, y, maxRadius = 1400) {
    x = clamp(x, 120, WORLD_SIZE - 120);
    y = clamp(y, 120, WORLD_SIZE - 120);
    if (this.isWalkable(x, y)) return { x, y };
    for (let r = 64; r <= maxRadius; r += 64) {
      const steps = Math.max(10, Math.round(r / 24));
      for (let i = 0; i < steps; i++) {
        const a = (i / steps) * Math.PI * 2 + r * 0.031;
        const px = clamp(x + Math.cos(a) * r, 100, WORLD_SIZE - 100);
        const py = clamp(y + Math.sin(a) * r, 100, WORLD_SIZE - 100);
        if (this.isWalkable(px, py)) return { x: px, y: py };
      }
    }
    return { x: WORLD.hub.x, y: WORLD.hub.y + 200 };
  }

  findWaterNear(x, y, radius = 600) {
    for (let r = 0; r <= radius; r += 80) {
      for (let i = 0; i < 16; i++) {
        const a = i * 0.39 + r * 0.02;
        const px = x + Math.cos(a) * r, py = y + Math.sin(a) * r;
        if (!this.isWalkable(px, py)) return { x: px, y: py };
      }
    }
    return null;
  }

  /** Выбор цвета земли для карты и чанков. */
  colorAt(x, y, h, weights, mo, dx, dy) {
    const SEA = SEA_LEVEL;
    if (h < SEA) {
      const depth = clamp((SEA - h) / 0.2, 0, 1);
      const shall = [104, 199, 201];
      const mid = [39, 126, 180];
      const deep = [18, 63, 121];
      const c = depth < 0.45 ? mixRgb(shall, mid, depth / 0.45) : mixRgb(mid, deep, (depth - 0.45) / 0.55);
      const band = (Math.sin((y + this.noise.noise(x * 0.012, y * 0.012) * 90) * 0.035) + 1) * 1.8;
      return [clamp(c[0] + band, 0, 255), clamp(c[1] + band, 0, 255), clamp(c[2] + band, 0, 255)];
    }
    // Прибрежная полоса песка.
    const sand = [212, 199, 153];
    const shore = smoothstep(SEA + 0.035, SEA + 0.006, h);
    // Смешиваем палитры регионов.
    let low = [0, 0, 0], high = [0, 0, 0], rock = [0, 0, 0];
    for (const reg of REGIONS) {
      const w = weights[reg.id] || 0;
      low[0] += reg.colors.low[0] * w; low[1] += reg.colors.low[1] * w; low[2] += reg.colors.low[2] * w;
      high[0] += reg.colors.high[0] * w; high[1] += reg.colors.high[1] * w; high[2] += reg.colors.high[2] * w;
      rock[0] += reg.colors.rock[0] * w; rock[1] += reg.colors.rock[1] * w; rock[2] += reg.colors.rock[2] * w;
    }
    const t = smoothstep(0.4, 0.78, h + mo * 0.06 + dx * 0.02);
    let c = mixRgb(low, high, t);
    // Скалы на возвышенностях.
    const rocky = smoothstep(0.63, 0.82, h + mo * 0.05);
    c = mixRgb(c, rock, rocky * 0.82);
    // Снег на самых высоких вершинах (кроме жарких земель).
    const heat = weights.fire || 0;
    const sn = smoothstep(0.77, 0.92, h + mo * 0.06) * clamp(1 - heat * 1.2, 0, 1);
    if (sn > 0) c = mixRgb(c, [228, 238, 246], sn * 0.82);
    // Текстура.
    const tex = (mo * 15 + dx * 7);
    c[0] += tex; c[1] += tex; c[2] += tex * 0.7;
    // Песок.
    if (shore > 0.001) {
      const sandMix = clamp(shore * (0.72 + mo * 0.2) + smoothstep(SEA + 0.02, SEA + 0.05, h) * 0.1, 0, 0.95);
      c = mixRgb(c, sand, clamp(sandMix, 0, 1));
    }
    return [clamp(c[0], 0, 255), clamp(c[1], 0, 255), clamp(c[2], 0, 255)];
  }
}
