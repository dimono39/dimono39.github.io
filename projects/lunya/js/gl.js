/* Луня — звёздный прыжок.
 * Мини-движок на чистом WebGL 1 без внешних зависимостей:
 * математика матриц, сборка низкополигональных мешей и рендерер.
 */
(function (global) {
  'use strict';

  const TAU = Math.PI * 2;
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

  /* ------------------------------------------------------------------ *
   *  Матрицы 4x4 (column-major, как в WebGL)
   * ------------------------------------------------------------------ */
  const M4 = {
    identity() {
      const m = new Float32Array(16);
      m[0] = m[5] = m[10] = m[15] = 1;
      return m;
    },

    mul(a, b) {
      const o = new Float32Array(16);
      for (let c = 0; c < 4; c++) {
        const b0 = b[c * 4], b1 = b[c * 4 + 1], b2 = b[c * 4 + 2], b3 = b[c * 4 + 3];
        o[c * 4]     = a[0] * b0 + a[4] * b1 + a[8]  * b2 + a[12] * b3;
        o[c * 4 + 1] = a[1] * b0 + a[5] * b1 + a[9]  * b2 + a[13] * b3;
        o[c * 4 + 2] = a[2] * b0 + a[6] * b1 + a[10] * b2 + a[14] * b3;
        o[c * 4 + 3] = a[3] * b0 + a[7] * b1 + a[11] * b2 + a[15] * b3;
      }
      return o;
    },

    translation(x, y, z) {
      const m = M4.identity();
      m[12] = x; m[13] = y; m[14] = z;
      return m;
    },

    scaling(x, y, z) {
      const m = new Float32Array(16);
      m[0] = x; m[5] = y; m[10] = z; m[15] = 1;
      return m;
    },

    /* T * Ry * Rx * Rz * S */
    compose(x, y, z, rx, ry, rz, sx, sy, sz) {
      x = x || 0; y = y || 0; z = z || 0;
      rx = rx || 0; ry = ry || 0; rz = rz || 0;
      sx = sx === undefined ? 1 : sx;
      sy = sy === undefined ? 1 : sy;
      sz = sz === undefined ? 1 : sz;
      const cx = Math.cos(rx), snx = Math.sin(rx);
      const cy = Math.cos(ry), sny = Math.sin(ry);
      const cz = Math.cos(rz), snz = Math.sin(rz);
      const r00 = cy * cz + sny * snx * snz;
      const r01 = -cy * snz + sny * snx * cz;
      const r02 = sny * cx;
      const r10 = cx * snz;
      const r11 = cx * cz;
      const r12 = -snx;
      const r20 = -sny * cz + cy * snx * snz;
      const r21 = sny * snz + cy * snx * cz;
      const r22 = cy * cx;
      const m = new Float32Array(16);
      m[0] = r00 * sx; m[1] = r10 * sx; m[2] = r20 * sx;
      m[4] = r01 * sy; m[5] = r11 * sy; m[6] = r21 * sy;
      m[8] = r02 * sz; m[9] = r12 * sz; m[10] = r22 * sz;
      m[12] = x; m[13] = y; m[14] = z; m[15] = 1;
      return m;
    },

    perspective(fovy, aspect, near, far) {
      const f = 1 / Math.tan(fovy / 2);
      const nf = 1 / (near - far);
      const m = new Float32Array(16);
      m[0] = f / aspect;
      m[5] = f;
      m[10] = (far + near) * nf;
      m[11] = -1;
      m[14] = 2 * far * near * nf;
      return m;
    },

    lookAt(eye, target, up) {
      let zx = eye[0] - target[0], zy = eye[1] - target[1], zz = eye[2] - target[2];
      let l = Math.hypot(zx, zy, zz) || 1;
      zx /= l; zy /= l; zz /= l;
      let xx = up[1] * zz - up[2] * zy;
      let xy = up[2] * zx - up[0] * zz;
      let xz = up[0] * zy - up[1] * zx;
      l = Math.hypot(xx, xy, xz) || 1;
      xx /= l; xy /= l; xz /= l;
      const yx = zy * xz - zz * xy;
      const yy = zz * xx - zx * xz;
      const yz = zx * xy - zy * xx;
      const m = new Float32Array(16);
      m[0] = xx; m[1] = yx; m[2] = zx; m[3] = 0;
      m[4] = xy; m[5] = yy; m[6] = zy; m[7] = 0;
      m[8] = xz; m[9] = yz; m[10] = zz; m[11] = 0;
      m[12] = -(xx * eye[0] + xy * eye[1] + xz * eye[2]);
      m[13] = -(yx * eye[0] + yy * eye[1] + yz * eye[2]);
      m[14] = -(zx * eye[0] + zy * eye[1] + zz * eye[2]);
      m[15] = 1;
      return m;
    },

    /* Точка в NDC (с учётом lens-shift) */
    project(m, x, y, z) {
      const w = m[3] * x + m[7] * y + m[11] * z + m[15];
      return {
        x: (m[0] * x + m[4] * y + m[8] * z + m[12]) / w,
        y: (m[1] * x + m[5] * y + m[9] * z + m[13]) / w,
        z: (m[2] * x + m[6] * y + m[10] * z + m[14]) / w,
        w
      };
    }
  };

  function normalMat3(m) {
    const a00 = m[0], a01 = m[4], a02 = m[8];
    const a10 = m[1], a11 = m[5], a12 = m[9];
    const a20 = m[2], a21 = m[6], a22 = m[10];
    const b01 = a22 * a11 - a12 * a21;
    const b11 = -a22 * a10 + a12 * a20;
    const b21 = a21 * a10 - a11 * a20;
    let det = a00 * b01 + a01 * b11 + a02 * b21;
    if (Math.abs(det) < 1e-10) return [1, 0, 0, 0, 1, 0, 0, 0, 1];
    det = 1 / det;
    /* inverse^T, row-major */
    return [
      b01 * det,
      b11 * det,
      b21 * det,
      (a02 * a21 - a01 * a22) * det,
      (a00 * a22 - a02 * a20) * det,
      (a01 * a20 - a00 * a21) * det,
      (a01 * a12 - a02 * a11) * det,
      (a02 * a10 - a00 * a12) * det,
      (a00 * a11 - a01 * a10) * det
    ];
  }

  /* ------------------------------------------------------------------ *
   *  Geo — геометрия: interleaved [pos3, normal3, rgba4]
   *  В lit-шейдере alpha — это «эмиссивность» (0..1),
   *  в unlit-режиме — настоящая прозрачность.
   * ------------------------------------------------------------------ */
  class Geo {
    constructor() {
      this.v = [];
      this.i = [];
    }

    vertex(x, y, z, nx, ny, nz, c, e) {
      const len = Math.hypot(nx, ny, nz) || 1;
      this.v.push(x, y, z, nx / len, ny / len, nz / len, c[0], c[1], c[2], e || 0);
      return this.v.length / 10 - 1;
    }

    tri(a, b, c) { this.i.push(a, b, c); }
    quad(a, b, c, d) { this.i.push(a, b, c, a, c, d); }

    get vertexCount() { return this.v.length / 10; }

    toGPUData() {
      return {
        vertices: new Float32Array(this.v),
        indices: new Uint16Array(this.i)
      };
    }
  }

  function appendGeo(target, geo, matrix, tint) {
    const base = target.vertexCount;
    const nm = matrix ? normalMat3(matrix) : null;
    const src = geo.v;
    const tr = tint ? tint[0] : 1, tg = tint ? tint[1] : 1, tb = tint ? tint[2] : 1;
    for (let k = 0; k < src.length; k += 10) {
      let x = src[k], y = src[k + 1], z = src[k + 2];
      let nx = src[k + 3], ny = src[k + 4], nz = src[k + 5];
      if (matrix) {
        const tx = matrix[0] * x + matrix[4] * y + matrix[8] * z + matrix[12];
        const ty = matrix[1] * x + matrix[5] * y + matrix[9] * z + matrix[13];
        const tz = matrix[2] * x + matrix[6] * y + matrix[10] * z + matrix[14];
        x = tx; y = ty; z = tz;
        const tnx = nm[0] * nx + nm[1] * ny + nm[2] * nz;
        const tny = nm[3] * nx + nm[4] * ny + nm[5] * nz;
        const tnz = nm[6] * nx + nm[7] * ny + nm[8] * nz;
        const l = Math.hypot(tnx, tny, tnz) || 1;
        nx = tnx / l; ny = tny / l; nz = tnz / l;
      }
      target.v.push(x, y, z, nx, ny, nz, src[k + 6] * tr, src[k + 7] * tg, src[k + 8] * tb, src[k + 9]);
    }
    for (let k = 0; k < geo.i.length; k++) target.i.push(geo.i[k] + base);
    return target;
  }

  /* ---------------------------- примитивы --------------------------- */
  const WHITE = [1, 1, 1];

  function geoSphere(r, color, em, seg, rings) {
    color = color || WHITE; em = em || 0;
    seg = seg || 16; rings = rings || 10;
    const g = new Geo();
    for (let y = 0; y <= rings; y++) {
      const phi = -Math.PI / 2 + (y / rings) * Math.PI;
      const cy = Math.sin(phi), cr = Math.cos(phi);
      for (let x = 0; x <= seg; x++) {
        const th = (x / seg) * TAU;
        const px = Math.cos(th) * cr, pz = Math.sin(th) * cr;
        g.vertex(px * r, cy * r, pz * r, px, cy, pz, color, em);
      }
    }
    for (let y = 0; y < rings; y++) {
      for (let x = 0; x < seg; x++) {
        const a = y * (seg + 1) + x;
        const b = a + seg + 1, c = b + 1, d = a + 1;
        g.tri(a, b, c);
        g.tri(a, c, d);
      }
    }
    return g;
  }

  /* Параллелепипед с центром в нуле. colors — необязательный объект
     {px,nx,py,ny,pz,nz} для раскраски граней. */
  function geoBox(w, h, d, color, em, colors) {
    color = color || WHITE; em = em || 0;
    const hw = w / 2, hh = h / 2, hd = d / 2;
    const g = new Geo();
    const C = colors || {};
    const face = (n, pts, col) => {
      const c = col || color;
      const ids = pts.map(p => g.vertex(p[0], p[1], p[2], n[0], n[1], n[2], c, em));
      g.quad(ids[0], ids[1], ids[2], ids[3]);
    };
    face([1, 0, 0],  [[hw, -hh, -hd], [hw, hh, -hd], [hw, hh, hd], [hw, -hh, hd]], C.px);
    face([-1, 0, 0], [[-hw, -hh, -hd], [-hw, -hh, hd], [-hw, hh, hd], [-hw, hh, -hd]], C.nx);
    face([0, 1, 0],  [[-hw, hh, -hd], [-hw, hh, hd], [hw, hh, hd], [hw, hh, -hd]], C.py);
    face([0, -1, 0], [[-hw, -hh, -hd], [hw, -hh, -hd], [hw, -hh, hd], [-hw, -hh, hd]], C.ny);
    face([0, 0, 1],  [[-hw, -hh, hd], [hw, -hh, hd], [hw, hh, hd], [-hw, hh, hd]], C.pz);
    face([0, 0, -1], [[-hw, -hh, -hd], [-hw, hh, -hd], [hw, hh, -hd], [hw, -hh, -hd]], C.nz);
    return g;
  }

  /* Цилиндр/конус: основание в y=0, вершина в y=h */
  function geoCylinder(rTop, rBottom, h, color, em, seg, caps) {
    color = color || WHITE; em = em || 0; seg = seg || 10;
    if (caps === undefined) caps = true;
    const g = new Geo();
    for (let i = 0; i <= seg; i++) {
      const th = (i / seg) * TAU;
      const ct = Math.cos(th), st = Math.sin(th);
      let n = [ct * h, rBottom - rTop, st * h];
      const l = Math.hypot(n[0], n[1], n[2]) || 1;
      n = [n[0] / l, n[1] / l, n[2] / l];
      g.vertex(ct * rTop, h, st * rTop, n[0], n[1], n[2], color, em);
      g.vertex(ct * rBottom, 0, st * rBottom, n[0], n[1], n[2], color, em);
    }
    for (let i = 0; i < seg; i++) {
      const a = i * 2, b = a + 1, c = a + 2, d = a + 3;
      g.tri(a, b, d);
      g.tri(a, d, c);
    }
    if (caps) {
      if (rTop > 0.0001) {
        const cTop = g.vertex(0, h, 0, 0, 1, 0, color, em);
        const ring = [];
        for (let i = 0; i < seg; i++) {
          const th = (i / seg) * TAU;
          ring.push(g.vertex(Math.cos(th) * rTop, h, Math.sin(th) * rTop, 0, 1, 0, color, em));
        }
        for (let i = 0; i < seg; i++) g.tri(cTop, ring[i], ring[(i + 1) % seg]);
      }
      if (rBottom > 0.0001) {
        const cBot = g.vertex(0, 0, 0, 0, -1, 0, color, em);
        const ring = [];
        for (let i = 0; i < seg; i++) {
          const th = (i / seg) * TAU;
          ring.push(g.vertex(Math.cos(th) * rBottom, 0, Math.sin(th) * rBottom, 0, -1, 0, color, em));
        }
        for (let i = 0; i < seg; i++) g.tri(cBot, ring[(i + 1) % seg], ring[i]);
      }
    }
    return g;
  }

  function geoCone(radius, h, color, em, seg) {
    color = color || WHITE; em = em || 0; seg = seg || 8;
    const g = new Geo();
    for (let i = 0; i <= seg; i++) {
      const th = (i / seg) * TAU;
      const ct = Math.cos(th), st = Math.sin(th);
      let n = [ct * h, radius, st * h];
      const l = Math.hypot(n[0], n[1], n[2]) || 1;
      n = [n[0] / l, n[1] / l, n[2] / l];
      g.vertex(ct * radius, 0, st * radius, n[0], n[1], n[2], color, em);
    }
    const apex = g.vertex(0, h, 0, 0, 1, 0, color, em);
    for (let i = 0; i < seg; i++) {
      const a = i, b = i + 1;
      g.tri(a, apex, b);
    }
    const cBot = g.vertex(0, 0, 0, 0, -1, 0, color, em);
    const ring = [];
    for (let i = 0; i < seg; i++) {
      const th = (i / seg) * TAU;
      ring.push(g.vertex(Math.cos(th) * radius, 0, Math.sin(th) * radius, 0, -1, 0, color, em));
    }
    for (let i = 0; i < seg; i++) g.tri(cBot, ring[(i + 1) % seg], ring[i]);
    return g;
  }

  function geoTorus(R, r, color, em, segR, segr) {
    color = color || WHITE; em = em || 0;
    segR = segR || 18; segr = segr || 8;
    const g = new Geo();
    for (let i = 0; i <= segR; i++) {
      const u = (i / segR) * TAU;
      const cu = Math.cos(u), su = Math.sin(u);
      for (let j = 0; j <= segr; j++) {
        const v = (j / segr) * TAU;
        const cv = Math.cos(v), sv = Math.sin(v);
        g.vertex(
          (R + r * cv) * cu, r * sv, (R + r * cv) * su,
          cv * cu, sv, cv * su, color, em
        );
      }
    }
    for (let i = 0; i < segR; i++) {
      for (let j = 0; j < segr; j++) {
        const a = i * (segr + 1) + j;
        const b = a + segr + 1, c = b + 1, d = a + 1;
        g.tri(a, b, c);
        g.tri(a, c, d);
      }
    }
    return g;
  }

  /* Круг в плоскости XZ, нормаль вверх */
  function geoDisc(r, color, em, seg) {
    color = color || WHITE; em = em || 0; seg = seg || 24;
    const g = new Geo();
    const c = g.vertex(0, 0, 0, 0, 1, 0, color, em);
    const ring = [];
    for (let i = 0; i < seg; i++) {
      const th = (i / seg) * TAU;
      ring.push(g.vertex(Math.cos(th) * r, 0, Math.sin(th) * r, 0, 1, 0, color, em));
    }
    for (let i = 0; i < seg; i++) g.tri(c, ring[(i + 1) % seg], ring[i]);
    return g;
  }

  /* Выдавливание выпуклой (звёздчатой из center) 2D-фигуры вдоль Z */
  function extrudePolygon(points, depth, color, em, center) {
    const g = new Geo();
    const hz = depth / 2;
    const cx = center ? center[0] : 0, cy = center ? center[1] : 0;
    const n = points.length;
    const fc = g.vertex(cx, cy, hz, 0, 0, 1, color, em);
    const front = [];
    for (let i = 0; i < n; i++) front.push(g.vertex(points[i][0], points[i][1], hz, 0, 0, 1, color, em));
    for (let i = 0; i < n; i++) g.tri(fc, front[i], front[(i + 1) % n]);

    const bc = g.vertex(cx, cy, -hz, 0, 0, -1, color, em);
    const back = [];
    for (let i = 0; i < n; i++) back.push(g.vertex(points[i][0], points[i][1], -hz, 0, 0, -1, color, em));
    for (let i = 0; i < n; i++) g.tri(bc, back[(i + 1) % n], back[i]);

    for (let i = 0; i < n; i++) {
      const a = points[i], b = points[(i + 1) % n];
      let nx = b[1] - a[1], ny = -(b[0] - a[0]);
      const l = Math.hypot(nx, ny) || 1;
      nx /= l; ny /= l;
      const v0 = g.vertex(a[0], a[1], hz, nx, ny, 0, color, em);
      const v1 = g.vertex(b[0], b[1], hz, nx, ny, 0, color, em);
      const v2 = g.vertex(b[0], b[1], -hz, nx, ny, 0, color, em);
      const v3 = g.vertex(a[0], a[1], -hz, nx, ny, 0, color, em);
      g.quad(v0, v1, v2, v3);
    }
    return g;
  }

  function geoStar(outer, inner, points, depth, color, em) {
    const pts = [];
    for (let i = 0; i < points * 2; i++) {
      const r = (i % 2 === 0) ? outer : inner;
      const a = Math.PI / 2 + (i * Math.PI) / points;
      pts.push([Math.cos(a) * r, Math.sin(a) * r]);
    }
    return extrudePolygon(pts, depth, color, em, [0, 0]);
  }

  function geoHeart(size, depth, color, em) {
    const pts = [];
    const N = 44;
    for (let i = N; i >= 0; i--) {
      const t = (i / N) * TAU;
      const x = 16 * Math.pow(Math.sin(t), 3);
      const y = 13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t);
      pts.push([x * size / 34, y * size / 34 - 0.01]);
    }
    return extrudePolygon(pts, depth, color, em, [0, size * 0.02]);
  }

  /* ---------------------- платформы и острова ----------------------- */

  function outline(hx, hz, cut) {
    return [
      [-hx + cut, -hz], [hx - cut, -hz],
      [hx, -hz + cut], [hx, hz - cut],
      [hx - cut, hz], [-hx + cut, hz],
      [-hx, hz - cut], [-hx, -hz + cut]
    ];
  }

  function addTriRef(g, a, b, c, col, em, cref) {
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2];
    const vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const mx = (a[0] + b[0] + c[0]) / 3 - cref[0];
    const my = (a[1] + b[1] + c[1]) / 3 - cref[1];
    const mz = (a[2] + b[2] + c[2]) / 3 - cref[2];
    if (nx * mx + ny * my + nz * mz < 0) { nx = -nx; ny = -ny; nz = -nz; }
    const l = Math.hypot(nx, ny, nz) || 1;
    nx /= l; ny /= l; nz /= l;
    const ia = g.vertex(a[0], a[1], a[2], nx, ny, nz, col, em);
    const ib = g.vertex(b[0], b[1], b[2], nx, ny, nz, col, em);
    const ic = g.vertex(c[0], c[1], c[2], nx, ny, nz, col, em);
    g.tri(ia, ib, ic);
  }

  function addQuadRef(g, a, b, c, d, col, em, cref) {
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2];
    const vx = d[0] - a[0], vy = d[1] - a[1], vz = d[2] - a[2];
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const mx = (a[0] + b[0] + c[0] + d[0]) / 4 - cref[0];
    const my = (a[1] + b[1] + c[1] + d[1]) / 4 - cref[1];
    const mz = (a[2] + b[2] + c[2] + d[2]) / 4 - cref[2];
    if (nx * mx + ny * my + nz * mz < 0) { nx = -nx; ny = -ny; nz = -nz; }
    const l = Math.hypot(nx, ny, nz) || 1;
    nx /= l; ny /= l; nz /= l;
    const ia = g.vertex(a[0], a[1], a[2], nx, ny, nz, col, em);
    const ib = g.vertex(b[0], b[1], b[2], nx, ny, nz, col, em);
    const ic = g.vertex(c[0], c[1], c[2], nx, ny, nz, col, em);
    const id = g.vertex(d[0], d[1], d[2], nx, ny, nz, col, em);
    g.quad(ia, ib, ic, id);
  }

  function addRingSide(g, ra, ya, rb, yb, col, em, refY) {
    const cref = [0, refY === undefined ? (ya + yb) / 2 : refY, 0];
    for (let i = 0; i < ra.length; i++) {
      const j = (i + 1) % ra.length;
      const a = [ra[i][0], ya, ra[i][1]];
      const b = [ra[j][0], ya, ra[j][1]];
      const c = [rb[j][0], yb, rb[j][1]];
      const d = [rb[i][0], yb, rb[i][1]];
      addQuadRef(g, a, b, c, d, col, em, cref);
    }
  }

  function addFan(g, ring, y, col, em, centerY) {
    const c = g.vertex(0, centerY === undefined ? y : centerY, 0, 0, 1, 0, col, em);
    const ids = [];
    for (let i = 0; i < ring.length; i++) ids.push(g.vertex(ring[i][0], y, ring[i][1], 0, 1, 0, col, em));
    for (let i = 0; i < ids.length; i++) g.tri(c, ids[i], ids[(i + 1) % ids.length]);
  }

  function shade(c, k) { return [c[0] * k, c[1] * k, c[2] * k]; }

  /* Платформа-остров: верхняя плита, неоновая кромка и каменное днище.
     Локальные координаты: центр XZ в нуле, верхняя грань на y=0. */
  function geoPlatform(o) {
    const g = new Geo();
    const hx = o.len / 2, hz = o.depth / 2;
    const cut = Math.min(0.5, o.len * 0.2, o.depth * 0.3);
    const P0 = outline(hx, hz, cut);
    const P1 = outline(hx - 0.07, hz - 0.07, Math.max(0.08, cut - 0.06));
    const P2 = outline(hx * 0.66, hz * 0.66, cut * 0.55);
    const P3 = outline(hx * 0.27, hz * 0.27, cut * 0.2);
    const yTrim = -0.075, ySlab = -0.42, yRock1 = -0.95, yRock2 = -1.72, yTip = -2.05;
    addFan(g, P0, 0, o.top, o.eTop === undefined ? 0.04 : o.eTop, 0);
    addRingSide(g, P0, 0, P0, yTrim, o.edge, o.eEdge === undefined ? 0.3 : o.eEdge, -0.15);
    addRingSide(g, P0, yTrim, P1, ySlab, o.side, 0, -0.25);
    addRingSide(g, P1, ySlab, P2, yRock1, o.rock, 0, -0.65);
    addRingSide(g, P2, yRock1, P3, yRock2, shade(o.rock, 0.8), 0, -1.1);
    for (let i = 0; i < P3.length; i++) {
      const j = (i + 1) % P3.length;
      addTriRef(g,
        [P3[i][0], yRock2, P3[i][1]],
        [P3[j][0], yRock2, P3[j][1]],
        [0, yTip, 0],
        shade(o.rock, 0.68), 0, [0, yRock2 + 0.5, 0]
      );
    }
    return g;
  }

  /* Камень-остров для фона: широкий верх (y=0), острый низ */
  function geoRock() {
    const g = new Geo();
    const R = [outline(1, 1, 0.42), outline(0.8, 0.8, 0.34), outline(0.34, 0.34, 0.14)];
    const Y = [0, -0.62, -1.25];
    addRingSide(g, R[0], Y[0], R[1], Y[1], WHITE, 0, -0.4);
    addRingSide(g, R[1], Y[1], R[2], Y[2], WHITE, 0, -0.8);
    for (let i = 0; i < R[2].length; i++) {
      const j = (i + 1) % R[2].length;
      addTriRef(g, [R[2][i][0], Y[2], R[2][i][1]], [R[2][j][0], Y[2], R[2][j][1]], [0, -1.75, 0], WHITE, 0, [0, -0.9, 0]);
    }
    return g;
  }

  /* Кластер кристаллов-шипов: высота 1, ширина ~0.72 */
  function geoShardCluster() {
    const g = new Geo();
    const shards = [
      { x: 0.0, z: 0.0, h: 1.0, r: 0.2, tx: 0, tz: 0, ry: 0.3 },
      { x: -0.24, z: 0.1, h: 0.62, r: 0.145, tx: 0.16, tz: 0.28, ry: 0.8 },
      { x: 0.25, z: -0.06, h: 0.72, r: 0.155, tx: -0.14, tz: -0.3, ry: 1.5 },
      { x: 0.1, z: 0.22, h: 0.48, r: 0.12, tx: 0.28, tz: -0.16, ry: 2.2 }
    ];
    for (const s of shards) {
      const M = M4.compose(s.x, 0, s.z, s.tx, s.ry, s.tz, 1, 1, 1);
      const body = geoCylinder(s.r * 0.86, s.r, s.h * 0.7, WHITE, 0.5, 5, false);
      appendGeo(g, body, M);
      const tip = geoCone(s.r * 0.86, s.h * 0.3, WHITE, 0.55, 5);
      appendGeo(g, tip, M4.mul(M, M4.translation(0, s.h * 0.7, 0)));
    }
    return g;
  }

  /* ------------------------------------------------------------------ *
   *  Шейдеры
   * ------------------------------------------------------------------ */
  const SHADERS = {
    mainVS: `
      attribute vec3 aPos;
      attribute vec3 aNormal;
      attribute vec4 aColor;
      uniform mat4 uProj, uView, uModel;
      uniform vec2 uShift;
      varying vec3 vN;
      varying vec3 vW;
      varying vec4 vC;
      void main() {
        vec4 wp = uModel * vec4(aPos, 1.0);
        vec4 vp = uView * wp;
        vN = mat3(uModel) * aNormal;
        vW = wp.xyz;
        vC = aColor;
        vec4 clip = uProj * vp;
        clip.x += uShift.x * clip.w;
        clip.y += uShift.y * clip.w;
        gl_Position = clip;
      }`,
    mainFS: `
      precision mediump float;
      varying vec3 vN;
      varying vec3 vW;
      varying vec4 vC;
      uniform vec3 uLightDir, uLightColor, uAmbient, uFogColor, uRimColor, uCamPos, uTint;
      uniform vec2 uFog;
      uniform float uFlash, uUnlit, uEmissive, uAlphaMul, uOpacity;
      void main() {
        vec3 base = vC.rgb;
        if (uUnlit > 0.5) {
          gl_FragColor = vec4(base * uTint, vC.a * uAlphaMul);
          return;
        }
        vec3 n = normalize(vN);
        vec3 l = normalize(uLightDir);
        float diff = max(dot(n, l), 0.0);
        float hemi = n.y * 0.5 + 0.5;
        vec3 col = base * (uAmbient * mix(0.70, 1.14, hemi) + uLightColor * diff);
        float em = clamp(vC.a * uEmissive, 0.0, 1.0);
        col = mix(col, base, em);
        vec3 V = normalize(uCamPos - vW);
        float rim = pow(1.0 - max(dot(n, V), 0.0), 2.5);
        col += uRimColor * rim * 0.5;
        float dist = length(uCamPos - vW);
        col = mix(col, uFogColor, smoothstep(uFog.x, uFog.y, dist));
        col *= uTint;
        col = mix(col, vec3(1.0, 0.94, 0.82), clamp(uFlash, 0.0, 1.0) * 0.72);
        gl_FragColor = vec4(col, uOpacity);
      }`,
    skyVS: `
      attribute vec2 aPos;
      varying vec2 vUv;
      void main() {
        vUv = aPos;
        gl_Position = vec4(aPos, 0.999, 1.0);
      }`,
    skyFS: `
      precision mediump float;
      varying vec2 vUv;
      uniform vec3 uTop, uBottom, uHorizon, uSun, uAccent;
      uniform vec2 uSunPos;
      uniform float uAspect, uTime, uAurora, uSunSize, uHorizonY;
      float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123); }
      float noise(vec2 p) {
        vec2 i = floor(p), f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x),
                   mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
      }
      void main() {
        vec2 p = vUv;
        vec2 uv = p * 0.5 + 0.5;
        vec3 col = mix(uBottom, uTop, smoothstep(0.10, 0.86, uv.y));
        float hband = exp(-pow((uv.y - uHorizonY) * 4.2, 2.0));
        col += uHorizon * hband * 0.30;
        // бездна под горизонтом — чуть глубже
        col *= 1.0 - 0.22 * (1.0 - smoothstep(uHorizonY - 0.28, uHorizonY - 0.02, uv.y));
        // мягкие туманности
        float n = noise(uv * vec2(3.2 * uAspect, 2.6) + vec2(uTime * 0.006, 0.0));
        n = smoothstep(0.55, 0.95, n);
        col += uAccent * n * 0.06 * smoothstep(uHorizonY - 0.12, uHorizonY + 0.25, uv.y);
        // северное сияние
        if (uAurora > 0.001) {
          float x = uv.x * 5.5 * uAspect;
          float wave = uv.y - (uHorizonY + 0.20) - 0.07 * sin(x * 1.7 + uTime * 0.12) - 0.03 * sin(x * 3.9 - uTime * 0.19);
          float band = exp(-wave * wave * 90.0) + 0.55 * exp(-pow((wave - 0.09) * 12.0, 2.0));
          float curtain = 0.55 + 0.45 * sin(x * 9.0 + sin(x * 2.0 + uTime * 0.1) * 2.0);
          col += mix(uAccent, uHorizon, 0.35) * band * curtain * uAurora * 0.5;
        }
        // светило
        vec2 d = (uv - uSunPos) * vec2(uAspect, 1.0);
        float dist = length(d);
        float disc = 1.0 - smoothstep(uSunSize * 0.9, uSunSize, dist);
        col += uSun * exp(-dist * 5.5) * 0.28;
        col = mix(col, mix(uSun, vec3(1.0), 0.25), disc * 0.85);
        col += uSun * (1.0 - smoothstep(uSunSize, uSunSize * 1.5, dist)) * 0.15;
        // лёгкий дизеринг, чтобы не было полос на градиенте
        col += (hash(gl_FragCoord.xy + vec2(uTime * 7.0, uTime * 3.0)) - 0.5) * 0.012;
        gl_FragColor = vec4(col, 1.0);
      }`,
    spriteVS: `
      attribute vec3 aPos;
      attribute vec2 aCorner;
      attribute vec4 aColor;
      attribute float aSize;
      uniform mat4 uProj, uView;
      uniform vec3 uCamRight, uCamUp;
      uniform vec2 uShift;
      varying vec2 vC;
      varying vec4 vColor;
      void main() {
        vec3 wp = aPos + uCamRight * (aCorner.x * aSize) + uCamUp * (aCorner.y * aSize);
        vec4 clip = uProj * uView * vec4(wp, 1.0);
        clip.x += uShift.x * clip.w;
        clip.y += uShift.y * clip.w;
        gl_Position = clip;
        vC = aCorner;
        vColor = aColor;
      }`,
    spriteFS: `
      precision mediump float;
      varying vec2 vC;
      varying vec4 vColor;
      void main() {
        float r = length(vC);
        if (r > 1.0) discard;
        float a = pow(1.0 - r, 1.8);
        gl_FragColor = vec4(vColor.rgb, vColor.a * a);
      }`
  };

  /* ------------------------------------------------------------------ *
   *  Renderer
   * ------------------------------------------------------------------ */
  class Renderer {
    constructor(canvas) {
      this.canvas = canvas;
      const opts = { alpha: false, antialias: true, depth: true, stencil: false, premultipliedAlpha: false, powerPreference: 'high-performance' };
      const gl = canvas.getContext('webgl', opts) || canvas.getContext('experimental-webgl', opts);
      if (!gl) throw new Error('WebGL недоступен');
      this.gl = gl;
      this.lost = false;
      this.scene = null;
      this.activeProgram = null;
      this.blendMode = 'none';
      this.uniforms = {};
      this._init();
      canvas.addEventListener('webglcontextlost', (e) => {
        e.preventDefault();
        this.lost = true;
      }, false);
      canvas.addEventListener('webglcontextrestored', () => {
        try { global.location.reload(); } catch (e) { /* ignore */ }
      }, false);
    }

    _compile(type, src) {
      const gl = this.gl;
      const sh = gl.createShader(type);
      gl.shaderSource(sh, src);
      gl.compileShader(sh);
      if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
        const log = gl.getShaderInfoLog(sh);
        gl.deleteShader(sh);
        throw new Error('Ошибка шейдера: ' + log);
      }
      return sh;
    }

    _program(vs, fs, names) {
      const gl = this.gl;
      const p = gl.createProgram();
      gl.attachShader(p, this._compile(gl.VERTEX_SHADER, vs));
      gl.attachShader(p, this._compile(gl.FRAGMENT_SHADER, fs));
      gl.linkProgram(p);
      if (!gl.getProgramParameter(p, gl.LINK_STATUS)) {
        throw new Error('Ошибка линковки программы: ' + gl.getProgramInfoLog(p));
      }
      const u = {};
      for (const n of names) u[n] = gl.getUniformLocation(p, n);
      const a = {};
      const na = gl.getProgramParameter(p, gl.ACTIVE_ATTRIBUTES);
      for (let i = 0; i < na; i++) {
        const info = gl.getActiveAttrib(p, i);
        a[info.name] = gl.getAttribLocation(p, info.name);
      }
      return { program: p, u, a };
    }

    _init() {
      const gl = this.gl;
      this.main = this._program(SHADERS.mainVS, SHADERS.mainFS, [
        'uProj', 'uView', 'uModel', 'uShift', 'uLightDir', 'uLightColor', 'uAmbient',
        'uFogColor', 'uRimColor', 'uCamPos', 'uTint', 'uFog', 'uFlash', 'uUnlit', 'uEmissive', 'uAlphaMul', 'uOpacity'
      ]);
      this.sky = this._program(SHADERS.skyVS, SHADERS.skyFS, [
        'uTop', 'uBottom', 'uHorizon', 'uSun', 'uAccent', 'uSunPos', 'uAspect', 'uTime', 'uAurora', 'uSunSize', 'uHorizonY'
      ]);
      this.sprite = this._program(SHADERS.spriteVS, SHADERS.spriteFS, [
        'uProj', 'uView', 'uCamRight', 'uCamUp', 'uShift'
      ]);
      this.main.uModel = gl.getUniformLocation(this.main.program, 'uModel');
      this.skyQuad = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, this.skyQuad);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);

      this.spriteCapacity = 1600;
      this.spriteBuffer = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, this.spriteBuffer);
      gl.bufferData(gl.ARRAY_BUFFER, this.spriteCapacity * 4 * 10 * 4, gl.DYNAMIC_DRAW);
      const idx = new Uint16Array(this.spriteCapacity * 6);
      for (let i = 0; i < this.spriteCapacity; i++) {
        const b = i * 4, o = i * 6;
        idx[o] = b; idx[o + 1] = b + 1; idx[o + 2] = b + 2;
        idx[o + 3] = b; idx[o + 4] = b + 2; idx[o + 5] = b + 3;
      }
      this.spriteIndex = gl.createBuffer();
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.spriteIndex);
      gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, idx, gl.STATIC_DRAW);
      this.spriteData = new Float32Array(this.spriteCapacity * 4 * 10);

      gl.disable(gl.CULL_FACE);
      gl.enable(gl.DEPTH_TEST);
      gl.depthFunc(gl.LEQUAL);
    }

    setSize(w, h) {
      const c = this.canvas;
      if (c.width !== w || c.height !== h) {
        c.width = w;
        c.height = h;
      }
    }

    createMesh(geo) {
      const gl = this.gl;
      const data = geo instanceof Geo ? geo.toGPUData() : geo;
      if (data.vertices.length / 10 > 65535) throw new Error('Слишком большой меш');
      const vbo = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
      gl.bufferData(gl.ARRAY_BUFFER, data.vertices, gl.STATIC_DRAW);
      const ibo = gl.createBuffer();
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ibo);
      gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, data.indices, gl.STATIC_DRAW);
      return { vbo, ibo, count: data.indices.length };
    }

    deleteMesh(mesh) {
      if (!mesh) return;
      const gl = this.gl;
      if (mesh.vbo) gl.deleteBuffer(mesh.vbo);
      if (mesh.ibo) gl.deleteBuffer(mesh.ibo);
    }

    beginFrame(scene) {
      const gl = this.gl;
      this.scene = scene;
      this.activeProgram = null;
      this.blendMode = 'none';
      gl.viewport(0, 0, this.canvas.width, this.canvas.height);
      const f = scene.fogColor;
      gl.clearColor(f[0], f[1], f[2], 1);
      gl.depthMask(true);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      gl.enable(gl.DEPTH_TEST);
      gl.depthFunc(gl.LEQUAL);
      gl.disable(gl.BLEND);
      gl.disable(gl.CULL_FACE);
    }

    drawSky(p) {
      const gl = this.gl;
      if (this.activeProgram !== this.sky.program) {
        gl.useProgram(this.sky.program);
        this.activeProgram = this.sky.program;
      }
      gl.disable(gl.DEPTH_TEST);
      gl.depthMask(false);
      gl.disable(gl.BLEND);
      const s = this.sky, u = s.u;
      gl.uniform3fv(u.uTop, p.top);
      gl.uniform3fv(u.uBottom, p.bottom);
      gl.uniform3fv(u.uHorizon, p.horizon);
      gl.uniform3fv(u.uSun, p.sun);
      gl.uniform3fv(u.uAccent, p.accent);
      gl.uniform2fv(u.uSunPos, p.sunPos);
      gl.uniform1f(u.uAspect, p.aspect);
      gl.uniform1f(u.uTime, p.time);
      gl.uniform1f(u.uAurora, p.aurora || 0);
      gl.uniform1f(u.uSunSize, p.sunSize || 0.05);
      gl.uniform1f(u.uHorizonY, p.horizonY === undefined ? 0.68 : p.horizonY);
      gl.bindBuffer(gl.ARRAY_BUFFER, this.skyQuad);
      const loc = s.a.aPos;
      gl.enableVertexAttribArray(loc);
      gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      gl.disableVertexAttribArray(loc);
      gl.enable(gl.DEPTH_TEST);
      gl.depthMask(true);
    }

    _useMain() {
      const gl = this.gl, p = this.main, u = p.u, sc = this.scene;
      if (this.activeProgram === p.program) return;
      gl.useProgram(p.program);
      this.activeProgram = p.program;
      gl.uniformMatrix4fv(u.uProj, false, sc.proj);
      gl.uniformMatrix4fv(u.uView, false, sc.view);
      gl.uniform2fv(u.uShift, sc.shift);
      gl.uniform3fv(u.uLightDir, sc.lightDir);
      gl.uniform3fv(u.uLightColor, sc.lightColor);
      gl.uniform3fv(u.uAmbient, sc.ambient);
      gl.uniform3fv(u.uFogColor, sc.fogColor);
      gl.uniform2fv(u.uFog, sc.fog);
      gl.uniform3fv(u.uRimColor, sc.rimColor);
      gl.uniform3fv(u.uCamPos, sc.eye);
      gl.disable(gl.BLEND);
      gl.depthMask(true);
      this.blendMode = 'none';
    }

    _blend(mode) {
      if (this.blendMode === mode) return;
      const gl = this.gl;
      this.blendMode = mode;
      if (mode === 'none') {
        gl.disable(gl.BLEND);
        gl.depthMask(true);
      } else {
        gl.enable(gl.BLEND);
        gl.depthMask(false);
        if (mode === 'add') gl.blendFunc(gl.SRC_ALPHA, gl.ONE);
        else gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      }
    }

    drawMesh(mesh, model, opt) {
      if (!mesh) return;
      const gl = this.gl;
      opt = opt || {};
      this._useMain();
      const u = this.main.u, a = this.main.a;
      gl.uniformMatrix4fv(u.uModel, false, model);
      if (opt.tint) gl.uniform3fv(u.uTint, opt.tint); else gl.uniform3f(u.uTint, 1, 1, 1);
      gl.uniform1f(u.uFlash, opt.flash || 0);
      gl.uniform1f(u.uUnlit, opt.unlit ? 1 : 0);
      gl.uniform1f(u.uEmissive, opt.emissive === undefined ? 1 : opt.emissive);
      gl.uniform1f(u.uAlphaMul, opt.alphaMul === undefined ? 1 : opt.alphaMul);
      gl.uniform1f(u.uOpacity, opt.opacity === undefined ? 1 : opt.opacity);
      this._blend(opt.blend || 'none');

      gl.bindBuffer(gl.ARRAY_BUFFER, mesh.vbo);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, mesh.ibo);
      const stride = 40;
      gl.enableVertexAttribArray(a.aPos);
      gl.vertexAttribPointer(a.aPos, 3, gl.FLOAT, false, stride, 0);
      gl.enableVertexAttribArray(a.aNormal);
      gl.vertexAttribPointer(a.aNormal, 3, gl.FLOAT, false, stride, 12);
      gl.enableVertexAttribArray(a.aColor);
      gl.vertexAttribPointer(a.aColor, 4, gl.FLOAT, false, stride, 24);
      gl.drawElements(gl.TRIANGLES, mesh.count, gl.UNSIGNED_SHORT, 0);
    }

    /* sprites: [{x,y,z,size,r,g,b,a}] */
    drawSprites(sprites, camRight, camUp) {
      if (!sprites.length) return;
      const gl = this.gl, sc = this.scene, p = this.sprite, u = p.u, a = p.a;
      if (this.activeProgram !== p.program) {
        gl.useProgram(p.program);
        this.activeProgram = p.program;
      }
      gl.uniformMatrix4fv(u.uProj, false, sc.proj);
      gl.uniformMatrix4fv(u.uView, false, sc.view);
      gl.uniform2fv(u.uShift, sc.shift);
      gl.uniform3fv(u.uCamRight, camRight);
      gl.uniform3fv(u.uCamUp, camUp);

      const n = Math.min(sprites.length, this.spriteCapacity);
      const data = this.spriteData;
      let o = 0;
      for (let i = 0; i < n; i++) {
        const s = sprites[i];
        const size = s.size;
        /* 4 вершины: (x,y,z, corner.xy, r,g,b,a, size) */
        for (let k = 0; k < 4; k++) {
          data[o++] = s.x; data[o++] = s.y; data[o++] = s.z;
          data[o++] = (k === 0 || k === 3) ? -1 : 1;
          data[o++] = (k < 2) ? -1 : 1;
          data[o++] = s.r; data[o++] = s.g; data[o++] = s.b; data[o++] = s.a;
          data[o++] = size;
        }
      }
      gl.bindBuffer(gl.ARRAY_BUFFER, this.spriteBuffer);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, data.subarray(0, o));
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.spriteIndex);
      const stride = 40;
      gl.enableVertexAttribArray(a.aPos);
      gl.vertexAttribPointer(a.aPos, 3, gl.FLOAT, false, stride, 0);
      gl.enableVertexAttribArray(a.aCorner);
      gl.vertexAttribPointer(a.aCorner, 2, gl.FLOAT, false, stride, 12);
      gl.enableVertexAttribArray(a.aColor);
      gl.vertexAttribPointer(a.aColor, 4, gl.FLOAT, false, stride, 20);
      gl.enableVertexAttribArray(a.aSize);
      gl.vertexAttribPointer(a.aSize, 1, gl.FLOAT, false, stride, 36);
      gl.enable(gl.BLEND);
      gl.depthMask(false);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE);
      gl.drawElements(gl.TRIANGLES, n * 6, gl.UNSIGNED_SHORT, 0);
      gl.disable(gl.BLEND);
      gl.depthMask(true);
      this.blendMode = 'none';
      gl.disableVertexAttribArray(a.aPos);
      gl.disableVertexAttribArray(a.aCorner);
      gl.disableVertexAttribArray(a.aColor);
      gl.disableVertexAttribArray(a.aSize);
    }
  }

  global.LunyaGL = {
    TAU, clamp, M4, Geo, appendGeo, WHITE,
    geoSphere, geoBox, geoCylinder, geoCone, geoTorus, geoDisc,
    extrudePolygon, geoStar, geoHeart, geoPlatform, geoRock, geoShardCluster,
    Renderer
  };
})(window);
