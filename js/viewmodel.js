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

  // ---------- shields (front faces -z = toward the foe; the back with planks and straps faces the player) ----------
  const lighten = (h, k) => '#' + hex(h).map(c => Math.min(255, Math.round(c * k)).toString(16).padStart(2, '0')).join('');
  function outlineFor(m) {
    const half = [];
    if (m.shape === 'round') { const r = m.r; for (let i = 0; i <= 10; i++) { const a = Math.PI / 2 - i * Math.PI / 10; half.push([Math.max(0, Math.cos(a) * r), Math.sin(a) * r]); } }
    else if (m.shape === 'kite') half.push([0, 0.27], [0.12, 0.26], [0.2, 0.21], [0.235, 0.12], [0.22, 0.0], [0.18, -0.14], [0.12, -0.28], [0.06, -0.41], [0, -0.5]);
    else if (m.shape === 'tower') half.push([0, 0.44], [0.14, 0.44], [0.27, 0.43], [0.285, 0.2], [0.285, 0], [0.285, -0.2], [0.27, -0.42], [0.14, -0.44], [0, -0.44]);
    else { half.push([0, 0.27], [0.13, 0.27], [0.25, 0.27]); for (let i = 1; i <= 6; i++) { const t = i / 6, u = 1 - t; half.push([u * u * 0.25 + 2 * u * t * 0.27, u * u * 0.27 + 2 * u * t * -0.12 + t * t * -0.36]); } }
    half[half.length - 1][0] = 0; half[0][0] = 0;
    return half.concat(half.slice(1, -1).reverse().map(([x, y]) => [-x, y]));
  }
  function buildShield(m) {
    m = m || { shape: 'heater' };
    const parts = [], outline = outlineFor(m);
    const N = outline.length, TH = m.metal ? 0.012 : 0.035;
    const mx = Math.max(...outline.map(p => p[0])), ys = outline.map(p => p[1]), y0 = Math.min(...ys), y1 = Math.max(...ys), cy = (y0 + y1) / 2, my = (y1 - y0) / 2;
    const dome = (x, y, s) => -0.012 - (m.metal ? 0.04 : 0.05) * (1 - Math.min(1, (x * x) / (mx * mx * 1.05) + ((y - cy) * (y - cy)) / (my * my * 0.95))) * (1 - s * 0.2);
    const at = s => outline.map(([x, y]) => [x * s, cy + (y - cy) * s, dome(x * s, cy + (y - cy) * s, s)]);
    const rimOut = outline.map(([x, y]) => [x, y, 0]), rimIn = at(0.86), mid = at(0.5), back = outline.map(([x, y]) => [x, y, TH]);
    const center = [0, cy, m.metal ? -0.055 : -0.07];
    const cols = m.metal ? ['#a8b0ba', '#949ca6'] : m.cols || ['#a82a26', '#d9c690'];
    const face1 = part([0, cy, 0.05], m.metal ? 'metal' : 'paint');
    for (let i = 0; i < N; i++) {
      const j = (i + 1) % N, left = rimIn[i][0] + rimIn[j][0] < 0;
      face(face1, [rimIn[i], rimIn[j], mid[j], mid[i]], left ? cols[0] : cols[1]);
      face(face1, [mid[i], mid[j], center], lighten(left ? cols[0] : cols[1], 1.1));
    }
    face1.layer = 0; parts.push(face1);
    const rim = part([0, cy, 0.02], 'metal');
    for (let i = 0; i < N; i++) { const j = (i + 1) % N; face(rim, [rimOut[i], rimOut[j], rimIn[j], rimIn[i]], m.metal ? '#c4ccd6' : '#8c929a'); face(rim, [rimOut[i], rimOut[j], back[j], back[i]], '#5e646c'); }
    rim.layer = 1; parts.push(rim);
    const bk = part([0, cy, 0], m.metal ? 'metal' : 'wood'), PL = ['#6a4a2c', '#5a3e24', '#74522f', '#62452a', '#6e4c2c'];
    if (m.metal) face(bk, back, '#6c747e');
    else for (let k = 0; k < 5; k++) { const a = -mx + k * mx * 0.4, poly = clipX(back, a, a + mx * 0.4); if (poly.length >= 3) face(bk, poly, PL[k]); }
    bk.layer = 2; parts.push(bk);
    const strap = (x0, y0, x1, y1, z0, z1, col, top) => { const q = part([(x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2], 'leather'); box(q, x0, y0, z0, x1, y1, z1, col, top); q.layer = 3; parts.push(q); };
    const sx = Math.min(0.17, mx * 0.66);
    if (!m.metal) {
      strap(-sx, 0.06, sx, 0.095, TH, TH + 0.012, '#3e2818', '#5a3a22');
      strap(-sx * 0.88, -0.13, sx * 0.88, -0.095, TH, TH + 0.012, '#3e2818', '#5a3a22');
      for (const y of [0.0775, -0.1125]) for (const x of [-sx * 0.88, sx * 0.88]) strap(x - 0.012, y - 0.012, x + 0.012, y + 0.012, TH + 0.012, TH + 0.018, '#8a7a5a', '#c4a868');
    }
    strap(-0.018, -0.08, 0.018, 0.05, TH + (m.metal ? 0 : 0.012), TH + 0.04, '#5a3a22', '#7a5434');
    const boss = part([0, cy, -0.05], 'gold'), br = m.metal ? 0.045 : 0.055;
    const b0 = ring(0, br, br, 8).map(([x, , z]) => [x, z + cy, -0.06]), b1 = ring(0, br * 0.64, br * 0.64, 8).map(([x, , z]) => [x, z + cy, -0.095]), bt = [0, cy, m.spike ? -0.2 : -0.11];
    bridge(boss, b0, b1, m.metal ? '#c4ccd6' : '#c49a36'); for (let i = 0; i < 8; i++) face(boss, [b1[i], b1[(i + 1) % 8], bt], m.spike ? '#d4dce6' : '#e6c35c');
    boss.layer = 0; parts.push(boss);
    if (m.spike) for (let k = 0; k < 6; k++) {   // studs round the rim
      const a = k / 6 * Math.PI * 2, x = Math.cos(a) * m.r * 0.68, y = cy + Math.sin(a) * m.r * 0.68, z = dome(x, y, 0.68);
      const sp = part([x, y, z - 0.02], 'metal'), q = ring(0, 0.012, 0.012, 4).map(([qx, , qz]) => [x + qx, y + qz, z]);
      for (let i = 0; i < 4; i++) face(sp, [q[i], q[(i + 1) % 4], [x, y, z - 0.05]], '#c4ccd6');
      sp.layer = 1; parts.push(sp);
    }
    return parts.sort((a, b) => a.layer - b.layer);
  }

  // ---------- generic weapon parts (grip at the origin, weapon along +y, edge along x) ----------
  function shaft(parts, y0, y1, r, col, mat) {
    const p = part([0, (y0 + y1) / 2, 0], mat || 'wood'), A = ring(y0, r, r, 8), B = ring(y1, r, r, 8);
    bridge(p, A, B, col); cap(p, A, col); cap(p, B, col); parts.push(p);
  }
  function wrap(parts, y0, n) {   // leather-wrapped grip running down from y0
    const p = part([0, y0 - n * 0.02, 0], 'leather'), gr = [];
    for (let k = 0; k <= n; k++) gr.push(ring(y0 - k * 0.04, 0.02 + (k % 2) * 0.003, 0.02 + (k % 2) * 0.003, 8));
    for (let k = 0; k < n; k++) bridge(p, gr[k], gr[k + 1], k % 2 ? '#4a301c' : '#6a4628');
    parts.push(p);
  }
  function pommel(parts, y, k) {
    const p = part([0, y, 0], 'gold');
    const pa = ring(y + 0.035 * k, 0.026 * k, 0.026 * k, 8), pb = ring(y, 0.038 * k, 0.038 * k, 8), pc = ring(y - 0.035 * k, 0.022 * k, 0.022 * k, 8);
    bridge(p, pa, pb, '#c49a36'); bridge(p, pb, pc, '#8a6a22'); cap(p, pa, '#c49a36'); cap(p, pc, '#6a5018'); parts.push(p);
  }
  // diamond-section blade through sections [y, halfWidth, halfThick, xOffset] to a point
  function loft(parts, secs, tip, cols, mat) {
    const p = part([0, (secs[0][0] + tip[1]) / 2, 0], mat || 'metal');
    const dia = ([y, w, t, o]) => [[(o || 0) + w, y, 0], [o || 0, y, t], [(o || 0) - w, y, 0], [o || 0, y, -t]];
    const R = secs.map(dia);
    for (let s = 0; s < R.length; s++) for (let i = 0; i < 4; i++) {
      const j = (i + 1) % 4;
      if (s < R.length - 1) face(p, [R[s][i], R[s][j], R[s + 1][j], R[s + 1][i]], cols[i]);
      else face(p, [R[s][i], R[s][j], tip], cols[i]);
    }
    face(p, R[0], cols[1]); parts.push(p);
  }
  // flat plate extruded in z (axe heads, halberd blades)
  function plate(parts, pts, t, colF, colS, mat) {
    const c = pts.reduce((s, q) => [s[0] + q[0] / pts.length, s[1] + q[1] / pts.length], [0, 0]);
    const p = part([c[0], c[1], 0], mat || 'metal'), F = pts.map(([x, y]) => [x, y, -t]), B = pts.map(([x, y]) => [x, y, t]);
    face(p, F, colF); face(p, B, colF);
    for (let i = 0; i < pts.length; i++) { const j = (i + 1) % pts.length; face(p, [F[i], F[j], B[j], B[i]], colS); }
    parts.push(p);
  }
  function spike(parts, c, d, r, len, w, col) {
    d = norm(d); const up = Math.abs(d[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0], u = norm(cross(d, up)), v = cross(u, d);
    const b = [c[0] + d[0] * r, c[1] + d[1] * r, c[2] + d[2] * r], t = [b[0] + d[0] * len, b[1] + d[1] * len, b[2] + d[2] * len];
    const q = [[1, 1], [-1, 1], [-1, -1], [1, -1]].map(([i, j]) => [b[0] + (u[0] * i + v[0] * j) * w, b[1] + (u[1] * i + v[1] * j) * w, b[2] + (u[2] * i + v[2] * j) * w]);
    const p = part([b[0] + d[0] * len * 0.3, b[1] + d[1] * len * 0.3, b[2] + d[2] * len * 0.3], 'metal');
    for (let i = 0; i < 4; i++) face(p, [q[i], q[(i + 1) % 4], t], col);
    parts.push(p);
  }
  function tube(parts, a, b, wa, wb, col, mat) {
    const d = norm(sub(b, a)), up = Math.abs(d[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0], u = norm(cross(d, up)), v = cross(u, d);
    const sq = (q, w) => [[1, 1], [-1, 1], [-1, -1], [1, -1]].map(([i, j]) => [q[0] + (u[0] * i + v[0] * j) * w, q[1] + (u[1] * i + v[1] * j) * w, q[2] + (u[2] * i + v[2] * j) * w]);
    const A = sq(a, wa), B = sq(b, wb), p = part([(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2], mat || 'wood');
    for (let i = 0; i < 4; i++) { const j = (i + 1) % 4; face(p, [A[i], A[j], B[j], B[i]], col); }
    face(p, A, col); face(p, B, col); parts.push(p);
  }
  function boxPart(parts, x0, y0, z0, x1, y1, z1, col, top, mat) { const p = part([(x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2], mat || 'metal'); box(p, x0, y0, z0, x1, y1, z1, col, top); parts.push(p); }
  // a box turned about the y axis by angle a: radial r0..r1, half-thickness h
  function fin(parts, a, r0, r1, y0, y1, h, col) {
    const c = Math.cos(a), s = Math.sin(a), P = (r, b, y) => [r * c - b * s, y, r * s + b * c];
    const k = [P(r0, -h, y0), P(r1, -h, y0), P(r1, -h, y1), P(r0, -h, y1), P(r0, h, y0), P(r1, h, y0), P(r1, h, y1), P(r0, h, y1)];
    const p = part(P((r0 + r1) / 2, 0, (y0 + y1) / 2), 'metal');
    for (const [i, j, l, m] of [[0, 1, 2, 3], [4, 5, 6, 7], [0, 1, 5, 4], [3, 2, 6, 7], [1, 2, 6, 5]]) face(p, [k[i], k[j], k[l], k[m]], col);
    parts.push(p);
  }
  const STEEL = ['#c4ccd6', '#8e98a6', '#6c7684', '#a8b2be'];
  function buildWeapon(m) {
    if (!m || (m.type === 'blade' && m.len === 0.72 && !m.flare && !m.cup && !m.rune && !m.grip)) return buildSword();
    const parts = [], L = m.len;
    if (m.type === 'blade') {
      const w = m.w, t = Math.max(0.006, w * 0.26), tl = Math.max(0.05, w * 4.2);
      const cols = m.rune ? ['#b8c4dc', '#7c88a6', '#5c6886', '#9aa6c4'] : STEEL;
      loft(parts, [[0.04, w, t], [L - tl, w * (m.flare ? 1.4 : 0.86), t * 0.9, m.flare ? w * 0.35 : 0]], [m.flare ? w * 1.1 : 0, L, 0], cols);
      if (m.rune || w >= 0.04) {
        const f = part([0, L / 2, 0], m.rune ? 'glow' : 'metal'), fc = m.rune ? '#6ae8ff' : '#7f8a98', fw = w * 0.17;
        for (const z of [t * 1.02, -t * 1.02]) face(f, [[-fw, 0.07, z], [fw, 0.07, z], [fw * 0.8, L - tl - 0.02, z * 0.95], [-fw * 0.8, L - tl - 0.02, z * 0.95]], fc);
        f.bias = 0.002; parts.push(f);
      }
      const g = m.guard, two = m.grip === 2;
      boxPart(parts, -g, 0, -0.022, g, 0.04, 0.022, m.rune ? '#4a5a7a' : '#b8902e', m.rune ? '#7a8ab0' : '#e6c35c', 'gold');
      if (m.cup) { const p = part([0, 0.0, 0], 'metal'), a = ring(0.035, 0.07, 0.07, 8), b2 = ring(-0.005, 0.055, 0.055, 8), c = ring(-0.03, 0.028, 0.028, 8); bridge(p, a, b2, '#a8b2be'); bridge(p, b2, c, '#8e98a6'); parts.push(p); }
      wrap(parts, -0.005, two ? 8 : 4);
      pommel(parts, two ? -0.36 : -0.2, two ? 1.15 : 1);
    } else if (m.type === 'axe' || m.type === 'halberd') {
      const two = L > 0.9, k = m.type === 'halberd' ? 1.25 : two ? 1.45 : 1;
      shaft(parts, two ? -0.42 : -0.12, L + 0.01, 0.019, '#7a5434');
      wrap(parts, 0.06, two ? 3 : 2);
      boxPart(parts, -0.026, L - 0.14 * k, -0.026, 0.026, L + 0.005, 0.026, '#4a4e56', '#6a707a');
      const S = (x, y) => [x * k, L - 0.07 * k + y * k];
      const axe = [S(0.02, 0.05), S(0.08, 0.03), S(0.165, 0.11), S(0.18, 0.0), S(0.165, -0.1), S(0.08, -0.04), S(0.02, -0.05)];
      plate(parts, axe, 0.008, '#a8b2be', '#7c8694');
      plate(parts, [axe[2], axe[3], axe[4], [axe[4][0] - 0.018, axe[4][1] + 0.01], [axe[3][0] - 0.02, axe[3][1]], [axe[2][0] - 0.018, axe[2][1] - 0.01]], 0.0085, '#d8e0ea', '#a8b2be');
      if (m.double) plate(parts, axe.map(([x, y]) => [-x, y]), 0.008, '#a8b2be', '#7c8694');
      if (m.type === 'halberd') {
        loft(parts, [[L, 0.022, 0.008], [L + 0.12, 0.018, 0.007]], [0, L + 0.3, 0], STEEL);
        plate(parts, [S(-0.02, 0.03), S(-0.13, 0.08), S(-0.06, 0.0), S(-0.02, -0.04)], 0.007, '#a8b2be', '#7c8694');
      }
    } else if (m.type === 'mace' || m.type === 'star') {
      shaft(parts, -0.1, L - 0.12, 0.018, '#5a3e26');
      wrap(parts, 0.1, 3);
      if (m.type === 'mace') {
        shaft(parts, L - 0.16, L + 0.02, 0.03, '#6c7684', 'metal');
        for (let i = 0; i < 6; i++) fin(parts, i / 6 * Math.PI * 2, 0.02, 0.07, L - 0.15, L - 0.01, 0.007, i % 2 ? '#8e98a6' : '#b4bcc8');
        spike(parts, [0, L + 0.02, 0], [0, 1, 0], 0, 0.04, 0.02, '#a8b2be');
      } else {
        const c = [0, L, 0], r = 0.07, p = part(c, 'metal'), R = [];
        for (const la of [-0.75, -0.38, 0, 0.38, 0.75]) R.push(ring(L + Math.sin(la) * r, Math.cos(la) * r, Math.cos(la) * r, 8));
        for (let i = 0; i < R.length - 1; i++) bridge(p, R[i], R[i + 1], i % 2 ? '#6c7480' : '#7c8490');
        cap(p, R[0], '#5a626c'); cap(p, R[R.length - 1], '#8e98a6'); parts.push(p);
        for (let i = 0; i < 8; i++) { const a = i / 8 * Math.PI * 2; spike(parts, c, [Math.cos(a), 0, Math.sin(a)], r * 0.9, 0.065, 0.016, '#c4ccd6'); }
        for (let i = 0; i < 4; i++) for (const up of [0.8, -0.8]) { const a = (i + 0.5) / 4 * Math.PI * 2; spike(parts, c, [Math.cos(a), up, Math.sin(a)], r * 0.85, 0.055, 0.014, '#b4bcc8'); }
        spike(parts, c, [0, 1, 0], r * 0.9, 0.07, 0.016, '#d4dce6');
      }
    } else if (m.type === 'hammer' || m.type === 'maul') {
      shaft(parts, -0.42, L - 0.02, 0.02, '#6a4628');
      wrap(parts, 0.08, 3);
      if (m.type === 'hammer') {
        boxPart(parts, -0.05, L - 0.09, -0.042, 0.1, L + 0.01, 0.042, '#8e98a6', '#b4bcc8');
        boxPart(parts, 0.1, L - 0.1, -0.05, 0.12, L + 0.02, 0.05, '#a8b2be', '#c4ccd6');
        spike(parts, [-0.05, L - 0.04, 0], [-1, -0.25, 0], 0, 0.12, 0.03, '#a8b2be');
        spike(parts, [0, L + 0.01, 0], [0, 1, 0], 0, 0.06, 0.018, '#b4bcc8');
      } else {
        boxPart(parts, -0.12, L - 0.14, -0.07, 0.12, L + 0.03, 0.07, '#7c848e', '#a0a8b2');
        for (const x of [-0.125, 0.105]) boxPart(parts, x, L - 0.15, -0.075, x + 0.02, L + 0.04, 0.075, '#5a626c', '#7c848e');
      }
    } else if (m.type === 'spear') {
      shaft(parts, -0.45, L - 0.04, 0.017, '#8a6440');
      wrap(parts, 0.08, 2);
      shaft(parts, L - 0.08, L + 0.01, 0.022, '#5a626c', 'metal');
      loft(parts, [[L, 0.014, 0.008], [L + 0.07, 0.042, 0.01], [L + 0.15, 0.03, 0.008]], [0, L + 0.27, 0], STEEL);
    }
    // long hafts are held further up, so the head stays on screen
    const hold = m.type === 'blade' ? 0 : Math.max(0, L - 0.7) * 0.75;
    if (hold) for (const p of parts) { p.center = [p.center[0], p.center[1] - hold, p.center[2]]; for (const f of p.faces) f.v = f.v.map(v => [v[0], v[1] - hold, v[2]]); }
    return parts;
  }
  // ---------- bows and crossbows: rebuilt every frame, since the string moves ----------
  function arrowParts(parts, z0, len, ammo, x, y) {
    tube(parts, [x, y, z0], [x, y, z0 + len], 0.0045, 0.0045, '#8a6a40');
    spike(parts, [x, y, z0 + len], [0, 0, 1], 0, 0.055, 0.011, (ammo && ammo.head) || '#9aa2ac');
    if (ammo && (ammo.burn || ammo.chill)) { const p = part([x, y, z0 + len - 0.02], 'glow'); box(p, x - 0.012, y - 0.012, z0 + len - 0.05, x + 0.012, y + 0.012, z0 + len, ammo.burn ? '#ff7a20' : '#8ae8ff'); parts.push(p); }
    boxPart(parts, x - 0.0015, y - 0.022, z0 + 0.02, x + 0.0015, y + 0.022, z0 + 0.1, '#c03a2a', null, 'paint');
    boxPart(parts, x - 0.022, y - 0.0015, z0 + 0.02, x + 0.022, y + 0.0015, z0 + 0.1, '#e8e0c8', null, 'paint');
  }
  function buildBow(m, draw, nocked, ammo) {
    const parts = [], L = m.len * 1.4, c = 0.07 + draw * 0.09, col = m.col || '#6a4628', N = 6;
    const pt = (t, s) => { let z = -c * t * t; if (m.recurve) z += 0.07 * Math.pow(Math.max(0, (t - 0.7) / 0.3), 2); return [0, s * (0.05 + (L - 0.05) * t), z]; };
    for (const s of [1, -1]) for (let i = 0; i < N; i++) tube(parts, pt(i / N, s), pt((i + 1) / N, s), 0.014 - i * 0.0012, 0.014 - (i + 1) * 0.0012, i % 2 ? col : lighten(col, 1.12));
    boxPart(parts, -0.017, -0.065, -0.02, 0.017, 0.065, 0.02, '#4a301c', '#6a4628', 'leather');
    const top = pt(1, 1), bot = pt(1, -1), nock = [0, 0, top[2] - 0.02 - draw * 0.36];
    tube(parts, top, nock, 0.0022, 0.0022, '#e8e0c8', 'paint'); tube(parts, nock, bot, 0.0022, 0.0022, '#e8e0c8', 'paint');
    if (nocked) arrowParts(parts, nock[2], 0.74, ammo, 0.02, 0.0);
    return { parts, nock };
  }
  function buildXbow(m, load, nocked, ammo) {
    const parts = [], W = m.heavy ? 0.3 : 0.23, F = 0.3, c = 0.03 + load * 0.05;
    boxPart(parts, -0.024, -0.035, -0.32, 0.024, 0.012, F + 0.03, '#6a4628', '#8a6440', 'wood');
    boxPart(parts, -0.03, -0.085, -0.36, 0.03, 0.012, -0.18, '#5a3e24', '#74522f', 'wood');
    boxPart(parts, -0.006, -0.08, -0.06, 0.006, -0.035, -0.04, '#4a4e56', null, 'metal');
    boxPart(parts, -0.03, -0.03, F - 0.02, 0.03, 0.022, F + 0.04, '#4a4e56', '#6a707a', 'metal');
    if (m.heavy) boxPart(parts, -0.05, -0.02, F + 0.04, 0.05, 0.0, F + 0.11, '#5a626c', '#7c848e', 'metal');
    const pt = (t, s) => [s * W * t, 0.0, F - c * t * t];
    for (const s of [1, -1]) for (let i = 0; i < 4; i++) tube(parts, pt(i / 4, s), pt((i + 1) / 4, s), 0.013 - i * 0.002, 0.013 - (i + 1) * 0.002, m.heavy ? '#5a626c' : '#8e98a6', 'metal');
    const zs = F - c - 0.02 - load * 0.24, nock = [0, 0.012, zs];
    tube(parts, pt(1, 1), nock, 0.0022, 0.0022, '#e8e0c8', 'paint'); tube(parts, nock, pt(1, -1), 0.0022, 0.0022, '#e8e0c8', 'paint');
    if (nocked) arrowParts(parts, zs, 0.38, ammo, 0, 0.022);
    return { parts, nock };
  }
  const cache = {};
  const weapon = (id, m) => cache['w' + id] || (cache['w' + id] = buildWeapon(m));
  const shieldMesh = (id, m) => cache['s' + id] || (cache['s' + id] = buildShield(m));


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
  // ---------- painted material maps (multiplied over each face's lit colour, PSX-style affine mapping) ----------
  // 64x64 detail maps near white: brushed steel with nicks and rust, tarnished gold, grained leather with stitching,
  // wood grain with knots, chipped paint, woven cloth. Finished to 15-bit with an ordered dither like the monsters.
  const hsh = (x, y, s) => { let h = (x * 374761393 + y * 668265263 + s * 982451653) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
  const vn = (x, y, f, s) => {   // tiling value noise, period 64
    const gx = x / 64 * f, gy = y / 64 * f, x0 = Math.floor(gx), y0 = Math.floor(gy), tx = gx - x0, ty = gy - y0, w = k => ((k % f) + f) % f;
    const sm = t => t * t * (3 - 2 * t), a = hsh(w(x0), w(y0), s), b = hsh(w(x0 + 1), w(y0), s), c = hsh(w(x0), w(y0 + 1), s), d = hsh(w(x0 + 1), w(y0 + 1), s);
    return a + (b - a) * sm(tx) + (c - a) * sm(ty) + (a - b - c + d) * sm(tx) * sm(ty);
  };
  const BAY = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
  const MAPS = {
    metal: (x, y) => {
      let k = 0.9 + (hsh(x, 0, 1) - 0.5) * 0.12 + (vn(x, y, 4, 2) - 0.5) * 0.12 + (hsh(x, y >> 2, 3) - 0.5) * 0.05;     // brushed along the length
      for (let i = 0; i < 7; i++) { const sx = hsh(i, 1, 4) * 64, sy = hsh(i, 2, 4) * 64, sl = (hsh(i, 3, 4) - 0.5) * 1.6, L = 4 + hsh(i, 4, 4) * 10, t = y - sy;
        if (t >= 0 && t < L && Math.abs(x - (sx + t * sl)) < 0.6) k = i & 1 ? 1.08 : 0.7; }                                  // scratches
      if (hsh(x, y, 5) > 0.975) k *= 0.72;                                                                                   // pits
      const r = vn(x, y, 8, 6) * 0.7 + vn(x, y, 32, 7) * 0.3; if (r > 0.78) return [k * 0.92, k * (0.86 - (r - 0.78) * 2), k * (0.8 - (r - 0.78) * 3)];   // rust
      return [k, k, k * 1.02];
    },
    gold: (x, y) => { let k = 0.86 + (vn(x, y, 8, 11) - 0.5) * 0.3 + (hsh(x, y, 12) - 0.5) * 0.1; if ((y & 7) === 0 || hsh(x >> 2, y >> 3, 14) > 0.9 && (x & 3) === 0) k *= 0.72; const t = vn(x, y, 4, 13); return t > 0.64 ? [k * 0.78, k * 0.8, k * 0.66] : [k, k, k]; },
    leather: (x, y) => {
      let k = 0.86 + (vn(x, y, 16, 21) - 0.5) * 0.18 + (hsh(x, y, 22) - 0.5) * 0.08;
      if (Math.abs(vn(x, y, 4, 23) - 0.5) < 0.02) k *= 0.75;                                                                   // creases
      if ((y & 15) === 2 && (x & 3) < 2) k = 1.06;                                                                            // stitching
      return [k, k * 0.97, k * 0.92];
    },
    wood: (x, y) => {
      const g = Math.sin((x + vn(x, y, 4, 31) * 9) * 0.9) * 0.5 + 0.5;
      let k = 0.7 + g * 0.26 + (hsh(x, y >> 1, 32) - 0.5) * 0.1;
      const kx = x - 40, ky = y - 22; if (kx * kx + ky * ky * 0.3 < 9) k *= 0.72;                                          // a knot
      return [k, k * 0.95, k * 0.88];
    },
    paint: (x, y) => { const k = 0.92 + (vn(x, y, 8, 41) - 0.5) * 0.1 + (hsh(x, y, 42) - 0.5) * 0.05; return vn(x, y, 8, 43) > 0.73 ? [0.72, 0.6, 0.5] : [k, k, k]; },   // chips to bare wood
    cloth: (x, y) => { const k = (((x ^ y) & 1) ? 0.95 : 0.84) + (vn(x, y, 8, 51) - 0.5) * 0.12; return [k, k, k]; },
  };
  const PATS = {};
  function patOf(g, mat) {
    if (PATS[mat] !== undefined) return PATS[mat];
    if (!MAPS[mat] || typeof document === 'undefined') return (PATS[mat] = null);
    const c = document.createElement('canvas'); c.width = c.height = 64;
    const x2 = c.getContext('2d'), im = x2.createImageData(64, 64);
    for (let y = 0; y < 64; y++) for (let x = 0; x < 64; x++) {
      const v = MAPS[mat](x, 63 - y), o = (BAY[(y & 3) * 4 + (x & 3)] / 16 - 0.47) * 8, i = (y * 64 + x) * 4;
      for (let k = 0; k < 3; k++) im.data[i + k] = Math.max(0, Math.min(255, Math.round((Math.min(1, v[k]) * 255 + o) / 8) * 8));
      im.data[i + 3] = 255;
    }
    x2.putImageData(im, 0, 0);
    return (PATS[mat] = g.createPattern(c, 'repeat'));
  }
  // texture coordinates by planar projection on the face's own (local) plane; the grain runs along local y
  const TEXS = 190;
  function uvOf(L) {
    const n = cross(sub(L[1], L[0]), sub(L[2], L[0])), ax = Math.abs(n[0]), ay = Math.abs(n[1]), az = Math.abs(n[2]);
    const pick = ay >= ax && ay >= az ? v => [v[0], v[2]] : ax >= az ? v => [v[2], v[1]] : v => [v[0], v[1]];
    return L.map(v => { const q = pick(v); return [q[0] * TEXS, q[1] * TEXS]; });
  }
  const MAT = {
    metal: { amb: 0.38, dif: 0.7, spec: 0.45, pow: 24 },
    gold: { amb: 0.4, dif: 0.75, spec: 0.7, pow: 12 },
    leather: { amb: 0.45, dif: 0.6, spec: 0.05, pow: 4 },
    paint: { amb: 0.45, dif: 0.65, spec: 0.15, pow: 6 },
    wood: { amb: 0.45, dif: 0.6, spec: 0.02, pow: 4 },
    glow: { amb: 1.25, dif: 0, spec: 0, pow: 1 },
    cloth: { amb: 0.45, dif: 0.65, spec: 0.03, pow: 4 },
  };
  const LIGHT = norm([-0.45, 0.75, -0.5]);   // from up-left, slightly behind the player
  const HALF = norm([LIGHT[0], LIGHT[1], LIGHT[2] - 1]);

  function shadeFace(w, col, mat, bias, out, L) {
    const n = norm(cross(sub(w[1], w[0]), sub(w[2], w[0])));
    const c = w.reduce((s, v) => [s[0] + v[0], s[1] + v[1], s[2] + v[2]], [0, 0, 0]).map(k => k / w.length);
    if (dot(n, c) >= 0) return;                         // facing away
    const poly = clipNear(w); if (poly.length < 3) return;
    const m = MAT[mat];
    const l = m.amb + m.dif * Math.max(0, dot(n, LIGHT));
    const sp = m.spec * Math.pow(Math.max(0, dot(n, HALF)), m.pow) * 255;
    out.push({ poly, depth: Math.max(...w.map(v => v[2])) - bias + c[2] * 0.001, col, l, sp, mat, w: poly.length === w.length ? w : null, uv: L && MAPS[mat] ? uvOf(L) : null });
  }
  function collect(model, T, out) {
    for (const p of model) for (const f of p.faces) shadeFace(f.v.map(v => xform(v, T)), f.col, f.mat, p.bias || 0, out, f.v);
  }
  // a square-section limb from a to b (camera space), widths wa / wb, wound outward
  function limb(a, b, wa, wb, col, mat, out) {
    const d = norm(sub(b, a)), up = Math.abs(d[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0];
    const u = norm(cross(d, up)), v = cross(u, d);
    const sq = (p, w) => [[1, 1], [-1, 1], [-1, -1], [1, -1]].map(([i, j]) => [p[0] + (u[0] * i + v[0] * j) * w, p[1] + (u[1] * i + v[1] * j) * w, p[2] + (u[2] * i + v[2] * j) * w]);
    const A = sq(a, wa), B = sq(b, wb), mid = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2];
    const loc = q => { const r = sub(q, a); return [dot(r, u), dot(r, d), dot(r, v)]; };   // the limb's own frame, so the texture rides with it
    const put = vs => { const n = cross(sub(vs[1], vs[0]), sub(vs[2], vs[0])), c = vs.reduce((s, q) => [s[0] + q[0] / vs.length, s[1] + q[1] / vs.length, s[2] + q[2] / vs.length], [0, 0, 0]); const o = dot(n, sub(c, mid)) < 0 ? vs.slice().reverse() : vs; shadeFace(o, hex(col), mat, 0, out, o.map(loc)); };
    for (let i = 0; i < 4; i++) { const j = (i + 1) % 4; put([A[i], A[j], B[j], B[i]]); }
    put(A); put(B);
  }
  // the sword arm: glove at the grip, steel vambrace, then the tunic sleeve back to an off-screen shoulder
  function arm(T, out, handLocal, shoulder, short) {
    const hand = xform(handLocal || [0, -0.075, 0], T);
    let sh = shoulder || T.shoulder;
    if (short) { const d = norm(sub(sh, hand)); sh = [hand[0] + d[0] * short, hand[1] + d[1] * short, hand[2] + d[2] * short]; }   // just the fist and wrist
    const along = (k) => [hand[0] + (sh[0] - hand[0]) * k, hand[1] + (sh[1] - hand[1]) * k, hand[2] + (sh[2] - hand[2]) * k];
    const L = Math.hypot(sh[0] - hand[0], sh[1] - hand[1], sh[2] - hand[2]), k1 = 0.07 / L, k2 = Math.min(1, 0.3 / L);
    limb(along(-0.035 / L), along(k1), 0.027, 0.029, '#5a3e26', 'leather', out);   // glove
    limb(along(k1), along(k2), 0.029, 0.037, '#9aa2ac', 'metal', out);             // vambrace
    if (k2 < 1) limb(along(k2), sh, 0.041, 0.054, '#3e66a8', 'cloth', out);                     // sleeve
  }

  // poses: [['shield', T], ['sword', T]]; the shield is drawn first in its own back-to-front part order
  // (it always shows its back), then the sword and arm are depth-sorted together.
  function draw(g, W, H, poses, tint) {
    const layers = [];
    for (const [model, T, mesh] of poses) {
      const faces = [];
      if (model === 'shield') { collect(mesh, T, faces); layers.push(faces); continue; }
      collect(mesh, T, faces); if (T.shoulder) arm(T, faces, T.hand); if (T.shoulder2) arm(T, faces, T.hand2, T.shoulder2, T.short2);
      faces.sort((a, b) => b.depth - a.depth); layers.push(faces);
    }
    const f = H * 0.95, cx = W / 2, cy = H / 2;
    g.lineJoin = 'round'; g.lineWidth = 0.6; g.imageSmoothingEnabled = false;
    for (const faces of layers) for (const F of faces) {
      const pat = F.uv && F.w ? patOf(g, F.mat) : null, boost = pat ? 1.14 : 1;
      const r = Math.min(255, F.col[0] * F.l * tint[0] * boost + F.sp) | 0, gg = Math.min(255, F.col[1] * F.l * tint[1] * boost + F.sp) | 0, b = Math.min(255, F.col[2] * F.l * tint[2] * boost + F.sp) | 0;
      g.fillStyle = g.strokeStyle = `rgb(${r},${gg},${b})`;
      g.beginPath();
      const S = F.poly.map(v => [cx + v[0] / v[2] * f, cy - v[1] / v[2] * f]);
      S.forEach((q, i) => i ? g.lineTo(q[0], q[1]) : g.moveTo(q[0], q[1]));
      g.closePath(); g.fill(); g.stroke();
      if (pat) {
        // affine map from texture space to the screen, fixed by the first three corners (the PS1 wobble included)
        const [u0, v0] = F.uv[0], du1 = F.uv[1][0] - u0, dv1 = F.uv[1][1] - v0, du2 = F.uv[2][0] - u0, dv2 = F.uv[2][1] - v0, det = du1 * dv2 - du2 * dv1;
        if (Math.abs(det) > 1e-4) {
          const dx1 = S[1][0] - S[0][0], dy1 = S[1][1] - S[0][1], dx2 = S[2][0] - S[0][0], dy2 = S[2][1] - S[0][1];
          const A = (dx1 * dv2 - dx2 * dv1) / det, C = (dx2 * du1 - dx1 * du2) / det, B = (dy1 * dv2 - dy2 * dv1) / det, D = (dy2 * du1 - dy1 * du2) / det;
          pat.setTransform(new DOMMatrix([A, B, C, D, S[0][0] - A * u0 - C * v0, S[0][1] - B * u0 - D * v0]));
          g.globalCompositeOperation = 'multiply'; g.fillStyle = pat; g.fill(); g.globalCompositeOperation = 'source-over';
        }
      }
    }
  }

  return { draw, weapon, shield: shieldMesh, bow: buildBow, xbow: buildXbow };
})();
