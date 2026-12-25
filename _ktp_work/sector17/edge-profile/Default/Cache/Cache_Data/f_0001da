/* ============================================================
   СЕКТОР 17: Эхо Гелиоса — рендерер изометрического мира.
   Canvas 2D: земля (чанки), объекты, персонажи, аномалии,
   погода, свет, атмосфера, маркеры и боевые оверлеи.
   ============================================================ */

import {
  TILE_W, TILE_H, ISO_X, ISO_Y, WORLD_SIZE, CHUNK_SIZE, TAU, clamp, clamp01,
  lerp, dist, hash2, hashString, mulberry32, hexToRgba, darknessAt,
} from "./core.js";
import { WEATHER, ANOMALIES, ITEMS } from "./data.js";
import {
  drawPlayer, drawNpc, drawEnemy, drawArtifact, drawHerb, drawLootVisual,
  screenAimAngle, shadow, rr, glowDot,
} from "./characters.js";

const H_UNIT = 24;          // пикселей на единицу высоты
const BUILDING_MARGIN = 520;

/* ---------- палитры построек ---------- */

const BOX_STYLES = {
  concrete: { L: "#5c6058", R: "#7c8076", T: "#8d9186", base: "#3d403b", trim: "#a8ab9e", roof: "#666a62" },
  concreteLight: { L: "#777a70", R: "#999c90", T: "#adb0a2", base: "#55584f", trim: "#c8c9bb", roof: "#8b8e83" },
  brick: { L: "#5f4437", R: "#825d49", T: "#6b4c3c", base: "#3a2b24", trim: "#b58f70", roof: "#4b3c32" },
  bunker: { L: "#4f5651", R: "#6d756e", T: "#7e867d", base: "#343a36", trim: "#9aa398", roof: "#5b625c" },
  factory: { L: "#5d5144", R: "#7f6c55", T: "#5f5e55", base: "#3c342b", trim: "#a98e6a", roof: "#474a45" },
  industrial: { L: "#545a55", R: "#767d73", T: "#686f67", base: "#383d39", trim: "#9aa094", roof: "#4e534d" },
  panel: { L: "#5d615c", R: "#818680", T: "#898d84", base: "#3d403c", trim: "#a6a99e", roof: "#5d605a" },
  school: { L: "#6d5a43", R: "#947a5a", T: "#7b6450", base: "#463a2b", trim: "#c9b08a", roof: "#5d4f3d" },
  hospital: { L: "#6c716b", R: "#929890", T: "#a2a79d", base: "#464b46", trim: "#c7cdc3", roof: "#7a7f77" },
  lab: { L: "#5f6c6c", R: "#8a9997", T: "#a6b3ae", base: "#3e4a4a", trim: "#cfe0db", roof: "#7a8885" },
  helios: { L: "#333d42", R: "#48585f", T: "#3b474d", base: "#1d2428", trim: "#7fe7ff", roof: "#2c363b" },
  wood: { L: "#5e4933", R: "#816547", T: "#6e573d", base: "#3a2c1e", trim: "#b6986a", roof: "#3f3427" },
  barn: { L: "#54402e", R: "#785a3d", T: "#5b4632", base: "#34261a", trim: "#a17d54", roof: "#3b3329" },
  metal: { L: "#434b4b", R: "#667070", T: "#7c8582", base: "#2b3131", trim: "#b7c0b8", roof: "#566060" },
  rust: { L: "#5c4334", R: "#86604a", T: "#7a5a43", base: "#37271d", trim: "#c08d62", roof: "#4e3c30" },
  olive: { L: "#48523f", R: "#6b765a", T: "#7c8768", base: "#2f372a", trim: "#a4af8a", roof: "#566149" },
};

const FACTION_FLAG = { free: "#e8b566", order: "#9fb4a8", syndicate: "#c05a45", institute: "#7fa9c9" };

/* ============================================================
   Рендерер
   ============================================================ */

export class Renderer {
  constructor(canvas, game) {
    this.canvas = canvas;
    this.ctx = canvas.getContext("2d", { alpha: false });
    this.game = game;
    this.world = null;
    this.W = 0; this.H = 0; this.dpr = 1;
    this.zoom = 1.1;
    this.camX = 0; this.camY = 0;
    this.shakeX = 0; this.shakeY = 0;
    this.visualTime = 0;
    this.lightCanvas = document.createElement("canvas");
    this.lightCtx = this.lightCanvas.getContext("2d");
    this.rain = [];
    this.ash = [];
    this.fogPuffs = [];
    this.lightningT = 4;
    this.lightningA = 0;
    this.boltSeed = 0;
    this.touchMode = false;
    this._items = [];
    this._fps = 0;
    this.resize();
    this.seedWeatherParticles();
  }

  resize() {
    const vw = window.innerWidth || 1600;
    const vh = window.innerHeight || 900;
    this.W = vw; this.H = vh;
    // Ограничиваем плотность пикселей: на Retina/4K это заметно бережёт кадр.
    this.dpr = Math.min(window.devicePixelRatio || 1, vw < 760 ? 1.5 : 1.4);
    if (this.canvas) {
      this.canvas.width = Math.round(vw * this.dpr);
      this.canvas.height = Math.round(vh * this.dpr);
      this.canvas.style.width = vw + "px";
      this.canvas.style.height = vh + "px";
    }
    this.zoom = vw < 760 ? 0.88 : vw < 1180 ? 1.02 : 1.16;
    this.lightCanvas.width = Math.round(vw * 0.5);
    this.lightCanvas.height = Math.round(vh * 0.5);
    this.seedWeatherParticles();
  }

  setWorld(world) {
    this.world = world;
    this._items = [];
  }

  snap(x, y) {
    this.camX = x; this.camY = y;
    this.shakeX = 0; this.shakeY = 0;
  }

  screenToWorld(sx, sy) {
    const x0 = (sx - this.W / 2 - this.shakeX) / this.zoom;
    const y0 = (sy - this.H / 2 - this.shakeY) / this.zoom;
    const u = x0 / ISO_X + (this.camX - this.camY);
    const v = y0 / ISO_Y + (this.camX + this.camY);
    return { x: (u + v) / 2, y: (v - u) / 2 };
  }

  worldToScreen(wx, wy) {
    const u = (wx - this.camX) - (wy - this.camY);
    const v = (wx - this.camX) + (wy - this.camY);
    return { x: this.W / 2 + u * ISO_X * this.zoom + this.shakeX, y: this.H / 2 + v * ISO_Y * this.zoom + this.shakeY };
  }

  seedWeatherParticles() {
    const rng = mulberry32(7717);
    this.rain = [];
    const n = Math.round((this.W + 300) / 6);
    for (let i = 0; i < n; i++) {
      this.rain.push({
        x: rng() * (this.W + 300) - 150, y: rng() * this.H,
        len: 10 + rng() * 18, speed: 720 + rng() * 560, alpha: 0.1 + rng() * 0.22, drift: -120 - rng() * 80,
      });
    }
    this.ash = [];
    for (let i = 0; i < 70; i++) {
      this.ash.push({ x: rng() * this.W, y: rng() * this.H, vx: -8 - rng() * 26, vy: 6 + rng() * 18, r: 0.8 + rng() * 2.2, a: 0.15 + rng() * 0.5, ph: rng() * 10, c: rng() });
    }
    this.fogPuffs = [];
    for (let i = 0; i < 7; i++) {
      this.fogPuffs.push({ x: rng() * this.W, y: this.H * (0.35 + rng() * 0.65), r: 220 + rng() * 340, sp: 6 + rng() * 16, a: 0.1 + rng() * 0.12 });
    }
  }

  updateCamera(dt) {
    const g = this.game;
    if (!g.state) return;
    const p = g.state.player;
    const ax = g.aim?.angle ?? 0;
    // Небольшой сдвиг в сторону прицела.
    const tx = p.x + Math.cos(ax) * 0.55;
    const ty = p.y + Math.sin(ax) * 0.55;
    const k = 1 - Math.exp(-7.5 * dt);
    this.camX += (tx - this.camX) * k;
    this.camY += (ty - this.camY) * k;
    // Тряска.
    const amp = (g.shake || 0) * (g.settings?.screenShake === false ? 0 : 1);
    const t = g.visualTime;
    this.shakeX = Math.sin(t * 71.3) * amp * 0.8 + Math.sin(t * 39.7 + 1.2) * amp * 0.4;
    this.shakeY = Math.cos(t * 63.1 + 0.4) * amp * 0.6 + Math.sin(t * 44.3) * amp * 0.3;
  }

  /* ============================================================
     Главный кадр
     ============================================================ */

  render(dt) {
    const g = this.game;
    const ctx = this.ctx;
    this.visualTime = g.visualTime || 0;
    if (!this.world || !g.state) {
      this.drawEmpty(ctx);
      return;
    }
    this.updateCamera(dt);
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = "source-over";
    ctx.fillStyle = "#070a09";
    ctx.fillRect(0, 0, this.W, this.H);

    const vc = this.world.getVisibleChunks(this.camX, this.camY, this.W, this.H, this.zoom);
    this.vc = vc;
    const t = this.visualTime;

    this.drawGround(ctx, vc);
    this.drawWater(ctx, vc);
    this.drawGroundEffects(ctx, t);
    this.drawScene(ctx, vc, t);
    this.drawProjectiles(ctx);
    this.drawParticles(ctx);
    this.drawLighting(ctx, t);
    this.drawWeather(ctx, t, dt);
    this.drawPost(ctx, t);
    this.drawOverlays(ctx, t);

    // Курсор.
    try {
      const touch = g.input?.touch?.active || document.body.classList.contains("touch-mode");
      this.canvas.style.cursor = touch ? "default" : "none";
    } catch (e) { /* ignore */ }
  }

  drawEmpty(ctx) {
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    const grd = ctx.createRadialGradient(this.W * 0.5, this.H * 0.45, 60, this.W * 0.5, this.H * 0.45, Math.max(this.W, this.H) * 0.7);
    grd.addColorStop(0, "#111b18");
    grd.addColorStop(1, "#050706");
    ctx.fillStyle = grd;
    ctx.fillRect(0, 0, this.W, this.H);
  }

  /* ---------------- земля ---------------- */

  drawGround(ctx, vc) {
    const w = this.world;
    const CS = CHUNK_SIZE;
    const cc = w.chunkCount();
    const x0 = clamp(vc.x0 - 1, 0, cc - 1), x1 = clamp(vc.x1 + 1, 0, cc - 1);
    const y0 = clamp(vc.y0 - 1, 0, cc - 1), y1 = clamp(vc.y1 + 1, 0, cc - 1);
    ctx.imageSmoothingEnabled = true;
    for (let cy = y0; cy <= y1; cy++) {
      for (let cx = x0; cx <= x1; cx++) {
        if (!this.chunkOnScreen(cx, cy, 60)) continue;
        const cv = w.getChunkCanvas(cx, cy);
        if (!cv) continue;
        const sp = this.worldToScreen(cx * CS - CS / 2, cy * CS + CS / 2);
        ctx.drawImage(cv, sp.x, sp.y, cv.width * this.zoom, cv.height * this.zoom);
      }
    }
  }

  /** Пересекает ли чанк экран (по экранному AABB его ромба). */
  chunkOnScreen(cx, cy, margin = 40) {
    const CS = CHUNK_SIZE;
    const pts = [
      this.worldToScreen(cx * CS, cy * CS),
      this.worldToScreen((cx + 1) * CS, cy * CS),
      this.worldToScreen((cx + 1) * CS, (cy + 1) * CS),
      this.worldToScreen(cx * CS, (cy + 1) * CS),
    ];
    let minX = 1e9, maxX = -1e9, minY = 1e9, maxY = -1e9;
    for (const p of pts) { minX = Math.min(minX, p.x); maxX = Math.max(maxX, p.x); minY = Math.min(minY, p.y); maxY = Math.max(maxY, p.y); }
    return maxX > -margin && minX < this.W + margin && maxY > -margin && minY < this.H + margin;
  }

  /** Точная (по экранному bbox) проверка видимости статического объекта. */
  objectOnScreen(obj) {
    const sp = this.worldToScreen(obj.x, obj.y);
    const w = obj.w || 0, h = obj.h || 0;
    const minRX = Math.min(0, w * 32, -h * 32, (w - h) * 32);
    const maxRX = Math.max(0, w * 32, -h * 32, (w - h) * 32);
    const minRY = Math.min(0, w * 16, h * 16, (w + h) * 16);
    const maxRY = Math.max(0, w * 16, h * 16, (w + h) * 16);
    const Hh = (obj.height || 1) * H_UNIT;
    const x0 = sp.x + minRX * this.zoom - 70;
    const x1 = sp.x + maxRX * this.zoom + 70;
    const y0 = sp.y + minRY * this.zoom - Hh * this.zoom - 110;
    const y1 = sp.y + maxRY * this.zoom + 70;
    return x1 > 0 && x0 < this.W && y1 > 0 && y0 < this.H;
  }

  drawWater(ctx, vc) {
    const w = this.world;
    const t = this.visualTime;
    ctx.save();
    for (let cy = vc.y0; cy <= vc.y1; cy++) {
      for (let cx = vc.x0; cx <= vc.x1; cx++) {
        const ox = cx * CHUNK_SIZE, oy = cy * CHUNK_SIZE;
        for (let ly = 0; ly < CHUNK_SIZE; ly++) {
          for (let lx = 0; lx < CHUNK_SIZE; lx++) {
            const wx = ox + lx, wy = oy + ly;
            if (wx >= WORLD_SIZE || wy >= WORLD_SIZE) continue;
            const idx = wy * WORLD_SIZE + wx;
            const tr = w.terrain[idx];
            if (tr !== 6 && tr !== 7) continue;
            const sp = this.worldToScreen(wx + 0.5, wy + 0.5);
            if (sp.x < -60 || sp.x > this.W + 60 || sp.y < -40 || sp.y > this.H + 40) continue;
            const ph = (wx * 0.7 + wy * 0.43);
            const shimmer = Math.sin(t * 1.8 + ph) * 0.5 + 0.5;
            if (tr === 6) {
              ctx.fillStyle = `rgba(175,225,220,${0.03 + shimmer * 0.06})`;
              ctx.beginPath();
              ctx.ellipse(sp.x, sp.y, (12 + shimmer * 8) * this.zoom, (3 + shimmer * 2.5) * this.zoom, -0.15, 0, TAU);
              ctx.fill();
              if (shimmer > 0.86) {
                ctx.fillStyle = "rgba(240,255,250,0.16)";
                ctx.beginPath();
                ctx.ellipse(sp.x - 8 * this.zoom, sp.y - 2, 6 * this.zoom, 1.2 * this.zoom, -0.2, 0, TAU);
                ctx.fill();
              }
            } else if (shimmer > 0.65) {
              ctx.fillStyle = "rgba(180,205,130,0.05)";
              ctx.beginPath();
              ctx.ellipse(sp.x, sp.y, 10 * this.zoom, 3 * this.zoom, 0, 0, TAU);
              ctx.fill();
            }
          }
        }
      }
    }
    ctx.restore();
  }

  /* ---------------- эффекты на земле ---------------- */

  drawGroundEffects(ctx, t) {
    const g = this.game;
    const st = g.state;
    const w = this.world;
    const p = st.player;

    // Круги АоЕ (телеграфы).
    for (const a of g.aoes || []) {
      if (a.followPlayer) { a.tx = p.x; a.ty = p.y; } else { a.tx = a.x; a.ty = a.y; }
      const c = this.worldToScreen(a.followPlayer ? p.x : a.x, a.followPlayer ? p.y : a.y);
      if (c.x < -300 || c.x > this.W + 300 || c.y < -250 || c.y > this.H + 250) continue;
      const prog = clamp01(1 - a.delay / Math.max(0.01, a.maxDelay));
      const rPx = a.r * 32 * 1.414 * this.zoom;
      // Заливка.
      const grd = ctx.createRadialGradient(c.x, c.y, rPx * 0.1, c.x, c.y, rPx);
      grd.addColorStop(0, hexToRgba(a.color, 0.05 + prog * 0.18));
      grd.addColorStop(0.75, hexToRgba(a.color, 0.04 + prog * 0.12));
      grd.addColorStop(1, hexToRgba(a.color, 0));
      ctx.fillStyle = grd;
      this.groundCirclePath(ctx, c.x, c.y, a.r, 1.414);
      ctx.fill();
      ctx.strokeStyle = hexToRgba(a.color, 0.35 + prog * 0.5);
      ctx.lineWidth = 2 + prog * 1.5;
      ctx.setLineDash([8, 7]);
      ctx.lineDashOffset = -t * 26;
      this.groundCirclePath(ctx, c.x, c.y, a.r, 1.414);
      ctx.stroke();
      ctx.setLineDash([]);
      // Внутренний круг прогресса.
      if (prog > 0.05) {
        ctx.strokeStyle = hexToRgba(a.color, 0.85);
        ctx.lineWidth = 2;
        this.groundCirclePath(ctx, c.x, c.y, a.r * prog, 1.414);
        ctx.stroke();
      }
    }

    // Кольца.
    for (const r of g.rings || []) {
      const k = 1 - r.life / Math.max(0.01, r.maxLife);
      const rad = lerp(r.r, r.maxR, k);
      const c = this.worldToScreen(r.x, r.y);
      if (c.x < -300 || c.x > this.W + 300 || c.y < -250 || c.y > this.H + 250) continue;
      ctx.strokeStyle = hexToRgba(r.color, (1 - k) * 0.8);
      ctx.lineWidth = (r.width || 2) * (0.6 + (1 - k) * 0.8);
      this.groundCirclePath(ctx, c.x, c.y, rad, 1.414);
      ctx.stroke();
      if (r.maxR > 3) {
        const c2 = this.worldToScreen(r.x, r.y);
        ctx.save();
        ctx.globalCompositeOperation = "lighter";
        const grd = ctx.createRadialGradient(c2.x, c2.y, rad * 0.2, c2.x, c2.y, rad * 1.05 + 12);
        grd.addColorStop(0, hexToRgba(r.color, 0));
        grd.addColorStop(0.8, hexToRgba(r.color, (1 - k) * 0.12));
        grd.addColorStop(1, hexToRgba(r.color, 0));
        ctx.fillStyle = grd;
        this.groundCirclePath(ctx, c2.x, c2.y, rad * 1.05 + 1, 1.414);
        ctx.fill();
        ctx.restore();
      }
    }

    // Аномалии: земля.
    for (const a of g.anomalies || []) {
      const c = this.worldToScreen(a.x, a.y);
      if (c.x < -160 || c.x > this.W + 160 || c.y < -120 || c.y > this.H + 160) continue;
      this.drawAnomalyGround(ctx, a, c, t);
    }

    // Цель задания.
    for (const m of g.getWorldMarkers?.() || []) {
      if (!m.tracked) continue;
      const c = this.worldToScreen(m.x, m.y);
      if (c.x < -80 || c.x > this.W + 80 || c.y < -80 || c.y > this.H + 80) continue;
      const pulse = 0.5 + Math.sin(t * 2.6) * 0.5;
      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      const grd = ctx.createRadialGradient(c.x, c.y, 2, c.x, c.y, 70 + pulse * 18);
      grd.addColorStop(0, "rgba(242,173,85,0.26)");
      grd.addColorStop(1, "rgba(242,173,85,0)");
      ctx.fillStyle = grd;
      this.groundCirclePath(ctx, c.x, c.y, 2.6 + pulse * 0.5, 1.414);
      ctx.fill();
      ctx.restore();
      ctx.strokeStyle = `rgba(242,181,100,${0.5 + pulse * 0.35})`;
      ctx.lineWidth = 2;
      this.groundCirclePath(ctx, c.x, c.y, 1.4 + pulse * 0.5, 1.414);
      ctx.stroke();
    }

    // Подсветка ближайшего интерактива.
    if (g.nearInteract) {
      const ni = g.nearInteract;
      const c = this.worldToScreen(ni.x, ni.y);
      const pulse = 0.5 + Math.sin(t * 4) * 0.5;
      ctx.strokeStyle = `rgba(255,225,170,${0.25 + pulse * 0.35})`;
      ctx.lineWidth = 1.8;
      this.groundCirclePath(ctx, c.x, c.y, 0.9 + pulse * 0.16, 1.414);
      ctx.stroke();
    }

    // Телеграфы замахов врагов.
    for (const e of g.enemies || []) {
      if (e.dead || !(e.windup > 0)) continue;
      const def = e.def;
      const c = this.worldToScreen(e.x, e.y);
      if (c.x < -100 || c.x > this.W + 100 || c.y < -100 || c.y > this.H + 100) continue;
      const prog = 1 - clamp01(e.windup / Math.max(0.01, e.windupMax || 0.5));
      const ang = e.attackAim || e.angle || 0;
      const isRanged = def.attackType === "ranged" || def.attackType === "psi" || def.attackType === "mixed" || !!def.ranged;
      ctx.save();
      if (isRanged && e.windup > 0.08) {
        const end = this.worldToScreen(e.x + Math.cos(ang) * Math.min(13, (def.attackRange || 10) + 1), e.y + Math.sin(ang) * Math.min(13, (def.attackRange || 10) + 1));
        ctx.strokeStyle = `rgba(255,105,80,${0.12 + prog * 0.3})`;
        ctx.lineWidth = 1.4;
        ctx.setLineDash([5, 8]);
        ctx.beginPath();
        ctx.moveTo(c.x, c.y - 24 * this.zoom);
        ctx.lineTo(end.x, end.y - 14 * this.zoom);
        ctx.stroke();
        ctx.setLineDash([]);
      } else if (!isRanged && !["giant", "echo_guardian"].includes(e.id)) {
        const range = Math.min(3.4, (def.attackRange || 1.2) + (def.tags?.includes("leap") || def.tags?.includes("charge") ? 0.6 : 0.4));
        ctx.fillStyle = `rgba(255,110,80,${0.08 + prog * 0.18})`;
        ctx.strokeStyle = `rgba(255,130,90,${0.25 + prog * 0.45})`;
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        const steps = 12;
        for (let i = 0; i <= steps; i++) {
          const a = ang - 0.95 + (i / steps) * 1.9;
          const sp = this.worldToScreen(e.x + Math.cos(a) * range, e.y + Math.sin(a) * range);
          if (i === 0) ctx.moveTo(sp.x, sp.y); else ctx.lineTo(sp.x, sp.y);
        }
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      }
      ctx.restore();
    }
  }

  groundCirclePath(ctx, cx, cy, r, k = 1.414) {
    ctx.beginPath();
    const steps = 28;
    for (let i = 0; i <= steps; i++) {
      const a = (i / steps) * TAU;
      const x = cx + Math.cos(a) * r * 32 * k * this.zoom;
      const y = cy + Math.sin(a) * r * 16 * k * this.zoom;
      if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    }
    ctx.closePath();
  }

  /* ---------------- аномалии ---------------- */

  drawAnomalyGround(ctx, a, c, t) {
    const def = a.def;
    const glow = def.glow || "#b9e05a";
    const color = def.color || "#6d66b8";
    const safe = this.game.state.playTime < a.safeUntil;
    const pulseDef = def.pulse || 2.2;
    const charge = clamp01(1 - a.pulseT / pulseDef);
    const R = a.r;
    const k = 1.414 * 32 * this.zoom;
    const alpha = safe ? 0.35 : 0.75 + charge * 0.25;
    ctx.save();
    // Внешнее свечение.
    const grd = ctx.createRadialGradient(c.x, c.y, 2, c.x, c.y, R * 42 * this.zoom);
    grd.addColorStop(0, hexToRgba(glow, 0.26 * alpha));
    grd.addColorStop(0.55, hexToRgba(color, 0.16 * alpha));
    grd.addColorStop(1, hexToRgba(color, 0));
    ctx.fillStyle = grd;
    this.groundCirclePath(ctx, c.x, c.y, R * 1.15, 1.414);
    ctx.fill();
    // Пульсирующее кольцо.
    ctx.strokeStyle = hexToRgba(glow, (0.22 + charge * 0.42) * alpha);
    ctx.lineWidth = 1.6 + charge * 1.6;
    this.groundCirclePath(ctx, c.x, c.y, R * (0.72 + charge * 0.28), 1.414);
    ctx.stroke();
    ctx.strokeStyle = hexToRgba(color, 0.28 * alpha);
    ctx.lineWidth = 1;
    this.groundCirclePath(ctx, c.x, c.y, R, 1.414);
    ctx.stroke();
    // Тип.
    if (a.type === "gravity") {
      for (let i = 0; i < 3; i++) {
        const rr = R * (0.28 + i * 0.22);
        ctx.strokeStyle = hexToRgba(glow, (0.2 - i * 0.04) * alpha);
        ctx.lineWidth = 1.4;
        this.groundCirclePath(ctx, c.x + Math.sin(t * 1.5 + i) * 3, c.y, rr, 1.414);
        ctx.stroke();
      }
      ctx.fillStyle = `rgba(8,6,20,${0.4 * alpha})`;
      this.groundCirclePath(ctx, c.x, c.y, R * 0.35, 1.414);
      ctx.fill();
    } else if (a.type === "acid") {
      for (let i = 0; i < 4; i++) {
        const ph = (t * 0.4 + i * 0.27) % 1;
        const rr = R * (0.2 + ph * 0.6);
        ctx.fillStyle = hexToRgba(glow, (1 - ph) * 0.16 * alpha);
        ctx.beginPath();
        ctx.ellipse(c.x + Math.sin(i * 2.3) * 20 * this.zoom, c.y + Math.cos(i * 1.7) * 10 * this.zoom, rr * 28 * this.zoom, rr * 12 * this.zoom, 0, 0, TAU);
        ctx.fill();
      }
    } else if (a.type === "psi") {
      for (let i = 0; i < 2; i++) {
        const ang = t * 0.5 + i * 1.5;
        ctx.strokeStyle = hexToRgba(glow, 0.22 * alpha);
        ctx.lineWidth = 1.2;
        this.groundCirclePath(ctx, c.x + Math.cos(ang) * 8, c.y + Math.sin(ang) * 4, R * (0.5 + i * 0.22), 1.414);
        ctx.stroke();
      }
    } else if (a.type === "electro") {
      if (!safe && charge > 0.72) {
        ctx.strokeStyle = hexToRgba("#d8f6ff", (charge - 0.72) * 2.4);
        ctx.lineWidth = 1.5;
        this.groundCirclePath(ctx, c.x, c.y, R * 0.8, 1.414);
        ctx.stroke();
      }
    } else if (a.type === "thermal") {
      ctx.fillStyle = `rgba(255,120,50,${(0.1 + charge * 0.16) * (safe ? 0.4 : 1)})`;
      this.groundCirclePath(ctx, c.x, c.y, R * 0.6, 1.414);
      ctx.fill();
    }
    ctx.restore();
  }

  drawAnomalyUpper(ctx, a, t) {
    const def = a.def;
    const glow = def.glow || "#ffffff";
    const color = def.color || glow;
    const safe = this.game.state.playTime < a.safeUntil;
    const pulseDef = def.pulse || 2.2;
    const charge = clamp01(1 - a.pulseT / pulseDef);
    const c = this.worldToScreen(a.x, a.y);
    ctx.save();
    ctx.translate(c.x, c.y - 12 * this.zoom);
    ctx.scale(this.zoom, this.zoom);
    ctx.globalAlpha = safe ? 0.35 : 1;
    const R = a.r * 32;
    if (a.type === "electro") {
      // Ветвящиеся разряды.
      const n = safe ? 1 : 3 + Math.floor(charge * 3);
      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      for (let k = 0; k < n; k++) {
        const seed = Math.floor(t * 14) + k * 17 + a.pulseCount * 5;
        const rng = mulberry32(seed * 131 + 7);
        const a0 = rng() * TAU;
        const x1 = Math.cos(a0) * R * (0.55 + rng() * 0.5);
        const y1 = Math.sin(a0) * R * 0.5 * (0.55 + rng() * 0.5) - 8;
        ctx.strokeStyle = k % 2 ? "rgba(200,245,255,0.85)" : hexToRgba(glow, 0.75);
        ctx.lineWidth = 1.2 + rng() * 1.8;
        ctx.beginPath();
        ctx.moveTo(0, -20);
        const segs = 6;
        for (let s = 1; s <= segs; s++) {
          const f = s / segs;
          const jx = (rng() - 0.5) * 18 * (1 - f * 0.4);
          const jy = (rng() - 0.5) * 14;
          ctx.lineTo(x1 * f + jx, -20 + (y1 + 20) * f + jy);
        }
        ctx.stroke();
        // Яркая точка.
        glowDot(ctx, x1, y1, 14, "#d8f6ff", 0.7);
      }
      // Орб в центре.
      const orb = 9 + charge * 9 + Math.sin(t * 9) * 2;
      glowDot(ctx, 0, -20, orb * 2.6, glow, 0.8);
      ctx.fillStyle = "#f2fdff";
      ctx.beginPath(); ctx.arc(0, -20, 3 + charge * 2, 0, TAU); ctx.fill();
      ctx.restore();
    } else if (a.type === "thermal") {
      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      // Жаркое марево.
      const h = 40 + charge * 40;
      for (let i = 0; i < 6; i++) {
        const ph = (t * 1.6 + i * 0.7) % 1;
        const fx = Math.sin(i * 2.1 + t * 1.1) * R * 0.36;
        const fy = -ph * h - 4;
        const fl = 1 - ph;
        ctx.fillStyle = hexToRgba(i % 2 ? "#ffd07a" : "#ff8946", 0.35 * fl * (safe ? 0.4 : 1));
        ctx.beginPath();
        ctx.moveTo(fx - 7 * fl, fy);
        ctx.quadraticCurveTo(fx - 11 * fl, fy - 16 * fl, fx + Math.sin(t * 6 + i) * 4, fy - 28 * fl);
        ctx.quadraticCurveTo(fx + 11 * fl, fy - 14 * fl, fx + 7 * fl, fy);
        ctx.closePath();
        ctx.fill();
      }
      for (let i = 0; i < 10; i++) {
        const ph = (t * 0.7 + i * 0.31) % 1;
        const ex = Math.sin(i * 4.1 + t) * R * 0.55;
        const ey = -ph * 70;
        ctx.fillStyle = hexToRgba("#ffd88a", (1 - ph) * 0.8 * (safe ? 0.3 : 1));
        ctx.beginPath(); ctx.arc(ex, ey, 1.4 + (1 - ph) * 1.4, 0, TAU); ctx.fill();
      }
      glowDot(ctx, 0, -10, 34 + charge * 16, "#ff9b4a", 0.45);
      ctx.restore();
    } else if (a.type === "gravity") {
      ctx.save();
      // Воронка: тёмное ядро + орбиты.
      const g = ctx.createRadialGradient(0, -22, 2, 0, -22, R * 0.85);
      g.addColorStop(0, "rgba(8,6,18,0.85)");
      g.addColorStop(0.45, hexToRgba(color, 0.35));
      g.addColorStop(1, "rgba(0,0,0,0)");
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.ellipse(0, -22, R * 0.85, R * 0.36, 0, 0, TAU); ctx.fill();
      ctx.globalCompositeOperation = "lighter";
      for (let i = 0; i < 5; i++) {
        const ang = t * (1.3 + i * 0.25) + i * 1.3;
        const rr = R * (0.28 + i * 0.11);
        ctx.strokeStyle = hexToRgba(glow, 0.4 - i * 0.05);
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.ellipse(0, -22, rr, rr * 0.38, Math.sin(t * 0.6 + i) * 0.3, ang, ang + 2.2);
        ctx.stroke();
        // Обломки.
        const dx = Math.cos(ang) * rr, dy = Math.sin(ang) * rr * 0.38 - 22;
        ctx.fillStyle = hexToRgba(glow, 0.8);
        ctx.beginPath();
        ctx.arc(dx, dy, 1.8 + (i % 2), 0, TAU);
        ctx.fill();
      }
      glowDot(ctx, 0, -22, 26 + charge * 14, glow, 0.45);
      ctx.restore();
    } else if (a.type === "acid") {
      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      for (let i = 0; i < 7; i++) {
        const ph = (t * 0.9 + i * 0.17) % 1;
        const bx = Math.sin(i * 3.1) * R * 0.55;
        const by = -ph * 34 - 3;
        ctx.strokeStyle = hexToRgba(glow, (1 - ph) * 0.55);
        ctx.lineWidth = 1.4;
        ctx.beginPath(); ctx.arc(bx, by, 4 + ph * 9, 0, TAU); ctx.stroke();
        ctx.fillStyle = hexToRgba(glow, (1 - ph) * 0.16);
        ctx.fill();
      }
      glowDot(ctx, 0, -8, 36, glow, 0.5);
      ctx.restore();
    } else if (a.type === "psi") {
      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      // Пульсирующие кольца и «глаз».
      for (let i = 0; i < 3; i++) {
        const ph = ((t * 0.42 + i * 0.33) % 1);
        ctx.strokeStyle = hexToRgba(glow, (1 - ph) * 0.55);
        ctx.lineWidth = 2 - ph;
        ctx.beginPath();
        ctx.ellipse(0, -26, 18 + ph * R * 0.8, 9 + ph * R * 0.4, 0, 0, TAU);
        ctx.stroke();
      }
      // Парящие осколки.
      for (let i = 0; i < 5; i++) {
        const ang = t * 0.8 + i * 1.26;
        const ox = Math.cos(ang) * R * 0.62;
        const oy = -34 + Math.sin(ang * 1.4) * 18;
        ctx.save();
        ctx.translate(ox, oy);
        ctx.rotate(ang * 1.8);
        ctx.fillStyle = hexToRgba(glow, 0.8);
        ctx.beginPath(); ctx.moveTo(0, -5); ctx.lineTo(3, 0); ctx.lineTo(0, 5); ctx.lineTo(-3, 0); ctx.closePath(); ctx.fill();
        ctx.restore();
      }
      // Глаз.
      glowDot(ctx, 0, -36, 44, "#c58cff", 0.55);
      ctx.fillStyle = "rgba(30,14,42,0.85)";
      ctx.beginPath(); ctx.ellipse(0, -36, 16, 8, 0, 0, TAU); ctx.fill();
      ctx.fillStyle = hexToRgba(glow, 0.9);
      ctx.beginPath(); ctx.ellipse(0, -36, 11, 5.4, 0, 0, TAU); ctx.fill();
      ctx.fillStyle = "#f6e8ff";
      ctx.beginPath(); ctx.ellipse(0, -36, 3.4 + Math.sin(t * 3) * 0.8, 4.6, 0, 0, TAU); ctx.fill();
      ctx.restore();
    }
    if (safe) {
      ctx.save();
      ctx.globalCompositeOperation = "source-over";
      ctx.strokeStyle = "rgba(220,230,220,0.18)";
      ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.ellipse(0, -4, R * 0.8, R * 0.36, 0, 0, TAU); ctx.stroke();
      ctx.restore();
    }
    ctx.restore();
  }

  /* ---------------- сцена: сортировка и отрисовка ---------------- */

  drawScene(ctx, vc, t) {
    const g = this.game;
    const w = this.world;
    const items = this._items;
    items.length = 0;
    const cc = w.chunkCount();
    const x0 = clamp(vc.x0 - 1, 0, cc - 1), x1 = clamp(vc.x1 + 1, 0, cc - 1);
    const y0 = clamp(vc.y0 - 1, 0, cc - 1), y1 = clamp(vc.y1 + 1, 0, cc - 1);
    for (let cy = y0; cy <= y1; cy++) {
      for (let cx = x0; cx <= x1; cx++) {
        const arr = w.chunkObjects.get(w.keyOfChunk(cx, cy));
        if (!arr) continue;
        for (const obj of arr) {
          if (obj.kind === "herb") continue;
          if (!this.objectOnScreen(obj)) continue;
          items.push({ sort: obj._sort, kind: "obj", obj });
        }
      }
    }
    // Аномалии (верх).
    for (const a of g.anomalies || []) items.push({ sort: a.x + a.y - 0.02, kind: "anomaly", a });
    // Артефакты.
    for (const a of g.artifacts || []) if (!a.taken) items.push({ sort: a.x + a.y + 0.02, kind: "artifact", a });
    // Травы.
    for (const h of g.herbs || []) items.push({ sort: h.x + h.y, kind: "herb", h });
    // NPC.
    for (const n of g.npcs || []) items.push({ sort: n.x + n.y, kind: "npc", n });
    // Враги.
    for (const e of g.enemies || []) if (!e.dead) items.push({ sort: e.x + e.y + 0.01, kind: "enemy", e });
    // Лут-визуалы.
    for (const v of g.lootVisuals || []) items.push({ sort: v.x + v.y - 0.04, kind: "loot", v });
    // Игрок.
    const p = g.state.player;
    if (p && p.hp > 0) items.push({ sort: p.x + p.y + 0.03, kind: "player" });
    items.sort((a, b) => a.sort - b.sort);

    for (const it of items) {
      if (it.kind === "obj") {
        this.drawStaticObject(ctx, it.obj, t);
      } else if (it.kind === "anomaly") {
        this.drawAnomalyUpper(ctx, it.a, t);
      } else if (it.kind === "artifact") {
        this.withLocal(ctx, it.a.x, it.a.y, () => drawArtifact(ctx, it.a, g, t));
        // Свечение в additive-проходе.
      } else if (it.kind === "herb") {
        this.withLocal(ctx, it.h.x, it.h.y, () => drawHerb(ctx, it.h, t));
      } else if (it.kind === "npc") {
        this.withLocal(ctx, it.n.x, it.n.y, () => drawNpc(ctx, it.n, g, t), 1.12);
      } else if (it.kind === "enemy") {
        this.withLocal(ctx, it.e.x, it.e.y, () => drawEnemy(ctx, it.e, g, t), 1.1);
      } else if (it.kind === "loot") {
        this.withLocal(ctx, it.v.x, it.v.y, () => drawLootVisual(ctx, it.v, g, t));
      } else if (it.kind === "player") {
        const moving = g.input && (g.input.keys.size > 0 || g.input.touch.active);
        const walkPhase = g.visualTime * (g.input?.keys?.has("ShiftLeft") || g.input?.keys?.has("ShiftRight") ? 11 : 8);
        this.withLocal(ctx, p.x, p.y, () => drawPlayer(ctx, g, { time: t, moving, walk: walkPhase }), 1.12);
      }
    }
  }

  withLocal(ctx, wx, wy, fn, scale = 1) {
    const sp = this.worldToScreen(wx, wy);
    ctx.save();
    ctx.translate(sp.x, sp.y);
    ctx.scale(this.zoom * scale, this.zoom * scale);
    fn();
    ctx.restore();
  }

  /* ============================================================
     Статические объекты
     ============================================================ */

  drawStaticObject(ctx, obj, t) {
    const w = this.world;
    // Быстрый отсев.
    const sp = this.worldToScreen(obj.x, obj.y);
    const m = (obj.w || 2) * 40 + 180;
    if (sp.x < -m * this.zoom - 300 || sp.x > this.W + m * this.zoom + 300 || sp.y < -BUILDING_MARGIN * this.zoom || sp.y > this.H + 320 * this.zoom) return;
    // Herb-объекты не рисуем (травы — динамические).
    if (obj.kind === "herb") return;
    // Затемнение построек, за которыми стоит игрок (чтобы не терять героя).
    let alpha = 1;
    const p = this.game.state?.player;
    if (p && ["building", "wall", "truck", "bus", "car", "container", "heli", "tank", "cooling", "chimney", "tractor", "trailer"].includes(obj.kind)) {
      const psp = this.worldToScreen(p.x, p.y);
      const relX = (psp.x - sp.x) / this.zoom;
      const relY = (psp.y - sp.y) / this.zoom;
      const w = obj.w || 0, h = obj.h || 0;
      const Hh = (obj.height || 1) * H_UNIT;
      const xmin = Math.min(0, w * 32, -h * 32, (w - h) * 32) - 28;
      const xmax = Math.max(0, w * 32, -h * 32, (w - h) * 32) + 28;
      const ymin = Math.min(0, w * 16, h * 16, (w + h) * 16) - Hh - 18;
      const ymax = Math.max(0, w * 16, h * 16, (w + h) * 16) + 22;
      if (relX >= xmin && relX <= xmax && relY >= ymin && relY <= ymax) {
        alpha = obj.kind === "building" ? 0.32 : obj.kind === "wall" ? 0.46 : 0.58;
      }
    }
    ctx.save();
    ctx.translate(sp.x, sp.y);
    ctx.scale(this.zoom, this.zoom);
    if (alpha < 1) ctx.globalAlpha = alpha;
    switch (obj.kind) {
      case "building": this.drawBuilding(ctx, obj, t); break;
      case "wall": this.drawWallObject(ctx, obj, t); break;
      case "fence": this.drawFence(ctx, obj, t); break;
      case "pine": this.drawPine(ctx, obj, t); break;
      case "birch": this.drawBirch(ctx, obj, t); break;
      case "dead_tree": this.drawDeadTree(ctx, obj, t); break;
      case "bush": this.drawBush(ctx, obj, t); break;
      case "reed": this.drawReed(ctx, obj, t); break;
      case "rock": this.drawRock(ctx, obj, t); break;
      default: this.drawProp(ctx, obj, t); break;
    }
    ctx.restore();
  }

  /* ---------- изометрическая коробка ---------- */

  boxBody(ctx, w, h, H, style, opts = {}) {
    const st = BOX_STYLES[style] || BOX_STYLES.concrete;
    const P = (x, y) => [(x - y) * ISO_X, (x + y) * ISO_Y];
    const N = P(0, 0), E = P(w, 0), S = P(w, h), Wc = P(0, h);
    // Тень.
    ctx.fillStyle = "rgba(0,0,0,0.34)";
    ctx.beginPath();
    ctx.moveTo(N[0] + 4, N[1] + 4);
    ctx.lineTo(E[0] + 10, E[1] + 7);
    ctx.lineTo(S[0] + 4, S[1] + 10);
    ctx.lineTo(Wc[0] - 10, Wc[1] + 7);
    ctx.closePath();
    ctx.fill();

    // Левая грань (W-S).
    let grd = ctx.createLinearGradient(Wc[0], Wc[1] - H, S[0], S[1]);
    grd.addColorStop(0, st.L);
    grd.addColorStop(0.55, st.L);
    grd.addColorStop(1, "#121413");
    ctx.fillStyle = grd;
    ctx.beginPath();
    ctx.moveTo(Wc[0], Wc[1]);
    ctx.lineTo(S[0], S[1]);
    ctx.lineTo(S[0], S[1] - H);
    ctx.lineTo(Wc[0], Wc[1] - H);
    ctx.closePath();
    ctx.fill();

    // Правая грань (S-E).
    grd = ctx.createLinearGradient(S[0], S[1] - H, E[0], E[1]);
    grd.addColorStop(0, st.R);
    grd.addColorStop(1, "#1a1c1a");
    ctx.fillStyle = grd;
    ctx.beginPath();
    ctx.moveTo(S[0], S[1]);
    ctx.lineTo(E[0], E[1]);
    ctx.lineTo(E[0], E[1] - H);
    ctx.lineTo(S[0], S[1] - H);
    ctx.closePath();
    ctx.fill();

    // Крыша.
    grd = ctx.createLinearGradient(N[0], N[1] - H, S[0], S[1] - H);
    grd.addColorStop(0, st.T);
    grd.addColorStop(1, st.roof || st.T);
    ctx.fillStyle = grd;
    ctx.beginPath();
    ctx.moveTo(N[0], N[1] - H);
    ctx.lineTo(E[0], E[1] - H);
    ctx.lineTo(S[0], S[1] - H);
    ctx.lineTo(Wc[0], Wc[1] - H);
    ctx.closePath();
    ctx.fill();

    // Фаска крыши.
    ctx.strokeStyle = "rgba(230,225,200,0.14)";
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(N[0], N[1] - H);
    ctx.lineTo(E[0], E[1] - H);
    ctx.lineTo(S[0], S[1] - H);
    ctx.lineTo(Wc[0], Wc[1] - H);
    ctx.closePath();
    ctx.stroke();

    // Цоколь и грязь.
    ctx.fillStyle = "rgba(10,12,10,0.35)";
    ctx.beginPath();
    ctx.moveTo(Wc[0], Wc[1] - 5);
    ctx.lineTo(S[0], S[1] - 5);
    ctx.lineTo(E[0], E[1] - 5);
    ctx.lineTo(E[0], E[1]);
    ctx.lineTo(S[0], S[1]);
    ctx.lineTo(Wc[0], Wc[1]);
    ctx.closePath();
    ctx.fill();

    return { N, E, S, W: Wc, H, st, P };
  }

  facePoint(face, u, v, H) {
    // face: {a:[x,y], b:[x,y]} — экранные координаты основания.
    return [
      face.a[0] + (face.b[0] - face.a[0]) * u,
      face.a[1] + (face.b[1] - face.a[1]) * u - H * v,
    ];
  }

  drawWindows(ctx, face, H, cols, rows, seed, opts = {}) {
    const rng = mulberry32(seed);
    const litChance = opts.litChance != null ? opts.litChance : 0.16;
    const ww = opts.ww || 0.44;
    const wh = opts.wh || 0.4;
    const gapX = (1 - cols * ww) / (cols + 1);
    const gapY = (1 - rows * wh) / (rows + 1);
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const u0 = gapX + c * (ww + gapX);
        const v0 = gapY + r * (wh + gapY);
        const p1 = this.facePoint(face, u0, v0 + wh * 0.88, H);
        const p2 = this.facePoint(face, u0 + ww, v0 + wh * 0.88, H);
        const p3 = this.facePoint(face, u0 + ww, v0, H);
        const p4 = this.facePoint(face, u0, v0, H);
        const lit = rng() < litChance;
        const broken = rng() < 0.22;
        ctx.beginPath();
        ctx.moveTo(p1[0], p1[1]); ctx.lineTo(p2[0], p2[1]); ctx.lineTo(p3[0], p3[1]); ctx.lineTo(p4[0], p4[1]); ctx.closePath();
        if (lit) {
          const g = ctx.createLinearGradient(p1[0], p1[1], p3[0], p3[1]);
          g.addColorStop(0, opts.lit || "#f0c070");
          g.addColorStop(1, "#b87a3a");
          ctx.fillStyle = g;
          ctx.fill();
          ctx.strokeStyle = "rgba(255,220,160,0.35)";
          ctx.lineWidth = 1;
          ctx.stroke();
        } else {
          ctx.fillStyle = broken ? "#0b0e0d" : "#17201e";
          ctx.fill();
          if (broken) {
            ctx.strokeStyle = "rgba(160,175,165,0.28)";
            ctx.lineWidth = 1;
            ctx.beginPath();
            ctx.moveTo(p1[0], p1[1]); ctx.lineTo(p3[0], p3[1]);
            ctx.moveTo(p1[0] + 4, p1[1] + 2); ctx.lineTo(p2[0] - 3, p2[1] - 3);
            ctx.stroke();
          }
        }
        // Рама.
        ctx.strokeStyle = "rgba(20,20,18,0.55)";
        ctx.lineWidth = 1.4;
        ctx.stroke();
      }
    }
  }

  drawBuilding(ctx, obj, t) {
    const style = obj.style || "concrete";
    const H = (obj.height || 3) * H_UNIT;
    const w = obj.w, h = obj.h;
    const st = BOX_STYLES[style] || BOX_STYLES.concrete;
    const parts = this.boxBody(ctx, w, h, H, style, obj);
    const { N, E, S, W: Wc } = parts;
    const leftFace = { a: [Wc[0], Wc[1]], b: [S[0], S[1]] };
    const rightFace = { a: [S[0], S[1]], b: [E[0], E[1]] };
    const seed = obj.seed || 1;
    const floors = obj.floors || Math.max(1, Math.round((obj.height || 3) / 1.6));
    const cols = obj.windows || Math.max(2, Math.round(Math.max(w, h) * 0.7));

    if (style === "helios") {
      // Тёмный саркофаг с неоновыми швами.
      ctx.save();
      ctx.strokeStyle = "rgba(127,231,255,0.65)";
      ctx.lineWidth = 2;
      ctx.shadowColor = "#7fe7ff";
      ctx.shadowBlur = 12;
      for (let i = 1; i < 4; i++) {
        const u = i / 4;
        const a1 = this.facePoint(leftFace, u, 0.1, H), a2 = this.facePoint(leftFace, u, 0.9, H);
        ctx.beginPath(); ctx.moveTo(a1[0], a1[1]); ctx.lineTo(a2[0], a2[1]); ctx.stroke();
        const b1 = this.facePoint(rightFace, u, 0.1, H), b2 = this.facePoint(rightFace, u, 0.9, H);
        ctx.beginPath(); ctx.moveTo(b1[0], b1[1]); ctx.lineTo(b2[0], b2[1]); ctx.stroke();
      }
      const l1 = this.facePoint(leftFace, 0, 0.24, H), l2 = this.facePoint(leftFace, 1, 0.24, H);
      ctx.beginPath(); ctx.moveTo(l1[0], l1[1]); ctx.lineTo(l2[0], l2[1]); ctx.stroke();
      const r1 = this.facePoint(rightFace, 0, 0.24, H), r2 = this.facePoint(rightFace, 1, 0.24, H);
      ctx.beginPath(); ctx.moveTo(r1[0], r1[1]); ctx.lineTo(r2[0], r2[1]); ctx.stroke();
      ctx.restore();
      // Вентиляционные решётки.
      ctx.fillStyle = "rgba(10,15,17,0.8)";
      for (let i = 0; i < 4; i++) {
        const p = this.facePoint(rightFace, 0.14 + i * 0.2, 0.62, H);
        ctx.fillRect(p[0] - 12, p[1], 24, 10);
        ctx.fillStyle = "rgba(127,231,255,0.16)";
        ctx.fillRect(p[0] - 12, p[1] + 2, 24, 2);
        ctx.fillStyle = "rgba(10,15,17,0.8)";
      }
      // Крыша: надстройки и антенны.
      ctx.fillStyle = "#2c363b";
      const rp = [N[0] + 20, N[1] - H + 4];
      ctx.beginPath();
      ctx.moveTo(N[0] + 22, N[1] - H + 4);
      ctx.lineTo(E[0] - 20, E[1] - H - 2);
      ctx.lineTo(S[0] - 4, S[1] - H - 12);
      ctx.lineTo(Wc[0] + 10, Wc[1] - H - 2);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = "rgba(127,231,255,0.35)";
      ctx.lineWidth = 1.4;
      ctx.stroke();
    } else {
      // Окна на двух гранях.
      if (floors >= 1 && cols >= 1) {
        const wcols = Math.max(1, Math.round(cols * (w >= h ? 1 : 0.7)));
        const wcols2 = Math.max(1, Math.round(cols * (h >= w ? 1 : 0.7)));
        const rows = Math.max(1, floors);
        this.drawWindows(ctx, leftFace, H, wcols, rows, seed * 13 + 1, { litChance: style === "panel" ? 0.14 : 0.1 });
        this.drawWindows(ctx, rightFace, H, wcols2, rows, seed * 17 + 5, { litChance: style === "panel" ? 0.12 : 0.08 });
      }
      // Детали по стилю.
      if (style === "panel") {
        // Балконы и панельные швы.
        for (let r = 1; r < floors; r++) {
          const v = (r + 0.72) / floors;
          for (const face of [leftFace, rightFace]) {
            const a = this.facePoint(face, 0.1, v, H);
            const b = this.facePoint(face, 0.9, v, H);
            ctx.strokeStyle = "rgba(20,20,18,0.35)";
            ctx.lineWidth = 3;
            ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.stroke();
          }
        }
        for (let c = 1; c < 3; c++) {
          for (const face of [leftFace, rightFace]) {
            const a = this.facePoint(face, c / 3, 0.08, H);
            const b = this.facePoint(face, c / 3, 0.92, H);
            ctx.strokeStyle = "rgba(20,20,18,0.28)";
            ctx.lineWidth = 1.2;
            ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.stroke();
          }
        }
        // Ржавые потёки.
        ctx.strokeStyle = "rgba(110,64,38,0.35)";
        ctx.lineWidth = 2;
        for (let i = 0; i < 4; i++) {
          const u = 0.15 + (i * 0.23 + (seed % 7) * 0.03) % 0.7;
          const p = this.facePoint(i % 2 ? rightFace : leftFace, u, 0.8, H);
          ctx.beginPath(); ctx.moveTo(p[0], p[1]); ctx.quadraticCurveTo(p[0] + 3, p[1] + 12, p[0] - 2, p[1] + 26); ctx.stroke();
        }
      } else if (style === "factory") {
        // Крупные окна-полосы и вентиляция.
        for (const face of [leftFace, rightFace]) {
          const a = this.facePoint(face, 0.08, 0.66, H);
          const b = this.facePoint(face, 0.92, 0.66, H);
          ctx.strokeStyle = "#1b2222";
          ctx.lineWidth = 10;
          ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.stroke();
          ctx.strokeStyle = "rgba(160,190,190,0.22)";
          ctx.lineWidth = 2;
          ctx.beginPath(); ctx.moveTo(a[0], a[1] - 4); ctx.lineTo(b[0], b[1] - 4); ctx.stroke();
          for (let i = 1; i < 5; i++) {
            const m = this.facePoint(face, i / 5, 0.66, H);
            ctx.strokeStyle = "rgba(10,12,12,0.7)";
            ctx.lineWidth = 2;
            ctx.beginPath(); ctx.moveTo(m[0], m[1] - 6); ctx.lineTo(m[0], m[1] + 6); ctx.stroke();
          }
        }
        // Ржавчина.
        ctx.fillStyle = "rgba(130,74,40,0.28)";
        for (let i = 0; i < 4; i++) {
          const p = this.facePoint(i % 2 ? rightFace : leftFace, 0.2 + i * 0.2, 0.32, H);
          ctx.beginPath(); ctx.ellipse(p[0], p[1], 12, 20, 0.2, 0, TAU); ctx.fill();
        }
        // Венткороб на крыше.
        ctx.fillStyle = "#3e423e";
        const vx = (N[0] + S[0]) / 2, vy = (N[1] + S[1]) / 2 - H;
        ctx.beginPath();
        ctx.moveTo(vx - 26, vy - 4); ctx.lineTo(vx + 12, vy - 20); ctx.lineTo(vx + 36, vy - 8); ctx.lineTo(vx - 2, vy + 8); ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = "rgba(220,220,200,0.12)"; ctx.lineWidth = 1; ctx.stroke();
      } else if (style === "school") {
        // Вывеска и вход.
        const p = this.facePoint(leftFace, 0.5, 0.82, H);
        ctx.fillStyle = "#2f3a38";
        ctx.fillRect(p[0] - 26, p[1] - 8, 52, 13);
        ctx.fillStyle = "#e8d9b8";
        ctx.font = "bold 8px 'IBM Plex Mono', monospace";
        ctx.textAlign = "center";
        ctx.fillText("ШКОЛА №7", p[0], p[1] + 2);
        const d = this.facePoint(leftFace, 0.5, 0, H);
        ctx.fillStyle = "#1d211f";
        ctx.beginPath();
        ctx.moveTo(d[0] - 14, d[1]); ctx.lineTo(d[0] + 6, d[1] + 8); ctx.lineTo(d[0] + 6, d[1] - 22); ctx.lineTo(d[0] - 14, d[1] - 30); ctx.closePath();
        ctx.fill();
      } else if (style === "hospital") {
        const p = this.facePoint(rightFace, 0.5, 0.84, H);
        ctx.fillStyle = "rgba(240,238,225,0.9)";
        ctx.fillRect(p[0] - 7, p[1] - 7, 14, 14);
        ctx.fillStyle = "#c05a45";
        ctx.fillRect(p[0] - 2, p[1] - 5, 4, 10);
        ctx.fillRect(p[0] - 5, p[1] - 2, 10, 4);
        const d = this.facePoint(rightFace, 0.5, 0, H);
        ctx.fillStyle = "#1c2220";
        ctx.beginPath();
        ctx.moveTo(d[0] - 14, d[1] - 2); ctx.lineTo(d[0] + 6, d[1] + 6); ctx.lineTo(d[0] + 6, d[1] - 24); ctx.lineTo(d[0] - 14, d[1] - 32); ctx.closePath();
        ctx.fill();
      } else if (style === "lab") {
        ctx.fillStyle = "rgba(127,169,201,0.45)";
        const a = this.facePoint(leftFace, 0.04, 0.9, H), b = this.facePoint(leftFace, 0.96, 0.9, H);
        ctx.strokeStyle = "rgba(127,169,201,0.55)"; ctx.lineWidth = 4;
        ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.stroke();
        const c = this.facePoint(rightFace, 0.04, 0.9, H), d2 = this.facePoint(rightFace, 0.96, 0.9, H);
        ctx.beginPath(); ctx.moveTo(c[0], c[1]); ctx.lineTo(d2[0], d2[1]); ctx.stroke();
        // Антенна.
        ctx.strokeStyle = "#9aa7a2"; ctx.lineWidth = 2;
        const ant = [N[0] + 24, N[1] - H - 6];
        ctx.beginPath(); ctx.moveTo(ant[0], ant[1]); ctx.lineTo(ant[0] + 8, ant[1] - 36); ctx.stroke();
        ctx.fillStyle = "#7fe7ff"; ctx.beginPath(); ctx.arc(ant[0] + 8, ant[1] - 38, 2.4, 0, TAU); ctx.fill();
        ctx.save(); ctx.globalCompositeOperation = "lighter"; glowDot(ctx, ant[0] + 8, ant[1] - 38, 12, "#7fe7ff", 0.8); ctx.restore();
      } else if (style === "bunker") {
        // Бойницы.
        ctx.fillStyle = "#101414";
        for (let i = 0; i < 3; i++) {
          const p = this.facePoint(leftFace, 0.2 + i * 0.3, 0.62, H);
          ctx.beginPath(); ctx.moveTo(p[0] - 10, p[1]); ctx.lineTo(p[0] + 4, p[1] - 5); ctx.lineTo(p[0] + 4, p[1] + 2); ctx.lineTo(p[0] - 10, p[1] + 7); ctx.closePath(); ctx.fill();
        }
        ctx.strokeStyle = "#7d8379"; ctx.lineWidth = 2;
        const p = [S[0] - 10, S[1] - H - 2];
        ctx.beginPath(); ctx.moveTo(p[0], p[1]); ctx.lineTo(p[0] + 4, p[1] - 34); ctx.stroke();
        ctx.fillStyle = "#c9c4a8"; ctx.beginPath(); ctx.arc(p[0] + 4, p[1] - 36, 2, 0, TAU); ctx.fill();
      } else if (style === "wood" || style === "barn") {
        // Доски и ворота.
        ctx.strokeStyle = "rgba(25,18,12,0.4)";
        ctx.lineWidth = 1.2;
        for (let i = 1; i < 6; i++) {
          for (const face of [leftFace, rightFace]) {
            const a = this.facePoint(face, i / 6, 0.05, H);
            const b = this.facePoint(face, i / 6, 0.95, H);
            ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.stroke();
          }
        }
        if (style === "barn") {
          const d = this.facePoint(leftFace, 0.5, 0, H);
          ctx.fillStyle = "#2f2118";
          ctx.beginPath();
          ctx.moveTo(d[0] - 18, d[1]); ctx.lineTo(d[0] + 8, d[1] + 10); ctx.lineTo(d[0] + 8, d[1] - 34); ctx.lineTo(d[0] - 18, d[1] - 44); ctx.closePath(); ctx.fill();
          ctx.strokeStyle = "#8c6742"; ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.moveTo(d[0] - 16, d[1] - 2); ctx.lineTo(d[0] + 6, d[1] - 28);
          ctx.moveTo(d[0] + 6, d[1] + 4); ctx.lineTo(d[0] - 16, d[1] - 28);
          ctx.stroke();
        }
      } else if (style === "industrial" || style === "concrete") {
        // Вертикальные потёки.
        ctx.strokeStyle = "rgba(20,20,18,0.25)";
        ctx.lineWidth = 2;
        for (let i = 0; i < 3; i++) {
          const pr = this.facePoint(i % 2 ? rightFace : leftFace, 0.25 + i * 0.25, 0.72, H);
          ctx.beginPath(); ctx.moveTo(pr[0], pr[1]); ctx.lineTo(pr[0] + 2, pr[1] + 22); ctx.stroke();
        }
      }
    }

    // Крышные детали: парапет/антенна/вентиляция.
    if (style !== "helios") {
      ctx.strokeStyle = "rgba(235,230,210,0.18)";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(N[0], N[1] - H); ctx.lineTo(E[0], E[1] - H); ctx.lineTo(S[0], S[1] - H); ctx.lineTo(Wc[0], Wc[1] - H); ctx.closePath();
      ctx.stroke();
      if (obj.height > 3.5) {
        // Небольшая надстройка на крыше.
        const mx = (N[0] + S[0]) / 2 - 12, my = (N[1] + S[1]) / 2 - H - 8;
        ctx.fillStyle = "#3d423f";
        ctx.beginPath();
        ctx.moveTo(mx - 14, my); ctx.lineTo(mx + 8, my - 10); ctx.lineTo(mx + 26, my - 1); ctx.lineTo(mx + 4, my + 9); ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = "rgba(255,240,200,0.14)"; ctx.lineWidth = 1; ctx.stroke();
        if (seed % 3 === 0) {
          ctx.strokeStyle = "#7e827a"; ctx.lineWidth = 2;
          ctx.beginPath(); ctx.moveTo(mx + 4, my - 2); ctx.lineTo(mx + 10, my - 38); ctx.stroke();
          ctx.fillStyle = "#c05a45"; ctx.beginPath(); ctx.arc(mx + 10, my - 40, 2.2, 0, TAU); ctx.fill();
        }
      }
    }
  }

  drawWallObject(ctx, obj, t) {
    const H = (obj.height || 1.2) * H_UNIT;
    const st = BOX_STYLES[obj.style || "brick"] || BOX_STYLES.brick;
    const parts = this.boxBody(ctx, obj.w, obj.h, H, obj.style || "brick");
    // Швы.
    ctx.strokeStyle = "rgba(15,14,12,0.28)";
    ctx.lineWidth = 1;
    const { S, E, W: Wc } = parts;
    if (obj.w > obj.h) {
      for (let i = 1; i < 5; i++) {
        const x = Wc[0] + (S[0] - Wc[0]) * (i / 5);
        const y = Wc[1] + (S[1] - Wc[1]) * (i / 5);
        ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x, y - H); ctx.stroke();
      }
    } else {
      for (let i = 1; i < 5; i++) {
        const x = S[0] + (E[0] - S[0]) * (i / 5);
        const y = S[1] + (E[1] - S[1]) * (i / 5);
        ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x, y - H); ctx.stroke();
      }
    }
    // Верхний торец.
    ctx.strokeStyle = "rgba(230,220,190,0.2)";
    ctx.lineWidth = 1.2;
    const { N } = parts;
    ctx.beginPath(); ctx.moveTo(N[0], N[1] - H); ctx.lineTo(E[0], E[1] - H); ctx.lineTo(S[0], S[1] - H); ctx.lineTo(Wc[0], Wc[1] - H); ctx.closePath(); ctx.stroke();
  }

  drawFence(ctx, obj, t) {
    const style = obj.style || "metal";
    const alongX = (obj.w || 0) >= (obj.h || 0);
    const len = alongX ? obj.w : obj.h;
    const n = Math.max(2, Math.round(len / 1.15));
    const H = 22;
    const P = (x, y) => [(x - y) * ISO_X, (x + y) * ISO_Y];
    const posts = [];
    for (let i = 0; i <= n; i++) {
      const u = i / n;
      const x = alongX ? u * obj.w : (obj.w || 0) / 2;
      const y = alongX ? (obj.h || 0) / 2 : u * obj.h;
      posts.push(P(x, y));
    }
    // Тень.
    ctx.strokeStyle = "rgba(0,0,0,0.28)";
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(posts[0][0] + 4, posts[0][1] + 4);
    for (let i = 1; i < posts.length; i++) ctx.lineTo(posts[i][0] + 4, posts[i][1] + 4);
    ctx.stroke();
    // Сетка/проволока.
    ctx.strokeStyle = style === "wood" ? "rgba(122,96,62,0.85)" : "rgba(160,168,158,0.55)";
    ctx.lineWidth = 1.2;
    for (let row = 1; row <= 3; row++) {
      const yy = -H * (row / 3.4);
      ctx.beginPath();
      ctx.moveTo(posts[0][0], posts[0][1] + yy);
      for (let i = 1; i < posts.length; i++) ctx.lineTo(posts[i][0], posts[i][1] + yy);
      ctx.stroke();
    }
    if (style === "metal") {
      ctx.strokeStyle = "rgba(190,196,184,0.2)";
      ctx.lineWidth = 1;
      for (let i = 0; i < posts.length - 1; i++) {
        for (let k = 0; k < 2; k++) {
          const a0 = posts[i], a1 = posts[i + 1];
          ctx.beginPath();
          ctx.moveTo(a0[0] + (a1[0] - a0[0]) * 0.1, a0[1] + (a1[1] - a0[1]) * 0.1 - H * 0.2 + k * 6);
          ctx.lineTo(a0[0] + (a1[0] - a0[0]) * 0.9, a0[1] + (a1[1] - a0[1]) * 0.9 - H * 0.2 + 6 + k * 6);
          ctx.stroke();
        }
      }
    }
    // Столбы.
    for (const p of posts) {
      ctx.strokeStyle = style === "wood" ? "#5c452e" : "#4a504c";
      ctx.lineWidth = 3.2;
      ctx.lineCap = "round";
      ctx.beginPath(); ctx.moveTo(p[0], p[1]); ctx.lineTo(p[0], p[1] - H); ctx.stroke();
      ctx.fillStyle = style === "wood" ? "#8a6a45" : "#7a827c";
      ctx.beginPath(); ctx.arc(p[0], p[1] - H, 2.2, 0, TAU); ctx.fill();
    }
    if (style === "concrete") {
      // Бетонные плиты.
      for (let i = 0; i < posts.length - 1; i++) {
        const a = posts[i], b = posts[i + 1];
        ctx.fillStyle = "#6e7168";
        ctx.beginPath();
        ctx.moveTo(a[0], a[1] - 2); ctx.lineTo(b[0], b[1] - 2);
        ctx.lineTo(b[0], b[1] - H); ctx.lineTo(a[0], a[1] - H); ctx.closePath(); ctx.fill();
        ctx.fillStyle = "rgba(20,20,18,0.25)";
        ctx.beginPath(); ctx.moveTo(a[0], a[1] - H); ctx.lineTo(b[0], b[1] - H); ctx.lineTo(b[0], b[1] - H + 3); ctx.lineTo(a[0], a[1] - H + 3); ctx.fill();
      }
    }
  }

  /* ---------- деревья и природа ---------- */

  drawPine(ctx, obj, t) {
    const H = (obj.height || 4) * H_UNIT;
    const seed = obj.seed || 1;
    const sway = Math.sin(t * 0.9 + (obj.x + obj.y) * 0.7) * 2.2;
    // Тень.
    ctx.fillStyle = "rgba(0,0,0,0.32)";
    ctx.beginPath();
    ctx.ellipse(8, 3, 22, 9, 0, 0, TAU);
    ctx.fill();
    // Ствол.
    ctx.strokeStyle = "#3a2d21";
    ctx.lineWidth = 5.5;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.quadraticCurveTo(2, -H * 0.35, sway * 0.4, -H * 0.72);
    ctx.stroke();
    ctx.strokeStyle = "rgba(120,92,62,0.5)";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(-1, -4);
    ctx.quadraticCurveTo(1, -H * 0.3, sway * 0.3 - 1, -H * 0.6);
    ctx.stroke();
    // Ярусы хвои.
    const layers = 5;
    const baseY = -H * 0.35;
    const rng = mulberry32(seed * 13 + 7);
    for (let i = 0; i < layers; i++) {
      const f = i / (layers - 1);
      const y = -H * 0.38 - f * H * 0.55;
      const w = lerp(36, 9, f) + (rng() - 0.5) * 6;
      const hgt = lerp(30, 18, f);
      const ox = sway * (0.4 + f * 0.7);
      // Тёмная подложка.
      ctx.fillStyle = ["#263a25", "#2d4429", "#334c2e"][i % 3];
      ctx.beginPath();
      ctx.moveTo(ox, y - hgt);
      ctx.quadraticCurveTo(ox + w * 0.45, y - hgt * 0.42, ox + w, y + 2);
      ctx.quadraticCurveTo(ox + w * 0.35, y - 3, ox + w * 0.15, y + 5);
      ctx.quadraticCurveTo(ox, y + 1, ox - w * 0.2, y + 5);
      ctx.quadraticCurveTo(ox - w * 0.4, y - 3, ox - w, y + 2);
      ctx.quadraticCurveTo(ox - w * 0.5, y - hgt * 0.45, ox, y - hgt);
      ctx.closePath();
      ctx.fill();
      // Светлая сторона.
      ctx.fillStyle = "rgba(132,158,86,0.28)";
      ctx.beginPath();
      ctx.moveTo(ox, y - hgt);
      ctx.quadraticCurveTo(ox + w * 0.45, y - hgt * 0.42, ox + w, y + 2);
      ctx.quadraticCurveTo(ox + w * 0.35, y - 3, ox + w * 0.15, y + 5);
      ctx.quadraticCurveTo(ox + 2, y - 4, ox, y - hgt);
      ctx.fill();
      // Иголки.
      ctx.strokeStyle = "rgba(20,34,20,0.4)";
      ctx.lineWidth = 1;
      for (let k = 0; k < 4; k++) {
        const px = ox + (rng() - 0.5) * w * 1.2;
        const py = y - rng() * hgt * 0.7;
        ctx.beginPath(); ctx.moveTo(px, py); ctx.lineTo(px + (rng() - 0.5) * 5, py - 4); ctx.stroke();
      }
    }
  }

  drawBirch(ctx, obj, t) {
    const H = (obj.height || 3.6) * H_UNIT;
    const seed = obj.seed || 1;
    const sway = Math.sin(t * 1.1 + (obj.x + obj.y) * 0.5) * 3;
    ctx.fillStyle = "rgba(0,0,0,0.28)";
    ctx.beginPath(); ctx.ellipse(8, 3, 19, 7.5, 0, 0, TAU); ctx.fill();
    // Ствол.
    ctx.strokeStyle = "#d6d0bd";
    ctx.lineWidth = 4.6;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.quadraticCurveTo(3, -H * 0.4, sway * 0.6, -H * 0.78);
    ctx.stroke();
    ctx.strokeStyle = "#3a352d";
    ctx.lineWidth = 1.4;
    const rng = mulberry32(seed * 7 + 3);
    for (let i = 0; i < 7; i++) {
      const f = 0.1 + i * 0.1;
      const y = -H * f;
      const x = 2 + f * sway * 0.5;
      ctx.beginPath(); ctx.moveTo(x - 4 + rng() * 2, y); ctx.lineTo(x + 3 + rng() * 2, y - 1.5); ctx.stroke();
    }
    // Крона: несколько кластеров листвы.
    const colors = ["#6c7a3d", "#7d8a46", "#59692f", "#8a944d", "#4e5e2b"];
    for (let i = 0; i < 9; i++) {
      const f = 0.42 + (i / 9) * 0.58;
      const a = (i / 9) * TAU + seed;
      const r = lerp(28, 14, f);
      const cx = sway * f + Math.cos(a) * r * 0.8;
      const cy = -H * f - 10 + Math.sin(a) * r * 0.55;
      const cr = 11 + rng() * 8;
      ctx.fillStyle = colors[i % colors.length];
      ctx.globalAlpha = 0.9;
      ctx.beginPath(); ctx.ellipse(cx, cy, cr, cr * 0.82, rng() * 2, 0, TAU); ctx.fill();
      ctx.fillStyle = "rgba(210,214,140,0.18)";
      ctx.beginPath(); ctx.ellipse(cx - cr * 0.25, cy - cr * 0.3, cr * 0.55, cr * 0.42, 0, 0, TAU); ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  drawDeadTree(ctx, obj, t) {
    const H = (obj.height || 3.4) * H_UNIT;
    const seed = obj.seed || 1;
    const rng = mulberry32(seed * 17 + 5);
    const sway = Math.sin(t * 0.7 + (obj.x + obj.y) * 0.4) * 1.8;
    ctx.fillStyle = "rgba(0,0,0,0.28)";
    ctx.beginPath(); ctx.ellipse(7, 2, 16, 6.5, 0, 0, TAU); ctx.fill();
    ctx.strokeStyle = "#4a423a";
    ctx.lineCap = "round";
    // Кривой ствол.
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.bezierCurveTo(-3, -H * 0.3, 6, -H * 0.55, sway, -H * 0.8);
    ctx.stroke();
    ctx.strokeStyle = "#5e5448";
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.moveTo(-1, -2);
    ctx.bezierCurveTo(-3, -H * 0.3, 5, -H * 0.55, sway - 1, -H * 0.76);
    ctx.stroke();
    // Ветви.
    const branches = 5;
    for (let i = 0; i < branches; i++) {
      const f = 0.34 + i * 0.12;
      const bx = sway * f + (rng() - 0.5) * 4;
      const by = -H * f;
      const dir = i % 2 ? 1 : -1;
      const len = (32 + rng() * 34) * (1 - f * 0.4);
      ctx.strokeStyle = "#423b34";
      ctx.lineWidth = 2.6 - i * 0.25;
      ctx.beginPath();
      ctx.moveTo(bx, by);
      ctx.quadraticCurveTo(bx + dir * len * 0.5, by - len * 0.35, bx + dir * len, by - len * 0.25 - 6);
      ctx.stroke();
      // Веточки.
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(bx + dir * len * 0.6, by - len * 0.3);
      ctx.lineTo(bx + dir * len * 0.78, by - len * 0.55);
      ctx.moveTo(bx + dir * len * 0.45, by - len * 0.25);
      ctx.lineTo(bx + dir * len * 0.36, by - len * 0.5);
      ctx.stroke();
    }
    // Корни.
    ctx.strokeStyle = "#3c352e";
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(0, -2); ctx.quadraticCurveTo(-7, 1, -12, 4);
    ctx.moveTo(2, -2); ctx.quadraticCurveTo(9, 1, 14, 5);
    ctx.stroke();
  }

  drawBush(ctx, obj, t) {
    const seed = obj.seed || 1;
    const rng = mulberry32(seed * 3 + 1);
    const sway = Math.sin(t * 1.2 + obj.x) * 1.5;
    ctx.fillStyle = "rgba(0,0,0,0.22)";
    ctx.beginPath(); ctx.ellipse(5, 2, 16, 6, 0, 0, TAU); ctx.fill();
    const cols = ["#3b4d2c", "#475c33", "#52683a", "#34452a"];
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI - 0.2;
      const cx = Math.cos(a) * 14 + sway * 0.5;
      const cy = -6 - Math.sin(a) * 8 - rng() * 5;
      ctx.fillStyle = cols[i % cols.length];
      ctx.beginPath(); ctx.ellipse(cx, cy, 11 + rng() * 5, 8 + rng() * 4, rng(), 0, TAU); ctx.fill();
    }
    ctx.fillStyle = "rgba(180,200,120,0.24)";
    ctx.beginPath(); ctx.ellipse(-4 + sway, -12, 9, 5, -0.3, 0, TAU); ctx.fill();
    if (seed % 3 === 0) {
      ctx.fillStyle = "#c05a45";
      for (let i = 0; i < 4; i++) {
        ctx.beginPath(); ctx.arc(-8 + i * 5 + sway, -9 - (i % 2) * 4, 1.6, 0, TAU); ctx.fill();
      }
    }
  }

  drawReed(ctx, obj, t) {
    const H = (obj.height || 1.5) * H_UNIT;
    const seed = obj.seed || 1;
    const rng = mulberry32(seed * 11 + 3);
    const sway = Math.sin(t * 1.6 + obj.x * 0.9 + obj.y * 0.4) * 3;
    const n = 7;
    for (let i = 0; i < n; i++) {
      const bx = (rng() - 0.5) * 16;
      const hh = H * (0.55 + rng() * 0.55);
      const lean = (rng() - 0.5) * 8 + sway;
      ctx.strokeStyle = i % 3 === 0 ? "#7c7a44" : "#5c6b3c";
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(bx, 0);
      ctx.quadraticCurveTo(bx + lean * 0.3, -hh * 0.5, bx + lean, -hh);
      ctx.stroke();
      if (i % 2 === 0) {
        const topX = bx + lean, topY = -hh;
        ctx.fillStyle = "#6b4a2e";
        ctx.beginPath(); ctx.ellipse(topX, topY - 5, 2.4, 7, lean * 0.03, 0, TAU); ctx.fill();
        ctx.fillStyle = "rgba(200,160,100,0.35)";
        ctx.beginPath(); ctx.ellipse(topX - 0.8, topY - 7, 1.1, 3.6, 0, 0, TAU); ctx.fill();
        ctx.strokeStyle = "#8a8a55";
        ctx.beginPath(); ctx.moveTo(topX, topY - 12); ctx.lineTo(topX + lean * 0.2, topY - 19); ctx.stroke();
      }
    }
  }

  drawRock(ctx, obj, t) {
    const seed = obj.seed || 1;
    const rng = mulberry32(seed * 7 + 2);
    const w = (obj.w || 1) * 32, h = (obj.h || 1) * 30;
    const H = ((obj.height || 0.9) * H_UNIT) * 0.8;
    ctx.fillStyle = "rgba(0,0,0,0.3)";
    ctx.beginPath(); ctx.ellipse(w * 0.5 + 8, 5, w * 0.62, h * 0.3, 0, 0, TAU); ctx.fill();
    // Каменная глыба.
    const pts = [];
    const n = 7;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * TAU;
      const r = 0.7 + rng() * 0.35;
      pts.push([Math.cos(a) * w * 0.6 * r + w * 0.3, Math.sin(a) * h * 0.4 * r - H * 0.4 + (i % 2) * 4]);
    }
    const grd = ctx.createLinearGradient(0, -H, w, h * 0.4);
    grd.addColorStop(0, "#7c7e72");
    grd.addColorStop(0.5, "#5f6259");
    grd.addColorStop(1, "#3b3e38");
    ctx.fillStyle = grd;
    ctx.beginPath();
    ctx.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < n; i++) ctx.lineTo(pts[i][0], pts[i][1]);
    ctx.closePath();
    ctx.fill();
    // Верхний свет.
    ctx.fillStyle = "rgba(210,205,170,0.2)";
    ctx.beginPath();
    ctx.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < 4; i++) ctx.lineTo(pts[i][0], pts[i][1]);
    ctx.lineTo(pts[4][0] - 4, pts[4][1] + 5);
    ctx.closePath();
    ctx.fill();
    // Трещины и мох.
    ctx.strokeStyle = "rgba(20,22,20,0.45)";
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(w * 0.2, -H * 0.55); ctx.lineTo(w * 0.45, -H * 0.3); ctx.lineTo(w * 0.4, -H * 0.1);
    ctx.stroke();
    ctx.fillStyle = "rgba(80,100,55,0.35)";
    ctx.beginPath(); ctx.ellipse(w * 0.28, -H * 0.25, w * 0.2, h * 0.16, 0.2, 0, TAU); ctx.fill();
  }

  /* ---------- пропсы ---------- */

  drawProp(ctx, obj, t) {
    const kind = obj.kind;
    const h = (obj.height || 0.8) * H_UNIT;
    const seed = obj.seed || 1;
    switch (kind) {
      case "campfire": {
        // Камни, брёвна, пламя.
        ctx.fillStyle = "rgba(0,0,0,0.32)";
        ctx.beginPath(); ctx.ellipse(4, 4, 26, 11, 0, 0, TAU); ctx.fill();
        for (let i = 0; i < 8; i++) {
          const a = (i / 8) * TAU;
          const sx = Math.cos(a) * 20, sy = Math.sin(a) * 9 + 3;
          ctx.fillStyle = i % 2 ? "#55564e" : "#43443d";
          ctx.beginPath(); ctx.ellipse(sx, sy, 6.2, 4.4, a, 0, TAU); ctx.fill();
          ctx.fillStyle = "rgba(200,190,160,0.14)";
          ctx.beginPath(); ctx.ellipse(sx - 1, sy - 1.4, 3.2, 1.8, a, 0, TAU); ctx.fill();
        }
        // Брёвна.
        ctx.strokeStyle = "#3c2b1c";
        ctx.lineWidth = 6;
        ctx.lineCap = "round";
        ctx.beginPath(); ctx.moveTo(-15, 0); ctx.lineTo(12, -4); ctx.stroke();
        ctx.strokeStyle = "#513a25";
        ctx.lineWidth = 5;
        ctx.beginPath(); ctx.moveTo(-10, 4); ctx.lineTo(15, -6); ctx.stroke();
        // Пламя.
        const fl = Math.sin(t * 8 + seed) * 0.5 + 0.5;
        ctx.save();
        ctx.globalCompositeOperation = "lighter";
        const grd = ctx.createRadialGradient(0, -12, 2, 0, -12, 44);
        grd.addColorStop(0, "rgba(255,190,90,0.65)");
        grd.addColorStop(0.4, "rgba(255,130,50,0.28)");
        grd.addColorStop(1, "rgba(255,100,40,0)");
        ctx.fillStyle = grd;
        ctx.beginPath(); ctx.arc(0, -12, 44, 0, TAU); ctx.fill();
        for (let i = 0; i < 3; i++) {
          const ox = (i - 1) * 6;
          const hh = 18 + (i === 1 ? 12 : 5) + fl * 7;
          ctx.fillStyle = i === 1 ? "rgba(255,200,100,0.9)" : "rgba(255,140,60,0.8)";
          ctx.beginPath();
          ctx.moveTo(ox - 5, -2);
          ctx.quadraticCurveTo(ox - 8 + Math.sin(t * 7 + i) * 3, -hh * 0.6, ox + Math.sin(t * 9 + i * 2) * 4, -hh);
          ctx.quadraticCurveTo(ox + 8, -hh * 0.5, ox + 5, -2);
          ctx.closePath();
          ctx.fill();
        }
        // Искры.
        for (let i = 0; i < 4; i++) {
          const ph = (t * 1.5 + i * 0.27) % 1;
          ctx.fillStyle = `rgba(255,190,110,${(1 - ph) * 0.8})`;
          ctx.beginPath(); ctx.arc(Math.sin(i * 3 + t * 2) * 10, -14 - ph * 32, 1.4, 0, TAU); ctx.fill();
        }
        ctx.restore();
        break;
      }
      case "tent": {
        const w = (obj.w || 2.6) * 32, d = (obj.h || 2.2) * 16;
        const m = (obj.w || 2.6);
        ctx.fillStyle = "rgba(0,0,0,0.3)";
        ctx.beginPath(); ctx.ellipse(0, 2, w * 0.62, d * 0.5, 0, 0, TAU); ctx.fill();
        const fabric = obj.style === "syndicate" ? "#5a3a31" : obj.style === "olive" ? "#4c5540" : obj.style === "institute" ? "#a9b2ad" : "#6f6a54";
        const fabricDark = obj.style === "syndicate" ? "#3a2620" : obj.style === "institute" ? "#7e8884" : "#4e4a3b";
        ctx.fillStyle = fabricDark;
        ctx.beginPath();
        ctx.moveTo(-w * 0.62, -4);
        ctx.lineTo(w * 0.1, -h * 1.05);
        ctx.lineTo(w * 0.62, -2);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = fabric;
        ctx.beginPath();
        ctx.moveTo(-w * 0.72, 2);
        ctx.lineTo(w * 0.1, -h * 1.15);
        ctx.lineTo(w * 0.72, 4);
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = "rgba(255,240,210,0.16)";
        ctx.lineWidth = 1.2;
        ctx.beginPath(); ctx.moveTo(w * 0.1, -h * 1.15); ctx.lineTo(w * 0.1, 3); ctx.stroke();
        // Вход.
        ctx.fillStyle = "#181812";
        ctx.beginPath();
        ctx.moveTo(-w * 0.08, 2);
        ctx.lineTo(w * 0.1, -h * 0.7);
        ctx.lineTo(w * 0.3, 3);
        ctx.closePath();
        ctx.fill();
        // Растяжки.
        ctx.strokeStyle = "rgba(200,190,160,0.4)";
        ctx.lineWidth = 1;
        ctx.beginPath(); ctx.moveTo(w * 0.72, 3); ctx.lineTo(w * 0.95, 6); ctx.moveTo(-w * 0.72, 2); ctx.lineTo(-w * 0.92, 6); ctx.stroke();
        break;
      }
      case "crate": {
        const w = obj.w || 0.9, d = obj.h || 0.9;
        const H = h || 20;
        const P = (x, y) => [(x - y) * ISO_X, (x + y) * ISO_Y];
        const N = P(0, 0), E = P(w, 0), S = P(w, d), Wc = P(0, d);
        ctx.fillStyle = "rgba(0,0,0,0.28)";
        ctx.beginPath(); ctx.moveTo(N[0] + 2, N[1] + 5); ctx.lineTo(E[0] + 7, E[1] + 6); ctx.lineTo(S[0], S[1] + 8); ctx.lineTo(Wc[0] - 7, Wc[1] + 6); ctx.closePath(); ctx.fill();
        ctx.fillStyle = "#5c4830";
        ctx.beginPath(); ctx.moveTo(Wc[0], Wc[1]); ctx.lineTo(S[0], S[1]); ctx.lineTo(S[0], S[1] - H); ctx.lineTo(Wc[0], Wc[1] - H); ctx.closePath(); ctx.fill();
        ctx.fillStyle = "#7d6241";
        ctx.beginPath(); ctx.moveTo(S[0], S[1]); ctx.lineTo(E[0], E[1]); ctx.lineTo(E[0], E[1] - H); ctx.lineTo(S[0], S[1] - H); ctx.closePath(); ctx.fill();
        ctx.fillStyle = "#94764f";
        ctx.beginPath(); ctx.moveTo(N[0], N[1] - H); ctx.lineTo(E[0], E[1] - H); ctx.lineTo(S[0], S[1] - H); ctx.lineTo(Wc[0], Wc[1] - H); ctx.closePath(); ctx.fill();
        ctx.strokeStyle = "rgba(30,22,14,0.6)";
        ctx.lineWidth = 1.4;
        ctx.beginPath(); ctx.moveTo(N[0], N[1] - H); ctx.lineTo(E[0], E[1] - H); ctx.lineTo(S[0], S[1] - H); ctx.lineTo(Wc[0], Wc[1] - H); ctx.closePath(); ctx.stroke();
        ctx.strokeStyle = "rgba(220,190,140,0.25)";
        ctx.beginPath(); ctx.moveTo(Wc[0] + 2, Wc[1] - H * 0.5); ctx.lineTo(S[0] - 2, S[1] - H * 0.5); ctx.lineTo(E[0] - 2, E[1] - H * 0.5); ctx.stroke();
        break;
      }
      case "barrel": {
        const r = 10, H = h || 24;
        ctx.fillStyle = "rgba(0,0,0,0.3)";
        ctx.beginPath(); ctx.ellipse(4, 4, 14, 6, 0, 0, TAU); ctx.fill();
        const c1 = obj.style === "rust" ? "#7a4e33" : "#3f5a52";
        const c2 = obj.style === "rust" ? "#a36a45" : "#55766b";
        const grd = ctx.createLinearGradient(-r, 0, r, 0);
        grd.addColorStop(0, c1); grd.addColorStop(0.45, c2); grd.addColorStop(1, c1);
        ctx.fillStyle = grd;
        rr(ctx, -r, -H, r * 2, H, 4);
        ctx.fill();
        ctx.fillStyle = c2;
        ctx.beginPath(); ctx.ellipse(0, -H, r, 4.2, 0, 0, TAU); ctx.fill();
        ctx.strokeStyle = "rgba(20,20,16,0.55)"; ctx.lineWidth = 1.6;
        ctx.beginPath(); ctx.ellipse(0, -H, r, 4.2, 0, 0, TAU); ctx.stroke();
        ctx.strokeStyle = "rgba(20,20,16,0.4)"; ctx.lineWidth = 2;
        ctx.beginPath(); ctx.moveTo(-r, -H * 0.32); ctx.quadraticCurveTo(0, -H * 0.28, r, -H * 0.32); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(-r, -H * 0.7); ctx.quadraticCurveTo(0, -H * 0.66, r, -H * 0.7); ctx.stroke();
        // Топливо/пятно.
        if (obj.style === "rust") {
          ctx.fillStyle = "rgba(40,26,18,0.5)";
          ctx.beginPath(); ctx.ellipse(2, -9, 7, 4, 0, 0, TAU); ctx.fill();
        }
        break;
      }
      case "container": {
        const w = obj.w || 2.4, d = obj.h || 1.3, H = h || 34;
        const style = obj.style || "rust";
        const st = BOX_STYLES[style] || BOX_STYLES.rust;
        const parts = this.boxBody(ctx, w, d, H, style);
        const { S, E, W: Wc, N } = parts;
        // Гофра.
        ctx.strokeStyle = "rgba(15,15,13,0.35)";
        ctx.lineWidth = 1.4;
        for (let i = 1; i < 8; i++) {
          const u = i / 8;
          const a = this.facePoint({ a: [Wc[0], Wc[1]], b: [S[0], S[1]] }, u, 0.08, H);
          const b = this.facePoint({ a: [Wc[0], Wc[1]], b: [S[0], S[1]] }, u, 0.92, H);
          ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.stroke();
        }
        // Дверь-запор.
        const dp = this.facePoint({ a: [S[0], S[1]], b: [E[0], E[1]] }, 0.5, 0.5, H);
        ctx.strokeStyle = "rgba(210,200,170,0.25)"; ctx.lineWidth = 2;
        ctx.beginPath(); ctx.moveTo(dp[0], dp[1] - 10); ctx.lineTo(dp[0], dp[1] + 10); ctx.stroke();
        break;
      }
      case "sandbag": {
        const w = (obj.w || 1.2) * 32;
        ctx.fillStyle = "rgba(0,0,0,0.28)";
        ctx.beginPath(); ctx.ellipse(4, 4, w * 0.55, 8, 0, 0, TAU); ctx.fill();
        for (let row = 0; row < 2; row++) {
          for (let i = 0; i < 3; i++) {
            const x = -w * 0.42 + i * w * 0.34 + (row ? w * 0.12 : 0);
            const y = -4 - row * 8 + Math.sin(i * 1.3 + seed) * 1.2;
            ctx.fillStyle = row ? "#7c7256" : "#6b6249";
            ctx.beginPath(); ctx.ellipse(x, y, w * 0.23, 6.5, 0.1, 0, TAU); ctx.fill();
            ctx.fillStyle = "rgba(215,200,160,0.18)";
            ctx.beginPath(); ctx.ellipse(x - 2, y - 2, w * 0.14, 3.4, 0.1, 0, TAU); ctx.fill();
            ctx.strokeStyle = "rgba(35,30,20,0.4)"; ctx.lineWidth = 1;
            ctx.beginPath(); ctx.ellipse(x, y, w * 0.23, 6.5, 0.1, 0, TAU); ctx.stroke();
          }
        }
        break;
      }
      case "lamp": {
        const H = h || 72;
        ctx.fillStyle = "rgba(0,0,0,0.28)";
        ctx.beginPath(); ctx.ellipse(4, 3, 12, 5, 0, 0, TAU); ctx.fill();
        ctx.strokeStyle = "#4b4f4a"; ctx.lineWidth = 4; ctx.lineCap = "round";
        ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(0, -H); ctx.stroke();
        ctx.strokeStyle = "#6a706a"; ctx.lineWidth = 1.4;
        ctx.beginPath(); ctx.moveTo(-1, -6); ctx.lineTo(-1, -H + 6); ctx.stroke();
        // Кронштейн и плафон.
        ctx.strokeStyle = "#4b4f4a"; ctx.lineWidth = 3.2;
        ctx.beginPath(); ctx.moveTo(0, -H + 4); ctx.quadraticCurveTo(14, -H - 2, 22, -H + 8); ctx.stroke();
        const fl = 0.85 + Math.sin(t * 5 + seed) * 0.1;
        ctx.fillStyle = "#2f3330";
        ctx.beginPath(); ctx.moveTo(16, -H + 10); ctx.lineTo(28, -H + 10); ctx.lineTo(31, -H + 17); ctx.lineTo(13, -H + 17); ctx.closePath(); ctx.fill();
        ctx.save();
        ctx.globalCompositeOperation = "lighter";
        const g = ctx.createRadialGradient(22, -H + 22, 2, 22, -H + 22, 44);
        g.addColorStop(0, `rgba(255,225,160,${0.6 * fl})`);
        g.addColorStop(0.45, "rgba(255,190,100,0.22)");
        g.addColorStop(1, "rgba(255,180,80,0)");
        ctx.fillStyle = g;
        ctx.beginPath(); ctx.arc(22, -H + 22, 44, 0, TAU); ctx.fill();
        ctx.fillStyle = `rgba(255,235,190,${0.9 * fl})`;
        ctx.beginPath(); ctx.arc(22, -H + 17, 4.2, 0, TAU); ctx.fill();
        ctx.restore();
        break;
      }
      case "pole": {
        const H = h || 118;
        ctx.fillStyle = "rgba(0,0,0,0.26)";
        ctx.beginPath(); ctx.ellipse(5, 3, 14, 5.5, 0, 0, TAU); ctx.fill();
        const lean = (seed % 5 - 2) * 1.2;
        ctx.strokeStyle = "#4b3d2d"; ctx.lineWidth = 5; ctx.lineCap = "round";
        ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(lean, -H); ctx.stroke();
        ctx.strokeStyle = "#6f5a40"; ctx.lineWidth = 2;
        ctx.beginPath(); ctx.moveTo(-1, -4); ctx.lineTo(lean - 1, -H + 8); ctx.stroke();
        // Траверса.
        ctx.strokeStyle = "#3f3528"; ctx.lineWidth = 4;
        ctx.beginPath(); ctx.moveTo(lean - 24, -H + 14); ctx.lineTo(lean + 24, -H + 14); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(lean - 15, -H + 24); ctx.lineTo(lean + 15, -H + 24); ctx.stroke();
        // Изоляторы.
        for (const ox of [-22, -10, 10, 22]) {
          ctx.fillStyle = "#9aa8a0";
          ctx.beginPath(); ctx.ellipse(lean + ox, -H + 10, 2.2, 3.6, 0, 0, TAU); ctx.fill();
        }
        // Провисшие провода (короткие).
        ctx.strokeStyle = "rgba(20,22,20,0.55)"; ctx.lineWidth = 1;
        ctx.beginPath(); ctx.moveTo(lean - 22, -H + 8); ctx.quadraticCurveTo(lean - 34, -H + 22, lean - 40, -H + 34); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(lean + 22, -H + 8); ctx.quadraticCurveTo(lean + 36, -H + 20, lean + 44, -H + 32); ctx.stroke();
        break;
      }
      case "sign": {
        const H = h || 44;
        const text = obj.text || "";
        const warn = obj.style === "warning";
        ctx.fillStyle = "rgba(0,0,0,0.25)";
        ctx.beginPath(); ctx.ellipse(3, 2, 10, 4, 0, 0, TAU); ctx.fill();
        ctx.strokeStyle = "#4c4a40"; ctx.lineWidth = 3.4; ctx.lineCap = "round";
        ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(0, -H); ctx.stroke();
        ctx.save();
        ctx.translate(0, -H);
        if (warn) {
          ctx.fillStyle = "#d9a636";
          ctx.strokeStyle = "#201c12"; ctx.lineWidth = 2;
          ctx.beginPath(); ctx.moveTo(0, -16); ctx.lineTo(17, 8); ctx.lineTo(-17, 8); ctx.closePath(); ctx.fill(); ctx.stroke();
          ctx.fillStyle = "#231d12"; ctx.font = "bold 12px 'IBM Plex Mono', monospace"; ctx.textAlign = "center";
          ctx.fillText("!", 0, 5);
        } else {
          ctx.fillStyle = "#2f342f";
          ctx.strokeStyle = "#7c806f"; ctx.lineWidth = 1.4;
          rr(ctx, -32, -12, 64, 22, 3); ctx.fill(); ctx.stroke();
          ctx.fillStyle = "#d8d2b8";
          ctx.font = "600 8px 'IBM Plex Mono', monospace";
          ctx.textAlign = "center";
          ctx.fillText(text || "СЕКТОР 17", 0, 2);
        }
        ctx.restore();
        break;
      }
      case "grave": {
        ctx.fillStyle = "rgba(0,0,0,0.25)";
        ctx.beginPath(); ctx.ellipse(4, 3, 13, 5, 0, 0, TAU); ctx.fill();
        ctx.fillStyle = "#5c5f57";
        rr(ctx, -9, -h, 18, h, 5); ctx.fill();
        ctx.fillStyle = "#767a70";
        rr(ctx, -8, -h, 8, h - 2, 4); ctx.fill();
        ctx.strokeStyle = "rgba(20,20,18,0.5)"; ctx.lineWidth = 1.4;
        ctx.beginPath(); ctx.moveTo(0, -h + 6); ctx.lineTo(0, -6); ctx.moveTo(-5, -h + 14); ctx.lineTo(5, -h + 14); ctx.stroke();
        ctx.fillStyle = "rgba(80,100,60,0.35)";
        ctx.beginPath(); ctx.ellipse(-4, -3, 7, 3, 0.1, 0, TAU); ctx.fill();
        break;
      }
      case "cross": {
        ctx.fillStyle = "rgba(0,0,0,0.25)";
        ctx.beginPath(); ctx.ellipse(4, 3, 11, 4.5, 0, 0, TAU); ctx.fill();
        ctx.strokeStyle = "#5a5c54"; ctx.lineWidth = 5; ctx.lineCap = "round";
        ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(0, -h); ctx.moveTo(-11, -h * 0.68); ctx.lineTo(11, -h * 0.68); ctx.stroke();
        ctx.strokeStyle = "#7c7f75"; ctx.lineWidth = 1.4;
        ctx.beginPath(); ctx.moveTo(-1, -3); ctx.lineTo(-1, -h + 4); ctx.stroke();
        break;
      }
      case "car":
      case "truck":
      case "bus":
      case "tractor":
      case "trailer": {
        this.drawVehicle(ctx, obj, t);
        break;
      }
      case "heli": {
        this.drawHeliWreck(ctx, obj, t);
        break;
      }
      case "generator": {
        const w = obj.w || 1.2, d = obj.h || 0.9, H = h || 22;
        this.boxBody(ctx, w, d, H, "metal");
        ctx.fillStyle = "#2a302f";
        const p = this.facePoint({ a: [0, 0], b: [0, 0] }, 0, 0, 0);
        // Решётка.
        const S = [(w - d) * ISO_X, (w + d) * ISO_Y];
        ctx.save(); ctx.translate(S[0] - 14, S[1] - 16);
        ctx.fillStyle = "#171b1a"; rr(ctx, -12, 0, 22, 12, 2); ctx.fill();
        ctx.strokeStyle = "rgba(160,170,160,0.35)"; ctx.lineWidth = 1;
        for (let i = 0; i < 4; i++) { ctx.beginPath(); ctx.moveTo(-10 + i * 5, 2); ctx.lineTo(-10 + i * 5, 10); ctx.stroke(); }
        ctx.restore();
        // Кабель.
        ctx.strokeStyle = "#1f2322"; ctx.lineWidth = 2;
        ctx.beginPath(); ctx.moveTo(12, 4); ctx.quadraticCurveTo(24, 8, 28, 2); ctx.stroke();
        ctx.fillStyle = "#c05a45"; ctx.beginPath(); ctx.arc(-8, -12, 2, 0, TAU); ctx.fill();
        break;
      }
      case "table": {
        const w = obj.w || 1.4, d = obj.h || 0.7;
        const P = (x, y) => [(x - y) * ISO_X, (x + y) * ISO_Y];
        const N = P(0, 0), E = P(w, 0), S = P(w, d), Wc = P(0, d);
        const H = 16;
        ctx.fillStyle = "rgba(0,0,0,0.26)";
        ctx.beginPath(); ctx.moveTo(N[0] + 2, N[1] + 5); ctx.lineTo(E[0] + 7, E[1] + 6); ctx.lineTo(S[0], S[1] + 8); ctx.lineTo(Wc[0] - 7, Wc[1] + 6); ctx.closePath(); ctx.fill();
        ctx.strokeStyle = "#3a2e21"; ctx.lineWidth = 2.6;
        for (const p of [N, E, S, Wc]) { ctx.beginPath(); ctx.moveTo(p[0], p[1]); ctx.lineTo(p[0], p[1] - H); ctx.stroke(); }
        ctx.fillStyle = "#6b5237";
        ctx.beginPath(); ctx.moveTo(Wc[0], Wc[1] - H); ctx.lineTo(S[0], S[1] - H); ctx.lineTo(E[0], E[1] - H); ctx.lineTo(N[0], N[1] - H); ctx.closePath(); ctx.fill();
        ctx.strokeStyle = "rgba(230,210,170,0.22)"; ctx.lineWidth = 1;
        ctx.beginPath(); ctx.moveTo(N[0], N[1] - H); ctx.lineTo(E[0], E[1] - H); ctx.lineTo(S[0], S[1] - H); ctx.lineTo(Wc[0], Wc[1] - H); ctx.closePath(); ctx.stroke();
        // Бумаги/кружка.
        ctx.fillStyle = "#c9c3ad";
        ctx.save(); ctx.translate(2, -H - 4); ctx.rotate(-0.2); ctx.fillRect(-7, -4, 14, 8); ctx.restore();
        ctx.fillStyle = "#6a5a44"; ctx.beginPath(); ctx.arc(-14, -H + 12, 4, 0, TAU); ctx.fill();
        break;
      }
      case "workbench": {
        const w = obj.w || 1.1, d = obj.h || 0.75, H = h || 22;
        this.boxBody(ctx, w, d, H, "wood");
        ctx.fillStyle = "#3b3d38";
        const S = [(w - d) * ISO_X, (w + d) * ISO_Y];
        ctx.save(); ctx.translate(S[0] - 12, S[1] - 22);
        rr(ctx, -10, 0, 20, 8, 2); ctx.fill();
        ctx.fillStyle = "#b9b6a4"; ctx.fillRect(-12, -12, 24, 5);
        ctx.fillStyle = "#8a6a44"; ctx.fillRect(-13, -12, 5, 9);
        ctx.strokeStyle = "#6b6f6a"; ctx.lineWidth = 2;
        ctx.beginPath(); ctx.moveTo(13, -10); ctx.lineTo(13, 6); ctx.stroke();
        ctx.fillStyle = "#c05a45"; ctx.beginPath(); ctx.arc(13, -12, 3, 0, TAU); ctx.fill();
        ctx.restore();
        break;
      }
      case "questboard": {
        const H = h || 44;
        ctx.fillStyle = "rgba(0,0,0,0.25)";
        ctx.beginPath(); ctx.ellipse(4, 3, 20, 7, 0, 0, TAU); ctx.fill();
        ctx.strokeStyle = "#3c2f21"; ctx.lineWidth = 4; ctx.lineCap = "round";
        ctx.beginPath(); ctx.moveTo(-20, 0); ctx.lineTo(-20, -H); ctx.moveTo(20, 0); ctx.lineTo(20, -H); ctx.stroke();
        ctx.fillStyle = "#57432c"; rr(ctx, -25, -H - 6, 50, 34, 3); ctx.fill();
        ctx.strokeStyle = "#8a6a45"; ctx.lineWidth = 1.6; rr(ctx, -25, -H - 6, 50, 34, 3); ctx.stroke();
        ctx.fillStyle = "#d9d2b8"; ctx.fillRect(-19, -H + 1, 12, 13); ctx.fillStyle = "#e2dcc6"; ctx.fillRect(-4, -H - 1, 12, 10); ctx.fillStyle = "#cfc7aa"; ctx.fillRect(10, -H + 3, 10, 12);
        ctx.fillStyle = "rgba(160,90,50,0.65)"; ctx.fillRect(-9, -H + 12, 4, 4); ctx.fillStyle = "rgba(70,90,50,0.65)"; ctx.fillRect(5, -H + 6, 4, 4);
        ctx.fillStyle = "#f2ad55"; ctx.beginPath(); ctx.arc(-15, -H - 8, 3, 0, TAU); ctx.fill();
        break;
      }
      case "stashbox": {
        const w = obj.w || 1.3, d = obj.h || 1.0, H = h || 26;
        this.boxBody(ctx, w, d, H, "metal");
        // Металлические полосы и замок.
        const S = [(w - d) * ISO_X, (w + d) * ISO_Y];
        ctx.save(); ctx.translate(S[0] - 4, S[1] - 12);
        ctx.fillStyle = "#c9a35c"; rr(ctx, -5, -5, 10, 10, 2); ctx.fill();
        ctx.fillStyle = "#2b2b26"; ctx.fillRect(-1.4, -2, 2.8, 5);
        ctx.restore();
        ctx.save();
        ctx.globalCompositeOperation = "lighter";
        glowDot(ctx, S[0] - 4, S[1] - 12, 16, "#f2c66b", 0.35 * (0.7 + Math.sin(t * 3) * 0.3));
        ctx.restore();
        break;
      }
      case "tower": {
        const H = h || 120;
        const style = obj.style || "wood";
        ctx.fillStyle = "rgba(0,0,0,0.32)";
        ctx.beginPath(); ctx.ellipse(4, 4, 30, 12, 0, 0, TAU); ctx.fill();
        const col = style === "wood" ? "#4b3d2b" : "#4b5350";
        // Ноги.
        ctx.strokeStyle = col; ctx.lineWidth = 4.5; ctx.lineCap = "round";
        const legs = [[-26, 0], [26, 0], [-17, 16], [17, 16]];
        for (const [lx, ly] of legs) {
          const topX = lx * 0.35, topY = -H * 0.72;
          ctx.beginPath(); ctx.moveTo(lx, -2); ctx.lineTo(topX, topY); ctx.stroke();
        }
        // Раскосы.
        ctx.strokeStyle = style === "wood" ? "#5e4c36" : "#68726e"; ctx.lineWidth = 2.4;
        for (let i = 0; i < 4; i++) {
          const y0 = -H * 0.16 - i * H * 0.14;
          const y1 = y0 - H * 0.14;
          const w0 = lerp(26, 9, (i + 1) / 6);
          const w1 = lerp(26, 9, (i + 2) / 6);
          ctx.beginPath();
          ctx.moveTo(-w0, y0); ctx.lineTo(w1, y1);
          ctx.moveTo(w0, y0); ctx.lineTo(-w1, y1);
          ctx.stroke();
        }
        // Площадка и крыша.
        ctx.fillStyle = "#3c3a30";
        ctx.beginPath();
        ctx.moveTo(-24, -H * 0.72); ctx.lineTo(0, -H * 0.8); ctx.lineTo(24, -H * 0.72); ctx.lineTo(0, -H * 0.64); ctx.closePath(); ctx.fill();
        ctx.strokeStyle = col; ctx.lineWidth = 3;
        ctx.beginPath(); ctx.moveTo(-24, -H * 0.72); ctx.lineTo(-24, -H * 0.86); ctx.lineTo(0, -H * 0.94); ctx.lineTo(24, -H * 0.86); ctx.lineTo(24, -H * 0.72); ctx.stroke();
        ctx.fillStyle = style === "wood" ? "#3f3324" : "#343a38";
        ctx.beginPath();
        ctx.moveTo(-27, -H * 0.86); ctx.lineTo(0, -H * 0.98); ctx.lineTo(27, -H * 0.86); ctx.lineTo(0, -H * 0.9); ctx.closePath(); ctx.fill();
        // Фонарь.
        ctx.save();
        ctx.globalCompositeOperation = "lighter";
        glowDot(ctx, 0, -H * 0.76, 26, "#ffcf8a", 0.45 + Math.sin(t * 2 + seed) * 0.12);
        ctx.restore();
        ctx.fillStyle = "#ffe3ad"; ctx.beginPath(); ctx.arc(0, -H * 0.74, 3, 0, TAU); ctx.fill();
        break;
      }
      case "antenna": {
        const H = h || 110;
        ctx.fillStyle = "rgba(0,0,0,0.22)";
        ctx.beginPath(); ctx.ellipse(4, 2, 12, 5, 0, 0, TAU); ctx.fill();
        ctx.strokeStyle = "#5d635f"; ctx.lineWidth = 3.2; ctx.lineCap = "round";
        ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(0, -H); ctx.stroke();
        ctx.strokeStyle = "rgba(180,190,180,0.3)"; ctx.lineWidth = 1;
        ctx.beginPath(); ctx.moveTo(-1, -6); ctx.lineTo(-1, -H + 4); ctx.stroke();
        // Тарелка.
        ctx.fillStyle = "#737b76";
        ctx.beginPath(); ctx.ellipse(8, -H * 0.62, 15, 8, -0.5, 0, TAU); ctx.fill();
        ctx.fillStyle = "#3c433f";
        ctx.beginPath(); ctx.ellipse(8, -H * 0.62, 9, 4.4, -0.5, 0, TAU); ctx.fill();
        ctx.strokeStyle = "#8b938d"; ctx.lineWidth = 2;
        ctx.beginPath(); ctx.moveTo(8, -H * 0.62); ctx.lineTo(0, -H * 0.55); ctx.stroke();
        // Верхние штыри.
        ctx.strokeStyle = "#707874"; ctx.lineWidth = 1.6;
        for (const [ox, oy] of [[-10, -H * 0.9], [10, -H * 0.86], [0, -H]]) {
          ctx.beginPath(); ctx.moveTo(0, -H * 0.82); ctx.lineTo(ox, oy); ctx.stroke();
        }
        const blink = Math.floor(t * 1.6 + seed) % 2 === 0;
        ctx.fillStyle = blink ? "#ff5a4a" : "#7a2a24";
        ctx.beginPath(); ctx.arc(0, -H, 2.6, 0, TAU); ctx.fill();
        if (blink) { ctx.save(); ctx.globalCompositeOperation = "lighter"; glowDot(ctx, 0, -H, 16, "#ff5a4a", 0.8); ctx.restore(); }
        break;
      }
      case "flag": {
        const H = h || 96;
        const fac = FACTION_FLAG[obj.style] || FACTION_FLAG.free;
        ctx.fillStyle = "rgba(0,0,0,0.22)";
        ctx.beginPath(); ctx.ellipse(3, 2, 10, 4, 0, 0, TAU); ctx.fill();
        ctx.strokeStyle = "#5a5f59"; ctx.lineWidth = 3; ctx.lineCap = "round";
        ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(0, -H); ctx.stroke();
        ctx.fillStyle = "#c9c3aa"; ctx.beginPath(); ctx.arc(0, -H, 2.6, 0, TAU); ctx.fill();
        const wv = Math.sin(t * 3 + seed) * 5;
        ctx.fillStyle = fac;
        ctx.beginPath();
        ctx.moveTo(2, -H + 4);
        ctx.quadraticCurveTo(20, -H + 2 + wv, 40, -H + 8 + wv * 0.6);
        ctx.quadraticCurveTo(36, -H + 20, 38, -H + 30 + wv);
        ctx.quadraticCurveTo(20, -H + 24 + wv * 0.5, 2, -H + 30);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = "rgba(20,20,18,0.35)";
        ctx.beginPath(); ctx.moveTo(2, -H + 16); ctx.lineTo(39, -H + 19 + wv * 0.5); ctx.lineTo(38, -H + 30 + wv); ctx.lineTo(2, -H + 30); ctx.closePath(); ctx.fill();
        break;
      }
      case "pipe": {
        const H = h || 22;
        ctx.save();
        ctx.fillStyle = "rgba(0,0,0,0.25)";
        ctx.beginPath(); ctx.ellipse(2, 3, 16, 6, 0, 0, TAU); ctx.fill();
        const grd = ctx.createLinearGradient(-10, 0, 10, 0);
        grd.addColorStop(0, "#593d2c"); grd.addColorStop(0.5, "#9b6d4d"); grd.addColorStop(1, "#4b3425");
        ctx.fillStyle = grd;
        rr(ctx, -9, -H, 18, H + 2, 4); ctx.fill();
        ctx.fillStyle = "#b07b55"; ctx.beginPath(); ctx.ellipse(0, -H, 9, 4, 0, 0, TAU); ctx.fill();
        ctx.strokeStyle = "#2c2119"; ctx.lineWidth = 1.6; ctx.beginPath(); ctx.ellipse(0, -H, 9, 4, 0, 0, TAU); ctx.stroke();
        for (let i = 1; i < 3; i++) {
          ctx.strokeStyle = "rgba(20,14,10,0.5)"; ctx.lineWidth = 2.4;
          ctx.beginPath(); ctx.moveTo(-9, -H * i / 3); ctx.quadraticCurveTo(0, -H * i / 3 + 3, 9, -H * i / 3); ctx.stroke();
        }
        ctx.restore();
        break;
      }
      case "tank": {
        const H = h || 76;
        ctx.fillStyle = "rgba(0,0,0,0.32)";
        ctx.beginPath(); ctx.ellipse(6, 5, 34, 13, 0, 0, TAU); ctx.fill();
        const grd = ctx.createLinearGradient(-26, 0, 26, 0);
        grd.addColorStop(0, "#5a3d2c"); grd.addColorStop(0.4, "#9c704e"); grd.addColorStop(0.65, "#b0825a"); grd.addColorStop(1, "#4b3224");
        ctx.fillStyle = grd;
        rr(ctx, -26, -H, 52, H, 10); ctx.fill();
        ctx.beginPath(); ctx.ellipse(0, -H, 26, 10, 0, 0, TAU); ctx.fillStyle = "#8f6a4c"; ctx.fill();
        ctx.strokeStyle = "#33251b"; ctx.lineWidth = 2; ctx.beginPath(); ctx.ellipse(0, -H, 26, 10, 0, 0, TAU); ctx.stroke();
        ctx.fillStyle = "rgba(20,14,10,0.35)";
        for (let i = 1; i < 4; i++) { ctx.beginPath(); ctx.ellipse(0, -H * i / 4, 26, 7, 0, 0, Math.PI); ctx.fill(); }
        // Лестница.
        ctx.strokeStyle = "#cabf9d"; ctx.lineWidth = 1.4;
        ctx.beginPath(); ctx.moveTo(-22, -H + 8); ctx.lineTo(-22, -6); ctx.moveTo(-27, -H + 30); ctx.lineTo(-17, -H + 30); ctx.moveTo(-27, -H + 48); ctx.lineTo(-17, -H + 48); ctx.stroke();
        // Ржавчина.
        ctx.fillStyle = "rgba(80,42,25,0.45)";
        ctx.beginPath(); ctx.ellipse(12, -H * 0.4, 9, 16, 0.2, 0, TAU); ctx.fill();
        break;
      }
      case "chimney": {
        const H = h || 200;
        ctx.fillStyle = "rgba(0,0,0,0.35)";
        ctx.beginPath(); ctx.ellipse(8, 5, 34, 13, 0, 0, TAU); ctx.fill();
        // Дым.
        ctx.save();
        ctx.globalAlpha = 0.16;
        for (let i = 0; i < 5; i++) {
          const ph = (t * 0.12 + i * 0.2) % 1;
          ctx.fillStyle = "#b8b2a0";
          ctx.beginPath(); ctx.ellipse(Math.sin(i * 2 + t * 0.3) * 20 + ph * 30, -H - 10 - ph * 90, 16 + ph * 32, 12 + ph * 22, 0.3, 0, TAU); ctx.fill();
        }
        ctx.restore();
        // Ствол.
        const grd = ctx.createLinearGradient(-26, 0, 26, 0);
        grd.addColorStop(0, "#4a3428"); grd.addColorStop(0.45, "#7c5841"); grd.addColorStop(0.7, "#946b4f"); grd.addColorStop(1, "#3f2c21");
        ctx.fillStyle = grd;
        ctx.beginPath();
        ctx.moveTo(-28, 0); ctx.lineTo(-17, -H); ctx.lineTo(17, -H); ctx.lineTo(28, 0); ctx.closePath();
        ctx.fill();
        // Кирпичные полосы.
        ctx.strokeStyle = "rgba(30,22,17,0.35)"; ctx.lineWidth = 1.4;
        for (let i = 1; i < 10; i++) {
          const yy = -H * i / 10;
          const w = lerp(28, 17, i / 10);
          ctx.beginPath(); ctx.moveTo(-w, yy); ctx.quadraticCurveTo(0, yy + 5, w, yy); ctx.stroke();
        }
        // Обод и маяк.
        ctx.fillStyle = "#3c3b35"; rr(ctx, -19, -H - 6, 38, 8, 3); ctx.fill();
        const blink = Math.floor(t * 1.2 + seed) % 2 === 0;
        ctx.fillStyle = blink ? "#ff5a4a" : "#7a2a24"; ctx.beginPath(); ctx.arc(0, -H - 10, 3, 0, TAU); ctx.fill();
        if (blink) { ctx.save(); ctx.globalCompositeOperation = "lighter"; glowDot(ctx, 0, -H - 10, 20, "#ff5a4a", 0.7); ctx.restore(); }
        break;
      }
      case "cooling": {
        const H = h || 170;
        ctx.fillStyle = "rgba(0,0,0,0.35)";
        ctx.beginPath(); ctx.ellipse(6, 5, 38, 14, 0, 0, TAU); ctx.fill();
        // Пар.
        ctx.save();
        ctx.globalAlpha = 0.18;
        for (let i = 0; i < 7; i++) {
          const ph = (t * 0.1 + i * 0.16) % 1;
          ctx.fillStyle = i % 2 ? "#c9c4b4" : "#a8a698";
          ctx.beginPath(); ctx.ellipse(Math.sin(i * 1.7 + t * 0.2) * 22 + ph * 24, -H - 8 - ph * 85, 20 + ph * 44, 15 + ph * 26, 0.2, 0, TAU); ctx.fill();
        }
        ctx.restore();
        // Гиперболоид.
        const grd = ctx.createLinearGradient(-40, 0, 40, 0);
        grd.addColorStop(0, "#4e504a"); grd.addColorStop(0.5, "#7e8278"); grd.addColorStop(1, "#393c37");
        ctx.fillStyle = grd;
        ctx.beginPath();
        ctx.moveTo(-40, 0);
        ctx.bezierCurveTo(-32, -H * 0.4, -18, -H * 0.72, -21, -H);
        ctx.lineTo(21, -H);
        ctx.bezierCurveTo(18, -H * 0.72, 32, -H * 0.4, 40, 0);
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = "rgba(15,16,15,0.4)"; ctx.lineWidth = 1.6;
        for (let i = 1; i < 6; i++) {
          const f = i / 6;
          const w = lerp(40, 21, f);
          const yy = -H * f;
          ctx.beginPath(); ctx.moveTo(-w, yy); ctx.quadraticCurveTo(0, yy + 8, w, yy); ctx.stroke();
        }
        ctx.strokeStyle = "rgba(220,220,200,0.12)"; ctx.lineWidth = 2;
        ctx.beginPath(); ctx.moveTo(-22, -H * 0.5); ctx.quadraticCurveTo(0, -H * 0.45, 22, -H * 0.5); ctx.stroke();
        break;
      }
      case "core": {
        const H = h || 60;
        ctx.save();
        ctx.globalCompositeOperation = "lighter";
        const pulse = 0.75 + Math.sin(t * 2.2) * 0.2;
        const grd = ctx.createRadialGradient(0, -H, 2, 0, -H, 64 + pulse * 18);
        grd.addColorStop(0, `rgba(220,255,255,${0.9 * pulse})`);
        grd.addColorStop(0.25, `rgba(127,231,255,${0.55 * pulse})`);
        grd.addColorStop(0.6, "rgba(80,160,190,0.18)");
        grd.addColorStop(1, "rgba(0,0,0,0)");
        ctx.fillStyle = grd;
        ctx.beginPath(); ctx.arc(0, -H, 70, 0, TAU); ctx.fill();
        // Кольца.
        for (let i = 0; i < 3; i++) {
          ctx.strokeStyle = `rgba(160,245,255,${0.4 - i * 0.09})`;
          ctx.lineWidth = 2.4 - i * 0.4;
          ctx.beginPath(); ctx.ellipse(0, -H, 30 + i * 12 + Math.sin(t * 2 + i) * 3, 12 + i * 5, t * 0.3 + i * 0.7, 0, TAU); ctx.stroke();
        }
        ctx.restore();
        ctx.fillStyle = "#dffcff";
        ctx.beginPath(); ctx.arc(0, -H, 11 + Math.sin(t * 3) * 1.6, 0, TAU); ctx.fill();
        break;
      }
      case "gate": {
        const H = h || 104;
        ctx.fillStyle = "rgba(0,0,0,0.3)";
        ctx.beginPath(); ctx.ellipse(4, 4, 20, 8, 0, 0, TAU); ctx.fill();
        ctx.strokeStyle = "#3d4543"; ctx.lineWidth = 7; ctx.lineCap = "round";
        ctx.beginPath(); ctx.moveTo(-10, 0); ctx.lineTo(-10, -H); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(10, 0); ctx.lineTo(10, -H); ctx.stroke();
        ctx.strokeStyle = "#59625e"; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(-12, -6); ctx.lineTo(-12, -H + 8); ctx.stroke();
        ctx.strokeStyle = "#2f3634"; ctx.lineWidth = 5;
        ctx.beginPath(); ctx.moveTo(-14, -H * 0.82); ctx.lineTo(14, -H * 0.82); ctx.stroke();
        // Прожектор.
        const blink = Math.floor(t * 1.5 + seed) % 2 === 0;
        ctx.fillStyle = blink ? "#ff6a50" : "#7a2f26";
        ctx.beginPath(); ctx.arc(10, -H + 4, 3.4, 0, TAU); ctx.fill();
        if (blink) { ctx.save(); ctx.globalCompositeOperation = "lighter"; glowDot(ctx, 10, -H + 4, 22, "#ff6a50", 0.75); ctx.restore(); }
        // Полосатая перекладина.
        ctx.fillStyle = "#d9b45a"; ctx.fillRect(-15, -H * 0.7, 30, 6);
        ctx.fillStyle = "#2a2c28"; for (let i = 0; i < 3; i++) ctx.fillRect(-13 + i * 10, -H * 0.7, 5, 6);
        break;
      }
      case "radiotower": {
        const H = h || 250;
        ctx.fillStyle = "rgba(0,0,0,0.34)";
        ctx.beginPath(); ctx.ellipse(8, 6, 40, 15, 0, 0, TAU); ctx.fill();
        // Решётчатая мачта.
        const base = 38;
        ctx.strokeStyle = "#5b6461"; ctx.lineWidth = 4; ctx.lineCap = "round";
        for (const s of [-1, 1]) {
          ctx.beginPath(); ctx.moveTo(s * base, 0); ctx.lineTo(s * 6, -H); ctx.stroke();
        }
        ctx.strokeStyle = "#78827e"; ctx.lineWidth = 2;
        for (let i = 0; i < 10; i++) {
          const f0 = i / 10, f1 = (i + 1) / 10;
          const y0 = -H * f0, y1 = -H * f1;
          const w0 = lerp(base, 6, f0), w1 = lerp(base, 6, f1);
          ctx.beginPath();
          ctx.moveTo(-w0, y0); ctx.lineTo(w1, y1);
          ctx.moveTo(w0, y0); ctx.lineTo(-w1, y1);
          ctx.moveTo(-w1, y1); ctx.lineTo(w1, y1);
          ctx.stroke();
        }
        // Площадки и тарелки.
        ctx.fillStyle = "#3c4443";
        ctx.fillRect(-20, -H * 0.55, 40, 5);
        ctx.fillStyle = "#6d7774";
        ctx.beginPath(); ctx.ellipse(-26, -H * 0.56, 13, 18, 0.2, 0, TAU); ctx.fill();
        ctx.fillStyle = "#39403f";
        ctx.beginPath(); ctx.ellipse(-26, -H * 0.56, 7, 11, 0.2, 0, TAU); ctx.fill();
        ctx.beginPath(); ctx.ellipse(28, -H * 0.72, 9, 13, -0.2, 0, TAU); ctx.fill();
        // Маяк.
        const blink = Math.floor(t * 1.4) % 2 === 0;
        ctx.fillStyle = blink ? "#ff5a4a" : "#7a2a24";
        ctx.beginPath(); ctx.arc(0, -H - 4, 4, 0, TAU); ctx.fill();
        if (blink) { ctx.save(); ctx.globalCompositeOperation = "lighter"; glowDot(ctx, 0, -H - 4, 38, "#ff5a4a", 0.85); ctx.restore(); }
        // Провода.
        ctx.strokeStyle = "rgba(25,28,27,0.6)"; ctx.lineWidth = 1.4;
        ctx.beginPath(); ctx.moveTo(-30, -H * 0.55); ctx.quadraticCurveTo(-70, -H * 0.3, -100, -H * 0.1); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(30, -H * 0.72); ctx.quadraticCurveTo(70, -H * 0.5, 96, -H * 0.3); ctx.stroke();
        break;
      }
      case "drone": {
        ctx.fillStyle = "rgba(0,0,0,0.28)";
        ctx.beginPath(); ctx.ellipse(4, 4, 26, 10, 0, 0, TAU); ctx.fill();
        // Корпус дрона.
        ctx.fillStyle = "#4d5450";
        ctx.beginPath();
        ctx.moveTo(-22, -6); ctx.lineTo(-8, -18); ctx.lineTo(12, -16); ctx.lineTo(24, -6); ctx.lineTo(10, 2); ctx.lineTo(-10, 3); ctx.closePath();
        ctx.fill();
        ctx.fillStyle = "#6d7772";
        ctx.beginPath(); ctx.moveTo(-14, -12); ctx.lineTo(6, -15); ctx.lineTo(16, -8); ctx.lineTo(-2, -5); ctx.closePath(); ctx.fill();
        // Лопасти.
        ctx.strokeStyle = "#2a2e2c"; ctx.lineWidth = 2.4;
        for (const [x, y] of [[-22, -12], [18, -14], [-8, 0], [22, 0]]) {
          ctx.beginPath(); ctx.moveTo(x - 13, y - 4); ctx.lineTo(x + 13, y + 4); ctx.stroke();
          ctx.fillStyle = "#7e8882"; ctx.beginPath(); ctx.arc(x, y, 2.4, 0, TAU); ctx.fill();
        }
        // Камера и огонёк.
        ctx.fillStyle = "#1d2220"; ctx.beginPath(); ctx.arc(-2, -4, 4.2, 0, TAU); ctx.fill();
        ctx.fillStyle = "#c05a45"; ctx.beginPath(); ctx.arc(-2, -4, 1.8, 0, TAU); ctx.fill();
        ctx.save(); ctx.globalCompositeOperation = "lighter"; glowDot(ctx, -2, -4, 12, "#ff7a5a", 0.4 + Math.sin(t * 4) * 0.2); ctx.restore();
        break;
      }
      case "trough": {
        ctx.fillStyle = "rgba(0,0,0,0.25)";
        ctx.beginPath(); ctx.ellipse(4, 4, 30, 10, 0, 0, TAU); ctx.fill();
        ctx.fillStyle = "#4c3a27"; rr(ctx, -30, -14, 60, 16, 4); ctx.fill();
        ctx.fillStyle = "#6b5237"; rr(ctx, -28, -14, 56, 6, 3); ctx.fill();
        ctx.fillStyle = "#2b3b36"; rr(ctx, -26, -12, 52, 7, 2); ctx.fill();
        ctx.strokeStyle = "rgba(180,160,120,0.35)"; ctx.lineWidth = 1;
        ctx.beginPath(); ctx.moveTo(-20, -8); ctx.lineTo(-4, -8); ctx.moveTo(8, -9); ctx.lineTo(22, -9); ctx.stroke();
        break;
      }
      case "haybale": {
        ctx.fillStyle = "rgba(0,0,0,0.25)";
        ctx.beginPath(); ctx.ellipse(4, 4, 22, 8, 0, 0, TAU); ctx.fill();
        const g = ctx.createLinearGradient(0, -24, 0, 2);
        g.addColorStop(0, "#b8a05c"); g.addColorStop(1, "#7c6a3c");
        ctx.fillStyle = g; rr(ctx, -22, -22, 44, 24, 6); ctx.fill();
        ctx.strokeStyle = "rgba(80,64,30,0.4)"; ctx.lineWidth = 1.2;
        for (let i = 0; i < 6; i++) { ctx.beginPath(); ctx.moveTo(-20 + i * 7, -20); ctx.lineTo(-22 + i * 7, 0); ctx.stroke(); }
        ctx.fillStyle = "#c9b26c"; ctx.beginPath(); ctx.ellipse(0, -22, 22, 7, 0, 0, TAU); ctx.fill();
        ctx.strokeStyle = "rgba(70,58,30,0.4)"; ctx.lineWidth = 2;
        for (let i = 0; i < 3; i++) { ctx.beginPath(); ctx.ellipse(-8 + i * 9, 0, 5, 2.4, 0, 0, Math.PI); ctx.stroke(); }
        break;
      }
      case "woodpile": {
        ctx.fillStyle = "rgba(0,0,0,0.25)";
        ctx.beginPath(); ctx.ellipse(4, 3, 26, 8, 0, 0, TAU); ctx.fill();
        for (let row = 0; row < 3; row++) {
          for (let i = 0; i < 4 - row; i++) {
            const x = -22 + i * 11 + row * 5;
            const y = -6 - row * 8;
            ctx.fillStyle = row % 2 ? "#6b5034" : "#5a422b";
            ctx.beginPath(); ctx.ellipse(x, y, 6, 6, 0, 0, TAU); ctx.fill();
            ctx.fillStyle = "#a98a5c"; ctx.beginPath(); ctx.ellipse(x - 1, y - 1, 3.4, 3.4, 0, 0, TAU); ctx.fill();
            ctx.strokeStyle = "rgba(90,70,40,0.7)"; ctx.lineWidth = 1;
            ctx.beginPath(); ctx.arc(x - 1, y - 1, 2, 0.2, 3.4); ctx.stroke();
          }
        }
        break;
      }
      case "log": {
        ctx.fillStyle = "rgba(0,0,0,0.25)";
        ctx.beginPath(); ctx.ellipse(4, 3, 26, 7, 0, 0, TAU); ctx.fill();
        const g = ctx.createLinearGradient(0, -14, 0, 4);
        g.addColorStop(0, "#73583a"); g.addColorStop(1, "#3f3020");
        ctx.fillStyle = g; rr(ctx, -24, -14, 48, 15, 6); ctx.fill();
        ctx.fillStyle = "#a98a5c"; ctx.beginPath(); ctx.ellipse(22, -6.5, 6, 7.2, 0, 0, TAU); ctx.fill();
        ctx.strokeStyle = "rgba(90,70,40,0.7)"; ctx.lineWidth = 1; ctx.beginPath(); ctx.arc(22, -6.5, 3.4, 0, 5); ctx.stroke();
        ctx.strokeStyle = "rgba(30,22,14,0.4)"; ctx.lineWidth = 1.4;
        ctx.beginPath(); ctx.moveTo(-18, -11); ctx.lineTo(-6, -11); ctx.moveTo(-14, -7); ctx.lineTo(2, -7); ctx.stroke();
        break;
      }
      case "backpack": {
        ctx.fillStyle = "rgba(0,0,0,0.26)";
        ctx.beginPath(); ctx.ellipse(3, 3, 15, 6, 0, 0, TAU); ctx.fill();
        ctx.fillStyle = "#5a4a34"; rr(ctx, -11, -18, 22, 19, 6); ctx.fill();
        ctx.fillStyle = "#6f5b40"; rr(ctx, -11, -18, 22, 8, 5); ctx.fill();
        ctx.fillStyle = "#3c3225"; rr(ctx, -8, -8, 16, 7, 3); ctx.fill();
        ctx.fillStyle = "#c9a35c"; ctx.fillRect(-2, -9, 4, 4);
        ctx.strokeStyle = "#3a3022"; ctx.lineWidth = 2;
        ctx.beginPath(); ctx.moveTo(-9, -15); ctx.quadraticCurveTo(0, -23, 9, -15); ctx.stroke();
        break;
      }
      case "stashbag":
      case "body": {
        if (kind === "body") {
          ctx.fillStyle = "rgba(0,0,0,0.26)";
          ctx.beginPath(); ctx.ellipse(4, 4, 24, 9, 0, 0, TAU); ctx.fill();
          ctx.save(); ctx.rotate(0.25);
          ctx.fillStyle = "#45443c"; ctx.beginPath(); ctx.ellipse(0, -7, 21, 8.5, 0, 0, TAU); ctx.fill();
          ctx.fillStyle = "#5a5447"; ctx.beginPath(); ctx.ellipse(-17, -9, 8, 7, 0.2, 0, TAU); ctx.fill();
          ctx.fillStyle = "#2e2c27"; ctx.beginPath(); ctx.ellipse(17, -2, 5, 3.4, 0.3, 0, TAU); ctx.ellipse(-18, -1, 4.4, 3, 0.5, 0, TAU); ctx.fill();
          ctx.fillStyle = "rgba(100,28,24,0.4)"; ctx.beginPath(); ctx.ellipse(2, 2, 17, 5.5, 0, 0, TAU); ctx.fill();
          ctx.restore();
        } else {
          ctx.fillStyle = "rgba(0,0,0,0.25)";
          ctx.beginPath(); ctx.ellipse(3, 3, 12, 5, 0, 0, TAU); ctx.fill();
          ctx.fillStyle = "#5d5442"; rr(ctx, -10, -14, 20, 14, 5); ctx.fill();
          ctx.fillStyle = "#7a6d54"; rr(ctx, -7, -19, 13, 7, 3); ctx.fill();
          ctx.strokeStyle = "#3a3328"; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(-8, -12); ctx.quadraticCurveTo(0, -16, 8, -12); ctx.stroke();
        }
        break;
      }
      case "console": {
        const H = h || 28;
        ctx.fillStyle = "rgba(0,0,0,0.3)";
        ctx.beginPath(); ctx.ellipse(4, 4, 20, 8, 0, 0, TAU); ctx.fill();
        // Тумба.
        ctx.fillStyle = "#353d3c"; rr(ctx, -16, -H, 32, H, 4); ctx.fill();
        ctx.fillStyle = "#4c5856"; rr(ctx, -16, -H, 32, 6, 3); ctx.fill();
        // Экран.
        ctx.save();
        ctx.translate(0, -H - 4);
        ctx.fillStyle = "#1a2222"; rr(ctx, -18, -26, 36, 26, 4); ctx.fill();
        ctx.strokeStyle = "#6b7a76"; ctx.lineWidth = 1.6; rr(ctx, -18, -26, 36, 26, 4); ctx.stroke();
        const fl = 0.65 + Math.sin(t * 6 + seed) * 0.18;
        ctx.fillStyle = `rgba(127,231,255,${0.2 + fl * 0.2})`;
        ctx.fillRect(-14, -22, 28, 18);
        ctx.fillStyle = `rgba(190,250,255,${0.65 + fl * 0.25})`;
        for (let i = 0; i < 5; i++) {
          const w = 6 + ((seed + i * 7 + Math.floor(t * 2)) % 17);
          ctx.fillRect(-13, -20 + i * 3.6, w, 1.4);
        }
        ctx.save(); ctx.globalCompositeOperation = "lighter";
        glowDot(ctx, 0, -14, 30, "#7fe7ff", 0.55 * fl);
        ctx.restore();
        // Антенна.
        ctx.strokeStyle = "#7a8580"; ctx.lineWidth = 2;
        ctx.beginPath(); ctx.moveTo(13, -24); ctx.lineTo(18, -44); ctx.stroke();
        ctx.fillStyle = "#ffb45e"; ctx.beginPath(); ctx.arc(18, -46, 2.2, 0, TAU); ctx.fill();
        ctx.restore();
        break;
      }
      case "crystal": {
        const glow = obj.glow || "#8df3ff";
        const H = h || 38;
        ctx.save();
        ctx.globalCompositeOperation = "lighter";
        const pulse = 0.65 + Math.sin(t * 2 + seed) * 0.2;
        const grd = ctx.createRadialGradient(0, -H * 0.5, 2, 0, -H * 0.5, 40 + pulse * 16);
        grd.addColorStop(0, hexToRgba(glow, 0.55 * pulse));
        grd.addColorStop(0.5, hexToRgba(glow, 0.2 * pulse));
        grd.addColorStop(1, hexToRgba(glow, 0));
        ctx.fillStyle = grd;
        ctx.beginPath(); ctx.arc(0, -H * 0.5, 56, 0, TAU); ctx.fill();
        ctx.restore();
        ctx.fillStyle = glow;
        ctx.strokeStyle = "rgba(255,255,255,0.7)"; ctx.lineWidth = 1;
        for (const [x, hh, lean] of [[-10, H * 0.7, -0.2], [2, H, 0.1], [11, H * 0.55, 0.28]]) {
          ctx.beginPath();
          ctx.moveTo(x - 5, 0); ctx.lineTo(x + lean * hh - 3, -hh * 0.5); ctx.lineTo(x + lean * hh, -hh); ctx.lineTo(x + lean * hh + 5, -hh * 0.45); ctx.lineTo(x + 5, 0);
          ctx.closePath(); ctx.fill(); ctx.stroke();
        }
        ctx.fillStyle = "rgba(255,255,255,0.55)";
        ctx.beginPath(); ctx.moveTo(-8, -8); ctx.lineTo(-5, -22); ctx.lineTo(-1, -8); ctx.closePath(); ctx.fill();
        break;
      }
      case "smoke": {
        ctx.save();
        ctx.globalAlpha = 0.22;
        for (let i = 0; i < 3; i++) {
          const ph = (t * 0.25 + i * 0.3) % 1;
          ctx.fillStyle = "#8e8c84";
          ctx.beginPath(); ctx.ellipse(Math.sin(i * 2 + t * 0.4) * 8, -12 - ph * 46, 10 + ph * 18, 8 + ph * 13, 0.2, 0, TAU); ctx.fill();
        }
        ctx.restore();
        break;
      }
      case "well": {
        ctx.fillStyle = "rgba(0,0,0,0.28)";
        ctx.beginPath(); ctx.ellipse(4, 4, 22, 9, 0, 0, TAU); ctx.fill();
        ctx.fillStyle = "#5c5c52";
        ctx.beginPath(); ctx.ellipse(0, -4, 18, 10, 0, 0, TAU); ctx.fill();
        ctx.fillStyle = "#191d1c"; ctx.beginPath(); ctx.ellipse(0, -5, 13, 7, 0, 0, TAU); ctx.fill();
        ctx.strokeStyle = "#4a3c2b"; ctx.lineWidth = 4;
        ctx.beginPath(); ctx.moveTo(-16, -4); ctx.lineTo(-16, -36); ctx.moveTo(16, -4); ctx.lineTo(16, -36); ctx.stroke();
        ctx.strokeStyle = "#3a2f22"; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(-18, -38); ctx.lineTo(18, -38); ctx.stroke();
        ctx.fillStyle = "#5b4a33"; ctx.beginPath(); ctx.moveTo(-22, -38); ctx.lineTo(0, -52); ctx.lineTo(22, -38); ctx.closePath(); ctx.fill();
        ctx.strokeStyle = "#c9bfa4"; ctx.lineWidth = 1.6; ctx.beginPath(); ctx.moveTo(0, -38); ctx.lineTo(0, -22); ctx.stroke();
        ctx.fillStyle = "#7a6a4c"; ctx.beginPath(); ctx.arc(0, -20, 4.5, 0, TAU); ctx.fill();
        break;
      }
      case "barrier": {
        const w = obj.w || 1.3;
        ctx.fillStyle = "rgba(0,0,0,0.28)";
        ctx.beginPath(); ctx.ellipse(4, 5, w * 26, 9, 0, 0, TAU); ctx.fill();
        ctx.fillStyle = "#7d7e72";
        ctx.beginPath();
        ctx.moveTo(-w * 28, 2); ctx.lineTo(-w * 24, -18); ctx.lineTo(w * 24, -18); ctx.lineTo(w * 28, 2); ctx.closePath(); ctx.fill();
        ctx.fillStyle = "#92948a";
        ctx.beginPath(); ctx.moveTo(-w * 24, -18); ctx.lineTo(-w * 20, -22); ctx.lineTo(w * 20, -22); ctx.lineTo(w * 24, -18); ctx.closePath(); ctx.fill();
        ctx.fillStyle = "#c9a35c"; for (let i = 0; i < 4; i++) ctx.fillRect(-w * 22 + i * w * 12, -14, w * 6, 7);
        ctx.fillStyle = "#2c2d29"; for (let i = 0; i < 3; i++) ctx.fillRect(-w * 24 + i * w * 15, -16, w * 6, 9);
        break;
      }
      default: {
        // Универсальный ящик.
        this.boxBody(ctx, obj.w || 0.8, obj.h || 0.8, h || 18, obj.style || "metal");
        break;
      }
    }
  }

  /* ---------- техника ---------- */

  drawVehicle(ctx, obj, t) {
    const style = obj.style || "rust";
    const dark = style === "olive" ? "#3d4738" : style === "blue" ? "#35434c" : "#4a3a30";
    const mid = style === "olive" ? "#5a664e" : style === "blue" ? "#4c5c66" : "#74503a";
    const light = style === "olive" ? "#778467" : style === "blue" ? "#687b86" : "#9a6a4a";
    const kind = obj.kind;
    const tw = obj.w || 1.7;
    const th = (obj.h || 3.2) * (kind === "truck" || kind === "bus" ? 1.25 : 1);
    const H = kind === "bus" ? 40 : kind === "truck" ? 34 : 24;
    const P = (x, y) => [(x - y) * ISO_X, (x + y) * ISO_Y];
    // Основание: изометрический параллелепипед по пятну объекта (якорь — северо-западный угол).
    const A = P(0, 0), B = P(tw, 0), C = P(tw, th), D = P(0, th);
    const leftFace = { a: [D[0], D[1]], b: [C[0], C[1]] };
    const rightFace = { a: [C[0], C[1]], b: [B[0], B[1]] };
    ctx.save();
    ctx.fillStyle = "rgba(0,0,0,0.38)";
    ctx.beginPath();
    ctx.moveTo(D[0] - 8, D[1] + 2);
    ctx.lineTo(C[0] - 4, C[1] + 9);
    ctx.lineTo(B[0] + 10, B[1] + 4);
    ctx.lineTo(A[0] + 4, A[1] - 2);
    ctx.closePath();
    ctx.fill();
    const lift = H;
    // Левая грань.
    let g = ctx.createLinearGradient(D[0], D[1] - lift, C[0], C[1]);
    g.addColorStop(0, dark); g.addColorStop(0.6, mid); g.addColorStop(1, "#1a1714");
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.moveTo(D[0], D[1]); ctx.lineTo(C[0], C[1]); ctx.lineTo(C[0], C[1] - lift); ctx.lineTo(D[0], D[1] - lift); ctx.closePath(); ctx.fill();
    // Правая грань.
    g = ctx.createLinearGradient(C[0], C[1] - lift, B[0], B[1]);
    g.addColorStop(0, light); g.addColorStop(0.6, mid); g.addColorStop(1, dark);
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.moveTo(C[0], C[1]); ctx.lineTo(B[0], B[1]); ctx.lineTo(B[0], B[1] - lift); ctx.lineTo(C[0], C[1] - lift); ctx.closePath(); ctx.fill();
    // Крыша.
    ctx.fillStyle = light;
    ctx.beginPath(); ctx.moveTo(A[0], A[1] - lift); ctx.lineTo(B[0], B[1] - lift); ctx.lineTo(C[0], C[1] - lift); ctx.lineTo(D[0], D[1] - lift); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = "rgba(230,225,200,0.18)"; ctx.lineWidth = 1.2; ctx.stroke();
    // Стёкла/детали.
    ctx.fillStyle = "#16201f";
    if (kind === "bus") {
      for (let i = 0; i < 4; i++) {
        const u = 0.1 + i * 0.21;
        const a = this.facePoint(leftFace, u, 0.62, lift);
        const b = this.facePoint(leftFace, u + 0.13, 0.62, lift);
        ctx.fillStyle = "#1d2c2d";
        ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.lineTo(b[0], b[1] + 11); ctx.lineTo(a[0], a[1] + 11); ctx.closePath(); ctx.fill();
        ctx.fillStyle = "rgba(150,190,190,0.22)"; ctx.fillRect(a[0] + 2, a[1] + 2, 6, 2.4);
      }
    } else if (kind === "truck") {
      // Тентованный кузов: полосы.
      for (let i = 0; i < 5; i++) {
        const u0 = 0.08 + i * 0.16;
        const a = this.facePoint(leftFace, u0, 0.2, lift);
        const b = this.facePoint(leftFace, u0 + 0.12, 0.2, lift);
        ctx.strokeStyle = "rgba(28,22,16,0.55)";
        ctx.lineWidth = 1.6;
        ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.stroke();
      }
      const cab = this.facePoint(rightFace, 0.26, 0.62, lift);
      ctx.fillStyle = "#1a2423";
      ctx.beginPath();
      ctx.moveTo(cab[0] - 8, cab[1] + 2); ctx.lineTo(cab[0] + 7, cab[1] - 4); ctx.lineTo(cab[0] + 7, cab[1] + 10); ctx.lineTo(cab[0] - 8, cab[1] + 15); ctx.closePath(); ctx.fill();
    } else if (kind === "tractor") {
      ctx.fillStyle = "#1a2423";
      const cab = this.facePoint(rightFace, 0.4, 0.62, lift);
      ctx.beginPath(); ctx.moveTo(cab[0] - 8, cab[1]); ctx.lineTo(cab[0] + 8, cab[1] - 5); ctx.lineTo(cab[0] + 8, cab[1] + 9); ctx.lineTo(cab[0] - 8, cab[1] + 14); ctx.closePath(); ctx.fill();
    } else {
      // Легковая: крыша и стёкла.
      const roof = (u0, u1, v0, v1) => {
        const p1 = this.facePoint(leftFace, u0, v0, lift);
        const p2 = this.facePoint(leftFace, u1, v0, lift);
        const p3 = this.facePoint(leftFace, u1, v1, lift);
        const p4 = this.facePoint(leftFace, u0, v1, lift);
        return [p1, p2, p3, p4];
      };
      const r = roof(0.26, 0.62, 0.52, 0.92);
      ctx.fillStyle = "#1a2423";
      ctx.beginPath(); ctx.moveTo(r[0][0], r[0][1]); ctx.lineTo(r[1][0], r[1][1]); ctx.lineTo(r[2][0], r[2][1]); ctx.lineTo(r[3][0], r[3][1]); ctx.closePath(); ctx.fill();
      ctx.fillStyle = "rgba(150,190,190,0.22)";
      const r2 = roof(0.3, 0.58, 0.58, 0.86);
      ctx.beginPath(); ctx.moveTo(r2[0][0], r2[0][1]); ctx.lineTo(r2[1][0], r2[1][1]); ctx.lineTo(r2[2][0], r2[2][1]); ctx.lineTo(r2[3][0], r2[3][1]); ctx.closePath(); ctx.fill();
    }
    // Колёса.
    ctx.fillStyle = "#161513";
    const wheelPts = [
      this.facePoint(leftFace, 0.16, 0.02, 0),
      this.facePoint(leftFace, 0.8, 0.02, 0),
      this.facePoint(rightFace, 0.16, 0.02, 0),
      this.facePoint(rightFace, 0.8, 0.02, 0),
    ];
    for (const [wx, wy] of wheelPts) {
      ctx.save(); ctx.translate(wx, wy + 5);
      ctx.fillStyle = "#141311"; ctx.beginPath(); ctx.ellipse(0, 0, 7, 8, 0, 0, TAU); ctx.fill();
      ctx.fillStyle = "#4a4a40"; ctx.beginPath(); ctx.ellipse(0, 0, 3.2, 3.8, 0, 0, TAU); ctx.fill();
      ctx.restore();
    }
    // Ржавчина/блик.
    ctx.fillStyle = "rgba(120,66,36,0.3)";
    ctx.beginPath(); ctx.ellipse((A[0] + C[0]) / 2 - 8, (A[1] + C[1]) / 2 - 8, 12, 7, 0.2, 0, TAU); ctx.fill();
    ctx.restore();
  }

  drawHeliWreck(ctx, obj, t) {
    ctx.save();
    ctx.fillStyle = "rgba(0,0,0,0.38)";
    ctx.beginPath(); ctx.ellipse(8, 12, 62, 20, 0.1, 0, TAU); ctx.fill();
    // Хвост.
    ctx.strokeStyle = "#3f493b"; ctx.lineWidth = 8; ctx.lineCap = "round";
    ctx.beginPath(); ctx.moveTo(-18, -18); ctx.lineTo(-62, 4); ctx.stroke();
    ctx.fillStyle = "#4d5946";
    ctx.beginPath(); ctx.moveTo(-62, 2); ctx.lineTo(-80, -6); ctx.lineTo(-74, 10); ctx.closePath(); ctx.fill();
    // Корпус.
    const g = ctx.createLinearGradient(-20, -52, 30, -8);
    g.addColorStop(0, "#66735a"); g.addColorStop(0.5, "#4b5744"); g.addColorStop(1, "#2f382c");
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(-36, -12);
    ctx.quadraticCurveTo(-32, -42, 4, -44);
    ctx.quadraticCurveTo(34, -44, 42, -22);
    ctx.quadraticCurveTo(46, -8, 28, -2);
    ctx.lineTo(-16, 2);
    ctx.quadraticCurveTo(-34, -2, -36, -12);
    ctx.closePath();
    ctx.fill();
    // Кабина.
    ctx.fillStyle = "#131c1b";
    ctx.beginPath();
    ctx.moveTo(8, -40); ctx.quadraticCurveTo(28, -40, 38, -24); ctx.lineTo(14, -20); ctx.closePath(); ctx.fill();
    ctx.fillStyle = "rgba(150,195,195,0.2)";
    ctx.beginPath(); ctx.moveTo(13, -37); ctx.quadraticCurveTo(26, -36, 33, -26); ctx.lineTo(18, -24); ctx.closePath(); ctx.fill();
    // Пробоина/дым.
    ctx.fillStyle = "#1c1815";
    ctx.beginPath(); ctx.ellipse(-10, -28, 10, 7, 0.4, 0, TAU); ctx.fill();
    ctx.strokeStyle = "#2c2d26"; ctx.lineWidth = 2.4;
    ctx.beginPath(); ctx.moveTo(-4, -32); ctx.lineTo(8, -24); ctx.moveTo(4, -34); ctx.lineTo(14, -27); ctx.stroke();
    // Лопасти.
    ctx.strokeStyle = "#30352f"; ctx.lineWidth = 4;
    ctx.beginPath(); ctx.moveTo(6, -46); ctx.lineTo(-36, -72); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(6, -46); ctx.lineTo(42, -66); ctx.stroke();
    ctx.fillStyle = "#242a24"; ctx.beginPath(); ctx.arc(6, -46, 5, 0, TAU); ctx.fill();
    // Полозья.
    ctx.strokeStyle = "#2a2f27"; ctx.lineWidth = 3.4;
    ctx.beginPath(); ctx.moveTo(-22, 2); ctx.lineTo(30, 2); ctx.moveTo(-14, 8); ctx.lineTo(22, 8); ctx.stroke();
    // Огонь.
    ctx.save(); ctx.globalCompositeOperation = "lighter";
    const fl = 0.6 + Math.sin(t * 8 + 2) * 0.25;
    glowDot(ctx, -8, -28, 24 + fl * 10, "#ff9b55", 0.5 + fl * 0.3);
    for (let i = 0; i < 3; i++) {
      const ph = (t * 1.2 + i * 0.3) % 1;
      ctx.fillStyle = `rgba(255,160,80,${(1 - ph) * 0.5})`;
      ctx.beginPath(); ctx.ellipse(Math.sin(i * 2 + t * 2) * 7, -38 - ph * 42, 5 + ph * 12, 4 + ph * 9, 0.2, 0, TAU); ctx.fill();
    }
    ctx.restore();
    // Трава/обломки.
    ctx.strokeStyle = "#4d5a38"; ctx.lineWidth = 2;
    for (let i = 0; i < 5; i++) {
      ctx.beginPath(); ctx.moveTo(-40 + i * 18, 8); ctx.lineTo(-44 + i * 18 + (i % 2) * 4, -8); ctx.stroke();
    }
    ctx.restore();
  }

  /* ============================================================
     Снаряды, частицы, болты
     ============================================================ */

  drawProjectiles(ctx) {
    const g = this.game;
    for (const b of g.projectiles || []) {
      const a = this.worldToScreen(b.px != null ? b.px : b.x, b.py != null ? b.py : b.y);
      const c = this.worldToScreen(b.x, b.y);
      if (c.x < -60 || c.x > this.W + 60 || c.y < -60 || c.y > this.H + 60) continue;
      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      if (b.kind === "psi") {
        const grd = ctx.createRadialGradient(c.x, c.y - 16, 1, c.x, c.y - 16, 22);
        grd.addColorStop(0, "rgba(245,225,255,0.95)");
        grd.addColorStop(0.35, "rgba(190,130,255,0.7)");
        grd.addColorStop(1, "rgba(140,80,255,0)");
        ctx.fillStyle = grd;
        ctx.beginPath(); ctx.arc(c.x, c.y - 16, 22, 0, TAU); ctx.fill();
        ctx.fillStyle = "#f0e0ff";
        ctx.beginPath(); ctx.arc(c.x, c.y - 16, 4, 0, TAU); ctx.fill();
      } else {
        const grd = ctx.createLinearGradient(a.x, a.y - 14, c.x, c.y - 14);
        grd.addColorStop(0, "rgba(255,200,120,0)");
        grd.addColorStop(0.6, b.team === "player" ? "rgba(255,220,150,0.85)" : "rgba(255,140,90,0.85)");
        grd.addColorStop(1, "#fff6dc");
        ctx.strokeStyle = grd;
        ctx.lineWidth = b.size || 2.2;
        ctx.lineCap = "round";
        ctx.beginPath(); ctx.moveTo(a.x, a.y - 14); ctx.lineTo(c.x, c.y - 14); ctx.stroke();
        ctx.fillStyle = "#fff4d6";
        ctx.beginPath(); ctx.arc(c.x, c.y - 14, (b.size || 2.2) * 0.9, 0, TAU); ctx.fill();
      }
      ctx.restore();
    }
    // Болты.
    for (const b of g.bolts || []) {
      const c = this.worldToScreen(b.x, b.y);
      ctx.save();
      ctx.translate(c.x, c.y - 10);
      ctx.rotate(b.rot || 0);
      ctx.fillStyle = "#c9c3ae";
      ctx.fillRect(-5, -1.2, 10, 2.4);
      ctx.fillStyle = "#6d6658";
      ctx.beginPath(); ctx.arc(-5, 0, 2.2, 0, TAU); ctx.fill();
      ctx.restore();
      ctx.save();
      ctx.strokeStyle = "rgba(230,220,190,0.28)";
      ctx.lineWidth = 1;
      ctx.beginPath(); ctx.arc(c.x, c.y, 7, 0, TAU); ctx.stroke();
      ctx.restore();
    }
  }

  drawParticles(ctx) {
    const g = this.game;
    for (const p of g.particles || []) {
      const c = this.worldToScreen(p.x, p.y);
      if (c.x < -80 || c.x > this.W + 80 || c.y < -120 || c.y > this.H + 80) continue;
      const k = clamp01(p.life / Math.max(0.001, p.maxLife));
      const y = c.y - (p.z || 0) * this.zoom;
      const size = (p.size || 2) * this.zoom * (p.kind === "smoke" ? (1.6 - k * 0.6) : 1);
      ctx.save();
      ctx.globalAlpha = (p.alpha != null ? p.alpha : 1) * (p.kind === "smoke" ? k * 0.9 : Math.min(1, k * 1.6));
      if (p.add || p.kind === "flash" || p.kind === "spark") ctx.globalCompositeOperation = "lighter";
      if (p.kind === "flash") {
        const grd = ctx.createRadialGradient(c.x, y, 0, c.x, y, size * 2.4);
        grd.addColorStop(0, "rgba(255,245,210,0.95)");
        grd.addColorStop(0.4, hexToRgba(p.color, 0.7));
        grd.addColorStop(1, hexToRgba(p.color, 0));
        ctx.fillStyle = grd;
        ctx.beginPath(); ctx.arc(c.x, y, size * 2.4, 0, TAU); ctx.fill();
      } else if (p.kind === "smoke") {
        const grd = ctx.createRadialGradient(c.x, y, 0, c.x, y, size * 2);
        grd.addColorStop(0, hexToRgba(p.color, 0.5));
        grd.addColorStop(1, hexToRgba(p.color, 0));
        ctx.fillStyle = grd;
        ctx.beginPath(); ctx.arc(c.x, y, size * 2, 0, TAU); ctx.fill();
      } else if (p.kind === "slash") {
        ctx.strokeStyle = hexToRgba(p.color, 0.8 * k);
        ctx.lineWidth = size * 0.5;
        ctx.lineCap = "round";
        ctx.beginPath();
        ctx.arc(c.x, y, size * 2.2, -1.1, 0.9);
        ctx.stroke();
      } else if (p.kind === "coin") {
        ctx.fillStyle = p.color;
        ctx.beginPath(); ctx.arc(c.x, y, size * 0.6, 0, TAU); ctx.fill();
        ctx.strokeStyle = "rgba(255,240,200,0.5)"; ctx.lineWidth = 1;
        ctx.beginPath(); ctx.arc(c.x, y, size * 0.6, 0, TAU); ctx.stroke();
      } else if (p.kind === "casing") {
        ctx.fillStyle = p.color;
        ctx.fillRect(c.x - 1.5, y - 1, 3, 2);
      } else if (p.kind === "blood") {
        ctx.fillStyle = p.color;
        ctx.beginPath(); ctx.arc(c.x, y, Math.max(0.7, size * 0.65), 0, TAU); ctx.fill();
      } else if (p.kind === "spark") {
        ctx.strokeStyle = p.color;
        ctx.lineWidth = Math.max(1, size * 0.5);
        ctx.beginPath(); ctx.moveTo(c.x, y); ctx.lineTo(c.x - p.vx * 3, y + p.vz * 0.8 - 2); ctx.stroke();
      } else {
        ctx.fillStyle = p.color;
        ctx.beginPath(); ctx.arc(c.x, y, Math.max(0.6, size * 0.5), 0, TAU); ctx.fill();
      }
      ctx.restore();
    }
  }

  /* ============================================================
     Свет и тьма
     ============================================================ */

  drawLighting(ctx, t) {
    const g = this.game;
    const st = g.state;
    const clock = st.time.clock;
    const weather = WEATHER[st.time.weather] || WEATHER.clear;
    const ambient = weather.ambient || { light: 1, fog: 0.1, rain: 0, thunder: false };
    const em = st.world.emission || { phase: "calm" };
    let dark = darknessAt(clock);
    dark = clamp01(dark * (0.55 + 0.45 * (ambient.light || 1)) + (1 - (ambient.light || 1)) * 0.2);
    if (em.phase === "active") dark = Math.max(dark, 0.62);
    else if (em.phase === "warning" || em.phase === "after") dark = Math.max(dark, 0.35);
    const darkness = clamp(dark, 0, 0.9);

    // Собираем источники света.
    const lights = [];
    const addLight = (wx, wy, r, color, intensity, flicker = 0.15, phase = 0) => {
      const sp = this.worldToScreen(wx, wy);
      if (sp.x < -420 || sp.x > this.W + 420 || sp.y < -420 || sp.y > this.H + 420) return;
      lights.push({ sx: sp.x, sy: sp.y, r: r * 34 * this.zoom, color, intensity, flicker, phase });
    };
    // Статические источники.
    for (const l of this.world.lights) {
      addLight(l.x, l.y, l.r, l.color || "#ffb45e", l.intensity ?? 0.8, l.flicker ?? 0.2, l.phase || 0);
    }
    // Аномалии.
    for (const a of g.anomalies || []) {
      const pulse = 0.7 + Math.sin(t * 2 + (a.phase || 0)) * 0.2;
      addLight(a.x, a.y, 5.5 + (a.r || 2) * 1.4, a.def.glow || "#b9a8ff", 0.75 * pulse, 0.2, a.phase || 0);
    }
    // Артефакты.
    for (const a of g.artifacts || []) {
      if (a.taken) continue;
      addLight(a.x, a.y, 3.4, a.def.glow || "#7fe7ff", 0.7, 0.25, (a.phase || 0));
    }
    // Игрок: фонарь и ореол.
    const p = st.player;
    const psp = this.worldToScreen(p.x, p.y);
    lights.push({ sx: psp.x, sy: psp.y + 6, r: 5.2 * 32 * this.zoom, color: "#ffe0aa", intensity: 0.42, flicker: 0.05, phase: 0, soft: true });
    const aimScreen = Math.atan2((Math.cos(g.aim.angle) + Math.sin(g.aim.angle)) * 0.5, Math.cos(g.aim.angle) - Math.sin(g.aim.angle));
    const flashlight = p.flashlight && darkness > 0.12;
    if (flashlight) addLight(p.x + Math.cos(g.aim.angle) * 2.2, p.y + Math.sin(g.aim.angle) * 2.2, 6.5, "#ffe7b8", 0.7, 0, 0);
    // Вспышка выстрела.
    if (g.muzzleFlash > 0) {
      addLight(g.muzzlePos.x, g.muzzlePos.y, 7.5, "#ffe2a0", 1.0, 0, 0);
    }
    // Костры/очаги — уже в world.lights.
    // Босс.
    if (g.activeBoss && !g.activeBoss.dead) {
      const b = g.activeBoss;
      addLight(b.x, b.y, 6.5, b.id === "echo_guardian" ? "#7fe7ff" : "#ff9b5a", 0.6, 0.25, 0);
    }
    // АоЕ-вспышки.
    for (const r of g.rings || []) {
      if (r.maxR > 3) addLight(r.x, r.y, r.maxR * 0.8, r.color || "#ffb36b", 0.5 * (r.life / r.maxLife), 0, 0);
    }

    // Тёмная пелена с «дырками» от света.
    if (darkness > 0.025) {
      const lc = this.lightCanvas;
      const lctx = this.lightCtx;
      lctx.setTransform(1, 0, 0, 1, 0, 0);
      lctx.clearRect(0, 0, lc.width, lc.height);
      lctx.globalCompositeOperation = "source-over";
      // Тонировка ночи (слегка сине-зелёная).
      lctx.fillStyle = `rgba(4,9,12,${darkness})`;
      lctx.fillRect(0, 0, lc.width, lc.height);
      const sx = lc.width / this.W, sy = lc.height / this.H;
      lctx.globalCompositeOperation = "destination-out";
      for (const L of lights) {
        const fl = 1 + (Math.sin(t * 9 + L.phase * 3) * 0.5 + Math.sin(t * 13.7 + L.phase) * 0.3) * L.flicker;
        const r = L.r * fl;
        const x = L.sx * sx, y = L.sy * sy;
        if (x < -r * sx || x > lc.width + r * sx || y < -r * sy || y > lc.height + r * sy) continue;
        // Мягкое пятно.
        const grd = lctx.createRadialGradient(x, y, 0, x, y, Math.max(2, r * sx));
        const a = clamp01((L.intensity || 0.8) * (L.soft ? 0.85 : 1));
        grd.addColorStop(0, `rgba(255,255,255,${a})`);
        grd.addColorStop(0.45, `rgba(255,255,255,${a * 0.72})`);
        grd.addColorStop(1, "rgba(255,255,255,0)");
        lctx.fillStyle = grd;
        lctx.beginPath();
        lctx.arc(x, y, Math.max(2, r * sx), 0, TAU);
        lctx.fill();
      }
      // Конус фонаря.
      if (flashlight) {
        const len = 19 * 32 * this.zoom * sx;
        const x = psp.x * sx, y = (psp.y - 10 * this.zoom) * sy;
        lctx.save();
        lctx.translate(x, y);
        lctx.rotate(aimScreen);
        const grd = lctx.createLinearGradient(0, 0, len, 0);
        grd.addColorStop(0, "rgba(255,255,255,0.9)");
        grd.addColorStop(0.5, "rgba(255,255,255,0.72)");
        grd.addColorStop(1, "rgba(255,255,255,0)");
        lctx.fillStyle = grd;
        lctx.beginPath();
        lctx.moveTo(0, 0);
        lctx.lineTo(len, -len * 0.44);
        lctx.quadraticCurveTo(len * 1.08, 0, len, len * 0.44);
        lctx.closePath();
        lctx.fill();
        lctx.restore();
      }
      // Вспышка молнии.
      if (this.lightningA > 0.02) {
        lctx.globalCompositeOperation = "source-over";
        lctx.fillStyle = `rgba(170,200,230,${this.lightningA * 0.22})`;
        lctx.fillRect(0, 0, lc.width, lc.height);
      }
      lctx.globalCompositeOperation = "source-over";
      ctx.save();
      ctx.imageSmoothingEnabled = true;
      ctx.drawImage(lc, 0, 0, this.W, this.H);
      ctx.restore();
    }

    // Тёплые/цветные ореолы (аддитивно).
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    const baseA = 0.16 + darkness * 0.8;
    for (const L of lights) {
      if (L.soft) continue;
      const fl = 1 + Math.sin(t * 9 + L.phase * 3) * L.flicker * 0.5;
      const r = L.r * fl * 1.1;
      const g2 = ctx.createRadialGradient(L.sx, L.sy, 0, L.sx, L.sy, r);
      g2.addColorStop(0, hexToRgba(L.color || "#ffb45e", 0.22 * baseA * fl));
      g2.addColorStop(0.4, hexToRgba(L.color || "#ffb45e", 0.1 * baseA * fl));
      g2.addColorStop(1, hexToRgba(L.color || "#ffb45e", 0));
      ctx.fillStyle = g2;
      ctx.beginPath();
      ctx.arc(L.sx, L.sy, r, 0, TAU);
      ctx.fill();
    }
    if (flashlight) {
      ctx.save();
      ctx.translate(psp.x, psp.y - 10 * this.zoom);
      ctx.rotate(aimScreen);
      const len = 19 * 32 * this.zoom;
      const grd = ctx.createLinearGradient(0, 0, len, 0);
      grd.addColorStop(0, `rgba(255,232,180,${0.16 + darkness * 0.1})`);
      grd.addColorStop(0.6, "rgba(255,225,165,0.05)");
      grd.addColorStop(1, "rgba(255,225,165,0)");
      ctx.fillStyle = grd;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(len, -len * 0.44);
      ctx.quadraticCurveTo(len * 1.08, 0, len, len * 0.44);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }
    ctx.restore();

    // Если день — лёгкая тёплая дымка.
    if (darkness < 0.1) {
      ctx.save();
      const grd = ctx.createLinearGradient(0, 0, this.W, this.H);
      grd.addColorStop(0, "rgba(255,215,160,0.035)");
      grd.addColorStop(0.5, "rgba(255,220,170,0)");
      grd.addColorStop(1, "rgba(90,130,130,0.05)");
      ctx.fillStyle = grd;
      ctx.fillRect(0, 0, this.W, this.H);
      ctx.restore();
    }
  }

  /* ============================================================
     Погода и атмосфера
     ============================================================ */

  drawWeather(ctx, t, dt) {
    const g = this.game;
    const st = g.state;
    const weather = WEATHER[st.time.weather] || WEATHER.clear;
    const ambient = weather.ambient || { rain: 0, fog: 0.1, clouds: 0, wind: 0.2, thunder: false };
    const em = st.world.emission || { phase: "calm" };
    const region = this.world.regionAt(st.player.x, st.player.y);
    const isAsh = region.id === "ash_rift" || region.id === "helios";

    // Дождь.
    const rainI = (ambient.rain || 0) * (em.phase === "active" ? 0.5 : 1);
    if (rainI > 0.02) {
      ctx.save();
      ctx.strokeStyle = "rgba(190,215,220,1)";
      ctx.lineCap = "round";
      const n = Math.round(this.rain.length * Math.min(1, 0.35 + rainI * 0.8));
      for (let i = 0; i < n; i++) {
        const d = this.rain[i];
        d.y += d.speed * dt;
        d.x += d.drift * dt;
        if (d.y > this.H + 30) { d.y = -30; d.x = Math.random() * (this.W + 300) - 100; }
        if (d.x < -40) d.x += this.W + 200;
        ctx.globalAlpha = d.alpha * (0.6 + rainI * 0.6);
        ctx.lineWidth = 1.1;
        ctx.beginPath();
        ctx.moveTo(d.x, d.y);
        ctx.lineTo(d.x + d.drift * 0.02, d.y + d.len);
        ctx.stroke();
      }
      ctx.restore();
    }

    // Туман/дымка.
    const fogI = clamp01((ambient.fog || 0.1) * 0.9 + (em.phase === "active" ? 0.32 : 0) + (em.phase === "after" ? 0.16 : 0));
    if (fogI > 0.03) {
      ctx.save();
      for (const f of this.fogPuffs) {
        f.x += f.sp * dt;
        if (f.x - f.r > this.W + 100) f.x = -f.r - 100;
        const grd = ctx.createRadialGradient(f.x, f.y, 0, f.x, f.y, f.r);
        const a = f.a * fogI;
        grd.addColorStop(0, `rgba(182,196,186,${a})`);
        grd.addColorStop(0.6, `rgba(160,176,168,${a * 0.45})`);
        grd.addColorStop(1, "rgba(150,165,158,0)");
        ctx.fillStyle = grd;
        ctx.fillRect(f.x - f.r, f.y - f.r, f.r * 2, f.r * 2);
      }
      // Горизонтальная дымка.
      const hg = ctx.createLinearGradient(0, this.H * 0.35, 0, this.H);
      hg.addColorStop(0, "rgba(150,165,155,0)");
      hg.addColorStop(0.7, `rgba(140,158,148,${0.16 * fogI})`);
      hg.addColorStop(1, `rgba(120,138,130,${0.28 * fogI})`);
      ctx.fillStyle = hg;
      ctx.fillRect(0, 0, this.W, this.H);
      ctx.restore();
    }

    // Молнии.
    if (ambient.thunder || em.phase === "active") {
      this.lightningT -= dt;
      if (this.lightningT <= 0) {
        this.lightningT = (ambient.thunder ? 3.5 : 5) + Math.random() * 7;
        this.lightningA = 0.9 + Math.random() * 0.5;
        this.boltSeed = Math.floor(Math.random() * 1000);
        this.sfxThunder = true;
      }
    }
    if (this.lightningA > 0) {
      this.lightningA = Math.max(0, this.lightningA - dt * 2.6);
      const a = this.lightningA;
      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      // Вспышка на небе.
      const grd = ctx.createLinearGradient(0, 0, 0, this.H * 0.75);
      grd.addColorStop(0, `rgba(185,215,245,${a * 0.32})`);
      grd.addColorStop(0.6, `rgba(160,195,220,${a * 0.1})`);
      grd.addColorStop(1, "rgba(150,180,210,0)");
      ctx.fillStyle = grd;
      ctx.fillRect(0, 0, this.W, this.H);
      // Ветвящаяся молния.
      if (a > 0.35) {
        const rng = mulberry32(this.boltSeed || 5);
        const startX = this.W * (0.15 + rng() * 0.7), startY = -10;
        let x = startX, y = startY;
        ctx.strokeStyle = `rgba(225,240,255,${(a - 0.35) * 1.4})`;
        ctx.lineWidth = 2.2;
        ctx.shadowColor = "#bfe4ff";
        ctx.shadowBlur = 18;
        ctx.beginPath();
        ctx.moveTo(x, y);
        const targetY = this.H * (0.25 + rng() * 0.25);
        while (y < targetY) {
          x += (rng() - 0.5) * 70;
          y += 20 + rng() * 30;
          ctx.lineTo(x, y);
        }
        ctx.stroke();
        ctx.lineWidth = 1;
        for (let b = 0; b < 2; b++) {
          let bx = startX + (rng() - 0.5) * 120, by = startY + 30 + rng() * 60;
          ctx.beginPath(); ctx.moveTo(bx, by);
          for (let k = 0; k < 4; k++) { bx += (rng() - 0.5) * 60; by += 16 + rng() * 24; ctx.lineTo(bx, by); }
          ctx.stroke();
        }
      }
      ctx.restore();
    }

    // Пепел/искры в воздухе.
    const ashI = (isAsh ? 0.7 : 0.12) + (em.phase === "active" ? 1.3 : em.phase === "warning" ? 0.5 : 0);
    if (ashI > 0.1) {
      ctx.save();
      for (const p of this.ash) {
        p.x += p.vx * dt * (1 + ashI * 0.4);
        p.y += (p.vy + Math.sin(t * 1.4 + p.ph) * 6) * dt * (1 + ashI * 0.3);
        if (p.x < -10) p.x = this.W + 10;
        if (p.y > this.H + 10) p.y = -10;
        const ember = p.c > 0.62 || em.phase === "active";
        ctx.globalAlpha = p.a * Math.min(1, ashI) * (0.7 + Math.sin(t * 2 + p.ph) * 0.3);
        ctx.fillStyle = ember ? "#ffb268" : "#a5a89b";
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.r * (ember ? 0.9 : 0.8), 0, TAU);
        ctx.fill();
        if (ember && p.c > 0.85) {
          ctx.globalCompositeOperation = "lighter";
          ctx.beginPath(); ctx.arc(p.x, p.y, p.r * 2.6, 0, TAU); ctx.fillStyle = "rgba(255,150,80,0.12)"; ctx.fill();
          ctx.globalCompositeOperation = "source-over";
        }
      }
      ctx.restore();
    }

    // Выброс: багровая дымка и пульс.
    if (em.phase === "active" || em.phase === "after") {
      const k = em.phase === "active" ? 0.8 + Math.sin(t * 2.4) * 0.15 : clamp01((em.afterLeft || 0) / 4);
      ctx.save();
      const grd = ctx.createRadialGradient(this.W * 0.5, this.H * 0.55, this.H * 0.1, this.W * 0.5, this.H * 0.55, Math.max(this.W, this.H) * 0.8);
      grd.addColorStop(0, `rgba(255,120,60,${0.03 * k})`);
      grd.addColorStop(0.6, `rgba(180,70,40,${0.12 * k})`);
      grd.addColorStop(1, `rgba(80,25,20,${0.3 * k})`);
      ctx.fillStyle = grd;
      ctx.fillRect(0, 0, this.W, this.H);
      // Горизонтальные порывы.
      ctx.strokeStyle = `rgba(255,180,120,${0.08 * k})`;
      ctx.lineWidth = 2;
      for (let i = 0; i < 6; i++) {
        const y = this.H * (0.2 + i * 0.13) + Math.sin(t * 1.3 + i) * 20;
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.bezierCurveTo(this.W * 0.3, y + 30, this.W * 0.6, y - 30, this.W, y + 10);
        ctx.stroke();
      }
      ctx.restore();
    }
  }

  /* ---------------- пост-эффекты ---------------- */

  drawPost(ctx, t) {
    const g = this.game;
    const st = g.state;
    const p = st.player;
    // Вспышка урона.
    if ((g.hurtFlash || 0) > 0.01) {
      const a = Math.min(0.5, g.hurtFlash * 0.55);
      const grd = ctx.createRadialGradient(this.W * 0.5, this.H * 0.5, this.H * 0.25, this.W * 0.5, this.H * 0.5, Math.max(this.W, this.H) * 0.72);
      grd.addColorStop(0, "rgba(180,30,20,0)");
      grd.addColorStop(0.7, `rgba(180,30,20,${a * 0.55})`);
      grd.addColorStop(1, `rgba(120,10,10,${a})`);
      ctx.fillStyle = grd;
      ctx.fillRect(0, 0, this.W, this.H);
    }
    // Низкое здоровье / радиация — мягкие виньетки (UI тоже помогает).
    const hpFrac = p.hp / Math.max(1, p.maxHp);
    if (hpFrac < 0.32 && p.hp > 0) {
      const a = (0.32 - hpFrac) * (0.8 + Math.sin(t * 5) * 0.2);
      const grd = ctx.createRadialGradient(this.W * 0.5, this.H * 0.5, this.H * 0.28, this.W * 0.5, this.H * 0.5, Math.max(this.W, this.H) * 0.7);
      grd.addColorStop(0, "rgba(120,15,12,0)");
      grd.addColorStop(1, `rgba(120,15,12,${Math.min(0.42, a * 0.8)})`);
      ctx.fillStyle = grd;
      ctx.fillRect(0, 0, this.W, this.H);
    }
    if (p.radiation > 45) {
      const a = clamp01((p.radiation - 45) / 55) * (0.7 + Math.sin(t * 1.8) * 0.2);
      const grd = ctx.createRadialGradient(this.W * 0.5, this.H * 0.5, this.H * 0.25, this.W * 0.5, this.H * 0.5, Math.max(this.W, this.H) * 0.7);
      grd.addColorStop(0, "rgba(110,170,40,0)");
      grd.addColorStop(1, `rgba(110,170,40,${Math.min(0.35, a * 0.6)})`);
      ctx.fillStyle = grd;
      ctx.fillRect(0, 0, this.W, this.H);
    }
    // Плёночное зерно/виньетка — лёгкие, основные в UI.
    const vg = ctx.createRadialGradient(this.W * 0.5, this.H * 0.5, Math.min(this.W, this.H) * 0.42, this.W * 0.5, this.H * 0.5, Math.max(this.W, this.H) * 0.75);
    vg.addColorStop(0, "rgba(0,0,0,0)");
    vg.addColorStop(1, "rgba(0,0,0,0.34)");
    ctx.fillStyle = vg;
    ctx.fillRect(0, 0, this.W, this.H);
  }

  /* ============================================================
     Оверлеи: маркеры, имена, полоски, босс-бар, диалоги, прицел
     ============================================================ */

  drawOverlays(ctx, t) {
    const g = this.game;
    const st = g.state;
    const p = st.player;

    // Маркеры заданий.
    for (const m of g.getWorldMarkers?.() || []) {
      const c = this.worldToScreen(m.x, m.y);
      if (c.x < -20 || c.x > this.W + 20 || c.y < -20 || c.y > this.H + 20) continue;
      const pulse = 0.5 + Math.sin(t * 2.8 + (m.tracked ? 0 : 1)) * 0.5;
      const col = m.tracked ? "#f2b564" : "#c9b584";
      const y = c.y - 44 * this.zoom - pulse * 4;
      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      glowDot(ctx, c.x, y, 20 + pulse * 8, col, 0.5);
      ctx.restore();
      ctx.save();
      ctx.translate(c.x, y);
      ctx.rotate(Math.PI / 4 + Math.sin(t * 1.6) * 0.12);
      ctx.fillStyle = col;
      ctx.strokeStyle = "rgba(20,16,10,0.8)";
      ctx.lineWidth = 1.4;
      ctx.fillRect(-5.5, -5.5, 11, 11);
      ctx.strokeRect(-5.5, -5.5, 11, 11);
      ctx.restore();
      if (m.tracked) {
        ctx.save();
        ctx.font = "600 9px 'IBM Plex Mono', monospace";
        ctx.textAlign = "center";
        ctx.fillStyle = "rgba(10,10,8,0.75)";
        const txt = m.label || "Цель";
        const w = ctx.measureText(txt).width + 12;
        rr(ctx, c.x - w / 2, y - 26, w, 16, 4);
        ctx.fill();
        ctx.fillStyle = col;
        ctx.fillText(txt, c.x, y - 15);
        ctx.restore();
      }
    }

    // Подписи POI/лабораторий/костров.
    const labels = this.world.labels || [];
    for (const L of labels) {
      if (!st.world.discovered) continue;
      const nearPoi = this.world.poiById[L.poiId];
      if (nearPoi && !st.world.discovered[nearPoi.id]) continue;
      const d = dist(p.x, p.y, L.x, L.y);
      if (d > 34) continue;
      const c = this.worldToScreen(L.x, L.y);
      if (c.x < -100 || c.x > this.W + 100 || c.y < -40 || c.y > this.H + 60) continue;
      const a = clamp01((34 - d) / 9) * (L.kind === "camp" ? 0.72 : 0.62);
      ctx.save();
      ctx.globalAlpha = a;
      ctx.textAlign = "center";
      const isBig = L.kind === "base" || L.kind === "final" || L.kind === "town";
      ctx.font = `${isBig ? "700 11px" : "600 9px"} 'IBM Plex Mono', monospace`;
      const txt = L.text || "";
      const w = ctx.measureText(txt).width;
      ctx.fillStyle = "rgba(6,8,7,0.62)";
      rr(ctx, c.x - w / 2 - 8, c.y - 38, w + 16, 17, 4);
      ctx.fill();
      ctx.strokeStyle = "rgba(242,173,85,0.20)";
      ctx.lineWidth = 1;
      rr(ctx, c.x - w / 2 - 8, c.y - 38, w + 16, 17, 4);
      ctx.stroke();
      ctx.fillStyle = L.kind === "camp" ? "#e8c98a" : isBig ? "#f2d9a4" : "#d8d2b8";
      ctx.fillText(txt, c.x, c.y - 26);
      ctx.restore();
    }

    // Имена NPC.
    for (const n of g.npcs || []) {
      const d = dist(p.x, p.y, n.x, n.y);
      if (d > 11) continue;
      const c = this.worldToScreen(n.x, n.y);
      if (c.x < -50 || c.x > this.W + 50 || c.y < -20 || c.y > this.H + 50) continue;
      const def = g.constructor?.NPCS?.[n.npcId] || null;
      const name = this.npcName(n.npcId);
      ctx.save();
      ctx.globalAlpha = clamp01((11 - d) / 4);
      ctx.textAlign = "center";
      ctx.font = "600 10px 'Manrope', sans-serif";
      const w = ctx.measureText(name).width + 14;
      ctx.fillStyle = "rgba(6,8,7,0.66)";
      rr(ctx, c.x - w / 2, c.y - 68 * this.zoom - 6, w, 18, 5);
      ctx.fill();
      ctx.fillStyle = "#f2c987";
      ctx.fillText(name, c.x, c.y - 68 * this.zoom + 7);
      ctx.restore();
    }

    // Полоски здоровья врагов.
    for (const e of g.enemies || []) {
      if (e.dead || e.boss) continue;
      if (!(e.hp < e.maxHp || e.alerted)) continue;
      if (e.hp >= e.maxHp && !e.alerted) continue;
      const c = this.worldToScreen(e.x, e.y);
      if (c.x < -40 || c.x > this.W + 40 || c.y < -20 || c.y > this.H + 40) continue;
      const d = dist(p.x, p.y, e.x, e.y);
      if (d > 22) continue;
      const w = 34, h = 4;
      const y = c.y - (e.id === "giant" ? 105 : 62) * this.zoom - 8;
      ctx.save();
      ctx.fillStyle = "rgba(5,7,6,0.72)";
      rr(ctx, c.x - w / 2 - 1, y - 1, w + 2, h + 2, 2.5);
      ctx.fill();
      const frac = clamp01(e.hp / e.maxHp);
      const grd = ctx.createLinearGradient(c.x - w / 2, 0, c.x + w / 2, 0);
      grd.addColorStop(0, "#d85a42");
      grd.addColorStop(1, "#f2a054");
      ctx.fillStyle = grd;
      rr(ctx, c.x - w / 2, y, w * frac, h, 2);
      ctx.fill();
      ctx.restore();
    }

    // Босс-бар.
    const boss = g.activeBoss;
    if (boss && !boss.dead && (boss.alerted || boss.hp < boss.maxHp)) {
      const w = Math.min(540, this.W - 64);
      const x = (this.W - w) / 2;
      const y = this.W < 760 ? 190 : 176;
      const frac = clamp01(boss.hp / boss.maxHp);
      ctx.save();
      ctx.fillStyle = "rgba(6,8,8,0.72)";
      rr(ctx, x - 12, y - 22, w + 24, 52, 8);
      ctx.fill();
      ctx.strokeStyle = "rgba(242,173,85,0.28)";
      ctx.lineWidth = 1;
      rr(ctx, x - 12, y - 22, w + 24, 52, 8);
      ctx.stroke();
      ctx.textAlign = "left";
      ctx.font = "700 11px 'Russo One', 'Arial Narrow', sans-serif";
      ctx.fillStyle = "#f2d9a4";
      ctx.fillText((boss.def.name || "БОСС").toUpperCase(), x, y - 5);
      if (boss.phaseName) {
        ctx.textAlign = "right";
        ctx.font = "500 9px 'IBM Plex Mono', monospace";
        ctx.fillStyle = "rgba(242,173,85,0.85)";
        ctx.fillText(`ФАЗА ${boss.phase || 1} · ${boss.phaseName.toUpperCase()}`, x + w, y - 5);
      }
      ctx.fillStyle = "rgba(0,0,0,0.6)";
      rr(ctx, x, y + 2, w, 8, 4);
      ctx.fill();
      const grd = ctx.createLinearGradient(x, 0, x + w, 0);
      grd.addColorStop(0, "#b8452f");
      grd.addColorStop(0.6, "#e88a42");
      grd.addColorStop(1, "#ffcf7a");
      ctx.fillStyle = grd;
      rr(ctx, x, y + 2, Math.max(2, w * frac), 8, 4);
      ctx.fill();
      ctx.fillStyle = "rgba(255,255,255,0.28)";
      rr(ctx, x, y + 2, Math.max(2, w * frac), 3, 2);
      ctx.fill();
      ctx.font = "500 9px 'IBM Plex Mono', monospace";
      ctx.textAlign = "right";
      ctx.fillStyle = "rgba(240,235,220,0.72)";
      ctx.fillText(`${Math.ceil(boss.hp)} / ${boss.maxHp}`, x + w, y + 22);
      ctx.restore();
    }

    // Реплики.
    for (const s of g.speechBubbles || []) {
      const c = this.worldToScreen(s.x, s.y);
      if (c.x < -120 || c.x > this.W + 120 || c.y < -30 || c.y > this.H + 60) continue;
      const k = clamp01(s.life / Math.max(0.01, s.maxLife));
      const alpha = Math.min(1, k * 2.4);
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.font = `${s.boss ? "600 12px" : "500 11px"} 'Manrope', sans-serif`;
      const words = String(s.text).split(" ");
      const lines = [];
      let line = "";
      for (const w of words) {
        const test = line ? line + " " + w : w;
        if (ctx.measureText(test).width > (s.boss ? 260 : 200) && line) { lines.push(line); line = w; } else line = test;
      }
      if (line) lines.push(line);
      const lh = 15;
      const maxW = Math.max(...lines.map((l) => ctx.measureText(l).width));
      const bw = maxW + 20, bh = lines.length * lh + 12;
      const bx = clamp(c.x - bw / 2, 8, this.W - bw - 8);
      const by = c.y - 52 * this.zoom - bh;
      ctx.fillStyle = "rgba(7,9,8,0.86)";
      rr(ctx, bx, by, bw, bh, 6);
      ctx.fill();
      ctx.strokeStyle = hexToRgba(s.color || "#f2ad55", 0.42);
      ctx.lineWidth = 1;
      rr(ctx, bx, by, bw, bh, 6);
      ctx.stroke();
      // Хвостик.
      ctx.fillStyle = "rgba(7,9,8,0.86)";
      ctx.beginPath();
      ctx.moveTo(clamp(c.x, bx + 12, bx + bw - 12) - 5, by + bh - 1);
      ctx.lineTo(clamp(c.x, bx + 12, bx + bw - 12), by + bh + 6);
      ctx.lineTo(clamp(c.x, bx + 12, bx + bw - 12) + 5, by + bh - 1);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = s.color || "#f2d9a4";
      ctx.textAlign = "left";
      lines.forEach((l, i) => ctx.fillText(l, bx + 10, by + 16 + i * lh));
      ctx.restore();
    }

    // Цифры урона.
    for (const n of g.damageNumbers || []) {
      const c = this.worldToScreen(n.x, n.y);
      if (c.x < -40 || c.x > this.W + 40 || c.y < -40 || c.y > this.H + 40) continue;
      const k = clamp01(n.life / Math.max(0.01, n.maxLife));
      ctx.save();
      ctx.globalAlpha = Math.min(1, k * 2.2);
      ctx.font = `700 ${n.size || 14}px 'Russo One', 'Arial Narrow', sans-serif`;
      ctx.textAlign = "center";
      ctx.lineWidth = 3;
      ctx.strokeStyle = "rgba(8,8,6,0.85)";
      ctx.strokeText(n.text, c.x, c.y - 22 * this.zoom - (1 - k) * 18);
      ctx.fillStyle = n.color || "#f4ecdc";
      ctx.fillText(n.text, c.x, c.y - 22 * this.zoom - (1 - k) * 18);
      ctx.restore();
    }

    // Прицел (мышь).
    if (!(g.input?.touch?.active) && !g.ui?.isModalOpen?.() && g.mode === "playing") {
      const mx = g.input.mouse.x || this.W / 2;
      const my = g.input.mouse.y || this.H / 2;
      const w = g.getActiveWeapon();
      const spread = w ? (w.def.spread || 2) * 1.1 : 0;
      const r = 9 + spread * 1.6 + (g.muzzleFlash > 0 ? 4 : 0);
      ctx.save();
      ctx.translate(mx, my);
      ctx.strokeStyle = "rgba(255,232,190,0.82)";
      ctx.lineWidth = 1.5;
      for (let i = 0; i < 4; i++) {
        const a = (i / 4) * TAU + Math.PI / 4;
        ctx.beginPath();
        ctx.moveTo(Math.cos(a) * r, Math.sin(a) * r);
        ctx.lineTo(Math.cos(a) * (r + 6), Math.sin(a) * (r + 6));
        ctx.stroke();
      }
      ctx.fillStyle = "rgba(255,238,200,0.9)";
      ctx.beginPath(); ctx.arc(0, 0, 1.6, 0, TAU); ctx.fill();
      ctx.strokeStyle = "rgba(20,16,10,0.55)";
      ctx.lineWidth = 1;
      ctx.beginPath(); ctx.arc(0, 0, r + 1.5, 0, TAU); ctx.stroke();
      ctx.restore();
    }

    // Интро/титул: лёгкая подсказка не нужна.
    if (g.mode === "dead" || g.mode === "ending") {
      // затемнение делает UI.
    }
  }

  npcName(npcId) {
    const map = { sedoy: "Седой", shtil: "Штиль", pilyulya: "Пилюля", provodnik: "Проводник", voron: "Капитан Ворон", veres: "Доктор Верес" };
    return map[npcId] || npcId;
  }
}

export default Renderer;
