/* Aetheria: Пробуждение Зари — процедурный аудиодвижок.
 *
 * Всё звучание (музыка и SFX) синтезируется на лету через Web Audio API:
 * никаких внешних файлов, библиотек и DOM-узлов, кроме AudioContext.
 *
 * Музыка адаптивная, в ре-дорийском/ре-минорном ладу:
 *   title   — медленные тёплые пэды, разреженное арпеджио и мягкие колокольчики;
 *   explore — тот же материал, но с лёгким пульсом (бас + шейкер + арпеджио 8-ми);
 *   combat  — 112 BPM, Dm–Bb–F–C, качающий бас, бочка/снейр/хэты, стабы;
 *   boss    — 138 BPM, Dm–Bb–Gm–A (гармонический минор с C#), томы, низкий «брасс»,
 *             16-е арпеджио, удары-импакты.
 * Смена режима: слои плавно перетекают по gain-рампе (1.6 с), а темп/гармония/
 * паттерны переключаются на ближайшей доле (чтобы не рвать фразу).
 *
 * Подключение:
 *   import { AudioEngine } from './audio.js';
 *   const audio = new AudioEngine();
 *   button.addEventListener('click', async () => { await audio.unlock(); audio.setMode('explore'); });
 *   audio.setVolumes({ music: 0.55, sfx: 0.7 });  // 0..1, как в UI-слайдерах
 *   audio.setMode('combat'); audio.play('shoot', { element: 'fire' });
 *   audio.setPaused(true);        // пауза: музыка приглушается (duck), SFX остаются
 *   audio.setPaused(false);
 *   document.addEventListener('visibilitychange', () => {
 *     if (document.hidden) audio.suspend(); else audio.resume();   // полная остановка
 *   });
 *
 * Конструктор не создаёт AudioContext и не запускает таймеры — всё происходит в
 * unlock(), поэтому ошибок autoplay до жеста пользователя не возникает.
 */

/* ------------------------------------------------------------------ */
/*  Константы и утилиты                                                */
/* ------------------------------------------------------------------ */

const MASTER_GAIN = 0.5;          // общая громкость (умеренная)
const PAUSE_DUCK = 0.22;          // приглушение музыки на паузе (множитель)
const LOOKAHEAD_VISIBLE = 0.5;    // сек: запас планирования в активной вкладке
const LOOKAHEAD_HIDDEN = 1.4;     // сек: запас при троттлинге таймеров (фоновая вкладка)
const TICK_MS = 100;              // период планировщика
const MAX_STEPS_PER_TICK = 48;    // защита от лавины при возобновлении
const NOISE_SECONDS = 2.5;
const REVERB_SECONDS = 2.4;

const LAYER_NAMES = ['pad', 'arp', 'bell', 'bass', 'perc', 'lead'];

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const clamp01 = (v) => clamp(v, 0, 1);
const mtof = (midi) => 440 * Math.pow(2, (midi - 69) / 12);
const panFor = (pan) => clamp(pan, -1, 1);

/* Элементы стихий: принимаем английские и русские варианты, а также короткие. */
function normalizeElement(e) {
  const s = String(e == null ? '' : e).toLowerCase().trim();
  if (s === 'fire' || s === 'flame' || s === 'pyro' || s === 'огонь' || s === 'f') return 'fire';
  if (s === 'frost' || s === 'ice' || s === 'cold' || s === 'лёд' || s === 'лед' || s === 'i') return 'frost';
  if (s === 'storm' || s === 'lightning' || s === 'thunder' || s === 'electric' || s === 'молния' || s === 's') return 'storm';
  if (s === 'wind' || s === 'air' || s === 'gale' || s === 'ветер' || s === 'w') return 'wind';
  return '';
}

/* ------------------------------------------------------------------ */
/*  Гармония: D Dorian для title/explore, D minor для combat,          */
/*  D harmonic minor для boss. Все SFX-мелодии тоже в D, чтобы не      */
/*  конфликтовать с музыкой.                                           */
/* ------------------------------------------------------------------ */

/* D Dorian: Dm7 – G6/9 – Cmaj7 – Am7 */
const DORIAN_CHORDS = [
  { name: 'Dm7', bass: 38, fifth: 45, pad: [50, 57, 60, 65, 69], arp: [62, 65, 69, 72, 74, 77, 81, 84], bell: [74, 77, 81, 86, 89], lead: [62, 65, 69, 74] },
  { name: 'G6', bass: 43, fifth: 50, pad: [47, 50, 55, 59, 64], arp: [59, 62, 67, 71, 74, 76, 79, 83], bell: [79, 83, 86, 88, 91], lead: [59, 62, 67, 71] },
  { name: 'Cmaj7', bass: 36, fifth: 43, pad: [48, 55, 59, 64, 67], arp: [60, 64, 67, 71, 72, 76, 79, 83], bell: [76, 79, 84, 88, 91], lead: [60, 64, 67, 72] },
  { name: 'Am7', bass: 33, fifth: 40, pad: [45, 52, 55, 60, 64], arp: [57, 60, 64, 67, 69, 72, 76, 79], bell: [76, 79, 81, 84, 88], lead: [57, 60, 64, 69] }
];

/* D natural minor: Dm – Bb – F – C */
const COMBAT_CHORDS = [
  { name: 'Dm', bass: 38, fifth: 45, pad: [50, 57, 62, 65, 69], arp: [62, 65, 69, 74, 77, 81, 86, 89], bell: [74, 77, 81, 86, 89], lead: [62, 65, 69, 74] },
  { name: 'Bb', bass: 34, fifth: 41, pad: [46, 53, 58, 62, 65], arp: [58, 62, 65, 70, 74, 77, 82, 86], bell: [74, 77, 82, 86, 89], lead: [58, 62, 65, 70] },
  { name: 'F', bass: 41, fifth: 48, pad: [45, 53, 57, 60, 65], arp: [57, 60, 65, 69, 72, 77, 81, 84], bell: [72, 77, 81, 84, 89], lead: [57, 60, 65, 69] },
  { name: 'C', bass: 36, fifth: 43, pad: [48, 55, 60, 64, 67], arp: [60, 64, 67, 72, 76, 79, 84, 88], bell: [72, 76, 79, 84, 88], lead: [60, 64, 67, 72] }
];

/* D harmonic minor: Dm – Bb – Gm – A (C# — ведущий тон, «напряжение» босса) */
const BOSS_CHORDS = [
  { name: 'Dm', bass: 38, fifth: 45, pad: [50, 57, 62, 65, 69], arp: [62, 65, 69, 74, 77, 81, 86, 89], bell: [74, 77, 81, 86, 89], lead: [62, 65, 69, 74] },
  { name: 'Bb', bass: 34, fifth: 41, pad: [46, 53, 58, 62, 65], arp: [58, 62, 65, 70, 74, 77, 82, 86], bell: [74, 77, 82, 86, 89], lead: [58, 62, 65, 70] },
  { name: 'Gm', bass: 43, fifth: 50, pad: [43, 50, 55, 58, 62], arp: [55, 58, 62, 67, 70, 74, 79, 82], bell: [74, 79, 82, 86, 91], lead: [55, 58, 62, 67] },
  { name: 'A', bass: 33, fifth: 40, pad: [45, 52, 57, 61, 64], arp: [57, 61, 64, 69, 73, 76, 81, 85], bell: [76, 81, 85, 88, 93], lead: [57, 61, 64, 69] }
];

/* Паттерны: 16 шагов на такт (16-е доли).
 * arpPattern: индекс в chord.arp или -1 (пауза).
 * bellPatterns: 4 такта, элементы [шаг, индекс в chord.bell, громкость].
 * bassPatterns: варианты по тактам, элементы [шаг, 'root'|'fifth'|'oct', громкость, длина в шагах].
 * leadPatterns: 2 такта, элементы [шаг, индекс в chord.lead, громкость, длина в шагах].
 */
const MODE_CONFIG = {
  title: {
    id: 'title',
    bpm: 64,
    chordBars: 1,
    chords: DORIAN_CHORDS,
    layers: { pad: 0.92, arp: 0.36, bell: 0.95, bass: 0.28, perc: 0, lead: 0 },
    arpPattern: [0, -1, 2, -1, 4, -1, 3, -1, 5, -1, 4, -1, 2, -1, 1, -1],
    arpOctave: 0,
    bellPatterns: [
      [[2, 0, 0.9], [6, 2, 0.8], [11, 1, 0.75], [14, 3, 0.85]],
      [[0, 1, 0.8], [5, 3, 0.8], [9, 2, 0.75], [13, 0, 0.85]],
      [[2, 2, 0.9], [7, 0, 0.8], [11, 3, 0.8], [14, 1, 0.85]],
      [[0, 3, 0.85], [4, 1, 0.75], [8, 2, 0.8], [12, 4, 0.9], [15, 0, 0.7]]
    ],
    bassPatterns: [
      [[0, 'root', 0.9, 10], [10, 'fifth', 0.5, 4]]
    ],
    bassFlavor: 'soft',
    pad: { attack: 1.35, release: 2.0, cutoff: [420, 1050, 650] }
  },
  explore: {
    id: 'explore',
    bpm: 78,
    chordBars: 1,
    chords: DORIAN_CHORDS,
    layers: { pad: 0.85, arp: 0.7, bell: 0.62, bass: 0.5, perc: 0.3, lead: 0 },
    arpPattern: [0, -1, 2, 3, -1, 4, -1, 2, 1, -1, 3, 4, -1, 2, 5, -1],
    arpOctave: 0,
    bellPatterns: [
      [[2, 0, 0.85], [11, 2, 0.7]],
      [[0, 1, 0.8], [9, 3, 0.75]],
      [[2, 2, 0.85], [11, 0, 0.7]],
      [[0, 3, 0.8], [8, 1, 0.75], [14, 2, 0.7]]
    ],
    bassPatterns: [
      [[0, 'root', 0.95, 6], [6, 'root', 0.6, 2], [8, 'fifth', 0.72, 4], [12, 'root', 0.6, 2], [14, 'root', 0.52, 2]]
    ],
    bassFlavor: 'soft',
    pad: { attack: 0.85, release: 1.6, cutoff: [480, 1300, 750] }
  },
  combat: {
    id: 'combat',
    bpm: 112,
    chordBars: 1,
    chords: COMBAT_CHORDS,
    layers: { pad: 0.38, arp: 0.68, bell: 0.22, bass: 0.95, perc: 0.95, lead: 0.35 },
    arpPattern: [0, 2, 4, 2, 1, 3, 5, 3, 0, 2, 4, 2, 1, 3, 5, 4],
    arpOctave: 0,
    bellPatterns: [
      [[6, 2, 0.8], [14, 4, 0.7]],
      [[2, 1, 0.75], [10, 3, 0.8]],
      [[6, 0, 0.8], [14, 2, 0.7]],
      [[2, 3, 0.75], [10, 4, 0.8]]
    ],
    bassPatterns: [
      [[0, 'root', 1, 1.8], [2, 'root', 0.68, 1.6], [4, 'root', 0.9, 1.8], [6, 'root', 0.68, 1.6], [8, 'root', 1, 1.8], [10, 'root', 0.68, 1.6], [12, 'fifth', 0.9, 1.8], [14, 'oct', 0.8, 1.6]],
      [[0, 'root', 1, 1.8], [3, 'root', 0.68, 1.4], [4, 'root', 0.9, 1.8], [6, 'fifth', 0.72, 1.6], [8, 'root', 1, 1.8], [11, 'root', 0.68, 1.4], [12, 'fifth', 0.9, 1.8], [14, 'oct', 0.8, 1.6]]
    ],
    bassFlavor: 'growl',
    leadPatterns: [
      [[0, 2, 0.9, 2], [6, 1, 0.7, 1], [8, 2, 0.85, 2], [14, 3, 0.76, 1]],
      [[0, 1, 0.9, 2], [4, 2, 0.7, 1], [8, 0, 0.85, 2], [12, 3, 0.8, 1], [14, 2, 0.72, 1]]
    ],
    pad: { attack: 0.35, release: 0.95, cutoff: [620, 1700, 850] }
  },
  boss: {
    id: 'boss',
    bpm: 138,
    chordBars: 1,
    chords: BOSS_CHORDS,
    layers: { pad: 0.55, arp: 0.78, bell: 0.12, bass: 1, perc: 1, lead: 0.65 },
    arpPattern: [0, 4, 2, 6, 0, 4, 2, 5, 0, 4, 2, 6, 1, 5, 3, 7],
    arpOctave: 0,
    bellPatterns: [
      [[0, 3, 0.8], [8, 0, 0.75]],
      [[4, 2, 0.8], [12, 4, 0.7]],
      [[0, 1, 0.75], [8, 3, 0.8]],
      [[4, 4, 0.7], [12, 2, 0.8]]
    ],
    bassPatterns: [
      [[0, 'root', 1, 1.6], [1, 'root', 0.52, 0.9], [2, 'root', 0.8, 1.6], [4, 'root', 0.95, 1.6], [6, 'root', 0.74, 1.6], [7, 'fifth', 0.58, 0.9], [8, 'root', 1, 1.6], [10, 'root', 0.8, 1.6], [11, 'root', 0.52, 0.9], [12, 'root', 0.95, 1.6], [14, 'root', 0.84, 1.6], [15, 'oct', 0.62, 1.2]],
      [[0, 'root', 1, 1.6], [2, 'root', 0.8, 1.6], [3, 'root', 0.52, 0.9], [4, 'root', 0.95, 1.6], [6, 'fifth', 0.78, 1.6], [8, 'root', 1, 1.6], [9, 'root', 0.52, 0.9], [10, 'root', 0.8, 1.6], [12, 'root', 0.95, 1.6], [13, 'root', 0.52, 0.9], [14, 'fifth', 0.82, 1.6], [15, 'oct', 0.7, 1.2]]
    ],
    bassFlavor: 'growl',
    leadPatterns: [
      [[0, 0, 0.95, 3], [6, 0, 0.7, 2], [8, 1, 0.9, 3], [14, 1, 0.75, 2]],
      [[0, 1, 0.9, 2], [2, 1, 0.64, 2], [4, 2, 0.85, 2], [8, 0, 0.95, 3], [12, 2, 0.8, 2], [14, 1, 0.75, 2]]
    ],
    pad: { attack: 0.4, release: 1.05, cutoff: [460, 1350, 560] }
  }
};

/* SFX: минимальный интервал между одинаковыми звуками (мс) — защита от
 * «пулемёта» при спаме и от перегрузки шины эффектов. */
const SFX_COOLDOWN = {
  shoot: 45,
  hit: 28,
  crit: 40,
  reaction: 55,
  explosion: 90,
  dash: 70,
  pickup: 35,
  coin: 35,
  levelup: 220,
  heal: 160,
  ui: 30,
  shrine: 300,
  bossRoar: 500,
  playerHurt: 80,
  victory: 450
};

const SFX_ALIASES = {
  boss_roar: 'bossRoar',
  player_hurt: 'playerHurt',
  level_up: 'levelup',
  roar: 'bossRoar',
  hurt: 'playerHurt'
};

/* ------------------------------------------------------------------ */
/*  AudioEngine                                                        */
/* ------------------------------------------------------------------ */

export class AudioEngine {
  constructor() {
    /* Никаких AudioContext/таймеров/нод до unlock(). */
    this.ctx = null;
    this.masterGain = null;
    this.compressor = null;
    this.safety = null;
    this.outputNode = null;
    this.musicBus = null;
    this.sfxBus = null;
    this.musicDuck = null;
    this.musicReverbSend = null;
    this.sfxReverbSend = null;
    this.reverb = null;
    this.reverbInput = null;
    this.reverbTone = null;
    this.reverbReturn = null;
    this.layerGains = {};
    this.noiseBuffer = null;

    this._mode = 'title';          // желаемый режим (можно задать до unlock)
    this._activeMode = null;       // режим, который сейчас реально звучит
    this._pendingMode = null;      // режим, ожидающий ближайшей доли
    this._cfg = null;
    this._pos = 0;                 // шаг внутри текущей фразы
    this._nextStepTime = 0;
    this._timer = null;
    this._tickBound = () => this._tick();
    this._lastTickAt = 0;
    this._lookahead = LOOKAHEAD_VISIBLE;

    this._musicVol = 0.8;
    this._sfxVol = 0.85;
    this._paused = false;
    this._suspended = false;
    this._destroyed = false;
    this._suspendToken = 0;
    this._unlockPromise = null;

    this._voiceCount = 0;
    this._tracked = { pad: [], bell: [] };
    this._sfxDestOverride = null;
    this._lastSfx = Object.create(null);
  }

  /* ================================================================ */
  /*  Публичный API                                                    */
  /* ================================================================ */

  /**
   * Создаёт AudioContext (если ещё не создан), мастер-шину, реверб и запускает
   * планировщик музыки. Безопасно вызывать многократно и из любого места.
   * @returns {Promise<boolean>} true, если контекст работает.
   */
  unlock() {
    if (this._unlockPromise) return this._unlockPromise;
    this._suspended = false;
    this._suspendToken = (this._suspendToken || 0) + 1;
    const p = this._doUnlock().then(
      (ok) => {
        if (!ok && this._unlockPromise === p) this._unlockPromise = null;
        return ok;
      },
      () => {
        if (this._unlockPromise === p) this._unlockPromise = null;
        return false;
      }
    );
    this._unlockPromise = p;
    return p;
  }

  async _doUnlock() {
    this._destroyed = false;
    const AC = typeof globalThis !== 'undefined'
      ? (globalThis.AudioContext || globalThis.webkitAudioContext)
      : null;
    if (!AC) return false;

    let ctx = this.ctx;
    if (!ctx || ctx.state === 'closed') {
      try {
        ctx = new AC({ latencyHint: 'interactive' });
      } catch (e) {
        try { ctx = new AC(); } catch (e2) { return false; }
      }
      this.ctx = ctx;
      try {
        this._buildGraph(ctx);
      } catch (e) {
        try { ctx.close(); } catch (e2) { /* ignore */ }
        this.ctx = null;
        return false;
      }
      this._lastTickAt = 0;
      this._nextStepTime = 0;
      this._pos = 0;
      this._activeMode = this._mode;
      this._pendingMode = null;
      this._cfg = MODE_CONFIG[this._mode] || MODE_CONFIG.title;
      this._lookahead = LOOKAHEAD_VISIBLE;
      this._rampLayers(this._mode, 2.0);
      ctx.onstatechange = () => {
        if (this._destroyed || this.ctx !== ctx) return;
        if (ctx.state === 'running') {
          if (!this._suspended) {
            this._fadeMaster(MASTER_GAIN, 0.2);
            this._startScheduler();
          }
        } else {
          this._stopScheduler();
        }
      };
    }

    if (ctx.state !== 'running') {
      /* resume() может «зависнуть» до жеста пользователя — не ждём вечно. */
      try {
        await Promise.race([
          Promise.resolve(ctx.resume()).catch(() => {}),
          new Promise((resolve) => setTimeout(resolve, 300))
        ]);
      } catch (e) { /* ignore */ }
    }
    if (this.ctx !== ctx) return false;
    if (ctx.state === 'running') {
      if (!this._timer) {
        this._fadeMaster(MASTER_GAIN, 0.22);
        this._startScheduler();
      }
      return true;
    }
    return false;
  }

  /**
   * Полная остановка звука (например, при скрытии вкладки или в меню):
   * планировщик останавливается, мастер плавно уходит в 0, контекст усыпляется.
   * @returns {Promise<void>}
   */
  suspend() {
    this._suspended = true;
    this._stopScheduler();
    const ctx = this.ctx;
    if (!ctx || ctx.state === 'closed' || ctx.state === 'suspended') return Promise.resolve();
    const token = (this._suspendToken = (this._suspendToken || 0) + 1);
    try { this._fadeMaster(0.0001, 0.07); } catch (e) { /* ignore */ }
    return new Promise((resolve) => {
      setTimeout(() => {
        if (this._suspendToken !== token || !this._suspended || this.ctx !== ctx) {
          resolve();
          return;
        }
        let p;
        try { p = ctx.suspend(); } catch (e) { resolve(); return; }
        Promise.resolve(p).catch(() => {}).then(() => resolve());
      }, 95);
    });
  }

  /**
   * Возврат после suspend(): возобновляет контекст, плавно поднимает мастер и
   * продолжает музыку с того места, где она остановилась.
   * @returns {Promise<void>}
   */
  resume() {
    this._suspended = false;
    this._suspendToken = (this._suspendToken || 0) + 1;
    const ctx = this.ctx;
    if (!ctx || ctx.state === 'closed') return Promise.resolve();
    let p;
    try { p = ctx.resume(); } catch (e) { p = null; }
    return Promise.race([
      Promise.resolve(p).catch(() => {}),
      new Promise((resolve) => setTimeout(resolve, 400))
    ]).then(() => {
      if (this.ctx !== ctx || this._suspended) return;
      if (ctx.state === 'running') {
        this._fadeMaster(MASTER_GAIN, 0.22);
        this._startScheduler();
      }
    });
  }

  /**
   * «Мягкая» пауза: музыка приглушается до ~22 % (duck), планировщик и SFX
   * продолжают работать, поэтому клики UI в меню паузы слышны. Полная тишина
   * и остановка — через suspend()/resume().
   * @param {boolean} paused
   */
  setPaused(paused) {
    this._paused = !!paused;
    if (!this.ctx || !this.musicDuck) return;
    this._rampParam(this.musicDuck.gain, this._paused ? PAUSE_DUCK : 1, this._paused ? 0.22 : 0.4);
  }

  /**
   * Громкости шин, 0..1. Можно вызывать до unlock() — значения запомнятся.
   * @param {{music?: number, sfx?: number}} volumes
   */
  setVolumes(volumes) {
    if (!volumes || typeof volumes !== 'object') return;
    const m = Number(volumes.music);
    const s = Number(volumes.sfx);
    if (Number.isFinite(m)) this._musicVol = clamp01(m);
    if (Number.isFinite(s)) this._sfxVol = clamp01(s);
    if (!this.ctx) return;
    if (this.musicBus) this._rampParam(this.musicBus.gain, this._musicVol, 0.12);
    if (this.sfxBus) this._rampParam(this.sfxBus.gain, this._sfxVol, 0.08);
  }

  /**
   * Режим музыки: 'title' | 'explore' | 'combat' | 'boss'.
   * Слои плавно перетекают сразу; темп, гармония и паттерны переключаются на
   * ближайшей доле (не более ~1.3 с в активной вкладке). Можно вызывать до unlock().
   * @param {string} mode
   */
  setMode(mode) {
    if (!MODE_CONFIG[mode]) return;
    if (this._mode === mode && !this._pendingMode) return;
    this._mode = mode;
    if (!this.ctx) return;
    if (mode === this._activeMode) {
      /* Вернулись к текущему режиму, пока другой был в очереди — отменяем переход. */
      this._pendingMode = null;
      this._rampLayers(mode, 1.2);
      return;
    }
    this._pendingMode = mode;
    this._rampLayers(mode, 1.6);
    /* Длинные пэды/колокольчики старого режима будут быстро погашены ровно в
     * момент переключения (см. _applyMode), чтобы не наслаивались на новую
     * гармонию. Короткие слои (арпеджио, бас, перкуссия) затухнут сами. */
  }

  /**
   * Одноразовый SFX. Если контекста ещё нет (unlock не вызывался) — молча выходит.
   * @param {string} name  'shoot'|'hit'|'crit'|'reaction'|'explosion'|'dash'|'pickup'|
   *                       'coin'|'levelup'|'heal'|'ui'|'shrine'|'bossRoar'|'playerHurt'|'victory'
   * @param {{element?: string, vol?: number}} [opts] element: fire/frost/storm/wind
   *        (для shoot и reaction); vol — необязательный множитель громкости 0..2.
   */
  play(name, opts) {
    const ctx = this.ctx;
    if (!ctx || this._destroyed || ctx.state === 'closed' || this._suspended) return;
    const raw = String(name == null ? '' : name);
    const key = SFX_ALIASES[raw] || raw;
    if (!(key in SFX_COOLDOWN)) return;
    if (ctx.state === 'suspended') {
      /* Контекст уснул не по нашей воле (autoplay/прерывание) — пробуем разбудить. */
      try {
        const p = ctx.resume();
        if (p && typeof p.catch === 'function') p.catch(() => {});
      } catch (e) { /* ignore */ }
    }
    const stamp = Date.now();
    if (stamp - (this._lastSfx[key] || 0) < SFX_COOLDOWN[key]) return;
    this._lastSfx[key] = stamp;

    const o = opts && typeof opts === 'object' ? opts : {};
    let override = null;
    const vol = Number(o.vol);
    if (Number.isFinite(vol) && vol >= 0 && Math.abs(vol - 1) > 0.001) {
      try {
        override = ctx.createGain();
        override.gain.value = clamp(vol, 0, 2);
        override.connect(this.sfxBus);
        this._sfxDestOverride = override;
      } catch (e) {
        override = null;
        this._sfxDestOverride = null;
      }
    }
    try {
      switch (key) {
        case 'shoot': this._sfxShoot(o); break;
        case 'hit': this._sfxHit(); break;
        case 'crit': this._sfxCrit(); break;
        case 'reaction': this._sfxReaction(o); break;
        case 'explosion': this._sfxExplosion(); break;
        case 'dash': this._sfxDash(); break;
        case 'pickup': this._sfxPickup(); break;
        case 'coin': this._sfxCoin(); break;
        case 'levelup': this._sfxLevelup(); break;
        case 'heal': this._sfxHeal(); break;
        case 'ui': this._sfxUi(); break;
        case 'shrine': this._sfxShrine(); break;
        case 'bossRoar': this._sfxBossRoar(); break;
        case 'playerHurt': this._sfxPlayerHurt(); break;
        case 'victory': this._sfxVictory(); break;
        default: break;
      }
    } catch (e) {
      /* Звук никогда не должен ломать игру. */
    } finally {
      this._sfxDestOverride = null;
      if (override) {
        const node = override;
        const timer = setTimeout(() => { try { node.disconnect(); } catch (e) { /* ignore */ } }, 4000);
        if (timer && typeof timer.unref === 'function') timer.unref();
      }
    }
  }

  /**
   * Диагностика состояния (для отладки/тестов; не является стабильным API).
   */
  getState() {
    const ctx = this.ctx;
    return {
      unlocked: !!ctx,
      ready: !!ctx && ctx.state === 'running',
      contextState: ctx ? ctx.state : 'none',
      mode: this._mode,
      activeMode: this._activeMode,
      pendingMode: this._pendingMode,
      paused: this._paused,
      suspended: this._suspended,
      volumes: { music: this._musicVol, sfx: this._sfxVol },
      scheduler: !!this._timer,
      lookahead: this._lookahead,
      voices: this._voiceCount,
      sampleRate: ctx ? ctx.sampleRate : 0,
      time: ctx ? ctx.currentTime : 0
    };
  }

  /**
   * Полное закрытие движка (например, при выгрузке страницы). После destroy()
   * можно снова вызвать unlock() — движок пересоздастся.
   */
  destroy() {
    this._stopScheduler();
    this._suspendToken = (this._suspendToken || 0) + 1;
    this._unlockPromise = null;
    this._suspended = false;
    this._destroyed = true;
    this._tracked = { pad: [], bell: [] };
    this._sfxDestOverride = null;
    this._voiceCount = 0;
    const ctx = this.ctx;
    this.ctx = null;
    this._cfg = null;
    this._activeMode = null;
    this._pendingMode = null;
    this._nextStepTime = 0;
    this._pos = 0;
    this.masterGain = null;
    this.compressor = null;
    this.safety = null;
    this.outputNode = null;
    this.musicBus = null;
    this.sfxBus = null;
    this.musicDuck = null;
    this.musicReverbSend = null;
    this.sfxReverbSend = null;
    this.reverb = null;
    this.reverbInput = null;
    this.reverbTone = null;
    this.reverbReturn = null;
    this.layerGains = {};
    this.noiseBuffer = null;
    if (ctx) {
      try { ctx.onstatechange = null; } catch (e) { /* ignore */ }
      try {
        const p = ctx.close();
        if (p && typeof p.catch === 'function') p.catch(() => {});
      } catch (e) { /* ignore */ }
    }
  }

  /* ================================================================ */
  /*  Граф                                                             */
  /* ================================================================ */

  _buildGraph(ctx) {
    /* --- мастер: gain 0.5 → компрессор-лимитер → мягкий safety-клиппер --- */
    this.masterGain = ctx.createGain();
    this.masterGain.gain.value = 0.0001; // поднимем плавно, когда контекст запустится

    this.compressor = ctx.createDynamicsCompressor();
    this.compressor.threshold.value = -10;  // dB
    this.compressor.knee.value = 12;
    this.compressor.ratio.value = 4;
    this.compressor.attack.value = 0.005;
    this.compressor.release.value = 0.22;

    this.safety = ctx.createWaveShaper();
    this.safety.curve = makeSafetyCurve();
    this.safety.oversample = '2x';

    this.masterGain.connect(this.compressor);
    this.compressor.connect(this.safety);
    this.safety.connect(ctx.destination);
    this.outputNode = this.safety;

    /* --- реверб: процедурный импульс (тёмный, тёплый) --- */
    this.reverbInput = ctx.createBiquadFilter();
    this.reverbInput.type = 'highpass';
    this.reverbInput.frequency.value = 210; // не пускаем низ в реверб
    this.reverbInput.Q.value = 0.5;

    this.reverbTone = ctx.createBiquadFilter();
    this.reverbTone.type = 'lowpass';
    this.reverbTone.frequency.value = 5200;
    this.reverbTone.Q.value = 0.4;

    this.reverb = ctx.createConvolver();
    this.reverb.buffer = makeImpulse(ctx, REVERB_SECONDS);

    this.reverbReturn = ctx.createGain();
    this.reverbReturn.gain.value = 0.62;

    this.reverbInput.connect(this.reverbTone);
    this.reverbTone.connect(this.reverb);
    this.reverb.connect(this.reverbReturn);
    this.reverbReturn.connect(this.masterGain);

    /* --- музыка: слои → musicDuck (пауза) → musicBus → мастер + реверб --- */
    this.musicDuck = ctx.createGain();
    this.musicDuck.gain.value = this._paused ? PAUSE_DUCK : 1;

    for (const name of LAYER_NAMES) {
      const g = ctx.createGain();
      g.gain.value = 0; // старт с тишины, затем плавный fade-in
      g.connect(this.musicDuck);
      this.layerGains[name] = g;
    }

    this.musicBus = ctx.createGain();
    this.musicBus.gain.value = this._musicVol;
    this.musicDuck.connect(this.musicBus);
    this.musicBus.connect(this.masterGain);

    this.musicReverbSend = ctx.createGain();
    this.musicReverbSend.gain.value = 0.36;
    this.musicDuck.connect(this.musicReverbSend); // duck влияет и на хвост
    this.musicReverbSend.connect(this.reverbInput);

    /* --- SFX: голоса → sfxBus → мастер + лёгкий реверб --- */
    this.sfxBus = ctx.createGain();
    this.sfxBus.gain.value = this._sfxVol;
    this.sfxBus.connect(this.masterGain);

    this.sfxReverbSend = ctx.createGain();
    this.sfxReverbSend.gain.value = 0.16;
    this.sfxBus.connect(this.sfxReverbSend);
    this.sfxReverbSend.connect(this.reverbInput);

    /* --- шум для перкуссии и «воздуха» SFX --- */
    const nLen = Math.max(1, Math.floor(ctx.sampleRate * NOISE_SECONDS));
    const noise = ctx.createBuffer(1, nLen, ctx.sampleRate);
    const nd = noise.getChannelData(0);
    for (let i = 0; i < nLen; i++) nd[i] = Math.random() * 2 - 1;
    this.noiseBuffer = noise;
  }

  _rampParam(param, target, time) {
    const ctx = this.ctx;
    if (!ctx || !param) return;
    const now = ctx.currentTime;
    const dur = Math.max(0.01, time);
    try {
      if (typeof param.cancelAndHoldAtTime === 'function') {
        param.cancelAndHoldAtTime(now);
        param.linearRampToValueAtTime(target, now + dur);
      } else {
        const cur = Math.max(0, param.value);
        param.cancelScheduledValues(now);
        param.setValueAtTime(cur, now);
        param.linearRampToValueAtTime(target, now + dur);
      }
    } catch (e) { /* ignore */ }
  }

  _fadeMaster(target, time) {
    if (this.masterGain) this._rampParam(this.masterGain.gain, target, time);
  }

  _rampLayers(mode, seconds) {
    const cfg = MODE_CONFIG[mode];
    if (!cfg || !this.ctx) return;
    for (const name of LAYER_NAMES) {
      const node = this.layerGains[name];
      if (!node) continue;
      this._rampParam(node.gain, cfg.layers[name] || 0, seconds);
    }
  }

  _releaseTracked(kind, fade, atTime) {
    const list = this._tracked && this._tracked[kind];
    if (!list || !list.length) return;
    this._tracked[kind] = [];
    for (const h of list) {
      try { h.release(fade, atTime); } catch (e) { /* ignore */ }
    }
  }

  /* ================================================================ */
  /*  Планировщик музыки                                               */
  /* ================================================================ */

  _startScheduler() {
    const ctx = this.ctx;
    if (!ctx || this._destroyed || this._suspended || this._timer) return;
    if (ctx.state !== 'running') return;
    const now = ctx.currentTime;
    if (!(this._nextStepTime > now + 0.02)) this._nextStepTime = now + 0.1;
    this._lastTickAt = Date.now() - TICK_MS;
    this._timer = setInterval(this._tickBound, TICK_MS);
    this._tick(); // не ждём первых 100 мс
  }

  _stopScheduler() {
    if (this._timer) {
      clearInterval(this._timer);
      this._timer = null;
    }
  }

  /**
   * Тик планировщика: досыпает ноты на lookahead вперёд.
   * В активной вкладке запас 0.5 с (быстрая реакция на смену режима), при
   * троттлинге таймеров (фоновая вкладка) — 1.4 с, чтобы не было провалов.
   * Если таймер всё же «проспал» (сильный троттлинг/сон), фраза аккуратно
   * перезапускается с начала такта, без лавины нот в прошлом.
   */
  _tick() {
    const ctx = this.ctx;
    if (!ctx || !this._cfg || this._destroyed || this._suspended) return;
    if (ctx.state !== 'running') return;

    const wall = Date.now();
    const dt = this._lastTickAt ? wall - this._lastTickAt : TICK_MS;
    this._lastTickAt = wall;
    if (dt > 380) this._lookahead = LOOKAHEAD_HIDDEN;
    else if (dt < 200) this._lookahead = LOOKAHEAD_VISIBLE;

    const now = ctx.currentTime;
    if (dt > 1600 || this._nextStepTime < now - 0.05) {
      /* Реальный разрыв: старые пэды/колокольчики гасим и стартуем с такта. */
      this._releaseTracked('pad', 0.3);
      this._releaseTracked('bell', 0.3);
      this._pos = 0;
      this._nextStepTime = now + 0.1;
    }

    const horizon = now + this._lookahead;
    let guard = 0;
    while (this._nextStepTime < horizon && guard < MAX_STEPS_PER_TICK) {
      if (this._pendingMode && this._pos % 4 === 0) {
        /* Смена режима — на ближайшей доле: новая фраза начинается с pos = 0. */
        this._applyMode(this._pendingMode, this._nextStepTime);
      }
      try {
        this._scheduleStep(this._pos, this._nextStepTime);
      } catch (e) {
        /* Ошибка одного шага не должна останавливать музыку. */
      }
      const stepDur = 60 / this._cfg.bpm / 4;
      this._nextStepTime += stepDur;
      this._pos++;
      guard++;
    }
  }

  _applyMode(mode, atTime) {
    const cfg = MODE_CONFIG[mode];
    if (!cfg) {
      this._pendingMode = null;
      return;
    }
    /* Старые долгие пэды/колокольчики уводим ровно к доле переключения. */
    this._releaseTracked('pad', 0.3, atTime);
    this._releaseTracked('bell', 0.24, atTime);
    this._activeMode = mode;
    this._cfg = cfg;
    this._pendingMode = null;
    this._pos = 0;
  }

  _scheduleStep(pos, t) {
    const cfg = this._cfg;
    if (!cfg) return;
    const stepDur = 60 / cfg.bpm / 4;
    const barLen = 16 * stepDur;
    const stepInBar = pos % 16;
    const barIndex = Math.floor(pos / 16);
    const loopBars = cfg.chords.length * cfg.chordBars;
    const loopBar = barIndex % loopBars;
    const chordIdx = Math.floor(loopBar / cfg.chordBars) % cfg.chords.length;
    const chord = cfg.chords[chordIdx];
    const mode = cfg.id;

    /* --- пэд: аккорд на каждый такт (или каждые chordBars тактов) --- */
    if (stepInBar === 0 && barIndex % cfg.chordBars === 0) {
      this._padChord(chord, t, cfg.chordBars * barLen, cfg);
    }

    /* --- арпеджио --- */
    const arpIdx = cfg.arpPattern[stepInBar];
    if (arpIdx >= 0 && arpIdx < chord.arp.length) {
      const accent = stepInBar % 4 === 0 ? 1 : (stepInBar % 2 === 0 ? 0.82 : 0.64);
      const modeVel = mode === 'title' ? 0.78 : (mode === 'explore' ? 0.88 : 1);
      const human = 0.9 + Math.random() * 0.18;
      const pan = ((pos % 4) - 1.5) * 0.16;
      this._arpNote(chord.arp[arpIdx] + (cfg.arpOctave || 0), t, accent * modeVel * human, pan, mode);
    }

    /* --- мягкие колокольчики --- */
    const bellPat = cfg.bellPatterns[loopBar % 4];
    if (bellPat) {
      for (const e of bellPat) {
        if (e[0] !== stepInBar) continue;
        const note = chord.bell[e[1] % chord.bell.length];
        this._bellNote(note, t, e[2] == null ? 0.8 : e[2], e[1] % 2 === 0 ? -0.32 : 0.32);
      }
    }

    /* --- бас --- */
    if (cfg.bassPatterns && cfg.bassPatterns.length && cfg.layers.bass > 0) {
      const pat = cfg.bassPatterns[loopBar % cfg.bassPatterns.length];
      for (const e of pat) {
        if (e[0] !== stepInBar) continue;
        let midi;
        if (e[1] === 'fifth') midi = chord.fifth;
        else if (e[1] === 'oct') midi = chord.bass + 12;
        else midi = chord.bass;
        const lenSteps = e[3] == null ? 2 : e[3];
        const dur = Math.max(0.09, lenSteps * stepDur * 0.82);
        this._bassNote(midi, t, e[2] == null ? 1 : e[2], dur, cfg.bassFlavor || 'soft');
      }
    }

    /* --- лид (стабы в бою, низкий «брасс» у босса) --- */
    if (cfg.leadPatterns && cfg.leadPatterns.length && cfg.layers.lead > 0) {
      const pat = cfg.leadPatterns[loopBar % cfg.leadPatterns.length];
      for (const e of pat) {
        if (e[0] !== stepInBar) continue;
        const idx = e[1] % chord.lead.length;
        const note = chord.lead[idx] - (mode === 'boss' ? 12 : 0);
        const lenSteps = e[3] == null ? 2 : e[3];
        this._leadNote(note, t, e[2] == null ? 0.9 : e[2], Math.max(0.1, lenSteps * stepDur * 0.9), mode === 'boss');
      }
    }

    /* --- перкуссия --- */
    this._schedulePerc(mode, stepInBar, loopBar, t);
  }

  _schedulePerc(mode, step, loopBar, t) {
    if (!this.layerGains.perc) return;

    if (mode === 'explore') {
      /* Лёгкий пульс: мягкая бочка + шейкер + тихий хэт. */
      if (step === 0 || step === 8) this._kick(t, step === 0 ? 0.52 : 0.36, true);
      if (step === 2 || step === 6 || step === 10 || step === 14) this._shaker(t, step === 6 || step === 14 ? 0.62 : 0.46);
      if (step === 4 || step === 12) this._hat(t, 0.5, false, 0.18);
      return;
    }

    if (mode === 'combat') {
      const kick = { 0: 1, 3: 0.5, 6: 0.82, 8: 0.94, 11: 0.5, 14: 0.78 };
      const snare = { 4: 0.9, 12: 1 };
      if (loopBar === 3 && step === 15) { kick[15] = 0.55; snare[15] = 0.35; }
      if (kick[step]) this._kick(t, kick[step], false);
      if (snare[step]) this._snare(t, snare[step], step === 15);
      if (step === 7) this._snare(t, 0.2, true);
      if (step % 2 === 0) {
        const hv = [0.55, 0.4, 0.55, 0.42, 0.56, 0.4, 0.58, 0.45][step >> 1];
        this._hat(t, hv, step === 14 && loopBar % 2 === 1);
      } else if (step === 7 || step === 15) {
        this._hat(t, 0.24, false, -0.16);
      }
      if (loopBar === 3 && step >= 13) {
        if (step === 13) this._tom(t, 0.5, 170);
        else if (step === 14) this._tom(t, 0.6, 125);
        else this._tom(t, 0.72, 90);
      }
      if (loopBar === 0 && step === 0) this._crash(t, 0.34);
      return;
    }

    if (mode === 'boss') {
      const kick = { 0: 1, 2: 0.66, 4: 0.92, 6: 0.66, 8: 1, 10: 0.66, 12: 0.92, 14: 0.72, 15: 0.58 };
      const snare = { 4: 0.95, 12: 1 };
      if (loopBar === 3) { kick[15] = 0.62; snare[15] = 0.4; }
      if (kick[step]) this._kick(t, kick[step], false);
      if (snare[step]) this._snare(t, snare[step], step === 15);
      if (step === 7) this._snare(t, 0.24, true);
      if (step % 2 === 0) {
        const hv = [0.5, 0.4, 0.52, 0.4, 0.5, 0.4, 0.54, 0.44][step >> 1];
        this._hat(t, hv, step === 14 && loopBar % 2 === 1);
      } else {
        this._hat(t, 0.26, false, -0.18);
      }
      if (step === 3 || step === 11) this._tom(t, 0.36, 100);
      if (loopBar === 3 && step >= 13) {
        if (step === 13) this._tom(t, 0.55, 135);
        else if (step === 14) this._tom(t, 0.68, 105);
        else this._tom(t, 0.8, 80);
      }
      if (loopBar === 0 && step === 0) {
        this._crash(t, 0.48);
        this._subHit(t, 0.62);
      } else if (loopBar === 2 && step === 0) {
        this._crash(t, 0.3);
      }
    }
  }

  /* ================================================================ */
  /*  Синтез: базовые голоса                                           */
  /* ================================================================ */

  /**
   * Тональный голос: 1..N осцилляторов → (фильтр) → огибающая → (пан) → dest.
   * Поддерживает два типа огибающей:
   *   sustain > 0 — attack → decay до sustain → hold до dur → release;
   *   sustain = 0 — «щипок»: attack → экспоненциальный спад до dur.
   * Все старты/остановки обёрнуты в огибающие (без щелчков), ноды отключаются
   * по onended — число нод не растёт бесконечно.
   * @returns {number} время окончания голоса
   */
  _voice(opts) {
    const ctx = this.ctx;
    if (!ctx) return 0;
    const nodes = [];
    const sources = [];
    let counted = false;
    let end = 0;
    const cleanup = () => {
      for (const n of nodes) { try { n.disconnect(); } catch (e) { /* ignore */ } }
      if (counted) {
        counted = false;
        this._voiceCount = Math.max(0, (this._voiceCount || 1) - 1);
      }
    };
    try {
      const now = ctx.currentTime;
      const t = Math.max(opts.t == null ? now : opts.t, now);
      const dur = Math.max(0.02, opts.dur == null ? 0.2 : opts.dur);
      const release = Math.max(0, opts.release == null ? 0.05 : opts.release);
      const attack = Math.max(0.001, Math.min(opts.attack == null ? 0.006 : opts.attack, dur * 0.6));
      const peak = Math.max(0.0003, opts.peak == null ? 0.2 : opts.peak);
      const sustain = opts.sustain == null ? 0 : opts.sustain;
      const decay = Math.max(0, opts.decay == null ? 0.08 : opts.decay);
      const dest = opts.dest || this._sfxDestOverride || this.sfxBus;
      if (!dest) return 0;
      const oscs = (opts.oscs && opts.oscs.length) ? opts.oscs : [{ type: opts.type || 'sine', freq: opts.freq || 440 }];

      /* --- огибающая --- */
      const env = ctx.createGain();
      nodes.push(env);
      const g = env.gain;
      g.setValueAtTime(0.0001, t);
      g.exponentialRampToValueAtTime(peak, t + attack);
      if (sustain > 0.0001) {
        const sus = Math.max(0.0003, peak * sustain);
        const holdEnd = t + Math.max(dur, attack + 0.03);
        const decayAt = Math.min(holdEnd, t + attack + decay);
        if (decayAt > t + attack + 0.002) g.exponentialRampToValueAtTime(sus, decayAt);
        else g.setValueAtTime(sus, t + attack + 0.002);
        if (holdEnd > decayAt + 0.002) g.setValueAtTime(sus, holdEnd);
        g.exponentialRampToValueAtTime(0.0001, holdEnd + release);
        end = holdEnd + release;
      } else {
        end = Math.max(t + attack + 0.02, t + dur);
        g.exponentialRampToValueAtTime(0.0001, end);
      }

      /* --- фильтр (опционально, с плавным движением среза) --- */
      let connectTo = env;
      if (opts.filter) {
        const f = ctx.createBiquadFilter();
        f.type = opts.filter.type || 'lowpass';
        const f0 = Math.max(20, opts.filter.freq == null ? 1200 : opts.filter.freq);
        f.frequency.setValueAtTime(f0, t);
        const glide = Math.max(0.005, opts.filter.glide == null ? dur * 0.9 : opts.filter.glide);
        if (opts.filter.to) f.frequency.exponentialRampToValueAtTime(Math.max(20, opts.filter.to), t + glide);
        if (opts.filter.back) {
          const backAt = Math.max(glide + 0.03, opts.filter.backAt == null ? dur : opts.filter.backAt);
          f.frequency.exponentialRampToValueAtTime(Math.max(20, opts.filter.back), t + backAt);
        }
        f.Q.value = opts.filter.q == null ? 0.7 : opts.filter.q;
        f.connect(env);
        nodes.push(f);
        connectTo = f;
      }

      /* --- пан (опционально) --- */
      let out = env;
      if (opts.pan && typeof ctx.createStereoPanner === 'function') {
        const p = ctx.createStereoPanner();
        p.pan.value = panFor(opts.pan);
        env.connect(p);
        nodes.push(p);
        out = p;
      }
      out.connect(dest);

      /* --- осцилляторы --- */
      for (const o of oscs) {
        const osc = ctx.createOscillator();
        osc.type = o.type || 'sine';
        const f0 = Math.max(1, o.freq == null ? 440 : o.freq);
        osc.frequency.setValueAtTime(f0, t);
        if (o.to) {
          const gl = Math.max(0.01, o.glide == null ? dur * 0.85 : o.glide);
          osc.frequency.exponentialRampToValueAtTime(Math.max(1, o.to), t + gl);
        }
        if (o.detune) osc.detune.setValueAtTime(o.detune, t);
        const og = ctx.createGain();
        og.gain.value = o.gain == null ? 1 : o.gain;
        osc.connect(og);
        og.connect(connectTo);
        osc.start(t);
        osc.stop(end + 0.05);
        nodes.push(osc, og);
        sources.push(osc);
      }

      /* --- учёт голосов и уборка --- */
      this._voiceCount = (this._voiceCount || 0) + 1;
      counted = true;
      const lastSource = sources[sources.length - 1];
      if (lastSource) lastSource.onended = cleanup;
      else cleanup();

      /* --- долгие голоса (пэд/колокольчики) можно досрочно погасить при смене режима --- */
      const track = opts.track && this._tracked ? this._tracked[opts.track] : null;
      if (track) {
        for (let i = track.length - 1; i >= 0; i--) {
          if (track[i].end < now - 0.2) track.splice(i, 1);
        }
        track.push({
          end,
          release: (fade, atTime) => {
            const tNow = ctx.currentTime;
            const f = Math.max(0.03, fade || 0.4);
            /* atTime позволяет погасить голос ровно к доле, которая ещё впереди. */
            const start = Math.max(tNow, atTime == null ? tNow : atTime);
            try {
              if (typeof env.gain.cancelAndHoldAtTime === 'function') env.gain.cancelAndHoldAtTime(start);
              else {
                const cur = Math.max(0.0001, env.gain.value);
                env.gain.cancelScheduledValues(start);
                env.gain.setValueAtTime(cur, start);
              }
              env.gain.exponentialRampToValueAtTime(0.0001, start + f);
            } catch (e) { /* ignore */ }
            const stopAt = start + f + 0.06;
            if (end > stopAt) {
              for (const s of sources) {
                try { s.stop(stopAt); } catch (e) { /* ignore */ }
              }
            }
          }
        });
      }
      return end;
    } catch (e) {
      cleanup();
      return 0;
    }
  }

  /**
   * Шумовой голос: буфер белого шума → фильтр → огибающая → (пан) → dest.
   * @returns {number} время окончания голоса
   */
  _noise(opts) {
    const ctx = this.ctx;
    if (!ctx || !this.noiseBuffer) return 0;
    const nodes = [];
    let counted = false;
    let end = 0;
    const cleanup = () => {
      for (const n of nodes) { try { n.disconnect(); } catch (e) { /* ignore */ } }
      if (counted) {
        counted = false;
        this._voiceCount = Math.max(0, (this._voiceCount || 1) - 1);
      }
    };
    try {
      const now = ctx.currentTime;
      const t = Math.max(opts.t == null ? now : opts.t, now);
      const dur = Math.max(0.02, opts.dur == null ? 0.15 : opts.dur);
      const attack = Math.max(0.001, Math.min(opts.attack == null ? 0.004 : opts.attack, dur * 0.5));
      const peak = Math.max(0.0003, opts.peak == null ? 0.15 : opts.peak);
      const release = Math.max(0.005, opts.release == null ? 0.03 : opts.release);
      const hold = Math.max(0, opts.hold == null ? 0 : opts.hold);
      const dest = opts.dest || this._sfxDestOverride || this.sfxBus;
      if (!dest) return 0;

      const src = ctx.createBufferSource();
      src.buffer = this.noiseBuffer;

      const filter = ctx.createBiquadFilter();
      filter.type = (opts.filter && opts.filter.type) || 'bandpass';
      const f0 = Math.max(20, (opts.filter && opts.filter.freq) == null ? 1000 : opts.filter.freq);
      filter.frequency.setValueAtTime(f0, t);
      const glide = Math.max(0.005, (opts.filter && opts.filter.glide) == null ? dur * 0.9 : opts.filter.glide);
      if (opts.filter && opts.filter.to) {
        filter.frequency.exponentialRampToValueAtTime(Math.max(20, opts.filter.to), t + glide);
      }
      filter.Q.value = (opts.filter && opts.filter.q) == null ? 0.7 : opts.filter.q;

      const env = ctx.createGain();
      const g = env.gain;
      end = Math.max(t + attack + 0.02, t + dur);
      g.setValueAtTime(0.0001, t);
      g.exponentialRampToValueAtTime(peak, t + attack);
      if (hold > 0.002) {
        const holdEnd = Math.min(t + attack + hold, end - 0.01);
        if (holdEnd > t + attack + 0.005) g.setValueAtTime(peak, holdEnd);
      }
      g.exponentialRampToValueAtTime(0.0001, end + release);

      src.connect(filter);
      filter.connect(env);
      let out = env;
      if (opts.pan && typeof ctx.createStereoPanner === 'function') {
        const p = ctx.createStereoPanner();
        p.pan.value = panFor(opts.pan);
        env.connect(p);
        nodes.push(p);
        out = p;
      }
      out.connect(dest);
      nodes.push(src, filter, env);

      const total = Math.max(0.03, end + release - t + 0.05);
      const maxOffset = Math.max(0, this.noiseBuffer.duration - total - 0.02);
      const offset = Math.random() * Math.min(0.5, maxOffset);
      src.start(t, offset, total);
      src.stop(end + release + 0.08);

      this._voiceCount = (this._voiceCount || 0) + 1;
      counted = true;
      src.onended = cleanup;
      return end + release;
    } catch (e) {
      cleanup();
      return 0;
    }
  }

  /* ================================================================ */
  /*  Синтез: инструменты музыки                                       */
  /* ================================================================ */

  _padChord(chord, t, dur, cfg) {
    const layer = this.layerGains.pad;
    if (!layer) return;
    const p = cfg.pad || {};
    const cut = p.cutoff || [480, 1200, 700];
    const attack = p.attack == null ? 1.0 : p.attack;
    const release = p.release == null ? 1.6 : p.release;
    const notes = chord.pad;
    const oscs = [];
    for (let i = 0; i < notes.length; i++) {
      const f = mtof(notes[i]);
      oscs.push({ type: 'triangle', freq: f, detune: -5, gain: i === notes.length - 1 ? 0.045 : 0.055 });
      oscs.push({ type: 'sawtooth', freq: f, detune: 7, gain: 0.023 });
      if (i === 0) oscs.push({ type: 'sine', freq: f, gain: 0.032 });
    }
    this._voice({
      t, dur, attack, decay: 0.02, sustain: 1, release,
      peak: p.level == null ? 1 : p.level,
      oscs,
      filter: {
        type: 'lowpass', freq: cut[0], to: cut[1], back: cut[2],
        glide: attack, backAt: Math.max(attack + 0.15, dur * 0.85), q: 0.5
      },
      dest: layer,
      track: 'pad'
    });
  }

  _arpNote(midi, t, vel, pan, mode) {
    const layer = this.layerGains.arp;
    if (!layer) return;
    const f = mtof(midi);
    const boss = mode === 'boss';
    const dur = mode === 'title' ? 0.62 : (mode === 'explore' ? 0.5 : (mode === 'combat' ? 0.24 : 0.19));
    this._voice({
      t, dur, attack: 0.007, peak: 0.1 * vel,
      oscs: [
        { type: 'triangle', freq: f, gain: 1 },
        { type: 'sine', freq: f * 2, gain: 0.22, detune: 3 },
        { type: 'sine', freq: f * 0.5, gain: 0.18 }
      ],
      filter: { type: 'lowpass', freq: boss ? 3800 : 3000, to: boss ? 2200 : 1800, q: 0.7, glide: dur },
      pan, dest: layer
    });
  }

  _bellNote(midi, t, vel, pan) {
    const layer = this.layerGains.bell;
    if (!layer) return;
    const f = mtof(midi);
    this._voice({
      t, dur: 2.4, attack: 0.008, peak: 0.095 * vel,
      oscs: [
        { type: 'sine', freq: f, gain: 0.8 },
        { type: 'sine', freq: f * 2.0, gain: 0.26, detune: 2 },
        { type: 'sine', freq: f * 3.01, gain: 0.07 },
        { type: 'triangle', freq: f, gain: 0.14, detune: -4 }
      ],
      filter: { type: 'lowpass', freq: 5200, q: 0.4 },
      pan, dest: layer,
      track: 'bell'
    });
  }

  _bassNote(midi, t, vel, dur, flavor) {
    const layer = this.layerGains.bass;
    if (!layer) return;
    const f = mtof(midi);
    const soft = flavor !== 'growl';
    this._voice({
      t, dur, attack: soft ? 0.045 : 0.012,
      decay: soft ? 0.2 : 0.07, sustain: soft ? 0.72 : 0.66,
      release: soft ? 0.28 : 0.11,
      peak: (soft ? 0.15 : 0.2) * vel,
      oscs: soft
        ? [
            { type: 'sine', freq: f, gain: 1 },
            { type: 'triangle', freq: f, gain: 0.45 },
            { type: 'sine', freq: f * 2, gain: 0.12 }
          ]
        : [
            { type: 'sine', freq: f, gain: 1 },
            { type: 'sawtooth', freq: f, gain: 0.42 },
            { type: 'triangle', freq: f * 2, gain: 0.16 }
          ],
      filter: soft
        ? { type: 'lowpass', freq: 520, q: 0.5 }
        : { type: 'lowpass', freq: 360, to: 260, q: 1.3, glide: dur + 0.11 },
      dest: layer
    });
  }

  _leadNote(midi, t, vel, dur, boss) {
    const layer = this.layerGains.lead;
    if (!layer) return;
    const f = mtof(midi);
    if (boss) {
      this._voice({
        t, dur: Math.max(0.12, dur), attack: 0.016, decay: 0.09, sustain: 0.62, release: 0.18,
        peak: 0.16 * vel,
        oscs: [
          { type: 'sawtooth', freq: f, gain: 0.9, detune: -6 },
          { type: 'sawtooth', freq: f, gain: 0.75, detune: 8 },
          { type: 'square', freq: f * 0.5, gain: 0.22 }
        ],
        filter: { type: 'lowpass', freq: 760, to: 360, q: 1.7, glide: Math.max(0.15, dur) },
        dest: layer
      });
    } else {
      this._voice({
        t, dur: Math.max(0.1, dur), attack: 0.012, decay: 0.05, sustain: 0.5, release: 0.12,
        peak: 0.13 * vel,
        oscs: [
          { type: 'sawtooth', freq: f, gain: 0.9, detune: -5 },
          { type: 'square', freq: f, gain: 0.35, detune: 4 }
        ],
        filter: { type: 'lowpass', freq: 1500, to: 680, q: 1.2, glide: Math.max(0.12, dur) },
        dest: layer
      });
    }
  }

  /* ------------------------- перкуссия ---------------------------- */

  _kick(t, vel, soft) {
    const layer = this.layerGains.perc;
    if (!layer) return;
    vel = vel == null ? 1 : vel;
    this._voice({
      t, dur: soft ? 0.24 : 0.27, attack: 0.003,
      peak: (soft ? 0.32 : 0.52) * vel,
      oscs: [{ type: 'sine', freq: soft ? 120 : 150, to: soft ? 46 : 44, glide: soft ? 0.18 : 0.11 }],
      filter: { type: 'lowpass', freq: 900, q: 0.7 },
      dest: layer
    });
    if (!soft) {
      this._noise({ t, dur: 0.022, attack: 0.001, peak: 0.055 * vel, filter: { type: 'highpass', freq: 1900, q: 0.7 }, dest: layer });
    }
  }

  _snare(t, vel, ghost) {
    const layer = this.layerGains.perc;
    if (!layer) return;
    vel = vel == null ? 1 : vel;
    this._noise({
      t, dur: ghost ? 0.09 : 0.16, attack: 0.002,
      peak: (ghost ? 0.13 : 0.25) * vel,
      filter: { type: 'bandpass', freq: 1900, to: 1150, q: 0.9, glide: 0.12 },
      dest: layer
    });
    this._noise({
      t, dur: 0.07, attack: 0.002,
      peak: (ghost ? 0.04 : 0.075) * vel,
      filter: { type: 'highpass', freq: 4300, q: 0.7 },
      pan: -0.08, dest: layer
    });
    this._voice({
      t, dur: ghost ? 0.06 : 0.11, attack: 0.002,
      peak: (ghost ? 0.08 : 0.13) * vel,
      oscs: [{ type: 'triangle', freq: 195, to: 140, glide: 0.08 }],
      dest: layer
    });
  }

  _hat(t, vel, open, pan) {
    const layer = this.layerGains.perc;
    if (!layer) return;
    vel = vel == null ? 1 : vel;
    this._noise({
      t, dur: open ? 0.24 : 0.045, attack: 0.002,
      peak: (open ? 0.11 : 0.085) * vel,
      filter: { type: 'highpass', freq: open ? 6000 : 7600, to: open ? 9500 : 9000, q: 0.8, glide: open ? 0.12 : 0.03 },
      pan: pan == null ? 0.16 : pan, dest: layer
    });
  }

  _shaker(t, vel) {
    const layer = this.layerGains.perc;
    if (!layer) return;
    vel = vel == null ? 1 : vel;
    this._noise({
      t, dur: 0.075, attack: 0.012, peak: 0.12 * vel,
      filter: { type: 'bandpass', freq: 5200, to: 7000, q: 1.4, glide: 0.05 },
      pan: -0.22, dest: layer
    });
  }

  _tom(t, vel, freq) {
    const layer = this.layerGains.perc;
    if (!layer) return;
    vel = vel == null ? 1 : vel;
    freq = freq || 120;
    this._voice({
      t, dur: 0.3, attack: 0.004, peak: 0.4 * vel,
      oscs: [{ type: 'sine', freq, to: Math.max(38, freq * 0.5), glide: 0.24 }],
      filter: { type: 'lowpass', freq: 520, q: 0.8 },
      pan: -0.14, dest: layer
    });
    this._noise({ t, dur: 0.03, attack: 0.001, peak: 0.05 * vel, filter: { type: 'bandpass', freq: 900, q: 0.8 }, dest: layer });
  }

  _crash(t, vel) {
    const layer = this.layerGains.perc;
    if (!layer) return;
    vel = vel == null ? 1 : vel;
    this._noise({
      t, dur: 0.95, attack: 0.004, peak: 0.12 * vel,
      filter: { type: 'highpass', freq: 3800, to: 6500, q: 0.6, glide: 0.5 },
      pan: -0.24, dest: layer
    });
    this._noise({
      t, dur: 0.5, attack: 0.004, peak: 0.055 * vel,
      filter: { type: 'bandpass', freq: 7400, q: 0.8 },
      pan: 0.24, dest: layer
    });
  }

  _subHit(t, vel) {
    const layer = this.layerGains.perc;
    if (!layer) return;
    vel = vel == null ? 1 : vel;
    this._voice({
      t, dur: 1.0, attack: 0.012, peak: 0.42 * vel,
      oscs: [{ type: 'sine', freq: 72, to: 28, glide: 0.8 }],
      filter: { type: 'lowpass', freq: 170, q: 0.6 },
      dest: layer
    });
    this._noise({ t, dur: 0.28, attack: 0.006, peak: 0.1 * vel, filter: { type: 'lowpass', freq: 260, q: 0.7 }, dest: layer });
  }

  /* ================================================================ */
  /*  SFX                                                              */
  /* ================================================================ */

  _now() {
    return this.ctx ? this.ctx.currentTime + 0.006 : 0;
  }

  /* --- shoot: 4 стихии + нейтральный «арканный» выстрел --- */
  _sfxShoot(opts) {
    const el = normalizeElement(opts.element);
    const t = this._now();
    if (el === 'frost') {
      this._voice({
        t, dur: 0.3, attack: 0.004, peak: 0.17,
        oscs: [
          { type: 'sine', freq: 1568, to: 1046.5, glide: 0.12, gain: 1 },
          { type: 'sine', freq: 3136, to: 2093, glide: 0.12, gain: 0.32 },
          { type: 'triangle', freq: 784, to: 523.25, glide: 0.12, gain: 0.25 }
        ],
        filter: { type: 'lowpass', freq: 4500, q: 0.6 }, pan: 0.06
      });
      this._voice({
        t: t + 0.04, dur: 0.26, attack: 0.004, peak: 0.09,
        oscs: [{ type: 'sine', freq: 2093, to: 1568, glide: 0.16 }, { type: 'sine', freq: 4186, gain: 0.3 }],
        pan: -0.12
      });
      this._noise({ t, dur: 0.16, attack: 0.008, peak: 0.07, filter: { type: 'highpass', freq: 5200, q: 0.7 }, pan: 0.15 });
      return;
    }
    if (el === 'storm') {
      this._voice({
        t, dur: 0.17, attack: 0.003, peak: 0.17,
        oscs: [
          { type: 'sawtooth', freq: 1100, to: 150, glide: 0.13 },
          { type: 'square', freq: 2200, to: 300, glide: 0.1, gain: 0.25 }
        ],
        filter: { type: 'lowpass', freq: 2800, to: 650, q: 1.4, glide: 0.13 }, pan: -0.06
      });
      this._voice({ t: t + 0.055, dur: 0.13, attack: 0.003, peak: 0.1, oscs: [{ type: 'sine', freq: 2400, to: 760, glide: 0.1 }], pan: 0.14 });
      this._noise({ t, dur: 0.2, attack: 0.004, peak: 0.11, filter: { type: 'bandpass', freq: 3400, to: 1600, q: 1.1, glide: 0.16 }, pan: 0.1 });
      return;
    }
    if (el === 'wind') {
      this._noise({ t, dur: 0.26, attack: 0.045, peak: 0.15, filter: { type: 'bandpass', freq: 520, to: 2400, q: 1.5, glide: 0.22 }, pan: 0.12 });
      this._voice({
        t, dur: 0.24, attack: 0.035, peak: 0.09,
        oscs: [{ type: 'sine', freq: 420, to: 720, glide: 0.2 }, { type: 'triangle', freq: 660, to: 480, glide: 0.22, gain: 0.5 }],
        pan: -0.14
      });
      return;
    }
    if (el === 'fire') {
      this._voice({
        t, dur: 0.26, attack: 0.006, peak: 0.22,
        oscs: [{ type: 'triangle', freq: 520, to: 145, glide: 0.2 }, { type: 'sawtooth', freq: 260, to: 80, glide: 0.2, gain: 0.35 }],
        filter: { type: 'lowpass', freq: 2300, to: 550, q: 1.1, glide: 0.2 }, pan: 0.05
      });
      this._noise({ t, dur: 0.2, attack: 0.006, peak: 0.13, filter: { type: 'bandpass', freq: 2100, to: 650, q: 0.9, glide: 0.18 }, pan: -0.12 });
      this._voice({ t: t + 0.015, dur: 0.12, attack: 0.004, peak: 0.055, oscs: [{ type: 'sine', freq: 1400, to: 760, glide: 0.1 }], pan: 0.18 });
      return;
    }
    /* нейтральный/неизвестный элемент — мягкий арканный «пинг» (E5→B5) */
    this._voice({
      t, dur: 0.17, attack: 0.005, peak: 0.17,
      oscs: [{ type: 'triangle', freq: 659.25, to: 987.77, glide: 0.12 }, { type: 'sine', freq: 1318.5, to: 1975.5, glide: 0.12, gain: 0.4 }],
      filter: { type: 'lowpass', freq: 3400, q: 0.7 }, pan: 0.04
    });
    this._noise({ t, dur: 0.1, attack: 0.004, peak: 0.045, filter: { type: 'highpass', freq: 3400, q: 0.7 }, pan: -0.14 });
  }

  /* --- hit: короткий сочный удар --- */
  _sfxHit() {
    const t = this._now();
    this._noise({ t, dur: 0.07, attack: 0.002, peak: 0.2, filter: { type: 'bandpass', freq: 1500, to: 600, q: 1.0, glide: 0.06 } });
    this._noise({ t, dur: 0.035, attack: 0.001, peak: 0.07, filter: { type: 'highpass', freq: 4000, q: 0.7 } });
    this._voice({
      t, dur: 0.1, attack: 0.003, peak: 0.2,
      oscs: [{ type: 'sine', freq: 190, to: 82, glide: 0.08 }, { type: 'triangle', freq: 900, to: 480, glide: 0.05, gain: 0.25 }]
    });
  }

  /* --- crit: яркий акцент + низкий «бум» --- */
  _sfxCrit() {
    const t = this._now();
    this._voice({
      t, dur: 0.16, attack: 0.003, peak: 0.15,
      oscs: [{ type: 'sine', freq: 1180, to: 1760, glide: 0.07 }, { type: 'triangle', freq: 2360, to: 3520, glide: 0.07, gain: 0.35 }],
      pan: 0.1
    });
    this._noise({ t, dur: 0.1, attack: 0.002, peak: 0.18, filter: { type: 'bandpass', freq: 3200, to: 1500, q: 0.9, glide: 0.08 }, pan: -0.08 });
    this._voice({ t, dur: 0.22, attack: 0.004, peak: 0.24, oscs: [{ type: 'sine', freq: 150, to: 55, glide: 0.16 }] });
    this._voice({ t: t + 0.025, dur: 0.25, attack: 0.004, peak: 0.055, oscs: [{ type: 'sine', freq: 2637, to: 3520, glide: 0.1 }], pan: 0.2 });
  }

  /* --- reaction: стихийная реакция, у каждой стихии свой характер --- */
  _sfxReaction(opts) {
    const el = normalizeElement(opts.element);
    const t = this._now();
    /* общий низкий «бум» и воздушный удар */
    this._voice({ t, dur: 0.42, attack: 0.005, peak: 0.22, oscs: [{ type: 'sine', freq: 135, to: 44, glide: 0.32 }] });
    this._noise({ t, dur: 0.34, attack: 0.006, peak: 0.15, filter: { type: 'bandpass', freq: 1800, to: 420, q: 0.8, glide: 0.3 }, pan: -0.1 });

    if (el === 'fire') {
      this._noise({ t: t + 0.02, dur: 0.38, attack: 0.01, peak: 0.16, filter: { type: 'bandpass', freq: 2500, to: 800, q: 1.0, glide: 0.34 }, pan: 0.14 });
      this._voice({
        t: t + 0.01, dur: 0.32, attack: 0.008, peak: 0.12,
        oscs: [{ type: 'sawtooth', freq: 320, to: 105, glide: 0.26 }],
        filter: { type: 'lowpass', freq: 1200, to: 400, q: 1.2 }, pan: 0.05
      });
    } else if (el === 'frost') {
      [1568, 2093, 2637, 3136].forEach((f, i) => {
        this._voice({
          t: t + 0.02 + i * 0.055, dur: 0.5, attack: 0.005, peak: 0.1,
          oscs: [{ type: 'sine', freq: f }, { type: 'sine', freq: f * 2.01, gain: 0.3 }],
          pan: i % 2 ? 0.25 : -0.25
        });
      });
      this._noise({ t: t + 0.02, dur: 0.3, attack: 0.01, peak: 0.08, filter: { type: 'highpass', freq: 5000, q: 0.7 }, pan: 0.1 });
    } else if (el === 'storm') {
      this._voice({
        t, dur: 0.18, attack: 0.003, peak: 0.15,
        oscs: [{ type: 'sawtooth', freq: 1600, to: 220, glide: 0.14 }, { type: 'square', freq: 800, to: 110, glide: 0.14, gain: 0.4 }],
        filter: { type: 'lowpass', freq: 3000, to: 700, q: 1.3 }, pan: 0.08
      });
      this._voice({
        t: t + 0.09, dur: 0.16, attack: 0.003, peak: 0.11,
        oscs: [{ type: 'sawtooth', freq: 900, to: 140, glide: 0.12 }],
        filter: { type: 'lowpass', freq: 2200, to: 500, q: 1.2 }, pan: -0.14
      });
      this._noise({ t, dur: 0.3, attack: 0.004, peak: 0.12, filter: { type: 'highpass', freq: 2600, q: 0.7 }, pan: 0.12 });
    } else if (el === 'wind') {
      this._noise({ t, dur: 0.48, attack: 0.09, peak: 0.15, filter: { type: 'bandpass', freq: 650, to: 3000, q: 1.6, glide: 0.4 }, pan: 0.15 });
      this._voice({
        t, dur: 0.42, attack: 0.06, peak: 0.09,
        oscs: [{ type: 'sine', freq: 520, to: 780, glide: 0.3 }, { type: 'triangle', freq: 330, to: 495, glide: 0.3, gain: 0.5 }],
        pan: -0.15
      });
    } else {
      /* нейтральная реакция: D-дорийское трезвучие A–D–A */
      [880, 1174.66, 1760].forEach((f, i) => {
        this._voice({
          t: t + i * 0.045, dur: 0.5, attack: 0.006, peak: 0.095,
          oscs: [{ type: 'triangle', freq: f }, { type: 'sine', freq: f * 2, gain: 0.35 }],
          pan: i === 1 ? 0.2 : -0.2
        });
      });
      this._noise({ t, dur: 0.28, attack: 0.02, peak: 0.07, filter: { type: 'bandpass', freq: 2600, to: 5200, q: 1.0, glide: 0.2 }, pan: 0.1 });
    }
  }

  /* --- explosion: низкий «бум» + шумовой обвал --- */
  _sfxExplosion() {
    const t = this._now();
    this._voice({
      t, dur: 0.78, attack: 0.008, peak: 0.42,
      oscs: [{ type: 'sine', freq: 112, to: 32, glide: 0.62 }, { type: 'triangle', freq: 84, to: 42, glide: 0.55, gain: 0.45 }],
      filter: { type: 'lowpass', freq: 400, q: 0.7 }
    });
    this._noise({ t, dur: 0.8, attack: 0.006, peak: 0.3, filter: { type: 'lowpass', freq: 1900, to: 130, q: 0.8, glide: 0.62 }, pan: -0.08 });
    this._noise({ t: t + 0.02, dur: 0.5, attack: 0.02, peak: 0.16, filter: { type: 'bandpass', freq: 700, to: 220, q: 0.7, glide: 0.42 }, pan: 0.14 });
    this._noise({ t, dur: 0.22, attack: 0.004, peak: 0.1, filter: { type: 'highpass', freq: 2400, q: 0.6 }, pan: 0.06 });
    this._voice({
      t: t + 0.09, dur: 0.6, attack: 0.02, peak: 0.17,
      oscs: [{ type: 'sine', freq: 70, to: 30, glide: 0.5 }],
      filter: { type: 'lowpass', freq: 160, q: 0.6 }
    });
  }

  /* --- dash: короткий воздушный «вжух» --- */
  _sfxDash() {
    const t = this._now();
    this._noise({ t, dur: 0.2, attack: 0.055, peak: 0.17, filter: { type: 'bandpass', freq: 420, to: 2600, q: 1.2, glide: 0.15 }, pan: 0.1 });
    this._voice({
      t, dur: 0.17, attack: 0.04, peak: 0.085,
      oscs: [{ type: 'sine', freq: 260, to: 640, glide: 0.14 }, { type: 'triangle', freq: 500, to: 980, glide: 0.12, gain: 0.4 }],
      pan: -0.12
    });
    this._voice({ t, dur: 0.14, attack: 0.01, peak: 0.1, oscs: [{ type: 'sine', freq: 130, to: 70, glide: 0.12 }] });
  }

  /* --- pickup: тёплый двухнотный «блик» A5→D6 --- */
  _sfxPickup() {
    const t = this._now();
    const seq = [
      { f: 880, at: 0, dur: 0.32, peak: 0.13 },
      { f: 1174.66, at: 0.07, dur: 0.38, peak: 0.14 },
      { f: 1760, at: 0.14, dur: 0.3, peak: 0.06 }
    ];
    for (const n of seq) {
      this._voice({
        t: t + n.at, dur: n.dur, attack: 0.006, peak: n.peak,
        oscs: [{ type: 'sine', freq: n.f }, { type: 'triangle', freq: n.f, gain: 0.45 }, { type: 'sine', freq: n.f * 2, gain: 0.22 }],
        pan: n.at ? 0.14 : -0.1
      });
    }
    this._noise({ t: t + 0.02, dur: 0.2, attack: 0.02, peak: 0.035, filter: { type: 'highpass', freq: 5200, q: 0.7 }, pan: 0.1 });
  }

  /* --- coin: звонкая монетка E6→B6 --- */
  _sfxCoin() {
    const t = this._now();
    this._voice({
      t, dur: 0.1, attack: 0.003, peak: 0.13,
      oscs: [{ type: 'triangle', freq: 1318.5, gain: 1 }, { type: 'sine', freq: 2637, gain: 0.4 }],
      pan: -0.08
    });
    this._voice({
      t: t + 0.06, dur: 0.24, attack: 0.003, peak: 0.12,
      oscs: [{ type: 'triangle', freq: 1975.5, gain: 1 }, { type: 'sine', freq: 3951, gain: 0.35 }],
      pan: 0.1
    });
    this._noise({ t: t + 0.01, dur: 0.05, attack: 0.002, peak: 0.035, filter: { type: 'highpass', freq: 6500, q: 0.7 } });
  }

  /* --- levelup: восходящая D-дорийская фанфара D5–F5–A5–D6–F6–A6 --- */
  _sfxLevelup() {
    const t = this._now();
    const melody = [
      { f: 587.33, at: 0 }, { f: 698.46, at: 0.09 }, { f: 880, at: 0.18 },
      { f: 1174.66, at: 0.27 }, { f: 1396.91, at: 0.38 }, { f: 1760, at: 0.52 }
    ];
    melody.forEach((n, i) => {
      this._voice({
        t: t + n.at, dur: 0.85, attack: 0.008, peak: 0.12,
        oscs: [{ type: 'triangle', freq: n.f }, { type: 'sine', freq: n.f * 2, gain: 0.35 }, { type: 'sine', freq: n.f * 0.5, gain: 0.25 }],
        pan: i % 2 ? 0.2 : -0.2
      });
    });
    /* тёплый аккордовый свелл D–A–D–A */
    [146.83, 220, 293.66, 440].forEach((f, i) => {
      this._voice({
        t: t + 0.05, dur: 1.15, attack: 0.25, decay: 0.2, sustain: 0.75, release: 0.45, peak: 0.07,
        oscs: [{ type: 'triangle', freq: f }, { type: 'sawtooth', freq: f, gain: 0.25 }],
        filter: { type: 'lowpass', freq: 900, q: 0.5 },
        pan: i % 2 ? 0.18 : -0.18
      });
    });
    this._noise({ t: t + 0.1, dur: 0.75, attack: 0.18, peak: 0.055, filter: { type: 'bandpass', freq: 2600, to: 7200, q: 0.9, glide: 0.6 }, pan: 0.12 });
    this._voice({ t: t + 0.52, dur: 0.7, attack: 0.01, peak: 0.1, oscs: [{ type: 'sine', freq: 1174.66 }, { type: 'triangle', freq: 1760, gain: 0.6 }], pan: 0.1 });
  }

  /* --- heal: тёплое восходящее D–A–D–F–A --- */
  _sfxHeal() {
    const t = this._now();
    [293.66, 440, 587.33, 698.46, 880].forEach((f, i) => {
      this._voice({
        t: t + i * 0.11, dur: 0.95, attack: 0.06, peak: 0.095,
        oscs: [{ type: 'sine', freq: f }, { type: 'triangle', freq: f, gain: 0.55 }, { type: 'sine', freq: f * 2.005, gain: 0.18 }],
        pan: i % 2 ? 0.22 : -0.22
      });
    });
    this._voice({
      t, dur: 0.8, attack: 0.16, peak: 0.07,
      oscs: [{ type: 'sine', freq: 146.83 }, { type: 'sine', freq: 220, gain: 0.6 }]
    });
    this._noise({ t: t + 0.08, dur: 0.8, attack: 0.28, peak: 0.045, filter: { type: 'bandpass', freq: 2200, to: 5200, q: 0.9, glide: 0.55 }, pan: 0.1 });
  }

  /* --- ui: мягкий короткий клик --- */
  _sfxUi() {
    const t = this._now();
    this._voice({
      t, dur: 0.08, attack: 0.004, peak: 0.1,
      oscs: [{ type: 'sine', freq: 698.46, to: 880, glide: 0.05 }, { type: 'triangle', freq: 1396.91, gain: 0.3 }]
    });
    this._voice({
      t: t + 0.035, dur: 0.09, attack: 0.003, peak: 0.055,
      oscs: [{ type: 'sine', freq: 880, to: 1174.66, glide: 0.05 }],
      pan: 0.12
    });
    this._noise({ t, dur: 0.03, attack: 0.002, peak: 0.025, filter: { type: 'highpass', freq: 5000, q: 0.7 } });
  }

  /* --- shrine: мистическое арпеджио колокольчиков + низкий свелл --- */
  _sfxShrine() {
    const t = this._now();
    [293.66, 440, 587.33, 698.46, 880, 1174.66, 1396.91].forEach((f, i) => {
      this._voice({
        t: t + i * 0.115, dur: 1.9, attack: 0.02, peak: 0.085,
        oscs: [{ type: 'sine', freq: f }, { type: 'sine', freq: f * 2.005, gain: 0.3 }, { type: 'triangle', freq: f, gain: 0.35 }],
        filter: { type: 'lowpass', freq: 4200, q: 0.5 },
        pan: i % 2 ? 0.3 : -0.3
      });
    });
    [73.42, 146.83, 220, 293.66].forEach((f, i) => {
      this._voice({
        t: t + 0.05, dur: 1.85, attack: 0.5, decay: 0.3, sustain: 0.7, release: 0.7, peak: 0.075,
        oscs: [{ type: 'triangle', freq: f }, { type: 'sawtooth', freq: f, gain: 0.22 }],
        filter: { type: 'lowpass', freq: 700, q: 0.5 },
        pan: i % 2 ? 0.2 : -0.2
      });
    });
    this._noise({ t: t + 0.1, dur: 1.5, attack: 0.45, peak: 0.045, filter: { type: 'bandpass', freq: 1800, to: 6000, q: 0.8, glide: 1.1 }, pan: 0.12 });
    this._voice({ t: t + 0.75, dur: 1.3, attack: 0.02, peak: 0.065, oscs: [{ type: 'sine', freq: 1760 }, { type: 'sine', freq: 1174.66, gain: 0.6 }], pan: -0.2 });
  }

  /* --- bossRoar: глубокий рык (низкие пилы + шум + суб) --- */
  _sfxBossRoar() {
    const t = this._now();
    this._voice({
      t, dur: 1.0, attack: 0.16, decay: 0.28, sustain: 0.78, release: 0.4, peak: 0.34,
      oscs: [
        { type: 'sawtooth', freq: 72, to: 38, glide: 0.85, gain: 1 },
        { type: 'sawtooth', freq: 71, to: 37.5, glide: 0.85, gain: 0.8, detune: 11 },
        { type: 'square', freq: 36, to: 22, glide: 0.85, gain: 0.32 }
      ],
      filter: { type: 'lowpass', freq: 460, to: 150, q: 1.6, glide: 0.95 }
    });
    this._voice({
      t: t + 0.05, dur: 0.9, attack: 0.18, decay: 0.25, sustain: 0.7, release: 0.35, peak: 0.2,
      oscs: [{ type: 'sine', freq: 54, to: 28, glide: 0.8 }],
      filter: { type: 'lowpass', freq: 180, q: 0.6 }
    });
    this._noise({
      t, dur: 1.05, attack: 0.18, hold: 0.72, peak: 0.24,
      filter: { type: 'lowpass', freq: 420, to: 140, q: 0.9, glide: 0.9 }, pan: -0.06
    });
    this._voice({
      t: t + 0.22, dur: 0.7, attack: 0.12, decay: 0.2, sustain: 0.65, release: 0.3, peak: 0.12,
      oscs: [{ type: 'sawtooth', freq: 138, to: 66, glide: 0.6 }, { type: 'sawtooth', freq: 142, to: 68, glide: 0.6, gain: 0.7, detune: 9 }],
      filter: { type: 'lowpass', freq: 820, to: 300, q: 1.3, glide: 0.65 }, pan: 0.12
    });
    this._noise({ t: t + 0.9, dur: 0.5, attack: 0.08, peak: 0.1, filter: { type: 'bandpass', freq: 300, to: 120, q: 0.8, glide: 0.4 }, pan: 0.08 });
  }

  /* --- playerHurt: неприятный нисходящий «удар» --- */
  _sfxPlayerHurt() {
    const t = this._now();
    this._voice({
      t, dur: 0.3, attack: 0.006, peak: 0.24,
      oscs: [{ type: 'sawtooth', freq: 260, to: 82, glide: 0.24 }, { type: 'triangle', freq: 330, to: 120, glide: 0.22, gain: 0.5 }],
      filter: { type: 'lowpass', freq: 1100, to: 420, q: 1.2, glide: 0.24 }
    });
    this._noise({ t, dur: 0.24, attack: 0.004, peak: 0.17, filter: { type: 'lowpass', freq: 1400, to: 300, q: 0.8, glide: 0.2 } });
    this._voice({ t, dur: 0.22, attack: 0.004, peak: 0.21, oscs: [{ type: 'sine', freq: 112, to: 48, glide: 0.18 }] });
    this._voice({ t: t + 0.05, dur: 0.18, attack: 0.01, peak: 0.07, oscs: [{ type: 'sine', freq: 220, to: 180, glide: 0.14 }], pan: 0.14 });
  }

  /* --- victory: D-дорийская фанфара с литаврами и аккордовым свеллом --- */
  _sfxVictory() {
    const t = this._now();
    const melody = [
      { f: 293.66, at: 0.0, d: 0.55 }, { f: 349.23, at: 0.14, d: 0.55 }, { f: 440, at: 0.28, d: 0.55 },
      { f: 587.33, at: 0.42, d: 0.6 }, { f: 698.46, at: 0.58, d: 0.6 }, { f: 880, at: 0.74, d: 0.65 },
      { f: 1174.66, at: 0.92, d: 1.3 }
    ];
    melody.forEach((n, i) => {
      this._voice({
        t: t + n.at, dur: n.d, attack: 0.01, peak: i === melody.length - 1 ? 0.15 : 0.12,
        oscs: [{ type: 'triangle', freq: n.f }, { type: 'sine', freq: n.f * 2, gain: 0.4 }, { type: 'sawtooth', freq: n.f, gain: 0.22 }],
        filter: { type: 'lowpass', freq: 2600, q: 0.7 },
        pan: i % 2 ? 0.22 : -0.22
      });
    });
    /* Dm-свелл: D3 A3 D4 F4 A4 D5 */
    [146.83, 220, 293.66, 349.23, 440, 587.33].forEach((f, i) => {
      this._voice({
        t: t + 0.32, dur: 1.55, attack: 0.22, decay: 0.2, sustain: 0.72, release: 0.65, peak: 0.065,
        oscs: [{ type: 'triangle', freq: f }, { type: 'sawtooth', freq: f, gain: 0.28 }],
        filter: { type: 'lowpass', freq: 1500, q: 0.6 },
        pan: i % 2 ? 0.2 : -0.2
      });
    });
    /* литавры на D */
    this._voice({
      t, dur: 0.8, attack: 0.006, peak: 0.3,
      oscs: [{ type: 'sine', freq: 73.42, to: 52, glide: 0.6 }, { type: 'triangle', freq: 146.83, to: 104, glide: 0.6, gain: 0.35 }],
      filter: { type: 'lowpass', freq: 420, q: 0.7 }
    });
    this._voice({ t: t + 0.42, dur: 0.7, attack: 0.006, peak: 0.24, oscs: [{ type: 'sine', freq: 73.42, to: 52, glide: 0.55 }], filter: { type: 'lowpass', freq: 380, q: 0.7 } });
    this._voice({
      t: t + 0.92, dur: 0.9, attack: 0.008, peak: 0.28,
      oscs: [{ type: 'sine', freq: 73.42, to: 49, glide: 0.7 }, { type: 'triangle', freq: 110, to: 73, glide: 0.7, gain: 0.4 }],
      filter: { type: 'lowpass', freq: 420, q: 0.7 }
    });
    this._noise({ t: t + 0.9, dur: 1.2, attack: 0.3, peak: 0.055, filter: { type: 'highpass', freq: 4500, q: 0.7 }, pan: 0.12 });
  }
}

/* ------------------------------------------------------------------ */
/*  Вспомогательные генераторы (не используют DOM)                    */
/* ------------------------------------------------------------------ */

/* Мягкий safety-клиппер: прозрачен до 0.66, выше — плавно загибается к ~0.86.
 * Вместе с компрессором гарантирует отсутствие клиппинга на выходе. */
function makeSafetyCurve() {
  const n = 2049;
  const curve = new Float32Array(n);
  const knee = 0.66;
  const span = 0.26;
  for (let i = 0; i < n; i++) {
    const x = (i / (n - 1)) * 2 - 1;
    const a = Math.abs(x);
    const s = x < 0 ? -1 : 1;
    curve[i] = a <= knee ? x : s * (knee + span * Math.tanh((a - knee) / span));
  }
  return curve;
}

/* Процедурный импульсный отклик реверба: тёмный шум с экспоненциальным спадом. */
function makeImpulse(ctx, seconds) {
  const rate = ctx.sampleRate;
  const len = Math.max(1, Math.floor(rate * seconds));
  const buf = ctx.createBuffer(2, len, rate);
  for (let ch = 0; ch < 2; ch++) {
    const data = buf.getChannelData(ch);
    let lp = 0;
    for (let i = 0; i < len; i++) {
      const x = i / len;
      const n = Math.random() * 2 - 1;
      lp += (n - lp) * 0.35; // приглушаем верх — тёплый «зал»
      const fadeIn = i < 180 ? i / 180 : 1;
      data[i] = lp * Math.pow(1 - x, 2.6) * fadeIn;
    }
  }
  return buf;
}

export default AudioEngine;
