/* ============================================================
   СЕКТОР 17: Эхо Гелиоса — игровая логика.
   Мир, игрок, бой, ИИ, аномалии, Выбросы, квесты, торговля,
   крафт, сохранения, достижения и связка с UI/аудио/рендером.
   ============================================================ */

import {
  TAU, clamp, clamp01, lerp, dist, dist2, angleTo, angleDiff, angleLerp,
  randRange, chance, pick, hashString, mulberry32, safeStorageGet, safeStorageSet,
  safeStorageRemove, deepClone, uid, clockString, periodOfDay, fmtMoney, fmtInt,
  SAVE_KEY, SETTINGS_KEY, RECORDS_KEY, WORLD_SIZE, SAVE_VERSION,
  KEYBINDS_KEY, DEFAULT_KEYBINDS, KEYBIND_ACTIONS, KEYBIND_GROUPS,
  formatKeyCode, isBindableCode,
} from "./core.js";
import {
  GAME_INFO, GAMEPLAY, START_LOADOUT, START_POSITION, REGIONS, POIS, ITEMS,
  ENEMIES, ANOMALIES, FACTIONS, NPCS, RECIPES, UPGRADES, WEAPON_UPGRADES,
  getUpgradeCost, WEATHER, WEATHER_ORDER, DIFFICULTIES, PERKS, TIPS, BARKS,
  BOSS_SPAWNS, REGION_ENEMIES, REPUTATION, POI_ICONS,
} from "./data.js";
import {
  QUESTS, INTRO, ENDINGS, ENDING_CHOICES, CODEX, NPC_GREETINGS,
  RADIO_MESSAGES, DAILY_QUESTS,
} from "./story.js";
import { World } from "./world.js";
import { Renderer } from "./art.js";
import { AudioEngine } from "./audio.js";

const DEFAULT_SETTINGS = {
  master: 0.85,
  music: 0.55,
  sfx: 0.85,
  screenShake: true,
  grain: true,
  damageNumbers: true,
  difficulty: "normal",
  showFps: false,
  autoAim: true,
};

const FOG_COLS = 64;
const FOG_ROWS = 64;
const FOG_CELL = WORLD_SIZE / FOG_COLS;
const INVULN_ON_HIT = 0.18;
const AUTOSAVE_EVERY = 22;

/* ---------- утилиты ---------- */

function xpForLevel(level) {
  return 120 + (level - 1) * 80;
}
function normalizeAngle(a) {
  a = a % TAU;
  if (a > Math.PI) a -= TAU;
  if (a < -Math.PI) a += TAU;
  return a;
}
function segCircle(x1, y1, x2, y2, cx, cy, r) {
  const dx = x2 - x1, dy = y2 - y1;
  const fx = x1 - cx, fy = y1 - cy;
  const a = dx * dx + dy * dy;
  if (a < 1e-8) return fx * fx + fy * fy <= r * r ? 0 : -1;
  const b = 2 * (fx * dx + fy * dy);
  const c = fx * fx + fy * fy - r * r;
  let disc = b * b - 4 * a * c;
  if (disc < 0) return -1;
  disc = Math.sqrt(disc);
  const t1 = (-b - disc) / (2 * a);
  const t2 = (-b + disc) / (2 * a);
  if (t1 >= 0 && t1 <= 1) return t1;
  if (t2 >= 0 && t2 <= 1) return t2;
  return -1;
}
function angleOfDir(dx, dy) { return Math.atan2(dy, dx); }
function stepPos(x, y, angle, speed, dt) {
  return { x: x + Math.cos(angle) * speed * dt, y: y + Math.sin(angle) * speed * dt };
}

/* ============================================================
   Игра
   ============================================================ */

export class Game {
  constructor() {
    this.canvas = null;
    this.renderer = null;
    this.ui = null;
    this.audio = new AudioEngine();
    this.world = null;
    this.state = null;
    this.enemies = [];
    this.anomalies = [];
    this.artifacts = [];
    this.npcs = [];
    this.containers = new Map();
    this.consoles = [];
    this.herbs = [];
    this.projectiles = [];
    this.bolts = [];
    this.particles = [];
    this.damageNumbers = [];
    this.aoes = [];
    this.rings = [];
    this.speechBubbles = [];
    this.lootVisuals = [];
    this.activeBoss = null;
    this.mode = "boot";
    this.settings = { ...DEFAULT_SETTINGS };
    this.input = {
      keys: new Set(),
      mouse: { x: 0, y: 0, down: false, right: false, buttons: new Set() },
      touch: { active: false, moveX: 0, moveY: 0, aimX: 0, aimY: 0, firing: false },
      gamepad: null,
      moving: false,
      sprinting: false,
    };
    this.keybinds = { ...DEFAULT_KEYBINDS };
    this._codeToAction = {};
    this.loadKeybinds();
    this.aim = { x: 0, y: 0, angle: 0 };
    this.visualTime = 0;
    this.playTime = 0;
    this.shake = 0;
    this.hurtFlash = 0;
    this.muzzleFlash = 0;
    this.muzzlePos = { x: 0, y: 0, angle: 0 };
    this.noise = 0;
    this.detectorBeepT = 0;
    this.dodgeT = 0;
    this.dodgeCd = 0;
    this.stepT = 0;
    this.autoSaveT = 0;
    this.radioT = 70;
    this.barkT = 16;
    this.spawnT = 2.5;
    this.discoverT = 0;
    this.visitedT = 0;
    this.bossRespawnT = 0;
    this.waveRespawnT = 0;
    this.weatherLeft = 110;
    this.emissionSheltered = false;
    this.emissionWasActive = false;
    this.trackerCache = null;
    this.detectorCache = { signal: 0, anomaly: null, artifactNear: false, artifact: null, label: "Тишина" };
    this.nearInteract = null;
    this.lastPrompt = null;
    this.currentNpcId = null;
    this.tradeNpcId = null;
    this.activeLootId = null;
    this.activeCamp = null;
    this.dialogueResolve = null;
    this.lastCamp = { x: 49.5, y: 266.5, poiId: "base_rubezh" };
    this.flags = {};
    this.autoStart = false;
    this.fpsSmooth = 60;
    this._last = 0;
    this._frame = this.frame.bind(this);
    this._savedThisRun = false;
    this._bound = false;
    this.endingId = null;
    this.pendingTalkNpc = null;
    this._advanceDepth = 0;
    this._t = 0;
    this.initialized = false;
  }

  /* ---------------- инициализация ---------------- */

  init() {
    this.loadSettings();
    this.canvas = document.getElementById("game");
    if (this.canvas) {
      this.renderer = new Renderer(this.canvas, this);
    }
    this.bindInput();
    this.bindGlobal();
    this.mode = "title";
    window.__sector17 = this;
    this.initialized = true;
    this._last = performance.now();
    requestAnimationFrame(this._frame);
    // Звук — только после жеста пользователя.
    const unlock = () => {
      this.audio.unlock?.().then?.(() => {}).catch?.(() => {});
      if (this.mode === "title") this.audio.setScene?.("title");
      window.removeEventListener("pointerdown", unlock);
      window.removeEventListener("keydown", unlock);
    };
    window.addEventListener("pointerdown", unlock, { passive: true });
    window.addEventListener("keydown", unlock);
  }

  attachUI(ui) {
    this.ui = ui;
  }

  bindGlobal() {
    this._onKeyDown = (e) => this.onKeyDown(e);
    this._onKeyUp = (e) => this.onKeyUp(e);
    this._onMouseMove = (e) => this.onMouseMove(e);
    this._onMouseDown = (e) => this.onMouseDown(e);
    this._onMouseUp = (e) => this.onMouseUp(e);
    this._onWheel = (e) => this.onWheel(e);
    this._onBlur = () => this.clearInput();
    this._onResize = () => this.renderer?.resize?.();
    window.addEventListener("keydown", this._onKeyDown);
    window.addEventListener("keyup", this._onKeyUp);
    window.addEventListener("blur", this._onBlur);
    window.addEventListener("resize", this._onResize);
    if (this.canvas) {
      this.canvas.addEventListener("mousemove", this._onMouseMove);
      this.canvas.addEventListener("mousedown", this._onMouseDown);
      window.addEventListener("mouseup", this._onMouseUp);
      this.canvas.addEventListener("contextmenu", (e) => e.preventDefault());
      this.canvas.addEventListener("wheel", this._onWheel, { passive: false });
    }
  }

  bindInput() { this._bound = true; }

  clearInput() {
    this.input.keys.clear();
    this.input.mouse.buttons.clear();
    this.input.mouse.down = false;
    this.input.mouse.right = false;
    this.input.touch.moveX = 0;
    this.input.touch.moveY = 0;
    this.input.touch.aimX = 0;
    this.input.touch.aimY = 0;
    this.input.touch.firing = false;
    this.input.moving = false;
    this.input.sprinting = false;
  }

  /* ---------------- настройки ---------------- */

  loadSettings() {
    const saved = safeStorageGet(SETTINGS_KEY, null);
    this.settings = { ...DEFAULT_SETTINGS, ...(saved && typeof saved === "object" ? saved : {}) };
    this.applySettings();
  }

  applySettings() {
    const s = this.settings;
    this.audio.setVolumes?.({ master: s.master, music: s.music, sfx: s.sfx });
  }

  setSetting(key, value) {
    this.settings[key] = value;
    safeStorageSet(SETTINGS_KEY, this.settings);
    if (key === "master" || key === "music" || key === "sfx") this.applySettings();
    if (key === "difficulty") {
      this.toast("Сложность изменена. Новые враги и Выбросы учтут её.", "info");
    }
    return true;
  }

  /* ---------------- раскладка управления ---------------- */

  loadKeybinds() {
    const saved = safeStorageGet(KEYBINDS_KEY, null);
    const src = saved && typeof saved === "object" && !Array.isArray(saved) ? saved : {};
    const binds = {};
    const used = new Set();
    const allDefaults = KEYBIND_ACTIONS.map((a) => a.default);
    for (const a of KEYBIND_ACTIONS) {
      let code = typeof src[a.id] === "string" && isBindableCode(src[a.id]) && !used.has(src[a.id]) ? src[a.id] : null;
      if (!code) {
        const fallback = [a.default, ...allDefaults].find((c) => isBindableCode(c) && !used.has(c));
        code = fallback || a.default;
      }
      binds[a.id] = code;
      used.add(code);
    }
    this.keybinds = binds;
    this._rebuildKeymap();
    return this.keybinds;
  }

  _rebuildKeymap() {
    const map = {};
    for (const a of KEYBIND_ACTIONS) {
      const code = this.keybinds[a.id];
      if (code) map[code] = a.id;
    }
    this._codeToAction = map;
  }

  saveKeybinds() {
    safeStorageSet(KEYBINDS_KEY, this.keybinds);
  }

  getKeybind(action) {
    return this.keybinds?.[action] || DEFAULT_KEYBINDS[action] || null;
  }

  getKeybinds() { return { ...this.keybinds }; }

  getKeybindInfo() {
    return {
      groups: KEYBIND_GROUPS,
      actions: KEYBIND_ACTIONS.map((a) => ({
        id: a.id, group: a.group, label: a.label, hint: a.hint,
        code: this.keybinds[a.id], keyLabel: formatKeyCode(this.keybinds[a.id]),
      })),
      fixed: [
        { keys: "Esc", label: "Пауза / закрыть окно" },
        { keys: "Enter", label: "Диалог: далее / подтвердить" },
        { keys: "1–9", label: "Диалог: выбор ответа" },
        { keys: "Колесо", label: "Сменить оружие" },
        { keys: "ПКМ", label: "Удар ножом, пока кнопка не занята другим действием" },
      ],
      movementNote: "Движение теперь по экрану: вверх — строго вверх, вниз — вниз, влево/вправо — по горизонтали. Диагонали — комбинации клавиш; скорость в мире одинаковая. Стрелки работают как запасные, пока не назначены на другое действие.",
    };
  }

  /**
   * Назначить действие на клавишу/кнопку мыши.
   * Если код уже занят другим действием — раскладки меняются местами.
   */
  setKeybind(action, code) {
    const meta = KEYBIND_ACTIONS.find((a) => a.id === action);
    if (!meta) return { ok: false, message: "Неизвестное действие" };
    if (code === "Escape") return { ok: false, message: "Esc зарезервирован: пауза и закрытие окон" };
    if (!isBindableCode(code)) return { ok: false, message: "Эту клавишу нельзя назначить" };
    const prev = this.keybinds[action];
    if (prev === code) return { ok: true, message: "Без изменений", swappedWith: null, keybinds: { ...this.keybinds } };
    const conflict = KEYBIND_ACTIONS.find((a) => a.id !== action && this.keybinds[a.id] === code) || null;
    this.keybinds[action] = code;
    if (conflict) this.keybinds[conflict.id] = prev;
    this._rebuildKeymap();
    this.saveKeybinds();
    const label = formatKeyCode(code);
    const message = conflict
      ? `«${meta.label}» → ${label}, «${conflict.label}» → ${formatKeyCode(prev)}`
      : `«${meta.label}» → ${label}`;
    return { ok: true, message, swappedWith: conflict ? conflict.id : null, keybinds: { ...this.keybinds } };
  }

  resetKeybinds() {
    this.keybinds = { ...DEFAULT_KEYBINDS };
    this._rebuildKeymap();
    this.saveKeybinds();
    return { ok: true, message: "Раскладка сброшена по умолчанию", keybinds: { ...this.keybinds } };
  }

  actionForCode(code) { return this._codeToAction?.[code] || null; }

  /** Удерживается ли действие (клавиша, кнопка мыши или запасной алиас). */
  isActionHeld(action) {
    const binding = this.getKeybind(action);
    if (!binding) return false;
    if (binding.startsWith("Mouse")) {
      if (this.input.mouse.buttons.has(binding)) return true;
      // Совместимость с внешними сценариями/старым API, которые жмут mouse.down напрямую.
      if (binding === "Mouse0" && this.input.mouse.down) return true;
      if (binding === "Mouse2" && this.input.mouse.right) return true;
      return false;
    }
    if (this.input.keys.has(binding)) return true;
    // Запасные алиасы: работают, только пока код не назначен другому действию.
    let alias = null;
    if (action === "sprint" && binding === "ShiftLeft") alias = "ShiftRight";
    else if (action === "moveUp") alias = "ArrowUp";
    else if (action === "moveDown") alias = "ArrowDown";
    else if (action === "moveLeft") alias = "ArrowLeft";
    else if (action === "moveRight") alias = "ArrowRight";
    return !!(alias && !this._codeToAction[alias] && this.input.keys.has(alias));
  }

  /**
   * Экранный вектор движения → мировой.
   * Проекция: screenX = (wx - wy) * 32, screenY = (wx + wy) * 16.
   * Обратно: wx = sx/64 + sy/32, wy = sy/32 - sx/64.
   * W (экран вверх) даёт строго вертикальное движение по экрану.
   */
  getMoveInput() {
    let sx = 0, sy = 0;
    if (this.isActionHeld("moveUp")) sy -= 1;
    if (this.isActionHeld("moveDown")) sy += 1;
    if (this.isActionHeld("moveLeft")) sx -= 1;
    if (this.isActionHeld("moveRight")) sx += 1;
    const t = this.input.touch;
    if (t.active) { sx += t.moveX || 0; sy += t.moveY || 0; }
    let mag = Math.hypot(sx, sy);
    if (mag > 1) { sx /= mag; sy /= mag; mag = 1; }
    let wx = sx / 64 + sy / 32;
    let wy = sy / 32 - sx / 64;
    const wl = Math.hypot(wx, wy);
    if (wl > 1e-6) { wx /= wl; wy /= wl; } else { wx = 0; wy = 0; }
    return { sx, sy, wx, wy, mag };
  }

  /* ---------------- ввод ---------------- */

  onKeyDown(e) {
    const code = e.code;
    if (this.mode === "title" || this.mode === "intro") return;
    if (e.target && /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName)) return;
    if (this.ui?.isModalOpen?.()) return;
    if (this.mode !== "playing") return;
    const action = this.actionForCode(code);
    const heldAction = action === "moveUp" || action === "moveDown" || action === "moveLeft" || action === "moveRight" || action === "sprint" || action === "fire";
    if (action || code === "Escape" || code.startsWith("Arrow") || code === "Tab" || code === "Space") e.preventDefault();
    if (e.repeat) return;
    this.input.keys.add(code);
    if (code === "Escape") { this.openPda("pause"); return; }
    if (action && !heldAction) this.performAction(action);
  }

  onKeyUp(e) {
    this.input.keys.delete(e.code);
  }

  onMouseMove(e) {
    const r = this.canvas?.getBoundingClientRect?.();
    if (!r) return;
    this.input.mouse.x = e.clientX - r.left;
    this.input.mouse.y = e.clientY - r.top;
  }

  onMouseDown(e) {
    if (this.mode !== "playing" || this.ui?.isModalOpen?.()) return;
    const code = e.button === 0 ? "Mouse0" : e.button === 1 ? "Mouse1" : e.button === 2 ? "Mouse2" : null;
    if (!code) return;
    if (e.cancelable) e.preventDefault?.();
    this.audio.unlock?.();
    this.input.mouse.buttons.add(code);
    if (e.button === 0) this.input.mouse.down = true;
    if (e.button === 2) this.input.mouse.right = true;
    const action = this.actionForCode(code);
    if (action) {
      if (action !== "fire" && action !== "sprint" && !action.startsWith("move")) this.performAction(action);
    } else if (e.button === 2) {
      // ПКМ дублирует удар ножом, пока не назначена на другое действие.
      this.meleeAttack();
    }
  }

  onMouseUp(e) {
    const code = e.button === 0 ? "Mouse0" : e.button === 1 ? "Mouse1" : e.button === 2 ? "Mouse2" : null;
    if (code) this.input.mouse.buttons.delete(code);
    if (e.button === 0) this.input.mouse.down = false;
    if (e.button === 2) this.input.mouse.right = false;
  }

  performAction(action) {
    if (this.mode !== "playing" || this.ui?.isModalOpen?.()) return;
    switch (action) {
      case "dodge": this.dodge(); break;
      case "melee": this.meleeAttack(); break;
      case "reload": this.reload(); break;
      case "bolt": this.throwBolt(); break;
      case "interact": this.interact(); break;
      case "flashlight": this.toggleFlashlight(); break;
      case "weapon1": this.switchWeapon(0); break;
      case "weapon2": this.switchWeapon(1); break;
      case "quickMedkit": this.useQuickItem("medkit"); break;
      case "quickBandage": this.useQuickItem("bandage"); break;
      case "quickAntirad": this.useQuickItem("antirad"); break;
      case "quickEnergy": this.useQuickItem("energy"); break;
      case "map": case "pda": this.openPda("map"); break;
      case "journal": this.openPda("journal"); break;
      case "inventory": this.openPda("inventory"); break;
      case "skills": this.openPda("skills"); break;
      case "codex": this.openPda("codex"); break;
      default: break;
    }
  }

  onWheel(e) {
    if (this.mode !== "playing" || this.ui?.isModalOpen?.()) return;
    e.preventDefault();
    if (e.deltaY > 0) this.switchWeapon(1);
    else this.switchWeapon(0);
  }

  openPda(tab) {
    if (this.mode !== "playing") return;
    this.ui?.openPanel?.(tab === "pause" ? "pause" : tab);
  }

  toggleFlashlight() {
    if (this.mode !== "playing" || !this.state) return;
    this.state.player.flashlight = !this.state.player.flashlight;
    this.audio.play?.("flashlight");
  }

  /* ---------------- сохранения/настройки ---------------- */

  safeToast(text, kind = "info") {
    try { this.ui?.toast?.(text, kind); } catch (e) { console.warn("toast", e); }
  }

  sfx(name, opts) {
    try { this.audio.play?.(name, opts); } catch (e) { /* ignore */ }
  }

  hasSave() {
    return !!safeStorageGet(SAVE_KEY, null);
  }

  getSaveInfo() {
    const raw = safeStorageGet(SAVE_KEY, null);
    if (!raw || typeof raw !== "object") return null;
    try {
      const p = raw.player || {};
      const w = raw.world || {};
      const t = raw.time || {};
      const lastCamp = w.lastCamp || {};
      let location = "Сектор 17";
      let best = 1e9;
      for (const poi of POIS) {
        const d = dist(p.x || 0, p.y || 0, poi.x, poi.y);
        if (d < best) { best = d; location = poi.name; }
      }
      return {
        day: t.day || 1,
        time: clockString(t.clock != null ? t.clock : 8),
        location,
        level: p.level || 1,
        money: p.money || 0,
        savedAt: raw.savedAt || null,
        ending: raw.ending || null,
        playTime: raw.playTime || 0,
      };
    } catch (e) {
      return null;
    }
  }

  serializeState() {
    const st = deepClone({
      ...this.state,
      world: {
        ...this.state.world,
        visited: Array.from(this.state.world.visited || []),
        fogCells: Array.from(this.state.world.visited || []),
        containers: Object.fromEntries(Array.from(this.containers.entries()).map(([id, c]) => [id, { items: c.items.map((it) => ({ ...it })), dynamic: !!c.dynamic }])),
        waypoint: this.state.world.waypoint || null,
      },
    });
    return {
      version: SAVE_VERSION,
      seed: this.state.seed,
      savedAt: new Date().toISOString(),
      playTime: this.state.playTime,
      time: st.time,
      player: st.player,
      equipment: st.equipment,
      upgrades: st.upgrades,
      inventory: st.inventory,
      stash: st.stash,
      quests: st.quests,
      trackedQuest: st.trackedQuest,
      factions: st.factions,
      flags: st.flags,
      world: st.world,
      codexUnlocked: st.codexUnlocked,
      stats: st.stats,
      ending: st.ending,
      lastCamp: this.lastCamp,
      weatherLeft: this.weatherLeft,
      radioIndex: this.radioIndex || 0,
      daily: st.daily || null,
    };
  }

  saveGame(manual = false) {
    if (!this.state || !["playing", "ending", "paused"].includes(this.mode)) return false;
    try {
      const data = this.serializeState();
      const ok = safeStorageSet(SAVE_KEY, data);
      if (ok) {
        this.state.savedAt = data.savedAt;
        if (manual) this.safeToast("Сохранено", "success");
        this.sfx("ui_confirm");
      } else if (manual) {
        this.safeToast("Не удалось сохранить: хранилище недоступно", "danger");
      }
      return ok;
    } catch (e) {
      console.error("save failed", e);
      if (manual) this.safeToast("Ошибка сохранения", "danger");
      return false;
    }
  }

  loadGame() {
    const raw = safeStorageGet(SAVE_KEY, null);
    if (!raw || typeof raw !== "object") {
      this.safeToast("Сохранение не найдено", "warn");
      return false;
    }
    try {
      const seed = raw.seed || 2027;
      // Мир пересобирается детерминированно: нужен и при загрузке с титула.
      this.world = new World(seed);
      this.state = this.createBaseState(seed);
      const st = this.state;
      st.time = { ...st.time, ...(raw.time || {}) };
      st.player = { ...st.player, ...(raw.player || {}) };
      st.equipment = { ...st.equipment, ...(raw.equipment || {}) };
      // Совместимость: weapons могут прийти как id-строки или объекты.
      if (Array.isArray(st.equipment.weapons)) {
        st.equipment.weapons = st.equipment.weapons.map((w, i) => {
          if (!w) return null;
          if (typeof w === "string") return { id: w, mag: ITEMS[w]?.magSize || 0 };
          return { id: w.id, mag: w.mag != null ? w.mag : (ITEMS[w.id]?.magSize || 0) };
        }).slice(0, 2);
        while (st.equipment.weapons.length < 2) st.equipment.weapons.push(null);
      }
      st.upgrades = raw.upgrades || {};
      st.inventory = Array.isArray(raw.inventory) ? raw.inventory : [];
      st.stash = Array.isArray(raw.stash) ? raw.stash : [];
      st.quests = raw.quests || {};
      st.trackedQuest = raw.trackedQuest || null;
      st.factions = { ...st.factions, ...(raw.factions || {}) };
      st.flags = { ...st.flags, ...(raw.flags || {}) };
      st.codexUnlocked = Array.isArray(raw.codexUnlocked) ? raw.codexUnlocked : st.codexUnlocked;
      st.stats = { ...st.stats, ...(raw.stats || {}) };
      st.ending = raw.ending || null;
      st.playTime = raw.playTime || 0;
      const rw = raw.world || {};
      st.world = {
        ...st.world,
        discovered: { ...st.world.discovered, ...(rw.discovered || {}) },
        visited: new Set(Array.isArray(rw.visited) ? rw.visited : (Array.isArray(rw.fogCells) ? rw.fogCells : Array.from(st.world.visited))),
        takenArtifacts: rw.takenArtifacts || {},
        pickedHerbs: rw.pickedHerbs || {},
        killedBosses: rw.killedBosses || {},
        clearedGroups: rw.clearedGroups || {},
        opened: rw.opened || {},
        waypoint: rw.waypoint || null,
        emission: { ...st.world.emission, ...(rw.emission || {}) },
        lastCamp: rw.lastCamp || raw.lastCamp || null,
        containers: rw.containers || null,
      };
      this.lastCamp = raw.lastCamp || st.world.lastCamp || { x: 49.5, y: 266.5, poiId: "base_rubezh" };
      st.world.lastCamp = this.lastCamp;
      this.lastCamp = st.world.lastCamp;
      this.weatherLeft = raw.weatherLeft || 110;
      this.radioIndex = raw.radioIndex || 0;
      this.state.savedAt = raw.savedAt || null;
      this.setupWorldRuntime({ loading: true, saved: raw });
      this.ui?.closePanel?.();
      this.ui?.hideTitle?.();
      this.ui?.showHUD?.(true);
      this.clearInput();
      this.audio.setScene?.("explore");
      this.mode = "playing";
      this.syncDerived(true);
      this.safeToast("Сохранение загружено", "success");
      return true;
    } catch (e) {
      console.error("load failed", e);
      this.safeToast("Не удалось загрузить сохранение", "danger");
      return false;
    }
  }

  hasAnySave() { return this.hasSave(); }

  backupSaveIfAny() {
    try {
      const raw = localStorage.getItem(SAVE_KEY);
      if (raw) localStorage.setItem("sector17.save.backup", raw);
    } catch (e) { /* ignore */ }
  }

  /* ---------------- новая игра / возврат ---------------- */

  createBaseState(seed = 2027) {
    const start = START_LOADOUT;
    const fog = new Set();
    const startPos = { x: this.world?.spawn?.x ?? START_POSITION.x, y: this.world?.spawn?.y ?? START_POSITION.y };
    const inv = (start.inventory || []).map((it) => ({ id: it.id, qty: it.qty }));
    const state = {
      version: SAVE_VERSION,
      seed,
      playTime: 0,
      savedAt: null,
      time: {
        day: 1,
        clock: 8.0,
        weather: "clear",
        weatherName: "Ясно",
      },
      player: {
        x: startPos.x, y: startPos.y,
        hp: start.health || 100, maxHp: 100,
        stamina: start.stamina || 100, maxStamina: 100,
        radiation: start.radiation || 0, bleeding: 0,
        level: start.level || 1, xp: start.xp || 0, xpNext: xpForLevel(1),
        skillPoints: start.skillPoints || 0,
        money: start.money || 350,
        perks: [],
        facing: -0.6,
        aimAngle: -0.6,
        flashlight: true,
        alive: true,
        name: "Курьер",
        callsign: GAME_INFO.playerCallsign || "Курьер",
      },
      equipment: {
        weapons: [
          { id: "pm", mag: 8 },
          null,
        ],
        activeWeapon: 0,
        melee: "knife",
        armor: "jacket",
        detector: "detector",
        artifacts: [null, null, null],
      },
      upgrades: {},
      inventory: inv,
      stash: [],
      quests: {},
      trackedQuest: null,
      factions: { ...(start.reputation || { free: 10, order: 0, syndicate: -100, institute: 0 }) },
      flags: {},
      world: {
        discovered: { base_rubezh: true },
        visited: fog,
        waypoint: null,
        takenArtifacts: {},
        pickedHerbs: {},
        killedBosses: {},
        clearedGroups: {},
        opened: {},
        emission: { phase: "calm", timer: GAMEPLAY.emission.firstDelay, activeLeft: 0, afterLeft: 0, cycle: 0 },
        lastCamp: { x: 49.5, y: 266.5, poiId: "base_rubezh" },
      },
      codexUnlocked: CODEX.filter((c) => c.startUnlocked).map((c) => c.id),
      stats: {
        kills: 0, mutants: 0, humans: 0, artifactsFound: 0, deaths: 0,
        contractsDone: 0, emissionsSurvived: 0, discoveries: 1,
        distance: 0, shotsFired: 0, looted: 0, bosses: 0, stashes: 0,
        playTime: 0, objectsLooted: 0, creditsEarned: 0,
      },
      ending: null,
      death: null,
    };
    return state;
  }

  markFogAround(x, y, radiusCells = 2) {
    if (!this.state) return;
    const visited = this.state.world.visited;
    if (!(visited instanceof Set)) this.state.world.visited = new Set(visited || []);
    const set = this.state.world.visited;
    const cx = Math.floor(x / FOG_CELL), cy = Math.floor(y / FOG_CELL);
    for (let dy = -radiusCells; dy <= radiusCells; dy++) {
      for (let dx = -radiusCells; dx <= radiusCells; dx++) {
        if (dx * dx + dy * dy > (radiusCells + 0.4) * (radiusCells + 0.4)) continue;
        const nx = cx + dx, ny = cy + dy;
        if (nx < 0 || ny < 0 || nx >= FOG_COLS || ny >= FOG_ROWS) continue;
        set.add(ny * FOG_COLS + nx);
      }
    }
  }

  startNewGame() {
    this.backupSaveIfAny();
    this.world = new World(2027);
    this.state = this.createBaseState(2027);
    this.state.player.x = this.world.spawn.x;
    this.state.player.y = this.world.spawn.y;
    this.state.player.aimAngle = 0.6;
    this.state.player.facing = 0.6;
    this.state.world.visited = new Set();
    this.markFogAround(this.state.player.x, this.state.player.y, 2);
    this.state.world.lastCamp = { ...this.lastCamp };
    this.input.mouse.x = (this.renderer?.W || window.innerWidth || 1600) / 2 + 130;
    this.input.mouse.y = (this.renderer?.H || window.innerHeight || 900) / 2;
    this.aim.angle = 0.55;
    this.setupWorldRuntime({ loading: false });
    this.mode = "intro";
    this.ui?.hideTitle?.();
    this.ui?.showHUD?.(false);
    this.audio.unlock?.();
    this.audio.setScene?.("title");
    const view = {
      mode: "intro",
      world: this.world,
      state: this.state,
    };
    this.renderer?.setWorld?.(this.world);
    this.renderer?.snap?.(this.state.player.x, this.state.player.y);
    this.startQuest("main_01", { silent: true });
    const finishIntro = () => {
      if (this.mode !== "intro") return;
      this.mode = "playing";
      this.ui?.showHUD?.(true);
      this.audio.setScene?.("explore");
      this.markFogAround(this.state.player.x, this.state.player.y, 2);
      this.saveGame(false);
      this.safeToast("Рубеж. У тебя есть детектор, старый ПМ и вопросы, на которые Зона не отвечает.", "info");
      this.ui?.refresh?.();
    };
    const qp = new URLSearchParams(typeof location !== "undefined" ? location.search : "");
    const skipIntro = qp.get("skipintro") === "1" || qp.get("autostart") === "1" || qp.get("autostart") === "continue";
    if (skipIntro) {
      finishIntro();
    } else if (this.ui?.showIntro) {
      try {
        this.ui.showIntro(INTRO, finishIntro);
      } catch (e) {
        console.warn("intro failed", e);
        finishIntro();
      }
    } else {
      finishIntro();
    }
    return true;
  }

  continueGame() {
    const ok = this.loadGame();
    if (!ok) {
      this.safeToast("Сохранение повреждено. Начни новый спуск.", "warn");
    }
    return ok;
  }

  returnToTitle() {
    if (this.state && ["playing", "ending"].includes(this.mode) && !this.state.death) {
      this.saveGame(false);
    }
    this.mode = "title";
    this.audio.setScene?.("title");
    this.safeStorageHudHide?.();
    this.ui?.closePanel?.();
    this.ui?.showHUD?.(false);
    this.ui?.showTitle?.(this.hasSave());
    this.clearInput();
  }

  safeStorageHudHide() {
    try { document.body.classList.remove("in-game"); } catch (e) { /* ignore */ }
  }

  /* ---------------- сборка runtime ---------------- */

  setupWorldRuntime({ loading = false, saved = null } = {}) {
    const w = this.world;
    const st = this.state;
    this.enemies = [];
    this.projectiles = [];
    this.bolts = [];
    this.particles = [];
    this.damageNumbers = [];
    this.aoes = [];
    this.rings = [];
    this.speechBubbles = [];
    this.lootVisuals = [];
    this.activeBoss = null;
    this.noise = 0;
    this.shake = 0;
    this.hurtFlash = 0;
    this.muzzleFlash = 0;
    this.emissionSheltered = false;
    this.emissionWasActive = false;
    this.nearInteract = null;
    this.lastPrompt = null;
    this.currentNpcId = null;
    this.tradeNpcId = null;
    this.activeLootId = null;
    this.activeCamp = null;
    this.bossRespawnT = 0;
    this.waveRespawnT = 0;
    this.triggeredGroups = new Set(Object.keys(st.world.clearedGroups || {}));
    this.spawnT = 4;
    this.radioT = 60 + Math.random() * 40;
    this.barkT = 14 + Math.random() * 10;
    this.autoSaveT = 0;
    this.dodgeT = 0;
    this.dodgeCd = 0;
    this.stepT = 0;
    this.input.moving = false;
    this.input.sprinting = false;
    this.lastCamp = st.world.lastCamp || this.lastCamp || { x: 49.5, y: 266.5, poiId: "base_rubezh" };
    this.radioIndex = 0;
    this.weatherLeft = 110;
    this.lastCamp = { ...this.lastCamp };
    this.endingId = st.ending || null;

    // NPC.
    this.npcs = w.npcSpawns.map((n) => ({ ...n }));

    // Контейнеры.
    this.containers = new Map();
    const savedContainers = (st.world && st.world.containers) || {};
    for (const c of w.containersInit) {
      const sv = savedContainers[c.id];
      const items = sv && Array.isArray(sv.items) ? sv.items.map((it) => ({ ...it })) : c.items.map((it) => ({ ...it }));
      this.containers.set(c.id, {
        id: c.id, x: c.x, y: c.y, title: c.title, visual: c.visual, poi: c.poi,
        items, dynamic: false, opened: !!st.world.opened?.[c.id],
      });
    }
    if (loading && savedContainers) {
      for (const [id, sv] of Object.entries(savedContainers)) {
        if (this.containers.has(id)) continue;
        if (sv && sv.dynamic) continue;
      }
    }

    // Аномалии и артефакты.
    this.anomalies = [];
    this.artifacts = [];
    for (const field of w.anomalyFields) {
      for (const a of field.anomalies) {
        const def = ANOMALIES[a.type] || ANOMALIES.gravity;
        this.anomalies.push({
          ...a, def, type: a.type,
          r: Math.max(a.r || 1.7, def.hazardRadius || 2),
          triggerR: def.triggerRadius || 2.8,
          pulseT: 0.4 + (a.phase || 0) * 0.3,
          safeUntil: 0,
          pulseCount: 0,
          active: false,
        });
      }
      for (const art of field.artifacts) {
        const def = ITEMS[art.itemId];
        if (!def) continue;
        this.artifacts.push({
          ...art, def,
          taken: !!st.world.takenArtifacts?.[art.aid],
          phase: (art.x * 0.7 + art.y * 0.3) % TAU,
        });
      }
    }

    // Консоли и травы.
    this.consoles = w.consoles.map((c) => ({ ...c }));
    this.herbs = w.herbs.filter((h) => !st.world.pickedHerbs?.[h.id]).map((h) => ({ ...h }));

    // Лут-визуалы из контейнеров с телом/тайником (только динамические).
    this.spawnedObjectIds = new Set();
    this.waveSpawned = false;

    if (this.renderer) {
      this.renderer.setWorld?.(w);
      this.renderer.snap?.(st.player.x, st.player.y);
    }
    this.markFogAround(st.player.x, st.player.y, 2);
    this.syncDerived(true);
    this.updateDetector(0);
    this.collectTrackedQuest();
    // Восстановление боссов, если они не убиты, а квест активен.
    if (loading) {
      this.restoreBossesIfNeeded();
    }
  }

  restoreBossesIfNeeded() {
    const st = this.state;
    if (st.world.killedBosses.baron) return;
    if (this.isQuestActive("main_05") || this.isQuestActive("side_baron")) {
      // Группа «Восход» спавнится при приближении; если игрок уже рядом — триггернём.
      if (dist(st.player.x, st.player.y, 100, 158) < 36) this.triggerGroup("voshod");
    }
    if (!st.world.killedBosses.giant && this.isQuestActive("side_giant")) {
      if (dist(st.player.x, st.player.y, 218, 94) < 34) this.triggerGroup("giant_ash");
    }
    if (this.jsActiveStep("main_06", "kill")) {
      if (!st.world.killedBosses.echo_guardian && !this.enemies.some((e) => e.id === "echo_guardian" && !e.dead)) {
        this.spawnEchoBoss();
      }
    }
  }

  isQuestActive(id) {
    return this.state?.quests?.[id]?.status === "active";
  }

  jsActiveStep(qid, type) {
    const q = QUESTS[qid];
    const st = this.state?.quests?.[qid];
    if (!q || !st || st.status !== "active") return false;
    const step = q.steps[st.step];
    return step && step.type === type;
  }

  /* ---------------- производные характеристики ---------------- */

  syncDerived(full = false) {
    if (!this.state) return null;
    const d = this.computeDerived();
    const p = this.state.player;
    p.maxHp = d.maxHp;
    p.maxStamina = d.maxStamina;
    p.xpNext = xpForLevel(p.level);
    if (full) {
      p.hp = Math.min(p.hp, d.maxHp);
      p.stamina = Math.min(p.stamina, d.maxStamina);
    }
    p.hp = Math.min(p.hp, d.maxHp);
    p.stamina = Math.min(p.stamina, d.maxStamina);
    this.derived = d;
    return d;
  }

  computeDerived() {
    const st = this.state;
    const p = st.player;
    const eq = st.equipment;
    const armor = ITEMS[eq.armor] || {};
    let armorVal = armor.armor || 0;
    let radResist = armor.radResist || 0;
    let carry = armor.carry || 0;
    let speedBonus = armor.speedMod || 0;
    const au = st.upgrades[eq.armor] || 0;
    armorVal += au * 0.025;
    radResist += au * 0.015;
    let maxHealth = 0, regen = 0, stamina = 0, damage = 0, crit = 0;
    let anomalyResist = 0, psiResist = 0, detect = 0, artifactRad = 0, lootBonus = 0;
    for (const id of eq.artifacts) {
      if (!id) continue;
      const a = ITEMS[id];
      if (!a) continue;
      const e = a.effects || {};
      maxHealth += e.maxHealth || 0;
      regen += e.regen || 0;
      stamina += e.stamina || 0;
      radResist += e.radResist || 0;
      speedBonus += e.speed || 0;
      damage += e.damage || 0;
      crit += e.crit || 0;
      anomalyResist += e.anomalyResist || 0;
      psiResist += e.psiResist || 0;
      detect += e.detect || 0;
      artifactRad += a.radiation || 0;
    }
    for (const id of p.perks || []) {
      const perk = PERKS.find((x) => x.id === id);
      if (!perk) continue;
      const e = perk.effects || {};
      maxHealth += e.maxHealth || 0;
      regen += e.regen || 0;
      stamina += e.stamina || 0;
      radResist += e.radResist || 0;
      speedBonus += e.speed || 0;
      damage += e.damage || 0;
      crit += e.crit || 0;
      anomalyResist += e.anomalyResist || 0;
      psiResist += e.psiResist || 0;
      detect += e.detect || 0;
      carry += e.carry || 0;
      lootBonus += e.lootBonus || 0;
    }
    const det = ITEMS[eq.detector] || {};
    const detRange = (det.range || 8) * (1 + detect);
    const diff = DIFFICULTIES[this.settings.difficulty] || DIFFICULTIES.normal;
    return {
      maxHp: Math.round(100 + (p.level - 1) * 5 + maxHealth),
      maxStamina: Math.round(100 * (1 + stamina)),
      speed: GAMEPLAY.player.walkSpeed * (1 + speedBonus),
      runSpeed: GAMEPLAY.player.runSpeed * (1 + speedBonus),
      armor: clamp(armorVal, 0, 0.7),
      radResist: clamp(radResist, 0, 0.8),
      psiResist: clamp(psiResist, 0, 0.75),
      anomalyResist: clamp(anomalyResist, 0, 0.75),
      damageBonus: damage,
      critBonus: crit,
      regen: regen + 0.12,
      detect,
      detectorRange: detRange,
      detectorPrecision: det.precision || 0.65,
      carryCapacity: 32 + carry,
      artifactRad,
      lootBonus,
      enemyDamageMult: diff.enemyDamageMult || 1,
      sellMult: diff.sellMult || 1,
      emissionMult: diff.emissionIntervalMult || 1,
      maxWeight: 32 + carry,
    };
  }

  getDerivedStats() {
    return this.derived || this.computeDerived();
  }

  currentWeight() {
    let w = 0;
    for (const it of this.state.inventory) {
      const def = ITEMS[it.id];
      if (def) w += (def.weight || 0) * it.qty;
    }
    const eq = this.state.equipment;
    for (const slot of eq.weapons) {
      if (slot && ITEMS[slot.id]) w += ITEMS[slot.id].weight || 0;
    }
    if (eq.armor && ITEMS[eq.armor]) w += ITEMS[eq.armor].weight || 0;
    if (eq.detector && ITEMS[eq.detector]) w += ITEMS[eq.detector].weight || 0;
    for (const a of eq.artifacts) if (a && ITEMS[a]) w += ITEMS[a].weight || 0;
    return Math.round(w * 100) / 100;
  }

  /* ---------------- предметы/инвентарь ---------------- */

  countItem(id) {
    let n = 0;
    for (const it of this.state.inventory) if (it.id === id) n += it.qty;
    return n;
  }

  hasItem(id, qty = 1) { return this.countItem(id) >= qty; }

  addItem(id, qty = 1, opts = {}) {
    const def = ITEMS[id];
    if (!def || qty <= 0) return false;
    const st = this.state;
    const force = !!opts.force;
    const weight = (def.weight || 0) * qty;
    if (!force && def.type !== "quest" && weight > 0) {
      const cap = this.getDerivedStats().carryCapacity;
      if (this.currentWeight() + weight > cap + 0.02) {
        if (!opts.silent) this.safeToast(`Рюкзак переполнен: ${def.name} не помещается`, "warn");
        return false;
      }
    }
    const existing = st.inventory.find((it) => it.id === id);
    if (existing) existing.qty += qty;
    else st.inventory.push({ id, qty });
    if (!opts.silent && !opts.noToast && !opts.reward) {
      if (def.type !== "ammo") this.safeToast(`Получено: ${def.name}${qty > 1 ? " ×" + qty : ""}`, "loot");
    }
    if (!opts.noCheck) this.afterInventoryChange();
    return true;
  }

  removeItem(id, qty = 1, opts = {}) {
    const st = this.state;
    let left = qty;
    for (let i = st.inventory.length - 1; i >= 0 && left > 0; i--) {
      const it = st.inventory[i];
      if (it.id !== id) continue;
      const take = Math.min(it.qty, left);
      it.qty -= take;
      left -= take;
      if (it.qty <= 0) st.inventory.splice(i, 1);
    }
    if (left > 0) return false;
    if (!opts.noCheck) this.afterInventoryChange();
    return true;
  }

  afterInventoryChange() {
    if (!this.state) return;
    this.syncDerived();
    if (this.mode === "playing") {
      this.checkCollectQuests();
      this.ui?.refresh?.();
    }
  }

  addMoney(n, opts = {}) {
    this.state.player.money = Math.max(0, Math.round((this.state.player.money || 0) + n));
    if (n > 0) this.state.stats.creditsEarned = (this.state.stats.creditsEarned || 0) + n;
  }

  spendMoney(n) {
    if (this.state.player.money < n) return false;
    this.state.player.money -= n;
    return true;
  }

  getInventoryView() {
    if (!this.state) return { items: [], weight: 0, capacity: 30, money: 0 };
    const st = this.state;
    const items = st.inventory.map((it) => {
      const def = ITEMS[it.id];
      if (!def) return null;
      return {
        id: it.id, qty: it.qty, def,
        weight: (def.weight || 0) * it.qty,
        canUse: def.type === "consumable",
        canEquip: ["weapon", "armor", "detector", "artifact"].includes(def.type) && def.type !== "melee",
        canSell: def.sellable !== false && def.type !== "quest",
        canDrop: def.droppable !== false && def.type !== "quest" && def.type !== "detector",
      };
    }).filter(Boolean);
    return {
      items,
      weight: this.currentWeight(),
      capacity: this.getDerivedStats().carryCapacity,
      money: st.player.money,
    };
  }

  getEquipmentView() {
    if (!this.state) {
      return { weapons: [null, null], activeWeapon: 0, armor: null, detector: null, artifacts: [null, null, null], weight: 0, capacity: 30, money: 0 };
    }
    const st = this.state;
    const eq = st.equipment;
    const d = this.getDerivedStats();
    const weapons = eq.weapons.map((slot, i) => {
      if (!slot) return null;
      const def = ITEMS[slot.id];
      if (!def) return null;
      const up = st.upgrades[slot.id] || 0;
      const magSize = Math.round((def.magSize || 0) * (1 + 0.1 * up));
      const reserve = def.ammo ? this.countItem(def.ammo) : 0;
      return {
        slot: i, itemId: slot.id, def, mag: slot.mag,
        ammoInMag: slot.mag, magSize,
        reserve, upgrade: up,
        reloading: this.playerReload && this.playerReload.slot === i,
        reloadProgress: this.playerReload && this.playerReload.slot === i ? 1 - this.playerReload.left / this.playerReload.total : 0,
      };
    });
    const armorDef = ITEMS[eq.armor] || null;
    const detDef = ITEMS[eq.detector] || null;
    const artifacts = eq.artifacts.map((id, i) => (id && ITEMS[id] ? { slot: i, itemId: id, def: ITEMS[id] } : null));
    return {
      weapons, activeWeapon: eq.activeWeapon,
      armor: armorDef ? { itemId: eq.armor, def: armorDef } : null,
      detector: detDef ? { itemId: eq.detector, def: detDef } : null,
      artifacts,
      weight: this.currentWeight(),
      capacity: d.carryCapacity,
      money: st.player.money,
    };
  }

  equipWeapon(id, slotIndex) {
    const st = this.state;
    const def = ITEMS[id];
    if (!def || def.type !== "weapon" || def.melee) return { ok: false, message: "Это не оружие" };
    if (!this.hasItem(id, 1)) return { ok: false, message: "Нет в рюкзаке" };
    let slot = slotIndex != null ? slotIndex : (st.equipment.weapons[st.equipment.activeWeapon] ? (st.equipment.weapons.findIndex((x) => !x) >= 0 ? st.equipment.weapons.findIndex((x) => !x) : st.equipment.activeWeapon) : st.equipment.activeWeapon);
    slot = clamp(slot, 0, 1);
    this.removeItem(id, 1, { noCheck: true });
    const prev = st.equipment.weapons[slot];
    if (prev && ITEMS[prev.id]) {
      const existing = st.inventory.find((it) => it.id === prev.id);
      if (existing) existing.qty += 1; else st.inventory.push({ id: prev.id, qty: 1 });
    }
    st.equipment.weapons[slot] = { id, mag: 0 };
    st.equipment.activeWeapon = slot;
    this.playerReload = null;
    this.syncDerived();
    this.sfx("reload");
    this.safeToast(`В руках: ${def.name}`, "info");
    this.ui?.refresh?.();
    return { ok: true };
  }

  equipItem(id) {
    const def = ITEMS[id];
    if (!def) return { ok: false };
    if (def.type === "weapon") return this.equipWeapon(id);
    if (def.type === "armor") return this.equipArmor(id);
    if (def.type === "detector") return this.equipDetector(id);
    if (def.type === "artifact") return this.equipArtifact(id);
    return { ok: false, message: "Нельзя надеть" };
  }

  unequipItem(slot, index) {
    if (!this.state) return { ok: false };
    const st = this.state;
    if (slot === "weapon" || slot === 0 || slot === 1) {
      if (typeof slot === "number") return this.unequipWeapon(slot);
      return this.unequipWeapon(index != null ? index : st.equipment.activeWeapon);
    }
    if (slot === "artifact") return this.unequipArtifact(index != null ? index : 0);
    if (slot === "armor") {
      const id = st.equipment.armor;
      if (!id) return { ok: false };
      const def = ITEMS[id];
      st.equipment.armor = null;
      const ex = st.inventory.find((it) => it.id === id);
      if (ex) ex.qty += 1; else st.inventory.push({ id, qty: 1 });
      this.syncDerived();
      this.safeToast(`Снято: ${def?.name || id}`, "info");
      this.ui?.refresh?.();
      return { ok: true };
    }
    if (slot === "detector") {
      const id = st.equipment.detector;
      if (!id) return { ok: false };
      const def = ITEMS[id];
      st.equipment.detector = null;
      const ex = st.inventory.find((it) => it.id === id);
      if (ex) ex.qty += 1; else st.inventory.push({ id, qty: 1 });
      this.syncDerived();
      this.safeToast(`Снято: ${def?.name || id}`, "info");
      this.ui?.refresh?.();
      return { ok: true };
    }
    return { ok: false };
  }

  unequipWeapon(slotIndex) {
    const st = this.state;
    const slot = clamp(slotIndex != null ? slotIndex : st.equipment.activeWeapon, 0, 1);
    const cur = st.equipment.weapons[slot];
    if (!cur) return { ok: false };
    const def = ITEMS[cur.id];
    st.equipment.weapons[slot] = null;
    if (def && def.droppable !== false) {
      const ex = st.inventory.find((it) => it.id === cur.id);
      if (ex) ex.qty += 1; else st.inventory.push({ id: cur.id, qty: 1 });
    }
    if (st.equipment.activeWeapon === slot) {
      const other = 1 - slot;
      if (st.equipment.weapons[other]) st.equipment.activeWeapon = other;
    }
    if (this.playerReload && this.playerReload.slot === slot) this.playerReload = null;
    this.syncDerived();
    this.ui?.refresh?.();
    return { ok: true };
  }

  equipArmor(id) {
    const def = ITEMS[id];
    if (!def || def.type !== "armor") return { ok: false };
    if (!this.hasItem(id, 1)) return { ok: false, message: "Нет в рюкзаке" };
    const st = this.state;
    this.removeItem(id, 1, { noCheck: true });
    const prev = st.equipment.armor;
    if (prev && ITEMS[prev]) {
      const ex = st.inventory.find((it) => it.id === prev);
      if (ex) ex.qty += 1; else st.inventory.push({ id: prev, qty: 1 });
    }
    st.equipment.armor = id;
    this.syncDerived();
    this.sfx("reload");
    this.safeToast(`Надето: ${def.name}`, "info");
    this.ui?.refresh?.();
    return { ok: true };
  }

  equipDetector(id) {
    const def = ITEMS[id];
    if (!def || def.type !== "detector") return { ok: false };
    if (!this.hasItem(id, 1)) return { ok: false, message: "Нет в рюкзаке" };
    const st = this.state;
    this.removeItem(id, 1, { noCheck: true });
    const prev = st.equipment.detector;
    if (prev && ITEMS[prev]) {
      const ex = st.inventory.find((it) => it.id === prev);
      if (ex) ex.qty += 1; else st.inventory.push({ id: prev, qty: 1 });
    }
    st.equipment.detector = id;
    this.syncDerived();
    this.safeToast(`Детектор: ${def.name}`, "info");
    this.ui?.refresh?.();
    return { ok: true };
  }

  equipArtifact(id, slotIndex) {
    const def = ITEMS[id];
    if (!def || def.type !== "artifact") return { ok: false };
    if (!this.hasItem(id, 1)) return { ok: false, message: "Нет в рюкзаке" };
    const st = this.state;
    const arts = st.equipment.artifacts;
    let slot = slotIndex != null ? slotIndex : arts.findIndex((x) => !x);
    if (slot < 0) slot = 0;
    slot = clamp(slot, 0, 2);
    if (arts.includes(id)) return { ok: false, message: "Этот артефакт уже надет" };
    this.removeItem(id, 1, { noCheck: true });
    const prev = arts[slot];
    if (prev && ITEMS[prev]) {
      const ex = st.inventory.find((it) => it.id === prev);
      if (ex) ex.qty += 1; else st.inventory.push({ id: prev, qty: 1 });
    }
    arts[slot] = id;
    this.syncDerived();
    this.sfx("reload");
    this.safeToast(`Артефакт установлен: ${def.name}`, "info");
    this.ui?.refresh?.();
    return { ok: true };
  }

  unequipArtifact(slotIndex) {
    const st = this.state;
    const slot = clamp(slotIndex, 0, 2);
    const id = st.equipment.artifacts[slot];
    if (!id) return { ok: false };
    st.equipment.artifacts[slot] = null;
    const ex = st.inventory.find((it) => it.id === id);
    if (ex) ex.qty += 1; else st.inventory.push({ id, qty: 1 });
    this.syncDerived();
    this.ui?.refresh?.();
    return { ok: true };
  }

  dropItem(id) {
    const def = ITEMS[id];
    if (!def || def.droppable === false || def.type === "quest") {
      this.safeToast("Это нельзя выбросить", "warn");
      return { ok: false };
    }
    if (!this.hasItem(id, 1)) return { ok: false };
    this.removeItem(id, 1, { noCheck: true });
    const p = this.state.player;
    const dropId = uid("drop");
    const c = {
      id: dropId, x: p.x + 0.7, y: p.y + 0.5, title: `Выброшено: ${def.name}`,
      items: [{ id, qty: 1 }], dynamic: true, visual: "stashbag",
    };
    this.containers.set(dropId, c);
    this.lootVisuals.push({ id: dropId, x: c.x, y: c.y, kind: "stashbag" });
    this.sfx("pickup");
    this.safeToast(`Выброшено: ${def.name}`, "info");
    this.afterInventoryChange();
    this.ui?.refresh?.();
    return { ok: true };
  }

  useItem(id) {
    const def = ITEMS[id];
    if (!def || def.type !== "consumable") return { ok: false };
    if (!this.hasItem(id, 1)) return { ok: false };
    const p = this.state.player;
    const e = def.effects || {};
    if (e.stopBleed && p.bleeding <= 0 && !e.heal) { this.safeToast("Кровотечения нет", "warn"); return { ok: false }; }
    if (e.heal && p.hp >= p.maxHp && !e.stopBleed) { this.safeToast("Ты не ранен", "warn"); return { ok: false }; }
    if (e.radiation && e.radiation < 0 && p.radiation < 5) { this.safeToast("Фон в норме", "warn"); return { ok: false }; }
    if (e.stamina && !e.heal && p.stamina >= p.maxStamina - 5) { this.safeToast("Ты и так бодр", "warn"); return { ok: false }; }
    this.removeItem(id, 1, { noCheck: true });
    let msg = "";
    if (e.heal) { p.hp = Math.min(p.maxHp, p.hp + e.heal); msg = `+${e.heal} HP`; }
    if (e.stopBleed) { p.bleeding = 0; msg += (msg ? " · " : "") + "кровотечение остановлено"; }
    if (e.radiation) { p.radiation = clamp(p.radiation + e.radiation, 0, 100); msg += (msg ? " · " : "") + `радиация ${e.radiation > 0 ? "+" : ""}${e.radiation}`; }
    if (e.stamina) { p.stamina = clamp(p.stamina + e.stamina, 0, p.maxStamina); msg += (msg ? " · " : "") + `+${e.stamina} выносливости`; }
    if (id === "medkit") this.sfx("heal");
    else if (id === "bandage") this.sfx("bandage");
    else if (id === "antirad") this.sfx("antirad");
    else this.sfx("pickup");
    this.safeToast(`${def.name}: ${msg}`, "success");
    this.afterInventoryChange();
    this.ui?.refresh?.();
    return { ok: true };
  }

  useQuickItem(kind) {
    if (this.mode !== "playing") return false;
    const map = { medkit: "medkit", bandage: "bandage", antirad: "antirad", energy: "energy" };
    const id = map[kind] || kind;
    if (!this.hasItem(id, 1)) {
      this.safeToast(`Нет: ${ITEMS[id]?.name || id}`, "warn");
      return false;
    }
    return this.useItem(id).ok;
  }

  getQuickCounts() {
    const out = {};
    for (const [k, id] of Object.entries({ medkit: "medkit", bandage: "bandage", antirad: "antirad", energy: "energy" })) {
      out[k] = this.countItem(id);
    }
    return out;
  }

  /* ---------------- торговля ---------------- */

  setTradeNpc(npcId) { this.tradeNpcId = npcId; }

  getRepDiscount(npcId) {
    const npc = NPCS[npcId];
    if (!npc) return 0;
    const rep = this.state.factions[npc.faction] ?? 0;
    return clamp(rep / 100, 0, 1) * 0.15;
  }

  getSellRate(npcId) {
    const npc = NPCS[npcId];
    const rep = npc ? (this.state.factions[npc.faction] ?? 0) : 0;
    return 0.45 * (1 + clamp(rep / 100, 0, 1) * 0.1) * (this.getDerivedStats().sellMult || 1);
  }

  getTradeInfo(npcId) {
    if (!this.state) {
      const npc0 = NPCS[npcId || this.tradeNpcId] || NPCS.sedoy;
      return { npc: { id: npc0.id, name: npc0.name, role: npc0.role, faction: npc0.faction, factionName: FACTIONS[npc0.faction]?.name || "" }, money: 0, buy: [], sell: [], discount: 0, sellRate: 45 };
    }
    const npc = NPCS[npcId || this.tradeNpcId] || NPCS.sedoy;
    const id = npc.id;
    const discount = this.getRepDiscount(id);
    const sellRate = this.getSellRate(id);
    const buy = (npc.shop || []).map((itemId) => {
      const def = ITEMS[itemId];
      if (!def) return null;
      const price = Math.max(1, Math.round((def.value || 0) * (1 - discount)));
      return { id: itemId, qty: 1, stock: 99, price, def };
    }).filter(Boolean);
    const sell = this.state.inventory.map((it) => {
      const def = ITEMS[it.id];
      if (!def || def.sellable === false || def.type === "quest") return null;
      const price = Math.max(1, Math.round((def.value || 0) * sellRate));
      return { id: it.id, qty: it.qty, price, def };
    }).filter(Boolean);
    return {
      npc: { id, name: npc.name, role: npc.role, faction: npc.faction, factionName: FACTIONS[npc.faction]?.name || "" },
      money: this.state.player.money,
      buy, sell,
      discount: Math.round(discount * 100),
      sellRate: Math.round(sellRate * 100),
    };
  }

  buyItem(id, qty = 1) {
    const npc = NPCS[this.tradeNpcId] || NPCS.sedoy;
    if (!(npc.shop || []).includes(id)) return { ok: false, message: "Нет в продаже" };
    const def = ITEMS[id];
    if (!def) return { ok: false };
    qty = Math.max(1, Math.floor(qty || 1));
    const price = Math.max(1, Math.round((def.value || 0) * (1 - this.getRepDiscount(npc.id)))) * qty;
    if (this.state.player.money < price) {
      this.safeToast("Не хватает денег", "warn");
      this.sfx("ui_error");
      return { ok: false, message: "Не хватает денег" };
    }
    if (!this.addItem(id, qty, { silent: true })) {
      this.sfx("ui_error");
      return { ok: false, message: "Рюкзак переполнен" };
    }
    this.spendMoney(price);
    this.sfx("trade");
    this.safeToast(`Куплено: ${def.name}${qty > 1 ? " ×" + qty : ""} (−${fmtMoney(price)})`, "success");
    this.ui?.refresh?.();
    return { ok: true };
  }

  sellItem(id, qty = 1) {
    const def = ITEMS[id];
    if (!def || def.sellable === false || def.type === "quest") {
      this.safeToast("Такое не покупают", "warn");
      return { ok: false };
    }
    qty = Math.max(1, Math.floor(qty || 1));
    if (!this.hasItem(id, qty)) return { ok: false };
    const rate = this.getSellRate(this.tradeNpcId);
    const price = Math.max(1, Math.round((def.value || 0) * rate)) * qty;
    this.removeItem(id, qty, { noCheck: true });
    this.addMoney(price);
    this.sfx("trade");
    this.safeToast(`Продано: ${def.name}${qty > 1 ? " ×" + qty : ""} (+${fmtMoney(price)})`, "success");
    this.afterInventoryChange();
    this.ui?.refresh?.();
    return { ok: true };
  }

  /* ---------------- механик / крафт / схрон ---------------- */

  getMechanicInfo() {
    if (!this.state) return { money: 0, items: [] };
    const owned = new Set();
    for (const it of this.state.inventory) {
      const d = ITEMS[it.id];
      if (d && (d.type === "weapon" || d.type === "armor")) owned.add(it.id);
    }
    for (const w of this.state.equipment.weapons) if (w) owned.add(w.id);
    if (this.state.equipment.armor) owned.add(this.state.equipment.armor);
    const items = [];
    for (const id of owned) {
      const def = ITEMS[id];
      if (!def || !["weapon", "armor"].includes(def.type) || def.melee) continue;
      const up = this.state.upgrades[id] || 0;
      const maxLevel = UPGRADES.maxLevel || 3;
      const costs = (def.type === "weapon" ? WEAPON_UPGRADES[id]?.costs : UPGRADES.items[id]?.costs) || null;
      const cost = up >= maxLevel ? 0 : (costs ? costs[up] : getUpgradeCost(id, up));
      const effectText = def.type === "weapon"
        ? "Урон +12% · магазин +10% · перезарядка −8% за уровень"
        : "Броня +2,5% · защита от радиации +1,5% за уровень";
      items.push({
        itemId: id, name: def.name, kind: def.type, level: up, maxLevel, cost,
        canUpgrade: up < maxLevel && this.state.player.money >= cost,
        effectText, icon: def.icon, def,
        nextText: up < maxLevel ? `Уровень ${up + 1}: ${effectText}` : "Максимальный уровень",
        equipped: this.state.equipment.weapons.some((w) => w && w.id === id) || this.state.equipment.armor === id,
      });
    }
    return { money: this.state.player.money, items };
  }

  upgradeItem(id) {
    const def = ITEMS[id];
    if (!def || !["weapon", "armor"].includes(def.type) || def.melee) return { ok: false };
    const up = this.state.upgrades[id] || 0;
    const maxLevel = UPGRADES.maxLevel || 3;
    if (up >= maxLevel) { this.safeToast("Уже максимальный уровень", "warn"); return { ok: false }; }
    const costs = (def.type === "weapon" ? WEAPON_UPGRADES[id]?.costs : UPGRADES.items[id]?.costs);
    const cost = costs ? costs[up] : getUpgradeCost(id, up);
    if (this.state.player.money < cost) { this.safeToast("Не хватает денег", "warn"); this.sfx("ui_error"); return { ok: false }; }
    this.spendMoney(cost);
    this.state.upgrades[id] = up + 1;
    this.syncDerived();
    this.sfx("level_up");
    this.safeToast(`${def.name}: уровень ${up + 1}`, "success");
    this.ui?.refresh?.();
    return { ok: true };
  }

  getCraftInfo() {
    if (!this.state) {
      return { recipes: RECIPES.map((r) => ({ id: r.id, name: r.name, desc: r.desc, needs: (r.needs || []).map((n) => ({ id: n.id, qty: n.qty, have: 0, ok: false, def: ITEMS[n.id] })), result: { ...r.result, def: ITEMS[r.result.id] }, canCraft: false, icon: ITEMS[r.result.id]?.icon })) };
    }
    const recipes = RECIPES.map((r) => {
      const needs = (r.needs || []).map((n) => {
        const have = this.countItem(n.id);
        return { id: n.id, qty: n.qty, have, ok: have >= n.qty, def: ITEMS[n.id] };
      });
      const resultDef = ITEMS[r.result.id];
      const canCraft = needs.every((n) => n.ok) && !!resultDef;
      return { id: r.id, name: r.name, desc: r.desc, needs, result: { ...r.result, def: resultDef }, canCraft, icon: resultDef?.icon };
    });
    return { recipes };
  }

  craftItem(id) {
    const recipe = RECIPES.find((r) => r.id === id);
    if (!recipe) return { ok: false };
    for (const n of recipe.needs || []) {
      if (this.countItem(n.id) < n.qty) { this.safeToast("Не хватает материалов", "warn"); this.sfx("ui_error"); return { ok: false }; }
    }
    const resultDef = ITEMS[recipe.result.id];
    if (!resultDef) return { ok: false };
    const weight = (resultDef.weight || 0) * recipe.result.qty;
    if (this.currentWeight() + weight > this.getDerivedStats().carryCapacity + 0.02) {
      this.safeToast("Рюкзак переполнен", "warn"); return { ok: false };
    }
    for (const n of recipe.needs || []) this.removeItem(n.id, n.qty, { noCheck: true });
    this.addItem(recipe.result.id, recipe.result.qty, { silent: true, noCheck: true });
    this.sfx("pickup");
    this.safeToast(`Создано: ${recipe.name}`, "success");
    this.afterInventoryChange();
    this.ui?.refresh?.();
    return { ok: true };
  }

  getStashInfo() {
    if (!this.state) return { stash: [], inventory: [], weight: 0, capacity: 30 };
    const view = (arr) => arr.map((it) => ({ id: it.id, qty: it.qty, def: ITEMS[it.id] })).filter((x) => x.def);
    return { stash: view(this.state.stash), inventory: this.getInventoryView().items, weight: this.currentWeight(), capacity: this.getDerivedStats().carryCapacity };
  }

  stashItem(id) {
    const def = ITEMS[id];
    if (!def || def.stashable === false || def.type === "quest" || def.type === "detector") {
      this.safeToast("Это нельзя положить в схрон", "warn");
      return { ok: false };
    }
    if (!this.hasItem(id, 1)) return { ok: false };
    this.removeItem(id, 1, { noCheck: true });
    const ex = this.state.stash.find((it) => it.id === id);
    if (ex) ex.qty += 1; else this.state.stash.push({ id, qty: 1 });
    this.sfx("pickup");
    this.afterInventoryChange();
    this.ui?.refresh?.();
    return { ok: true };
  }

  takeStashItem(id) {
    const def = ITEMS[id];
    if (!def) return { ok: false };
    const ex = this.state.stash.find((it) => it.id === id);
    if (!ex) return { ok: false };
    if (!this.addItem(id, 1, { silent: true, noCheck: true })) return { ok: false };
    ex.qty -= 1;
    if (ex.qty <= 0) this.state.stash.splice(this.state.stash.indexOf(ex), 1);
    this.sfx("pickup");
    this.afterInventoryChange();
    this.ui?.refresh?.();
    return { ok: true };
  }

  /* ---------------- лут ---------------- */

  getLootInfo(containerId) {
    const c = this.containers.get(containerId || this.activeLootId);
    if (!c) return { title: "Пусто", items: [] };
    return {
      title: c.title || "Контейнер",
      items: c.items.map((it) => ({ id: it.id, qty: it.qty, def: ITEMS[it.id] })).filter((x) => x.def),
    };
  }

  takeLootItem(index) {
    const c = this.containers.get(this.activeLootId);
    if (!c) return { ok: false };
    const it = c.items[index];
    if (!it) return { ok: false };
    if (!this.addItem(it.id, it.qty, { silent: true, noCheck: true })) {
      this.sfx("ui_error");
      return { ok: false };
    }
    c.items.splice(index, 1);
    this.state.stats.looted = (this.state.stats.looted || 0) + it.qty;
    this.sfx("loot");
    this.safeToast(`Забрано: ${ITEMS[it.id]?.name || it.id}${it.qty > 1 ? " ×" + it.qty : ""}`, "loot");
    this.syncContainerState(c);
    this.afterInventoryChange();
    this.ui?.refresh?.();
    return { ok: true };
  }

  takeAllLoot() {
    const c = this.containers.get(this.activeLootId);
    if (!c) return { ok: false };
    let any = false;
    for (let i = c.items.length - 1; i >= 0; i--) {
      const it = c.items[i];
      if (this.addItem(it.id, it.qty, { silent: true, noCheck: true })) {
        c.items.splice(i, 1);
        this.state.stats.looted = (this.state.stats.looted || 0) + it.qty;
        any = true;
      }
    }
    if (any) {
      this.sfx("loot");
      this.syncContainerState(c);
      this.afterInventoryChange();
      this.ui?.refresh?.();
      this.safeToast("Содержимое забрано", "loot");
    } else {
      this.safeToast("Рюкзак переполнен", "warn");
    }
    return { ok: any };
  }

  syncContainerState(c) {
    if (!c) return;
    if (c.items.length === 0) {
      this.state.world.opened[c.id] = true;
    }
    if (c.dynamic) {
      this.state.world.containers = this.state.world.containers || {};
      this.state.world.containers[c.id] = { items: c.items, dynamic: true };
      if (c.items.length === 0) {
        this.lootVisuals = this.lootVisuals.filter((v) => v.id !== c.id);
        this.containers.delete(c.id);
      }
    }
    this.ui?.refresh?.();
  }

  onPanelClosed(name, opts) {
    if (name === "loot") this.activeLootId = null;
    if (["npc", "trade", "mechanic", "guide", "craft"].includes(name)) {
      // не сбрасываем tradeNpcId сразу — нужен для повторного открытия
    }
    if (name === "camp") this.activeCamp = null;
  }

  /* ---------------- NPC / диалоги ---------------- */

  getNpcInfo(npcId) {
    if (!this.state) return null;
    const npc = NPCS[npcId];
    if (!npc) return null;
    const st = this.state;
    const faction = FACTIONS[npc.faction] || { name: "" };
    const avail = this.availableQuestsFor(npcId);
    const active = [];
    for (const [qid, qs] of Object.entries(st.quests)) {
      if (qs.status !== "active") continue;
      const q = QUESTS[qid];
      if (!q) continue;
      const step = q.steps[qs.step];
      if (q.giver === npcId || (step && step.type === "talk" && step.npc === npcId)) {
        active.push({ id: qid, title: q.title, summary: q.summary, state: "active", type: q.type });
      }
    }
    const greetings = NPC_GREETINGS[npcId];
    const gi = (this.npcTalkCount?.[npcId] || 0);
    const greeting = (greetings && greetings.length ? greetings[gi % greetings.length] : null) || npc.greeting || "…";
    return {
      id: npcId, name: npc.name, role: npc.role, faction: npc.faction, factionName: faction.name || "",
      factionColor: faction.color || "#f2ad55",
      greeting, desc: npc.desc || "", smalltalk: npc.smalltalk || [],
      services: (npc.services || []).filter((s) => s !== "quests" || avail.length || active.length),
      quests: [
        ...avail.map((q) => ({ id: q.id, title: q.title, summary: q.summary, state: "available", type: q.type, region: q.region, rewards: q.rewards })),
        ...active,
      ],
      healCost: npc.healCost || 0,
      playerMoney: st.player.money,
      playerHp: st.player.hp,
      playerMaxHp: st.player.maxHp,
      playerRad: st.player.radiation,
      playerBleeding: st.player.bleeding,
    };
  }

  availableQuestsFor(npcId) {
    const st = this.state;
    const out = [];
    for (const q of Object.values(QUESTS)) {
      if (q.giver !== npcId) continue;
      if (q.type === "main") continue;
      if (st.quests[q.id]) continue;
      if (!this.questRequirementsMet(q)) continue;
      out.push(q);
    }
    return out;
  }

  questRequirementsMet(q) {
    if (!q || !q.requires) return true;
    if (q.requires.quest && this.state.quests[q.requires.quest]?.status !== "done") return false;
    if (q.requires.flag && !this.state.flags[q.requires.flag]) return false;
    return true;
  }

  async showDialogueAsync(dialogue, meta = {}) {
    const choices = (dialogue.choices && dialogue.choices.length) ? dialogue.choices : [{ id: "continue", text: "Продолжить" }];
    const payload = {
      speaker: dialogue.speaker || meta.speaker || "Зона",
      role: dialogue.role || meta.role || "",
      text: dialogue.text || "",
      choices,
    };
    if (!this.ui?.showDialogue) {
      return choices[0]?.id || "continue";
    }
    return new Promise((resolve) => {
      let settled = false;
      const done = (id) => {
        if (settled) return;
        settled = true;
        this.dialogueResolve = null;
        resolve(id == null ? choices[0]?.id || "continue" : id);
      };
      this.dialogueResolve = done;
      try {
        this.ui.showDialogue(payload, (choiceId) => done(choiceId));
      } catch (e) {
        console.warn("dialogue failed", e);
        done(choices[0]?.id);
      }
    });
  }

  findTalkTask(npcId) {
    const st = this.state;
    const order = ["main", "side"];
    const active = Object.entries(st.quests).filter(([, qs]) => qs.status === "active");
    active.sort((a, b) => {
      const qa = QUESTS[a[0]], qb = QUESTS[b[0]];
      const ta = order.indexOf(qa?.type) + (a[0] === st.trackedQuest ? 0 : 0.5);
      const tb = order.indexOf(qb?.type) + (b[0] === st.trackedQuest ? 0 : 0.5);
      return ta - tb;
    });
    for (const [qid, qs] of active) {
      const q = QUESTS[qid];
      if (!q) continue;
      const step = q.steps[qs.step];
      if (step && step.type === "talk" && step.npc === npcId) return { qid, step };
    }
    return null;
  }

  async runTalkChain(npcId) {
    this.currentNpcId = npcId;
    this.npcTalkCount = this.npcTalkCount || {};
    this.npcTalkCount[npcId] = (this.npcTalkCount[npcId] || 0) + 1;
    this.ui?.closePanel?.();
    let guard = 0;
    while (guard++ < 8 && this.mode === "playing") {
      const task = this.findTalkTask(npcId);
      if (!task) break;
      const q = QUESTS[task.qid];
      if (task.step.dialogue) {
        const choice = await this.showDialogueAsync(task.step.dialogue, { speaker: NPCS[npcId]?.name || "", role: NPCS[npcId]?.role || "" });
        if (this.mode !== "playing") return;
        this.completeStep(task.qid, { choiceId: choice });
      } else {
        this.completeStep(task.qid);
      }
      this.ui?.closePanel?.();
    }
    if (this.mode === "playing" && !this.ui?.isModalOpen?.()) {
      this.ui?.openPanel?.("npc", { npcId });
    }
  }

  async interactNpc(npcId) {
    if (this.mode !== "playing") return;
    this.currentNpcId = npcId;
    const hasTalk = !!this.findTalkTask(npcId);
    if (hasTalk) {
      await this.runTalkChain(npcId);
    } else {
      this.npcTalkCount = this.npcTalkCount || {};
      this.npcTalkCount[npcId] = (this.npcTalkCount[npcId] || 0) + 1;
      this.ui?.openPanel?.("npc", { npcId });
    }
  }

  npcAction(npcId, action) {
    const npc = NPCS[npcId];
    if (!npc) return;
    this.currentNpcId = npcId;
    this.tradeNpcId = npcId;
    switch (action) {
      case "trade":
        this.ui?.openPanel?.("trade", { npcId });
        break;
      case "mechanic":
        this.ui?.openPanel?.("mechanic", { npcId });
        break;
      case "craft":
        this.ui?.openPanel?.("craft", { npcId });
        break;
      case "guide":
        this.ui?.openPanel?.("guide", { npcId });
        break;
      case "heal": {
        const cost = npc.healCost || 60;
        const p = this.state.player;
        if (p.hp >= p.maxHp && p.radiation < 5 && p.bleeding <= 0) { this.safeToast("Ты здоров", "info"); break; }
        if (p.money < cost) { this.safeToast(`Нужно ${fmtMoney(cost)}`, "warn"); this.sfx("ui_error"); break; }
        this.spendMoney(cost);
        p.hp = p.maxHp; p.stamina = p.maxStamina; p.bleeding = 0; p.radiation = Math.max(0, p.radiation - 30);
        this.sfx("heal");
        this.safeToast("Пилюля приводит тебя в порядок", "success");
        this.ui?.refresh?.();
        break;
      }
      case "talk":
        this.interactNpc(npcId);
        break;
      default:
        break;
    }
  }

  acceptQuest(id) {
    const q = QUESTS[id];
    if (!q) return { ok: false };
    if (this.state.quests[id]) return { ok: false, message: "Уже взято" };
    if (!this.questRequirementsMet(q)) return { ok: false, message: "Пока недоступно" };
    const giver = q.giver;
    const first = q.steps?.[0];
    this.startQuest(id, { silent: false });
    const leadingTalk = first && first.type === "talk" && first.npc === giver;
    if (leadingTalk && this.mode === "playing") {
      this.ui?.closePanel?.();
      this.runTalkChain(giver);
    } else {
      this.ui?.refresh?.();
    }
    return { ok: true };
  }

  trackQuest(id) {
    const q = this.state.quests[id];
    if (!q || q.status !== "active") return;
    this.state.trackedQuest = id;
    this.collectTrackedQuest();
    this.ui?.refresh?.();
  }

  abandonQuest(id) {
    const q = QUESTS[id];
    const qs = this.state.quests[id];
    if (!q || !qs || qs.status !== "active" || q.type === "main") return { ok: false };
    delete this.state.quests[id];
    if (q.onAccept) for (const it of q.onAccept) this.removeItem(it.id, it.qty || 1, { noCheck: true });
    if (this.state.trackedQuest === id) this.state.trackedQuest = null;
    this.afterInventoryChange();
    this.safeToast("Задание брошено", "info");
    this.ui?.refresh?.();
    return { ok: true };
  }

  /* ---------------- квесты ---------------- */

  startQuest(id, opts = {}) {
    if (!QUESTS[id] || this.state.quests[id]) return;
    const q = QUESTS[id];
    this.state.quests[id] = { status: "active", step: 0, progress: 0, startedAt: this.state.playTime };
    if (q.onAccept) {
      for (const it of q.onAccept) this.addItem(it.id, it.qty || 1, { silent: true, force: true });
    }
    if (q.type === "main" || !this.state.trackedQuest) {
      this.state.trackedQuest = id;
      this.collectTrackedQuest();
    }
    if (!opts.silent) {
      this.sfx("quest_new");
      this.safeToast(`Новое задание: ${q.title}`, "quest");
    }
    this.activateStep(id);
  }

  stepTargetPos(step, quest) {
    if (!step) return null;
    const poiId = this.inferStepPoi(step, quest);
    if (poiId && this.world.poiById[poiId]) {
      const p = this.world.poiById[poiId];
      return { x: p.x, y: p.y, poiId, label: p.name };
    }
    if (step.x != null && step.y != null) return { x: step.x, y: step.y, label: step.text };
    return null;
  }

  inferStepPoi(step, quest) {
    if (step.poi) return step.poi;
    if (step.npc) return NPCS[step.npc]?.poi || null;
    const targetMap = {
      baron: "voshod", giant: "anomaly_ash", echo_guardian: "helios", wave_radio: "radio",
      blind_dog: "farm", bloodsucker: "forester",
      radio_console: "radio", school_echo: "school", hospital_echo: "hospital",
      house_comm_echo: "house_comm", helios_console: "helios",
    };
    if (step.target && targetMap[step.target]) return targetMap[step.target];
    const itemMap = {
      shard: "anomaly_green", medusa: "anomaly_marsh", droplet: "anomaly_marsh", psyshard: "anomaly_witch",
      fiery: "anomaly_ash", compass: "anomaly_ash", medherb: "anomaly_green",
      black_box: "crash", caravan_pda: "forester", stash_key: "forester", pda_klesh: "voshod",
      echo_fragment: "quiet", key_helios: "helios",
    };
    if (step.item && itemMap[step.item]) return itemMap[step.item];
    if (step.type === "choice") return "helios";
    if (step.dialogue && quest?.giver) return NPCS[quest.giver]?.poi || null;
    if (quest?.type === "main" && quest.id === "main_06") return "helios";
    return null;
  }

  activateStep(qid) {
    const q = QUESTS[qid];
    const qs = this.state.quests[qid];
    if (!q || !qs || qs.status !== "active") return;
    if (qs.step >= q.steps.length) { this.finishQuest(qid); return; }
    if (qs.choiceStarted) return;
    const step = q.steps[qs.step];
    if (!step) { this.finishQuest(qid); return; }
    qs.progress = 0;
    if (step.spawnWave) this.spawnWave(step.spawnWave);
    if (step.type === "kill") this.ensureKillTargets(step);
    if (step.type === "collect") {
      if (this.hasItem(step.item, step.count || 1)) { this.completeStep(qid); return; }
    } else if (step.type === "kill") {
      if (step.target === "baron" && this.state.world.killedBosses.baron) {
        qs.progress = step.count || 1; this.completeStep(qid); return;
      }
      if (step.target === "giant" && this.state.world.killedBosses.giant) {
        qs.progress = step.count || 1; this.completeStep(qid); return;
      }
      if (step.target === "echo_guardian" && this.state.world.killedBosses.echo_guardian) {
        qs.progress = step.count || 1; this.completeStep(qid); return;
      }
    } else if (step.type === "reach") {
      const pos = this.stepTargetPos(step, q);
      const p = this.state.player;
      if (pos && dist(p.x, p.y, pos.x, pos.y) <= (step.radius || 6)) { this.completeStep(qid); return; }
    } else if (step.type === "choice") {
      this.startChoiceDialogue(qid, step);
    } else if (step.type === "talk") {
      // Ждём взаимодействия с NPC.
    } else if (step.type === "interact") {
      if (step.requireItem && !this.hasItem(step.requireItem, 1)) {
        // Проверим при взаимодействии; подскажем игроку.
      }
    }
    this.collectTrackedQuest();
    this.ui?.refresh?.();
  }

  ensureKillTargets(step) {
    // Страховка: если цель убили до взятия квеста, даём ей шанс вернуться.
    if (!step || step.type !== "kill") return;
    const alive = (id) => this.enemies.some((e) => !e.dead && e.id === id);
    if (step.target === "blind_dog") {
      const need = step.count || 4;
      const count = this.enemies.filter((e) => !e.dead && e.id === "blind_dog").length;
      if (count < need && this.state.world.clearedGroups.farm_dogs) {
        delete this.state.world.clearedGroups.farm_dogs;
        this.triggeredGroups.delete("farm_dogs");
        if (dist(this.state.player.x, this.state.player.y, this.world.poiById.farm.x, this.world.poiById.farm.y) < 40) {
          this.triggerGroup("farm_dogs");
        }
      }
    } else if (step.target === "bloodsucker") {
      if (!alive("bloodsucker") && this.state.world.clearedGroups.forester_lair) {
        delete this.state.world.clearedGroups.forester_lair;
        this.triggeredGroups.delete("forester_lair");
        if (dist(this.state.player.x, this.state.player.y, this.world.poiById.forester.x, this.world.poiById.forester.y) < 40) {
          this.triggerGroup("forester_lair");
        }
      }
    } else if (step.target === "baron") {
      if (!this.state.world.killedBosses.baron && !alive("baron") && this.state.world.clearedGroups.voshod) {
        delete this.state.world.clearedGroups.voshod;
        this.triggeredGroups.delete("voshod");
      }
    } else if (step.target === "giant") {
      if (!this.state.world.killedBosses.giant && !alive("giant") && this.state.world.clearedGroups.giant_ash) {
        delete this.state.world.clearedGroups.giant_ash;
        this.triggeredGroups.delete("giant_ash");
      }
    }
  }

  completeStep(qid, opts = {}) {
    if (this._advanceDepth > 12) {
      setTimeout(() => this.completeStep(qid, opts), 0);
      return;
    }
    this._advanceDepth++;
    try {
      const q = QUESTS[qid];
      const qs = this.state.quests[qid];
      if (!q || !qs || qs.status !== "active") return;
      const step = q.steps[qs.step];
      if (!step) return;
      if (step.type === "collect" && step.consume) this.removeItem(step.item, step.count || 1, { noCheck: true });
      if (step.take) {
        for (const t of step.take) this.removeItem(t.id, t.qty || 1, { noCheck: true });
      }
      if (step.grant) {
        for (const g of step.grant) {
          if (g.id.startsWith("key_") && this.countItem(g.id) >= (g.qty || 1)) continue;
          this.addItem(g.id, g.qty || 1, { silent: true, force: true });
        }
      }
      qs.step++;
      qs.progress = 0;
      qs.choiceStarted = false;
      if (qs.step >= q.steps.length) {
        this.finishQuest(qid);
        return;
      }
      this.activateStep(qid);
    } finally {
      this._advanceDepth--;
    }
  }

  finishQuest(qid) {
    const q = QUESTS[qid];
    const qs = this.state.quests[qid];
    if (!q || !qs) return;
    qs.status = "done";
    qs.doneAt = this.state.playTime;
    const r = q.rewards || {};
    if (r.money) this.addMoney(r.money);
    if (r.xp) this.gainXp(r.xp);
    if (r.items) for (const it of r.items) this.addItem(it.id, it.qty || 1, { silent: true, force: true, reward: true });
    if (r.rep) for (const [f, v] of Object.entries(r.rep)) {
      this.state.factions[f] = (this.state.factions[f] || 0) + v;
    }
    if (r.codex) for (const c of r.codex) this.unlockCodex(c, true);
    if (q.type === "side") this.state.stats.contractsDone = (this.state.stats.contractsDone || 0) + 1;
    this.sfx("quest_complete");
    this.safeToast(`Задание выполнено: ${q.title}`, "success");
    this.afterInventoryChange();
    if (q.next && !this.state.quests[q.next] && this.questRequirementsMet(QUESTS[q.next])) {
      if (q.type === "main") {
        this.state.trackedQuest = q.next;
        this.collectTrackedQuest();
      }
      this.startQuest(q.next, { silent: false });
    } else if (q.type === "main" && this.state.trackedQuest === qid) {
      const nextActive = Object.entries(this.state.quests).find(([, s]) => s.status === "active");
      this.state.trackedQuest = nextActive ? nextActive[0] : null;
      this.collectTrackedQuest();
    }
    this.collectTrackedQuest();
    this.ui?.refresh?.();
    if (this.mode === "playing" && !this.state.death) this.saveGame(false);
  }

  async startChoiceDialogue(qid, step) {
    const qs = this.state.quests[qid];
    if (!qs || qs.choiceStarted) return;
    qs.choiceStarted = true;
    const dlg = step.dialogue || {};
    const choices = dlg.choices && dlg.choices.length ? dlg.choices : ENDING_CHOICES.map((c) => ({ id: c.id, text: c.title, action: c.action }));
    const payload = {
      speaker: dlg.speaker || "Эхо",
      role: dlg.role || "Голос «Гелиоса»",
      text: dlg.text || "Ты дошёл. Теперь решай, что делать с голосом.",
      choices: choices.map((c) => ({ id: c.id, text: c.text, action: c.action, desc: c.desc })),
    };
    let chosen = null;
    if (this.ui?.showDialogue) {
      chosen = await new Promise((resolve) => {
        let settled = false;
        const done = (id) => { if (settled) return; settled = true; resolve(id); };
        this.dialogueResolve = done;
        try { this.ui.showDialogue(payload, (id) => done(id)); } catch (e) { done(choices[0]?.id); }
      });
    } else {
      chosen = choices[0]?.id;
    }
    if (this.mode !== "playing") return;
    const choice = choices.find((c) => c.id === chosen) || choices[0];
    const action = choice?.action;
    if (action && action.startsWith("ending:")) {
      const endingId = action.split(":")[1];
      this.completeStep(qid, { endingId });
      // completeStep мог завершить квест; концовка — после наград.
      this.finishEnding(endingId);
    } else {
      this.completeStep(qid, { choiceId: chosen });
    }
  }

  checkCollectQuests() {
    if (this.mode !== "playing") return;
    for (const qid of Object.keys(this.state.quests)) {
      const qs = this.state.quests[qid];
      if (!qs || qs.status !== "active") continue;
      const q = QUESTS[qid];
      const step = q?.steps?.[qs.step];
      if (step && step.type === "collect" && this.hasItem(step.item, step.count || 1)) {
        this.completeStep(qid);
      }
    }
  }

  checkReachQuests() {
    const p = this.state.player;
    for (const qid of Object.keys(this.state.quests)) {
      const qs = this.state.quests[qid];
      if (!qs || qs.status !== "active") continue;
      const q = QUESTS[qid];
      const step = q?.steps?.[qs.step];
      if (!step || step.type !== "reach") continue;
      const pos = this.stepTargetPos(step, q);
      if (pos && dist(p.x, p.y, pos.x, pos.y) <= (step.radius || 6)) {
        this.completeStep(qid);
      }
    }
  }

  questKill(enemy) {
    const ids = Object.keys(this.state.quests);
    for (const qid of ids) {
      const qs = this.state.quests[qid];
      if (!qs || qs.status !== "active") continue;
      const q = QUESTS[qid];
      const step = q?.steps?.[qs.step];
      if (!step || step.type !== "kill") continue;
      const match = step.target === enemy.id || (enemy.waveTag && step.target === enemy.waveTag) || (step.target === "wave_radio" && enemy.waveTag === "radio");
      if (!match) continue;
      qs.progress = Math.min(step.count || 1, (qs.progress || 0) + 1);
      if (qs.progress >= (step.count || 1)) {
        this.completeStep(qid);
      }
    }
  }

  spawnWave(kind) {
    if (kind !== "radio") return;
    const poi = this.world.poiById.radio;
    const spots = [[164.6, 180.2], [171.4, 180.4], [172.6, 177.2], [166.2, 181.8]];
    let spawned = 0;
    for (const [x, y] of spots) {
      const pos = this.world.findFreeSpot(x, y, 0.45, 3) || { x, y };
      const e = this.spawnEnemy("bandit", pos.x, pos.y, { waveTag: "radio", group: "wave_radio", dynamic: false, alert: true });
      e.waveTag = "radio";
      spawned++;
    }
    if (spawned) {
      this.safeToast("Радиоэфир взорвался помехами. К вышке идут люди Синдиката!", "danger");
      this.sfx("radio_static");
      this.addSpeech(poi.x, poi.y - 1, "Он у вышки! Взять его!", "#ffb36b", 3);
      this.radioT = Math.min(this.radioT, 30);
    }
  }

  spawnEnemy(id, x, y, opts = {}) {
    const def = ENEMIES[id];
    if (!def) return null;
    const pos = this.world.findFreeSpot(x, y, def.radius || 0.45, 3) || { x, y };
    const e = {
      uid: uid("en"),
      id, def,
      x: pos.x, y: pos.y,
      hp: def.hp, maxHp: def.hp,
      radius: def.radius || 0.48,
      speed: def.speed || 4,
      angle: opts.angle != null ? opts.angle : Math.random() * TAU,
      state: "idle",
      stateT: 0,
      attackCd: 0.4 + Math.random() * 0.8,
      windup: 0,
      windupMax: def.windup || 0.5,
      attackAim: 0,
      hitFlash: 0,
      alertT: opts.alert ? 6 : 0,
      alerted: !!opts.alert,
      group: opts.group || null,
      dynamic: opts.dynamic !== false && !opts.group && !opts.role,
      role: opts.role || null,
      waveTag: opts.waveTag || null,
      tag: opts.tag || null,
      dead: false,
      phase: 1,
      phaseName: def.phases?.[0]?.name || "",
      teleportCd: 2.2 + Math.random() * 2,
      abilityCd: 1.4 + Math.random() * 1.5,
      summonCount: 0,
      calledAllies: 0,
      strafeDir: Math.random() < 0.5 ? -1 : 1,
      strafeT: 1 + Math.random() * 2,
      misstep: 0,
      boss: !!(def.tags?.includes("boss") || opts.role === "boss" || id === "baron" || id === "echo_guardian"),
      drawScale: def.drawScale || 1,
      aiT: Math.random() * 2,
      lungeT: 0,
      enraged: false,
      pendingBurst: 0,
      burstT: 0,
    };
    if (e.boss) {
      if (id === "echo_guardian") {
        this.activeBoss = e;
        this.safeToast("Хранитель Эха пробуждается", "danger");
        this.sfx("boss_roar");
        this.addShake(6);
      } else if (id === "baron") {
        this.activeBoss = e;
      } else if (id === "giant") {
        this.activeBoss = e;
      }
    }
    this.enemies.push(e);
    return e;
  }

  triggerGroup(id) {
    if (!this.world) return;
    const group = this.world.enemyGroups.find((g) => g.id === id);
    if (!group || this.triggeredGroups.has(id)) return;
    this.triggeredGroups.add(id);
    for (const en of group.enemies) {
      if (en.id === "baron" && this.state.world.killedBosses.baron) continue;
      if (en.id === "giant" && this.state.world.killedBosses.giant) continue;
      const pos = this.world.findFreeSpot(en.x, en.y, 0.55, 3) || { x: en.x, y: en.y };
      const e = this.spawnEnemy(en.id, pos.x, pos.y, { group: id, role: en.role || null, tag: en.tag || null });
      if (e) {
        e.group = id;
        e.dynamic = false;
      }
    }
    if (group.enemies.some((e) => e.id === "baron")) this.barkGroup("baron");
    else if (id === "forester_lair") this.addSpeech(190, 197, "…", "#c96a5a", 1.5);
  }

  spawnEchoBoss() {
    if (this.enemies.some((e) => e.id === "echo_guardian" && !e.dead)) return;
    const e = this.spawnEnemy("echo_guardian", 158.0, 70.2, { role: "boss", group: "echo", dynamic: false });
    if (e) {
      e.waveTag = "echo_boss";
      this.safeToast("Хранитель Эха: «Ты пришёл за ней. Она уже не здесь.»", "danger");
    }
  }

  checkGroupCleared() {
    const groups = new Set(this.enemies.filter((e) => e.group && !e.dead).map((e) => e.group));
    for (const id of Object.keys(this.triggeredGroups)) {
      if (id === "wave_radio" || id === "echo") continue;
      if (!groups.has(id) && !this.state.world.clearedGroups[id]) {
        const had = this.world.enemyGroups.some((g) => g.id === id);
        if (had) {
          this.state.world.clearedGroups[id] = true;
        }
      }
    }
  }

  /* ---------------- Выброс, время, погода ---------------- */

  updateTime(dt) {
    const st = this.state;
    const sph = GAMEPLAY.time.secondsPerHour || 45;
    const prev = st.time.clock;
    st.time.clock += dt / sph;
    if (st.time.clock >= 24) {
      st.time.clock -= 24;
      st.time.day += 1;
      this.safeToast(`День ${st.time.day}. Зона не спит.`, "info");
    }
    // Погода.
    this.weatherLeft -= dt;
    if (this.weatherLeft <= 0) {
      const cur = st.time.weather;
      const opts = WEATHER_ORDER.filter((w) => w !== cur);
      const weights = { clear: 0.32, overcast: 0.27, rain: 0.2, fog: 0.12, storm: 0.09 };
      let total = 0;
      for (const w of opts) total += weights[w] || 0.1;
      let r = Math.random() * total, next = opts[0];
      for (const w of opts) { r -= weights[w] || 0.1; if (r <= 0) { next = w; break; } }
      st.time.weather = next;
      const wdef = WEATHER[next];
      st.time.weatherName = wdef?.name || next;
      this.weatherLeft = randRange(Math.random, (GAMEPLAY.weather.minHours || 2) * 45 * 0.35, (GAMEPLAY.weather.maxHours || 4) * 45 * 0.45);
      this.safeToast(`Погода: ${st.time.weatherName.toLowerCase()}`, "info");
      if (wdef?.ambient?.thunder) this.sfx("thunder");
      this.weatherFlashT = 0;
      this.audio.setWeather?.(next);
    }
  }

  updateEmission(dt) {
    const st = this.state;
    const em = st.world.emission;
    const p = st.player;
    const def = GAMEPLAY.emission;
    if (em.phase === "calm") {
      em.timer -= dt;
      if (em.timer <= def.warning) {
        em.phase = "warning";
        em.timer = def.warning;
        this.sfx("emission_siren");
        this.safeToast("ВЫБРОС ЧЕРЕЗ 35 СЕКУНД. Найди укрытие: костёр, база или крыша!", "danger");
        this.audio.setScene?.("emission");
        this.emissionSheltered = this.world.isSheltered(p.x, p.y);
        this.markFogAround(p.x, p.y, 2);
      }
    } else if (em.phase === "warning") {
      em.timer -= dt;
      if (this.world.isSheltered(p.x, p.y)) this.emissionSheltered = true;
      if (em.timer <= 0) {
        em.phase = "active";
        em.activeLeft = def.active;
        this.emissionWasActive = true;
        this.sfx("emission_blast");
        this.addShake(10);
        this.safeToast("ВЫБРОС. Не выходи на открытое!", "danger");
      }
    } else if (em.phase === "active") {
      em.activeLeft -= dt;
      const sheltered = this.world.isSheltered(p.x, p.y);
      if (sheltered) this.emissionSheltered = true;
      if (!sheltered) {
        this.damagePlayer(def.openDamagePerSec * dt, { ignoreArmor: true, source: "Выброс", silent: true, noBleed: true, noShake: true });
        p.radiation = clamp(p.radiation + def.openRadiationPerSec * dt * (1 - this.getDerivedStats().radResist), 0, 100);
        if (Math.random() < dt * 6) this.addParticle({ x: p.x + randRange(Math.random, -0.7, 0.7), y: p.y + randRange(Math.random, -0.7, 0.7), vx: 0, vy: 0, z: 20 + Math.random() * 20, vz: 40 + Math.random() * 40, life: 0.5, maxLife: 0.5, size: 2 + Math.random() * 2, color: Math.random() < 0.5 ? "#ffb36b" : "#e8e0c8", kind: "spark", gravity: 0 });
      }
      if (em.activeLeft <= 0) {
        em.phase = "after";
        em.afterLeft = 4;
        em.activeLeft = 0;
        em.cycle += 1;
        this.state.stats.emissionsSurvived = (this.state.stats.emissionsSurvived || 0) + 1;
        if (this.emissionSheltered) {
          this.safeToast("Выброс прошёл. Ты переждал его в укрытии.", "success");
        } else {
          this.safeToast("Выброс прошёл. Ты выжил на открытом воздухе — немногие могут этим похвастаться.", "warn");
        }
        this.sfx("emission_end");
        this.audio.setScene?.("explore");
        this.replenishWorldAfterEmission();
        this.advanceEmissionQuests();
        this.unlockCodex("emission", true);
        this.saveGame(false);
      }
    } else if (em.phase === "after") {
      em.afterLeft -= dt;
      if (em.afterLeft <= 0) {
        em.phase = "calm";
        em.timer = randRange(Math.random, def.intervalMin, def.intervalMax) * (this.getDerivedStats().emissionMult || 1);
      }
    }
  }

  replenishWorldAfterEmission() {
    const st = this.state;
    // Артефакты возвращаются в поля.
    for (const a of this.artifacts) {
      if (a.taken) {
        a.taken = false;
        delete st.world.takenArtifacts[a.aid];
      }
    }
    // Травы.
    for (const h of this.world.herbs) {
      if (st.world.pickedHerbs[h.id] && Math.random() < 0.7) {
        delete st.world.pickedHerbs[h.id];
        if (!this.herbs.some((x) => x.id === h.id)) this.herbs.push({ ...h });
      }
    }
    // Аномалии остывают.
    for (const a of this.anomalies) a.pulseT = 1.2 + Math.random() * 1.6;
    // Группы, не связанные с боссами, можно освежить.
    for (const id of ["farm_dogs", "forester_lair"]) {
      if (st.world.clearedGroups[id] && Math.random() < 0.6) {
        delete st.world.clearedGroups[id];
        this.triggeredGroups.delete(id);
      }
    }
    // Редкий шанс найти «Кристалл Эхо» в пси-полях после Выброса.
    if (!this.artifacts.some((a) => a.itemId === "crystal") && Math.random() < 0.65) {
      const witch = this.world.poiById.anomaly_witch;
      const a = { aid: "emission:crystal", itemId: "crystal", x: witch.x - 1.2, y: witch.y + 1.0, taken: false, def: ITEMS.crystal, phase: 1.2, bonus: true };
      this.artifacts.push(a);
      this.safeToast("Говорят, в Ведьмином кругу после Выброса видели «Кристалл Эхо».", "quest");
    }
  }

  advanceEmissionQuests() {
    const ids = Object.keys(this.state.quests);
    for (const qid of ids) {
      const qs = this.state.quests[qid];
      if (!qs || qs.status !== "active") continue;
      const q = QUESTS[qid];
      const step = q?.steps?.[qs.step];
      if (step && step.type === "emission") {
        qs.progress = (qs.progress || 0) + 1;
        if (qs.progress >= (step.count || 1)) this.completeStep(qid);
      }
    }
  }

  /* ---------------- игрок ---------------- */

  updatePlayer(dt) {
    const st = this.state;
    const p = st.player;
    const d = this.getDerivedStats();
    const inp = this.input;

    // Движение: экранные оси → мировые (W — строго вверх по экрану, S — вниз, A/D — влево/вправо).
    const move = this.getMoveInput();
    const mx = move.wx, my = move.wy, mlen = move.mag;

    // Прицел.
    if (inp.touch.active && (inp.touch.aimX || inp.touch.aimY)) {
      // Экранный джойстик → направление в мире.
      const sx = inp.touch.aimX, sy = inp.touch.aimY;
      const wx = sx / 64 + sy / 32;
      const wy = -sx / 64 + sy / 32;
      this.aim.angle = Math.atan2(wy, wx);
    } else if (this.renderer && (inp.mouse.x || inp.mouse.y)) {
      const wpt = this.renderer.screenToWorld(inp.mouse.x, inp.mouse.y);
      if (wpt) this.aim.angle = Math.atan2(wpt.y - p.y, wpt.x - p.x);
    } else {
      this.aim.angle = p.aimAngle || 0;
    }
    // Автоприцел на мобильных / при включённой опции и огне.
    if (inp.touch.active && this.settings.autoAim && (inp.touch.firing || inp.touch.aimX || inp.touch.aimY)) {
      let best = null, bd = 13;
      for (const e of this.enemies) {
        if (e.dead) continue;
        const dd = dist(p.x, p.y, e.x, e.y);
        if (dd < bd && !this.world.segmentBlocked(p.x, p.y, e.x, e.y)) { bd = dd; best = e; }
      }
      if (best) this.aim.angle = Math.atan2(best.y - p.y, best.x - p.x);
    }
    p.aimAngle = this.aim.angle;
    p.facing = angleLerp(p.facing || 0, this.aim.angle, 1 - Math.pow(0.0001, dt));
    this.aim.x = p.x + Math.cos(this.aim.angle) * 4;
    this.aim.y = p.y + Math.sin(this.aim.angle) * 4;

    // Рывок.
    if (this.dodgeT > 0) {
      this.dodgeT -= dt;
      const sp = GAMEPLAY.player.dodgeSpeed || 10;
      const mv = this.world.moveCircle(p.x, p.y, 0.36, Math.cos(this.dodgeAngle) * sp * dt, Math.sin(this.dodgeAngle) * sp * dt);
      p.x = mv.x; p.y = mv.y;
      p.invuln = Math.max(p.invuln || 0, 0.06);
    }
    if (this.dodgeCd > 0) this.dodgeCd -= dt;
    if (p.invuln > 0) p.invuln -= dt;

    const moving = mlen > 0.08;
    const wantSprint = this.isActionHeld("sprint") && moving && p.stamina > 1 && this.dodgeT <= 0;
    const over = this.currentWeight() > d.carryCapacity + 0.05;
    let speed = wantSprint ? d.runSpeed : d.speed;
    if (over) speed *= 0.82;
    if (p.bleeding > 0) speed *= 0.94;
    if (this.dodgeT > 0) speed = 0;

    if (moving && speed > 0) {
      const mv = this.world.moveCircle(p.x, p.y, 0.36, mx * mlen * speed * dt, my * mlen * speed * dt);
      p.x = mv.x; p.y = mv.y;
      this.state.stats.distance = (this.state.stats.distance || 0) + speed * dt * mlen;
      this.stepT = (this.stepT || 0) + dt * (wantSprint ? 1.6 : 1);
      if (this.stepT > 0.36) {
        this.stepT = 0;
        this.sfx("footstep", { surface: this.world.terrainAt(p.x, p.y) });
        if (wantSprint && Math.random() < 0.4) this.addParticle({ x: p.x, y: p.y, vx: randRange(Math.random, -0.4, 0.4), vy: randRange(Math.random, -0.4, 0.4), z: 0, vz: 12, life: 0.45, maxLife: 0.45, size: 5, color: "#9b8f75", kind: "smoke", alpha: 0.35, gravity: -8 });
      }
    } else {
      this.stepT = 0;
    }
    this.input.moving = moving;
    this.input.sprinting = !!(wantSprint && moving);
    // Выносливость.
    if (wantSprint && moving) {
      p.stamina = Math.max(0, p.stamina - (GAMEPLAY.player.staminaDrain || 14) * dt);
    } else if (this.dodgeT <= 0) {
      p.stamina = Math.min(p.maxStamina, p.stamina + (GAMEPLAY.player.staminaRegen || 18) * dt * (p.bleeding > 0 ? 0.7 : 1));
    }

    // Радиация: артефакты + фон региона.
    let rad = d.artifactRad || 0;
    const region = this.world.regionAt(p.x, p.y);
    const safe = this.world.inSafeZone(p.x, p.y, 1);
    if (!safe) rad += (region?.danger || 1) >= 2 ? (region.danger - 1) * 0.22 : 0;
    if (rad > 0) p.radiation = clamp(p.radiation + rad * dt * (1 - d.radResist), 0, 100);
    // Последствия радиации.
    if (p.radiation > GAMEPLAY.player.radiationMild) {
      const sev = p.radiation > GAMEPLAY.player.radiationSevere;
      p.hp -= (sev ? 2.4 : 0.55) * dt;
      if (p.hp <= 0) this.die("Острая лучевая болезнь");
    }
    // Кровотечение.
    if (p.bleeding > 0) {
      p.hp -= 1.15 * p.bleeding * dt;
      if (Math.random() < dt * 1.4 * p.bleeding) {
        this.addParticle({ x: p.x + randRange(Math.random, -0.2, 0.2), y: p.y + randRange(Math.random, -0.2, 0.2), vx: 0, vy: 0, z: 14, vz: 4, life: 0.5, maxLife: 0.5, size: 2.2, color: "#a83a32", kind: "blood", gravity: 30 });
      }
      if (p.hp <= 0) this.die("Потеря крови");
    }
    // Регенерация.
    if (p.hp > 0 && p.hp < p.maxHp && p.bleeding <= 0 && p.radiation < GAMEPLAY.player.radiationMild) {
      p.hp = Math.min(p.maxHp, p.hp + d.regen * dt);
    }
    p.hp = clamp(p.hp, 0, p.maxHp);
    p.stamina = clamp(p.stamina, 0, p.maxStamina);
    p.radiation = clamp(p.radiation, 0, 100);

    // Оружие: стрельба/перезарядка.
    this.updateWeapon(dt);

    // Шаги по квестам.
    this.checkReachQuests();
    // Исследование.
    this.discoverT -= dt;
    if (this.discoverT <= 0) {
      this.discoverT = 0.5;
      this.markFogAround(p.x, p.y, 2);
      this.checkDiscovery();
    }
    // Трекер.
    this.collectTrackedQuest();
  }

  checkDiscovery() {
    const p = this.state.player;
    for (const poi of POIS) {
      if (this.state.world.discovered[poi.id]) continue;
      const rad = (poi.radius || 8) + (poi.type === "anomaly" ? 4 : 6);
      if (dist(p.x, p.y, poi.x, poi.y) <= rad) {
        this.state.world.discovered[poi.id] = true;
        this.state.stats.discoveries = (this.state.stats.discoveries || 0) + 1;
        this.gainXp(25, { silent: true });
        this.sfx("quest_new");
        this.safeToast(`Обнаружено: ${poi.name} (+25 XP)`, "quest");
        this.unlockCodex("sector17", true);
        this.ui?.refresh?.();
      }
    }
  }

  /* ---------------- оружие игрока ---------------- */

  getActiveWeapon() {
    const eq = this.state.equipment;
    const slot = eq.weapons[eq.activeWeapon];
    if (!slot) return null;
    const def = ITEMS[slot.id];
    if (!def) return null;
    const up = this.state.upgrades[slot.id] || 0;
    return {
      slot, def, slotIndex: eq.activeWeapon, up,
      magSize: Math.round((def.magSize || 0) * (1 + 0.1 * up)),
      damage: (def.damage || 0) * (1 + 0.12 * up) * (1 + (this.getDerivedStats().damageBonus || 0)),
      reload: (def.reload || 1) * (1 - 0.08 * up),
    };
  }

  switchWeapon(slotIndex) {
    if (this.mode !== "playing") return;
    const eq = this.state.equipment;
    if (slotIndex === eq.activeWeapon) return;
    if (!eq.weapons[slotIndex]) { this.sfx("empty"); return; }
    eq.activeWeapon = slotIndex;
    this.playerReload = null;
    this.fireCd = Math.max(this.fireCd || 0, 0.16);
    this.sfx("ui_click");
    this.ui?.refresh?.();
  }

  cycleWeapon() {
    const eq = this.state.equipment;
    const other = 1 - eq.activeWeapon;
    if (eq.weapons[other]) this.switchWeapon(other);
  }

  startReload() {
    if (this.playerReload || this.mode !== "playing") return false;
    const w = this.getActiveWeapon();
    if (!w) return false;
    const slot = w.slot;
    if (slot.mag >= w.magSize) { this.sfx("empty"); return false; }
    if (!w.def.ammo || this.countItem(w.def.ammo) <= 0) {
      this.safeToast("Нет патронов", "warn");
      this.sfx("empty");
      return false;
    }
    this.playerReload = { slot: w.slotIndex, left: w.reload, total: w.reload, weapon: w.def.id };
    this.sfx("reload");
    return true;
  }

  reload() { this.startReload(); }

  finishReload() {
    const r = this.playerReload;
    if (!r) return;
    this.playerReload = null;
    const eq = this.state.equipment;
    const slot = eq.weapons[r.slot];
    if (!slot) return;
    const def = ITEMS[slot.id];
    if (!def || !def.ammo) return;
    const up = this.state.upgrades[slot.id] || 0;
    const magSize = Math.round((def.magSize || 0) * (1 + 0.1 * up));
    const need = magSize - slot.mag;
    const have = this.countItem(def.ammo);
    const take = Math.min(need, have);
    if (take > 0) {
      this.removeItem(def.ammo, take, { noCheck: true });
      slot.mag += take;
      this.afterInventoryChange();
    }
  }

  updateWeapon(dt) {
    const p = this.state.player;
    this.fireCd = Math.max(0, (this.fireCd || 0) - dt);
    this.meleeCd = Math.max(0, (this.meleeCd || 0) - dt);
    this.boltCd = Math.max(0, (this.boltCd || 0) - dt);
    if (this.playerReload) {
      this.playerReload.left -= dt;
      if (this.playerReload.left <= 0) this.finishReload();
    }
    const firing = this.isActionHeld("fire") || (this.input.touch.active && this.input.touch.firing);
    if (!firing || this.dodgeT > 0) return;
    if (this.playerReload) return;
    if (this.fireCd > 0) return;
    const w = this.getActiveWeapon();
    if (!w) {
      this.meleeAttack();
      return;
    }
    if (w.slot.mag <= 0) {
      if (w.def.ammo && this.countItem(w.def.ammo) > 0) {
        if (!this.playerReload) this.startReload();
      } else {
        if (!this.emptyToastT || this.state.playTime - this.emptyToastT > 1.6) {
          this.emptyToastT = this.state.playTime;
          this.sfx("empty");
          this.safeToast("Патроны кончились. V — нож, Q — болт.", "warn");
        }
        this.fireCd = 0.25;
      }
      return;
    }
    this.fireWeapon(w);
  }

  fireWeapon(w) {
    const p = this.state.player;
    const def = w.def;
    const slot = w.slot;
    const d = this.getDerivedStats();
    slot.mag -= 1;
    this.state.stats.shotsFired = (this.state.stats.shotsFired || 0) + 1;
    this.fireCd = 1 / Math.max(0.2, def.fireRate || 2);
    this.muzzleFlash = 0.09;
    const mzX = p.x + Math.cos(this.aim.angle) * 0.7;
    const mzY = p.y + Math.sin(this.aim.angle) * 0.7;
    this.muzzlePos = { x: mzX, y: mzY, angle: this.aim.angle };
    this.noise = Math.min(1, this.noise + 0.62);
    this.alertEnemiesInRange(19);
    this.shake = Math.min(9, (this.shake || 0) + (def.weaponClass === "shotgun" || def.weaponClass === "sniper" ? 3.2 : 1.4));
    const soundName = { pistol: "shoot_pistol", smg: "shoot_smg", shotgun: "shoot_shotgun", rifle: "shoot_rifle", sniper: "shoot_sniper" }[def.weaponClass] || "shoot_rifle";
    this.sfx(soundName);
    const pellets = def.pellets || 1;
    const spread = (def.spread || 2) * (this.dodgeT > 0 ? 1.6 : 1);
    const critChance = 0.06 + (d.critBonus || 0) + (def.crit ? def.crit / 100 : 0);
    for (let i = 0; i < pellets; i++) {
      const ang = this.aim.angle + (Math.random() - 0.5) * 2 * (spread * Math.PI / 180) * (pellets > 1 ? 1.5 : 1);
      const speed = def.weaponClass === "sniper" ? 62 : def.weaponClass === "shotgun" ? 36 : 46;
      const range = def.range || 14;
      const crit = Math.random() < critChance;
      const dmg = Math.max(1, w.damage * (crit ? 1.65 : 1) * (0.92 + Math.random() * 0.16));
      this.projectiles.push({
        x: mzX, y: mzY, px: mzX, py: mzY,
        vx: Math.cos(ang) * speed, vy: Math.sin(ang) * speed,
        life: range / speed + 0.08, maxLife: range / speed + 0.08,
        team: "player", kind: "bullet",
        damage: dmg, crit, pierce: def.pierce || 0, hit: [],
        color: def.weaponClass === "sniper" ? "#fff2c8" : "#ffd27a",
        size: def.weaponClass === "sniper" ? 3.2 : 2.1,
        source: def.id, range,
      });
    }
    // Вспышка и гильза.
    this.addParticle({ x: mzX, y: mzY, vx: Math.cos(this.aim.angle) * 2, vy: Math.sin(this.aim.angle) * 2, z: 24, vz: 6, life: 0.08, maxLife: 0.08, size: 10, color: "#ffe2a0", kind: "flash", add: true, gravity: 0 });
    this.addParticle({ x: mzX, y: mzY, vx: Math.cos(this.aim.angle + 1.7) * 1.6, vy: Math.sin(this.aim.angle + 1.7) * 1.6, z: 20, vz: 20, life: 0.55, maxLife: 0.55, size: 1.8, color: "#e8c27a", kind: "casing", gravity: 60 });
    if (p.hp > 0 && slot.mag === 0) {
      // Автоперезарядка после опустошения магазина.
      this.reloadT = 0.28;
    }
  }

  meleeAttack() {
    if (this.mode !== "playing" || this.dodgeT > 0) return;
    if (this.meleeCd > 0) return;
    this.meleeCd = 0.48;
    const p = this.state.player;
    const d = this.getDerivedStats();
    this.noise = Math.min(1, this.noise + 0.18);
    this.sfx("knife");
    this.swing = 0.18;
    this.alertEnemiesInRange(5);
    const range = 1.75;
    let hitAny = false;
    for (const e of this.enemies) {
      if (e.dead) continue;
      const dd = dist(p.x, p.y, e.x, e.y);
      if (dd > range + e.radius) continue;
      const ang = Math.atan2(e.y - p.y, e.x - p.x);
      if (Math.abs(angleDiff(this.aim.angle, ang)) > Math.PI * 0.62) continue;
      const dmg = 24 * (1 + (d.damageBonus || 0)) * (1 + (d.critBonus || 0) * 0.5);
      this.damageEnemy(e, dmg, { crit: Math.random() < 0.15 + (d.critBonus || 0), source: "melee", knock: 0.5 });
      hitAny = true;
      this.addParticle({ x: e.x, y: e.y, vx: 0, vy: 0, z: 26, vz: 10, life: 0.2, maxLife: 0.2, size: 9, color: "#ffd9a0", kind: "slash", add: true, gravity: 0 });
    }
    if (hitAny) this.addShake(1.4);
  }

  throwBolt() {
    if (this.mode !== "playing" || this.boltCd > 0) return;
    this.boltCd = GAMEPLAY.bolt?.cooldown || 0.7;
    const p = this.state.player;
    const ang = this.aim.angle;
    const sp = 13;
    this.bolts.push({
      x: p.x + Math.cos(ang) * 0.6, y: p.y + Math.sin(ang) * 0.6,
      vx: Math.cos(ang) * sp, vy: Math.sin(ang) * sp,
      life: 0.52, maxLife: 0.52, rot: Math.random() * TAU,
    });
    this.sfx("bolt_throw");
    this.noise = Math.min(1, this.noise + 0.12);
  }

  dodge() {
    if (this.mode !== "playing" || this.dodgeT > 0 || (this.dodgeCd || 0) > 0) return;
    const p = this.state.player;
    const cost = GAMEPLAY.player.dodgeStamina || 18;
    if (p.stamina < cost) { this.sfx("empty"); return; }
    // Рывок — в сторону экранного движения (или прицела, если герой стоит).
    const mv = this.getMoveInput();
    let ang;
    if (mv.mag > 0.1) ang = Math.atan2(mv.wy, mv.wx);
    else ang = this.aim.angle;
    p.stamina -= cost;
    this.dodgeT = GAMEPLAY.player.dodgeTime || 0.16;
    this.dodgeAngle = ang;
    this.dodgeCd = GAMEPLAY.player.dodgeCooldown || 1.2;
    p.invuln = 0.26;
    this.sfx("dodge");
    this.addParticle({ x: p.x, y: p.y, vx: 0, vy: 0, z: 4, vz: 10, life: 0.35, maxLife: 0.35, size: 12, color: "#c8bfa8", kind: "smoke", alpha: 0.3, gravity: -6 });
  }

  /* ---------------- урон игроку/смерть ---------------- */

  damagePlayer(amount, opts = {}) {
    if (!this.state || this.mode !== "playing") return;
    const p = this.state.player;
    if (p.invuln > 0 && !opts.ignoreInvuln) return;
    if (p.hp <= 0) return;
    let dmg = amount;
    if (!opts.ignoreArmor) {
      const d = this.getDerivedStats();
      dmg *= (1 - d.armor);
      if (opts.psi) dmg *= (1 - (d.psiResist || 0) * 0.8);
    } else if (opts.anomaly) {
      dmg *= (1 - (this.getDerivedStats().anomalyResist || 0));
    }
    if (opts.mult) dmg *= opts.mult;
    if (opts.fromEnemy) dmg *= this.getDerivedStats().enemyDamageMult || 1;
    if (dmg <= 0) return;
    p.hp -= dmg;
    this.lastDamageT = this.state.playTime;
    if (!opts.silent) {
      this.hurtFlash = Math.min(1, (this.hurtFlash || 0) + 0.55);
      this.shake = Math.min(11, (this.shake || 0) + (opts.shake != null ? opts.shake : 2.2));
      this.sfx("hurt");
    }
    if (!opts.noBleed && p.hp > 0 && (opts.bleedChance != null ? Math.random() < opts.bleedChance : (opts.fromEnemy && Math.random() < 0.16))) {
      if (p.bleeding < 3) {
        p.bleeding += 1;
        this.safeToast("Кровотечение! Используй бинт (4).", "danger");
      }
    }
    if (p.hp <= 0) {
      p.hp = 0;
      this.die(opts.source || "Ты не пережил встречу с Зоной");
    }
  }

  addShake(v) {
    if (this.settings.screenShake === false) return;
    this.shake = Math.min(14, (this.shake || 0) + v);
  }

  die(cause) {
    if (this.mode !== "playing") return;
    this.mode = "dead";
    const p = this.state.player;
    p.alive = false;
    this.state.stats.deaths = (this.state.stats.deaths || 0) + 1;
    this.state.death = {
      cause: cause || "Зона не прощает ошибок",
      lostMoney: Math.round((p.money || 0) * (GAMEPLAY.death.moneyLossPct || 20) / 100),
      timeAlive: this.state.playTime,
      location: this.world.nearestPoi(p.x, p.y)?.poi?.name || this.world.regionAt(p.x, p.y).name,
    };
    this.clearInput();
    this.sfx("death");
    this.audio.setScene?.("ending");
    this.ui?.setPrompt?.(null);
    this.ui?.closePanel?.();
    setTimeout(() => {
      if (this.mode === "dead") this.ui?.openPanel?.("death");
    }, 320);
  }

  getDeathInfo() {
    const d = this.state?.death || {};
    return {
      cause: d.cause || "Зона не прощает ошибок",
      lostMoney: d.lostMoney || 0,
      timeAlive: d.timeAlive || 0,
      location: d.location || "",
      stats: this.recordsStats(),
    };
  }

  respawn() {
    if (!this.state) return;
    const st = this.state;
    const p = st.player;
    const d = GAMEPLAY.death;
    const loss = Math.round((p.money || 0) * (d.moneyLossPct || 20) / 100);
    p.money = Math.max(0, p.money - loss);
    p.hp = Math.round(p.maxHp * (d.healthPct || 60) / 100);
    p.stamina = p.maxStamina;
    p.radiation = d.radiation || 35;
    p.bleeding = 0;
    p.alive = true;
    p.invuln = 1.2;
    st.death = null;
    const camp = this.lastCamp || { x: 49.5, y: 266.5, poiId: "base_rubezh" };
    const spot = this.world.findFreeSpot(camp.x + 0.6, camp.y + 0.8, 0.42, 4) || { x: camp.x, y: camp.y };
    p.x = spot.x; p.y = spot.y;
    this.enemies = this.enemies.filter((e) => e.dynamic);
    this.projectiles = [];
    this.bolts = [];
    this.aoes = [];
    this.mode = "playing";
    p.invuln = 1.4;
    this.world.findFreeSpot(p.x, p.y, 0.45);
    this.renderer?.snap?.(p.x, p.y);
    this.ui?.closePanel?.();
    this.ui?.showHUD?.(true);
    this.audio.setScene?.("explore");
    this.syncDerived();
    this.afterInventoryChange();
    this.safeToast(`Ты очнулся у костра. Потеряно ${fmtMoney(loss)}.`, "warn");
    this.saveGame(false);
    this.ui?.refresh?.();
  }

  /* ---------------- урон врагам / смерть врага ---------------- */

  damageEnemy(e, amount, opts = {}) {
    if (!e || e.dead) return;
    let dmg = amount;
    if (opts.crit) dmg *= 1.6;
    e.hp -= dmg;
    e.hitFlash = 0.14;
    e.alertT = Math.max(e.alertT, 7);
    e.alerted = true;
    if (!e.boss || opts.crit) {
      if (this.settings.damageNumbers !== false) {
        this.damageNumbers.push({
          x: e.x + randRange(Math.random, -0.25, 0.25), y: e.y - 0.5,
          text: `${Math.round(dmg)}${opts.crit ? "!" : ""}`, color: opts.crit ? "#ffe08a" : "#f4ecdc",
          life: 0.72, maxLife: 0.72, size: opts.crit ? 18 : 13, vy: -0.7,
        });
      }
    }
    // Кровь/искры.
    const pal = e.def.palette || {};
    const bloodColor = e.def.faction === "mutant" ? "#7e2f2a" : "#a83a32";
    for (let i = 0; i < (opts.crit ? 7 : 4); i++) {
      this.addParticle({
        x: e.x, y: e.y, vx: randRange(Math.random, -2.2, 2.2), vy: randRange(Math.random, -2.2, 2.2),
        z: 22 + Math.random() * 10, vz: randRange(Math.random, 20, 70),
        life: 0.4 + Math.random() * 0.3, maxLife: 0.7, size: 1.8 + Math.random() * 1.6,
        color: Math.random() < 0.2 ? pal.accent || "#ffb36b" : bloodColor, kind: "blood", gravity: 80,
      });
    }
    if (opts.knock && !e.boss) {
      const ang = opts.angle != null ? opts.angle : this.aim.angle;
      const nx = e.x + Math.cos(ang) * opts.knock;
      const ny = e.y + Math.sin(ang) * opts.knock;
      const mv = this.world.moveCircle(e.x, e.y, e.radius, nx - e.x, ny - e.y);
      e.x = mv.x; e.y = mv.y;
    }
    this.sfx("hit");
    if (e.hp <= 0) {
      e.hp = 0;
      this.killEnemy(e);
    } else {
      if (e.boss) this.updateBossPhase(e);
      // Призыв на помощь.
      if (e.def.faction !== "mutant" && Math.random() < 0.35) this.alertGroup(e, 8);
    }
  }

  updateBossPhase(e) {
    if (!e.def.phases) return;
    const frac = e.hp / e.maxHp;
    let phase = 1;
    for (const ph of e.def.phases) {
      if (frac <= (ph.hpMax ?? 1) && frac > (ph.hpMin ?? 0)) { phase = ph.id; break; }
    }
    if (phase !== e.phase) {
      e.phase = phase;
      const ph = e.def.phases.find((p) => p.id === phase);
      e.phaseName = ph?.name || "";
      e.attackCd = 0.6;
      this.safeToast(`${e.def.name}: «${e.phaseName}»`, "danger");
      this.addShake(5);
      this.sfx("boss_roar");
      this.rings.push({ x: e.x, y: e.y, r: 0.4, maxR: 4.5, life: 0.6, maxLife: 0.6, color: "#ffb36b", width: 3 });
    }
  }

  alertEnemiesInRange(radius) {
    const p = this.state.player;
    for (const e of this.enemies) {
      if (e.dead) continue;
      if (e.id === "order" && (this.state.factions.order ?? 0) >= -40) continue;
      if (dist(e.x, e.y, p.x, p.y) <= radius + (e.def.detect || 10) * 0.35) {
        e.alertT = Math.max(e.alertT, 7);
        e.alerted = true;
      }
    }
  }

  alertGroup(src, radius) {
    for (const e of this.enemies) {
      if (e.dead || e === src) continue;
      if (dist(e.x, e.y, src.x, src.y) <= radius) {
        e.alertT = Math.max(e.alertT, 6);
        e.alerted = true;
      }
    }
  }

  killEnemy(e) {
    if (e.dead) return;
    e.dead = true;
    e.deathT = 0;
    const st = this.state;
    const p = st.player;
    st.stats.kills = (st.stats.kills || 0) + 1;
    if (e.def.faction === "mutant") st.stats.mutants = (st.stats.mutants || 0) + 1;
    else st.stats.humans = (st.stats.humans || 0) + 1;
    if (!e.boss) this.gainXp(e.def.xp || 10);
    else this.gainXp(e.def.xp || 100);
    // Деньги.
    if (e.def.money) {
      const m = Math.round(randRange(Math.random, e.def.money[0], e.def.money[1]));
      if (m > 0) {
        this.addMoney(m);
        this.addParticle({ x: e.x, y: e.y - 0.2, vx: 0, vy: 0, z: 24, vz: 16, life: 0.8, maxLife: 0.8, size: 9, color: "#f2c66b", kind: "coin", gravity: 30 });
        this.damageNumbers.push({ x: e.x, y: e.y - 0.8, text: `+${m} ₽`, color: "#f2c66b", life: 1.0, maxLife: 1.0, size: 13, vy: -0.55 });
      }
    }
    // Репутация.
    const rep = e.def.repFaction;
    if (rep === "syndicate") {
      st.factions.free = (st.factions.free || 0) + 1;
      st.factions.order = (st.factions.order || 0) + 1;
    }
    if (e.id === "order") st.factions.order = (st.factions.order || 0) - 12;
    // Флаги боссов.
    if (e.id === "baron") {
      st.world.killedBosses.baron = true;
      st.world.killedBosses["baron_" + e.group] = true;
      st.stats.bosses = (st.stats.bosses || 0) + 1;
      this.barkGroup("baron_death");
    }
    if (e.id === "giant") {
      st.world.killedBosses.giant = true;
      st.stats.bosses = (st.stats.bosses || 0) + 1;
    }
    if (e.id === "echo_guardian") {
      st.world.killedBosses.echo_guardian = true;
      st.stats.bosses = (st.stats.bosses || 0) + 1;
      this.activeBoss = null;
      this.addShake(10);
      this.rings.push({ x: e.x, y: e.y, r: 0.5, maxR: 8, life: 1.1, maxLife: 1.1, color: "#7fe7ff", width: 4 });
    }
    // Лут.
    const loot = [];
    for (const l of e.def.loot || []) {
      const ldef = ITEMS[l.id];
      if (!ldef || ldef.quest || ldef.type === "quest") continue;
      if (Math.random() <= (l.chance != null ? l.chance : 0.5)) {
        const qty = Math.round(randRange(Math.random, l.min || 1, l.max || l.min || 1));
        if (qty > 0) loot.push({ id: l.id, qty });
      }
    }
    if (e.id === "echo_guardian") {
      loot.push({ id: "crystal", qty: 1 }, { id: "medkit", qty: 2 }, { id: "antirad", qty: 2 });
    }
    if (e.id === "giant") loot.push({ id: "mutant_heart", qty: 1 });
    if (loot.length) {
      const cid = uid("corpse");
      const c = { id: cid, x: e.x, y: e.y, title: `Тело: ${e.def.name}`, items: loot, dynamic: true, visual: "body" };
      this.containers.set(cid, c);
      this.lootVisuals.push({ id: cid, x: e.x, y: e.y, kind: "corpse", enemy: e.id });
      st.world.containers = st.world.containers || {};
      st.world.containers[cid] = { items: loot, dynamic: true };
    }
    // Партиклы смерти.
    this.sfx(e.def.faction === "mutant" ? "mutant_death" : "death");
    for (let i = 0; i < 10; i++) {
      this.addParticle({ x: e.x, y: e.y, vx: randRange(Math.random, -2.5, 2.5), vy: randRange(Math.random, -2.5, 2.5), z: 18 + Math.random() * 14, vz: randRange(Math.random, 20, 60), life: 0.5 + Math.random() * 0.5, maxLife: 1, size: 2 + Math.random() * 2, color: e.def.faction === "mutant" ? "#7e2f2a" : "#8c3a32", kind: "blood", gravity: 70 });
    }
    // Квесты.
    this.questKill(e);
    this.checkGroupCleared();
    this.saveGame(false);
  }

  /* ---------------- ИИ врагов ---------------- */

  updateEnemies(dt) {
    const p = this.state.player;
    this.noise = Math.max(0, this.noise - dt * 0.35);
    if (this.autoSaveT >= 0) this.autoSaveT += dt;
    for (let i = this.enemies.length - 1; i >= 0; i--) {
      const e = this.enemies[i];
      if (e.dead) {
        e.deathT = (e.deathT || 0) + dt;
        if (e.deathT > 9) this.enemies.splice(i, 1);
        continue;
      }
      const d = dist(e.x, e.y, p.x, p.y);
      if (e.dynamic && d > 62) { this.enemies.splice(i, 1); continue; }
      if (!e.dynamic && !e.boss && d > 90) { this.enemies.splice(i, 1); continue; }
      e.hitFlash = Math.max(0, (e.hitFlash || 0) - dt);
      e.attackCd = Math.max(0, (e.attackCd || 0) - dt);
      e.alertT = Math.max(0, (e.alertT || 0) - dt);
      e.alerted = e.alertT > 0;
      this.updateEnemy(e, dt, d);
    }
    // Босс-бар.
    if (this.activeBoss && (this.activeBoss.dead || !this.enemies.includes(this.activeBoss))) this.activeBoss = null;
    // Возврат босса/волны после смерти игрока.
    this.bossRespawnT -= dt;
    if (this.bossRespawnT <= 0) {
      this.bossRespawnT = 1.4;
      if (this.isQuestActive("main_06")) {
        const qs = this.state.quests.main_06;
        const q = QUESTS.main_06;
        const step = q?.steps?.[qs?.step];
        if (step && step.type === "kill" && step.target === "echo_guardian" && !this.state.world.killedBosses.echo_guardian && !this.enemies.some((e) => e.id === "echo_guardian" && !e.dead)) {
          this.spawnEchoBoss();
        }
      }
      if (this.isQuestActive("main_03")) {
        const qs = this.state.quests.main_03;
        const q = QUESTS.main_03;
        const step = q?.steps?.[qs?.step];
        if (step && step.type === "kill" && step.target === "wave_radio" && (qs.progress || 0) < (step.count || 4) && !this.enemies.some((e) => e.waveTag === "radio" && !e.dead)) {
          this.spawnWave("radio");
        }
      }
    }
  }

  updateEnemy(e, dt, d) {
    const p = this.state.player;
    const def = e.def;
    const kind = def.kind;
    // Нейтральный Орден.
    if (e.id === "order" && (this.state.factions.order ?? 0) >= -40) {
      this.patrolEnemy(e, dt);
      return;
    }
    if (p.hp <= 0) return;
    const los = !this.world.segmentBlocked(e.x, e.y, p.x, p.y);
    // Обнаружение.
    let detect = def.detect || 12;
    const hour = this.state.time.clock;
    const isNight = hour >= 21 || hour < 5;
    if (isNight) detect *= 0.82;
    if (p.bleeding > 0) detect *= 1.05;
    if (!e.alerted && d < detect && los) {
      e.alerted = true;
      e.alertT = 7 + Math.random() * 3;
      if (Math.random() < 0.55) this.enemyBark(e);
    }
    if (!e.alerted && this.noise > 0.14 && d < 16 * (0.5 + this.noise)) {
      e.alertT = Math.max(e.alertT, 5); e.alerted = true;
    }
    if (!e.alerted) {
      if (kind === "controller" || kind === "giant") { if (d < 10) { e.alertT = 5; e.alerted = true; } }
      if (!e.alerted) { this.patrolEnemy(e, dt); return; }
    }
    e.alertT = Math.max(e.alertT, 2.2);
    e.state = "chase";
    // Особые боссы.
    if (e.id === "echo_guardian") { this.updateEchoGuardian(e, dt, d, los); return; }
    if (e.id === "baron") { this.updateBaron(e, dt, d, los); return; }
    if (def.attackType === "ranged" && def.ranged) {
      this.updateRangedEnemy(e, dt, d, los);
    } else if (def.attackType === "psi") {
      this.updatePsiEnemy(e, dt, d, los);
    } else {
      this.updateMeleeEnemy(e, dt, d, los);
    }
  }

  patrolEnemy(e, dt) {
    if (!e.wanderT || e.wanderT <= 0) {
      e.wanderT = 2.5 + Math.random() * 4;
      e.wanderA = e.angle + randRange(Math.random, -1.5, 1.5);
    }
    e.wanderT -= dt;
    e.state = "patrol";
    const sp = (e.speed || 3) * 0.28;
    const mv = this.world.moveCircle(e.x, e.y, e.radius, Math.cos(e.wanderA) * sp * dt, Math.sin(e.wanderA) * sp * dt);
    e.x = mv.x; e.y = mv.y;
    e.angle = angleLerp(e.angle, e.wanderA, dt * 2);
  }

  moveEnemyToward(e, tx, ty, speed, dt, strafe = 0) {
    let ang = Math.atan2(ty - e.y, tx - e.x);
    if (strafe) ang += strafe;
    // Обход препятствий: если впереди стена — пробуем вбок.
    let moved = false;
    for (const off of [0, 0.5, -0.5, 1.0, -1.0]) {
      const a = ang + off;
      const nx = e.x + Math.cos(a) * speed * dt;
      const ny = e.y + Math.sin(a) * speed * dt;
      if (!this.world.collidesAt(nx, ny, e.radius)) {
        e.x = nx; e.y = ny; moved = true; e.angle = angleLerp(e.angle, a, dt * 5); break;
      }
    }
    if (!moved) {
      // Разворот.
      e.x = Math.max(1.5, Math.min(WORLD_SIZE - 1.5, e.x + randRange(Math.random, -0.2, 0.2)));
      e.y = Math.max(1.5, Math.min(WORLD_SIZE - 1.5, e.y + randRange(Math.random, -0.2, 0.2)));
    }
    // Расталкивание своих.
    for (const o of this.enemies) {
      if (o === e || o.dead) continue;
      const dx = e.x - o.x, dy = e.y - o.y;
      const dd = Math.hypot(dx, dy);
      const min = e.radius + o.radius + 0.12;
      if (dd > 0.001 && dd < min) {
        const push = (min - dd) * 0.5;
        const nx = e.x + (dx / dd) * push, ny = e.y + (dy / dd) * push;
        if (!this.world.collidesAt(nx, ny, e.radius)) { e.x = nx; e.y = ny; }
      }
    }
  }

  updateMeleeEnemy(e, dt, d, los) {
    const p = this.state.player;
    const def = e.def;
    const rage = e.enraged ? 1.15 : 1;
    if (e.windup > 0) {
      e.windup -= dt;
      const aim = e.attackAim;
      if (e.windup <= 0) {
        // Удар.
        let range = def.attackRange || 1.2;
        if (def.tags?.includes("leap")) range += 0.8;
        if (def.tags?.includes("charge")) range += 0.5;
        const inRange = dist(e.x, e.y, p.x, p.y) <= range + e.radius + 0.55;
        const inArc = Math.abs(angleDiff(aim, Math.atan2(p.y - e.y, p.x - e.x))) < 1.1 || dist(e.x, e.y, p.x, p.y) < 1.4;
        if (inRange && inArc) {
          this.damagePlayer(def.damage * (e.enraged ? 1.15 : 1), { fromEnemy: true, source: def.name, bleedChance: 0.28, shake: 3 });
          this.addParticle({ x: p.x, y: p.y, vx: 0, vy: 0, z: 22, vz: 12, life: 0.22, maxLife: 0.22, size: 9, color: "#ffd9a0", kind: "slash", add: true, gravity: 0 });
        }
        this.sfx(def.kind === "bloodsucker" ? "mutant_bite" : "mutant_bite");
        e.attackCd = (def.attackCd || 1.2) * (e.enraged ? 0.82 : 1);
        e.attackAim = 0;
      }
      return;
    }
    if (def.kind === "giant") {
      // Медленный AoE.
      if (d <= (def.attackRange || 2) + 0.8 && e.attackCd <= 0) {
        e.windup = def.windup || 0.8;
        e.attackAim = Math.atan2(p.y - e.y, p.x - e.x);
        e.attackCd = (def.attackCd || 2) + 0.4;
        this.addAoe(e.x, e.y, 2.9, e.windup + 0.1, def.damage, { color: "#ff9b5a", source: def.name, follow: e, offsetY: 0.3, shake: 6 });
        this.sfx("boss_roar");
        this.addSpeech(e.x, e.y - 1.2, "Р-Р-РАХ!", "#ffb36b", 1.2);
      } else if (d > 1.5) {
        this.moveEnemyToward(e, p.x, p.y, e.speed * (e.enraged ? 1.1 : 1), dt);
      }
      if (e.attackCd > 0 && e.attackCd > 0.2) this.alertGroup(e, 9);
      return;
    }
    // Быстрые мутанты.
    const isDog = def.kind === "dog";
    const isBoar = def.kind === "boar";
    const isSnork = def.kind === "snork";
    const isBlood = def.kind === "bloodsucker";
    let targetDist = def.attackRange || 1.1;
    // Собаки кружат.
    let strafe = 0;
    if (isDog) {
      strafe = Math.sin((this.state.playTime + e.uid.length) * 2.2 + (e.uid.charCodeAt(e.uid.length - 1) || 0)) * 0.8;
      if (d > 1.3) strafe *= 0.6;
    }
    if (isBlood && d > 6) {
      // Маскировка: подкрадывается.
      e.cloak = true;
    } else {
      e.cloak = false;
    }
    if (d > targetDist && e.lungeT <= 0) {
      let sp = e.speed * rage;
      if (e.lungeT > 0) sp *= 2;
      this.moveEnemyToward(e, p.x, p.y, sp, dt, strafe);
    }
    if (isSnork && d < 6 && e.attackCd <= 0.2 && e.lungeCd == null) e.lungeCd = 0;
    // Рывок снорка/кабана/кровососа.
    if (e.lungeT > 0) {
      e.lungeT -= dt;
      const sp = e.speed * 2.2;
      e.x += Math.cos(e.attackAim) * sp * dt;
      e.y += Math.sin(e.attackAim) * sp * dt;
      if (this.world.collidesAt(e.x, e.y, e.radius)) {
        const back = this.world.moveCircle(e.x, e.y, e.radius, -Math.cos(e.attackAim) * 0.3, -Math.sin(e.attackAim) * 0.3);
        e.x = back.x; e.y = back.y;
      }
      if (d <= targetDist + 0.6 && e.attackCd <= 0.45) {
        e.lungeT = 0;
      }
    }
    if (d <= targetDist + 0.55 && e.attackCd <= 0) {
      // Старт замаха.
      e.windup = def.windup || 0.35;
      e.attackAim = Math.atan2(p.y - e.y, p.x - e.x);
      if (isBoar || isSnork || isBlood) {
        if (!e.lungeWindup) {
          e.lungeWindup = true;
          e.attackAim = Math.atan2(p.y - e.y, p.x - e.x);
        }
      }
      this.sfx(def.kind === "bloodsucker" ? "mutant_growl" : "mutant_growl", { pitch: isDog ? 1.3 : isBoar ? 0.7 : 1 });
      if (Math.random() < 0.3) this.enemyBark(e);
      // Рывок вперёд для снорка/кабана/кровососа.
      if (!isDog && !e.lungeStarted) {
        e.lungeStarted = true;
        e.attackCd = 0.3; // чтобы не запускать повторно
        const sp = e.speed * 2.4;
        this.rings.push({ x: e.x, y: e.y, r: 0.2, maxR: 1.2, life: 0.25, maxLife: 0.25, color: "#ffb36b", width: 2 });
      }
    }
    if (d <= targetDist * 0.7 && e.attackCd <= 0) {
      // Ближний укус без замаха.
      e.attackCd = (def.attackCd || 1.1) * 0.9;
      e.windup = Math.max(0.16, (def.windup || 0.3) * 0.7);
      e.attackAim = Math.atan2(p.y - e.y, p.x - e.x);
      e.lungeStarted = false;
    }
    e.x = Math.max(1.4, Math.min(WORLD_SIZE - 1.4, e.x));
    e.y = Math.max(1.4, Math.min(WORLD_SIZE - 1.4, e.y));
  }

  updatePsiEnemy(e, dt, d, los) {
    const p = this.state.player;
    const def = e.def;
    // Телепорт при сближении.
    e.teleportCd = Math.max(0, (e.teleportCd || 0) - dt);
    if (d < 4.2 && e.teleportCd <= 0) {
      e.teleportCd = 4.2;
      const ang = Math.random() * TAU;
      const r = 7 + Math.random() * 4;
      const pos = this.world.findFreeSpot(p.x + Math.cos(ang) * r, p.y + Math.sin(ang) * r, e.radius, 4);
      if (pos) {
        this.addParticle({ x: e.x, y: e.y, vx: 0, vy: 0, z: 22, vz: 24, life: 0.5, maxLife: 0.5, size: 18, color: "#b58cff", kind: "smoke", alpha: 0.6, gravity: 0 });
        e.x = pos.x; e.y = pos.y;
        this.addParticle({ x: e.x, y: e.y, vx: 0, vy: 0, z: 22, vz: 24, life: 0.5, maxLife: 0.5, size: 18, color: "#b58cff", kind: "smoke", alpha: 0.6, gravity: 0 });
      }
      return;
    }
    if (d > (def.preferredRange || 8) + 2) {
      this.moveEnemyToward(e, p.x, p.y, e.speed, dt);
    } else if (d < (def.preferredRange || 8) - 3) {
      this.moveEnemyToward(e, p.x, p.y, e.speed * 0.7, dt, Math.PI * 0.7);
    }
    if (e.attackCd <= 0 && los && d < (def.attackRange || 11) + 2) {
      e.attackCd = def.attackCd || 2.2;
      e.windup = def.windup || 0.9;
      e.attackAim = Math.atan2(p.y - e.y, p.x - e.x);
      this.sfx("anomaly_psi", { volume: 0.5 });
    }
    if (e.windup > 0) {
      e.windup -= dt;
      if (e.windup <= 0) {
        for (const spread of [-0.22, 0, 0.22]) {
          const ang = e.attackAim + spread;
          this.projectiles.push({
            x: e.x + Math.cos(ang) * 0.7, y: e.y + Math.sin(ang) * 0.7, px: e.x, py: e.y,
            vx: Math.cos(ang) * 16, vy: Math.sin(ang) * 16, life: 1.5, maxLife: 1.5,
            team: "enemy", kind: "psi", damage: def.damage, color: "#c58cff", size: 5, psi: true, source: def.name,
          });
        }
        this.sfx("anomaly_psi");
      }
    }
  }

  updateRangedEnemy(e, dt, d, los) {
    const p = this.state.player;
    const def = e.def;
    const pref = def.preferredRange || 8;
    const atkRange = def.attackRange || 11;
    // Стрейф.
    e.strafeT = (e.strafeT || 0) - dt;
    if (e.strafeT <= 0) {
      e.strafeT = 1.2 + Math.random() * 2;
      e.strafeDir = Math.random() < 0.5 ? -1 : 1;
    }
    if (e.windup > 0) {
      e.windup -= dt;
      if (e.windup <= 0) {
        this.enemyShoot(e, e.attackAim, { burst: def.weapon === "akm" ? 3 : def.weapon === "vihr" ? 3 : 1 });
        e.attackCd = (def.attackCd || 1.2) * (0.9 + Math.random() * 0.3);
      }
      return;
    }
    const needMove = d > pref + 2.5 || d < pref - 2.5 || !los;
    if (needMove) {
      const strafe = d <= pref + 2.5 ? e.strafeDir * 0.6 : 0;
      this.moveEnemyToward(e, p.x, p.y, e.speed, dt, strafe);
    } else {
      // Лёгкий стрейф на месте.
      this.moveEnemyToward(e, p.x, p.y, e.speed * 0.35, dt, e.strafeDir * Math.PI * 0.5);
    }
    if (e.attackCd <= 0 && los && d <= atkRange + 1.5) {
      e.windup = def.windup || 0.5;
      e.attackAim = Math.atan2(p.y - e.y, p.x - e.x);
      if (Math.random() < 0.35) this.enemyBark(e);
    }
  }

  leaveCover() {}

  enemyShoot(e, angle, opts = {}) {
    const def = e.def;
    const p = this.state.player;
    const wdef = ITEMS[def.weapon] || ITEMS.pm;
    const burst = opts.burst || 1;
    const baseDmg = def.damage;
    const spread = (wdef.spread || 2) * (Math.PI / 180) * 0.9;
    for (let i = 0; i < burst; i++) {
      const a = angle + (Math.random() - 0.5) * 2 * spread + (i - (burst - 1) / 2) * 0.045;
      this.projectiles.push({
        x: e.x + Math.cos(a) * 0.8, y: e.y + Math.sin(a) * 0.8, px: e.x, py: e.y,
        vx: Math.cos(a) * 26, vy: Math.sin(a) * 26, life: 2.2, maxLife: 2.2,
        team: "enemy", kind: "bullet", damage: baseDmg, color: "#ff8a5a", size: 2.2,
        source: def.name,
      });
    }
    // Вспышка.
    this.muzzleFlash = 0.07;
    this.muzzlePos = { x: e.x + Math.cos(angle) * 0.7, y: e.y + Math.sin(angle) * 0.7, angle };
    this.addParticle({ x: e.x + Math.cos(angle) * 0.6, y: e.y + Math.sin(angle) * 0.6, vx: Math.cos(angle) * 1.6, vy: Math.sin(angle) * 1.6, z: 22, vz: 4, life: 0.07, maxLife: 0.07, size: 8, color: "#ffd9a0", kind: "flash", add: true, gravity: 0 });
    const snd = { pm: "shoot_pistol", vihr: "shoot_smg", saiga: "shoot_shotgun", akm: "shoot_rifle", groza: "shoot_rifle", svd: "shoot_sniper" }[def.weapon] || "shoot_pistol";
    this.sfx(snd, { volume: 0.55 });
  }

  updateBaron(e, dt, d, los) {
    const p = this.state.player;
    const def = e.def;
    this.updateBossPhase(e);
    const frac = e.hp / e.maxHp;
    // Подкрепление.
    if ((frac < 0.72 && e.calledAllies < 1) || (frac < 0.42 && e.calledAllies < 2)) {
      e.calledAllies++;
      const spots = [[e.x + 2.4, e.y + 1.2], [e.x - 2.2, e.y + 1.8]];
      for (const [sx, sy] of spots) {
        const pos = this.world.findFreeSpot(sx, sy, 0.45, 3);
        if (pos) {
          const b = this.spawnEnemy(e.calledAllies > 1 ? "bandit_veteran" : "bandit", pos.x, pos.y, { group: e.group, alert: true, dynamic: false });
          if (b) b.waveTag = "none";
        }
      }
      this.addSpeech(e.x, e.y - 1.4, e.calledAllies > 1 ? "Все на него! Он мой!" : "Синдикат, ко мне!", "#ffb36b", 1.8);
      this.sfx("bandit_shout");
    }
    if (e.windup > 0) {
      e.windup -= dt;
      if (e.windup <= 0) {
        if (e.enraged || d < 5) this.enemyShoot(e, e.attackAim, { burst: 5 });
        else this.enemyShoot(e, e.attackAim, { burst: 3 });
        e.attackCd = (def.attackCd || 0.9) * (e.enraged ? 0.74 : 1);
      }
      return;
    }
    const pref = e.enraged ? 5.5 : 8;
    if (d > pref + 2 || !los) this.moveEnemyToward(e, p.x, p.y, e.speed * (e.enraged ? 1.12 : 1), dt);
    else if (d < pref - 2.5) this.moveEnemyToward(e, p.x, p.y, e.speed * 0.7, dt, e.strafeDir * 0.8);
    else this.moveEnemyToward(e, p.x, p.y, e.speed * 0.4, dt, e.strafeDir * Math.PI * 0.5);
    if (e.attackCd <= 0 && los && d < 15) {
      e.windup = def.windup || 0.4;
      e.attackAim = Math.atan2(p.y - e.y, p.x - e.x);
      if (Math.random() < 0.4) this.addSpeech(e.x, e.y - 1.4, pick(Math.random, ["Сдохни, сталкер!", "Ты не выйдешь отсюда!", "Зря ты пришёл на Восход!"]), "#ffb36b", 1.4);
    }
  }

  updateEchoGuardian(e, dt, d, los) {
    const p = this.state.player;
    const def = e.def;
    this.updateBossPhase(e);
    const frac = e.hp / e.maxHp;
    e.attackAim = Math.atan2(p.y - e.y, p.x - e.x);
    e.angle = angleLerp(e.angle || 0, e.attackAim, Math.min(1, dt * 3));
    e.abilityCd = (e.abilityCd || 0) - dt;
    e.teleportCd = (e.teleportCd || 0) - dt;
    const speedMult = e.phase === 3 ? 1.2 : e.phase === 2 ? 1.1 : 1;
    // Телепорт.
    if (e.teleportCd <= 0 && (d < 5 || Math.random() < 0.55)) {
      e.teleportCd = 2.6 + Math.random() * 2.2;
      const ang = Math.random() * TAU;
      const r = 8 + Math.random() * 4;
      const spot = this.world.findFreeSpot(p.x + Math.cos(ang) * r, p.y + Math.sin(ang) * r, e.radius, 5);
      if (spot) {
        for (const [x, y] of [[e.x, e.y], [spot.x, spot.y]]) {
          this.addParticle({ x, y, vx: 0, vy: 0, z: 30, vz: 30, life: 0.7, maxLife: 0.7, size: 26, color: "#7fe7ff", kind: "smoke", alpha: 0.55, gravity: 0 });
          this.rings.push({ x, y, r: 0.3, maxR: 2.6, life: 0.45, maxLife: 0.45, color: "#7fe7ff", width: 2.5 });
        }
        e.x = spot.x; e.y = spot.y;
        e.attackCd = Math.min(e.attackCd, 0.9);
      }
    }
    // Движение: держит дистанцию.
    const pref = 7.5;
    if (d > pref + 2.5) this.moveEnemyToward(e, p.x, p.y, e.speed * speedMult, dt);
    else if (d < pref - 2.5) this.moveEnemyToward(e, p.x, p.y, e.speed * 0.65 * speedMult, dt, e.strafeDir * 0.8);
    else this.moveEnemyToward(e, p.x, p.y, e.speed * 0.35, dt, e.strafeDir * Math.PI * 0.5);
    // Атаки.
    if (e.abilityCd <= 0 && los) {
      const roll = Math.random();
      if (e.phase === 3 && roll < 0.34 && d < 9) {
        // Ударная волна вокруг себя.
        this.addAoe(e.x, e.y, 4.2, 1.0, 24, { color: "#ff7a5a", source: "Хранитель Эха", shake: 6 });
        this.addSpeech(e.x, e.y - 1.6, "Здесь всё моё.", "#d7a8ff", 1.5, true);
        e.abilityCd = 3.4;
      } else if (e.phase >= 2 && roll < 0.55) {
        // Волна по игроку + призыв.
        this.addAoe(p.x, p.y, 2.6, 1.05, 22 + (e.phase === 3 ? 5 : 0), { color: "#ff9b5a", source: "Хранитель Эха", shake: 5 });
        if (e.phase === 2 && (e.summonCount || 0) < 2 && !e.summonedPhase2) {
          e.summonedPhase2 = true;
          e.summonCount = 2;
          for (const [ox, oy] of [[-3.2, 1.2], [3.2, 1.4]]) {
            const pos = this.world.findFreeSpot(e.x + ox, e.y + oy, 0.5, 4);
            if (pos) this.spawnEnemy("guardian", pos.x, pos.y, { group: "echo", alert: true, dynamic: false, waveTag: "echo_add" });
          }
          this.addSpeech(e.x, e.y - 1.6, "Придите. Он устал.", "#d7a8ff", 1.8, true);
        }
        e.abilityCd = 3.0;
      } else {
        // Веер пси-залпов.
        const count = e.phase === 3 ? 5 : 3;
        for (let i = 0; i < count; i++) {
          const ang = e.attackAim + (i - (count - 1) / 2) * 0.17;
          this.projectiles.push({
            x: e.x + Math.cos(ang) * 0.8, y: e.y + Math.sin(ang) * 0.8, px: e.x, py: e.y,
            vx: Math.cos(ang) * 15, vy: Math.sin(ang) * 15, life: 2.0, maxLife: 2.0,
            team: "enemy", kind: "psi", damage: e.def.damage, color: "#c58cff", size: 6, psi: true, source: "Хранитель Эха",
          });
        }
        e.attackAim = Math.atan2(p.y - e.y, p.x - e.x);
        this.sfx("anomaly_psi");
        this.addSpeech(e.x, e.y - 1.6, pick(Math.random, ["Ты слышишь её?", "Она зовёт тебя.", "Останься.", "Зона помнит."]), "#d7a8ff", 1.7, true);
        e.abilityCd = e.phase === 3 ? 1.25 : e.phase === 2 ? 1.7 : 2.1;
      }
    }
    // Пульс Выброса в 3-й фазе.
    if (e.phase === 3) {
      e.pulseCd = (e.pulseCd || 4) - dt;
      if (e.pulseCd <= 0) {
        e.pulseCd = 6.5;
        this.addAoe(e.x, e.y, 5.2, 1.4, 18, { color: "#7fe7ff", source: "Импульс ядра", shake: 7 });
        this.rings.push({ x: e.x, y: e.y, r: 0.6, maxR: 7.5, life: 0.9, maxLife: 0.9, color: "#7fe7ff", width: 3 });
        this.sfx("emission_blast", { volume: 0.6 });
      }
    }
  }

  enemyBark(e) {
    if (this.barkT > 0 && !e.boss) { this.barkT = Math.max(this.barkT, 2.2); return; }
    this.barkT = 9 + Math.random() * 9;
    const pool = e.def.faction === "mutant" ? BARKS.mutant : e.def.faction === "order" ? BARKS.order : e.id === "guardian" ? BARKS.helios : e.def.faction === "bandit" || e.def.faction === "syndicate" ? BARKS.bandit : BARKS.stalker;
    const text = pick(Math.random, pool || BARKS.stalker);
    this.addSpeech(e.x, e.y - 1.2, text, e.def.faction === "mutant" ? "#a6d67a" : "#ffc27a", 1.9);
    if (e.def.faction !== "mutant") this.sfx("bandit_shout", { volume: 0.5 });
  }

  barkGroup(kind) {
    if (kind === "baron") this.addSpeech(102.6, 158.6, "Кто-то забрёл на мой завод. Не повезло.", "#ffb36b", 2.4);
    if (kind === "baron_death") this.addSpeech(102.6, 158.6, "…Синдикат… не забудет…", "#ffb36b", 2.2);
  }

  /* ---------------- частицы/эффекты ---------------- */

  addParticle(p) {
    if (this.particles.length > 420) this.particles.shift();
    this.particles.push({
      x: p.x, y: p.y, vx: p.vx || 0, vy: p.vy || 0, z: p.z || 0, vz: p.vz || 0,
      life: p.life || 0.5, maxLife: p.maxLife || p.life || 0.5,
      size: p.size || 2, color: p.color || "#ffffff", kind: p.kind || "spark",
      gravity: p.gravity != null ? p.gravity : 40, alpha: p.alpha != null ? p.alpha : 1,
      add: !!p.add, text: p.text || null,
    });
  }

  addSpeech(x, y, text, color = "#f2ad55", life = 2, boss = false) {
    if (this.speechBubbles.length > 10) this.speechBubbles.shift();
    this.speechBubbles.push({ x, y, text, color, life, maxLife: life, boss });
  }

  addDamageNumber(x, y, text, color = "#fff", size = 14) {
    if (this.settings.damageNumbers === false) return;
    if (this.damageNumbers.length > 40) this.damageNumbers.shift();
    this.damageNumbers.push({ x, y, text, color, life: 0.75, maxLife: 0.75, size, vy: -0.7 });
  }

  addAoe(x, y, r, delay, damage, opts = {}) {
    this.aoes.push({
      x, y, r, delay, maxDelay: delay, damage,
      color: opts.color || "#ff9b5a", source: opts.source || "", shake: opts.shake || 4,
      follow: opts.follow || null, followPlayer: !!opts.followPlayer,
      hasHit: false,
    });
  }

  updateEffects(dt) {
    // Частицы.
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life -= dt;
      if (p.life <= 0) { this.particles.splice(i, 1); continue; }
      p.x += p.vx * dt; p.y += p.vy * dt;
      p.z += p.vz * dt;
      p.vz -= (p.gravity || 0) * dt;
      if (p.z < 0) { p.z = 0; p.vz = 0; }
    }
    // Цифры урона.
    for (let i = this.damageNumbers.length - 1; i >= 0; i--) {
      const n = this.damageNumbers[i];
      n.life -= dt;
      n.y += (n.vy || -0.6) * dt;
      if (n.life <= 0) this.damageNumbers.splice(i, 1);
    }
    // Кольца.
    for (let i = this.rings.length - 1; i >= 0; i--) {
      const r = this.rings[i];
      r.life -= dt;
      if (r.life <= 0) this.rings.splice(i, 1);
    }
    // Реплики.
    for (let i = this.speechBubbles.length - 1; i >= 0; i--) {
      const s = this.speechBubbles[i];
      s.life -= dt;
      if (s.life <= 0) this.speechBubbles.splice(i, 1);
    }
    // AoE-телеграфы.
    for (let i = this.aoes.length - 1; i >= 0; i--) {
      const a = this.aoes[i];
      if (a.follow && !a.follow.dead) { a.x = a.follow.x; a.y = a.follow.y; }
      a.delay -= dt;
      if (a.delay <= 0) {
        const p = this.state.player;
        if (dist(p.x, p.y, a.x, a.y) <= a.r + 0.35) {
          this.damagePlayer(a.damage, { fromEnemy: true, source: a.source, shake: a.shake, bleedChance: 0.18 });
        }
        this.rings.push({ x: a.x, y: a.y, r: 0.4, maxR: a.r + 0.3, life: 0.45, maxLife: 0.45, color: a.color, width: 4 });
        for (let k = 0; k < 12; k++) {
          const ang = (k / 12) * TAU;
          this.addParticle({ x: a.x + Math.cos(ang) * a.r * 0.65, y: a.y + Math.sin(ang) * a.r * 0.65, vx: Math.cos(ang) * 2.4, vy: Math.sin(ang) * 2.4, z: 6, vz: 28 + Math.random() * 25, life: 0.5 + Math.random() * 0.3, maxLife: 0.8, size: 3 + Math.random() * 3, color: a.color, kind: "smoke", alpha: 0.55, gravity: 20 });
        }
        this.addShake(a.shake || 4);
        this.sfx("anomaly_pulse");
        this.aoes.splice(i, 1);
      }
    }
    // Тряска/вспышки.
    this.shake = Math.max(0, (this.shake || 0) - dt * 22);
    this.hurtFlash = Math.max(0, (this.hurtFlash || 0) - dt * 2.2);
    this.muzzleFlash = Math.max(0, (this.muzzleFlash || 0) - dt);
    this.swing = Math.max(0, (this.swing || 0) - dt);
    this.boltCd = Math.max(0, (this.boltCd || 0) - dt);
    this.meleeCd = Math.max(0, (this.meleeCd || 0) - dt);
    this._t += dt;
  }

  /* ---------------- снаряды/болты/аномалии ---------------- */

  updateProjectiles(dt) {
    // Продолжение перезарядки, если стоит.
    if (this.reloadT > 0) {
      this.reloadT -= dt;
      if (this.reloadT <= 0) this.startReload();
    }
    // Снаряды.
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const b = this.projectiles[i];
      b.life -= dt;
      if (b.life <= 0) { this.projectiles.splice(i, 1); continue; }
      const px = b.x, py = b.y;
      const nx = b.x + b.vx * dt, ny = b.y + b.vy * dt;
      // Стены.
      if (this.world.segmentBlocked(px, py, nx, ny)) {
        this.projectileImpact(b, px, py);
        this.projectiles.splice(i, 1);
        continue;
      }
      b.px = px; b.py = py; b.x = nx; b.y = ny;
      let hit = false;
      if (b.team === "player") {
        // Ближайший враг на отрезке.
        let bestT = 2, bestE = null;
        for (const e of this.enemies) {
          if (e.dead) continue;
          if (b.hit && b.hit.includes(e.uid)) continue;
          const t = segCircle(px, py, nx, ny, e.x, e.y, e.radius + 0.16);
          if (t >= 0 && t < bestT) { bestT = t; bestE = e; }
        }
        if (bestE) {
          const crit = b.crit;
          this.damageEnemy(bestE, b.damage, { crit, source: b.source, angle: Math.atan2(b.vy, b.vx), knock: 0.22 });
          b.hit.push(bestE.uid);
          // Рикошет/искры.
          this.addParticle({ x: bestE.x, y: bestE.y, vx: 0, vy: 0, z: 24, vz: 20, life: 0.16, maxLife: 0.16, size: 6, color: "#ffe2a0", kind: "flash", add: true, gravity: 0 });
          if (b.pierce > 0) {
            b.pierce -= 1;
            b.damage *= 0.8;
          } else {
            hit = true;
          }
        }
      } else {
        // В игрока.
        const p = this.state.player;
        const t = segCircle(px, py, nx, ny, p.x, p.y, 0.38);
        if (t >= 0) {
          this.damagePlayer(b.damage, { fromEnemy: true, source: b.source, psi: b.kind === "psi", bleedChance: 0.14, shake: b.kind === "psi" ? 4 : 2.4 });
          if (b.kind === "psi") {
            p.radiation = clamp(p.radiation + 5, 0, 100);
            this.addParticle({ x: p.x, y: p.y, vx: 0, vy: 0, z: 24, vz: 18, life: 0.4, maxLife: 0.4, size: 18, color: "#c58cff", kind: "smoke", alpha: 0.55, gravity: 0 });
          }
          hit = true;
        }
      }
      if (hit) {
        this.projectileImpact(b, b.x, b.y);
        this.projectiles.splice(i, 1);
      }
    }
    // Болты.
    for (let i = this.bolts.length - 1; i >= 0; i--) {
      const b = this.bolts[i];
      b.life -= dt;
      b.rot += dt * 16;
      const nx = b.x + b.vx * dt, ny = b.y + b.vy * dt;
      let land = b.life <= 0;
      if (!land && this.world.collidesAt(nx, ny, 0.12)) land = true;
      if (!land) { b.px = b.x; b.py = b.y; b.x = nx; b.y = ny; }
      if (land) {
        this.boltLand(b.x, b.y);
        this.bolts.splice(i, 1);
      }
    }
  }

  projectileImpact(b, x, y) {
    const col = b.kind === "psi" ? "#c58cff" : "#ffd27a";
    for (let k = 0; k < 3; k++) this.addParticle({ x, y, vx: randRange(Math.random, -2, 2), vy: randRange(Math.random, -2, 2), z: 20, vz: randRange(Math.random, 10, 40), life: 0.22 + Math.random() * 0.16, maxLife: 0.4, size: 1.5 + Math.random() * 2, color: col, kind: "spark", add: true, gravity: 20 });
  }

  boltLand(x, y) {
    this.sfx("bolt_land");
    this.noise = Math.min(1, this.noise + 0.25);
    this.alertEnemiesInRange(7);
    this.speechBubbles.push({ x, y: y - 0.6, text: "…", color: "#8e8e8e", life: 0.8, maxLife: 0.8, quiet: true });
    this.rings.push({ x, y, r: 0.15, maxR: 1.6, life: 0.4, maxLife: 0.4, color: "#d8d2bd", width: 1.5 });
    let triggered = 0;
    for (const a of this.anomalies) {
      if (dist(x, y, a.x, a.y) <= a.triggerR + 0.4) {
        a.safeUntil = this.state.playTime + (a.def.disarmTime || 1.5);
        a.pulseT = Math.min(a.pulseT, 0.05);
        a.wasTriggered = true;
        triggered++;
      }
    }
    if (triggered) {
      this.addParticle({ x, y, vx: 0, vy: 0, z: 14, vz: 20, life: 0.4, maxLife: 0.4, size: 14, color: "#ffe7b0", kind: "flash", add: true, gravity: 0 });
    }
  }

  updateAnomalies(dt) {
    const p = this.state.player;
    const st = this.state;
    const d = this.getDerivedStats();
    for (const a of this.anomalies) {
      const tNow = st.playTime;
      const safe = tNow < a.safeUntil;
      a.pulseT -= dt;
      if (a.pulseT <= 0) {
        a.pulseT = a.def.pulse || 2.2;
        a.pulseCount++;
        const dd = dist(p.x, p.y, a.x, a.y);
        if (!safe && dd <= a.r + 0.18) {
          // Урон и эффект.
          let dmg = a.def.damage || 12;
          if (a.type === "gravity") {
            const ang = Math.atan2(a.y - p.y, a.x - p.x);
            const pull = 1.5;
            const mv = this.world.moveCircle(p.x, p.y, 0.36, Math.cos(ang) * pull, Math.sin(ang) * pull);
            p.x = mv.x; p.y = mv.y;
            this.addShake(2.4);
          } else if (a.type === "psi") {
            p.radiation = clamp(p.radiation + (a.def.radiation || 1) * 3, 0, 100);
            this.addShake(3);
          } else if (a.type === "acid") {
            p.radiation = clamp(p.radiation + 2.5, 0, 100);
          }
          this.damagePlayer(dmg, { ignoreArmor: true, anomaly: true, source: a.def.name, shake: 3.2, noBleed: true });
          if (a.type === "electro") this.sfx("anomaly_electro", { volume: 0.7 });
          else if (a.type === "thermal") this.sfx("anomaly_thermal", { volume: 0.7 });
          else if (a.type === "gravity") this.sfx("anomaly_gravity", { volume: 0.7 });
          else if (a.type === "acid") this.sfx("anomaly_acid", { volume: 0.7 });
          else this.sfx("anomaly_psi", { volume: 0.7 });
          this.addParticle({ x: p.x, y: p.y, vx: 0, vy: 0, z: 22, vz: 20, life: 0.35, maxLife: 0.35, size: 16, color: a.def.glow || "#ffffff", kind: "flash", add: true, gravity: 0 });
        }
      }
      // Анимационные искры вокруг аномалии.
      if (!safe && a.pulseT < 0.22 && Math.random() < dt * 10) {
        const ang = Math.random() * TAU;
        const r = a.r * (0.5 + Math.random() * 0.5);
        this.addParticle({
          x: a.x + Math.cos(ang) * r, y: a.y + Math.sin(ang) * r,
          vx: randRange(Math.random, -0.6, 0.6), vy: randRange(Math.random, -0.6, 0.6),
          z: 8 + Math.random() * 16, vz: randRange(Math.random, 8, 36), life: 0.4 + Math.random() * 0.4, maxLife: 0.8,
          size: 1.4 + Math.random() * 2.2, color: a.def.glow || "#ffffff", kind: "spark", add: true, gravity: 8,
        });
      }
    }
  }

  updateDetector(dt) {
    if (!this.state) return;
    const p = this.state.player;
    const d = this.getDerivedStats();
    const range = d.detectorRange || 8;
    let best = null, bd = Infinity;
    for (const a of this.anomalies) {
      const dd = dist(p.x, p.y, a.x, a.y);
      if (dd < bd) { bd = dd; best = a; }
    }
    // Артефакты рядом.
    let art = null, ad = 4.2;
    for (const a of this.artifacts) {
      if (a.taken) continue;
      const dd = dist(p.x, p.y, a.x, a.y);
      if (dd < ad) { ad = dd; art = a; }
    }
    let signal = 0;
    let anomalyType = null;
    if (best && bd < range * 1.25) {
      signal = clamp01(1 - bd / (range * 1.25));
      signal = clamp01(signal * (d.detectorPrecision || 0.65) + 0.05);
      if (signal > 0.12) anomalyType = best.type;
    }
    if (art) {
      signal = Math.max(signal, 0.45 + (1 - ad / 4.2) * 0.55);
      if (best && bd < range) anomalyType = best.type;
    }
    this.detectorCache = {
      signal: Math.round(signal * 100) / 100,
      anomaly: anomalyType,
      artifactNear: !!art,
      artifact: art ? { id: art.itemId, name: art.def?.name || art.itemId, glow: art.def?.glow || "#f2ad55", icon: art.def?.icon || "artifact", shape: art.def?.shape || "orb" } : null,
      label: signal > 0.72 ? "Сильный сигнал" : signal > 0.42 ? "Средний сигнал" : signal > 0.12 ? "Слабый сигнал" : "Тишина",
      range,
    };
    // Бипы детектора.
    if (this.mode === "playing" && signal > 0.1) {
      this.detectorBeepT -= dt || 0;
      if (this.detectorBeepT <= 0) {
        const interval = art ? 0.32 : lerp(1.3, 0.22, signal);
        this.detectorBeepT = interval;
        this.sfx(art ? "detector_artifact" : "detector_beep", { volume: 0.35 + signal * 0.3, signal, artifact: !!art });
      }
    }
    return this.detectorCache;
  }

  getDetectorInfo() { return this.detectorCache || { signal: 0, anomaly: null, artifactNear: false, artifact: null, label: "Тишина" }; }

  /* ---------------- спавн и группы ---------------- */

  updateSpawning(dt) {
    const p = this.state.player;
    // Триггер сценарных групп.
    for (const g of this.world.enemyGroups) {
      if (this.triggeredGroups.has(g.id)) continue;
      if (this.state.world.clearedGroups[g.id]) continue;
      if (g.id === "voshod" && this.state.world.killedBosses.baron && g.enemies.every((e) => e.id === "baron")) continue;
      if (dist(p.x, p.y, g.enemies[0].x, g.enemies[0].y) <= (g.triggerRadius || 30)) {
        this.triggerGroup(g.id);
      }
    }
    // Динамические стаи.
    this.spawnT -= dt;
    if (this.spawnT <= 0) {
      this.spawnT = 9 + Math.random() * 8;
      const active = this.enemies.filter((e) => !e.dead && e.dynamic).length;
      if (active < 9 && !this.world.inSafeZone(p.x, p.y, 22) && this.state.world.emission.phase === "calm") {
        this.spawnDynamicPack();
      }
    }
    // Радиоперехваты.
    this.radioT -= dt;
    if (this.radioT <= 0) {
      this.radioT = 55 + Math.random() * 55;
      if (RADIO_MESSAGES?.length && this.mode === "playing") {
        this.radioIndex = (this.radioIndex + 1) % RADIO_MESSAGES.length;
        const msg = RADIO_MESSAGES[this.radioIndex];
        this.safeToast(typeof msg === "string" ? `📻 ${msg}` : `📻 ${msg.text || msg.message || ""}`, "info");
        this.sfx("radio_static", { volume: 0.35 });
      }
    }
    // Атмосферные реплики.
    this.barkT -= dt;
  }

  spawnDynamicPack() {
    const p = this.state.player;
    const region = this.world.regionAt(p.x, p.y);
    const pool = (REGION_ENEMIES[region.id] || ["blind_dog", "bandit"]).filter((id) => !["giant", "order", "guardian"].includes(id));
    if (!pool.length) return;
    const enemyId = pick(Math.random, pool);
    const def = ENEMIES[enemyId];
    if (!def) return;
    let count = 1 + Math.floor(Math.random() * (def.spawnGroup ? Math.min(3, def.spawnGroup[1]) : 2));
    if (enemyId === "blind_dog") count = 2 + Math.floor(Math.random() * 3);
    if (enemyId === "bandit" || enemyId === "bandit_veteran" || enemyId === "merc") count = 1 + Math.floor(Math.random() * 2);
    // Точка спавна на расстоянии 17–27 тайлов, вне безопасных зон.
    for (let attempt = 0; attempt < 12; attempt++) {
      const ang = Math.random() * TAU;
      const r = 17 + Math.random() * 10;
      const sx = p.x + Math.cos(ang) * r, sy = p.y + Math.sin(ang) * r;
      if (sx < 4 || sy < 4 || sx > WORLD_SIZE - 4 || sy > WORLD_SIZE - 4) continue;
      if (this.world.inSafeZone(sx, sy, 5)) continue;
      if (this.world.collidesAt(sx, sy, 0.5)) continue;
      if (this.world.nearestSafeZoneDist(sx, sy) < 8) continue;
      for (let i = 0; i < count; i++) {
        const pos = this.world.findFreeSpot(sx + randRange(Math.random, -2, 2), sy + randRange(Math.random, -2, 2), 0.45, 3);
        if (!pos) continue;
        const e = this.spawnEnemy(enemyId, pos.x, pos.y, { dynamic: true, group: null });
        if (e) e.waveTag = "none";
      }
      break;
    }
  }

  /* ---------------- взаимодействие ---------------- */

  getNearestInteractive() {
    const p = this.state.player;
    const st = this.state;
    let best = null;
    const consider = (cand, distLimit) => {
      if (!best || cand.d < best.d) best = cand;
      cand.limit = distLimit;
      if (cand.d > distLimit) return;
    };
    const cands = [];
    // NPC.
    for (const n of this.npcs) {
      const dd = dist(p.x, p.y, n.x, n.y);
      if (dd <= 2.6) cands.push({ type: "npc", npcId: n.npcId, x: n.x, y: n.y, d: dd, label: `Поговорить: ${NPCS[n.npcId]?.name || n.npcId}`, key: "E" });
    }
    // Костры.
    for (const c of this.world.campfires) {
      const dd = dist(p.x, p.y, c.x, c.y);
      if (dd <= 2.8) cands.push({ type: "camp", id: c.id, poiId: c.poiId, x: c.x, y: c.y, d: dd + 0.25, label: `Костёр: ${c.name}`, key: "E" });
    }
    // Консоли.
    for (const c of this.consoles) {
      const dd = dist(p.x, p.y, c.x, c.y);
      if (dd <= 2.6) cands.push({ type: "console", id: c.id, x: c.x, y: c.y, d: dd, label: c.label || "Терминал", key: "E" });
    }
    // Артефакты.
    for (const a of this.artifacts) {
      if (a.taken) continue;
      const dd = dist(p.x, p.y, a.x, a.y);
      if (dd <= 2.1) cands.push({ type: "artifact", artifact: a, x: a.x, y: a.y, d: dd, label: `Взять артефакт «${a.def?.name || a.itemId}»`, key: "E" });
    }
    // Травы.
    for (const h of this.herbs) {
      const dd = dist(p.x, p.y, h.x, h.y);
      if (dd <= 2.0) cands.push({ type: "herb", herb: h, x: h.x, y: h.y, d: dd, label: "Сорвать полынь", key: "E" });
    }
    // Контейнеры.
    for (const c of this.containers.values()) {
      if (c.items.length === 0 && c.id !== "base_stash") continue;
      const dd = dist(p.x, p.y, c.x, c.y);
      if (dd <= 2.6) {
        if (c.id === "base_stash") cands.push({ type: "stash", id: c.id, x: c.x, y: c.y, d: dd, label: "Схрон «Рубежа»", key: "E" });
        else cands.push({ type: "loot", id: c.id, container: c, x: c.x, y: c.y, d: dd, label: `Обыскать: ${c.title}`, key: "E" });
      }
    }
    // Статичные ящики/трупы без контейнера — не нужны.
    for (const cand of cands) {
      if (!best || cand.d < best.d) best = cand;
    }
    if (best && best.d > (best.type === "npc" ? 2.6 : 2.8)) return null;
    return best;
  }

  updateInteractionPrompt() {
    if (this.mode !== "playing") { if (this.lastPrompt !== null) { this.lastPrompt = null; this.ui?.setPrompt?.(null); } return; }
    const near = this.getNearestInteractive();
    this.nearInteract = near;
    const text = near ? `${formatKeyCode(this.getKeybind("interact"))} — ${near.label}` : null;
    if (text !== this.lastPrompt) {
      this.lastPrompt = text;
      try { this.ui?.setPrompt?.(text); } catch (e) { /* ignore */ }
    }
  }

  interact() {
    if (this.mode !== "playing" || this.ui?.isModalOpen?.()) return;
    const near = this.nearInteract || this.getNearestInteractive();
    if (!near) return;
    switch (near.type) {
      case "npc":
        this.interactNpc(near.npcId);
        break;
      case "camp":
        this.activeCamp = near;
        this.lastCamp = { x: near.x, y: near.y, poiId: near.poiId || "" };
        this.ui?.openPanel?.("camp", { poiId: near.poiId || "" });
        break;
      case "console":
        this.interactConsole(near.id);
        break;
      case "artifact":
        this.takeArtifact(near.artifact);
        break;
      case "herb":
        this.pickHerb(near.herb);
        break;
      case "stash":
        this.ui?.openPanel?.("stash", {});
        break;
      case "loot":
        this.activeLootId = near.id;
        this.ui?.openPanel?.("loot", { containerId: near.id });
        break;
      default: break;
    }
  }

  takeArtifact(art) {
    if (!art || art.taken) return;
    const st = this.state;
    const p = st.player;
    if (dist(p.x, p.y, art.x, art.y) > 2.6) return;
    if (!this.addItem(art.itemId, 1, { silent: true, force: true })) {
      this.safeToast("Рюкзак переполнен", "warn");
      return;
    }
    art.taken = true;
    st.world.takenArtifacts[art.aid] = true;
    st.stats.artifactsFound = (st.stats.artifactsFound || 0) + 1;
    this.sfx("artifact_pickup");
    this.safeToast(`Артефакт: ${art.def?.name || art.itemId}. ${art.def?.desc || ""}`, "loot");
    for (let i = 0; i < 12; i++) {
      this.addParticle({ x: art.x, y: art.y, vx: randRange(Math.random, -1.6, 1.6), vy: randRange(Math.random, -1.6, 1.6), z: 20, vz: randRange(Math.random, 20, 60), life: 0.6 + Math.random() * 0.5, maxLife: 1.1, size: 2 + Math.random() * 2, color: art.def?.glow || "#7fe7ff", kind: "spark", add: true, gravity: 10 });
    }
    this.checkCollectQuests();
    this.afterInventoryChange();
    this.ui?.refresh?.();
  }

  pickHerb(h) {
    if (!h || this.state.world.pickedHerbs[h.id]) return;
    if (!this.addItem("medherb", h.count || 1, { silent: true, noCheck: true })) return;
    this.state.world.pickedHerbs[h.id] = true;
    this.herbs = this.herbs.filter((x) => x.id !== h.id);
    this.sfx("pickup");
    this.safeToast("Сорвана полынь", "loot");
    this.checkCollectQuests();
    this.afterInventoryChange();
    this.ui?.refresh?.();
  }

  async interactConsole(id) {
    const st = this.state;
    const p = st.player;
    const c = this.consoles.find((x) => x.id === id);
    if (!c) return;
    // Ищем активный шаг interact.
    for (const [qid, qs] of Object.entries(st.quests)) {
      if (qs.status !== "active") continue;
      const q = QUESTS[qid];
      const step = q?.steps?.[qs.step];
      if (!step || step.type !== "interact" || step.target !== id) continue;
      if (step.requireItem && !this.hasItem(step.requireItem, 1)) {
        this.safeToast("Нужен ключ «Гелиоса». Собери три ключа фракций.", "warn");
        this.sfx("ui_error");
        return;
      }
      if (step.dialogue) {
        const choice = await this.showDialogueAsync(step.dialogue);
        if (this.mode !== "playing") return;
      }
      this.completeStep(qid, { choiceId: "continue" });
      // Особые эффекты.
      if (id === "helios_console") {
        this.triggerGroup("helios_guard");
        this.spawnEchoBoss();
        this.audio.setScene?.("emission");
      }
      return;
    }
    // Флейвор.
    const lines = {
      radio_console: "Радиопульт мёртв. Только шипение и обрывки чужого разговора.",
      school_echo: "Радиоузел школы давно не работает. Но динамик всё ещё щёлкает.",
      hospital_echo: "Архив госпиталя. Кассеты рассыпались, но одна всё ещё крутится.",
      house_comm_echo: "Коммутатор щёлкает сам по себе. На диске — три цифры и адрес.",
      helios_console: "Пульт «Гелиоса» ждёт ключ. Без него врата не откроются.",
    };
    const activeStep = this.activeInteractStep();
    if (activeStep && activeStep.step.requireItem && !this.hasItem(activeStep.step.requireItem, 1)) {
      this.safeToast("Нужен ключ «Гелиоса». Собери три ключа фракций.", "warn");
      this.sfx("ui_error");
      return;
    }
    this.safeToast(lines[id] || "Терминал не отвечает.", "info");
    this.sfx("radio_static", { volume: 0.3 });
  }

  activeInteractStep() {
    for (const [qid, qs] of Object.entries(this.state.quests)) {
      if (qs.status !== "active") continue;
      const q = QUESTS[qid];
      const step = q?.steps?.[qs.step];
      if (step && step.type === "interact") return { qid, step };
    }
    return null;
  }

  /* ---------------- ремонт/отдых/проводник ---------------- */

  openCraft() {
    this.tradeNpcId = this.tradeNpcId || "shtil";
    this.ui?.openPanel?.("craft", { npcId: "shtil" });
  }

  getCampInfo() {
    const camp = this.activeCamp;
    return {
      name: camp?.label || "Костёр",
      poiId: camp?.poiId || "",
      canRest: this.state.world.emission.phase !== "active",
      time: clockString(this.state.time.clock),
      day: this.state.time.day,
    };
  }

  restAtCamp() {
    if (!this.state) return { ok: false };
    if (this.state.world.emission.phase === "active") {
      this.safeToast("Сейчас не до сна. Пережди Выброс.", "warn");
      return { ok: false };
    }
    const p = this.state.player;
    const oldHp = p.hp;
    p.hp = p.maxHp;
    p.stamina = p.maxStamina;
    p.bleeding = 0;
    p.radiation = Math.max(0, p.radiation - 20);
    const sph = GAMEPLAY.time.secondsPerHour || 45;
    this.state.time.clock += 2;
    if (this.state.time.clock >= 24) {
      this.state.time.clock -= 24;
      this.state.time.day += 1;
      this.safeToast(`Наступил день ${this.state.time.day}.`, "info");
    }
    this.state.world.emission.timer = Math.max(25, this.state.world.emission.timer - 15);
    this.sfx("heal");
    this.safeToast(`Ты отдохнул у костра. Здоровье восстановлено (+${Math.round(p.hp - oldHp)} HP).`, "success");
    this.lastCamp = { x: this.activeCamp?.x || 49.5, y: this.activeCamp?.y || 266.5, poiId: this.activeCamp?.poiId || "base_rubezh" };
    this.state.world.lastCamp = { ...this.lastCamp };
    this.ui?.closePanel?.();
    this.saveGame(false);
    this.syncDerived();
    this.afterInventoryChange();
    return { ok: true };
  }

  getTravelOptions() {
    const p = this.state.player;
    const dests = [];
    for (const poi of POIS) {
      if (!["base", "camp"].includes(poi.type)) continue;
      if (!this.state.world.discovered[poi.id]) continue;
      if (poi.id === "base_rubezh" && dist(p.x, p.y, poi.x, poi.y) < 6) continue;
      const d = dist(p.x, p.y, poi.x, poi.y);
      if (d < 7) continue;
      const cost = Math.max(25, Math.round(18 + d * 0.85));
      dests.push({ poiId: poi.id, name: poi.name, region: this.world.regionById[poi.region]?.name || "", cost, distance: Math.round(d), type: poi.type });
    }
    dests.sort((a, b) => a.cost - b.cost);
    return { money: this.state.player.money, destinations: dests };
  }

  fastTravel(poiId) {
    if (!poiId) return { ok: false };
    if (["warning", "active"].includes(this.state.world.emission.phase)) {
      this.safeToast("Во время Выброса проводники не ходят.", "warn");
      return { ok: false };
    }
    const poi = this.world.poiById[poiId];
    if (!poi || !this.state.world.discovered[poiId] || !["base", "camp"].includes(poi.type)) return { ok: false };
    const opt = this.getTravelOptions().destinations.find((d) => d.poiId === poiId);
    if (!opt) { this.safeToast("Ты уже здесь.", "info"); return { ok: false }; }
    if (this.state.player.money < opt.cost) { this.safeToast("Не хватает денег на проводника", "warn"); this.sfx("ui_error"); return { ok: false }; }
    this.spendMoney(opt.cost);
    const spot = this.world.findFreeSpot(poi.x + 0.8, poi.y + 0.8, 0.42, 5) || { x: poi.x, y: poi.y };
    const p = this.state.player;
    p.x = spot.x; p.y = spot.y;
    this.setupTravelArrival(poi);
    this.safeToast(`Проводник вывел тебя к «${poi.name}». (−${fmtMoney(opt.cost)})`, "success");
    this.sfx("trade");
    this.ui?.closePanel?.();
    this.saveGame(false);
    return { ok: true };
  }

  setupTravelArrival(poi) {
    const p = this.state.player;
    this.enemies = this.enemies.filter((e) => e.dynamic);
    this.projectiles = [];
    this.bolts = [];
    this.aoes = [];
    p.invuln = 2.0;
    this.renderer?.snap?.(p.x, p.y);
    this.markFogAround(p.x, p.y, 2);
    this.state.world.emission.timer = Math.min(this.state.world.emission.timer, 40);
    this.audio.setScene?.("explore");
    this.discoverT = 0;
    this.checkDiscovery();
  }

  /* ---------------- КПК, карта, журнал, рекорды ---------------- */

  collectTrackedQuest() {
    const st = this.state;
    if (!st) { this.trackerCache = null; return; }
    let qid = st.trackedQuest;
    if (!qid || st.quests[qid]?.status !== "active") {
      const active = Object.entries(st.quests).filter(([, q]) => q.status === "active");
      if (active.length) {
        active.sort((a, b) => (QUESTS[a[0]]?.type === "main" ? 0 : 1) - (QUESTS[b[0]]?.type === "main" ? 0 : 1));
        qid = active[0][0];
        st.trackedQuest = qid;
      } else {
        qid = null;
      }
    }
    if (!qid) { this.trackerCache = null; return; }
    const q = QUESTS[qid];
    const qs = st.quests[qid];
    const step = q?.steps?.[qs.step];
    if (!q || !step) { this.trackerCache = null; return; }
    const pos = this.stepTargetPos(step, q);
    const p = st.player;
    this.trackerCache = {
      questId: qid,
      title: q.title,
      type: q.type,
      step: qs.step,
      stepsTotal: q.steps.length,
      stepText: step.text || "",
      progress: qs.progress || 0,
      count: step.count || 0,
      target: pos,
      distance: pos ? Math.round(dist(p.x, p.y, pos.x, pos.y)) : null,
      giverName: NPCS[q.giver]?.name || "",
    };
  }

  getTracker() {
    if (!this.state) return null;
    if (!this.trackerCache) this.collectTrackedQuest();
    return this.trackerCache;
  }

  getJournalInfo() {
    if (!this.state) return { active: [], completed: [], trackedQuest: null, activeCount: 0 };
    const st = this.state;
    const build = (id) => {
      const q = QUESTS[id];
      const qs = st.quests[id];
      if (!q) return null;
      const steps = q.steps.map((s, i) => ({
        text: s.text || "", done: qs.status === "done" || i < qs.step,
        current: qs.status === "active" && i === qs.step,
      }));
      const cur = q.steps[qs.step];
      return {
        id, title: q.title, summary: q.summary, description: q.description || q.summary,
        type: q.type, giver: q.giver, giverName: NPCS[q.giver]?.name || "",
        region: q.region, regionName: this.world?.regionById?.[q.region]?.name || "",
        steps, step: qs.step, stepIndex: qs.step,
        currentStep: cur ? { text: cur.text || "", progress: qs.progress || 0, count: cur.count || 0 } : null,
        rewards: q.rewards || {}, tracked: st.trackedQuest === id,
        status: qs.status, doneAt: qs.doneAt || null,
      };
    };
    const active = [], completed = [];
    for (const [id, qs] of Object.entries(st.quests)) {
      const item = build(id);
      if (!item) continue;
      if (qs.status === "active") active.push(item);
      else if (qs.status === "done") completed.push(item);
    }
    active.sort((a, b) => (a.type === "main" ? 0 : 1) - (b.type === "main" ? 0 : 1));
    completed.sort((a, b) => (b.doneAt || 0) - (a.doneAt || 0));
    return { active, completed, trackedQuest: st.trackedQuest, activeCount: active.length };
  }

  getWorldMarkers() {
    const out = [];
    if (!this.state) return out;
    for (const [id, qs] of Object.entries(this.state.quests)) {
      if (qs.status !== "active") continue;
      const q = QUESTS[id];
      const step = q?.steps?.[qs.step];
      if (!step) continue;
      const pos = this.stepTargetPos(step, q);
      if (pos) {
        out.push({
          x: pos.x, y: pos.y, poiId: pos.poiId || null,
          kind: "quest", label: q.title, tracked: this.state.trackedQuest === id,
          questId: id, text: step.text || "",
        });
      }
    }
    // Схроны/тайники рядом? Не показываем, чтобы не ломать исследование.
    return out;
  }

  getMapData() {
    if (!this.state) {
      return {
        mapCols: FOG_COLS, mapRows: FOG_ROWS, fogCols: FOG_COLS, fogRows: FOG_ROWS,
        fogCells: new Set(), discovered: new Set(),
        regions: REGIONS.map((r) => ({ id: r.id, name: r.name, color: r.color, danger: r.danger, center: r.center || { x: 0, y: 0 } })),
        pois: POIS.map((p) => ({ id: p.id, name: p.name, type: p.type, region: p.region, x: p.x, y: p.y, radius: p.radius, discovered: false, safe: !!p.safe, icon: POI_ICONS?.[p.type]?.icon || p.type, danger: p.danger })),
        player: { x: START_POSITION.x, y: START_POSITION.y }, waypoint: null, markers: [],
        time: { day: 1, clock: 8, time: "08:00", weather: "clear", weatherName: "Ясно" }, emission: null, trackedQuest: null,
      };
    }
    const st = this.state;
    if (!st) return null;
    const discovered = new Set(Object.keys(st.world.discovered || {}).filter((k) => st.world.discovered[k]));
    const visited = st.world.visited instanceof Set ? st.world.visited : new Set(st.world.visited || []);
    const markers = this.getWorldMarkers().map((m) => ({
      x: m.x, y: m.y, kind: m.kind, label: m.label, poiId: m.poiId, tracked: m.tracked,
    }));
    const tracked = this.getTracker();
    if (tracked?.target) {
      markers.push({ x: tracked.target.x, y: tracked.target.y, kind: "tracked", label: tracked.title, poiId: tracked.target.poiId || null, tracked: true });
    }
    return {
      mapCols: FOG_COLS, mapRows: FOG_ROWS,
      fogCols: FOG_COLS, fogRows: FOG_ROWS,
      fogCells: visited,
      discovered,
      regions: REGIONS.map((r) => ({ id: r.id, name: r.name, color: r.color, danger: r.danger, center: r.center || { x: 0, y: 0 }, short: r.short, desc: r.desc })),
      pois: POIS.map((p) => ({
        id: p.id, name: p.name, type: p.type, region: p.region, x: p.x, y: p.y, radius: p.radius,
        discovered: !!st.world.discovered[p.id], safe: !!p.safe, icon: POI_ICONS?.[p.type]?.icon || p.type, danger: p.danger,
        desc: p.desc || "", sublabel: p.sublabel || "",
      })),
      player: { x: st.player.x, y: st.player.y },
      waypoint: st.world.waypoint || null,
      markers,
      time: { day: st.time.day, clock: st.time.clock, time: clockString(st.time.clock), weather: st.time.weather, weatherName: st.time.weatherName },
      emission: this.getEmissionInfo(),
      trackedQuest: st.trackedQuest,
    };
  }

  setWaypoint(arg) {
    if (!this.state) return;
    if (arg == null) {
      this.state.world.waypoint = null;
      this.ui?.refresh?.();
      return;
    }
    if (typeof arg === "string") {
      const p = this.world.poiById[arg];
      if (!p) return;
      this.state.world.waypoint = { x: p.x, y: p.y, poiId: p.id, label: p.name };
    } else if (typeof arg === "object") {
      if (arg.poiId && this.world.poiById[arg.poiId]) {
        const p = this.world.poiById[arg.poiId];
        this.state.world.waypoint = { x: p.x, y: p.y, poiId: p.id, label: p.name };
      } else if (Number.isFinite(arg.x) && Number.isFinite(arg.y)) {
        this.state.world.waypoint = { x: clamp(arg.x, 0, WORLD_SIZE), y: clamp(arg.y, 0, WORLD_SIZE), label: arg.label || "Метка" };
      }
    }
    this.sfx("ui_click");
    this.ui?.refresh?.();
  }

  getSkillsInfo() {
    if (!this.state) {
      return {
        level: 1, xp: 0, xpNext: xpForLevel(1), nextLevel: 2, skillPoints: 0,
        perks: PERKS.map((x) => ({ ...x, owned: false, available: false, reqLevel: x.minLevel || 1, effectText: this.perkEffectText(x), icon: x.icon || "i-star" })),
        ownedCount: 0,
      };
    }
    const p = this.state.player;
    const owned = new Set(p.perks || []);
    const perks = PERKS.map((x) => ({
      ...x,
      owned: owned.has(x.id),
      available: !owned.has(x.id) && p.skillPoints > 0 && p.level >= (x.minLevel || 1),
      reqLevel: x.minLevel || 1,
      effectText: this.perkEffectText(x),
      icon: x.icon || "i-star",
    }));
    return {
      level: p.level, xp: Math.round(p.xp), xpNext: xpForLevel(p.level), nextLevel: p.level + 1,
      skillPoints: p.skillPoints, perks, ownedCount: owned.size,
    };
  }

  perkEffectText(perk) {
    const e = perk.effects || {};
    const parts = [];
    if (e.maxHealth) parts.push(`+${e.maxHealth} HP`);
    if (e.regen) parts.push(`+${e.regen.toFixed(2)} HP/с`);
    if (e.stamina) parts.push(`+${Math.round(e.stamina * 100)}% выносливости`);
    if (e.speed) parts.push(`+${Math.round(e.speed * 100)}% скорости`);
    if (e.carry) parts.push(`+${e.carry} кг`);
    if (e.damage) parts.push(`+${Math.round(e.damage * 100)}% урона`);
    if (e.crit) parts.push(`+${Math.round(e.crit * 100)}% крита`);
    if (e.radResist) parts.push(`+${Math.round(e.radResist * 100)}% защиты от радиации`);
    if (e.anomalyResist) parts.push(`+${Math.round(e.anomalyResist * 100)}% сопротивления аномалиям`);
    if (e.detect) parts.push(`+${Math.round(e.detect * 100)}% дальности детектора`);
    if (e.lootBonus) parts.push(`+${Math.round(e.lootBonus * 100)}% лута`);
    return parts.join(" · ") || perk.desc || "";
  }

  choosePerk(id) {
    const perk = PERKS.find((x) => x.id === id);
    const p = this.state.player;
    if (!perk) return { ok: false };
    if ((p.perks || []).includes(id)) return { ok: false, message: "Уже выбрано" };
    if (p.skillPoints <= 0) { this.safeToast("Нет свободных очков навыков", "warn"); return { ok: false }; }
    if (p.level < (perk.minLevel || 1)) { this.safeToast(`Нужен уровень ${perk.minLevel}`, "warn"); return { ok: false }; }
    p.perks = p.perks || [];
    p.perks.push(id);
    p.skillPoints -= 1;
    this.syncDerived();
    this.sfx("level_up");
    this.safeToast(`Навык получен: ${perk.name}`, "success");
    this.ui?.refresh?.();
    return { ok: true };
  }

  gainXp(amount, opts = {}) {
    if (!amount) return;
    const p = this.state.player;
    p.xp = (p.xp || 0) + amount;
    let leveled = 0;
    while (p.xp >= xpForLevel(p.level)) {
      p.xp -= xpForLevel(p.level);
      p.level += 1;
      p.skillPoints = (p.skillPoints || 0) + 1;
      leveled++;
      p.hp = Math.min(p.maxHp, p.hp + 8);
    }
    if (leveled) {
      this.syncDerived();
      this.sfx("level_up");
      this.safeToast(`Уровень ${p.level}! +${leveled} очко навыков. Открой «Навыки» (K).`, "success");
      this.rings.push({ x: p.x, y: p.y, r: 0.3, maxR: 2.2, life: 0.6, maxLife: 0.6, color: "#f2c66b", width: 2.5 });
      this.audio.play?.("level_up");
      this.ui?.refresh?.();
    }
    if (!opts.silent) {
      // небольшой XP-тост только для квестов/боссов
      if (amount >= 60) this.addDamageNumber(p.x, p.y - 1.1, `+${amount} XP`, "#b9e05a", 14);
    }
  }

  unlockCodex(id, silent = false) {
    if (!id) return;
    const st = this.state;
    if (!Array.isArray(st.codexUnlocked)) st.codexUnlocked = [];
    if (st.codexUnlocked.includes(id)) return;
    if (!CODEX.some((c) => c.id === id)) return;
    st.codexUnlocked.push(id);
    if (!silent) {
      const c = CODEX.find((x) => x.id === id);
      this.safeToast(`Кодекс: ${c?.title || id}`, "quest");
    }
    this.ui?.refresh?.();
  }

  getCodex() {
    if (!this.state) {
      const entries = CODEX.map((c) => ({ ...c, unlocked: !!c.startUnlocked }));
      const categories = [];
      for (const e of entries) if (!categories.includes(e.category)) categories.push(e.category);
      return { entries, categories, unlockedCount: entries.filter((e) => e.unlocked).length, total: entries.length };
    }
    const st = this.state;
    const unlocked = new Set(st.codexUnlocked || []);
    const entries = CODEX.map((c) => ({ ...c, unlocked: unlocked.has(c.id) }));
    const cats = [];
    for (const e of entries) if (!cats.includes(e.category)) cats.push(e.category);
    return { entries, categories: cats, unlockedCount: entries.filter((e) => e.unlocked).length, total: entries.length };
  }

  getClockInfo() {
    const t = this.state.time;
    const wdef = WEATHER[t.weather] || WEATHER.clear;
    return {
      day: t.day, clock: t.clock, time: clockString(t.clock), period: periodOfDay(t.clock),
      weather: t.weather, weatherName: wdef?.name || t.weatherName || "Ясно",
      weatherIcon: wdef?.icon || "sun", weatherDesc: wdef?.desc || "",
      darkness: (() => {
        const h = t.clock;
        if (h >= 7.5 && h < 18.5) return 0;
        if (h >= 5 && h < 7.5) return 1 - (h - 5) / 2.5;
        if (h >= 18.5 && h < 21) return (h - 18.5) / 2.5;
        return 1;
      })(),
    };
  }

  getEmissionInfo() {
    const em = this.state.world.emission;
    const def = GAMEPLAY.emission;
    return {
      phase: em.phase,
      timer: Math.max(0, em.timer),
      secondsToNext: em.phase === "calm" ? Math.max(0, em.timer - def.warning) : 0,
      warningLeft: em.phase === "warning" ? Math.max(0, em.timer) : 0,
      activeLeft: em.phase === "active" ? Math.max(0, em.activeLeft) : 0,
      afterLeft: em.phase === "after" ? Math.max(0, em.afterLeft) : 0,
      cycle: em.cycle || 0,
      sheltered: this.world ? this.world.isSheltered(this.state.player.x, this.state.player.y) : false,
    };
  }

  getHudInfo() {
    const st = this.state;
    const p = st.player;
    const d = this.getDerivedStats();
    const nearPoi = this.world.nearestPoi(p.x, p.y, 1e9);
    let location = nearPoi && nearPoi.d <= (nearPoi.poi.radius || 8) + 8 ? nearPoi.poi.name : this.world.regionAt(p.x, p.y).name;
    const em = this.getEmissionInfo();
    return {
      hp: Math.max(0, Math.round(p.hp * 10) / 10), maxHp: p.maxHp,
      stamina: Math.round(p.stamina), maxStamina: p.maxStamina,
      radiation: Math.round(p.radiation), bleeding: p.bleeding,
      level: p.level, xp: Math.round(p.xp), xpNext: xpForLevel(p.level), xpNextLevel: p.level + 1,
      skillPoints: p.skillPoints, money: p.money,
      callsign: p.callsign || "Курьер", name: p.name || "Курьер",
      faction: "Вольные", factionId: "free",
      difficulty: this.settings.difficulty || "normal",
      location, inShelter: em.sheltered, emission: em,
      weight: this.currentWeight(), capacity: d.carryCapacity,
      weapon: this.getActiveWeapon(),
      detector: this.detectorCache,
      reloading: this.playerReload ? { left: this.playerReload.left, total: this.playerReload.total, progress: 1 - this.playerReload.left / this.playerReload.total } : null,
      flashlight: p.flashlight,
      alive: p.hp > 0,
    };
  }

  recordsStats() {
    const st = this.state;
    const s = st.stats;
    const playTime = st.playTime || 0;
    const mm = Math.floor(playTime / 60), ss = Math.floor(playTime % 60);
    return [
      { label: "Время в Зоне", value: `${mm} мин ${String(ss).padStart(2, "0")} с`, icon: "i-clock" },
      { label: "Уровень", value: String(st.player.level), icon: "i-star" },
      { label: "Убито врагов", value: String(s.kills || 0), icon: "i-skull" },
      { label: "Мутантов", value: String(s.mutants || 0), icon: "i-radiation" },
      { label: "Людей", value: String(s.humans || 0), icon: "i-target" },
      { label: "Артефактов найдено", value: String(s.artifactsFound || 0), icon: "i-artifact" },
      { label: "Заданий выполнено", value: String(s.contractsDone || 0), icon: "i-quest" },
      { label: "Выбросов пережито", value: String(s.emissionsSurvived || 0), icon: "i-emission" },
      { label: "Боссов побеждено", value: String(s.bosses || 0), icon: "i-skull" },
      { label: "Точек открыто", value: String(s.discoveries || 0), icon: "i-map" },
      { label: "Пройдено, тайлов", value: fmtInt(Math.round(s.distance || 0)), icon: "i-walk" },
      { label: "Выстрелов", value: String(s.shotsFired || 0), icon: "i-ammo" },
      { label: "Смертей", value: String(s.deaths || 0), icon: "i-heart" },
      { label: "Заработано", value: fmtMoney(s.creditsEarned || 0), icon: "i-coin" },
    ];
  }

  getShareText() {
    const st = this.state;
    if (!st) return "";
    const ending = st.ending ? ENDINGS[st.ending] : null;
    const s = st.stats;
    const mins = Math.max(1, Math.round((st.playTime || 0) / 60));
    const lines = [
      `«СЕКТОР 17: Эхо Гелиоса»${ending ? ` — концовка «${ending.title}»` : ""}`,
      `Курьер прошёл Зону за ${mins} мин · ур. ${st.player.level} · ${s.artifactsFound || 0} артефактов · ${s.emissionsSurvived || 0} Выбросов · ${s.kills || 0} врагов`,
      ending ? `«${ending.tagline}»` : "Зона не прощает. Она запоминает.",
      "Играй в браузере: https://dimono39.github.io/projects/sector-17/",
    ];
    return lines.join("\n");
  }

  getRecordsInfo() {
    const stored = safeStorageGet(RECORDS_KEY, null) || {};
    if (!this.state) {
      return { stats: [], best: stored.best || null, runs: stored.runs || [], daily: null, shareText: "", ending: null, canShare: false };
    }
    const st = this.state;
    const best = stored.best || null;
    return {
      stats: this.recordsStats(),
      best,
      runs: stored.runs || [],
      daily: null,
      shareText: this.getShareText(),
      ending: st.ending || null,
      canShare: !!st.ending,
    };
  }

  saveRecordOnEnding(endingId) {
    try {
      const stored = safeStorageGet(RECORDS_KEY, null) || {};
      const entry = {
        ending: endingId,
        at: new Date().toISOString(),
        playTime: this.state.playTime,
        level: this.state.player.level,
        artifacts: this.state.stats.artifactsFound || 0,
        emissions: this.state.stats.emissionsSurvived || 0,
        kills: this.state.stats.kills || 0,
        contracts: this.state.stats.contractsDone || 0,
        deaths: this.state.stats.deaths || 0,
      };
      stored.runs = [entry, ...(stored.runs || [])].slice(0, 10);
      if (!stored.best || entry.playTime < stored.best.playTime) stored.best = entry;
      safeStorageSet(RECORDS_KEY, stored);
    } catch (e) { /* ignore */ }
  }

  /* ---------------- концовки ---------------- */

  async finishEnding(endingId) {
    if (!ENDINGS[endingId]) endingId = "silence";
    this.endingId = endingId;
    this.state.ending = endingId;
    this.state.flags.endingChosen = endingId;
    this.state.stats.ending = endingId;
    this.mode = "ending";
    this.clearInput();
    this.activeBoss = null;
    this.sfx("quest_complete");
    this.audio.setScene?.("ending");
    this.audio.startMusic?.("ending");
    this.saveRecordOnEnding(endingId);
    try { this.saveGame(false); } catch (e) { /* ignore */ }
    this.ui?.setPrompt?.(null);
    this.ui?.closePanel?.();
    setTimeout(() => this.ui?.openPanel?.("ending"), 80);
  }

  getEndingInfo() {
    const id = this.endingId || this.state?.ending || "silence";
    const e = ENDINGS[id] || ENDINGS.silence;
    const choice = ENDING_CHOICES.find((c) => c.id === id);
    return {
      ending: id,
      title: e.title,
      tagline: e.tagline,
      tone: e.tone || "",
      paragraphs: e.paragraphs || [],
      epilogue: e.epilogue || "",
      choiceTitle: choice?.title || e.title,
      stats: this.state ? this.recordsStats() : [],
      shareText: this.state ? this.getShareText() : "",
      playTime: this.state?.playTime || 0,
    };
  }

  continueAfterEnding() {
    this.mode = "playing";
    this.state.flags.postGame = true;
    this.ui?.closePanel?.();
    this.ui?.showHUD?.(true);
    this.audio.setScene?.("explore");
    this.audio.startMusic?.("explore");
    this.safeToast("Зона осталась. Ты можешь продолжить исследовать её, выполнять заказы и искать то, что не нашёл.", "info");
    this.saveGame(false);
    this.ui?.refresh?.();
  }

  /* ---------------- основной цикл ---------------- */

  frame(now) {
    requestAnimationFrame(this._frame);
    if (!this._last) this._last = now;
    let dt = (now - this._last) / 1000;
    this._last = now;
    if (dt > 0.08) dt = 0.08;
    if (dt <= 0) return;
    this.visualTime += dt;
    const modal = this.ui?.isModalOpen?.() || false;
    if (this.mode === "playing" && !modal) {
      try {
        this.update(dt);
      } catch (e) {
        console.error("update error", e);
        this._errCount = (this._errCount || 0) + 1;
      }
    } else if (this.mode === "playing" && modal) {
      // Пауза симуляции, но HUD и анимации обновляются.
      this.updateInteractionPrompt();
    }
    if (this.state && ["playing", "dead", "ending", "intro"].includes(this.mode)) {
      try {
        this.renderer?.render?.(dt);
      } catch (e) {
        console.error("render error", e);
        this._errCount = (this._errCount || 0) + 1;
      }
    }
    if (this.state && this.mode === "playing") {
      try {
        this.ui?.update?.(dt);
      } catch (e) {
        // UI-ошибки не должны ронять игру.
        if (!this._uiErr) { this._uiErr = true; console.warn("UI update error", e); }
      }
    }
    // Аудио.
    try {
      let threat = 0;
      if (this.mode === "playing") {
        for (const e of this.enemies) {
          if (e.dead) continue;
          const d = dist(e.x, e.y, this.state.player.x, this.state.player.y);
          if (e.alerted && d < 18) threat = Math.max(threat, 1 - d / 18);
        }
      }
      const em = this.state ? this.getEmissionInfo() : null;
      this.audio.update?.(dt, {
        threat, hp: this.state ? this.state.player.hp / this.state.player.maxHp : 1,
        radiation: this.state ? this.state.player.radiation : 0,
        anomalyNear: this.detectorCache?.signal || 0,
        emissionPhase: em?.phase || "calm",
        timeOfDay: this.state?.time.clock || 8,
        weather: this.state?.time.weather || "clear",
      });
    } catch (e) { /* ignore */ }
    // FPS.
    this.fpsSmooth = this.fpsSmooth * 0.92 + (1 / Math.max(0.001, dt)) * 0.08;
  }

  update(dt) {
    const st = this.state;
    if (!st || !this.world) return;
    st.playTime = (st.playTime || 0) + dt;
    st.stats.playTime = (st.stats.playTime || 0) + dt;
    this.updateTime(dt);
    this.updateEmission(dt);
    this.updatePlayer(dt);
    this.updateAnomalies(dt);
    this.updateEnemies(dt);
    this.updateProjectiles(dt);
    this.updateEffects(dt);
    this.updateSpawning(dt);
    this.updateDetector(dt);
    this.updateInteractionPrompt();
    // Автосохранение.
    this.autoSaveT += dt;
    if (this.autoSaveT >= AUTOSAVE_EVERY) {
      this.autoSaveT = 0;
      if (!st.death && this.mode === "playing") this.saveGame(false);
    }
    // Смерть от урона в updatePlayer.
    if (st.player.hp <= 0 && this.mode === "playing") {
      this.die("Зона не прощает ошибок");
    }
    // Перегрев частиц.
    if (this.particles.length > 460) this.particles.splice(0, this.particles.length - 460);
  }

  /* ---------------- отладка/QA ---------------- */

  debugTeleport(x, y) {
    if (!this.state) return;
    this.state.player.x = x; this.state.player.y = y;
    this.renderer?.snap?.(x, y);
    this.markFogAround(x, y, 3);
  }
  debugGive(id, qty = 1) { return this.addItem(id, qty, { force: true, silent: true }); }
  debugSetTime(hour) { if (this.state) { this.state.time.clock = ((hour % 24) + 24) % 24; } }
  debugStartQuest(id) { this.startQuest(id, { silent: true }); }
  debugCompleteStep() {
    const t = this.getTracker();
    if (t) this.completeStep(t.questId);
  }
  debugKillEnemies() {
    for (const e of this.enemies.slice()) if (!e.dead) { e.hp = 0; this.killEnemy(e); }
  }
  debugSpawn(id, x, y) { return this.spawnEnemy(id, x ?? this.state.player.x + 3, y ?? this.state.player.y, { alert: true }); }
  debugDamage(n = 20) { this.damagePlayer(n, { ignoreArmor: true, source: "Отладка" }); }
  debugEmission() {
    if (!this.state) return;
    this.state.world.emission.phase = "warning";
    this.state.world.emission.timer = 4;
  }
  debugSkipIntro() {
    if (this.mode === "intro") {
      this.mode = "playing";
      this.ui?.showHUD?.(true);
      this.ui?.hideTitle?.();
      this.ui?.closePanel?.();
      this.audio.setScene?.("explore");
    }
  }
  debugSetState(partial) {
    if (this.state) Object.assign(this.state, partial);
  }
  debugOpenPanel(name, opts = {}) { this.ui?.openPanel?.(name, opts); }
  debugFinishEnding(id) { this.finishEnding(id); }
  debugSave() { return this.saveGame(true); }
  debugTravel(poiId) { this.fastTravel(poiId); }
}

export default Game;
