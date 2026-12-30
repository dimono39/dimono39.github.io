// Статические/контрактные проверки 3D-рендерера «ПОЛИГОН». Запуск: node tests/render3d.test.mjs
// (из projects/bronefront). Браузерные проверки — в _qa/bronefront/render3d/smoke.mjs.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..');
const srcPath = path.join(root, 'js', 'render3d.js');
const src = fs.readFileSync(srcPath, 'utf8');

let pass = 0;
let fail = 0;
function ok(cond, name, extra = '') {
  if (cond) {
    pass++;
    console.log(`  ✓ ${name}`);
  } else {
    fail++;
    console.log(`  ✗ ${name}${extra ? ' — ' + extra : ''}`);
  }
}
function section(title) {
  console.log(`\n${title}`);
}

// ---------------------------------------------------------------------------------------------
section('1. Файл и синтаксис ES-модуля');
ok(fs.existsSync(srcPath), 'js/render3d.js существует');
ok(src.length > 40000, `js/render3d.js содержателен (${src.length} байт)`);
{
  const tmp = path.join(os.tmpdir(), `bronefront-render3d-check-${process.pid}.mjs`);
  fs.writeFileSync(tmp, src, 'utf8');
  const r = spawnSync(process.execPath, ['--check', tmp], { encoding: 'utf8' });
  fs.rmSync(tmp, { force: true });
  ok(r.status === 0, 'js/render3d.js — валидный ES-модуль (node --check)', (r.stderr || '').slice(0, 300));
}

// ---------------------------------------------------------------------------------------------
section('2. Контрактный экспорт и API (CONTRACT.md, раздел 5)');
ok(/import \* as THREE from '\.\.\/vendor\/three\.module\.min\.js';/.test(src), 'импортирует локальный three.js из ../vendor/three.module.min.js');
ok(/from '\.\/content\.js'/.test(src), 'импортирует данные из ./content.js');
ok(/export class Render3D\b/.test(src), 'экспортирует класс Render3D');
const api = ['resize', 'render', 'handleEvent', 'screenToWorld', 'mapMove', 'orbit', 'follow', 'getLookYaw', 'setQuality', 'destroy'];
for (const m of api) {
  const re = new RegExp(`^  ${m}\\([^\\n]*\\) \\{`, 'm');
  ok(re.test(src), `метод ${m}(...)`);
}
ok(/constructor\(canvas, \{ quality = 'high'/.test(src), 'конструктор (canvas, { quality = \'high\' })');

// ---------------------------------------------------------------------------------------------
section('3. Three.js: WebGL, свет, тонмаппинг, тени, туман');
ok(/new THREE\.WebGLRenderer\(/.test(src), 'WebGLRenderer');
ok(/ACESFilmicToneMapping/.test(src), 'ACES tone mapping');
ok(/SRGBColorSpace/.test(src), 'sRGB output');
ok(/FogExp2/.test(src), 'туман (FogExp2)');
ok(/HemisphereLight/.test(src), 'hemisphere ambient');
ok(/DirectionalLight/.test(src), 'направленный солнечный свет');
ok(/castShadow = true/.test(src) && /shadow\.mapSize\.set\(2048, 2048\)/.test(src), 'солнечные тени с картой 2048 (high)');
ok(/PCFSoftShadowMap/.test(src), 'мягкие тени (PCFSoft)');
ok(/forceContextLoss/.test(src), 'destroy(): forceContextLoss');
ok(/renderer\.dispose\(\)/.test(src), 'destroy(): renderer.dispose()');
ok(/removeEventListener\('webglcontextlost'/.test(src), 'destroy(): снимает canvas-слушатель');
ok(!/window\.addEventListener/.test(src) && !/document\.addEventListener/.test(src), 'не вешает слушателей на window/document');
ok(!/requestAnimationFrame|setInterval|setTimeout/.test(src), 'не запускает собственный цикл/таймеры');
ok(!/https?:\/\//.test(src), 'никаких сетевых URL в рантайме');
ok(!/fetch\s*\(|XMLHttpRequest|new Image\(/.test(src), 'никаких сетевых запросов/внешних картинок');

// ---------------------------------------------------------------------------------------------
section('4. Процедурное содержимое: арт-дирекшн 5.2');
for (const [name, re] of [
  ['небо/солнце/облака (шейдер)', /createSky|uSunDir/],
  ['холмы/гряды', /createRidgeGeometry/],
  ['периметр: вышки/прожекторы/колючка', /addWatchtower|addFloodlight|fenceSide/],
  ['дальний индустриальный силуэт (кран/трубы/ЛЭП)', /addFarIndustry/],
  ['процедурная земля (canvas-текстура)', /makeGroundTexture/],
  ['командный пункт', /buildBunker/],
  ['контейнеры', /buildContainer/],
  ['бетонные барьеры', /buildBarricade/],
  ['топливные баки', /buildBarrel/],
  ['3 машины игрока + 4 врага + Голиаф', /TANK_SPECS/],
  ['гусеницы (анимация смещения текстуры)', /treadTex\.offset\.x|trackOffset/],
  ['отдача орудия', /recoil/],
  ['башня', /turret\.rotation\.y|turretAngle/],
  ['антенны/ящики/номера', /decal|antenna|stowage|ящик/i]
]) ok(re.test(src), name);

for (const type of ['strela', 'bastion', 'osa', 'scout', 'line', 'heavy', 'mortar', 'goliath']) {
  ok(new RegExp(`\\b${type}: \\{`).test(src), `силуэт/спека для «${type}»`);
}
ok(/Goliath|goliath/.test(src) && /gunZs = type === 'goliath' \? \[-17, 17\]/.test(src), 'Голиаф: два ствола');
ok(/gRed|goliathGlow/.test(src), 'Голиаф: красные огни');

// ---------------------------------------------------------------------------------------------
section('5. Эффекты и события');
ok(/handleEvent\(event\)/.test(src), 'handleEvent');
for (const ev of ['shot', 'impact', 'hit', 'enemy_destroyed', 'obstacle_destroyed', 'player_damaged', 'player_died', 'smoke_used', 'pickup_spawned', 'pickup_collected', 'boss_charge', 'boss_volley', 'boss_phase', 'enemy_spawned']) {
  ok(new RegExp(`case '${ev}'`).test(src), `событие ${ev}`);
}
ok(/obstacleType/.test(src), 'учитывает obstacleType в obstacle_destroyed');
ok(/kind === 'mortar'|_updateMortar/.test(src), 'миномёт: парабола/тень/кольцо');
ok(/createSmokeScreen|_syncSmokes/.test(src), 'дымовая завеса из game.smokes');
ok(/pendingSpawns/.test(src), 'предупреждения спавна из game.pendingSpawns');
ok(/radialCharge/.test(src), 'телеграф босса по radialCharge');
ok(/pickups/.test(src), 'бонусы-маячки из game.pickups');
ok(/reducedMotion/.test(src) && /_reduced/.test(src), 'уважает frame.reducedMotion');
ok(/buildReticle|_updateAim/.test(src), 'прицел на земле (frame.aim)');
ok(/createBurntBarrel|_convertTankToWreck|_destroyObstacle/.test(src), 'остовы/подпалины/обломки');
ok(/ScorchPool/.test(src), 'подпалины на земле');
ok(/TrackDecals/.test(src), 'следы гусениц');
ok(/SpritePool|DebrisPool|RingPool/.test(src), 'ограниченные пулы частиц');

// ---------------------------------------------------------------------------------------------
section('6. Камера, ввод, качество, устойчивость');
ok(/mapMove\(v\)/.test(src) && /Math\.cos\(th\)|Math\.sin\(th\)/.test(src), 'mapMove камера-относительно');
ok(/screenToWorld\(screenX, screenY, game\)/.test(src) && /unproject\(this\.camera\)/.test(src), 'screenToWorld через луч камеры на землю');
ok(/clamp\(px, 46, ARENA\.width - 46\)/.test(src) && /maxD = 1250/.test(src), 'screenToWorld: кламп к арене и к ~1250 от игрока');
ok(/orbit\(dt, axis\)/.test(src), 'orbit(dt, axis) для Q/E');
ok(!/-1\.32, 1\.32/.test(src) && /_orbitTarget = this\._orbitTarget - a \* d \* 2\.25/.test(src), 'орбита Q/E свободна на 360° (без клампа ±76°)');
ok(/follow\(dt, yaw, pitch = 0\)/.test(src) && /_followPitch/.test(src) && /getLookYaw\(\)/.test(src), 'follow(dt, yaw, pitch): свободная камера 360° + вертикальный наклон');
ok(/this\.software/.test(src) && /forceHardware/.test(src), 'профиль для software-рендерера + forceHardware для эталонных скриншотов');
ok(/setQuality\(quality\)/.test(src) && /_applyViewport/.test(src), 'setQuality на лету');
ok(/quality === 'low'|shadowOn = this\.quality !== 'low'/.test(src), 'low — без теней');
ok(/phase !== 'gameover'/.test(src), 'фаза gameover учтена');
ok(/game && Array\.isArray\(game\.enemies\)/.test(src) && /game && Array\.isArray\(game\.shells\)/.test(src), 'пустые/отсутствующие массивы безопасны');
ok(!/\bgame\.(enemies|shells|smokes|pickups|obstacles|pendingSpawns)\s*(\[[^\]]*\])?\s*=[^=]/.test(src), 'не мутирует массивы game');
ok(!/\bgame\.(player|phase|wave|tankId|stats)\s*=[^=]/.test(src), 'не мутирует поля game');
ok(!/\.chooseUpgrade\(|\.start\(\)|_emit\(/.test(src), 'не вызывает методы симуляции');
ok(/getStats\(\)/.test(src), 'диагностика getStats() для QA');

// ---------------------------------------------------------------------------------------------
section('7. QA-стенд и браузерные тесты');
const qaDir = path.resolve(root, '..', '..', '_qa', 'bronefront', 'render3d');
for (const f of ['index.html', 'app.js', 'mock.js', 'shoot.mjs', 'smoke.mjs', 'perf.mjs', 'modelcheck.mjs', 'README.md']) {
  ok(fs.existsSync(path.join(qaDir, f)), `_qa/bronefront/render3d/${f}`);
}
ok(fs.existsSync(path.join(qaDir, 'shots')), 'папка скриншотов');
const smoke = fs.existsSync(path.join(qaDir, 'smoke.mjs')) ? fs.readFileSync(path.join(qaDir, 'smoke.mjs'), 'utf8') : '';
for (const probe of ['screenToWorld', 'mapMove', 'orbit', 'setQuality', 'destroy', 'isContextLost']) {
  ok(smoke.includes(probe), `smoke.mjs проверяет ${probe}`);
}

// ---------------------------------------------------------------------------------------------
console.log(`\nИтого: ${pass} passed, ${fail} failed`);
if (fail > 0) process.exit(1);
