/* ============================================================
   AETHERIA: Пробуждение Зари
   Ядро игры: мир, герой, магия, враги, босс, интерфейс.
   Canvas 2D, ES-модули, без внешних библиотек.
   ============================================================ */

import {
  WORLD, WORLD_SIZE, SHRINES, WAYSTONES, REGIONS, REGION_BY_ID,
  Terrain, hash2, hashString, clamp, lerp, smoothstep,
} from "./terrain.js";
import { WorldRenderer, ELEM_HEX } from "./world.js";
import { AudioEngine } from "./audio.js";
import { drawTitleScene } from "./title.js";
import {
  ELEMENTS, ELEMENT_ORDER, drawPlayer, drawNpc, drawHouse, drawDawnTree, drawWaystone,
  drawShrineCrystal, drawGate, drawPillar, drawChest, drawLoreStele, drawCampfire,
  drawEnemy, drawProjectile, drawPickup, drawTelegraph, hexToRgba,
} from "./art.js";

const TAU = Math.PI * 2;
const MAP_CELLS = 64;
const MAP_CELL = WORLD_SIZE / MAP_CELLS;
const SAVE_KEY = "aetheria3d.save.v1";
const SETTINGS_KEY = "aetheria3d.settings.v1";
const SAVE_VERSION = 1;
const MAX_LEVEL = 12;
const $ = (id) => document.getElementById(id);

/* ============================================================
   Константы и данные
   ============================================================ */

function xpForLevel(level) { return Math.floor(50 * Math.pow(level, 1.35)); }
function clamp01(v) { return clamp(v, 0, 1); }
function pairKey(a, b) {
  const ia = ELEMENT_ORDER.indexOf(a), ib = ELEMENT_ORDER.indexOf(b);
  return (ia <= ib ? a : b) + "+" + (ia <= ib ? b : a);
}
function formatTime(sec) {
  const s = Math.max(0, Math.floor(sec));
  const m = Math.floor(s / 60);
  return m + ":" + String(s % 60).padStart(2, "0");
}

const SHOT_CONFIG = {
  fire: { damage: 13, speed: 760, life: 0.95, radius: 9, pierce: 0, knock: 0 },
  frost: { damage: 11, speed: 720, life: 1.05, radius: 10, pierce: 0, knock: 0 },
  storm: { damage: 12, speed: 860, life: 0.9, radius: 8, pierce: 0, knock: 0 },
  wind: { damage: 10, speed: 800, life: 0.9, radius: 11, pierce: 2, knock: 55 },
};

const REACTIONS = {
  "fire+frost": { name: "Тепловой шок", base: 42, radius: 118, color: "#ffd3aa", tag: "burst" },
  "fire+storm": { name: "Перегрузка", base: 52, radius: 140, color: "#ffb472", tag: "overload" },
  "fire+wind": { name: "Пламенный вихрь", base: 30, radius: 128, color: "#ffb066", tag: "firestorm" },
  "frost+storm": { name: "Сверхпроводимость", base: 30, radius: 140, color: "#c7a2ff", tag: "chain" },
  "frost+wind": { name: "Метель", base: 24, radius: 152, color: "#c7f4ff", tag: "blizzard" },
  "storm+wind": { name: "Грозовой вихрь", base: 32, radius: 132, color: "#d7c2ff", tag: "tempest" },
};

const GIFT_RARITY = {
  common: { label: "обычный", color: "#ffd88a" },
  rare: { label: "редкий", color: "#8fe6ff" },
};

const GIFTS = [
  { id: "vitality", name: "Живое пламя", desc: "+22 к максимальному здоровью. Жизнь наполняется на ту же величину.", icon: "#i-heart", rarity: "common", max: 5, weight: 10 },
  { id: "mana", name: "Кристалл маны", desc: "+21 к максимальной мане и +1,2 к восстановлению маны в секунду.", icon: "#i-mana", rarity: "common", max: 5, weight: 9 },
  { id: "fire", name: "Искра Огня", desc: "+15% к урону Огня.", icon: "#i-fire", rarity: "common", max: 5, weight: 8 },
  { id: "frost", name: "Искра Мороза", desc: "+15% к урону Мороза.", icon: "#i-frost", rarity: "common", max: 5, weight: 8 },
  { id: "storm", name: "Искра Грозы", desc: "+15% к урону Грозы.", icon: "#i-storm", rarity: "common", max: 5, weight: 8 },
  { id: "wind", name: "Искра Ветра", desc: "+15% к урону Ветра.", icon: "#i-wind", rarity: "common", max: 5, weight: 8 },
  { id: "crit", name: "Точный удар", desc: "+6% к шансу критического удара.", icon: "#i-star", rarity: "rare", max: 4, weight: 6 },
  { id: "haste", name: "Ускорение плетения", desc: "+10% к скорости атаки.", icon: "#i-dash", rarity: "rare", max: 4, weight: 6 },
  { id: "cooldown", name: "Единство потока", desc: "+10% к скорости восстановления приёмов и рывка.", icon: "#i-ult", rarity: "rare", max: 4, weight: 5 },
  { id: "move", name: "Ветер в ногах", desc: "+6% к скорости передвижения.", icon: "#i-wind", rarity: "rare", max: 4, weight: 6 },
  { id: "reaction", name: "Резонанс", desc: "+18% к урону резонансов и заполнению шкалы «Резонанс».", icon: "#i-star", rarity: "rare", max: 4, weight: 5 },
  { id: "area", name: "Широта", desc: "+12% к радиусу стихийных приёмов и резонансов.", icon: "#i-shield", rarity: "rare", max: 3, weight: 4 },
  { id: "siphon", name: "Жажда света", desc: "Каждый резонанс лечит вас на 2,5% от максимального здоровья.", icon: "#i-heart", rarity: "rare", max: 3, weight: 3 },
];
const GIFT_BY_ID = Object.fromEntries(GIFTS.map((g) => [g.id, g]));

const SHOP_ITEMS = [
  { id: "potion", name: "Зелье восстановления", desc: "Восстанавливает 45% здоровья. В сумке может быть до 9 зелий.", icon: "#i-potion", base: 18, max: 9, kind: "potion" },
  { id: "heart", name: "Сердце странника", desc: "+16 к максимальному здоровью.", icon: "#i-heart", base: 65, max: 5, kind: "heart" },
  { id: "mana", name: "Кристалл маны", desc: "+16 к максимальной мане.", icon: "#i-mana", base: 65, max: 5, kind: "mana" },
  { id: "seal", name: "Печать силы", desc: "+6% ко всему магическому урону.", icon: "#i-star", base: 95, max: 5, kind: "seal" },
  { id: "boots", name: "Сапоги ветра", desc: "+4% к скорости передвижения.", icon: "#i-wind", base: 80, max: 3, kind: "boots" },
];

const ENEMY_TYPES = {
  slime: {
    hp: 36, speed: 72, dmg: 8, xp: 12, goldMin: 2, goldMax: 5, radius: 22, scale: 1,
    weak: "frost", detect: 360, ai: "slam", attackRange: 64, attackCd: 1.7, windup: 0.62,
    slamRadius: 62, wander: 58, hitR: 25, centerUp: 22,
  },
  wolf: {
    hp: 50, speed: 152, dmg: 11, xp: 18, goldMin: 3, goldMax: 7, radius: 20, scale: 0.92,
    weak: "fire", detect: 430, ai: "lunge", attackRange: 66, attackCd: 1.35, windup: 0.34,
    dashSpeed: 440, dashTime: 0.2, wander: 84, hitR: 26, centerUp: 10,
  },
  wisp: {
    hp: 32, speed: 78, dmg: 9, xp: 17, goldMin: 3, goldMax: 7, radius: 18, scale: 1,
    weak: "frost", detect: 520, ai: "ranged", attackRange: 340, keepRange: 250, attackCd: 2.2,
    windup: 0.55, projectileSpeed: 255, wander: 64, hitR: 23, centerUp: 46,
  },
  golem: {
    hp: 120, speed: 50, dmg: 17, xp: 34, goldMin: 6, goldMax: 12, radius: 30, scale: 1.05,
    weak: "storm", detect: 360, ai: "slam", attackRange: 82, attackCd: 2.25, windup: 0.82,
    slamRadius: 92, wander: 40, hitR: 38, centerUp: 58,
  },
};

const ENEMY_NAMES = {
  slime: { dawn: "Росистый слизень", forest: "Лесной слизень", frost: "Ледяной слизень", fire: "Пепельный слизень", storm: "Заряженный слизень", astral: "Астральный слизень" },
  wolf: { dawn: "Теневолк", forest: "Теневолк", frost: "Морозный волк", fire: "Угольный волк", storm: "Громовой волк", astral: "Лунный волк" },
  wisp: { dawn: "Светляк", forest: "Лесной дух", frost: "Морозный дух", fire: "Огненный дух", storm: "Грозовой дух", astral: "Звёздный дух" },
  golem: { dawn: "Каменный голем", forest: "Замшелый голем", frost: "Ледяной исполин", fire: "Магмовый голем", storm: "Громовой исполин", astral: "Астральный страж" },
};

const REGION_FX = {
  dawn: { shot: "#d8ee8e", ambient: "petal" },
  forest: { shot: "#9df7dc", ambient: "leaf" },
  frost: { shot: "#8fe2ff", ambient: "snow" },
  fire: { shot: "#ff9a58", ambient: "ember" },
  storm: { shot: "#c7a2ff", ambient: "spark" },
  astral: { shot: "#ffe6a3", ambient: "star" },
};

const BUILDINGS = [
  { id: "hall", name: "Дом старейшины", x: 3030, baseY: 3545, w: 232, depth: 120, roofH: 122, style: "hall", sign: "hall", doorOffset: 0, windows: [-92, 92],
    palette: { wall: "#dccbaa", wallShade: "#b7a17c", roof: "#2c4e7c", roofLight: "#5c82b5", beam: "#4a3226", trim: "#d8ab67" } },
  { id: "shop", name: "Лавка Мирры", x: 3540, baseY: 3825, w: 178, depth: 104, roofH: 104, style: "house", sign: "shop", doorOffset: 0, windows: [-82, 82],
    palette: { wall: "#dcc4a5", wallShade: "#b18f6e", roof: "#7f4438", roofLight: "#b26b57", beam: "#42291e", trim: "#e0ae6a" } },
  { id: "north", name: "Дом на северной тропе", x: 3370, baseY: 3310, w: 166, depth: 100, roofH: 96, style: "house", sign: null, doorOffset: 0, windows: [-68, 68],
    palette: { wall: "#d8c8a8", wallShade: "#ad9a77", roof: "#3d5c76", roofLight: "#678daa", beam: "#473126", trim: "#cba267" } },
  { id: "south", name: "Дом у южной дороги", x: 3200, baseY: 4330, w: 190, depth: 112, roofH: 110, style: "house", sign: null, doorOffset: 0, windows: [-78, 78],
    palette: { wall: "#d6c3a0", wallShade: "#b09470", roof: "#456641", roofLight: "#7f9c65", beam: "#453124", trim: "#d7b170" } },
  { id: "west", name: "Дом Лиры", x: 2780, baseY: 3750, w: 180, depth: 104, roofH: 102, style: "house", sign: null, doorOffset: 0, windows: [-76, 76],
    palette: { wall: "#dfcaa9", wallShade: "#b99b76", roof: "#72533d", roofLight: "#a17b58", beam: "#4e3525", trim: "#e0b775" } },
];

const CAMP_SPOTS = [
  { region: "dawn", x: 3680, y: 4170, level: 1, types: ["slime", "slime", "wolf"] },
  { region: "dawn", x: 2550, y: 4180, level: 1, types: ["slime", "wolf", "slime"] },
  { region: "forest", x: 4070, y: 2390, level: 2, types: ["wolf", "wolf", "wisp"] },
  { region: "forest", x: 5110, y: 2460, level: 3, types: ["wolf", "slime", "wisp", "wisp"] },
  { region: "forest", x: 4960, y: 1420, level: 3, types: ["wolf", "wisp"] },
  { region: "frost", x: 2280, y: 2380, level: 3, types: ["golem", "slime", "slime"] },
  { region: "frost", x: 1220, y: 1460, level: 4, types: ["wisp", "wisp", "golem"] },
  { region: "frost", x: 1460, y: 2380, level: 4, types: ["golem", "wisp"] },
  { region: "fire", x: 4230, y: 4740, level: 4, types: ["slime", "slime", "golem"] },
  { region: "fire", x: 5120, y: 5070, level: 5, types: ["golem", "wolf", "wisp"] },
  { region: "storm", x: 2210, y: 4850, level: 4, types: ["wisp", "wolf", "wolf"] },
  { region: "storm", x: 1240, y: 4450, level: 5, types: ["golem", "wisp", "wisp"] },
  { region: "astral", x: 2580, y: 740, level: 5, types: ["wisp", "golem", "wisp"] },
  { region: "astral", x: 3860, y: 1420, level: 5, types: ["golem", "wolf", "wisp"] },
];

const CHEST_SPOTS = [
  ["dawn", 2880, 4460], ["dawn", 3560, 4280], ["dawn", 2710, 4120],
  ["forest", 5010, 1390], ["forest", 4440, 2550], ["forest", 5180, 2260], ["forest", 4080, 1510],
  ["frost", 1320, 2260], ["frost", 2030, 1280], ["frost", 2350, 1900], ["frost", 1250, 1540],
  ["fire", 4660, 5230], ["fire", 5120, 4570], ["fire", 4300, 5020], ["fire", 5220, 5180],
  ["storm", 1350, 4620], ["storm", 1950, 5180], ["storm", 1210, 5020], ["storm", 2260, 4640],
  ["astral", 2820, 760], ["astral", 3560, 620], ["astral", 2650, 1460], ["astral", 3880, 1480],
];

const LORE_SPOTS = [
  { id: "lore-village", region: "dawn", x: 3410, y: 4150, title: "Клятва Странников", text: "Мы не повелеваем стихиями. Мы просим их — и слышим ответ. Огонь отвечает ветру вихрем, мороз грозе — песней железа. Кто понял это, тот не одинок даже в самых тёмных землях." },
  { id: "lore-forest", region: "forest", x: 4860, y: 1990, title: "Песнь Шёпота", text: "Шёпот-лес вырос там, где упала первая Искра Ветра. Деревья хранят имена тех, кто слушал их. Если ветер стих — значит, кто-то затаил дыхание." },
  { id: "lore-frost", region: "frost", x: 2050, y: 1510, title: "Сердце Зимы", text: "Хрустальные пики не знают лета. Здесь время застывает в гранях льда, и каждый кристалл помнит прикосновение зари. Говорят, Мороз — самая добрая из стихий: он не даёт боли повториться." },
  { id: "lore-fire", region: "fire", x: 4930, y: 4480, title: "Последний уголь", text: "Пепельная пустошь была садом. Когда Пожиратель впервые коснулся мира, огонь Искры Пламени вспыхнул так ярко, что выжег небо дотла — и всё же не погас." },
  { id: "lore-storm", region: "storm", x: 1500, y: 4480, title: "Громовой договор", text: "Гроза не бьёт без предупреждения. Она считает до трёх: вспышка, удар, тишина. Тот, кто слышит счёт, успевает сделать шаг. Тот, кто не слышит — становится частью грома." },
  { id: "lore-astral", region: "astral", x: 3040, y: 1500, title: "О Пожирателе", text: "Он пришёл из трещины между звёздами, где нет ни утра, ни вечера. Он не ненавидит свет — он голоден. Четыре Искры — его путы. Пока они горят в святилищах, Врата нельзя открыть настежь." },
];

const NPC_DATA = [
  { id: "aelin", kind: "elder", name: "Аэлин", role: "Старейшина Листвена", x: WORLD.elder.x, y: WORLD.elder.y, style: "elder", flip: 1, seed: 1.1, icon: "#i-star", marker: "!", palette: { robe: "#35557a", robeLight: "#5e84a8", trim: "#e5bf80", hair: "#f0f1f4", skin: "#efd5bb" } },
  { id: "mirra", kind: "shop", name: "Мирра", role: "Хозяйка лавки", x: WORLD.shopNpc.x, y: WORLD.shopNpc.y, style: "merchant", flip: -1, seed: 2.4, icon: "#i-coin", marker: "$", palette: { robe: "#6f403e", robeLight: "#a15f52", trim: "#f0c98d", hair: "#6a3c2e", skin: "#f0d3b9" } },
  { id: "kai", kind: "villager", name: "Кай", role: "Юный мечтатель", x: 3315, y: 4005, style: "boy", flip: 1, seed: 3.7, icon: "#i-star", marker: null, palette: { robe: "#3e6a54", robeLight: "#5d8c70", trim: "#dcb26e", hair: "#563a2a", skin: "#f1d6bc" }, lines: ["Когда я вырасту, тоже стану Странником! У меня уже есть палка... почти как посох.", "Тётя Мирра говорит, что в Пепельной пустоши даже камни горячие. А я боюсь ожогов."] },
  { id: "lira", kind: "villager", name: "Лира", role: "Садовница", x: 2970, y: 3740, style: "woman", flip: -1, seed: 4.2, icon: "#i-wind", marker: null, palette: { robe: "#704f78", robeLight: "#946da0", trim: "#e9c38b", hair: "#2e2433", skin: "#f1d5bc" }, lines: ["Древо Зари светит даже ночью. Говорят, оно шепчет тем, кто умеет слушать.", "Раньше я думала, что стихия — это про гром и огонь. А теперь вижу: это про то, когда что-то одно становится чем-то другим."] },
];

const STAGE_LABELS = {
  meet: "Пробуждение",
  collect: "Искры Зари",
  gate: "Врата Зари",
  done: "Новое утро",
};

/** Позиции подписей регионов на большой карте (чтобы не спорить со святилищами). */
const MAP_LABELS = {
  dawn: { x: 3440, y: 3540 },
  forest: { x: 5210, y: 1380 },
  frost: { x: 1280, y: 1360 },
  fire: { x: 5220, y: 4460 },
  storm: { x: 1280, y: 4410 },
  astral: { x: 3200, y: 520 },
};

/* ============================================================
   Настройки
   ============================================================ */

function loadSettings() {
  const def = { music: 0.55, sfx: 0.7, shake: true, muted: false, view: "fps" };
  try {
    const raw = JSON.parse(localStorage.getItem(SETTINGS_KEY) || "null");
    if (raw && typeof raw === "object") {
      if (Number.isFinite(raw.music)) def.music = clamp(raw.music, 0, 1);
      if (Number.isFinite(raw.sfx)) def.sfx = clamp(raw.sfx, 0, 1);
      def.shake = raw.shake !== false;
      def.muted = !!raw.muted;
      def.view = raw.view === "fps" ? "fps" : "2d";
    }
  } catch (e) { /* ignore */ }
  return def;
}

/* ============================================================
   Игра
   ============================================================ */

class Game {
  constructor() {
    this.canvas = $("game");
    this.ctx = this.canvas.getContext("2d", { alpha: false });
    this.el = {};
    for (const el of document.querySelectorAll("[id]")) this.el[el.id] = el;
    this.settings = loadSettings();
    this.audio = new AudioEngine();
    this.audio.setVolumes({ music: this.settings.muted ? 0 : this.settings.music, sfx: this.settings.muted ? 0 : this.settings.sfx });

    this.mode = "title";
    this.W = window.innerWidth; this.H = window.innerHeight; this.dpr = 1;
    this.visualTime = 0; this.lastTs = 0; this.lastTitleDraw = -1;
    this.gameTime = 0; this.saveCooldown = 9; this.discoverCooldown = 0; this.minimapCooldown = 0;
    this.cam = { x: WORLD.playerStart.x, y: WORLD.playerStart.y };
    this.camShake = 0; this.zoom = 1;

    this.keys = new Set();
    this.mouse = { sx: this.W * 0.62, sy: this.H * 0.42, down: false };
    this.joy = { active: false, id: null, x: 0, y: 0 };
    this.touchFiring = false;
    this.touchMode = window.matchMedia && window.matchMedia("(pointer: coarse)").matches;
    if (this.touchMode) document.body.classList.add("touch");
    this.fpsView = null;
    this._fpsLoading = false;
    this._fpsUnlockIntentional = false;
    this.viewMode = (this.settings.view === "fps" && !this.touchMode) ? "fps" : "2d";

    this.el.darkCanvas = document.createElement("canvas");
    this.darkCtx = this.el.darkCanvas.getContext("2d");
    this.titleCanvas = document.createElement("canvas");
    this.titleCtx = this.titleCanvas.getContext("2d");

    this.elementButtons = Array.from(document.querySelectorAll(".element-btn"));
    this.touchElementButtons = Array.from(document.querySelectorAll(".touch-element"));
    this.abilityButtons = Array.from(document.querySelectorAll(".ability-btn"));
    this.touchSkillButtons = Array.from(document.querySelectorAll("[data-touch-skill]"));
    this.cooldownEls = {};
    for (const el of document.querySelectorAll(".cooldown")) this.cooldownEls[el.dataset.cd] = el;

    this.terrain = null; this.renderer = null; this.worldReady = false; this.worldPromise = null;
    this.state = null; this.player = null;
    this.buildings = []; this.buildingLights = []; this.npcs = []; this.shrines = []; this.waystones = [];
    this.chests = []; this.lores = []; this.campfires = []; this.camps = []; this.pillars = []; this.gate = null;
    this.spawnTemplates = []; this.solidRects = []; this.solidCircles = []; this.usedSpots = []; this.treeBig = null;
    this.enemies = []; this.projectiles = []; this.pickups = []; this.effects = []; this.particles = [];
    this.telegraphs = []; this.ambient = []; this.ambientSpawn = 0;
    this.boss = null; this.focusedElite = null; this.lastCombatAt = -100; this.musicMode = null;
    this.nextEnemyId = 1; this.nextEffectId = 1;
    this.coachDismissed = false; this.currentRegion = null; this.prompt = null; this.promptKey = null;
    this.pendingVictory = null; this.pendingVictoryTimer = 0;
    this.activeLore = null; this.codexOrigin = "title"; this.confirmCb = null; this.confirmReturn = "title";
    this.dialogue = null; this.saveNoticeAt = 0; this.mapDirty = true;
    this.shake = 0; this.damageFlash = 0; this.screenFlash = 0; this.screenFlashColor = "#fff5dc";
    this.lastPromptAt = 0;
    this.mapHover = null;
    this.loadingTipIndex = 0; this.loadingTipTimer = null;

    this.savedSummary = this.getSaveSummary();
    this.frame = this.frame.bind(this);
    this.syncSettingsUI();
    this.bindEvents();
    this.resize();
    this.showTitle();
    this.el.titleScreen.classList.remove("hidden");
    requestAnimationFrame(this.frame);
    setTimeout(() => { if (!this.worldPromise) this.ensureWorld().catch((err) => console.error("Aetheria world init", err)); }, 80);
  }

  /* ---------- Мир и данные ---------- */

  async ensureWorld() {
    if (this.worldReady) return;
    if (!this.worldPromise) {
      this.worldPromise = new Promise((resolve) => {
        setTimeout(() => {
          try {
            this.initWorld();
          } catch (err) {
            console.error("Aetheria world init failed", err);
            this.worldError = err;
          }
          resolve();
        }, 24);
      });
    }
    await this.worldPromise;
  }

  initWorld() {
    if (this.worldReady) return;
    this.terrain = new Terrain(WORLD.seed);
    this.renderer = new WorldRenderer(this.terrain);
    this.setupWorldData();
    this.worldReady = true;
  }

  markUsed(x, y, r) { this.usedSpots.push({ x, y, r }); }

  isSpotFree(x, y, r) {
    for (const s of this.usedSpots) {
      if (Math.hypot(s.x - x, s.y - y) < s.r + r) return false;
    }
    return true;
  }

  findSpot(nearX, nearY, selfR, extra = 0) {
    const base = this.terrain.findLand(nearX, nearY);
    if (this.isSpotFree(base.x, base.y, selfR, extra)) return base;
    for (let i = 1; i < 30; i++) {
      const ang = i * 2.399963;
      const dist = 80 + i * 42;
      const p = this.terrain.findLand(clamp(nearX + Math.cos(ang) * dist, 130, WORLD_SIZE - 130), clamp(nearY + Math.sin(ang) * dist, 130, WORLD_SIZE - 130));
      if (this.isSpotFree(p.x, p.y, selfR, extra)) return p;
    }
    return base;
  }

  setupWorldData() {
    const t = this.terrain;
    // Постройки и их коллизии.
    this.buildings = BUILDINGS.map((b, i) => ({ ...b, y: b.baseY, seed: i + 1 }));
    for (const b of this.buildings) {
      this.solidRects.push({ x0: b.x - b.w / 2 - 5, y0: b.baseY - b.depth - 4, x1: b.x + b.w / 2 + 5, y1: b.baseY + 4 });
      this.markUsed(b.x, b.baseY - b.depth / 2, Math.max(b.w, b.depth) / 2 + 45);
      t.reserveRect(b.x, b.baseY - b.depth / 2, b.w + 30, b.depth + 24);
      this.buildingLights.push(
        { x: b.x + b.doorOffset + 28, y: b.baseY - 39, r: 78, color: "#ffd08a" },
        { x: b.x - b.w * 0.29, y: b.baseY - b.depth * 0.52 - 4, r: 68, color: "#ffd08a" },
        { x: b.x + b.w * 0.29, y: b.baseY - b.depth * 0.52 - 4, r: 68, color: "#ffd08a" }
      );
    }
    // Древо Зари.
    this.treeBig = { x: WORLD.plaza.x, y: WORLD.plaza.y - 12 };
    this.solidCircles.push({ x: this.treeBig.x, y: this.treeBig.y + 6, r: 30 });
    this.markUsed(this.treeBig.x, this.treeBig.y, 90);
    this.buildingLights.push({ x: this.treeBig.x, y: this.treeBig.y - 120, r: 280, color: "#ffdd94" });

    // Святилища.
    this.shrines = t.shrines.map((s) => ({ ...s, claimed: false, guardianDead: false, seed: hash2(hashString(s.id), 3, 1), guardianPos: null }));
    for (const s of this.shrines) {
      this.markUsed(s.x, s.y, 260);
      this.solidCircles.push({ x: s.x, y: s.y, r: 38 });
      const gp = t.findLand(s.x + 136, s.y + 102);
      s.guardianPos = { x: gp.x, y: gp.y };
      t.reserveCircle(s.x, s.y, 280);
    }

    // Обелиски.
    this.waystones = t.waystones.map((w) => ({ ...w, active: !!w.startActive, seed: hash2(hashString(w.id), 8, 3), lastUse: 0 }));
    for (const w of this.waystones) {
      this.markUsed(w.x, w.y, 92);
      this.solidCircles.push({ x: w.x, y: w.y, r: 18 });
      t.reserveCircle(w.x, w.y, 96);
    }

    // Врата.
    this.gate = { x: WORLD.arena.x, y: 760, active: false };
    this.markUsed(this.gate.x, this.gate.y, 330);
    this.markUsed(WORLD.arena.x, WORLD.arena.y, 520);
    this.solidCircles.push({ x: this.gate.x, y: this.gate.y - 40, r: 60 });
    // Колонны арены.
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * TAU + TAU / 16;
      if (Math.abs(Math.sin(a) - 1) < 0.2) continue;
      this.pillars.push({
        x: WORLD.arena.x + Math.cos(a) * 530,
        y: WORLD.arena.y + Math.sin(a) * 530,
        s: 0.75 + hash2(i, 4, 9) * 0.35,
        h: 80 + hash2(i, 8, 11) * 60,
        broken: i % 3 === 0,
      });
    }

    // NPC.
    this.npcs = NPC_DATA.map((n) => ({ ...n, lines: n.lines || null }));
    for (const n of this.npcs) {
      this.markUsed(n.x, n.y, 60);
      t.reserveCircle(n.x, n.y, 80);
    }

    // Лагеря и враги-мобы.
    this.spawnTemplates = [];
    this.camps = [];
    let mobIdx = 0;
    for (const spec of CAMP_SPOTS) {
      const camp = this.findSpot(spec.x, spec.y, 170);
      const campRegion = this.terrain.regionAt(camp.x, camp.y);
      const campData = { id: "camp-" + this.camps.length, x: camp.x, y: camp.y, region: campRegion, level: spec.level, seed: hash2(mobIdx + 7, 3, 5) };
      this.camps.push(campData);
      this.markUsed(camp.x, camp.y, 160);
      this.solidCircles.push({ x: camp.x, y: camp.y, r: 20 });
      t.reserveCircle(camp.x, camp.y, 165);
      this.campfires.push({ x: camp.x, y: camp.y, seed: campData.seed, region: campRegion });
      spec.types.forEach((type, i) => {
        const ang = i * 2.399963 + campData.seed * 5;
        const dist = 62 + (i % 2) * 22;
        const pos = t.findLand(camp.x + Math.cos(ang) * dist, camp.y + Math.sin(ang) * dist * 0.75);
        this.spawnTemplates.push({
          id: "mob-" + (mobIdx++), kind: "mob", type, x: pos.x, y: pos.y, level: spec.level,
          region: campRegion, campId: campData.id, name: (ENEMY_NAMES[type] && ENEMY_NAMES[type][campRegion]) || type,
        });
      });
    }

    // Стражи святилищ.
    for (const s of this.shrines) {
      this.spawnTemplates.push({
        id: "guardian-" + s.id, kind: "guardian", type: s.guardian, x: s.guardianPos.x, y: s.guardianPos.y,
        level: s.guardianLevel, region: s.region, shrineId: s.id, elite: true, name: s.guardianName,
      });
    }

    // Стеллы Летописи — до сундуков, у них приоритет.
    this.lores = LORE_SPOTS.map((l, i) => {
      const pos = this.findSpot(l.x, l.y, 72);
      this.markUsed(pos.x, pos.y, 64);
      t.reserveCircle(pos.x, pos.y, 70);
      this.solidCircles.push({ x: pos.x, y: pos.y, r: 20 });
      return { ...l, x: pos.x, y: pos.y, read: false, seed: i + 1 };
    });

    // Сундуки.
    this.chests = CHEST_SPOTS.map((spot, i) => {
      const pos = this.findSpot(spot[1], spot[2], 54);
      this.markUsed(pos.x, pos.y, 46);
      t.reserveCircle(pos.x, pos.y, 44);
      this.solidCircles.push({ x: pos.x, y: pos.y, r: 18 });
      return { id: "chest-" + i, x: pos.x, y: pos.y, region: spot[0], opened: false, seed: hash2(i, 9, 17) };
    });

    // Время и вспомогательные поля.
    this.currentRegion = null;
    this.prompt = null;
    this.promptKey = null;
    this.musicMode = null;
    this.usedSpots = [];
  }

  /* ---------- Записи героя и мира ---------- */

  basePlayer() {
    const p = {
      x: WORLD.playerStart.x, y: WORLD.playerStart.y, vx: 0, vy: 0, kbVx: 0, kbVy: 0, radius: 14,
      level: 1, xp: 0, xpNext: xpForLevel(1), element: "fire", facing: 1, aim: -Math.PI / 2,
      walkPhase: 0, moving: false, firing: false, hp: 100, maxHp: 100, mana: 100, maxMana: 100, manaRegen: 9,
      gold: 0, potions: 3, gifts: {}, shop: { heart: 0, mana: 0, seal: 0, boots: 0 }, resonance: 0,
      attackCd: 0, qCd: 0, eCd: 0, potionCd: 0, noManaCd: 0, castAnim: 0, iframes: 0, dashT: 0, dashVx: 0, dashVy: 0,
      ultT: 0, ultFired: false, pendingGifts: 0, dmgAll: 1, elementDmg: { fire: 1, frost: 1, storm: 1, wind: 1 },
      crit: 0.05, attackSpeed: 1, cdRate: 1, moveSpeed: 266, reactionMult: 1, areaMult: 1, lifesteal: 0,
    };
    return p;
  }

  makeInitialState() {
    const state = {
      shrines: {}, guardians: {}, waystones: { hub: true }, chests: {}, lore: {},
      bossDefeated: false, cycle: 1, questStage: "meet", lastWaystone: "hub",
      discovered: new Uint8Array(MAP_CELLS * MAP_CELLS),
      stats: { kills: 0, deaths: 0, playTime: 0, chests: 0, lore: 0, cycles: 0, bossKills: 0 },
    };
    this.state = state;
    this.player = this.basePlayer();
    this.gameTime = 0;
    this.player.hp = this.player.maxHp; this.player.mana = this.player.maxMana;
    this.recalcStats();
    this.player.hp = this.player.maxHp; this.player.mana = this.player.maxMana;
    this.revealAround(this.player.x, this.player.y, 650);
    this.currentRegion = this.terrain.regionAt(this.player.x, this.player.y);
  }

  recalcStats(preserve = true) {
    const p = this.player, g = p.gifts || {}, s = p.shop || {}, st = this.state;
    const oldHp = p.maxHp || 100, oldMana = p.maxMana || 100;
    p.maxHp = 100 + (g.vitality || 0) * 22 + (s.heart || 0) * 16 + (st.shrines.fire ? 18 : 0);
    p.maxMana = 100 + (g.mana || 0) * 21 + (s.mana || 0) * 16 + (st.shrines.frost ? 20 : 0);
    p.manaRegen = 9 + (g.mana || 0) * 1.2;
    p.dmgAll = 1 + (s.seal || 0) * 0.06 + (st.shrines.storm ? 0.08 : 0);
    p.elementDmg = {
      fire: 1 + (g.fire || 0) * 0.15, frost: 1 + (g.frost || 0) * 0.15,
      storm: 1 + (g.storm || 0) * 0.15, wind: 1 + (g.wind || 0) * 0.15,
    };
    p.crit = 0.05 + (g.crit || 0) * 0.06;
    p.attackSpeed = 1 + (g.haste || 0) * 0.1;
    p.cdRate = 1 + (g.cooldown || 0) * 0.1;
    p.moveSpeed = 266 * (1 + (g.move || 0) * 0.06 + (s.boots || 0) * 0.04 + (st.shrines.wind ? 0.08 : 0));
    p.reactionMult = 1 + (g.reaction || 0) * 0.18;
    p.areaMult = 1 + (g.area || 0) * 0.12;
    p.lifesteal = 0.025 * (g.siphon || 0);
    if (preserve) {
      p.hp = clamp(p.hp + (p.maxHp - oldHp), 1, p.maxHp);
      p.mana = clamp(p.mana + (p.maxMana - oldMana), 0, p.maxMana);
    } else {
      p.hp = p.maxHp; p.mana = p.maxMana;
    }
  }

  makeEnemy(tpl) {
    const t = ENEMY_TYPES[tpl.type];
    const lvl = tpl.level || 1;
    const elite = !!tpl.elite;
    const scaleLvl = 1 + 0.24 * (lvl - 1);
    const dmgLvl = 1 + 0.11 * (lvl - 1);
    const hp = t.hp * scaleLvl * (elite ? 4.4 : 1);
    const e = {
      uid: this.nextEnemyId++, tplId: tpl.id, kind: tpl.kind || "mob", type: tpl.type, name: tpl.name || tpl.type,
      region: tpl.region || "dawn", campId: tpl.campId || null, shrineId: tpl.shrineId || null,
      x: tpl.x, y: tpl.y, homeX: tpl.x, homeY: tpl.y, vx: 0, vy: 0, kbVx: 0, kbVy: 0, radius: t.radius * (elite ? 1.2 : 1),
      scale: t.scale * (elite ? 1.26 : 1), level: lvl, elite, isBoss: false, dead: false, aggro: false,
      speed: t.speed, wander: t.wander || 50,
      hp, maxHp: hp, dmg: t.dmg * dmgLvl * (elite ? 1.22 : 1), xp: Math.round(t.xp * (1 + 0.16 * (lvl - 1)) * (elite ? 4.5 : 1)),
      goldMin: t.goldMin * (elite ? 5 : 1), goldMax: t.goldMax * (elite ? 7 : 1), weak: t.weak, detect: elite ? 520 : t.detect,
      ai: t.ai, attackRange: t.attackRange * (elite ? 1.15 : 1), attackCd: t.attackCd * (elite ? 0.85 : 1),
      windup: t.windup, slamRadius: (t.slamRadius || 60) * (elite ? 1.3 : 1), keepRange: t.keepRange || 240,
      attackTimer: 0.45 + hash2(lvl, tpl.x | 0, 3) * 0.9, windupLeft: 0, windupKind: null, attackAngle: 0,
      attackTargetX: tpl.x, attackTargetY: tpl.y, attackCount: 0, dashT: 0, dashVx: 0, dashVy: 0, hitPlayerDash: false,
      wanderPhase: hash2(tpl.x | 0, tpl.y | 0, 11) * TAU, walkPhase: hash2(tpl.x | 0, tpl.y | 0, 5) * TAU,
      seed: hash2(tpl.x | 0, tpl.y | 0, 23), angle: 0, moveAngle: 0,
      aura: null, auraT: 0, stun: 0, slowT: 0, slowFactor: 1, burnT: 0, burnDps: 0, burnTick: 0,
      frostStacks: 0, reactionCd: 0, hitFlash: 0, canRespawn: tpl.kind === "mob", respawnAt: 0, summoned: false,
    };
    return e;
  }

  makeBoss(cycle) {
    const hp = Math.round(3000 * Math.pow(1.34, cycle - 1));
    const dmg = Math.round(15 * Math.pow(1.18, cycle - 1));
    return {
      uid: this.nextEnemyId++, tplId: "boss", kind: "boss", type: "boss", isBoss: true, name: "Пожиратель Зари",
      region: "astral", campId: null, shrineId: null, x: WORLD.arena.x, y: WORLD.arena.y - 30, homeX: WORLD.arena.x,
      homeY: WORLD.arena.y - 30, vx: 0, vy: 0, kbVx: 0, kbVy: 0, radius: 78, scale: 1, level: 6 + cycle,
      elite: false, dead: false, aggro: true, hp, maxHp: hp, dmg, xp: Math.round(420 * Math.pow(1.15, cycle - 1)),
      goldMin: 0, goldMax: 0, weak: null, detect: 99999, ai: "boss", attackRange: 300, windup: 0, windupLeft: 0,
      seed: 8.8, angle: 0, moveAngle: 0, walkPhase: 0, aura: null, auraT: 0, stun: 0, slowT: 0, slowFactor: 1,
      burnT: 0, burnDps: 0, burnTick: 0, frostStacks: 0, reactionCd: 0, hitFlash: 0, canRespawn: false, respawnAt: 0,
      summoned: false, phase: 1, phaseInvuln: 0, cycle, attackTimer: 2.5, meteorTimer: 1.3, summonTimer: 7.5,
      spiralTime: 0, spiralTick: 0, spiralAngle: 0, pattern: 0, contactCd: 0, hoverPhase: Math.random() * TAU,
      bossStartTime: this.gameTime, echo: false,
    };
  }

  /* ---------- Синхронизация состояния и мира ---------- */

  applyStateToWorld() {
    const st = this.state;
    document.body.classList.remove("boss-fight");
    if (!st.waystones) st.waystones = {};
    st.waystones.hub = true;
    for (const s of this.shrines) {
      s.claimed = !!st.shrines[s.id];
      s.guardianDead = !!st.guardians[s.id];
    }
    for (const w of this.waystones) w.active = !!st.waystones[w.id];
    for (const c of this.chests) c.opened = !!st.chests[c.id];
    for (const l of this.lores) l.read = !!st.lore[l.id];
    for (const n of this.npcs) n.marker = n.kind === "shop" ? "$" : (n.kind === "elder" && st.questStage === "meet" ? "!" : null);

    // Враги.
    this.enemies = [];
    for (const tpl of this.spawnTemplates) {
      if (tpl.kind === "guardian" && st.guardians[tpl.shrineId]) continue;
      this.enemies.push(this.makeEnemy(tpl));
    }
    this.projectiles = [];
    this.pickups = [];
    this.effects = [];
    this.particles = [];
    this.telegraphs = [];
    this.ambient = [];
    this.boss = null;
    this.focusedElite = null;
    this.pendingVictory = null;
    this.pendingVictoryTimer = 0;
    this.shake = 0; this.damageFlash = 0; this.screenFlash = 0;
    this.lastCombatAt = -100;
    this.prompt = null; this.promptKey = null;
    this.currentRegion = this.terrain.regionAt(this.player.x, this.player.y);
    this.revealAround(this.player.x, this.player.y, 420);
    this.updateQuestTracker();
    this.refreshElementUI();
    this.updateNpcMarkers();
    this.mapDirty = true;
    this.el.bossBar.classList.add("hidden");
    this.el.eliteBar.classList.add("hidden");
    this.setPrompt(null);
  }

  updateNpcMarkers() {
    if (!this.npcs.length) return;
    for (const n of this.npcs) {
      if (n.kind === "elder") n.marker = this.state.questStage === "meet" ? "!" : null;
      else if (n.kind === "shop") n.marker = "$";
      else n.marker = null;
    }
  }

  revealAround(x, y, radius) {
    if (!this.state) return false;
    const cells = this.state.discovered;
    const r = Math.ceil(radius / MAP_CELL);
    const cx = Math.floor(x / MAP_CELL), cy = Math.floor(y / MAP_CELL);
    let changed = false;
    for (let dy = -r; dy <= r; dy++) {
      for (let dx = -r; dx <= r; dx++) {
        const ix = cx + dx, iy = cy + dy;
        if (ix < 0 || iy < 0 || ix >= MAP_CELLS || iy >= MAP_CELLS) continue;
        if ((dx * dx + dy * dy) * MAP_CELL * MAP_CELL > radius * radius + MAP_CELL * MAP_CELL * 0.5) continue;
        const i = iy * MAP_CELLS + ix;
        if (!cells[i]) { cells[i] = 1; changed = true; }
      }
    }
    if (changed) this.mapDirty = true;
    return changed;
  }

  isDiscovered(x, y) {
    const ix = Math.floor(x / MAP_CELL), iy = Math.floor(y / MAP_CELL);
    if (ix < 0 || iy < 0 || ix >= MAP_CELLS || iy >= MAP_CELLS) return false;
    return !!this.state.discovered[iy * MAP_CELLS + ix];
  }

  getShardCount() {
    if (!this.state) return 0;
    let n = 0;
    for (const s of SHRINES) if (this.state.shrines[s.id]) n++;
    return n;
  }

  updateQuestTracker() {
    if (!this.state) return;
    const st = this.state, n = this.getShardCount();
    if (!this.el.shardRow.children.length) {
      for (const s of SHRINES) {
        const d = document.createElement("span");
        d.className = "shard-pip"; d.dataset.element = s.element; d.title = s.name;
        d.innerHTML = '<svg class="icon"><use href="' + ELEMENTS[s.element].icon + '"></use></svg>';
        this.el.shardRow.appendChild(d);
      }
    }
    for (const pip of this.el.shardRow.children) {
      pip.classList.toggle("claimed", !!st.shrines[pip.dataset.element]);
    }
    let kicker = "Главный путь", title = "Пробуждение", goal = "";
    if (st.questStage === "meet") goal = "Поговорите со старейшиной Аэлином в Листвене";
    else if (st.questStage === "collect") {
      title = "Искры Зари";
      goal = "Пробудите святилища: " + n + " / 4";
    } else if (st.questStage === "gate") {
      title = "Врата Зари";
      goal = "Идите к Вратам Зари на севере";
    } else {
      kicker = "Эхо Зари"; title = "Новое утро";
      goal = "Цикл " + (st.cycle || 1) + " ждёт у Врат Зари";
    }
    this.el.questKicker.textContent = kicker;
    this.el.questTitle.textContent = title;
    this.el.questGoal.textContent = goal;
    this.gate.active = n >= 4;
    this.updateNpcMarkers();
    this.mapDirty = true;
  }

  saveGame(silent = true) {
    if (!this.state || !this.player) return false;
    try {
      const p = this.player, st = this.state;
      let x = p.x, y = p.y;
      if (this.boss) { x = WORLD.arena.x; y = 1765; }
      const discovered = Array.from(st.discovered).join("");
      const payload = {
        v: SAVE_VERSION, at: Date.now(), time: this.gameTime,
        player: {
          x, y, level: p.level, xp: p.xp, hp: p.hp, mana: p.mana, gold: p.gold, potions: p.potions,
          element: p.element, resonance: p.resonance, pendingGifts: p.pendingGifts || 0,
          gifts: { ...p.gifts }, shop: { ...p.shop },
        },
        world: {
          shrines: { ...st.shrines }, guardians: { ...st.guardians }, waystones: { ...st.waystones },
          chests: { ...st.chests }, lore: { ...st.lore }, bossDefeated: !!st.bossDefeated, cycle: st.cycle || 1,
          questStage: st.questStage, lastWaystone: st.lastWaystone || "hub", discovered,
          stats: { ...st.stats },
        },
      };
      localStorage.setItem(SAVE_KEY, JSON.stringify(payload));
      if (!silent) this.toast("Сохранено", "Путь записан в звёздах", "Прогресс сохранён.", "gold");
      return true;
    } catch (err) {
      console.warn("Aetheria save failed", err);
      if (!silent) this.toast("Не удалось сохранить", "Хранилище недоступно", "Проверьте настройки браузера.", "warn");
      return false;
    }
  }

  loadSave() {
    try {
      const raw = JSON.parse(localStorage.getItem(SAVE_KEY) || "null");
      if (!raw || raw.v !== SAVE_VERSION || !raw.player || !raw.world) return null;
      const base = this.basePlayer();
      const sp = raw.player;
      const p = { ...base, ...sp, gifts: { ...(sp.gifts || {}) }, shop: { heart: 0, mana: 0, seal: 0, boots: 0, ...(sp.shop || {}) } };
      p.level = clamp(parseInt(sp.level, 10) || 1, 1, MAX_LEVEL);
      p.xp = Math.max(0, Number(sp.xp) || 0);
      p.xpNext = xpForLevel(p.level);
      p.gold = Math.max(0, Math.floor(Number(sp.gold) || 0));
      p.potions = clamp(Math.floor(Number(sp.potions) || 0), 0, 9);
      p.resonance = clamp(Number(sp.resonance) || 0, 0, 100);
      p.pendingGifts = clamp(Math.floor(Number(sp.pendingGifts) || 0), 0, 20);
      if (!ELEMENTS[p.element]) p.element = "fire";
      const sw = raw.world;
      const state = {
        shrines: { ...(sw.shrines || {}) }, guardians: { ...(sw.guardians || {}) }, waystones: { ...(sw.waystones || {}) },
        chests: { ...(sw.chests || {}) }, lore: { ...(sw.lore || {}) },
        bossDefeated: !!sw.bossDefeated, cycle: Math.max(1, parseInt(sw.cycle, 10) || 1),
        questStage: ["meet", "collect", "gate", "done"].includes(sw.questStage) ? sw.questStage : "meet",
        lastWaystone: sw.lastWaystone || "hub",
        discovered: new Uint8Array(MAP_CELLS * MAP_CELLS),
        stats: { kills: 0, deaths: 0, playTime: 0, chests: 0, lore: 0, cycles: 0, bossKills: 0, ...(sw.stats || {}) },
      };
      if (typeof sw.discovered === "string") {
        const lim = Math.min(sw.discovered.length, state.discovered.length);
        for (let i = 0; i < lim; i++) if (sw.discovered[i] === "1") state.discovered[i] = 1;
      }
      state.waystones.hub = true;
      this.state = state;
      this.player = p;
      this.gameTime = Math.max(0, Number(raw.time) || 0);
      this.recalcStats(true);
      p.hp = clamp(Number.isFinite(Number(sp.hp)) ? Number(sp.hp) : p.maxHp, 1, p.maxHp);
      p.mana = clamp(Number.isFinite(Number(sp.mana)) ? Number(sp.mana) : p.maxMana, 0, p.maxMana);
      // Безопасная точка появления.
      if (!this.terrain.isWalkable(p.x, p.y)) { p.x = WORLD.playerStart.x; p.y = WORLD.playerStart.y; }
      const da = Math.hypot(p.x - WORLD.arena.x, p.y - (WORLD.arena.y - 120));
      if (!state.bossDefeated && state.questStage === "gate" && da < 700) { p.x = WORLD.arena.x; p.y = 1775; }
      return { player: p, state };
    } catch (err) {
      console.warn("Aetheria load failed", err);
      return null;
    }
  }

  getSaveSummary() {
    try {
      const raw = JSON.parse(localStorage.getItem(SAVE_KEY) || "null");
      if (!raw || raw.v !== SAVE_VERSION || !raw.player || !raw.world) return null;
      const st = raw.world;
      let shards = 0;
      for (const s of SHRINES) if (st.shrines && st.shrines[s.id]) shards++;
      return {
        level: Number(raw.player.level) || 1, shards, stage: st.questStage || "meet",
        at: Number(raw.at) || 0, time: Number(raw.time) || 0, cycle: Number(st.cycle) || 1,
        bossDefeated: !!st.bossDefeated,
      };
    } catch (e) { return null; }
  }

  /* ============================================================
     Служебные методы смены режима
     ============================================================ */

  setMode(mode) {
    // 3D-режим: когда открывается оверлей — отпускаем мышь, при возврате в игру — захватываем.
    if (mode !== "playing" && this.fpsView && this.fpsView.enabled && document.pointerLockElement) {
      this._fpsUnlockIntentional = true;
      try { document.exitPointerLock(); } catch (e) { /* ignore */ }
      setTimeout(() => { this._fpsUnlockIntentional = false; }, 80);
    }
    this.mode = mode;
    const ducked = ["paused", "codex", "map", "dialogue", "shop", "levelup", "lore", "confirm", "dead", "victory", "intro"].includes(mode);
    try { this.audio.setPaused(ducked); } catch (e) { /* ignore */ }
    if (mode !== "playing" && mode !== "dialogue") this.clearInput();
    if (mode === "playing" && document.activeElement && typeof document.activeElement.blur === "function") document.activeElement.blur();
    document.body.classList.toggle("touch-play", mode === "playing");
    if (mode === "playing") this.el.game.classList.add("playing");
    else this.el.game.classList.remove("playing");
    if (mode === "playing" && this.fpsView && this.fpsView.enabled) {
      setTimeout(() => { if (this.fpsView && this.fpsView.enabled && this.mode === "playing") this.fpsView.requestLock(); }, 40);
    }
  }

  clearInput() {
    this.keys.clear();
    this.mouse.down = false;
    this.touchFiring = false;
    this.joy.active = false; this.joy.id = null; this.joy.x = 0; this.joy.y = 0;
    if (this.el.joyKnob) this.el.joyKnob.style.transform = "";
    if (this.el.touchAttack) this.el.touchAttack.classList.remove("pressed");
    if (this.player) this.player.firing = false;
  }

  showOverlay(id) { const el = this.el[id]; if (el) el.classList.remove("hidden"); }
  hideOverlay(id) { const el = this.el[id]; if (el) el.classList.add("hidden"); }

  hideAllOverlays() {
    for (const id of ["loadingScreen", "introScreen", "pauseScreen", "codexScreen", "mapScreen", "dialogueScreen", "shopScreen", "levelUpScreen", "loreScreen", "confirmScreen", "deathScreen", "victoryScreen"]) this.hideOverlay(id);
  }

  syncSettingsUI() {
    if (this.el.musicVolume) this.el.musicVolume.value = Math.round(this.settings.music * 100);
    if (this.el.sfxVolume) this.el.sfxVolume.value = Math.round(this.settings.sfx * 100);
    if (this.el.musicVolumeValue) this.el.musicVolumeValue.textContent = Math.round(this.settings.music * 100) + "%";
    if (this.el.sfxVolumeValue) this.el.sfxVolumeValue.textContent = Math.round(this.settings.sfx * 100) + "%";
    if (this.el.shakeToggle) this.el.shakeToggle.checked = !!this.settings.shake;
    if (this.el.soundIconUse) this.el.soundIconUse.setAttribute("href", this.settings.muted ? "#i-mute" : "#i-sound");
    if (this.el.btnSound) this.el.btnSound.classList.toggle("muted", !!this.settings.muted);
  }

  applySettings(save = true) {
    try {
      this.audio.setVolumes({ music: this.settings.muted ? 0 : this.settings.music, sfx: this.settings.muted ? 0 : this.settings.sfx });
    } catch (e) { /* ignore */ }
    this.syncSettingsUI();
    if (save) {
      try { localStorage.setItem(SETTINGS_KEY, JSON.stringify(this.settings)); } catch (e) { /* ignore */ }
    }
  }

  /* ============================================================
     Титульный экран, загрузка, старт
     ============================================================ */

  refreshTitle() {
    const s = this.getSaveSummary();
    this.savedSummary = s;
    const btnNew = this.el.btnNew, btnCont = this.el.btnContinue;
    const label = btnNew.querySelector("span");
    if (s) {
      btnCont.classList.remove("hidden");
      btnNew.classList.remove("btn-primary");
      btnNew.classList.add("btn-ghost");
      if (label) label.textContent = "Новая игра";
      this.el.saveInfo.classList.remove("hidden");
      this.el.saveInfo.innerHTML = "Сохранение: ур. <b>" + s.level + "</b> · <b>" + s.shards + " / 4</b> Искр · " + (STAGE_LABELS[s.stage] || "Путь") + (s.bossDefeated ? " · Эхо " + s.cycle : "");
    } else {
      btnCont.classList.add("hidden");
      btnNew.classList.add("btn-primary");
      btnNew.classList.remove("btn-ghost");
      if (label) label.textContent = "Начать путь";
      this.el.saveInfo.classList.add("hidden");
    }
  }

  showTitle() {
    document.body.classList.remove("boss-fight");
    if (this.fpsActive()) {
      this.fpsView.enabled = false;
      this.fpsView.releaseLock();
    }
    this.updateViewButtons();
    this.el.titleScreen.classList.remove("hidden");
    this.el.hud.classList.add("hidden");
    this.hideAllOverlays();
    if (this.el.game) this.el.game.classList.remove("playing");
    this.clearInput();
    this.setMode("title");
    this.refreshTitle();
    try { (this.savedSummary ? this.el.btnContinue : this.el.btnNew).focus({ preventScroll: true }); } catch (e) { /* ignore */ }
    try { this.audio.setMode("title"); } catch (e) { /* ignore */ }
  }

  showLoading(text) {
    this.el.loadingScreen.classList.remove("hidden");
    if (this.el.loadingText && text) this.el.loadingText.textContent = text;
    const tips = [
      "Совет: две разные стихии на одном враге рождают резонанс.",
      "Совет: Огонь + Ветер = Пламенный вихрь, а Мороз + Гроза = Сверхпроводимость.",
      "Совет: обелиски лечат и открывают быстрое перемещение с карты (Tab).",
      "Совет: у каждого стража святилища есть слабость. Присматривайтесь к цвету стихии.",
      "Совет: не забывайте выбирать звёздный дар после каждого нового уровня.",
      "Совет: «Заря» (R) заполняется резонансами. Берегите её для босса.",
    ];
    if (this.el.loadingTip) this.el.loadingTip.textContent = tips[Math.floor(Math.random() * tips.length)];
  }

  async startNewGame() {
    if (this.mode === "loading") return;
    this.hideAllOverlays();
    this.el.titleScreen.classList.add("hidden");
    this.el.hud.classList.add("hidden");
    this.setMode("loading");
    this.showLoading("Плетём мир из звёздного света…");
    this.audio.unlock().catch(() => {});
    await new Promise((resolve) => requestAnimationFrame(() => setTimeout(resolve, 30)));
    await this.ensureWorld();
    if (!this.worldReady) {
      this.el.loadingText.textContent = "Мир не выдержал нагрузки. Обновите страницу.";
      return;
    }
    this.makeInitialState();
    this.applyStateToWorld();
    this.gameTime = 0;
    this.cam.x = this.player.x; this.cam.y = this.player.y - 16;
    this.saveGame(true);
    this.hideOverlay("loadingScreen");
    this.setMode("intro");
    this.showOverlay("introScreen");
    try { this.el.btnIntroStart.focus({ preventScroll: true }); } catch (e) { /* ignore */ }
    this.el.hud.classList.add("hidden");
    try { this.audio.setMode("explore"); } catch (e) { /* ignore */ }
    this.audio.play("shrine", { vol: 0.35 });
  }

  enterWorldFromIntro() {
    if (this.mode !== "intro") return;
    this.hideOverlay("introScreen");
    this.el.hud.classList.remove("hidden");
    this.setMode("playing");
    this.autoEnableFps();
    this.audio.unlock().catch(() => {});
    try { this.audio.setMode("explore"); } catch (e) { /* ignore */ }
    this.snapCamera();
    const r = REGION_BY_ID[this.currentRegion] || REGIONS[0];
    this.showAreaBanner(r.tagline, r.name);
    this.showCoach("WASD — движение, мышь — прицел, ЛКМ — заклинания. Меняйте стихии клавишами <b>1–4</b>.");
    this.audio.play("ui");
    this.saveGame(true);
  }

  async continueGame() {
    if (this.mode === "loading") return;
    const loaded = this.loadSave();
    if (!loaded) { this.toast("Сохранение не найдено", "Начните новый путь", "", "warn"); return; }
    this.hideAllOverlays();
    this.el.titleScreen.classList.add("hidden");
    this.el.hud.classList.add("hidden");
    this.setMode("loading");
    this.showLoading("Возвращаемся на тропу…");
    this.audio.unlock().catch(() => {});
    await new Promise((resolve) => requestAnimationFrame(() => setTimeout(resolve, 30)));
    await this.ensureWorld();
    if (!this.worldReady) return;
    this.applyStateToWorld();
    this.hideOverlay("loadingScreen");
    this.el.hud.classList.remove("hidden");
    this.setMode("playing");
    this.autoEnableFps();
    try { this.audio.setMode("explore"); } catch (e) { /* ignore */ }
    this.snapCamera();
    this.showCoach("С возвращением, Странник. <b>Tab</b> — карта и обелиски, <b>F</b> — взаимодействие.");
    const r = REGION_BY_ID[this.currentRegion] || REGIONS[0];
    this.showAreaBanner("Путь продолжается", r.name);
    this.audio.play("ui");
  }

  askConfirm(title, text, okLabel, onOk, returnMode) {
    this.confirmCb = onOk;
    this.confirmReturn = returnMode || this.mode;
    this.el.confirmTitle.textContent = title;
    this.el.confirmText.textContent = text;
    this.el.btnConfirmOk.textContent = okLabel || "Да";
    this.el.confirmScreen.classList.remove("hidden");
    this.setMode("confirm");
    try { this.el.btnConfirmOk.focus({ preventScroll: true }); } catch (e) { /* ignore */ }
    this.audio.play("ui");
  }

  confirmAccept() {
    if (this.mode !== "confirm") return;
    const cb = this.confirmCb;
    this.confirmCb = null;
    this.hideOverlay("confirmScreen");
    this.setMode(this.confirmReturn || "title");
    this.audio.play("ui");
    if (cb) cb();
  }

  confirmCancel() {
    if (this.mode !== "confirm") return;
    this.confirmCb = null;
    this.hideOverlay("confirmScreen");
    this.setMode(this.confirmReturn || "title");
    if ((this.confirmReturn || "title") === "title") {
      try { (this.savedSummary ? this.el.btnContinue : this.el.btnNew).focus({ preventScroll: true }); } catch (e) { /* ignore */ }
    }
    this.audio.play("ui");
  }

  handleNewGameClick() {
    if (this.savedSummary) {
      this.askConfirm("Начать заново?", "Текущее сохранение будет перезаписано. Старый путь останется только в памяти звёзд.", "Начать заново", () => this.startNewGame(), "title");
    } else {
      this.startNewGame();
    }
  }

  handleContinueClick() {
    this.continueGame();
  }

  returnToTitle() {
    this.saveGame(true);
    if (this.fpsActive()) {
      this.fpsView.enabled = false;
      this.fpsView.releaseLock();
    }
    this.updateViewButtons();
    this.el.hud.classList.add("hidden");
    this.hideAllOverlays();
    this.el.titleScreen.classList.remove("hidden");
    this.savedSummary = this.getSaveSummary();
    this.refreshTitle();
    this.setMode("title");
    try { (this.savedSummary ? this.el.btnContinue : this.el.btnNew).focus({ preventScroll: true }); } catch (e) { /* ignore */ }
    try { this.audio.setMode("title"); } catch (e) { /* ignore */ }
    this.audio.play("ui");
  }

  /* ---------- Пауза, кодекс, карта, лавка, лор ---------- */

  openPause() {
    if (this.mode !== "playing") return;
    this.saveGame(true);
    this.setMode("paused");
    this.el.pauseSaveInfo.textContent = "Мир ждёт. Прогресс сохранён автоматически.";
    this.el.pauseStats.innerHTML = '<div class="pause-stat">Уровень<b>' + this.player.level + '</b></div>' +
      '<div class="pause-stat">Искры Зари<b>' + this.getShardCount() + ' / 4</b></div>' +
      '<div class="pause-stat">Побед<b>' + this.state.stats.kills + '</b></div>' +
      '<div class="pause-stat">Время в пути<b>' + formatTime(this.state.stats.playTime) + '</b></div>';
    this.showOverlay("pauseScreen");
    try { this.el.btnResume.focus({ preventScroll: true }); } catch (e) { /* ignore */ }
    this.audio.play("ui");
  }

  resumeFromPause() {
    if (this.mode !== "paused") return;
    this.hideOverlay("pauseScreen");
    this.setMode("playing");
    this.snapCamera();
    this.audio.play("ui");
  }

  pauseToCodex() {
    this.hideOverlay("pauseScreen");
    this.openCodex("paused");
  }

  pauseToMenu() {
    this.saveGame(true);
    this.hideOverlay("pauseScreen");
    this.returnToTitle();
  }

  openCodex(origin) {
    this.codexOrigin = origin || (this.mode === "paused" ? "paused" : "title");
    if (this.codexOrigin === "paused") this.hideOverlay("pauseScreen");
    this.showOverlay("codexScreen");
    this.setMode("codex");
    try { this.el.codexScreen.querySelector(".panel-close").focus({ preventScroll: true }); } catch (e) { /* ignore */ }
    this.audio.play("ui");
  }

  closeCodex() {
    if (this.mode !== "codex") return;
    this.hideOverlay("codexScreen");
    if (this.codexOrigin === "paused") {
      this.setMode("paused");
      this.showOverlay("pauseScreen");
      try { this.el.btnResume.focus({ preventScroll: true }); } catch (e) { /* ignore */ }
    } else {
      this.setMode("title");
      try { (this.savedSummary ? this.el.btnContinue : this.el.btnNew).focus({ preventScroll: true }); } catch (e) { /* ignore */ }
    }
    this.audio.play("ui");
  }

  openMap() {
    if (this.mode !== "playing") return;
    if (this.boss) { this.toast("Врата не терпят промедления", "Сначала одолейте Пожирателя", "", "warn"); return; }
    this.setMode("map");
    this.showOverlay("mapScreen");
    this.renderBigMap();
    this.renderWaystoneList();
    this.updateMapStats();
    try { this.el.btnMapClose.focus({ preventScroll: true }); } catch (e) { /* ignore */ }
    this.audio.play("ui");
  }

  closeMap() {
    if (this.mode !== "map") return;
    this.hideOverlay("mapScreen");
    this.setMode("playing");
    this.snapCamera();
    this.audio.play("ui");
  }

  updateMapStats() {
    const n = this.getShardCount();
    let ws = 0; for (const w of this.waystones) if (w.active) ws++;
    let lo = 0; for (const l of this.lores) if (l.read) lo++;
    this.el.mapShards.textContent = n + " / 4";
    this.el.mapWaystones.textContent = ws + " / 6";
    this.el.mapLore.textContent = lo + " / 6";
    const r = REGION_BY_ID[this.currentRegion] || REGIONS[0];
    this.el.mapRegionName.textContent = r.name;
    this.el.mapRegionDesc.textContent = r.tagline + ".";
    this.el.mapCoords.textContent = "Вы: " + r.name;
    this.el.mapRegionDesc.textContent = r.tagline;
  }

  renderWaystoneList() {
    const box = this.el.waystoneList;
    box.innerHTML = "";
    const here = this.currentRegion;
    for (const w of this.waystones) {
      const btn = document.createElement("button");
      btn.className = "waystone-btn" + (w.active ? " active" : "") + (w.active ? " can-travel" : "");
      btn.dataset.waystone = w.id;
      btn.disabled = !w.active;
      btn.innerHTML = '<span class="way-dot"></span><span>' + w.name + '</span><span class="way-region">' + (REGION_BY_ID[w.region] ? REGION_BY_ID[w.region].name : "") + '</span>';
      box.appendChild(btn);
    }
  }

  fastTravel(id) {
    if (this.mode !== "map" || this.boss) return;
    const w = this.waystones.find((x) => x.id === id);
    if (!w || !w.active) return;
    let tx = w.x + 12, ty = w.y + 48;
    if (!this.terrain.isWalkable(tx, ty) || this.hitsSolid(tx, ty)) {
      const p = this.terrain.findLand(w.x + 20, w.y + 60); tx = p.x; ty = p.y;
    }
    this.player.x = tx; this.player.y = ty; this.player.vx = 0; this.player.vy = 0;
    this.player.iframes = 1.2;
    this.state.lastWaystone = id;
    this.clearEnemyProjectiles();
    this.hideOverlay("mapScreen");
    this.setMode("playing");
    this.snapCamera();
    this.revealAround(tx, ty, 520);
    const r = REGION_BY_ID[w.region];
    this.showAreaBanner("Обелиск переносит", r ? r.name : "Аэтерра");
    this.audio.play("shrine", { vol: 0.55 });
    this.audio.play("dash", { vol: 0.5 });
    this.showCoach("Обелиск активирован. <b>Tab</b> — карта, <b>F</b> — отдохнуть у камня.");
    this.saveGame(true);
    this.updateExplorationNow();
  }

  openShop() {
    if (this.mode !== "playing") return;
    this.setMode("shop");
    this.showOverlay("shopScreen");
    this.renderShop();
    this.audio.play("ui");
  }

  closeShop() {
    if (this.mode !== "shop") return;
    this.hideOverlay("shopScreen");
    this.setMode("playing");
    this.snapCamera();
    this.audio.play("ui");
  }

  getShopCost(item) {
    if (item.kind === "potion") return item.base;
    const count = this.player.shop[item.kind] || 0;
    return Math.round(item.base * (1 + 0.55 * count));
  }

  renderShop() {
    const p = this.player;
    this.el.shopGold.textContent = p.gold;
    this.el.shopLevel.textContent = p.level;
    this.el.shopPotions.textContent = p.potions;
    this.el.shopList.innerHTML = "";
    for (const item of SHOP_ITEMS) {
      const cost = this.getShopCost(item);
      const count = item.kind === "potion" ? p.potions : (p.shop[item.kind] || 0);
      const maxed = count >= item.max;
      const canBuy = !maxed && p.gold >= cost;
      const el = document.createElement("div");
      el.className = "shop-item";
      el.innerHTML = '<div class="shop-item-head"><div class="shop-item-icon"><svg class="icon"><use href="' + item.icon + '"></use></svg></div>' +
        '<div><div class="shop-item-title">' + item.name + '</div><div class="shop-item-count">' + count + ' / ' + item.max + '</div></div></div>' +
        '<div class="shop-item-desc">' + item.desc + '</div>' +
        '<div class="shop-item-buy"><span class="shop-price"><svg class="icon"><use href="#i-coin"></use></svg>' + cost + '</span>' +
        '<button class="shop-buy-btn" data-buy="' + item.id + '"' + (canBuy ? "" : " disabled") + '>' + (maxed ? "Максимум" : "Купить") + '</button></div>';
      this.el.shopList.appendChild(el);
    }
  }

  buyShopItem(id) {
    if (this.mode !== "shop") return;
    const item = SHOP_ITEMS.find((i) => i.id === id);
    if (!item) return;
    const p = this.player;
    const cost = this.getShopCost(item);
    const count = item.kind === "potion" ? p.potions : (p.shop[item.kind] || 0);
    if (count >= item.max || p.gold < cost) { this.audio.play("ui"); return; }
    p.gold -= cost;
    if (item.kind === "potion") p.potions++;
    else {
      p.shop[item.kind] = (p.shop[item.kind] || 0) + 1;
      const oldHp = p.maxHp, oldMana = p.maxMana;
      this.recalcStats(false);
      if (item.kind === "heart") p.hp = Math.min(p.maxHp, p.hp + (p.maxHp - oldHp));
      if (item.kind === "mana") p.mana = Math.min(p.maxMana, p.mana + (p.maxMana - oldMana));
    }
    this.audio.play("coin");
    this.renderShop();
    this.updateHudNow();
    this.saveGame(true);
  }

  openLore(lore) {
    if (this.mode !== "playing") return;
    this.activeLore = lore;
    lore.read = true;
    this.state.lore[lore.id] = true;
    let lo = 0; for (const l of this.lores) if (l.read) lo++;
    this.el.loreTitle.textContent = lore.title;
    this.el.loreText.textContent = lore.text;
    this.el.loreCounter.textContent = "Летопись: " + lo + " / 6";
    this.setMode("lore");
    this.showOverlay("loreScreen");
    try { this.el.btnLoreClose.focus({ preventScroll: true }); } catch (e) { /* ignore */ }
    this.audio.play("pickup");
    this.updateHudNow();
    this.saveGame(true);
  }

  closeLore() {
    if (this.mode !== "lore") return;
    this.hideOverlay("loreScreen");
    this.activeLore = null;
    this.setMode("playing");
    this.audio.play("ui");
  }

  /* ---------- Диалоги ---------- */

  startDialogue(npc) {
    if (this.mode !== "playing" || !npc) return;
    const d = this.getDialogue(npc);
    this.dialogue = { npc, name: d.name, role: d.role, icon: d.icon, lines: d.lines, index: 0, chars: 0, typing: true, onDone: d.onDone || null, full: "" };
    this.el.dialogueName.textContent = d.name;
    this.el.dialogueRole.textContent = d.role;
    this.el.dialoguePortraitUse.setAttribute("href", d.icon || "#i-star");
    this.el.dialogueScreen.classList.remove("hidden");
    this.setMode("dialogue");
    this.showDialogueLine();
    try { this.el.btnDialogueContinue.focus({ preventScroll: true }); } catch (e) { /* ignore */ }
    this.audio.play("ui");
  }

  getDialogue(npc) {
    const st = this.state;
    if (npc.kind === "elder") {
      const n = this.getShardCount();
      if (st.questStage === "meet") {
        return {
          name: npc.name, role: npc.role, icon: npc.icon,
          lines: [
            "Ты пришёл... Свет упавшей звезды в твоих глазах. Значит, пророчество не солгало.",
            "Пожиратель Зари снова шевелится под Вратами на севере. Четыре Искры — его путы. Пока они не собраны, Врата не выдержат.",
            "Ступай в Шёпот-лес, к Хрустальным пикам, в Пепельную пустошь и на Грозовое плато. Зажги святилища. Но помни: стихии сильны лишь вместе.",
            "Сначала потренируйся: меняй стихии (1–4) и замечай, как они отвечают друг другу. Дорога сама приведёт тебя.",
          ],
          onDone: () => {
            if (this.state.questStage === "meet") {
              this.state.questStage = "collect";
              this.updateQuestTracker();
              this.showCoach("Соединяйте стихии на одном враге: <b>Огонь + Ветер</b> — Пламенный вихрь, <b>Мороз + Гроза</b> — Сверхпроводимость.");
              this.toast("Новый путь", "Искры Зари", "Пробудите четыре святилища в разных краях Аэтерры.", "gold");
              this.audio.play("levelup", { vol: 0.6 });
              this.saveGame(true);
            }
          },
        };
      }
      if (st.questStage === "collect") {
        if (n === 0) return { name: npc.name, role: npc.role, icon: npc.icon, lines: ["Искры ждут в четырёх краях Аэтерры. Не спеши — слушай землю, и она укажет путь.", "Обелиски помогут тебе: коснись камня, и он запомнит дорогу."] };
        return { name: npc.name, role: npc.role, icon: npc.icon, lines: ["Уже " + n + " из 4 Искр вернулись в мир. " + (n === 3 ? "Последняя ждёт своего Странника." : "Осталось ещё " + (4 - n) + "."), "Свет Искр чувствуется даже здесь. Пожиратель тоже его чувствует — не мешкай."] };
      }
      if (st.questStage === "gate") {
        return { name: npc.name, role: npc.role, icon: npc.icon, lines: ["Все четыре Искры горят. Я чувствую, как Врата Зари дышат на севере.", "Пожиратель не отдаст утро без боя. Береги «Зарю» — она накапливается в резонансах. И помни: у каждой его тени есть слабое место."] };
      }
      return { name: npc.name, role: npc.role, icon: npc.icon, lines: ["Слышишь? Птицы поют иначе. Мир снова умеет ждать рассвета.", "Ты не просто собрал стихии — ты научил их говорить друг с другом. Врата открыты и для «Эха Зари». Испытай себя, если захочешь."] };
    }
    if (npc.kind === "shop") {
      return { name: npc.name, role: npc.role, icon: npc.icon, lines: ["«В дороге всякое пригодится. Особенно то, что светится».", "Загляни в товары — и не забудь про зелья."] };
    }
    return { name: npc.name, role: npc.role, icon: npc.icon, lines: npc.lines || ["..."] };
  }

  showDialogueLine() {
    const d = this.dialogue; if (!d) return;
    d.full = d.lines[d.index] || "";
    d.chars = 0; d.typing = true;
    this.el.dialogueText.textContent = "";
  }

  updateDialogue(dt) {
    const d = this.dialogue; if (!d || !d.typing) return;
    d.chars = Math.min(d.full.length, d.chars + dt * 70);
    this.el.dialogueText.textContent = d.full.slice(0, Math.floor(d.chars));
    if (d.chars >= d.full.length) { d.typing = false; this.el.dialogueText.textContent = d.full; }
  }

  advanceDialogue() {
    const d = this.dialogue; if (!d) return;
    if (d.typing) {
      d.typing = false; d.chars = d.full.length;
      this.el.dialogueText.textContent = d.full;
      return;
    }
    if (d.index < d.lines.length - 1) { d.index++; this.showDialogueLine(); this.audio.play("ui", { vol: 0.6 }); return; }
    this.endDialogue();
  }

  endDialogue() {
    const d = this.dialogue; if (!d) return;
    this.dialogue = null;
    this.el.dialogueScreen.classList.add("hidden");
    this.setMode("playing");
    this.audio.play("ui");
    if (d.onDone) d.onDone();
    this.updateNpcMarkers();
  }

  /* ============================================================
     Отображаемые уведомления
     ============================================================ */

  toast(kicker, title, text = "", kind = "gold") {
    if (!this.el.toasts) return;
    const el = document.createElement("div");
    el.className = "toast kind-" + kind;
    el.innerHTML = '<div class="t-kicker"></div><div class="t-title"></div><div class="t-text"></div>';
    el.querySelector(".t-kicker").textContent = kicker;
    el.querySelector(".t-title").textContent = title;
    el.querySelector(".t-text").textContent = text;
    this.el.toasts.appendChild(el);
    while (this.el.toasts.children.length > 4) this.el.toasts.firstElementChild.remove();
    setTimeout(() => {
      if (!el.parentNode) return;
      el.classList.add("out");
      setTimeout(() => el.remove(), 380);
    }, 4600);
  }

  showCoach(html) {
    if (!this.el.coach || !this.el.coachText) return;
    if (this.coachDismissed) return;
    this.el.coachText.innerHTML = html;
    this.el.coach.classList.remove("hidden");
  }

  showAreaBanner(kicker, name) {
    const b = this.el.areaBanner;
    this.el.areaKicker.textContent = kicker || "";
    this.el.areaName.textContent = name || "";
    b.classList.remove("show");
    void b.offsetWidth;
    b.classList.add("show");
    clearTimeout(this._areaTimer);
    this._areaTimer = setTimeout(() => b.classList.remove("show"), 4300);
  }

  showComboBanner(text, color) {
    const el = this.el.comboBanner;
    this.el.comboName.textContent = text;
    el.style.color = color || "#fff5dd";
    el.classList.remove("show");
    void el.offsetWidth;
    el.classList.add("show");
  }

  floatText(x, y, text, color = "#fff5dd", size = 16, crit = false) {
    this.effects.push({ type: "text", id: this.nextEffectId++, x: x + (Math.random() - 0.5) * 16, y, vx: (Math.random() - 0.5) * 22, vy: -46 - Math.random() * 22, life: crit ? 1.0 : 0.78, maxLife: crit ? 1.0 : 0.78, text, color, size: crit ? size * 1.45 : size, crit });
  }

  setPrompt(p) {
    const key = p ? p.key : null;
    if (key === this.promptKey) { this.prompt = p; return; }
    this.prompt = p; this.promptKey = key;
    if (p) {
      this.el.promptText.textContent = p.label;
      this.el.prompt.classList.remove("hidden");
      if (this.el.touchInteract) this.el.touchInteract.classList.remove("hidden");
    } else {
      this.el.prompt.classList.add("hidden");
      if (this.el.touchInteract) this.el.touchInteract.classList.add("hidden");
    }
  }

  /* ============================================================
     Ввод
     ============================================================ */

  bindEvents() {
    window.addEventListener("resize", () => this.resize());
    window.addEventListener("keydown", (e) => this.onKeyDown(e));
    window.addEventListener("keyup", (e) => this.onKeyUp(e));
    window.addEventListener("blur", () => this.clearInput());
    window.addEventListener("beforeunload", () => { if (this.player && this.state) this.saveGame(true); });
    window.addEventListener("pagehide", () => { if (this.player && this.state) this.saveGame(true); });
    window.addEventListener("mouseup", () => { this.mouse.down = false; });
    document.addEventListener("visibilitychange", () => {
      if (document.hidden) {
        this.clearInput();
        if (this.mode === "playing") { this.saveGame(true); }
      } else {
        this.audio.unlock().catch(() => {});
      }
    });
    this.canvas.addEventListener("mousemove", (e) => {
      const r = this.canvas.getBoundingClientRect();
      this.mouse.sx = e.clientX - r.left; this.mouse.sy = e.clientY - r.top;
    });
    this.canvas.addEventListener("mousedown", (e) => {
      if (e.button !== 0) return;
      this.audio.unlock().catch(() => {});
      if (this.mode === "playing") {
        this.mouse.down = true;
        this.player && (this.player.firing = true);
      }
    });
    this.canvas.addEventListener("contextmenu", (e) => e.preventDefault());
    // Кнопки титула.
    this.click("btnContinue", () => this.handleContinueClick());
    this.click("btnNew", () => this.handleNewGameClick());
    this.click("btnTitleCodex", () => this.openCodex("title"));
    this.click("btnIntroStart", () => this.enterWorldFromIntro());
    this.click("btnResume", () => this.resumeFromPause());
    this.click("btnPauseCodex", () => this.pauseToCodex());
    this.click("btnPauseMenu", () => this.pauseToMenu());
    this.click("btnPause", () => this.openPause());
    this.click("btnView3d", () => this.toggleViewMode());
    this.click("btnSound", () => this.toggleMute());
    this.click("btnCoachClose", () => { this.coachDismissed = true; this.el.coach.classList.add("hidden"); });
    this.click("btnDialogueContinue", () => this.advanceDialogue());
    this.click("btnMapClose", () => this.closeMap());
    this.click("btnConfirmCancel", () => this.confirmCancel());
    this.click("btnConfirmOk", () => this.confirmAccept());
    this.click("btnRespawn", () => this.respawnPlayer());
    this.click("btnVictoryContinue", () => this.closeVictory(false));
    this.click("btnVictoryMenu", () => this.closeVictory(true));
    this.click("btnLoreClose", () => this.closeLore());
    this.el.btnMapClose && this.el.btnMapClose.addEventListener("click", (e) => { e.stopPropagation(); });
    // data-close.
    for (const el of document.querySelectorAll("[data-close]")) {
      el.addEventListener("click", () => this.onCloseButton(el.dataset.close));
    }
    // Слайдеры.
    if (this.el.musicVolume) this.el.musicVolume.addEventListener("input", (e) => {
      this.settings.music = clamp(Number(e.target.value) / 100, 0, 1); this.applySettings();
    });
    if (this.el.sfxVolume) this.el.sfxVolume.addEventListener("input", (e) => {
      this.settings.sfx = clamp(Number(e.target.value) / 100, 0, 1); this.applySettings();
    });
    if (this.el.shakeToggle) this.el.shakeToggle.addEventListener("change", (e) => {
      this.settings.shake = e.target.checked; this.applySettings();
    });
    // Стихии и способности.
    for (const btn of this.elementButtons) btn.addEventListener("click", () => this.selectElement(btn.dataset.element));
    for (const btn of this.touchElementButtons) btn.addEventListener("pointerdown", (e) => { e.preventDefault(); this.selectElement(btn.dataset.element); });
    for (const btn of this.abilityButtons) btn.addEventListener("click", () => this.useAbility(btn.dataset.skill));
    for (const btn of this.touchSkillButtons) btn.addEventListener("pointerdown", (e) => { e.preventDefault(); this.useAbility(btn.dataset.touchSkill); });
    // Gift list / shop / waystones.
    this.el.giftList.addEventListener("click", (e) => {
      const card = e.target.closest("[data-gift]");
      if (card) this.chooseGift(card.dataset.gift);
    });
    this.el.shopList.addEventListener("click", (e) => {
      const btn = e.target.closest("[data-buy]");
      if (btn) this.buyShopItem(btn.dataset.buy);
    });
    this.el.waystoneList.addEventListener("click", (e) => {
      const btn = e.target.closest("[data-waystone]");
      if (btn && !btn.disabled) this.fastTravel(btn.dataset.waystone);
    });
    this.el.bigMap.addEventListener("click", (e) => this.onMapClick(e));
    this.el.bigMap.addEventListener("mousemove", (e) => this.onMapHover(e));
    // Сенсорное управление.
    this.bindTouchControls();
    // Включение сенсорного режима первым касанием.
    window.addEventListener("pointerdown", (e) => {
      if (e.pointerType === "touch" && !this.touchMode) {
        this.touchMode = true; document.body.classList.add("touch");
        this.resize();
      }
    }, { passive: true });
    // Карта: клавиатурная навигация по обелискам? (кнопки уже фокусируемы)
  }

  click(id, fn) {
    const el = this.el[id];
    if (el) el.addEventListener("click", (e) => { e.preventDefault(); fn(); });
  }

  onCloseButton(kind) {
    if (kind === "pause") this.resumeFromPause();
    else if (kind === "codex") this.closeCodex();
    else if (kind === "map") this.closeMap();
    else if (kind === "shop") this.closeShop();
    else if (kind === "lore") this.closeLore();
  }

  toggleMute() {
    this.settings.muted = !this.settings.muted;
    this.applySettings();
    this.audio.unlock().catch(() => {});
    this.audio.play("ui");
    this.toast("Звук", this.settings.muted ? "Тишина" : "Музыка снова с нами", "", "gold");
  }

  resize() {
    const w = window.innerWidth, h = window.innerHeight;
    this.W = w; this.H = h;
    const dpr = Math.min(window.devicePixelRatio || 1, this.touchMode ? 1.5 : 2);
    this.dpr = dpr;
    this.canvas.width = Math.max(1, Math.round(w * dpr));
    this.canvas.height = Math.max(1, Math.round(h * dpr));
    this.el.darkCanvas.width = Math.max(1, w); this.el.darkCanvas.height = Math.max(1, h);
    // Титульная сцена — тяжёлая иллюстрация: рисуем её во внутреннем разрешении,
    // чтобы анимация оставалась плавной и на слабых устройствах.
    const area = Math.max(1, w * h);
    this.titleScale = clamp(Math.sqrt(800000 / area), 0.55, 1);
    this.titleCanvas.width = Math.max(1, Math.round(w * this.titleScale));
    this.titleCanvas.height = Math.max(1, Math.round(h * this.titleScale));
    let z = Math.min(w / 1450, h / 900);
    if (h > w) z = Math.min(w / 680, h / 1150);
    this.zoom = clamp(z, 0.62, 1.55);
    if (!this.mouse.sx && !this.mouse.sy) { this.mouse.sx = w * 0.62; this.mouse.sy = h * 0.42; }
    this.mapDirty = true;
    if (this.fpsView) this.fpsView.resize();
  }

  onKeyDown(e) {
    const code = e.code;
    const tag = (e.target && e.target.tagName) || "";
    if (tag === "INPUT" || tag === "TEXTAREA") {
      if (code === "Escape") e.target.blur();
      return;
    }
    if (["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].includes(code) && this.mode === "playing") e.preventDefault();
    if ((code === "Tab" || code === "Space") && ["playing", "map", "dialogue", "intro", "dead", "loading"].includes(this.mode)) e.preventDefault();
    if (code === "Enter" && ["dialogue", "intro", "dead"].includes(this.mode)) e.preventDefault();
    if (this.mode === "playing" && ["KeyW", "KeyA", "KeyS", "KeyD", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "ShiftLeft", "ShiftRight"].includes(code)) this.keys.add(code);

    if (this.mode === "playing") {
      if (code === "Tab" || code === "KeyM") { if (!e.repeat) this.openMap(); return; }
      if (code === "Escape") { if (!e.repeat) this.openPause(); return; }
      if (e.repeat) return;
      if (code === "Digit1" || code === "Numpad1") this.selectElement("fire");
      else if (code === "Digit2" || code === "Numpad2") this.selectElement("frost");
      else if (code === "Digit3" || code === "Numpad3") this.selectElement("storm");
      else if (code === "Digit4" || code === "Numpad4") this.selectElement("wind");
      else if (code === "KeyQ") this.useAbility("q");
      else if (code === "KeyE") this.useAbility("e");
      else if (code === "KeyR") this.useAbility("r");
      else if (code === "KeyH") this.useAbility("h");
      else if (code === "KeyF") this.handleInteract();
    } else if (this.mode === "map") {
      if (!e.repeat && (code === "Escape" || code === "Tab" || code === "KeyM")) this.closeMap();
    } else if (this.mode === "paused") {
      if (!e.repeat && code === "Escape") this.resumeFromPause();
    } else if (this.mode === "codex") {
      if (!e.repeat && (code === "Escape" || code === "KeyC")) this.closeCodex();
    } else if (this.mode === "dialogue") {
      if (!e.repeat && (code === "KeyF" || code === "Enter" || code === "Space")) this.advanceDialogue();
      else if (!e.repeat && code === "Escape") this.endDialogue();
    } else if (this.mode === "shop") {
      if (!e.repeat && code === "Escape") this.closeShop();
    } else if (this.mode === "levelup") {
      if (!e.repeat && ["Digit1", "Digit2", "Digit3", "Numpad1", "Numpad2", "Numpad3"].includes(code)) {
        const idx = Number(code.slice(-1)) - 1;
        if (this.levelUpChoices && this.levelUpChoices[idx]) this.chooseGift(this.levelUpChoices[idx].id);
      }
    } else if (this.mode === "lore") {
      if (!e.repeat && ["Escape", "Enter", "Space", "KeyF"].includes(code)) this.closeLore();
    } else if (this.mode === "confirm") {
      if (!e.repeat && code === "Escape") this.confirmCancel();
    } else if (this.mode === "intro") {
      if (!e.repeat && (code === "Enter" || code === "Space")) this.enterWorldFromIntro();
    } else if (this.mode === "dead") {
      if (!e.repeat && (code === "Enter" || code === "Space")) this.respawnPlayer();
    }
  }

  onKeyUp(e) {
    this.keys.delete(e.code);
  }

  bindTouchControls() {
    const joy = this.el.joystick, knob = this.el.joyKnob;
    if (joy) {
      const update = (e) => {
        const r = joy.getBoundingClientRect();
        const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
        let dx = e.clientX - cx, dy = e.clientY - cy;
        const max = r.width * 0.35;
        const len = Math.hypot(dx, dy);
        if (len > max) { dx = dx / len * max; dy = dy / len * max; }
        this.joy.x = dx / max; this.joy.y = dy / max;
        if (knob) knob.style.transform = "translate(" + dx.toFixed(1) + "px," + dy.toFixed(1) + "px)";
      };
      joy.addEventListener("pointerdown", (e) => {
        e.preventDefault();
        this.audio.unlock().catch(() => {});
        this.joy.active = true; this.joy.id = e.pointerId;
        try { joy.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
        update(e);
      });
      joy.addEventListener("pointermove", (e) => { if (this.joy.active && e.pointerId === this.joy.id) update(e); });
      const end = (e) => {
        if (e.pointerId !== this.joy.id) return;
        this.joy.active = false; this.joy.id = null; this.joy.x = 0; this.joy.y = 0;
        if (knob) knob.style.transform = "";
      };
      joy.addEventListener("pointerup", end);
      joy.addEventListener("pointercancel", end);
    }
    const attack = this.el.touchAttack;
    if (attack) {
      const down = (e) => {
        e.preventDefault(); this.audio.unlock().catch(() => {});
        this.touchFiring = true; this.mouse.down = true; attack.classList.add("pressed");
        try { attack.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
      };
      const up = () => { this.touchFiring = false; this.mouse.down = false; attack.classList.remove("pressed"); };
      attack.addEventListener("pointerdown", down);
      attack.addEventListener("pointerup", up);
      attack.addEventListener("pointercancel", up);
      attack.addEventListener("pointerleave", up);
    }
    if (this.el.touchInteract) this.el.touchInteract.addEventListener("pointerdown", (e) => { e.preventDefault(); this.handleInteract(); });
  }

  /* ============================================================
     Карта
     ============================================================ */

  drawMapFog(ctx, scale) {
    const cells = this.state.discovered;
    const small = this._fogSmall || (this._fogSmall = document.createElement("canvas"));
    small.width = MAP_CELLS; small.height = MAP_CELLS;
    const sctx = small.getContext("2d");
    const img = sctx.createImageData(MAP_CELLS, MAP_CELLS);
    const d = img.data;
    for (let i = 0; i < cells.length; i++) {
      const o = i * 4;
      if (cells[i]) { d[o] = 0; d[o + 1] = 0; d[o + 2] = 0; d[o + 3] = 0; }
      else { d[o] = 4; d[o + 1] = 7; d[o + 2] = 18; d[o + 3] = 216; }
    }
    sctx.putImageData(img, 0, 0);
    ctx.save();
    ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = "high";
    ctx.drawImage(small, 0, 0, scale, scale);
    ctx.restore();
  }

  renderBigMap() {
    if (!this.renderer) return;
    const canvas = this.el.bigMap, ctx = canvas.getContext("2d");
    const S = canvas.width;
    ctx.clearRect(0, 0, S, S);
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(this.renderer.mapCanvas, 0, 0, S, S);
    const k = S / WORLD_SIZE;
    // Стели Летописи.
    for (const l of this.lores) {
      if (!this.isDiscovered(l.x, l.y)) continue;
      const x = l.x * k, y = l.y * k;
      ctx.save();
      ctx.fillStyle = "rgba(143,230,255,0.85)"; ctx.strokeStyle = "rgba(4,7,17,0.9)"; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.roundRect(x - 4, y - 8, 8, 15, 2); ctx.fill(); ctx.stroke();
      ctx.restore();
    }
    // Туман.
    this.drawMapFog(ctx, S);
    // Подписи регионов.
    ctx.save();
    ctx.textAlign = "center"; ctx.textBaseline = "middle";
    ctx.font = '600 ' + (S * 0.025) + 'px "Palatino Linotype", Georgia, serif';
    for (const r of REGIONS) {
      const lp = MAP_LABELS[r.id] || r;
      const x = lp.x * k, y = lp.y * k;
      const w = ctx.measureText(r.name).width;
      const hh = S * 0.036;
      ctx.fillStyle = "rgba(4,8,19,0.6)";
      ctx.beginPath(); ctx.roundRect(x - w / 2 - 12, y - hh / 2, w + 24, hh, 9); ctx.fill();
      ctx.fillStyle = "rgba(255,240,208,0.92)";
      ctx.fillText(r.name, x, y + 1);
    }
    ctx.restore();
    // Обелиски.
    for (const w of this.waystones) {
      if (!w.active && !this.isDiscovered(w.x, w.y)) continue;
      const x = w.x * k, y = w.y * k;
      ctx.save();
      ctx.strokeStyle = "rgba(4,8,18,0.9)"; ctx.lineWidth = 4;
      ctx.fillStyle = w.active ? "#8fe6ff" : "#3d4a68";
      ctx.beginPath(); ctx.arc(x, y, w.active ? 11 : 8, 0, TAU); ctx.fill(); ctx.stroke();
      if (w.active) {
        ctx.strokeStyle = "rgba(143,230,255,0.55)"; ctx.lineWidth = 3;
        ctx.beginPath(); ctx.arc(x, y, 18, 0, TAU); ctx.stroke();
      }
      ctx.restore();
    }
    // Святилища.
    for (const s of this.shrines) {
      const x = s.x * k, y = s.y * k;
      const col = ELEMENTS[s.element].color;
      ctx.save();
      ctx.translate(x, y);
      if (s.claimed) { ctx.shadowColor = col; ctx.shadowBlur = 22; }
      ctx.fillStyle = s.claimed ? col : "rgba(15,20,40,0.92)";
      ctx.strokeStyle = s.claimed ? "rgba(5,9,20,0.9)" : col;
      ctx.lineWidth = 4;
      ctx.beginPath(); ctx.moveTo(0, -19); ctx.lineTo(16, 0); ctx.lineTo(0, 19); ctx.lineTo(-16, 0); ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.shadowBlur = 0;
      ctx.fillStyle = s.claimed ? "rgba(7,12,26,0.9)" : col;
      ctx.beginPath(); ctx.arc(0, 0, 5.5, 0, TAU); ctx.fill();
      ctx.restore();
      ctx.save();
      ctx.font = '700 ' + (S * 0.017) + 'px "Segoe UI", sans-serif'; ctx.textAlign = "center"; ctx.textBaseline = "top";
      ctx.lineWidth = 4; ctx.strokeStyle = "rgba(4,8,18,0.85)"; ctx.strokeText(ELEMENTS[s.element].name, x, y + 24);
      ctx.fillStyle = s.claimed ? "#f5efdf" : col; ctx.fillText(ELEMENTS[s.element].name, x, y + 24);
      ctx.restore();
    }
    // Врата.
    const gx = WORLD.arena.x * k, gy = WORLD.arena.y * k;
    ctx.save(); ctx.translate(gx, gy);
    const gc = this.getShardCount() >= 4 ? "#ffd88a" : "#ff7d88";
    if (this.getShardCount() >= 4) { ctx.shadowColor = gc; ctx.shadowBlur = 20; }
    ctx.font = '700 ' + (S * 0.035) + 'px "Palatino Linotype", Georgia, serif'; ctx.textAlign = "center"; ctx.textBaseline = "middle";
    ctx.fillStyle = gc; ctx.strokeStyle = "rgba(4,7,17,0.9)"; ctx.lineWidth = 5;
    ctx.strokeText("✦", 0, 0); ctx.fillText("✦", 0, 0);
    ctx.shadowBlur = 0; ctx.restore();
    ctx.save();
    ctx.font = '700 ' + (S * 0.018) + 'px "Segoe UI", sans-serif'; ctx.textAlign = "center"; ctx.textBaseline = "top";
    ctx.lineWidth = 4; ctx.strokeStyle = "rgba(4,8,18,0.85)"; ctx.strokeText("Логово Пожирателя", gx, gy + 28);
    ctx.fillStyle = "#ffe9c0"; ctx.fillText("Логово Пожирателя", gx, gy + 28);
    ctx.restore();
    // Деревня.
    const hx = WORLD.plaza.x * k, hy = WORLD.plaza.y * k;
    ctx.save(); ctx.fillStyle = "#fff1d0"; ctx.strokeStyle = "rgba(4,8,18,0.9)"; ctx.lineWidth = 4;
    ctx.beginPath(); ctx.arc(hx, hy, 10, 0, TAU); ctx.fill(); ctx.stroke();
    ctx.font = '700 ' + (S * 0.017) + 'px "Segoe UI", sans-serif'; ctx.textAlign = "center"; ctx.textBaseline = "top";
    ctx.lineWidth = 4; ctx.strokeStyle = "rgba(4,8,18,0.85)"; ctx.strokeText("Листвен", hx, hy + 16);
    ctx.fillStyle = "#fff1d0"; ctx.fillText("Листвен", hx, hy + 16); ctx.restore();
    // Игрок.
    const px = this.player.x * k, py = this.player.y * k;
    ctx.save(); ctx.translate(px, py); ctx.rotate(this.player.aim + Math.PI / 2);
    ctx.shadowColor = "#ffd98a"; ctx.shadowBlur = 18;
    ctx.fillStyle = "#ffe6a3"; ctx.strokeStyle = "#1a1206"; ctx.lineWidth = 4;
    ctx.beginPath(); ctx.moveTo(0, -19); ctx.lineTo(12, 12); ctx.lineTo(0, 6); ctx.lineTo(-12, 12); ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.restore();
    ctx.save(); ctx.strokeStyle = "rgba(255,230,160,0.6)"; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.arc(px, py, 26, 0, TAU); ctx.stroke(); ctx.restore();
  }

  onMapClick(e) {
    if (this.mode !== "map" || this.boss) return;
    const rect = this.el.bigMap.getBoundingClientRect();
    const px = (e.clientX - rect.left) / rect.width * this.el.bigMap.width;
    const py = (e.clientY - rect.top) / rect.height * this.el.bigMap.height;
    const k = this.el.bigMap.width / WORLD_SIZE;
    let best = null, bestD = 48;
    for (const w of this.waystones) {
      if (!w.active) continue;
      const d = Math.hypot(w.x * k - px, w.y * k - py);
      if (d < bestD) { bestD = d; best = w; }
    }
    if (best) this.fastTravel(best.id);
  }

  onMapHover(e) {
    if (this.mode !== "map" || !this.terrain) return;
    const rect = this.el.bigMap.getBoundingClientRect();
    const x = clamp((e.clientX - rect.left) / rect.width, 0, 1) * WORLD_SIZE;
    const y = clamp((e.clientY - rect.top) / rect.height, 0, 1) * WORLD_SIZE;
    const r = REGION_BY_ID[this.terrain.regionAt(x, y)];
    if (r) this.el.mapCoords.textContent = "Курсор: " + r.name;
  }

  /* ============================================================
     Лавка и звёздные дары
     ============================================================ */

  openLevelUp() {
    if (!this.player || this.player.pendingGifts <= 0) return;
    this.levelUpChoices = this.rollGifts();
    const kicker = this.el.levelUpScreen.querySelector(".panel-kicker");
    if (kicker) kicker.textContent = "Уровень " + this.player.level + " · новый дар";
    this.renderGifts();
    this.setMode("levelup");
    this.showOverlay("levelUpScreen");
    try { const c = this.el.giftList.querySelector(".gift-card"); if (c) c.focus({ preventScroll: true }); } catch (e) { /* ignore */ }
    this.audio.play("levelup");
  }

  rollGifts() {
    const pool = [];
    for (const g of GIFTS) {
      const have = this.player.gifts[g.id] || 0;
      if (have >= g.max) continue;
      pool.push({ ...g, weight: g.weight, have });
    }
    const picks = [];
    while (picks.length < 3 && pool.length) {
      let total = 0; for (const g of pool) total += g.weight;
      let r = Math.random() * total, chosen = pool[0];
      for (const g of pool) { r -= g.weight; if (r <= 0) { chosen = g; break; } }
      picks.push(chosen);
      pool.splice(pool.indexOf(chosen), 1);
    }
    return picks;
  }

  renderGifts() {
    const box = this.el.giftList;
    box.innerHTML = "";
    this.levelUpChoices.forEach((g, i) => {
      const rarity = GIFT_RARITY[g.rarity] || GIFT_RARITY.common;
      const card = document.createElement("button");
      card.className = "gift-card";
      card.style.setProperty("--rarity", rarity.color);
      card.dataset.gift = g.id;
      card.innerHTML = '<div class="gift-top"><div class="gift-icon"><svg class="icon"><use href="' + g.icon + '"></use></svg></div>' +
        '<span class="gift-rarity">' + rarity.label + '</span></div>' +
        '<div class="gift-name">' + g.name + '</div><div class="gift-desc">' + g.desc + '</div>' +
        '<div class="gift-card-foot"><span class="gift-key">' + (i + 1) + '</span><span class="gift-stack">' + (g.have ? "уже есть: " + g.have + " / " + g.max : "впервые") + '</span></div>';
      box.appendChild(card);
    });
  }

  chooseGift(id) {
    if (this.mode !== "levelup") return;
    const p = this.player;
    const g = GIFT_BY_ID[id];
    if (!g) return;
    if ((p.gifts[id] || 0) >= g.max) return;
    p.gifts[id] = (p.gifts[id] || 0) + 1;
    p.pendingGifts = Math.max(0, p.pendingGifts - 1);
    this.recalcStats(false);
    p.hp = Math.min(p.maxHp, p.hp + p.maxHp * 0.2);
    p.mana = Math.min(p.maxMana, p.mana + p.maxMana * 0.25);
    this.audio.play("pickup");
    this.updateHudNow();
    if (p.pendingGifts > 0) {
      this.levelUpChoices = this.rollGifts();
      this.renderGifts();
      return;
    }
    this.hideOverlay("levelUpScreen");
    this.setMode("playing");
    this.levelUpChoices = null;
    this.snapCamera();
    this.maybeFinishVictory();
    this.saveGame(true);
  }

  maybeLevelUp() {
    if (this.mode === "playing" && this.player && this.player.pendingGifts > 0) this.openLevelUp();
  }

  addXp(amount) {
    const p = this.player;
    if (!p || amount <= 0) return;
    if (p.level >= MAX_LEVEL) { p.xp = p.xpNext; return; }
    p.xp += amount;
    let levels = 0;
    while (p.level < MAX_LEVEL && p.xp >= p.xpNext) {
      p.xp -= p.xpNext; p.level++; p.xpNext = xpForLevel(p.level); p.pendingGifts = (p.pendingGifts || 0) + 1; levels++;
    }
    if (p.level >= MAX_LEVEL) { p.xp = p.xpNext; }
    if (levels > 0) {
      this.floatText(p.x, p.y - 70, "НОВЫЙ УРОВЕНЬ", "#ffe7a8", 20, true);
      this.audio.play("levelup");
      this.screenFlash = Math.max(this.screenFlash, 0.25); this.screenFlashColor = "#ffe6b0";
    }
  }

  /* ============================================================
     Взаимодействия
     ============================================================ */

  updateInteraction() {
    if (this.mode !== "playing" || !this.player) { this.setPrompt(null); return; }
    const p = this.player;
    const cands = [];
    const add = (d, key, label, action) => cands.push({ d, key, label, action });
    for (const n of this.npcs) {
      const d = Math.hypot(n.x - p.x, n.y - p.y);
      if (d > 104) continue;
      if (n.kind === "shop") add(d, "shop", "Лавка Мирры", () => this.openShop());
      else if (n.kind === "elder") add(d, "npc-" + n.id, "Поговорить с Аэлином", () => this.startDialogue(n));
      else add(d, "npc-" + n.id, "Поговорить с " + n.name, () => this.startDialogue(n));
    }
    for (const c of this.chests) {
      if (c.opened) continue;
      const d = Math.hypot(c.x - p.x, c.y - p.y);
      if (d < 86) add(d, "chest-" + c.id, "Открыть сундук", () => this.openChest(c));
    }
    for (const l of this.lores) {
      const d = Math.hypot(l.x - p.x, l.y - p.y);
      if (d < 86) add(d, "lore-" + l.id, l.read ? "Перечитать стелу" : "Прочесть стелу памяти", () => this.openLore(l));
    }
    for (const w of this.waystones) {
      const d = Math.hypot(w.x - p.x, w.y - p.y);
      if (d < 96) add(d, "way-" + w.id, w.active ? "Отдохнуть у обелиска" : "Пробудить обелиск", () => this.useWaystone(w));
    }
    for (const s of this.shrines) {
      const d = Math.hypot(s.x - p.x, s.y - p.y);
      if (d > 155) continue;
      if (!s.claimed) {
        const blocked = !this.state.guardians[s.id];
        add(d, "shrine-" + s.id, blocked ? "Одолейте стража святилища" : "Забрать Искру Зари", () => {
          if (!this.state.guardians[s.id]) { this.toast("Страж ещё жив", "Свет Искры закрыт", "Одолейте хранителя святилища.", "warn"); return; }
          this.claimShrine(s);
        });
      }
    }
    if (this.state.bossDefeated && !this.boss && this.state.questStage === "done") {
      const d = Math.hypot(WORLD.arena.x - p.x, WORLD.arena.y - p.y);
      if (d < 280) add(Math.max(0, d - 60), "echo", "Войти в «Эхо Зари» · цикл " + (this.state.cycle || 1), () => this.startBossFromEcho());
    }
    if (!cands.length) { this.setPrompt(null); return; }
    cands.sort((a, b) => a.d - b.d);
    const c = cands[0];
    this.setPrompt({ key: c.key, label: c.label, action: c.action });
  }

  handleInteract() {
    if (this.mode !== "playing") return;
    const now = performance.now();
    if (now - this.lastPromptAt < 140) return;
    this.lastPromptAt = now;
    if (this.prompt && this.prompt.action) this.prompt.action();
  }

  openChest(chest) {
    if (chest.opened) return;
    chest.opened = true;
    this.state.chests[chest.id] = true;
    this.state.stats.chests = (this.state.stats.chests || 0) + 1;
    const h1 = hashString(chest.id);
    const gold = 16 + Math.floor(hash2(1, 2, h1) * 26);
    const xp = 18 + Math.floor(hash2(3, 5, h1) * 24);
    this.player.gold += gold;
    this.addXp(xp);
    let gotPotion = false;
    if (this.player.potions < 9 && (h1 % 3 === 0 || hash2(7, 9, h1) > 0.62)) { this.player.potions++; gotPotion = true; }
    this.addRing(chest.x, chest.y - 12, 14, 80, "#ffd682", 0.55);
    this.burst(chest.x, chest.y - 24, 18, ["#ffe7a8", "#8fe6ff", "#ffd47d"], 150, 0.8, 3);
    this.floatText(chest.x, chest.y - 68, "+" + gold + " золота", "#ffe7a8", 16);
    this.audio.play("coin"); this.audio.play("pickup");
    this.toast("Сундук открыт", "+" + gold + " золота" + (gotPotion ? " · зелье" : ""), "Опыт: +" + xp + ".", "gold");
    this.updateHudNow();
    this.saveGame(true);
    this.maybeLevelUp();
    this.updateInteraction();
  }

  useWaystone(w) {
    const p = this.player;
    if (!w.active) {
      w.active = true;
      this.state.waystones[w.id] = true;
      p.hp = p.maxHp; p.mana = p.maxMana; p.potions = Math.max(p.potions, 3);
      this.state.lastWaystone = w.id;
      this.addRing(w.x, w.y - 20, 20, 140, "#8fe6ff", 0.7);
      this.burst(w.x, w.y - 60, 28, ["#8fe6ff", "#e6fdff", "#b79bff"], 170, 1.0, 3.5);
      this.screenFlash = Math.max(this.screenFlash, 0.35); this.screenFlashColor = "#bff3ff";
      this.audio.play("shrine", { vol: 0.8 });
      this.toast("Обелиск пробуждён", w.name, "Силы восстановлены. Быстрое перемещение открыто на карте (Tab).", "rare");
      this.revealAround(w.x, w.y, 500);
      this.updateMapStats();
    } else {
      p.hp = p.maxHp; p.mana = p.maxMana; p.potions = Math.max(p.potions, 3);
      this.state.lastWaystone = w.id;
      this.addRing(w.x, w.y - 18, 12, 110, "#8fe6ff", 0.5);
      this.burst(p.x, p.y - 20, 16, ["#8fe6ff", "#c8f7ff", "#ffffff"], 110, 0.8, 2.5);
      this.audio.play("heal", { vol: 0.8 });
      this.toast("Обелиск", "Силы восстановлены", "Здоровье, мана и зелья восполнены. Путь продолжается.", "heal");
      this.floatText(p.x, p.y - 70, "Силы восстановлены", "#9df3cf", 17);
    }
    this.updateHudNow();
    this.saveGame(true);
  }

  claimShrine(s) {
    const p = this.player;
    if (this.state.shrines[s.id]) return;
    if (!this.state.guardians[s.id]) return;
    this.state.shrines[s.id] = true;
    s.claimed = true;
    const el = ELEMENTS[s.element];
    const oldHp = p.maxHp, oldMana = p.maxMana;
    this.recalcStats(false);
    p.hp = Math.min(p.maxHp, p.hp + (p.maxHp - oldHp) + p.maxHp * 0.3);
    p.mana = Math.min(p.maxMana, p.mana + (p.maxMana - oldMana) + p.maxMana * 0.3);
    p.resonance = Math.min(100, p.resonance + 20);
    this.screenFlash = Math.max(this.screenFlash, 0.65); this.screenFlashColor = el.core;
    this.addRing(s.x, s.y, 50, 300, el.color, 1.0, 9);
    this.addRing(s.x, s.y, 20, 190, "#ffffff", 0.65, 5);
    this.burst(s.x, s.y - 100, 58, [el.color, el.core, "#ffffff", el.dark], 300, 1.5, 4);
    this.shake = Math.max(this.shake, 0.8);
    this.audio.play("shrine");
    this.audio.play("levelup", { vol: 0.75 });
    const n = this.getShardCount();
    this.floatText(s.x, s.y - 170, "ИСКРА ЗАРИ", el.color, 26, true);
    this.showAreaBanner("Святилище пробуждено", s.name);
    this.toast("Искра Зари", s.name, s.bonus.title + ": " + s.bonus.text, "rare");
    if (this.state.questStage === "meet") this.state.questStage = "collect";
    if (n >= 4) {
      this.state.questStage = "gate";
      this.gate.active = true;
      this.toast("Врата Зари открыты", "Все четыре Искры собраны", "Пожиратель ждёт на севере. Путь лежит через Грозовое плато и Шёпот-лес к Вратам.", "gold");
      this.showCoach("Все Искры собраны. Врата Зари ждут на севере. <b>R</b> — «Заря»: берегите её для Пожирателя.");
    } else if (this.state.questStage === "collect") {
      this.showCoach("Уже " + n + " из 4 Искр. Продолжайте путь: обелиски <b>Tab</b> помогут сократить дорогу.");
    }
    if (this.player.iframes < 1) this.player.iframes = 1;
    this.updateQuestTracker();
    this.updateHudNow();
    this.saveGame(true);
    this.updateInteraction();
    this.maybeLevelUp();
  }

  /* ============================================================
     Камера и разведка
     ============================================================ */

  snapCamera() {
    if (!this.player) return;
    this.cam.x = clamp(this.player.x, this.W / 2 / this.zoom, WORLD_SIZE - this.W / 2 / this.zoom);
    this.cam.y = clamp(this.player.y - 18, this.H / 2 / this.zoom, WORLD_SIZE - this.H / 2 / this.zoom);
  }

  updateCamera(dt) {
    if (!this.player) return;
    const p = this.player;
    const halfW = this.W / 2 / this.zoom, halfH = this.H / 2 / this.zoom;
    let tx, ty;
    if (this.boss && !this.boss.dead) {
      // Во время боя с боссом камера держит в кадре и героя, и Пожирателя.
      tx = p.x + (this.boss.x - p.x) * 0.44;
      ty = (p.y - 16) + ((this.boss.y - 150) - (p.y - 16)) * 0.56;
    } else {
      tx = p.x + Math.cos(p.aim || 0) * 36;
      ty = p.y - 16 + Math.sin(p.aim || 0) * 23;
    }
    if (halfW * 2 >= WORLD_SIZE) tx = WORLD_SIZE / 2; else tx = clamp(tx, halfW, WORLD_SIZE - halfW);
    if (halfH * 2 >= WORLD_SIZE) ty = WORLD_SIZE / 2; else ty = clamp(ty, halfH, WORLD_SIZE - halfH);
    const k = 1 - Math.exp(-dt * 6.2);
    this.cam.x += (tx - this.cam.x) * k;
    this.cam.y += (ty - this.cam.y) * k;
  }

  updateExplorationNow() {
    if (!this.state || !this.player) return;
    const r = this.terrain.regionAt(this.player.x, this.player.y);
    this.currentRegion = r;
    this.revealAround(this.player.x, this.player.y, 360);
    this.updateMapStats();
  }

  updateExploration(dt) {
    this.discoverCooldown -= dt;
    if (this.discoverCooldown > 0) return;
    this.discoverCooldown = 0.25;
    this.revealAround(this.player.x, this.player.y, 360);
    const r = this.terrain.regionAt(this.player.x, this.player.y);
    if (r !== this.currentRegion) {
      this.currentRegion = r;
      const reg = REGION_BY_ID[r];
      if (reg && !this.boss) this.showAreaBanner(reg.tagline, reg.name);
    }
  }

  updateMusicMode() {
    let m = "explore";
    if (this.boss) m = "boss";
    else {
      let combat = (this.gameTime - this.lastCombatAt) < 6;
      if (!combat) {
        for (const e of this.enemies) if (!e.dead && e.aggro && !e.isBoss && Math.hypot(e.x - this.player.x, e.y - this.player.y) < 760) { combat = true; break; }
      }
      if (combat) m = "combat";
    }
    if (m !== this.musicMode) {
      this.musicMode = m;
      try { this.audio.setMode(m); } catch (e) { /* ignore */ }
    }
  }

  /* ============================================================
     Способности героя
     ============================================================ */

  refreshElementUI() {
    if (!this.player) return;
    const el = this.player.element;
    const info = ELEMENTS[el] || ELEMENTS.fire;
    for (const b of this.elementButtons) {
      const on = b.dataset.element === el;
      if (on !== b.classList.contains("active")) b.classList.toggle("active", on);
    }
    for (const b of this.touchElementButtons) b.classList.toggle("active", b.dataset.element === el);
    if (this.el.qIconUse) this.el.qIconUse.setAttribute("href", info.icon);
    if (this.el.touchQIcon) this.el.touchQIcon.setAttribute("href", info.icon);
    const qBtn = this.abilityButtons.find((b) => b.dataset.skill === "q");
    if (qBtn) { qBtn.style.color = info.color; qBtn.style.borderColor = hexToRgba(info.color, 0.35); }
  }

  selectElement(el) {
    if (this.mode !== "playing" || !this.player || !ELEMENTS[el]) return;
    if (this.player.element === el) return;
    this.player.element = el;
    this.refreshElementUI();
    this.audio.play("ui", { vol: 0.55 });
    const btn = this.elementButtons.find((b) => b.dataset.element === el);
    if (btn) { btn.classList.remove("flash"); void btn.offsetWidth; btn.classList.add("flash"); }
  }

  useAbility(kind) {
    if (this.mode !== "playing" || !this.player) return;
    if (kind === "q") this.castQ();
    else if (kind === "e") this.startDash();
    else if (kind === "r") this.castUltimate();
    else if (kind === "h") this.usePotion();
  }

  /* ---------- 3D-режим от первого лица ---------- */

  fpsActive() {
    return !!(this.fpsView && this.fpsView.enabled);
  }

  updateViewButtons() {
    const on = this.fpsActive();
    document.body.classList.toggle("view-fps", on);
    const btn = this.el.btnView3d;
    if (btn) {
      btn.classList.toggle("active", on);
      const label = btn.querySelector("span");
      if (label) label.textContent = on ? "Изометрическая камера (2D)" : "3D от первого лица";
    }
    if (this.el.fpsCrosshair) this.el.fpsCrosshair.classList.toggle("hidden", !on);
    if (!on && this.el.fpsHint) this.el.fpsHint.classList.add("hidden");
  }

  async toggleViewMode() {
    if (this.touchMode) {
      this.toast("3D-режим", "На сенсорных экранах остаётся изометрическая камера — она удобнее для пальцев.", "", "warn");
      return;
    }
    const enable = !this.fpsActive();
    if (enable) {
      if (!this.fpsView) {
        if (!this._fpsPromise) {
          this._fpsPromise = (async () => {
            try {
              const mod = await import("./fps.js");
              if (!this.fpsView) {
                this.fpsView = new mod.FPSView(this);
                this.fpsView.resize();
              }
              return true;
            } catch (err) {
              console.error("Aetheria 3D init failed", err);
              this.toast("Ошибка 3D", "Браузер не смог создать WebGL-сцену.", "", "warn");
              return false;
            }
          })();
        }
        const ok = await this._fpsPromise;
        if (!ok || !this.fpsView) return;
        if (this.fpsActive()) return; // уже включили в параллельном вызове — не переключаем обратно
      }
      if (this.fpsActive()) return;
      this.fpsView.enabled = true;
      this.viewMode = "fps";
      this.settings.view = "fps";
      try { localStorage.setItem(SETTINGS_KEY, JSON.stringify(this.settings)); } catch (e) { /* ignore */ }
      this.updateViewButtons();
      this.resize();
      if (this.mode === "playing") {
        this.toast("3D-режим", "Вид от первого лица. Esc — пауза, клик — захват мыши.", "", "gold");
        this.fpsView.requestLock();
      }
    } else {
      this.fpsView.enabled = false;
      this.fpsView.releaseLock();
      this.viewMode = "2d";
      this.settings.view = "2d";
      try { localStorage.setItem(SETTINGS_KEY, JSON.stringify(this.settings)); } catch (e) { /* ignore */ }
      this.updateViewButtons();
      if (this.mode === "playing") this.toast("Камера", "Изометрический вид (2D).", "", "gold");
    }
  }

  autoEnableFps() {
    if (this.touchMode || this.viewMode !== "fps") return;
    if (this.fpsActive()) return;
    this.toggleViewMode();
  }

  getMoveVector() {
    let x = 0, y = 0;
    if (this.keys.has("KeyD") || this.keys.has("ArrowRight")) x += 1;
    if (this.keys.has("KeyA") || this.keys.has("ArrowLeft")) x -= 1;
    if (this.keys.has("KeyS") || this.keys.has("ArrowDown")) y += 1;
    if (this.keys.has("KeyW") || this.keys.has("ArrowUp")) y -= 1;
    if (this.joy.active) { x += this.joy.x; y += this.joy.y; }
    const len = Math.hypot(x, y);
    if (len > 1) { x /= len; y /= len; }
    return { x, y, len: Math.min(1, len) };
  }

  playerNoMana() {
    const p = this.player;
    if (p.noManaCd > 0) return;
    p.noManaCd = 0.75;
    this.floatText(p.x, p.y - 78, "Мало маны", "#8fe6ff", 14);
  }

  startDash() {
    const p = this.player;
    if (p.dashT > 0 || p.eCd > 0) return;
    if (p.mana < 12) { this.playerNoMana(); return; }
    const m = this.getMoveVector();
    let dx = m.x, dy = m.y;
    if (this.fpsActive()) {
      const yaw = this.fpsView.yaw;
      const fwx = -Math.sin(yaw), fwy = -Math.cos(yaw);
      const rx = Math.cos(yaw), ry = -Math.sin(yaw);
      dx = m.x * rx + (-m.y) * fwx;
      dy = m.x * ry + (-m.y) * fwy;
    }
    if (m.len < 0.15) { dx = Math.cos(p.aim); dy = Math.sin(p.aim); }
    const l = Math.hypot(dx, dy) || 1; dx /= l; dy /= l;
    p.mana -= 12;
    p.eCd = 1.65 / p.cdRate;
    p.dashT = 0.16; p.dashVx = dx * 900; p.dashVy = dy * 900;
    p.iframes = Math.max(p.iframes, 0.28);
    p.castAnim = 0;
    this.audio.play("dash");
    this.burst(p.x, p.y - 24, 14, ["#8fe6ff", "#e7fdff", "#5ec8e5"], 150, 0.45, 3);
    this.addRing(p.x, p.y, 12, 70, "#8fe6ff", 0.32, 3);
  }

  usePotion() {
    const p = this.player;
    if (p.potionCd > 0) return;
    if (p.potions <= 0) { this.floatText(p.x, p.y - 78, "Зелья кончились", "#ffb1b1", 14); return; }
    if (p.hp >= p.maxHp - 1) { this.floatText(p.x, p.y - 78, "Здоровье полно", "#9df3cf", 14); return; }
    p.potions--; p.potionCd = 0.8;
    const heal = Math.min(p.maxHp - p.hp, p.maxHp * 0.45);
    p.hp += heal;
    this.floatText(p.x, p.y - 76, "+" + Math.round(heal), "#9df3cf", 18, false);
    this.burst(p.x, p.y - 28, 16, ["#9df3cf", "#e5fff4", "#8fe6ff"], 120, 0.7, 3);
    this.audio.play("heal");
    this.updateHudNow();
  }

  fireBasic() {
    const p = this.player;
    if (p.attackCd > 0) return;
    const cost = 3.2;
    if (p.mana < cost) { this.playerNoMana(); p.attackCd = 0.18; return; }
    const cfg = SHOT_CONFIG[p.element];
    const el = ELEMENTS[p.element];
    p.mana -= cost;
    p.attackCd = 0.23 / p.attackSpeed;
    p.castAnim = 0.16;
    this.lastCombatAt = this.gameTime;
    const ang = p.aim + (Math.random() - 0.5) * 0.035;
    const sx = p.x + Math.cos(ang) * 22, sy = p.y - 30 + Math.sin(ang) * 18;
    const base = cfg.damage * (1 + 0.075 * (p.level - 1)) * p.dmgAll * p.elementDmg[p.element];
    const crit = Math.random() < p.crit;
    const dmg = base * (crit ? 1.75 : 1);
    this.projectiles.push({
      owner: "player", x: sx, y: sy, vx: Math.cos(ang) * cfg.speed, vy: Math.sin(ang) * cfg.speed,
      life: cfg.life, maxLife: cfg.life, radius: cfg.radius, element: p.element, damage: dmg, crit,
      pierceLeft: cfg.pierce, knock: cfg.knock, hit: [], age: 0,
    });
    this.audio.play("shoot", { element: p.element });
    this.burst(sx, sy, 4, [el.color, el.core], 75, 0.22, 2.2);
  }

  castQ() {
    const p = this.player;
    if (p.qCd > 0 || p.ultT > 0) return;
    const cost = 28;
    if (p.mana < cost) { this.playerNoMana(); return; }
    const el = p.element, ang = p.aim;
    const power = (1 + 0.075 * (p.level - 1)) * p.dmgAll * p.elementDmg[el];
    if (el === "fire") {
      p.mana -= cost; p.qCd = 5.2 / p.cdRate; p.castAnim = 0.3; this.lastCombatAt = this.gameTime;
      for (let i = -2; i <= 2; i++) {
        const a = ang + i * 0.135;
        const crit = Math.random() < p.crit;
        this.projectiles.push({
          owner: "player", x: p.x + Math.cos(a) * 20, y: p.y - 30 + Math.sin(a) * 16,
          vx: Math.cos(a) * 810, vy: Math.sin(a) * 810, life: 0.95, maxLife: 0.95, radius: 13,
          element: "fire", damage: 13 * 1.4 * power * (crit ? 1.75 : 1), crit, pierceLeft: 0, knock: 0, hit: [], age: 0, skill: true,
        });
      }
      this.addRing(p.x, p.y - 8, 20, 120, ELEMENTS.fire.color, 0.3, 4);
      this.burst(p.x + Math.cos(ang) * 30, p.y - 30 + Math.sin(ang) * 20, 18, ["#ff9650", "#ffe3b4", "#ff6d45"], 220, 0.45, 3);
      this.audio.play("shoot", { element: "fire", vol: 1.15 });
    } else if (el === "frost") {
      const radius = 160 * p.areaMult;
      const victims = this.enemiesInRadius(p.x, p.y - 18, radius, 0.35);
      if (!victims.length) { this.floatText(p.x, p.y - 78, "Нет целей рядом", "#8fe2ff", 14); return; }
      p.mana -= cost; p.qCd = 5.2 / p.cdRate; p.castAnim = 0.3; this.lastCombatAt = this.gameTime;
      this.addRing(p.x, p.y - 8, 50, radius * 1.32, ELEMENTS.frost.color, 0.55, 7);
      this.addRing(p.x, p.y - 8, 28, radius, "#eafcff", 0.48, 4);
      this.burst(p.x, p.y - 26, 34, ["#8fe2ff", "#eafcff", "#4ca3d0"], 260, 0.8, 3.5);
      for (const e of victims) {
        const crit = Math.random() < p.crit;
        if (!e.dead) {
          this.damageEnemy(e, 26 * power * (crit ? 1.75 : 1), "frost", { crit, source: "q" });
          if (!e.dead) { e.stun = Math.max(e.stun, e.isBoss ? 0.3 : 1.05); this.frostNova(e); }
        }
      }
      this.audio.play("explosion", { vol: 0.55 });
    } else if (el === "storm") {
      const radius = 400 * p.areaMult;
      const targets = this.enemies
        .filter((e) => !e.dead)
        .map((e) => ({ e, d: Math.hypot(e.x - p.x, e.y - p.y) }))
        .filter((o) => o.d < radius)
        .sort((a, b) => a.d - b.d)
        .slice(0, 4);
      if (!targets.length) { this.floatText(p.x, p.y - 78, "Нет целей для грозы", "#c7a2ff", 14); return; }
      p.mana -= cost; p.qCd = 5.2 / p.cdRate; p.castAnim = 0.3; this.lastCombatAt = this.gameTime;
      this.audio.play("shoot", { element: "storm", vol: 1.15 });
      let prev = { x: p.x, y: p.y - 40 };
      targets.forEach((t, i) => {
        const ch = this.enemyCenter(t.e);
        const pts = this.jaggedLine(prev.x, prev.y, ch.x, ch.y);
        this.effects.push({ type: "lightning", id: this.nextEffectId++, points: pts, life: 0.3, maxLife: 0.3, color: "#c7a2ff", width: 4 });
        prev = { x: ch.x, y: ch.y };
        const crit = Math.random() < p.crit;
        this.damageEnemy(t.e, (27 - i * 2.5) * power * (crit ? 1.75 : 1), "storm", { crit, source: "q" });
        if (!t.e.dead) t.e.stun = Math.max(t.e.stun, t.e.isBoss ? 0.18 : 0.25);
      });
      this.screenFlash = Math.max(this.screenFlash, 0.12); this.screenFlashColor = "#e2ccff";
      this.burst(p.x, p.y - 34, 18, ["#c7a2ff", "#f5edff", "#8f78ff"], 220, 0.5, 3);
    } else {
      const range = 285 * p.areaMult;
      const half = 0.72;
      const victims = this.enemies.filter((e) => {
        if (e.dead) return false;
        const c = this.enemyCenter(e);
        const dx = c.x - p.x, dy = c.y - (p.y - 20), d = Math.hypot(dx, dy);
        if (d > range + 30) return false;
        let diff = Math.atan2(dy, dx) - ang;
        while (diff > Math.PI) diff -= TAU; while (diff < -Math.PI) diff += TAU;
        return Math.abs(diff) < half;
      });
      p.mana -= cost; p.qCd = 5.2 / p.cdRate; p.castAnim = 0.3; this.lastCombatAt = this.gameTime;
      this.audio.play("shoot", { element: "wind", vol: 1.15 });
      this.audio.play("dash", { vol: 0.5 });
      this.addRing(p.x + Math.cos(ang) * 40, p.y + Math.sin(ang) * 40, 20, range * 0.85, ELEMENTS.wind.color, 0.32, 4);
      this.burst(p.x + Math.cos(ang) * 60, p.y - 24 + Math.sin(ang) * 60, 26, ["#9df3cf", "#effff8", "#58b99d"], 300, 0.55, 3.4);
      for (const e of victims) {
        const crit = Math.random() < p.crit;
        this.damageEnemy(e, 23 * power * (crit ? 1.75 : 1), "wind", { crit, source: "q" });
        if (!e.dead) this.knockEnemy(e, Math.cos(ang), Math.sin(ang), 300);
      }
    }
    this.lastCombatAt = this.gameTime;
  }

  frostNova(e) {
    const c = this.enemyCenter(e);
    this.addRing(c.x, e.y, 8, 52, "#bff4ff", 0.35, 3);
    this.burst(c.x, c.y, 6, ["#bff4ff", "#ffffff"], 110, 0.35, 2);
  }

  castUltimate() {
    const p = this.player;
    if (p.ultT > 0) return;
    if (p.resonance < 100) {
      if (p.noManaCd <= 0) { p.noManaCd = 0.7; this.floatText(p.x, p.y - 80, "Резонанс не полон", "#ffe7a8", 14); }
      return;
    }
    p.resonance = 0;
    p.ultT = 1.35; p.ultFired = false; p.castAnim = 0.6;
    p.iframes = Math.max(p.iframes, 1.7);
    this.addRing(p.x, p.y - 8, 30, 300, "#ffe6a0", 0.65, 8);
    this.addRing(p.x, p.y - 8, 160, 120, "#fff4d6", 0.45, 5);
    this.burst(p.x, p.y - 28, 30, ["#ffe6a0", "#b79bff", "#8fe6ff", "#fff"], 260, 1.0, 3.5);
    this.screenFlash = Math.max(this.screenFlash, 0.22); this.screenFlashColor = "#ffe9b8";
    this.audio.play("shrine", { vol: 0.55 });
    this.audio.play("reaction", { element: p.element });
    this.floatText(p.x, p.y - 96, "ЗАРЯ", "#ffe7a8", 28, true);
  }

  detonateUltimate() {
    const p = this.player;
    if (!p) return;
    const el = p.element, info = ELEMENTS[el];
    const radius = 450 * p.areaMult;
    const power = (1 + 0.07 * (p.level - 1)) * p.dmgAll;
    const victims = this.enemiesInRadius(p.x, p.y - 20, radius, 0.2);
    const base = (105 + p.level * 10) * power;
    this.addRing(p.x, p.y - 10, 60, radius * 1.35, "#fff1c9", 1.1, 14);
    this.addRing(p.x, p.y - 10, 40, radius, info.color, 0.85, 10);
    this.addRing(p.x, p.y - 10, 80, radius * 0.7, "#b79bff", 0.7, 7);
    for (let i = 0; i < 7; i++) {
      const a = Math.random() * TAU, d = 90 + Math.random() * (radius * 0.75);
      const bx = p.x + Math.cos(a) * d, by = p.y - 10 + Math.sin(a) * d * 0.75;
      this.effects.push({ type: "beam", id: this.nextEffectId++, x: bx, y: by, life: 0.75, maxLife: 0.75, color: i % 2 ? "#ffe6a0" : info.color, width: 34 + Math.random() * 22 });
      this.burst(bx, by, 12, [info.color, "#ffffff", "#ffe6a0"], 300, 0.8, 3.5);
    }
    this.burst(p.x, p.y - 30, 90, ["#ffe6a0", "#fff", "#b79bff", "#8fe6ff"], 520, 1.35, 4.5);
    this.screenFlash = Math.max(this.screenFlash, 0.82); this.screenFlashColor = "#fff2cf";
    this.shake = Math.max(this.shake, 1.35);
    this.audio.play("explosion"); this.audio.play("reaction", { element: el }); this.audio.play("victory", { vol: 0.5 });
    for (const e of victims) {
      if (e.dead) continue;
      this.damageEnemy(e, base, el, { source: "ult" });
      if (!e.dead) e.stun = Math.max(e.stun, e.isBoss ? 0.55 : 1.6);
    }
    p.hp = Math.min(p.maxHp, p.hp + p.maxHp * 0.22);
    p.mana = Math.min(p.maxMana, p.mana + 30);
    this.burst(p.x, p.y - 30, 24, ["#9df3cf", "#ffffff"], 180, 0.9, 3);
    this.updateHudNow();
  }

  /* ============================================================
     Коллизии и перемещение
     ============================================================ */

  hitsSolid(x, y, pad = 14) {
    for (const c of this.solidCircles) {
      const dx = x - c.x, dy = y - c.y;
      if (dx * dx + dy * dy < (c.r + pad) * (c.r + pad)) return true;
    }
    for (const r of this.solidRects) {
      if (x + pad > r.x0 && x - pad < r.x1 && y + pad > r.y0 && y - pad < r.y1) return true;
    }
    return false;
  }

  canStand(x, y) {
    const p = this.player, r = p.radius * 0.7;
    if (x < 80 || y < 80 || x > WORLD_SIZE - 80 || y > WORLD_SIZE - 80) return false;
    if (!this.terrain.isWalkable(x, y)) return false;
    if (!this.terrain.isWalkable(x + r, y) || !this.terrain.isWalkable(x - r, y) || !this.terrain.isWalkable(x, y + r) || !this.terrain.isWalkable(x, y - r)) return false;
    return !this.hitsSolid(x, y, p.radius);
  }

  tryMovePlayer(dx, dy) {
    const p = this.player;
    if (dx) {
      const nx = p.x + dx;
      if (this.canStand(nx, p.y)) p.x = nx;
      else p.vx = 0;
    }
    if (dy) {
      const ny = p.y + dy;
      if (this.canStand(p.x, ny)) p.y = ny;
      else p.vy = 0;
    }
  }

  constrainPlayer() {
    const p = this.player;
    if (this.boss && !this.boss.dead) {
      const cx = WORLD.arena.x, cy = WORLD.arena.y;
      const dx = p.x - cx, dy = p.y - cy, d = Math.hypot(dx, dy);
      const maxR = 552;
      if (d > maxR) { p.x = cx + (dx / d) * maxR; p.y = cy + (dy / d) * maxR; }
    }
  }

  tryMoveEnemy(e, dx, dy) {
    if (!Number.isFinite(dx) || !Number.isFinite(dy)) return;
    if (e.type === "wisp") {
      e.x = clamp(e.x + dx, 100, WORLD_SIZE - 100);
      e.y = clamp(e.y + dy, 100, WORLD_SIZE - 100);
      return;
    }
    const nx = e.x + dx, ny = e.y + dy;
    if (this.terrain.isWalkable(nx, e.y)) e.x = nx;
    if (this.terrain.isWalkable(e.x, ny)) e.y = ny;
  }

  knockEnemy(e, dirx, diry, force) {
    if (!e || e.dead) return;
    const l = Math.hypot(dirx, diry) || 1;
    let f = force;
    if (e.isBoss) f *= 0.12; else if (e.elite) f *= 0.45;
    e.kbVx += (dirx / l) * f * 4.2;
    e.kbVy += (diry / l) * f * 4.2;
  }

  enemyCenter(e) {
    if (e.isBoss) return { x: e.x, y: e.y - 140 };
    const t = ENEMY_TYPES[e.type] || ENEMY_TYPES.slime;
    return { x: e.x, y: e.y - (t.centerUp || 22) * (e.scale || 1) };
  }

  enemyHitRadius(e) {
    if (e.isBoss) return 96;
    const t = ENEMY_TYPES[e.type] || ENEMY_TYPES.slime;
    return (t.hitR || e.radius) * (e.scale || 1) * 0.92;
  }

  enemiesInRadius(x, y, radius, leniency = 0.25) {
    const out = [];
    for (const e of this.enemies) {
      if (e.dead) continue;
      const c = this.enemyCenter(e);
      if (Math.hypot(c.x - x, c.y - y) <= radius + this.enemyHitRadius(e) * leniency * 2) out.push(e);
    }
    return out;
  }

  nearestEnemy(x, y, maxDist = 99999) {
    let best = null, bestD = maxDist;
    for (const e of this.enemies) {
      if (e.dead) continue;
      const c = this.enemyCenter(e);
      const d = Math.hypot(c.x - x, c.y - y);
      if (d < bestD) { bestD = d; best = e; }
    }
    return best;
  }

  clearEnemyProjectiles() {
    this.projectiles = this.projectiles.filter((p) => p.owner !== "enemy");
  }

  /* ============================================================
     Урон, стихии и резонансы
     ============================================================ */

  addResonance(amount) {
    const p = this.player;
    if (!p) return;
    const before = p.resonance;
    p.resonance = clamp(p.resonance + amount, 0, 100);
    if (before < 100 && p.resonance >= 100) {
      this.toast("Резонанс полон", "Заря готова!", "Нажмите R, чтобы обрушить силу всех стихий.", "rare");
      this.audio.play("levelup", { vol: 0.4 });
      this.showCoach("<b>Заря</b> готова! Нажмите <b>R</b>, чтобы выпустить её. Она заполняется за резонансы.");
    }
  }

  applyElementEffect(e, element, amount, opts = {}) {
    if (!e || e.dead) return;
    if (element === "fire") {
      e.burnT = Math.max(e.burnT || 0, 3.2);
      e.burnDps = Math.max(e.burnDps || 0, amount * (e.isBoss ? 0.1 : 0.16));
      if (!e.burnTick) e.burnTick = 0.5;
    } else if (element === "frost") {
      e.slowT = Math.max(e.slowT || 0, 2.2);
      e.slowFactor = e.isBoss ? 0.82 : (e.elite ? 0.7 : 0.58);
      if (!e.isBoss && !opts.noFreeze) {
        e.frostStacks = (e.frostStacks || 0) + 1;
        if (e.frostStacks >= 3) {
          e.frostStacks = 0;
          e.stun = Math.max(e.stun || 0, 0.9);
          this.floatText(e.x, e.y - 74, "Заморожен!", "#bff4ff", 14);
          this.frostNova(e);
        }
      }
    }
  }

  damageEnemy(e, amount, element, opts = {}) {
    if (!e || e.dead || !this.player) return 0;
    const p = this.player;
    const t = ENEMY_TYPES[e.type];
    const c = this.enemyCenter(e);
    let mult = 1, weak = false;
    if (element && e.weak && e.weak === element) { mult = e.isBoss ? 1.0 : 1.5; weak = !e.isBoss; }
    let dmg = amount * mult;
    e.hp -= dmg;
    e.aggro = true; e.hitFlash = 0.12;
    this.lastCombatAt = this.gameTime;
    const info = element ? ELEMENTS[element] : null;
    const col = info ? info.color : "#fff2d6";
    // Резонанс.
    let reacted = false;
    if (element && !opts.isReaction) {
      if (e.aura && e.aura !== element && e.auraT > 0 && e.reactionCd <= 0) {
        const first = e.aura;
        e.aura = null; e.auraT = 0;
        reacted = true;
        this.triggerReaction(e, first, element);
      } else {
        e.aura = element; e.auraT = 4.8;
        if (!opts.isReaction) this.applyElementEffect(e, element, dmg, opts);
      }
    }
    // Числа и звук.
    if (!e.isBoss) {
      this.floatText(c.x + (Math.random() - 0.5) * 18, c.y - 26, Math.max(1, Math.round(dmg)), col, opts.crit ? 21 : 16, !!opts.crit);
      if (weak && Math.random() < 0.6) this.floatText(c.x + (Math.random() - 0.5) * 22, c.y - 48, "Слабость!", "#ffe7a8", 13);
    } else {
      this.floatText(c.x + (Math.random() - 0.5) * 44, c.y - 100 + Math.random() * 20, Math.max(1, Math.round(dmg)), col, opts.crit ? 22 : 16, !!opts.crit);
    }
    if (opts.crit) this.audio.play("crit"); else this.audio.play("hit");
    this.burst(c.x, c.y, opts.crit ? 8 : 4, [col, "#fff8e8"], 120, 0.32, 2.4);
    if (e.isBoss) this.checkBossPhase(e);
    if (e.hp <= 0) this.killEnemy(e);
    return dmg;
  }

  damageEnemyRaw(e, amount, opts = {}) {
    if (!e || e.dead) return 0;
    const c = this.enemyCenter(e);
    const dmg = Math.max(0, amount);
    e.hp -= dmg;
    e.aggro = true; e.hitFlash = 0.08;
    if (opts.show !== false) {
      this.floatText(c.x + (Math.random() - 0.5) * 20, c.y - 24, Math.max(1, Math.round(dmg)), opts.color || "#fff2d6", opts.size || 14, !!opts.big);
    }
    if (opts.crit) this.audio.play("crit"); else if (opts.silentSfx !== true) this.audio.play("hit", { vol: 0.5 });
    if (!opts.noParticles) this.burst(c.x, c.y, 4, [opts.color || "#ffe6a0", "#fff8e8"], 100, 0.3, 2.2);
    if (e.isBoss) this.checkBossPhase(e);
    if (e.hp <= 0) this.killEnemy(e);
    return dmg;
  }

  triggerReaction(e, first, second) {
    const p = this.player;
    if (!p || e.dead) return;
    const key = pairKey(first, second);
    const r = REACTIONS[key];
    if (!r) return;
    const c = this.enemyCenter(e);
    const radius = r.radius * p.areaMult;
    const base = r.base * (1 + 0.05 * (p.level - 1)) * p.dmgAll * p.reactionMult;
    e.reactionCd = e.isBoss ? 1.35 : (e.elite ? 0.8 : 0.55);
    this.lastCombatAt = this.gameTime;
    this.showComboBanner(r.name, r.color);
    this.addRing(c.x, e.y - 4, 24, radius * 1.35, r.color, 0.55, 6);
    this.addRing(c.x, e.y - 4, 10, radius * 0.9, "#fff5df", 0.4, 3);
    this.burst(c.x, c.y, 30, [r.color, "#fff7e8", ELEMENTS[second].color], 300, 0.95, 3.6);
    this.audio.play("reaction", { element: second });
    this.audio.play("explosion", { vol: 0.5 });
    this.screenFlash = Math.max(this.screenFlash, 0.2); this.screenFlashColor = r.color;
    this.shake = Math.max(this.shake, 0.35);
    this.addResonance(16 * p.reactionMult);
    if (p.lifesteal > 0) {
      const heal = p.maxHp * p.lifesteal;
      p.hp = Math.min(p.maxHp, p.hp + heal);
      this.floatText(p.x, p.y - 78, "+" + Math.round(heal), "#9df3cf", 15);
      this.audio.play("heal", { vol: 0.35 });
    }
    const victims = this.enemiesInRadius(c.x, c.y, radius, 0.25);
    for (const v of victims) {
      if (v.dead) continue;
      const scale = v === e ? 1 : 0.82;
      this.damageEnemyRaw(v, base * scale, { color: r.color, size: v === e ? 19 : 16, big: v === e });
      if (v.dead) continue;
      if (r.tag === "firestorm") {
        v.burnT = Math.max(v.burnT || 0, 5);
        v.burnDps = Math.max(v.burnDps || 0, base * 0.09);
        const dx = c.x - v.x, dy = c.y - v.y;
        if (!v.isBoss) { v.x += dx * 0.06; v.y += dy * 0.06; }
      } else if (r.tag === "overload") {
        this.knockEnemy(v, v.x - c.x, v.y - c.y, 140);
        v.stun = Math.max(v.stun || 0, v.isBoss ? 0.2 : 0.45);
      } else if (r.tag === "tempest") {
        this.knockEnemy(v, v.x - c.x, v.y - c.y, 200);
        v.stun = Math.max(v.stun || 0, v.isBoss ? 0.35 : 0.85);
      } else if (r.tag === "blizzard") {
        v.slowT = Math.max(v.slowT || 0, 3.2);
        v.slowFactor = v.isBoss ? 0.75 : 0.4;
        v.stun = Math.max(v.stun || 0, v.isBoss ? 0.12 : 0.3);
      } else if (r.tag === "burst") {
        this.knockEnemy(v, v.x - c.x, v.y - c.y, 160);
        v.stun = Math.max(v.stun || 0, v.isBoss ? 0.15 : 0.35);
      } else if (r.tag === "chain") {
        v.stun = Math.max(v.stun || 0, v.isBoss ? 0.35 : 1.05);
      }
    }
    if (r.tag === "chain") {
      const extra = this.enemies
        .filter((v) => !v.dead && !victims.includes(v))
        .map((v) => ({ v, d: Math.hypot(v.x - e.x, v.y - e.y) }))
        .filter((o) => o.d < 280)
        .sort((a, b) => a.d - b.d)
        .slice(0, 3);
      for (const o of extra) {
        const ch = this.enemyCenter(o.v);
        this.effects.push({ type: "lightning", id: this.nextEffectId++, points: this.jaggedLine(c.x, c.y, ch.x, ch.y), life: 0.3, maxLife: 0.3, color: "#c7a2ff", width: 3.5 });
        this.damageEnemyRaw(o.v, base * 0.5, { color: "#c7a2ff", size: 15 });
        if (!o.v.dead) o.v.stun = Math.max(o.v.stun || 0, o.v.isBoss ? 0.2 : 0.8);
      }
    }
    this.updateHudNow();
  }

  checkBossPhase(e) {
    if (!e.isBoss || e.dead) return;
    const ratio = e.hp / e.maxHp;
    let next = e.phase;
    if (ratio <= 0.33) next = 3; else if (ratio <= 0.66) next = 2;
    if (next > e.phase) this.bossPhaseChange(e, next);
  }

  bossPhaseChange(b, phase) {
    b.phase = phase;
    b.stun = Math.max(b.stun || 0, 0);
    const names = { 2: "Тень голодна", 3: "Последний свет" };
    this.showComboBanner("Фаза " + phase + " · " + names[phase], phase === 3 ? "#ffaf76" : "#c7a2ff");
    this.screenFlash = Math.max(this.screenFlash, 0.4); this.screenFlashColor = phase === 3 ? "#ffb07a" : "#c7a2ff";
    this.shake = Math.max(this.shake, 1.0);
    this.audio.play("bossRoar", { vol: 0.8 });
    this.addRing(b.x, b.y - 14, 50, 560, phase === 3 ? "#ff9a6a" : "#b18cff", 0.9, 9);
    this.burst(b.x, b.y - 150, 50, [phase === 3 ? "#ff9a6a" : "#b18cff", "#fff", "#5f4a95"], 360, 1.3, 4);
    b.attackTimer = Math.max(b.attackTimer, 1.4);
    b.meteorTimer = Math.min(b.meteorTimer, 1.6);
    b.spiralTime = 0;
    this.spawnBossRing(b, phase === 3 ? 26 : 20);
    this.spawnBossAdds(b, 2);
  }

  jaggedLine(x1, y1, x2, y2, segments = 6) {
    const pts = [{ x: x1, y: y1 }];
    const dx = x2 - x1, dy = y2 - y1, len = Math.hypot(dx, dy) || 1;
    const nx = -dy / len, ny = dx / len;
    for (let i = 1; i < segments; i++) {
      const t = i / segments;
      const off = (Math.random() - 0.5) * Math.min(42, len * 0.18);
      pts.push({ x: x1 + dx * t + nx * off, y: y1 + dy * t + ny * off });
    }
    pts.push({ x: x2, y: y2 });
    return pts;
  }

  /* ---------- Смерть врагов и награды ---------- */

  spawnPickup(x, y, type, value, color, delay = 0) {
    this.pickups.push({
      x, y, vx: (Math.random() - 0.5) * 170, vy: (Math.random() - 0.5) * 120,
      type, value, color, life: 40, maxLife: 40, seed: Math.random() * 10, delay, age: 0,
    });
  }

  killEnemy(e) {
    if (!e || e.dead) return;
    if (e.isBoss) { this.onBossDeath(e); return; }
    e.dead = true;
    e.deadAt = this.gameTime;
    const c = this.enemyCenter(e);
    const p = this.player;
    this.telegraphs = this.telegraphs.filter((t) => t.source !== e);
    const rfx = REGION_FX[e.region] || REGION_FX.astral;
    this.burst(c.x, c.y, e.elite ? 28 : 12, [rfx.shot, "#ffffff", "#ffe4b5"], e.elite ? 300 : 150, e.elite ? 0.75 : 0.45, e.elite ? 3.5 : 2.5);
    this.addRing(e.x, e.y, 8, e.elite ? 150 : 62, rfx.shot, e.elite ? 0.55 : 0.3, e.elite ? 5 : 2);
    this.audio.play(e.elite ? "explosion" : "hit", { vol: e.elite ? 0.7 : 0.45 });
    if (e.elite) { this.shake = Math.max(this.shake, 0.45); this.screenFlash = Math.max(this.screenFlash, 0.15); this.screenFlashColor = rfx.shot; }
    this.state.stats.kills = (this.state.stats.kills || 0) + 1;
    // Опыт.
    const xpTotal = Math.max(1, e.xp * (e.summoned ? 0.4 : 1));
    const nXp = e.elite ? 5 : (2 + (Math.random() < 0.5 ? 1 : 0));
    for (let i = 0; i < nXp; i++) this.spawnPickup(e.x + (Math.random() - 0.5) * 26, e.y - 20 + (Math.random() - 0.5) * 16, "xp", xpTotal / nXp, rfx.shot);
    // Золото.
    let gold = Math.floor(lerp(e.goldMin, e.goldMax, Math.random()));
    if (e.summoned) gold = Math.floor(gold * 0.3);
    if (gold > 0) {
      const nGold = Math.min(6, Math.max(1, Math.ceil(gold / (e.elite ? 9 : 4))));
      for (let i = 0; i < nGold; i++) this.spawnPickup(e.x + (Math.random() - 0.5) * 30, e.y - 18 + (Math.random() - 0.5) * 16, "gold", Math.max(1, Math.round(gold / nGold)), "#ffd373");
    }
    if (Math.random() < (e.elite ? 0.65 : 0.22) && p.mana < p.maxMana) this.spawnPickup(e.x + (Math.random() - 0.5) * 22, e.y - 22, "mana", 18 + p.level, "#7ee3ff");
    if (Math.random() < (e.elite ? 0.75 : 0.055) && p.potions < 9) this.spawnPickup(e.x + (Math.random() - 0.5) * 22, e.y - 26, "potion", 1, "#ff9da6");
    // Особые случаи.
    if (e.kind === "guardian") {
      this.state.guardians[e.shrineId] = true;
      this.screenFlash = Math.max(this.screenFlash, 0.35); this.screenFlashColor = rfx.shot;
      this.shake = Math.max(this.shake, 0.65);
      this.toast("Страж повержен", e.name, "Кристалл святилища открыт. Подойдите и заберите Искру Зари.", "rare");
      this.showCoach("Страж пал. Подойдите к кристаллу святилища и нажмите <b>F</b>.");
      this.updateQuestTracker();
      this.saveGame(true);
    } else if (e.canRespawn) {
      e.respawnAt = this.gameTime + 34 + Math.random() * 20;
    }
    e.aura = null; e.auraT = 0; e.burnT = 0; e.stun = 0;
    this.updateHudNow();
  }

  respawnEnemy(e) {
    e.dead = false; e.hp = e.maxHp; e.x = e.homeX; e.y = e.homeY; e.vx = 0; e.vy = 0;
    e.kbVx = 0; e.kbVy = 0; e.aggro = false; e.attackTimer = 0.8 + Math.random() * 0.9;
    e.windupLeft = 0; e.windupKind = null; e.dashT = 0; e.stun = 0; e.slowT = 0; e.slowFactor = 1;
    e.burnT = 0; e.burnDps = 0; e.burnTick = 0; e.aura = null; e.auraT = 0; e.frostStacks = 0;
    e.reactionCd = 0; e.hitFlash = 0; e.respawnAt = 0; e.summoned = false;
  }

  /* ============================================================
     Враги: ИИ
     ============================================================ */

  startEnemyWindup(e, dx, dy) {
    const t = ENEMY_TYPES[e.type];
    e.windupLeft = e.windup;
    e.windupKind = e.ai;
    e.attackTimer = e.attackCd;
    e.attackAngle = Math.atan2(dy, dx);
    e.attackTargetX = this.player.x; e.attackTargetY = this.player.y;
    e.attackCount++;
    if (e.ai === "slam") {
      const rfx = REGION_FX[e.region] || REGION_FX.astral;
      this.addTelegraph({ x: e.attackTargetX, y: e.attackTargetY, radius: e.slamRadius, time: e.windup, maxTime: e.windup, color: rfx.shot, damage: e.dmg * (e.type === "golem" ? 1.15 : 0.95), source: e });
    }
  }

  finishEnemyWindup(e) {
    const kind = e.windupKind;
    e.windupKind = null;
    const t = ENEMY_TYPES[e.type];
    if (kind === "lunge") {
      e.dashT = t.dashTime || 0.2;
      e.dashVx = Math.cos(e.attackAngle) * (t.dashSpeed || 420) * (e.elite ? 1.15 : 1);
      e.dashVy = Math.sin(e.attackAngle) * (t.dashSpeed || 420) * (e.elite ? 1.15 : 1);
      e.hitPlayerDash = false;
      this.audio.play("dash", { vol: 0.35 });
    } else if (kind === "ranged") {
      const rfx = REGION_FX[e.region] || REGION_FX.astral;
      const el = { dawn: "wind", forest: "wind", frost: "frost", fire: "fire", storm: "storm", astral: "storm" }[e.region] || "storm";
      const baseAng = Math.atan2(this.player.y - 18 - (e.y - 42), this.player.x - e.x);
      const angles = e.elite ? [baseAng - 0.24, baseAng, baseAng + 0.24] : [baseAng];
      for (const a of angles) {
        this.spawnEnemyProjectile({
          x: e.x + Math.cos(a) * 20, y: e.y - 42 + Math.sin(a) * 12,
          vx: Math.cos(a) * (t.projectileSpeed || 255), vy: Math.sin(a) * (t.projectileSpeed || 255),
          life: 4.0, radius: e.elite ? 10 : 8, damage: e.dmg * 0.9, color: rfx.shot, kind: "wisp",
        });
      }
      this.audio.play("shoot", { element: el, vol: 0.4 });
    }
  }

  spawnEnemyProjectile(opts) {
    this.projectiles.push({
      owner: "enemy", x: opts.x, y: opts.y, vx: opts.vx, vy: opts.vy, life: opts.life, maxLife: opts.life,
      radius: opts.radius, damage: opts.damage, color: opts.color || "#ff9a8a", kind: opts.kind || "orb", age: 0,
    });
  }

  updateEnemies(dt) {
    const p = this.player;
    let bestEliteD = Infinity;
    this.focusedElite = null;
    for (const e of this.enemies) {
      if (e.dead) {
        if (e.canRespawn && e.respawnAt && this.gameTime >= e.respawnAt && Math.hypot(p.x - e.homeX, p.y - e.homeY) > 920) this.respawnEnemy(e);
        continue;
      }
      if (e.isBoss) { this.updateBoss(e, dt); continue; }
      e.stun = Math.max(0, (e.stun || 0) - dt);
      e.slowT = Math.max(0, (e.slowT || 0) - dt);
      if (e.slowT <= 0) e.slowFactor = 1;
      e.reactionCd = Math.max(0, (e.reactionCd || 0) - dt);
      e.hitFlash = Math.max(0, (e.hitFlash || 0) - dt);
      e.attackTimer = Math.max(0, (e.attackTimer || 0) - dt);
      if (e.auraT > 0) { e.auraT -= dt; if (e.auraT <= 0) e.aura = null; }
      if (e.burnT > 0) {
        e.burnT -= dt; e.burnTick = (e.burnTick || 0) - dt;
        if (e.burnTick <= 0) {
          e.burnTick = 0.5;
          this.damageEnemyRaw(e, (e.burnDps || 0) * 0.5, { color: "#ffab62", size: 12, silentSfx: true });
          if (e.dead) continue;
        }
      }
      if (Math.abs(e.kbVx) > 4 || Math.abs(e.kbVy) > 4) {
        this.tryMoveEnemy(e, e.kbVx * dt, e.kbVy * dt);
        e.kbVx *= Math.exp(-dt * 5.2); e.kbVy *= Math.exp(-dt * 5.2);
      }
      const dx = p.x - e.x, dy = p.y - e.y, d = Math.hypot(dx, dy) || 0.001;
      if (!e.aggro && d < e.detect && this.mode === "playing") e.aggro = true;
      if (e.aggro && d > 1350 && !e.elite) e.aggro = false;
      if (e.elite && e.aggro && d < bestEliteD) { bestEliteD = d; this.focusedElite = e; }
      if (e.windupLeft > 0) {
        e.windupLeft -= dt;
        e.angle = Math.atan2(dy, dx);
        if (e.windupLeft <= 0) this.finishEnemyWindup(e);
        continue;
      }
      if (e.stun > 0) continue;
      if (e.dashT > 0) {
        e.dashT -= dt;
        this.tryMoveEnemy(e, e.dashVx * dt, e.dashVy * dt);
        const pd = Math.hypot(p.x - e.x, p.y - e.y);
        if (!e.hitPlayerDash && pd < e.radius + p.radius + 14) {
          e.hitPlayerDash = true;
          this.damagePlayer(e.dmg * 0.95, e);
        }
        e.angle = Math.atan2(e.dashVy, e.dashVx);
        e.walkPhase += dt * 30;
        continue;
      }
      let mvx = 0, mvy = 0;
      if (e.aggro) {
        if (e.ai === "ranged") {
          if (d > e.keepRange + 45) { mvx = dx / d; mvy = dy / d; }
          else if (d < e.keepRange - 55) { mvx = -dx / d; mvy = -dy / d; }
          else { mvx = -dy / d * 0.55; mvy = dx / d * 0.55; }
          if (e.attackTimer <= 0 && d < e.attackRange) this.startEnemyWindup(e, dx, dy);
        } else {
          if (d > e.attackRange * 0.88) { mvx = dx / d; mvy = dy / d; }
          if (e.attackTimer <= 0 && d < e.attackRange) this.startEnemyWindup(e, dx, dy);
        }
      } else {
        const t = ENEMY_TYPES[e.type];
        const a = this.gameTime * 0.34 * (e.type === "wolf" ? 1.25 : 0.65) + e.wanderPhase;
        const tx = e.homeX + Math.cos(a) * (t.wander || 50), ty = e.homeY + Math.sin(a * 0.83) * (t.wander || 50) * 0.72;
        const ddx = tx - e.x, ddy = ty - e.y, dd = Math.hypot(ddx, ddy);
        if (dd > 16) { mvx = ddx / dd * 0.25; mvy = ddy / dd * 0.25; }
      }
      if (mvx || mvy) {
        const l = Math.hypot(mvx, mvy);
        if (l > 1) { mvx /= l; mvy /= l; }
        const speed = e.speed * (e.slowT > 0 ? e.slowFactor : 1) * (e.aggro ? 1 : 0.75);
        this.tryMoveEnemy(e, mvx * speed * dt, mvy * speed * dt);
        e.walkPhase += dt * speed * 0.055;
        e.angle = Math.atan2(mvy, mvx);
      } else if (e.aggro) e.angle = Math.atan2(dy, dx);
    }
    this.separateEnemies();
    if (this.boss) this.focusedElite = null;
  }

  separateEnemies() {
    const arr = this.enemies;
    for (let i = 0; i < arr.length; i++) {
      const a = arr[i]; if (a.dead || a.isBoss) continue;
      for (let j = i + 1; j < arr.length; j++) {
        const b = arr[j]; if (b.dead || b.isBoss) continue;
        const dx = b.x - a.x, dy = b.y - a.y;
        const min = (a.radius + b.radius) * 0.92;
        const d2 = dx * dx + dy * dy;
        if (d2 > 0.01 && d2 < min * min) {
          const d = Math.sqrt(d2), push = (min - d) * 0.5;
          const nx = dx / d * push, ny = dy / d * push;
          this.tryMoveEnemy(a, -nx, -ny); this.tryMoveEnemy(b, nx, ny);
        }
      }
    }
  }

  /* ============================================================
     Босс
     ============================================================ */

  startBossFight(echo = false) {
    if (this.mode !== "playing" || this.boss || !this.state) return;
    const p = this.player;
    // Убираем всё лишнее с арены.
    for (const e of this.enemies) {
      if (e.dead || e.isBoss) continue;
      if (Math.hypot(e.x - WORLD.arena.x, e.y - WORLD.arena.y) < 1050) { e.dead = true; e.canRespawn = false; e.respawnAt = 0; }
    }
    this.telegraphs = this.telegraphs.filter((t) => t.source === "boss");
    this.clearEnemyProjectiles();
    const cycle = this.state.cycle || 1;
    const b = this.makeBoss(cycle);
    b.echo = !!echo;
    b.gold = Math.round(180 * Math.pow(1.25, cycle - 1));
    b.xp = Math.round(420 * Math.pow(1.15, cycle - 1));
    b.bossStartTime = this.gameTime;
    b.attackTimer = 2.5; b.meteorTimer = 1.6; b.summonTimer = 8;
    // Если герой стоял в центре арены (например, перед «Эхом»), отводим его к южному краю.
    if (Math.hypot(p.x - b.x, p.y - b.y) < 240) {
      p.x = WORLD.arena.x; p.y = WORLD.arena.y + 350;
      p.iframes = Math.max(p.iframes, 1.2);
      this.snapCamera();
    }
    this.enemies.push(b);
    this.boss = b;
    this.setPrompt(null);
    this.currentRegion = this.terrain.regionAt(this.player.x, this.player.y);
    this.el.areaBanner.classList.remove("show");
    this.focusedElite = null;
    this.musicMode = null;
    this.updateMusicMode();
    this.audio.play("bossRoar");
    this.shake = Math.max(this.shake, 1.0);
    this.screenFlash = Math.max(this.screenFlash, 0.4); this.screenFlashColor = "#b99aff";
    this.el.areaBanner.classList.remove("show");
    this.showCoach("Следите за телеграфами! <b>E</b> даёт короткую неуязвимость, <b>R</b> — «Заря». Реакции стихий наносят боссу огромный урон.");
    if (echo) this.toast("Эхо Зари", "Цикл " + cycle, "Босс стал сильнее — и щедрее.", "warn");
    this.constrainPlayer();
    this.saveGame(true);
  }

  startBossFromEcho() {
    if (this.mode !== "playing" || this.boss) return;
    if (this.state.questStage !== "done" || !this.state.bossDefeated) return;
    this.startBossFight(true);
  }

  spawnBossRing(b, count) {
    const originY = b.y - 130;
    const off = Math.random() * TAU;
    const speed = 165 + (b.phase || 1) * 14 + Math.min(40, (b.cycle - 1) * 8);
    const col = b.phase >= 3 ? "#ffae78" : "#c29dff";
    for (let i = 0; i < count; i++) {
      const a = off + (i / count) * TAU;
      this.spawnEnemyProjectile({
        x: b.x + Math.cos(a) * 55, y: originY + Math.sin(a) * 55,
        vx: Math.cos(a) * speed, vy: Math.sin(a) * speed,
        life: 5.5, radius: 10, damage: b.dmg * 0.82, color: col, kind: "boss",
      });
    }
    this.audio.play("shoot", { element: "storm", vol: 0.45 });
    this.addRing(b.x, originY, 40, 160, col, 0.28, 4);
  }

  spawnBossMeteors(b) {
    const count = b.phase === 1 ? 3 : b.phase === 2 ? 4 : 5;
    const col = b.phase >= 3 ? "#ff9a6a" : "#b78bff";
    for (let i = 0; i < count; i++) {
      let tx = this.player.x, ty = this.player.y;
      if (i > 0) {
        const a = Math.random() * TAU, d = 50 + Math.random() * (210 + count * 24);
        tx = clamp(this.player.x + Math.cos(a) * d, WORLD.arena.x - 480, WORLD.arena.x + 480);
        ty = clamp(this.player.y + Math.sin(a) * d, WORLD.arena.y - 480, WORLD.arena.y + 480);
      }
      this.addTelegraph({ x: tx, y: ty, radius: 76, time: 1.25, maxTime: 1.25, color: col, damage: b.dmg * 1.15, source: "boss" });
    }
    b.meteorTimer = b.phase === 1 ? 5.2 : b.phase === 2 ? 4.2 : 3.1;
    this.audio.play("hit", { vol: 0.3 });
  }

  spawnBossAdds(b, n = 2) {
    let adds = this.enemies.filter((e) => e.summoned && !e.dead).length;
    for (let i = 0; i < n && adds < 5; i++) {
      const a = Math.random() * TAU, d = 220 + Math.random() * 170;
      const tx = clamp(WORLD.arena.x + Math.cos(a) * d, 200, WORLD_SIZE - 200);
      const ty = clamp(WORLD.arena.y + Math.sin(a) * d, 200, WORLD_SIZE - 200);
      const pos = this.terrain.findLand(tx, ty, 300);
      const tpl = {
        id: "add", kind: "mob", type: "wisp", x: pos.x, y: pos.y, level: 4 + Math.min(3, b.phase), region: "astral",
        name: "Тень Зари",
      };
      const e = this.makeEnemy(tpl);
      e.summoned = true; e.canRespawn = false; e.aggro = true; e.attackTimer = 0.9 + i * 0.4;
      e.hp = Math.round(e.hp * (1 + 0.2 * (b.cycle - 1))); e.maxHp = e.hp;
      this.enemies.push(e);
      adds++;
    }
  }

  updateBoss(b, dt) {
    const p = this.player;
    const c = this.enemyCenter(b);
    b.stun = Math.max(0, (b.stun || 0) - dt);
    b.reactionCd = Math.max(0, (b.reactionCd || 0) - dt);
    b.contactCd = Math.max(0, (b.contactCd || 0) - dt);
    b.hitFlash = Math.max(0, (b.hitFlash || 0) - dt);
    if (b.auraT > 0) { b.auraT -= dt; if (b.auraT <= 0) b.aura = null; }
    if (b.burnT > 0) {
      b.burnT -= dt; b.burnTick = (b.burnTick || 0) - dt;
      if (b.burnTick <= 0) { b.burnTick = 0.5; this.damageEnemyRaw(b, (b.burnDps || 0) * 0.5, { color: "#ffab62", size: 12, silentSfx: true }); if (b.dead) return; }
    }
    const dx = p.x - b.x, dy = p.y - b.y, d = Math.hypot(dx, dy) || 0.001;
    if (b.stun > 0) {
      // Босс оглушён — только дрейфует на месте.
      b.walkPhase += dt * 2;
      return;
    }
    // Движение: держит дистанцию, кружит.
    let mx = 0, my = 0;
    if (d < 235) { mx = -dx / d; my = -dy / d; }
    else if (d > 400) { mx = dx / d; my = dy / d; }
    else { mx = -dy / d * 0.55; my = dx / d * 0.55; }
    const cdx = b.x - WORLD.arena.x, cdy = b.y - (WORLD.arena.y - 150);
    const cd = Math.hypot(cdx, cdy);
    if (cd > 240) { mx -= cdx / cd * 0.9; my -= cdy / cd * 0.9; }
    const ml = Math.hypot(mx, my) || 1;
    const spd = 78 + (b.cycle - 1) * 4;
    b.x += (mx / ml) * spd * dt;
    b.y += (my / ml) * spd * dt;
    const cdx2 = b.x - WORLD.arena.x, cdy2 = b.y - (WORLD.arena.y - 150);
    const cd2 = Math.hypot(cdx2, cdy2);
    if (cd2 > 290) { b.x = WORLD.arena.x + (cdx2 / cd2) * 290; b.y = (WORLD.arena.y - 150) + (cdy2 / cd2) * 290; }
    b.angle = Math.atan2(dy, dx);
    b.walkPhase += dt * 2.2;
    // Контактный урон.
    if (d < b.radius + p.radius + 18 && b.contactCd <= 0) {
      b.contactCd = 0.9; this.damagePlayer(b.dmg * 0.55, b);
    }
    // Атаки.
    b.attackTimer -= dt;
    if (b.attackTimer <= 0) {
      const useSpiral = b.phase === 2 ? (b.pattern % 2 === 1) : b.phase === 3 ? (b.pattern % 2 === 0) : false;
      b.pattern++;
      if (useSpiral) {
        b.spiralTime = b.phase === 2 ? 1.9 : 2.5;
        b.spiralTick = 0;
        b.spiralAngle = Math.random() * TAU;
        b.attackTimer = b.phase === 2 ? 2.6 : 2.1;
      } else {
        this.spawnBossRing(b, [0, 14, 18, 26][b.phase] || 18);
        b.attackTimer = b.phase === 1 ? 2.9 : b.phase === 2 ? 2.35 : 1.85;
      }
    }
    if (b.spiralTime > 0) {
      b.spiralTime -= dt; b.spiralTick -= dt;
      let guard = 0;
      while (b.spiralTick <= 0 && guard++ < 4) {
        b.spiralTick += 0.13;
        const n = b.phase >= 3 ? 4 : 3;
        for (let k = 0; k < n; k++) {
          const a = b.spiralAngle + (k / n) * TAU;
          this.spawnEnemyProjectile({
            x: b.x + Math.cos(a) * 50, y: b.y - 130 + Math.sin(a) * 46,
            vx: Math.cos(a) * (142 + b.phase * 8 + Math.min(24, (b.cycle - 1) * 4)),
            vy: Math.sin(a) * (142 + b.phase * 8 + Math.min(24, (b.cycle - 1) * 4)),
            life: 5, radius: 9, damage: b.dmg * 0.62, color: b.phase >= 3 ? "#ffae78" : "#b9a0ff", kind: "boss",
          });
        }
        b.spiralAngle += 0.21;
      }
    }
    b.meteorTimer -= dt;
    if (b.meteorTimer <= 0) this.spawnBossMeteors(b);
    b.summonTimer -= dt;
    if (b.phase >= 2 && b.summonTimer <= 0) { b.summonTimer = 13; this.spawnBossAdds(b, 2); }
  }

  /* ============================================================
     Обновление героя
     ============================================================ */

  updatePlayer(dt) {
    const p = this.player;
    const prevMaxHp = p.maxHp;
    p.attackCd = Math.max(0, p.attackCd - dt);
    p.qCd = Math.max(0, p.qCd - dt);
    p.eCd = Math.max(0, p.eCd - dt);
    p.potionCd = Math.max(0, p.potionCd - dt);
    p.noManaCd = Math.max(0, p.noManaCd - dt);
    p.castAnim = Math.max(0, p.castAnim - dt);
    p.iframes = Math.max(0, p.iframes - dt);
    p.ultT = Math.max(0, p.ultT - dt);
    if (p.ultT > 0) {
      if (!p.ultFired && p.ultT <= 0.82) { p.ultFired = true; this.detonateUltimate(); }
    } else if (p.ultFired) {
      p.ultFired = false;
    }
    let move = this.getMoveVector();
    // Прицеливание.
    if (this.fpsActive()) {
      // Вид от первого лица: движение относительно камеры, прицел — в центр экрана.
      const yaw = this.fpsView.yaw;
      const fwx = -Math.sin(yaw), fwy = -Math.cos(yaw);
      const rx = Math.cos(yaw), ry = -Math.sin(yaw);
      const mx = move.x * rx + (-move.y) * fwx;
      const my = move.x * ry + (-move.y) * fwy;
      move = { x: mx, y: my, len: move.len };
      p.aim = Math.atan2(fwy, fwx);
    } else if (this.touchMode) {
      const target = this.nearestEnemy(p.x, p.y - 30, 760);
      if (target) {
        const c = this.enemyCenter(target);
        p.aim = Math.atan2(c.y - (p.y - 30), c.x - p.x);
      } else if (move.len > 0.2) p.aim = Math.atan2(move.y, move.x);
    } else {
      if (this.mouse.sx !== null) {
        const wx = this.cam.x + (this.mouse.sx - this.W / 2) / this.zoom;
        const wy = this.cam.y + (this.mouse.sy - this.H / 2) / this.zoom;
        p.aim = Math.atan2(wy - (p.y - 28), wx - p.x);
      }
    }
    const ca = Math.cos(p.aim);
    if (Math.abs(ca) > 0.12) p.facing = ca >= 0 ? 1 : -1;
    p.firing = (this.mouse.down || this.touchFiring) && p.ultT <= 0;

    if (p.dashT > 0) {
      const t = Math.min(dt, p.dashT);
      p.dashT -= dt;
      this.tryMovePlayer(p.dashVx * t, p.dashVy * t);
      p.walkPhase += dt * 28;
      p.vx = 0; p.vy = 0;
      if (Math.random() < dt * 50) this.burst(p.x, p.y - 28, 1, ["#8fe6ff", "#ffffff"], 30, 0.3, 2);
    } else {
      const sprint = (this.keys.has("ShiftLeft") || this.keys.has("ShiftRight")) && move.len > 0.1 && !p.firing && p.attackCd < 0.15;
      const speed = p.moveSpeed * (sprint ? 1.28 : 1) * (p.ultT > 0 ? 0.55 : 1) * (p.firing ? 0.93 : 1);
      const k = 1 - Math.exp(-dt * 16);
      p.vx += (move.x * speed - p.vx) * k;
      p.vy += (move.y * speed - p.vy) * k;
      if (Math.abs(p.vx) > 1 || Math.abs(p.vy) > 1) this.tryMovePlayer(p.vx * dt, p.vy * dt);
      if (move.len > 0.1) p.walkPhase += dt * (sprint ? 15.5 : 11.5);
    }
    if (Math.abs(p.kbVx) > 1 || Math.abs(p.kbVy) > 1) {
      this.tryMovePlayer(p.kbVx * dt, p.kbVy * dt);
      p.kbVx *= Math.exp(-dt * 7); p.kbVy *= Math.exp(-dt * 7);
    }
    p.moving = Math.hypot(p.vx, p.vy) > 25 || p.dashT > 0;
    this.constrainPlayer();
    p.mana = Math.min(p.maxMana, p.mana + p.manaRegen * dt);
    if (p.hp > p.maxHp * 0.35) this._lowHpWarned = false;
    if (!this._lowHpWarned && p.hp > 0 && p.hp < p.maxHp * 0.25) {
      this._lowHpWarned = true;
      this.toast("Осторожно", "Силы на исходе", "Выпейте зелье (H) или найдите обелиск.", "warn");
      this.audio.play("playerHurt", { vol: 0.35 });
    }
    if (p.firing && p.attackCd <= 0 && p.dashT <= 0 && p.ultT <= 0) this.fireBasic();
    if (p.moving && Math.random() < dt * 6) {
      this.addParticle({
        x: p.x + (Math.random() - 0.5) * 14, y: p.y + 2, vx: (Math.random() - 0.5) * 30, vy: -12 - Math.random() * 18,
        life: 0.4 + Math.random() * 0.3, size: 1.8 + Math.random() * 2.2, color: "rgba(227,213,183,0.6)", glow: false, shape: "circle", gravity: 10, drag: 0.96,
      });
    }
  }

  /* ============================================================
     Снаряды, подбираемые предметы, телеграфы
     ============================================================ */

  updateProjectiles(dt) {
    const arr = this.projectiles;
    for (let i = arr.length - 1; i >= 0; i--) {
      const pr = arr[i];
      pr.age = (pr.age || 0) + dt; pr.life -= dt;
      if (pr.life <= 0) { arr.splice(i, 1); continue; }
      pr.x += pr.vx * dt; pr.y += pr.vy * dt;
      if (pr.x < 30 || pr.y < 30 || pr.x > WORLD_SIZE - 30 || pr.y > WORLD_SIZE - 30) { arr.splice(i, 1); continue; }
      if (pr.owner === "player") {
        let dead = false;
        for (const e of this.enemies) {
          if (e.dead) continue;
          if (pr.hit && pr.hit.includes(e.uid)) continue;
          const c = this.enemyCenter(e);
          const rr = pr.radius + this.enemyHitRadius(e);
          const dx = pr.x - c.x, dy = pr.y - c.y;
          if (dx * dx + dy * dy <= rr * rr) {
            if (!pr.hit) pr.hit = [];
            pr.hit.push(e.uid);
            this.damageEnemy(e, pr.damage, pr.element, { crit: pr.crit, source: "basic" });
            if (pr.knock && !e.dead) this.knockEnemy(e, pr.vx, pr.vy, pr.knock);
            if (pr.pierceLeft > 0) pr.pierceLeft--;
            else dead = true;
            break;
          }
        }
        if (dead) arr.splice(i, 1);
      } else {
        const px = this.player.x, py = this.player.y - 18;
        if (Math.hypot(pr.x - px, pr.y - py) < pr.radius + 17) {
          if (this.player.iframes <= 0 && this.mode === "playing") {
            this.damagePlayer(pr.damage, { x: pr.x, y: pr.y });
            arr.splice(i, 1);
          }
        }
      }
    }
  }

  updatePickups(dt) {
    const p = this.player;
    const arr = this.pickups;
    for (let i = arr.length - 1; i >= 0; i--) {
      const q = arr[i];
      q.age = (q.age || 0) + dt; q.life -= dt;
      if (q.life <= 0) { arr.splice(i, 1); continue; }
      if (q.age < (q.delay || 0)) continue;
      const tx = p.x, ty = p.y - 18;
      const dx = tx - q.x, dy = ty - q.y, d = Math.hypot(dx, dy) || 0.001;
      const magnet = q.type === "xp" ? 230 : 185;
      if (d < magnet) {
        const pull = 280 + (magnet - d) * 4.2;
        q.vx += (dx / d) * pull * dt; q.vy += (dy / d) * pull * dt;
      }
      q.vx *= Math.exp(-dt * 2.7); q.vy *= Math.exp(-dt * 2.7);
      q.x += q.vx * dt; q.y += q.vy * dt;
      if (d < 28) {
        if (q.type === "xp") {
          this.addXp(q.value);
          this.audio.play("pickup", { vol: 0.45 });
        } else if (q.type === "gold") {
          p.gold += q.value; this.audio.play("coin");
        } else if (q.type === "mana") {
          p.mana = Math.min(p.maxMana, p.mana + q.value);
          this.audio.play("pickup", { vol: 0.55 });
          this.floatText(p.x, p.y - 72, "+" + q.value + " маны", "#8fe6ff", 13);
        } else if (q.type === "potion") {
          p.potions = Math.min(9, p.potions + 1);
          this.audio.play("pickup", { vol: 0.7 });
          this.floatText(p.x, p.y - 78, "+ зелье", "#ffb1c0", 14);
        }
        arr.splice(i, 1);
      }
    }
  }

  addTelegraph(opts) {
    this.telegraphs.push({ x: opts.x, y: opts.y, radius: opts.radius, time: opts.time, maxTime: opts.maxTime, color: opts.color || "#ff8d7a", damage: opts.damage || 1, source: opts.source || null });
  }

  updateTelegraphs(dt) {
    const arr = this.telegraphs;
    for (let i = arr.length - 1; i >= 0; i--) {
      const t = arr[i];
      t.time -= dt;
      if (t.time > 0) continue;
      const alive = typeof t.source === "object" && t.source ? !t.source.dead : true;
      if (alive && this.mode === "playing") {
        const px = this.player.x, py = this.player.y - 16;
        if (Math.hypot(px - t.x, py - t.y) <= t.radius + this.player.radius * 0.4) this.damagePlayer(t.damage, { x: t.x, y: t.y });
      }
      this.addRing(t.x, t.y, t.radius * 0.35, t.radius * 1.08, t.color, 0.35, 5);
      this.burst(t.x, t.y, 16, [t.color, "#fff2d0", "#ffb07a"], 220, 0.55, 3);
      if (t.source === "boss") { this.audio.play("explosion", { vol: 0.35 }); this.shake = Math.max(this.shake, 0.3); }
      arr.splice(i, 1);
    }
  }

  /* ---------- Частицы и эффекты ---------- */

  addParticle(p) {
    if (this.particles.length > 1000) this.particles.shift();
    this.particles.push({
      x: p.x, y: p.y, vx: p.vx || 0, vy: p.vy || 0, life: p.life || 0.5, maxLife: p.life || 0.5,
      size: p.size || 2, color: p.color || "#fff", glow: p.glow !== false, shape: p.shape || "circle",
      gravity: p.gravity || 0, drag: p.drag === undefined ? 0.97 : p.drag, rot: p.rot || 0, spin: p.spin || 0,
    });
  }

  burst(x, y, count, colors, speed = 140, life = 0.5, size = 2.5) {
    for (let i = 0; i < count; i++) {
      const a = Math.random() * TAU, s = speed * (0.25 + Math.random() * 0.85);
      this.addParticle({
        x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s - 20, life: life * (0.6 + Math.random() * 0.7),
        size: size * (0.6 + Math.random() * 0.9), color: colors[Math.floor(Math.random() * colors.length)],
        glow: Math.random() < 0.7, shape: Math.random() < 0.4 ? "spark" : "circle", gravity: 80, drag: 0.94,
        rot: Math.random() * TAU, spin: (Math.random() - 0.5) * 8,
      });
    }
  }

  addRing(x, y, r0, r1, color, life = 0.45, width = 4) {
    this.effects.push({ type: "ring", id: this.nextEffectId++, x, y, r0, r1, color, life, maxLife: life, width });
  }

  updateEffects(dt) {
    const pa = this.particles;
    for (let i = pa.length - 1; i >= 0; i--) {
      const p = pa[i];
      p.life -= dt;
      if (p.life <= 0) { pa.splice(i, 1); continue; }
      p.vy += p.gravity * dt; p.vx *= p.drag; p.vy *= p.drag;
      p.x += p.vx * dt; p.y += p.vy * dt; p.rot += p.spin * dt;
    }
    const ef = this.effects;
    for (let i = ef.length - 1; i >= 0; i--) {
      const e = ef[i];
      e.life -= dt;
      if (e.type === "text") {
        e.x += (e.vx || 0) * dt; e.y += e.vy * dt; e.vy += 18 * dt;
      }
      if (e.life <= 0) ef.splice(i, 1);
    }
    this.screenFlash = Math.max(0, this.screenFlash - dt * 2.4);
    this.damageFlash = Math.max(0, this.damageFlash - dt * 1.3);
    this.shake = Math.max(0, this.shake - dt * 2.5);
  }

  updateAmbient(dt) {
    const region = this.currentRegion || "dawn";
    const fx = REGION_FX[region] || REGION_FX.dawn;
    const day = this.getDayInfo();
    const arr = this.ambient;
    const viewW = this.W / this.zoom, viewH = this.H / this.zoom;
    const x0 = this.cam.x - viewW / 2 - 80, x1 = this.cam.x + viewW / 2 + 80;
    const y0 = this.cam.y - viewH / 2 - 80, y1 = this.cam.y + viewH / 2 + 80;
    let rate = 7;
    if (day.darkness > 0.55) rate = 5;
    this.ambientSpawn += dt * rate;
    let guard = 0;
    while (this.ambientSpawn >= 1 && arr.length < 95 && guard++ < 4) {
      this.ambientSpawn -= 1;
      const x = x0 + Math.random() * (x1 - x0), y = y0 + Math.random() * (y1 - y0);
      let type = fx.ambient;
      if (day.darkness > 0.55 && Math.random() < 0.45) type = "firefly";
      const a = {
        type, x, y, vx: 0, vy: 0, life: 5 + Math.random() * 6, maxLife: 11, size: 2 + Math.random() * 2,
        rot: Math.random() * TAU, spin: (Math.random() - 0.5) * 2, phase: Math.random() * TAU, glow: false, color: "#fff",
      };
      if (type === "petal") { a.color = Math.random() < 0.5 ? "#ffd7e1" : "#ffe6ae"; a.vx = -30 - Math.random() * 26; a.vy = 22 + Math.random() * 26; a.spin = 2 + Math.random() * 2; a.size = 2.2 + Math.random() * 2.3; }
      else if (type === "leaf") { a.color = Math.random() < 0.5 ? "#8fce8a" : "#e3c16d"; a.vx = -26 - Math.random() * 26; a.vy = 24 + Math.random() * 24; a.spin = 1.5 + Math.random() * 2.5; a.size = 2.6 + Math.random() * 2.8; }
      else if (type === "snow") { a.color = "#f2fbff"; a.vx = -18 - Math.random() * 18; a.vy = 28 + Math.random() * 38; a.size = 1.4 + Math.random() * 2.2; }
      else if (type === "ember") { a.color = Math.random() < 0.5 ? "#ffb066" : "#ff7c45"; a.vx = -14 + Math.random() * 28; a.vy = -26 - Math.random() * 36; a.size = 1.5 + Math.random() * 2.2; a.glow = true; }
      else if (type === "spark") { a.color = Math.random() < 0.5 ? "#c7a2ff" : "#e6d6ff"; a.vx = (Math.random() - 0.5) * 12; a.vy = -8 - Math.random() * 18; a.size = 1.2 + Math.random() * 1.8; a.glow = true; }
      else if (type === "star") { a.color = Math.random() < 0.5 ? "#ffe6a3" : "#9defff"; a.vx = (Math.random() - 0.5) * 10; a.vy = -8 - Math.random() * 12; a.size = 1.4 + Math.random() * 1.8; a.glow = true; }
      else if (type === "firefly") { a.color = Math.random() < 0.5 ? "#e6ff9e" : "#b9ffd0"; a.vx = (Math.random() - 0.5) * 16; a.vy = (Math.random() - 0.5) * 12; a.size = 1.8 + Math.random() * 1.8; a.glow = true; a.life = 4 + Math.random() * 4; }
      arr.push(a);
    }
    for (let i = arr.length - 1; i >= 0; i--) {
      const p = arr[i];
      p.life -= dt;
      if (p.life <= 0 || p.x < x0 - 80 || p.x > x1 + 80 || p.y < y0 - 80 || p.y > y1 + 80) { arr.splice(i, 1); continue; }
      if (p.type === "firefly") { p.vx += Math.sin(this.visualTime * 1.2 + p.phase) * 8 * dt; p.vy += Math.cos(this.visualTime * 0.9 + p.phase) * 6 * dt; }
      if (p.type === "snow" || p.type === "petal" || p.type === "leaf") { p.vx += Math.sin(this.visualTime * 1.5 + p.phase) * 8 * dt; }
      p.x += p.vx * dt; p.y += p.vy * dt; p.rot += p.spin * dt;
    }
  }

  getDayInfo() {
    const d = ((0.31 + (this.gameTime || 0) / 420) % 1 + 1) % 1;
    const elev = Math.sin((d - 0.25) * TAU);
    const darkness = clamp(1 - smoothstep(-0.36, -0.04, elev), 0, 1);
    let label = "Утро";
    if (d >= 0.24 && d < 0.36) label = "Утро";
    else if (d >= 0.36 && d < 0.58) label = "День";
    else if (d >= 0.58 && d < 0.74) label = "Вечер";
    else if (d >= 0.74 || d < 0.21) label = "Ночь";
    else label = "Предрассветье";
    return { d, darkness, label };
  }

  /* ============================================================
     Урон герою, смерть и возрождение
     ============================================================ */

  damagePlayer(amount, source) {
    const p = this.player;
    if (!p || this.mode !== "playing" || p.iframes > 0 || p.hp <= 0) return false;
    const dmg = Math.max(1, Math.round(amount));
    p.hp -= dmg;
    p.iframes = 0.72;
    this.damageFlash = Math.max(this.damageFlash, 0.85);
    this.shake = Math.max(this.shake, 0.5);
    this.lastCombatAt = this.gameTime;
    this.audio.play("playerHurt");
    if (source && Number.isFinite(source.x) && Number.isFinite(source.y)) {
      const dx = p.x - source.x, dy = p.y - source.y, l = Math.hypot(dx, dy) || 1;
      p.kbVx += (dx / l) * 260; p.kbVy += (dy / l) * 260;
    }
    this.floatText(p.x, p.y - 82, "-" + dmg, "#ff9ba5", 18);
    this.burst(p.x, p.y - 30, 12, ["#ff8b99", "#ffd0d6", "#ffffff"], 180, 0.45, 2.8);
    this.updateHudNow();
    if (p.hp <= 0) { p.hp = 0; this.onPlayerDeath(); }
    return true;
  }

  onPlayerDeath() {
    if (!this.player || this.mode !== "playing") return;
    const p = this.player;
    this.state.stats.deaths = (this.state.stats.deaths || 0) + 1;
    const lost = Math.floor(p.gold * 0.1);
    p.gold -= lost;
    this._lastDeathLost = lost;
    this.pendingVictory = null; this.pendingVictoryTimer = 0;
    this.clearInput();
    p.firing = false; p.dashT = 0; p.ultT = 0; p.castAnim = 0;
    this.el.deathStats.innerHTML = '<div class="death-stat">Уровень<b>' + p.level + '</b></div>' +
      '<div class="death-stat">Искры Зари<b>' + this.getShardCount() + ' / 4</b></div>' +
      '<div class="death-stat">Потеряно золота<b>' + lost + '</b></div>';
    this.el.deathText.textContent = lost > 0 ? "Звёзды помнят дорогу. Обелиск вернёт тебя в мир — но 10% золота останется в тени." : "Звёзды помнят дорогу. Обелиск вернёт тебя в мир.";
    this.setMode("dead");
    this.showOverlay("deathScreen");
    try { this.el.btnRespawn.focus({ preventScroll: true }); } catch (e) { /* ignore */ }
    this.audio.play("playerHurt", { vol: 0.5 });
    this.saveGame(true);
  }

  respawnPlayer() {
    if (this.mode !== "dead") return;
    const p = this.player;
    if (this.boss) {
      this.boss = null;
      for (const e of this.enemies) if (e.isBoss) { e.dead = true; e.canRespawn = false; }
    }
    for (const e of this.enemies) {
      if (e.summoned) { e.dead = true; e.canRespawn = false; e.respawnAt = 0; }
    }
    this.clearEnemyProjectiles();
    this.telegraphs = [];
    this.projectiles = this.projectiles.filter((x) => x.owner === "player");
    const w = this.waystones.find((x) => x.id === this.state.lastWaystone && x.active) || this.waystones.find((x) => x.active) || this.waystones[0];
    let tx = w.x, ty = w.y + 52;
    if (!this.canStand(tx, ty)) { const q = this.terrain.findLand(w.x + 20, w.y + 70); tx = q.x; ty = q.y; }
    p.x = tx; p.y = ty; p.vx = 0; p.vy = 0; p.kbVx = 0; p.kbVy = 0;
    p.hp = p.maxHp; p.mana = p.maxMana; p.potions = Math.max(p.potions, 3);
    p.iframes = 2.2; p.dashT = 0; p.ultT = 0; p.ultFired = false; p.firing = false;
    p.element = p.element || "fire";
    this.hideOverlay("deathScreen");
    this.setMode("playing");
    this.snapCamera();
    this.revealAround(p.x, p.y, 460);
    this.updateExplorationNow();
    const r = REGION_BY_ID[this.currentRegion] || REGIONS[0];
    this.showAreaBanner("Обелиск возрождает", r.name);
    this.toast("Возрождение", "Тьма отступила", "Вы у обелиска. Силы восстановлены.", "heal");
    this.audio.play("shrine", { vol: 0.5 });
    this.showCoach("Вы возродились у обелиска. <b>Tab</b> — карта, <b>H</b> — зелье.");
    this.musicMode = null;
    this.updateMusicMode();
    this.updateHudNow();
    this.saveGame(true);
  }

  /* ============================================================
     Гибель босса и победа
     ============================================================ */

  onBossDeath(b) {
    if (!b) return;
    b.dead = true;
    const firstWin = !this.state.bossDefeated;
    const cycle = b.cycle || 1;
    const p = this.player;
    this.boss = null;
    this.focusedElite = null;
    this.telegraphs = this.telegraphs.filter((t) => t.source !== "boss" && t.source !== b);
    for (const e of this.enemies) if (e.summoned) { e.dead = true; e.canRespawn = false; e.respawnAt = 0; }
    this.clearEnemyProjectiles();
    this.state.bossDefeated = true;
    this.state.questStage = "done";
    this.state.cycle = Math.max(1, cycle + 1);
    this.state.stats.bossKills = (this.state.stats.bossKills || 0) + 1;
    this.state.stats.cycles = Math.max(this.state.stats.cycles || 0, cycle);
    const goldGain = b.gold || 180;
    p.gold += goldGain;
    p.iframes = Math.max(p.iframes, 3.5);
    p.hp = Math.min(p.maxHp, p.hp + p.maxHp * 0.25);
    p.mana = Math.min(p.maxMana, p.mana + p.maxMana * 0.45);
    this.addXp(b.xp || 420);
    const c = this.enemyCenter(b);
    this.addRing(c.x, b.y, 60, 640, "#ffe6a0", 1.2, 14);
    this.addRing(c.x, b.y, 40, 500, "#ff9a6a", 1.0, 8);
    this.addRing(c.x, b.y, 20, 380, "#b79bff", 0.8, 5);
    this.burst(c.x, c.y, 130, ["#ffe6a0", "#ff9a6a", "#b79bff", "#ffffff", "#8fe6ff"], 620, 1.8, 4.8);
    this.screenFlash = Math.max(this.screenFlash, 0.95); this.screenFlashColor = "#fff2d0";
    this.shake = Math.max(this.shake, 1.4);
    this.audio.play("explosion"); this.audio.play("reaction", { element: "storm" });
    this.pendingVictory = { first: firstWin, cycle, gold: goldGain, xp: b.xp || 420, shown: false, fightTime: Math.max(0, this.gameTime - (b.bossStartTime || this.gameTime)) };
    this.pendingVictoryTimer = 1.45;
    this.updateQuestTracker();
    this.updateNpcMarkers();
    this.updateHudNow();
    this.saveGame(true);
  }

  maybeFinishVictory() {
    if (!this.pendingVictory || this.pendingVictory.shown) return;
    if (this.mode !== "playing" || !this.player) return;
    if (this.player.pendingGifts > 0) return;
    if (this.pendingVictoryTimer > 0) return;
    this.showVictory();
  }

  showVictory() {
    const info = this.pendingVictory;
    if (!info || info.shown) return;
    info.shown = true;
    const panel = this.el.victoryScreen;
    const kicker = panel.querySelector(".panel-kicker");
    const title = panel.querySelector(".victory-title");
    const text = panel.querySelector(".victory-text");
    const note = panel.querySelector(".victory-note");
    const stats = this.el.victoryStats;
    if (info.first) {
      if (kicker) kicker.textContent = "Финал";
      if (title) title.textContent = "Заря возвращена";
      if (text) text.textContent = "Пожиратель Зари растворён в первом луче нового утра. Над Аэтеррой снова восходит солнце, а четыре Искры поют в небе.";
      if (note) note.textContent = "После победы Врата Зари открывают «Эхо Зари» — испытание с новым циклом сложности.";
    } else {
      if (kicker) kicker.textContent = "Эхо Зари";
      if (title) title.textContent = "Эхо Зари пройдено";
      if (text) text.textContent = "Цикл " + info.cycle + " пал. Пожиратель снова рассеян, но его эхо становится всё голоднее. Врата ждут нового испытания.";
      if (note) note.textContent = "Следующий цикл: " + this.state.cycle + ". Награда и сложность растут.";
    }
    const st = this.state.stats;
    stats.innerHTML = '<div class="victory-stat">Уровень<b>' + this.player.level + '</b></div>' +
      '<div class="victory-stat">Цикл<b>' + info.cycle + '</b></div>' +
      '<div class="victory-stat">Время в пути<b>' + formatTime(st.playTime) + '</b></div>' +
      '<div class="victory-stat">Золото<b>+' + info.gold + '</b></div>';
    this.setMode("victory");
    this.showOverlay("victoryScreen");
    try { this.el.btnVictoryContinue.focus({ preventScroll: true }); } catch (e) { /* ignore */ }
    this.audio.play("victory");
    this.saveGame(true);
  }

  closeVictory(toMenu) {
    if (this.mode !== "victory") return;
    this.hideOverlay("victoryScreen");
    this.pendingVictory = null;
    this.pendingVictoryTimer = 0;
    this.audio.play("ui");
    this.screenFlash = 0; this.damageFlash = 0; this.shake = 0;
    if (toMenu) { this.returnToTitle(); return; }
    this.setMode("playing");
    this.snapCamera();
    this.musicMode = null;
    this.updateMusicMode();
    this.showCoach("Врата Зари открыты для <b>Эха Зари</b>. Подойдите к центру арены и нажмите <b>F</b>, чтобы начать новый цикл.");
  }

  /* ============================================================
     Главный игровой цикл
     ============================================================ */

  update(dt) {
    if (!this.state || !this.player) return;
    this.gameTime += dt;
    this.state.stats.playTime += dt;
    this.updatePlayer(dt);
    if (this.mode !== "playing") return;
    this.updateTelegraphs(dt);
    this.updateEnemies(dt);
    if (this.mode !== "playing") return;
    this.updateProjectiles(dt);
    this.updatePickups(dt);
    this.updateEffects(dt);
    this.updateAmbient(dt);
    this.updateExploration(dt);
    if (this.mode !== "playing") return;
    // Автоматическое пробуждение Врат.
    if (!this.boss && !this.state.bossDefeated && this.state.questStage === "gate" && Math.hypot(this.player.x - WORLD.arena.x, this.player.y - WORLD.arena.y) < 380) {
      this.startBossFight(false);
    }
    this.updateInteraction();
    this.updateMusicMode();
    if (this.pendingVictory) this.pendingVictoryTimer = Math.max(0, this.pendingVictoryTimer - dt);
    if (this.player.pendingGifts > 0) {
      this.openLevelUp();
      return;
    }
    if (this.pendingVictory && !this.pendingVictory.shown && this.pendingVictoryTimer <= 0 && this.mode === "playing") {
      this.showVictory();
      return;
    }
    this.saveCooldown -= dt;
    if (this.saveCooldown <= 0) { this.saveCooldown = 9; this.saveGame(true); }
  }

  updateHudNow() {
    this.updateHUD(0);
  }

  /* ============================================================
     Отрисовка
     ============================================================ */

  worldToScreen(x, y) {
    return { x: this.W / 2 + (x - this.cam.x) * this.zoom, y: this.H / 2 + (y - this.cam.y) * this.zoom };
  }

  renderTitle() {
    const ctx = this.ctx;
    const now = performance.now();
    // На слабых устройствах снижаем частоту анимации титула, чтобы интерфейс
    // (кнопки, кодекс) оставался отзывчивым. Иллюстрация при этом не теряет качество.
    const interval = !this.titleCost ? 33 : clamp(this.titleCost * 2, 33, 260);
    if (now - this.lastTitleDraw < interval) return;
    this.lastTitleDraw = now;
    const tc = this.titleCtx, tw = this.titleCanvas.width, th = this.titleCanvas.height;
    tc.setTransform(1, 0, 0, 1, 0, 0);
    tc.globalAlpha = 1; tc.globalCompositeOperation = "source-over";
    const t0 = performance.now();
    try {
      drawTitleScene(tc, tw, th, this.visualTime);
    } catch (err) {
      console.error("Title scene failed", err);
      tc.fillStyle = "#120f33"; tc.fillRect(0, 0, tw, th);
    }
    const cost = performance.now() - t0;
    this.titleCost = this.titleCost ? this.titleCost * 0.8 + cost * 0.2 : cost;
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.globalAlpha = 1;
    ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = "high";
    ctx.drawImage(this.titleCanvas, 0, 0, this.W, this.H);
  }

  frame(ts) {
    requestAnimationFrame(this.frame);
    if (!this.lastTs) this.lastTs = ts;
    let dt = (ts - this.lastTs) / 1000;
    this.lastTs = ts;
    if (!Number.isFinite(dt) || dt < 0) dt = 0;
    dt = Math.min(dt, 0.05);
    this.visualTime += dt;
    if (this.mode === "title") { this.renderTitle(); return; }
    const titleOverlay = (this.mode === "codex" || this.mode === "confirm") && (this.codexOrigin === "title" || this.confirmReturn === "title");
    if (titleOverlay) { this.renderTitle(); return; }
    if (!this.worldReady) return;
    if (this.mode === "playing") this.update(dt);
    else if (this.mode === "dialogue") this.updateDialogue(dt);
    if (this.player) {
      if (this.fpsActive()) {
        this.fpsView.update(this.mode === "playing" ? dt : 0, this.visualTime);
      } else {
        const camDt = this.mode === "playing" ? dt : 0;
        this.updateCamera(camDt);
        this.renderWorld(dt);
      }
      this.updateHUD(dt);
    }
  }

  renderWorld(dt) {
    const ctx = this.ctx, W = this.W, H = this.H, zoom = this.zoom;
    if (!this.player || !this.state || !this.renderer) return;
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = "source-over";
    ctx.fillStyle = "#061225";
    ctx.fillRect(0, 0, W, H);
    const shakeAmt = this.settings.shake ? this.shake : 0;
    const shx = (Math.random() * 2 - 1) * shakeAmt * 11;
    const shy = (Math.random() * 2 - 1) * shakeAmt * 9;
    ctx.save();
    ctx.translate(W / 2 + shx, H / 2 + shy);
    ctx.scale(zoom, zoom);
    ctx.translate(-this.cam.x, -this.cam.y);
    const viewW = W / zoom, viewH = H / zoom;
    const view = {
      x0: this.cam.x - viewW / 2 - 80, y0: this.cam.y - viewH / 2 - 80,
      x1: this.cam.x + viewW / 2 + 80, y1: this.cam.y + viewH / 2 + 80,
    };
    this.renderer.drawGround(ctx, view, this.visualTime);
    for (const t of this.telegraphs) drawTelegraph(ctx, t, this.visualTime);

    // Собираем всё, что сортируется по Y.
    const list = [];
    const push = (o, k, yv) => {
      const yy = yv === undefined ? o.y : yv;
      if (o.x < view.x0 - 300 || o.x > view.x1 + 300 || yy < view.y0 - 450 || yy > view.y1 + 480) return;
      list.push({ k, o, y: yy });
    };
    // Деревья.
    const trees = this.renderer.getTrees(view);
    for (const t of trees) list.push({ k: "tree", o: t, y: t.y });
    // Постройки.
    for (const b of this.buildings) push(b, "building", b.baseY);
    for (const n of this.npcs) push(n, "npc");
    for (const s of this.shrines) push(s, "shrine");
    for (const w of this.waystones) push(w, "waystone");
    for (const c of this.chests) push(c, "chest");
    for (const l of this.lores) push(l, "lore");
    for (const c of this.campfires) push(c, "campfire");
    for (const p of this.pillars) push(p, "pillar");
    if (this.gate) push({ ...this.gate, y: this.gate.y }, "gate");
    if (this.treeBig) push(this.treeBig, "treeBig");
    for (const e of this.enemies) {
      if (e.dead) continue;
      const margin = e.isBoss ? 560 : 150;
      if (e.x < view.x0 - margin || e.x > view.x1 + margin || e.y < view.y0 - margin - 250 || e.y > view.y1 + margin + 350) continue;
      list.push({ k: "enemy", o: e, y: e.isBoss ? e.y : e.y });
    }
    list.push({ k: "player", o: this.player, y: this.player.y });
    list.sort((a, b) => a.y - b.y);
    for (const d of list) {
      const o = d.o;
      if (d.k === "tree") this.renderer.drawTree(ctx, o, this.visualTime);
      else if (d.k === "building") drawHouse(ctx, o, this.visualTime);
      else if (d.k === "npc") drawNpc(ctx, o, this.visualTime);
      else if (d.k === "shrine") drawShrineCrystal(ctx, o, this.visualTime, o.claimed);
      else if (d.k === "waystone") drawWaystone(ctx, o, this.visualTime);
      else if (d.k === "chest") drawChest(ctx, o, this.visualTime);
      else if (d.k === "lore") drawLoreStele(ctx, o, this.visualTime, o.read);
      else if (d.k === "campfire") drawCampfire(ctx, o, this.visualTime);
      else if (d.k === "pillar") drawPillar(ctx, o, this.visualTime);
      else if (d.k === "gate") drawGate(ctx, this.gate, this.visualTime);
      else if (d.k === "treeBig") drawDawnTree(ctx, o.x, o.y, this.visualTime);
      else if (d.k === "enemy") drawEnemy(ctx, o, this.visualTime);
      else if (d.k === "player") drawPlayer(ctx, this.player, this.visualTime);
    }

    // Подбираемые предметы.
    for (const q of this.pickups) {
      if (q.x < view.x0 - 60 || q.x > view.x1 + 60 || q.y < view.y0 - 60 || q.y > view.y1 + 60) continue;
      drawPickup(ctx, q, this.visualTime);
    }
    // Снаряды.
    for (const pr of this.projectiles) {
      if (pr.x < view.x0 - 80 || pr.x > view.x1 + 80 || pr.y < view.y0 - 80 || pr.y > view.y1 + 80) continue;
      drawProjectile(ctx, pr, this.visualTime);
    }
    // Частицы.
    this.drawParticles(ctx);
    // Эффекты (кольца, молнии, лучи, цифры).
    this.drawWorldEffects(ctx);

    ctx.restore();

    // Экранные слои.
    this.renderer.drawCloudShadows(ctx, W, H, this.cam, this.visualTime);
    this.drawLighting(ctx);
    this.drawAmbient(ctx);
    this.drawScreenOverlays(ctx);
  }

  drawParticles(ctx) {
    const pa = this.particles;
    if (!pa.length) return;
    ctx.save();
    for (let i = 0; i < pa.length; i++) {
      const p = pa[i];
      const t = clamp(p.life / p.maxLife, 0, 1);
      ctx.globalAlpha = t * 0.95;
      if (p.glow) ctx.globalCompositeOperation = "lighter"; else ctx.globalCompositeOperation = "source-over";
      ctx.fillStyle = p.color;
      if (p.shape === "spark") {
        ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.rot || Math.atan2(p.vy, p.vx));
        ctx.fillRect(-p.size * 2.2, -p.size * 0.45, p.size * 4.4, p.size * 0.9);
        ctx.restore();
      } else if (p.shape === "square") {
        ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.rot || 0);
        ctx.fillRect(-p.size, -p.size, p.size * 2, p.size * 2);
        ctx.restore();
      } else {
        ctx.beginPath(); ctx.arc(p.x, p.y, p.size, 0, TAU); ctx.fill();
      }
    }
    ctx.restore();
  }

  drawWorldEffects(ctx) {
    const time = this.visualTime;
    ctx.save();
    for (const e of this.effects) {
      if (e.type === "text") continue;
      const t = clamp(1 - e.life / e.maxLife, 0, 1);
      const fade = clamp(e.life / e.maxLife, 0, 1);
      if (e.type === "ring") {
        const rad = lerp(e.r0, e.r1, 1 - Math.pow(1 - t, 2.2));
        ctx.globalCompositeOperation = "lighter";
        ctx.globalAlpha = fade * 0.9;
        ctx.strokeStyle = e.color;
        ctx.lineWidth = Math.max(1.5, (e.width || 4) * (0.4 + fade * 0.75));
        ctx.beginPath(); ctx.arc(e.x, e.y, Math.max(1, rad), 0, TAU); ctx.stroke();
        ctx.globalAlpha = fade * 0.28;
        ctx.beginPath(); ctx.arc(e.x, e.y, Math.max(1, rad * 0.92), 0, TAU); ctx.stroke();
      } else if (e.type === "lightning") {
        ctx.globalCompositeOperation = "lighter";
        ctx.globalAlpha = fade;
        ctx.lineJoin = "round"; ctx.lineCap = "round";
        ctx.strokeStyle = e.color; ctx.lineWidth = (e.width || 3) + 3;
        ctx.beginPath();
        e.points.forEach((p, i) => { if (i === 0) ctx.moveTo(p.x, p.y); else ctx.lineTo(p.x, p.y); });
        ctx.stroke();
        ctx.strokeStyle = "#ffffff"; ctx.lineWidth = Math.max(1, (e.width || 3) * 0.4);
        ctx.stroke();
      } else if (e.type === "beam") {
        ctx.globalCompositeOperation = "lighter";
        ctx.globalAlpha = fade * 0.8;
        const h = 560;
        const g = ctx.createLinearGradient(e.x, e.y - h, e.x, e.y + 18);
        g.addColorStop(0, hexToRgba(e.color, 0)); g.addColorStop(0.55, hexToRgba(e.color, 0.45)); g.addColorStop(0.92, hexToRgba(e.color, 0.9)); g.addColorStop(1, "rgba(255,255,255,0)");
        ctx.fillStyle = g;
        ctx.beginPath(); ctx.moveTo(e.x - e.width * 0.2, e.y - h); ctx.lineTo(e.x - e.width, e.y + 16); ctx.lineTo(e.x + e.width, e.y + 16); ctx.lineTo(e.x + e.width * 0.2, e.y - h); ctx.closePath(); ctx.fill();
        ctx.globalAlpha = fade * 0.5;
        ctx.fillStyle = "#ffffff";
        ctx.beginPath(); ctx.moveTo(e.x - e.width * 0.06, e.y - h); ctx.lineTo(e.x - e.width * 0.24, e.y + 6); ctx.lineTo(e.x + e.width * 0.24, e.y + 6); ctx.lineTo(e.x + e.width * 0.06, e.y - h); ctx.closePath(); ctx.fill();
        ctx.globalAlpha = fade * 0.7;
        ctx.strokeStyle = e.color; ctx.lineWidth = 5;
        ctx.beginPath(); ctx.ellipse(e.x, e.y + 8, e.width * 1.35, e.width * 0.4, 0, 0, TAU); ctx.stroke();
      } else if (e.type === "ult") {
        ctx.globalCompositeOperation = "lighter";
        ctx.globalAlpha = fade * 0.4;
        const rg = ctx.createRadialGradient(e.x, e.y, 20, e.x, e.y, e.radius);
        rg.addColorStop(0, hexToRgba(e.color, 0.8)); rg.addColorStop(1, hexToRgba(e.color, 0));
        ctx.fillStyle = rg; ctx.beginPath(); ctx.arc(e.x, e.y, e.radius, 0, TAU); ctx.fill();
      }
    }
    ctx.globalCompositeOperation = "source-over";
    ctx.globalAlpha = 1;
    for (const e of this.effects) {
      if (e.type !== "text") continue;
      const fade = clamp(e.life / Math.min(0.35, e.maxLife), 0, 1);
      const pop = Math.min(1, (1 - e.life / e.maxLife) * 6 + 0.35);
      ctx.save();
      ctx.globalAlpha = fade;
      ctx.translate(e.x, e.y);
      ctx.scale(pop, pop);
      ctx.font = "700 " + e.size + "px 'Palatino Linotype', Georgia, serif";
      ctx.textAlign = "center"; ctx.textBaseline = "middle";
      ctx.lineJoin = "round"; ctx.lineWidth = Math.max(3, e.size * 0.28);
      ctx.strokeStyle = "rgba(4,7,15,0.88)";
      ctx.strokeText(e.text, 0, 0);
      ctx.fillStyle = e.color; ctx.fillText(e.text, 0, 0);
      ctx.restore();
    }
    ctx.restore();
  }

  drawAmbient(ctx) {
    if (!this.ambient.length) return;
    const zoom = this.zoom, W = this.W, H = this.H;
    const cam = this.cam;
    ctx.save();
    for (const p of this.ambient) {
      const sx = W / 2 + (p.x - cam.x) * zoom, sy = H / 2 + (p.y - cam.y) * zoom;
      if (sx < -30 || sx > W + 30 || sy < -30 || sy > H + 30) continue;
      const fade = clamp(p.life / 1.2, 0, 1);
      const tw = p.type === "firefly" || p.type === "star" ? 0.65 + Math.sin(this.visualTime * 2.2 + p.phase) * 0.3 : 1;
      ctx.globalAlpha = fade * tw;
      if (p.type === "petal" || p.type === "leaf") {
        ctx.save(); ctx.translate(sx, sy); ctx.rotate(p.rot); ctx.scale(1, 0.55);
        ctx.fillStyle = p.color; ctx.beginPath(); ctx.ellipse(0, 0, p.size * zoom, p.size * 1.3 * zoom, 0, 0, TAU); ctx.fill();
        ctx.restore();
      } else if (p.type === "snow") {
        ctx.fillStyle = p.color; ctx.beginPath(); ctx.arc(sx, sy, Math.max(0.7, p.size * zoom * 0.75), 0, TAU); ctx.fill();
      } else if (p.type === "ember" || p.type === "spark" || p.type === "star" || p.type === "firefly") {
        ctx.globalCompositeOperation = "lighter";
        const rr = Math.max(1.2, p.size * zoom * (p.type === "firefly" ? 1.1 : 0.9));
        ctx.fillStyle = hexToRgba(p.color, 0.18); ctx.beginPath(); ctx.arc(sx, sy, rr * 3.4, 0, TAU); ctx.fill();
        ctx.fillStyle = p.color; ctx.beginPath(); ctx.arc(sx, sy, rr, 0, TAU); ctx.fill();
        ctx.globalCompositeOperation = "source-over";
      }
    }
    ctx.restore();
  }

  collectLights() {
    const lights = [];
    const p = this.player;
    if (p) lights.push({ x: p.x, y: p.y - 30, r: 200, color: "#8fe6ff", alpha: 0.08 });
    if (this.treeBig) lights.push({ x: this.treeBig.x, y: this.treeBig.y - 130, r: 285, color: "#ffdc91", alpha: 0.11 });
    for (const l of this.buildingLights) lights.push({ x: l.x, y: l.y, r: l.r, color: l.color, alpha: 0.09 });
    for (const c of this.campfires) lights.push({ x: c.x, y: c.y - 16, r: 150, color: "#ffad66", alpha: 0.16 });
    for (const s of this.shrines) {
      const info = ELEMENTS[s.element] || ELEMENTS.fire;
      lights.push({ x: s.x, y: s.y - 108, r: s.claimed ? 270 : 150, color: info.color, alpha: s.claimed ? 0.16 : 0.07 });
    }
    for (const w of this.waystones) if (w.active) lights.push({ x: w.x, y: w.y - 95, r: 130, color: "#8fe6ff", alpha: 0.1 });
    if (this.gate) lights.push({ x: this.gate.x, y: this.gate.y - 260, r: this.gate.active ? 320 : 190, color: "#ffd88a", alpha: this.gate.active ? 0.13 : 0.04 });
    if (this.boss) lights.push({ x: this.boss.x, y: this.boss.y - 150, r: 320, color: this.boss.phase >= 3 ? "#ff9a6a" : "#b18cff", alpha: 0.2 });
    return lights;
  }

  drawLighting(ctx) {
    const info = this.getDayInfo();
    const dark = info.darkness;
    if (dark < 0.02) return;
    const W = this.W, H = this.H, zoom = this.zoom, cam = this.cam;
    const d = this.darkCtx;
    const dc = this.el.darkCanvas;
    d.setTransform(1, 0, 0, 1, 0, 0);
    d.globalCompositeOperation = "source-over";
    d.clearRect(0, 0, W, H);
    d.fillStyle = "rgba(5, 9, 27, " + (dark * 0.74).toFixed(3) + ")";
    d.fillRect(0, 0, W, H);
    d.globalCompositeOperation = "destination-out";
    const lights = this.collectLights();
    for (const l of lights) {
      const sx = W / 2 + (l.x - cam.x) * zoom, sy = H / 2 + (l.y - cam.y) * zoom;
      const rr = l.r * zoom;
      if (sx < -rr || sx > W + rr || sy < -rr || sy > H + rr) continue;
      const g = d.createRadialGradient(sx, sy, rr * 0.05, sx, sy, rr);
      g.addColorStop(0, "rgba(0,0,0,0.95)"); g.addColorStop(0.48, "rgba(0,0,0,0.72)"); g.addColorStop(1, "rgba(0,0,0,0)");
      d.fillStyle = g; d.beginPath(); d.arc(sx, sy, rr, 0, TAU); d.fill();
    }
    d.globalCompositeOperation = "source-over";
    ctx.drawImage(dc, 0, 0, W, H);
    // Цветные ореолы.
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    for (const l of lights) {
      if (!l.color) continue;
      const sx = W / 2 + (l.x - cam.x) * zoom, sy = H / 2 + (l.y - cam.y) * zoom;
      const rr = l.r * zoom * 0.8;
      if (sx < -rr || sx > W + rr || sy < -rr || sy > H + rr) continue;
      const g = ctx.createRadialGradient(sx, sy, 0, sx, sy, rr);
      g.addColorStop(0, hexToRgba(l.color, (l.alpha || 0.1) * dark)); g.addColorStop(0.55, hexToRgba(l.color, (l.alpha || 0.1) * dark * 0.45)); g.addColorStop(1, hexToRgba(l.color, 0));
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(sx, sy, rr, 0, TAU); ctx.fill();
    }
    ctx.restore();
  }

  drawScreenOverlays(ctx) {
    const W = this.W, H = this.H, p = this.player;
    // Виньетка.
    let g = ctx.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.34, W / 2, H / 2, Math.max(W, H) * 0.78);
    g.addColorStop(0, "rgba(0,0,0,0)"); g.addColorStop(0.7, "rgba(2,5,13,0.12)"); g.addColorStop(1, "rgba(2,5,13,0.5)");
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
    if (p && p.hp > 0 && p.hp / p.maxHp < 0.3) {
      const a = (0.13 + Math.sin(this.visualTime * 4) * 0.05) * (1 - p.hp / p.maxHp);
      g = ctx.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.28, W / 2, H / 2, Math.max(W, H) * 0.72);
      g.addColorStop(0, "rgba(120,14,30,0)"); g.addColorStop(1, "rgba(150,18,38," + a.toFixed(3) + ")");
      ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
    }
    if (this.damageFlash > 0.01) {
      const a = clamp(this.damageFlash, 0, 1) * 0.42;
      g = ctx.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.22, W / 2, H / 2, Math.max(W, H) * 0.72);
      g.addColorStop(0, "rgba(150,10,30,0)"); g.addColorStop(1, "rgba(180,20,40," + a.toFixed(3) + ")");
      ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
    }
    if (this.screenFlash > 0.005) {
      ctx.save();
      ctx.globalAlpha = clamp(this.screenFlash, 0, 1) * 0.72;
      ctx.fillStyle = this.screenFlashColor || "#fff4d6";
      ctx.fillRect(0, 0, W, H);
      ctx.restore();
    }
  }

  updateHUD(dt = 0) {
    if (!this.player || !this.state) return;
    if (this.el.hud.classList.contains("hidden")) return;
    const p = this.player;
    this.el.levelValue.textContent = p.level;
    this.el.hpFill.style.width = clamp((p.hp / p.maxHp) * 100, 0, 100).toFixed(1) + "%";
    this.el.manaFill.style.width = clamp((p.mana / p.maxMana) * 100, 0, 100).toFixed(1) + "%";
    this.el.hpText.textContent = Math.ceil(p.hp) + " / " + p.maxHp;
    this.el.manaText.textContent = Math.floor(p.mana) + " / " + p.maxMana;
    if (this.el.xpFill) {
      const xp = p.level >= MAX_LEVEL ? 1 : clamp(p.xp / p.xpNext, 0, 1);
      this.el.xpFill.style.width = (xp * 100).toFixed(1) + "%";
    }
    this.el.goldValue.textContent = p.gold;
    this.el.potionValue.textContent = p.potions;
    this.el.resonanceFill.style.width = clamp(p.resonance, 0, 100).toFixed(1) + "%";
    this.el.resonanceValue.textContent = Math.floor(p.resonance);
    if (this.el.abilityPotions) this.el.abilityPotions.textContent = p.potions;
    // Перезарядки.
    for (const [key, value] of [["q", p.qCd], ["e", p.eCd]]) {
      const cel = this.cooldownEls[key];
      if (!cel) continue;
      const btn = cel.closest(".ability-btn");
      if (value > 0.05) {
        cel.textContent = value < 1 ? value.toFixed(1) : Math.ceil(value);
        if (btn) btn.classList.add("has-cooldown");
      } else {
        cel.textContent = "";
        if (btn) btn.classList.remove("has-cooldown");
      }
    }
    const rBtn = this.abilityButtons.find((b) => b.dataset.skill === "r");
    if (rBtn) rBtn.classList.toggle("ready", p.resonance >= 100);
    const hBtn = this.abilityButtons.find((b) => b.dataset.skill === "h");
    if (hBtn) hBtn.classList.toggle("empty", p.potions <= 0);
    // Полосы босса и элиты.
    const inBossFight = !!(this.boss && !this.boss.dead);
    document.body.classList.toggle("boss-fight", inBossFight);
    this.el.questTracker.classList.toggle("hidden", inBossFight);
    if (inBossFight) {
      this.el.bossBar.classList.remove("hidden");
      this.el.eliteBar.classList.add("hidden");
      this.el.bossFill.style.width = clamp((this.boss.hp / this.boss.maxHp) * 100, 0, 100).toFixed(1) + "%";
      this.el.bossPhase.textContent = this.boss.phase === 3 ? "Фаза III" : this.boss.phase === 2 ? "Фаза II" : "Фаза I";
    } else {
      this.el.bossBar.classList.add("hidden");
      if (this.focusedElite && !this.focusedElite.dead) {
        this.el.eliteBar.classList.remove("hidden");
        this.el.eliteName.textContent = this.focusedElite.name;
        this.el.eliteFill.style.width = clamp((this.focusedElite.hp / this.focusedElite.maxHp) * 100, 0, 100).toFixed(1) + "%";
      } else this.el.eliteBar.classList.add("hidden");
    }
    const reg = REGION_BY_ID[this.currentRegion] || REGIONS[0];
    if (this._hudRegion !== reg.id) {
      this._hudRegion = reg.id;
      this.el.regionLabel.textContent = reg.name;
    }
    const day = this.getDayInfo();
    this.el.clockLabel.textContent = day.label;
    this._hudDay = day;
    // Мини-карта.
    this.minimapCooldown -= dt;
    if (this.minimapCooldown <= 0) { this.minimapCooldown = 0.085; this.drawMinimap(); }
  }

  drawMinimap() {
    const canvas = this.el.minimap, ctx = canvas.getContext("2d");
    const S = canvas.width;
    const p = this.player, viewR = 1280;
    ctx.save();
    ctx.clearRect(0, 0, S, S);
    ctx.beginPath(); ctx.roundRect(0, 0, S, S, 24); ctx.clip();
    ctx.fillStyle = "#0a2038"; ctx.fillRect(0, 0, S, S);
    if (this.renderer) {
      const ms = this.renderer.mapCanvas.width / WORLD_SIZE;
      ctx.imageSmoothingEnabled = true;
      ctx.drawImage(this.renderer.mapCanvas, (p.x - viewR) * ms, (p.y - viewR) * ms, viewR * 2 * ms, viewR * 2 * ms, 0, 0, S, S);
    }
    // Туман.
    const cellPx = (MAP_CELL / viewR) * (S / 2);
    const cy = Math.floor(p.y / MAP_CELL), cx = Math.floor(p.x / MAP_CELL);
    const rad = Math.ceil(viewR / MAP_CELL) + 1;
    for (let iy = cy - rad; iy <= cy + rad; iy++) {
      for (let ix = cx - rad; ix <= cx + rad; ix++) {
        if (ix < 0 || iy < 0 || ix >= MAP_CELLS || iy >= MAP_CELLS) continue;
        if (this.state.discovered[iy * MAP_CELLS + ix]) continue;
        const mx = (ix + 0.5) * MAP_CELL, my = (iy + 0.5) * MAP_CELL;
        const sx = S / 2 + (mx - p.x) / viewR * (S / 2), sy = S / 2 + (my - p.y) / viewR * (S / 2);
        ctx.fillStyle = "rgba(4,7,17,0.86)";
        ctx.fillRect(sx - cellPx / 2 - 0.5, sy - cellPx / 2 - 0.5, cellPx + 1, cellPx + 1);
      }
    }
    const k = S / 2 / viewR;
    const toMin = (wx, wy) => ({ x: S / 2 + (wx - p.x) * k, y: S / 2 + (wy - p.y) * k, d: Math.hypot(wx - p.x, wy - p.y) });
    // Обелиски.
    for (const w of this.waystones) {
      const m = toMin(w.x, w.y);
      if (m.d > viewR || (!w.active && !this.isDiscovered(w.x, w.y))) continue;
      ctx.beginPath(); ctx.arc(m.x, m.y, w.active ? 7 : 5, 0, TAU);
      ctx.fillStyle = w.active ? "#8fe6ff" : "#4b5674"; ctx.fill();
      ctx.strokeStyle = "rgba(4,8,18,0.9)"; ctx.lineWidth = 3; ctx.stroke();
      if (w.active) { ctx.strokeStyle = "rgba(143,230,255,0.5)"; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(m.x, m.y, 11, 0, TAU); ctx.stroke(); }
    }
    // Святилища.
    for (const s of this.shrines) {
      const m = toMin(s.x, s.y);
      if (m.d > viewR) continue;
      ctx.save(); ctx.translate(m.x, m.y); ctx.rotate(Math.PI / 4);
      ctx.fillStyle = s.claimed ? ELEMENTS[s.element].color : "rgba(9,13,28,0.9)";
      ctx.strokeStyle = ELEMENTS[s.element].color; ctx.lineWidth = 3;
      ctx.fillRect(-7, -7, 14, 14); ctx.strokeRect(-7, -7, 14, 14);
      ctx.restore();
    }
    // Врата.
    const gm = toMin(WORLD.arena.x, WORLD.arena.y);
    if (gm.d < viewR) {
      ctx.save(); ctx.translate(gm.x, gm.y);
      ctx.fillStyle = this.getShardCount() >= 4 ? "#ffd88a" : "#ff7d88";
      ctx.strokeStyle = "rgba(4,8,18,0.9)"; ctx.lineWidth = 3;
      ctx.beginPath();
      for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4, rr = i % 2 ? 4 : 10; ctx.lineTo(Math.cos(a) * rr, Math.sin(a) * rr); }
      ctx.closePath(); ctx.fill(); ctx.stroke(); ctx.restore();
    }
    // Деревня.
    const hm = toMin(WORLD.plaza.x, WORLD.plaza.y);
    if (hm.d < viewR) {
      ctx.beginPath(); ctx.arc(hm.x, hm.y, 7, 0, TAU); ctx.fillStyle = "#fff1d0"; ctx.fill();
      ctx.strokeStyle = "rgba(4,8,18,0.9)"; ctx.lineWidth = 3; ctx.stroke();
    }
    // Босс.
    if (this.boss) {
      const bm = toMin(this.boss.x, this.boss.y);
      if (bm.d < viewR) {
        ctx.beginPath(); ctx.arc(bm.x, bm.y, 11 + Math.sin(this.visualTime * 5) * 2, 0, TAU);
        ctx.fillStyle = "#ff7a86"; ctx.fill(); ctx.strokeStyle = "#fff0d0"; ctx.lineWidth = 3; ctx.stroke();
      }
    }
    // Игрок.
    ctx.save(); ctx.translate(S / 2, S / 2); ctx.rotate((p.aim || 0) + Math.PI / 2);
    ctx.fillStyle = "#ffe6a3"; ctx.strokeStyle = "#1a1206"; ctx.lineWidth = 4;
    ctx.beginPath(); ctx.moveTo(0, -17); ctx.lineTo(11, 12); ctx.lineTo(0, 6); ctx.lineTo(-11, 12); ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.restore();
    ctx.restore();
  }

}

// Точка входа.
window.addEventListener("DOMContentLoaded", () => {
  window.__AETHERIA__ = new Game();
});
