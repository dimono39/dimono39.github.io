/* ============================================================
   AETHERIA — векторный арт на Canvas 2D
   Персонажи, враги, постройки, святилища, снаряды.
   ============================================================ */

import { clamp, hashString, lerp } from "./terrain.js";

const TAU = Math.PI * 2;
const SERIF = '"Palatino Linotype", "Book Antiqua", Georgia, serif';

export const ELEMENTS = {
  fire: {
    id: "fire", name: "Огонь", icon: "#i-fire", color: "#ff9650", core: "#ffe3b4", dark: "#7a2e1d",
    glow: "rgba(255,150,80,0.55)", nameAdj: "огненный",
  },
  frost: {
    id: "frost", name: "Мороз", icon: "#i-frost", color: "#8fe2ff", core: "#f0fcff", dark: "#1c4e72",
    glow: "rgba(143,226,255,0.5)", nameAdj: "ледяной",
  },
  storm: {
    id: "storm", name: "Гроза", icon: "#i-storm", color: "#c7a2ff", core: "#f4ebff", dark: "#3b2a6e",
    glow: "rgba(199,162,255,0.5)", nameAdj: "грозовой",
  },
  wind: {
    id: "wind", name: "Ветер", icon: "#i-wind", color: "#9df3cf", core: "#effff8", dark: "#215746",
    glow: "rgba(157,243,207,0.5)", nameAdj: "ветряной",
  },
};
export const ELEMENT_ORDER = ["fire", "frost", "storm", "wind"];

/* ============================================================
   Палитры регионов для существ
   ============================================================ */

const TINTS = {
  dawn: { a: "#6fb45d", b: "#c8ed85", c: "#29563a", glow: "#e6ffad", rock: "#78746d", rockLight: "#a59a85" },
  forest: { a: "#27806c", b: "#82e6c5", c: "#0d3b38", glow: "#9df7dc", rock: "#54615f", rockLight: "#8b9a8f" },
  frost: { a: "#77b5cf", b: "#e3f7ff", c: "#25465e", glow: "#c7f3ff", rock: "#708397", rockLight: "#c0d2de" },
  fire: { a: "#b45134", b: "#ffbe6c", c: "#4b1c1a", glow: "#ffc17a", rock: "#5e4742", rockLight: "#a17863" },
  storm: { a: "#6756a8", b: "#c8b2ff", c: "#271c4d", glow: "#dcc9ff", rock: "#514b72", rockLight: "#8e85b8" },
  astral: { a: "#5589a8", b: "#c5f2ff", c: "#1c3049", glow: "#ffe9a6", rock: "#5d6c84", rockLight: "#b2bfd0" },
};

function tint(region) { return TINTS[region] || TINTS.astral; }

function ell(ctx, x, y, rx, ry, rot = 0) {
  ctx.beginPath();
  ctx.ellipse(x, y, rx, ry, rot, 0, TAU);
}
function fillEll(ctx, x, y, rx, ry, fill, rot = 0) {
  ell(ctx, x, y, rx, ry, rot); ctx.fillStyle = fill; ctx.fill();
}
function strokeSet(ctx, color, w) {
  ctx.strokeStyle = color; ctx.lineWidth = w; ctx.stroke();
}
function glowDot(ctx, x, y, r, color, alpha = 0.35) {
  ctx.save();
  ctx.globalAlpha = alpha;
  const g = ctx.createRadialGradient(x, y, 0, x, y, r);
  g.addColorStop(0, color); g.addColorStop(0.4, color); g.addColorStop(1, "rgba(0,0,0,0)");
  ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fill();
  ctx.restore();
}
function textWithOutline(ctx, text, x, y, size, fill, outline, align = "center", weight = 700) {
  ctx.save();
  ctx.font = weight + " " + size + "px " + SERIF;
  ctx.textAlign = align; ctx.textBaseline = "middle";
  ctx.lineJoin = "round"; ctx.strokeStyle = outline; ctx.lineWidth = Math.max(2, size * 0.24);
  ctx.strokeText(text, x, y);
  ctx.fillStyle = fill; ctx.fillText(text, x, y);
  ctx.restore();
}

/* ============================================================
   Герой
   ============================================================ */

export function drawPlayer(ctx, p, time) {
  const flip = p.facing || 1;
  const speed = Math.hypot(p.vx || 0, p.vy || 0);
  const moving = p.moving && speed > 20;
  const bob = Math.sin(p.walkPhase || 0) * (moving ? 1.8 : 0.5);
  const cast = p.castAnim > 0;
  const el = ELEMENTS[p.element] || ELEMENTS.fire;

  // Тень.
  ctx.save();
  ctx.globalAlpha = 0.34;
  fillEll(ctx, p.x + 2, p.y + 5, 20, 8, "#070d18");
  ctx.restore();

  // Шарф, развевающийся за спиной (в мировых координатах).
  drawScarf(ctx, p, time, moving ? speed : 0);

  ctx.save();
  ctx.translate(p.x, p.y + bob);

  // Плащ-мантия за спиной.
  ctx.save();
  ctx.scale(flip, 1);
  const sway = Math.sin(time * 2.2 + (p.walkPhase || 0)) * 2.2;
  ctx.beginPath();
  ctx.moveTo(-15, -44);
  ctx.bezierCurveTo(-25, -34, -30 + sway, -12, -25 + sway, 7);
  ctx.bezierCurveTo(-15, 4, 14, 4, 25 - sway * 0.3, 6);
  ctx.bezierCurveTo(30, -12, 26, -34, 15, -44);
  ctx.closePath();
  const capeG = ctx.createLinearGradient(0, -45, 0, 10);
  capeG.addColorStop(0, "#2d3d74"); capeG.addColorStop(0.6, "#182650"); capeG.addColorStop(1, "#0d1635");
  ctx.fillStyle = capeG; ctx.fill();
  ctx.strokeStyle = "#080f22"; ctx.lineWidth = 2; ctx.stroke();
  // Золотая окантовка плаща.
  ctx.beginPath();
  ctx.moveTo(-24 + sway, 4.5); ctx.quadraticCurveTo(-15, 2, -5, 1.5);
  ctx.strokeStyle = "rgba(242,207,134,0.75)"; ctx.lineWidth = 1.6; ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(20, 1); ctx.quadraticCurveTo(23, 0.5, 25, 3);
  ctx.stroke();

  // Ноги.
  const stride = moving ? Math.sin(p.walkPhase || 0) * 6 : 1.8;
  ctx.lineCap = "round";
  for (const side of [-1, 1]) {
    const swing = side === 1 ? stride : -stride;
    const hipX = side * 6.2;
    const footX = hipX + swing;
    const footY = -2 + Math.abs(swing) * 0.18;
    ctx.beginPath(); ctx.moveTo(hipX, -20); ctx.lineTo(footX, footY);
    ctx.strokeStyle = "#0b1024"; ctx.lineWidth = 8; ctx.stroke();
    ctx.beginPath(); ctx.moveTo(hipX, -20); ctx.lineTo(footX, footY);
    ctx.strokeStyle = "#253564"; ctx.lineWidth = 5.2; ctx.stroke();
    // Сапог.
    ctx.save();
    ctx.translate(footX, footY); ctx.scale(side, 1);
    ctx.beginPath();
    ctx.moveTo(-4.5, -3); ctx.lineTo(3, -4); ctx.quadraticCurveTo(8, -2, 7, 2); ctx.lineTo(-5, 2.5); ctx.closePath();
    ctx.fillStyle = "#151d3b"; ctx.fill(); ctx.strokeStyle = "#070c1a"; ctx.lineWidth = 1.7; ctx.stroke();
    ctx.beginPath(); ctx.moveTo(-4, -2.6); ctx.lineTo(2, -3.2);
    ctx.strokeStyle = "rgba(242,207,134,0.8)"; ctx.lineWidth = 1.4; ctx.stroke();
    ctx.restore();
  }

  // Посох за плечом.
  const staffX = -21;
  const orbY = -78 + Math.sin(time * 2.4) * 1.5;
  ctx.beginPath();
  ctx.moveTo(staffX, 2); ctx.quadraticCurveTo(staffX - 2, -38, staffX - 3, -67);
  ctx.strokeStyle = "#0b1123"; ctx.lineWidth = 5.4; ctx.lineCap = "round"; ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(staffX, 2); ctx.quadraticCurveTo(staffX - 2, -38, staffX - 3, -67);
  ctx.strokeStyle = "#c79b58"; ctx.lineWidth = 2.7; ctx.stroke();
  ctx.beginPath(); ctx.arc(staffX - 3, orbY + 13, 12, 0.35, Math.PI * 1.62);
  ctx.strokeStyle = "#e8bf75"; ctx.lineWidth = 3.2; ctx.lineCap = "round"; ctx.stroke();
  ctx.beginPath(); ctx.arc(staffX - 3, orbY + 13, 12, 0.35, Math.PI * 1.62);
  ctx.strokeStyle = "rgba(255,247,220,0.5)"; ctx.lineWidth = 1; ctx.stroke();
  glowDot(ctx, staffX - 3, orbY, 20, el.color, 0.34 + Math.sin(time * 3) * 0.05);
  fillEll(ctx, staffX - 3, orbY, 6.4, 7.4, "#f7fbff");
  fillEll(ctx, staffX - 3, orbY, 4, 5, el.color);
  fillEll(ctx, staffX - 4.4, orbY - 2.2, 1.6, 1.9, "#ffffff");

  // Пальто.
  const coatG = ctx.createLinearGradient(0, -48, 0, -8);
  coatG.addColorStop(0, "#3f5694"); coatG.addColorStop(0.5, "#233361"); coatG.addColorStop(1, "#111d42");
  ctx.beginPath();
  ctx.moveTo(-14, -46);
  ctx.quadraticCurveTo(-17, -36, -11.5, -24);
  ctx.lineTo(-17, -9);
  ctx.quadraticCurveTo(-6, -13, 0, -9);
  ctx.quadraticCurveTo(7, -13, 17, -8);
  ctx.lineTo(11.5, -24);
  ctx.quadraticCurveTo(17, -36, 14, -46);
  ctx.quadraticCurveTo(0, -51, -14, -46);
  ctx.closePath();
  ctx.fillStyle = coatG; ctx.fill();
  ctx.strokeStyle = "#080f22"; ctx.lineWidth = 2; ctx.stroke();
  // Лацканы и подол.
  ctx.beginPath(); ctx.moveTo(-4, -47); ctx.lineTo(0, -31); ctx.lineTo(4.5, -47);
  ctx.closePath(); ctx.fillStyle = "#e8f0ff"; ctx.fill();
  ctx.beginPath(); ctx.moveTo(0, -31); ctx.lineTo(0, -10);
  ctx.strokeStyle = "rgba(242,207,134,0.75)"; ctx.lineWidth = 1.6; ctx.stroke();
  ctx.beginPath(); ctx.moveTo(-16, -9.5); ctx.quadraticCurveTo(-6, -13.5, 0, -10.5);
  ctx.strokeStyle = "rgba(242,207,134,0.9)"; ctx.lineWidth = 1.7; ctx.stroke();
  ctx.beginPath(); ctx.moveTo(16.5, -8.5); ctx.quadraticCurveTo(8, -12, 1.5, -10.5);
  ctx.strokeStyle = "rgba(242,207,134,0.9)"; ctx.lineWidth = 1.7; ctx.stroke();
  // Пояс.
  ctx.fillStyle = "#c99d5b"; ctx.fillRect(-12.5, -28.5, 25, 4);
  ctx.fillStyle = "#fff0c0"; ctx.fillRect(-2.7, -29.4, 5.4, 5.8);
  ctx.fillStyle = el.color; ctx.fillRect(-1.2, -28, 2.4, 3);
  // Звезда на груди.
  ctx.save();
  ctx.translate(0, -38);
  ctx.fillStyle = "#ffe7a8";
  ctx.beginPath();
  for (let i = 0; i < 8; i++) {
    const a = i * Math.PI / 4, rr = i % 2 ? 1.7 : 4.3;
    ctx.lineTo(Math.cos(a) * rr, Math.sin(a) * rr);
  }
  ctx.closePath(); ctx.fill();
  ctx.restore();

  // Рука с посохом.
  ctx.beginPath(); ctx.moveTo(-12, -41); ctx.quadraticCurveTo(-19, -38, staffX + 3, -38);
  ctx.strokeStyle = "#0b1024"; ctx.lineWidth = 7.5; ctx.lineCap = "round"; ctx.stroke();
  ctx.beginPath(); ctx.moveTo(-12, -41); ctx.quadraticCurveTo(-19, -38, staffX + 3, -38);
  ctx.strokeStyle = "#314887"; ctx.lineWidth = 5; ctx.stroke();
  fillEll(ctx, staffX + 3, -38, 4.2, 4.4, "#f2d6bc");
  ctx.strokeStyle = "#3d2a33"; ctx.lineWidth = 1.2; ctx.stroke();

  // Голова: задние пряди.
  const headY = -59;
  fillEll(ctx, 0, headY + 1, 15.5, 15.2, "#cfd9ff");
  ctx.strokeStyle = "#4a5585"; ctx.lineWidth = 1.6; ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(-15, headY + 1); ctx.quadraticCurveTo(-22, headY + 12, -17, headY + 23);
  ctx.quadraticCurveTo(-12, headY + 15, -10, headY + 9);
  ctx.fillStyle = "#dfe7ff"; ctx.fill(); ctx.strokeStyle = "#4a5585"; ctx.lineWidth = 1.6; ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(14, headY + 1); ctx.quadraticCurveTo(21, headY + 10, 17, headY + 20);
  ctx.quadraticCurveTo(12, headY + 13, 10, headY + 7);
  ctx.fillStyle = "#d3ddff"; ctx.fill(); ctx.stroke();

  // Лицо.
  ctx.beginPath();
  ctx.ellipse(0.5, headY, 10.6, 11.4, 0, 0, TAU);
  ctx.fillStyle = "#f5dbc2"; ctx.fill();
  ctx.strokeStyle = "#4b3038"; ctx.lineWidth = 1.7; ctx.stroke();
  // Румянец.
  fillEll(ctx, -5.4, headY + 4, 2.5, 1.3, "rgba(236,133,130,0.3)");
  fillEll(ctx, 6.6, headY + 4, 2.5, 1.3, "rgba(236,133,130,0.3)");
  // Глаза.
  for (const side of [-1, 1]) {
    const ex = side * 4.5 + 0.3;
    ctx.save();
    ctx.translate(ex, headY + 0.3);
    // белок
    ell(ctx, 0, 0, 2.7, 3.1, 0);
    ctx.fillStyle = "#fffaf2"; ctx.fill();
    // радужка
    ell(ctx, 0.2, 0.2, 1.8, 2.3, 0);
    ctx.fillStyle = side < 0 ? "#67cfdd" : "#67cfdd"; ctx.fill();
    // зрачок и блик
    fillEll(ctx, 0.3, 0.3, 1, 1.45, "#16394d");
    fillEll(ctx, -0.5, -0.8, 0.65, 0.8, "#ffffff");
    // верхнее веко
    ctx.beginPath(); ctx.moveTo(-3, -2.1); ctx.quadraticCurveTo(0, -3.7, 3, -2.1);
    ctx.strokeStyle = "#3a2c3e"; ctx.lineWidth = 1.2; ctx.stroke();
    ctx.restore();
  }
  // Брови и рот.
  ctx.beginPath(); ctx.moveTo(-7, headY - 4); ctx.lineTo(-3, headY - 4.7);
  ctx.moveTo(4, headY - 4.7); ctx.lineTo(8, headY - 4);
  ctx.strokeStyle = "#8c9bc8"; ctx.lineWidth = 1.1; ctx.stroke();
  ctx.beginPath(); ctx.moveTo(-1.7, headY + 5.5); ctx.quadraticCurveTo(0.5, headY + 6.8, 2.5, headY + 5.5);
  ctx.strokeStyle = "#8a4b52"; ctx.lineWidth = 1.15; ctx.stroke();

  // Передние пряди.
  ctx.beginPath();
  ctx.moveTo(-14.5, headY - 3);
  ctx.quadraticCurveTo(-15, headY - 13, -6, headY - 15.5);
  ctx.quadraticCurveTo(1, headY - 18, 8, headY - 14.5);
  ctx.quadraticCurveTo(14, headY - 11, 14.5, headY - 3);
  ctx.quadraticCurveTo(10, headY - 9, 5, headY - 7);
  ctx.quadraticCurveTo(4, headY - 10, 2.5, headY - 5.5);
  ctx.quadraticCurveTo(0.5, headY - 10, -2.5, headY - 6.5);
  ctx.quadraticCurveTo(-5, headY - 9.5, -6.6, headY - 5.6);
  ctx.quadraticCurveTo(-9.5, headY - 10, -14.5, headY - 3);
  ctx.closePath();
  const hairG = ctx.createLinearGradient(0, headY - 17, 0, headY + 3);
  hairG.addColorStop(0, "#f7faff"); hairG.addColorStop(0.6, "#e1e9ff"); hairG.addColorStop(1, "#b8c6ef");
  ctx.fillStyle = hairG; ctx.fill();
  ctx.strokeStyle = "#4a5585"; ctx.lineWidth = 1.5; ctx.stroke();
  // Ахоге.
  ctx.beginPath();
  ctx.moveTo(-2, headY - 16); ctx.quadraticCurveTo(-3, headY - 24, 3, headY - 26);
  ctx.quadraticCurveTo(1.5, headY - 20, 3.5, headY - 16);
  ctx.fillStyle = "#eaf1ff"; ctx.fill(); ctx.strokeStyle = "#4a5585"; ctx.lineWidth = 1.3; ctx.stroke();
  // Заколка-звезда.
  ctx.save();
  ctx.translate(10.5, headY - 8.5); ctx.rotate(0.2);
  ctx.fillStyle = "#ffe5a4"; ctx.strokeStyle = "#9b6933"; ctx.lineWidth = 1;
  ctx.beginPath();
  for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4, rr = i % 2 ? 1.2 : 3.3; ctx.lineTo(Math.cos(a) * rr, Math.sin(a) * rr); }
  ctx.closePath(); ctx.fill(); ctx.stroke();
  ctx.restore();
  ctx.restore(); // flip

  // Глаза-блики при касте.
  if (cast || (p.castAnim || 0) > 0) {
    ctx.globalAlpha = 0.45;
    fillEll(ctx, 0, -58, 10, 8, el.color);
    ctx.globalAlpha = 1;
  }

  ctx.restore();

  // Рука, творящая заклинание (в мировых координатах, в сторону прицела).
  if (p.firing || p.castAnim > 0 || p.ultActive) {
    const a = p.aim || 0;
    const sx = p.x + flip * -8, sy = p.y - 39 + bob;
    const hx = p.x + Math.cos(a) * 25, hy = p.y - 37 + Math.sin(a) * 16;
    ctx.save();
    ctx.lineCap = "round";
    ctx.beginPath(); ctx.moveTo(sx, sy); ctx.quadraticCurveTo((sx + hx) / 2, sy - 3, hx, hy);
    ctx.strokeStyle = "#0b1024"; ctx.lineWidth = 7.2; ctx.stroke();
    ctx.beginPath(); ctx.moveTo(sx, sy); ctx.quadraticCurveTo((sx + hx) / 2, sy - 3, hx, hy);
    ctx.strokeStyle = "#314887"; ctx.lineWidth = 4.8; ctx.stroke();
    fillEll(ctx, hx, hy, 4.4, 4.4, "#f2d6bc");
    ctx.strokeStyle = "#3d2a33"; ctx.lineWidth = 1.2; ctx.stroke();
    const pulse = 0.65 + Math.sin(time * 12) * 0.2;
    glowDot(ctx, hx, hy, 20, el.color, 0.65 * pulse);
    fillEll(ctx, hx, hy, 4.2, 4.2, el.core);
    fillEll(ctx, hx, hy, 2.2, 2.2, el.color);
    ctx.restore();
  }

  // Аура готовности «Зари».
  if ((p.resonance || 0) >= 100) {
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    const rr = 26 + Math.sin(time * 4) * 4;
    ctx.strokeStyle = "rgba(255,226,160," + (0.35 + Math.sin(time * 4) * 0.15).toFixed(2) + ")";
    ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.ellipse(p.x, p.y + 3, rr, rr * 0.4, 0, 0, TAU); ctx.stroke();
    for (let i = 0; i < 5; i++) {
      const a = time * 0.9 + i * TAU / 5;
      fillEll(ctx, p.x + Math.cos(a) * rr, p.y + 3 + Math.sin(a) * rr * 0.4, 1.7, 1.7, "rgba(255,231,168,0.8)");
    }
    ctx.restore();
  }
}

function drawScarf(ctx, p, time, speed) {
  const a = p.aim || 0;
  // Шарф тянется в сторону, противоположную движению/прицелу, и развевается.
  let dirX, dirY;
  if (speed > 30) {
    dirX = -(p.vx || 0); dirY = -(p.vy || 0);
  } else {
    dirX = -Math.cos(a) * 0.35 - 0.55; dirY = 0.55 - Math.sin(a) * 0.2;
  }
  const len = Math.hypot(dirX, dirY) || 1;
  dirX /= len; dirY /= len;
  const nx = p.x + (p.facing || 1) * -4, ny = p.y - 40;
  const wave = Math.sin(time * 6 + (p.walkPhase || 0)) * 5;
  const wave2 = Math.sin(time * 4.4 + 1.2) * 7;
  const lenPx = 30 + clamp(speed / 12, 0, 26);
  const endX = nx + dirX * lenPx + dirY * wave;
  const endY = ny + dirY * lenPx * 0.6 - 6 + wave2;
  const midX = nx + dirX * lenPx * 0.52 + dirY * wave * 0.8;
  const midY = ny + dirY * lenPx * 0.3 - 5 - wave2 * 0.4;
  ctx.save();
  ctx.lineCap = "round";
  for (const [w, col, alpha] of [[10, "#255c7c", 0.65], [6.5, "#6dd9f2", 0.95], [2, "#d1fbff", 0.8]]) {
    ctx.globalAlpha = alpha;
    ctx.beginPath(); ctx.moveTo(nx, ny);
    ctx.quadraticCurveTo(midX, midY, endX, endY);
    ctx.strokeStyle = col; ctx.lineWidth = w; ctx.stroke();
  }
  // Второй короткий конец.
  ctx.globalAlpha = 0.9;
  ctx.beginPath(); ctx.moveTo(nx + 2, ny + 2);
  ctx.quadraticCurveTo(nx + dirX * 16 - 4, ny + 10 + wave * 0.5, nx + dirX * 26 - 7, ny + 18 + wave2 * 0.4);
  ctx.strokeStyle = "#59c6df"; ctx.lineWidth = 5; ctx.stroke();
  ctx.restore();
}

/* ============================================================
   NPC
   ============================================================ */

export function drawNpc(ctx, n, time) {
  const bob = Math.sin(time * 1.4 + (n.seed || 0)) * 1.2;
  ctx.save();
  ctx.translate(n.x, n.y + bob);
  ctx.globalAlpha = 0.34; fillEll(ctx, 2, 5, 20, 8, "#060c18"); ctx.globalAlpha = 1;
  ctx.save();
  ctx.scale(n.flip || 1, 1);
  const pal = n.palette || { robe: "#3a5a7c", robeLight: "#577ca3", trim: "#e0b877", hair: "#e9e5df", skin: "#f0d5bd" };
  // Ноги.
  ctx.strokeStyle = "#1b1b2c"; ctx.lineWidth = 7; ctx.lineCap = "round";
  ctx.beginPath(); ctx.moveTo(-6, -18); ctx.lineTo(-6, -2); ctx.moveTo(6, -18); ctx.lineTo(6, -2); ctx.stroke();
  // Одежда.
  ctx.beginPath();
  ctx.moveTo(-15, -44); ctx.quadraticCurveTo(-20, -20, -17, -7);
  ctx.quadraticCurveTo(0, -2, 17, -7); ctx.quadraticCurveTo(20, -20, 15, -44);
  ctx.quadraticCurveTo(0, -50, -15, -44); ctx.closePath();
  const g = ctx.createLinearGradient(0, -48, 0, -4);
  g.addColorStop(0, pal.robeLight); g.addColorStop(0.5, pal.robe); g.addColorStop(1, "#101b34");
  ctx.fillStyle = g; ctx.fill(); ctx.strokeStyle = "#070d1c"; ctx.lineWidth = 2; ctx.stroke();
  // Пояс/жилет.
  ctx.fillStyle = pal.trim; ctx.fillRect(-14, -27, 28, 4);
  ctx.fillStyle = "#1c243e"; ctx.fillRect(-2, -28, 4, 6);
  // Рукава.
  ctx.beginPath(); ctx.moveTo(-13, -41); ctx.quadraticCurveTo(-22, -32, -20, -22);
  ctx.moveTo(13, -41); ctx.quadraticCurveTo(21, -33, 20, -24);
  ctx.strokeStyle = pal.robe; ctx.lineWidth = 8; ctx.stroke();
  ctx.strokeStyle = "#070d1c"; ctx.lineWidth = 1.4; ctx.stroke();
  // Голова.
  const headY = -57;
  fillEll(ctx, 0, headY + 2, 14, 14, pal.hair); ctx.strokeStyle = "#3b3447"; ctx.lineWidth = 1.5; ctx.stroke();
  ctx.beginPath(); ctx.ellipse(0.5, headY, 10, 11, 0, 0, TAU); ctx.fillStyle = pal.skin; ctx.fill();
  ctx.strokeStyle = "#4d333a"; ctx.lineWidth = 1.5; ctx.stroke();
  // Глаза.
  fillEll(ctx, -4.2, headY, 1.4, 1.8, "#2a2a3a"); fillEll(ctx, 4.6, headY, 1.4, 1.8, "#2a2a3a");
  ctx.beginPath(); ctx.moveTo(-2, headY + 5); ctx.quadraticCurveTo(0.2, headY + 6.2, 2.4, headY + 5); ctx.strokeStyle = "#8a4b52"; ctx.lineWidth = 1.1; ctx.stroke();
  // Волосы/причёска.
  if (n.style === "elder") {
    ctx.beginPath(); ctx.moveTo(-15, headY); ctx.quadraticCurveTo(-15, headY - 17, 0, headY - 17);
    ctx.quadraticCurveTo(15, headY - 17, 15, headY); ctx.quadraticCurveTo(10, headY - 8, 1, headY - 7);
    ctx.quadraticCurveTo(-8, headY - 8, -15, headY); ctx.fillStyle = "#eef2f7"; ctx.fill();
    ctx.strokeStyle = "#6d7389"; ctx.lineWidth = 1.4; ctx.stroke();
    // Борода.
    ctx.beginPath(); ctx.moveTo(-7, headY + 6); ctx.quadraticCurveTo(-5, headY + 24, 0, headY + 28);
    ctx.quadraticCurveTo(6, headY + 23, 8, headY + 6); ctx.quadraticCurveTo(0, headY + 12, -7, headY + 6);
    ctx.closePath(); ctx.fillStyle = "#f2f4f8"; ctx.fill(); ctx.strokeStyle = "#777c90"; ctx.lineWidth = 1.2; ctx.stroke();
    // Посох с фонарём.
    ctx.beginPath(); ctx.moveTo(24, 2); ctx.lineTo(22, -62); ctx.strokeStyle = "#2b1d12"; ctx.lineWidth = 5; ctx.stroke();
    ctx.beginPath(); ctx.moveTo(24, 2); ctx.lineTo(22, -62); ctx.strokeStyle = "#b9854b"; ctx.lineWidth = 2.5; ctx.stroke();
    ctx.beginPath(); ctx.arc(22, -68, 7, 0, TAU); ctx.strokeStyle = "#e7b765"; ctx.lineWidth = 2.3; ctx.stroke();
    glowDot(ctx, 22, -68, 22, "#ffd98a", 0.35);
    fillEll(ctx, 22, -68, 4, 4.6, "#ffe4a3");
  } else if (n.style === "merchant") {
    ctx.beginPath(); ctx.moveTo(-13, headY - 2); ctx.quadraticCurveTo(-14, headY - 17, 0, headY - 17);
    ctx.quadraticCurveTo(14, headY - 17, 13, headY - 3); ctx.quadraticCurveTo(5, headY - 10, -2, headY - 8);
    ctx.quadraticCurveTo(-8, headY - 8, -13, headY - 2); ctx.fillStyle = pal.hair; ctx.fill(); ctx.strokeStyle = "#3b3447"; ctx.lineWidth = 1.4; ctx.stroke();
    fillEll(ctx, 6, headY - 16, 6, 6, pal.hair); ctx.strokeStyle = "#3b3447"; ctx.lineWidth = 1.3; ctx.stroke();
    // Шаль.
    ctx.beginPath(); ctx.moveTo(-16, -44); ctx.quadraticCurveTo(-4, -38, 2, -41); ctx.quadraticCurveTo(10, -38, 16, -44);
    ctx.strokeStyle = "#c56f5f"; ctx.lineWidth = 5; ctx.lineCap = "round"; ctx.stroke();
    // Кошель.
    fillEll(ctx, -19, -22, 7, 7.5, "#8d5b3d"); ctx.strokeStyle = "#3a2117"; ctx.lineWidth = 1.4; ctx.stroke();
    fillEll(ctx, -19, -27, 4, 3, "#b37c52");
  } else if (n.style === "boy") {
    ctx.beginPath(); ctx.moveTo(-13, headY - 1); ctx.quadraticCurveTo(-13, headY - 16, 0, headY - 16);
    ctx.quadraticCurveTo(13, headY - 16, 13, headY - 2); ctx.quadraticCurveTo(5, headY - 9, 0, headY - 7);
    ctx.quadraticCurveTo(-7, headY - 9, -13, headY - 1); ctx.fillStyle = pal.hair; ctx.fill(); ctx.strokeStyle = "#3b3447"; ctx.lineWidth = 1.3; ctx.stroke();
    ctx.beginPath(); ctx.moveTo(2, headY - 15); ctx.quadraticCurveTo(6, headY - 23, 10, headY - 15); ctx.fillStyle = pal.hair; ctx.fill();
  } else {
    ctx.beginPath(); ctx.moveTo(-14, headY + 3); ctx.quadraticCurveTo(-17, headY - 16, 0, headY - 17);
    ctx.quadraticCurveTo(17, headY - 16, 14, headY + 3); ctx.quadraticCurveTo(12, headY + 17, 9, headY + 20);
    ctx.quadraticCurveTo(5, headY + 5, 0, headY + 3); ctx.quadraticCurveTo(-7, headY + 6, -9, headY + 20);
    ctx.quadraticCurveTo(-13, headY + 14, -14, headY + 3); ctx.closePath(); ctx.fillStyle = pal.hair; ctx.fill();
    ctx.strokeStyle = "#3b3447"; ctx.lineWidth = 1.4; ctx.stroke();
  }
  ctx.restore();
  ctx.restore();

  // Маркер задания/товара.
  const marker = n.marker;
  if (marker) {
    const my = n.y - (n.style === "elder" ? 104 : 92) + Math.sin(time * 2.2 + (n.seed || 0)) * 4;
    ctx.save();
    ctx.globalAlpha = 0.95;
    glowDot(ctx, n.x, my, 22, "#ffd98a", 0.35);
    ctx.fillStyle = "#ffe7a6"; ctx.strokeStyle = "#6d451d"; ctx.lineWidth = 1.3;
    ctx.save(); ctx.translate(n.x, my); ctx.rotate(Math.PI / 4);
    ctx.fillRect(-5.5, -5.5, 11, 11); ctx.strokeRect(-5.5, -5.5, 11, 11);
    ctx.restore();
    ctx.fillStyle = "#4c2b12"; ctx.font = "800 13px " + SERIF; ctx.textAlign = "center"; ctx.textBaseline = "middle";
    ctx.fillText(String(marker).slice(0, 1), n.x, my + 1);
    ctx.restore();
  }
}

/* ============================================================
   Дома Листвена
   ============================================================ */

export function drawHouse(ctx, b, time) {
  const w = b.w, depth = b.depth, roofH = b.roofH;
  const pal = b.palette || { wall: "#d9c9a8", wallShade: "#b8a480", roof: "#315d77", roofLight: "#5b8fab", trim: "#54392a", beam: "#4a3226", dusk: "#7f5a3b" };
  ctx.save();
  ctx.translate(b.x, b.y);
  // Тень.
  ctx.globalAlpha = 0.3;
  fillEll(ctx, 14, 6, w / 2 + 44, 26, "#070b15");
  ctx.globalAlpha = 1;

  // Дым из трубы.
  const chimneyX = w * 0.26;
  for (let i = 0; i < 4; i++) {
    const ph = (time * 0.17 + i * 0.23 + (b.seed || 0) * 0.1) % 1;
    const sx = chimneyX + 10 + Math.sin(time * 0.6 + i * 1.7) * 18 * ph;
    const sy = -depth - roofH * 0.55 - ph * 80;
    ctx.globalAlpha = 0.18 * (1 - ph);
    fillEll(ctx, sx, sy, 10 + ph * 18, 8 + ph * 12, "#d4def0");
  }
  ctx.globalAlpha = 1;

  // Стена.
  const top = -depth;
  const wallG = ctx.createLinearGradient(0, top, 0, 0);
  wallG.addColorStop(0, pal.wall); wallG.addColorStop(1, pal.wallShade);
  ctx.fillStyle = wallG;
  ctx.fillRect(-w / 2, top, w, depth);
  ctx.strokeStyle = "#241a17"; ctx.lineWidth = 2.4; ctx.strokeRect(-w / 2, top, w, depth);
  // Каменный цоколь.
  ctx.fillStyle = "#8c8579";
  ctx.fillRect(-w / 2 - 2, -18, w + 4, 18);
  ctx.strokeStyle = "#2d2926"; ctx.lineWidth = 1.9; ctx.strokeRect(-w / 2 - 2, -18, w + 4, 18);
  ctx.strokeStyle = "rgba(40,34,30,0.5)"; ctx.lineWidth = 1;
  for (let i = 1; i < 6; i++) ctx.strokeRect(-w / 2 + (i * w) / 6, -18, 12, 9);
  // Брус.
  ctx.fillStyle = pal.beam;
  ctx.fillRect(-w / 2 + 6, top + 4, 9, depth - 22);
  ctx.fillRect(w / 2 - 15, top + 4, 9, depth - 22);
  ctx.fillRect(-w / 2, top, w, 7);
  // Диагональные подпорки.
  ctx.strokeStyle = pal.beam; ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.moveTo(-w / 2 + 15, top + 7); ctx.lineTo(-w / 2 + 60, top + 50);
  ctx.moveTo(w / 2 - 15, top + 7); ctx.lineTo(w / 2 - 60, top + 50);
  ctx.stroke();

  // Дверь.
  const doorX = b.doorOffset === undefined ? 0 : b.doorOffset;
  ctx.save();
  ctx.translate(doorX, 0);
  ctx.beginPath();
  ctx.moveTo(-17, 0); ctx.lineTo(-17, -46); ctx.quadraticCurveTo(0, -64, 17, -46); ctx.lineTo(17, 0); ctx.closePath();
  const doorG = ctx.createLinearGradient(0, -58, 0, 0);
  doorG.addColorStop(0, "#6d4b30"); doorG.addColorStop(1, "#3a2518");
  ctx.fillStyle = doorG; ctx.fill();
  ctx.strokeStyle = "#1e120c"; ctx.lineWidth = 2.2; ctx.stroke();
  ctx.beginPath(); ctx.moveTo(0, -59); ctx.lineTo(0, 0); ctx.strokeStyle = "rgba(20,12,8,0.6)"; ctx.lineWidth = 1.4; ctx.stroke();
  fillEll(ctx, 8, -28, 2.4, 2.4, "#ffd98a");
  ctx.fillStyle = "#b9b0a0"; ctx.fillRect(-22, 0, 44, 5);
  ctx.fillRect(-26, 5, 52, 4);
  ctx.strokeStyle = "#312a25"; ctx.lineWidth = 1.3; ctx.strokeRect(-26, 5, 52, 4);
  ctx.restore();

  // Окна.
  for (const wside of b.windows || [-w * 0.29, w * 0.29]) {
    if (Math.abs(wside - doorX) < 40) continue;
    ctx.save();
    ctx.translate(wside, -depth * 0.52 - 4);
    // рама
    ctx.fillStyle = "#36251a"; ctx.fillRect(-18, -22, 36, 44);
    // стекло с тёплым светом
    const wg = ctx.createLinearGradient(0, -18, 0, 18);
    wg.addColorStop(0, "#ffe6ac"); wg.addColorStop(1, "#e9a55c");
    ctx.fillStyle = wg; ctx.fillRect(-14, -18, 28, 36);
    ctx.strokeStyle = "#2a1a11"; ctx.lineWidth = 2; ctx.strokeRect(-14, -18, 28, 36);
    ctx.beginPath(); ctx.moveTo(0, -18); ctx.lineTo(0, 18); ctx.moveTo(-14, 0); ctx.lineTo(14, 0);
    ctx.strokeStyle = "#3a2618"; ctx.lineWidth = 2.2; ctx.stroke();
    // цветочный ящик
    ctx.fillStyle = "#583b27"; ctx.fillRect(-18, 18, 36, 9);
    for (let i = 0; i < 5; i++) {
      fillEll(ctx, -14 + i * 7, 15 + Math.sin(i * 2.1) * 2, 3.4, 3.8, i % 2 ? "#ffd0da" : "#f6de9d");
      fillEll(ctx, -14 + i * 7, 17, 1.4, 1.4, "#5e8d52");
    }
    ctx.restore();
  }

  // Крыша.
  const eaveX = w / 2 + 25;
  const eaveY = top + 7;
  const peakY = top - roofH;
  ctx.beginPath();
  ctx.moveTo(-eaveX, eaveY + 4);
  ctx.quadraticCurveTo(-eaveX + 24, eaveY - 8, -w * 0.27, peakY + roofH * 0.55);
  ctx.quadraticCurveTo(-w * 0.1, peakY + 12, 0, peakY);
  ctx.quadraticCurveTo(w * 0.1, peakY + 12, w * 0.27, peakY + roofH * 0.55);
  ctx.quadraticCurveTo(eaveX - 24, eaveY - 8, eaveX, eaveY + 4);
  ctx.quadraticCurveTo(eaveX - 7, eaveY + 25, eaveX - 34, eaveY + 19);
  ctx.quadraticCurveTo(w * 0.22, eaveY + 5, 0, eaveY + 10);
  ctx.quadraticCurveTo(-w * 0.22, eaveY + 5, -eaveX + 34, eaveY + 19);
  ctx.quadraticCurveTo(-eaveX + 7, eaveY + 25, -eaveX, eaveY + 4);
  ctx.closePath();
  const roofG = ctx.createLinearGradient(0, peakY, 0, eaveY + 20);
  roofG.addColorStop(0, pal.roofLight); roofG.addColorStop(0.58, pal.roof); roofG.addColorStop(1, "#172936");
  ctx.fillStyle = roofG; ctx.fill();
  ctx.strokeStyle = "#0e1a22"; ctx.lineWidth = 3; ctx.stroke();
  // Черепица.
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(-eaveX + 12, eaveY + 3); ctx.quadraticCurveTo(-eaveX + 42, eaveY - 4, -w * 0.25, peakY + roofH * 0.58);
  ctx.quadraticCurveTo(-w * 0.08, peakY + 22, 0, peakY + 8); ctx.quadraticCurveTo(w * 0.08, peakY + 22, w * 0.25, peakY + roofH * 0.58);
  ctx.quadraticCurveTo(eaveX - 42, eaveY - 4, eaveX - 12, eaveY + 3);
  ctx.lineTo(eaveX - 20, eaveY + 14); ctx.lineTo(-eaveX + 20, eaveY + 14); ctx.closePath();
  ctx.clip();
  ctx.strokeStyle = "rgba(8,18,26,0.35)"; ctx.lineWidth = 1.4;
  for (let ly = peakY + 24; ly < eaveY + 10; ly += 14) {
    ctx.beginPath(); ctx.moveTo(-eaveX, ly); ctx.quadraticCurveTo(0, ly + 8, eaveX, ly); ctx.stroke();
  }
  for (let lx = -eaveX; lx < eaveX; lx += 22) {
    ctx.beginPath(); ctx.moveTo(lx, peakY + 10); ctx.lineTo(lx * 1.15, eaveY + 20); ctx.stroke();
  }
  ctx.restore();
  // Конёк.
  ctx.beginPath(); ctx.moveTo(-w * 0.3, peakY + roofH * 0.55); ctx.quadraticCurveTo(-w * 0.1, peakY + 11, 0, peakY);
  ctx.quadraticCurveTo(w * 0.1, peakY + 11, w * 0.3, peakY + roofH * 0.55);
  ctx.strokeStyle = "rgba(255,236,186,0.6)"; ctx.lineWidth = 3.2; ctx.stroke();
  ctx.strokeStyle = "rgba(9,18,26,0.9)"; ctx.lineWidth = 1.2; ctx.stroke();
  // Флюгер/конёк.
  ctx.beginPath(); ctx.moveTo(0, peakY); ctx.lineTo(0, peakY - 30);
  ctx.strokeStyle = "#2e2118"; ctx.lineWidth = 3; ctx.stroke();
  ctx.beginPath(); ctx.arc(0, peakY - 37, 8, 0, TAU); ctx.strokeStyle = "#e8bf75"; ctx.lineWidth = 2.2; ctx.stroke();
  ctx.beginPath(); ctx.moveTo(-7, peakY - 37); ctx.lineTo(7, peakY - 37); ctx.stroke();
  // Труба.
  ctx.fillStyle = "#6f5c4e"; ctx.fillRect(chimneyX, peakY + 32, 22, 58);
  ctx.strokeStyle = "#241c18"; ctx.lineWidth = 2; ctx.strokeRect(chimneyX, peakY + 32, 22, 58);
  ctx.fillStyle = "#4d3e34"; ctx.fillRect(chimneyX - 4, peakY + 26, 30, 10);
  ctx.strokeRect(chimneyX - 4, peakY + 26, 30, 10);
  // Фонарь у двери.
  ctx.save();
  ctx.translate(doorX + 28, -39);
  glowDot(ctx, 0, 0, 34, "#ffd98a", 0.38);
  ctx.fillStyle = "#2d2118"; ctx.fillRect(-5, -8, 10, 16);
  ctx.fillStyle = "#ffe1a1"; ctx.fillRect(-3, -5, 6, 10);
  ctx.strokeStyle = "#2b1c12"; ctx.lineWidth = 1.2; ctx.strokeRect(-5, -8, 10, 16);
  ctx.beginPath(); ctx.moveTo(0, -8); ctx.lineTo(0, -16); ctx.stroke();
  ctx.restore();

  // Вывеска/знамя.
  if (b.sign === "shop") {
    ctx.save();
    ctx.translate(doorX + w * 0.32, -depth * 0.72);
    ctx.strokeStyle = "#2b1e15"; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(-20, -8); ctx.lineTo(24, -8); ctx.stroke();
    ctx.fillStyle = "#53301f"; ctx.fillRect(-14, -8, 28, 26);
    ctx.strokeStyle = "#d7a96a"; ctx.lineWidth = 1.5; ctx.strokeRect(-14, -8, 28, 26);
    ctx.fillStyle = "#ffd88a"; ctx.beginPath(); ctx.arc(0, 4, 5, Math.PI, 0); ctx.lineTo(4, 14); ctx.lineTo(-4, 14); ctx.closePath(); ctx.fill();
    ctx.restore();
  } else if (b.sign === "hall") {
    for (const side of [-1, 1]) {
      ctx.save();
      ctx.translate(side * (w * 0.33), -depth - 8);
      ctx.fillStyle = "#2d3e7a"; ctx.beginPath();
      ctx.moveTo(-11, 0); ctx.lineTo(11, 0); ctx.lineTo(11, 48); ctx.lineTo(0, 58); ctx.lineTo(-11, 48); ctx.closePath();
      ctx.fill(); ctx.strokeStyle = "#f0cc86"; ctx.lineWidth = 1.6; ctx.stroke();
      ctx.beginPath();
      for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4, rr = i % 2 ? 2.6 : 6.5; ctx.lineTo(Math.cos(a) * rr, 22 + Math.sin(a) * rr); }
      ctx.closePath(); ctx.fillStyle = "#ffe6a8"; ctx.fill();
      ctx.restore();
    }
  }
  ctx.restore();
}

/* ============================================================
   Древо Зари в центре Листвена
   ============================================================ */

export function drawDawnTree(ctx, x, y, time) {
  ctx.save();
  ctx.translate(x, y);
  ctx.globalAlpha = 0.35; fillEll(ctx, 10, 6, 95, 26, "#07110e"); ctx.globalAlpha = 1;
  // Свет у корней.
  ctx.save(); ctx.globalCompositeOperation = "lighter";
  glowDot(ctx, 0, -40, 170, "rgba(255,215,130,0.13)", 0.5);
  ctx.restore();
  // Ствол.
  const g = ctx.createLinearGradient(-30, 0, 30, -190);
  g.addColorStop(0, "#4b3328"); g.addColorStop(0.5, "#6e4c35"); g.addColorStop(1, "#8a6540");
  ctx.beginPath();
  ctx.moveTo(-28, 0); ctx.bezierCurveTo(-20, -58, -27, -108, -17, -162);
  ctx.bezierCurveTo(-11, -195, 9, -195, 20, -160);
  ctx.bezierCurveTo(30, -106, 18, -58, 34, 0);
  ctx.quadraticCurveTo(4, 10, -28, 0); ctx.closePath();
  ctx.fillStyle = g; ctx.fill(); ctx.strokeStyle = "#170f0c"; ctx.lineWidth = 3.4; ctx.stroke();
  // Борозды коры.
  ctx.strokeStyle = "rgba(36,22,15,0.65)"; ctx.lineWidth = 2;
  for (const off of [-13, -2, 11]) {
    ctx.beginPath(); ctx.moveTo(off, -6); ctx.bezierCurveTo(off - 6, -55, off + 7, -112, off + 2, -160); ctx.stroke();
  }
  ctx.strokeStyle = "rgba(255,225,170,0.28)"; ctx.lineWidth = 2.2;
  ctx.beginPath(); ctx.moveTo(-4, -12); ctx.bezierCurveTo(-8, -70, 6, -120, 2, -164); ctx.stroke();
  // Светящиеся жилы.
  ctx.strokeStyle = "rgba(255,224,145,0.65)"; ctx.lineWidth = 1.6;
  ctx.beginPath(); ctx.moveTo(4, -4); ctx.bezierCurveTo(-3, -62, 12, -122, 5, -170); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(-15, -4); ctx.bezierCurveTo(-11, -50, -20, -86, -14, -130); ctx.stroke();

  // Ветви, уходящие в крону.
  ctx.strokeStyle = "#4b3328"; ctx.lineCap = "round";
  for (const [sx, sy, ex, ey, lw] of [[-8, -125, -86, -174, 15], [9, -130, 88, -170, 15], [-5, -155, -48, -218, 11], [6, -156, 52, -222, 11]]) {
    ctx.lineWidth = lw; ctx.beginPath(); ctx.moveTo(sx, sy); ctx.quadraticCurveTo((sx + ex) / 2, sy - 28, ex, ey); ctx.stroke();
    ctx.strokeStyle = "#97734a"; ctx.lineWidth = lw * 0.32; ctx.stroke(); ctx.strokeStyle = "#4b3328";
  }
  // Крона: многослойные облака из листвы.
  const sway = Math.sin(time * 0.7) * 4;
  const blobs = [
    [-98 + sway, -166, 67, 48], [92 + sway, -168, 69, 49], [-38 + sway, -214, 79, 58],
    [48 + sway, -210, 74, 55], [4 + sway, -244, 65, 50], [-132 + sway, -208, 47, 38],
    [128 + sway, -204, 45, 36], [-68 + sway, -236, 44, 37], [72 + sway, -242, 43, 36],
  ];
  ctx.fillStyle = "#1d3b2e";
  for (const [bx, by, brx, bry] of blobs) { fillEll(ctx, bx, by, brx + 4, bry + 4, "#1d3b2e"); }
  for (let i = 0; i < blobs.length; i++) {
    const [bx, by, brx, bry] = blobs[i];
    const lg = ctx.createLinearGradient(bx - brx, by - bry, bx + brx, by + bry);
    lg.addColorStop(0, i % 2 ? "#8bb562" : "#6e9c55"); lg.addColorStop(0.55, "#4c8050"); lg.addColorStop(1, "#28503e");
    fillEll(ctx, bx, by, brx, bry, lg);
  }
  for (let i = 0; i < blobs.length; i++) {
    const [bx, by, brx, bry] = blobs[i];
    ctx.globalAlpha = 0.7;
    fillEll(ctx, bx - brx * 0.25, by - bry * 0.3, brx * 0.55, bry * 0.42, i % 3 ? "#b6d783" : "#d4e99b", -0.4);
  }
  ctx.globalAlpha = 1;
  // Золотые плоды-звёзды.
  for (let i = 0; i < 14; i++) {
    const a = i * 2.4 + sway * 0.03;
    const px = Math.cos(a) * (72 + (i % 4) * 11), py = -208 + Math.sin(a * 1.3) * 42;
    glowDot(ctx, px, py, 12, "#ffe6a3", 0.32 + Math.sin(time * 2 + i) * 0.1);
    ctx.save(); ctx.translate(px, py); ctx.rotate(a * 0.4 + time * 0.15); ctx.fillStyle = "#ffecba";
    ctx.beginPath();
    for (let k = 0; k < 8; k++) { const aa = k * Math.PI / 4, rr = k % 2 ? 1.3 : 4.2; ctx.lineTo(Math.cos(aa) * rr, Math.sin(aa) * rr); }
    ctx.closePath(); ctx.fill(); ctx.restore();
  }
  // Свисающие огоньки.
  for (let i = 0; i < 6; i++) {
    const lx = -96 + i * 38 + Math.sin(time * 0.8 + i) * 4;
    const ly = -148 + (i % 2) * 18 + Math.sin(time * 1.6 + i * 1.4) * 4;
    ctx.beginPath(); ctx.moveTo(lx, ly - 18); ctx.lineTo(lx, ly - 2); ctx.strokeStyle = "rgba(65,45,30,0.8)"; ctx.lineWidth = 1.3; ctx.stroke();
    glowDot(ctx, lx, ly + 4, 20, "#ffd98a", 0.4);
    fillEll(ctx, lx, ly + 4, 4.6, 5.8, "#ffe2a2");
    ctx.strokeStyle = "#9a6a39"; ctx.lineWidth = 1.1; ctx.stroke();
  }
  // Цветы у корней.
  for (let i = 0; i < 10; i++) {
    const a = i * 1.7, r = 34 + (i % 3) * 13;
    fillEll(ctx, Math.cos(a) * r, 4 + Math.sin(a) * r * 0.25, 3.4, 2.4, i % 2 ? "#ffe6b0" : "#ffd2df");
  }
  ctx.restore();
}

/* ============================================================
   Обелиски, святилища, врата
   ============================================================ */

export function drawWaystone(ctx, w, time) {
  const lit = w.active;
  const color = lit ? "#8fe6ff" : "#5a607e";
  ctx.save();
  ctx.translate(w.x, w.y);
  ctx.globalAlpha = 0.32; fillEll(ctx, 5, 4, 36, 13, "#050914"); ctx.globalAlpha = 1;
  // Круглая база.
  fillEll(ctx, 0, 0, 32, 12, "#2b2f47"); ctx.strokeStyle = "#0c0f1c"; ctx.lineWidth = 2; ctx.stroke();
  fillEll(ctx, 0, -4, 26, 9, "#3d4364"); ctx.strokeStyle = "rgba(255,230,180,0.25)"; ctx.lineWidth = 1.2; ctx.stroke();
  // Обелиск.
  ctx.beginPath();
  ctx.moveTo(-15, -6); ctx.lineTo(-11, -76); ctx.lineTo(0, -92); ctx.lineTo(11, -76); ctx.lineTo(15, -6); ctx.closePath();
  const g = ctx.createLinearGradient(-15, -80, 15, 0);
  g.addColorStop(0, lit ? "#5a6e9e" : "#4c506d"); g.addColorStop(1, "#1a2037");
  ctx.fillStyle = g; ctx.fill(); ctx.strokeStyle = "#080d1a"; ctx.lineWidth = 2.3; ctx.stroke();
  ctx.beginPath(); ctx.moveTo(0, -92); ctx.lineTo(0, -6); ctx.strokeStyle = "rgba(8,13,26,0.55)"; ctx.lineWidth = 1.4; ctx.stroke();
  // Светящиеся руны.
  ctx.save();
  ctx.strokeStyle = color; ctx.lineWidth = 1.7; ctx.lineCap = "round"; ctx.globalAlpha = lit ? 0.9 : 0.32;
  const runes = [[-4, -28, 4, -34, -4, -40], [4, -48, -3, -54, 4, -62], [-4, -66, 4, -71, -2, -78]];
  for (const [x1, y1, x2, y2, x3, y3] of runes) {
    ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.lineTo(x3, y3); ctx.stroke();
  }
  ctx.restore();
  // Кристалл над обелиском.
  const bob = Math.sin(time * 1.8 + (w.seed || 0)) * 4;
  const cy = -112 + bob;
  if (lit) glowDot(ctx, 0, cy, 48, color, 0.35);
  ctx.save();
  ctx.translate(0, cy); ctx.rotate(time * 0.35 + (w.seed || 0));
  ctx.beginPath(); ctx.moveTo(0, -15); ctx.lineTo(10, 0); ctx.lineTo(0, 16); ctx.lineTo(-10, 0); ctx.closePath();
  const cg = ctx.createLinearGradient(-10, -15, 10, 16);
  cg.addColorStop(0, lit ? "#e7fbff" : "#7e87a6"); cg.addColorStop(0.45, lit ? "#8fe6ff" : "#5a607e"); cg.addColorStop(1, lit ? "#367aa8" : "#2e334d");
  ctx.fillStyle = cg; ctx.fill(); ctx.strokeStyle = "#0a1526"; ctx.lineWidth = 1.7; ctx.stroke();
  ctx.beginPath(); ctx.moveTo(0, -15); ctx.lineTo(0, 16); ctx.moveTo(-10, 0); ctx.lineTo(10, 0);
  ctx.strokeStyle = "rgba(255,255,255,0.4)"; ctx.lineWidth = 1; ctx.stroke();
  ctx.restore();
  if (lit) {
    // Луч.
    ctx.save(); ctx.globalCompositeOperation = "lighter";
    const bg = ctx.createLinearGradient(0, cy - 20, 0, cy - 260);
    bg.addColorStop(0, "rgba(143,230,255,0.28)"); bg.addColorStop(1, "rgba(143,230,255,0)");
    ctx.fillStyle = bg; ctx.beginPath(); ctx.moveTo(-9, cy - 5); ctx.lineTo(-28, cy - 250); ctx.lineTo(28, cy - 250); ctx.lineTo(9, cy - 5); ctx.closePath(); ctx.fill();
    ctx.restore();
  }
  ctx.restore();
}

export function drawShrineCrystal(ctx, s, time, claimed) {
  const el = ELEMENTS[s.element] || ELEMENTS.fire;
  ctx.save();
  ctx.translate(s.x, s.y);
  // Пьедестал.
  ctx.globalAlpha = 0.34; fillEll(ctx, 6, 8, 68, 24, "#050912"); ctx.globalAlpha = 1;
  fillEll(ctx, 0, 6, 66, 23, "#1a2038"); ctx.strokeStyle = "#070c1a"; ctx.lineWidth = 3; ctx.stroke();
  fillEll(ctx, 0, 0, 52, 17, "#2b3356"); ctx.strokeStyle = el.color; ctx.globalAlpha = claimed ? 0.8 : 0.35; ctx.lineWidth = 2; ctx.stroke(); ctx.globalAlpha = 1;
  ctx.fillStyle = "#131a30"; ctx.beginPath();
  ctx.moveTo(-34, -4); ctx.lineTo(-26, -34); ctx.lineTo(26, -34); ctx.lineTo(34, -4); ctx.quadraticCurveTo(0, 12, -34, -4); ctx.closePath();
  ctx.fill(); ctx.strokeStyle = "#070c1a"; ctx.lineWidth = 2.2; ctx.stroke();
  // Руны на пьедестале.
  ctx.strokeStyle = el.color; ctx.globalAlpha = claimed ? 0.85 : 0.35; ctx.lineWidth = 1.7;
  for (const x of [-16, 0, 16]) {
    ctx.beginPath(); ctx.moveTo(x, -25); ctx.lineTo(x + 4, -18); ctx.lineTo(x - 2, -11); ctx.stroke();
  }
  ctx.globalAlpha = 1;
  // Луч вверх.
  const beamA = claimed ? 0.45 : 0.14;
  ctx.save(); ctx.globalCompositeOperation = "lighter";
  const bob = Math.sin(time * 1.5 + (s.seed || 0)) * 6;
  const cy = -108 + bob;
  const bg = ctx.createLinearGradient(0, cy - 20, 0, cy - 520);
  bg.addColorStop(0, hexToRgba(el.color, beamA)); bg.addColorStop(0.45, hexToRgba(el.color, beamA * 0.35)); bg.addColorStop(1, hexToRgba(el.color, 0));
  ctx.fillStyle = bg;
  ctx.beginPath(); ctx.moveTo(-16, cy); ctx.lineTo(-44, cy - 520); ctx.lineTo(44, cy - 520); ctx.lineTo(16, cy); ctx.closePath(); ctx.fill();
  ctx.restore();
  // Парящие осколки.
  const orbitR = 36;
  for (let i = 0; i < 5; i++) {
    const a = time * 0.55 + i * TAU / 5;
    const ox = Math.cos(a) * orbitR, oy = -80 + Math.sin(a) * 12 + Math.sin(time * 0.9 + i) * 4;
    ctx.save(); ctx.translate(ox, oy); ctx.rotate(a);
    ctx.fillStyle = hexToRgba(el.color, claimed ? 0.9 : 0.55);
    ctx.beginPath(); ctx.moveTo(0, -7); ctx.lineTo(5, 0); ctx.lineTo(0, 8); ctx.lineTo(-5, 0); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = "rgba(10,15,30,0.7)"; ctx.lineWidth = 1.2; ctx.stroke();
    ctx.restore();
  }
  // Главный кристалл.
  if (claimed) glowDot(ctx, 0, cy, 90, el.color, 0.32);
  ctx.save(); ctx.translate(0, cy); ctx.rotate(Math.sin(time * 0.5) * 0.08);
  ctx.beginPath();
  ctx.moveTo(0, -46); ctx.lineTo(26, -12); ctx.lineTo(15, 30); ctx.lineTo(0, 44); ctx.lineTo(-15, 30); ctx.lineTo(-26, -12); ctx.closePath();
  const cg = ctx.createLinearGradient(-26, -46, 22, 44);
  cg.addColorStop(0, claimed ? "#ffffff" : "#a8b4cc"); cg.addColorStop(0.35, claimed ? el.core : "#72809e"); cg.addColorStop(0.7, claimed ? el.color : "#4a5674"); cg.addColorStop(1, claimed ? el.dark : "#2c354d");
  ctx.fillStyle = cg; ctx.fill(); ctx.strokeStyle = "#081021"; ctx.lineWidth = 2.6; ctx.stroke();
  ctx.beginPath(); ctx.moveTo(0, -46); ctx.lineTo(0, 44); ctx.moveTo(-26, -12); ctx.lineTo(26, -12); ctx.moveTo(0, -46); ctx.lineTo(15, 30); ctx.moveTo(0, -46); ctx.lineTo(-15, 30);
  ctx.strokeStyle = "rgba(255,255,255,0.42)"; ctx.lineWidth = 1.2; ctx.stroke();
  ctx.restore();
  ctx.restore();

  // Маркер неззабранной Искры.
  if (!claimed) {
    const my = s.y - 190 + Math.sin(time * 2.2) * 4;
    textWithOutline(ctx, s.title, s.x, my, 17, "#fff0d2", "rgba(5,9,20,0.88)");
  }
}

export function drawGate(ctx, g, time) {
  const x = g.x, y = g.y, active = g.active;
  ctx.save();
  ctx.translate(x, y);
  // Тень.
  ctx.globalAlpha = 0.36; fillEll(ctx, 12, 7, 270, 38, "#040711"); ctx.globalAlpha = 1;
  // Лестница.
  for (let i = 0; i < 3; i++) {
    ctx.fillStyle = i % 2 ? "#323754" : "#282d48";
    ctx.fillRect(-250 - i * 16, -12 - i * 10, 500 + i * 32, 12);
    ctx.strokeStyle = "#0b0f1e"; ctx.lineWidth = 1.8; ctx.strokeRect(-250 - i * 16, -12 - i * 10, 500 + i * 32, 12);
  }
  const pillarG = ctx.createLinearGradient(0, -330, 0, 0);
  pillarG.addColorStop(0, active ? "#6d7ca7" : "#4b506c"); pillarG.addColorStop(0.5, "#2b3150"); pillarG.addColorStop(1, "#121729");
  const gold = active ? "#ffe2a3" : "#7d7466";
  // Руины-колонны.
  for (const side of [-1, 1]) {
    ctx.save();
    ctx.translate(side * 214, -18);
    ctx.beginPath();
    ctx.moveTo(-38, 0); ctx.lineTo(-30, -262); ctx.lineTo(30, -262); ctx.lineTo(38, 0); ctx.closePath();
    ctx.fillStyle = pillarG; ctx.fill(); ctx.strokeStyle = "#070b17"; ctx.lineWidth = 3; ctx.stroke();
    ctx.fillStyle = "#3b4264"; ctx.fillRect(-46, -272, 92, 24); ctx.strokeStyle = "#070b17"; ctx.lineWidth = 2.4; ctx.strokeRect(-46, -272, 92, 24);
    ctx.fillRect(-44, -12, 88, 16); ctx.strokeRect(-44, -12, 88, 16);
    // руны
    ctx.strokeStyle = hexToRgba(gold, active ? 0.85 : 0.35); ctx.lineWidth = 2.6; ctx.lineCap = "round";
    for (let i = 0; i < 5; i++) {
      const yy = -238 + i * 44;
      ctx.beginPath(); ctx.moveTo(-10, yy); ctx.lineTo(0, yy - 12); ctx.lineTo(10, yy); ctx.lineTo(0, yy + 10); ctx.stroke();
    }
    // Осколки наверху.
    ctx.fillStyle = hexToRgba(gold, active ? 0.8 : 0.4);
    ctx.beginPath(); ctx.moveTo(0, -298); ctx.lineTo(13, -278); ctx.lineTo(2, -262); ctx.lineTo(-10, -280); ctx.closePath(); ctx.fill();
    ctx.restore();
  }
  // Арка.
  ctx.beginPath();
  ctx.moveTo(-214, -290);
  ctx.quadraticCurveTo(-180, -430, 0, -444);
  ctx.quadraticCurveTo(180, -430, 214, -290);
  ctx.strokeStyle = "#0a0e1d"; ctx.lineWidth = 38; ctx.lineCap = "round"; ctx.stroke();
  ctx.strokeStyle = active ? "#52618d" : "#373c58"; ctx.lineWidth = 29; ctx.stroke();
  ctx.strokeStyle = "rgba(255,255,255,0.12)"; ctx.lineWidth = 4; ctx.stroke();
  // Руны на арке.
  ctx.strokeStyle = hexToRgba(gold, active ? 0.75 : 0.3); ctx.lineWidth = 2.4;
  for (let i = -3; i <= 3; i++) {
    const t = i / 4;
    const px = t * 188;
    const py = -444 + Math.pow(Math.abs(t), 1.55) * 150;
    ctx.beginPath(); ctx.moveTo(px - 6, py); ctx.lineTo(px, py + 10); ctx.lineTo(px + 6, py); ctx.stroke();
  }
  // Портал.
  ctx.save();
  ctx.translate(0, -258);
  const portalR = 106;
  ctx.beginPath(); ctx.arc(0, 0, portalR, 0, TAU);
  if (active) {
    const pg = ctx.createRadialGradient(0, -10, 8, 0, 0, portalR);
    pg.addColorStop(0, "rgba(255,238,190,0.95)"); pg.addColorStop(0.3, "rgba(255,196,116,0.7)"); pg.addColorStop(0.72, "rgba(102,90,190,0.55)"); pg.addColorStop(1, "rgba(20,25,60,0.85)");
    ctx.fillStyle = pg; ctx.fill();
    glowDot(ctx, 0, 0, 160, "#ffd58a", 0.25);
    ctx.save(); ctx.globalCompositeOperation = "lighter"; ctx.translate(0, 0); ctx.rotate(time * 0.25);
    for (let i = 0; i < 7; i++) {
      ctx.rotate(TAU / 7);
      ctx.beginPath(); ctx.ellipse(64, 0, 34, 9, 0, 0, TAU);
      ctx.fillStyle = "rgba(255,232,178,0.15)"; ctx.fill();
    }
    ctx.restore();
    // Плавающие искры.
    for (let i = 0; i < 12; i++) {
      const a = i * 1.7 + time * 0.4;
      const rr = 40 + (i % 4) * 16;
      glowDot(ctx, Math.cos(a) * rr, Math.sin(a * 1.2) * rr * 0.8, 8, i % 2 ? "#fff0bf" : "#b79bff", 0.6);
    }
    // Спираль.
    ctx.strokeStyle = "rgba(255,244,214,0.35)"; ctx.lineWidth = 2;
    ctx.beginPath();
    for (let a = 0; a < 7; a += 0.16) {
      const rr = 10 + a * 12;
      ctx.lineTo(Math.cos(a + time * 0.3) * rr, Math.sin(a + time * 0.3) * rr);
    }
    ctx.stroke();
  } else {
    const pg = ctx.createRadialGradient(0, -10, 8, 0, 0, portalR);
    pg.addColorStop(0, "rgba(70,83,126,0.3)"); pg.addColorStop(0.7, "rgba(25,31,58,0.55)"); pg.addColorStop(1, "rgba(8,12,28,0.9)");
    ctx.fillStyle = pg; ctx.fill();
  }
  ctx.strokeStyle = active ? "#e9c27d" : "#4b4d67"; ctx.lineWidth = 7; ctx.stroke();
  ctx.strokeStyle = "#0a0e1c"; ctx.lineWidth = 2.4; ctx.stroke();
  ctx.restore();
  // Парящие обломки.
  for (let i = 0; i < 9; i++) {
    const a = i * 0.73 + 0.2, rr = 300 + (i % 3) * 42;
    const px = Math.cos(a) * rr, py = -210 + Math.sin(a) * rr * 0.44 + Math.sin(time * 0.7 + i) * 7;
    ctx.save(); ctx.translate(px, py); ctx.rotate(time * 0.1 + i);
    ctx.fillStyle = active ? "rgba(120,137,180,0.9)" : "rgba(59,63,88,0.9)";
    ctx.beginPath(); ctx.moveTo(-12, 5); ctx.lineTo(4, -11); ctx.lineTo(14, -2); ctx.lineTo(-2, 10); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = "rgba(8,12,25,0.7)"; ctx.lineWidth = 1.3; ctx.stroke(); ctx.restore();
  }
  ctx.restore();
}

export function drawPillar(ctx, p, time) {
  ctx.save(); ctx.translate(p.x, p.y);
  ctx.globalAlpha = 0.28; fillEll(ctx, 4, 4, 34 * p.s, 11 * p.s, "#050810"); ctx.globalAlpha = 1;
  const h = (p.h || 110) * p.s, w = 22 * p.s;
  ctx.fillStyle = "#2e3551"; ctx.fillRect(-w * 1.3, -10, w * 2.6, 16);
  ctx.strokeStyle = "#090d1a"; ctx.lineWidth = 2; ctx.strokeRect(-w * 1.3, -10, w * 2.6, 16);
  const g = ctx.createLinearGradient(-w, -h, w, 0); g.addColorStop(0, "#59648a"); g.addColorStop(1, "#1c223a");
  ctx.beginPath(); ctx.moveTo(-w, 4); ctx.lineTo(-w * 0.86, -h); ctx.lineTo(w * 0.9, -h + 6); ctx.lineTo(w, 4); ctx.closePath();
  ctx.fillStyle = g; ctx.fill(); ctx.strokeStyle = "#090d1a"; ctx.lineWidth = 2.2; ctx.stroke();
  if (p.broken) {
    ctx.fillStyle = "#11182c"; ctx.beginPath(); ctx.moveTo(-w * 0.86, -h); ctx.lineTo(-2, -h + 24); ctx.lineTo(w * 0.8, -h + 12); ctx.lineTo(w * 0.9, -h + 6); ctx.closePath(); ctx.fill();
  }
  ctx.strokeStyle = "rgba(255,224,160,0.35)"; ctx.lineWidth = 1.4;
  ctx.beginPath(); ctx.moveTo(-w * 0.3, -h * 0.2); ctx.lineTo(w * 0.3, -h * 0.38); ctx.lineTo(-w * 0.2, -h * 0.6); ctx.stroke();
  ctx.restore();
}

/* ============================================================
   Сундуки, стелы, лагерные костры
   ============================================================ */

export function drawChest(ctx, c, time) {
  ctx.save();
  ctx.translate(c.x, c.y);
  const pulse = 0.5 + Math.sin(time * 2.4 + (c.seed || 0)) * 0.2;
  if (!c.opened) {
    ctx.globalCompositeOperation = "lighter";
    glowDot(ctx, 0, -18, 45, "#ffd47d", 0.18 + pulse * 0.1);
    ctx.globalCompositeOperation = "source-over";
  }
  ctx.globalAlpha = 0.3; fillEll(ctx, 4, 4, 28, 9, "#050912"); ctx.globalAlpha = 1;
  // Корпус.
  ctx.fillStyle = "#6b4529"; ctx.strokeStyle = "#2a170e"; ctx.lineWidth = 2.2;
  ctx.beginPath(); ctx.roundRect(-22, -26, 44, 24, 4); ctx.fill(); ctx.stroke();
  ctx.fillStyle = "rgba(0,0,0,0.2)"; ctx.fillRect(-22, -13, 44, 4);
  // Крышка.
  if (c.opened) {
    ctx.save(); ctx.translate(0, -26); ctx.rotate(-0.95);
    ctx.fillStyle = "#7d5333"; ctx.strokeStyle = "#2a170e"; ctx.lineWidth = 2.2;
    ctx.beginPath(); ctx.roundRect(-23, -14, 46, 17, 5); ctx.fill(); ctx.stroke();
    ctx.restore();
    // Внутренний свет.
    ctx.save(); ctx.globalCompositeOperation = "lighter";
    glowDot(ctx, 0, -24, 34, "#ffe7a8", 0.55 + Math.sin(time * 3) * 0.12);
    ctx.restore();
    ctx.fillStyle = "#2a1810"; ctx.fillRect(-19, -23, 38, 4);
  } else {
    ctx.beginPath(); ctx.roundRect(-23, -39, 46, 16, 7); ctx.fillStyle = "#7d5333"; ctx.fill(); ctx.stroke();
    ctx.strokeStyle = "#3d2617"; ctx.lineWidth = 1.4; ctx.beginPath(); ctx.moveTo(-19, -30); ctx.lineTo(19, -30); ctx.stroke();
  }
  // Золотые полосы и замок.
  ctx.strokeStyle = "#e5b96f"; ctx.lineWidth = 3;
  ctx.beginPath(); ctx.moveTo(-15, -25); ctx.lineTo(-15, -4); ctx.moveTo(15, -25); ctx.lineTo(15, -4); ctx.stroke();
  ctx.fillStyle = "#f5d38e"; ctx.strokeStyle = "#4b2e14"; ctx.lineWidth = 1.2;
  ctx.beginPath(); ctx.roundRect(-5, -29, 10, 11, 2); ctx.fill(); ctx.stroke();
  if (!c.opened) {
    for (let i = 0; i < 3; i++) {
      const a = time * 0.8 + i * 2.1;
      glowDot(ctx, Math.cos(a) * 26, -38 - i * 7 + Math.sin(time * 2 + i) * 4, 7, "#ffe7a8", 0.5);
    }
  }
  ctx.restore();
}

export function drawLoreStele(ctx, l, time, read) {
  ctx.save(); ctx.translate(l.x, l.y);
  ctx.globalAlpha = 0.3; fillEll(ctx, 4, 4, 33, 11, "#050912"); ctx.globalAlpha = 1;
  // Каменная плита.
  ctx.beginPath(); ctx.moveTo(-25, 2); ctx.bezierCurveTo(-23, -38, -29, -78, -16, -98);
  ctx.quadraticCurveTo(0, -112, 16, -98); ctx.bezierCurveTo(29, -78, 23, -38, 25, 2);
  ctx.quadraticCurveTo(0, 10, -25, 2); ctx.closePath();
  const g = ctx.createLinearGradient(-25, -100, 25, 4);
  g.addColorStop(0, "#5c6386"); g.addColorStop(0.5, "#373e5f"); g.addColorStop(1, "#1b2039");
  ctx.fillStyle = g; ctx.fill(); ctx.strokeStyle = "#080c19"; ctx.lineWidth = 2.5; ctx.stroke();
  ctx.beginPath(); ctx.moveTo(-8, 2); ctx.bezierCurveTo(-5, -35, -8, -72, 0, -90); ctx.strokeStyle = "rgba(255,255,255,0.12)"; ctx.lineWidth = 2; ctx.stroke();
  // Светящиеся строки.
  const col = read ? "#8a91ad" : "#9fe7ff";
  ctx.save();
  ctx.globalAlpha = read ? 0.5 : 0.95;
  if (!read) glowDot(ctx, 0, -55, 56, "#9fe7ff", 0.25 + Math.sin(time * 2) * 0.06);
  ctx.strokeStyle = col; ctx.lineWidth = 2; ctx.lineCap = "round";
  for (let row = 0; row < 5; row++) {
    const yy = -76 + row * 12;
    ctx.beginPath();
    for (let colI = 0; colI < 4; colI++) {
      const xx = -14 + colI * 8;
      if ((row + colI) % 3 === 0) ctx.moveTo(xx, yy); else ctx.lineTo(xx + 3, yy - 4);
    }
    ctx.stroke();
  }
  ctx.restore();
  // Маленькие руны/искры.
  if (!read) {
    for (let i = 0; i < 3; i++) {
      const a = time * 0.8 + i * 2.1;
      glowDot(ctx, Math.cos(a) * 24, -86 - i * 8 + Math.sin(time * 2 + i) * 4, 7, "#b6f1ff", 0.55);
    }
  }
  ctx.restore();
}

export function drawCampfire(ctx, c, time) {
  ctx.save(); ctx.translate(c.x, c.y);
  ctx.globalAlpha = 0.3; fillEll(ctx, 2, 3, 38, 12, "#050912"); ctx.globalAlpha = 1;
  ctx.save(); ctx.globalCompositeOperation = "lighter"; glowDot(ctx, 0, -12, 100 + Math.sin(time * 7 + (c.seed || 0)) * 8, "#ffb266", 0.2); ctx.restore();
  // Камни.
  for (let i = 0; i < 8; i++) {
    const a = i * TAU / 8 + 0.2;
    fillEll(ctx, Math.cos(a) * 25, Math.sin(a) * 9 - 1, 8, 5, i % 2 ? "#6d6a70" : "#54535f", a);
    ctx.strokeStyle = "#1a1a24"; ctx.lineWidth = 1.3; ctx.stroke();
  }
  // Брёвна.
  ctx.strokeStyle = "#3e2717"; ctx.lineWidth = 7; ctx.lineCap = "round";
  ctx.beginPath(); ctx.moveTo(-15, 2); ctx.lineTo(13, -9); ctx.moveTo(15, 2); ctx.lineTo(-13, -9); ctx.stroke();
  ctx.strokeStyle = "#6d4428"; ctx.lineWidth = 3.5; ctx.stroke();
  // Пламя.
  for (let i = 0; i < 3; i++) {
    const fl = Math.sin(time * 7 + i * 1.7 + (c.seed || 0)) * 4;
    const h = 36 + i * 10 + fl;
    const w = 12 - i * 2.5;
    const fg = ctx.createLinearGradient(0, -h, 0, 0);
    fg.addColorStop(0, i === 0 ? "#fff0a8" : "#ffb04e"); fg.addColorStop(0.55, "#ff7a3c"); fg.addColorStop(1, "rgba(255,74,42,0.12)");
    ctx.fillStyle = fg; ctx.beginPath();
    ctx.moveTo(-w, -2); ctx.quadraticCurveTo(-w - 3, -h * 0.45, Math.sin(time * 5 + i) * 3, -h);
    ctx.quadraticCurveTo(w + 2, -h * 0.45, w, -2); ctx.closePath(); ctx.fill();
  }
  // Искры.
  for (let i = 0; i < 6; i++) {
    const ph = (time * 0.6 + i * 0.19 + (c.seed || 0)) % 1;
    ctx.globalAlpha = 0.8 * (1 - ph);
    fillEll(ctx, Math.sin(i * 2.3 + time) * 16 * ph, -20 - ph * 78, 2 - ph, 2 - ph, "#ffd18a");
  }
  ctx.restore();
}

/* ============================================================
   Враги
   ============================================================ */

function drawAuraRing(ctx, e, time) {
  if (!e.aura) return;
  const el = ELEMENTS[e.aura];
  if (!el) return;
  ctx.save();
  ctx.globalCompositeOperation = "lighter";
  const rr = (e.radius || 22) + 9 + Math.sin(time * 4 + (e.seed || 0)) * 1.5;
  ctx.globalAlpha = 0.55;
  ctx.strokeStyle = el.color; ctx.lineWidth = 2.2;
  ctx.beginPath(); ctx.ellipse(0, 2, rr, rr * 0.38, 0, 0, TAU); ctx.stroke();
  for (let i = 0; i < 3; i++) {
    const a = time * 1.7 + i * TAU / 3;
    glowDot(ctx, Math.cos(a) * rr, 2 + Math.sin(a) * rr * 0.38, 8, el.color, 0.7);
  }
  ctx.restore();
}

export function drawEnemy(ctx, e, time) {
  const scale = e.scale || 1;
  const px = e.x, py = e.y;
  // Аура стихии — на земле под врагом.
  ctx.save(); ctx.translate(px, py); drawAuraRing(ctx, e, time); ctx.restore();

  ctx.save();
  ctx.translate(px, py);
  if (e.hitFlash > 0) { ctx.globalAlpha = 1; }
  if (e.isBoss) {
    drawBoss(ctx, e, time);
    ctx.restore();
    return;
  }
  // Тень.
  ctx.globalAlpha = 0.3; fillEll(ctx, 3, 5, 29 * scale, 10 * scale, "#050914"); ctx.globalAlpha = 1;
  ctx.scale(scale, scale);

  if (e.type === "slime") drawSlime(ctx, e, time);
  else if (e.type === "wolf") drawWolf(ctx, e, time);
  else if (e.type === "wisp") drawWisp(ctx, e, time);
  else if (e.type === "golem") drawGolem(ctx, e, time);
  else drawSlime(ctx, e, time);

  // Оглушение: звёздочки над головой.
  if (e.stun > 0) {
    const hy = e.type === "wisp" ? -86 : e.type === "golem" ? -100 : -68;
    for (let i = 0; i < 3; i++) {
      const a = time * 3 + i * TAU / 3;
      glowDot(ctx, Math.cos(a) * 20, hy + Math.sin(a) * 6, 9, "#ffe7a8", 0.9);
    }
  }
  ctx.restore();

  if (!e.isBoss) drawEnemyBar(ctx, e);
}

function drawEnemyBar(ctx, e) {
  if (!e.aggro && e.hp >= e.maxHp) return;
  const w = e.elite ? 86 : Math.min(64, 38 + e.level * 3);
  const x = e.x - w / 2, y = e.y - (e.type === "golem" ? 108 : e.type === "wisp" ? 90 : e.type === "wolf" ? 66 : 62) * (e.scale || 1) - 12;
  ctx.save();
  ctx.fillStyle = "rgba(4,7,16,0.82)";
  ctx.beginPath(); ctx.roundRect(x - 2, y - 2, w + 4, 10, 4); ctx.fill();
  const pct = clamp(e.hp / e.maxHp, 0, 1);
  const g = ctx.createLinearGradient(x, 0, x + w, 0);
  if (e.elite) { g.addColorStop(0, "#d04a66"); g.addColorStop(1, "#ffc0a0"); } else { g.addColorStop(0, "#b83a50"); g.addColorStop(1, "#ff8a82"); }
  ctx.fillStyle = g; ctx.beginPath(); ctx.roundRect(x, y, Math.max(2, w * pct), 6, 3); ctx.fill();
  if (e.elite) {
    ctx.font = "600 12px " + SERIF; ctx.textAlign = "center"; ctx.textBaseline = "middle";
    ctx.lineWidth = 3; ctx.strokeStyle = "rgba(4,7,16,0.85)"; ctx.strokeText(e.name, e.x, y - 11);
    ctx.fillStyle = "#ffe8c6"; ctx.fillText(e.name, e.x, y - 11);
  }
  ctx.restore();
}

function drawSlime(ctx, e, time) {
  const t = tint(e.region);
  const r = 23;
  const squish = Math.sin(time * 4.5 + (e.seed || 0) * 7) * 0.08;
  const sy = 1 - squish, sx = 1 + squish * 0.55;
  ctx.save();
  ctx.scale(sx, sy);
  // Тело.
  const g = ctx.createRadialGradient(-8, -r * 1.15, 2, 0, -r * 0.75, r * 1.7);
  g.addColorStop(0, t.b); g.addColorStop(0.5, t.a); g.addColorStop(1, t.c);
  ctx.beginPath();
  ctx.moveTo(-r * 1.06, 0);
  ctx.bezierCurveTo(-r * 1.16, -r * 1.15, -r * 0.5, -r * 1.9, 0, -r * 1.86);
  ctx.bezierCurveTo(r * 0.56, -r * 1.9, r * 1.18, -r * 1.12, r * 1.06, 0);
  ctx.quadraticCurveTo(0, r * 0.3, -r * 1.06, 0);
  ctx.closePath();
  ctx.fillStyle = g; ctx.fill();
  ctx.strokeStyle = "#0b1420"; ctx.lineWidth = 2.6; ctx.stroke();
  // Внутренние пузыри.
  fillEll(ctx, -8, -r * 1.0, 8, 5.4, "rgba(255,255,255,0.24)", -0.5);
  fillEll(ctx, 10, -r * 0.55, 4, 2.7, "rgba(255,255,255,0.18)");
  fillEll(ctx, -r * 0.58, -r * 1.38, 6.4, 3.4, "rgba(255,255,255,0.45)", -0.6);
  // Глаза.
  for (const side of [-1, 1]) {
    const ex = side * 8.2, ey = -r * 0.96;
    fillEll(ctx, ex, ey, 4, 5.2, "#f5fff7");
    ctx.strokeStyle = "#0b1420"; ctx.lineWidth = 1.5; ctx.stroke();
    fillEll(ctx, ex + side * 0.7, ey + 0.5, 2.2, 3, "#142a2e");
    fillEll(ctx, ex + side * 0.7 - 0.8, ey - 1.2, 1, 1.2, "#ffffff");
  }
  // Рот.
  ctx.beginPath(); ctx.moveTo(-3.4, -r * 0.68); ctx.quadraticCurveTo(0, -r * 0.48, 3.6, -r * 0.68);
  ctx.strokeStyle = "#0b1420"; ctx.lineWidth = 1.6; ctx.lineCap = "round"; ctx.stroke();
  if (e.elite) {
    ctx.fillStyle = "#ffe3a1"; ctx.strokeStyle = "#5f3a19"; ctx.lineWidth = 1.2;
    ctx.beginPath(); ctx.moveTo(-11, -r * 1.74); ctx.lineTo(-8, -r * 1.95); ctx.lineTo(-3, -r * 1.82); ctx.lineTo(0, -r * 2.08);
    ctx.lineTo(3, -r * 1.82); ctx.lineTo(8, -r * 1.95); ctx.lineTo(11, -r * 1.74); ctx.lineTo(6, -r * 1.76); ctx.lineTo(3, -r * 1.62);
    ctx.lineTo(0, -r * 1.78); ctx.lineTo(-3, -r * 1.62); ctx.lineTo(-6, -r * 1.76); ctx.closePath(); ctx.fill(); ctx.stroke();
  }
  ctx.restore();
}

function drawWolf(ctx, e, time) {
  const t = tint(e.region);
  const ang = e.angle || 0;
  const moving = Math.hypot(e.vx || 0, e.vy || 0) > 12;
  const stride = moving ? Math.sin((e.walkPhase || 0)) * 5 : Math.sin(time * 2 + (e.seed || 0) * 9) * 1.2;
  ctx.save();
  ctx.rotate(ang);
  // Хвост.
  ctx.beginPath(); ctx.moveTo(-25, 0); ctx.quadraticCurveTo(-42, -10 + Math.sin(time * 4 + (e.seed || 0)) * 5, -52, -3);
  ctx.strokeStyle = "#0c1327"; ctx.lineWidth = 8; ctx.lineCap = "round"; ctx.stroke();
  ctx.strokeStyle = "#2a3360"; ctx.lineWidth = 4.4; ctx.stroke();
  // Ноги.
  for (const [lx, ly, sw] of [[-16, -11, stride], [15, -11, -stride], [-16, 11, -stride], [15, 11, stride]]) {
    ctx.beginPath(); ctx.moveTo(lx, ly); ctx.lineTo(lx + sw, ly + (ly < 0 ? -9 : 9));
    ctx.strokeStyle = "#0b1126"; ctx.lineWidth = 7; ctx.stroke();
    ctx.strokeStyle = "#2c3a6b"; ctx.lineWidth = 3.8; ctx.stroke();
  }
  // Тело.
  const g = ctx.createLinearGradient(-28, -15, 24, 15);
  g.addColorStop(0, "#172244"); g.addColorStop(0.55, "#2b3968"); g.addColorStop(1, "#111a36");
  ctx.beginPath(); ctx.ellipse(0, 0, 29, 14, 0, 0, TAU); ctx.fillStyle = g; ctx.fill();
  ctx.strokeStyle = "#060b18"; ctx.lineWidth = 2.3; ctx.stroke();
  // Спинные шипы.
  ctx.fillStyle = "#0d1735";
  for (const sx of [-14, -3, 8]) {
    ctx.beginPath(); ctx.moveTo(sx - 4, -12); ctx.lineTo(sx, -21 - (sx === -3 ? 3 : 0)); ctx.lineTo(sx + 5, -12); ctx.closePath(); ctx.fill();
  }
  // Голова.
  ctx.beginPath();
  ctx.ellipse(28, 0, 14, 12, 0.05, 0, TAU); ctx.fillStyle = "#2e3d70"; ctx.fill(); ctx.strokeStyle = "#060b18"; ctx.lineWidth = 2.3; ctx.stroke();
  ctx.beginPath(); ctx.moveTo(36, -6); ctx.lineTo(48, 0); ctx.lineTo(36, 6); ctx.closePath(); ctx.fillStyle = "#25335e"; ctx.fill(); ctx.stroke();
  // Уши.
  ctx.fillStyle = "#1a2649";
  ctx.beginPath(); ctx.moveTo(22, -10); ctx.lineTo(24, -23); ctx.lineTo(32, -12); ctx.closePath(); ctx.fill(); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(24, 10); ctx.lineTo(26, 23); ctx.lineTo(33, 12); ctx.closePath(); ctx.fill(); ctx.stroke();
  // Глаза.
  fillEll(ctx, 33, -5, 3.1, 2.4, t.glow); fillEll(ctx, 33, 5, 3.1, 2.4, t.glow);
  fillEll(ctx, 34, -5, 1.2, 1.7, "#241016"); fillEll(ctx, 34, 5, 1.2, 1.7, "#241016");
  // Блик гривы.
  ctx.strokeStyle = "rgba(154,177,255,0.5)"; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(-18, -10); ctx.quadraticCurveTo(-2, -17, 14, -11); ctx.stroke();
  if (e.elite) {
    glowDot(ctx, 0, -20, 40, t.glow, 0.15);
  }
  ctx.restore();
}

function drawWisp(ctx, e, time) {
  const t = tint(e.region);
  const bob = Math.sin(time * 2.4 + (e.seed || 0) * 5) * 5;
  ctx.save();
  ctx.translate(0, -46 + bob);
  // Хвост-пламя.
  ctx.beginPath();
  ctx.moveTo(-14, 8); ctx.bezierCurveTo(-24, 25 + Math.sin(time * 5) * 3, -5, 30, -2, 49);
  ctx.bezierCurveTo(12, 30, 22, 25, 14, 8);
  ctx.fillStyle = hexToRgba(t.a, 0.55); ctx.fill();
  ctx.beginPath();
  ctx.moveTo(-8, 8); ctx.bezierCurveTo(-13, 21, -1, 30, 1, 36); ctx.bezierCurveTo(9, 24, 13, 20, 8, 8);
  ctx.fillStyle = hexToRgba(t.b, 0.55); ctx.fill();
  // Ядро.
  glowDot(ctx, 0, 0, 48, t.glow, 0.34 + Math.sin(time * 3 + 1) * 0.06);
  const g = ctx.createRadialGradient(-5, -7, 2, 0, 0, 23);
  g.addColorStop(0, "#ffffff"); g.addColorStop(0.28, t.b); g.addColorStop(0.7, t.a); g.addColorStop(1, t.c);
  ell(ctx, 0, 0, 19, 21, 0); ctx.fillStyle = g; ctx.fill();
  ctx.strokeStyle = "rgba(255,255,255,0.35)"; ctx.lineWidth = 1.6; ctx.stroke();
  // Маска-лицо.
  fillEll(ctx, 0, 2, 12, 11, "rgba(10,16,32,0.78)");
  fillEll(ctx, -5, 1, 2.5, 3.2, t.glow); fillEll(ctx, 5, 1, 2.5, 3.2, t.glow);
  fillEll(ctx, -5, 1, 0.9, 1.4, "#101624"); fillEll(ctx, 5, 1, 0.9, 1.4, "#101624");
  ctx.beginPath(); ctx.moveTo(-3, 7.5); ctx.quadraticCurveTo(0, 10, 3, 7.5);
  ctx.strokeStyle = t.glow; ctx.lineWidth = 1.3; ctx.lineCap = "round"; ctx.stroke();
  // Орбитальные искры.
  for (let i = 0; i < 4; i++) {
    const a = time * 1.5 + i * TAU / 4;
    glowDot(ctx, Math.cos(a) * 27, Math.sin(a * 1.2) * 14, 7, i % 2 ? t.b : t.a, 0.8);
  }
  if (e.elite) {
    ctx.strokeStyle = "rgba(255,226,160,0.75)"; ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.arc(0, -25, 22, Math.PI * 1.08, Math.PI * 1.92); ctx.stroke();
    for (let i = 0; i < 3; i++) {
      const a = Math.PI * 1.2 + i * 0.35;
      ctx.beginPath(); ctx.moveTo(Math.cos(a) * 22, -25 + Math.sin(a) * 22); ctx.lineTo(Math.cos(a) * 28, -25 + Math.sin(a) * 28); ctx.stroke();
    }
  }
  ctx.restore();
}

function drawGolem(ctx, e, time) {
  const t = tint(e.region);
  const stride = Math.sin((e.walkPhase || 0) + (e.seed || 0)) * 3;
  ctx.save();
  // Ноги.
  for (const side of [-1, 1]) {
    ctx.save(); ctx.translate(side * 17, -18); ctx.rotate(side * stride * 0.02);
    ctx.fillStyle = t.rock; ctx.strokeStyle = "#080d18"; ctx.lineWidth = 2.4;
    ctx.beginPath(); ctx.roundRect(-11, 2, 22, 24, 5); ctx.fill(); ctx.stroke();
    ctx.fillStyle = t.rockLight; ctx.globalAlpha = 0.45; ctx.beginPath(); ctx.roundRect(-7, 5, 8, 11, 3); ctx.fill(); ctx.globalAlpha = 1;
    ctx.restore();
  }
  // Корпус.
  ctx.beginPath();
  ctx.moveTo(-29, -42); ctx.lineTo(-34, -74); ctx.lineTo(-16, -88); ctx.lineTo(10, -88); ctx.lineTo(30, -75); ctx.lineTo(27, -42);
  ctx.lineTo(15, -27); ctx.lineTo(-14, -27); ctx.closePath();
  const g = ctx.createLinearGradient(-30, -90, 26, -28);
  g.addColorStop(0, t.rockLight); g.addColorStop(0.45, t.rock); g.addColorStop(1, "#1b2032");
  ctx.fillStyle = g; ctx.fill(); ctx.strokeStyle = "#070c17"; ctx.lineWidth = 3; ctx.lineJoin = "round"; ctx.stroke();
  // Плечи.
  for (const side of [-1, 1]) {
    const bx = side * 33, by = -68 - Math.abs(stride) * 0.5;
    ctx.beginPath(); ctx.ellipse(bx, by, 17, 18, side * 0.2, 0, TAU);
    ctx.fillStyle = side < 0 ? t.rock : "#2c334d"; ctx.fill(); ctx.strokeStyle = "#070c17"; ctx.lineWidth = 2.6; ctx.stroke();
    ctx.beginPath(); ctx.moveTo(bx - 8, by - 6); ctx.lineTo(bx + 1, by - 12); ctx.lineTo(bx + 8, by - 5);
    ctx.strokeStyle = "rgba(255,255,255,0.2)"; ctx.lineWidth = 2.2; ctx.stroke();
    // Кулак.
    ctx.beginPath(); ctx.ellipse(bx + side * 2, -41 + side * stride, 13, 14, 0.1, 0, TAU);
    ctx.fillStyle = t.rock; ctx.fill(); ctx.strokeStyle = "#070c17"; ctx.lineWidth = 2.4; ctx.stroke();
  }
  // Голова.
  ctx.beginPath(); ctx.roundRect(-15, -105, 31, 21, 7); ctx.fillStyle = t.rock; ctx.fill(); ctx.strokeStyle = "#070c17"; ctx.lineWidth = 2.6; ctx.stroke();
  ctx.fillStyle = "rgba(255,255,255,0.14)"; ctx.beginPath(); ctx.roundRect(-11, -102, 13, 5, 2); ctx.fill();
  // Глаза.
  glowDot(ctx, -6, -96, 9, t.glow, 0.9); glowDot(ctx, 7, -96, 9, t.glow, 0.9);
  fillEll(ctx, -6, -96, 2.3, 2.8, t.glow); fillEll(ctx, 7, -96, 2.3, 2.8, t.glow);
  // Светящееся ядро и трещины.
  const pulse = 0.7 + Math.sin(time * 2.8 + (e.seed || 0)) * 0.2;
  glowDot(ctx, 0, -55, 26, t.glow, 0.55 * pulse);
  fillEll(ctx, 0, -55, 8, 9, t.glow); fillEll(ctx, 0, -55, 4.4, 5.2, "#fff9e8");
  ctx.strokeStyle = hexToRgba(t.glow, 0.75); ctx.lineWidth = 1.8; ctx.lineCap = "round";
  ctx.beginPath(); ctx.moveTo(0, -64); ctx.lineTo(-7, -73); ctx.lineTo(-2, -80); ctx.moveTo(0, -46); ctx.lineTo(7, -38); ctx.lineTo(3, -31);
  ctx.moveTo(-2, -55); ctx.lineTo(-18, -60); ctx.moveTo(3, -56); ctx.lineTo(19, -64); ctx.stroke();
  if (e.elite) {
    ctx.strokeStyle = "rgba(255,224,160,0.8)"; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.arc(0, -66, 46, Math.PI * 1.1, Math.PI * 1.9); ctx.stroke();
    for (let i = 0; i < 4; i++) {
      const a = Math.PI * 1.17 + i * 0.23;
      ctx.beginPath(); ctx.moveTo(Math.cos(a) * 46, -66 + Math.sin(a) * 46); ctx.lineTo(Math.cos(a) * 55, -66 + Math.sin(a) * 55); ctx.stroke();
    }
  }
  ctx.restore();
}

/* ============================================================
   Босс — Пожиратель Зари
   ============================================================ */

function drawBoss(ctx, e, time) {
  const phase = e.phase || 1;
  const bob = Math.sin(time * 1.5) * 8;
  const rage = phase >= 3;
  const auraCol = rage ? "#ff7a52" : "#8a65ff";
  // Тёмный ореол.
  ctx.save();
  ctx.globalCompositeOperation = "lighter";
  glowDot(ctx, 0, -120, 330 + Math.sin(time * 1.3) * 16, auraCol, phase === 1 ? 0.16 : phase === 2 ? 0.22 : 0.28);
  ctx.restore();
  ctx.save(); ctx.globalAlpha = 0.42; fillEll(ctx, 0, 12, 150, 42, "#02040a"); ctx.globalAlpha = 1;

  // Хвост-змей, обвивающий арену.
  ctx.save();
  ctx.lineCap = "round";
  for (const [w, col, a] of [[46, "#120f26", 1], [38, "#2a2050", 1], [15, "#5c3f86", 0.7]]) {
    ctx.beginPath();
    ctx.moveTo(-120, 10);
    ctx.bezierCurveTo(-220, -30, -190, -108 + Math.sin(time * 1.2) * 8, -105, -110);
    ctx.bezierCurveTo(-30, -112, -45, -30, 20, -40);
    ctx.bezierCurveTo(90, -50, 186, 6, 152, 30);
    ctx.strokeStyle = col; ctx.globalAlpha = a; ctx.lineWidth = w * (rage ? 1.05 : 1); ctx.stroke();
  }
  ctx.globalAlpha = 1;
  // Светящиеся чешуйки на хвосте.
  for (let i = 0; i < 5; i++) {
    const a = time * 0.2 + i * 0.9;
    glowDot(ctx, -160 + i * 62, -50 + Math.sin(a) * 25, 16, auraCol, 0.28);
  }
  ctx.restore();

  // Крылья.
  const flap = Math.sin(time * 2.1) * 0.07;
  for (const side of [-1, 1]) {
    ctx.save();
    ctx.scale(side, 1);
    ctx.translate(42, -92 + bob);
    ctx.rotate(-0.12 + flap * side);
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.bezierCurveTo(62, -100, 168, -124, 224, -62);
    ctx.bezierCurveTo(192, -56, 170, -38, 162, -12);
    ctx.bezierCurveTo(130, -34, 102, -34, 88, -16);
    ctx.bezierCurveTo(66, -28, 46, -20, 28, -4);
    ctx.closePath();
    const wg = ctx.createLinearGradient(0, -70, 190, 0);
    wg.addColorStop(0, "#1a1735"); wg.addColorStop(0.5, rage ? "#5a2335" : "#35285d"); wg.addColorStop(1, "#0b0b1c");
    ctx.fillStyle = wg; ctx.fill();
    ctx.strokeStyle = "#07070f"; ctx.lineWidth = 4; ctx.lineJoin = "round"; ctx.stroke();
    // "Кости" крыла.
    ctx.strokeStyle = rage ? "rgba(255,142,96,0.55)" : "rgba(172,140,255,0.5)";
    ctx.lineWidth = 3.5; ctx.lineCap = "round";
    ctx.beginPath(); ctx.moveTo(6, -2); ctx.quadraticCurveTo(86, -84, 218, -62); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(32, -30); ctx.quadraticCurveTo(106, -56, 160, -12); ctx.moveTo(52, -56); ctx.quadraticCurveTo(110, -78, 184, -50); ctx.stroke();
    ctx.restore();
  }

  // Тело.
  ctx.save();
  ctx.translate(0, bob);
  ctx.beginPath();
  ctx.moveTo(-46, -46); ctx.bezierCurveTo(-72, -92, -62, -140, -26, -170);
  ctx.quadraticCurveTo(0, -188, 26, -170); ctx.bezierCurveTo(62, -140, 72, -92, 46, -46);
  ctx.quadraticCurveTo(16, -24, 0, -18); ctx.quadraticCurveTo(-16, -24, -46, -46); ctx.closePath();
  const bg = ctx.createLinearGradient(-60, -170, 55, -30);
  bg.addColorStop(0, "#3d3065"); bg.addColorStop(0.5, "#1c1737"); bg.addColorStop(1, "#0a0a17");
  ctx.fillStyle = bg; ctx.fill(); ctx.strokeStyle = "#05050c"; ctx.lineWidth = 4; ctx.stroke();
  // Грудные пластины.
  ctx.strokeStyle = rage ? "rgba(255,142,96,0.7)" : "rgba(255,222,154,0.55)"; ctx.lineWidth = 2.6;
  for (let i = 0; i < 3; i++) {
    ctx.beginPath(); ctx.moveTo(-26 - i * 5, -136 + i * 24); ctx.quadraticCurveTo(0, -122 + i * 26, 26 + i * 5, -136 + i * 24); ctx.stroke();
  }
  // Сердце-солнце.
  const coreY = -104 + Math.sin(time * 4) * 2;
  glowDot(ctx, 0, coreY, 62, rage ? "#ff8a52" : "#ffd47c", 0.55 + Math.sin(time * 5) * 0.12);
  fillEll(ctx, 0, coreY, 17, 18, "#ffe9b1");
  fillEll(ctx, 0, coreY, 10, 11, rage ? "#ff7e46" : "#ffbc58");
  fillEll(ctx, 0, coreY, 4.5, 5, "#fff7da");
  ctx.strokeStyle = "rgba(12,8,20,0.8)"; ctx.lineWidth = 2;
  for (let i = 0; i < 8; i++) {
    const a = i * Math.PI / 4 + 0.2;
    ctx.beginPath(); ctx.moveTo(Math.cos(a) * 20, coreY + Math.sin(a) * 21); ctx.lineTo(Math.cos(a) * 28, coreY + Math.sin(a) * 29); ctx.stroke();
  }

  // Руки-лапы.
  for (const side of [-1, 1]) {
    ctx.save();
    ctx.translate(side * 48, -86);
    ctx.rotate(side * (0.8 + Math.sin(time * 1.5 + side) * 0.06));
    ctx.beginPath(); ctx.moveTo(0, 0); ctx.quadraticCurveTo(side * 26, 28, side * 50, 48);
    ctx.lineWidth = 22; ctx.strokeStyle = "#0d0b1e"; ctx.stroke();
    ctx.lineWidth = 14; ctx.strokeStyle = "#2a214b"; ctx.stroke();
    ctx.fillStyle = "#0d0b1e"; ctx.beginPath(); ctx.ellipse(side * 52, 50, 15, 12, side * 0.7, 0, TAU); ctx.fill();
    ctx.strokeStyle = "rgba(255,140,96,0.65)"; ctx.lineWidth = 2.3;
    for (let i = 0; i < 3; i++) {
      ctx.beginPath(); ctx.moveTo(side * (48 + i * 4), 55); ctx.lineTo(side * (56 + i * 6), 70); ctx.stroke();
    }
    ctx.restore();
  }
  ctx.restore();

  // Голова.
  ctx.save();
  ctx.translate(0, -178 + bob - Math.sin(time * 1.3) * 2);
  // Осколочный нимб.
  ctx.save();
  ctx.translate(0, 2); ctx.rotate(time * 0.08);
  ctx.strokeStyle = rage ? "rgba(255,124,82,0.55)" : "rgba(255,221,158,0.45)"; ctx.lineWidth = 4.5;
  ctx.beginPath(); ctx.arc(0, 0, 68, Math.PI * 0.15, Math.PI * 0.85); ctx.stroke();
  ctx.beginPath(); ctx.arc(0, 0, 68, Math.PI * 1.15, Math.PI * 1.85); ctx.stroke();
  for (let i = 0; i < 8; i++) {
    const a = i * TAU / 8 + 0.2;
    const rr = i % 2 ? 68 : 82;
    glowDot(ctx, Math.cos(a) * rr, Math.sin(a) * rr * 0.68, 13, i % 2 ? "#ffe6a8" : auraCol, 0.65);
    ctx.save(); ctx.translate(Math.cos(a) * rr, Math.sin(a) * rr * 0.68); ctx.rotate(a);
    ctx.fillStyle = i % 2 ? "#ffebbf" : (rage ? "#ff8a52" : "#b08cff");
    ctx.beginPath(); ctx.moveTo(-7, 0); ctx.lineTo(0, -13); ctx.lineTo(7, 0); ctx.lineTo(0, 13); ctx.closePath(); ctx.fill();
    ctx.restore();
  }
  ctx.restore();
  // Череп-морда.
  ctx.beginPath();
  ctx.moveTo(-42, -8); ctx.quadraticCurveTo(-56, -54, -24, -62);
  ctx.lineTo(-30, -96); ctx.lineTo(-12, -68); ctx.lineTo(0, -78); ctx.lineTo(12, -68); ctx.lineTo(30, -96); ctx.lineTo(24, -62);
  ctx.quadraticCurveTo(56, -54, 42, -8); ctx.quadraticCurveTo(22, 30, 0, 38); ctx.quadraticCurveTo(-22, 30, -42, -8); ctx.closePath();
  const hg = ctx.createLinearGradient(0, -90, 0, 35);
  hg.addColorStop(0, "#4b3d76"); hg.addColorStop(0.5, "#221b40"); hg.addColorStop(1, "#0c0a18");
  ctx.fillStyle = hg; ctx.fill(); ctx.strokeStyle = "#06050d"; ctx.lineWidth = 4; ctx.lineJoin = "round"; ctx.stroke();
  // Рога-корона.
  ctx.fillStyle = rage ? "#ff9b62" : "#f4d499";
  for (const [x1, y1, x2, y2, x3, y3] of [[-24, -90, -36, -128, -13, -98], [24, -90, 36, -128, 13, -98], [-5, -100, 0, -140, 5, -100]]) {
    ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.lineTo(x3, y3); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = "#2b1a10"; ctx.lineWidth = 2; ctx.stroke();
  }
  // Глаза.
  for (const side of [-1, 1]) {
    glowDot(ctx, side * 22, -35, 30, rage ? "#ff7c5a" : "#ffe08f", 0.8);
    ctx.beginPath();
    ctx.moveTo(side * 10, -37); ctx.quadraticCurveTo(side * 23, -46, side * 37, -34);
    ctx.quadraticCurveTo(side * 24, -29, side * 10, -37); ctx.closePath();
    ctx.fillStyle = rage ? "#ff865e" : "#ffe6a0"; ctx.fill();
    fillEll(ctx, side * 23, -37, 3.5, 3.5, "#2a0e10");
    fillEll(ctx, side * 22, -38, 1.2, 1.2, "#ffffff");
  }
  // Пасть.
  ctx.beginPath(); ctx.moveTo(-22, -6); ctx.quadraticCurveTo(0, 14, 22, -6); ctx.quadraticCurveTo(12, 36, 0, 40); ctx.quadraticCurveTo(-12, 36, -22, -6); ctx.closePath();
  ctx.fillStyle = "#0c0814"; ctx.fill(); ctx.strokeStyle = "#05040c"; ctx.lineWidth = 2.5; ctx.stroke();
  ctx.fillStyle = "#f4e7cf";
  for (let i = -2; i <= 2; i++) {
    ctx.beginPath(); ctx.moveTo(i * 8 - 3, -4); ctx.lineTo(i * 8, 11); ctx.lineTo(i * 8 + 3, -4); ctx.closePath(); ctx.fill();
  }
  // Светящиеся трещины на морде.
  ctx.strokeStyle = hexToRgba(rage ? "#ff9862" : "#ffdf9d", 0.78); ctx.lineWidth = 2; ctx.lineCap = "round";
  ctx.beginPath(); ctx.moveTo(-30, -52); ctx.lineTo(-18, -49); ctx.lineTo(-22, -42); ctx.moveTo(30, -52); ctx.lineTo(18, -49); ctx.lineTo(22, -42); ctx.stroke();
  ctx.restore();

  // Тёмные щупальца/дым у основания.
  for (let i = 0; i < 5; i++) {
    const a = time * 0.6 + i * 1.4;
    const lx = Math.cos(a) * 90, ly = -20 + Math.sin(a) * 22;
    ctx.beginPath(); ctx.moveTo(lx, ly); ctx.quadraticCurveTo(lx + Math.sin(a) * 20, ly - 60, lx + Math.cos(a + 1) * 32, ly - 108 + Math.sin(time * 2 + i) * 12);
    ctx.strokeStyle = "rgba(10,8,24,0.45)"; ctx.lineWidth = 10; ctx.lineCap = "round"; ctx.stroke();
  }
  ctx.restore();
  // Полумесяц ХП-кромки не рисуем здесь — есть HUD.
}

/* ============================================================
   Снаряды, подбираемые предметы, телеграфы
   ============================================================ */

export function drawProjectile(ctx, p, time) {
  const el = p.element ? ELEMENTS[p.element] : null;
  const color = p.color || (el ? el.color : "#ff9a6a");
  const core = el ? el.core : "#ffe7c2";
  const ang = Math.atan2(p.vy, p.vx);
  const r = p.radius || 8;
  ctx.save();
  ctx.translate(p.x, p.y);
  // След.
  ctx.save();
  ctx.rotate(ang);
  const tail = 30 + r * 2.5;
  const tg = ctx.createLinearGradient(-tail, 0, 0, 0);
  tg.addColorStop(0, hexToRgba(color, 0)); tg.addColorStop(1, hexToRgba(color, 0.55));
  ctx.fillStyle = tg;
  ctx.beginPath(); ctx.moveTo(-tail, 0); ctx.lineTo(-2, -r * 0.7); ctx.lineTo(4, 0); ctx.lineTo(-2, r * 0.7); ctx.closePath(); ctx.fill();
  ctx.restore();

  if (!p.element || p.element === "fire") {
    glowDot(ctx, 0, 0, r * 3.4, color, 0.32);
    ctx.save(); ctx.rotate(ang);
    ctx.beginPath(); ctx.moveTo(-r * 2.2, 0); ctx.quadraticCurveTo(-r * 0.4, -r * 1.2, r * 1.8, -r * 0.2);
    ctx.quadraticCurveTo(r * 0.3, r * 1.3, -r * 2.2, 0); ctx.closePath();
    ctx.fillStyle = hexToRgba(color, 0.9); ctx.fill();
    ctx.restore();
    fillEll(ctx, 0, 0, r, r, color); fillEll(ctx, 0, 0, r * 0.56, r * 0.56, core);
    fillEll(ctx, -r * 0.15, -r * 0.2, r * 0.25, r * 0.25, "#ffffff");
  } else if (p.element === "frost") {
    glowDot(ctx, 0, 0, r * 3.2, color, 0.32);
    ctx.save(); ctx.rotate(ang + time * 4);
    ctx.beginPath(); ctx.moveTo(r * 1.7, 0); ctx.lineTo(0, r * 1.15); ctx.lineTo(-r * 1.7, 0); ctx.lineTo(0, -r * 1.15); ctx.closePath();
    const g = ctx.createLinearGradient(-r, -r, r, r); g.addColorStop(0, "#f6fdff"); g.addColorStop(0.5, color); g.addColorStop(1, "#3f92c7");
    ctx.fillStyle = g; ctx.fill(); ctx.strokeStyle = "rgba(255,255,255,0.8)"; ctx.lineWidth = 1.5; ctx.stroke();
    ctx.beginPath(); ctx.moveTo(-r, 0); ctx.lineTo(r, 0); ctx.moveTo(0, -r * 0.7); ctx.lineTo(0, r * 0.7); ctx.strokeStyle = "rgba(255,255,255,0.55)"; ctx.lineWidth = 1; ctx.stroke();
    ctx.restore();
  } else if (p.element === "storm") {
    glowDot(ctx, 0, 0, r * 3.5, color, 0.4);
    ctx.save(); ctx.rotate(ang);
    ctx.strokeStyle = color; ctx.lineWidth = 2.6; ctx.lineCap = "round"; ctx.lineJoin = "round";
    ctx.beginPath(); ctx.moveTo(-r * 4.2, 2); ctx.lineTo(-r * 2.3, -4); ctx.lineTo(-r * 2.8, 3); ctx.lineTo(-r * 0.6, 0);
    ctx.stroke();
    ctx.beginPath(); ctx.moveTo(r * 1.3, 0); ctx.lineTo(r * 2, -r * 1.1); ctx.lineTo(r * 2.5, 0); ctx.lineTo(r * 2, r * 1.2); ctx.closePath();
    ctx.fillStyle = color; ctx.fill();
    ctx.restore();
    fillEll(ctx, 0, 0, r * 0.9, r * 0.9, color); fillEll(ctx, 0, 0, r * 0.42, r * 0.42, "#ffffff");
  } else {
    glowDot(ctx, 0, 0, r * 3.3, color, 0.26);
    ctx.save(); ctx.rotate(ang);
    ctx.translate(0, 0);
    ctx.rotate(time * 9);
    ctx.strokeStyle = color; ctx.lineWidth = r * 0.42; ctx.lineCap = "round";
    for (let i = 0; i < 2; i++) {
      ctx.beginPath(); ctx.arc(0, 0, r * 1.05, i * Math.PI + 0.2, i * Math.PI + 2.55); ctx.stroke();
    }
    ctx.strokeStyle = "#f5fffb"; ctx.lineWidth = r * 0.2;
    ctx.beginPath(); ctx.arc(0, 0, r * 0.9, 0.4, 2.6); ctx.stroke();
    ctx.restore();
  }
  // Точка света.
  ctx.restore();
}

export function drawPickup(ctx, p, time) {
  const bob = Math.sin(time * 3 + (p.seed || 0) * 6) * 3;
  ctx.save(); ctx.translate(p.x, p.y - 12 + bob);
  if (p.type === "xp") {
    glowDot(ctx, 0, 0, 18, p.color || "#8fe6ff", 0.45);
    ctx.save(); ctx.rotate(time * 1.4 + (p.seed || 0));
    ctx.fillStyle = p.color || "#8fe6ff"; ctx.beginPath();
    ctx.moveTo(0, -7); ctx.lineTo(5, 0); ctx.lineTo(0, 7); ctx.lineTo(-5, 0); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = "rgba(255,255,255,0.7)"; ctx.lineWidth = 1.1; ctx.stroke(); ctx.restore();
  } else if (p.type === "gold") {
    glowDot(ctx, 0, 0, 18, "#ffd373", 0.4);
    fillEll(ctx, 0, 0, 6.2, 6.8, "#ffd87a"); ctx.strokeStyle = "#8c5a22"; ctx.lineWidth = 1.5; ctx.stroke();
    fillEll(ctx, 0, 0, 3.5, 4, "#f7b955");
    ctx.beginPath(); ctx.moveTo(0, -3); ctx.lineTo(1, 0); ctx.lineTo(0, 3); ctx.lineTo(-1, 0); ctx.closePath(); ctx.fillStyle = "#fff0b0"; ctx.fill();
  } else if (p.type === "mana") {
    glowDot(ctx, 0, 0, 20, "#7ee3ff", 0.5);
    ctx.beginPath(); ctx.moveTo(0, -8); ctx.bezierCurveTo(6, -1, 7, 3, 0, 7); ctx.bezierCurveTo(-7, 3, -6, -1, 0, -8); ctx.closePath();
    ctx.fillStyle = "#7ee3ff"; ctx.fill(); ctx.strokeStyle = "#e7fdff"; ctx.lineWidth = 1.3; ctx.stroke();
    fillEll(ctx, -1.5, 1, 1.4, 2, "rgba(255,255,255,0.7)");
  } else if (p.type === "potion") {
    glowDot(ctx, 0, 0, 20, "#ff9da6", 0.5);
    fillEll(ctx, 0, 1, 6.5, 7.5, "#ff8d99"); ctx.strokeStyle = "#531e28"; ctx.lineWidth = 1.4; ctx.stroke();
    fillEll(ctx, 0, -8, 3, 2.5, "#d3c4ab"); ctx.strokeStyle = "#392e27"; ctx.lineWidth = 1.1; ctx.stroke();
    fillEll(ctx, -2, -1, 1.8, 2.4, "rgba(255,255,255,0.55)");
  }
  ctx.restore();
}

export function drawTelegraph(ctx, t, time) {
  const progress = clamp(1 - t.time / t.maxTime, 0, 1);
  const color = t.color || "#ff6b7a";
  ctx.save();
  ctx.translate(t.x, t.y);
  // Мягкая зона.
  const g = ctx.createRadialGradient(0, 0, t.radius * 0.2, 0, 0, t.radius);
  g.addColorStop(0, hexToRgba(color, 0.05 + progress * 0.12));
  g.addColorStop(0.8, hexToRgba(color, 0.1 + progress * 0.1));
  g.addColorStop(1, hexToRgba(color, 0.26));
  ctx.fillStyle = g; ctx.beginPath(); ctx.arc(0, 0, t.radius, 0, TAU); ctx.fill();
  ctx.strokeStyle = hexToRgba(color, 0.82); ctx.lineWidth = 2.4;
  ctx.beginPath(); ctx.arc(0, 0, t.radius, 0, TAU); ctx.stroke();
  ctx.strokeStyle = "#fff3dc"; ctx.lineWidth = 3;
  ctx.beginPath(); ctx.arc(0, 0, t.radius * 0.84, -Math.PI / 2, -Math.PI / 2 + progress * TAU); ctx.stroke();
  // Вращающиеся насечки.
  ctx.save(); ctx.rotate(time * 1.6);
  ctx.strokeStyle = hexToRgba(color, 0.55); ctx.lineWidth = 1.6;
  for (let i = 0; i < 8; i++) {
    const a = i * TAU / 8;
    ctx.beginPath(); ctx.moveTo(Math.cos(a) * t.radius * 0.9, Math.sin(a) * t.radius * 0.9);
    ctx.lineTo(Math.cos(a) * t.radius * 0.98, Math.sin(a) * t.radius * 0.98); ctx.stroke();
  }
  ctx.restore();
  if (progress > 0.72) {
    ctx.globalCompositeOperation = "lighter";
    glowDot(ctx, 0, 0, t.radius * 1.1, color, (progress - 0.72) * 1.6);
  }
  ctx.restore();
}

/* ============================================================
   Утилиты
   ============================================================ */

export function hexToRgba(hex, alpha) {
  if (!hex) return "rgba(255,255,255," + alpha + ")";
  if (hex.startsWith("rgb")) return hex;
  let h = hex.replace("#", "");
  if (h.length === 3) h = h.split("").map((c) => c + c).join("");
  const n = parseInt(h, 16);
  return "rgba(" + ((n >> 16) & 255) + "," + ((n >> 8) & 255) + "," + (n & 255) + "," + clamp(alpha, 0, 1) + ")";
}

export function drawResonanceIcon(ctx, x, y, name, color) {
  textWithOutline(ctx, name, x, y, 20, color, "rgba(4,7,16,0.9)");
}
