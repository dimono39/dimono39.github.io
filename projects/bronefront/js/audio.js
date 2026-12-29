/*
 * БРОНЕФРОНТ — процедурный звук и музыка.
 *
 * Чистый Web Audio API: ни файлов, ни сети, ни сторонних библиотек.
 * Всё синтезируется на лету: выстрелы, взрывы, попадания, интерфейс,
 * адаптивная музыка (menu / combat / boss / gameover) и гул двигателя.
 *
 * Архитектура:
 *   sfxBus ─┐
 *   musicInput → (эхо-линия) → musicFader ─┼→ master → компрессор-лимитер → destination
 *   engineGain ─┘
 *
 * Публичный интерфейс (CONTRACT.md, раздел 6):
 *   init(), setEnabled({sfx,music}), setMood(mood), setEngine(active,speed01),
 *   setPaused(paused), handleEvent(event,game), play(name), suspend(), resume(), dispose().
 * Дополнительно для QA/отладки: getState(), getAnalyser(), getLevels().
 *
 * Любой метод безопасен до init(), без AudioContext и после dispose(): это no-op без исключений.
 */

const MASTER_VOLUME = 0.62;
const SFX_LEVEL = 1.0;
const MUSIC_LEVEL = 0.38;
const MAX_SFX_VOICES = 180;

const MOOD_LIST = ['menu', 'combat', 'boss', 'gameover', 'silent'];
const MUSIC_MOODS = new Set(['menu', 'combat', 'boss', 'gameover']);

/** Темп и длина петли (в шестнадцатых долях) для каждой музыкальной темы. */
const MUSIC_TRACKS = {
  menu: { bpm: 72, steps: 32 },
  combat: { bpm: 106, steps: 64 },
  boss: { bpm: 124, steps: 32 },
  gameover: { bpm: 56, steps: 32 }
};

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const clamp01 = (v) => clamp(Number.isFinite(v) ? v : 0, 0, 1);
const midiHz = (m) => 440 * Math.pow(2, (m - 69) / 12);

/* Аккорды и рисунки боя: Dm — Bb — F — C ( combat ), Dm — Ebm ( boss ). */
const COMBAT_ROOTS = [38, 34, 41, 36];
const COMBAT_PADS = [[50, 57, 62], [46, 53, 58], [41, 48, 53], [48, 55, 60]];
const COMBAT_ARPS = [[62, 65, 69, 74], [62, 65, 70, 74], [60, 65, 69, 72], [60, 64, 67, 72]];
const COMBAT_ARP_HITS = { 0: 0, 2: 2, 3: 1, 6: 3, 7: 2, 10: 1, 11: 3, 14: 2 };
const COMBAT_BASS_HITS = { 0: 0, 2: 0, 4: 0, 6: 0, 8: 0, 10: 7, 12: 12, 14: 7 };

const BOSS_PADS = [[50, 57, 62], [51, 58, 63]];
const BOSS_ARPS = [[62, 65, 69, 74], [63, 67, 70, 75]];
const BOSS_BASS_HITS = { 0: 0, 1: 0, 2: 0, 3: 12, 4: 0, 6: 0, 7: 0, 8: 0, 9: 0, 10: 0, 11: 12, 12: 0, 14: 0, 15: 7 };
const BOSS_STABS = { 0: [0, 0.22, 0.085], 3: [2, 0.14, 0.07], 6: [1, 0.16, 0.07], 8: [3, 0.2, 0.085], 11: [2, 0.14, 0.07], 14: [1, 0.15, 0.07] };

const MENU_MOTIF = { 4: 69, 10: 74, 14: 77, 20: 76, 24: 72, 28: 69, 30: 67 };
const GAMEOVER_MOTIF = { 0: 62, 6: 60, 12: 57, 20: 53, 26: 50 };

export class AudioEngine {
  /**
   * @param {{ context?: BaseAudioContext, master?: number, horizon?: number }} [options]
   *   options.context — только для QA-рендера через OfflineAudioContext; в игре не передаётся.
   *   options.horizon — сколько секунд музыки планировать в offline-режиме.
   */
  constructor(options = {}) {
    const opts = options && typeof options === 'object' ? options : {};
    this._masterVolume = clamp(Number.isFinite(opts.master) ? opts.master : MASTER_VOLUME, 0, 1);
    this._injectedCtx = opts.context || null;
    this._offlineHorizon = clamp(Number.isFinite(opts.horizon) ? opts.horizon : 8, 0.5, 60);
    this._timeOffset = 0; // QA: сдвиг времени для offline-рендера
    this._offline = false;

    this._ctx = null;
    this._ready = false;
    this._supported = false;
    this._disposed = false;
    this._initPromise = null;
    this._noiseBuf = null;

    this._master = null;
    this._comp = null;
    this._sfxBus = null;
    this._musicInput = null;
    this._musicFader = null;
    this._delay = null;
    this._delaySend = null;
    this._delayWet = null;
    this._delayDamp = null;
    this._delayFb = null;
    this._eng = null;
    this._analyser = null;
    this._levelBuf = null;

    this._enabled = { sfx: true, music: true };
    this._mood = 'menu';
    this._paused = false;

    this._musicTimer = null;
    this._musicStep = 0;
    this._musicNext = 0;
    this._musicMode = null;

    this._engineOn = false;
    this._engineSpeed = 0;
    this._engineAllowedPrev = false;
    this._lastEngineApply = -1;

    this._gates = new Map();
    this._activeVoices = 0;
    this._stats = { voices: 0, musicSteps: 0, events: 0, ui: 0 };
  }

  /* ====================================================================== */
  /*  Жизненный цикл                                                        */
  /* ====================================================================== */

  async init() {
    if (this._disposed) return false;
    if (this._ctx) {
      // Повторный init: граф уже построен — просто будим контекст и синхронизируем состояние.
      // resume() не ждём: при заблокированном автоплее его промис может висеть до жеста,
      // а init() обязан завершаться быстро и не подвешивать запуск игры.
      if (!this._offline) this._kickResume();
      this._applyAll();
      return this._ready;
    }
    if (this._initPromise) return this._initPromise;
    this._initPromise = this._doInit();
    try {
      return await this._initPromise;
    } catch (error) {
      return false;
    } finally {
      this._initPromise = null;
    }
  }

  async _doInit() {
    let ctx = null;
    try {
      if (this._injectedCtx) {
        ctx = this._injectedCtx;
      } else {
        const scope = typeof globalThis !== 'undefined' ? globalThis : {};
        const AudioCtor = scope.AudioContext || scope.webkitAudioContext;
        if (typeof AudioCtor !== 'function') {
          this._supported = false;
          return false;
        }
        ctx = new AudioCtor({ latencyHint: 'interactive' });
      }
      if (!ctx || typeof ctx.createGain !== 'function') {
        this._supported = false;
        return false;
      }
      this._ctx = ctx;
      this._offline = typeof ctx.startRendering === 'function';
      this._supported = true;
      this._buildGraph(ctx);
      this._ready = true;
    } catch (error) {
      this._ctx = null;
      this._ready = false;
      this._supported = false;
      return false;
    }

    if (!this._offline) this._kickResume(); // жест ещё не получен — таймер сам начнёт планировать, когда контекст оживёт
    try {
      this._applyAll();
    } catch (error) { /* звук не должен ломать запуск игры */ }
    return this._ready;
  }

  /** Попытаться разбудить контекст, не дожидаясь промиса (он может висеть до жеста пользователя). */
  _kickResume() {
    const ctx = this._ctx;
    if (!ctx || this._offline || ctx.state !== 'suspended' || typeof ctx.resume !== 'function') return;
    try {
      const pending = ctx.resume();
      if (pending && typeof pending.catch === 'function') pending.catch(() => {});
    } catch (error) { /* ignore */ }
  }

  _buildGraph(ctx) {
    const master = ctx.createGain();
    master.gain.value = this._masterVolume;

    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -14;
    comp.knee.value = 18;
    comp.ratio.value = 6;
    comp.attack.value = 0.004;
    comp.release.value = 0.2;
    master.connect(comp);
    comp.connect(ctx.destination);

    const sfxBus = ctx.createGain();
    sfxBus.gain.value = this._enabled.sfx ? SFX_LEVEL : 0.0001;
    sfxBus.connect(master);

    const musicFader = ctx.createGain();
    musicFader.gain.value = 0.0001;
    musicFader.connect(master);

    const musicInput = ctx.createGain();
    musicInput.gain.value = 1;
    musicInput.connect(musicFader);

    // Эхо-линия для музыки: сдержанное пространство, без «каши» в миксе.
    const delaySend = ctx.createGain();
    delaySend.gain.value = 1;
    const delay = ctx.createDelay(1);
    delay.delayTime.value = 0.42;
    const delayDamp = ctx.createBiquadFilter();
    delayDamp.type = 'lowpass';
    delayDamp.frequency.value = 2100;
    delayDamp.Q.value = 0.5;
    const delayWet = ctx.createGain();
    delayWet.gain.value = 0.24;
    const delayFb = ctx.createGain();
    delayFb.gain.value = 0.3;
    musicInput.connect(delaySend);
    delaySend.connect(delay);
    delay.connect(delayDamp);
    delayDamp.connect(delayWet);
    delayWet.connect(musicFader);
    delayDamp.connect(delayFb);
    delayFb.connect(delay);

    // Шумовой буфер: один раз на контекст, переиспользуется всеми голосами.
    const noiseLength = Math.floor(ctx.sampleRate * 3);
    const noiseBuf = ctx.createBuffer(1, noiseLength, ctx.sampleRate);
    const data = noiseBuf.getChannelData(0);
    for (let i = 0; i < noiseLength; i++) data[i] = Math.random() * 2 - 1;

    // Гул двигателя: постоянно живёт в графе, слышен только когда разрешён (gain → 0).
    const engineGain = ctx.createGain();
    engineGain.gain.value = 0;
    engineGain.connect(master);

    const engFilter = ctx.createBiquadFilter();
    engFilter.type = 'lowpass';
    engFilter.frequency.value = 180;
    engFilter.Q.value = 1.1;
    engFilter.connect(engineGain);

    const osc1 = ctx.createOscillator();
    osc1.type = 'sawtooth';
    osc1.frequency.value = 44;
    const g1 = ctx.createGain();
    g1.gain.value = 0.32;
    osc1.connect(g1);
    g1.connect(engFilter);

    const osc2 = ctx.createOscillator();
    osc2.type = 'triangle';
    osc2.frequency.value = 66;
    const g2 = ctx.createGain();
    g2.gain.value = 0.4;
    osc2.connect(g2);
    g2.connect(engFilter);

    const osc3 = ctx.createOscillator();
    osc3.type = 'sine';
    osc3.frequency.value = 28;
    const g3 = ctx.createGain();
    g3.gain.value = 0.5;
    osc3.connect(g3);
    g3.connect(engFilter);

    const rumble = ctx.createBufferSource();
    rumble.buffer = noiseBuf;
    rumble.loop = true;
    rumble.playbackRate.value = 0.72;
    const rumbleFilter = ctx.createBiquadFilter();
    rumbleFilter.type = 'bandpass';
    rumbleFilter.frequency.value = 140;
    rumbleFilter.Q.value = 0.9;
    const rumbleGain = ctx.createGain();
    rumbleGain.gain.value = 0.42;
    rumble.connect(rumbleFilter);
    rumbleFilter.connect(rumbleGain);
    rumbleGain.connect(engFilter);

    const lfo = ctx.createOscillator();
    lfo.type = 'sine';
    lfo.frequency.value = 1.3;
    const lfoGain = ctx.createGain();
    lfoGain.gain.value = 26;
    lfo.connect(lfoGain);
    lfoGain.connect(engFilter.frequency);

    osc1.start();
    osc2.start();
    osc3.start();
    rumble.start(0, Math.random() * 1.2);
    lfo.start();

    this._master = master;
    this._comp = comp;
    this._sfxBus = sfxBus;
    this._musicInput = musicInput;
    this._musicFader = musicFader;
    this._delay = delay;
    this._delaySend = delaySend;
    this._delayWet = delayWet;
    this._delayDamp = delayDamp;
    this._delayFb = delayFb;
    this._noiseBuf = noiseBuf;
    this._eng = { gain: engineGain, filter: engFilter, oscs: [osc1, osc2, osc3], rumble, rumbleFilter, lfo, lfoGain, partials: [g1, g2, g3, rumbleGain] };
  }

  _applyAll() {
    this._applySfx();
    this._syncMusic();
    this._applyEngine();
  }

  _applySfx() {
    if (!this._ready || this._disposed || !this._sfxBus) return;
    const g = this._sfxBus.gain;
    const now = this._now();
    g.cancelScheduledValues(now);
    g.setValueAtTime(g.value, now);
    g.linearRampToValueAtTime(this._enabled.sfx ? SFX_LEVEL : 0.0001, now + 0.03);
  }

  /* ====================================================================== */
  /*  Настройки                                                             */
  /* ====================================================================== */

  setEnabled(options) {
    if (!options || typeof options !== 'object') return;
    if (typeof options.sfx === 'boolean') this._enabled.sfx = options.sfx;
    if (typeof options.music === 'boolean') this._enabled.music = options.music;
    if (!this._ready || this._disposed) return;
    this._applySfx();
    const active = this._musicTimer != null;
    if (!this._enabled.music || this._paused || !MUSIC_MOODS.has(this._mood)) {
      if (active) {
        this._stopTimer();
        this._fadeMusic(0, 0.3);
      }
    } else if (!active) {
      this._beginMusic();
    }
    if (!this._offline) this._kickResume();
    this._applyEngine();
  }

  setMood(mood) {
    if (typeof mood !== 'string' || MOOD_LIST.indexOf(mood) < 0) return;
    if (mood === this._mood) return;
    this._mood = mood;
    if (!this._ready || this._disposed) return;
    this._stopTimer();
    if (this._musicShouldPlay()) {
      this._beginMusic();
    } else {
      this._fadeMusic(0, 0.35);
    }
    this._applyEngine();
  }

  setPaused(paused) {
    const value = !!paused;
    if (value === this._paused) return;
    this._paused = value;
    if (!this._ready || this._disposed) return;
    if (value) {
      this._stopTimer();
      this._fadeMusic(0, 0.2);
    } else if (this._musicShouldPlay()) {
      this._beginMusic();
    }
    this._applyEngine();
  }

  async suspend() {
    if (!this._ready || this._disposed || !this._ctx || this._offline) return false;
    try {
      if (typeof this._ctx.suspend === 'function' && this._ctx.state === 'running') {
        await this._ctx.suspend();
        return true;
      }
    } catch (error) { /* ignore */ }
    return false;
  }

  async resume() {
    if (!this._ready || this._disposed || !this._ctx || this._offline) return false;
    try {
      if (typeof this._ctx.resume === 'function' && this._ctx.state === 'suspended') await this._ctx.resume();
      if (this._musicShouldPlay() && !this._musicTimer) this._beginMusic();
      return this._ctx.state === 'running';
    } catch (error) {
      return false;
    }
  }

  dispose() {
    if (this._disposed) return;
    this._disposed = true;
    this._stopTimer();
    const ctx = this._ctx;
    const eng = this._eng;
    if (eng) {
      for (const node of [eng.oscs[0], eng.oscs[1], eng.oscs[2], eng.rumble, eng.lfo]) {
        try { node.stop(); } catch (error) { /* уже остановлен */ }
      }
    }
    const nodes = [this._sfxBus, this._musicInput, this._musicFader, this._master, this._comp, this._delay, this._delaySend, this._delayWet, this._delayDamp, this._delayFb];
    for (const node of nodes) {
      try { if (node) node.disconnect(); } catch (error) { /* ignore */ }
    }
    if (eng) {
      for (const node of [eng.gain, eng.filter, eng.lfoGain, ...eng.partials]) {
        try { if (node) node.disconnect(); } catch (error) { /* ignore */ }
      }
    }
    this._ready = false;
    this._ctx = null;
    this._eng = null;
    this._analyser = null;
    this._levelBuf = null;
    this._master = null;
    this._comp = null;
    this._sfxBus = null;
    this._musicInput = null;
    this._musicFader = null;
    this._delay = null;
    this._delaySend = null;
    this._delayWet = null;
    this._delayDamp = null;
    this._delayFb = null;
    this._injectedCtx = null;
    this._noiseBuf = null;
    this._activeVoices = 0;
    if (ctx && typeof ctx.close === 'function') {
      try {
        const closed = ctx.close();
        if (closed && typeof closed.catch === 'function') closed.catch(() => {});
      } catch (error) { /* ignore */ }
    }
  }

  /* ====================================================================== */
  /*  Диагностика (для QA)                                                  */
  /* ====================================================================== */

  getState() {
    const ctx = this._ctx;
    return {
      supported: this._supported,
      initialized: this._ready,
      disposed: this._disposed,
      offline: this._offline,
      contextState: ctx ? ctx.state : (this._disposed ? 'closed' : 'none'),
      sampleRate: ctx ? ctx.sampleRate : 0,
      mood: this._mood,
      paused: this._paused,
      enabled: { sfx: this._enabled.sfx, music: this._enabled.music },
      musicTimer: this._musicTimer != null,
      musicStep: this._musicStep,
      engineOn: this._engineOn,
      engineSpeed: this._engineSpeed,
      engineAllowed: this._engineAllowedPrev,
      activeVoices: this._activeVoices,
      voicesCreated: this._stats.voices,
      musicSteps: this._stats.musicSteps,
      sfxEvents: this._stats.events,
      uiSounds: this._stats.ui,
      masterVolume: this._masterVolume
    };
  }

  /** Отдать AnalyserNode (подключён после компрессора) для QA/визуализации. */
  getAnalyser() {
    if (!this._ready || this._disposed || !this._ctx || !this._comp || this._offline) return null;
    if (!this._analyser) {
      try {
        const analyser = this._ctx.createAnalyser();
        analyser.fftSize = 2048;
        analyser.smoothingTimeConstant = 0.3;
        this._comp.connect(analyser);
        this._analyser = analyser;
      } catch (error) {
        return null;
      }
    }
    return this._analyser;
  }

  /** Текущие RMS/peak выхода (по AnalyserNode); null, если анализатор ещё не создан. */
  getLevels() {
    const analyser = this._analyser;
    if (!analyser) return null;
    if (!this._levelBuf || this._levelBuf.length !== analyser.fftSize) this._levelBuf = new Float32Array(analyser.fftSize);
    try {
      analyser.getFloatTimeDomainData(this._levelBuf);
    } catch (error) {
      return null;
    }
    let peak = 0;
    let sum = 0;
    const buf = this._levelBuf;
    for (let i = 0; i < buf.length; i++) {
      const v = buf[i];
      const a = v < 0 ? -v : v;
      if (a > peak) peak = a;
      sum += v * v;
    }
    return { rms: Math.sqrt(sum / buf.length), peak };
  }

  /* ====================================================================== */
  /*  Движок (гул двигателя)                                                */
  /* ====================================================================== */

  setEngine(active, speed01 = 0) {
    this._engineOn = !!active;
    this._engineSpeed = clamp01(Number(speed01));
    if (!this._ready || this._disposed || !this._ctx) return;
    const now = this._ctx.currentTime;
    const allowed = this._engineAllowed();
    // Вызывается каждый кадр: не плодим автоматизацию, если ничего не изменилось.
    if (allowed === this._engineAllowedPrev && now - this._lastEngineApply < 0.06) return;
    this._lastEngineApply = now;
    this._applyEngine();
  }

  _engineAllowed() {
    return !!(this._ready && !this._disposed && this._engineOn && !this._paused && this._enabled.sfx && (this._mood === 'combat' || this._mood === 'boss'));
  }

  _applyEngine() {
    if (!this._ready || this._disposed || !this._eng || !this._ctx || !this._musicFader) return;
    const now = this._now();
    const allowed = this._engineAllowed();
    const speed = clamp01(this._engineSpeed);
    const target = allowed ? 0.04 + 0.07 * speed : 0;
    const gain = this._eng.gain.gain;
    gain.cancelScheduledValues(now);
    gain.setValueAtTime(gain.value, now);
    gain.setTargetAtTime(target, now, allowed ? 0.14 : 0.08);
    const eng = this._eng;
    eng.oscs[0].frequency.setTargetAtTime(42 + 26 * speed, now, 0.15);
    eng.oscs[1].frequency.setTargetAtTime(63 + 40 * speed, now, 0.15);
    eng.oscs[2].frequency.setTargetAtTime(27 + 15 * speed, now, 0.15);
    eng.filter.frequency.setTargetAtTime(150 + 520 * speed, now, 0.15);
    eng.lfo.frequency.setTargetAtTime(1.1 + 3.2 * speed, now, 0.2);
    eng.rumble.playbackRate.setTargetAtTime(0.68 + 0.5 * speed, now, 0.15);
    this._engineAllowedPrev = allowed;
  }

  /* ====================================================================== */
  /*  Музыка: планировщик и переключение тем                                */
  /* ====================================================================== */

  _musicShouldPlay() {
    return !!(this._ready && !this._disposed && this._enabled.music && !this._paused && MUSIC_MOODS.has(this._mood));
  }

  _startTimer() {
    if (this._offline) {
      this._tick();
      return;
    }
    if (this._musicTimer != null) return;
    this._musicTimer = setInterval(() => this._tick(), 80);
  }

  _stopTimer() {
    if (this._musicTimer != null) {
      clearInterval(this._musicTimer);
      this._musicTimer = null;
    }
  }

  _beginMusic() {
    this._musicMode = this._mood;
    this._musicStep = 0;
    this._musicNext = this._now() + 0.12;
    this._duckMusic();
    this._startTimer();
  }

  _syncMusic() {
    if (!this._ready || this._disposed) return;
    if (this._musicShouldPlay()) {
      if (this._musicTimer == null) this._beginMusic();
    } else {
      this._stopTimer();
      this._fadeMusic(0, 0.3);
    }
  }

  _tick() {
    if (this._disposed || !this._ctx || !this._ready) return;
    if (!this._musicShouldPlay()) return;
    const ctx = this._ctx;
    if (!this._offline && ctx.state !== 'running') return;
    const now = this._now();
    if (this._musicMode !== this._mood) {
      this._musicMode = this._mood;
      this._musicStep = 0;
      this._musicNext = now + 0.08;
    }
    // После сна вкладки/паузы не вываливаем пачку просроченных нот.
    if (this._musicNext < now - 0.15) this._musicNext = now + 0.05;
    const lookahead = now + (this._offline ? this._offlineHorizon : 0.32);
    let guard = 0;
    while (this._musicNext < lookahead && guard++ < 500) {
      const track = MUSIC_TRACKS[this._mood];
      if (!track) break;
      try {
        this._musicStepSchedule(this._mood, this._musicStep, this._musicNext);
      } catch (error) { /* один сбойный шаг не должен останавливать музыку */ }
      this._stats.musicSteps++;
      this._musicNext += 60 / track.bpm / 4;
      this._musicStep = (this._musicStep + 1) % track.steps;
    }
  }

  _duckMusic() {
    if (!this._ctx || !this._musicFader) return;
    const g = this._musicFader.gain;
    const now = this._now();
    const from = Math.max(0.0001, g.value);
    g.cancelScheduledValues(now);
    g.setValueAtTime(from, now);
    g.linearRampToValueAtTime(0.0001, now + 0.14);
    g.linearRampToValueAtTime(MUSIC_LEVEL, now + 0.14 + 0.9);
  }

  _fadeMusic(to, duration) {
    if (!this._ctx || !this._musicFader) return;
    const g = this._musicFader.gain;
    const now = this._now();
    const from = Math.max(0.0001, g.value);
    g.cancelScheduledValues(now);
    g.setValueAtTime(from, now);
    g.linearRampToValueAtTime(Math.max(0.0001, to), now + Math.max(0.02, duration));
  }

  _musicStepSchedule(mood, step, t) {
    if (!this._ready || !this._ctx) return;
    switch (mood) {
      case 'menu': this._stepMenu(step, t); break;
      case 'combat': this._stepCombat(step, t); break;
      case 'boss': this._stepBoss(step, t); break;
      case 'gameover': this._stepGameover(step, t); break;
      default: break;
    }
  }

  /** MENU: разреженный тёмный пульс, дрон Dm и редкие колокольчики. 72 BPM. */
  _stepMenu(step, t) {
    const s = step % 32;
    if (s === 0) {
      this._mPad(t, [38, 45, 53, 57], 2.3, 0.21, { attack: 1.8, release: 2.8, cutoff: 520, detune: 6 });
      this._tone({ type: 'sine', f0: midiHz(38), t, attack: 1.2, hold: 2.4, decay: 2.6, peak: 0.13, dest: this._musicInput });
      this._noise({ t, attack: 1.6, hold: 0, decay: 2.6, peak: 0.028, filter: 'lowpass', freq: 420, q: 0.5, dest: this._musicInput });
    }
    if (s === 0 || s === 6 || s === 16 || s === 22) this._mKick(t, s === 16 ? 0.34 : 0.26, 88, 38, 0.55);
    const m = MENU_MOTIF[s];
    if (m != null) this._mPluck(t, m, 0.9, 0.078, s === 14 || s === 28 ? 0.28 : -0.24);
    if (s === 2 || s === 10 || s === 18 || s === 26) this._mHat(t, 0.024, false, s === 10 || s === 26 ? 0.3 : -0.3);
    if (s === 16) this._tone({ type: 'sine', f0: midiHz(69), t, attack: 0.8, hold: 0.5, decay: 1.4, peak: 0.05, dest: this._musicInput, pan: -0.2 });
  }

  /** COMBAT: сдержанный марш — томы, бас, арпеджио, подложка. 106 BPM, 4 такта. */
  _stepCombat(step, t) {
    const s = step % 16;
    const bar = Math.floor(step / 16) % 4;
    const root = COMBAT_ROOTS[bar];
    if (s === 0) {
      this._mPad(t, COMBAT_PADS[bar], 1.3, 0.13, { attack: 0.5, release: 0.9, cutoff: 620, detune: 6 });
    }
    if (s === 0 || s === 8) this._mKick(t, s === 0 ? 0.46 : 0.4, 130, 44, 0.3);
    if (s === 3 || s === 6 || s === 11 || s === 14) this._mTom(t, s === 14 ? 0.29 : 0.22, 108, 56, 0.22, s === 6 ? 0.14 : s === 14 ? -0.14 : 0);
    if (s === 8) this._mSnare(t, 0.15);
    if (s === 15) this._mSnare(t, 0.055);
    if (s % 2 === 1) this._mHat(t, s === 7 || s === 15 ? 0.07 : 0.045, false, s % 4 === 1 ? -0.22 : 0.22);
    else if (s === 2 || s === 10) this._mHat(t, 0.028, false, s === 2 ? -0.3 : 0.3);
    const bassOff = COMBAT_BASS_HITS[s];
    if (bassOff != null) {
      const strong = s === 0 || s === 8;
      this._mBass(t, root + bassOff, strong ? 0.19 : 0.14, strong ? 0.32 : 0.25, 430);
    }
    const arpIdx = COMBAT_ARP_HITS[s];
    if (arpIdx != null) {
      const chord = COMBAT_ARPS[bar];
      this._mPluck(t, chord[arpIdx], 0.26, 0.085, s % 4 === 0 ? -0.32 : 0.32);
    }
  }

  /** BOSS: быстрее и тревожнее — 124 BPM, Dm → Ebm, бас шестнадцатыми, сирена. */
  _stepBoss(step, t) {
    const s = step % 16;
    const bar = Math.floor(step / 16) % 2;
    const root = bar === 0 ? 38 : 39;
    if (s === 0) {
      this._mPad(t, BOSS_PADS[bar], 1.6, 0.14, { attack: 0.22, release: 0.7, cutoff: 820, detune: 8 });
      this._noise({ t, attack: 0.01, hold: 0.02, decay: 0.35, peak: 0.075, filter: 'highpass', freq: 5200, q: 0.5, dest: this._musicInput });
    }
    if (s % 4 === 0) this._mKick(t, s === 0 ? 0.5 : 0.42, 132, 43, 0.24);
    if (s === 2 || s === 10) this._mKick(t, 0.2, 110, 50, 0.16);
    if (s === 7 || s === 15) this._mTom(t, 0.27, 115, 58, 0.18, s === 7 ? 0.16 : -0.16);
    if (s === 4 || s === 12) this._mSnare(t, 0.18);
    if (s % 2 === 1) this._mHat(t, s === 7 || s === 15 ? 0.07 : 0.046, false, s % 4 === 1 ? -0.22 : 0.22);
    else this._mHat(t, 0.025, false, s % 4 === 0 ? 0.3 : -0.3);
    const bassOff = BOSS_BASS_HITS[s];
    if (bassOff != null) {
      this._mBass(t, root + bassOff, s === 3 || s === 11 ? 0.085 : 0.1, s % 4 === 0 ? 0.27 : 0.21, 520);
    }
    const stab = BOSS_STABS[s];
    if (stab) {
      const chord = BOSS_ARPS[bar];
      this._mPluck(t, chord[stab[0]], stab[1], stab[2], s % 2 ? 0.3 : -0.3);
    }
    if (s === 0) this._tone({ type: 'square', f0: midiHz(74), t, attack: 0.01, hold: 0.05, decay: 0.18, peak: 0.032, lp: 1500, q: 1.2, dest: this._musicInput, pan: -0.22 });
    if (s === 8) this._tone({ type: 'square', f0: midiHz(75), t, attack: 0.01, hold: 0.05, decay: 0.18, peak: 0.032, lp: 1500, q: 1.2, dest: this._musicInput, pan: 0.22 });
  }

  /** GAMEOVER: низкий дрон, редкие удары, нисходящая фраза. 56 BPM. */
  _stepGameover(step, t) {
    const s = step % 32;
    if (s === 0) {
      this._mPad(t, [26, 38, 45, 50], 4.4, 0.31, { attack: 1.4, release: 2.8, cutoff: 340, detune: 5 });
      this._mKick(t, 0.42, 78, 32, 0.9);
      this._noise({ t, attack: 0.6, hold: 0, decay: 2.4, peak: 0.04, filter: 'lowpass', freq: 380, q: 0.5, dest: this._musicInput });
    }
    if (s === 16) this._mKick(t, 0.31, 74, 30, 0.9);
    if (s === 8) this._tone({ type: 'sawtooth', f0: midiHz(45), t, attack: 0.9, hold: 1.2, decay: 1.8, peak: 0.115, lp: 380, q: 1.6, dest: this._musicInput, pan: 0.15 });
    const m = GAMEOVER_MOTIF[s];
    if (m != null) this._mPluck(t, m, 1.9, 0.14, s === 0 ? -0.16 : 0.2);
    if (s === 24) this._tone({ type: 'sine', f0: midiHz(69), t, attack: 0.4, hold: 0.5, decay: 1.2, peak: 0.06, dest: this._musicInput, pan: -0.2 });
  }

  /* ----------------------- музыкальные инструменты ---------------------- */

  _mPad(t, notes, sustain, peak, options = {}) {
    if (!this._ready || !this._ctx) return;
    const ctx = this._ctx;
    const attack = options.attack != null ? options.attack : 0.6;
    const release = options.release != null ? options.release : 1.0;
    const cutoff = options.cutoff != null ? options.cutoff : 700;
    const type = options.type || 'sawtooth';
    const detune = options.detune != null ? options.detune : 6;
    const pan = options.pan || 0;
    const start = Math.max(0, t);
    const total = attack + sustain + release;
    const count = notes.length * 2;
    const per = peak / count;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(Math.max(20, cutoff), start);
    filter.Q.value = 0.8;
    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, start);
    env.gain.linearRampToValueAtTime(1, start + attack);
    env.gain.setValueAtTime(1, start + attack + sustain);
    env.gain.exponentialRampToValueAtTime(0.0001, start + total);
    filter.connect(env);
    this._route(env, this._musicInput, pan);
    for (const midi of notes) {
      const hz = midiHz(midi);
      for (const d of [-detune, detune]) {
        const osc = ctx.createOscillator();
        osc.type = type;
        osc.frequency.setValueAtTime(hz, start);
        osc.detune.setValueAtTime(d, start);
        const g = ctx.createGain();
        g.gain.value = per;
        osc.connect(g);
        g.connect(filter);
        osc.start(start);
        osc.stop(start + total + 0.05);
        this._track(osc);
      }
    }
  }

  _mBass(t, midi, len, peak, cutoff = 430, pan = 0) {
    const hz = midiHz(midi);
    this._tone({
      type: 'sawtooth', f0: hz, t, attack: 0.012,
      hold: Math.max(0.02, len * 0.35), decay: Math.max(0.06, len * 0.65),
      peak: peak * 0.62, lp: cutoff * 2.1, lpEnd: cutoff * 0.75, q: 2.2,
      dest: this._musicInput, pan
    });
    this._tone({
      type: 'sine', f0: hz, t, attack: 0.008,
      hold: Math.max(0.02, len * 0.5), decay: Math.max(0.06, len * 0.5),
      peak: peak * 0.72, dest: this._musicInput, pan
    });
  }

  _mPluck(t, midi, len, peak, pan = 0) {
    const hz = midiHz(midi);
    this._tone({
      type: 'triangle', f0: hz, t, attack: 0.008, hold: 0.015, decay: len,
      peak, lp: 2400, lpEnd: 900, q: 0.9, dest: this._musicInput, pan
    });
    this._tone({
      type: 'sine', f0: hz * 2, t, attack: 0.006, hold: 0, decay: len * 0.45,
      peak: peak * 0.27, dest: this._musicInput, pan
    });
  }

  _mKick(t, peak, f0 = 130, f1 = 44, len = 0.3) {
    this._tone({ type: 'sine', f0, f1, t, attack: 0.004, hold: 0.012, decay: len, peak, dest: this._musicInput });
    this._noise({ t, attack: 0.002, hold: 0, decay: 0.02, peak: peak * 0.16, filter: 'lowpass', freq: 1000, q: 0.7, dest: this._musicInput });
  }

  _mTom(t, peak, f0 = 110, f1 = 56, len = 0.22, pan = 0) {
    this._tone({ type: 'sine', f0, f1, t, attack: 0.004, hold: 0.01, decay: len, peak, dest: this._musicInput, pan });
    this._noise({ t, attack: 0.002, hold: 0, decay: 0.05, peak: peak * 0.3, filter: 'lowpass', freq: 420, q: 0.7, dest: this._musicInput, pan });
  }

  _mHat(t, peak, open = false, pan = 0) {
    this._noise({ t, attack: 0.002, hold: 0, decay: open ? 0.13 : 0.035, peak, filter: 'highpass', freq: 7200, q: 0.6, dest: this._musicInput, pan });
  }

  _mSnare(t, peak, pan = 0) {
    this._noise({ t, attack: 0.002, hold: 0.01, decay: 0.11, peak, filter: 'bandpass', freq: 1900, q: 0.8, dest: this._musicInput, pan });
    this._tone({ type: 'triangle', f0: 196, f1: 150, t, attack: 0.003, hold: 0.005, decay: 0.07, peak: peak * 0.45, dest: this._musicInput, pan });
    this._noise({ t, attack: 0.001, hold: 0, decay: 0.035, peak: peak * 0.5, filter: 'highpass', freq: 4200, q: 0.6, dest: this._musicInput, pan });
  }

  /* ====================================================================== */
  /*  Синтез: базовые голоса                                                */
  /* ====================================================================== */

  _now() {
    return (this._ctx ? this._ctx.currentTime : 0) + this._timeOffset;
  }

  _track(node) {
    this._activeVoices++;
    this._stats.voices++;
    node.onended = () => {
      if (this._activeVoices > 0) this._activeVoices--;
    };
  }

  _route(node, dest, pan) {
    const target = dest || this._sfxBus || this._musicInput;
    if (!target || !this._ctx) return;
    if (pan && Math.abs(pan) > 0.01 && typeof this._ctx.createStereoPanner === 'function') {
      const panner = this._ctx.createStereoPanner();
      panner.pan.value = clamp(pan, -1, 1);
      node.connect(panner);
      panner.connect(target);
      return;
    }
    node.connect(target);
  }

  /**
   * Тон с ADSR-подобной огибающей (attack → hold → exponential decay) и опциональным lowpass.
   * Все параметры, кроме t, опциональны; t — абсолютное время AudioContext.
   */
  _tone(o = {}) {
    if (!this._ready || this._disposed || !this._ctx) return null;
    const ctx = this._ctx;
    const type = o.type || 'sine';
    const f0 = Number(o.f0);
    if (!(f0 > 0)) return null;
    const f1 = o.f1 != null ? Number(o.f1) : null;
    const start = Math.max(0, o.t != null ? o.t : this._now());
    const attack = Math.max(0.001, o.attack != null ? o.attack : 0.004);
    const hold = Math.max(0, o.hold != null ? o.hold : 0);
    const decay = Math.max(0.01, o.decay != null ? o.decay : 0.2);
    const peak = Number(o.peak != null ? o.peak : 0.2);
    if (!(peak > 0)) return null;
    const total = attack + hold + decay;
    const dest = o.dest || this._sfxBus;

    const osc = ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(Math.max(8, f0), start);
    if (f1 != null && f1 > 0 && Math.abs(f1 - f0) > 0.01) {
      const endHz = Math.max(8, f1);
      if (o.glide === 'lin') osc.frequency.linearRampToValueAtTime(endHz, start + total);
      else osc.frequency.exponentialRampToValueAtTime(endHz, start + total);
    }
    if (o.detune) osc.detune.setValueAtTime(Number(o.detune), start);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.linearRampToValueAtTime(peak, start + attack);
    if (hold > 0) gain.gain.setValueAtTime(peak, start + attack + hold);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + total);

    let tail = osc;
    if (o.lp) {
      const filter = ctx.createBiquadFilter();
      filter.type = o.lpType || 'lowpass';
      filter.Q.value = o.q != null ? o.q : 0.8;
      filter.frequency.setValueAtTime(Math.max(20, Number(o.lp)), start);
      if (o.lpEnd != null && o.lpEnd > 0) filter.frequency.exponentialRampToValueAtTime(Math.max(20, Number(o.lpEnd)), start + total);
      tail.connect(filter);
      tail = filter;
    }
    tail.connect(gain);
    this._route(gain, dest, o.pan || 0);

    osc.start(start);
    osc.stop(start + total + 0.04);
    this._track(osc);
    return gain;
  }

  /** Шумовой голос: белый шум → биквад (с опциональным свипом) → огибающая. */
  _noise(o = {}) {
    if (!this._ready || this._disposed || !this._ctx || !this._noiseBuf) return null;
    const ctx = this._ctx;
    const start = Math.max(0, o.t != null ? o.t : this._now());
    const attack = Math.max(0.001, o.attack != null ? o.attack : 0.004);
    const hold = Math.max(0, o.hold != null ? o.hold : 0);
    const decay = Math.max(0.01, o.decay != null ? o.decay : 0.2);
    const peak = Number(o.peak != null ? o.peak : 0.2);
    if (!(peak > 0)) return null;
    const total = attack + hold + decay;
    const dest = o.dest || this._sfxBus;

    const src = ctx.createBufferSource();
    src.buffer = this._noiseBuf;
    src.loop = true;
    src.playbackRate.value = o.rate != null ? o.rate : 1;

    const filter = ctx.createBiquadFilter();
    filter.type = o.filter || 'lowpass';
    filter.Q.value = o.q != null ? o.q : 0.8;
    filter.frequency.setValueAtTime(Math.max(20, Number(o.freq != null ? o.freq : 1200)), start);
    if (o.freqEnd != null && o.freqEnd > 0) filter.frequency.exponentialRampToValueAtTime(Math.max(20, Number(o.freqEnd)), start + total);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.linearRampToValueAtTime(peak, start + attack);
    if (hold > 0) gain.gain.setValueAtTime(peak, start + attack + hold);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + total);

    src.connect(filter);
    filter.connect(gain);
    this._route(gain, dest, o.pan || 0);

    const offset = Math.random() * Math.max(0.05, this._noiseBuf.duration - 0.1);
    src.start(start, offset);
    src.stop(start + total + 0.04);
    this._track(src);
    return gain;
  }

  /* ====================================================================== */
  /*  SFX: вспомогательное                                                  */
  /* ====================================================================== */

  _canSfx() {
    return !!(this._ready && !this._disposed && this._ctx && this._enabled.sfx && this._activeVoices < MAX_SFX_VOICES);
  }

  /** Троттлинг одинаковых звуков (мс), чтобы очереди событий не превращались в кашу. */
  _gate(name, ms) {
    const now = this._now() * 1000;
    const last = this._gates.get(name);
    if (last != null && now - last < ms) return false;
    this._gates.set(name, now);
    return true;
  }

  /** Затухание и панорама по расстоянию от игрока (для вражеских звуков и взрывов). */
  _spatial(event, game, min = 0.25, range = 1500) {
    const player = game && game.player;
    if (!player || !Number.isFinite(player.x) || !Number.isFinite(player.y) || !event || !Number.isFinite(event.x) || !Number.isFinite(event.y)) {
      return { gain: 1, pan: 0, dist: 0 };
    }
    const dx = event.x - player.x;
    const dy = event.y - player.y;
    const dist = Math.hypot(dx, dy);
    const near = clamp(1 - dist / range, 0, 1);
    return { gain: min + (1 - min) * Math.pow(near, 1.6), pan: clamp(dx / 900, -1, 1) * 0.55, dist };
  }

  /** Универсальный взрыв: саб-бум + шумовая «туша» + щелчок + обломки. weight ≈ 0.3..1.2. */
  _explosion(t, weight, sp, options = {}) {
    const g = sp.gain;
    const pan = sp.pan;
    const dest = this._sfxBus;
    const tail = options.tail != null ? options.tail : 0.5;
    this._tone({ type: 'sine', f0: 96 + 30 * weight, f1: 30, t, attack: 0.004, hold: 0.02, decay: 0.34 + tail * 0.6, peak: 0.72 * weight * g, dest, pan });
    this._tone({ type: 'triangle', f0: 190, f1: 52, t, attack: 0.004, hold: 0.015, decay: 0.26 + tail * 0.3, peak: 0.32 * weight * g, lp: 900, dest, pan });
    this._noise({ t, attack: 0.005, hold: 0.02, decay: 0.3 + tail * 0.7, peak: 0.52 * weight * g, filter: 'lowpass', freq: 2400, freqEnd: 110, q: 0.9, dest, pan });
    this._noise({ t, attack: 0.002, hold: 0, decay: 0.09, peak: 0.28 * weight * g, filter: 'bandpass', freq: 1150, q: 0.7, dest, pan });
    this._noise({ t: t + 0.05, attack: 0.03, hold: 0, decay: 0.35 + tail * 0.5, peak: 0.1 * weight * g, filter: 'highpass', freq: 2800, q: 0.5, dest, pan });
  }

  /* ====================================================================== */
  /*  SFX: события core                                                     */
  /* ====================================================================== */

  handleEvent(event, game) {
    if (!this._canSfx() || !event || typeof event.type !== 'string') return;
    if (!this._offline && this._ctx.state !== 'running') return;
    this._stats.events++;
    try {
      switch (event.type) {
        case 'shot': this._onShot(event, game); break;
        case 'impact': this._onImpact(event, game); break;
        case 'hit': this._onHit(event, game); break;
        case 'enemy_destroyed': this._onEnemyDestroyed(event, game); break;
        case 'obstacle_destroyed': this._onObstacleDestroyed(event, game); break;
        case 'player_damaged': this._onPlayerDamaged(event); break;
        case 'player_died': this._onPlayerDied(event); break;
        case 'gameover': this._onGameover(event); break;
        case 'wave_start': this._onWaveStart(event); break;
        case 'wave_clear': this._onWaveClear(event); break;
        case 'upgrade_offer': this._onUpgradeOffer(event); break;
        case 'upgrade_chosen': this._onUpgradeChosen(event); break;
        case 'enemy_spawned': this._onEnemySpawned(event, game); break;
        case 'pickup_spawned': this._onPickupSpawned(event, game); break;
        case 'pickup_collected': this._onPickupCollected(event); break;
        case 'smoke_used': this._onSmokeUsed(event); break;
        case 'boss_phase': this._onBossPhase(event, game); break;
        case 'boss_charge': this._onBossCharge(event, game); break;
        case 'boss_volley': this._onBossVolley(event, game); break;
        case 'combo_reset': this._onComboReset(event); break;
        default: break;
      }
    } catch (error) { /* звук не должен ломать игровой цикл */ }
  }

  _onShot(event, game) {
    const t = this._now() + 0.002;
    const dest = this._sfxBus;
    const owner = event.ownerType || 'scout';
    if (event.team === 'player') {
      if (!this._gate('shot_player', 24)) return;
      const tank = game && game.tankId;
      const heavy = tank === 'bastion';
      const light = tank === 'osa';
      // Низкий «бум» + щелчок затвора + металл + короткий выдох.
      this._tone({ type: 'sine', f0: heavy ? 138 : light ? 190 : 165, f1: heavy ? 40 : light ? 62 : 50, t, attack: 0.003, hold: 0.008, decay: heavy ? 0.24 : 0.17, peak: heavy ? 0.5 : light ? 0.33 : 0.4, dest });
      this._tone({ type: 'triangle', f0: heavy ? 220 : 260, f1: 110, t, attack: 0.002, hold: 0.004, decay: 0.07, peak: 0.12, lp: 900, dest });
      this._noise({ t, attack: 0.002, hold: 0, decay: 0.045, peak: 0.16, filter: 'bandpass', freq: 2300, q: 0.9, dest });
      this._noise({ t, attack: 0.004, hold: 0, decay: 0.14, peak: 0.085, filter: 'lowpass', freq: 900, freqEnd: 300, q: 0.7, dest });
      this._tone({ type: 'sine', f0: 760, f1: 640, t: t + 0.01, attack: 0.002, hold: 0, decay: 0.055, peak: 0.035, dest, pan: 0.1 });
      return;
    }

    const sp = this._spatial(event, game, 0.22, 1600);
    const g = sp.gain;
    const pan = sp.pan;

    if (owner === 'goliath' || event.enemyType === 'goliath') {
      if (!this._gate('shot_boss', 70)) return;
      const fan = clamp(Math.round(Number(event.fan) || 1), 1, 6);
      this._tone({ type: 'sine', f0: 118, f1: 36, t, attack: 0.004, hold: 0.02, decay: 0.34, peak: 0.5 * g, dest, pan });
      this._tone({ type: 'square', f0: 62, f1: 38, t, attack: 0.004, hold: 0.02, decay: 0.22, peak: 0.12 * g, lp: 260, dest, pan });
      this._noise({ t, attack: 0.004, hold: 0, decay: 0.25, peak: 0.28 * g, filter: 'lowpass', freq: 1400, freqEnd: 160, q: 0.8, dest, pan });
      this._noise({ t, attack: 0.002, hold: 0, decay: 0.07, peak: 0.14 * g, filter: 'bandpass', freq: 1000, q: 0.8, dest, pan });
      // Веер: один shot на залп → добавляем «дробь» из нескольких коротких хлопков.
      for (let i = 1; i < fan; i++) {
        const tt = t + i * 0.045;
        const p = pan + (i % 2 ? 0.12 : -0.12);
        this._tone({ type: 'sine', f0: 100 - i * 6, f1: 44, t: tt, attack: 0.004, hold: 0.01, decay: 0.2, peak: 0.16 * g * (1 - i / (fan + 1)), dest, pan: p });
        this._noise({ t: tt, attack: 0.002, hold: 0, decay: 0.12, peak: 0.1 * g, filter: 'lowpass', freq: 900, freqEnd: 200, q: 0.8, dest, pan: p });
      }
      return;
    }

    if (owner === 'heavy') {
      if (!this._gate('shot_heavy', 45)) return;
      this._tone({ type: 'sine', f0: 132, f1: 44, t, attack: 0.004, hold: 0.015, decay: 0.27, peak: 0.4 * g, dest, pan });
      this._tone({ type: 'square', f0: 74, f1: 46, t, attack: 0.004, hold: 0.01, decay: 0.16, peak: 0.08 * g, lp: 320, dest, pan });
      this._noise({ t, attack: 0.003, hold: 0, decay: 0.22, peak: 0.22 * g, filter: 'lowpass', freq: 1100, freqEnd: 220, q: 0.8, dest, pan });
      this._noise({ t, attack: 0.002, hold: 0, decay: 0.05, peak: 0.1 * g, filter: 'bandpass', freq: 1500, q: 0.8, dest, pan });
      return;
    }

    if (owner === 'mortar' || event.kind === 'mortar') {
      if (!this._gate('shot_mortar', 45)) return;
      this._tone({ type: 'sine', f0: 118, f1: 36, t, attack: 0.004, hold: 0.02, decay: 0.32, peak: 0.42 * g, dest, pan });
      this._tone({ type: 'triangle', f0: 210, f1: 86, t, attack: 0.003, hold: 0.01, decay: 0.14, peak: 0.12 * g, lp: 800, dest, pan });
      this._noise({ t, attack: 0.004, hold: 0.02, decay: 0.2, peak: 0.2 * g, filter: 'lowpass', freq: 760, freqEnd: 160, q: 0.8, dest, pan });
      this._noise({ t: t + 0.03, attack: 0.01, hold: 0, decay: 0.16, peak: 0.1 * g, filter: 'bandpass', freq: 950, q: 0.7, dest, pan });
      return;
    }

    if (owner === 'line') {
      if (!this._gate('shot_line', 38)) return;
      this._tone({ type: 'sine', f0: 212, f1: 88, t, attack: 0.004, hold: 0.008, decay: 0.17, peak: 0.27 * g, dest, pan });
      this._tone({ type: 'triangle', f0: 320, f1: 150, t, attack: 0.002, hold: 0, decay: 0.08, peak: 0.08 * g, lp: 1100, dest, pan });
      this._noise({ t, attack: 0.002, hold: 0, decay: 0.075, peak: 0.12 * g, filter: 'bandpass', freq: 1650, q: 0.9, dest, pan });
      this._noise({ t, attack: 0.003, hold: 0, decay: 0.12, peak: 0.06 * g, filter: 'lowpass', freq: 800, freqEnd: 260, q: 0.7, dest, pan });
      return;
    }

    // scout — самый лёгкий и высокий.
    if (!this._gate('shot_scout', 32)) return;
    this._tone({ type: 'sine', f0: 262, f1: 122, t, attack: 0.003, hold: 0.006, decay: 0.115, peak: 0.2 * g, dest, pan });
    this._tone({ type: 'triangle', f0: 390, f1: 190, t, attack: 0.002, hold: 0, decay: 0.055, peak: 0.07 * g, lp: 1400, dest, pan });
    this._noise({ t, attack: 0.002, hold: 0, decay: 0.045, peak: 0.1 * g, filter: 'bandpass', freq: 1900, q: 0.9, dest, pan });
  }

  _onImpact(event, game) {
    const kind = event.kind || 'shell';
    const owner = event.ownerType || 'player';
    const t = this._now() + 0.002;
    if (kind === 'barrel') {
      if (!this._gate('impact_barrel', 55)) return;
      const sp = this._spatial(event, game, 0.3, 1700);
      this._explosion(t, 0.95, sp, { tail: 0.8 });
      return;
    }
    if (kind === 'mortar') {
      if (!this._gate('impact_mortar', 45)) return;
      const sp = this._spatial(event, game, 0.26, 1600);
      this._explosion(t, 0.76, sp, { tail: 0.62 });
      return;
    }
    if (!this._gate('impact_shell', 32)) return;
    const sp = this._spatial(event, game, 0.22, 1500);
    const big = owner === 'goliath' || owner === 'heavy';
    this._explosion(t, big ? 0.56 : 0.36, sp, { tail: big ? 0.4 : 0.26 });
  }

  _onHit(event, game) {
    if (!event || !(Number(event.damage) > 0)) return;
    const t = this._now() + 0.002;
    const dest = this._sfxBus;
    const sp = this._spatial(event, game, 0.3, 1250);
    const g = sp.gain;
    const pan = sp.pan;
    if (event.target === 'enemy') {
      if (!this._gate('hit_enemy', 36)) return;
      const boss = !!event.boss || event.enemyType === 'goliath';
      const type = event.enemyType || 'scout';
      const base = boss ? 300 : type === 'heavy' ? 430 : type === 'line' ? 560 : type === 'mortar' ? 500 : 760;
      // Металлический пинг по броне: несколько негармонических партиалов.
      this._tone({ type: 'triangle', f0: base, f1: base * 0.78, t, attack: 0.002, hold: 0, decay: 0.085, peak: 0.16 * g, lp: 3400, dest, pan });
      this._tone({ type: 'sine', f0: base * 2.76, f1: base * 2.2, t, attack: 0.002, hold: 0, decay: 0.055, peak: 0.07 * g, dest, pan });
      this._tone({ type: 'square', f0: base * 0.5, f1: base * 0.42, t, attack: 0.002, hold: 0, decay: 0.06, peak: 0.05 * g, lp: 900, dest, pan });
      this._noise({ t, attack: 0.001, hold: 0, decay: 0.03, peak: 0.1 * g, filter: 'bandpass', freq: 3200, q: 1.2, dest, pan });
      return;
    }
    if (!this._gate('hit_obstacle', 38)) return;
    const barrel = event.obstacleType === 'barrel';
    this._tone({ type: 'sine', f0: barrel ? 190 : 120, f1: barrel ? 95 : 58, t, attack: 0.002, hold: 0, decay: 0.11, peak: 0.24 * g, dest, pan });
    this._noise({ t, attack: 0.002, hold: 0, decay: 0.09, peak: 0.17 * g, filter: 'lowpass', freq: barrel ? 900 : 520, q: 0.8, dest, pan });
    if (barrel) this._tone({ type: 'triangle', f0: 620, f1: 500, t, attack: 0.001, hold: 0, decay: 0.07, peak: 0.07 * g, dest, pan });
  }

  _onEnemyDestroyed(event, game) {
    const type = event.enemyType || 'scout';
    const boss = !!event.boss || type === 'goliath';
    const t = this._now() + 0.002;
    const dest = this._sfxBus;
    const sp = this._spatial(event, game, boss ? 0.4 : 0.24, boss ? 2000 : 1500);
    const g = sp.gain;
    const pan = sp.pan;
    if (boss) {
      if (!this._gate('enemy_destroyed_boss', 250)) return;
      // Гибель «Голиафа»: большой взрыв, саб-дроп, серия вторичных детонаций, нисходящий тон.
      this._explosion(t, 1.2, sp, { tail: 1.1 });
      this._tone({ type: 'sawtooth', f0: 260, f1: 30, t: t + 0.06, attack: 0.03, hold: 0.12, decay: 1.8, peak: 0.17 * g, lp: 1000, lpEnd: 200, q: 2.2, dest, pan });
      const secondary = [[0.2, 0.5, -0.15], [0.42, 0.36, 0.15], [0.68, 0.26, -0.1]];
      for (const [dt, k, p] of secondary) {
        this._tone({ type: 'sine', f0: 86, f1: 28, t: t + dt, attack: 0.008, hold: 0.03, decay: 0.72, peak: 0.5 * k * g, dest, pan: pan + p });
        this._noise({ t: t + dt, attack: 0.01, hold: 0, decay: 0.55, peak: 0.32 * k * g, filter: 'lowpass', freq: 1700, freqEnd: 100, q: 0.8, dest, pan: pan + p });
      }
      this._noise({ t: t + 0.1, attack: 0.08, hold: 0, decay: 1.1, peak: 0.12 * g, filter: 'highpass', freq: 2400, q: 0.5, dest, pan });
      return;
    }
    if (!this._gate('enemy_destroyed', 38)) return;
    const weight = type === 'heavy' ? 0.8 : type === 'line' ? 0.62 : type === 'mortar' ? 0.58 : 0.46;
    this._explosion(t, weight, sp, { tail: type === 'heavy' ? 0.6 : 0.36 });
    if (type === 'heavy' || type === 'line') {
      this._tone({ type: 'triangle', f0: type === 'heavy' ? 340 : 520, f1: 180, t: t + 0.02, attack: 0.002, hold: 0, decay: 0.16, peak: 0.07 * g, lp: 2600, dest, pan });
    }
  }

  _onObstacleDestroyed(event, game) {
    // В событии core поле type === 'obstacle_destroyed', тип укрытия — в obstacleType.
    // На всякий случай понимаем и старое имя поля (type с типом укрытия), если obstacleType не передан.
    const rawType = event.obstacleType || event.type;
    const type = rawType === 'container' || rawType === 'barricade' || rawType === 'barrel' || rawType === 'bunker' ? rawType : 'container';
    const t = this._now() + 0.002;
    const dest = this._sfxBus;
    const sp = this._spatial(event, game, 0.26, 1400);
    const g = sp.gain;
    const pan = sp.pan;
    if (type === 'barrel') {
      // Основной взрыв бака играет impact(kind:'barrel') — здесь только короткий металлический отклик.
      if (!this._gate('obstacle_barrel', 60)) return;
      this._tone({ type: 'triangle', f0: 430, f1: 240, t, attack: 0.002, hold: 0, decay: 0.08, peak: 0.07 * g, lp: 1800, dest, pan });
      return;
    }
    if (!this._gate('obstacle_destroyed', 45)) return;
    if (type === 'container') {
      // Грузовой контейнер: металлический грохот + глухой удар.
      this._tone({ type: 'sine', f0: 150, f1: 52, t, attack: 0.004, hold: 0.01, decay: 0.32, peak: 0.32 * g, dest, pan });
      this._noise({ t, attack: 0.008, hold: 0.02, decay: 0.42, peak: 0.32 * g, filter: 'bandpass', freq: 1100, freqEnd: 340, q: 0.7, dest, pan });
      this._noise({ t, attack: 0.003, hold: 0, decay: 0.2, peak: 0.18 * g, filter: 'lowpass', freq: 520, q: 0.8, dest, pan });
      this._tone({ type: 'triangle', f0: 310, f1: 170, t: t + 0.01, attack: 0.002, hold: 0, decay: 0.22, peak: 0.07 * g, lp: 1600, dest, pan });
    } else if (type === 'barricade') {
      // Бетонный барьер: сухой хруст.
      this._tone({ type: 'sine', f0: 118, f1: 46, t, attack: 0.004, hold: 0.01, decay: 0.24, peak: 0.3 * g, dest, pan });
      this._noise({ t, attack: 0.006, hold: 0.015, decay: 0.3, peak: 0.3 * g, filter: 'lowpass', freq: 760, freqEnd: 180, q: 0.9, dest, pan });
      this._noise({ t, attack: 0.002, hold: 0, decay: 0.12, peak: 0.14 * g, filter: 'bandpass', freq: 1600, q: 0.8, dest, pan });
    } else {
      // Несокрушимые объекты (на всякий случай) — короткий глухой удар.
      this._tone({ type: 'sine', f0: 110, f1: 50, t, attack: 0.003, hold: 0, decay: 0.16, peak: 0.22 * g, dest, pan });
    }
  }

  _onPlayerDamaged(event) {
    if (!this._gate('player_damaged', 70)) return;
    const t = this._now() + 0.002;
    const dest = this._sfxBus;
    const amount = clamp(Number(event && event.amount) || 10, 4, 60);
    const k = 0.75 + clamp(amount / 40, 0, 1) * 0.35;
    // Тревожный низкий удар + две нисходящие «сирены» тревоги.
    this._tone({ type: 'sine', f0: 86, f1: 44, t, attack: 0.004, hold: 0.02, decay: 0.34, peak: 0.42 * k, dest });
    this._noise({ t, attack: 0.004, hold: 0, decay: 0.16, peak: 0.22 * k, filter: 'lowpass', freq: 1100, freqEnd: 300, q: 0.8, dest });
    this._tone({ type: 'sawtooth', f0: 210, f1: 128, t: t + 0.02, attack: 0.015, hold: 0.04, decay: 0.26, peak: 0.14 * k, lp: 620, q: 2, dest });
    this._tone({ type: 'square', f0: 158, f1: 150, t: t + 0.05, attack: 0.01, hold: 0.03, decay: 0.16, peak: 0.06 * k, lp: 700, dest });
    this._tone({ type: 'sawtooth', f0: 188, f1: 118, t: t + 0.2, attack: 0.012, hold: 0.03, decay: 0.2, peak: 0.085 * k, lp: 620, q: 2, dest });
    this._noise({ t: t + 0.02, attack: 0.02, hold: 0, decay: 0.1, peak: 0.09, filter: 'bandpass', freq: 1800, q: 0.9, dest });
  }

  _onPlayerDied() {
    if (!this._gate('player_died', 400)) return;
    const t = this._now() + 0.002;
    const dest = this._sfxBus;
    // Большой взрыв машины (самый громкий звук игры, но с запасом до клиппинга).
    this._tone({ type: 'sine', f0: 126, f1: 26, t, attack: 0.004, hold: 0.04, decay: 1.05, peak: 0.8, dest });
    this._tone({ type: 'triangle', f0: 200, f1: 48, t, attack: 0.004, hold: 0.03, decay: 0.6, peak: 0.4, lp: 800, dest });
    this._noise({ t, attack: 0.006, hold: 0.04, decay: 1.05, peak: 0.6, filter: 'lowpass', freq: 2800, freqEnd: 90, q: 0.8, dest });
    this._noise({ t, attack: 0.002, hold: 0, decay: 0.14, peak: 0.32, filter: 'bandpass', freq: 1100, q: 0.7, dest });
    this._noise({ t: t + 0.08, attack: 0.05, hold: 0, decay: 0.9, peak: 0.12, filter: 'highpass', freq: 2400, q: 0.5, dest });
    // Нисходящий тон.
    this._tone({ type: 'sawtooth', f0: 330, f1: 42, t: t + 0.05, attack: 0.03, hold: 0.12, decay: 1.5, peak: 0.19, lp: 1100, lpEnd: 220, q: 2.5, dest });
    this._tone({ type: 'sine', f0: 220, f1: 36, t: t + 0.05, attack: 0.06, hold: 0.1, decay: 1.5, peak: 0.17, dest });
    // Вторичный выброс.
    this._tone({ type: 'sine', f0: 92, f1: 30, t: t + 0.22, attack: 0.01, hold: 0.02, decay: 0.7, peak: 0.36, dest });
    this._noise({ t: t + 0.22, attack: 0.02, hold: 0, decay: 0.6, peak: 0.24, filter: 'lowpass', freq: 1300, freqEnd: 100, q: 0.7, dest });
  }

  _onGameover() {
    if (!this._gate('gameover', 500)) return;
    const t = this._now() + 0.002;
    const dest = this._sfxBus;
    // Тяжёлый финальный аккорд: низкий удар, дрон и нисходящая фраза (без второго «взрыва»).
    this._tone({ type: 'sine', f0: 86, f1: 34, t, attack: 0.02, hold: 0.08, decay: 1.2, peak: 0.4, dest });
    this._tone({ type: 'sawtooth', f0: midiHz(38), t: t + 0.05, attack: 0.35, hold: 0.9, decay: 1.4, peak: 0.12, lp: 320, lpEnd: 180, q: 1.8, dest });
    [62, 57, 53].forEach((m, i) => {
      this._tone({ type: 'triangle', f0: midiHz(m), t: t + 0.35 + i * 0.42, attack: 0.03, hold: 0.15, decay: 1.0, peak: 0.08, lp: 1400, q: 0.8, dest, pan: i === 0 ? -0.1 : 0.1 });
    });
    this._noise({ t: t + 0.05, attack: 0.4, hold: 0.3, decay: 1.6, peak: 0.045, filter: 'lowpass', freq: 340, q: 0.6, dest });
  }

  _onWaveStart(event) {
    if (!this._gate('wave_start', 120)) return;
    const t = this._now() + 0.002;
    const dest = this._sfxBus;
    if (event.boss) {
      // Тревожный рог + низкий удар + две сирены.
      for (const [m, pk] of [[38, 0.2], [45, 0.15], [50, 0.12]]) {
        this._tone({ type: 'sawtooth', f0: midiHz(m), t, attack: 0.18, hold: 0.55, decay: 1.0, peak: pk, lp: 520, lpEnd: 380, q: 2.2, dest, pan: m === 45 ? 0.15 : -0.1 });
        this._tone({ type: 'sawtooth', f0: midiHz(m), t: t + 0.03, attack: 0.22, hold: 0.5, decay: 1.0, peak: pk * 0.5, lp: 700, detune: 8, dest, pan: m === 45 ? -0.15 : 0.1 });
      }
      this._tone({ type: 'sine', f0: 112, f1: 36, t, attack: 0.008, hold: 0.04, decay: 0.7, peak: 0.55, dest });
      this._noise({ t, attack: 0.02, hold: 0.05, decay: 0.8, peak: 0.22, filter: 'lowpass', freq: 900, freqEnd: 160, q: 0.7, dest });
      for (let i = 0; i < 2; i++) {
        const tt = t + 0.35 + i * 0.62;
        this._tone({ type: 'sawtooth', f0: 240, f1: 410, t: tt, attack: 0.14, hold: 0.14, decay: 0.22, peak: 0.085, lp: 1500, q: 1.6, dest, pan: i ? 0.25 : -0.25 });
        this._tone({ type: 'sawtooth', f0: 360, f1: 615, t: tt, attack: 0.14, hold: 0.14, decay: 0.22, peak: 0.045, lp: 1500, q: 1.6, dest, pan: i ? -0.25 : 0.25 });
      }
      return;
    }
    // Обычная волна: короткий сигнал D3–A3–D4 + том.
    for (const [m, pk, dt] of [[50, 0.13, 0], [57, 0.12, 0.11], [62, 0.16, 0.22]]) {
      this._tone({ type: 'sawtooth', f0: midiHz(m), t: t + dt, attack: 0.025, hold: 0.09, decay: 0.42, peak: pk, lp: 1500, lpEnd: 800, q: 1.8, dest, pan: dt ? 0.12 : -0.12 });
      this._tone({ type: 'triangle', f0: midiHz(m), t: t + dt, attack: 0.02, hold: 0.09, decay: 0.45, peak: pk * 0.6, lp: 2200, dest, pan: dt ? -0.12 : 0.12 });
    }
    this._tone({ type: 'sine', f0: 118, f1: 44, t, attack: 0.006, hold: 0.03, decay: 0.36, peak: 0.4, dest });
    this._noise({ t, attack: 0.02, hold: 0.02, decay: 0.32, peak: 0.12, filter: 'bandpass', freq: 800, freqEnd: 1800, q: 0.8, dest });
    this._noise({ t: t + 0.22, attack: 0.02, hold: 0.02, decay: 0.5, peak: 0.08, filter: 'highpass', freq: 5200, q: 0.6, dest });
  }

  _onWaveClear() {
    if (!this._gate('wave_clear', 300)) return;
    const t = this._now() + 0.002;
    const dest = this._sfxBus;
    // Победная фанфара D–F#–A–D (мажорная пикардийская терция после Dm-боя).
    [62, 66, 69, 74].forEach((m, i) => {
      const tt = t + i * 0.095;
      const p = i % 2 ? 0.2 : -0.2;
      this._tone({ type: 'triangle', f0: midiHz(m), t: tt, attack: 0.015, hold: 0.05, decay: 0.6, peak: 0.14, lp: 2400, dest, pan: p });
      this._tone({ type: 'sawtooth', f0: midiHz(m), t: tt, attack: 0.02, hold: 0.05, decay: 0.4, peak: 0.07, lp: 1300, lpEnd: 900, q: 1.5, dest, pan: p });
    });
    [62, 69, 74, 78].forEach((m, i) => this._tone({ type: 'sine', f0: midiHz(m), t: t + 0.38, attack: 0.03, hold: 0.2, decay: 0.9, peak: i === 0 ? 0.08 : 0.055, dest, pan: i % 2 ? 0.22 : -0.22 }));
    this._noise({ t: t + 0.36, attack: 0.03, hold: 0.05, decay: 0.9, peak: 0.09, filter: 'highpass', freq: 5600, q: 0.6, dest });
    this._tone({ type: 'sine', f0: 128, f1: 48, t, attack: 0.006, hold: 0.03, decay: 0.34, peak: 0.36, dest });
    this._tone({ type: 'sine', f0: 148, f1: 56, t: t + 0.38, attack: 0.006, hold: 0.03, decay: 0.4, peak: 0.28, dest });
  }

  _onUpgradeOffer() {
    if (!this._gate('upgrade_offer', 300)) return;
    const t = this._now() + 0.002;
    const dest = this._sfxBus;
    // Мягкий восходящий звон D–A–C–E (Dm9), приглашающий к выбору.
    [62, 69, 72, 76].forEach((m, i) => {
      const tt = t + i * 0.1;
      const p = i % 2 ? 0.25 : -0.25;
      this._tone({ type: 'sine', f0: midiHz(m), t: tt, attack: 0.03, hold: 0.08, decay: 1.0, peak: 0.11, dest, pan: p });
      this._tone({ type: 'triangle', f0: midiHz(m), t: tt, attack: 0.04, hold: 0.06, decay: 0.7, peak: 0.055, lp: 2400, dest, pan: p });
    });
    this._noise({ t, attack: 0.35, hold: 0, decay: 0.7, peak: 0.045, filter: 'bandpass', freq: 3200, q: 0.6, dest });
    this._tone({ type: 'sine', f0: 1568, t: t + 0.35, attack: 0.02, hold: 0.05, decay: 0.9, peak: 0.035, dest, pan: 0.2 });
  }

  _onUpgradeChosen() {
    if (!this._gate('upgrade_chosen', 150)) return;
    const t = this._now() + 0.002;
    const dest = this._sfxBus;
    // Утвердительный «тук» + восходящее A–D–A–D.
    this._tone({ type: 'sine', f0: 136, f1: 66, t, attack: 0.005, hold: 0.02, decay: 0.22, peak: 0.34, dest });
    this._noise({ t, attack: 0.003, hold: 0, decay: 0.08, peak: 0.14, filter: 'bandpass', freq: 1400, q: 0.8, dest });
    [57, 62, 69, 74].forEach((m, i) => {
      const tt = t + 0.06 + i * 0.08;
      const p = i % 2 ? 0.2 : -0.2;
      this._tone({ type: 'triangle', f0: midiHz(m), t: tt, attack: 0.012, hold: 0.04, decay: 0.42, peak: 0.13, lp: 2400, dest, pan: p });
      this._tone({ type: 'sawtooth', f0: midiHz(m), t: tt, attack: 0.015, hold: 0.03, decay: 0.3, peak: 0.055, lp: 1400, q: 1.6, dest, pan: p });
    });
    this._tone({ type: 'sine', f0: 1174, t: t + 0.36, attack: 0.01, hold: 0.03, decay: 0.55, peak: 0.035, dest, pan: 0.15 });
  }

  _onEnemySpawned(event, game) {
    const t = this._now() + 0.002;
    const sp = this._spatial(event, game, event.boss ? 0.3 : 0.12, event.boss ? 1600 : 1400);
    if (event.boss) {
      if (!this._gate('spawn_boss', 300)) return;
      this._tone({ type: 'sine', f0: 86, f1: 38, t, attack: 0.05, hold: 0.1, decay: 0.7, peak: 0.3 * sp.gain, dest: this._sfxBus, pan: sp.pan });
      this._tone({ type: 'sawtooth', f0: midiHz(38), t, attack: 0.12, hold: 0.25, decay: 0.6, peak: 0.085 * sp.gain, lp: 420, q: 1.8, dest: this._sfxBus, pan: sp.pan });
      return;
    }
    if (!this._gate('enemy_spawned', 70)) return;
    // Тихий сигнал появления.
    this._tone({ type: 'triangle', f0: 560, f1: 440, t, attack: 0.006, hold: 0.01, decay: 0.09, peak: 0.055 * sp.gain, dest: this._sfxBus, pan: sp.pan });
    this._noise({ t, attack: 0.004, hold: 0, decay: 0.05, peak: 0.035 * sp.gain, filter: 'bandpass', freq: 2000, q: 1.2, dest: this._sfxBus, pan: sp.pan });
  }

  _onPickupSpawned(event, game) {
    if (!this._gate('pickup_spawned', 90)) return;
    const t = this._now() + 0.002;
    const sp = this._spatial(event, game, 0.15, 1200);
    this._tone({ type: 'sine', f0: 884, t, attack: 0.01, hold: 0.02, decay: 0.32, peak: 0.05 * sp.gain, dest: this._sfxBus, pan: sp.pan });
    this._tone({ type: 'sine', f0: 1320, t: t + 0.05, attack: 0.01, hold: 0.02, decay: 0.36, peak: 0.035 * sp.gain, dest: this._sfxBus, pan: sp.pan });
  }

  _onPickupCollected(event) {
    if (!this._gate('pickup_collected', 70)) return;
    const t = this._now() + 0.002;
    const dest = this._sfxBus;
    if (event.pickupType === 'rage') {
      // «Ярость»: восходящее арпеджио D–F–A–D–F + разогревающийся низкий гул.
      [62, 65, 69, 74, 77].forEach((m, i) => {
        const tt = t + i * 0.065;
        const p = i % 2 ? 0.25 : -0.25;
        this._tone({ type: 'triangle', f0: midiHz(m), t: tt, attack: 0.008, hold: 0.02, decay: 0.42, peak: 0.16, lp: 2200, dest, pan: p });
        this._tone({ type: 'sawtooth', f0: midiHz(m), t: tt, attack: 0.01, hold: 0.02, decay: 0.24, peak: 0.06, lp: 1300, q: 2, dest, pan: p });
      });
      this._tone({ type: 'sawtooth', f0: 73, f1: 146, t, attack: 0.15, hold: 0.2, decay: 0.5, peak: 0.16, lp: 500, lpEnd: 1100, q: 2.5, dest });
      this._tone({ type: 'sine', f0: 110, f1: 146, t, attack: 0.02, hold: 0.2, decay: 0.55, peak: 0.2, dest });
      return;
    }
    // «Ремонт»: тёплый светлый аккорд F–A–C–F.
    [65, 69, 72, 77].forEach((m, i) => {
      const tt = t + i * 0.055;
      const p = i % 2 ? 0.22 : -0.22;
      this._tone({ type: 'triangle', f0: midiHz(m), t: tt, attack: 0.012, hold: 0.05, decay: 0.62, peak: 0.12, lp: 2400, dest, pan: p });
      this._tone({ type: 'sine', f0: midiHz(m), t: tt, attack: 0.02, hold: 0.06, decay: 0.7, peak: 0.07, dest, pan: p });
    });
    this._tone({ type: 'sine', f0: 142, f1: 88, t, attack: 0.006, hold: 0.03, decay: 0.2, peak: 0.2, dest });
    this._tone({ type: 'sine', f0: 1568, t: t + 0.2, attack: 0.01, hold: 0.03, decay: 0.5, peak: 0.03, dest });
  }

  _onSmokeUsed() {
    if (!this._gate('smoke_used', 140)) return;
    const t = this._now() + 0.002;
    const dest = this._sfxBus;
    // Шипение: два шумовых слоя + мягкий «пых».
    this._noise({ t, attack: 0.04, hold: 0.05, decay: 0.8, peak: 0.2, filter: 'bandpass', freq: 4200, freqEnd: 2300, q: 0.6, dest, pan: 0.15 });
    this._noise({ t: t + 0.02, attack: 0.03, hold: 0.05, decay: 0.55, peak: 0.14, filter: 'lowpass', freq: 900, freqEnd: 320, q: 0.7, dest, pan: -0.1 });
    this._tone({ type: 'sine', f0: 130, f1: 62, t, attack: 0.01, hold: 0.02, decay: 0.2, peak: 0.18, dest });
    this._tone({ type: 'triangle', f0: 640, f1: 360, t, attack: 0.02, hold: 0.02, decay: 0.14, peak: 0.04, lp: 2000, dest, pan: 0.2 });
  }

  _onBossPhase(event, game) {
    if (!this._gate('boss_phase', 180)) return;
    const t = this._now() + 0.002;
    const dest = this._sfxBus;
    const sp = this._spatial(event, game, 0.55, 1800);
    const g = sp.gain;
    const pan = sp.pan;
    const enraged = event.phase === 'enraged';
    this._tone({ type: 'sine', f0: 128, f1: 36, t, attack: 0.006, hold: 0.03, decay: enraged ? 0.7 : 0.5, peak: enraged ? 0.52 : 0.42, dest, pan });
    this._tone({ type: 'sawtooth', f0: midiHz(38), t, attack: 0.02, hold: 0.16, decay: 0.75, peak: 0.2 * g, lp: 520, q: 2, dest, pan });
    this._tone({ type: 'sawtooth', f0: midiHz(39), f1: midiHz(38), t, attack: 0.02, hold: 0.16, decay: 0.75, peak: 0.14 * g, lp: 560, q: 2, dest, pan });
    this._noise({ t, attack: 0.01, hold: 0.03, decay: 0.3, peak: 0.2 * g, filter: 'bandpass', freq: 420, q: 0.7, dest, pan });
    this._tone({ type: 'triangle', f0: 330, f1: 180, t: t + 0.01, attack: 0.002, hold: 0, decay: 0.2, peak: 0.06 * g, lp: 2200, dest, pan });
    if (enraged) {
      // «Ярость»: рычащий подъём и две тревожные высокие ноты.
      this._tone({ type: 'sawtooth', f0: 56, f1: 92, t, attack: 0.25, hold: 0.5, decay: 0.8, peak: 0.24 * g, lp: 460, lpEnd: 900, q: 3, dest, pan });
      for (let i = 0; i < 2; i++) {
        this._tone({ type: 'square', f0: 452, f1: 410, t: t + 0.16 + i * 0.26, attack: 0.01, hold: 0.06, decay: 0.2, peak: 0.055 * g, lp: 1500, dest, pan: pan + (i ? 0.2 : -0.2) });
      }
    }
  }

  _onBossCharge(event, game) {
    if (!this._gate('boss_charge', 180)) return;
    if (!this._ready || !this._ctx) return;
    const ctx = this._ctx;
    const t = this._now() + 0.002;
    const dur = clamp(Number(event && event.duration) || 0.95, 0.35, 2.5);
    const sp = this._spatial(event, game, 0.45, 1800);
    const dest = this._sfxBus;
    const peak = 0.24 * sp.gain;
    const attack = Math.min(0.18, dur * 0.25);
    const release = Math.min(0.12, dur * 0.2);
    const end = t + dur + 0.04;

    // Нарастающая сирена: два пилообразных голоса + тремоло + раскрывающийся фильтр.
    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, t);
    env.gain.linearRampToValueAtTime(peak, t + attack);
    env.gain.setValueAtTime(peak, t + Math.max(attack, dur - release));
    env.gain.linearRampToValueAtTime(0.0001, end);

    const trem = ctx.createGain();
    trem.gain.value = 0.7;
    const lfo = ctx.createOscillator();
    lfo.type = 'sine';
    lfo.frequency.setValueAtTime(7, t);
    lfo.frequency.linearRampToValueAtTime(11, t + dur);
    const lfoGain = ctx.createGain();
    lfoGain.gain.value = 0.3;
    lfo.connect(lfoGain);
    lfoGain.connect(trem.gain);

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.Q.value = 1.6;
    filter.frequency.setValueAtTime(520, t);
    filter.frequency.exponentialRampToValueAtTime(2400, t + dur);

    const oscA = ctx.createOscillator();
    oscA.type = 'sawtooth';
    oscA.frequency.setValueAtTime(150, t);
    oscA.frequency.exponentialRampToValueAtTime(520, t + dur);
    const gainA = ctx.createGain();
    gainA.gain.value = 0.55;

    const oscB = ctx.createOscillator();
    oscB.type = 'sawtooth';
    oscB.frequency.setValueAtTime(225, t);
    oscB.frequency.exponentialRampToValueAtTime(782, t + dur);
    oscB.detune.value = 6;
    const gainB = ctx.createGain();
    gainB.gain.value = 0.3;

    oscA.connect(gainA);
    gainA.connect(filter);
    oscB.connect(gainB);
    gainB.connect(filter);
    filter.connect(trem);
    trem.connect(env);
    this._route(env, dest, sp.pan);

    for (const node of [oscA, oscB, lfo]) {
      node.start(t);
      node.stop(end + 0.02);
      this._track(node);
    }

    // Воздушный «всос» и низкий пульс, учащающийся к залпу.
    this._noise({ t, attack: dur * 0.8, hold: 0, decay: dur * 0.35, peak: 0.11 * sp.gain, filter: 'bandpass', freq: 380, freqEnd: 2600, q: 0.9, dest, pan: sp.pan });
    const pulses = clamp(Math.round(dur / 0.19), 2, 7);
    for (let i = 0; i < pulses; i++) {
      const tt = t + (i / pulses) * dur;
      const k = 0.35 + 0.65 * (i / Math.max(1, pulses - 1));
      this._tone({ type: 'sine', f0: 82, f1: 46, t: tt, attack: 0.008, hold: 0.012, decay: 0.13, peak: 0.3 * k * sp.gain, dest, pan: sp.pan });
    }
  }

  _onBossVolley(event, game) {
    if (!this._gate('boss_volley', 100)) return;
    const t = this._now() + 0.002;
    const dest = this._sfxBus;
    const sp = this._spatial(event, game, 0.5, 1700);
    const g = sp.gain;
    const pan = sp.pan;
    const count = clamp(Math.round(Number(event && event.count) || 12), 4, 24);
    this._tone({ type: 'sine', f0: 118, f1: 30, t, attack: 0.004, hold: 0.03, decay: 0.5, peak: 0.56 * g, dest, pan });
    this._tone({ type: 'triangle', f0: 200, f1: 50, t, attack: 0.004, hold: 0.02, decay: 0.34, peak: 0.28 * g, lp: 900, dest, pan });
    this._noise({ t, attack: 0.005, hold: 0.02, decay: 0.42, peak: 0.42 * g, filter: 'lowpass', freq: 2200, freqEnd: 110, q: 0.8, dest, pan });
    this._noise({ t, attack: 0.002, hold: 0, decay: 0.1, peak: 0.22 * g, filter: 'bandpass', freq: 1000, q: 0.7, dest, pan });
    this._noise({ t: t + 0.02, attack: 0.03, hold: 0.05, decay: 0.3, peak: 0.12 * g, filter: 'bandpass', freq: 600, freqEnd: 2400, q: 0.8, dest, pan });
    this._tone({ type: 'sawtooth', f0: 420, f1: 130, t: t + 0.02, attack: 0.01, hold: 0.03, decay: 0.28, peak: 0.08 * g, lp: 1400, q: 1.5, dest, pan });
    const flutter = clamp(Math.round(count / 4), 1, 4);
    for (let i = 1; i < flutter; i++) {
      this._tone({ type: 'sine', f0: 96 - i * 8, f1: 42, t: t + i * 0.045, attack: 0.004, hold: 0.01, decay: 0.22, peak: 0.16 * g, dest, pan });
    }
  }

  _onComboReset(event) {
    if (event && event.reason === 'damage') return; // уже озвучено player_damaged
    if (!this._gate('combo_reset', 200)) return;
    const t = this._now() + 0.002;
    this._tone({ type: 'sine', f0: 320, f1: 180, t, attack: 0.01, hold: 0.02, decay: 0.16, peak: 0.05, dest: this._sfxBus, pan: -0.1 });
  }

  /* ====================================================================== */
  /*  SFX: интерфейс и точечные звуки                                       */
  /* ====================================================================== */

  play(name) {
    if (!this._canSfx() || typeof name !== 'string') return;
    if (!this._offline && this._ctx.state !== 'running') return;
    this._stats.ui++;
    try {
      const t = this._now() + 0.002;
      const dest = this._sfxBus;
      switch (name) {
        case 'ui_click':
          if (!this._gate('ui_click', 22)) return;
          this._tone({ type: 'sine', f0: 560, f1: 400, t, attack: 0.003, hold: 0, decay: 0.055, peak: 0.16, dest });
          this._tone({ type: 'triangle', f0: 210, f1: 150, t, attack: 0.003, hold: 0, decay: 0.035, peak: 0.1, dest });
          this._noise({ t, attack: 0.001, hold: 0, decay: 0.022, peak: 0.09, filter: 'bandpass', freq: 2600, q: 1.1, dest });
          break;
        case 'ui_hover':
          if (!this._gate('ui_hover', 34)) return;
          this._tone({ type: 'sine', f0: 980, f1: 900, t, attack: 0.004, hold: 0, decay: 0.04, peak: 0.045, dest, pan: 0.08 });
          this._noise({ t, attack: 0.001, hold: 0, decay: 0.012, peak: 0.022, filter: 'bandpass', freq: 3600, q: 1, dest });
          break;
        case 'ui_back':
          if (!this._gate('ui_back', 30)) return;
          this._tone({ type: 'sine', f0: 430, f1: 250, t, attack: 0.004, hold: 0, decay: 0.12, peak: 0.13, dest });
          this._tone({ type: 'triangle', f0: 220, f1: 150, t, attack: 0.004, hold: 0, decay: 0.08, peak: 0.07, dest });
          this._noise({ t, attack: 0.001, hold: 0, decay: 0.02, peak: 0.05, filter: 'bandpass', freq: 2000, q: 1, dest });
          break;
        case 'ui_toggle':
          if (!this._gate('ui_toggle', 30)) return;
          this._tone({ type: 'sine', f0: 720, f1: 640, t, attack: 0.003, hold: 0, decay: 0.045, peak: 0.14, dest, pan: -0.1 });
          this._noise({ t, attack: 0.001, hold: 0, decay: 0.015, peak: 0.06, filter: 'bandpass', freq: 2800, q: 1, dest });
          this._tone({ type: 'sine', f0: 940, f1: 860, t: t + 0.055, attack: 0.003, hold: 0, decay: 0.05, peak: 0.14, dest, pan: 0.1 });
          this._noise({ t: t + 0.055, attack: 0.001, hold: 0, decay: 0.015, peak: 0.06, filter: 'bandpass', freq: 3200, q: 1, dest });
          break;
        case 'ui_start': {
          if (!this._gate('ui_start', 250)) return;
          this._tone({ type: 'sine', f0: 130, f1: 44, t, attack: 0.005, hold: 0.03, decay: 0.42, peak: 0.42, dest });
          [50, 57, 62, 65].forEach((m, i) => {
            const p = i % 2 ? 0.2 : -0.2;
            this._tone({ type: 'sawtooth', f0: midiHz(m), t: t + 0.04, attack: 0.04, hold: 0.22, decay: 0.7, peak: 0.11, lp: 1700, lpEnd: 900, q: 1.6, dest, pan: p });
            this._tone({ type: 'triangle', f0: midiHz(m), t: t + 0.04, attack: 0.03, hold: 0.22, decay: 0.75, peak: 0.09, lp: 2400, dest, pan: -p });
          });
          this._noise({ t: t + 0.02, attack: 0.26, hold: 0.03, decay: 0.34, peak: 0.12, filter: 'bandpass', freq: 500, freqEnd: 3000, q: 0.8, dest });
          [74, 81].forEach((m, i) => this._tone({ type: 'sine', f0: midiHz(m), t: t + 0.32 + i * 0.07, attack: 0.01, hold: 0.05, decay: 0.65, peak: 0.075, dest, pan: i ? 0.2 : -0.2 }));
          break;
        }
        case 'ui_error':
          if (!this._gate('ui_error', 120)) return;
          for (let i = 0; i < 2; i++) {
            const tt = t + i * 0.15;
            this._tone({ type: 'square', f0: 142, f1: 112, t: tt, attack: 0.008, hold: 0.05, decay: 0.09, peak: 0.11, lp: 520, q: 1.2, dest });
            this._tone({ type: 'sine', f0: 82, f1: 66, t: tt, attack: 0.008, hold: 0.04, decay: 0.1, peak: 0.15, dest });
          }
          break;
        case 'record': {
          if (!this._gate('record', 500)) return;
          // Новый рекорд: светлая D-мажорная фанфара с шиммером.
          [74, 78, 81, 86, 90].forEach((m, i) => {
            const tt = t + i * 0.085;
            const p = i % 2 ? 0.28 : -0.28;
            this._tone({ type: 'triangle', f0: midiHz(m), t: tt, attack: 0.01, hold: 0.05, decay: 0.75, peak: 0.13, lp: 3200, dest, pan: p });
            this._tone({ type: 'sine', f0: midiHz(m), t: tt, attack: 0.012, hold: 0.06, decay: 0.85, peak: 0.085, dest, pan: p });
            this._tone({ type: 'sawtooth', f0: midiHz(m - 12), t: tt, attack: 0.015, hold: 0.05, decay: 0.5, peak: 0.045, lp: 1600, q: 1.4, dest, pan: -p });
          });
          [62, 66, 69, 74].forEach((m, i) => this._tone({ type: 'sawtooth', f0: midiHz(m), t: t + 0.36, attack: 0.05, hold: 0.35, decay: 0.9, peak: 0.07, lp: 1500, lpEnd: 700, q: 1.4, dest, pan: i % 2 ? 0.22 : -0.22 }));
          this._tone({ type: 'sine', f0: 138, f1: 52, t, attack: 0.005, hold: 0.03, decay: 0.38, peak: 0.34, dest });
          this._noise({ t: t + 0.34, attack: 0.04, hold: 0.08, decay: 1.0, peak: 0.075, filter: 'highpass', freq: 5800, q: 0.6, dest });
          break;
        }
        default: break;
      }
    } catch (error) { /* звук не должен ломать интерфейс */ }
  }
}

export default AudioEngine;
