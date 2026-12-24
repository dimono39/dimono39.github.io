/* ============================================================
   AETHERIA — 3D-режим от первого лица
   Three.js-слой поверх существующей игровой логики: мир, враги,
   магия и эффекты визуализируются в 3D, а симуляция остаётся
   той же самой (коллизии, ИИ, резонансы, босс).
   ============================================================ */
import * as THREE from "../vendor/three.module.min.js";
import { drawNpc, drawWaystone, drawChest, drawLoreStele, ELEMENTS } from "./art.js";
import { WORLD, WORLD_SIZE, SEA_LEVEL, REGION_BY_ID, hash2 } from "./terrain.js";

const H_SCALE = 90;       // вертикальный масштаб рельефа (заметные, но пологие холмы)
const EYE = 54;           // высота глаз над землёй
const FAR = 3400;         // дальность прорисовки
const TAU = Math.PI * 2;

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const lerp = (a, b, t) => a + (b - a) * t;

function cssColor(str) {
  if (typeof str !== "string") return new THREE.Color("#ffffff");
  if (str[0] === "#") return new THREE.Color(str);
  const m = str.match(/rgba?\(([^)]+)\)/);
  if (m) {
    const p = m[1].split(",").map((x) => parseFloat(x));
    return new THREE.Color(p[0] / 255, p[1] / 255, p[2] / 255);
  }
  return new THREE.Color(str);
}

function hex(c) {
  return new THREE.Color(c);
}

/* ---------- Текстуры из 2D-арта (билборды) ---------- */

function paint(game, drawFn, obj, w, h, time = 0, baseX = 0.5, baseY = 0.86) {
  const cv = document.createElement("canvas");
  cv.width = w; cv.height = h;
  const ctx = cv.getContext("2d");
  ctx.setTransform(1, 0, 0, 1, w * baseX - obj.x, h * baseY - obj.y);
  drawFn(ctx, obj, time);
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.minFilter = THREE.LinearFilter;
  tex.generateMipmaps = false;
  return { cv, tex };
}

function spriteFromCanvas(cv, opts = {}) {
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.minFilter = THREE.LinearFilter;
  tex.generateMipmaps = false;
  // Билборды-вырезки идут в непрозрачный проход с записью глубины:
  // так они корректно перекрываются домами, деревьями и рельефом.
  const mat = new THREE.SpriteMaterial(Object.assign({ map: tex, transparent: false, depthWrite: true, alphaTest: 0.0 }, opts));
  const sp = new THREE.Sprite(mat);
  return sp;
}

function glowTexture(color, inner = "rgba(255,255,255,0.9)") {
  const cv = document.createElement("canvas");
  cv.width = 128; cv.height = 128;
  const ctx = cv.getContext("2d");
  const g = ctx.createRadialGradient(64, 64, 2, 64, 64, 62);
  g.addColorStop(0, inner);
  g.addColorStop(0.35, color);
  g.addColorStop(1, "rgba(0,0,0,0)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

const glowTexCache = new Map();
function glowTex(color) {
  if (!glowTexCache.has(color)) glowTexCache.set(color, glowTexture(color));
  return glowTexCache.get(color);
}

/* ============================================================
   FPSView
   ============================================================ */

export class FPSView {
  constructor(game) {
    this.game = game;
    this.enabled = false;
    this.locked = false;
    this.yaw = Math.PI / 2;   // yaw=0 → север (-z); в начале смотрим на восток? поправим при спавне
    this.pitch = -0.06;
    this.sens = 0.0022;
    this.ready = false;

    this.canvas = document.getElementById("game3d");
    if (!this.canvas) {
      this.canvas = document.createElement("canvas");
      this.canvas.id = "game3d";
      this.canvas.setAttribute("aria-label", "Мир Аэтерии в 3D");
      document.body.appendChild(this.canvas);
    }

    this.renderer = new THREE.WebGLRenderer({ canvas: this.canvas, antialias: true, powerPreference: "high-performance" });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.6));
    this.renderer.setClearColor("#b9e2f2", 1); // страховка: фон неба, если купол вдруг не отрисуется
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.scene = new THREE.Scene();

    this.camera = new THREE.PerspectiveCamera(74, 1, 0.1, FAR + 300);
    this.camera.rotation.order = "YXZ";

    this._buildSky();
    this._buildLights();
    this._buildStaff();

    this.treeSprites = [];
    this._lastTreePos = { x: -1e9, y: -1e9 };
    this.decorSprites = [];
    this._lastDecorPos = { x: -1e9, y: -1e9 };
    this._decorTexCache = {};
    this.enemyGroups = new Map();
    this.bossGroup = null;
    this.projectiles = [];
    this.ringPool = [];
    this.beamPool = [];
    this.lightningPool = new Map();
    this.textPool = [];
    this.textCache = new Map();
    this.pickupPool = [];
    this.telegraphPool = [];
    this.buildingGlows = [];
    this.shrineBeams = [];
    this.campfireFlames = [];
    this.staticBuilt = false;

    this.particleCapacity = 1200;
    this._initParticles();

    this.walkPhase = 0;
    this.recoil = 0;
    this.prevAttackCd = 0;
    this.camY = null;

    this._bind();
    this.resize();
  }

  /* ---------- Небо ---------- */

  _buildSky() {
    this.skyUniforms = {
      top: { value: new THREE.Color("#2f5f9e") },
      bottom: { value: new THREE.Color("#b9e2f2") },
      sunDir: { value: new THREE.Vector3(0.4, 0.6, 0.5).normalize() },
      sunI: { value: 1.0 },
      starI: { value: 0.0 },
    };
    const mat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      uniforms: this.skyUniforms,
      vertexShader: `varying vec3 vDir;
        void main(){
          vDir = position;
          vec4 mv = modelViewMatrix * vec4(position,1.0);
          gl_Position = projectionMatrix * mv;
          gl_Position.z = gl_Position.w; // небо всегда сзади
        }`,
      fragmentShader: `
        varying vec3 vDir;
        uniform vec3 top; uniform vec3 bottom; uniform vec3 sunDir; uniform float sunI; uniform float starI;
        float hash3(vec3 p){ p = fract(p*0.3183099 + 0.1); p *= 17.0; return fract(p.x*p.y*p.z*(p.x+p.y+p.z)); }
        void main(){
          vec3 d = normalize(vDir);
          float h = clamp(d.y, -1.0, 1.0);
          vec3 col = mix(bottom, top, pow(max(h, 0.001), 0.62));
          col = mix(col, bottom, smoothstep(0.0, 0.12, -h) * 0.35);
          float sd = max(dot(d, normalize(sunDir)), 0.0);
          col += vec3(1.0, 0.72, 0.42) * pow(sd, 6.0) * sunI * 0.16;
          col += vec3(1.0, 0.86, 0.62) * pow(sd, 90.0) * sunI * 0.55;
          col += vec3(1.0, 0.95, 0.8) * pow(sd, 900.0) * sunI * 1.6;
          vec3 c = d * 140.0;
          vec3 id = floor(c);
          float st = hash3(id);
          vec3 f = fract(c) - 0.5;
          float star = step(0.5, st) * (1.0 - smoothstep(0.0, 0.03, length(f)));
          float tw = 0.55 + 0.45 * sin(starI * 1.0 + st * 40.0);
          col += vec3(0.85, 0.9, 1.0) * star * starI * tw * clamp(d.y, 0.0, 1.0);
          gl_FragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
        }`,
    });
    const sky = new THREE.Mesh(new THREE.SphereGeometry(FAR * 0.92, 24, 16), mat);
    sky.frustumCulled = false;
    sky.renderOrder = -10;
    this.scene.add(sky);
    this.skyMesh = sky;
    this.skyMat = mat;
  }

  _buildLights() {
    this.sun = new THREE.DirectionalLight("#fff1d6", 1.3);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(1024, 1024);
    this.sun.shadow.camera.left = -650;
    this.sun.shadow.camera.right = 650;
    this.sun.shadow.camera.top = 650;
    this.sun.shadow.camera.bottom = -650;
    this.sun.shadow.camera.near = 10;
    this.sun.shadow.camera.far = 3200;
    this.sun.shadow.bias = -0.0004;
    this.sun.shadow.normalBias = 0.6;
    this.scene.add(this.sun);
    this.scene.add(this.sun.target);
    this.hemi = new THREE.HemisphereLight("#cfe8ff", "#5d6a52", 0.9);
    this.scene.add(this.hemi);
    this.dayFill = new THREE.AmbientLight("#ffe9c8", 0.3);
    this.scene.add(this.dayFill);
    this.nightFill = new THREE.AmbientLight("#3a4f8f", 0.0);
    this.scene.add(this.nightFill);
    this.scene.fog = new THREE.Fog("#b9e2f2", 520, 2600);
  }

  /* ---------- Посох героя ---------- */

  _buildStaff() {
    this.staff = new THREE.Group();
    const rodMat = new THREE.MeshStandardMaterial({ color: "#5b3d24", roughness: 0.7 });
    const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.026, 0.9, 8), rodMat);
    rod.position.set(0, -0.05, 0);
    rod.rotation.z = 0.45;
    this.staff.add(rod);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.09, 0.02, 8, 24), new THREE.MeshStandardMaterial({ color: "#c9a35f", roughness: 0.4, metalness: 0.5 }));
    ring.position.set(0.05, 0.28, 0);
    ring.rotation.set(0.4, 0.9, 0.5);
    this.staff.add(ring);
    this.staffOrb = new THREE.Mesh(new THREE.SphereGeometry(0.075, 20, 16), new THREE.MeshStandardMaterial({ color: "#ff9650", emissive: "#ff9650", emissiveIntensity: 1.6, roughness: 0.35 }));
    this.staffOrb.position.set(0.07, 0.4, 0);
    this.staff.add(this.staffOrb);
    const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex("#ff9650"), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0.8 }));
    halo.scale.set(0.55, 0.55, 1);
    halo.position.copy(this.staffOrb.position);
    this.staff.add(halo);
    this.staffHalo = halo;
    this.staff.position.set(0.42, -0.34, -0.95);
    this.staff.rotation.y = -0.25;
    this.camera.add(this.staff);
    this.scene.add(this.camera);
  }

  /* ---------- Рельеф и вода ---------- */

  _buildTerrain() {
    const t = this.game.terrain;
    // Сетка вдвое грубее (64px) со сглаженными высотами: пологие склоны вместо обрывов,
    // и ~20 тыс. треугольников вместо 80 тыс.
    const coarse = 64;
    const cn = WORLD_SIZE / coarse + 1;
    const positions = new Float32Array(cn * cn * 3);
    const colors = new Float32Array(cn * cn * 3);
    const idx = [];
    for (let iy = 0; iy < cn; iy++) {
      for (let ix = 0; ix < cn; ix++) {
        const x = ix * coarse, y = iy * coarse;
        const h = this._smoothH(x, y);
        const gy = Math.max(-4, (h - SEA_LEVEL) * H_SCALE);
        const p = (iy * cn + ix) * 3;
        positions[p] = x; positions[p + 1] = gy; positions[p + 2] = y;
        const w = t.weightsAt(x, y);
        const mo = (t.noise.fbm(x * 0.0045, y * 0.0045, 3) + 1) * 0.5;
        // Для окраски убираем запечённый bias (деревни/дороги/арена): иначе штампованная суша
        // окрашивается как камень/снег, хотя это травянистая равнина.
        const gx = clamp(Math.round(x / t.step), 0, t.n - 1), gyi = clamp(Math.round(y / t.step), 0, t.n - 1);
        const bi = t.biased ? t.biased[gyi * t.n + gx] : 0;
        const hc = h - (bi || 0) * 0.8;
        const c = t.colorAt(x, y, hc, w, mo, 0, 0);
        colors[p] = Math.min(1, (c[0] / 255) * 1.15);
        colors[p + 1] = Math.min(1, (c[1] / 255) * 1.15);
        colors[p + 2] = Math.min(1, (c[2] / 255) * 1.15);
      }
    }
    for (let iy = 0; iy < cn - 1; iy++) {
      for (let ix = 0; ix < cn - 1; ix++) {
        const a = iy * cn + ix, b = a + 1, c = a + cn, d = c + 1;
        idx.push(a, d, b, a, c, d);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    geo.setAttribute("color", new THREE.BufferAttribute(colors, 3));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    const mat = new THREE.MeshStandardMaterial({ vertexColors: true, map: this._groundTexture(), roughness: 1.0, metalness: 0.0, side: THREE.DoubleSide });
    this.terrainMesh = new THREE.Mesh(geo, mat);
    this.terrainMesh.receiveShadow = true;
    this.scene.add(this.terrainMesh);
    this._buildRoads();

    const waterGeo = new THREE.PlaneGeometry(WORLD_SIZE + 400, WORLD_SIZE + 400);
    waterGeo.rotateX(-Math.PI / 2);
    this.water = new THREE.Mesh(waterGeo, new THREE.MeshStandardMaterial({ color: "#2a6f9e", transparent: true, opacity: 0.86, roughness: 0.25, metalness: 0.1 }));
    this.water.position.y = -0.8;
    this.scene.add(this.water);

    // Тёмный диск арены.
    const ringGeo = new THREE.RingGeometry(0.96, 1.0, 64);
    ringGeo.rotateX(-Math.PI / 2);
    const agy = this.groundAt(3200, 1120);
    const dark = new THREE.Mesh(new THREE.CircleGeometry(640, 64).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: "#0c1220", transparent: true, opacity: 0.55, depthWrite: false }));
    dark.position.set(3200, agy + 0.8, 1120);
    this.scene.add(dark);
    for (const [r, col] of [[640, "#b18cff"], [700, "#8fe6ff"]]) {
      const ring = new THREE.Mesh(ringGeo, new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.28, depthWrite: false, blending: THREE.AdditiveBlending }));
      ring.position.set(3200, agy + 1.2, 1120);
      ring.scale.set(r, r, r);
      this.scene.add(ring);
      this.arenaRings = this.arenaRings || [];
      this.arenaRings.push(ring);
    }
    // Колонны арены.
    const pillarMat = new THREE.MeshStandardMaterial({ color: "#4a5878", roughness: 0.8, flatShading: true });
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * TAU;
      const px = 3200 + Math.cos(a) * 620, pz = 1120 + Math.sin(a) * 620;
      const gy = this.groundAt(px, pz);
      const p = new THREE.Mesh(new THREE.CylinderGeometry(16, 20, 150, 8), pillarMat);
      p.position.set(px, gy + 75, pz);
      this.scene.add(p);
      const cap = new THREE.Mesh(new THREE.OctahedronGeometry(22, 0), new THREE.MeshBasicMaterial({ color: "#b18cff" }));
      cap.position.set(px, gy + 156, pz);
      this.scene.add(cap);
      this.arenaPillars = this.arenaPillars || [];
      this.arenaPillars.push(cap);
    }
    // Каменная площадь деревни.
    const plaza = new THREE.Mesh(new THREE.CircleGeometry(190, 48).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: "#b7ab86", transparent: true, opacity: 0.95, depthWrite: false, roughness: 1.0 }));
    plaza.position.set(WORLD.plaza.x, this.groundAt(WORLD.plaza.x, WORLD.plaza.y) + 0.7, WORLD.plaza.y);
    plaza.renderOrder = 1;
    this.scene.add(plaza);
  }

  groundAt(x, y) {
    return Math.max(-4, (this._smoothH(x, y) - SEA_LEVEL) * H_SCALE);
  }

  _smoothH(x, y) {
    const t = this.game.terrain;
    let s = 0, k = 0;
    for (let oy = -1; oy <= 1; oy++) {
      for (let ox = -1; ox <= 1; ox++) {
        const w = 1 / (1 + Math.abs(ox) + Math.abs(oy));
        s += t.heightAt(x + ox * t.step, y + oy * t.step) * w;
        k += w;
      }
    }
    return s / k;
  }

  /* ---------- Статика: постройки, святилища, обелиски ---------- */

  _buildStatic() {
    const g = this.game;
    const t = g.terrain;
    // Дома (билборды из 2D-арта).
    for (const b of g.buildings) this._buildHouse3D(b);
    // НИП.
    for (const npc of g.npcs) {
      const { cv } = paint(g, drawNpc, npc, 170, 240, 0);
      const sp = spriteFromCanvas(cv, { alphaTest: 0.05 });
      const gy = this.groundAt(npc.x, npc.y);
      sp.position.set(npc.x, gy + 0.3, npc.y);
      sp.scale.set(69, 98, 1);
      sp.center.set(0.5, 0.083);
      this.scene.add(sp);
    }
    // Обелиски.
    for (const wpt of g.waystones) {
      const { cv } = paint(g, drawWaystone, wpt, 220, 300, wpt.active ? 0 : 8);
      const sp = spriteFromCanvas(cv, { alphaTest: 0.05 });
      const gy = this.groundAt(wpt.x, wpt.y);
      sp.position.set(wpt.x, gy + 0.3, wpt.y);
      sp.scale.set(150, 205, 1);
      sp.center.set(0.5, 0.14);
      this.scene.add(sp);
      const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex("#8fe6ff"), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: wpt.active ? 0.75 : 0.22 }));
      glow.scale.set(120, 120, 1);
      glow.position.set(wpt.x, gy + 60, wpt.y);
      this.scene.add(glow);
      wpt._fpsGlow = glow;
    }
    // Сундуки.
    for (const c of g.chests) {
      const { cv } = paint(g, drawChest, c, 150, 130, c.opened ? 9 : 0);
      const sp = spriteFromCanvas(cv, { alphaTest: 0.05 });
      const gy = this.groundAt(c.x, c.y);
      sp.position.set(c.x, gy + 0.3, c.y);
      sp.scale.set(100, 87, 1);
      sp.center.set(0.5, 0.14);
      this.scene.add(sp);
      if (!c.opened) {
        const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex("#ffd682"), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0.55 }));
        glow.scale.set(90, 90, 1);
        glow.position.set(c.x, gy + 36, c.y);
        this.scene.add(glow);
        c._fpsGlow = glow;
      }
    }
    // Стелы.
    for (const l of g.lores) {
      const { cv } = paint(g, drawLoreStele, l, 190, 280, l.read ? 9 : 0);
      const sp = spriteFromCanvas(cv, { alphaTest: 0.05 });
      const gy = this.groundAt(l.x, l.y);
      sp.position.set(l.x, gy + 0.3, l.y);
      sp.scale.set(80, 117, 1);
      sp.center.set(0.5, 0.14);
      this.scene.add(sp);
    }
    // Святилища — 3D.
    for (const s of g.shrines) {
      const grp = new THREE.Group();
      const gy = this.groundAt(s.x, s.y);
      const ped = new THREE.Mesh(new THREE.CylinderGeometry(30, 36, 26, 10), new THREE.MeshStandardMaterial({ color: "#8d93a8", roughness: 0.7, flatShading: true }));
      ped.position.y = gy + 13;
      grp.add(ped);
      const info = ELEMENTS[s.element] || ELEMENTS.fire;
      const crystal = new THREE.Mesh(new THREE.OctahedronGeometry(22, 0), new THREE.MeshStandardMaterial({ color: "#ffffff", emissive: cssColor(info.color), emissiveIntensity: s.claimed ? 0.25 : 1.5, roughness: 0.25 }));
      crystal.position.y = gy + 52;
      crystal.rotation.y = s.seed;
      grp.add(crystal);
      const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex(info.color), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0.8 }));
      glow.scale.set(160, 160, 1);
      glow.position.y = gy + 58;
      grp.add(glow);
      const beam = new THREE.Mesh(new THREE.CylinderGeometry(10, 26, 300, 10, 1, true), new THREE.MeshBasicMaterial({ color: cssColor(info.color), transparent: true, opacity: s.claimed ? 0.04 : 0.13, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide }));
      beam.position.y = gy + 200;
      grp.add(beam);
      grp.position.set(s.x, 0, s.y);
      this.scene.add(grp);
      s._fps = { grp, crystal, glow, beam };
      this.shrineBeams.push(s._fps);
    }
    // Врата.
    const gate = g.gate;
    {
      const gy = this.groundAt(gate.x, gate.y);
      const mat = new THREE.MeshStandardMaterial({ color: "#8d93a8", roughness: 0.6, flatShading: true });
      for (const off of [-110, 110]) {
        const p = new THREE.Mesh(new THREE.BoxGeometry(30, 170, 30), mat);
        p.position.set(gate.x + off, gy + 85, gate.y);
        this.scene.add(p);
        const top = new THREE.Mesh(new THREE.BoxGeometry(30, 40, 30), new THREE.MeshStandardMaterial({ color: "#b18cff", emissive: "#b18cff", emissiveIntensity: 0.8, roughness: 0.4 }));
        top.position.set(gate.x + off, gy + 190, gate.y);
        this.scene.add(top);
      }
      const beam = new THREE.Mesh(new THREE.BoxGeometry(270, 22, 26), mat);
      beam.position.set(gate.x, gy + 160, gate.y);
      this.scene.add(beam);
      const gGlow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex("#ffd88a"), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0.5 }));
      gGlow.scale.set(420, 420, 1);
      gGlow.position.set(gate.x, gy + 200, gate.y);
      this.scene.add(gGlow);
      gate._fpsGlow = gGlow;
    }
    // Древо Зари.
    {
      const b = g.treeBig;
      const gy = this.groundAt(b.x, b.y);
      const grp = new THREE.Group();
      const trunk = new THREE.Mesh(new THREE.CylinderGeometry(10, 20, 120, 10), new THREE.MeshStandardMaterial({ color: "#6d4a2f", roughness: 0.9 }));
      trunk.position.y = gy + 60;
      grp.add(trunk);
      const canMat = new THREE.MeshStandardMaterial({ color: "#ffd98a", emissive: "#c98a2f", emissiveIntensity: 0.55, roughness: 0.8 });
      const spots = [[-34, 130, 40], [30, 140, 42], [0, 168, 46], [-24, 160, 30], [26, 165, 30]];
      for (const [dx, dy, r] of spots) {
        const blob = new THREE.Mesh(new THREE.SphereGeometry(r, 14, 12), canMat);
        blob.position.set(dx, gy + dy, 0);
        grp.add(blob);
      }
      const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex("#ffdd94"), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0.75 }));
      glow.scale.set(380, 380, 1);
      glow.position.y = gy + 150;
      grp.add(glow);
      grp.position.set(b.x, 0, b.y);
      this.scene.add(grp);
      this.dawnTree = grp;
    }
    // Костры.
    for (const c of g.campfires) {
      const grp = new THREE.Group();
      const gy = this.groundAt(c.x, c.y);
      const logMat = new THREE.MeshStandardMaterial({ color: "#5b3a24", roughness: 0.95 });
      for (const rot of [0.6, -0.6]) {
        const log = new THREE.Mesh(new THREE.CylinderGeometry(5, 5, 52, 7), logMat);
        log.rotation.z = rot;
        log.position.y = gy + 5;
        grp.add(log);
      }
      const flame = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex("#ffb066"), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0.9 }));
      flame.scale.set(70, 90, 1);
      flame.position.y = gy + 38;
      grp.add(flame);
      grp.position.set(c.x, 0, c.y);
      this.scene.add(grp);
      c._fpsFlame = flame;
      this.campfireFlames.push(flame);
    }
    // Окна домов светятся ночью.
    for (const light of g.buildingLights) {
      const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex("#ffd08a"), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0.0 }));
      sp.scale.set(light.r * 2, light.r * 2, 1);
      const gy = this.groundAt(light.x, light.y);
      sp.position.set(light.x, gy + 34, light.y);
      this.scene.add(sp);
      this.buildingGlows.push(sp);
    }
    this.staticBuilt = true;
  }

  _buildHouse3D(b) {
    const gy = this.groundAt(b.x, b.baseY);
    const pal = b.palette || { wall: "#d9c9a8", wallShade: "#b8a480", roof: "#315d77", roofLight: "#5b8fab", trim: "#54392a", beam: "#4a3226" };
    const w = b.w, wallH = b.depth, roofH = b.roofH;
    const d2 = Math.max(46, Math.round(w * 0.58));
    const grp = new THREE.Group();
    // Каменный цоколь.
    const base = new THREE.Mesh(new THREE.BoxGeometry(w + 10, 12, d2 + 10), new THREE.MeshStandardMaterial({ color: "#8c8579", roughness: 0.9 }));
    base.position.y = gy + 6;
    grp.add(base);
    // Стены.
    const walls = new THREE.Mesh(new THREE.BoxGeometry(w, wallH, d2), new THREE.MeshStandardMaterial({ color: cssColor(pal.wall), roughness: 0.85 }));
    walls.position.y = gy + 12 + wallH / 2;
    grp.add(walls);
    // Двускатная крыша (треугольная призма).
    const over = 14;
    const roofW = w + over * 2;
    const roofD = d2 + over * 2;
    const shape = new THREE.Shape();
    shape.moveTo(0, 0);
    shape.lineTo(roofW, 0);
    shape.lineTo(roofW / 2, roofH);
    shape.closePath();
    const roofGeo = new THREE.ExtrudeGeometry(shape, { depth: roofD, bevelEnabled: false });
    roofGeo.translate(-roofW / 2, 0, -roofD / 2);
    const roof = new THREE.Mesh(roofGeo, new THREE.MeshStandardMaterial({ color: cssColor(pal.roof), roughness: 0.8, flatShading: true }));
    roof.position.y = gy + 12 + wallH;
    grp.add(roof);
    // Дверь (фасад смотрит на юг, +z).
    const door = new THREE.Mesh(new THREE.BoxGeometry(30, 44, 4), new THREE.MeshStandardMaterial({ color: "#3a2518", roughness: 0.8 }));
    door.position.set(b.doorOffset || 0, gy + 12 + 22, d2 / 2 + 2);
    grp.add(door);
    // Окна с тёплым светом.
    const winMat = new THREE.MeshStandardMaterial({ color: "#3a2a1a", emissive: "#ffd08a", emissiveIntensity: 0.85, roughness: 0.5 });
    for (const wx of b.windows || [-w * 0.29, w * 0.29]) {
      if (Math.abs(wx - (b.doorOffset || 0)) < 40) continue;
      const win = new THREE.Mesh(new THREE.BoxGeometry(30, 36, 3), winMat);
      win.position.set(wx, gy + 12 + wallH * 0.55, d2 / 2 + 1.5);
      grp.add(win);
    }
    // Труба.
    const chimney = new THREE.Mesh(new THREE.BoxGeometry(12, 30, 12), new THREE.MeshStandardMaterial({ color: "#5c5f66", roughness: 0.9 }));
    chimney.position.set(w * 0.26, gy + 12 + wallH + roofH * 0.55, -d2 * 0.18);
    grp.add(chimney);
    grp.position.set(b.x, 0, b.baseY - d2 / 2);
    grp.traverse((o) => { if (o.isMesh) o.castShadow = true; });
    this.scene.add(grp);
    b._fpsHouse = grp;
  }

  /* ---------- Деревья (билборды вокруг камеры) ---------- */

  _ensureTrees() {
    const g = this.game;
    const p = g.player;
    if (!p || !this.staticBuilt) return;
    const dx = p.x - this._lastTreePos.x, dy = p.y - this._lastTreePos.y;
    if (dx * dx + dy * dy < 220 * 220) return;
    this._lastTreePos = { x: p.x, y: p.y };
    for (const sp of this.treeSprites) {
      this.scene.remove(sp);
      sp.material.map && sp.material.map.dispose();
      sp.material.dispose();
    }
    this.treeSprites = [];
    const R = 1500;
    const trees = g.renderer.getTrees({ x0: p.x - R, y0: p.y - R, x1: p.x + R, y1: p.y + R });
    for (const tree of trees) {
      const { cv } = paint(g, g.renderer.drawTree.bind(g.renderer), tree, 240, 300, 0);
      const sp = spriteFromCanvas(cv, { alphaTest: 0.05 });
      const gy = this.groundAt(tree.x, tree.y);
      const s = tree.size || 1;
      sp.position.set(tree.x, gy + 0.3, tree.y);
      sp.scale.set(220 * s, 280 * s, 1);
      sp.center.set(0.5, 0.14);
      sp.renderOrder = 1;
      this.scene.add(sp);
      this.treeSprites.push(sp);
    }
  }

  /* ---------- Враги ---------- */

  _groundTexture() {
    const cv = document.createElement("canvas");
    cv.width = 512; cv.height = 512;
    const ctx = cv.getContext("2d");
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, 512, 512);
    const cols = ["#4a7c33", "#5c8a3c", "#7d9257", "#8f8a5e", "#96a06b", "#a39a6e"];
    for (let i = 0; i < 9000; i++) {
      ctx.fillStyle = cols[(Math.random() * cols.length) | 0];
      ctx.globalAlpha = 0.04 + Math.random() * 0.07;
      const s = 1 + ((Math.random() * 4) | 0);
      ctx.fillRect((Math.random() * 512) | 0, (Math.random() * 512) | 0, s, s);
    }
    ctx.globalAlpha = 1;
    const tex = new THREE.CanvasTexture(cv);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(80, 80);
    return tex;
  }

  _buildRoads() {
    const t = this.game.terrain;
    const mat = new THREE.MeshStandardMaterial({ color: "#b39a6e", roughness: 1.0, transparent: true, opacity: 0.92, depthWrite: false });
    for (const path of t.paths) {
      const pts = path.samples;
      if (!pts || pts.length < 2) continue;
      const positions = new Float32Array(pts.length * 6);
      const idx = [];
      for (let i = 0; i < pts.length; i++) {
        const p = pts[i];
        const q = pts[i < pts.length - 1 ? i + 1 : i - 1];
        let dx = q.x - p.x, dy = q.y - p.y;
        const l = Math.hypot(dx, dy) || 1; dx /= l; dy /= l;
        const px = -dy, py = dx;
        const w = 42;
        positions[i * 6] = p.x + px * w;
        positions[i * 6 + 1] = this.groundAt(p.x + px * w, p.y + py * w) + 0.6;
        positions[i * 6 + 2] = p.y + py * w;
        positions[i * 6 + 3] = p.x - px * w;
        positions[i * 6 + 4] = this.groundAt(p.x - px * w, p.y - py * w) + 0.6;
        positions[i * 6 + 5] = p.y - py * w;
        if (i > 0) {
          const a = (i - 1) * 2;
          idx.push(a, a + 1, i * 2, a + 1, i * 2 + 1, i * 2);
        }
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
      geo.setIndex(idx);
      const mesh = new THREE.Mesh(geo, mat);
      mesh.renderOrder = 1;
      this.scene.add(mesh);
    }
  }

  _decorTex(kind) {
    if (this._decorTexCache[kind]) return this._decorTexCache[kind];
    const cv = document.createElement("canvas");
    const ctx = cv.getContext("2d");
    if (kind === "grass") {
      cv.width = 48; cv.height = 44;
      for (let i = 0; i < 7; i++) {
        const x0 = 6 + (i % 4) * 10 + Math.random() * 4;
        const h = 15 + Math.random() * 19;
        const bend = (Math.random() - 0.5) * 12;
        ctx.strokeStyle = ["#4e7d3a", "#5d8f43", "#477136"][i % 3];
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(x0, 42);
        ctx.quadraticCurveTo(x0 + bend * 0.5, 42 - h * 0.6, x0 + bend, 42 - h);
        ctx.stroke();
        ctx.fillStyle = "#9dbc54";
        ctx.beginPath();
        ctx.ellipse(x0 + bend, 42 - h, 2.4, 5, 0, 0, TAU);
        ctx.fill();
      }
    } else if (kind === "flower") {
      cv.width = 48; cv.height = 48;
      for (const [fx, col] of [[16, "#ffe9a3"], [34, "#ffd0dc"]]) {
        ctx.strokeStyle = "#3f7033";
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(fx, 46);
        ctx.quadraticCurveTo(fx - 2, 30, fx + 1, 18);
        ctx.stroke();
        ctx.fillStyle = col;
        for (let i = 0; i < 5; i++) {
          const a = (i / 5) * TAU;
          ctx.beginPath();
          ctx.ellipse(fx + 1 + Math.cos(a) * 4, 14 + Math.sin(a) * 4, 3.2, 2.2, a, 0, TAU);
          ctx.fill();
        }
        ctx.fillStyle = "#e8a33c";
        ctx.beginPath();
        ctx.arc(fx + 1, 14, 2.4, 0, TAU);
        ctx.fill();
      }
    } else if (kind === "bush") {
      cv.width = 64; cv.height = 48;
      ctx.fillStyle = "#2f5d33";
      ctx.beginPath(); ctx.ellipse(22, 32, 16, 13, 0, 0, TAU); ctx.fill();
      ctx.beginPath(); ctx.ellipse(42, 34, 15, 12, 0, 0, TAU); ctx.fill();
      ctx.beginPath(); ctx.ellipse(32, 24, 18, 14, 0, 0, TAU); ctx.fill();
      ctx.fillStyle = "#487a3d";
      ctx.beginPath(); ctx.ellipse(30, 20, 12, 9, 0, 0, TAU); ctx.fill();
      ctx.fillStyle = "#6d9a4e";
      ctx.beginPath(); ctx.ellipse(26, 16, 5, 3.6, -0.5, 0, TAU); ctx.fill();
    } else {
      cv.width = 64; cv.height = 48;
      ctx.fillStyle = "#8b8f96";
      ctx.beginPath();
      ctx.moveTo(8, 44); ctx.lineTo(14, 24); ctx.lineTo(30, 14); ctx.lineTo(48, 22); ctx.lineTo(56, 44);
      ctx.closePath(); ctx.fill();
      ctx.fillStyle = "#a9aeb5";
      ctx.beginPath();
      ctx.moveTo(18, 26); ctx.lineTo(30, 14); ctx.lineTo(42, 24); ctx.lineTo(32, 28);
      ctx.closePath(); ctx.fill();
      ctx.fillStyle = "#6d7278";
      ctx.beginPath(); ctx.ellipse(30, 42, 20, 6, 0, 0, TAU); ctx.fill();
    }
    const tex = new THREE.CanvasTexture(cv);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.minFilter = THREE.LinearFilter;
    this._decorTexCache[kind] = tex;
    return tex;
  }

  _regionAt(x, y) {
    const w = this.game.terrain.weightsAt(x, y);
    let best = "dawn", bv = -1;
    for (const id in w) if (w[id] > bv) { bv = w[id]; best = id; }
    return best;
  }

  _treeTypeFor(region, r2) {
    if (region === "forest") return r2 < 0.13 ? "mushroom" : "oak";
    if (region === "dawn") return r2 < 0.45 ? "blossom" : "dawnOak";
    if (region === "frost") return "pine";
    if (region === "fire") return r2 < 0.78 ? "ember" : "dead";
    if (region === "storm") return "twilight";
    return "astral";
  }

  _treeTex(type) {
    const key = "tree_" + type;
    if (this._decorTexCache[key]) return this._decorTexCache[key];
    const g = this.game;
    const fake = { x: 120, y: 250, type, size: 0.8, v: 0.5, v2: 0.5, region: "dawn", sway: 0 };
    const cv = document.createElement("canvas");
    cv.width = 240; cv.height = 300;
    const ctx = cv.getContext("2d");
    ctx.setTransform(1, 0, 0, 1, 120 - fake.x, 258 - fake.y);
    g.renderer.drawTree(ctx, fake, 0);
    const tex = new THREE.CanvasTexture(cv);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.minFilter = THREE.LinearFilter;
    this._decorTexCache[key] = tex;
    return tex;
  }

  _ensureDecor() {
    const g = this.game;
    const p = g.player;
    if (!p || !this.staticBuilt) return;
    const dx = p.x - this._lastDecorPos.x, dy = p.y - this._lastDecorPos.y;
    if (dx * dx + dy * dy < 110 * 110) return;
    this._lastDecorPos = { x: p.x, y: p.y };
    for (const sp of this.decorSprites) {
      this.scene.remove(sp);
      sp.material.dispose();
    }
    this.decorSprites = [];
    const cell = 64, R = 780;
    const x0 = Math.floor((p.x - R) / cell), x1 = Math.ceil((p.x + R) / cell);
    const y0 = Math.floor((p.y - R) / cell), y1 = Math.ceil((p.y + R) / cell);
    for (let iy = y0; iy <= y1; iy++) {
      for (let ix = x0; ix <= x1; ix++) {
        const x = (ix + 0.15 + hash2(ix, iy, 913) * 0.7) * cell;
        const y = (iy + 0.25 + hash2(ix, iy, 571) * 0.6) * cell;
        if (x < 90 || y < 90 || x > WORLD_SIZE - 90 || y > WORLD_SIZE - 90) continue;
        const terrain = g.terrain;
        if (!terrain.isWalkable(x, y) || terrain.isReserved(x, y)) continue;
        const r = hash2(ix, iy, 3017);
        let kind = null;
        if (r < 0.55) kind = "grass";
        else if (r < 0.66) kind = "flower";
        else if (r < 0.77) kind = "bush";
        else if (r < 0.84) kind = "rock";
        else if (r < 0.88) kind = "sapling";
        if (!kind) continue;
        const s = 0.75 + hash2(ix, iy, 417) * 0.9;
        let map = this._decorTex(kind);
        const mat = new THREE.SpriteMaterial({ map, transparent: false, depthWrite: true, alphaTest: 0.05 });
        const sp = new THREE.Sprite(mat);
        if (kind === "sapling") {
          map = this._treeTex(this._treeTypeFor(this._regionAt(x, y), hash2(ix, iy, 211)));
          mat.map = map;
          sp.scale.set(120 * s, 150 * s, 1);
          sp.center.set(0.5, 0.14);
        } else {
          const sc = kind === "grass" ? [16, 15] : kind === "flower" ? [15, 15] : kind === "bush" ? [28, 21] : [22, 15];
          sp.scale.set(sc[0] * s, sc[1] * s, 1);
          sp.center.set(0.5, 0.06);
        }
        // Поворот только там, где он не ломает силуэт: кусты и камни крутим свободно,
        // траве — лёгкий наклон от основания, цветам — чуть-чуть, саженцы строго вертикально.
        if (kind === "bush" || kind === "rock") mat.rotation = hash2(ix, iy, 89) * TAU;
        else if (kind === "grass") mat.rotation = (hash2(ix, iy, 89) - 0.5) * 0.5;
        else if (kind === "flower") mat.rotation = (hash2(ix, iy, 89) - 0.5) * 0.35;
        else mat.rotation = 0;
        const gy = this.groundAt(x, y);
        sp.position.set(x, gy + 0.4, y);
        sp.renderOrder = 1;
        this.scene.add(sp);
        this.decorSprites.push(sp);
      }
    }
  }

  _tintFor(e) {
    const tints = {
      dawn: { a: "#6fb45d", b: "#c8ed85", c: "#29563a", glow: "#e6ffad" },
      forest: { a: "#27806c", b: "#82e6c5", c: "#0d3b38", glow: "#9df7dc" },
      frost: { a: "#77b5cf", b: "#e3f7ff", c: "#25465e", glow: "#c7f3ff" },
      fire: { a: "#b45134", b: "#ffbe6c", c: "#4b1c1a", glow: "#ffc17a" },
      storm: { a: "#6756a8", b: "#c8b2ff", c: "#271c4d", glow: "#dcc9ff" },
      astral: { a: "#5589a8", b: "#c5f2ff", c: "#1c3049", glow: "#ffe9a6" },
    };
    return tints[e.region] || tints.astral;
  }

  _buildEnemy(e) {
    const tint = this._tintFor(e);
    const grp = new THREE.Group();
    const base = new THREE.Group();
    grp.add(base);
    if (e.type === "slime") {
      const body = new THREE.Mesh(new THREE.SphereGeometry(22, 20, 16), new THREE.MeshStandardMaterial({ color: tint.a, roughness: 0.55 }));
      body.scale.y = 0.62;
      body.position.y = 16;
      base.add(body);
      const shine = new THREE.Mesh(new THREE.SphereGeometry(14, 16, 12), new THREE.MeshStandardMaterial({ color: tint.b, roughness: 0.4 }));
      shine.scale.y = 0.5;
      shine.position.set(-6, 24, -2);
      base.add(shine);
      for (const ex of [-9, 9]) {
        const eye = new THREE.Mesh(new THREE.SphereGeometry(3.4, 8, 8), new THREE.MeshBasicMaterial({ color: "#101623" }));
        eye.position.set(ex, 26, 17);
        base.add(eye);
      }
      grp.userData.squash = body;
    } else if (e.type === "wolf") {
      const mat = new THREE.MeshStandardMaterial({ color: tint.c, roughness: 0.85, flatShading: true });
      const body = new THREE.Mesh(new THREE.BoxGeometry(40, 24, 22), mat);
      body.position.y = 26;
      base.add(body);
      const head = new THREE.Mesh(new THREE.BoxGeometry(18, 16, 18), mat);
      head.position.set(0, 42, 20);
      base.add(head);
      for (const ex of [-6, 6]) {
        const ear = new THREE.Mesh(new THREE.BoxGeometry(5, 11, 4), mat);
        ear.position.set(ex, 52, 22);
        ear.rotation.x = -0.4;
        base.add(ear);
      }
      for (const ex of [-5, 5]) {
        const eye = new THREE.Mesh(new THREE.SphereGeometry(2, 6, 6), new THREE.MeshBasicMaterial({ color: "#ffd76a" }));
        eye.position.set(ex, 43, 29);
        base.add(eye);
      }
      const legs = [];
      for (const [lx, lz] of [[-11, 10], [11, 10], [-11, -10], [11, -10]]) {
        const leg = new THREE.Mesh(new THREE.BoxGeometry(7, 22, 7), mat);
        leg.geometry.translate(0, -11, 0); // ось вращения сверху
        leg.position.set(lx, 11, lz);
        base.add(leg);
        legs.push(leg);
      }
      const tail = new THREE.Mesh(new THREE.BoxGeometry(6, 6, 20), mat);
      tail.position.set(0, 36, -20);
      base.add(tail);
      grp.userData.legs = legs;
      grp.userData.tail = tail;
    } else if (e.type === "wisp") {
      const core = new THREE.Mesh(new THREE.SphereGeometry(15, 18, 14), new THREE.MeshStandardMaterial({ color: "#ffffff", emissive: cssColor(tint.b), emissiveIntensity: 1.6, roughness: 0.3 }));
      core.position.y = 40;
      base.add(core);
      const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex(tint.glow), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0.85 }));
      glow.scale.set(110, 110, 1);
      glow.position.y = 42;
      grp.add(glow);
      grp.userData.glow = glow;
    } else {
      // golem
      const mat = new THREE.MeshStandardMaterial({ color: tint.c, roughness: 0.95, flatShading: true });
      const rng = (n) => ((e.seed * 1.7 * (n + 3)) % 1);
      const rocks = [[0, 30, 26], [-20, 16, 18], [20, 15, 18], [-8, 54, 20], [9, 56, 19]];
      const rockMeshes = [];
      for (const [rx, ry, rr] of rocks) {
        const rock = new THREE.Mesh(new THREE.SphereGeometry(rr * (0.9 + rng(rx) * 0.3), 10, 8), mat);
        rock.position.set(rx, ry, 0);
        base.add(rock);
        rockMeshes.push(rock);
      }
      const info = ELEMENTS[e.shrineElement || "frost"] || ELEMENTS.frost;
      const crystal = new THREE.Mesh(new THREE.OctahedronGeometry(11, 0), new THREE.MeshStandardMaterial({ color: "#ffffff", emissive: cssColor(info.color), emissiveIntensity: 1.4, roughness: 0.3 }));
      crystal.position.y = 84;
      base.add(crystal);
      grp.userData.rocks = rockMeshes;
      grp.userData.crystal = crystal;
    }
    // Тень-круг на земле.
    const shadow = new THREE.Mesh(new THREE.CircleGeometry(e.radius * 1.05, 24).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: "#050914", transparent: true, opacity: 0.3, depthWrite: false }));
    shadow.position.y = 0.4;
    grp.add(shadow);
    grp.scale.setScalar(e.scale || 1);
    grp.traverse((o) => { if (o.isMesh) o.castShadow = true; });
    this.scene.add(grp);
    grp.userData.base = base;
    grp.userData.enemy = e;
    grp.userData.shadow = shadow;
    return grp;
  }

  _buildBoss(b) {
    const grp = new THREE.Group();
    const core = new THREE.Mesh(new THREE.SphereGeometry(58, 28, 22), new THREE.MeshStandardMaterial({ color: "#141030", emissive: "#2a1e5e", emissiveIntensity: 0.6, roughness: 0.5, flatShading: true }));
    grp.add(core);
    // Кольцо-корона вокруг ядра.
    const ring = new THREE.Mesh(new THREE.TorusGeometry(84, 5, 10, 48), new THREE.MeshStandardMaterial({ color: "#0e0a22", emissive: "#b18cff", emissiveIntensity: 0.9, roughness: 0.4 }));
    ring.rotation.x = Math.PI / 2.4;
    grp.add(ring);
    const eyeTex = (() => {
      const cv = document.createElement("canvas");
      cv.width = 128; cv.height = 128;
      const ctx = cv.getContext("2d");
      const g = ctx.createRadialGradient(64, 64, 2, 64, 64, 62);
      g.addColorStop(0, "#ff9a6a");
      g.addColorStop(0.4, "#b32a4e");
      g.addColorStop(1, "rgba(0,0,0,0)");
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, 128, 128);
      ctx.fillStyle = "#1a0c14";
      ctx.beginPath();
      ctx.ellipse(64, 64, 26, 9, 0.4, 0, TAU);
      ctx.fill();
      const tex = new THREE.CanvasTexture(cv);
      tex.colorSpace = THREE.SRGBColorSpace;
      return tex;
    })();
    const eye = new THREE.Sprite(new THREE.SpriteMaterial({ map: eyeTex, transparent: true, depthWrite: false, depthTest: true, blending: THREE.AdditiveBlending, opacity: 0.95 }));
    eye.scale.set(104, 104, 1);
    grp.add(eye);
    const shards = new THREE.Group();
    const shardGeo = new THREE.OctahedronGeometry(13, 0);
    for (let i = 0; i < 7; i++) {
      const mat = new THREE.MeshStandardMaterial({ color: "#ffffff", emissive: "#b18cff", emissiveIntensity: 1.5, roughness: 0.3 });
      const sh = new THREE.Mesh(shardGeo, mat);
      const a = (i / 7) * TAU;
      sh.position.set(Math.cos(a) * 104, Math.sin(a * 3) * 26, Math.sin(a) * 104);
      shards.add(sh);
    }
    grp.add(shards);
    const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex("#b18cff"), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0.7 }));
    glow.scale.set(250, 250, 1);
    glow.position.y = 4;
    grp.add(glow);
    const shadow = new THREE.Mesh(new THREE.CircleGeometry(150, 28).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: "#050914", transparent: true, opacity: 0.35, depthWrite: false }));
    shadow.position.y = 0.4;
    grp.add(shadow);
    this.scene.add(grp);
    grp.userData = { core, eye, ring, shards, glow, shadow, boss: b };
    return grp;
  }

  _syncEnemies(time) {
    const g = this.game;
    const p = g.player;
    for (const e of g.enemies) {
      if (e.isBoss) continue; // босс строится отдельно
      let grp = this.enemyGroups.get(e.uid);
      if (e.dead) {
        if (grp) { this.scene.remove(grp); this.enemyGroups.delete(e.uid); }
        continue;
      }
      const d = Math.hypot(e.x - p.x, e.y - p.y);
      if (d > 1700) {
        if (grp) { this.scene.remove(grp); this.enemyGroups.delete(e.uid); }
        continue;
      }
      if (!grp) {
        grp = this._buildEnemy(e);
        this.enemyGroups.set(e.uid, grp);
      }
      const gy = this.groundAt(e.x, e.y);
      const moving = Math.hypot(e.vx || 0, e.vy || 0) > 20;
      grp.position.set(e.x, gy + (e.type === "wisp" ? 8 : 0), e.y);
      // При движении разворачиваемся по вектору движения, иначе — на героя.
      if (moving) {
        grp.rotation.y = Math.atan2(e.vx || 0, e.vy || 0);
      } else {
        const dx = p.x - e.x, dz = p.y - e.y;
        grp.rotation.y = Math.atan2(dx, dz);
      }
      if (e.type === "slime" && grp.userData.squash) {
        const hop = moving ? Math.abs(Math.sin(time * 7 + e.seed * 7)) * 5 : 0;
        grp.position.y += hop;
        const squ = Math.sin(time * (moving ? 9 : 4.5) + e.seed * 7) * (moving ? 0.12 : 0.08);
        grp.userData.squash.scale.set(1 + squ * 0.55, 0.62 * (1 - squ), 1 + squ * 0.4);
      }
      if (e.type === "wolf") {
        grp.userData.base.position.y = moving ? Math.abs(Math.sin(time * 10 + e.seed)) * 3 : Math.sin(time * 2 + e.seed) * 0.8;
        const legs = grp.userData.legs || [];
        for (let i = 0; i < legs.length; i++) {
          legs[i].rotation.x = moving ? Math.sin(time * 11 + e.seed + i * Math.PI) * 0.55 : 0;
        }
        if (grp.userData.tail) grp.userData.tail.rotation.y = Math.sin(time * 6 + e.seed) * 0.35;
      }
      if (e.type === "golem") {
        grp.userData.base.position.y = moving ? Math.abs(Math.sin(time * 2.4 + e.seed)) * 2 : Math.sin(time * 1.2 + e.seed) * 1.2;
        const rocks = grp.userData.rocks || [];
        for (let i = 0; i < rocks.length; i++) rocks[i].rotation.z = Math.sin(time * 1.4 + e.seed + i) * 0.06;
        if (grp.userData.crystal) {
          grp.userData.crystal.rotation.y = time * 0.8;
          grp.userData.crystal.material.emissiveIntensity = 1.2 + Math.sin(time * 3 + e.seed) * 0.5;
        }
      }
      if (e.type === "wisp") {
        grp.userData.glow.scale.setScalar(110 + Math.sin(time * 4 + e.seed) * 16);
        grp.position.y += Math.sin(time * 2.2 + e.seed) * 3;
      }
      if (e.hitFlash > 0 && grp.userData.base) {
        grp.userData.base.traverse((o) => { if (o.isMesh && o.material && o.material.emissive) o.material.emissiveIntensity = 2.2; });
      } else if (grp.userData.base) {
        grp.userData.base.traverse((o) => { if (o.isMesh && o.material && o.material.emissive) o.material.emissiveIntensity = o.userData.baseEmissive || 1; });
      }
    }
    // Босс.
    const b = g.boss;
    if (b && !b.dead) {
      if (!this.bossGroup) { this.bossGroup = this._buildBoss(b); this.scene.add(this.bossGroup); }
      const gy = this.groundAt(b.x, b.y);
      const hover = 110 + Math.sin(time * 1.6 + b.hoverPhase) * 14;
      this.bossGroup.position.set(b.x, gy + hover, b.y);
      this.bossGroup.userData.shadow.position.y = -hover + 0.6; // тень остаётся на земле
      this.bossGroup.userData.shards.rotation.y = time * 0.5;
      this.bossGroup.userData.shards.rotation.x = Math.sin(time * 0.3) * 0.2;
      const phase = b.phase || 1;
      this.bossGroup.userData.glow.material.color.set(phase >= 3 ? "#ff9a6a" : "#b18cff");
      this.bossGroup.userData.glow.material.opacity = 0.65 + Math.sin(time * 2.2) * 0.15;
      this.bossGroup.userData.core.scale.setScalar(phase >= 3 ? 1.18 : 1 + (phase - 1) * 0.06);
      this.bossGroup.userData.ring.rotation.z = time * 0.6;
      // Глаз всегда смотрит на камеру.
      const toCam = new THREE.Vector3().subVectors(this.camera.position, this.bossGroup.position).normalize();
      this.bossGroup.userData.eye.position.copy(toCam).multiplyScalar(56);
    } else if (this.bossGroup) {
      this.scene.remove(this.bossGroup);
      this.bossGroup = null;
    }
  }

  /* ---------- Снаряды и эффекты ---------- */

  _take(list, pool, make) {
    let obj = pool.pop();
    if (!obj) obj = make();
    list.push(obj);
    return obj;
  }

  _initParticles() {
    const cap = this.particleCapacity;
    const geo = new THREE.BufferGeometry();
    this._particlePos = new Float32Array(cap * 3);
    this._particleCol = new Float32Array(cap * 3);
    geo.setAttribute("position", new THREE.BufferAttribute(this._particlePos, 3));
    geo.setAttribute("color", new THREE.BufferAttribute(this._particleCol, 3));
    const mat = new THREE.PointsMaterial({ size: 6, sizeAttenuation: true, vertexColors: true, map: glowTex("rgba(255,255,255,0.9)"), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0.9 });
    this.particlePoints = new THREE.Points(geo, mat);
    this.particlePoints.frustumCulled = false;
    this.scene.add(this.particlePoints);
  }

  _syncEffects(time) {
    const g = this.game;
    const active = [];
    // Снаряды.
    const projPool = this.projectiles;
    const used = new Set();
    for (const pr of g.projectiles) {
      let sp = projPool.find((x) => !used.has(x));
      if (!sp) {
        sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex("#ffffff"), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0.95 }));
        this.scene.add(sp);
        projPool.push(sp);
      }
      used.add(sp);
      const info = ELEMENTS[pr.element] || ELEMENTS.fire;
      sp.material.map = glowTex(info.color);
      sp.material.color.set("#ffffff");
      const gy = this.groundAt(pr.x, pr.y);
      sp.position.set(pr.x, gy + 26, pr.y);
      const s = (pr.radius || 12) * 2.6;
      sp.scale.set(s, s, 1);
    }
    for (const sp of projPool) if (!used.has(sp)) sp.visible = false; else sp.visible = true;
    // Кольца.
    const rings = [];
    for (const ef of g.effects) {
      if (ef.type !== "ring") continue;
      const t = 1 - ef.life / ef.maxLife;
      const r = lerp(ef.r0, ef.r1, t);
      let ring = this.ringPool.pop();
      if (!ring) {
        const geo = new THREE.RingGeometry(0.9, 1.0, 48);
        geo.rotateX(-Math.PI / 2);
        ring = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide }));
        this.scene.add(ring);
      }
      ring.material.color.copy(cssColor(ef.color));
      ring.material.opacity = (1 - t) * 0.85;
      const gy = this.groundAt(ef.x, ef.y);
      ring.position.set(ef.x, gy + 1.6, ef.y);
      ring.scale.set(r * 2, r * 2, 1);
      ring.visible = true;
      rings.push(ring);
    }
    for (const ring of this.ringPool) ring.visible = false;
    this.ringPool = rings;
    // Молнии.
    const seenL = new Set();
    for (const ef of g.effects) {
      if (ef.type !== "lightning") continue;
      seenL.add(ef.id);
      let line = this.lightningPool.get(ef.id);
      if (!line) {
        const geo = new THREE.BufferGeometry();
        line = new THREE.Line(geo, new THREE.LineBasicMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
        this.scene.add(line);
        this.lightningPool.set(ef.id, line);
      }
      const pts = [];
      for (const pt of ef.points) {
        const gy = this.groundAt(pt.x, pt.y);
        pts.push(new THREE.Vector3(pt.x, gy + 26, pt.y));
      }
      if (pts.length > 1) {
        line.geometry.setFromPoints(pts);
        line.material.color.copy(cssColor(ef.color));
        line.material.opacity = clamp(ef.life / ef.maxLife, 0, 1);
        line.visible = true;
      }
    }
    for (const [id, line] of this.lightningPool) {
      if (!seenL.has(id)) { this.lightningPool.delete(id); this.scene.remove(line); line.geometry.dispose(); line.material.dispose(); }
    }
    // Лучи ульты.
    const beams = [];
    for (const ef of g.effects) {
      if (ef.type !== "beam") continue;
      const t = 1 - ef.life / ef.maxLife;
      let beam = this.beamPool.pop();
      if (!beam) {
        beam = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 1, 8, 1, true), new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide }));
        this.scene.add(beam);
      }
      beam.material.color.copy(cssColor(ef.color));
      beam.material.opacity = (1 - t) * 0.85;
      const gy = this.groundAt(ef.x, ef.y);
      const h = 190 + t * 130;
      beam.position.set(ef.x, gy + h / 2, ef.y);
      beam.scale.set(ef.width, h, ef.width);
      beam.visible = true;
      beams.push(beam);
    }
    for (const beam of this.beamPool) beam.visible = false;
    this.beamPool = beams;
    // Летающий текст.
    const texts = [];
    for (const ef of g.effects) {
      if (ef.type !== "text") continue;
      const t = 1 - ef.life / ef.maxLife;
      let key = ef.text + "|" + ef.color;
      let sp = this.textPool.pop();
      if (!sp) {
        sp = new THREE.Sprite(new THREE.SpriteMaterial({ transparent: true, depthWrite: false }));
        this.scene.add(sp);
        this.textPool.push(sp);
        this.textPool.pop();
      }
      let tex = this.textCache.get(key);
      if (!tex) {
        const cv = document.createElement("canvas");
        cv.width = 256; cv.height = 64;
        const ctx = cv.getContext("2d");
        ctx.font = "700 " + (ef.crit ? 30 : 24) + "px Georgia, serif";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.lineWidth = 5;
        ctx.strokeStyle = "rgba(4,7,16,0.9)";
        ctx.strokeText(ef.text, 128, 32);
        ctx.fillStyle = ef.color;
        ctx.fillText(ef.text, 128, 32);
        tex = new THREE.CanvasTexture(cv);
        tex.colorSpace = THREE.SRGBColorSpace;
        tex.minFilter = THREE.LinearFilter;
        this.textCache.set(key, tex);
        if (this.textCache.size > 120) { const first = this.textCache.keys().next().value; this.textCache.delete(first); }
      }
      sp.material.map = tex;
      sp.material.opacity = clamp(ef.life / ef.maxLife * 1.4, 0, 1);
      sp.material.color.set("#ffffff");
      sp.material.rotation = 0;
      const gy = this.groundAt(ef.x, ef.y);
      sp.position.set(ef.x, gy + 78 + t * 52, ef.y);
      const w = Math.max(60, ef.text.length * 16);
      sp.scale.set(w, 32, 1);
      sp.visible = true;
      texts.push(sp);
    }
    for (const sp of this.textPool) sp.visible = false;
    this.textPool = texts;
    // Телеграфы.
    const tels = [];
    for (const tg of g.telegraphs) {
      const t = 1 - tg.time / tg.maxTime;
      let ring = this.telegraphPool.pop();
      if (!ring) {
        const geo = new THREE.RingGeometry(0.92, 1.0, 44);
        geo.rotateX(-Math.PI / 2);
        ring = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide }));
        this.scene.add(ring);
      }
      ring.material.color.copy(cssColor(tg.color || "#ff8d7a"));
      ring.material.opacity = 0.28 + 0.2 * Math.sin(time * 14) * (t > 0.75 ? 1 : 0.4);
      ring.material.blending = THREE.NormalBlending;
      const gy = this.groundAt(tg.x, tg.y);
      ring.position.set(tg.x, gy + 1.4, tg.y);
      const r = tg.radius * (t > 0.75 ? lerp(1.15, 1.0, (t - 0.75) / 0.25) : 1);
      ring.scale.set(r * 2, r * 2, 1);
      ring.visible = true;
      tels.push(ring);
    }
    for (const ring of this.telegraphPool) ring.visible = false;
    this.telegraphPool = tels;
    // Подбираемые предметы.
    const pickups = [];
    for (const q of g.pickups) {
      let sp = this.pickupPool.pop();
      if (!sp) {
        sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex("#ffd88a"), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0.95 }));
        this.scene.add(sp);
      }
      const col = q.type === "gold" ? "#ffd88a" : q.type === "xp" ? "#8fe6ff" : "#ffb1c0";
      sp.material.map = glowTex(col);
      const gy = this.groundAt(q.x, q.y);
      sp.position.set(q.x, gy + 20 + Math.sin(time * 4 + (q.seed || 0)) * 5, q.y);
      sp.scale.set(30, 30, 1);
      sp.visible = true;
      pickups.push(sp);
    }
    for (const sp of this.pickupPool) sp.visible = false;
    this.pickupPool = pickups;
    // Частицы.
    const parts = g.particles;
    const count = Math.min(parts.length, this.particleCapacity);
    const pos = this._particlePos, col = this._particleCol;
    for (let i = 0; i < count; i++) {
      const pt = parts[i];
      const gy = this.groundAt(pt.x, pt.y);
      pos[i * 3] = pt.x;
      pos[i * 3 + 1] = gy + 16 + clamp(-pt.vy * 0.12, -6, 44);
      pos[i * 3 + 2] = pt.y;
      const c = cssColor(pt.color);
      col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b;
    }
    this.particlePoints.geometry.attributes.position.needsUpdate = true;
    this.particlePoints.geometry.attributes.color.needsUpdate = true;
    this.particlePoints.geometry.setDrawRange(0, count);
    this.particlePoints.visible = count > 0;
  }

  /* ---------- Небо и освещение по времени суток ---------- */

  _syncDay(time) {
    const g = this.game;
    const day = g.getDayInfo ? g.getDayInfo() : { d: 0.4, darkness: 0 };
    if (!Number.isFinite(day.d)) day.d = 0.4;
    if (!Number.isFinite(day.darkness)) day.darkness = 0;
    const dark = clamp(day.darkness, 0, 1);
    const elev = Math.sin((day.d - 0.25) * TAU);
    // Солнце для освещения не опускаем слишком низко, чтобы виды «против света» не тонули в черноте.
    const lElev = Math.max(elev, 0.2);
    const az = 2.6;
    const sunDir = new THREE.Vector3(Math.cos(az) * Math.cos(Math.asin(clamp(lElev, -1, 1)) * 0.9), lElev, Math.sin(az) * Math.cos(Math.asin(clamp(lElev, -1, 1)) * 0.9)).normalize();
    // Солнце следует за героем, чтобы карта теней всегда накрывала его окрестности.
    const p = this.game.player;
    const cx = p ? p.x : 3200, cz = p ? p.y : 3200;
    this.sun.position.set(cx + sunDir.x * 1200, sunDir.y * 1200, cz + sunDir.z * 1200);
    this.sun.target.position.set(cx, 0, cz);
    this.sun.intensity = lerp(0.85, 0.06, dark);
    this.sun.color.set(lerp(0xfff3de, 0x9db8ff, dark));
    this.sun.castShadow = dark < 0.4;
    this.hemi.intensity = lerp(0.5, 0.14, dark);
    this.dayFill.intensity = lerp(0.1, 0.0, dark);
    this.nightFill.intensity = lerp(0, 0.25, dark);
    const top = new THREE.Color().lerpColors(new THREE.Color("#2f5f9e"), new THREE.Color("#0a1030"), dark);
    const bottom = new THREE.Color().lerpColors(new THREE.Color("#b9e2f2"), new THREE.Color("#232e63"), dark);
    this.skyUniforms.top.value.copy(top);
    this.skyUniforms.bottom.value.copy(bottom);
    this.skyUniforms.sunDir.value.copy(sunDir);
    this.skyUniforms.sunI.value = lerp(1, 0.06, clamp(-elev * 6, 0, 1));
    this.skyUniforms.starI.value = dark;
    this.scene.fog.color.copy(bottom);
    this.scene.fog.near = 500 + dark * 260;
    this.scene.fog.far = 2500 - dark * 500;
    this.renderer.setClearColor(bottom, 1);
    for (const glow of this.buildingGlows) glow.material.opacity = 0.18 + dark * 0.6;
    for (const s of this.shrineBeams) s.beam.material.opacity = 0.13 * (0.5 + dark);
  }

  /* ---------- Основной цикл ---------- */

  update(dt, time) {
    if (!this.ready) {
      if (!this.game.worldReady) return;
      this._buildTerrain();
      this._buildStatic();
      this.ready = true;
      this._lastTreePos = { x: -1e9, y: -1e9 };
    }
    const g = this.game;
    const p = g.player;
    if (!p) return;
    const gy = this.groundAt(p.x, p.y);
    const moving = Math.hypot(p.vx || 0, p.vy || 0) > 30 || p.dashT > 0;
    this.walkPhase += dt * (moving ? 11 : 0);
    const bobY = moving ? Math.abs(Math.sin(this.walkPhase)) * 3.4 : Math.sin(time * 1.4) * 0.6;
    const targetY = gy + EYE + bobY;
    if (this.camY === null) this.camY = targetY;
    this.camY += (targetY - this.camY) * (1 - Math.exp(-Math.max(dt, 0.001) * 12));
    this.camera.position.set(p.x + Math.sin(this.walkPhase * 0.5) * (moving ? 0.35 : 0), this.camY, p.y);
    this.camera.rotation.y = this.yaw;
    this.camera.rotation.x = clamp(this.pitch, -1.2, 1.2);
    // Купол неба всегда вокруг камеры, иначе он останется в центре мира.
    this.skyMesh.position.copy(this.camera.position);
    // Отдача посоха.
    const castNow = p.attackCd > this.prevAttackCd + 0.05;
    if (castNow) this.recoil = 1;
    this.prevAttackCd = p.attackCd;
    this.recoil = Math.max(0, this.recoil - dt * 7);
    const info = ELEMENTS[p.element] || ELEMENTS.fire;
    const c = cssColor(info.color);
    this.staffOrb.material.color.copy(c);
    this.staffOrb.material.emissive.copy(c);
    this.staffHalo.material.map = glowTex(info.color);
    this.staff.position.set(0.42 + bobY * 0.006, -0.34 + bobY * 0.008, -0.95 + this.recoil * 0.14);
    this.staff.rotation.y = -0.25 - this.recoil * 0.12;
    this._syncDay(time);
    this._ensureTrees();
    this._ensureDecor();
    this._syncEnemies(time);
    this._syncEffects(time);
    // Пульсация кристаллов и костров.
    for (const s of this.shrineBeams) {
      s.crystal.rotation.y = time * 0.5;
      s.glow.material.opacity = 0.6 + Math.sin(time * 2.4 + s.crystal.position.x) * 0.2;
    }
    for (const f of this.campfireFlames) {
      const fl = 1 + Math.sin(time * 13 + f.position.x) * 0.22;
      f.scale.set(70 * fl, 90 * fl, 1);
    }
    if (this.dawnTree) {
      const dark = g.getDayInfo ? g.getDayInfo().darkness : 0;
      this.dawnTree.traverse((o) => { if (o.isMesh && o.material && o.material.emissive) o.material.emissiveIntensity = 0.4 + dark * 0.9; });
    }
    if (g.gate && g.gate._fpsGlow) {
      g.gate._fpsGlow.material.opacity = g.gate.active ? 0.55 + Math.sin(time * 2) * 0.2 : 0.25;
    }
    this.renderer.render(this.scene, this.camera);
  }

  /* ---------- Ввод и захват мыши ---------- */

  _bind() {
    this.canvas.addEventListener("mousemove", (e) => {
      if (!this.locked || !this.enabled) return;
      this.yaw -= e.movementX * this.sens;
      this.pitch -= e.movementY * this.sens;
      this.pitch = clamp(this.pitch, -1.25, 1.25);
    });
    this.canvas.addEventListener("mousedown", (e) => {
      if (e.button === 0 && this.enabled && this.game.mode === "playing") {
        this.game.audio.unlock().catch(() => {});
        this.game.mouse.down = true;
        if (this.game.player) this.game.player.firing = true;
      }
    });
    window.addEventListener("mouseup", () => { if (this.enabled) this.game.mouse.down = false; });
    this.canvas.addEventListener("contextmenu", (e) => e.preventDefault());
    this.canvas.addEventListener("click", () => {
      if (this.enabled && this.game.mode === "playing" && !this.locked) this.requestLock();
    });
    document.addEventListener("pointerlockchange", () => {
      this.locked = document.pointerLockElement === this.canvas;
      if (this.enabled) {
        if (this.locked) {
          document.body.classList.add("fps-locked");
          const hint = document.getElementById("fpsHint");
          if (hint) hint.classList.add("hidden");
        } else {
          document.body.classList.remove("fps-locked");
          if (this.game.mode === "playing" && !this.game._fpsUnlockIntentional) {
            this.game.openPause();
          } else {
            const hint = document.getElementById("fpsHint");
            if (hint && this.game.mode === "playing") hint.classList.remove("hidden");
          }
        }
      }
    });
  }

  requestLock() {
    try {
      const p = this.canvas.requestPointerLock({ unadjustedMovement: false });
      if (p && p.catch) p.catch(() => {});
    } catch (err) { /* ignore */ }
  }

  releaseLock() {
    if (document.pointerLockElement === this.canvas) document.exitPointerLock();
  }

  resize() {
    const w = window.innerWidth, h = window.innerHeight;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / Math.max(1, h);
    this.camera.updateProjectionMatrix();
  }

  dispose() {
    this.releaseLock();
    document.body.classList.remove("fps-locked", "view-fps");
    this.renderer.dispose();
    this.canvas.remove();
  }
}
