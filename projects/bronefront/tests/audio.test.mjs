/*
 * БРОНЕФРОНТ — smoke-тест аудио-движка (Node, без настоящего Web Audio).
 *
 * Что проверяем:
 *   1. Модуль импортируется, экспортирует AudioEngine, синтаксис валиден.
 *   2. Без AudioContext все методы — безопасный no-op (никаких исключений).
 *   3. В исходнике нет сети, файлов, console.* и внешних зависимостей.
 *   4. handleEvent покрывает все события core из CONTRACT.md §4.5, play — все UI-звуки.
 *   5. С фейковым AudioContext: init/dispose, все ветки SFX и музыки исполняются без ошибок,
 *      параметры конечны, exponentialRamp не получает 0, таймеры очищаются в dispose().
 *
 * Запуск из projects/bronefront:  node tests/audio.test.mjs
 * (в окружении без node в PATH — полным путём к node.exe)
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const AUDIO_PATH = path.resolve(HERE, '..', 'js', 'audio.js');
const source = fs.readFileSync(AUDIO_PATH, 'utf8');

let passed = 0;
function ok(name) {
  passed++;
  console.log('  ok  ' + name);
}

/* ----------------------------- Фейковый Web Audio ----------------------------- */

class FakeParam {
  constructor(value = 0) {
    this.value = value;
    this.calls = [];
  }
  _finite(value, label) {
    if (typeof value !== 'number' || !Number.isFinite(value)) throw new RangeError(label + ': non-finite value ' + value);
  }
  setValueAtTime(value, time) {
    this._finite(value, 'setValueAtTime');
    this._finite(time, 'setValueAtTime time');
    this.value = value;
    this.calls.push(['set', value, time]);
    return this;
  }
  linearRampToValueAtTime(value, time) {
    this._finite(value, 'linearRampToValueAtTime');
    this._finite(time, 'linearRampToValueAtTime time');
    this.value = value;
    this.calls.push(['lin', value, time]);
    return this;
  }
  exponentialRampToValueAtTime(value, time) {
    this._finite(value, 'exponentialRampToValueAtTime');
    this._finite(time, 'exponentialRampToValueAtTime time');
    if (!(value > 0)) throw new RangeError('exponentialRampToValueAtTime target must be > 0, got ' + value);
    this.value = value;
    this.calls.push(['exp', value, time]);
    return this;
  }
  setTargetAtTime(value, time, constant) {
    this._finite(value, 'setTargetAtTime');
    this._finite(time, 'setTargetAtTime time');
    if (!(constant > 0)) throw new RangeError('setTargetAtTime timeConstant must be > 0');
    this.value = value;
    this.calls.push(['target', value, time, constant]);
    return this;
  }
  cancelScheduledValues(time) {
    this._finite(time, 'cancelScheduledValues time');
    this.calls.push(['cancel', time]);
    return this;
  }
}

class FakeNode {
  constructor(ctx, kind) {
    this.ctx = ctx;
    this.kind = kind;
    this.outputs = [];
    this.started = false;
    this.stopped = false;
    this.ended = false;
    this.onended = null;
  }
  connect(dest) {
    if (!dest) throw new TypeError(this.kind + '.connect: destination is required');
    this.outputs.push(dest);
    return dest;
  }
  disconnect() {
    this.outputs.length = 0;
  }
}

class FakeSource extends FakeNode {
  start(when = 0, offset = 0) {
    if (this.started) throw new Error(this.kind + ': source started twice');
    if (!(Number.isFinite(when) && when >= 0)) throw new RangeError(this.kind + ': bad start time ' + when);
    if (!(Number.isFinite(offset) && offset >= 0)) throw new RangeError(this.kind + ': bad start offset ' + offset);
    this.started = true;
    this.startAt = when;
  }
  stop(when = 0) {
    if (!this.started) throw new Error(this.kind + ': stop before start');
    if (!Number.isFinite(when)) throw new RangeError(this.kind + ': bad stop time ' + when);
    this.stopped = true;
    this.stopAt = when;
  }
}

class FakeAudioContext {
  constructor() {
    this.sampleRate = 48000;
    this.currentTime = 0;
    this.state = 'running';
    this.destination = new FakeNode(this, 'destination');
    this.nodes = [];
    this.closed = false;
    this.resumeCalls = 0;
  }
  _add(node) {
    this.nodes.push(node);
    return node;
  }
  createGain() {
    const node = new FakeNode(this, 'gain');
    node.gain = new FakeParam(1);
    return this._add(node);
  }
  createDynamicsCompressor() {
    const node = new FakeNode(this, 'compressor');
    node.threshold = new FakeParam(-24);
    node.knee = new FakeParam(30);
    node.ratio = new FakeParam(12);
    node.attack = new FakeParam(0.003);
    node.release = new FakeParam(0.25);
    return this._add(node);
  }
  createDelay() {
    const node = new FakeNode(this, 'delay');
    node.delayTime = new FakeParam(0);
    return this._add(node);
  }
  createBiquadFilter() {
    const node = new FakeNode(this, 'biquad');
    node.type = 'lowpass';
    node.frequency = new FakeParam(350);
    node.Q = new FakeParam(1);
    node.gain = new FakeParam(0);
    node.detune = new FakeParam(0);
    return this._add(node);
  }
  createStereoPanner() {
    const node = new FakeNode(this, 'panner');
    node.pan = new FakeParam(0);
    return this._add(node);
  }
  createBuffer(channels, length, rate) {
    const data = [];
    for (let c = 0; c < channels; c++) data.push(new Float32Array(length));
    return {
      numberOfChannels: channels,
      length,
      sampleRate: rate,
      duration: length / rate,
      getChannelData: (channel) => data[channel]
    };
  }
  createOscillator() {
    const node = new FakeSource(this, 'oscillator');
    node.type = 'sine';
    node.frequency = new FakeParam(440);
    node.detune = new FakeParam(0);
    return this._add(node);
  }
  createBufferSource() {
    const node = new FakeSource(this, 'bufferSource');
    node.buffer = null;
    node.loop = false;
    node.playbackRate = new FakeParam(1);
    return this._add(node);
  }
  createAnalyser() {
    const node = new FakeNode(this, 'analyser');
    node.fftSize = 2048;
    node.smoothingTimeConstant = 0.3;
    node.getFloatTimeDomainData = () => {};
    return this._add(node);
  }
  async resume() {
    this.resumeCalls++;
    this.state = 'running';
  }
  async suspend() {
    this.state = 'suspended';
  }
  async close() {
    this.state = 'closed';
    this.closed = true;
  }
  /** Сымитировать onended у всех остановленных источников (как это делает браузер). */
  flushEnded() {
    for (const node of this.nodes) {
      if (node.stopped && !node.ended && typeof node.onended === 'function') {
        node.ended = true;
        node.onended();
      }
    }
  }
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/* ------------------------------ Загрузка модуля ------------------------------- */

const tmpFile = path.join(os.tmpdir(), 'bronefront-audio-' + process.pid + '-' + Date.now() + '.mjs');
fs.writeFileSync(tmpFile, source, 'utf8');
let mod;
try {
  mod = await import(pathToFileURL(tmpFile).href);
} finally {
  try { fs.unlinkSync(tmpFile); } catch (error) { /* Windows может держать файл недолго — не критично */ }
}
const { AudioEngine } = mod;

console.log('БРОНЕФРОНТ · audio smoke');

/* 1. Экспорт и методы */
assert.equal(typeof AudioEngine, 'function', 'AudioEngine экспортируется');
assert.equal(typeof mod.default, 'function', 'default export тоже класс');
{
  const engine = new AudioEngine();
  for (const method of ['init', 'setEnabled', 'setMood', 'setEngine', 'setPaused', 'handleEvent', 'play', 'suspend', 'resume', 'dispose', 'getState', 'getAnalyser', 'getLevels']) {
    assert.equal(typeof engine[method], 'function', 'метод ' + method);
  }
  ok('экспорт AudioEngine и полный набор методов');
}

/* 2. Без AudioContext — no-op */
{
  assert.equal(typeof globalThis.AudioContext, 'undefined', 'в Node нет AudioContext');
  const engine = new AudioEngine();
  const state = engine.getState();
  assert.equal(state.supported, false);
  assert.equal(await engine.init(), false, 'init без AudioContext → false');
  assert.equal(await engine.init(), false, 'повторный init → false');
  engine.setEnabled({ sfx: true, music: false });
  engine.setMood('combat');
  engine.setEngine(true, 0.8);
  engine.setPaused(true);
  engine.setPaused(false);
  engine.handleEvent({ type: 'shot', team: 'player', ownerType: 'player', x: 1200, y: 1300 });
  engine.handleEvent({ type: 'impact', kind: 'barrel', x: 1200, y: 1300 }, { player: { x: 1200, y: 1300 } });
  for (const name of ['ui_click', 'ui_hover', 'ui_back', 'ui_start', 'ui_toggle', 'ui_error', 'record', 'unknown']) engine.play(name);
  engine.setMood('silent');
  engine.dispose();
  engine.dispose();
  engine.setEnabled({ sfx: true });
  engine.handleEvent(null);
  assert.equal(engine.getAnalyser(), null);
  assert.equal(engine.getLevels(), null);
  assert.equal(await engine.init(), false, 'init после dispose → false');
  ok('без AudioContext все методы — no-op, без исключений; dispose идемпотентен');
}

/* 3. Гигиена исходника */
{
  const forbidden = [
    [/\bfetch\s*\(/, 'fetch()'],
    [/XMLHttpRequest/, 'XMLHttpRequest'],
    [/new\s+Audio\s*\(/, 'new Audio()'],
    [/\.(mp3|wav|ogg|m4a|flac|aac)\b/i, 'аудиофайлы'],
    [/WebSocket/, 'WebSocket'],
    [/https?:\/\//, 'URL'],
    [/\bimport\s+[^(]/, 'импорт модулей'],
    [/\brequire\s*\(/, 'require()'],
    [/console\./, 'console.*']
  ];
  for (const [re, label] of forbidden) assert.equal(re.test(source), false, 'в audio.js не должно быть ' + label);
  assert.equal(/export\s+class\s+AudioEngine/.test(source), true);
  ok('в исходнике нет сети, файлов, зависимостей и console.*');
}

/* 4. Покрытие событий и UI-звуков */
{
  const events = ['wave_start', 'wave_clear', 'upgrade_offer', 'upgrade_chosen', 'enemy_spawned', 'shot', 'impact', 'hit', 'enemy_destroyed', 'player_damaged', 'player_died', 'gameover', 'obstacle_destroyed', 'boss_phase', 'boss_charge', 'boss_volley', 'pickup_spawned', 'pickup_collected', 'smoke_used', 'combo_reset'];
  for (const type of events) assert.equal(source.includes("case '" + type + "':"), true, 'handleEvent: нет ветки ' + type);
  for (const name of ['ui_click', 'ui_hover', 'ui_back', 'ui_start', 'ui_toggle', 'ui_error', 'record']) assert.equal(source.includes("case '" + name + "':"), true, 'play: нет звука ' + name);
  assert.equal(source.includes("event.obstacleType"), true, 'obstacle_destroyed читает obstacleType');
  ok('все 20 событий core и 7 UI-звуков имеют ветки');
}

/* 5. Полный прогон на фейковом AudioContext */
{
  // Считаем интервалы, чтобы проверить очистку таймеров.
  const realSetInterval = globalThis.setInterval;
  const realClearInterval = globalThis.clearInterval;
  const activeIntervals = new Set();
  let createdIntervals = 0;
  globalThis.setInterval = (fn, ms, ...args) => {
    const id = realSetInterval(fn, ms, ...args);
    activeIntervals.add(id);
    createdIntervals++;
    return id;
  };
  globalThis.clearInterval = (id) => {
    activeIntervals.delete(id);
    return realClearInterval(id);
  };

  const ctx = new FakeAudioContext();
  const engine = new AudioEngine({ context: ctx });
  const game = { tankId: 'strela', player: { x: 1200, y: 1300 } };
  let finished = false;
  try {
    engine.setMood('combat');
    assert.equal(await engine.init(), true, 'init с контекстом → true');
    assert.equal(await engine.init(), true, 'повторный init безопасен');
    assert.equal(engine.getState().initialized, true);
    ok('init / повторный init на фейковом AudioContext');

    // Все ветки SFX вызываем напрямую (исключения не глотаются) + через handleEvent (проверка диспетчера).
    const events = [
      ['wave_start', { type: 'wave_start', wave: 1, boss: false, composition: { scout: 3 }, tier: 0 }, 'wave_start'],
      ['wave_start (boss)', { type: 'wave_start', wave: 5, boss: true, composition: { goliath: 1, scout: 2 }, tier: 1 }, 'wave_start'],
      ['wave_clear', { type: 'wave_clear', wave: 1, bonus: 120 }, 'wave_clear'],
      ['upgrade_offer', { type: 'upgrade_offer', wave: 1, choices: ['damage', 'hull', 'reload'] }, 'upgrade_offer'],
      ['upgrade_chosen', { type: 'upgrade_chosen', id: 'damage', stacks: 1 }, 'upgrade_chosen'],
      ['enemy_spawned', { type: 'enemy_spawned', id: 11, enemyType: 'scout', boss: false, x: 1500, y: 900 }, 'enemy_spawned'],
      ['enemy_spawned (boss)', { type: 'enemy_spawned', id: 12, enemyType: 'goliath', boss: true, x: 1500, y: 900 }, 'enemy_spawned'],
      ['shot player strela', { type: 'shot', team: 'player', ownerType: 'player', x: 1200, y: 1260, angle: -1.57 }, 'shot'],
      ['shot player bastion', { type: 'shot', team: 'player', ownerType: 'player', x: 1200, y: 1260, angle: -1.57 }, 'shot'],
      ['shot player osa', { type: 'shot', team: 'player', ownerType: 'player', x: 1200, y: 1260, angle: -1.57 }, 'shot'],
      ['shot scout', { type: 'shot', team: 'enemy', ownerType: 'scout', x: 1500, y: 900, angle: 1.2 }, 'shot'],
      ['shot line', { type: 'shot', team: 'enemy', ownerType: 'line', x: 1500, y: 900, angle: 1.2 }, 'shot'],
      ['shot heavy', { type: 'shot', team: 'enemy', ownerType: 'heavy', x: 1500, y: 900, angle: 1.2 }, 'shot'],
      ['shot mortar', { type: 'shot', team: 'enemy', ownerType: 'mortar', x: 1500, y: 900, angle: 1.2, kind: 'mortar', targetX: 1200, targetY: 1300, flightTime: 1.45 }, 'shot'],
      ['shot goliath fan', { type: 'shot', team: 'enemy', ownerType: 'goliath', x: 1500, y: 900, angle: 1.2, fan: 5 }, 'shot'],
      ['impact shell (player)', { type: 'impact', x: 1400, y: 950, radius: 82, kind: 'shell', team: 'player', ownerType: 'player' }, 'impact'],
      ['impact shell (goliath)', { type: 'impact', x: 1400, y: 950, radius: 80, kind: 'shell', team: 'enemy', ownerType: 'goliath' }, 'impact'],
      ['impact mortar', { type: 'impact', x: 1400, y: 950, radius: 128, kind: 'mortar', team: 'enemy', ownerType: 'mortar' }, 'impact'],
      ['impact barrel', { type: 'impact', x: 1100, y: 900, radius: 152, kind: 'barrel', team: 'neutral', ownerType: 'barrel' }, 'impact'],
      ['hit enemy scout', { type: 'hit', target: 'enemy', x: 1400, y: 950, damage: 25, enemyType: 'scout', boss: false }, 'hit'],
      ['hit enemy goliath', { type: 'hit', target: 'enemy', x: 1400, y: 950, damage: 25, enemyType: 'goliath', boss: true }, 'hit'],
      ['hit obstacle barricade', { type: 'hit', target: 'obstacle', x: 1400, y: 950, damage: 25, obstacleType: 'barricade', id: 'bar-nw' }, 'hit'],
      ['hit obstacle barrel', { type: 'hit', target: 'obstacle', x: 1400, y: 950, damage: 25, obstacleType: 'barrel', id: 'barrel-1' }, 'hit'],
      ['hit obstacle (нулевой урон)', { type: 'hit', target: 'obstacle', x: 1400, y: 950, damage: 0, obstacleType: 'barrel' }, null],
      ['enemy_destroyed scout', { type: 'enemy_destroyed', id: 1, enemyType: 'scout', x: 1400, y: 950, score: 100, baseScore: 100, combo: 1, comboMult: 1, boss: false }, 'enemy_destroyed'],
      ['enemy_destroyed mortar', { type: 'enemy_destroyed', id: 2, enemyType: 'mortar', x: 1400, y: 950, score: 240, baseScore: 240, combo: 2, comboMult: 1.2, boss: false }, 'enemy_destroyed'],
      ['enemy_destroyed line', { type: 'enemy_destroyed', id: 3, enemyType: 'line', x: 1400, y: 950, score: 180, baseScore: 180, combo: 3, comboMult: 1.4, boss: false }, 'enemy_destroyed'],
      ['enemy_destroyed heavy', { type: 'enemy_destroyed', id: 4, enemyType: 'heavy', x: 1400, y: 950, score: 380, baseScore: 380, combo: 4, comboMult: 1.6, boss: false }, 'enemy_destroyed'],
      ['enemy_destroyed goliath', { type: 'enemy_destroyed', id: 5, enemyType: 'goliath', x: 1400, y: 950, score: 2000, baseScore: 2000, combo: 5, comboMult: 1.8, boss: true, tier: 1 }, 'enemy_destroyed'],
      ['obstacle_destroyed container', { type: 'obstacle_destroyed', id: 'container-nw', obstacleType: 'container', x: 420, y: 420, w: 230, h: 104 }, 'obstacle_destroyed'],
      ['obstacle_destroyed barricade', { type: 'obstacle_destroyed', id: 'bar-nw', obstacleType: 'barricade', x: 760, y: 560, w: 160, h: 38 }, 'obstacle_destroyed'],
      ['obstacle_destroyed barrel', { type: 'obstacle_destroyed', id: 'barrel-1', obstacleType: 'barrel', x: 1030, y: 470, w: 44, h: 44 }, 'obstacle_destroyed'],
      ['player_damaged', { type: 'player_damaged', amount: 18, hp: 82, maxHp: 100, x: 1200, y: 1300, source: 'shell' }, 'player_damaged'],
      ['player_died', { type: 'player_died', x: 1200, y: 1300 }, 'player_died'],
      ['gameover', { type: 'gameover', summary: { score: 0 } }, 'gameover'],
      ['boss_phase 2', { type: 'boss_phase', phase: 2, x: 1400, y: 900 }, 'boss_phase'],
      ['boss_phase 3', { type: 'boss_phase', phase: 3, x: 1400, y: 900 }, 'boss_phase'],
      ['boss_phase enraged', { type: 'boss_phase', phase: 'enraged', x: 1400, y: 900 }, 'boss_phase'],
      ['boss_charge', { type: 'boss_charge', x: 1400, y: 900, duration: 0.95 }, 'boss_charge'],
      ['boss_volley', { type: 'boss_volley', x: 1400, y: 900, count: 12 }, 'boss_volley'],
      ['pickup_spawned', { type: 'pickup_spawned', id: 7, pickupType: 'repair', x: 1250, y: 1300 }, 'pickup_spawned'],
      ['pickup_collected repair', { type: 'pickup_collected', pickupType: 'repair', x: 1200, y: 1300, hp: 100, score: 0 }, 'pickup_collected'],
      ['pickup_collected rage', { type: 'pickup_collected', pickupType: 'rage', x: 1200, y: 1300, hp: 100, score: 0 }, 'pickup_collected'],
      ['smoke_used', { type: 'smoke_used', x: 1200, y: 1226, radius: 170, duration: 4.8 }, 'smoke_used'],
      ['combo_reset timeout', { type: 'combo_reset', reason: 'timeout' }, 'combo_reset'],
      ['combo_reset damage', { type: 'combo_reset', reason: 'damage' }, null]
    ];
    const handlers = {
      wave_start: (e, g) => engine._onWaveStart(e, g),
      wave_clear: (e, g) => engine._onWaveClear(e, g),
      upgrade_offer: (e, g) => engine._onUpgradeOffer(e, g),
      upgrade_chosen: (e, g) => engine._onUpgradeChosen(e, g),
      enemy_spawned: (e, g) => engine._onEnemySpawned(e, g),
      shot: (e, g) => engine._onShot(e, g),
      impact: (e, g) => engine._onImpact(e, g),
      hit: (e, g) => engine._onHit(e, g),
      enemy_destroyed: (e, g) => engine._onEnemyDestroyed(e, g),
      obstacle_destroyed: (e, g) => engine._onObstacleDestroyed(e, g),
      player_damaged: (e, g) => engine._onPlayerDamaged(e, g),
      player_died: (e, g) => engine._onPlayerDied(e, g),
      gameover: (e, g) => engine._onGameover(e, g),
      boss_phase: (e, g) => engine._onBossPhase(e, g),
      boss_charge: (e, g) => engine._onBossCharge(e, g),
      boss_volley: (e, g) => engine._onBossVolley(e, g),
      pickup_spawned: (e, g) => engine._onPickupSpawned(e, g),
      pickup_collected: (e, g) => engine._onPickupCollected(e, g),
      smoke_used: (e, g) => engine._onSmokeUsed(e, g),
      combo_reset: (e, g) => engine._onComboReset(e, g)
    };
    let silentChecks = 0;
    for (const [label, event, expected] of events) {
      ctx.currentTime += 1.5;
      ctx.flushEnded();
      const beforeVoices = ctx.nodes.length;
      // Прямой вызов: любая ошибка синтеза уронит тест.
      handlers[event.type](event, game);
      const directVoices = ctx.nodes.length - beforeVoices;
      // Через публичный handleEvent: проверяем диспетчер и гейты.
      const beforeEvents = engine.getState().sfxEvents;
      engine.handleEvent(event, game);
      if (expected === null) {
        assert.equal(directVoices, 0, label + ': не должен создавать голоса');
        silentChecks++;
      } else {
        assert.ok(directVoices > 0, label + ': должен создать хотя бы один голос');
        assert.equal(engine.getState().sfxEvents, beforeEvents + 1, label + ': handleEvent должен принять событие');
      }
    }
    ctx.currentTime += 2;
    ctx.flushEnded();
    engine.handleEvent({ type: 'unknown_event_xyz' }, game);
    ok('все SFX-ветки (включая голиафа, фазу «ярость», зарядку, залп, баки и UI-безопасные no-op) — без ошибок; ' + events.length + ' сценариев, ' + silentChecks + ' намеренных no-op');

    // UI-звуки
    for (const name of ['ui_click', 'ui_hover', 'ui_back', 'ui_start', 'ui_toggle', 'ui_error', 'record']) {
      ctx.currentTime += 1.5;
      ctx.flushEnded();
      const before = ctx.nodes.length;
      engine.play(name);
      assert.ok(ctx.nodes.length > before, 'play(' + name + ') должен создать голоса');
    }
    const beforeUnknown = ctx.nodes.length;
    engine.play('nope');
    engine.play(null);
    assert.equal(ctx.nodes.length, beforeUnknown, 'неизвестный UI-звук — no-op');
    ok('play(): все 7 UI-звуков синтезируются, неизвестные имена игнорируются');

    // Музыка: каждая тема планирует ноты
    for (const mood of ['menu', 'combat', 'boss', 'gameover']) {
      engine.setMood(mood);
      ctx.currentTime += 1.0;
      ctx.flushEnded();
      const beforeSteps = engine.getState().musicSteps;
      const beforeVoices = ctx.nodes.length;
      engine._tick();
      assert.ok(engine.getState().musicSteps > beforeSteps, 'mood ' + mood + ': планировщик должен продвинуться');
      assert.ok(ctx.nodes.length > beforeVoices, 'mood ' + mood + ': должны появиться ноты');
    }
    engine.setMood('silent');
    assert.equal(engine.getState().musicTimer, false, 'setMood(silent) останавливает планировщик');
    engine.setMood('invalid-mood');
    assert.equal(engine.getState().mood, 'silent');
    ctx.currentTime += 0.5;
    ctx.flushEnded();
    ok('музыка menu/combat/boss/gameover планирует ноты; silent и невалидный mood обработаны');

    // Пауза и гул двигателя
    engine.setMood('combat');
    ctx.currentTime += 1.0;
    ctx.flushEnded();
    const engParam = engine._eng.gain.gain;
    engine.setEngine(true, 0.7);
    let lastTarget = engParam.calls.filter((c) => c[0] === 'target').pop();
    assert.ok(lastTarget && lastTarget[1] > 0, 'гул при active=true должен получить ненулевой target');
    assert.equal(engine.getState().engineAllowed, true);
    engine.setEngine(false, 0.0);
    ctx.currentTime += 0.2;
    engine.setEngine(true, 0.9);
    ctx.currentTime += 0.2;
    engine.setEngine(true, 0.2);
    engine.setPaused(true);
    lastTarget = engParam.calls.filter((c) => c[0] === 'target').pop();
    assert.equal(lastTarget[1], 0, 'на паузе гул должен замолкать');
    assert.equal(engine.getState().musicTimer, false, 'на паузе планировщик остановлен');
    assert.equal(engine.getState().engineAllowed, false);
    ctx.currentTime += 1.0;
    engine.setPaused(false);
    assert.equal(engine.getState().musicTimer, true, 'после снятия паузы музыка возвращается');
    assert.equal(engine.getState().engineAllowed, true, 'после снятия паузы гул возвращается');
    // В меню/после смерти гул молчит даже при active=true
    engine.setMood('menu');
    assert.equal(engine.getState().engineAllowed, false, 'в меню гул молчит');
    engine.setMood('gameover');
    assert.equal(engine.getState().engineAllowed, false, 'после смерти гул молчит');
    engine.setMood('combat');
    engine.setEngine(true, 0.5);
    engine.setEnabled({ music: false });
    assert.equal(engine.getState().musicTimer, false, 'music:false останавливает музыку');
    ctx.currentTime += 0.2;
    engine.setEnabled({ sfx: false });
    assert.equal(engine.getState().engineAllowed, false, 'sfx:false глушит гул');
    ctx.currentTime += 0.2;
    engine.setEnabled({ sfx: true, music: true });
    assert.equal(engine.getState().musicTimer, true, 'music:true возвращает музыку');
    assert.equal(engine.getState().engineAllowed, true, 'sfx:true возвращает гул');
    await sleep(140); // даём интервалу один такт
    ctx.flushEnded();
    assert.equal(engine.getState().musicTimer, true);
    assert.ok(await engine.suspend() === true, 'suspend()');
    assert.equal(ctx.state, 'suspended');
    assert.ok(await engine.resume() === true, 'resume()');
    assert.equal(ctx.state, 'running');
    ok('setEngine/setPaused/setEnabled/suspend/resume: гул и музыка глохнут и возвращаются');

    // dispose: таймеры и контекст
    engine.setEnabled({ music: true });
    engine.dispose();
    assert.equal(engine.getState().disposed, true);
    assert.equal(engine.getState().musicTimer, false, 'dispose останавливает таймер');
    assert.equal(ctx.closed, true, 'dispose закрывает контекст');
    assert.equal(activeIntervals.size, 0, 'не должно остаться активных интервалов');
    assert.ok(createdIntervals >= 1, 'планировщик музыки использовал интервал');
    engine.setMood('boss');
    engine.setEnabled({ sfx: true, music: true });
    engine.setPaused(false);
    engine.setEngine(true, 1);
    engine.handleEvent({ type: 'shot', team: 'player', ownerType: 'player' });
    engine.play('ui_click');
    engine.dispose();
    assert.equal(activeIntervals.size, 0);
    ok('dispose: таймеры очищены (' + createdIntervals + ' интервалов создано, 0 осталось), контекст закрыт, вызовы после dispose безопасны');
    finished = true;
  } finally {
    if (!finished) {
      try { engine.dispose(); } catch (error) { /* ignore */ }
    }
    for (const id of activeIntervals) realClearInterval(id);
    globalThis.setInterval = realSetInterval;
    globalThis.clearInterval = realClearInterval;
  }
}

console.log('\nOK: ' + passed + ' групп проверок пройдено.');
