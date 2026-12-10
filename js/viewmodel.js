// First-person sword and shield as real 3D models (flat-shaded polygons), drawn into the
// low-res world buffer so they get the same chunky pixels as the dungeon.
// Camera space: x right, y up, z forward (away from the player).
const Viewmodel = (() => {
  // ---------- tiny mesh helpers ----------
  const v3 = (x, y, z) => [x, y, z];
  const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const norm = a => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
  const hex = h => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];

  // A part = list of faces; every face is wound so its normal points away from the part's centre.
  function part(center, mat) { return { center, mat, faces: [] }; }
  function face(p, verts, color) {
    const n = cross(sub(verts[1], verts[0]), sub(verts[2], verts[0]));
    const c = verts.reduce((s, v) => [s[0] + v[0] / verts.length, s[1] + v[1] / verts.length, s[2] + v[2] / verts.length], [0, 0, 0]);
    if (dot(n, sub(c, p.center)) < 0) verts = verts.slice().reverse();
    p.faces.push({ v: verts, col: hex(color), mat: p.mat });
  }
  function box(p, x0, y0, z0, x1, y1, z1, col, colTop) {
    const c = [[x0, y0, z0], [x1, y0, z0], [x1, y1, z0], [x0, y1, z0], [x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]];
    for (const [a, b, d, e, k] of [[0, 1, 2, 3, 0], [4, 5, 6, 7, 0], [0, 1, 5, 4, 1], [3, 2, 6, 7, 1], [0, 3, 7, 4, 0], [1, 2, 6, 5, 0]])
      face(p, [c[a], c[b], c[d], c[e]], k && colTop ? colTop : col);
  }
  // keep the part of a flat polygon between x = a and x = b (for cutting planks)
  function clipX(poly, a, b) {
    const cut = (P, keep, X) => { const o = []; for (let i = 0; i < P.length; i++) { const p = P[i], q = P[(i + 1) % P.length], ip = keep(p[0]), iq = keep(q[0]); if (ip) o.push(p); if (ip !== iq) { const t = (X - p[0]) / (q[0] - p[0]); o.push([X, p[1] + (q[1] - p[1]) * t, p[2] + (q[2] - p[2]) * t]); } } return o; };
    return cut(cut(poly, x => x >= a, a), x => x <= b, b);
  }
  // ring of n points around the y axis (an octagonal grip, a round pommel...)
  function ring(y, rx, rz, n) { const r = []; for (let i = 0; i < n; i++) { const a = i / n * Math.PI * 2; r.push([Math.cos(a) * rx, y, Math.sin(a) * rz]); } return r; }
  function bridge(p, A, B, col) { for (let i = 0; i < A.length; i++) { const j = (i + 1) % A.length; face(p, [A[i], A[j], B[j], B[i]], col); } }
  function cap(p, R, col) { face(p, R, col); }

  // ---------- the sword (grip at the origin, blade along +y) ----------
  function buildSword() {
    const parts = [];
    // blade: diamond cross-section, tapering to a point; four faces catch the light differently
    const blade = part([0, 0.5, 0], 'metal');
    const dia = (y, w, t) => [[w, y, 0], [0, y, t], [-w, y, 0], [0, y, -t]];
    const R0 = dia(0.04, 0.042, 0.011), R1 = dia(0.72, 0.036, 0.010), tip = [0, 0.9, 0];
    const cols = ['#c4ccd6', '#8e98a6', '#6c7684', '#a8b2be'];
    for (let i = 0; i < 4; i++) { const j = (i + 1) % 4; face(blade, [R0[i], R0[j], R1[j], R1[i]], cols[i]); face(blade, [R1[i], R1[j], tip], cols[i]); }
    face(blade, R0, '#8a94a2');
    parts.push(blade);
    // fuller (the groove) as a darker inset strip on both flats
    const ful = part([0, 0.4, 0], 'metal');
    face(ful, [[-0.007, 0.07, 0.0115], [0.007, 0.07, 0.0115], [0.006, 0.6, 0.0105], [-0.006, 0.6, 0.0105]], '#7f8a98');
    face(ful, [[-0.007, 0.07, -0.0115], [0.007, 0.07, -0.0115], [0.006, 0.6, -0.0105], [-0.006, 0.6, -0.0105]], '#7f8a98');
    ful.bias = 0.002; parts.push(ful);
    // crossguard, with flared ends
    const guard = part([0, 0.02, 0], 'gold');
    box(guard, -0.12, 0.0, -0.022, 0.12, 0.04, 0.022, '#b8902e', '#e6c35c');
    parts.push(guard);
    for (const s of [-1, 1]) { const g = part([s * 0.14, 0.03, 0], 'gold'); box(g, s > 0 ? 0.12 : -0.155, -0.008, -0.028, s > 0 ? 0.155 : -0.12, 0.052, 0.028, '#a07c26', '#e6c35c'); parts.push(g); }
    // leather grip, wrapped
    const grip = part([0, -0.08, 0], 'leather');
    const gr = []; for (let k = 0; k <= 4; k++) gr.push(ring(-0.005 - k * 0.04, 0.02 + (k % 2) * 0.003, 0.02 + (k % 2) * 0.003, 8));
    for (let k = 0; k < 4; k++) bridge(grip, gr[k], gr[k + 1], k % 2 ? '#4a301c' : '#6a4628');
    parts.push(grip);
    // pommel
    const pom = part([0, -0.2, 0], 'gold');
    const pa = ring(-0.165, 0.026, 0.026, 8), pb = ring(-0.2, 0.038, 0.038, 8), pc = ring(-0.235, 0.022, 0.022, 8);
    bridge(pom, pa, pb, '#c49a36'); bridge(pom, pb, pc, '#8a6a22'); cap(pom, pa, '#c49a36'); cap(pom, pc, '#6a5018');
    parts.push(pom);
    return parts;
  }

  // ---------- the shield (heater shape, front faces -z = toward the player by default) ----------
  function buildShield() {
    const parts = [];
    // outline: flat top, curving down to a point. Points include top-centre and the tip so no face crosses x=0.
    const half = [];
    half.push([0, 0.27]); half.push([0.13, 0.27]); half.push([0.25, 0.27]);
    for (let i = 1; i <= 6; i++) { const t = i / 6, u = 1 - t; half.push([u * u * 0.25 + 2 * u * t * 0.27 + t * t * 0, u * u * 0.27 + 2 * u * t * -0.12 + t * t * -0.36]); }
    const outline = half.concat(half.slice(1, -1).reverse().map(([x, y]) => [-x, y]));
    const N = outline.length, TH = 0.035;
    const dome = (x, y, s) => -0.012 - 0.05 * (1 - Math.min(1, (x * x) / 0.075 + (y * y) / 0.11)) * (1 - s * 0.2);
    const at = (s, z) => outline.map(([x, y]) => [x * s, y * s + 0.005 * (1 - s), z == null ? dome(x * s, y * s, s) : z]);
    const rimOut = outline.map(([x, y]) => [x, y, 0]), rimIn = at(0.88), mid = at(0.5), back = outline.map(([x, y]) => [x, y, TH]);
    const center = [0, 0.01, -0.07];
    // painted face: party per pale, red and cream, with a gold band down the middle
    const face1 = part([0, 0, 0.05], 'paint');
    for (let i = 0; i < N; i++) {
      const j = (i + 1) % N, left = rimIn[i][0] + rimIn[j][0] < 0;
      const col = left ? '#a82a26' : '#d9c690';
      face(face1, [rimIn[i], rimIn[j], mid[j], mid[i]], col);
      face(face1, [mid[i], mid[j], center], left ? '#b8322c' : '#e6d6a2');
    }
    face1.layer = 0; parts.push(face1);
    // iron rim
    const rim = part([0, 0, 0.02], 'metal');
    for (let i = 0; i < N; i++) { const j = (i + 1) % N; face(rim, [rimOut[i], rimOut[j], rimIn[j], rimIn[i]], '#8c929a'); face(rim, [rimOut[i], rimOut[j], back[j], back[i]], '#5e646c'); }
    rim.layer = 1; parts.push(rim);
    // wooden back, in planks, with two leather arm straps and a hand grip (this side faces the player)
    const bk = part([0, 0, 0], 'wood'), PL = ['#6a4a2c', '#5a3e24', '#74522f', '#62452a', '#6e4c2c'];
    for (let k = 0; k < 5; k++) { const a = -0.27 + k * 0.108, poly = clipX(back, a, a + 0.108); if (poly.length >= 3) face(bk, poly, PL[k]); }
    bk.layer = 2; parts.push(bk);
    const strap = (x0, y0, x1, y1, z0, z1, col, top) => { const q = part([(x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2], 'leather'); box(q, x0, y0, z0, x1, y1, z1, col, top); q.layer = 3; parts.push(q); };
    strap(-0.17, 0.06, 0.17, 0.095, TH, TH + 0.012, '#3e2818', '#5a3a22');
    strap(-0.15, -0.13, 0.15, -0.095, TH, TH + 0.012, '#3e2818', '#5a3a22');
    strap(-0.018, -0.1, 0.018, 0.07, TH + 0.012, TH + 0.04, '#5a3a22', '#7a5434');
    for (const y of [0.0775, -0.1125]) for (const x of [-0.15, 0.15]) strap(x - 0.012, y - 0.012, x + 0.012, y + 0.012, TH + 0.012, TH + 0.018, '#8a7a5a', '#c4a868');
    // gold boss
    const boss = part([0, 0.01, -0.05], 'gold');
    const b0 = ring(0, 0.055, 0.055, 8).map(([x, , z]) => [x, z + 0.01, -0.06]), b1 = ring(0, 0.035, 0.035, 8).map(([x, , z]) => [x, z + 0.01, -0.095]), bt = [0, 0.01, -0.11];
    bridge(boss, b0, b1, '#c49a36'); for (let i = 0; i < 8; i++) face(boss, [b1[i], b1[(i + 1) % 8], bt], '#e6c35c');
    boss.layer = 0; parts.push(boss);
    return parts.sort((a, b) => a.layer - b.layer);
  }

  const SWORD = buildSword(), SHIELD = buildShield();

  // ---------- transform, clip, light, draw ----------
  function xform(v, T) {
    // scale, twist (about the blade), roll (z), pitch (x, +p tips +y toward +z), yaw (y), bank (screen tilt), then translate
    let [x, y, z] = [v[0] * T.s, v[1] * T.s, v[2] * T.s];
    if (T.m) { const [X, Y, Z] = T.m; return [X[0] * x + Y[0] * y + Z[0] * z + T.x, X[1] * x + Y[1] * y + Z[1] * z + T.y, X[2] * x + Y[2] * y + Z[2] * z + T.z]; }   // frame given as basis vectors
    let c = Math.cos(T.twist || 0), s = Math.sin(T.twist || 0); [x, z] = [x * c + z * s, -x * s + z * c];
    c = Math.cos(T.roll); s = Math.sin(T.roll); [x, y] = [x * c + y * s, -x * s + y * c];
    c = Math.cos(T.pitch); s = Math.sin(T.pitch); [y, z] = [y * c - z * s, y * s + z * c];
    c = Math.cos(T.yaw); s = Math.sin(T.yaw); [x, z] = [x * c + z * s, -x * s + z * c];
    c = Math.cos(T.bank || 0); s = Math.sin(T.bank || 0); [x, y] = [x * c + y * s, -x * s + y * c];
    return [x + T.x, y + T.y, z + T.z];
  }
  const NEAR = 0.06;
  function clipNear(poly) {
    const out = [];
    for (let i = 0; i < poly.length; i++) {
      const a = poly[i], b = poly[(i + 1) % poly.length], ina = a[2] >= NEAR, inb = b[2] >= NEAR;
      if (ina) out.push(a);
      if (ina !== inb) { const t = (NEAR - a[2]) / (b[2] - a[2]); out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, NEAR]); }
    }
    return out;
  }
  const MAT = {
    metal: { amb: 0.38, dif: 0.7, spec: 0.45, pow: 24 },
    gold: { amb: 0.4, dif: 0.75, spec: 0.7, pow: 12 },
    leather: { amb: 0.45, dif: 0.6, spec: 0.05, pow: 4 },
    paint: { amb: 0.45, dif: 0.65, spec: 0.15, pow: 6 },
    wood: { amb: 0.45, dif: 0.6, spec: 0.02, pow: 4 },
  };
  const LIGHT = norm([-0.45, 0.75, -0.5]);   // from up-left, slightly behind the player
  const HALF = norm([LIGHT[0], LIGHT[1], LIGHT[2] - 1]);

  function shadeFace(w, col, mat, bias, out) {
    const n = norm(cross(sub(w[1], w[0]), sub(w[2], w[0])));
    const c = w.reduce((s, v) => [s[0] + v[0], s[1] + v[1], s[2] + v[2]], [0, 0, 0]).map(k => k / w.length);
    if (dot(n, c) >= 0) return;                         // facing away
    const poly = clipNear(w); if (poly.length < 3) return;
    const m = MAT[mat];
    const l = m.amb + m.dif * Math.max(0, dot(n, LIGHT));
    const sp = m.spec * Math.pow(Math.max(0, dot(n, HALF)), m.pow) * 255;
    out.push({ poly, depth: Math.max(...w.map(v => v[2])) - bias + c[2] * 0.001, col, l, sp });
  }
  function collect(model, T, out) {
    for (const p of model) for (const f of p.faces) shadeFace(f.v.map(v => xform(v, T)), f.col, f.mat, p.bias || 0, out);
  }
  // a square-section limb from a to b (camera space), widths wa / wb, wound outward
  function limb(a, b, wa, wb, col, mat, out) {
    const d = norm(sub(b, a)), up = Math.abs(d[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0];
    const u = norm(cross(d, up)), v = cross(u, d);
    const sq = (p, w) => [[1, 1], [-1, 1], [-1, -1], [1, -1]].map(([i, j]) => [p[0] + (u[0] * i + v[0] * j) * w, p[1] + (u[1] * i + v[1] * j) * w, p[2] + (u[2] * i + v[2] * j) * w]);
    const A = sq(a, wa), B = sq(b, wb), mid = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2];
    const put = vs => { const n = cross(sub(vs[1], vs[0]), sub(vs[2], vs[0])), c = vs.reduce((s, q) => [s[0] + q[0] / vs.length, s[1] + q[1] / vs.length, s[2] + q[2] / vs.length], [0, 0, 0]); shadeFace(dot(n, sub(c, mid)) < 0 ? vs.slice().reverse() : vs, hex(col), mat, 0, out); };
    for (let i = 0; i < 4; i++) { const j = (i + 1) % 4; put([A[i], A[j], B[j], B[i]]); }
    put(A); put(B);
  }
  // the sword arm: glove at the grip, steel vambrace, then the tunic sleeve back to an off-screen shoulder
  function arm(T, out) {
    const hand = xform([0, -0.075, 0], T), sh = T.shoulder;
    const along = (k) => [hand[0] + (sh[0] - hand[0]) * k, hand[1] + (sh[1] - hand[1]) * k, hand[2] + (sh[2] - hand[2]) * k];
    const L = Math.hypot(sh[0] - hand[0], sh[1] - hand[1], sh[2] - hand[2]), k1 = 0.07 / L, k2 = 0.3 / L;
    limb(along(-0.035 / L), along(k1), 0.027, 0.029, '#5a3e26', 'leather', out);   // glove
    limb(along(k1), along(k2), 0.029, 0.037, '#9aa2ac', 'metal', out);             // vambrace
    limb(along(k2), sh, 0.041, 0.054, '#3e66a8', 'paint', out);                     // sleeve
  }

  // poses: [['shield', T], ['sword', T]]; the shield is drawn first in its own back-to-front part order
  // (it always shows its back), then the sword and arm are depth-sorted together.
  function draw(g, W, H, poses, tint) {
    const layers = [];
    for (const [model, T] of poses) {
      const faces = [];
      if (model === 'shield') { collect(SHIELD, T, faces); layers.push(faces); continue; }
      collect(SWORD, T, faces); if (T.shoulder) arm(T, faces);
      faces.sort((a, b) => b.depth - a.depth); layers.push(faces);
    }
    const f = H * 0.95, cx = W / 2, cy = H / 2;
    g.lineJoin = 'round'; g.lineWidth = 0.6;
    for (const faces of layers) for (const F of faces) {
      const r = Math.min(255, F.col[0] * F.l * tint[0] + F.sp) | 0, gg = Math.min(255, F.col[1] * F.l * tint[1] + F.sp) | 0, b = Math.min(255, F.col[2] * F.l * tint[2] + F.sp) | 0;
      g.fillStyle = g.strokeStyle = `rgb(${r},${gg},${b})`;
      g.beginPath();
      F.poly.forEach((v, i) => { const sx = cx + v[0] / v[2] * f, sy = cy - v[1] / v[2] * f; i ? g.lineTo(sx, sy) : g.moveTo(sx, sy); });
      g.closePath(); g.fill(); g.stroke();
    }
  }

  return { draw };
})();
