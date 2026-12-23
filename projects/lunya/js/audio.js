/* Луня — звёздный прыжок.
 * Весь звук синтезируется на лету через WebAudio: ничего скачивать не нужно.
 * Космический эмбиент + короткие сочные эффекты.
 */
(function (global) {
  'use strict';

  const midi = (n) => 440 * Math.pow(2, (n - 69) / 12);
  const BPM = 88;
  const STEP = 60 / BPM / 2; // восьмая нота
  const BAR_STEPS = 8;

  /* Аккорды в ре мажоре: D — Bm — G — A */
  const CHORDS = [
    { bass: 38, pad: [50, 57, 62, 66, 69], arp: [62, 66, 69, 74, 78, 81, 86] },
    { bass: 35, pad: [47, 54, 59, 62, 66], arp: [59, 62, 66, 71, 74, 78, 83] },
    { bass: 31, pad: [43, 50, 55, 59, 62], arp: [55, 59, 62, 67, 71, 74, 79] },
    { bass: 33, pad: [45, 52, 57, 61, 64], arp: [57, 61, 64, 69, 73, 76, 81] }
  ];
  const ARP_PATTERNS = [
    [0, 1, 2, 3, 2, 1, 4, 2],
    [0, 2, 1, 3, 4, 2, 3, 1],
    [0, 1, 2, 4, 3, 2, 4, 1],
    [0, 2, 3, 1, 4, 3, 2, 0]
  ];
  const SCALE_UP = [0, 2, 4, 7, 9, 12, 14, 16, 19, 21, 24];

  class Sound {
    constructor() {
      this.ctx = null;
      this.enabled = true;
      this.musicOn = false;
      this.paused = false;
      this.timer = null;
      this.nextTime = 0;
      this.step = 0;
      this._tick = this._tick.bind(this);
    }

    unlock() {
      try {
        if (this.ctx) {
          if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
          this._sync();
          return;
        }
        const AC = global.AudioContext || global.webkitAudioContext;
        if (!AC) return;
        const ctx = new AC();
        this.ctx = ctx;
        this.master = ctx.createGain();
        this.master.gain.value = this.enabled ? 0.9 : 0;
        this.master.connect(ctx.destination);

        this.musicBus = ctx.createGain();
        this.musicBus.gain.value = this.paused ? 0.10 : 0.34;
        this.musicBus.connect(this.master);

        this.sfxBus = ctx.createGain();
        this.sfxBus.gain.value = 0.9;
        this.sfxBus.connect(this.master);

        this.delay = ctx.createDelay(1.0);
        this.delay.delayTime.value = 0.33;
        this.feedback = ctx.createGain();
        this.feedback.gain.value = 0.28;
        this.delay.connect(this.feedback);
        this.feedback.connect(this.delay);
        this.delayOut = ctx.createGain();
        this.delayOut.gain.value = 0.45;
        this.delay.connect(this.delayOut);
        this.delayOut.connect(this.musicBus);

        const len = Math.floor(ctx.sampleRate * 0.8);
        const buf = ctx.createBuffer(1, len, ctx.sampleRate);
        const data = buf.getChannelData(0);
        for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
        this.noiseBuf = buf;
        this._sync();
      } catch (e) {
        this.ctx = null;
      }
    }

    setEnabled(on) {
      this.enabled = !!on;
      if (this.ctx && this.master) {
        const t = this.ctx.currentTime;
        this.master.gain.cancelScheduledValues(t);
        this.master.gain.setTargetAtTime(this.enabled ? 0.9 : 0, t, 0.03);
      }
      this._sync();
    }

    setMusicOn(on) {
      this.musicOn = !!on;
      this._sync();
    }

    setPaused(p) {
      this.paused = !!p;
      if (this.ctx && this.musicBus) {
        const t = this.ctx.currentTime;
        this.musicBus.gain.cancelScheduledValues(t);
        this.musicBus.gain.setTargetAtTime(this.paused ? 0.10 : 0.34, t, 0.08);
      }
      this._sync();
    }

    _sync() {
      const on = !!(this.ctx && this.enabled && this.musicOn && !this.paused && this.ctx.state !== 'closed');
      if (on) {
        if (!this.timer) {
          this.nextTime = this.ctx.currentTime + 0.08;
          this.timer = setInterval(this._tick, 60);
        }
      } else if (this.timer) {
        clearInterval(this.timer);
        this.timer = null;
      }
    }

    _tick() {
      if (!this.ctx) return;
      try {
        const now = this.ctx.currentTime;
        if (this.nextTime < now - 0.5) this.nextTime = now + 0.08;
        while (this.nextTime < now + 0.24) {
          this._scheduleStep(this.step, this.nextTime);
          this.nextTime += STEP;
          this.step++;
        }
      } catch (e) { /* звук не должен ломать игру */ }
    }

    /* ------------------------- примитивы ------------------------- */
    _osc(type, freq, t, dur, peak, dest, opt) {
      const ctx = this.ctx;
      if (!ctx) return;
      opt = opt || {};
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.type = type;
      o.frequency.setValueAtTime(freq, t);
      if (opt.to) o.frequency.exponentialRampToValueAtTime(Math.max(20, opt.to), t + dur * (opt.glide || 1));
      const att = Math.min(opt.attack || 0.008, dur * 0.5);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak), t + att);
      if (opt.hold) g.gain.setValueAtTime(Math.max(0.0002, peak), t + Math.min(dur * 0.7, att + opt.hold));
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      let node = g;
      if (opt.filter) {
        const f = ctx.createBiquadFilter();
        f.type = opt.filter;
        f.frequency.setValueAtTime(opt.filterFreq || 1200, t);
        f.Q.value = opt.q || 0.7;
        g.connect(f);
        node = f;
      }
      o.connect(g);
      node.connect(dest);
      if (opt.send) {
        const s = ctx.createGain();
        s.gain.value = opt.send;
        node.connect(s);
        s.connect(this.delay || dest);
      }
      o.start(t);
      o.stop(t + dur + 0.04);
      o.onended = () => {
        try { o.disconnect(); g.disconnect(); if (node !== g) node.disconnect(); } catch (e) { /* ignore */ }
      };
    }

    _noise(t, dur, peak, filterType, freq, dest, opt) {
      const ctx = this.ctx;
      if (!ctx || !this.noiseBuf) return;
      opt = opt || {};
      const src = ctx.createBufferSource();
      src.buffer = this.noiseBuf;
      const f = ctx.createBiquadFilter();
      f.type = filterType || 'highpass';
      f.frequency.setValueAtTime(freq || 1000, t);
      if (opt.to) f.frequency.exponentialRampToValueAtTime(Math.max(40, opt.to), t + dur);
      f.Q.value = opt.q || 0.6;
      const g = ctx.createGain();
      const att = Math.min(opt.attack || 0.005, dur * 0.4);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak), t + att);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      src.connect(f);
      f.connect(g);
      g.connect(dest);
      src.start(t, Math.random() * 0.3);
      src.stop(t + dur + 0.03);
      src.onended = () => {
        try { src.disconnect(); f.disconnect(); g.disconnect(); } catch (e) { /* ignore */ }
      };
    }

    /* --------------------------- музыка -------------------------- */
    _scheduleStep(step, t) {
      if (!this.ctx) return;
      const bar = Math.floor(step / BAR_STEPS);
      const beat = step % BAR_STEPS;
      const chord = CHORDS[bar % CHORDS.length];
      const barDur = STEP * BAR_STEPS;

      if (beat === 0) {
        /* мягкая подушка */
        for (let i = 0; i < chord.pad.length; i++) {
          const f = midi(chord.pad[i]);
          const det = 1 + (i % 2 ? 0.003 : -0.003);
          this._osc('triangle', f, t, barDur * 1.35, 0.052, this.musicBus, {
            attack: 0.9, hold: 0.2, filter: 'lowpass', filterFreq: 620 + i * 40, q: 0.3
          });
          this._osc('sine', f * det, t + 0.05, barDur * 1.25, 0.035, this.musicBus, { attack: 1.2, hold: 0.2 });
        }
        /* бас */
        this._osc('sine', midi(chord.bass), t, barDur * 0.95, 0.17, this.musicBus, { attack: 0.04, hold: 0.25 });
        this._osc('triangle', midi(chord.bass + 12), t, barDur * 0.7, 0.04, this.musicBus, { attack: 0.08, hold: 0.1, filter: 'lowpass', filterFreq: 420 });
      }

      /* арпеджио */
      const pat = ARP_PATTERNS[bar % ARP_PATTERNS.length];
      if (beat !== 0 || bar % 2 === 0) {
        const idx = pat[beat];
        if (idx !== undefined && Math.random() < 0.86) {
          const note = chord.arp[idx % chord.arp.length];
          const f = midi(note + 12);
          this._osc('triangle', f, t, 0.55, 0.085, this.musicBus, {
            attack: 0.012, send: 0.45, filter: 'lowpass', filterFreq: 2600, q: 0.4
          });
          if (beat % 4 === 2) {
            this._osc('sine', f * 2, t + 0.02, 0.35, 0.028, this.musicBus, { attack: 0.01, send: 0.55 });
          }
        }
      }

      /* лёгкая ритм-секция */
      if (beat === 0 || beat === 4) {
        this._osc('sine', 110, t, 0.2, 0.26, this.musicBus, { to: 44, glide: 0.8, attack: 0.005 });
        this._noise(t, 0.05, 0.05, 'highpass', 2500, this.musicBus, {});
      }
      if (beat % 2 === 1) {
        this._noise(t, 0.035, 0.026, 'highpass', 7000, this.musicBus, {});
      }
      if (beat === 4 && bar % 2 === 1) {
        this._noise(t, 0.16, 0.045, 'bandpass', 1800, this.musicBus, { q: 1.2 });
      }
      if (beat === 6 && bar % 4 === 3) {
        this._osc('sine', midi(chord.arp[5] + 24), t, 0.9, 0.04, this.musicBus, { attack: 0.02, send: 0.7 });
      }
    }

    /* ---------------------------- SFX ---------------------------- */
    _sfx() {
      if (!this.ctx || !this.enabled) return null;
      if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
      return this.ctx.currentTime + 0.004;
    }

    jump() {
      const t = this._sfx(); if (t === null) return;
      this._osc('triangle', 300, t, 0.17, 0.16, this.sfxBus, { to: 560, attack: 0.008 });
      this._osc('sine', 600, t + 0.02, 0.12, 0.05, this.sfxBus, { to: 900 });
    }

    doubleJump() {
      const t = this._sfx(); if (t === null) return;
      this._osc('triangle', 520, t, 0.20, 0.15, this.sfxBus, { to: 980, attack: 0.008 });
      this._osc('sine', 1320, t + 0.04, 0.25, 0.06, this.sfxBus, { to: 1760, send: 0.3 });
    }

    land() {
      const t = this._sfx(); if (t === null) return;
      this._osc('sine', 130, t, 0.10, 0.16, this.sfxBus, { to: 62, attack: 0.005 });
      this._noise(t, 0.05, 0.05, 'lowpass', 700, this.sfxBus, {});
    }

    respawn() {
      const t = this._sfx(); if (t === null) return;
      [69, 74, 78].forEach((n, i) => {
        this._osc('sine', midi(n), t + i * 0.075, 0.34, 0.09, this.sfxBus, { attack: 0.01, send: 0.3 });
        this._osc('triangle', midi(n - 12), t + i * 0.075, 0.25, 0.05, this.sfxBus, { attack: 0.01 });
      });
      this._osc('sine', midi(50), t, 0.5, 0.07, this.sfxBus, { attack: 0.03 });
    }

    collect(chain) {
      const t = this._sfx(); if (t === null) return;
      const idx = Math.max(0, Math.min(SCALE_UP.length - 1, chain + 1));
      const f = 587.33 * Math.pow(2, SCALE_UP[idx] / 12);
      const f2 = 587.33 * Math.pow(2, SCALE_UP[Math.max(0, Math.min(SCALE_UP.length - 1, chain))] / 12);
      this._osc('sine', f, t, 0.26, 0.12, this.sfxBus, { attack: 0.006, send: 0.2 });
      this._osc('sine', f * 2, t + 0.02, 0.22, 0.045, this.sfxBus, { attack: 0.005 });
      this._osc('triangle', f2 * 0.5, t, 0.14, 0.035, this.sfxBus, {});
    }

    comboUp() {
      const t = this._sfx(); if (t === null) return;
      const notes = [69, 74, 78, 81];
      notes.forEach((n, i) => {
        this._osc('triangle', midi(n + 12), t + i * 0.055, 0.32, 0.11, this.sfxBus, { attack: 0.006, send: 0.35 });
        this._osc('sine', midi(n + 24), t + i * 0.055 + 0.015, 0.25, 0.035, this.sfxBus, {});
      });
    }

    stomp() {
      const t = this._sfx(); if (t === null) return;
      this._osc('triangle', 170, t, 0.22, 0.18, this.sfxBus, { to: 520, attack: 0.006 });
      this._noise(t, 0.12, 0.08, 'bandpass', 900, this.sfxBus, {});
      this._osc('sine', 880, t + 0.06, 0.2, 0.05, this.sfxBus, {});
    }

    hurt() {
      const t = this._sfx(); if (t === null) return;
      this._osc('sawtooth', 220, t, 0.32, 0.17, this.sfxBus, { to: 65, filter: 'lowpass', filterFreq: 800, q: 1.0 });
      this._noise(t, 0.22, 0.14, 'lowpass', 1200, this.sfxBus, { to: 180 });
    }

    fall() {
      const t = this._sfx(); if (t === null) return;
      this._osc('triangle', 620, t, 0.5, 0.12, this.sfxBus, { to: 120, glide: 0.9 });
      this._noise(t, 0.3, 0.04, 'bandpass', 500, this.sfxBus, { to: 160 });
    }

    shieldPickup() {
      const t = this._sfx(); if (t === null) return;
      [74, 78, 81, 86].forEach((n, i) => {
        this._osc('sine', midi(n), t + i * 0.055, 0.35, 0.11, this.sfxBus, { attack: 0.006, send: 0.3 });
      });
    }

    heartPickup() {
      const t = this._sfx(); if (t === null) return;
      [69, 74, 78, 81].forEach((n, i) => {
        this._osc('triangle', midi(n), t + i * 0.085, 0.42, 0.10, this.sfxBus, { attack: 0.01 });
        this._osc('sine', midi(n + 12), t + i * 0.085, 0.3, 0.03, this.sfxBus, {});
      });
    }

    shieldBreak() {
      const t = this._sfx(); if (t === null) return;
      this._noise(t, 0.3, 0.15, 'bandpass', 2600, this.sfxBus, { to: 400, q: 1.5 });
      this._osc('triangle', 880, t, 0.3, 0.11, this.sfxBus, { to: 180 });
    }

    die() {
      const t = this._sfx(); if (t === null) return;
      this._osc('sawtooth', 420, t, 0.8, 0.15, this.sfxBus, { to: 55, filter: 'lowpass', filterFreq: 900 });
      this._osc('sine', 180, t + 0.1, 0.6, 0.1, this.sfxBus, { to: 45 });
      this._noise(t, 0.45, 0.10, 'lowpass', 1400, this.sfxBus, { to: 160 });
    }

    ui() {
      const t = this._sfx(); if (t === null) return;
      this._osc('sine', 660, t, 0.08, 0.09, this.sfxBus, { to: 880, attack: 0.004 });
    }

    buy() {
      const t = this._sfx(); if (t === null) return;
      [78, 81, 86, 90].forEach((n, i) => {
        this._osc('triangle', midi(n), t + i * 0.07, 0.35, 0.10, this.sfxBus, { attack: 0.008, send: 0.3 });
      });
      this._osc('sine', midi(62), t, 0.4, 0.12, this.sfxBus, {});
    }

    deny() {
      const t = this._sfx(); if (t === null) return;
      this._osc('triangle', 220, t, 0.14, 0.10, this.sfxBus, { to: 170 });
      this._osc('triangle', 180, t + 0.11, 0.16, 0.08, this.sfxBus, { to: 140 });
    }

    start() {
      const t = this._sfx(); if (t === null) return;
      [62, 66, 69, 74, 78].forEach((n, i) => {
        this._osc('triangle', midi(n), t + i * 0.065, 0.38, 0.12, this.sfxBus, { attack: 0.008, send: 0.25 });
        this._osc('sine', midi(n + 12), t + i * 0.065, 0.28, 0.04, this.sfxBus, {});
      });
      this._noise(t, 0.35, 0.06, 'bandpass', 500, this.sfxBus, { to: 3500, attack: 0.12, q: 0.8 });
    }

    record() {
      const t = this._sfx(); if (t === null) return;
      [74, 78, 81, 86, 81, 86, 90].forEach((n, i) => {
        this._osc('triangle', midi(n), t + i * 0.11, 0.5, 0.11, this.sfxBus, { attack: 0.008, send: 0.35 });
        this._osc('sine', midi(n + 12), t + i * 0.11 + 0.01, 0.35, 0.035, this.sfxBus, {});
      });
    }

    powerPickup() {
      const t = this._sfx(); if (t === null) return;
      [62, 66, 69, 74, 78, 81, 86, 90].forEach((n, i) => {
        this._osc('triangle', midi(n), t + i * 0.045, 0.42, 0.11, this.sfxBus, { attack: 0.006, send: 0.32 });
        this._osc('sine', midi(n + 12), t + i * 0.045 + 0.01, 0.3, 0.04, this.sfxBus, {});
      });
      this._noise(t, 0.5, 0.07, 'bandpass', 700, this.sfxBus, { to: 5000, attack: 0.16, q: 0.7 });
      this._osc('sine', midi(50), t, 0.7, 0.13, this.sfxBus, { attack: 0.02 });
    }

    powerEnd() {
      const t = this._sfx(); if (t === null) return;
      [86, 81, 78].forEach((n, i) => {
        this._osc('sine', midi(n), t + i * 0.07, 0.25, 0.05, this.sfxBus, {});
      });
    }

    complete() {
      const t = this._sfx(); if (t === null) return;
      const melody = [74, 78, 81, 86, 90, 86, 90, 93, 98];
      melody.forEach((n, i) => {
        this._osc('triangle', midi(n), t + i * 0.09, 0.55, 0.12, this.sfxBus, { attack: 0.008, send: 0.4 });
        this._osc('sine', midi(n + 12), t + i * 0.09 + 0.01, 0.4, 0.04, this.sfxBus, {});
      });
      [50, 57, 62, 66, 69].forEach((n) => {
        this._osc('triangle', midi(n), t + 0.18, 1.5, 0.055, this.sfxBus, { attack: 0.12, send: 0.3 });
      });
      this._noise(t + 0.05, 0.75, 0.06, 'bandpass', 1800, this.sfxBus, { to: 6500, attack: 0.2, q: 0.7 });
    }

    zone() {
      const t = this._sfx(); if (t === null) return;
      [62, 69, 74, 78].forEach((n, i) => {
        this._osc('sine', midi(n), t + i * 0.08, 1.1, 0.07, this.sfxBus, { attack: 0.02, send: 0.5 });
      });
      this._osc('sine', midi(86), t + 0.32, 0.9, 0.05, this.sfxBus, { attack: 0.02, send: 0.6 });
    }
  }

  global.LunyaAudio = Sound;
})(window);
