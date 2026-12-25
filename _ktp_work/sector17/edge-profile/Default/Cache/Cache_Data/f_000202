/**
 * «СЕКТОР 17: Эхо Гелиоса» — процедурный звук и музыка.
 *
 * ES-модуль. Экспорт: class AudioEngine (строгий API по CONTRACT §9).
 *
 *   const audio = new AudioEngine();
 *   await audio.unlock();                 // только после жеста пользователя
 *   audio.setVolumes({ master, music, sfx });
 *   audio.setScene('title' | 'explore' | 'combat' | 'emission' | 'ending' | 'menu');
 *   audio.update(dt, { threat, radiation, hp, anomalyNear, emissionPhase, timeOfDay, weather });
 *   audio.play(name, opts);               // opts: { volume, pan, pitch, rate, delay, duration, surface, on, reverb, force }
 *   audio.startMusic(scene); audio.stopMusic();
 *   audio.setMuted(bool);
 *
 * Всё синтезируется на лету через Web Audio API: осцилляторы, процедурные
 * шумовые буферы (white / pink / brown), биквады, огибающие, задержка и
 * процедурный свёрточный реверб. Никаких внешних файлов, сэмплов, CDN и
 * сетевых запросов. AudioContext создаётся лениво — только в unlock().
 *
 * Устойчивость: любой публичный метод обёрнут в try/catch, повторные вызовы
 * безопасны, отсутствие AudioContext не ломает игру (звук просто молчит).
 *
 * Дополнительно (не входит в обязательный контракт, но полезно):
 *   getDebugState()  — снимок состояния для стенда/QA;
 *   dispose()        — остановить всё и закрыть контекст.
 *
 * Особенности SFX:
 *   - rain — управляемый луп фонового дождя:
 *       audio.play('rain')                 — включить (погода/сцена управляют громкостью);
 *       audio.play('rain', { on: false })  — выключить; { volume } — множитель.
 *     Дождь также включается сам по сцене/погоде (title, weather rain/storm/fog).
 *   - artifact_hum / helicopter — по умолчанию короткий одиночный звук
 *     (гул 1.6 с / пролёт 3 с); { on: true } или { loop: true } — управляемый луп,
 *     { on: false } — остановить луп.
 *   - reload принимает { duration } — щелчки растягиваются под время перезарядки;
 *   - footstep принимает { surface: 'asphalt'|'grass'|'gravel'|'metal'|'water' };
 *   - radio_static принимает { duration };
 *   - pitch/rate (0.5..2) сдвигает тон, pan (-1..1) — панораму, volume 0..2 — громкость.
 */

/* ========================================================================== */
/*  Константы и утилиты                                                       */
/* ========================================================================== */

const MAX_SFX = 10;             // одновременных SFX (без лупов и эмбиента)
const MUSIC_BUS_SCALE = 0.95;   // музыка тише SFX (при дефолтных настройках игры music=0.55)
const SFX_BUS_SCALE = 0.92;
const MASTER_SCALE = 0.9;
const NOISE_SECONDS = 2.5;
const REVERB_SECONDS = 2.8;
const REVERB_ENERGY = 2.2;
const LOOKAHEAD = 0.24;
const SCHED_INTERVAL_MS = 55;

const MUSIC_NAMES = ['title', 'explore', 'combat', 'emission', 'ending', 'menu'];

// Коды TERRAIN из world.js (0..12) → характер шага; плюс строковые алиасы.
// game.js передаёт в footstep числовой код terrainAt(), поэтому поддерживаем оба вида.
const TERRAIN_SURFACE = ['grass', 'grass', 'dirt', 'gravel', 'asphalt', 'concrete', 'water', 'mud', 'mud', 'rock', 'gravel', 'gravel', 'metal'];
const SURFACE_ALIASES = {
  grass: 'grass', forest: 'grass', bush: 'grass', moss: 'grass',
  dirt: 'dirt', soil: 'dirt', gravel: 'gravel', ash: 'gravel', cracked: 'gravel', sand: 'gravel',
  asphalt: 'asphalt', road: 'asphalt', concrete: 'concrete', stone: 'concrete', floor: 'concrete',
  water: 'water', puddle: 'water', mud: 'mud', swamp: 'mud', bog: 'mud',
  rock: 'rock', metal: 'metal', bridge: 'metal', steel: 'metal', iron: 'metal',
};

function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }
function numOr(v, d) { const n = +v; return Number.isFinite(n) ? n : d; }
function rand(a, b) { return a + Math.random() * (b - a); }
function midiToFreq(m) { return 440 * Math.pow(2, (m - 69) / 12); }
function pick(arr) { return arr[(Math.random() * arr.length) | 0]; }

/** Промис с таймаутом: некоторые браузеры «подвешивают» resume() без жеста. */
function withTimeout(promise, ms, fallback) {
  return new Promise((resolve) => {
    let done = false;
    const to = setTimeout(() => { if (!done) { done = true; resolve(fallback); } }, ms);
    Promise.resolve(promise).then(
      (v) => { if (!done) { done = true; clearTimeout(to); resolve(v); } },
      () => { if (!done) { done = true; clearTimeout(to); resolve(fallback); } },
    );
  });
}

function getAudioContextCtor() {
  try {
    return globalThis.AudioContext || globalThis.webkitAudioContext || null;
  } catch (_) {
    return null;
  }
}

/* ========================================================================== */
/*  Процедурные буферы: шум и импульсный отклик реверба                       */
/* ========================================================================== */

/** Шумовой буфер (стерео, декореллированные каналы). kind: white|pink|brown */
function makeNoise(ctx, kind, seconds) {
  const sr = ctx.sampleRate || 44100;
  const len = Math.max(256, Math.floor(sr * seconds));
  const buf = ctx.createBuffer(2, len, sr);
  for (let ch = 0; ch < 2; ch++) {
    const d = buf.getChannelData(ch);
    if (kind === 'white') {
      for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    } else if (kind === 'pink') {
      // Paul Kellet: аппроксимация розового шума
      let b0 = 0, b1 = 0, b2 = 0;
      for (let i = 0; i < len; i++) {
        const w = Math.random() * 2 - 1;
        b0 = 0.99765 * b0 + w * 0.0990460;
        b1 = 0.96300 * b1 + w * 0.2965164;
        b2 = 0.57000 * b2 + w * 1.0526913;
        d[i] = clamp((b0 + b1 + b2 + w * 0.1848) * 0.18, -1, 1);
      }
    } else {
      // Брауновский шум: интегратор с утечкой
      let last = 0;
      for (let i = 0; i < len; i++) {
        const w = Math.random() * 2 - 1;
        last = (last + 0.02 * w) / 1.02;
        d[i] = clamp(last * 3.2, -1, 1);
      }
    }
  }
  return buf;
}

/**
 * Процедурный импульсный отклик для ConvolverNode: затухающий
 * низко-отфильтрованный шум, нормированный по энергии (|H| ≈ const).
 */
function makeReverbIR(ctx, seconds, decay, damp) {
  const sr = ctx.sampleRate || 44100;
  const len = Math.max(512, Math.floor(sr * seconds));
  const buf = ctx.createBuffer(2, len, sr);
  const attackSamples = Math.max(1, Math.floor(sr * 0.008));
  for (let ch = 0; ch < 2; ch++) {
    const d = buf.getChannelData(ch);
    let lp = 0;
    let energy = 0;
    for (let i = 0; i < len; i++) {
      const x = i / len;
      const env = Math.pow(1 - x, decay);
      const n = Math.random() * 2 - 1;
      lp += damp * (n - lp);
      const pre = i < attackSamples ? i / attackSamples : 1;
      const s = lp * env * pre;
      d[i] = s;
      energy += s * s;
    }
    const scale = energy > 1e-9 ? Math.sqrt(REVERB_ENERGY / energy) : 0.01;
    for (let i = 0; i < len; i++) d[i] *= scale;
  }
  return buf;
}

/* ========================================================================== */
/*  Низкоуровневый синтез: огибающие, тон, шум, LFO                           */
/* ========================================================================== */

/**
 * sink — точка маршрутизации:
 *   { ctx, dest, sendDest?, delayDest?, bufs?, voices? }
 * Для SFX: dest = голосовой gain (он сам роутится в sfxBus и реверб-посыл).
 * Для музыки: dest = шина сцены, sendDest = посыл сцены в реверб,
 *             delayDest = вход сценовой задержки, voices = трекер остановки.
 */

function trackStop(sink, fn) {
  if (!sink || !sink.voices) return;
  try { sink.voices.push(fn); } catch (_) {}
}
function untrackStop(sink, fn) {
  if (!sink || !sink.voices || !fn) return;
  try {
    const i = sink.voices.indexOf(fn);
    if (i >= 0) sink.voices.splice(i, 1);
  } catch (_) {}
}

/** Огибающая: attack -> (hold/sustain -> release) либо экспоненциальный спад. */
function applyEnv(param, t0, dur, peak, attack, release, sustain) {
  const p = Math.max(0.0002, peak);
  const total = Math.max(0.02, dur);
  const a = Math.max(0.0015, Math.min(attack != null ? attack : 0.004, total * 0.6));
  try {
    param.setValueAtTime(0.0001, t0);
    param.exponentialRampToValueAtTime(p, t0 + a);
    if (release != null && release > 0) {
      const r = Math.max(0.008, Math.min(release, Math.max(0.008, total - a - 0.008)));
      const holdT = t0 + Math.max(a + 0.003, total - r);
      const s = sustain != null ? sustain : 1;
      if (s < 0.999) param.exponentialRampToValueAtTime(Math.max(0.0002, p * s), holdT);
      else param.setValueAtTime(p, holdT);
      param.exponentialRampToValueAtTime(0.0001, t0 + total);
    } else {
      param.exponentialRampToValueAtTime(0.0001, t0 + total);
    }
  } catch (_) {
    try { param.value = p; } catch (__) {}
  }
}

/** Плавное изменение параметра (громкости и т.п.) без щелчков. */
function glide(param, target, ctx, tau) {
  try {
    const now = ctx.currentTime;
    if (typeof param.cancelScheduledValues === 'function') param.cancelScheduledValues(now);
    if (typeof param.setTargetAtTime === 'function') param.setTargetAtTime(target, now, Math.max(0.008, tau));
    else param.value = target;
  } catch (_) {
    try { param.value = target; } catch (__) {}
  }
}

/**
 * Кривая мягкого ограничителя: линейна до 0.7, дальше плавно загибается
 * к 0.95. Гарантирует отсутствие цифрового клиппинга на выходе даже при
 * максимальных громкостях и пачке громких SFX.
 */
function makeSoftClipCurve(n, knee, ceil) {
  const size = n || 2049;
  const k = knee != null ? knee : 0.7;
  const c = ceil != null ? ceil : 0.95;
  const curve = new Float32Array(size);
  for (let i = 0; i < size; i++) {
    const x = (i / (size - 1)) * 2 - 1;
    const a = Math.abs(x);
    let y;
    if (a <= k) y = a;
    else y = k + (c - k) * Math.tanh((a - k) / (c - k));
    curve[i] = x < 0 ? -y : y;
  }
  return curve;
}

/** LFO на AudioParam (вибрато частоты, дыхание фильтра). */
function attachLfo(ctx, param, rate, depth, t0, end, sink) {
  try {
    if (!(rate > 0) || !(depth > 0)) return;
    const lfo = ctx.createOscillator();
    lfo.type = 'sine';
    lfo.frequency.value = rate;
    const lg = ctx.createGain();
    lg.gain.value = depth;
    lfo.connect(lg);
    lg.connect(param);
    lfo.start(t0);
    lfo.stop(end + 0.08);
    const stop = () => { try { lfo.stop(); } catch (_) {} };
    trackStop(sink, stop);
    lfo.onended = () => {
      untrackStop(sink, stop);
      try { lfo.disconnect(); } catch (_) {}
      try { lg.disconnect(); } catch (_) {}
    };
  } catch (_) {}
}

/**
 * Тон с полной огибающей. Параметры:
 *  type, freq, freqEnd, freqTime, freqCurve, dur, gain, attack, release, sustain,
 *  detune, filterFreq, filterEnd, filterType, filterQ, filterWhen,
 *  filterLfoRate, filterLfoDepth, vibratoRate, vibratoDepth,
 *  send (доля в sendDest), delay (доля в delayDest), pitch (множитель высоты), when.
 */
function tone(sink, time, o = {}) {
  const ctx = sink.ctx;
  const p = o.pitch != null && o.pitch > 0 ? o.pitch : 1;
  const dur = Math.max(0.02, o.dur != null ? o.dur : 0.2);
  const t0 = time + (o.when || 0);
  const end = t0 + dur;
  const gain = Math.max(0.0002, o.gain != null ? o.gain : 0.2);
  const osc = ctx.createOscillator();
  osc.type = o.type || 'sine';
  const f0 = Math.max(8, (o.freq != null ? o.freq : 440) * p);
  osc.frequency.setValueAtTime(f0, t0);
  if (o.freqEnd != null) {
    const f1 = Math.max(8, o.freqEnd * p);
    const ft = t0 + (o.freqTime != null ? o.freqTime : dur);
    if (o.freqCurve === 'lin') osc.frequency.linearRampToValueAtTime(f1, ft);
    else osc.frequency.exponentialRampToValueAtTime(f1, ft);
  }
  if (o.detune) { try { osc.detune.setValueAtTime(o.detune, t0); } catch (_) {} }

  let node = osc;
  let filter = null;
  if (o.filterFreq != null) {
    filter = ctx.createBiquadFilter();
    filter.type = o.filterType || 'lowpass';
    filter.Q.value = o.filterQ != null ? o.filterQ : 0.7;
    filter.frequency.setValueAtTime(Math.max(20, o.filterFreq * p), t0);
    if (o.filterEnd != null) {
      const fw = t0 + (o.filterWhen != null ? o.filterWhen : dur);
      filter.frequency.exponentialRampToValueAtTime(Math.max(20, o.filterEnd * p), fw);
    }
    if (o.filterLfoRate > 0 && o.filterLfoDepth > 0) {
      attachLfo(ctx, filter.frequency, o.filterLfoRate, o.filterLfoDepth, t0, end, sink);
    }
    osc.connect(filter);
    node = filter;
  }

  const g = ctx.createGain();
  applyEnv(g.gain, t0, dur, gain, o.attack != null ? o.attack : 0.004,
    o.release != null ? o.release : null, o.sustain != null ? o.sustain : 1);
  node.connect(g);
  g.connect(sink.dest);
  const extra = [];
  if (o.send > 0 && sink.sendDest) {
    const sg = ctx.createGain();
    sg.gain.value = o.send;
    g.connect(sg);
    sg.connect(sink.sendDest);
    extra.push(sg);
  }
  if (o.delay > 0 && sink.delayDest) {
    const dg = ctx.createGain();
    dg.gain.value = o.delay;
    g.connect(dg);
    dg.connect(sink.delayDest);
    extra.push(dg);
  }
  if (o.vibratoRate > 0 && o.vibratoDepth > 0) {
    attachLfo(ctx, osc.frequency, o.vibratoRate, o.vibratoDepth, t0, end, sink);
  }

  osc.start(t0);
  try { osc.stop(end + 0.06); } catch (_) {}
  const stop = () => { try { osc.stop(); } catch (_) {} };
  trackStop(sink, stop);
  osc.onended = () => {
    untrackStop(sink, stop);
    try { osc.disconnect(); } catch (_) {}
    if (filter) { try { filter.disconnect(); } catch (_) {} }
    try { g.disconnect(); } catch (_) {}
    for (const x of extra) { try { x.disconnect(); } catch (_) {} }
  };
  return { osc, gain: g, filter };
}

/**
 * Шумовой всплеск/свип. Параметры:
 *  type (white|pink|brown), dur, gain, attack, release, sustain, when, pitch,
 *  filterType, filterFreq, filterEnd, filterQ, filterWhen,
 *  filterLfoRate, filterLfoDepth, send, delay, offset, rate.
 */
function noiseBurst(sink, time, o = {}) {
  const ctx = sink.ctx;
  const p = o.pitch != null && o.pitch > 0 ? o.pitch : 1;
  const buf = sink.bufs && sink.bufs[o.type || 'white'];
  if (!buf) return null;
  const dur = Math.max(0.02, o.dur != null ? o.dur : 0.2);
  const t0 = time + (o.when || 0);
  const end = t0 + dur;
  const gain = Math.max(0.0002, o.gain != null ? o.gain : 0.2);
  const src = ctx.createBufferSource();
  src.buffer = buf;
  src.loop = true;
  if (o.rate) { try { src.playbackRate.value = o.rate; } catch (_) {} }

  let node = src;
  let filter = null;
  if (o.filterFreq != null) {
    filter = ctx.createBiquadFilter();
    filter.type = o.filterType || 'lowpass';
    filter.Q.value = o.filterQ != null ? o.filterQ : 0.8;
    filter.frequency.setValueAtTime(Math.max(20, o.filterFreq * p), t0);
    if (o.filterEnd != null) {
      const fw = t0 + (o.filterWhen != null ? o.filterWhen : dur);
      filter.frequency.exponentialRampToValueAtTime(Math.max(20, o.filterEnd * p), fw);
    }
    if (o.filterLfoRate > 0 && o.filterLfoDepth > 0) {
      attachLfo(ctx, filter.frequency, o.filterLfoRate, o.filterLfoDepth, t0, end, sink);
    }
    src.connect(filter);
    node = filter;
  }

  const g = ctx.createGain();
  applyEnv(g.gain, t0, dur, gain, o.attack != null ? o.attack : 0.003,
    o.release != null ? o.release : null, o.sustain != null ? o.sustain : 1);
  node.connect(g);
  g.connect(sink.dest);
  const extra = [];
  if (o.send > 0 && sink.sendDest) {
    const sg = ctx.createGain();
    sg.gain.value = o.send;
    g.connect(sg);
    sg.connect(sink.sendDest);
    extra.push(sg);
  }
  if (o.delay > 0 && sink.delayDest) {
    const dg = ctx.createGain();
    dg.gain.value = o.delay;
    g.connect(dg);
    dg.connect(sink.delayDest);
    extra.push(dg);
  }

  const off = o.offset != null ? o.offset : Math.random() * Math.max(0, buf.duration - 0.05);
  try { src.start(t0, off); } catch (_) { try { src.start(t0); } catch (__) {} }
  try { src.stop(end + 0.06); } catch (_) {}
  const stop = () => { try { src.stop(); } catch (_) {} };
  trackStop(sink, stop);
  src.onended = () => {
    untrackStop(sink, stop);
    try { src.disconnect(); } catch (_) {}
    if (filter) { try { filter.disconnect(); } catch (_) {} }
    try { g.disconnect(); } catch (_) {}
    for (const x of extra) { try { x.disconnect(); } catch (_) {} }
  };
  return { src, gain: g, filter };
}

/* ========================================================================== */
/*  SFX: таблица синтеза (имя -> функция + метаданные)                        */
/* ========================================================================== */

const SFX_DEFS = {

  /* ---------------------------- UI / интерфейс --------------------------- */

  ui_hover: {
    gain: 0.6, reverb: 0.04, cd: 0.035, dur: 0.1, prio: 0,
    fn(v) {
      const t = v.t, P = v.pitch;
      tone(v.sink, t, { type: 'sine', freq: 1380, freqEnd: 1780, dur: 0.05, gain: 0.075, attack: 0.003, pitch: P });
      noiseBurst(v.sink, t, { type: 'white', dur: 0.035, gain: 0.03, filterType: 'highpass', filterFreq: 4200, attack: 0.002, pitch: P });
    },
  },

  ui_click: {
    gain: 0.9, reverb: 0.05, cd: 0.03, dur: 0.12, prio: 0,
    fn(v) {
      const t = v.t, P = v.pitch;
      tone(v.sink, t, { type: 'triangle', freq: 780, freqEnd: 430, dur: 0.065, gain: 0.17, attack: 0.002, pitch: P });
      tone(v.sink, t, { type: 'sine', freq: 1740, freqEnd: 1200, dur: 0.03, gain: 0.06, attack: 0.001, pitch: P });
      noiseBurst(v.sink, t, { type: 'white', dur: 0.03, gain: 0.06, filterType: 'bandpass', filterFreq: 2600, filterQ: 0.9, attack: 0.001, pitch: P });
    },
  },

  ui_open: {
    gain: 0.78, reverb: 0.16, cd: 0.05, dur: 0.32, prio: 0,
    fn(v) {
      const t = v.t, P = v.pitch;
      tone(v.sink, t, { type: 'sine', freq: 380, freqEnd: 620, dur: 0.18, gain: 0.12, attack: 0.012, release: 0.06, pitch: P, send: 0.2 });
      tone(v.sink, t + 0.02, { type: 'sine', freq: 760, freqEnd: 940, dur: 0.16, gain: 0.045, attack: 0.012, release: 0.06, pitch: P, send: 0.25 });
      noiseBurst(v.sink, t, { type: 'white', dur: 0.14, gain: 0.03, filterType: 'highpass', filterFreq: 1900, attack: 0.02, release: 0.06, pitch: P });
    },
  },

  ui_close: {
    gain: 0.85, reverb: 0.12, cd: 0.05, dur: 0.26, prio: 0,
    fn(v) {
      const t = v.t, P = v.pitch;
      tone(v.sink, t, { type: 'sine', freq: 660, freqEnd: 330, dur: 0.16, gain: 0.11, attack: 0.008, release: 0.05, pitch: P, send: 0.18 });
      noiseBurst(v.sink, t, { type: 'white', dur: 0.1, gain: 0.035, filterType: 'bandpass', filterFreq: 1400, filterQ: 0.8, attack: 0.01, release: 0.04, pitch: P });
    },
  },

  ui_confirm: {
    gain: 0.82, reverb: 0.34, cd: 0.08, dur: 0.7, prio: 1,
    fn(v) {
      const t = v.t, P = v.pitch;
      const notes = [523.25, 659.25, 783.99];
      notes.forEach((f, i) => {
        const tt = t + i * 0.075;
        tone(v.sink, tt, { type: 'triangle', freq: f, dur: 0.36, gain: 0.115, attack: 0.004, pitch: P, send: 0.38, delay: 0.22 });
        tone(v.sink, tt, { type: 'sine', freq: f * 2, dur: 0.2, gain: 0.04, attack: 0.004, pitch: P, send: 0.4, delay: 0.22 });
      });
      noiseBurst(v.sink, t, { type: 'white', dur: 0.22, gain: 0.02, filterType: 'highpass', filterFreq: 5200, attack: 0.05, release: 0.15, pitch: P });
    },
  },

  ui_error: {
    gain: 0.88, reverb: 0.12, cd: 0.12, dur: 0.45, prio: 1,
    fn(v) {
      const t = v.t, P = v.pitch;
      const blip = (tt, f) => {
        tone(v.sink, tt, { type: 'sawtooth', freq: f, freqEnd: f * 0.78, dur: 0.16, gain: 0.16, attack: 0.004, filterFreq: 720, filterQ: 1.2, pitch: P });
        tone(v.sink, tt, { type: 'square', freq: f * 1.06, dur: 0.14, gain: 0.055, attack: 0.004, filterFreq: 900, pitch: P });
        noiseBurst(v.sink, tt, { type: 'white', dur: 0.08, gain: 0.06, filterType: 'lowpass', filterFreq: 700, attack: 0.002, pitch: P });
      };
      blip(t, 158);
      blip(t + 0.18, 122);
    },
  },

  /* ------------------------------- Оружие -------------------------------- */

  shoot_pistol: {
    gain: 0.86, reverb: 0.38, cd: 0.04, dur: 0.55, prio: 2,
    fn(v) {
      const t = v.t, P = v.pitch;
      noiseBurst(v.sink, t, { type: 'white', dur: 0.12, gain: 0.55, filterType: 'highpass', filterFreq: 900, attack: 0.001, pitch: P, send: 0.25 });
      noiseBurst(v.sink, t, { type: 'white', dur: 0.07, gain: 0.32, filterType: 'bandpass', filterFreq: 2400, filterQ: 0.7, attack: 0.001, pitch: P });
      tone(v.sink, t, { type: 'sine', freq: 190, freqEnd: 62, dur: 0.17, gain: 0.55, attack: 0.002, pitch: P, send: 0.12 });
      tone(v.sink, t, { type: 'square', freq: 125, freqEnd: 55, dur: 0.1, gain: 0.16, attack: 0.002, filterFreq: 520, pitch: P });
      tone(v.sink, t, { type: 'triangle', freq: 1900, freqEnd: 1300, dur: 0.13, gain: 0.035, attack: 0.002, pitch: P, send: 0.4 });
    },
  },

  shoot_smg: {
    gain: 0.78, reverb: 0.26, cd: 0.032, dur: 0.34, prio: 2,
    fn(v) {
      const t = v.t, P = v.pitch;
      noiseBurst(v.sink, t, { type: 'white', dur: 0.062, gain: 0.44, filterType: 'bandpass', filterFreq: 1850, filterQ: 0.8, attack: 0.001, pitch: P, send: 0.16 });
      noiseBurst(v.sink, t, { type: 'white', dur: 0.036, gain: 0.25, filterType: 'highpass', filterFreq: 3300, attack: 0.001, pitch: P });
      tone(v.sink, t, { type: 'sine', freq: 235, freqEnd: 96, dur: 0.095, gain: 0.38, attack: 0.0015, pitch: P, send: 0.08 });
      tone(v.sink, t, { type: 'square', freq: 175, freqEnd: 85, dur: 0.07, gain: 0.1, attack: 0.002, filterFreq: 720, pitch: P });
    },
  },

  shoot_shotgun: {
    gain: 0.9, reverb: 0.52, cd: 0.1, dur: 0.95, prio: 3,
    fn(v) {
      const t = v.t, P = v.pitch;
      tone(v.sink, t, { type: 'sine', freq: 130, freqEnd: 34, dur: 0.4, gain: 0.85, attack: 0.002, pitch: P, send: 0.2 });
      noiseBurst(v.sink, t, { type: 'white', dur: 0.36, gain: 0.68, filterType: 'lowpass', filterFreq: 3200, filterEnd: 650, attack: 0.001, pitch: P, send: 0.35 });
      noiseBurst(v.sink, t, { type: 'pink', dur: 0.24, gain: 0.42, filterType: 'bandpass', filterFreq: 900, filterQ: 0.6, attack: 0.002, pitch: P });
      noiseBurst(v.sink, t, { type: 'white', dur: 0.035, gain: 0.3, filterType: 'highpass', filterFreq: 2200, attack: 0.001, pitch: P });
      tone(v.sink, t, { type: 'sawtooth', freq: 220, freqEnd: 50, dur: 0.22, gain: 0.22, attack: 0.002, filterFreq: 900, filterEnd: 300, pitch: P });
      noiseBurst(v.sink, t + 0.12, { type: 'pink', dur: 0.55, gain: 0.1, filterType: 'lowpass', filterFreq: 700, attack: 0.02, pitch: P, send: 0.6 });
    },
  },

  shoot_rifle: {
    gain: 0.88, reverb: 0.46, cd: 0.045, dur: 0.8, prio: 3,
    fn(v) {
      const t = v.t, P = v.pitch;
      noiseBurst(v.sink, t, { type: 'white', dur: 0.11, gain: 0.6, filterType: 'bandpass', filterFreq: 1500, filterQ: 0.7, attack: 0.001, pitch: P, send: 0.3 });
      noiseBurst(v.sink, t, { type: 'white', dur: 0.06, gain: 0.35, filterType: 'highpass', filterFreq: 2700, attack: 0.001, pitch: P });
      tone(v.sink, t, { type: 'sine', freq: 165, freqEnd: 48, dur: 0.25, gain: 0.62, attack: 0.0015, pitch: P, send: 0.15 });
      tone(v.sink, t, { type: 'sawtooth', freq: 215, freqEnd: 62, dur: 0.17, gain: 0.2, attack: 0.002, filterFreq: 820, filterEnd: 300, pitch: P });
      tone(v.sink, t, { type: 'triangle', freq: 1240, freqEnd: 900, dur: 0.17, gain: 0.04, attack: 0.002, pitch: P, send: 0.45 });
      noiseBurst(v.sink, t + 0.13, { type: 'pink', dur: 0.5, gain: 0.09, filterType: 'lowpass', filterFreq: 1100, attack: 0.02, pitch: P, send: 0.65 });
    },
  },

  shoot_sniper: {
    gain: 0.9, reverb: 0.85, cd: 0.2, dur: 1.45, prio: 3,
    fn(v) {
      const t = v.t, P = v.pitch;
      noiseBurst(v.sink, t, { type: 'white', dur: 0.055, gain: 0.7, filterType: 'highpass', filterFreq: 1200, attack: 0.001, pitch: P, send: 0.4 });
      noiseBurst(v.sink, t, { type: 'white', dur: 0.5, gain: 0.55, filterType: 'lowpass', filterFreq: 3000, filterEnd: 400, attack: 0.001, pitch: P, send: 0.4 });
      tone(v.sink, t, { type: 'sine', freq: 185, freqEnd: 32, dur: 0.52, gain: 0.82, attack: 0.002, pitch: P, send: 0.2 });
      tone(v.sink, t, { type: 'square', freq: 112, freqEnd: 40, dur: 0.2, gain: 0.2, attack: 0.002, filterFreq: 520, pitch: P });
      noiseBurst(v.sink, t + 0.15, { type: 'pink', dur: 0.55, gain: 0.17, filterType: 'lowpass', filterFreq: 900, attack: 0.02, pitch: P, send: 0.8 });
      noiseBurst(v.sink, t + 0.34, { type: 'pink', dur: 0.7, gain: 0.09, filterType: 'lowpass', filterFreq: 600, attack: 0.04, pitch: P, send: 0.9 });
      tone(v.sink, t + 0.15, { type: 'sine', freq: 62, freqEnd: 38, dur: 0.7, gain: 0.12, attack: 0.03, pitch: P, send: 0.6 });
    },
  },

  reload: {
    gain: 1.05, reverb: 0.24, cd: 0.15, dur: 0.85, prio: 2,
    fn(v) {
      const t = v.t, P = v.pitch;
      const o = v.opts || {};
      const k = clamp(numOr(o.duration, 0.62), 0.3, 5) / 0.62;
      const click = (tt, f, g) => {
        noiseBurst(v.sink, tt, { type: 'white', dur: 0.028, gain: 0.2 * g, filterType: 'bandpass', filterFreq: f, filterQ: 1.2, attack: 0.001, pitch: P });
        tone(v.sink, tt, { type: 'triangle', freq: f * 0.42, freqEnd: f * 0.3, dur: 0.035, gain: 0.07 * g, attack: 0.001, pitch: P });
      };
      const clunk = (tt, g) => {
        noiseBurst(v.sink, tt, { type: 'white', dur: 0.06, gain: 0.16 * g, filterType: 'lowpass', filterFreq: 520, attack: 0.002, pitch: P });
        tone(v.sink, tt, { type: 'sine', freq: 155, freqEnd: 88, dur: 0.07, gain: 0.15 * g, attack: 0.002, pitch: P });
      };
      // магазин долой
      click(t, 2400, 1.0);
      clunk(t + 0.045 * k, 1.0);
      // вставка магазина
      noiseBurst(v.sink, t + 0.16 * k, { type: 'white', dur: 0.075, gain: 0.11, filterType: 'bandpass', filterFreq: 1500, filterQ: 2.0, attack: 0.01, pitch: P });
      tone(v.sink, t + 0.17 * k, { type: 'triangle', freq: 560, freqEnd: 900, dur: 0.07, gain: 0.06, attack: 0.008, pitch: P });
      click(t + 0.27 * k, 2900, 0.9);
      clunk(t + 0.3 * k, 0.8);
      // затвор
      noiseBurst(v.sink, t + 0.38 * k, { type: 'white', dur: 0.055, gain: 0.16, filterType: 'bandpass', filterFreq: 1900, filterQ: 1.4, attack: 0.005, pitch: P });
      tone(v.sink, t + 0.38 * k, { type: 'square', freq: 260, freqEnd: 170, dur: 0.055, gain: 0.1, attack: 0.003, filterFreq: 900, pitch: P });
      clunk(t + 0.44 * k, 1.0);
      click(t + 0.5 * k, 3200, 0.8);
    },
  },

  empty: {
    gain: 0.75, reverb: 0.1, cd: 0.12, dur: 0.22, prio: 2,
    fn(v) {
      const t = v.t, P = v.pitch;
      const c = (tt) => {
        noiseBurst(v.sink, tt, { type: 'white', dur: 0.018, gain: 0.18, filterType: 'bandpass', filterFreq: 2800, filterQ: 1.4, attack: 0.001, pitch: P });
        tone(v.sink, tt, { type: 'square', freq: 720, freqEnd: 500, dur: 0.03, gain: 0.06, attack: 0.001, filterFreq: 1400, pitch: P });
      };
      c(t);
      c(t + 0.055);
      tone(v.sink, t + 0.045, { type: 'sine', freq: 180, freqEnd: 110, dur: 0.045, gain: 0.12, attack: 0.002, pitch: P });
    },
  },

  knife: {
    gain: 0.76, reverb: 0.22, cd: 0.08, dur: 0.34, prio: 1,
    fn(v) {
      const t = v.t, P = v.pitch;
      noiseBurst(v.sink, t, { type: 'white', dur: 0.13, gain: 0.28, filterType: 'bandpass', filterFreq: 520, filterEnd: 2400, filterQ: 1.6, attack: 0.025, pitch: P, send: 0.2 });
      noiseBurst(v.sink, t + 0.03, { type: 'white', dur: 0.1, gain: 0.08, filterType: 'highpass', filterFreq: 3200, attack: 0.02, pitch: P });
      tone(v.sink, t + 0.05, { type: 'triangle', freq: 2500, freqEnd: 3300, dur: 0.09, gain: 0.045, attack: 0.005, pitch: P, send: 0.4 });
      tone(v.sink, t, { type: 'sine', freq: 95, freqEnd: 60, dur: 0.12, gain: 0.1, attack: 0.01, pitch: P });
    },
  },

  hit: {
    gain: 0.84, reverb: 0.12, cd: 0.03, dur: 0.28, prio: 2,
    fn(v) {
      const t = v.t, P = v.pitch;
      noiseBurst(v.sink, t, { type: 'white', dur: 0.1, gain: 0.38, filterType: 'lowpass', filterFreq: 850, filterEnd: 220, attack: 0.001, pitch: P });
      tone(v.sink, t, { type: 'sine', freq: 115, freqEnd: 54, dur: 0.13, gain: 0.42, attack: 0.002, pitch: P });
      noiseBurst(v.sink, t, { type: 'white', dur: 0.045, gain: 0.16, filterType: 'bandpass', filterFreq: 1900, filterQ: 0.9, attack: 0.001, pitch: P });
    },
  },

  hurt: {
    gain: 0.9, reverb: 0.26, cd: 0.12, dur: 0.6, prio: 3,
    fn(v) {
      const t = v.t, P = v.pitch;
      tone(v.sink, t, { type: 'sawtooth', freq: 210, freqEnd: 105, dur: 0.32, gain: 0.2, attack: 0.012, filterType: 'bandpass', filterFreq: 520, filterQ: 1.3, vibratoRate: 22, vibratoDepth: 16, pitch: P, send: 0.2 });
      tone(v.sink, t, { type: 'square', freq: 172, freqEnd: 118, dur: 0.24, gain: 0.08, attack: 0.012, filterType: 'bandpass', filterFreq: 840, filterQ: 2.2, pitch: P });
      noiseBurst(v.sink, t, { type: 'pink', dur: 0.22, gain: 0.22, filterType: 'lowpass', filterFreq: 1200, filterEnd: 400, attack: 0.008, pitch: P });
      tone(v.sink, t, { type: 'sine', freq: 82, freqEnd: 44, dur: 0.32, gain: 0.4, attack: 0.006, pitch: P, send: 0.1 });
    },
  },

  death: {
    gain: 0.88, reverb: 0.62, cd: 0.5, dur: 1.9, prio: 3,
    fn(v) {
      const t = v.t, P = v.pitch;
      tone(v.sink, t, { type: 'sine', freq: 98, freqEnd: 30, dur: 1.35, gain: 0.55, attack: 0.01, pitch: P, send: 0.3 });
      tone(v.sink, t, { type: 'sawtooth', freq: 162, freqEnd: 44, dur: 1.1, gain: 0.2, attack: 0.02, filterFreq: 520, filterEnd: 150, vibratoRate: 4.5, vibratoDepth: 7, pitch: P, send: 0.4 });
      noiseBurst(v.sink, t, { type: 'pink', dur: 1.25, gain: 0.2, filterType: 'lowpass', filterFreq: 950, filterEnd: 150, attack: 0.02, pitch: P, send: 0.4 });
      tone(v.sink, t + 0.05, { type: 'sine', freq: 660, freqEnd: 210, dur: 0.95, gain: 0.05, attack: 0.04, pitch: P, send: 0.7 });
      noiseBurst(v.sink, t + 0.55, { type: 'brown', dur: 1.1, gain: 0.16, filterType: 'lowpass', filterFreq: 180, attack: 0.1, pitch: P, send: 0.3 });
    },
  },

  /* ------------------------------ Мутанты -------------------------------- */

  mutant_bite: {
    gain: 0.88, reverb: 0.22, cd: 0.11, dur: 0.38, prio: 2,
    fn(v) {
      const t = v.t, P = v.pitch;
      noiseBurst(v.sink, t, { type: 'white', dur: 0.11, gain: 0.34, filterType: 'bandpass', filterFreq: 1400, filterEnd: 2700, filterQ: 1.2, attack: 0.004, pitch: P, send: 0.15 });
      tone(v.sink, t, { type: 'sawtooth', freq: 125, freqEnd: 58, dur: 0.22, gain: 0.32, attack: 0.006, filterFreq: 720, filterQ: 2.0, vibratoRate: 27, vibratoDepth: 11, pitch: P });
      noiseBurst(v.sink, t, { type: 'white', dur: 0.09, gain: 0.24, filterType: 'lowpass', filterFreq: 650, attack: 0.003, pitch: P });
      noiseBurst(v.sink, t, { type: 'white', dur: 0.02, gain: 0.2, filterType: 'highpass', filterFreq: 3200, attack: 0.001, pitch: P });
    },
  },

  mutant_growl: {
    gain: 0.9, reverb: 0.38, cd: 0.36, dur: 1.25, prio: 1,
    fn(v) {
      const t = v.t, P = v.pitch;
      const jitter = rand(0.92, 1.12);
      tone(v.sink, t, { type: 'sawtooth', freq: 68 * jitter, freqEnd: 50 * jitter, dur: 0.9, gain: 0.34, attack: 0.09, filterFreq: 390, filterEnd: 230, filterQ: 2.2, vibratoRate: 13, vibratoDepth: 7, pitch: P, send: 0.25 });
      tone(v.sink, t + 0.04, { type: 'sawtooth', freq: 103 * jitter, freqEnd: 76 * jitter, dur: 0.82, gain: 0.14, attack: 0.1, filterFreq: 500, filterEnd: 300, filterQ: 1.8, vibratoRate: 15, vibratoDepth: 8, pitch: P, send: 0.3 });
      noiseBurst(v.sink, t, { type: 'pink', dur: 0.8, gain: 0.14, filterType: 'bandpass', filterFreq: 310, filterQ: 0.8, attack: 0.12, release: 0.25, pitch: P, send: 0.3 });
      tone(v.sink, t, { type: 'sine', freq: 50 * jitter, freqEnd: 40, dur: 0.9, gain: 0.24, attack: 0.1, pitch: P });
    },
  },

  mutant_death: {
    gain: 0.86, reverb: 0.46, cd: 0.16, dur: 1.25, prio: 2,
    fn(v) {
      const t = v.t, P = v.pitch;
      tone(v.sink, t, { type: 'sawtooth', freq: 345, freqEnd: 62, dur: 0.82, gain: 0.28, attack: 0.02, filterType: 'bandpass', filterFreq: 800, filterEnd: 240, filterQ: 1.6, vibratoRate: 9, vibratoDepth: 19, pitch: P, send: 0.35 });
      tone(v.sink, t, { type: 'square', freq: 215, freqEnd: 96, dur: 0.55, gain: 0.075, attack: 0.02, filterFreq: 620, filterQ: 2.0, vibratoRate: 7, vibratoDepth: 12, pitch: P, send: 0.35 });
      noiseBurst(v.sink, t, { type: 'pink', dur: 0.62, gain: 0.2, filterType: 'bandpass', filterFreq: 950, filterEnd: 280, filterQ: 1.1, attack: 0.02, pitch: P, send: 0.35 });
      tone(v.sink, t, { type: 'sine', freq: 92, freqEnd: 38, dur: 0.85, gain: 0.3, attack: 0.015, pitch: P, send: 0.2 });
    },
  },

  bandit_shout: {
    gain: 0.92, reverb: 0.34, cd: 0.55, dur: 0.75, prio: 1,
    fn(v) {
      const t = v.t, P = v.pitch;
      const jitter = rand(0.9, 1.15);
      const syll = (tt, f, g, d) => {
        tone(v.sink, tt, { type: 'sawtooth', freq: f * jitter, freqEnd: f * jitter * 0.82, dur: d, gain: 0.22 * g, attack: 0.02, filterType: 'bandpass', filterFreq: 660, filterQ: 3.2, vibratoRate: 6, vibratoDepth: 4, pitch: P, send: 0.2 });
        tone(v.sink, tt, { type: 'sawtooth', freq: f * 2.05 * jitter, dur: d * 0.9, gain: 0.075 * g, attack: 0.025, filterType: 'bandpass', filterFreq: 1180, filterQ: 4.0, pitch: P, send: 0.25 });
        noiseBurst(v.sink, tt, { type: 'pink', dur: d * 0.9, gain: 0.1 * g, filterType: 'bandpass', filterFreq: 950, filterQ: 1.4, attack: 0.03, release: 0.08, pitch: P, send: 0.2 });
      };
      syll(t, 162, 1.0, 0.19);
      syll(t + 0.21, 138, 0.9, 0.24);
      tone(v.sink, t, { type: 'sine', freq: 88, freqEnd: 62, dur: 0.4, gain: 0.14, attack: 0.02, pitch: P });
    },
  },

  boss_roar: {
    gain: 0.94, reverb: 0.85, cd: 1.0, dur: 2.5, prio: 3,
    fn(v) {
      const t = v.t, P = v.pitch;
      tone(v.sink, t, { type: 'sawtooth', freq: 48, freqEnd: 28, dur: 1.55, gain: 0.46, attack: 0.06, filterFreq: 320, filterEnd: 140, filterQ: 3.0, vibratoRate: 7, vibratoDepth: 10, pitch: P, send: 0.5 });
      tone(v.sink, t + 0.02, { type: 'sawtooth', freq: 96, freqEnd: 52, dur: 1.25, gain: 0.26, attack: 0.07, filterFreq: 560, filterEnd: 240, filterQ: 2.4, vibratoRate: 8.5, vibratoDepth: 14, pitch: P, send: 0.55 });
      tone(v.sink, t + 0.22, { type: 'sawtooth', freq: 186, freqEnd: 88, dur: 1.0, gain: 0.16, attack: 0.08, filterFreq: 820, filterEnd: 330, filterQ: 2.0, vibratoRate: 11, vibratoDepth: 22, pitch: P, send: 0.6 });
      noiseBurst(v.sink, t, { type: 'pink', dur: 1.5, gain: 0.3, filterType: 'bandpass', filterFreq: 300, filterEnd: 170, filterQ: 0.8, attack: 0.08, release: 0.5, pitch: P, send: 0.5 });
      tone(v.sink, t, { type: 'sine', freq: 38, freqEnd: 24, dur: 1.75, gain: 0.52, attack: 0.06, pitch: P, send: 0.3 });
      noiseBurst(v.sink, t + 0.5, { type: 'brown', dur: 1.4, gain: 0.2, filterType: 'lowpass', filterFreq: 180, attack: 0.15, release: 0.6, pitch: P, send: 0.4 });
    },
  },

  /* ------------------------------ Болты ---------------------------------- */

  bolt_throw: {
    gain: 0.85, reverb: 0.12, cd: 0.08, dur: 0.3, prio: 1,
    fn(v) {
      const t = v.t, P = v.pitch;
      noiseBurst(v.sink, t, { type: 'white', dur: 0.17, gain: 0.27, filterType: 'bandpass', filterFreq: 450, filterEnd: 1750, filterQ: 1.6, attack: 0.03, pitch: P, send: 0.15 });
      noiseBurst(v.sink, t + 0.02, { type: 'white', dur: 0.1, gain: 0.07, filterType: 'highpass', filterFreq: 2600, attack: 0.025, pitch: P });
      tone(v.sink, t, { type: 'sine', freq: 210, freqEnd: 430, dur: 0.13, gain: 0.045, attack: 0.02, pitch: P });
    },
  },

  bolt_land: {
    gain: 0.76, reverb: 0.36, cd: 0.06, dur: 0.48, prio: 1,
    fn(v) {
      const t = v.t, P = v.pitch;
      noiseBurst(v.sink, t, { type: 'white', dur: 0.022, gain: 0.2, filterType: 'bandpass', filterFreq: 3500, filterQ: 1.2, attack: 0.001, pitch: P, send: 0.2 });
      tone(v.sink, t, { type: 'triangle', freq: 1860, freqEnd: 1780, dur: 0.24, gain: 0.15, attack: 0.002, pitch: P, send: 0.5 });
      tone(v.sink, t, { type: 'sine', freq: 2720, dur: 0.17, gain: 0.085, attack: 0.002, pitch: P, send: 0.5 });
      tone(v.sink, t, { type: 'sine', freq: 4100, dur: 0.1, gain: 0.045, attack: 0.002, pitch: P, send: 0.5 });
      noiseBurst(v.sink, t, { type: 'white', dur: 0.05, gain: 0.12, filterType: 'lowpass', filterFreq: 320, attack: 0.002, pitch: P });
    },
  },

  /* ----------------------------- Аномалии -------------------------------- */

  anomaly_pulse: {
    gain: 0.88, reverb: 0.52, cd: 0.22, dur: 1.0, prio: 1,
    fn(v) {
      const t = v.t, P = v.pitch;
      tone(v.sink, t, { type: 'sine', freq: 82, freqEnd: 36, dur: 0.58, gain: 0.55, attack: 0.012, pitch: P, send: 0.25 });
      noiseBurst(v.sink, t, { type: 'pink', dur: 0.52, gain: 0.3, filterType: 'lowpass', filterFreq: 520, filterEnd: 120, attack: 0.02, pitch: P, send: 0.4 });
      noiseBurst(v.sink, t, { type: 'white', dur: 0.36, gain: 0.14, filterType: 'bandpass', filterFreq: 1900, filterEnd: 380, filterQ: 1.2, attack: 0.02, pitch: P, send: 0.5 });
      tone(v.sink, t + 0.02, { type: 'triangle', freq: 245, freqEnd: 110, dur: 0.32, gain: 0.075, attack: 0.02, pitch: P, send: 0.5 });
    },
  },

  anomaly_electro: {
    gain: 0.9, reverb: 0.32, cd: 0.13, dur: 0.65, prio: 1,
    fn(v) {
      const t = v.t, P = v.pitch;
      // серия коротких разрядов
      for (let i = 0; i < 7; i++) {
        const tt = t + rand(0, 0.36);
        noiseBurst(v.sink, tt, { type: 'white', dur: rand(0.018, 0.045), gain: rand(0.16, 0.34), filterType: 'highpass', filterFreq: rand(2000, 4200), attack: 0.001, pitch: P, send: 0.35 });
      }
      // гудящая дуга
      tone(v.sink, t, { type: 'sawtooth', freq: 58, dur: 0.38, gain: 0.15, attack: 0.01, filterFreq: 1200, filterQ: 1.4, vibratoRate: 31, vibratoDepth: 5, pitch: P, send: 0.25 });
      tone(v.sink, t + 0.02, { type: 'square', freq: 118, dur: 0.3, gain: 0.06, attack: 0.01, filterFreq: 900, pitch: P });
      tone(v.sink, t + 0.05, { type: 'sine', freq: 2500, freqEnd: 420, dur: 0.08, gain: 0.09, attack: 0.002, pitch: P, send: 0.4 });
      noiseBurst(v.sink, t, { type: 'white', dur: 0.4, gain: 0.07, filterType: 'bandpass', filterFreq: 3000, filterQ: 2.0, attack: 0.03, release: 0.12, pitch: P, send: 0.3 });
    },
  },

  anomaly_thermal: {
    gain: 0.95, reverb: 0.34, cd: 0.16, dur: 0.95, prio: 1,
    fn(v) {
      const t = v.t, P = v.pitch;
      noiseBurst(v.sink, t, { type: 'pink', dur: 0.68, gain: 0.34, filterType: 'lowpass', filterFreq: 900, filterEnd: 300, filterQ: 0.9, attack: 0.07, release: 0.22, pitch: P, send: 0.3 });
      noiseBurst(v.sink, t + 0.02, { type: 'white', dur: 0.5, gain: 0.1, filterType: 'bandpass', filterFreq: 1500, filterEnd: 700, filterQ: 1.2, attack: 0.08, release: 0.2, pitch: P, send: 0.3 });
      for (let i = 0; i < 6; i++) {
        const tt = t + rand(0.03, 0.55);
        noiseBurst(v.sink, tt, { type: 'white', dur: rand(0.012, 0.03), gain: rand(0.07, 0.16), filterType: 'bandpass', filterFreq: rand(1800, 3600), filterQ: 2.0, attack: 0.001, pitch: P, send: 0.25 });
      }
      tone(v.sink, t, { type: 'sine', freq: 58, freqEnd: 46, dur: 0.6, gain: 0.2, attack: 0.08, pitch: P, send: 0.15 });
    },
  },

  anomaly_gravity: {
    gain: 0.86, reverb: 0.46, cd: 0.22, dur: 1.35, prio: 1,
    fn(v) {
      const t = v.t, P = v.pitch;
      tone(v.sink, t, { type: 'sine', freq: 40, freqEnd: 62, dur: 0.95, gain: 0.5, attack: 0.16, release: 0.35, sustain: 0.9, vibratoRate: 3.2, vibratoDepth: 4, pitch: P, send: 0.3 });
      tone(v.sink, t, { type: 'sine', freq: 80, freqEnd: 124, dur: 0.95, gain: 0.17, attack: 0.16, release: 0.35, sustain: 0.9, pitch: P, send: 0.4 });
      tone(v.sink, t, { type: 'sawtooth', freq: 40, freqEnd: 61, dur: 0.95, gain: 0.08, attack: 0.25, release: 0.35, sustain: 0.8, filterFreq: 240, filterQ: 2.6, pitch: P, send: 0.4 });
      noiseBurst(v.sink, t, { type: 'pink', dur: 0.95, gain: 0.16, filterType: 'lowpass', filterFreq: 220, filterEnd: 420, attack: 0.25, release: 0.35, sustain: 0.9, pitch: P, send: 0.4 });
      tone(v.sink, t + 0.1, { type: 'sine', freq: 430, freqEnd: 240, dur: 0.75, gain: 0.03, attack: 0.2, release: 0.25, pitch: P, send: 0.7 });
    },
  },

  anomaly_acid: {
    gain: 0.9, reverb: 0.28, cd: 0.13, dur: 0.8, prio: 1,
    fn(v) {
      const t = v.t, P = v.pitch;
      noiseBurst(v.sink, t, { type: 'white', dur: 0.48, gain: 0.11, filterType: 'bandpass', filterFreq: 1300, filterQ: 1.1, attack: 0.06, release: 0.2, pitch: P, send: 0.3 });
      tone(v.sink, t, { type: 'sawtooth', freq: 72, freqEnd: 58, dur: 0.42, gain: 0.1, attack: 0.05, filterFreq: 420, pitch: P, send: 0.2 });
      for (let i = 0; i < 7; i++) {
        const tt = t + rand(0, 0.42);
        const f = rand(240, 520) * P;
        tone(v.sink, tt, { type: 'sine', freq: f, freqEnd: f * 1.9, dur: rand(0.05, 0.09), gain: rand(0.08, 0.16), attack: 0.004, pitch: P, send: 0.3 });
      }
      noiseBurst(v.sink, t, { type: 'pink', dur: 0.55, gain: 0.08, filterType: 'lowpass', filterFreq: 420, attack: 0.05, release: 0.2, pitch: P });
    },
  },

  anomaly_psi: {
    gain: 0.9, reverb: 0.72, cd: 0.32, dur: 1.45, prio: 1,
    fn(v) {
      const t = v.t, P = v.pitch;
      noiseBurst(v.sink, t, { type: 'white', dur: 0.85, gain: 0.11, filterType: 'bandpass', filterFreq: 900, filterEnd: 1400, filterQ: 3.2, attack: 0.28, release: 0.32, sustain: 0.85, pitch: P, send: 0.7 });
      noiseBurst(v.sink, t + 0.06, { type: 'pink', dur: 0.75, gain: 0.06, filterType: 'bandpass', filterFreq: 2200, filterEnd: 1700, filterQ: 4.0, attack: 0.3, release: 0.3, pitch: P, send: 0.7 });
      tone(v.sink, t, { type: 'sine', freq: 320, dur: 1.0, gain: 0.045, attack: 0.3, release: 0.35, sustain: 0.85, vibratoRate: 0.7, vibratoDepth: 12, pitch: P, send: 0.8 });
      tone(v.sink, t + 0.05, { type: 'sine', freq: 335, dur: 0.95, gain: 0.035, attack: 0.32, release: 0.35, sustain: 0.85, vibratoRate: 0.5, vibratoDepth: 9, pitch: P, send: 0.8 });
      tone(v.sink, t + 0.15, { type: 'sine', freq: 640, dur: 0.8, gain: 0.02, attack: 0.3, release: 0.3, pitch: P, send: 0.9 });
    },
  },

  /* --------------------------- Артефакты / лут ---------------------------- */

  artifact_pickup: {
    gain: 0.95, reverb: 0.58, cd: 0.4, dur: 1.4, prio: 2,
    fn(v) {
      const t = v.t, P = v.pitch;
      const notes = [587.33, 739.99, 880.0, 1174.66];
      notes.forEach((f, i) => {
        const tt = t + i * 0.08;
        tone(v.sink, tt, { type: 'sine', freq: f, dur: 0.85, gain: 0.105, attack: 0.004, pitch: P, send: 0.65, delay: 0.38 });
        tone(v.sink, tt, { type: 'sine', freq: f * 2.01, dur: 0.4, gain: 0.035, attack: 0.004, pitch: P, send: 0.65, delay: 0.38 });
        tone(v.sink, tt, { type: 'triangle', freq: f, dur: 0.3, gain: 0.035, attack: 0.006, pitch: P, send: 0.5, delay: 0.3 });
      });
      tone(v.sink, t, { type: 'sine', freq: 146.83, dur: 0.9, gain: 0.07, attack: 0.12, release: 0.35, sustain: 0.8, pitch: P, send: 0.4 });
      noiseBurst(v.sink, t + 0.1, { type: 'white', dur: 0.55, gain: 0.032, filterType: 'highpass', filterFreq: 5200, attack: 0.12, release: 0.35, pitch: P, send: 0.6 });
    },
  },

  loot: {
    gain: 0.8, reverb: 0.16, cd: 0.08, dur: 0.34, prio: 1,
    fn(v) {
      const t = v.t, P = v.pitch;
      noiseBurst(v.sink, t, { type: 'white', dur: 0.03, gain: 0.15, filterType: 'bandpass', filterFreq: 1800, filterQ: 1.2, attack: 0.001, pitch: P });
      tone(v.sink, t, { type: 'triangle', freq: 1900, dur: 0.14, gain: 0.075, attack: 0.002, pitch: P, send: 0.2 });
      tone(v.sink, t, { type: 'sine', freq: 2620, dur: 0.1, gain: 0.05, attack: 0.002, pitch: P, send: 0.2 });
      tone(v.sink, t, { type: 'sine', freq: 145, freqEnd: 88, dur: 0.07, gain: 0.14, attack: 0.003, pitch: P });
      noiseBurst(v.sink, t + 0.09, { type: 'white', dur: 0.035, gain: 0.1, filterType: 'bandpass', filterFreq: 2300, filterQ: 1.4, attack: 0.001, pitch: P });
      tone(v.sink, t + 0.09, { type: 'triangle', freq: 2250, dur: 0.1, gain: 0.05, attack: 0.002, pitch: P, send: 0.2 });
    },
  },

  pickup: {
    gain: 0.76, reverb: 0.18, cd: 0.06, dur: 0.22, prio: 1,
    fn(v) {
      const t = v.t, P = v.pitch;
      tone(v.sink, t, { type: 'sine', freq: 520, freqEnd: 880, dur: 0.09, gain: 0.14, attack: 0.004, pitch: P, send: 0.2 });
      tone(v.sink, t + 0.02, { type: 'triangle', freq: 1040, freqEnd: 1400, dur: 0.07, gain: 0.06, attack: 0.004, pitch: P, send: 0.25 });
      noiseBurst(v.sink, t, { type: 'white', dur: 0.055, gain: 0.05, filterType: 'bandpass', filterFreq: 1700, filterQ: 1.0, attack: 0.002, pitch: P });
    },
  },

  heal: {
    gain: 0.9, reverb: 0.38, cd: 0.25, dur: 0.95, prio: 2,
    fn(v) {
      const t = v.t, P = v.pitch;
      noiseBurst(v.sink, t, { type: 'white', dur: 0.14, gain: 0.09, filterType: 'bandpass', filterFreq: 2500, filterQ: 0.9, attack: 0.01, release: 0.05, pitch: P });
      tone(v.sink, t + 0.02, { type: 'sine', freq: 330, freqEnd: 495, dur: 0.55, gain: 0.12, attack: 0.09, release: 0.18, sustain: 0.85, pitch: P, send: 0.4 });
      tone(v.sink, t + 0.06, { type: 'triangle', freq: 494, freqEnd: 660, dur: 0.5, gain: 0.06, attack: 0.1, release: 0.18, sustain: 0.85, pitch: P, send: 0.45 });
      tone(v.sink, t + 0.3, { type: 'sine', freq: 880, dur: 0.32, gain: 0.075, attack: 0.004, pitch: P, send: 0.5, delay: 0.25 });
      tone(v.sink, t + 0.38, { type: 'sine', freq: 1318.5, dur: 0.28, gain: 0.045, attack: 0.004, pitch: P, send: 0.5, delay: 0.25 });
    },
  },

  bandage: {
    gain: 0.88, reverb: 0.12, cd: 0.2, dur: 0.45, prio: 1,
    fn(v) {
      const t = v.t, P = v.pitch;
      const rip = (tt, g, d) => {
        noiseBurst(v.sink, tt, { type: 'white', dur: d, gain: 0.19 * g, filterType: 'bandpass', filterFreq: 1700, filterEnd: 1200, filterQ: 0.8, attack: 0.012, pitch: P });
        noiseBurst(v.sink, tt, { type: 'pink', dur: d, gain: 0.09 * g, filterType: 'highpass', filterFreq: 900, attack: 0.012, pitch: P });
      };
      rip(t, 1.0, 0.08);
      rip(t + 0.11, 0.8, 0.1);
      rip(t + 0.24, 0.6, 0.09);
      tone(v.sink, t + 0.35, { type: 'sine', freq: 180, freqEnd: 130, dur: 0.07, gain: 0.1, attack: 0.004, pitch: P });
    },
  },

  antirad: {
    gain: 0.84, reverb: 0.24, cd: 0.2, dur: 0.58, prio: 1,
    fn(v) {
      const t = v.t, P = v.pitch;
      noiseBurst(v.sink, t, { type: 'white', dur: 0.26, gain: 0.075, filterType: 'highpass', filterFreq: 3000, attack: 0.025, release: 0.08, pitch: P, send: 0.2 });
      tone(v.sink, t + 0.02, { type: 'sine', freq: 680, freqEnd: 320, dur: 0.32, gain: 0.1, attack: 0.012, release: 0.1, pitch: P, send: 0.3 });
      tone(v.sink, t + 0.12, { type: 'triangle', freq: 510, freqEnd: 255, dur: 0.24, gain: 0.045, attack: 0.012, release: 0.08, pitch: P, send: 0.3 });
      tone(v.sink, t + 0.34, { type: 'sine', freq: 320, freqEnd: 480, dur: 0.16, gain: 0.06, attack: 0.01, release: 0.06, pitch: P, send: 0.35 });
    },
  },

  /* --------------------------- Выброс / погода --------------------------- */

  emission_siren: {
    gain: 0.96, reverb: 0.72, cd: 1.0, dur: 3.3, prio: 3,
    fn(v) {
      const t = v.t, P = v.pitch;
      const wail = (tt, up) => {
        const f0 = (up ? 330 : 480) * P, f1 = (up ? 480 : 330) * P;
        tone(v.sink, tt, { type: 'sawtooth', freq: f0, freqEnd: f1, dur: 1.35, gain: 0.15, attack: 0.09, release: 0.16, sustain: 0.9, filterFreq: 1150, filterEnd: 1500, filterQ: 1.5, vibratoRate: 4.8, vibratoDepth: 6, send: 0.55, delay: 0.3 });
        tone(v.sink, tt, { type: 'square', freq: f0 * 0.5, freqEnd: f1 * 0.5, dur: 1.35, gain: 0.05, attack: 0.1, release: 0.16, sustain: 0.9, filterFreq: 620, filterQ: 1.0, send: 0.45, delay: 0.25 });
        tone(v.sink, tt, { type: 'sine', freq: f0 * 2, freqEnd: f1 * 2, dur: 1.35, gain: 0.045, attack: 0.12, release: 0.18, sustain: 0.85, send: 0.6, delay: 0.3 });
      };
      wail(t, true);
      wail(t + 0.7, true);
      wail(t + 1.45, false);
      wail(t + 2.15, false);
      noiseBurst(v.sink, t, { type: 'brown', dur: 2.7, gain: 0.15, filterType: 'lowpass', filterFreq: 190, attack: 0.5, release: 0.6, sustain: 0.9, send: 0.35 });
      tone(v.sink, t, { type: 'sine', freq: 66, dur: 2.8, gain: 0.1, attack: 0.6, release: 0.6, sustain: 0.85, send: 0.2 });
    },
  },

  emission_blast: {
    gain: 0.94, reverb: 0.95, cd: 1.0, dur: 3.1, prio: 3,
    fn(v) {
      const t = v.t, P = v.pitch;
      tone(v.sink, t, { type: 'sine', freq: 96, freqEnd: 21, dur: 1.7, gain: 0.9, attack: 0.012, pitch: P, send: 0.3 });
      noiseBurst(v.sink, t, { type: 'white', dur: 1.8, gain: 0.62, filterType: 'lowpass', filterFreq: 2400, filterEnd: 180, filterQ: 1.0, attack: 0.012, release: 0.75, sustain: 0.8, pitch: P, send: 0.55 });
      noiseBurst(v.sink, t, { type: 'pink', dur: 1.55, gain: 0.38, filterType: 'bandpass', filterFreq: 480, filterEnd: 170, filterQ: 0.7, attack: 0.02, release: 0.6, sustain: 0.85, pitch: P, send: 0.5 });
      noiseBurst(v.sink, t, { type: 'white', dur: 0.09, gain: 0.42, filterType: 'highpass', filterFreq: 1600, attack: 0.001, pitch: P, send: 0.5 });
      tone(v.sink, t, { type: 'sawtooth', freq: 125, freqEnd: 30, dur: 0.85, gain: 0.26, attack: 0.008, filterFreq: 420, filterEnd: 140, pitch: P, send: 0.4 });
      tone(v.sink, t + 0.16, { type: 'sine', freq: 48, freqEnd: 27, dur: 1.9, gain: 0.45, attack: 0.06, pitch: P, send: 0.45 });
      noiseBurst(v.sink, t + 0.55, { type: 'brown', dur: 2.0, gain: 0.22, filterType: 'lowpass', filterFreq: 160, attack: 0.25, release: 0.9, pitch: P, send: 0.5 });
    },
  },

  emission_end: {
    gain: 0.92, reverb: 0.72, cd: 0.8, dur: 2.9, prio: 3,
    fn(v) {
      const t = v.t, P = v.pitch;
      const chord = [110.0, 164.81, 220.0, 277.18, 329.63];
      chord.forEach((f, i) => {
        tone(v.sink, t + i * 0.05, { type: i === 0 ? 'sine' : 'triangle', freq: f, dur: 2.4, gain: i === 0 ? 0.14 : 0.055, attack: 0.55, release: 1.0, sustain: 0.82, detune: i * 3 - 6, filterFreq: 900, pitch: P, send: 0.65, delay: 0.25 });
      });
      noiseBurst(v.sink, t, { type: 'pink', dur: 2.3, gain: 0.1, filterType: 'lowpass', filterFreq: 500, filterEnd: 260, attack: 0.5, release: 1.0, sustain: 0.85, pitch: P, send: 0.5 });
      tone(v.sink, t + 0.1, { type: 'sine', freq: 55, dur: 2.3, gain: 0.12, attack: 0.6, release: 0.9, sustain: 0.85, pitch: P, send: 0.25 });
      tone(v.sink, t + 0.5, { type: 'sine', freq: 880, dur: 0.6, gain: 0.04, attack: 0.01, pitch: P, send: 0.7, delay: 0.4 });
    },
  },

  thunder: {
    gain: 0.9, reverb: 0.78, cd: 1.2, dur: 3.6, prio: 2,
    fn(v) {
      const t = v.t, P = v.pitch;
      noiseBurst(v.sink, t, { type: 'white', dur: 0.09, gain: 0.5, filterType: 'highpass', filterFreq: 1100, attack: 0.001, pitch: P, send: 0.4 });
      noiseBurst(v.sink, t, { type: 'white', dur: 0.7, gain: 0.5, filterType: 'lowpass', filterFreq: 2100, filterEnd: 320, attack: 0.005, release: 0.3, pitch: P, send: 0.5 });
      noiseBurst(v.sink, t + 0.06, { type: 'brown', dur: 2.9, gain: 0.44, filterType: 'lowpass', filterFreq: 190, filterEnd: 90, attack: 0.18, release: 1.5, sustain: 0.75, pitch: P, send: 0.5 });
      noiseBurst(v.sink, t + 0.55, { type: 'brown', dur: 2.5, gain: 0.26, filterType: 'lowpass', filterFreq: 130, attack: 0.3, release: 1.4, sustain: 0.7, pitch: P, send: 0.6 });
      tone(v.sink, t, { type: 'sine', freq: 42, freqEnd: 26, dur: 2.3, gain: 0.3, attack: 0.08, pitch: P, send: 0.35 });
    },
  },

  rain: {
    // Только управляемый луп (см. _handleRain): погода/сцена/play('rain', {on}).
    // Короткого one-shot «дождя» нет — это всегда фоновый слой.
    gain: 1, reverb: 0.2, cd: 0, dur: 0, prio: 0,
    fn() {},
  },

  helicopter: {
    // По умолчанию — короткий пролёт (3 с). Луп: play('helicopter', {on:true}) / {on:false}.
    gain: 0.82, reverb: 0.55, cd: 1.2, dur: 3.5, prio: 1,
    fn(v) {
      const t = v.t, P = v.pitch;
      // Рубка лопастей: короткие низкие толчки с огибающей пролёта
      for (let i = 0; i < 14; i++) {
        const tt = t + 0.18 + i * 0.115;
        const env = 0.55 + 0.45 * Math.sin(Math.PI * Math.min(1, (i + 0.5) / 14));
        tone(v.sink, tt, { type: 'sine', freq: 72, freqEnd: 48, dur: 0.11, gain: 0.16 * env, attack: 0.02, pitch: P, send: 0.3 });
        noiseBurst(v.sink, tt, { type: 'brown', dur: 0.1, gain: 0.16 * env, filterType: 'lowpass', filterFreq: 220, attack: 0.015, pitch: P, send: 0.3 });
      }
      noiseBurst(v.sink, t, { type: 'pink', dur: 3.0, gain: 0.2, filterType: 'bandpass', filterFreq: 380, filterEnd: 760, filterQ: 1.3, attack: 0.5, release: 1.1, sustain: 0.9, pitch: P, send: 0.55 });
      noiseBurst(v.sink, t + 0.1, { type: 'white', dur: 2.7, gain: 0.055, filterType: 'highpass', filterFreq: 1700, attack: 0.55, release: 1.1, sustain: 0.85, pitch: P, send: 0.55 });
      tone(v.sink, t, { type: 'sawtooth', freq: 58, freqEnd: 46, dur: 3.0, gain: 0.15, attack: 0.45, release: 1.1, sustain: 0.85, filterFreq: 190, filterEnd: 150, filterQ: 1.8, vibratoRate: 10.5, vibratoDepth: 4, pitch: P, send: 0.3, delay: 0.2 });
      tone(v.sink, t + 0.2, { type: 'sine', freq: 520, freqEnd: 380, dur: 2.2, gain: 0.018, attack: 0.6, release: 0.9, sustain: 0.7, pitch: P, send: 0.5 });
    },
  },

  artifact_hum: {
    // По умолчанию — короткий гул (1.6 с). Луп: play('artifact_hum', {on:true}) / {on:false}.
    gain: 0.85, reverb: 0.55, cd: 0.3, dur: 1.9, prio: 1,
    fn(v) {
      const t = v.t, P = v.pitch;
      const o = v.opts || {};
      const dur = clamp(numOr(o.duration, 1.6), 0.4, 5);
      tone(v.sink, t, { type: 'sine', freq: 110, dur, gain: 0.085, attack: 0.18, release: Math.min(0.5, dur * 0.35), sustain: 0.85, vibratoRate: 0.3, vibratoDepth: 1.8, pitch: P, send: 0.55, delay: 0.3 });
      tone(v.sink, t + 0.02, { type: 'triangle', freq: 220.6, dur: dur * 0.95, gain: 0.03, attack: 0.22, release: 0.45, sustain: 0.82, pitch: P, send: 0.55, delay: 0.3 });
      tone(v.sink, t + 0.04, { type: 'sine', freq: 330.4, dur: dur * 0.9, gain: 0.014, attack: 0.25, release: 0.4, sustain: 0.8, pitch: P, send: 0.6, delay: 0.32 });
      tone(v.sink, t, { type: 'sine', freq: 55, dur, gain: 0.05, attack: 0.2, release: 0.4, sustain: 0.85, pitch: P, send: 0.25 });
      noiseBurst(v.sink, t + 0.05, { type: 'white', dur: dur * 0.8, gain: 0.012, filterType: 'bandpass', filterFreq: 3200, filterQ: 1.2, attack: 0.3, release: 0.35, sustain: 0.8, pitch: P, send: 0.5 });
      tone(v.sink, t + 0.12, { type: 'sine', freq: 660, freqEnd: 880, dur: Math.min(0.9, dur * 0.6), gain: 0.028, attack: 0.15, release: 0.3, sustain: 0.7, pitch: P, send: 0.7, delay: 0.35 });
    },
  },

  /* ------------------------- Шаги / движение ----------------------------- */

  footstep: {
    gain: 0.95, reverb: 0.09, cd: 0.07, dur: 0.17, prio: 0,
    fn(v) {
      const t = v.t, P = v.pitch;
      const o = v.opts || {};
      let surface = 'asphalt';
      if (typeof o.surface === 'number' && Number.isFinite(o.surface)) surface = TERRAIN_SURFACE[Math.round(o.surface)] || 'asphalt';
      else if (typeof o.surface === 'string') surface = SURFACE_ALIASES[o.surface.toLowerCase()] || 'asphalt';
      const j = rand(0.94, 1.07) * P;
      // общий мягкий удар
      noiseBurst(v.sink, t, { type: 'white', dur: 0.085, gain: 0.2, filterType: 'lowpass', filterFreq: 520, filterEnd: 190, attack: 0.004, pitch: j });
      tone(v.sink, t, { type: 'sine', freq: 96, freqEnd: 58, dur: 0.085, gain: 0.14, attack: 0.004, pitch: j });
      if (surface === 'grass') {
        noiseBurst(v.sink, t, { type: 'pink', dur: 0.1, gain: 0.11, filterType: 'bandpass', filterFreq: 1200, filterQ: 0.7, attack: 0.01, pitch: j });
        noiseBurst(v.sink, t + 0.015, { type: 'white', dur: 0.07, gain: 0.035, filterType: 'bandpass', filterFreq: 2300, filterQ: 0.9, attack: 0.008, pitch: j });
      } else if (surface === 'dirt') {
        noiseBurst(v.sink, t, { type: 'pink', dur: 0.11, gain: 0.09, filterType: 'lowpass', filterFreq: 700, filterEnd: 320, attack: 0.008, pitch: j });
        noiseBurst(v.sink, t + 0.02, { type: 'white', dur: 0.04, gain: 0.03, filterType: 'bandpass', filterFreq: 1400, filterQ: 0.8, attack: 0.004, pitch: j });
      } else if (surface === 'mud') {
        noiseBurst(v.sink, t, { type: 'white', dur: 0.13, gain: 0.11, filterType: 'lowpass', filterFreq: 460, filterEnd: 240, attack: 0.01, pitch: j });
        noiseBurst(v.sink, t + 0.02, { type: 'pink', dur: 0.12, gain: 0.09, filterType: 'bandpass', filterFreq: 760, filterEnd: 420, filterQ: 1.0, attack: 0.012, pitch: j });
        tone(v.sink, t + 0.01, { type: 'sine', freq: 150, freqEnd: 86, dur: 0.09, gain: 0.06, attack: 0.008, pitch: j });
      } else if (surface === 'gravel') {
        noiseBurst(v.sink, t, { type: 'white', dur: 0.07, gain: 0.09, filterType: 'highpass', filterFreq: 2100, attack: 0.006, pitch: j });
        noiseBurst(v.sink, t + 0.02, { type: 'white', dur: 0.05, gain: 0.06, filterType: 'bandpass', filterFreq: 2700, filterQ: 1.5, attack: 0.004, pitch: j });
      } else if (surface === 'concrete') {
        noiseBurst(v.sink, t, { type: 'white', dur: 0.045, gain: 0.075, filterType: 'bandpass', filterFreq: 1450, filterQ: 1.1, attack: 0.003, pitch: j });
        noiseBurst(v.sink, t, { type: 'white', dur: 0.03, gain: 0.04, filterType: 'highpass', filterFreq: 2800, attack: 0.002, pitch: j });
        tone(v.sink, t, { type: 'triangle', freq: 210, freqEnd: 150, dur: 0.045, gain: 0.045, attack: 0.003, pitch: j });
      } else if (surface === 'rock') {
        noiseBurst(v.sink, t, { type: 'white', dur: 0.05, gain: 0.07, filterType: 'bandpass', filterFreq: 1150, filterQ: 1.3, attack: 0.004, pitch: j });
        noiseBurst(v.sink, t + 0.015, { type: 'white', dur: 0.035, gain: 0.045, filterType: 'highpass', filterFreq: 1900, attack: 0.003, pitch: j });
        tone(v.sink, t, { type: 'triangle', freq: 260, freqEnd: 180, dur: 0.055, gain: 0.045, attack: 0.003, pitch: j, send: 0.12 });
      } else if (surface === 'metal') {
        tone(v.sink, t, { type: 'triangle', freq: 330, dur: 0.06, gain: 0.065, attack: 0.003, pitch: j, send: 0.2 });
        tone(v.sink, t, { type: 'sine', freq: 660, dur: 0.05, gain: 0.028, attack: 0.003, pitch: j, send: 0.25 });
        noiseBurst(v.sink, t, { type: 'white', dur: 0.03, gain: 0.06, filterType: 'bandpass', filterFreq: 2400, filterQ: 2.2, attack: 0.002, pitch: j });
      } else if (surface === 'water') {
        noiseBurst(v.sink, t, { type: 'white', dur: 0.14, gain: 0.13, filterType: 'bandpass', filterFreq: 900, filterEnd: 1500, filterQ: 1.0, attack: 0.012, pitch: j, send: 0.15 });
        tone(v.sink, t + 0.02, { type: 'sine', freq: 220, freqEnd: 340, dur: 0.08, gain: 0.04, attack: 0.01, pitch: j });
      } else {
        noiseBurst(v.sink, t, { type: 'white', dur: 0.04, gain: 0.055, filterType: 'bandpass', filterFreq: 1650, filterQ: 1.1, attack: 0.003, pitch: j });
      }
    },
  },

  dodge: {
    gain: 0.82, reverb: 0.16, cd: 0.15, dur: 0.38, prio: 1,
    fn(v) {
      const t = v.t, P = v.pitch;
      noiseBurst(v.sink, t, { type: 'white', dur: 0.17, gain: 0.26, filterType: 'bandpass', filterFreq: 260, filterEnd: 1000, filterQ: 1.4, attack: 0.035, pitch: P, send: 0.15 });
      noiseBurst(v.sink, t + 0.08, { type: 'white', dur: 0.17, gain: 0.15, filterType: 'bandpass', filterFreq: 950, filterEnd: 280, filterQ: 1.4, attack: 0.03, pitch: P, send: 0.15 });
      tone(v.sink, t, { type: 'sine', freq: 84, freqEnd: 58, dur: 0.09, gain: 0.14, attack: 0.01, pitch: P });
    },
  },

  /* ------------------------ Квесты / прогресс ---------------------------- */

  quest_complete: {
    gain: 0.9, reverb: 0.68, cd: 0.8, dur: 2.4, prio: 3,
    fn(v) {
      const t = v.t, P = v.pitch;
      const notes = [440.0, 523.25, 659.25, 880.0];
      notes.forEach((f, i) => {
        const tt = t + i * 0.13;
        tone(v.sink, tt, { type: 'triangle', freq: f, dur: 0.95, gain: 0.105, attack: 0.005, pitch: P, send: 0.6, delay: 0.34 });
        tone(v.sink, tt, { type: 'sine', freq: f * 2, dur: 0.5, gain: 0.04, attack: 0.005, pitch: P, send: 0.65, delay: 0.34 });
      });
      [220.0, 329.63, 440.0, 554.37].forEach((f, i) => {
        tone(v.sink, t + i * 0.03, { type: 'triangle', freq: f, dur: 1.8, gain: 0.055, attack: 0.35, release: 0.7, sustain: 0.82, detune: i * 3 - 6, filterFreq: 1000, pitch: P, send: 0.55, delay: 0.2 });
      });
      tone(v.sink, t, { type: 'sine', freq: 110, dur: 1.7, gain: 0.09, attack: 0.3, release: 0.7, sustain: 0.85, pitch: P, send: 0.3 });
      noiseBurst(v.sink, t + 0.15, { type: 'white', dur: 0.9, gain: 0.03, filterType: 'highpass', filterFreq: 4800, attack: 0.2, release: 0.5, pitch: P, send: 0.6 });
    },
  },

  quest_new: {
    gain: 0.9, reverb: 0.42, cd: 0.5, dur: 1.0, prio: 2,
    fn(v) {
      const t = v.t, P = v.pitch;
      noiseBurst(v.sink, t, { type: 'white', dur: 0.3, gain: 0.045, filterType: 'bandpass', filterFreq: 1400, filterEnd: 1900, filterQ: 2.2, attack: 0.06, release: 0.15, pitch: P, send: 0.35 });
      tone(v.sink, t, { type: 'triangle', freq: 587.33, dur: 0.24, gain: 0.1, attack: 0.006, pitch: P, send: 0.4, delay: 0.25 });
      tone(v.sink, t + 0.14, { type: 'triangle', freq: 880.0, dur: 0.4, gain: 0.09, attack: 0.006, pitch: P, send: 0.48, delay: 0.3 });
      tone(v.sink, t + 0.14, { type: 'sine', freq: 1760, dur: 0.22, gain: 0.03, attack: 0.006, pitch: P, send: 0.55, delay: 0.3 });
      tone(v.sink, t, { type: 'sine', freq: 146.83, dur: 0.6, gain: 0.07, attack: 0.05, release: 0.2, sustain: 0.8, pitch: P, send: 0.25 });
    },
  },

  trade: {
    gain: 0.85, reverb: 0.22, cd: 0.15, dur: 0.5, prio: 1,
    fn(v) {
      const t = v.t, P = v.pitch;
      const coin = (tt, f, g) => {
        tone(v.sink, tt, { type: 'triangle', freq: f, dur: 0.18, gain: 0.075 * g, attack: 0.002, pitch: P, send: 0.3 });
        tone(v.sink, tt, { type: 'sine', freq: f * 1.48, dur: 0.11, gain: 0.04 * g, attack: 0.002, pitch: P, send: 0.3 });
        noiseBurst(v.sink, tt, { type: 'white', dur: 0.02, gain: 0.075 * g, filterType: 'bandpass', filterFreq: 3200, filterQ: 1.4, attack: 0.001, pitch: P });
      };
      coin(t, 2400, 1.0);
      coin(t + 0.075, 3130, 0.85);
      coin(t + 0.16, 3720, 0.7);
      noiseBurst(v.sink, t + 0.02, { type: 'pink', dur: 0.14, gain: 0.05, filterType: 'bandpass', filterFreq: 1800, filterQ: 0.8, attack: 0.02, release: 0.05, pitch: P, send: 0.15 });
      tone(v.sink, t, { type: 'sine', freq: 130, freqEnd: 90, dur: 0.08, gain: 0.1, attack: 0.004, pitch: P });
    },
  },

  level_up: {
    gain: 0.94, reverb: 0.68, cd: 1.0, dur: 2.6, prio: 3,
    fn(v) {
      const t = v.t, P = v.pitch;
      const notes = [523.25, 659.25, 783.99, 1046.5, 1318.51];
      notes.forEach((f, i) => {
        const tt = t + i * 0.095;
        tone(v.sink, tt, { type: 'triangle', freq: f, dur: 0.9, gain: 0.105, attack: 0.004, pitch: P, send: 0.62, delay: 0.36 });
        tone(v.sink, tt, { type: 'sine', freq: f * 2, dur: 0.5, gain: 0.04, attack: 0.004, pitch: P, send: 0.65, delay: 0.36 });
        tone(v.sink, tt, { type: 'sine', freq: f * 3.01, dur: 0.28, gain: 0.018, attack: 0.004, pitch: P, send: 0.6, delay: 0.3 });
      });
      tone(v.sink, t, { type: 'sine', freq: 110, dur: 1.9, gain: 0.13, attack: 0.3, release: 0.7, sustain: 0.85, pitch: P, send: 0.35 });
      tone(v.sink, t, { type: 'triangle', freq: 164.81, dur: 1.9, gain: 0.075, attack: 0.35, release: 0.7, sustain: 0.85, pitch: P, send: 0.5 });
      tone(v.sink, t, { type: 'triangle', freq: 329.63, dur: 1.8, gain: 0.045, attack: 0.4, release: 0.7, sustain: 0.85, pitch: P, send: 0.55 });
      noiseBurst(v.sink, t + 0.2, { type: 'white', dur: 1.1, gain: 0.036, filterType: 'highpass', filterFreq: 4600, attack: 0.25, release: 0.6, pitch: P, send: 0.65 });
      tone(v.sink, t + 0.52, { type: 'sine', freq: 2093, dur: 0.7, gain: 0.035, attack: 0.01, pitch: P, send: 0.75, delay: 0.45 });
    },
  },

  /* ------------------------------ Детектор ------------------------------- */

  detector_beep: {
    gain: 0.74, reverb: 0.16, cd: 0.05, dur: 0.13, prio: 0,
    fn(v) {
      const t = v.t;
      // game.js передаёт { volume, signal, artifact }: чем сильнее сигнал, тем выше тон
      const sig = numOr(v.opts && v.opts.signal, -1);
      const P = v.pitch * (sig >= 0 ? 0.88 + 0.42 * clamp(sig, 0, 1) : 1);
      tone(v.sink, t, { type: 'sine', freq: 1760, dur: 0.075, gain: 0.16, attack: 0.003, release: 0.02, sustain: 0.8, pitch: P, send: 0.15 });
      tone(v.sink, t, { type: 'sine', freq: 3520, dur: 0.05, gain: 0.03, attack: 0.003, pitch: P, send: 0.15 });
      noiseBurst(v.sink, t, { type: 'white', dur: 0.012, gain: 0.025, filterType: 'bandpass', filterFreq: 3000, filterQ: 1.4, attack: 0.001, pitch: P });
    },
  },

  detector_artifact: {
    gain: 0.8, reverb: 0.32, cd: 0.16, dur: 0.75, prio: 1,
    fn(v) {
      const t = v.t, P = v.pitch;
      const notes = [1320.0, 1660.0, 1980.0, 2640.0];
      notes.forEach((f, i) => {
        const tt = t + i * 0.07;
        tone(v.sink, tt, { type: 'triangle', freq: f, dur: 0.38, gain: 0.085, attack: 0.003, pitch: P, send: 0.42, delay: 0.22 });
        tone(v.sink, tt, { type: 'sine', freq: f * 2, dur: 0.22, gain: 0.03, attack: 0.003, pitch: P, send: 0.45, delay: 0.22 });
      });
      tone(v.sink, t, { type: 'sine', freq: 330, dur: 0.5, gain: 0.035, attack: 0.03, release: 0.15, sustain: 0.8, pitch: P, send: 0.3 });
    },
  },

  flashlight: {
    gain: 0.72, reverb: 0.05, cd: 0.06, dur: 0.1, prio: 0,
    fn(v) {
      const t = v.t, P = v.pitch;
      noiseBurst(v.sink, t, { type: 'white', dur: 0.018, gain: 0.14, filterType: 'bandpass', filterFreq: 3000, filterQ: 1.4, attack: 0.001, pitch: P });
      tone(v.sink, t, { type: 'triangle', freq: 1400, freqEnd: 900, dur: 0.028, gain: 0.075, attack: 0.001, pitch: P });
      noiseBurst(v.sink, t + 0.03, { type: 'white', dur: 0.012, gain: 0.07, filterType: 'bandpass', filterFreq: 2400, filterQ: 1.6, attack: 0.001, pitch: P });
      tone(v.sink, t, { type: 'sine', freq: 380, freqEnd: 300, dur: 0.025, gain: 0.04, attack: 0.002, pitch: P });
    },
  },

  radio_static: {
    gain: 0.8, reverb: 0.26, cd: 0.3, dur: 0.95, prio: 1,
    fn(v) {
      const t = v.t, P = v.pitch;
      const o = v.opts || {};
      const D = clamp(numOr(o.duration, 0.5), 0.15, 3);
      noiseBurst(v.sink, t, { type: 'white', dur: D, gain: 0.15, filterType: 'bandpass', filterFreq: 1800, filterQ: 0.5, attack: 0.035, release: 0.12, sustain: 0.85, pitch: P, send: 0.3 });
      noiseBurst(v.sink, t, { type: 'pink', dur: D, gain: 0.07, filterType: 'lowpass', filterFreq: 900, attack: 0.04, release: 0.12, sustain: 0.85, pitch: P, send: 0.15 });
      tone(v.sink, t, { type: 'sine', freq: 60, dur: D, gain: 0.055, attack: 0.04, release: 0.12, sustain: 0.85, pitch: P });
      tone(v.sink, t + 0.05, { type: 'square', freq: 320, freqEnd: 360, dur: D * 0.8, gain: 0.022, attack: 0.08, release: 0.15, sustain: 0.7, filterFreq: 900, pitch: P, send: 0.3 });
      for (let i = 0; i < 5; i++) {
        const tt = t + rand(0.02, D);
        noiseBurst(v.sink, tt, { type: 'white', dur: rand(0.012, 0.03), gain: rand(0.06, 0.14), filterType: 'highpass', filterFreq: rand(2400, 4200), attack: 0.001, pitch: P, send: 0.25 });
      }
      tone(v.sink, t + D * 0.75, { type: 'sine', freq: 980, freqEnd: 720, dur: 0.16, gain: 0.035, attack: 0.02, pitch: P, send: 0.4 });
    },
  },
};

/* ========================================================================== */
/*  Музыка: конфигурация сцен и вспомогательные «инструменты»                 */
/* ========================================================================== */

const MUSIC_CONFIG = {
  title:    { stepDur: 0.5,  fadeIn: 3.2, fadeOut: 2.6, delayTime: 0.46, delayFeedback: 0.38, bed: 'title' },
  explore:  { stepDur: 0.55, fadeIn: 2.8, fadeOut: 2.4, delayTime: 0.47, delayFeedback: 0.36, bed: 'explore' },
  combat:   { stepDur: 0.14, fadeIn: 1.0, fadeOut: 1.3, delayTime: 0.28, delayFeedback: 0.26, bed: 'combat' },
  emission: { stepDur: 0.25, fadeIn: 1.4, fadeOut: 1.7, delayTime: 0.42, delayFeedback: 0.32, bed: 'emission' },
  ending:   { stepDur: 0.6,  fadeIn: 3.0, fadeOut: 2.6, delayTime: 0.5,  delayFeedback: 0.36, bed: 'ending' },
};

/* ------------------------------ Инструменты ------------------------------- */

/** Мягкий перебор/гитара: пила + треугольник через затухающий фильтр. */
function mGuitar(eng, m, t, midi, gain = 0.06, o = {}) {
  const f = midiToFreq(midi);
  const dur = o.dur != null ? o.dur : 1.9;
  const send = o.send != null ? o.send : 0.5;
  const del = o.delay != null ? o.delay : 0.42;
  tone(m.sink, t, {
    type: 'sawtooth', freq: f, dur, gain, attack: 0.006, detune: -5,
    filterFreq: 1750, filterEnd: 500, filterQ: 2.4, filterWhen: dur * 0.72,
    send, delay: del,
  });
  tone(m.sink, t, {
    type: 'triangle', freq: f, dur: dur * 0.82, gain: gain * 0.62, attack: 0.008, detune: 6,
    filterFreq: 2500, filterEnd: 900, filterQ: 1.0, filterWhen: dur * 0.6,
    send, delay: del,
  });
  noiseBurst(m.sink, t, {
    type: 'white', dur: 0.035, gain: gain * 0.28,
    filterType: 'bandpass', filterFreq: 2400, filterQ: 1.3, attack: 0.001, send: 0.25,
  });
}

/** Колокольчик: основной тон + негармонические партиалы. */
function mBell(m, t, midi, gain = 0.022, o = {}) {
  const f = midiToFreq(midi);
  const dur = o.dur != null ? o.dur : 2.9;
  const send = o.send != null ? o.send : 0.82;
  tone(m.sink, t, { type: 'sine', freq: f, dur, gain, attack: 0.004, send, delay: 0.52 });
  tone(m.sink, t, { type: 'sine', freq: f * 2.005, dur: dur * 0.55, gain: gain * 0.34, attack: 0.003, send, delay: 0.5 });
  tone(m.sink, t, { type: 'sine', freq: f * 2.76, dur: dur * 0.34, gain: gain * 0.2, attack: 0.003, send, delay: 0.45 });
  noiseBurst(m.sink, t, { type: 'white', dur: 0.03, gain: gain * 0.5, filterType: 'highpass', filterFreq: 5000, attack: 0.002, send: 0.5 });
}

/** Фортепианоподобная нота: треугольник + синус с быстрым спадом фильтра. */
function mPiano(m, t, midi, gain = 0.06, o = {}) {
  const f = midiToFreq(midi);
  const dur = o.dur != null ? o.dur : 2.2;
  tone(m.sink, t, {
    type: 'triangle', freq: f, dur, gain, attack: 0.006,
    filterFreq: 3200, filterEnd: 850, filterQ: 0.5, filterWhen: dur * 0.8,
    send: 0.48, delay: 0.3,
  });
  tone(m.sink, t, { type: 'sine', freq: f * 2, dur: dur * 0.55, gain: gain * 0.28, attack: 0.004, send: 0.5, delay: 0.3 });
  tone(m.sink, t, { type: 'sine', freq: f, dur: dur * 0.9, gain: gain * 0.5, attack: 0.004, send: 0.4, delay: 0.3 });
}

/** Бочка/пульс: низкий синус с падением частоты + короткий клик. */
function mKick(m, t, gain = 0.32) {
  tone(m.sink, t, { type: 'sine', freq: 118, freqEnd: 42, dur: 0.34, gain, attack: 0.002, send: 0.08 });
  noiseBurst(m.sink, t, { type: 'white', dur: 0.025, gain: gain * 0.2, filterType: 'lowpass', filterFreq: 900, attack: 0.001 });
}

/** Том. */
function mTom(m, t, gain = 0.14, pitch = 1) {
  tone(m.sink, t, { type: 'sine', freq: 142 * pitch, freqEnd: 68 * pitch, dur: 0.3, gain, attack: 0.003, send: 0.14 });
  noiseBurst(m.sink, t, { type: 'pink', dur: 0.06, gain: gain * 0.22, filterType: 'lowpass', filterFreq: 500, attack: 0.002 });
}

/** Малый барабан / рёбро: шумовой всплеск + низкий тон. */
function mSnare(m, t, gain = 0.1) {
  noiseBurst(m.sink, t, { type: 'white', dur: 0.16, gain, filterType: 'bandpass', filterFreq: 1800, filterQ: 0.7, attack: 0.002, send: 0.2 });
  noiseBurst(m.sink, t, { type: 'white', dur: 0.055, gain: gain * 0.5, filterType: 'highpass', filterFreq: 3600, attack: 0.001 });
  tone(m.sink, t, { type: 'triangle', freq: 195, freqEnd: 150, dur: 0.085, gain: gain * 0.55, attack: 0.002, send: 0.1 });
}

/** Хэт. */
function mHat(m, t, gain = 0.028) {
  noiseBurst(m.sink, t, { type: 'white', dur: 0.05, gain, filterType: 'highpass', filterFreq: 7200, attack: 0.001, send: 0.1 });
}

/** Индустриальный металлический удар: негармонические партиалы + шум. */
function mClang(m, t, gain = 0.03, base = 156) {
  const partials = [1.0, 1.63, 2.32, 3.17, 4.41, 5.93];
  const gains = [1.0, 0.62, 0.46, 0.32, 0.22, 0.14];
  const durs = [1.9, 1.5, 1.15, 0.85, 0.6, 0.42];
  for (let i = 0; i < partials.length; i++) {
    tone(m.sink, t, {
      type: i === 0 ? 'triangle' : 'sine',
      freq: base * partials[i], dur: durs[i], gain: gain * gains[i],
      attack: 0.002, send: 0.72, delay: 0.28,
    });
  }
  noiseBurst(m.sink, t, { type: 'white', dur: 0.06, gain: gain * 1.4, filterType: 'bandpass', filterFreq: 1300, filterQ: 1.6, attack: 0.001, send: 0.6 });
  noiseBurst(m.sink, t, { type: 'pink', dur: 0.35, gain: gain * 0.7, filterType: 'lowpass', filterFreq: 500, attack: 0.005, send: 0.5 });
}

/** Глухой низкий удар/вздох (атмосферный «бум»). */
function mBoom(m, t, gain = 0.07) {
  tone(m.sink, t, { type: 'sine', freq: 72, freqEnd: 33, dur: 1.9, gain, attack: 0.03, release: 0.9, sustain: 0.6, send: 0.5 });
  noiseBurst(m.sink, t, { type: 'brown', dur: 0.95, gain: gain * 0.45, filterType: 'lowpass', filterFreq: 210, attack: 0.05, release: 0.5, send: 0.45 });
}

/* ========================================================================== */
/*  Класс AudioEngine                                                         */
/* ========================================================================== */

export class AudioEngine {
  constructor() {
    this.ctx = null;
    this._ready = false;
    this.unlocked = false;
    this.muted = false;

    this._vol = { master: 0.85, music: 0.7, sfx: 0.85 };

    this._bufs = null;
    this._masterGain = null;
    this._comp = null;
    this._outGain = null;
    this._final = null;
    this._musicBus = null;
    this._sfxBus = null;
    this._musicVerb = null;
    this._sfxVerb = null;
    this._sfxDirect = null;

    this._music = null;
    this._musicWanted = null;
    this._scene = 'none';

    this._env = {
      threat: 0, radiation: 0, hp: 1, anomalyNear: 0,
      emissionPhase: 'calm', weather: 'clear', timeOfDay: 12, night: 0,
    };
    this._sm = { threat: 0, radiation: 0, hp: 1, anomalyNear: 0, emission: 0, night: 0 };

    this._voices = [];
    this._lastPlay = Object.create(null);
    this._loops = Object.create(null);

    this._rain = null;
    this._rainTarget = -1;
    this._rainManual = null;
    this._rainManualGain = 1;

    this._hbClock = 0;
    this._unlockPromise = null;

    this._errCount = 0;
    this._errSeen = new Set();
    this.lastError = null;
  }

  /* --------------------------- Публичный API ----------------------------- */

  /**
   * Создать/возобновить AudioContext. Вызывать из обработчика жеста
   * (pointerdown / keydown / click). Повторные вызовы безопасны.
   * @returns {Promise<boolean>} true, если контекст запущен.
   */
  async unlock() {
    try {
      if (this.unlocked && this.ctx && this.ctx.state === 'running') return true;
      if (this._unlockPromise) {
        // Не «залипаем» на resume(), который браузер отложил до жеста.
        const prev = await withTimeout(this._unlockPromise, 650, null);
        if (prev === true) return true;
        if (this.unlocked && this.ctx && this.ctx.state === 'running') return true;
      }
      const p = (async () => {
        try {
          const AC = getAudioContextCtor();
          if (!AC) return false;
          // Контекст мог быть закрыт извне — пересоздаём граф с нуля.
          if (this.ctx && this.ctx.state === 'closed') {
            this.ctx = null;
            this._ready = false;
            this._final = null;
            this._bufs = null;
            this._rain = null;
            this._loops = Object.create(null);
            this._music = null;
            this._sfxDirect = null;
          }
          if (!this.ctx) this._init();
          if (!this.ctx) return false;
          if (this.ctx.state === 'suspended') {
            try { await withTimeout(this.ctx.resume(), 600, undefined); } catch (_) {}
          }
          this.unlocked = this.ctx.state === 'running';
          try { this._applyVolumes(true); } catch (_) {}
          this._syncRain(true);
          if (this._musicWanted && !this._music) this.startMusic(this._musicWanted);
          return this.unlocked;
        } catch (e) {
          this._warn(e);
          return false;
        }
      })();
      this._unlockPromise = p;
      try {
        return await p;
      } finally {
        if (this._unlockPromise === p) this._unlockPromise = null;
      }
    } catch (e) {
      this._warn(e);
      return false;
    }
  }

  /** Громкости 0..1; можно передавать частично. Возвращает актуальные значения. */
  setVolumes(v) {
    try {
      if (v && typeof v === 'object') {
        for (const k of ['master', 'music', 'sfx']) {
          if (v[k] != null && Number.isFinite(+v[k])) this._vol[k] = clamp(+v[k], 0, 1);
        }
        this._applyVolumes();
      }
      return { master: this._vol.master, music: this._vol.music, sfx: this._vol.sfx };
    } catch (e) {
      this._warn(e);
      return { master: this._vol.master, music: this._vol.music, sfx: this._vol.sfx };
    }
  }

  /**
   * Необязательный хелпер: игра может сообщать погоду сразу при смене
   * (аудио также берёт weather из update). Влияет на громкость дождя.
   */
  setWeather(weather) {
    try {
      if (typeof weather === 'string' && weather) {
        this._env.weather = weather.toLowerCase();
        if (this.ctx && this._ready) this._syncRain();
      }
      return this._env.weather;
    } catch (e) {
      this._warn(e);
      return this._env.weather;
    }
  }

  /**
   * Сменить сцену: музыка (с кроссфейдом), дождь/эмбиент по погоде,
   * сброс ручных лупов. 'menu' звучит как приглушённый title.
   * 'none' / 'off' / 'silent' — остановить музыку.
   */
  setScene(scene) {
    try {
      if (scene == null) { this.stopMusic(); return; }
      const s = String(scene).toLowerCase();
      if (s === 'none' || s === 'off' || s === 'silent' || s === 'stop') {
        this._scene = 'none';
        this._rainManual = null;
        this._stopLoop('artifact_hum');
        this._stopLoop('helicopter');
        this.stopMusic();
        this._syncRain();
        return;
      }
      const kind = s === 'menu' ? 'title' : s;
      if (!MUSIC_CONFIG[kind]) {
        this._warnOnce('scene:' + s, new Error('unknown music scene: ' + s));
        return;
      }
      const changed = this._scene !== s;
      this._scene = s;
      if (changed) {
        this._rainManual = null;
        this._stopLoop('artifact_hum');
        this._stopLoop('helicopter');
      }
      if (s === 'combat') this._sm.threat = Math.max(this._sm.threat, 0.55);
      if (s === 'emission') {
        this._sm.emission = Math.max(this._sm.emission, 0.6);
        this._sm.threat = Math.max(this._sm.threat, 0.45);
      }
      this.startMusic(s);
      if (this.ctx && this._ready) this._syncRain();
      else this._ensureRain();
    } catch (e) {
      this._warn(e);
    }
  }

  /**
   * Каждый кадр: адаптация интенсивности музыки, дождя, сердцебиения.
   * info: { threat, radiation, hp, anomalyNear, emissionPhase, timeOfDay, weather }
   */
  update(dt, info) {
    try {
      const rawDt = Number.isFinite(+dt) ? +dt : 0;
      const d = clamp(rawDt, 0, 0.25);
      const i = info && typeof info === 'object' ? info : {};

      // --- нормализация входа ---
      let threat = numOr(i.threat, 0);
      if (threat > 1.5) threat = threat / 100;
      threat = clamp(threat, 0, 1);

      let hp = 1;
      if (i.hp != null && Number.isFinite(+i.hp)) {
        const hpN = +i.hp;
        hp = clamp(hpN > 1.5 ? hpN / 100 : hpN, 0, 1);
      }

      let rad = 0;
      if (i.radiation != null && Number.isFinite(+i.radiation)) {
        const r = +i.radiation;
        rad = clamp(r > 1.5 ? r / 100 : r, 0, 1);
      }

      let an = 0;
      if (i.anomalyNear === true) an = 1;
      else if (typeof i.anomalyNear === 'number' && Number.isFinite(i.anomalyNear)) {
        an = i.anomalyNear > 1 ? clamp(1 / i.anomalyNear, 0, 1) : clamp(i.anomalyNear, 0, 1);
      }

      const ph = typeof i.emissionPhase === 'string' ? i.emissionPhase.toLowerCase() : '';
      let emis;
      if (ph === 'active') emis = 1;
      else if (ph === 'warning') emis = 0.65;
      else if (ph === 'after') emis = 0.35;
      else if (ph === 'calm') emis = 0.15;
      else emis = this._scene === 'emission' ? 0.7 : 0;

      if (typeof i.weather === 'string') this._env.weather = i.weather.toLowerCase();
      let nightTarget = this._env.night;
      if (i.timeOfDay != null && Number.isFinite(+i.timeOfDay)) {
        const tv = +i.timeOfDay;
        const hour = tv > 1 ? ((tv % 24) + 24) % 24 : tv * 24;
        this._env.timeOfDay = hour;
        if (hour >= 21 || hour < 5) nightTarget = 1;
        else if (hour >= 19) nightTarget = (hour - 19) / 2;
        else if (hour < 7) nightTarget = (7 - hour) / 2;
        else nightTarget = 0;
      }
      this._env.threat = threat;
      this._env.radiation = rad;
      this._env.hp = hp;
      this._env.anomalyNear = an;
      if (ph) this._env.emissionPhase = ph;

      if (d > 0) {
        const s = this._sm;
        const k = 1 - Math.exp(-2.2 * d);
        s.threat += (threat - s.threat) * k;
        s.radiation += (rad - s.radiation) * (1 - Math.exp(-1.5 * d));
        s.hp += (hp - s.hp) * (1 - Math.exp(-3.0 * d));
        s.anomalyNear += (an - s.anomalyNear) * (1 - Math.exp(-2.0 * d));
        s.emission += (emis - s.emission) * (1 - Math.exp(-1.8 * d));
        s.night += (nightTarget - s.night) * (1 - Math.exp(-0.8 * d));
      }

      if (!this.ctx || !this._ready) return;

      this._syncRain();
      this._updateHeartbeat(d);

      // подчистка голосов, если update зовут часто
      if (this._voices.length) this._pruneVoices(this.ctx.currentTime);
    } catch (e) {
      this._warn(e);
    }
  }

  /**
   * Воспроизвести SFX. opts: { volume, pan, pitch|rate, delay, duration,
   * surface, on, reverb, force }. Возвращает true, если звук поставлен в очередь.
   */
  play(name, opts) {
    try {
      if (!name || typeof name !== 'string') return false;
      const o = opts && typeof opts === 'object' ? opts : {};
      const key = name.toLowerCase();

      // управляемые лупы
      if (key === 'rain') return this._handleRain(o);
      if (key === 'artifact_hum' || key === 'helicopter') {
        if (o.on === false || o.stop) { this._stopLoop(key); return true; }
        if (o.on === true || o.loop === true) {
          if (!this.ctx || !this._ready) return false;
          return this._startLoop(key, o);
        }
        // Без on/loop — обычный одиночный звук (пролёт вертолёта / короткий гул).
      }

      if (!this.ctx || !this._ready || this.ctx.state !== 'running') return false;
      if (this.muted || this._vol.sfx <= 0.001) return false;

      const def = SFX_DEFS[key];
      if (!def) {
        this._warnOnce('sfx:' + key, new Error('unknown sfx: ' + key));
        return false;
      }

      const ctx = this.ctx;
      const now = ctx.currentTime;
      const cd = def.cd != null ? def.cd : 0.03;
      const last = this._lastPlay[key];
      if (!o.force && last != null && now - last < cd) return false;
      this._lastPlay[key] = now;

      this._pruneVoices(now);
      const prio = def.prio || 0;
      if (this._voices.length >= MAX_SFX) {
        let idx = -1, low = Infinity;
        for (let k = 0; k < this._voices.length; k++) {
          if (this._voices[k].prio < low) { low = this._voices[k].prio; idx = k; }
        }
        if (idx >= 0 && low < prio) this._killVoice(this._voices[idx]);
        else return false;
      }

      const userVol = clamp(numOr(o.volume, numOr(o.gain, 1)), 0, 2);
      const gain = clamp((def.gain != null ? def.gain : 0.8) * userVol, 0, 2);
      const t = now + 0.012 + clamp(numOr(o.delay, 0), 0, 1.5);
      const pitch = clamp(numOr(o.pitch, numOr(o.rate, 1)), 0.5, 2);
      const pan = clamp(numOr(o.pan, def.pan || 0), -1, 1);

      const out = ctx.createGain();
      out.gain.value = gain;
      let tail = out;
      let panner = null;
      if (typeof ctx.createStereoPanner === 'function') {
        try {
          panner = ctx.createStereoPanner();
          panner.pan.value = pan;
          out.connect(panner);
          tail = panner;
        } catch (_) { panner = null; tail = out; }
      }
      tail.connect(this._sfxBus);

      let sg = null;
      const rev = clamp(numOr(o.reverb, def.reverb != null ? def.reverb : 0), 0, 1.6);
      if (rev > 0.001 && this._sfxVerb) {
        sg = ctx.createGain();
        sg.gain.value = rev;
        tail.connect(sg);
        sg.connect(this._sfxVerb);
      }

      const sink = { ctx, dest: out, sendDest: null, delayDest: null, bufs: this._bufs, voices: null };
      const v = { ctx, sink, out, t, pitch, opts: o, engine: this };

      const baseDur = Math.max(def.dur || 0.3, numOr(o.duration, 0) + 0.25);
      const endAt = t + baseDur + 0.35;

      const rec = {
        name: key, start: t, end: endAt, prio, dead: false, timer: null,
        kill: () => {
          if (rec.dead) return;
          rec.dead = true;
          if (rec.timer) { clearTimeout(rec.timer); rec.timer = null; }
          try { out.disconnect(); } catch (_) {}
          if (panner) { try { panner.disconnect(); } catch (_) {} }
          if (sg) { try { sg.disconnect(); } catch (_) {} }
        },
      };
      rec.timer = setTimeout(() => { this._killVoice(rec); }, Math.max(40, (endAt - now) * 1000 + 120));
      this._voices.push(rec);

      try {
        def.fn(v);
      } catch (e) {
        this._warn(e);
        this._killVoice(rec);
        return false;
      }
      return true;
    } catch (e) {
      this._warn(e);
      return false;
    }
  }

  /** Запустить музыку сцены (с кроссфейдом). Безопасно до unlock — стартует после. */
  startMusic(scene) {
    try {
      const s = scene == null ? 'explore' : String(scene).toLowerCase();
      const kind = s === 'menu' ? 'title' : s;
      if (!MUSIC_CONFIG[kind]) {
        this._warnOnce('music:' + s, new Error('unknown music scene: ' + s));
        return false;
      }
      this._musicWanted = s;
      if (this._scene === 'none' || this._scene == null) this._scene = s;
      if (!this.ctx || !this._ready) return false;

      const cur = this._music;
      if (cur && !cur.dead && cur.kind === kind) {
        cur.scene = s;
        return true;
      }
      if (cur && !cur.dead) this._fadeOutScene(cur, cur.cfg ? cur.cfg.fadeOut : 1.8);

      const m = this._createScene(s);
      this._music = m;
      this._tick(m);
      m.timer = setInterval(() => this._tick(m), SCHED_INTERVAL_MS);
      return true;
    } catch (e) {
      this._warn(e);
      return false;
    }
  }

  /** Остановить музыку с затуханием. Дождь/эмбиент и лупы не трогает. */
  stopMusic(fade) {
    try {
      this._musicWanted = null;
      const m = this._music;
      this._music = null;
      if (m) this._fadeOutScene(m, fade != null ? fade : 1.3);
    } catch (e) {
      this._warn(e);
    }
  }

  /** Mute без остановки планировщика: сцена продолжает идти, звук возвращается сразу. */
  setMuted(flag) {
    try {
      this.muted = !!flag;
      if (this.ctx && this._ready) this._applyVolumes(false, true);
      return this.muted;
    } catch (e) {
      this._warn(e);
      return this.muted;
    }
  }

  /* ----------------------- Дополнительные методы ------------------------- */

  /** Снимок состояния — для тестового стенда и QA. */
  getDebugState() {
    try {
      return {
        supported: !!getAudioContextCtor(),
        unlocked: !!this.unlocked,
        ready: !!this._ready,
        ctxState: this.ctx ? this.ctx.state : 'none',
        scene: this._scene,
        musicWanted: this._musicWanted,
        musicScene: this._music ? this._music.kind : null,
        musicStep: this._music ? this._music.step : 0,
        musicElapsed: this._music ? +this._music.elapsed.toFixed(1) : 0,
        voices: this._voices.length,
        loops: Object.keys(this._loops),
        rainTarget: +this._rainTarget.toFixed(2),
        rainActive: !!this._rain,
        volumes: { master: this._vol.master, music: this._vol.music, sfx: this._vol.sfx },
        muted: this.muted,
        errors: this._errCount,
        lastError: this.lastError ? String(this.lastError.message || this.lastError) : null,
        env: { threat: +this._sm.threat.toFixed(2), radiation: +this._sm.radiation.toFixed(2), hp: +this._sm.hp.toFixed(2), anomalyNear: +this._sm.anomalyNear.toFixed(2), emission: +this._sm.emission.toFixed(2) },
      };
    } catch (e) {
      return { error: String(e && e.message || e) };
    }
  }

  /** Полная остановка: музыка, лупы, реверб, закрытие контекста. */
  dispose() {
    try {
      this.stopMusic(0.2);
      this._stopLoop('artifact_hum');
      this._stopLoop('helicopter');
      this._rainManual = 'off';
      try { if (this._rain) this._rain.out.gain.value = 0; } catch (_) {}
      for (const rec of this._voices.slice()) this._killVoice(rec);
      this._voices.length = 0;
      // Сбрасываем ссылки, чтобы экземпляр можно было снова unlock() после dispose().
      this._rain = null;
      this._rainTarget = -1;
      this._rainManual = null;
      this._loops = Object.create(null);
      this._lastPlay = Object.create(null);
      this._hbClock = 0;
      this._music = null;
      this._musicWanted = null;
      this._sfxDirect = null;
      this._final = null;
      this._bufs = null;
      if (this.ctx) {
        const ctx = this.ctx;
        this.ctx = null;
        this._masterGain = null;
        this._comp = null;
        this._outGain = null;
        this._musicBus = null;
        this._sfxBus = null;
        this._musicVerb = null;
        this._sfxVerb = null;
        this._reverbIn = null;
        this._conv = null;
        this._reverbOut = null;
        this._ready = false;
        this.unlocked = false;
        setTimeout(() => { try { ctx.close(); } catch (_) {} }, 900);
      } else {
        this._ready = false;
        this.unlocked = false;
      }
    } catch (e) {
      this._warn(e);
    }
  }

  /* --------------------------- Инициализация ----------------------------- */

  _init() {
    try {
      const AC = getAudioContextCtor();
      if (!AC) return false;
      if (this.ctx) return true;
      let ctx;
      try {
        ctx = new AC({ latencyHint: 'interactive' });
      } catch (_) {
        try { ctx = new AC(); } catch (e) { this._warn(e); return false; }
      }
      this.ctx = ctx;
      this._bufs = {
        white: makeNoise(ctx, 'white', NOISE_SECONDS),
        pink: makeNoise(ctx, 'pink', NOISE_SECONDS),
        brown: makeNoise(ctx, 'brown', NOISE_SECONDS),
      };

      const masterGain = ctx.createGain();
      masterGain.gain.value = 0.0001;
      const hp = ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.value = 24;
      hp.Q.value = 0.5;
      const comp = ctx.createDynamicsCompressor();
      try {
        comp.threshold.value = -16;
        comp.knee.value = 22;
        comp.ratio.value = 6;
        comp.attack.value = 0.004;
        comp.release.value = 0.22;
      } catch (_) {}
      const outGain = ctx.createGain();
      outGain.gain.value = 0.92;
      masterGain.connect(hp);
      hp.connect(comp);
      comp.connect(outGain);
      // Мягкий ограничитель на выходе — страховка от клиппинга (прозрачен до 0.7).
      let shaper = null;
      try {
        if (typeof ctx.createWaveShaper === 'function') {
          shaper = ctx.createWaveShaper();
          shaper.curve = makeSoftClipCurve(2049, 0.7, 0.95);
          try { shaper.oversample = '2x'; } catch (_) {}
          outGain.connect(shaper);
          shaper.connect(ctx.destination);
        }
      } catch (e) {
        this._warn(e);
        shaper = null;
      }
      if (!shaper) outGain.connect(ctx.destination);

      const musicBus = ctx.createGain();
      musicBus.gain.value = 0.0001;
      musicBus.connect(masterGain);
      const sfxBus = ctx.createGain();
      sfxBus.gain.value = 0.0001;
      sfxBus.connect(masterGain);

      // Реверб: один процедурный convolver, раздельные посылы музыки и SFX
      const reverbIn = ctx.createGain();
      reverbIn.gain.value = 1;
      let conv = null;
      try {
        conv = ctx.createConvolver();
        conv.buffer = makeReverbIR(ctx, REVERB_SECONDS, 2.5, 0.34);
        try { conv.normalize = false; } catch (_) {}
      } catch (e) { this._warn(e); conv = null; }
      const reverbOut = ctx.createGain();
      reverbOut.gain.value = 0.78;
      if (conv) {
        reverbIn.connect(conv);
        conv.connect(reverbOut);
        reverbOut.connect(masterGain);
      }
      const musicVerb = ctx.createGain();
      musicVerb.gain.value = 0.0001;
      musicVerb.connect(reverbIn);
      const sfxVerb = ctx.createGain();
      sfxVerb.gain.value = 0.0001;
      sfxVerb.connect(reverbIn);

      this._masterGain = masterGain;
      this._hp = hp;
      this._comp = comp;
      this._outGain = outGain;
      this._final = shaper || outGain;
      this._musicBus = musicBus;
      this._sfxBus = sfxBus;
      this._reverbIn = reverbIn;
      this._conv = conv;
      this._reverbOut = reverbOut;
      this._musicVerb = musicVerb;
      this._sfxVerb = sfxVerb;
      this._sfxDirect = { ctx, dest: sfxBus, sendDest: null, delayDest: null, bufs: this._bufs, voices: null };

      this._ready = true;
      this._applyVolumes(true);
      return true;
    } catch (e) {
      this._warn(e);
      this.ctx = null;
      this._ready = false;
      return false;
    }
  }

  _applyVolumes(immediate, fast) {
    if (!this.ctx || !this._ready) return;
    const ctx = this.ctx;
    const tau = immediate ? 0.01 : (fast ? 0.03 : 0.08);
    const m = this.muted ? 0 : this._vol.master;
    try {
      glide(this._masterGain.gain, m * MASTER_SCALE, ctx, tau);
      glide(this._musicBus.gain, this._vol.music * MUSIC_BUS_SCALE, ctx, tau);
      glide(this._sfxBus.gain, this._vol.sfx * SFX_BUS_SCALE, ctx, tau);
      if (this._musicVerb) glide(this._musicVerb.gain, this._vol.music * 0.85, ctx, tau);
      if (this._sfxVerb) glide(this._sfxVerb.gain, this._vol.sfx * 0.9, ctx, tau);
    } catch (e) {
      this._warn(e);
    }
  }

  /* ------------------------------ SFX пул -------------------------------- */

  _pruneVoices(now) {
    if (!this._voices.length) return;
    for (let i = this._voices.length - 1; i >= 0; i--) {
      const rec = this._voices[i];
      if (!rec || rec.dead || now >= rec.end) this._killVoice(rec);
    }
  }

  _killVoice(rec) {
    if (!rec) return;
    try { if (!rec.dead) rec.kill(); } catch (_) {}
    const i = this._voices.indexOf(rec);
    if (i >= 0) this._voices.splice(i, 1);
  }

  /* --------------------------- Управляемые лупы -------------------------- */

  _handleRain(o) {
    try {
      const on = o.on !== undefined ? !!o.on : !o.stop;
      this._rainManual = on ? 'on' : 'off';
      if (o.volume != null && Number.isFinite(+o.volume)) this._rainManualGain = clamp(+o.volume, 0, 2);
      if (this.ctx && this._ready) this._syncRain(true);
      else if (on) this._ensureRain();
      return true;
    } catch (e) {
      this._warn(e);
      return false;
    }
  }

  _computeRainTarget() {
    let target = 0;
    const s = this._scene;
    if (s === 'title' || s === 'menu') target = 0.27;
    else if (s === 'ending') target = 0.08;
    if (s === 'ending') {
      // финал — тише и без погодного шума
    } else {
      const w = String(this._env.weather || '').toLowerCase();
      const wMap = {
        rain: 0.28, storm: 0.4, thunderstorm: 0.42, drizzle: 0.2,
        fog: 0.05, overcast: 0.03, cloud: 0.03, clear: 0, snow: 0.07,
      };
      if (wMap[w] != null) target = Math.max(target, wMap[w]);
    }
    if (this._rainManual === 'on') target = 0.34 * this._rainManualGain;
    else if (this._rainManual === 'off') target = 0;
    return clamp(target, 0, 0.7);
  }

  _syncRain(force) {
    try {
      if (!this.ctx || !this._ready) return;
      const target = this._computeRainTarget();
      if (target > 0.004 && !this._rain) this._ensureRain();
      if (!this._rain) { this._rainTarget = 0; return; }
      if (force || Math.abs(target - this._rainTarget) > 0.012) {
        this._rainTarget = target;
        glide(this._rain.out.gain, target, this.ctx, force ? 0.06 : 0.6);
      }
    } catch (e) {
      this._warn(e);
    }
  }

  _ensureRain() {
    try {
      if (this._rain || !this.ctx || !this._ready) return;
      const ctx = this.ctx;
      const out = ctx.createGain();
      out.gain.value = 0;
      out.connect(this._sfxBus);

      const send = ctx.createGain();
      send.gain.value = 0.22;
      out.connect(send);
      send.connect(this._sfxVerb);

      // Медленное «дыхание» дождя
      const lfoGain = ctx.createGain();
      lfoGain.gain.value = 0.74;
      lfoGain.connect(out);
      const lfo = ctx.createOscillator();
      lfo.frequency.value = 0.09;
      const lfoDepth = ctx.createGain();
      lfoDepth.gain.value = 0.26;
      lfo.connect(lfoDepth);
      lfoDepth.connect(lfoGain.gain);
      try { lfo.start(); } catch (_) {}

      const sources = [];
      const nodes = [out, send, lfoGain, lfo, lfoDepth];

      // Слой 1: широкий «шорох» дождя
      {
        const s = ctx.createBufferSource();
        s.buffer = this._bufs.white;
        s.loop = true;
        const hp = ctx.createBiquadFilter();
        hp.type = 'highpass';
        hp.frequency.value = 850;
        hp.Q.value = 0.6;
        const lp = ctx.createBiquadFilter();
        lp.type = 'lowpass';
        lp.frequency.value = 6800;
        lp.Q.value = 0.5;
        const g = ctx.createGain();
        g.gain.value = 0.5;
        s.connect(hp);
        hp.connect(lp);
        lp.connect(g);
        g.connect(lfoGain);
        try { s.start(0, rand(0, 1.5)); } catch (_) {}
        sources.push(s);
        nodes.push(s, hp, lp, g);
      }
      // Слой 2: «шелест» капель
      {
        const s = ctx.createBufferSource();
        s.buffer = this._bufs.pink;
        s.loop = true;
        const bp = ctx.createBiquadFilter();
        bp.type = 'bandpass';
        bp.frequency.value = 1900;
        bp.Q.value = 0.6;
        const g = ctx.createGain();
        g.gain.value = 0.42;
        s.connect(bp);
        bp.connect(g);
        g.connect(lfoGain);
        try { s.start(0, rand(0, 1.5)); } catch (_) {}
        sources.push(s);
        nodes.push(s, bp, g);
      }
      // Слой 3: низкий гул по крыше/листве
      {
        const s = ctx.createBufferSource();
        s.buffer = this._bufs.brown;
        s.loop = true;
        const lp = ctx.createBiquadFilter();
        lp.type = 'lowpass';
        lp.frequency.value = 260;
        lp.Q.value = 0.5;
        const g = ctx.createGain();
        g.gain.value = 0.32;
        s.connect(lp);
        lp.connect(g);
        g.connect(out);
        try { s.start(0, rand(0, 1.5)); } catch (_) {}
        sources.push(s);
        nodes.push(s, lp, g);
      }

      this._rain = { out, send, sources, nodes };
    } catch (e) {
      this._warn(e);
      this._rain = null;
    }
  }

  _startLoop(name, o) {
    try {
      if (!this.ctx || !this._ready) return false;
      const ctx = this.ctx;
      const userVol = clamp(numOr(o.volume, 1), 0, 2);
      const existing = this._loops[name];
      if (existing) {
        try {
          glide(existing.out.gain, Math.max(0.0002, 0.6 * userVol), ctx, 0.12);
          if (existing.panner && o.pan != null) existing.panner.pan.value = clamp(numOr(o.pan, 0), -1, 1);
        } catch (_) {}
        return true;
      }
      const t0 = ctx.currentTime + 0.02;
      const out = ctx.createGain();
      out.gain.setValueAtTime(0.0001, t0);
      out.gain.exponentialRampToValueAtTime(Math.max(0.0002, 0.6 * userVol), t0 + 0.35);
      let tail = out;
      const panner = typeof ctx.createStereoPanner === 'function' ? ctx.createStereoPanner() : null;
      if (panner) {
        panner.pan.value = clamp(numOr(o.pan, 0), -1, 1);
        out.connect(panner);
        tail = panner;
      }
      tail.connect(this._sfxBus);
      const send = ctx.createGain();
      send.gain.value = name === 'artifact_hum' ? 0.45 : 0.3;
      tail.connect(send);
      send.connect(this._sfxVerb);

      const nodes = [out, send];
      if (panner) nodes.push(panner);
      const stops = [];
      const addSource = (node) => {
        nodes.push(node);
        stops.push(() => { try { node.stop(); } catch (_) {} });
        try { node.start(t0); } catch (_) {}
        if (node.onended !== undefined) node.onended = null;
      };

      if (name === 'artifact_hum') {
        const lp = ctx.createBiquadFilter();
        lp.type = 'lowpass';
        lp.frequency.value = 1450;
        lp.Q.value = 0.5;
        lp.connect(out);
        nodes.push(lp);
        const vca = ctx.createGain();
        vca.gain.value = 0.8;
        vca.connect(lp);
        nodes.push(vca);
        const mk = (type, f, g, detune) => {
          const osc = ctx.createOscillator();
          osc.type = type;
          osc.frequency.value = f;
          if (detune) osc.detune.value = detune;
          const gg = ctx.createGain();
          gg.gain.value = g;
          osc.connect(gg);
          gg.connect(vca);
          nodes.push(osc, gg);
          addSource(osc);
        };
        mk('sine', 110, 0.085, 0);
        mk('triangle', 220, 0.03, 4);
        mk('sine', 330.5, 0.012, -6);
        mk('sine', 55, 0.05, 0);
        const lfo = ctx.createOscillator();
        lfo.frequency.value = 0.27;
        const lg = ctx.createGain();
        lg.gain.value = 0.18;
        lfo.connect(lg);
        lg.connect(vca.gain);
        nodes.push(lfo, lg);
        addSource(lfo);
        const ns = ctx.createBufferSource();
        ns.buffer = this._bufs.white;
        ns.loop = true;
        const nf = ctx.createBiquadFilter();
        nf.type = 'bandpass';
        nf.frequency.value = 3200;
        nf.Q.value = 1.2;
        const ng = ctx.createGain();
        ng.gain.value = 0.012;
        ns.connect(nf);
        nf.connect(ng);
        ng.connect(out);
        nodes.push(nf, ng);
        stops.push(() => { try { ns.stop(); } catch (_) {} });
        try { ns.start(t0, rand(0, 1)); } catch (_) {}
      } else if (name === 'helicopter') {
        const vca = ctx.createGain();
        vca.gain.value = 0.55;
        vca.connect(out);
        nodes.push(vca);
        const lfo = ctx.createOscillator();
        lfo.type = 'sine';
        lfo.frequency.value = 9.2;
        const lg = ctx.createGain();
        lg.gain.value = 0.42;
        lfo.connect(lg);
        lg.connect(vca.gain);
        nodes.push(lfo, lg);
        addSource(lfo);
        const mkNoise = (type, ftype, f, q, g) => {
          const s = ctx.createBufferSource();
          s.buffer = this._bufs[type];
          s.loop = true;
          const fl = ctx.createBiquadFilter();
          fl.type = ftype;
          fl.frequency.value = f;
          fl.Q.value = q;
          const gg = ctx.createGain();
          gg.gain.value = g;
          s.connect(fl);
          fl.connect(gg);
          gg.connect(vca);
          nodes.push(fl, gg);
          stops.push(() => { try { s.stop(); } catch (_) {} });
          try { s.start(t0, rand(0, 1)); } catch (_) {}
        };
        mkNoise('brown', 'lowpass', 170, 0.7, 0.9);
        mkNoise('white', 'bandpass', 1500, 0.8, 0.18);
        const o2 = ctx.createOscillator();
        o2.type = 'sawtooth';
        o2.frequency.value = 54;
        const of = ctx.createBiquadFilter();
        of.type = 'lowpass';
        of.frequency.value = 150;
        const og = ctx.createGain();
        og.gain.value = 0.22;
        o2.connect(of);
        of.connect(og);
        og.connect(out);
        nodes.push(of, og);
        addSource(o2);
      } else {
        try { out.disconnect(); } catch (_) {}
        return false;
      }

      this._loops[name] = { out, send, nodes, stops, panner };
      return true;
    } catch (e) {
      this._warn(e);
      return false;
    }
  }

  _stopLoop(name) {
    try {
      const L = this._loops[name];
      if (!L || !this.ctx) return;
      delete this._loops[name];
      const ctx = this.ctx;
      const now = ctx.currentTime;
      try {
        L.out.gain.cancelScheduledValues(now);
        L.out.gain.setValueAtTime(Math.max(0.0001, L.out.gain.value), now);
        L.out.gain.exponentialRampToValueAtTime(0.0001, now + 0.18);
      } catch (_) {}
      setTimeout(() => {
        for (const s of L.stops) { try { s(); } catch (_) {} }
        for (const n of L.nodes) { try { n.disconnect(); } catch (_) {} }
      }, 280);
    } catch (e) {
      this._warn(e);
    }
  }

  /* ------------------------------ Сердцебиение --------------------------- */

  _updateHeartbeat(dt) {
    try {
      if (!this.ctx || this.ctx.state !== 'running' || this.muted || this._vol.sfx <= 0.001) {
        this._hbClock = 0;
        return;
      }
      const hp = this._sm.hp;
      const sc = this._scene;
      const active = hp < 0.34 && (sc === 'explore' || sc === 'combat' || sc === 'emission');
      if (!active) { this._hbClock = 0; return; }
      const interval = 0.72 + 0.55 * clamp(hp / 0.34, 0, 1);
      this._hbClock += dt;
      if (this._hbClock >= interval) {
        this._hbClock = 0;
        const now = this.ctx.currentTime + 0.02;
        const g = 0.09 + 0.075 * (1 - hp / 0.34);
        if (this._sfxDirect) {
          tone(this._sfxDirect, now, { type: 'sine', freq: 62, freqEnd: 40, dur: 0.16, gain: g, attack: 0.012 });
          tone(this._sfxDirect, now + 0.14, { type: 'sine', freq: 54, freqEnd: 36, dur: 0.18, gain: g * 0.72, attack: 0.014 });
        }
      }
    } catch (_) {}
  }

  /* ------------------------------- Музыка -------------------------------- */

  _createScene(scene) {
    const ctx = this.ctx;
    const cfg = MUSIC_CONFIG[scene === 'menu' ? 'title' : scene] || MUSIC_CONFIG.explore;
    const now = ctx.currentTime;

    const bus = ctx.createGain();
    bus.gain.value = 0.0001;
    bus.connect(this._musicBus);

    const send = ctx.createGain();
    send.gain.value = 0.0001;
    send.connect(this._musicVerb);

    const delayIn = ctx.createGain();
    delayIn.gain.value = 1;
    const delay = ctx.createDelay(2.0);
    delay.delayTime.value = cfg.delayTime;
    const fb = ctx.createGain();
    fb.gain.value = cfg.delayFeedback;
    const damp = ctx.createBiquadFilter();
    damp.type = 'lowpass';
    damp.frequency.value = 1800;
    damp.Q.value = 0.4;
    delayIn.connect(delay);
    delay.connect(damp);
    damp.connect(fb);
    fb.connect(delay);
    damp.connect(bus);
    damp.connect(send);

    const voices = [];
    const sink = { ctx, dest: bus, sendDest: send, delayDest: delayIn, bufs: this._bufs, voices };

    const m = {
      scene, kind: scene === 'menu' ? 'title' : scene, cfg,
      bus, send, delayIn, delay, fb, damp, sink, voices,
      step: 0, nextTime: now + 0.2, t0: now + 0.2, stepDur: cfg.stepDur,
      elapsed: 0, timer: null, dead: false,
    };

    // Плавное появление сцены
    const fi = Math.max(0.2, cfg.fadeIn || 2);
    bus.gain.setValueAtTime(0.0001, now);
    bus.gain.exponentialRampToValueAtTime(1, now + fi);
    send.gain.setValueAtTime(0.0001, now);
    send.gain.exponentialRampToValueAtTime(1, now + fi);

    // Эмбиент-подложка сцены (ветер / гул)
    try { this._buildBed(m); } catch (e) { this._warn(e); }
    return m;
  }

  _fadeOutScene(m, fade) {
    if (!m || m.dead) return;
    m.dead = true;
    if (m.timer) { clearInterval(m.timer); m.timer = null; }
    const ctx = this.ctx;
    if (!ctx) return;
    const now = ctx.currentTime;
    const d = Math.max(0.15, fade || 1.5);
    for (const node of [m.bus, m.send, m.delayIn]) {
      if (!node) continue;
      try {
        const p = node.gain;
        p.cancelScheduledValues(now);
        p.setValueAtTime(Math.max(0.0001, p.value), now);
        p.exponentialRampToValueAtTime(0.0001, now + d);
      } catch (_) {}
    }
    setTimeout(() => {
      try {
        for (const stop of m.voices.slice()) { try { stop(); } catch (_) {} }
        m.voices.length = 0;
        for (const node of [m.delayIn, m.delay, m.damp, m.fb, m.send, m.bus]) {
          try { if (node) node.disconnect(); } catch (_) {}
        }
      } catch (e) { this._warn(e); }
    }, Math.ceil((d + 2.2) * 1000));
  }

  _tick(m) {
    try {
      if (!this.ctx || this._music !== m || m.dead) return;
      const now = this.ctx.currentTime;
      if (typeof document !== 'undefined' && document && document.hidden) {
        m.nextTime = now + 0.2;
        return;
      }
      if (m.nextTime < now - 0.3) m.nextTime = now + 0.05;
      const horizon = now + LOOKAHEAD;
      let guard = 0;
      while (m.nextTime < horizon && guard++ < 16) {
        const t = Math.max(m.nextTime, now + 0.01);
        m.elapsed = Math.max(0, t - m.t0);
        try {
          this._scheduleStep(m, m.step, t);
        } catch (e) {
          this._warn(e);
        }
        m.step++;
        m.nextTime = t + m.stepDur;
      }
    } catch (e) {
      this._warn(e);
    }
  }

  _scheduleStep(m, step, t) {
    const env = this._sm;
    switch (m.kind) {
      case 'title': this._titleStep(m, step, t, env); break;
      case 'explore': this._exploreStep(m, step, t, env); break;
      case 'combat': this._combatStep(m, step, t, env); break;
      case 'emission': this._emissionStep(m, step, t, env); break;
      case 'ending': this._endingStep(m, step, t, env); break;
      default: break;
    }
  }

  /** Петлевой шумовой слой сцены (ветер, гул). */
  _loopNoise(m, o = {}) {
    const sink = m.sink;
    const ctx = sink.ctx;
    const type = o.type || 'pink';
    const buf = sink.bufs && sink.bufs[type];
    if (!buf) return null;
    const t0 = ctx.currentTime + 0.03;
    const gain = o.gain != null ? o.gain : 0.05;
    const lfoDepth = clamp(o.lfoDepth != null ? o.lfoDepth : 0.5, 0, 0.95);
    const base = gain * (1 - lfoDepth * 0.5);
    const lfoAmp = gain * lfoDepth * 0.5;
    const attack = Math.max(0.1, o.attack != null ? o.attack : 2.5);

    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.loop = true;
    const filter = ctx.createBiquadFilter();
    filter.type = o.filterType || 'lowpass';
    filter.frequency.value = Math.max(20, o.freq != null ? o.freq : 500);
    filter.Q.value = o.q != null ? o.q : 0.6;
    if (o.filterLfoRate > 0 && o.filterLfoDepth > 0) {
      attachLfo(ctx, filter.frequency, o.filterLfoRate, o.filterLfoDepth, t0, t0 + 3600, sink);
    }
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, base), t0 + attack);

    let lfo = null;
    if (lfoAmp > 0.0003) {
      lfo = ctx.createOscillator();
      lfo.type = 'sine';
      lfo.frequency.value = o.lfoRate != null ? o.lfoRate : 0.07;
      const lg = ctx.createGain();
      lg.gain.value = lfoAmp;
      lfo.connect(lg);
      lg.connect(g.gain);
      try { lfo.start(t0); } catch (_) {}
      const stopLfo = () => { try { lfo.stop(); } catch (_) {} };
      trackStop(sink, stopLfo);
      lfo.onended = () => {
        untrackStop(sink, stopLfo);
        try { lfo.disconnect(); } catch (_) {}
        try { lg.disconnect(); } catch (_) {}
      };
    }

    src.connect(filter);
    filter.connect(g);
    g.connect(sink.dest);
    let sg = null;
    if (o.send > 0 && sink.sendDest) {
      sg = ctx.createGain();
      sg.gain.value = o.send;
      g.connect(sg);
      sg.connect(sink.sendDest);
    }
    const off = rand(0, Math.max(0, buf.duration - 0.1));
    try { src.start(t0, off); } catch (_) {}
    const stop = () => { try { src.stop(); } catch (_) {} };
    trackStop(sink, stop);
    src.onended = () => {
      untrackStop(sink, stop);
      try { src.disconnect(); } catch (_) {}
      try { filter.disconnect(); } catch (_) {}
      try { g.disconnect(); } catch (_) {}
      if (sg) { try { sg.disconnect(); } catch (_) {} }
    };
    return g;
  }

  /** Постоянный низкий тон (гул) для сцены. */
  _loopTone(m, o = {}) {
    const sink = m.sink;
    const ctx = sink.ctx;
    const t0 = ctx.currentTime + 0.03;
    const osc = ctx.createOscillator();
    osc.type = o.type || 'sine';
    osc.frequency.value = Math.max(10, o.freq || 40);
    if (o.detune) osc.detune.value = o.detune;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, o.gain != null ? o.gain : 0.05), t0 + (o.attack != null ? o.attack : 2.5));
    if (o.vibratoRate > 0 && o.vibratoDepth > 0) {
      attachLfo(ctx, osc.frequency, o.vibratoRate, o.vibratoDepth, t0, t0 + 3600, sink);
    }
    osc.connect(g);
    g.connect(sink.dest);
    if (o.send > 0 && sink.sendDest) {
      const sg = ctx.createGain();
      sg.gain.value = o.send;
      g.connect(sg);
      sg.connect(sink.sendDest);
    }
    try { osc.start(t0); } catch (_) {}
    const stop = () => { try { osc.stop(); } catch (_) {} };
    trackStop(sink, stop);
    osc.onended = () => { untrackStop(sink, stop); try { osc.disconnect(); } catch (_) {} try { g.disconnect(); } catch (_) {} };
    return g;
  }

  _buildBed(m) {
    switch (m.kind) {
      case 'title': {
        this._loopNoise(m, { type: 'pink', filterType: 'lowpass', freq: 480, q: 0.5, gain: 0.062, lfoRate: 0.07, lfoDepth: 0.62, attack: 3.2, send: 0.22 });
        this._loopNoise(m, { type: 'white', filterType: 'bandpass', freq: 1300, q: 0.7, gain: 0.013, lfoRate: 0.11, lfoDepth: 0.72, attack: 4.0, send: 0.35 });
        this._loopTone(m, { freq: 36.7, gain: 0.045, attack: 4.0, send: 0.15 });
        break;
      }
      case 'explore': {
        this._loopNoise(m, { type: 'pink', filterType: 'lowpass', freq: 420, q: 0.5, gain: 0.05, lfoRate: 0.08, lfoDepth: 0.68, attack: 3.0, send: 0.22 });
        this._loopNoise(m, { type: 'white', filterType: 'bandpass', freq: 1000, q: 0.6, gain: 0.011, lfoRate: 0.13, lfoDepth: 0.74, attack: 3.6, send: 0.35 });
        break;
      }
      case 'combat': {
        this._loopNoise(m, { type: 'brown', filterType: 'lowpass', freq: 150, q: 0.6, gain: 0.05, lfoRate: 0.24, lfoDepth: 0.4, attack: 1.2, send: 0.1 });
        this._loopNoise(m, { type: 'pink', filterType: 'bandpass', freq: 800, q: 0.7, gain: 0.011, lfoRate: 0.16, lfoDepth: 0.55, attack: 1.2, send: 0.2 });
        break;
      }
      case 'emission': {
        this._loopNoise(m, { type: 'brown', filterType: 'lowpass', freq: 130, q: 0.6, gain: 0.115, lfoRate: 0.35, lfoDepth: 0.5, attack: 2.0, send: 0.2 });
        this._loopNoise(m, { type: 'pink', filterType: 'bandpass', freq: 620, q: 0.55, gain: 0.034, lfoRate: 0.22, lfoDepth: 0.6, attack: 2.0, send: 0.35 });
        this._loopTone(m, { freq: 40, gain: 0.06, attack: 2.0, vibratoRate: 0.18, vibratoDepth: 0.8, send: 0.2 });
        break;
      }
      case 'ending': {
        this._loopNoise(m, { type: 'pink', filterType: 'lowpass', freq: 700, q: 0.5, gain: 0.022, lfoRate: 0.06, lfoDepth: 0.55, attack: 3.2, send: 0.25 });
        this._loopNoise(m, { type: 'white', filterType: 'bandpass', freq: 1750, q: 0.6, gain: 0.008, lfoRate: 0.09, lfoDepth: 0.7, attack: 4.0, send: 0.4 });
        break;
      }
      default: break;
    }
  }

  /* ============================ СЦЕНА: TITLE ============================= */
  /**
   * Тёмный эмбиент: низкие дроны Dm–Bb–Gm–A, пэды, ветер, редкие
   * «гитарные» ноты, индустриальные удары и колокольчики.
   * 64 шага = 32 с, шаг 0.5 с.
   */
  _titleStep(m, step, t, env) {
    const s = step % 8;
    const bar = Math.floor(step / 8);
    const cyc = step % 64;
    const sink = m.sink;

    // Дрон + пэд каждые 2 такта (4 с)
    if (s === 0 && bar % 2 === 0) {
      const droneProg = [[38, 45, 50], [34, 41, 46], [31, 38, 43], [33, 40, 45]];
      const padProg = [[50, 53, 57, 62], [46, 50, 53, 58], [43, 46, 50, 55], [45, 49, 52, 57]];
      const idx = Math.floor(bar / 2) % 4;
      const dr = droneProg[idx];
      for (let i = 0; i < dr.length; i++) {
        const midi = dr[i];
        tone(sink, t + i * 0.09, {
          type: i === 0 ? 'sawtooth' : 'triangle',
          freq: midiToFreq(midi),
          dur: 9.8, gain: i === 0 ? 0.09 : 0.048,
          attack: 2.4, release: 2.9, sustain: 0.82,
          detune: i * 4 - 4,
          filterFreq: 235 + i * 80, filterEnd: 300 + i * 70, filterQ: 1.5,
          filterLfoRate: 0.06 + i * 0.013, filterLfoDepth: 48,
          send: 0.38, delay: 0.1,
        });
      }
      tone(sink, t + 0.22, {
        type: 'sine', freq: midiToFreq(dr[0] + 12), dur: 8.8, gain: 0.022,
        attack: 2.8, release: 2.5, sustain: 0.72, filterFreq: 480,
        vibratoRate: 0.14, vibratoDepth: 1.2, send: 0.62, delay: 0.22,
      });
      const pd = padProg[idx];
      for (let i = 0; i < pd.length; i++) {
        tone(sink, t + 0.05 + i * 0.11, {
          type: i === 0 ? 'triangle' : 'sine',
          freq: midiToFreq(pd[i]),
          dur: 9.8, gain: 0.036,
          attack: 2.9, release: 3.1, sustain: 0.78,
          detune: rand(-6, 6),
          filterFreq: 880, filterEnd: 760, filterQ: 0.6,
          vibratoRate: 0.16 + i * 0.02, vibratoDepth: 1.4,
          send: 0.58, delay: 0.22,
        });
      }
    }

    // Редкая «гитара» — фразы в D-миноре
    if (cyc === 6) mGuitar(this, m, t, 62, 0.078, { dur: 2.1, send: 0.55, delay: 0.48 });
    else if (cyc === 22) {
      mGuitar(this, m, t, 65, 0.075, { dur: 2.0, send: 0.55, delay: 0.48 });
      mGuitar(this, m, t + 0.44, 69, 0.063, { dur: 2.2, send: 0.6, delay: 0.5 });
    } else if (cyc === 40) mGuitar(this, m, t, 67, 0.071, { dur: 2.2, send: 0.58, delay: 0.5 });
    else if (cyc === 58) {
      mGuitar(this, m, t, 69, 0.075, { dur: 2.0, send: 0.58, delay: 0.48 });
      mGuitar(this, m, t + 0.46, 65, 0.06, { dur: 2.3, send: 0.62, delay: 0.52 });
    }

    // Редкие колокольчики
    if (cyc === 38) mBell(m, t, 74, 0.021, { dur: 3.1 });
    else if (cyc === 62) mBell(m, t, 81, 0.017, { dur: 3.3 });

    // Индустриальные удары и низкие «бумы»
    if (cyc === 15) mClang(m, t, 0.03, 152);
    else if (cyc === 47) mClang(m, t, 0.028, 171);
    if (cyc === 30) mBoom(m, t, 0.075);
    else if (cyc === 62) mBoom(m, t, 0.055);

    // Порывы ветра
    if (cyc === 10 || cyc === 42) {
      const up = cyc === 10;
      noiseBurst(sink, t, {
        type: 'white', dur: 4.2, gain: 0.032,
        filterType: 'bandpass', filterFreq: up ? 380 : 620, filterEnd: up ? 1050 : 360, filterQ: 1.7,
        attack: 1.8, release: 1.8, sustain: 0.85,
        send: 0.5, delay: 0.22,
      });
      noiseBurst(sink, t + 0.3, {
        type: 'pink', dur: 3.8, gain: 0.02,
        filterType: 'lowpass', filterFreq: 520, filterEnd: 300,
        attack: 1.6, release: 1.6, sustain: 0.8, send: 0.4,
      });
    }
  }

  /* =========================== СЦЕНА: EXPLORE ============================ */
  /**
   * Одиночество: медленный дрон + пэды Am–F–C–G, ветер, редкие
   * гитара и колокольчики; при опасности — тревожный низкий пульс.
   * 64 шага = 35.2 с, шаг 0.55 с.
   */
  _exploreStep(m, step, t, env) {
    const s = step % 8;
    const bar = Math.floor(step / 8);
    const cyc = step % 64;
    const sink = m.sink;

    if (s === 0 && bar % 2 === 0) {
      const padProg = [[57, 60, 64, 69], [53, 57, 60, 65], [48, 52, 55, 64], [55, 59, 62, 67]];
      const roots = [33, 29, 36, 31];
      const idx = Math.floor(bar / 2) % 4;
      const pd = padProg[idx];
      // Пэд
      for (let i = 0; i < pd.length; i++) {
        tone(sink, t + i * 0.1, {
          type: i === 0 ? 'triangle' : 'sine',
          freq: midiToFreq(pd[i]),
          dur: 10.2, gain: 0.037,
          attack: 2.6, release: 3.1, sustain: 0.78,
          detune: rand(-6, 6),
          filterFreq: 930, filterEnd: 780, filterQ: 0.55,
          vibratoRate: 0.17 + i * 0.02, vibratoDepth: 1.3,
          send: 0.62, delay: 0.24,
        });
      }
      // Бас-дрон
      const root = roots[idx];
      tone(sink, t, {
        type: 'sawtooth', freq: midiToFreq(root), dur: 9.4, gain: 0.082,
        attack: 1.9, release: 2.6, sustain: 0.82,
        filterFreq: 175, filterEnd: 140, filterQ: 1.5,
        send: 0.22, delay: 0.08,
      });
      tone(sink, t + 0.05, {
        type: 'sine', freq: midiToFreq(root + 12), dur: 9.0, gain: 0.048,
        attack: 2.2, release: 2.4, sustain: 0.8, send: 0.2,
      });
      // Высокий «воздух» (квинта/терция на октаву выше)
      tone(sink, t + 0.3, {
        type: 'sine', freq: midiToFreq(pd[2] + 12), dur: 9.0, gain: 0.018,
        attack: 3.2, release: 2.9, sustain: 0.72,
        vibratoRate: 0.21, vibratoDepth: 1.6, send: 0.78, delay: 0.34,
      });
    }

    // Редкая гитара
    if (cyc === 5) mGuitar(this, m, t, 69, 0.063, { dur: 2.3, send: 0.58, delay: 0.5 });
    else if (cyc === 21) {
      mGuitar(this, m, t, 72, 0.062, { dur: 2.2, send: 0.58, delay: 0.5 });
      mGuitar(this, m, t + 0.58, 76, 0.05, { dur: 2.6, send: 0.64, delay: 0.54 });
    } else if (cyc === 37) mGuitar(this, m, t, 74, 0.06, { dur: 2.5, send: 0.6, delay: 0.52 });
    else if (cyc === 53) {
      mGuitar(this, m, t, 67, 0.058, { dur: 2.2, send: 0.58, delay: 0.5 });
      mGuitar(this, m, t + 0.62, 69, 0.052, { dur: 2.8, send: 0.64, delay: 0.55 });
    }

    // Колокольчики
    if (cyc === 14) mBell(m, t, 76, 0.016, { dur: 3.2 });
    else if (cyc === 30) mBell(m, t, 81, 0.013, { dur: 3.4 });
    else if (cyc === 46) mBell(m, t, 79, 0.014, { dur: 3.2 });
    else if (cyc === 62) mBell(m, t, 84, 0.011, { dur: 3.6 });

    // Порывы ветра
    if (cyc === 18 || cyc === 50) {
      noiseBurst(sink, t, {
        type: 'white', dur: 4.6, gain: 0.028,
        filterType: 'bandpass', filterFreq: cyc === 18 ? 460 : 700, filterEnd: cyc === 18 ? 980 : 420, filterQ: 1.6,
        attack: 2.1, release: 1.9, sustain: 0.85, send: 0.52, delay: 0.24,
      });
    }

    // Тревожный слой: близкая угроза / аномалия
    const danger = clamp(Math.max((env.threat || 0) * 0.9, (env.anomalyNear || 0) * 0.85, (env.radiation || 0) * 0.35), 0, 1);
    if (danger > 0.28) {
      if (s === 4) {
        mBoom(m, t, 0.028 + 0.055 * danger);
      }
      if (s === 0 && bar % 2 === 0) {
        // Диссонирующий кластер A + Bb (и Eb при сильной опасности)
        const cluster = danger > 0.65 ? [57, 58, 63] : [57, 58];
        for (let i = 0; i < cluster.length; i++) {
          tone(sink, t + i * 0.25, {
            type: 'sine', freq: midiToFreq(cluster[i]), dur: 8.8, gain: (i === 0 ? 0.016 : 0.01) * danger + 0.004,
            attack: 2.5, release: 2.6, sustain: 0.72,
            vibratoRate: 0.23 + i * 0.05, vibratoDepth: 2.6,
            filterFreq: 700, send: 0.68, delay: 0.28,
          });
        }
      }
    }

    // Ночью — чуть более тёмный обертон
    if ((env.night || 0) > 0.6 && s === 2 && bar % 4 === 1) {
      tone(sink, t, {
        type: 'sine', freq: midiToFreq(38), dur: 7.5, gain: 0.034 * env.night,
        attack: 2.6, release: 2.4, sustain: 0.75, send: 0.5,
      });
    }
  }

  /* =========================== СЦЕНА: COMBAT ============================= */
  /**
   * Пульс, бас, перкуссия и нарастание. 16 шагов = 1 такт (2.24 с, ~107 BPM),
   * шаг 0.14 с. Аккорды Dm–Bb–Gm–A. Интенсивность растёт от threat и времени.
   */
  _combatStep(m, step, t, env) {
    const s = step % 16;
    const bar = Math.floor(step / 16);
    const sink = m.sink;
    const build = clamp(m.elapsed / 20, 0, 1);
    const tension = clamp(Math.max(build, (env.threat || 0) * 0.95, (env.radiation || 0) * 0.3), 0, 1);
    const cycle = bar % 4;
    const roots = [38, 34, 31, 33];
    const chords = [[50, 53, 57], [46, 50, 53], [43, 46, 50], [45, 49, 52]];
    const root = roots[cycle];
    const chord = chords[cycle];

    // --- Бочка / пульс ---
    if (s === 0 || s === 8) mKick(m, t, 0.38);
    if (tension > 0.22 && s === 6) mKick(m, t, 0.24);
    if (tension > 0.45 && s === 14) mKick(m, t, 0.22);
    if (tension > 0.7 && bar % 2 === 1 && s === 11) mKick(m, t, 0.19);

    // --- Малый / рёбро ---
    if (s === 4 || s === 12) mSnare(m, t, 0.092 + 0.04 * tension);
    if (tension > 0.55 && s === 7) mSnare(m, t, 0.035);

    // --- Хэты ---
    if (tension > 0.12 && (s === 2 || s === 6 || s === 10 || s === 14)) mHat(m, t, 0.022 + 0.02 * tension);
    if (tension > 0.52 && (s === 1 || s === 3 || s === 5 || s === 9 || s === 13 || s === 15)) mHat(m, t, 0.011 + 0.008 * tension);

    // --- Бас-остинато ---
    const patEven = [0, null, 0, null, null, 0, null, 3, -2, null, 0, null, null, 1, 0, null];
    const patOdd = [0, null, 0, null, null, 0, null, 7, -2, null, 0, null, null, 3, 0, 1];
    const pat = (bar % 2 === 0) ? patEven : patOdd;
    const off = pat[s];
    if (off != null && (tension > 0.28 || s % 4 === 0)) {
      const note = root + off;
      const bg = 0.12 + 0.03 * tension;
      tone(sink, t, {
        type: 'sawtooth', freq: midiToFreq(note), dur: 0.13, gain: bg, attack: 0.004,
        filterFreq: 420, filterEnd: 170, filterQ: 2.2, filterWhen: 0.11,
        send: 0.06,
      });
      tone(sink, t, { type: 'sine', freq: midiToFreq(note - 12), dur: 0.17, gain: 0.096, attack: 0.006, send: 0.04 });
    }

    // --- Пэд-аккорд (каждый такт) ---
    if (s === 0) {
      const padNotes = [root - 12, chord[0], chord[1], chord[2]];
      for (let i = 0; i < padNotes.length; i++) {
        tone(sink, t + i * 0.02, {
          type: i === 0 ? 'sawtooth' : 'triangle',
          freq: midiToFreq(padNotes[i]),
          dur: 2.7, gain: i === 0 ? 0.043 : 0.031,
          attack: 0.45, release: 0.75, sustain: 0.82,
          detune: rand(-5, 5),
          filterFreq: 680, filterEnd: 560, filterQ: 1.2,
          send: 0.4, delay: 0.12,
        });
      }
      tone(sink, t + 0.1, {
        type: 'sine', freq: midiToFreq(chord[2] + 12), dur: 2.4, gain: 0.015,
        attack: 0.6, release: 0.7, sustain: 0.75, vibratoRate: 0.3, vibratoDepth: 1.8,
        send: 0.6, delay: 0.2,
      });
    }

    // --- Резкие «стабы» (гитарно-индустриальные) при накале ---
    if (tension > 0.45) {
      const stabs = [62, 65, 69, 63, 60, 67, 70, 62];
      let playStab = false;
      if (bar % 2 === 1 && (s === 0 || s === 6 || s === 10)) playStab = true;
      if (bar % 4 === 3 && s === 0) playStab = true;
      if (playStab) {
        const note = stabs[(bar + (s >> 1)) % stabs.length];
        mGuitar(this, m, t, note, 0.042 + 0.024 * tension, { dur: 0.9, send: 0.32, delay: 0.26 });
      }
    }

    // --- Тонкий тикер на высоком накале ---
    if (tension > 0.65 && s % 2 === 1 && s % 4 !== 3) {
      noiseBurst(sink, t, { type: 'white', dur: 0.03, gain: 0.013, filterType: 'bandpass', filterFreq: 3200, filterQ: 2.2, attack: 0.002, send: 0.15 });
    }

    // --- Сбивка в конце 8-го такта ---
    if (bar % 8 === 7 && tension > 0.25 && s >= 10) {
      if (s === 10) mTom(m, t, 0.13, 1.2);
      else if (s === 11) mTom(m, t, 0.11, 1.0);
      else if (s === 12) mSnare(m, t, 0.09);
      else if (s === 13) mTom(m, t, 0.14, 0.85);
      else if (s === 14) mSnare(m, t, 0.11);
      else if (s === 15) {
        mTom(m, t, 0.17, 0.74);
        mKick(m, t, 0.24);
      }
    }
  }

  /* ========================== СЦЕНА: EMISSION ============================ */
  /**
   * Сирена, нарастающий шум, тревога. 16 шагов = 4 с, шаг 0.25 с.
   * Уровень зависит от emissionPhase (warning 0.65 / active 1 / after 0.35).
   */
  _emissionStep(m, step, t, env) {
    const s = step % 16;
    const bar = Math.floor(step / 16);
    const sink = m.sink;
    const em = clamp(env.emission || 0, 0, 1);
    const lvl = 0.35 + 0.65 * em;

    // Сирена: подъём (0..2 с) и спад (2..4 с), с перекрытием
    const siren = (tt, up) => {
      const f0 = up ? 322 : 476;
      const f1 = up ? 476 : 322;
      const g = 0.062 + 0.038 * lvl;
      tone(sink, tt, {
        type: 'sawtooth', freq: f0, freqEnd: f1, dur: 2.0, gain: g,
        attack: 0.14, release: 0.3, sustain: 0.9,
        filterFreq: 1100, filterEnd: 1600, filterQ: 1.4,
        vibratoRate: 5.4, vibratoDepth: 6,
        send: 0.6, delay: 0.28,
      });
      tone(sink, tt, {
        type: 'sine', freq: f0 * 2, freqEnd: f1 * 2, dur: 2.0, gain: g * 0.32,
        attack: 0.16, release: 0.3, sustain: 0.9, send: 0.66, delay: 0.28,
      });
      tone(sink, tt, {
        type: 'square', freq: f0 * 0.5, freqEnd: f1 * 0.5, dur: 2.0, gain: g * 0.26,
        attack: 0.15, release: 0.3, sustain: 0.88, filterFreq: 620, filterQ: 1.1,
        send: 0.5, delay: 0.24,
      });
      if (lvl > 0.62) {
        tone(sink, tt, {
          type: 'sawtooth', freq: f0 * 1.5, freqEnd: f1 * 1.5, dur: 2.0, gain: g * 0.28,
          attack: 0.16, release: 0.3, sustain: 0.88, filterFreq: 1400, filterQ: 1.3,
          send: 0.62, delay: 0.28,
        });
      }
    };
    if (s === 0) siren(t, true);
    if (s === 8) siren(t, false);

    // Тревожные бипы
    if (lvl > 0.32 && (s === 0 || s === 4 || s === 8 || s === 12)) {
      tone(sink, t, {
        type: 'square', freq: 930, freqEnd: 720, dur: 0.11, gain: 0.024 * lvl,
        attack: 0.005, release: 0.03, filterFreq: 2000, send: 0.28,
      });
    }
    if (lvl > 0.72 && (s === 2 || s === 6 || s === 10 || s === 14)) {
      tone(sink, t, {
        type: 'square', freq: 760, freqEnd: 580, dur: 0.09, gain: 0.014 * lvl,
        attack: 0.005, release: 0.03, filterFreq: 1700, send: 0.25,
      });
    }

    // Тикающие метки времени
    if (s === 2 || s === 6 || s === 10 || s === 14) {
      noiseBurst(sink, t, { type: 'white', dur: 0.035, gain: 0.028, filterType: 'bandpass', filterFreq: 1900, filterQ: 1.2, attack: 0.001, send: 0.22 });
      tone(sink, t, { type: 'triangle', freq: 1500, freqEnd: 1200, dur: 0.03, gain: 0.013, attack: 0.002, send: 0.2 });
    }

    // Импульс тревоги (низкий пульс)
    if (s === 0 || s === 8) mKick(m, t, 0.13 + 0.12 * lvl);

    // Диссонирующий кластер (D + G# + C#), высокие «стеклянные» ноты при пике
    if (s === 0) {
      const cluster = [50, 56, 61];
      for (let i = 0; i < cluster.length; i++) {
        tone(sink, t + i * 0.12, {
          type: i === 0 ? 'sawtooth' : 'triangle',
          freq: midiToFreq(cluster[i]),
          dur: 4.6, gain: i === 0 ? 0.026 : 0.021,
          attack: 1.1, release: 1.5, sustain: 0.85,
          detune: rand(-7, 7),
          filterFreq: 820, filterEnd: 960, filterQ: 1.1,
          vibratoRate: 0.26, vibratoDepth: 2.8,
          send: 0.56, delay: 0.2,
        });
      }
      if (lvl > 0.66) {
        for (const midi of [74, 75]) {
          tone(sink, t + rand(0, 0.3), {
            type: 'sine', freq: midiToFreq(midi), dur: 3.6, gain: 0.011,
            attack: 1.4, release: 1.2, sustain: 0.7, vibratoRate: 0.4, vibratoDepth: 4,
            send: 0.78, delay: 0.3,
          });
        }
      }
    }

    // Нарастающий шум (двухтактный цикл)
    if (s === 0 && bar % 2 === 0) {
      noiseBurst(sink, t, {
        type: 'white', dur: 7.8, gain: 0.045 + 0.045 * lvl,
        filterType: 'lowpass', filterFreq: 220, filterEnd: 3600, filterQ: 1.3,
        attack: 5.4, release: 2.0, sustain: 0.86,
        send: 0.46, delay: 0.22,
      });
    } else if (s === 0 && bar % 2 === 1) {
      noiseBurst(sink, t, {
        type: 'white', dur: 7.8, gain: 0.026 + 0.026 * lvl,
        filterType: 'bandpass', filterFreq: 520, filterEnd: 2400, filterQ: 2.0,
        attack: 5.6, release: 2.0, sustain: 0.85,
        send: 0.5, delay: 0.22,
      });
    }

    // Металлические удары и низкие «бумы»
    if (bar % 4 === 2 && s === 4) mClang(m, t, 0.028, 162);
    if (s === 0 && bar % 4 === 0) mBoom(m, t, 0.07 + 0.06 * lvl);
  }

  /* =========================== СЦЕНА: ENDING ============================= */
  /**
   * Меланхолия и катарсис: тёплые пэды Am–F–C–G, фортепианная фраза,
   * струнные, редкие колокольчики; к 40–60 с раскрывается.
   * 8 шагов = 4.8 с, шаг 0.6 с.
   */
  _endingStep(m, step, t, env) {
    const s = step % 8;
    const bar = Math.floor(step / 8);
    const sink = m.sink;
    const cycle = bar % 4;
    const padProg = [[57, 60, 64, 67], [53, 57, 60, 64], [48, 52, 55, 62], [55, 59, 62, 67]];
    const roots = [33, 29, 36, 31];
    const pianoProg = [[76, 72, 69, 72], [72, 69, 65, 69], [76, 74, 72, 67], [74, 71, 67, 74]];
    const late = clamp((m.elapsed - 16) / 36, 0, 1);

    if (s === 0) {
      const pd = padProg[cycle];
      const root = roots[cycle];
      for (let i = 0; i < pd.length; i++) {
        tone(sink, t + i * 0.06, {
          type: i === 0 ? 'triangle' : 'sine',
          freq: midiToFreq(pd[i]),
          dur: 6.6, gain: 0.038,
          attack: 1.8, release: 2.3, sustain: 0.78,
          detune: rand(-5, 5),
          filterFreq: 1120, filterEnd: 880, filterQ: 0.55,
          vibratoRate: 0.16 + i * 0.02, vibratoDepth: 1.4,
          send: 0.62, delay: 0.24,
        });
      }
      if (late > 0.45) {
        tone(sink, t + 0.15, {
          type: 'sine', freq: midiToFreq(pd[3] + 12), dur: 6.0, gain: 0.017 * late,
          attack: 2.0, release: 2.2, sustain: 0.74, vibratoRate: 0.2, vibratoDepth: 1.6,
          send: 0.72, delay: 0.3,
        });
      }
      // Бас
      tone(sink, t, {
        type: 'sine', freq: midiToFreq(root), dur: 5.8, gain: 0.102,
        attack: 1.2, release: 2.0, sustain: 0.82, send: 0.16,
      });
      tone(sink, t + 0.04, {
        type: 'triangle', freq: midiToFreq(root + 12), dur: 5.4, gain: 0.043,
        attack: 1.4, release: 1.9, sustain: 0.8, filterFreq: 240, send: 0.22,
      });
      // Высокий «свет»
      tone(sink, t + 0.25, {
        type: 'sine', freq: midiToFreq(root + 24), dur: 5.4, gain: 0.017,
        attack: 2.0, release: 2.0, sustain: 0.72, vibratoRate: 0.22, vibratoDepth: 1.8,
        send: 0.78, delay: 0.34,
      });
    }

    // Струнные — каждые 2 такта, выше пэдов
    if (s === 0 && bar % 2 === 0) {
      const pd = padProg[cycle];
      for (let i = 1; i < 4; i++) {
        tone(sink, t + 0.12 + i * 0.08, {
          type: 'sawtooth', freq: midiToFreq(pd[i] + 12), dur: 9.2,
          gain: 0.016 + 0.011 * late, attack: 2.3, release: 2.8, sustain: 0.78,
          filterFreq: 1750, filterEnd: 1500, filterQ: 0.7,
          vibratoRate: 4.4 + i * 0.2, vibratoDepth: 3.0,
          send: 0.76, delay: 0.34,
        });
      }
    }

    // Фортепианная фраза
    const melody = pianoProg[cycle];
    let note = null;
    if (s === 0) note = melody[0];
    else if (s === 2) note = melody[1];
    else if (s === 4) note = melody[2];
    else if (s === 6 && bar % 2 === 0) note = melody[3];
    if (note != null) {
      const gain = 0.062 + 0.017 * late + rand(-0.006, 0.006);
      mPiano(m, t, note, gain, { dur: 2.3 });
      if (late > 0.55 && (s === 0 || s === 4)) {
        mPiano(m, t + 0.02, note + 12, gain * 0.3, { dur: 2.0 });
      }
    }

    // Колокольчик
    if (s === 3 && bar % 4 === 2) {
      mBell(m, t, cycle === 0 ? 81 : 84, 0.018 + 0.007 * late, { dur: 3.6 });
    }

    // Мягкий «вдох»-свелл и шиммер
    if (s === 0 && bar % 4 === 0) {
      mBoom(m, t, 0.026 + 0.03 * late);
      noiseBurst(sink, t, {
        type: 'white', dur: 4.6, gain: 0.009 + 0.007 * late,
        filterType: 'highpass', filterFreq: 4200, attack: 2.1, release: 2.2, sustain: 0.8,
        send: 0.65, delay: 0.3,
      });
    }
  }

  /* ------------------------------ Ошибки --------------------------------- */

  _warn(err, soft) {
    try {
      if (!soft) {
        this._errCount++;
        this.lastError = err;
      }
      const msg = err && err.message ? err.message : String(err);
      if (!this._errSeen.has(msg)) {
        this._errSeen.add(msg);
        try { console.warn('[audio] ' + msg); } catch (_) {}
      }
    } catch (_) {}
  }

  /** Ожидаемое предупреждение (неизвестное имя и т.п.) — не считается ошибкой движка. */
  _warnOnce(key, err) {
    try {
      if (!this._errSeen.has(key)) {
        this._errSeen.add(key);
        this._warn(err, true);
      }
    } catch (_) {}
  }
}

export default AudioEngine;
