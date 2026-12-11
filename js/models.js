// Delve - monsters as low-poly textured 3D models (PSX style).
// Every monster is hand-built each frame from parts (lathes, lofted tubes, boxes and alpha-cut cards) posed from
// what it is doing, and drawn as textured triangles into the dungeon frame against the depth buffer.
// The detail lives in a painted 128 px texture atlas per monster (15-bit colour with ordered dither, nearest
// sampling), not in the geometry: ribs, teeth, fur, scales, tatters and holes are painted, and cut out with alpha.
// Faces are flat-lit by the player's torch. Some texels glow (eyes, embers, spores); some are see-through (slime,
// the wraith's shroud).
// Model space: x = the monster's right, y = forward (the way it faces), z = up; feet at z = 0, about 1 tall.
// The dungeon scales a model by the monster's height (e.d.h).
const Models = (() => {
  const { sin, cos, abs, min, max, sqrt, floor, PI } = Math;
  const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]], sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
  const mul = (a, k) => [a[0] * k, a[1] * k, a[2] * k], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const len = a => Math.hypot(a[0], a[1], a[2]);
  const nrm = a => { const l = len(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
  const lerp = (a, b, k) => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];
  const ease = k => k <= 0 ? 0 : k >= 1 ? 1 : k * k * (3 - 2 * k);
  const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
  const I3 = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
  // turn p about an axis through piv (Rodrigues)
  function rot(p, piv, ax, a) {
    const k = nrm(ax), v = sub(p, piv), c = cos(a), s = sin(a), kv = cross(k, v), kd = dot(k, v) * (1 - c);
    return add(piv, [v[0] * c + kv[0] * s + k[0] * kd, v[1] * c + kv[1] * s + k[1] * kd, v[2] * c + kv[2] * s + k[2] * kd]);
  }
  // two-bone reach: returns the middle joint (knee/elbow), bending toward `bend`
  function ik(a, c, l1, l2, bend) {
    let d = sub(c, a), L = len(d);
    const mx = (l1 + l2) * 0.999; if (L > mx) { d = mul(d, mx / L); L = mx; } if (L < 1e-4) { d = [0, 0, -1e-4]; L = 1e-4; }
    const dn = mul(d, 1 / L), x = (l1 * l1 - l2 * l2 + L * L) / (2 * L), h = sqrt(max(0, l1 * l1 - x * x));
    const b = nrm(sub(bend, mul(dn, dot(bend, dn))));
    return add(add(a, mul(dn, x)), mul(b, h));
  }
  // axes [x, y, z] with y along d
  function frame(d, hint) {
    const y = nrm(d); let h = hint || [0, 0, 1];
    if (abs(dot(y, h)) > 0.95) h = abs(y[0]) < 0.9 ? [1, 0, 0] : [0, 1, 0];
    const x = nrm(cross(y, h)); return [x, y, cross(x, y)];
  }

  // ---------------- painted textures ----------------
  const TW = 128, TH = 240;   // each monster's atlas; the strip at y 128 holds the shared swatches below
  const hash = (x, y, s) => {
    let h = Math.imul(x | 0, 374761393) ^ Math.imul(y | 0, 668265263) ^ Math.imul((s | 0) + 1013, 2246822519);
    h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
  };
  function vn(x, y, s, per) {
    const xi = floor(x), yi = floor(y), fx = x - xi, fy = y - yi, u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy);
    const w = q => per ? ((q % per) + per) % per : q;
    const a = hash(w(xi), yi, s), b = hash(w(xi + 1), yi, s), c = hash(w(xi), yi + 1, s), d = hash(w(xi + 1), yi + 1, s);
    return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
  }
  // fractal noise in texels; wraps across a width w (so tubes have no seam); cell = biggest feature in texels
  function fb(x, y, w, cell, s, oct = 3) {
    let t = 0, amp = 1, tot = 0, c = cell;
    for (let i = 0; i < oct && c >= 1; i++) {
      const per = w ? max(1, Math.round(w / c)) : 0, cx = w ? w / per : c;
      t += vn(x / cx, y / c, s + i * 31, per) * amp; tot += amp; amp *= 0.5; c /= 2;
    }
    return t / tot;
  }
  // cellular noise: distance to the nearest and second-nearest jittered point (for warts, scales, cracks)
  function cell(x, y, sz, s, w) {
    const gx = floor(x / sz), gy = floor(y / sz), per = w ? max(1, Math.round(w / sz)) : 0;
    let d1 = 9, d2 = 9, id = 0;
    for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
      const cx = gx + i, cy = gy + j, kx = per ? ((cx % per) + per) % per : cx;
      const px = (cx + hash(kx, cy, s)) * sz, py = (cy + hash(kx, cy, s + 7)) * sz, d = Math.hypot(x - px, y - py) / sz;
      if (d < d1) { d2 = d1; d1 = d; id = hash(kx, cy, s + 3); } else if (d < d2) d2 = d;
    }
    return [d1, d2, id];
  }
  const mixC = (a, b, k) => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];
  const scl = (c, k) => [c[0] * k, c[1] * k, c[2] * k];
  const wrapU = u => u - floor(u + 0.5);   // -0.5 .. 0.5 around a seam
  function newTex() { return { c: new Uint32Array(TW * TH), a: new Uint8Array(TW * TH), g: new Uint8Array(TW * TH) }; }
  // fn(x, y, w, h) -> [r, g, b, alpha = 255, glow = 0] or null (alpha 0)
  function paint(T, rc, fn) {
    const [x0, y0, w, h] = rc;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const o = fn(x, y, w, h), i = (y0 + y) * TW + x0 + x;
      if (!o) { T.a[i] = 0; continue; }
      T.c[i] = clamp(o[0] | 0, 0, 255) | clamp(o[1] | 0, 0, 255) << 8 | clamp(o[2] | 0, 0, 255) << 16;
      T.a[i] = o[3] == null ? 255 : o[3]; T.g[i] = o[4] ? 1 : 0;
    }
  }
  const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
  // PSX colour: 5 bits a channel with an ordered dither (glowing texels keep full colour)
  function dither(T) {
    for (let y = 0; y < TH; y++) for (let x = 0; x < TW; x++) {
      const i = y * TW + x; if (!T.a[i] || T.g[i]) continue;
      const c = T.c[i], o = (BAYER[(y & 3) * 4 + (x & 3)] / 16 - 0.47) * 8, q = v => clamp(Math.round((v + o) / 8) * 8, 0, 255);
      T.c[i] = q(c & 255) | q((c >> 8) & 255) << 8 | q((c >> 16) & 255) << 16;
    }
  }
  // shared swatches (every atlas has them, so crowns, chains and glows work on any monster)
  const SW = { gold: [0, 128, 16, 16], iron: [16, 128, 16, 16], rust: [32, 128, 16, 16], ember: [48, 128, 16, 16], ice: [64, 128, 16, 16], dark: [80, 128, 16, 16], red: [96, 128, 16, 16], spore: [112, 128, 16, 16] };
  function paintCommon(T) {
    paint(T, SW.gold, (x, y, w) => { const n = fb(x, y, w, 8, 901); return scl([226, 172, 64], 0.65 + n * 0.55 + (hash(x, y, 3) > 0.93 ? 0.3 : 0)); });
    paint(T, SW.iron, (x, y, w) => { const n = fb(x, y, w, 8, 902), r = fb(x, y, w, 4, 903); return r > 0.66 ? mixC([74, 70, 66], [112, 58, 30], (r - 0.66) * 3) : scl([74, 72, 70], 0.7 + n * 0.5); });
    paint(T, SW.rust, (x, y, w) => { const n = fb(x, y, w, 6, 904); return mixC([126, 62, 30], [70, 40, 26], n); });
    paint(T, SW.ember, (x, y, w) => { const n = fb(x, y, w, 6, 905); return [255, 120 + n * 120, 30 + n * 50, 255, 1]; });
    paint(T, SW.ice, (x, y, w) => { const n = fb(x, y, w, 6, 906); return [150 + n * 90, 225 + n * 30, 255, 255, 1]; });
    paint(T, SW.dark, (x, y, w) => { const n = fb(x, y, w, 6, 907); return scl([34, 30, 28], 0.7 + n * 0.6); });
    paint(T, SW.red, (x, y, w) => { const n = fb(x, y, w, 6, 908); return [230 + n * 25, 40 + n * 60, 50, 255, 1]; });
    paint(T, SW.spore, (x, y, w) => { const n = fb(x, y, w, 6, 909); return [120 + n * 80, 255, 190 + n * 60, 255, 1]; });
  }
  const TEX = {};
  function texOf(kind) {
    if (TEX[kind]) return TEX[kind];
    const T = newTex(); paintCommon(T); PAINT[kind](T, RC[kind]); dither(T);
    return TEX[kind] = T;
  }

  // ---------------- meshes ----------------
  const DS = 1, TR = 2, SP = 4;   // two-sided, see-through, wet shine
  class Mesh {
    constructor() { this.v = []; this.t = []; }
    P(p) { this.v.push(p); return this.v.length - 1; }
    tri(a, b, c, uv, rc, f, ctr) {
      if (ctr) {
        const A = this.v[a], n = cross(sub(this.v[b], A), sub(this.v[c], A));
        if (dot(n, sub(A, ctr)) < 0) { const t = b; b = c; c = t; uv = [uv[0], uv[1], uv[4], uv[5], uv[2], uv[3]]; }
      }
      this.t.push({ a, b, c, uv, rc, f: f | 0 });
    }
    quad(a, b, c, d, u0, v0, u1, v1, rc, f, ctr) {
      this.tri(a, b, c, [u0, v0, u1, v0, u1, v1], rc, f, ctr); this.tri(a, c, d, [u0, v0, u1, v1, u0, v1], rc, f, ctr);
    }
    // lofted tube along pts. rs[i]: radius, or [rx, rz, ox, oz] (x = sideways, z = the frame's second axis).
    // For a nearly vertical tube u = 0 faces the monster's right and u = 0.75 faces forward;
    // for a forward-running tube u = 0 is the right side, 0.25 the top, 0.75 the underside.
    tube(pts, rs, n, rc, o = {}) {
      const m = pts.length, R = [], L = [0];
      for (let i = 1; i < m; i++) L.push(L[i - 1] + len(sub(pts[i], pts[i - 1])));
      const tot = L[m - 1] || 1;
      let sx = null;
      for (let i = 0; i < m; i++) {
        const d = nrm(sub(pts[min(m - 1, i + 1)], pts[max(0, i - 1)]));
        if (!sx) {
          let s = o.side;
          if (!s) { const up = o.up || [0, 0, 1]; s = abs(dot(d, up)) > 0.9 ? [1, 0, 0] : cross(d, up); }
          sx = s;
        }
        sx = sub(sx, mul(d, dot(sx, d))); if (len(sx) < 1e-5) sx = abs(d[0]) < 0.9 ? cross(d, [1, 0, 0]) : cross(d, [0, 1, 0]);
        sx = nrm(sx);
        const sz = cross(sx, d), r = rs[i], rx = r.length ? r[0] : r, rz = r.length ? r[1] : r;
        const c = add(pts[i], add(mul(sx, r[2] || 0), mul(sz, r[3] || 0))), ring = [];
        for (let k = 0; k < n; k++) { const a = k / n * PI * 2 + (o.rot || 0); ring.push(this.P(add(c, add(mul(sx, cos(a) * rx), mul(sz, sin(a) * rz))))); }
        R.push({ ring, c });
      }
      const rep = o.rep || 1, vr = o.vrep || 1, f = o.f | 0, v0 = o.v0 || 0;
      for (let i = 0; i < m - 1; i++) {
        const ctr = lerp(R[i].c, R[i + 1].c, 0.5), va = v0 + L[i] / tot * vr, vb = v0 + L[i + 1] / tot * vr;
        for (let k = 0; k < n; k++) {
          const k1 = (k + 1) % n;
          this.quad(R[i].ring[k], R[i].ring[k1], R[i + 1].ring[k1], R[i + 1].ring[k], k / n * rep, va, (k + 1) / n * rep, vb, rc, f, f & DS ? null : ctr);
        }
      }
      const mid = lerp(R[0].c, R[m - 1].c, 0.5);
      for (const [end, crc] of [[0, o.cap0], [m - 1, o.cap1]]) {
        if (!crc) continue;
        const ring = R[end].ring, c = this.P(R[end].c), cr = crc === true ? rc : crc;
        for (let k = 0; k < n; k++) {
          const k1 = (k + 1) % n, a0 = k / n * PI * 2, a1 = (k + 1) / n * PI * 2;
          this.tri(c, ring[k], ring[k1], [0.5, 0.5, 0.5 + cos(a0) * 0.49, 0.5 + sin(a0) * 0.49, 0.5 + cos(a1) * 0.49, 0.5 + sin(a1) * 0.49], cr, f, m > 1 ? mid : null);
        }
      }
      return R;
    }
    // a bone: knobbly at both ends
    bone(a, b, r, rc, n = 5) {
      this.tube([a, lerp(a, b, 0.12), lerp(a, b, 0.5), lerp(a, b, 0.88), b], [r * 1.25, r * 0.95, r * 0.8, r * 0.95, r * 1.2], n, rc);
    }
    limb(pts, rs, rc, n = 5, o) { return this.tube(pts, rs, n, rc, o); }
    // flat card; corners a b c d go (u0,v0) (u1,v0) (u1,v1) (u0,v1)
    card(a, b, c, d, rc, f = DS) {
      const e = 0.002, i = [this.P(a), this.P(b), this.P(c), this.P(d)];
      this.quad(i[0], i[1], i[2], i[3], e, e, 1 - e, 1 - e, rc, f);
    }
    // a grid of points rows[r][c]; u runs along a row, v down the rows
    sheet(rows, rc, f = DS) {
      const R = rows.length, C = rows[0].length, id = rows.map(r => r.map(p => this.P(p))), e = 0.002;
      for (let i = 0; i < R - 1; i++) for (let j = 0; j < C - 1; j++)
        this.quad(id[i][j], id[i][j + 1], id[i + 1][j + 1], id[i + 1][j], e + j / (C - 1) * (1 - 2 * e), e + i / (R - 1) * (1 - 2 * e), e + (j + 1) / (C - 1) * (1 - 2 * e), e + (i + 1) / (R - 1) * (1 - 2 * e), rc, f);
    }
    box(c, ax, h, rc, f = 0) {
      const P = (i, j, k) => this.P(add(c, add(add(mul(ax[0], h[0] * i), mul(ax[1], h[1] * j)), mul(ax[2], h[2] * k))));
      const v = [P(-1, -1, -1), P(1, -1, -1), P(1, 1, -1), P(-1, 1, -1), P(-1, -1, 1), P(1, -1, 1), P(1, 1, 1), P(-1, 1, 1)];
      for (const [a, b, cc, d] of [[0, 1, 2, 3], [4, 5, 6, 7], [0, 1, 5, 4], [3, 2, 6, 7], [0, 3, 7, 4], [1, 2, 6, 5]]) this.quad(v[a], v[b], v[cc], v[d], 0.01, 0.01, 0.99, 0.99, rc, f, c);
    }
    // a small eight-sided gem (spores, sparks, eyes on stalks)
    gem(c, r, rc, f = 0) {
      const p = [[r, 0, 0], [-r, 0, 0], [0, r, 0], [0, -r, 0], [0, 0, r * 1.2], [0, 0, -r * 1.2]].map(q => this.P(add(c, q)));
      for (const [a, b] of [[0, 2], [2, 1], [1, 3], [3, 0]]) for (const e of [4, 5]) this.tri(p[a], p[b], p[e], [0.2, 0.2, 0.8, 0.2, 0.5, 0.8], rc, f, c);
    }
    // a cone (horn, spike, claw, shard) from a base disc toward a tip
    cone(base, tip, r, rc, n = 4, f = 0) { this.tube([base, tip], [r, 0.0005], n, rc, { cap0: true, f }); }
  }

  // ---------------- the monsters ----------------
  const RC = {
    skeleton: { bone: [0, 0, 32, 32], skull: [32, 0, 48, 40], rib: [80, 0, 48, 40], pelvis: [0, 32, 32, 24], hand: [32, 40, 24, 24], blade: [56, 40, 24, 40], grip: [80, 40, 8, 16], shroud: [88, 40, 40, 48], chain: [0, 56, 16, 32], vert: [16, 56, 16, 32], foot: [32, 64, 24, 16] },
    rat: { fur: [0, 0, 64, 48], head: [64, 0, 32, 40], ear: [96, 0, 16, 16], tail: [112, 0, 16, 48], paw: [96, 16, 16, 16], whisk: [96, 32, 16, 16], tooth: [64, 40, 8, 8], leg: [0, 48, 32, 32], jaw: [32, 48, 32, 16] },
    bat: { fur: [0, 0, 48, 32], head: [48, 0, 32, 32], ear: [80, 0, 16, 32], wing: [0, 32, 80, 56], muz: [96, 0, 8, 8], leaf: [104, 0, 8, 8], fang: [96, 8, 16, 8], bone: [112, 0, 16, 32], leg: [96, 16, 16, 16] },
    slug: { skin: [0, 0, 64, 64], foot: [64, 0, 32, 16], mantle: [64, 16, 48, 32], stalk: [112, 16, 16, 32], mouth: [0, 64, 32, 32], drip: [112, 0, 8, 16], puddle: [32, 64, 32, 32], lip: [64, 48, 32, 16] },
    husk: { torso: [0, 0, 64, 48], skin: [64, 0, 32, 32], head: [64, 32, 48, 40], legs: [0, 48, 32, 32], kelp: [96, 0, 16, 32], fluke: [112, 0, 16, 16], shell: [112, 16, 8, 8], hair: [32, 48, 32, 16], chain: [112, 32, 16, 32] },
    shambler: { stalk: [0, 0, 64, 64], cap: [64, 0, 64, 48], gill: [64, 48, 64, 16], ring: [64, 64, 32, 16], root: [0, 64, 32, 32], volva: [96, 64, 32, 16], cup: [32, 64, 32, 16] },
    imp: { skin: [0, 0, 64, 64], head: [64, 0, 48, 40], horn: [112, 0, 16, 32], ear: [112, 32, 16, 16], wing: [0, 64, 64, 48], flame: [64, 40, 16, 32], fire: [80, 40, 16, 16], claw: [96, 40, 16, 16], hoof: [64, 72, 16, 16] },
    wraith: { robe: [0, 0, 64, 64], hood: [64, 0, 48, 40], arm: [112, 0, 16, 32], ice: [112, 32, 16, 16], wrap: [0, 64, 64, 32], heart: [64, 40, 16, 16] },
  };

  // ---- Bone Rattler: a gaunt hunched skeleton in a rotted burial shroud, an iron grave-collar with a broken
  // chain on its neck, swinging a notched falchion.
  function skeleton(st, M) {
    const K = RC.skeleton, { t, ph, wind, hit, mv } = st;
    const bob = mv * abs(sin(ph)) * 0.016, sway = sin(t * 1.3) * 0.012 * (1 - mv);
    const H = [sway, 0, 0.5 + bob];
    for (const sd of [-1, 1]) {
      const p = ph + (sd > 0 ? PI : 0), hip = add(H, [sd * 0.068, 0, -0.012]);
      const foot = [sd * 0.085, sin(p) * 0.13 * mv + 0.01 - 0.04 * hit * (sd > 0 ? -1 : 1), 0.04 + max(0, cos(p)) * 0.05 * mv];
      const knee = ik(hip, foot, 0.245, 0.245, [0, 1, 0.1]);
      M.bone(hip, knee, 0.019, K.bone); M.bone(knee, foot, 0.015, K.bone);
      M.box(add(foot, [0, 0.03, -0.022]), I3, [0.024, 0.05, 0.013], K.foot);
    }
    const lean = 0.05 - 0.05 * wind + 0.12 * hit;
    const N = add(H, [0, lean, 0.33 - 0.02 * hit]);
    const sp = [add(H, [0, -0.01, 0.02]), add(H, [0, -0.028, 0.12]), add(H, [0, lean * 0.45 - 0.012, 0.23]), N];
    M.tube(sp, [0.021, 0.019, 0.019, 0.017], 5, K.vert);
    const cage = [lerp(sp[1], sp[2], 0.25), sp[2], lerp(sp[2], N, 0.5), lerp(sp[2], N, 0.94)].map(p => add(p, [0, 0.035, 0]));
    M.tube(cage, [[0.072, 0.05], [0.112, 0.08], [0.118, 0.084], [0.082, 0.06]], 8, K.rib, { f: DS, side: [1, 0, 0] });
    M.tube([add(H, [0, 0.01, -0.055]), add(H, [0, 0.012, 0.0]), add(H, [0, 0, 0.065])], [[0.06, 0.035], [0.1, 0.055], [0.088, 0.05]], 6, K.pelvis, { f: DS, side: [1, 0, 0] });
    const Ls = add(N, [-0.13, -0.012, -0.04]), Rs = add(N, [0.13, -0.012, -0.04]);
    M.bone(N, Ls, 0.011, K.bone, 4); M.bone(N, Rs, 0.011, K.bone, 4);
    // the iron grave-collar and its broken chain
    const cl = []; for (let i = 0; i <= 7; i++) { const a = i / 7 * PI * 2; cl.push(add(N, [cos(a) * 0.05, sin(a) * 0.048 + 0.008, 0.004])); }
    M.tube(cl, cl.map(() => 0.011), 4, SW.iron);
    const cf = add(N, [0, 0.058, -0.004]), cd = nrm([sin(t * 2.1) * 0.25, 0.15 + 0.4 * hit, -1]);
    const cw = nrm(cross(cd, [0, 1, 0]));
    M.card(add(cf, mul(cw, -0.014)), add(cf, mul(cw, 0.014)), add(add(cf, mul(cd, 0.17)), mul(cw, 0.014)), add(add(cf, mul(cd, 0.17)), mul(cw, -0.014)), K.chain);
    // skull with a hinged jaw
    const nod = -0.18 * wind + 0.25 * hit, up = nrm([0, sin(nod) + 0.08, cos(nod)]);
    const hb = add(N, [0, 0.022, 0.035]), sk = [0, 0.035, 0.085, 0.135, 0.163].map(z => add(hb, mul(up, z)));
    M.tube(sk, [[0.044, 0.048, 0, -0.004], [0.064, 0.072, 0, 0.004], [0.07, 0.079, 0, 0.012], [0.06, 0.07, 0, 0.018], [0.03, 0.035, 0, 0.02]], 8, K.skull, { side: [1, 0, 0], cap0: K.bone });
    const jaw = 0.35 * wind + 0.15 * sin(t * 3) * (1 - mv) * 0.3;
    const hinge = add(hb, mul(up, 0.03)), jp = [[-0.045, -0.005, 0], [-0.03, 0.045, -0.035], [0, 0.065, -0.042], [0.03, 0.045, -0.035], [0.045, -0.005, 0]].map(q => rot(add(hinge, q), hinge, [1, 0, 0], jaw));
    M.tube(jp, [0.011, 0.012, 0.013, 0.012, 0.011], 4, K.bone);
    // arms: the left swings, the right carries the falchion through windup, chop and recovery
    const sw = sin(ph) * 0.07 * mv;
    const Lw = add(Ls, [-0.025, 0.07 - sw + 0.12 * wind, -0.37 + 0.12 * wind]), Le = ik(Ls, Lw, 0.2, 0.19, [-0.3, -1, 0]);
    M.bone(Ls, Le, 0.014, K.bone, 4); M.bone(Le, Lw, 0.012, K.bone, 4);
    const lf = nrm(sub(Lw, Le)), ls = nrm(cross(lf, [0, 1, 0]));
    M.card(add(Lw, mul(ls, -0.028)), add(Lw, mul(ls, 0.028)), add(add(Lw, mul(lf, 0.085)), mul(ls, 0.028)), add(add(Lw, mul(lf, 0.085)), mul(ls, -0.028)), K.hand);
    const RW = lerp(lerp([0.02, 0.2, -0.24], [0.03, -0.07, 0.27], wind), [0.0, 0.34, -0.12], hit), BD = nrm(lerp(lerp([0, 0.55, 0.83], [0, -0.6, 0.8], wind), [0, 0.9, -0.42], hit));
    const Rw = add(Rs, RW), Re = ik(Rs, Rw, 0.2, 0.19, [0.4, -0.6, -0.4]);
    M.bone(Rs, Re, 0.014, K.bone, 4); M.bone(Re, Rw, 0.012, K.bone, 4);
    const wa0 = nrm(cross(BD, [1, 0, 0])), wa = nrm(add(wa0, mul(nrm(cross(BD, wa0)), 0.8))), ax = [nrm(cross(BD, wa)), BD, wa];
    M.box(Rw, ax, [0.02, 0.026, 0.022], K.bone);
    M.tube([add(Rw, mul(BD, -0.06)), add(Rw, mul(BD, 0.02))], [0.012, 0.012], 4, K.grip, { cap0: SW.iron });
    M.box(add(Rw, mul(BD, 0.03)), ax, [0.01, 0.007, 0.042], SW.iron);
    const g0 = add(Rw, mul(BD, 0.035)), b0 = add(g0, mul(wa, -0.014)), e0 = add(g0, mul(wa, 0.052));
    M.card(b0, e0, add(e0, mul(BD, 0.42)), add(b0, mul(BD, 0.42)), K.blade);
    // rotted shroud hanging down the back, and a loincloth at the front
    const tr = 0.05 * mv + 0.06 * wind - 0.04 * hit;
    const rows = []; for (let r = 0; r < 5; r++) {
      const k = r / 4, row = [];
      for (let c = 0; c < 4; c++) {
        const top = lerp(add(Ls, [0.01, -0.035, 0.012]), add(Rs, [-0.01, -0.035, 0.012]), c / 3);
        row.push(add(top, [(c / 3 - 0.5) * k * 0.1 + sin(t * 1.7 + c * 1.3 + r) * 0.012 * k, -0.03 - k * (0.05 + tr) - sin(t * 2 + c) * 0.012 * k, -k * 0.5]));
      }
      rows.push(row);
    }
    M.sheet(rows, K.shroud);
    const lc = []; for (let r = 0; r < 3; r++) { const k = r / 2; lc.push([-1, 1].map(s => add(H, [s * 0.055 * (1 - k * 0.2) + sin(t * 2.2 + r) * 0.01 * k, 0.068 + k * (0.02 + 0.03 * mv * sin(ph)), 0.04 - k * 0.2]))); }
    M.sheet(lc, K.shroud);
    return { head: add(sk[4], mul(up, -0.02)), hr: 0.07, fr: 0.2 };
  }

  // ---- Gnawer: a mangy giant sewer rat, scarred and half-bald, ribs of the spine showing; it rears and lunges.
  function rat(st, M) {
    const K = RC.rat, { t, ph, wind, hit, mv } = st;
    const rear = wind * 0.5 - hit * 0.25, lunge = hit * 0.28 - wind * 0.06, piv = [0, -0.25, 0.3];
    const P = p => rot(add(p, [0, lunge, abs(sin(ph * 2)) * 0.02 * mv]), add(piv, [0, lunge, 0]), [1, 0, 0], rear);
    const spine = [[0, -0.44, 0.34], [0, -0.3, 0.42], [0, -0.08, 0.47], [0, 0.14, 0.44], [0, 0.29, 0.41]].map(P);
    M.tube(spine, [[0.06, 0.06], [0.15, 0.155], [0.172, 0.18], [0.14, 0.15], [0.092, 0.1]], 8, K.fur, { cap0: K.fur });
    const jaw = 0.3 * wind + 0.45 * hit * (1 - hit) * 4 * 0.5 + (mv ? 0 : max(0, sin(t * 2.3)) * 0.06);
    const head = [[0, 0.28, 0.42], [0, 0.39, 0.435], [0, 0.51, 0.4], [0, 0.6, 0.355], [0, 0.64, 0.335]].map(P);
    M.tube(head, [[0.096, 0.094], [0.082, 0.078], [0.052, 0.046], [0.022, 0.02], [0.006, 0.006]], 7, K.head);
    const hg = P([0, 0.35, 0.385]);
    const jp = [[0, 0.35, 0.385], [0, 0.47, 0.35], [0, 0.585, 0.322]].map(q => rot(P(q), hg, [1, 0, 0], jaw));
    M.tube(jp, [[0.055, 0.03], [0.04, 0.022], [0.012, 0.01]], 5, K.jaw);
    for (const sx of [-1, 1]) {   // yellow incisors, the lower pair on the jaw
      const tp = P([sx * 0.007, 0.628, 0.33]);
      M.box(add(tp, [0, 0, -0.012]), I3, [0.006, 0.004, 0.016], K.tooth);
      const lt = jp[2]; M.box(add(lt, [sx * 0.006, 0.005, 0.012]), I3, [0.005, 0.004, 0.013], K.tooth);
      // ears: rounded, the left one torn
      const eb = P([sx * 0.055, 0.36, 0.5]), et = P([sx * 0.1, 0.33, 0.585]), ew = mul(nrm([0.3 * sx, 1, 0]), 0.04);
      M.card(sub(eb, ew), add(eb, ew), add(et, ew), sub(et, ew), K.ear);
      // whiskers
      const wb = P([sx * 0.03, 0.57, 0.36]);
      M.card(add(wb, [0, 0, 0.03]), add(wb, [sx * 0.15, -0.04, 0.05]), add(wb, [sx * 0.15, -0.04, -0.05]), add(wb, [0, 0, -0.03]), K.whisk);
    }
    // legs: a gallop when it runs
    for (const sx of [-1, 1]) {
      const pf = ph + (sx > 0 ? 0.6 : 0), ph2 = ph + PI + (sx > 0 ? 0.6 : 0);
      const sh = P([sx * 0.085, 0.18, 0.37]), fpaw = add(P([sx * 0.095, 0.22, 0.02]), [0, sin(pf) * 0.1 * mv + 0.12 * hit, max(0, cos(pf)) * 0.06 * mv + 0.16 * wind]);
      fpaw[2] = max(0.012, fpaw[2]);
      const el = ik(sh, fpaw, 0.2, 0.2, [0, -1, 0]);
      M.limb([sh, el, fpaw], [0.04, 0.025, 0.018], K.leg, 5);
      const fd = nrm([0, 1, -0.2]), fs = [0.02, 0, 0];
      M.card(sub(fpaw, fs), add(fpaw, fs), add(add(fpaw, fs), mul(fd, 0.06)), add(sub(fpaw, fs), mul(fd, 0.06)), K.paw);
      const hp = P([sx * 0.1, -0.27, 0.37]), toe = add([sx * 0.11, -0.2 + lunge * 0.4, 0.012], [0, sin(ph2) * 0.12 * mv, max(0, cos(ph2)) * 0.06 * mv]);
      const heel = add(toe, [0, -0.13, 0.05]), knee = ik(hp, heel, 0.17, 0.17, [0, 1, 0]);
      M.limb([hp, knee, heel], [0.07, 0.04, 0.02], K.leg, 5);
      M.card(add(heel, [-0.022, 0, 0]), add(heel, [0.022, 0, 0]), add(toe, [0.024, 0.03, -0.006]), add(toe, [-0.024, 0.03, -0.006]), K.paw);
    }
    const tl = []; for (let i = 0; i <= 7; i++) { const k = i / 7; tl.push(add(P([0, -0.44, 0.33]), [sin(t * 2.6 + i * 0.7) * 0.09 * k + sin(ph) * 0.03 * k, -k * 0.62, -k * 0.3 + k * k * 0.04])); tl[i][2] = max(0.012, tl[i][2]); }
    M.tube(tl, tl.map((_, i) => 0.032 * (1 - i / 8) + 0.004), 5, K.tail, { vrep: 3 });
    return { head: head[1], hr: 0.09, fr: 0.3 };
  }

  // wings for the bat (and smaller for the imp): arm and finger bones with membrane between, the trailing edge
  // scalloped between the finger tips. Sh shoulder, s side (+1 right), flap angle, K the hip it joins.
  function wing(M, Sh, s, flap, fold, sc, rcM, rcB, K) {
    const L = { E: [0.22, -0.035, 0.06], Wr: [0.44, 0, 0.03], F1: [0.6, 0.12, 0.22], F2: [0.94, 0.0, -0.02], F3: [0.76, -0.05, -0.27], F4: [0.48, -0.05, -0.39] };
    for (const k of ['F1', 'F2', 'F3', 'F4']) L[k] = lerp(L[k], lerp(L.Wr, L[k], 0.35), fold);
    const kl = [(K[0] - Sh[0]) * s / sc, (K[1] - Sh[1]) / sc, (K[2] - Sh[2]) / sc];
    const pull = (a, b, k = 0.2) => lerp(lerp(a, b, 0.5), L.Wr, k);
    const Q = { Sh: [0, 0, 0], K: kl, ...L, M12: pull(L.F1, L.F2), M23: pull(L.F2, L.F3, 0.22), M34: pull(L.F3, L.F4, 0.22), M4K: lerp(lerp(L.F4, kl, 0.5), L.Wr, 0.12) };
    const W = q => rot(add(Sh, [s * q[0] * sc, q[1] * sc, q[2] * sc]), Sh, [0, 1, 0], -s * flap), id = {};
    for (const k in Q) id[k] = M.P(k === 'K' ? K : W(Q[k]));
    const uv = k => [clamp(Q[k][0], 0.001, 0.999), clamp((Q[k][2] + 0.45) / 0.75, 0.001, 0.999)];
    for (const [a, b, c] of [['Sh', 'E', 'K'], ['E', 'Wr', 'K'], ['Wr', 'M4K', 'K'], ['Wr', 'F4', 'M4K'], ['Wr', 'M34', 'F4'], ['Wr', 'F3', 'M34'], ['Wr', 'M23', 'F3'], ['Wr', 'F2', 'M23'], ['Wr', 'M12', 'F2'], ['Wr', 'F1', 'M12']])
      M.tri(id[a], id[b], id[c], [...uv(a), ...uv(b), ...uv(c)], rcM, DS);
    const w = k => M.v[id[k]];
    M.limb([w('Sh'), w('E'), w('Wr')], [0.02 * sc, 0.016 * sc, 0.013 * sc], rcB, 4);
    for (const f of ['F1', 'F2', 'F3', 'F4']) M.limb([w('Wr'), w(f)], [0.009 * sc, 0.003 * sc], rcB, 3);
    M.cone(w('Wr'), W(add(L.Wr, [0.02, 0.07, 0.08])), 0.01 * sc, rcB, 3);   // thumb claw
  }

  // ---- Gloom Bat: a heavy cave bat with tall ribbed ears, a leaf nose and a mouthful of needles.
  function bat(st, M) {
    const K = RC.bat, { t, wind, hit } = st;
    const flap = sin(t * 11) * 0.75 * (1 - wind * 0.6) + 0.15 - wind * 0.5, pitch = wind * 0.35 - hit * 0.6;
    const piv = [0, 0, 0.5], P = p => rot(add(p, [0, hit * 0.25, -abs(sin(t * 11)) * 0.02]), piv, [1, 0, 0], pitch);
    const body = [[0, -0.03, 0.33], [0, -0.02, 0.42], [0, 0, 0.52], [0, 0.02, 0.6], [0, 0.03, 0.63]].map(P);
    M.tube(body, [[0.06, 0.055], [0.115, 0.105], [0.13, 0.12], [0.1, 0.095], [0.06, 0.06]], 7, K.fur, { side: [1, 0, 0], cap0: K.fur });
    const hd = [[0, 0.035, 0.61], [0, 0.04, 0.66], [0, 0.045, 0.72], [0, 0.04, 0.76], [0, 0.035, 0.775]].map(P);
    M.tube(hd, [[0.07, 0.065], [0.088, 0.085], [0.085, 0.082], [0.06, 0.058], [0.02, 0.02]], 7, K.head, { side: [1, 0, 0] });
    const mz = [P([0, 0.1, 0.675]), P([0, 0.15, 0.67])];
    M.tube(mz, [[0.036, 0.03], [0.022, 0.02]], 5, K.muz, { cap1: K.muz });
    const lf = P([0, 0.152, 0.68]); M.card(add(lf, [-0.018, 0, -0.005]), add(lf, [0.018, 0, -0.005]), add(lf, [0.012, -0.01, 0.045]), add(lf, [-0.012, -0.01, 0.045]), K.leaf);
    const mo = 0.4 * wind + 0.6 * hit;   // the mouth gapes when it dives
    if (mo > 0.05) { const m0 = P([0, 0.125, 0.655]); M.card(add(m0, [-0.03, 0.005, 0]), add(m0, [0.03, 0.005, 0]), add(m0, [0.03, -0.01, -0.045 * mo]), add(m0, [-0.03, -0.01, -0.045 * mo]), K.fang); }
    for (const s of [-1, 1]) {
      const eb = P([s * 0.045, 0.03, 0.74]), et = P([s * 0.13 + sin(t * 3 + s) * 0.01, -0.01, 0.98]), ew = P([s * 0.1, 0.03, 0.75]);
      M.card(eb, ew, add(et, [s * 0.015, 0, 0]), add(et, [-s * 0.02, 0, -0.01]), K.ear);
      wing(M, P([s * 0.075, 0.0, 0.57]), s, flap, wind * 0.3, 1.0, K.wing, K.bone, P([s * 0.05, -0.02, 0.38]));
      const hip = P([s * 0.04, -0.03, 0.35]), ft = add(hip, [s * 0.02, -0.03 + sin(t * 4) * 0.01, -0.12]);
      M.limb([hip, ft], [0.014, 0.008], K.leg, 4);
      M.cone(ft, add(ft, [0, 0.04, -0.03]), 0.008, SW.dark, 3);
    }
    return { head: hd[3], hr: 0.07, fr: 0.25 };
  }

  // ---- Mire Slug: a bloated swamp slug the size of a hound - leopard-spotted, glistening, slime dripping from
  // its mantle - that rears up to open a ringed rasping mouth.
  function slug(st, M) {
    const K = RC.slug, { t, ph, wind, hit, mv, dead } = st, dk = ease(dead);
    const flat = 1 - dk * 0.7, wide = 1 + dk * 0.35;
    const N = 10, ys = [-1.0, -0.82, -0.6, -0.36, -0.12, 0.1, 0.3, 0.46, 0.58, 0.68];
    const rx = [0.04, 0.13, 0.21, 0.26, 0.285, 0.28, 0.25, 0.2, 0.14, 0.07], rz = [0.03, 0.08, 0.14, 0.2, 0.245, 0.26, 0.235, 0.18, 0.13, 0.085];
    const rear = (wind * 0.55 - hit * 0.1) * (1 - dk), lunge = hit * 0.25;
    const pts = [], rs = [];
    for (let i = 0; i < N; i++) {
      const w = sin(ph * 1.2 - i * 0.8) * 0.02 * (mv + 0.3), rzi = rz[i] * flat;
      let p = [sin(t * 1.3 + i * 0.5) * 0.02, ys[i] + lunge * (i / N) + w, rzi * 0.95];
      if (ys[i] > 0.0) p = rot(p, [0, 0.0, 0.2], [1, 0, 0], -rear * min(1, ys[i] / 0.5));
      pts.push(p); rs.push([rx[i] * wide * (1 + w), rzi]);
    }
    const open = ease(wind) * (1 - hit * 0.5) + hit * 0.5;
    rs[N - 1] = [0.07 + open * 0.07, 0.09 + open * 0.05];
    M.tube(pts, rs, 9, K.skin, { f: SP, vrep: 1 });
    const front = pts[N - 1], fd = nrm(sub(pts[N - 1], pts[N - 2]));
    const mr = rs[N - 1], [mx_, , mz_] = frame(fd, [0, 0, 1]);
    const mc = add(front, mul(fd, -0.005)), MR = [];
    for (let k = 0; k < 10; k++) { const a = k / 10 * PI * 2; MR.push(M.P(add(mc, add(mul(mx_, cos(a) * mr[0] * 0.98), mul(mz_, sin(a) * mr[1] * 0.98))))); }
    const cId = M.P(add(mc, mul(fd, -0.04 - open * 0.08)));
    for (let k = 0; k < 10; k++) { const a0 = k / 10 * PI * 2, a1 = (k + 1) / 10 * PI * 2; M.tri(cId, MR[k], MR[(k + 1) % 10], [0.5, 0.5, 0.5 + cos(a0) * 0.49, 0.5 + sin(a0) * 0.49, 0.5 + cos(a1) * 0.49, 0.5 + sin(a1) * 0.49], open > 0.15 ? K.mouth : K.lip, DS); }
    // the pale fringe of its foot
    const fp = pts.map(p => [p[0], p[1], 0.025]), fr = rs.map((r, i) => [r[0] + 0.045 * (i > 0 && i < N - 1 ? 1 : 0.4), 0.028]);
    M.tube(fp.slice(0, N - 1), fr.slice(0, N - 1), 7, K.foot);
    // the mantle, a saddle over the front half with a breathing hole on the right
    const mt = [3, 4, 5, 6, 7].map(i => add(pts[i], [0, 0, rs[i][1] * 0.55]));
    M.tube(mt, [[0.06, 0.03], [0.25, 0.11], [0.27, 0.12], [0.23, 0.1], [0.08, 0.04]].map(r => [r[0] * wide, r[1] * flat]), 8, K.mantle, { f: SP });
    // eye stalks and feelers
    if (dk < 0.9) {
      for (const s of [-1, 1]) {
        const b = add(pts[N - 2], [s * 0.06, 0.02, rs[N - 2][1] * 0.8]), dir = nrm([s * 0.3 + sin(t * 2 + s) * 0.15, 0.55 + wind * 0.4, 1 - dk]);
        const st1 = [b, add(b, add(mul(dir, 0.17), [sin(t * 3 + s) * 0.03, 0, 0])), add(b, mul(dir, 0.34 * (1 - dk)))];
        M.tube(st1, [0.034, 0.024, 0.018], 5, K.stalk, { cap1: K.stalk });
        M.gem(st1[2], 0.03, K.stalk);
        const fb_ = add(front, [s * 0.05, -0.02, -0.03]);
        M.tube([fb_, add(fb_, [s * 0.06, 0.1, -0.04 + sin(t * 4 + s) * 0.01])], [0.022, 0.008], 4, K.stalk, { cap1: K.stalk });
      }
    }
    // slime drips off the mantle edge, and a wet puddle under it
    for (let i = 0; i < 5; i++) {
      const k = (i + 0.5) / 5, j = 3 + floor(k * 4), s = i % 2 ? 1 : -1, b = add(pts[j], [s * rs[j][0] * 0.85, 0, rs[j][1] * 0.35]);
      const dl = 0.06 + 0.06 * ((t * 0.7 + i * 0.37) % 1);
      M.card(add(b, [0, -0.012, 0]), add(b, [0, 0.012, 0]), add(b, [s * 0.01, 0.006, -dl]), add(b, [s * 0.01, -0.006, -dl]), K.drip, DS | TR);
    }
    const pw = 0.42 * wide;
    M.card([-pw, -0.95, 0.008], [pw, -0.95, 0.008], [pw, 0.75, 0.008], [-pw, 0.75, 0.008], K.puddle, DS | TR);
    return { head: add(pts[N - 2], [0, 0, rs[N - 2][1]]), hr: 0.11, fr: 0.45, own: 1 };
  }

  // ---- Drowned Husk: a bloated drowned sailor in a rotted striped jersey, barnacles in its skin, kelp in its
  // hair, swinging a rusted boat anchor.
  function husk(st, M) {
    const K = RC.husk, { t, ph, wind, hit, mv } = st;
    const bob = abs(sin(ph)) * 0.02 * mv, H = [sin(t * 0.9) * 0.01, 0, 0.44 + bob];
    for (const s of [-1, 1]) {
      const p = ph + (s > 0 ? PI : 0), hip = add(H, [s * 0.09, 0, 0]);
      const foot = [s * 0.11, sin(p) * 0.1 * mv + (s > 0 ? -0.04 : 0.05) * hit, 0.05 + max(0, cos(p)) * 0.04 * mv];
      const knee = ik(hip, foot, 0.22, 0.22, [0, 1, 0]);
      M.limb([hip, knee, foot], [0.07, 0.058, 0.05], K.legs, 6);
      M.box(add(foot, [0, 0.035, -0.025]), I3, [0.045, 0.07, 0.025], K.skin);
    }
    const lean = 0.11 + 0.1 * hit - 0.08 * wind, twist = 0.3 * wind - 0.4 * hit;
    const T = p => rot(p, H, [0, 0, 1], twist);
    const sp = [add(H, [0, 0, -0.02]), add(H, [0, 0.03, 0.14]), add(H, [0, lean * 0.6 + 0.02, 0.28]), add(H, [0, lean, 0.4])].map(T);
    M.tube(sp, [[0.16, 0.12], [0.2, 0.165], [0.195, 0.15], [0.16, 0.11]], 9, K.torso, { side: T([1, 0, 0]), cap0: K.legs });
    const N = sp[3];
    const Ls = T(add(N, [-0.19, -0.01, -0.03])), Rs = T(add(N, [0.19, -0.01, -0.03]));
    M.tube([Ls, add(N, [0, 0, 0.02]), Rs], [[0.06, 0.06], [0.1, 0.07], [0.06, 0.06]], 6, K.torso, { up: [0, 1, 0] });
    for (let i = 0; i < 4; i++) {   // barnacles crusted on the left shoulder
      const b = add(Ls, [0.02 + (i % 2) * 0.04, -0.02 + i * 0.012, 0.045 + (i > 1 ? -0.03 : 0)]);
      M.cone(b, add(b, [-0.01, 0, 0.035]), 0.018, K.shell, 5);
    }
    // swollen head, hanging jaw
    const nod = 0.15 * hit - 0.12 * wind, up = nrm([0, 0.25 + sin(nod), 1]);
    const hb = add(N, [0, 0.04, 0.03]), hz = [0, 0.05, 0.11, 0.17, 0.205].map(z => add(hb, mul(up, z)));
    M.tube(hz, [[0.06, 0.06], [0.095, 0.1, 0, 0.005], [0.1, 0.105, 0, 0.01], [0.085, 0.09, 0, 0.012], [0.035, 0.04, 0, 0.01]], 8, K.head, { side: [1, 0, 0], cap0: K.skin });
    const jaw = 0.3 + 0.35 * wind + sin(t * 1.4) * 0.05, hg = add(hb, mul(up, 0.045));
    const jp = [[-0.06, 0.0, 0], [-0.035, 0.07, -0.05], [0.035, 0.07, -0.05], [0.06, 0.0, 0]].map(q => rot(add(hg, q), hg, [1, 0, 0], jaw * 0.4));
    M.tube(jp, [0.024, 0.026, 0.026, 0.024], 5, K.skin);
    // kelp hanging from the scalp and shoulders
    const kelp = (b, l, ph2) => { const rows = []; for (let r = 0; r < 4; r++) { const k = r / 3; rows.push([-1, 1].map(s => add(b, [s * 0.018 + sin(t * 1.6 + ph2 + r) * 0.025 * k, -0.02 - k * 0.04, -k * l]))); } M.sheet(rows, K.kelp, DS); };
    kelp(add(hz[3], [-0.06, -0.04, 0]), 0.3, 0); kelp(add(hz[3], [0.05, -0.05, 0.01]), 0.24, 2); kelp(add(Rs, [0, -0.02, 0.05]), 0.35, 4); kelp(add(hz[4], [0, -0.06, -0.01]), 0.28, 1);
    // arms: the left dangles, the right swings the anchor overhead and down
    const sw = sin(ph) * 0.06 * mv;
    const Lw = add(Ls, [-0.05, 0.08 - sw, -0.4]), Le = ik(Ls, Lw, 0.22, 0.21, [-0.3, -1, 0]);
    M.limb([Ls, Le, Lw], [0.062, 0.05, 0.045], K.skin, 6);
    M.box(add(Lw, [0, 0.01, -0.04]), I3, [0.04, 0.035, 0.05], K.skin);
    const RW = lerp(lerp([0.04, 0.12, -0.36], [0.06, -0.12, 0.32], wind), [0.0, 0.4, -0.1], hit);
    const AD = nrm(lerp(lerp([0.05, 0.25, -1], [0, -0.5, 0.86], wind), [0, 0.95, -0.3], hit));
    const Rw = add(Rs, RW), Re = ik(Rs, Rw, 0.22, 0.21, [0.4, -0.7, -0.3]);
    M.limb([Rs, Re, Rw], [0.062, 0.05, 0.045], K.skin, 6);
    M.box(Rw, frame(AD), [0.045, 0.04, 0.045], K.skin);
    const sh0 = add(Rw, mul(AD, -0.1)), sh1 = add(Rw, mul(AD, 0.58)), aw = nrm(cross(AD, [1, 0, 0])), ax2 = nrm(cross(AD, aw));
    M.tube([sh0, sh1], [0.03, 0.03], 5, SW.rust, { cap0: true, cap1: true });
    M.tube([add(sh0, mul(AD, -0.03)), add(add(sh0, mul(AD, -0.06)), mul(ax2, 0.03)), add(sh0, mul(AD, -0.09)), add(add(sh0, mul(AD, -0.06)), mul(ax2, -0.03)), add(sh0, mul(AD, -0.03))], [0.01, 0.01, 0.01, 0.01, 0.01], 4, SW.iron);
    M.box(add(Rw, mul(AD, 0.07)), [ax2, AD, aw], [0.02, 0.02, 0.13], SW.rust);
    for (const s of [-1, 1]) {
      const a0 = add(sh1, mul(aw, s * 0.01)), a1 = add(add(sh1, mul(aw, s * 0.17)), mul(AD, -0.05)), a2 = add(add(sh1, mul(aw, s * 0.25)), mul(AD, -0.2));
      M.tube([a0, a1, a2], [0.032, 0.027, 0.02], 5, SW.rust);
      const fn_ = nrm(sub(a2, a1)), fw = mul(ax2, 0.075);
      M.card(add(a1, fw), sub(a1, fw), sub(add(a2, mul(fn_, 0.09)), fw), add(add(a2, mul(fn_, 0.09)), fw), K.fluke, DS);
    }
    M.gem(sh1, 0.04, SW.rust);
    return { head: hz[4], hr: 0.09, fr: 0.3 };
  }

  // ---- Spore Shambler: a walking toadstool - a fibrous stalk-body with a hollow face, a wide scaled cap with
  // glowing warts and gills beneath, root legs and root arms. It breathes spores and bursts them when it strikes.
  function shambler(st, M) {
    const K = RC.shambler, { t, ph, wind, hit, mv } = st;
    const B = [0, 0, 0.2];
    for (let i = 0; i < 4; i++) {   // root legs, shuffling in pairs
      const a = i / 4 * PI * 2 + PI / 4, lift = max(0, sin(ph + (i % 2) * PI)) * 0.05 * mv;
      const foot = [cos(a) * 0.2, sin(a) * 0.17 + (i % 2 ? 1 : -1) * sin(ph) * 0.04 * mv, 0.015 + lift];
      M.limb([add(B, [cos(a) * 0.05, sin(a) * 0.05, 0.02]), add(lerp(B, foot, 0.55), [0, 0, 0.05 + lift]), foot, add(foot, [cos(a) * 0.05, sin(a) * 0.05, -0.012])], [0.055, 0.04, 0.025, 0.012], K.root, 5);
    }
    M.tube([[0, 0, 0.06], [0, 0, 0.16], [0, 0, 0.26]], [[0.13, 0.12], [0.155, 0.145], [0.13, 0.125]], 9, K.volva, { side: [1, 0, 0], f: DS });
    // the body leans back in the windup and slams forward in the strike
    const lean = -0.35 * wind + 0.55 * hit + sin(t * 1.1) * 0.03, U = p => rot(p, B, [1, 0, 0], -lean);
    const sp = [[0, 0, 0.22], [0, 0.01, 0.4], [0, 0.03, 0.58], [0, 0.03, 0.72], [0, 0.02, 0.8]].map(U);
    M.tube(sp, [0.12, 0.105, 0.098, 0.1, 0.09], 9, K.stalk, { side: [1, 0, 0] });
    // the ring (annulus) skirt hanging under the cap
    const rp = [U([0, 0.03, 0.7]), U([0, 0.03, 0.62])];
    M.tube(rp, [0.105, 0.155], 9, K.ring, { side: [1, 0, 0], f: DS });
    // cap, scaled and drooping at the rim, gills underneath
    const capT = U([0, 0.02, 0.78]), cu = nrm(sub(U([0, 0.02, 1]), capT)), cz = [-0.04, 0.0, 0.06, 0.15, 0.2];
    const cpts = cz.map(z => add(capT, mul(cu, z)));
    const rim = [[0.36, 0.34], [0.4, 0.38], [0.36, 0.34], [0.22, 0.21], [0.04, 0.04]].map(r => [r[0] + sin(t * 1.5) * 0.004, r[1]]);
    M.tube(cpts, rim, 12, K.cap, { side: [1, 0, 0] });
    M.tube([cpts[0], add(capT, mul(cu, 0.035))], [[0.36, 0.34], [0.1, 0.1]], 12, K.gill, { side: [1, 0, 0], f: DS });
    // root arms ending in three tendril fingers
    const sw = sin(ph) * 0.06 * mv;
    for (const s of [-1, 1]) {
      const sh = U([s * 0.1, 0.03, 0.62]), hand = s > 0
        ? U(lerp(lerp([0.22, 0.1 + sw, 0.32], [0.24, -0.15, 0.7], wind), [0.08, 0.42, 0.42], hit))
        : U(lerp(lerp([-0.22, 0.08 - sw, 0.32], [-0.26, -0.1, 0.62], wind), [-0.1, 0.38, 0.45], hit));
      const el = ik(sh, hand, 0.18, 0.18, [s, -0.5, -0.5]);
      M.limb([sh, el, hand], [0.04, 0.03, 0.022], K.root, 5);
      const hd = nrm(sub(hand, el));
      for (let f = -1; f <= 1; f++) { const fd = nrm(add(hd, mul(nrm(cross(hd, [0, 0, 1])), f * 0.6))); M.limb([hand, add(hand, mul(fd, 0.06)), add(add(hand, mul(fd, 0.1)), [0, 0, -0.02])], [0.014, 0.01, 0.003], K.root, 3); }
    }
    // spores drifting up from the gills; a burst when it strikes
    const n = 7 + floor(hit * 14);
    for (let i = 0; i < n; i++) {
      const k = (t * 0.25 + hash(i, 7, 3)) % 1, a = hash(i, 9, 4) * PI * 2, r = 0.15 + hash(i, 5, 2) * 0.25 + (i >= 7 ? hit * 0.4 : 0);
      M.gem(add(capT, [cos(a) * r + sin(t + i) * 0.03, sin(a) * r + (i >= 7 ? hit * 0.3 : 0), -0.1 + k * 0.5]), 0.008 + (1 - k) * 0.006, SW.spore);
    }
    return { head: cpts[3], hr: 0.18, fr: 0.32 };
  }

  // ---- Cinder Imp: a gaunt charcoal imp, skin split by glowing cracks, goat legs and ram horns, small ember
  // wings, a whip tail with a flame on the end. A fireball grows in its hand as it winds up.
  function imp(st, M) {
    const K = RC.imp, { t, ph, wind, hit, mv } = st;
    const hop = abs(sin(ph)) * 0.03 * mv, H = [0, 0, 0.42 + hop];
    for (const s of [-1, 1]) {   // goat legs: hip, knee forward, hock back, hoof
      const p = ph + (s > 0 ? PI : 0), hip = add(H, [s * 0.06, 0, 0]);
      const hoof = [s * 0.07, sin(p) * 0.09 * mv + 0.02, 0.01 + max(0, cos(p)) * 0.04 * mv];
      const hock = add(hoof, [0, -0.07, 0.12]), knee = ik(hip, hock, 0.17, 0.17, [0, 1, 0]);
      M.limb([hip, knee, hock, hoof], [0.045, 0.03, 0.02, 0.016], K.skin, 5);
      M.box(add(hoof, [0, 0.012, 0.004]), I3, [0.018, 0.026, 0.014], K.hoof);
    }
    const lean = 0.1 - 0.1 * wind + 0.12 * hit;
    const sp = [add(H, [0, 0, -0.03]), add(H, [0, 0.02, 0.1]), add(H, [0, lean, 0.24]), add(H, [0, lean + 0.02, 0.3])];
    M.tube(sp, [[0.07, 0.06], [0.055, 0.05], [0.095, 0.075], [0.06, 0.05]], 7, K.skin, { side: [1, 0, 0] });
    const N = sp[3];
    // head: pointed chin, grin, slit eyes; ram horns curling back
    const up = nrm([0, 0.2 + 0.25 * hit - 0.15 * wind, 1]), hb = add(N, [0, 0.03, 0.02]);
    const hz = [0, 0.035, 0.08, 0.12, 0.145].map(z => add(hb, mul(up, z)));
    M.tube(hz, [[0.02, 0.03, 0, -0.01], [0.055, 0.06], [0.066, 0.068, 0, 0.005], [0.055, 0.06, 0, 0.01], [0.02, 0.025, 0, 0.01]], 8, K.head, { side: [1, 0, 0] });
    for (const s of [-1, 1]) {
      const hp = []; for (let i = 0; i <= 5; i++) { const a = i / 5 * PI * 1.25; hp.push(add(hz[3], [s * (0.04 + 0.05 * sin(a * 0.8)), -0.02 - 0.07 * sin(a), 0.01 + 0.07 * cos(a) - 0.02 * i / 5])); }
      M.tube(hp, hp.map((_, i) => 0.02 * (1 - i / 6) + 0.003), 5, K.horn, { vrep: 1 });
      const eb = add(hz[2], [s * 0.06, -0.01, 0]), et = add(eb, [s * 0.11, -0.05, 0.05]);
      M.card(add(eb, [0, 0, 0.022]), add(et, [0, 0, 0.006]), add(et, [0, 0, -0.004]), add(eb, [0, 0, -0.02]), K.ear);
    }
    // arms: long, clawed; the left holds the growing fireball, the right rakes
    const sw = sin(ph) * 0.06 * mv;
    const Ls = add(N, [-0.09, -0.01, -0.02]), Rs = add(N, [0.09, -0.01, -0.02]);
    const Lw = add(Ls, lerp(lerp([-0.04, 0.12 - sw, -0.2], [-0.06, 0.12, 0.12], wind), [-0.02, 0.32, -0.02], hit));
    const Rw = add(Rs, lerp(lerp([0.04, 0.1 + sw, -0.22], [0.1, -0.08, 0.1], wind), [0.0, 0.33, -0.08], hit));
    for (const [sh, w, s] of [[Ls, Lw, -1], [Rs, Rw, 1]]) {
      const el = ik(sh, w, 0.14, 0.14, [s * 0.5, -1, -0.3]);
      M.limb([sh, el, w], [0.026, 0.02, 0.016], K.skin, 5);
      const hd = nrm(sub(w, el));
      for (let f = -1; f <= 1; f++) { const fd = nrm(add(hd, mul(nrm(cross(hd, [0, 0, 1])), f * 0.45))); M.cone(w, add(w, mul(fd, 0.06)), 0.009, K.claw, 3); }
    }
    const fire = ease(wind) * (1 - hit);
    if (fire > 0.05) {
      const fc = add(Lw, [0, 0.03, 0.05 + fire * 0.04]), f2 = (0.02 + fire * 0.05) * (1 + sin(t * 20) * 0.1);
      M.tube([add(fc, [0, 0, -f2]), add(fc, [0, 0, -f2 * 0.6]), fc, add(fc, [0, 0, f2 * 0.7]), add(fc, [0, 0, f2 * 1.6])], [0.001, f2 * 0.8, f2, f2 * 0.75, 0.001], 6, K.fire, { side: [1, 0, 0], rot: t * 4 });
    }
    // ember wings and the whip tail
    for (const s of [-1, 1]) wing(M, add(N, [s * 0.05, -0.045, -0.01]), s, sin(t * 6) * 0.2 + 0.35 + wind * 0.3, 0.15, 0.42, K.wing, K.horn, add(H, [s * 0.04, -0.05, 0.1]));
    const tl = []; for (let i = 0; i <= 7; i++) { const k = i / 7; tl.push(add(H, [sin(t * 3 + i * 0.8) * 0.07 * k, -0.04 - k * 0.38, -0.03 - sin(k * PI) * 0.14 + k * k * 0.2])); tl[i][2] = max(0.02, tl[i][2]); }
    M.tube(tl, tl.map((_, i) => 0.02 * (1 - i / 8) + 0.004), 4, K.skin);
    const tip = tl[7], fl = 0.07 + sin(t * 17) * 0.012;
    for (const a of [0, PI / 2]) { const d = [cos(a) * 0.03, sin(a) * 0.03, 0]; M.card(sub(tip, d), add(tip, d), add(add(tip, d), [0, 0, fl]), add(sub(tip, d), [0, 0, fl]), K.flame, DS); }
    return { head: hz[4], hr: 0.06, fr: 0.22 };
  }

  // ---- Frost Wraith: a tall spectre in a frost-stiff burial shroud wrapped in linen bands, tattered into
  // nothing below; a hood with a void inside and two cold eyes, a frozen heart glowing through the cloth,
  // long black arms with icicle claws.
  function wraith(st, M) {
    const K = RC.wraith, { t, wind, hit } = st;
    const lean = -0.12 * wind + 0.3 * hit, U = p => rot(p, [0, 0, 0.5], [1, 0, 0], -lean);
    const zs = [-0.1, 0.1, 0.32, 0.52, 0.68, 0.8], rr = [[0.27, 0.22], [0.23, 0.18], [0.18, 0.14], [0.14, 0.11], [0.15, 0.1], [0.155, 0.1]];
    const rp = zs.map((z, i) => U([sin(t * 1.4 + i * 0.9) * 0.05 * (1 - z), -0.16 * (1 - z) * (1 - z) - sin(t * 1.1 + i) * 0.03 * (1 - z), z]));
    M.tube(rp, rr, 10, K.robe, { side: [1, 0, 0], f: DS | TR });
    M.tube(rp.slice(3, 5), rr.slice(3, 5).map(r => [r[0] * 1.06, r[1] * 1.08]), 10, K.wrap, { side: [1, 0, 0], f: DS });
    M.gem(U([0, 0.03, 0.64]), 0.05 * (1 + sin(t * 3) * 0.08), K.heart);
    const sh = U([0, -0.005, 0.8]);
    M.tube([sh, U([0, -0.005, 0.84])], [[0.15, 0.1], [0.12, 0.09]], 10, K.robe, { side: [1, 0, 0], cap1: K.robe });
    // hood
    const hb = U([0, 0.02, 0.81]), hu = nrm(sub(U([0, 0.05, 1]), hb)), hz = [0, 0.06, 0.13, 0.2, 0.27].map(z => add(hb, mul(hu, z)));
    M.tube(hz, [[0.11, 0.1, 0, 0.01], [0.1, 0.115, 0, 0.025], [0.095, 0.11, 0, 0.03], [0.07, 0.08, 0, 0.012], [0.008, 0.008, 0, -0.05]], 9, K.hood, { side: [1, 0, 0], cap0: SW.dark });
    // ice shards on the shoulders and crown of the hood
    for (const [p, d, l] of [[[-0.13, 0, 0.83], [-0.4, -0.2, 1], 0.12], [[0.13, 0, 0.83], [0.4, -0.2, 1], 0.12], [[-0.09, -0.04, 0.88], [-0.2, -0.5, 1], 0.09], [[0.09, -0.04, 0.88], [0.2, -0.5, 1], 0.09], [[0, -0.07, 1.0], [0, -0.6, 1], 0.1]]) {
      const b = U(p); M.cone(b, add(b, mul(nrm(d), l)), 0.022, K.ice, 4);
    }
    // sleeves and long black arms with icicle claws
    for (const s of [-1, 1]) {
      const S = U([s * 0.15, 0, 0.78]);
      const hand = U(lerp(lerp([s * 0.22, 0.14, 0.42 + sin(t * 1.8 + s) * 0.03], [s * 0.34, 0.02, 0.78], wind), [s * 0.08, 0.48, 0.6], hit));
      const el = ik(S, hand, 0.2, 0.2, [s * 0.6, -0.6, -0.5]);
      const cuff = lerp(S, el, 0.95);
      M.tube([S, lerp(S, el, 0.5), cuff], [0.05, 0.065, 0.085], 7, K.robe, { f: DS | TR });
      M.limb([lerp(S, el, 0.7), el, hand], [0.018, 0.016, 0.012], K.arm, 4);
      const hd = nrm(sub(hand, el)), sd = nrm(cross(hd, [0, 0, 1]));
      for (let f = 0; f < 4; f++) { const fd = nrm(add(hd, mul(sd, (f - 1.5) * 0.35))); M.cone(add(hand, mul(sd, (f - 1.5) * 0.012)), add(hand, mul(fd, 0.11 + (f === 1 || f === 2 ? 0.02 : 0))), 0.008, K.ice, 3); }
    }
    return { head: hz[3], hr: 0.1, fr: 0.2 };
  }

  // ---------------- texture painting, per monster ----------------
  const BONE = [212, 198, 162];
  function boneTone(x, y, w, s) {
    const n = fb(x, y, w, 8, s), streak = fb(x, y * 0.25, w, 4, s + 5);
    let c = scl(mixC(BONE, [150, 130, 96], n * 0.9), 0.84 + streak * 0.3);
    if (abs(fb(x, y * 0.6, w, 7, s + 9) - 0.5) < 0.02) c = scl(c, 0.55);          // hairline cracks
    if (fb(x, y, w, 10, s + 13) > 0.7) c = mixC(c, [74, 90, 44], 0.55);            // moss
    return c;
  }
  const PAINT = {
    skeleton(T, K) {
      paint(T, K.bone, (x, y, w, h) => { const v = y / h, e = min(v, 1 - v); let c = boneTone(x, y, w, 11); if (e < 0.16) c = mixC(c, [92, 74, 50], (0.16 - e) / 0.16 * 0.65); return c; });
      paint(T, K.foot, (x, y, w) => { let c = boneTone(x, y, w, 12); if (x % 5 === 0) c = scl(c, 0.6); return c; });
      paint(T, K.vert, (x, y, w, h) => { const k = (y / h * 8) % 1; const c = boneTone(x, y, w, 13); return k > 0.72 ? scl(c, 0.42) : scl(c, 0.85 + 0.2 * sin(k / 0.72 * PI)); });
      paint(T, K.skull, (x, y, w, h) => {
        const u = x / w, v = y / h, du = wrapU(u - 0.75);
        let c = boneTone(x, y, w, 14);
        c = scl(c, 0.86 + 0.18 * v);
        for (const s of [-1, 1]) {   // eye sockets with a cold pinprick of light
          const ex = (du - s * 0.085) / 0.058, ey = (v - 0.53) / 0.14, d = ex * ex + ey * ey;
          if (d < 1) { if (d < 0.07) return [120, 255, 232, 255, 1]; if (d < 0.2) return [40, 120, 112, 255, 1]; return scl([30, 22, 18], 0.6 + d * 0.4); }
          if (d < 1.6) c = scl(c, 0.62 + (d - 1) * 0.5);
          const cy = (du - s * 0.09) / 0.07, cyv = (v - 0.36) / 0.06; if (cy * cy + cyv * cyv < 1) c = scl(c, 0.8);   // cheekbone shadow
        }
        if (v > 0.26 && v < 0.42 && abs(du) < 0.033 * (0.42 - v) / 0.16 + 0.004) return [36, 26, 20];           // nose cavity
        if (v > 0.07 && v < 0.22 && abs(du) < 0.11) {   // the upper teeth, a few missing
          const tx = floor((du + 0.11) / 0.22 * 9), gap = (x % 3 === 0) || hash(tx, 1, 77) > 0.82;
          if (v < 0.1 || gap) return [40, 30, 24];
          return mixC([226, 210, 168], [150, 128, 84], (v - 0.1) / 0.12 * 0.7 + hash(tx, 2, 5) * 0.2);
        }
        if (v > 0.82 && abs(du + 0.02 * sin(y * 2.3)) < 0.008) c = scl(c, 0.5);   // sutures over the crown
        return c;
      });
      paint(T, K.rib, (x, y, w, h) => {
        const u = x / w, v = y / h, du = wrapU(u - 0.75), f = cos(du * PI * 2);
        if (abs(wrapU(u - 0.25)) < 0.045) return scl(boneTone(x, y, w, 15), (y % 4 === 0) ? 0.5 : 0.8);   // spine at the back
        if (abs(du) < 0.03 && v > 0.32) return scl(boneTone(x, y, w, 16), 0.95);                          // sternum
        if (v < 0.06) return null;
        const r = v * 5.4 + 0.42 * f + 0.2, k = r % 1;
        if (k > 0.42) return null;
        let c = boneTone(x, y, w, 17); c = scl(c, 0.62 + 0.45 * sin(k / 0.42 * PI));
        if (abs(du) < 0.13) c = mixC(c, [200, 184, 120], 0.35);   // cartilage toward the front
        return c;
      });
      paint(T, K.pelvis, (x, y, w, h) => {
        const u = x / w, v = y / h, du = wrapU(u - 0.75);
        for (const s of [-1, 1]) { const a = (du - s * 0.1) / 0.06, b = (v - 0.38) / 0.2; if (a * a + b * b < 1) return null; }
        if (v > 0.72 && abs(du) < 0.14) return null;
        let c = boneTone(x, y, w, 18); if (abs(wrapU(u - 0.25)) < 0.1 && (y % 4 === 1)) c = scl(c, 0.5);
        return scl(c, 0.75 + 0.3 * v);
      });
      paint(T, K.hand, (x, y, w, h) => {
        const u = x / w, v = y / h;
        if (v < 0.38 && abs(u - 0.52) < 0.3 - v * 0.2) return scl(boneTone(x, y, w, 19), 0.9);
        const fl = [0.8, 0.96, 0.9, 0.74];
        for (let i = 0; i < 4; i++) { const cx = 0.25 + i * 0.18; if (abs(u - cx) < 0.06 && v > 0.3 && v < fl[i]) return scl(boneTone(x, y, w, 20), (abs(v - 0.56) < 0.025 || abs(v - 0.75) < 0.025) ? 0.55 : 0.92); }
        const tk = (v - 0.15) / 0.35, tu = 0.18 - tk * 0.15; if (tk > 0 && tk < 1 && abs(u - tu) < 0.06) return scl(boneTone(x, y, w, 21), 0.9);
        return null;
      });
      paint(T, K.blade, (x, y, w, h) => {
        const u = x / w, v = y / h, back = 0.2, edge = 0.5 + 0.42 * min(v, 0.8) / 0.8;
        if (u < back) return null;
        if (v > 0.8 && u > back + (v - 0.8) / 0.2 * (edge - back + 0.05) && u > edge - (v - 0.8) / 0.2 * 1.2) return null;
        if (u > edge) return null;
        if (u > edge - 0.12 && hash(floor(y / 3), 3, 41) > 0.78) return null;   // notches in the edge
        if (v > 0.98) return null;
        if (v < 0.035) return [60, 58, 56];
        const n = fb(x, y, w, 6, 42), r = fb(x, y, w, 5, 43);
        let c = scl([150, 148, 142], 0.75 + n * 0.45);
        if (u > edge - 0.12) c = mixC(c, [212, 214, 208], 0.7);
        if (abs(u - 0.32) < 0.035 && v < 0.75) c = scl(c, 0.6);   // fuller
        if (r > 0.6) c = mixC(c, [118, 60, 28], min(1, (r - 0.6) * 4));
        return c;
      });
      paint(T, K.grip, (x, y) => ((x + y) % 4 < 2) ? [78, 50, 30] : [48, 32, 20]);
      paint(T, K.shroud, (x, y, w, h) => {
        const u = x / w, v = y / h, edge = 0.66 + 0.28 * fb(x, 0, w, 6, 50, 2);
        if (v > edge || fb(x, y, w, 7, 51) > 0.73) return null;
        const n = fb(x, y, w, 8, 52);
        let c = scl([142, 132, 108], 0.72 + n * 0.4 + (((x & 1) ^ (y & 1)) ? 0.05 : 0));
        c = scl(c, 0.82 + 0.18 * sin(u * PI * 7 + n * 2));
        c = mixC(c, [70, 58, 40], clamp((v - 0.35) * 1.2, 0, 0.6) * fb(x, y, w, 6, 53));
        if (fb(x, y, w, 5, 54) > 0.7) c = mixC(c, [60, 72, 40], 0.5);
        return c;
      });
      paint(T, K.chain, (x, y, w) => {
        const k = floor(y / 8), ly = y % 8, cx = w / 2 - 0.5;
        if (k % 2 === 0) { const a = (x - cx) / 3.2, b = (ly - 3.5) / 4.2, d = a * a + b * b; if (d > 1 || d < 0.3) return null; return scl([96, 86, 76], 0.6 + 0.5 * (1 - d) + hash(x, y, 6) * 0.2); }
        if (abs(x - cx) > 0.8) return null; return [70, 60, 50];
      });
    },
    rat(T, K) {
      const fur = (x, y, w, h, u, s) => {
        const belly = (1 - cos((u - 0.25) * PI * 2)) / 2, str = fb(x, y * 0.3, w, 3, s, 2);
        const c = mixC([60, 50, 44], [128, 112, 94], belly);
        return scl(c, 0.72 + str * 0.5 + (hash(x, y, s) > 0.92 ? 0.25 : 0));
      };
      paint(T, K.fur, (x, y, w, h) => {
        const u = x / w, v = y / h; let c = fur(x, y, w, h, u, 61);
        const m = fb(x, y, w, 12, 62);
        if (m > 0.66) { c = mixC([150, 98, 88], [110, 64, 56], hash(x, y, 63)); if (hash(x, y, 64) > 0.86) c = [62, 30, 26]; }   // mange
        if (abs(fb(x, y, w, 10, 65) - 0.5) < 0.012) c = mixC(c, [180, 150, 140], 0.7);   // old scars
        if (abs(wrapU(u - 0.25)) < 0.04 && v > 0.15 && v < 0.92 && (y % 3)) c = scl(c, 0.78);   // the knobbed spine
        return scl(c, 0.75 + 0.25 * min(1, v * 3));
      });
      paint(T, K.head, (x, y, w, h) => {
        const u = x / w, v = y / h; let c = fur(x, y, w, h, u, 66);
        if (v > 0.74) c = mixC(c, [170, 112, 108], clamp((v - 0.74) * 6, 0, 1));
        if (v > 0.92) c = [120, 70, 70];
        for (const eu of [0.075, 0.425]) { const a = (wrapU(u - eu)) / 0.04, b = (v - 0.36) / 0.07, d = a * a + b * b; if (d < 0.35) return [255, 70 + (d < 0.1 ? 120 : 0), 40, 255, 1]; if (d < 1) return [24, 14, 12]; }
        if (abs(wrapU(u - 0.75)) < 0.012 && v > 0.55) c = [40, 24, 22];
        if (v > 0.68 && v < 0.85 && abs(wrapU(u - 0.75)) > 0.06 && abs(wrapU(u - 0.75)) < 0.16 && hash(x, y, 67) > 0.7) c = [50, 34, 30];
        return c;
      });
      paint(T, K.jaw, (x, y, w, h) => { const u = x / w, v = y / h; let c = fur(x, y, w, h, 0.75, 68); if (abs(wrapU(u - 0.25)) < 0.18) c = [110, 50, 50]; if (v > 0.8) c = [160, 104, 100]; return c; });
      paint(T, K.leg, (x, y, w, h) => { const v = y / h; let c = scl(mixC([70, 58, 50], [110, 96, 82], fb(x, y * 0.3, w, 3, 69, 2)), 0.85); if (v > 0.75) c = mixC(c, [168, 116, 110], (v - 0.75) * 4); return c; });
      paint(T, K.ear, (x, y, w, h) => { const u = x / w, v = y / h, a = (u - 0.5) / 0.48, b = (v - 0.45) / 0.55, d = a * a + b * b; if (d > 1) return null; if (u > 0.68 && v > 0.55 && v < 0.72) return null; return d > 0.6 ? [70, 56, 50] : mixC([196, 128, 122], [150, 90, 88], fb(x, y, 0, 4, 70)); });
      paint(T, K.tail, (x, y, w, h) => { const v = y / h; if (v < 0.04) return [64, 52, 46]; let c = scl([156, 124, 114], 0.8 + fb(x, y, w, 4, 71) * 0.35); if (y % 3 === 0) c = scl(c, 0.62); if ((x + (y >> 1)) % 4 === 0) c = scl(c, 0.85); if (fb(x, y, w, 6, 72) > 0.7) c = mixC(c, [80, 60, 50], 0.6); return c; });
      paint(T, K.paw, (x, y, w, h) => { const u = x / w, v = y / h; if (v < 0.5) return abs(u - 0.5) < 0.4 ? [160, 108, 104] : null; for (let i = 0; i < 4; i++) { const cx = 0.17 + i * 0.22; if (abs(u - cx) < 0.08) return v > 0.85 ? [40, 34, 30] : [176, 120, 116]; } return null; });
      paint(T, K.whisk, (x, y, w, h) => { for (let i = 0; i < 4; i++) { const yy = h / 2 + (i - 1.5) * 2.2 * (x / w) * 2; if (abs(y - yy) < 0.5 && hash(x, i, 73) > 0.12) return [190, 180, 168]; } return null; });
      paint(T, K.tooth, () => [224, 186, 86]);
    },
    bat(T, K) {
      paint(T, K.fur, (x, y, w, h) => { const v = y / h, u = x / w; let c = mixC([52, 40, 34], [92, 72, 54], clamp((v - 0.55) * 2.5, 0, 1)); if (abs(wrapU(u - 0.75)) < 0.2) c = mixC(c, [78, 66, 58], 0.4); return scl(c, 0.7 + fb(x, y * 0.35, w, 3, 81, 2) * 0.6); });
      paint(T, K.head, (x, y, w, h) => {
        const u = x / w, v = y / h, du = wrapU(u - 0.75); let c = scl([84, 66, 50], 0.72 + fb(x, y * 0.4, w, 3, 82, 2) * 0.55);
        for (const s of [-1, 1]) { const a = (du - s * 0.075) / 0.035, b = (v - 0.55) / 0.08, d = a * a + b * b; if (d < 0.4) return [255, 196, 60, 255, 1]; if (d < 1.2) return [20, 14, 12]; }
        if (abs(du) < 0.1 && v < 0.42) c = mixC(c, [100, 70, 64], 0.5);
        return c;
      });
      paint(T, K.muz, (x, y, w) => { const n = fb(x, y, w, 3, 83); return scl([110, 74, 68], 0.7 + n * 0.5); });
      paint(T, K.leaf, (x, y, w, h) => { const u = x / w, v = y / h; if (abs(u - 0.5) > 0.45 * (1 - v * 0.9)) return null; return abs(u - 0.5) < 0.06 ? [70, 46, 42] : [118, 80, 74]; });
      paint(T, K.fang, (x, y, w, h) => { const u = x / w, v = y / h; for (const fu of [0.22, 0.78]) if (abs(u - fu) < 0.07 * (1 - v)) return [236, 230, 214]; if (v < 0.25 && (x % 3 === 0)) return [210, 200, 186]; return v < 0.15 ? [130, 60, 60] : [70, 16, 18]; });
      paint(T, K.ear, (x, y, w, h) => { const u = x / w, v = y / h, hw = 0.48 * Math.pow(1 - v, 0.7); if (abs(u - 0.5) > hw) return null; if (abs(u - 0.5) > hw - 0.12) return [56, 40, 36]; return scl(mixC([150, 98, 92], [96, 62, 58], v), (y % 4 === 0) ? 0.7 : 1); });
      paint(T, K.wing, (x, y, w, h) => {
        const u = x / w, v = y / h, n = fb(x, y, 0, 10, 84);
        if (fb(x, y, 0, 6, 85) > 0.77 && u > 0.35) return null;   // tears
        let c = scl([74, 54, 50], 0.7 + n * 0.45);
        const ang = Math.atan2(v - 0.63, u - 0.44), rr = Math.hypot(u - 0.44, v - 0.63);
        if (abs(Math.sin(ang * 5 + n * 2)) < 0.05 && rr > 0.05) c = mixC(c, [120, 88, 80], 0.6);   // veins fanning from the wrist
        if (hash(x, y, 86) > 0.97) c = scl(c, 1.3);
        return c;
      });
      paint(T, K.bone, (x, y, w) => scl([46, 36, 32], 0.8 + fb(x, y, w, 4, 87) * 0.4));
      paint(T, K.leg, (x, y, w) => scl([60, 46, 40], 0.8 + fb(x, y, w, 4, 88) * 0.4));
    },
    slug(T, K) {
      paint(T, K.skin, (x, y, w, h) => {
        const u = x / w, v = y / h, side = (1 - cos((u - 0.25) * PI * 2)) / 2;
        let c = mixC([84, 80, 46], [150, 136, 86], clamp(side * 1.4 - 0.2, 0, 1));
        c = scl(c, 0.8 + fb(x, y, w, 8, 91) * 0.35);
        const [sd1, sd2, sid] = cell(x, y * 1.4, 4.5, 92, w);
        if (sid > 0.45 && sd1 < 0.32 + sid * 0.12 && side < 0.8) c = mixC(c, [34, 28, 18], 0.8);   // leopard spots
        else if (sd2 - sd1 < 0.08) c = scl(c, 0.86);                                              // tubercle grooves
        if (abs(wrapU(u - 0.25)) < 0.025 && v < 0.45) c = mixC(c, [176, 150, 92], 0.5);           // the keel on its tail
        if (hash(x, y, 93) > 0.99) c = [200, 200, 170];                                          // wet glints
        return c;
      });
      paint(T, K.lip, (x, y, w, h) => { const a = x / w - 0.5, b = y / h - 0.5, r = Math.hypot(a, b) * 2; if (r > 1) return null; if (abs(b) < 0.03 && abs(a) < 0.3) return [40, 26, 18]; return scl([120, 108, 64], 0.8 + fb(x, y, 0, 4, 94) * 0.3); });
      paint(T, K.mouth, (x, y, w, h) => {
        const a = x / w - 0.5, b = y / h - 0.5, r = Math.hypot(a, b) * 2, an = Math.atan2(b, a);
        if (r > 1) return null;
        if (r < 0.18) return [120, 30, 24, 255, 1];
        if (r > 0.88) return scl([120, 108, 64], 0.9);
        const ring = (r * 6) % 1, tooth = ((an / (PI * 2) * 22 + r * 3) % 1 + 1) % 1;
        if (ring < 0.4 && tooth < 0.4) return mixC([236, 222, 180], [170, 150, 110], ring / 0.4);
        return scl([140, 46, 44], 0.55 + r * 0.5);
      });
      paint(T, K.foot, (x, y, w) => { let c = scl([176, 164, 120], 0.8 + fb(x, y, w, 4, 95) * 0.3); if ((y % 4) === 0) c = scl(c, 0.7); return c; });
      paint(T, K.mantle, (x, y, w, h) => {
        const u = x / w, v = y / h, d = Math.hypot((wrapU(u - 0.25)) * 3, v - 0.5);
        let c = scl([120, 110, 66], 0.82 + fb(x, y, w, 6, 96) * 0.3);
        if (sin(d * 46 + fb(x, y, w, 6, 97) * 3) > 0.7) c = scl(c, 0.8);                           // fine fingerprint ridges
        const [md1, , mid] = cell(x, y, 5, 98, w); if (mid > 0.55 && md1 < 0.3) c = mixC(c, [34, 28, 18], 0.75);   // spots
        const pa = wrapU(u - 0.02) / 0.06, pb = (v - 0.55) / 0.12, pd = pa * pa + pb * pb; if (pd < 1) return pd < 0.45 ? [20, 12, 10] : [190, 170, 120];   // breathing hole
        if (hash(x, y, 99) > 0.99) c = [200, 200, 170];
        return c;
      });
      paint(T, K.stalk, (x, y, w, h) => { const v = y / h; if (v > 0.8) return [34, 30, 26]; let c = scl([96, 98, 86], 0.75 + fb(x, y, w, 4, 100) * 0.4); if (y % 4 === 0) c = scl(c, 0.8); return c; });
      paint(T, K.drip, (x, y, w, h) => { const u = x / w, v = y / h, hw = 0.45 * (1 - v * 0.6) + (v > 0.82 ? 0.15 : 0); if (abs(u - 0.5) > hw) return null; return [176, 186, 110, 150]; });
      paint(T, K.puddle, (x, y, w, h) => { const a = (x / w - 0.5) * 2, b = (y / h - 0.5) * 2, r = a * a + b * b + (fb(x, y, 0, 6, 101) - 0.5) * 0.5; if (r > 1) return null; return [120, 130, 70, r > 0.75 ? 120 : 70]; });
    },
    husk(T, K) {
      const skin = (x, y, w, s) => {
        let c = mixC([118, 132, 128], [94, 82, 104], fb(x, y, w, 10, s)); c = scl(c, 0.8 + fb(x, y, w, 4, s + 1) * 0.3);
        if (abs(fb(x, y, w, 8, s + 2) - 0.5) < 0.018) c = mixC(c, [56, 66, 96], 0.7);   // dark veins
        const [d1, , id] = cell(x, y, 5, s + 3, w); if (id > 0.85 && d1 < 0.45) return d1 < 0.18 ? [70, 66, 58] : [186, 182, 164];   // barnacles
        return c;
      };
      paint(T, K.skin, (x, y, w) => skin(x, y, w, 111));
      paint(T, K.torso, (x, y, w, h) => {
        const v = y / h;
        if (v < 0.13) { const k = (x + y * 2) % 6; return scl([128, 106, 66], k < 3 ? 0.95 : 0.65); }   // rope belt
        if (fb(x, y, w, 10, 112) > 0.62) return skin(x, y, w, 113);                                     // the jersey has rotted through
        let c = (floor(y / 3) % 2) ? [70, 76, 88] : [128, 124, 110];
        c = scl(c, 0.68 + fb(x, y, w, 6, 114) * 0.4 - (1 - v) * 0.12);
        if (fb(x, y, w, 8, 115) > 0.64) c = mixC(c, [60, 84, 44], 0.45);                               // weed stains
        return c;
      });
      paint(T, K.legs, (x, y, w, h) => { const v = y / h, edge = 0.62 + fb(x, 0, w, 5, 116, 2) * 0.25; if (v > edge) return skin(x, y, w, 117); let c = scl([62, 58, 50], 0.75 + fb(x, y, w, 6, 118) * 0.4); if (fb(x, y, w, 5, 119) > 0.7) c = scl(c, 0.6); return c; });
      paint(T, K.head, (x, y, w, h) => {
        const u = x / w, v = y / h, du = wrapU(u - 0.75); let c = skin(x, y, w, 120);
        if (v > 0.82 && hash(x, 0, 121) > 0.45) return scl([46, 62, 38], 0.7 + hash(x, y, 122) * 0.4);   // lank weedy hair
        for (const s of [-1, 1]) { const a = (du - s * 0.08) / 0.055, b = (v - 0.55) / 0.1, d = a * a + b * b; if (d < 0.18) return [190, 245, 240, 255, 1]; if (d < 1) return [28, 30, 36]; if (d < 1.8) c = scl(c, 0.7); }
        if (v > 0.38 && v < 0.46 && abs(du) < 0.03) return [40, 36, 40];
        if (v > 0.1 && v < 0.3 && abs(du) < 0.11 - (0.3 - v) * 0.2) return (v > 0.25 && x % 3) ? [150, 140, 100] : [26, 18, 20];
        return c;
      });
      paint(T, K.kelp, (x, y, w, h) => { const u = x / w, v = y / h, hw = 0.32 + 0.14 * sin(v * 18); if (abs(u - 0.5 - 0.1 * sin(v * 9)) > hw) return null; let c = scl([62, 92, 44], 0.75 + fb(x, y, 0, 4, 123) * 0.4); if (abs(u - 0.5 - 0.1 * sin(v * 9)) < 0.05) c = scl(c, 0.7); return c; });
      paint(T, K.fluke, (x, y, w, h) => { const u = x / w, v = y / h; if (abs(u - 0.5) > 0.5 * (1 - v) + 0.02) return null; return mixC([120, 62, 30], [70, 44, 30], fb(x, y, 0, 4, 124)); });
      paint(T, K.shell, (x, y) => scl([196, 190, 170], 0.7 + hash(x, y, 125) * 0.3));
    },
    shambler(T, K) {
      paint(T, K.stalk, (x, y, w, h) => {
        const u = x / w, v = y / h, du = wrapU(u - 0.75);
        let c = scl([198, 182, 150], 0.72 + fb(x, y * 0.15, w, 3, 131, 2) * 0.45);
        if (v < 0.58 && sin((u * 14 + v * 22) + fb(x, y, w, 6, 132) * 5) > 0.75) c = mixC(c, [130, 100, 72], 0.6);   // snakeskin bands
        if (v < 0.22) c = mixC(c, [80, 62, 44], (0.22 - v) * 3.5);
        for (const s of [-1, 1]) { const a = (du - s * 0.07) / 0.045, b = (v - 0.8) / 0.07, d = a * a + b * b; if (d < 1) return d < 0.25 ? [80, 255, 200, 255, 1] : scl([24, 18, 14], 0.6 + d * 0.5); if (d < 1.7) c = scl(c, 0.7); }
        const mz = 0.665 + 0.02 * sin(du * 70) * (1 - abs(du) / 0.09), mh = 0.03 * (1 - abs(du) / 0.09);
        if (abs(du) < 0.09 && abs(v - mz) < mh) return abs(v - mz) < mh * 0.3 ? [50, 150, 110, 255, 1] : [22, 16, 12];
        return c;
      });
      paint(T, K.cap, (x, y, w, h) => {
        const v = y / h;
        let c = mixC([72, 22, 20], [140, 48, 34], clamp(v * 1.3, 0, 1)); c = scl(c, 0.75 + fb(x, y, w, 8, 133) * 0.45);
        const [d1, d2, id] = cell(x, y * 0.55, 4, 134, w);
        if (v > 0.18 && d1 < 0.3 + id * 0.12 && id > 0.4) { if (id > 0.95) return [110, 255, 205, 255, 1]; return scl([206, 184, 150], 0.6 + (1 - d1) * 0.45); }   // warts, some glowing
        if (d2 - d1 < 0.06 && v > 0.2) c = scl(c, 0.7);
        if (v < 0.1) c = scl(c, 0.65);
        return c;
      });
      paint(T, K.gill, (x, y, w, h) => { const v = y / h; let c = (x % 2) ? [176, 146, 124] : [86, 62, 58]; c = scl(c, 0.6 + v * 0.3 + fb(x, y, w, 4, 135) * 0.3); if (hash(x, y, 136) > 0.985) return [110, 255, 205, 255, 1]; return c; });
      paint(T, K.ring, (x, y, w, h) => { const v = y / h, edge = 0.7 + fb(x, 0, w, 4, 137, 2) * 0.3; if (v > edge) return null; return scl([204, 194, 170], 0.7 + fb(x, y, w, 4, 138) * 0.35 - v * 0.15); });
      paint(T, K.root, (x, y, w) => { let c = scl([102, 78, 56], 0.7 + fb(x, y * 0.2, w, 3, 139, 2) * 0.5); if (abs(fb(x, y, w, 6, 140) - 0.5) < 0.03) c = [216, 210, 196]; return c; });
      paint(T, K.volva, (x, y, w, h) => { const v = y / h, edge = 0.72 + fb(x, 0, w, 4, 141, 2) * 0.28; if (v > edge) return null; return scl(mixC([120, 100, 76], [170, 156, 128], v), 0.55 + fb(x, y, w, 5, 142) * 0.4); });
    },
    imp(T, K) {
      const skin = (x, y, w, s) => {
        const [d1, d2] = cell(x, y, 14, s, w), e = d2 - d1, big = fb(x, y, w, 16, s + 4) > 0.45;
        if (big && e < 0.045) return e < 0.018 ? [255, 210, 90, 255, 1] : [240, 96, 24, 255, 1];   // the cracks glow
        let c = scl([44, 36, 34], 0.7 + fb(x, y, w, 6, s + 1) * 0.6);
        if (e < 0.12) c = mixC(c, big ? [110, 44, 24] : [22, 18, 16], (0.12 - e) * 6);
        if (fb(x, y, w, 5, s + 2) > 0.68) c = mixC(c, [96, 88, 84], 0.5);   // ash
        return c;
      };
      paint(T, K.skin, (x, y, w) => skin(x, y, w, 151));
      paint(T, K.head, (x, y, w, h) => {
        const u = x / w, v = y / h, du = wrapU(u - 0.75);
        for (const s of [-1, 1]) { const a = (du - s * 0.075) / 0.05, b = (v - 0.56 - (du * s) * 0.4) / 0.035; const d = a * a + b * b; if (d < 1) return d < 0.5 ? [255, 236, 100, 255, 1] : [255, 150, 40, 255, 1]; if (d < 2.2) return [22, 16, 14]; }
        const g = 0.3 + du * du * 5;
        if (abs(du) < 0.15 && abs(v - g) < 0.06) { const tooth = abs(v - g) > 0.02 && (floor((du + 0.15) * 60) % 2 === 0); return tooth ? [240, 220, 170] : [255, 120, 30, 255, 1]; }
        return skin(x, y, w, 152);
      });
      paint(T, K.horn, (x, y, w, h) => { const v = y / h; let c = mixC([52, 42, 36], [150, 132, 110], v * 0.8); if (y % 3 === 0) c = scl(c, 0.6); return scl(c, 0.8 + fb(x, y, w, 4, 153) * 0.3); });
      paint(T, K.ear, (x, y, w, h) => { const u = x / w, v = y / h; if (v > 0.5 + 0.48 * (1 - u) || v < 0.5 - 0.42 * (1 - u)) return null; return abs(v - 0.5) > 0.4 * (1 - u) - 0.08 ? [255, 120, 40, 255, 1] : skin(x, y, w, 154); });
      paint(T, K.wing, (x, y) => { if (fb(x, y, 0, 6, 155) > 0.8) return null; const n = fb(x, y, 0, 10, 156); if (abs(n - 0.5) < 0.008) return [230, 90, 30, 255, 1]; return scl([60, 28, 24], 0.65 + n * 0.5); });
      paint(T, K.flame, (x, y, w, h) => { const u = x / w, v = y / h, hw = 0.46 * Math.pow(1 - v, 0.6) * (0.8 + 0.4 * fb(x, y, 0, 4, 157)); const d = abs(u - 0.5) / hw; if (d > 1) return null; return d < 0.4 && v < 0.6 ? [255, 240, 150, 255, 1] : d < 0.75 ? [255, 160, 40, 255, 1] : [230, 70, 20, 255, 1]; });
      paint(T, K.fire, (x, y, w) => { const n = fb(x, y, w, 5, 158); return n > 0.55 ? [255, 236, 130, 255, 1] : [255, 120 + n * 100, 30, 255, 1]; });
      paint(T, K.claw, (x, y, w) => scl([40, 30, 26], 0.8 + fb(x, y, w, 4, 159) * 0.4));
      paint(T, K.hoof, (x, y, w) => scl([26, 22, 20], 0.8 + fb(x, y, w, 4, 160) * 0.4));
    },
    wraith(T, K) {
      const frost = (x, y, w, s) => { let c = scl([172, 190, 212], 0.72 + fb(x, y, w, 8, s) * 0.35); if (hash(x, y, s + 1) > 0.965) c = [236, 248, 255]; return c; };
      paint(T, K.robe, (x, y, w, h) => {
        const u = x / w, v = y / h, edge = 0.1 + 0.22 * fb(x, 0, w, 6, 171, 2);
        if (v < edge || fb(x, y, w, 6, 172) > 0.76) return null;
        let c = frost(x, y, w, 173); c = scl(c, 0.78 + 0.22 * sin(u * PI * 2 * 7 + fb(x, y, w, 6, 174) * 3));
        if (v < 0.4) c = mixC(c, [120, 160, 210], (0.4 - v) * 1.5);
        return [...c, v < 0.5 ? 170 : 215];
      });
      paint(T, K.wrap, (x, y, w) => { const k = (y % 10); if (k > 3 || fb(x, y, w, 5, 175) > 0.7) return null; return scl(mixC([196, 190, 170], [130, 126, 116], fb(x, y, w, 4, 176)), k < 0.6 ? 0.7 : 1); });
      paint(T, K.hood, (x, y, w, h) => {
        const u = x / w, v = y / h, du = wrapU(u - 0.75);
        const open = abs(du) < 0.1 * sqrt(max(0, 1 - Math.pow((v - 0.4) / 0.36, 2))) && v > 0.06;
        if (open) { for (const s of [-1, 1]) { const a = (du - s * 0.05) / 0.028, b = (v - 0.5) / 0.04, d = a * a + b * b; if (d < 1) return d < 0.35 ? [230, 250, 255, 255, 1] : [110, 200, 255, 255, 1]; } return [6, 8, 14]; }
        let c = frost(x, y, w, 177); if (abs(du) < 0.2) c = scl(c, 0.62); return scl(c, 0.85 + 0.15 * sin(u * PI * 2 * 5));
      });
      paint(T, K.arm, (x, y, w) => { let c = scl([34, 40, 56], 0.75 + fb(x, y, w, 4, 178) * 0.5); if (y % 8 < 1) c = scl(c, 1.6); return c; });
      paint(T, K.ice, (x, y, w) => { const n = fb(x, y, w, 4, 179); return [170 + n * 60, 220 + n * 30, 255, 235]; });
      paint(T, K.heart, (x, y, w) => { const n = fb(x, y, w, 4, 180); return [120 + n * 120, 220 + n * 30, 255, 255, 1]; });
    },
  };

  // ---------------- dungeon props ----------------
  // Static furniture built the same way as the monsters (and cached once built): barrels, crates, coffins, urns,
  // bones, candles, rubble, braziers, glowing mushrooms, ember heaps, cages, ice crystals, kelp and cobwebs.
  // They share one painted atlas. Props are in world units (s = 1); the floor tile is 1 across.
  RC.prop = { stave: [0, 0, 32, 32], board: [32, 0, 32, 32], lid: [64, 0, 16, 16], wax: [64, 16, 8, 16], flame: [72, 16, 8, 16], clay: [80, 0, 32, 32], bone: [112, 0, 16, 16], puff: [112, 16, 16, 16],
    stone: [0, 32, 32, 32], carved: [32, 32, 32, 32], side: [64, 32, 32, 16], crystal: [96, 32, 32, 32], mgill: [64, 48, 16, 16], kelp: [80, 48, 16, 32],
    mcap: [0, 64, 32, 32], mstem: [32, 64, 16, 32], fire: [48, 64, 16, 32], cloth: [64, 64, 16, 32], ember: [0, 96, 32, 32], web: [32, 96, 32, 32], skull: [80, 88, 48, 40],
    // room furniture (below the swatch strip)
    plank: [0, 144, 32, 32], books: [32, 144, 32, 32], page: [64, 144, 16, 16], straw: [80, 144, 16, 16], wool: [96, 144, 32, 16],
    leather: [64, 160, 16, 16], linen: [80, 160, 16, 16], banner: [96, 160, 32, 48], darkwood: [0, 176, 32, 32], tome: [32, 176, 32, 32], glass: [64, 176, 16, 16], hay: [80, 176, 16, 32], masonry: [0, 208, 32, 32], steel: [32, 208, 32, 32], plate: [64, 208, 32, 32] };
  const rnd = st => { const s = (st.seed * 1e6) | 0; return k => hash(s, k, 41); };
  const hoop = (M, c, r, rc) => { const p = []; for (let i = 0; i <= 8; i++) { const a = i / 8 * PI * 2; p.push(add(c, [cos(a) * r, sin(a) * r, 0])); } M.tube(p, p.map(() => [0.007, 0.012]), 4, rc); };
  const rotZ = a => [[cos(a), sin(a), 0], [-sin(a), cos(a), 0], [0, 0, 1]];
  // a rough faceted lump of rock sitting on the floor
  function chunk(M, c, r, h, rc, tw) { M.tube([c, add(c, [r * 0.15, r * 0.1, h * 0.55]), add(c, [r * 0.25, -r * 0.1, h])], [[r, r * 0.8], [r * 0.85, r * 0.7], [r * 0.35, r * 0.3]], 5, rc, { side: [cos(tw), sin(tw), 0], cap1: true }); }
  function skullAt(M, c, a, s) {
    const K = RC.prop, f = [cos(a), sin(a), 0], up = [0, 0, 1];
    const sk = [0, 0.03, 0.065, 0.1, 0.122].map((z, i) => add(c, add(mul(up, z * s), mul(f, [-0.004, 0.004, 0.012, 0.018, 0.02][i] * s))));
    M.tube(sk, [[0.044, 0.048], [0.064, 0.072], [0.07, 0.079], [0.06, 0.07], [0.03, 0.035]].map(r => [r[0] * s, r[1] * s]), 8, K.skull, { side: [sin(a), -cos(a), 0], cap0: K.bone, cap1: K.bone });
  }
  function boneHeap(M, R, n, rad, k0, z) {
    const K = RC.prop;
    for (let i = 0; i < n; i++) {
      const a = R(k0 + i * 3) * PI * 2, d = sqrt(R(k0 + i * 3 + 1)) * rad, b = R(k0 + i * 3 + 2) * PI * 2, L = 0.08 + R(k0 + i * 5 + 9) * 0.11;
      const c = [cos(a) * d, sin(a) * d, (z || 0) + 0.012 + (i % 3) * 0.008], e = [cos(b) * L / 2, sin(b) * L / 2, (R(k0 + i) - 0.5) * 0.02];
      M.bone(sub(c, e), add(c, e), 0.0105, K.bone, 4);
    }
  }
  function barrel(st, M) {
    const K = RC.prop, R = rnd(st), loot = st.open != null, o = loot ? st.open : 0, open = loot ? o > 0 : R(1) < 0.25;
    M.tube([0, 0.07, 0.19, 0.31, 0.38].map(z => [0, 0, z]), [0.125, 0.148, 0.162, 0.148, 0.125], 8, K.stave, { rep: 2, cap0: K.lid, cap1: open ? false : K.lid, rot: R(2) });
    if (open) M.tube([[0, 0, 0.33], [0, 0, 0.332]], [0.12, 0.12], 8, SW.dark, { cap1: true });
    if (loot && o > 0) {   // the lid pops up, flips and drops beside the barrel
      const k = ease(o), up = sin(PI * min(1, o * 1.4)) * 0.16, tilt = k * 1.45, c = [k * 0.2, 0, 0.385 * (1 - k) + 0.13 * k + up], n = [sin(tilt), 0, cos(tilt)];
      M.tube([sub(c, mul(n, 0.012)), add(c, mul(n, 0.012))], [0.122, 0.122], 8, K.stave, { cap0: K.lid, cap1: K.lid });
    }
    hoop(M, [0, 0, 0.065], 0.152, SW.iron); hoop(M, [0, 0, 0.315], 0.153, SW.iron); hoop(M, [0, 0, 0.19], 0.166, SW.rust);
    return { head: [0, 0, 0.38], hr: 0.1, fr: 0.18, top: 0.38, rad: 0.128, belly: 0.166 };
  }
  function crate(st, M) {
    const K = RC.prop, R = rnd(st), s = 0.13 + R(1) * 0.04;
    if (st.open != null) {   // a lid that is pried up, slides off one side and lands leaning on it
      const o = st.open, k = ease(o), t = s * 1.84;
      M.box([0, 0, t / 2], I3, [s, s, t / 2], K.board);
      if (o > 0) M.box([0, 0, t + 0.002], I3, [s * 0.9, s * 0.9, 0.002], SW.dark);
      const a = k * 1.35, lift = sin(PI * min(1, o * 1.3)) * 0.07, c = [k * (s + 0.05), 0, (t + 0.014) * (1 - k) + s * 0.95 * k + lift];
      M.box(c, [[cos(a), 0, -sin(a)], [0, 1, 0], [sin(a), 0, cos(a)]], [s * 1.02, s * 1.02, 0.014], K.board);
      return { head: [0, 0, 0.3], hr: 0.1, fr: s * 1.4, top: t, box: [s, s] };
    }
    M.box([0, 0, s], rotZ((R(2) - 0.5) * 0.3), [s, s, s], K.board);
    if (R(3) < 0.4) { const s2 = s * 0.72; M.box([(R(4) - 0.5) * 0.05, (R(5) - 0.5) * 0.05, 2 * s + s2], rotZ(R(6) * 1.2 - 0.6), [s2, s2, s2], K.board); }
    return { head: [0, 0, 0.3], hr: 0.1, fr: s * 1.4 };
  }
  function sack(st, M) {
    const K = RC.prop, R = rnd(st);
    if (st.open != null) {   // the tie comes off, the mouth falls open and the sack slumps
      const k = ease(st.open), j = i => (R(10 + i) - 0.5) * 0.03, zs = [0, 0.05, 0.13, 0.21, 0.255, 0.28].map(z => z * (1 - k * 0.22));
      M.tube(zs.map((z, i) => [j(i), j(i + 3), z]), [[0.1, 0.09], [0.135 + k * 0.01, 0.125 + k * 0.01], [0.14 + k * 0.02, 0.13 + k * 0.02], [0.11 + k * 0.02, 0.1 + k * 0.02], [0.045 + k * 0.05, 0.04 + k * 0.05], [0.03 + k * 0.075, 0.03 + k * 0.07]], 6, K.cloth, { cap0: true, rot: R(4) });
      if (k > 0) M.tube([[j(5), j(8), zs[4] + 0.005], [j(5), j(8), zs[4] + 0.007]], [0.04 + k * 0.04, 0.04 + k * 0.04], 6, SW.dark, { cap1: true });
      if (k < 1) M.cone([0, 0, zs[5] - 0.01], [j(7), j(8), zs[5] + 0.06 * (1 - k)], 0.035, K.cloth, 5);
      return { head: [0, 0, 0.3], hr: 0.1, fr: 0.16, top: 0.2, rad: 0.12, belly: 0.145 };
    }
    for (let n = 0; n < (R(1) < 0.4 ? 2 : 1); n++) {
      const o = n ? [0.1 + R(2) * 0.08, -0.08, 0] : [0, 0, 0], s = n ? 0.8 : 1, j = k => (R(10 + k + n * 9) - 0.5) * 0.03;
      M.tube([0, 0.05, 0.13, 0.21, 0.255, 0.28].map((z, i) => add(o, [j(i), j(i + 3), z * s])), [[0.1, 0.09], [0.135, 0.125], [0.14, 0.13], [0.11, 0.1], [0.045, 0.04], [0.03, 0.03]].map(r => [r[0] * s, r[1] * s]), 6, K.cloth, { cap0: true, rot: R(4) });
      M.cone(add(o, [0, 0, 0.27 * s]), add(o, [j(7), j(8), 0.34 * s]), 0.035 * s, K.cloth, 5);
    }
    return { head: [0, 0, 0.3], hr: 0.1, fr: 0.16 };
  }
  function urn(st, M) {
    const K = RC.prop, R = rnd(st);
    const loot = st.open != null;
    if (loot) {   // a stoppered urn: the stopper is twisted out and set down on the floor
      const k = ease(st.open), s = 1.05, top = 0.275 * s, c = [k * 0.17, k * 0.04, top * (1 - k) + 0.02 * k + sin(PI * k) * 0.1];
      M.tube([c, add(c, [0, 0, 0.035])], [0.05, 0.035], 6, K.clay, { cap0: true, cap1: K.clay, rot: k * 3 });
    }
    for (let n = 0; n < (!loot && R(1) < 0.35 ? 2 : 1); n++) {
      const o = n ? [0.13, 0.05 - R(2) * 0.1, 0] : [0, 0, 0], s = n ? 0.7 : loot ? 1.05 : 0.9 + R(3) * 0.25;
      M.tube([0, 0.02, 0.08, 0.16, 0.22, 0.25, 0.275].map(z => add(o, [0, 0, z * s])), [0.06, 0.082, 0.112, 0.1, 0.058, 0.05, 0.068].map(r => r * s), 8, K.clay, { cap0: true, rot: R(4 + n) });
      M.tube([add(o, [0, 0, 0.255 * s]), add(o, [0, 0, 0.256 * s])], [0.052 * s, 0.052 * s], 8, SW.dark, { cap1: true });
    }
    return { head: [0, 0, 0.3], hr: 0.08, fr: 0.13, top: 0.15, rad: 0.11 };
  }
  function sarcophagus(st, M) {
    const K = RC.prop, R = rnd(st), slid = st.open == null && R(1) < 0.3;
    M.box([0, 0, 0.02], I3, [0.2, 0.41, 0.02], K.stone);
    M.box([0, 0, 0.14], I3, [0.17, 0.38, 0.1], K.side);
    if (st.open != null) {   // the heavy lid grinds aside
      const k = ease(st.open);
      if (k > 0) { M.box([0, 0, 0.236], I3, [0.15, 0.36, 0.004], SW.dark); skullAt(M, [0, 0.22, 0.2], PI / 2, 0.9); }
      M.box([k * 0.15, k * 0.1, 0.27 - k * 0.02], rotZ(k * 0.3), [0.19, 0.4, 0.03], K.carved);
      return { head: [0, 0, 0.3], hr: 0.1, fr: 0.3, top: 0.24, box: [0.17, 0.38] };
    }
    else if (slid) { M.box([0, 0, 0.236], I3, [0.15, 0.36, 0.004], SW.dark); M.box([0.07, 0.06, 0.27], rotZ(0.18), [0.19, 0.4, 0.03], K.carved); }
    else M.box([0, 0, 0.27], I3, [0.19, 0.4, 0.03], K.carved);
    return { head: [0, 0, 0.3], hr: 0.1, fr: 0.3 };
  }
  function bones(st, M) {
    const R = rnd(st);
    boneHeap(M, R, 3 + (R(1) * 5 | 0), 0.2, 20);
    if (R(2) < 0.65) skullAt(M, [(R(3) - 0.5) * 0.2, (R(4) - 0.5) * 0.2, -0.008], R(5) * PI * 2, 0.95);
    return { head: [0, 0, 0.1], hr: 0.05, fr: 0 };
  }
  function candles(st, M) {
    const K = RC.prop, R = rnd(st), n = 3 + (R(1) * 4 | 0);
    for (let i = 0; i < n; i++) {
      const a = R(10 + i) * PI * 2, d = i ? 0.04 + R(20 + i) * 0.08 : 0, h = 0.04 + R(30 + i) * 0.1 * (i ? 0.8 : 1.2), r = 0.011 + R(40 + i) * 0.007, c = [cos(a) * d, sin(a) * d, 0];
      M.tube([c, add(c, [0, 0, h])], [r * 1.15, r], 5, K.wax, { cap1: K.wax });
      M.gem(add(c, [0, 0, h + 0.017]), 0.0085, K.flame);
    }
    return { head: [0, 0, 0.15], hr: 0.05, fr: 0 };
  }
  function rubble(st, M) {
    const K = RC.prop, R = rnd(st), n = 3 + (R(1) * 4 | 0);
    for (let i = 0; i < n; i++) { const a = R(10 + i) * PI * 2, d = sqrt(R(20 + i)) * 0.2, r = 0.03 + R(30 + i) * (i ? 0.05 : 0.08); chunk(M, [cos(a) * d, sin(a) * d, 0], r, r * (0.8 + R(40 + i)), K.stone, R(50 + i) * 6); }
    return { head: [0, 0, 0.1], hr: 0.05, fr: 0 };
  }
  function brazier(st, M) {
    const K = RC.prop, t = st.t + st.seed * 9;
    for (let i = 0; i < 3; i++) { const a = i / 3 * PI * 2; M.tube([[cos(a) * 0.14, sin(a) * 0.14, 0], [cos(a) * 0.1, sin(a) * 0.1, 0.16], [cos(a) * 0.08, sin(a) * 0.08, 0.3]], [0.014, 0.011, 0.012], 4, SW.iron); }
    M.tube([[0, 0, 0.27], [0, 0, 0.33], [0, 0, 0.38]], [0.05, 0.13, 0.165], 8, SW.iron, { cap0: true });
    hoop(M, [0, 0, 0.38], 0.165, SW.rust);
    M.tube([[0, 0, 0.36], [0, 0, 0.362]], [0.15, 0.15], 8, SW.dark, { cap1: true });
    for (let i = 0; i < 5; i++) { const a = i * 2.4; M.gem([cos(a) * 0.07, sin(a) * 0.07, 0.375], 0.035, SW.ember); }
    for (let i = 0; i < 3; i++) {
      const a = i / 3 * PI + sin(t * 1.3) * 0.2, w = 0.12, hh = 0.2 + sin(t * 9 + i * 2) * 0.04 + sin(t * 23 + i) * 0.02, sw = sin(t * 7 + i * 1.7) * 0.03;
      const dx = cos(a) * w, dy = sin(a) * w;
      M.card([-dx, -dy, 0.36], [dx, dy, 0.36], [dx * 0.4 + sw, dy * 0.4, 0.36 + hh], [-dx * 0.4 + sw, -dy * 0.4, 0.36 + hh], K.fire);
    }
    return { head: [0, 0, 0.5], hr: 0.1, fr: 0.18, live: 1 };
  }
  function mushrooms(st, M) {
    const K = RC.prop, R = rnd(st), n = 2 + (R(1) * 4 | 0), big = st.big ? 1.5 : 1;
    for (let i = 0; i < n; i++) {
      const a = R(10 + i) * PI * 2, d = i ? 0.06 + R(20 + i) * 0.14 : 0, h = (i ? 0.07 + R(30 + i) * 0.15 : 0.2 + R(31) * 0.14) * big, b = [cos(a) * d, sin(a) * d, 0];
      const lean = [(R(40 + i) - 0.5) * h * 0.4, (R(50 + i) - 0.5) * h * 0.4, 0], top = add(add(b, lean), [0, 0, h]);
      M.tube([b, add(add(b, mul(lean, 0.4)), [0, 0, h * 0.5]), top], [0.02 + h * 0.09, 0.016 + h * 0.06, 0.014 + h * 0.05], 6, K.mstem, {});
      const cr = 0.045 + h * 0.42;
      M.tube([add(top, [0, 0, -0.012]), add(top, [0, 0, cr * 0.22]), add(top, [0, 0, cr * 0.42]), add(top, [0, 0, cr * 0.5])], [cr, cr * 0.86, cr * 0.5, cr * 0.06], 7, K.mcap, { cap0: K.mgill, rot: R(60 + i) });
    }
    for (let i = 0; i < (R(2) * 3 | 0); i++) { const a = R(70 + i) * PI * 2, d = 0.12 + R(80 + i) * 0.1, r = 0.03 + R(90 + i) * 0.03, c = [cos(a) * d, sin(a) * d, 0]; M.tube([c, add(c, [0, 0, r * 0.8]), add(c, [0, 0, r * 1.6])], [r * 0.6, r, r * 0.2], 6, K.puff, { cap0: true }); }
    return { head: [0, 0, 0.3], hr: 0.1, fr: 0.16 };
  }
  function embers(st, M) {
    const K = RC.prop, R = rnd(st), n = 3 + (R(1) * 4 | 0);
    for (let i = 0; i < n; i++) { const a = R(10 + i) * PI * 2, d = sqrt(R(20 + i)) * 0.17, r = 0.04 + R(30 + i) * (i ? 0.06 : 0.09); chunk(M, [cos(a) * d, sin(a) * d, 0], r, r * (0.8 + R(40 + i) * 0.8), K.ember, R(50 + i) * 6); }
    for (let i = 0; i < 4; i++) { const a = R(60 + i) * PI * 2, d = R(70 + i) * 0.2; M.gem([cos(a) * d, sin(a) * d, 0.012], 0.014, SW.ember); }
    return { head: [0, 0, 0.2], hr: 0.05, fr: 0.12 };
  }
  function cage(st, M) {
    const R = rnd(st), s = 0.19, h = 0.6;
    for (const [x, y] of [[-s, -s], [s, -s], [s, s], [-s, s]]) M.tube([[x, y, 0], [x, y, h]], [0.016, 0.016], 4, SW.iron, { cap1: true });
    for (let k = 0; k < 4; k++) {
      const ax = k % 2 ? [0, 1, 0] : [1, 0, 0], nx = k % 2 ? [k < 2 ? s : -s, 0, 0] : [0, k < 2 ? s : -s, 0];
      for (const z of [0.02, h - 0.02, h * 0.55]) M.box(add(nx, [0, 0, z]), [ax, cross([0, 0, 1], ax), [0, 0, 1]], [s, 0.009, 0.011], SW.iron);
      for (let i = 1; i < 4; i++) { const p = add(nx, mul(ax, -s + i * s / 2)); if (!(k === 0 && i === 2 && R(1) < 0.5)) M.tube([p, add(p, [0, 0, h])], [0.007, 0.007], 4, SW.rust); }
    }
    M.box([0, 0, h + 0.008], I3, [s + 0.01, s + 0.01, 0.008], SW.iron);
    boneHeap(M, R, 4, 0.12, 20); if (R(2) < 0.7) skullAt(M, [0.05, -0.04, 0], R(3) * PI * 2, 0.9);
    return { head: [0, 0, h], hr: 0.1, fr: 0.26 };
  }
  function crystals(st, M) {
    const K = RC.prop, R = rnd(st), n = 3 + (R(1) * 4 | 0);
    for (let i = 0; i < n; i++) {
      const a = R(10 + i) * PI * 2, d = i ? 0.04 + R(20 + i) * 0.12 : 0, L = i ? 0.12 + R(30 + i) * 0.22 : 0.3 + R(31) * 0.22, r = 0.025 + L * 0.13;
      const b = [cos(a) * d, sin(a) * d, -0.02], dir = nrm([cos(a) * d * 3 + (R(40 + i) - 0.5) * 0.4, sin(a) * d * 3 + (R(50 + i) - 0.5) * 0.4, 1]);
      M.tube([b, add(b, mul(dir, L * 0.72)), add(b, mul(dir, L))], [r, r * 0.88, 0.003], 6, K.crystal, { rot: R(60 + i) });
    }
    return { head: [0, 0, 0.4], hr: 0.1, fr: 0.13 };
  }
  function kelp(st, M) {
    const K = RC.prop, R = rnd(st), n = 3 + (R(1) * 3 | 0);
    for (let i = 0; i < n; i++) {
      const a = R(10 + i) * PI * 2, d = R(20 + i) * 0.12, b = [cos(a) * d, sin(a) * d, 0], h = 0.18 + R(30 + i) * 0.28, f = R(40 + i) * PI * 2, w = 0.028 + R(50 + i) * 0.015, rows = [];
      for (let j = 0; j <= 5; j++) {
        const k = j / 5, c = add(b, [sin(k * 5 + f) * 0.04 * k + k * k * 0.05 * cos(a), cos(k * 4 + f) * 0.03 * k + k * k * 0.05 * sin(a), h * k]);
        const sd = [cos(f + k) * w * (1 - k * 0.5), sin(f + k) * w * (1 - k * 0.5), 0];
        rows.push([sub(c, sd), add(c, sd)]);
      }
      M.sheet(rows, K.kelp);
    }
    return { head: [0, 0, 0.3], hr: 0.05, fr: 0 };
  }
  // a cobweb across a room corner; the corner is at the origin and the two walls run along +x and +y
  function web(st, M) {
    const K = RC.prop, top = min(1.15, (st.h || 1.3) - 0.04), s = 0.32 + rnd(st)(1) * 0.18;
    const A = M.P([0.02, 0.02, top - s * 1.2]), B = M.P([s, 0.02, top]), C = M.P([0.02, s, top]);
    M.tri(A, B, C, [0.01, 0.01, 0.99, 0.01, 0.01, 0.99], K.web, DS | TR);
    return { head: [0, 0, top], hr: 0.05, fr: 0 };
  }
  // a banded treasure chest; its lid swings up on the back hinge (front is +y)
  function chest(st, M, plain) {
    const K = RC.prop, o = st.open || 0, a = ease(o) * 1.95 + sin(PI * min(1, o * 1.2)) * 0.08, w = plain ? 0.15 : 0.18, d = plain ? 0.095 : 0.12, h = plain ? 0.11 : 0.16;
    M.box([0, 0, h / 2], I3, [w, d, h / 2], K.board);
    for (const x of [-w * 0.62, w * 0.62]) { M.box([x, 0, h / 2], I3, [0.016, d + 0.004, h / 2 + 0.003], SW.iron); }
    if (o > 0 && plain) { M.box([0, 0, h - 0.004], I3, [w - 0.012, d - 0.012, 0.002], SW.dark); M.box([-0.04, 0.01, h - 0.002], rotZ(0.3), [0.06, 0.04, 0.004], K.linen); }
    else if (o > 0) { M.box([0, 0, h - 0.004], I3, [w - 0.012, d - 0.012, 0.002], SW.dark); for (let i = 0; i < 7; i++) M.gem([(i % 4 - 1.5) * 0.06, ((i * 3) % 4 - 1.5) * 0.04, h - 0.01], 0.022, SW.gold); }
    const hy = -d, ca = cos(a), sa = sin(a), L = (y, z) => [0, hy + y * ca - z * sa, h + y * sa + z * ca], ax = [[1, 0, 0], [0, ca, sa], [0, -sa, ca]];
    M.box(L(d, 0.04), ax, [w + 0.006, d + 0.006, 0.04], K.board);
    for (const x of [-w * 0.62, w * 0.62]) M.box(add(L(d, 0.04), [x, 0, 0]), ax, [0.016, d + 0.01, 0.043], SW.iron);
    M.box(L(2 * d + 0.008, 0.0), ax, [0.025, 0.006, 0.03], plain ? SW.iron : SW.gold);   // the hasp
    return { head: [0, 0, 0.3], hr: 0.1, fr: 0.22, top: h, box: [w, d] };
  }

  // ---------------- room furniture ----------------
  // Tables, benches and pews, beds and bunks, weapon racks, armour stands, shelves of books, jars, bottles or skulls,
  // altars, hearths, cauldrons, anvils, wall chains, banners, coin heaps, arrow barrels, footlockers and straw.
  // Built at the people-scale of the monsters (a skeleton stands 0.68): a table top is 0.29 off the floor.
  // Wall pieces have their back on -y, against the wall; +y faces the room.
  const rotY = a => [[cos(a), 0, -sin(a)], [0, 1, 0], [sin(a), 0, cos(a)]];
  const rotX = a => [[1, 0, 0], [0, cos(a), sin(a)], [0, -sin(a), cos(a)]];
  function candleAt(M, c, h, holder) {
    const K = RC.prop;
    if (holder) { M.tube([c, add(c, [0, 0, 0.006])], [0.022, 0.02], 6, SW.iron, { cap1: true }); c = add(c, [0, 0, 0.006]); }
    M.tube([c, add(c, [0, 0, h * 0.6]), add(c, [0, 0, h])], [0.011, 0.01, 0.0095], 5, K.wax, { cap1: K.wax });
    M.tube([add(c, [0.008, 0, h * 0.4]), add(c, [0.011, 0, h * 0.75])], [0.003, 0.004], 3, K.wax);   // a run of wax
    M.gem(add(c, [0, 0, h + 0.016]), 0.0085, K.flame);
  }
  function cup(M, c, rc) {
    M.tube([c, add(c, [0, 0, 0.004]), add(c, [0, 0, 0.012]), add(c, [0, 0, 0.034])], [0.011, 0.007, 0.009, 0.015], 6, rc, { cap0: true });
    M.tube([add(c, [0, 0, 0.03]), add(c, [0, 0, 0.0305])], [0.013, 0.013], 6, SW.dark, { cap1: true });
  }
  function flask(M, c, s, glow) {
    const K = RC.prop;
    M.tube([0, 0.012, 0.03, 0.046].map(z => add(c, [0, 0, z * s])), [0.014, 0.028, 0.024, 0.008].map(r => r * s), 7, glow, { cap0: true });
    M.tube([add(c, [0, 0, 0.044 * s]), add(c, [0, 0, 0.072 * s])], [0.008 * s, 0.009 * s], 5, K.glass);
    M.tube([add(c, [0, 0, 0.07 * s]), add(c, [0, 0, 0.082 * s])], [0.01 * s, 0.008 * s], 5, K.lid, { cap1: true });
  }
  function bookAt(M, c, a, open) {
    const K = RC.prop, ax = rotZ(a);
    if (!open) { M.box(add(c, [0, 0, 0.009]), ax, [0.045, 0.033, 0.009], K.tome); return; }
    M.box(add(c, [0, 0, 0.003]), ax, [0.07, 0.04, 0.003], K.leather);
    for (const sd of [-1, 1]) {   // two pages fanned up off the spine
      const r = [cos(a), sin(a), 0], f = [-sin(a), cos(a), 0], o = add(c, [0, 0, 0.008]);
      const P = (u, v, z) => add(add(add(o, mul(r, u * sd)), mul(f, v)), [0, 0, z]);
      M.card(P(0.002, -0.036, 0.006), P(0.064, -0.036, 0.002), P(0.064, 0.036, 0.002), P(0.002, 0.036, 0.006), K.page);
    }
  }
  // what is left lying on a table: a feast, a cook's board, an alchemist's glassware, a scholar's books, a guard's dice
  function tableware(M, R, set, L, W, z) {
    const K = RC.prop, n = max(3, Math.round(L * 10)), glows = [SW.red, SW.spore, SW.ice];
    for (let i = 0; i < n; i++) {
      const x = -L + 0.07 + (i + 0.25 + R(300 + i) * 0.5) / n * (2 * L - 0.14), y = (R(320 + i) - 0.5) * W * 1.1, k = R(340 + i), c = [x, y, z];
      if (set === 'dine') {
        if (k < 0.4) { M.tube([c, add(c, [0, 0, 0.004]), add(c, [0, 0, 0.007])], [0.028, 0.034, 0.038], 8, SW.iron, { cap0: true, cap1: true }); if (R(360 + i) < 0.6) M.tube([add(c, [-0.016, 0, 0.012]), add(c, [0, 0, 0.016]), add(c, [0.016, 0, 0.012])], [0.008, 0.014, 0.008], 5, K.puff, { cap0: true, cap1: true }); }
        else if (k < 0.7) cup(M, c, R(380 + i) < 0.5 ? K.clay : SW.iron);
        else if (k < 0.82) candleAt(M, c, 0.05 + R(400 + i) * 0.04, true);
        else M.tube([add(c, [-0.045, 0, 0.016]), add(c, [0, 0, 0.026]), add(c, [0.045, 0, 0.016])], [0.014, 0.024, 0.014], 6, K.puff, { cap0: true, cap1: true });   // a loaf
      } else if (set === 'kitchen') {
        if (k < 0.3) { M.box(add(c, [0, 0, 0.006]), rotZ(R(420 + i)), [0.06, 0.04, 0.006], K.plank); M.box(add(c, [0.01, 0.005, 0.014]), rotZ(R(430 + i) * 3), [0.03, 0.012, 0.002], SW.iron); }   // board and cleaver
        else if (k < 0.55) { M.tube([c, add(c, [0, 0, 0.03]), add(c, [0, 0, 0.045])], [0.03, 0.036, 0.034], 8, SW.iron, { cap0: true }); M.tube([add(c, [0, 0, 0.04]), add(c, [0, 0, 0.041])], [0.031, 0.031], 8, SW.rust, { cap1: true }); }   // a pot of stew
        else if (k < 0.8) M.tube([add(c, [-0.04, 0, 0.016]), add(c, [0, 0, 0.026]), add(c, [0.04, 0, 0.016])], [0.014, 0.024, 0.014], 6, K.puff, { cap0: true, cap1: true });
        else cup(M, c, K.clay);
      } else if (set === 'alch') {
        if (k < 0.5) flask(M, c, 0.9 + R(440 + i) * 0.5, glows[(R(450 + i) * 3) | 0]);
        else if (k < 0.65) { M.tube([c, add(c, [0, 0, 0.02]), add(c, [0, 0, 0.03])], [0.022, 0.028, 0.026], 7, K.stone, { cap0: true }); M.tube([add(c, [0, 0, 0.02]), add(c, [0.02, 0.01, 0.06])], [0.006, 0.008], 4, K.stone, { cap1: true }); }   // mortar and pestle
        else if (k < 0.8) bookAt(M, c, R(460 + i) * 0.6 - 0.3, true);
        else if (k < 0.9) candleAt(M, c, 0.04 + R(470 + i) * 0.04);
        else skullAt(M, c, PI / 2 + R(480 + i) - 0.5, 0.5);
      } else if (set === 'study') {
        if (k < 0.3) bookAt(M, c, R(460 + i) * 0.6 - 0.3, true);
        else if (k < 0.55) for (let j = 0, m = 1 + (R(490 + i) * 3 | 0); j < m; j++) bookAt(M, add(c, [0, 0, j * 0.018]), R(500 + i * 3 + j) * 0.8, false);
        else if (k < 0.7) M.tube([add(c, [-0.045, 0, 0.009]), add(c, [0.045, 0, 0.009])], [0.009, 0.009], 5, K.page, { cap0: K.lid, cap1: K.lid, side: [0, 0, 1] });   // a rolled scroll
        else if (k < 0.85) candleAt(M, c, 0.05 + R(470 + i) * 0.05, true);
        else { M.tube([c, add(c, [0, 0, 0.018])], [0.012, 0.01], 6, SW.dark, { cap0: true, cap1: true }); M.cone(add(c, [0, 0, 0.016]), add(c, [0.02, 0.01, 0.07]), 0.004, K.linen, 3); }   // ink and quill
      } else {   // a guardroom: cups, dice and a few coins
        if (k < 0.4) cup(M, c, R(380 + i) < 0.5 ? K.clay : SW.iron);
        else if (k < 0.6) for (let j = 0; j < 2; j++) M.box(add(c, [j * 0.02, j * 0.01, 0.006]), rotZ(R(510 + i + j) * 3), [0.006, 0.006, 0.006], K.bone);
        else if (k < 0.8) for (let j = 0; j < 4; j++) M.tube([add(c, [j * 0.008, (j % 2) * 0.01, j * 0.003]), add(c, [j * 0.008, (j % 2) * 0.01, j * 0.003 + 0.003])], [0.01, 0.01], 6, SW.gold, { cap1: true });
        else candleAt(M, c, 0.05, true);
      }
    }
  }
  function table(st, M) {
    const K = RC.prop, R = rnd(st), v = st.v || {}, L = v.len || 0.4, W = v.wide || 0.17, H = 0.29, wood = v.dark ? K.darkwood : K.plank;
    M.box([0, 0, H - 0.014], I3, [L, W, 0.014], wood);
    M.box([0, 0, H - 0.036], I3, [L - 0.03, W - 0.03, 0.008], wood);   // the apron under the top
    for (const x of [-L + 0.045, L - 0.045]) for (const y of [-W + 0.04, W - 0.04]) M.tube([[x, y, 0], [x, y, 0.05], [x, y, 0.09], [x, y, H - 0.03]], [0.016, 0.012, 0.016, 0.014], 5, wood, { rot: 0.4 });
    for (const x of [-L + 0.045, L - 0.045]) M.box([x, 0, 0.07], I3, [0.01, W - 0.04, 0.01], wood);
    M.box([0, 0, 0.07], I3, [L - 0.045, 0.01, 0.01], wood);   // stretchers
    if (v.cloth) M.box([0, 0, H + 0.001], I3, [L * 0.75, W + 0.012, 0.002], K.linen);
    if (v.set) tableware(M, R, v.set, L, W, H + (v.cloth ? 0.003 : 0));
    return { head: [0, 0, 0.4], hr: 0.1, fr: W + 0.08, top: H, box: [L, W] };
  }
  // a bench; with v.back a chapel pew whose back rest is on -y
  function bench(st, M) {
    const K = RC.prop, v = st.v || {}, L = v.len || 0.36, H = 0.15, wood = v.dark ? K.darkwood : K.plank;
    M.box([0, 0, H - 0.011], I3, [L, 0.06, 0.011], wood);
    for (const x of [-L + 0.05, L - 0.05]) { M.box([x, 0, (H - 0.022) / 2], I3, [0.012, 0.05, (H - 0.022) / 2], wood); M.box([x, 0, 0.012], I3, [0.016, 0.058, 0.012], wood); }
    M.box([0, 0, 0.05], I3, [L - 0.05, 0.008, 0.009], wood);
    if (v.back) {
      for (const x of [-L + 0.02, L - 0.02]) M.box([x, -0.055, H + 0.08], I3, [0.012, 0.01, 0.1], wood);
      M.box([0, -0.062, H + 0.13], rotX(-0.12), [L, 0.008, 0.045], wood);
      M.box([0, -0.058, H + 0.06], I3, [L - 0.02, 0.006, 0.012], wood);
    }
    return { head: [0, 0, 0.2], hr: 0.05, fr: 0.1, top: H, box: [L, 0.06] };
  }
  // a cot or bunk: frame, straw tick, pillow and a blanket thrown over; the head is at -y
  function bed(st, M) {
    const K = RC.prop, R = rnd(st), v = st.v || {}, Lh = 0.36, Wh = 0.15, top = v.bunk ? 0.6 : 0.15;
    for (const x of [-Wh, Wh]) for (const y of [-Lh, Lh]) M.box([x, y, top / 2], I3, [0.016, 0.016, top / 2], K.plank);
    M.box([0, -Lh, 0.13], I3, [Wh, 0.01, 0.05], K.plank);   // headboard
    const tier = (z, j) => {
      for (const x of [-Wh, Wh]) M.box([x, 0, z + 0.03], I3, [0.012, Lh, 0.022], K.plank);
      for (const y of [-Lh, Lh]) M.box([0, y, z + 0.03], I3, [Wh, 0.012, 0.022], K.plank);
      M.box([0, 0.005, z + 0.06], I3, [Wh - 0.012, Lh - 0.018, 0.024], K.straw);
      M.tube([[-Wh + 0.05, -Lh + 0.07, z + 0.095], [0, -Lh + 0.065, z + 0.1], [Wh - 0.05, -Lh + 0.07, z + 0.095]], [[0.025, 0.012], [0.042, 0.018], [0.025, 0.012]], 6, K.linen, { cap0: true, cap1: true, side: [0, 1, 0] });
      if (R(40 + j) < 0.85) {   // a rumpled blanket over the lower part
        const y0 = -Lh + 0.14 + R(41 + j) * 0.05, rows = [];
        for (let a = 0; a <= 4; a++) { const k = a / 4, x = -Wh - 0.012 + k * (2 * Wh + 0.024), z0 = z + 0.087 + sin(k * PI) * 0.012 - (k === 0 || k === 1 ? 0.05 : 0); rows.push([[x, y0, z0 + sin(k * 9 + j) * 0.004], [x, Lh + 0.008, z0 - (k === 0 || k === 1 ? 0 : 0.002)]]); }
        M.sheet(rows.map(r => r), K.wool);
      }
    };
    tier(0.03, 0); if (v.bunk) { tier(0.4, 1); for (let i = 0; i < 3; i++) M.box([Wh + 0.006, Lh - 0.004, 0.12 + i * 0.1], I3, [0.006, 0.01, 0.008], K.plank); }
    return { head: [0, 0, 0.3], hr: 0.1, fr: 0.3, top: 0.15, box: [Wh, Lh] };
  }
  // a weapon rack against the wall: spears, swords hilt-up and a halberd or two
  function rack(st, M) {
    const K = RC.prop, R = rnd(st), W = 0.27, H = 0.52;
    for (const x of [-W, W]) M.box([x, -0.06, H / 2], I3, [0.018, 0.02, H / 2], K.darkwood);
    M.box([0, -0.02, 0.016], I3, [W + 0.025, 0.055, 0.016], K.darkwood);
    M.box([0, -0.06, H - 0.04], I3, [W, 0.018, 0.016], K.darkwood);
    M.box([0, -0.045, 0.24], I3, [W, 0.014, 0.012], K.darkwood);
    for (const x of [-W, W]) for (const z of [0.24, H - 0.04]) M.box([x, -0.06, z], I3, [0.022, 0.024, 0.02], SW.iron);
    for (let i = 0, n = 6 + (R(1) * 3 | 0); i < n; i++) {
      if (R(10 + i) < 0.1) continue;
      const x = -W + 0.05 + i / (n - 1) * (2 * W - 0.1), kind = R(20 + i), lean = (R(30 + i) - 0.5) * 0.05, f = [x, -0.02, 0.032];
      if (kind < 0.35) {   // a spear
        const tip = [x + lean, -0.072, 0.62];
        M.tube([f, tip], [0.009, 0.008], 4, K.stave);
        M.tube([tip, add(tip, [0, 0, 0.016])], [0.011, 0.011], 4, SW.iron);
        M.tube([add(tip, [0, 0, 0.014]), add(tip, [lean * 0.1, 0, 0.05]), add(tip, [lean * 0.2, 0, 0.11])], [[0.012, 0.004], [0.02, 0.005], [0.001, 0.001]], 4, K.steel);
      } else if (kind < 0.72) {   // a sword, hilt up
        const g = R(40 + i) < 0.35;
        M.tube([[x, -0.045, 0.03], [x, -0.045, 0.06], [x, -0.045, 0.34]], [[0.002, 0.002], [0.016, 0.004], [0.017, 0.004]], 4, K.steel);
        M.box([x, -0.045, 0.345], I3, [0.045, 0.01, 0.008], g ? SW.gold : SW.iron);
        M.tube([[x, -0.045, 0.352], [x, -0.045, 0.41]], [0.009, 0.009], 5, K.leather);
        M.gem([x, -0.045, 0.422], 0.014, g ? SW.gold : SW.iron);
      } else if (kind < 0.88) {   // a halberd
        const top = [x + lean, -0.072, 0.62];
        M.tube([f, top], [0.009, 0.008], 4, K.stave);
        M.box(add(top, [0.035, 0, -0.075]), I3, [0.036, 0.004, 0.034], K.steel);
        M.cone(add(top, [0, 0, -0.045]), add(top, [-0.045, 0, -0.07]), 0.01, K.steel, 3);
        M.cone(top, add(top, [0, 0, 0.07]), 0.011, K.steel, 4);
      } else {   // a war hammer
        const top = [x + lean, -0.072, 0.5];
        M.tube([f, top], [0.009, 0.008], 4, K.stave);
        M.box(top, I3, [0.04, 0.018, 0.018], SW.iron);
      }
    }
    return { head: [0, 0, 0.6], hr: 0.1, fr: 0.12 };
  }
  // a suit of plate on a wooden stand, sometimes a round shield propped at its foot
  function armorstand(st, M) {
    const K = RC.prop, R = rnd(st), rusty = R(1) < 0.3, met = rusty ? SW.rust : K.plate;
    M.box([0, 0, 0.012], I3, [0.1, 0.02, 0.012], K.darkwood); M.box([0, 0, 0.012], I3, [0.02, 0.1, 0.012], K.darkwood);
    M.tube([[0, 0, 0.02], [0, 0, 0.56]], [0.012, 0.011], 4, K.darkwood);
    M.box([0, 0, 0.475], I3, [0.1, 0.012, 0.012], K.darkwood);
    M.tube([[0, 0, 0.26], [0, 0, 0.3], [0, 0, 0.36], [0, 0, 0.42], [0, 0, 0.47], [0, 0, 0.49]], [[0.07, 0.05, 0, 0], [0.068, 0.05, 0, 0.004], [0.08, 0.062, 0, 0.012], [0.093, 0.068, 0, 0.012], [0.085, 0.056, 0, 0.004], [0.04, 0.03]], 8, rusty ? SW.rust : K.plate, { cap1: true, rot: PI / 2 });
    M.tube([[0, 0, 0.29], [0, 0, 0.305]], [[0.074, 0.056, 0, 0.004], [0.074, 0.056, 0, 0.004]], 8, K.leather);   // belt
    M.box([0, 0.06, 0.297], I3, [0.012, 0.004, 0.01], SW.gold);
    for (let i = 0; i < 3; i++) M.tube([[0, 0, 0.255 - i * 0.04], [0, 0, 0.225 - i * 0.04]], [[0.075 - i * 0.004, 0.056], [0.072 - i * 0.004, 0.054]], 8, met, { cap1: i === 2 });   // tasset lames
    for (const sx of [-1, 1]) { M.tube([[sx * 0.075, 0, 0.495], [sx * 0.105, 0, 0.475], [sx * 0.12, 0, 0.44]], [0.03, 0.036, 0.03], 6, met, { cap0: true, cap1: true }); }
    M.tube([[0, 0, 0.5], [0, 0, 0.53], [0, 0, 0.57], [0, 0, 0.6], [0, 0, 0.615]], [0.03, 0.044, 0.047, 0.04, 0.012], 8, K.plate, { cap0: SW.dark, rot: PI / 2 });
    M.tube([[0, 0, 0.615], [0, 0, 0.63]], [0.006, 0.004], 4, SW.gold);   // the crest spike
    M.box([0, 0.046, 0.56], I3, [0.03, 0.004, 0.004], SW.dark);   // the eye slit
    M.box([0, 0.047, 0.545], I3, [0.004, 0.004, 0.014], SW.iron);
    if (R(2) < 0.5) {
      const c = [0.13, 0.06, 0.1], n = nrm([0.2, 1, 0.25]);
      M.tube([sub(c, mul(n, 0.006)), add(c, mul(n, 0.006))], [0.095, 0.095], 10, K.plank, { cap0: K.plank, cap1: K.plank, side: [1, -0.2, 0] });
      M.tube([sub(c, mul(n, 0.0065)), add(c, mul(n, 0.0065))], [[0.1, 0.1], [0.1, 0.1]], 10, K.steel, {});
      M.gem(add(c, mul(n, 0.012)), 0.024, K.steel);
    }
    return { head: [0, 0, 0.62], hr: 0.08, fr: 0.11 };
  }
  // shelves against the wall: books, jars and flasks, wine bottles or rows of skulls
  function shelf(st, M) {
    const K = RC.prop, R = rnd(st), v = st.v || {}, W = 0.3, D = 0.09, H = 0.8, fill = v.fill || 'books', wood = K.darkwood;
    for (const x of [-W, W]) M.box([x, 0, H / 2], I3, [0.013, D, H / 2], wood);
    M.box([0, -D + 0.005, H / 2], I3, [W, 0.005, H / 2], wood);
    const zs = [0.035, 0.235, 0.435, 0.635];
    for (const z of zs) M.box([0, 0, z - 0.009], I3, [W - 0.013, D, 0.009], wood);
    M.box([0, 0, H + 0.01], I3, [W + 0.02, D + 0.012, 0.012], wood);
    let i = 0; const r = () => R(100 + i++);
    zs.forEach((z, j) => {
      if (r() < 0.12) return;   // an empty shelf
      let x = -W + 0.02 + r() * 0.04;
      while (x < W - 0.05) {
        const k = r();
        if (fill === 'books') {
          if (k < 0.75) { const w = min(W - 0.02 - x, 0.06 + r() * 0.16), h = 0.1 + r() * 0.07; M.box([x + w / 2, 0.006, z + h / 2], I3, [w / 2, D - 0.022, h / 2], K.books); x += w + 0.008; }
          else if (k < 0.88) { const h = 0.12 + r() * 0.04, a = 0.35 + r() * 0.3; M.box([x + sin(a) * h / 2 + 0.01, 0.006, z + cos(a) * h / 2], rotY(a), [0.012, D - 0.03, h / 2], K.tome); x += sin(a) * h + 0.03; }
          else { for (let n = 0; n < 2 + (r() * 3 | 0); n++) M.box([x + 0.055, 0.01, z + 0.009 + n * 0.018], rotZ((r() - 0.5) * 0.4), [0.05, 0.035, 0.009], K.tome); x += 0.12; }
        } else if (fill === 'jars') {
          if (k < 0.6) { const s = 0.7 + r() * 0.5; M.tube([0, 0.02, 0.06, 0.08, 0.09].map(q => [x + 0.035, 0.01, z + q * s]), [0.022, 0.032, 0.03, 0.02, 0.024].map(q => q * s), 7, K.clay, { cap0: true, cap1: r() < 0.5 ? K.linen : K.lid }); x += 0.075 * s; }
          else if (k < 0.85) { flask(M, [x + 0.03, 0.01, z], 1 + r() * 0.4, [SW.red, SW.spore, SW.ice][(r() * 3) | 0]); x += 0.07; }
          else { M.tube([[x + 0.03, 0.01, z], [x + 0.03, 0.01, z + 0.05], [x + 0.03, 0.01, z + 0.055]], [0.032, 0.03, 0.026], 7, K.stave, { cap0: true, cap1: K.lid }); x += 0.075; }
        } else if (fill === 'bottles') {
          if (k < 0.85) { const c = [x + 0.02, 0.01, z]; M.tube([c, add(c, [0, 0, 0.07]), add(c, [0, 0, 0.09]), add(c, [0, 0, 0.12])], [0.019, 0.019, 0.008, 0.007], 6, K.glass, { cap0: true }); M.tube([add(c, [0, 0, 0.115]), add(c, [0, 0, 0.13])], [0.008, 0.008], 4, K.lid, { cap1: true }); x += 0.045; }
          else x += 0.06;
        } else {   // skulls
          if (k < 0.7) { skullAt(M, [x + 0.05, 0.015, z], PI / 2 + (r() - 0.5) * 0.6, 0.62); x += 0.1; }
          else { M.bone([x + 0.01, 0.03, z + 0.01], [x + 0.08, 0.04, z + 0.012], 0.008, K.bone, 4); M.bone([x, 0.02, z + 0.01], [x + 0.09, 0.0, z + 0.01], 0.009, K.bone, 4); x += 0.1; }
        }
      }
    });
    return { head: [0, 0, 0.8], hr: 0.1, fr: 0.14, top: 0.82, box: [W, D] };
  }
  // a stone altar with a cloth, candles and a gilt offering bowl (take the offering and the coins go)
  function altar(st, M) {
    const K = RC.prop, R = rnd(st), k = st.open == null ? 0 : ease(st.open);
    M.box([0, 0, 0.03], I3, [0.34, 0.17, 0.03], K.stone);
    M.box([0, 0, 0.19], I3, [0.29, 0.13, 0.14], K.side);
    M.box([0, 0, 0.345], I3, [0.33, 0.155, 0.016], K.carved);
    M.box([0, 0, 0.3625], I3, [0.09, 0.156, 0.0015], K.banner);   // the runner, over the top and down the front
    M.box([0, 0.157, 0.29], I3, [0.09, 0.0015, 0.07], K.banner);
    for (const sx of [-1, 1]) for (let j = 0; j < 3; j++) candleAt(M, [sx * (0.24 - j * 0.035), 0.06 - j * 0.06 + (j === 1 ? 0.03 : 0), 0.361], 0.05 + R(10 + j + (sx > 0 ? 3 : 0)) * 0.07);
    const b = [0, 0.02, 0.364];
    M.tube([b, add(b, [0, 0, 0.012]), add(b, [0, 0, 0.022]), add(b, [0, 0, 0.034])], [0.02, 0.012, 0.045, 0.058], 8, SW.gold, { cap0: true });
    M.tube([add(b, [0, 0, 0.02]), add(b, [0, 0, 0.021])], [0.046, 0.046], 8, SW.dark, { cap1: true });
    for (let i = 0; i < 7 && k < 1; i++) M.tube([add(b, [cos(i * 2.4) * 0.025 * (i ? 1 : 0), sin(i * 2.4) * 0.025 * (i ? 1 : 0), 0.024 + (i % 3) * 0.005 - k * 0.02]), add(b, [cos(i * 2.4) * 0.025 * (i ? 1 : 0), sin(i * 2.4) * 0.025 * (i ? 1 : 0), 0.028 + (i % 3) * 0.005 - k * 0.02])], [0.014 * (1 - k), 0.014 * (1 - k)], 6, SW.gold, { cap1: true });
    return { head: [0, 0, 0.5], hr: 0.1, fr: 0.36 };
  }
  function fireCards(M, c, w, h, t) {
    const K = RC.prop;
    for (let i = 0; i < 3; i++) {
      const a = i / 3 * PI + sin(t * 1.3) * 0.2, hh = h + sin(t * 9 + i * 2) * h * 0.2 + sin(t * 23 + i) * h * 0.1, sw = sin(t * 7 + i * 1.7) * w * 0.25;
      const dx = cos(a) * w, dy = sin(a) * w;
      M.card(add(c, [-dx, -dy, 0]), add(c, [dx, dy, 0]), add(c, [dx * 0.4 + sw, dy * 0.4, hh]), add(c, [-dx * 0.4 + sw, -dy * 0.4, hh]), K.fire);
    }
  }
  // a stone hearth with its chimney breast going up the wall; a cook's pot hangs in it, or a smith's coals glow
  function hearth(st, M) {
    const K = RC.prop, v = st.v || {}, t = st.t + st.seed * 9, W = 0.36, D = 0.16;
    for (const sx of [-1, 1]) { M.box([sx * (W - 0.07), 0, 0.2], I3, [0.07, D, 0.2], K.masonry); M.box([sx * (W - 0.07), 0, 0.01], I3, [0.08, D + 0.01, 0.01], K.stone); }
    M.box([0, 0.01, 0.43], I3, [W + 0.02, D + 0.025, 0.035], K.carved);
    M.box([0, -0.03, 0.7], I3, [W - 0.05, D - 0.04, 0.24], K.masonry);
    M.box([0, -0.03, 0.95], I3, [W - 0.02, D - 0.02, 0.015], K.carved);
    M.box([0, -D + 0.01, 0.2], I3, [W - 0.14, 0.01, 0.2], SW.dark);
    M.box([0, 0, 0.385], I3, [W - 0.14, D, 0.012], SW.dark);
    M.box([0, 0.01, 0.006], I3, [W - 0.14, D, 0.006], K.ember);
    for (let i = 0; i < 2; i++) M.tube([[-0.13, -0.04 + i * 0.06, 0.03 + i * 0.012], [0.13, -0.02 + i * 0.03, 0.025 + i * 0.02]], [0.022, 0.02], 5, K.stave, { cap0: K.lid, cap1: K.lid });
    for (let i = 0; i < 6; i++) M.gem([cos(i * 2.1) * 0.12, -0.02 + sin(i * 2.1) * 0.05, 0.02], 0.02, SW.ember);
    fireCards(M, [0, -0.02, 0.03], v.forge ? 0.14 : 0.1, v.forge ? 0.2 : 0.15, t);
    if (v.pot) {
      M.tube([[0, -0.02, 0.38], [0, -0.02, 0.27]], [0.004, 0.004], 3, SW.iron);
      M.tube([[0, -0.02, 0.15], [0, -0.02, 0.19], [0, -0.02, 0.24], [0, -0.02, 0.26]], [0.05, 0.08, 0.085, 0.07], 8, SW.iron, { cap0: true });
      M.tube([[0, -0.02, 0.255], [0, -0.02, 0.256]], [0.068, 0.068], 8, SW.rust, { cap1: true });
    }
    if (v.forge) for (const sx of [-1, 1]) M.tube([[sx * 0.2, 0.17, 0.0], [sx * 0.23, 0.2, 0.17]], [0.006, 0.006], 3, SW.iron);   // tongs and poker leant by it
    return { head: [0, 0, 0.8], hr: 0.1, fr: 0.3, live: 1 };
  }
  // an iron cauldron on a ring of stones over a fire: stew, or a glowing brew that bubbles
  function cauldron(st, M) {
    const K = RC.prop, R = rnd(st), v = st.v || {}, t = st.t + st.seed * 9, brew = v.brew;
    for (let i = 0; i < 6; i++) { const a = i / 6 * PI * 2 + R(1); chunk(M, [cos(a) * 0.17, sin(a) * 0.17, 0], 0.045, 0.05, K.stone, a); }
    for (let i = 0; i < 4; i++) M.gem([cos(i * 1.6) * 0.06, sin(i * 1.6) * 0.06, 0.015], 0.02, SW.ember);
    fireCards(M, [0, 0, 0.01], 0.09, 0.08, t);
    for (let i = 0; i < 3; i++) { const a = i / 3 * PI * 2; M.tube([[cos(a) * 0.1, sin(a) * 0.1, 0.03], [cos(a) * 0.09, sin(a) * 0.09, 0.09]], [0.008, 0.012], 4, SW.iron); }
    M.tube([[0, 0, 0.07], [0, 0, 0.1], [0, 0, 0.16], [0, 0, 0.23], [0, 0, 0.255]], [0.05, 0.12, 0.145, 0.13, 0.135], 9, SW.iron, { cap0: true });
    hoop(M, [0, 0, 0.255], 0.135, SW.iron);
    for (const sx of [-1, 1]) M.tube([[sx * 0.14, 0, 0.24], [sx * 0.17, 0, 0.245], [sx * 0.17, 0, 0.215]], [0.006, 0.006, 0.006], 3, SW.iron);
    const liq = brew ? SW.spore : SW.rust;
    M.tube([[0, 0, 0.235], [0, 0, 0.236]], [0.128, 0.128], 9, liq, { cap1: true });
    for (let i = 0; i < 4; i++) { const ph = (t * 0.8 + i * 0.27) % 1, a = i * 2.3 + R(5 + i); M.gem([cos(a) * 0.07, sin(a) * 0.07, 0.238 + ph * 0.01], 0.014 * sin(ph * PI), liq); }
    if (brew) for (let i = 0; i < 3; i++) { const ph = (t * 0.5 + i / 3) % 1; M.gem([sin(t + i) * 0.04, cos(t * 0.7 + i) * 0.04, 0.26 + ph * 0.3], 0.01 * (1 - ph), SW.spore); }
    return { head: [0, 0, 0.4], hr: 0.1, fr: 0.2, live: 1 };
  }
  // a smith's anvil on a stump, a hammer left on its face
  function anvil(st, M) {
    const K = RC.prop, R = rnd(st);
    M.tube([[0, 0, 0], [0, 0, 0.08], [0, 0, 0.15]], [0.105, 0.092, 0.09], 8, K.stave, { cap1: K.lid, rot: R(1) });
    hoop(M, [0, 0, 0.13], 0.093, SW.iron);
    M.box([0, 0, 0.162], I3, [0.075, 0.055, 0.012], SW.iron);
    M.box([0, 0, 0.19], I3, [0.045, 0.032, 0.018], SW.iron);
    M.box([0, 0, 0.222], I3, [0.1, 0.045, 0.016], SW.iron);
    M.box([0, 0, 0.2385], I3, [0.098, 0.043, 0.0015], K.steel);
    M.tube([[0.1, 0, 0.222], [0.15, 0, 0.226], [0.2, 0, 0.234]], [[0.035, 0.016], [0.022, 0.011], [0.003, 0.003]], 5, SW.iron);
    M.box([-0.11, 0, 0.226], I3, [0.012, 0.035, 0.012], SW.iron);
    const a = R(2) * 1.2 - 0.6, h0 = [-0.04, 0.01, 0.245], h1 = add(h0, [cos(a) * 0.12, sin(a) * 0.12, 0.004]);
    M.tube([h0, h1], [0.007, 0.006], 4, K.stave);
    M.box(h0, rotZ(a), [0.014, 0.028, 0.012], SW.iron);
    return { head: [0, 0, 0.3], hr: 0.08, fr: 0.13 };
  }
  // shackles chained to the wall
  function chains(st, M) {
    const K = RC.prop, R = rnd(st);
    for (const sx of [-0.12, 0.12]) {
      const top = [sx, -0.03, 0.52], hang = R(sx > 0 ? 1 : 2), end = [sx * (0.5 + hang * 0.5), 0.0, 0.52 - 0.22 - hang * 0.16];
      M.box(top, I3, [0.022, 0.006, 0.022], SW.iron); M.gem(add(top, [0, 0.01, 0]), 0.012, SW.rust);
      for (let i = 0, n = 7; i < n; i++) { const a = lerp(top, end, i / n), b = lerp(top, end, (i + 0.9) / n); M.tube([a, b], [[0.008, 0.003], [0.008, 0.003]], 4, i % 2 ? SW.rust : SW.iron, { rot: i % 2 ? PI / 2 : 0 }); }
      hoop(M, add(end, [0, 0.02, -0.01]), 0.026, SW.iron);
    }
    if (R(4) < 0.5) { boneHeap(M, R, 3, 0.1, 20); if (R(5) < 0.6) skullAt(M, [0.02, 0.04, 0], PI / 2 + R(6) - 0.5, 0.85); }
    return { head: [0, 0, 0.5], hr: 0.05, fr: 0 };
  }
  // a hanging banner on a rod; its device is the house of whoever held this place
  function banner(st, M) {
    const K = RC.prop, z = min(1.0, (st.h || 1.6) - 0.12);
    M.tube([[-0.16, -0.035, z], [0.16, -0.035, z]], [0.008, 0.008], 4, K.darkwood, { cap0: true, cap1: true });
    for (const sx of [-1, 1]) M.gem([sx * 0.165, -0.035, z], 0.012, SW.gold);
    const rows = [];
    for (let i = 0; i <= 4; i++) { const k = i / 4, zz = z - 0.01 - k * 0.5, sw = sin(k * 3 + st.seed * 9) * 0.008; rows.push([[-0.13, -0.03 + sw, zz], [0, -0.025 + sw, zz], [0.13, -0.03 + sw, zz]]); }
    M.sheet(rows, K.banner);
    return { head: [0, 0, z], hr: 0.05, fr: 0 };
  }
  // a heap of coin and plate; when gathered it dwindles to a few strays
  function coins(st, M) {
    const R = rnd(st), k = st.open == null ? 0 : ease(st.open), s = 1 - k * 0.9;
    M.tube([[0, 0, 0], [0, 0, 0.035 * s], [0, 0, 0.065 * s], [0, 0, 0.08 * s]], [0.15 * (1 - k * 0.6), 0.11 * (1 - k * 0.6), 0.05, 0.012], 8, SW.gold, { cap0: true, rot: R(1) });
    for (let i = 0, n = Math.round(16 * (1 - k * 0.75)); i < n; i++) {
      const a = R(10 + i) * PI * 2, d = 0.08 + R(30 + i) * 0.14, c = [cos(a) * d, sin(a) * d, max(0, (0.15 - d) * 0.35 * s)], tl = (R(50 + i) - 0.5) * 0.6;
      M.tube([c, add(c, [sin(tl) * 0.004, 0, 0.004])], [0.016, 0.016], 6, SW.gold, { cap0: true, cap1: true });
    }
    if (k < 0.5) {
      if (R(2) < 0.6) { const c = [0.05, -0.04, 0.05 * s]; M.tube([c, add(c, [0, 0, 0.02]), add(c, [0, 0, 0.03]), add(c, [0, 0, 0.06])], [0.022, 0.006, 0.008, 0.024], 7, SW.gold, { cap0: true }); }   // a goblet
      for (let i = 0; i < 3; i++) M.gem([cos(i * 2) * 0.06, sin(i * 2) * 0.06, 0.05 * s + 0.01], 0.014, [SW.red, SW.ice, SW.spore][i]);
    }
    return { head: [0, 0, 0.1], hr: 0.05, fr: 0.18, top: 0.07, rad: 0.13 };
  }
  // a cut-down barrel stood full of arrows
  function quiver(st, M) {
    const K = RC.prop, R = rnd(st), k = st.open == null ? 0 : ease(st.open);
    M.tube([0, 0.05, 0.13, 0.2].map(z => [0, 0, z]), [0.095, 0.106, 0.104, 0.095], 8, K.stave, { rep: 1, cap0: K.lid, rot: R(1) });
    M.tube([[0, 0, 0.18], [0, 0, 0.181]], [0.09, 0.09], 8, SW.dark, { cap1: true });
    hoop(M, [0, 0, 0.04], 0.106, SW.iron); hoop(M, [0, 0, 0.17], 0.1, SW.iron);
    for (let i = 0, n = Math.round(14 * (1 - k)); i < n; i++) {
      const a = R(10 + i) * PI * 2, d = sqrt(R(20 + i)) * 0.07, b = [cos(a) * d, sin(a) * d, 0.12], t = add(b, [cos(a) * 0.04 + (R(30 + i) - 0.5) * 0.04, sin(a) * 0.04, 0.24]);
      M.tube([b, t], [0.0035, 0.0035], 3, K.stave);
      const fl = sub(t, mul(nrm(sub(t, b)), 0.05));
      M.card(fl, add(fl, [0.012, 0, 0.002]), add(t, [0.012, 0, -0.004]), t, K.linen);
    }
    return { head: [0, 0, 0.3], hr: 0.08, fr: 0.13, top: 0.2, rad: 0.1 };
  }
  // a straw pallet on the floor
  function straw(st, M) {
    const K = RC.prop, R = rnd(st);
    M.tube([[0, 0, 0], [0, 0, 0.025], [0, 0, 0.04]], [[0.24, 0.17], [0.2, 0.14], [0.06, 0.04]], 8, K.hay, { cap0: true, cap1: true, rot: R(1), side: [cos(R(2) * 6), sin(R(2) * 6), 0] });
    for (let i = 0; i < 6; i++) { const a = R(10 + i) * PI * 2, d = 0.15 + R(20 + i) * 0.12, c = [cos(a) * d, sin(a) * d, 0.004]; M.card(c, add(c, [0.06, 0.02, 0]), add(c, [0.06, 0.03, 0.002]), add(c, [0, 0.01, 0.002]), K.hay); }
    return { head: [0, 0, 0.05], hr: 0.05, fr: 0 };
  }
  const locker = (st, M) => chest(st, M, 1);
  // what each depth does to the things left lying in it: kelp hanging off them in the cistern, shelf fungus
  // sprouting in the hollows, smouldering embers in the cinder deeps, rime and icicles in the frost vaults
  function dress(st, M, info) {
    const K = RC.prop, R = rnd(st), top = info.top || 0.25, kind = st.dress;
    const rim = (a, z, out = 0) => {   // a point on the outside of the footprint, at height z
      if (info.box) { const [hx, hy] = info.box, c = cos(a), sn = sin(a), k = 1 / max(abs(c) / hx, abs(sn) / hy); return [c * (k + out), sn * (k + out), z]; }
      const b = info.belly || info.rad || 0.12, r = (info.rad || 0.12) + (b - (info.rad || 0.12)) * sin(PI * clamp(z / top, 0, 1)) + out; return [cos(a) * r, sin(a) * r, z];
    };
    if (kind === 'rime') {
      for (let i = 0, n = 6 + (R(201) * 4 | 0); i < n; i++) { const a = R(210 + i) * PI * 2, b = rim(a, top - 0.008, 0.004), L = 0.03 + R(220 + i) * 0.07; M.cone(b, add(b, [0, 0, -L]), 0.008 + L * 0.12, K.crystal, 4); }
      for (let i = 0; i < 3; i++) { const a = R(230 + i) * PI * 2, b = rim(a, 0, 0.02); M.cone(b, add(b, [(R(240 + i) - 0.5) * 0.03, (R(250 + i) - 0.5) * 0.03, 0.05 + R(260 + i) * 0.07]), 0.018, K.crystal, 5); }
    } else if (kind === 'sprout') {
      for (let i = 0, n = 3 + (R(201) * 3 | 0); i < n; i++) {   // little caps round the foot
        const a = R(210 + i) * PI * 2, b = rim(a, 0, 0.03), h = 0.06 + R(220 + i) * 0.09, cr = 0.035 + h * 0.45, tp = add(b, [0, 0, h]);
        M.tube([b, tp], [0.008 + h * 0.08, 0.006 + h * 0.06], 5, K.mstem, {});
        M.tube([add(tp, [0, 0, -0.006]), add(tp, [0, 0, cr * 0.3]), add(tp, [0, 0, cr * 0.45])], [cr, cr * 0.6, cr * 0.08], 6, K.mcap, { cap0: K.mgill });
      }
      for (let i = 0; i < 2; i++) {   // shelf fungus on the side
        const a = R(230 + i) * PI * 2, z = top * (0.3 + R(240 + i) * 0.45), b = rim(a, z, -0.004), o = rim(a, z, 0.07), r = 0.04 + R(250 + i) * 0.025;
        M.tube([add(b, [0, 0, -0.004]), add(o, [0, 0, 0.004])], [r * 0.7, r], 6, K.mcap, { cap1: K.mgill });
      }
    } else if (kind === 'kelp') {
      for (let i = 0, n = 1 + (R(201) * 2 | 0); i < n; i++) {   // weed draped over the rim, hanging down the side
        const a = R(210 + i) * PI * 2, w = 0.035 + R(220 + i) * 0.02, side = [-sin(a) * w, cos(a) * w, 0], rows = [];
        for (let j = 0; j <= 4; j++) { const k = j / 4, c = rim(a, top * (1 - k * (0.5 + R(230 + i) * 0.4)), 0.006 + sin(k * 7 + i) * 0.006); rows.push([sub(c, side), add(c, side)]); }
        M.sheet(rows, K.kelp);
      }
    } else if (kind === 'soot') {
      for (let i = 0; i < 3; i++) M.gem(rim(R(210 + i) * PI * 2, 0.008, 0.03), 0.012 + R(220 + i) * 0.01, SW.ember);
    }
  }
  const PROPS = { table, bench, bed, rack, armorstand, shelf, altar, hearth, cauldron, anvil, chains, banner, coins, quiver, straw, locker, chest, barrel, crate, sack, urn, sarcophagus, bones, candles, rubble, brazier, mushrooms, embers, cage, crystals, kelp, web };
  function woodGrain(x, y, w, s, dark, light) { const g = fb(x * 3, y * 0.4, 0, 6, s), r = abs(sin((x + g * 6) * 1.7)); return mixC(dark, light, clamp(g * 0.9 + r * 0.25, 0, 1)); }
  function stoneTone(x, y, w, s) {
    const n = fb(x, y, w, 8, s), m = fb(x, y, w, 2, s + 3);
    let c = scl([132, 126, 116], 0.8 + n * 0.2 + (m - 0.5) * 0.2);
    if (hash(x >> 1, y, s + 5) > 0.96) c = scl(c, 0.84);                              // chisel marks
    if (abs(fb(x, y, w, 12, s + 7) - 0.5) < 0.014) c = scl(c, 0.55);                 // hairline cracks
    if (fb(x, y, w, 6, s + 9) > 0.8) c = mixC(c, [92, 100, 66], 0.3);               // a little lichen
    return c;
  }
  PAINT.prop = (T, K) => {
    paint(T, K.stave, (x, y, w, h) => {
      const p = x >> 3, lx = x & 7, tone = 0.82 + hash(p, 0, 5) * 0.3;
      if (lx === 0) return [28, 18, 12];
      let c = scl(woodGrain(x, y, w, 300 + p, [74, 46, 26], [138, 92, 54]), tone);
      if (lx === 1) c = scl(c, 1.18); if (lx === 7) c = scl(c, 0.7);
      if (y < 4 || y > h - 4) c = scl(c, 0.72);
      if (fb(x, y, w, 8, 307) > 0.7) c = mixC(c, [40, 50, 34], 0.4);   // damp rot
      return c;
    });
    paint(T, K.board, (x, y, w, h) => {
      const fr = x < 4 || y < 4 || x > w - 5 || y > h - 5, d = abs(x - (h - 1 - y)) < 3;
      let c;
      if (fr) { c = woodGrain(x < 4 || x > w - 5 ? x : y, x < 4 || x > w - 5 ? y : x, 0, 311, [70, 44, 24], [124, 84, 48]); if ((x === 4 || x === w - 5 || y === 4 || y === h - 5)) c = scl(c, 0.55); }
      else if (d) { c = scl(woodGrain(x + y, x - y, 0, 312, [80, 52, 30], [142, 98, 58]), 1.05); if (abs(x - (h - 1 - y)) === 2) c = scl(c, 0.6); }
      else { const r = y >> 3; c = scl(woodGrain(y, x, 0, 313 + r, [86, 58, 34], [150, 106, 62]), 0.85 + hash(r, 1, 9) * 0.25); if ((y & 7) === 0) c = [34, 22, 14]; }
      if ((x === 2 || x === w - 3) && (y === 2 || y === h - 3)) c = [150, 150, 146];   // nails
      return c;
    });
    paint(T, K.lid, (x, y, w, h) => { const dx = x - 7.5, dy = y - 7.5, r = Math.hypot(dx, dy); let c = woodGrain(x, y, 0, 320, [70, 44, 24], [128, 86, 50]); if (x % 4 === 0) c = scl(c, 0.5); if (r > 6.4) c = scl([74, 72, 70], 0.8 + hash(x, y, 3) * 0.3); return c; });
    paint(T, K.wax, (x, y, w, h) => { const d = fb(x * 2, y * 0.3, 0, 4, 330); return scl([226, 212, 176], 0.78 + d * 0.3 + (y > h - 3 ? 0.12 : 0)); });
    paint(T, K.flame, (x, y, w, h) => [255, 200 + y * 3, 90 + y * 8, 255, 1]);
    paint(T, K.clay, (x, y, w, h) => {
      const v = y / h, n = fb(x, y, w, 8, 340);
      let c = scl([158, 84, 50], 0.7 + n * 0.45);
      if (v > 0.52 && v < 0.64) { c = scl([62, 38, 28], 0.85 + n * 0.3); if (abs((v - 0.58) / 0.05 - sin(x / w * PI * 12)) < 0.35) c = [184, 140, 86]; }
      if (abs(v - 0.505) < 0.015 || abs(v - 0.655) < 0.015) c = [176, 132, 82];
      if (v < 0.25) c = mixC(c, [60, 48, 38], (0.25 - v) * 2.4 * fb(x, y, w, 5, 341));   // grime at the foot
      if (cell(x, y, 9, 342, w)[0] < 0.12 && hash(x, y, 7) > 0.4) c = scl(c, 0.55);         // chips
      return c;
    });
    paint(T, K.bone, (x, y, w) => boneTone(x, y, w, 350));
    paint(T, K.puff, (x, y, w) => { const [d, , id] = cell(x, y, 5, 351, w); return d < 0.3 && id > 0.5 ? [92, 72, 50] : scl([214, 196, 160], 0.8 + fb(x, y, w, 6, 352) * 0.3); });
    paint(T, K.stone, (x, y, w, h) => { let c = stoneTone(x, y, w, 360); if (x === 0 || y === 0 || x === w - 1 || y === h - 1) c = scl(c, 0.7); return c; });
    paint(T, K.side, (x, y, w, h) => {
      let c = stoneTone(x, y, 0, 361);
      const ax = (x % 11) - 5, ay = h - 3 - y;   // three carved arches
      const inA = (ax, ay) => ay > 0 && ay < 10 && (ay <= 6 ? abs(ax) < 3.5 : Math.hypot(ax, ay - 6) < 3.5);
      if (inA(ax, ay)) c = scl(c, inA(ax - 1, ay + 1) ? 0.66 : 0.5); else if (inA(ax + 1, ay - 1)) c = scl(c, 1.15);
      if (y < 2) c = scl(c, 1.12); if (y > h - 3) c = scl(c, 0.68);
      return c;
    });
    paint(T, K.carved, (x, y, w, h) => {
      let c = stoneTone(x, y, w, 362);
      const b = min(x, y, w - 1 - x, h - 1 - y);
      if (b < 3) c = scl(c, b === 0 ? 0.7 : 1.15);
      else if (b === 3) c = scl(c, 0.6);
      const cx = abs(x - 15.5), cy = y - h * 0.3;
      if ((cx < 2.5 && y > 6 && y < h - 6) || (abs(cy) < 2.5 && cx < 9)) c = scl(c, 1.22);                        // raised cross
      else if ((cx < 3.5 && y > 5 && y < h - 5) || (abs(cy) < 3.5 && cx < 10)) c = scl(c, 0.62);
      return c;
    });
    paint(T, K.crystal, (x, y, w, h) => {
      const n = fb(x, y, w, 6, 370), st = abs(sin(x / w * PI * 6 + n * 2));
      if (hash(x, y, 371) > 0.985) return [230, 250, 255, 255, 1];
      if (y > h - 6 && st > 0.8) return [170, 230, 255, 255, 1];
      return mixC([88, 132, 176], [196, 230, 250], clamp(st * 0.6 + n * 0.5 + y / h * 0.3, 0, 1));
    });
    paint(T, K.mgill, (x, y, w, h) => { const dx = x - 7.5, dy = y - 7.5, r = Math.hypot(dx, dy), a = Math.atan2(dy, dx); if (r < 2) return [70, 52, 60]; return scl(sin(a * 13) > 0 ? [134, 108, 126] : [72, 50, 66], 1.1 - r / 14); });
    paint(T, K.kelp, (x, y, w, h) => {
      const v = y / h, c0 = 7.5 + sin(v * 9) * 1.5, hw = 6.5 - v * 2 + sin(y * 1.3) * 0.8;
      if (abs(x - c0) > hw) return null;
      if ((x + y * 3) % 11 === 0 && v > 0.4) return null;   // ragged holes
      let c = mixC([38, 62, 34], [92, 110, 46], fb(x, y, 0, 6, 380));
      if (abs(x - c0) < 0.8) c = scl(c, 0.6);
      return scl(c, 0.7 + v * 0.45);
    });
    paint(T, K.mcap, (x, y, w, h) => {
      const v = y / h, [d, , id] = cell(x * 2.2, y, 6, 390, w * 2.2);
      if (d < 0.26 && id > 0.35 && v < 0.85) return id > 0.8 ? [150, 255, 220, 255, 1] : [70, 220, 190, 255, 1];
      if (d < 0.34 && id > 0.35 && v < 0.85) return [40, 90, 86];
      let c = mixC([60, 34, 64], [120, 70, 112], fb(x, y, w, 8, 391));
      if (v < 0.1) c = scl(c, 0.7);
      return c;
    });
    paint(T, K.mstem, (x, y, w, h) => { const v = y / h; let c = scl([206, 194, 168], 0.7 + fb(x * 3, y * 0.4, w, 5, 392) * 0.4); if (v < 0.2) c = mixC(c, [70, 58, 46], (0.2 - v) * 4); return c; });
    paint(T, K.fire, (x, y, w, h) => {
      const v = y / h, n = fb(x, y, 0, 4, 395), hw = 7.5 * Math.pow(1 - v, 0.8) * (0.75 + n * 0.5);
      if (abs(x - 7.5) > hw) return null;
      const c = abs(x - 7.5) / max(0.5, hw);
      return v < 0.35 && c < 0.5 ? [255, 244, 190, 255, 1] : v < 0.7 && c < 0.8 ? [255, 160, 50, 255, 1] : [220, 70, 24, 255, 1];
    });
    paint(T, K.cloth, (x, y, w, h) => {
      let c = scl([158, 132, 90], 0.72 + fb(x, y, w, 6, 400) * 0.35 + ((x ^ y) & 1) * 0.08);
      if (abs(x - 8) === 0 && y % 3 !== 0) c = scl(c, 0.55);   // seam
      if (fb(x, y, w, 7, 401) > 0.68) c = mixC(c, [70, 54, 40], 0.5);
      return c;
    });
    paint(T, K.ember, (x, y, w, h) => {
      const n = fb(x, y, w, 8, 410), cr = abs(fb(x, y, w, 10, 411) - 0.5);
      if (cr < 0.03) return [255, 150 + (0.03 - cr) * 3000, 50, 255, 1];
      if (cr < 0.07) return mixC(scl([60, 44, 40], 0.7 + n * 0.5), [190, 54, 20], (0.07 - cr) * 14);
      return scl([60, 46, 42], 0.65 + n * 0.55);
    });
    paint(T, K.web, (x, y, w, h) => {
      const r = Math.hypot(x, y), a = Math.atan2(y, x), sp = (a / (PI / 2)) * 9;
      if (r > w * 0.98 - (x + y) * 0.02) return null;
      const spoke = abs(sp - Math.round(sp)) * r < 0.5, ring = abs(((r + sin(sp * PI) * 1.2) % 4.5) - 2.2) < 0.45 && r > 3;
      if (!spoke && !ring) return null;
      return [214, 214, 206, 150 + hash(x, y, 9) * 100 | 0];
    });
    // ---- furniture ----
    const plankTone = (x, y, w, h, s, dark, light) => {   // planks running along u, 8 texels wide, with grain, seams, nails and knots
      const r = y >> 3, ly = y & 7, off = hash(r, 2, s) * 40;
      let c = scl(woodGrain(y, x + off, 0, s + r, dark, light), 0.8 + hash(r, 1, s) * 0.3);
      if (ly === 0) c = scl(c, 0.35); else if (ly === 1) c = scl(c, 1.12); else if (ly === 7) c = scl(c, 0.72);
      const butt = ((x + (r & 1) * 13 + (hash(r, 3, s) * 9 | 0)) % 26) === 0; if (butt) c = scl(c, 0.4);   // butt joints
      const [kd] = cell(x * 0.6, y * 1.6, 7, s + 5, 0); if (kd < 0.16 && hash(r, 4, s) > 0.5) c = scl(c, 0.55 + kd * 2);   // knots
      if ((ly === 3 || ly === 4) && ((x + (r & 1) * 13 + 2) % 26 === 0 || (x + (r & 1) * 13 + 24) % 26 === 0)) c = [138, 132, 122];   // nail heads
      if (fb(x, y, w, 9, s + 7) > 0.72) c = mixC(c, [44, 34, 26], 0.35);   // grime and wear
      return c;
    };
    paint(T, K.plank, (x, y, w, h) => plankTone(x, y, w, h, 600, [82, 54, 32], [152, 108, 64]));
    paint(T, K.darkwood, (x, y, w, h) => plankTone(x, y, w, h, 610, [46, 30, 20], [104, 70, 42]));
    const SPINE = [[112, 34, 30], [38, 58, 96], [44, 76, 42], [124, 92, 48], [74, 40, 74], [36, 34, 38], [132, 60, 34], [86, 78, 62]];
    paint(T, K.books, (x, y, w, h) => {   // spines: each a different width and leather, gilt bands, worn edges
      let e = 0, i = 0, x0 = 0; while (true) { const bw = 3 + (hash(i, 0, 620) * 4 | 0); if (x < e + bw) { x0 = e; break; } e += bw; i++; }
      const bw = 3 + (hash(i, 0, 620) * 4 | 0), lx = x - x0, base = SPINE[(hash(i, 1, 620) * SPINE.length) | 0], top = (hash(i, 2, 620) * 5) | 0;
      if (y < top) return [20, 16, 14];   // shorter books leave a gap above
      let c = scl(base, 0.8 + fb(x, y, w, 5, 621) * 0.35);
      if (lx === 0) c = scl(c, 0.45); else if (lx === bw - 1) c = scl(c, 0.7); else if (lx === 1) c = scl(c, 1.2);
      const v = (y - top) / (h - top), g = hash(i, 3, 620);
      if (g > 0.35 && (abs(v - 0.12) < 0.03 || abs(v - 0.86) < 0.03)) c = [196, 156, 74];   // gilt bands
      if (g > 0.6 && abs(v - 0.45) < 0.12 && lx > 0 && lx < bw - 1 && (y & 1)) c = mixC(c, [210, 176, 96], 0.6);   // a lettered label
      if (y > h - 2) c = scl(c, 0.6);
      return c;
    });
    paint(T, K.tome, (x, y, w, h) => {   // a book's cover: tooled leather with a gilt border and corner pieces
      let c = scl([96, 40, 30], 0.75 + fb(x, y, w, 6, 630) * 0.4);
      const b = min(x, y, w - 1 - x, h - 1 - y);
      if (b === 2) c = [180, 140, 64]; else if (b < 2) c = scl(c, 0.8);
      if ((x < 6 || x > w - 7) && (y < 6 || y > h - 7) && b > 2) c = [170, 130, 60];
      if (abs(x - w / 2) + abs(y - h / 2) < 5 && abs(x - w / 2) + abs(y - h / 2) > 3) c = [196, 156, 74];
      return c;
    });
    paint(T, K.page, (x, y, w, h) => {
      let c = scl([214, 196, 150], 0.82 + fb(x, y, w, 5, 640) * 0.2);
      if (y > 1 && y < h - 2 && x > 1 && x < w - 2 && y % 2 === 0 && hash(x >> 1, y, 641) > 0.3) c = [92, 74, 56];   // lines of script
      if (x === 0 || y === 0 || x === w - 1 || y === h - 1) c = scl(c, 0.8);
      return c;
    });
    paint(T, K.straw, (x, y, w, h) => {   // a ticking cover stuffed with straw: stripes of linen
      let c = scl(((x >> 2) & 1) ? [176, 160, 120] : [150, 136, 100], 0.8 + fb(x, y, w, 5, 650) * 0.3);
      if (fb(x, y, w, 6, 651) > 0.66) c = mixC(c, [90, 72, 46], 0.45);
      if (hash(x, y, 652) > 0.93) c = [204, 180, 96];   // straw poking through
      return c;
    });
    paint(T, K.hay, (x, y, w, h) => {
      const s = abs(sin(x * 1.9 + fb(x, y, w, 4, 660) * 8)), n = hash(x, y >> 1, 661);
      return scl(mixC([132, 104, 48], [214, 182, 96], s), 0.7 + n * 0.4);
    });
    paint(T, K.wool, (x, y, w, h) => {   // a coarse wool blanket, checked, darned and stained
      const chk = ((x >> 2) + (y >> 2)) & 1, st = (y % 16 === 2 || y % 16 === 3);
      let c = scl(chk ? [112, 52, 40] : [92, 42, 34], 0.85 + fb(x, y, w, 4, 670) * 0.25 + ((x ^ y) & 1) * 0.05);
      if (st) c = [150, 120, 70];
      if (fb(x, y, w, 8, 671) > 0.7) c = mixC(c, [52, 40, 32], 0.4);
      return c;
    });
    paint(T, K.leather, (x, y, w, h) => { let c = scl([104, 66, 38], 0.7 + fb(x, y, w, 4, 680) * 0.45); if (hash(x, y, 681) > 0.9) c = scl(c, 0.7); return c; });
    paint(T, K.linen, (x, y, w, h) => scl([200, 190, 164], 0.78 + fb(x, y, w, 6, 690) * 0.22 + ((x + y) & 1) * 0.04));
    paint(T, K.glass, (x, y, w, h) => { const v = abs(x - 7.5) / 8; return [40 + (1 - v) * 40, 70 + (1 - v) * 50, 52 + (1 - v) * 30, 230]; });
    paint(T, K.banner, (x, y, w, h) => {   // a crimson field, a gilt border and the house device: a key over a descending stair
      const v = y / h, cx = x - (w - 1) / 2;
      if (v > 0.84 && abs(cx) < (v - 0.84) * 60) return null;   // swallowtail
      let c = scl([128, 28, 32], 0.75 + fb(x, y, w, 6, 700) * 0.35 + ((x ^ y) & 1) * 0.04);
      const b = min(x, w - 1 - x, y);
      if (b === 1 || (v > 0.8 && abs(abs(cx) - (v - 0.84) * 60) < 1.2)) c = [196, 150, 66];
      else if (b === 0) c = scl(c, 0.6);
      const ey = y - h * 0.36;
      if (Math.hypot(cx, ey + 6) < 4 && Math.hypot(cx, ey + 6) > 2.2) c = [210, 168, 74];   // the key's bow
      if (abs(cx) < 1 && ey > -3 && ey < 9) c = [210, 168, 74];                                    // its shank
      if (ey > 5 && ey < 9 && cx > 0 && cx < 4 && (y & 1)) c = [210, 168, 74];                     // its bit
      for (let i = 0; i < 4; i++) { const sy = h * 0.62 + i * 3, sx = -9 + i * 4; if (y >= sy && y < sy + 2 && cx >= sx && cx < sx + 7) c = [190, 146, 64]; }   // the stair
      if (fb(x, y, w, 8, 701) > 0.74) c = scl(c, 0.7);
      return c;
    });
    paint(T, K.masonry, (x, y, w, h) => {   // dressed blocks in courses, mortar between, soot-stained toward the top
      const row = y >> 3, ly = y & 7, lx = (x + (row & 1) * 8) & 15;
      let c = scl(stoneTone(x, y, w, 720), 0.9 + hash((x + (row & 1) * 8) >> 4, row, 721) * 0.2);
      if (ly === 0 || lx === 0) c = scl([58, 52, 46], 0.8 + hash(x, y, 722) * 0.3);
      else if (ly === 1 || lx === 1) c = scl(c, 1.12); else if (ly === 7 || lx === 15) c = scl(c, 0.78);
      c = mixC(c, [30, 26, 24], clamp((1 - y / h) * 0.5 * fb(x, y, w, 8, 723), 0, 0.5));
      return c;
    });
    paint(T, K.steel, (x, y, w, h) => {   // polished steel: a bright streak, the edge catching the light, nicks and a little rust
      const u = x / w, g = 0.62 + 0.5 * Math.pow(abs(sin(u * PI * 1.5 + 0.3)), 3) + fb(x, y, w, 4, 730) * 0.15;
      let c = scl([150, 156, 162], g);
      if (x < 2 || x > w - 3) c = [214, 220, 226];
      if (fb(x, y, w, 6, 731) > 0.74) c = mixC(c, [110, 62, 34], 0.5);
      if (hash(x, y >> 1, 732) > 0.96) c = scl(c, 0.6);
      return c;
    });
    paint(T, K.plate, (x, y, w, h) => {   // plate armour: lames with rolled edges, rivets, wear on the high points
      const v = y % 11, g = 0.7 + 0.35 * Math.pow(abs(sin(x / w * PI * 2)), 2) + fb(x, y, w, 5, 740) * 0.15;
      let c = scl([132, 138, 144], g);
      if (v === 0) c = [44, 42, 44]; else if (v === 1) c = [196, 202, 208];
      if (v === 5 && (x % 8 === 3)) c = [222, 208, 160];   // rivets
      if (fb(x, y, w, 7, 741) > 0.7) c = mixC(c, [104, 58, 32], 0.45);
      return c;
    });
    // the skull is the Bone Rattler's own, with its eye lights put out
    const S = texOf('skeleton'), sr = RC.skeleton.skull, d = K.skull;
    for (let y = 0; y < d[3]; y++) for (let x = 0; x < d[2]; x++) {
      const i = (sr[1] + y) * TW + sr[0] + x, o = (d[1] + y) * TW + d[0] + x;
      T.c[o] = S.g[i] ? (30 | 22 << 8 | 18 << 16) : S.c[i]; T.a[o] = S.a[i]; T.g[o] = 0;
    }
  };

  const MODELS = Object.assign({ slug, skeleton, rat, bat, husk, shambler, imp, wraith }, PROPS);
  const texKey = k => PROPS[k] ? 'prop' : k;
  const VARIANT = {
    slug_m: ['slug', [1.15, 0.7, 1.1]], skeleton_b: ['skeleton', [1, 0.95, 0.85], 1], rat_m: ['rat', [0.8, 0.75, 0.75]], husk_b: ['husk', [0.8, 0.95, 1.1], 1],
    shambler_m: ['shambler', [0.9, 1.1, 0.8]], shambler_b: ['shambler', [1.1, 0.9, 1.15], 1], skeleton_m: ['skeleton', [0.6, 0.5, 0.45]], imp_b: ['imp', [1.1, 0.85, 0.7], 1],
    wraith_m: ['wraith', [0.9, 0.85, 1]], wraith_b: ['wraith', [1.05, 1.05, 1.1], 1],
  };
  const variant = art => { const v = VARIANT[art]; return v ? { base: v[0], tint: v[1], crown: !!v[2] } : { base: art, tint: null, crown: false }; };
  // a boss's gold crown with a red stone
  function crown(M, c, r) {
    const o = add(c, [0, 0, r * 0.55]), ring = [];
    for (let i = 0; i <= 8; i++) { const a = i / 8 * PI * 2; ring.push(add(o, [cos(a) * r * 0.85, sin(a) * r * 0.85, 0])); }
    M.tube(ring, ring.map(() => [r * 0.12, r * 0.22]), 4, SW.gold);
    for (let i = 0; i < 6; i++) { const a = i / 6 * PI * 2, b = add(o, [cos(a) * r * 0.85, sin(a) * r * 0.85, r * 0.12]); M.cone(b, add(b, [cos(a) * r * 0.1, sin(a) * r * 0.1, r * 0.55]), r * 0.12, SW.gold, 4); }
    M.gem(add(o, [0, r * 0.92, 0.02]), r * 0.15, SW.red);
  }

  // ---------------- renderer ----------------
  const NEAR = 0.06;
  let W, H, hz, px, dbuf, fogF, fl, tn, minFog, flash, dark = 1, noGlow, tint, CX, CY;
  let VT = new Float32Array(4096), VA = new Float32Array(4096), VZ = new Float32Array(4096), WX = new Float32Array(4096), WY = new Float32Array(4096), WZ = new Float32Array(4096);
  let top, bx0, bx1;
  function grow(n) { if (VT.length >= n) return; const m = n * 2; VT = new Float32Array(m); VA = new Float32Array(m); VZ = new Float32Array(m); WX = new Float32Array(m); WY = new Float32Array(m); WZ = new Float32Array(m); }

  // one screen triangle: vertices [sx, sy, 1/t, u/t, v/t]
  function rasterTri(A, B, C, T, rc, lt, sp, trans) {
    const x0 = A[0], y0 = A[1], x1 = B[0], y1 = B[1], x2 = C[0], y2 = C[1];
    const area = (x1 - x0) * (y2 - y0) - (x2 - x0) * (y1 - y0);
    if (abs(area) < 1e-6) return;
    const ia = 1 / area;
    const minX = max(0, floor(min(x0, x1, x2))), maxX = min(W - 1, Math.ceil(max(x0, x1, x2))), minY = max(0, floor(min(y0, y1, y2))), maxY = min(H - 1, Math.ceil(max(y0, y1, y2)));
    if (minX > maxX || minY > maxY) return;
    const rx = rc[0], ry = rc[1], rw = rc[2], rh = rc[3], tc = T.c, ta = T.a, tg = T.g;
    const t0 = tn[0], t1 = tn[1], t2 = tn[2], ti0 = tint ? tint[0] : 1, ti1 = tint ? tint[1] : 1, ti2 = tint ? tint[2] : 1;
    for (let y = minY; y <= maxY; y++) {
      const py = y + 0.5;
      for (let x = minX; x <= maxX; x++) {
        const pxx = x + 0.5;
        const w0 = ((x1 - pxx) * (y2 - py) - (x2 - pxx) * (y1 - py)) * ia, w1 = ((x2 - pxx) * (y0 - py) - (x0 - pxx) * (y2 - py)) * ia, w2 = 1 - w0 - w1;
        if (w0 < -1e-4 || w1 < -1e-4 || w2 < -1e-4) continue;
        const iz = w0 * A[2] + w1 * B[2] + w2 * C[2], t = 1 / iz, i = y * W + x;
        if (t >= dbuf[i]) continue;
        let u = (w0 * A[3] + w1 * B[3] + w2 * C[3]) * t, v = (w0 * A[4] + w1 * B[4] + w2 * C[4]) * t;
        u -= floor(u); v -= floor(v);
        const k = (ry + ((v * rh) | 0)) * TW + rx + ((u * rw) | 0), a = ta[k];
        if (!a) continue;
        const c = tc[k];
        let r = c & 255, g = (c >> 8) & 255, b = (c >> 16) & 255;
        if (!(tg[k] && !noGlow)) {   // glowing texels are unlit and unfogged
          const f = min(1, max(minFog, fogF(t)) * fl);
          const L = lt * f, s = sp * f * 255;
          r = r * L * t0 * ti0 + s; g = g * L * t1 * ti1 + s; b = b * L * t2 * ti2 + s;
        }
        if (flash) { r = r * 0.4 + 150; g = g * 0.4 + 128; b = b * 0.4 + 128; }
        if (trans || a < 255) {
          const al = a / 255 * (trans ? 0.75 : 1), o = px[i];
          r = r * al + (o & 255) * (1 - al); g = g * al + ((o >> 8) & 255) * (1 - al); b = b * al + ((o >> 16) & 255) * (1 - al);
          px[i] = 0xff000000 | min(255, b) << 16 | min(255, g) << 8 | min(255, r);
        } else {
          px[i] = 0xff000000 | min(255, b) << 16 | min(255, g) << 8 | min(255, r);
          dbuf[i] = t;
        }
        if (y < top) top = y; if (x < bx0) bx0 = x; if (x > bx1) bx1 = x;
      }
    }
  }

  function clipNear(P) {
    const out = [];
    for (let i = 0; i < P.length; i++) {
      const a = P[i], b = P[(i + 1) % P.length], ia = a[0] >= NEAR, ib = b[0] >= NEAR;
      if (ia) out.push(a);
      if (ia !== ib) { const k = (NEAR - a[0]) / (b[0] - a[0]); out.push(a.map((v, j) => v + (b[j] - v) * k)); }
    }
    return out;
  }

  // a soft dark blot on the floor under the monster
  function shadow(it, rad, strength, R) {
    const z = it.z0, oz = R.oz;
    if (oz <= z + 0.01) return;
    let x0 = W, x1 = -1, y0 = H, y1 = -1;
    for (let k = 0; k < 12; k++) {
      const a = k / 12 * PI * 2, wx = it.x + cos(a) * rad, wy = it.y + sin(a) * rad, dx = wx - R.ox, dy = wy - R.oy;
      const t = dx * R.dirX + dy * R.dirY; if (t < NEAR) return;
      const sx = ((dx * R.plX + dy * R.plY) / (R.plX * R.plX + R.plY * R.plY) / t + 1) * W / 2, sy = hz + (oz - z) * H / t;
      x0 = min(x0, sx); x1 = max(x1, sx); y0 = min(y0, sy); y1 = max(y1, sy);
    }
    x0 = max(0, floor(x0)); x1 = min(W - 1, Math.ceil(x1)); y0 = max(Math.ceil(hz) + 1, floor(y0)); y1 = min(H - 1, Math.ceil(y1));
    for (let y = y0; y <= y1; y++) {
      const dz = -(y - hz) / H, t = (z - oz) / dz;
      for (let x = x0; x <= x1; x++) {
        const i = y * W + x;
        if (abs(dbuf[i] - t) > 0.12) continue;
        const ex = R.ox + t * CX[x] - it.x, ey = R.oy + t * CY[x] - it.y, d2 = (ex * ex + ey * ey) / (rad * rad);
        if (d2 >= 1) continue;
        const k = 1 - strength * (1 - d2), c = px[i];
        px[i] = 0xff000000 | (((c >> 16) & 255) * k) << 16 | (((c >> 8) & 255) * k) << 8 | (c & 255) * k;
      }
    }
  }

  // items: [{ kind, x, y, z, z0, s, face, st, tint, crown, flash, minFog, e }], far to near
  // R: { W, H, horizon, px, dbuf, ox, oy, oz, dirX, dirY, plX, plY, FOV, fogF, flick, tint }
  function draw(items, R) {
    W = R.W; H = R.H; hz = R.horizon; px = R.px; dbuf = R.dbuf; fogF = R.fogF; fl = R.flick; tn = R.tint || [1, 1, 1];
    if (!CX || CX.length !== W) { CX = new Float32Array(W); CY = new Float32Array(W); }
    for (let x = 0; x < W; x++) { const k = 2 * x / W - 1; CX[x] = R.dirX + R.plX * k; CY[x] = R.dirY + R.plY * k; }
    const pl2 = R.plX * R.plX + R.plY * R.plY, ox = R.ox, oy = R.oy, oz = R.oz;
    const [Lx, Ly, Lz] = nrm([-R.dirX - R.plX * 0.8, -R.dirY - R.plY * 0.8, 0.9]);
    const emit = ([tr, lt, sp], T) => {
      const uv = tr.uv, ids = [tr.a, tr.b, tr.c];
      let P = ids.map((id, k) => [VT[id], VA[id], VZ[id], uv[k * 2], uv[k * 2 + 1]]);
      if (P[0][0] < NEAR || P[1][0] < NEAR || P[2][0] < NEAR) { P = clipNear(P); if (P.length < 3) return; }
      const S = P.map(p => { const iz = 1 / p[0]; return [(p[1] * iz + 1) * W * 0.5, hz + (oz - p[2]) * H * iz, iz, p[3] * iz, p[4] * iz]; });
      for (let k = 1; k < S.length - 1; k++) rasterTri(S[0], S[k], S[k + 1], T, tr.rc, lt, sp, !!(tr.f & TR));
    };
    for (const it of items) {
      const make = MODELS[it.kind]; if (!make) { if (it.e) it.e.proj = null; continue; }
      const st = it.st, T = texOf(texKey(it.kind));
      let M, info;
      if (it.cache && it.cache.M) { M = it.cache.M; info = it.cache.info; }
      else { M = new Mesh(); info = make(st, M); if (st.dress) dress(st, M, info); if (it.cache && !info.live) { it.cache.M = M; it.cache.info = info; } }
      if (it.crown) crown(M, info.head, info.hr);
      const dk = ease(st.dead || 0), th = info.own ? 0 : dk * PI / 2 * 0.95, ct = cos(th), stt = sin(th);
      noGlow = dk > 0.6; dark = 1 - 0.45 * dk; tint = it.tint; flash = it.flash; minFog = it.minFog || 0;
      const flying = it.z > it.z0 + 0.05;
      if (info.fr !== 0) shadow(it, (info.fr || 0.3) * it.s * (flying ? 0.75 : 1), flying ? 0.28 : 0.45, R);
      const n = M.v.length; grow(n);
      const s = it.s, fx = cos(it.face), fy = sin(it.face), rxv = -fy, ryv = fx;
      for (let i = 0; i < n; i++) {
        const p = M.v[i]; let x = p[0], y = p[1], z = p[2];
        if (th) { const x2 = x * ct - z * stt, z2 = x * stt + z * ct; x = x2; z = max(0.01, z2 + dk * 0.04); }   // it keels over onto its left side
        const wx = it.x + (x * rxv + y * fx) * s, wy = it.y + (x * ryv + y * fy) * s, wz = it.z + z * s, dx = wx - ox, dy = wy - oy;
        WX[i] = wx; WY[i] = wy; WZ[i] = wz; VT[i] = dx * R.dirX + dy * R.dirY; VA[i] = (dx * R.plX + dy * R.plY) / pl2; VZ[i] = wz;
      }
      top = 1e9; bx0 = 1e9; bx1 = -1;
      const later = [];
      for (const tr of M.t) {
        const a = tr.a, b = tr.b, c = tr.c;
        if (VT[a] < NEAR && VT[b] < NEAR && VT[c] < NEAR) continue;
        // world normal (the model-to-world map mirrors, so the cross product is flipped)
        const e1x = WX[b] - WX[a], e1y = WY[b] - WY[a], e1z = WZ[b] - WZ[a], e2x = WX[c] - WX[a], e2y = WY[c] - WY[a], e2z = WZ[c] - WZ[a];
        let nx = -(e1y * e2z - e1z * e2y), ny = -(e1z * e2x - e1x * e2z), nz = -(e1x * e2y - e1y * e2x);
        const nl = Math.hypot(nx, ny, nz); if (nl < 1e-12) continue;
        nx /= nl; ny /= nl; nz /= nl;
        const vx = ox - WX[a], vy = oy - WY[a], vz = oz - WZ[a], vl = Math.hypot(vx, vy, vz) || 1;
        let fc = (nx * vx + ny * vy + nz * vz) / vl;
        if (fc < 0) { if (!(tr.f & DS)) continue; nx = -nx; ny = -ny; nz = -nz; fc = -fc; }
        const lam = max(0, nx * Lx + ny * Ly + nz * Lz);
        const lt = (0.3 + 0.42 * fc + 0.5 * lam) * dark;
        let sp = 0;
        if (tr.f & SP) { const hx = Lx + vx / vl, hy = Ly + vy / vl, hz_ = Lz + vz / vl, hl = Math.hypot(hx, hy, hz_) || 1; sp = Math.pow(max(0, (nx * hx + ny * hy + nz * hz_) / hl), 24) * 0.3 * dark; }
        const job = [tr, lt, sp];
        if (tr.f & TR) { job.push((VT[a] + VT[b] + VT[c]) / 3); later.push(job); } else emit(job, T);
      }
      later.sort((p, q) => q[3] - p[3]);
      for (const j of later) emit(j, T);
      if (it.e) it.e.proj = top < 1e9 ? { x: (bx0 + bx1) / 2, top, depth: R.dirX * (it.x - ox) + R.dirY * (it.y - oy) } : null;
    }
    tint = null; noGlow = false; dark = 1; flash = false;
  }

  return { draw, variant, kinds: Object.keys(MODELS), props: Object.keys(PROPS) };
})();
