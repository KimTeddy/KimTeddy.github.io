// about3d/math-geo.js — Procedural Geometry, 4x4 Matrix Math, OBB Raycast & CSS matrix3d Homography
(function (A3D) {
  'use strict';

  function makeBox() {
    const p = [], n = [], idx = [];
    const F = [
      [[0, 0, 1], [-0.5, -0.5, 0.5], [0.5, -0.5, 0.5], [0.5, 0.5, 0.5], [-0.5, 0.5, 0.5]],
      [[0, 0, -1], [0.5, -0.5, -0.5], [-0.5, -0.5, -0.5], [-0.5, 0.5, -0.5], [0.5, 0.5, -0.5]],
      [[0, 1, 0], [-0.5, 0.5, 0.5], [0.5, 0.5, 0.5], [0.5, 0.5, -0.5], [-0.5, 0.5, -0.5]],
      [[0, -1, 0], [-0.5, -0.5, -0.5], [0.5, -0.5, -0.5], [0.5, -0.5, 0.5], [-0.5, -0.5, 0.5]],
      [[1, 0, 0], [0.5, -0.5, 0.5], [0.5, -0.5, -0.5], [0.5, 0.5, -0.5], [0.5, 0.5, 0.5]],
      [[-1, 0, 0], [-0.5, -0.5, -0.5], [-0.5, -0.5, 0.5], [-0.5, 0.5, 0.5], [-0.5, 0.5, -0.5]]
    ];
    let v = 0;
    for (const f of F) {
      const [nx, ny, nz] = f[0];
      for (let i = 1; i <= 4; i++) {
        const [vx, vy, vz] = f[i];
        const bx = nx + vx * 0.18, by = ny + vy * 0.18, bz = nz + vz * 0.18;
        const l = Math.hypot(bx, by, bz);
        p.push(vx, vy, vz);
        n.push(bx / l, by / l, bz / l);
      }
      idx.push(v, v + 1, v + 2, v, v + 2, v + 3);
      v += 4;
    }
    return { pos: new Float32Array(p), norm: new Float32Array(n), idx: new Uint16Array(idx) };
  }

  function makeCylinder(segs = 28) {
    const p = [], n = [], idx = [];
    // Side surface
    for (let i = 0; i <= segs; i++) {
      const a = (i / segs) * Math.PI * 2;
      const ca = Math.cos(a), sa = Math.sin(a);
      p.push(ca * 0.5, -0.5, sa * 0.5, ca * 0.5, 0.5, sa * 0.5);
      n.push(ca, 0, sa, ca, 0, sa);
    }
    for (let i = 0; i < segs; i++) {
      const b = i * 2;
      idx.push(b, b + 1, b + 3, b, b + 3, b + 2);
    }
    // Top cap
    const topC = p.length / 3;
    p.push(0, 0.5, 0); n.push(0, 1, 0);
    for (let i = 0; i <= segs; i++) {
      const a = (i / segs) * Math.PI * 2;
      p.push(Math.cos(a) * 0.5, 0.5, Math.sin(a) * 0.5);
      n.push(0, 1, 0);
    }
    for (let i = 0; i < segs; i++) idx.push(topC, topC + 1 + i + 1, topC + 1 + i);
    // Bottom cap
    const botC = p.length / 3;
    p.push(0, -0.5, 0); n.push(0, -1, 0);
    for (let i = 0; i <= segs; i++) {
      const a = (i / segs) * Math.PI * 2;
      p.push(Math.cos(a) * 0.5, -0.5, Math.sin(a) * 0.5);
      n.push(0, -1, 0);
    }
    for (let i = 0; i < segs; i++) idx.push(botC, botC + 1 + i, botC + 1 + i + 1);
    return { pos: new Float32Array(p), norm: new Float32Array(n), idx: new Uint16Array(idx) };
  }

  function makeDome(segs = 28, rings = 7) {
    // Smooth pebble-like fabric dome (y from 0 to 1, radius 0.5 at base tapering smoothly to crown)
    const p = [], n = [], idx = [];
    for (let r = 0; r <= rings; r++) {
      const phi = (r / rings) * (Math.PI * 0.5);
      const y = Math.sin(phi);
      const rad = Math.cos(phi) * 0.5;
      for (let s = 0; s <= segs; s++) {
        const th = (s / segs) * Math.PI * 2;
        const ct = Math.cos(th), st_ = Math.sin(th);
        p.push(ct * rad, y, st_ * rad);
        const nx = ct * Math.cos(phi), ny = Math.sin(phi) * 1.4, nz = st_ * Math.cos(phi);
        const l = Math.hypot(nx, ny, nz) || 1;
        n.push(nx / l, ny / l, nz / l);
      }
    }
    const stride = segs + 1;
    for (let r = 0; r < rings; r++) {
      for (let s = 0; s < segs; s++) {
        const a = r * stride + s, b = a + stride;
        idx.push(a, b, a + 1, a + 1, b, b + 1);
      }
    }
    return { pos: new Float32Array(p), norm: new Float32Array(n), idx: new Uint16Array(idx) };
  }


  function makeCurtain(uSegs = 44, vSegs = 14) {
    // Watertight, double-sided curved pleated linen curtain panel (x,y,z in ~[-0.5, 0.5]).
    // Continuous sinusoidal S-wave pleats widen softly from the top rail (v=1) to the floor hem (v=0)
    // with analytical smooth normals so overhead curtain LEDs catch every curved fold realistically.
    const p = [], n = [], idx = [];
    const folds = 3.5;
    const halfThick = 0.045;
    const eps = 0.002;

    function evalMid(u, v) {
      const phase = u * folds * Math.PI * 2 + Math.PI * 0.25;
      const drop = 1 - v;
      const amp = 0.26 + 0.16 * Math.pow(drop, 1.25);
      const bow = 0.055 * Math.sin(drop * Math.PI * 0.78);
      const xScale = 0.90 + 0.14 * Math.pow(drop, 1.15);
      const x = (u - 0.5) * xScale + 0.024 * Math.sin(phase) * (0.5 + 0.5 * drop);
      const y = (v - 0.5) + 0.011 * Math.cos(phase) * drop;
      const z = Math.cos(phase) * amp + bow;
      return [x, y, z];
    }

    function evalSurf(u, v) {
      const c = evalMid(u, v);
      const u1 = evalMid(Math.min(1, u + eps), v);
      const u0 = evalMid(Math.max(0, u - eps), v);
      const v1 = evalMid(u, Math.min(1, v + eps));
      const v0 = evalMid(u, Math.max(0, v - eps));
      const tux = u1[0] - u0[0], tuy = u1[1] - u0[1], tuz = u1[2] - u0[2];
      const tvx = v1[0] - v0[0], tvy = v1[1] - v0[1], tvz = v1[2] - v0[2];
      let nx = tuy * tvz - tuz * tvy;
      let ny = tuz * tvx - tux * tvz;
      let nz = tux * tvy - tuy * tvx;
      const l = Math.hypot(nx, ny, nz) || 1;
      nx /= l; ny /= l; nz /= l;
      return { c, n: [nx, ny, nz] };
    }

    const stride = uSegs + 1;
    // Front face (+N offset)
    for (let j = 0; j <= vSegs; j++) {
      const v = j / vSegs;
      for (let i = 0; i <= uSegs; i++) {
        const u = i / uSegs;
        const s = evalSurf(u, v);
        p.push(s.c[0] + s.n[0] * halfThick, s.c[1] + s.n[1] * halfThick, s.c[2] + s.n[2] * halfThick);
        n.push(s.n[0], s.n[1], s.n[2]);
      }
    }
    for (let j = 0; j < vSegs; j++) {
      for (let i = 0; i < uSegs; i++) {
        const a = j * stride + i, b = a + 1, c = a + stride + 1, d = a + stride;
        idx.push(a, b, c, a, c, d);
      }
    }

    // Back face (-N offset, reversed winding)
    const backBase = p.length / 3;
    for (let j = 0; j <= vSegs; j++) {
      const v = j / vSegs;
      for (let i = 0; i <= uSegs; i++) {
        const u = i / uSegs;
        const s = evalSurf(u, v);
        p.push(s.c[0] - s.n[0] * halfThick, s.c[1] - s.n[1] * halfThick, s.c[2] - s.n[2] * halfThick);
        n.push(-s.n[0], -s.n[1], -s.n[2]);
      }
    }
    for (let j = 0; j < vSegs; j++) {
      for (let i = 0; i < uSegs; i++) {
        const a = backBase + j * stride + i, b = a + 1, c = a + stride + 1, d = a + stride;
        idx.push(a, c, b, a, d, c);
      }
    }

    // Perimeter edge strips (top, bottom, left, right) so volume is 100% watertight
    function addEdgeQuad(f0, f1, b1, b0, nx, ny, nz) {
      const base = p.length / 3;
      const verts = [f0, f1, b1, b0];
      for (let k = 0; k < 4; k++) {
        const vi = verts[k] * 3;
        p.push(p[vi], p[vi + 1], p[vi + 2]);
        n.push(nx, ny, nz);
      }
      idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
    }

    // Top edge (j = vSegs, normal +Y) & Bottom edge (j = 0, normal -Y)
    const topRow = vSegs * stride;
    for (let i = 0; i < uSegs; i++) {
      addEdgeQuad(topRow + i, topRow + i + 1, backBase + topRow + i + 1, backBase + topRow + i, 0, 1, 0);
      addEdgeQuad(i + 1, i, backBase + i, backBase + i + 1, 0, -1, 0);
    }
    // Left edge (i = 0, normal -X) & Right edge (i = uSegs, normal +X)
    for (let j = 0; j < vSegs; j++) {
      const r0 = j * stride, r1 = (j + 1) * stride;
      addEdgeQuad(r0, r1, backBase + r1, backBase + r0, -1, 0, 0);
      addEdgeQuad(r1 + uSegs, r0 + uSegs, backBase + r0 + uSegs, backBase + r1 + uSegs, 1, 0, 0);
    }

    return { pos: new Float32Array(p), norm: new Float32Array(n), idx: new Uint16Array(idx) };
  }

  const persp = (fov, asp, n, f) => {
    const t = 1 / Math.tan(fov / 2), nf = 1 / (n - f);
    return new Float32Array([t / asp, 0, 0, 0, 0, t, 0, 0, 0, 0, (f + n) * nf, -1, 0, 0, 2 * f * n * nf, 0]);
  };
  const ortho = (l, r, b, t, n, f) => new Float32Array([
    2 / (r - l), 0, 0, 0, 0, 2 / (t - b), 0, 0, 0, 0, -2 / (f - n), 0,
    -(r + l) / (r - l), -(t + b) / (t - b), -(f + n) / (f - n), 1
  ]);
  const lookAt = (e, c) => {
    let zx = e[0] - c[0], zy = e[1] - c[1], zz = e[2] - c[2];
    let l = Math.hypot(zx, zy, zz) || 1;
    zx /= l; zy /= l; zz /= l;
    let xx = zz, xy = 0, xz = -zx;
    l = Math.hypot(xx, xy, xz) || 1;
    xx /= l; xz /= l;
    const yx = zy * xz - zz * xy, yy = zz * xx - zx * xz, yz = zx * xy - zy * xx;
    return new Float32Array([
      xx, yx, zx, 0,
      xy, yy, zy, 0,
      xz, yz, zz, 0,
      -(xx * e[0] + xy * e[1] + xz * e[2]),
      -(yx * e[0] + yy * e[1] + yz * e[2]),
      -(zx * e[0] + zy * e[1] + zz * e[2]),
      1
    ]);
  };
  const mul4 = (a, b) => {
    const o = new Float32Array(16);
    for (let i = 0; i < 4; i++) {
      for (let j = 0; j < 4; j++) {
        o[j * 4 + i] = a[i] * b[j * 4] + a[4 + i] * b[j * 4 + 1] + a[8 + i] * b[j * 4 + 2] + a[12 + i] * b[j * 4 + 3];
      }
    }
    return o;
  };
  const inv4 = (m) => {
    const o = new Float32Array(16);
    const a00 = m[0], a01 = m[1], a02 = m[2], a03 = m[3], a10 = m[4], a11 = m[5], a12 = m[6], a13 = m[7];
    const a20 = m[8], a21 = m[9], a22 = m[10], a23 = m[11], a30 = m[12], a31 = m[13], a32 = m[14], a33 = m[15];
    const b00 = a00 * a11 - a01 * a10, b01 = a00 * a12 - a02 * a10, b02 = a00 * a13 - a03 * a10;
    const b03 = a01 * a12 - a02 * a11, b04 = a01 * a13 - a03 * a11, b05 = a02 * a13 - a03 * a12;
    const b06 = a20 * a31 - a21 * a30, b07 = a20 * a32 - a22 * a30, b08 = a20 * a33 - a23 * a30;
    const b09 = a21 * a32 - a22 * a31, b10 = a21 * a33 - a23 * a31, b11 = a22 * a33 - a23 * a32;
    let d = b00 * b11 - b01 * b10 + b02 * b09 + b03 * b08 - b04 * b07 + b05 * b06;
    if (!d) return o;
    d = 1 / d;
    o[0] = (a11 * b11 - a12 * b10 + a13 * b09) * d; o[1] = (a02 * b10 - a01 * b11 - a03 * b09) * d;
    o[2] = (a31 * b05 - a32 * b04 + a33 * b03) * d; o[3] = (a22 * b04 - a21 * b05 - a23 * b03) * d;
    o[4] = (a12 * b08 - a10 * b11 - a13 * b07) * d; o[5] = (a00 * b11 - a02 * b08 + a03 * b07) * d;
    o[6] = (a32 * b02 - a30 * b05 - a33 * b01) * d; o[7] = (a20 * b05 - a22 * b02 + a23 * b01) * d;
    o[8] = (a10 * b10 - a11 * b08 + a13 * b06) * d; o[9] = (a01 * b08 - a00 * b10 - a03 * b06) * d;
    o[10] = (a30 * b04 - a31 * b02 + a33 * b00) * d; o[11] = (a21 * b02 - a20 * b04 - a23 * b00) * d;
    o[12] = (a11 * b07 - a10 * b09 - a12 * b06) * d; o[13] = (a00 * b09 - a01 * b07 + a02 * b06) * d;
    o[14] = (a31 * b01 - a30 * b03 - a32 * b00) * d; o[15] = (a20 * b03 - a21 * b01 + a22 * b00) * d;
    return o;
  };

  function hexToRgb(hexVal) {
    const n = typeof hexVal === 'string' ? parseInt(hexVal, 16) : hexVal;
    return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
  }


  function rayBox(ray, cx, cy, cz, hx, hy, hz, rotY = 0) {
    let ox = ray.ox - cx, oy = ray.oy - cy, oz = ray.oz - cz;
    let dx = ray.dx, dy = ray.dy, dz = ray.dz;
    if (rotY) {
      const c = Math.cos(-rotY), s = Math.sin(-rotY);
      const rox = ox * c - oz * s, roz = ox * s + oz * c;
      const rdx = dx * c - dz * s, rdz = dx * s + dz * c;
      ox = rox; oz = roz; dx = rdx; dz = rdz;
    }
    let tmin = -1e9, tmax = 1e9;
    const axes = [
      [ox, dx, hx],
      [oy, dy, hy],
      [oz, dz, hz]
    ];
    for (let i = 0; i < 3; i++) {
      const o = axes[i][0], d = axes[i][1], h = axes[i][2];
      if (Math.abs(d) < 1e-6) {
        if (o < -h || o > h) return -1;
      } else {
        let t1 = (-h - o) / d, t2 = (h - o) / d;
        if (t1 > t2) { const tmp = t1; t1 = t2; t2 = tmp; }
        if (t1 > tmin) tmin = t1;
        if (t2 < tmax) tmax = t2;
        if (tmin > tmax) return -1;
      }
    }
    if (tmax < 0) return -1;
    return tmin >= 0 ? tmin : tmax;
  }


  const TV_SCREEN_LOGICAL_W = 960;
  const TV_SCREEN_LOGICAL_H = 540;

  function computeCssMatrix3d(w, h, x0, y0, x1, y1, x2, y2, x3, y3) {
    // Exact closed-form 2D projective homography mapping (0,0),(w,0),(0,h),(w,h) -> TL,TR,BL,BR
    const dx1 = x1 - x3, dx2 = x2 - x3, sx = x0 - x1 + x3 - x2;
    const dy1 = y1 - y3, dy2 = y2 - y3, sy = y0 - y1 + y3 - y2;
    const det = dx1 * dy2 - dx2 * dy1;
    if (Math.abs(det) < 1e-6) return null;
    const g = (sx * dy2 - dx2 * sy) / det;
    const hh = (dx1 * sy - sx * dy1) / det;
    const a = (x1 - x0 + g * x1) / w;
    const b = (x2 - x0 + hh * x2) / h;
    const c = x0;
    const d = (y1 - y0 + g * y1) / w;
    const e = (y2 - y0 + hh * y2) / h;
    const f = y0;
    const gw = g / w;
    const hhH = hh / h;
    return `matrix3d(${a.toFixed(6)},${d.toFixed(6)},0,${gw.toFixed(8)},${b.toFixed(6)},${e.toFixed(6)},0,${hhH.toFixed(8)},0,0,1,0,${c.toFixed(2)},${f.toFixed(2)},0,1)`;
  }


  Object.assign(A3D, {
    makeBox,
    makeCylinder,
    makeDome,
    makeCurtain,
    persp,
    ortho,
    lookAt,
    mul4,
    inv4,
    hexToRgb,
    rayBox,
    TV_SCREEN_LOGICAL_W,
    TV_SCREEN_LOGICAL_H,
    computeCssMatrix3d
  });
})(window.About3D = window.About3D || {});
