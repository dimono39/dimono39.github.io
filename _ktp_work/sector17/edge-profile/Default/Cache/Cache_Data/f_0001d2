/* ============================================================
   СЕКТОР 17: Эхо Гелиоса — персонажи, мутанты, предметы.
   Векторная Canvas-графика без внешних ассетов.
   Все функции рисуют в локальных координатах: (0,0) — точка под
   ногами, +x вправо, −y вверх. Масштаб/камера уже применены.
   ============================================================ */

import { TAU, clamp, clamp01, lerp, hash2, hashString, mulberry32 } from "./core.js";

export function screenAimAngle(worldAngle) {
  const c = Math.cos(worldAngle), s = Math.sin(worldAngle);
  return Math.atan2((c + s) * 0.5, c - s);
}

function shadow(ctx, rx = 15, ry = 6, alpha = 0.36, ox = 0, oy = 2) {
  ctx.save();
  ctx.fillStyle = `rgba(0,0,0,${alpha})`;
  ctx.beginPath();
  ctx.ellipse(ox, oy, rx, ry, 0, 0, TAU);
  ctx.fill();
  ctx.restore();
}

function rr(ctx, x, y, w, h, r) {
  const rad = Math.min(r, Math.abs(w) / 2, Math.abs(h) / 2);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.arcTo(x + w, y, x + w, y + h, rad);
  ctx.arcTo(x + w, y + h, x, y + h, rad);
  ctx.arcTo(x, y + h, x, y, rad);
  ctx.arcTo(x, y, x + w, y, rad);
  ctx.closePath();
}

function limb(ctx, x1, y1, x2, y2, w, color, cap = "round") {
  ctx.strokeStyle = color;
  ctx.lineWidth = w;
  ctx.lineCap = cap;
  ctx.beginPath();
  ctx.moveTo(x1, y1);
  ctx.lineTo(x2, y2);
  ctx.stroke();
}

function glowDot(ctx, x, y, r, color, alpha = 0.9) {
  const g = ctx.createRadialGradient(x, y, 0, x, y, r);
  g.addColorStop(0, color);
  g.addColorStop(1, "rgba(0,0,0,0)");
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, TAU);
  ctx.fill();
  ctx.restore();
}

/* ---------- оружие ---------- */

const GUN_LEN = { pm: 12, vihr: 16, saiga: 20, akm: 24, svd: 30, groza: 24, knife: 9 };

function drawGun(ctx, kind, color = "#2c2e2a", accent = "#6e6a5a", flash = 0) {
  const len = GUN_LEN[kind] || 16;
  ctx.save();
  if (kind === "knife") {
    ctx.fillStyle = "#8d8f88";
    ctx.beginPath();
    ctx.moveTo(2, -2);
    ctx.lineTo(len + 3, -1.5);
    ctx.lineTo(len + 5, 0);
    ctx.lineTo(len + 3, 1.5);
    ctx.lineTo(2, 2);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = "#3b3328";
    ctx.fillRect(-3, -2.4, 6, 4.8);
    ctx.restore();
    return;
  }
  // Приклад.
  ctx.fillStyle = "#3a332b";
  ctx.beginPath();
  ctx.moveTo(-6, -3);
  ctx.lineTo(1, -3.2);
  ctx.lineTo(1, 3.2);
  ctx.lineTo(-5, 4);
  ctx.closePath();
  ctx.fill();
  // Корпус.
  ctx.fillStyle = color;
  rr(ctx, 0, -2.8, len, 5.4, 1.2);
  ctx.fill();
  // Ствол.
  ctx.fillStyle = "#1e201e";
  ctx.fillRect(len - 1, -1.7, kind === "svd" ? 12 : kind === "akm" || kind === "groza" ? 8 : 5, 2.8);
  if (kind === "svd") {
    ctx.fillStyle = "#2b2f2c";
    ctx.fillRect(8, -6, 12, 3.2);
    ctx.fillStyle = "#7fe7ff";
    ctx.globalAlpha = 0.5;
    ctx.fillRect(9, -5.2, 9, 1.3);
    ctx.globalAlpha = 1;
  }
  if (kind === "akm" || kind === "groza") {
    // Магазин-рожок.
    ctx.fillStyle = accent;
    ctx.beginPath();
    ctx.moveTo(9, 2.2);
    ctx.quadraticCurveTo(12, 8, 17, 9.5);
    ctx.lineTo(19, 8);
    ctx.quadraticCurveTo(14, 6, 12, 2.2);
    ctx.closePath();
    ctx.fill();
  } else if (kind === "vihr") {
    ctx.fillStyle = accent;
    ctx.fillRect(7, 2.4, 4, 8.5);
  } else if (kind === "saiga") {
    ctx.fillStyle = accent;
    ctx.fillRect(8, 2.4, 5, 6.5);
  }
  if (kind === "groza") {
    ctx.fillStyle = "#f2ad55";
    ctx.globalAlpha = 0.8;
    ctx.fillRect(3, -1.4, 5, 1.3);
    ctx.globalAlpha = 1;
  }
  if (flash > 0.01) {
    const fx = len + (kind === "svd" ? 12 : 6);
    const rad = 7 + flash * 16;
    glowDot(ctx, fx, 0, rad, "#fff0c0", Math.min(1, flash * 10));
    ctx.fillStyle = "rgba(255,240,190,0.95)";
    ctx.beginPath();
    ctx.moveTo(fx, 0);
    ctx.lineTo(fx + 8 + flash * 12, -4);
    ctx.lineTo(fx + 5 + flash * 8, 0);
    ctx.lineTo(fx + 8 + flash * 12, 4);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
}

/* ---------- человекоподобные ---------- */

const NPC_LOOKS = {
  sedoy: { coat: "#65553f", coat2: "#4b3f2f", accent: "#d9b36c", pants: "#3c352b", skin: "#c99f7c", hat: "beanie", beard: true, pack: "#5a4a35", packSize: 0.9 },
  shtil: { coat: "#434f55", coat2: "#333c41", accent: "#7f8f91", pants: "#33383a", skin: "#c49a78", hat: "cap", goggles: true, pack: "#403c32", packSize: 0.8, tool: true },
  pilyulya: { coat: "#cfccb9", coat2: "#a9a591", accent: "#c05a45", pants: "#4a4a42", skin: "#d2a888", hat: "medic", pack: "#6b5a44", packSize: 0.7, bag: true },
  provodnik: { coat: "#595a43", coat2: "#40412f", accent: "#9db58a", pants: "#3b3a2c", skin: "#bf9672", hat: "hood", pack: "#5e4c36", packSize: 1.1, staff: true },
  voron: { coat: "#48584f", coat2: "#34423c", accent: "#9fb4a8", pants: "#333a35", skin: "#c29a7a", hat: "officer", armor: true, pack: "#3e443d", packSize: 0.6, weapon: "akm" },
  veres: { coat: "#c8d1ce", coat2: "#8e9a98", accent: "#7fa9c9", pants: "#4e5658", skin: "#d1ac8d", hat: "none", glasses: true, pack: "#465055", packSize: 0.6, tablet: true },
};

const ENEMY_LOOKS = {
  bandit: { coat: "#514538", coat2: "#3b3229", accent: "#c05a45", pants: "#35312b", skin: "#b88e6e", hat: "balaclava", armor: false, pack: "#4a3e30", packSize: 0.8, weapon: "pm" },
  bandit_veteran: { coat: "#453b31", coat2: "#302a24", accent: "#c05a45", pants: "#302c27", skin: "#b88e6e", hat: "beanie", armor: true, pack: "#3f352a", packSize: 0.9, weapon: "akm" },
  merc: { coat: "#3e4a4d", coat2: "#2c3638", accent: "#c05a45", pants: "#2c3335", skin: "#b58c6d", hat: "helmet", armor: true, pack: "#354044", packSize: 0.9, weapon: "akm" },
  order: { coat: "#48584f", coat2: "#34423c", accent: "#9fb4a8", pants: "#333a35", skin: "#c29a7a", hat: "helmet", armor: true, pack: "#3e443d", packSize: 0.6, weapon: "akm" },
  guardian: { coat: "#303c44", coat2: "#222b31", accent: "#7fe7ff", pants: "#242b30", skin: "#8e8a80", hat: "visor", armor: true, pack: null, packSize: 0, weapon: "groza" },
  baron: { coat: "#4f332b", coat2: "#33211c", accent: "#e8a84a", pants: "#2e2521", skin: "#bd9272", hat: "bald", armor: true, pack: null, packSize: 0, weapon: "akm", boss: true },
};

function drawHead(ctx, look, o, bob) {
  const hx = o.bobX || 0, hy = -44 + (o.bob || 0);
  // шея.
  ctx.fillStyle = look.skin;
  ctx.fillRect(hx - 3, hy + 6, 6, 5);
  // голова.
  ctx.fillStyle = look.skin;
  ctx.beginPath();
  ctx.ellipse(hx, hy, 7.2, 7.8, 0, 0, TAU);
  ctx.fill();
  // тень под подбородком.
  ctx.fillStyle = "rgba(0,0,0,0.18)";
  ctx.beginPath();
  ctx.ellipse(hx, hy + 3, 5.6, 3.4, 0, 0, Math.PI);
  ctx.fill();
  // глаза.
  const eyeDir = o.lookDir || 0;
  ctx.fillStyle = look.eye || "#2b241c";
  ctx.beginPath();
  ctx.arc(hx - 2.6 + eyeDir, hy - 0.4, 1.15, 0, TAU);
  ctx.arc(hx + 2.6 + eyeDir, hy - 0.4, 1.15, 0, TAU);
  ctx.fill();
  if (o.eyeGlow) {
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    glowDot(ctx, hx + eyeDir, hy - 0.4, 6, o.eyeGlow, 0.7);
    ctx.restore();
  }
  // головной убор.
  if (look.hat === "beanie") {
    ctx.fillStyle = look.accent || look.coat2;
    ctx.beginPath();
    ctx.ellipse(hx, hy - 4.2, 7.6, 5.2, 0, Math.PI, TAU);
    ctx.fill();
    ctx.fillRect(hx - 7.4, hy - 4.8, 14.8, 2.4);
  } else if (look.hat === "hood") {
    ctx.fillStyle = look.coat2;
    ctx.beginPath();
    ctx.ellipse(hx, hy - 1, 9.2, 9.6, 0, 0, TAU);
    ctx.fill();
    ctx.fillStyle = look.skin;
    ctx.beginPath();
    ctx.ellipse(hx + 0.6, hy + 0.6, 5.6, 6.2, 0, 0, TAU);
    ctx.fill();
  } else if (look.hat === "medic") {
    ctx.fillStyle = "#e6e2d0";
    ctx.beginPath();
    ctx.ellipse(hx, hy - 4.6, 7.4, 4.5, 0, Math.PI, TAU);
    ctx.fill();
    ctx.fillStyle = look.accent;
    ctx.fillRect(hx - 1, hy - 8.6, 2, 5.2);
    ctx.fillRect(hx - 2.8, hy - 7.2, 5.6, 2);
  } else if (look.hat === "cap") {
    ctx.fillStyle = "#30383c";
    ctx.beginPath();
    ctx.ellipse(hx, hy - 4.4, 7.3, 4.8, 0, Math.PI, TAU);
    ctx.fill();
    ctx.fillRect(hx - 8.4 + eyeDir, hy - 4.2, 16.8, 2.1);
  } else if (look.hat === "officer") {
    ctx.fillStyle = "#3a473f";
    ctx.beginPath();
    ctx.ellipse(hx, hy - 5.6, 7.8, 4.6, 0, Math.PI, TAU);
    ctx.fill();
    ctx.fillStyle = "#28332d";
    ctx.beginPath();
    ctx.moveTo(hx - 7.8, hy - 4.4);
    ctx.lineTo(hx + 11.4, hy - 3.4);
    ctx.lineTo(hx + 9, hy - 0.4);
    ctx.lineTo(hx - 7.8, hy - 2.2);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = look.accent;
    ctx.fillRect(hx - 2, hy - 8.2, 4, 2);
  } else if (look.hat === "balaclava") {
    ctx.fillStyle = "#2f2c28";
    ctx.beginPath();
    ctx.ellipse(hx, hy - 0.6, 7.5, 8, 0, 0, TAU);
    ctx.fill();
    ctx.fillStyle = look.skin;
    ctx.beginPath();
    ctx.ellipse(hx + 0.2, hy - 1.8, 4.6, 2.6, 0, 0, TAU);
    ctx.fill();
    ctx.fillStyle = "#1e1c19";
    ctx.beginPath();
    ctx.arc(hx - 2.3 + eyeDir, hy - 1.6, 1.2, 0, TAU);
    ctx.arc(hx + 2.7 + eyeDir, hy - 1.6, 1.2, 0, TAU);
    ctx.fill();
    ctx.fillStyle = "#c05a45";
    ctx.fillRect(hx - 7.2, hy - 2.2, 14.4, 1.5);
  } else if (look.hat === "helmet") {
    ctx.fillStyle = "#39433f";
    ctx.beginPath();
    ctx.ellipse(hx, hy - 2.2, 8.8, 8.6, 0, Math.PI, TAU);
    ctx.fill();
    ctx.fillRect(hx - 8.8, hy - 2.6, 17.6, 2.4);
    ctx.fillStyle = "#282e2b";
    ctx.fillRect(hx - 5.4 + eyeDir, hy - 1, 10.8, 3);
    ctx.fillStyle = look.accent || "#9fb4a8";
    ctx.globalAlpha = 0.6;
    ctx.fillRect(hx - 4 + eyeDir, hy - 0.2, 8, 1.2);
    ctx.globalAlpha = 1;
  } else if (look.hat === "visor") {
    ctx.fillStyle = "#2a343a";
    ctx.beginPath();
    ctx.ellipse(hx, hy - 1.2, 8.4, 8.8, 0, 0, TAU);
    ctx.fill();
    ctx.fillStyle = "#0e1518";
    ctx.beginPath();
    ctx.ellipse(hx + 0.5, hy - 0.8, 6.8, 3.4, 0, 0, TAU);
    ctx.fill();
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    glowDot(ctx, hx + 0.5, hy - 0.8, 8, "#7fe7ff", 0.9);
    ctx.restore();
    ctx.fillStyle = "#9ff3ff";
    ctx.fillRect(hx - 4.2, hy - 1.3, 9.4, 1.2);
  } else if (look.hat === "hood") {
    // already handled
  } else if (look.hat === "bald") {
    ctx.fillStyle = "rgba(40,25,20,0.35)";
    ctx.beginPath();
    ctx.ellipse(hx, hy - 5.4, 6.4, 2.6, 0, 0, Math.PI);
    ctx.fill();
    ctx.strokeStyle = "#7e3a30";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(hx - 4, hy - 1.5);
    ctx.lineTo(hx - 1, hy + 1.2);
    ctx.stroke();
  }
  // борода.
  if (look.beard) {
    ctx.fillStyle = "#a8a294";
    ctx.beginPath();
    ctx.ellipse(hx, hy + 5.4, 5.6, 4.4, 0, 0, Math.PI);
    ctx.fill();
    ctx.fillStyle = "#8e887c";
    ctx.beginPath();
    ctx.ellipse(hx, hy + 4.4, 4.2, 2.2, 0, 0, Math.PI);
    ctx.fill();
  }
  // очки/маска.
  if (look.glasses) {
    ctx.strokeStyle = "#3a3a38";
    ctx.lineWidth = 1.3;
    ctx.beginPath();
    ctx.arc(hx - 2.6, hy - 0.4, 2.6, 0, TAU);
    ctx.arc(hx + 2.8, hy - 0.4, 2.6, 0, TAU);
    ctx.moveTo(hx - 0.2, hy - 0.4);
    ctx.lineTo(hx + 0.4, hy - 0.4);
    ctx.stroke();
    ctx.fillStyle = "rgba(180,230,240,0.25)";
    ctx.beginPath();
    ctx.arc(hx - 2.6, hy - 0.8, 2.1, 0, TAU);
    ctx.arc(hx + 2.8, hy - 0.8, 2.1, 0, TAU);
    ctx.fill();
  }
  if (look.goggles) {
    ctx.fillStyle = "#222b2c";
    ctx.beginPath();
    ctx.ellipse(hx, hy - 1.4, 6.8, 3.2, 0, 0, TAU);
    ctx.fill();
    ctx.fillStyle = "rgba(127,231,255,0.45)";
    ctx.beginPath();
    ctx.ellipse(hx - 2.6 + eyeDir, hy - 1.6, 2.1, 1.8, 0, 0, TAU);
    ctx.ellipse(hx + 2.8 + eyeDir, hy - 1.6, 2.1, 1.8, 0, 0, TAU);
    ctx.fill();
  }
  if (o.mask) {
    // респиратор.
    ctx.fillStyle = "#2c2f2b";
    ctx.beginPath();
    ctx.ellipse(hx, hy + 2.6, 5.2, 4.2, 0, 0, TAU);
    ctx.fill();
    ctx.fillStyle = "#454a42";
    ctx.beginPath();
    ctx.arc(hx - 4.6, hy + 3.4, 2.1, 0, TAU);
    ctx.arc(hx + 4.6, hy + 3.4, 2.1, 0, TAU);
    ctx.fill();
    ctx.fillStyle = "#1b1d1a";
    ctx.beginPath();
    ctx.arc(hx - 4.6, hy + 3.4, 1, 0, TAU);
    ctx.arc(hx + 4.6, hy + 3.4, 1, 0, TAU);
    ctx.fill();
  }
}

/**
 * Универсальный человекоподобный персонаж.
 * o: { look, aim (screen angle), walk, moving, time, seed, weapon, flash, player, scale, crouch, alpha, hitFlash }
 */
function drawHumanoid(ctx, o) {
  const look = o.look || {};
  const t = o.time || 0;
  const aim = o.aim || 0;
  const moving = !!o.moving;
  const walk = o.walk || 0;
  const scale = o.scale || 1;
  const flash = o.flash || 0;
  const bob = (moving ? Math.sin(walk * 2) * 1.3 : Math.sin(t * 1.7 + (o.seed || 0)) * 0.5) + (o.crouch ? 4 : 0);
  const legSwing = moving ? Math.sin(walk) * 4.8 : 0;
  const dirX = Math.cos(aim);
  const lookDir = clamp(dirX * 1.8, -2.2, 2.2);

  ctx.save();
  ctx.globalAlpha = o.alpha != null ? o.alpha : 1;
  ctx.scale(scale, scale);
  shadow(ctx, o.player ? 16 : 14, o.player ? 6.5 : 5.6, 0.4);

  // Ноги.
  const hipY = -18 + bob * 0.4;
  const legColor = look.pants || "#33352c";
  const bootColor = look.boots || "#211f1a";
  for (const s of [-1, 1]) {
    const swing = s === -1 ? legSwing : -legSwing;
    const footX = s * 5.2 + swing * 0.8;
    const footY = -1 + (moving ? Math.max(0, swing * 0.5) : 0);
    limb(ctx, s * 4.6, hipY, footX, footY - 2, 6.4, legColor);
    ctx.fillStyle = bootColor;
    rr(ctx, footX - 4, footY - 4.6, 8.4, 5, 2.2);
    ctx.fill();
  }

  // Рюкзак (за спиной).
  if (look.pack) {
    const ps = look.packSize || 0.9;
    ctx.save();
    ctx.translate(-5 + (dirX < -0.2 ? 12 : 0), -29 + bob);
    ctx.rotate(-0.08 * dirX);
    ctx.fillStyle = look.pack;
    rr(ctx, -8 * ps, -8 * ps, 15 * ps, 18 * ps, 4.5);
    ctx.fill();
    ctx.fillStyle = "rgba(0,0,0,0.25)";
    rr(ctx, -8 * ps, 2 * ps, 15 * ps, 4 * ps, 2);
    ctx.fill();
    ctx.fillStyle = look.accent || "#8b7a5a";
    ctx.globalAlpha = 0.75;
    ctx.fillRect(-2 * ps, -6 * ps, 2.2 * ps, 12 * ps);
    ctx.globalAlpha = 1;
    // Скатка/котелок.
    ctx.fillStyle = "#5c5847";
    rr(ctx, -9 * ps, -11 * ps, 15 * ps, 4.6 * ps, 2.4);
    ctx.fill();
    ctx.restore();
  } else if (o.player) {
    ctx.save();
    ctx.translate(-6 + (dirX < -0.2 ? 12 : 0), -29 + bob);
    ctx.fillStyle = "#544835";
    rr(ctx, -8, -8, 15, 18, 4.5);
    ctx.fill();
    ctx.restore();
  }

  // Торс.
  ctx.save();
  ctx.translate(0, bob);
  // Куртка.
  const coat = look.coat || "#4d4f3c";
  const coat2 = look.coat2 || "#3d3f30";
  const torsoGrad = ctx.createLinearGradient(-10, -38, 10, -16);
  torsoGrad.addColorStop(0, coat);
  torsoGrad.addColorStop(1, coat2);
  ctx.fillStyle = torsoGrad;
  ctx.beginPath();
  ctx.moveTo(-10, -33);
  ctx.quadraticCurveTo(-12, -24, -9, -16);
  ctx.lineTo(9, -16);
  ctx.quadraticCurveTo(12, -24, 10, -33);
  ctx.quadraticCurveTo(0, -37, -10, -33);
  ctx.closePath();
  ctx.fill();
  // Бронепластины / разгрузка.
  if (look.armor || o.player) {
    ctx.fillStyle = look.armorColor || "#3b3d32";
    rr(ctx, -8, -32, 16, 13, 3.5);
    ctx.fill();
    ctx.strokeStyle = "rgba(255,220,160,0.16)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(-6, -27); ctx.lineTo(6, -27);
    ctx.moveTo(-6, -23); ctx.lineTo(6, -23);
    ctx.stroke();
    // Подсумки.
    ctx.fillStyle = look.accent || "#b58c4a";
    for (let i = -1; i <= 1; i++) {
      rr(ctx, i * 5.6 - 2.4, -20.5, 4.8, 5.2, 1.8);
      ctx.fill();
    }
  }
  // Ремень.
  ctx.fillStyle = "#25231d";
  ctx.fillRect(-9, -18, 18, 2.7);
  ctx.fillStyle = look.accent || "#c9a35c";
  ctx.fillRect(-2, -18.4, 4, 3.4);
  // Плечи/рукава.
  ctx.fillStyle = coat2;
  ctx.beginPath();
  ctx.ellipse(-9.4, -31.5, 4.2, 5.4, 0.2, 0, TAU);
  ctx.ellipse(9.4, -31.5, 4.2, 5.4, -0.2, 0, TAU);
  ctx.fill();
  ctx.restore();

  // Голова.
  const headBob = (moving ? Math.sin(walk * 2) * 0.9 : Math.sin(t * 1.7 + (o.seed || 0)) * 0.4) + (o.crouch ? 4 : 0);
  drawHead(ctx, { ...look, eye: o.eyeGlow || look.eye }, { bob: headBob, bobX: dirX * 1.4, lookDir, eyeGlow: o.eyeGlow, mask: o.player || look.mask }, bob);

  // Шарф/воротник (игрок и некоторые NPC).
  if (o.player) {
    ctx.save();
    ctx.translate(0, bob);
    ctx.fillStyle = "#d98f45";
    ctx.beginPath();
    ctx.moveTo(-9, -34);
    ctx.quadraticCurveTo(0, -38.5, 9, -34);
    ctx.quadraticCurveTo(5, -29, -4, -30.5);
    ctx.closePath();
    ctx.fill();
    // Развевающийся конец шарфа.
    const sway = Math.sin(t * 2.6) * 2.4;
    ctx.strokeStyle = "#e8a45a";
    ctx.lineWidth = 3.4;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(-7, -33);
    ctx.quadraticCurveTo(-13 - dirX * 2, -28 + sway, -16 - dirX * 4, -20 + sway * 1.4);
    ctx.stroke();
    ctx.restore();
  }
  if (look.bag) {
    // Медицинская сумка.
    ctx.save();
    ctx.translate(dirX < 0 ? 11 : -11, -17 + bob);
    ctx.fillStyle = "#b9b29a";
    rr(ctx, -5, -6, 10, 9, 2.5);
    ctx.fill();
    ctx.fillStyle = "#c05a45";
    ctx.fillRect(-1.5, -3.5, 3, 5);
    ctx.fillRect(-3, -2, 6, 2);
    ctx.restore();
  }

  // Оружие в руках.
  const weapon = o.weapon || look.weapon || (o.player ? "pm" : null);
  const handY = -27 + bob;
  if (weapon) {
    ctx.save();
    ctx.translate(2 + dirX * 2, handY);
    ctx.rotate(aim);
    if (o.crouch) ctx.translate(0, 2);
    // Руки.
    ctx.fillStyle = look.sleeve || look.coat2 || "#3a3b30";
    rr(ctx, -2, -3.4, 13, 5, 2.4);
    ctx.fill();
    ctx.fillStyle = look.skin || "#c49a78";
    ctx.beginPath();
    ctx.arc(10.5, 0, 3.2, 0, TAU);
    ctx.fill();
    // Приклад у плеча.
    drawGun(ctx, weapon, o.gunColor || "#2b2d29", look.accent || "#7a6d4e", o.flash || 0);
    ctx.restore();
    // Вторая рука (поддерживает).
    if (weapon !== "pm" && weapon !== "knife") {
      ctx.save();
      ctx.translate(-4 + dirX * 2, handY + 1);
      ctx.rotate(aim);
      ctx.fillStyle = look.sleeve || look.coat2 || "#3a3b30";
      rr(ctx, 0, -2.4, 11, 4.4, 2);
      ctx.fill();
      ctx.fillStyle = look.skin || "#c49a78";
      ctx.beginPath();
      ctx.arc(10, 0, 2.8, 0, TAU);
      ctx.fill();
      ctx.restore();
    }
  } else {
    // Руки опущены.
    ctx.fillStyle = look.coat2 || "#3a3b30";
    rr(ctx, -12 + dirX, -27 + bob, 6, 13, 3);
    ctx.fill();
    rr(ctx, 6 + dirX, -27 + bob, 6, 13, 3);
    ctx.fill();
    ctx.fillStyle = look.skin || "#c49a78";
    ctx.beginPath();
    ctx.arc(-9.4 + dirX, -14 + bob, 2.7, 0, TAU);
    ctx.arc(8.6 + dirX, -14 + bob, 2.7, 0, TAU);
    ctx.fill();
  }
  if (look.staff) {
    ctx.save();
    ctx.strokeStyle = "#6d5b3e";
    ctx.lineWidth = 2.8;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(15, 2);
    ctx.lineTo(13, -48 + bob);
    ctx.stroke();
    ctx.fillStyle = "#d9b36c";
    ctx.beginPath();
    ctx.arc(13, -49 + bob, 2.8, 0, TAU);
    ctx.fill();
    ctx.restore();
  }
  if (look.tool) {
    ctx.save();
    ctx.strokeStyle = "#9a9584";
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(-11, -12 + bob);
    ctx.lineTo(-8, -30 + bob);
    ctx.stroke();
    ctx.fillStyle = "#8a5a35";
    ctx.fillRect(-13, -35 + bob, 9, 5);
    ctx.restore();
  }
  if (look.tablet) {
    ctx.save();
    ctx.translate(10 + dirX, -20 + bob);
    ctx.fillStyle = "#232c2e";
    rr(ctx, -3, -5, 7, 11, 1.4);
    ctx.fill();
    ctx.fillStyle = "rgba(127,231,255,0.8)";
    ctx.fillRect(-2, -3.4, 5, 5.4);
    ctx.restore();
  }
  if (flash > 0.01) {
    glowDot(ctx, 12, handY, 26, "#ffe0a0", Math.min(0.8, flash * 8));
  }
  if (o.hitFlash > 0) {
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    ctx.fillStyle = `rgba(255,190,150,${o.hitFlash * 1.8})`;
    ctx.beginPath();
    ctx.ellipse(0, -26, 15, 22, 0, 0, TAU);
    ctx.fill();
    ctx.restore();
  }
  ctx.restore();
}

/* ---------- игрок ---------- */

export function drawPlayer(ctx, game, opts = {}) {
  const p = game.state.player;
  const t = opts.time ?? game.visualTime;
  const screenAim = screenAimAngle(game.aim.angle);
  const moving = opts.moving;
  const look = {
    coat: "#50533f", coat2: "#3a3d2f", accent: "#e8a45a", pants: "#33352b",
    boots: "#221f1a", skin: "#c89c7a", pack: "#5d4d37", packSize: 1.0, armorColor: "#3c3f33",
  };
  const w = game.getActiveWeapon();
  const weapon = w ? w.def.id : "knife";
  const flash = game.muzzleFlash || 0;
  const invuln = (p.invuln || 0) > 0 && Math.floor(t * 18) % 2 === 0;
  drawHumanoid(ctx, {
    look, aim: screenAim, walk: opts.walk || 0, moving, time: t, seed: 1.7,
    weapon, flash, player: true, eyeGlow: "#ffcf8a", playerGlow: true,
    alpha: invuln ? 0.65 : 1, hitFlash: game.hurtFlash > 0.3 ? 0.3 : 0,
  });
  // Фонарь на плече.
  if (p.flashlight) {
    ctx.save();
    ctx.fillStyle = "#d9d2b8";
    ctx.beginPath();
    ctx.arc(6, -36, 2.1, 0, TAU);
    ctx.fill();
    ctx.globalCompositeOperation = "lighter";
    glowDot(ctx, 6, -36, 9, "#ffe7b0", 0.45);
    ctx.restore();
  }
  // Индикатор рывка/неуязвимости.
  if ((p.invuln || 0) > 0 && game.dodgeT > 0) {
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    ctx.strokeStyle = "rgba(255,220,160,0.55)";
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.ellipse(0, 1, 18, 9, 0, 0, TAU);
    ctx.stroke();
    ctx.restore();
  }
}

/* ---------- NPC ---------- */

export function drawNpc(ctx, npc, game, t) {
  const def = game.constructor ? null : null;
  const look = NPC_LOOKS[npc.npcId] || NPC_LOOKS.sedoy;
  const bob = Math.sin(t * 1.4 + (npc.x + npc.y) * 0.7);
  const screenAim = screenAimAngle(((npc.x + npc.y) * 0.4) % TAU);
  drawHumanoid(ctx, {
    look, aim: screenAim, moving: false, time: t, seed: npc.x + npc.y,
    weapon: look.weapon || null, flash: 0, eyeGlow: null,
  });
  // Лёгкое покачивание.
  if (bob > 0.9) { /* idle */ }
}

/* ---------- враги ---------- */

export function drawEnemy(ctx, e, game, t) {
  const def = e.def;
  const kind = def.kind;
  const pal = def.palette || {};
  const moving = e.state === "chase" || e.state === "patrol";
  const walk = (t * (e.speed || 3) * 2.4 + (e.uid.charCodeAt(2) || 0) * 0.2) % TAU;
  const screenAim = screenAimAngle(e.attackAim || e.angle || 0);
  const flash = 0;
  const hitFlash = e.hitFlash > 0 ? clamp01(e.hitFlash / 0.14) : 0;
  const windup = e.windup > 0 ? 1 - clamp01(e.windup / (e.windupMax || 0.5)) : 0;

  if (kind === "dog" || kind === "boar") {
    drawQuadruped(ctx, e, kind, moving, walk, (e.angle || 0), t, hitFlash, pal);
    return;
  }
  if (kind === "bloodsucker") {
    const alpha = e.cloak ? 0.28 + 0.12 * Math.sin(t * 3 + e.x) : 1;
    drawHumanoid(ctx, {
      look: { coat: "#4a3b40", coat2: "#33292d", accent: pal.accent || "#c96a5a", pants: "#2c2528", boots: "#1c1818", skin: "#9c8c7e", pack: null, armor: false, hat: "hood", packSize: 0 },
      aim: screenAim, moving, walk, time: t, seed: e.x + e.y, weapon: null,
      eyeGlow: "#ff6a4a", alpha, scale: 1.16, flash: 0, hitFlash,
      crouch: e.windup > 0, gunColor: "#3a2c2c",
    });
    // Щупальца у лица.
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.translate(0, -46);
    ctx.strokeStyle = "#7e4b4b";
    ctx.lineWidth = 2.6;
    ctx.lineCap = "round";
    for (let i = 0; i < 4; i++) {
      const a = -0.9 + i * 0.6 + Math.sin(t * 3 + i) * 0.2;
      ctx.beginPath();
      ctx.moveTo(0, 2);
      ctx.quadraticCurveTo(Math.cos(a) * 10, 7 + Math.sin(a) * 3, Math.cos(a) * 16, 13 + Math.sin(a) * 5);
      ctx.stroke();
    }
    ctx.fillStyle = "#ff6a4a";
    ctx.beginPath();
    ctx.arc(-3, 0, 1.7, 0, TAU);
    ctx.arc(3, 0, 1.7, 0, TAU);
    ctx.fill();
    ctx.restore();
    if (alpha < 0.6) {
      ctx.save();
      ctx.globalAlpha = 0.2;
      ctx.strokeStyle = "#c96a5a";
      ctx.lineWidth = 1;
      for (let r = 12; r < 26; r += 6) {
        ctx.beginPath();
        ctx.ellipse(0, -22, r, r * 0.45, 0, 0, TAU);
        ctx.stroke();
      }
      ctx.restore();
    }
    return;
  }
  if (kind === "snork") {
    drawSnork(ctx, e, moving, walk, screenAim, t, hitFlash, pal, windup);
    return;
  }
  if (kind === "controller") {
    drawController(ctx, e, t, hitFlash, pal);
    return;
  }
  if (kind === "giant") {
    drawGiant(ctx, e, moving, walk, screenAim, t, hitFlash, pal, windup);
    return;
  }
  if (kind === "echo_guardian") {
    drawEchoGuardian(ctx, e, t, hitFlash, pal, windup);
    return;
  }
  // Люди: бандиты, наёмники, орден, стражи, Барон.
  const look = { ...(ENEMY_LOOKS[kind] || ENEMY_LOOKS.bandit) };
  if (e.enraged || e.phase >= 2) look.accent = "#ff7a4a";
  if (e.id === "baron") look.weapon = e.phase >= 2 ? "saiga" : "akm";
  drawHumanoid(ctx, {
    look, aim: screenAim, moving, walk, time: t, seed: e.x + e.y,
    weapon: look.weapon || "pm", flash: e.muzzleT || 0, eyeGlow: look.hat === "visor" ? "#7fe7ff" : null,
    scale: def.drawScale || 1, hitFlash,
    gunColor: e.id === "baron" ? "#3a2f27" : "#2b2d29",
  });
  // Аура босса.
  if (e.id === "baron") {
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    const r = 16 + Math.sin(t * 3) * 2;
    const g = ctx.createRadialGradient(0, -26, 2, 0, -26, r + 14);
    g.addColorStop(0, "rgba(255,150,80,0.18)");
    g.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(0, -26, r + 14, 0, TAU);
    ctx.fill();
    ctx.restore();
  }
}

function drawQuadruped(ctx, e, kind, moving, walk, worldAngle, t, hitFlash, pal) {
  const isBoar = kind === "boar";
  const scale = isBoar ? 1.22 : 1.0;
  const aim = screenAimAngle(worldAngle);
  ctx.save();
  ctx.scale(scale, scale);
  shadow(ctx, isBoar ? 22 : 16, isBoar ? 9 : 6.5, 0.38);
  ctx.rotate(aim);
  // Ноги.
  const legColor = isBoar ? "#3d2f25" : "#39352f";
  const swing = moving ? Math.sin(walk) * 4 : 0;
  for (const [lx, ph] of [[-11, 1], [-6, -1], [8, -1], [13, 1]]) {
    limb(ctx, lx, -13, lx + swing * ph * 0.7, -1, isBoar ? 4.6 : 3.4, legColor);
  }
  // Тело.
  if (isBoar) {
    const g = ctx.createLinearGradient(0, -32, 0, -8);
    g.addColorStop(0, "#6e5846");
    g.addColorStop(1, "#46372b");
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.ellipse(0, -21, 22, 13.5, 0, 0, TAU);
    ctx.fill();
    // Горб.
    ctx.fillStyle = "#5a4838";
    ctx.beginPath();
    ctx.ellipse(-5, -30, 12, 7.5, -0.1, 0, TAU);
    ctx.fill();
    // Щетина.
    ctx.strokeStyle = "#2e251d";
    ctx.lineWidth = 1.4;
    for (let i = 0; i < 7; i++) {
      ctx.beginPath();
      ctx.moveTo(-13 + i * 3.6, -33);
      ctx.lineTo(-14 + i * 3.6, -39 - (i % 2) * 2);
      ctx.stroke();
    }
    // Голова.
    ctx.fillStyle = "#5d4a39";
    ctx.beginPath();
    ctx.ellipse(22, -20, 11, 9, 0.25, 0, TAU);
    ctx.fill();
    ctx.fillStyle = "#4a3a2c";
    ctx.beginPath();
    ctx.ellipse(30, -16, 6.5, 5.2, 0.2, 0, TAU);
    ctx.fill();
    // Клыки.
    ctx.fillStyle = "#e6dcc0";
    for (const s of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(32, -15 + s * 2);
      ctx.quadraticCurveTo(39, -17 + s * 5, 40, -20 + s * 6);
      ctx.quadraticCurveTo(35, -17 + s * 3, 32, -11 + s * 2);
      ctx.closePath();
      ctx.fill();
    }
    // Глаза.
    ctx.fillStyle = pal.eye || "#f2ad55";
    ctx.beginPath();
    ctx.arc(25, -23, 1.8, 0, TAU);
    ctx.fill();
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    glowDot(ctx, 25, -23, 7, "#ffb45e", 0.6);
    ctx.restore();
    // Раны/шрамы.
    ctx.strokeStyle = "rgba(120,50,40,0.7)";
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(-4, -27); ctx.lineTo(4, -21);
    ctx.moveTo(1, -28); ctx.lineTo(8, -23);
    ctx.stroke();
  } else {
    // Слепой пёс.
    const g = ctx.createLinearGradient(0, -28, 0, -8);
    g.addColorStop(0, "#6b6257");
    g.addColorStop(1, "#453f37");
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.ellipse(0, -17, 16, 8.6, 0, 0, TAU);
    ctx.fill();
    // Ребра/шерсть.
    ctx.strokeStyle = "rgba(30,26,22,0.45)";
    ctx.lineWidth = 1.3;
    for (let i = 0; i < 4; i++) {
      ctx.beginPath();
      ctx.moveTo(-8 + i * 5, -24);
      ctx.quadraticCurveTo(-6 + i * 5, -17, -9 + i * 5, -10);
      ctx.stroke();
    }
    // Хвост.
    ctx.strokeStyle = "#4b443b";
    ctx.lineWidth = 3;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(-14, -18);
    ctx.quadraticCurveTo(-24, -22 + Math.sin(t * 6 + e.x) * 2, -27, -14);
    ctx.stroke();
    // Голова.
    ctx.fillStyle = "#5a5349";
    ctx.beginPath();
    ctx.ellipse(16, -21, 9.5, 7.2, 0.2, 0, TAU);
    ctx.fill();
    ctx.fillStyle = "#4a433b";
    ctx.beginPath();
    ctx.moveTo(23, -21);
    ctx.lineTo(31, -18.5);
    ctx.lineTo(29, -15.5);
    ctx.lineTo(22, -16);
    ctx.closePath();
    ctx.fill();
    // Уши.
    ctx.fillStyle = "#3f3933";
    ctx.beginPath();
    ctx.moveTo(11, -26); ctx.lineTo(8, -35); ctx.lineTo(16, -28);
    ctx.closePath();
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(16, -27); ctx.lineTo(17, -36); ctx.lineTo(22, -27);
    ctx.closePath();
    ctx.fill();
    // Шрам через морду.
    ctx.strokeStyle = "rgba(150,70,55,0.8)";
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(15, -26); ctx.lineTo(21, -18);
    ctx.stroke();
    // Глаза (слепые, мутные, но с отсветом).
    ctx.fillStyle = pal.eye || "#e8563f";
    ctx.beginPath();
    ctx.arc(20, -23.4, 1.5, 0, TAU);
    ctx.fill();
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    glowDot(ctx, 20, -23.4, 5.5, "#ff8a5a", 0.55);
    ctx.restore();
    // Зубы.
    ctx.fillStyle = "#ded6c0";
    for (let i = 0; i < 3; i++) {
      ctx.beginPath();
      ctx.moveTo(26 + i * 1.8, -18);
      ctx.lineTo(27 + i * 1.8, -15.2);
      ctx.lineTo(28.4 + i * 1.8, -17.8);
      ctx.closePath();
      ctx.fill();
    }
  }
  if (hitFlash > 0) {
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    ctx.fillStyle = `rgba(255,190,140,${hitFlash * 0.55})`;
    ctx.beginPath();
    ctx.ellipse(0, -19, 24 * (isBoar ? 1 : 0.8), 14 * (isBoar ? 1 : 0.8), 0, 0, TAU);
    ctx.fill();
    ctx.restore();
  }
  ctx.restore();
}

function drawSnork(ctx, e, moving, walk, aim, t, hitFlash, pal, windup) {
  const crouch = windup > 0;
  ctx.save();
  ctx.scale(1.02, 1.02);
  shadow(ctx, 15, 6, 0.38);
  ctx.rotate(clamp(Math.sin(aim) * 0.4, -0.45, 0.45));
  const bob = moving ? Math.sin(walk * 2) * 1.6 : Math.sin(t * 2.2 + e.x) * 0.8;
  // Ноги.
  const legSwing = moving ? Math.sin(walk) * 6 : 0;
  for (const s of [-1, 1]) {
    const sw = s === -1 ? legSwing : -legSwing;
    limb(ctx, s * 5, -20, s * 6 + sw, -2, 5.2, "#3f3d38");
    ctx.fillStyle = "#24221f";
    rr(ctx, s * 6 + sw - 4, -5, 8, 4.6, 2);
    ctx.fill();
  }
  // Сгорбленное тело.
  const g = ctx.createLinearGradient(0, -42, 0, -14);
  g.addColorStop(0, pal.body || "#62605a");
  g.addColorStop(1, "#3e3c37");
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.moveTo(-12, -31);
  ctx.quadraticCurveTo(-16, -42 + bob, -3, -43 + bob);
  ctx.quadraticCurveTo(13, -42 + bob, 12, -28 + bob);
  ctx.lineTo(8, -16 + bob);
  ctx.lineTo(-9, -16 + bob);
  ctx.closePath();
  ctx.fill();
  // Ребра/шрамы.
  ctx.strokeStyle = "rgba(30,28,24,0.5)";
  ctx.lineWidth = 1.4;
  for (let i = 0; i < 3; i++) {
    ctx.beginPath();
    ctx.moveTo(-8 + i * 2, -36 + bob);
    ctx.quadraticCurveTo(-4 + i * 2, -30 + bob, -8 + i * 2, -23 + bob);
    ctx.stroke();
  }
  // Длинные руки.
  const armSwing = moving ? Math.sin(walk + 1) * 5 : Math.sin(t * 2 + 1) * 1.5;
  for (const s of [-1, 1]) {
    limb(ctx, s * 10, -33 + bob, s * 18 + (crouch ? -3 : 0), -20 + (crouch ? 7 : 0) + armSwing * (s > 0 ? 1 : 0.5), 5, "#55524b");
    ctx.fillStyle = "#6b6760";
    ctx.beginPath();
    ctx.arc(s * 18 + (crouch ? -3 : 0), -19 + (crouch ? 7 : 0) + armSwing * (s > 0 ? 1 : 0.5), 4.2, 0, TAU);
    ctx.fill();
    // Когти.
    ctx.strokeStyle = "#d8d2bd";
    ctx.lineWidth = 1.4;
    for (let k = -1; k <= 1; k++) {
      ctx.beginPath();
      ctx.moveTo(s * 20 + k * 1.6, -17 + (crouch ? 7 : 0) + armSwing * (s > 0 ? 1 : 0.5));
      ctx.lineTo(s * 23 + k * 2, -13 + (crouch ? 7 : 0) + armSwing * (s > 0 ? 1 : 0.5));
      ctx.stroke();
    }
  }
  // Голова в противогазе.
  const hx = 4, hy = -47 + bob + (crouch ? 4 : 0);
  ctx.fillStyle = "#514e47";
  ctx.beginPath();
  ctx.ellipse(hx, hy, 8.5, 8.8, 0, 0, TAU);
  ctx.fill();
  // Маска.
  ctx.fillStyle = "#2c2e2b";
  ctx.beginPath();
  ctx.ellipse(hx + 3, hy + 2.2, 7.4, 5.8, 0.2, 0, TAU);
  ctx.fill();
  // Фильтры.
  ctx.fillStyle = "#454a42";
  ctx.beginPath();
  ctx.arc(hx - 2, hy + 6, 2.8, 0, TAU);
  ctx.arc(hx + 8, hy + 5, 2.8, 0, TAU);
  ctx.fill();
  ctx.fillStyle = "#191b18";
  ctx.beginPath();
  ctx.arc(hx - 2, hy + 6, 1.2, 0, TAU);
  ctx.arc(hx + 8, hy + 5, 1.2, 0, TAU);
  ctx.fill();
  // Линзы.
  ctx.save();
  ctx.globalCompositeOperation = "lighter";
  glowDot(ctx, hx + 2, hy - 0.6, 9, "#b9e05a", 0.8);
  ctx.restore();
  ctx.fillStyle = "#c8f070";
  ctx.beginPath();
  ctx.arc(hx - 1.6, hy - 0.8, 2.1, 0, TAU);
  ctx.arc(hx + 4.4, hy - 0.8, 2.1, 0, TAU);
  ctx.fill();
  // Ремни.
  ctx.strokeStyle = "#2b2823";
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(hx - 7, hy - 2); ctx.lineTo(-8, -33 + bob);
  ctx.stroke();
  if (hitFlash > 0) {
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    ctx.fillStyle = `rgba(255,190,140,${hitFlash * 0.5})`;
    ctx.beginPath();
    ctx.ellipse(0, -28, 18, 22, 0, 0, TAU);
    ctx.fill();
    ctx.restore();
  }
  ctx.restore();
}

function drawController(ctx, e, t, hitFlash, pal) {
  const bob = Math.sin(t * 1.8 + e.x) * 3;
  ctx.save();
  shadow(ctx, 17, 6.5, 0.32);
  // Аура.
  ctx.save();
  ctx.globalCompositeOperation = "lighter";
  const aura = ctx.createRadialGradient(0, -34, 3, 0, -34, 46);
  aura.addColorStop(0, "rgba(160,110,255,0.24)");
  aura.addColorStop(1, "rgba(0,0,0,0)");
  ctx.fillStyle = aura;
  ctx.beginPath();
  ctx.arc(0, -34, 46, 0, TAU);
  ctx.fill();
  ctx.restore();
  // Парящее тело.
  ctx.save();
  ctx.translate(0, bob);
  // Багряная мантия.
  const g = ctx.createLinearGradient(0, -52, 0, -8);
  g.addColorStop(0, "#4f5e66");
  g.addColorStop(1, "#262f34");
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.moveTo(-13, -40);
  ctx.quadraticCurveTo(-18, -24, -12, -10);
  ctx.quadraticCurveTo(-5, -4, 0, -8);
  ctx.quadraticCurveTo(6, -3, 12, -11);
  ctx.quadraticCurveTo(17, -25, 12, -40);
  ctx.quadraticCurveTo(0, -47, -13, -40);
  ctx.closePath();
  ctx.fill();
  // Складки.
  ctx.strokeStyle = "rgba(15,20,24,0.55)";
  ctx.lineWidth = 1.4;
  for (const x of [-8, -3, 3, 8]) {
    ctx.beginPath();
    ctx.moveTo(x, -38);
    ctx.quadraticCurveTo(x * 1.5, -24, x * 1.2, -10);
    ctx.stroke();
  }
  // Руки с длинными пальцами.
  for (const s of [-1, 1]) {
    const armY = -34 + Math.sin(t * 2.4 + s) * 2;
    limb(ctx, s * 11, -35, s * 24, armY - 3, 4.6, "#3b474e");
    ctx.fillStyle = "#596a72";
    ctx.beginPath();
    ctx.arc(s * 24, armY - 3, 3.8, 0, TAU);
    ctx.fill();
    ctx.strokeStyle = "#7c8d94";
    ctx.lineWidth = 1.5;
    for (let k = -1; k <= 1; k++) {
      ctx.beginPath();
      ctx.moveTo(s * 24, armY - 3);
      ctx.lineTo(s * 29 + k * 2, armY + 4 + k * 2);
      ctx.stroke();
    }
  }
  // Голова: вытянутый череп, корона из костей.
  ctx.fillStyle = "#57676e";
  ctx.beginPath();
  ctx.ellipse(0, -52, 10.5, 12, 0, 0, TAU);
  ctx.fill();
  ctx.fillStyle = "#3f4c52";
  ctx.beginPath();
  ctx.ellipse(0, -46, 7.5, 7, 0, 0, TAU);
  ctx.fill();
  // Глаза.
  ctx.save();
  ctx.globalCompositeOperation = "lighter";
  glowDot(ctx, -4, -53, 12, "#c58cff", 0.95);
  glowDot(ctx, 4, -53, 12, "#c58cff", 0.95);
  ctx.restore();
  ctx.fillStyle = "#e0c0ff";
  ctx.beginPath();
  ctx.ellipse(-4, -53, 2.4, 1.8, 0, 0, TAU);
  ctx.ellipse(4, -53, 2.4, 1.8, 0, 0, TAU);
  ctx.fill();
  // Корона.
  ctx.strokeStyle = "#b9b09a";
  ctx.lineWidth = 2;
  for (let i = -2; i <= 2; i++) {
    ctx.beginPath();
    ctx.moveTo(i * 3.4, -61);
    ctx.lineTo(i * 4.6, -69 - Math.abs(i) * 1.5);
    ctx.stroke();
  }
  // Пси-сфера в руках.
  ctx.save();
  ctx.globalCompositeOperation = "lighter";
  const orb = ctx.createRadialGradient(0, -24, 1, 0, -24, 15 + Math.sin(t * 4) * 2);
  orb.addColorStop(0, "rgba(230,200,255,0.9)");
  orb.addColorStop(0.4, "rgba(160,110,255,0.5)");
  orb.addColorStop(1, "rgba(0,0,0,0)");
  ctx.fillStyle = orb;
  ctx.beginPath();
  ctx.arc(0, -24, 16, 0, TAU);
  ctx.fill();
  ctx.restore();
  ctx.restore();
  if (hitFlash > 0) {
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    ctx.fillStyle = `rgba(220,190,255,${hitFlash * 0.5})`;
    ctx.beginPath();
    ctx.ellipse(0, -34, 20, 28, 0, 0, TAU);
    ctx.fill();
    ctx.restore();
  }
  ctx.restore();
}

function drawGiant(ctx, e, moving, walk, aim, t, hitFlash, pal, windup) {
  ctx.save();
  ctx.scale(1.55, 1.55);
  shadow(ctx, 26, 11, 0.45);
  const bob = moving ? Math.sin(walk * 2) * 2 : Math.sin(t * 1.2 + e.x) * 1.2;
  const swing = moving ? Math.sin(walk) * 5 : 0;
  // Ноги-тумбы.
  for (const s of [-1, 1]) {
    const sw = s === -1 ? swing : -swing;
    limb(ctx, s * 9, -26, s * 11 + sw * 0.6, -3, 11, "#57483d");
    ctx.fillStyle = "#332b25";
    rr(ctx, s * 11 + sw * 0.6 - 8, -7, 16, 7, 4);
    ctx.fill();
  }
  // Огромный торс.
  const g = ctx.createLinearGradient(0, -62, 0, -18);
  g.addColorStop(0, pal.body || "#6e5a4a");
  g.addColorStop(0.55, "#5a493c");
  g.addColorStop(1, "#3f342b");
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.moveTo(-23, -35);
  ctx.quadraticCurveTo(-29, -52 + bob, -16, -59 + bob);
  ctx.quadraticCurveTo(0, -67 + bob, 17, -58 + bob);
  ctx.quadraticCurveTo(29, -50 + bob, 23, -33);
  ctx.quadraticCurveTo(18, -19, 8, -17);
  ctx.lineTo(-8, -17);
  ctx.quadraticCurveTo(-19, -20, -23, -35);
  ctx.closePath();
  ctx.fill();
  // Раны, ребра, наросты.
  ctx.strokeStyle = "rgba(35,25,20,0.55)";
  ctx.lineWidth = 1.8;
  for (let i = -2; i <= 2; i++) {
    ctx.beginPath();
    ctx.moveTo(i * 7, -54 + bob);
    ctx.quadraticCurveTo(i * 8 + 3, -44 + bob, i * 7 - 1, -34 + bob);
    ctx.stroke();
  }
  ctx.fillStyle = "rgba(140,60,45,0.6)";
  ctx.beginPath();
  ctx.ellipse(-11, -44 + bob, 7, 5, 0.4, 0, TAU);
  ctx.ellipse(13, -32, 6, 4, -0.4, 0, TAU);
  ctx.fill();
  // Наросты на спине.
  ctx.fillStyle = "#4c3d31";
  for (let i = 0; i < 5; i++) {
    const bx = -18 + i * 8;
    ctx.beginPath();
    ctx.moveTo(bx - 4, -56 + bob);
    ctx.lineTo(bx + (i % 2 ? 3 : -2), -66 - (i % 3) * 2 + bob);
    ctx.lineTo(bx + 4, -54 + bob);
    ctx.closePath();
    ctx.fill();
  }
  // Руки: подняты при замахе.
  const hammer = windup > 0 ? 1 : 0;
  for (const s of [-1, 1]) {
    const sx = s * 22, sy = -51 + bob;
    const ex = s * (33 + hammer * 4), ey = hammer ? -66 + bob : -26 + bob + (moving ? Math.sin(walk + (s > 0 ? 0 : Math.PI)) * 4 : Math.sin(t * 1.4 + s) * 2);
    limb(ctx, sx, sy, ex, ey, 10, "#5e4d3f");
    ctx.fillStyle = "#6b5948";
    ctx.beginPath();
    ctx.arc(ex, ey, 9.5, 0, TAU);
    ctx.fill();
    // Кулак.
    ctx.fillStyle = "#7a6652";
    ctx.beginPath();
    ctx.arc(ex + s * 2, ey + 3, 7, 0, TAU);
    ctx.fill();
  }
  // Голова.
  const hx = 0, hy = -62 + bob;
  ctx.fillStyle = "#6b5747";
  ctx.beginPath();
  ctx.ellipse(hx, hy, 11, 10, 0, 0, TAU);
  ctx.fill();
  ctx.fillStyle = "#5a4839";
  ctx.beginPath();
  ctx.ellipse(hx, hy + 5, 9, 6.5, 0, 0, TAU);
  ctx.fill();
  // Глаза.
  ctx.save();
  ctx.globalCompositeOperation = "lighter";
  glowDot(ctx, hx - 4, hy - 1, 8, "#ffb45e", 0.85);
  glowDot(ctx, hx + 4, hy - 1, 8, "#ffb45e", 0.85);
  ctx.restore();
  ctx.fillStyle = "#ffce8a";
  ctx.beginPath();
  ctx.arc(hx - 4, hy - 1, 1.9, 0, TAU);
  ctx.arc(hx + 4, hy - 1, 1.9, 0, TAU);
  ctx.fill();
  // Пасть.
  ctx.fillStyle = "#2a1e19";
  ctx.beginPath();
  ctx.ellipse(hx, hy + 7, 5.5, 2.6, 0, 0, TAU);
  ctx.fill();
  ctx.fillStyle = "#ddd3b8";
  for (let i = -1; i <= 1; i++) {
    ctx.beginPath();
    ctx.moveTo(hx + i * 3, hy + 5);
    ctx.lineTo(hx + i * 3 + 1, hy + 9.5);
    ctx.lineTo(hx + i * 3 + 2.2, hy + 5.4);
    ctx.closePath();
    ctx.fill();
  }
  // Аура мощи.
  ctx.save();
  ctx.globalCompositeOperation = "lighter";
  const aura = ctx.createRadialGradient(0, -34, 4, 0, -34, 48);
  aura.addColorStop(0, "rgba(255,150,90,0.14)");
  aura.addColorStop(1, "rgba(0,0,0,0)");
  ctx.fillStyle = aura;
  ctx.beginPath();
  ctx.arc(0, -34, 48, 0, TAU);
  ctx.fill();
  ctx.restore();
  if (hitFlash > 0) {
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    ctx.fillStyle = `rgba(255,200,150,${hitFlash * 0.45})`;
    ctx.beginPath();
    ctx.ellipse(0, -36, 28, 32, 0, 0, TAU);
    ctx.fill();
    ctx.restore();
  }
  ctx.restore();
}

function drawEchoGuardian(ctx, e, t, hitFlash, pal, windup) {
  const phase = e.phase || 1;
  const tint = phase === 3 ? "#ff9d7a" : phase === 2 ? "#c58cff" : "#7fe7ff";
  const float = Math.sin(t * 1.6 + e.x) * 4;
  ctx.save();
  ctx.scale(1.52, 1.52);
  shadow(ctx, 23, 9, 0.4);
  // Аура.
  ctx.save();
  ctx.globalCompositeOperation = "lighter";
  const aura = ctx.createRadialGradient(0, -38 + float, 4, 0, -38 + float, 60);
  aura.addColorStop(0, `${tint}44`);
  aura.addColorStop(0.5, `${tint}16`);
  aura.addColorStop(1, "rgba(0,0,0,0)");
  ctx.fillStyle = aura;
  ctx.beginPath();
  ctx.arc(0, -38 + float, 60, 0, TAU);
  ctx.fill();
  ctx.restore();
  // Осколки на орбите.
  for (let i = 0; i < 6; i++) {
    const a = t * (0.8 + phase * 0.2) + (i / 6) * TAU;
    const rx = 28 + Math.sin(t * 1.1 + i) * 5;
    const ry = 12;
    const ox = Math.cos(a) * rx;
    const oy = -44 + float + Math.sin(a) * ry;
    ctx.save();
    ctx.translate(ox, oy);
    ctx.rotate(a * 1.4);
    ctx.fillStyle = tint;
    ctx.globalAlpha = 0.85;
    ctx.beginPath();
    ctx.moveTo(0, -5);
    ctx.lineTo(3.4, 0);
    ctx.lineTo(0, 5);
    ctx.lineTo(-3.4, 0);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    glowDot(ctx, ox, oy, 9, tint, 0.45);
    ctx.restore();
  }
  // Парящее тело-мантия.
  ctx.save();
  ctx.translate(0, float);
  const g = ctx.createLinearGradient(0, -74, 0, -12);
  g.addColorStop(0, "#3a4a52");
  g.addColorStop(0.6, "#223039");
  g.addColorStop(1, "#131c21");
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.moveTo(-16, -48);
  ctx.quadraticCurveTo(-23, -24, -17, -6);
  ctx.quadraticCurveTo(-8, 2, 0, -4);
  ctx.quadraticCurveTo(8, 3, 18, -5);
  ctx.quadraticCurveTo(24, -25, 16, -48);
  ctx.quadraticCurveTo(0, -60, -16, -48);
  ctx.closePath();
  ctx.fill();
  // Светящиеся швы.
  ctx.strokeStyle = tint;
  ctx.globalAlpha = 0.65;
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.moveTo(0, -44); ctx.lineTo(0, -8);
  ctx.moveTo(-10, -36); ctx.quadraticCurveTo(-5, -24, -11, -10);
  ctx.moveTo(10, -36); ctx.quadraticCurveTo(5, -24, 11, -10);
  ctx.stroke();
  ctx.globalAlpha = 1;
  // Длинные руки.
  for (const s of [-1, 1]) {
    const armUp = windup > 0 ? 1 : 0;
    limb(ctx, s * 15, -46, s * (30 + armUp * 4), armUp ? -66 : -28 + Math.sin(t * 2 + s) * 3, 5.6, "#2c3a42");
    ctx.fillStyle = "#4b5c64";
    ctx.beginPath();
    ctx.arc(s * (30 + armUp * 4), armUp ? -66 : -28 + Math.sin(t * 2 + s) * 3, 4.4, 0, TAU);
    ctx.fill();
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    glowDot(ctx, s * (30 + armUp * 4), armUp ? -66 : -28 + Math.sin(t * 2 + s) * 3, 10, tint, 0.6);
    ctx.restore();
  }
  // Голова: маска с тремя глазами.
  const hy = -66;
  ctx.fillStyle = "#26343c";
  ctx.beginPath();
  ctx.ellipse(0, hy, 12, 13.5, 0, 0, TAU);
  ctx.fill();
  // Рога/корона.
  ctx.strokeStyle = "#6d8088";
  ctx.lineWidth = 2.4;
  for (const s of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(s * 8, hy - 8);
    ctx.quadraticCurveTo(s * 15, hy - 18, s * 11, hy - 25);
    ctx.stroke();
  }
  // Глаза.
  ctx.save();
  ctx.globalCompositeOperation = "lighter";
  glowDot(ctx, -5, hy - 2, 11, tint, 0.95);
  glowDot(ctx, 5, hy - 2, 11, tint, 0.95);
  glowDot(ctx, 0, hy + 5, 9, tint, 0.85);
  ctx.restore();
  ctx.fillStyle = "#e8fbff";
  ctx.beginPath();
  ctx.ellipse(-5, hy - 2, 2.4, 1.9, 0, 0, TAU);
  ctx.ellipse(5, hy - 2, 2.4, 1.9, 0, 0, TAU);
  ctx.ellipse(0, hy + 5, 1.7, 2.6, 0, 0, TAU);
  ctx.fill();
  // Ядро в груди.
  ctx.save();
  ctx.globalCompositeOperation = "lighter";
  const core = ctx.createRadialGradient(0, -34, 1, 0, -34, 16 + Math.sin(t * 4) * 2);
  core.addColorStop(0, "#ffffff");
  core.addColorStop(0.3, tint);
  core.addColorStop(1, "rgba(0,0,0,0)");
  ctx.fillStyle = core;
  ctx.beginPath();
  ctx.arc(0, -34, 17, 0, TAU);
  ctx.fill();
  ctx.restore();
  ctx.restore();
  if (hitFlash > 0) {
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    ctx.fillStyle = `rgba(255,240,220,${hitFlash * 0.5})`;
    ctx.beginPath();
    ctx.ellipse(0, -40, 26, 36, 0, 0, TAU);
    ctx.fill();
    ctx.restore();
  }
  ctx.restore();
}

/* ---------- артефакты ---------- */

export function drawArtifact(ctx, art, game, t) {
  const def = art.def;
  if (!def) return;
  const glow = def.glow || "#7fe7ff";
  const bob = Math.sin(t * 2.2 + (art.phase || 0)) * 3;
  ctx.save();
  ctx.translate(0, -18 + bob);
  // Ореол.
  ctx.save();
  ctx.globalCompositeOperation = "lighter";
  const g = ctx.createRadialGradient(0, 0, 1, 0, 0, 30);
  g.addColorStop(0, `${glow}cc`);
  g.addColorStop(0.35, `${glow}55`);
  g.addColorStop(1, "rgba(0,0,0,0)");
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(0, 0, 30, 0, TAU);
  ctx.fill();
  ctx.restore();
  // Частицы-искры.
  for (let i = 0; i < 4; i++) {
    const a = t * 1.7 + i * 1.57 + (art.phase || 0);
    const r = 11 + Math.sin(t * 3 + i) * 3;
    ctx.fillStyle = glow;
    ctx.globalAlpha = 0.65;
    ctx.beginPath();
    ctx.arc(Math.cos(a) * r, Math.sin(a) * r * 0.6, 1.4, 0, TAU);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
  // Форма.
  ctx.save();
  ctx.rotate(Math.sin(t * 1.2 + (art.phase || 0)) * 0.25);
  ctx.fillStyle = glow;
  ctx.strokeStyle = "#ffffff";
  ctx.lineWidth = 1;
  const shape = def.shape || "orb";
  ctx.shadowColor = glow;
  ctx.shadowBlur = 14;
  ctx.beginPath();
  if (shape === "shard") {
    ctx.moveTo(0, -10); ctx.lineTo(6, -2); ctx.lineTo(3, 9); ctx.lineTo(-5, 4); ctx.lineTo(-6, -4); ctx.closePath();
  } else if (shape === "drop") {
    ctx.moveTo(0, -10); ctx.bezierCurveTo(8, -2, 8, 6, 0, 9); ctx.bezierCurveTo(-8, 6, -8, -2, 0, -10);
  } else if (shape === "star") {
    for (let i = 0; i < 8; i++) { const a = (i / 8) * TAU; const r = i % 2 ? 4 : 10; ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r); }
    ctx.closePath();
  } else if (shape === "heart") {
    ctx.moveTo(0, 8); ctx.bezierCurveTo(-12, -2, -9, -11, -2, -7); ctx.bezierCurveTo(0, -6, 0, -6, 0, -6);
    ctx.bezierCurveTo(2, -6, 9, -11, 12, -2); ctx.bezierCurveTo(9, 4, 0, 8, 0, 8);
  } else if (shape === "crystal") {
    ctx.moveTo(0, -12); ctx.lineTo(7, -3); ctx.lineTo(5, 9); ctx.lineTo(0, 12); ctx.lineTo(-5, 8); ctx.lineTo(-7, -2); ctx.closePath();
  } else if (shape === "disc") {
    ctx.ellipse(0, 0, 9, 7, 0, 0, TAU);
  } else if (shape === "needle") {
    ctx.moveTo(0, -13); ctx.lineTo(3, 2); ctx.lineTo(0, 12); ctx.lineTo(-3, 2); ctx.closePath();
  } else {
    ctx.arc(0, 0, 7, 0, TAU);
  }
  ctx.fill();
  ctx.shadowBlur = 0;
  ctx.globalAlpha = 0.6;
  ctx.stroke();
  ctx.globalAlpha = 1;
  ctx.restore();
  // Блик.
  ctx.fillStyle = "rgba(255,255,255,0.7)";
  ctx.beginPath();
  ctx.arc(-2.4, -3.4, 1.7, 0, TAU);
  ctx.fill();
  ctx.restore();
}

/* ---------- трава, лут, тела ---------- */

export function drawHerb(ctx, h, t) {
  const sway = Math.sin(t * 2 + h.x * 0.7) * 1.4;
  ctx.save();
  shadow(ctx, 5, 2, 0.25);
  ctx.strokeStyle = "#6f8a4a";
  ctx.lineWidth = 1.8;
  ctx.lineCap = "round";
  for (let i = 0; i < 4; i++) {
    const a = -0.7 + i * 0.45;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.quadraticCurveTo(Math.sin(a) * 6 + sway, -10, Math.sin(a) * 10 + sway * 1.6, -19 - (i % 2) * 3);
    ctx.stroke();
  }
  ctx.fillStyle = "#b8c86a";
  for (let i = 0; i < 5; i++) {
    const a = -0.8 + i * 0.4;
    ctx.beginPath();
    ctx.ellipse(Math.sin(a) * 8 + sway * 1.2, -16 - (i % 2) * 3, 3, 1.8, a, 0, TAU);
    ctx.fill();
  }
  ctx.fillStyle = "#e6dd8a";
  ctx.beginPath();
  ctx.arc(sway, -22, 2.1, 0, TAU);
  ctx.fill();
  ctx.restore();
}

export function drawLootVisual(ctx, v, game, t) {
  if (v.kind === "corpse") {
    // Тело: лежащая фигура.
    ctx.save();
    shadow(ctx, 20, 8, 0.36);
    ctx.rotate((v.x * 0.7 + v.y * 0.3) % 1.2 - 0.6);
    ctx.fillStyle = "#3d3a34";
    ctx.beginPath();
    ctx.ellipse(0, -7, 18, 8, 0, 0, TAU);
    ctx.fill();
    ctx.fillStyle = "#4d463c";
    ctx.beginPath();
    ctx.ellipse(-13, -9, 8, 6.4, 0.25, 0, TAU);
    ctx.fill();
    ctx.fillStyle = "#2c2925";
    ctx.beginPath();
    ctx.ellipse(13, -2, 5, 3.4, 0.2, 0, TAU);
    ctx.ellipse(-16, -1, 4.4, 3, 0.4, 0, TAU);
    ctx.fill();
    // Пятно.
    ctx.fillStyle = "rgba(90,25,22,0.45)";
    ctx.beginPath();
    ctx.ellipse(2, 1, 17, 5.5, 0, 0, TAU);
    ctx.fill();
    ctx.restore();
    // Маркер лута.
    const pulse = 0.55 + Math.sin(t * 3 + v.x) * 0.25;
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    glowDot(ctx, 0, -12, 14, "#f2ad55", pulse * 0.55);
    ctx.restore();
    ctx.fillStyle = `rgba(242,173,85,${0.6 + pulse * 0.35})`;
    ctx.beginPath();
    ctx.moveTo(0, -25);
    ctx.lineTo(4, -19);
    ctx.lineTo(0, -13);
    ctx.lineTo(-4, -19);
    ctx.closePath();
    ctx.fill();
  } else if (v.kind === "stashbag") {
    ctx.save();
    shadow(ctx, 9, 4, 0.3);
    ctx.fillStyle = "#5d5442";
    rr(ctx, -8, -11, 16, 11, 4);
    ctx.fill();
    ctx.fillStyle = "#766a52";
    rr(ctx, -5, -15, 10, 6, 3);
    ctx.fill();
    ctx.strokeStyle = "#3a3328";
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(-7, -10); ctx.quadraticCurveTo(0, -14, 7, -10);
    ctx.stroke();
    ctx.restore();
  }
}

/* ---------- экспорт для арт-модуля ---------- */

export { drawHumanoid, drawHead, shadow, rr, glowDot, drawGun };
