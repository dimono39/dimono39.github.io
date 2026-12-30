/*
 * БРОНЕФРОНТ — оболочка приложения.
 * Связывает меню, HUD, ввод, симуляцию, рендереры, звук, сохранения и PWA.
 */

import {
  ARENA, TANKS, TANK_ORDER, ENEMIES, DIFFICULTIES, DIFFICULTY_ORDER,
  UPGRADES, UPGRADE_ORDER, MODES, DEFAULTS, RULES, SAVE_KEY
} from './content.js';
import { Game } from './core.js';
import { Input, detectTouch } from './input.js';
import { AudioEngine } from './audio.js';
import { Render2D } from './render2d.js';
import { Render3D } from './render3d.js';

// -----------------------------------------------------------------------------
// Утилиты
// -----------------------------------------------------------------------------
const $ = (id) => document.getElementById(id);
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const pad2 = (n) => String(Math.max(0, Math.round(Number(n) || 0))).padStart(2, '0');
const TAU = Math.PI * 2;
const SVG_RING = { reticle: 2 * Math.PI * 15, ability: 2 * Math.PI * 27 };
// Свободная камера 3D (mouse-look): чувствительность в радианах на пиксель мыши.
const LOOK_SENS = { low: 0.0015, medium: 0.0024, high: 0.0036 };
const LOOK_PITCH_SENS = 0.0017;
const LOOK_KEY_RATE = 2.25;

function formatNumber(n) {
  return String(Math.round(Number(n) || 0)).replace(/\B(?=(\d{3})+(?!\d))/g, '\u00A0');
}

function formatTime(seconds) {
  const s = Math.max(0, Math.floor(Number(seconds) || 0));
  return `${pad2(Math.floor(s / 60))}:${pad2(s % 60)}`;
}

function setText(el, text) {
  if (!el) return;
  const value = String(text);
  if (el.textContent !== value) el.textContent = value;
}

function plural(n, one, few, many) {
  const a = Math.abs(n) % 100;
  const b = a % 10;
  if (a > 10 && a < 20) return many;
  if (b > 1 && b < 5) return few;
  if (b === 1) return one;
  return many;
}

const ENEMY_LABEL = {
  scout: ['РАЗВЕДЧИК', 'РАЗВЕДЧИКА', 'РАЗВЕДЧИКОВ'],
  line: ['ЛИНЕЙНЫЙ', 'ЛИНЕЙНЫХ', 'ЛИНЕЙНЫХ'],
  heavy: ['ТЯЖЁЛЫЙ', 'ТЯЖЁЛЫХ', 'ТЯЖЁЛЫХ'],
  mortar: ['«ГРОЗА»', '«ГРОЗЫ»', '«ГРОЗ»'],
  goliath: ['«ГОЛИАФ»', '«ГОЛИАФА»', '«ГОЛИАФОВ»']
};

function formatComposition(comp, { skipBoss = false } = {}) {
  if (!comp) return '';
  const parts = [];
  for (const type of ['scout', 'line', 'heavy', 'mortar', 'goliath']) {
    if (skipBoss && type === 'goliath') continue;
    const n = Number(comp[type]) || 0;
    if (n <= 0) continue;
    const forms = ENEMY_LABEL[type];
    parts.push(`${n} ${plural(n, forms[0], forms[1], forms[2])}`);
  }
  return parts.join(' · ');
}

function waveMeta(comp) {
  if (!comp) return 'РАЗВЕДКА';
  if (comp.goliath) return 'БОСС';
  if (comp.heavy) return 'ТЯЖЁЛЫЙ БОЙ';
  if (comp.mortar) return 'ОГНЕВОЙ НАЛЁТ';
  if (comp.line) return 'СТОЛКНОВЕНИЕ';
  return 'РАЗВЕДКА';
}

function upgradeCategory(tag) {
  switch (tag) {
    case 'ОРУДИЕ': return 'weapon';
    case 'КОРПУС': return 'armor';
    case 'ХОД': return 'speed';
    case 'ЗАЩИТА': return 'defense';
    default: return 'weapon';
  }
}

function defaultSave() {
  return {
    v: 1,
    settings: { ...DEFAULTS.settings },
    prefs: { mode: DEFAULTS.mode, tank: DEFAULTS.tank, difficulty: DEFAULTS.difficulty },
    records: { '2d': {}, '3d': {} },
    totals: { runs: 0, kills: 0, bossKills: 0, playSeconds: 0, bestCombo: 0 }
  };
}

function loadSave() {
  const fresh = defaultSave();
  try {
    const raw = localStorage.getItem(SAVE_KEY);
    if (!raw) return fresh;
    const data = JSON.parse(raw);
    if (!data || typeof data !== 'object') return fresh;
    const out = fresh;
    if (data.settings && typeof data.settings === 'object') {
      for (const key of ['sfx', 'music', 'shake']) {
        if (typeof data.settings[key] === 'boolean') out.settings[key] = data.settings[key];
      }
      if (['low', 'medium', 'high'].includes(data.settings.quality)) out.settings.quality = data.settings.quality;
      if (['tank', 'arcade'].includes(data.settings.controls)) out.settings.controls = data.settings.controls;
      if (['low', 'medium', 'high'].includes(data.settings.sensitivity)) out.settings.sensitivity = data.settings.sensitivity;
    }
    if (data.prefs && typeof data.prefs === 'object') {
      if (data.prefs.mode === '2d' || data.prefs.mode === '3d') out.prefs.mode = data.prefs.mode;
      if (TANKS[data.prefs.tank]) out.prefs.tank = data.prefs.tank;
      if (DIFFICULTIES[data.prefs.difficulty]) out.prefs.difficulty = data.prefs.difficulty;
    }
    if (data.records && typeof data.records === 'object') {
      for (const mode of ['2d', '3d']) {
        const src = data.records[mode];
        if (!src || typeof src !== 'object') continue;
        for (const diff of DIFFICULTY_ORDER) {
          const rec = src[diff];
          if (!rec || typeof rec !== 'object') continue;
          const score = Math.max(0, Math.round(Number(rec.score) || 0));
          const wave = Math.max(1, Math.round(Number(rec.wave) || 1));
          if (!Number.isFinite(score)) continue;
          out.records[mode][diff] = {
            score,
            wave,
            kills: Math.max(0, Math.round(Number(rec.kills) || 0)),
            time: Math.max(0, Math.round(Number(rec.time) || 0)),
            date: typeof rec.date === 'string' ? rec.date : ''
          };
        }
      }
    }
    if (data.totals && typeof data.totals === 'object') {
      for (const key of ['runs', 'kills', 'bossKills', 'playSeconds', 'bestCombo']) {
        out.totals[key] = Math.max(0, Math.round(Number(data.totals[key]) || 0));
      }
    }
    return out;
  } catch {
    return fresh;
  }
}

function detectWebGL() {
  try {
    const c = document.createElement('canvas');
    // Three.js в проекте работает через WebGL2; WebGL1-устройствам предлагаем 2D.
    const gl = c.getContext('webgl2');
    if (!gl) return false;
    const lose = gl.getExtension('WEBGL_lose_context');
    if (lose) lose.loseContext();
    return true;
  } catch {
    return false;
  }
}

// -----------------------------------------------------------------------------
// Состояние
// -----------------------------------------------------------------------------
const state = {
  booted: false,
  screen: 'menu',
  mode: DEFAULTS.mode,
  tank: DEFAULTS.tank,
  difficulty: DEFAULTS.difficulty,
  settings: { ...DEFAULTS.settings },
  save: defaultSave(),
  webgl: true,
  touch: false,
  run: null,
  lastAim: null,
  lookYaw: -Math.PI / 2,
  lookPitch: 0,
  lockFailed: false,
  wasLocked: false,
  intentionalUnlock: false,
  lockLostAt: 0,
  mood: 'menu',
  audioReady: false,
  pendingInstall: null
};

let audio = null;
let input = null;
let runSeq = 0;
let lastFrame = performance.now();
let resizeRaf = 0;
let toastTimer = 0;
let resetArmTimer = 0;
let audioInitPromise = null;
const reportedErrors = new Set();
const reduceMotionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');

const els = {};

function cacheElements() {
  const ids = [
    'app', 'boot', 'screenMenu', 'screenGame', 'gameView', 'fxLayer', 'hud', 'minimap',
    'hudMode', 'hudWave', 'hudWaveMeta', 'hudCount', 'hudScore', 'hudCombo', 'hudComboVal',
    'hudComboCount', 'hudComboBar', 'hudTankName', 'hudTankRole', 'hudHpPanel', 'hudHpFill',
    'hudHpGhost', 'hudHpText', 'hudHpMax', 'hudUpgrades', 'btnSmoke', 'smokeProgress',
    'smokeState', 'bossBar', 'bossFill', 'bossState', 'bossAlert', 'bossHpText', 'waveBanner',
    'waveBannerKicker', 'waveBannerTitle', 'waveBannerSub', 'hudHint', 'reticle',
    'reticleProgress', 'lookPrompt', 'lookPromptText', 'damageVignette', 'rageVignette', 'lowHpOverlay', 'btnPause',
    'touchLayer', 'stickMove', 'stickAim', 'knobMove', 'knobAim',
    'modeCards', 'tankOptions', 'diffOptions', 'btnStart', 'bestScore', 'bestWave', 'bestLabel',
    'bestEmpty', 'tankDesc', 'tankStatus', 'diffDesc', 'diffMark', 'startMeta',
    'btnHelp', 'btnSound', 'btnSettings',
    'helpDialog', 'helpClose', 'helpOk', 'settingsDialog', 'settingsClose', 'settingsOk',
    'btnReset', 'btnInstall', 'pauseDialog', 'btnResume', 'btnRestart', 'btnSwitchMode',
    'switchModeText', 'btnExit', 'pauseWave', 'pauseScore', 'pauseTime', 'pauseCombo',
    'pauseHpText', 'pauseHpFill', 'upgradeDialog', 'upgradeWave', 'upgradeWaveName',
    'upgradeScore', 'upgradeCards', 'upgradePauseBtn', 'gameoverDialog', 'goSub', 'goModeChip',
    'goScore', 'goRecord', 'goBest', 'goWave', 'goKills', 'goAccuracy', 'goTime', 'goCombo',
    'goBossKills', 'btnAgain', 'btnOtherMode', 'btnGoMenu', 'toast', 'mode3dUnavailable',
    'btnBriefingHelp'
  ];
  for (const id of ids) els[id] = $(id);
  els.best = document.querySelector('.best');
  els.hudHpBar = els.hudHpFill ? els.hudHpFill.parentElement : null;
  els.dialogs = ['helpDialog', 'settingsDialog', 'pauseDialog', 'upgradeDialog', 'gameoverDialog']
    .map((id) => els[id]).filter(Boolean);
}

// -----------------------------------------------------------------------------
// Ошибки и тосты
// -----------------------------------------------------------------------------
function reportError(where, error) {
  const msg = error && error.stack ? error.stack : String(error);
  const key = `${where}:${msg.slice(0, 120)}`;
  window.__BRONEFRONT_ERRORS__ = window.__BRONEFRONT_ERRORS__ || [];
  window.__BRONEFRONT_ERRORS__.push({ where, message: String(error && error.message || error), at: Date.now() });
  if (!reportedErrors.has(key)) {
    reportedErrors.add(key);
    console.error(`[БРОНЕФРОНТ] ${where}:`, error);
  }
}

function showToast(message, duration = 2400) {
  if (!els.toast) return;
  clearTimeout(toastTimer);
  els.toast.textContent = message;
  els.toast.classList.add('is-visible');
  toastTimer = setTimeout(() => els.toast.classList.remove('is-visible'), duration);
}

// -----------------------------------------------------------------------------
// Звук
// -----------------------------------------------------------------------------
function ensureAudio() {
  if (!audio) return Promise.resolve();
  if (!audioInitPromise) {
    audioInitPromise = Promise.resolve()
      .then(() => audio.init())
      .then(() => {
        state.audioReady = true;
        applyAudioSettings();
        if (typeof audio.setMood === 'function') audio.setMood(state.mood || 'menu');
        if (state.run) {
          if (typeof audio.setPaused === 'function') audio.setPaused(!!state.run.paused);
          if (state.run.game && state.run.game.phase === 'playing' && !state.run.paused && !state.run.over) {
            audio.setEngine(true, 0);
          }
        }
      })
      .catch(() => { /* звук не критичен для игры */ });
  }
  return audioInitPromise;
}

function setMood(mood) {
  state.mood = mood;
  if (audio && typeof audio.setMood === 'function') {
    try { audio.setMood(mood); } catch (err) { reportError('audio.setMood', err); }
  }
}

function applyAudioSettings() {
  if (!audio) return;
  try {
    audio.setEnabled({ sfx: !!state.settings.sfx, music: !!state.settings.music });
  } catch (err) {
    reportError('audio.setEnabled', err);
  }
}

// -----------------------------------------------------------------------------
// Сохранение
// -----------------------------------------------------------------------------
function persist() {
  try { localStorage.setItem(SAVE_KEY, JSON.stringify(state.save)); } catch { /* приватный режим */ }
}

function savePrefs() {
  state.save.prefs = { mode: state.mode, tank: state.tank, difficulty: state.difficulty };
  persist();
}

function saveSettings() {
  state.save.settings = { ...state.settings };
  persist();
}

function recordResult(run, summary) {
  const mode = run.mode;
  const diff = run.difficulty;
  const prev = state.save.records[mode] && state.save.records[mode][diff];
  const prevBest = prev ? prev.score : 0;
  const score = Math.max(0, Math.round(summary.score || 0));
  const isRecord = score > prevBest;
  if (isRecord) {
    state.save.records[mode][diff] = {
      score,
      wave: summary.wave,
      kills: summary.kills,
      time: summary.time,
      date: new Date().toISOString()
    };
  }
  const totals = state.save.totals;
  totals.runs = (Number(totals.runs) || 0) + 1;
  totals.kills = (Number(totals.kills) || 0) + (summary.kills || 0);
  totals.bossKills = (Number(totals.bossKills) || 0) + (summary.bossKills || 0);
  totals.playSeconds = (Number(totals.playSeconds) || 0) + (summary.time || 0);
  totals.bestCombo = Math.max(Number(totals.bestCombo) || 0, summary.maxCombo || 0);
  persist();
  return { summary, isRecord, prevBest, newBest: Math.max(prevBest, score) };
}

// -----------------------------------------------------------------------------
// Меню
// -----------------------------------------------------------------------------
function renderMenuState() {
  if (!els.modeCards) return;
  if (state.mode === '3d' && !state.webgl) state.mode = '2d';

  // Проекции
  const unavailable3d = !state.webgl;
  els.modeCards.querySelectorAll('.mode-card').forEach((btn) => {
    const mode = btn.dataset.mode;
    const unavailable = mode === '3d' && unavailable3d;
    btn.setAttribute('aria-checked', String(state.mode === mode));
    btn.tabIndex = state.mode === mode && !unavailable ? 0 : -1;
    btn.classList.toggle('is-unavailable', unavailable);
    btn.disabled = unavailable;
    btn.setAttribute('aria-disabled', String(unavailable));
    if (unavailable) btn.tabIndex = -1;
  });
  if (els.mode3dUnavailable) els.mode3dUnavailable.hidden = !unavailable3d;

  // Машины
  const tank = TANKS[state.tank] || TANKS.strela;
  els.tankOptions.querySelectorAll('.tank-option').forEach((btn) => {
    const on = btn.dataset.tank === state.tank;
    btn.setAttribute('aria-checked', String(on));
    btn.tabIndex = on ? 0 : -1;
  });
  setText(els.tankStatus, `ВЫБРАНО ${tank.index} / 03`);
  els.tankDesc.innerHTML = `<b>${tank.name}.</b> ${tank.tagline} ${tank.desc}`;

  // Сложность
  const diff = DIFFICULTIES[state.difficulty] || DIFFICULTIES.veteran;
  els.diffOptions.querySelectorAll('.diff-option').forEach((btn) => {
    const on = btn.dataset.difficulty === state.difficulty;
    btn.setAttribute('aria-checked', String(on));
    btn.tabIndex = on ? 0 : -1;
  });
  setText(els.diffMark, diff.short);
  setText(els.diffDesc, diff.desc);

  // Рекорд выбранной пары
  const rec = state.save.records[state.mode] && state.save.records[state.mode][state.difficulty];
  const modeMeta = MODES[state.mode];
  setText(els.bestLabel, `ЛУЧШИЙ РЕЗУЛЬТАТ · ${modeMeta.code} / ${diff.name}`);
  if (rec && rec.score > 0) {
    els.best.classList.remove('is-empty');
    setText(els.bestScore, formatNumber(rec.score));
    setText(els.bestWave, pad2(rec.wave));
  } else {
    els.best.classList.add('is-empty');
    setText(els.bestScore, '0');
    setText(els.bestWave, '—');
    setText(els.bestEmpty, 'Рекорда пока нет. Проложи первую борозду.');
  }
  setText(els.startMeta, `${modeMeta.code} · ${tank.name} · ${diff.name}`);

  // Звук в шапке
  syncSettingsUI();
}

function selectMode(mode, { silent = false } = {}) {
  if (mode !== '2d' && mode !== '3d') return false;
  if (mode === '3d' && !state.webgl) {
    if (!silent) {
      showToast('3D-режиму нужен WebGL. Доступен 2D-«Штаб».');
      if (audio) audio.play('ui_error');
    }
    return false;
  }
  state.mode = mode;
  savePrefs();
  renderMenuState();
  return true;
}

function selectTank(tankId, { silent = false } = {}) {
  if (!TANKS[tankId]) return false;
  state.tank = tankId;
  savePrefs();
  renderMenuState();
  return true;
}

function selectDifficulty(diffId, { silent = false } = {}) {
  if (!DIFFICULTIES[diffId]) return false;
  state.difficulty = diffId;
  savePrefs();
  renderMenuState();
  return true;
}

function syncSettingsUI() {
  if (!els || !els.app) return;
  document.querySelectorAll('[data-setting]').forEach((btn) => {
    const key = btn.dataset.setting;
    if (key in state.settings) btn.setAttribute('aria-checked', String(!!state.settings[key]));
  });
  document.querySelectorAll('[data-quality]').forEach((btn) => {
    btn.setAttribute('aria-checked', String(state.settings.quality === btn.dataset.quality));
  });
  // Только кнопки: сам <html> тоже носит data-controls для CSS-подсказок.
  document.querySelectorAll('button[data-controls]').forEach((btn) => {
    const on = state.settings.controls === btn.dataset.controls;
    btn.setAttribute('aria-checked', String(on));
    btn.tabIndex = on ? 0 : -1;
  });
  document.querySelectorAll('button[data-sensitivity]').forEach((btn) => {
    const on = state.settings.sensitivity === btn.dataset.sensitivity;
    btn.setAttribute('aria-checked', String(on));
    btn.tabIndex = on ? 0 : -1;
  });
  document.documentElement.dataset.controls = state.settings.controls === 'arcade' ? 'arcade' : 'tank';
  if (els.btnSound) {
    els.btnSound.setAttribute('aria-pressed', String(!!state.settings.sfx));
    els.btnSound.setAttribute('aria-label', 'Звук');
    els.btnSound.title = state.settings.sfx ? 'Звук включён' : 'Звук выключен';
  }
}

function toggleSetting(key) {
  if (!(key in state.settings)) return;
  state.settings[key] = !state.settings[key];
  saveSettings();
  syncSettingsUI();
  applyAudioSettings();
  if (state.settings.sfx && audio) audio.play('ui_toggle');
  if (key === 'shake') { /* применяется в кадре */ }
}

function setQuality(quality) {
  if (!['low', 'medium', 'high'].includes(quality)) return;
  const changed = state.settings.quality !== quality;
  state.settings.quality = quality;
  saveSettings();
  syncSettingsUI();
  if (changed && state.run && state.run.view && typeof state.run.view.setQuality === 'function') {
    try { state.run.view.setQuality(quality); } catch (err) { reportError('view.setQuality', err); }
  }
  if (audio) audio.play('ui_toggle');
}

function setControlScheme(scheme) {
  if (scheme !== 'tank' && scheme !== 'arcade') return;
  if (state.settings.controls === scheme) return;
  state.settings.controls = scheme;
  saveSettings();
  syncSettingsUI();
  state.lastAim = null;
  // При переходе на танковую схему в 3D сохраняем текущее направление взгляда,
  // чтобы камера не прыгнула; при уходе в аркаду — отпускаем мышь.
  if (scheme === 'tank' && state.run && state.run.mode === '3d' && state.run.view) {
    if (typeof state.run.view.getLookYaw === 'function') {
      state.lookYaw = normYaw(state.run.view.getLookYaw());
      state.lookPitch = 0;
      if (typeof state.run.view.follow === 'function') state.run.view.follow(0, state.lookYaw, 0);
    }
  }
  if (scheme === 'arcade') exitMouseLook();
  if (state.run) {
    input.resetPointerToCenter();
    if (scheme === 'tank' && !state.run.paused && state.run.game && state.run.game.phase === 'playing') retryMouseLook();
    showToast(scheme === 'tank'
      ? 'Танковое управление: W/S — газ, A/D — поворот корпуса, мышь — камера и башня на 360°.'
      : 'Аркадное управление: WASD — ход относительно камеры, Q/E — свободный обзор на 360°.', 2800);
  }
}

function setSensitivity(value) {
  if (!['low', 'medium', 'high'].includes(value)) return;
  if (state.settings.sensitivity === value) return;
  state.settings.sensitivity = value;
  saveSettings();
  syncSettingsUI();
  if (audio) audio.play('ui_toggle');
}

// -----------------------------------------------------------------------------
// Свободная камера 3D: mouse-look / pointer lock + ПКМ-драг / Q,E как fallback
// -----------------------------------------------------------------------------
function normYaw(a) {
  const x = Number(a);
  if (!Number.isFinite(x)) return -Math.PI / 2;
  return Math.atan2(Math.sin(x), Math.cos(x));
}

function isTouchUI() {
  return document.body.classList.contains('is-touch');
}

function isTank3DLook() {
  const run = state.run;
  return !!(run && run.mode === '3d' && state.settings.controls !== 'arcade' && !isTouchUI());
}

function isPointerLocked() {
  return !!(els.screenGame && document.pointerLockElement === els.screenGame);
}

function getLookSens() {
  return LOOK_SENS[state.settings.sensitivity] || LOOK_SENS.medium;
}

function onPointerLockChange() {
  const locked = isPointerLocked();
  const run = state.run;
  const wasLocked = state.wasLocked;
  state.wasLocked = locked;
  if (!locked && wasLocked) {
    state.lockLostAt = performance.now();
    if (!state.intentionalUnlock && run && run.mode === '3d' && state.settings.controls !== 'arcade' &&
        !run.paused && !run.over && run.game && run.game.phase === 'playing' && !anyDialogOpen()) {
      openPause();
    }
  }
  state.intentionalUnlock = false;
}

function onPointerLockError() {
  state.lockFailed = true;
}

function requestMouseLook() {
  if (!isTank3DLook()) return false;
  const run = state.run;
  if (!run || run.paused || run.over || !run.game || run.game.phase !== 'playing') return false;
  if (isPointerLocked()) return true;
  if (state.lockFailed) return false;
  if (!els.screenGame || typeof els.screenGame.requestPointerLock !== 'function') {
    state.lockFailed = true;
    return false;
  }
  try {
    const req = els.screenGame.requestPointerLock();
    if (req && typeof req.catch === 'function') req.catch(() => { state.lockFailed = true; });
    return true;
  } catch {
    state.lockFailed = true;
    return false;
  }
}

function exitMouseLook() {
  if (document.pointerLockElement === els.screenGame) {
    state.intentionalUnlock = true;
    try { document.exitPointerLock(); } catch { /* ignore */ }
  }
}

function retryMouseLook() {
  state.lockFailed = false;
  return requestMouseLook();
}

function onStagePointerDown(e) {
  if (e.pointerType === 'touch' || e.button !== 0) return;
  if (!isTank3DLook() || isPointerLocked()) return;
  const run = state.run;
  if (!run || run.paused || run.over || !run.game || run.game.phase !== 'playing') return;
  if (e.target && e.target.closest && e.target.closest('button, a, input, select, textarea, [role="button"], dialog')) return;
  // Первый клик по полю захватывает мышь и не тратит снаряд.
  // Если захват до этого не удался (вкладка была не в фокусе и т.п.) — пробуем снова,
  // но уже не блокируем выстрел: в fallback-режиме клик должен стрелять.
  const retry = state.lockFailed;
  state.lockFailed = false;
  if (!retry) input.suppressNextFire();
  requestMouseLook();
}

// -----------------------------------------------------------------------------
// Радиогруппы меню (клик + стрелки)
// -----------------------------------------------------------------------------
function wireRadioGroup(container, selector, apply) {
  if (!container) return;
  container.addEventListener('click', (e) => {
    const btn = e.target.closest(selector);
    if (!btn || !container.contains(btn) || btn.disabled) return;
    apply(btn);
    if (audio) audio.play('ui_click');
  });
  container.addEventListener('keydown', (e) => {
    if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End'].includes(e.key)) return;
    const buttons = Array.from(container.querySelectorAll(selector)).filter((b) => !b.disabled);
    if (!buttons.length) return;
    const idx = buttons.indexOf(document.activeElement);
    if (idx === -1) return;
    e.preventDefault();
    let next;
    if (e.key === 'Home') next = buttons[0];
    else if (e.key === 'End') next = buttons[buttons.length - 1];
    else {
      const dir = (e.key === 'ArrowRight' || e.key === 'ArrowDown') ? 1 : -1;
      next = buttons[(idx + dir + buttons.length) % buttons.length];
    }
    apply(next);
    next.focus();
    if (audio) audio.play('ui_click');
  });
}

// -----------------------------------------------------------------------------
// Диалоги
// -----------------------------------------------------------------------------
function anyDialogOpen() {
  return els.dialogs.some((d) => d.open);
}

function openMenuDialog(dialog) {
  if (!dialog || anyDialogOpen()) return;
  ensureAudio();
  if (audio) audio.play('ui_click');
  dialog.showModal();
}

function closeAllDialogs() {
  for (const d of els.dialogs) {
    if (d.open) {
      try { d.close(); } catch { /* ignore */ }
    }
  }
}

function openPause() {
  const run = state.run;
  if (!run || run.over || !run.game) return;
  if (run.game.phase === 'gameover' || run.game.phase === 'idle') return;
  if (els.pauseDialog.open) return;
  run.paused = true;
  input.setEnabled(false);
  exitMouseLook();
  if (typeof audio.setPaused === 'function') audio.setPaused(true);
  updatePauseInfo();
  syncSettingsUI();
  els.pauseDialog.showModal();
  setTimeout(() => {
    if (els.pauseDialog.open) els.btnResume.focus({ preventScroll: true });
  }, 50);
}

function resumeFromPause() {
  const run = state.run;
  if (!run || !run.paused) {
    if (els.pauseDialog.open) els.pauseDialog.close();
    return;
  }
  run.paused = false;
  if (els.pauseDialog.open) els.pauseDialog.close();
  if (typeof audio.setPaused === 'function') audio.setPaused(false);
  if (els.upgradeDialog.open) {
    input.setEnabled(false);
    const first = els.upgradeCards.querySelector('.upgrade-card');
    setTimeout(() => {
      if (first && els.upgradeDialog.open) first.focus({ preventScroll: true });
    }, 40);
  } else if (run.game && run.game.phase === 'playing' && !run.over) {
    input.setEnabled(true);
    focusStage();
    // Возврат в бой: снова захватываем мышь для свободной камеры (3D, танковая схема).
    retryMouseLook();
  }
}

function updatePauseInfo() {
  const run = state.run;
  if (!run || !run.game) return;
  const g = run.game;
  const p = g.player;
  setText(els.pauseWave, pad2(g.wave));
  setText(els.pauseScore, formatNumber(g.stats.score));
  setText(els.pauseTime, formatTime(g.stats.time));
  setText(els.pauseCombo, `×${(g.comboMult || 1).toFixed(1).replace('.', ',')}`);
  setText(els.pauseHpText, `${Math.ceil(Math.max(0, p.hp))} / ${Math.round(p.maxHp)}`);
  if (els.pauseHpFill) els.pauseHpFill.style.width = `${clamp((p.hp / Math.max(1, p.maxHp)) * 100, 0, 100).toFixed(1)}%`;
  const target = run.mode === '3d' ? '2d' : '3d';
  setText(els.switchModeText, `ПЕРЕЙТИ В ${target.toUpperCase()}`);
  els.btnSwitchMode.disabled = target === '3d' && !state.webgl;
  els.btnSwitchMode.title = els.btnSwitchMode.disabled ? 'WebGL недоступен на этом устройстве' : 'Сменить проекцию, сохранив бой';
}

function focusStage() {
  if (!els.screenGame) return;
  try { els.screenGame.focus({ preventScroll: true }); } catch { /* ignore */ }
}

function setupDialogs() {
  els.helpClose.addEventListener('click', () => els.helpDialog.close());
  els.helpOk.addEventListener('click', () => els.helpDialog.close());
  els.settingsClose.addEventListener('click', () => els.settingsDialog.close());
  els.settingsOk.addEventListener('click', () => els.settingsDialog.close());
  for (const d of [els.helpDialog, els.settingsDialog]) {
    d.addEventListener('click', (e) => { if (e.target === d) d.close(); });
  }

  els.pauseDialog.addEventListener('cancel', (e) => {
    e.preventDefault();
    resumeFromPause();
  });
  els.pauseDialog.addEventListener('click', (e) => {
    if (e.target === els.pauseDialog) resumeFromPause();
  });
  els.btnResume.addEventListener('click', resumeFromPause);
  els.btnRestart.addEventListener('click', () => {
    const run = state.run;
    if (!run) return;
    startGame({ mode: run.mode, tank: run.tankId, difficulty: run.difficulty });
  });
  els.btnSwitchMode.addEventListener('click', () => switchProjectionInRun());
  els.btnExit.addEventListener('click', () => exitToMenu());

  els.upgradeDialog.addEventListener('cancel', (e) => {
    e.preventDefault();
    openPause();
  });
  els.upgradePauseBtn.addEventListener('click', () => openPause());
  els.upgradeCards.addEventListener('click', (e) => {
    const card = e.target.closest('.upgrade-card');
    if (!card) return;
    chooseUpgrade(card.dataset.id);
  });

  els.gameoverDialog.addEventListener('cancel', (e) => e.preventDefault());
  els.btnAgain.addEventListener('click', () => {
    const run = state.run;
    if (!run) return;
    startGame({ mode: run.mode, tank: run.tankId, difficulty: run.difficulty });
  });
  els.btnOtherMode.addEventListener('click', () => {
    const run = state.run;
    if (!run) return;
    const other = run.mode === '3d' ? '2d' : '3d';
    if (other === '3d' && !state.webgl) return;
    startGame({ mode: other, tank: run.tankId, difficulty: run.difficulty });
  });
  els.btnGoMenu.addEventListener('click', () => exitToMenu());

  els.btnHelp.addEventListener('click', () => openMenuDialog(els.helpDialog));
  if (els.btnBriefingHelp) els.btnBriefingHelp.addEventListener('click', () => openMenuDialog(els.helpDialog));
  els.btnSettings.addEventListener('click', () => openMenuDialog(els.settingsDialog));

  els.btnPause.addEventListener('click', () => openPause());
}

// -----------------------------------------------------------------------------
// Запуск и завершение боя
// -----------------------------------------------------------------------------
function attachView(run, mode) {
  const canvas = document.createElement('canvas');
  canvas.className = 'game-canvas';
  canvas.setAttribute('aria-hidden', 'true');
  els.gameView.replaceChildren(canvas);
  const ViewClass = mode === '3d' ? Render3D : Render2D;
  const view = new ViewClass(canvas, { quality: state.settings.quality });
  view.resize(window.innerWidth, window.innerHeight, window.devicePixelRatio || 1);
  run.canvas = canvas;
  run.view = view;
}

function destroyView(run) {
  if (!run) return;
  if (run.view) {
    try { run.view.destroy(); } catch (err) { reportError('view.destroy', err); }
  }
  if (run.canvas && run.canvas.parentElement) run.canvas.remove();
  run.view = null;
  run.canvas = null;
  if (els.gameView) els.gameView.replaceChildren();
}

function teardownRun() {
  const run = state.run;
  if (!run) return;
  exitMouseLook();
  if (input) input.setLookDragEnabled(false);
  state.run = null;
  if (run.overTimer) clearTimeout(run.overTimer);
  if (run.bannerTimer) clearTimeout(run.bannerTimer);
  if (run.hintTimer) clearTimeout(run.hintTimer);
  run.overTimer = run.bannerTimer = run.hintTimer = null;
  destroyView(run);
  input.setEnabled(false);
  input.reset();
  if (audio) {
    try { audio.setEngine(false, 0); } catch { /* ignore */ }
    try { if (typeof audio.setPaused === 'function') audio.setPaused(false); } catch { /* ignore */ }
  }
  els.waveBanner.classList.remove('is-visible', 'is-boss');
  els.bossBar.hidden = true;
  els.screenGame.classList.remove('is-playing', 'is-low-hp', 'has-boss');
  els.reticle.classList.remove('is-visible');
  els.damageVignette.style.opacity = '0';
  els.rageVignette.style.opacity = '0';
  state.lastAim = null;
}

function startGame(config = {}) {
  const wantedMode = config.mode === '2d' || config.mode === '3d' ? config.mode : state.mode;
  const mode = wantedMode === '3d' && !state.webgl ? '2d' : wantedMode;
  const tankId = TANKS[config.tank] ? config.tank : state.tank;
  const difficulty = DIFFICULTIES[config.difficulty] ? config.difficulty : state.difficulty;

  ensureAudio();
  closeAllDialogs();
  teardownRun();

  state.mode = mode;
  state.tank = tankId;
  state.difficulty = difficulty;
  savePrefs();

  const run = {
    id: ++runSeq,
    mode,
    tankId,
    difficulty,
    paused: false,
    over: false,
    game: null,
    view: null,
    canvas: null,
    waveInfo: null,
    upgrade: null,
    overTimer: null,
    bannerTimer: null,
    hintTimer: null,
    result: null,
    fx: { damage: 0 },
    hudFrame: 0,
    upgradesSig: '',
    startedAt: performance.now()
  };
  state.run = run;
  state.lastAim = null;
  state.lookYaw = -Math.PI / 2;
  state.lookPitch = 0;
  state.lockFailed = false;
  state.wasLocked = false;
  state.intentionalUnlock = false;

  els.screenMenu.hidden = true;
  els.screenGame.hidden = false;
  els.app.dataset.screen = 'game';
  state.screen = 'game';
  els.waveBanner.classList.remove('is-visible', 'is-boss');
  els.bossBar.hidden = true;
  els.screenGame.classList.remove('is-low-hp', 'has-boss');
  elseResetHud();
  syncHudMode(run);

  let viewOk = false;
  try {
    attachView(run, mode);
    viewOk = true;
  } catch (err) {
    reportError('view.init', err);
  }

  if (!viewOk) {
    if (mode === '3d') {
      state.webgl = false;
      state.mode = '2d';
      state.save.prefs.mode = '2d';
      persist();
      teardownRun();
      startGame({ mode: '2d', tank: tankId, difficulty });
      showToast('3D-сцена не запустилась. Включаю 2D-«Штаб».', 3200);
      return;
    }
    teardownRun();
    showMenuAfterRun();
    showToast('Не удалось открыть поле боя. Обновите страницу.', 3600);
    return;
  }

  try {
    run.game = new Game({
      tankId,
      difficulty,
      emit: (evt) => handleCoreEvent(evt, run)
    });
    els.hudTankName.textContent = run.game.tank.name;
    els.hudTankRole.textContent = run.game.tank.role;
    els.hudHpMax.textContent = String(Math.round(run.game.player.maxHp));
    els.btnOtherMode.hidden = (mode === '2d' && !state.webgl);
    input.resetPointerToCenter();
    input.setEnabled(true);
    els.screenGame.classList.add('is-playing');
    setMood('combat');
    if (audio) {
      try { audio.setPaused(false); audio.setEngine(true, 0); } catch { /* ignore */ }
    }
    focusStage();
    showHint(run);
    run.game.start();
    updateHUD(run, 0);
    if (mode === '3d' && state.settings.controls !== 'arcade' && !isTouchUI()) retryMouseLook();
  } catch (err) {
    reportError('game.start', err);
    if (mode === '3d') {
      state.webgl = false;
      state.mode = '2d';
      state.save.prefs.mode = '2d';
      persist();
      teardownRun();
      startGame({ mode: '2d', tank: tankId, difficulty });
      showToast('3D-сцена не запустилась. Включаю 2D-«Штаб».', 3200);
    } else {
      teardownRun();
      showMenuAfterRun();
      showToast('Не удалось начать бой. Обновите страницу.', 3600);
    }
  }
}

function elseResetHud() {
  setText(els.hudWave, '01');
  setText(els.hudWaveMeta, 'РАЗВЕДКА');
  setText(els.hudCount, 'ПРОТИВНИКОВ: 0');
  setText(els.hudScore, '0');
  setText(els.hudComboVal, '×1,0');
  setText(els.hudComboCount, '0');
  els.hudCombo.classList.remove('is-active');
  els.hudComboBar.style.transform = 'scaleX(0)';
  setText(els.hudTankName, TANKS[state.tank].name);
  setText(els.hudTankRole, TANKS[state.tank].role);
  setText(els.hudHpText, '0');
  setText(els.hudHpMax, '0');
  els.hudHpFill.style.width = '100%';
  els.hudHpBar.classList.remove('is-low');
  els.hudUpgrades.replaceChildren();
  els.bossBar.hidden = true;
  setText(els.smokeState, 'ГОТОВ');
  els.btnSmoke.classList.remove('is-cooling');
  els.smokeProgress.style.strokeDashoffset = '0';
  els.damageVignette.style.opacity = '0';
  els.rageVignette.style.opacity = '0';
  els.waveBanner.classList.remove('is-visible', 'is-boss');
}

function showMenuAfterRun() {
  state.screen = 'menu';
  els.app.dataset.screen = 'menu';
  delete document.documentElement.dataset.runMode;
  els.screenGame.hidden = true;
  els.screenMenu.hidden = false;
  els.screenGame.classList.remove('is-playing', 'is-low-hp', 'has-boss');
  renderMenuState();
}

function exitToMenu() {
  closeAllDialogs();
  teardownRun();
  if (audio) {
    try { audio.setEngine(false, 0); } catch { /* ignore */ }
    try { if (typeof audio.setPaused === 'function') audio.setPaused(false); } catch { /* ignore */ }
  }
  setMood('menu');
  showMenuAfterRun();
  try { els.btnStart.focus({ preventScroll: true }); } catch { /* ignore */ }
}

function restartRun(run, modeOverride) {
  if (!run) return;
  const other = modeOverride || run.mode;
  if (other === '3d' && !state.webgl) return;
  startGame({ mode: other, tank: run.tankId, difficulty: run.difficulty });
}

// -----------------------------------------------------------------------------
// Смена проекции на паузе
// -----------------------------------------------------------------------------
function switchProjectionInRun() {
  const run = state.run;
  if (!run || run.over || !run.game) return false;
  const target = run.mode === '3d' ? '2d' : '3d';
  if (target === '3d' && !state.webgl) {
    showToast('WebGL недоступен: 3D-проекция не запустится на этом устройстве.');
    if (audio) audio.play('ui_error');
    return false;
  }
  try {
    destroyView(run);
    attachView(run, target);
  } catch (err) {
    reportError('view.switch', err);
    if (target === '3d') {
      state.webgl = false;
      try {
        destroyView(run);
        attachView(run, '2d');
        run.mode = '2d';
        state.mode = '2d';
        state.save.prefs.mode = '2d';
        persist();
        state.lastAim = null;
        input.resetPointerToCenter();
        syncHudMode(run);
        renderMenuState();
        updateHUD(run, 0);
        updatePauseInfo();
        showToast('3D-сцена не запустилась. Остаёмся в 2D.', 3200);
        return false;
      } catch (err2) {
        reportError('view.switch.fallback', err2);
        exitToMenu();
        showToast('Не удалось сменить проекцию. Возврат в штаб.', 3000);
        return false;
      }
    }
    showToast('Не удалось переключить проекцию. Бой сохранён.', 2800);
    try { attachView(run, run.mode); } catch (err3) { reportError('view.switch.restore', err3); exitToMenu(); }
    return false;
  }
  run.mode = target;
  state.mode = target;
  state.save.prefs.mode = target;
  persist();
  state.lastAim = null;
  state.lockFailed = false;
  if (target === '3d' && state.settings.controls !== 'arcade' && !isTouchUI() && run.game && run.game.player) {
    // После смены проекции камера сразу смотрит вдоль корпуса; мышь снова захватывается после снятия паузы.
    state.lookYaw = normYaw(run.game.player.angle || -Math.PI / 2);
    state.lookPitch = 0;
    if (run.view && typeof run.view.follow === 'function') run.view.follow(0, state.lookYaw, 0);
  }
  input.resetPointerToCenter();
  syncHudMode(run);
  updateHUD(run, 0);
  updatePauseInfo();
  renderMenuState();
  if (audio) audio.play('ui_toggle');
  showToast(`Проекция: ${MODES[target].code} · ${MODES[target].name}. Бой сохранён.`, 2200);
  if (!run.paused) {
    input.setEnabled(run.game.phase === 'playing');
    focusStage();
    if (target === '3d' && state.settings.controls !== 'arcade' && !isTouchUI()) retryMouseLook();
    else exitMouseLook();
  }
  return true;
}

function syncHudMode(run) {
  const meta = MODES[run.mode];
  const b = els.hudMode.querySelector('b');
  const span = els.hudMode.querySelector('span');
  if (b) b.textContent = meta.code;
  if (span) span.textContent = meta.name;
  els.screenGame.dataset.mode = run.mode;
  document.documentElement.dataset.runMode = run.mode;
}

// -----------------------------------------------------------------------------
// События симуляции
// -----------------------------------------------------------------------------
function handleCoreEvent(evt, run) {
  if (state.run !== run || !evt || !evt.type) return;
  if (run.view && typeof run.view.handleEvent === 'function') {
    try { run.view.handleEvent(evt); } catch (err) { reportError(`view.handleEvent(${evt.type})`, err); }
  }
  if (audio && typeof audio.handleEvent === 'function') {
    try { audio.handleEvent(evt, run.game); } catch (err) { reportError(`audio.handleEvent(${evt.type})`, err); }
  }

  switch (evt.type) {
    case 'wave_start': {
      run.waveInfo = evt;
      setMood(evt.boss ? 'boss' : 'combat');
      showWaveBanner(evt, run);
      setText(els.hudWave, pad2(evt.wave));
      setText(els.hudWaveMeta, waveMeta(evt.composition));
      break;
    }
    case 'shot': {
      if (evt.team === 'player') hideHint(run);
      break;
    }
    case 'player_damaged': {
      run.fx.damage = Math.min(1.5, Math.max(run.fx.damage, 0.8 + (Number(evt.amount) || 0) / 55));
      break;
    }
    case 'player_died': {
      run.fx.damage = 1.6;
      break;
    }
    case 'enemy_destroyed': {
      if (evt.boss) setMood('combat');
      break;
    }
    case 'upgrade_offer': {
      openUpgrade(evt, run);
      break;
    }
    case 'gameover': {
      handleGameover(evt, run);
      break;
    }
    case 'pickup_collected': {
      // Небольшая визуальная отдача уже в рендерере; здесь только тост при полном ремонте.
      break;
    }
    default:
      break;
  }
}

function showHint(run) {
  if (!run) return;
  els.hudHint.classList.remove('is-hidden');
  if (run.hintTimer) clearTimeout(run.hintTimer);
  run.hintTimer = setTimeout(() => {
    if (state.run === run) els.hudHint.classList.add('is-hidden');
  }, 14000);
}

function hideHint(run) {
  if (!run) return;
  els.hudHint.classList.add('is-hidden');
  if (run.hintTimer) clearTimeout(run.hintTimer);
  run.hintTimer = null;
}

function showWaveBanner(evt, run) {
  if (!run) return;
  const boss = !!evt.boss;
  if (run.bannerTimer) clearTimeout(run.bannerTimer);
  els.waveBanner.classList.toggle('is-boss', boss);
  if (boss) {
    setText(els.waveBannerKicker, `ВОЛНА ${pad2(evt.wave)} · ОСОБАЯ ЦЕЛЬ`);
    setText(els.waveBannerTitle, 'ГОЛИАФ');
    const escorts = formatComposition(evt.composition, { skipBoss: true });
    setText(els.waveBannerSub, `ТЯЖЁЛЫЙ ПРОТОТИП${escorts ? ' · ЭСКОРТ: ' + escorts : ''}`);
  } else {
    setText(els.waveBannerKicker, 'ПРИКАЗ ПОЛУЧЕН');
    setText(els.waveBannerTitle, `ВОЛНА ${pad2(evt.wave)}`);
    setText(els.waveBannerSub, formatComposition(evt.composition) || 'ПРОТИВНИК НЕИЗВЕСТЕН');
  }
  els.waveBanner.classList.add('is-visible');
  run.bannerTimer = setTimeout(() => {
    if (state.run === run) els.waveBanner.classList.remove('is-visible');
  }, 2400);
}

function handleGameover(evt, run) {
  if (run.over) return;
  run.over = true;
  exitMouseLook();
  input.setEnabled(false);
  hideHint(run);
  if (run.bannerTimer) clearTimeout(run.bannerTimer);
  els.waveBanner.classList.remove('is-visible', 'is-boss');
  els.screenGame.classList.remove('is-playing', 'is-low-hp');
  els.reticle.classList.remove('is-visible');
  if (audio) {
    try { audio.setEngine(false, 0); } catch { /* ignore */ }
  }
  setMood('gameover');
  run.result = recordResult(run, evt.summary || run.game.getSummary());
  if (run.result.isRecord && audio) {
    try { audio.play('record'); } catch { /* ignore */ }
  }
  run.overTimer = setTimeout(() => {
    if (state.run === run) showGameoverDialog(run);
  }, 950);
}

function showGameoverDialog(run) {
  const res = run && run.result;
  if (!res) return;
  exitMouseLook();
  const s = res.summary;
  const tank = TANKS[run.tankId] || TANKS.strela;
  const meta = MODES[run.mode];
  setText(els.goSub, `Экипаж «${tank.name}» продержался до волны ${s.wave}. Арена запомнит этот бой.`);
  setText(els.goModeChip, `${meta.code} · ${meta.name}`);
  setText(els.goScore, formatNumber(s.score));
  setText(els.goWave, pad2(s.wave));
  setText(els.goKills, String(s.kills));
  setText(els.goAccuracy, `${Math.round(s.accuracy || 0)}%`);
  setText(els.goTime, formatTime(s.time));
  const bestMult = Math.min(RULES.comboCap, 1 + RULES.comboStep * (Math.max(1, s.maxCombo || 1) - 1));
  setText(els.goCombo, `×${bestMult.toFixed(1).replace('.', ',')}`);
  setText(els.goBossKills, String(s.bossKills || 0));
  els.goRecord.hidden = !res.isRecord;
  setText(els.goBest, `ЛУЧШИЙ РЕЗУЛЬТАТ: ${formatNumber(res.newBest)}`);
  const other = run.mode === '3d' ? '2d' : '3d';
  const otherUnavailable = other === '3d' && !state.webgl;
  els.btnOtherMode.hidden = otherUnavailable;
  els.btnOtherMode.disabled = otherUnavailable;
  setText(els.btnOtherMode, `ПОПРОБОВАТЬ В ${other.toUpperCase()}`);
  if (!els.gameoverDialog.open) els.gameoverDialog.showModal();
  setTimeout(() => {
    if (els.gameoverDialog.open) els.btnAgain.focus({ preventScroll: true });
  }, 60);
}

// -----------------------------------------------------------------------------
// Улучшения
// -----------------------------------------------------------------------------
function openUpgrade(evt, run) {
  if (!run || !run.game) return;
  exitMouseLook();
  run.upgrade = Array.isArray(evt.choices) ? evt.choices.slice() : [];
  input.setEnabled(false);
  hideHint(run);
  if (audio) {
    try { audio.setEngine(false, 0); } catch { /* ignore */ }
  }
  setText(els.upgradeWave, pad2(evt.wave));
  setText(els.upgradeWaveName, 'СЕКТОР ЗАЧИЩЕН');
  setText(els.upgradeScore, formatNumber(run.game.stats.score));
  buildUpgradeCards(run.upgrade, run.game);
  if (!els.upgradeDialog.open) els.upgradeDialog.showModal();
  setTimeout(() => {
    const first = els.upgradeCards.querySelector('.upgrade-card');
    if (first && els.upgradeDialog.open) first.focus({ preventScroll: true });
  }, 70);
}

function buildUpgradeCards(choices, game) {
  els.upgradeCards.replaceChildren();
  choices.forEach((id, index) => {
    const u = UPGRADES[id];
    if (!u) return;
    const stacks = Math.max(0, (game.player.stacks && game.player.stacks[id]) || 0);
    const pips = Array.from({ length: u.max }, (_, i) => {
      const cls = i < stacks ? 'is-on' : (i === stacks ? 'is-next' : '');
      return `<i class="${cls}"></i>`;
    }).join('');
    const card = document.createElement('button');
    card.type = 'button';
    card.className = 'upgrade-card';
    card.dataset.id = id;
    card.dataset.cat = upgradeCategory(u.tag);
    card.setAttribute('aria-label', `${u.name}. ${u.desc} Сейчас уровень ${stacks}, станет ${stacks + 1} из ${u.max}.`);
    card.innerHTML =
      `<span class="upgrade-card__top"><span class="upgrade-card__index">ВАРИАНТ 0${index + 1}</span><span class="upgrade-card__key">${index + 1}</span></span>` +
      `<span class="upgrade-card__glyph">${u.glyph}</span>` +
      `<span class="upgrade-card__tag">${u.tag}</span>` +
      `<h3>${u.name}</h3>` +
      `<p>${u.desc}</p>` +
      `<span class="upgrade-card__bottom"><span class="upgrade-card__stacks">${pips}</span><span class="upgrade-card__level">УР. ${stacks} → ${stacks + 1} / ${u.max}</span></span>`;
    els.upgradeCards.appendChild(card);
  });
}

function chooseUpgrade(id) {
  const run = state.run;
  if (!run || !run.game || run.game.phase !== 'choice') return false;
  if (els.pauseDialog.open) return false;
  if (!run.upgrade || !run.upgrade.includes(id)) return false;
  let ok = false;
  try { ok = run.game.chooseUpgrade(id); } catch (err) { reportError('chooseUpgrade', err); return false; }
  if (!ok) return false;
  run.upgrade = null;
  if (els.upgradeDialog.open) els.upgradeDialog.close();
  if (run.hintTimer) { clearTimeout(run.hintTimer); run.hintTimer = null; }
  if (run.paused) {
    input.setEnabled(false);
  } else {
    input.setEnabled(run.game.phase === 'playing');
    if (typeof audio.setPaused === 'function') audio.setPaused(false);
    focusStage();
    retryMouseLook();
  }
  return true;
}

// -----------------------------------------------------------------------------
// HUD
// -----------------------------------------------------------------------------
function updateHUD(run, dt) {
  const g = run.game;
  if (!g) return;
  const p = g.player;
  const s = g.stats;
  const frame = run.hudFrame = (run.hudFrame || 0) + 1;

  // Волна и счёт
  setText(els.hudWave, pad2(g.wave));
  setText(els.hudWaveMeta, waveMeta(run.waveInfo && run.waveInfo.composition));
  let remaining = 0;
  for (const e of g.enemies) if (e.alive !== false) remaining++;
  remaining += (g.pendingSpawns && g.pendingSpawns.length) || 0;
  let countText;
  if (g.phase === 'choice') countText = 'СЕКТОР ЗАЧИЩЕН';
  else if (g.phase === 'gameover' || run.over) countText = 'СВЯЗЬ ПОТЕРЯНА';
  else if (g.waveClearPending) countText = 'ЗАЧИСТКА СЕКТОРА';
  else countText = `ПРОТИВНИКОВ: ${remaining}`;
  setText(els.hudCount, countText);

  setText(els.hudScore, formatNumber(s.score));
  const combo = g.combo || 0;
  const mult = g.comboMult || 1;
  setText(els.hudComboVal, `×${mult.toFixed(1).replace('.', ',')}`);
  setText(els.hudComboCount, String(combo));
  els.hudCombo.classList.toggle('is-active', combo >= 2);
  const comboFrac = combo > 0 ? clamp((g.comboTimer || 0) / RULES.comboWindow, 0, 1) : 0;
  els.hudComboBar.style.transform = `scaleX(${comboFrac.toFixed(3)})`;

  // Здоровье
  const ratio = clamp(p.hp / Math.max(1, p.maxHp), 0, 1);
  els.hudHpFill.style.width = `${(ratio * 100).toFixed(1)}%`;
  els.hudHpBar.classList.toggle('is-low', ratio <= 0.3);
  setText(els.hudHpText, String(Math.ceil(Math.max(0, p.hp))));
  setText(els.hudHpMax, String(Math.round(p.maxHp)));
  setText(els.hudTankName, g.tank.name);
  setText(els.hudTankRole, g.tank.role);

  // Улучшения
  const stackSig = UPGRADE_ORDER.map((id) => `${id}:${(p.stacks && p.stacks[id]) || 0}`).join(',');
  if (stackSig !== run.upgradesSig) {
    run.upgradesSig = stackSig;
    els.hudUpgrades.replaceChildren();
    for (const id of UPGRADE_ORDER) {
      const n = (p.stacks && p.stacks[id]) || 0;
      if (!n) continue;
      const chip = document.createElement('span');
      chip.className = 'up-chip';
      chip.title = UPGRADES[id].name;
      chip.innerHTML = `${UPGRADES[id].glyph}<b>×${n}</b>`;
      els.hudUpgrades.appendChild(chip);
    }
  }

  // Босс
  const boss = g.enemies.find((e) => e.boss && e.alive !== false);
  const inPlay = !run.over && g.phase !== 'gameover' && !!boss;
  els.bossBar.hidden = !inPlay;
  els.screenGame.classList.toggle('has-boss', inPlay);
  if (inPlay) {
    const br = clamp(boss.hp / Math.max(1, boss.maxHp), 0, 1);
    els.bossFill.style.width = `${(br * 100).toFixed(1)}%`;
    setText(els.bossHpText, `${Math.ceil(Math.max(0, boss.hp))} / ${Math.round(boss.maxHp)}`);
    let stateLabel = 'ФАЗА I';
    if (boss.enraged) stateLabel = 'ЯРОСТЬ';
    else if (boss.phase3) stateLabel = 'ФАЗА III';
    else if (boss.phase2) stateLabel = 'ФАЗА II';
    setText(els.bossState, stateLabel);
    const charging = Number(boss.radialCharge) > 0.02;
    els.bossBar.classList.toggle('is-charging', charging);
    els.bossBar.classList.toggle('is-rage', !!boss.enraged);
    let alert = '';
    if (charging) alert = 'КРУГОВОЙ ЗАЛП — УХОДИ';
    else if (boss.enraged) alert = 'КРИТИЧЕСКИЙ РЕЖИМ';
    setText(els.bossAlert, alert);
  } else {
    els.bossBar.classList.remove('is-charging', 'is-rage');
    setText(els.bossAlert, '');
  }

  // Дым
  const smokeMax = Math.max(0.01, p.smokeCooldownMax || RULES.smokeCooldown);
  const cool = Math.max(0, p.smokeCooldownLeft || 0);
  const smokeFrac = cool <= 0.02 ? 1 : 1 - clamp(cool / smokeMax, 0, 1);
  els.smokeProgress.style.strokeDashoffset = String((SVG_RING.ability * (1 - smokeFrac)).toFixed(2));
  const cooling = cool > 0.02;
  els.btnSmoke.classList.toggle('is-cooling', cooling);
  setText(els.smokeState, cooling ? `${Math.ceil(cool)} С` : 'ГОТОВ');
  els.btnSmoke.setAttribute('aria-label', cooling ? `Дымовая завеса: перезарядка ${Math.ceil(cool)} с` : 'Дымовая завеса: готова');

  // Прицел
  const isTouch = document.body.classList.contains('is-touch');
  const tank3dDesktop = state.settings.controls !== 'arcade' && run.mode === '3d' && !isTouch;
  const locked = tank3dDesktop && isPointerLocked();
  const pointer = input.getPointer();
  const pointerReady = pointer.known && !isTouch;
  const canShowReticle = !run.paused && !run.over && g.phase === 'playing' && !els.pauseDialog.open && !els.upgradeDialog.open;
  let showReticle = false;
  if (canShowReticle) {
    if (tank3dDesktop && locked) {
      // Свободная камера: перекрестие всегда в центре, мышь вращает и камеру, и башню.
      showReticle = true;
      // Центр SVG-перекрестия (28,28) ставим точно в центр экрана.
      els.reticle.style.transform = `translate3d(${(window.innerWidth / 2 - 28).toFixed(1)}px, ${(window.innerHeight / 2 - 28).toFixed(1)}px, 0)`;
    } else if (pointerReady) {
      showReticle = true;
      els.reticle.style.transform = `translate3d(${(pointer.x - 28).toFixed(1)}px, ${(pointer.y - 28).toFixed(1)}px, 0)`;
    }
  }
  els.reticle.classList.toggle('is-visible', showReticle);
  if (els.lookPrompt) {
    const showPrompt = tank3dDesktop && canShowReticle && !locked;
    els.lookPrompt.hidden = !showPrompt;
    if (showPrompt) {
      els.lookPrompt.classList.toggle('is-fallback', !!state.lockFailed);
      setText(els.lookPromptText, state.lockFailed
        ? 'Удерживайте ПКМ и ведите мышью — обзор 360° · Q / E — тоже обзор'
        : 'Кликните по полю — мышь станет камерой · обзор 360°');
    }
  }
  const reloadTotal = Math.max(0.01, p.reload || 0.5);
  const reloadFrac = clamp(1 - (p.reloadLeft || 0) / reloadTotal, 0, 1);
  els.reticleProgress.style.strokeDashoffset = String((SVG_RING.reticle * (1 - reloadFrac)).toFixed(2));
  els.reticle.classList.toggle('is-reloading', (p.reloadLeft || 0) > 0.03);
  els.reticle.classList.toggle('is-firing', (p.reloadLeft || 0) > reloadTotal * 0.72 && g.phase === 'playing');

  // Экранные эффекты
  const step = Number.isFinite(dt) ? dt : 0;
  run.fx.damage = Math.max(0, run.fx.damage - step * 2.4);
  els.damageVignette.style.opacity = (Math.min(1, run.fx.damage) * 0.95).toFixed(2);
  const rage = (p.rageTimer || 0) > 0 && !run.paused;
  els.rageVignette.style.opacity = rage ? (0.6 + 0.18 * Math.sin(performance.now() / 140)).toFixed(2) : '0';
  const lowHp = p.hp / Math.max(1, p.maxHp) <= 0.28 && p.alive !== false && !run.over && g.phase !== 'choice';
  els.screenGame.classList.toggle('is-low-hp', lowHp);

  // Радар (примерно 20 раз в секунду)
  if (frame % 3 === 0 || frame < 4) {
    try { drawMinimap(g, run); } catch (err) { reportError('minimap', err); }
  }
}

function drawMinimap(g, run) {
  const c = els.minimap;
  if (!c) return;
  const ctx = c.getContext('2d');
  if (!ctx) return;
  const W = c.width;
  const H = c.height;
  ctx.clearRect(0, 0, W, H);
  const pad = 10;
  const sc = Math.min((W - pad * 2) / ARENA.width, (H - pad * 2) / ARENA.height);
  const ox = (W - ARENA.width * sc) / 2;
  const oy = (H - ARENA.height * sc) / 2;
  const tx = (x) => ox + x * sc;
  const ty = (y) => oy + y * sc;

  // Лёгкая сетка
  ctx.save();
  ctx.strokeStyle = 'rgba(236,229,211,.07)';
  ctx.lineWidth = 1;
  for (let x = 300; x < ARENA.width; x += 300) {
    ctx.beginPath(); ctx.moveTo(tx(x), ty(0)); ctx.lineTo(tx(x), ty(ARENA.height)); ctx.stroke();
  }
  for (let y = 300; y < ARENA.height; y += 300) {
    ctx.beginPath(); ctx.moveTo(tx(0), ty(y)); ctx.lineTo(tx(ARENA.width), ty(y)); ctx.stroke();
  }
  // Границы арены
  ctx.strokeStyle = 'rgba(236,229,211,.34)';
  ctx.lineWidth = 1.5;
  ctx.strokeRect(tx(0), ty(0), ARENA.width * sc, ARENA.height * sc);

  // Укрытия
  for (const ob of g.obstacles) {
    if (ob.alive === false) continue;
    if (ob.type === 'barrel') ctx.fillStyle = '#ff7444';
    else if (ob.type === 'bunker') ctx.fillStyle = 'rgba(236,229,211,.62)';
    else if (ob.type === 'container') ctx.fillStyle = 'rgba(236,229,211,.38)';
    else ctx.fillStyle = 'rgba(236,229,211,.24)';
    ctx.fillRect(tx(ob.x - ob.w / 2), ty(ob.y - ob.h / 2), Math.max(1.5, ob.w * sc), Math.max(1.5, ob.h * sc));
  }

  // Дым
  for (const sm of g.smokes) {
    ctx.beginPath();
    ctx.arc(tx(sm.x), ty(sm.y), sm.radius * sc, 0, TAU);
    ctx.fillStyle = 'rgba(236,229,211,.16)';
    ctx.fill();
  }

  // Бонусы
  for (const pk of g.pickups) {
    ctx.beginPath();
    ctx.arc(tx(pk.x), ty(pk.y), 3.2, 0, TAU);
    ctx.fillStyle = pk.type === 'repair' ? '#a9e58d' : '#f4b63f';
    ctx.fill();
  }

  // Предупреждения спавна
  for (const sp of g.pendingSpawns) {
    const px = tx(sp.x);
    const py = ty(sp.y);
    const pulse = 0.55 + 0.45 * Math.sin(performance.now() / 180);
    ctx.strokeStyle = `rgba(255,91,46,${(0.4 + 0.5 * pulse).toFixed(2)})`;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(px, py, sp.boss ? 8 : 5, 0, TAU);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(px - 3, py); ctx.lineTo(px + 3, py);
    ctx.moveTo(px, py - 3); ctx.lineTo(px, py + 3);
    ctx.stroke();
  }

  // Враги
  for (const e of g.enemies) {
    if (e.alive === false) continue;
    const px = tx(e.x);
    const py = ty(e.y);
    if (e.boss) {
      ctx.save();
      ctx.translate(px, py);
      ctx.rotate(e.turretAngle || 0);
      ctx.fillStyle = '#ff5b2e';
      ctx.fillRect(-5, -5, 10, 10);
      ctx.strokeStyle = 'rgba(255,91,46,.45)';
      ctx.lineWidth = 1.2;
      ctx.beginPath(); ctx.arc(0, 0, 9, 0, TAU); ctx.stroke();
      ctx.restore();
    } else {
      ctx.beginPath();
      ctx.arc(px, py, e.type === 'heavy' ? 3.8 : (e.type === 'scout' ? 2.6 : 3.1), 0, TAU);
      ctx.fillStyle = e.hp < e.maxHp * 0.4 ? '#ffb38f' : '#ff6040';
      ctx.fill();
    }
  }

  // Игрок
  const p = g.player;
  ctx.save();
  ctx.translate(tx(p.x), ty(p.y));
  ctx.rotate(p.angle || 0);
  ctx.fillStyle = '#ece5d3';
  ctx.beginPath();
  ctx.moveTo(7, 0);
  ctx.lineTo(-5, -5);
  ctx.lineTo(-2.5, 0);
  ctx.lineTo(-5, 5);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = 'rgba(12,14,11,.9)';
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.rotate((p.turretAngle || 0) - (p.angle || 0));
  ctx.strokeStyle = '#ff5b2e';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(1, 0);
  ctx.lineTo(12, 0);
  ctx.stroke();
  ctx.restore();

  ctx.restore();
}

// -----------------------------------------------------------------------------
// Игровой цикл
// -----------------------------------------------------------------------------
function sanitizeMove(v) {
  if (!v || !Number.isFinite(v.x) || !Number.isFinite(v.y)) return { x: 0, y: 0 };
  let { x, y } = v;
  const len = Math.hypot(x, y);
  if (len > 1) { x /= len; y /= len; }
  return { x, y };
}

function prefersReducedMotion() {
  return !!(reduceMotionQuery && reduceMotionQuery.matches);
}

function loop(now) {
  const rawDt = (now - lastFrame) / 1000;
  lastFrame = now;
  const dt = clamp(Number.isFinite(rawDt) ? rawDt : 0, 0, 0.05);
  const run = state.run;
  if (run && run.game && run.view) {
    try {
      const g = run.game;
      const p = g.player;
      const paused = !!run.paused;
      const tankMode = state.settings.controls !== 'arcade';
      const touch = isTouchUI();
      // Свободная камера: только 3D + танковая схема + мышь (не тач).
      const tank3dDesktop = tankMode && run.mode === '3d' && !touch;
      const playing = !paused && g.phase === 'playing' && !run.over;
      const locked = tank3dDesktop && isPointerLocked();
      input.setLookDragEnabled(tank3dDesktop);
      let aim = null;
      // Камера:
      //  · 3D + танковая схема + мышь — свободный обзор на 360° (state.lookYaw/lookPitch);
      //  · 3D + тач — камера следует за корпусом (башня целится правым стиком);
      //  · аркадная схема — Q/E-орбита на 360° (Render3D.orbit), без принудительного follow.
      if (tank3dDesktop) {
        if (playing) {
          const look = input.consumeLookDelta();
          if (look.x || look.y) {
            state.lookYaw = normYaw(state.lookYaw + look.x * getLookSens());
            state.lookPitch = clamp(state.lookPitch + look.y * LOOK_PITCH_SENS, -1, 1);
          }
          const axis = input.getOrbitAxis();
          if (axis) state.lookYaw = normYaw(state.lookYaw + axis * LOOK_KEY_RATE * dt);
        } else {
          input.consumeLookDelta();
        }
        if (typeof run.view.follow === 'function') run.view.follow(paused ? 0 : dt, state.lookYaw, state.lookPitch);
      } else if (tankMode && run.mode === '3d') {
        input.consumeLookDelta();
        if (typeof run.view.follow === 'function') run.view.follow(paused ? 0 : dt, p.angle || 0, 0);
      } else {
        input.consumeLookDelta();
      }
      if (playing) {
        if (!tankMode) {
          const axis = input.getOrbitAxis();
          if (axis && typeof run.view.orbit === 'function') run.view.orbit(dt, axis);
          // Держим lookYaw в согласии с орбитой для отладки/перехода tank↔arcade.
          if (run.mode === '3d' && typeof run.view.getLookYaw === 'function') {
            state.lookYaw = normYaw(run.view.getLookYaw());
          }
        }
        const move = tankMode ? null : sanitizeMove(run.view.mapMove(input.getMove()));
        const drive = tankMode ? input.getDrive() : null;
        const stick = input.getAimStick();
        const pointer = input.getPointer();
        if (tank3dDesktop && locked) {
          // Прицел — по центру экрана (перекрестие), камера и башня смотрят в одну сторону.
          const hit = run.view.screenToWorld(window.innerWidth / 2, window.innerHeight / 2, g);
          if (hit && Number.isFinite(hit.x) && Number.isFinite(hit.y)) aim = hit;
        } else if (tank3dDesktop && !pointer.known) {
          // Свободная камера без движения мыши: целимся туда, куда смотрит камера.
          aim = { x: p.x + Math.cos(state.lookYaw) * 400, y: p.y + Math.sin(state.lookYaw) * 400 };
        } else if (stick.active) {
          const dir = sanitizeMove(run.view.mapMove({ x: stick.x, y: stick.y }));
          const len = Math.hypot(dir.x, dir.y) || 1;
          aim = { x: p.x + (dir.x / len) * 430, y: p.y + (dir.y / len) * 430 };
        } else if (pointer.known) {
          const hit = run.view.screenToWorld(pointer.x, pointer.y, g);
          if (hit && Number.isFinite(hit.x) && Number.isFinite(hit.y)) aim = hit;
        } else if (state.lastAim && touch) {
          // На тач-устройстве после отпускания правого стика башня держит последний прицел.
          // На клавиатуре без мыши прицел всегда смотрит вперёд по корпусу (см. fallback ниже).
          aim = state.lastAim;
        }
        if (!aim || !Number.isFinite(aim.x) || !Number.isFinite(aim.y)) {
          const baseAng = tank3dDesktop ? state.lookYaw : (p.angle || 0);
          aim = { x: p.x + Math.cos(baseAng) * 400, y: p.y + Math.sin(baseAng) * 400 };
        }
        state.lastAim = aim;
        const controls = {
          ...(tankMode ? { drive } : { move }),
          aim,
          fire: input.isFiring(),
          smoke: input.consumeSmoke()
        };
        g.update(dt, controls);
        if (g.phase === 'playing' && !run.over && !run.paused && audio) {
          const sp = Math.min(1, Math.hypot(p.vx || 0, p.vy || 0) / Math.max(1, p.speed || 1));
          try { audio.setEngine(true, sp); } catch { /* ignore */ }
        }
      }
      if (!aim || !Number.isFinite(aim.x) || !Number.isFinite(aim.y)) {
        if (state.lastAim && Number.isFinite(state.lastAim.x) && Number.isFinite(state.lastAim.y)) aim = state.lastAim;
        else aim = { x: p.x + Math.cos(p.angle || 0) * 400, y: p.y + Math.sin(p.angle || 0) * 400 };
      }
      const visualDt = paused ? 0 : dt;
      run.view.render(g, visualDt, {
        time: now / 1000,
        aim,
        paused,
        reducedMotion: prefersReducedMotion() || !state.settings.shake
      });
      updateHUD(run, visualDt);
    } catch (err) {
      reportError('loop', err);
    }
  }
  requestAnimationFrame(loop);
}

// -----------------------------------------------------------------------------
// Клавиатура
// -----------------------------------------------------------------------------
function activeDialog() {
  // Пауза может открываться поверх окна улучшений — она всегда верхняя.
  if (els.pauseDialog && els.pauseDialog.open) return els.pauseDialog;
  if (els.gameoverDialog && els.gameoverDialog.open) return els.gameoverDialog;
  if (els.upgradeDialog && els.upgradeDialog.open) return els.upgradeDialog;
  if (els.settingsDialog && els.settingsDialog.open) return els.settingsDialog;
  if (els.helpDialog && els.helpDialog.open) return els.helpDialog;
  return null;
}

function isTypingTarget(target) {
  return !!(target && target.closest && target.closest('input, textarea, select, [contenteditable]'));
}

function onGlobalKeyDown(e) {
  if (e.defaultPrevented) return;
  if (isTypingTarget(e.target)) return;
  const open = activeDialog();
  const code = e.code;
  const isEnter = code === 'Enter' || code === 'NumpadEnter';
  const targetIsControl = e.target && e.target.closest && e.target.closest('button, a, input, select, textarea');

  if (open === els.pauseDialog) {
    if (code === 'KeyP' && !e.repeat) {
      e.preventDefault();
      resumeFromPause();
    }
    return;
  }
  if (open === els.upgradeDialog) {
    if (code === 'KeyP' && !e.repeat) {
      e.preventDefault();
      openPause();
      return;
    }
    if (['Digit1', 'Digit2', 'Digit3', 'Numpad1', 'Numpad2', 'Numpad3'].includes(code) && !e.repeat) {
      e.preventDefault();
      const n = Number(code.slice(-1)) - 1;
      const run = state.run;
      if (run && run.upgrade && run.upgrade[n]) chooseUpgrade(run.upgrade[n]);
    }
    return;
  }
  if (open === els.gameoverDialog) {
    if (isEnter && !e.repeat && !targetIsControl) {
      e.preventDefault();
      const run = state.run;
      if (run) restartRun(run);
    }
    return;
  }
  if (open === els.helpDialog || open === els.settingsDialog) {
    return;
  }

  if (state.screen === 'menu') {
    if (isEnter && !e.repeat) {
      const radio = e.target && e.target.closest && e.target.closest('.mode-card, .tank-option, .diff-option');
      if (radio) {
        if (radio.getAttribute('aria-checked') !== 'true') return; // сначала выбор, вторым Enter — старт
        e.preventDefault();
        startFromMenu();
        return;
      }
      if (targetIsControl) return;
      e.preventDefault();
      startFromMenu();
    }
    return;
  }

  if (state.screen === 'game') {
    const run = state.run;
    if (!run || run.over) return;
    if ((code === 'Escape' || code === 'KeyP') && !e.repeat) {
      if (run.game && run.game.phase === 'playing') {
        // Esc, которым браузер только что отпустил захваченную мышь, уже открыл паузу
        // через pointerlockchange — не даём ему повторно переключить диалог.
        if (code === 'Escape' && performance.now() - state.lockLostAt < 350) return;
        e.preventDefault();
        openPause();
      }
    }
  }
}

function startFromMenu() {
  if (state.screen !== 'menu' || anyDialogOpen()) return;
  ensureAudio();
  if (audio) audio.play('ui_start');
  startGame({ mode: state.mode, tank: state.tank, difficulty: state.difficulty });
}

// -----------------------------------------------------------------------------
// События окна
// -----------------------------------------------------------------------------
function onResize() {
  if (resizeRaf) cancelAnimationFrame(resizeRaf);
  resizeRaf = requestAnimationFrame(() => {
    resizeRaf = 0;
    const run = state.run;
    if (run && run.view && typeof run.view.resize === 'function') {
      try { run.view.resize(window.innerWidth, window.innerHeight, window.devicePixelRatio || 1); } catch (err) { reportError('view.resize', err); }
    }
  });
}

function onVisibility() {
  if (document.hidden) {
    const run = state.run;
    if (run && !run.paused && !run.over && run.game && ['playing', 'choice'].includes(run.game.phase)) {
      openPause();
    }
  }
}

// Уход в другое окно без скрытия вкладки: ввод уже сброшен Input'ом,
// но бой тоже стоит поставить на паузу, чтобы не потерять машину «за кадром».
function onWindowBlur() {
  const run = state.run;
  if (!run || run.paused || run.over || !run.game) return;
  if (!['playing', 'choice'].includes(run.game.phase)) return;
  setTimeout(() => {
    if (state.run !== run || run.paused || run.over) return;
    if (document.hasFocus() || anyDialogOpen()) return;
    openPause();
  }, 90);
}

// -----------------------------------------------------------------------------
// Настройки: привязка
// -----------------------------------------------------------------------------
function bindSettingsControls() {
  document.querySelectorAll('[data-setting]').forEach((btn) => {
    btn.addEventListener('click', () => toggleSetting(btn.dataset.setting));
  });
  document.querySelectorAll('[data-quality]').forEach((btn) => {
    btn.addEventListener('click', () => setQuality(btn.dataset.quality));
  });
  els.btnSound.addEventListener('click', () => {
    ensureAudio();
    toggleSetting('sfx');
  });
  els.btnInstall.addEventListener('click', async () => {
    if (!state.pendingInstall) {
      showToast('Установка доступна из меню браузера: «Установить приложение».');
      return;
    }
    try {
      state.pendingInstall.prompt();
      await state.pendingInstall.userChoice;
    } catch { /* ignore */ }
    state.pendingInstall = null;
    els.btnInstall.hidden = true;
  });
  let resetArmed = false;
  els.btnReset.addEventListener('click', () => {
    if (!resetArmed) {
      resetArmed = true;
      els.btnReset.classList.add('is-armed');
      els.btnReset.textContent = 'ТОЧНО СБРОСИТЬ?';
      resetArmTimer = setTimeout(() => {
        resetArmed = false;
        els.btnReset.classList.remove('is-armed');
        els.btnReset.textContent = 'СБРОСИТЬ';
      }, 3800);
      return;
    }
    clearTimeout(resetArmTimer);
    resetArmed = false;
    els.btnReset.classList.remove('is-armed');
    els.btnReset.textContent = 'СБРОСИТЬ';
    state.save = defaultSave();
    state.settings = { ...DEFAULTS.settings };
    state.mode = state.webgl ? DEFAULTS.mode : '2d';
    state.tank = DEFAULTS.tank;
    state.difficulty = DEFAULTS.difficulty;
    try { localStorage.removeItem(SAVE_KEY); } catch { /* ignore */ }
    persist();
    applyAudioSettings();
    renderMenuState();
    syncSettingsUI();
    showToast('Рекорды и настройки сброшены.');
    if (audio) audio.play('ui_toggle');
  });
}

// -----------------------------------------------------------------------------
// PWA
// -----------------------------------------------------------------------------
function setupPWA() {
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    state.pendingInstall = e;
    if (els.btnInstall) els.btnInstall.hidden = false;
  });
  window.addEventListener('appinstalled', () => {
    state.pendingInstall = null;
    if (els.btnInstall) els.btnInstall.hidden = true;
    showToast('БРОНЕФРОНТ установлен. Игра доступна с домашнего экрана.');
  });
  if ('serviceWorker' in navigator && /^https?:$/.test(location.protocol)) {
    const register = () => {
      navigator.serviceWorker.register('./sw.js').catch(() => { /* офлайн-кэш недоступен — не критично */ });
    };
    if (document.readyState === 'complete') register();
    else window.addEventListener('load', register, { once: true });
  }
}

// -----------------------------------------------------------------------------
// Инициализация
// -----------------------------------------------------------------------------
function applyBootState() {
  // Применяем сохранённые предпочтения к состоянию меню.
  state.save = loadSave();
  state.settings = { ...DEFAULTS.settings, ...(state.save.settings || {}) };
  state.webgl = detectWebGL();
  state.mode = state.save.prefs.mode || DEFAULTS.mode;
  state.tank = TANKS[state.save.prefs.tank] ? state.save.prefs.tank : DEFAULTS.tank;
  state.difficulty = DIFFICULTIES[state.save.prefs.difficulty] ? state.save.prefs.difficulty : DEFAULTS.difficulty;
  if (state.mode === '3d' && !state.webgl) {
    state.mode = '2d';
    state.save.prefs.mode = '2d';
  }
  state.touch = detectTouch();
  if (state.touch) document.body.classList.add('is-touch');
}

async function waitForBoot() {
  const started = performance.now();
  const fontReady = (document.fonts && document.fonts.ready) ? document.fonts.ready.catch(() => {}) : Promise.resolve();
  const imgs = Array.from(document.querySelectorAll('.mode-card__art img'));
  const imgReady = Promise.all(imgs.map((img) => (img.decode ? img.decode().catch(() => {}) : Promise.resolve())));
  await Promise.race([
    Promise.all([fontReady, imgReady]),
    new Promise((resolve) => setTimeout(resolve, 1600))
  ]);
  const elapsed = performance.now() - started;
  if (elapsed < 420) await new Promise((resolve) => setTimeout(resolve, 420 - elapsed));
  if (els.boot) {
    els.boot.classList.add('is-done');
    setTimeout(() => { if (els.boot && els.boot.parentElement) els.boot.remove(); }, 750);
  }
  state.booted = true;
  if (!state.webgl) {
    showToast('WebGL недоступен — доступен 2D-режим «Штаб».', 3600);
  }
}

function bindUI() {
  // Меню
  wireRadioGroup(els.modeCards, '.mode-card', (btn) => selectMode(btn.dataset.mode));
  wireRadioGroup(els.tankOptions, '.tank-option', (btn) => selectTank(btn.dataset.tank));
  wireRadioGroup(els.diffOptions, '.diff-option', (btn) => selectDifficulty(btn.dataset.difficulty));
  document.querySelectorAll('.scheme-picker').forEach((group) => {
    wireRadioGroup(group, '.scheme-option', (btn) => setControlScheme(btn.dataset.controls));
  });
  document.querySelectorAll('.sensitivity-picker').forEach((group) => {
    wireRadioGroup(group, '.sensitivity-option', (btn) => setSensitivity(btn.dataset.sensitivity));
  });
  els.btnStart.addEventListener('click', () => startFromMenu());

  // Настройки/диалоги/меню
  setupDialogs();
  bindSettingsControls();

  // Ввод и звук
  input = new Input({
    stickMove: els.stickMove,
    stickAim: els.stickAim,
    knobMove: els.knobMove,
    knobAim: els.knobAim,
    onTouch: () => { document.body.classList.add('is-touch'); }
  });
  audio = new AudioEngine();
  applyAudioSettings();

  // Кнопка дыма: указатель — сразу, клавиатура — через click с detail 0.
  els.btnSmoke.addEventListener('pointerdown', (e) => {
    if (e.button !== undefined && e.button !== 0) return;
    e.preventDefault();
    if (state.run && !state.run.paused && !state.run.over) input.triggerSmoke();
  });
  els.btnSmoke.addEventListener('click', (e) => {
    if (e.detail === 0 && state.run && !state.run.paused && !state.run.over) input.triggerSmoke();
  });

  // Первый жест — запуск аудиоконтекста
  const firstGesture = () => {
    window.removeEventListener('pointerdown', firstGesture, true);
    window.removeEventListener('keydown', firstGesture, true);
    ensureAudio();
  };
  window.addEventListener('pointerdown', firstGesture, { capture: true, passive: true });
  window.addEventListener('keydown', firstGesture, { capture: true });

  // Глобальные события
  window.addEventListener('keydown', onGlobalKeyDown);
  window.addEventListener('resize', onResize, { passive: true });
  window.addEventListener('orientationchange', onResize, { passive: true });
  window.addEventListener('blur', onWindowBlur);
  document.addEventListener('visibilitychange', onVisibility);
  document.addEventListener('pointerlockchange', onPointerLockChange);
  document.addEventListener('pointerlockerror', onPointerLockError);
  els.screenGame.addEventListener('pointerdown', onStagePointerDown, true);

  // Закрытие диалогов по клику на фон уже настроено в setupDialogs.
  // Принудительно снимаем фокус с кнопок HUD после ресайза не нужно.
}

function createDebugApi() {
  window.__BRONEFRONT__ = {
    get game() { return state.run && state.run.game ? state.run.game : null; },
    get view() { return state.run ? state.run.view : null; },
    getState() {
      const run = state.run;
      const g = run && run.game;
      return {
        screen: state.screen,
        mode: state.mode,
        runMode: run ? run.mode : null,
        tank: state.tank,
        difficulty: state.difficulty,
        settings: { ...state.settings },
        controls: state.settings.controls,
        sensitivity: state.settings.sensitivity,
        mouseLocked: document.pointerLockElement === els.screenGame,
        lockFailed: !!state.lockFailed,
        lookYaw: Number.isFinite(state.lookYaw) ? Number(state.lookYaw.toFixed(4)) : null,
        lookPitch: Number.isFinite(state.lookPitch) ? Number(state.lookPitch.toFixed(3)) : null,
        webgl: state.webgl,
        touch: document.body.classList.contains('is-touch'),
        paused: run ? !!run.paused : false,
        over: run ? !!run.over : false,
        phase: g ? g.phase : null,
        wave: g ? g.wave : null,
        score: g ? g.stats.score : null,
        hp: g ? g.player.hp : null,
        maxHp: g ? g.player.maxHp : null,
        enemies: g ? g.enemies.length : 0,
        pendingSpawns: g ? g.pendingSpawns.length : 0,
        upgradeChoices: g && g.upgradeChoices ? g.upgradeChoices.slice() : [],
        dialog: (activeDialog() || {}).id || null,
        booted: state.booted,
        errors: (window.__BRONEFRONT_ERRORS__ || []).length
      };
    },
    start(opts = {}) {
      startGame({
        mode: opts.mode || state.mode,
        tank: opts.tank || state.tank,
        difficulty: opts.difficulty || state.difficulty
      });
    },
    quit() { exitToMenu(); },
    setPaused(value) {
      if (value) openPause();
      else resumeFromPause();
    },
    switchMode() { return switchProjectionInRun(); },
    selectMode(mode) { return selectMode(mode); },
    selectTank(tank) { return selectTank(tank); },
    selectDifficulty(diff) { return selectDifficulty(diff); },
    chooseUpgrade(id) { return chooseUpgrade(id); },
    restart() { const run = state.run; if (run) restartRun(run); },
    setSetting(key, value) {
      if (!(key in state.settings)) return false;
      if (key === 'quality') { setQuality(value); return true; }
      if (key === 'controls') { setControlScheme(value); return state.settings.controls === value; }
      if (key === 'sensitivity') { setSensitivity(value); return state.settings.sensitivity === value; }
      if (typeof value === 'boolean') {
        if (state.settings[key] !== value) toggleSetting(key);
        return state.settings[key] === value;
      }
      return false;
    },
    setQuality(quality) { setQuality(quality); },
    setControls(scheme) { setControlScheme(scheme); return state.settings.controls; },
    setSensitivity(value) { setSensitivity(value); return state.settings.sensitivity; },
    // Вспомогательный хук для автотестов/отладки: сдвинуть свободную камеру как мышью.
    lookBy(dx = 0, dy = 0) {
      if (!state.run) return false;
      state.lookYaw = normYaw(state.lookYaw + (Number(dx) || 0) * getLookSens());
      state.lookPitch = clamp(state.lookPitch + (Number(dy) || 0) * LOOK_PITCH_SENS, -1, 1);
      return true;
    },
    requestMouseLook() { return retryMouseLook(); },
    openUpgradeDialog() { const run = state.run; if (run && run.game) { const g = run.game; openUpgrade({ wave: g.wave, choices: g.upgradeChoices.length ? g.upgradeChoices : ['damage', 'reload', 'hull'] }, run); } },
    toast(message) { showToast(message); }
  };
}

async function init() {
  cacheElements();
  applyBootState();
  createDebugApi();
  bindUI();
  renderMenuState();
  setupPWA();
  requestAnimationFrame((now) => { lastFrame = now; loop(now); });
  await waitForBoot();
}

init().catch((err) => {
  reportError('init', err);
  if (els.boot) els.boot.classList.add('is-done');
});
