/*
 * Интеграционная проверка render2d на реальной игре (index.html + main.js + core.js).
 *   node _qa/bronefront/render2d/integration.mjs
 * Снимает реальные кадры с HUD (desktop 1440×900 и mobile 390×844), считает FPS и время render().
 */
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { Browser } from '../browser.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const shots = path.join(__dirname, 'shots');
fs.mkdirSync(shots, { recursive: true });
const b = await new Browser(9451).connect();
const wait = (ms) => b.wait(ms);
const out = { steps: [], errors: [] };

async function key(code, key, vk, down, modifiers = 0) {
  await b.send('Input.dispatchKeyEvent', { type: down ? 'rawKeyDown' : 'keyUp', code, key, windowsVirtualKeyCode: vk, nativeVirtualKeyCode: vk, modifiers });
}
async function mouse(type, x, y, extra = {}) {
  await b.send('Input.dispatchMouseEvent', { type, x, y, button: 'left', ...extra });
}

try {
  await b.viewport(1440, 900, false, 1);
  await b.navigate('http://127.0.0.1:8791/projects/bronefront/', 600);
  await b.waitFor(async () => (await b.eval('!!(window.__BRONEFRONT__ && window.__BRONEFRONT__.getState && window.__BRONEFRONT__.getState().booted)')), 15000);
  await wait(500);
  await b.eval(`(() => { const api = window.__BRONEFRONT__; api.selectMode('2d'); api.start({ mode: '2d', tank: 'strela', difficulty: 'veteran' }); return true; })()`);
  await b.waitFor(async () => (await b.eval(`(() => { const s = window.__BRONEFRONT__.getState(); return s.runMode === '2d' && !!window.__BRONEFRONT__.game && window.__BRONEFRONT__.game.phase === 'playing'; })()`)), 12000);
  out.steps.push('started 2d run');
  // прицеливаемся вверх-вправо и едем на север, ведя огонь
  await mouse('mouseMoved', 1000, 360);
  await wait(250);
  await key('KeyW', 'w', 87, true);
  await mouse('mousePressed', 1000, 360, { buttons: 1, clickCount: 1 });
  await wait(2400);
  await mouse('mouseMoved', 1080, 330, { buttons: 1 });
  await wait(1200);
  await b.screenshot(path.join(shots, 'real-desktop.png'));
  await mouse('mouseReleased', 1080, 330, { clickCount: 1 });
  await key('KeyW', 'w', 87, false);
  await wait(150);

  // FPS и стоимость render()
  const fps = await b.eval(`new Promise((res) => { let n = 0; const t0 = performance.now(); function f() { n++; const t = performance.now(); if (t - t0 < 1600) requestAnimationFrame(f); else res({ fps: +(n / ((t - t0) / 1000)).toFixed(1) }); } requestAnimationFrame(f); })`);
  await b.eval(`(() => { const v = window.__BRONEFRONT__.view; const orig = v.render; window.__rt = []; v.render = function (...a) { const t = performance.now(); const r = orig.apply(this, a); window.__rt.push(performance.now() - t); return r; }; return true; })()`);
  await wait(1800);
  const perf = await b.eval(`(() => { const v = window.__BRONEFRONT__.view; const a = (window.__rt || []).slice().sort((x, y) => x - y); const s = a.reduce((p, c) => p + c, 0); return { frames: a.length, avgMs: +(s / Math.max(1, a.length)).toFixed(2), p50: +(a[Math.floor(a.length * 0.5)] || 0).toFixed(2), p95: +(a[Math.floor(a.length * 0.95)] || 0).toFixed(2), max: +(a[a.length - 1] || 0).toFixed(1), stats: v.stats ? v.stats() : null }; })()`);
  const state = await b.eval(`(() => { const s = window.__BRONEFRONT__.getState(); return { runMode: s.runMode, phase: s.phase, wave: s.wave, hp: s.hp, enemies: s.enemies, pending: s.pendingSpawns, score: s.score, errors: (window.__BRONEFRONT_ERRORS__ || []).slice(0, 6) }; })()`);
  out.desktop = { fps, perf, state, errors: [...b.errors] };
  b.errors.length = 0;

  // мобильный портрет на той же сессии (resize на лету)
  await b.viewport(390, 844, true, 2);
  await wait(900);
  await b.screenshot(path.join(shots, 'real-mobile.png'));
  const mstate = await b.eval(`(() => { const s = window.__BRONEFRONT__.getState(); return { mode: s.runMode, phase: s.phase, enemies: s.enemies, dpr: devicePixelRatio, errors: (window.__BRONEFRONT_ERRORS__ || []).slice(0, 6) }; })()`);
  out.mobile = { state: mstate, errors: [...b.errors] };
  out.ok = true;
} catch (e) {
  out.ok = false;
  out.failure = String(e && e.stack || e);
  try { await b.screenshot(path.join(shots, 'real-failure.png')); } catch (e2) { /* ignore */ }
}
out.errors = [...(out.errors || []), ...b.errors];
fs.writeFileSync(path.join(shots, '_integration.json'), JSON.stringify(out, null, 2), 'utf-8');
console.log(JSON.stringify(out, null, 2));
try { b.ws && b.ws.close(); } catch (e) { /* ignore */ }
process.exit(out.ok && !(out.desktop && out.desktop.errors.length) ? 0 : 2);
