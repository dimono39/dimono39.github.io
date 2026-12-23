/* ============================================================
   AETHERIA — визуализация мира
   Чанки земли, дороги, площади, деревья, карта.
   ============================================================ */

import {
  WORLD, WORLD_SIZE, CHUNK_SIZE, SEA_LEVEL, REGIONS, REGION_BY_ID, SHRINES, PATHS,
  Terrain, hash2, hashString, clamp, lerp, smoothstep, mixRgb,
} from "./terrain.js";

const ELEM_HEX = {
  fire: "#ff9650",
  frost: "#8fe2ff",
  storm: "#c7a2ff",
  wind: "#9df3cf",
  astral: "#ffe6a3",
  neutral: "#f4e5bd",
};
export { ELEM_HEX };

function makeCanvas(w, h) {
  const c = document.createElement("canvas");
  c.width = w; c.height = h;
  return c;
}

/* ---------- Цвета деревьев ---------- */

const TREE_STYLES = {
  oak: {
    bark: "#3d2b24", barkDark: "#1a1213", barkLight: "#6b4b34",
    dark: "#0b2526", main: "#1d594b", light: "#4a9877", extra: "#8dd5a1",
    accent: "#ffe7a8",
  },
  dawnOak: {
    bark: "#4a3326", barkDark: "#1d1412", barkLight: "#805d3d",
    dark: "#16301f", main: "#3d7c4e", light: "#7ebd6d", extra: "#c7e691",
    accent: "#fff0b3",
  },
  blossom: {
    bark: "#49312b", barkDark: "#1e1415", barkLight: "#7e5949",
    dark: "#4b2638", main: "#d98fa9", light: "#ffc5cf", extra: "#ffe6b0",
    accent: "#fff5da",
  },
  pine: {
    bark: "#3c3135", barkDark: "#181820", barkLight: "#6f5f68",
    dark: "#0e2933", main: "#2e6472", light: "#6ba9b8", extra: "#e7f8ff",
    accent: "#eefcff",
  },
  ember: {
    bark: "#2c2020", barkDark: "#110c0d", barkLight: "#5b3a2e",
    dark: "#2b1213", main: "#7d3329", light: "#d76e3e", extra: "#ffb36b",
    accent: "#ffe0a3",
  },
  dead: {
    bark: "#392b2a", barkDark: "#130f10", barkLight: "#6a4a3d",
    dark: "#1c1420", main: "#513d4b", light: "#816070", extra: "#b49aa4",
    accent: "#ffb36b",
  },
  twilight: {
    bark: "#332a4a", barkDark: "#120f22", barkLight: "#62518a",
    dark: "#1b163a", main: "#4b3e82", light: "#8a78c8", extra: "#8fe9f2",
    accent: "#e1d2ff",
  },
  astral: {
    bark: "#4a5669", barkDark: "#1a2230", barkLight: "#8c9db2",
    dark: "#1a2f43", main: "#5e8ba6", light: "#b5e4f2", extra: "#fff0b4",
    accent: "#e6fffb",
  },
  mushroom: {
    bark: "#c9c4b3", barkDark: "#5b5e58", barkLight: "#f0ecde",
    dark: "#123238", main: "#2a807c", light: "#68cfc4", extra: "#a8fff0",
    accent: "#f7ffe8",
  },
};

/* ============================================================
   WorldRenderer
   ============================================================ */

export class WorldRenderer {
  constructor(terrain) {
    this.terrain = terrain;
    this.cache = new Map();
    this.maxChunks = 46;
    this.chunkTicks = 0;
    this.mapSize = 600;
    this.mapCanvas = this._buildMap(this.mapSize);
    this.cloudCanvas = this._buildCloudShadow();
    this.areaLabels = REGIONS.map((r) => ({ id: r.id, name: r.name, x: r.x, y: r.y }));
  }

  /* ---------- Чанки земли ---------- */

  _chunkKey(cx, cy) { return cx + "," + cy; }

  _getChunk(cx, cy) {
    const key = this._chunkKey(cx, cy);
    let entry = this.cache.get(key);
    if (entry) { entry.used = ++this.chunkTicks; return entry.canvas; }
    const canvas = this._renderChunk(cx, cy);
    entry = { canvas, used: ++this.chunkTicks };
    this.cache.set(key, entry);
    if (this.cache.size > this.maxChunks) {
      let oldestKey = null, oldestUsed = Infinity;
      for (const [k, v] of this.cache) if (v.used < oldestUsed) { oldestUsed = v.used; oldestKey = k; }
      if (oldestKey) this.cache.delete(oldestKey);
    }
    return canvas;
  }

  _renderChunk(cx, cy) {
    const terrain = this.terrain;
    const RES = 128;
    const low = makeCanvas(RES, RES);
    const lctx = low.getContext("2d");
    const img = lctx.createImageData(RES, RES);
    const data = img.data;
    const scale = CHUNK_SIZE / RES;
    const ox = cx * CHUNK_SIZE, oy = cy * CHUNK_SIZE;
    for (let py = 0; py < RES; py++) {
      for (let px = 0; px < RES; px++) {
        const x = ox + (px + 0.5) * scale;
        const y = oy + (py + 0.5) * scale;
        const h = terrain.heightAt(x, y);
        const w = terrain.weightsAt(x, y);
        const mo = terrain.detailNoise.fbm(x * 0.011 + 4.1, y * 0.011 - 2.7, 2);
        const dx = terrain.detailNoise.noise(x * 0.037 - 8.2, y * 0.037 + 5.5);
        const c = terrain.colorAt(x, y, h, w, mo, dx, 0);
        const i = (py * RES + px) * 4;
        data[i] = c[0]; data[i + 1] = c[1]; data[i + 2] = c[2]; data[i + 3] = 255;
      }
    }
    lctx.putImageData(img, 0, 0);

    const canvas = makeCanvas(CHUNK_SIZE, CHUNK_SIZE);
    const ctx = canvas.getContext("2d");
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(low, 0, 0, CHUNK_SIZE, CHUNK_SIZE);

    // Мелкие детали земли: травинки, цветы, трещины, снежинки.
    const step = 26;
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, CHUNK_SIZE, CHUNK_SIZE);
    ctx.clip();
    for (let gy = 0; gy < CHUNK_SIZE; gy += step) {
      for (let gx = 0; gx < CHUNK_SIZE; gx += step) {
        const wx0 = ox + gx, wy0 = oy + gy;
        const ix = Math.floor(wx0 / step), iy = Math.floor(wy0 / step);
        const r1 = hash2(ix, iy, 4111), r2 = hash2(ix, iy, 811), r3 = hash2(ix, iy, 977);
        const x = wx0 + (0.15 + r2 * 0.7) * step;
        const y = wy0 + (0.15 + r3 * 0.7) * step;
        const h = terrain.heightAt(x, y);
        if (h < SEA_LEVEL + 0.012) {
          // блик на воде
          if (r1 > 0.6) {
            ctx.strokeStyle = "rgba(210,250,255," + (0.16 + r3 * 0.16).toFixed(3) + ")";
            ctx.lineWidth = 1.4;
            ctx.beginPath();
            ctx.arc(x - ox, y - oy, 6 + r2 * 9, Math.PI * 1.1, Math.PI * 1.7);
            ctx.stroke();
          }
          continue;
        }
        if (r1 > 0.72) continue;
        const region = terrain.regionAt(x, y);
        const px = x - ox, py = y - oy;
        if (region === "frost") {
          ctx.fillStyle = "rgba(245,252,255," + (0.35 + r2 * 0.4).toFixed(2) + ")";
          ctx.beginPath(); ctx.arc(px, py, 0.8 + r3 * 1.6, 0, Math.PI * 2); ctx.fill();
          if (r3 > 0.72) {
            ctx.strokeStyle = "rgba(255,255,255,0.35)"; ctx.lineWidth = 1;
            ctx.beginPath(); ctx.moveTo(px - 3, py); ctx.lineTo(px + 3, py); ctx.moveTo(px, py - 3); ctx.lineTo(px, py + 3); ctx.stroke();
          }
        } else if (region === "fire") {
          if (r2 > 0.45) {
            ctx.strokeStyle = "rgba(52,31,29,0.34)"; ctx.lineWidth = 1.1;
            ctx.beginPath(); ctx.moveTo(px - 4, py + 2); ctx.lineTo(px + 1, py - 4); ctx.lineTo(px + 5, py - 1); ctx.stroke();
          } else if (r3 > 0.66) {
            ctx.fillStyle = "rgba(255,176,102,0.5)";
            ctx.beginPath(); ctx.arc(px, py, 1.1, 0, Math.PI * 2); ctx.fill();
          }
        } else if (region === "forest") {
          ctx.strokeStyle = "rgba(18,66,54,0.36)"; ctx.lineWidth = 1.15;
          ctx.beginPath(); ctx.moveTo(px, py + 2); ctx.quadraticCurveTo(px - 3, py - 2, px - 4, py - 6); ctx.stroke();
          ctx.beginPath(); ctx.moveTo(px + 1, py + 2); ctx.quadraticCurveTo(px + 3, py - 2, px + 5, py - 5); ctx.stroke();
          if (r3 > 0.9) {
            ctx.fillStyle = "rgba(143,244,226,0.7)";
            ctx.beginPath(); ctx.arc(px, py - 3, 1.4, 0, Math.PI * 2); ctx.fill();
          }
        } else if (region === "storm") {
          if (r2 > 0.68) {
            ctx.strokeStyle = "rgba(205,183,255,0.28)"; ctx.lineWidth = 1;
            ctx.beginPath(); ctx.moveTo(px - 5, py + 2); ctx.lineTo(px - 1, py - 3); ctx.lineTo(px + 2, py + 1); ctx.lineTo(px + 5, py - 4); ctx.stroke();
          } else if (r1 < 0.15) {
            ctx.fillStyle = "rgba(180,155,255,0.4)";
            ctx.beginPath(); ctx.arc(px, py, 1.2, 0, Math.PI * 2); ctx.fill();
          }
        } else if (region === "astral") {
          ctx.fillStyle = "rgba(185,243,255," + (0.25 + r3 * 0.35).toFixed(2) + ")";
          ctx.beginPath(); ctx.arc(px, py, 0.8 + r2 * 1.2, 0, Math.PI * 2); ctx.fill();
          if (r1 > 0.86) {
            ctx.strokeStyle = "rgba(255,230,180,0.3)"; ctx.lineWidth = 1;
            ctx.beginPath(); ctx.moveTo(px, py - 5); ctx.lineTo(px, py + 5); ctx.moveTo(px - 5, py); ctx.lineTo(px + 5, py); ctx.stroke();
          }
        } else {
          // Долина Зари: трава, цветы, клевер.
          ctx.strokeStyle = "rgba(48,104,58,0.34)"; ctx.lineWidth = 1.2;
          ctx.beginPath(); ctx.moveTo(px - 2, py + 3); ctx.quadraticCurveTo(px - 3, py - 1, px - 4, py - 5); ctx.stroke();
          ctx.beginPath(); ctx.moveTo(px + 2, py + 3); ctx.quadraticCurveTo(px + 2, py - 1, px + 4, py - 4); ctx.stroke();
          if (r2 > 0.72) {
            const fc = r3 > 0.5 ? "rgba(255,238,170,0.9)" : "rgba(255,214,229,0.88)";
            ctx.fillStyle = fc;
            ctx.beginPath(); ctx.arc(px + 2, py - 3, 1.7, 0, Math.PI * 2); ctx.fill();
            ctx.fillStyle = "rgba(255,192,90,0.95)";
            ctx.beginPath(); ctx.arc(px + 2, py - 3, 0.7, 0, Math.PI * 2); ctx.fill();
          }
        }
      }
    }
    ctx.restore();
    return canvas;
  }

  /* ---------- Земля, дороги, площади ---------- */

  drawGround(ctx, view, time) {
    const terrain = this.terrain;
    const cx0 = Math.floor(view.x0 / CHUNK_SIZE), cx1 = Math.floor(view.x1 / CHUNK_SIZE);
    const cy0 = Math.floor(view.y0 / CHUNK_SIZE), cy1 = Math.floor(view.y1 / CHUNK_SIZE);
    for (let cy = cy0; cy <= cy1; cy++) {
      for (let cx = cx0; cx <= cx1; cx++) {
        if (cx < 0 || cy < 0 || cx >= WORLD_SIZE / CHUNK_SIZE || cy >= WORLD_SIZE / CHUNK_SIZE) continue;
        ctx.drawImage(this._getChunk(cx, cy), cx * CHUNK_SIZE, cy * CHUNK_SIZE);
      }
    }

    // Береговая линия: мягкая пена у воды.
    this._drawShoreFoam(ctx, view, time);

    // Дороги.
    ctx.save();
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    for (const path of terrain.paths) {
      ctx.beginPath();
      const pts = path.samples;
      ctx.moveTo(pts[0].x, pts[0].y);
      for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
      ctx.strokeStyle = "rgba(27,20,16,0.35)";
      ctx.lineWidth = 48;
      ctx.stroke();
      ctx.strokeStyle = "rgba(197,175,133,0.82)";
      ctx.lineWidth = 34;
      ctx.stroke();
      ctx.strokeStyle = "rgba(236,215,170,0.28)";
      ctx.lineWidth = 19;
      ctx.stroke();
      ctx.setLineDash([3, 28]);
      ctx.strokeStyle = "rgba(255,244,205,0.28)";
      ctx.lineWidth = 2.5;
      ctx.stroke();
      ctx.setLineDash([]);
    }
    ctx.restore();

    this._drawPlaza(ctx, time);
    this._drawArena(ctx, time);
    for (const shrine of this.terrain.shrines) this._drawShrineGround(ctx, shrine, time);

    this._drawWaterGlints(ctx, view, time);
  }

  _drawShoreFoam(ctx, view, time) {
    const terrain = this.terrain;
    const step = 52;
    const startX = Math.floor(view.x0 / step) * step, startY = Math.floor(view.y0 / step) * step;
    ctx.save();
    ctx.strokeStyle = "rgba(226,252,255,0.2)";
    ctx.lineWidth = 2.2;
    ctx.lineCap = "round";
    for (let y = startY; y < view.y1 + step; y += step) {
      for (let x = startX; x < view.x1 + step; x += step) {
        const h = terrain.heightAt(x, y);
        if (h > SEA_LEVEL + 0.02 || h < SEA_LEVEL - 0.02) continue;
        const r = hash2(Math.floor(x / step), Math.floor(y / step), 771);
        if (r < 0.45) continue;
        const wob = Math.sin(time * 1.4 + r * 30) * 5;
        ctx.globalAlpha = 0.65 + Math.sin(time * 2.1 + r * 12) * 0.25;
        ctx.beginPath();
        ctx.arc(x, y, 12 + r * 8, Math.PI * 1.08, Math.PI * 1.92);
        ctx.stroke();
      }
    }
    ctx.restore();
  }

  _drawWaterGlints(ctx, view, time) {
    const terrain = this.terrain;
    const step = 86;
    const startX = Math.floor(view.x0 / step) * step, startY = Math.floor(view.y0 / step) * step;
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    for (let y = startY; y < view.y1 + step; y += step) {
      for (let x = startX; x < view.x1 + step; x += step) {
        if (terrain.heightAt(x, y) > SEA_LEVEL - 0.01) continue;
        const ix = Math.floor(x / step), iy = Math.floor(y / step);
        const r = hash2(ix, iy, 3301);
        if (r < 0.52) continue;
        const t = (time * 0.42 + r * 7 + ix * 0.3 + iy * 0.17) % 1;
        const alpha = Math.sin(t * Math.PI) * 0.45;
        const ox = Math.sin(r * 40 + time * 0.6) * 16;
        const oy = Math.cos(r * 30 + time * 0.4) * 5;
        ctx.strokeStyle = "rgba(180,250,255," + alpha.toFixed(3) + ")";
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.ellipse(x + ox, y + oy, 14 + r * 12, 2.5 + r * 2, -0.16, 0.1, Math.PI - 0.1);
        ctx.stroke();
      }
    }
    ctx.restore();
  }

  _drawPlaza(ctx, time) {
    const { x, y, r } = WORLD.plaza;
    ctx.save();
    const g = ctx.createRadialGradient(x, y, r * 0.1, x, y, r);
    g.addColorStop(0, "#b9a77f");
    g.addColorStop(0.62, "#9a8766");
    g.addColorStop(1, "#73654f");
    ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fillStyle = g; ctx.fill();
    ctx.strokeStyle = "rgba(36,28,24,0.7)"; ctx.lineWidth = 9; ctx.stroke();
    ctx.strokeStyle = "rgba(247,226,176,0.35)"; ctx.lineWidth = 2.5;
    for (const rr of [r * 0.82, r * 0.55, r * 0.28]) { ctx.beginPath(); ctx.arc(x, y, rr, 0, Math.PI * 2); ctx.stroke(); }
    // Каменные сектора.
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2 + 0.09;
      ctx.strokeStyle = "rgba(44,35,28,0.3)"; ctx.lineWidth = 2.4;
      ctx.beginPath(); ctx.moveTo(x + Math.cos(a) * r * 0.29, y + Math.sin(a) * r * 0.29);
      ctx.lineTo(x + Math.cos(a) * r * 0.98, y + Math.sin(a) * r * 0.98); ctx.stroke();
    }
    // Светящийся круг у Древа.
    const glow = 0.42 + Math.sin(time * 1.1) * 0.12;
    ctx.globalCompositeOperation = "lighter";
    const rg = ctx.createRadialGradient(x, y, 6, x, y, 90);
    rg.addColorStop(0, "rgba(255,224,150," + (glow * 0.42).toFixed(3) + ")");
    rg.addColorStop(1, "rgba(255,214,120,0)");
    ctx.fillStyle = rg; ctx.beginPath(); ctx.arc(x, y, 90, 0, Math.PI * 2); ctx.fill();
    ctx.globalCompositeOperation = "source-over";
    ctx.setLineDash([6, 10]);
    ctx.strokeStyle = "rgba(255,231,170,0.6)"; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(x, y, 68, 0, Math.PI * 2); ctx.stroke();
    ctx.setLineDash([]);
    ctx.restore();
  }

  _drawArena(ctx, time) {
    const { x, y } = WORLD.arena;
    const r = 570;
    ctx.save();
    // Тень и внешний камень.
    ctx.beginPath(); ctx.arc(x, y, r + 28, 0, Math.PI * 2);
    ctx.fillStyle = "rgba(8,12,26,0.55)"; ctx.fill();
    const g = ctx.createRadialGradient(x, y, 20, x, y, r);
    g.addColorStop(0, "rgba(58,66,103,0.97)");
    g.addColorStop(0.55, "rgba(32,39,67,0.97)");
    g.addColorStop(1, "rgba(14,18,37,0.96)");
    ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fillStyle = g; ctx.fill();
    ctx.strokeStyle = "rgba(8,11,24,0.95)"; ctx.lineWidth = 14; ctx.stroke();
    ctx.strokeStyle = "rgba(255,225,156,0.35)"; ctx.lineWidth = 3; ctx.stroke();

    // Концентрические кольца и руны.
    for (const [rr, w, a] of [[r * 0.78, 3, 0.34], [r * 0.54, 2, 0.28], [r * 0.28, 3, 0.38], [r * 0.12, 2, 0.5]]) {
      ctx.strokeStyle = "rgba(255,225,156," + (a + Math.sin(time * 0.8) * 0.08).toFixed(3) + ")";
      ctx.lineWidth = w; ctx.beginPath(); ctx.arc(x, y, rr, 0, Math.PI * 2); ctx.stroke();
    }
    ctx.setLineDash([14, 18]);
    ctx.strokeStyle = "rgba(160,225,255," + (0.28 + Math.sin(time * 0.7 + 1) * 0.08).toFixed(3) + ")";
    ctx.lineWidth = 2.2;
    ctx.beginPath(); ctx.arc(x, y, r * 0.66, 0, Math.PI * 2); ctx.stroke();
    ctx.setLineDash([]);
    // Лучи-трещины.
    const seed = hashString("aetheria-arena");
    for (let i = 0; i < 26; i++) {
      const a = hash2(i, 7, seed) * Math.PI * 2;
      const r0 = r * (0.32 + hash2(i, 13, seed) * 0.22);
      const r1 = r * (0.58 + hash2(i, 19, seed) * 0.38);
      ctx.strokeStyle = "rgba(6,9,20,0.42)"; ctx.lineWidth = 2 + hash2(i, 23, seed) * 3;
      ctx.beginPath();
      ctx.moveTo(x + Math.cos(a) * r0, y + Math.sin(a) * r0);
      ctx.lineTo(x + Math.cos(a + 0.06) * ((r0 + r1) / 2), y + Math.sin(a + 0.06) * ((r0 + r1) / 2));
      ctx.lineTo(x + Math.cos(a - 0.03) * r1, y + Math.sin(a - 0.03) * r1);
      ctx.stroke();
    }
    // Центральный знак.
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(time * 0.035);
    ctx.globalAlpha = 0.55 + Math.sin(time * 1.2) * 0.1;
    ctx.strokeStyle = "#ffe2a0"; ctx.lineWidth = 3;
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      ctx.beginPath();
      ctx.moveTo(Math.cos(a) * 30, Math.sin(a) * 30);
      ctx.lineTo(Math.cos(a + Math.PI * 0.25) * 88, Math.sin(a + Math.PI * 0.25) * 88);
      ctx.stroke();
    }
    ctx.beginPath(); ctx.arc(0, 0, 33, 0, Math.PI * 2); ctx.stroke();
    ctx.restore();
    // Мягкое свечение центра.
    ctx.globalCompositeOperation = "lighter";
    const rg = ctx.createRadialGradient(x, y, 10, x, y, 210);
    rg.addColorStop(0, "rgba(255,225,150,0.13)");
    rg.addColorStop(0.4, "rgba(143,226,255,0.05)");
    rg.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = rg; ctx.beginPath(); ctx.arc(x, y, 210, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }

  _drawShrineGround(ctx, shrine, time) {
    const color = ELEM_HEX[shrine.element] || ELEM_HEX.neutral;
    ctx.save();
    ctx.translate(shrine.x, shrine.y);
    const g = ctx.createRadialGradient(0, 0, 18, 0, 0, 182);
    g.addColorStop(0, "rgba(38,40,58,0.95)");
    g.addColorStop(0.72, "rgba(30,34,50,0.92)");
    g.addColorStop(1, "rgba(20,22,36,0.78)");
    ctx.beginPath(); ctx.arc(0, 0, 170, 0, Math.PI * 2); ctx.fillStyle = g; ctx.fill();
    ctx.strokeStyle = "rgba(9,11,20,0.92)"; ctx.lineWidth = 10; ctx.stroke();
    ctx.strokeStyle = color; ctx.globalAlpha = 0.45; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.arc(0, 0, 152, 0, Math.PI * 2); ctx.stroke();
    ctx.setLineDash([10, 14]); ctx.beginPath(); ctx.arc(0, 0, 124, 0, Math.PI * 2); ctx.stroke();
    ctx.setLineDash([]);
    // Восьмиконечная звезда-печать.
    ctx.save();
    ctx.rotate(-time * 0.06);
    ctx.strokeStyle = color; ctx.globalAlpha = 0.32; ctx.lineWidth = 2.2;
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI;
      ctx.beginPath();
      ctx.moveTo(Math.cos(a) * 108, Math.sin(a) * 108);
      ctx.lineTo(Math.cos(a + Math.PI) * 108, Math.sin(a + Math.PI) * 108);
      ctx.stroke();
    }
    ctx.beginPath(); ctx.arc(0, 0, 80, 0, Math.PI * 2); ctx.stroke();
    ctx.restore();
    // Плиты у основания.
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2 + 0.2;
      ctx.strokeStyle = "rgba(6,8,18,0.45)"; ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(Math.cos(a) * 166, Math.sin(a) * 166);
      ctx.lineTo(Math.cos(a + 0.05) * 186, Math.sin(a + 0.05) * 186);
      ctx.stroke();
    }
    ctx.restore();
  }

  /* ---------- Деревья ---------- */

  getTrees(view) {
    const terrain = this.terrain;
    const cell = 138;
    const out = [];
    const margin = 70;
    const x0 = Math.floor((view.x0 - margin) / cell), x1 = Math.floor((view.x1 + margin) / cell);
    const y0 = Math.floor((view.y0 - margin) / cell), y1 = Math.floor((view.y1 + margin) / cell);
    for (let iy = y0; iy <= y1; iy++) {
      for (let ix = x0; ix <= x1; ix++) {
        const r = hash2(ix, iy, 5701);
        const x = (ix + 0.16 + hash2(ix, iy, 8821) * 0.68) * cell;
        const y = (iy + 0.22 + hash2(ix, iy, 1949) * 0.62) * cell;
        if (x < 90 || y < 90 || x > WORLD_SIZE - 90 || y > WORLD_SIZE - 90) continue;
        if (terrain.isReserved(x, y)) continue;
        if (!terrain.isWalkable(x, y)) continue;
        const w = terrain.weightsAt(x, y);
        let region = "dawn", best = -1;
        for (const id in w) if (w[id] > best) { best = w[id]; region = id; }
        if (Math.hypot(x - WORLD.plaza.x, y - WORLD.plaza.y) < 920) region = "dawn";
        const density = { forest: 0.62, dawn: 0.22, frost: 0.27, fire: 0.2, storm: 0.24, astral: 0.14 }[region];
        if (r > density) continue;
        let type;
        const v = hash2(ix, iy, 331), v2 = hash2(ix, iy, 618);
        if (region === "forest") {
          const sub = hash2(ix, iy, 9913);
          type = sub < 0.13 ? "mushroom" : "oak";
        } else if (region === "dawn") type = hash2(ix, iy, 813) < 0.45 ? "blossom" : "dawnOak";
        else if (region === "frost") type = "pine";
        else if (region === "fire") type = hash2(ix, iy, 211) < 0.78 ? "ember" : "dead";
        else if (region === "storm") type = "twilight";
        else type = "astral";
        if (type === "oak" || type === "dawnOak") {
          // Меняем стиль дуба в зависимости от биома.
          if (region === "forest") type = "oak";
        }
        const baseSize = type === "mushroom" ? 0.8 : type === "pine" ? 1.0 : 1.02;
        const size = baseSize * (0.74 + v * 0.62);
        if (type === "mushroom") type = "mushroom";
        out.push({ x, y, type, size, v, v2, region, sway: hash2(ix, iy, 4481) * Math.PI * 2 });
      }
    }
    out.sort((a, b) => a.y - b.y);
    return out;
  }

  drawTree(ctx, tree, time) {
    const style = TREE_STYLES[tree.type] || TREE_STYLES.oak;
    const s = tree.size;
    const x = tree.x, y = tree.y;
    const sway = Math.sin(time * 0.85 + tree.sway) * 0.022;
    ctx.save();
    ctx.translate(x, y);
    // Тень.
    ctx.globalAlpha = 0.28;
    ctx.fillStyle = "#081711";
    ctx.beginPath(); ctx.ellipse(8 * s, 5 * s, 47 * s, 17 * s, 0, 0, Math.PI * 2); ctx.fill();
    ctx.globalAlpha = 1;

    if (tree.type === "mushroom") {
      this._drawMushroom(ctx, style, s, sway);
      ctx.restore();
      return;
    }
    if (tree.type === "pine") {
      this._drawPine(ctx, style, s, sway, tree, time);
      ctx.restore();
      return;
    }

    ctx.rotate(sway);
    // Ствол.
    const trunkH = 66 * s;
    ctx.beginPath();
    ctx.moveTo(-8 * s, 0);
    ctx.quadraticCurveTo(-5 * s, -trunkH * 0.45, -4 * s, -trunkH);
    ctx.lineTo(5 * s, -trunkH);
    ctx.quadraticCurveTo(7 * s, -trunkH * 0.4, 11 * s, 0);
    ctx.closePath();
    ctx.fillStyle = style.bark;
    ctx.strokeStyle = style.barkDark;
    ctx.lineWidth = 2.4 * s;
    ctx.lineJoin = "round";
    ctx.fill(); ctx.stroke();
    // Блик коры.
    ctx.strokeStyle = style.barkLight; ctx.lineWidth = 2.2 * s; ctx.globalAlpha = 0.7;
    ctx.beginPath(); ctx.moveTo(-2.6 * s, -6 * s); ctx.quadraticCurveTo(-3 * s, -trunkH * 0.45, -1.2 * s, -trunkH * 0.86); ctx.stroke();
    ctx.globalAlpha = 1;

    if (tree.type === "dead" || tree.type === "ember") {
      // Ветви.
      ctx.strokeStyle = style.barkDark; ctx.lineCap = "round";
      for (const [dir, len, bend] of [[-1, 44, -13], [1, 45, 12], [-0.4, 55, -6], [0.55, 50, 8]]) {
        ctx.lineWidth = 6 * s;
        ctx.beginPath();
        ctx.moveTo(dir * 2 * s, -trunkH * 0.68);
        ctx.quadraticCurveTo(dir * len * 0.45 * s, -trunkH * 0.96, dir * len * s + bend * s, -trunkH - len * 0.62 * s);
        ctx.stroke();
      }
    }

    // Крона: силуэт + основной объём + свет.
    let blobs = [
      [-31, -78, 35, 29], [30, -80, 37, 30], [-3, -107, 45, 36],
      [33, -110, 27, 25], [-33, -108, 26, 24], [3, -78, 38, 29],
    ];
    if (tree.type === "dead") blobs = [[-30, -116, 26, 22], [30, -112, 28, 23], [-2, -138, 34, 26]];
    else if (tree.type === "ember") blobs = [[-30, -102, 28, 22], [28, -106, 29, 23], [0, -132, 34, 26], [34, -136, 21, 19]];
    else if (tree.type === "twilight") blobs = [[-30, -92, 33, 26], [29, -96, 34, 27], [0, -127, 38, 31], [-35, -124, 24, 22], [34, -128, 23, 21]];
    else if (tree.type === "blossom") blobs = [[-32, -88, 34, 28], [30, -90, 36, 29], [0, -119, 42, 33], [-34, -117, 25, 22], [33, -120, 25, 23], [2, -88, 34, 27]];
    // Небольшая вариация формы.
    for (const b of blobs) {
      b[0] += (tree.v - 0.5) * 13;
      b[1] += (tree.v2 - 0.5) * 9;
      b[2] *= 0.92 + tree.v * 0.18;
      b[3] *= 0.92 + tree.v2 * 0.16;
    }
    // Тёмный контур.
    ctx.fillStyle = style.dark;
    for (const [bx, by, brx, bry] of blobs) {
      ctx.beginPath(); ctx.ellipse(bx * s, by * s, (brx + 3.5) * s, (bry + 3.5) * s, 0, 0, Math.PI * 2); ctx.fill();
    }
    // Основные пятна (небольшие вариации оттенка).
    for (let i = 0; i < blobs.length; i++) {
      const [bx, by, brx, bry] = blobs[i];
      ctx.fillStyle = i % 3 === 0 ? style.light : style.main;
      ctx.globalAlpha = i % 3 === 0 ? 0.92 : 1;
      ctx.beginPath(); ctx.ellipse(bx * s, by * s, brx * s, bry * s, 0, 0, Math.PI * 2); ctx.fill();
    }
    ctx.globalAlpha = 1;
    // Верхние блики.
    ctx.fillStyle = style.light;
    for (let i = 0; i < blobs.length; i++) {
      if (i === 0 || i === 1) continue;
      const [bx, by, brx, bry] = blobs[i];
      ctx.globalAlpha = 0.72;
      ctx.beginPath();
      ctx.ellipse((bx - brx * 0.22) * s, (by - bry * 0.3) * s, brx * 0.58 * s, bry * 0.48 * s, -0.32, 0, Math.PI * 2);
      ctx.fill();
    }
    // Яркие мазки.
    ctx.globalAlpha = 0.85;
    ctx.fillStyle = style.extra;
    for (let i = 2; i < blobs.length; i += 2) {
      const [bx, by, brx, bry] = blobs[i];
      ctx.beginPath();
      ctx.ellipse((bx - brx * 0.35) * s, (by - bry * 0.42) * s, brx * 0.25 * s, bry * 0.18 * s, -0.5, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    // Акценты по типу.
    if (tree.type === "blossom") {
      ctx.fillStyle = style.accent;
      for (let i = 0; i < 9; i++) {
        const a = tree.sway + i * 2.4, rr = 24 + (i % 5) * 7;
        ctx.beginPath();
        ctx.arc((Math.cos(a) * rr - 4) * s, (-105 + Math.sin(a) * rr * 0.6) * s, (1.5 + (i % 3) * 0.5) * s, 0, Math.PI * 2);
        ctx.fill();
      }
    } else if (tree.type === "twilight") {
      ctx.fillStyle = style.extra;
      for (let i = 0; i < 7; i++) {
        const a = tree.sway * 2 + i * 1.8;
        ctx.globalAlpha = 0.75;
        ctx.beginPath(); ctx.arc((Math.cos(a) * (18 + i * 3)) * s, (-110 + Math.sin(a) * 18) * s, 2.2 * s, 0, Math.PI * 2); ctx.fill();
      }
      ctx.globalAlpha = 1;
    } else if (tree.type === "ember") {
      ctx.fillStyle = style.extra;
      ctx.globalAlpha = 0.9;
      for (let i = 0; i < 5; i++) {
        const a = tree.sway * 3 + i * 1.7;
        ctx.beginPath(); ctx.arc((Math.cos(a) * (16 + i * 4)) * s, (-110 + Math.sin(a) * 20 + i * 2) * s, (1.5 + (i % 2)) * s, 0, Math.PI * 2); ctx.fill();
      }
      ctx.globalAlpha = 1;
    } else if (tree.type === "astral") {
      ctx.globalCompositeOperation = "lighter";
      ctx.globalAlpha = 0.38;
      ctx.fillStyle = style.light;
      ctx.beginPath(); ctx.arc(0, -112 * s, 58 * s, 0, Math.PI * 2); ctx.fill();
      ctx.globalCompositeOperation = "source-over";
      ctx.globalAlpha = 1;
    } else if (tree.type === "dawnOak") {
      ctx.fillStyle = style.accent;
      for (let i = 0; i < 6; i++) {
        const a = tree.sway + i * 2.1;
        ctx.globalAlpha = 0.75;
        ctx.beginPath(); ctx.arc(Math.cos(a) * 28 * s, (-112 + Math.sin(a) * 22) * s, 2.1 * s, 0, Math.PI * 2); ctx.fill();
      }
      ctx.globalAlpha = 1;
    }

    // Трава у корней.
    this._drawRootGrass(ctx, tree, time, s, style);
    ctx.restore();
  }

  _drawRootGrass(ctx, tree, time, s, style) {
    ctx.strokeStyle = "rgba(32,73,42,0.65)";
    ctx.lineWidth = 1.7 * s;
    ctx.lineCap = "round";
    for (let i = 0; i < 5; i++) {
      const a = tree.sway * 3 + i * 1.3;
      const ox = (i - 2) * 10 * s;
      const len = (7 + (i % 3) * 3) * s;
      ctx.beginPath();
      ctx.moveTo(ox, 2 * s);
      ctx.quadraticCurveTo(ox + Math.sin(time * 1.2 + a) * 3, -len * 0.5, ox + 4 + Math.sin(time + a) * 4, -len);
      ctx.stroke();
    }
  }

  _drawPine(ctx, style, s, sway, tree, time) {
    ctx.rotate(sway * 0.65);
    // Ствол.
    ctx.beginPath();
    ctx.moveTo(-7 * s, 0); ctx.lineTo(-4 * s, -52 * s); ctx.lineTo(4 * s, -52 * s); ctx.lineTo(9 * s, 0);
    ctx.closePath(); ctx.fillStyle = style.bark; ctx.strokeStyle = style.barkDark; ctx.lineWidth = 2.2 * s; ctx.fill(); ctx.stroke();
    // Ярусы.
    const tiers = [
      [0, -45, 59, 58], [2, -83, 49, 57], [-2, -117, 39, 52], [0, -146, 28, 44],
    ];
    for (let pass = 0; pass < 2; pass++) {
      for (let i = 0; i < tiers.length; i++) {
        const [cx, cy, hw, hh] = tiers[i];
        const grow = pass === 0 ? 3.2 : 0;
        ctx.beginPath();
        ctx.moveTo((cx) * s, (cy - hh) * s - grow);
        ctx.lineTo((cx - hw) * s - grow, (cy - 2) * s);
        ctx.quadraticCurveTo(cx * s, (cy + 11) * s, (cx + hw) * s + grow, (cy - 2) * s);
        ctx.closePath();
        ctx.fillStyle = pass === 0 ? style.dark : (i % 2 ? style.light : style.main);
        ctx.fill();
      }
    }
    // Снег на лапах.
    for (let i = 0; i < tiers.length; i++) {
      const [cx, cy, hw, hh] = tiers[i];
      ctx.fillStyle = style.extra;
      ctx.globalAlpha = 0.88;
      ctx.beginPath();
      ctx.moveTo(cx * s, (cy - hh + 3) * s);
      ctx.lineTo((cx - hw * 0.56) * s, (cy - hh * 0.28) * s);
      ctx.quadraticCurveTo((cx - hw * 0.2) * s, (cy - hh * 0.38) * s, cx * s, (cy - hh * 0.52) * s);
      ctx.quadraticCurveTo((cx + hw * 0.3) * s, (cy - hh * 0.34) * s, (cx + hw * 0.6) * s, (cy - hh * 0.3) * s);
      ctx.closePath(); ctx.fill();
    }
    ctx.globalAlpha = 1;
    // Блики-иголки.
    ctx.strokeStyle = style.extra; ctx.globalAlpha = 0.24; ctx.lineWidth = 1.4 * s;
    for (let i = 0; i < 8; i++) {
      const yy = (-48 - i * 13) * s, xx = (Math.sin(tree.sway + i * 2.3) * 30 - 20) * s;
      ctx.beginPath(); ctx.moveTo(xx, yy); ctx.lineTo(xx - 7 * s, yy + 9 * s); ctx.stroke();
    }
    ctx.globalAlpha = 1;
    this._drawRootGrass(ctx, tree, time, s * 0.9, style);
  }

  _drawMushroom(ctx, style, s, sway) {
    ctx.rotate(sway * 0.25);
    // Ножка.
    ctx.beginPath();
    ctx.moveTo(-11 * s, 0); ctx.quadraticCurveTo(-8 * s, -35 * s, -6 * s, -60 * s);
    ctx.lineTo(8 * s, -60 * s); ctx.quadraticCurveTo(11 * s, -30 * s, 17 * s, 0);
    ctx.closePath(); ctx.fillStyle = style.bark; ctx.strokeStyle = style.barkDark; ctx.lineWidth = 2.4 * s; ctx.fill(); ctx.stroke();
    // Шляпка.
    ctx.beginPath();
    ctx.moveTo(-68 * s, -64 * s);
    ctx.quadraticCurveTo(-62 * s, -138 * s, 3 * s, -150 * s);
    ctx.quadraticCurveTo(68 * s, -140 * s, 72 * s, -66 * s);
    ctx.quadraticCurveTo(2 * s, -42 * s, -68 * s, -64 * s);
    ctx.closePath();
    ctx.fillStyle = style.dark; ctx.strokeStyle = style.dark; ctx.lineWidth = 5 * s; ctx.fill(); ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(-60 * s, -69 * s);
    ctx.quadraticCurveTo(-55 * s, -132 * s, 3 * s, -143 * s);
    ctx.quadraticCurveTo(60 * s, -134 * s, 64 * s, -71 * s);
    ctx.quadraticCurveTo(2 * s, -50 * s, -60 * s, -69 * s);
    ctx.closePath();
    ctx.fillStyle = style.main; ctx.fill();
    ctx.fillStyle = style.light; ctx.globalAlpha = 0.72;
    ctx.beginPath(); ctx.ellipse(-22 * s, -112 * s, 30 * s, 17 * s, -0.3, 0, Math.PI * 2); ctx.fill();
    ctx.globalAlpha = 1;
    // Светящиеся пятна.
    ctx.fillStyle = style.extra;
    for (const [px, py, pr] of [[-32, -94, 7], [22, -108, 9], [38, -81, 5], [-4, -70, 4], [-52, -76, 3.5]]) {
      ctx.beginPath(); ctx.arc(px * s, py * s, pr * s, 0, Math.PI * 2); ctx.fill();
    }
    ctx.globalCompositeOperation = "lighter"; ctx.globalAlpha = 0.28;
    ctx.beginPath(); ctx.ellipse(0, -97 * s, 55 * s, 39 * s, 0, 0, Math.PI * 2); ctx.fillStyle = style.light; ctx.fill();
    ctx.globalCompositeOperation = "source-over"; ctx.globalAlpha = 1;
    // Трава.
    ctx.strokeStyle = "rgba(35,80,58,0.7)"; ctx.lineWidth = 1.8 * s; ctx.lineCap = "round";
    for (let i = 0; i < 4; i++) {
      ctx.beginPath(); ctx.moveTo((i - 2) * 10 * s, 2 * s);
      ctx.quadraticCurveTo((i - 2) * 10 * s + 4, -7 * s, (i - 2) * 10 * s + 2, -13 * s); ctx.stroke();
    }
  }

  /* ---------- Карта ---------- */

  _buildMap(size) {
    const terrain = this.terrain;
    const canvas = makeCanvas(size, size);
    const ctx = canvas.getContext("2d");
    const img = ctx.createImageData(size, size);
    const data = img.data;
    const scale = WORLD_SIZE / size;
    for (let py = 0; py < size; py++) {
      for (let px = 0; px < size; px++) {
        const x = (px + 0.5) * scale, y = (py + 0.5) * scale;
        const h = terrain.heightAt(x, y);
        let c;
        if (h < SEA_LEVEL) {
          const depth = clamp((SEA_LEVEL - h) / 0.22, 0, 1);
          c = mixRgb([72, 150, 178], [14, 46, 96], depth);
          c[0] += 4; c[1] += 5; c[2] += 6;
        } else {
          const w = terrain.weightsAt(x, y);
          let low = [0, 0, 0], high = [0, 0, 0], rock = [0, 0, 0];
          for (const reg of REGIONS) {
            const ww = w[reg.id] || 0;
            low[0] += reg.colors.low[0] * ww; low[1] += reg.colors.low[1] * ww; low[2] += reg.colors.low[2] * ww;
            high[0] += reg.colors.high[0] * ww; high[1] += reg.colors.high[1] * ww; high[2] += reg.colors.high[2] * ww;
            rock[0] += reg.colors.rock[0] * ww; rock[1] += reg.colors.rock[1] * ww; rock[2] += reg.colors.rock[2] * ww;
          }
          const t = smoothstep(0.42, 0.95, h);
          c = mixRgb(low, high, t);
          const rocky = smoothstep(0.62, 0.9, h);
          c = mixRgb(c, rock, rocky * 0.55);
          if (h < SEA_LEVEL + 0.035) c = mixRgb(c, [205, 192, 146], 0.6);
          // Лёгкая фактура, чтобы карта не была плоской.
          const n = hash2(px, py, 71) * 7 - 3.5;
          c = [clamp(c[0] + n, 0, 255), clamp(c[1] + n, 0, 255), clamp(c[2] + n, 0, 255)];
        }
        const i = (py * size + px) * 4;
        data[i] = c[0]; data[i + 1] = c[1]; data[i + 2] = c[2]; data[i + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);
    // Дороги на карте.
    const sc = size / WORLD_SIZE;
    ctx.save();
    ctx.lineCap = "round"; ctx.lineJoin = "round";
    for (const path of terrain.paths) {
      ctx.beginPath();
      path.samples.forEach((p, i) => { if (i === 0) ctx.moveTo(p.x * sc, p.y * sc); else ctx.lineTo(p.x * sc, p.y * sc); });
      ctx.strokeStyle = "rgba(35,25,18,0.42)"; ctx.lineWidth = 2.6; ctx.stroke();
      ctx.strokeStyle = "rgba(238,214,165,0.55)"; ctx.lineWidth = 1.25; ctx.stroke();
    }
    // Мягкая виньетка.
    const vg = ctx.createRadialGradient(size / 2, size / 2, size * 0.34, size / 2, size / 2, size * 0.72);
    vg.addColorStop(0, "rgba(0,0,0,0)"); vg.addColorStop(1, "rgba(3,6,18,0.42)");
    ctx.fillStyle = vg; ctx.fillRect(0, 0, size, size);
    ctx.restore();
    return canvas;
  }

  _buildCloudShadow() {
    const c = makeCanvas(480, 220);
    const ctx = c.getContext("2d");
    for (const [x, y, rx, ry, a] of [[180, 110, 150, 62, 0.5], [290, 100, 130, 55, 0.42], [380, 130, 90, 40, 0.35], [95, 132, 80, 34, 0.34]]) {
      const g = ctx.createRadialGradient(x, y, 8, x, y, rx);
      g.addColorStop(0, "rgba(11,20,38," + a + ")");
      g.addColorStop(0.55, "rgba(11,20,38," + a * 0.55 + ")");
      g.addColorStop(1, "rgba(11,20,38,0)");
      ctx.save(); ctx.translate(x, y); ctx.scale(1, ry / rx); ctx.translate(-x, -y);
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, rx, 0, Math.PI * 2); ctx.fill(); ctx.restore();
    }
    return c;
  }

  drawCloudShadows(ctx, w, h, camera, time) {
    ctx.save();
    ctx.globalAlpha = 0.38;
    const cw = this.cloudCanvas.width, ch = this.cloudCanvas.height;
    const clouds = [
      [0.1, 0.12, 1.25, 0.052, 0.0], [0.58, 0.2, 1.05, 0.04, 2.4], [0.86, 0.62, 1.35, 0.06, 4.1],
      [0.32, 0.74, 1.1, 0.043, 1.3], [0.5, 0.46, 0.8, 0.03, 5.2],
    ];
    for (const [fx, fy, scale, speed, phase] of clouds) {
      const drift = (time * speed + phase) % 1.3;
      const sx = ((fx + drift) % 1.35 - 0.12) * w;
      const sy = (fy + Math.sin(time * 0.02 + phase) * 0.03) * h;
      const dw = cw * scale * Math.min(1.7, w / 1200 + 0.4);
      const dh = ch * scale * Math.min(1.7, w / 1200 + 0.4);
      ctx.drawImage(this.cloudCanvas, sx - dw / 2, sy - dh / 2, dw, dh);
    }
    ctx.restore();
  }

  /** Крупные подписи регионов на большой карте. */
  drawRegionLabels(ctx, mapRect) {
    const { x, y, size } = mapRect;
    const k = size / WORLD_SIZE;
    ctx.save();
    ctx.textAlign = "center"; ctx.textBaseline = "middle";
    ctx.font = "600 " + Math.max(11, size * 0.022) + "px 'Palatino Linotype', Georgia, serif";
    for (const r of REGIONS) {
      const px = x + r.x * k, py = y + r.y * k;
      const w = ctx.measureText(r.name).width;
      ctx.fillStyle = "rgba(5,9,20,0.55)";
      ctx.beginPath();
      const pad = 8, hh = Math.max(18, size * 0.032);
      ctx.roundRect(px - w / 2 - pad, py - hh / 2, w + pad * 2, hh, 8);
      ctx.fill();
      ctx.fillStyle = "rgba(255,241,208,0.92)";
      ctx.fillText(r.name, px, py + 1);
    }
    ctx.restore();
  }
}

export { Terrain, WORLD };
