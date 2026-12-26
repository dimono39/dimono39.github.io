/* ============================================================
   СЕКТОР 17: Эхо Гелиоса — ядро: математика, RNG, шум, утилиты.
   Никаких внешних зависимостей. ES-модуль.
   ============================================================ */

export const TAU = Math.PI * 2;
export const HALF_PI = Math.PI / 2;
export const DEG = Math.PI / 180;

export const TILE_W = 64;
export const TILE_H = 32;
export const ISO_X = TILE_W / 2;   // 32
export const ISO_Y = TILE_H / 2;   // 16
export const WORLD_SIZE = 320;
export const CHUNK_SIZE = 16;
export const SAVE_KEY = "sector17.save.v1";
export const SETTINGS_KEY = "sector17.settings.v1";
export const RECORDS_KEY = "sector17.records.v1";
export const KEYBINDS_KEY = "sector17.keybinds.v1";
export const SAVE_VERSION = 3;

/* ---------- Раскладка управления ---------- */

export const KEYBIND_GROUPS = [
  { id: "move", title: "Движение", icon: "walk" },
  { id: "combat", title: "Бой и взаимодействие", icon: "target" },
  { id: "quick", title: "Быстрые слоты", icon: "medkit" },
  { id: "pda", title: "КПК", icon: "backpack" },
];

/**
 * Действия, которые можно переназначить.
 * `default` — код клавиши/кнопки мыши (e.code / Mouse0..2).
 */
export const KEYBIND_ACTIONS = [
  { id: "moveUp", group: "move", label: "Вверх", hint: "Движение вверх по экрану", default: "KeyW" },
  { id: "moveDown", group: "move", label: "Вниз", hint: "Движение вниз по экрану", default: "KeyS" },
  { id: "moveLeft", group: "move", label: "Влево", hint: "Движение влево по экрану", default: "KeyA" },
  { id: "moveRight", group: "move", label: "Вправо", hint: "Движение вправо по экрану", default: "KeyD" },
  { id: "sprint", group: "move", label: "Бег", hint: "Ускорение, расходует выносливость", default: "ShiftLeft" },
  { id: "dodge", group: "move", label: "Рывок", hint: "Короткий рывок с неуязвимостью", default: "Space" },

  { id: "fire", group: "combat", label: "Огонь", hint: "Стрельба из оружия; прицел — мышь или правый стик", default: "Mouse0" },
  { id: "melee", group: "combat", label: "Удар ножом", hint: "Ближний бой; ПКМ дублирует, пока не занята", default: "KeyV" },
  { id: "reload", group: "combat", label: "Перезарядка", hint: "Перезарядить активное оружие", default: "KeyR" },
  { id: "bolt", group: "combat", label: "Болт", hint: "Бросить болт: подорвать аномалию или отвлечь врага", default: "KeyQ" },
  { id: "interact", group: "combat", label: "Взаимодействие", hint: "NPC, костёр, лут, схрон, терминал", default: "KeyE" },
  { id: "flashlight", group: "combat", label: "Фонарь", hint: "Включить или выключить фонарь", default: "KeyF" },

  { id: "weapon1", group: "quick", label: "Оружие I", hint: "Взять оружие из первого слота", default: "Digit1" },
  { id: "weapon2", group: "quick", label: "Оружие II", hint: "Взять оружие из второго слота", default: "Digit2" },
  { id: "quickMedkit", group: "quick", label: "Аптечка", hint: "Использовать аптечку", default: "Digit3" },
  { id: "quickBandage", group: "quick", label: "Бинт", hint: "Остановить кровотечение и подлечиться", default: "Digit4" },
  { id: "quickAntirad", group: "quick", label: "Антирад", hint: "Снизить радиацию", default: "Digit5" },
  { id: "quickEnergy", group: "quick", label: "Энергетик", hint: "Восстановить выносливость", default: "Digit6" },

  { id: "map", group: "pda", label: "Карта", hint: "Открыть КПК на карте", default: "KeyM" },
  { id: "pda", group: "pda", label: "КПК", hint: "Открыть КПК на карте (быстрый доступ)", default: "Tab" },
  { id: "journal", group: "pda", label: "Журнал", hint: "Открыть журнал заданий", default: "KeyJ" },
  { id: "inventory", group: "pda", label: "Инвентарь", hint: "Открыть инвентарь и экипировку", default: "KeyI" },
  { id: "skills", group: "pda", label: "Навыки", hint: "Открыть дерево навыков", default: "KeyK" },
  { id: "codex", group: "pda", label: "Кодекс", hint: "Открыть кодекс", default: "KeyC" },
];

export const DEFAULT_KEYBINDS = Object.freeze(
  KEYBIND_ACTIONS.reduce((acc, a) => { acc[a.id] = a.default; return acc; }, {})
);

const BINDABLE_CODES = new Set([
  "Space", "Tab", "Backspace", "Backquote", "Minus", "Equal",
  "BracketLeft", "BracketRight", "Backslash", "Semicolon", "Quote",
  "Comma", "Period", "Slash", "Insert", "Delete", "Home", "End", "PageUp", "PageDown",
]);

/** Можно ли назначить код на действие (Esc, Alt, Meta, F-клавиши зарезервированы). */
export function isBindableCode(code) {
  if (!code || typeof code !== "string") return false;
  if (code === "Escape") return false;
  if (/^Mouse[012]$/.test(code)) return true;
  if (BINDABLE_CODES.has(code)) return true;
  if (/^Key[A-Z]$/.test(code)) return true;
  if (/^Digit[0-9]$/.test(code)) return true;
  if (/^Numpad[0-9]$/.test(code)) return true;
  if (/^Arrow(Up|Down|Left|Right)$/.test(code)) return true;
  if (/^Shift(Left|Right)$/.test(code) || /^Control(Left|Right)$/.test(code)) return true;
  return false;
}

const KEY_LABELS = {
  Space: "Пробел", Tab: "Tab", Enter: "Enter", Backspace: "Backspace", Escape: "Esc",
  ArrowUp: "↑", ArrowDown: "↓", ArrowLeft: "←", ArrowRight: "→",
  ShiftLeft: "Shift", ShiftRight: "Shift", ControlLeft: "Ctrl", ControlRight: "Ctrl",
  Backquote: "`", Minus: "-", Equal: "=", BracketLeft: "[", BracketRight: "]",
  Backslash: "\\", Semicolon: ";", Quote: "'", Comma: ",", Period: ".", Slash: "/",
  Insert: "Insert", Delete: "Delete", Home: "Home", End: "End", PageUp: "PgUp", PageDown: "PgDn",
  Mouse0: "ЛКМ", Mouse1: "СКМ", Mouse2: "ПКМ",
};

/** Красивая подпись кода клавиши/кнопки мыши для интерфейса. */
export function formatKeyCode(code) {
  if (!code) return "—";
  if (KEY_LABELS[code]) return KEY_LABELS[code];
  if (/^Key[A-Z]$/.test(code)) return code.slice(3);
  if (/^Digit[0-9]$/.test(code)) return code.slice(5);
  if (/^Numpad[0-9]$/.test(code)) return "Num" + code.slice(6);
  return code;
}

export const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
export const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
export const lerp = (a, b, t) => a + (b - a) * t;
export const invLerp = (a, b, v) => (b === a ? 0 : (v - a) / (b - a));
export const smoothstep = (a, b, v) => {
  const t = clamp01((v - a) / (b - a));
  return t * t * (3 - 2 * t);
};
export const easeOutCubic = (t) => 1 - Math.pow(1 - clamp01(t), 3);
export const easeInOutQuad = (t) => {
  t = clamp01(t);
  return t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
};
export const dist = (ax, ay, bx, by) => Math.hypot(bx - ax, by - ay);
export const dist2 = (ax, ay, bx, by) => {
  const dx = bx - ax, dy = by - ay;
  return dx * dx + dy * dy;
};
export const angleTo = (ax, ay, bx, by) => Math.atan2(by - ay, bx - ax);
export const angleDiff = (a, b) => {
  let d = (b - a) % TAU;
  if (d > Math.PI) d -= TAU;
  if (d < -Math.PI) d += TAU;
  return d;
};
export const angleLerp = (a, b, t) => a + angleDiff(a, b) * clamp01(t);
export const randRange = (rng, a, b) => a + (b - a) * rng();
export const pick = (rng, arr) => arr[Math.floor(rng() * arr.length) % arr.length];
export const chance = (rng, p) => rng() < p;
export const fmtMoney = (n) => `${Math.round(n).toLocaleString("ru-RU")} ₽`;
export const fmtInt = (n) => Math.round(n).toLocaleString("ru-RU");
export const pad2 = (n) => String(Math.floor(n)).padStart(2, "0");

export function fmtTime(seconds) {
  const s = Math.max(0, Math.ceil(seconds));
  return `${Math.floor(s / 60)}:${pad2(s % 60)}`;
}

/* ---------- Детерминированный RNG ---------- */

export function hashString(str) {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function hash2(x, y, seed = 1337) {
  let h = Math.imul((x | 0) ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul((y | 0) + 0x7f4a7c15, 0xc2b2ae35) ^ (seed | 0);
  h ^= h >>> 16;
  h = Math.imul(h, 0x7feb352d);
  h ^= h >>> 15;
  h = Math.imul(h, 0x846ca68b);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

export function hash2i(x, y, seed = 1337) {
  return Math.floor(hash2(x, y, seed) * 4294967296);
}

/* ---------- Value noise / fbm ---------- */

export function valueNoise(x, y, seed = 17) {
  const xi = Math.floor(x), yi = Math.floor(y);
  const xf = x - xi, yf = y - yi;
  const u = xf * xf * (3 - 2 * xf);
  const v = yf * yf * (3 - 2 * yf);
  const a = hash2(xi, yi, seed);
  const b = hash2(xi + 1, yi, seed);
  const c = hash2(xi, yi + 1, seed);
  const d = hash2(xi + 1, yi + 1, seed);
  return lerp(lerp(a, b, u), lerp(c, d, u), v);
}

export function fbm(x, y, octaves = 4, seed = 17, lacunarity = 2.03, gain = 0.5) {
  let amp = 0.5, freq = 1, sum = 0, norm = 0;
  for (let i = 0; i < octaves; i++) {
    sum += amp * valueNoise(x * freq, y * freq, seed + i * 101);
    norm += amp;
    amp *= gain;
    freq *= lacunarity;
  }
  return sum / norm;
}

/* ---------- Геометрия ---------- */

export function pointInRect(px, py, r) {
  return px >= r.x && px <= r.x + r.w && py >= r.y && py <= r.y + r.h;
}

export function pointInCircle(px, py, cx, cy, radius) {
  return dist2(px, py, cx, cy) <= radius * radius;
}

export function clampToWorld(x, y, margin = 1.2) {
  return {
    x: clamp(x, margin, WORLD_SIZE - margin),
    y: clamp(y, margin, WORLD_SIZE - margin),
  };
}

/** Расстояние от точки до отрезка. */
export function distToSegment(px, py, ax, ay, bx, by) {
  const dx = bx - ax, dy = by - ay;
  const len2 = dx * dx + dy * dy;
  if (len2 === 0) return dist(px, py, ax, ay);
  let t = ((px - ax) * dx + (py - ay) * dy) / len2;
  t = clamp01(t);
  return dist(px, py, ax + dx * t, ay + dy * t);
}

/** Пересечение отрезков (для лучей/линий). */
export function segmentsIntersect(ax, ay, bx, by, cx, cy, dx, dy) {
  const d1 = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
  const d2 = (bx - ax) * (dy - ay) - (by - ay) * (dx - ax);
  const d3 = (dx - cx) * (ay - cy) - (dy - cy) * (ax - cx);
  const d4 = (dx - cx) * (by - cy) - (dy - cy) * (bx - cx);
  return ((d1 > 0 && d2 < 0) || (d1 < 0 && d2 > 0)) && ((d3 > 0 && d4 < 0) || (d3 < 0 && d4 > 0));
}

export function weightedPick(rng, items, weightFn) {
  let total = 0;
  for (const it of items) total += Math.max(0, weightFn(it));
  if (total <= 0) return null;
  let r = rng() * total;
  for (const it of items) {
    r -= Math.max(0, weightFn(it));
    if (r <= 0) return it;
  }
  return items[items.length - 1];
}

export function shuffle(rng, arr) {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

export function deepClone(obj) {
  if (typeof structuredClone === "function") {
    try { return structuredClone(obj); } catch (e) { /* fallthrough */ }
  }
  return JSON.parse(JSON.stringify(obj));
}

export function uid(prefix = "id") {
  return `${prefix}_${Math.random().toString(36).slice(2, 9)}${Date.now().toString(36).slice(-4)}`;
}

export function formatDateRu(date = new Date()) {
  try {
    return new Intl.DateTimeFormat("ru-RU", { day: "numeric", month: "long", year: "numeric" }).format(date);
  } catch (e) {
    return "";
  }
}

export function safeParse(raw, fallback = null) {
  try {
    const v = JSON.parse(raw);
    return v == null ? fallback : v;
  } catch (e) {
    return fallback;
  }
}

export function hexToRgba(hex, alpha = 1) {
  let h = String(hex || "#ffffff").replace("#", "");
  if (h.length === 3) h = h.split("").map((c) => c + c).join("");
  const n = parseInt(h, 16);
  if (Number.isNaN(n)) return `rgba(255,255,255,${alpha})`;
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${alpha})`;
}

export function mixHex(a, b, t) {
  const pa = parseInt(String(a).replace("#", ""), 16);
  const pb = parseInt(String(b).replace("#", ""), 16);
  if (Number.isNaN(pa) || Number.isNaN(pb)) return a;
  const ar = (pa >> 16) & 255, ag = (pa >> 8) & 255, ab = pa & 255;
  const br = (pb >> 16) & 255, bg = (pb >> 8) & 255, bb = pb & 255;
  const r = Math.round(lerp(ar, br, t)), g = Math.round(lerp(ag, bg, t)), bl = Math.round(lerp(ab, bb, t));
  return `#${((1 << 24) | (r << 16) | (g << 8) | bl).toString(16).slice(1)}`;
}

/* ---------- Мелкие помощники для DOM ---------- */

export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));

export function safeStorageGet(key, fallback = null) {
  try {
    return safeParse(localStorage.getItem(key), fallback);
  } catch (e) {
    return fallback;
  }
}

export function safeStorageSet(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch (e) {
    return false;
  }
}

export function safeStorageRemove(key) {
  try { localStorage.removeItem(key); } catch (e) { /* ignore */ }
}

/* ---------- Дневник/время ---------- */

export function clockString(hours) {
  const h = ((hours % 24) + 24) % 24;
  const hh = Math.floor(h);
  const mm = Math.floor((h - hh) * 60);
  return `${pad2(hh)}:${pad2(mm)}`;
}

export function periodOfDay(hours) {
  const h = ((hours % 24) + 24) % 24;
  if (h >= 5 && h < 8) return "Рассвет";
  if (h >= 8 && h < 12) return "Утро";
  if (h >= 12 && h < 17) return "День";
  if (h >= 17 && h < 20) return "Закат";
  if (h >= 20 && h < 23) return "Вечер";
  return "Ночь";
}

/** Ночная/сумеречная освещённость 0..1 (0 — день, 1 — глубокая ночь). */
export function darknessAt(hours) {
  const h = ((hours % 24) + 24) % 24;
  if (h >= 7.5 && h < 18.5) return 0;
  if (h >= 5.0 && h < 7.5) return 1 - smoothstep(5.0, 7.5, h);
  if (h >= 18.5 && h < 21.0) return smoothstep(18.5, 21.0, h);
  return 1;
}
