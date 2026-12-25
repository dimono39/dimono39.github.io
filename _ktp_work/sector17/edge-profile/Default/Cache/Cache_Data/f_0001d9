/* ============================================================
   СЕКТОР 17: Эхо Гелиоса — мир.
   Процедурная изометрическая Зона: 320×320 тайлов, 8 регионов,
   дороги, реки, лес, 25 POI, коллизии, укрытия, аномальные поля.
   ============================================================ */

import {
  TILE_W, TILE_H, ISO_X, ISO_Y, WORLD_SIZE, CHUNK_SIZE,
  clamp, clamp01, dist, dist2, distToSegment, hash2, hash2i, fbm, valueNoise,
  mulberry32, hashString, pick, randRange, chance, lerp, smoothstep, TAU,
} from "./core.js";
import { REGIONS, POIS, NPCS } from "./data.js";

export const TERRAIN = {
  GRASS: 0, FOREST: 1, DIRT: 2, GRAVEL: 3, ASPHALT: 4, CONCRETE: 5,
  WATER: 6, SWAMP: 7, MUD: 8, ROCK: 9, ASH: 10, CRACKED: 11, BRIDGE: 12,
};

export const TILE_LABEL = {
  0: "трава", 1: "лес", 2: "земля", 3: "гравий", 4: "асфальт", 5: "бетон",
  6: "вода", 7: "топь", 8: "грязь", 9: "камень", 10: "пепел", 11: "трещины", 12: "мост",
};

/** Палитры земли по регионам. */
const PALETTES = {
  green_scar: { grass: ["#617746", "#6b814d", "#586e40"], forest: ["#435a37", "#4b633c"], dirt: ["#6f6048", "#7a6a50"], gravel: ["#777567", "#6d6b5e"], concrete: ["#797a70", "#6e6f66"], asphalt: ["#444846", "#4c504d"], water: ["#263e3d", "#2d4846"], swamp: ["#4a5842", "#43513c"], mud: ["#5e5340", "#665a45"], rock: ["#71746a", "#676a60"], ash: ["#66655b", "#5c5b52"], cracked: ["#5c574e", "#524e46"] },
  dead_marsh: { grass: ["#586548", "#4f5c42"], forest: ["#3f4f3a", "#394834"], dirt: ["#635845", "#6b604a"], gravel: ["#6c6a5d", "#625f54"], concrete: ["#6d6f65", "#63655c"], asphalt: ["#3f4441", "#454a46"], water: ["#203534", "#274240"], swamp: ["#44513e", "#4c5a43"], mud: ["#574d3a", "#5f543f"], rock: ["#64685e", "#5a5e55"], ash: ["#5c5c54", "#54544c"], cracked: ["#504c44", "#47433c"] },
  voshod: { grass: ["#667348", "#5f6c44"], forest: ["#47573b", "#3f4f35"], dirt: ["#77644a", "#816d50"], gravel: ["#7a7768", "#706d60"], concrete: ["#7e7f74", "#717268"], asphalt: ["#444745", "#4b4e4b"], water: ["#263c3b", "#2d4644"], swamp: ["#4d5842", "#46513c"], mud: ["#645641", "#6c5d46"], rock: ["#70736a", "#666960"], ash: ["#68675e", "#5e5d55"], cracked: ["#5d574d", "#544f46"] },
  north_ridge: { grass: ["#5e6c4b", "#566346"], forest: ["#43513a", "#3b4934"], dirt: ["#6d604b", "#776a52"], gravel: ["#807e70", "#767467"], concrete: ["#7c7f75", "#70736a"], asphalt: ["#454947", "#4c514e"], water: ["#28403f", "#2f4b48"], swamp: ["#4b5540", "#434d3a"], mud: ["#5f5542", "#675c47"], rock: ["#7d8176", "#73776c"], ash: ["#6a6960", "#606057"], cracked: ["#5d584f", "#534e46"] },
  red_forest: { grass: ["#6c7345", "#626a40"], forest: ["#5a4e36", "#63563b"], dirt: ["#755f45", "#7e684c"], gravel: ["#7b7565", "#716c5d"], concrete: ["#78796f", "#6d6e64"], asphalt: ["#444745", "#4b4e4b"], water: ["#263e3c", "#2d4845"], swamp: ["#4a5540", "#424d3b"], mud: ["#615440", "#695b46"], rock: ["#707069", "#66665f"], ash: ["#68635a", "#5f5a52"], cracked: ["#5b554c", "#524c44"] },
  quiet_7: { grass: ["#5f6c46", "#576440"], forest: ["#46533a", "#3f4b35"], dirt: ["#6d614c", "#776a53"], gravel: ["#77766a", "#6c6b60"], concrete: ["#7d7f78", "#72746d"], asphalt: ["#444846", "#4c504d"], water: ["#263c3b", "#2d4644"], swamp: ["#4a5540", "#424d3b"], mud: ["#5d5341", "#655b47"], rock: ["#70736a", "#666960"], ash: ["#66655e", "#5d5c55"], cracked: ["#5c574f", "#534e46"] },
  ash_rift: { grass: ["#5d5a48", "#555243"], forest: ["#494535", "#403d2f"], dirt: ["#655a48", "#6e6250"], gravel: ["#6d675d", "#635d54"], concrete: ["#6a6a64", "#5f5f59"], asphalt: ["#3e403e", "#454745"], water: ["#263535", "#2c3d3c"], swamp: ["#47483b", "#3f4034"], mud: ["#574d3e", "#5e5445"], rock: ["#66625c", "#5c5852"], ash: ["#5f5b54", "#55514b"], cracked: ["#514b44", "#48433d"] },
  helios: { grass: ["#56594a", "#4e5143"], forest: ["#434436", "#3b3c30"], dirt: ["#5e5749", "#665f50"], gravel: ["#6b6960", "#615f57"], concrete: ["#71736e", "#666863"], asphalt: ["#3e4140", "#454847"], water: ["#243436", "#2a3c3d"], swamp: ["#45473c", "#3d3f35"], mud: ["#554e42", "#5c5548"], rock: ["#65645f", "#5b5a56"], ash: ["#5c5a56", "#53514e"], cracked: ["#4f4b46", "#46423e"] },
};

const RIVER = [[58, 168], [68, 176], [78, 182], [88, 190], [96, 202], [104, 212], [112, 224], [120, 240], [124, 258], [121, 276], [112, 294], [108, 306], [108, 320]];
const POND_A = { x: 201, y: 224, r: 7.5 };
const POND_B = { x: 61, y: 240, r: 5 };

/** Дороги: kind = road | trail; точки — id POI или [x,y]. */
const ROAD_DEFS = [
  { kind: "road", pts: ["base_rubezh", [58, 256], [66, 250], [74, 244], [84, 236], [92, 226], "anomaly_marsh", [98, 198], [98, 184], [99, 174], [100, 166], "voshod", [92, 158.5], [86, 158], [85, 146], [83, 128], [81, 106], "granite", "camp_north", "camp_helios", "helios"] },
  { kind: "road", pts: ["base_rubezh", [60, 266], [78, 270], [100, 268], [120, 262], [136, 244], "camp_road", [160, 206], [164, 190], "radio", "forester", [206, 184], [216, 172], "quiet", "institute"] },
  { kind: "road", pts: ["voshod", [106, 158.5], [114, 158], [122, 154], "anomaly_electro", [134, 164], [142, 182], [154, 198], "camp_road"] },
  { kind: "road", pts: ["quiet", "cemetery", "anomaly_ash", "camp_ash", "helios"] },
  { kind: "road", pts: ["base_rubezh", "farm"] },
  { kind: "road", pts: ["radio", [160, 190], "crash"] },
  { kind: "road", pts: ["voshod", [116, 176], [130, 194], "crash"] },
  { kind: "trail", pts: ["dry_log", "anomaly_marsh"] },
  { kind: "trail", pts: ["forester", "anomaly_witch"] },
  { kind: "trail", pts: ["quiet", [206, 146], "cemetery"] },
  { kind: "trail", pts: ["camp_helios", [146, 68], "helios"] },
  { kind: "trail", pts: ["anomaly_green", [64, 236], "base_rubezh"] },
];

const ROAD_HALF = 1.28;
const TRAIL_HALF = 0.72;

const worldSeedBase = 0x51c70a;

function clampWorld(v) { return clamp(v, 0, WORLD_SIZE - 1); }

/* ============================================================
   Мир
   ============================================================ */

export class World {
  constructor(seed = 2027) {
    this.seed = seed >>> 0;
    this.rng = mulberry32(hashString(`sector17:${this.seed}`) ^ worldSeedBase);
    this.regionById = Object.fromEntries(REGIONS.map((r) => [r.id, r]));
    this.poiById = Object.fromEntries(POIS.map((p) => [p.id, p]));
    this.regions = REGIONS;
    this.pois = POIS;

    this.terrain = new Uint8Array(WORLD_SIZE * WORLD_SIZE);
    this.regionGrid = new Uint8Array(WORLD_SIZE * WORLD_SIZE);
    this.roadMask = new Uint8Array(WORLD_SIZE * WORLD_SIZE); // 1 road, 2 trail
    this.bridgeMask = new Uint8Array(WORLD_SIZE * WORLD_SIZE);
    this.waterMask = new Uint8Array(WORLD_SIZE * WORLD_SIZE);

    this.objects = [];
    this.floors = [];
    this.colliders = [];
    this.colliderGrid = new Map();
    this.chunkObjects = new Map();
    this.chunkCache = new Map();
    this.chunkOrder = [];
    this.chunkMax = 42;

    this.shelters = [];
    this.safeZones = [];
    this.lights = [];
    this.npcSpawns = [];
    this.campfires = [];
    this.containersInit = [];
    this.consoles = [];
    this.herbs = [];
    this.anomalyFields = [];
    this.enemyGroups = [];
    this.labels = [];
    this.spawn = { x: 53.5, y: 260.5 };
    this.roadPaths = [];
    this.roadPoints = [];
    this.usedIds = new Set();

    this.generate();
  }

  /* ---------------- базовая генерация ---------------- */

  generate() {
    this.computeRoadPaths();
    this.generateTerrain();
    this.buildWorldObjects();
    this.placeNature();
    this.buildAmbientLoot();
    this.finalize();
  }

  computeRoadPaths() {
    for (const def of ROAD_DEFS) {
      const pts = [];
      for (const p of def.pts) {
        if (typeof p === "string") {
          const poi = this.poiById[p];
          if (poi) pts.push([poi.x, poi.y]);
        } else if (Array.isArray(p)) {
          pts.push([p[0], p[1]]);
        }
      }
      this.roadPaths.push({ kind: def.kind, pts });
      for (let i = 0; i < pts.length - 1; i++) {
        this.roadPoints.push({ x1: pts[i][0], y1: pts[i][1], x2: pts[i + 1][0], y2: pts[i + 1][1], kind: def.kind });
      }
    }
  }

  regionIndexAt(x, y) {
    // Взвешенный Вороной с шумом; возле POI — регион POI.
    let best = 0, bestD = Infinity;
    for (let i = 0; i < REGIONS.length; i++) {
      const r = REGIONS[i];
      const c = r.center || { x: r.x || 0, y: r.y || 0 };
      const d = dist2(x, y, c.x, c.y);
      if (d < bestD) { bestD = d; best = i; }
    }
    return best;
  }

  generateTerrain() {
    const N = WORLD_SIZE;
    const warp = 26;
    // Поля расстояний до дорог/реки.
    const roadD = new Float32Array(N * N).fill(99);
    const trailD = new Float32Array(N * N).fill(99);
    for (const rp of this.roadPoints) {
      const half = rp.kind === "trail" ? TRAIL_HALF : ROAD_HALF;
      const pad = Math.ceil(half + 4);
      const minX = Math.max(0, Math.floor(Math.min(rp.x1, rp.x2) - pad));
      const maxX = Math.min(N - 1, Math.ceil(Math.max(rp.x1, rp.x2) + pad));
      const minY = Math.max(0, Math.floor(Math.min(rp.y1, rp.y2) - pad));
      const maxY = Math.min(N - 1, Math.ceil(Math.max(rp.y1, rp.y2) + pad));
      for (let y = minY; y <= maxY; y++) {
        for (let x = minX; x <= maxX; x++) {
          const d = distToSegment(x + 0.5, y + 0.5, rp.x1, rp.y1, rp.x2, rp.y2);
          if (d <= half + 4) {
            const idx = y * N + x;
            if (rp.kind === "trail") {
              if (d < trailD[idx]) trailD[idx] = d;
            } else if (d < roadD[idx]) roadD[idx] = d;
          }
        }
      }
    }
    // POI: регион и тип земли вокруг.
    const poiField = new Array(N * N).fill(null);
    for (const poi of POIS) {
      const R = (poi.radius || 8) + 5;
      const x0 = Math.max(0, Math.floor(poi.x - R));
      const x1 = Math.min(N - 1, Math.ceil(poi.x + R));
      const y0 = Math.max(0, Math.floor(poi.y - R));
      const y1 = Math.min(N - 1, Math.ceil(poi.y + R));
      for (let y = y0; y <= y1; y++) {
        for (let x = x0; x <= x1; x++) {
          const d = dist(x + 0.5, y + 0.5, poi.x, poi.y);
          const lim = (poi.radius || 8) + 3;
          if (d <= lim) {
            const idx = y * N + x;
            if (!poiField[idx] || d < poiField[idx].d) poiField[idx] = { poi, d };
          }
        }
      }
    }

    for (let y = 0; y < N; y++) {
      for (let x = 0; x < N; x++) {
        const idx = y * N + x;
        const pf = poiField[idx];
        // Регион: у POI — родной, иначе Вороной с искажением.
        let ri;
        if (pf && pf.d < (pf.poi.radius || 8) + 2.5) {
          ri = REGIONS.findIndex((r) => r.id === pf.poi.region);
          if (ri < 0) ri = 0;
        } else {
          const wx = x + (fbm(x * 0.021, y * 0.021, 3, 11) - 0.5) * warp;
          const wy = y + (fbm(x * 0.021 + 41, y * 0.021 + 17, 3, 29) - 0.5) * warp;
          ri = 0;
          let bd = Infinity;
          for (let i = 0; i < REGIONS.length; i++) {
            const c = REGIONS[i].center || { x: 0, y: 0 };
            const d = dist2(wx, wy, c.x, c.y);
            if (d < bd) { bd = d; ri = i; }
          }
        }
        this.regionGrid[idx] = ri;
        const region = REGIONS[ri];
        const rn = fbm(x * 0.048, y * 0.048, 3, 31 + ri * 7);
        const rn2 = valueNoise(x * 0.19, y * 0.19, 53 + ri * 3);
        const rn3 = valueNoise(x * 0.07 + 30, y * 0.07 + 12, 71 + ri);
        let type = TERRAIN.GRASS;

        switch (region.id) {
          case "green_scar":
            type = rn < 0.36 ? TERRAIN.DIRT : rn > 0.61 ? TERRAIN.FOREST : TERRAIN.GRASS;
            if (rn > 0.74) type = TERRAIN.GRASS;
            break;
          case "dead_marsh":
            type = rn < 0.38 ? TERRAIN.SWAMP : rn < 0.58 ? TERRAIN.MUD : rn > 0.68 ? TERRAIN.WATER : TERRAIN.SWAMP;
            if (rn > 0.82) type = TERRAIN.WATER;
            break;
          case "voshod":
            type = rn < 0.3 ? TERRAIN.CONCRETE : rn < 0.5 ? TERRAIN.GRAVEL : rn < 0.68 ? TERRAIN.DIRT : rn < 0.84 ? TERRAIN.GRASS : TERRAIN.FOREST;
            break;
          case "north_ridge":
            type = rn < 0.32 ? TERRAIN.ROCK : rn < 0.52 ? TERRAIN.GRASS : rn < 0.7 ? TERRAIN.DIRT : rn < 0.86 ? TERRAIN.FOREST : TERRAIN.ROCK;
            break;
          case "red_forest":
            type = rn < 0.16 ? TERRAIN.DIRT : rn < 0.42 ? TERRAIN.GRASS : TERRAIN.FOREST;
            if (rn > 0.8) type = TERRAIN.FOREST;
            break;
          case "quiet_7":
            type = rn < 0.28 ? TERRAIN.ASPHALT : rn < 0.47 ? TERRAIN.CONCRETE : rn < 0.62 ? TERRAIN.DIRT : rn < 0.82 ? TERRAIN.GRASS : TERRAIN.FOREST;
            break;
          case "ash_rift":
            type = rn < 0.3 ? TERRAIN.CRACKED : rn < 0.58 ? TERRAIN.ASH : rn < 0.76 ? TERRAIN.ROCK : rn < 0.9 ? TERRAIN.DIRT : TERRAIN.ASH;
            break;
          case "helios":
            type = rn < 0.36 ? TERRAIN.CONCRETE : rn < 0.6 ? TERRAIN.ASH : rn < 0.78 ? TERRAIN.ROCK : rn < 0.9 ? TERRAIN.DIRT : TERRAIN.CRACKED;
            break;
        }
        // Пятна вокруг POI.
        if (pf) {
          const R = pf.poi.radius || 8;
          const t = clamp01(1 - pf.d / (R + 3));
          if (pf.poi.type === "base") {
            if (pf.d < R + 2.5) type = rn2 > 0.5 ? TERRAIN.CONCRETE : TERRAIN.DIRT;
            if (pf.d < R - 0.8) type = rn2 > 0.35 ? TERRAIN.CONCRETE : TERRAIN.ASPHALT;
          } else if (pf.poi.type === "industrial") {
            if (pf.d < R + 2) type = rn2 > 0.58 ? TERRAIN.CONCRETE : rn2 > 0.3 ? TERRAIN.DIRT : TERRAIN.GRAVEL;
            if (pf.d < R - 2) type = rn2 > 0.45 ? TERRAIN.CONCRETE : TERRAIN.ASPHALT;
          } else if (pf.poi.type === "town") {
            if (pf.d < R + 2) type = rn2 > 0.5 ? TERRAIN.ASPHALT : rn2 > 0.25 ? TERRAIN.CONCRETE : TERRAIN.DIRT;
          } else if (pf.poi.type === "final") {
            if (pf.d < R + 2) type = rn2 > 0.55 ? TERRAIN.CONCRETE : rn2 > 0.3 ? TERRAIN.ASH : TERRAIN.GRAVEL;
            if (pf.d < R - 2) type = TERRAIN.CONCRETE;
          } else if (pf.poi.type === "camp") {
            if (pf.d < R + 1) type = rn2 > 0.45 ? TERRAIN.DIRT : TERRAIN.GRASS;
          } else if (pf.poi.type === "ruin" || pf.poi.type === "radio" || pf.poi.type === "landmark") {
            if (pf.d < R + 1) type = rn2 > 0.5 ? TERRAIN.DIRT : rn2 > 0.25 ? TERRAIN.CONCRETE : TERRAIN.GRASS;
          } else if (pf.poi.type === "anomaly") {
            if (pf.d < R + 1) type = rn2 > 0.55 ? TERRAIN.DIRT : type;
          }
          if (t > 0 && (type === TERRAIN.WATER)) type = TERRAIN.MUD;
        }

        // Вода: река, пруды, болото.
        let isWater = false;
        let dRiver = 99;
        for (let i = 0; i < RIVER.length - 1; i++) {
          const d = distToSegment(x + 0.5, y + 0.5, RIVER[i][0], RIVER[i][1], RIVER[i + 1][0], RIVER[i + 1][1]);
          if (d < dRiver) dRiver = d;
        }
        const riverW = 1.8 + valueNoise(x * 0.12, y * 0.12, 91) * 1.5;
        if (dRiver < riverW) isWater = true;
        if (region.id === "dead_marsh") {
          const marshN = fbm(x * 0.065, y * 0.065, 3, 117);
          if (marshN > 0.615) isWater = true;
          if (marshN > 0.67) type = TERRAIN.WATER;
        }
        if (dist(x + 0.5, y + 0.5, POND_A.x, POND_A.y) < POND_A.r + valueNoise(x * 0.2, y * 0.2, 7) * 1.4) isWater = true;
        if (dist(x + 0.5, y + 0.5, POND_B.x, POND_B.y) < POND_B.r + valueNoise(x * 0.2, y * 0.2, 9) * 1.2) isWater = true;

        // У POI и у дорог вода не должна мешать: острова/насыпи.
        if (pf && pf.d < (pf.poi.radius || 8) + 1.6) isWater = false;
        const inRoad = roadD[idx] < ROAD_HALF + 0.25;
        const inTrail = trailD[idx] < TRAIL_HALF + 0.2;
        if (inRoad || inTrail) {
          this.roadMask[idx] = inRoad ? 1 : 2;
        }
        if (isWater) {
          this.waterMask[idx] = 1;
          type = TERRAIN.WATER;
          if (inRoad || inTrail) {
            // Мост/насыпь: проходимо.
            type = TERRAIN.BRIDGE;
            this.bridgeMask[idx] = 1;
            this.waterMask[idx] = 0;
            isWater = false;
          }
        }
        // Небольшие переходы у границ региона.
        if (!pf && type === TERRAIN.GRASS && rn3 > 0.72) type = TERRAIN.DIRT;
        this.terrain[idx] = type;
      }
    }
  }

  /* ---------------- объекты и структуры ---------------- */

  addObject(obj) {
    if (obj.id) {
      if (this.usedIds.has(obj.id)) obj.id = `${obj.id}_${this.objects.length}`;
      this.usedIds.add(obj.id);
    }
    const iso = obj.iso || "obj";
    // Группируем по чанку якоря (центр для крупных объектов).
    const ax = obj.x + (obj.w || 0) / 2;
    const ay = obj.y + (obj.h || 0) / 2;
    const cx = clamp(Math.floor(ax / CHUNK_SIZE), 0, Math.ceil(WORLD_SIZE / CHUNK_SIZE) - 1);
    const cy = clamp(Math.floor(ay / CHUNK_SIZE), 0, Math.ceil(WORLD_SIZE / CHUNK_SIZE) - 1);
    const key = cy * 100 + cx;
    obj._chunk = key;
    obj._sort = obj.sortY != null ? obj.sortY : (obj.x + (obj.w || 0) + obj.y + (obj.h || 0));
    this.objects.push(obj);
    let arr = this.chunkObjects.get(key);
    if (!arr) { arr = []; this.chunkObjects.set(key, arr); }
    arr.push(obj);
    return obj;
  }

  addCollider(x, y, w, h, opts = {}) {
    const c = {
      x, y, w, h,
      tall: opts.tall !== undefined ? opts.tall : true,
      blockSight: opts.blockSight !== undefined ? opts.blockSight : true,
      kind: opts.kind || "solid",
      tree: !!opts.tree,
      soft: !!opts.soft,
    };
    this.colliders.push(c);
    const cs = 8;
    const x0 = Math.floor(x / cs), x1 = Math.floor((x + w) / cs);
    const y0 = Math.floor(y / cs), y1 = Math.floor((y + h) / cs);
    for (let cy = y0; cy <= y1; cy++) {
      for (let cx = x0; cx <= x1; cx++) {
        const key = cy * 1000 + cx;
        let arr = this.colliderGrid.get(key);
        if (!arr) { arr = []; this.colliderGrid.set(key, arr); }
        arr.push(c);
      }
    }
    return c;
  }

  /**
   * Коробка (здание/стена/ящик/машина) в тайловых координатах.
   * x,y — северо-западный угол основания; w,h — размер; height — высота в условных единицах.
   */
  addBox(kind, x, y, w, h, height = 1, opts = {}) {
    const obj = {
      kind, x, y, w, h, height,
      style: opts.style || "concrete",
      palette: opts.palette || null,
      roof: opts.roof !== undefined ? opts.roof : height > 1.6,
      windows: opts.windows || null,
      floors: opts.floors || 0,
      label: opts.label || "",
      seed: opts.seed != null ? opts.seed : hash2i(Math.round(x * 13), Math.round(y * 17), 5),
      collider: opts.collider !== false,
      tall: opts.tall !== undefined ? opts.tall : height > 1.3,
      blockSight: opts.blockSight !== undefined ? opts.blockSight : height > 1.25,
      solid: opts.solid !== undefined ? opts.solid : true,
      glow: opts.glow || null,
      details: opts.details || null,
      dark: !!opts.dark,
    };
    this.addObject(obj);
    if (opts.collider !== false) {
      this.addCollider(x + 0.06, y + 0.06, w - 0.12, h - 0.12, {
        tall: obj.tall, blockSight: obj.blockSight, kind: opts.colliderKind || kind,
      });
    }
    return obj;
  }

  solidBuilding(x, y, w, h, height, style, opts = {}) {
    return this.addBox("building", x, y, w, h, height, { style, roof: true, collider: true, ...opts });
  }

  addWall(x, y, w, h, height = 1.15, style = "brick", opts = {}) {
    return this.addBox("wall", x, y, w, h, height, {
      style, roof: false, collider: true, tall: height > 1.05, blockSight: height > 1.05, ...opts,
    });
  }

  addFence(x, y, w, h, opts = {}) {
    return this.addBox("fence", x, y, w, h, 0.82, {
      style: opts.style || "metal", roof: false, collider: true, tall: false, blockSight: false, ...opts,
    });
  }

  addFloor(x, y, w, h, style = "concrete", opts = {}) {
    this.floors.push({ x, y, w, h, style, ...opts });
  }

  addProp(kind, x, y, opts = {}) {
    const o = { kind, x, y, w: opts.w || 0.8, h: opts.h || 0.8, height: opts.height || 0.7, style: opts.style || "metal", rotation: opts.rotation || 0, seed: opts.seed || hash2i(Math.round(x * 31), Math.round(y * 29), 9), ...opts };
    if (opts.collider) {
      this.addCollider(o.x, o.y, o.w, o.h, { tall: opts.tall !== undefined ? opts.tall : false, blockSight: opts.blockSight !== undefined ? opts.blockSight : false, kind });
    }
    this.addObject(o);
    return o;
  }

  addLight(x, y, r = 6, color = "#ffb45e", intensity = 0.8, opts = {}) {
    this.lights.push({ x, y, r, color, intensity, flicker: opts.flicker !== undefined ? opts.flicker : 0.25, phase: opts.phase || this.rng() * 10, warm: opts.warm !== false });
  }

  addShelter(x, y, r) { this.shelters.push({ x, y, r }); }
  addSafeZone(x, y, r) { this.safeZones.push({ x, y, r }); }

  addNpc(npcId, x, y) {
    this.npcSpawns.push({ npcId, x, y, poi: "" });
  }

  addCampfire(id, x, y, name, poiId = "") {
    this.campfires.push({ id, x, y, name, poiId });
    this.addProp("campfire", x - 0.55, y - 0.55, { w: 1.1, h: 1.1, height: 0.5, collider: false, sortY: x + y, seed: hash2i(x, y, 4) });
    this.addLight(x, y, 8.5, "#ffab5d", 1.05, { flicker: 0.35 });
    this.addShelter(x, y, 5.2);
    this.addSafeZone(x, y, 11);
    this.labels.push({ text: name, x, y: y - 1.2, kind: "camp" });
  }

  addContainer(id, x, y, title, items, opts = {}) {
    this.containersInit.push({ id, x, y, title, items, visual: opts.visual || "stash", poi: opts.poi || "" });
    if (opts.visual !== "none") {
      this.addProp(opts.visual || "stashbag", x - 0.35, y - 0.35, { w: 0.7, h: 0.7, height: 0.45, collider: false, style: opts.style || "canvas" });
    }
  }

  addConsole(id, x, y, label, poiId = "") {
    this.consoles.push({ id, x, y, label, poiId });
    this.addProp("console", x - 0.55, y - 0.55, { w: 1.1, h: 1.1, height: 1.05, collider: true, tall: true, blockSight: false, glow: "#7fe7ff", sortY: x + y + 0.5 });
    this.addLight(x, y, 4.5, "#7fe7ff", 0.55, { flicker: 0.12 });
  }

  /* ---------------- сборка POI ---------------- */

  buildWorldObjects() {
    this.buildBaseRubezh();
    this.buildGranite();
    this.buildVoshod();
    this.buildQuiet();
    this.buildInstitute();
    this.buildHelios();
    this.buildRadio();
    this.buildFarm();
    this.buildForester();
    this.buildDryLog();
    this.buildCrash();
    this.buildCemetery();
    this.buildCamps();
    this.buildAnomalyFields();
    this.buildRoadside();
    for (const poi of POIS) {
      if (!this.labels.some((l) => l.poiId === poi.id) && !["anomaly", "town", "final"].includes(poi.type)) {
        this.labels.push({ poiId: poi.id, text: poi.name, x: poi.x, y: poi.y, kind: poi.type });
      }
    }
  }

  buildBaseRubezh() {
    const P = this.poiById.base_rubezh;
    const cx = P.x, cy = P.y;
    this.addFloor(43.5, 255.5, 12.5, 11.5, "concrete", { seed: 31 });
    this.addFloor(44, 256, 6, 4, "wood", { seed: 32 });
    this.addFloor(50, 256, 5, 4, "metal", { seed: 33 });
    this.addFloor(42.5, 263.5, 4.5, 4, "canvas", { seed: 34 });

    // Штаб-павильон (открыт с юга).
    this.addWall(44, 256, 6, 0.24, 1.25, "wood", { roof: false });
    this.addWall(44, 256, 0.24, 4, 1.25, "wood");
    this.addWall(49.76, 256, 0.24, 2.1, 1.25, "wood");
    this.addWall(49.76, 259, 0.24, 1, 1.25, "wood");
    // Мастерская (открыта с юга).
    this.addWall(50, 256, 5, 0.24, 1.2, "metal");
    this.addWall(54.76, 256, 0.24, 4, 1.2, "metal");
    // Медпункт — палатка.
    this.addProp("tent", 43.2, 263.6, { w: 3.1, h: 2.6, height: 1.5, style: "canvas", collider: false, solid: false, sortY: 43.2 + 3.1 + 263.6 + 2.6 });
    this.addProp("tent", 44.6, 264.2, { w: 2.4, h: 2.2, height: 1.35, style: "canvas", collider: false, solid: false });

    this.addNpc("sedoy", 46.4, 258.9);
    this.addNpc("shtil", 52.2, 258.5);
    this.addNpc("pilyulya", 44.1, 265.1);
    this.addNpc("provodnik", 51.3, 265.5);

    this.addProp("table", 47.8, 257.5, { w: 1.5, h: 0.7, height: 0.55, collider: true, style: "wood", tall: false, blockSight: false });
    this.addProp("workbench", 53.7, 257.2, { w: 1.1, h: 0.75, height: 0.95, collider: true, style: "metal", tall: false, blockSight: false });
    this.addProp("crate", 45.1, 257.2, { w: 0.9, h: 0.9, height: 0.9, collider: true });
    this.addProp("crate", 46.1, 257.25, { w: 0.8, h: 0.8, height: 0.75, collider: true });
    this.addProp("barrel", 51.2, 257.2, { w: 0.7, h: 0.7, height: 0.95, collider: true });
    this.addProp("barrel", 50.5, 257.3, { w: 0.7, h: 0.7, height: 0.95, collider: true, style: "rust" });
    this.addCampfire("camp_base", 49.5, 265.3, "Костёр «Рубежа»", "base_rubezh");
    this.addProp("crate", 48.2, 266.5, { w: 0.9, h: 0.9, height: 0.85, collider: true });
    this.addContainer("base_stash", 48.65, 267.0, "Схрон «Рубежа»", [], { visual: "none", poi: "base_rubezh" });
    this.addProp("stashbox", 48.1, 266.5, { w: 1.3, h: 1.0, height: 1.05, collider: true, tall: false, blockSight: false, style: "metal", label: "Схрон" });
    this.addProp("questboard", 52.4, 267.4, { w: 1.6, h: 0.4, height: 1.7, collider: true, tall: true, blockSight: false, style: "wood" });
    this.addProp("generator", 54.6, 261.6, { w: 1.2, h: 0.9, height: 0.9, collider: true, style: "metal" });
    this.addProp("tower", 41.4, 257.2, { w: 1.6, h: 1.6, height: 5.4, collider: true, tall: true, blockSight: false, style: "wood" });
    this.addProp("lamp", 53.1, 263.3, { w: 0.4, h: 0.4, height: 3.1, collider: true, tall: false, blockSight: false, style: "metal" });
    this.addProp("lamp", 44.2, 260.0, { w: 0.4, h: 0.4, height: 3.1, collider: true, tall: false, blockSight: false, style: "metal" });
    this.addProp("lamp", 54.2, 266.2, { w: 0.4, h: 0.4, height: 3.1, collider: true, tall: false, blockSight: false, style: "metal" });
    this.addLight(53.1, 263.3, 6.5, "#ffd08a", 0.75, { flicker: 0.08 });
    this.addLight(44.2, 260, 5.5, "#ffd08a", 0.65, { flicker: 0.08 });
    this.addLight(54.2, 266.2, 6.0, "#ffd08a", 0.7, { flicker: 0.08 });
    this.addLight(47.8, 258.4, 3.6, "#ffd79a", 0.55, { flicker: 0.05 });
    this.addProp("truck", 57.8, 254.8, { w: 2.1, h: 4.6, height: 1.6, collider: true, tall: true, blockSight: true, style: "olive", rotation: 0.1, sortY: 62 });
    this.addProp("car", 54.6, 269.8, { w: 1.7, h: 3.4, height: 1.25, collider: true, tall: true, blockSight: true, style: "olive" });

    // Забор по периметру с проёмами.
    this.addFence(40.8, 253, 0.2, 15, { style: "metal" });
    this.addFence(40.8, 268, 15.2, 0.2, { style: "metal" });
    this.addFence(55.8, 263.5, 0.2, 7.5, { style: "metal" });
    this.addFence(40.8, 253, 6, 0.2, { style: "metal" });
    this.addFence(52, 253, 8, 0.2, { style: "metal" });
    for (const [x, y] of [[40.8, 253], [55.8, 253], [40.8, 268], [55.8, 268], [55.8, 263.5]]) {
      this.addProp("sandbag", x - 0.5, y - 0.45, { w: 1.1, h: 0.8, height: 0.55, collider: true, tall: false, blockSight: false, seed: hash2i(x * 7, y * 5, 3) });
    }
    this.addProp("sandbag", 54.2, 261.8, { w: 1.1, h: 0.8, height: 0.55, collider: true, tall: false, blockSight: false });
    this.addProp("flag", 46.0, 266.6, { w: 0.35, h: 0.35, height: 4.0, collider: true, tall: false, blockSight: false, style: "free" });
    this.addProp("sign", 55.6, 259.6, { w: 1.1, h: 0.3, height: 1.9, collider: true, tall: false, blockSight: false, text: "РУБЕЖ" });
    this.addProp("antenna", 43.2, 256.8, { w: 1.0, h: 1.0, height: 4.6, collider: true, tall: false, blockSight: false });
    this.addShelter(cx, cy, 12.2);
    this.addSafeZone(cx, cy, 17.5);
    this.labels.push({ poiId: "base_rubezh", text: "РУБЕЖ", x: 48, y: 255.4, kind: "base" });
    this.spawn = { x: 53.4, y: 260.6 };
    this.addFloor(50.2, 260.8, 4.8, 5.4, "asphalt", { seed: 35 });
  }

  buildGranite() {
    const P = this.poiById.granite;
    this.addFloor(72.5, 85.5, 12, 12, "concrete", { seed: 41 });
    this.solidBuilding(71.8, 84.6, 5.4, 4.1, 2.9, "bunker", { windows: 2, label: "КПП «ГРАНИТ»" });
    this.addProp("tower", 84.6, 85.2, { w: 1.7, h: 1.7, height: 6.2, collider: true, tall: true, blockSight: false, style: "metal" });
    this.addProp("tent", 73.4, 93.0, { w: 2.8, h: 2.4, height: 1.5, style: "olive", collider: false });
    this.addProp("tent", 75.0, 95.4, { w: 2.4, h: 2.1, height: 1.4, style: "olive", collider: false });
    this.addProp("crate", 77.6, 86.2, { w: 0.9, h: 0.9, height: 0.9, collider: true });
    this.addProp("crate", 78.6, 86.2, { w: 0.9, h: 0.9, height: 0.8, collider: true });
    this.addProp("barrel", 80.6, 86.6, { w: 0.7, h: 0.7, height: 0.95, collider: true });
    this.addProp("sandbag", 81.9, 92.2, { w: 1.2, h: 0.8, height: 0.55, collider: true, tall: false, blockSight: false });
    this.addProp("sandbag", 83.6, 93.6, { w: 1.2, h: 0.8, height: 0.55, collider: true, tall: false, blockSight: false });
    this.addProp("sandbag", 79.9, 94.0, { w: 1.2, h: 0.8, height: 0.55, collider: true, tall: false, blockSight: false });
    this.addCampfire("camp_granite", 82.2, 94.3, "Костёр «Гранита»", "granite");
    this.addNpc("voron", 80.3, 91.2);
    this.addProp("table", 80.9, 89.6, { w: 1.4, h: 0.7, height: 0.55, collider: true, style: "wood", tall: false, blockSight: false });
    this.addProp("flag", 74.6, 90.2, { w: 0.35, h: 0.35, height: 4.4, collider: true, tall: false, blockSight: false, style: "order" });
    this.addProp("antenna", 85.4, 88.8, { w: 1.0, h: 1.0, height: 5.2, collider: true, tall: false, blockSight: false });
    this.addProp("lamp", 78.8, 95.6, { w: 0.4, h: 0.4, height: 3.1, collider: true, tall: false, blockSight: false });
    this.addLight(78.8, 95.6, 6.0, "#ffd08a", 0.65, { flicker: 0.08 });
    this.addProp("truck", 86.4, 91.4, { w: 2.0, h: 4.4, height: 1.6, collider: true, tall: true, blockSight: true, style: "olive" });
    this.addProp("sign", 76.2, 98.2, { w: 1.2, h: 0.3, height: 1.9, collider: true, tall: false, blockSight: false, text: "ГРАНИТ" });
    // Забор с проёмами.
    this.addFence(69.8, 82.2, 0.2, 8.2, { style: "concrete" });
    this.addFence(69.8, 95.8, 8.2, 0.2, { style: "concrete" });
    this.addFence(87.2, 86.0, 0.2, 9.6, { style: "concrete" });
    this.addFence(69.8, 82.2, 8.4, 0.2, { style: "concrete" });
    this.addFence(83.0, 82.2, 4.4, 0.2, { style: "concrete" });
    this.addSafeZone(P.x, P.y + 2, 15);
    this.addShelter(80.5, 92.4, 7.2);
    this.labels.push({ poiId: "granite", text: "КПП «ГРАНИТ»", x: P.x, y: P.y - 5.4, kind: "base" });
  }

  buildVoshod() {
    const P = this.poiById.voshod;
    this.addFloor(88, 146.5, 25, 21.5, "concrete", { seed: 51 });
    this.addFloor(96, 156, 11, 11, "asphalt", { seed: 52 });
    this.solidBuilding(89, 148, 8, 5.5, 5.5, "factory", { windows: 3, floor: 1 });
    this.solidBuilding(104, 148, 6, 5, 4.6, "factory", { windows: 2 });
    this.solidBuilding(91, 162, 4, 3, 3.2, "industrial", { windows: 2 });
    this.solidBuilding(108, 152.5, 3.5, 4, 3.8, "factory", { windows: 1 });
    this.addProp("chimney", 108.2, 147.0, { w: 1.8, h: 1.8, height: 9.5, collider: true, tall: true, blockSight: false, style: "brick" });
    this.addProp("tank", 112.0, 146.8, { w: 2.0, h: 2.0, height: 3.2, collider: true, tall: true, blockSight: true, style: "rust" });
    this.addProp("tank", 113.8, 149.8, { w: 1.7, h: 1.7, height: 2.7, collider: true, tall: true, blockSight: true, style: "rust" });
    this.addProp("tower", 112.2, 143.6, { w: 1.7, h: 1.7, height: 6.6, collider: true, tall: true, blockSight: false, style: "metal" });
    this.addProp("container", 107.9, 162.8, { w: 2.4, h: 1.3, height: 1.5, collider: true, tall: true, blockSight: true, style: "rust" });
    this.addProp("container", 108.2, 164.5, { w: 2.4, h: 1.3, height: 1.45, collider: true, tall: true, blockSight: true, style: "blue" });
    this.addProp("truck", 95.4, 166.0, { w: 2.0, h: 4.2, height: 1.55, collider: true, tall: true, blockSight: true, style: "rust" });
    this.addProp("car", 97.8, 159.4, { w: 1.7, h: 3.3, height: 1.2, collider: true, tall: true, blockSight: true, style: "rust" });
    this.addProp("campfire", 105.0, 164.8, { w: 1.1, h: 1.1, height: 0.5, collider: false });
    this.addLight(105.0, 164.8, 7.5, "#ffa45a", 0.9, { flicker: 0.35 });
    this.addShelter(105.2, 164.4, 4.6);
    this.addProp("tent", 106.3, 163.2, { w: 2.5, h: 2.2, height: 1.4, collider: false, style: "syndicate" });
    this.addProp("crate", 106.8, 165.8, { w: 0.9, h: 0.9, height: 0.85, collider: true });
    this.addProp("crate", 107.7, 166.0, { w: 0.8, h: 0.8, height: 0.75, collider: true });
    this.addProp("barrel", 103.3, 166.4, { w: 0.7, h: 0.7, height: 0.95, collider: true });
    this.addProp("pole", 99.4, 148.2, { w: 0.35, h: 0.35, height: 5.0, collider: true, tall: false, blockSight: false });
    this.addProp("pipe", 104.6, 153.2, { w: 0.6, h: 1.4, height: 0.7, collider: false, blockSight: false });
    this.addProp("generator", 111.6, 158.6, { w: 1.2, h: 0.9, height: 1.0, collider: true });
    this.addProp("sign", 99.6, 169.0, { w: 1.3, h: 0.35, height: 2.1, collider: true, tall: false, blockSight: false, text: "ВОСХОД" });
    // Заборы с проёмами под дороги.
    this.addFence(87.8, 148.4, 0.2, 8.6, { style: "metal" });
    this.addFence(87.8, 160.6, 0.2, 7.6, { style: "metal" });
    this.addFence(87.8, 168.2, 7.4, 0.2, { style: "metal" });
    this.addFence(104.6, 168.2, 8.6, 0.2, { style: "metal" });
    this.addFence(113.0, 146.6, 0.2, 8.8, { style: "metal" });
    this.addFence(113.0, 160.8, 0.2, 7.6, { style: "metal" });
    this.addFence(87.8, 146.6, 0.2, 1.8, { style: "metal" });
    this.addFence(106.4, 146.6, 6.8, 0.2, { style: "metal" });
    // Лагерь Синдиката: Барон и охрана.
    this.enemyGroups.push({
      id: "voshod", name: "Синдикат на «Восходе»", triggerRadius: 34, respawn: false,
      enemies: [
      { id: "baron", x: 102.6, y: 160.2, role: "boss", tag: "baron" },
        { id: "bandit_veteran", x: 100.4, y: 162.2 },
        { id: "bandit", x: 104.2, y: 162.6 },
        { id: "bandit", x: 101.2, y: 166.2 },
        { id: "bandit", x: 97.2, y: 164.4 },
        { id: "bandit_veteran", x: 108.4, y: 160.4 },
        { id: "merc", x: 95.6, y: 159.4 },
        { id: "bandit", x: 111.4, y: 162.4 },
      ],
    });
    // Тело Клеща и тайники.
    this.addContainer("klesh_body", 93.6, 160.8, "Тело Клеща", [
      { id: "pda_klesh", qty: 1 }, { id: "ammo_9mm", qty: 12 }, { id: "bandage", qty: 1 },
    ], { visual: "body", poi: "voshod" });
    this.addContainer("voshod_cache", 106.4, 163.4, "Ящик Синдиката", [
      { id: "ammo_762", qty: 18 }, { id: "medkit", qty: 1 }, { id: "parts", qty: 2 }, { id: "scrap", qty: 2 },
    ], { visual: "crate", poi: "voshod" });
    this.addContainer("voshod_office", 92.6, 161.4, "Сейф в конторе", [
      { id: "ammo_12g", qty: 6 }, { id: "bandage", qty: 2 }, { id: "electronics", qty: 1 }, { id: "ration", qty: 1 },
    ], { visual: "crate", poi: "voshod" });
    this.addSafeZone(105.2, 164.4, 6);
    this.labels.push({ poiId: "voshod", text: "ЗАВОД «ВОСХОД»", x: P.x, y: P.y - 8.2, kind: "industrial" });
  }

  buildInstitute() {
    this.addFloor(211.6, 157, 12.5, 9.4, "concrete", { seed: 57 });
    this.solidBuilding(211.8, 156.8, 4.3, 3.1, 3.3, "lab", { windows: 2, label: "ЛАБОРАТОРИЯ «ВЕРЕС»" });
    this.addProp("tent", 220.6, 163.2, { w: 2.8, h: 2.4, height: 1.45, collider: false, style: "institute" });
    this.addCampfire("camp_institute", 222.1, 163.0, "Костёр лаборатории", "institute");
    this.addNpc("veres", 220.2, 161.5);
    this.addProp("table", 219.0, 159.4, { w: 1.5, h: 0.75, height: 0.55, collider: true, style: "metal", tall: false, blockSight: false });
    this.addProp("crate", 214.8, 161.8, { w: 0.9, h: 0.9, height: 0.9, collider: true });
    this.addProp("crate", 215.9, 162.0, { w: 0.8, h: 0.8, height: 0.8, collider: true });
    this.addProp("barrel", 223.2, 160.8, { w: 0.7, h: 0.7, height: 0.95, collider: true });
    this.addProp("antenna", 211.8, 162.0, { w: 1.0, h: 1.0, height: 5.0, collider: true, tall: false, blockSight: false });
    this.addProp("lamp", 218.4, 164.4, { w: 0.4, h: 0.4, height: 3.0, collider: true, tall: false, blockSight: false });
    this.addLight(218.4, 164.4, 6.0, "#ffd08a", 0.68, { flicker: 0.08 });
    this.addLight(211.8, 158.6, 4.2, "#7fe7ff", 0.5, { flicker: 0.12 });
    this.addContainer("institute_locker", 213.2, 160.4, "Шкаф лаборатории", [
      { id: "antirad", qty: 1 }, { id: "parts", qty: 1 }, { id: "electronics", qty: 1 },
    ], { visual: "crate", poi: "institute" });
    this.addFence(211.2, 156.2, 0.2, 7.2, { style: "concrete" });
    this.addFence(211.2, 154.8, 7.8, 0.2, { style: "concrete" });
    this.addFence(223.0, 158.8, 0.2, 6.4, { style: "concrete" });
    this.addSafeZone(219.2, 161.2, 11.5);
    this.addShelter(219.4, 162.2, 7.4);
    this.labels.push({ poiId: "institute", text: "ЛАБОРАТОРИЯ «ВЕРЕС»", x: 218, y: 155.6, kind: "base" });
  }

  buildQuiet() {
    const P = this.poiById.quiet;
    // Площади и улицы.
    this.addFloor(206, 132, 38, 36, "asphalt", { seed: 61, alpha: 0.92 });
    this.addFloor(223, 147, 7, 7, "concrete", { seed: 62 });
    // Дома.
    this.solidBuilding(216, 134, 7, 5, 7.4, "panel", { floors: 5, windows: 5, label: "ДОМ 12" });
    this.solidBuilding(226, 133, 8, 5, 8.2, "panel", { floors: 6, windows: 6, label: "ДОМ 14" });
    this.solidBuilding(237, 139, 6, 7, 7.0, "panel", { floors: 5, windows: 5, label: "ДОМ 16" });
    this.solidBuilding(237, 150, 6, 7, 6.4, "panel", { floors: 4, windows: 4, label: "ДОМ 18" });
    this.solidBuilding(208, 140, 6, 5, 5.6, "panel", { floors: 4, windows: 4, label: "ДОМ 9" });
    this.solidBuilding(218, 145, 5, 4, 6.2, "panel", { floors: 4, windows: 4, label: "ДОМ 7" });
    this.solidBuilding(212, 146, 4, 4, 4.2, "panel", { floors: 2, windows: 3, label: "ДОМ СВЯЗИ" });
    this.solidBuilding(229, 140, 6, 4, 4.4, "school", { floors: 2, windows: 4, label: "ШКОЛА №7" });
    this.solidBuilding(236, 158.2, 5.4, 5, 4.8, "hospital", { floors: 2, windows: 4, label: "ГОСПИТАЛЬ" });
    // Парадные/подъезды, руины, машины.
    this.addProp("car", 224.0, 141.4, { w: 1.7, h: 3.2, height: 1.2, collider: true, tall: true, blockSight: true, style: "rust" });
    this.addProp("bus", 226.0, 158.8, { w: 2.1, h: 5.0, height: 2.0, collider: true, tall: true, blockSight: true, style: "rust" });
    this.addProp("car", 233.4, 149.2, { w: 1.6, h: 3.2, height: 1.15, collider: true, tall: true, blockSight: true, style: "olive" });
    this.addProp("car", 209.8, 150.6, { w: 1.6, h: 3.2, height: 1.15, collider: true, tall: true, blockSight: true, style: "rust" });
    this.addProp("sandbag", 231.8, 144.8, { w: 1.2, h: 0.8, height: 0.55, collider: true, tall: false, blockSight: false });
    this.addProp("barrel", 233.2, 142.8, { w: 0.7, h: 0.7, height: 0.95, collider: true, style: "rust" });
    this.addProp("tower", 243.4, 146.8, { w: 1.5, h: 1.5, height: 5.6, collider: true, tall: true, blockSight: false, style: "metal" });
    this.addProp("lamp", 224.0, 149.8, { w: 0.4, h: 0.4, height: 3.3, collider: true, tall: false, blockSight: false });
    this.addProp("lamp", 233.8, 154.6, { w: 0.4, h: 0.4, height: 3.3, collider: true, tall: false, blockSight: false });
    this.addLight(224.0, 149.8, 6.5, "#ffd08a", 0.62, { flicker: 0.1 });
    this.addProp("sign", 223.6, 152.8, { w: 1.4, h: 0.35, height: 2.2, collider: true, tall: false, blockSight: false, text: "ТИХИЙ-7" });
    // Точки взаимодействия (эхо).
    this.addConsole("school_echo", 229.4, 144.4, "Радиоузел школы", "school");
    this.addConsole("hospital_echo", 235.0, 158.2, "Архив госпиталя", "hospital");
    this.addConsole("house_comm_echo", 216.4, 148.4, "Коммутатор дома связи", "house_comm");
    // Тайники.
    this.addContainer("school_cache", 233.2, 144.6, "Шкафчик школы", [
      { id: "bandage", qty: 2 }, { id: "medkit", qty: 1 }, { id: "ammo_9mm", qty: 16 },
    ], { visual: "crate", poi: "school" });
    this.addContainer("hospital_cache", 240.8, 163.6, "Медицинский склад", [
      { id: "medkit", qty: 2 }, { id: "antirad", qty: 2 }, { id: "bandage", qty: 2 }, { id: "energy", qty: 1 },
    ], { visual: "crate", poi: "hospital" });
    this.addContainer("house_comm_cache", 214.8, 149.2, "Ящик связиста", [
      { id: "electronics", qty: 2 }, { id: "parts", qty: 2 }, { id: "ammo_762", qty: 8 },
    ], { visual: "crate", poi: "house_comm" });
    this.addSafeZone(219.2, 161.2, 12.5);
    this.labels.push({ poiId: "quiet", text: "ТИХИЙ-7", x: P.x, y: P.y - 13, kind: "town" });
    // Группа мутантов/бандитов в городе (не у лаборатории).
    this.enemyGroups.push({
      id: "quiet", name: "Обитатели «Тихого-7»", triggerRadius: 30, respawn: false,
      enemies: [
        { id: "snork", x: 232.6, y: 148.2 },
        { id: "snork", x: 234.4, y: 146.8 },
        { id: "bandit_veteran", x: 239.0, y: 148.6 },
        { id: "bandit", x: 239.2, y: 147.6 },
        { id: "bloodsucker", x: 229.8, y: 152.6 },
        { id: "controller", x: 236.2, y: 137.6 },
      ],
    });
    this.addContainer("quiet_cache", 240.8, 149.6, "Запертый багажник", [
      { id: "ammo_762", qty: 16 }, { id: "medkit", qty: 1 }, { id: "parts", qty: 2 },
    ], { visual: "crate", poi: "quiet" });
  }

  buildHelios() {
    const P = this.poiById.helios;
    this.addFloor(146, 56, 25, 20, "concrete", { seed: 71 });
    this.addFloor(150, 59, 16, 13, "metal", { seed: 72 });
    // Саркофаг.
    this.solidBuilding(149.2, 47.2, 17.6, 10.8, 12.5, "helios", { windows: 0, label: "ГЕЛИОС-17", glow: "#7fe7ff" });
    this.addProp("core", 158.0, 52.6, { w: 3.0, h: 3.0, height: 2.2, collider: false, glow: "#8df3ff" });
    this.addLight(158, 54, 18, "#7fe7ff", 1.1, { flicker: 0.18, phase: 2.2 });
    // Башни охлаждения и трубы.
    this.addProp("cooling", 145.6, 49.4, { w: 2.4, h: 2.4, height: 7.0, collider: true, tall: true, blockSight: true, style: "concrete" });
    this.addProp("cooling", 170.4, 51.0, { w: 2.2, h: 2.2, height: 6.4, collider: true, tall: true, blockSight: true, style: "concrete" });
    this.addProp("tower", 147.6, 59.2, { w: 1.5, h: 1.5, height: 6.8, collider: true, tall: true, blockSight: false, style: "metal" });
    this.addProp("tower", 168.4, 59.2, { w: 1.5, h: 1.5, height: 6.8, collider: true, tall: true, blockSight: false, style: "metal" });
    this.addProp("pipe", 166.8, 55.4, { w: 0.8, h: 5.2, height: 1.0, collider: true, tall: true, blockSight: false, style: "rust" });
    this.addProp("pipe", 148.8, 55.4, { w: 0.8, h: 5.2, height: 1.0, collider: true, tall: true, blockSight: false, style: "rust" });
    this.addConsole("helios_console", 158.0, 64.2, "Пульт «Гелиоса»", "helios");
    // Ворота и баррикады.
    this.addProp("gate", 150.2, 59.6, { w: 1.0, h: 1.0, height: 4.4, collider: true, tall: true, blockSight: false, style: "metal" });
    this.addProp("gate", 164.6, 59.6, { w: 1.0, h: 1.0, height: 4.4, collider: true, tall: true, blockSight: false, style: "metal" });
    this.addProp("sandbag", 153.2, 66.4, { w: 1.3, h: 0.8, height: 0.55, collider: true, tall: false, blockSight: false });
    this.addProp("sandbag", 162.2, 66.4, { w: 1.3, h: 0.8, height: 0.55, collider: true, tall: false, blockSight: false });
    this.addProp("barrel", 151.4, 67.4, { w: 0.7, h: 0.7, height: 0.95, collider: true, style: "rust" });
    this.addProp("barrel", 164.8, 67.4, { w: 0.7, h: 0.7, height: 0.95, collider: true, style: "rust" });
    this.addProp("crystal", 153.5, 70.8, { w: 0.8, h: 0.8, height: 1.6, collider: false, glow: "#8df3ff" });
    this.addProp("crystal", 162.8, 70.8, { w: 0.8, h: 0.8, height: 1.6, collider: false, glow: "#b78cff" });
    this.addLight(153.5, 70.8, 5.2, "#8df3ff", 0.6, { flicker: 0.2 });
    this.addLight(162.8, 70.8, 5.2, "#b78cff", 0.6, { flicker: 0.2 });
    this.addProp("lamp", 149.4, 66.8, { w: 0.4, h: 0.4, height: 3.4, collider: true, tall: false, blockSight: false });
    this.addProp("lamp", 166.6, 66.8, { w: 0.4, h: 0.4, height: 3.4, collider: true, tall: false, blockSight: false });
    this.addLight(149.4, 66.8, 7, "#ffd08a", 0.65, { flicker: 0.1 });
    this.addLight(166.6, 66.8, 7, "#ffd08a", 0.65, { flicker: 0.1 });
    this.addContainer("helios_cache", 166.2, 63.2, "Технический ящик", [
      { id: "medkit", qty: 2 }, { id: "antirad", qty: 2 }, { id: "ammo_762", qty: 24 }, { id: "energy", qty: 2 },
    ], { visual: "crate", poi: "helios" });
    this.addShelter(158, 64, 7.8);
    this.addSafeZone(158, 64, 5);
    this.enemyGroups.push({
      id: "helios_guard", name: "Стражи «Гелиоса»", triggerRadius: 26, respawn: false,
      enemies: [
        { id: "guardian", x: 154.2, y: 65.2 },
        { id: "guardian", x: 161.8, y: 65.2 },
        { id: "guardian", x: 158.0, y: 68.6 },
        { id: "controller", x: 163.8, y: 69.6 },
        { id: "merc", x: 152.2, y: 68.8 },
      ],
    });
    this.labels.push({ poiId: "helios", text: "ГЕЛИОС-17", x: 158, y: 43.6, kind: "final" });
  }

  buildRadio() {
    this.addFloor(163.4, 171.2, 10.6, 7.8, "concrete", { seed: 81 });
    this.addProp("radiotower", 166.2, 171.8, { w: 2.6, h: 2.6, height: 11.5, collider: true, tall: true, blockSight: false, style: "metal", glow: "#ff5a4a" });
    this.addLight(167.5, 173.0, 4.0, "#ff5a4a", 0.75, { flicker: 0.65, warm: false });
    this.solidBuilding(162.6, 173.0, 3.4, 2.6, 2.7, "wood", { windows: 1, label: "РАДИОРУБКА" });
    this.addConsole("radio_console", 168.2, 176.6, "Радиопульт", "radio");
    this.addProp("generator", 170.6, 174.4, { w: 1.2, h: 0.9, height: 0.95, collider: true });
    this.addProp("crate", 164.2, 176.4, { w: 0.9, h: 0.9, height: 0.85, collider: true });
    this.addProp("barrel", 171.2, 176.8, { w: 0.7, h: 0.7, height: 0.95, collider: true });
    this.addProp("antenna", 161.8, 172.2, { w: 1.0, h: 1.0, height: 4.6, collider: true, tall: false, blockSight: false });
    this.addFence(161.8, 170.4, 0.2, 6.6, { style: "metal" });
    this.addFence(161.8, 170.4, 4.4, 0.2, { style: "metal" });
    this.addFence(173.2, 172.0, 0.2, 6.8, { style: "metal" });
    this.addContainer("radio_cache", 162.4, 178.6, "Ящик радистов", [
      { id: "ammo_9mm", qty: 18 }, { id: "bandage", qty: 2 }, { id: "parts", qty: 1 },
    ], { visual: "crate", poi: "radio" });
    this.addShelter(167.8, 176.8, 4.4);
    this.labels.push({ poiId: "radio", text: "РАДИОВЫШКА «ЭХО»", x: 168, y: 169.6, kind: "radio" });
  }

  buildFarm() {
    this.addFloor(67.4, 274.4, 14.2, 8.4, "dirt", { seed: 85 });
    this.solidBuilding(68.0, 274.2, 6.2, 5.0, 4.0, "barn", { windows: 2, label: "АМБАР" });
    // Открытый дом (руины) — стены с проёмом.
    this.addFloor(76.4, 276.2, 4.6, 4.0, "wood", { seed: 86 });
    this.addWall(76.2, 276.0, 5.0, 0.24, 1.3, "wood");
    this.addWall(76.2, 276.0, 0.24, 4.3, 1.3, "wood");
    this.addWall(81.0, 276.0, 0.24, 4.3, 1.3, "wood");
    this.addWall(76.2, 280.2, 1.7, 0.24, 1.3, "wood");
    this.addWall(79.2, 280.2, 2.0, 0.24, 1.3, "wood");
    this.addFence(67.2, 273.4, 0.2, 10.6, { style: "wood" });
    this.addFence(67.2, 283.8, 8.0, 0.2, { style: "wood" });
    this.addFence(76.8, 273.4, 0.2, 2.2, { style: "wood" });
    this.addProp("tractor", 71.4, 280.6, { w: 2.2, h: 3.4, height: 1.6, collider: true, tall: true, blockSight: true, style: "rust" });
    this.addProp("trough", 78.0, 275.0, { w: 2.0, h: 0.7, height: 0.5, collider: true, tall: false, blockSight: false, style: "wood" });
    this.addProp("haybale", 69.4, 281.2, { w: 1.2, h: 1.0, height: 0.8, collider: true, tall: false, blockSight: false });
    this.addProp("haybale", 70.8, 281.4, { w: 1.2, h: 1.0, height: 0.8, collider: true, tall: false, blockSight: false });
    this.addContainer("farm_cache", 79.8, 277.4, "Сундук на ферме", [
      { id: "ammo_12g", qty: 6 }, { id: "bandage", qty: 2 }, { id: "ration", qty: 1 }, { id: "scrap", qty: 2 },
    ], { visual: "crate", poi: "farm" });
    this.addProp("well", 66.2, 280.4, { w: 1.4, h: 1.4, height: 1.2, collider: true, tall: false, blockSight: false, style: "wood" });
    this.enemyGroups.push({
      id: "farm_dogs", name: "Слепые псы", triggerRadius: 24, respawn: false,
      enemies: [
        { id: "blind_dog", x: 75.2, y: 280.2 },
        { id: "blind_dog", x: 76.4, y: 278.8 },
        { id: "blind_dog", x: 74.6, y: 281.4 },
        { id: "blind_dog", x: 69.6, y: 281.2 },
      ],
    });
    this.addShelter(77.4, 278.2, 4.2);
    this.labels.push({ poiId: "farm", text: "ЗАБРОШЕННАЯ ФЕРМА", x: 72, y: 272.6, kind: "ruin" });
  }

  buildForester() {
    this.addFloor(187.6, 191.6, 11.8, 7.8, "dirt", { seed: 87 });
    this.solidBuilding(188.0, 191.8, 5.0, 4.0, 3.0, "wood", { windows: 2, label: "ДОМ ЛЕСНИКА" });
    this.addProp("woodpile", 193.6, 192.4, { w: 1.8, h: 0.9, height: 0.85, collider: true, tall: false, blockSight: false });
    this.addProp("barrel", 195.2, 193.4, { w: 0.7, h: 0.7, height: 0.95, collider: true, style: "rust" });
    this.addContainer("forester_cache", 194.6, 197.4, "Тайник лесника", [
      { id: "stash_key", qty: 1 }, { id: "caravan_pda", qty: 1 }, { id: "ammo_12g", qty: 8 }, { id: "ammo_762", qty: 10 }, { id: "ration", qty: 1 },
    ], { visual: "crate", poi: "forester" });
    this.addFence(186.8, 190.8, 0.2, 7.0, { style: "wood" });
    this.addFence(186.8, 190.8, 7.0, 0.2, { style: "wood" });
    this.addProp("tower", 198.4, 193.2, { w: 1.4, h: 1.4, height: 4.8, collider: true, tall: true, blockSight: false, style: "wood" });
    this.addShelter(190.6, 193.6, 3.8);
    this.enemyGroups.push({
      id: "forester_lair", name: "Логово кровососа", triggerRadius: 22, respawn: false,
      enemies: [
        { id: "bloodsucker", x: 190.2, y: 199.2, role: "lair" },
        { id: "blind_dog", x: 196.4, y: 199.0 },
      ],
    });
    this.labels.push({ poiId: "forester", text: "ДОМ ЛЕСНИКА", x: 192, y: 190.2, kind: "ruin" });
  }

  buildDryLog() {
    this.addFloor(82.4, 184.4, 7.2, 5.2, "dirt", { seed: 89 });
    this.addProp("drone", 84.6, 186.2, { w: 1.9, h: 1.7, height: 0.8, collider: true, tall: false, blockSight: false, style: "metal" });
    this.addContainer("drone_wreck", 84.4, 186.8, "Обломки дрона", [
      { id: "parts", qty: 2 }, { id: "electronics", qty: 1 }, { id: "scrap", qty: 2 }, { id: "bandage", qty: 1 },
    ], { visual: "none", poi: "dry_log" });
    this.addProp("rock", 81.6, 183.4, { w: 1.6, h: 1.4, height: 1.2, collider: true, tall: true, blockSight: true });
    this.addProp("rock", 87.2, 189.2, { w: 1.8, h: 1.5, height: 1.4, collider: true, tall: true, blockSight: true });
    this.addProp("dead_tree", 86.2, 184.2, { w: 0.7, h: 0.7, height: 3.6, collider: true, tall: false, blockSight: false });
    this.addProp("sign", 80.0, 190.2, { w: 1.2, h: 0.3, height: 1.8, collider: true, tall: false, blockSight: false, text: "СУХОЙ ЛОГ" });
    this.labels.push({ poiId: "dry_log", text: "СУХОЙ ЛОГ", x: 84, y: 182.8, kind: "landmark" });
  }

  buildCrash() {
    this.addFloor(139.4, 207.6, 7.6, 6.0, "dirt", { seed: 91 });
    this.addProp("heli", 141.6, 209.4, { w: 4.2, h: 2.6, height: 2.4, collider: true, tall: true, blockSight: true, style: "olive" });
    this.addContainer("heli_wreck", 143.8, 211.0, "Разбитый вертолёт", [
      { id: "black_box", qty: 1 }, { id: "ammo_9mm", qty: 18 }, { id: "medkit", qty: 1 }, { id: "scrap", qty: 2 },
    ], { visual: "none", poi: "crash" });
    this.addProp("crate", 139.8, 211.8, { w: 0.9, h: 0.9, height: 0.85, collider: true, style: "olive" });
    this.addProp("backpack", 145.2, 209.6, { w: 0.7, h: 0.6, height: 0.5, collider: false });
    this.addProp("dead_tree", 138.0, 207.2, { w: 0.7, h: 0.7, height: 3.4, collider: true, tall: false, blockSight: false });
    this.addProp("smoke", 142.4, 210.4, { w: 0.1, h: 0.1, height: 0.1, collider: false, solid: false });
    this.addSafeZone(142, 210, 0);
    this.labels.push({ poiId: "crash", text: "СБИТЫЙ ВЕРТОЛЁТ", x: 142, y: 206.8, kind: "landmark" });
  }

  buildCemetery() {
    this.addFloor(199.2, 161.4, 8.6, 8.0, "dirt", { seed: 93 });
    // Часовня-руина.
    this.addFloor(202.4, 162.8, 2.8, 2.6, "wood", { seed: 94 });
    this.addWall(202.2, 162.6, 3.2, 0.22, 1.4, "brick");
    this.addWall(202.2, 162.6, 0.22, 3.0, 1.4, "brick");
    this.addWall(205.2, 162.6, 0.22, 1.4, 1.4, "brick");
    this.addWall(205.2, 164.6, 0.22, 1.0, 1.4, "brick");
    this.addProp("cross", 204.2, 165.2, { w: 0.7, h: 0.7, height: 2.0, collider: true, tall: false, blockSight: false, style: "stone" });
    for (let i = 0; i < 8; i++) {
      this.addProp(i % 2 ? "grave" : "cross", 199.8 + (i % 4) * 1.5 + (i > 3 ? 2.4 : 0), 167.6 + Math.floor(i / 4) * 1.6 + (i % 2) * 0.4, {
        w: 0.7, h: 0.6, height: i % 2 ? 0.8 : 1.5, collider: false, tall: false, blockSight: false, style: "stone", seed: 200 + i,
      });
    }
    this.addContainer("cemetery_cache", 206.8, 167.8, "Могильный тайник", [
      { id: "ammo_762", qty: 14 }, { id: "medkit", qty: 1 }, { id: "antirad", qty: 1 }, { id: "scrap", qty: 2 },
    ], { visual: "crate", poi: "cemetery" });
    this.addProp("dead_tree", 198.4, 163.4, { w: 0.8, h: 0.8, height: 4.0, collider: true, tall: false, blockSight: false });
    this.addProp("dead_tree", 209.8, 169.2, { w: 0.8, h: 0.8, height: 4.2, collider: true, tall: false, blockSight: false });
    this.addShelter(203.2, 164.2, 3.4);
    this.labels.push({ poiId: "cemetery", text: "СТАРОЕ КЛАДБИЩЕ", x: 202, y: 160.0, kind: "ruin" });
  }

  buildCamps() {
    const camps = {
      camp_marsh: { fire: [112.8, 204.8], tent: [111.4, 203.8], name: "Костёр «Топь»" },
      camp_road: { fire: [150.8, 225.2], tent: [149.4, 224.6], name: "Костёр «Развилка»" },
      camp_north: { fire: [124.8, 85.4], tent: [123.4, 85.2], name: "Костёр «Северный»" },
      camp_ash: { fire: [198.8, 82.8], tent: [197.4, 82.2], name: "Костёр «Последний»" },
      camp_helios: { fire: [138.8, 77.0], tent: [137.4, 76.4], name: "Костёр «Порог»" },
    };
    for (const [id, c] of Object.entries(camps)) {
      const poi = this.poiById[id];
      this.addFloor(poi.x - 3.2, poi.y - 2.2, 7.6, 6.0, "dirt", { seed: hash2i(poi.x, poi.y, 2) });
      this.addCampfire(id === "camp_helios" ? "camp_helios" : id, c.fire[0], c.fire[1], c.name, id);
      this.addProp("tent", c.tent[0] - 1.2, c.tent[1] - 1.0, { w: 2.5, h: 2.2, height: 1.4, collider: false, style: "canvas" });
      this.addProp("log", c.fire[0] + 1.4, c.fire[1] + 0.8, { w: 1.4, h: 0.5, height: 0.45, collider: false, tall: false, blockSight: false, style: "wood" });
      this.addProp("crate", c.fire[0] - 1.8, c.fire[1] + 1.0, { w: 0.9, h: 0.9, height: 0.85, collider: true });
      this.addProp("backpack", c.fire[0] + 1.9, c.fire[1] - 0.9, { w: 0.7, h: 0.6, height: 0.5, collider: false });
      if (id !== "camp_marsh") {
        this.addContainer(`${id}_cache`, c.fire[0] - 2.2, c.fire[1] - 0.6, "Походный ящик", [
          { id: "bandage", qty: 1 }, { id: "ration", qty: 1 }, { id: "ammo_9mm", qty: 8 },
        ], { visual: "crate", poi: id });
      }
    }
    this.addShelter(this.poiById.camp_marsh.x, this.poiById.camp_marsh.y, 6);
    this.addShelter(this.poiById.camp_road.x, this.poiById.camp_road.y, 6);
    this.addShelter(this.poiById.camp_north.x, this.poiById.camp_north.y, 6);
    this.addShelter(this.poiById.camp_ash.x, this.poiById.camp_ash.y, 6);
    this.addShelter(this.poiById.camp_helios.x, this.poiById.camp_helios.y, 6);
  }

  buildAnomalyFields() {
    const layout = {
      anomaly_green: [
        { type: "gravity", x: 72.4, y: 240.8, artifact: "shard" },
        { type: "electro", x: 75.4, y: 242.8, artifact: "grav" },
        { type: "gravity", x: 74.2, y: 244.8, artifact: null },
      ],
      anomaly_marsh: [
        { type: "acid", x: 96.2, y: 208.4, artifact: "medusa" },
        { type: "gravity", x: 99.6, y: 211.4, artifact: "droplet" },
        { type: "acid", x: 100.2, y: 207.8, artifact: null },
      ],
      anomaly_electro: [
        { type: "electro", x: 124.8, y: 140.8, artifact: "spark" },
        { type: "electro", x: 127.4, y: 143.2, artifact: "needle" },
        { type: "electro", x: 126.4, y: 144.6, artifact: null },
      ],
      anomaly_witch: [
        { type: "psi", x: 192.4, y: 212.6, artifact: "psyshard" },
        { type: "electro", x: 195.4, y: 214.4, artifact: "needle" },
        { type: "psi", x: 196.2, y: 211.8, artifact: "soul" },
        { type: "gravity", x: 193.2, y: 216.0, artifact: null },
      ],
      anomaly_ash: [
        { type: "thermal", x: 211.4, y: 90.4, artifact: "fiery" },
        { type: "gravity", x: 215.2, y: 93.4, artifact: "compass" },
        { type: "psi", x: 217.2, y: 89.6, artifact: "heart" },
        { type: "thermal", x: 213.6, y: 95.6, artifact: null },
        { type: "psi", x: 219.0, y: 93.6, artifact: null },
      ],
    };
    for (const poi of POIS) {
      if (poi.type !== "anomaly") continue;
      const defs = layout[poi.id] || [{ type: poi.anomalies?.[0] || "gravity", x: poi.x, y: poi.y, artifact: poi.artifacts?.[0] || null }];
      const anomalies = [];
      const artifacts = [];
      for (let i = 0; i < defs.length; i++) {
        const d = defs[i];
        const radius = d.type === "psi" ? 2.4 : d.type === "gravity" ? 2.1 : d.type === "acid" ? 1.8 : 1.7;
        anomalies.push({
          id: `${poi.id}_a${i}`, type: d.type, x: d.x, y: d.y, r: radius,
          phase: (i * 1.7 + poi.x * 0.11) % 5,
          fieldId: poi.id,
        });
        if (d.artifact) {
          artifacts.push({ aid: `${poi.id}:${d.artifact}`, itemId: d.artifact, x: d.x, y: d.y, anomalyIndex: i });
        }
      }
      this.anomalyFields.push({
        poiId: poi.id, name: poi.name, region: poi.region, tier: poi.artifactTier || 1,
        anomalies, artifacts,
      });
      // Антураж поля: знак, мёртвые деревья, камни, кости.
      const angle = this.rng() * TAU;
      const sx = poi.x + Math.cos(angle) * (poi.radius + 1.4);
      const sy = poi.y + Math.sin(angle) * (poi.radius + 1.4);
      this.addProp("sign", sx, sy, { w: 1.2, h: 0.3, height: 1.9, collider: true, tall: false, blockSight: false, text: "ОПАСНО", style: "warning", sortY: sx + sy + 1 });
      for (let i = 0; i < 5; i++) {
        const a = (i / 5) * TAU + 0.4;
        const r = (poi.radius || 9) * (0.55 + 0.35 * hash2(i, poi.x, 9));
        const tx = poi.x + Math.cos(a) * r;
        const ty = poi.y + Math.sin(a) * r;
        if (!this.isWalkableRaw(tx, ty)) continue;
        this.addProp("dead_tree", tx - 0.4, ty - 0.4, { w: 0.8, h: 0.8, height: 3.2 + hash2(i, poi.y, 4) * 1.6, collider: true, tall: false, blockSight: false, seed: 300 + i });
      }
      this.addLight(poi.x, poi.y, 11, this.anomalyLightColor(poi.id), 0.45, { flicker: 0.3, warm: false });
      this.labels.push({ poiId: poi.id, text: poi.name.toUpperCase(), x: poi.x, y: poi.y - (poi.radius || 9) - 2, kind: "anomaly" });
      this.addSafeZone(poi.x, poi.y, 0);
    }
    // Хозяин пепла — мини-босс в Пепельном разломе.
    this.enemyGroups.push({
      id: "giant_ash", name: "Хозяин пепла", triggerRadius: 28, respawn: false,
      enemies: [
        { id: "giant", x: 219.4, y: 97.2, role: "boss" },
        { id: "controller", x: 221.6, y: 94.6 },
      ],
    });
  }

  anomalyLightColor(id) {
    if (id === "anomaly_witch") return "#b58cff";
    if (id === "anomaly_ash") return "#ff9d54";
    if (id === "anomaly_marsh") return "#b8e05a";
    if (id === "anomaly_electro") return "#7fe7ff";
    return "#a9e37a";
  }

  buildRoadside() {
    // Столбы ЛЭП вдоль основных дорог.
    const poles = [
      [60, 252], [70, 244], [88, 224], [99, 196], [99, 178], [89, 148], [84, 122], [92, 88], [108, 86], [130, 78],
      [62, 264], [86, 271], [112, 266], [132, 248], [156, 210], [162, 186], [180, 184], [200, 180], [212, 168],
      [113, 162], [130, 158], [132, 178], [146, 190], [164, 194], [176, 190], [210, 84], [186, 78], [170, 70],
    ];
    for (const [x, y] of poles) {
      if (!this.isWalkableRaw(x, y)) continue;
      this.addProp("pole", x - 0.18, y - 0.18, { w: 0.36, h: 0.36, height: 5.2, collider: true, tall: false, blockSight: false, style: "wood", seed: hash2i(x * 3, y * 7, 6) });
    }
    // Дорожные знаки и бетонные блоки.
    const blocks = [[57.4, 255.8, 0], [63.6, 249.4, 1], [76.4, 241.4, 0], [96.0, 200.0, 1], [96.8, 176.0, 0], [84.0, 155.0, 1], [83.6, 136.0, 0], [80.2, 104.0, 1], [98.0, 267.0, 0], [124.0, 260.0, 1], [158.0, 209.0, 0], [162.0, 194.0, 1], [208.0, 181.0, 0], [214.0, 170.0, 1], [214.6, 86.0, 0], [190.0, 79.0, 1]];
    for (const [x, y, v] of blocks) {
      if (!this.isWalkableRaw(x, y)) continue;
      this.addProp(v ? "barrier" : "sign", x - 0.6, y - 0.3, { w: v ? 1.3 : 1.0, h: v ? 0.55 : 0.3, height: v ? 0.7 : 1.8, collider: true, tall: false, blockSight: false, style: "concrete", text: v ? "" : (hash2(x, y, 3) > 0.55 ? "СЕКТОР 17" : "ОПАСНО") });
    }
    // Брошенная техника.
    const cars = [
      [60.4, 247.2, "rust", 0.2], [104.2, 186.2, "olive", 1.2], [132.4, 156.2, "rust", 0.6], [144.2, 232.8, "olive", 2.2],
      [178.8, 180.4, "rust", 0.9], [208.2, 172.2, "olive", 0.4], [198.2, 86.8, "rust", 1.8], [156.8, 71.2, "olive", 0.6],
      [112.4, 266.4, "rust", 2.8], [84.4, 150.2, "olive", 2.0],
    ];
    for (const [x, y, style, rot] of cars) {
      if (!this.isWalkableRaw(x, y)) continue;
      this.addProp("car", x - 0.8, y - 1.6, { w: 1.6, h: 3.2, height: 1.15, collider: true, tall: true, blockSight: true, style, rotation: rot, seed: hash2i(x, y, 12) });
    }
  }

  /* ---------------- природа ---------------- */

  placeNature() {
    const N = WORLD_SIZE;
    const roadCache = this.roadMask;
    const clearanceAroundPOI = (x, y) => {
      for (const p of POIS) {
        const r = (p.radius || 8) + (p.type === "anomaly" ? 1.5 : 2.4);
        if (dist2(x, y, p.x, p.y) < r * r) return true;
      }
      return false;
    };
    for (let y = 2; y < N - 2; y += 1) {
      for (let x = 2; x < N - 2; x += 1) {
        const idx = y * N + x;
        const t = this.terrain[idx];
        if (t === TERRAIN.WATER || t === TERRAIN.BRIDGE || t === TERRAIN.ASPHALT || t === TERRAIN.CONCRETE) continue;
        if (roadCache[idx]) continue;
        const region = REGIONS[this.regionGrid[idx]];
        const h = hash2(x, y, 81);
        let density = 0, kind = null;
        switch (region.id) {
          case "green_scar":
            density = t === TERRAIN.FOREST ? 0.34 : 0.07; kind = h < 0.55 ? "pine" : "birch"; break;
          case "dead_marsh":
            density = t === TERRAIN.SWAMP ? 0.12 : 0.06; kind = h < 0.5 ? "reed" : "birch"; break;
          case "voshod":
            density = t === TERRAIN.FOREST ? 0.22 : 0.05; kind = h < 0.6 ? "pine" : "birch"; break;
          case "north_ridge":
            density = t === TERRAIN.FOREST ? 0.36 : 0.1; kind = h < 0.7 ? "pine" : "birch"; break;
          case "red_forest":
            density = t === TERRAIN.FOREST ? 0.42 : 0.12; kind = h < 0.6 ? "pine" : h < 0.8 ? "birch" : "dead_tree"; break;
          case "quiet_7":
            density = t === TERRAIN.FOREST ? 0.2 : 0.06; kind = h < 0.5 ? "birch" : "pine"; break;
          case "ash_rift":
            density = t === TERRAIN.LANDMARK ? 0 : 0.07; kind = h < 0.6 ? "dead_tree" : "rock"; break;
          case "helios":
            density = 0.035; kind = h < 0.6 ? "dead_tree" : "rock"; break;
        }
        if (this.rng() > density) continue;
        const wx = x + 0.2 + this.rng() * 0.6;
        const wy = y + 0.2 + this.rng() * 0.6;
        if (clearanceAroundPOI(wx, wy)) continue;
        // Не ставим деревья вплотную к дороге/воде.
        let nearRoad = false;
        for (let dy = -1; dy <= 1 && !nearRoad; dy++) {
          for (let dx = -1; dx <= 1; dx++) {
            const nx = x + dx, ny = y + dy;
            if (nx < 0 || ny < 0 || nx >= N || ny >= N) continue;
            if (this.roadMask[ny * N + nx] || this.terrain[ny * N + nx] === TERRAIN.WATER) { nearRoad = true; break; }
          }
        }
        if (nearRoad && kind !== "reed") continue;

        // Решаем, что именно растёт.
        let thisKind = kind;
        if (region.id === "ash_rift" || region.id === "helios") {
          thisKind = h < 0.42 ? "dead_tree" : h < 0.72 ? "rock" : "bush";
        } else if (t === TERRAIN.SWAMP) {
          thisKind = h < 0.6 ? "reed" : "bush";
        } else if (h > 0.88) {
          thisKind = "bush";
        } else if (t === TERRAIN.ROCK && region.id === "north_ridge") {
          thisKind = "rock";
        } else if (region.id === "dead_marsh" && h > 0.7) {
          thisKind = "reed";
        }
        if (thisKind === "reed" || thisKind === "bush") {
          // Без коллизии, больше декора.
          const obj = {
            kind: thisKind, x: wx, y: wy, w: 0, h: 0, height: thisKind === "reed" ? 1.4 : 0.7,
            seed: hash2i(x * 17, y * 23, 4), solid: false, collider: false, sortY: wx + wy,
          };
          this.addObject(obj);
          if (thisKind === "reed" && h > 0.9) this.addObject({ kind: "reed", x: wx + 0.3, y: wy - 0.2, w: 0, h: 0, height: 1.7, seed: hash2i(x, y, 15), solid: false, collider: false, sortY: wx + wy + 0.2 });
          continue;
        }
        if (thisKind === "rock") {
          const s = 0.7 + this.rng() * 0.9;
          this.addProp("rock", wx - s / 2, wy - s / 2, { w: s, h: s * 0.85, height: 0.6 + s * 0.5, collider: true, tall: s > 1.05, blockSight: false, seed: hash2i(x * 11, y * 13, 21) });
          continue;
        }
        // Деревья с коллизией (ствол).
        const tx = wx, ty = wy;
        if (thisKind === "pine") {
          const hgt = 3.6 + hash2(x, y, 33) * 2.6;
          this.addProp("pine", tx - 0.32, ty - 0.32, { w: 0.64, h: 0.64, height: hgt, collider: true, tall: false, blockSight: false, seed: hash2i(x * 7, y * 9, 11), variant: hash2i(x, y, 7) });
        } else if (thisKind === "birch") {
          const hgt = 3.1 + hash2(x, y, 35) * 1.9;
          this.addProp("birch", tx - 0.28, ty - 0.28, { w: 0.56, h: 0.56, height: hgt, collider: true, tall: false, blockSight: false, seed: hash2i(x * 5, y * 11, 13), variant: hash2i(x, y, 9) });
        } else {
          const hgt = 2.8 + hash2(x, y, 37) * 2.4;
          this.addProp("dead_tree", tx - 0.28, ty - 0.28, { w: 0.56, h: 0.56, height: hgt, collider: true, tall: false, blockSight: false, seed: hash2i(x * 3, y * 5, 17) });
        }
      }
    }
  }

  buildAmbientLoot() {
    // Трава для квестов и крафта.
    const herbSpots = [
      [64.8, 244.2], [69.6, 247.4], [77.2, 236.4], [57.4, 248.6], [67.2, 233.2],
      [88.2, 206.4], [91.4, 214.8], [104.6, 216.2], [107.8, 199.4], [86.4, 195.6],
      [154.8, 218.4], [160.2, 222.6], [114.6, 200.2], [120.6, 212.4], [142.8, 178.2],
    ];
    let hi = 0;
    for (const [x, y] of herbSpots) {
      if (!this.isWalkableRaw(x, y)) continue;
      if (this.obstructedByStructure(x, y)) continue;
      this.herbs.push({ id: `herb_${hi++}`, x, y, itemId: "medherb", count: 1 });
    }
    // Тайники и сумки в укромных местах.
    const extra = [
      [61.4, 239.2, "Сумка у дороги", [["ammo_9mm", 10], ["bandage", 1]], "stashbag"],
      [86.4, 198.2, "Рюкзак у оврага", [["scrap", 2], ["ration", 1]], "backpack"],
      [118.4, 88.4, "Тайник под ЛЭП", [["ammo_762", 8], ["cloth", 2]], "stashbag"],
      [158.2, 160.4, "Сумка в бурьяне", [["ammo_12g", 4], ["bandage", 1]], "stashbag"],
      [181.4, 162.2, "Сталкерский схрон", [["ammo_9mm", 14], ["medkit", 1], ["scrap", 1]], "stashbag"],
      [191.8, 228.4, "Рюкзак у тропы", [["ammo_762", 10], ["ration", 1]], "backpack"],
      [215.4, 129.8, "Тайник у дороги", [["parts", 1], ["cloth", 2], ["ammo_9mm", 8]], "stashbag"],
      [140.2, 238.8, "Ящик у развилки", [["ammo_12g", 4], ["scrap", 2]], "crate"],
      [78.8, 164.2, "Схрон у ЛЭП", [["ammo_9mm", 12], ["energy", 1]], "stashbag"],
      [200.4, 76.2, "Обгоревший рюкзак", [["ammo_762", 14], ["antirad", 1]], "backpack"],
      [100.4, 231.4, "Сумка на обочине", [["water", 1], ["ration", 1], ["ammo_9mm", 8]], "stashbag"],
    ];
    let ei = 0;
    for (const [x, y, title, raw, visual] of extra) {
      if (!this.isWalkableRaw(x, y) || this.obstructedByStructure(x, y)) continue;
      const items = raw.map(([id, qty]) => ({ id, qty }));
      this.addContainer(`extra_${ei++}`, x, y, title, items, { visual: visual === "crate" ? "crate" : visual === "backpack" ? "backpack" : "stashbag" });
    }
    // Пара тел сталкеров для атмосферы и лута.
    const bodies = [
      [66.4, 260.4, [["ammo_9mm", 8], ["bandage", 1]]],
      [134.4, 206.4, [["ammo_762", 8], ["ration", 1]]],
      [186.2, 204.4, [["ammo_12g", 3], ["bandage", 1]]],
      [212.2, 100.2, [["antirad", 1], ["ammo_762", 5]]],
    ];
    for (let i = 0; i < bodies.length; i++) {
      const [x, y, raw] = bodies[i];
      if (!this.isWalkableRaw(x, y) || this.obstructedByStructure(x, y)) continue;
      this.addContainer(`body_${i}`, x, y, "Тело сталкера", raw.map(([id, qty]) => ({ id, qty })), { visual: "body" });
    }
  }

  finalize() {
    // Сортируем объекты в чанках по глубине.
    for (const arr of this.chunkObjects.values()) arr.sort((a, b) => a._sort - b._sort);
    // Убедимся, что старт свободен.
    if (this.collidesAt(this.spawn.x, this.spawn.y, 0.42)) {
      const spot = this.findFreeSpot(this.spawn.x, this.spawn.y, 0.45);
      if (spot) this.spawn = spot;
    }
    this.labels = this.labels.filter((l, i, a) => a.findIndex((x) => x.text === l.text && Math.abs(x.x - l.x) < 1 && Math.abs(x.y - l.y) < 1) === i);
  }

  /* ---------------- запросы к миру ---------------- */

  inBounds(tx, ty) { return tx >= 0 && ty >= 0 && tx < WORLD_SIZE && ty < WORLD_SIZE; }

  terrainAt(x, y) {
    const tx = Math.floor(x), ty = Math.floor(y);
    if (!this.inBounds(tx, ty)) return TERRAIN.ROCK;
    return this.terrain[ty * WORLD_SIZE + tx];
  }

  regionAt(x, y) {
    const tx = clamp(Math.floor(x), 0, WORLD_SIZE - 1), ty = clamp(Math.floor(y), 0, WORLD_SIZE - 1);
    const ri = this.regionGrid[ty * WORLD_SIZE + tx];
    return REGIONS[ri] || REGIONS[0];
  }

  isWater(x, y) {
    const t = this.terrainAt(x, y);
    return t === TERRAIN.WATER || t === TERRAIN.SWAMP || t === TERRAIN.MUD;
  }

  isWalkableRaw(x, y) {
    const t = this.terrainAt(x, y);
    if (t === TERRAIN.WATER) return false;
    return x > 1 && y > 1 && x < WORLD_SIZE - 1 && y < WORLD_SIZE - 1;
  }

  obstructedByStructure(x, y) {
    for (const c of this.queryColliders(x, y, 0.8)) {
      if (x > c.x - 0.5 && x < c.x + c.w + 0.5 && y > c.y - 0.5 && y < c.y + c.h + 0.5) return true;
    }
    return false;
  }

  queryColliders(x, y, r = 1.5) {
    const cs = 8;
    const x0 = Math.floor((x - r) / cs), x1 = Math.floor((x + r) / cs);
    const y0 = Math.floor((y - r) / cs), y1 = Math.floor((y + r) / cs);
    const out = [];
    const seen = new Set();
    for (let cy = y0; cy <= y1; cy++) {
      for (let cx = x0; cx <= x1; cx++) {
        const arr = this.colliderGrid.get(cy * 1000 + cx);
        if (!arr) continue;
        for (const c of arr) {
          if (seen.has(c)) continue;
          seen.add(c); out.push(c);
        }
      }
    }
    return out;
  }

  collidesAt(x, y, r = 0.36) {
    if (x < 1.2 || y < 1.2 || x > WORLD_SIZE - 1.2 || y > WORLD_SIZE - 1.2) return true;
    // Вода: проверяем центр и 8 точек вокруг.
    if (this.terrainAt(x, y) === TERRAIN.WATER) return true;
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * TAU;
      if (this.terrainAt(x + Math.cos(a) * r, y + Math.sin(a) * r) === TERRAIN.WATER) return true;
    }
    for (const c of this.queryColliders(x, y, r + 0.2)) {
      if (c.soft) continue;
      const nx = clamp(x, c.x, c.x + c.w);
      const ny = clamp(y, c.y, c.y + c.h);
      const dx = x - nx, dy = y - ny;
      if (dx * dx + dy * dy < r * r) return true;
    }
    return false;
  }

  /** Движение круга с разрешением коллизий (скольжение по стенам). */
  moveCircle(x, y, r, dx, dy) {
    let nx = x, ny = y;
    const steps = Math.max(1, Math.ceil(Math.hypot(dx, dy) / 0.28));
    const sx = dx / steps, sy = dy / steps;
    for (let s = 0; s < steps; s++) {
      if (!this.collidesAt(nx + sx, ny, r)) nx += sx;
      if (!this.collidesAt(nx, ny + sy, r)) ny += sy;
    }
    return { x: nx, y: ny };
  }

  /** Есть ли прямая видимость (без учёта деревьев/низких укрытий). */
  segmentBlocked(x1, y1, x2, y2) {
    const dx = x2 - x1, dy = y2 - y1;
    const len = Math.hypot(dx, dy);
    if (len < 0.01) return false;
    const step = 0.36;
    const n = Math.ceil(len / step);
    for (let i = 1; i < n; i++) {
      const t = i / n;
      const px = x1 + dx * t, py = y1 + dy * t;
      for (const c of this.queryColliders(px, py, 0.12)) {
        if (!c.blockSight) continue;
        if (px > c.x && px < c.x + c.w && py > c.y && py < c.y + c.h) return true;
      }
    }
    return false;
  }

  isSheltered(x, y) {
    for (const s of this.shelters) {
      if (dist2(x, y, s.x, s.y) <= s.r * s.r) return true;
    }
    return false;
  }

  nearestSafeZoneDist(x, y) {
    let best = 1e9;
    for (const s of this.safeZones) {
      if (s.r <= 0) continue;
      const d = dist(x, y, s.x, s.y) - s.r;
      if (d < best) best = d;
    }
    return best;
  }

  inSafeZone(x, y, margin = 0) {
    for (const s of this.safeZones) {
      if (s.r > 0 && dist2(x, y, s.x, s.y) <= (s.r + margin) * (s.r + margin)) return true;
    }
    return false;
  }

  poiAt(x, y, pad = 0) {
    let best = null, bd = 1e9;
    for (const p of POIS) {
      const d = dist(x, y, p.x, p.y);
      if (d < (p.radius || 8) + pad && d < bd) { bd = d; best = p; }
    }
    return best;
  }

  nearestPoi(x, y, maxDist = 999) {
    let best = null, bd = maxDist;
    for (const p of POIS) {
      const d = dist(x, y, p.x, p.y);
      if (d < bd) { bd = d; best = p; }
    }
    return best ? { poi: best, d: bd } : null;
  }

  nearestCampfire(x, y, maxDist = 3.2) {
    let best = null, bd = maxDist;
    for (const c of this.campfires) {
      const d = dist(x, y, c.x, c.y);
      if (d < bd) { bd = d; best = c; }
    }
    return best ? { campfire: best, d: bd } : null;
  }

  nearestPoiOfType(x, y, type) {
    let best = null, bd = 1e9;
    for (const p of POIS) {
      if (p.type !== type) continue;
      const d = dist(x, y, p.x, p.y);
      if (d < bd) { bd = d; best = p; }
    }
    return best;
  }

  findFreeSpot(cx, cy, r = 0.45, maxR = 8) {
    if (!this.collidesAt(cx, cy, r) && this.isWalkableRaw(cx, cy)) return { x: cx, y: cy };
    for (let ring = 0.6; ring <= maxR; ring += 0.6) {
      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * TAU + ring * 0.7;
        const x = cx + Math.cos(a) * ring, y = cy + Math.sin(a) * ring;
        if (this.isWalkableRaw(x, y) && !this.collidesAt(x, y, r)) return { x, y };
      }
    }
    return null;
  }

  /* ---------------- чанки земли ---------------- */

  chunkCount() { return Math.ceil(WORLD_SIZE / CHUNK_SIZE); }

  keyOfChunk(cx, cy) { return cy * 100 + cx; }

  getVisibleChunks(camX, camY, width, height, zoom) {
    const du = width / (2 * ISO_X * zoom) + 2;
    const dv = height / (2 * ISO_Y * zoom) + 2;
    const u0 = camX - camY, v0 = camX + camY;
    let minX = 1e9, maxX = -1e9, minY = 1e9, maxY = -1e9;
    for (const [u, v] of [[u0 - du, v0 - dv], [u0 + du, v0 - dv], [u0 - du, v0 + dv], [u0 + du, v0 + dv]]) {
      const x = (u + v) / 2, y = (v - u) / 2;
      minX = Math.min(minX, x); maxX = Math.max(maxX, x);
      minY = Math.min(minY, y); maxY = Math.max(maxY, y);
    }
    const cc = this.chunkCount();
    return {
      x0: clamp(Math.floor(minX / CHUNK_SIZE) - 1, 0, cc - 1),
      x1: clamp(Math.floor(maxX / CHUNK_SIZE) + 1, 0, cc - 1),
      y0: clamp(Math.floor(minY / CHUNK_SIZE) - 1, 0, cc - 1),
      y1: clamp(Math.floor(maxY / CHUNK_SIZE) + 1, 0, cc - 1),
    };
  }

  getChunkCanvas(cx, cy) {
    const key = this.keyOfChunk(cx, cy);
    let cv = this.chunkCache.get(key);
    if (cv) return cv;
    if (typeof document === "undefined") return null;
    cv = document.createElement("canvas");
    cv.width = CHUNK_SIZE * 64;
    cv.height = CHUNK_SIZE * 32;
    const ctx = cv.getContext("2d");
    this.paintChunk(ctx, cx, cy);
    this.chunkCache.set(key, cv);
    this.chunkOrder.push(key);
    if (this.chunkOrder.length > this.chunkMax) {
      const old = this.chunkOrder.shift();
      this.chunkCache.delete(old);
    }
    return cv;
  }

  paintChunk(ctx, cx, cy) {
    const W = CHUNK_SIZE * 64;
    const ox = cx * CHUNK_SIZE, oy = cy * CHUNK_SIZE;
    const rng = mulberry32(hashString(`chunk:${cx}:${cy}:${this.seed}`));
    ctx.clearRect(0, 0, W, CHUNK_SIZE * 32);
    const P = (lx, ly) => [((lx - ly + CHUNK_SIZE) * 32), (lx + ly) * 16];

    // 1. Земля.
    for (let ly = 0; ly < CHUNK_SIZE; ly++) {
      for (let lx = 0; lx < CHUNK_SIZE; lx++) {
        const wx = ox + lx, wy = oy + ly;
        if (wx >= WORLD_SIZE || wy >= WORLD_SIZE) continue;
        const idx = wy * WORLD_SIZE + wx;
        const t = this.terrain[idx];
        const region = REGIONS[this.regionGrid[idx]] || REGIONS[0];
        const pal = PALETTES[region.id] || PALETTES.green_scar;
        const typeName = Object.keys(TERRAIN).find((k) => TERRAIN[k] === t)?.toLowerCase() || "grass";
        const colors = pal[typeName] || pal.grass;
        const h = hash2(wx, wy, 17);
        const base = colors[Math.floor(h * colors.length) % colors.length];
        const [px, py] = P(lx, ly);
        const topX = px, topY = py;
        const rightX = px + 32, rightY = py + 16;
        const bottomX = px, bottomY = py + 32;
        const leftX = px - 32, leftY = py + 16;
        ctx.beginPath();
        ctx.moveTo(topX, topY);
        ctx.lineTo(rightX, rightY);
        ctx.lineTo(bottomX, bottomY);
        ctx.lineTo(leftX, leftY);
        ctx.closePath();
        ctx.fillStyle = base;
        ctx.fill();
        // Легкая вариация тона (полупрозрачный слой).
        if (h > 0.6) {
          ctx.fillStyle = h > 0.86 ? "rgba(255,240,200,0.045)" : "rgba(0,0,0,0.06)";
          ctx.fill();
        }
        // Детализация по типу.
        this.paintTileDetail(ctx, lx, ly, wx, wy, t, region, pal, rng, P);
      }
    }

    // 2. Полы/площадки.
    for (const f of this.floors) {
      if (f.x + f.w < ox - 2 || f.x > ox + CHUNK_SIZE + 2 || f.y + f.h < oy - 2 || f.y > oy + CHUNK_SIZE + 2) continue;
      this.paintFloor(ctx, f, ox, oy, P);
    }

    // 3. Дороги и тропы.
    for (const rp of this.roadPoints) {
      const minX = Math.min(rp.x1, rp.x2), maxX = Math.max(rp.x1, rp.x2);
      const minY = Math.min(rp.y1, rp.y2), maxY = Math.max(rp.y1, rp.y2);
      if (maxX < ox - 8 || minX > ox + CHUNK_SIZE + 8 || maxY < oy - 8 || minY > oy + CHUNK_SIZE + 8) continue;
      this.paintRoadSegment(ctx, rp, ox, oy, P);
    }

    // 4. Мосты поверх дорог.
    for (let ly = 0; ly < CHUNK_SIZE; ly++) {
      for (let lx = 0; lx < CHUNK_SIZE; lx++) {
        const wx = ox + lx, wy = oy + ly;
        if (wx >= WORLD_SIZE || wy >= WORLD_SIZE) continue;
        const idx = wy * WORLD_SIZE + wx;
        if (!this.bridgeMask[idx]) continue;
        const [px, py] = P(lx, ly);
        ctx.save();
        ctx.beginPath();
        ctx.moveTo(px, py); ctx.lineTo(px + 32, py + 16); ctx.lineTo(px, py + 32); ctx.lineTo(px - 32, py + 16); ctx.closePath();
        ctx.fillStyle = "rgba(38,29,22,0.92)";
        ctx.fill();
        ctx.clip();
        ctx.strokeStyle = "rgba(190,150,100,0.35)";
        ctx.lineWidth = 1.2;
        for (let i = 0; i < 4; i++) {
          ctx.beginPath();
          ctx.moveTo(px - 30 + i * 14, py + 4 + i * 4);
          ctx.lineTo(px - 2 + i * 14, py + 28 + i * 4);
          ctx.stroke();
        }
        ctx.restore();
      }
    }

    // 5. Мелкие блики/пятна поверх.
    ctx.save();
    ctx.globalAlpha = 0.5;
    for (let i = 0; i < 14; i++) {
      const wx = ox + rng() * CHUNK_SIZE, wy = oy + rng() * CHUNK_SIZE;
      const [px, py] = P(wx - ox, wy - oy);
      const t = this.terrainAt(wx, wy);
      if (t === TERRAIN.WATER || t === TERRAIN.BRIDGE) continue;
      ctx.fillStyle = "rgba(0,0,0,0.12)";
      ctx.beginPath();
      ctx.ellipse(px, py, 10 + rng() * 14, 4 + rng() * 5, 0, 0, TAU);
      ctx.fill();
    }
    ctx.restore();
  }

  paintTileDetail(ctx, lx, ly, wx, wy, t, region, pal, rng, P) {
    const [px, py] = P(lx, ly);
    // Внутренняя точка тайла в экранных координатах.
    const bx = px, by = py + 16;
    if (t === TERRAIN.GRASS) {
      const n = 2 + Math.floor(rng() * 3);
      for (let i = 0; i < n; i++) {
        const ox = (rng() - 0.5) * 36, oy = (rng() - 0.5) * 16;
        const shade = rng() > 0.5 ? "rgba(190,220,140,0.28)" : "rgba(25,40,20,0.35)";
        ctx.strokeStyle = shade;
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(bx + ox, by + oy);
        ctx.lineTo(bx + ox + (rng() - 0.5) * 4, by + oy - 3 - rng() * 3);
        ctx.stroke();
      }
      if (rng() > 0.86) {
        ctx.fillStyle = ["rgba(230,210,140,0.5)", "rgba(200,160,190,0.45)", "rgba(220,220,210,0.4)"][Math.floor(rng() * 3)];
        ctx.beginPath();
        ctx.arc(bx + (rng() - 0.5) * 30, by + (rng() - 0.5) * 12, 1.5, 0, TAU);
        ctx.fill();
      }
    } else if (t === TERRAIN.FOREST) {
      for (let i = 0; i < 5; i++) {
        ctx.fillStyle = rng() > 0.5 ? "rgba(120,80,40,0.35)" : "rgba(20,32,18,0.4)";
        ctx.beginPath();
        ctx.ellipse(bx + (rng() - 0.5) * 40, by + (rng() - 0.5) * 18, 1.6 + rng() * 1.8, 0.8 + rng(), rng() * 3, 0, TAU);
        ctx.fill();
      }
    } else if (t === TERRAIN.DIRT) {
      for (let i = 0; i < 4; i++) {
        ctx.fillStyle = rng() > 0.5 ? "rgba(40,30,20,0.25)" : "rgba(210,190,150,0.16)";
        ctx.beginPath();
        ctx.arc(bx + (rng() - 0.5) * 40, by + (rng() - 0.5) * 16, 0.8 + rng() * 1.6, 0, TAU);
        ctx.fill();
      }
    } else if (t === TERRAIN.ROCK) {
      ctx.strokeStyle = "rgba(25,28,25,0.36)";
      ctx.lineWidth = 1.1;
      for (let i = 0; i < 2; i++) {
        ctx.beginPath();
        ctx.moveTo(bx - 20 + rng() * 20, by - 6 + rng() * 6);
        ctx.lineTo(bx + rng() * 18, by + rng() * 8);
        ctx.stroke();
      }
    } else if (t === TERRAIN.ASH) {
      for (let i = 0; i < 3; i++) {
        ctx.fillStyle = rng() > 0.45 ? "rgba(30,26,24,0.35)" : "rgba(190,170,140,0.14)";
        ctx.beginPath();
        ctx.ellipse(bx + (rng() - 0.5) * 40, by + (rng() - 0.5) * 16, 2 + rng() * 4, 1 + rng() * 2, rng() * 3, 0, TAU);
        ctx.fill();
      }
    } else if (t === TERRAIN.CRACKED) {
      ctx.strokeStyle = "rgba(18,16,14,0.55)";
      ctx.lineWidth = 1.3;
      ctx.beginPath();
      ctx.moveTo(bx - 22 + rng() * 12, by - 8 + rng() * 8);
      ctx.lineTo(bx - 4 + rng() * 10, by + rng() * 4);
      ctx.lineTo(bx + 8 + rng() * 12, by - 3 + rng() * 10);
      ctx.stroke();
    } else if (t === TERRAIN.WATER) {
      // Волны.
      ctx.strokeStyle = "rgba(170,225,220,0.17)";
      ctx.lineWidth = 1.2;
      for (let i = 0; i < 3; i++) {
        const yy = by - 6 + i * 6 + rng() * 4;
        ctx.beginPath();
        ctx.moveTo(bx - 22 + rng() * 10, yy);
        ctx.quadraticCurveTo(bx, yy - 3, bx + 16 + rng() * 8, yy);
        ctx.stroke();
      }
      ctx.fillStyle = "rgba(10,25,28,0.28)";
      ctx.beginPath();
      ctx.ellipse(bx + (rng() - 0.5) * 28, by + (rng() - 0.5) * 12, 6 + rng() * 8, 2 + rng() * 2, 0, 0, TAU);
      ctx.fill();
    } else if (t === TERRAIN.SWAMP) {
      for (let i = 0; i < 3; i++) {
        const ox = (rng() - 0.5) * 34, oy = (rng() - 0.5) * 14;
        ctx.strokeStyle = rng() > 0.5 ? "rgba(130,150,80,0.4)" : "rgba(20,28,18,0.4)";
        ctx.lineWidth = 1.1;
        ctx.beginPath();
        ctx.moveTo(bx + ox, by + oy);
        ctx.lineTo(bx + ox + (rng() - 0.5) * 4, by + oy - 5 - rng() * 4);
        ctx.stroke();
      }
      if (rng() > 0.5) {
        ctx.fillStyle = "rgba(20,34,32,0.35)";
        ctx.beginPath();
        ctx.ellipse(bx + (rng() - 0.5) * 26, by + (rng() - 0.5) * 10, 8 + rng() * 8, 2.5 + rng() * 2, 0, 0, TAU);
        ctx.fill();
      }
    } else if (t === TERRAIN.MUD) {
      ctx.fillStyle = "rgba(25,20,14,0.28)";
      ctx.beginPath();
      ctx.ellipse(bx + (rng() - 0.5) * 30, by + (rng() - 0.5) * 12, 8 + rng() * 8, 3 + rng() * 2, 0, 0, TAU);
      ctx.fill();
    } else if (t === TERRAIN.GRAVEL) {
      for (let i = 0; i < 5; i++) {
        ctx.fillStyle = rng() > 0.5 ? "rgba(220,215,200,0.2)" : "rgba(30,30,28,0.3)";
        ctx.beginPath();
        ctx.arc(bx + (rng() - 0.5) * 40, by + (rng() - 0.5) * 16, 0.9 + rng() * 1.3, 0, TAU);
        ctx.fill();
      }
    } else if (t === TERRAIN.CONCRETE) {
      ctx.strokeStyle = "rgba(20,20,18,0.3)";
      ctx.lineWidth = 1;
      if (rng() > 0.55) {
        ctx.beginPath();
        ctx.moveTo(bx - 28, by - 8 + rng() * 12);
        ctx.lineTo(bx + 28, by - 4 + rng() * 12);
        ctx.stroke();
      }
      if (rng() > 0.7) {
        ctx.fillStyle = "rgba(20,20,18,0.2)";
        ctx.beginPath();
        ctx.ellipse(bx + (rng() - 0.5) * 30, by + (rng() - 0.5) * 12, 4 + rng() * 6, 2 + rng() * 2, 0, 0, TAU);
        ctx.fill();
      }
    } else if (t === TERRAIN.ASPHALT) {
      ctx.fillStyle = rng() > 0.5 ? "rgba(0,0,0,0.14)" : "rgba(200,200,190,0.06)";
      ctx.beginPath();
      ctx.ellipse(bx + (rng() - 0.5) * 38, by + (rng() - 0.5) * 16, 4 + rng() * 7, 1.5 + rng() * 2, 0, 0, TAU);
      ctx.fill();
      if (rng() > 0.82) {
        ctx.strokeStyle = "rgba(180,170,140,0.2)";
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(bx - 14, by + (rng() - 0.5) * 8);
        ctx.lineTo(bx + 6, by + (rng() - 0.5) * 8);
        ctx.lineTo(bx + 18, by + (rng() - 0.5) * 8);
        ctx.stroke();
      }
    }
  }

  paintFloor(ctx, f, ox, oy, P) {
    const corners = [
      [f.x, f.y], [f.x + f.w, f.y], [f.x + f.w, f.y + f.h], [f.x, f.y + f.h],
    ].map(([wx, wy]) => P(wx - ox, wy - oy));
    const styles = {
      concrete: { fill: "#6f7068", edge: "rgba(25,25,22,0.55)", line: "rgba(35,35,30,0.32)", alpha: 0.7 },
      asphalt: { fill: "#3c403e", edge: "rgba(15,16,15,0.5)", line: "rgba(210,200,170,0.14)", alpha: 0.82 },
      wood: { fill: "#5a4530", edge: "rgba(28,20,12,0.6)", line: "rgba(20,14,8,0.35)", alpha: 0.9 },
      metal: { fill: "#4d514f", edge: "rgba(15,18,18,0.65)", line: "rgba(200,210,200,0.14)", alpha: 0.86 },
      canvas: { fill: "#6b6248", edge: "rgba(35,30,20,0.5)", line: "rgba(45,38,24,0.25)", alpha: 0.78 },
      dirt: { fill: "#675a44", edge: "rgba(35,28,18,0.3)", line: "rgba(40,32,22,0.18)", alpha: 0.6 },
    };
    const st = styles[f.style] || styles.concrete;
    ctx.save();
    ctx.globalAlpha = f.alpha != null ? f.alpha : st.alpha;
    ctx.beginPath();
    ctx.moveTo(corners[0][0], corners[0][1]);
    for (let i = 1; i < 4; i++) ctx.lineTo(corners[i][0], corners[i][1]);
    ctx.closePath();
    ctx.fillStyle = st.fill;
    ctx.fill();
    ctx.strokeStyle = st.edge;
    ctx.lineWidth = 1.5;
    ctx.stroke();
    // Швы.
    ctx.globalAlpha = (f.alpha != null ? f.alpha : st.alpha) * 0.7;
    ctx.strokeStyle = st.line;
    ctx.lineWidth = 1;
    const seam = 2;
    for (let gx = Math.ceil(f.x / seam) * seam; gx < f.x + f.w; gx += seam) {
      const [x1, y1] = P(gx - ox, f.y - oy);
      const [x2, y2] = P(gx - ox, f.y + f.h - oy);
      ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
    }
    for (let gy = Math.ceil(f.y / seam) * seam; gy < f.y + f.h; gy += seam) {
      const [x1, y1] = P(f.x - ox, gy - oy);
      const [x2, y2] = P(f.x + f.w - ox, gy - oy);
      ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
    }
    // Простые дефекты.
    const rng = mulberry32(hashString(`floor:${f.x}:${f.y}:${f.seed || 0}`));
    for (let i = 0; i < Math.min(12, Math.floor(f.w * f.h * 0.35)); i++) {
      const wx = f.x + rng() * f.w, wy = f.y + rng() * f.h;
      const [px, py] = P(wx - ox, wy - oy);
      ctx.fillStyle = rng() > 0.5 ? "rgba(20,18,15,0.22)" : "rgba(200,190,160,0.08)";
      ctx.beginPath();
      ctx.ellipse(px, py, 4 + rng() * 12, 2 + rng() * 4, 0, 0, TAU);
      ctx.fill();
    }
    ctx.restore();
  }

  paintRoadSegment(ctx, rp, ox, oy, P) {
    const [x1, y1] = P(rp.x1 - ox, rp.y1 - oy);
    const [x2, y2] = P(rp.x2 - ox, rp.y2 - oy);
    const isTrail = rp.kind === "trail";
    ctx.save();
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    // Тень/обочина.
    ctx.strokeStyle = isTrail ? "rgba(45,38,26,0.35)" : "rgba(16,17,16,0.45)";
    ctx.lineWidth = isTrail ? 18 : 32;
    ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
    // Покрытие.
    ctx.strokeStyle = isTrail ? "#6e5d44" : "#3d4140";
    ctx.lineWidth = isTrail ? 12 : 25;
    ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
    // Колея/блик.
    ctx.strokeStyle = isTrail ? "rgba(200,180,140,0.16)" : "rgba(160,170,160,0.13)";
    ctx.lineWidth = isTrail ? 4 : 10;
    ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
    // Разметка (только для широких дорог, пунктир).
    if (!isTrail) {
      ctx.setLineDash([14, 24]);
      ctx.strokeStyle = "rgba(215,200,150,0.24)";
      ctx.lineWidth = 2.2;
      ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
      ctx.setLineDash([]);
    }
    // Трещины.
    const len = Math.hypot(x2 - x1, y2 - y1);
    const n = Math.min(6, Math.floor(len / 70));
    const rng = mulberry32(hashString(`${rp.x1}:${rp.y1}:${rp.x2}:${rp.y2}`));
    for (let i = 0; i < n; i++) {
      const t = (i + 0.5) / n;
      const mx = lerp(x1, x2, t) + (rng() - 0.5) * 14;
      const my = lerp(y1, y2, t) + (rng() - 0.5) * 8;
      ctx.strokeStyle = "rgba(12,12,11,0.4)";
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      ctx.moveTo(mx - 8, my - 3);
      ctx.lineTo(mx - 1, my + 2);
      ctx.lineTo(mx + 7, my - 1);
      ctx.stroke();
    }
    ctx.restore();
  }
}

export function buildWorld(seed = 2027) {
  return new World(seed);
}
