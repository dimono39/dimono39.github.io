/*
 * БРОНЕФРОНТ — тесты танкового управления (v1.1).
 * Запуск: node tests/controls.test.mjs (из projects/bronefront).
 * Проверяют ветку controls.drive в core.js и совместимость аркадного move.
 */
import assert from 'node:assert/strict';
import { TANKS, RULES, TANK_ORDER } from '../js/content.js';
import { Game } from '../js/core.js';

const DT = 1 / 60;
let passed = 0;
function test(name, fn) {
  try {
    fn();
    passed += 1;
    console.log('  ok  ' + name);
  } catch (error) {
    console.error('FAIL  ' + name);
    throw error;
  }
}
function makeGame(tankId = 'strela') {
  const events = [];
  const g = new Game({ tankId, difficulty: 'veteran', emit: (e) => events.push(e), rng: () => 0.5 });
  g.debug.godMode(true);
  g.start();
  return { g, events };
}
function driveFor(g, seconds, drive, aim = { x: 1200, y: 1000 }, fire = false) {
  const steps = Math.round(seconds / DT);
  for (let i = 0; i < steps; i++) g.update(DT, { drive, aim, fire, smoke: false });
}
function arcadeFor(g, seconds, move, aim = { x: 1200, y: 1000 }) {
  const steps = Math.round(seconds / DT);
  for (let i = 0; i < steps; i++) g.update(DT, { move, aim, fire: false, smoke: false });
}
function angleDiff(a, b) {
  return Math.atan2(Math.sin(a - b), Math.cos(a - b));
}

console.log('Танковое управление — core.drive');

test('все машины имеют собственный темп поворота корпуса', () => {
  for (const id of TANK_ORDER) {
    assert.ok(TANKS[id].tankTurnRate > 1.8 && TANKS[id].tankTurnRate < 4.5, `${id}: ${TANKS[id].tankTurnRate}`);
    const { g } = makeGame(id);
    assert.equal(g.player.steerRate, TANKS[id].tankTurnRate);
    assert.ok(g.player.steerRate < g.player.turnRate, 'танковый поворот медленнее аркадного доворота');
  }
});

test('A/D вращают корпус на месте, не сдвигая машину', () => {
  const { g } = makeGame('strela');
  const p = g.player;
  const a0 = p.angle, x0 = p.x, y0 = p.y;
  driveFor(g, 0.5, { throttle: 0, steer: 1 });
  assert.ok(Math.abs(angleDiff(p.angle, a0) - 1.5) < 0.05, `поворот за 0.5 с: ${(p.angle - a0).toFixed(3)}`);
  assert.ok(Math.hypot(p.x - x0, p.y - y0) < 0.5, 'машина не должна ехать без газа');
  driveFor(g, 0.5, { throttle: 0, steer: -1 });
  assert.ok(Math.abs(angleDiff(p.angle, a0)) < 0.05, 'руль влево возвращает корпус');
});

test('W двигает вдоль направления корпуса (север от спавна)', () => {
  const { g } = makeGame('strela');
  const p = g.player;
  const x0 = p.x, y0 = p.y;
  driveFor(g, 0.45, { throttle: 1, steer: 0 });
  assert.ok(p.y < y0 - 40, `Δy=${(p.y - y0).toFixed(1)}`);
  assert.ok(Math.abs(p.x - x0) < 3, `Δx=${(p.x - x0).toFixed(1)}`);
  assert.ok(p.vy < -100, 'скорость направлена на север');
});

test('S даёт задний ход медленнее переднего', () => {
  const f = makeGame('strela').g;
  driveFor(f, 0.4, { throttle: 1, steer: 0 });
  const forward = Math.hypot(f.player.vx, f.player.vy);
  const b = makeGame('strela').g;
  const y0 = b.player.y;
  driveFor(b, 0.4, { throttle: -1, steer: 0 });
  const reverse = Math.hypot(b.player.vx, b.player.vy);
  assert.ok(b.player.y > y0 + 15, 'задний ход уводит на юг');
  assert.ok(reverse < forward * 0.8, `forward=${forward.toFixed(1)} reverse=${reverse.toFixed(1)}`);
  assert.ok(reverse <= TANKS.strela.speed * RULES.tankReverseFactor + 1);
});

test('газ + руль: машина едет по дуге, а не боком', () => {
  const { g } = makeGame('strela');
  const p = g.player;
  const x0 = p.x, y0 = p.y, a0 = p.angle;
  driveFor(g, 0.75, { throttle: 1, steer: 1 });
  assert.ok(p.angle > a0 + 1.8, 'корпус повернул вправо');
  assert.ok(p.x > x0 + 15, 'машина ушла на восток по дуге');
  assert.ok(p.y < y0 - 20, 'и при этом продвинулась на север');
  // Вектор скорости должен быть близок к направлению корпуса (не к синему вектору ввода).
  const velAng = Math.atan2(p.vy, p.vx);
  assert.ok(Math.abs(angleDiff(velAng, p.angle)) < 0.45, `скорость=${velAng.toFixed(2)} корпус=${p.angle.toFixed(2)}`);
});

test('башня целится независимо от корпуса во время движения', () => {
  const { g } = makeGame('strela');
  const p = g.player;
  driveFor(g, 0.35, { throttle: 1, steer: 0 }, { x: 2600, y: 1300 });
  driveFor(g, 0.5, { throttle: 1, steer: 0 }, { x: 2600, y: 1300 }, true);
  // Цель далеко справа от машины (восток); корпус смотрит на север.
  assert.ok(Math.abs(p.turretAngle) < 0.2, `turretAngle=${p.turretAngle.toFixed(2)}`);
  assert.ok(p.angle < -1.2, `angle=${p.angle.toFixed(2)}`);
  const shot = g.shells.find((s) => s.team === 'player');
  assert.ok(shot, 'снаряд должен быть выпущен');
  if (shot) assert.ok(Math.abs(shot.vx) > Math.abs(shot.vy) * 3, 'снаряд летит в сторону прицела');
});

test('«Ярость» ускоряет танк и в танковом режиме', () => {
  const a = makeGame('strela').g;
  a.player.angle = Math.PI / 2; // на юг — полоса свободна
  driveFor(a, 0.5, { throttle: 1, steer: 0 });
  const b = makeGame('strela').g;
  b.player.angle = Math.PI / 2;
  b.player.rageTimer = 8;
  driveFor(b, 0.5, { throttle: 1, steer: 0 });
  assert.ok(b.player.vy > a.player.vy + 10, `скорость с яростью выше: ${a.player.vy.toFixed(1)} → ${b.player.vy.toFixed(1)}`);
});

test('аркадный move продолжает работать без drive', () => {
  const { g } = makeGame('strela');
  const p = g.player;
  const x0 = p.x;
  arcadeFor(g, 0.45, { x: 1, y: 0 });
  assert.ok(p.x > x0 + 40, 'аркадный ход вправо');
});

test('мусорные значения drive не дают NaN и не ломают машину', () => {
  const { g } = makeGame('osa');
  const p = g.player;
  for (let i = 0; i < 30; i++) g.update(DT, { drive: { throttle: NaN, steer: 'x' }, aim: { x: NaN, y: 1 }, fire: false });
  assert.ok([p.x, p.y, p.angle, p.vx, p.vy].every(Number.isFinite));
  assert.ok(Math.hypot(p.vx, p.vy) < 1);
});

test('контракт: при drive core игнорирует move', () => {
  const { g } = makeGame('strela');
  const p = g.player;
  const x0 = p.x, y0 = p.y;
  for (let i = 0; i < 30; i++) g.update(DT, { drive: { throttle: 0, steer: 0 }, move: { x: 1, y: 0 }, aim: { x: 1200, y: 1000 } });
  assert.ok(Math.hypot(p.x - x0, p.y - y0) < 0.5, 'без газа машина стоит, даже если передан move');
});

console.log(`\nOK: ${passed} тестов танкового управления пройдено.`);
